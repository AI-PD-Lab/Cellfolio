import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { unzipSync, strFromU8 } from 'fflate'
import { engine as E, root } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
import { scienceService } from '../scripts/science.mjs'
const A = E.author,
  S = A.Storyboard
const project = A.ProjectPackage.read(
  new Uint8Array(readFileSync(join(root, 'docs/lessons/learning-curves.cfpack'))),
)
const example = A.edit(project, [
  { op: 'storyboard', options: { action: 'build', transition: 'slide', holdMs: 1150, transitionMs: 300 } },
]).doc
const api = (science) => {
  const store = new Map()
  return service(
    E,
    { write: (r) => store.set(r.id, structuredClone(r)), read: (key) => structuredClone(store.get(key)) },
    'cellfolio://studio',
    science,
  )
}

test('Step collection exports include only the visible elements and preserve editable charts', async () => {
  const p = E.press()
  assert.equal(p.areas(example, {}).length, 1)
  const pdf = await p.publish(example, { format: 'pdf', storyboard: true })
  assert.equal(pdf.report.pages, 6)
  assert.equal(pdf.report.rasterLayers, 0)
  const slides = await p.publish(example, { format: 'pptx', storyboard: true, editableCharts: true })
  assert.equal(slides.report.charts, 3)
  const deck = unzipSync(slides.data)
  for (let i = 1; i <= 6; i++) {
    const xml = strFromU8(deck['ppt/slides/slide' + i + '.xml'])
    assert.equal(xml.includes('Classification accuracy'), i >= 5)
    assert.equal(xml.includes('Classification loss'), i >= 6)
  }
  const zip = unzipSync((await p.publish(example, { format: 'zip', storyboard: true, assets: 'svg' })).data)
  const images = Object.keys(zip)
    .filter((k) => k.endsWith('.svg'))
    .sort()
  assert.equal(images.length, 6)
  assert.doesNotMatch(strFromU8(zip[images[0]]), /Classification accuracy/)
  assert.match(strFromU8(zip[images[5]]), /Classification loss/)
  assert.deepEqual(E.validate(example), example)
  for (const opts of [
    { embedProject: true },
    { interactive: true },
    { boards: ['board-1'] },
    { slices: 'only' },
    { bleed: true },
  ])
    await assert.rejects(p.publish(example, { format: 'pdf', storyboard: true, ...opts }), /steps|artboard/)
})

test('Inspect a step and export a single frame in the connected editor without a science service', async () => {
  const { execute } = api()
  const { id } = await execute('import_figure', { project: example })
  const status = await execute('inspect_figure', { id, storyboard: true, step: 5 })
  assert.equal(status.storyboard.selected.name, 'Classification accuracy')
  assert.equal(status.storyboard.steps.length, 6)
  assert.equal(status.storyboard.durationMs, 8400)
  const first = await execute('export_figure', { id, format: 'svg', step: 1 })
  const at = await execute('export_figure', { id, format: 'svg', timeMs: 1300 })
  assert.doesNotMatch(first.resource.text, /Convolution/)
  assert.match(at.resource.text, /Convolution/)
  assert.match(at.resource.text, /opacity="0.5"/)
  const png = await execute('export_figure', { id, format: 'png', step: 4, width: 768 })
  assert.equal(png.width, 768)
  const printable = await execute('export_figure', { id, storyboard: true, format: 'pdf' })
  assert.equal(printable.pages, 6)
  for (const opts of [
    { step: 0 },
    { step: 7 },
    { timeMs: 8401 },
    { step: 1, timeMs: 0 },
    { step: 1, format: 'pdf' },
    { storyboard: true },
    { step: 1, selection: [example.things[0].id] },
  ])
    await assert.rejects(execute('export_figure', { id, format: 'svg', ...opts }))
})

test('Bounded animation tasks stay local, preserve the source and reject conflicting output settings', async (t) => {
  const sc = scienceService()
  if (!sc) return t.skip('Requires the science worker')
  t.after(() => sc.close())
  const { execute, read } = api(sc)
  const { id } = await execute('import_figure', { project: example })
  const before = JSON.stringify((await read(id)).doc)
  for (const [format, mime, signature] of [
    ['apng', 'image/apng', 'PNG'],
    ['gif', 'image/gif', 'GIF'],
    ['webp', 'image/webp', 'WEBP'],
    ['mp4', 'video/mp4', 'ftyp'],
  ]) {
    const r = await execute('export_figure', { id, format, width: 320, fps: 10, repeat: false })
    assert.equal(r.mimeType, mime)
    assert.ok(Buffer.from(r.resource.blob, 'base64').subarray(0, 20).includes(signature))
    assert.equal(r.durationMs, 8400)
    assert.equal(r.frames, 16)
    assert.equal(r.repeat, false)
  }
  assert.equal(JSON.stringify((await read(id)).doc), before)
  for (const opts of [
    { width: 4096, fps: 30 },
    { fps: 31 },
    { transparent: true },
    { fps: 10, format: 'png' },
    { format: 'mp4', repeat: true },
    { format: 'mp4', transparent: true },
    { format: 'mp4', videoQuality: 'other' },
    { videoQuality: 'compact' },
    { step: 1 },
    { storyboard: true },
  ])
    await assert.rejects(execute('export_figure', { id, format: 'gif', ...opts }))
  assert.throws(() => S.limits({ ...example, storyboard: example.storyboard.slice(0, 1) }), /two steps/)
  assert.throws(
    () =>
      S.limits(
        { ...example, storyboard: example.storyboard.map((s) => ({ ...s, transitionMs: 5000 })) },
        { fps: 30 },
      ),
    /300 frames/,
  )
})

test('Framing a video preserves all layers, crops after drawing and keeps time in every aspect', async (t) => {
  const sc = scienceService()
  if (!sc) return t.skip('Requires the science worker')
  t.after(() => sc.close())
  const { execute, read } = api(sc)
  const project = JSON.parse(readFileSync(join(root, 'examples/cell-detail.cellfolio')))
  const { id } = await execute('import_figure', { project })
  const original = JSON.stringify((await read(id)).doc)
  const start = { id, format: 'mp4', videoQuality: 'compact', fps: 4 }
  for (const [videoFrame, width, videoFit, videoPosition, height] of [
    ['wide', 320, 'fit', 50, 180],
    ['portrait', 360, 'crop', 12, 640],
    ['classic', 320, 'fit', 100, 240],
    ['square', 200, 'crop', 0, 200],
  ]) {
    const args = { ...start, videoFrame, width, videoFit, videoPosition }
    const limits = S.limits(project, args)
    assert.equal(limits.height, height)
    const { sw, sh, x, y } = limits.viewport.crop
    assert.ok(videoFit === 'fit' ? sw <= width && sh <= height : sw >= width && sh >= height)
    assert.equal(x, Math.round((width - sw) * (videoPosition / 100)))
    assert.equal(y, Math.round((height - sh) * (videoPosition / 100)))
    const video = await execute('export_figure', args)
    assert.equal(video.width, width)
    assert.equal(video.height, height)
    assert.equal(video.videoFrame, videoFrame)
    assert.equal(video.videoPosition, videoPosition)
    assert.equal(video.durationMs, 10690)
    assert.equal(video.frames, 18)
    assert.equal(video.videoFit, videoFit)
  }
  for (const bad of [
    { format: 'png', videoFrame: 'wide' },
    { videoPosition: 101 },
    { videoFrame: 'square', videoFit: 'tile' },
    { videoFit: 'crop' },
    { videoFrame: 'portrait', width: 4096 },
    { videoFrame: 'none' },
    { videoFrame: 'portrait', videoFit: 'crop', width: 1960, fps: 30 },
  ]) {
    await assert.rejects(execute('export_figure', { ...start, ...bad }))
  }
  assert.equal(JSON.stringify((await read(id)).doc), original)
})
test('Video sizes have a suggested width that respects the canvas and the encoded pixel budget', () => {
  for (const videoFrame of ['wide', 'classic', 'portrait', 'square'])
    for (const videoFit of ['fit', 'crop'])
      for (const fps of [1, 12, 24, 30]) {
        const { width, height, list, viewport } = S.limits(example, {
          format: 'mp4',
          videoFrame,
          videoFit,
          fps,
        })
        assert.ok(width * height * list.length <= 300000000)
        assert.ok(viewport.crop.sw * viewport.crop.sh * list.length <= 600000000)
        assert.equal(width % 2, 0)
        assert.equal(height % 2, 0)
      }
})
