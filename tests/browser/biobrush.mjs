import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run('replaceDoc(engine.validate({name:"Brush collection",w:850,h:540,things:[]}))')
  await click('[data-a=panel-brushes]')

  await click('[data-bb-quick="fluid"]')
  const go = (k) => click('#lab [data-cmd="' + k + '"]'),
    field = (k) => p.locator('#lab [data-bind="' + k + '"]').first()
  const drag = async (k, i, dx, dy) => {
    const el = await p.locator('#bbStage [data-bb="' + k + '"][data-index="' + i + '"]').boundingBox()
    assert.ok(el)
    const x = el.x + el.width / 2,
      y = el.y + el.height / 2
    await p.mouse.move(x, y)
    await p.mouse.down()
    await p.mouse.move(x + dx, y + dy, { steps: 10 })
    await p.mouse.up()
  }
  assert.equal(
    await run(
      'Array.from(document.querySelectorAll("#bbGallery .bb-grid svg")).filter(svg=>{const b=svg.getBBox(),v=svg.viewBox.baseVal;return b.x<v.x||b.y<v.y||b.x+b.width>v.x+v.width||b.y+b.height>v.y+v.height}).length',
    ),
    0,
  )
  await p.locator('#bbFilter').fill('synapse bouton')
  assert.equal(await p.locator('#bbGallery [data-cmd="pick:synapticContacts"]').count(), 1)
  await go('pick:synapticContacts')
  assert.equal(await p.locator('#bbTop strong').textContent(), 'Synaptic contacts')
  await p.locator('#bbFilter').fill('')
  await go('pick:fluid')
  await go('view:tracks')
  await go('focus:1')
  await field('t.kind').selectOption('sphingo')
  await go('palette:lilac')

  await go('view:pins')
  await drag('pin', 1, 72, -13)
  await field('kind').selectOption('helix')
  await go('place')
  await p
    .locator('#bbStage svg')
    .first()
    .click({ position: { x: 140, y: 270 } })

  await go('view:shape')
  await drag('mid', 1, 16, -24)
  await go('saveStyle')
  await click('#labOverlay [type=submit]')
  await go('accept')
  assert.ok(
    await run(
      'one().ribbon.pins.length===4 && one().ribbon.pins[1].at>.54 && one().points.length===6 && one().ribbon.tracks[1].kind==="sphingo"',
    ),
  )
  await click('#options [data-a=bioBrush]')
  await go('expand')
  await click('#labOverlay [type=submit]')
  await wait('doc.things.length>6')
  assert.ok(await run('doc.things[0].ribbon!=null && doc.things.slice(1).every(o=>o.kind==="path")'))
  await run('acts.undo();sel=[];paint();panel="brushes";panelUI()')
  await click('[data-bb-quick="vessel"]')
  await go('pick:varicose')
  await drag('width', 1, 15, -42)

  await go('accept')
  assert.ok(await run('one().ribbon.profile[1][1]>1.24'))
  await run('sel=[];paint();panelUI()')
  await click('[data-bb-quick="vesicle"]')
  await go('view:pins')
  await go('add')
  await go('guides')

  await go('accept')
  assert.ok(await run('one().closed && one().ribbon.pins[0].kind==="pore"'))
  console.log(
    'PASS · layers, movable markers, palette, free curve handles, variable width, ring, saving and expansion',
  )
})
