import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await p.setViewportSize({ width: 1344, height: 842 })
  const open = async () => {
    await run('acts.parts()')
    await wait('!!$("#peSetShow") && dialog.open')
  }
  const apply = async () => {
    await click('#peApply')
    await wait('!dialog.open')
  }
  const tool = (key) => click('[data-pe-tool="' + key + '"]')
  const hit = async (i) => await p.locator('#peView [data-slot="' + i + '"]').boundingBox()
  const layer = (label) => p.locator('.pePick').filter({ hasText: label }).first()
  const save = async (name) => {
    await click('#peSetShow')
    await p.locator('#peSetName').fill(name)
    await click('#peSetCommit')
    await wait('$("#peSetForm").hidden')
  }
  const drag = async (x, y, x1, y1) => {
    await p.mouse.move(x, y)
    await p.mouse.down()
    await p.mouse.move(x1, y1, { steps: 10 })
    await p.mouse.up()
  }
  const n = await run('doc.things.length')
  await run('addIcon("b357")')
  await open()
  const glint = await hit(10)
  await tool('marquee')
  await drag(glint.x - 5, glint.y - 5, glint.x + glint.width + 7, glint.y + glint.height + 7)
  assert.equal(await run('$("#peTitle").textContent'), 'Glint')
  await tool('part')
  await layer('Nuclear highlight').click({ modifiers: ['Alt'] })
  assert.equal(await run('$("#peTitle").textContent'), '2 parts')
  await save('Reflections')
  await tool('solo')
  assert.equal(
    await p.locator('#peView [data-slot="0"]').evaluate((el) => getComputedStyle(el).visibility),
    'hidden',
  )

  await tool('solo')
  await click('#peSetShow')
  await p.locator('#peSetName').fill('Highlights')
  await click('#peSetCommit')
  assert.equal(await run('$("#peTitle").textContent'), 'Highlights')
  await click('[data-do=undo]')
  assert.equal(await run('$("#peTitle").textContent'), 'Reflections')
  await click('[data-do=redo]')
  await click('.peSwatches [data-swatch="#30a6aa"]')

  await apply()
  assert.deepEqual(await run('one().partSets'), [{ name: 'Highlights', slots: [5, 10] }])
  await open()
  await layer('Highlights').click()
  await click('#peCopy')
  await wait('!dialog.open')
  assert.equal(await run('doc.things.length'), n + 2)
  assert.equal(await run('one().layerName'), 'Highlights')
  assert.equal(await run('one().parts[0]?.hidden'), true)
  assert.equal(await run('!!doc.things.at(-2).parts[5].hidden'), false)
  assert.equal(await run('one().parts[10].tint.toLowerCase()'), '#30a6aa')
  assert.ok(await run('one().w < doc.things.at(-2).w'))
  await run('sel=[doc.things.at(-2).id]')
  await open()
  await layer('Highlights').click()
  await click('#peSetShow')
  await click('#peSetDrop')
  await wait('!$("#peList .peSaved")')
  await apply()
  assert.equal(await run('!!one().partSets'), false)
})
