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
  const original = await run('JSON.stringify(doc)')
  assert.equal(await p.locator('#chatMode').count(), 0)

  await click('#chatSkills')

  await click('[data-skill=build]')
  assert.equal(await run('chatSkill'), 'build')
  await message('DNA, RNA and protein')
  assert.equal(await run('chatSkill'), '')
  await wait('$(".chatPreview")?.naturalWidth>0')
  await message('Make it a cycle')
  assert.equal(await run('messages.at(-1).plan.layout'), 'cycle')
  await message('Use the teal palette')
  assert.equal(await run('messages.at(-1).plan.palette'), 'teal')
  await message('Add protein folding after protein')
  assert.deepEqual(await run('messages.at(-1).plan.steps.map(s=>s.label)'), [
    'DNA',
    'RNA',
    'protein',
    'protein folding',
  ])
  await message('Remove the last step')
  await message('Change the title to “Gene expression”')
  await message('Make it a pathway')
  assert.deepEqual(await run('messages.at(-1).plan.steps.map(s=>s.label)'), ['DNA', 'RNA', 'protein'])
  assert.equal(await run('JSON.stringify(doc)'), original)
  await wait('$(".bubble:last-of-type .chatPreview")?.naturalWidth>0')

  await p.locator('.reviewDraft').last().click()
  await wait('!!$("#diagram svg")')

  await click('#placeDraft')
  await wait('!dialog.open&&doc.things.length>6')
  assert.equal(await run('panel'), 'assistant')
  assert.ok(await run('messages.at(-1).text.includes("Inserted")'))

  await run('acts.undo()')
  assert.equal(await run('JSON.stringify(doc)'), original)
  await p.locator('#prompt').fill('/bu')
  await p.keyboard.press('Enter')
  assert.equal(await run('chatSkill'), 'build')
  await p.keyboard.press('Backspace')
  assert.equal(await run('chatSkill'), '')
  await click('[data-a=clearChat]')
  await message('Build a figure showing Input → Encoder → Classifier')
  assert.deepEqual(await run('messages.at(-1).plan.steps.map(s=>s.label)'), [
    'Input',
    'Encoder',
    'Classifier',
  ])
  await message('How do I edit one DNA strand?')
  assert.ok(await run('messages.at(-1).actions?.includes("panel:brushes")'))
  await message('Add a 24 base pair DNA brush')
  assert.ok(await run('!!messages.at(-1).proposal'))
  await run('acts.builder()')
  assert.equal(await run('chatSkill'), 'build')
  await click('.manualPlan')
  await wait('!!$("#steps .step")')
  await p.keyboard.press('Escape')
  await wait('!dialog.open')
})
