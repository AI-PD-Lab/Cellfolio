import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run('replaceDoc(engine.validate({name:"Symmetry",w:840,h:680,things:[]}))')
  await run('acts.symmetryInk()')
  await wait('mode==="ink"&&!!$("#paper [data-axis=center]")')
  const stroke = async (pts, hold = false) => {
    const box = await p.locator('#paper').boundingBox(),
      scale = await run('scale')
    for (const [i, [x, y]] of pts.entries()) {
      await p.mouse.move(box.x + x * scale, box.y + y * scale, { steps: i ? 12 : 1 })
      if (i === 0) await p.mouse.down()
    }
    if (!hold) await p.mouse.up()
  }
  const set = (k) => click('[data-sm="' + k + '"]'),
    ink = (k) => click('[data-ik="' + k + '"]')
  const field = (k) => p.locator('[data-sm-input="' + k + '"]')
  const pivot = async (which, x, y, root = '#paper') => {
    const b = await p
      .locator(root + ' [data-axis="' + which + '"]')
      .first()
      .boundingBox()
    assert.ok(b)
    const u = b.x + b.width / 2,
      v = b.y + b.height / 2
    await p.mouse.move(u, v)
    await p.mouse.down()
    await p.mouse.move(u + x, v + y, { steps: 10 })
    await p.mouse.up()
  }
  await pivot('center', 22, -15)
  assert.ok(+(await field('centerX').inputValue()) > 420)
  await pivot('angle', 46, -17)
  assert.notEqual(+(await field('angle').inputValue()), 90)
  await set('center')
  await field('angle').fill('90')
  await field('angle').blur()
  await set('both')
  await ink('preset:calligraphy')
  await stroke(
    [
      [426, 250],
      [476, 193],
      [482, 142],
      [464, 68],
      [454, 102],
      [459, 150],
    ],
    true,
  )
  await wait('document.querySelectorAll("#ikLive use").length===12')

  await p.mouse.up()
  await wait('doc.things.length===12')
  assert.equal(await run('doc.things.filter(o=>o.sequence).length'), 11)
  await run('$("#list").scrollTop=0')
  await set('lock')
  assert.equal(await p.locator('#paper [data-axis]').count(), 0)
  await stroke([
    [454, 265],
    [485, 232],
    [506, 196],
    [511, 155],
  ])
  await wait('doc.things.length===24')
  await ink('exit')

  await run('sel=[doc.things[1].id];paint();acts.sequences()')
  await wait('!!$("#lab [data-bind=spokes]")')
  await pivot('center', 25, 20, '#lab')

  const count = p.locator('#lab [data-bind=spokes]')
  await count.fill('5')
  await count.blur()
  await click('#lab [data-cmd=accept]')
  await wait('!$("#lab").open&&doc.things.length===22')
  await run('acts.expandSequence()')
  assert.equal(await run('doc.things.filter(o=>o.sequence).length'), 11)
  await run('acts.undo()')
  assert.equal(await run('doc.things.filter(o=>o.sequence).length'), 20)
  await run('replaceDoc(engine.validate({name:"Mirror a membrane",w:860,h:630,things:[]}))')
  await run('acts.brushTool()')
  await set('reflect')
  await stroke([
    [116, 124],
    [144, 168],
    [195, 251],
    [240, 413],
    [245, 475],
  ])
  await wait('doc.things.length===2')
  assert.ok(await run('doc.things.every(x=>x.kind==="strand")&&doc.things[1].sequence.plan.mirror'))
})
