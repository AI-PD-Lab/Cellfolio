import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'

await inStudio(async ({ page: p, run, click, wait }) => {
  const sent = []
  await p.route('**/api/assistant*', (route) => {
    sent.push(route.request().postData())
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ text: 'Answer' }) })
  })
  const last = (css) => p.locator('.bubble:not(.me)').last().locator(css)
  const ask = async (text) => {
    const n = await run('messages.length')
    await p.fill('#prompt', text)
    await p.keyboard.press('Enter')
    await wait('!chatBusy && messages.length>=' + String(n + 2))
  }
  await run(
    'openPanel("assistant"); providers=[{id:"test",name:"Test",connected:true}];modelId="test";resetChat()',
  )
  const baseline = await run('JSON.stringify(doc)')
  await ask('Suggest graphs for this table')
  assert.match(await last('.cg-open').innerText(), /Compare graphs/)
  await run('resetChat()')
  await p.setInputFiles('#chatFile', {
    name: 'Readings.tsv',
    mimeType: 'text/plain',
    buffer: Buffer.from(
      'Time\tChange\tCondition\tVelocity\n0\t1.3\tA\t3\n1\t500.12345\tB\t1.5\n2\t2.1\tA\t0.5\n3\t1.9\tB\t1.4\n4\t2.8\tA\t2.3\n5\t3.8\tB\t1.7\n',
    ),
  })
  await wait('dialog.open && !!$("#pd-table")')
  await click('#pd-table')
  await click('.cg-starter')
  await last('.cg-review').waitFor()
  await wait('!chatBusy && $("#chatPane .cg-preview img")?.naturalWidth>0')
  assert.equal(await run('!!chatAttachment'), false)
  assert.equal(await run('messages.at(-1).exploration.state.views.length'), 4)
  assert.equal(await run('getComputedStyle($(".cg-review")).color'), 'rgb(255, 255, 255)')
  await ask('Use Velocity as response')
  await ask('Only histogram and summary')
  await ask('Move panel 2 first')
  await ask('Use one column')
  await ask('Animate the panels')
  assert.deepEqual(await run('messages.at(-1).exploration.state.views'), ['summary', 'histogram'])
  assert.deepEqual(await run('messages.at(-1).exploration.state.roles.values'), [3])
  assert.equal(await run('messages.filter(m=>m.exploration).length'), 4)
  assert.ok(await run('messages.every(m=>m.localOnly)'))
  assert.equal(await run('JSON.stringify(doc)'), baseline)
  await last('.cg-review').click()
  await wait('$("#gePage img")?.naturalWidth>0')
  assert.equal(await p.locator('#graphExplorer [data-f=columns]').inputValue(), '1')
  assert.ok(await p.isChecked('#graphExplorer [data-f=animate]'))
  await click('#graphExplorer [data-ge=close]')
  await wait('!$("#graphExplorer")')
  assert.equal(await run('JSON.stringify(doc)'), baseline)
  await last('.cg-review').click()
  await click('#graphExplorer [data-ge=place]')
  await wait('!$("#graphExplorer")')
  assert.equal(await run('doc.sheets.length'), 1)
  assert.equal(await run('doc.storyboard.length'), 2)
  assert.equal(await run('doc.things.filter(o=>o.chart?.link?.sheet===doc.sheets[0].id).length'), 2)
  assert.equal(
    await run('doc.things.filter(o=>o.chart).every(o=>o.chart.link.options.columns[0]===3)'),
    true,
  )
  assert.equal(sent.length, 0)
  await ask('What does a control group mean?')
  assert.equal(sent.length, 1)
  assert.doesNotMatch(
    sent[0],
    /500\.12345|Condition|Readings|Use Velocity|Only histogram|Move panel|Animate the panels/,
  )
  await run('acts.undo()')
  assert.equal(await run('JSON.stringify(doc)'), baseline)
  await run(
    'change(()=>{const t=Worksheets.asSheet({headers:["Time","Change"],rows:[[0,1.3],[1,1.6],[2,2.1]]},"Trial","trial");doc.sheets=[t,{...clone(t),id:"second",name:"Follow up"}]});resetChat()',
  )
  await ask('What could I plot from my worksheet?')
  assert.equal(await last('.cg-sheets option').count(), 2)
  await last('.cg-sheets').selectOption('second')
  await last('.cg-open').click()
  await wait('$("#graphExplorer")?.open')
  assert.equal(await p.locator('[data-f=source] option:checked').innerText(), 'Follow up')
  await p.keyboard.press('Escape')
  await wait('!$("#graphExplorer")')
  await ask('Suggest graphs from worksheet Trial')
  assert.equal(await run('messages.at(-1).exploration.state.sheet'), 'trial')
  await run('doc.sheets[0].rows[0][1]=4')
  await ask('Add summary')
  assert.match(await run('messages.at(-1).text'), /changed/)
  assert.equal(sent.length, 1)
  console.log(
    'Local graph drafts, connected-provider privacy, panel order, playback, stale worksheet and undo passed.',
  )
})
