import test from 'node:test'
import { service } from '../server/api.mjs'
import { engine as E, PathStudio as P } from '../scripts/common.mjs'
import assert from 'node:assert/strict'
const A = E.author,
  I = A.InkStudio
const d = E.validate({
  name: 'Trial',
  w: 740,
  h: 500,
  things: Array.from({ length: 3 }, (_, i) => ({
    kind: 'line',
    id: 's' + i,
    x: 90,
    y: 95 + i * 133,
    w: 540,
    h: i === 1 ? 52 : 0,
    color: ['#ed5246', '#2ba594', '#353698'][i],
    weight: 22 + 5 * i,
  })),
})
const ids = d.things.map((o) => o.id)
const apply = (doc, o, l = ids, op = 'curve') =>
  A.edit(doc, [{ op, ids: l, options: { action: 'pressure', ...o } }]).doc
function ask(question, doc = d, ids = ['s0', 's1', 's2']) {
  const { context, refs } = A.AssistantEdits.context(doc, ids)
  const response = A.StudioAssistant.suggest(E, { question, mode: 'chat', context }, { doc, refs })
  const review = response.commands?.length ? A.AssistantEdits.plan(E, doc, response.commands, refs) : null
  return { ...response, review, after: review?.doc.things[0].appearance }
}

const state = (doc, i = 0) => P.inspect(doc.things[i], { pressure: true }).pressure
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-4, [x, y].join(' ≠ '))

test('All twenty width presets produce live paths at different sizes and survive repeated edits', () => {
  assert.equal(Object.keys(P.profiles).length, 20)
  const src = JSON.stringify(d)
  for (const profile of Object.keys(P.profiles)) {
    const v = apply(d, { profile })
    const a = apply(v, { side: 'mirror', reverse: 'toggle', widthEdits: [{ index: 1, pixels: 20 }] })
    const back = E.validate(JSON.parse(JSON.stringify(a)))
    for (const [i, o] of back.things.entries()) {
      const { settings, handles } = state(back, i)
      assert.equal(handles.length, P.profiles[profile].length)
      assert.equal(settings.reverse, true)
      assert.equal(settings.smooth, !P.linearProfile(profile))
      assert.equal(o.color, d.things[i].color)
      near(settings.width, d.things[i].weight)
      near(handles[1].left + handles[1].right, 20)
      assert.equal(o.construction.parts.length, 1)
      assert.equal(o.construction.parts[0].d, v.things[i].construction.parts[0].d)
    }
  }
  assert.equal(JSON.stringify(d), src)
})
test('Matching widths uses the lowest source, retains target paths and nibs and can preserve independent sizes', () => {
  const source = apply(d, { profile: 'ribbon', reverse: true, width: 31 }, ['s0'])
  const withInk = apply(source, { action: 'apply', preset: 'calligraphy', width: 12 }, ['s2'], 'ink')
  const ref = structuredClone(withInk.things[0])
  const inkBefore = I.current(withInk.things[2])
  const a = apply(withInk, { match: 'shape' }, [...ids].reverse())
  const b = apply(withInk, { match: 'size' })
  for (const doc of [a, b]) {
    assert.deepEqual(doc.things[0], ref)
    assert.equal(doc.things[1].color, d.things[1].color)
    assert.equal(doc.things[2].color, withInk.things[2].color)
    const ink = I.current(doc.things[2])
    assert.equal(ink.nib.kind, inkBefore.nib.kind)
    near(ink.nib.angle, inkBefore.nib.angle)
    assert.deepEqual(ink.profile, ref.construction.settings.profile)
    assert.equal(ink.reverse, true)
    assert.equal(doc.things[2].construction.parts[0].d, withInk.things[2].construction.parts[0].d)
    near(state(doc, 1).settings.width, doc === a ? 27 : 31)
    near(ink.width, doc === a ? 12 : 31)
  }
  const edit = apply(a, { side: 'center', smooth: false })
  assert.ok(state(edit, 1).handles.every((h) => h.left === h.right))
})
test('Chat distinguishes width grips from data profiles and checks each edge against the true centerline', () => {
  const trial = ask('Give the lines an arrow width profile').review.doc
  assert.equal(state(trial).settings.smooth, false)
  const updated = (s, doc = trial) => {
    const a = ask(s, doc)
    assert.ok(a.review, s + ' ' + a.text)
    return a.review.doc
  }
  const a = updated('Set the left edge of width handle 2 to 10 px')
  const b = updated('Set width handle 3 right edge to 5 pixels', a)
  const c = updated('Mirror the width profile', b)
  const channel = (v, i) => state(v).handles[i]
  near(channel(a, 1).left, 10)
  near(channel(a, 1).right, channel(trial, 1).right)
  near(channel(b, 2).right, 5)
  near(channel(c, 2).left, 5)
  near(channel(c, 1).right, 10)
  assert.equal(state(updated('Center all width handles', c)).handles[1].balance, 0)
  const r = updated('Reverse the width profile', c)
  assert.equal(state(r).settings.reverse, true)
  const next = updated('Insert a width handle at 46% with 16 px', r)
  near(channel(next, 1).at, 0.46)
  near(channel(next, 1).left + channel(next, 1).right, 16)
  const moved = updated('Move width handle 2 to 35%', next)
  near(channel(moved, 1).at, 0.35)
  assert.equal(state(updated('Remove width handle 2', moved)).handles.length, state(c).handles.length)
  assert.equal(state(updated('Use a half arrow profile')).settings.profile[2][2], 0.6875)
  assert.equal(state(updated('Set the width profile to two-way arrow')).handles.length, 6)
  assert.equal(state(updated('Make the width profile smooth')).settings.smooth, true)
  near(state(updated('Set the stroke base width to 18 px')).settings.width, 18)
  assert.ok(!ask('Match width profiles', trial).review)
  assert.ok(!ask('Show a line profile', trial).review)
  assert.ok(!ask('Do not reverse the width profile', trial).review)
  assert.ok(!ask('Remove width handle 1', trial).review)
  assert.ok(!ask('Move width handle 2 to 88%', trial).review)
})
test('Proposals reject path replacement, hidden sources, invalid handles and unrelated curve operations', () => {
  const a = apply(d, { profile: 'branch' })
  const { context, refs } = A.AssistantEdits.context(a, ids)
  assert.doesNotMatch(context, /construction|matrix|parts|widthEdits/)
  const plan = (options) =>
    A.AssistantEdits.plan(
      E,
      a,
      [{ op: 'curve', ids: ['L1'], options: { action: 'pressure', ...options } }],
      refs,
    )
  for (const change of [
    { action: 'bake' },
    { action: 'revise', width: 12 },
    {
      profile: [
        [0, 1],
        [1, 0.28],
      ],
    },
    { keep: true, profile: 'arrow' },
    { widthEdits: [{ index: 1, pixels: 25, value: 4 }] },
    { widthEdits: [{ at: 0.2, value: null }] },
    { widthEdits: [{ index: 1, left: -1 }] },
    { widthEdits: [{ index: 1, hidden: true }] },
    { side: 'bad' },
    { width: 0 },
    { profile: 'x' },
    { match: 'size' },
  ])
    assert.throws(() => plan(change))
  const locked = structuredClone(a)
  locked.things[0].locked = true
  assert.throws(() => apply(locked, { profile: 'arrow' }))
  const hidden = structuredClone(a)
  hidden.things[1].construction.parts[0].hidden = true
  assert.throws(() => apply(hidden, { side: 'mirror' }))
  const picture = E.validate({
    ...d,
    things: [{ kind: 'rect', id: 's0', color: '#101010', x: 10, y: 15, w: 320, h: 102 }],
  })
  assert.throws(() => apply(picture, { profile: 'arrow' }, ['s0']))
})
test('MCP reviews a width edit without sharing path data, then reports individual widths and exports the new lines', async () => {
  const saved = new Map()
  const run = service(
    E,
    { write: (r) => saved.set(r.id, structuredClone(r)), read: (key) => structuredClone(saved.get(key)) },
    'cellfolio://studio',
  ).execute
  const { id } = await run('import_figure', { project: d })
  const result = await run('assist_figure', {
    id,
    ids,
    question: 'Apply a spindle width profile',
    preview: true,
  })
  assert.equal(result.saved, false)
  assert.ok(result.preview.startsWith('data:image/png;base64,'))
  assert.doesNotMatch(JSON.stringify(result.commands), /matrix|construction|parts|points/)
  const { id: child } = await run('edit_figure', { id, commands: result.commands, dryRun: false })
  const inspected = await run('inspect_curve', { id: child, ids: ['s1'], pressure: true })
  assert.equal(inspected.curves[0].pressure.handles.length, 5)
  const report = await run('export_figure', { id: child, format: 'af' })
  assert.equal(report.pressureCurves, 3)
  assert.equal(report.pressureHandles, 15)
  assert.deepEqual(saved.get(id).doc.things, d.things)
})
