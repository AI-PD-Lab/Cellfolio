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

// Two synthetic groups with the second group appearing first in the rows.
// Reference statistics use exact tied risk-set counts. Reference survival
// steps are products of the group-specific conditional proportions.
export function workbookEvents(change, { event = 1, censor = 0, scale = 100 } = {}) {
  return workbookArtwork({
    change(binary) {
      binary['graphs/survivors/data.bin'] = graph(
        16,
        ['Time to event', 'Days', 'Survival'],
        ['Arm I', 'Arm II'],
        scale,
      )
    },
    content(parts) {
      parts['document.json'].sheets.graphs.unshift('survivors')
      parts['layouts/page/sheet.json'].linkedGraphSheets = ['survivors']
      const key = 'analyses/survive/'
      Object.assign(parts[key + 'sheet.json'], {
        isCalculated: true,
        isAllDataAnalyzed: true,
        resultSheets: [{ uid: 'surv', title: 'Survival proportions' }],
      })
      parts[key + 'result_sheets/surv.json'] = {
        name: 'Survival proportions',
        dataSheet: 'km',
        isInternal: false,
      }
      parts[key + 'parameters.json'] = {
        content: {
          data: { eventCode: event, censorCode: censor },
          graph: { showCensoredSubjects: true, errorBars: 'NONE' },
          calc: {
            tabulate: 'EVENT',
            probabilityAs: scale === 100 ? 'PERCENTAGE' : 'FRACTION',
            twoGroupsLogrankTest: true,
            twoGroupsGehanBreslowWilcoxonTest: true,
          },
        },
      }
      const group = (uid, medianSurvival) => ({
        id: { col: { uid } },
        value: { eventCount: 4, censoredCount: 2, impossibleDataRowCount: 0, medianSurvival },
      })
      const stat = (chiSquared, value) => ({ status: 'VALID', chiSquared, df: 1, pValue: { value } })
      parts[key + 'results.json'] = {
        content: {
          status: { error: 'VALID' },
          dataSummary: { second: group('j', 7), first: group('i', 5) },
          curveComparison: {
            logrankMantelCoxTest: stat(2302658 / 4411357, 0.46999656701633963),
            gehanBreslowWilcoxonTest: stat(27 / 40, 0.4113137917762587),
          },
        },
      }
      parts['data/tables/E/data.csv'] =
        [
          [2, null, event],
          [1, event, null],
          [2, event, null],
          [3, censor, censor],
          [5, event, null],
          [6, null, event],
          [7, null, event],
          [8, event, null],
          [9, censor, censor],
          [10, null, event],
        ]
          .map((r) => r.join(','))
          .join('\n') + '\n'
      parts['graphs/survivors/sheet.json'] = { title: 'Time to event', inputDataSets: ['ka', 'kb'] }
      parts['data/sheets/km/sheet.json'] = {
        title: 'Stored survival',
        table: { uid: 'K', format: 'view', dataFormat: 'y_single', dataSets: ['ka', 'kb'], xDataSet: 'kx' },
      }
      for (const [k, title] of [
        ['ka', 'Group A'],
        ['kb', 'Group B'],
        ['kx', 'Days'],
      ])
        parts['data/sets/' + k + '.json'] = { title }
      const rows = [
        [0, 1, 1],
        [1, 5 / 6, null],
        [2, 4 / 6, 5 / 6],
        [3, 4 / 6, 5 / 6],
        [5, 4 / 9, null],
        [6, null, 5 / 8],
        [7, null, 5 / 12],
        [8, 2 / 9, null],
        [9, 2 / 9, 5 / 12],
        [10, null, 0],
      ]
      parts['data/tables/K/data.csv'] =
        rows.map(([t, ...y]) => [t, ...y.map((v) => (v == null ? '' : v * scale))].join(',')).join('\n') +
        '\n'
      change?.(parts)
    },
  })
}

// Independent reference integrals on unit intervals. One small excursion of
// the first signal is below 10% of the observed range and must be excluded.
export function workbookPeaks(change) {
  return workbookArtwork({
    content(parts) {
      const key = 'analyses/area/'
      parts['document.json'].sheets.layouts = []
      parts['document.json'].sheets.graphs = []
      const s = parts[key + 'sheet.json']
      Object.assign(s, {
        isCalculated: true,
        inputDataSets: [{ uid: 'rate2' }, { uid: 'f' }],
        title: 'Peak areas',
      })
      parts['data/sheets/rate/sheet.json'].table.dataSets = ['f', 'rate2']
      parts['data/sets/f.json'].title = 'Trace A'
      parts['data/sets/rate2.json'] = { title: 'Trace B' }
      const a = [0, 2, 4, 0, -3, -5, 0, 0.4, 0.6, 0, 2, 3, 0]
      const b = [0, 1, 3, 0, 0, 0, 0, 4, 2, 0, -1.5, -0.5, 0]
      parts['data/tables/C/data.csv'] = a.map((y, i) => [i, y, b[i]].join(',')).join('\n') + '\n'
      parts[key + 'parameters.json'] = {
        content: {
          calc: {
            baseline: { useSpecificValue: true, value: 0, firstRowsMeanCount: 1, lastRowsMeanCount: 0 },
            peak: {
              height: { definePeakByAmplitudePercentage: true, minimumAmplitudePercentage: 10 },
              width: { ignoreNarrowPeak: true, adjacentPointCount: 2 },
              calcPositivePeaksOnly: false,
            },
          },
        },
      }
      const sample = (uid, totalArea, totalPeakArea, netArea, rows) => ({
        id: { col: { uid, title: 'Signal' } },
        value: {
          status: 'VALID',
          summary: { baseline: 0, peakCount: rows.length, totalArea, totalPeakArea, netArea },
          peaks: Object.fromEntries(
            rows
              .map(([firstX, peakX, peakY, area], i) => [
                'Peak ' + (i + 1),
                {
                  firstX,
                  lastX: firstX + 3,
                  peakX,
                  peakY,
                  area,
                  areaPercentage: (100 * area) / totalPeakArea,
                },
              ])
              .reverse(),
          ),
        },
      })
      parts[key + 'results.json'] = {
        content: {
          status: { error: 'VALID' },
          samples: {
            first: sample('f', 20, 19, 3, [
              [0, 2, 4, 6],
              [3, 5, -5, 8],
              [9, 11, 3, 5],
            ]),
            second: sample('rate2', 12, 12, 8, [
              [0, 2, 3, 4],
              [6, 7, 4, 6],
              [9, 10, -1.5, 2],
            ]),
          },
        },
      }
      change?.(parts)
    },
  })
}
