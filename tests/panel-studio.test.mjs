import { test } from 'node:test'
import assert from 'node:assert/strict'
import { engine as E, read } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
import { scienceService } from '../scripts/science.mjs'
const A = E.author,
  P = A.FigurePanels,
  B = A.Artboards,
  G = A.geometry
const d = JSON.parse(read('examples/cell-pair.cellfolio'))
const data = () => [
  P.capture(E, E.template(0), { spanY: 2, name: 'Overview' }),
  P.capture(E, d, { ids: ['trace'], name: 'Readings', includeData: true }),
  P.capture(E, d, { name: 'Group', includeData: true }),
]
const settings = { width: 1800, height: 1200, titles: true, slices: true, frames: true }
const box = (d, p) => G.box(d.things.filter((o) => p.layers.includes(o.id)))
function inside(outer, inner) {
  assert.ok(inner.x >= outer.x - 0.01 && inner.y >= outer.y - 0.01)
  assert.ok(inner.x + inner.w <= outer.x + outer.w + 0.01 && inner.y + inner.h <= outer.y + outer.h + 0.01)
}
test('An irregular grid keeps figures in their slots and in separate top-level groups', () => {
  const sources = data()
  const before = JSON.stringify(sources)
  const { doc, panels } = P.build(E, settings, sources)
  assert.equal(JSON.stringify(sources), before)
  assert.deepEqual(
    panels.map((v) => v.letter),
    ['a', 'b', 'c'],
  )
  assert.deepEqual(
    panels.map((v) => v.box),
    [
      { x: 34, y: 34, w: 854, h: 1132 },
      { x: 912, y: 34, w: 854, h: 554 },
      { x: 912, y: 612, w: 854, h: 554 },
    ],
  )
  assert.equal(doc.slices.length, 3)
  assert.equal(doc.sheets.length, 2)
  assert.equal(new Set(doc.sheets.map((v) => v.id)).size, 2)
  for (const [i, p] of panels.entries()) {
    const b = box(doc, p)
    inside(p.box, b)
    assert.equal(doc.slices[i].id, p.slice)
    assert.equal(doc.things.filter((o) => o.group === p.id).length, p.layers.length + 3)
    const series = doc.things.filter((o) => o.group === p.id && o.chart?.composition)
    for (const o of series)
      for (const trace of o.chart.composition.series) assert.equal(trace.sheet, doc.sheets[i - 1].id)
  }
  assert.equal(E.validate(JSON.parse(JSON.stringify(doc))).panelLayout.panels.length, 3)
})
test('Rearranging or duplicating a board preserves manual changes, independent IDs, text, data and unrelated layers', () => {
  const init = P.build(E, settings, data())
  const original = JSON.stringify(init.doc)
  const board = B.edit(init.doc, { action: 'duplicate' }).doc
  const p = P.read(board).panels
  assert.ok(p.every((v) => v.count > 0))
  assert.ok(
    p.every(
      (v) =>
        !init.doc.panelLayout.panels.some(
          (t) => t.id === v.id || t.letter === v.letter || t.slice === v.slice,
        ),
    ),
  )
  const text = board.things.find((o) => o.id === p[1].heading)
  text.text = 'Custom measurement'
  const extra = E.item('rect', 5, 950, 40, 50, { color: '#224488' })
  board.things.push(extra)
  const originalSheetCount = board.sheets.length
  const { doc, panels } = P.build(
    E,
    {
      columns: 3,
      sameScale: true,
      fitHeight: true,
      slices: false,
      frames: false,
      labels: 'upper',
      start: 26,
    },
    p.toReversed().map((v) => ({ id: v.id, spanY: 1 })),
    board,
  )
  assert.equal(doc.h, 1000)
  assert.equal(doc.sheets.length, originalSheetCount)
  assert.equal(doc.slices, undefined)
  assert.equal(P.read(doc).panels[1].name, 'Custom measurement')
  assert.equal(doc.things.find((o) => o.id === extra.id).y, 950)
  assert.equal(doc.things.find((o) => o.id === text.id).text, 'Custom measurement')
  assert.equal(new Set(panels.map((v) => v.scale)).size, 1)
  assert.deepEqual(
    panels.map((v) => v.letter),
    ['Z', 'AA', 'AB'],
  )
  const old = B.choose(doc, B.active(init.doc))
  assert.deepEqual(P.read(old), P.read(init.doc))
  assert.equal(JSON.stringify(init.doc), original)
})
test('Panel fit trims only excess space, honors aspect ratio and preserves relative sizes on repeated changes', () => {
  const group = data()
  const r = P.build(E, { ...settings, height: 2300, fitHeight: true, labels: 'numbers', start: 4 }, group)
  assert.ok(r.doc.h < 2300)
  assert.equal(r.panels[2].letter, '6')
  const s = P.build(E, { fitHeight: true }, null, r.doc)
  assert.equal(r.doc.h, s.doc.h)
  for (const [i, p] of s.panels.entries()) {
    const a = G.box(group[i].artwork.things),
      b = box(s.doc, p)
    assert.ok(Math.abs(a.w / a.h - b.w / b.h) < 0.00001)
    assert.ok(Math.abs(p.scale - r.panels[i].scale) < 0.00001)
  }
})
test('Invalid spans, nonexistent members and mismatched reflows fail without damaging the original', () => {
  const list = data(),
    d = P.build(E, settings, list).doc
  const saved = JSON.stringify(d)
  assert.throws(() => P.build(E, { columns: 1 }, [{ ...list[0], spanX: 2 }]), /more columns/)
  assert.throws(() => P.build(E, { gap: 5000 }, list), /gap/)
  assert.throws(() => P.build(E, { height: 200, columns: 1, size: 170 }, list), /canvas larger/)
  assert.throws(() => P.build(E, {}, [...d.panelLayout.panels.slice(1)], d), /each panel/)
  assert.throws(
    () =>
      P.build(
        E,
        {},
        d.panelLayout.panels.map((p, i) => (i === 0 ? { id: 'gone' } : p)),
        d,
      ),
    /Unknown panel/,
  )
  const e = structuredClone(d)
  e.panelLayout.panels[0].id = '__proto__'
  assert.throws(() => E.validate(e), /reference/)
  assert.equal(JSON.stringify(d), saved)
})
test('MCP copies between projects, keeps linked sources opt-in, previews and revises existing panel groups', async () => {
  const entries = new Map()
  const api = service(
    E,
    {
      write: async (r) => entries.set(r.id, structuredClone(r)),
      read: async (k) => structuredClone(entries.get(k)),
    },
    'http://127.0.0.1:4173',
  )
  const { execute, save } = api
  const x = await save(E.template(0), 'MCP'),
    y = await save(d, 'MCP')
  const args = {
    name: 'Study',
    panels: [
      { source: x.id, name: 'Model', spanY: 2 },
      { source: y.id, ids: ['trace'], includeData: true },
      { source: y.id },
    ],
    slices: true,
    titles: true,
    frames: true,
  }
  const brief = await execute('assemble_panels', { ...args, dryRun: true })
  assert.equal(brief.sheets.length, 1)
  assert.equal(entries.size, 2)
  const first = await execute('assemble_panels', args)
  const info = await execute('inspect_figure', { id: first.id })
  assert.deepEqual(info.panelLayout, first.panelLayout)
  assert.equal(first.panels.length, 3)
  const next = await execute('assemble_panels', {
    id: first.id,
    columns: 3,
    panels: info.panelLayout.panels.toReversed().map(({ id }) => ({ id, spanY: 1 })),
    fitHeight: true,
  })
  assert.ok(next.height < 600)
  assert.equal(entries.get(next.id).parent, first.id)
  assert.equal(entries.get(first.id).doc.h, 1200)
  const transfer = { source: y.id, ids: ['trace'], id: x.id, artworkWidth: 533 }
  const linked = await execute('copy_layers', { ...transfer, includeData: true })
  assert.equal(linked.sheets.length, 1)
  const flat = await execute('copy_layers', transfer)
  assert.equal(flat.sheets.length, 0)
  assert.equal(entries.get(linked.id).doc.things.at(-1).w, 533)
  await assert.rejects(execute('copy_layers', { ...transfer, ids: ['unknown'] }))
  await assert.rejects(execute('assemble_panels', { id: first.id, panels: args.panels }))
  await assert.rejects(execute('assemble_panels', { panels: [{ source: y.id, wrong: true }] }))
  await assert.rejects(execute('assemble_panels', { panels: [{ source: y.id, includeData: 'yes' }] }))
  assert.equal(entries.size, 6)
})
test('Panels can reconnect a measurement to a distinct image panel but never to the same ID in a different project', () => {
  const capture = (project, ids) => P.capture(E, project, { ids, includeData: true })
  const image = capture(d, ['stack']),
    trace = capture(d, ['trace']),
    other = capture(structuredClone(d), ['trace'])
  const { doc } = P.build(E, { ...settings, shareData: true }, [image, trace, trace, other])
  assert.equal(doc.sheets.length, 2)
  assert.equal(doc.sheets[0].imageResult.image, doc.things.find((o) => o.imageLab).id)
  assert.equal(doc.sheets[1].imageResult, undefined)
  const links = doc.things.filter((o) => o.chart).map((o) => o.chart.composition.series[0].sheet)
  assert.deepEqual(links, [doc.sheets[0].id, doc.sheets[0].id, doc.sheets[1].id])
  assert.throws(() => P.build(E, { shareData: true }, [trace, image, image]), /more than once/)
  const separate = P.build(E, { ...settings, shareData: false }, [trace, image, trace]).doc
  assert.ok(separate.sheets.every((t) => !t.imageResult))
  assert.equal(separate.sheets.length, 2)
})
test('MCP remeasures the assembled image and refreshes only the corresponding trace in another panel', async (t) => {
  const sc = scienceService()
  if (!sc) return t.skip('Requires the local science runtime')
  t.after(() => sc.close())
  const entries = new Map()
  const api = service(
    E,
    {
      write: async (r) => entries.set(r.id, structuredClone(r)),
      read: async (k) => structuredClone(entries.get(k)),
    },
    'http://127.0.0.1:4173',
    sc,
  )
  const { id: source } = await api.save(d, 'test')
  const assembly = await api.execute('assemble_panels', {
    panels: [
      { source, ids: ['stack'] },
      { source, ids: ['trace'] },
    ],
    includeData: true,
    shareData: true,
  })
  const rev = await api.execute('assemble_panels', { id: assembly.id, columns: 1 })
  const first = entries.get(rev.id).doc
  const image = first.things.find((o) => o.imageLab)
  assert.equal(first.sheets[0].imageResult.image, image.id)
  const recipe = structuredClone(image.imageLab.recipe)
  recipe.steps[0].roi.w = 35
  recipe.steps[0].roi.h = 35
  recipe.rois[0] = recipe.steps[0].roi
  const last = await api.execute('edit_image', { id: rev.id, object: image.id, recipe })
  const second = entries.get(last.id).doc
  const series = (d) => d.things.find((o) => o.chart).chart.plot.series.map((o) => o.points)
  assert.equal(second.sheets[0].revision, first.sheets[0].revision + 1)
  assert.notDeepEqual(series(first)[0], series(second)[0])
  assert.deepEqual(series(first)[1], series(second)[1])
  assert.deepEqual(series(d), series(first))
  assert.deepEqual(P.read(second), P.read(first))
})

test('Custom slots resize with the page, keep group and slice IDs and reject ambiguous bounds', () => {
  const slots = [
    { x: 0.05, y: 0.04, w: 0.9, h: 0.51 },
    { x: 0.05, y: 0.59, w: 0.42, h: 0.37 },
    { x: 0.5, y: 0.59, w: 0.45, h: 0.37 },
  ]
  const sources = data().map((p, i) => ({ ...p, slot: slots[i] }))
  const { doc, panels } = P.build(E, { ...settings, manual: true, fitHeight: true }, sources)
  for (const [i, p] of panels.entries()) {
    const s = slots[i],
      { x, y, w, h } = p.box
    assert.deepEqual([x, y, w, h], [s.x * doc.w, s.y * doc.h, s.w * doc.w, s.h * doc.h])
    inside(p.box, box(doc, p))
  }
  assert.equal(doc.h, 1200)
  const revised = P.build(
    E,
    { width: 2440, height: 1500 },
    undefined,
    E.validate(JSON.parse(JSON.stringify(doc))),
  )
  for (const [i, p] of revised.panels.entries()) {
    const s = slots[i]
    assert.equal(p.id, panels[i].id)
    assert.equal(p.slice, panels[i].slice)
    assert.equal(p.box.x, s.x * 2440)
    assert.equal(p.box.h, s.h * 1500)
    inside(p.box, box(revised.doc, p))
  }
  for (const slot of [
    null,
    { x: 0, y: 0, w: 1 },
    { x: 0, y: 0, w: 1, h: -1 },
    { x: '1', y: 0, w: 0.2, h: 0.2 },
    { x: 0.91, y: 0, w: 0.12, h: 1 },
    { x: 0, y: 0, w: 0.005, h: 0.005 },
  ])
    assert.throws(() => P.build(E, { manual: true }, [{ ...sources[0], slot }]))
  assert.throws(() => P.build(E, { manual: 'true' }, sources))
  assert.throws(() => P.build(E, { manual: true }, data()))
})
