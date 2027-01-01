import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  await p.setViewportSize({ width: 1420, height: 940 })
  await run(
    'replaceDoc(engine.validate({name:"Localized color",w:760,h:520,things:[{...pic("tc",380,260,430),layerName:"T cell",appearance:{effects:[{kind:"shadow",blur:5,opacity:.18}]}}]}))',
  )
  await wait('doc.name==="Localized color"')
  await run('setSelection([doc.things[0].id]);acts.effects()')
  const go = (k) => click('#lab [data-cmd="' + k + '"]'),
    field = (k) => p.locator('#lab [data-bind="' + k + '"]')
  const set = async (k, v) =>
    field(k).evaluate((el, val) => {
      el.value = val
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }, '' + v)

  await field('add:effects').selectOption('gradientOverlay')
  await field('v.type').selectOption('radial')
  await field('stop.color').fill('#ffc692')
  await go('stop:1')
  await field('stop.color').fill('#4038cb')
  await go('plusStop')
  await field('stop.color').fill('#e33693')
  await field('v.blend').selectOption('color')
  await set('v.start.0', 41)
  await set('v.start.1', 34)
  await set('v.end.0', 91)
  await set('v.end.1', 63)
  await set('v.opacity', 80)
  await field('v.type').selectOption('spiral')
  assert.equal(await field('v.type').inputValue(), 'spiral')
  await field('v.type').selectOption('linear')
  await go('accept')
  await wait('!$("#lab").open')

  const overlay = await run('doc.things[0].appearance.effects[1]')
  assert.equal(overlay.kind, 'gradientOverlay')
  assert.equal(overlay.blend, 'color')
  assert.equal(overlay.type, 'linear')
  assert.equal(overlay.opacity, 0.8)
  assert.deepEqual(
    overlay.stops.map((r) => r[1].toLowerCase()),
    ['#ffc692', '#e33693', '#4038cb'],
  )
  await run('acts.effects()')
  await wait('!!$("#apStack .ap-item")')
  await go('pick:effects:1')
  assert.equal(await field('v.type').inputValue(), 'linear')
  await field('v.type').selectOption('radial')
  await go('accept')
  await wait('!$("#lab").open')
  assert.equal(await run('doc.things[0].appearance.effects[1].type'), 'radial')
  await run('acts.undo()')
  assert.equal(await run('doc.things[0].appearance.effects[1].type'), 'linear')
})
