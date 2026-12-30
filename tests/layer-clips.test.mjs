import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
import { Resvg } from '@resvg/resvg-js'
import { service } from '../server/api.mjs'
const A = E.author,
  C = A.LayerClips
const rect = (id, color, x = 50, w = 200) => ({
  id,
  kind: 'rect',
  x,
  y: 50,
  w,
  h: 200,
  radius: 0,
  color,
  weight: 0,
})
const target = rect('red', '#ff0000'),
  source = rect('blue', '#0000ff', 120, 90)
const page = (...things) => E.validate({ name: 'Masks', w: 400, h: 300, things })
const clip = (source = 'blue', values = {}, ids = ['red']) => ({
  op: 'clip',
  ids,
  options: { source, values },
})
const apply = (doc, ...commands) => A.edit(doc, commands).doc
const base = page(target, source)
const image = async (doc) => new Resvg(await E.graphics().svg(doc, true)).render()
const pixel = (p, x, y = 100) => [...p.pixels.slice(4 * (p.width * y + x), 4 * (p.width * y + x + 1))]
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
const cmd = (action, opts = {}, ids = ['red']) => ({ op: 'clip', ids, options: { action, ...opts } })
const alpha = (p, x, y) => pixel(p, x, y)[3]
const raster = { skip: !E.graphics.png }
test('An outline follows its live geometry and uses real SVG clipping', raster, async () => {
  const first = apply(base, clip())
  const str = await E.graphics().svg(first, true)
  assert.ok(str.includes('<clipPath'))
  assert.ok(!str.includes('#0000ff'))
  const p = await image(first)
  assert.deepEqual(pixel(p, 88), [0, 0, 0, 0])
  assert.deepEqual(pixel(p, 155), [255, 0, 0, 255])
  const shifted = apply(first, { op: 'move', ids: ['blue'], options: { dx: 60 } })
  assert.equal(alpha(await image(shifted), 155), 0)
  assert.equal(alpha(await image(shifted), 203), 255)
  const hidden = apply(shifted, { op: 'hide', ids: ['blue'], options: { value: true } })
  assert.equal(alpha(await image(hidden), 155), 255)
  const restored = apply(shifted, cmd('clear'))
  assert.equal(restored.things[0].clips, undefined)
  assert.deepEqual(pixel(await image(restored), 213), [0, 0, 255, 255])
  const deleted = apply(first, { op: 'delete', ids: ['blue'] })
  assert.equal(deleted.things[0].clips, undefined)
  assert.equal(deleted.things.length, 1)
  assert.deepEqual(base, page(target, source))
})

test(
  'Transmission uses the source opacity and the chosen linear combination of sRGB channels',
  raster,
  async () => {
    const colored = page(target, { ...source, color: '#8040ff', opacity: 0.6 })
    const refs = {
      alpha: 1,
      red: 128 / 255,
      green: 64 / 255,
      blue: 1,
      luma: (0.2126 * 128 + 0.7152 * 64 + 0.0722 * 255) / 255,
      shape: 1,
    }
    for (const [mode, y] of Object.entries(refs)) {
      const expected = mode === 'shape' ? 255 : y * 255 * 0.6
      for (const invert of [true, false]) {
        const p = await image(apply(colored, clip('blue', { mode, invert })))
        assert.ok(
          Math.abs(alpha(p, 158) - (invert ? 255 - expected : expected)) < 3,
          mode + ' ' + invert + ' ' + alpha(p, 158),
        )
        assert.equal(alpha(p, 89), invert ? 255 : 0)
      }
    }
    const soft = await image(apply(base, clip('blue', { feather: 8 })))
    assert.ok(alpha(soft, 119) > 100 && alpha(soft, 119) < 132)
    assert.equal(alpha(soft, 170), 255)
    const weak = await image(apply(base, clip('blue', { strength: 0.6 })))
    assert.ok(Math.abs(alpha(weak, 90) - 102) < 2)
    assert.equal(alpha(weak, 175), 255)
  },
)

test(
  'Adding, subtracting, bypassing and reordering masks changes the composite in stack order',
  raster,
  async () => {
    const start = page(target, source, rect('second', '#00cc55', 75, 98))
    const initial = apply(start, clip(), clip('second', { op: 'add' }))
    const sample = async (d) => {
      const p = await image(d)
      return [60, 90, 145, 192, 225].map((x) => alpha(p, x))
    }
    assert.deepEqual(await sample(initial), [0, 255, 255, 255, 0])
    const cut = apply(initial, cmd('update', { index: 1, values: { op: 'subtract' } }))
    assert.deepEqual(await sample(cut), [0, 0, 0, 255, 0])
    const common = apply(cut, cmd('update', { index: 1, values: { op: 'intersect' } }))
    assert.deepEqual(await sample(common), [0, 0, 255, 0, 0])
    const off = apply(initial, cmd('update', { index: 0, values: { disabled: true } }))
    assert.deepEqual(await sample(off), [0, 255, 255, 0, 0])
    assert.deepEqual(await sample(apply(initial, cmd('reorder', { index: 1, to: 0 }))), [0, 0, 255, 0, 0])
    const nested = apply(start, clip('blue', { mode: 'alpha' }), clip('second', {}, ['blue']))
    assert.deepEqual(await sample(nested), [0, 0, 255, 0, 0])
    const second = C.bind(nested.things).find((o) => o.id === 'red')
    assert.equal(second.clipDrawing.links[0].source.id, 'blue')
    assert.equal(C.selection(nested.things, [nested.things[0]]).length, 3)
  },
)

test(
  'IDs remap as a set, while isolated exports follow coordinates before an artboard crop',
  raster,
  async () => {
    const doc = apply(base, clip())
    const copy = A.Artboards.copy(doc.things)
    assert.notEqual(copy[1].id, 'blue')
    assert.equal(copy[0].clips[0].source, copy[1].id)
    const dup = apply(doc, { op: 'duplicate', ids: ['red', 'blue'], options: { dx: 20, dy: 8 } })
    assert.equal(dup.things[2].clips[0].source, dup.things[3].id)
    const solo = C.bind(doc.things)[0]
    const p = await image({ ...doc, w: 210, h: 210, things: [{ ...solo, x: 5, y: 5 }] })
    assert.equal(alpha(p, 52), 0)
    assert.equal(alpha(p, 90), 255)
    assert.equal(alpha(p, 171), 0)
    const frozen = apply(
      doc,
      { op: 'inset', ids: ['red'], options: { id: 'detail', x: 10, y: 15, w: 100, h: 100 } },
      { op: 'inset', ids: ['detail'], options: { action: 'detach' } },
    )
    assert.equal(frozen.things.at(-1).inset.frozen.length, 2)
    const state = JSON.stringify(frozen)
    assert.ok(!state.includes('clipDrawing') && !state.includes('maskLayer'))
    const restored = E.validate(JSON.parse(state))
    assert.equal(
      A.Insets.bind(restored.things).at(-1).insetDrawing.layers[0].clipDrawing.links[0].source.id,
      'blue',
    )
    const selection = C.selection(
      apply(base, clip('blue', { stencil: false })).things,
      apply(base, clip('blue', { stencil: false })).things.slice(0, 1),
    )
    assert.equal(selection[0].clips[0].stencil, true)
  },
)

test('Mask limits, unsupported kinds, self-references and circular links fail before mutation', () => {
  const first = apply(base, clip())
  assert.throws(() => apply(first, clip('red', { mode: 'alpha' }, ['blue'])), /itself/)
  assert.throws(() => apply(base, clip('absent')), /does not exist/)
  assert.throws(() => apply(base, clip('red')))
  for (const m of [{ mode: 'bad' }, { invert: 1 }, { feather: 101 }, { strength: -1 }, { foo: true }]) {
    assert.throws(() => apply(base, clip('blue', m)))
  }
  assert.throws(() => apply(base, cmd('set', { clips: Array(9).fill({ source: 'blue' }) })))
  const bad = structuredClone(first)
  bad.things[0].clips[0].source = 'other'
  assert.throws(() => E.validate(bad))
  assert.equal(first.things[0].clips[0].source, 'blue')
})

test('MCP returns mask settings and supports cross-layer and selection references', async () => {
  const api = service(E, memory(), 'http://127.0.0.1:4173')
  const g = await api.execute('editor_guide', { command: 'clip' })
  assert.ok(g.actions.includes('targets'))
  assert.equal(g.modes.shape, 'Vector outline')
  const entry = await api.execute('import_figure', { project: base })
  const { id, selection } = await api.execute('edit_figure', {
    id: entry.id,
    commands: [
      { op: 'move', ids: ['blue'], as: 'front', options: { dx: 4 } },
      clip('@front'),
      cmd('source'),
      { op: 'clip', options: { action: 'targets' } },
    ],
  })
  assert.deepEqual(selection, ['red'])
  const z = (await api.read(id)).doc
  assert.equal(A.layerInfo(z.things[0]).clips[0].source, 'blue')
  const r = await api.execute('export_figure', { id, format: 'svg', selection: ['red'] })
  assert.ok(r.resource.text.includes('clipPath'))
})
