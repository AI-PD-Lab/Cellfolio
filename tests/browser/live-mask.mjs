import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  let d = {
    name: 'Local adjustment',
    w: 760,
    h: 520,
    things: [
      {
        kind: 'rect',
        id: 'focus',
        rot: -9,
        flipY: true,
        radius: 14,
        layerName: 'Color scale',
        x: 90,
        y: 75,
        w: 580,
        h: 385,
        color: '#5544cc',
        weight: 0,
        appearance: {
          paints: [
            {
              kind: 'fill',
              type: 'linear',
              end: [1, 0.8],
              stops: [
                [0, '#4445a8'],
                [0.46, '#367ddd'],
                [1, '#27bdb0'],
              ],
            },
          ],
          effects: [
            { kind: 'saturation', amount: 0.3 },
            { kind: 'invert', range: { channel: 'luminance', low: 0.3, high: 1, soft: 0.13 } },
          ],
        },
      },
      {
        kind: 'ellipse',
        id: 'circle',
        x: 263,
        y: 120,
        w: 214,
        h: 195,
        layerName: 'Spot',
        color: '#7177bb',
        hidden: true,
      },
    ],
  }
  await run('replaceDoc(engine.validate(' + JSON.stringify(d) + '))')
  await wait('doc.name==="Local adjustment"')
  await run('setSelection(["focus"]);acts.effects()')
  const go = (k) => click('#lab [data-cmd="' + k + '"]'),
    field = (k) => p.locator('#lab [data-bind="' + k + '"]')
  const choose = async (k, key) => {
    await go('area:' + k)
    await p.locator('#labOverlay select').selectOption(key)
    await click('#labOverlay button[type=submit]')
  }
  const set = async (k, v) =>
    field(k).evaluate((el, val) => {
      el.value = val
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }, '' + v)

  await choose('choose', 'live')
  const channel = async (key) => field('reach.channel').selectOption(key)
  const problem = async () => {
    const text = await run('$("#labStatus").textContent')
    assert(!(await run('$("#labStatus").classList.contains("lab-error")')), text)
    assert.equal(await run('$("#lab").innerHTML.includes("NaN")'), false, text)
  }
  await channel('band')
  await set('reach.innerBlur', 2)
  await set('reach.blur', 1.5)
  assert.equal(+(await field('reach.innerBlur').inputValue()), 1.4)
  await set('reach.innerBlur', 3)
  assert.equal(+(await field('reach.blur').inputValue()), 3.1)
  await channel('hue')
  await wait('!document.querySelector("[data-cmd=\\"range:pick\\"]").disabled')
  await go('range:pick')
  await click('#apPreview')
  assert(Math.abs(+(await field('reach.center').inputValue()) - 215) < 6)
  await go('area:combined')
  await problem()
  await go('area:area')
  await problem()
  await go('area:result')
  await channel('midtones')
  await go('reachCurve:curve')
  const shape = p.locator('#apLiveCurve svg')
  const n = () => p.locator('[data-live-point]').count()
  assert.equal(await n(), 6)
  const box = await shape.boundingBox()
  const point = (x, y) => [
    box.x + (box.width * (8 + x * 240)) / 256,
    box.y + (box.height * (104 - y * 96)) / 112,
  ]
  await p.mouse.click(...point(0.5, 0.2))
  assert.equal(await n(), 7)
  const x = field('maskCurve.x'),
    y = field('maskCurve.y')
  assert(Math.abs(+(await x.inputValue()) - 127.5) < 2)
  assert(Math.abs(+(await y.inputValue()) - 20) < 2)
  const beforeKey = +(await y.inputValue())
  await p.keyboard.press('Shift+ArrowUp')
  assert(Math.abs(+(await y.inputValue()) - beforeKey - 10) < 0.01)
  await go('undo')
  assert(Math.abs(+(await field('maskCurve.point').locator('option').count()) - 7) < 0.1)
  await go('redo')
  await field('maskCurve.point').selectOption('3')
  await field('maskCurve.interpolation').selectOption('linear')
  await problem()
  await choose('copy', 'layer')
  await go('maskPreview')
  await field('maskCurve.point').selectOption('3')

  const knot = p.locator('#apLiveCurve [data-live-point="3"]')
  const start = await knot.boundingBox()
  await p.mouse.move(start.x + start.width / 2, start.y + start.height / 2)
  await p.mouse.down()
  await p.mouse.move(start.x + start.width / 2 + 8, start.y + start.height / 2 - 17, { steps: 5 })
  await p.mouse.up()
  assert(+(await field('maskCurve.y').inputValue()) > 40)
  await go('reachCurve:delete')
  assert.equal(await n(), 6)
  await go('reachCurve:limits')
  await channel('blue')
  await set('reach.low', 150)
  await set('reach.high', 240)
  await set('reach.soft', 25)
  await go('maskPreview')
  await go('accept')
  await wait('!$("#lab").open')
  const style = await run('doc.things[0].appearance')
  assert.equal(style.effects[1].mask.kind, 'live')
  assert.equal(style.effects[1].mask.range.curve.length, 7)
  assert.equal(style.effects[1].mask.range.interpolation, 'linear')
  assert.equal(style.masks[0].range.channel, 'blue')
  assert.equal(style.effects[1].range.channel, 'luminance')
  await run('acts.undo()')
  assert.equal(await run('doc.things[0].appearance.masks'), undefined)
  await run('acts.redo()')
  assert.equal(await run('doc.things[0].appearance.effects[1].mask.range.curve.length'), 7)
})
