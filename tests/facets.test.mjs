import test from 'node:test'
import assert from 'node:assert/strict'
import {
  engine as E,
  ScienceData as S,
  ScientificDrawing as D,
  Worksheets as W,
} from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
import { scienceService } from '../scripts/science.mjs'
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
const f = {
  title: '<Four groups>',
  x: 'Time',
  y: 'Value',
  series: [0, 1, 2, 3].map((n) => ({
    name: 'Signal',
    shape: 'linepoints',
    paint: 0,
    points: [
      [0, n],
      [2 + 6 * (n % 2), 10 + 22 * Math.floor(n / 2) + n],
    ],
  })),
  facets: {
    by: ['Group', 'Visit'],
    cells: [0, 1, 2, 3].map((n) => ({
      position: [Math.floor(n / 2), n % 2],
      labels: [['Alpha & β', 'Delta'][Math.floor(n / 2)], ['Early', 'Late'][n % 2]],
      rows: 2,
      count: 1,
      plot: { x: 'Time', y: 'Value', title: '<Four groups>' },
    })),
  },
}
const chart = (style = {}, p = f) => S.chart({ plot: p, style })
const draw = (style = {}, p = f) => {
  const trace = { collect: true },
    svg = D.svg(chart(style, p), trace)
  assert.doesNotMatch(svg, /NaN|undefined|Infinity|<Four groups>/)
  return { ...trace, svg }
}
test('Shared axes use all data, including secondary features. Independent and per-row ranges differ.', () => {
  const { panels, samples, svg } = draw({
    facetIndex: 'letters',
    facetLabels: 'fields',
    facetHeader: 'band',
    facetCount: true,
  })
  const cells = panels.cells
  assert.deepEqual([panels.rows, panels.columns], [2, 2])
  assert.match(svg, /Alpha &amp; β/)
  assert.equal(samples.size, 8)
  for (const a of cells) {
    assert.deepEqual(a.axes.frame, cells[0].axes.frame)
    assert.deepEqual(a.axes.y.limits, cells[0].axes.y.limits)
    assert.ok(a.axes.y.limits[1] >= 35)
    assert.ok(a.axes.x.limits[1] >= 8)
  }
  const flex = draw({ facetScales: 'free' }).panels.cells
  assert.notDeepEqual(flex[0].axes.y.limits, flex[2].axes.y.limits)
  assert.notDeepEqual(flex[0].axes.x.limits, flex[1].axes.x.limits)
  const grid = draw({ facetScales: 'grid' }).panels.cells
  assert.deepEqual(grid[0].axes.y.limits, grid[1].axes.y.limits)
  assert.notDeepEqual(grid[0].axes.y.limits, grid[3].axes.y.limits)
  assert.deepEqual(grid[1].axes.x.limits, grid[3].axes.x.limits)
  const outer = draw({ facetOuter: true, facetTranspose: true })
  assert.equal(outer.panels.cells[1].row, 1)
  assert.equal(outer.svg.match(/>Time</g).length, 2)
  assert.ok(S.sizes(chart({ facetZoom: 78 }))[0] > S.sizes(chart({ facetZoom: 135 }))[0])
})
test('Index, label, and point bindings survive sorting, repagination and translation to the figure', () => {
  const original = draw()
  const v = original.samples.get(3 * 50001)
  assert.equal(v.series, 3)
  assert.equal(v.panel, '["Delta","Late"]')
  const s = {
    annotations: [
      { x: 0, y: 0, label: 'Pinned', panel: v.panel, series: 3, localSeries: 0, point: 0 },
      { x: 0, y: 1, label: 'Each' },
    ],
  }
  const out = draw(s)
  assert.equal(out.svg.match(/>Each</g).length, 4)
  assert.equal(out.svg.match(/>Pinned</g).length, 1)
  const pinned = out.axes.callouts.find((a) => !a.index)
  assert.deepEqual([pinned.cx, pinned.cy], [v.cx, v.cy])
  const rev = structuredClone(f)
  rev.facets.cells.reverse()
  rev.series.reverse()
  const next = draw(s, rev)
  assert.deepEqual(
    next.axes.callouts.find((a) => !a.index),
    pinned,
  )
  const ch = chart(s)
  const src = { id: 'chart', kind: 'chart', x: 10, y: 15, w: 890, h: 490, chart: ch }
  const doc = E.validate({ name: 'Figure', w: 1000, h: 550, things: [src] })
  for (const detail of ['compact', 'separate']) {
    const d = E.author.edit(doc, [{ op: 'releaseChart', ids: ['chart'], options: { detail } }]).doc
    assert.ok(d.things[0].hidden)
    const mark = d.things.find((o) => o.text === 'Pinned')
    assert.ok(mark.x > 440 && mark.y > 240)
    assert.ok(d.things.some((o) => o.kind === 'path' && o.x > 440 && o.y > 240))
  }
})
test('One assay per selected column wraps, rejects duplicate or out of range positions, and retains metadata', () => {
  const wrapped = structuredClone(f)
  wrapped.facets.by = ['Assay']
  wrapped.facets.series = true
  wrapped.facets.cells.forEach((v, i) => {
    v.labels = ['Signal ' + i]
    v.position = [i]
  })
  const c = chart({ facetColumns: 3 }, wrapped)
  assert.deepEqual(S.chart(c), c)
  const { panels } = draw({ facetColumns: 3 }, wrapped)
  assert.equal(panels.columns, 3)
  assert.equal(panels.rows, 2)
  for (const patch of [
    { count: 2 },
    { position: [1] },
    { position: [-2] },
    { position: [36] },
    { labels: ['Signal 3'] },
    { plot: { facets: {} } },
    { plot: { risk: [1] } },
  ]) {
    const bad = structuredClone(wrapped)
    Object.assign(bad.facets.cells[0], patch)
    assert.throws(() => chart({}, bad))
  }
  assert.throws(() => chart({ facetColumns: 5.5 }))
  assert.throws(() => chart({ facetZoom: 30 }))
})
test('Renaming or moving a grouping header remaps both panel and measurement inputs', () => {
  const link = { inputHeaders: ['Group', 'X', 'Y'], options: { facet: { by: [0] }, columns: [1, 2] } }
  const next = W.linkedOptions({ headers: ['X', 'Y', 'Group'] }, link)
  assert.deepEqual(next, { columns: [0, 1], facet: { by: [2] } })
  const compact = W.linkedOptions(
    { headers: ['X', 'Group', 'Y'] },
    { ...link, options: { facet: { by: ['Group'] } } },
  )
  assert.deepEqual(compact, { columns: [0, 2], facet: { by: ['Group'] } })
  assert.throws(
    () =>
      W.linkedOptions(
        { headers: ['Replacement', 'X', 'Y'] },
        { ...link, options: { facet: { by: ['Group'] } } },
      ),
    /Group/,
  )
  assert.throws(() => W.linkedOptions({ headers: ['X', 'Y'] }, link), /Group/)
})
test('MCP catalog, input replacement, grouped calculation, style, reflow and export', async (t) => {
  const sci = scienceService()
  if (!sci) return t.skip('Requires the local science runtime')
  t.after(() => sci.close())
  const api = service(E, memory(), 'http://127.0.0.1:4173', sci)
  const execute = api.execute
  const g = await execute('science_catalog', { area: 'analysis', id: 'xy' })
  assert.ok(g.command.facets.wide)
  const result = await execute('analyze_figure', {
    ...g.panelExample,
    outputs: [{ kind: 'plot', style: { facetTranspose: true, facetIndex: 'letters' } }],
  })
  assert.equal(result.analysis.panels.count, 6)
  const object = result.outputs[0].object
  const read = (id) => execute('inspect_chart', { id, object })
  const initial = await read(result.id)
  assert.equal(initial.panels.columns, 2)
  assert.equal(initial.panels.rows, 3)
  const style = await execute('edit_figure', {
    id: result.id,
    commands: [
      {
        op: 'chartStyle',
        ids: [object],
        options: { values: { facetOuter: true, facetHeader: 'rule', facetScales: 'free' } },
      },
    ],
  })
  const table = g.panelExample.table
  const rows = table.rows.filter((r) => r[0] === 'Shade')
  const shift = (arr) => [arr[2], arr[4], arr[1], arr[3], arr[0]]
  const next = await execute('edit_worksheet', {
    id: style.id,
    action: 'replace',
    sheet: result.sheet,
    table: { headers: shift(table.headers), rows: rows.map(shift) },
  })
  const revised = await read(next.id)
  assert.equal(revised.panels.columns, 1)
  assert.equal(revised.panels.rows, 3)
  assert.equal(revised.panels.axes, 'free')
  assert.deepEqual(revised.link.options.facet.by, [4, 2])
  assert.deepEqual(revised.link.options.columns, [0, 3, 1])
  const doc = (await api.read(next.id)).doc
  assert.match(await E.graphics().svg(doc), /Shade/)
  assert.doesNotMatch(await E.graphics().svg(doc), /Light ·/)
})
