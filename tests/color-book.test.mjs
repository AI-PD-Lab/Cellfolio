import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
const A = E.author,
  C = A.ColorBook,
  P = A.ColorStyle
const memory = () => {
  const items = new Map()
  return {
    write: async (v) => items.set(v.id, structuredClone(v)),
    read: async (k) => structuredClone(items.get(k)),
  }
}
const svg =
  '<svg><defs><linearGradient id="ab1234"><stop stop-color="#abc"/><stop stop-color="#ABCCDD55"/></linearGradient></defs><rect stroke="#abc" fill="url(#ab1234)"/><circle fill="#abc7"/><path style="fill:rgb(170,187,204);stroke:#abc!important" d="M0 0"/><text fill="white">#aabbcc</text></svg>'
const icon = { id: 'cell', kind: 'icon', key: 'tc', x: 10, y: 15, w: 110, h: 110 }
const shape = {
  id: 'block',
  kind: 'rect',
  x: 180,
  y: 15,
  w: 100,
  h: 110,
  color: '#228c9f',
  stroke: '#ff3800',
  weight: 2,
}
const doc = E.validate({
  w: 800,
  h: 600,
  name: 'Paint test',
  things: [
    icon,
    shape,
    { ...shape, id: 'fixed', x: 300, locked: true },
    { ...shape, id: 'hidden', x: 430, hidden: true },
  ],
})
const cmd = (options, ids = []) => ({ op: 'palette', ids, options })
const remap = (mappings, extra = {}) => cmd({ action: 'map', mappings, ...extra })
const change = (d, ...commands) => A.edit(d, commands).doc

test('Palette calculations use sRGB through OKLab, including near gray and gamut boundaries', () => {
  for (const v of [
    '#000000',
    '#FFFFFF',
    '#ABCDEF',
    '#1234BB',
    '#FF0000',
    '#00FF00',
    '#0000FF',
    '#A0A0A0',
  ]) {
    assert.equal(C.fromLch(...C.lch(v)), v)
    assert.equal(C.fromLab(...C.lab(v)), v)
  }
  assert.equal(C.describe('#000').contrast, 21)
  assert.equal(C.describe('#FFF').contrast, 1)
  assert.equal(C.describe('#FAFAFA').onColor, '#000000')
  const red = C.lab('#F00')
  ;[0.62795536, 0.22486306, 0.1258463].forEach((v, i) => assert.ok(Math.abs(red[i] - v) < 1e-6))
  for (const mode of Object.keys(C.modes)) {
    const list = C.generate({ mode, base: '#275917', count: 11 })
    assert.ok(list.length >= 2 && list.every(C.valid))
  }
  assert.deepEqual(C.generate({ base: '#129955', end: '#111aaa', count: 2, mode: 'ramp' }), [
    '#129955',
    '#111AAA',
  ])
  assert.equal(C.generate({ base: '#129955', end: '#111aaa', count: 5, mode: 'diverge' })[2], '#F9FAFC')
  assert.equal(C.recolor('#246cba', { method: 'tint', base: '#123456', strength: 0 }), '#246CBA')
  assert.equal(C.recolor('#222222', { method: 'tint', keepNeutrals: true }), '#222222')
  assert.equal(
    C.recolor('#2456bc', { method: 'match', colors: ['#ffffff', '#2255bb'] }),
    '#2255bb'.toUpperCase(),
  )
  const [r, g, b] = C.bytes(C.recolor('#c6d102', { method: 'gray' }))
  assert.ok(r === g && g === b)
  assert.throws(() => C.recolor('#abcd', { method: 'ramp', colors: [] }))
  assert.throws(() => C.generate({ mode: '__proto__' }))
  assert.throws(() => C.generate({ count: 65 }))
})
test('Swatch files round-trip colors and names, with bounded parsing and alpha-aware sampling', () => {
  const source = C.palette([
    { name: '染色 β', color: '#123ABC' },
    { name: 'DNA 🔬', color: '#6B3AC1' },
    '#910066',
    '#FFF',
  ])
  for (const k of Object.keys(C.formats)) {
    const data = C.exportFile(source, k, 'Palette test')
    const decoded = C.importFile(data, k)
    assert.deepEqual(
      decoded.colors.map((v) => v.color),
      source.map((v) => v.color),
    )
    if (!['txt', 'css'].includes(k)) assert.deepEqual(decoded.colors, source)
    if (['ase', 'aco'].includes(k)) assert.throws(() => C.importFile(data.slice(0, -1), k))
  }
  const aco = Buffer.from('000100020000ffff000000000000000000000000ffff0000', 'hex')
  assert.deepEqual(
    C.importFile(aco, 'aco').colors.map((v) => v.color),
    ['#FF0000', '#0000FF'],
  )
  const ase = Buffer.from(
    '415345460001000000000001000100000018000200410000524742203f800000000000003f0000000002',
    'hex',
  )
  assert.deepEqual(C.importFile(ase, 'ase').colors, [{ name: 'A', color: '#FF0080' }])
  const bad = C.exportFile(source, 'ase')
  bad.fill(255, 14, 18)
  assert.throws(() => C.importFile(bad, 'ase'))
  assert.throws(() => C.importFile('GIMP Palette\n256 0 0 invalid', 'gpl'))
  assert.throws(() => C.importFile('[{"color":"url(abc)"}]', 'json'))
  assert.throws(() => C.importFile(new Uint8Array(512001), 'txt'))
  assert.throws(() => C.decode('secret?'))
  assert.deepEqual(C.sample(Uint8Array.from([0, 255, 0, 0, 255, 0, 0, 255, 0, 0, 255, 128])), [
    '#FF0000',
    '#0000FF',
  ])
  assert.throws(() => C.sample([0, 0, 0, 0]))
})
test('Icon recoloring sees only literal paints and keeps alpha, paths, gradient IDs and other text', () => {
  const inks = new Map(P.literalList(svg))
  assert.equal(inks.get('#AABBCC'), 5)
  assert.equal(inks.get('#FFFFFF'), 1)
  const out = P.sourcePaints(svg, { '#AABBCC': '#654321', '#ABCCDD': '#112233' })
  assert.match(out, /fill="#65432177"/)
  assert.match(out, /stop-color="#11223355"/)
  assert.match(out, /stroke:#654321!important/)
  assert.match(out, /fill="url\(#ab1234\)"/)
  assert.match(out, />#aabbcc<\/text>/)
  assert.match(out, /d="M0 0"/)
  assert.equal(P.sourcePaints(svg), svg)
  assert.throws(() => E.validate({ ...doc, things: [{ ...icon, inkMap: { '#FFFFFF': 'url(#ink)' } }] }))
})
test('Simultaneous swaps can target original artwork without touching part overrides or source files', async () => {
  const rows = [
    { from: '#228c9f', to: '#FF3800', keys: ['tc'] },
    { from: '#FF3800', to: '#228C9F', keys: [] },
  ]
  const graphics = E.graphics()
  const next = change(doc, remap(rows))
  const [cell, rect, fixed, hidden] = next.things
  assert.deepEqual(cell.inkMap, { '#228C9F': '#FF3800' })
  assert.equal(rect.color, '#FF3800')
  assert.equal(rect.stroke, '#228C9F')
  assert.deepEqual(fixed, doc.things[2])
  assert.deepEqual(hidden, doc.things[3])
  assert.equal((await graphics.inspect(cell)).slots[0].stroke, '#FF3800')
  assert.equal((await graphics.inspect(icon)).slots[0].stroke, '#228c9f')
  const overridden = change(next, {
    op: 'parts',
    ids: ['cell'],
    options: { edits: { 0: { stroke: '#7D4FDB' } } },
  })
  assert.match(await graphics.svg(overridden), /7D4FDB/i)
  const original = change(overridden, cmd({ action: 'resetIcons' }))
  assert.equal(original.things[0].inkMap, undefined)
  assert.equal(original.things[0].parts[0].stroke.toUpperCase(), '#7D4FDB')
  assert.equal(change(next, remap([{ from: '#FF3800', to: '#228C9F' }])).things[0].inkMap, undefined)
  const all = change(doc, remap(rows, { icons: false, includeHidden: true }))
  assert.equal(all.things[0].inkMap, undefined)
  assert.equal(all.things[3].color, '#FF3800')
  assert.throws(() => change(doc, remap([rows[0], rows[0]])))
  assert.throws(() => change(doc, cmd({ action: 'apply', scope: 'selection', colors: ['#f30'] })))
})
test('Palette edits preserve worksheets, chart styles, diagram geometry, symbol links and artboards', () => {
  const graph = {
    id: 'graph',
    kind: 'chart',
    x: 400,
    y: 220,
    w: 250,
    h: 200,
    chart: {
      type: 'scientific',
      style: { tones: [{ marker: 'square' }] },
      plot: {
        title: 'X',
        series: [
          {
            name: 'Series 1',
            shape: 'line',
            points: [
              [0, 1],
              [1, 2],
            ],
          },
          { name: 'Series 2', shape: 'points', points: [[0, 1]] },
        ],
      },
    },
  }
  const d = E.validate({ ...doc, things: [...doc.things, graph] })
  const entries = ['#8851af', '#0a7f64']
  const out = change(
    d,
    cmd({ action: 'save', colors: entries }),
    cmd({ action: 'save', colors: entries }),
    cmd({ action: 'apply', target: 'graph', colors: entries }),
    { op: 'diagram', options: { preset: 'vision' } },
  )
  assert.equal(out.swatches.length, 2)
  const c = out.things.find((o) => o.id === 'graph').chart
  assert.deepEqual(c.plot, d.things.at(-1).chart.plot)
  assert.equal(c.style.tones[0].marker, 'square')
  assert.deepEqual(
    c.style.tones.map((v) => v.color.toLowerCase()),
    entries,
  )
  const recolored = change(out, cmd({ action: 'apply', target: 'diagram', colors: entries }))
  assert.equal(recolored.things.at(-1).diagram.steps[0].color.toLowerCase(), entries[0])
  const more = change(doc, { op: 'artboard', options: { action: 'duplicate', id: 'two' } })
  const project = change(more, remap([{ from: '#228c9f', to: '#bb00cc' }], { scope: 'project' }))
  assert.equal(A.Artboards.items(project).filter((o) => o.inkMap).length, 2)
  const linked = change(
    doc,
    { op: 'symbol', ids: ['cell'], options: { action: 'create', id: 'linked', name: 'Cell' } },
    { op: 'symbol', options: { action: 'place', id: 'linked', x: 510, y: 230 } },
  )
  const paired = change(
    linked,
    cmd({ action: 'map', mappings: [{ from: '#228c9f', to: '#bb00cc' }] }, ['cell']),
  )
  assert.equal(paired.things.filter((o) => o.inkMap).length, 2)
})
test('MCP can inspect, propose, apply and exchange named colors', async () => {
  const api = service(E, memory(), 'http://127.0.0.1:4173')
  const listed = await api.execute('palette_file', {})
  assert.equal(listed.formats.ase, 'Adobe Swatch Exchange')
  const byKey = await api.execute('inspect_colors', { key: 'tc' })
  assert.ok(byKey.colors.some((v) => v.color === '#228C9F'))
  const created = await api.execute('import_figure', { project: doc })
  const info = await api.execute('inspect_colors', {
    id: created.id,
    ids: ['cell'],
    transform: { method: 'gray' },
  })
  assert.equal(info.suggested.op, 'palette')
  assert.ok(info.suggested.options.mappings.length)
  const changed = await api.execute('edit_figure', { id: created.id, commands: [info.suggested] })
  const key = await api.execute('inspect_artwork', { id: changed.id, object: 'cell' })
  assert.notEqual(key.slots[0].stroke, '#228c9f')
  assert.equal((await api.read(created.id)).doc.things[0].inkMap, undefined)
  if (E.graphics.png)
    assert.ok((await api.execute('inspect_colors', { id: changed.id, sample: 5 })).sampled.length)
  const export1 = await api.execute('palette_file', { generate: { mode: 'square' }, export: 'ase' })
  const imported = await api.execute('palette_file', { import: export1.file })
  assert.deepEqual(imported.colors, export1.colors)
  assert.equal(
    (await api.execute('palette_file', { colors: ['#000', { color: '#fff' }] })).details[0].contrast,
    21,
  )
  await assert.rejects(api.execute('palette_file', { colors: [{ color: '#abc', bad: true }] }))
  await assert.rejects(api.execute('inspect_colors', { id: created.id, ids: ['oops'] }))
})
