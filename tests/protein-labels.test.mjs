import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
import { comparisonCif } from './model-fixture.mjs'
const A = E.author,
  P = A.ProteinArt,
  L = P.labels,
  text = comparisonCif(),
  models = [1, 2, 3, 4, 5]
const source = P.sketch(P.parse(text, 2, models), null, [1, 2])
const labels = [
  { key: 'A', position: 52, text: 'End α', color: '#006A7B' },
  { key: 'B', position: 28, text: 'Second', paper: 'white', marker: 'dot', leader: 'straight' },
  { component: 1, text: 'Group 1', paper: 'ink' },
  { component: 2, text: 'Side', paper: 'none' },
]
const view = {
  labels,
  yaw: 25,
  pitch: -14,
  style: 'cartoon',
  fit: 0.74,
  mode: 'secondary',
  compare: { mode: 'palette' },
}
const figure = (values = view) =>
  A.edit({ name: 'Pinned labels', w: 540, h: 500, things: [] }, [
    { op: 'protein', options: { id: 's', drawing: source, values, x: 40, y: 20, w: 460, h: 460 } },
  ]).doc
const update = (doc, options) =>
  A.edit(doc, [{ op: 'protein', ids: ['s'], options: { action: 'update', ...options } }]).doc
const trace = (doc) => doc.things[0].trace
const coords = (t) => t.illustration.labels.map((v) => [v.index, v.x, v.y])
test('Chain and component pointers follow the visible drawing while the typeset labels keep their positions', async () => {
  const d = figure(),
    t = trace(d)
  const start = JSON.stringify(d)
  assert.equal(t.illustration.labels.length, 4)
  for (const v of t.illustration.labels) {
    const c = L.bounds(v)
    for (const dir of [-1, 1]) {
      assert.ok(Math.abs(c.x + (dir * c.w) / 2 - 128) < 128)
      assert.ok(Math.abs(c.y + (dir * c.h) / 2 - 128) < 128)
    }
  }
  for (const model of [1, 2, 4, 5]) {
    const next = trace(update(d, { model, values: { yaw: 90 + model, fit: 0.85 } }))
    const hits = [],
      marks = []
    P.project(next.drawing, next.view, true, hits, marks)
    assert.deepEqual(coords(next), coords(t))
    for (const label of next.illustration.labels) {
      const v = labels[label.index]
      const group = v.component
        ? marks.filter((p) => p.component === v.component)
        : hits.filter((p) => p.position === v.position && p.key === v.key)
      for (const [j, key] of ['x', 'y'].entries()) {
        const x = group.reduce((sum, p) => sum + p[key], 0) / group.length
        assert.ok(Math.abs(x - label.at[j]) < 0.001)
      }
      assert.notDeepEqual(label.at, t.illustration.labels[label.index].at)
    }
  }
  const changed = trace(
    update(d, { values: { chains: [{ key: 'A', hidden: true }], components: [{ id: 2, hidden: true }] } }),
  )
  assert.deepEqual(
    changed.illustration.labels.map((v) => v.index),
    [1, 2],
  )
  assert.deepEqual(changed.view.labels, t.view.labels)
  assert.equal(JSON.stringify(d), start)
  const fixed = trace(update(d, { action: 'fix' }))
  assert.ok(!fixed.drawing && !fixed.view)
  assert.equal(P.markup(fixed), P.markup(t))
  const out = await E.writeAffinity(d)
  assert.equal(out.report.totals.rendered, 0)
  assert.ok(out.report.totals.curves > 10)
  const svg = await E.graphics().svg(d)
  assert.match(svg, /data-name="Label 3"/)
  assert.doesNotMatch(svg, /<text|<image/)
})
test('Labels stay fixed in the picture as each movie frame moves its own target', () => {
  const S = A.Storyboard
  const d = E.validate(
    JSON.parse(
      JSON.stringify(
        A.edit(figure(), [
          {
            op: 'storyboard',
            ids: ['s'],
            options: {
              action: 'turntable',
              turntable: { yaw: 360, frames: 25, models, cycle: 'loop' },
              fps: 10,
            },
          },
        ]).doc,
      ),
    ),
  )
  const start = coords(trace(d)),
    points = new Set()
  for (let i = 0; i < 25; i++) {
    const frame = S.seek(d, i * 100 + 20).page.things[0].trace
    assert.deepEqual(coords(frame), start)
    points.add(frame.illustration.labels[0].at.join(' '))
  }
  assert.equal(points.size, 25)
})
test('Label edits adjust a single entry, retarget, reflow and preserve the original document', () => {
  const d = figure(),
    t = trace(d)
  const withMove = update(d, {
    action: 'updateLabel',
    index: 0,
    values: { x: 0.16, y: 0.84, marker: 'none', leader: 'none', component: 2 },
  })
  const rows = trace(withMove).view.labels
  assert.equal(rows[0].component, 2)
  assert.equal(rows[0].key, undefined)
  assert.deepEqual(rows.slice(1), t.view.labels.slice(1))
  const manual = update(withMove, {
    action: 'updateLabel',
    index: 0,
    values: { key: 'B', position: 43, hidden: true },
  })
  const arranged = update(manual, { action: 'arrangeLabels' })
  const v = trace(arranged)
  assert.deepEqual(v.view.labels[0], trace(manual).view.labels[0])
  assert.equal(v.view.labels[0].component, undefined)
  assert.equal(v.illustration.labels.length, 3)
  const removed = update(arranged, { action: 'removeLabel', index: 0 })
  assert.deepEqual(trace(removed).view.labels, v.view.labels.slice(1))
  const added = update(removed, {
    action: 'addLabel',
    values: { key: 'A', position: 1, text: 'A & B <e>' },
  })
  assert.doesNotMatch(P.markup(trace(added)), /A & B|<e>/)
  assert.equal(t.view.labels[0].position, 52)
})
test('Reject unsafe or invalid label geometry on editable and fixed drawings', () => {
  const d = figure(),
    row = labels[0]
  for (const invalid of [
    { component: 5, text: 'x' },
    { ...row, component: 2 },
    { ...row, position: 95 },
    { ...row, text: 'A'.repeat(47) },
    { ...row, text: '\n' },
    { ...row, leader: '../link' },
    { ...row, hidden: 1 },
    { ...row, x: 0.3 },
    { ...row, marker: 'url' },
    { ...row, size: -3 },
    { ...row, src: 'data:x' },
  ])
    assert.throws(() => P.project(source, { labels: [invalid] }))
  assert.throws(() => P.style({ labels: Array(25).fill(row) }, source))
  for (const bad of [
    { at: [1, Infinity] },
    { x: -1 },
    { color: 'url("abc")' },
    { text: '' },
    { index: 1 },
    { at: [[]] },
  ]) {
    const copy = structuredClone(d)
    Object.assign(trace(copy).illustration.labels[0], bad)
    assert.throws(() => E.validate(copy))
  }
  for (const opt of [
    { action: 'updateLabel', index: 7, values: { text: 'Lost' } },
    { action: 'arrangeLabels', model: 2 },
    { action: 'removeLabel', index: -1 },
    { action: 'updateLabel', index: 0, values: { auto: true, y: 0.5 } },
  ])
    assert.throws(() => update(d, opt))
})
test('Chat reviews a single label with no user captions, components or paths in the prompt', () => {
  const d = figure(),
    { context, refs } = A.AssistantEdits.context(d, ['s'])
  assert.doesNotMatch(JSON.stringify(context), /End α|Group 1|DOT|xyz|components|position":52/)
  const ask = (question) => {
    const r = A.StudioAssistant.suggest(E, { question, mode: 'chat', context }, { doc: d, refs })
    return r.commands?.length ? trace(A.AssistantEdits.plan(E, d, r.commands, refs).doc).view.labels : null
  }
  assert.equal(ask('Label chain A position 27 as ‘Helix’').at(-1).text, 'Helix')
  assert.equal(ask('Label chain A position 27 as “New marker”').at(-1).text, 'New marker')
  assert.equal(ask('Label component 2 as "Spot"').at(-1).component, 2)
  assert.equal(ask('Rename protein label 2 to “Second α”')[1].text, 'Second α')
  assert.equal(ask('Set protein label 2 size to 15')[1].size, 15)
  assert.equal(ask('Color protein label 2 #ed3d13')[1].color.toLowerCase(), '#ed3d13')
  assert.equal(ask('Move protein label 1 to 25%, 47%')[0].x, 0.25)
  for (const q of [
    'Label chain A position 994 as "Big"',
    'Set protein label 17 size to 10',
    'Hide protein label 4',
    'Arrange protein labels',
    'Do not change protein label 1',
  ])
    assert.equal(ask(q), null)
  for (const options of [
    { action: 'removeLabel', index: 0 },
    { action: 'updateLabel', index: 1, values: { hidden: true } },
    { action: 'updateLabel', index: 0, values: { key: 'B' } },
  ])
    assert.throws(() => A.AssistantEdits.plan(E, d, [{ op: 'protein', ids: ['L1'], options }], refs))
})
test('MCP returns projected callout positions and lets users annotate an imported comparison over independent revisions', async () => {
  const entries = new Map()
  const run = service(
    E,
    { write: (r) => entries.set(r.id, structuredClone(r)), read: (k) => structuredClone(entries.get(k)) },
    'cellfolio://studio',
  ).execute
  const guide = await run('editor_guide', { command: 'protein' })
  assert.equal(guide.labels.limit, 24)
  const base = await run('import_protein', { text, models, components: [1, 2], values: { labels } })
  const object = base.selection[0]
  const before = await run('inspect_protein', { id: base.id, object })
  assert.equal(before.visibleLabels.length, 4)
  const commands = [
    { action: 'removeLabel', index: 0 },
    { action: 'addLabel', values: { text: 'New', component: 1 } },
    { action: 'updateLabel', index: 3, values: { size: 13, leader: 'straight' } },
    { action: 'arrangeLabels' },
  ].map((options) => ({ op: 'protein', ids: [object], options }))
  const after = await run('edit_figure', { id: base.id, commands, preview: true })
  assert.match(after.preview, /^data:image\/png/)
  const info = await run('inspect_protein', { id: after.id, object })
  assert.equal(info.values.labels.at(-1).size, 13)
  assert.equal(info.values.labels.at(-1).text, 'New')
  assert.doesNotMatch(JSON.stringify(info), /xyz|atom_site|points":\[|bytes/)
  assert.deepEqual(await run('inspect_protein', { id: base.id, object }), before)
})
