import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { crc32 } from 'node:zlib'
import { engine, catalog, read } from '../scripts/common.mjs'

const byId = Object.fromEntries(catalog.map((o) => [o.id, o]))
const {
  chartDrawing,
  exportSvg,
  duplexGeometry,
  drawDuplex,
  parsePlot,
  samplePlot,
  chartNames,
  pngResolution,
  replaceLabel,
} = vm.runInNewContext(
  [
    read('public/data.js'),
    read('public/art.js'),
    read('public/strand-details.js'),
    read('public/brush-structures.js'),
    read('public/brush-contours.js'),
    read('public/biobrush.js'),
    read('public/brush-path.js'),
    read('public/brush-pattern.js'),
    read('public/render.js'),
    read('public/models.js'),
    read('public/composition.js'),
    '({chartDrawing,exportSvg,duplexGeometry,drawDuplex,parsePlot,samplePlot,chartNames,pngResolution,replaceLabel})',
  ].join('\n'),
  { byId, engine, acts: {}, Blob, reflowText: () => {} },
)
const example = (name) => engine.validate(JSON.parse(read('examples/' + name + '.cellfolio')))
const invalid = /NaN|undefined|Infinity/
test('figure assemblies preserve live objects and export as vectors', () => {
  for (const file of ['figure-assembly', 'dna-brushes']) {
    const doc = example(file)
    assert.deepEqual(engine.validate(JSON.parse(JSON.stringify(doc))), doc)
    const svg = exportSvg(doc)
    assert.doesNotMatch(svg, invalid)
    assert.match(svg, /data-name="Base pairs"/)
    assert.doesNotMatch(svg, /<image/)
  }
  assert.deepEqual(
    example('figure-assembly')
      .things.filter((o) => o.chart)
      .map((o) => o.chart.type),
    ['band', 'box'],
  )
})
test('trimming any one end leaves the other strand in place', () => {
  const o = example('figure-assembly').things.find((o) => o.duplex)
  const full = duplexGeometry(o)
  const letters = (o) => drawDuplex(o, false).match(/>[ATCG]<\/text>/g).length
  assert.equal(letters(o), 32)
  for (let i = 0; i < 4; i++) {
    const ends = [0, 0, 0, 0]
    ends[i] = 4
    const short = { ...o, duplex: engine.duplexData({ ...o.duplex, ends }) }
    const geometry = duplexGeometry(short)
    assert.equal(letters(short), 28)
    for (let j = 0; j < 4; j++)
      assert.equal(JSON.stringify(geometry.pins[j]) === JSON.stringify(full.pins[j]), i !== j)
    assert.equal(
      letters({
        ...short,
        closed: true,
        points: [
          [0, 0.5],
          [0.5, 0],
          [1, 0.5],
          [0.5, 1],
        ],
      }),
      32,
    )
  }
  assert.equal(letters({ ...o, duplex: { ...o.duplex, single: true } }), 16)
})
test('DNA brush validates lengths, colors, style and icon type', () => {
  for (const options of [
    { sites: 2 },
    { ends: [-1, 0, 0, 0] },
    { ends: [1, 17, 0, 0] },
    { ends: [1, 0, 0, 0.5] },
    { look: 'invalid' },
    { first: 'url(...)' },
    { bases: ['red'] },
  ]) {
    assert.throws(() => engine.duplexData(options))
  }
  const d = example('dna-brushes')
  d.things.find((o) => o.duplex).key = 'tc'
  assert.throws(() => engine.validate(d))
})
test('all ten plot examples support style changes and safe labels', () => {
  assert.equal(Object.keys(chartNames).length, 10)
  for (const type of Object.keys(chartNames)) {
    const plot = samplePlot(type)
    const c = engine.chartData({
      ...plot,
      title: '<unsafe>',
      colors: ['#283989', '#cc5577', '#773311', '#202030'],
      grid: false,
      legend: false,
      values: true,
      thickness: 4,
      fontSize: 16,
    })
    assert.deepEqual(engine.chartData(c), c)
    const svg = chartDrawing(c)
    assert.match(svg, /&lt;unsafe&gt;/)
    assert.doesNotMatch(svg, invalid)
    assert.doesNotMatch(svg, /<unsafe>|#d8e1ee/)
  }
})
test('intervals, stacked sums, category grouping and CSV quoting', () => {
  const csv = (type, table) => parsePlot(type, '', '', 'forest', table)
  const error = csv('error', 'Group,Mean,Error\n"A, B",5,3\nC,10,5')
  assert.equal(error.rows[0][0], 'A, B')
  assert.deepEqual(engine.plotDomain(error), [2, 15])
  assert.deepEqual(engine.plotDomain(csv('stacked', 'Group\tA\tB\nx\t6\t12')), [0, 18])
  assert.throws(() => engine.chartData({ ...error, yMax: 14 }))
  assert.throws(() => csv('error', 'Group,Mean,Error\nA,1,-1'))
  assert.throws(() => csv('stacked', 'Group,Value\nA,-1'))
  assert.throws(() => csv('band', 'x,y,lo,hi\n1,4,0,3\n2,5,4,6'))
  assert.throws(() => csv('paired', 'id,Before\nA,1'))
  assert.throws(() => csv('box', 'x,v\nA,1\nA,'))
  const plot = csv('box', 'Group,v\nA,0\nA,1\nA,2\nA,3\nA,20')
  const svg = chartDrawing({ ...plot, dots: false, values: true })
  assert.equal(svg.match(/<circle/g).length, 1)
  assert.match(svg, />2<\/text>/)
})
test('tracking survives project validation and replacement maintains styled spans', () => {
  const doc = example('figure-assembly')
  const label = doc.things[0]
  Object.assign(label, {
    tracking: 0.04,
    text: 'ABC ABC',
    runs: [
      [0, 3, 2],
      [3, 7, 1],
    ],
  })
  const result = replaceLabel(label, 'ABC', 'DE')
  assert.equal(result.count, 2)
  assert.equal(JSON.stringify(result.o.runs), '[[0,2,2],[2,5,1]]')
  doc.things[0] = result.o
  assert.match(exportSvg(engine.validate(doc)), /letter-spacing="1.56"/)
})
test('physical PNG resolution is embedded once with a valid checksum', async () => {
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  )
  const result = await pngResolution(await pngResolution(new Blob([png]), 300), 600)
  const bytes = Buffer.from(await result.arrayBuffer())
  assert.equal(bytes.length, png.length + 21)
  assert.equal(bytes.indexOf('pHYs'), 37)
  assert.equal(bytes.readUInt32BE(41), 23622)
  assert.equal(bytes.readUInt32BE(45), 23622)
  assert.equal(bytes[49], 1)
  assert.equal(bytes.readUInt32BE(50), crc32(bytes.subarray(37, 50)))
})
