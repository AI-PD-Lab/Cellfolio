import assert from 'node:assert/strict'
import test from 'node:test'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
import { scienceService } from '../scripts/science.mjs'
function memory(science) {
  const entries = new Map()
  const store = {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
  return { ...service(E, store, 'http://127.0.0.1:4173', science), entries }
}

const ref = (s) => ({ $ref: s })
const draw = (as, commands) => ({ as, tool: 'edit_figure', arguments: { commands } })
const label = (s, x = 25) => ({ op: 'text', options: { x, y: 45, text: s } })
const first = { steps: [draw('notes', [label('Read $ref as text')])] }
const sci = scienceService()
sci?.close()
const active = { skip: sci ? false : 'Requires a local science environment' }

test('A mixed editor workflow commits one revision and its identifiers stay valid', async () => {
  const api = memory()
  const g = await api.execute('workflow_guide')
  assert.deepEqual(g.tools, ['edit_figure'])
  assert.deepEqual(Object.keys(g.examples), ['drawing'])
  const step = await api.execute('workflow_guide', { tool: 'edit_figure' })
  assert.ok(step.arguments.properties.commands)
  assert.equal(step.arguments.properties.id, undefined)
  const r = await api.execute('run_workflow', g.examples.drawing)
  assert.equal(api.entries.size, 1)
  assert.equal(r.steps.length, 2)
  const chk = await api.read(r.id)
  const [a, b] = chk.doc.things
  assert.equal(r.steps[0].refs['named.cell.0'], a.id)
  assert.equal(r.steps[1].refs['named.title.0'], b.id)
  assert.ok(a.group)
  assert.equal(a.group, b.group)
  const changed = await api.execute('run_workflow', { id: r.id, ...first, name: 'Another version' })
  assert.equal(api.entries.size, 2)
  assert.equal(changed.parent, r.id)
  assert.equal((await api.read(changed.id)).doc.things.at(-1).text, 'Read $ref as text')
  assert.deepEqual(await api.read(r.id), chk)
})

test('Preview, proof thresholds and late errors leave the library intact', async () => {
  const api = memory()
  const dry = await api.execute('run_workflow', { ...first, dryRun: true, preview: !!E.graphics.png })
  assert.ok(dry.dryRun)
  if (E.graphics.png) assert.ok(dry.preview.startsWith('data:image/png;base64,'))
  assert.equal(api.entries.size, 0)
  const off = { steps: [draw('badBounds', [label('Outside', 2000)])], proof: { require: 'noErrors' } }
  const blocked = await api.execute('run_workflow', off)
  assert.equal(blocked.dryRun, true)
  assert.equal(blocked.id, undefined)
  assert.equal(blocked.proof.blocked, true)
  assert.ok(blocked.proof.issues.some((v) => v.code === 'outside'))
  assert.equal(api.entries.size, 0)
  const saved = await api.execute('run_workflow', { ...off, proof: { require: 'report' } })
  assert.equal(saved.proof.blocked, false)
  assert.equal(api.entries.size, 1)
  const before = await api.read(saved.id)
  const steps = [...first.steps, draw('miss', [{ op: 'move', ids: ['absent'], options: { dx: 1 } }])]
  await assert.rejects(api.execute('run_workflow', { id: saved.id, steps }), /Step 2 \(miss/)
  assert.equal(api.entries.size, 1)
  assert.deepEqual(await api.read(saved.id), before)
})

test('Only declared tools, identity references and top-level save options are accepted', async () => {
  const { entries, execute } = memory()
  const options = { text: 'Hi', x: 10, y: 15 }
  const f = first.steps[0]
  for (const other of [
    f,
    { ...f, as: '9st' },
    { ...f, as: 'next', tool: 'manage_figure' },
    { ...f, as: 'inner', tool: 'run_workflow' },
    { ...f, as: 'a', arguments: { ...f.arguments, id: 'fake' } },
    { ...f, as: 'a', arguments: { ...f.arguments, dryRun: false } },
    { ...f, as: 'a', arguments: { ...f.arguments, preview: false } },
    draw('a', [{ op: 'text', options: { ...options, text: ref('notes.__proto__') } }]),
    draw('a', [{ op: 'text', options: { ...options, text: ref('later.selection.0') } }]),
    draw('a', [{ op: 'text', options: { ...options, text: ref('notes.name') } }]),
    draw('a', [{ op: 'text', options: { ...options, text: { ...ref('notes.board'), value: 'x' } } }]),
    draw('a', [{ op: 'move', ids: [ref('notes.selection.1')], options: { dx: 1 } }]),
    draw('a', Array(601).fill(label('Big'))),
  ])
    await assert.rejects(execute('run_workflow', { steps: [f, other] }))
  await assert.rejects(execute('run_workflow', { steps: [] }))
  await assert.rejects(execute('run_workflow', { steps: Array(31).fill(f) }))
  assert.equal(entries.size, 0)
})

test('Two concurrent operations with identical step labels never share documents or references', async () => {
  const api = memory()
  const both = await Promise.all(
    ['One', 'Two'].map((name) =>
      api.execute('run_workflow', {
        name,
        steps: [
          draw('a', [label(name)]),
          draw('b', [{ op: 'move', ids: [ref('a.selection.0')], options: { dx: 30 } }]),
        ],
      }),
    ),
  )
  assert.notEqual(both[0].steps[0].refs['selection.0'], both[1].steps[0].refs['selection.0'])
  for (const r of both) {
    const { doc } = await api.read(r.id)
    assert.equal(doc.things.length, 1)
    assert.equal(doc.things[0].text, r.name)
    assert.equal(doc.things[0].x, 55)
  }
})

test('Examples produce linked worksheet, image and analysis content through MCP', active, async (t) => {
  const science = scienceService()
  t.after(() => science.close())
  const api = memory(science)
  const { examples } = await api.execute('workflow_guide')
  for (const k of ['analysis', 'images']) {
    const args = examples[k]
    if (k === 'images')
      args.steps.push(
        draw('pair', [
          {
            op: 'align',
            ids: [ref('im.object'), ref('results.outputs.0.object')],
            options: { edge: 'top' },
          },
        ]),
      )
    const response = await api.rpc({
      jsonrpc: '2.0',
      id: 10,
      method: 'tools/call',
      params: { name: 'run_workflow', arguments: args },
    })
    assert.equal(response.result.isError, undefined, response.result.content[0].text.slice(0, 200))
    const r = JSON.parse(response.result.content[0].text)
    const { doc } = await api.read(r.id)
    assert.equal(doc.sheets.length, 1)
    const graph = doc.things.find((v) => v.kind === 'chart')
    assert.equal(graph.chart.link.sheet, doc.sheets[0].id)
    assert.equal(r.steps[1].refs['outputs.0.object'], graph.id)
    if (k === 'images') {
      assert.equal(doc.sheets[0].imageResult.image, r.steps[0].refs.object)
      assert.equal(doc.sheets[0].headers[1], 'Area')
      assert.equal(doc.things[0].y, graph.y)
    }
  }
  assert.equal(api.entries.size, 2)
  const invalid = structuredClone(examples.analysis)
  invalid.steps[1].arguments.options = { columns: [99] }
  await assert.rejects(api.execute('run_workflow', invalid), /Step 2/)
  assert.equal(api.entries.size, 2)
})
