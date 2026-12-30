import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
const A = E.author,
  P = A.PasteData
const paper = { name: 'Clipboard', w: 960, h: 680, things: [] }
const methods = (text) => P.preview({ text }).suggestions.map((v) => v.method)
const paste = (options) => ({ op: 'paste', options })
test('clipboard distinguishes prose, single columns and tables and respects quoted delimiters', () => {
  assert.ok(P.likely('X\tY\n1\t2'))
  assert.ok(P.likely('counts\n1.4\n2.2'))
  assert.equal(P.likely('No, really.\nNo, thank you.'), false)
  assert.equal(P.likely('one, two'), false)
  const input = P.read({
    text: '\ufeff"Subject, ID";Visit;Reading\r\n"line\nbreak";day1;2,1\r\nA;"day;2";0,04e2\r\n',
  })
  assert.equal(input.header, true)
  assert.equal(input.decimal, 'comma')
  assert.equal(input.delimiter, 'semicolon')
  assert.deepEqual(input.table.headers, ['Subject, ID', 'Visit', 'Reading'])
  assert.deepEqual(input.table.rows, [
    ['line\nbreak', 'day1', '2.1'],
    ['A', 'day;2', '0.04e2'],
  ])
  assert.equal(input.profile.numeric, 1)
  assert.equal(input.profile.complete, 2)
  const raw = 'Well\tResult\nA1\t1,234\nA2\t3,456'
  assert.match(P.read({ text: raw }).notes.join(' '), /decimal mark/i)
  assert.equal(P.read({ text: raw }).table.rows[0][1], '1,234')
  assert.equal(P.read({ text: raw, decimal: 'comma' }).table.rows[0][1], '1.234')
  assert.equal(P.read({ text: raw, header: false }).profile.rows, 3)
  assert.deepEqual(P.preview({ text: '="Cost"\t=SUM(1,2)\n@X\t-5', header: false }).rows, [
    ['="Cost"', '=SUM(1,2)'],
    ['@X', '-5'],
  ])
})
test('separate label, numeric and well columns, including nonadjacent pairs', () => {
  const long = 'Arm\tTime\tNotes\tValue\nA\t1\tgood\t2\nB\t1\tbest\t3\nA\t2\tbest\t4\nB\t3\tgreat\t5'
  const labels = P.read({ text: long }).suggestions
  const setting = (id) => labels.find((v) => v.method === id).options
  assert.deepEqual(setting('xy').columns, [1, 3])
  assert.deepEqual(setting('replicates_long').columns, [1, 0, 3])
  assert.equal(setting('replicates_long').error, 'none')
  assert.deepEqual(setting('long_groups').columns, [0, 3])
  assert.deepEqual(setting('factor_map').columns, [0, 2, 1])
  assert.equal(methods('Visit\tTime\tValue\nV01\t0\t0.5\nV02\t1\t0.7').includes('plate_map'), false)
  assert.ok(methods('Well,Amount\nA01,8\nA10,1\nA100,5').includes('plate_map'))
  assert.ok(!methods('Well,Amount\nA01,8\nA1,1').includes('plate_map'))
  assert.equal(methods('\t1\t2\t3\nA\t11\t17\t19\nB\t13\t19\t20')[0], 'plate_grid')
  assert.ok(!methods('Sample,Y\nA,3\nB,').includes('dotplot'))
})
test('header control and bounds; no records hidden by a header guess', () => {
  const header = 'Name|Value|Value\nA|1|3\nB|4'
  const parsed = P.preview({ text: header })
  assert.deepEqual(parsed.headers, ['Name', 'Value', 'Value (2)'])
  assert.equal(parsed.profile.complete, 1)
  assert.equal(parsed.notes.length, 2)
  assert.equal(parsed.rows[1][2], null)
  assert.throws(() => P.read({ text: 'X\tY', header: true }), /below/)
  assert.throws(() => P.read({ text: 'x', delimiter: 'constructor' }), /separator/)
  assert.throws(() => P.read({ text: 'a,b\n"c' }), /closing/)
  assert.throws(() => P.read({ text: 'x\u0000y' }), /Paste text/)
  const text = Array.from({ length: 500 }, (_, i) => 'item ' + i + '\t' + i).join('\n')
  const result = P.preview({ text })
  assert.equal(result.canPlace, false)
  assert.equal(result.rows.length, 10)
  assert.equal(result.truncated, true)
  assert.throws(() => A.edit(paper, [paste({ text, mode: 'table' })]), /too large/)
  const doc = A.edit(paper, [paste({ text, sheet: 'long' })]).doc
  assert.equal(doc.sheets[0].rows.length, 500)
  assert.equal(doc.things.length, 0)
})
test('paste creates a linked table and a sheet atomically with correct header offsets', () => {
  const text = '1,2\n3,4',
    options = { text, mode: 'table', header: false, theme: 'lagoon', sheet: 'metrics', id: 'v' }
  const r = A.edit(paper, [paste(options)])
  assert.deepEqual(r.selection, ['v'])
  assert.equal(r.log[0].sheet, 'metrics')
  const t = r.doc.things[0].table
  assert.equal(t.head, 0)
  assert.equal(t.theme, 'lagoon')
  assert.deepEqual(t.link.range, [1, 0, 2, 1])
  assert.deepEqual(t.rows, [
    ['1', '2'],
    ['3', '4'],
  ])
  assert.equal(r.doc.sheets[0].id, t.link.sheet)
  assert.throws(() => A.edit(paper, [paste(options), paste(options)]), /unused/)
  assert.equal(paper.sheets, undefined)
})
test('MCP uses supplied text only and reports a new linked layer', async () => {
  const api = service(E, memory(), 'http://127.0.0.1:4173')
  const text = 'Day,Count\n1,4\n2,10'
  const preview = await api.execute('inspect_paste', { text })
  assert.equal(preview.suggestions[0].method, 'xy')
  const seed = await api.execute('import_figure', { project: paper })
  const { id } = await api.execute('edit_figure', {
    id: seed.id,
    commands: [paste({ mode: 'table', sheet: 'counts', name: 'Counts', text, id: 'disp' })],
  })
  const r = await api.execute('inspect_table', { id, object: 'disp', range: 'A1:B3' })
  assert.deepEqual(r.values, [
    ['Day', 'Count'],
    ['1', '4'],
    ['2', '10'],
  ])
})
