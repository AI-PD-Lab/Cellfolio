import { test } from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
const A = E.author,
  R = A.Routes
const box = (id, x, y, w, h, kind = 'rect') => ({ kind, id, x, y, w, h, color: '#cdd2ee' })
const base = E.validate({
  name: 'Pathways',
  w: 1000,
  h: 650,
  things: [
    box('a', 100, 190, 154, 154, 'ellipse'),
    box('b', 720, 350, 170, 138),
    box('c', 415, 208, 150, 244),
  ],
})
const op = (op, options, ids) => ({ op, options, ids })
const connect = (route = {}) => op('connect', { from: 'a', to: 'b', id: 'ab', route })
const run = (d, ...commands) => A.edit(d, commands).doc
const arrow = (d) => d.things.find((o) => o.id === 'ab')
const approx = (a, b, tol = 1e-5) => assert.ok(Math.abs(a - b) < tol, a + ' vs ' + b)
test('Connector auto routing clears a third box, updates on movement and uses independent end margins', () => {
  const d = run(base, connect({ mode: 'avoid', startPad: 9, endPad: 17, clearance: 23, round: 0 }))
  const o = arrow(d),
    path = R.trace(o)
  assert.deepEqual(R.ends(o), [
    [263, 267],
    [703, 419],
  ])
  assert.ok(path.middle.length >= 2)
  for (let i = 1; i < path.samples.length; i++) {
    const [x, y] = R.world(o, path.samples[i - 1]),
      [u, v] = R.world(o, path.samples[i])
    assert.ok(Math.abs(x - u) < 0.001 || Math.abs(y - v) < 0.001)
    for (let j = 0; j <= 100; j++) {
      const px = x + ((u - x) * j) / 100,
        py = y + ((v - y) * j) / 100
      assert.ok(!(px > 392.01 && px < 587.99 && py > 185.01 && py < 474.99), 'clearance')
    }
  }
  const moved = run(d, op('move', { dx: 60, dy: -20 }, ['b']))
  assert.deepEqual(R.ends(arrow(moved))[1], [763, 399])
  assert.deepEqual(d, E.validate(JSON.parse(JSON.stringify(d))))
})
test('Waypoints, curved paths, rotated edges and label projection remain in artboard coordinates', () => {
  const waypoints = [
    [263, 108],
    [476, 88],
    [597, 456],
  ]
  const d = run(
    base,
    connect({ mode: 'smooth', end: 'bar', placement: 'along', label: 'Signal' }),
    op('route', { waypoints }),
  )
  const o = arrow(d),
    r = R.trace(o)
  assert.match(r.d, /C/)
  for (const [i, p] of r.middle.entries()) {
    const [x, y] = R.world(o, p)
    approx(x, waypoints[i][0])
    approx(y, waypoints[i][1])
  }
  const [x, y] = R.world(o, r.at(0.71).p)
  approx(R.project(o, [x, y]).labelAt, 0.71)
  const b = A.geometry.bounds(o)
  assert.ok(b.y < 88)
  const tilted = run(
    { ...base, things: base.things.map((o) => (o.id === 'a' ? { ...o, rot: 90 } : o)) },
    connect({ startAnchor: 'right', startPad: 0 }),
  )
  approx(R.ends(arrow(tilted))[0][1], 344)
  const anchored = run(base, connect({ startAnchor: 'point', startPoint: [0.85, 0.3], startPad: 0 }))
  approx(R.ends(arrow(anchored))[0][0], 100 + 0.85 * 154)
})
test('All path and marker styles render in SVG without source markup, are discoverable and survive round-trip', async () => {
  for (const [i, tip] of R.tips.entries()) {
    const d = run(
      base,
      connect({
        mode: R.modes[i % R.modes.length],
        start: tip,
        end: tip,
        label: '<&> "name"',
        dash: 'dash-dot',
        nodes: [
          [0.25, 0.25],
          [0.5, -0.4],
        ],
        outline: true,
      }),
    )
    const data = await E.graphics().svg(d)
    assert.ok(!/NaN|undefined|<script/.test(data))
    assert.ok(data.includes('&lt;&amp;&gt;'))
    const png = await E.graphics().png(d, { width: 500 })
    assert.equal(png.height, 325)
  }
  assert.deepEqual(A.description('route').route.modes, R.modes)
  assert.throws(() => run(base, connect({ end: 'unknown' })), /Choose/)
  assert.throws(() => run(base, connect({ nodes: [[1, Infinity]] })))
  assert.throws(() => run(base, connect({ labelColor: 'url(file:)' })))
  assert.throws(() => run(base, connect({ startAnchor: 'point' })), /anchor/)
})
test('Loose endpoints retain their exact position while a linked endpoint follows an object', () => {
  const d = run(base, connect({ mode: 'arc', bend: 0.6 }), op('route', { from: null }))
  const start = R.ends(arrow(d))[0]
  assert.equal(arrow(d).from, undefined)
  assert.equal(arrow(d).to, 'b')
  const next = run(d, op('move', { dx: 32 }, ['b']))
  const [a, b] = R.ends(arrow(next))
  approx(a[0], start[0])
  approx(a[1], start[1])
  assert.notDeepEqual(b, R.ends(arrow(d))[1])
  const loose = run(next, op('detach', {}, ['ab']))
  assert.equal(arrow(loose).to, undefined)
  assert.equal(arrow(loose).route.mode, 'arc')
})
