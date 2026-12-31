import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'

await inStudio(async ({ page: p, run, click, wait }) => {
  const sent = []
  await p.route('**/api/assistant*', (route) => {
    sent.push(route.request().postData())
    return route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ text: 'General overview' }),
    })
  })
  await run(
    'openPanel("assistant"); providers=[{id:"test",name:"Test",connected:true}];modelId="test";resetChat()',
  )
  const last = (css) => p.locator('.bubble:not(.me)').last().locator(css)
  const action = (css) => last(css).first().click({ timeout: 2600 })
  const ask = async (text) => {
    const n = await run('messages.length')
    await p.locator('#prompt').fill(text)
    await p.locator('#prompt').press('Enter')
    await wait('!chatBusy && messages.length>=' + String(n + 2) + ' && !messages.at(-1)?.image?.pending')
  }
  const bytes = await p.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 320
    c.height = 240
    const g = c.getContext('2d')
    g.fillStyle = 'white'
    g.fillRect(0, 0, 320, 240)
    for (const [x, y, r, k] of [
      [160, 120, 105, '#93bcc8'],
      [160, 120, 56, '#325274'],
      [110, 60, 14, '#dc4456'],
      [211, 175, 14, '#dc4456'],
      [120, 185, 13, '#dc4456'],
    ]) {
      g.beginPath()
      g.arc(x, y, r, 0, 2 * Math.PI)
      g.fillStyle = k
      g.fill()
    }
    return c.toDataURL()
  })
  const raw = {
    name: 'Local drawing.png',
    mimeType: 'image/png',
    buffer: Buffer.from(bytes.split(',')[1], 'base64'),
  }
  const importFile = async () => {
    await p.setInputFiles('#chatFile', raw)
    await wait('chatAttachment?.type==="image"')
  }
  const start = await run('JSON.stringify(doc)')
  await importFile()
  await p.locator('.cf-suggest').filter({ hasText: 'Image to icon' }).click()
  await wait('!chatBusy && !!messages.at(-1)?.iconDraft?.vector && !chatAttachment')
  await ask('Use the orchid palette with 5 colors and separate the regions')
  assert.deepEqual(
    await run(
      'Object.values((({parts,palette,colors})=>({parts,palette,colors}))(messages.at(-1).iconDraft.settings))',
    ),
    ['regions', 'orchid', 5],
  )
  const count = await run('IconTrace.inventory(messages.at(-1).iconDraft.vector).count')
  assert.ok(count > 5)
  assert.equal(await run('JSON.stringify(doc)'), start)
  await action('.ct-compare')
  await wait('dialog.open && $$(".ct-large img").every(img=>img.naturalWidth)')
  await p.keyboard.press('Escape')
  await action('.ct-full')
  await wait('dialog.open && $("#artParts").value==="regions"')
  assert.equal(await p.locator('#artPalette').inputValue(), 'orchid')
  assert.equal(await p.locator('#artColors').inputValue(), '5')
  assert.match(await p.locator('#styleStatus').innerText(), new RegExp(count + ' editable parts'))
  await click('[data-look=duo]')
  assert.equal(await p.locator('#artSwatches input').count(), 2)
  await p.locator('#artParts').selectOption('colors')
  assert.match(await p.locator('#styleStatus').innerText(), /3 editable parts/)
  await p.keyboard.press('Escape')
  await last('.ct-name').fill('Test drawing')
  await action('.ct-save')
  await wait('!!messages.at(-1).iconDraft.saved')
  const record = await run('personalStore("get",messages.at(-1).iconDraft.saved)')
  assert.equal(record.name, 'Test drawing')
  assert.ok(!record.originalImage)
  assert.notEqual(record.src, bytes)
  await action('.ct-insert')
  await wait('!!one()?.vector')
  assert.equal(await run('doc.things.length'), 1)
  assert.ok(await run('one().vector.regions.length===one().vector.layers.length'))
  assert.equal(await run('one().src===messages.at(-1).iconDraft.input.before'), false)
  await run('acts.parts()')
  await wait('dialog.open && !!$("#peExpand")')
  assert.equal(await p.locator('#peView [data-slot]').count(), count)
  await click('#peExpand')
  await p
    .locator('.pePick')
    .filter({ hasText: /Curve \d+/ })
    .nth(2)
    .click({ timeout: 2500 })
  await p.locator('#peFill').evaluate((node) => {
    node.value = '#bc5302'
    node.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await click('#peApply')
  await wait('!dialog.open')
  assert.equal(await run('Object.keys(one().parts).length'), 1)
  assert.equal(await run('Object.values(one().parts)[0].fill'), '#bc5302')
  await run('acts.undo();acts.undo()')
  assert.equal(await run('JSON.stringify(doc)'), start)
  await ask('Make it a teal silhouette')
  assert.deepEqual(await run('messages.at(-1).iconDraft.vector.layers.map(row=>row[0])'), ['#16847c'])
  await action('.ct-settings summary')
  await last('[aria-label="Background"]').selectOption('keep')
  assert.equal(await run('messages.at(-1).iconDraft.model.removed'), 0)
  assert.equal(sent.length, 0)
  await ask('What does a distribution mean?')
  assert.equal(sent.length, 1)
  assert.doesNotMatch(
    JSON.stringify(sent),
    /Local drawing|Test drawing|Orchid|orchid|silhouette|data:image|separate the regions/,
  )
  await run('resetChat();setSelection([])')
  await importFile()
  await ask('Apply Gaussian blur with sigma 1')
  await action('.ci-trace')
  await wait('!chatBusy && !!messages.at(-1)?.iconDraft?.vector')
  assert.equal(await run('messages.at(-1).iconDraft.input.label'), 'Processed image')
  assert.equal(await run('JSON.stringify(doc)'), start)
  await run('resetChat()')
  await p.evaluate((src) => {
    const layer = engine.item('image', 64, 35, 310, 230, { src, iconName: 'Original' })
    change(() => {
      doc.things.push(layer)
      sel = [layer.id]
    })
  }, bytes)
  const rawPage = await run('JSON.stringify(doc.things[0])')
  await ask('Make a flat icon from this image')
  await action('.ct-insert')
  await wait('doc.things.length===2')
  assert.equal(await run('JSON.stringify(doc.things[0])'), rawPage)
  assert.equal(sent.length, 1)
})
console.log(
  'Chat icon drafts, styles, individual shapes, local storage, editing, privacy and insertion passed.',
)
