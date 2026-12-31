import assert from 'node:assert/strict'
import fs from 'node:fs'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  await p.setViewportSize({ width: 1400, height: 940 })
  const init = JSON.parse(fs.readFileSync('examples/follow-motion.cellfolio', 'utf8'))
  const subject = init.things.find((o) => o.src)
  subject.layerName = 'Simulated spots'
  await run(
    'replaceDoc(engine.validate(' +
      JSON.stringify({
        name: 'Color adjustments',
        w: 720,
        h: 490,
        things: [{ ...subject, x: 122, y: 60, w: 445, h: 335 }],
      }) +
      '))',
  )
  await wait('doc.name==="Color adjustments"')
  await run('setSelection([doc.things[0].id]);acts.colorAdjustments()')
  const go = (k) => click('#lab [data-cmd="' + k + '"]'),
    field = (k) => p.locator('#lab [data-bind="' + k + '"]'),
    add = (kind) => field('add:effects').selectOption(kind)
  const fill = async (k, v) => {
    await field(k).fill(String(v))
    await field(k).press('Tab')
  }
  assert.equal(await run('$("#apTitle").textContent'), 'Color adjustments')
  await go('add:effects:curves')
  await field('tone.preset').selectOption('contrast')
  await go('tone:channel:red')
  await go('tone:plus')
  await fill('tone.output', 158)
  const plot = () => p.locator('#lab #toneChart')
  const dragPoint = async (i, dx, dy) => {
    const box = await plot()
      .locator('[data-tone-point="' + i + '"]')
      .boundingBox()
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await p.mouse.down()
    await p.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy, { steps: 10 })
    await p.mouse.up()
  }
  await dragPoint(1, 12, -21)
  await go('undo')
  assert.equal(+(await field('tone.output').inputValue()), 158)
  await go('redo')
  assert.ok(+(await field('tone.output').inputValue()) > 158)
  await wait('!!$("#toneChart [data-histogram]")')
  await wait('!!$("#toneChart [data-histogram]")')
  await go('tone:sample:pick')
  const aim = await run(
    '(()=>{const s=one(),p=new DOMPoint(s.x+s.w*.832,s.y+s.h*.38).matrixTransform($("#apPreview svg").getScreenCTM());return [p.x,p.y]})()',
  )
  await p.mouse.move(...aim)

  await p.mouse.down()
  await p.mouse.move(aim[0], aim[1] + 26, { steps: 10 })
  await p.mouse.up()

  assert.ok(+(await field('tone.input').inputValue()) > +(await field('tone.output').inputValue()))
  await go('undo')
  await go('tone:channel:red')
  await go('tone:next')

  await add('levels')
  await go('tone:channel:blue')
  await wait('!!$("#toneChart [data-histogram]")')
  await go('tone:auto')
  assert.ok(+(await field('tone.level.1').inputValue()) < 255)

  await go('undo')
  await dragPoint(0, 18, -15)
  await fill('tone.level.1', 208)
  await add('gradientMap')
  await go('tone:plus')
  await field('tone.color').fill('#bcdee0')
  await field('tone.space').selectOption('oklab')
  await dragPoint(1, -11, 0)

  await go('accept')
  await wait('!$("#lab").open')
  const fx = await run('one().appearance.effects')

  assert.equal(fx[0].channels.rgb.length, 4)
  assert.ok(fx[0].channels.red[1][1] > 0.62)
  assert.ok(fx[1].channels.blue[0] > 0.05)
  assert.equal(fx[2].map.length, 5)
  assert.equal(fx[2].map[1][1], '#bcdee0')
  assert.ok(await run('one().src===' + JSON.stringify(subject.src)))
  await run('acts.appearance()')
  await go('pick:effects:0')
  await go('tone:channel:red')
  await go('tone:next')
  assert.ok(+(await field('tone.output').inputValue()) > 158)
  await go('remove')
  for (const k of [
    'mixer',
    'monochrome',
    'invert',
    'threshold',
    'posterize',
    'exposure',
    'brightnessContrast',
    'balance',
    'recolor',
  ])
    await add(k)
  await go('accept')
  await wait('!$("#lab").open')
  assert.equal(await run('one().appearance.effects.length'), 11)
  await run('acts.undo()')
  assert.deepEqual(await run('doc.things[0].appearance.effects'), fx)
  console.log(
    'PASS · Reversible color edits, individual channels, gradient positions, unchanged image and live undo',
  )
})
