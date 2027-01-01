import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'

await inStudio(async ({ page: p, run, click, wait }) => {
  const d = {
    name: 'Sweep and falloff',
    w: 740,
    h: 500,
    things: [
      {
        kind: 'rect',
        id: 'scale',
        x: 110,
        y: 98,
        w: 494,
        h: 278,
        rot: 8,
        flipY: true,
        radius: 36,
        color: '#455ccd',
        appearance: {
          effects: [
            {
              kind: 'invert',
              mask: {
                kind: 'conical',
                start: [0.45, 0.52],
                end: [0.73, 0.43],
                shear: 15,
                resolution: 192,
                levels: [
                  [0, 0.87],
                  [0.31, 0.65],
                  [1, 0.21],
                ],
              },
            },
          ],
        },
      },
    ],
  }
  const go = (k) => click('#lab [data-cmd="' + k + '"]')
  const field = (k) => p.locator('#lab [data-bind="' + k + '"]')
  await run('replaceDoc(engine.validate(' + JSON.stringify(d) + '))')
  await wait('doc.name==="Sweep and falloff"')
  await run('setSelection(["scale"]);acts.effects()')
  await go('area:edit')
  const drag = async (k, dx, dy) => {
    const box = await p.locator('[data-handle="' + k + '"]').boundingBox()
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
    await p.mouse.move(x, y)
    await p.mouse.down()
    await p.mouse.move(x + dx, y + dy, { steps: 7 })
    await p.mouse.up()
  }
  await drag('sweep-axis', -20, 21)
  assert.notEqual(+(await field('v.shear').inputValue()), 15)
  await go('resetAxis')
  assert.equal(+(await field('v.shear').inputValue()), 0)
  await drag('level-1', 28, 11)
  const moved = +(await field('level.1.0').inputValue())
  assert.ok(moved > 1 && moved < 99 && moved !== 31)
  await field('v.reverse').check()
  await field('v.extend').check()
  await field('v.interpolation').selectOption('step')
  assert.equal(await field('level.0.2').count(), 0)
  const pick = async (k) => field('area.kind').selectOption(k)
  for (const k of ['square', 'mirror', 'diamond']) {
    await pick(k)
    await field('v.spread').selectOption('reflect')
    assert.equal(+(await field('level.1.0').inputValue()), moved)
  }
  await pick('spiral')
  assert.equal(await field('v.spread').count(), 0)
  await field('v.turns').press('ArrowRight')
  await field('v.resolution').fill('256')
  await field('v.resolution').blur()
  await pick('radial')
  assert.equal(await field('v.resolution').count(), 0)
  await pick('conical')
  await field('v.shear').fill('17')
  await field('v.shear').blur()
  await go('accept')
  await wait('!$("#lab").open')
  const get = () => run('doc.things[0].appearance.effects[0].mask')
  const m = await get()
  assert.equal(m.kind, 'conical')
  assert.equal(m.interpolation, 'step')
  assert.equal(m.extend, true)
  assert.equal(m.shear, 17)
  assert.equal(m.reverse, false)
  assert.equal(m.turns, undefined)
  await run('acts.undo()')
  assert.equal((await get()).shear, 15)
})
