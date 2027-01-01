import assert from 'node:assert/strict'
import test from 'node:test'
import { engine as E } from '../scripts/common.mjs'
import { scienceService } from '../scripts/science.mjs'
import { service } from '../server/api.mjs'

const L = E.author.AnnotationLayers
const src = { kind: 'image', id: 'plane', x: 10, y: 15, w: 240, h: 120 }
const first = {
  kind: 'rect',
  x: 15,
  y: 25,
  w: 15,
  h: 40,
  fill: '#9090f2',
  alpha: 0.4,
  stroke: '#111122',
  sw: 1,
  role: 'Box',
}
const second = {
  kind: 'text',
  x: 20,
  y: 25,
  width: 21,
  size: 12,
  text: 'Test',
  align: 'start',
  fill: '#ffffff',
  role: 'Label',
}
const third = { kind: 'path', d: 'M11 56L75 11', stroke: '#ee0055', sw: 1.75, role: 'Diagonal' }
const item = (number, parts) => ({ number, type: 'rect', name: 'Test ' + number, parts })
const art = {
  width: 100,
  height: 100,
  items: [item(1, [first, second]), item(2, [third])],
  step: { op: 'overlay.edit', params: { action: 'Hide', indices: '1-2' } },
  pinned: { z: 0, c: 0, t: 0 },
}

test('Annotation groups sit immediately above the source and retain their own editable paints', () => {
  for (const group of ['items', 'none', 'image']) {
    const page = { things: [{ id: 'one' }, { ...src }, { id: 'other' }] }
    const out = L.apply(page, src.id, art, { group })
    assert.deepEqual(
      page.things.map((o) => o.id),
      ['one', src.id, ...out.ids, 'other'],
    )
    const [, img, a, b, c] = page.things
    assert.deepEqual(out.items[0].ids, [a.id, b.id])
    assert.equal(out.text, 1)
    assert.equal(b.kind, 'text')
    assert.equal(b.glyphWidth, 200)
    assert.equal(a.x, 46)
    assert.equal(a.y, 45)
    assert.equal(a.appearance.paints.find((p) => p.kind === 'fill').opacity, 0.4)
    assert.equal(c.kind, 'path')
    assert.equal(c.weight, 1.75)
    if (group === 'items') assert.ok(a.group && a.group === b.group && !c.group && !img.group)
    if (group === 'none') assert.ok([a, b, c, img].every((o) => !o.group))
    if (group === 'image') assert.ok(img.group && [a, b, c].every((o) => o.group === img.group))
  }
  const input = { steps: [{ op: 'overlay.add' }] }
  const next = L.recipe(input, art)
  next.steps.at(-1).params.indices = '1'
  assert.equal(art.step.params.indices, '1-2')
  assert.equal(input.steps.length, 1)
})

test('All image crop shapes, reflection pairs and parent rotation preserve transformed anchor points', () => {
  for (const shape of ['rect', 'round', 'oval', 'diamond', 'hex', 'polygon'])
    for (const flip of [true, false])
      for (const flipY of [true, false]) {
        const points = [
          [0.5, 0],
          [1, 1],
          [0, 1],
        ]
        const image = {
          ...src,
          rot: 31,
          flip,
          flipY,
          crop: { shape, x: 0.2, y: 0.1, w: 0.6, h: 0.75, ...(shape === 'polygon' ? { points } : {}) },
        }
        const page = { things: [image] }
        L.apply(page, image.id, art, {})
        const [, box, label, path] = page.things
        const theta = (31 * Math.PI) / 180
        const x = (((flip ? 1 - 0.225 : 0.225) - 0.2) * image.w) / 0.6 - image.w / 2
        const y = (((flipY ? 1 - 0.45 : 0.45) - 0.1) * image.h) / 0.75 - image.h / 2
        assert.ok(
          Math.abs(
            box.x + box.w / 2 - (image.x + image.w / 2 + Math.cos(theta) * x - Math.sin(theta) * y),
          ) < 1e-8,
        )
        assert.ok(
          Math.abs(
            box.y + box.h / 2 - (image.y + image.h / 2 + Math.sin(theta) * x + Math.cos(theta) * y),
          ) < 1e-8,
        )
        assert.equal(box.rot, 31)
        assert.equal(!!label.flipY, flip !== flipY)
        assert.equal(Math.sign(path.matrix[0]), flip ? -1 : 1)
        assert.equal(Math.sign(path.matrix[3]), flipY ? -1 : 1)
        assert.equal(box.appearance.masks[0].kind, 'path')
      }
})
test('Unsupported layers and placements fail before modifying the figure', () => {
  for (const key of [
    'locked',
    'hidden',
    'picture',
    'symbol',
    'skew',
    'plane',
    'appearance',
    'blur',
    'shadow',
    'hue',
  ])
    assert.throws(() => L.eligible({ ...src, [key]: true }))
  assert.throws(() => L.eligible({ ...src, imageLab: { movie: {} } }))
  assert.throws(() => L.eligible({ ...src, opacity: 0.8 }))
  for (const opt of [{ indices: [1] }, { group: 'flatten' }, { group: 'constructor' }, { foo: 'x' }, null])
    assert.throws(() => L.options(opt))
  const d = { things: [{ ...src, crop: { shape: 'rect', x: 0.9, y: 0.9, w: 0.1, h: 0.1 } }] }
  const orig = structuredClone(d)
  assert.throws(() => L.apply(d, src.id, art, { group: 'image' }), /outside/)
  assert.deepEqual(d, orig)
  const full = { things: [{ ...src }, ...Array.from({ length: 1499 }, (_, i) => ({ id: String(i) }))] }
  assert.throws(() => L.apply(full, src.id, art, { group: 'image' }), /fewer/)
  assert.equal(full.things.length, 1500)
  assert.equal(full.things[0].group, undefined)
})
test('Chat revises the picked numbers, placement and grouping without changing other image commands', () => {
  const first = L.request('Place the annotations as editable layers')
  assert.deepEqual(first, { indices: '', copy: false, group: 'items' })
  const next = L.request('Only annotations 1 and 3', first)
  assert.equal(next.indices, '1,3')
  const group = L.request('Group them with the image', next)
  const plan = L.request('As a copy', group)
  assert.deepEqual(plan, { indices: '1,3', group: 'image', copy: true })
  assert.deepEqual(L.request('Keep them separate', plan), { ...plan, group: 'none' })
  assert.equal(L.request('Update the image', plan).copy, false)
  assert.equal(L.request('Separate overlays 2 to 4, 6 and 9').indices, '2-4,6,9')
  assert.equal(L.request('Place the last overlay as a layer').indices, 'last')
  assert.equal(L.request('Group each annotation', plan).group, 'items')
  assert.ok(L.request('Separate annotations 5-2').error)
  assert.ok(L.request('Only 1, 1', plan).error)
  for (const q of [
    'Hide annotation 1',
    'How can I place annotations as layers?',
    'Do not separate annotations',
    'Why are annotations on top',
    'Use all tools',
    'Make this label larger',
    'Display the annotations',
    'Separate the text',
    'Only show annotation 3',
    'Update the chart',
  ])
    assert.equal(L.request(q, plan), null, q)
  assert.equal(L.request('As a copy'), null)
})

function setup(t) {
  const sc = scienceService()
  if (!sc) {
    t.skip('Requires the science worker')
    return {}
  }
  t.after(() => sc.close())
  const records = new Map()
  const run = service(
    E,
    {
      write(r) {
        records.set(r.id, structuredClone(r))
      },
      read(k) {
        return structuredClone(records.get(k))
      },
    },
    'cellfolio://studio',
    sc,
  ).execute
  return { run, records }
}
test('Dry runs and reviewed copies preserve the exact image recipe and hide only selected annotations', async (t) => {
  const { run, records } = setup(t)
  if (!run) return
  const spec = {
    ...(await run('image_example', { id: 'overlay.edit' })),
    box: { id: 'img', x: 65, y: 72, w: 800, h: 540 },
  }
  const placed = await run('edit_image', spec),
    id = placed.id
  const draft = await run('assist_figure', {
    id,
    ids: ['img'],
    question: 'Separate the annotations as editable layers',
    preview: true,
  })
  assert.equal(draft.saved, false)
  assert.ok(draft.edit.arguments.dryRun)
  assert.equal(draft.layers, 6)
  assert.equal(draft.annotationPlan.object, 'img')
  assert.doesNotMatch(JSON.stringify(draft.annotationPlan), /bytes|data:image|sources/)
  const second = await run('assist_figure', {
    question: 'Only annotation 1',
    previousAnnotations: draft.annotationPlan,
  })
  const proposal = await run('assist_figure', {
    question: 'Group them with the image',
    previousAnnotations: second.annotationPlan,
    preview: true,
  })
  assert.equal(proposal.layers, 3)
  assert.equal(records.size, 1)
  const added = await run('edit_image', { ...proposal.edit.arguments, dryRun: false, preview: true })
  assert.equal(added.preview, proposal.preview)
  assert.deepEqual(
    added.annotationLayers.items.map((o) => o.number),
    [1],
  )
  const doc = records.get(added.id).doc
  assert.equal(doc.things.length, 4)
  assert.equal(records.get(id).doc.things.length, 1)
  const a = await run('read_image', { id: added.id, object: added.object, includeOverlays: true })
  assert.deepEqual(
    a.overlayItems.map((v) => v.hidden),
    [true, false],
  )
  assert.equal(a.preview, doc.things[0].src)
  const b = await run('read_image', { id: added.id, object: added.object, separateAnnotations: 'last' })
  assert.equal(b.annotationLayers.step.params.indices, '2')
  await assert.rejects(
    run('assist_figure', {
      ids: ['wrong'],
      previousAnnotations: second.annotationPlan,
      question: 'As a copy',
    }),
    /one image/,
  )
  await assert.rejects(
    run('assist_figure', {
      id: added.id,
      previousAnnotations: second.annotationPlan,
      question: 'Keep them separate',
    }),
    /one image/,
  )
  const review = await run('assist_figure', {
    id,
    question: 'Separate annotations 1 and 2',
    previousImage: {
      sample: false,
      project: id,
      board: placed.board,
      object: 'img',
      steps: [{ id: 'image:overlay.edit', values: { action: 'Rename', indices: '1', label: 'Revised' } }],
    },
  })
  assert.equal(review.edit.arguments.imageSteps.length, 1)
  assert.equal(review.layers, 6)
  const sample = await run('assist_figure', { question: 'Separate the annotations', imageSample: true })
  assert.equal(sample.layers, 6)
  assert.equal(sample.annotationPlan.sample, true)
  assert.equal(records.size, 2)
})
test('Editable color scale bands and labeled measurements survive reopening', async (t) => {
  const { run, records } = setup(t)
  if (!run) return
  for (const k of [
    'overlay.calibration_bar',
    'overlay.scale_bar',
    'measure.mark',
    'overlay.arrow',
    'overlay.grid',
  ]) {
    const spec = await run('image_example', { id: k })
    const raw = await run('process_image', {
      sources: spec.sources,
      recipe: spec.recipe,
      separateAnnotations: '',
    })
    const added = await run('edit_image', { ...spec, annotationLayers: {}, preview: true })
    const doc = E.validate(structuredClone(records.get(added.id).doc))
    assert.equal(doc.things.length, 1 + raw.annotationLayers.layers)
    const b = await run('read_image', { id: added.id, object: added.object })
    assert.equal(b.preview, doc.things[0].src)
    if (k === 'overlay.calibration_bar') assert.ok(doc.things.some((o) => o.vector?.paths.length > 16))
    if (k === 'measure.mark') assert.ok(added.annotationLayers.text > 0)
  }
})
