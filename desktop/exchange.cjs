'use strict'
// Local document exchange. No caller supplies a path, URL, command or application name.
// Only Cellfolio's generated documents can be sent, and only this session's copies
// or explicitly selected images in the running Lumen desktop can be read back.
const fs = require('node:fs/promises')
const { constants } = require('node:fs')
const { homedir } = require('node:os')
const path = require('node:path')
const { randomUUID, createHash } = require('node:crypto')
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const http = require('node:http')
const MB = 1024 ** 2
const apps = {
  lumen: ['Lumen', 'Lumen.app'],
  fiji: ['Fiji', 'Fiji/Fiji.app', 'Fiji.app', 'ImageJ.app'],
  photo: ['Affinity Photo', 'Affinity Photo 2.app', 'Affinity Photo.app', 'Affinity.app'],
  prism: [
    'GraphPad Prism',
    'Prism 11.app',
    'Prism 10.app',
    'Prism 9.app',
    'GraphPad Prism.app',
    'Prism.app',
  ],
}
const suffix = { png: 'png', imagej: 'tif', tiff: 'ome.tif', pzfx: 'pzfx' }
const valid = (condition, message) => {
  if (!condition) throw Error(message)
}
const sha = (buf) => createHash('sha256').update(buf).digest('hex')
const publicImage = (v) => {
  const shape = Object.fromEntries([...'xyczt'].map((k) => [k, v?.shape?.[k]]))
  if (
    !v ||
    typeof v.id !== 'string' ||
    !/^[a-zA-Z0-9_-]{1,80}$/.test(v.id) ||
    typeof v.name !== 'string' ||
    !v.name ||
    /[\\/\x00-\x1f]/.test(v.name) ||
    !Object.values(shape).every((n) => Number.isSafeInteger(n) && n > 0)
  )
    return null
  return {
    image: v.id,
    name: v.name.slice(0, 160),
    shape,
    dtype: String(v.dtype).slice(0, 20),
    bytes: Number(v.full_bytes ?? v.nbytes) || 0,
  }
}
async function findApp(key) {
  if (process.platform !== 'darwin') return
  for (const root of ['/Applications', path.join(homedir(), 'Applications')]) {
    for (const name of apps[key].slice(1)) {
      const file = path.join(root, name)
      if ((await fs.stat(file).catch(() => null))?.isDirectory()) return file
    }
  }
}
async function openFile(app, file) {
  await promisify(execFile)('/usr/bin/open', ['-a', app, file], { timeout: 15000 })
}
async function readFile(file, limit) {
  const handle = await fs.open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const s = await handle.stat()
    valid(
      s.isFile() && s.nlink === 1 && s.size > 0 && s.size <= limit,
      'Choose a regular file within the transfer size limit.',
    )
    const bytes = Buffer.alloc(s.size)
    let pos = 0
    while (pos < s.size) {
      const { bytesRead } = await handle.read(bytes, pos, s.size - pos, pos)
      valid(bytesRead > 0, 'Wait for the other app to finish saving.')
      pos += bytesRead
    }
    const now = await handle.stat()
    valid(
      now.size === s.size && now.mtimeMs === s.mtimeMs,
      'The file changed during import. Try again after saving.',
    )
    return bytes
  } finally {
    await handle.close()
  }
}
async function localFolder(folder) {
  const st = await fs.lstat(folder)
  valid(st.isDirectory() && !st.isSymbolicLink(), 'Use the original Cellfolio Exchange folder.')
  return st
}
function toLumen(port, route, { upload, timeout = 30000, bytes = false } = {}) {
  // A direct loopback request. Never follow redirects, forward credentials, or
  // use a configured remote Lumen server or HTTP proxy.
  return new Promise((resolve, reject) => {
    const limit = (bytes ? 64 : 6) * MB
    const boundary = 'Cellfolio' + randomUUID()
    const body = upload
      ? Buffer.concat([
          Buffer.from(
            '--' +
              boundary +
              '\r\nContent-Disposition: form-data; name="file"; filename="' +
              upload.name +
              '"\r\nContent-Type: ' +
              upload.type +
              '\r\n\r\n',
          ),
          upload.data,
          Buffer.from('\r\n--' + boundary + '--\r\n'),
        ])
      : null
    const client = http.request(
      {
        hostname: '127.0.0.1',
        port,
        agent: false,
        path: route,
        method: upload ? 'POST' : 'GET',
        headers: body
          ? { 'Content-Type': 'multipart/form-data; boundary=' + boundary, 'Content-Length': body.length }
          : {},
        signal: AbortSignal.timeout(timeout),
      },
      (res) => {
        const chunks = []
        let size = 0
        res.on('error', reject)
        if (res.statusCode !== 200 || Number(res.headers['content-length']) > limit) {
          reject(
            Error(
              res.statusCode === 200
                ? 'Choose a smaller Lumen image.'
                : 'Lumen could not complete this transfer.',
            ),
          )
          res.destroy()
          return
        }
        res.on('data', (chunk) => {
          size += chunk.length
          if (size > limit) res.destroy(Error('Choose a smaller Lumen image.'))
          else chunks.push(chunk)
        })
        res.on('end', () => {
          const b = Buffer.concat(chunks)
          if (bytes) return resolve(b)
          try {
            resolve(JSON.parse(b.toString('utf8')))
          } catch {
            reject(Error('Unexpected response from Lumen.'))
          }
        })
      },
    )
    client.on('error', reject)
    client.end(body)
  })
}
async function runningLumen(home) {
  try {
    const info = JSON.parse((await readFile(path.join(home, 'desktop', 'desktop.lock'), 16384)).toString())
    const m = typeof info.url === 'string' && /^http:\/\/127\.0\.0\.1:(\d{4,5})\/?$/.exec(info.url)
    const port = m && Number(m[1])
    if (!(port >= 1024 && port < 65536)) return null
    const meta = await toLumen(port, '/api/meta', { timeout: 2400 })
    return Array.isArray(meta?.ops) && Array.isArray(meta?.threshold_methods) && Array.isArray(meta?.luts)
      ? port
      : null
  } catch {
    return null
  }
}

function exchange({
  folder,
  science,
  reveal,
  lumenHome = process.env.LUMEN_HOME || path.join(homedir(), '.lumen'),
  find = findApp,
  launch = openFile,
}) {
  const transfers = new Map()
  const checkImages = async (port) => {
    valid(port, 'Start Lumen on this Mac, then choose Connect again.')
    const all = await toLumen(port, '/api/images')
    valid(Array.isArray(all), 'Unable to list open Lumen images.')
    return all.map(publicImage).filter(Boolean)
  }
  async function info() {
    const [entries, port] = await Promise.all([
      Promise.all(
        Object.keys(apps).map(async (key) => ({
          key,
          label: apps[key][0],
          installed: Boolean(await find(key)),
        })),
      ),
      runningLumen(lumenHome),
    ])
    return {
      apps: entries,
      live: Boolean(port),
      copies: [...transfers]
        .reverse()
        .map(([ticket, t]) => ({ ticket, app: t.app, name: t.name, format: t.format, created: t.created })),
    }
  }
  async function send(a, generate) {
    valid(typeof a.app === 'string' && Object.hasOwn(apps, a.app), 'Choose a supported desktop app.')
    const app = a.app
    const format = a.format ?? (app === 'prism' ? 'pzfx' : app === 'photo' ? 'png' : 'imagej')
    valid(
      (app === 'prism' ? ['pzfx'] : app === 'photo' ? ['png'] : ['png', 'imagej', 'tiff']).includes(format),
      'Choose a supported transfer format.',
    )
    const live = app === 'lumen' && !a.fileOnly && (await runningLumen(lumenHome))
    const installed = live ? null : await find(app)
    valid(installed || live, 'Install ' + apps[app][0] + ' or export the file manually.')
    const out = await generate(format)
    const payload = format === 'png' ? out.preview?.split(',')[1] : (out.file?.bytes ?? out.bytes)
    valid(typeof payload === 'string' && payload, 'Unable to create the requested document.')
    const data = Buffer.from(payload, 'base64')
    valid(data.byteLength > 0 && data.byteLength <= 64 * MB, 'Transfer a smaller copy, up to 64 MiB.')
    const label = String(a.label || out.images?.[out.image]?.name || 'Cellfolio')
      .replace(/(\.ome)?\.[a-z0-9]{2,6}$/i, '')
      .replace(/[^a-zA-Z0-9_-]+/g, ' ')
      .trim()
      .slice(0, 62)
    const name = (label || 'Cellfolio') + ' - ' + randomUUID().slice(0, 6) + '.' + suffix[format]
    const transfer = { app, name, format, created: new Date().toISOString() }
    if (live) {
      const result = await toLumen(live, '/api/images/upload', {
        upload: { name, data, type: format === 'png' ? 'image/png' : 'image/tiff' },
      })
      const image = publicImage(result.image)
      valid(image, 'Check the new image in Lumen before retrying.')
      return { ...transfer, live: true, image: image.image, notes: out.notes }
    }
    await fs.mkdir(folder, { recursive: true, mode: 0o700 })
    await localFolder(folder)
    const dir = await fs.mkdtemp(path.join(folder, app === 'prism' ? 'Tables-' : 'Images-'))
    const st = await localFolder(dir)
    const file = path.join(dir, name)
    await fs.writeFile(file, data, { flag: 'wx', mode: 0o600 })
    const ticket = randomUUID()
    transfers.set(ticket, { ...transfer, dir, file, dev: st.dev, ino: st.ino, sha: sha(data) })
    if (transfers.size > 60) transfers.delete(transfers.keys().next().value)
    try {
      await launch(installed, file)
    } catch {
      throw Error('The copy is in Cellfolio Exchange. Open it from that folder.')
    }
    return { ...transfer, ticket, live: false, notes: out.notes }
  }
  async function receive(a) {
    valid(Boolean(a.image) !== Boolean(a.ticket), 'Select one image or transfer.')
    if (a.image) {
      const port = await runningLumen(lumenHome)
      const entry = (await checkImages(port)).find((v) => v.image === a.image)
      valid(entry, 'Choose an image that is still open in Lumen.')
      valid(entry.bytes <= 192 * MB, 'Choose a smaller image, or crop a copy first.')
      const data = await toLumen(port, '/api/images/' + entry.image + '/download?format=tif', {
        bytes: true,
      })
      valid(
        [0x49492a00, 0x4d4d002a].includes(data.length >= 8 && data.readUInt32BE(0)),
        'Expected a TIFF from Lumen.',
      )
      const name = (entry.name.replace(/(\.ome)?\.[a-z0-9]{2,6}$/i, '') || 'Lumen') + '.tif'
      return { app: 'lumen', format: 'imagej', name, bytes: data.toString('base64') }
    }
    const task = transfers.get(a.ticket)
    valid(task, 'Choose a copy created during this session.')
    await localFolder(folder)
    const st = await localFolder(task.dir)
    valid(st.dev === task.dev && st.ino === task.ino, 'Use the original exchange directory.')
    const data = await readFile(task.file, task.app === 'prism' ? 36 * MB : 64 * MB)
    return {
      app: task.app,
      name: task.name,
      format: task.format,
      unchanged: task.sha === sha(data),
      bytes: data.toString('base64'),
    }
  }
  async function run(a, generate) {
    if (a.action === 'info') return info()
    if (a.action === 'list') return { images: await checkImages(await runningLumen(lumenHome)) }
    if (a.action === 'receive') return receive(a)
    if (a.action === 'send')
      return send(
        a,
        generate ??
          (async (format) =>
            format === 'pzfx'
              ? science.run('workbook', { ...a.workbook, tables: a.tables, format })
              : science.run('image', {
                  sources: a.sources,
                  recipe: a.recipe,
                  export: format,
                  returnPreview: format === 'png',
                  includeRegions: false,
                })),
      )
    if (a.action === 'show' && reveal) {
      await fs.mkdir(folder, { recursive: true, mode: 0o700 })
      await localFolder(folder)
      await reveal(folder)
      return { ok: true }
    }
    throw Error('Unsupported exchange action.')
  }
  async function handle(request) {
    // Electron sometimes omits Origin for same-scheme requests. Allow that
    // case only on the exact internal route with our preflighted header.
    const origin = request.headers.get('origin')
    if (
      request.method !== 'POST' ||
      (origin !== 'cellfolio://studio' &&
        !(origin === null && request.url === 'cellfolio://studio/api/exchange')) ||
      request.headers.get('x-cellfolio-exchange') !== '1' ||
      !request.headers.get('content-type')?.startsWith('application/json')
    )
      return Response.json({ error: 'Desktop only.' }, { status: 403 })
    try {
      const data = await request.arrayBuffer()
      valid(data.byteLength <= 100 * MB, 'Choose a smaller transfer.')
      const obj = await run(JSON.parse(Buffer.from(data).toString('utf8')))
      return Response.json(obj)
    } catch (e) {
      return Response.json(
        { error: e.code ? 'Check that the application and exchange file are still available.' : e.message },
        { status: 400 },
      )
    }
  }
  return { run, handle }
}

// The desktop MCP works with immutable project revisions and the same exporter
// as Image Lab. Large files stay local throughout a handoff.
function withExchange(science, bridge, service, authorize) {
  const prop = (label) => ({ type: 'string', description: label })
  const options = Object.fromEntries(
    Object.entries(science.tools.find((t) => t.name === 'write_workbook').inputSchema.properties).filter(
      ([k]) => !['tables', 'format'].includes(k),
    ),
  )
  const definition = {
    name: 'desktop_exchange',
    description:
      'Exchange copies with desktop applications. info lists installed apps and transfers. list shows open Lumen images. send exports a saved image (id and object), or selected worksheets as a copy. receive adds one Lumen image or a sent copy to a new project or a child revision of id. Cellfolio asks before reading live data or opening another app. Use inspect_figure for IDs.',
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['action'],
      properties: {
        action: { type: 'string', enum: ['info', 'list', 'send', 'receive'] },
        app: { type: 'string', enum: Object.keys(apps) },
        format: {
          type: 'string',
          enum: Object.keys(suffix),
          description: 'Image tools use hyperstacks, photo tools use PNG and worksheet tools use PZFX.',
        },
        id: prop('Source project to send, or optional destination to extend.'),
        board: prop('Artboard ID for selected image or import.'),
        object: prop('Image layer ID when sending a copy.'),
        sheets: { type: 'array', items: prop('Worksheet ID'), maxItems: 120 },
        workbook: { type: 'object', properties: options, additionalProperties: false },
        name: prop('Optional title for the resulting revision.'),
        fileOnly: {
          type: 'boolean',
          description: 'Use a file copy even when the Lumen live connection is available.',
        },
        ticket: prop('A copy sent during this desktop MCP session. Save it before receiving.'),
        image: prop('ID of an image from list.'),
      },
    },
  }
  const clean = (obj) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined))
  return {
    ...science,
    tools: [...science.tools, definition],
    async execute(name, a) {
      if (name !== definition.name) return science.execute(name, a)
      const api = service()
      if (a.action === 'info') return bridge.run({ action: 'info' })
      const allow = async (prompt) => valid(await authorize(prompt), 'Transfer canceled.')
      if (a.action === 'list') {
        await allow('Share the names and dimensions of open Lumen images with this connected assistant?')
        return bridge.run({ action: 'list' })
      }
      if (a.action === 'send') {
        valid(
          typeof a.id === 'string' && typeof a.app === 'string' && Object.hasOwn(apps, a.app),
          'Supply a saved figure ID and destination app.',
        )
        valid(a.app === 'prism' || typeof a.object === 'string', 'Choose a saved image layer.')
        const meta = await api.execute('inspect_figure', { id: a.id })
        await allow(
          'Open a copy of ' +
            (a.app === 'prism' ? 'worksheet data' : 'an image') +
            ' from “' +
            String(meta.name || meta.figure?.name || 'Cellfolio').slice(0, 100) +
            '” in ' +
            apps[a.app][0] +
            '?',
        )
        return bridge.run(
          { action: 'send', app: a.app, fileOnly: a.fileOnly === true, format: a.format },
          async (format) => {
            if (format === 'pzfx') {
              const res = await api.execute(
                'export_figure',
                clean({ id: a.id, format, sheets: a.sheets, workbook: a.workbook }),
              )
              return { bytes: res.resource.blob, notes: res.notes }
            }
            return api.execute(
              'read_image',
              clean({
                id: a.id,
                object: a.object,
                board: a.board,
                export: format,
                returnPreview: format === 'png',
                includeRegions: false,
              }),
            )
          },
        )
      }
      valid(a.action === 'receive', 'Choose info, list, send or receive.')
      const source = a.image
        ? (await bridge.run({ action: 'list' })).images.find((i) => i.image === a.image)
        : (await bridge.run({ action: 'info' })).copies.find((t) => t.ticket === a.ticket)
      valid(source, 'Choose an available image or exchange copy.')
      await allow(
        'Import “' +
          source.name +
          '” into a new Cellfolio revision for this connected assistant? The assistant can then read the imported data.',
      )
      const copy = await bridge.run({ action: 'receive', image: a.image, ticket: a.ticket })
      const base = clean({ id: a.id, name: a.name, board: a.board })
      const result =
        copy.format === 'pzfx'
          ? await api.execute('edit_worksheet', {
              ...base,
              action: 'import',
              file: { format: 'pzfx', bytes: copy.bytes, all: true, skipEmpty: true },
            })
          : await api.execute('edit_image', { ...base, sources: [{ name: copy.name, bytes: copy.bytes }] })
      return { ...result, exchange: { app: copy.app, file: copy.name, unchanged: copy.unchanged } }
    },
  }
}
module.exports = { exchange, withExchange }
