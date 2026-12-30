import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import bridge from '../desktop/exchange.cjs'
import { engine } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
import { scienceService } from '../scripts/science.mjs'
const probe = scienceService()
probe?.close()
async function setup(t, config = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'exchange-test-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  const folder = path.join(root, 'Copies')
  const opened = []
  const science = scienceService()
  t.after(() => science?.close())
  const local = bridge.exchange({
    folder,
    science,
    lumenHome: root,
    find: async (app) => app,
    launch: async (app, file) => opened.push({ app, file }),
    ...config,
  })
  const post = ({ origin = 'cellfolio://studio', method = 'POST', data = {}, header = '1' } = {}) =>
    local.handle(
      new Request('cellfolio://studio/api/exchange', {
        method,
        headers: { 'content-type': 'application/json', 'x-cellfolio-exchange': header, origin },
        body: method === 'GET' ? undefined : JSON.stringify(data),
      }),
    )
  const saved = new Map()
  const prompts = []
  const native =
    science &&
    bridge.withExchange(
      science,
      local,
      () => api,
      async (msg) => {
        prompts.push(msg)
        return true
      },
    )
  const api = service(
    engine,
    { write: async (r) => saved.set(r.id, r), read: async (id) => structuredClone(saved.get(id)) },
    'cellfolio://studio',
    native,
  )
  const call = (action, args) => api.execute('desktop_exchange', { action, ...args })
  return { root, folder, opened, post, local, api, science, prompts, call }
}
test('Only the desktop origin can request fixed destinations and session copies', async (t) => {
  const { post, local, root } = await setup(t)
  for (const opts of [
    { origin: 'https://example.test' },
    { origin: '' },
    { method: 'GET' },
    { header: 'no' },
  ])
    assert.equal((await post(opts)).status, 403)
  for (const [url, status] of [
    ['cellfolio://studio/api/exchange', 200],
    ['cellfolio://other/api/exchange', 403],
    ['https://studio/api/exchange', 403],
  ]) {
    const reply = await local.handle(
      new Request(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-cellfolio-exchange': '1' },
        body: JSON.stringify({ action: 'info' }),
      }),
    )
    assert.equal(reply.status, status)
  }
  await fs.mkdir(path.join(root, 'desktop'))
  for (const url of [
    'http://127.0.0.1:8080/a',
    'https://google.com',
    'http://[::1]:8000',
    'http://127.0.0.1:8888@evil.local',
  ]) {
    await fs.writeFile(path.join(root, 'desktop', 'desktop.lock'), JSON.stringify({ url }))
    const status = await (await post({ data: { action: 'info' } })).json()
    assert.equal(status.live, false)
    assert.equal(status.apps.length, 4)
  }
  for (const a of [
    { action: 'receive', ticket: '../../document.tif' },
    { action: 'send', app: 'constructor' },
    { action: 'send', app: 'photo', format: 'imagej' },
    { action: 'readFile' },
    { action: 'send', app: 'lumen', format: 'svg' },
  ])
    await assert.rejects(local.run(a))
})
test(
  'Fiji receives a calibrated copy and modified files return as a new image',
  { skip: !probe },
  async (t) => {
    const { opened, call, api, prompts, post } = await setup(t)
    const r = await api.execute('edit_image', { sources: [{ sample: 'stack' }], name: 'Stack' })
    const args = { id: r.id, object: r.object }
    const job = await call('send', { app: 'fiji', ...args })
    assert.equal(opened[0].app, 'fiji')
    assert.equal(job.format, 'imagej')
    assert.equal((await call('info')).copies[0].ticket, job.ticket)
    assert.ok(prompts[0].includes('Stack'))
    const entry = opened[0].file
    const tif = await fs.readFile(entry)
    assert.equal(tif.readUInt32BE(), 0x49492a00)
    const back = await call('receive', { id: r.id, ticket: job.ticket })
    assert.equal(back.exchange.unchanged, true)
    assert.equal(back.count, 2)
    assert.notEqual(back.id, r.id)
    assert.equal((await api.read(r.id)).doc.things.length, 1)
    assert.equal(
      (await api.execute('read_image', { id: back.id, object: back.object, returnPreview: false }))
        .images[0].shape.z,
      9,
    )
    const resource = await api.rpc({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'read_image', arguments: { ...args, returnPreview: false, export: 'imagej' } },
    })
    assert.equal(resource.result.content[1].resource.uri, 'cellfolio://export/processed.tif')
    const edited = await api.execute('process_image', {
      sources: [{ sample: 'spots' }],
      export: 'imagej',
      returnPreview: false,
    })
    await fs.writeFile(entry, Buffer.from(edited.file.bytes, 'base64'))
    const copy = await call('receive', { ticket: job.ticket })
    assert.equal(copy.exchange.unchanged, false)
    assert.equal(copy.count, 1)
    const photo = await post({
      data: { action: 'send', app: 'photo', label: '../../data.ijs', sources: [{ sample: 'rgb' }] },
    })
    const info = await photo.json()
    assert.equal(info.format, 'png')
    assert.ok(info.name.startsWith('data - '))
    assert.equal((await fs.readFile(opened[1].file))[0], 137)
    await fs.unlink(entry)
    await fs.symlink(opened[1].file, entry)
    await assert.rejects(call('receive', { ticket: job.ticket }))
  },
)
test('Prism worksheets open as copies and can be re-imported', { skip: !probe }, async (t) => {
  const { opened, call, api } = await setup(t)
  const table = {
    headers: ['X', 'Y'],
    rows: [
      [1, 5],
      [2, 8],
      [3, 12],
    ],
  }
  const r = await api.execute('edit_worksheet', { action: 'create', table })
  const job = await call('send', {
    id: r.id,
    app: 'prism',
    sheets: [r.sheet],
    workbook: { prismType: 'xy' },
  })
  assert.equal(opened[0].app, 'prism')
  assert.match(await fs.readFile(opened[0].file, 'utf8'), /PrismXML/)
  const back = await call('receive', { ticket: job.ticket })
  assert.equal(back.sheets.length, 1)
  assert.equal(back.sheets[0].rows, 3)
})
test(
  'Connected Lumen supports non-mutating live downloads and upload to a new image',
  { skip: !probe || !process.env.CELLFOLIO_TEST_LUMEN },
  async (t) => {
    const { call, api, opened } = await setup(t, { lumenHome: process.env.CELLFOLIO_TEST_LUMEN })
    assert.equal((await call('info')).live, true)
    const images = (await call('list')).images
    assert.equal(images.length, 1)
    assert.equal(images[0].name, 'Test stack')
    assert.equal(images[0].path, undefined)
    const r = await call('receive', { image: images[0].image })
    const data = await api.execute('read_image', { id: r.id, object: r.object, returnPreview: false })
    assert.equal(data.images[0].shape.z, 9)
    assert.equal(data.images[0].display.channels[1].lut, 'Magenta')
    const result = await call('send', { app: 'lumen', id: r.id, object: r.object })
    assert.equal(opened.length, 0)
    assert.equal(result.live, true)
    const state = await call('list')
    assert.equal(state.images.length, 2)
    assert.equal(state.images[0].name, 'Test stack')
    assert.equal(state.images[1].image, result.image)
    assert.deepEqual(state.images[1].shape, images[0].shape)
  },
)
