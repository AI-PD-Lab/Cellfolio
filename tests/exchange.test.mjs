import { test } from 'node:test'
import assert from 'node:assert/strict'
import { engine } from '../scripts/common.mjs'

test('solid blocks keep contrast and restore label ink after a save', () => {
  const d = engine.validate(engine.fromTemplate('unet', undefined, { mode: 'bold' }))
  const boxes = d.things.filter((o) => o.kind === 'rect')
  const labels = d.things.filter((o) => o.kind === 'text' && o.group)
  const ink = labels.map((o) => o.originalInk)
  assert.ok(labels.length && ink.every(Boolean))
  assert.ok(boxes.length && boxes.every((o) => o.opacity === 1 && o.color === o.stroke))
  assert.ok(labels.every((o) => o.color === '#ffffff'))
  engine.styleBlocks(boxes, d.things, { mode: 'bold', custom: '#ffff44' })
  assert.ok(labels.every((o) => o.color === '#000000'))
  assert.ok(boxes.every((o) => o.color === '#ffff44'))
  engine.styleBlocks(boxes, d.things, { mode: 'paper' })
  assert.deepEqual(
    labels.map((o) => o.color),
    ink,
  )
})
test('imported curves preserve dash patterns, labels and affine transforms across project saves', () => {
  const curve = {
    kind: 'path',
    id: 'p',
    x: 10,
    y: 15,
    w: 100,
    h: 60,
    d: 'M0 0L1 1',
    matrix: [1, 0, 0, -1, 0, 1],
    color: '#223344',
    stroke: '#445566',
    dashes: [9.9, 6.6],
    layerName: 'Skip connection',
  }
  const read = (props) =>
    engine.validate({ name: 'Path', w: 500, h: 300, things: [{ ...curve, ...props }] }).things[0]
  for (const key of ['matrix', 'd', 'layerName', 'dashes']) assert.deepEqual(read()[key], curve[key])
  assert.throws(() => read({ d: 'M0 0" fill="red' }), /vector path/)
  assert.throws(() => read({ matrix: [1, 0, 0, 1, 1, Infinity] }), /transform/)
  assert.equal(read({ dashes: [1, '"'] }).dashes, undefined)
})
