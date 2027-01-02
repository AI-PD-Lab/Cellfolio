import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { deflateSync } from 'node:zlib'
import { engine as E } from '../scripts/common.mjs'
import { scienceService } from '../scripts/science.mjs'
import { service } from '../server/api.mjs'
import picker from '../desktop/stack-files.cjs'
import { imageStore, archive, openable, point } from './zarr-fixture.mjs'

const S = E.author.StackReader
const json = (v) => Buffer.from(JSON.stringify(v))
const jsonOf = (v) => JSON.parse(new TextDecoder().decode(v))
const asFolder = (data, log = []) =>
  S.directory(
    Object.entries(data).map(([key, bytes]) => ({
      relative: 'Light.ome.zarr/' + key,
      size: bytes.length,
      read: (i, n) => {
        log.push([key, i, n])
        return bytes.subarray(i, i + n)
      },
    })),
  )
const bytes = (src) => Buffer.from(src.bytes, 'base64')
const open = (data) => E.openStack(asFolder(data))
const values = (src) => {
  const data = bytes(src)
  return Array.from({ length: data.length / 2 }, (_, i) => data.readUInt16LE(i * 2))
}
test('Folder, stored ZIP and deflated ZIP produce identical five-dimensional crops and exact level spacing', async () => {
  const entries = imageStore()
  let reference
  for (const file of [asFolder(entries), openable(archive(entries)), openable(archive(entries, 6))]) {
    const full = await E.openStack(file)
    assert.equal(full.format, 'OME-Zarr')
    assert.equal(full.seriesCount, 1)
    const level = S.atLevel(full, 1)
    assert.deepEqual(level.calibration, {
      pixel_width: 0.3,
      pixel_height: 0.4,
      pixel_depth: 3,
      unit: 'µm',
      frame_interval: 0.5,
      time_unit: 's',
    })
    assert.deepEqual(S.remap(full, { x: [2, 16], y: [7, 15], c: 1, t: [0, 2, 2], z: [1, 2] }, level), {
      x: [1, 8, 1],
      y: [3, 7, 1],
      c: [1, 1, 1],
      t: [0, 2, 2],
      z: [0, 1, 1],
    })
    const src = await S.read(full, { x: [7, 29, 4], y: [6, 19, 3], c: [0, 1], t: [0, 2, 2], z: [1, 3, 2] })
    assert.deepEqual(src.raw.window.store, {
      version: 3,
      axes: 'tczyx',
      chunks: [2, 1, 2, 8, 12],
      read: 72,
      filled: 0,
      display: [{ color: '11CC77' }, { color: 'CC1144' }],
      origin: { t: -10, x: 0, y: 0, z: 2 },
    })
    assert.deepEqual(src.raw.window.names, ['Interior', 'Contour'])
    assert.deepEqual(src.raw.window.codecs, ['Gzip'])
    const expected = []
    for (const t of [0, 2])
      for (const z of [1, 3])
        for (const c of [0, 1])
          for (let y = 6; y <= 19; y += 3)
            for (let x = 7; x <= 29; x += 4) expected.push(point(t, c, z, y, x))
    assert.deepEqual(values(src), expected)
    if (reference) assert.equal(src.bytes, reference)
    reference = src.bytes
    const pixel = await S.read(level, { t: 2, z: 1, c: 0, y: 3, x: 7 })
    assert.deepEqual(values(pixel), [point(2, 0, 1, 3, 7, 1)])
    assert.deepEqual(pixel.raw.window.fullSize, { x: 30, y: 22, z: 4 })
  }
})
test('Indexing a sparse image reads metadata only. One pixel opens one chunk and an absent chunk uses its explicit fill.', async () => {
  const log = []
  const store = imageStore({ omit: '0/c/0/0/0/0/0' })
  const raw = await E.openStack(asFolder(store, log))
  assert.ok(log.every(([name]) => name.endsWith('.json')))
  log.length = 0
  const pixel = await S.read(raw, { x: 27, y: 20, z: 3, t: 1, c: 0 })
  assert.deepEqual(
    log.map((r) => r[0]),
    ['0/c/0/0/1/2/2'],
  )
  assert.deepEqual(values(pixel), [point(1, 0, 3, 20, 27)])
  const empty = await S.read(raw, { x: [1, 5], y: 1, z: 0, t: 0, c: 0 })
  assert.deepEqual(values(empty), [22, 22, 22, 22, 22])
  assert.equal(empty.raw.window.store.filled, 1)
  assert.equal(empty.raw.window.store.read, 0)
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(S.read(raw, { x: 4, y: 3 }, { signal: controller.signal }), /cancelled/)
})
const simple = (patch = {}) => ({
  zarr_format: 2,
  dtype: '>u2',
  shape: [6, 4],
  chunks: [6, 4],
  order: 'F',
  filters: null,
  fill_value: 0,
  compressor: null,
  ...patch,
})
test('Very large, sparse and column-major plain arrays use the declared axes, endian and separators', async () => {
  const input = Buffer.alloc(48)
  for (let x = 0; x < 6; x++) for (let y = 0; y < 4; y++) input.writeUInt16BE(100 * y + x, 2 * (x + 6 * y))
  const z = simple({
    shape: [960000, 560000],
    dimension_separator: '/',
    compressor: { id: 'zlib', level: 2 },
  })
  const f = {
    '.zmetadata': json({
      zarr_consolidated_format: 1,
      metadata: { '.zarray': z, '.zattrs': { _ARRAY_DIMENSIONS: ['x', 'y'] } },
    }),
    '159999/139999': deflateSync(input),
  }
  const stack = await open(f)
  assert.equal(stack.format, 'Zarr')
  assert.equal(S.plan(stack).fits, false)
  const picked = await S.read(stack, { x: [959994, 959999, 2], y: [559996, 559999, 2] })
  assert.equal(picked.raw.endian, 'big')
  const a = bytes(picked)
  assert.deepEqual(
    Array.from({ length: 6 }, (_, i) => a.readUInt16BE(i * 2)),
    [0, 2, 4, 200, 202, 204],
  )
  await assert.rejects(S.read(stack), /MiB|megapixels/)
  assert.equal(bytes(await S.read(stack, { x: 2, y: 3 })).readUInt16BE(), 0)
  const sparse = await open({ '.zarray': json(simple({ fill_value: null })) })
  await assert.rejects(S.read(sparse), /fill value/)
})
test('Multiple fields are indexed once and sorted by store key, never by display name', async () => {
  const entries = {}
  for (const id of ['field10', 'field2'])
    for (const [k, v] of Object.entries(imageStore())) entries[id + '/' + k] = v
  const source = asFolder(entries)
  const full = await E.openStack(source, { series: 1 })
  assert.equal(full.seriesCount, 2)
  assert.equal(full.series, 1)
  assert.ok(full.seriesNames.every((s) => s === 'Light sheet'))
  await assert.rejects(E.openStack(source, { series: 2 }), /available Zarr series/)
})
function crc32c(data) {
  let n = 0xffffffff
  for (const byte of data) {
    n = n ^ byte
    for (let j = 0; j < 8; j++) n = (n >>> 1) ^ (n & 1 ? 0x82f63b78 : 0)
  }
  const checksum = Buffer.alloc(4)
  checksum.writeUInt32LE((n ^ 0xffffffff) >>> 0)
  return Buffer.concat([data, checksum])
}
function sharded(start = false) {
  const index = Buffer.alloc(16 * 4, 255),
    content = []
  const bytes = { name: 'bytes', configuration: { endian: 'little' } },
    crc = { name: 'crc32c' }
  let offset = start ? 68 : 0
  for (const i of [0, 2, 3]) {
    const buf = crc32c(Buffer.from([4 * i, 4 * i + 1, 4 * i + 2, 4 * i + 3]))
    index.writeBigUInt64LE(BigInt(offset), i * 16)
    index.writeBigUInt64LE(BigInt(buf.length), i * 16 + 8)
    content.push(buf)
    offset += buf.length
  }
  const meta = {
    zarr_format: 3,
    node_type: 'array',
    data_type: 'uint8',
    shape: [4, 4],
    fill_value: 127,
    dimension_names: ['y', 'x'],
    chunk_grid: { name: 'regular', configuration: { chunk_shape: [4, 4] } },
    chunk_key_encoding: { name: 'default' },
    codecs: [
      {
        name: 'sharding_indexed',
        configuration: {
          chunk_shape: [2, 2],
          index_codecs: [bytes, crc],
          codecs: [bytes, crc],
          index_location: start ? 'start' : 'end',
        },
      },
    ],
  }
  return {
    'zarr.json': json(meta),
    'c/0/0': Buffer.concat(start ? [crc32c(index), ...content] : [...content, crc32c(index)]),
  }
}
test('Start and end shard indexes use range reads and verify checksums on both indexes and selected chunks', async () => {
  for (const start of [false, true]) {
    const seen = [],
      input = sharded(start)
    const stack = await E.openStack(asFolder(input, seen))
    seen.length = 0
    const src = await S.read(stack, { y: [2, 3], x: [2, 3] })
    assert.deepEqual([...bytes(src)], [12, 13, 14, 15])
    assert.deepEqual(
      seen.map((r) => r[2]),
      [68, 8],
    )
    const all = await S.read(stack)
    assert.deepEqual([...bytes(all)], [0, 1, 127, 127, 2, 3, 127, 127, 8, 9, 12, 13, 10, 11, 14, 15])
    assert.equal(all.raw.window.store.filled, 1)
    for (const position of [0, input['c/0/0'].length - 1]) {
      const broken = sharded(start)
      broken['c/0/0'][position] ^= 1
      await assert.rejects(S.read(await open(broken)), /checksum/)
    }
  }
})

test('Reject damaged chunks, unsafe archive names, unexpected filters and conflicting axes before accepting image data', async () => {
  for (const patch of [
    { shape: [2, 3, 4], chunks: [2, 3, 4] },
    { chunks: [1, 0] },
    { compressor: { id: 'custom' } },
    { filters: [{ id: 'pickle' }] },
    { chunks: [200000, 4000] },
    { dtype: '|O' },
    { dimension_separator: '../' },
  ])
    await assert.rejects(open({ '.zarray': json(simple(patch)) }))
  const a = imageStore()
  const info = jsonOf(a['1/zarr.json'])
  info.dimension_names.reverse()
  await assert.rejects(open({ ...a, '1/zarr.json': json(info) }), /disagree/)
  const root = jsonOf(a['zarr.json'])
  root.attributes.ome.multiscales[0].datasets[0].path = '../other'
  await assert.rejects(open({ ...a, 'zarr.json': json(root) }), /inside the store/)
  const z = archive({ ...a, '../escape/.zarray': json(simple()) })
  await assert.rejects(E.openStack(openable(z)), /Unsafe/)
  const bad = archive(a)
  const j = bad.indexOf(a['0/c/0/0/0/0/0'])
  assert.ok(j >= 0)
  bad[j] ^= 1
  await assert.rejects(S.read(await E.openStack(openable(bad))), /checksum/)
  const short = await open({ '.zarray': json(simple()), '0.0': Buffer.alloc(10) })
  await assert.rejects(S.read(short), /length/)
})
test('Archive and temporary desktop folder tickets both embed the selected pixels, with no paths or external dependencies', async (t) => {
  const sc = scienceService()
  if (!sc) return t.skip('Requires the local image worker')
  t.after(() => sc.close())
  const root = await mkdtemp(path.join(os.tmpdir(), 'cellfolio-store-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const folder = path.join(root, 'Example.ome.zarr')
  const entries = imageStore()
  for (const [key, data] of Object.entries(entries)) {
    const target = path.join(folder, key)
    await mkdir(path.dirname(target), { recursive: true })
    await writeFile(target, data)
  }
  let picked = 0,
    time = 0
  sc.stackFiles = picker.stackFiles(
    async (wantFolder) => {
      assert.equal(wantFolder, true)
      picked++
      return folder
    },
    { now: () => time, directory: S.directory },
  )
  const records = new Map(),
    run = service(
      E,
      {
        write(r) {
          records.set(r.id, structuredClone(r))
        },
        read(k) {
          return structuredClone(records.get(k))
        },
      },
      'cellfolio://studio',
      sc,
    ).execute
  const open = (a) => run('stack_window', a)
  await assert.rejects(open({ chooseFolder: true, ranges: { x: 1 } }), /inspect/)
  await assert.rejects(open({ chooseFolder: true, chooseFile: true }), /Choose/)
  await assert.rejects(open({ chooseFolder: true, path: folder }), /Unexpected/)
  assert.equal(picked, 0)
  const metadata = await open({ chooseFolder: true })
  const { ticket } = metadata
  assert.equal(picked, 1)
  assert.equal(metadata.stack.format, 'OME-Zarr')
  assert.equal(metadata.stack.levels[1].z, 2)
  assert.equal(metadata.dryRun, true)
  assert.ok(!JSON.stringify(metadata).includes(root))
  assert.ok(ticket)
  const selection = { level: 1, ranges: { t: [0, 2, 2], z: 1, c: 1, y: [3, 8, 2], x: [6, 14, 2] } }
  const check = await open({ ticket, ...selection })
  assert.ok(check.preview.startsWith('data:image/png;base64,'))
  assert.deepEqual(check.selected.names, ['Contour'])
  assert.equal(check.selected.calibration.frame_interval, 1)
  assert.equal(records.size, 0)
  const result = await open({ ticket, ...selection, dryRun: false })
  assert.deepEqual(result.image.shape, { x: 5, y: 3, c: 1, z: 1, t: 2 })
  assert.equal(picked, 1)
  const doc = records.get(result.id).doc,
    source = doc.things[0].imageLab.sources[0]
  const expected = []
  for (const t of [0, 2])
    for (const y of [3, 5, 7]) for (const x of [6, 8, 10, 12, 14]) expected.push(point(t, 1, 1, y, x, 1))
  assert.deepEqual(values(source), expected)
  assert.equal(source.raw.window.calibration.pixel_width, 0.6)
  assert.equal(source.raw.window.calibration.pixel_depth, 3)
  assert.ok(!JSON.stringify(doc).includes(root) && !JSON.stringify(doc).includes(ticket))
  const zipped = await open({
    ...selection,
    file: { name: 'Example.ome.zarr.zip', bytes: archive(entries).toString('base64') },
    dryRun: false,
  })
  const other = records.get(zipped.id).doc.things[0].imageLab.sources[0]
  assert.deepEqual(other.raw, source.raw)
  assert.equal(other.bytes, source.bytes)
  const pack = await run('export_figure', { id: result.id, format: 'package', includeSources: true })
  assert.deepEqual(E.validate(E.author.ProjectPackage.read(Buffer.from(pack.resource.blob, 'base64'))), doc)
  assert.equal((await run('process_image', { sources: [source] })).sources[0].window.store.version, 3)
  for (const mod of [
    { version: 1 },
    { chunks: [0, 2] },
    { filled: 600 },
    { axes: 'tzzxx' },
    { origin: { t: 'invalid' } },
  ]) {
    const edited = structuredClone(source)
    Object.assign(edited.raw.window.store, mod)
    await assert.rejects(run('process_image', { sources: [edited] }))
  }
  assert.deepEqual(await open({ ticket, forget: true }), { forgotten: true })
  await assert.rejects(open({ ticket }), /expired/)
  const expiring = await open({ chooseFolder: true })
  time = 600001
  await assert.rejects(open({ ticket: expiring.ticket }), /expired/)
  const final = await open({ chooseFolder: true })
  await writeFile(path.join(folder, '0', 'zarr.json'), json({}))
  await assert.rejects(open({ ticket: final.ticket }), /changed/)
  await assert.rejects(open({ ticket: final.ticket }), /expired/)
  if (process.platform !== 'win32') {
    await symlink(path.join(folder, '1', 'zarr.json'), path.join(folder, 'linked'))
    await assert.rejects(open({ chooseFolder: true }), /without links/)
  }
})

test('Export processed measurements through MCP with channel levels, time calibration and a readable pyramid', async (t) => {
  const sc = scienceService()
  if (!sc) return t.skip('Requires the local image worker')
  t.after(() => sc.close())
  const records = new Map(),
    api = service(
      E,
      {
        write(r) {
          records.set(r.id, structuredClone(r))
        },
        read(k) {
          return structuredClone(records.get(k))
        },
      },
      'cellfolio://studio',
      sc,
    ),
    run = api.execute
  const file = { bytes: archive().toString('base64'), name: 'Grid.ome.zarr.zip' }
  const ranges = { t: [0, 2, 2], z: [1, 3], c: [0, 1], y: [2, 18], x: [3, 17] }
  const { id, object } = await run('stack_window', { file, ranges, dryRun: false })
  const src = records.get(id).doc.things[0].imageLab.sources[0]
  for (const kind of ['zarr', 'zarr2', 'zarr_pyramid']) {
    const b = await run('read_image', { id, object, export: kind })
    assert.equal(b.file.ext, 'ome.zarr.zip')
    const z = Buffer.from(b.file.bytes, 'base64')
    const stack = await E.openStack(openable(z))
    assert.equal(stack.store.version, kind === 'zarr2' ? 2 : 3)
    assert.deepEqual(stack.names, ['Interior', 'Contour'])
    assert.deepEqual(
      stack.channelStyles.map((v) => v.color),
      ['11CC77', 'CC1144'],
    )
    const result = await S.read(stack)
    assert.equal(result.bytes, src.bytes)
    assert.equal(result.raw.window.calibration.frame_interval, 1)
    assert.equal(result.raw.window.calibration.pixel_depth, 1.5)
    assert.deepEqual(stack.shape, { z: 3, c: 2, t: 2, x: 15, y: 17 })
    if (kind === 'zarr_pyramid') {
      const smaller = S.atLevel(stack, 1)
      assert.deepEqual(smaller.shape, { z: 3, c: 2, t: 2, x: 8, y: 9 })
      const tile = values(await S.read(smaller, { z: 1, t: 1, c: 1 }))
      // The first mean is 38,728.5. Ties round to the nearest even integer.
      assert.equal(tile[0], 38728)
      assert.equal(tile.at(-1), point(2, 1, 2, 18, 17))
    } else assert.equal(stack.levels, undefined)
    const check = await run('process_image', { sources: [result] })
    const display = check.images?.[0]?.display ?? check.image?.display
    assert.equal(display.channels[0].palette.colors.at(-1), '#11cc77')
  }
})
