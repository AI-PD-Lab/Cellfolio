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
