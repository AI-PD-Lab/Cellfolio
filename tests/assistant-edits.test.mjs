import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { engine as E } from '../scripts/common.mjs'
import connected from '../desktop/connected.cjs'
const A = E.author.AssistantEdits
const project = () =>
  E.validate({
    name: 'Trial',
    w: 800,
    h: 650,
    things: [
      {
        kind: 'text',
        x: 10,
        y: 15,
        w: 170,
        h: 44,
        fs: 19,
        text: 'Unchanged',
        id: 'caption',
        color: '#AACCFF',
      },
      { kind: 'ellipse', id: 'cell', x: 180, y: 170, w: 155, h: 155, color: '#BAA9FF' },
      {
        kind: 'text',
        x: 150,
        y: 155,
        w: 90,
        h: 42,
        fs: 24,
        text: 'Reference',
        id: 'protected',
        locked: true,
      },
      {
        kind: 'text',
        x: 15,
        y: 16,
        w: 90,
        h: 42,
        fs: 24,
        text: 'hidden label',
        id: 'private',
        hidden: true,
      },
    ],
  })
test('Chat exposes bounded, untrusted metadata only for the selected or visible layers', () => {
  const d = project()
  d.sheets = [{ rows: [['private data']] }]
  d.things.push({
    id: 'sensitive',
    kind: 'image',
    src: 'data:image/png;base64,private',
    iconName: 'private.png',
    imageLab: { sources: [{ bytes: 'private' }] },
  })
  d.things.push({ id: 'data', kind: 'chart', chart: { values: ['private'], method: 'fit' } })
  const { refs, context } = A.context(d)
  assert.ok(!/sensitive|private|hidden label|caption|protected|data:image/.test(context))
  assert.equal(refs.get('L1'), 'caption')
  assert.equal(refs.has('L3'), false)
  assert.equal(JSON.parse(context).layers[2].locked, true)
  const only = A.context(d, ['caption'])
  assert.equal(only.refs.size, 1)
  assert.equal(JSON.parse(only.context).scope, 'selected')
  const limited = A.context({ ...d, things: Array(100).fill(d.things[0]) })
  assert.equal(JSON.parse(limited.context).omitted, 20)
  assert.ok(limited.context.length <= 16000)
})
test('A proposal uses transient references, native layers and aliases on one isolated copy', () => {
  const doc = project(),
    source = structuredClone(doc)
  const refs = A.context(doc, ['caption', 'cell']).refs
  const steps = [
    { op: 'set', ids: ['L1'], options: { values: { text: 'New label', fs: 25 } } },
    { op: 'align', ids: ['L1', 'L2'], options: { edge: 'left' } },
    { op: 'icon', as: 'antibody', options: { key: 'ab_igg', x: 510, y: 60, w: 110 } },
    { op: 'connect', options: { from: 'L2', to: '@antibody' } },
    { op: 'bioBrush', options: { preset: 'bilayer', w: 320, h: 95, x: 270, y: 415 } },
    { op: 'shape', options: { type: 'organic' } },
  ]
  const r = A.plan(E, doc, steps, refs)
  assert.deepEqual(doc, source)
  assert.deepEqual(steps[1].ids, ['L1', 'L2'])
  assert.equal(r.doc.things[0].text, 'New label')
  assert.equal(r.doc.things[1].x, r.doc.things[0].x)
  assert.equal(r.changes.length, 6)
  assert.equal(r.changes[0].previous, 'Unchanged')
  assert.equal(r.doc.things[5].from, 'cell')
  assert.equal(r.doc.things[5].to, r.doc.things[4].id)
  assert.equal(r.doc.things[6].ribbon.preset, 'bilayer')
  assert.equal(r.doc.things[7].parametric.type, 'organic')
})
test('Proposals cannot resolve original IDs, select other layers, load files or change data', () => {
  const doc = project(),
    source = structuredClone(doc),
    refs = A.context(doc, ['caption']).refs
  const move = { op: 'move', ids: ['L1'], options: { dx: 4 } }
  for (const cmd of [
    { ...move, ids: ['caption'] },
    { ...move, ids: ['L2'] },
    { ...move, ids: ['@other'] },
    { ...move, ids: undefined },
    { op: 'delete', ids: ['L1'] },
    { op: 'canvas', options: { name: 'Edited' } },
    { op: 'set', ids: ['L1'], options: { values: { hidden: true } } },
    { op: 'set', ids: ['L1'], options: { values: { text: 'file:///tmp/x' } } },
    { op: 'set', ids: ['L1'], options: { values: { imageLab: {} } } },
    { op: 'connect', options: { from: 'L1', to: 'protected' } },
    { op: 'add', options: { objects: [{ kind: 'image', src: 'data:image/png;base64,private' }] } },
    { op: 'chartStyle', ids: ['L1'], options: { values: { series: [{ label: 'fake' }] } } },
    JSON.parse('{"op":"set","ids":["L1"],"options":{"values":{"__proto__":{"bad":true}}}}'),
  ])
    assert.throws(() => A.plan(E, doc, [move, cmd], refs))
  assert.throws(() => A.plan(E, doc, Array(49).fill(move), refs))
  assert.deepEqual(doc, source)
  assert.equal({}.bad, undefined)
})
test('Review requires a real context read and a bounded JSON reply', () => {
  const answer = '{"summary":"Align labels","commands":[]}'
  assert.throws(() => connected.proposal(answer, false), /inspect/)
  assert.throws(() => connected.proposal('plain text', true), /valid proposal/)
  assert.deepEqual(connected.proposal(answer, true), { text: 'Align labels', used: true, commands: [] })
})
test('One temporary MCP tool supplies names and settings, only a summary read earns the receipt', async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'cellfolio-context-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const session = await connected.describeTools(E.author, null, true)
  const { context } = A.context(project())
  const server = connected.prepare(dir, context, session)
  const call = (args) => ({ method: 'tools/call', params: { name: 'current_figure', arguments: args } })
  const run = (requests) => {
    const child = spawnSync(process.execPath, [server], {
      encoding: 'utf8',
      input: requests.map((r, i) => JSON.stringify({ jsonrpc: '2.0', id: i + 1, ...r })).join('\n') + '\n',
    })
    assert.equal(child.status, 0, child.stderr)
    return child.stdout
      .trim()
      .split('\n')
      .map((s) => JSON.parse(s).result)
  }
  const rpc = run([
    { method: 'tools/list' },
    call({ action: 'guide', op: 'chartStyle' }),
    call({ action: 'find', query: 'IgG antibody', section: 'icon' }),
    call({ action: 'find', query: 'Lipid bilayer' }),
    call({ action: 'guide', op: 'constructor' }),
    call({ action: 'do' }),
    call({ file: 'data' }),
  ])
  const read = (v) => JSON.parse(v.content[0].text)
  assert.equal(rpc[0].tools.length, 1)
  assert.equal(rpc[0].tools[0].annotations.readOnlyHint, true)
  assert.equal(read(rpc[1]).fields.grid.type, 'string')
  assert.ok(read(rpc[2]).items.some((item) => item.options.key === 'ab_igg'))
  assert.equal(read(rpc[3]).items[0].options.preset, 'bilayer')
  assert.ok(rpc.slice(4).every((r) => r.isError))
  assert.equal(existsSync(path.join(dir, 'used')), false)
  assert.equal(run([call({})])[0].content[0].text, context)
  assert.equal(existsSync(path.join(dir, 'used')), true)
})
