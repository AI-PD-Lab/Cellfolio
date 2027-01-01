import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
import { readSession } from '../scripts/session.mjs'
import { asFile, pyFixture, cxFixture } from './session-fixtures.mjs'
import { comparisonCif } from './model-fixture.mjs'
import { makeVolume } from './volume-fixture.mjs'
const A = E.author,
  P = A.ProteinArt,
  M = P.models,
  models = [1, 2, 3, 4, 5]
const compare = {
  mode: 'palette',
  width: 1.75,
  stroke: 'dash',
  overrides: [
    { model: 3, color: '#ff7300' },
    { model: 4, hidden: true },
  ],
}
const text = comparisonCif()
const raw = P.parse(text, 2, models)
const drawing = P.sketch(raw, null, [1, 2])
const insert = (drawing, values = {}) =>
  A.edit(E.validate({ name: 'Models', w: 480, h: 480, things: [] }), [
    { op: 'protein', options: { id: 's', drawing, values } },
  ]).doc
const update = (doc, options) =>
  A.edit(doc, [{ op: 'protein', ids: ['s'], options: { action: 'update', ...options } }]).doc
const trace = (doc) => doc.things[0].trace
const overlay = (doc) => trace(doc).illustration.comparison
const figure = insert(drawing, { style: 'ribbon', compare })
test('Import selected models on one frame. IDs, bends, marker placement and the shared scale survive a complete round trip', () => {
  assert.deepEqual(P.describe(raw).selectedModels, models)
  assert.equal(P.describe(raw).model, 2)
  assert.ok(!JSON.stringify(P.describe(raw)).includes('"points":['))
  assert.equal(P.parse(text, undefined, [5, 3]).model, 5)
  assert.deepEqual(P.parse(text, 3).chains, raw.frames[1].chains)
  assert.deepEqual(M.ids(drawing), models)
  assert.equal(drawing.frames.length, 4)
  assert.equal(drawing.components.length, 2)
  assert.equal(trace(figure).view.compare.stroke, 'dash')
  assert.deepEqual(
    overlay(figure).rows.map((r) => r.model),
    [1, 3, 5],
  )
  assert.equal(overlay(figure).rows[1].color, '#ff7300')
  assert.doesNotMatch(JSON.stringify(figure), /atom_site|^ATOM |Sensitive|author_seq/)
  const b = update(figure, { model: 5 })
  assert.deepEqual(overlay(b).rows[0], overlay(figure).rows[0])
  assert.deepEqual(overlay(b).rows[2], overlay(figure).rows[1])
  assert.notDeepEqual(trace(b).drawing.components[0].xyz, drawing.components[0].xyz)
  const restored = update(JSON.parse(JSON.stringify(b)), { model: 2 })
  assert.deepEqual(trace(restored), trace(figure))
  const matched = update(figure, { model: 3, values: { compare: { match: true }, light: 0, depth: 0 } })
  assert.equal(trace(matched).segments[0][0], '#ff7300')
  assert.equal(trace(update(matched, { model: 2 })).segments[0][0], P.palettes.classic[1])
  const colored = update(figure, { action: 'modelInk', model: 1, values: { color: '#158ccf' } })
  assert.equal(overlay(colored).rows[0].color, '#158ccf')
  assert.deepEqual(overlay(colored).rows.slice(1), overlay(figure).rows.slice(1))
  assert.equal(trace(colored).drawing.model, 2)
  const off = update(b, { values: { compare: { mode: 'off' } } })
  assert.deepEqual(trace(off).segments, trace(b).segments)
  assert.equal(overlay(off), undefined)
  const fewer = update(off, { model: 3, models: [3, 5], values: { compare: { mode: 'one' } } })
  assert.deepEqual(M.ids(trace(fewer).drawing), [3, 5])
  assert.deepEqual(trace(fewer).view.compare.overrides, [compare.overrides[0]])
  assert.equal(overlay(fewer).rows[0].color, '#88a0b7')
  const single = update(fewer, { models: [3] })
  assert.equal(trace(single).drawing.frames, undefined)
  assert.equal(trace(single).view.compare, undefined)
  const fixed = update(colored, { action: 'fix' })
  assert.equal(trace(fixed).drawing, undefined)
  assert.equal(trace(fixed).view, undefined)
  assert.match(P.markup(trace(fixed)), /Model 1/)
  assert.match(P.markup(trace(fixed)), /stroke-dasharray/)
  assert.equal(P.markup(trace(fixed)), P.markup(trace(colored)))
})
test('Only explicit model states survive. Never interpolate geometry, move a stationary segment or include hidden bands', () => {
  const pdb = [1, 2, 5]
    .flatMap((model) => [
      'MODEL        ' + model,
      ...[0, 1, 2, 3, 4].map(
        (i) =>
          'ATOM  ' +
          String(i + 1).padStart(5) +
          '  CA  ABC A' +
          String(i + 10).padStart(4) +
          '    ' +
          [i * 2, i === 4 ? model / 2 : 0, 1].map((n) => n.toFixed(3).padStart(8)).join('') +
          '  1.00 55.00           C',
      ),
      'ENDMDL',
    ])
    .join('\n')
  const d = P.sketch(P.parse(pdb, 1, [1, 5]))
  assert.deepEqual(M.ids(d), [1, 5])
  const s = P.project(d, {
    compare: { mode: 'one' },
    style: 'trace',
    bands: [{ key: 'A', start: 3, end: 4, hidden: true }],
  })
  const paths = s.illustration.comparison.rows[0].paths
  assert.deepEqual(
    paths.map((p) => p.length),
    [14, 8],
  )
  assert.deepEqual(paths[0].slice(0, 8), s.segments[0].slice(1))
  assert.throws(() => M.choose(d, 2), /included|numbers/)
  for (const entry of ['', '1,2,2', '1-3', '1-25', '2-1', '1, 5x', '-1', '1,0', '1;NaN'])
    assert.throws(() => M.selection(entry, [1, 2, 5], 1))
  assert.deepEqual(M.selection('1-2,5', [1, 2, 5], 1), [1, 2, 5])
  assert.equal(M.compact([1, 2, 5]), '1–2, 5')
  assert.equal(
    M.suggest(
      Array.from({ length: 41 }, (_, i) => i + 1),
      39,
    ).at(-1),
    39,
  )
})
test('Compressed session variants, named selections and a second model stay consistent between the browser and MCP reader', async () => {
  const options = { models: [2, 1] }
  const py = asFile('views.pze', pyFixture({ gzip: true }))
  const cx = asFile('views.cxs', cxFixture({ state: true, lz4: true }))
  const first = (await readSession(py, options)).data
  const second = (await readSession(cx, options)).data
  assert.equal(first.model, 2)
  assert.deepEqual(P.sketch(first), P.sketch(second))
  const section = await readSession(py, { ...options, item: 2 })
  assert.equal(section.data.frames[0].chains[0].points.length, 4)
  await assert.rejects(readSession(cx, { models: [1, 3] }), /state/)
  await assert.rejects(readSession(py, { models: [1, 1] }))
  await assert.rejects(readSession(cx, { models: [1], model: 2 }))
})
test('Incompatible drawings, excess data, malformed comparison paths and references outside the model set are rejected', () => {
  for (const options of [[], [1, 1], [9], [1, 2.1], Array.from({ length: 25 }, (_, i) => i + 1)])
    assert.throws(() => P.parse(text, undefined, options))
  const bad = structuredClone(raw)
  bad.frames[0].components[0].code = 'ABC'
  assert.throws(() => P.sketch(bad, null, [1]), /component drawings/)
  assert.ok(P.sketch(bad, ['A']))
  bad.frames[0].chains[0].points.pop()
  assert.throws(() => P.sketch(bad), /same chain/)
  const over = { model: 1, chains: [{ key: 'A', xyz: Array(30000).fill(0), breaks: [] }] }
  assert.throws(
    () => P.project({ ...over, frames: [2, 3, 4, 5].map((model) => ({ ...over, model })) }),
    /48,000/,
  )
  for (const f of [
    null,
    { ...drawing, frames: [drawing] },
    { ...drawing, frames: [], model: 7 },
    { ...drawing, frames: undefined },
  ])
    assert.throws(() => P.project({ ...drawing, frames: [f] }))
  for (const v of [
    { width: 0 },
    { stroke: 'none' },
    { mode: 'blue' },
    { color: 'url(a)' },
    { overrides: [{ model: 91 }] },
    { hidden: true },
  ]) {
    assert.throws(() => P.project(drawing, { compare: v }))
  }
  for (const v of [
    [],
    [NaN],
    new Array(8).fill(620),
    new Array(7).fill(0),
    ['<path>', 1, 2, 3, 4, 5, 6, 7],
  ]) {
    const doc = structuredClone(figure)
    overlay(doc).rows[0].paths[0] = v
    assert.throws(() => E.validate(doc))
  }
  assert.throws(() => update(figure, { action: 'modelInk', model: 4, values: { color: '#112233' } }))
  assert.throws(() => update(figure, { models: [1, 3] }))
  assert.equal(overlay(figure).rows.length, 3)
})

test('The map stays on its original placement across all foregrounds and a stylized cutaway', async () => {
  const grid = makeVolume({ shape: [19, 19, 19], origin: [-10, -9, -9] })
  const d = P.sketch(raw, null, [1], await P.maps.open(grid))
  const first = insert(d, {
    compare,
    style: 'envelope',
    cutaway: 0.45,
    density: { mode: 'slice', slice: 0.4 },
  })
  const last = update(first, { model: 5 })
  assert.deepEqual(trace(first).illustration.density, trace(last).illustration.density)
  assert.deepEqual(overlay(first).rows[0], overlay(last).rows[0])
  assert.deepEqual(trace(first).drawing.density, trace(last).drawing.density)
  const half = update(first, { model: 1, values: { density: { slice: 0.5 }, compare: { width: 3 } } })
  assert.equal(trace(half).view.density.mode, 'slice')
  assert.equal(trace(half).view.compare.stroke, 'dash')
})
test('Chat reviews camera, comparison and map display controls without sharing files or overriding hidden lines', async () => {
  const d = P.sketch(raw, null, [1], await P.maps.open(makeVolume({ shape: [12, 12, 12] })))
  const doc = insert(d, { compare, style: 'cartoon' })
  const { context, refs } = A.AssistantEdits.context(doc, ['s'])
  assert.deepEqual(JSON.parse(context).layers[0].protein.lines, [1, 3, 5])
  assert.doesNotMatch(context, /chains|coordinates|components|xyz|Sample|bytes|DOT|density|voxels/)
  function ask(question) {
    const response = A.StudioAssistant.suggest(E, { question, mode: 'chat', context }, { doc, refs })
    return response.commands?.length
      ? trace(A.AssistantEdits.plan(E, doc, response.commands, refs).doc)
      : null
  }
  assert.equal(ask('Bring model 3 to the front').drawing.model, 3)
  assert.equal(ask('Set the comparison line width to 4').view.compare.width, 4)
  assert.equal(ask('Color model 1 purple').illustration.comparison.rows[0].color, '#6944d4')
  assert.equal(ask('Show the protein as a ribbon').view.style, 'ribbon')
  assert.equal(ask('Rotate the protein left by 24 degrees').view.yaw, -24)
  assert.equal(ask('Set the protein cutaway to 30%').view.cutaway, 0.3)
  assert.equal(ask('Set the map slice to 54%').view.density.slice, 0.54)
  assert.equal(ask('Hide the comparison lines').view.compare.mode, 'off')
  assert.equal(ask('Use dotted comparison lines').view.compare.stroke, 'dot')
  for (const s of [
    'Show model 4',
    'Switch to model 17',
    'Color model 4 red',
    'Do not change to model 3',
    'Set the protein cutaway to 201%',
    'Turn the protein left by 5 degrees?',
    'What is model 2?',
  ])
    assert.ok(!ask(s), s)
  for (const options of [
    { action: 'update', model: 4 },
    { action: 'modelInk', model: 4, values: { color: '#112233' } },
    { action: 'update', models: [1] },
    { action: 'update', values: { compare: { overrides: [] } } },
    { action: 'update', values: { chains: [] } },
    { action: 'update', model: 1, resetParts: true },
    { action: 'insert', pdbCode: '1UBQ' },
    { action: 'fix' },
    { action: 'removeMap' },
  ])
    assert.throws(() => A.AssistantEdits.plan(E, doc, [{ op: 'protein', ids: ['L1'], options }], refs))
  assert.equal(trace(doc).drawing.model, 2)
})
test('MCP returns a coordinate-free summary, permits switching a saved drawing and keeps fixed exports free of extra paths', async (t) => {
  const net = t.mock.method(globalThis, 'fetch', () => {
    throw Error('Network forbidden')
  })
  const entries = new Map()
  const run = service(
    E,
    { write: (r) => entries.set(r.id, structuredClone(r)), read: (k) => structuredClone(entries.get(k)) },
    'cellfolio://studio',
  ).execute
  for (const input of [
    { text, models: [3, 1, 2, 4, 5] },
    { file: asFile('views.pse', pyFixture()), models: [1, 2] },
    { file: asFile('drawing.cxs', cxFixture({ lz4: true, state: true })), models: [1, 2] },
  ]) {
    const desc = await run('inspect_protein', input)
    assert.equal(desc.model, input.models[0])
    assert.equal(desc.selectedModels.length, input.models.length)
    const result = await run('import_protein', {
      ...input,
      values: { style: 'ribbon', compare: { mode: 'palette', width: 2.5 } },
    })
    const id = result.id,
      object = result.selection[0]
    const before = await run('inspect_protein', { id, object })
    assert.equal(before.model, input.models[0])
    assert.doesNotMatch(JSON.stringify(before), /xyz|Cartn|atom_site|points":\[|bytes|residue/)
    const edited = await run('edit_figure', {
      id,
      commands: [{ op: 'protein', ids: [object], options: { action: 'update', model: 2 } }],
      preview: true,
    })
    assert.match(edited.preview, /^data:image\/png/)
    const after = await run('inspect_protein', { id: edited.id, object })
    assert.equal(after.model, 2)
    assert.deepEqual(after.models, desc.selectedModels)
    assert.equal(after.values.compare.width, 2.5)
    assert.equal((await run('inspect_protein', { id, object })).model, desc.model)
    const review = await run('assist_figure', { id, ids: [object], question: 'Switch to model 2' })
    assert.equal(review.commands[0].options.model, 2)
  }
  await assert.rejects(run('import_protein', { file: asFile('views.pse', pyFixture()), models: [1, 7] }))
  await assert.rejects(run('import_protein', { text, models: [1, 1] }))
  await assert.rejects(run('import_protein', { code: '1UBQ', models: [1, 2] }))
  assert.equal(net.mock.callCount(), 0)
})
