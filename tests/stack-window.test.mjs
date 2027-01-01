import test from 'node:test'
import { pyramid } from './pyramid-fixture.mjs'
import assert from 'node:assert/strict'
import { mkdtemp, open, rm, writeFile, rename, readFile } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import picker from '../desktop/stack-files.cjs'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
import { scienceService } from '../scripts/science.mjs'

const available = scienceService()
available?.close()
const science = { skip: available ? false : 'Requires a local science environment' }
const map = (x, y, z, frames) => {
  const buf = Buffer.alloc(1024)
  ;[x, y, z * frames, 6, 0, 0, 0, x, y, z].forEach((v, i) => buf.writeInt32LE(v, 4 * i))
  ;[x * 2, y * 4, z * 5, 90, 90, 90].forEach((v, i) => buf.writeFloatLE(v, 40 + i * 4))
  ;[1, 2, 3].forEach((v, i) => buf.writeInt32LE(v, 64 + i * 4))
  buf.writeInt32LE(frames > 1 ? 401 : 1, 88)
  buf.write('MAP DA', 208)
  return buf
}

async function setup(t, science = true) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'stack-window-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const filename = path.join(dir, 'volume.mrc')
  let now = Date.now(),
    picked = 0
  const files = picker.stackFiles(
    async () => {
      picked++
      return filename
    },
    { now: () => now },
  )
  if (!science)
    return {
      dir,
      filename,
      files,
      advance: () => {
        now += 610000
      },
    }
  const sc = scienceService()
  t.after(() => sc.close())
  sc.stackFiles = files
  const saved = new Map()
  const api = service(
    E,
    {
      write(r) {
        saved.set(r.id, structuredClone(r))
      },
      read(id) {
        return structuredClone(saved.get(id))
      },
    },
    'cellfolio://studio',
    sc,
  )
  return { api, run: api.execute, saved, files, dir, filename, picked: () => picked }
}

test('A desktop selection expires, is revocable and cannot follow a replacement', async (t) => {
  const { dir, filename, files, advance } = await setup(t, false)
  await writeFile(filename, map(1, 1, 1, 1))
  const key = await files.pick()
  const name = await files.withFile(key, async (file) => {
    await assert.rejects(file.read(1023, 2), /valid stack/)
    return file.name
  })
  assert.equal(name, 'volume.mrc')
  assert.ok(!key.includes(dir))
  advance()
  await assert.rejects(
    files.withFile(key, () => {}),
    /expired/,
  )
  const fresh = await files.pick()
  await rename(filename, filename + '.previous')
  await writeFile(filename, map(1, 1, 1, 1))
  await assert.rejects(
    files.withFile(fresh, () => {}),
    (e) => !e.message.includes(dir) && /changed/.test(e.message),
  )
  const last = await files.pick()
  assert.equal(files.clear(last), true)
  await assert.rejects(
    files.withFile(last, () => {}),
    /expired/,
  )
  await assert.rejects(picker.stackFiles(async () => null).pick(), /cancelled/)
})

test(
  'Picker reads a sparse volume above the upload limit, probes and saves only the range',
  science,
  async (t) => {
    const { api, run, saved, dir, filename, picked } = await setup(t)
    const handle = await open(filename, 'wx')
    // Windows volumes may allocate every byte on extension.
    const x = process.platform === 'win32' ? 512 : 4096,
      y = x,
      z = 144,
      frames = 2
    try {
      await handle.write(map(x, y, z, frames))
      await handle.truncate(1024 + x * y * z * frames * 2)
      const row = Buffer.alloc(128)
      for (let i = 0; i < 64; i++) row.writeUInt16LE(i + 35000, i * 2)
      await handle.write(row, 0, row.length, 1024 + ((z * 2 - 1) * y * x + 77 * x + 4) * 2)
    } finally {
      await handle.close()
    }
    await assert.rejects(run('stack_window', { path: filename }), /Unexpected field/)
    await assert.rejects(run('stack_window', { chooseFile: true, dryRun: false }), /ranges/)
    assert.equal(picked(), 0)
    const meta = await run('stack_window', { chooseFile: true })
    const { ticket } = meta
    assert.ok(ticket && meta.suggested && meta.dryRun)
    assert.equal(meta.selected.fits, false)
    assert.equal(meta.stack.size, 1024 + x * y * z * frames * 2)
    assert.equal(JSON.stringify(meta).includes(dir), false)
    const ranges = { x: [4, 66, 2], y: [77, 80], z: [141, 143, 2], t: [0, 1] }
    const input = { ticket, ranges, box: { id: 'subset' } }
    const preview = await run('stack_window', input)
    assert.equal(preview.dryRun, true)
    assert.equal(preview.selected.calibration.pixel_depth, 10)
    assert.equal(saved.size, 0)
    assert.ok(preview.preview.startsWith('data:image/png;base64,'))
    const placed = await run('stack_window', { ...input, dryRun: false })
    assert.equal(saved.size, 1)
    assert.deepEqual(placed.image.shape, { x: 32, y: 4, z: 2, c: 1, t: 2 })
    assert.equal(picked(), 1)
    const doc = saved.get(placed.id).doc
    assert.ok(!JSON.stringify(doc).includes(ticket) && !JSON.stringify(doc).includes(dir))
    const src = doc.things[0].imageLab.sources[0]
    assert.equal(src.raw.window.ranges.z[1], 143)
    const data = Buffer.from(src.bytes, 'base64')
    assert.equal(data.length, 32 * 4 * 2 * 2 * 2)
    assert.equal(data.readUInt16LE((3 * 32 * 4 + 31) * 2), 35062)
    assert.deepEqual(await run('stack_window', { ticket, forget: true }), { forgotten: true })
    await assert.rejects(run('stack_window', input), /expired/)
    const reopened = await run('read_image', { id: placed.id, object: placed.object, export: 'mrc_stack' })
    assert.equal(reopened.sources[0].calibration.pixel_width, 4)
    assert.deepEqual(Buffer.from(reopened.file.bytes, 'base64').subarray(1024), data)
    const rpc = await api.rpc({
      id: 1,
      method: 'tools/call',
      params: { name: 'read_image', arguments: { id: placed.id, object: placed.object, export: 'mrc' } },
    })
    assert.ok(rpc.result.content.some((v) => v.type === 'resource' && v.resource.blob))
  },
)

test(
  'Inspect uploads and saved originals, compose ranges into one revision, reject failed workflows',
  science,
  async (t) => {
    const { run, saved, picked } = await setup(t)
    const raw = Buffer.concat([map(8, 7, 9, 1), Buffer.alloc(8 * 7 * 9 * 2, 5)])
    const file = { name: 'rectangle.map', bytes: raw.toString('base64') }
    const original = await run('edit_image', { name: 'Source', sources: [file] })
    const source = { id: original.id, object: original.object }
    const a = await run('stack_window', { file }),
      b = await run('stack_window', source)
    assert.deepEqual(a.stack, b.stack)
    assert.equal(saved.size, 1)
    await assert.rejects(run('stack_window', { file: { ...file, name: '../test.map' } }), /without a path/)
    const ranges = { x: [0, 4], z: [1, 6], y: [0, 4] }
    const first = {
      tool: 'stack_window',
      as: 'detail',
      arguments: { object: source.object, ranges, box: { id: 'review' } },
    }
    const next = {
      tool: 'edit_figure',
      as: 'shift',
      arguments: {
        commands: [{ op: 'move', ids: [{ $ref: 'detail.object' }], options: { dx: 4, dy: 7 } }],
      },
    }
    await assert.rejects(
      run('run_workflow', { id: source.id, steps: [{ ...first, arguments: { chooseFile: true } }] }),
      /Inspect a stack/,
    )
    assert.equal(picked(), 0)
    await assert.rejects(
      run('run_workflow', {
        id: source.id,
        steps: [first, { ...first, as: 'wrong', arguments: { file, ranges: { t: 8 } } }],
      }),
      /Step 2/,
    )
    assert.equal(saved.size, 1)
    const placed = await run('run_workflow', { id: source.id, steps: [first, next] })
    assert.equal(placed.steps[0].refs.object, 'review')
    assert.equal(saved.size, 2)
    assert.equal(saved.get(placed.id).doc.things.length, 2)
    assert.equal(saved.get(placed.id).doc.things[1].imageLab.sources[0].raw.slices, 6)
  },
)

test(
  'stack_window exposes stored sizes and saves calibrated reduced pixels with a reusable source',
  science,
  async (t) => {
    const { run, saved } = await setup(t)
    const file = { name: 'Field.ome.tif', bytes: pyramid({ big: true }).data.toString('base64') }
    const result = await run('stack_window', { file })
    assert.equal(result.stack.level, 0)
    assert.deepEqual(
      result.stack.levels.map((l) => [l.index, l.x, l.y]),
      [
        [0, 19, 13],
        [1, 10, 7],
        [2, 5, 4],
      ],
    )
    assert.equal(saved.size, 0)
    await assert.rejects(run('stack_window', { file, level: 3 }), /resolution/)
    await assert.rejects(run('stack_window', { file, level: 2, ranges: { x: 5 } }), /range/)
    const a = await run('stack_window', { file, level: 1, ranges: { x: [1, 9, 2], c: 1 }, dryRun: false })
    const src = saved.get(a.id).doc.things[0].imageLab.sources[0]
    assert.deepEqual(a.image.shape, { x: 5, y: 7, z: 1, c: 1, t: 1 })
    assert.equal(a.selected.calibration.pixel_width, 1.9)
    assert.equal(src.raw.window.level, 1)
    assert.deepEqual(src.raw.window.fullSize, { x: 19, y: 13 })
    assert.equal(Buffer.from(src.bytes, 'base64')[0], 101)
    const b = await run('process_image', { sources: [src] })
    assert.equal(b.sources[0].window.level, 1)
    assert.equal(b.sources[0].window.fullSize.x, 19)
    for (const mod of [{ fullSize: { x: 10, y: 7 } }, { level: 0 }, { level: 33 }, { format: 'MRC' }]) {
      const broken = structuredClone(src)
      Object.assign(broken.raw.window, mod)
      await assert.rejects(run('process_image', { sources: [broken] }), /TIFF|overview|level|between/)
    }
  },
)

const field = async () => ({
  name: 'field.tif',
  bytes: (await readFile(new URL('./fixtures/tiles/field.tif', import.meta.url))).toString('base64'),
})

test('Range import requests only intersecting compressed tiles and reuses previews', async () => {
  const { name, bytes } = await field()
  const file = new File([Buffer.from(bytes, 'base64')], name)
  const S = E.author.StackReader
  const calls = []
  let missing = false
  const base = await E.openStack(file, {
    decodeTiles: async (q, signal) => {
      calls.push(q)
      if (missing) return { blocks: [] }
      return {
        blocks: q.blocks.map((b) => Buffer.alloc(q.width * b.height * q.channels, 9).toString('base64')),
      }
    },
  })
  const area = { x: [33, 42, 1], y: [0, 20, 1] },
    pos = { z: 0, c: 0, t: 0 }
  const a = await S.preview(base, area, pos)
  assert.equal(a.bytes.length, 10 * 21 * 3)
  assert.ok(a.bytes.every((n) => n === 9))
  assert.equal(calls.length, 1)
  assert.equal(calls[0].codec, 7)
  assert.equal(calls[0].blocks.length, 1)
  await S.preview(base, { ...area, x: [37, 53, 1] }, pos)
  assert.equal(calls.length, 1)
  await S.read(base, { ...area, z: 1 })
  assert.equal(calls.at(-1).codec, 34712)
  await S.read(base, { x: [31, 32], y: [30, 34], z: 0 })
  assert.equal(calls.at(-1).blocks.length, 4)
  const controller = new AbortController()
  controller.abort()
  const count = calls.length
  await assert.rejects(S.read(base, area, { signal: controller.signal }), { name: 'AbortError' })
  assert.equal(calls.length, count)
  missing = true
  await assert.rejects(S.read(base, area), /Missing decoded TIFF tiles/)
  await assert.rejects(S.read(await E.openStack(file), area), /built-in image worker/)
})

test(
  'MCP keeps mixed TIFF codec history, level-specific notes and exact samples in a package',
  science,
  async (t) => {
    const { run, saved } = await setup(t)
    const file = await field()
    const full = await run('stack_window', { file })
    assert.deepEqual(
      full.stack.levels.map((l) => l.compression),
      ['JPEG', 'WebP'],
    )
    assert.match(full.stack.notes.join(' '), /JPEG.*lossy/)
    const row = await run('stack_window', { file, ranges: { x: 4, y: 3 }, dryRun: false })
    const src = saved.get(row.id).doc.things[0].imageLab.sources[0]
    assert.deepEqual(src.raw.window.codecs, ['JPEG', 'JPEG 2000', 'Zstandard'])
    assert.deepEqual(Array.from(Buffer.from(src.bytes, 'base64').subarray(3)), [13, 13, 11, 14, 14, 12])
    const placed = await run('stack_window', {
      file,
      level: 1,
      ranges: { x: [3, 32, 3], y: [5, 28] },
      dryRun: false,
    })
    assert.match(placed.stack.notes.join(' '), /WebP.*lossy/)
    assert.doesNotMatch(placed.stack.notes.join(' '), /JPEG/)
    const pack = await run('export_figure', { id: placed.id, format: 'package', includeSources: true })
    const d = E.validate(E.author.ProjectPackage.read(Buffer.from(pack.resource.blob, 'base64')))
    assert.deepEqual(d, saved.get(placed.id).doc)
    const data = d.things[0].imageLab.sources[0]
    const codecs = ['WebP', 'Zstandard', 'LZMA']
    assert.deepEqual(data.raw.window.codecs, codecs)
    const actual = Buffer.from(data.bytes, 'base64')
    const expected = []
    for (let z = 0; z < 3; z++)
      for (let c = 0; c < 3; c++)
        for (let y = 10; y <= 56; y += 2)
          for (let x = 6; x < 66; x += 6) expected.push([3 * x, 4 * y, x + 2 * y][c] + z)
    assert.deepEqual(actual, Buffer.from(expected))
    const again = await run('process_image', { sources: [data] })
    assert.deepEqual(again.sources[0].window.codecs, codecs)
    for (const invalid of [['LZMA', 'LZMA'], [], ['unknown'], null, 42]) {
      const bad = structuredClone(data)
      bad.raw.window.codecs = invalid
      await assert.rejects(run('process_image', { sources: [bad] }), /compression/)
    }
  },
)
