import { test } from 'node:test'
import assert from 'node:assert/strict'
import { engine as E, TypeLayout as T, Artboards as B } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'

const label = (id, x, y, text, w = 285, h = 93, fs = 18) => ({
  kind: 'text',
  x,
  y,
  id,
  w,
  h,
  fs,
  color: '#20395A',
  align: 'start',
  text,
})
const para =
  'A caption describes every marked point in a graph. Include measurement units, graphics keys, sample sizes and a definition of each error bar.'
const source = E.validate({
  name: 'Type',
  w: 950,
  h: 620,
  things: [
    label('a', 32, 55, para),
    label('b', 354, 55, 'Use exact P values.'),
    label('c', 32, 236, 'ΔG = −RT ln K', 320, 160, 29),
    { kind: 'ellipse', x: 540, y: 217, w: 310, h: 270, id: 'e', color: '#F2F9F9' },
  ],
})
const run = (d, ...commands) => E.author.edit(d, commands).doc
const cmd = (id, action, extra = {}) => ({ op: 'typeset', ids: [id], options: { action, ...extra } })
const story = (frames, action = 'link', extra = {}) => ({
  op: 'story',
  options: { frames, action, ...extra },
})
const a = (d) => d.things[0],
  b = (d) => d.things[1]
test('Line breaking and layout use local letter advances, justify columns and handle clipped overflow', () => {
  const d = run(
    source,
    cmd('a', 'set', {
      values: {
        font: 'inter',
        columns: 2,
        gutter: 20,
        vertical: 'top',
        padding: 4,
        clip: true,
        justify: true,
      },
    }),
  )
  const o = a(d),
    l = T.layout(o)
  assert.equal(l.overflow, true)
  assert.equal(l.columns.length, 2)
  assert.equal(l.visible, 6)
  assert.equal(l.glyphs.filter((v) => v.position === 0).length, 1)
  assert.equal(l.missing.length, 0)
  assert.ok(l.glyphs.at(-1).position < para.length)
  const resized = run(d, cmd('a', 'fit', { fit: 'size' }))
  assert.ok(a(resized).fs < 18)
  assert.equal(T.measure(a(resized)).overflow, false)
  const taller = run(d, cmd('a', 'fit', { fit: 'height' }))
  assert.ok(a(taller).h > 93)
  assert.equal(T.measure(a(taller)).overflow, false)
  assert.deepEqual(E.validate(d), d)
})
test('Character emphasis, scripts and overrides survive replacement and text editing', () => {
  const d = run(
    source,
    cmd('a', 'range', {
      start: 2,
      end: 9,
      bold: true,
      script: 'sub',
      style: { color: '#177372', font: 'serif', scale: 1.2, highlight: '#FFCEAA' },
    }),
    { op: 'replaceText', ids: ['a'], options: { find: 'caption', replace: 'legend' } },
    { op: 'textRange', ids: ['a'], options: { start: 0, end: 1, underline: true } },
  )
  const o = a(d)
  assert.ok(o.text.startsWith('A legend describes'))
  assert.deepEqual(o.runs.slice(0, 3), [
    [0, 1, 4],
    [1, 2, 0],
    [2, 8, 17],
  ])
  assert.equal(o.typeset.marks[0].end, 8)
  const l = T.layout(o)
  assert.equal(l.glyphs[2].font, 'serif')
  assert.equal(l.glyphs[2].color, '#177372')
  assert.equal(l.glyphs[2].baseline < 0, true)
  assert.equal(l.glyphs[8].color, '#20395A')
  T.changeText(o, 'Figure 2. ' + o.text)
  assert.equal(o.typeset.marks[0].start, 12)
  assert.match(T.draw(o, 'fig'), /fill="#FFCEAA"/)
  T.changeText(o, 'A')
  assert.equal(o.typeset.marks, undefined)
})
test('Lists continue across frames and small caps, hanging indents and initials keep their characters', () => {
  for (const list of T.choices.list) {
    const o = label('d', 0, 0, 'A label\nTissue slide\nCross section', 350, 260)
    T.settings(o, {
      values: {
        font: 'serif',
        vertical: 'top',
        drop: list === 'none' ? 3 : 0,
        case: 'smallCaps',
        indent: 12,
        list,
        first: 4,
      },
    })
    const d = T.layout(o)
    assert.equal(d.overflow, false)
    assert.equal(d.missing.length, 0)
    const chars = d.glyphs.map((g) => g.c).join('')
    assert.match(chars, /A LABEL.*TISSUE SLIDE.*CROSS SECTION/)
    if (list === 'number') assert.match(chars, /4\. .*5\. .*6\./)
    if (list === 'none') assert.ok(d.glyphs[0].fs > o.fs * 2)
  }
})
test('Flow rewraps on resize, edit, duplication, reordering and unlinking without dropping content', () => {
  const d = run(source, story(['a', 'b']))
  const text = para + '\nUse exact P values.'
  assert.equal(a(d).text, text)
  assert.equal(b(d).text, text)
  assert.equal(a(d).flow.to, b(d).flow.from)
  assert.equal(T.measure(a(d)).overflow, false)
  const revised = run(
    d,
    cmd('b', 'range', { format: { text: 'New. ' + text }, style: { color: '#2F49AA' }, end: 4 }),
    cmd('a', 'set', { format: { w: 210 } }),
  )
  assert.equal(a(revised).text, 'New. ' + text)
  assert.deepEqual(a(revised).typeset.marks, b(revised).typeset.marks)
  assert.ok(b(revised).flow.from < b(d).flow.from)
  const copies = run(revised, { op: 'duplicate', ids: ['a', 'b'], options: { dx: 0, dy: 145 } })
  assert.equal(T.groups(copies).size, 2)
  const more = run(revised, story(['a', 'c'], 'add', { merge: false }), story(['c', 'b', 'a'], 'order'))
  assert.equal(more.things[2].flow.order, 0)
  assert.equal(more.things[0].flow.last, true)
  const split = run(revised, story(['a'], 'unlink'))
  assert.equal(a(split).text + b(split).text, a(revised).text)
  assert.equal(T.groups(split).size, 0)
  assert.deepEqual(E.validate(revised), revised)
})
test('Stories work across artboards and correctly preserve text when an earlier frame is deleted', () => {
  const pages = E.validate({
    name: 'Two pages',
    w: 850,
    h: 640,
    things: [a(source)],
    board: 'one',
    artboards: [
      { id: 'one', name: 'First' },
      { id: 'two', name: 'Second', w: 850, h: 640, things: [b(source)] },
    ],
  })
  const d = run(pages, story(['a', 'b']))
  const info = T.inspect(d, a(d))
  assert.deepEqual(
    info.story.map((v) => v.board),
    ['one', 'two'],
  )
  const second = run(B.choose(d, 'two'), {
    op: 'replaceText',
    ids: ['b'],
    options: { find: 'caption', replace: 'legend' },
  })
  assert.ok(a(B.choose(second, 'one')).text.startsWith('A legend'))
  const remain = run(d, { op: 'delete', ids: ['a'] })
  const o = a(B.choose(remain, 'two'))
  assert.equal(o.flow.from, 0)
  assert.equal(o.text, a(d).text)
  assert.equal(T.measure(o).overflow, true)
})
test('Curved text uses sampled curves, vector output and deterministic outlines for supported glyphs', async () => {
  for (const mode of ['arc', 'wave', 'bend', 'path']) {
    const d = run(
      source,
      cmd('c', mode === 'path' ? 'attach' : 'set', {
        values: { mode, font: 'mono', fit: 'shrink', outline: '#FFDD91' },
        ...(mode === 'path' ? { from: 'e', hideSource: true } : {}),
      }),
    )
    const o = d.things[2]
    const letter = T.layout(o)
    assert.ok(letter.path.length > 0 && letter.glyphs.some((g) => Math.abs(g.angle) > 0.1))
    assert.deepEqual(letter.missing, [])
    if (mode === 'path') {
      assert.equal(d.things[3].hidden, true)
      assert.ok(o.typeset.points.length > 200)
    }
    const g = run(d, cmd('c', 'outlines', { keep: true, separate: true }))
    assert.equal(g.things.filter((v) => v.kind === 'path').length, o.text.replaceAll(' ', '').length)
    assert.ok(
      g.things.filter((v) => v.kind === 'path').every((v) => v.w > 0 && v.h > 0 && v.w < 80 && v.h < 80),
    )
    const page = { ...d, things: [o] }
    const svg = await E.graphics().svg(page)
    assert.match(svg, /aria-label="ΔG = −RT ln K"/)
    assert.match(svg, /<use href="#cf-type-/)
    if (mode === 'arc') {
      const pdf = await E.press().publish(page, { format: 'pdf' })
      assert.ok(pdf.data.length > 1900)
      assert.equal(pdf.report.rasterLayers, 0)
      const slides = await E.press().publish(page, { format: 'pptx' })
      assert.ok(slides.data.length > 5000)
      assert.equal(slides.report.editable, 0)
    }
  }
})
test('Text commands are discoverable over MCP, report page positions and leave stored sources unchanged', async () => {
  const entries = new Map()
  const api = service(
    E,
    {
      write: async (r) => entries.set(r.id, structuredClone(r)),
      read: async (k) => structuredClone(entries.get(k)),
    },
    'https://example.test',
  )
  const s = await api.execute('import_figure', { project: source })
  const guide = await api.execute('editor_guide', { command: 'typeset' })
  assert.ok(guide.actions.includes('attach'))
  const changed = await api.execute('edit_figure', {
    id: s.id,
    commands: [story(['a', 'b']), cmd('a', 'range', { start: 0, end: 1, bold: true })],
  })
  const out = await api.execute('inspect_text', {
    id: changed.id,
    object: 'a',
    offset: 0,
    limit: 10,
    glyphs: true,
  })
  assert.equal(out.glyphs.length, 10)
  assert.equal(out.story.length, 2)
  assert.equal(out.text, para.slice(0, 10))
  assert.equal(a(entries.get(s.id).doc).flow, undefined)
})
test('Malformed marks, unsupported glyphs, invalid stories and untrusted values fail safely', () => {
  const o = { ...a(source), text: 'Ω🥼<> &' }
  T.settings(o)
  assert.ok(T.draw(o, 'case').includes('&lt;&gt;'))
  assert.deepEqual(T.measure(o).missing, ['🥼'])
  assert.throws(() => T.toOutlines(o))
  assert.throws(() => T.range(o, { start: 2, end: 4, italic: true }))
  for (const settings of [
    { font: 'constructor' },
    {
      mode: 'path',
      points: [
        [1, 1],
        [1, Infinity],
      ],
    },
    { marks: [{ start: -1, end: 3, style: {} }] },
    { border: 'red" onclick=' },
    { columns: 2.5 },
    { bogus: true },
  ])
    assert.throws(() => T.validate(settings, 10))
  assert.throws(() => run(source, story(['b', 'b'])))
  assert.throws(() => run(source, story(['a', 'b']), cmd('a', 'set', { values: { mode: 'wave' } })))
  assert.throws(() =>
    run(source, story(['a', 'b']), { op: 'symbol', ids: ['b'], options: { action: 'create' } }),
  )
})

test('Extended phonetic, Greek and supplementary-plane symbols have offline outlines and safe offsets', () => {
  const text = 'ʊʃʰ ἀἁᾱ ⢹ 😀'
  for (const bold of [true, false]) {
    const d = E.validate({
      ...source,
      things: [{ ...label('a', 32, 55, text), bold, typeset: { mode: 'frame' } }],
    })
    const o = d.things[0]
    const layout = T.layout(o)
    assert.deepEqual(layout.missing, [])
    const last = layout.glyphs.at(-1)
    assert.ok(last.d.length > 20)
    assert.equal(last.c, '😀')
    assert.equal(last.next, text.length)
    assert.equal(last.position, text.length - 2)
  }
})
