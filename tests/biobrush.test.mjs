import { test } from 'node:test'
import assert from 'node:assert/strict'
import { engine as E, BioBrush as M } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'

const blank = E.validate({ name: 'Brush', w: 900, h: 600, things: [] })
const action = (options, ids) => ({ op: 'bioBrush', ...(ids ? { ids } : {}), options })
const create = (preset, options = {}) =>
  E.author.edit(blank, [action({ preset, id: 'source', ...options })]).doc
const update = (d, options) => E.author.edit(d, [action(options, ['source'])]).doc
test('Every biological brush is an editable local vector graphic and can be separated', async () => {
  const keys = M.catalog().map((v) => v.id)
  assert.equal(keys.length, 73)
  assert.equal(M.icons.length, 61)
  for (const key of keys) {
    const d = create(key)
    const o = d.things[0]
    assert.equal(o.ribbon.preset, key)
    const b = M.bounds(M.compile(o))
    assert.ok(
      b.x >= 0 && b.y >= 0 && b.x + b.width <= o.w && b.y + b.height <= o.h,
      'Default viewport clips ' + key,
    )
    assert.deepEqual(E.validate(d), d)
    const s = await E.graphics().svg(d)
    assert.match(s, /<path d="M/)
    assert.doesNotMatch(s, /NaN|Infinity|<image|undefined/)
    const parts = update(d, { action: 'release' })
    assert.ok(parts.things.length > 0 && parts.things.every((v) => v.kind === 'path'))
    assert.equal(parts.things[0].id, 'source')
  }
})
test('All single motifs are drawable, reflected and positioned with independent color and rotation', () => {
  let d = create('mono', { form: 'line', unit: 36 })
  for (const [i, kind] of M.icons.entries()) {
    d = update(d, {
      action: 'add',
      section: 'pins',
      values: { kind, at: i / M.icons.length, offset: 0.06, turn: 25, flip: true, color: '#1235DA' },
    })
  }
  const m = M.compile(d.things[0])
  for (const [i, k] of M.icons.entries()) {
    const paths = m.paths.filter((p) => p.category === 'pins' && p.index === i)
    assert.ok(paths.length, k)
    assert.ok(paths.every((p) => p.d.startsWith('M') && !p.d.includes('NaN')))
    assert.equal(paths[0].label, M.alphabet[k])
  }
})
test('Segment gaps, individual pins and marker spacing use arc length, with no doubled seam on rings', () => {
  const d = create('vesicle', { unit: 24, form: 'circle', w: 420, h: 420 })
  const o = d.things[0],
    g = M.compile(o)
  assert.ok(g.positions.every((p) => p.at >= 0 && p.at < 1))
  assert.equal(g.counts[0], g.counts[1])
  const p = update(d, { action: 'add', section: 'pins', values: { kind: 'pore', gap: 2, at: 0 } })
  const k = update(p, {
    action: 'set',
    values: {
      profile: [
        [1, 1],
        [0, 1],
        [0.5, 2],
      ],
      gaps: [[0.3, 0.46]],
    },
  })
  const edited = M.compile(k.things[0])
  assert.equal(edited.geometry.scale(0.5), 2)
  assert.equal(edited.geometry.scale(0.25), 1.5)
  assert.ok(edited.counts[0] < g.counts[0])
  for (const v of edited.positions.filter((p) => p.track != null)) {
    assert.ok(v.at >= 0.46 || v.at <= 0.3)
    assert.ok(Math.min(1 - v.at, v.at) * edited.length >= 24 - 1e-8)
  }
  const q = edited.geometry
  const p1 = q.at(0.714)
  assert.ok(Math.abs(q.closest(p1.x, p1.y) - 0.714) < 0.00001)
  assert.equal(d.things[0].ribbon.pins.length, 0)
})
test('Biological layers can follow transformed curves, change palette, move and export individually', async () => {
  const d = E.author.edit(blank, [
    { op: 'shape', options: { type: 'rounded', x: 135, y: 80, w: 525, h: 350, id: 'curve', rot: -22 } },
    { op: 'bioBrush', options: { from: 'curve', id: 'source', preset: 'mixed', samples: 50, unit: 39 } },
  ]).doc
  const o = d.things[1]
  assert.equal(o.points.length, 50)
  assert.equal(o.closed, true)
  const blue = update(d, { action: 'set', palette: 'blue' })
  const edit = update(blue, {
    action: 'update',
    section: 'tracks',
    index: 0,
    values: { color: '#C87935', end: 0.73 },
  })
  const moved = update(edit, { action: 'move', section: 'tracks', index: 0, to: 1 })
  assert.equal(moved.things[1].ribbon.tracks[1].color, '#C87935')
  assert.equal(moved.things[1].ribbon.tracks[0].color, M.colors.blue[3])
  const removed = update(moved, { action: 'remove', section: 'pins', index: 1 })
  assert.equal(removed.things[1].ribbon.pins.length, 1)
  const { report } = await E.press().publish(removed, { format: 'pdf' })
  assert.equal(report.rasterLayers, 0)
  assert.deepEqual(report.notes, [])
  const parts = update(create('bilayer', { unit: 59, w: 360, h: 190 }), {
    action: 'release',
    individual: true,
    keep: true,
  })
  const { counts } = M.compile(parts.things[0])
  assert.equal(new Set(parts.things.slice(1).map((o) => o.group)).size, counts[0] + counts[1])
})
test('MCP catalog, recipe reading and batch edits agree on marker count and coordinates', async () => {
  const entries = new Map()
  const api = service(
    E,
    {
      write: async (r) => entries.set(r.id, structuredClone(r)),
      read: async (k) => structuredClone(entries.get(k)),
    },
    'https://example.test',
  )
  const s = await api.execute('browse_brushes', { query: 'membrane' })
  assert.ok(s.presets.length >= 10)
  for (const [query, id] of [
    ['synapse bouton', 'synapticContacts'],
    ['nerve myelin', 'lamellae'],
    ['matrix anchor', 'matrixAdhesion'],
    ['gap channel', 'gapChannels'],
    ['adhesion plaque', 'desmosomes'],
    ['cartilage matrix', 'proteoglycans'],
  ]) {
    const { presets } = await api.execute('browse_brushes', { query })
    assert.ok(
      presets.some((v) => v.id === id),
      query,
    )
    const { preset } = await api.execute('browse_brushes', { preset: id })
    const brush = create(id)
    assert.deepEqual(preset, brush.things[0].ribbon)
    const { report } = await E.press().publish(brush, { format: 'pdf' })
    assert.equal(report.rasterLayers, 0, id)
  }
  const { preset } = await api.execute('browse_brushes', { preset: 'fluid' })
  assert.ok(preset.tracks.length > 1)
  const guide = await api.execute('editor_guide', { command: 'bioBrush' })
  const d = await api.execute('edit_figure', {
    commands: guide.recipes.map((a, i) => action(i ? a : { ...a, id: 'lipids' })),
  })
  const r = await api.execute('inspect_brush', { id: d.id, object: 'lipids' })
  assert.ok(r.counts[0] > 3)
  assert.equal(r.settings.pins.length, preset.pins.length + 1)
  assert.equal(r.settings.tracks[0].step, 0.23)
  assert.equal(r.settings.pins.at(-1).at, 0.35)
})
test('Procedural brush input is bounded and cannot inject SVG', () => {
  const d = create('mixed')
  for (const options of [
    { action: 'set', form: 'unknown' },
    { action: 'set', unit: 0 },
    { action: 'set', preset: '__proto__' },
    { action: 'update', section: 'tracks', index: 0, values: { edge: 'red" onload=' } },
    { action: 'add', section: 'pins', values: { kind: 'band' } },
    { action: 'set', values: { gaps: [[0.4, 0.4]] } },
    {
      action: 'set',
      values: {
        profile: [
          [0.1, 2],
          [0.1, 3],
        ],
      },
    },
    { action: 'set', values: { tracks: Array(25).fill({ kind: 'lipid' }) } },
  ])
    assert.throws(() => update(d, options))
})
