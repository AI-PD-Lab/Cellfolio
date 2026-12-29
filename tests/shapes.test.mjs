import { test } from 'node:test'
import assert from 'node:assert/strict'
import { engine as E, Parametric as M, PathStudio as P } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'

const blank = { name: 'Shapes', w: 940, h: 670, things: [] }
const op = (type, values = {}, id) => ({ op: 'shape', options: { type, values, id } })
const select = (doc, action, options = {}) =>
  E.author.edit(doc, [{ op: 'shape', ids: [doc.things[0].id], options: { action, ...options } }]).doc
test('Every gallery parameter at its extrema produces finite, bounded, editable geometry', () => {
  const list = M.list()
  assert.ok(list.length >= 88)
  for (const { type, settings } of list) {
    for (const [k, v] of Object.entries(settings))
      for (const val of [v.min, v.max, v.value]) {
        const native = M.geometry({ type, values: { [k]: val } }, { w: 100, h: 100 })
        const o = E.validate({
          ...blank,
          things: [{ kind: 'path', x: 0, y: 0, w: 100, h: 100, ...native }],
        }).things[0]
        const b = P.from(o).bounds
        assert.ok(
          b.x > -0.001 &&
            b.y > -0.001 &&
            b.right <= 100.001 &&
            b.bottom <= 100.001 &&
            b.width > 0 &&
            b.height > 0,
          type + ' · ' + k + ' · ' + val,
        )
        for (const [i, t] of M.handles(o.parametric).entries()) {
          assert.doesNotThrow(() => M.drag(o.parametric, i, t.x, t.y))
          assert.doesNotThrow(() => M.drag(o.parametric, i, -200, 300))
        }
      }
  }
})
test('Changing size or type keeps the center and stroke width. A curve edit clears the live parameters.', async () => {
  const raw = E.author.edit(blank, [op('arc', { hole: 21 }, 'q')]).doc
  const p = raw.things[0]
  const { x, y, w, h } = p
  const second = select(raw, 'update', {
    type: 'arrow',
    w: 250,
    h: 115,
    rot: 45,
    width: 3,
    values: { shaft: 32 },
  })
  const q = second.things[0]
  assert.equal(q.parametric.type, 'arrow')
  assert.equal(q.layerName, 'Block arrow')
  assert.equal(q.weight, 3)
  assert.equal(q.rot, 45)
  assert.equal(q.x + q.w / 2, x + w / 2)
  assert.equal(q.y + q.h / 2, y + h / 2)
  assert.equal(q.parametric.values.shaft, 32)
  const plain = select(second, 'convert')
  assert.equal(plain.things[0].parametric, undefined)
  assert.equal(plain.things[0].d, q.d)
  const nodes = E.author.edit(second, [
    { op: 'curve', ids: ['q'], options: { action: 'node', index: 0, dx: 10 } },
  ]).doc
  assert.equal(nodes.things[0].parametric, undefined)
  assert.equal(q.parametric.type, 'arrow')
  assert.equal(
    (await E.graphics().svg(second)).replace(/\s/g, ''),
    (await E.graphics().svg(plain)).replace(/\s/g, ''),
  )
  assert.deepEqual(E.validate(JSON.parse(JSON.stringify(second))), second)
})
test('MCP can search and change shapes by name. Invalid parameters are rejected before saving.', async () => {
  const api = service(E, {}, 'https://example.test')
  const result = await api.execute('browse_shapes', { category: 'Science', query: 'membrane' })
  assert.ok(result.shapes.find((t) => t.type === 'receptor'))
  const guide = await api.execute('editor_guide', { command: 'shape' })
  assert.deepEqual(guide.types, M.guide().types)
  assert.throws(() => E.author.edit(blank, [op('polygon', { sides: 2 })]))
  assert.throws(() => E.author.edit(blank, [op('gear', { teeth: 4.5 })]))
  assert.throws(() => E.author.edit(blank, [op('organic', { unknown: 'untrusted' })]))
  assert.throws(() => M.geometry({ type: 'x' }))
  const d = E.author.edit(blank, [op('organic', { seed: 52 })]).doc
  assert.equal(d.things[0].d, select(d, 'update', { values: { seed: 52 } }).things[0].d)
  assert.notEqual(d.things[0].d, select(d, 'update', { values: { seed: 55 } }).things[0].d)
  const restored = select(d, 'update', { reset: true })
  assert.deepEqual(restored.things[0].parametric, M.defaults('organic'))
})
