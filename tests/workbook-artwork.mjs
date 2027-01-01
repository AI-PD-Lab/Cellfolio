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
export function workbookArtwork({ limit = 12, change, content } = {}) {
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
  parts['data/sets/x.json'].title = 'Time (h)'
  parts['data/sets/timefit.json'].title = 'Time (h)'
  content?.(parts)
  const files = Object.fromEntries(
    Object.entries(parts).map(([k, v]) => [k, Buffer.from(typeof v === 'string' ? v : JSON.stringify(v))]),
  )
  return Buffer.from(zipSync({ ...files, ...binary }))
}

// Numbers here are original simulated measurements. Paired deviations around
// known curves give an independent reference optimum and residual sum of squares.
export function workbookCurves(change) {
  return workbookArtwork({
    content(parts) {
      const definition = 'Y = Bottom + (Top-Bottom)/(1+(IC50/X)^HillSlope)'
      const parameters = ['Bottom', 'Top', 'IC50', 'HillSlope']
      const settings = {
        data: {
          handleReplicatesAs: 'INDIVIDUAL',
          range: { minX: { enabled: false }, maxX: { enabled: false } },
        },
        model: {
          equation: { name: 'Four-parameter sigmoid', definition, parameters },
          constraints: {},
          initialValues: {},
        },
        method: {
          fittingMethod: 'LS',
          weighting: { type: 'NO_WEIGHTING' },
          outliers: { method: 'DO_NOT_HANDLE' },
        },
        interpolation: { enabled: false },
        modelComparison: { type: 'NO_COMPARISON' },
        confidence: { confidenceLevel: 95 },
      }
      const xs = [0, 0.25, 0.5, 1, 1.5, 2, 3, 4, 5, 6]
      const sig = (x, [lo, hi, K, h]) => lo + (hi - lo) / (1 + (K / x) ** h)
      const a = [1.25, 8, 1.5, 1.9],
        b = [1.5, 10, 2.1, -1.7]
      const measurements = (x, t, noise, missing) => {
        const y = sig(x, t)
        return [y - noise, y + noise, missing ? '' : y]
      }
      parts['data/tables/A/data.csv'] =
        xs
          .map((x, i) =>
            [x, ...measurements(x, a, 0.18, false), ...measurements(x, b, 0.37, i === 5 || i === 7)].join(
              ',',
            ),
          )
          .join('\n') + '\n'
      parts['data/sheets/curve/sheet.json'].table.dataSets = ['yfit', 'y2']
      parts['data/sets/yfit.json'].title = 'Reference'
      parts['data/sets/y2.json'] = { title: 'Sample' }
      parts['data/sets/a.json'].title = 'Reference'
      parts['data/sets/b.json'].title = 'Sample'
      parts['data/tables/P/data.csv'] =
        Array.from({ length: 13 }, (_, i) => [sig(i / 2, a), sig(i / 2, b)].join(',')).join('\n') + '\n'
      parts['graphs/first/sheet.json'].inputDataSets = ['a', 'b', 'yfit', 'y2']
      parts['analyses/fit/sheet.json'].title = 'Independent response curves'
      parts['analyses/fit/sheet.json'].inputDataSets = [{ uid: 'a' }, { uid: 'b' }]
      parts['analyses/fit/parameters.json'] = { content: settings }
      const singleton = (value) => ({ entry: { id: {}, value } })
      function fit(uid, t, noise, missing) {
        const rss = xs.length * 2 * noise ** 2,
          df = xs.length * 3 - missing - 4
        const weight = xs.map((x, i) => 3 - (uid === 'a' ? i === 3 : i === 5 || i === 7))
        const fitted = xs.map((x) => sig(x, t))
        const mean = fitted.reduce((s, y, i) => s + y * weight[i], 0) / (df + 4)
        const spread = fitted.reduce((s, y, i) => s + (y - mean) ** 2 * weight[i], rss)
        return {
          id: { col: { uid } },
          value: {
            status: 'COMPLETED',
            parameters: Object.fromEntries(parameters.map((k, i) => [k, singleton({ estimate: t[i] })])),
            goodnessOfFit: {
              df,
              ss: singleton(rss),
              syx: Math.sqrt(rss / df),
              r2: singleton(1 - rss / spread),
            },
          },
        }
      }
      // Intentionally reverse the model order and leave one marked value on row 4.
      const models = { second: fit('b', b, 0.37, 2), first: fit('a', a, 0.18, 1) }
      parts['analyses/fit/results.json'] = { content: { status: { error: 'VALID' }, models } }
      change?.(parts, settings, models)
    },
  })
}
