import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  await p.setViewportSize({ width: 1400, height: 922 })
  await run('acts.proteinIcon()')
  await click('[data-pr-code="1UBQ"]')
  await wait('$("#prScene svg")&&$("#prSummary").textContent.includes("76 positions")')
  const act = (name) => click('[data-pr="' + name + '"]'),
    field = (k) => p.locator('[data-pr-field="' + k + '"]')
  await act('style:envelope')
  await act('reveal:0.5')
  await wait('!!$("#prScene [data-envelope-drag]")')

  const handle = await p.locator('#prScene [data-envelope-drag] rect').boundingBox()
  const x = handle.x + handle.width / 2,
    y = handle.y + handle.height / 2

  await p.mouse.move(x, y)
  await p.mouse.down()
  await p.mouse.move(x + 37, y + 12, { steps: 8 })
  await p.mouse.up()
  const v = Number(await field('cutaway').inputValue())

  assert.ok(v < 0.48 && v > 0.1)
  await p.mouse.move(80, 100)
  await field('cutAngle').fill('-32')
  await field('light').fill('0.76')
  await p.locator('#prScene [data-envelope-drag]').waitFor()

  await field('envelopeMode').selectOption('solid')
  await field('core').selectOption('ribbon')
  await field('coreSize').fill('1.2')
  await click('#pr-save')
  await click('.prEnd button.primary')
  await wait('!$("#dialog").open')
  assert.equal(await run('one().trace.illustration.skin.mode'), 'solid')
  await run('acts.editProtein()')
  assert.equal(await field('core').inputValue(), 'ribbon')
  assert.equal(Number(await field('cutaway').inputValue()), v)
  assert.equal(await field('cutAngle').inputValue(), '-32')
  await field('envelopeMode').selectOption('levels')
  await field('cutAngle').fill('90')
  await wait('$("#prScene [data-envelope-drag]").getAttribute("transform").includes("rotate(90)")')
  const bar = await p.locator('#prScene [data-envelope-drag] rect').boundingBox()
  const u = bar.x + bar.width / 2,
    t = bar.y + bar.height / 2
  await p.mouse.move(u, t)
  await p.mouse.down()
  await p.mouse.move(u, t - 40, { steps: 4 })
  await p.mouse.up()
  assert.ok(Number(await field('cutaway').inputValue()) > v + 0.05)
  await act('reveal:1')
  assert.equal(await field('cutaway').inputValue(), '1')
  await act('reveal:0.5')
  await click('.prEnd button.primary')
  await wait('!$("#dialog").open')
  assert.equal(await run('one().trace.illustration.skin.mode'), 'levels')

  await run('acts.undo();setSelection([doc.things.at(-1).id])')
  assert.equal(await run('one().trace.illustration.skin.mode'), 'solid')
  await p.setViewportSize({ width: 840, height: 740 })
  await run('acts.editProtein()')
  assert.ok(
    await run(
      '$("#pr-fields").scrollWidth<=$("#pr-fields").clientWidth+1&&dialog.scrollWidth<=dialog.clientWidth+1',
    ),
  )
  await click('#dialog [data-a="close"]')
  console.log('✓ Rotatable cutaway, draggable divider, editable core, narrow view and undo')
})
