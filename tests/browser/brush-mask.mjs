import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  const d = {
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
        color: '#ff0000',
        weight: 0,
        appearance: { effects: [{ kind: 'invert' }] },
      },
    ],
  }
  await run('replaceDoc(engine.validate(' + JSON.stringify(d) + '))')
  await wait('doc.name==="Local adjustment"')
  await p.locator('#paper [data-id="focus"]').first().click({ button: 'right' })
  await p.locator('#popup [data-sm]').filter({ hasText: 'Color & appearance' }).first().hover()
  await click('#popup [data-a=paintMask]')
  await wait('!!$("#apBrushSpace")')
  const go = (k) => click('#lab [data-cmd="' + k + '"]'),
    field = (k) => p.locator('#lab [data-bind="' + k + '"]')
  const pos = async (x, y) =>
    run(
      '(()=>{let o=one(),p=new DOMPoint(o.w*' +
        x +
        ',o.h*' +
        y +
        ').matrixTransform($("#apBrushSpace").getScreenCTM());return [p.x,p.y]})()',
    )
  const paint = async (x, y, u, v) => {
    await p.mouse.move(...(await pos(x, y)))
    await p.mouse.down()
    await p.mouse.move(...(await pos(u, v)), { steps: 10 })
    await p.mouse.up()
  }
  const set = async (k, v) =>
    field('dab.' + k).evaluate((el, val) => {
      el.value = val
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }, '' + v)
  await set('size', 110)
  await paint(0.28, 0.2, 0.39, 0.83)
  await paint(0.48, 0.16, 0.58, 0.82)
  await go('dab:overlay')
  await wait('!!$("#apPreview #ap-brush-overlay-mask0")')
  await go('dab:mask')
  await wait('!!$("#apCoverage")')
  await field('dab.stroke').selectOption('0')
  await set('hardness', 20)
  await paint(0.3, 0.4, 0.21, 0.4)
  await go('dab:advanced')
  await set('aspect', 58)
  await set('angle', 45)
  await go('dab:new')
  await p.keyboard.down('Alt')
  await paint(0.02, 0.48, 0.94, 0.56)
  await p.keyboard.up('Alt')
  await go('dab:result')
  await go('accept')
  const strokes = await run('one().appearance.masks[0].strokes')
  assert.deepEqual(
    strokes.map((t) => t.mode),
    ['hide', 'hide', 'show'],
  )
  assert.equal(strokes[0].aspect, 0.58)
  assert.equal(strokes[0].hardness, 0.2)
  assert.ok(Math.abs(strokes[0].points[0][0] - 0.19) < 0.002)
  assert.ok(Math.abs(strokes[0].points[0][1] - 0.2) < 0.002)
  await run('acts.effects()')
  await go('dab:open')
  await set('size', 130)
  await set('hardness', 100)
  await paint(0.8, 0.19, 0.68, 0.74)
  const colors = await run(
    '(async()=>{const img=new Image(),c=document.createElement("canvas"),g=c.getContext("2d");c.width=760;c.height=520;img.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(exportSvg(doc,true).replace(/<g transform=.*<\\/g>/,$("#apPreview svg").innerHTML));await img.decode();g.drawImage(img,0,0);const a=$("#apPreview svg").getScreenCTM().inverse().multiply($("#apBrushSpace").getScreenCTM());return [.74,.35].map(x=>{const p=new DOMPoint(one().w*x,one().h*.52).matrixTransform(a);return [...g.getImageData(p.x,p.y,1,1).data]})})()',
  )
  assert.deepEqual(colors, [
    [0, 255, 255, 255],
    [255, 0, 0, 255],
  ])
  await go('dab:mask')
  await go('dab:back')
  await go('accept')
  assert.equal(await run('one().appearance.effects[0].mask.strokes[0].mode'), 'show')
  await run('acts.undo()')
  assert.equal(await run('doc.things[0].appearance.effects[0].mask'), undefined)
  await run('acts.redo()')
  assert.equal(await run('doc.things[0].appearance.effects[0].mask.strokes.length'), 1)
  await run('setSelection(["focus"]);acts.paintMask()')
  await p.setViewportSize({ width: 980, height: 715 })
  await go('dab:options')
  await field('dab.invert').check()
  await go('undo')
  assert.equal(await field('dab.invert').isChecked(), false)
  await go('redo')
  assert.equal(await field('dab.invert').isChecked(), true)
  await go('undo')
  assert.equal(await run('$("#apPanel").scrollWidth-$("#apPanel").clientWidth'), 0)
  await go('accept')
  assert.deepEqual(await run('doc.things[0].appearance.masks[0].strokes'), strokes)
})
