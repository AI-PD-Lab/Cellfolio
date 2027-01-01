import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
import { engine as E } from '../../scripts/common.mjs'
import { comparisonCif } from '../model-fixture.mjs'
const A = E.author,
  P = A.ProteinArt
const code = P.sketch(P.parse(comparisonCif(), 1, [1, 2, 3, 4, 5]))
const add = (op, options, ids) => ({ op, options, ...(ids ? { ids } : {}) })

const original = [
  add('protein', {
    id: 's',
    x: 34,
    y: 62,
    w: 358,
    h: 358,
    drawing: code,
    values: { style: 'ribbon', yaw: 14, pitch: -12, compare: { mode: 'one', match: true } },
  }),
  add('text', {
    id: 't',
    text: 'Model {model}  ·  {yaw}°',
    fs: 19,
    bold: true,
    x: 10,
    y: 15,
    w: 396,
    align: 'middle',
  }),
]
const plain = () => E.validate(A.edit({ name: 'Turning models', w: 426, h: 440, things: [] }, original).doc)

await inStudio(async ({ page: p, run, click, wait }) => {
  const a = plain()
  await p.setViewportSize({ width: 1400, height: 932 })
  await run('replaceDoc(engine.validate(' + JSON.stringify(a) + '))')
  await wait('doc.name==="Turning models"')
  await run('setSelection(["s","t"]);acts.turntable()')
  const go = (k) => click('#storyEditor [data-st="' + k + '"]'),
    field = (k) => p.locator('#storyEditor [data-field="spin-' + k + '"]')
  const fit = () =>
    run(
      '$("#storyEditor").scrollWidth<=$("#storyEditor").clientWidth+1&&$("#stOptions").scrollWidth<=$("#stOptions").clientWidth+1',
    )
  const good = async () => {
    assert.equal(
      await run('$("#stStatus").classList.contains("stError")'),
      false,
      await run('$("#stStatus").textContent'),
    )
    assert.ok(await fit())
  }
  const type = async (k, v) => {
    await field(k).fill('' + v)
    await p.keyboard.press('Tab')
    await good()
  }
  const seek = async (ms) =>
    p.locator('#stSeek').evaluate((el, n) => {
      el.value = n
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }, ms)
  await wait('!!$("#storyEditor[open]")')
  await good()

  assert.equal(await field('yaw').inputValue(), '360')
  for (const [width, height] of [
    [760, 720],
    [425, 786],
    [322, 670],
  ]) {
    await p.setViewportSize({ width, height })
    await good()
    assert.ok(
      await run(
        'Array.from(document.querySelectorAll("#storyEditor .stBar")).every(e=>e.scrollWidth<=e.clientWidth+1&&Array.from(e.querySelectorAll("button")).every(b=>b.scrollWidth<=b.clientWidth+1))',
      ),
    )
  }
  await p.setViewportSize({ width: 1400, height: 932 })
  await type('yaw', 180)
  await field('cycle').selectOption('swing')
  await field('easing').selectOption('smooth')
  await type('seconds', 6)
  await seek(3000)
  await good()

  await go('spin-sequence')
  await good()
  assert.equal(await field('models').inputValue(), '1, 2, 3, 4, 5')
  await type('models', '1, 5, 3')
  await type('seconds', 3.6)
  await seek(1300)

  await good()
  await go('spin-camera')
  await go('spin-roll')
  assert.equal(await field('roll').inputValue(), '360')
  await go('undo')
  assert.equal(await field('yaw').inputValue(), '360')
  await go('undo')
  assert.equal(await field('models').inputValue(), '1, 5, 3')
  await go('apply')
  await wait('!$("#storyEditor")')
  assert.deepEqual(await run('doc.storyboard[0].turntable.models'), [1, 5, 3])
  assert.equal(await run('doc.storyboard[0].holdMs'), 3600)
  assert.equal(await run('doc.things[1].text'), 'Model {model}  ·  {yaw}°')
  await run('acts.figureSteps()')
  await go('turntable')
  await go('stopTurntable')
  await go('apply')
  await wait('!$("#storyEditor")')
  assert.equal(await run('!!doc.storyboard[0].turntable'), false)
  await run('acts.undo()')
  assert.equal(await run('!!doc.storyboard?.[0]?.turntable'), true)
  await run('acts.undo()')
  await run('setSelection(["s","t"]);openPanel("assistant")')
  const before = await run('JSON.stringify(doc)')
  const last = () => p.locator('.bubble:not(.me)').last()
  const ask = async (text) => {
    const n = await run('messages.length')
    await p.fill('#prompt', text)
    await p.locator('#prompt').press('Enter')
    await wait('!chatBusy&&messages.length>=' + String(n + 2))
    assert.ok(await run('!!messages.at(-1)?.story'), await run('messages.at(-1)?.text'))
    assert.ok(await run('messages.slice(-2).every(m=>m.localOnly)'))
    await last()
      .locator('.cs-story img')
      .evaluate((img) => img.decode())
  }
  await ask('Spin this protein through 360 degrees in 6 seconds')
  assert.match(await last().innerText(), /60 3D frames/)
  await ask('Reverse the turn')
  await ask('Play models 1, 5, 3')
  await wait('$("#storyEditor.stPresent")?.open && +$("#stSeek").value > 0')
  await p.keyboard.press('Escape')
  await wait('!$("#storyEditor.stPresent")')
  await go('cancel')
  await wait('!$("#storyEditor")')
  await ask('Use 36 frames')
  await ask('Make it smoother')
  await ask('Fit each angle')
  assert.match(await last().innerText(), /36 3D frames/)
  assert.equal(await run('JSON.stringify(doc)'), before)
  await last().locator('[data-cs="review"]').click()
  await wait('$("#storyEditor")?.open')
  await go('turntable')
  await good()
  assert.equal(await field('yaw').inputValue(), '-360')
  assert.equal(await field('easing').inputValue(), 'smooth')
  assert.equal(await field('framing').inputValue(), 'fit')
  assert.equal(await field('models').inputValue(), '1, 5, 3')
  await go('apply')
  await wait('!$("#storyEditor")')
  assert.deepEqual(await run('doc.storyboard[0].turntable.captions'), ['t'])
  assert.equal(await run('doc.storyboard[0].holdMs'), 6000)
  await run('acts.undo()')
  assert.equal(await run('JSON.stringify(doc)'), before)
})
