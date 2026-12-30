import assert from 'node:assert/strict'
import test from 'node:test'
import { engine as E, read, catalog } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
const A = E.author,
  P = A.ProteinArt
const empty = { name: 'Trial', w: 850, h: 680, things: [] }
test('all included structures have local artwork, stable totals, annotations and project round trips', () => {
  const files = read('desktop/structure-sources.tsv').trim().split('\n').slice(1)
  assert.equal(P.index().length, 169)
  assert.equal(P.index().length, files.length)
  assert.deepEqual(P.index().sort(), read('desktop/accessions.txt').trim().split(/\s+/).sort())
  let positions = 0
  for (const row of files) {
    const [code, model, chains, count, h, e, digest] = row.split('\t')
    assert.ok(catalog.some((o) => o.id === 'p' + code))
    assert.ok(P.inLibrary(code.toLowerCase()))
    assert.match(digest, /^[0-9a-f]{64}$/)
    const source = P.bundled(code)
    const meta = P.describe(source)
    assert.equal(source.model, +model)
    assert.equal(source.chains.length, +chains)
    assert.equal(meta.positions, +count)
    positions += meta.positions
    for (const [k, total] of [
      ['helix', h],
      ['sheet', e],
    ])
      assert.equal(
        meta.chains.reduce((n, c) => n + (c[k] || 0), 0),
        +total,
      )
    assert.doesNotMatch(JSON.stringify(meta), /"(?:xyz|points|secondary)"|atom_site/)
    const trace = P.project(P.sketch(source))
    const project = E.validate({
      ...empty,
      things: [{ id: 'pdb', kind: 'image', w: 260, h: 260, x: 40, y: 40, pdbCode: code, trace }],
    })
    assert.equal(project.things[0].trace.segments.length, trace.segments.length)
  }
  assert.equal(positions, 106037)
  assert.equal(
    P.bundled('PDB_00001UBQ').chains[0].secondary,
    'EEEEEEE..EEEEEEEE.....HHHHHHHHHHHH.....EEEEEE..EEE.....HHHH....EEEEEEEEE....',
  )
  assert.throws(() => P.bundled('1UBQ', 2), /one model/)
  assert.throws(() => P.bundled('__proto__'), /included/)
})
test('PDB HELIX and SHEET inclusive ranges, insertion codes and equal positions on other chains', () => {
  const atom = (chain, num, ins, i) =>
    'ATOM      1  CA  ALA ' +
    chain +
    String(num).padStart(4) +
    ins +
    '   ' +
    [i * 3, 0, 1].map((n) => n.toFixed(3).padStart(8)).join('')
  const entries = [
    [1, ' '],
    [2, ' '],
    [2, 'A'],
    [2, 'B'],
    [3, ' '],
    [4, ' '],
    [5, ' '],
    [6, ' '],
  ]
  const file = [
    'HELIX    1   1 ALA A    2A ALA A    3  1',
    'SHEET    1   A 1 ALA A   4  ALA A   5  0',
    ...['A', 'B'].flatMap((chain) => entries.map(([n, ins], i) => atom(chain, n, ins, i))),
  ].join('\n')
  const parsed = P.parse(file)
  assert.equal(parsed.chains[0].secondary, '..HHHEE.')
  assert.equal(parsed.chains[1].secondary, undefined)
  const drawing = P.sketch(parsed)
  assert.doesNotMatch(JSON.stringify(drawing), /ALA|HELIX|SHEET|2A|label_seq/)
  for (const bad of ['....', '<script>', 42, ['E']])
    assert.throws(
      () => P.project({ ...drawing, chains: [{ ...drawing.chains[0], secondary: bad }] }),
      /secondary/,
    )
})
test('CIF scalar and loop declarations support author or label numbering and ignore other records', () => {
  const source =
    'data_test\n_struct_conf.conf_type_id HELX_P\n_struct_conf.beg_label_asym_id Z\n_struct_conf.beg_label_seq_id 2\n_struct_conf.end_label_asym_id Z\n_struct_conf.end_label_seq_id 4\n#\nloop_\n' +
    [
      'group_PDB',
      'label_atom_id',
      'label_asym_id',
      'label_seq_id',
      'auth_asym_id',
      'auth_seq_id',
      'Cartn_x',
      'Cartn_y',
      'Cartn_z',
    ]
      .map((k) => '_atom_site.' + k)
      .join('\n') +
    '\n' +
    Array.from({ length: 8 }, (_, i) => 'ATOM CA Z ' + (i + 1) + ' A ' + (20 + i) + ' ' + i + ' 2 3').join(
      '\n',
    ) +
    '\n#\nloop_\n' +
    ['beg_auth_asym_id', 'beg_auth_seq_id', 'end_auth_asym_id', 'end_auth_seq_id']
      .map((k) => '_struct_sheet_range.' + k)
      .join('\n') +
    '\nA 25 A 27\n#\n'
  const trace = P.parse(source)
  assert.equal(trace.chains[0].key, 'A')
  assert.equal(trace.chains[0].secondary, '.HHH.EEE')
  assert.deepEqual(P.preview(source).chains, [{ key: 'A', positions: 8, paths: 1, helix: 3, sheet: 3 }])
})
test('MCP can turn a catalog layer into a styled protein in place without any archive requests', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => {
    throw Error('Network forbidden')
  })
  const entries = new Map()
  const api = service(
    E,
    {
      write: async (r) => entries.set(r.id, structuredClone(r)),
      read: async (k) => structuredClone(entries.get(k)),
    },
    'http://127.0.0.1:4173',
  )
  const code = '4HHB'
  const meta = await api.execute('inspect_protein', { code })
  assert.equal(meta.chains.length, 4)
  assert.equal(meta.format, 'Cellfolio library')
  const preview = await api.execute('import_protein', { code: 'PDB_00004HHB', inspectOnly: true })
  assert.deepEqual(preview.chains, meta.chains)
  const placed = await api.execute('import_protein', {
    code,
    include: ['A'],
    values: { style: 'beads', yaw: 62 },
    preview: true,
  })
  assert.equal(placed.structureSource, 'library')
  assert.match(placed.preview, /^data:image\/png/)
  const before = await api.execute('edit_figure', {
    commands: [{ op: 'icon', options: { key: 'p1UBQ', id: 'ubiquitin', x: 20, y: 31, w: 121 } }],
  })
  assert.ok((await api.execute('inspect_protein', { id: before.id, object: 'ubiquitin' })).editable)
  const child = await api.execute('edit_figure', {
    id: before.id,
    commands: [{ op: 'protein', ids: ['ubiquitin'], options: { action: 'update', values: { yaw: 45 } } }],
  })
  const a = entries.get(before.id).doc.things[0],
    b = entries.get(child.id).doc.things[0]
  assert.equal(a.kind, 'icon')
  assert.equal(b.kind, 'image')
  assert.deepEqual([a.id, a.x, a.y, a.w, a.h], [b.id, b.x, b.y, b.w, b.h])
  assert.equal(b.trace.view.yaw, 45)
  assert.equal(b.pdbCode, '1UBQ')
  assert.equal(b.iconName, 'Ubiquitin')
  await assert.rejects(api.execute('import_protein', { code: '1XYZ', source: 'library' }), /included/)
  assert.equal(fetch.mock.callCount(), 0)
})
