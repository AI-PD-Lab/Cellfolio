// Encode off the main thread. The desktop and MCP transports use the
// identical worker and bundled codec, without an installed video program.
import { readFileSync, existsSync } from 'node:fs'
import { Worker } from 'node:worker_threads'
let source,
  moduleURL,
  active = 0
const check = (v, m) => {
  if (!v) throw Error(m)
}
export async function encodeVideo(input, signal) {
  check(!signal?.aborted, 'Export stopped.')
  const { frames, format, ms, width: w, height: h, videoQuality = 'standard' } = input || {}
  check(format === 'mp4' && ['standard', 'compact', 'high'].includes(videoQuality), 'Choose MP4 quality.')
  check(!input.transparent && !input.repeat, 'MP4 has an opaque background. Looping is set in the player.')
  check(
    Number.isInteger(w) && w >= 32 && w <= 4096 && Number.isInteger(h) && h >= 1 && h <= 4096,
    'Check the video dimensions.',
  )
  check(
    Array.isArray(frames) &&
      frames.length >= 2 &&
      frames.length <= 600 &&
      w * h * frames.length <= 300000000,
    'Reduce the video width, frame rate or transition times.',
  )
  check(
    Array.isArray(ms) &&
      ms.length === frames.length &&
      ms.every((n) => Number.isInteger(n) && n >= 1 && n <= 65000),
    'Use a duration of 1–65,000 ms for each frame.',
  )
  let crop
  if (input.crop != null) {
    const { sw, sh, x, y, background } = input.crop
    check(
      [sw, sh, x, y].every(Number.isInteger) &&
        sw >= 32 &&
        sh >= 1 &&
        sw <= 8192 &&
        sh <= 8192 &&
        sw * sh <= 24000000 &&
        sw * sh * frames.length <= 600000000 &&
        x >= Math.min(0, w - sw) &&
        x <= Math.max(0, w - sw) &&
        y >= Math.min(0, h - sh) &&
        y <= Math.max(0, h - sh) &&
        typeof background === 'string' &&
        /^#[0-9a-f]{6}$/i.test(background),
      'Check the video crop dimensions and background.',
    )
    crop = { sw, sh, x, y, background }
  }
  let size = 0
  for (const s of frames) {
    check(
      typeof s === 'string' && s.length >= 24 && s.length % 4 === 0 && s.length <= 32 * 1024 ** 2,
      'Supply a rendered PNG frame.',
    )
    size += s.length
    check(size <= 88 * 1024 ** 2, 'Reduce video width or frame rate.')
  }
  check(active < 1, 'Wait for the current video export to finish.')
  if (!source) {
    const bundled = new URL('./encoder/index.mjs', import.meta.url)
    const path = existsSync(bundled)
      ? bundled
      : new URL('../node_modules/h264-mp4-encoder/dist/index.mjs', import.meta.url)
    // Only application sources are loaded from these fixed locations.
    const data = (file) => new URL('data:text/javascript;base64,' + readFileSync(file).toString('base64'))
    moduleURL = data(path).href
    source = data(new URL('./video-worker.mjs', import.meta.url))
  }
  const worker = new Worker(source, {
    workerData: { frames, ms, w, h, videoQuality, moduleURL, crop },
    execArgv: [],
    env: {},
    resourceLimits: { maxOldGenerationSizeMb: 372, maxYoungGenerationSizeMb: 24, stackSizeMb: 5 },
  })
  active++
  let timer, cancel
  try {
    const reply = await new Promise((ok, fail) => {
      cancel = () => fail(Error('Export stopped.'))
      signal?.addEventListener('abort', cancel, { once: true })
      timer = setTimeout(
        () => fail(Error('Video export took too long. Use fewer frames or a smaller width.')),
        120000,
      )
      worker.once('message', ok)
      worker.once('error', () => fail(Error('The bundled video encoder could not start.')))
      worker.once('exit', () => fail(Error('Could not finish the video. Reduce its size or frame rate.')))
    })
    if (reply.error) throw Error(reply.error)
    const { bytes, width, height } = reply
    const notes = ['MP4 uses H.264 video without audio. Set looping in your player.']
    if (width !== w || height !== h)
      notes.push('One edge pixel was repeated to keep the video dimensions even.')
    return {
      file: { type: 'video/mp4', ext: 'mp4', bytes: Buffer.from(bytes).toString('base64') },
      frames: frames.length,
      width,
      height,
      videoQuality,
      durationMs: ms.reduce((a, b) => a + b, 0),
      repeat: false,
      notes,
    }
  } finally {
    signal?.removeEventListener('abort', cancel)
    clearTimeout(timer)
    await worker.terminate().catch(() => {})
    active--
  }
}
