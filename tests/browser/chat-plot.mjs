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
  const prompt = p.locator('#prompt')
  const ask = async (text) => {
    const n = await run('messages.length')
    await prompt.fill(text)
    await prompt.press('Enter')
    await wait('!chatBusy && messages.length>=' + String(n + 2) + ' && !messages.at(-1)?.data?.pending')
  }
  const last = (css) => p.locator('.bubble:not(.me)').last().locator(css)
  const action = (css) => last(css).first().click({ timeout: 2600 })
  await run(
    'openPanel("assistant"); providers=[{id:"test",name:"Test",connected:true}]; modelId="test";resetChat()',
  )
  const start = await run('JSON.stringify(doc)')
  await prompt.evaluate((input) => {
    const clip = new DataTransfer()
    clip.setData('text/plain', 'Time\tSignal\n0\t5\n1\t10\n2\t7\n3\t13')
    input.dispatchEvent(
      new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: clip }),
    )
  })
  await wait('dialog.open && !!$("#pd-table")')
  await p.locator('#pd-name').fill('Readings')
  await click('#pd-table')
  await ask('Plot Signal vs Time')
  await action('.cp-enlarge')
  await wait('dialog.open && $(".cp-large img")?.naturalWidth>0')
  await p.keyboard.press('Escape')
  await ask('Swap the axes')
  assert.deepEqual(await run('messages.at(-1).plotEdit?.chart.link.options.columns'), [1, 0])
  assert.match(await last('.cp-summary').innerText(), /X · Signal\s+Y · Time/)
  await ask('Use lines and points and make the first series teal')
  const draft = await run('messages.at(-1).plotEdit.chart')
  assert.equal(draft.style.tones[0].color, '#16847c')
  assert.equal(draft.link.options.mark, 'linepoints')
  assert.equal(await run('JSON.stringify(doc)'), start)
  await action('.cp-apply')
  const target = await run('one().id')
  assert.equal(await run('doc.sheets.length'), 1)
  assert.deepEqual(await run('one().chart'), draft)
  assert.equal(await run('one().chart.link.sheet===doc.sheets[0].id'), true)
  await ask('Label the Y axis “Time (min)” and set the title to “New response”')
  assert.equal(await last('.cp-apply').innerText(), 'Update graph')
  assert.equal(await run('one().chart.style.title'), undefined)
  await action('.cp-apply')
  assert.equal(await run('one().id'), target)
  assert.equal(await run('one().chart.style.y'), 'Time (min)')
  assert.equal(await run('one().chart.style.title'), 'New response')
  await run('acts.undo();sel=[doc.things.at(-1).id];paint()')
  assert.deepEqual(await run('one().chart'), draft)
  await ask('Make it square and hide the grid')
  await action('.cp-copy')
  assert.notEqual(await run('one().id'), target)
  assert.equal(await run('one().chart.style.ratio'), 'square')
  assert.equal(await run('doc.sheets.length'), 1)
  assert.deepEqual(
    await run(
      'doc.things.filter(o=>o.chart?.plot).slice(-2).map(o=>o.chart.link.sheet===doc.sheets[0].id)',
    ),
    [true, true],
  )
  await ask('Use a dotted grid')
  assert.equal(await last('.cp-apply').count(), 1)
  await run('change(()=>{one().chart.style.title="Other"})')
  assert.equal(await last('.cp-apply').count(), 0)
  assert.match(await last('.cd-warn').innerText(), /changed/)
  await run('acts.undo();acts.undo();acts.undo()')
  assert.equal(await run('JSON.stringify(doc)'), start)
  assert.equal(sent.length, 0)
  await ask('What does a distribution mean?')
  assert.equal(sent.length, 1)
  assert.doesNotMatch(
    JSON.stringify(sent),
    /Time \(min\)|Readings|New response|Swap the axes|Signal|series teal|square|dotted/,
  )
  await run(
    'resetChat();change(()=>{doc.sheets=[Worksheets.asSheet({headers:["Area"],rows:[[1],[9],[4],[6],[6],[5]]},"Sizes","sizes")]})',
  )
  await ask('Plot a histogram of Area with 12 bins')
  assert.equal(await run('messages.at(-1).labOptions["data:hist"].bins'), 12)
  await action('.cd-settings summary')
  const bins = last('.cd-settings input')
  await bins.fill('6')
  await bins.press('Enter')
  assert.equal(await last('.cd-insert').count(), 0)
  await action('.cd-preview')
  await wait('!messages.at(-1)?.data?.pending')
  await action('.cp-revise button')
  assert.equal(await p.locator('[aria-label="Stop revising graph"]').count(), 1)
  await ask('Switch to percent')
  assert.equal(await run('messages.at(-1).plotEdit.chart.link.options.binMode'), 'percent')
  await action('.cp-apply')
  assert.equal(await run('one().chart.link.options.bins'), 6)
  assert.equal(await run('one().chart.link.options.binMode'), 'percent')
  await ask('Use 800 bins')
  assert.match(await p.locator('.bubble:not(.me)').last().innerText(), /500/)
  assert.equal(await run('one().chart.link.options.bins'), 6)
})
console.log(
  'Revising graphs in chat, local data, linked copies, settings, stale proposals and undo passed.',
)
