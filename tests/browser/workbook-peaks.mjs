import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
import { workbookPeaks } from '../workbook-artwork.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  await p.setViewportSize({ width: 1450, height: 950 })
  await run("replaceDoc(engine.validate({name:'Recovery',w:1280,h:850,things:[]}))")
  const submit = '#labOverlay [type=submit]'
  await p.setInputFiles('#open', {
    name: 'Peak results.prism',
    mimeType: 'application/zip',
    buffer: workbookPeaks(),
  })
  await p.waitForSelector('#wbRecover')
  await click('#wbRecover')
  await click('[data-wp-tab=analyses]')
  await click('[data-wp-item="2"]')
  await wait('!$("#labOverlay [type=submit]").disabled&&$("#wpPaper")&&$("#wpPaper img")?.complete')
  await click('[data-wp-view=compare]')
  assert.equal(await p.locator('#wpPaper td').filter({ hasText: 'Agrees' }).count(), 46)
  await click('[data-wp-view=page]')
  await click(submit)
  await wait('!$("#lab").open')
  await run('sel=[doc.things.find(o=>o.chart?.link?.method==="peak_area").id];paint();inspector()')
  await run('acts.editChart()')
  const go = (s) => click('[data-cmd="' + s + '"]')
  const field = (s) => p.locator('[data-pa-input="' + s + '"]')
  const ready = () =>
    wait(
      '!$("#labOverlay [type=submit]").disabled&&$("#paGraph svg")&&!$("#paGraph").classList.contains("pa-pending")',
    )
  await wait(
    '$("#dlPreview svg")&&!$("#lab .lab-accept").disabled && !$("#dlPreview").classList.contains("is-pending")',
  )
  await go('side:setup')
  await go('peakEditor')
  await ready()
  await p.locator('#paSignal').selectOption({ label: 'Trace A' })
  await click('#paRows tr[data-peak="1"]')

  const totals = async () => p.locator('#paMeasures b').allTextContents()
  assert.deepEqual(await totals(), ['3', '3', '19', '20'])
  const fit = async () =>
    assert.ok(
      await run(
        '["#paStudio","#labOverlay .lab-pop",".pa-review",".pa-options"].every(s=>$(s).scrollWidth<=$(s).clientWidth+1)',
      ),
    )
  await fit()
  await click('[data-pa="region"]')
  await ready()
  assert.equal(await field('peakFrom').inputValue(), '3')
  assert.equal(await field('peakTo').inputValue(), '6')
  assert.deepEqual(await totals(), ['1', '-8', '8', '8'])
  await click('[data-pa="full"]')
  await ready()
  const centers = await run(
    `[...document.querySelectorAll('#paDrags g[data-pa-guide^=peak] circle')].map(e=>{const b=e.getBoundingClientRect();return b.x+b.width/2})`,
  )
  const graphBox = await p.locator('#paGraph svg').boundingBox()
  for (const [start, end] of [
    [3, 6],
    [6, 3],
  ]) {
    const px = (i) => centers[0] + ((centers[1] - centers[0]) * i) / 12
    const y = graphBox.y + graphBox.height * 0.19
    await p.keyboard.down('Shift')
    await p.mouse.move(px(start), y)
    await p.mouse.down()
    await p.mouse.move(px(end), y, { steps: 10 })
    assert.ok(await p.locator(submit).isDisabled())
    await p.mouse.up()
    await p.keyboard.up('Shift')
    await ready()
    assert.deepEqual(await totals(), ['1', '-8', '8', '8'])
    await click('[data-pa="full"]')
    await ready()
  }
  const drag = async (k, x, y, shift = false) => {
    const b = await p.locator('[data-pa-guide="' + k + '"] circle').boundingBox()
    const dx = b.x + b.width / 2,
      dy = b.y + b.height / 2
    await p.mouse.move(dx, dy)
    if (shift) await p.keyboard.down('Shift')
    await p.mouse.down()
    await p.mouse.move(dx + x, dy + y, { steps: 10 })
    assert.ok(await p.locator(submit).isDisabled())
    await p.mouse.up()
    if (shift) await p.keyboard.up('Shift')
    await ready()
  }
  await drag('peakFrom', 125, 0, true)
  const low = +(await field('peakFrom').inputValue())
  assert.ok(low > 1 && low < 5 && Number.isInteger(low))
  await drag('peakTo', -125, 0, true)
  assert.equal(+(await field('peakTo').inputValue()), 12 - low)
  await drag('baseline', 0, -32)
  assert.ok(+(await field('baseline').inputValue()) > 0)
  await field('peakBase').selectOption('edgeMean')
  await ready()
  assert.equal(await p.locator('[data-pa-guide="baseline"]').count(), 0)
  await field('peakFirst').fill('11')
  await wait('!!$("#labOverlay .lab-error").textContent')
  assert.ok(await p.locator(submit).isDisabled())
  await field('peakFirst').fill('1')
  await field('peakLast').fill('1')
  await ready()
  await field('heightMode').selectOption('unit')
  await field('peakMinimum').fill('0.2')
  await ready()
  await p.setViewportSize({ width: 904, height: 720 })
  await fit()
  await p.setViewportSize({ width: 602, height: 801 })
  await fit()
  await p.setViewportSize({ width: 1450, height: 950 })
  await click('#labOverlay [data-cmd=dismiss]')
  await go('peakEditor')
  await ready()
  assert.equal(await field('peakBase').inputValue(), 'constant')
  assert.equal(await field('peakMinimum').inputValue(), '10')
  await field('peakSide').selectOption('high')
  await field('peakMinimum').fill('15')
  await field('peakBase').selectOption('edgeMean')
  await field('peakLast').fill('1')
  await ready()
  await click(submit)
  await wait(
    '$("#dlPreview svg")&&!$("#lab .lab-accept").disabled && !$("#dlPreview").classList.contains("is-pending")',
  )
  await click('#lab .lab-accept')
  await wait('!$("#lab").open')
  const opts = await run(
    'doc.things.find(o=>o.chart?.plot?.title==="Signals and selected peaks").chart.link.options',
  )
  assert.equal(opts.peakSide, 'high')
  assert.equal(opts.peakLast, 1)
  assert.equal(opts.peakMinimum, 15)
  assert.equal(opts.peakBase, 'edgeMean')
  await run('acts.undo()')
  assert.equal(
    await run('doc.things.find(o=>o.chart?.link?.method==="peak_area").chart.link.options.peakBase'),
    'constant',
  )

  const sent = []
  await p.route('**/api/assistant*', (route) => {
    sent.push(route.request().postData())
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ text: 'Answer' }) })
  })
  await run(
    'setSelection([doc.things.find(o=>o.chart?.link?.method==="peak_area").id]);openPanel("assistant"); providers=[{id:"test",name:"Test",connected:true}];modelId="test";resetChat()',
  )
  async function ask(text) {
    const n = await run('messages.length')
    await p.fill('#prompt', text)
    await p.keyboard.press('Enter')
    await wait('!chatBusy && messages.length>=' + String(n + 2))
    assert.equal(await run('messages.at(-1).localOnly'), true)
    assert.equal(sent.length, 0)
    return run('messages.at(-1).resultPlan')
  }
  const docBefore = await run('JSON.stringify(doc)')
  const first = await ask('Show peak areas')
  assert.equal(first.peaks.peakBase, 'constant')
  const clip = await ask('Use X from 3 to 6')
  assert.equal(clip.peaks.peakFrom, 3)
  assert.equal(clip.peaks.peakTo, 6)
  const kept = await ask('Show the areas table')
  assert.equal(kept.items.length, 1)
  await ask('Add the regions table')
  assert.equal(await run('JSON.stringify(doc)'), docBefore)
  await p.locator('.bubble:not(.me)').last().locator('.cr-review').click()
  await wait('!!$("#rpPaper img")?.naturalWidth')
  await click(submit)
  await wait('!$("#lab").open')
  const outputs = await run(
    'doc.things.filter(o=>o.chart).map(o=>[o.chart.link.outputName,o.chart.link.options.peakFrom,o.chart.link.options.peakTo])',
  )
  assert.deepEqual(outputs, [
    ['Areas', 3, 6],
    ['Regions', 3, 6],
  ])
})
