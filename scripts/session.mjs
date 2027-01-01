// Keep untrusted drawing files in a bounded worker. Only fixed code that ships
// with Cellfolio enters the module. Never resolve a path from the session.
import { readFileSync } from 'node:fs'
import { Worker } from 'node:worker_threads'
let url,
  running = 0
function workerURL() {
  if (!url) {
    const modules = ['bytes', 'lz4', 'pack', 'view', 'chimera', 'pickle', 'pymol', 'files']
    const code = [
      "import {parentPort,workerData} from 'node:worker_threads'",
      readFileSync(new URL('../public/protein-components.js', import.meta.url), 'utf8'),
      readFileSync(new URL('../public/protein-models.js', import.meta.url), 'utf8'),
      ...modules.map((k) =>
        readFileSync(new URL('../public/session-' + k + '.js', import.meta.url), 'utf8'),
      ),
      'try {const {bytes,name,item,model,view,models}=workerData, source=await SessionFiles.open(bytes,name);parentPort.postMessage({info:source.info,data:source.select(item,model,view,models)})} catch (e){parentPort.postMessage({error:SessionFiles.message(e)})}',
    ].join(';\n')
    url = new URL('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))
  }
  return url
}
export async function readSession(file, { item, model, models, view = true, signal } = {}) {
  const max = 32 * 1024 * 1024
  if (
    typeof file?.name !== 'string' ||
    file.name.length > 512 ||
    !/\.(pse|psw|pze|pzw|cxs)(\.gz)?$/i.test(file.name)
  )
    throw Error('Use a saved PyMOL or ChimeraX session.')
  if (
    typeof file.bytes !== 'string' ||
    file.bytes.length > Math.ceil(max / 3) * 4 ||
    !file.bytes.length ||
    file.bytes.length % 4 ||
    /[^a-zA-Z0-9+/=]/.test(file.bytes)
  )
    throw Error('Supply the session as base64 up to 32 MB.')
  if (
    [item, model].some((v) => v != null && (!Number.isInteger(v) || v < 1 || v > 100000)) ||
    (models != null &&
      (!Array.isArray(models) ||
        !models.length ||
        models.length > 24 ||
        models.some((n) => !Number.isInteger(n)))) ||
    typeof view !== 'boolean'
  )
    throw Error('Choose a listed session item, state and view.')
  const bytes = Buffer.from(file.bytes, 'base64')
  if (bytes.length > max || bytes.toString('base64') !== file.bytes)
    throw Error('Check the file size and base64 encoding.')
  if (signal?.aborted) throw Error('Session import cancelled.')
  if (running >= 2) throw Error('Wait for a session to finish opening, then try again.')
  const worker = new Worker(workerURL(), {
    workerData: {
      name: file.name,
      bytes,
      item: item ?? undefined,
      model: model ?? undefined,
      view,
      models,
    },
    env: {},
    execArgv: [],
    resourceLimits: { maxOldGenerationSizeMb: 224, maxYoungGenerationSizeMb: 24, stackSizeMb: 4 },
  })
  running++
  let cancel, timer
  try {
    const reply = await new Promise((resolve, reject) => {
      cancel = () => reject(Error('Session import cancelled.'))
      signal?.addEventListener('abort', cancel, { once: true })
      timer = setTimeout(
        () => reject(Error('This session took too long to open. Use a smaller file.')),
        15000,
      )
      worker.once('message', resolve)
      worker.once('error', () => reject(Error('This file is too large or could not be opened safely.')))
      worker.once('exit', () => reject(Error('The drawing exceeds the available memory.')))
    })
    if (reply.error) throw Error(reply.error)
    return reply
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
    await worker.terminate().catch(() => {})
    running--
  }
}
