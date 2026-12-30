import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
import desktopStructures from '../desktop/structures.cjs'
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
const fixture = (n = 135) => {
  const body = []
  for (const m of [1, 2])
    for (const chain of ['blue', 'red'])
      for (let j = 0; j < n; j++) {
        const t = (j / n) * Math.PI * 2,
          r = 14 + 6 * Math.cos(3 * t),
          offset = chain === 'blue' ? 0 : Math.PI
        const x = m * r * Math.cos(t * 2 + offset) + (offset ? 12 : -12),
          y = r * Math.sin(t * 2 + offset),
          z = 5 * Math.sin(3 * t) + 6 * Math.sin(t + offset)
        body.push(
          ['ATOM', "'CA'", chain, 1 + j, '.', x.toFixed(3), y.toFixed(3), z.toFixed(3), m].join(' '),
        )
      }
  return (
    'data_knot\n_test.title\n;short example\nloop_ not real\n;\nloop_\n' +
    [
      'group_PDB',
      'label_atom_id',
      'auth_asym_id',
      'auth_seq_id',
      'label_alt_id',
      'Cartn_x',
      'Cartn_y',
      'Cartn_z',
      'pdbx_PDB_model_num',
    ]
      .map((t) => '_atom_site.' + t)
      .join('\n') +
    '\n' +
    body.join('\n') +
    '\n#\n'
  )
}
const A = E.author,
  P = A.ProteinArt,
  paper = { name: '3D drawings', w: 840, h: 610, things: [] }
const sample = fixture()
const op = (options, ids) => ({ op: 'protein', options, ids })
const place = (opts = {}) => A.edit(paper, [op({ text: sample, id: 'chain', ...opts })]).doc
test('PDB files containing disconnected paths, alternate locations, missing data and multiple models', () => {
  const atom = (i, x, s = ' ') =>
    'ATOM      2  CA ' +
    s +
    'ALA A' +
    String(i).padStart(4) +
    '    ' +
    [x, 1, 2].map((n) => n.toFixed(3).padStart(8)).join('')
  const file = [
    'HEADER    Private annotation',
    'MODEL        1',
    atom(1, 1),
    atom(1, 2),
    atom(2, 4.8),
    atom(3, 5, 'B'),
    atom(7, 25),
    atom(8, 28.8),
    'TER',
    atom(9, 29.3),
    'ENDMDL',
    'MODEL        2',
    atom(1, 11),
    atom(2, 15),
    'ENDMDL',
  ].join('\r\n')
  const parsed = P.parse(file)
  assert.equal(parsed.format, 'PDB')
  assert.deepEqual(parsed.models, [1, 2])
  assert.deepEqual(parsed.chains[0].breaks, [2, 4])
  const t = place({ text: file }).things[0].trace
  assert.equal(t.segments.length, 2)
  assert.equal(JSON.stringify(t).includes('Private annotation'), false)
  assert.equal(JSON.stringify(t).includes('ALA'), false)
  assert.equal(P.preview(file, 2).positions, 2)
})
test('CIF lexical rules and explicit chain selection. Source text does not enter the icon', () => {
  const data = sample.replace("ATOM 'CA' blue", "ATOM\n'CA' blue")
  const p = P.parse(data, 2)
  assert.equal(p.model, 2)
  assert.equal(p.format, 'mmCIF')
  assert.deepEqual(
    p.chains.map((c) => c.key),
    ['blue', 'red'],
  )
  const art = P.sketch(p, ['red'])
  assert.equal(art.chains.length, 1)
  assert.equal(art.chains[0].xyz.length, 405)
  assert.ok(art.chains[0].xyz.every((t) => Number.isInteger(t) && Math.abs(t) <= 1023))
  assert.doesNotMatch(JSON.stringify(art), /atom_site|example|blue|ATOM/)
  assert.throws(() => P.sketch(p, ['cyan']), /missing/)
  assert.throws(
    () => P.parse('data_x\nloop_\n_atom_site.Cartn_x\n_atom_site.Cartn_y\n_atom_site.Cartn_z\n1 2'),
    /incomplete/,
  )
})
test('all views fit their frame and render as vector shapes with a working PNG preview', async () => {
  for (const [i, style] of Object.keys(P.styles).entries()) {
    const d = place({
      values: {
        style,
        pitch: 13 * i,
        roll: 12,
        yaw: 147,
        perspective: 0.71,
        size: 1.75,
        edge: 0.8,
        fit: 1,
      },
    })
    const t = d.things[0].trace
    assert.equal(t.illustration.style, style)
    assert.ok(t.segments.flatMap((s) => s.slice(1)).every((p) => Number.isFinite(p) && p >= 0 && p <= 256))
    const svg = await E.graphics().svg(d)
    assert.doesNotMatch(svg, /NaN|undefined|atom_site|<image|data:image/)
    assert.match(svg, /<path/)
    const png = await E.graphics().png(d, { width: 448 })
    assert.ok(png.bytes.length > 2000)
    assert.deepEqual(E.validate(JSON.parse(JSON.stringify(d))), d)
  }
})
test('view changes, individual chain width, shading, fixed projection and name stability', () => {
  const d = place({ name: 'Design', pdbCode: 'pdb_00001ABC' })
  const { doc: r } = A.edit(d, [
    op(
      {
        action: 'update',
        values: {
          yaw: 45,
          chains: [
            { key: 'red', hidden: true },
            { key: 'blue', color: '#0066cc', size: 1.8 },
          ],
          depth: 0,
        },
      },
      ['chain'],
    ),
  ])
  const t = r.things[0].trace
  assert.equal(t.segments.length, 134)
  assert.equal(t.segments[0][0], '#0066cc')
  assert.equal(d.things[0].iconName, 'Design')
  assert.equal(r.things[0].pdbCode, 'PDB_00001ABC')
  assert.ok(t.illustration.widths[0] > t.width)
  const fixed = A.edit(r, [op({ action: 'fix' }, ['chain'])]).doc
  assert.equal(fixed.things[0].trace.view, undefined)
  assert.doesNotMatch(JSON.stringify(fixed), /blue|red|xyz|atom_site/)
  assert.equal(P.markup(t), P.markup(fixed.things[0].trace))
  assert.throws(() => A.edit(fixed, [op({ action: 'update', values: {} }, ['chain'])]), /editable/)
})
test('guard view settings and saved vector styles against invalid markup', () => {
  const d = place()
  for (const v of [
    { bad: 1 },
    { yaw: 8888 },
    { style: '__proto__' },
    { ink: 'url(x)' },
    { chains: [{ key: 'a' }] },
    { chains: [{ key: 'blue', color: 'none' }] },
  ])
    assert.throws(() => P.style(v, d.things[0].trace.drawing))
  for (const change of [
    (t) => (t.illustration.ink = 'a"'),
    (t) => t.illustration.widths.push(1),
    (t) => (t.drawing.chains[0].xyz[0] = 1e6),
    (t) => (t.drawing.chains[0].key = 'untrusted<'),
    (t) => (t.segments[0][0] = '#1c23"4'),
  ]) {
    const next = structuredClone(d)
    change(next.things[0].trace)
    assert.throws(() => E.validate(next))
  }
  assert.ok(!P.validCode('PDB_11111111/../../'))
  assert.ok(!P.validCode('https://files.rcsb.org/'))
})
test('MCP never returns a coordinate payload in inspection. PDB download uses a fixed origin for both clients', async (t) => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, settings) => {
    calls.push([String(url), settings.redirect])
    return new Response(sample)
  })
  const api = service(E, memory(), 'http://127.0.0.1:4173')
  const g = await api.execute('protein_guide', {})
  assert.equal(g.styles.tube, 'Tube')
  const direct = await api.execute('inspect_protein', { text: sample })
  assert.equal(direct.positions, 270)
  const online = await api.execute('import_protein', { code: '1XYZ', inspectOnly: true })
  assert.deepEqual(online.chains, direct.chains)
  await assert.rejects(api.execute('import_protein', { code: 'file:///tmp/test' }))
  const { id, selection } = await api.execute('import_protein', {
    code: 'pdb_00001xyz',
    model: 2,
    values: { style: 'cloud' },
  })
  const object = selection[0]
  const read = await api.execute('inspect_protein', { id, object })
  assert.ok(read.editable)
  assert.equal(read.model, 2)
  assert.equal(read.values.style, 'cloud')
  assert.doesNotMatch(JSON.stringify(read), /xyz|atom_site|data:image/)
  const doc = await api.execute('get_figure', { id })
  assert.doesNotMatch(JSON.stringify(doc.objects), /xyz|atom_site|data:image/)
  const file = await api.execute('export_figure', { id, object, format: 'image' })
  assert.match(file.resource.text, /<path/)
  assert.doesNotMatch(file.resource.text, /xyz|atom_site/)
  const local = await desktopStructures.structures(
    new Request('cellfolio://app/api/structure?format=cif&pdb=1XYZ'),
  )
  assert.equal((await local.json()).data, sample)
  assert.deepEqual(
    calls,
    ['1xyz', 'pdb_00001xyz', '1xyz'].map((code) => [
      'https://files.rcsb.org/download/' + code + '.cif',
      'error',
    ]),
  )
})
