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

const customize = (d, index, copy, values) => update(d, { action: 'editCopy', index, copy, values })
test('Local brush edits preserve neighbors and native groups through save, export, color and structure changes', async () => {
  const base = create('synapticContacts')
  const rows = M.compile(base.things[0]).positions
  const p = customize(base, 3, 2, {
    size: 1.2,
    turn: 25,
    offset: -1.3,
    position: 0.43,
    color: '#bcfd04',
    detail: '#7d1300',
  })
  const o = p.things[0]
  assert.deepEqual(E.validate(JSON.parse(JSON.stringify(p))), p)
  const strip = (ps) => ps.filter((a) => a.track !== 3 || a.copy !== 2)
  const info = M.inspect(o)
  assert.deepEqual(strip(info.positions), strip(rows))
  assert.equal(info.positions.find((p) => p.edited).at, 0.43)
  assert.equal(info.counts[3], rows.filter((a) => a.track === 3).length)
  const svg = await E.graphics().svg(p)
  assert.match(svg, /#bcfd04/i)
  assert.doesNotMatch(svg, /data-ink-instance|data-copy-instance/)
  const { report } = await E.press().publish(p, { format: 'pdf' })
  assert.equal(report.rasterLayers, 0)
  assert.equal(new Set(update(p, { action: 'release' }).things.map((o) => o.group)).size, 4)
  const individual = update(p, { action: 'release', individual: true })
  assert.equal(new Set(individual.things.map((o) => o.group)).size, info.total + 2)
  const rotated = update(p, { action: 'set', palette: 'rose', form: 'bend' })
  assert.equal(rotated.things[0].ribbon.tracks[3].copies[0].color, '#bcfd04')
  assert.equal(M.inspect(rotated.things[0]).positions.find((p) => p.edited).at, 0.43)
  const q = customize(p, 3, 2, { color: null, position: null })
  assert.equal(q.things[0].ribbon.tracks[3].copies[0].color, undefined)
  assert.equal(q.things[0].ribbon.tracks[3].copies[0].size, 1.2)
  assert.deepEqual(update(q, { action: 'resetCopy', index: 3, copy: 2 }), base)
})

test('Spacing changes retain adjacent edits, hidden repeats, trimmed tracks and the seam of a closed ring', () => {
  const d = create('bilayer', { form: 'circle', unit: 36 })
  const get = (doc) => M.compile(doc.things[0], true)
  const n = get(d).counts[0]
  const p = customize(
    customize(customize(d, 0, 0, { kind: 'spool', color: '#003322' }), 0, 1, { hidden: true }),
    1,
    n - 1,
    { flip: false },
  )
  const rows = get(p).copies
  assert.equal(rows.filter((p) => p.edited).length, 3)
  assert.equal(rows[1].hidden, true)
  assert.equal(rows[0].kind, 'spool')
  assert.equal(get(p).counts[0], n - 1)
  const q = update(p, { action: 'set', spacing: 4 })
  assert.equal(q.things[0].ribbon.tracks[0].copies.length, 2)
  const restored = update(q, { action: 'set', spacing: 1 })
  assert.deepEqual(get(restored).positions, get(p).positions)
  const clipped = update(p, { action: 'update', section: 'tracks', index: 0, values: { start: 0.12 } })
  assert.equal(get(clipped).copies.filter((p) => p.edited).length, 1)
  assert.deepEqual(
    get(update(clipped, { action: 'update', section: 'tracks', index: 0, values: { start: 0 } })).positions,
    get(p).positions,
  )
  const selected = update(restored, { action: 'resetCopies', index: 0 })
  assert.equal(get(selected).copies.filter((p) => p.edited).length, 1)
  assert.deepEqual(update(selected, { action: 'resetCopies' }), d)
  assert.throws(() => customize(d, 0, n, { hidden: true }))
})

test('Cutting keeps moved and hidden copy edits on the retained side, including a wrapped ring', () => {
  const cut = (doc, action, at, to) =>
    E.author.edit(doc, [
      { op: 'brushEdit', ids: ['source'], options: { action, at, ...(to != null ? { to } : {}) } },
    ]).doc
  const d = create('bilayer', { form: 'line', unit: 38 })
  const p = customize(customize(d, 0, 2, { position: 0.77, color: '#3344ff' }), 1, 3, { hidden: true })
  const [a, b] = cut(p, 'cut', 0.4).things
  assert.equal(M.inspect(a).hiddenCopies.length, 1)
  assert.equal(M.inspect(b).hiddenCopies.length, 0)
  const moved = M.inspect(b).positions.find((t) => t.edited)
  assert.ok(Math.abs(moved.at - (0.77 - 0.4) / 0.6) < 1e-8)
  const circle = customize(create('vesicle', { form: 'circle' }), 0, 1, { color: '#ff6600' })
  const arc = cut(circle, 'gap', 0.24, 0.63).things[0]
  assert.equal(M.compile(arc, true).copies.filter((t) => t.edited).length, 1)
  assert.ok(M.draw(arc).includes('#ff6600'))
})
test('MCP can discover, change, hide, and restore one repeat', async () => {
  const store = new Map()
  const api = service(
    E,
    {
      write: async (r) => store.set(r.id, structuredClone(r)),
      read: async (k) => structuredClone(store.get(k)),
    },
    'https://example.test',
  )
  const tool = await api.execute('editor_guide', { command: 'bioBrush' })
  assert.ok(tool.actions.includes('editCopy') && tool.copyFields.includes('kind'))
  let id = (await api.execute('edit_figure', { commands: [action({ preset: 'dendrite', id: 's' })] })).id
  const inspect = () => api.execute('inspect_brush', { id, object: 's' })
  const edit = async (opts) => {
    id = (await api.execute('edit_figure', { id, commands: [action(opts, ['s'])] })).id
  }
  const before = await inspect()
  const { track: index, copy } = before.positions[1]
  await edit({ action: 'editCopy', index, copy, values: { kind: 'fineSpine', hidden: true } })
  const hidden = await inspect()
  assert.equal(hidden.total, before.total - 1)
  assert.equal(hidden.hiddenCopies[0].copy, copy)
  await edit({ action: 'editCopy', index, copy, values: { hidden: null } })
  assert.equal((await inspect()).positions[1].edited, true)
  await edit({ action: 'resetCopy', index, copy })
  assert.deepEqual((await inspect()).positions, before.positions)
})
test('Invalid per-copy values fail atomically', () => {
  const d = create('bilayer')
  for (const values of [
    { size: 0 },
    { hidden: 'true' },
    { kind: 'line' },
    { color: 'url(a)' },
    { width: 1 },
    { at: 0.2 },
    { offset: 1e10 },
    { position: 1.3 },
    { copies: [] },
    { step: 2 },
  ]) {
    assert.throws(() => customize(d, 0, 1, values))
  }
  assert.throws(() => customize(create('synapticContacts'), 1, 1, { turn: 42 }))
  assert.throws(() => customize(d, 1, -1, { flip: true }))
  assert.throws(() => customize(d, 1, 2.1, { flip: true }))
  assert.throws(() =>
    update(d, {
      action: 'update',
      index: 0,
      section: 'tracks',
      values: {
        copies: [
          { at: 0.4, size: 2 },
          { at: 0.4, size: 1.5 },
        ],
      },
    }),
  )
  assert.deepEqual(d, create('bilayer'))
})
