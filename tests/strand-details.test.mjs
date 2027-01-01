import { test } from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'

const A = E.author,
  D = A.StrandDetails
const blank = E.validate({ name: 'Editable strands', w: 900, h: 600, things: [] })
function drawing(d = {}, options = {}) {
  const op = {
    op: 'dna',
    options: {
      id: 's',
      x: 110,
      y: 190,
      w: 673,
      h: 168,
      unit: 70,
      duplex: { sites: 20, look: 'tiles', ...d },
      ...options,
    },
  }
  return A.edit(blank, [op]).doc
}
const revise = (doc, options, op = 'dnaStyle') => A.edit(doc, [{ op, ids: ['s'], options }]).doc
const paint = (from, to, values, strand = 'A') => ({ action: 'paint', strand, from, to, values })
const arch = (from, to, amount = 1, strand = 'both') => ({ action: 'arch', from, to, strand, amount })
const strand = (d) => d.things[0].duplex
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-6, x + ' vs ' + y)
const layers = (d) => D.expand(strand(d))
const ring = {
  closed: true,
  points: [
    [0.2, 0.19],
    [0.77, 0.16],
    [0.83, 0.8],
    [0.22, 0.82],
  ],
  smooth: true,
}
test('Display edits keep the original letters, the opposite strand, the ends and the path. Only contiguous equal edits share a range.', () => {
  const source = drawing({ ends: [1, 3, 2, 1] })
  const snap = JSON.stringify(source)
  const style = { mark: 'pin', color: '#c83755', weight: 1.75, rail: '#770D31', width: 0.75 }
  const edited = revise(source, paint(4, 11, style))
  const split = revise(edited, paint(5, 8, { mark: 'diamond', color: null }))
  const rows = layers(split)
  assert.deepEqual(rows[1], layers(source)[1])
  for (let i = 0; i < 20; i++)
    assert.deepEqual(
      rows[0][i],
      i < 3 || i >= 11
        ? {}
        : i === 3 || i >= 8
          ? style
          : { mark: 'diamond', weight: 1.75, rail: '#770D31', width: 0.75 },
    )
  assert.equal(strand(split).details.length, 3)
  const merge = revise(split, paint(5, 8, { mark: 'pin', color: '#c83755' }))
  assert.deepEqual(merge, edited)
  assert.deepEqual(revise(merge, { action: 'reset', strand: 'A', from: 4, to: 11 }), source)
  assert.equal(JSON.stringify(source), snap)
  assert.deepEqual(edited.things[0].points, source.things[0].points)
  assert.deepEqual(D.strip(strand(split)), strand(source))
  assert.equal(strand(split).sequence, undefined)
  const single = revise(edited, { values: { single: true } })
  assert.throws(() => revise(single, paint(2, 3, style, 'B')), /strand A/)
  assert.deepEqual(revise(single, { values: { single: false } }), edited)
})
test('Lift moves only the selected rail. Arch height interpolates smoothly without crossing specified limits, including around a ring.', () => {
  const raised = revise(drawing(), arch(5, 11, 1.35, 'A'))
  const d = strand(raised),
    g = D.geometry(raised.things[0])
  const y = g.axis(0.5).y
  near(g.side(0, 7.5 / 20)[1], y - 2.35 * g.half)
  near(g.side(1, 7.5 / 20)[1], y + g.half)
  near(g.side(0, 0.1)[1], y - g.half)
  const profiles = D.expand(d),
    eps = 0.000001
  for (let i = 0; i < 20; i++) {
    const h = (t) => D.shift(profiles, 0, t, false)
    const t = (i + 0.5) / 20
    near(h(t), profiles[0][i].lift || 0)
    assert.ok(Math.abs((h(t - eps) + h(t + eps) - 2 * h(t)) / eps) < 0.002)
  }
  const wrap = revise(drawing({}, ring), paint(20, 20, { lift: 1.8 }))
  const ar = layers(wrap)
  near(D.shift(ar, 0, 0, true), D.shift(ar, 0, 1, true))
  for (let i = 0; i <= 2000; i++) {
    const h = D.shift(ar, 0, i / 2000, true)
    assert.ok(h >= 0 && h <= 1.80000001)
  }
  const info = A.inspectBrush(raised.things[0], { offset: 3, limit: 4 })
  assert.equal(info.schematic, true)
  assert.equal(info.total, 20)
  assert.equal(info.positions[0].position, 4)
  assert.equal(info.positions[0].A.values, undefined)
  assert.deepEqual(info.positions[1].A.values, profiles[0][4])
  assert.equal(info.nextOffset, 7)
})
test('Fitting displaced brush bounds preserves page coordinates, rotation and the tangent geometry', () => {
  const cut = drawing(
    { look: 'letters' },
    {
      points: [
        [0, 0.32],
        [0.55, 0.18],
        [1, 0.4],
      ],
      h: 71,
      unit: 121,
      smooth: true,
    },
  )
  const handles = revise(cut, { action: 'handles' }, 'brushEdit')
  const d = revise(handles, arch(3, 18, 1.65))
  d.things[0].rot = 29
  const before = d.things[0],
    after = revise(d, { action: 'fit' }).things[0]
  assert.ok(after.h > before.h && after.w >= before.w)
  const page = (o, p) => {
    const a = (o.rot * Math.PI) / 180,
      u = p[0] - o.w / 2,
      v = p[1] - o.h / 2
    return [
      o.x + o.w / 2 + u * Math.cos(a) - v * Math.sin(a),
      o.y + o.h / 2 + u * Math.sin(a) + v * Math.cos(a),
    ]
  }
  const g = D.geometry(before),
    h = D.geometry(after)
  near(g.length, h.length)
  for (let j = 0; j <= 100; j++)
    for (const row of [0, 1]) {
      const p = page(before, g.side(row, j / 100)),
        q = page(after, h.side(row, j / 100))
      near(p[0], q[0])
      near(p[1], q[1])
    }
  const [x, y, w, height] = D.bounds(after)
  assert.ok(x >= -1e-6 && y >= -1e-6 && x + w <= after.w + 1e-6 && y + height <= after.h + 1e-6)
})
test('Local ranges survive splitting, resizing, trimming, reopening and changing the stroke style', () => {
  const style = { mark: 'capsule', width: 0.8, rail: '#3d93ac' }
  const original = revise(drawing(), paint(7, 15, style, 'both'))
  const trimmed = revise(original, { values: { ends: [8, 1, 1, 8], look: 'beads' } })
  assert.deepEqual(layers(trimmed), layers(original))
  const info = A.inspectBrush(trimmed.things[0], {})
  assert.equal(info.positions[6].A.visible, false)
  assert.equal(info.positions[6].B.visible, true)
  assert.equal(info.positions[6].B.values.mark, 'capsule')
  const small = revise(original, { values: { sites: 11 } })
  assert.deepEqual(
    layers(small),
    layers(original).map((s) => s.slice(0, 11)),
  )
  const split = revise(original, { action: 'cut', at: 0.5 }, 'brushEdit')
  assert.equal(split.things.length, 2)
  const [a, b] = split.things.map((o) => D.expand(o.duplex))
  assert.deepEqual(
    a.map((row, i) => row.concat(b[i])),
    layers(original),
  )
  assert.ok(split.things.every((o) => A.inspectBrush(o, {}).schematic))
  const circle = revise(drawing({}, ring), paint(3, 13, style, 'B'))
  const opened = revise(circle, { action: 'cut', at: 0.25 }, 'brushEdit')
  assert.deepEqual(
    layers(opened),
    layers(circle).map((v) => v.slice(5).concat(v.slice(0, 5))),
  )
  assert.deepEqual(E.validate(JSON.parse(JSON.stringify(opened))), opened)
})
test('Reject unsafe paint and impossible ranges before changing any drawing', () => {
  const d = drawing(),
    snapshot = JSON.stringify(d)
  for (const op of [
    paint(0, 1, { mark: 'pin' }),
    paint(4, 2, { mark: 'disc' }),
    paint(2, 21, { mark: 'rung' }),
    paint(1, 7, { mark: '__proto__' }),
    paint(1, 1, { mark: 'disc' }, 'wrong'),
    paint(1, 5, { ink: 'url(#ref)' }),
    paint(1, 4, { rail: '#c8cd45"' }),
    paint(1, 2, { values: {} }),
    paint(1, 2, { showRail: 'false' }),
    paint(14, 15, { width: 2 }),
    paint(1, 2, { span: NaN }),
    paint(3, 6, { weight: 0 }),
    arch(7, 9, 3),
    arch(5, 10, 0),
    { action: 'reset', from: 1, to: 2, values: { lift: 1 } },
    { action: 'fit', from: 4 },
    { action: 'style', from: 1, values: {} },
    { values: { details: [null] } },
    { values: { details: [{ from: 2, values: { color: 'red' } }] } },
  ])
    assert.throws(() => revise(d, op))
  assert.throws(() => D.validate(20, new Array(361)))
  assert.throws(() => D.validate(20, new Array(3)))
  assert.equal(JSON.stringify(d), snapshot)
  assert.deepEqual(D.rails([{}, { showRail: false }, { rail: '#233366' }, {}], 0, 4, '#233366', 2), [
    { start: 0, end: 1, color: '#233366', width: 2 },
    { start: 2, end: 4, color: '#233366', width: 2 },
  ])
})

test('All local symbols remain vector geometry in exports, with no gaps in the saved drawing', async () => {
  const modes = ['rungs', 'letters', 'beads', 'twist', 'tiles']
  for (const look of modes) {
    let d = drawing({ look, labels: false, sites: 24, colors: false })
    Object.keys(D.marks).forEach((mark, i) => {
      d = revise(
        d,
        paint(
          i * 3 + 1,
          i * 3 + 3,
          { mark, color: '#a62657', rail: '#005476', weight: 1.55, width: 0.84, ink: '#ffffff' },
          'both',
        ),
      )
    })
    d = revise(d, arch(8, 15, 1.3, 'B'))
    const out = await E.writeAffinity(d)
    assert.equal(out.report.totals.rendered, 0)
    assert.equal(out.report.totals.images, 0)
    assert.ok(out.report.totals.curves + out.report.totals.shapes > 20)
    const raw = await E.readAffinity({ name: 'Styles.af', bytes: out.data.toString('base64') })
    const recovered = E.validate(A.AffinityDocuments.convert(raw, 'Styles.af').project)
    assert.ok(recovered.things.some((o) => o.kind === 'path'))
    assert.ok(recovered.things.every((o) => !o.src))
  }
})
test('Chat previews explicit range edits without copying the drawing contents. Ambiguous changes have no commands.', () => {
  const source = drawing({ look: 'letters' })
  const { context, refs } = A.AssistantEdits.context(source, ['s'])
  const ask = (question) =>
    A.StudioAssistant.suggest(E, { question, mode: 'chat', context }, { doc: source, refs })
  const apply = (question) => {
    const r = ask(question)
    assert.ok(r.commands?.length, question)
    assert.doesNotMatch(JSON.stringify(r.commands), /sequence|details|points/)
    const plan = A.AssistantEdits.plan(E, source, r.commands, refs)
    return layers(plan.doc)
  }
  const gold = apply('Color positions 4 to 7 on strand B gold')
  assert.deepEqual(gold[0], layers(source)[0])
  assert.equal(gold[1][3].color, '#d49e17')
  assert.deepEqual(gold[1][7], {})
  const pins = apply('Use pins at positions 4 through 6 on both strands')
  assert.equal(pins[0][5].mark, 'pin')
  assert.deepEqual(pins[0], pins[1])
  assert.equal(apply('Make positions 10 to 13 on strand B diamonds')[1][11].mark, 'diamond')
  assert.equal(apply('Color the backbone at position 6 on strand A #b24654')[0][5].rail, '#b24654')
  assert.equal(apply('Set the line weight of positions 5 to 9 on strand A to 150%')[0][6].weight, 1.5)
  assert.equal(apply('Set the symbol length of positions 4–9 on both strands to 65%')[1][4].span, 0.65)
  assert.ok(apply('Arch positions 4 through 10 on both strands by 90%')[1][6].lift === 0.9)
  assert.ok(apply('Raise positions 5–11 on strand A into an arch')[0][7].lift === 1)
  assert.equal(apply('Show only the backbone for positions 1-3 on strand B')[1][0].mark, 'none')
  for (const q of [
    'Color position 5 on strand A blue then hide the page',
    'Make position 91 on strand B red',
    'Make positions 1–9 on both strands 150% longer',
    'Use pins on positions 8 to 3 on strand A',
  ]) {
    assert.ok(!ask(q).commands?.length, q)
  }
  const invalid = [
    { action: 'style', values: { look: 'twist' } },
    paint(1, 2, { sequence: 'invalid' }),
    { ...arch(1, 2), strand: undefined },
  ]
  for (const options of invalid)
    assert.throws(() => A.AssistantEdits.plan(E, source, [{ op: 'dnaStyle', ids: ['L1'], options }], refs))
  assert.doesNotMatch(JSON.stringify(context), /sequence|details|points/)
})
test('The same MCP edits apply after preview and package reopening. The source stays separate.', async () => {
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
  const { id } = await run('import_figure', { project: drawing() })
  const guide = await run('editor_guide', { command: 'dnaStyle' })
  assert.ok(guide.actions.includes('paint') && guide.marks.pin)
  const reply = await run('assist_figure', {
    id,
    ids: ['s'],
    question: 'Color positions 4–8 on strand B gold',
    preview: true,
  })
  assert.equal(reply.saved, false)
  assert.ok(reply.preview.startsWith('data:image/png;base64,'))
  assert.equal(saved.size, 1)
  const child = await run('edit_figure', {
    id,
    commands: [...reply.commands, { op: 'dnaStyle', ids: ['s'], options: arch(2, 9, 1.3, 'A') }],
  })
  const out = await run('inspect_brush', { id: child.id, object: 's', offset: 3, limit: 5 })
  assert.equal(out.nextOffset, 8)
  assert.equal(out.positions[0].B.values.color, '#d49e17')
  assert.ok(out.positions[0].A.values.lift > 0)
  const pack = await run('export_figure', { id: child.id, format: 'package', includeSources: true, previews: true })
  const copy = E.validate(A.ProjectPackage.read(Buffer.from(pack.resource.blob, 'base64')))
  assert.deepEqual(strand(copy), strand(saved.get(child.id).doc))
  assert.equal(strand(saved.get(id).doc).details, undefined)
  const reset = await run('assist_figure', {
    id: child.id,
    ids: ['s'],
    question: 'Reset positions 4 to 8 on strand B',
  })
  assert.equal(reset.commands[0].options.action, 'reset')
})
