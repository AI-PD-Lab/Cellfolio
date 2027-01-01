import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { engine as E, PathStudio as P } from '../scripts/common.mjs'
import { readAffinity } from '../scripts/affinity/index.mjs'
import { service } from '../server/api.mjs'

const A = E.author
const open = async (data) => {
  const name = 'Pressure.af'
  const source = await readAffinity({ name, bytes: data.toString('base64') })
  return E.validate(
    A.AffinityDocuments.convert(source, name, { curves: 'layers', includeHidden: true }).project,
  )
}
const doc = (things) => E.validate({ name: 'Signal pathway', w: 1120, h: 550, things })
function stroke(i, kind, opt = {}) {
  const base = {
    id: 's' + i,
    x: 47 + (i % 4) * 272,
    y: 58 + Math.floor(i / 4) * 144,
    w: 188,
    h: kind === 'line' ? 0 : 74,
    color: '#2779B6',
    weight: 20,
    kind,
  }
  if (kind === 'path')
    Object.assign(base, {
      d: 'M0 50C18 62 47 -14 86 23S156 77 219 21',
      matrix: [1 / 220, 0, 0, 1 / 74, 0, 0],
      stroke: '#ee6448',
      noFill: true,
    })
  const o = P.create(doc([base]).things, {
    action: 'profile',
    width: 18 + 4 * (i % 3),
    profile: [
      [0, 0],
      [0.22, 0.85],
      [0.52, 0.24],
      [0.57, i % 4 === 2 ? 3 : 1],
      [1, 0.44],
    ],
    live: true,
    ...opt,
  })[0]
  if (i % 3 === 0) o.rot = -22
  if (i % 4 === 1) {
    o.w *= 1.24
    o.h *= 1.24
  }
  return o
}
async function error(a, b) {
  const g = E.graphics()
  const [{ pixels: x }, { pixels: y }] = await Promise.all([
    g.pixels(a, 840, false),
    g.pixels(b, 840, false),
  ])
  assert.equal(x.length, y.length)
  let sum = 0
  for (let i = 0; i < x.length; i++) sum += Math.abs(x[i] - y[i])
  return sum / x.length
}
const handles = (o) => {
  const { handles, settings } = P.inspect(o, { pressure: true }).pressure
  return handles
    .map((h) => [settings.reverse ? 1 - h.at : h.at, h.left + h.right])
    .sort((a, b) => a[0] - b[0])
}
test('The pressure drawing retains its editable centerline and knots instead of adding samples every time', async () => {
  const real = await open(readFileSync(new URL('./fixtures/affinity/03-brush-strokes.af', import.meta.url)))
  const original = {
    ...real,
    things: real.things.filter((o) => o.construction?.settings.action === 'profile'),
  }
  assert.equal(original.things.length, 1)
  let current = original
  for (let i = 0; i < 3; i++) {
    const { data, report } = await E.writeAffinity(current)
    assert.equal(report.pressureCurves, 1)
    assert.equal(report.pressureHandles, 9)
    assert.equal(report.lineFrames, 0)
    assert.equal(report.totals.rendered, 0)
    current = await open(data)
    assert.deepEqual(
      current.things[0].construction.settings.profile,
      original.things[0].construction.settings.profile,
    )
    assert.ok((await error(original, current)) < 0.02)
  }
})
test('Straight and cubic strokes preserve their widths, direction and interpolation through two writes', async () => {
  const original = doc(
    Array.from({ length: 12 }, (_, i) =>
      stroke(i, i < 4 ? 'line' : 'path', { smooth: i % 2 === 0, reverse: i % 4 >= 2 }),
    ),
  )
  original.things[2].opacity = 0.64
  let current = original
  for (let i = 0; i < 2; i++) {
    const { data, report } = await E.writeAffinity(current)
    assert.equal(report.pressureCurves, 12)
    assert.equal(report.pressureHandles, 60)
    assert.equal(report.totals.rendered, 0)
    current = await open(data)
    assert.ok((await error(original, current)) < 0.04)
    for (const [j, o] of current.things.entries()) {
      const source = original.things[j]
      assert.equal(o.construction.settings.smooth, source.construction.settings.smooth)
      const want = handles(source),
        got = handles(o)
      assert.equal(got.length, want.length)
      got.forEach(([at, width], k) => {
        assert.ok(Math.abs(at - want[k][0]) < 1e-8)
        assert.ok(Math.abs(width - want[k][1]) < 0.0001)
      })
    }
  }
})
test('Keep the visible outline for one-sided edits, changed source metadata and nonuniform resizing', async () => {
  const a = stroke(0, 'line', { widthEdits: [{ index: 2, left: 17 }] }),
    b = stroke(1, 'path'),
    c = stroke(2, 'path'),
    d = stroke(3, 'path')
  b.h *= 2
  c.construction.parts[0].hidden = true
  d.construction.settings.width *= 3
  const original = doc([a, b, c, d])
  const { data, report } = await E.writeAffinity(original)
  assert.equal(report.pressureCurves, 0)
  assert.equal(report.totals.rendered, 0)
  assert.ok(report.notes.some((n) => n.includes('expansion')))
  const returned = await open(data)
  assert.equal(returned.things.length, 4)
  assert.ok(returned.things.every((o) => !o.construction))
  assert.ok((await error(original, returned)) < 0.05)
})
test('MCP reports the handles and the reopened stroke can still be revised', async () => {
  const original = doc([
    stroke(0, 'line', { profile: Array.from({ length: 64 }, (_, i) => [i / 63, i % 2 ? 0.6 : 1]) }),
  ])
  const saved = new Map()
  const run = service(
    E,
    { write: (r) => saved.set(r.id, structuredClone(r)), read: (key) => structuredClone(saved.get(key)) },
    'cellfolio://studio',
  ).execute
  const { id } = await run('import_figure', { project: original })
  const out = await run('export_figure', { id, format: 'af' })
  assert.equal(out.pressureCurves, 1)
  assert.equal(out.pressureHandles, 64)
  const reopened = await open(Buffer.from(out.resource.blob, 'base64'))
  const o = reopened.things[0]
  const next = A.edit(reopened, [
    {
      op: 'curve',
      ids: [o.id],
      options: { action: 'revise', widthEdits: [{ index: 24, left: 12, right: 10 }] },
    },
  ]).doc
  assert.equal(handles(next.things[0]).length, 64)
  assert.equal(handles(next.things[0])[24][1], 22)
})
