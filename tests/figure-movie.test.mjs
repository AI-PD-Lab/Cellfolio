import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E, ScienceData as S, ScientificDrawing as Draw } from '../scripts/common.mjs'
import { scienceService } from '../scripts/science.mjs'
import { service } from '../server/api.mjs'
import { Resvg } from '@resvg/resvg-js'
const A = E.author,
  B = A.Storyboard,
  M = A.FigureMovie
const sample = (i) =>
  'data:image/png;base64,' +
  new Resvg(
    '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="32"><rect width="64" height="32" fill="#' +
      i +
      '474bf"/></svg>',
  )
    .render()
    .asPng()
    .toString('base64')
const clip = M.validate({
  config: { axis: 't', first: 2, last: 10, step: 2 },
  indices: [2, 4, 6, 8, 10],
  labels: ['1 s', '2 s', '3 s', '4 s', '5 s'],
  size: [64, 32],
  values: [1, 2, 3, 4, 5],
  unit: 's',
  frames: [1, 3, 5, 7, 9].map(sample),
})
const plot = {
  title: 'Response',
  x: 'Time (s)',
  y: 'Signal',
  series: [
    {
      shape: 'linepoints',
      name: 'Readings',
      points: [
        [1, 3],
        [2, 4],
        [3, 12],
        [4, 24],
        [5, 4],
      ],
    },
  ],
}
const chart = (style) =>
  S.chart({ plot, style: S.styleChange({}, { values: { xMin: 0, xMax: 6, legend: 'none', ...style } }) })
const page = () => {
  const d = E.validate({ name: 'Playback', w: 1000, h: 480, things: [] })
  d.things.push(
    A.put(d, 'image', { x: 30, y: 100, w: 320, h: 160, id: 'movie' }, 320, 160, {
      src: sample(0),
      imageLab: { sources: [{ sample: 'motion' }], recipe: { steps: [] }, movie: clip },
    }),
    A.put(d, 'text', { x: 30, y: 290, w: 320, h: 80, id: 'stamp' }, 320, 80, {
      text: 'Time {value} {unit} · frame {index}',
      fs: 23,
      color: '#333333',
      align: 'start',
    }),
    A.insertChart(d, chart(), { x: 360, y: 50, w: 610, h: 380, id: 'graph' }),
  )
  return E.validate(d)
}
const opts = { images: ['movie'], graphs: ['graph'], captions: ['stamp'], mode: 'both', color: '#b62245' }
const edit = (d, action, options, ids = []) =>
  A.edit(d, [{ op: 'storyboard', ids, options: { action, ...options } }]).doc
const play = (d = page(), opts2 = {}) => edit(d, 'movie', { movie: opts, holdMs: 713, ...opts2 })
const visible = (o) => !o.hidden
test('One step holds every plane and joins the same label and calibrated graph without changing the source', async () => {
  const p = play()
  const things = [
    ...p.things,
    { kind: 'text', id: 'title', text: 'Results' },
    { kind: 'text', id: 'index', text: '{index}' },
  ]
  assert.deepEqual(
    M.selectedCaptions(
      things,
      things.map((o) => o.id),
    ),
    ['stamp', 'index'],
  )
  assert.deepEqual(M.selectedCaptions(things, ['title', 'movie']), ['title'])
  const before = JSON.stringify(p)
  const info = B.info(p)
  assert.equal(info.durationMs, 713)
  assert.equal(info.steps[0].movie.count, 5)
  assert.equal(info.steps[0].movie.from, '1 s')
  assert.equal(B.limits(p).list.length, 5)
  for (const fps of [1, 12, 30]) {
    let time = 0
    for (const [i, s] of B.samples(p, fps).entries()) {
      assert.equal(s.plane, i)
      assert.equal(B.seek(p, time + s.ms - 1).plane, i)
      const { page: f, plane } = B.seek(p, time)
      assert.equal(plane, i)
      assert.equal(f.things[0].src, clip.frames[i])
      assert.equal(f.things[1].text, 'Time ' + (i + 1) + ' s · frame ' + (i * 2 + 3))
      assert.deepEqual(f.things[2].frameCursor, { x: i + 1, mode: 'both', color: '#b62245' })
      const xml = await E.graphics().svg(f)
      assert.match(xml, /cf-time-marker/)
      assert.match(xml, /cftrace/)
      assert.ok(xml.includes(clip.frames[i]))
      assert.ok(!xml.includes(sample(0)))
      time += s.ms
    }
    assert.equal(time, 713)
  }
  assert.equal(B.seek(p, 713).plane, 4)
  assert.equal(B.frame(p, 0).things[0].src, clip.frames[4])
  assert.equal(JSON.stringify(p), before)
})
test('Trimmed, reversed playback and transitions use the same positions and timing on screen and on export', () => {
  let p = play(page(), {
    movie: { ...opts, startFrame: 2, endFrame: 4, reverse: true, offset: 10, scale: 2 },
  })
  const s = B.samples(p)
  assert.deepEqual(
    s.map((t) => B.frame(p, 0, t.progress, t.plane).things[2].frameCursor.x),
    [18, 16, 14],
  )
  p = edit(p, 'duplicate', { transition: 'fade', transitionMs: 440 })
  p = edit(p, 'movie', { step: 2, movie: { ...opts, link: 'index' }, fps: 5 })
  assert.equal(B.info(p).durationMs, 713 + 440 + 1000)
  assert.equal(B.seek(p, 713).page.things[0].src, clip.frames[1])
  assert.equal(B.seek(p, 713 + 439).page.things[0].src, clip.frames[1])
  assert.equal(B.seek(p, 713 + 440).page.things[2].frameCursor.x, 3)
  assert.equal(B.seek(p, 713 + 440 + 400).page.things[0].src, clip.frames[2])
  assert.equal(
    B.samples(p).reduce((n, s) => n + s.ms, 0),
    B.info(p).durationMs,
  )
  assert.equal(B.samples(p).filter((s) => s.plane != null).length, 8)
  const end = edit(p, 'stopMovie', { step: 2 })
  assert.equal(end.storyboard[1].movie, undefined)
  assert.deepEqual(end.things[0].imageLab.movie, clip)
  const single = edit(page(), 'movie', {}, ['movie', 'stamp', 'graph'])
  assert.deepEqual(single.storyboard[0].movie.images, ['movie'])
  assert.equal(single.storyboard[0].holdMs, 833)
})
test('A numeric X marker respects horizontal, reversed, logarithmic and split axes', () => {
  for (const horizontal of [false, true])
    for (const invertX of [false, true]) {
      const audit = {}
      const c = chart({ horizontal, invertX })
      const xml = Draw.render(c, null, audit, 1, { mode: 'line', color: '#3f72e8', x: 1.5 })
      const [L, T, R, D] = audit.axes.frame
      assert.equal(audit.cursor.position, 0.25)
      const marker = xml.match(/<g class="cf-time-marker"><path d="M([\d.-]+)[, ]+([\d.-]+)/)
      assert.ok(marker, xml.match(/cf-time-marker.{0,80}/)?.[0])
      const left = horizontal ? T : L,
        end = horizontal ? D : R
      assert.ok(
        Math.abs(Number(marker[horizontal ? 2 : 1]) - (left + (end - left) * (invertX ? 0.75 : 0.25))) <
          0.01,
      )
    }
  const audit = {}
  Draw.render(chart({ xMin: 1, xMax: 100, xScale: 'log' }), null, audit, 1, {
    mode: 'both',
    color: M.accent,
    x: 10,
  })
  assert.ok(Math.abs(audit.cursor.position - 0.5) < 1e-8)
  const broken = chart({ axisBreaks: [{ axis: 'x', from: 2, to: 4 }] })
  for (const x of [-1, 3, 11]) {
    const xml = Draw.render(broken, null, {}, 1, { mode: 'both', color: M.accent, x })
    assert.doesNotMatch(xml, /cf-time-marker|NaN|Infinity/)
  }
  assert.match(Draw.render(broken, null, {}, 1, { mode: 'line', color: M.accent, x: 5 }), /cf-time-marker/)
  assert.doesNotMatch(
    Draw.render(broken, null, {}, 1, { mode: 'reveal', color: M.accent, x: 1 }),
    /cf-time-marker/,
  )
  assert.match(Draw.render(broken, null, {}, 1, { mode: 'reveal', color: M.accent, x: 1 }), /cftrace/)
})
test('Copies, removals, packages and slides maintain image and chart references', async () => {
  const p = play()
  const clone = A.edit(p, [{ op: 'artboard', options: { action: 'duplicate', id: 'second' } }]).doc
  assert.notEqual(clone.things[0].id, 'movie')
  assert.equal(clone.storyboard[0].movie.images[0], clone.things[0].id)
  assert.equal(clone.storyboard[0].movie.captions[0], clone.things[1].id)
  assert.equal(clone.storyboard[0].movie.graphs[0], clone.things[2].id)
  assert.equal(B.frame(clone, 0).things[0].src, clip.frames[4])
  assert.deepEqual(edit(p, 'exclude', {}, ['graph']).storyboard[0].movie.graphs, [])
  assert.equal(edit(p, 'exclude', {}, ['movie']).storyboard[0].movie, undefined)
  const kept = E.validate({ ...p, things: p.things.slice(1) })
  assert.equal(kept.storyboard[0].movie, undefined)
  const packaged = await A.ProjectPackage.collect(p, A, E.graphics(), {
    includeSources: true,
    artwork: false,
    previews: false,
  })
  const read = E.validate(A.ProjectPackage.read(packaged.data))
  assert.deepEqual(read, p)
  const slides = await E.press().publish(read, { format: 'pptx', storyboard: true, editableCharts: true })
  assert.equal(slides.report.chartPictures, 1)
  assert.equal(slides.report.charts, 0)
  const pdf = await E.press().publish(read, { format: 'pdf', storyboard: true })
  assert.equal(pdf.report.pages, 1)
})
test('Reject unsafe or inconsistent planes, ambiguous tracks, incompatible stacks and excess rates', async () => {
  for (const patch of [
    { config: { axis: 'q' } },
    { labels: ['<unsafe>'] },
    { indices: [2, 4, 6, 8, 11] },
    { values: [1, 2, 3, 4, Infinity] },
    { frames: clip.frames.with(2, 'https://example.org/1.png') },
    { frames: clip.frames.with(1, clip.frames[1] + '!') },
    { frames: clip.frames.with(2, clip.frames[2].slice(0, -4)) },
    { frames: clip.frames.with(2, clip.frames[2].slice(0, -2) + '=A') },
    { frames: clip.frames.with(2, clip.frames[2].slice(0, -4) + 'AAAA') },
    { size: [64, 31] },
    { unit: 's\nx' },
    { payload: 'a' },
  ])
    assert.throws(() => M.validate({ ...clip, ...patch }))
  for (const movie of [
    { images: [] },
    { ...opts, images: ['absent'] },
    { ...opts, graphs: ['stamp'] },
    { ...opts, images: ['movie', 'movie'] },
    { ...opts, scale: 0 },
    { ...opts, color: 'url(x)' },
    { ...opts, mode: 'blink' },
    { ...opts, endFrame: 6 },
    { ...opts, startFrame: 3, endFrame: 3 },
  ])
    assert.throws(() => play(page(), { movie }))
  assert.throws(() => play(page(), { holdMs: 50 }), /at least/)
  assert.throws(() => play(page(), { fps: 51, holdMs: undefined }), /between/)
  const d = page(),
    second = structuredClone(d.things[0])
  second.id = 'second'
  d.things.push(second)
  const request = { ...opts, images: ['movie', 'second'], fps: 10 }
  const each = second.src.length + clip.frames.reduce((t, f) => t + f.length, 0)
  M.capacity([second], each + 1)
  assert.throws(() => M.capacity(d.things, each * 2), /project file/)
  assert.throws(
    () =>
      M.capacity([{ ...second, imageLab: { ...second.imageLab, sources: [{ bytes: 'a' }] } }], each + 1),
    /project file/,
  )
  const result = await M.prepare(d, request)
  assert.equal(B.seek(result.page, 101).page.things[3].src, clip.frames[1])
  second.imageLab.movie.values[0] = 0
  await assert.rejects(M.prepare(d, request), /match/)
  await assert.rejects(
    M.prepare(result.page, { ...request, sequence: { first: 3, last: 4 } }),
    /another step/,
  )
})

function api(t) {
  const sc = scienceService()
  if (!sc) {
    t.skip('Use the science environment.')
    return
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
test('Prepare, preview, export, reprocess and remove stack playback in saved revisions', async (t) => {
  const context = api(t)
  if (!context) return
  const { run, records } = context
  const image = await run('edit_image', { name: 'My stack', sources: [{ sample: 'motion' }] })
  const request = {
    id: image.id,
    images: [image.object],
    sequence: { axis: 't', first: 1, last: 9, step: 2 },
    fps: 7,
  }
  const review = await run('play_image', { ...request, preview: true })
  assert.equal(review.dryRun, true)
  assert.equal(review.previewFrame, 3)
  assert.match(review.preview, /^data:image\/png/)
  assert.equal(records.size, 1)
  assert.equal(review.clips[0].unit, 's')
  assert.deepEqual(review.clips[0].values, [0.5, 1.5, 2.5, 3.5, 4.5])
  assert.equal(review.clips[0].frames, undefined)
  const saved = await run('play_image', { ...request, dryRun: false })
  const project = records.get(saved.id).doc,
    lab = project.things[0].imageLab
  assert.equal(project.storyboard[0].holdMs, 714)
  assert.deepEqual(project.things[0].src, records.get(image.id).doc.things[0].src)
  const inspect = await run('inspect_figure', { id: saved.id, storyboard: true, step: 1 })
  assert.equal(inspect.storyboard.selected.movie.images[0], image.object)
  assert.doesNotMatch(JSON.stringify(inspect), /data:image|base64,/)
  for (const format of ['mp4', 'apng', 'webp', 'gif']) {
    const video = await run('export_figure', { id: saved.id, format, width: 320 })
    assert.equal(video.frames, 5)
    assert.equal(video.durationMs, format === 'gif' ? 710 : 714)
    assert.ok(video.resource.blob.length > 100)
  }
  const edit = await run('edit_image', {
    id: saved.id,
    object: image.object,
    append: [{ op: 'filters.gaussian', params: { sigma: 1.75 } }],
  })
  const processed = records.get(edit.id).doc.things[0].imageLab.movie
  assert.deepEqual(processed.indices, lab.movie.indices)
  for (const [i, f] of processed.frames.entries()) assert.notEqual(f, lab.movie.frames[i])
  const remove = await run('play_image', {
    id: edit.id,
    images: [image.object],
    remove: true,
    dryRun: false,
  })
  assert.equal(remove.removed, true)
  const after = records.get(remove.id).doc
  assert.equal(after.storyboard[0].movie, undefined)
  assert.equal(after.things[0].imageLab.movie, undefined)
  assert.deepEqual(after.things[0].imageLab.sources, lab.sources)
  assert.equal(records.size, 4)
})
test('Stage an image and a movie as one workflow, or save nothing on a late failure', async (t) => {
  const context = api(t)
  if (!context) return
  const { run, records } = context
  const first = { tool: 'edit_image', as: 'sample', arguments: { sources: [{ sample: 'stack' }] } }
  const next = {
    tool: 'play_image',
    as: 'show',
    arguments: {
      images: [{ $ref: 'sample.object' }],
      sequence: { axis: 'z', first: 0, last: 4, step: 2 },
      reverse: true,
    },
  }
  const result = await run('run_workflow', { steps: [first, next] })
  const doc = records.get(result.id).doc
  const info = B.info(doc).steps[0].movie
  assert.equal(info.axis, 'z')
  assert.equal(info.count, 3)
  assert.equal(info.from, 'Z = 6 µm')
  assert.equal(info.to, 'Z = 0 µm')
  assert.equal(records.size, 1)
  await assert.rejects(
    run('run_workflow', {
      steps: [first, { ...next, arguments: { ...next.arguments, graphs: ['missing'] } }],
    }),
  )
  assert.equal(records.size, 1)
})
