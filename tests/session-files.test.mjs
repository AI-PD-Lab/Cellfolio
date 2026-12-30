import assert from 'node:assert/strict'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { deflateSync } from 'node:zlib'
import { readSession } from '../scripts/session.mjs'
import { engine as E, read } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
import { pyFixture, cxFixture, asFile } from './session-fixtures.mjs'
const P = E.author.ProteinArt
const py = (opt) => asFile('scene.pse', pyFixture(opt))
const cx = (opt) => asFile('scene.cxs', cxFixture(opt))
test('PyMOL binary and list records and ChimeraX data reproduce the same view across file wrappers', async () => {
  const variants = [
    py({}),
    py({ binary: false }),
    asFile('s.PZE', pyFixture({ gzip: true })),
    asFile('demo.psw', deflateSync(pyFixture())),
    cx({}),
    cx({ lz4: true }),
    cx({ gzip: true }),
  ]
  let reference
  for (const file of variants) {
    const { data, info } = await readSession(file)
    assert.equal(info.view, true)
    assert.equal(data.count, 8)
    reference ??= data.chains
    assert.deepEqual(data.chains, reference)
    assert.equal(data.chains[0].secondary, 'HHHHEEEE')
    assert.equal(data.chains[0].color, '#17337f')
    assert.deepEqual(data.chains[0].points[5], [2, -10, 0])
    assert.ok(!JSON.stringify(info).includes('Sensitive'))
    assert.ok(!JSON.stringify(data).includes('Sensitive'))
    const original = (await readSession(file, { view: false })).data
    assert.deepEqual(original.chains[0].points[5], [10, 2, 0])
    const art = P.sketch(data)
    assert.equal(P.project(art, P.sessionStyle(data, art, true)).segments.length, 7)
  }
})
test('Named selections, active states and combined visible objects retain unique chain keys', async () => {
  const file = py({ extra: true })
  const { info, data } = await readSession(file)
  assert.equal(info.items.length, 4)
  assert.equal(info.items[3].kind, 'selection')
  assert.equal(data.count, 16)
  assert.deepEqual(
    data.chains.map((a) => a.key),
    ['A', 'A_2'],
  )
  const piece = await readSession(file, { item: 4, model: 2 })
  assert.equal(piece.data.count, 4)
  assert.equal(piece.data.chains[0].points[2][2], 3)
  assert.equal(piece.data.chains[0].secondary, 'HHHH')
  await assert.rejects(readSession(file, { item: 5 }), /drawing/)
  await assert.rejects(readSession(file, { model: 6 }), /state/)
  await assert.rejects(readSession(file, { view: 'true' }), /state/)
})
test('Unrecognized records, invalid references, inconsistent files, aborted reads and oversized inputs fail without opening other resources', async () => {
  for (const data of [
    'cunknown_bundle\nconstructor\n)R.',
    'cpymol\nSession_Storage\n)Rcunknown\nfunction\n.',
    'c_codecs\nencode\n)R.',
    '}\u0095',
    'h\0.',
    '}u.',
    'K',
    'X\xff\xff\xff\xff',
    '}.' + 'trailing',
    '('.repeat(155),
    'Punsupported\n.',
  ])
    await assert.rejects(readSession(asFile('file.pse', Buffer.from(data, 'latin1'))))
  const lz4 = cxFixture({ lz4: true })
  lz4[6] ^= 1
  const abort = new AbortController()
  abort.abort()
  await assert.rejects(readSession(py(), { signal: abort.signal }), /cancelled/)
  for (const file of [
    { name: 'file.pse', bytes: 'QUJD====' },
    { name: 'file.pse', bytes: 'http://example.test' },
    asFile('file.pse', cxFixture()),
    asFile('file.cxs', lz4),
    asFile('short.pse', pyFixture().subarray(0, 320)),
    asFile('data.cxs', Buffer.from('# ChimeraX Session version 1\n')),
    cx({ version: 55 }),
    cx({ atomType: 8 }),
    { name: 'bad', bytes: '1234' },
  ])
    await assert.rejects(readSession(file))
})
test('LZ4 linked matches, checksums and limits', () => {
  const api = runInNewContext(
    read('public/session-bytes.js') + '\n' + read('public/session-lz4.js') + '\nSessionLZ4',
    { Uint8Array, DataView, TextDecoder },
  )
  const header = [4, 34, 77, 24, 64, 64, 192]
  const end = [0, 0, 0, 0]
  const blocks = [4, 0, 0, 128, 65, 66, 67, 68, 9, 0, 0, 0, 0, 4, 0, 80, 65, 66, 67, 68, 69]
  const bytes = Buffer.from([...header, ...blocks, ...end])
  assert.equal(Buffer.from(api.decode(bytes)).toString(), 'ABCDABCDABCDE')
  assert.equal(api.checksum(Buffer.from('')), 0x02cc5d05)
  assert.equal(api.checksum(Buffer.from('abc')), 0x32d153ff)
  assert.throws(() => api.decode(Buffer.from([...header, 3, 0, 0, 0, 0, 1, 0, ...end])))
  assert.throws(() => api.decode(Buffer.from([...header, 0, 0, 128, 0, ...end])))
  assert.throws(() => api.decode(Buffer.concat([bytes, Buffer.from('x')])))
})
test('MCP can inspect sessions, dry-run, save a native drawing and edit it again offline', async (t) => {
  const net = t.mock.method(globalThis, 'fetch', () => {
    throw Error('Network forbidden')
  })
  const entries = new Map()
  const a = service(
    E,
    {
      write: async (r) => entries.set(r.id, structuredClone(r)),
      read: async (k) => structuredClone(entries.get(k)),
    },
    'http://127.0.0.1:4173',
  )
  const file = py()
  const res = await a.rpc({
    id: 1,
    method: 'tools/call',
    params: { name: 'inspect_protein', arguments: { file } },
  })
  const info = JSON.parse(res.result.content[0].text)
  assert.equal(info.positions, 8)
  assert.equal(info.items[1].name, 'Section')
  assert.equal(info.chains[0].helix, 4)
  assert.ok(!JSON.stringify(res).includes('points'))
  await assert.rejects(a.execute('import_protein', { file, code: '1UBQ' }))
  await assert.rejects(a.execute('inspect_protein', { file, object: 'item' }))
  const preview = await a.execute('import_protein', { file: cx(), dryRun: true, preview: true })
  assert.match(preview.preview, /^data:image\/png/)
  assert.equal(preview.count, 1)
  assert.equal(entries.size, 0)
  const created = await a.execute('import_protein', {
    file,
    item: 2,
    model: 2,
    keepColors: true,
    keepView: false,
    values: { style: 'ribbon' },
  })
  assert.equal(created.savedView, false)
  assert.equal(created.structureSource, 'session')
  const object = created.selection[0]
  const details = await a.execute('inspect_protein', { id: created.id, object })
  assert.equal(details.chains[0].positions, 4)
  assert.equal(details.model, 2)
  assert.equal(details.values.style, 'ribbon')
  assert.equal(details.values.chains[0].color, '#17337f')
  assert.equal(entries.size, 1)
  assert.ok(!JSON.stringify(entries.get(created.id)).includes('Sensitive'))
  const edited = await a.execute('edit_figure', {
    id: created.id,
    commands: [{ op: 'protein', ids: [object], options: { action: 'update', values: { yaw: 90 } } }],
  })
  assert.equal((await a.execute('inspect_protein', { id: edited.id, object })).values.yaw, 90)
  assert.equal(net.mock.callCount(), 0)
})
