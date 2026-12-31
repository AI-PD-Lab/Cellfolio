import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { engine as E, root } from '../../scripts/common.mjs'
import { inStudio } from './harness.mjs'
const source = E.author.ProjectPackage.read(
  new Uint8Array(readFileSync(join(root, 'docs/lessons/learning-curves.cfpack'))),
)
await inStudio(async ({ page: p, run, click, wait }) => {
  await run('replaceDoc(engine.validate(' + JSON.stringify(source) + '))')
  await run('setSelection([])')
  const model = await run('JSON.stringify(doc)')
  const key = (action) => '#storyEditor [data-st="' + action + '"]'
  const field = (k) => '#storyEditor [data-field="' + k + '"]'

  await run('openPanel("assistant")')
  const last = () => p.locator('.bubble:not(.me)').last()
  const ask = async (text) => {
    const n = await run('messages.length')
    await p.fill('#prompt', text)
    await p.locator('#prompt').press('Enter')
    await wait('!chatBusy&&messages.length>=' + String(n + 2))
    assert.ok(await run('!!messages.at(-1)?.story'), await run('messages.at(-1)?.text'))
    assert.ok(await run('messages.slice(-2).every(m=>m.localOnly)'))
    assert.equal(await run('chatSkill'), '')
    await last()
      .locator('.cs-story img')
      .evaluate((img) => img.decode())
  }
  const tap = (value) =>
    last()
      .locator('[data-cs="' + value + '"]')
      .click()
  await ask('Reveal this figure in six steps')
  await tap('next')
  await tap('next')
  assert.equal(await run('messages.at(-1).story.plan.step'), 3)
  await ask('Use a 0.6 second fade between steps')
  await ask('Hold the fourth step for 3 seconds')
  assert.equal(await run('JSON.stringify(doc)'), model)
  await tap('review')
  await wait('$("#storyEditor")?.open')
  assert.equal(await p.inputValue(field('hold')), '3')
  assert.equal(await p.inputValue(field('duration')), '0.6')
  await click(key('cancel'))
  await wait('!$("#storyEditor")')
  assert.equal(await run('JSON.stringify(doc)'), model)
  await ask('Make step 2 a little longer')
  await ask('Swap steps 5 and 6')
  await tap('review')
  await wait('$("#storyEditor")?.open')
  await click(key('apply'))
  await wait('!$("#storyEditor")')
  const result = await run('doc.storyboard')
  assert.ok(result.every((s) => s.transitionMs === 600))
  assert.deepEqual(
    result.map((s) => s.holdMs),
    [1200, 1320, 1200, 3000, 1200, 1200],
  )
  assert.match(result[4].name, /loss/i)
  assert.equal(await run('JSON.stringify(doc.things)'), JSON.stringify(JSON.parse(model).things))
  await ask('Play it')
  await wait(
    '$("#storyEditor")?.open && $("#storyEditor").classList.contains("stPlaying") && Number($("#stSeek").value)>0',
  )
  await click(key('exit'))
  await click(key('cancel'))
  await wait('!$("#storyEditor")')
  await run('acts.undo()')
  assert.equal(await run('JSON.stringify(doc)'), model)
  await wait('!document.querySelector("#messages [data-cs=review]")')
  assert.equal(await run('!!$("#storyEditor")'), false)
  assert.match(await last().innerText(), /page has changed/)
  await click('#chatSkills')
  await click('[data-skill=present]')
  assert.equal(await run('chatSkill'), 'present')
  await ask('Three slides, 2 seconds each')
  assert.match(await last().innerText(), /3 steps/)
  await tap('review')
  await wait('$("#storyEditor")?.open')
  assert.equal(await p.inputValue(field('hold')), '2')
  await click(key('cancel'))
  await wait('!$("#storyEditor")')
  assert.equal(await run('JSON.stringify(doc)'), model)
})
