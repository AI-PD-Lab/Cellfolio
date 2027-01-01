import test from 'node:test'
import { service } from '../server/api.mjs'
import { engine as E, BioBrush as M } from '../scripts/common.mjs'
import assert from 'node:assert/strict'
const A = E.author,
  C = M.contours,
  blank = E.validate({ name: 'Contours', w: 1024, h: 685, things: [] })
const edit = (doc, opt) =>
  A.edit(doc, [{ op: 'bioBrush', ...(doc.things.length ? { ids: [doc.things[0].id] } : {}), options: opt }])
    .doc
const insert = (preset = 'bilayer', more = {}) => edit(blank, { preset, id: 'source', ...more })
const modify = (doc, part, values, extra = {}) =>
  edit(doc, { action: 'reshape', section: 'tracks', index: 0, part, values, ...extra })
const model = (doc, opt = {}) => M.inspectMotif(doc.things[0], { index: 0, ...opt })

test('Every biological motif exposes named local controls that match its drawn shape', () => {
  const rows = insert('bilayer', { form: 'line', unit: 79 })
  let count = 0
  for (const kind of M.icons) {
    const parts = M.outlines(kind)
    assert.ok(parts.length > 0, kind)
    assert.equal(new Set(parts.map((p) => p.name)).size, parts.length, kind)
    assert.deepEqual(
      M.outlines(kind, 0).map((p) => p.nodes),
      parts.map((p) => p.nodes),
    )
    const contours = parts.map(({ part, nodes }) => ({ part, nodes }))
    for (const p of parts) {
      const result = C.capture(C.path(p.nodes, p.closed), 1)
      assert.deepEqual(result.nodes, p.nodes, kind + ' ' + p.name)
      assert.equal(result.closed, p.closed)
      assert.doesNotMatch(p.name, /^(Shape|Line) [0-9]/)
    }
    const doc = edit(rows, {
      action: 'set',
      values: { tracks: [], pins: [{ kind, at: 0.43, turn: 27, size: 1.6, flip: true }] },
    })
    const same = edit(doc, { action: 'update', section: 'pins', index: 0, values: { contours } })
    assert.deepEqual(
      model(same, { section: 'pins' }).parts.map((p) => p.nodes),
      parts.map((p) => p.nodes),
    )
    const original = M.compile(doc.things[0]).paths,
      packed = M.compile(same.things[0]).paths
    assert.equal(original.length, packed.length, kind)
    for (const [i, v] of original.entries()) {
      const { d, ...style } = v,
        { d: again, ...after } = packed[i]
      assert.deepEqual(style, after)
      const coords = (s) => [...s.matchAll(/-?\d+(?:\.\d+)?/g)].map((t) => +t[0])
      const a = coords(d),
        b = coords(again)
      assert.equal(a.length, b.length, kind + ' on ' + i)
      assert.ok(
        a.every((v, j) => Math.abs(v - b[j]) < 0.0011),
        kind + ' on ' + i,
      )
    }
    count += parts.length
  }
  assert.ok(count >= 375)
})
test('Part transforms, curves and paint overrides remain local as the brush bends, flips, scales and saves', async () => {
  const src = insert()
  const v = model(src)
  const heads = modify(src, 2, { transform: { scale: [1.15, 0.85] }, fill: '#aa66dd' })
  const first = modify(heads, 0, { point: { index: 0, split: 0.55 } })
  const next = modify(first, 0, { point: { index: 1, to: [-0.1, -0.169] } })
  const soft = modify(next, 0, { point: { index: 1, smooth: true } })
  const bent = modify(soft, 0, { point: { index: 1, out: [0.052, 0.065] } })
  const mirrored = edit(bent, {
    action: 'reshape',
    section: 'tracks',
    index: 0,
    parts: [0, 1],
    values: { transform: { scale: [-1, 1], pivot: 'origin' } },
  })
  const restored = edit(mirrored, {
    action: 'reshape',
    section: 'tracks',
    index: 0,
    parts: [0, 1],
    values: { transform: { scale: [-1, 1], pivot: 'origin' } },
  })
  assert.deepEqual(model(restored).parts, model(bent).parts)
  const current = model(restored)
  assert.equal(current.parts[2].fill, '#aa66dd')
  assert.equal(current.parts[0].nodes.length, 3)
  assert.deepEqual(current.parts[0].nodes[1].slice(4), [0.052, 0.065])
  assert.deepEqual(v.parts[1], current.parts[1])
  assert.equal(v.parts[0].nodes.length, 2)
  assert.deepEqual(restored.things[0].ribbon.tracks[1], src.things[0].ribbon.tracks[1])
  const ring = edit(restored, { action: 'set', form: 'circle', unit: 45, flipY: true, palette: 'lilac' })
  assert.deepEqual(model(E.validate(JSON.parse(JSON.stringify(ring)))).edits, current.edits)
  assert.match(M.draw(ring.things[0]), /#aa66dd/i)
  const pdf = await E.press().publish(ring, { format: 'pdf' })
  assert.equal(pdf.report.rasterLayers, 0)
  const file = await E.writeAffinity(ring)
  assert.equal(file.report.totals.rendered, 0)
  const open = modify(ring, 2, { closed: false })
  const lower = M.compile(open.things[0], true).paths.find((v) => v.fill === '#aa66dd')
  assert.ok(!lower.d.endsWith('Z'))
  assert.equal((lower.d.match(/C/g) || []).length, 3)
  const paths = edit(open, { action: 'release', keep: true })
  assert.ok(paths.things.slice(1).every((o) => o.kind === 'path'))
  assert.ok(paths.things.some((o) => o.color?.toLowerCase() === '#aa66dd'))
  const reset = edit(restored, { action: 'resetShape', index: 0 })
  assert.deepEqual(model(reset), v)
})
test('One customized copy inherits the layer and can restore one detail without losing its other changes', () => {
  let doc = insert('mixed')
  const cast = { copy: 2 }
  const head = modify(doc, 2, { fill: '#fab678', transform: { scale: [1.4, 0.75] } })
  const once = modify(head, 2, { fill: '#f34e56' }, cast)
  const hidden = modify(once, 1, { hidden: true }, cast)
  const next = modify(hidden, 0, { width: 0.04, stroke: 'detail' })
  const row = model(next),
    single = model(next, cast),
    adjacent = model(next, { copy: 3 })
  assert.equal(single.parts[1].hidden, true)
  assert.equal(single.parts[2].fill, '#f34e56')
  assert.deepEqual(single.parts[2].nodes, row.parts[2].nodes)
  assert.equal(single.parts[0].stroke, 'detail')
  assert.equal(single.parts[0].width, 0.04)
  assert.equal(adjacent.parts[2].fill, '#fab678')
  assert.equal(adjacent.parts[1].hidden, false)
  const restored = edit(next, { action: 'resetShape', index: 0, copy: 2, part: 2 })
  assert.equal(model(restored, cast).parts[1].hidden, true)
  assert.equal(model(restored, cast).parts[2].fill, '#fab678')
  const inheriting = edit(restored, { action: 'resetShape', index: 0, copy: 2 })
  assert.deepEqual(model(inheriting, cast).parts, row.parts)
  assert.ok(!inheriting.things[0].ribbon.tracks[0].copies)
  const pin = modify(next, 1, { fill: '#254153', transform: { rotate: -25 } }, { section: 'pins' })
  assert.equal(model(pin, { section: 'pins' }).parts[1].fill, '#254153')
  const replaced = edit(pin, { action: 'editCopy', index: 0, copy: 2, values: { kind: 'bead' } })
  assert.equal(model(replaced, cast).parts.length, 1)
  assert.equal(model(replaced, cast).edits.length, 0)
  const other = edit(next, { action: 'update', section: 'tracks', index: 0, values: { kind: 'triangle' } })
  assert.equal(model(other, cast).edits.length, 0)
  assert.equal(model(other).parts.length, 1)
  const cut = A.edit(next, [{ op: 'brushEdit', ids: ['source'], options: { action: 'cut', at: 0.46 } }]).doc
  assert.equal(cut.things.length, 2)
  for (const o of cut.things)
    assert.deepEqual(o.ribbon.tracks[0].contours, next.things[0].ribbon.tracks[0].contours)
  assert.equal(
    cut.things.reduce((n, t) => n + (t.ribbon.tracks[0].copies?.length || 0), 0),
    1,
  )
})
test('Closing segment subdivision preserves both Bézier halves and joins the seam', () => {
  const head = M.outlines('lipid')[2],
    start = head.nodes.at(-1),
    end = head.nodes[0]
  const split = C.adjust(head, { index: 3, split: 0.4 })
  const cubic = (a, b, t) => {
    const u = C.handle(a, 4),
      v = C.handle(b, 2),
      s = 1 - t
    return [0, 1].map((i) => a[i] * s ** 3 + 3 * s * s * t * u[i] + 3 * s * t * t * v[i] + b[i] * t ** 3)
  }
  for (let i = 0; i <= 100; i++) {
    const t = i / 100
    const a = cubic(start, end, t),
      b = t < 0.4 ? cubic(split[3], split[4], t / 0.4) : cubic(split[4], split[0], (t - 0.4) / 0.6)
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.000001)
  }
  assert.equal(split.length, 5)
  assert.equal(head.nodes.length, 4)
})
test('Motif edits bound geometry, reject invalid targets and cannot supply markup', () => {
  const doc = insert('mixed')
  for (const values of [
    {
      nodes: [
        [0, 0],
        [1, 1, '" onload=', 0, 0, 0],
      ],
    },
    {
      nodes: [
        [0, 0],
        [1, Infinity],
      ],
    },
    { nodes: Array.from({ length: 81 }, () => [0, 0]) },
    { nodes: [] },
    { d: 'M0 0' },
    { stroke: 'url(#x)' },
    { fill: '<image>' },
    { width: 0.51 },
    { hidden: 1 },
    { closed: 'yes' },
    { transform: { scale: [0, 0] } },
    { transform: { rotate: 999 } },
    { transform: { translate: [4, 7] } },
    { point: { index: 0, remove: true } },
    { point: { index: 1, split: 0.5 } },
    { point: { index: -1, to: [1, 1] } },
    { point: { index: 0, in: [0, 6] } },
    { point: { index: 0, to: [0, 1] }, transform: {} },
    {},
  ])
    assert.throws(() => modify(doc, 0, values), JSON.stringify(values))
  for (const extra of [
    { section: 'pins', copy: 2 },
    { index: 23 },
    { part: 3 },
    { copy: -1 },
    { parts: [0, 1] },
    { section: 'new' },
  ])
    assert.throws(() => modify(doc, 0, { width: 0.1 }, extra))
  const raw = structuredClone(doc)
  raw.things[0].ribbon.tracks[0].contours = [
    { part: 0, width: 0.02 },
    { part: 0, stroke: 'edge' },
  ]
  assert.throws(() => E.validate(raw))
  assert.throws(() => modify(insert('dendrite'), 0, { width: 0.12 }, { index: 3 }))
})
test('MCP returns normalized motif paths and applies copy changes without returning them in chat context', async () => {
  const records = new Map(),
    run = service(
      E,
      { write: (r) => records.set(r.id, structuredClone(r)), read: (k) => structuredClone(records.get(k)) },
      'cellfolio://studio',
    ).execute
  const { id } = await run('import_figure', { project: insert('channel') })
  const address = { index: 0, copy: 4, section: 'tracks' }
  const info = await run('inspect_brush', { id, object: 'source', motif: address })
  assert.equal(info.motif.parts[2].name, 'Head')
  const o = await run('edit_figure', {
    id,
    commands: [
      {
        op: 'bioBrush',
        ids: ['source'],
        options: {
          ...address,
          action: 'reshape',
          part: 2,
          values: { transform: { scale: [1.18, 1] }, fill: '#ef3456' },
        },
      },
    ],
  })
  const next = await run('inspect_brush', { id: o.id, object: 'source', motif: address })
  assert.equal(next.motif.parts[2].fill, '#ef3456')
  assert.equal(next.motif.edits.length, 1)
  assert.equal(
    (await run('inspect_brush', { id: o.id, object: 'source', motif: { ...address, copy: 5 } })).motif.edits
      .length,
    0,
  )
  const { context } = A.AssistantEdits.context(records.get(o.id).doc, ['source'])
  assert.equal(JSON.parse(context).layers[0].brush.tracks[0].details[2], 'Head')
  assert.ok(!context.includes('#ef3456') && !context.includes('"nodes"'))
})

test('Reviewed chat commands scope named motif changes and ask about ambiguous layers', () => {
  function ask(q, doc = insert()) {
    const { context, refs } = A.AssistantEdits.context(doc, ['source'])
    const r = A.StudioAssistant.suggest(E, { question: q, mode: 'chat', context }, { doc, refs })
    return r.commands?.length ? A.AssistantEdits.plan(E, doc, r.commands, refs).doc : null
  }
  const wider = ask('Make the lipid heads 20% wider on layer 1')
  assert.ok(Math.abs(model(wider).parts[2].nodes[0][0] / model(insert()).parts[2].nodes[0][0] - 1.2) < 1e-5)
  const short = ask('Shorten both tails on layer 2 by 25%', wider)
  const tails = model(short, { index: 1 })
  assert.equal(tails.edits.length, 2)
  assert.equal(tails.parts[0].nodes[0][1], -0.34)
  assert.ok(Math.abs(tails.parts[0].nodes.at(-1)[1] - (-0.34 + 0.306 * 0.75)) < 0.00001)
  const bent = ask('Bend the right tail of copy 3 on layer 1', short)
  assert.equal(model(bent, { copy: 2 }).parts[1].nodes.length, 3)
  assert.equal(model(bent, { copy: 3 }).parts[1].nodes.length, 2)
  const revised = ask('Color the left tail of the third copy on layer 1 orange', bent)
  assert.equal(model(revised, { copy: 2 }).parts[0].stroke, '#e27c36')
  const reset = ask('Restore the right tail of copy 3 on layer 1', revised)
  assert.equal(model(reset, { copy: 2 }).parts[1].nodes.length, 2)
  assert.equal(model(reset, { copy: 2 }).parts[0].stroke, '#e27c36')
  const pin = ask('Move point 1 of part 2 on marker 1 up 12%', insert('channel'))
  const marker = model(pin, { section: 'pins' })
  assert.ok(Math.abs(marker.parts[1].nodes[0][1] + 0.18) < 0.00001)
  const colored = ask('Color the left wall of marker 1 green', pin)
  assert.equal(model(colored, { section: 'pins' }).parts[0].fill, '#218c61')
  for (const q of [
    'Shorten tails by 25%',
    'Change the tail on layer 1 to blue',
    'Bend the tails on layer 1 and layer 2',
    'How do I make the heads on layer 1 blue?',
    'Make the heads on layer 1 brighter and purple',
    'Restore the heads on layer 2',
    'Shorten both tails on layer 1 by 102%',
    'Color part 21 of copy 97 on layer 1 blue',
  ])
    assert.equal(ask(q), null, q)
})
