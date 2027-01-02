// Read the directory before opening any chunk. Members are never extracted
// to disk, passed to a native path API or interpreted as external locations.
const ZarrStore = (() => {
  const mb = 1024 ** 2,
    maxKeys = 524288,
    maxDirectory = 56 * mb
  const check = (v, m = 'Check the ZIP index. Select a complete local OME-Zarr store.') => {
    if (!v) throw Error(m)
  }
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const view = (a) => new DataView(a.buffer, a.byteOffset, a.byteLength)
  const numbers = (...a) => a.every((n) => Number.isSafeInteger(n) && n >= 0)
  const valid = (key) =>
    typeof key === 'string' &&
    key.length <= 1024 &&
    key.length > 0 &&
    !/[\u0000-\u001f\u007f\\:]/.test(key) &&
    key.split('/').every((k) => k !== '' && k !== '.' && k !== '..')
  const join = (base, part) => (base ? base + '/' + part : part)
  function decode(a) {
    try {
      return decoder.decode(a)
    } catch {
      throw Error('Use UTF-8 filenames and metadata for this image.')
    }
  }
  function table(poly) {
    return Uint32Array.from({ length: 256 }, (_, i) => {
      for (let j = 0; j < 8; j++) i = (i >>> 1) ^ (i & 1 ? poly : 0)
      return i
    })
  }
  const zip = table(0xedb88320),
    castagnoli = table(0x82f63b78)
  function crc(a, t = zip) {
    let c = 0xffffffff
    for (let i = 0; i < a.length; i++) c = (c >>> 8) ^ t[(a[i] ^ c) & 255]
    return (c ^ 0xffffffff) >>> 0
  }
  function checked(a) {
    check(a.length >= 4, 'Missing chunk checksum.')
    const raw = a.subarray(0, -4)
    check(
      crc(raw, castagnoli) === view(a).getUint32(raw.length, true),
      'The Zarr chunk checksum does not match.',
    )
    return raw
  }
  async function inflate(data, format, n, io) {
    const msg = 'A compressed image block has the wrong length or cannot be decoded.'
    check(numbers(n) && n && n <= 64 * mb, msg)
    io.reserve(n)
    const result = new Uint8Array(n)
    const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream(format)).getReader()
    let pos = 0,
      done = false
    try {
      while (!done) {
        io.live()
        const { done: end, value } = await reader.read()
        if (end) {
          done = true
          break
        }
        check(value.length <= n - pos, msg)
        result.set(value, pos)
        pos += value.length
      }
    } catch (e) {
      if (e.name === 'AbortError') throw e
      throw Error(msg)
    } finally {
      if (!done) await reader.cancel().catch(() => {})
    }
    check(n === pos, msg)
    return result
  }
  // For a directory, the user-facing picker supplies File objects. A desktop
  // ticket can instead supply read-only ranges on an enumerated set of files.
  // Assign a virtual offset so the same byte budgets cover both forms.
  function directory(source, providedName) {
    const members = new Map(),
      parts = []
    let size = 0,
      count = 0,
      root,
      names = 0
    for (const file of source) {
      check(++count <= maxKeys, 'Select a folder with at most 524,288 entries.')
      const path = file.webkitRelativePath || file.relative
      check(valid(path), 'Choose the OME-Zarr folder itself.')
      const split = path.indexOf('/')
      check(split > 0, 'Choose one OME-Zarr folder.')
      root ??= path.slice(0, split)
      check(root === path.slice(0, split), 'Choose one folder at a time.')
      const key = path.slice(split + 1)
      if (!relevant(key)) continue
      names += key.length
      check(!members.has(key) && names <= maxDirectory, 'Check repeated or oversized folder names.')
      check(numbers(file.size, size + file.size), 'This folder is too large to index.')
      members.set(key, { offset: size, size: file.size })
      if (file.size > 0) parts.push({ offset: size, file })
      size += file.size
    }
    check(size > 0 && members.size, 'Choose a folder containing a Zarr image.')
    return {
      name: providedName || root,
      size,
      directoryIndex: members,
      async read(offset, n) {
        let lo = 0,
          hi = parts.length
        while (lo + 1 < hi) {
          const i = (lo + hi) >>> 1
          if (parts[i].offset <= offset) lo = i
          else hi = i
        }
        const { file, offset: start } = parts[lo],
          from = offset - start
        check(numbers(from, n) && from + n <= file.size, 'The requested block crosses file boundaries.')
        if (typeof file.read === 'function') return file.read(from, n)
        try {
          return new Uint8Array(await file.slice(from, from + n).arrayBuffer())
        } catch {
          throw Error('This image folder changed or became unavailable. Select it again.')
        }
      },
    }
  }
  function relevant(path) {
    return (
      !path.split('/').includes('__MACOSX') &&
      /(?:^|\/)(?:zarr\.json|\.zattrs|\.zmetadata|\.zarray|\.zgroup|[0-9]+(?:\.[0-9]+)*|c(?:\.[0-9]+)+)$/.test(
        path,
      )
    )
  }
  function u64(v, at) {
    const n = Number(v.getBigUint64(at, true))
    check(numbers(n), 'A ZIP offset is too large.')
    return n
  }
  async function central(io) {
    const tail = Math.min(io.size, 65557)
    check(tail >= 22)
    const v = view(await io.bytes(io.size - tail, tail))
    let p = tail - 22
    while (p >= 0 && (v.getUint32(p, true) !== 0x06054b50 || p + 22 + v.getUint16(p + 20, true) !== tail))
      p--
    check(
      p >= 0 && v.getUint32(p + 4, true) === 0 && v.getUint16(p + 8, true) === v.getUint16(p + 10, true),
    )
    let n = v.getUint16(p + 10, true),
      len = v.getUint32(p + 12, true),
      offset = v.getUint32(p + 16, true)
    let stop = io.size - tail + p
    if (n === 65535 || len === 0xffffffff || offset === 0xffffffff) {
      check(stop >= 20)
      const locator = view(await io.bytes(stop - 20, 20))
      if (locator.getUint32(0, true) === 0x07064b50) {
        check(locator.getUint32(4, true) === 0 && locator.getUint32(16, true) === 1)
        const base = u64(locator, 8)
        check(base + 56 <= stop - 20)
        const z = view(await io.bytes(base, 56))
        check(
          z.getUint32(0, true) === 0x06064b50 &&
            z.getUint32(16, true) === 0 &&
            z.getUint32(20, true) === 0 &&
            u64(z, 24) === u64(z, 32),
        )
        n = u64(z, 32)
        len = u64(z, 40)
        offset = u64(z, 48)
        stop = base
      }
    }
    check(
      n > 0 && n <= maxKeys && len <= maxDirectory && len >= 46 * n && offset + len <= stop,
      'Choose a single ZIP with up to 524,288 files and a 56 MiB index.',
    )
    const buf = await io.bytes(offset, len),
      d = view(buf)
    const members = new Map()
    let at = 0
    for (let i = 0; i < n; i++) {
      if ((i & 4095) === 4095) {
        await new Promise((r) => setTimeout(r, 0))
        io.live()
      }
      check(at + 46 <= len && d.getUint32(at, true) === 0x02014b50)
      const flags = d.getUint16(at + 8, true),
        method = d.getUint16(at + 10, true),
        checksum = d.getUint32(at + 16, true)
      let stored = d.getUint32(at + 20, true),
        size = d.getUint32(at + 24, true),
        local = d.getUint32(at + 42, true)
      const nameLen = d.getUint16(at + 28, true),
        extra = d.getUint16(at + 30, true),
        comment = d.getUint16(at + 32, true)
      const top = at + 46 + nameLen,
        end = top + extra
      check(end + comment <= len && nameLen <= 4096 && d.getUint16(at + 34, true) === 0)
      const raw = decode(buf.subarray(at + 46, top)),
        key = raw.replace(/^(?:\.\/)+/, '').replace(/\/$/, '')
      at = end + comment
      if (!key && raw === './') continue
      check(valid(key), 'Unsafe or invalid image archive entry.')
      if (raw.endsWith('/') || !relevant(key)) continue
      check(
        !(flags & 0x41) && (method === 0 || method === 8),
        'Use an unencrypted ZIP with stored or deflated members.',
      )
      check(!members.has(key), 'This image archive contains duplicate members.')
      if ([stored, size, local].includes(0xffffffff)) {
        let ok = false
        for (let j = top; j + 4 <= end;) {
          const id = d.getUint16(j, true),
            next = j + 4 + d.getUint16(j + 2, true)
          check(next <= end)
          if (id === 1) {
            j += 4
            const next64 = () => {
              check(j + 8 <= next)
              j += 8
              return u64(d, j - 8)
            }
            if (size === 0xffffffff) size = next64()
            if (stored === 0xffffffff) stored = next64()
            if (local === 0xffffffff) local = next64()
            ok = true
            break
          }
          j = next
        }
        check(ok)
      }
      check(local + 30 + stored <= offset && (method === 8 || stored === size))
      members.set(key, { raw, method, flags, local, stored, size, checksum, stop: offset })
    }
    check(at === len && members.size, 'Choose a ZIP containing an OME-Zarr image.')
    return members
  }

  async function address(io, member) {
    if (member.offset !== undefined) return member.offset
    const d = view(await io.bytes(member.local, 30))
    check(
      d.getUint32(0, true) === 0x04034b50 &&
        d.getUint16(6, true) === member.flags &&
        d.getUint16(8, true) === member.method,
    )
    const len = d.getUint16(26, true),
      offset = member.local + 30 + len + d.getUint16(28, true)
    check(len > 0 && len <= 4096 && offset + member.stored <= member.stop)
    check(
      decode(await io.bytes(member.local + 30, len)) === member.raw,
      'ZIP directory and member name disagree.',
    )
    member.offset = offset
    return offset
  }
  async function part(io, member, start = 0, n = member.size) {
    check(
      numbers(start, n, start + n) && n > 0 && start + n <= member.size && n <= 64 * mb,
      'Check the requested Zarr block size.',
    )
    const offset = await address(io, member)
    if (member.method === 8) {
      check(
        member.size <= 64 * mb && member.stored <= 64 * mb,
        'Store large Zarr shards without additional ZIP compression.',
      )
      const data = await inflate(await io.bytes(offset, member.stored), 'deflate-raw', member.size, io)
      check(crc(data) === member.checksum, 'A compressed ZIP member failed its checksum.')
      return data.subarray(start, start + n)
    }
    const a = await io.bytes(offset + start, n)
    // A sub-range of a stored shard has its own optional chunk checksum.
    if (start === 0 && n === member.size && member.checksum !== undefined)
      check(crc(a) === member.checksum, 'A ZIP member failed its checksum.')
    return a
  }
  async function open(io, folder) {
    const members = folder || (await central(io))
    const index = new Map()
    let total = 0
    function note(key, value) {
      check(
        index.size < 32768 && valid(key) && value && typeof value === 'object' && !Array.isArray(value),
        'Review the number or format of Zarr metadata records.',
      )
      if (!index.has(key)) index.set(key, value)
    }
    async function load(key) {
      if (index.has(key)) return index.get(key)
      const member = members.get(key)
      if (!member) return
      total += member.size
      check(member.size <= 8 * mb && total <= 24 * mb, 'Choose smaller Zarr metadata records.')
      const text = decode(await part(io, member))
      let data
      try {
        data = JSON.parse(text)
      } catch {
        throw Error('Check the JSON metadata in the Zarr store.')
      }
      note(key, data)
      return data
    }
    const groups = new Set()
    const metadata = [...members.keys()].filter((k) =>
      /(^|\/)(?:zarr\.json|\.zattrs|\.zarray|\.zmetadata)$/.test(k),
    )
    check(
      metadata.length > 0 && metadata.length <= 32768,
      'Open a local Zarr store with up to 32,768 metadata files.',
    )
    // Resolution arrays are inspected only when their parent series is chosen.
    // Inline metadata provides a fallback for stores consolidated at their root.
    for (const k of metadata.filter((k) => /(^|\/)\.zmetadata$/.test(k))) {
      const info = await load(k),
        prefix = k.slice(0, -10)
      check(
        info?.zarr_consolidated_format === 1 && info.metadata && typeof info.metadata === 'object',
        'Check the consolidated Zarr metadata.',
      )
      for (const [key, value] of Object.entries(info.metadata)) {
        if (!members.has(prefix + key) && /(^|\/)\.(?:zattrs|zarray|zgroup)$/.test(key))
          note(prefix + key, value)
      }
    }
    for (const k of metadata.filter(
      (k) => /(^|\/)zarr\.json$/.test(k) && !k.split('/').slice(-2, -1)[0]?.match(/^\d+$/),
    )) {
      const info = await load(k),
        prefix = k.slice(0, -9)
      if (info.node_type !== 'group') continue
      const consolidated = info.consolidated_metadata
      if (consolidated?.kind === 'inline' && consolidated.metadata) {
        for (const [path, value] of Object.entries(consolidated.metadata)) {
          const file = prefix + path + '/zarr.json'
          if (!members.has(file)) note(file, value)
        }
      }
    }
    for (const k of [...metadata, ...index.keys()]) {
      if (!/(^|\/)(zarr\.json|\.zattrs|\.zarray)$/.test(k)) continue
      groups.add(k.slice(0, Math.max(0, k.lastIndexOf('/'))))
    }
    return {
      members,
      groups: [...groups].sort(
        (a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b, 'en', { numeric: true }),
      ),
      load,
      part,
    }
  }
  return { open, directory, valid, join, inflate, checked, view }
})()
