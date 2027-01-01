// A deliberately small unencrypted drawing fixture. No program assets or
// third-party workbook graphics. Every offset is exercised by the reader.
import { readFileSync } from 'node:fs'
import { zipSync } from 'fflate'

const zero = (n) => Buffer.alloc(n)
function put(n, bytes = 2) {
  const a = zero(bytes)
  a.writeUIntLE(n, 0, bytes)
  return a
}
function packet(tag, payload = zero(0)) {
  return Buffer.concat([put(tag), put(payload.length, 4), payload])
}
function section(tag, header, ...content) {
  return Buffer.concat([packet(0x8000 + tag, header), ...content, put(0x4000 + tag)])
}
function object(kind, values, ...content) {
  const b = zero(30)
  b.writeUInt16LE(kind)
  if (values) values.forEach((v, i) => b.writeInt16LE(v, 18 + 2 * i))
  return section(0x20, b, ...content)
}
function canvas(id, list) {
  const b = zero(12)
  b.writeUInt16LE(id)
  b.writeUInt32LE(list.length, 4)
  return section(0x18, b, ...list)
}
function label(t, rotation = 0, kind = 2, points = 12) {
  const desc = zero(18)
  desc.writeUInt16LE(t.length, 6)
  const style = zero(32)
  style.writeUInt16LE(points, 10)
  style.writeUInt32LE(points * 1000, 16)
  style.writeUInt16LE(1252, 28)
  return object(
    kind,
    null,
    packet(0x31, put(rotation, 4)),
    packet(0x71, zero(8)),
    section(0x2b, desc, packet(0x2c, Buffer.from(t, 'latin1')), packet(0x2d, style)),
  )
}
function drawing(content) {
  return Buffer.concat([Buffer.from('PCFFGRA4'), section(1, zero(12), content, packet(0x8003, zero(64)))])
}
function graph(id, labels, legend, limit) {
  const axes = [],
    segments = []
  for (const [index, max] of [6, limit, 10].entries()) {
    const a = zero(60),
      size = index ? 1200 : 1800
    a.writeDoubleLE(max, 24)
    a.writeUInt16LE(size, 42)
    a.writeUInt16LE(1, 50)
    a.writeUInt16LE(3 * index, 54)
    axes.push(packet(0x17, a))
    for (let i = 0; i < 3; i++) {
      const seg = zero(134)
      seg.writeUInt16LE(3 * index + i)
      seg.writeDoubleLE(max, 10)
      seg.writeDoubleLE(max / size, 18)
      seg.writeDoubleLE(max / 4, 54)
      segments.push(section(0x25, seg))
    }
  }
  const b = zero(48)
  b.writeUInt16LE(1800, 4)
  b.writeUInt16LE(1200, 6)
  b.writeUInt16LE(id, 8)
  const items = [
    ...legend.map(() => object(9, null, section(0x28, zero(144)))),
    label(labels[0], 0, 2, 15),
    label(labels[1]),
    label(labels[2], 900),
    label('Y1Title', 2700),
    ...legend.map((name) => label(name, 0, 12)),
  ]
  return drawing(section(0x12, zero(2), packet(0x13, b), ...axes, ...segments, canvas(id, items)))
}
export function workbookArtwork({ limit = 12, change } = {}) {
  const parts = JSON.parse(readFileSync(new URL('./fixtures/workbook.json', import.meta.url)))
  // The layout is written out of order. Only the graph IDs identify the panels.
  const page = zero(300)
  page.writeUInt32LE(800, 0)
  page.writeUInt32LE(1000, 4)
  const panel = (id, box) => object(11, box, packet(0x2f, put(id)))
  const layout = drawing(
    section(
      0x35,
      zero(2),
      packet(0xa, page),
      canvas(50, [
        panel(7, [2440, 3260, 4520, 5480]),
        panel(42, [280, 320, 4520, 3040]),
        panel(3, [280, 3260, 2240, 5480]),
      ]),
    ),
  )
  const binary = {
    'graphs/first/data.bin': graph(
      42,
      ['Relative signal', 'Time (h)', 'Response (a.u.)'],
      ['Reference', 'Sample'],
      limit,
    ),
    'graphs/second/data.bin': graph(
      3,
      ['Final intensity', 'XTitle', 'Signal'],
      ['Reference', 'Sample'],
      12,
    ),
    'graphs/third/data.bin': graph(7, ['Change in signal', 'Time (h)', 'Rate (µm/h)'], ['Rate'], 12),
    'layouts/page/data.bin': layout,
  }
  change?.(binary)
  const files = Object.fromEntries(
    Object.entries(parts).map(([k, v]) => [k, Buffer.from(typeof v === 'string' ? v : JSON.stringify(v))]),
  )
  return Buffer.from(zipSync({ ...files, ...binary }))
}
