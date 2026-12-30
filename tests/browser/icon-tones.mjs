import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await p.setViewportSize({ width: 1410, height: 910 })
  const open = async () => {
    await run('acts.parts()')
    await wait('!!$("#peList") && !!$("#ictPicker")')
  }
  const apply = async () => {
    await click('#peApply')
    await wait('!dialog.open')
  }
  const cmd = (key) => click('[data-ict="' + key + '"]')
  const btn = (key) => click('[data-do="' + key + '"]')
  const fill = (i) => p.locator('#peView [data-slot="' + i + '"]').evaluate((n) => getComputedStyle(n).fill)
  const kit = (key) => click('[data-ict-preset="' + key + '"]')
  await run('addIcon("b357")')
  await open()
  const orig = await fill(1)
  assert.equal(await run('$("#peTitle").textContent'), 'Nucleus')

  await cmd('colors')
  await kit('lagoon')

  const lagoon = await fill(1)
  assert.notEqual(lagoon, orig)
  assert.notEqual(await fill(4), lagoon)
  await cmd('flat')
  assert.equal(await fill(4), lagoon)
  await btn('undo')
  assert.notEqual(await fill(4), lagoon)
  await btn('redo')
  assert.equal(await fill(4), lagoon)
  await cmd('preserve')
  assert.notEqual(await fill(2), await fill(0))
  const ink = await run(
    "$('#peView').shadowRoot.querySelector('[data-slot=\\'8\\']').getAttribute('stroke')",
  )
  await p.locator('#ictNeutrals').check()
  await p.locator('#ictNeutrals').uncheck()
  assert.equal(
    await run("$('#peView').shadowRoot.querySelector('[data-slot=\\'8\\']').getAttribute('stroke')"),
    ink,
  )
  await p.locator('#ictCompare').hover()
  await p.mouse.down()
  assert.equal(await fill(1), orig)
  await p.mouse.up()
  assert.equal(await fill(1), lagoon)
  await p.locator('#peView [data-slot="1"]').click({ position: { x: 105, y: 95 } })
  assert.equal(await run('$("#ictTitle").textContent'), 'Nucleus')
  await p.locator('#ictHex').fill('#A65698')
  await p.locator('#ictHex').press('Enter')
  await wait('$("#ictHex").value==="#A65698"')
  assert.notEqual(await fill(1), lagoon)
  assert.notEqual(await fill(1), await fill(4))
  await click('[data-ict-sample="#BA94AA"]')
  await p.locator('#ictHex').fill('#923E61')
  await p.locator('#ictHex').press('Enter')

  await click('#ictSaveBox summary')
  await p.locator('#ictName').fill('Nucleus palette')
  await cmd('save')
  await cmd('layers')
  await apply()
  assert.equal(await run('one().inkMap["#CCA6BD"]'), '#A65698')
  assert.equal(await run('one().inkMap["#BA94AA"]'), '#923E61')
  await open()
  assert.equal(await fill(1), 'rgb(166, 86, 152)')
  await cmd('colors')
  await p.setViewportSize({ width: 890, height: 718 })

  await cmd('reset')
  assert.equal(await fill(1), orig)
  await apply()
  assert.equal(await run('!!one().inkMap'), false)
})
