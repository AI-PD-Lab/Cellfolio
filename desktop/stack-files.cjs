'use strict'
// A short-lived grant to one user-picked regular file in this MCP process.
// No renderer or MCP argument supplies a path. No open descriptors while idle.
const { randomUUID } = require('node:crypto')
const { constants } = require('node:fs')
const fs = require('node:fs/promises')
const path = require('node:path')

function stackFiles(choose, { now = Date.now, lifetime = 600000 } = {}) {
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
  async function pick() {
    const file = await choose()
    if (!file) throw Error('Stack selection cancelled.')
    let stat
    try {
      stat = await fs.lstat(file, { bigint: true })
    } catch {
      throw Error(changed)
    }
    if (
      !stat.isFile() ||
      stat.size < 8n ||
      stat.size > BigInt(Number.MAX_SAFE_INTEGER) ||
      !/[.](?:tiff?|mrcs?|rec|ccp4|map)$/i.test(file)
    )
      throw Error('Choose a single TIFF or MRC file.')
    const ticket = randomUUID(),
      until = now() + lifetime
    while (files.size >= 4) clear(files.keys().next().value)
    files.set(ticket, { stat, file, until, timer: setTimeout(() => clear(ticket), lifetime).unref() })
    return ticket
  }
  async function withFile(ticket, fn) {
    const { file, stat, until } = verifyGrant(ticket)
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
