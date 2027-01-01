import test from 'node:test'
import { service } from '../server/api.mjs'
import { engine as E } from '../scripts/common.mjs'
import assert from 'node:assert/strict'
const A = E.author
const stops = [
  [0, '#2ba594'],
  [0.53, '#754ec7', 0.8, 0.34],
  [1, '#ff9944'],
]
const d = E.validate({
  name: 'Trial',
  w: 740,
  h: 500,
  things: [
    {
      kind: 'rect',
      id: 'focus',
      x: 110,
      y: 90,
      w: 420,
      h: 210,
      color: '#2ba594',
      appearance: {
        paints: [
          { kind: 'fill', type: 'conical', primary: true, stops },
          { kind: 'stroke', type: 'radial', width: 10, stops },
        ],
        effects: [
          { kind: 'gradientOverlay', type: 'linear', opacity: 0.67, stops, mask: { kind: 'ellipse' } },
        ],
      },
    },
  ],
})
function ask(question, doc = d, ids = ['focus']) {
  const { context, refs } = A.AssistantEdits.context(doc, ids)
  const response = A.StudioAssistant.suggest(E, { question, mode: 'chat', context }, { doc, refs })
  const review = response.commands?.length ? A.AssistantEdits.plan(E, doc, response.commands, refs) : null
  return { ...response, review, after: review?.doc.things[0].appearance }
}

const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-8, x + ' vs ' + y)
const F = A.Appearance.FieldPaint
test('Cross axis solves rotations, shear, stretch and mirroring in local coordinates', () => {
  for (const a of [-120, -50, 0, 45, 177])
    for (const reverse of [true, false])
      for (const shear of [-64, 0, 52]) {
        const t = (a * Math.PI) / 180
        const p = {
          type: 'conical',
          start: [0.45, 0.68],
          end: [0.45 + Math.cos(t) * 0.32, 0.68 + Math.sin(t) * 0.32],
          aspect: 1.55,
          reverse,
          shear,
        }
        const point = F.crossAxis(p)
        const copy = { ...p, aspect: 1, reverse: !reverse, shear: 50 }
        F.updateAxis(copy, point)
        assert.equal(copy.reverse, reverse)
        near(copy.shear, shear)
        near(copy.aspect, p.aspect)
        F.updateAxis(copy, point, true)
        near(copy.shear, 0)
        near(copy.aspect, p.aspect)
        const radial = { ...copy, type: 'radial' }
        F.updateAxis(radial, point)
        near(radial.radius, p.aspect)
      }
  const p = {
    type: 'conical',
    start: [0.5, 0.5],
    end: [1, 0.5],
    aspect: 1,
    shear: 0,
    reverse: false,
    stops: [
      [0, '#000000'],
      [1, '#ffffff'],
    ],
  }
  const channel = (extra) =>
    F.pixels(A.Appearance.paint({ ...p, kind: 'fill', ...extra }), 101)[(90 * 101 + 50) * 4]
  assert.ok(Math.abs(channel({}) - 64) < 1)
  assert.ok(Math.abs(channel({ reverse: true }) - 191) < 1)
  assert.ok(Math.abs(channel({ shear: 45 }) - 96) < 1)
  for (const bad of [{ reverse: 1 }, { aspect: 0 }, { shear: 90 }])
    assert.throws(() => A.Appearance.effect({ ...p, kind: 'gradientOverlay', ...bad }))
})
test('Chat revises only the requested paint, stop or overlay and keeps any layer mask', () => {
  const run = (q, doc = d) => {
    const r = ask(q, doc)
    assert.ok(r.review, q + ' ' + r.text)
    assert.doesNotMatch(JSON.stringify(r.commands), /stops|mask|#2ba594|#754ec7/)
    return r.after
  }
  const a = d.things[0].appearance
  const p = run('Rotate the radial gradient by 35 degrees')
  near(p.paints[1].end[0], 0.5 + 0.5 * Math.cos((Math.PI * 35) / 180))
  assert.deepEqual(p.paints[0], a.paints[0])
  assert.deepEqual(p.effects, a.effects)
  assert.equal(run('Give the radial stroke a 65% aspect ratio').paints[1].radius, 0.65)
  assert.equal(run('Set the conical gradient shear to 22 degrees').paints[0].shear, 22)
  assert.equal(run('Reverse the conical gradient').paints[0].reverse, true)
  const reverse = run('Reverse the gradient overlay colors').effects[0]
  assert.deepEqual(reverse.mask, a.effects[0].mask)
  near(reverse.stops[0][3], 0.66)
  assert.equal(reverse.stops[0][1], '#ff9944')
  const changed = run('Change stop 2 on the conical gradient to blue')
  assert.equal(changed.paints[0].stops[1][1], '#3069d2')
  assert.deepEqual(changed.paints[0].stops[2], a.paints[0].stops[2])
  assert.equal(run('Set the opacity of stop 2 on the radial gradient to 55%').paints[1].stops[1][2], 0.55)
  assert.equal(run('Move stop 2 on the gradient overlay to 40%').effects[0].stops[1][0], 0.4)
  assert.equal(run('Set the midpoint of stop 2 on paint 1 to 25%').paints[0].stops[1][3], 0.25)
  assert.equal(run('Add a #45A0D4 stop to the gradient overlay at 75%').effects[0].stops[2][1], '#45a0d4')
  assert.equal(run('Remove stop 2 from the gradient overlay').effects[0].stops.length, 2)
  const single = structuredClone(d)
  single.things[0].appearance = { paints: [a.paints[0]] }
  assert.equal(run('Move stop 2 to 40%', single).paints[0].stops[1][0], 0.4)
  const first = ask('Set stop 1 to green', single)
  assert.equal(first.review.doc.things[0].color, first.after.paints[0].stops[0][1])
  assert.notEqual(first.review.doc.things[0].color, d.things[0].color)
  const reused = run('Set the gradient length to 30%', single)
  near(reused.paints[0].end[0], 0.8)
  assert.equal(ask('Reverse the gradient', single).review.doc.things[0].color, '#ff9944')
})
test('Chat refuses ambiguous, hidden or incompatible gradients, invalid positions and unrelated changes', () => {
  for (const q of [
    'Move stop 2 to 40%',
    'Rotate the gradient by 10 degrees',
    'Reverse the conical gradient stroke',
    'Set the conical fill to blue',
    'Set the radial stroke shear to 25°',
    'Move stop 1 on paint 1 to 70%',
    "Don't reverse the conical gradient",
    'Set the conical gradient shear to 93 degrees',
    'Set the midpoint of stop 3 on paint 1 to 50%',
  ]) {
    assert.ok(!ask(q).review, q)
  }
  const doc = structuredClone(d)
  doc.things[0].appearance.paints[0].hidden = true
  assert.ok(!ask('Reverse the conical gradient', doc).review)
  const { refs, context } = A.AssistantEdits.context(doc, ['focus'])
  assert.doesNotMatch(context, /conical|2ba594.*754ec7/)
  const plan = (extra, source = d) =>
    A.AssistantEdits.plan(
      E,
      source,
      [
        {
          op: 'appearance',
          ids: ['L1'],
          options: { action: 'gradient', section: 'paints', index: 0, values: { angle: 20 }, ...extra },
        },
      ],
      refs,
    )
  assert.throws(() => plan({}, doc))
  for (const values of [
    {},
    { angle: 5, turn: 5 },
    { insert: { at: 1.01, color: '#123456' } },
    { stop: { index: 1, at: -0.1 } },
    { remove: 2.5 },
    { length: 0 },
    { stop: { index: -1, opacity: 0.8 } },
    { mask: { kind: 'ellipse' } },
    { reverse: true, name: 'hidden' },
    { insert: { at: 0, color: 'cream' } },
    { stop: { index: 2, midpoint: 0.33 } },
    { insert: { at: 0.5, color: '#333333' }, remove: 1 },
  ])
    assert.throws(() => plan({ values }))
  assert.throws(() => plan({ to: 1 }))
  assert.throws(() => plan({ section: 'masks' }))
  assert.throws(() => plan({ section: 'effects', index: 0, values: { shear: 3 } }))
})
test('MCP previews, applies and reads back one gradient edit while leaving the source unchanged', async () => {
  const saved = new Map()
  const run = service(
    E,
    { write: (r) => saved.set(r.id, structuredClone(r)), read: (key) => structuredClone(saved.get(key)) },
    'cellfolio://studio',
  ).execute
  const { id } = await run('import_figure', { project: d })
  const result = await run('assist_figure', {
    id,
    ids: ['focus'],
    question: 'Set the conical gradient shear to -13°',
    preview: true,
  })
  assert.equal(result.saved, false)
  assert.ok(result.preview.startsWith('data:image/png;base64,'))
  assert.deepEqual(result.commands[0].options.values, { shear: -13 })
  assert.equal(saved.size, 1)
  const g = await run('editor_guide', { command: 'appearance' })
  const r = await run('edit_figure', {
    id,
    commands: [...result.commands, { op: 'appearance', ids: ['focus'], options: g.gradientEdit.example }],
    dryRun: false,
  })
  const read = await run('inspect_figure', { id: r.id, detail: 'objects' })
  const p = read.objects[0].appearance.paints[0]
  near(p.shear, -13)
  near(p.stops[1][2], 0.8)
  assert.equal(p.stops[1][1], '#448D82')
  near(p.end[1], 0.5 + 0.5 * Math.sin(Math.PI / 12))
  assert.deepEqual(saved.get(id).doc.things[0].appearance, d.things[0].appearance)
})
