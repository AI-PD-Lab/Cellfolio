import assert from 'node:assert/strict'
import test from 'node:test'
import { service } from '../server/api.mjs'
import { engine as E } from '../scripts/common.mjs'

const A = E.author,
  P = A.DraftPlacement,
  F = {
    name: 'Overview',
    steps: [
      { icon: 'tc', label: 'T cell' },
      { icon: 'ab_igg', label: 'Antibody' },
      { icon: 'tum', label: 'Target' },
    ],
    layout: 'pathway',
    palette: 'teal',
  }
const fig = (w = 300, h = 420, extras = {}) =>
  E.validate({
    name: 'Existing',
    w: 1080,
    h: 650,
    things: [{ kind: 'rect', id: 'obj', x: 45, y: 50, w, h, color: '#8855de', ...extras }],
  })
const inside = (d, b) =>
  b.x >= -0.001 && b.y >= -0.001 && b.x + b.w <= d.w + 0.001 && b.y + b.h <= d.h + 0.001
test('Draft placement protects existing artwork, falls back to a new board, and previews deliberate overlaps', () => {
  const existing = fig(363, 430, { rot: 15, locked: true })
  const placed = P.plan(E, existing, F)
  assert.equal(placed.info.mode, 'auto')
  assert.equal(placed.info.overlap, false)
  assert.ok(inside(placed.doc, placed.info.box))
  assert.ok(placed.doc.things.slice(1).every((o) => o.group && o.group === placed.doc.things[1].group))
  assert.deepEqual(placed.doc.things[0], existing.things[0])
  assert.equal(existing.things.length, 1)
  assert.throws(() => P.plan(E, existing, F, { mode: 'right' }), /protected/)
  assert.throws(() => P.plan(E, existing, F, { mode: 'below' }), /protected/)
  const busy = fig(1100, 650, { x: -20, y: 10, kind: 'ellipse' })
  const result = P.plan(E, busy, F)
  assert.equal(result.info.mode, 'board')
  assert.equal(A.Artboards.records(result.doc).length, 2)
  assert.deepEqual(A.Artboards.records(result.doc)[0].things, busy.things)
  const custom = P.plan(E, existing, F, { mode: 'custom', x: 100, y: 100, width: 190 })
  assert.equal(custom.info.overlap, true)
  assert.equal(custom.info.width, 190)
  assert.ok(inside(custom.doc, custom.info.box))
  assert.throws(() => P.plan(E, existing, F, { mode: 'custom', width: -1 }), /positive/)
  assert.throws(() => P.plan(E, existing, F, { mode: 'auto', x: 200 }), /Custom/)
  assert.throws(() => P.plan(E, existing, F, { mode: 'no' }), /placement/)
  const background = fig(1080, 650, { x: 0, y: 0, locked: true })
  assert.equal(P.plan(E, background, F).info.mode, 'auto')
})
test('Paired layouts keep a visible gap and preserve the source proportions for every builder layout', () => {
  for (const mode of ['right', 'below']) {
    for (const layout of ['cycle', 'pathway', 'comparison', 'grid']) {
      for (const size of [
        [210, 470],
        [620, 260],
        [400, 400],
      ]) {
        const page = fig(...size)
        const result = P.plan(E, page, { ...F, layout }, { mode })
        assert.equal(result.info.overlap, false)
        const first = result.doc.things[0]
        const other = result.info.box
        assert.ok(inside(page, first) && inside(page, other))
        assert.ok(Math.abs(first.w / first.h - size[0] / size[1]) < 0.00001)
        assert.ok(mode === 'right' ? other.x - first.x - first.w > 10 : other.y - first.y - first.h > 10)
        assert.equal(result.commands.length, 2)
        assert.equal(result.commands[0].op, 'transform')
      }
    }
  }
})
test('MCP page preview uses the same grouped commands as insertion, including artboards', async () => {
  const records = new Map()
  const run = service(
    E,
    { write: (r) => records.set(r.id, structuredClone(r)), read: (k) => structuredClone(records.get(k)) },
    'cellfolio://studio',
  ).execute
  const { id } = await run('import_figure', { project: fig() })
  for (const mode of Object.keys(P.modes)) {
    const r = await run('assist_figure', {
      id,
      question: 'Build Image → Segmentation → Measurements',
      placement: { mode },
      useModel: false,
      preview: true,
    })
    assert.equal(r.saved, false)
    assert.equal(r.placement.mode, mode)
    assert.deepEqual(
      r.figure.steps.map((o) => o.icon),
      ['ml_image', 'ml_segmentation', 'ml_bars'],
    )
    assert.equal(r.insert.arguments.dryRun, true)
    assert.equal(r.commands.at(-1).op, 'asset')
    const placed = await run(r.insert.name, { ...r.insert.arguments, preview: true })
    assert.ok(placed.preview === r.preview, mode)
    assert.ok(placed.selection.length > 9)
  }
  const source = await run('assist_figure', {
    id,
    question: 'Build Image → Segmentation → Measurements',
    useModel: false,
  })
  for (const [question, mode] of [
    ['Put it beside the chart', 'right'],
    ['Show it here', 'auto'],
    ['Under the image', 'below'],
    ['Put it on a new artboard', 'board'],
  ]) {
    const follow = await run('assist_figure', {
      id,
      question,
      previousFigure: source.figure,
      useModel: false,
      preview: true,
    })
    assert.equal(follow.placement?.mode, mode, question)
    assert.ok(
      follow.preview === (await run('edit_figure', { ...follow.insert.arguments, preview: true })).preview,
    )
  }
  assert.equal(records.size, 1)
  await assert.rejects(
    run('assist_figure', { id, question: 'Align left', placement: { mode: 'center' } }),
    /draft/,
  )
})
