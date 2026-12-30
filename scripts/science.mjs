// A single private worker per desktop process or local MCP transport.
// No TCP port, shell, interpreter commands or file paths in the protocol.
import { laboratoryTools, scienceCall } from './laboratory.mjs'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const actions = new Set([
  'ping',
  'catalog',
  'sample',
  'analyze',
  'import',
  'workbook',
  'read_regions',
  'layer_document',
  'slide_document',
  'pdf_document',
  'print_proof',
  'image_catalog',
  'color_lut',
  'image_palette',
  'image_macro',
  'image',
])
export const scienceLimit = 100 * 1024 * 1024

function launchSpec() {
  const win = process.platform === 'win32'
  const executable = win ? 'CellfolioScience.exe' : 'CellfolioScience'
  const packaged = Boolean(process.resourcesPath && root.includes('app.asar'))
  const bundle = path.join(process.resourcesPath || root, 'science', executable)
  if (packaged) return existsSync(bundle) ? [bundle] : null
  if (process.env.CELLFOLIO_SCIENCE && path.isAbsolute(process.env.CELLFOLIO_SCIENCE))
    return existsSync(process.env.CELLFOLIO_SCIENCE) ? [process.env.CELLFOLIO_SCIENCE] : null
  const python =
    process.env.CELLFOLIO_PYTHON ||
    path.join(root, 'science', '.venv', win ? 'Scripts/python.exe' : 'bin/python')
  if (path.isAbsolute(python) && existsSync(python))
    return [python, '-I', '-B', '-u', path.join(root, 'science', 'worker.py')]
  return null
}

export function scienceService() {
  const spec = launchSpec()
  if (!spec) return null
  let child = null,
    active = null,
    idle = null,
    pending = [],
    workingDir = null,
    queuedBytes = 0
  function stop() {
    clearTimeout(idle)
    const processToStop = child
    child = null
    if (processToStop) processToStop.kill('SIGKILL')
    if (workingDir) {
      try {
        rmSync(workingDir, { recursive: true, force: true })
      } catch {}
      workingDir = null
    }
  }
  function finish(ok, value, broken = false) {
    if (broken) stop()
    const task = active
    if (!task) return
    clearTimeout(task.timeout)
    active = null
    task.signal?.removeEventListener('abort', task.cancel)
    if (ok) task.resolve(value)
    else task.reject(value instanceof Error ? value : new Error(String(value)))
    if (!pending.length && child) idle = setTimeout(stop, 4 * 60 * 1000).unref()
    queueMicrotask(next)
  }
  function start() {
    const [executable, ...args] = spec
    workingDir = mkdtempSync(path.join(tmpdir(), 'cellfolio-worker-'))
    const env = {
      HOME: workingDir,
      TMPDIR: workingDir,
      TEMP: workingDir,
      TMP: workingDir,
      USERPROFILE: workingDir,
      LANG: 'en_US.UTF-8',
      PATH: process.platform === 'win32' ? process.env.SystemRoot + '\\System32' : '/usr/bin:/bin',
      VECLIB_MAXIMUM_THREADS: '1',
      OMP_NUM_THREADS: '1',
      OPENBLAS_NUM_THREADS: '1',
      MKL_NUM_THREADS: '1',
      MPLBACKEND: 'Agg',
    }
    for (const k of ['SystemRoot', 'WINDIR', 'SYSTEMROOT']) if (process.env[k]) env[k] = process.env[k]
    if (args.length && process.env.CELLFOLIO_LUMEN) env.CELLFOLIO_LUMEN = process.env.CELLFOLIO_LUMEN
    if (process.env.CELLFOLIO_FIJI_HOME && path.isAbsolute(process.env.CELLFOLIO_FIJI_HOME))
      env.CELLFOLIO_FIJI_HOME = process.env.CELLFOLIO_FIJI_HOME
    const debug = args.length && process.env.CELLFOLIO_SCIENCE_DEBUG === '1'
    if (debug) env.CELLFOLIO_SCIENCE_DEBUG = '1'
    const proc = spawn(executable, args, {
      env,
      stdio: ['pipe', 'pipe', debug ? 'inherit' : 'ignore'],
      cwd: workingDir,
      windowsHide: true,
    })
    child = proc
    let size = 0,
      chunks = []
    const fail = () => {
      if (child === proc)
        finish(false, 'Science worker stopped. Check the installation or try a smaller input.', true)
    }
    proc.on('error', fail)
    proc.stdin.on('error', fail)
    proc.stdout.on('error', fail)
    proc.on('close', fail)
    proc.stdout.on('data', (chunk) => {
      if (child !== proc || !active) return
      size += chunk.length
      if (size > scienceLimit + 1) return finish(false, 'Result exceeds 100 MiB.', true)
      chunks.push(chunk)
      if (chunk.at(-1) !== 10) return
      try {
        const answer = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        chunks = []
        size = 0
        if (typeof answer.ok !== 'boolean') throw Error()
        finish(answer.ok, answer.ok ? answer.data : answer.error)
      } catch {
        finish(false, 'Could not read the science response.', true)
      }
    })
  }
  function next() {
    if (active || !pending.length) return
    clearTimeout(idle)
    active = pending.shift()
    queuedBytes -= active.payload.length
    if (active.signal?.aborted) return finish(false, 'Cancelled')
    try {
      if (!child) start()
      const current = active
      current.timeout = setTimeout(() => {
        if (active === current)
          finish(false, 'Calculation exceeded two minutes. Choose a smaller region or data range.', true)
      }, 120000)
      current.cancel = () => {
        if (active === current) finish(false, 'Cancelled', true)
      }
      current.signal?.addEventListener('abort', current.cancel, { once: true })
      child.stdin.write(current.payload)
      current.payload = null
    } catch {
      finish(false, 'Unable to start the local science runtime.', true)
    }
  }
  function close() {
    const error = new Error('Cellfolio is closing.')
    pending.splice(0).forEach((task) => task.reject(error))
    queuedBytes = 0
    if (active) finish(false, error, true)
    else stop()
  }
  const onExit = () => {
    stop()
  }
  process.once('exit', onExit)
  return {
    tools: laboratoryTools,
    execute(name, args) {
      return scienceCall(this, name, args)
    },
    run(action, input = {}, signal) {
      return new Promise((resolve, reject) => {
        if (!actions.has(action)) throw Error('Choose a supported science action.')
        const payload = Buffer.from(JSON.stringify({ action, input }) + '\n')
        if (payload.length > scienceLimit) throw Error('This calculation exceeds the 100 MiB limit.')
        if (pending.length >= 12 || queuedBytes + payload.length > 2 * scienceLimit)
          throw Error('Wait for pending calculations to finish.')
        pending.push({ payload, resolve, reject, signal })
        queuedBytes += payload.length
        next()
      })
    },
    close() {
      process.removeListener('exit', onExit)
      close()
    },
  }
}
