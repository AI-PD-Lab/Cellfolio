import test from 'node:test'
import assert from 'node:assert/strict'
import { DOMParser } from '@xmldom/xmldom'
import { unzipSync, strFromU8 } from 'fflate'
import { service } from '../server/api.mjs'
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
import { engine as E, Artboards as B } from '../scripts/common.mjs'
const A = E.author,
  P = A.Publication
const v = { name: 'Trial', w: 790, h: 900, things: [] },
  cmd = (action, opt = {}, ids = []) => ({ op: 'publication', ids, options: { action, ...opt } }),
  board = (action, b, opt = {}) => ({ op: 'artboard', options: { action, board: b, ...opt } })
const commands = [
  cmd('section', { values: { name: 'Front', format: 'roman', start: 1 } }),
  cmd('contents', { id: 'toc', values: { list: 'figures' } }),
  board('new', 'board-1', { id: 'methods', name: 'Methods' }),
  cmd('section', { values: { name: 'Supplement', prefix: 'S', start: 1 } }),
  {
    op: 'add',
    options: { objects: [{ id: 'plot', kind: 'rect', x: 10, y: 15, w: 100, h: 150, color: '#123456' }] },
  },
  cmd('mark', { values: { role: 'figure', label: 'Our result' } }, ['plot']),
  cmd('link', { values: { kind: 'doi', target: '10.1000/test' } }, ['plot']),
  cmd('running', { values: { position: 'footer', align: 'outer' } }),
  board('switch', 'board-1'),
  cmd('reference', { id: 'ref1', values: { kind: 'layer', target: 'plot' } }),
]
const d = A.edit(v, commands).doc
const edit = (doc, ...steps) => A.edit(doc, steps).doc
const layer = (d, id) => B.items(d).find((o) => o.id === id)
const make = (item) => ({ op: 'add', options: { objects: [item] } })
const gotoPage = (k) => board('switch', k)
const linked = (id, target, more = {}) =>
  cmd('reference', { id, values: { kind: 'layer', target }, ...more })
const mark = (id, role = 'title', settings = {}) => cmd('mark', { values: { role, ...settings } }, [id])
const list = (id, type, extra = {}, values = {}) =>
  cmd('contents', { id, ...extra, values: { list: type, ...values } })
const text = (id, word, x = 35, y = 22) =>
  make({ kind: 'text', id, text: word, x, y, w: 300, h: 40, fs: 19, color: '#222222' })
const issues = (d) => A.Preflight.analyze(d).issues.map((i) => i.code)

test('Section numbering, running text, label counters, lists and references survive switching pages and saving', async () => {
  const summary = P.inspect(d)
  assert.deepEqual(
    summary.pages.map((p) => [p.folio, p.ordinal, p.section]),
    [
      ['i', 1, 'Front'],
      ['S1', 2, 'Supplement'],
    ],
  )
  assert.equal(layer(d, 'toc').listRows[0].title, 'Figure 1   Our result')
  assert.equal(layer(d, 'ref1').text, 'Figure 1 · p. S1')
  assert.deepEqual(
    B.items(d)
      .filter((o) => o.running)
      .map((o) => [o.text, o.align]),
    [
      ['i', 'end'],
      ['S1', 'start'],
    ],
  )
  const moved = edit(d, board('reorder', 'methods', { index: 0 }))
  assert.equal(moved.things.find((o) => o.running).align, 'start')
  assert.equal(layer(d, 'ref1').text, 'Figure 1 · p. S1')
  const next = edit(
    d,
    gotoPage('methods'),
    board('new', 'methods', { id: 'back' }),
    cmd('running', {
      values: { position: 'header', pattern: '{{@section}} · {{@sectionPage}} of {{@sectionPages}}' },
    }),
  )
  assert.equal(next.things.find((o) => o.running).text, 'Supplement · 2 of 2')
  const roundTrip = E.validate(JSON.parse(JSON.stringify(next)))
  assert.deepEqual(P.inspect(next), P.inspect(roundTrip))
  assert.equal(P.inspect(roundTrip).pages.at(-1).folio, 'S2')
  const hidden = edit(next, cmd('section', { board: 'methods', values: { format: 'none' } }))
  assert.equal(layer(hidden, 'toc').listRows[0].folio, '')
  assert.ok(hidden.things.find((o) => o.running).folioHidden)
  assert.doesNotMatch(await E.graphics().svg(hidden), /<text/)
  assert.equal(
    P.inspect(edit(hidden, cmd('section', { board: 'methods', clear: true }))).pages.at(-1).folio,
    'iii',
  )
  assert.equal(P.numeral(29, 'Letter'), 'AC')
  assert.equal(P.numeral(29, 'letter'), 'ac')
  assert.equal(P.numeral(944, 'Roman'), 'CMXLIV')
  assert.equal(P.numeral(44, 'roman'), 'xliv')
})
test('Automatic titles, levels, running headings, scoped lists and case-insensitive index entries follow visible artwork', async () => {
  const doc = edit(
    d,
    gotoPage('methods'),
    text('sub', 'Cells < strong >', 60, 145),
    text('main', 'A & B'),
    mark('sub', 'title', { level: 2 }),
    mark('main'),
    text('entry1', 'zinc'),
    mark('entry1', 'term'),
    text('entry2', 'ATP'),
    mark('entry2', 'term'),
    cmd('running', { values: { position: 'header', pattern: '{{@heading}}' } }),
    gotoPage('board-1'),
    list('headings', 'titles'),
    list('mainOnly', 'titles', {}, { level: 1 }),
    list('index', 'index'),
    list('local', 'titles', {}, { sectionOnly: true }),
    list('sections', 'sections', {}, { self: true }),
    cmd('reference', { id: 'ref2', format: 'titlePage', values: { kind: 'board', target: 'methods' } }),
  )
  assert.equal(layer(doc, 'ref2').text, 'Methods · p. S1')
  assert.equal(B.page(doc, 'methods').things.find((o) => o.running === 'header').text, 'A & B')
  assert.deepEqual(
    layer(doc, 'headings').listRows.map((r) => [r.title, r.level]),
    [
      ['A & B', 1],
      ['Cells < strong >', 2],
    ],
  )
  assert.equal(layer(doc, 'mainOnly').listTotal, 1)
  assert.equal(layer(doc, 'local').listTotal, 0)
  assert.deepEqual(
    layer(doc, 'index').listRows.map((r) => r.title),
    ['ATP', 'zinc'],
  )
  assert.deepEqual(
    layer(doc, 'sections').listRows.map((r) => r.title),
    ['Front', 'Supplement'],
  )
  const svg = await E.graphics().svg(doc)
  assert.match(svg, /A &amp; B/)
  assert.doesNotMatch(svg, /<strong>/)
  const revised = edit(
    doc,
    board('rename', 'methods', { name: 'Analysis' }),
    cmd(
      'reference',
      { replace: true, prefix: 'See', format: 'title', values: { kind: 'layer', target: 'main' } },
      ['ref1'],
    ),
  )
  assert.equal(layer(revised, 'ref2').text, 'Analysis · p. S1')
  assert.equal(layer(revised, 'ref1').text, 'See A & B')
})
test('Hidden or deleted targets do not leave silently stale labels and preflight flags missing destinations', () => {
  const hidden = structuredClone(d)
  layer(hidden, 'plot').hidden = true
  const checked = E.validate(hidden)
  assert.match(layer(checked, 'ref1').linkIssue, /missing/)
  assert.equal(layer(checked, 'ref1').text, '—')
  assert.equal(layer(checked, 'toc').listTotal, 0)
  assert.ok(issues(checked).includes('emptyList'))
  assert.ok(issues(checked).includes('link'))
  assert.ok(issues(checked).includes('field'))
  const removed = edit(d, board('delete', 'methods'))
  assert.ok(issues(removed).includes('link'))
  const cleared = edit(removed, cmd('link', { clear: true }, ['ref1']))
  assert.equal(layer(cleared, 'ref1').hyperlink, undefined)
  assert.equal(layer(cleared, 'ref1').linkIssue, undefined)
  assert.ok(issues(cleared).includes('field'))
  assert.equal(layer(d, 'ref1').linkIssue, undefined)
})
test('Copied artboards and layer sets keep self-contained references to their own artwork and inherit the section', () => {
  const base = edit(
    d,
    gotoPage('methods'),
    linked('label', 'plot'),
    cmd('reference', { id: 'page', format: 'page', values: { kind: 'board', target: 'methods' } }),
  )
  const next = edit(base, board('duplicate', 'methods', { id: 'other' }))
  const copy = next.things.find((o) => o.heading?.role === 'figure'),
    ref = next.things.find((o) => o.hyperlink?.kind === 'layer')
  assert.notEqual(copy.id, 'plot')
  assert.equal(ref.hyperlink.target, copy.id)
  assert.equal(ref.text, 'Figure 2 · p. S2')
  assert.equal(next.section, undefined)
  assert.equal(next.things.find((o) => o.hyperlink?.kind === 'board').text, 'S2')
  const duplicated = edit(base, { op: 'duplicate', ids: ['plot', 'label'], options: { dx: 0, dy: 200 } })
  assert.equal(duplicated.things.at(-1).hyperlink.target, duplicated.things.at(-2).id)
  assert.equal(duplicated.things.at(-1).text, 'Figure 2 · p. S1')
})
test('Bounded contents frames support columns, continuation and rotated clickable rows', () => {
  const first = edit(
    v,
    ...Array.from({ length: 6 }, (_, i) => [
      text('h' + i, 'Item ' + i, 15, 20 + 40 * i),
      mark('h' + i),
    ]).flat(),
    board('new', 'board-1', { id: 'toc1' }),
    list('l1', 'titles', { x: 40, y: 30, w: 610, h: 95 }, { size: 20, columns: 2, title: '' }),
  )
  const a = layer(first, 'l1')
  assert.equal(a.listTotal, 6)
  assert.equal(P.layout(a).capacity, 4)
  assert.equal(P.layout(a).rows[2].x, 321)
  assert.ok(issues(first).includes('contentsOverflow'))
  const next = edit(first, board('new', 'toc1', { id: 'toc2' }), list('l2', 'titles', {}, { offset: 4 }))
  assert.ok(layer(next, 'l1').listContinues)
  assert.equal(layer(next, 'l2').listRows[0].title, 'Item 4')
  assert.ok(!issues(B.page(next, 'toc1')).includes('contentsOverflow'))
  layer(next, 'l1').rot = 90
  const nav = P.navigation(
    B.records(next),
    B.records(next).map((p) => p.id),
  )
  assert.equal(nav.total, 6)
  assert.equal(nav.sheets[1].links[1].dest.layer, 'h1')
  assert.ok(nav.sheets[1].links[1].bounds.h > nav.sheets[1].links[1].bounds.w)
  const tight = edit(
    next,
    cmd('contents', { w: 111, values: { title: 'A long caption that will not fit' } }, ['l2']),
  )
  assert.ok(issues(tight).includes('shortTitles'))
})
test('Plain exports omit addresses. Interactive PDF and PowerPoint target the chosen page order and skip missing pages', async () => {
  const press = E.press()
  const plain = await press.publish(d, { format: 'pdf' })
  assert.doesNotMatch(Buffer.from(plain.data).toString('latin1'), /\/Subtype \/Link|doi\.org/)
  const scoped = await press.publish(d, { format: 'pdf', interactive: true, board: 'board-1' })
  assert.equal(scoped.report.skippedLinks, 2)
  assert.equal(scoped.report.links, 0)
  assert.doesNotMatch(Buffer.from(scoped.data).toString('latin1'), /doi\.org|\/GoTo/)
  for (const flatten of [true, false]) {
    const opts = { interactive: true, flatten, boards: ['methods', 'board-1'], ratio: 0.5 }
    const pdf = await press.publish(d, { format: 'pdf', ...opts })
    assert.equal(pdf.report.links, 3)
    assert.equal(pdf.report.bookmarks, 1)
    const raw = Buffer.from(pdf.data).toString('latin1')
    assert.equal(raw.match(/\/Subtype \/Link/g)?.length, 3)
    assert.match(raw, /\/PageLabels/)
    assert.match(raw, /\/URI \(https:\/\/doi\.org\/10\.1000\/test\)/)
    const deck = await press.publish(d, { format: 'pptx', ...opts })
    const bundle = unzipSync(deck.data)
    const s = (k) => strFromU8(bundle['ppt/slides/' + k])
    for (const n of Object.keys(bundle))
      if (/\.(xml|rels)$/.test(n))
        assert.doesNotThrow(() => new DOMParser().parseFromString(strFromU8(bundle[n]), 'application/xml'))
    assert.match(s('_rels/slide1.xml.rels'), /doi\.org.+TargetMode="External"/)
    assert.equal(s('slide2.xml').match(/ppaction:\/\/hlinksldjump/g)?.length, 2)
    assert.match(s('_rels/slide2.xml.rels'), /Target="slide1\.xml"/)
  }
  await assert.rejects(press.publish(d, { format: 'zip', interactive: true }), /interactive/)
  await assert.rejects(press.publish(d, { format: 'pdf', interactive: true, slices: 'also' }), /whole PDF/)
})
test('Link targets reject executable, local, ambiguous and malformed destinations', () => {
  for (const target of [
    'javascript:alert(0)',
    'data:text/plain,x',
    'file:///x',
    'http://name:password@foo.test',
    'https:\\test',
    'https://',
    'https://a.org/?q=two words',
    '//example.org',
  ])
    assert.throws(() => P.link({ kind: 'web', target }))
  for (const v of [
    null,
    { kind: 'board', target: '__proto__' },
    { kind: 'email', target: 'a@b.c?subject=test' },
    { kind: 'doi', target: 'other' },
    { kind: ['web'], target: 'x' },
  ])
    assert.throws(() => P.link(v))
  assert.equal(P.url({ kind: 'email', target: 'a@example.org' }), 'mailto:a@example.org')
  assert.equal(P.url({ kind: 'doi', target: 'https://doi.org/10.1000/a' }), 'https://doi.org/10.1000/a')
  assert.throws(() => edit(d, cmd('section', { values: { start: -5 } })))
  assert.throws(() => edit(d, cmd('link', { values: { kind: 'layer', target: 'lost' } }, ['ref1'])))
  assert.throws(() => edit(d, cmd('link', { values: { kind: 'layer', target: 'ref1' } }, ['ref1'])))
  assert.throws(() => edit(d, list('toc2', 'other')))
  assert.throws(() => edit(d, cmd('mark', { values: { order: 'high' } }, ['ref1'])))
  assert.throws(() => edit(d, cmd('running', { values: { margin: 1250 } })))
})
test('MCP can discover, change, inspect and export a linked publication', async () => {
  const { execute: call } = service(E, memory(), 'http://localhost:4173')
  const guide = await call('editor_guide', { command: 'publication' })
  assert.deepEqual(guide.actions, P.actions)
  const src = await call('import_figure', { project: v })
  const { id } = await call('edit_figure', { id: src.id, commands })
  const info = await call('inspect_figure', { id, publication: true })
  assert.equal(info.publication.links.length, 2)
  assert.equal(info.publication.lists[0].shown, 1)
  assert.equal(info.publication.pages[1].folio, 'S1')
  const out = await call('export_figure', { id, format: 'pdf', interactive: true })
  assert.equal(out.links, 3)
  assert.equal(out.bookmarks, 1)
  await assert.rejects(call('export_figure', { id, format: 'png', interactive: true }), /interactive/)
})
