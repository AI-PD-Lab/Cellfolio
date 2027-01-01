import { deflateSync } from 'node:zlib'

// Independent TIFF writer. Pad the last byte of each scanline with ones.
export function packed({
  w = 37,
  h = 23,
  bits = 4,
  orientation = 1,
  data = (x, y, c) => x * 13 + y * 7 + c * 3,
  signed = false,
  colors,
  white = false,
  mask = false,
  channels = 1,
  fill = 1,
  compression = 1,
  le = true,
  predictor = 1,
} = {}) {
  const n = 1 << bits
  const rows = []
  for (let y = 0; y < h; y++) {
    let line = ''
    for (let x = 0; x < w; x++)
      for (let c = 0; c < channels; c++) line += (data(x, y, c) & (n - 1)).toString(2).padStart(bits, '0')
    const bytes = line.padEnd(Math.ceil(line.length / 8) * 8, '1').match(/.{8}/g)
    rows.push(Buffer.from(bytes.map((v) => parseInt(fill === 2 ? [...v].reverse().join('') : v, 2))))
  }
  let raw = Buffer.concat(rows)
  if (compression === 8) raw = deflateSync(raw)
  const tags = [
    [256, w],
    [257, h],
    [258, bits],
    [259, compression],
    [262, colors ? 3 : mask ? 4 : white ? 0 : 1],
    [266, fill],
    [273, 0, 4],
    [274, orientation],
    [277, channels],
    [278, h],
    [279, raw.length, 4],
    [317, predictor],
    [339, signed ? 2 : 1],
  ]
  if (colors) tags.push([320, 0, 3, colors.length * 3])
  tags.sort((a, b) => a[0] - b[0])
  const header = Buffer.alloc(14 + tags.length * 12 + (colors?.length || 0) * 6)
  header.write(le ? 'II' : 'MM')
  const s = (pos, v) => (le ? header.writeUInt16LE(v, pos) : header.writeUInt16BE(v, pos))
  const l = (pos, v) => (le ? header.writeUInt32LE(v, pos) : header.writeUInt32BE(v, pos))
  s(2, 42)
  l(4, 8)
  s(8, tags.length)
  for (const [i, [id, value, type = 3, count = 1]] of tags.entries()) {
    const pos = 10 + i * 12
    s(pos, id)
    s(pos + 2, type)
    l(pos + 4, count)
    if (id === 273) l(pos + 8, header.length)
    else if (id === 320) {
      let j = 14 + tags.length * 12
      l(pos + 8, j)
      for (let k = 0; k < 3; k++)
        for (const rgb of colors) {
          s(j, rgb[k])
          j += 2
        }
    } else if (type === 4) l(pos + 8, value)
    else s(pos + 8, value)
  }
  return Buffer.concat([header, raw])
}

export const palette = [
  [64507, 64507, 64507],
  [25, 85, 154],
  [9, 180, 167],
  [233, 103, 53],
].map((v, i) => (i ? v.map((k) => k * 257) : v))
