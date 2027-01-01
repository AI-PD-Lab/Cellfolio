import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
import { pyramid } from './pyramid-fixture.mjs'
const S = E.author.StackReader
const open = (params, level = 0) => E.openStack(new File([pyramid(params).data], 'Field.tif'), { level })
const at = async (stack, c, x = 0, y = 0) =>
  Buffer.from((await S.read(stack, { c, x, y })).bytes, 'base64')[0]
test('classic and BigTIFF resolution indices, plane names and calibrated ranges use the stored pixels', async () => {
  for (const big of [false, true])
    for (const levels of [1, 2]) {
      const stack = await open({ big, levels, swap: true, flag: null })
      assert.equal(stack.level, 0)
      assert.equal(stack.levels.length, levels + 1)
      assert.equal(stack.big, big)
      assert.deepEqual(stack.names, ['A', 'B'])
      assert.equal(await at(stack, 0), 40)
      const reduced = S.atLevel(stack, 1)
      assert.equal(reduced.level, 1)
      assert.equal(await at(reduced, 0), 100)
      assert.equal(await at(reduced, 1), 60)
      const src = await S.read(reduced, { c: 1, x: [1, 9, 2], y: [0, 5, 3] })
      assert.deepEqual(src.raw.window.fullSize, { x: 19, y: 13 })
      assert.equal(src.raw.window.level, 1)
      assert.equal(src.raw.window.calibration.pixel_width, 1.9)
      assert.equal(src.raw.window.calibration.pixel_height, ((0.25 * 13) / 7) * 3)
      assert.deepEqual(src.raw.window.names, ['B'])
      assert.deepEqual([...Buffer.from(src.bytes, 'base64')], [61, 63, 65, 67, 69, 91, 93, 95, 60, 62])
      const full = S.atLevel(reduced, 0)
      assert.equal((await S.read(full)).raw.window.fullSize, undefined)
      assert.deepEqual(S.info(full), S.info(stack))
    }
})
test('swapped orientations remap both crop edges outward and keep exact channel indices', async () => {
  const stack = await open({ orientation: 6 })
  const view = S.atLevel(stack, 2)
  assert.deepEqual(view.shape, { x: 4, y: 5, z: 1, c: 2, t: 1 })
  assert.equal(view.calibration.pixel_width, (13 / 4) * 0.25)
  assert.equal(view.calibration.pixel_height, (19 / 5) * 0.5)
  assert.equal(await at(view, 0), 135)
  const r = S.remap(stack, { x: [4, 12, 2], y: [2, 8], c: 1 }, view)
  assert.deepEqual(r.x, [1, 3, 1])
  assert.deepEqual(r.y, [0, 2, 1])
  assert.deepEqual(r.c, [1, 1, 1])
  assert.deepEqual(S.remap(view, r, stack).x, [3, 12, 1])
  const other = await open({ orientation: 6 })
  assert.throws(() => S.remap(other, {}, view), /same stack/)
  for (const bad of [3, -1, 0.5, '1', true]) assert.throws(() => S.atLevel(stack, bad), /resolution/)
})
test('masks, unlabelled non-OME images and broken overview offsets leave the main image accessible', async () => {
  for (const args of [
    { flag: 5 },
    { flag: 0 },
    { ome: false, flag: null },
    { damage: true },
    { big: true, damage: true },
  ]) {
    const stack = await open(args)
    assert.equal(stack.levels, undefined)
    assert.equal(await at(stack, 0), 0)
    await assert.rejects(open(args, 1), /resolution/)
  }
  const plain = await open({ ome: false }, 1)
  assert.equal(plain.level, 1)
  assert.equal(await at(plain, 0), 60)
})
test('missing, reused and mismatched overviews cannot silently replace a chosen plane', async () => {
  for (const args of [{ missing: true }, { alias: true }, { unequal: true }]) {
    const s = await open(args, 1)
    await assert.rejects(S.read(s, { c: 1 }), /distinct overview|inconsistent overview/)
    assert.equal(await at(s, 0), 60)
    assert.equal(await at(S.atLevel(s, 0), 1), 40)
  }
})
test('previews use stored overviews without fetching original pixels, falling back only for display', async () => {
  const { data, offsets } = pyramid({ w: 2049, h: 1001 })
  const reads = []
  const s = await E.openStack({
    name: 'Field.tiff',
    size: data.length,
    read: (a, n) => {
      reads.push([a, a + n])
      return data.subarray(a, a + n)
    },
  })
  assert.ok(reads.every(([, end]) => end <= offsets[0][0]))
  const pos = { c: 1, t: 0, z: 0 }
  const v = await S.preview(s, {}, pos)
  assert.equal(v.source.level, 2)
  assert.equal(v.bytes[0], 160)
  assert.equal(v.plan.shape.x, 513)
  assert.ok(reads.every(([a, end]) => end <= offsets[0][0] || a >= offsets[1][2]))
  const cropped = await S.preview(s, { x: [0, 199], y: [0, 171] }, pos)
  assert.equal(cropped.source.level, 0)
  assert.equal(cropped.bytes[0], 40)
  const partial = await open({ w: 1024, h: 765, missing: true })
  const fallback = await S.preview(partial, {}, pos)
  assert.equal(fallback.source.level, 0)
  assert.equal(fallback.bytes[0], 40)
  await assert.rejects(S.preview(S.atLevel(partial, 1), {}, pos), /distinct overview/)
  await assert.rejects(S.preview(s, {}, pos, { signal: AbortSignal.abort() }), { name: 'AbortError' })
})

test('BigTIFF follows 64-bit overview directories above 4 GiB and aborts during optional inspection', async () => {
  const { data } = pyramid({ big: true, levels: 1 })
  const above = 2 ** 32
  const n = Number(data.readBigUInt64LE(16))
  const j = 24 + 20 * (n - 1)
  assert.equal(data.readUInt16LE(j), 330)
  const ptr = Number(data.readBigUInt64LE(j + 12))
  data.writeBigUInt64LE(BigInt(above + ptr), j + 12)
  let visits = 0
  const openHigh = (stop) =>
    E.openStack(
      {
        name: 'High.tif',
        size: above + data.length,
        read: (i, n) => {
          if (i >= above) {
            assert.ok(i >= above + ptr)
            visits++
            stop?.abort()
            i -= above
          }
          return data.subarray(i, i + n)
        },
      },
      { level: 1, signal: stop?.signal },
    )
  const high = await openHigh()
  assert.equal(await at(high, 0), 60)
  assert.ok(visits >= 4)
  await assert.rejects(openHigh(new AbortController()), { name: 'AbortError' })
})
