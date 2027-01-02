'use strict'
// A short-lived grant to one user-picked file or Zarr store in this MCP process.
// No renderer or MCP argument supplies a path. No open descriptors while idle.
const { randomUUID } = require('node:crypto')
const { constants } = require('node:fs')
const fs = require('node:fs/promises')
const path = require('node:path')

function stackFiles(choose, { now = Date.now, lifetime = 600000, directory } = {}) {
  const files = new Map()
  const changed = 'The selected file changed or is no longer available. Choose it again.'
  const expired = 'This stack selection has expired. Choose the file again.'
  const same = (a, b) =>
    a && b.isFile() && ['dev', 'ino', 'size', 'mtimeNs', 'ctimeNs'].every((k) => a[k] === b[k])
  const clear = (ticket) => {
    const entry = files.get(ticket)
    if (!entry) return false
    clearTimeout(entry.timer)
    files.delete(ticket)
    return true
  }
  function verifyGrant(ticket) {
    const entry = files.get(ticket)
    if (entry && entry.until > now()) return entry
    clear(ticket)
    throw Error(expired)
  }
  // Enumerate a single selected store once. Keys coming from Zarr metadata
  // are matched by the range reader, never interpolated into OS paths.
  async function inventory(file, stat) {
    if (!directory || !stat.isDirectory() || !/[.](?:zarr|ngff)$/i.test(file))
      throw Error('Choose a local .zarr image folder.')
    const all = [],
      dirs = []
    let visited = 0,
      names = 0
    const invalid = () => {
      throw Error(
        'Choose a readable .zarr folder without links, with at most 524,288 entries and 32 directory levels.',
      )
    }
    let root
    try {
      root = await fs.realpath(file)
    } catch {
      invalid()
    }
    const visit = async (dir, depth) => {
      if (depth > 32 || dirs.length >= 65536) invalid()
      const current = await fs.lstat(dir, { bigint: true })
      if (!current.isDirectory() || (await fs.realpath(dir)) !== dir) invalid()
      dirs.push({ dir, stat: current })
      const children = await fs.opendir(dir)
      for await (const entry of children) {
        if (++visited > 524288 || entry.isSymbolicLink()) invalid()
        if (entry.name === '__MACOSX' || entry.name === '.DS_Store') continue
        const local = path.join(dir, entry.name)
        if (entry.isDirectory()) {
          await visit(local, depth + 1)
          continue
        }
        if (
          !entry.isFile() ||
          !/(?:^zarr\.json$|^\.z(?:array|group|attrs|metadata)$|^(?:c[.])?\d+(?:[.]\d+)*$)/.test(entry.name)
        )
          continue
        const key = path.relative(root, local).split(path.sep).join('/')
        names += key.length
        if (names > 56 * 1024 ** 2) invalid()
        const info = await fs.lstat(local, { bigint: true })
        if (!info.isFile() || info.nlink !== 1n || info.size > BigInt(Number.MAX_SAFE_INTEGER)) invalid()
        all.push({ local, key, stat: info })
      }
    }
    try {
      await visit(root, 1)
    } catch {
      invalid()
    }
    if (!all.some((x) => /^(?:zarr\.json|\.zgroup|\.zattrs|\.zarray|\.zmetadata)$/.test(x.key)))
      throw Error('Choose the top level of one complete .zarr image.')
    return { root, all, dirs }
  }
  async function withFolder(ticket, entry, fn) {
    const { folder, until } = entry
    const invalid = () => {
      clear(ticket)
      throw Error(changed)
    }
    const used = new Set()
    const verifyDirectory = async ({ dir, stat }) => {
      const s = await fs.lstat(dir, { bigint: true })
      if (!s.isDirectory() || !['dev', 'ino', 'mtimeNs', 'ctimeNs'].every((k) => s[k] === stat[k]))
        invalid()
    }
    const verify = async () => {
      verifyGrant(ticket)
      try {
        for (const dir of folder.dirs) await verifyDirectory(dir)
        for (const item of used)
          if (!same(item.stat, await fs.lstat(item.local, { bigint: true }))) invalid()
      } catch {
        invalid()
      }
      verifyGrant(ticket)
      used.clear()
    }
    async function read(item, offset, n) {
      verifyGrant(ticket)
      const { local, stat } = item
      if (
        !Number.isSafeInteger(offset) ||
        !Number.isSafeInteger(n) ||
        offset < 0 ||
        n <= 0 ||
        n > 64 * 1024 ** 2 ||
        offset + n > Number(stat.size)
      )
        throw Error('Choose a valid chunk byte range.')
      let h
      try {
        if ((await fs.realpath(local)) !== local || !same(stat, await fs.lstat(local, { bigint: true })))
          invalid()
        h = await fs.open(
          local,
          constants.O_RDONLY | (constants.O_NOFOLLOW || 0) | (constants.O_NONBLOCK || 0),
        )
        if (!same(stat, await h.stat({ bigint: true }))) invalid()
        const buf = Buffer.alloc(n)
        let i = 0
        while (i < n) {
          const { bytesRead } = await h.read(buf, i, n - i, offset + i)
          if (!bytesRead) invalid()
          i += bytesRead
        }
        if (!same(stat, await h.stat({ bigint: true }))) invalid()
        used.add(item)
        verifyGrant(ticket)
        return buf
      } catch {
        invalid()
      } finally {
        await h?.close().catch(() => {})
      }
    }
    const source = directory(
      folder.all.map((item) => ({
        relative: 'store/' + item.key,
        size: Number(item.stat.size),
        read: (offset, n) => read(item, offset, n),
      })),
      path.basename(folder.root),
    )
    await verify()
    return fn({ ...source, verify }, { ticket, expires: new Date(until).toISOString() })
  }
  async function pick(selectFolder = false) {
    const file = await choose(selectFolder)
    if (!file) throw Error('Stack selection cancelled.')
    let stat
    try {
      stat = await fs.lstat(file, { bigint: true })
    } catch {
      throw Error(changed)
    }
    const folder = selectFolder ? await inventory(file, stat) : null
    if (
      !folder &&
      (!stat.isFile() ||
        stat.size < 8n ||
        stat.size > BigInt(Number.MAX_SAFE_INTEGER) ||
        !/[.](?:tiff?|mrcs?|rec|ccp4|map|zip|zarr)$/i.test(file))
    )
      throw Error('Choose a single TIFF or MRC file or a zipped OME-Zarr image.')
    const ticket = randomUUID(),
      until = now() + lifetime
    while (files.size >= 4) clear(files.keys().next().value)
    files.set(ticket, {
      stat,
      file,
      folder,
      until,
      timer: setTimeout(() => clear(ticket), lifetime).unref(),
    })
    return ticket
  }
  async function withFile(ticket, fn) {
    const entry = verifyGrant(ticket)
    if (entry.folder) return withFolder(ticket, entry, fn)
    const { file, stat, until } = entry
    let handle
    function invalid() {
      clear(ticket)
      throw Error(changed)
    }
    try {
      try {
        if (!same(stat, await fs.lstat(file, { bigint: true }))) invalid()
        handle = await fs.open(
          file,
          constants.O_RDONLY | (constants.O_NOFOLLOW || 0) | (constants.O_NONBLOCK || 0),
        )
      } catch {
        invalid()
      }
      const verify = async () => {
        verifyGrant(ticket)
        try {
          if (
            !same(stat, await handle.stat({ bigint: true })) ||
            !same(stat, await fs.lstat(file, { bigint: true }))
          )
            invalid()
        } catch {
          invalid()
        }
      }
      const size = Number(stat.size)
      await verify()
      return await fn(
        {
          name: path.basename(file),
          size,
          verify,
          async read(offset, n) {
            verifyGrant(ticket)
            if (
              !Number.isSafeInteger(offset) ||
              !Number.isSafeInteger(n) ||
              offset < 0 ||
              n <= 0 ||
              n > 64 * 1024 ** 2 ||
              offset + n > size
            )
              throw Error('Choose a valid stack byte range.')
            const buf = Buffer.alloc(n)
            try {
              let i = 0
              while (i < n) {
                const { bytesRead } = await handle.read(buf, i, n - i, offset + i)
                if (!bytesRead) invalid()
                i += bytesRead
              }
            } catch {
              invalid()
            }
            return buf
          },
        },
        { ticket, expires: new Date(until).toISOString() },
      )
    } finally {
      await handle?.close().catch(() => {})
    }
  }
  return { pick, withFile, clear }
}
module.exports = { stackFiles }
