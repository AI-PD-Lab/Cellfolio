import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
const A = E.author,
  R = A.Routes,
  B = A.BranchArrows
const rect = (id, x, y) => ({ id, x, y, w: 120, h: 80, kind: 'rect', color: '#98bac2' })
const paper = E.validate({
  name: 'Organization',
  w: 900,
  h: 640,
  things: [rect('in', 50, 270), rect('top', 680, 40), rect('mid', 680, 270), rect('out', 680, 500)],
})
const op = (options, ids) => ({ op: 'branch', options, ids })
const edit = (action, options = {}) => op({ action, ...options }, ['fork'])
const insert = (opts = {}) => op({ id: 'fork', ...opts }, ['in', 'top', 'mid', 'out'])
const play = (...commands) => A.edit(paper, commands).doc
const last = (d) => d.things.at(-1)
const near = (a, b) => {
  assert.equal(a.length, b.length)
  for (let i = 0; i < a.length; i++) assert.ok(Math.abs(a[i] - b[i]) < 0.0005, a + ' vs ' + b)
}
test('linked branches attach to facing edges and follow moves without drift', () => {
  const d = play(insert({ route: { startPad: 9, endPad: 8 } }))
  const o = last(d),
    v = B.worldInfo(o)
  assert.equal(o.from, 'in')
  near(v.start, [179, 310])
  near(v.end, [672, 310])
  for (let i = 0; i < 3; i++) near(v.branches[i].point, [672, 80 + 230 * i])
  const next = A.edit(d, [{ op: 'move', ids: ['out'], options: { dx: 79, dy: 11 } }]).doc
  const w = B.worldInfo(last(next))
  near(w.branches[2].point, [751, 551])
  near(w.branches[0].point, [672, 80])
  assert.deepEqual(next, E.validate(JSON.parse(JSON.stringify(next))))
  for (let i = 0; i < 10; i++) A.geometry.connect(next.things)
  assert.deepEqual(w, B.worldInfo(last(next)))
  const up = play(insert({ values: { axis: 'y' } }))
  near(B.worldInfo(last(up)).start, [110, 355])
})
test('unpinning one outlet, removing a target and distributing detached branches', () => {
  const d = play(
    insert(),
    edit('arm', {
      index: 1,
      values: { target: null, at: [1, 0.11], color: '#CC6431', tip: 'bar', label: 'No <cap>' },
    }),
  )
  const o = last(d)
  const { branches: v } = B.worldInfo(o)
  assert.equal(v[1].target, null)
  assert.equal(v[1].tip, 'bar')
  assert.equal(v[1].color, '#CC6431')
  assert.ok(R.draw(o, false).includes('No &lt;cap&gt;'))
  const removed = A.edit(d, [{ op: 'delete', ids: ['top'] }]).doc
  const w = B.worldInfo(last(removed))
  assert.equal(w.branches[0].target, null)
  near(w.branches[0].point, v[0].point)
  const unpin = last(A.edit(d, [edit('detach')]).doc)
  assert.equal(B.linked(unpin), false)
  const rest = last(A.edit(d, [edit('detach'), edit('distribute'), edit('reverse')]).doc)
  assert.ok(rest.route.branch.arms.every((v) => v.at == null))
  assert.equal(rest.route.start, 'arrow')
  assert.equal(rest.route.end, 'none')
})
test('whole selection and artboard copies rebind endpoints and a lone copy remains free', () => {
  const d = play(insert())
  const copies = A.Artboards.copy(d.things, d.things)
  const selected = copies.at(-1)
  assert.equal(selected.from, copies[0].id)
  assert.deepEqual(
    selected.route.branch.arms.map((v) => v.target),
    copies.slice(1, 4).map((v) => v.id),
  )
  const lone = A.Artboards.copy([last(d)], d.things)[0]
  assert.equal(B.linked(lone), false)
  near(B.worldInfo(lone).branches[1].point, B.worldInfo(last(d)).branches[1].point)
  const clone = A.edit(d, [{ op: 'duplicate', ids: d.things.map((o) => o.id) }]).doc.things.slice(-5)
  assert.equal(clone.at(-1).from, clone[0].id)
  assert.equal(clone.at(-1).route.branch.arms[2].target, clone[3].id)
})
test('all branch styles release into editable routes at the same page coordinates, labels and tips', () => {
  for (const style of Object.keys(B.styles)) {
    const d = play(
      op({
        id: 'fork',
        start: [190, 292],
        end: [526, 350],
        values: { style, split: 0.39 },
        arms: [
          { label: 'Up', tip: 'dot' },
          { label: 'Down', tip: 'open', labelAt: 0.7 },
          { label: 'Last' },
        ],
        route: { label: 'All', labelOffset: 14, labelRotation: -5, placement: 'along', round: 12 },
      }),
      { op: 'set', ids: ['fork'], options: { values: { rot: 31 } } },
    )
    const o = last(d),
      g = R.trace(o)
    const out = A.edit(d, [edit('release')])
    const lines = out.doc.things.slice(-4)
    assert.equal(out.selection.length, 4)
    assert.equal(lines[0].id, 'fork')
    assert.equal(new Set(out.selection).size, 4)
    for (const [i, p] of g.parts.entries()) {
      const k = lines[i],
        q = R.trace(k)
      assert.equal(q.r.end, p.r.end)
      assert.equal(q.r.label, p.r.label)
      assert.equal(q.samples.length, p.samples.length)
      for (const [j, x] of q.samples.entries()) near(R.world(k, x), R.world(o, p.samples[j]))
      near(R.world(k, q.label.p), R.world(o, p.label.p))
      near([Math.sin(((q.label.tilt - p.label.tilt - o.rot) * Math.PI) / 360)], [0])
    }
  }
})
test('branch validation excludes malformed references, paths and settings', () => {
  for (const bad of [
    { style: 'bad' },
    { arms: [{}] },
    { arms: [{ at: [3, NaN] }, {}] },
    { arms: [{ target: '{}' }, {}] },
    { split: 0 },
    { span: 40 },
    { arms: [{}, { color: 'violet' }] },
    { axis: 'root' },
    { arms: [{ href: 'file:///tmp' }, {}] },
  ])
    assert.throws(() => B.validate(bad))
  assert.throws(() => play(op({ root: 'in', targets: ['top', 'in'] })), /same object/)
  assert.throws(() => play(op({ root: 'bad', targets: ['top', 'mid'] })), /does not exist/)
  assert.throws(() => play(insert(), edit('arm', { index: 6, values: { tip: 'bar' } })))
  assert.throws(() => play(insert(), edit('update', { count: 33 })))
  assert.throws(() => play(insert(), edit('update', { route: { branch: {} } })))
  assert.deepEqual(
    paper.things.map((v) => v.id),
    ['in', 'top', 'mid', 'out'],
  )
})
test('MCP returns the live junction and targets of a converted connector, edits one end and detaches the rest', async () => {
  const api = service(E, memory(), 'http://127.0.0.1:4173')
  const seed = await api.execute('import_figure', { project: paper })
  const { id } = await api.execute('edit_figure', {
    id: seed.id,
    commands: [
      { op: 'connect', options: { from: 'in', to: 'mid', id: 'fork', route: { end: 'ring' } } },
      edit('convert', { values: { style: 'bracket' } }),
      edit('arm', { index: 0, values: { target: 'top', label: 'A' } }),
    ],
  })
  const {
    arrows: [v],
  } = await api.execute('inspect_branches', { id, object: 'fork' })
  assert.equal(v.branches[0].target, 'top')
  assert.equal(v.branches[1].target, 'mid')
  assert.equal(v.branches[2].target, null)
  assert.equal(v.branches[1].tip, 'ring')
  assert.equal(v.junction.length, 2)
  const next = await api.execute('edit_figure', { id, commands: [edit('detach')] })
  const { arrows } = await api.execute('inspect_branches', { id: next.id })
  assert.equal(arrows[0].root, null)
  assert.ok(arrows[0].branches.every((v) => !v.target))
  assert.deepEqual(A.description('branch').styles, B.styles)
})
