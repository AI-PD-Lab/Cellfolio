// Fixed, local imports only. Neither paths nor MCP tool names come from a figure.
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { spawn } = require('node:child_process')
const { createInterface } = require('node:readline')
const max = 24 * 1024 * 1024
async function executable(app) {
  const py = app === 'pymol',
    bin = (py ? 'pymol' : 'chemdraw') + '-mcp' + (process.platform === 'win32' ? '.exe' : '')
  const home = os.homedir()
  const override = process.env[py ? 'CELLFOLIO_PYMOL_MCP' : 'CELLFOLIO_CHEMDRAW_MCP']
  const dirs = [
    ...(process.env.PATH || '').split(path.delimiter),
    path.join(home, '.local', 'bin'),
    '/opt/homebrew/bin',
    '/usr/local/bin',
    path.join(
      home,
      'Coding',
      py ? 'mol-mcp' : 'chemdraw-mcp',
      '.venv',
      process.platform === 'win32' ? 'Scripts' : 'bin',
    ),
  ]
  for (const candidate of override
    ? [override]
    : dirs.filter((d) => path.isAbsolute(d)).map((d) => path.join(d, bin))) {
    if (!path.isAbsolute(candidate)) continue
    try {
      await fs.access(candidate, fs.constants.X_OK)
      if ((await fs.stat(candidate)).isFile()) return candidate
    } catch {}
  }
  throw Error(
    'Cannot find ' +
      bin +
      '. Install the local connector or set ' +
      (py ? 'CELLFOLIO_PYMOL_MCP' : 'CELLFOLIO_CHEMDRAW_MCP') +
      ' to its full path.',
  )
}
async function withClient(app, fn) {
  const exe = await executable(app)
  const child = spawn(exe, [], { cwd: os.homedir(), stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true })
  const lines = createInterface({ input: child.stdout })
  let next = 0,
    pending,
    ended = false
  const stop = () => {
    ended = true
    pending?.reject(Error('Local connector stopped. Check its installation.'))
  }
  child.on('error', stop)
  child.on('close', stop)
  child.stdin.on('error', stop)
  lines.on('line', (line) => {
    let msg
    try {
      msg = JSON.parse(line)
    } catch {
      return
    }
    if (!pending || pending.id !== msg.id) return
    if (msg.error) pending.reject(Error(msg.error.message || 'Connector error'))
    else pending.resolve(msg.result)
  })
  async function rpc(method, params) {
    if (ended) throw Error('Local connector unavailable.')
    let timer
    try {
      return await new Promise((resolve, reject) => {
        pending = { id: ++next, resolve, reject }
        timer = setTimeout(
          () => reject(Error('The app did not respond. Check for an open dialog or a permission request.')),
          60000,
        )
        child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: next, method, params }) + '\n')
      })
    } finally {
      clearTimeout(timer)
      pending = null
    }
  }
  async function call(name, args = {}) {
    const r = await rpc('tools/call', { name, arguments: args })
    let value = r?.structuredContent?.result ?? r?.content?.find((c) => c.type === 'text')?.text
    if (typeof value === 'string')
      try {
        value = JSON.parse(value)
      } catch {}
    if (!value || r.isError || value.error || value.ok === false)
      throw Error(
        String(
          value?.error ||
            value?.message ||
            (typeof value === 'string' ? value : 'Could not import from the app.'),
        ).slice(0, 320),
      )
    return value
  }
  try {
    await rpc('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'Cellfolio', version: require('../package.json').version },
    })
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n')
    return await fn(call)
  } finally {
    child.stdin.end()
    lines.close()
    const timer = setTimeout(() => {
      if (child.exitCode === null && !child.killed) child.kill()
    }, 1200)
    timer.unref()
  }
}
const safeName = (n) => typeof n === 'string' && /^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,149}$/.test(n)
async function importLive({ app, action, pid, object, document }) {
  if (
    !['pymol', 'chemdraw'].includes(app) ||
    !['list', 'render', 'trace', 'selection', 'launch'].includes(action)
  )
    throw Error('Unknown import.')
  const py = app === 'pymol'
  return withClient(app, async (call) => {
    if (action === 'launch' && !py) {
      await call('launch')
      return { launched: true }
    }
    const status = await call('status')
    let name, win, scene, objects, documents
    if (py) {
      const windows = (status.windows || [])
        .filter((w) => w.responsive !== false)
        .map((w) => ({ pid: w.pid, name: w.name || 'PyMOL ' + w.pid, gui: w.gui }))
      if (!windows.length)
        throw Error(
          'Open PyMOL with the mol-mcp bridge enabled, then click Refresh. You can also use Import protein for a PDB file.',
        )
      win = windows.find((w) => w.pid === (pid ?? status.connected_pid)) || (!pid && windows[0])
      if (!win) throw Error('That PyMOL session is closed. Refresh the list.')
      await call('connect', { pid: win.pid })
      scene = await call('scene', { detail: 'summary' })
      objects = [
        ...(scene.selections || []).map((o) => ({ name: o.name || o, selection: true })),
        ...(scene.objects || []).filter((o) => o.atoms).map((o) => ({ name: o.name, atoms: o.atoms })),
      ].filter((o) => safeName(o.name))
      if (action === 'list') return { windows, pid: win.pid, objects, viewport: scene.viewport }
      if (!['render', 'trace'].includes(action)) throw Error('Invalid PyMOL import.')
      if (action === 'trace' && (!safeName(object) || !objects.some((o) => o.name === object)))
        throw Error('Select an object or named selection from the current session.')
      name = action === 'trace' ? object : 'PyMOL view'
    } else {
      if (!status.running) {
        if (action === 'list') return { running: false, documents: [] }
        throw Error('Open ChemDraw first.')
      }
      const r = await call('documents')
      documents = (r.documents || r).map((o) => ({ name: o.name, id: String(o.window_id ?? o.name) }))
      if (action === 'list') return { running: true, documents }
      const chosen = documents.find((d) => d.id === document)
      if (!chosen || !['render', 'selection'].includes(action))
        throw Error('Choose an open ChemDraw document.')
      name = chosen.name
    }
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'CellfolioImport-'))
    const trace = action === 'trace'
    const file = path.join(folder, trace ? 'model.pdb' : 'drawing.png')
    try {
      if (trace) await call('save_file', { path: file, selection: '%' + object, state: -1, format: 'pdb' })
      else if (py) {
        const [w, h] = scene.viewport || [4, 3],
          factor = 1600 / Math.max(w, h)
        await call('render', {
          width: Math.max(64, Math.round(w * factor)),
          height: Math.max(64, Math.round(h * factor)),
          ray: true,
          transparent: true,
          return_image: false,
          path: file,
        })
      } else if (action === 'selection') {
        const { result } = await call('selection', { document, as_format: 'cdxml' })
        if (typeof result !== 'string' || !result.includes('<CDXML') || result.includes('chars omitted]'))
          throw Error('Select a complete structure in ChemDraw, or import the entire drawing.')
        const converted = await call('convert', {
          data: result,
          from_format: 'cdxml',
          to: 'png',
          path: file,
          use_chemdraw: true,
        })
        if (converted.converted_by !== 'ChemDraw')
          throw Error('Could not render the selection in ChemDraw. Try the entire document.')
      } else await call('render', { document, format: 'png', path: file, return_image: false })
      const st = await fs.lstat(file)
      if (!st.isFile() || !st.size || st.size > max) throw Error('Use a smaller selection (up to 24 MB).')
      const data = await fs.readFile(file)
      if (trace) return { name, pdb: data.toString('utf8') }
      if (data.toString('hex', 0, 8) !== '89504e470d0a1a0a') throw Error('The app did not return a PNG.')
      return { name, src: 'data:image/png;base64,' + data.toString('base64') }
    } finally {
      await fs.rm(folder, { recursive: true, force: true })
    }
  })
}
let busy = false
async function live(request) {
  // Electron can omit Origin for a same-scheme fetch. A custom header forces
  // cross-origin requests through preflight, which this handler rejects.
  const origin = request.headers.get('origin')
  if (
    request.method !== 'POST' ||
    (origin && origin !== 'cellfolio://studio') ||
    request.headers.get('x-cellfolio-import') !== '1' ||
    request.headers.get('content-type') !== 'application/json'
  )
    return Response.json({ error: 'Desktop only.' }, { status: 403 })
  if (busy) return Response.json({ error: 'An import is running. Please retry in a moment.' })
  busy = true
  try {
    return Response.json(await importLive(await request.json()))
  } catch (e) {
    return Response.json({ error: e.message.slice(0, 350) })
  } finally {
    busy = false
  }
}
module.exports = { live, importLive }
