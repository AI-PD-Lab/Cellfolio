'use strict'
// A renderer never gets a path or chooses one. Each document handle lives for
// this window only and is bound to the exact file revision the user opened.
const fs = require('node:fs/promises')
const { constants } = require('node:fs')
const path = require('node:path')
const { fileURLToPath } = require('node:url')
const { randomUUID } = require('node:crypto')
const LIMIT = 128 * 1024 * 1024
const project = (name) => /\.cellfolio$/i.test(name)
const filters = [
  { name: 'Cellfolio projects', extensions: ['cellfolio', 'json', 'cfpack'] },
  {
    name: 'Design files and slides',
    extensions: ['pdf', 'pptx', 'svg', 'psd', 'ora', 'af', 'afdesign', 'afphoto', 'afpub'],
  },
  { name: 'Chemical drawings', extensions: ['smi', 'smiles', 'mol', 'mol3', 'sd', 'sdf', 'cdxml', 'cdx'] },
  {
    name: 'Structures and sessions',
    extensions: ['pdb', 'ent', 'mmcif', 'cif', 'gz', 'pse', 'pze', 'psw', 'pzw', 'cxs'],
  },
  { name: 'Tables and graphs', extensions: ['tsv', 'csv', 'xlsx', 'xls', 'pzfx', 'prism', 'prismt'] },
]
function problem(message, status = 400) {
  throw Object.assign(Error(message), { publicStatus: status })
}
function conflict() {
  problem('The original file changed, moved or was removed. Use Save As to keep both versions.', 409)
}
function revision(stat) {
  if (!stat.isFile() || stat.isSymbolicLink())
    problem('Choose a regular file. Shortcuts and folders cannot be edited.')
  return [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join('/')
}
async function inspect(filename) {
  try {
    const stat = await fs.lstat(filename, { bigint: true })
    return { rev: revision(stat), perms: Number(stat.mode & 0o777n), size: Number(stat.size) }
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}
async function readFile(filename) {
  const prior = await inspect(filename)
  if (!prior) problem('This file is no longer available.', 404)
  if (prior.size > LIMIT) problem('Files opened here can be up to 128 MB.', 413)
  const file = await fs.open(
    filename,
    constants.O_RDONLY | (constants.O_NOFOLLOW || 0) | (constants.O_NONBLOCK || 0),
  )
  try {
    if (revision(await file.stat({ bigint: true })) !== prior.rev) conflict()
    // Bound the read even if the file grows while open.
    const bytes = Buffer.alloc(prior.size)
    let pos = 0
    while (pos < bytes.length) {
      const { bytesRead } = await file.read(bytes, pos, bytes.length - pos, pos)
      if (!bytesRead) conflict()
      pos += bytesRead
    }
    if (revision(await file.stat({ bigint: true })) !== prior.rev) conflict()
    return { bytes, rev: prior.rev }
  } finally {
    await file.close()
  }
}
async function saveFile(filename, bytes, expected) {
  const before = await inspect(filename)
  if (expected && before?.rev !== expected) conflict()
  if (before) {
    if (!(before.perms & 0o222))
      problem('This file is read-only. Use Save As to keep an editable copy.', 403)
    await fs.access(filename, constants.W_OK)
  }
  const temp = path.join(path.dirname(filename), '.cellfolio-' + randomUUID() + '.tmp')
  const file = await fs.open(temp, 'wx', 0o600)
  try {
    try {
      await file.writeFile(bytes)
      if (before) await file.chmod(before.perms)
      await file.sync()
    } finally {
      await file.close()
    }
    if ((await inspect(filename))?.rev !== before?.rev) conflict()
    if (before) await fs.rename(temp, filename)
    else {
      // Do not replace an intervening file at a brand new destination.
      try {
        await fs.link(temp, filename)
      } catch (e) {
        if (e.code === 'EEXIST') conflict()
        if (!['ENOTSUP', 'EOPNOTSUPP', 'EPERM', 'ENOSYS'].includes(e.code)) throw e
        await fs.copyFile(temp, filename, constants.COPYFILE_EXCL)
      }
      await fs.unlink(temp)
    }
    return (await inspect(filename))?.rev || conflict()
  } finally {
    await fs.unlink(temp).catch(() => {})
  }
}
function suggested(name) {
  const base = (name || '')
    .replace(/[\u0000-\u001f<>:"/\\|?*]+/g, ' ')
    .replace(/\.cellfolio$/i, '')
    .trim()
    .replace(/^[. ]+|[. ]+$/g, '')
  return (
    Array.from(base || 'Figure')
      .slice(0, 58)
      .join('') + '.cellfolio'
  )
}
function documents({ chooseOpen, chooseSave, remember = () => {}, show, validate }) {
  const handles = new Map(),
    queue = []
  let busy = false
  const empty = () => new Response(null, { status: 204 })
  function check(bytes) {
    try {
      const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
      validate(data)
      return data.name
    } catch {
      problem('This is not a valid Cellfolio project. The file was left unchanged.', 422)
    }
  }
  function bind(file, rev, key = randomUUID()) {
    handles.delete(key)
    handles.set(key, { file, rev })
    if (handles.size > 128) handles.delete(handles.keys().next().value)
    try {
      remember(file)
    } catch {}
    return key
  }
  function enqueue(file) {
    if (
      typeof file !== 'string' ||
      !path.isAbsolute(file) ||
      (!project(file) && !/\.cfpack$/i.test(file)) ||
      file.includes('\0')
    )
      return false
    if (!queue.includes(file) && queue.length < 100) queue.push(file)
    return true
  }
  function fromArgs(args) {
    for (const file of args) {
      // The desktop launcher may supply a local file URI instead of a path.
      if (typeof file === 'string' && /^file:\/\/\//i.test(file)) {
        try {
          const url = new URL(file)
          if (url.host || url.search || url.hash) continue
          const local = fileURLToPath(url)
          if (!/^[\\/]{2}/.test(local)) enqueue(local)
        } catch {
          /* Ignore malformed launch arguments. */
        }
      } else enqueue(file)
    }
  }
  async function processRequest(req, action) {
    const key = req.headers.get('x-cellfolio-key') || ''
    const current = handles.get(key)
    if (action === 'pending' || action === 'open') {
      const file =
        action === 'pending'
          ? queue.shift()
          : await chooseOpen([
              { name: 'All supported files', extensions: filters.flatMap((f) => f.extensions) },
              ...filters,
            ])
      if (!file) return empty()
      const { bytes, rev } = await readFile(file)
      const headers = {
        'content-type': 'application/octet-stream',
        'cache-control': 'no-store',
        'x-cellfolio-name': encodeURIComponent(path.basename(file)),
      }
      if (project(file)) {
        check(bytes)
        headers['x-cellfolio-key'] = bind(file, rev)
      }
      return new Response(bytes, { headers })
    }
    if (action === 'release') {
      handles.delete(key)
      return empty()
    }
    if (key && !current) problem('This file is no longer linked. Choose Save As to select a location.', 409)
    if (action === 'show' && current) {
      if (!(await inspect(current.file))) conflict()
      show(current.file)
      return empty()
    }
    if (action !== 'save') problem('Unknown document operation.')
    if (Number(req.headers.get('content-length')) > LIMIT)
      problem('Project files can be up to 128 MB.', 413)
    const bytes = Buffer.from(await req.arrayBuffer())
    if (bytes.length > LIMIT) problem('Project files can be up to 128 MB.', 413)
    const name = check(bytes)
    const file = current?.file || (await chooseSave(suggested(name)))
    if (!file) return empty()
    if (!project(file)) problem('Save with the .cellfolio extension to keep the project editable.')
    const rev = await saveFile(file, bytes, current?.rev)
    return Response.json({ key: bind(file, rev, key || undefined), name: path.basename(file) })
  }
  async function handle(request) {
    const url = new URL(request.url)
    const origin = request.headers.get('origin') || 'cellfolio://studio'
    const action = request.headers.get('x-cellfolio-document')
    if (
      request.method !== 'POST' ||
      origin !== 'cellfolio://studio' ||
      !action ||
      url.href !== 'cellfolio://studio/api/documents'
    )
      return new Response('Forbidden', { status: 403 })
    if (busy) return Response.json({ error: 'Finish the current file operation first.' }, { status: 423 })
    busy = true
    try {
      return await processRequest(request, action)
    } catch (e) {
      let message = 'Could not access this file. Check its location and permissions.'
      if (e.code === 'ENOSPC') message = 'There is not enough free space to save this file.'
      if (e.publicStatus) message = e.message
      return Response.json(
        { error: message, more: action === 'pending' && queue.length > 0 },
        { status: e.publicStatus || 400 },
      )
    } finally {
      busy = false
    }
  }
  return { handle, enqueue, fromArgs, clear: () => handles.clear(), hasPending: () => queue.length > 0 }
}
module.exports = { documents }
