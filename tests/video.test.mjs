// Check the sample table directly, including subsecond intervals and long
// pauses. A correct total alone can hide a constant-rate encoding error.
import test from 'node:test'
import assert from 'node:assert/strict'
import { crc32, deflateSync } from 'node:zlib'
import { encodeVideo } from '../scripts/video.mjs'
function chunk(tag, data) {
  const box = Buffer.alloc(12 + data.length)
  box.writeUInt32BE(data.length, 0)
  box.write(tag, 4, 'ascii')
  data.copy(box, 8)
  box.writeUInt32BE(crc32(box.subarray(4, -4)), box.length - 4)
  return box
}
function frame(q = 0, bpp = 4, extra = 0) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(67, 0)
  header.writeUInt32BE(39, 4)
  header[8] = 8
  header[9] = bpp === 4 ? 6 : 2
  const pixels = Buffer.alloc(39 * (67 * bpp + 1) + extra)
  for (let y = 0; y < 39; y++) {
    const offset = y * (67 * bpp + 1)
    pixels[offset] = y % 5
    for (let i = 1; i <= 67 * bpp; i++) pixels[offset + i] = i + q
  }
  const bytes = deflateSync(pixels)
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', bytes.subarray(0, 7)),
    chunk('IDAT', bytes.subarray(7)),
    chunk('IEND', Buffer.alloc(0)),
  ]).toString('base64')
}
const ms = [127, 34, 33, 33, 2449, 65000]
const job = {
  format: 'mp4',
  width: 67,
  height: 39,
  frames: ms.map((_, i) => frame(i * 14, i % 2 ? 3 : 4)),
  ms,
}
test('MP4 preserves individual timestamps and extends odd dimensions by one pixel', async () => {
  for (const videoQuality of ['compact', 'standard', 'high']) {
    const video = await encodeVideo({ ...job, videoQuality })
    assert.equal(
      video.durationMs,
      ms.reduce((a, b) => a + b),
    )
    assert.equal(video.repeat, false)
    assert.equal(video.videoQuality, videoQuality)
    assert.equal(video.file.type, 'video/mp4')
    const data = Buffer.from(video.file.bytes, 'base64')
    assert.equal(data.toString('ascii', 4, 8), 'ftyp')
    function box(type) {
      const i = data.indexOf(type, 32)
      assert.ok(i >= 36, type)
      return data.subarray(i + 4, i - 4 + data.readUInt32BE(i - 4))
    }
    const desc = box('avc1')
    assert.equal(desc.readUInt16BE(24), 68)
    assert.equal(desc.readUInt16BE(26), 40)
    const head = box('mdhd'),
      scale = head.readUInt32BE(20)
    assert.equal(head[0], 1)
    assert.equal((Number(head.readBigUInt64BE(24)) * 1000) / scale, video.durationMs)
    const times = box('stts'),
      entries = times.readUInt32BE(4),
      steps = []
    for (let i = 0; i < entries; i++) {
      const count = times.readUInt32BE(8 + i * 8),
        duration = times.readUInt32BE(12 + i * 8)
      for (let j = 0; j < count; j++) steps.push((duration * 1000) / scale)
    }
    assert.deepEqual(steps, ms)
    assert.equal(box('stsz').readUInt32BE(8), ms.length)
  }
})
test('MP4 rejects malformed, oversized, static and unsupported requests', async () => {
  const broken = Buffer.from(frame(), 'base64')
  broken[46] ^= 255
  for (const args of [
    { width: 65 },
    { crop: { sw: 67, sh: 39, x: -20, y: 12, background: '#fffeee' } },
    { crop: { sw: 134, sh: 39, x: -20, y: 0, background: 'red' } },
    { crop: { sw: 9000, sh: 6500, x: -20, y: 0, background: '#fffeee' } },
    { width: 1 },
    { height: 4098 },
    { transparent: true },
    { repeat: true },
    { videoQuality: 'best' },
    { format: 'gif' },
    { ms: [3000, 3500] },
    { ms: ms.map(() => 0) },
    { ms: ms.map(() => 65001) },
    { frames: Array(601).fill(frame()), ms: Array(601).fill(1000) },
    { frames: ms.map(() => frame()) },
    { frames: [broken.toString('base64'), ...job.frames.slice(1)] },
    { frames: [frame(1, 4, 50), ...job.frames.slice(1)] },
  ])
    await assert.rejects(encodeVideo({ ...job, ...args }))
})
test('Cancellation stops a video and releases the worker for another export', async () => {
  const ctrl = new AbortController()
  const pending = encodeVideo(job, ctrl.signal)
  await assert.rejects(encodeVideo(job), /current video/)
  ctrl.abort()
  await assert.rejects(pending, /stopped/)
  await assert.rejects(encodeVideo(job, ctrl.signal), /stopped/)
  const video = await encodeVideo(job)
  assert.equal(video.frames, ms.length)
  assert.equal(video.videoQuality, 'standard')
})
