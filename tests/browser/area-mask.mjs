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
  const handle = (k) => p.locator('#lab [data-handle="' + k + '"]')
  const drag = async (k, du, dv, m) => {
    const box = await handle(k).boundingBox()
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
    const [dx, dy] = await run(
      '(()=>{let {a,b,c,d}=$("#apHandleSpace").getScreenCTM();return [a*' +
        du +
        '+c*' +
        dv +
        ',b*' +
        du +
        '+d*' +
        dv +
        ']})()',
    )
    await p.mouse.move(x, y)
    if (m) await p.keyboard.down(m)
    await p.mouse.down()
    await p.mouse.move(x + dx, y + dy, { steps: 10 })
    await p.mouse.up()
    if (m) await p.keyboard.up(m)
  }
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
  await choose('choose', 'ellipse')
  await drag('center', 29, -19.25)
  await drag('right', -58, 0, 'Alt')
  await drag('rotate', 42, 6, 'Shift')
  assert.equal(Number(await field('v.angle').inputValue()), 15)
  await field('area.kind').selectOption('rect')
  await set('v.radius', 25)
  await set('v.feather', 6)
  await set('v.opacity', 80)
  await go('area:area')
  assert.ok(await run('!!$("#apCoverage")'))
  await go('area:combined')
  assert.equal(await run('!!$("#apCoverage")'), false)
  await go('area:result')
  await choose('copy', 'layer')
  await field('v.invert').check()
  await go('area:move')
  await field('area.destination').selectOption('1')
  await click('#labOverlay button[type=submit]')
  await wait('$("#labOverlay .lab-error")?.textContent.includes("already")')
  await field('area.destination').selectOption('0')
  await click('#labOverlay button[type=submit]')
  await wait('$("#labOverlay").hidden')
  await go('area:back')
  await go('area:toggle')
  await go('area:toggle')
  await go('area:edit')
  await go('area:remove')
  await choose('choose', 'linear')
  await go('addLevel')
  await drag('level-1', 58, 0)
  await go('reverse')
  await field('area.kind').selectOption('radial')
  await drag('height', 0, -48.125)
  await drag('fade-center', -29, 0)
  await go('area:area')
  await go('area:back')
  await go('accept')
  const fx = await run('one().appearance.effects')
  const near = (x, y) => assert.ok(Math.abs(x - y) < 0.001, x + ' deviates from ' + y)
  assert.deepEqual(
    fx.map((v) => v.mask.kind),
    ['radial', 'rect'],
  )
  const [r, m] = fx.map((v) => v.mask)
  near(m.x, 0.2)
  near(m.y, 0.1)
  near(m.w, 0.6)
  near(m.h, 0.7)
  near(m.angle, 15)
  near(m.radius, 0.25)
  near(m.feather, 6)
  near(m.opacity, 0.8)
  assert.equal(m.invert, false)
  assert.equal(fx[1].range.channel, 'luminance')
  assert.equal(fx[1].opacity, 1)
  near(r.start[0], 0.45)
  near(r.end[0], 0.95)
  near(r.radius, 0.75)
  near(r.levels[1][0], 0.4)
  assert.equal(await run('one().appearance.masks'), undefined)
  await run('acts.undo()')
  assert.equal(await run('doc.things[0].appearance.effects[1].mask'), undefined)
  await run('acts.redo()')
  assert.equal(await run('doc.things[0].appearance.effects[1].mask.kind'), 'rect')
  await run('setSelection(["focus"]);acts.effects()')
  await go('area:remove')
  await choose('choose', 'outline-1')
  await p.setViewportSize({ width: 980, height: 715 })
  assert.equal(await run('$("#apPanel").scrollWidth-$("#apPanel").clientWidth'), 0)
  await go('accept')
  assert.equal(await run('one().appearance.effects[1].mask.kind'), 'path')
  assert.equal(await run('one().appearance.effects[1].mask.name'), 'Spot')
  assert.ok(await run('one().appearance.effects[1].mask.w<.5'))
  await run('acts.effects()')
  await go('area:edit')
  await handle('center').focus()
  await p.keyboard.press('Shift+ArrowLeft')
  await go('area:back')
  await go('area:edit')
  await choose('move', 'layer')
  await go('accept')
  assert.equal(await run('one().appearance.effects[1].mask'), undefined)
  assert.equal(await run('one().appearance.masks[0].kind'), 'path')
  const x = await run('one().appearance.masks[0].x')
  await run('acts.undo()')
  near(await run('doc.things[0].appearance.effects[1].mask.x'), x + 10 / 580)
})
