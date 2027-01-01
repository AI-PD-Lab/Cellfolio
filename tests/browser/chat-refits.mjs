import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  await p.setViewportSize({ width: 1440, height: 840 })
  await run("ExampleUI.byId('paired-refits',document.querySelector('button'))")
  await wait('doc.name.includes("refits")')
  let refits = 0
  p.on('request', (req) => {
    if (req.url().includes('api/science') && req.postData()?.includes('"curveDraws":300')) refits++
  })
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
  await ask('Show 300 paired wild refits for this graph')
  await wait('!!$("#chatPane .cr-results img")?.naturalWidth')
  await ask('Compare coefficients 3 and 4')
  await ask('Use 90% simultaneous bands')
  const beforeLayout = refits
  assert.ok(beforeLayout >= 2)
  await ask('Keep the histogram and the intervals')
  await ask('Add the curves')
  await ask('Keep panels 3 and 2')
  assert.equal(refits, beforeLayout)
  await ask('Include all draws')
  await ask('Use one column')
  assert.equal(refits, beforeLayout + 1)
  assert.equal(await run('JSON.stringify(doc)'), before)
  assert.equal(sent.length, 0)
  assert.deepEqual(await run('messages.at(-1).resultPlan.items.map(x=>x.name)'), [
    'Bootstrap mean curves',
    'Bootstrap intervals',
  ])
  assert.match(await run('messages.at(-1).text'), /300 of 300/)
  await last('.cr-review').click()
  await wait('!!$("#rpPaper img")?.naturalWidth')
  assert.equal(await run('$("#rpCount").textContent'), '2 / 12')
  await click('#labOverlay [type=submit]')
  await wait('!$("#lab").open')
  assert.equal(await run('Artboards.records(doc).length'), 2)
  assert.equal(await run('doc.panelLayout.settings.columns'), 1)
  assert.deepEqual(
    await run(
      'doc.things.filter(o=>o.chart).map(o=>[o.chart.link.outputName,o.chart.link.options.curveDraws,o.chart.link.options.curveCoefficient,o.chart.link.options.curveJoint,o.chart.link.options.curveSamples,o.chart.link.options.confidence])',
    ),
    [
      ['Bootstrap mean curves', 300, 3, 4, true, 0.9],
      ['Bootstrap intervals', 300, 3, 4, true, 0.9],
    ],
  )
  await run('acts.undo()')
  assert.equal(await run('Artboards.records(doc).length'), 1)
  assert.equal(sent.length, 0)
})
