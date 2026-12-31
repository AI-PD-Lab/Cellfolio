import assert from 'node:assert/strict'
import test from 'node:test'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
import { readSession } from '../scripts/session.mjs'
import { componentCif } from './component-fixture.mjs'
import { pyFixture, cxFixture, asFile } from './session-fixtures.mjs'

const A = E.author,
  P = A.ProteinArt
const source = componentCif(),
  data = P.parse(source)
const ids = [1, 2, 3, 4],
  drawing = P.sketch(data, null, ids)
const paper = { name: 'Component test', w: 720, h: 540, things: [] }
const edit = (doc, options, id) =>
  A.edit(doc, [{ op: 'protein', options, ...(id ? { ids: [id] } : {}) }]).doc
const place = (values = {}, retain = true) =>
  edit(paper, { text: source, components: ids, values, retain, id: 'art' })

test('Components are opt-in. The inspector reports count, code and chain but no coordinates', () => {
  const info = P.preview(source)
  assert.deepEqual(
    info.components.map((c) => [c.kind, c.points, c.links]),
    [
      ['group', 7, 7],
      ['group', 7, 7],
      ['single', 1, 0],
      ['water', 1, 0],
    ],
  )
  assert.doesNotMatch(JSON.stringify(info), /label_atom|xyz|atom_site|C0|223/)
  assert.equal(P.sketch(data).components, undefined)
  const layer = edit(paper, { text: source }).things[0]
  assert.doesNotMatch(JSON.stringify(layer), /DOT|HOH|components|atom_site/)
  const sparse = P.parse(componentCif({ links: false }))
  assert.deepEqual(
    sparse.components.map((g) => g.bonds.length),
    [0, 0, 0, 0],
  )
  assert.equal(P.sketch(sparse, ['A'], [2]).components[0].chain, 'B')
  assert.equal(P.parse(componentCif({ model: 12 })).components.length, 4)
  assert.throws(() => P.sketch(data, null, [0]), /listed/)
  assert.throws(() => P.sketch(data, null, [2, 2]), /once/)
  assert.throws(() => P.sketch(data, null, [5]), /listed/)
})
test('PDB direct links ignore duplicate rows, other components, hydrogen, alternate locations and other models', () => {
  const atom = (n, name, code, id, element, alt = ' ') =>
    (code === 'GLY' ? 'ATOM  ' : 'HETATM') +
    String(n).padStart(5) +
    ' ' +
    name.padStart(4) +
    alt +
    code.padStart(3) +
    ' B' +
    String(id).padStart(4) +
    '    ' +
    [n * 1.25, 2, 3].map((x) => x.toFixed(3).padStart(8)).join('') +
    ' '.repeat(22) +
    element.padStart(2)
  const rows = [atom(1, 'CA', 'GLY', 1, 'C'), atom(2, 'CA', 'GLY', 2, 'C'), atom(3, 'CA', 'GLY', 3, 'C')]
  const text = [
    'MODEL        1',
    ...rows,
    'TER',
    atom(4, 'O', 'HOH', 66, 'O'),
    atom(5, 'O1', 'DOT', 33, 'O'),
    atom(6, 'C1', 'DOT', 33, 'C'),
    atom(7, 'N1', 'DOT', 33, 'N', 'B'),
    atom(8, 'H1', 'DOT', 33, 'H'),
    'ENDMDL',
    'MODEL        2',
    ...rows,
    atom(9, 'ZN', 'ZN', 41, 'ZN'),
    'ENDMDL',
    'CONECT    5    2    6    4    8',
    'CONECT    6    5    7',
    'END',
  ].join('\n')
  const p = P.parse(text)
  assert.deepEqual(
    p.components.map((c) => c.code),
    ['DOT', 'HOH'],
  )
  assert.deepEqual(p.components[0].elements, ['O', 'C'])
  assert.deepEqual(p.components[0].bonds, [[0, 1]])
  assert.deepEqual(
    P.parse(text, 2).components.map((c) => c.code),
    ['ZN'],
  )
})
test('Explicit session links survive the camera and multiple objects. Named selections intersect both endpoints', async () => {
  const p = (options = {}) => asFile('drawing.pse', pyFixture({ markers: true, ...options }))
  const c = asFile('view.cxs', cxFixture({ components: true, lz4: true }))
  for (const input of [p(), p({ binary: false }), p({ gzip: true }), c]) {
    const { data } = await readSession(input)
    const { components } = data
    assert.equal(components.length, 1)
    assert.deepEqual(components[0].elements, ['O', 'C', 'C'])
    assert.deepEqual(components[0].bonds, [
      [0, 1],
      [1, 2],
    ])
    assert.deepEqual(components[0].points[0], [5, -3, 0])
    assert.deepEqual((await readSession(input, { view: false })).data.components[0].points[0], [3, 5, 0])
  }
  assert.equal((await readSession(p(), { item: 2 })).data.components, undefined)
  const partial = (await readSession(p(), { item: 3 })).data.components
  assert.deepEqual(partial[0].bonds, [[0, 1]])
  assert.equal(partial[0].elements.length, 2)
  const mixed = (await readSession(p({ extra: true }))).data.components
  assert.deepEqual(
    mixed.map((g) => [g.chain, g.bonds.length]),
    [
      ['A', 2],
      ['A_2', 2],
    ],
  )
})
test('Independent size, color, depth and five marker styles export as vector art, including the fixed drawing', async () => {
  for (const [j, style] of Object.keys(P.components.looks).entries()) {
    const values = {
      style: 'cartoon',
      componentLayer: 'depth',
      yaw: 57 + j * 11,
      pitch: 52,
      perspective: 0.8,
      fit: 1,
      components: [
        { id: 1, size: 3, style, color: '#45c36b' },
        { id: 2, hidden: true },
        { id: 3, style: 'ring' },
      ],
    }
    const doc = place(values)
    const t = doc.things[0].trace
    assert.deepEqual(E.validate(JSON.parse(JSON.stringify(doc))), doc)
    const marks = t.illustration.marks
    assert.ok(marks.every((m) => m.slice(4).every((n) => Number.isFinite(n) && n >= 0 && n <= 256)))
    assert.ok(marks.some((m) => m[0] < t.segments.length))
    assert.equal(marks.filter((m) => m[1] === 'link').length, ['ball', 'sticks'].includes(style) ? 14 : 0)
    assert.ok(P.markup(t).includes('#45c36b'))
    const saved = edit(doc, { action: 'update', values: { yaw: 130, componentLayer: 'front' } }, 'art')
    const turn = saved.things[0].trace
    assert.ok(turn.illustration.marks.every((m) => m[0] === turn.segments.length))
    assert.notDeepEqual(turn.illustration.marks, t.illustration.marks)
    const svg = await E.graphics().svg(saved)
    assert.match(svg, /<circle/)
    assert.doesNotMatch(svg, /NaN|undefined|<image|data-component-focus|HETATM|DOT/)
    const fixed = edit(saved, { action: 'fix' }, 'art')
    assert.equal(P.markup(fixed.things[0].trace), P.markup(turn))
    assert.doesNotMatch(JSON.stringify(fixed.things[0].trace), /xyz|drawing|DOT|HOH|atom_site/)
    assert.deepEqual(E.validate(JSON.parse(JSON.stringify(fixed))), fixed)
  }
  const png = await E.graphics().png(place({ style: 'ribbon' }), { width: 440 })
  assert.ok(png.bytes.length > 3000)
})
test('Malformed vector markers, missing IDs, invalid overrides and oversized drawings fail before insertion', () => {
  for (const bad of [
    { id: 10 },
    { id: 1, size: 0 },
    { id: 1, color: 'red' },
    { id: 1, style: '__proto__' },
    { id: 1, href: 'x' },
    { id: 2, hidden: 1 },
  ]) {
    assert.throws(() => P.project(drawing, { components: [bad] }))
  }
  assert.throws(() => P.project(drawing, { componentLayer: 'under' }))
  const doc = place()
  for (const breakIt of [
    (t) => (t.drawing.components[0].xyz[0] = 1100),
    (t) => (t.drawing.components[0].code = '"><g'),
    (t) => (t.drawing.components[0].elements = ['O']),
    (t) => t.drawing.components[0].bonds.push([0, 44]),
    (t) => (t.illustration.marks[0][0] = 200000),
    (t) => (t.illustration.marks[0][1] = '" onload="'),
    (t) => (t.illustration.marks[0][2] = 'red'),
    (t) => (t.illustration.marks[0][3] = 22),
    (t) => (t.illustration.marks[0][4] = -2),
  ]) {
    const bad = structuredClone(doc)
    breakIt(bad.things[0].trace)
    assert.throws(() => E.validate(bad))
  }
  const large = P.components.collect()
  for (let n = 0; n < 550; n++)
    large.atom({ code: 'HOH', chain: 'A', id: String(n), label: 'O', symbol: 'O', point: [1, 2, 3] })
  large.atom({ code: 'DOT', chain: 'B', id: '1', label: 'C', symbol: 'C', point: [2, 3, 0] })
  const list = large.finish()
  assert.ok(list.componentLimit)
  assert.equal(list.components.length, 512)
  assert.equal(list.components[0].code, 'DOT')
})
test('Local MCP reports groups and draws and revises only selected components', async () => {
  const store = new Map()
  const a = service(
    E,
    {
      write: async (r) => store.set(r.id, structuredClone(r)),
      read: async (k) => structuredClone(store.get(k)),
    },
    'http://127.0.0.1:4173',
  )
  const file = asFile('view.cxs', cxFixture({ components: true }))
  const description = await a.execute('inspect_protein', { file })
  assert.equal(description.components[0].links, 2)
  assert.doesNotMatch(JSON.stringify(description), /xyz|bonds|points":\[/)
  const { id, selection } = await a.execute('import_protein', {
    file,
    components: [1],
    values: { components: [{ id: 1, style: 'dot' }] },
  })
  const object = selection[0]
  const read = () => a.execute('inspect_protein', { id, object })
  assert.deepEqual((await read()).components, description.components)
  const revised = await a.execute('edit_figure', {
    id,
    commands: [
      {
        op: 'protein',
        ids: [object],
        options: {
          action: 'update',
          values: { componentLayer: 'depth', components: [{ id: 1, style: 'sticks', size: 1.75 }] },
        },
      },
    ],
  })
  assert.equal((await read()).values.components[0].style, 'dot')
  const layer = await a.execute('inspect_protein', { id: revised.id, object })
  assert.equal(layer.values.components[0].style, 'sticks')
  assert.equal(layer.values.components[0].size, 1.75)
  assert.equal(layer.values.componentLayer, 'depth')
  assert.doesNotMatch(JSON.stringify(layer), /xyz|bonds|points":\[/)
  await assert.rejects(a.execute('import_protein', { file, components: [2] }))
  assert.equal(store.size, 2)
})
