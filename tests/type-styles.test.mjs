import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
const A = E.author,
  M = A.TypeStyles,
  T = A.TypeLayout
const nodes = [
  { id: 'one', text: 'Overview\nMean values by group\nCohort A\t12.35\nControl\t0.5' },
  { id: 'two', text: 'Fig. 1' },
]
const base = {
  name: 'Paper',
  w: 910,
  h: 470,
  things: nodes.map(({ id, text }, i) => ({
    kind: 'text',
    x: 10 + i * 485,
    y: 20,
    w: 400,
    h: 340,
    id,
    text,
    fs: 19,
    color: '#334565',
    align: 'start',
  })),
}
const cmd = (action, options = {}, ids = ['one']) => ({
  op: 'textStyle',
  ids,
  options: { action, ...options },
})
const exec = (doc, ...c) => A.edit(doc, c).doc
const use = (id, options = {}, ids) => cmd('apply', { id, ...options }, ids)
const change = (id, values) => cmd('update', { id, values }, [])
const title = 'style-journal-title',
  body = 'style-journal-body',
  em = 'style-journal-accent'
const doc = exec(base, cmd('install'), use(title, { thenNext: true }), use(em, { start: 1, end: 3 }))
const glyph = (o, i) => T.layout(o).glyphs.find((g) => g.position === i)
const first = (d) => d.things[0]
const library = (d) => M.definitions(d.typeStyles)
const page = (action, settings) => ({ op: 'artboard', ids: [], options: { action, ...settings } })
test('Paragraph and character styles cascade through the next paragraph and across artboards', () => {
  const copies = exec(
    doc,
    page('duplicate', { id: 'twoPage' }),
    change(body, { font: 'serif', fs: 20, color: '#551177' }),
  )
  for (const p of A.Artboards.records(copies)) {
    const o = first(p),
      q = glyph(o, 1)
    assert.equal(q.color, '#21486d')
    assert.equal(q.fs, 24)
    assert.equal(q.font, 'serif')
    assert.equal(glyph(o, 10).fs, 20)
    assert.equal(glyph(o, 10).color, '#551177')
  }
  assert.equal(M.inspect(copies).find((v) => v.id === em).usage.length, 2)
  const updated = exec(copies, change(title, { fs: null }))
  assert.equal(glyph(first(updated), 0).fs, 20)
  const save = E.validate(JSON.parse(JSON.stringify(updated)))
  assert.deepEqual(M.refs(first(save)), M.refs(first(updated)))
  const standalone = A.Artboards.page(save)
  assert.equal(E.validate(standalone).typeStyles.length, 8)
})
test('Explicit formatting overrides stay local, reset returns to the style and scripts survive', () => {
  const local = exec(
    doc,
    {
      op: 'typeset',
      ids: ['one'],
      options: {
        action: 'range',
        start: 0,
        end: 1,
        style: { color: '#22aa00' },
        bold: false,
        script: 'super',
      },
    },
    change(body, { color: '#551177' }),
  )
  const g = glyph(first(local), 0)
  assert.equal(g.color, '#22aa00')
  assert.equal(g.bold, false)
  assert.ok(Math.abs(g.fs - 16.8) < 0.001)
  const reset = exec(local, cmd('reset', { id: title, start: 0, end: 2 }))
  assert.equal(glyph(first(reset), 0).bold, true)
  assert.equal(glyph(first(reset), 0).color, '#551177')
  assert.ok(Math.abs(glyph(first(reset), 0).fs - 16.8) < 0.001)
  assert.equal(glyph(first(reset), 1).color, '#21486d')
})
test('Derive, duplicate, sample, collapse inheritance and freeze without destroying local appearance', () => {
  const d = exec(
    doc,
    cmd('duplicate', { id: body, newId: 'derived', name: 'Footnote', inherit: true }),
    cmd('duplicate', { id: body, newId: 'copy', name: 'Separate' }),
    change(body, { fs: 22 }),
    cmd('create', { id: 'sample', name: 'From heading', capture: true, kind: 'paragraph' }),
  )
  const defs = library(d)
  assert.equal(defs.resolve('copy').values.fs, 16)
  assert.equal(defs.resolve('derived').values.fs, 22)
  assert.equal(defs.resolve('sample').values.fs, 24)
  const frozen = exec(d, cmd('detach', { kind: 'paragraph', start: 10, end: 15 }), change(body, { fs: 21 }))
  assert.equal(glyph(first(frozen), 10).fs, 22)
  assert.equal(glyph(first(frozen), 33).fs, 21)
  const removed = exec(frozen, cmd('delete', { id: body }))
  assert.ok(!library(removed).resolve('derived').base)
  assert.equal(glyph(first(removed), 33).fs, 21)
  assert.equal(glyph(first(removed), 0).fs, 24)
  assert.ok(!M.refs(first(removed)).some((t) => t.id === body))
  const pruned = exec(removed, cmd('prune'))
  assert.ok(!pruned.typeStyles.some((t) => t.id === 'derived'))
  assert.equal(M.unused(pruned).length, 0)
})
test('Tabular results align decimal separators, support leaders and preserve numeric text', async () => {
  const d = exec(doc, change(body, { tabs: [{ at: 227, align: 'decimal', leader: 'dots' }] }))
  const layout = T.layout(first(d))
  const points = layout.glyphs.filter((o) => o.c === '.')
  assert.equal(points.length, 2)
  assert.ok(points.every((p) => Math.abs(p.x - 227) < 0.01))
  assert.equal(first(d).text, nodes[0].text)
  assert.match(await E.graphics().svg(d), /stroke-dasharray="/)
  const shifted = exec(d, change(body, { tabs: [{ at: 260, align: 'right', leader: 'dash' }] }))
  const ends = T.layout(first(shifted))
    .glyphs.filter((t) => t.c === '5')
    .slice(-2)
  assert.ok(ends.every((q) => Math.abs(q.x + q.width - 260) < 0.01))
})
test('Keep-with-next avoids stranding a heading at the foot of a column and falls back when space runs out', () => {
  const o = {
    ...first(base),
    h: 36,
    w: 320,
    text: 'Line 1\nHeading\nText',
    fs: 14,
    typeset: { columns: 2, vertical: 'top', gutter: 16 },
  }
  const doc = exec(
    { ...base, things: [o] },
    cmd('create', { id: 'h', kind: 'paragraph', name: 'Heading', values: { keep: true, bold: true } }),
    use('h', { start: 7, end: 14 }),
  )
  const t = T.layout(first(doc))
  assert.equal(t.columns[0].rows.length, 1)
  assert.equal(t.columns[1].rows.length, 2)
  const small = T.layout({ ...first(doc), h: 18 })
  assert.ok(small.overflow && small.visible > 0)
})
test('An inserted paragraph follows next-style rules and an imported book remaps colliding IDs', () => {
  const d = exec(doc, use(title))
  const o = first(d)
  T.changeText(o, o.text + '\n', d.typeStyles)
  T.changeText(o, o.text + 'New paragraph', d.typeStyles)
  assert.equal(M.refs(o).at(-1).id, body)
  const imported = exec(d, cmd('import', { styles: d.typeStyles }))
  assert.equal(imported.typeStyles.length, 16)
  const replica = imported.typeStyles.find((v) => v.name === 'Heading 2')
  assert.notEqual(replica.base, body)
  assert.equal(library(imported).resolve(replica.base).name, 'Body 2')
})
test('Invalid inheritance, paragraph options, ranges, tags and character formats fail before update', () => {
  for (const bad of [
    cmd('update', { id: body, base: title }),
    cmd('update', { id: title, base: em }),
    cmd('update', { id: em, next: body }),
    change(body, { tabs: [12, 10] }),
    change(body, { fs: 0 }),
    change(body, { left: Infinity }),
    change(em, { align: 'start' }),
    use(em, { start: 7, end: 5 }),
    change(em, { strike: 'no' }),
    cmd('create', { id: '__proto__', name: 'X' }),
    cmd('create', { name: 'Heading' }),
  ])
    assert.throws(() => exec(doc, bad))
  const unsafe = structuredClone(doc)
  unsafe.things[0].typeset.marks[0].style.paragraph.values.color = 'javascript:x'
  assert.throws(() => E.validate(unsafe))
  assert.equal(library(doc).resolve(body).values.fs, 16)
})
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
test('Project type styles are reachable through MCP with resolved ranges and stable references', async () => {
  const api = service(E, memory(), 'http://127.0.0.1:4173')
  const g = await api.execute('editor_guide', { command: 'textStyle' })
  assert.ok(g.actions.includes('clear') && g.paragraph.includes('tabs'))
  const project = await api.execute('import_figure', { project: doc })
  const updated = await api.execute('edit_figure', {
    id: project.id,
    commands: [change(body, { color: '#336611' })],
  })
  const inspect = await api.execute('inspect_text_styles', { id: updated.id, style: title })
  assert.equal(inspect.usage[0].object, 'one')
  assert.equal(inspect.computed.color, '#336611')
  assert.equal(inspect.values.color, undefined)
  const parent = await api.execute('inspect_text_styles', { id: project.id })
  assert.equal(parent.styles.length, 8)
  assert.equal(parent.styles[0].computed.color, '#26364b')
})
