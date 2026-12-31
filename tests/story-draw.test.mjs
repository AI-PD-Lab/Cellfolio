import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { unzipSync, strFromU8 } from 'fflate'
import { engine as E, root, ScientificDrawing as Draw } from '../scripts/common.mjs'
const A = E.author,
  S = A.Storyboard,
  H = A.AssistantStory
const make = (d, ids = [], options = {}) =>
  A.edit(d, [{ op: 'storyboard', ids, options: { action: 'build', mode: 'draw', ...options } }]).doc
const sheet = A.ProjectPackage.read(
  new Uint8Array(readFileSync(join(root, 'docs/lessons/learning-curves.cfpack'))),
)
const charts = sheet.things.filter((o) => o.chart)
const svg = (d) => E.graphics().svg(d)
const trace = /<clipPath id="cftrace\d+"><rect x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)"\/>/
const norm = (s) => s.replace(/(cf\w+?|stamp|shape)\d+/g, '$1_')
const near = (x, y) => assert.ok(Math.abs(x - y) < 0.001, x + ' vs ' + y)
const valid = (s) => assert.doesNotMatch(s, /NaN|Infinity|undefined/)
const blank = E.validate({ name: 'Test', w: 900, h: 640, things: [] })

test('Draw in chat targets both linked graphs without moving labels, axes or the worksheet', async () => {
  const original = JSON.stringify(sheet)
  const q = 'Animate the graphs over 2 seconds'
  assert.equal(A.StudioAssistant.route({ question: q }).skill, 'present')
  const motion = H.prepare(sheet, [], q)
  assert.deepEqual(
    motion.commands[0].ids,
    charts.map((o) => o.id),
  )
  assert.equal(motion.page.storyboard[1].transitionMs, 2000)
  assert.equal(motion.page.storyboard[1].ease, 'linear')
  assert.equal(motion.page.storyboard[1].transition, 'draw')
  for (const fraction of [0, 0.5, 1]) {
    const view = S.frame(motion.page, 1, fraction)
    const xml = await svg(view)
    valid(xml)
    assert.match(xml, /Classification accuracy/)
    assert.match(xml, /Classification loss/)
    assert.equal((xml.match(/<clipPath id="cftrace/g) || []).length, fraction === 1 ? 0 : 2)
    for (const o of charts) {
      const row = view.things.find((v) => v.id === o.id)
      assert.deepEqual(row.chart, o.chart)
      assert.equal(row.drawProgress, fraction === 1 ? undefined : fraction)
    }
    assert.deepEqual(
      view.things.filter((o) => o.kind === 'arrow').map((o) => o.drawProgress),
      [undefined, undefined, undefined],
    )
  }
  const changed = H.prepare(sheet, [charts[0].id], 'Draw 50% of selected graph in step 1', motion)
  const doc = A.edit(sheet, changed.commands).doc
  assert.equal(S.frame(doc, 1, 0.5).things.find((o) => o.id === charts[0].id).drawProgress, 0.75)
  assert.deepEqual(doc.things, sheet.things)
  assert.equal(JSON.stringify(sheet), original)
  const arrows = H.prepare(sheet, [], 'Animate the arrows over 2 seconds')
  assert.deepEqual(
    arrows.commands[0].ids,
    sheet.things.filter((o) => o.kind === 'arrow').map((o) => o.id),
  )
})
test('Data clips follow the X scale for all four directions and preserve final graph geometry', () => {
  for (const horizontal of [false, true])
    for (const invertX of [false, true]) {
      const original = charts[0].chart
      const c = { ...original, style: { ...original.style, horizontal, invertX } }
      const full = Draw.render(c)
      const {
        frame: [L, T, R, B],
      } = Draw.measure(c)
      assert.equal(norm(Draw.render(c, null, null, 1)), norm(full))
      for (const f of [0, 0.23, 0.5, 0.75]) {
        const xml = Draw.render(c, null, null, f)
        const [x, y, w, h] = xml.match(trace).slice(1).map(Number)
        const span = horizontal ? B - T : R - L
        near(horizontal ? y : x, (horizontal ? T : L) + (invertX ? 1 - f : 0) * span)
        near(horizontal ? h : w, span * f)
        const text = (s) => s.match(/<text\b[^>]*>[\s\S]*?<\/text>/g)
        assert.deepEqual(text(xml), text(full))
      }
    }
  assert.equal(Draw.canDraw({ plot: { series: [{ shape: 'pie' }] } }), false)
  assert.equal(Draw.canDraw({ table: {} }), false)
})
test('A partial graph stays a picture in the deck, and the complete graph contains live data', async () => {
  const d = make(
    sheet,
    charts.map((o) => o.id),
  )
  const progress = A.edit(d, [
    { op: 'storyboard', ids: [charts[0].id], options: { step: 1, action: 'pose', drawTo: 0.45 } },
  ]).doc
  const out = await E.press().publish(progress, { format: 'pptx', storyboard: true, editableCharts: true })
  assert.equal(out.report.charts, 2)
  assert.equal(out.report.chartPictures, 2)
  const files = unzipSync(out.data)
  const partial = Object.keys(files)
    .filter((k) => k.endsWith('.svg'))
    .map((k) => strFromU8(files[k]))
    .filter((s) => trace.test(s))
  assert.equal(partial.length, 2)
  assert.equal(partial.filter((s) => +s.match(trace)[3] > 0).length, 1)
  assert.ok(!strFromU8(files['ppt/slides/slide1.xml']).includes('<c:chart'))
  assert.equal((strFromU8(files['ppt/slides/slide2.xml']).match(/<c:chart/g) || []).length, 2)
  assert.equal(Object.keys(files).filter((k) => k.endsWith('.xlsx')).length, 2)
})
test('Brush reveals retain the positions of every pin and recurring motif in all biological presets', async () => {
  const presets = A.BioBrush.catalog()
  assert.ok(presets.length >= 51)
  for (const preset of presets) {
    const source = A.edit(blank, [{ op: 'bioBrush', options: { preset: preset.id } }]).doc
    const d = make(source)
    const o = d.things[0]
    const original = A.BioBrush.compile(o).positions
    const part = S.frame(d, 1, 0.47).things[0]
    assert.equal(part.drawProgress, 0.47)
    const middle = A.BioBrush.compile(part)
    assert.deepEqual(
      middle.positions,
      original.filter((p) => p.at <= 0.47),
      preset.id,
    )
    valid(await svg(S.frame(d, 1, 0.47)))
    assert.equal(norm(await svg(S.frame(d, 1, 1))), norm(await svg(source)))
    assert.equal(o.drawProgress, undefined)
  }
})
test('Paired and unpaired strands keep trimmed ends through a reveal', async () => {
  const source = E.validate(JSON.parse(readFileSync(join(root, 'examples/dna-brushes.cellfolio'))))
  const d = make(source)
  assert.equal(d.things.filter((o) => o.duplex).length, 6)
  const full = await svg(source)
  for (const f of [0.003, 0.2, 0.6, 0.999]) {
    const mid = await svg(S.frame(d, 1, f))
    valid(mid)
    assert.ok(mid.length < full.length)
  }
  const part = await svg(S.frame(d, 1, 0.5))
  assert.ok((part.match(/[35]′/g) || []).length > 0)
  assert.ok(part.match(/[35]′/g).length < full.match(/[35]′/g).length)
  assert.equal(norm(await svg(S.frame(d, 1, 1))), norm(full))
})
test('Draw from the stem of a linked arrow into its branches and along ordinary curved lines', async () => {
  const things = ['base', 'top', 'mid', 'out'].map((id, i) => ({
    kind: 'rect',
    id,
    x: i ? 704 : 45,
    y: i ? i * 153 : 307,
    w: 128,
    h: 75,
    color: '#aaccdd',
  }))
  const source = A.edit(
    E.validate({
      ...blank,
      things: [
        ...things,
        {
          kind: 'arrow',
          id: 'sweep',
          x: 200,
          y: 40,
          w: 415,
          h: 65,
          bend: 0.4,
          tip: 'double',
          color: '#126e7a',
          weight: 3,
        },
      ],
    }),
    [{ op: 'branch', ids: things.map((o) => o.id), options: { id: 'fork' } }],
  ).doc
  const d = make(source)
  const fork = source.things.find((o) => o.id === 'fork')
  const draw = (v) => A.Routes.draw({ ...fork, drawProgress: v }, false)
  const pathCount = (s) => (s.match(/<path/g) || []).length
  assert.ok(pathCount(draw(0.05)) < pathCount(draw(0.98)))
  for (const progress of [0, 0.111, 0.5, 0.9, 1]) {
    const frame = S.frame(d, 1, progress),
      out = await svg(frame)
    valid(out)
    assert.equal(
      frame.things.find((o) => o.id === 'sweep').drawProgress,
      progress && progress < 1 ? progress : undefined,
    )
  }
  assert.equal(norm(await svg(S.frame(d, 1, 1))), norm(await svg(source)))
  assert.throws(() => make(source, ['top']), /graph|brush|line/i)
  assert.throws(() => make(source, [], { count: 3 }), /two steps/)
  for (const [id, drawTo] of [
    ['mid', 0.4],
    ['fork', 1.2],
    ['sweep', -0.01],
  ])
    assert.throws(() =>
      A.edit(d, [{ op: 'storyboard', ids: [id], options: { action: 'pose', step: 1, drawTo } }]),
    )
})
