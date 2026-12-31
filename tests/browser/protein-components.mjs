import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
import { componentCif } from '../component-fixture.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  await p.setViewportSize({ width: 1390, height: 910 })
  await run('acts.proteinIcon()')
  await p.locator('#pdbFile').setInputFiles({
    name: 'Twin loops.cif',
    mimeType: 'chemical/x-cif',
    buffer: Buffer.from(componentCif()),
  })
  await wait('!!$("#prScene svg")')
  const act = (k) => click('[data-pr="' + k + '"]')
  const field = (k) => p.locator('[data-pr-field="' + k + '"]')
  const apply = async () => {
    await click('.prEnd button.primary')
    await wait('!$("#dialog").open')
  }
  await act('style:ribbon')
  await act('tab:components')
  await act('allGroups')
  await field('groupSize').fill('1.55')
  await act('cycleGroup:next')
  await field('groupColor').fill('#cc5637')
  await field('groupSize').fill('1.35')
  await act('cycleGroup:back')
  assert.equal(await field('groupSize').inputValue(), '1.55')
  await wait('!!$("#prScene [data-component-focus]")')
  const box = await p.locator('#prScene [data-component-focus]').boundingBox()
  await act('cycleGroup:next')
  const x = box.x + box.width * 0.72,
    y = box.y + box.height * 0.52
  await p.mouse.click(x, y)
  assert.equal(await field('pickGroup').inputValue(), '1')
  await p.mouse.move(70, 80)
  await field('filterGroups').selectOption('water')
  assert.equal(await field('pickGroup').inputValue(), '4')
  await act('toggleGroup')
  await wait('$("#prSummary").textContent.includes("3 components")')
  await act('toggleGroup')
  await field('filterGroups').selectOption('group')
  await act('showGroup')
  await act('showGroup')
  await field('componentLayer').selectOption('depth')
  await click('#pr-save')
  await apply()
  assert.equal(await run('one().trace.drawing.components.length'), 4)
  assert.equal(await run('one().trace.view.componentLayer'), 'depth')
  await run('acts.editProtein()')
  await act('tab:components')
  await field('groupStyle').selectOption('ring')
  await apply()
  assert.equal(await run('one().trace.view.components.find(g=>g.id===1).style'), 'ring')

  await run('acts.undo();setSelection([doc.things.at(-1).id])')
  assert.equal(await run('one().trace.view.components.find(g=>g.id===1).style'), undefined)
  await p.setViewportSize({ width: 840, height: 720 })
  await run('acts.editProtein()')
  await act('tab:components')
  assert.ok(
    await run(
      '$("#pr-fields").scrollWidth<=$("#pr-fields").clientWidth+1&&dialog.scrollWidth<=dialog.clientWidth+1',
    ),
  )
  await click('#dialog [data-a="close"]')
  console.log('✓ Include, pick, restyle, remove, save, reopen and undo component edits')
})
