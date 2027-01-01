// Artificial eight-point polylines. These fixtures have no application
// preferences, real session data, scripts or references to a user's files.
import { gzipSync } from 'node:zlib'
const u8 = (...a) => Buffer.from(a)
const cat = (...a) => Buffer.concat(a)
const text = (s) => Buffer.from(s, 'utf8')
function num(value, kind = 'UInt32LE', n = 4) {
  const b = Buffer.alloc(n)
  b['write' + kind](value)
  return b
}
const ids = Array.from({ length: 8 }, (_, i) => i)
const points = ids.flatMap((i) => [i * 2, i % 3, 0])
const camera = [0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0]
const colors = [23, 51, 127, 255]
function pick(v) {
  if (v == null) return text('N')
  if (typeof v === 'number')
    return Number.isSafeInteger(v)
      ? cat(text('J'), num(v, 'Int32LE'))
      : cat(text('G'), num(v, 'DoubleBE', 8))
  if (typeof v === 'string') {
    const s = text(v)
    return cat(text('X'), num(s.length), s)
  }
  if (Buffer.isBuffer(v)) return cat(text('B'), num(v.length), v)
  if (Array.isArray(v)) return cat(text(']('), ...v.map(pick), text('e'))
  return cat(text('}('), ...Object.entries(v).flat().map(pick), text('u'))
}
export function pyFixture({
  binary = true,
  name = 'Sample',
  state = true,
  extra = false,
  markers = false,
  gzip = false,
} = {}) {
  const keys = markers ? ids.concat([8, 9, 10]) : ids
  const xyz = markers ? points.concat([3, 5, 0, 4, 6, 0, 2, 7, 0]) : points
  function table() {
    if (!binary)
      return keys.map((i) =>
        i > 7
          ? [
              40,
              'A',
              '',
              '40',
              '',
              'DOT',
              'A' + i,
              i === 8 ? 'O' : 'C',
              '',
              '',
              '',
              ...Array(8).fill(0),
              1,
              0,
              11,
            ]
          : [
              i + 1,
              'A',
              '',
              '' + (i + 1),
              '',
              'GLY',
              'CA',
              'C',
              '',
              '',
              i < 4 ? 'H' : 'S',
              ...Array(10).fill(0),
              11,
            ],
      )
    const lex = !markers
      ? cat(num(2), num(1), num(2), text('A\0CA\0'))
      : cat(num(6), ...[1, 2, 3, 4, 5, 6].map((i) => num(i)), text('A\0CA\0DOT\0A8\0A9\0A10\0'))
    const atom = (i) => {
      const b = Buffer.alloc(120)
      for (const [k, v] of [
        [16, 1],
        [24, 2],
        [40, i + 1],
        [68, 11],
      ])
        b.writeInt32LE(v, k)
      b[105] = 6
      b[107] = 67
      b[112] = i < 4 ? 72 : 83
      if (i > 7) {
        b.writeInt32LE(3, 20)
        b.writeInt32LE(i - 4, 24)
        b.writeInt32LE(40, 40)
        b[100] = 1
        b[105] = i === 8 ? 8 : 6
      }
      return b
    }
    return [181, cat(...keys.map(atom)), lex]
  }
  const frame = (row) => [
    keys.length,
    keys.length,
    binary ? cat(...row.map((v) => num(v, 'FloatLE'))) : row,
    binary ? cat(...keys.map((i) => num(i))) : keys,
  ]
  const frames = [frame(xyz)]
  if (state) frames.push(frame(xyz.map((v, i) => (i === 8 ? 3 : v))))
  const bonds = [
    [8, 9],
    [9, 10],
    [4, 9],
    [8, 9],
  ]
  const links = binary ? [181, cat(...bonds.map(([a, b]) => cat(num(a), num(b), Buffer.alloc(12))))] : bonds
  const molecule = [
    [],
    frames.length,
    markers ? bonds.length : 0,
    keys.length,
    frames,
    null,
    markers ? links : null,
    table(),
  ]
  const names = [null, [name, 0, 1, null, 1, molecule]]
  if (extra) names.push(['Other', 0, 1, null, 1, molecule])
  names.push(['Section', 1, 0, null, -1, [[name, [0, 1, 2, 3]]]])
  if (markers) names.push(['Partial', 1, 0, null, -1, [[name, [0, 1, 2, 8, 9]]]])
  const data = cat(
    pick({
      version: 3000000,
      names,
      colors: [['Color', 11, colors.map((v) => v / 255)]],
      view: [...camera, 0, 0, 0, 1],
      session: 'Sensitive notes stay here.',
    }),
    text('.'),
  )
  return gzip ? gzipSync(data) : data
}
const ext = (code, body) => cat(u8(200), num(body.length, 'UInt16BE', 2), u8(code), body)
const uid = (label) => ext(0, cat(u8(0, label.length, 1), text(label), u8(1)))
function pack(v) {
  if (v == null) return u8(192)
  if (Buffer.isBuffer(v)) return v
  if (typeof v === 'number') return cat(u8(210), num(v, 'Int32BE'))
  if (typeof v === 'string') return cat(u8(217, v.length), text(v))
  if (Array.isArray(v)) return cat(u8(220), num(v.length, 'UInt16BE', 2), ...v.map(pack))
  return cat(u8(222), num(Object.keys(v).length, 'UInt16BE', 2), ...Object.entries(v).flat().map(pack))
}
const numbers = (row, float = false) => {
  const data = cat(...row.map((n) => num(n, float ? 'FloatLE' : 'Int32LE')))
  return ext(
    1,
    pack({
      dtype: float ? '<f4' : '<i4',
      shape: [row.length],
      data: cat(u8(197), num(data.length, 'UInt16BE', 2), data),
    }),
  )
}
export function cxFixture({
  name = 'Draw',
  version = 21,
  atomType = 6,
  gzip = false,
  lz4 = false,
  components = false,
  state = false,
} = {}) {
  const xyz = components ? points.concat([3, 5, 0, 4, 6, 0, 2, 7, 0]) : points
  const coords = numbers(state ? xyz.concat(xyz.map((v, i) => (i === 8 ? 3 : v))) : xyz, true)
  const n = ids.length + (components ? 3 : 0)
  const set = numbers(state ? [2, 1, 2, 0, 0, n, 0, 0, n] : [1, 1, 0, 0, n])
  const markers = numbers(
    ids
      .flatMap((i) => [i + 1, 32, ...colors, ...colors, 32, 1, 1, 0, 1, i < 4 ? 1 : 2, 0, 0, 1, i])
      .concat(components ? [40, 32, ...colors, ...colors, 32, 0, 1, 0, -1, 0, 0, 0, 3, 8, 9, 10] : []),
  )
  const atomNames = ids.map(() => 'CA').concat(components ? ['A8', 'A9', 'A10'] : [])
  const atoms = numbers(ids.map(() => atomType).concat(components ? [8, 6, 6] : []))
  const residues = [
    ids.map(() => 'GLY').concat(components ? ['DOT'] : []),
    ids.map(() => 'A').concat(components ? ['A'] : []),
  ]
  const data = {
    version,
    ints: [
      numbers([1, 0, 0, 1]),
      atoms,
      components ? numbers([3, 8, 9, 9, 10, 4, 9]) : null,
      set,
      null,
      markers,
    ],
    floats: [null, null, null, coords],
    misc: [null, [atomNames], null, null, null, residues],
  }
  const item = {
    'AtomicStructure version': 3,
    'structure state': { 'model state': { name }, 'structure state': ext(11, pack(data)) },
  }
  const body = cat(
    text('# ChimeraX Session version 3\n'),
    pack({}),
    pack({}),
    uid('AtomicStructure'),
    pack(item),
    uid('Place'),
    pack({ matrix: numbers(camera, true) }),
    uid('MonoCamera'),
    pack({ position: uid('Place') }),
    uid('View'),
    pack({ camera: uid('MonoCamera') }),
    u8(192),
  )
  if (gzip) return gzipSync(body)
  if (!lz4) return body
  return cat(u8(4, 34, 77, 24, 64, 64, 192), num(body.length + 0x80000000), body, num(0))
}
export const asFile = (name, buffer) => ({ name, bytes: buffer.toString('base64') })
