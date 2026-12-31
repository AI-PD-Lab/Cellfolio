import { test } from 'node:test'
import assert from 'node:assert/strict'
import { engine as E, library } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
const A = E.author
const d = { name: 'Motifs', w: 920, h: 610, things: [] }
const commands = [
  { op: 'icon', options: { key: 'flat_t', x: 45, y: 40, w: 100, h: 100, id: 'T' } },
  { op: 'icon', options: { key: 'flat_ery', x: 92, y: 35, w: 66, h: 58, id: 'R' } },
  {
    op: 'patternBrush',
    options: {
      name: 'Cells',
      id: 's',
      x: 30,
      y: 142,
      w: 820,
      h: 390,
      unit: 83,
      sources: ['T', 'R'],
      form: 'wave',
      values: { count: 11, start: 0.6, mid: 1.04, end: 0.47, turn: 25, scatter: 0.15, alternate: true },
    },
  },
]
let base = A.edit(d, commands).doc,
  o = base.things.at(-1)
const edit = (doc, action, options = {}) =>
  A.edit(doc, [{ op: 'patternBrush', ids: ['s'], options: { action, ...options } }]).doc

test('The same seed, motif and order produce stable editable patterns', async () => {
  assert.deepEqual(E.validate(base), base)
  const data = edit(base, 'set', { values: { seed: 57, order: 'random', jitter: 0.3 } })
  const p = A.inspectBrush(data.things.at(-1), {})
  const b = A.inspectBrush(E.validate(JSON.parse(JSON.stringify(data))).things.at(-1), {})
  assert.deepEqual(p, b)
  assert.equal(p.total, 11)
  assert.equal(p.motif.layers.length, 2)
  assert.equal(new Set(p.positions.map((m) => m.variant)).size, 2)
  assert.ok(p.positions[1].flip && !p.positions[2].flip)
  const alt = edit(data, 'set', { values: { seed: 58 } })
  assert.notDeepEqual(A.inspectBrush(alt.things.at(-1), {}).positions, p.positions)
  const cycle = edit(base, 'set', { values: { order: 'cycle', inside: true } })
  const positions = A.inspectBrush(cycle.things.at(-1), {}).positions
  assert.ok(positions[0].at > 0 && positions.at(-1).at < 1)
  assert.deepEqual(
    positions.map((m) => m.variant),
    [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
  )
  for (const doc of [base, cycle]) {
    const svg = await E.graphics().svg(doc)
    assert.equal((svg.match(/<use /g) || []).length, 11)
    assert.equal((svg.match(/<image /g) || []).length, 4)
    assert.doesNotMatch(svg, /NaN|undefined|Infinity/)
    if (E.graphics.png) {
      const p = await E.graphics().png(doc)
      assert.ok(p.bytes.length > 10000)
      const result = await E.press().publish(doc, { format: 'pdf' })
      assert.equal(result.report.rasterLayers, 0)
      assert.equal(result.report.rasterPages, 0)
    }
  }
})
test('Individual edits pin repeats until unpinned and survive cutting', () => {
  const pinned = edit(base, 'adjust', { index: 4, mark: { turn: 20, scale: 1.75, at: 0.42, side: -0.2 } })
  const mark = pinned.things.at(-1).placements[4]
  assert.equal(mark.turn, 20)
  assert.equal(mark.scale, 1.75)
  const more = edit(pinned, 'add', { mark: { at: 0.88, flip: true } })
  assert.equal(more.things.at(-1).placements.length, 12)
  assert.deepEqual(edit(more, 'remove', { index: 11 }), pinned)
  assert.deepEqual(edit(pinned, 'unpin'), base)
  const parts = A.edit(pinned, [{ op: 'brushEdit', ids: ['s'], options: { action: 'cut', at: 0.5 } }]).doc
  assert.equal(parts.things.length, 4)
  const [left, right] = parts.things.slice(-2)
  assert.deepEqual(left.placements[4], { ...mark, at: 0.84 })
  assert.equal(left.placements.length + right.placements.length, 11)
  assert.deepEqual(left.motif, right.motif)
  assert.equal(edit(pinned, 'set', { values: { count: 17 } }).things.at(-1).placements, undefined)
})
test('Released layers have independent IDs, scale and orientation, with groups for composite repeats', () => {
  const loose = edit(base, 'release')
  assert.equal(loose.things.length, 24)
  assert.equal(new Set(loose.things.map((o) => o.id)).size, 24)
  assert.equal(loose.things[2].group, loose.things[3].group)
  assert.equal(new Set(loose.things.slice(2).map((o) => o.group)).size, 11)
  assert.ok(loose.things[4].flipY)
  const keep = edit(base, 'release', { keep: true, grouped: false })
  assert.ok(keep.things[2].motif && !keep.things[3].group)
  const ext = edit(base, 'extract')
  assert.equal(ext.things.length, 5)
  assert.equal(ext.things[3].key, 'flat_t')
  const one = edit(base, 'set', { key: 'unit_actin', values: { count: 1 } })
  assert.equal(one.things[2].motif, undefined)
  assert.equal(edit(one, 'release').things.length, 3)
})
test('An embedded library icon keeps its credits and loads from the local pack after source removal', async () => {
  const e = library.find((v) => v.id.startsWith('lib') && v.author && v.author.length > 3)
  const prototype = { ...commands[0], options: { ...commands[0].options, key: e.id } }
  const doc = A.edit(d, [
    prototype,
    { op: 'patternBrush', options: { sources: ['T'], values: { count: 5 } } },
  ]).doc
  doc.things.shift()
  const picture = await E.graphics().svg(doc)
  assert.ok(picture.includes(e.author.slice(0, 4)))
  assert.match(picture, /data:image\/svg/)
  assert.equal(A.inspectResources(doc, {}).placements[0].name, 'My motif')
})
test('A pattern uses bounded native snapshots, rejecting recursion, nonexistent sources and invalid repeats', () => {
  for (const a of [
    { action: 'set', sources: ['s'] },
    { action: 'set', sources: ['invalid'] },
    { action: 'set', values: { order: 'none' } },
    { action: 'set', values: { scatter: -1 } },
    { action: 'set', values: { count: 241 } },
    { action: 'set', values: { count: 1.5 } },
    { action: 'adjust', index: 0, mark: { variant: 2 } },
    { action: 'add', mark: { at: -1 } },
    { action: 'adjust', index: 11, mark: { at: 0.5 } },
    { action: 'adjust', index: 3, mark: { side: 50 } },
  ]) {
    assert.throws(() => edit(base, a.action, a))
  }
  for (const source of [
    { ...o.motif, things: [o] },
    { ...o.motif, things: [{ kind: 'image', src: 'data:image/svg+xml,<script>' }] },
    { ...o.motif, things: Array(41).fill(o.motif.things[0]) },
    { ...o.motif, name: 'x'.repeat(101) },
    { ...o.motif, html: 'not a layer' },
    { ...o.motif, w: -1 },
  ]) {
    assert.throws(() => E.validate({ ...d, things: [{ ...o, motif: source }] }))
  }
  assert.throws(() => E.validate({ ...d, things: [{ ...o, key: 'flat_t' }] }))
})
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
test('MCP creates, changes, inspects, exports and reopens custom brush artwork', async () => {
  const api = service(E, memory(), 'https://example.test')
  const call = (name, args) => api.execute(name, args)
  const built = await call('edit_figure', {
    commands: [
      ...commands,
      {
        op: 'patternBrush',
        ids: ['s'],
        options: { action: 'adjust', index: 4, mark: { flip: true, side: 0.43 } },
      },
    ],
  })
  const k = await call('inspect_brush', { id: built.id, object: 's' })
  assert.ok(k.pinned)
  const out = await call('export_figure', { id: built.id, format: 'package', includeSources: true })
  const imported = await call('import_figure', { package: out.resource.blob })
  const fresh = await call('inspect_brush', { id: imported.id, object: 's' })
  assert.deepEqual(fresh, k)
})
