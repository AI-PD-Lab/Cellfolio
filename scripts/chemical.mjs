// Static code only. Neither paths nor network requests come from the drawing.
import { readFileSync } from 'node:fs'
import { Worker } from 'node:worker_threads'

let moduleSource,
  active = 0
function workerURL() {
  if (!moduleSource) {
    const read = (name) => readFileSync(new URL('../public/' + name + '.js', import.meta.url), 'utf8')
    const library = 'data:text/javascript;base64,' + Buffer.from(read('openchemlib')).toString('base64')
    const code = [
      "import {parentPort,workerData} from 'node:worker_threads'",
      "import {Molecule} from '" + library + "'",
      read('chemistry'),
      read('chem-engine'),
      "try {parentPort.postMessage({result:chemicalAnalysis(Chemistry,Molecule,workerData)})} catch(e) {parentPort.postMessage({error:String(e.message||'Check the structure.').slice(0,320)})}",
    ].join(';\n')
    moduleSource = new URL('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))
  }
  return moduleSource
}
export async function analyzeChemical(job, signal) {
  if (signal?.aborted) throw Error('Cancelled the structure import.')
  if (active >= 3) throw Error('Wait for a structure to finish processing, then try again.')
  const worker = new Worker(workerURL(), {
    workerData: job,
    env: {},
    execArgv: [],
    resourceLimits: { maxOldGenerationSizeMb: 96, maxYoungGenerationSizeMb: 16, stackSizeMb: 6 },
  })
  active++
  let cancel, timer
  try {
    const reply = await new Promise((resolve, reject) => {
      cancel = () => reject(Error('Cancelled the structure import.'))
      signal?.addEventListener('abort', cancel, { once: true })
      timer = setTimeout(
        () => reject(Error('The drawing took too long to analyze. Try a smaller structure.')),
        10000,
      )
      worker.once('message', resolve)
      worker.once('error', () =>
        reject(Error('The embedded chemical editor could not read this structure.')),
      )
      worker.once('exit', () => reject(Error('The drawing exceeds the available memory.')))
    })
    if (reply.error) throw Error(reply.error)
    return reply.result
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
    await worker.terminate().catch(() => {})
    active--
  }
}
