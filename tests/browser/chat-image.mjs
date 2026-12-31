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
    'openPanel("assistant");providers=[{id:"test",name:"Test",connected:true}];modelId="test";resetChat()',
  )
  const last = (s) => p.locator('.bubble:not(.me)').last().locator(s)
  const act = async (css) => last(css).first().click()
  const ready = async () => {
    await wait('!chatBusy && !messages.at(-1)?.image?.pending')
    assert.equal(await run('messages.at(-1)?.image?.error'), undefined)
  }
  const ask = async (text) => {
    await p.fill('#prompt', text)
    await p.locator('#prompt').press('Enter')
    await ready()
  }
  const press = async (css) => {
    await act(css)
    await ready()
  }
  const source = await run(
    'LabUI.request("image",{sources:[{sample:"spots"}],recipe:{steps:[]},export:"png"})',
  )
  const raw = {
    name: 'Local signal.png',
    mimeType: 'image/png',
    buffer: Buffer.from(source.preview.split(',')[1], 'base64'),
  }
  await p.setInputFiles('#chatFile', raw)
  await wait('chatAttachment?.type==="image"')
  assert.equal(await p.locator('.cf-suggest').count(), 4)
  await click('.cf-file')
  assert.ok(await p.locator('.ci-check img').isVisible())
  await p.keyboard.press('Escape')
  await ask('Show an image histogram with 50 bins')
  assert.equal(sent.length, 0)
  assert.equal(await run('doc.things.length'), 0)
  assert.equal(await run('messages.at(-1).image.outcome.tables[0].rows'), 50)
  assert.equal(await last('.ci-output select').inputValue(), 'p0')
  await wait('!!$(".ci-result .cd-plot")?.naturalWidth')
  await press('.ci-copy')
  assert.equal(await run('doc.things.length'), 2)
  assert.ok(
    await run(
      'doc.things[0].imageLab.sources[0].bytes===messages.at(-1).image.attachment.input.sources[0].bytes',
    ),
  )
  assert.ok(await run('doc.things[0].id===doc.things[1].chart.imageResult.image'))
  const graph = () => run('JSON.stringify(doc.things[1].chart.plot.series)')
  const original = await graph()
  await run('setSelection([doc.things[0].id])')
  await ask('Apply Gaussian blur with sigma 3.5')
  assert.equal(await last('[data-property=sigma]').inputValue(), '3.5')
  assert.equal(await last('.ci-order select').inputValue(), 'after')
  await press('.ci-apply')
  assert.ok(original === (await graph()))
  assert.equal(await run('one().imageLab.recipe.steps.at(-1).op'), 'filters.gaussian')
  await run('acts.undo(); setSelection([doc.things[0].id])')
  await last('.ci-order select').selectOption('before')
  await press('.ci-preview')
  assert.ok(await last('.ci-body .cd-plot').isVisible())
  await act('.ci-expand')
  await wait('!!$(".ci-large .ci-split")')
  assert.equal(await p.locator('.ci-large .ci-view').getAttribute('data-mode'), '1')
  await p.locator('.ci-large .ci-split').press('ArrowRight')
  assert.match(await p.locator('.ci-large .ci-view').getAttribute('style'), /51%/)
  await p.keyboard.press('Escape')
  await last('input[data-property=sigma]').fill('8.2')
  assert.equal(await last('.ci-copy').count(), 0)
  await press('.ci-preview')
  await last('.ci-tab').nth(1).click()
  assert.equal(await last('.ci-view').getAttribute('data-mode'), '1')
  await press('.ci-apply')
  assert.ok(original !== (await graph()))
  assert.deepEqual(await run('one().imageLab.recipe.steps.map(s=>s.op)'), [
    'filters.gaussian',
    'analyze.histogram',
  ])
  assert.match(await last('.ci-image').innerText(), /8\.2/)
  await run('acts.undo()')
  assert.ok(original === (await graph()))
  await ask('What does illustration mean?')
  assert.equal(sent.length, 1)
  assert.doesNotMatch(sent[0], /Show an image histogram|iVBORw0KGgo|data:image\/|base64/)
  await run('setSelection([])')
  await ask('Analyze particles')
  await press('.ci-preview')
  assert.ok(await run('messages.at(-1).image.outcome.tables[0].rows===30'))
  await last('.ci-result summary').click()
  assert.equal(await last('.ci-result tbody tr').count(), 12)
  await press('.ci-copy')
  assert.equal(await run('doc.sheets[0].rows.length'), 30)
  assert.ok(await run('doc.sheets[0].example && doc.sheets[0].imageResult.image===one().id'))
  const a = await run('one().id')
  await ask('Set brightness to -10')
  await press('.ci-copy')
  assert.notEqual(await run('one().id'), a)
  assert.equal(await run('one().imageLab.recipe.layers.at(-1).params.brightness'), -10)
  await run('setSelection([doc.things[0].id])')
  await ask('Gaussian blur')
  assert.equal(await last('.ci-apply').count(), 1)
  await run('setSelection([doc.things.at(-1).id])')
  assert.equal(await last('.ci-apply').count(), 0)
  await press('.ci-preview')
  await act('.ci-settings')
  await wait('$("#lab").open&&!!$("#ilHistory .il-step")')
  assert.match(await p.locator('#ilHistory .il-step-title').last().innerText(), /Gaussian/)
  await click('#lab .lab-cancel')
  await click('#labOverlay button[type=submit]')
  await wait('!$("#lab").open')
  await run('resetChat();setSelection([])')
  // Clipboard images enter the same local queue and never fall through to
  // the canvas-level paste handler.
  const snapshot = await run('JSON.stringify(doc)')
  await p.locator('#prompt').evaluate((input, b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
    const transfer = new DataTransfer()
    transfer.items.add(new File([bytes], 'Clipboard.png', { type: 'image/png' }))
    input.dispatchEvent(
      new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: transfer }),
    )
  }, raw.buffer.toString('base64'))
  await wait('chatAttachment?.type==="image"')
  await click('.cf-suggest')
  await ready()
  await wait('!messages.at(-1)?.image?.pending && !!messages.at(-1)?.image?.outcome')
  assert.ok(snapshot === (await run('JSON.stringify(doc)')))
  assert.equal(sent.length, 1)
})
console.log(
  'Image attachments, history order, adjustments, linked output, comparison, stale inputs, privacy and undo passed.',
)
