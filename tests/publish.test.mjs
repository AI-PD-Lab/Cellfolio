import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DOMParser } from '@xmldom/xmldom'
import { unzipSync, strFromU8 } from 'fflate'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
import path from 'node:path'

const first = {
  name: 'Assay',
  w: 900,
  h: 510,
  things: [
    { id: 'card', kind: 'rect', x: 10, y: 15, w: 230, h: 190, color: '#006688' },
    { id: 'cell', kind: 'icon', key: 'tc', x: 15, y: 25, w: 184, h: 184 },
    {
      id: 'title',
      kind: 'text',
      x: 60,
      y: 260,
      w: 380,
      h: 52,
      color: '#1a2636',
      text: 'α ± β  &  x² < 3',
      bold: true,
      fs: 29,
    },
    { id: 'grad', kind: 'line', x: 290, y: 25, w: 220, h: 85, weight: 3, color: '#6644ab' },
  ],
}
const step = (action, o) => ({ op: 'artboard', options: { action, ...o } })
const doc = E.author.edit(first, [
  step('setup', { printWidth: 180, name: 'One / two' }),
  {
    op: 'slice',
    options: { action: 'add', name: '../crop <third>', id: 's', x: 20, y: 10, w: 310, h: 205 },
  },
  step('duplicate', { id: 'two', name: 'α', height: 720, printWidth: 89 }),
]).doc
const press = E.press()
const utf = strFromU8

test('PowerPoint includes editable text, connectors, native shapes, vector art, PNG fallbacks and valid internal relationships', async () => {
  const { data, report } = await press.publish(doc, { format: 'pptx' })
  assert.equal(report.pages, 2)
  assert.equal(report.editable, 6)
  const files = unzipSync(data)
  const parse = new DOMParser({
    onError: (_, message) => {
      throw Error(message)
    },
  })
  for (const [name, bytes] of Object.entries(files)) {
    if (!/\.(xml|rels|svg)$/.test(name)) continue
    const root = parse.parseFromString(utf(bytes), 'application/xml').documentElement
    if (name.endsWith('.rels')) {
      for (const el of Array.from(root.getElementsByTagName('Relationship'))) {
        const target = path.posix.normalize(
          path.posix.join(path.posix.dirname(path.posix.dirname(name)), el.getAttribute('Target')),
        )
        assert.ok(Object.hasOwn(files, target), target)
      }
    }
  }
  const slide = utf(files['ppt/slides/slide1.xml'])
  assert.match(slide, /<a:t>α ± β  &amp;  x² &lt; 3/)
  assert.match(slide, /<p:cxnSp>/)
  assert.match(slide, /<asvg:svgBlip/)
  assert.match(slide, /<a:prstGeom prst="roundRect"/)
  assert.ok(files['ppt/slides/slide2.xml'])
  assert.ok(files['ppt/media/illustration1.png'])
  assert.ok(files['ppt/media/illustration2.svg'])
  const picture = utf(files['ppt/media/illustration2.svg'])
  assert.ok(!picture.includes('data:image/svg+xml'))
  assert.ok(!picture.includes('imageLab'))
  assert.match(picture, /<radialGradient/)
})

test('PDF contains both requested trim sizes, searchable embedded font subsets and resolved vector colors', async () => {
  const { data, report } = await press.publish(doc, { format: 'pdf' })
  const raw = Buffer.from(data).toString('latin1')
  assert.ok(raw.startsWith('%PDF-'))
  assert.equal((raw.match(/\/Type \/Page\b/g) || []).length, 2)
  assert.match(raw, /\/ToUnicode/)
  assert.match(raw, /\/FontFile2/)
  assert.match(raw, /\/MediaBox \[0 0 510\.23/)
  assert.match(raw, /\/MediaBox \[0 0 252\.28/)
  assert.doesNotMatch(raw, /\/JavaScript|\/Launch/)
  assert.equal(report.rasterLayers, 0)
  const expanded = press.vectors(await E.graphics().svg(first))
  assert.match(expanded, /rgba\(/)
  assert.doesNotMatch(expanded, /(fill|stroke)="#[0-9a-f]{8}"/i)
  const { data: bitmap, report: flatten } = await press.publish(doc, {
    format: 'pdf',
    boards: ['two'],
    ratio: 1,
    flatten: true,
  })
  assert.equal(flatten.rasterPages, 1)
  assert.match(Buffer.from(bitmap).toString('latin1'), /\/Subtype \/Image/)
})

test('MCP returns bounded exports of whole artboards or named slices, with safe file names and image dimensions', async () => {
  const store = new Map()
  const { execute } = service(
    E,
    { write: async (r) => store.set(r.id, r), read: async (k) => store.get(k) },
    'https://example.test',
  )
  const { id } = await execute('import_figure', { project: doc })
  for (const format of ['pdf', 'pptx', 'zip']) {
    const { resource, pages } = await execute('export_figure', {
      id,
      format,
      boards: ['board-1'],
      slices: 'only',
      ratio: 1,
    })
    assert.equal(pages, 1)
    const data = Buffer.from(resource.blob, 'base64')
    if (format === 'pdf') {
      assert.equal(data.subarray(0, 4).toString(), '%PDF')
      continue
    }
    const files = unzipSync(data)
    if (format === 'pptx') {
      assert.ok(files['ppt/slides/slide1.xml'])
      continue
    }
    assert.ok(Object.keys(files).every((v) => !v.includes('/')))
    const entries = JSON.parse(utf(files['Contents.json'])).files
    assert.equal(entries.length, 1)
    assert.deepEqual(entries[0].png, { width: 310, height: 205 })
    assert.ok(entries[0].files.every((k) => files[k]))
    assert.ok(files['Artwork credits.txt'])
  }
  await assert.rejects(
    execute('export_figure', { id, format: 'pdf', board: 'two', boards: ['two'] }),
    /one board/,
  )
  await assert.rejects(execute('export_figure', { id, format: 'zip', boards: ['two', 'two'] }), /distinct/)
  await assert.rejects(
    execute('export_figure', { id, format: 'zip', board: 'two', slice: 'unknown' }),
    /Unknown export/,
  )
  await assert.rejects(execute('export_figure', { id, format: 'pdf', ratio: 120 }), /ratio/)
})

test('PowerPoint exposes table values, measured cells, merged runs, fill and borders as native objects', async () => {
  const doc = E.author.edit({ name: 'Models <x> & tests', w: 900, h: 530, things: [] }, [
    { op: 'table', options: { id: 't', preset: 'groups', x: 72, y: 60, w: 750 } },
    { op: 'table', ids: ['t'], options: { action: 'merge', range: 'B3:C4' } },
    {
      op: 'table',
      ids: ['t'],
      options: {
        action: 'format',
        range: 'B3:C4',
        style: { fill: '#ededff', bold: true, align: 'middle', fs: 24, prefix: 'Model #' },
      },
    },
    { op: 'table', ids: ['t'], options: { action: 'cell', range: 'E4', value: 'β < A & B' } },
    {
      op: 'table',
      ids: ['t'],
      options: {
        action: 'border',
        range: 'C5',
        edges: 'all',
        style: { width: 1.75, color: '#47766f', dash: 'dash' },
      },
    },
  ]).doc
  const { data, report } = await press.publish(doc, { format: 'pptx' })
  assert.equal(report.editable, 1)
  const files = unzipSync(data)
  const xml = utf(files['ppt/slides/slide1.xml'])
  const tree = new DOMParser().parseFromString(xml, 'application/xml')
  const cells = tree.getElementsByTagName('a:tc')
  const rows = Array.from(tree.getElementsByTagName('a:tr'))
  const cols = Array.from(tree.getElementsByTagName('a:gridCol'))
  const size = tree.getElementsByTagName('p:xfrm')[0].getElementsByTagName('a:ext')[0]
  assert.equal(
    tree.getElementsByTagName('a:graphicData')[0].getAttribute('uri'),
    'http://schemas.openxmlformats.org/drawingml/2006/table',
  )
  assert.equal(cells.length, 25)
  assert.equal(
    rows.reduce((v, r) => v + Number(r.getAttribute('h')), 0),
    Number(size.getAttribute('cy')),
  )
  assert.equal(
    cols.reduce((v, c) => v + Number(c.getAttribute('w')), 0),
    Number(size.getAttribute('cx')),
  )
  assert.equal(cells[11].textContent, 'Model #30')
  assert.equal(cells[11].getAttribute('gridSpan'), '2')
  assert.equal(cells[11].getAttribute('rowSpan'), '2')
  assert.equal(cells[12].getAttribute('rowSpan'), '2')
  assert.equal(cells[16].getAttribute('gridSpan'), '2')
  assert.equal(cells[17].getAttribute('vMerge'), '1')
  assert.equal(cells[17].getAttribute('hMerge'), '1')
  assert.equal(cells[17].textContent, '')
  assert.equal(cells[19].textContent, 'β < A & B')
  assert.match(xml, /EDEDFF/)
  assert.match(xml, /47766F/)
  assert.match(xml, /<a:prstDash val="dash"/)
  assert.doesNotMatch(xml, /<p:pic>/)
})
test('Unsupported PowerPoint table effects use a vector illustration with a PNG fallback', async () => {
  const doc = E.author.edit({ name: 'Visual tables', w: 900, h: 530, things: [] }, [
    { op: 'table', options: { preset: 'bars' } },
    { op: 'table', options: { preset: 'groups', rot: 12 } },
    { op: 'table', options: { preset: 'results', id: 'icon' } },
    { op: 'table', ids: ['icon'], options: { action: 'format', range: 'A1', style: { icon: 'tc' } } },
  ]).doc
  const { data, report } = await press.publish(doc, { format: 'pptx' })
  assert.equal(report.editable, 0)
  const files = unzipSync(data),
    xml = utf(files['ppt/slides/slide1.xml'])
  assert.equal(xml.match(/<p:pic>/g).length, 3)
  assert.equal(xml.match(/<asvg:svgBlip/g).length, 3)
  assert.ok(files['ppt/media/illustration6.svg'])
  assert.ok(files['ppt/media/illustration5.png'])
})

test('PowerPoint range selection handles disjoint and descending slide numbers in the requested order', () => {
  const { selection, label } = E.author.SlideDocuments
  const indices = selection('5, 2–4, 5, 10-7', 10)
  assert.deepEqual(indices, [5, 2, 3, 4, 10, 9, 8, 7])
  assert.deepEqual(selection(label(indices), 10), indices)
  assert.throws(() => selection('0,3', 10))
  assert.throws(() => selection('3,7–11', 10))
  assert.throws(() => selection('1-65', 100))
})
