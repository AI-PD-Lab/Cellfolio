import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { engine as E, TypeLayout as T } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'

const A = E.author,
  B = T.curves
const near = (x, y, tol = 1e-8) => assert.ok(Math.abs(x - y) < tol, x + ' differs from ' + y)
const text = (typeset = {}, format = {}) => ({
  kind: 'text',
  x: 10,
  y: 15,
  w: 540,
  h: 200,
  text: 'Energy transfer',
  fs: 29,
  color: '#222333',
  id: 'focus',
  align: 'middle',
  typeset: { mode: 'arc', sweep: 152, ...typeset },
  ...format,
})
const doc = (...things) => E.validate({ name: 'Curved labels', w: 1220, h: 850, things })
const change = (d, baseline) =>
  A.edit(d, [{ op: 'typeset', ids: ['focus'], options: { action: 'baseline', baseline } }]).doc
const ask = (d, question) => {
  const { context, refs } = A.AssistantEdits.context(d, ['focus'])
  const result = A.StudioAssistant.suggest(E, { question, mode: 'chat', context }, { doc: d, refs })
  if (result.commands?.length) return A.AssistantEdits.plan(E, d, result.commands, refs).doc.things[0]
}
const curve = (d) => T.inspect(d, d.things[0]).baseline

test('Curved presets stay adjustable until the first point change. A new point follows the exact original Bézier.', () => {
  const d = doc(
    text({
      start: 0.1,
      end: 0.8,
      reverse: true,
      marks: [{ start: 0, end: 3, style: { color: '#005B79' } }],
    }),
  )
  const { nodes } = curve(d)
  assert.equal(nodes.length, 5)
  const fixed = change(d, { action: 'convert' })
  assert.equal(fixed.things[0].typeset.mode, 'path')
  assert.deepEqual(T.layout(d.things[0]).path.data, T.layout(fixed.things[0]).path.data)
  const split = change(d, { action: 'split', index: 2, fraction: 0.3 })
  const q = curve(split).nodes
  assert.equal(q.length, 6)
  const cubic = (nodes, i, t) =>
    [0, 1].map((k) => {
      const a = nodes[i],
        b = nodes[i + 1],
        s = 1 - t
      return (
        s ** 3 * a[k] +
        3 * s * s * t * (a[k] + a[k + 4]) +
        3 * s * t * t * (b[k] + b[k + 2]) +
        t ** 3 * b[k]
      )
    })
  for (let j = 0; j <= 100; j++) {
    const t = j / 100,
      expected = cubic(nodes, 2, t),
      actual = t < 0.3 ? cubic(q, 2, t / 0.3) : cubic(q, 3, (t - 0.3) / 0.7)
    expected.forEach((v, k) => near(actual[k], v))
  }
  const at = B.nearest(nodes, d.things[0], [q[3][0] * 540, q[3][1] * 200])
  assert.equal(at.index, 2)
  near(at.fraction, 0.3, 1e-5)
  const moved = change(split, { action: 'move', index: 3, delta: [10, -20] })
  const p = curve(moved).nodes[3]
  near((p[0] - q[3][0]) * 540, 10)
  near((p[1] - q[3][1]) * 200, -20)
  assert.deepEqual(p.slice(2), q[3].slice(2))
  assert.equal(curve(d).mode, 'arc')
  const t = moved.things[0].typeset
  assert.deepEqual([t.reverse, t.start, t.end, t.marks], [true, 0.1, 0.8, d.things[0].typeset.marks])
  assert.equal(curve(change(moved, { action: 'delete', index: 3 })).nodes.length, 5)
  const overwritten = A.edit(moved, [
    {
      op: 'typeset',
      ids: ['focus'],
      options: {
        values: {
          points: [
            [0, 0.1],
            [1, 0.3],
          ],
        },
      },
    },
  ]).doc
  assert.equal(overwritten.things[0].typeset.pathNodes, undefined)
  assert.equal(curve(overwritten).nodes.length, 2)
})
test('Keep the ends of closed paths joined. Maintain the opposite handle length in pixels on a rectangular frame.', () => {
  const d = doc(text({ sweep: 360 }))
  const p = curve(d).nodes
  assert.ok(curve(d).closed)
  const moved = change(d, { action: 'move', index: p.length - 1, to: [0.25, 0.25] })
  const q = curve(moved).nodes
  assert.deepEqual(q[0].slice(0, 2), [0.25, 0.25])
  assert.deepEqual(q.at(-1).slice(0, 2), [0.25, 0.25])
  const handles = curve(change(moved, { action: 'move', index: 0, handle: 'out', to: [0.4, 0.7] })).nodes
  near(
    Math.hypot(handles.at(-1)[2] * 540, handles.at(-1)[3] * 200),
    Math.hypot(q.at(-1)[2] * 540, q.at(-1)[3] * 200),
  )
  near(handles.at(-1)[2] * handles[0][5], handles.at(-1)[3] * handles[0][4])
  const single = change(moved, { action: 'move', index: 0, handle: 'out', smooth: false, to: [0.4, 0.7] })
  assert.deepEqual(curve(single).nodes.at(-1), q.at(-1))
  const sharp = change(single, { action: 'corner', index: 0 })
  assert.deepEqual(curve(sharp).nodes[0].slice(4), [0, 0])
  assert.deepEqual(curve(sharp).nodes.at(-1).slice(2, 4), [0, 0])
  const soft = curve(change(sharp, { action: 'smooth', index: 0 }))
  assert.ok(Math.hypot(...soft.nodes.at(-1).slice(2, 4)) > 0.01)
  const shorter = curve(change(sharp, { action: 'delete', index: 0 }))
  assert.ok(shorter.closed)
  assert.equal(shorter.nodes.length, p.length - 1)
})
test('Dense imported samples stay intact unless simplification is requested. Invalid point changes are rejected.', () => {
  const points = Array.from({ length: 2048 }, (_, i) => [i / 2047, 0.6 + 0.24 * Math.cos(i / 145)])
  const d = doc(text({ mode: 'path', points }))
  assert.ok(curve(d).requiresSimplify)
  assert.throws(() => change(d, { action: 'convert' }), /simplify/i)
  const simple = change(d, { action: 'simplify', count: 24 })
  const p = curve(simple).nodes
  assert.equal(p.length, 24)
  assert.deepEqual(p[0].slice(0, 2), points[0])
  assert.deepEqual(p.at(-1).slice(0, 2), points.at(-1))
  assert.ok(B.reduce(d.things[0], points, 24).error < 5)
  assert.equal(d.things[0].typeset.points.length, 2048)
  const snapshot = JSON.stringify(simple)
  for (const op of [
    { action: 'move', index: 1, delta: [0, '2'] },
    { action: 'move', index: 1, to: [0.3, 0.4], delta: [1, 1] },
    { action: 'move', index: 1, handle: 'in', to: [13, 0] },
    { action: 'move', index: 0, handle: 'in', to: [0.6, 0.5] },
    { action: 'split', index: 1, fraction: 1 },
    { action: 'split', index: 23 },
    { action: 'delete', index: -1 },
    { action: 'smooth', index: 1.2 },
    { action: 'preset', mode: 'wave', sweep: 32 },
    { action: 'simplify', count: 513 },
    { action: 'convert', extra: false },
    { action: 'constructor' },
    null,
  ])
    assert.throws(() => change(simple, op))
  assert.equal(JSON.stringify(simple), snapshot)
  for (const nodes of [
    new Array(3),
    [
      [0, 0],
      [1, 1, 1],
    ],
    [
      [0, 0],
      [0, 0],
    ],
    [
      [1, 1],
      [0, 0, 13, 1, 2, 3],
    ],
    [
      [0, 0],
      [NaN, 1],
    ],
    points,
  ])
    assert.throws(() => B.validate(nodes))
  const max = Array.from({ length: 512 }, (_, j) => [j / 511, j % 2])
  assert.ok(B.sample(B.validate(max)).length <= 2048)
  assert.throws(() => B.split(max, 0))
})
test('Chat reviews curved-label changes in the selected object with one-based point numbers and no whole baseline in a request', () => {
  const d = doc(text({ mode: 'frame' }, { h: 45 }))
  const arc = ask(d, 'Bend this label into a 150 degree arc')
  assert.equal(arc.typeset.sweep, 150)
  near(arc.y + arc.h / 2, d.things[0].y + 22.5)
  const q = doc(arc),
    p = curve(q).nodes
  assert.equal(ask(q, 'Make this text into a wave with 2 cycles').typeset.cycles, 2)
  assert.equal(ask(q, 'Put this label on a circle').typeset.sweep, 360)
  assert.equal(ask(q, 'Reverse this text path').typeset.reverse, true)
  const m = ask(q, 'Move baseline point 2 up 8 px')
  near((m.typeset.pathNodes[1][1] - p[1][1]) * m.h, -8)
  const handle = ask(q, 'Move the incoming handle of point 3 on the baseline left by 18 pixels')
  near((handle.typeset.pathNodes[2][2] - p[2][2]) * m.w, -18)
  assert.equal(ask(q, 'Insert a point after baseline point 3').typeset.pathNodes.length, p.length + 1)
  assert.equal(ask(q, 'Delete baseline point 3').typeset.pathNodes.length, p.length - 1)
  assert.ok(ask(q, 'Smooth point 2 of the baseline'))
  assert.equal(ask(q, 'Move baseline point 99 left 4px'), undefined)
  assert.equal(ask(q, 'Move baseline point 2 left 4px then delete the label'), undefined)
  assert.equal(ask(q, "Don't move baseline point 2 up 10 px"), undefined)
  const { refs, context } = A.AssistantEdits.context(q, ['focus'])
  assert.doesNotMatch(JSON.stringify(context), /pathNodes|"nodes":/)
  for (const baseline of [
    { action: 'simplify' },
    { action: 'move', index: 0, to: [0.4, 0.5] },
    { action: 'move', index: 0, delta: [1, 6000] },
  ]) {
    assert.throws(() =>
      A.AssistantEdits.plan(
        E,
        q,
        [{ op: 'typeset', ids: ['L1'], options: { action: 'baseline', baseline } }],
        refs,
      ),
    )
  }
})

const sourceName = '11-text.af'
const savedFile = {
  name: sourceName,
  bytes: readFileSync(new URL('./fixtures/affinity/' + sourceName, import.meta.url), 'base64'),
}
const read = (file) => E.readAffinity(file)
const decode = (raw) => E.validate(A.AffinityDocuments.convert(raw, sourceName).project)
const shapes = (d) =>
  d.things.map((o) => T.layout(o).glyphs.map((g) => [g.c, g.x, g.y, g.angle || 0, g.fs, g.color]))
test('Native exchange keeps five path stories, their runs and an ellipse editable across two passes', async () => {
  const original = decode(await read(savedFile))
  const selected = original.things.filter((o) => o.typeset?.mode === 'path' || o.textArea)
  assert.equal(selected.length, 2)
  const t = (id, x, y, w, h, mode, values = {}, format = {}) =>
    text(
      { mode, font: 'sans', marks: [{ start: 0, end: 3, style: { color: '#005B79' } }], ...values },
      {
        x,
        y,
        w,
        h,
        fs: 19,
        color: '#233044',
        align: 'middle',
        bold: false,
        id,
        text: 'H2O   ·   Energy transfer',
        runs: [
          [0, 1, 1],
          [1, 2, 16],
          [2, 3, 1],
          [3, 23, 0],
        ],
        ...format,
      },
    )
  const made = [
    t('arc', 41, 30, 500, 191, 'arc', { sweep: 241, start: 0.1, end: 0.77 }),
    t('bend', 41, 232, 500, 186, 'bend', { bend: -0.75, fit: 'spread' }),
    t('wave', 41, 484, 500, 171, 'wave', { bend: -0.44, cycles: 2, fit: 'stretch' }, { rot: 5 }),
    t(
      'path',
      41,
      660,
      500,
      170,
      'path',
      {
        pathNodes: [
          [1, 0.2, 0, 0, -0.4, 1.3],
          [0, 0.5, 0.31, -0.9, 0, 0],
        ],
        reverse: true,
      },
      { rot: -8 },
    ),
  ]
  let d = doc(...made, ...selected)
  const expected = shapes(d)
  for (let pass = 0; pass < 2; pass++) {
    const { report, data } = await E.writeAffinity(d)
    assert.equal(report.pathText, 5)
    assert.equal(report.ellipseText, 1)
    assert.equal(report.textFrames, 6)
    assert.equal(report.totals.labels, 6)
    const raw = await read({ name: 'Curves.af', bytes: data.toString('base64') })
    const nodes = raw.spreads[0].nodes
    assert.equal(nodes.filter((n) => n.tag === 'CPTx' && n.baseline.path[0].curves.length).length, 5)
    assert.equal(nodes.filter((n) => n.tag === 'TxtS' && n.drawing?.type === 'ShpE').length, 1)
    const before = d
    d = decode(raw)
    assert.equal(d.things.length, 6)
    assert.equal(d.things.filter((o) => o.textArea?.shape === 'ellipse').length, 1)
    for (const [j, glyphs] of shapes(d).entries()) {
      const layer = d.things[j]
      assert.equal(layer.text, before.things[j].text)
      assert.equal(layer.kind, 'text')
      if (layer.typeset.mode === 'path') assert.ok(layer.typeset.pathNodes.length >= 2)
      assert.equal(glyphs.length, expected[j].length)
      glyphs.forEach((g, i) =>
        g.forEach((z, k) =>
          typeof z === 'number' ? near(z, expected[j][i][k], 1e-6) : assert.equal(z, expected[j][i][k]),
        ),
      )
    }
  }
})
test('Unsupported curved decorations and deliberate outline export stay independent of text layers', async () => {
  for (const t of [{ tilt: 9 }, { upright: true }, { offset: 4 }, { highlight: '#ffca77' }]) {
    const { report } = await E.writeAffinity(doc(text(t)))
    assert.equal(report.textFrames, 0)
    assert.equal(report.totals.labels, 0)
    assert.ok(report.totals.curves > 0)
  }
  for (const textMode of ['lines', 'outlines']) {
    const { report } = await E.writeAffinity(doc(text()), { textMode })
    assert.equal(report.pathText, 0)
    assert.ok(report.totals.curves > 0)
  }
})
test('MCP returns exact anchors for presets and imports. Chat previews and applies the same edit without overwriting the parent.', async () => {
  const saved = new Map()
  const api = service(
    E,
    {
      write: async (r) => saved.set(r.id, structuredClone(r)),
      read: async (k) => structuredClone(saved.get(k)),
    },
    'https://example.test',
  )
  const run = (name, args) => api.execute(name, args)
  const { id } = await run('import_figure', { project: doc(text()) })
  const before = await run('inspect_text', { id, object: 'focus' })
  assert.equal(before.baseline.nodes.length, 5)
  assert.ok((await run('editor_guide', { command: 'typeset' })).actions.includes('baseline'))
  const r = await run('assist_figure', {
    id,
    ids: ['focus'],
    question: 'Move baseline point 2 up 8 px',
    preview: true,
  })
  assert.equal(r.saved, false)
  assert.ok(r.preview.startsWith('data:image/png;base64,'))
  assert.deepEqual(r.commands[0].options.baseline.delta, [0, -8])
  assert.equal(saved.size, 1)
  const child = await run('edit_figure', { id, commands: r.commands })
  const after = await run('inspect_text', { id: child.id, object: 'focus', glyphs: true })
  assert.equal(after.baseline.mode, 'path')
  assert.notDeepEqual(before.baseline, after.baseline)
  const out = await run('export_figure', { id: child.id, format: 'af' })
  assert.equal(out.pathText, 1)
  const opened = await run('import_af', { file: { name: 'Label.af', bytes: out.resource.blob } })
  const object = saved.get(opened.id).doc.things[0].id
  const result = await run('inspect_text', { id: opened.id, object, glyphs: true })
  assert.deepEqual(result.glyphs, after.glyphs)
  assert.equal(result.baseline.nodes.length, 5)
  assert.equal(saved.get(id).doc.things[0].typeset.mode, 'arc')
})
test('Curved labels leave their centers clickable. Drag selection tests the lettering in page coordinates.', () => {
  const back = { kind: 'rect', x: 10, y: 15, w: 540, h: 200, id: 'under', color: '#a9e3cc' }
  const select = (d, region, intersect = true) =>
    A.edit(d, [{ op: 'select', options: { region, intersect } }]).selection
  const center = { x: 270, y: 110, w: 15, h: 10 }
  for (const rot of [0, 36, 90, 168]) {
    const d = doc(back, text({ mode: 'arc', sweep: 250 }, { text: 'Arc', rot }))
    const o = d.things[1]
    assert.deepEqual(select(d, center), ['under'])
    const r = T.hitRegions(o)[0],
      a = (rot * Math.PI) / 180
    const x = (r[0][0] + r[2][0] - o.w) / 2,
      y = (r[0][1] + r[2][1] - o.h) / 2
    const point = {
      x: o.x + o.w / 2 + x * Math.cos(a) - y * Math.sin(a) - 2,
      y: o.y + o.h / 2 + x * Math.sin(a) + y * Math.cos(a) - 2,
      w: 4,
      h: 4,
    }
    assert.ok(select(d, point).includes('focus'))
    assert.ok(!select(d, point, false).includes('focus'))
  }
  const focused = doc(back, text({ mode: 'arc', sweep: 222 }, { text: 'Arc' }))
  assert.deepEqual(select(focused, { x: 200, y: 0, w: 152, h: 76 }, false), ['focus'])
  const filled = doc(back, text({ mode: 'arc', background: '#ffffff' }))
  assert.deepEqual(select(filled, center), ['under', 'focus'])
  const warped = doc(text({ mode: 'arc', warp: { type: 'wave', amount: 0.23 } }))
  assert.ok(T.hitRegions(warped.things[0]).flat(2).every(Number.isFinite))
})
test('Full-turn path text never accumulates a redundant closing segment across native saves', async () => {
  let d = doc(
    ...[360, -360].flatMap((sweep, j) =>
      [false, true].map((reverse, i) =>
        text(
          { sweep, rotation: 47, reverse, fit: 'stretch', start: 0.06, end: 0.88 },
          { id: 'r' + i + j, w: 450, h: 410, rot: 3 },
        ),
      ),
    ),
  )
  for (let i = 0; i < 2; i++) {
    const { data, report } = await E.writeAffinity(d)
    assert.equal(report.pathText, 4)
    d = decode(await read({ name: 'Full.af', bytes: data.toString('base64') }))
    for (const o of d.things) {
      const { nodes, closed } = B.detail(o)
      assert.equal(closed, true)
      assert.equal(nodes.length, 9)
      assert.deepEqual(nodes[0].slice(0, 2), nodes.at(-1).slice(0, 2))
    }
  }
})
