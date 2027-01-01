import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  await p.setViewportSize({ width: 1450, height: 1110 })
  await run('openImageLab()')
  const step = (cmd) => click('#lab [data-cmd="' + cmd + '"]:visible')
  const arg = (k) => p.locator('#ilSettings [data-bind="arg.' + k + '"]')
  const valid = async () => {
    await p.waitForTimeout(360)
    await wait('!$("#labStatus").classList.contains("lab-busy")')
    const err = await run('$("#labStatus").textContent')
    assert(!(await run('$("#labStatus").classList.contains("lab-error")')), err)
  }
  const fill = async (k, v) => {
    await arg(k).fill(String(v))
    await arg(k).press('Tab')
  }
  const drag = async (a, b, c, d, shift = false) => {
    const box = await p.locator('#ilBitmap').boundingBox()
    const xy = (x, y) => [box.x + x * box.width, box.y + y * box.height]
    if (shift) await p.keyboard.down('Shift')
    await p.mouse.move(...xy(a, b))
    await p.mouse.down()
    await p.mouse.move(...xy(c, d), { steps: 12 })
    await p.mouse.up()
    if (shift) await p.keyboard.up('Shift')
    await valid()
  }
  const choose = async () => {
    await step('side:region')
    await step('op:overlay.annotate')
    await valid()
  }
  const apply = async () => {
    await step('apply')
    await valid()
  }
  const edit = async () => {
    await step('side:region')
    await step('op:overlay.edit')
    await valid()
  }
  await wait('$("#ilBitmap").naturalWidth>0')
  await choose()
  await arg('kind').selectOption('Ellipse')
  await fill('label', 'Field A')
  await valid()
  assert.match(await run('$("#ilHint").textContent'), /Draw ellipse/)
  await step('tool:hand')
  assert.equal(await run('$("#ilViewport").dataset.annotation'), '')
  await step('annotationDraw')
  assert.equal(await run('$("#ilViewport").dataset.annotation'), 'Ellipse')
  await drag(0.065, 0.19, 0.348, 0.47, true)
  assert.equal(await arg('w').inputValue(), await arg('h').inputValue())

  await apply()
  await choose()
  await fill('label', 'Field B')
  await valid()
  await drag(0.41, 0.44, 0.72, 0.69)
  await apply()
  await choose()
  await arg('kind').selectOption('Text')
  await valid()
  await fill('text', 'Signal α')
  await fill('angle', 12)
  await arg('bold').check()
  await valid()
  await drag(0.45, 0.24, 0.46, 0.24)

  await apply()
  await edit()
  assert.equal(await p.locator('.il-annotations .il-series-rows button').count(), 3)
  await arg('action').selectOption('Show labels')
  await step('annotationPick:2')
  await valid()
  await arg('background').check()
  await valid()
  assert.equal(await arg('indices').inputValue(), '1-2')

  await apply()
  await edit()
  await arg('action').selectOption('Move')
  await valid()
  await drag(0.16, 0.27, 0.25, 0.32)
  assert(+(await arg('dx').inputValue()) > 30)
  await apply()
  await edit()
  await arg('action').selectOption('Select')
  await step('annotationPick:2')
  await valid()
  await apply()
  await step('side:region')

  await step('accept')
  await wait('!$("#lab").open')

  const data = await run('doc.things.at(-1).imageLab.recipe.steps')
  assert.deepEqual(
    data.map((s) => s.params.kind || s.params.action),
    ['Ellipse', 'Rectangle', 'Text', 'Show labels', 'Move', 'Select'],
  )
  assert.equal(data[2].params.angle, 12)
  assert.equal(data[2].params.bold, true)
  const before = await run('JSON.stringify(doc)')
  await run('setSelection([doc.things.at(-1).id])')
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
  const ready = async () => {
    await wait('!chatBusy && !messages.at(-1)?.image?.pending')
    if (await last('.ci-preview').count()) {
      await last('.ci-preview').click()
      await wait('!messages.at(-1).image.pending')
    }
    const error = await run('messages.at(-1).image?.error')
    assert.ok(!error, error)
    assert.ok(await run('!!messages.at(-1).image?.input'), await run('messages.at(-1).text'))
  }
  const ask = async (text) => {
    const n = await run('messages.length')
    await p.locator('#prompt').fill(text)
    await p.locator('#prompt').press('Enter')
    await wait('!chatBusy&& messages.length>=' + String(n + 2))
    await ready()
  }
  await ask('Rename annotation 2 to "Window B"')
  await ask('Add overlay text "Edge" at 122, 85')
  await ask('Make it bold')
  await ask('Tilt it by 14 degrees')
  const steps = await run('messages.at(-1).image.input.recipe.steps')
  assert.equal(steps.length, 8)
  assert.equal(steps[6].params.label, 'Window B')
  assert.equal(steps[7].params.text, 'Edge')
  assert.equal(steps[7].params.bold, true)
  assert.equal(steps[7].params.angle, 14)
  assert.equal(await run('JSON.stringify(doc)'), before)
  assert.equal(sent.length, 0)
})
