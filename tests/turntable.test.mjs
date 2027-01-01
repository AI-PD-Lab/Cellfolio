import test from 'node:test'
import assert from 'node:assert/strict'
import { scienceService } from '../scripts/science.mjs'
import { service } from '../server/api.mjs'
import { makeVolume } from './volume-fixture.mjs'
import { Resvg } from '@resvg/resvg-js'
import { engine as E } from '../scripts/common.mjs'
import { comparisonCif } from './model-fixture.mjs'
const A = E.author,
  S = A.Storyboard,
  T = S.turntable,
  P = A.ProteinArt
const code = P.sketch(P.parse(comparisonCif(), 1, [1, 2, 3, 4, 5]))
const add = (op, options, ids) => ({ op, options, ...(ids ? { ids } : {}) })
const ids = ['s', 't']
const original = [
  add('protein', {
    id: 's',
    x: 34,
    y: 62,
    w: 358,
    h: 358,
    drawing: code,
    values: { style: 'ribbon', yaw: 14, pitch: -12, compare: { mode: 'one', match: true } },
  }),
  add('text', {
    id: 't',
    text: 'Model {model}  ·  {yaw}°',
    fs: 19,
    bold: true,
    x: 10,
    y: 15,
    w: 396,
    align: 'middle',
  }),
]
const plain = () => E.validate(A.edit({ name: 'Turning models', w: 426, h: 440, things: [] }, original).doc)

const turn = (d, turntable = {}, options = {}, selection = ids) =>
  A.edit(d, [add('storyboard', { action: 'turntable', turntable, ...options }, selection)]).doc
const spin = { yaw: 360, frames: 40, models: [1, 2, 3, 4, 5], cycle: 'loop' }
const at = (d, i) => S.frame(d, 0, 1, i).things
test('A 3D turntable reprojects the original drawing on every frame, including after saving and reopening', async () => {
  const base = plain()
  const src = structuredClone(base)
  const d = E.validate(JSON.parse(JSON.stringify(turn(base, spin, { fps: 10 }))))
  assert.deepEqual(base, src)
  const info = S.info(d),
    list = S.samples(d)
  const s = info.steps[0].turntable
  assert.deepEqual([s.from, s.to, s.count, info.durationMs], ['Model 1 · 0°', 'Model 5 · 351°', 40, 4000])
  assert.equal(list.length, 40)
  assert.equal(S.limits(d, { format: 'mp4' }).list.length, 40)
  for (const [i, row] of list.entries()) {
    assert.equal(row.ms, 100)
    assert.equal(row.plane, i)
    const f = S.seek(d, 100 * i + 99),
      model = 1 + Math.floor(i / 8)
    assert.equal(f.plane, i)
    const [image, caption] = f.page.things
    assert.equal(caption.text, 'Model ' + model + '  ·  ' + i * 9 + '°')
    const yaw = ((14 + i * 9 + 180) % 360) - 180
    assert.deepEqual(
      image.trace,
      P.project(P.models.choose(code, model), { ...d.things[0].trace.view, framing: 'steady', yaw }, false),
    )
    assert.ok(!image.trace.drawing && !image.trace.view)
  }
  assert.equal(S.seek(d, 4000).plane, 39)
  assert.equal(S.frame(d, 0).things[1].text, 'Model 5  ·  351°')
  assert.deepEqual(d.things, src.things)
  const dest = { ...d, things: d.things.map((o) => ({ ...o, id: 'new' + o.id })) }
  dest.storyboard = S.remap(d, dest)
  const track = dest.storyboard[0].turntable
  assert.deepEqual(track.objects, ['news'])
  assert.deepEqual(track.captions, ['newt'])
  assert.deepEqual(at(dest, 16)[0].trace, at(d, 16)[0].trace)
  assert.notEqual(track.models, d.storyboard[0].turntable.models)
})
test('Signed turns and saved model orders have distinct endpoints, constant holds and no synthetic in-between models', () => {
  const d = plain()
  d.things[1].text = '{label} / {index} of {total} / {model} / {yaw}° / {pitch}° / {roll}°'
  const once = turn(d, { cycle: 'once', yaw: -360, pitch: 92, roll: 8, frames: 5, easing: 'smooth' })
  assert.equal(at(once, 1)[1].text, '-56.25° / 14.38° / 1.25° / 2 of 5 / 1 / -56.25° / 14.38° / 1.25°')
  assert.equal(at(once, 4)[1].text, '-360° / 92° / 8° / 5 of 5 / 1 / -360° / 92° / 8°')
  const swing = turn(d, { cycle: 'swing', yaw: 90, frames: 7 })
  const t = swing.storyboard[0].turntable
  assert.deepEqual(
    Array.from({ length: 7 }, (_, i) => T.pose(t, i).yaw),
    [0, 30, 60, 90, 67.5, 45, 22.5],
  )
  d.things[1].text = 'Simple caption'
  const m = turn(d, { cycle: 'swing', models: [1, 5, 3] })
  assert.equal(m.storyboard[0].holdMs, 2000)
  assert.deepEqual(
    S.samples(m).map(({ plane }) => at(m, plane)[1].text),
    ['Model 1', 'Model 5', 'Model 3', 'Model 5'],
  )
  assert.deepEqual(at(m, 3)[0].trace, at(m, 1)[0].trace)
  assert.deepEqual(
    S.samples(turn(d, { models: [1, 3, 5], frames: 11 }, { holdMs: 1073 }))
      .map((f) => f.ms)
      .reduce((a, b) => a + b),
    1073,
  )
  const reset = A.edit(m, [add('storyboard', { action: 'stopTurntable' })]).doc
  assert.equal(reset.storyboard[0].turntable, undefined)
  assert.deepEqual(reset.things, d.things)
})
test('Fixed distance holds the center and scale on the rotation axis and handles maps with all three camera angles', async () => {
  const d = {
    model: 1,
    chains: [
      { key: 'A', breaks: [], xyz: [0, -100, 0, 0, 100, 0, 200, 270, 120, 600, 0, 0, 940, 0, -200] },
    ],
  }
  const fits = (yaw, framing) =>
    P.project(d, { yaw, framing, pitch: 0, roll: 0, style: 'trace', perspective: 0 }, false)
      .segments.find((s) => s[1] === s[7])
      ?.slice(1, 3)
  const eye = fits(0, 'steady')
  assert.ok(Array.isArray(eye))
  for (const yaw of [30, 45, -45, 60, 90, -90, -120, 180]) assert.deepEqual(fits(yaw, 'steady'), eye)
  assert.notDeepEqual(fits(90, 'fit'), fits(0, 'fit'))
  const volume = await P.maps.open(makeVolume({ shape: [12, 12, 12] }))
  const drawing = P.sketch(P.parse(comparisonCif(), 1, [1, 5]), null, [1], volume)
  const page = plain()
  page.things[0].trace = P.project(drawing, { density: { mode: 'slice' }, style: 'cartoon' })
  const result = turn(page, { yaw: 360, pitch: 22, roll: -45, frames: 8, models: [1, 5] })
  const a = at(result, 0)[0].trace.illustration,
    b = at(result, 5)[0].trace.illustration
  assert.ok(a.density && b.density)
  assert.notDeepEqual(a.density, b.density)
  assert.equal(page.things[0].trace.drawing.model, 1)
})
test('3D playback validates explicit selections, model availability, timing and layer removal', () => {
  const d = plain()
  for (const bad of [
    { frames: 0 },
    { frames: 301 },
    { frames: 2.1 },
    { frames: 2, cycle: 'swing' },
    { models: [1, 2, 3], cycle: 'swing', frames: 3 },
    { models: [1, 1] },
    { models: [1, 6] },
    { objects: ['t'] },
    { captions: ['s'] },
    { objects: ['s', 's'] },
    { captions: ['t', 't'] },
    { objects: [] },
    { yaw: 1441 },
    { framing: 'dynamic' },
    { pitch: Infinity },
    { easing: 'bounce' },
    { cycle: '__proto__' },
    { yaw: 0 },
    { roll: 0, models: [1] },
    { layers: ['s'] },
    'spin',
    false,
    [],
  ])
    assert.throws(() => turn(d, bad), JSON.stringify(bad))
  for (const opts of [{ fps: 51 }, { fps: 0 }, { fps: 20, holdMs: 6000 }, { holdMs: 1199 }, { step: 2 }])
    assert.throws(() => turn(d, {}, opts))
  assert.throws(() => turn(d, {}, {}, ['t']))
  const h = plain()
  h.things[0].hidden = true
  assert.throws(() => turn(h))
  const l = plain()
  l.things[0].locked = true
  assert.ok(turn(l).things[0].locked)
  const a = turn(d, spin)
  const [s, t] = a.things
  assert.deepEqual(S.validate(a.storyboard, [s])[0].turntable.captions, [])
  assert.equal(S.validate(a.storyboard, [t])[0].turntable, undefined)
  assert.equal(S.validate(a.storyboard, [{ ...s, parts: [{}] }, t])[0].turntable, undefined)
  assert.equal(
    S.validate(a.storyboard, [{ ...s, trace: P.project(code, {}, false) }, t])[0].turntable,
    undefined,
  )
  assert.throws(() => at(a, 40))
})

test('3D and microscopy playback share timestamps only when their labels and frame counts agree', () => {
  const png = (i) =>
    'data:image/png;base64,' +
    new Resvg(
      '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="32"><rect width="64" height="32" fill="#' +
        i +
        '474bf"/></svg>',
    )
      .render()
      .asPng()
      .toString('base64')
  const d = plain()
  const movie = A.FigureMovie.validate({
    config: { axis: 't', first: 1, last: 3, step: 1 },
    indices: [1, 2, 3],
    values: [1, 2, 3],
    unit: 's',
    labels: ['1 s', '2 s', '3 s'],
    size: [64, 32],
    frames: [1, 2, 3].map(png),
  })
  d.things.push(
    A.put(d, 'image', { id: 'stack', x: 10, y: 30, w: 64, h: 32 }, 64, 32, {
      src: png(0),
      imageLab: { sources: [{ sample: 'motion' }], recipe: { steps: [] }, movie },
    }),
    { ...d.things[1], id: 'stamp', text: 'Time {value} {unit}' },
  )
  const page = A.edit(d, [
    add('storyboard', { action: 'movie', movie: { images: ['stack'], captions: ['stamp'] }, holdMs: 987 }),
  ]).doc
  assert.throws(() => turn(page, { frames: 2 }, { step: 1 }), /3 frames/)
  assert.throws(() => turn(page, { frames: 3 }, { step: 1 }, ['s', 'stamp']), /separate captions/)
  const ready = turn(page, { models: [1, 5, 3], frames: 3 }, { step: 1 })
  assert.equal(S.info(ready).durationMs, 987)
  for (const i of [0, 1, 2]) {
    const { plane, page } = S.seek(ready, i * 329)
    assert.equal(plane, i)
    assert.equal(page.things[1].text, 'Model ' + [1, 5, 3][i] + '  ·  0°')
    assert.equal(page.things[2].src, movie.frames[i])
    assert.equal(page.things[3].text, 'Time ' + (i + 1) + ' s')
  }
  const outro = turn(
    ready,
    { yaw: 32, cycle: 'once', frames: 4 },
    { transition: 'fade', transitionMs: 500 },
  )
  assert.equal(S.frame(outro, 1, 0.5).things[1].text, 'Model 3  ·  0°')
  assert.equal(S.frame(outro, 1, 1, 0).things[1].text, 'Model 1  ·  0°')
  const stopped = A.edit(ready, [add('storyboard', { action: 'stopMovie' })]).doc
  assert.ok(stopped.storyboard[0].turntable)
  assert.ok(!stopped.storyboard[0].movie)
})
test('Chat revises the same turntable and rejects hidden layers, ambiguous selections and unreviewed inputs', () => {
  const H = A.AssistantStory,
    d = plain()
  for (const s of [
    'How can I make a turntable?',
    'Turn the protein left by 24 degrees',
    'Do not play models 1, 2',
    'Find a turntable example',
    'Set text to “Play models 1,5,3”',
    'Compare model 2 with model 4',
    'Change the color of model 1',
  ])
    assert.equal(H.intent(s), false, s)
  const advance = (q, prev = null) => {
    assert.ok(H.intent(q, !!prev), q)
    const { commands, step, info } = H.prepare(d, ids, q, prev)
    const t = info.steps[step - 1].turntable
    assert.equal(step, 1)
    return { commands, step, t, ms: info.durationMs }
  }
  let a = advance('Spin this protein through 360 degrees in 6 seconds')
  assert.deepEqual([a.t.yaw, a.ms, a.t.frames], [360, 6000, 60])
  a = advance('Reverse the turn', a)
  assert.equal(a.t.yaw, -360)
  a = advance('Tilt by 60 degrees instead', a)
  assert.deepEqual([a.t.yaw, a.t.pitch], [0, 60])
  a = advance('Use 36 frames', a)
  a = advance('Play models 1,5,3', a)
  a = advance('Play the models back and forth', a)
  a = advance('Make it 3 seconds', a)
  assert.deepEqual([a.t.pitch, a.t.frames, a.t.cycle, a.t.models, a.ms], [60, 36, 'swing', [1, 5, 3], 3000])
  a = advance('Only play models 3 through 1', a)
  assert.deepEqual([a.t.pitch, a.t.models, a.t.frames], [0, [3, 2, 1], 4])
  a = advance('Reverse the models', a)
  assert.deepEqual(a.t.models, [1, 2, 3])
  a = advance('Camera only', a)
  a = advance('Make it smoother', a)
  a = advance('Fit each angle', a)
  a = advance('Set 24 fps for 4 seconds', a)
  assert.deepEqual(
    [a.t.framing, a.t.yaw, a.t.frames, a.t.easing, a.ms, a.t.models],
    ['fit', 360, 96, 'smooth', 4000, undefined],
  )
  assert.deepEqual(advance('Remove the turntable', a).t, undefined)
  assert.deepEqual(advance('Play models 1, 3 and 4 at 4 frames per second').ms, 750)
  assert.throws(() => advance('Play models 5, 6'))
  assert.throws(() => advance('Spin this drawing using 29 frames at 2 fps for 3 seconds'))
  const tamper = structuredClone(a.commands)
  tamper[0].options.turntable.objects = ['s']
  assert.throws(() => H.replay(d, tamper), /original presentation/)
  assert.throws(() =>
    H.prepare({ ...d, things: d.things.map((o) => ({ ...o, hidden: true })) }, ids, 'Spin this protein'),
  )
  d.things.push({ ...d.things[0], id: 'extra' })
  assert.throws(() => H.prepare(d, [], 'Spin this protein'))
  assert.deepEqual(H.prepare(d, [], 'Spin both drawings').commands[0].ids, ['s', 'extra'])
  assert.equal(d.storyboard, undefined)
})
test('MCP returns replayable preview-only 3D commands, saves a new revision and exports a timed animation', async (t) => {
  const net = t.mock.method(globalThis, 'fetch', () => {
    throw Error('Network forbidden')
  })
  const sc = scienceService()
  t.after(() => sc?.close())
  const entries = new Map()
  const run = service(
    E,
    { write: (r) => entries.set(r.id, structuredClone(r)), read: (k) => structuredClone(entries.get(k)) },
    'cellfolio://studio',
    sc,
  ).execute
  const { id } = await run('edit_figure', {
    name: 'Turning models',
    width: 426,
    height: 440,
    commands: original,
  })
  const a = await run('assist_figure', {
    id,
    ids,
    question: 'Make a turntable of the selected drawing over 3 seconds',
    preview: true,
  })
  assert.match(a.preview, /^data:image\/png/)
  assert.equal(a.edit.arguments.dryRun, true)
  assert.equal(a.storyboard.durationMs, 3000)
  assert.deepEqual(a.stepPlan.commands[0].ids, ids)
  assert.doesNotMatch(JSON.stringify(a.stepPlan), /"xyz"|atom_site|"drawing"|bytes/)
  const b = await run('assist_figure', {
    question: 'Only play models 1, 5, 3',
    previousSteps: a.stepPlan,
    preview: true,
  })
  assert.equal(b.storyboard.selected, 1)
  assert.equal(b.storyboard.steps[0].turntable.count, 3)
  assert.equal(entries.size, 1)
  const saved = await run('edit_figure', { ...b.edit.arguments, dryRun: false })
  assert.notEqual(saved.id, id)
  assert.equal(entries.size, 2)
  const info = await run('inspect_protein', { id: saved.id, object: 's' })
  assert.deepEqual(info.models, [1, 2, 3, 4, 5])
  assert.equal(info.model, 1)
  const inspect = await run('inspect_figure', { id: saved.id, storyboard: true, step: 1 })
  assert.deepEqual(inspect.storyboard.selected.turntable.models, [1, 5, 3])
  if (sc) {
    const result = await run('export_figure', { id: saved.id, format: 'apng', width: 200 })
    assert.ok(result.resource.blob.length > 100)
    assert.equal(result.frames, 3)
    assert.equal(result.durationMs, 3000)
  }
  assert.equal(net.mock.callCount(), 0)
})
