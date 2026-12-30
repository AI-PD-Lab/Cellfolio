import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
import { Molecule } from '../public/openchemlib.js'
const A = E.author,
  C = A.Chemistry,
  F = A.ChemicalFiles
const raw = (k) => readFileSync(new URL('../public/' + k, import.meta.url), 'utf8')
const check = vm.runInThisContext('(()=>{' + raw('chem-engine.js') + ';return chemicalAnalysis})()')
const analyze = (job) => check(C, Molecule, job)
const smiles = (text, opts) => analyze({ type: 'smiles', text, ...opts })
const paper = { name: 'Drawings', w: 880, h: 690, things: [] }
const op = (options, ids) => ({ op: 'chemical', options, ids })
const place = (chemical, options) => A.edit(paper, [op({ chemical, id: 'compound', ...options })]).doc
const sample = 'CC(=O)N[C@H](CO)C(O)=O'
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
test('Pinned offline module is byte-for-byte identical to the licensed upstream distribution', () => {
  assert.equal(
    raw('openchemlib.js'),
    readFileSync(new URL('../node_modules/openchemlib/dist/openchemlib.js', import.meta.url), 'utf8'),
  )
  assert.match(raw('openchemlib-license.txt'), /BSD-3-Clause/)
})
test('Formula, exact mass and charge are computed from the current atom and bond graph', () => {
  const a = smiles('CCO')
  assert.equal(a.properties.formula, 'C2H6O')
  assert.ok(Math.abs(a.properties.exactMass - 46.041865) < 0.00001)
  assert.ok(Math.abs(a.properties.molarMass - 46.069) < 0.002)
  assert.equal(a.properties.charge, 0)
  const c = a.chemical
  c.atoms.find((x) => x.element === 'O').element = 'N'
  assert.equal(analyze({ type: 'graph', chemical: c }).properties.formula, 'C2H7N')
  const ion = smiles('[13CH3][O-]')
  assert.equal(ion.properties.charge, -1)
  assert.equal(ion.chemical.atoms.find((a) => a.element === 'C').isotope, 13)
  assert.equal(smiles('C(C)(C)(C)(C)C').valid, false)
  assert.throws(() => smiles('C(C)(C)(C)(C)C', { format: 'mol3' }), /valence/)
})
test('Restyling and repositioning preserve stereochemistry and atom paint, including explicit H reordering', () => {
  for (const text of [
    'N[C@](F)(Br)I',
    'C[C@@H](O)Cl',
    'C/C=C/C',
    'c1cc[nH]c1',
    '[15NH2]',
    '[2H]O',
    '[NH4+].[Cl-]',
    sample,
  ]) {
    const { chemical, properties } = smiles(text)
    for (const action of ['expand', 'clean', 'condense']) {
      const v = analyze({ type: 'graph', chemical, action })
      assert.equal(v.properties.smiles, properties.smiles)
      assert.equal(v.properties.formula, properties.formula)
    }
    const mirror = analyze({ type: 'graph', chemical: C.transform(chemical, 30, true) })
    assert.equal(mirror.properties.smiles, properties.smiles)
  }
  const g = smiles('CO', { action: 'expand' }).chemical
  g.atoms.find((a) => a.element === 'O').color = '#885555'
  const c = analyze({ type: 'graph', chemical: g, action: 'clean' })
  assert.equal(c.chemical.atoms.find((a) => a.element === 'O').color, '#885555')
  const h = analyze({ type: 'graph', chemical: g, action: 'condense' })
  assert.equal(h.chemical.atoms.length, 2)
})
test('Aromatic ring patterns, component splits and bond directions have unambiguous definitions', () => {
  let benzene = C.ring(6)
  benzene.bonds.forEach((b) => (b.type = 'aromatic'))
  const a = analyze({ type: 'graph', chemical: benzene })
  assert.equal(a.properties.formula, 'C6H6')
  assert.equal(a.properties.smiles, 'c1ccccc1')
  assert.equal(a.chemical.bonds.filter((b) => b.type === 'double').length, 3)
  assert.match(a.notes[0], /alternating/)
  assert.throws(
    () => analyze({ type: 'graph', chemical: { ...benzene, bonds: benzene.bonds.slice(1) } }),
    /explicit/,
  )
  const pair = smiles('CCO.C#N').chemical
  const components = C.fragments(pair)
  assert.equal(components.length, 2)
  assert.equal(C.subset(pair, components[1]).bonds[0].type, 'triple')
  const c = F.prepare(
    {
      type: 'cdxml',
      text: '<CDXML><page><fragment><n id="2" p="1 3"/><n id="4" p="1 18" Element="7"/><b B="4" E="2" Display="WedgedHashEnd"/></fragment></page></CDXML>',
    },
    DOM,
  )
  assert.deepEqual(c.chemical.bonds, [{ from: 0, to: 1, type: 'down' }])
  assert.equal(c.chemical.atoms[1].element, 'N')
})
import { DOMParser as DOM } from '@xmldom/xmldom'
test('Two-direction exchange in six chemical file formats preserves isomeric identity', async () => {
  for (const text of [sample, '[13CH3][O-].[Na+]', 'C/C=C/C', '[15NH2]', 'c1ccncc1']) {
    const a = smiles(text)
    for (const format of F.types) {
      const req = F.prepare({ type: 'graph', chemical: a.chemical, format, name: 'Drawing' })
      const file = F.finish(analyze(req), req)
      const converted = F.prepare({ type: format, bytes: file.bytes, text: file.text }, DOM)
      const b = analyze(converted)
      assert.equal(b.properties.smiles, a.properties.smiles, text + ' in ' + format)
      assert.equal(b.properties.formula, a.properties.formula)
    }
  }
  const relative = smiles('N[C@](F)(Br)I', { format: 'mol' }).text.replace('  1  0  0  0', '  0  0  0  0')
  const v = analyze({ type: 'mol', text: relative, format: 'mol3' })
  assert.ok(v.chemical.atoms.some((a) => a.stereo))
  assert.equal(v.properties.smiles, '')
  assert.match(v.text, /STERAC/)
  assert.throws(() => analyze({ type: 'graph', chemical: v.chemical, format: 'smiles' }), /V3000/)
})
test('Multi-record structures, page selection, unsupported drawing objects and malformed files', async () => {
  const mol = (text, name) => smiles(text, { format: 'sdf', name }).text
  const sdf =
    mol('CCO', 'Ethanol').replace('$$$$', () => '> <Notes>\nUntouched\n\n$$$$') + mol('CC', 'Ethane')
  const job = F.prepare({ type: 'sdf', text: sdf, record: 2 })
  assert.equal(job.title, 'Ethane')
  assert.equal(job.records, 2)
  assert.equal(analyze(job).properties.formula, 'C2H6')
  assert.equal(F.prepare({ type: 'smiles', text: 'O Water\nCCO Ethanol', record: 2 }).title, 'Ethanol')
  const xml =
    '<CDXML><page><fragment><n id="2" p="55 1" Element="8"/></fragment></page><page><fragment><n id="3" p="5 6" Element="6"/></fragment><t>ignored</t></page></CDXML>'
  const r = F.prepare({ type: 'cdxml', text: xml, record: 2 }, DOM)
  assert.equal(r.records, 2)
  assert.equal(r.chemical.atoms[0].element, 'C')
  assert.match(r.notes.join(), /annotations/)
  for (const text of [
    xml.replace('id="2"', 'id="2" NodeType="GenericNickname"'),
    xml.replace('55 1', 'bad'),
    '<bad/>',
    '<!DOCTYPE x [<!ENTITY hi "untrusted">]>' + xml,
  ]) {
    assert.throws(() => F.prepare({ type: 'cdxml', text }, DOM))
  }
  const block = F.finish(smiles('CO'), { format: 'cdx' }).bytes
  assert.throws(() => F.prepare({ type: 'cdx', bytes: block.slice(0, -8) }))
  assert.throws(() => F.prepare({ type: 'sdf', text: sdf, record: 3 }))
  assert.throws(() => F.prepare({ type: 'mol', text: 'invalid' }))
  assert.throws(() => smiles('http://example.test/'))
  for (const bad of ['CC(', 'CC()', 'C[C', 'C([])', 'C(CCC']) assert.throws(() => smiles(bad))
  await assert.rejects(E.chemistry({ type: 'smiles', text: 'CCO' }, AbortSignal.abort()), /Cancel/)
})
test('All looks yield native editable drawing layers, inline vector SVG and no rasterized labels', async () => {
  for (const look of Object.keys(C.looks)) {
    const chemical = smiles(sample, { style: { look } }).chemical
    const d = place(chemical, { name: 'Custom', x: 10, y: 15, w: 240 })
    const o = d.things[0]
    assert.equal(o.chemical.style.look, look)
    assert.equal(o.src, undefined)
    const svg = await E.graphics().svg(d)
    assert.match(svg, /<text /)
    assert.doesNotMatch(svg, /undefined|NaN|data:image|<image|Infinity/)
    const q = A.edit(d, [op({ action: 'update', style: { look: 'journal' } }, ['compound'])]).doc
    assert.equal(q.things[0].chemical.style.look, 'journal')
    assert.deepEqual(q.things[0].chemical.atoms, chemical.atoms)
    assert.equal(q.things[0].x + q.things[0].w / 2, o.x + o.w / 2)
    assert.doesNotMatch(
      await E.graphics().svg(E.validate({ ...q, things: [{ ...q.things[0], flip: true }] })),
      /NaN|scale\(-1/,
    )
    if (look === 'element') {
      assert.ok((await E.graphics().png(d, { width: 500 })).bytes.length > 700)
      const { report } = await E.writeAffinity(d)
      assert.equal(report.totals.images, 0)
      assert.ok(report.totals.labels && report.totals.curves)
    }
  }
})
test('Validation rejects bad colors, unsafe labels, unsupported atoms, dangling bonds and fake sources', () => {
  const chemical = smiles('CO').chemical
  for (const a of [
    { x: Infinity },
    { element: '<img>' },
    { charge: 12 },
    { highlight: 'url(url)' },
    { isotope: -1 },
    { h: 1.5 },
  ]) {
    assert.throws(() => place({ ...chemical, atoms: [{ ...chemical.atoms[0], ...a }, chemical.atoms[1]] }))
  }
  for (const bond of [
    { from: 0, to: 0 },
    { from: 0, to: 2 },
    { from: 1, to: 0, type: 'bad' },
    { from: 1, to: 0, color: '#fff' },
  ]) {
    assert.throws(() => place({ ...chemical, bonds: [bond] }))
  }
  assert.throws(() => place({ ...chemical, bonds: [...chemical.bonds, ...chemical.bonds] }))
  const o = place(chemical).things[0]
  assert.throws(() => E.validate({ ...paper, things: [{ ...o, src: 'data:image/png;base64,QQ==' }] }))
  assert.throws(() => C.draw({ ...chemical, style: { ink: '#000000" onclick="bad' } }))
})
test('MCP creation, revision, inspection and binary resource export are offline and preserve history', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => {
    throw Error('Network access is not needed.')
  })
  const api = service(E, memory(), 'http://127.0.0.1:4173')
  const guide = await api.execute('chemical_guide', {})
  assert.equal(guide.limits.atoms, 512)
  const args = { type: 'smiles', text: sample, box: { x: 23, y: 51, id: 'compound' } }
  const dry = await api.execute('draw_chemical', { ...args, dryRun: true })
  assert.equal(dry.id, undefined)
  const first = await api.execute('draw_chemical', args)
  const next = await api.execute('draw_chemical', {
    id: first.id,
    object: 'compound',
    action: 'clean',
    style: { look: 'journal' },
  })
  assert.notEqual(first.id, next.id)
  for (const [id, look] of [
    [first.id, 'element'],
    [next.id, 'journal'],
  ]) {
    const v = await api.execute('inspect_chemical', { id, object: 'compound', svg: true })
    assert.equal(v.chemical.style.look, look)
    assert.match(v.svg, /<path/)
  }
  const reply = await api.rpc({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name: 'export_chemical', arguments: { id: first.id, object: 'compound', format: 'cdx' } },
  })
  const file = reply.result.content.find((r) => r.type === 'resource').resource
  const q = await api.execute('inspect_chemical', { type: 'cdx', bytes: file.blob })
  assert.equal(q.properties.smiles, first.structure.properties.smiles)
  const v = await api.execute('export_chemical', { id: first.id, object: 'compound', format: 'svg' })
  assert.equal(v.mimeType, 'image/svg+xml')
  await assert.rejects(api.execute('draw_chemical', { ...args, bytes: 'bad' }))
  await assert.rejects(api.execute('draw_chemical', { type: 'cdx', bytes: 'bad' }))
  await assert.rejects(api.execute('draw_chemical', { type: 'smiles', text: 'C(C)(C)(C)(C)C' }), /valence/)
})

test('The sketcher joins, fuses and moves rings. Removing bonds always renumbers endpoints safely', () => {
  const S = vm.runInThisContext('((Chemistry)=>{' + raw('chem-sketch.js') + ';return ChemSketch})')(C)
  for (const [name, text] of S.presets) assert.ok(smiles(text).valid, name)
  const g = C.normalize(C.ring(6, true))
  const joint = S.stamp(g, { atom: 0 }, g.atoms[0], 5).graph
  assert.equal(joint.atoms.length, 10)
  assert.equal(joint.bonds.length, 11)
  const fused = S.stamp(g, { bond: 0 }, g.atoms[0], 6, true).graph
  const r = analyze({ type: 'graph', chemical: fused })
  assert.equal(r.properties.formula, 'C10H8')
  assert.equal(r.counts.bonds, 11)
  const next = S.move(g, [0], 20, 0)
  assert.equal(next.atoms[0].x, g.atoms[0].x + 20)
  assert.equal(next.atoms[1].x, g.atoms[1].x)
  const z = S.erase(g, [1, 3])
  assert.equal(z.atoms.length, 4)
  assert.ok(z.bonds.every((b) => b.from >= 0 && b.from < 4 && b.to >= 0 && b.to < 4))
  const original = C.normalize(C.ring(6))
  const b = S.insertBond(original, 0, 1, 'up')
  assert.equal(S.insertBond(b, 0, 1, 'up', true).bonds[0].from, 1)
  assert.equal(original.bonds[0].type, 'single')
})
