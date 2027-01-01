import test from 'node:test'
import assert from 'node:assert/strict'
import { deflateSync } from 'node:zlib'
import { engine as E, ScienceData } from '../scripts/common.mjs'
import { scienceService } from '../scripts/science.mjs'
const S = E.author.StackReader
const file = (data, name = 'stack.tif') => new File([data], name)
const pixels = async (stack, selection) => Buffer.from((await S.read(stack, selection)).bytes, 'base64')

// Minimal independent classic TIFF writer, one strip per page.
function fixture(
  pages,
  { description = '', compression = 1, orientation = 1, width = 4, height = 3, predictor = 1 } = {},
) {
  const count = 11,
    stride = 6 + count * 12
  const label = Buffer.from(description + '\0')
  const head = Buffer.alloc(8 + pages.length * stride)
  head.write('II')
  head.writeUInt16LE(42, 2)
  head.writeUInt32LE(8, 4)
  let pos = head.length + label.length
  pages.forEach((v, i) => {
    const start = 8 + i * stride
    head.writeUInt16LE(count, start)
    const tags = [
      [256, width],
      [257, height],
      [258, 8, 3],
      [259, compression, 3],
      [262, 1, 3],
      [270, label.length <= 4 ? 0 : head.length, 2, label.length],
      [273, pos],
      [274, orientation, 3],
      [277, 1, 3],
      [279, v.length],
      [317, predictor, 3],
    ]
    tags.forEach(([key, value, type = 4, n = 1], j) => {
      const p = start + 2 + j * 12
      head.writeUInt16LE(key, p)
      head.writeUInt16LE(type, p + 2)
      head.writeUInt32LE(n, p + 4)
      head.writeUInt32LE(value, p + 8)
    })
    if (i + 1 < pages.length) head.writeUInt32LE(start + stride, start + stride - 4)
    pos += v.length
  })
  return Buffer.concat([head, label, ...pages])
}

test('BigTIFF above 4 GiB reads only the selected rectangle and index', async () => {
  const header = Buffer.alloc(240),
    offset = 2 ** 32 + 32768
  const w = 120000,
    h = 98521
  header.write('MM')
  header.writeUInt16BE(43, 2)
  header.writeUInt16BE(8, 4)
  header.writeBigUInt64BE(16n, 8)
  const fields = [
    [256, w, 4],
    [257, h, 4],
    [258, 8, 3],
    [259, 1, 3],
    [262, 1, 3],
    [273, offset, 16],
    [279, w * h, 16],
  ]
  header.writeBigUInt64BE(BigInt(fields.length), 16)
  fields.forEach(([id, n, kind], i) => {
    const j = 24 + i * 20
    header.writeUInt16BE(id, j)
    header.writeUInt16BE(kind, j + 2)
    header.writeBigUInt64BE(1n, j + 4)
    if (kind === 3) header.writeUInt16BE(n, j + 12)
    else if (kind === 4) header.writeUInt32BE(n, j + 12)
    else header.writeBigUInt64BE(BigInt(n), j + 12)
  })
  const reads = []
  const stack = await E.openStack({
    name: 'huge.tif',
    size: offset + w * h,
    async read(i, n) {
      reads.push([i, n])
      if (i < header.length) return header.subarray(i, i + n)
      assert.ok(n <= 4)
      assert.ok(i >= offset)
      return Uint8Array.from({ length: n }, (_, k) => (i - offset + k) % 251)
    },
  })
  assert.equal(stack.big, true)
  assert.equal(S.plan(stack).fits, false)
  for (const how of ['first', 'sample']) assert.ok(S.plan(stack, S.fit(stack, {}, S.max, how)).fits)
  const sel = { x: [w - 4, w - 1], y: [h - 3, h - 1, 2] }
  const out = await pixels(stack, sel)
  const values = []
  for (const j of [h - 3, h - 1]) for (let x = w - 4; x < w; x++) values.push((j * w + x) % 251)
  assert.deepEqual([...out], values)
  assert.equal(reads.filter((r) => r[0] >= offset).length, 2)
  assert.ok(reads.reduce((sum, r) => sum + r[1], 0) < 1024)
  await assert.rejects(S.read(stack), /MiB/)
})

const numbers = (n, extra = 0) => Buffer.from(Array.from({ length: n }, (_, i) => (i + extra) % 256))
function literalCodes(data) {
  const code = [256, ...data, 257]
  const bits = code.map((i) => i.toString(2).padStart(9, '0')).join('')
  return Buffer.from(
    bits
      .padEnd(Math.ceil(bits.length / 8) * 8, '0')
      .match(/.{8}/g)
      .map((s) => parseInt(s, 2)),
  )
}
test('TIFF codecs, horizontal differences, orientation and selected frames match source values', async () => {
  for (const compression of [1, 5, 8, 32946, 32773]) {
    const raw = [numbers(12), numbers(12, 101)]
    const data = raw.map((b) =>
      compression === 1
        ? b
        : compression === 5
          ? literalCodes(b)
          : compression === 32773
            ? Buffer.concat([Buffer.from([11]), b])
            : deflateSync(b),
    )
    const stack = await E.openStack(file(fixture(data, { compression, orientation: 6 })))
    assert.equal(stack.shape.x, 3)
    assert.equal(stack.shape.y, 4)
    assert.deepEqual([...(await pixels(stack, { z: 1, x: [0, 2, 2], y: [1, 3, 2] }))], [110, 102, 112, 104])
  }
  const input = Buffer.from([1, 1, 1, 1, 200, 100, 1, 2, 255, 255, 255, 255])
  const s = await E.openStack(file(fixture([deflateSync(input)], { compression: 8, predictor: 2 })))
  assert.deepEqual([...(await pixels(s, { x: [1, 3, 2] }))], [2, 4, 44, 47, 254, 252])
})

const ome =
  '<OME><Image Name="Readings"><Pixels DimensionOrder="XYCZT" SizeX="4" SizeY="3" SizeC="2" SizeZ="2" SizeT="1" PhysicalSizeX="125" PhysicalSizeXUnit="nm" PhysicalSizeY="0.5" PhysicalSizeYUnit="µm" PhysicalSizeZ="2" TimeIncrement="0.25">' +
  '<Channel Name="Channel A"/><Channel Name="Channel B"/><TiffData IFD="2" FirstZ="0" PlaneCount="2"/><TiffData IFD="0" FirstZ="1" PlaneCount="2"/></Pixels></Image></OME>'
const pages = [0, 1, 2, 3].map((i) => numbers(12, i * 30))
test('OME explicit IFD mapping, unit conversion and sample strides survive placement and reopening', async (t) => {
  const stack = await E.openStack(file(fixture(pages, { description: ome })))
  const selection = { x: [0, 3, 2], y: [0, 2, 2], c: 1 }
  const out = await S.read(stack, selection)
  assert.deepEqual([...Buffer.from(out.bytes, 'base64')], [90, 92, 98, 100, 30, 32, 38, 40])
  const source = ScienceData.imageLab({ sources: [out], recipe: { steps: [] } }).sources[0]
  assert.deepEqual(source.raw.window.names, ['Channel B'])
  assert.deepEqual(source.raw.window.calibration, {
    unit: 'nm',
    pixel_width: 250,
    pixel_height: 1000,
    pixel_depth: 2000,
    frame_interval: 0.25,
    time_unit: 's',
  })
  assert.deepEqual(source.raw.window.ranges.x, [0, 3, 2])
  const sc = scienceService()
  if (!sc) return
  t.after(() => sc.close())
  const result = await sc.run('image', { sources: [source], recipe: { steps: [] }, export: 'tiff' })
  const saved = result.sources[0]
  assert.equal(saved.display.channels[0].name, 'Channel B')
  assert.equal(saved.calibration.pixel_width, 250)
  const reopened = await E.openStack(file(Buffer.from(result.file.bytes, 'base64')))
  assert.equal(reopened.calibration.pixel_height, 1000)
  assert.deepEqual(await pixels(reopened), Buffer.from(out.bytes, 'base64'))
  const broken = structuredClone(source)
  broken.raw.window.ranges.x = [0, 1, 2]
  await assert.rejects(sc.run('image', { sources: [broken] }), /range does not match/)
})

test('Resolve multiple local series and a contiguous single-directory stack', async () => {
  const first =
    '<Image Name="Main"><Pixels DimensionOrder="XYZTC" SizeX="4" SizeY="3" SizeZ="2" SizeT="1" SizeC="1"><TiffData IFD="0" PlaneCount="2"/></Pixels></Image>'
  const second = first.replace('Main', 'Other').replace('IFD="0"', 'IFD="2"')
  const multi = file(fixture(pages, { description: '<OME>' + first + second + '</OME>' }))
  const s = await E.openStack(multi, { series: 1 })
  assert.equal(s.seriesCount, 2)
  assert.deepEqual(s.seriesNames, ['Main', 'Other'])
  assert.deepEqual(await pixels(s, { z: 1 }), pages[3])
  const v = fixture([pages[0]], {
    description: 'ImageJ=1.53\nimages=4\nchannels=2\nframes=2\nfinterval=0.1\n',
  })
  const stack = await E.openStack(file(Buffer.concat([v, ...pages.slice(1)])))
  assert.deepEqual(await pixels(stack, { c: 0, t: 1 }), pages[2])
  assert.equal(stack.calibration.frame_interval, 0.1)
  await assert.rejects(E.openStack(file(v)), /outside/)
})

test('Reject external links, incomplete or overlapping planes, oversized streams, unsafe requests and cycles', async () => {
  for (const description of [
    ome.replace('IFD="2"', 'IFD="3"'),
    ome.replace('IFD="2"', 'IFD="0"'),
    ome.replace(
      'PlaneCount="2"/>',
      'PlaneCount="2"><UUID FileName="external.tiff">urn:uuid:x</UUID></TiffData>',
    ),
    ome.replace('PlaneCount="2"', 'PlaneCount="1"'),
    '<!DOCTYPE OME SYSTEM "outside">' + ome,
  ])
    await assert.rejects(E.openStack(file(fixture(pages, { description }))))
  const cycle = fixture([pages[0]])
  cycle.writeUInt32LE(8, 8 + 2 + 11 * 12)
  await assert.rejects(E.openStack(file(cycle)), /cycle/)
  const broken = await E.openStack(file(fixture([deflateSync(numbers(30000))], { compression: 8 })))
  await assert.rejects(S.read(broken), /damaged/)
  const valid = await E.openStack(file(fixture(pages)))
  for (const args of [
    { x: -1 },
    { x: [0, 5] },
    { z: [1, 0] },
    { c: 0.2 },
    { y: [0, 2, 0] },
    { x: [null, 1] },
    { path: 'no' },
  ])
    await assert.rejects(S.read(valid, args))
  const ac = new AbortController()
  await assert.rejects(
    S.read(
      valid,
      {},
      {
        signal: ac.signal,
        onProgress: ({ current }) => {
          if (current) ac.abort()
        },
      },
    ),
    { name: 'AbortError' },
  )
  assert.deepEqual(await pixels(valid, { z: 2 }), pages[2])
})

test('Calibrated MRC strided windows preserve logical XYZ, signed values and both volume indices', async () => {
  for (const order of ['XYZ', 'XZY', 'YXZ', 'YZX', 'ZXY', 'ZYX']) {
    const dimensions = { X: 7, Y: 4, Z: 5 }
    const [w, h, d] = [...order].map((k) => dimensions[k])
    const frames = order.endsWith('Z') ? 2 : 1,
      offset = 1088
    const bytes = Buffer.alloc(offset + w * h * d * frames)
    const grid = [w, h, d * frames, 0, 0, 0, 0, 7, 4, 5]
    grid.forEach((v, i) => bytes.writeInt32BE(v, i * 4))
    ;[7, 8, 15, 90, 90, 90].forEach((v, i) => bytes.writeFloatBE(v, 40 + i * 4))
    ;[...order].forEach((k, i) => bytes.writeInt32BE('XYZ'.indexOf(k) + 1, 64 + i * 4))
    bytes.writeInt32BE(frames > 1 ? 401 : 1, 88)
    bytes.writeInt32BE(64, 92)
    bytes.write('MAP ', 208)
    bytes.writeUInt16BE(0x1111, 212)
    const values = []
    for (let t = 0; t < frames; t++)
      for (let z = 0; z < 5; z++)
        for (let y = 0; y < 4; y++)
          for (let x = 0; x < 7; x++) {
            const point = { X: x, Y: y, Z: z }
            const [a, b, c] = [...order].map((k) => point[k])
            const value = 4 * x + z * 2 + y * 15 + t * 21 - 46
            bytes.writeInt8(value, offset + ((t * d + c) * h + b) * w + a)
            if (z % 2 === 0 && x % 3 === 0 && y % 2 === 1) values.push(value)
          }
    const s = await E.openStack(file(bytes, 'series.mrc'))
    const out = await S.read(s, { x: [0, 6, 3], y: [1, 3, 2], z: [0, 4, 2] })
    assert.equal(s.map.storageOrder, order)
    assert.equal(out.raw.frames, frames)
    assert.equal(out.raw.type, 'int8')
    assert.deepEqual(out.raw.window.calibration, {
      unit: 'Å',
      pixel_width: 3,
      pixel_height: 4,
      pixel_depth: 6,
    })
    assert.deepEqual(Buffer.from(out.bytes, 'base64'), Buffer.from(values))
  }
})

test('pan across overlapping previews reuses compressed blocks only within the selected file', async () => {
  const payload = deflateSync(numbers(12, 10))
  const input = fixture([payload], { compression: 8 })
  const offset = input.length - payload.length
  let n = 0
  class Track extends File {
    slice(start, end) {
      if (start === offset) n++
      return super.slice(start, end)
    }
  }
  const stack = await E.openStack(new Track([input], 'tiles.tif'))
  const pan = async (stack, x) => S.preview(stack, { x }, { t: 0, z: 0, c: 0 })
  const a = await pan(stack, [0, 2])
  assert.equal(n, 1)
  a.bytes.fill(0)
  const b = await pan(stack, [1, 3])
  assert.equal(n, 1)
  assert.equal(b.bytes[0], 11)
  assert.equal((await pixels(stack, { x: 1 }))[0], 11)
  assert.equal(n, 2)
  const other = await E.openStack(new Track([input], 'tiles.tif'))
  await pan(other, [1, 2])
  assert.equal(n, 3)
  const ticket = await E.openStack({
    name: 'tiles.tif',
    size: input.length,
    read: (start, length) => {
      if (start === offset) n++
      return input.subarray(start, start + length)
    },
  })
  await pan(ticket, [0, 2])
  await pan(ticket, [1, 3])
  assert.equal(n, 5)
})
