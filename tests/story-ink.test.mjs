import assert from 'node:assert/strict'
import test from 'node:test'
import { Resvg } from '@resvg/resvg-js'
import { engine as E } from '../scripts/common.mjs'
const A = E.author,
  P = A.PathStudio,
  S = A.Storyboard,
  I = A.InkStudio
const name = 'Stroke motion'
const blank = { w: 480, h: 260, name, things: [] }
const animate = (things, options = {}) => {
  const input = E.validate({ ...blank, things })
  return A.edit(input, [{ op: 'storyboard', options: { action: 'build', mode: 'draw', ...options } }]).doc
}
const bitmap = async (d) => new Resvg(await E.graphics().svg(d, true)).render().pixels
const trace = (doc, fraction) => S.frame(doc, 1, fraction)
const near = (x, y, tol = 1e-4) => assert.ok(Math.abs(x - y) < tol, 'Expected ' + y + ', got ' + x)
const outline = {
  id: 'outline',
  x: 52,
  y: 20,
  w: 325,
  h: 187,
  kind: 'ellipse',
  noFill: true,
  stroke: '#156f71',
  color: '#ffffff',
  weight: 4,
}

test('All 23 brushes reveal the original marks at fixed positions, keeping the source for further edits', async () => {
  const points = [
    [40, 155],
    [200, 104],
    [412, 125],
  ]
  for (const preset of Object.keys(I.presets)) {
    const o = I.draw({ points, preset }),
      d = animate([o]),
      json = JSON.stringify(d)
    const start = trace(d, 0)
    assert.equal(S.content(start).length, 0)
    assert.equal(S.info(d).steps[0].shown, 0)
    const partial = trace(d, 0.45)
    const curve = partial.things[0]
    assert.equal(curve.drawProgress, 0.45)
    assert.notEqual(curve.d, o.d)
    assert.ok(curve.d.startsWith('M'), preset)
    const a = await bitmap(partial)
    const b = await bitmap(trace(d, 0.7))
    let ink = 0,
      difference = 0
    for (let y = 0; y < d.h; y++)
      for (let x = 0; x < d.w; x++) {
        const i = 4 * (y * d.w + x) + 3
        if (x < 165) {
          ink += a[i]
          difference += Math.abs(a[i] - b[i])
        }
        if (x > 265) assert.equal(a[i], 0, preset)
      }
    assert.ok(ink > 0, preset)
    assert.ok(difference / ink < 0.005, preset + ' earlier marks moved')
    assert.deepEqual(await bitmap(trace(d, 1)), await bitmap(d), preset)
    assert.equal(JSON.stringify(d), json)
  }
})
test('Partial paths retain true length on scaled compound curves and never bridge disconnected pieces', () => {
  const matrix = [0.01, 0, 0, 0.01, 0, 0]
  const base = {
    ...outline,
    w: 300,
    h: 150,
    kind: 'path',
    d: 'M0 0H50M80 0V100',
    matrix,
    dashes: [3, 2],
    rot: 30,
  }
  const d = animate([base])
  const item = (t) => trace(d, t).things[0]
  for (const f of [0.01, 0.23, 0.5, 0.75, 0.9]) {
    const o = item(f)
    const curves = P.paths(P.from(o))
    near(
      curves.reduce((sum, c) => sum + c.length, 0),
      300 * f,
    )
    assert.equal(curves.length, f <= 0.5 ? 1 : 2)
    assert.deepEqual(o.dashes, [3, 2])
    assert.equal(o.rot, 30)
  }
  assert.equal(item(1).d, base.d)
})
test('Closed curves, rounded boxes and ellipses open at their true starting point during drawing', async () => {
  for (const o of [
    outline,
    { ...outline, kind: 'rect', radius: 19 },
    { ...outline, kind: 'path', matrix: [0.01, 0, 0, 0.01, 0, 0], d: 'M0 0L45 80Q98 88 100 0Z' },
  ]) {
    const base = P.from(o)
    const d = animate([o])
    for (const f of [0.05, 0.5, 0.91]) {
      const page = trace(d, f)
      const curve = P.from(page.things[0])
      assert.equal(curve.closed, false)
      near(curve.length, base.length * f, 0.001)
      near(curve.firstSegment.point.getDistance(base.firstSegment.point), 0, 0.001)
      assert.doesNotMatch(await E.graphics().svg(page), /NaN|Infinity|undefined/)
    }
    assert.equal(trace(d, 1).things[0].kind, o.kind)
  }
  assert.equal(S.drawable({ ...outline, noFill: false }), false)
})
test('Animate ink identifies only a pressure stroke, even next to an outline', async () => {
  const pressure = I.draw({ ...I.guide().example, id: 'pressure' })
  const d = E.validate({ ...blank, things: [{ ...pressure, rot: 30, w: 305 }, outline] })
  const request = 'Animate the ink over 2 seconds'
  assert.equal(A.StudioAssistant.route({ question: request }).skill, 'present')
  const proposal = A.AssistantStory.prepare(d, [], request)
  assert.deepEqual(proposal.commands[0].ids, [pressure.id])
  const frame = trace(proposal.page, 0.4)
  assert.equal(frame.things[0].rot, 30)
  assert.equal(frame.things[0].w, 305)
  assert.equal(frame.things[1].kind, 'ellipse')
  assert.equal(frame.things[1].drawProgress, undefined)
  const svg = await E.graphics().svg(frame)
  assert.match(svg, /<path /)
  assert.match(svg, /<ellipse /)
})
