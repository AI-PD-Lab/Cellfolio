import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  await p.setViewportSize({ width: 1400, height: 920 })
  await p.locator('#open').setInputFiles('tests/fixtures/affinity/02-adjustment-layers.af')
  await wait('!!$("#af-art svg") && !$("#dialog .primary").disabled')

  assert.match(await run('$("#af-count").textContent'), /8 adjustments/)
  await click('#dialog button.primary')
  await wait('!dialog.open && doc.things.some(o=>o.appearance?.effects?.length)')
  const first = (k) =>
    run(
      'setSelection([doc.things.find(o=>o.appearance?.effects?.[0]?.kind==="' +
        k +
        '").id]);acts.colorAdjustments()',
    )
  const go = (k) => click('#lab [data-cmd="' + k + '"]'),
    field = (k) => p.locator('#lab [data-bind="' + k + '"]')
  await first('selective')
  await field('tone.plane').selectOption('7')
  await field('tone.mix.3').press('ArrowRight')
  await field('tone.relative').selectOption('absolute')

  await go('accept')
  assert.ok(await run('!one().appearance.effects[0].relative'))
  await first('curves')
  await wait('!!$("#toneChart [data-histogram]")')
  assert.equal(await field('tone.interpolation').inputValue(), 'natural')
  await go('scope:page')

  await go('accept')
  await run('acts.affinity()')
  await wait('!!$("#af-write")')
  await click('#af-write')
  await wait('!!$("#aw-save") && !$("#aw-save").disabled && $("#aw-art").naturalWidth>0')

  assert.ok(await run('$("#aw-layers").textContent.includes("16 adjustments")'))

  console.log(
    'PASS · Scoped adjustment import, selective color revision, live curves and editable export report',
  )
})
