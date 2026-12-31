import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
const A = E.author,
  S = A.Storyboard
const dot = { x: 15, y: 15, w: 20, h: 20, kind: 'ellipse', color: '#b74162', id: 'dot' }
const guide = {
  x: 70,
  y: 110,
  w: 240,
  h: 120,
  kind: 'path',
  color: '#3679db',
  stroke: '#3679db',
  noFill: true,
  weight: 3,
  id: 'g',
  d: 'M0 1C0 0 1 0 1 1',
  matrix: [1, 0, 0, 1, 0, 0],
}
const doc = E.validate({ name: 'Moving marker', w: 460, h: 290, things: [guide, dot] })
const path = (a = {}, ids = ['dot']) => ({
  op: 'storyboard',
  ids,
  options: { action: 'build', mode: 'path', guide: 'g', facing: 'forward', ...a },
})
const d = A.edit(doc, [path()]).doc

const edit = (page, ...commands) => A.edit(page, commands).doc
const close = (a, b, tol = 0.001) => assert.ok(Math.abs(a - b) < tol, 'Expected ' + b + ', got ' + a)
const center = (item, x, y, angle) => {
  close(item.x + item.w / 2, x)
  close(item.y + item.h / 2, y)
  if (angle != null) close(item.rot, angle)
}
const pose = (step, options = {}, ids = ['dot']) => ({
  op: 'storyboard',
  ids,
  options: { action: 'pose', step, ...options },
})
const at = (page, t, index = 1) => S.frame(page, index, t).things[1]
test('A marker follows arc length and tangent in page coordinates without altering the visible path', async () => {
  assert.deepEqual(d.things, doc.things)
  const before = JSON.stringify(d)
  center(at(d, 0), 70, 230, -90)
  center(at(d, 0.5), 190, 140, 0)
  center(at(d, 1), 310, 230, 90)
  const left = at(d, 0.25)
  center(left, 110.045, 160.855, -32.06984)
  const right = at(d, 0.75)
  close(left.x + right.x, 360)
  close(left.rot + right.rot, 0)
  center(S.seek(d, 1500).page.things[1], 190, 140, 0)
  assert.equal(S.info(d).durationMs, 3000)
  assert.equal(JSON.stringify(d), before)
  assert.deepEqual(E.validate(JSON.parse(before)).storyboard, d.storyboard)
  assert.doesNotMatch(await E.graphics().svg(S.frame(d, 1, 0.62)), /NaN|Infinity|undefined/)
})
test('The guide can be hidden or reversed and group offsets rotate while labels can stay upright', () => {
  const base = E.validate({ ...doc, things: [guide, dot, { ...dot, id: 'peer', x: 55 }] })
  const move = (facing) =>
    edit(base, path({ facing, showGuide: false, start: 1, end: 0 }, ['g', 'dot', 'peer']))
  const upright = move('fixed')
  center(at(upright, 0), 290, 230, 0)
  center(at(upright, 1), 50, 230, 0)
  assert.equal(S.frame(upright, 0).things[0].hidden, true)
  assert.equal(upright.things[0].hidden, doc.things[0].hidden)
  const reverse = move('reverse')
  center(at(reverse, 0), 310, 250, 270)
  center(S.frame(reverse, 0).things[2], 310, 210, 270)
  center(at(reverse, 0.5), 210, 140, 180)
  center(at(reverse, 1), 70, 210, 90)
})
test('Waypoints combine with pose controls and survive copying, editing or removing the guide', () => {
  const extra = { op: 'storyboard', options: { action: 'duplicate', step: 1 } }
  const x = edit(
    d,
    extra,
    pose(2, { track: { guide: 'g', at: 0.5 }, dx: 14, opacity: 0.2, scale: 2, angle: 18 }),
  )
  center(at(x, 1), 204, 140, 18)
  close(at(x, 1).w, 40)
  close(at(x, 1).opacity, 0.2)
  const snapped = edit(x, { op: 'artboard', options: { action: 'duplicate', id: 'next' } })
  assert.notEqual(snapped.things[0].id, 'g')
  assert.equal(snapped.storyboard[1].poses[0].track.guide, snapped.things[0].id)
  center(at(snapped, 1), 204, 140, 18)
  snapped.things[0].x += 20
  center(at(snapped, 1), 224, 140, 18)
  snapped.things[0].rot = 180
  center(at(snapped, 1), 224, 200, 18)
  const cleared = edit(x, pose(2, { track: null }))
  assert.equal(cleared.storyboard[1].poses[0].track, undefined)
  center(at(cleared, 1), 39, 25, 18)
  const deleted = E.validate({ ...x, things: x.things.slice(1) })
  assert.equal(deleted.storyboard[1].poses[0].track, undefined)
  center(S.frame(deleted, 1).things[0], 39, 25, 18)
  assert.equal(x.storyboard[1].poses[0].track.guide, 'g')
})
test('Ink centerlines and editable biological brushes use the same positions as their original marks', () => {
  const ink = A.InkStudio.draw({
    points: [
      [60, 165],
      [246, 135],
      [425, 170],
    ],
    preset: Object.keys(A.InkStudio.presets)[0],
  })
  const q = A.InkStudio.spine(ink),
    point = q.getPointAt(q.length * 0.41)
  const blank = { ...doc, things: [] }
  const move = (o) => edit(E.validate({ ...blank, things: [o, dot] }), path({ guide: o.id }))
  center(at(move(ink), 0.41), point.x, point.y)
  for (const preset of A.BioBrush.catalog()) {
    const item = edit(blank, { op: 'bioBrush', options: { preset: preset.id } }).things[0]
    const before = A.BioBrush.spine(item),
      moveItem = move(item)
    const v = at(moveItem, 0)
    center(v, before.samples[0].x + item.x, before.samples[0].y + item.y)
    assert.ok(Number.isFinite(at(moveItem, 0.4).rot))
  }
})
test('A motion path can use an alias created in the same edit, and enters or leaves without jumps', () => {
  const x = edit(
    doc,
    { op: 'shape', options: { type: 'rounded', x: 34, y: 46, w: 300, h: 120 }, as: 'loop' },
    path({ guide: '@loop', start: 0.1, end: 0.6 }),
  )
  const id = x.things.at(-1).id
  assert.equal(x.storyboard[0].poses[0].track.guide, id)
  const cut = edit(x, pose(1, { track: null }))
  const last = at(cut, 1),
    mid = at(cut, 0.5)
  close(mid.x, (last.x + dot.x) / 2)
  close(mid.y, (last.y + dot.y) / 2)
  const missing = edit(x, { op: 'storyboard', ids: ['dot'], options: { action: 'exclude', step: 1 } })
  close(at(missing, 0.5).x, last.x)
  close(at(missing, 0.5).opacity, 0.5)
  const appended = edit(x, path({ append: true, guide: 'g' }))
  assert.equal(appended.storyboard.length, 4)
  assert.equal(appended.storyboard[2].transition, 'cut')
})
test('A bad guide, self-reference or out-of-range waypoint is rejected without touching the document', () => {
  const original = JSON.stringify(d)
  for (const options of [
    { guide: 'gone' },
    { guide: 'dot' },
    { start: -0.2 },
    { end: 3 },
    { start: 1 },
    { showGuide: 4 },
    { facing: 'crazy' },
  ]) {
    assert.throws(() => edit(d, path(options)))
  }
  for (const track of [
    { guide: 'dot', at: 0.6 },
    { guide: 'g', at: -1 },
    { guide: 'g', at: 1.04 },
    { guide: 'g', at: 1, offsetX: Infinity },
    { guide: 'g', at: 1, unknown: 1 },
  ]) {
    assert.throws(() => edit(d, pose(1, { track })))
  }
  assert.throws(() => edit(d, path({}, [])), /Select/)
  assert.equal(S.path.usable({ ...guide, d: 'M0 0L1 0M0 1L1 1' }), false)
  assert.equal(S.path.usable({ ...guide, kind: 'arrow', from: 'dot' }), false)
  assert.equal(JSON.stringify(d), original)
})
test('One chat chooses the selected path, revises its direction and keeps the original steps unchanged', () => {
  const H = A.AssistantStory
  let previous
  const ask = (question, ids = ['g', 'dot']) => {
    assert.equal(
      A.StudioAssistant.route({ question, previous: previous ? 'present' : undefined }).skill,
      'present',
      question,
    )
    return (previous = H.prepare(doc, ids, question, previous))
  }
  const plan = ask(
    'Move the selected icon along the selected path from 20% to 90% in 1.8 seconds and turn with the curve',
  )
  assert.equal(plan.step, 2)
  assert.equal(plan.page.storyboard[1].transitionMs, 1800)
  assert.equal(plan.page.storyboard[0].poses[0].track.at, 0.2)
  assert.equal(plan.page.storyboard[1].poses[0].track.at, 0.9)
  assert.equal(plan.page.storyboard[0].poses[0].track.facing, 'forward')
  const flipped = ask('Reverse the motion', [])
  assert.equal(flipped.page.storyboard[0].poses[0].track.at, 0.9)
  assert.equal(flipped.page.storyboard[1].poses[0].track.at, 0.2)
  assert.equal(flipped.page.storyboard[0].poses[0].track.facing, 'reverse')
  assert.equal(plan.commands[0].options.start, 0.2)
  ask('Hide the guide')
  ask('Keep the labels upright')
  const fine = ask('Start at 60% and end at 40%')
  assert.equal(fine.commands[0].options.start, 0.6)
  assert.equal(fine.commands[0].options.end, 0.4)
  assert.equal(fine.commands[0].options.facing, 'fixed')
  assert.equal(fine.page.storyboard[0].layers.includes('g'), false)
  const fresh = edit(doc, ...fine.commands)
  assert.deepEqual(fresh.storyboard[0].poses, fine.page.storyboard[0].poses)
  assert.equal(doc.storyboard, undefined)
  const two = { ...doc, things: [...doc.things, { ...guide, id: 'other' }] }
  assert.throws(() => H.prepare(two, ['dot'], 'Follow a path'), /Select one motion path/)
  const selected = H.prepare(two, ['other', 'dot'], 'Move along the path')
  assert.equal(selected.commands[0].options.guide, 'other')
  assert.equal(H.prepare(doc, ['dot'], 'Animate along the selected curve').commands[0].options.guide, 'g')
  assert.equal(H.intent('How do I move an object along a path?'), false)
  assert.equal(H.intent('Do not animate along the curve'), false)
})
