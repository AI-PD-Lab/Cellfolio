import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  await p.setViewportSize({ width: 1420, height: 926 })
  let calls = 0
  p.on('request', (req) => {
    if (req.url().includes('api/science') && req.postData()?.includes('"curveOmit":"')) calls++
  })
  const go = (k) => click('[data-cmd="' + k + '"]')
  const act = (k) => click('#rfEditor [data-om="' + k + '"]')
  const field = (k) => p.locator('#rfEditor [data-om-field="' + k + '"]')
  const ready = () =>
    wait(
      '$("#dlPreview svg")&&!$("#lab .lab-accept").disabled && !$("#dlPreview").classList.contains("is-pending")',
    )
  const done = async () => {
    await wait(
      '$("#rfEditor").getAttribute("aria-busy")==="false"&&($("#rfStats strong")||$("#labOverlay .lab-error")?.textContent)',
    )
    assert.equal(await run('$("#labOverlay .lab-error").textContent'), '')
  }
  const pick = async (n) => {
    await click('[data-omit-case="' + n + '"]')
    await done()
  }
  const open = async () => {
    await ready()
    await go('side:setup')
    await go('curveOmission')
  }
  const apply = async () => {
    await click('#labOverlay button[type=submit]')
    await wait('$("#labOverlay").hidden')
    await ready()
  }
  const close = async () => {
    await click('#lab .lab-accept')
    await wait('!$("#lab").open')
  }
  const active = async (k) =>
    assert.equal(await p.locator('[data-om="' + k + '"]').getAttribute('aria-pressed'), 'true')
  await run('openDataLab({method:"global_fit",view:"graph",initialOptions:{shared:["Start","Plateau"]}})')
  await open()
  await act('row')
  await act('run')
  await done()
  assert.match(await run('$("#rfStats").textContent'), /25 of 25 refitted/)
  assert.equal(await p.locator('#omList button').count(), 26)
  await pick(6)
  assert.match(await run('$("#rfExplain").textContent'), /Case 6 · Row 6/)
  await act('impact')
  await field('omitParameter').selectOption('3')
  await done()
  await active('parameter')
  assert.match(await run('$("#rfPreview").textContent'), / · k/)
  await act('details')
  assert.equal(await p.locator('#rfPreview tbody tr').count(), 4)
  await act('cases')
  assert.equal(await p.locator('#rfPreview tbody tr').count(), 25)
  await act('fit')
  assert.equal(calls, 3)
  await apply()
  assert.equal(calls, 3)
  await go('curveOmission')
  await active('fit')
  await p.setViewportSize({ width: 432, height: 816 })
  assert.deepEqual(
    await run(
      'Array.from(document.querySelectorAll(".rf-pop,.rf-settings,.rf-view,#rfEditor,.rf-grid")).map(n=>n.scrollWidth-n.clientWidth)',
    ),
    [0, 0, 0, 0, 0],
  )
  await p.setViewportSize({ width: 1350, height: 900 })
  await act('error')
  await apply()
  assert.equal(calls, 3)
  await close()
  assert.deepEqual(
    await run(
      '[one().chart.link.outputName,one().chart.link.options.curveOmit,one().chart.link.options.omitCase,one().chart.link.options.omitParameter]',
    ),
    ['Left-out errors', 'row', 6, 3],
  )
  await run('replaceDoc(engine.validate(JSON.parse(JSON.stringify(doc))))')
  await run('setSelection([doc.things.at(-1).id]);acts.editChart()')
  await open()
  await active('error')
  assert.equal(await field('omitParameter').inputValue(), '3')
  await act('off')
  await ready()
  await close()
  assert.equal(await run('one().chart.link.options.curveOmit'), undefined)
  assert.equal(await run('one().chart.link.outputName'), 'Fitted curves')

  await run('openPanel("assistant");resetChat()')
  const ask = async (text) => {
    const n = await run('messages.length')
    await p.fill('#prompt', text)
    await p.keyboard.press('Enter')
    await wait('!chatBusy && messages.length>=' + String(n + 2))
    assert.ok(
      await run('!!messages.at(-1)?.resultPlan?.omissions'),
      await run('messages.at(-1).text.slice(0,104)'),
    )
  }
  const before = await run('JSON.stringify(doc)')
  await ask('Show leave-one-out checks by row')
  await wait('!!$("#chatPane .cr-results img")?.naturalWidth')
  await ask('Show case 4')
  await ask('Inspect parameter 3')
  const after = calls
  await ask('Keep the curves and the predictions')
  await ask('Add the errors')
  await ask('Use one column')
  assert.equal(after, calls)
  assert.deepEqual(await run('messages.at(-1).resultPlan.items.map(r=>r.name)'), [
    'Omitted fit',
    'Left-out predictions',
    'Left-out errors',
  ])
  assert.equal(await run('JSON.stringify(doc)'), before)
  await p.locator('.bubble:not(.me)').last().locator('.cr-review').click()
  await wait('!!$("#rpPaper img")?.naturalWidth')
  await click('#labOverlay [type=submit]')
  await wait('!$("#lab").open')
  assert.equal(await run('doc.panelLayout.settings.columns'), 1)
  assert.deepEqual(
    await run(
      'doc.things.filter(o=>o.chart).map(o=>[o.chart.link.options.omitCase,o.chart.link.options.omitParameter,o.chart.link.options.curveOmit])',
    ),
    Array(3).fill([4, 3, 'row']),
  )
  await run('acts.undo()')
  assert.equal(await run('JSON.stringify(doc)'), before)
  console.log('PASS · exact omissions, review, named reopening and settings-only chat revisions')
})
