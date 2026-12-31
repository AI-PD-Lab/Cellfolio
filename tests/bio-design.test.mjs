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
test('The catalog contains 154 deterministic illustrations with stable named groups and individually addressable paths', () => {
  const keys = new Set(library.map((q) => q.id))
  const list = M.list()
  assert.equal(list.length, 154)
  assert.equal(new Set(list.map((p) => p.key)).size, 154)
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
  assert.equal(count, 5961)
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

test('Wells accept mixed and reversed ranges, with strict bounds and no duplicates', () => {
  const v = M.normal('bio_plate96').values
  const get = (expr) => M.wellTargets(v, expr)
  assert.deepEqual(get('b2 : A1, B1; a1'), ['A1', 'A2', 'B1', 'B2'])
  assert.equal(get('b:e').length, 48)
  assert.equal(get('6:2').length, 40)
  assert.equal(get('*').length, 96)
  assert.equal(get('A1 A:H 4 H12').length, 96)
  for (const expr of ['A1:2', 'A1:H', 'H13', 'Q1', '0', 'A0', '1:2:3', '', '__proto__', null])
    assert.throws(() => get(expr))
  for (const wells of [{ P24: 'accent' }, { B4: 'constructor' }, { C8: true }, { D9: '#ef0' }])
    assert.throws(() => a.edit(make('bio_plate96'), [update({ wells })]))
  assert.throws(() => a.edit(make('bio_animal'), [update({ wells: { B2: 'feature' } })]))
})

test('Position colors, organic motifs, variable walls and lettered addresses survive native separation', () => {
  const s = a.edit(make('bio_plate384'), [
    update({
      values: { shape: 'cut', labels: true, inset: true, shine: true, skew: -55, tilt: 72 },
      wells: { 'A:P': 'feature', P24: '#DD0066', O23: 'core' },
      colors: { core: '#37b3c9' },
    }),
  ]).doc
  const art = M.paint('bio_plate384', s.things[0].illustration)
  validateSource(art, '384')
  assert.equal(art.groups.find((g) => g.key === 'addresses').parts.length, 40)
  assert.equal(art.parts.find((p) => p.name === 'Well P24').fill, '#dd0066')
  assert.equal(art.parts.find((p) => p.name === 'Well O23').fill, '#37b3c9')
  const paths = a.edit(s, [update({ action: 'release' })]).doc.things
  assert.equal(paths.length, art.parts.length)
  assert.ok(paths.every((o) => o.kind === 'path'))
  for (const { key } of M.list().filter((p) => p.family === 'vessel')) {
    for (const level of [0, 1, 55, 100]) {
      const t = M.paint(key, { values: { level, pattern: 'layer', wall: M.options.vessel.wall.max } })
      validateSource(t, key)
      assert.equal(
        t.groups.some((g) => g.key === 'liquid'),
        level !== 0,
      )
      const h = t.handles.find((h) => h.key === 'level')
      assert.equal(M.moveHandle(key, t.settings, 'level', ...h.point, t).values.level, level)
    }
  }
})

test('MCP edits individual wells, handles, and whole row colors without losing temporarily hidden positions', async () => {
  const api = service(E, memory(), 'http://127.0.0.1:4173')
  const g = await api.execute('illustration_guide', { preset: 'bio_plate96' })
  assert.match(g.wells, /B2:C4/)
  const p = await api.execute('import_figure', { project: d })
  let id = p.id
  const edit = async (...commands) => {
    id = (await api.execute('edit_figure', { id, commands })).id
  }
  const inspect = (object = 'a') => api.execute('inspect_illustration', { id, object })
  await edit(
    {
      op: 'illustration',
      options: { preset: 'bio_plate96', id: 'a', wells: { 'H9:H12': '#FFDDAA', 'a1:c2': 'core' } },
    },
    add('bio_microtube', 'v'),
  )
  let t = await inspect()
  assert.equal(Object.keys(t.settings.wells).length, 10)
  assert.equal(t.settings.wells.H11, '#ffddaa')
  await edit(
    update({
      values: { rows: 4, cols: 5, labels: false },
      wells: { B1: null },
      groups: { rowA: { color: '#bb0066' } },
    }),
  )
  t = await inspect()
  assert.equal(t.settings.wells.B1, undefined)
  assert.equal(t.settings.wells.H11, '#ffddaa')
  assert.ok(!t.parts.some((p) => p.name === 'Well H11' || p.group === 'addresses'))
  await edit(update({ values: { rows: 8, cols: 12, labels: true }, wells: { H10: null } }))
  const next = await inspect()
  assert.equal(next.settings.wells.H11, '#ffddaa')
  assert.ok(next.parts.some((p) => p.name === 'Well H11'))
  assert.ok(next.parts.some((p) => p.name === 'Column 12'))
  assert.equal(next.groups.find((g) => g.key === 'rowA').color, '#bb0066')
  assert.equal(next.settings.wells.H10, undefined)
  await edit(
    update({ groups: { cap: { rotation: 60, scale: 1.55 }, liquid: { rotation: 90, scale: 0.6 } } }, 'v'),
  )
  const tube = await inspect('v')
  const h = tube.handles.find((q) => q.key === 'level')
  const cap = tube.handles.find((q) => q.key === 'open')
  await edit(update({ action: 'handle', handle: 'open', x: cap.point[0], y: cap.point[1] }, 'v'))
  assert.equal((await inspect('v')).settings.values.opening, tube.settings.values.opening)
  await edit(update({ action: 'handle', handle: 'level', x: h.point[0] + 15, y: h.point[1] }, 'v'))
  assert.ok((await inspect('v')).settings.values.level > tube.settings.values.level)
})
