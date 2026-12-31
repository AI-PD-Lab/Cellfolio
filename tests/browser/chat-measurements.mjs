import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'

await inStudio(async ({ page: p, run, wait }) => {
  const sent = []
  await p.route('**/api/assistant*', (route) => {
    sent.push(route.request().postData())
    return route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ text: 'Connected answer' }),
    })
  })
  await run(
    'openPanel("assistant"); providers=[{id:"test",name:"Test",connected:true}];modelId="test";resetChat()',
  )
  const last = (css) => p.locator('.bubble:not(.me)').last().locator(css)
  const act = (css) => last(css).first().click({ timeout: 3000 })
  const idle = () =>
    wait('!chatBusy && !messages.at(-1)?.image?.pending && !messages.at(-1)?.data?.pending')
  const ask = async (text) => {
    const n = await run('messages.length')
    await p.fill('#prompt', text)
    await p.locator('#prompt').press('Enter')
    await wait('messages.length>=' + String(n + 2))
    await idle()
  }
  const original = await run('JSON.stringify(doc)')
  async function sample() {
    await ask('Analyze particles')
    await act('.ci-preview')
    await idle()
    assert.equal(await run('messages.at(-1)?.image?.tables[0].values.length'), 12)
    assert.equal(await run('messages.at(-1)?.image?.outcome.tables[0].rows'), 30)
  }
  await sample()
  await ask('Plot a histogram of Area with 8 bins')
  assert.equal(await run('messages.at(-1).data.sample.rows.length'), 30)
  assert.equal(await run('messages.at(-1).data.result.plots[0].series[0].points.length'), 8)
  assert.equal(await last('.cd-insert').innerText(), 'Insert image + graph')
  await ask('Use 12 bins')
  await ask('Make the bars teal and title the graph "Area of simulated particles"')
  assert.equal(await run('messages.at(-1).plotEdit.chart.plot.x'), 'Area (µm²)')
  assert.equal(await run('JSON.stringify(doc)'), original)
  await act('.cp-apply')
  await wait('doc.things.length===2')
  assert.deepEqual(
    await run(
      '[doc.sheets.length,doc.sheets[0].rows.length,doc.sheets[0].example,doc.things[1].chart.link.options.bins]',
    ),
    [1, 30, true, 12],
  )
  assert.ok(
    await run(
      'doc.things[0].id===doc.sheets[0].imageResult.image && doc.things[1].chart.link.sheet===doc.sheets[0].id',
    ),
  )
  const placed = await run('JSON.stringify(doc)')
  await run('acts.undo()')
  assert.equal(await run('JSON.stringify(doc)'), original)
  assert.equal(await last('.cp-apply').innerText(), 'Insert image + graph')
  await run('acts.redo()')
  assert.equal(await run('JSON.stringify(doc)'), placed)
  await p.locator('.cd-insert').last().click()
  assert.deepEqual(
    await run('[doc.things.length,doc.sheets.length,doc.things[2].chart.link.options.bins]'),
    [3, 1, 8],
  )
  await run('acts.undo();acts.undo();resetChat()')
  await sample()
  await ask('Descriptive statistics of Mean')
  assert.equal(await last('.cd-insert').count(), 0)
  assert.match(await last('.cd-warn').innerText(), /Choose which/)
  await last('.chatWorksheet select').selectOption({ index: 1 })
  await act('.cd-preview')
  await idle()
  assert.equal(await last('.cd-insert').innerText(), 'Insert image + table')
  await act('.cd-insert')
  assert.ok(await run('doc.things[1].chart.table && doc.things[1].chart.link.sheet===doc.sheets[0].id'))
  await run('acts.undo();resetChat()')
  assert.equal(await run('JSON.stringify(doc)'), original)
  await sample()
  await last('.ci-output select').selectOption('t1')
  await last('.ci-analyze').last().click()
  await idle()
  assert.equal(await run('messages.at(-1).data.sample.rows.length'), 1)
  assert.equal(await run('messages.at(-1).data.id'), 'describe')
  await run('resetChat()')
  await sample()
  await ask('Descriptive statistics of Area')
  await act('.cd-insert')
  assert.equal(await run('doc.sheets.length'), 1)
  await run('resetChat();setSelection([doc.things[0].id])')
  await ask('Gaussian blur with sigma 1')
  if (await last('.ci-preview').count()) {
    await act('.ci-preview')
    await idle()
  }
  await ask('Plot a histogram of Area with 8 bins')
  assert.equal(await last('.cd-insert').innerText(), 'Insert image + graph')
  await run('setSelection([])')
  assert.equal(await last('.cd-insert').count(), 0)
  assert.match(await last('.cd-warn').innerText(), /source image/)
  await run('setSelection([doc.things[0].id])')
  await act('.cd-insert')
  assert.deepEqual(
    await run('[doc.things.length,doc.sheets.length,doc.sheets[1].imageResult.image===doc.things[2].id]'),
    [4, 2, true],
  )
  await run('acts.undo();acts.undo();resetChat()')
  assert.equal(await run('JSON.stringify(doc)'), original)
  const image = await run(
    'LabUI.request("image",{sources:[{sample:"spots"}],recipe:{steps:[]},maxSide:960})',
  )
  await p.setInputFiles('#chatFile', {
    name: 'Private-measurements.png',
    mimeType: 'image/png',
    buffer: Buffer.from(image.preview.split(',')[1], 'base64'),
  })
  await wait('chatAttachment?.type==="image"')
  await ask('Show an image histogram with 20 bins')
  if (await last('.ci-preview').count()) {
    await act('.ci-preview')
    await idle()
  }
  const headers = await run('messages.at(-1).image.outcome.tables[0].headers')
  await ask('Descriptive statistics of "' + headers.at(-1) + '"')
  assert.equal(await run('messages.at(-1).data.sample.rows.length'), 20)
  assert.equal(sent.length, 0)
  await ask('What are figures?')
  assert.equal(sent.length, 1)
  assert.doesNotMatch(
    JSON.stringify(sent),
    /data:image|histogram|20 bins|Private-measurements|descriptive statistics/i,
  )
})
console.log(
  'Full measurement tables, linked chart and statistics, ambiguous sources, stale previews, privacy and undo passed.',
)
