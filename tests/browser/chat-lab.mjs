import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  await run('openPanel("assistant")')
  const message = async (text) => {
    const n = await run('messages.length')
    await p.locator('#prompt').fill(text)
    await p.keyboard.press('Enter')
    await wait('!chatBusy&&messages.length>=' + String(n + 2))
  }

  await run(
    'change(()=>{doc.sheets=[Worksheets.asSheet({headers:["Time","Change"],rows:[[0,1],[1,2],[2,4],[3,8]]},"Signal","sheet1"),Worksheets.asSheet({headers:["X","Y"],rows:[[1,3],[2,9],[3,18],[4,21],[5,26],[6,33]]},"Measurements","sheet2")];});openPanel("assistant")',
  )
  const last = () => p.locator('.bubble:not(.me)').last()
  const chosen = () => last().locator('.chatWorksheet select')
  const open = () => last().locator('.chatTool').first().click()
  const ready = () =>
    wait(
      '!!$("#dlPreview svg")&&!$("#lab .lab-accept").disabled && !$("#dlPreview").classList.contains("is-pending")',
    )
  const close = async () => {
    await click('#lab .lab-cancel')
    await wait('!$("#lab").open')
  }
  await click('#chatSkills')
  const shortcuts = await p
    .locator('#chatChoices button')
    .evaluateAll((nodes) => nodes.map((b) => b.dataset.skill))
  assert.deepEqual(shortcuts, await run('AssistantSkills.skills.map(s=>s.id)'))
  assert.ok(shortcuts.includes('present'))
  assert.equal(new Set(shortcuts).size, shortcuts.length)

  await click('[data-skill=plot]')
  await message('A scatterplot')
  assert.equal(await run('messages.at(-1).actions?.[0]'), 'data:xy')
  await chosen().selectOption('sheet2')

  await open()
  await ready()
  assert.equal(await run('$("#lab [data-bind=sheetSelect]").value'), 'sheet2')
  assert.equal(await run('$("#lab [data-bind=\\"option.mark\\"]").value'), 'points')
  await click('#lab .lab-accept')
  await wait('!$("#lab").open&&doc.things.length>0')
  assert.equal(await run('doc.things.at(-1).chart.link.sheet'), 'sheet2')
  assert.equal(await run('doc.things.at(-1).chart.link.options.mark'), 'points')
  await run('sel=[doc.things.at(-1).id];paint();openPanel("assistant")')
  const unchanged = await run('JSON.stringify(doc)')
  await message('Run a paired t test')
  assert.equal(await run('messages.at(-1).actions[0]'), 'data:paired')
  assert.equal(await chosen().inputValue(), 'sheet2')

  await open()
  await ready()
  assert.equal(await run('$("#lab [data-bind=sheetSelect]").value'), 'sheet2')
  await close()
  assert.equal(await run('JSON.stringify(doc)'), unchanged)
  await message('Make a kymograph of my stack')
  assert.equal(await run('messages.at(-1).actions[0]'), 'lab:lineScan')
  await open()
  await wait('$("#slRoot")?.getAttribute("aria-busy")==="false"')
  assert.ok(await run('!!$("#slMap")'))
})
