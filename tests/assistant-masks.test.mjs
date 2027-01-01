import test from 'node:test'
import assert from 'node:assert/strict'
import { service } from '../server/api.mjs'
import { engine as E } from '../scripts/common.mjs'
const A = E.author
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
      rot: 15,
      flipY: true,
      weight: 0,
      color: '#6611dd',
      appearance: {
        effects: [
          { kind: 'invert' },
          { kind: 'exposure', mask: { kind: 'ellipse', x: 0.14, y: 0.33, w: 0.52, h: 0.39 } },
          { kind: 'invert', hidden: true },
        ],
        masks: [
          { kind: 'rect', x: 0.1, y: 0.3, w: 0.5, h: 0.4 },
          {
            kind: 'brush',
            name: 'Private name',
            strokes: [
              { points: [[0.38, 0.56, 0.64]] },
              {
                points: [
                  [0.34, 0.12, 0.33],
                  [0.32, 0.68, 0.77],
                ],
              },
            ],
          },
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

const close = (v, n) => assert.ok(Math.abs(v - n) < 1e-6, v + ' differs from ' + n)
const execute = (q, doc = d) => {
  const r = ask(q, doc)
  assert.ok(r.review, q + ' ' + r.text)
  assert.ok(!JSON.stringify(r.commands).includes('points'))
  return r.after
}
const original = () => d.things[0].appearance
test('Mask requests target an explicit layer or effect without changing unrelated settings', () => {
  const snapshot = JSON.stringify(d)
  const local = (q) => execute(q).effects[1].mask
  assert.equal(local('Invert the mask on effect 2').invert, true)
  assert.equal(local('Rotate the mask on the second effect by 33°').angle, 33)
  assert.equal(local('Set the mask on the second adjustment to 50% strength').opacity, 0.5)
  assert.equal(local('Make effect 2 mask rectangular').kind, 'rect')
  assert.equal(local('Change the opacity of the mask on adjustment 2 to 70%').opacity, 0.7)
  const added = (q) => execute(q).effects[0].mask
  assert.equal(added('Give the first effect a radial fade with a 10 px feather').feather, 10)
  assert.equal(added('Add a linear fade to effect 1').kind, 'linear')
  const circle = added('Mask effect 1 with a circle')
  close(circle.w * 420, circle.h * 210)
  const half = added('Limit adjustment 1 to the upper half')
  assert.equal(half.y, 0.5)
  assert.equal(half.h, 0.5)
  const layer = (q) => execute(q).masks[0]
  assert.equal(layer('Soften the edges of mask 1 by 3 px').feather, 3)
  close(layer('Set mask 1 width to 70%').x, 0)
  const c = layer('Turn layer mask 1 into a circle')
  close(c.w * 420, c.h * 210)
  close(c.x + c.w / 2, 0.35)
  assert.equal(execute('Add a radial fade to my selected layer').masks.length, 3)
  assert.equal(JSON.stringify(d), snapshot)
})
test('Brush properties, order and duplicates change independently of coordinates and pressure samples', () => {
  const strokes = (q) => execute(q).masks[1].strokes
  const second = (q) => strokes(q)[1]
  close(second('Set the second stroke diameter to 50 px').size, 50 / 210)
  close(second('Set opacity of stroke 2 to 25%').opacity, 0.25)
  close(second('Change the hardness of stroke 2 to 0%').hardness, 0)
  close(second('Set stroke 2 spacing to 150%').spacing, 1.5)
  close(second('Set the flow of stroke 2 to 45%').flow, 0.45)
  close(second('Rotate stroke 2 by -30 degrees').angle, -30)
  close(second('Set stroke 2 roundness to 55%').aspect, 0.55)
  assert.equal(second('Make stroke 2 reveal').mode, 'show')
  assert.equal(second('Change stroke 2 pressure to size and flow').pressure, 'both')
  assert.equal(strokes('Duplicate the second stroke').length, 3)
  assert.deepEqual(strokes('Move stroke 2 to position 1')[0], original().masks[1].strokes[1])
  assert.deepEqual(second('Rotate stroke 2 of mask 2 by 67°').points, original().masks[1].strokes[1].points)
})
test('Shifts in page pixels account for tilt, rotation and flip and never expose individual points', () => {
  const projected = A.edit(d, [
    {
      op: 'plane',
      ids: ['focus'],
      options: { values: { face: 'right', system: 'dimetric', spin: 17, turn: 5 } },
    },
  ]).doc
  for (const doc of [d, projected]) {
    const o = doc.things[0],
      a = o.appearance
    const show = ([x, y]) => A.PlaneStudio.projected(o, x * o.w, (1 - y) * o.h)
    const check = (p, q, dx, dy) => {
      const a = show(p),
        b = show(q)
      close(b[0] - a[0], dx)
      close(b[1] - a[1], dy)
    }
    const review = ask('Move stroke 2 up 12px', doc)
    assert.match(review.text, /stroke 2.*up 12 px/)
    assert.deepEqual(review.commands[0].options.values, { dy: -12 })
    const before = a.masks[1].strokes,
      after = review.after.masks[1].strokes
    assert.deepEqual(before[0], after[0])
    after[1].points.forEach((v, i) => {
      check(before[1].points[i], v, 0, -12)
      assert.equal(v[2], before[1].points[i][2])
    })
    const shifted = execute('Move the mask on effect 2 by 18 pixels to the left', doc).effects[1].mask
    check([a.effects[1].mask.x, a.effects[1].mask.y], [shifted.x, shifted.y], -18, 0)
    const group = execute('Shift layer mask 2 down 6px', doc)
    before.forEach((v, i) => check(v.points[0], group.masks[1].strokes[i].points[0], 0, 6))
  }
  const fade = ask('Add a radial fade to effect 1').review.doc
  const m = execute('Move effect 1 mask left by 24 px', fade).effects[0].mask
  close(m.end[0] - m.start[0], 0.5)
  close(m.end[1] - m.start[1], 0)
})
test('Transfer choices protect the original and make occupied, absent or ambiguous destinations explicit', () => {
  const copy = execute('Copy layer mask 2 to effect 1')
  assert.deepEqual(copy.effects[0].mask, original().masks[1])
  assert.equal(copy.masks.length, 2)
  const moved = execute('Move the mask from effect 2 to the layer')
  assert.deepEqual(moved.masks.at(-1), original().effects[1].mask)
  assert.equal(moved.effects[1].mask, undefined)
  const between = execute('Copy the mask from effect 2 to effect 1')
  assert.deepEqual(between.effects[0].mask, original().effects[1].mask)
  for (const q of [
    'Move the mask right 6px',
    'Set mask 1 width to 0%',
    'Move layer mask 1 to effect 2',
    'Copy layer mask 1 to effect 3',
    'Copy mask 1 to effect 4',
    'Shift mask 1 up 90000 px',
    'Apply a radial fade to effect 2',
    'Set stroke 3 opacity to 20%',
    'Move stroke 1 up 2px then move layer 1',
    'Invert mask 1 and mask 2',
    'Move mask 2 left 0px',
    'Make stroke 2 hide',
    'Set stroke 2 pressure to unknown',
    'Move stroke 2 up 2 px unless the mask is hidden',
  ]) {
    assert.ok(!ask(q).review, q)
  }
  assert.ok(!ask('Move stroke 2 up 10px', d, []).review)
  assert.ok(!ask('Duplicate stroke 2', ask('Copy mask 2 to effect 1').review.doc).review)
})
test('Connected review passes short summaries and rejects paths, hidden items, file sources and unrelated fields', () => {
  const { refs, context } = A.AssistantEdits.context(d, ['focus'])
  assert.doesNotMatch(context, /Private name|points|\.64|\.77|focus/)
  const layer = JSON.parse(context).layers[0]
  assert.equal(layer.masks[1].strokeCount, 2)
  assert.equal(layer.effects[1].mask.kind, 'ellipse')
  const edit = (...options) =>
    A.AssistantEdits.plan(
      E,
      d,
      options.map((o) => ({ op: 'appearance', ids: ['L1'], options: o })),
      refs,
    )
  const patch = { action: 'updateMask', section: 'masks', index: 0, values: { feather: 8 } }
  const stroke = { action: 'updateStroke', section: 'masks', index: 1, stroke: 1, values: { flow: 0.3 } }
  assert.equal(edit(patch, stroke).doc.things[0].appearance.masks[1].strokes[1].flow, 0.3)
  assert.equal(
    edit(
      { action: 'addMask', section: 'effects', index: 0, values: { kind: 'radial' } },
      { ...patch, section: 'effects' },
    ).doc.things[0].appearance.effects[0].mask.feather,
    8,
  )
  for (const invalid of [
    { ...patch, values: { kind: 'image' } },
    { ...patch, values: { d: 'M0 0L1 1' } },
    { ...patch, values: { name: 'Hidden text' } },
    { ...patch, values: { kind: 'brush', strokes: [] } },
    { ...patch, values: { matrix: [1, 0, 0, 1, 0, 0] } },
    { ...stroke, values: { points: [[0.3, 0.4]] } },
    { ...stroke, values: { hidden: true } },
    { ...stroke, stroke: -1 },
    { ...stroke, action: 'removeStroke' },
    { ...stroke, action: 'shiftStroke', values: { dy: '3' } },
    { ...patch, action: 'shiftMask', values: { dx: 0 } },
    { ...patch, action: 'addMask', index: 2, section: 'effects', values: { kind: 'rect' } },
    { action: 'copyMask', section: 'masks', index: 1, toSection: 'effects', to: 1, replace: true },
    { action: 'addMask', section: 'effects', index: 1, values: { kind: 'ellipse' } },
    { action: 'addMask', section: 'masks', values: { kind: 'path', d: 'M0 0L1 1' } },
    { action: 'update', section: 'effects', index: 1, values: { kind: 'exposure', mask: null } },
    {
      action: 'copyMask',
      section: 'masks',
      index: 0,
      to: 0,
      toSection: 'effects',
      values: { src: 'file:secret' },
    },
  ])
    assert.throws(() => edit(invalid))
  const hidden = structuredClone(d)
  hidden.things[0].appearance.masks[1].hidden = true
  assert.throws(() =>
    A.AssistantEdits.plan(E, hidden, [{ op: 'appearance', ids: ['L1'], options: stroke }], refs),
  )
  assert.doesNotMatch(A.AssistantEdits.context(hidden, ['focus']).context, /strokeCount/)
  hidden.things[0].appearance.masks[1].hidden = false
  hidden.things[0].appearance.masks[1].strokes[1].hidden = true
  assert.throws(() =>
    A.AssistantEdits.plan(E, hidden, [{ op: 'appearance', ids: ['L1'], options: stroke }], refs),
  )
  assert.ok(!ask('Duplicate stroke 2', hidden).review)
  assert.ok(A.AssistantEdits.guide(A).appearance.masks.updateStroke.includes('size'))
})
test('MCP chat previews a shift without disclosing its source points or saving over the parent', async () => {
  const saved = new Map()
  const api = service(
    E,
    {
      write(r) {
        saved.set(r.id, structuredClone(r))
      },
      read(k) {
        return structuredClone(saved.get(k))
      },
    },
    'cellfolio://studio',
  )
  const { id } = await api.execute('import_figure', { project: d })
  const response = await api.execute('assist_figure', {
    id,
    ids: ['focus'],
    question: 'Move stroke 2 up 12px',
    preview: true,
  })
  assert.equal(response.saved, false)
  assert.ok(response.preview.startsWith('data:image/png;base64,'))
  assert.doesNotMatch(JSON.stringify(response.commands), /points|Private name|size|pressure/)
  assert.equal(saved.size, 1)
  const child = await api.execute('edit_figure', { id, commands: response.commands, dryRun: false })
  const inspected = await api.execute('inspect_figure', { id: child.id, detail: 'objects' })
  assert.notDeepEqual(inspected.objects[0].appearance.masks[1].strokes[1], original().masks[1].strokes[1])
  assert.deepEqual(saved.get(id).doc.things[0].appearance.masks[1], original().masks[1])
})

test('The same chat selects tones and detail, revises a curve and transfers it without sharing its shape', () => {
  const steps = [
    'Add a band-pass mask between 2 and 8px',
    'Set mask 3 band to 1 and 4 px',
    'Set mask 3 to blue hues',
    'Set mask 3 curve to straight',
    'Move point 2 of mask 3 to 35%',
    'Copy mask 3 to effect 1',
    'Invert effect 1 mask',
    'Set effect 1 mask to midtones',
    'Set mask 3 to brightness from 48 to 180',
  ]
  let doc = d
  const all = steps.map((s) => {
    const action = ask(s, doc)
    assert.ok(action.review, action.text)
    assert.doesNotMatch(JSON.stringify(action.commands), /Private name|strokes|points|bytes/)
    doc = action.review.doc
    return action.after
  })
  assert.equal(all[0].masks[2].range.innerBlur, 2)
  assert.equal(all[0].masks[2].range.blur, 8)
  assert.equal(all[1].masks[2].range.blur, 4)
  assert.equal(all[2].masks[2].range.center, 230)
  assert.equal(all[3].masks[2].range.curve.length, 4)
  assert.equal(all[4].masks[2].range.curve[1][1], 0.35)
  assert.equal(all[5].effects[0].mask.range.curve[1][1], 0.35)
  assert.equal(all[6].effects[0].mask.invert, true)
  assert.equal(all[7].effects[0].mask.range.low, 0.35)
  assert.equal(all[8].masks[2].range.low, 48 / 255)
  assert.equal(all[8].effects[0].mask.range.channel, 'luminance')
  assert.equal(original().masks.length, 2)
  for (const text of [
    'Move point 29 of mask 3 to 20%',
    'Add a band-pass mask between 15 and 2 px',
    'Set mask 3 to nonsense',
    'Change mask 3 to brightness from 7 to 999',
    'Do not add a live mask for blue hues',
    'Add a live mask for high contrast and apply blur',
  ]) {
    assert.equal(ask(text, doc).review, null, text)
  }
})

test('A request to extend a fade updates only its frame boundary', () => {
  const fade = ask('Add a radial fade to effect 1').review.doc
  const q = ask('Extend the mask on effect 1 beyond the frame', fade)
  assert.equal(q.after?.effects[0].mask.extend, true)
  const limited = execute('Clip effect 1 mask to the frame', q.review.doc)
  assert.equal(limited.effects[0].mask.extend, false)
  assert.deepEqual(limited.effects[0].mask.start, fade.things[0].appearance.effects[0].mask.start)
  assert.equal(ask('Extend mask 1 over the stroke').review, null)
})
test('Chat edits the selected fade in place and leaves other masks alone', () => {
  const req = ask('Add a spiral fade to effect 1')
  assert.equal(req.after?.effects[0].mask.kind, 'spiral')
  const doc = req.review.doc
  const newMask = execute('Set the mask on effect 1 to -3.25 turns', doc).effects[0].mask
  assert.equal(newMask.turns, -3.25)
  assert.equal(execute('Make effect 1 mask hard steps', doc).effects[0].mask.interpolation, 'step')
  for (const s of [
    'Set effect 1 mask to repeat',
    'Set effect 1 mask to 21 turns',
    'Reverse effect 1 mask sweep',
    'Do not change effect 1 mask to 4 turns',
  ])
    assert.equal(ask(s, doc).review, null, s)
  const layer = ask('Add a mirrored fade').review.doc
  assert.equal(execute('Set mask 3 to repeat', layer).masks[2].spread, 'repeat')
  const next = ask('Make mask 3 a conical fade', layer)
  assert.equal(next.after?.masks[2].kind, 'conical')
  const rotated = execute('Reverse mask 3 sweep', next.review.doc)
  assert.equal(rotated.masks[2].reverse, true)
  assert.deepEqual(rotated.masks.slice(0, 2), original().masks)
})
