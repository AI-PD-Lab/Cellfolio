import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
import { scienceService } from '../scripts/science.mjs'
import { service } from '../server/api.mjs'
import { packed, palette } from './packed-fixture.mjs'

const file = (opts) => new File([packed(opts)], 'Field.tif')
const S = E.author.StackReader
const open = (opts) => E.openStack(file(opts))
const pixels = async (stack, selection) => Buffer.from((await S.read(stack, selection)).bytes, 'base64')

test('Packed crops across all bit depths retain signed, unsigned, little and big endian measurements', async () => {
  for (let bits = 1; bits < 16; bits++) {
    if (bits === 8) continue
    for (const le of [true, false])
      for (const signed of [true, false]) {
        const stack = await open({ bits, le, signed, compression: le ? 1 : 8, channels: 3 })
        assert.equal(stack.sampleBits, bits)
        const actual = await pixels(stack, { x: [2, 36, 3], y: [1, 22, 4], c: [0, 2, 2] })
        const n = 1 << bits
        let i = 0
        for (const c of [0, 2])
          for (let y = 1; y < 23; y += 4)
            for (let x = 2; x < 37; x += 3) {
              const code = (13 * x + 7 * y + 3 * c) % n
              const value = signed && code >= n / 2 ? code - n : code
              const k = 'read' + (signed ? 'Int' : 'UInt') + (bits < 8 ? '8' : le ? '16LE' : '16BE')
              assert.equal(actual[k](i), value)
              i += bits < 8 ? 1 : 2
            }
        assert.equal(actual.length, i)
      }
  }
})

test('All eight display orientations, masks, reversed bit order and incomplete palettes', async () => {
  for (let orientation = 1; orientation <= 8; orientation++) {
    const s = await open({ orientation, bits: 12, compression: 8 })
    const data = await pixels(s, { x: [2, 8, 2], y: [1, 17, 3] })
    let i = 0
    for (let b = 1; b <= 17; b += 3)
      for (let a = 2; a <= 8; a += 2) {
        let x = orientation >= 5 ? b : a,
          y = orientation >= 5 ? a : b
        if ([2, 3, 7, 8].includes(orientation)) x = 36 - x
        if ([3, 4, 6, 7].includes(orientation)) y = 22 - y
        assert.equal(data.readUInt16LE(i), x * 13 + y * 7)
        i += 2
      }
  }
  const mask = await open({ bits: 1, mask: true, fill: 2 })
  assert.match(mask.notes.join(' '), /transparency mask/)
  assert.deepEqual([...(await pixels(mask, { x: [6, 11], y: 0 }))], [0, 1, 0, 1, 0, 1])
  const white = await open({ bits: 1, white: true })
  assert.equal(white.inverted, true)
  assert.deepEqual(await pixels(mask), await pixels(white))
  await assert.rejects(open({ colors: palette, bits: 4 }), /palette/)
  await assert.rejects(open({ colors: palette, bits: 2, signed: true }), /palette/)
  await assert.rejects(open({ bits: 4, predictor: 2, compression: 8 }), /predictor/)
  await assert.rejects(open({ bits: 4, fill: 2 }), /fill order/)
})

test('A tiny packed selection reads individual bytes rather than complete scanlines', async () => {
  const header = packed({ bits: 1, w: 6, h: 1 })
  const width = 2100000000
  header.writeUInt16LE(4, 12)
  header.writeUInt32LE(width, 18)
  const length = width / 8
  const tag = 10 + 12 * 10
  assert.equal(header.readUInt16LE(tag), 279)
  header.writeUInt32LE(length, tag + 8)
  const index = header.length - 1
  const reads = []
  const s = await E.openStack({
    name: 'labels.tiff',
    size: index + length,
    read: async (start, n) => {
      reads.push([start, n])
      assert.ok(n < 1024)
      if (start >= index) return new Uint8Array(n).fill(0x5a)
      return new Uint8Array(header.subarray(start, start + n))
    },
  })
  reads.length = 0
  const p = await pixels(s, { x: [width - 8, width - 1] })
  assert.deepEqual([...p], [0, 1, 0, 1, 1, 0, 1, 0])
  assert.deepEqual(
    reads.filter((r) => r[0] >= index),
    [[index + length - 1, 1]],
  )
})

test('MCP saves indices and exact original palette, restores the editable LUT and validates metadata', async (t) => {
  const sc = scienceService()
  if (!sc) return t.skip('Requires the local science runtime')
  t.after(() => sc.close())
  const rec = new Map()
  const run = service(
    E,
    {
      write(r) {
        rec.set(r.id, structuredClone(r))
      },
      read(k) {
        return structuredClone(rec.get(k))
      },
    },
    'cellfolio://studio',
    sc,
  ).execute
  const save = async (o) =>
    run('stack_window', {
      file: { name: 'Labels.tif', bytes: packed(o).toString('base64') },
      ranges: { x: [3, 17, 2] },
      dryRun: false,
    })
  const out = await save({ bits: 2, colors: palette, le: false, compression: 8 })
  assert.equal(out.stack.palette16, undefined)
  assert.equal(out.stack.paletteSize, 4)
  const src = rec.get(out.id).doc.things[0].imageLab.sources[0]
  assert.equal(
    src.raw.window.palette16,
    palette
      .flat()
      .map((n) => n.toString(16).padStart(4, '0'))
      .join(''),
  )
  assert.deepEqual([...Buffer.from(src.bytes, 'base64').subarray(0, 4)], [3, 1, 3, 1])
  const r = await run('process_image', { sources: [src] })
  const ch = r.sources[0].display.channels[0]
  assert.deepEqual([ch.min, ch.max], [0, 3])
  assert.deepEqual(ch.palette.colors, ['#fbfbfb', '#19559a', '#09b4a7', '#e96735'])
  assert.equal(ch.palette.mode, 'steps')
  const pkg = await run('export_figure', { id: out.id, format: 'package', includeSources: true })
  const d = E.validate(E.author.ProjectPackage.read(Buffer.from(pkg.resource.blob, 'base64')))
  assert.deepEqual(d, rec.get(out.id).doc)
  for (const bad of [
    { sampleBits: 9 },
    { sampleBits: 1, palette16: src.raw.window.palette16.slice(0, 24) },
    { palette16: 'ffff' },
    { inverted: true },
  ]) {
    const changed = structuredClone(src)
    Object.assign(changed.raw.window, bad)
    await assert.rejects(run('process_image', { sources: [changed] }), /precision|table/)
  }
  const mono = await save({ bits: 1, white: true })
  const again = await run('process_image', {
    sources: [rec.get(mono.id).doc.things[0].imageLab.sources[0]],
  })
  const { min, max, inverted } = again.sources[0].display.channels[0]
  assert.deepEqual([min, max, inverted], [0, 1, true])
})

test('Preview and selection use the palette on the actual plane and refuse mixed palettes', async () => {
  const page = (colors) => packed({ bits: 2, colors })
  const first = page(palette),
    second = page(palette.toReversed())
  const n = first.readUInt16LE(8),
    next = first.length
  first.writeUInt32LE(next, 10 + n * 12)
  for (let i = 0; i < n; i++) {
    const at = 10 + 12 * i
    if ([273, 320].includes(second.readUInt16LE(at)))
      second.writeUInt32LE(second.readUInt32LE(at + 8) + next - 8, at + 8)
  }
  const stack = await E.openStack(new File([first, second.subarray(8)], 'planes.tif'))
  const area = { x: [0, 14, 1], y: [0, 6, 1] }
  const p = await S.preview(stack, area, { c: 0, t: 0, z: 1 })
  const other = await S.read(stack, { ...area, z: 1 })
  assert.equal(p.palette16, other.raw.window.palette16)
  assert.equal(p.palette16.slice(0, 12), stack.palette16.slice(-12))
  await assert.rejects(S.read(stack), /different TIFF palettes/)
})
