'use strict'
// Cellfolio desktop. The editor runs on a private app origin and never needs a server port.
const { app, BrowserWindow, Menu, dialog, shell, protocol, session } = require('electron')
const path = require('node:path')
const fs = require('node:fs/promises')
const base = 'cellfolio://studio'
app.setName('Cellfolio')
if (process.platform === 'win32') app.setAppUserModelId('Studio.Cellfolio.Editor')
if (process.platform === 'linux') app.setDesktopName('cellfolio.desktop')
const smoke = process.argv.includes('--smoke-test')
const standaloneCheck =
  smoke && process.env.CELLFOLIO_CONNECTED_TEST !== '1' && process.env.CELLFOLIO_LOCAL_MODEL_TEST !== '1'
const attemptedConnections = new Set()
if (smoke)
  app.setPath(
    'userData',
    require('node:fs').mkdtempSync(path.join(require('node:os').tmpdir(), 'cellfolio-test-')),
  )
const data = path.join(app.getPath('userData'), 'Projects')
const isMac = process.platform === 'darwin'
const mcp = process.argv.includes('--mcp')
let win, pending, science, validateFile
const files = require('./documents.cjs').documents({
  validate: (value) => validateFile(value),
  chooseOpen: async (filters) => {
    if (smoke) return path.join(app.getPath('userData'), 'Round trip.cellfolio')
    const result = await dialog.showOpenDialog(win, {
      title: 'Open in Cellfolio',
      properties: ['openFile'],
      filters,
    })
    return result.canceled ? null : result.filePaths[0]
  },
  chooseSave: async (defaultPath) => {
    if (smoke) return path.join(app.getPath('userData'), 'Round trip.cellfolio')
    const result = await dialog.showSaveDialog(win, {
      title: 'Save Cellfolio Project',
      defaultPath,
      filters: [{ name: 'Cellfolio project', extensions: ['cellfolio'] }],
      properties: isMac
        ? ['createDirectory']
        : process.platform === 'linux'
          ? ['showOverwriteConfirmation']
          : [],
    })
    return result.canceled ? null : result.filePath
  },
  remember: (file) => {
    if (!smoke && (isMac || process.platform === 'win32')) app.addRecentDocument(file)
  },
  show: (file) => {
    if (!smoke) shell.showItemInFolder(file)
  },
})
function wakeFiles() {
  if (!win || !files.hasPending()) return
  openWindow()
  win.webContents
    .executeJavaScript('if(typeof NativeFiles!=="undefined")NativeFiles.wake()')
    .catch(() => {})
}
app.on('before-quit', () => science?.close())
const link = (args) => args.find((v) => /^cellfolio:\/\/studio\/#figure=\d{13}-[a-f0-9-]{36}$/.test(v))
const { exchange: nativeExchange, withExchange } = require('./exchange.cjs')
const desktopTools = () =>
  nativeExchange({
    folder: path.join(app.getPath(smoke ? 'userData' : 'home'), 'Cellfolio Exchange'),
    science,
    ...(smoke ? { lumenHome: app.getPath('userData') } : {}),
    reveal: (folder) => shell.openPath(folder),
  })
// A Windows GUI process can start with closed standard handles. The installed
// console entry point supplies a fresh local channel pair for this invocation.
async function mcpStreams() {
  const name = process.env.CELLFOLIO_MCP_CHANNEL
  if (process.platform !== 'win32' || !name) return { input: process.stdin, output: process.stdout }
  delete process.env.CELLFOLIO_MCP_CHANNEL
  if (!/^[0-9a-f]{32}$/.test(name)) throw Error('Invalid local MCP channel.')
  const { createConnection } = require('node:net')
  const { once } = require('node:events')
  const base = '\\\\.\\pipe\\Cellfolio-MCP-' + name
  const input = createConnection(base + '-in'),
    output = createConnection(base + '-out')
  await Promise.all([once(input, 'connect'), once(output, 'connect')])
  // A Windows read can report EPIPE when the caller closes its request
  // channel. Preserve buffered lines so the final replies still reach it.
  // Never suppress a failed write or a connection error.
  const { PassThrough } = require('node:stream')
  const requests = new PassThrough()
  input.on('error', (e) => {
    if (e.syscall === 'read' && e.code === 'EPIPE') requests.end()
    else requests.destroy(e)
  })
  input.pipe(requests)
  return { input: requests, output, local: true }
}
async function rpc() {
  const { input, output, local: channel } = await mcpStreams()
  const { createInterface } = require('node:readline')
  const { engine } = await import('../scripts/common.mjs')
  const { diskStore } = await import('../scripts/store.mjs')
  const { service } = await import('../server/api.mjs')
  science = (await import('../scripts/science.mjs')).scienceService()
  const local =
    science &&
    withExchange(
      science,
      desktopTools(),
      () => api,
      async (message) => {
        const { response } = await dialog.showMessageBox({
          type: 'question',
          title: 'Cellfolio · Connected assistant',
          message,
          buttons: ['Allow', 'Cancel'],
          defaultId: 1,
          cancelId: 1,
        })
        return response === 0
      },
    )
  if (local) {
    local.stackFiles = require('./stack-files.cjs').stackFiles(async (folder) => {
      const result = await dialog.showOpenDialog(folder ? {
        title: 'Cellfolio · Share one local OME-Zarr image for 10 minutes',
        message: 'Select the .zarr folder. Your connected assistant can inspect its image metadata and load selected pixels for 10 minutes.',
        buttonLabel: 'Share image folder',
        properties: ['openDirectory'],
      } : {
        title: 'Cellfolio · Share one stack with your connected assistant for 10 minutes',
        message: 'The assistant can read ranges from this stack for 10 minutes and place selected pixels in figures.',
        buttonLabel: 'Share stack',
        properties: ['openFile'],
        filters: [{ name: 'TIFF, MRC and zipped OME-Zarr stacks', extensions: engine.author.StackReader.extensions }],
      })
      return result.canceled ? null : result.filePaths[0]
    }, {directory: engine.author.StackReader.directory})
  }
  const api = service(engine, diskStore(data), base, local)
  for await (const line of createInterface({ input, crlfDelay: Infinity })) {
    let response
    try {
      response = await api.rpc(JSON.parse(line))
    } catch {
      response = { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Malformed request' } }
    }
    if (response)
      await new Promise((resolve, reject) =>
        output.write(JSON.stringify(response) + '\n', (e) => (e ? reject(e) : resolve())),
      )
  }
  if (channel) await new Promise((resolve) => output.end(resolve))
  app.quit()
}
const cssPolicy =
  "default-src 'self'; connect-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'"
async function setup() {
  const [{ engine }, { diskStore }, { handle }] = await Promise.all([
    import('../scripts/common.mjs'),
    import('../scripts/store.mjs'),
    import('../server/api.mjs'),
  ])
  science = (await import('../scripts/science.mjs')).scienceService()
  validateFile = value => engine.validate(value)
  const native = desktopTools()
  const store = diskStore(data)
  await fs.mkdir(data, { recursive: true })
  protocol.handle('cellfolio', async (request) => {
    try {
      const url = new URL(request.url)
      if (url.host !== 'studio' || url.username || url.password)
        return new Response('Forbidden', { status: 403 })
      const name = url.pathname === '/' ? '/index.html' : url.pathname
      if (standaloneCheck) {
        const optional = ['/api/exchange', '/api/structure', '/api/live'].includes(name)
        const assistant = name === '/api/assistant' &&
          (url.searchParams.get('connections') === '1' ||
           (request.method === 'POST' && (await request.clone().json()).provider !== 'built-in'))
        if (optional || assistant) {
          attemptedConnections.add(name)
          return new Response('Unavailable in offline test', { status: 503 })
        }
      }
      if (name === '/api/documents') return files.handle(request)
      if (name === '/api/exchange') return native.handle(request)
      if (name === '/api/live') return require('./live.cjs').live(request)
      if (name === '/api/structure') {
        if (request.headers.get('origin') && request.headers.get('origin') !== base)
          return new Response('Forbidden', { status: 403 })
        return require('./structures.cjs').structures(request)
      }
      if (name === '/api/assistant') {
        if (request.headers.get('origin') && request.headers.get('origin') !== base)
          return new Response('Forbidden', { status: 403 })
        return require('./assistant.cjs')(request, engine.author, science)
      }
      if (name === '/api/info' || name === '/api/affinity-document' || name === '/api/science' || name === '/api/assets' || name === '/api/figures' || name.startsWith('/api/figures/')) {
        const origin = request.headers.get('origin')
        if (origin && origin !== base) return new Response('Forbidden', { status: 403 })
        if (!['GET', 'POST'].includes(request.method))
          return new Response('Invalid method', { status: 405 })
        const req = new Request('https://studio.local' + name + url.search, {
          method: request.method,
          headers: { 'content-type': request.headers.get('content-type') || '' },
          body: request.method === 'POST' ? await request.arrayBuffer() : undefined,
        })
        return handle(req, engine, store, base, science)
      }
      const example = engine.author.ExampleShelf.file(name)
      if (
        request.method !== 'GET' ||
        !example && !/^\/(?:[a-zA-Z0-9.-]+\.(?:html|css|js|woff2|ttf|txt|png)|icons\/\d+\.bin)$/.test(name)
      )
        return new Response('Not found', { status: 404 })
      const bytes = await fs.readFile(path.join(__dirname, '..', example || 'public' + name))
      const type =
        {
          js: 'application/javascript',
          css: 'text/css',
          html: 'text/html; charset=utf-8',
          woff2: 'font/woff2',
          ttf: 'font/ttf',
          txt: 'text/plain',
          png: 'image/png',
          cellfolio: 'application/json',
        }[name.split('.').pop()] || 'application/octet-stream'
      return new Response(bytes, {
        headers: {
          'Content-Type': type,
          'Content-Security-Policy': cssPolicy,
          'X-Content-Type-Options': 'nosniff',
        },
      })
    } catch {
      return new Response('Resource unavailable', { status: 404 })
    }
  })
  if (standaloneCheck) {
    session.defaultSession.webRequest.onBeforeRequest(
      { urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] },
      (_, done) => {
        attemptedConnections.add('network')
        done({ cancel: true })
      },
    )
  }
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, answer) => answer(false))
  session.defaultSession.setPermissionCheckHandler(() => false)
  const act = (name) => () => {
    if (win)
      win.webContents
        .executeJavaScript('if(!document.querySelector("dialog[open]"))acts[' + JSON.stringify(name) + ']()', true)
        .catch(() => {})
  }
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(isMac ? [{ role: 'appMenu' }] : []),
      {
        label: 'File',
        submenu: [
          { label: 'Home', accelerator: 'CmdOrCtrl+Shift+H', click: act('home') },
          { label: 'New Figure', accelerator: 'CmdOrCtrl+N', click: act('new') },
          { label: 'Open Project…', accelerator: 'CmdOrCtrl+O', click: act('open') },
          ...(isMac ? [{role:'recentDocuments',submenu:[{role:'clearRecentDocuments'}]}] : []),
          { label: 'Layered Drawings…', click: act('affinity') },
          { type: 'separator' },
          { label: 'Save Project', accelerator: 'CmdOrCtrl+S', click: act('project') },
          { label: 'Save Project As…', accelerator: 'CmdOrCtrl+Alt+S', click: act('projectAs') },
          { label: isMac?'Show Project in Finder':'Show Project in Folder',click:act('showFile') },
          { label: 'Save Copy to Projects…', accelerator: 'CmdOrCtrl+Shift+S', click: act('saveCopy') },
          { label: 'Show Projects Folder', click: () => shell.openPath(data) },
          { type: 'separator' },
          { label: 'Export…', accelerator: 'CmdOrCtrl+E', click: act('export') },
          { label: 'Print…', accelerator: 'CmdOrCtrl+P', click: act('print') },
          { type: 'separator' },
          { label: 'Close Figure', accelerator:'CmdOrCtrl+W', click: act('closeTab') },
          { role: isMac ? 'close' : 'quit', ...(isMac ? {accelerator: 'CmdOrCtrl+Shift+W'} : {}) },
        ],
      },
      {
        label: 'Edit',
        submenu: [
          { label: 'Undo', click: act('undo') },
          { label: 'Redo', click: act('redo') },
          { type: 'separator' },
          { role: 'cut' },
          { role: 'copy' },
          { role: 'paste' },
          { role: 'selectAll' },
        ],
      },
      {
        label: 'View',
        submenu: [
          { label: 'Open Figures…', click: act('openTabs') },
          { label: 'Next Figure', accelerator: 'Ctrl+Tab', click: act('nextTab') },
          { label: 'Previous Figure', accelerator: 'Ctrl+Shift+Tab', click: act('previousTab') },
          { type: 'separator' },
          { label: 'History and Snapshots…', click: act('history') },
          { label: 'Find a Tool…', accelerator: 'CmdOrCtrl+K', click: act('findTool') },
          { label: 'Fit Canvas', accelerator: 'CmdOrCtrl+0', click: act('fit') },
          { label: 'Toggle Grid', click: act('grid') },
          { label: 'Show or Hide Rulers', click: act('rulers') },
          { label: 'Rulers, Grids & Guides…', click: act('gridSettings') },
          { label: 'Snap Settings…', click: act('snapSettings') },
          { label: 'Measure Distance & Area', click: act('measure') },
          { label: 'Publication Proof…', click: act('preflight') },
          { label: 'Print Profiles & Separations…', click: act('printProof') },
          { label: 'View in Grayscale…', click: act('grayscale') },
          { role: 'togglefullscreen' },
        ],
      },
      {
        label: 'Help',
        submenu: [
          { label: 'Cellfolio Guide', click: act('help') },
          { label: 'Shortcuts', click: act('shortcuts') },
          { label: 'Installed Tools', click: act('installed') },
          ...(app.isPackaged
            ? [
                {
                  id: 'updates',
                  label: 'Check for Updates…',
                  async click(item) {
                    if (!item.enabled) return
                    item.enabled = false
                    try {
                      await require('./updates.cjs').check({
                        parent: win,
                        dialog,
                        open: (link) => shell.openExternal(link),
                        installed: app.getVersion(),
                        translated: isMac && app.runningUnderARM64Translation,
                      })
                    } catch {
                      if (!win?.isDestroyed()) dialog.showErrorBox('Cellfolio updates', 'Please try again later.')
                    } finally {
                      item.enabled = true
                    }
                  },
                },
                {
                  id: 'mcp-settings',
                  label: 'Copy MCP Settings…',
                  click: () =>
                    require('./mcp-settings.cjs').prompt({
                      parent: win,
                      dialog,
                      clipboard: require('electron').clipboard,
                      executable: process.execPath,
                      available: (file) => fs.stat(file).then((s) => s.isFile(), () => false),
                    }),
                },
              ]
            : []),
          { label: 'Artwork Credits', click: act('credits') },
          ...(!isMac ? [{ role: 'about' }] : []),
        ],
      },
    ]),
  )
  openWindow()
}
function openWindow() {
  if (win) {
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
    if (pending) win.loadURL(pending)
    pending = null
    return
  }
  win = new BrowserWindow({
    width: 1470,
    height: 950,
    minWidth: 800,
    minHeight: 580,
    title: 'Cellfolio',
    backgroundColor: '#f6f7fb',
    icon: path.join(__dirname, 'app.png'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      // Exercise the hidden test window at the same rate as a visible editor.
      backgroundThrottling: !smoke,
    },
  })
  win.on('closed', () => {
    win = null
    files.clear()
  })
  win.webContents.on('will-prevent-unload', (event) => {
    const choice = dialog.showMessageBoxSync(win, {
      type: 'question',
      title: 'Cellfolio',
      message: 'Close with changes to a project file?',
      detail:
        'Your latest local drafts stay in Cellfolio. Return to the editor to save changes to the original files.',
      buttons: ['Return to editor', 'Close and keep drafts'],
      defaultId: 0,
      cancelId: 0,
    })
    if (choice === 1) event.preventDefault()
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url === 'https://bioicons.com/') shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.on('did-fail-load', (_e, code, reason, _url, main) => {
    if (main && code !== -3) dialog.showErrorBox('Unable to open Cellfolio', reason)
  })
  win
    .loadURL(pending || base + '/')
    .then(async () => {
      if (smoke) {
        await require('./smoke.cjs')(win)
        if (attemptedConnections.size)
          throw Error('Unexpected connections during offline test: ' + [...attemptedConnections].join(', '))
        if (standaloneCheck) console.log('Offline check passed without external requests.')
        app.exit(0)
      }
    })
    .catch(failed)
  pending = null
}
function failed(e) {
  if (mcp || smoke) console.error(e.message)
  else dialog.showErrorBox('Cellfolio could not start', e.message)
  app.exit(1)
}
if (mcp) {
  if (isMac) app.dock.hide()
  app.whenReady().then(rpc).catch(failed)
} else if (!smoke && !app.requestSingleInstanceLock()) {
  app.quit()
} else {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'cellfolio',
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true,
        stream: true,
      },
    },
  ])
  if (!smoke) {
    files.fromArgs(process.argv.slice(1))
    app.on('open-file', (event, file) => {
      event.preventDefault()
      if (files.enqueue(file)) wakeFiles()
    })
  }
  pending = link(process.argv)
  app.on('second-instance', (_e, args) => {
    pending = link(args)
    files.fromArgs(args.slice(1))
    if (win) openWindow()
    wakeFiles()
  })
  app.on('open-url', (event, url) => {
    event.preventDefault()
    pending = link([url])
    if (win && pending) openWindow()
  })
  app
    .whenReady()
    .then(setup)
    .then(() => app.on('activate', () => openWindow()))
    .catch(failed)
  app.on('before-quit', () => require('./structures.cjs').cleanup())
  app.on('window-all-closed', () => app.quit())
}
