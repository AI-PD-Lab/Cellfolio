import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
import { scienceService } from '../scripts/science.mjs'
import { service } from '../server/api.mjs'

const { PdfDocuments, Artboards } = E.author
const first = {
  name: 'Test',
  w: 820,
  h: 604,
  things: [
    { id: 'box', kind: 'rect', x: 72, y: 60, w: 124, h: 130, color: '#4966ae' },
    {
      id: 'word',
      kind: 'text',
      x: 213,
      y: 92,
      w: 320,
      h: 48,
      text: 'Group A',
      fs: 31,
      color: '#303962',
      align: 'start',
    },
    { id: 'curve', kind: 'line', x: 100, y: 273, w: 235, h: 60, color: '#1F947F', weight: 5 },
  ],
}
const pages = E.author.edit(first, [
  { op: 'artboard', options: { action: 'setup', name: 'First', printWidth: 170 } },
  { op: 'artboard', options: { action: 'duplicate', id: 'second', name: 'Second', printWidth: 145 } },
]).doc
const out = await E.press().publish(pages, { format: 'pdf' })
const testFile = { name: 'Trial.pdf', mimeType: 'application/pdf', buffer: Buffer.from(out.data) }
const file = { name: testFile.name, bytes: testFile.buffer.toString('base64') }
const available = scienceService()
available?.close()
const enabled = { skip: available ? false : 'Requires a local science environment' }
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
const provided = (t) => {
  const science = scienceService()
  t.after(() => science.close())
  const store = memory()
  const api = service(E, store, 'http://127.0.0.1:4173', science)
  return { science, api, store }
}
test('PDF pages retain individual vector objects, readable labels and print sizes', enabled, async (t) => {
  const { science } = provided(t)
  const answer = await science.run('pdf_document', { file, mode: 'editable', pages: [2, 1] })
  const result = PdfDocuments.convert(answer, file.name)
  const { doc } = PdfDocuments.place(E, null, result.project)
  const records = Artboards.records(doc)
  assert.equal(doc.name, 'Trial')
  assert.deepEqual(
    result.pages.map((p) => p.number),
    [2, 1],
  )
  assert.equal(records.length, 2)
  assert.ok(Math.abs(records[0].printWidth - 145) < 0.01)
  assert.ok(Math.abs(records[1].printWidth - 170) < 0.01)
  const layers = doc.things
  assert.ok(layers.filter((x) => x.kind === 'path').length >= 2)
  assert.equal(layers.find((x) => x.kind === 'text').text, 'Group A')
  assert.ok(layers.every((x) => Number.isFinite(x.x) && Number.isFinite(x.y)))
  assert.ok(!JSON.stringify(doc).includes(file.bytes.slice(0, 120)))
  assert.throws(() => PdfDocuments.place(E, first, doc, { target: 'group' }), /one page/)
})
test(
  'MCP can inspect pages, preview a region, create a figure, and place or add a new revision',
  enabled,
  async (t) => {
    const { api, store, science } = provided(t)
    const inspect = await api.execute('inspect_pdf', { ...file, pages: [2] })
    assert.equal(inspect.count, 2)
    assert.deepEqual(
      inspect.pages.map((x) => x.number),
      [2],
    )
    assert.ok(!inspect.pages[0].things)
    const preview = await api.execute('import_pdf', {
      file,
      pages: [2],
      crop: { x: 0.08, y: 0.08, w: 0.7, h: 0.6 },
      preview: true,
      dryRun: true,
    })
    assert.match(preview.preview, /^data:image\/png;base64,/)
    assert.equal(preview.id, undefined)
    assert.equal(preview.count, 1)
    const converted = PdfDocuments.convert(
      await science.run('pdf_document', { file, crop: { x: 0.08, y: 0.08, w: 0.7, h: 0.6 } }),
      file.name,
    )
    const rendered = await E.graphics().png(E.validate(converted.project))
    assert.ok(rendered.bytes)
    assert.equal(preview.pages[0].counts.image, 1)
    const created = await api.execute('import_pdf', { file, mode: 'editable' })
    assert.equal(created.boards.length, 1)
    assert.equal(created.pages[0].counts.text, 1)
    const placed = await api.execute('import_pdf', {
      file,
      id: created.id,
      mode: 'editable',
      target: 'group',
      x: 30,
      y: 0,
      width: 410,
    })
    assert.equal(placed.boards.length, 1)
    assert.equal(placed.selection.length, created.count)
    const doc = (await store.read(placed.id)).doc
    const p = doc.things.find(
      (t) => placed.selection.includes(t.id) && t.color?.toLowerCase() === '#4966ae',
    )
    assert.ok(Math.abs(p.x - 66) < 0.02)
    assert.ok(Math.abs(p.y - 30) < 0.02)
    assert.ok(Math.abs(p.w - 62) < 0.02)
    const expanded = await api.execute('import_pdf', {
      file,
      id: created.id,
      mode: 'labels',
      pages: [2, 1],
    })
    assert.equal(expanded.boards.length, 3)
    assert.equal(expanded.pages[0].counts.text, 1)
    assert.equal((await store.read(created.id)).doc.things.length, created.count)
    await assert.rejects(api.execute('import_pdf', { file, target: 'add' }), /include the project id/)
    await assert.rejects(
      api.execute('import_pdf', { file, id: created.id, target: 'group', pages: [1, 2] }),
      /single page/,
    )
    await assert.rejects(api.execute('import_pdf', { file, id: created.id, width: 1 }), /group only/)
    await assert.rejects(api.execute('import_pdf', { file, pages: [3] }), /page/)
  },
)
