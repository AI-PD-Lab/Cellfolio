import test from 'node:test'
import assert from 'node:assert/strict'
import { service } from '../server/api.mjs'
import { engine as E } from '../scripts/common.mjs'
const A = E.author
const icon = {
  kind: 'icon',
  id: 'ab',
  key: 'ab_igg',
  w: 260,
  h: 252,
  x: 180,
  y: 140,
  parts: { 0: { matrix: [1, 0, 0, 1, -34, -10] } },
}
const page = (...things) =>
  E.validate({ name: 'Trial', w: 750, h: 600, things: things.length ? things : [icon] })
const ask = (question, doc = page(), ids = ['ab']) => {
  const { context, refs } = A.AssistantEdits.context(doc, ids)
  const response = A.StudioAssistant.suggest(E, { question, mode: 'chat', context }, { doc, refs })
  const review = response.commands?.length ? A.AssistantEdits.plan(E, doc, response.commands, refs) : null
  return { ...response, review }
}
const vector = {
  w: 100,
  h: 100,
  ink: '#222222',
  outline: 0,
  layers: [
    ['#11aa88', 'M5 5L30 5L30 35L5 35Z'],
    ['#ffee88', 'M50 50L75 50L75 90L50 90Z'],
  ],
}
const dot = {
  kind: 'image',
  id: 'ab',
  src: 'data:image/png;base64,AAAA',
  vector,
  w: 200,
  h: 200,
  x: 250,
  y: 200,
  parts: { 0: { matrix: [1, 0, 0, 1, -45, 0] } },
}
const edit = (doc, options) => A.edit(doc, [{ op: 'parts', ids: ['ab'], options }]).doc
const pixels = async (doc) => (await E.graphics().pixels(doc, 750, true)).pixels
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.00001, a + ' != ' + b)
const box = (o) => [o.x, o.y, o.w, o.h]
const closeBox = (a, b) => box(a).forEach((value, i) => near(value, box(b)[i]))
const sample = (p, x, y) => Array.from(p.slice(4 * (750 * y + x), 4 * (750 * y + x + 1)))

test('Original frame, expansion and manual trimming agree across SVG and native pixel output', async () => {
  const original = page(dot)
  const clipped = await pixels(original)
  assert.equal(sample(clipped, 195, 240)[3], 0)
  const d = edit(original, { frame: 'expand', padding: 0 })
  const layer = d.things[0]
  assert.ok(layer.x < 171 && layer.w > 279)
  assert.equal(layer.y, dot.y)
  assert.deepEqual(layer.parts, dot.parts)
  assert.deepEqual(layer.vector, original.things[0].vector)
  const expanded = await pixels(d)
  assert.deepEqual(sample(expanded, 195, 240), [17, 170, 136, 255])
  assert.deepEqual(sample(clipped, 355, 330), sample(expanded, 355, 330))
  const reopened = E.validate(JSON.parse(JSON.stringify(d)))
  assert.deepEqual(reopened, d)
  assert.match(await E.graphics().svg(d), /clip-path="url\(#cf-artframe/)
  const trim = edit(d, { frame: { x: 0.5, y: 0.5, w: 0.5, h: 0.5 } })
  closeBox(trim.things[0], { x: 350, y: 300, w: 100, h: 100 })
  assert.equal(sample(await pixels(trim), 195, 240)[3], 0)
  const reset = edit(trim, { frame: 'original' })
  assert.equal(reset.things[0].artFrame, undefined)
  closeBox(reset.things[0], dot)
  assert.deepEqual(await pixels(reset), clipped)
})

test('Changing the frame keeps artwork fixed through reflection, skew, nonuniform scaling and rotation', async () => {
  const original = page({ ...dot, rot: 31, w: 285, h: 172, skew: -15, flip: true, flipY: true })
  const fit = edit(original, { frame: 'fit', padding: 4 })
  const expanded = edit(original, { frame: 'expand', padding: 5 })
  const before = await pixels(fit),
    after = await pixels(expanded)
  let n = 0,
    large = 0
  for (let i = 3; i < before.length; i += 4) {
    if (before[i] > 60) n++
    if (Math.abs(before[i] - after[i]) > 50) large++
  }
  assert.ok(n > 4000)
  assert.ok(large < 25, large + ' shifted pixels')
  closeBox(edit(fit, { frame: 'original' }).things[0], original.things[0])
  const fixed = edit(original, { frame: 'fit', keepSize: true }).things[0]
  closeBox(fixed, original.things[0])
  assert.ok(fixed.artFrame.x < 0)
})

test('Frame estimates include visible parts in the corrected catalogue viewBox and preserve masks', async () => {
  const library = await E.graphics().inspect({ key: 'b357' }, { frame: true })
  assert.ok(library.artwork.source.w > 0 && library.artwork.source.h > 0)
  const before = page({
    ...icon,
    parts: { 1: { matrix: [1, 0, 0, 1, -500, 0], hidden: true }, 2: { matrix: [1, 0, 0, 1, -90, 0] } },
  })
  const after = edit(before, { frame: 'expand', padding: 3 }).things[0]
  assert.ok(after.artFrame.x > -2 && after.artFrame.x < 0)
  const meta = await E.graphics().inspect(after, { frame: true })
  assert.equal(meta.artwork.overflow, false)
  assert.deepEqual(after.parts, before.things[0].parts)
  const crop = { x: 0.25, y: 0.25, w: 0.6, h: 0.65, shape: 'oval' }
  const cropped = page({ ...icon, crop })
  assert.throws(() => edit(cropped, { frame: 'fit' }), /crop/i)
  const kept = edit(cropped, { frame: 'fit', keepSize: true }).things[0]
  assert.deepEqual(kept.crop, crop)
  closeBox(kept, icon)
})

test('A detached vector path stays aligned with its source after fitting the icon', async () => {
  const doc = edit(page({ ...dot, flip: true, rot: 24 }), { frame: 'fit', padding: 3 })
  const result = A.edit(doc, [{ op: 'partSet', ids: ['ab'], options: { action: 'expand' } }]).doc
  assert.equal(result.things.length, 2)
  const p = await pixels(doc),
    q = await pixels(result)
  let large = 0
  for (let i = 3; i < p.length; i += 4) if (Math.abs(p[i] - q[i]) > 60) large++
  assert.ok(large < 30, large + ' pixels moved in the edit')
})

test('Reject empty content, implausible frames, crops and unrelated objects before changing the page', () => {
  for (const frame of [
    { x: 0, y: 0, w: 0, h: 1 },
    { x: 0, y: '0', w: 1, h: 1 },
    { x: 33, y: 0, w: 1, h: 1 },
    { x: 0, y: 0, w: 1, h: Infinity },
  ])
    assert.throws(() => page({ ...icon, artFrame: frame }), /frame/)
  assert.throws(
    () =>
      page({ kind: 'rect', id: 'ab', x: 10, y: 20, w: 100, h: 120, artFrame: { x: 0, y: 0, w: 1, h: 1 } }),
    /frame/,
  )
  for (const options of [
    { frame: 'growing' },
    { frame: 'fit', padding: -1 },
    { frame: 'expand', padding: 51 },
    { frame: 'original', padding: 2 },
    { keepSize: true },
    { frame: 'fit', keepSize: 1 },
    { frame: 'fit', edits: { 0: { hidden: true }, 1: { hidden: true } } },
  ])
    assert.throws(() => edit(page(dot), options))
  assert.throws(() => edit(page({ ...icon, locked: true }), { frame: 'fit' }), /lock/i)
})

test('Chat can fit or expand selected icons and keeps individual path edits out of the request', () => {
  const d = page(icon, { ...dot, id: 'second' })
  const v = ask('Fit the icon frame with 4% padding', d, ['ab', 'second'])
  assert.deepEqual(v.commands, [{ op: 'parts', options: { frame: 'fit', padding: 4 }, ids: ['L1', 'L2'] }])
  assert.ok(v.review.doc.things.every((o) => o.artFrame?.w > 1))
  assert.deepEqual(v.review.doc.things[1].parts, dot.parts)
  const reset = ask('Restore the original icon frame', v.review.doc)
  closeBox(reset.review.doc.things[0], icon)
  for (const q of [
    'How can I expand the icon frame?',
    'Do not expand the icon frame',
    'Fit the icon frame with 91% padding',
    'Expand the icon frame and delete the caption',
  ])
    assert.ok(!ask(q).review, q)
  const { refs } = A.AssistantEdits.context(d, ['ab'])
  for (const options of [
    { frame: { x: 0, y: 0, w: 2, h: 2 } },
    { frame: 'fit', edits: { 1: { weight: 20 } } },
    { frame: 'fit', reset: true },
    { frame: 'fit', padding: -3 },
  ])
    assert.throws(() => A.AssistantEdits.plan(E, d, [{ op: 'parts', ids: ['L1'], options }], refs))
})

test('MCP reports overflow, previews a repair and saves a separate revision that still exports as editable vectors', async () => {
  const records = new Map()
  const run = service(
    E,
    {
      write: (r) => records.set(r.id, structuredClone(r)),
      read: (key) => structuredClone(records.get(key)),
    },
    'cellfolio://studio',
  ).execute
  const { id } = await run('import_figure', { project: page() })
  const before = await run('inspect_artwork', { id, object: 'ab', frame: true })
  assert.equal(before.artwork.overflow, true)
  const preview = await run('assist_figure', {
    id,
    ids: ['ab'],
    question: 'Fix this clipped icon',
    preview: true,
  })
  assert.equal(preview.saved, false)
  assert.equal(preview.commands[0].options.frame, 'expand')
  assert.equal(records.size, 1)
  const changed = await run('edit_figure', { id, commands: preview.commands, dryRun: false })
  const inspected = await run('inspect_artwork', { id: changed.id, object: 'ab', frame: true })
  assert.equal(inspected.artwork.overflow, false)
  assert.equal(inspected.total, before.total)
  assert.deepEqual(records.get(id).doc.things[0].parts, records.get(changed.id).doc.things[0].parts)
  const af = await run('export_figure', { id: changed.id, format: 'af' })
  assert.equal(af.totals.rendered, 0)
  assert.ok(af.notes.some((s) => /clipping masks remain editable/.test(s)))
})
