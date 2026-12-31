import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { engine as E } from '../scripts/common.mjs'
import { service, handle } from '../server/api.mjs'
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
const base = 'http://127.0.0.1:4173'
const name = '04-master-page.af'
const bytes = readFileSync(new URL('./fixtures/affinity/' + name, import.meta.url)).toString('base64')
const file = { name, bytes }
const rpc = (api, name, args = {}) =>
  api.rpc({ id: 1, method: 'tools/call', params: { name, arguments: args } })
test('Local MCP reads and edits native Affinity documents without a science service or external app', async () => {
  const store = memory(),
    api = service(E, store, base)
  const tools = (await api.rpc({ id: 1, method: 'tools/list' })).result.tools
  for (const name of ['inspect_af', 'import_af']) assert.ok(tools.some((t) => t.name === name))
  const info = await api.execute('inspect_af', { file })
  assert.deepEqual(await api.execute('inspect_affinity', { file }), info)
  assert.equal(info.pages.length, 3)
  assert.ok(info.previewSize.width > 0)
  assert.ok(!info.preview)
  const inspected = await rpc(api, 'inspect_affinity', { file, preview: true })
  assert.ok(inspected.result.content.some((c) => c.type === 'image'))
  const dry = await api.execute('import_af', { file, pages: [1], preview: true, dryRun: true })
  assert.ok(dry.dryRun && !dry.id && dry.preview.startsWith('data:image/png;base64,'))
  assert.equal(dry.pages.length, 1)
  const added = await api.execute('import_affinity', { file, pages: [2], name: 'Baseline' })
  assert.ok(added.id)
  const old = await store.read(added.id)
  assert.equal(old.doc.name, 'Baseline')
  const next = await api.execute('import_affinity', {
    file,
    id: added.id,
    target: 'group',
    pages: [1],
    width: 300,
  })
  assert.equal(next.parent, added.id)
  assert.equal(next.selection.length, 4)
  assert.equal((await store.read(next.id)).doc.things.length, 8)
  assert.deepEqual(await store.read(added.id), old)
  const group = await api.execute('import_affinity', { file, id: added.id, pages: [2, 1] })
  assert.equal((await store.read(group.id)).doc.artboards.length, 3)
  const flat = await api.execute('import_affinity', { file, mode: 'preview' })
  assert.equal((await store.read(flat.id)).doc.things[0].kind, 'image')
  for (const options of [
    { mode: 'preview', pages: [1] },
    { target: 'group' },
    { target: 'new', id: added.id },
    { width: -10 },
    { mode: 'other' },
    { file: { path: '/tmp/fake.af' } },
    { pages: [3, 3] },
    { target: 'group', id: added.id, pages: [1, 2] },
  ])
    await assert.rejects(api.execute('import_affinity', { file, ...options }))
})
test('Renderer endpoint accepts only local post requests with bytes and sends no file paths to the reader', async () => {
  const url = base + '/api/affinity-document'
  const post = (body, origin = base, content = 'application/json', engine = E) =>
    handle(
      new Request(url, {
        method: 'POST',
        headers: { origin, 'content-type': content },
        body: JSON.stringify(body),
      }),
      engine,
      memory(),
      base,
    )
  const r = await post({ file })
  assert.equal(r.status, 200)
  assert.equal((await r.json()).spreads.length, 3)
  assert.equal((await handle(new Request(url), E, memory(), base)).status, 405)
  assert.equal((await post({ file }, 'https://example.com')).status, 403)
  assert.equal((await post({ file }, base, 'text/plain')).status, 400)
  assert.equal((await post({ file: { ...file, path: '/etc/hosts' } })).status, 400)
  const cloud = { ...E, readAffinity: undefined }
  const tools = (await service(cloud, memory(), base).rpc({ id: 1, method: 'tools/list' })).result.tools
  assert.ok(!tools.some((v) => ['import_affinity', 'import_af'].includes(v.name)))
  assert.equal((await post({ file }, base, 'application/json', cloud)).status, 503)
})
