import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  await p.setViewportSize({ width: 1440, height: 840 })
  await run("ExampleUI.byId('fit-results',document.querySelector('button'))")
  await wait('doc.name.includes("fitted")')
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
  await ask('Create a residual diagnostics page')
  await wait('!!$("#chatPane .cr-results img")?.naturalWidth')
  await ask('Check model 2')
  await ask('Move panel 3 first')
  await ask('Keep panels 1 and 3')
  await ask('Use uppercase letters')
  await ask('Set gap to 40')
  await ask('Use one column')
  await ask('Animate these panels')
  assert.equal(sent.length, 0)
  assert.equal(await run('JSON.stringify(doc)'), before)
  await last('.cr-review').click()
  await wait('!!$("#rpPaper img")?.naturalWidth')
  await click('#labOverlay [type=submit]')
  await wait('!$("#lab").open')
  assert.deepEqual(
    await run(
      '[doc.panelLayout.settings.gap,doc.panelLayout.settings.labels,doc.panelLayout.settings.columns,doc.storyboard.length,Artboards.records(doc).length]',
    ),
    [40, 'upper', 1, 2, 4],
  )
  assert.deepEqual(
    await run(
      'doc.things.filter(o=>o.chart).map(o=>[o.chart.link.outputName,o.chart.link.options.reviewCurve])',
    ),
    [
      ['Normal Q–Q', 2],
      ['Residuals by fit', 2],
    ],
  )
  assert.equal(
    await run('doc.things.filter(o=>o.chart).every(o=>o.chart.plot.subtitle==="Quadratic")'),
    true,
  )
  await run('resetChat()')
  await ask('/stats data:curve_set')
  const btn = last('.cd-preview')
  if (await btn.isVisible()) await btn.click()
  await last('.cd-page').click()
  await wait('!!$("#rpPaper img")?.naturalWidth')
  assert.equal(await run('$("#rpCount").textContent'), '4 / 12')
})
