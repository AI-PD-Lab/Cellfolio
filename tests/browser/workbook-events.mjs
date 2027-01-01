import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
import { workbookEvents } from '../workbook-artwork.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  await p.setViewportSize({ width: 1472, height: 914 })
  await run("replaceDoc(engine.validate({name:'Recovery',w:1280,h:850,things:[]}))")
  const submit = '#labOverlay [type=submit]'
  await p.setInputFiles('#open', {
    name: 'Study results.prism',
    mimeType: 'application/zip',
    buffer: workbookEvents(),
  })
  await p.waitForSelector('#wbRecover')
  await click('#wbRecover')
  const ready = async () => {
    await wait('!$("#labOverlay [type=submit]").disabled&&$("#wpPaper")&&$("#wpPaper img")?.complete')
  }
  const setting = (k) => p.locator('[data-wp-field="' + k + '"]')
  await ready()

  const refit = p.locator('[data-wp-refit="0"]')
  assert(!(await refit.isChecked()))
  await refit.check()
  await setting('sourceRanges').selectOption('safe')
  await setting('sourceLegend').check()
  await setting('frames').check()
  await setting('slices').check()
  await ready()
  await wait('$("#wpNotice").textContent.includes("26 values")')

  await click('[data-wp-view=compare]')
  assert.equal(await p.locator('#wpPaper td').filter({ hasText: 'Agrees' }).count(), 26)

  await click('[data-wp-view=page]')
  await ready()
  await click(submit)
  await wait('!$("#lab").open')
  await run('sel=[doc.things.find(o=>o.chart?.link?.method==="survival").id];paint();inspector()')
  assert.equal(await run('one().chart.link.options.scoreWeights'), 'standard')
  await run('acts.editChart()')
  const go = (k) => click('[data-cmd="' + k + '"]')
  const field = (k) => p.locator('#lab [data-bind="option.' + k + '"]').first()
  const update = () =>
    wait(
      '$("#dlPreview svg")&&!$("#lab .lab-accept").disabled && !$("#dlPreview").classList.contains("is-pending")',
    )
  await update()
  await go('side:setup')

  assert.equal(await field('scoreWeights').inputValue(), 'standard')
  await field('scoreWeights').selectOption('all')
  await field('scorePath').check()
  await update()
  await field('fhEarly').fill('0')
  await field('fhLate').fill('1')
  await p.keyboard.press('Tab')
  await update()

  await click('#lab .lab-accept')
  await wait('!$("#lab").open')
  assert.deepEqual(
    await run(
      '[one().chart.link.options.scoreWeights,one().chart.link.options.scorePath,one().chart.link.options.fhEarly,one().chart.link.options.fhLate,one().chart.style.tones.map(v=>v.name)]',
    ),
    ['all', true, 0, 1, ['Arm I', 'Arm II']],
  )
  await run('acts.undo()')
  assert.equal(await run('doc.things.find(o=>o.chart).chart.link.options.scoreWeights'), 'standard')
  const sent = []
  await p.route('**/api/assistant*', (route) => {
    sent.push(route.request().postData())
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ text: 'Answer' }) })
  })
  await run(
    'setSelection([doc.things.find(o=>o.chart).id]);openPanel("assistant"); providers=[{id:"test",name:"Test",connected:true}];modelId="test";resetChat()',
  )
  const ask = async (text) => {
    const n = await run('messages.length')
    await p.fill('#prompt', text)
    await p.keyboard.press('Enter')
    await wait('!chatBusy && messages.length>=' + String(n + 2))
    if (!text.startsWith('/stats')) assert.equal(await run('messages.at(-1).localOnly'), true)
    assert.equal(sent.length, 0)
  }
  const before = await run('JSON.stringify(doc)')
  const last = (css) => p.locator('.bubble:not(.me)').last().locator(css)
  await ask('Compare survival test weights')
  await wait('!!$("#chatPane .cr-results img")?.naturalWidth')
  await ask('Use all five weights')
  await ask('Use Fleming–Harrington weights 0 and 1')
  await ask('Show cumulative events')
  await ask('Hide censor marks')
  await ask('Show confidence bands')
  await ask('Keep the curves and the score plot')
  await ask('Add the summary')
  await ask('Add the tests')
  await ask('Use two columns')
  assert.equal(await run('JSON.stringify(doc)'), before)
  assert.equal(sent.length, 0)
  const expected = [
    'Cumulative events',
    'Cumulative score · Fleming–Harrington',
    'Survival summary',
    'Weight sensitivity',
  ]
  assert.deepEqual(await run('messages.at(-1).resultPlan.items.map(x=>x.name)'), expected)
  assert.match(await run('messages.at(-1).text'), /of 5 group tests/)
  const state = await run('messages.at(-1).resultPlan.events')
  assert.deepEqual(state, {
    eventView: 'event',
    weighting: 'fh',
    fhEarly: 0,
    fhLate: 1,
    censorTicks: false,
    curveCI: true,
    scorePath: true,
    scoreWeights: 'all',
  })
  await last('.cr-review').click()
  await wait('!!$("#rpPaper img")?.naturalWidth')
  assert.equal(await run('$("#rpCount").textContent'), '4 / 12')
  await click('#labOverlay [type=submit]')
  await wait('!$("#lab").open')
  assert.equal(await run('Artboards.records(doc).length'), 2)
  assert.equal(await run('doc.panelLayout.settings.columns'), 2)
  const charts = await run('doc.things.filter(o=>o.chart).map(o=>o.chart.link)')
  assert.deepEqual(
    charts.map((c) => c.outputName),
    expected,
  )
  for (const c of charts) for (const [k, v] of Object.entries(state)) assert.equal(c.options[k], v)
  await run('acts.undo()')
  assert.equal(await run('Artboards.records(doc).length'), 1)
  assert.equal(await run('doc.things.find(o=>o.chart).chart.link.options.scoreWeights'), 'standard')
  assert.equal(sent.length, 0)
})
