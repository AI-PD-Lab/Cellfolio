import assert from 'node:assert/strict'
import test from 'node:test'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
import { componentCif } from './component-fixture.mjs'
const A = E.author,
  P = A.ProteinArt
const code = '1UBQ'
const raw = P.bundled(code),
  drawing = P.sketch(raw)
const source = { name: 'Envelope', w: 640, h: 520, things: [] }
const op = (values, options = {}, ids = []) => ({ op: 'protein', ids, options: { ...options, values } })
const place = (v = {}, options = {}) =>
  A.edit(source, [op({ style: 'envelope', ...v }, { pdbCode: code, id: 'test', ...options })]).doc
const project = (values = {}) => P.project(drawing, { style: 'envelope', ...values })

test('All envelope modes store only editable vector paths and preserve their exact projection when fixed', async () => {
  for (const envelopeMode of ['shade', 'levels', 'solid', 'outline']) {
    const doc = place({
      envelopeMode,
      mode: 'one',
      base: '#123456',
      yaw: 19,
      pitch: 4,
      cutAngle: 62,
      cutaway: 0.45,
      softness: 0.72,
    })
    const t = doc.things[0].trace,
      skin = t.illustration.skin
    assert.equal(skin.mode, envelopeMode)
    assert.ok(skin.showCore)
    assert.ok(skin.outline.startsWith('M'))
    if (envelopeMode === 'solid')
      assert.deepEqual(
        skin.layers.map((g) => g[0]),
        ['#123456'],
      )
    else if (envelopeMode === 'outline') assert.equal(skin.layers.length, 0)
    else assert.ok(skin.layers.length >= 3)
    assert.deepEqual(E.validate(JSON.parse(JSON.stringify(doc))), doc)
    const { doc: fixed } = A.edit(doc, [{ op: 'protein', options: { action: 'fix' }, ids: ['test'] }])
    assert.equal(fixed.things[0].trace.drawing, undefined)
    assert.equal(P.markup(fixed.things[0].trace), P.markup(t))
    const svg = await E.graphics().svg(fixed)
    assert.match(svg, /fill-rule="evenodd"/)
    assert.doesNotMatch(svg, /undefined|NaN|data-envelope-drag|<image|data:image|xyz/)
    const png = await E.graphics().png(fixed, { width: 440 })
    assert.ok(png.bytes.length > 3000)
  }
})
test('The cut changes independently of angle, core, radius, depth and lighting', () => {
  const cut = { cutaway: 0.5, core: 'ribbon' }
  const a = project(cut)
  assert.notEqual(a.illustration.skin.outline, project({ ...cut, cutAngle: -90 }).illustration.skin.outline)
  assert.equal(a.illustration.skin.outline, project({ ...cut, lamp: 68 }).illustration.skin.outline)
  assert.notDeepEqual(a.illustration.skin.layers, project({ ...cut, lamp: 68 }).illustration.skin.layers)
  for (const change of [{ size: 1.55 }, { yaw: 59 }, { pitch: 137 }, { roll: 42 }, { far: 0.5 }]) {
    assert.notEqual(a.illustration.skin.outline, project({ ...cut, ...change }).illustration.skin.outline)
  }
  assert.ok(project({ cutaway: 1 }).illustration.skin.showCore)
  assert.equal(project({ cutaway: 1 }).illustration.skin.outline, '')
  assert.equal(project({ cutaway: 0 }).illustration.skin.showCore, false)
  assert.ok(project({ envelopeMode: 'outline' }).illustration.skin.showCore)
  assert.equal(project({ core: 'trace' }).illustration.rails, undefined)
  assert.deepEqual(project(cut), a)
})
test('A component can be placed in front, hidden or set to its own depth. Quick previews never alter source geometry', () => {
  const art = P.sketch(P.parse(componentCif()), null, [1, 2])
  const v = { style: 'envelope', size: 2, cutaway: 0.4, cutAngle: 39, mode: 'secondary', core: 'ribbon' }
  const t = P.project(art, v)
  const draft = { quick: true }
  const hits = []
  const quick = P.project(art, v, true, null, hits, draft)
  assert.ok(draft.span[1] > draft.span[0] && hits.length === 14)
  assert.deepEqual(quick.drawing, t.drawing)
  assert.ok(t.illustration.marks.every((mark) => mark[0] === t.segments.length))
  const depth = P.project(art, { ...v, componentLayer: 'depth' })
  assert.ok(depth.illustration.marks.some((mark) => mark[0] < depth.segments.length))
  const hidden = P.project(art, { ...v, components: [{ id: 1, hidden: true }] })
  assert.equal(hidden.illustration.marks.length * 2, t.illustration.marks.length)
  assert.deepEqual(P.project(art, v), t)
})
test('Saved envelope paths and settings are bounded and checked before rendering', () => {
  for (const invalid of [
    { lamp: -181 },
    { cutaway: 2 },
    { cutAngle: 181 },
    { softness: -1 },
    { core: '__proto__' },
    { coreSize: 8 },
    { envelopeMode: 'other' },
  ])
    assert.throws(() => project(invalid))
  const doc = place()
  for (const f of [
    (s) => (s.outline = 'M0"><image/>Z'),
    (s) => (s.layers[0][1] = 'M0<script>Z'),
    (s) => (s.layers[0][0] = 'red'),
    (s) => s.layers.push(['#345678', 'M' + '0'.repeat(650000) + 'Z']),
    (s) => (s.mode = 'evil'),
    (s) => (s.showCore = 1),
  ]) {
    const bad = structuredClone(doc)
    f(bad.things[0].trace.illustration.skin)
    assert.throws(() => E.validate(bad))
  }
})
test('MCP can inspect, save and revise a cutaway in a separate revision without a network connection', async () => {
  const entries = new Map()
  const a = service(
    E,
    {
      write: async (r) => entries.set(r.id, structuredClone(r)),
      read: async (k) => structuredClone(entries.get(k)),
    },
    'http://127.0.0.1:4173',
  )
  const guide = await a.execute('protein_guide', {})
  assert.equal(guide.envelopeModes.solid, 'Solid colors')
  const options = {
    code,
    source: 'library',
    values: { style: 'envelope', cutAngle: -77, cutaway: 0.6, core: 'ribbon' },
  }
  await a.execute('import_protein', { ...options, preview: true, dryRun: true })
  assert.equal(entries.size, 0)
  const r = await a.execute('import_protein', options)
  const object = r.selection[0]
  const inventory = await a.execute('inspect_artwork', { id: r.id, object })
  assert.deepEqual(
    inventory.groups.map((g) => g.name),
    ['Backbone', 'Envelope'],
  )
  const read = (id) => a.execute('inspect_protein', { id, object })
  assert.equal((await read(r.id)).values.cutAngle, -77)
  const result = await a.execute('edit_figure', {
    id: r.id,
    commands: [op({ envelopeMode: 'solid', cutaway: 0.5 }, { action: 'update' }, [object])],
  })
  const revised = await read(result.id)
  assert.equal(revised.values.envelopeMode, 'solid')
  assert.equal(revised.values.cutaway, 0.5)
  assert.equal(revised.values.core, 'ribbon')
  assert.equal((await read(r.id)).values.cutaway, 0.6)
})
