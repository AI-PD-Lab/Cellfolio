import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await p.setViewportSize({ width: 1320, height: 840 })
  const figure = {
    name: 'Cells in a plate',
    w: 900,
    h: 680,
    things: [
      { id: 'chip', kind: 'rect', x: 270, y: 230, w: 360, h: 220, color: '#b7d5e6', radius: 24 },
      ...Array.from({ length: 15 }, (_, i) => ({
        id: 'well' + i,
        kind: 'ellipse',
        x: 292 + (i % 5) * 67,
        y: 253 + Math.floor(i / 5) * 64,
        w: 46,
        h: 46,
        color: i % 4 === 0 ? '#fa8a61' : '#5398b4',
      })),
    ],
  }
  await run(
    'doc=engine.validate(' +
      JSON.stringify(figure) +
      ');sel=doc.things.map(o=>o.id);fit();paint();inspector()',
  )
  const dialog = () => run('acts.plane()')
  const ok = async () => {
    assert.equal(await run('$("#dialog .iconError").textContent'), '')
    await click('#dialog button.primary')
    await wait('!$("#dialog").open')
  }
  const choose = (k, v) => p.locator('#pl-' + k).selectOption(v)
  const fill = (k, v) => p.locator('#pl-' + k).fill(String(v))
  await dialog()
  await wait('$("#pl-preview svg")')
  await click('[data-pl-face=left]')
  await fill('depth', 13)

  await click('[data-pl-face=top]')
  await fill('depth', 0)
  await click('#pl-applyGrid')
  await click('#pl-draw')
  await ok()
  await wait('!$("#plBadge").hidden')
  assert.equal(await run('doc.things[0].plane.face'), 'top')
  await run('setSelection(["chip"])')
  await dialog()
  await fill('depth', 22)

  await ok()
  await wait('!!$("#paper [data-plane-walls]")')
  await run('setSelection([])')

  await click('#plBadge [data-a=planeNext]')
  assert.equal(await run('doc.drafting.activePlane.face'), 'left')
  await run('mode="rect";toolbar();canvas()')
  const box = await p.locator('#paper').boundingBox()
  const xy = (x, y) => [box.x + (x * box.width) / 900, box.y + (y * box.height) / 680]
  const drag = async (a, b) => {
    await p.keyboard.down('Control')
    await p.mouse.move(...a)
    await p.mouse.down()
    await p.mouse.move(...b, { steps: 10 })
    await p.mouse.up()
    await p.keyboard.up('Control')
  }
  await drag(xy(95, 150), xy(215, 350))
  assert.equal(await run('doc.things.at(-1).plane.face'), 'left')
  const size = await run('one().w')
  const grip = await p.locator('#paper [data-h="3"]').boundingBox()
  await drag([grip.x + grip.width / 2, grip.y + grip.height / 2], [grip.x + 40, grip.y + 40])
  assert.ok((await run('one().w')) > size + 5)
  await click('#plBadge [data-a=planeStop]')
  await wait('$("#plBadge").hidden')
  await dialog()
  await choose('action', 'flat')
  await ok()
  assert.equal(await run('one().plane'), undefined)
  await run('acts.undo()')
  assert.equal(await run('doc.things.at(-1).plane.face'), 'left')
  await run('setSelection(["well1","well2","well3"])')
  await p.setViewportSize({ width: 1010, height: 723 })
  await dialog()
  await choose('action', 'stack')
  await choose('system', 'custom')
  await fill('left', 38)
  await fill('gap', 36)

  await ok()
  assert.equal(await run('doc.things[2].x===doc.things[3].x'), true)
  console.log(
    '✓ Project an editable plate, add depth, cycle planes, draw and resize on the grid, unproject, undo and stack wells',
  )
})
