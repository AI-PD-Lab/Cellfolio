import test from 'node:test'
import assert from 'node:assert/strict'
import { unzipSync, strFromU8 } from 'fflate'
import { DOMParser } from '@xmldom/xmldom'
import { engine as E, ScienceData as S } from '../scripts/common.mjs'
import { scienceService } from '../scripts/science.mjs'
import { service } from '../server/api.mjs'
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
const example = E.author.Worksheets.asSheet(
  {
    headers: ['Time', 'Readout', 'Low', 'High', 'Unused'],
    rows: [
      [1, 10, 7, 11, 'private source'],
      [2, 12, 10, 16, 'not plotted'],
      [3, 100, 12, 115, 'excluded'],
    ],
  },
  'Study',
  'source',
)
const doc = (...charts) =>
  E.validate({
    name: 'Chart formats',
    w: 1800,
    h: 1600,
    sheets: [example],
    things: charts.map((chart, i) => ({
      kind: 'chart',
      id: 'g' + i,
      x: 10 + (i % 3) * 590,
      y: 10 + Math.floor(i / 3) * 390,
      w: 570,
      h: 355,
      chart,
    })),
  })
const linked = E.author.SeriesGraph.compile(doc(), {
  series: [
    {
      name: '=A2+7 & α',
      sheet: 'source',
      x: 'Time',
      y: 'Readout',
      shape: 'lineerror',
      low: 'Low',
      high: 'High',
      end: 2,
    },
  ],
}).chart
const make = (series, style = {}, categories) =>
  S.chart({
    plot: {
      title: 'Trial',
      x: 'Days',
      y: 'Units',
      series: series.map((q, i) => ({ paint: i, ...q })),
      ...(categories ? { categories } : {}),
    },
    style,
  })
const native = async (...charts) => {
  const { report, data } = await E.press().publish(doc(...charts), { format: 'pptx', editableCharts: true })
  return { report, files: unzipSync(data) }
}
const text = (files, path) => strFromU8(files[path])
const openXml = (body) => new DOMParser().parseFromString(body, 'application/xml')
const cxml = (files, i = 1) => text(files, 'ppt/charts/chart' + i + '.xml')
const sheet = (files, i = 1) =>
  text(unzipSync(files['ppt/embeddings/Data' + i + '.xlsx']), 'xl/worksheets/sheet1.xml')
const sample = {
  name: 'Current',
  shape: 'points',
  points: [
    [1, 2],
    [2, 4],
    [3, 7],
  ],
}

test('A native plot embeds an independent workbook, never source formulas, hidden fields or unused rows', async () => {
  const { files, report } = await native(linked)
  assert.equal(report.charts, 1)
  assert.equal(report.chartPictures, 0)
  const chart = cxml(files)
  const t = sheet(files)
  assert.match(t, /<c r="B1" t="inlineStr"><is><t>=A2\+7 &amp; α/)
  assert.doesNotMatch(t, /<f>|100|private source|excluded|not plotted|Unused|source\.xlsx/)
  assert.doesNotMatch(chart, /private source|excluded|not plotted|Unused|source\.xlsx/)
  assert.equal(openXml(t).getElementsByTagName('row').length, 3)
  assert.match(chart, /<c:plus>.*Data!\$D\$2:\$D\$3/)
  assert.match(chart, /<c:minus>.*Data!\$C\$2:\$C\$3/)
  assert.match(t, /<c r="C2"><v>3<\/v><\/c><c r="D2"><v>1<\/v>/)
  assert.match(t, /<c r="C3"><v>2<\/v><\/c><c r="D3"><v>4<\/v>/)
  assert.match(chart, /<c:externalData r:id="rId1">/)
  assert.match(text(files, 'ppt/charts/_rels/chart1.xml.rels'), /Target="..\/embeddings\/Data1.xlsx"/)
  assert.match(text(files, 'ppt/slides/_rels/slide1.xml.rels'), /Target="..\/charts\/chart1.xml"/)
  assert.match(text(files, 'ppt/slides/slide1.xml'), /<c:chart .*r:id="rId2"/)
})

const dual = make(
  [
    sample,
    {
      name: 'Model',
      shape: 'line',
      points: [
        [1, 12],
        [2, 24],
        [3, 38],
      ],
    },
  ],
  {
    secondAxis: 'series',
    rightTitle: 'Score',
    tones: [{ axis: 'left' }, { axis: 'right' }],
    xScale: 'log',
    yScale: 'log2',
  },
)
const cat = ['A', 'B', 'C']
const mix = make(
  [
    {
      name: 'Height',
      shape: 'barerror',
      points: [
        [0, 2, 1.5, 2.25],
        [2, 5, 4, 8],
      ],
    },
    {
      name: 'Peak',
      shape: 'linepoints',
      points: [
        [0, 1],
        [1, 2],
        [2, 3],
      ],
    },
  ],
  {},
  cat,
)
const xy = make([
  {
    name: 'XY',
    shape: 'xyerror',
    points: [
      [2, 1, 1.5, 2.75, 0.8, 1.5],
      [3, 5, 1.8, 4, 4, 8],
    ],
  },
])
const several = [
  mix,
  dual,
  xy,
  make(
    [
      {
        name: 'Area',
        shape: 'area',
        points: [
          [0, 2],
          [1, 4],
          [2, 1],
        ],
      },
    ],
    {},
    cat,
  ),
  ...['stack', 'pie', 'donut'].map((shape) =>
    make(
      [
        {
          name: shape,
          shape,
          points: [
            [0, 1],
            [1, 2],
            [2, 4],
          ],
        },
      ],
      { values: true },
      cat,
    ),
  ),
  make([
    {
      name: 'Dots',
      shape: 'bubble',
      points: [
        [1, 2, 3],
        [2, 4, 5],
      ],
    },
  ]),
]
test('Multiple plot types, category gaps, independent axes and error dimensions use chart parts', async () => {
  const { files, report } = await native(...several)
  assert.equal(report.charts, several.length)
  const chart = cxml(files)
  assert.match(chart, /<c:barChart>/)
  assert.match(chart, /<c:lineChart>/)
  assert.match(sheet(files), /r="E3"/)
  assert.doesNotMatch(sheet(files), /<c r="B3"/)
  const axes = cxml(files, 2)
  assert.equal(openXml(axes).getElementsByTagName('c:valAx').length, 4)
  assert.match(axes, /<c:logBase val="2"/)
  assert.match(axes, /<c:logBase val="10"/)
  assert.match(axes, /<a:t>Score<\/a:t>/)
  assert.equal(openXml(cxml(files, 3)).getElementsByTagName('c:errBars').length, 2)
  assert.match(cxml(files, 4), /<c:areaChart>/)
  assert.match(cxml(files, 5), /stacked/)
  assert.match(cxml(files, 6), /<c:pieChart>/)
  assert.match(cxml(files, 7), /<c:doughnutChart>/)
  assert.match(cxml(files, 8), /<c:bubbleSize>/)
  for (let i = 1; i <= several.length; i++) {
    const refs = openXml(cxml(files, i)).getElementsByTagName('c:f')
    const table = openXml(sheet(files, i))
    assert.ok(refs.length)
    const keys = new Set(Array.from(table.getElementsByTagName('c')).map((c) => c.getAttribute('r')))
    for (const f of Array.from(refs)) {
      const m = f.textContent.match(/^Data!\$([A-Z]+)\$(1|2)(?::\$[A-Z]+\$\d+)?$/)
      assert.ok(m)
      assert.ok(keys.has(m[1] + '1'))
    }
  }
})
test('Special plots use the vector fallback, default exports contain no spreadsheet data', async () => {
  const simple = make([sample])
  const complex = make([sample], { annotations: [{ x: 2, y: 4, label: 'Peak' }] })
  const { files, report } = await native(simple, complex)
  assert.equal(report.charts, 1)
  assert.equal(report.chartPictures, 1)
  assert.ok(report.notes.some((n) => /annotations/.test(n)))
  assert.match(text(files, 'ppt/slides/slide1.xml'), /<p:pic>/)
  const regular = unzipSync((await E.press().publish(doc(simple), { format: 'pptx' })).data)
  assert.ok(!Object.keys(regular).some((k) => k.endsWith('.xlsx')))
  await assert.rejects(
    E.press().publish(doc(simple), { format: 'pptx', flatten: true, editableCharts: true }),
    /non-flattened/,
  )
})
test('MCP can send a native deck back through slide import and recover intervals, columns and scales', async (t) => {
  const science = scienceService()
  if (!science) return t.skip('Requires the local slide importer')
  t.after(() => science.close())
  const api = service(E, memory(), 'http://127.0.0.1:4173', science)
  const project = doc(linked, mix, dual, xy)
  const { id } = await api.execute('import_figure', { project })
  await assert.rejects(
    api.execute('export_figure', { id, format: 'pdf', editableCharts: true }),
    /non-flattened/,
  )
  const out = await api.execute('export_figure', { id, format: 'pptx', editableCharts: true })
  assert.equal(out.charts, 4)
  const input = await science.run('slide_document', {
    file: { name: 'Check.pptx', bytes: out.resource.blob },
  })
  const value = E.author.SlideDocuments.project(input, 'Check.pptx')
  const restored = E.validate(value.project)
  assert.equal(restored.sheets.length, 4, JSON.stringify(value.notes))
  for (const [i, o] of restored.things.entries()) {
    assert.ok(o.chart.composition)
    assert.deepEqual(
      o.chart.plot.series.map((s) => s.points),
      project.things[i].chart.plot.series.map((s) => s.points),
    )
  }
  assert.equal(restored.things[2].chart.style.rightTitle, 'Score')
  assert.equal(restored.things[2].chart.style.secondAxis, 'series')
  assert.equal(restored.things[2].chart.style.tones[1].axis, 'right')
  assert.equal(restored.things[2].chart.style.xScale, 'log')
  assert.equal(restored.things[2].chart.style.yScale, 'log2')
})

test('Directional, dashed X and Y error bars preserve both cached extents and their appearance', async (t) => {
  const science = scienceService()
  if (!science) return t.skip('Requires the local slide importer')
  t.after(() => science.close())
  const sample = make(xy.plot.series, {
    errors: 'lines',
    errorPattern: 'dot',
    errorColor: '#235198',
    tones: [{ errorSide: 'plus', xErrorSide: 'minus', errorWeight: 2.4 }],
  })
  const { data } = await E.press().publish(doc(sample), { format: 'pptx', editableCharts: true })
  const chart = cxml(unzipSync(data))
  assert.match(chart, /errBarType val="plus"/)
  assert.match(chart, /errBarType val="minus"/)
  assert.equal((chart.match(/prstDash val="sysDot"/g) || []).length, 2)
  assert.equal((chart.match(/noEndCap val="1"/g) || []).length, 2)
  const input = await science.run('slide_document', {
    file: { name: 'Errors.pptx', bytes: Buffer.from(data).toString('base64') },
  })
  const restored = E.validate(E.author.SlideDocuments.project(input, 'Errors.pptx').project)
  const c = restored.things[0].chart
  assert.deepEqual(c.plot.series[0].points, xy.plot.series[0].points)
  assert.equal(c.style.errors, 'lines')
  const t0 = c.style.tones[0]
  assert.equal(t0.errorColor.toLowerCase(), '#235198')
  assert.equal(t0.errorPattern, 'dot')
  assert.equal(t0.errorSide, 'plus')
  assert.equal(t0.xErrorSide, 'minus')
  assert.ok(Math.abs(t0.errorWeight - 2.4) < 0.02, JSON.stringify(t0))
})
