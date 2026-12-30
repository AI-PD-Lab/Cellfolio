import { mkdir, readFile, writeFile, readdir, rename, unlink, stat } from 'node:fs/promises'
import path from 'node:path'
import { root, Artboards } from './common.mjs'
export function diskStore(folder = process.env.CELLFOLIO_DIR || path.join(root, '.figures')) {
  const target = (id) => {
    if (!/^[0-9]{13}-[a-f0-9-]{36}$/.test(id)) throw Error('Invalid project id')
    return path.join(folder, id + '.json')
  }
  const index = path.join(folder, 'workspace.json')
  async function readShelf() {
    try {
      const data = JSON.parse(await readFile(index, 'utf8'))
      return { data, token: data.revision }
    } catch (error) {
      if (error.code === 'ENOENT') return { data: null, token: 0 }
      throw error
    }
  }
  async function writeShelf(data, token) {
    await mkdir(folder, { recursive: true })
    // Atomic replacement under a short cross-process lock. If the editor
    // stopped during a write, allow the next save to recover a stale lock.
    const lock = index + '.lock'
    const temp = index + '.' + crypto.randomUUID() + '.tmp'
    const attempt = () => writeFile(lock, temp, { flag: 'wx', mode: 0o600 })
    try {
      await attempt()
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
      const info = await stat(lock).catch(() => null)
      if (!info || Date.now() - info.mtimeMs < 60000) return false
      await unlink(lock).catch(() => {})
      await attempt()
    }
    try {
      if ((await readShelf()).token !== token) return false
      await writeFile(temp, JSON.stringify(data), { flag: 'wx', mode: 0o600 })
      if ((await readFile(lock, 'utf8')) !== temp) return false
      await rename(temp, index)
      return true
    } finally {
      await unlink(temp).catch(() => {})
      if ((await readFile(lock, 'utf8').catch(() => null)) === temp) await unlink(lock).catch(() => {})
    }
  }
  let shelf
  // Libraries may contain full microscopy stacks. Keep just the list fields
  // between requests and check changes from another MCP or desktop process.
  const catalog = new Map()
  return {
    readShelf,
    writeShelf,
    async hasFigure(id) {
      return stat(target(id)).then(
        (s) => s.isFile(),
        () => false,
      )
    },
    assets: () => (shelf ??= diskStore(path.join(folder, 'artwork'))),
    maxBytes: 128 * 1024 * 1024,
    async write(record) {
      await mkdir(folder, { recursive: true })
      await writeFile(target(record.id), JSON.stringify(record), { flag: 'wx', mode: 0o600 })
    },
    async update(record) {
      // Only publish fully written edits. Readers see either the old or the new file.
      const file = target(record.id)
      const temp = file + '.' + crypto.randomUUID() + '.tmp'
      try {
        await writeFile(temp, JSON.stringify(record), { flag: 'wx', mode: 0o600 })
        await rename(temp, file)
      } finally {
        await unlink(temp).catch(() => {})
      }
    },
    async read(id) {
      try {
        return JSON.parse(await readFile(target(id), 'utf8'))
      } catch (e) {
        if (e.code === 'ENOENT') return null
        throw e
      }
    },
    async list(cursor) {
      await mkdir(folder, { recursive: true })
      const ids = (await readdir(folder)).filter((f) => /^[0-9]{13}-[a-f0-9-]{36}\.json$/.test(f)).sort()
      const offset = Math.max(0, Number(cursor) || 0)
      const figures = []
      for (const f of ids.slice(offset, offset + 40)) {
        const file = path.join(folder, f)
        const { ino, mtimeNs, size } = await stat(file, { bigint: true })
        const stamp = [ino, mtimeNs, size].join('-')
        const cached = catalog.get(f)
        if (cached?.stamp === stamp) {
          figures.push(structuredClone(cached.summary))
          continue
        }
        const { doc, ...meta } = await this.read(f.slice(0, -5))
        const summary = {
          ...meta,
          name: doc.name,
          count: Artboards.items(doc).length,
          boardCount: doc.artboards?.length,
        }
        catalog.set(f, { stamp, summary: structuredClone(summary) })
        figures.push(summary)
      }
      return { figures, cursor: ids.length > offset + 40 ? String(offset + 40) : null }
    },
  }
}
export const port = Number(process.env.PORT || 4173)
export const origin = 'http://127.0.0.1:' + port
