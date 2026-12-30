import test from 'node:test'
import assert from 'node:assert/strict'
import { service } from '../server/api.mjs'
import { engine as E, catalog, library } from '../scripts/common.mjs'
const a = E.author,
  M = a.BioDesign
const d = { name: 'Template', w: 680, h: 425, things: [] }
const add = (preset, id) => ({ op: 'illustration', options: { preset, id } })

const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
const update = (extra, id = 'a') => ({
  op: 'illustration',
  ids: [id],
  options: { action: 'update', ...extra },
})
const make = (key = 'bio_animal') => a.edit(d, [add(key, 'a')]).doc
function validateSource(t, key) {
  assert.equal(new Set(t.parts.map((v) => v.key)).size, t.parts.length, key)
  assert.equal(new Set(t.groups.map((v) => v.key)).size, t.groups.length, key)
  assert.equal((t.svg.match(/<path /g) || []).length, t.parts.length)
  assert.doesNotMatch(t.svg, /NaN|undefined|Infinity|<script|onload=/i)
  for (const q of t.parts) {
    assert.ok(q.d.startsWith('M '))
    assert.ok(t.groups.some((g) => g.key === q.group && g.parts.includes(q.slot)))
    for (const v of q.d.split(' '))
      if (Number.isFinite(+v))
        assert.ok(+v >= q.weight / 2 - 0.01 && +v <= 256 - q.weight / 2 + 0.01, key + ' ' + q.key)
  }
}
test('The catalog contains 114 deterministic illustrations with stable named groups and individually addressable paths', () => {
  const keys = new Set(library.map((q) => q.id))
  const list = M.list()
  assert.equal(list.length, 114)
  assert.equal(new Set(list.map((p) => p.key)).size, 114)
  for (const { key } of list) {
    assert.ok(keys.has(key))
    const t = M.paint(key)
    validateSource(t, key)
    assert.equal(M.source(key, t.settings), t.svg)
    assert.equal(M.paint(key, t.settings).svg, t.svg)
  }
})
test('Every preset can be separated into native paths and keeps an outer layer group', () => {
  let count = 0
  for (const { key } of M.list()) {
    const source = make(key)
    const result = a.edit(source, [update({ action: 'release' })]).doc
    assert.equal(source.things[0].kind, 'icon')
    assert.ok(result.things.length > 0)
    assert.equal(new Set(result.things.map((o) => o.id)).size, result.things.length)
    for (const o of result.things) {
      assert.equal(o.kind, 'path')
      assert.ok(o.d)
      if (result.things.length > 1) assert.ok(a.LayerTree.path(o).length)
    }
    count += result.things.length
  }
  assert.equal(count, 3554)
})
test('At both structural limits the geometry and all brush widths fit inside the viewport', () => {
  for (const family in M.families)
    for (const limit of ['min', 'max']) {
      const { key } = M.list().find((q) => q.family === family)
      const values = Object.fromEntries(
        Object.entries(M.options[family])
          .filter(([, q]) => q[limit] != null)
          .map(([k, q]) => [k, q[limit]]),
      )
      const group = M.paint(key, { values }).groups[0].key
      const t = M.paint(key, {
        weight: 7,
        values,
        groups: { [group]: { scale: 3, dx: -90, rotation: 89 } },
      })
      validateSource(t, key)
    }
})
test('An individual color stays on its named part as preceding parts change and survives serialization', async () => {
  const p = make(),
    o = p.things[0]
  const path = (t) => M.inspect(t).parts.find((q) => q.key === 'nucleus.nuclear-envelope.0')
  const at = path(o).slot
  o.parts = { [at]: { fill: '#aa77cc' } }
  const q = a.edit(p, [
    update({ values: { granules: 1 }, groups: { nucleus: { dx: 30, rotation: 89 } }, palette: 'violet' }),
  ]).doc
  const t = a.edit(JSON.parse(JSON.stringify(q)), [update({ values: { granules: 2 } })]).doc.things[0]
  assert.notEqual(path(t).slot, at)
  assert.equal(t.parts[path(t).slot].fill, '#aa77cc')
  assert.equal(path(t).edited, true)
  const visuals = await E.graphics().inspect(t, { offset: path(t).slot, limit: 1 })
  assert.equal(visuals.slots[0].edits.fill, '#aa77cc')
  assert.equal(o.illustration.values.granules, 8)
  const z = a.edit(q, [update({ action: 'reset' })]).doc.things[0]
  assert.equal(z.parts, undefined)
  assert.deepEqual(z.illustration, M.normal('bio_animal'))
  const swap = a.edit(q, [update({ action: 'change', preset: 'bio_antibody' })]).doc
  assert.equal(swap.things[0].parts, undefined)
  assert.equal(swap.things[0].key, 'bio_antibody')
})
test('Handle locations and directions follow moved, rotated and scaled groups', () => {
  const key = 'bio_animal'
  const art = M.paint(key, { groups: { nucleus: { rotation: 90, scale: 1.6, dx: 25, dy: 2 } } })
  const center = art.handles.find((h) => h.key === 'center')
  assert.deepEqual(center.point, art.groups.find((g) => g.key === 'nucleus').pivot)
  const h = art.handles.find((h) => h.key === 'size')
  const moved = M.moveHandle(
    key,
    art.settings,
    h.key,
    h.point[0],
    h.point[1] + 1.6 * 0.92 * art.fit * 5,
    art,
  )
  assert.equal(moved.values.size, art.settings.values.size + 5)
  const ab = M.paint('bio_antibody', {
    groups: {
      stem: { rotation: 314, scale: 0.73, dx: -50 },
      left: { rotation: 94, scale: 1.2 },
      right: { hidden: true },
    },
  })
  assert.equal(ab.handles.length, 2)
  for (const x of ab.handles)
    assert.deepEqual(M.moveHandle('bio_antibody', ab.settings, x.key, ...x.point, ab), ab.settings)
})
test('Broken or unsafe edits and lossy releases fail before changing the project', () => {
  const p = make()
  for (const options of [
    { values: { size: -1 } },
    { values: { color: 'red' } },
    { values: { x: 1.2 } },
    { colors: { edge: 'url(#pattern)' } },
    { groups: { nucleus: { dx: 299 } } },
    { groups: { missing: { dx: 3 } } },
    { palette: 'constructor' },
    { look: '<script>' },
    { action: 'handle', handle: 'bad', x: 20, y: 10 },
    { action: 'clearGroup', group: 'missing' },
    { groups: Object.fromEntries(M.inspect(p.things[0]).groups.map((g) => [g.key, { hidden: true }])) },
  ])
    assert.throws(() => a.edit(p, [update(options)]), undefined, JSON.stringify(options))
  const o = p.things[0]
  assert.throws(() => M.release(p, { ...o, locked: true }))
  assert.throws(() => M.release(p, { ...o, crop: {} }))
  assert.throws(() => M.release({ ...p, things: [o, { to: 'a' }] }, o))
  assert.deepEqual(p, make())
})
test('The MCP guide, inspection and edit transaction use the same structure, palettes, groups and handles', async () => {
  const api = service(E, memory(), 'http://127.0.0.1:4173')
  const spec = await api.execute('illustration_guide', {})
  assert.equal(spec.presets.length, M.list().length)
  const g = await api.execute('illustration_guide', { preset: 'bio_antibody' })
  assert.equal(g.defaults.values.right, 43)
  const p = await api.execute('import_figure', { project: d })
  const result = await api.execute('edit_figure', {
    id: p.id,
    commands: [
      add('bio_antibody', 'a'),
      update({
        values: { right: 55 },
        groups: { stem: { color: '#5599ff', rotation: 20 } },
        colors: { body: '#223388' },
      }),
    ],
  })
  const v = await api.execute('inspect_illustration', { id: result.id, object: 'a' })
  assert.equal(v.colors.body, '#223388')
  assert.equal(v.settings.values.right, 55)
  assert.equal(v.groups.find((g) => g.key === 'stem').rotation, 20)
  assert.equal(v.parts.length, M.paint('bio_antibody').parts.length)
  const h = v.handles.find((g) => g.key === 'left')
  const next = await api.execute('edit_figure', {
    id: result.id,
    commands: [
      update({ action: 'handle', handle: 'left', x: h.point[0] + 25, y: h.point[1] }),
      update({ action: 'clearGroup', group: 'stem' }),
    ],
  })
  const z = await api.execute('inspect_illustration', { id: next.id, object: 'a' })
  assert.ok(z.settings.values.left < 43)
  assert.equal(z.settings.groups, undefined)
})
