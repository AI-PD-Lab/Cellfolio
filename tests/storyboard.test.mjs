import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { engine as E, root, Artboards as B } from '../scripts/common.mjs'

const A = E.author,
  S = A.Storyboard
const lesson = E.validate(
  A.ProjectPackage.read(new Uint8Array(readFileSync(join(root, 'docs/lessons/learning-curves.cfpack')))),
)
const block = (id, x, extra = {}) => ({
  id,
  x,
  y: 40,
  w: 100,
  h: 100,
  color: '#6e3eda',
  kind: 'rect',
  ...extra,
})
const page = E.validate({
  name: 'Sequence',
  w: 640,
  h: 380,
  things: [
    block('a', 100),
    block('b', 320),
    block('c', 460, { hidden: true }),
    block('caption', 12, { kind: 'text', text: 'Input data', y: 300, fs: 19 }),
  ],
})
const story = (action, options = {}, ids = []) => ({
  op: 'storyboard',
  options: { action, ...options },
  ids,
})
const edit = (doc, ...commands) => A.edit(doc, commands).doc
const show = (d, i, p = 1) => S.content(S.frame(d, i, p)).map((o) => o.id)
const ordered = [story('build', { order: 'selection' }, ['b', 'a'])]
const step = (name, ids, options = {}) => story('add', { name, ...options }, ids)

test('Workflow icons, labels, rings, arrows and graph headings remain together in reading order', async () => {
  const before = JSON.stringify(lesson)
  const d = edit(lesson, story('build'))
  assert.deepEqual(
    d.storyboard.map((s) => s.name),
    [
      'Image input',
      'Convolution',
      'Pooling',
      'Classifier',
      'Classification accuracy',
      'Classification loss',
    ],
  )
  assert.deepEqual(
    d.storyboard.map((s, i) => show(d, i).length),
    [5, 9, 13, 17, 18, 19],
  )
  const left = S.frame(d, 0)
  const visible = S.content(left)
  assert.equal(visible.find((o) => o.kind === 'icon').key, 'ml_image')
  assert.deepEqual(
    visible.filter((o) => o.kind === 'text').map((o) => o.text),
    ['Image classification', 'Image input', 'Simulated training and validation curves'],
  )
  assert.equal(
    visible.find((o) => o.kind === 'chart'),
    undefined,
  )
  for (const [i, n] of [1, 2, 3].entries())
    assert.equal(S.content(S.frame(d, i + 1)).filter((o) => o.kind === 'arrow').length, n)
  const svg = async (d) => (await E.graphics().svg(d)).replace(/cfplot\d+/g, 'cfplot')
  assert.equal(await svg(S.frame(d, 5)), await svg(lesson))
  assert.deepEqual(E.validate(JSON.parse(JSON.stringify(d))).storyboard, d.storyboard)
  assert.deepEqual(d.things, lesson.things)
  assert.equal(JSON.stringify(lesson), before)
})
test('Selection order works with aliases, non-target layers remain visible and focus is optional', () => {
  const d = edit(page, ...ordered)
  assert.deepEqual(show(d, 0), ['b', 'caption'])
  assert.deepEqual(show(d, 1), ['a', 'b', 'caption'])
  assert.deepEqual(S.info(d).unused, [])
  const selected = A.edit(d, [story('select', { step: 1 })])
  assert.deepEqual(selected.selection, ['b', 'caption'])
  const g = edit(
    page,
    { op: 'text', options: { text: 'Trial' }, as: 'extra' },
    story('build', { order: 'selection', mode: 'isolate' }, ['@extra', 'b']),
  )
  assert.deepEqual(show(g, 0), ['a', 'caption', g.things.at(-1).id])
  assert.deepEqual(show(g, 1), ['a', 'b', 'caption'])
  const f = edit(page, story('build', { mode: 'focus', dim: 0.25 }, ['a', 'b']))
  assert.equal(S.frame(f, 1).things[0].opacity, 0.25)
  assert.equal(S.frame(f, 0).things[1].opacity, 0.25)
  assert.equal(S.frame(f, 1).things[3].opacity, 1)
  assert.deepEqual(show(edit(lesson, story('build', { count: 3 })), 0).length, 9)
})
test('Pose, membership, reorder, undoable operations and step choices do not move the source layers', () => {
  const d = edit(
    page,
    step('Start', ['a'], { id: 'one' }),
    story('duplicate', { step: 'one', id: 'two' }),
    story('include', { step: 'two' }, ['b']),
    story('pose', { step: 2, dx: 50, dy: 80, scale: 0.5, angle: 15, opacity: 0.6 }, ['a']),
    story('update', { all: true, transition: 'zoom', ease: 'linear', holdMs: 500, transitionMs: 250 }),
  )
  const view = S.frame(d, 1)
  assert.deepEqual(show(d, 0), ['a'])
  assert.deepEqual(show(d, 1), ['a', 'b'])
  const { x, y, w, rot, opacity } = view.things[0]
  assert.deepEqual([x, y, w, rot, opacity], [175, 145, 50, 15, 0.6])
  assert.deepEqual(d.things, page.things)
  const changed = edit(
    d,
    story('reorder', { step: 2, at: 0 }),
    story('update', { step: 1, name: 'First' }),
    story('reset', { step: 1 }, ['a']),
    story('exclude', { step: 1 }, ['a']),
  )
  assert.equal(changed.storyboard[0].name, 'First')
  assert.equal(changed.storyboard[0].poses, undefined)
  assert.deepEqual(show(changed, 0), ['b'])
  assert.deepEqual(show(edit(changed, story('capture', { step: 1 })), 0), ['a', 'b', 'caption'])
  assert.deepEqual(show(edit(changed, story('only', { step: 1 }, ['caption'])), 0), ['caption'])
  assert.deepEqual(edit(d, story('clear')), page)
  assert.deepEqual(edit(d, story('remove', { step: 1 }), story('remove', { step: 1 })), page)
  assert.equal(d.storyboard[0].id, 'one')
})
test('Elapsed time and frame times agree across cuts, smooth transitions, holds and final boundary', () => {
  for (const transition of S.transitions) {
    const d = edit(
      page,
      step('First', ['a'], { holdMs: 535 }),
      step('Last', ['b'], { holdMs: 1190, transition, transitionMs: 375 }),
    )
    const span = transition === 'cut' ? 0 : 375
    const total = 535 + 1190 + span
    assert.equal(S.info(d).durationMs, total)
    for (const fps of [1, 7, 12, 30]) {
      const samples = S.samples(d, fps)
      assert.equal(
        samples.reduce((t, s) => s.ms + t, 0),
        total,
      )
      let time = 0
      for (const sample of samples) {
        const v = S.seek(d, time)
        assert.equal(v.index, sample.index)
        assert.ok(Math.abs((v.progress - sample.progress) * span) < 0.51)
        assert.ok(sample.ms > 0)
        time += sample.ms
      }
    }
    assert.equal(S.seek(d, total).progress, 1)
    assert.equal(S.seek(d, total).index, 1)
    assert.equal(S.seek(d, 535).index, 1)
    assert.equal(S.seek(d, 534).index, 0)
    assert.deepEqual(show(d, 1, 0), span ? ['a'] : ['b'])
    if (!span) continue
    const middle = S.seek(d, 535 + span / 2).page
    assert.deepEqual(
      middle.things.slice(0, 2).map((o) => o.opacity),
      [0.5, 0.5],
    )
    if (transition === 'zoom') assert.ok(middle.things[1].w < 100)
    if (transition === 'rise') assert.ok(middle.things[1].y > 40)
    if (transition === 'slide') assert.ok(middle.things[0].x < 100)
  }
})

test('Step layers and poses follow a cloned board but never move into an unrelated new board', () => {
  const d = edit(page, ...ordered, story('pose', { step: 2, dx: 25 }, ['a']))
  const action = (action, options = {}, ids = []) => ({
    op: 'artboard',
    ids,
    options: { action, ...options },
  })
  const clone = edit(d, action('duplicate', { id: 'other' }))
  assert.deepEqual(
    clone.storyboard.map((s) => s.name),
    d.storyboard.map((s) => s.name),
  )
  assert.equal(clone.storyboard[1].poses[0].layer, clone.things[0].id)
  assert.notEqual(clone.storyboard[0].id, d.storyboard[0].id)
  assert.equal(S.frame(clone, 1).things[0].x, 125)
  assert.ok(!clone.storyboard.flatMap((s) => s.layers).includes('a'))
  const original = edit(clone, action('switch', { board: 'board-1' }))
  assert.deepEqual(original.storyboard, d.storyboard)
  const blank = edit(original, action('new', { id: 'next' }))
  assert.equal(blank.storyboard, undefined)
  const removed = edit(original, { op: 'delete', ids: ['a'] })
  assert.equal(removed.storyboard[1].poses, undefined)
  assert.deepEqual(removed.storyboard[1].layers.sort(), ['b', 'caption'])
  const moved = edit(original, action('moveSelection', { board: 'other' }, ['b']))
  assert.ok(
    !B.page(moved, 'board-1')
      .storyboard.flatMap((s) => s.layers)
      .includes('b'),
  )
  assert.ok(!moved.storyboard.flatMap((s) => s.layers).includes('b'))
})
test('New and hidden layers stay out and clipping a shape never exposes the mask-only object', async () => {
  const b = edit(page, ...ordered)
  const d = edit(
    b,
    { op: 'hide', ids: ['b'], options: { value: true } },
    { op: 'text', options: { text: 'New material' } },
  )
  assert.deepEqual(show(d, 0), ['caption'])
  assert.deepEqual(S.info(d).unused, [d.things.at(-1).id])
  assert.equal(S.info(d).steps[0].omitted, 1)
  assert.doesNotMatch(await E.graphics().svg(S.frame(d, 0)), /New material/)
  const base = E.validate({
    name: 'Stencil',
    w: 400,
    h: 300,
    things: [
      block('red', 80, { w: 200, color: '#ff0000' }),
      block('blue', 120, { w: 90, color: '#0000ff' }),
    ],
  })
  const clipped = edit(
    base,
    { op: 'clip', ids: ['red'], options: { source: 'blue', values: { mode: 'shape', stencil: true } } },
    story('build'),
  )
  assert.deepEqual(clipped.storyboard[0].layers, ['red'])
  const png = async (d) => (await E.graphics().png(d, { width: 400 })).bytes
  assert.equal(await png(S.frame(clipped, 0)), await png(clipped))
})
test('Connected arrows follow their targets without mutating the underlying route', () => {
  const d = edit(
    page,
    { op: 'connect', options: { kind: 'arrow', from: 'a', to: 'b' } },
    step('Start'),
    step('End'),
    story('pose', { dx: 125, dy: 80 }, ['b']),
  )
  const old = structuredClone(d)
  for (const i of [1, 0.75, 0.5, 0.25, 0]) {
    const f = S.frame(d, 1, i)
    const z = f.things.at(-1)
    if (i > 0) assert.ok(z.w > d.things.at(-1).w && z.h > 0)
    assert.equal(z.to, 'b')
  }
  assert.deepEqual(d, old)
  assert.throws(() => edit(d, story('pose', { dx: 50 }, [d.things.at(-1).id])), /linked objects/)
})
test('Invalid edits and unbounded step data fail atomically', () => {
  const started = edit(page, ...ordered),
    backup = structuredClone(started)
  for (const operation of [
    story('add', { holdMs: 0 }),
    story('pose', { scale: 33 }, ['b']),
    story('pose', { angle: -Infinity }, ['b']),
    story('pose', { step: 1, dy: 2 }, ['a']),
    story('include', { step: 'none' }, ['a']),
    story('update', { all: true, step: 1 }),
    story('duplicate', { id: started.storyboard[0].id }),
    story('add', { name: '  ' }),
    story('update', { transition: 'bounce' }),
    story('build', { mode: 'inject' }),
    story('build', { order: 'unknown' }),
    story('include', {}, ['c']),
    story('add', { dx: 14 }),
    story('update', { transitionMs: -1 }),
    story('only', {}, []),
    story('reorder', { at: 10 }),
    story('update', { holdMs: 4.5 }),
  ]) {
    assert.throws(() => edit(started, operation), /Command 1/)
  }
  assert.deepEqual(started, backup)
  const s = started.storyboard[1]
  for (const storyboard of [
    [],
    [s, s],
    Array.from({ length: 61 }, (_, i) => ({ ...s, id: '' + i })),
    [{ ...s, extra: {} }],
    [{ ...s, layers: ['a', 'a'] }],
    [{ ...s, poses: [{ layer: 'c' }] }],
    [{ ...s, poses: [{ layer: 'a', opacity: 2 }] }],
  ])
    assert.throws(() => E.validate({ ...page, storyboard }))
  assert.throws(() => S.seek(started, -1))
  assert.throws(() => S.samples(started, 31))
})
