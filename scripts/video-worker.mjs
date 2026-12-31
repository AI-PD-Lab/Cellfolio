// Input is restricted to 8-bit, non-interlaced RGB(A) renders made by the
// canvas or vector renderer. Decode one frame at a time, with an exact cap
// on the inflated byte count. Ancillary chunks cannot load other resources.
import { parentPort, workerData } from 'node:worker_threads'
import { crc32, inflateSync } from 'node:zlib'
const magic = Buffer.from('89504e470d0a1a0a', 'hex')
function check(ok) {
  if (!ok) throw Error('Check the rendered PNG frames and their dimensions.')
}
function predictor(a, b, c) {
  const ac = Math.abs(b - c),
    bc = Math.abs(a - c),
    cc = Math.abs(a + b - 2 * c)
  return ac <= bc && ac <= cc ? a : bc <= cc ? b : c
}
function pixels(base64, w, h, width, height) {
  const bytes = Buffer.from(base64, 'base64')
  check(bytes.subarray(0, 8).equals(magic))
  const chunks = []
  let n = 8,
    bpp = 0,
    done = false,
    parts = 0
  while (n < bytes.length) {
    check(++parts <= 8192 && n + 12 <= bytes.length)
    const size = bytes.readUInt32BE(n),
      start = n + 8,
      end = start + size
    check(end + 4 <= bytes.length && crc32(bytes.subarray(n + 4, end)) === bytes.readUInt32BE(end))
    const tag = bytes.toString('latin1', n + 4, start)
    if (tag === 'IHDR') {
      check(
        n === 8 && size === 13 && bytes.readUInt32BE(start) === w && bytes.readUInt32BE(start + 4) === h,
      )
      check(
        bytes[start + 8] === 8 &&
          bytes[start + 10] === 0 &&
          bytes[start + 11] === 0 &&
          bytes[start + 12] === 0,
      )
      bpp = bytes[start + 9] === 2 ? 3 : bytes[start + 9] === 6 ? 4 : 0
      check(bpp)
    } else if (tag === 'IDAT') {
      check(bpp)
      chunks.push(bytes.subarray(start, end))
    } else if (tag === 'IEND') {
      check(size === 0 && end + 4 === bytes.length)
      done = true
    } else check(bpp && tag !== 'acTL' && tag !== 'tRNS' && (tag === 'PLTE' || bytes[n + 4] & 32))
    n = end + 4
  }
  check(done && bpp && chunks.length)
  const stride = w * bpp,
    rowBytes = stride + 1,
    maxOutputLength = rowBytes * h
  const raw = inflateSync(Buffer.concat(chunks), { maxOutputLength })
  check(raw.length === maxOutputLength)
  const out = Buffer.allocUnsafe(width * height * 4)
  let i = 0
  for (let y = 0; y < h; y++) {
    const filter = raw[i++]
    check(filter <= 4)
    const start = i
    if (filter) {
      for (let x = 0; x < stride; x++) {
        const left = x < bpp ? 0 : raw[i - bpp],
          up = y ? raw[i - rowBytes] : 0
        const extra =
          filter === 1
            ? left
            : filter === 2
              ? up
              : filter === 3
                ? (left + up) >> 1
                : predictor(left, up, x < bpp || !y ? 0 : raw[i - rowBytes - bpp])
        raw[i] = (raw[i] + extra) & 255
        i++
      }
    } else i += stride
    let at = y * width * 4
    for (let j = start; j < start + stride; j += bpp) {
      const alpha = bpp === 4 ? raw[j + 3] : 255
      if (alpha === 255) {
        out[at++] = raw[j]
        out[at++] = raw[j + 1]
        out[at++] = raw[j + 2]
      } else for (let t = 0; t < 3; t++) out[at++] = Math.round(255 + ((raw[j + t] - 255) * alpha) / 255)
      out[at++] = 255
    }
    if (width !== w) out.copy(out, at, at - 4, at)
  }
  if (height !== h) out.copy(out, width * h * 4, width * (h - 1) * 4, width * h * 4)
  return out
}
function place(source, w, h, width, height, { sw, sh, x, y, background }) {
  const dst = Buffer.alloc(width * height * 4, Buffer.from(background.slice(1) + 'ff', 'hex'))
  const left = Math.max(0, -x),
    top = Math.max(0, -y)
  const length = Math.min(w, sw) * 4
  for (let i = 0; i < Math.min(h, sh); i++) {
    const start = ((i + top) * sw + left) * 4
    const target = ((i + Math.max(0, y)) * width + Math.max(0, x)) * 4
    source.copy(dst, target, start, start + length)
  }
  if (width !== w)
    for (let i = 0; i < h; i++) {
      const start = (i * width + w) * 4
      dst.copy(dst, start, start - 4, start)
    }
  if (height !== h) dst.copy(dst, width * h * 4, width * (h - 1) * 4, width * h * 4)
  return dst
}
async function run() {
  const { frames, ms, w, h, videoQuality, moduleURL, crop } = workerData
  const width = w + (w % 2),
    height = h + (h % 2)
  const { createH264MP4Encoder } = await import(moduleURL)
  const enc = await createH264MP4Encoder()
  try {
    Object.assign(enc, {
      width,
      height,
      groupOfPictures: 12,
      speed: 3,
      colorSpace: 'bt709',
      quantizationParameter: { compact: 27, standard: 19, high: 13 }[videoQuality],
    })
    enc.initialize()
    let previous,
      same = true
    for (let i = 0; i < frames.length; i++) {
      const current = crop
        ? place(pixels(frames[i], crop.sw, crop.sh, crop.sw, crop.sh), w, h, width, height, crop)
        : pixels(frames[i], w, h, width, height)
      frames[i] = ''
      if (previous && !previous.equals(current)) same = false
      enc.addFrameRgba(current, { duration: ms[i] / 1000 })
      previous = current
    }
    if (same)
      throw Error('The rendered steps are identical. Change visibility or movement before exporting.')
    const bytes = enc.finalize()
    if (bytes.length > 64 * 1024 ** 2) throw Error('Reduce the MP4 size to stay within 64 MiB.')
    parentPort.postMessage({ bytes, width, height }, [bytes.buffer])
  } finally {
    enc.delete()
  }
}
run().catch((e) =>
  parentPort.postMessage({
    error: /^(?:Check the rendered|The rendered steps|Reduce the MP4)/.test(e.message)
      ? e.message
      : 'Could not encode the video. Check the rendered frame size and duration.',
  }),
)
