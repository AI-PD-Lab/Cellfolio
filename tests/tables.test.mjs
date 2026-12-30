import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E, library } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'

const A = E.author,
  M = A.FigureTables
const sheet = A.Worksheets.asSheet(
  {
    headers: ['Sample', 'Score', 'N'],
    rows: [
      ['A', 0.89, 20],
      ['B', 0.9, 42],
      ['C', 0.71, 18],
    ],
  },
  'Comparison',
  'stats',
)
const doc = { name: 'Table', w: 960, h: 680, things: [], sheets: [sheet] }
const insert = (options = {}) => ({ op: 'table', options: { id: 'result', ...options } })
const edit = (action, options = {}) => ({ op: 'table', ids: ['result'], options: { action, ...options } })
const draw = (...commands) => A.edit(doc, commands).doc
const one = (...commands) => draw(...commands).things[0]
const index = new Map(library.map((o) => [o.id, o]))
const scene = (o) => M.layout(o, index)
const simple = insert({
  rows: [
    ['Name', 'Value', 'Units'],
    ['Beta', 0.842, 'fraction'],
    ['Alpha', 0.03, 'fraction'],
  ],
})
test('Each preset fits, exports as vector artwork and can become ordinary grouped layers', async () => {
  for (const item of M.catalog()) {
    const start = insert({ preset: item.id }),
      d = draw(start)
    const o = d.things[0],
      x = scene(o)
    assert.equal(x.regions.length + Object.keys(x.cover).length, item.rows * item.columns)
    assert.deepEqual(x.warnings, [], item.id)
    const json = JSON.parse(JSON.stringify(d))
    assert.deepEqual(E.validate(json).things[0].table, o.table)
    assert.doesNotMatch(await E.graphics().svg(d), /NaN|undefined|Infinity|<script/)
    const split = draw(start, edit('release'))
    assert.equal(split.things.length, x.things.length)
    assert.ok(split.things.every((v) => v.group && !v.table))
    assert.deepEqual(E.validate(split), split)
  }
})
test('Addressing includes reversed selections, AA columns, and explicit merged values', () => {
  assert.deepEqual(M.range('AB12:Y3'), [2, 24, 11, 27])
  assert.equal(M.label(M.range('AB12:Y3')), 'Y3:AB12')
  const merge = edit('merge', { range: 'A1:B2' })
  const projected = one(simple, merge)
  assert.equal(scene(projected).cover.B2, 'A1')
  assert.equal(scene(projected).data.B2, undefined)
  const split = one(simple, merge, edit('unmerge', { range: 'B2' }))
  assert.equal(scene(split).data.B2.text, '0.842')
  assert.throws(() => one(simple, merge, edit('merge', { range: 'B1:C2' })), /partially/)
})
test('A range edit can change the formatting independently of cell values and only show shared cell edges once', () => {
  const t = one(
    simple,
    edit('format', {
      range: 'B2:B3',
      style: { format: 'percent', digits: 2, italic: true, ink: '#254EBA' },
    }),
    edit('border', {
      range: 'B2:C2',
      edges: 'outline',
      style: { width: 3, color: '#42A8A2', dash: 'dot' },
    }),
    edit('size', { range: 'A2:B2', width: 95, height: 65, fit: true }),
  )
  const { data, segments, things } = scene(t)
  assert.equal(data.B2.text, '84.20%')
  assert.equal(data.B3.text, '3.00%')
  assert.equal(t.table.rows[1][1], 0.842)
  assert.deepEqual(t.table.styles.A2.right, t.table.styles.B2.left)
  assert.equal(segments.filter((v) => v.color === '#42A8A2').length, 4)
  assert.equal(things.filter((v) => v.kind === 'path').length, 4)
  assert.equal(t.table.heights[1], 65)
  const initial = one(simple)
  assert.ok(Math.abs(t.w / initial.w - (95 * 2 + 128) / 384) < 1e-8)
  assert.ok(Math.abs(t.h / initial.h - 145 / 120) < 1e-8)
  const reset = A.edit({ ...doc, things: [t] }, [
    edit('format', { range: 'B2', style: { ink: null, italic: false } }),
  ]).doc.things[0]
  assert.equal(scene(reset).data.B2.style.italic, false)
  assert.equal(scene(reset).data.B2.style.ink, t.table.ink)
})
test('Pasting delimited strings preserves quoted newlines, zeros, booleans and literal strings', () => {
  const v = one(
    simple,
    edit('paste', { range: 'B3', text: '0\t005\t"Line 1\nLine 2"\n-2\tfalse\t=TEST()' }),
  )
  assert.deepEqual(v.table.rows[2], ['Alpha', '0', '005', 'Line 1\nLine 2'])
  assert.equal(v.table.rows[3][3], '=TEST()')
  assert.equal(M.display(0, { format: 'pvalue' }), '<0.001')
  assert.equal(M.display(0.123, { format: 'plus', digits: 2 }), '+0.12')
  assert.equal(M.display(false, {}), 'false')
  assert.equal(M.numeric(' '), null)
  const empty = one(simple, edit('clear', { range: 'B2:B3' }))
  assert.equal(empty.table.rows[1][1], null)
  assert.equal(empty.table.rows[2][1], null)
})
test('Heat scales, signed data bars and threshold colors update after values change', () => {
  const map = edit('rule', { range: 'B2:B3', rule: { mode: 'heat', low: '#000040', high: '#ffffee' } })
  const bars = edit('rule', { range: 'B2:B3', rule: { mode: 'bar', min: -1, max: 1 } })
  const test = edit('rule', { range: 'B2:B3', rule: { mode: 'below', target: 0, color: '#fff111' } })
  const a = scene(one(simple, map, bars, test)).data
  assert.equal(a.B2.style.fill, '#ffffee')
  assert.equal(a.B3.style.fill, '#000040')
  assert.equal(a.B2.style.bar.start, 0.5)
  const b = scene(one(simple, map, bars, test, edit('cell', { range: 'B2', value: -0.25 }))).data
  assert.equal(b.B2.style.fill, '#fff111')
  assert.equal(b.B2.style.bar.start, 0.375)
  assert.equal(b.B2.style.bar.span, 0.125)
  assert.equal(b.B3.style.fill, '#ffffee')
})
test('Row operations, column moves and transposition preserve style and merge coordinates', () => {
  const fmt = edit('format', { range: 'A3', style: { bold: true } })
  const sorted = one(simple, fmt, edit('sort', { sort: 0 }))
  assert.equal(sorted.table.rows[1][0], 'Alpha')
  assert.equal(sorted.table.styles.A2.bold, true)
  const z = one(
    simple,
    fmt,
    edit('insertRow', { at: 1 }),
    edit('removeColumn', { at: 2 }),
    edit('moveRow', { at: 3, to: 1 }),
    edit('moveColumn', { at: 0, to: 1 }),
  )
  assert.equal(z.table.rows[1][1], 'Alpha')
  assert.ok(z.table.styles.B2.bold)
  const merged = edit('merge', { range: 'A1:B1' })
  const o = one(simple, merged, edit('insertColumn', { at: 1 }), edit('transpose'))
  assert.deepEqual(o.table.merges[0], [0, 0, 2, 0])
  assert.throws(() => one(simple, merged, edit('moveColumn', { at: 0, to: 2 })), /Split/)
})
test('Linked values refresh from the chosen worksheet window across pages and detach deliberately', async () => {
  const bound = insert({ sheet: 'stats', range: 'B1:C3' })
  const d = draw(bound, edit('theme', { value: 'indigo' }))
  const q = d.things[0]
  assert.equal(q.table.rows[2][0], 0.9)
  assert.equal(A.Worksheets.lineage(d)[0].displays[0].kind, 'table')
  const updated = structuredClone(d)
  updated.sheets[0].revision++
  updated.sheets[0].rows[1][1] = 0.765
  const v = E.validate(updated).things[0]
  assert.equal(v.table.link.revision, 2)
  assert.equal(v.table.rows[2][0], 0.765)
  assert.equal(q.table.rows[2][0], 0.9)
  const lost = E.validate({ ...d, sheets: [] }).things[0]
  assert.match(lost.tableError, /no longer/)
  assert.equal(lost.table.rows[2][0], 0.9)
  assert.throws(() => one(bound, edit('cell', { value: 'oops' })), /linked worksheet/)
  const free = one(bound, edit('unlink'), edit('cell', { value: 'Beta' }))
  assert.equal(free.table.rows[0][0], 'Beta')
  assert.equal(free.table.link, undefined)
})
test('Cell icons, type overflow and notes use native rendering', async () => {
  const b = draw(
    simple,
    edit('format', { range: 'A2', style: { icon: 'tc', iconSize: 28 } }),
    edit('cell', { range: 'C3', value: 'This is a very long line of text in a tiny cell.' }),
    edit('format', { range: 'C3', style: { fit: false, fs: 44 } }),
  )
  const x = scene(b.things[0])
  assert.ok(x.clipped.includes('C3'))
  assert.ok(x.things.some((v) => v.key === 'tc'))
  assert.match(await E.graphics().svg(b), /data:image\/svg/)
})
test('Invalid geometry, icons, markup and large ranges cannot enter saved specifications', () => {
  const a = [
    { rows: 1000 },
    { rows: 100, columns: 30 },
    { rows: [[1, 2], ['z']] },
    { text: 'a' + String.fromCharCode(0) },
    { values: { rows: [[1]], theme: 'unknown' } },
    { sheet: 'stats', range: 'A1:B600' },
  ]
  for (const value of a) assert.throws(() => one(insert(value)))
  for (const style of [
    { fill: 'red;url(1)' },
    { icon: '__proto__' },
    { digits: 50 },
    { font: 'Unknown' },
    { fs: Infinity },
    { other: true },
    { top: { width: -1 } },
  ])
    assert.throws(() => one(simple, edit('format', { style })))
  assert.throws(() => one(simple, edit('format', { range: 'A0:A1', style: { bold: true } })))
  assert.throws(() => one(simple, edit('merge', { range: 'A1:F201' })))
  assert.throws(() => one(simple, edit('cell', { value: 'b'.repeat(5000) })))
  assert.throws(() => one(simple, edit('cell', { value: 'a' + String.fromCharCode(0) })))
})
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
test('MCP can build, inspect, format and export a figure table without altering its source', async () => {
  const api = service(E, memory(), 'http://127.0.0.1:4173')
  const g = await api.execute('table_guide', {})
  assert.ok(g.rules.includes('bar'))
  const seed = await api.execute('import_figure', { project: doc })
  const result = await api.execute('edit_figure', {
    id: seed.id,
    commands: [
      insert({ sheet: 'stats' }),
      edit('format', { range: 'B2:B4', style: { format: 'percent', digits: 1 } }),
    ],
  })
  const data = await api.execute('inspect_table', {
    id: result.id,
    object: 'result',
    range: 'B2:B4',
    details: true,
  })
  assert.deepEqual(data.values, [[0.89], [0.9], [0.71]])
  assert.equal(data.cells[0].text, '89.0%')
  const csv = await api.execute('export_figure', { id: result.id, format: 'csv', object: 'result' })
  assert.match(csv.resource.text, /Sample,Score,N/)
  const layer = await api.execute('inspect_figure', { id: result.id })
  assert.equal(layer.objects[0].table.link.sheet, 'stats')
})
