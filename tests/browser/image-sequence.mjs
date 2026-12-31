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
  const source = await run(
    'LabUI.request("image",{sources:[{sample:"spots"}],recipe:{steps:[]},maxSide:960})',
  )
  const raw = {
    name: 'Trial.png',
    mimeType: 'image/png',
    buffer: Buffer.from(source.preview.split(',')[1], 'base64'),
  }
  const original = await run('JSON.stringify(doc)')
  await p.setInputFiles('#chatFile', raw)
  await wait('chatAttachment?.type==="image"')
  await ask('Gaussian blur with sigma 1.5')
  const steps = () => run('messages.at(-1).image.input.recipe.steps')
  const before = await run('messages.at(-1).image.before')
  assert.equal((await steps())[0].params.sigma, 1.5)
  await ask('Set sigma to 3')
  assert.equal((await steps()).length, 1)
  assert.equal((await steps())[0].params.sigma, 3)
  const blurred = await run('messages.at(-1).image.after')
  await ask('Now invert it')
  assert.equal((await run('messages.at(-1).image.before')) === blurred, true)
  await last('.ci-origin select').selectOption('original')
  assert.equal((await run('messages.at(-1).image.before')) === before, true)
  assert.equal((await steps()).length, 2)
  await ask('Then show a histogram with 20 bins')
  assert.equal(await run('messages.at(-1).image.outcome.tables.at(-1).rows'), 20)
  await ask('Use 12 bins')
  assert.equal(await run('messages.at(-1).image.outcome.tables.at(-1).rows'), 12)
  assert.equal(await last('.ci-history ol li').count(), 3)
  assert.deepEqual(
    (await steps()).map((s) => s.op),
    ['filters.gaussian', 'edit.invert', 'analyze.histogram'],
  )
  await last('.ci-picker summary').click()
  await last('.ci-picker input').fill('filters.median')
  await last('[title="image:filters.median"]').click({ timeout: 2600 })
  await ready()
  await ask('Set the radius to 2')
  await ask('Move it before measurements')
  assert.deepEqual(
    (await steps()).map((s) => s.op),
    ['filters.gaussian', 'edit.invert', 'filters.median', 'analyze.histogram'],
  )
  assert.equal((await steps())[2].params.radius, 2)
  assert.equal(await run('JSON.stringify(doc)'), original)
  await last('.ci-output select').selectOption('p0')
  await last('.ci-copy').click()
  await wait('!messages.at(-1).image.pending')
  assert.equal(await run('doc.things.length'), 2)
  assert.equal(await run('doc.things[0].imageLab.recipe.steps.length'), 4)
  assert.equal(await run('doc.things[1].chart.imageResult.image===doc.things[0].id'), true)
  await run('acts.undo()')
  assert.equal(await run('JSON.stringify(doc)'), original)
  assert.equal(sent.length, 0)
  await p.locator('#prompt').fill('What are figures?')
  await p.locator('#prompt').press('Enter')
  await wait('!chatBusy')
  assert.equal(sent.length, 1)
  assert.doesNotMatch(
    JSON.stringify(sent),
    /data:image|sigma|invert|histogram|radius|Trial.png|measurements/,
  )
  await run('resetChat();modelId="built-in";providers=[builtInChatTools()]')
  await ask('Gaussian blur')
  assert.ok(await run('messages.at(-1).image.sample'))
  await ask('Then show an image histogram with 24 bins')
  assert.equal(await run('messages.at(-1).image.outcome.tables.at(-1).rows'), 24)
  assert.ok(await run('messages.at(-1).image.input.sources[0].sample'))
  await last('.ci-copy').click()
  await wait('!!messages.at(-1).image.receipt')
  await run('resetChat();setSelection([doc.things[0].id])')
  await ask('Apply Gaussian blur with sigma 1')
  await ask('Then invert the image')
  assert.ok(await last('.ci-apply').isVisible())
  await run('setSelection([])')
  assert.equal(await last('.ci-apply').count(), 0)
  assert.match(await last('.cd-warn').innerText(), /selection|source/)
  await run('setSelection([doc.things[0].id])')
  assert.ok(await last('.ci-apply').isVisible())
})
console.log(
  'Photo follow-ups, comparison to original, measurement order, fresh selections, privacy and undo passed.',
)
