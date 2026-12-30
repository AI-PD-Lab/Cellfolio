import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
import { scienceService } from '../scripts/science.mjs'
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
const available = scienceService()
available?.close()
test('Only the local color service handles print profile files and separations', async () => {
  const api = service(E, memory(), 'https://example.test')
  const result = await api.rpc({ id: 1, method: 'tools/list' })
  assert.ok(!result.result.tools.some((t) => t.name === 'print_figure'))
})
test(
  'MCP returns profile-aware previews, printable files and subtractive plates from an artboard or selection',
  { skip: !available },
  async (t) => {
    const s = scienceService()
    t.after(() => s.close())
    const api = service(E, memory(), 'http://127.0.0.1:4173', s)
    const call = (a = {}) => api.execute('print_figure', a)
    const meta = await call()
    assert.ok(meta.profiles.some((v) => v.key === 'srgb'))
    await assert.rejects(call({ profile: '/Users/private/file' }), /profile/)
    await assert.rejects(call({ profileBytes: 'not-an-ICC-profile' }), /profile/)
    const { id } = await api.execute('edit_figure', {
      width: 800,
      height: 550,
      commands: [
        {
          op: 'add',
          options: { objects: [{ id: 'a', kind: 'rect', x: 10, y: 15, w: 200, h: 100, color: '#ff0000' }] },
        },
      ],
    })
    const pg = { id, profile: 'srgb', dpi: 200, widthMM: 50.8 }
    const response = await call({ ...pg, previewWidth: 640 })
    assert.equal(response.width, 640)
    assert.equal(response.output.width, 400)
    assert.match(response.preview, /^data:image\/png;base64,/)
    const out = await call({ ...pg, format: 'pdf', selection: ['a'], padding: 0 })
    const pdf = Buffer.from(out.resource.blob, 'base64').toString('latin1')
    assert.equal(out.resource.mimeType, 'application/pdf')
    assert.match(pdf, /\/MediaBox \[0 0 144\.00000000 72\.00000000\]/)
    assert.match(pdf, /\/Width 400 \/Height 200/)
    await assert.rejects(call({ ...pg, format: 'tiff', view: 'gamut' }))
    const print = meta.profiles.find((p) => p.space === 'CMYK')
    if (print) {
      const args = { ...pg, profile: print.key }
      const view = await call({ ...args, view: 'ink', inkLimit: 100, previewWidth: 400 })
      assert.ok(view.ink.peak > 100 && view.ink.over > 0)
      const result = await api.rpc({
        method: 'tools/call',
        id: 2,
        params: { name: 'print_figure', arguments: { ...args, format: 'plates' } },
      })
      const part = result.result.content.find((c) => c.type === 'resource').resource
      assert.equal(part.mimeType, 'application/zip')
      assert.match(Buffer.from(part.blob, 'base64').toString('latin1'), /4-black.tif/)
    }
  },
)
