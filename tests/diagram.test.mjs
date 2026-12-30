import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E, library } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
const A = E.author,
  M = A.Diagrams
const index = new Map(library.map((o) => [o.id, o]))
const base = { name: 'Assay overview', w: 1200, h: 820, things: [] }
const insert = (options = {}) => ({ op: 'diagram', options: { id: 'plan', ...options } })
const edit = (action, options = {}) => ({ op: 'diagram', ids: ['plan'], options: { action, ...options } })
const draw = (...commands) => A.edit(base, commands).doc
const build = (options) => draw(insert(options)).things[0]
const release = (options) => draw(insert(options), edit('release'))
const scene = (o) => M.layout(o, index)
test('Every gallery example is rendered from native layers, round-trips and separates into grouped steps', async () => {
  assert.equal(M.catalog().length, 14)
  for (const { id: preset } of M.catalog()) {
    const layer = build({ preset })
    const placed = scene(layer),
      data = A.diagramInfo(layer)
    assert.equal(placed.nodes.length, layer.diagram.steps.length)
    assert.deepEqual(data.warnings, [], preset)
    const plain = E.validate({ ...base, things: [JSON.parse(JSON.stringify(layer))] })
    assert.deepEqual(plain.things[0].diagram, layer.diagram)
    const out = release({ preset })
    assert.equal(out.things.length, placed.things.length)
    assert.ok(out.things.some((o) => o.group))
    const ids = new Set(out.things.map((o) => o.id))
    for (const z of out.things) {
      assert.ok([z.x, z.y, z.w, z.h].every(Number.isFinite))
      if (z.route) {
        assert.ok(ids.has(z.from) && ids.has(z.to))
        assert.ok(!ids.has('plan'))
      }
      if (z.typeset) assert.ok(!A.TypeLayout.layout(z).overflow, preset + ': ' + z.text)
    }
    const bytes = await E.graphics().svg(plain)
    assert.doesNotMatch(bytes, /NaN|undefined|Infinity|<script/)
    if (layer.diagram.steps.some((t) => t.icon)) assert.match(bytes, /data:image\/svg/)
  }
})
test('Responsive steps wrap into rows and back. Forward sequence follows serpentine numbering', () => {
  const o = build({ preset: 'vision', w: 1024, h: 244 })
  const rows = (u) => new Set(scene(u).nodes.map((v) => v.y))
  assert.equal(rows(o).size, 1)
  const wrapped = { ...o, w: 620, h: 520 }
  assert.equal(rows(wrapped).size, 2)
  const nodes = scene(wrapped).nodes
  assert.ok(nodes[0].x < nodes[2].x && nodes[2].x === nodes[3].x && nodes[5].x < nodes[3].x)
  assert.equal(rows({ ...o, w: 220, h: 1550 }).size, 6)
  const fixed = build({ preset: 'vision', values: { columns: 2 } })
  assert.equal(rows(fixed).size, 3)
  const moved = draw(
    insert({ preset: 'vision' }),
    edit('move', { step: 's6', at: 1 }),
    edit('add', { at: 0, values: { title: 'Read image' } }),
    edit('step', { step: 's6', values: { title: 'Summary' } }),
  ).things[0]
  assert.equal(moved.diagram.steps[2].title, 'Summary')
  assert.equal(scene(moved).edges[1].to, 's6')
  assert.equal(scene(moved).nodes[0].id, 's7')
})
test('Readable outlines create a directed graph, reject scripts as graph commands and retain custom edges', () => {
  const input =
    'flowchart TD\nA[Data] --> B{Complete?}\nB -->|Yes| C[Analyze]\nB -->|No| D[Flag gaps]\nD --> A'
  const o = build({ outline: input })
  assert.equal(o.diagram.steps[1].shape, 'diamond')
  assert.equal(o.diagram.direction, 'down')
  assert.equal(o.diagram.links[2].label, 'No')
  const back = scene(o).things.find((o) => o.layerName === 'Flag gaps → Data')
  assert.equal(back.route.mode, 'nodes')
  assert.equal(back.route.nodes.length, 2)
  const operations = [
    insert({ outline: input }),
    edit('link', { from: 'A', to: 'C', values: { dashed: true, label: 'Later' } }),
    edit('move', { step: 'A', at: 3 }),
    edit('unlink', { from: 'B', to: 'D' }),
    edit('remove', { step: 'D' }),
  ]
  const changed = draw(...operations).things[0]
  assert.equal(changed.diagram.steps[2].id, 'A')
  assert.equal(changed.diagram.links.length, 3)
  assert.ok(changed.diagram.links.find((e) => e.from === 'A' && e.to === 'C').dashed)
  assert.equal(draw(...operations, edit('automatic')).things[0].diagram.links, undefined)
  const x = build({ outline: 'First visit\tBaseline\tDay 0\nFinal visit\tOutcome\tDay 6' })
  assert.equal(x.diagram.layout, 'timeline')
  assert.equal(M.parse('A -> B -> C').steps.length, 3)
  assert.throws(() => M.parse('graph LR\nclick A x\nA --> B'))
})
test('Rotated diagrams retain orthogonal nodes, label angles and linked endpoints on release', () => {
  const d = release({ preset: 'publication', rot: 31 })
  const e = d.things.find((o) => o.route?.label === 'Yes')
  assert.equal(e.route.mode, 'nodes')
  assert.equal(e.route.labelRotation, 31)
  const old = { ...e }
  const src = d.things.find((o) => o.id === e.from)
  src.x += 65
  A.geometry.connect(d.things)
  assert.notEqual(old.x, e.x)
})
test('Gantt bars use the numeric axis and zero-length intervals become milestones', () => {
  const o = build({ outline: 'Task | | | | | -4 | 4\nCheck | | | | | 4 | 4\nAnother | | | | | 1 | 3' })
  const { things, nodes } = scene(o)
  const bars = things.filter((o) => o.layerName === 'Duration')
  assert.equal(nodes[0].start, -4)
  assert.ok(Math.abs(bars[0].w / bars[1].w - 4) < 1e-8)
  assert.equal(things.find((o) => o.layerName === 'Milestone').rot, 45)
})
test('Long text, varied paper sizes and wide icon aspect ratios retain finite native dimensions', () => {
  for (const layout of Object.keys(M.layouts))
    for (const [w, h] of [
      [350, 980],
      [700, 350],
      [600, 600],
    ]) {
      const o = build({
        w,
        h,
        values: {
          layout,
          steps: [
            'The first long step has several explanatory fragments',
            { title: 'B', note: '第二次测量', icon: 'ml_vector' },
            'C',
            'D',
            'E',
            'F',
            'G',
            'H',
            'I',
          ],
        },
      })
      const t = scene(o)
      assert.ok(
        t.things.every(
          (x) =>
            Number.isFinite(x.w) &&
            Number.isFinite(x.x) &&
            Number.isFinite(x.y) &&
            Number.isFinite(x.h) &&
            x.w >= 0 &&
            x.h >= 0,
        ),
      )
      assert.ok(
        t.nodes.every(
          (r) => r.x >= -0.01 && r.x + r.w <= w + 0.01 && r.y >= -0.01 && r.y + r.h <= h + 0.01,
        ),
        layout,
      )
    }
})
test('Unknown library references, graph edges, payloads, colors and bounds are rejected atomically', () => {
  for (const values of [
    { steps: [] },
    { steps: ['a'], links: [['s1', 's2']] },
    { steps: [{ title: 'A', id: '__proto__' }] },
    { steps: Array(49).fill('X') },
    {
      steps: ['A', 'B'],
      links: [
        ['s1', 's2'],
        ['s1', 's2'],
      ],
    },
    { steps: [{ title: 'X', icon: 'no-such-icon' }] },
    { steps: [{ title: 'A', start: 2, end: 1 }] },
    { steps: [{ title: 'Text', src: 'data:x' }] },
    { gap: 500 },
    { columns: -1 },
    { title: 'x'.repeat(121) },
    { ink: '#12345g' },
    { layout: 'protocol' },
    { style: 'glass' },
    { links: [{ from: 's1', to: 's1' }] },
  ])
    assert.throws(() => build({ values }))
  assert.throws(() => draw(insert(), edit('remove', { step: 'no' })))
  assert.throws(() => draw(insert(), edit('step', { step: 's1', values: { id: 'altered' } })))
  assert.deepEqual(base.things, [])
})
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
test('The guide, preview, inspect and edit MCP tools share a validated schema and the same project IDs', async () => {
  const api = service(E, memory(), 'http://127.0.0.1:4173')
  const g = await api.execute('diagram_guide', {})
  assert.equal(g.presets.length, M.catalog().length)
  const parsed = await api.execute('diagram_guide', { outline: 'A → B' })
  assert.equal(parsed.spec.links[0].to, 'B')
  assert.equal((await api.execute('editor_guide', { command: 'diagram' })).layouts.lanes, 'Swimlanes')
  const project = await api.execute('import_figure', { project: base })
  const v = await api.execute('edit_figure', { id: project.id, commands: g.examples })
  const info = await api.execute('inspect_diagram', { id: v.id, object: v.named.journey[0] })
  assert.equal(info.spec.steps[1].id, 's3')
  assert.ok(info.edges.some((e) => e.label === 'Review'))
  assert.equal(info.nodes.length, 5)
  assert.equal(info.layerCount, 35)
  const rows = await api.execute('workspace_guide', { query: 'swimlanes' })
  assert.ok(rows.items.some((v) => v.mcp?.command === 'diagram' || v.id === 'diagram'))
})
test('Assistant proposals only revise diagrams through explicit context references', () => {
  const x = A.AssistantEdits
  const proposal = x.plan(
    E,
    base,
    [{ op: 'diagram', options: { preset: 'vision', values: { style: 'solid' } } }],
    new Map(),
  )
  const d = proposal.doc
  assert.equal(d.things[0].kind, 'diagram')
  const { refs, context } = x.context(d)
  assert.ok(JSON.stringify(context).includes('Embedding'))
  const action = {
    op: 'diagram',
    ids: ['L1'],
    options: { action: 'step', step: 's3', values: { title: 'Projection' } },
  }
  const next = x.plan(E, d, [action], refs)
  assert.equal(next.doc.things[0].diagram.steps[2].title, 'Projection')
  assert.throws(() => x.plan(E, d, [{ ...action, ids: [] }], refs))
  assert.throws(() => x.plan(E, d, [{ ...action, options: { action: 'release' } }], refs))
})

test('Print proof checks type size and contrast inside diagrams, and sub-icons are credited', () => {
  const doc = draw(insert({ preset: 'cells', w: 155, h: 100, values: { style: 'paper', ink: '#eeeeee' } }))
  const report = A.Preflight.analyze(doc)
  assert.ok(report.issues.some((v) => v.code === 'small' && v.id === 'plan'))
  assert.ok(report.issues.some((v) => v.code === 'diagramContrast'))
  const credits = E.graphics().credits(doc)
  assert.match(credits, /lymphocyte/i)
  assert.match(credits, /Cellfolio original artwork/i)
})
