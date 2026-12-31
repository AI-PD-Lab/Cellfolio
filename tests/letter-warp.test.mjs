import test from 'node:test'
import assert from 'node:assert/strict'
import { Resvg } from '@resvg/resvg-js'
import { service } from '../server/api.mjs'
import { engine as E, PathStudio as P } from '../scripts/common.mjs'
const W = P.warpTools,
  A = E.author
const T = A.TypeLayout
const frame = (text = 'Figure label', fs = 75) =>
  E.validate({
    name: 'Editable lettering',
    w: 740,
    h: 365,
    things: [
      {
        id: 'one',
        kind: 'text',
        x: 85,
        y: 81,
        w: 570,
        h: 200,
        text,
        fs,
        color: '#236567',
        align: 'middle',
        bold: true,
      },
    ],
  })
const setTypes = (page, options) => A.edit(page, [{ op: 'typeset', ids: ['one'], options }]).doc
const effect = (v, page = frame()) => setTypes(page, { action: 'set', values: { font: 'inter', warp: v } })

const first = (d) => d.things[0]
const pixels = async (d) => new Resvg(await E.graphics().svg(d)).render().pixels
const asOutlines = (d) => E.validate({ ...d, things: T.toOutlines(first(d)) })
const difference = (a, b) => a.reduce((s, x, i) => s + Math.abs(x - b[i]), 0)
test('The 17 lettering warps keep words and share vector geometry with editable outlines', async () => {
  assert.deepEqual(T.guide().warps, P.modes)
  assert.equal(T.guide().warps.length, 17)
  for (const type of P.modes) {
    const d = effect({ type, amount: 0.21 })
    const t = first(d)
    assert.equal(t.text, 'Figure label')
    assert.equal(t.typeset.warp.type, type)
    assert.deepEqual(E.validate(JSON.parse(JSON.stringify(d))), d)
    const paths = asOutlines(d)
    assert.ok(paths.things.every((x) => x.kind === 'path'))
    const svg = T.draw(t, 'test')
    assert.ok(svg.includes('<path '))
    assert.doesNotMatch(svg, /NaN|undefined|Infinity/)
    assert.ok(difference(await pixels(d), await pixels(paths)) < 15000, type)
  }
})
test('Identity grids preserve regular, Greek, italic, scaled and rotated lettering with character decorations', async () => {
  for (const mode of ['frame', 'arc', 'wave']) {
    const d = setTypes(frame('ΔG = −RT ln K', 36), {
      action: 'set',
      values: { font: 'inter', mode },
      format: { italic: true, slant: -5, glyphWidth: 108 },
    })
    const marked = setTypes(d, {
      action: 'range',
      start: 3,
      end: 9,
      script: 'super',
      underline: true,
      style: { strike: true, highlight: '#ffceaa', color: '#177372' },
    })
    const rendered = await pixels(marked)
    for (const type of ['smoothMesh', 'perspective', 'envelope']) {
      const warped = effect({ type, flip: true }, marked)
      const now = await pixels(warped)
      assert.ok(difference(rendered, now) < 26000, mode + ' ' + type + ' ' + difference(rendered, now))
    }
  }
})
test('Mesh edits, character runs and scripts survive wording changes and resizing. Removing the warp keeps revised text', () => {
  const marked = setTypes(frame('Signal X2'), {
    action: 'range',
    start: 8,
    end: 9,
    script: 'sub',
    style: { color: '#177372' },
  })
  const d = effect({ type: 'wave', amount: -0.29 }, marked)
  const refine = effect({ gridSize: [3, 7] }, d)
  const revised = effect({ handles: [{ row: 2, column: 3, dy: 0.12 }] }, refine)
  const v = first(revised).typeset.warp
  assert.equal(v.type, 'smoothMesh')
  assert.equal(v.mesh.length, 3)
  assert.equal(v.mesh[0].length, 7)
  const before = first(refine).typeset.warp.mesh[2][3][1]
  assert.ok(Math.abs(v.mesh[2][3][1] - before - 0.12) < 1e-6)
  assert.equal(first(d).typeset.warp.type, 'wave')
  const changed = setTypes(revised, { action: 'set', format: { text: 'Amplitude X2', fs: 38, w: 633 } })
  assert.deepEqual(first(changed).typeset.warp, v)
  assert.equal(T.layout(first(changed)).glyphs.at(-1).color.toLowerCase(), '#177372')
  assert.equal(first(effect({ type: 'envelope' }, changed)).typeset.warp.mesh.length, 4)
  const clear = effect(null, changed)
  assert.equal(first(clear).typeset.warp, undefined)
  assert.equal(first(clear).text, 'Amplitude X2')
  assert.deepEqual(first(clear).runs, first(changed).runs)
})
test('Unsupported glyphs stay visible as warnings, invalid grids and control names are rejected', () => {
  const d = effect({ type: 'arch' }, frame('Ω🥼<> &'))
  assert.deepEqual(T.measure(first(d)).missing, ['🥼'])
  assert.throws(() => asOutlines(d))
  assert.ok(T.draw(first(d), 'warning').includes('&lt;&gt;'))
  for (const bad of [
    false,
    3,
    'bend',
    [],
    { type: 'constructor' },
    { type: 'wave', amount: Infinity },
    { other: 2 },
    { flip: 1 },
    { type: 'perspective', mesh: [[]] },
    { type: 'envelope', handles: [{ row: 4, column: 1, y: 0.3 }] },
    { gridSize: [2, 26] },
  ])
    assert.throws(() => effect(bad, d), String(bad))
})
test('Warped text exports as layered curves without a rendered image or a second label', async () => {
  const doc = effect({ type: 'arch', amount: 0.23 })
  const { report } = await E.writeAffinity(doc)
  assert.equal(report.totals.rendered, 0)
  assert.equal(report.totals.labels, 0)
  assert.equal(report.totals.images, 0)
  assert.equal(report.totals.curves, 11)
  assert.equal(first(doc).kind, 'text')
})
test('MCP can revise individual handles, inspect warped baselines and leave the source untouched', async () => {
  const entries = new Map()
  const api = service(
    E,
    {
      write: async (r) => entries.set(r.id, structuredClone(r)),
      read: async (k) => structuredClone(entries.get(k)),
    },
    'https://example.test',
  )
  const s = await api.execute('import_figure', { project: frame() })
  const guide = await api.execute('editor_guide', { command: 'typeset' })
  assert.deepEqual(guide.warps, P.modes)
  const changed = await api.execute('edit_figure', {
    id: s.id,
    commands: [{ type: 'envelope' }, { handles: [{ row: 3, column: 1, dy: 0.5 }] }].map((warp) => ({
      op: 'typeset',
      ids: ['one'],
      options: { action: 'set', values: { warp } },
    })),
  })
  const out = await api.execute('inspect_text', { id: changed.id, object: 'one', glyphs: true })
  assert.equal(out.settings.warp.mesh[3][1][1], 1.5)
  assert.ok(out.glyphs.some((g) => Math.abs(g.warpedOrigin[1] - g.y) > 1))
  assert.equal(first(entries.get(s.id).doc).typeset?.warp, undefined)
})
