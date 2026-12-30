// Standalone reader for the desktop and local server. No path, URL,
// application service or executable can be selected by the document.
import { readFileSync } from 'node:fs'
import { Worker } from 'node:worker_threads'

let moduleBytes, moduleSource
const maxBytes = 48 * 1024 ** 2
const maxJobs = 2
let active = 0

export async function readAffinity(file, options = {}) {
  const { signal, preview = false } = options
  if (signal?.aborted) throw Error('Import cancelled.')
  if (!file || typeof file !== 'object' || Object.keys(file).some((k) => !['name', 'bytes'].includes(k)))
    throw Error('Choose a local Affinity document.')
  if (
    typeof file.name !== 'string' ||
    file.name.length > 255 ||
    !/^[^\\/\0]+\.(?:af|afphoto|afdesign|afpub)$/i.test(file.name)
  )
    throw Error('Choose an .af, .afdesign, .afphoto or .afpub document.')
  const { bytes } = file
  if (typeof bytes !== 'string' || !bytes || bytes.length > Math.ceil(maxBytes / 3) * 4 || bytes.length % 4)
    throw Error('Supply an Affinity document up to 48 MB as base64.')
  const source = Buffer.from(bytes, 'base64')
  if (source.length < 48 || source.toString('base64') !== bytes || source.readUInt32BE(0) !== 0x00ff4b41)
    throw Error('The file does not have a valid Affinity header.')
  if (active >= maxJobs) throw Error('Wait for a document to finish processing, then try again.')
  moduleBytes ||= readFileSync(new URL('./reader.wasm', import.meta.url))
  // Use only the bundled, static worker source. This also supports Electron
  // archives whose internal URLs cannot be opened by Node's module loader.
  moduleSource ||= new URL(
    'data:text/javascript;charset=utf-8,' +
      encodeURIComponent(readFileSync(new URL('./worker.mjs', import.meta.url), 'utf8')),
  )
  const worker = new Worker(moduleSource, {
    workerData: { source, moduleBytes, preview: !!preview },
    execArgv: [],
    env: {},
    resourceLimits: { maxOldGenerationSizeMb: 180, maxYoungGenerationSizeMb: 24, stackSizeMb: 6 },
  })
  active++
  let timer, cancel
  try {
    const payload = await new Promise((resolve, reject) => {
      cancel = () => reject(Error('Import cancelled.'))
      signal?.addEventListener('abort', cancel, { once: true })
      timer = setTimeout(
        () => reject(Error('This document took too long to decode. Try the embedded preview.')),
        20000,
      )
      worker.once('message', resolve)
      worker.once('error', () => reject(Error('The bundled Affinity reader could not start.')))
      worker.once('exit', () => reject(Error('The document exceeded the available import memory.')))
    })
    if (!payload)
      throw Error(
        'This document exceeds the import limits or contains damaged data. Try the embedded preview.',
      )
    const result = JSON.parse(new TextDecoder().decode(payload))
    if (result.error) throw Error(result.error)
    return result
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
    await worker.terminate().catch(() => {})
    active--
  }
}
