import assert from 'node:assert/strict'
import { test } from 'node:test'
import { engine as E } from '../scripts/common.mjs'
const A = E.author,
  P = A.ProteinArt
const source = (code) => P.sketch(P.bundled(code))
const project = (trace) =>
  E.validate({
    name: 'Drawing',
    w: 640,
    h: 520,
    things: [{ id: 'protein', kind: 'image', x: 10, y: 15, w: 480, h: 480, trace }],
  })
test('cartoon and ribbon projections stay within the frame for every bundled drawing', () => {
  let faces = 0
  for (const [index, code] of P.index().entries()) {
    const d = source(code)
    for (const style of ['cartoon', 'ribbon']) {
      const v = {
        style,
        mode: 'secondary',
        fit: 1,
        yaw: index * 2 - 168,
        pitch: (index * 3) % 360,
        roll: 164,
        twist: ((index * 7) % 360) - 180,
        perspective: (index % 4) / 3,
        edge: index % 2,
        size: index % 3 ? 2.45 : 0.66,
        helixWidth: 2,
        sheetWidth: 2.4,
      }
      const t = P.project(d, v, false)
      assert.equal(t.illustration.rails.length, t.segments.length)
      assert.equal(P.extras(t).illustration.rails.length, t.segments.length)
      for (const [i, row] of t.illustration.rails.entries()) {
        if (!row) continue
        const path = t.segments[i]
        faces++
        for (const [s, k] of [
          [1, 0],
          [3, 5],
          [5, 7],
          [7, 2],
        ]) {
          if (row.length <= k) continue
          for (let j = 0; j < 2; j++) {
            const p = path[s + j],
              extra = Math.abs(row[k + j])
            assert.ok(p - extra >= 0 && p + extra <= 256, code + ' ' + style + ' ' + i)
          }
        }
      }
    }
  }
  assert.ok(faces > 100000)
})
test('helices and sheets follow the file annotations, only sheet termini get arrowheads', () => {
  const d = source('1UBQ')
  const v = { style: 'cartoon', mode: 'secondary', light: 0, depth: 0 }
  const hits = []
  const trace = P.project(d, v, true, hits)
  assert.equal(trace.segments.length, 75)
  assert.equal(trace.segments.filter((s) => s[0] === trace.view.helix).length, 14)
  assert.equal(trace.segments.filter((s) => s[0] === trace.view.sheet).length, 28)
  assert.equal(trace.illustration.rails.filter((s) => s?.length === 5).length, 5)
  assert.equal(trace.illustration.rails.filter(Boolean).length, 42)
  assert.equal(hits.length, 150)
  assert.equal(hits.filter((h) => h.position === 28 && h.type === 'H').length, 2)
  const bare = structuredClone(d)
  delete bare.chains[0].secondary
  const result = P.project(bare, v)
  assert.ok(result.illustration.rails.every((r) => r === null))
  assert.ok(result.segments.every((s) => s[0] === result.view.loop))
  const ribbon = P.project(bare, { ...v, style: 'ribbon' })
  assert.ok(ribbon.illustration.rails.every((r) => r.length === 9))
  assert.notDeepEqual(P.project(d, { ...v, twist: 60 }).illustration.rails, trace.illustration.rails)
  assert.notDeepEqual(P.project(d, { ...v, yaw: -35 }).illustration.rails, trace.illustration.rails)
})
test('range and clipping settings preserve 3D source and allow a flat view with no data or coordinates', async () => {
  const d = source('1UBQ')
  const t = P.project(d, {
    style: 'cartoon',
    light: 0,
    depth: 0,
    bands: [
      { key: 'A', start: 3, end: 7, hidden: true },
      { key: 'A', start: 24, end: 34, color: '#da2748', size: 1.75 },
    ],
  })
  assert.equal(t.segments.length, 71)
  assert.equal(t.segments.filter((s) => s[0] === '#da2748').length, 10)
  assert.deepEqual(t.drawing, d)
  const back = P.project(t.drawing, { ...t.view, near: 0.5 })
  const front = P.project(t.drawing, { ...t.view, far: 0.5 })
  assert.ok(back.segments.length < t.segments.length && front.segments.length < t.segments.length)
  const original = project(t)
  const flat = A.edit(original, [{ op: 'protein', ids: ['protein'], options: { action: 'fix' } }]).doc
  assert.doesNotMatch(JSON.stringify(flat), /xyz|secondary|bands|pdbx/)
  assert.equal(P.markup(flat.things[0].trace), P.markup(t))
  const svg = await E.graphics().svg(flat)
  assert.doesNotMatch(svg, /NaN|undefined|<image|atom_site|secondary/)
  assert.match(svg, /da2748/i)
  assert.equal(
    (await E.graphics().png(original, { width: 500 })).bytes,
    (await E.graphics().png(flat, { width: 500 })).bytes,
  )
})
test('invalid range references, unbounded offsets and untrusted markup fail before render', () => {
  const d = source('1UBQ')
  for (const v of [
    { near: 0 },
    { near: 0.4, far: 0.6 },
    { twist: -300 },
    { helix: 'url(#svg)' },
    { bands: [{ key: 'A', start: 9, end: 80 }] },
    { bands: [{ key: 'A', start: 0, end: 4 }] },
    { bands: [{ key: 'B', start: 1, end: 3 }] },
    { bands: [{ key: 'A', start: 1, end: 3, color: 'url(#hi)' }] },
    { bands: [{ key: 'A', start: 1, end: 3, hidden: 'yes' }] },
  ])
    assert.throws(() => P.project(d, v))
  const trace = P.project(d, { style: 'cartoon' })
  for (const value of [
    'path',
    [1, 1, 1, 1, 2.1],
    [1000, 1, 1, 1, 1],
    [1, 1],
    [0, 0, '<image>', 2, 0],
    [Infinity, 0, 1, 1, 2],
  ]) {
    const t = structuredClone(trace)
    t.illustration.rails[0] = value
    assert.throws(() => project(t))
  }
})
