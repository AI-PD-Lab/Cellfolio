// Static dependencies are copied from the application, never from a formula or a document.
import { readFileSync } from 'node:fs'
import { Worker } from 'node:worker_threads'
let url,
  active = 0
function workerURL() {
  if (!url) {
    const read = (name) => readFileSync(new URL('../public/' + name + '.js', import.meta.url), 'utf8')
    const code = [
      "import {parentPort,workerData} from 'node:worker_threads'",
      read('equations'),
      read('equation-lib'),
      "try{const results=workerData.map(job=>EquationArt.validate(EquationCompiler.typeset(EquationArt.job(job))));parentPort.postMessage({results})}catch(e){parentPort.postMessage({error:String(e.message||'Check the equation.').slice(0,320)})}",
    ].join(';\n')
    url = new URL('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))
  }
  return url
}
export async function typesetEquations(jobs, signal) {
  if (signal?.aborted) throw Error('Cancelled typesetting.')
  if (!Array.isArray(jobs) || jobs.length > 36) throw Error('Typeset up to 36 equations in a batch.')
  if (!jobs.length) return []
  if (active >= 3) throw Error('Wait for a typesetting request to finish and try again.')
  const worker = new Worker(workerURL(), {
    workerData: jobs,
    env: {},
    execArgv: [],
    resourceLimits: { maxOldGenerationSizeMb: 176, maxYoungGenerationSizeMb: 20, stackSizeMb: 4 },
  })
  active++
  let timer, cancel
  try {
    const reply = await new Promise((resolve, reject) => {
      cancel = () => reject(Error('Cancelled typesetting.'))
      signal?.addEventListener('abort', cancel, { once: true })
      timer = setTimeout(() => reject(Error('Typesetting took too long. Use fewer terms.')), 8000)
      worker.once('message', resolve)
      worker.once('error', () => reject(Error('The equation could not be typeset. Check its syntax.')))
      worker.once('exit', () => reject(Error('The equation exceeded the available memory.')))
    })
    if (reply.error) throw Error(reply.error)
    return reply.results
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
    await worker.terminate().catch(() => {})
    active--
  }
}
