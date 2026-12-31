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
  const paste = (text) =>
    p.locator('#prompt').evaluate((input, value) => {
      const data = new DataTransfer()
      data.setData('text/plain', value)
      const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data })
      input.dispatchEvent(event)
      return event.defaultPrevented
    }, text)
  const prompt = p.locator('#prompt')
  const ask = async (text) => {
    await prompt.fill(text)
    await prompt.press('Enter')
    await wait('!chatBusy && !messages.at(-1)?.data?.pending')
  }
  const last = (css) => p.locator('.bubble:not(.me)').last().locator(css)
  await run(
    'openPanel("assistant"); providers=[{id:"test",name:"Test",connected:true}];modelId="test";resetChat()',
  )
  const base = await run('JSON.stringify(doc)')
  assert.equal(await paste('ordinary text'), false)
  await prompt.fill('Plot an XY graph')
  const pasted =
    'Time\tSignal\tDescription\n1\t500.12345\tDo not plot this\n2\t600\tA\n3\t400\tB\n4\t450\tC'
  assert.equal(await paste(pasted), true)
  await wait('dialog.open && !!$("#pd-table")')
  assert.equal(await prompt.inputValue(), 'Plot an XY graph')
  assert.match(await p.locator('#pd-status').innerText(), /4 rows × 3 columns/)
  await p.locator('#pd-name').fill('Readings')
  await click('#pd-table')
  assert.equal(await run('chatAttachment.sheet.name'), 'Readings')
  assert.equal(await run('JSON.stringify(doc)'), base)
  assert.ok((await p.locator('.cf-suggest').count()) >= 1)
  await click('.cf-file')
  assert.equal(await p.locator('#pd-name').inputValue(), 'Readings')
  await click('#pd-sheet')
  await wait('!dialog.open')
  // An unrelated request with a pending worksheet stays in the composer.
  await ask('Write me a general introduction')
  assert.equal(sent.length, 0)
  assert.equal(await run('messages.length'), 0)
  assert.equal(await prompt.inputValue(), 'Write me a general introduction')
  await ask('Plot Signal vs Time')
  assert.ok(await run('!chatAttachment'))
  assert.deepEqual(await run('messages.at(-1).data.result.columns'), ['Time', 'Signal'])
  assert.equal(await run('JSON.stringify(doc)'), base)
  await last('.chatTool').first().click()
  await wait('$("#dlPreview svg")&&!$("#lab .lab-accept").disabled')
  await click('#lab .lab-cancel')
  await click('#labOverlay button[type=submit]')
  await wait('!$("#lab").open')
  await last('.cd-insert').click()
  await wait('doc.sheets?.length===1 && !!one()?.chart')
  assert.equal(await run('doc.sheets[0].name'), 'Readings')
  assert.equal(await run('one().chart.link.sheet===doc.sheets[0].id'), true)
  assert.deepEqual(await run('one().chart.link.options.columns'), [0, 1])
  assert.equal(sent.length, 0)
  await ask('What does a control group mean?')
  assert.equal(sent.length, 1)
  assert.doesNotMatch(sent[0], /500\.12345|Do not plot this|Plot Signal vs Time|Readings/)
  await run('acts.undo()')
  assert.equal(await run('JSON.stringify(doc)'), base)
  assert.equal(await run('messages.find(m=>m.data).data.sample.name'), 'Readings')
  await run('acts.redo()')
  assert.equal(await run('messages.find(m=>m.data).data.sample'), null)
  await run('acts.undo()')
  await click('.cd-insert')
  await wait('doc.sheets?.length===1 && !!one()?.chart')
  assert.equal(await run('doc.sheets[0].name'), 'Readings')
  await run('acts.undo()')
  await run('resetChat()')
  await p.setInputFiles('#chatFile', {
    name: 'More readings.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('X,Y\n12,5\n20,8\n22,9\n27,10'),
  })
  await wait('dialog.open && !$("#pd-table").disabled')
  await click('[data-pd="xy"]')
  await wait('!dialog.open && chatAttachment')
  await prompt.press('Enter')
  await wait('!chatBusy && !messages.at(-1)?.data.pending')
  assert.deepEqual(await run('messages.at(-1).data.result.columns'), ['X', 'Y'])
  assert.equal(await run('messages.at(-1).labOptions["data:xy"].mark'), 'linepoints')
  await run('resetChat()')
  const book = await run(
    'LabUI.request("workbook",{format:"xlsx",tables:[{name:"Trial 1",headers:["Before","After"],rows:[[1,4],[2,4],[3,7],[4,6],[5,11]]},{name:"Trial 2",headers:["Time","Reading"],rows:[[0,1],[1,3],[2,2],[3,1]]}]})',
  )
  await p.setInputFiles('#chatFile', {
    name: 'Trials.xlsx',
    mimeType: book.mimeType,
    buffer: Buffer.from(book.bytes, 'base64'),
  })
  await wait('!!$("#cf-source-use")&&!$("#cf-source-use").disabled')
  assert.equal(await p.locator('#cf-source-sheet option').count(), 2)
  await p.locator('#cf-source-sheet').selectOption('1')
  await wait('!$("#cf-source-use").disabled && $("#cf-source-preview").textContent.includes("Trial 2")')
  await click('#cf-source-use')
  await wait('!!chatAttachment')
  const tab = await run('activeDraft')
  await run('replaceDoc(engine.validate({name:"New page",w:850,h:600,things:[]}))')
  assert.equal(await run('chatAttachment'), null)
  await click('#ftRow [data-tab="' + tab + '"] .ft-name')
  await wait('!!chatAttachment')
  assert.equal(await run('chatAttachment.sheet.name'), 'Trial 2')
  await ask('Plot Reading vs Time')
  await last('.cd-insert').click()
  await wait('doc.sheets?.length===1')
  assert.equal(await run('doc.sheets[0].name'), 'Trial 2')
  assert.equal(await run('doc.sheets[0].rows[1][1]'), 3)
  assert.equal(sent.length, 1)
  await run('resetChat()')
  assert.equal(await paste(pasted), true)
  await click('#pd-table')
  await click('.cf-detach')
  assert.equal(await run('chatAttachment'), null)
  assert.equal(await prompt.inputValue(), '')
})
console.log(
  'Chat attachments, native workbook selection, paste, preview, tab isolation, privacy and undo passed.',
)
