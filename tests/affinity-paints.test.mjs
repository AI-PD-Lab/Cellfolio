import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { engine as E } from '../scripts/common.mjs'
import { readAffinity } from '../scripts/affinity/index.mjs'
import { encodeDocument } from '../scripts/affinity/drawing.mjs'
import { service } from '../server/api.mjs'

const A = E.author.AffinityDocuments
const G = E.graphics()
const dir = new URL('./fixtures/affinity/', import.meta.url)
async function open(data) {
  const name = 'Layers.af'
  const source = await readAffinity({ name, bytes: data.toString('base64') })
  return E.validate(A.convert(source, name, { curves: 'layers', includeHidden: true }).project)
}
async function error(a, b, width = 660) {
  const [{ pixels: x }, { pixels: y }] = await Promise.all([
    G.pixels(a, width, false),
    G.pixels(b, width, false),
  ])
  assert.equal(x.length, y.length)
  let sum = 0
  for (let i = 0; i < x.length; i++) sum += Math.abs(x[i] - y[i])
  return sum / x.length
}
const shapes = (doc) => doc.things.filter((o) => o.kind !== 'text')
const paints = (doc) => shapes(doc).flatMap((o) => o.appearance?.paints || [])
const signature = (doc) =>
  shapes(doc).map((o) => o.appearance?.paints?.map((p) => [p.kind, p.type, !!p.primary, !!p.hidden]))

test('Multiple paints and six gradients remain live over two saves of the sample drawings', async () => {
  for (const key of ['10', '08']) {
    const name = readdirSync(dir).find((x) => x.startsWith(key) && x.endsWith('.af'))
    const original = await open(readFileSync(new URL(name, dir)))
    let current = original
    for (let i = 0; i < 2; i++) {
      const { data, report } = await E.writeAffinity(current, { includeHidden: true })
      assert.equal(report.totals.rendered, 0)
      if (key === '10') {
        assert.equal(report.paintStacks, 6)
        assert.equal(report.paintEntries, 16)
        assert.equal(report.hiddenPaints, 1)
      } else assert.equal(report.gradientPaints, 6)
      current = await open(data)
      assert.deepEqual(signature(current), signature(original))
      assert.equal(await error(original, current), 0)
    }
  }
})
const fill = (type, extra = {}) => ({
  kind: 'fill',
  type,
  start: [0.28, 0.41],
  end: [0.9, 0.7],
  ...(type === 'radial' ? { radius: 0.42 } : {}),
  stops: [
    [0, '#1E4991'],
    [0.36, '#ffe056', 0.65, 0.63],
    [0.8, '#0084A5'],
    [1, '#153146'],
  ],
  ...extra,
})
const line = (side, extra = {}) => ({
  kind: 'stroke',
  type: 'solid',
  color: '#223154',
  width: 8,
  side,
  join: 'round',
  cap: 'square',
  ...extra,
})
function shape(kind, i, j, type) {
  const stack = [
    line('outside', { width: 10, primary: true }),
    fill(type, {
      primary: true,
      ...(type === 'conical' ? { reverse: true, aspect: 0.55, shear: 26 } : {}),
    }),
    { kind: 'fill', type: 'solid', color: '#FFF2B0', opacity: 0.25 },
    line('inside', { width: 4, color: '#70fbdf', dashes: [14, 8], phase: 4 }),
  ]
  const o = {
    kind,
    id: 'a' + i + j,
    x: 38 + j * 220,
    y: 30 + i * 163,
    w: 158,
    h: 95,
    rot: [0, 24, 80, -23][j],
    color: '#1E4991',
    stroke: '#223154',
    appearance: { paints: stack },
    ...(j >= 2 && kind !== 'path' ? { flipY: true } : {}),
  }
  if (kind === 'path')
    Object.assign(o, { d: 'M0 0H120V70H35Q0 57 0 25Z', matrix: [1 / 120, 0, 0, 1 / 70, 0, 0] })
  if (kind === 'rect') o.radius = 17
  return o
}
test('Rotation, reflection and nonuniform resizing keep the active paints, gradient and dash dimensions', async () => {
  for (const type of ['linear', 'radial', 'conical']) {
    const d = E.validate({
      name: 'Styles',
      w: 900,
      h: 534,
      things: ['rect', 'ellipse', 'path'].flatMap((kind, i) =>
        [0, 1, 2, 3].map((j) => shape(kind, i, j, type)),
      ),
    })
    const { data, report } = await E.writeAffinity(d)
    const next = await open(data)
    assert.equal(report.paintStacks, 12)
    assert.equal(report.gradientPaints, 12)
    assert.equal(report.totals.rendered, 0)
    assert.deepEqual(signature(next), signature(d))
    for (const o of next.things) {
      const stack = o.appearance.paints
      assert.equal(stack[0].side, 'outside')
      assert.equal(stack[3].side, 'inside')
      assert.ok(Math.abs(stack[3].phase - 4) < 0.001)
      assert.ok(Math.abs(stack[3].dashes[0] - 14) < 0.001)
      assert.ok(Math.abs(stack[1].stops[1][3] - 0.63) < 1e-5)
    }
    assert.ok((await error(d, next)) < 1.9, type)
    const back = await open((await E.writeAffinity(next)).data)
    assert.ok((await error(next, back)) < 0.01)
  }
})

test('Unpainted pens cannot steal the visibility flag or draw order of a later stroke', async () => {
  const red = [1, 0, 0, 1],
    blue = [0, 0, 1, 1]
  const layer = {
    type: 'rect',
    bounds: [20, 20, 160, 130],
    name: 'Stroke slots',
    paintStack: {
      fills: [[0.5, 0.5, 0.5, 1]],
      lines: [{}, { stroke: red, weight: 14 }, { stroke: blue, weight: 8 }],
      order: [3, 1, 0, 3],
      fill: 0,
      line: 1,
    },
  }
  const doc = await open(
    encodeDocument({ pages: [{ name: 'Slots', width: 220, height: 180, layers: [layer] }] }),
  )
  assert.deepEqual(signature(doc), [
    [
      ['stroke', 'solid', true, false],
      ['fill', 'solid', true, false],
      ['stroke', 'solid', false, true],
    ],
  ])
  assert.equal(paints(doc)[0].color.toLowerCase(), '#ff0000')
  assert.equal(paints(doc)[2].color.toLowerCase(), '#0000ff')
  const safe = await E.writeAffinity(doc)
  assert.equal(safe.report.hiddenPaints, 0)
  assert.equal(safe.report.paintEntries, 2)
  const next = await open(safe.data)
  assert.equal(paints(next).length, 2)
  assert.equal(await error(doc, next), 0)
})
test('The command server reports native paints, opt-in hidden content and rendered fallbacks', async () => {
  const a = new Map()
  const run = service(
    E,
    { read: async (k) => structuredClone(a.get(k)), write: async (r) => a.set(r.id, structuredClone(r)) },
    'http://127.0.0.1:4173',
  ).execute
  const o = shape('rect', 0, 0, 'conical')
  o.appearance.paints[2].hidden = true
  const d = { name: 'Ink', w: 280, h: 220, things: [o] }
  const { id } = await run('import_figure', { project: d })
  for (const includeHidden of [false, true]) {
    const out = await run('export_figure', { id, format: 'af', includeHidden })
    assert.equal(out.paintEntries, includeHidden ? 4 : 3)
    assert.equal(out.hiddenPaints, Number(includeHidden))
    assert.equal(out.paintStacks, 1)
    assert.equal(out.gradientPaints, 1)
    assert.equal(out.totals.rendered, 0)
  }
  o.appearance.paints[1].interpolation = 'oklab'
  const { report } = await E.writeAffinity(E.validate(d))
  assert.equal(report.paintEntries, 0)
  assert.equal(report.gradientPaints, 0)
  assert.equal(report.totals.rendered, 1)
})
