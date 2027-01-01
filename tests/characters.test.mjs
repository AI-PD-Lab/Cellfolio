import { test } from 'node:test'
import assert from 'node:assert/strict'
import { engine as E, TypeLayout as T } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'

const C = E.author.CharacterCatalog
const project = E.validate({
  name: 'Trial',
  w: 480,
  h: 300,
  things: [
    {
      kind: 'text',
      id: 's',
      x: 10,
      y: 15,
      w: 452,
      h: 196,
      fs: 19,
      align: 'start',
      color: '#173259',
      text: 'Signal (unit)',
      runs: [
        [0, 8, 1],
        [8, 12, 2],
        [12, 13, 0],
      ],
    },
  ],
})
const cmd = (options) => ({ op: 'typeset', ids: ['s'], options: { action: 'insert', ...options } })
const edit = (o, doc = project) => E.author.edit(doc, [cmd(o)]).doc

test('The searchable index uses actual local outlines and distinguishes symbols and units', () => {
  const texts = new Set(),
    length = C.find().total
  for (let offset = 0; offset < length; offset += 120) {
    const page = C.find({ offset, limit: 120 })
    for (const entry of page.results) {
      assert.ok(entry.regular.length || entry.bold.length)
      assert.ok(!texts.has(entry.text))
      assert.equal(
        entry.code
          .split(' ')
          .map((x) => String.fromCodePoint(parseInt(x.slice(2), 16)))
          .join(''),
        entry.text,
      )
      texts.add(entry.text)
    }
  }
  assert.equal(length, texts.size)
  assert.ok(length > 5200)
  assert.equal(C.find({ category: 'units' }).total, 40)
  assert.ok(C.find({ category: 'greek' }).total > 300)
  for (const [query, result] of [
    ['U+03B1', 'α'],
    ['0x00b5', 'µ'],
    ['σ', 'σ'],
    ['sigma', 'σ'],
    ['lambda', 'λ'],
    ['equilibrium', '⇌'],
    ['beta subscript', 'ᵦ'],
    ['square micrometre', 'µm²'],
    ['degrees Celsius', '°C'],
    ['mg/ml', 'mg mL⁻¹'],
    ['um', 'µm'],
    ['µm', 'µm'],
    ['µM', 'µM'],
    ['😀', '😀'],
  ])
    assert.equal(C.find({ query }).results[0]?.text, result, query)
  assert.equal(C.find({ font: 'inter', query: 'U+03B1' }).total, 0)
  assert.ok(C.find({ font: 'sans', query: 'U+03B1', bold: true }).results[0].bold.includes('sans'))
  assert.equal(C.find({ query: 'U+110000' }).total, 0)
  for (const opts of [
    { query: 42 },
    { category: 'toString' },
    { font: 'Times' },
    { bold: 1 },
    { offset: -1 },
    { limit: 121 },
  ]) {
    assert.throws(() => C.find(opts))
  }
})

test('Range insertion preserves style, uses UTF-16 boundaries and guards the story limit', () => {
  const out = edit({ start: 8, end: 12, text: 'µm' })
  assert.equal(out.things[0].text, 'Signal (µm)')
  assert.deepEqual(out.things[0].runs, [
    [0, 8, 1],
    [8, 10, 2],
    [10, 11, 0],
  ])
  assert.equal(out.things[0].typeset, undefined)
  const frame = structuredClone(project)
  frame.things[0].typeset = { mode: 'frame', marks: [{ start: 8, end: 12, style: { color: '#ac2051' } }] }
  const result = edit({ start: 8, end: 12, text: '😀' }, frame)
  assert.equal(result.things[0].text, 'Signal (😀)')
  assert.equal(T.layout(result.things[0]).glyphs.find((g) => g.c === '😀').color, '#ac2051')
  assert.equal(edit({ text: ' ± 2' }, result).things[0].text, 'Signal (😀) ± 2')
  for (const opts of [
    { text: 'x', start: 9 },
    { text: 'y', start: 7, end: 9 },
    { text: 'x', end: 1 },
    { text: 'x', start: 10, end: 2 },
    { text: 'x', start: -1 },
    { text: 'x', start: 30 },
    { text: '\ud83d' },
    { text: 'x'.repeat(3990) },
    { text: '\0' },
    { text: '😀', bold: true },
  ]) {
    assert.throws(() => edit(opts, result))
  }
  assert.equal(project.things[0].text, 'Signal (unit)')
})

test('The project API finds a unit, previews it, saves one revision and exports a new text label', async () => {
  const saved = new Map()
  const api = service(
    E,
    {
      write(r) {
        saved.set(r.id, structuredClone(r))
      },
      read(k) {
        return structuredClone(saved.get(k))
      },
    },
    'cellfolio://studio',
  )
  const tools = (await api.rpc({ id: 9, method: 'tools/list' })).result.tools
  assert.equal(tools.find((t) => t.name === 'find_characters').annotations.readOnlyHint, true)
  const { results } = await api.execute('find_characters', { query: 'square micrometer', limit: 1 })
  assert.equal(results[0].text, 'µm²')
  assert.equal(saved.size, 0)
  const { id } = await api.execute('import_figure', { project })
  const args = { id, commands: [cmd({ text: results[0].text, start: 8, end: 12 })] }
  await api.execute('edit_figure', { ...args, dryRun: true })
  assert.equal(saved.size, 1)
  const child = await api.execute('edit_figure', { ...args, dryRun: false })
  assert.equal(saved.size, 2)
  assert.equal(saved.get(id).doc.things[0].text, 'Signal (unit)')
  assert.equal(saved.get(child.id).doc.things[0].text, 'Signal (µm²)')
  const out = await api.execute('export_figure', { id: child.id, format: 'af' })
  assert.equal(out.totals.images, 0)
  assert.equal(out.totals.labels, 1)
})
