import test from 'node:test'
import assert from 'node:assert/strict'
import { scienceService } from '../scripts/science.mjs'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
const A = E.author,
  B = A.Artboards,
  F = A.DataFields
const sheet = A.Worksheets.asSheet(
  {
    headers: ['Sample', 'Mean', 'SE', 'Color', 'Asset'],
    rows: [
      ['A1', 0.91, 0.132, '#6459ca', 'tc'],
      ['B2', 0.41, 0.481, '#73aba3', 'tc'],
      ['C3', 0.51, 0.241, '#4573d5', 'tc'],
      ['D4', 0.29, 0.135, '#9b6798', 'tc'],
      ['E5', 0.19, 0.114, '#515faa', 'tc'],
    ],
  },
  'Signals',
  's1',
)
const label = (id, x = 110, y = 110) => ({
  id,
  kind: 'text',
  x,
  y,
  w: 245,
  h: 45,
  fs: 19,
  color: '#11466b',
  text: 'Value',
})
const square = { id: 'shape', kind: 'rect', x: 54, y: 105, w: 40, h: 40, color: '#654fac' }
const doc = E.validate({
  name: 'Signal study',
  w: 880,
  h: 560,
  things: [square, label('caption')],
  sheets: [sheet],
})
const f = (id, field) => ({ op: 'dataField', ids: [id], options: { field } })
const token = (pattern, more = {}) => f('caption', { pattern, sheet: 's1', ...more })
const fill = f('shape', { mode: 'fill', sheet: 's1', column: 'Color' })
const source = A.edit(doc, [fill, token('{{Sample}} · {{Mean|.2f}} ± {{SE|.2f}}')]).doc
const merge = (d, options, ids = []) => A.edit(d, [{ op: 'mergeRecords', ids, options }]).doc
const defaults = { layout: 'grid', rows: 2, columns: 2, name: 'Samples {{Sample}}' }
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
const apply = (d, ...cmds) => A.edit(d, cmds).doc
const text = (d) => d.things.find((o) => o.id === 'caption').text
const write = (d, fn) => {
  const copy = structuredClone(d)
  fn(copy.sheets[0])
  return E.validate(copy)
}

test('Text can combine row values, absolute cells, custom number formats and artboard fields', () => {
  const mixed = apply(
    doc,
    token(
      '{{@project}} / {{@artboard}} {{@letter}} · {{@page|02}} of {{@pages}} · {{@sheet}} #{{@row}} · {{Sample|lower}} / {{=B2|.2e}} / {{#2|.1%}}',
    ),
  )
  assert.equal(text(mixed), 'Signal study / Artboard 1 a · 01 of 1 · Signals #1 · a1 / 4.10e-1 / 91.0%')
  const latest = apply(mixed, { op: 'artboard', options: { action: 'duplicate', name: 'Repeat' } })
  assert.equal(
    latest.things[1].text,
    'Signal study / Repeat b · 02 of 2 · Signals #1 · a1 / 4.10e-1 / 91.0%',
  )
  assert.match(text(B.choose(latest, 'board-1')), /01 of 2/)
  for (const [x, fmt, val] of [
    [0.00002, 'p', '<0.001'],
    [0.182774, 'p', '0.183'],
    [12, '03', '012'],
    [1.354, ' .2f '.trim(), '1.35'],
    [27, 'A', 'AA'],
    [703, 'a', 'aaa'],
    [123.563, '.3g', '124'],
  ])
    assert.equal(F.format(x, fmt), val)
  assert.throws(() => F.format(2, 'p'))
  assert.throws(() => F.format(0.7, '.23f'))
  const title = apply({ ...doc, sheets: [] }, f('caption', { pattern: '{{@project}} / {{@page}}' }))
  assert.equal(text(title), 'Signal study / 1')
  assert.equal(
    text(
      write(mixed, (s) => {
        s.rows[0][1] = null
      }),
    )
      .split(' / ')
      .at(-1),
    '—',
  )
})

test('Position, key tracking, explicit record changes and detached values survive saving', () => {
  const keyed = apply(doc, token('{{Sample}} = {{Mean|.3f}}', { keyColumn: 'Sample', row: 1 }))
  assert.equal(text(keyed), 'B2 = 0.410')
  assert.equal(keyed.things[1].field.keyValue, 'B2')
  const sorted = write(keyed, (t) => {
    t.rows.reverse()
    t.rows[3][1] = 0.9
  })
  assert.equal(text(sorted), 'B2 = 0.900')
  assert.equal(sorted.things[1].field.row, 3)
  assert.equal(text(write(source, (s) => s.rows.reverse())), 'E5 · 0.19 ± 0.11')
  const set = (action, v = {}) => ({ op: 'dataField', ids: ['caption'], options: { action, ...v } })
  const d = apply(sorted, set('record', { row: 2 }))
  assert.equal(text(d), 'C3 = 0.510')
  const frozen = apply(d, set('detach'))
  assert.ok(!frozen.things[1].field)
  assert.equal(text(write(frozen, (t) => (t.rows[2][1] = 0.822))), 'C3 = 0.510')
  const updated = apply(d, { op: 'set', ids: ['caption'], options: { values: { text: 'Manual' } } })
  assert.equal(text(updated), 'Manual')
  assert.equal(updated.things[1].field, undefined)
  const broken = write(sorted, (t) => t.rows.splice(3, 1))
  assert.ok(broken.things[1].fieldError)
  assert.equal(text(broken), '—')
  assert.ok(A.Preflight.analyze(broken).issues.some((v) => v.code === 'field' && v.severity === 'error'))
  const recovered = write(broken, (t) => t.rows.push(sheet.rows[1]))
  assert.equal(text(recovered), 'B2 = 0.410')
  assert.equal(recovered.things[1].fieldError, undefined)
})

test('Cell values can drive colors, icons, numeric ramps and opacity, with validation on bind', () => {
  const m = (mode, extra) =>
    apply(doc, f('shape', { mode, sheet: 's1', column: 'Mean', ...extra })).things[0]
  assert.equal(m('opacity', {}).opacity, 0.91)
  assert.equal(m('tint', { low: '#000000', high: '#ffffff' }).color, '#e8e8e8')
  assert.equal(m('tint', { min: 1, max: 0, low: '#000000', high: '#ffffff' }).color, '#171717')
  assert.equal(m('stroke', { column: 'Color' }).stroke, '#6459ca')
  const icon = E.validate({
    ...doc,
    things: [{ id: 'm', kind: 'icon', key: 'tc', x: 10, y: 15, w: 100, h: 100 }],
  })
  const placed = apply(icon, f('m', { mode: 'icon', sheet: 's1', column: 'Asset' }))
  assert.equal(placed.things[0].key, 'tc')
  const invalid = write(placed, (t) => (t.rows[0][4] = 'file:///x.png'))
  assert.ok(invalid.things[0].fieldError)
  assert.equal(invalid.things[0].key, 'tc')
  assert.throws(() => m('fill', { column: 'Sample' }))
  assert.throws(() => m('tint', { min: 1, max: 1 }))
  assert.throws(() => m('text', { pattern: '{{Sample}}' }))
  assert.throws(() => m('tint', { low: 'url(#abc)' }))
})

test('Record grids support mirrored order, variable ranges, independent page exports and one-off field copies', () => {
  const prior = structuredClone(source)
  const plan = F.plan(source, [], { ...defaults, origin: 'br', order: 'down' })
  assert.equal(plan.count, 2)
  assert.equal(plan.records[0].left, plan.records[1].left)
  assert.ok(plan.records[0].top > plan.records[1].top && plan.records[2].left < plan.records[0].left)
  const d = merge(source, { ...defaults, origin: 'br', order: 'down' })
  const pages = B.records(d)
  assert.equal(pages.length, 3)
  assert.deepEqual(
    pages.map((p) => p.things.length),
    [2, 8, 2],
  )
  assert.deepEqual(
    pages.map((p) => p.name),
    ['Artboard 1', 'Samples A1', 'Samples E5'],
  )
  assert.equal(new Set(B.items(d).map((o) => o.id)).size, 12)
  assert.deepEqual(
    pages[1].things.filter((o) => o.kind === 'text').map((o) => o.field.row),
    [0, 1, 2, 3],
  )
  assert.equal(pages[1].things[0].group, pages[1].things[1].group)
  assert.notEqual(pages[1].things[0].group, pages[1].things[2].group)
  const few = merge(source, { start: 1, step: 2, end: 4, linked: false })
  assert.deepEqual(
    B.records(few).map((p) => p.things[1].text.slice(0, 2)),
    ['A1', 'B2', 'D4'],
  )
  assert.ok(few.things.every((o) => !o.field))
  assert.ok(B.records(few)[0].things.every((o) => o.field))
  assert.deepEqual(source, prior)
  const partial = merge(source, defaults, ['caption'])
  assert.equal(partial.things.length, 5)
  assert.equal(partial.things[0].color, source.things[0].color)
  const constant = apply(source, f('shape', { ...fill.options.field, fixed: true }))
  assert.ok(
    merge(constant, defaults)
      .things.filter((o) => o.kind === 'rect')
      .every((o) => o.field.row === 0),
  )
  const preview = E.mergeRecords(source, [], defaults, 1)
  assert.equal(preview.doc.things[1].text.slice(0, 2), 'E5')
  assert.deepEqual(source, prior)
})

test('Invalid fields, ranges, broken dependency sets and missing columns never rewrite the source', () => {
  for (const bad of [
    '{{bad}}',
    '{{Mean|.18f}}',
    'no fields',
    '{{=AA1}}',
    '{{{{Mean}}',
    '{{#7}}',
    '{{Sample|p}}',
    '{{Mean|f(x)}}',
    '{{@row',
  ])
    assert.throws(() => apply(doc, token(bad)))
  for (const bad of [
    { rows: 27 },
    { columns: 0 },
    { start: 5 },
    { step: 0 },
    { origin: 'auto' },
    { margin: 500 },
    { scale: 'huge' },
  ])
    assert.throws(() => merge(source, { ...defaults, ...bad }))
  const clip = apply(source, { op: 'clip', ids: ['caption'], options: { source: 'shape' } })
  assert.throws(() => merge(clip, defaults, ['caption']), /Include both/)
  assert.equal(merge(clip, defaults).things[1].clips[0].source !== source.things[0].id, true)
  const duplicate = write(doc, (t) => (t.rows[1][0] = 'A1'))
  assert.throws(() => apply(duplicate, token('{{Sample}}', { keyColumn: 'Sample' })))
  const invalid = write(source, (t) => (t.headers[1] = 'Changed'))
  assert.equal(text(invalid), '—')
  assert.ok(invalid.things[1].fieldError)
  const unsafe = write(source, (t) => (t.rows[0][0] = '{{@page}}<svg onload="">'))
  assert.ok(text(unsafe).includes('{{@page}}'))
})

const science = scienceService()
science?.close()
test(
  'MCP can build a repeating design with a computed field, revise its source and read results across pages',
  { skip: !science },
  async (t) => {
    const sci = scienceService()
    t.after(() => sci.close())
    const api = service(E, memory(), 'http://127.0.0.1:4173', sci)
    const help = await api.execute('editor_guide', { command: 'dataField' })
    assert.ok(help.pageFields['@sheet'])
    const input = await api.execute('import_figure', { project: doc })
    const ref = { $ref: 'calc.sheet' }
    const flow = await api.execute('run_workflow', {
      id: input.id,
      steps: [
        {
          as: 'calc',
          tool: 'edit_worksheet',
          arguments: { sheet: 's1', action: 'formulas', expression: 'Scaled = B * 100' },
        },
        {
          as: 'linked',
          tool: 'edit_figure',
          arguments: {
            commands: [
              f('caption', { sheet: ref, pattern: '{{Sample}} · {{Scaled|.1f}}' }),
              { op: 'mergeRecords', options: { sheet: ref, ...defaults } },
            ],
          },
        },
      ],
    })
    assert.equal(flow.boards.length, 3)
    const pasted = await api.execute('edit_worksheet', {
      id: flow.id,
      sheet: 's1',
      action: 'paste',
      at: { row: 4, column: 1 },
      values: [[0.145]],
    })
    const record = await api.read(pasted.id)
    const last = B.records(record.doc).at(-1)
    assert.equal(last.things[1].text, 'E5 · 14.5')
    assert.equal(A.layerInfo(last.things[1]).field.sheet, 's1')
    await assert.rejects(
      api.execute('edit_worksheet', { id: pasted.id, sheet: 's1', action: 'delete' }),
      /fields/,
    )
  },
)
