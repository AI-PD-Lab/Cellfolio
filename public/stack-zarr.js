// Iterate over selected chunks only. An input may be larger than memory,
// have an arbitrary named axis order or store several chunks in one shard.
const StackZarr = (() => {
  const { view, join, inflate, checked } = ZarrStore
  const maxBytes = 32 * 1024 ** 2
  const order = 'tzcyx'
  const check = (v, m = 'Check the selected Zarr chunks and their lengths.') => {
    if (!v) throw Error(m)
  }
  function fill(l) {
    const b = new Uint8Array(l.bytes),
      name = 'set' + l.type.charAt(0).toUpperCase() + l.type.slice(1)
    const floating = l.type.startsWith('float')
    let value = l.fill
    if (floating && ['NaN', 'Infinity', '-Infinity'].includes(value)) value = Number(value)
    if (l.type === 'uint8' && typeof value === 'boolean') value = Number(value)
    check(
      typeof value === 'number' && (floating || Number.isInteger(value)),
      'A chunk is missing and no valid fill value is declared.',
    )
    view(b)[name](0, value, l.endian === 'little')
    const stored = view(b)[name.replace('set', 'get')](0, l.endian === 'little')
    check(
      floating ? !Number.isFinite(value) || Number.isFinite(stored) : value === stored,
      'Check the missing chunk fill value.',
    )
    return b
  }
  function partitions(p, l) {
    const groups = new Map()
    let count = 1
    for (const k of order) {
      const n = p.shape[k],
        idx = l.axes.indexOf(k)
      const [a, , d] = p.ranges[k],
        step = idx < 0 ? 0 : l.strides[idx],
        size = idx < 0 ? 1 : l.chunks[idx]
      const rows = []
      for (let i = 0; i < n;) {
        const x = a + i * d,
          key = Math.floor(x / size),
          delta = x - key * size
        const m = Math.min(n - i, Math.ceil((size - delta) / d))
        rows.push({ key, first: i, n: m, start: delta * step, stride: d * step })
        i += m
        check(rows.length * count <= 262144, 'Choose a range covering up to 262,144 chunks.')
      }
      count *= rows.length
      groups.set(k, rows)
    }
    return { groups, count }
  }
  function* chunks(groups) {
    for (const t of groups.get('t'))
      for (const z of groups.get('z'))
        for (const c of groups.get('c'))
          for (const y of groups.get('y')) for (const x of groups.get('x')) yield { t, z, c, y, x }
  }
  // Preserve the sample bytes, including byte order and floating point values.
  function copy(p, l, q, src, out) {
    const { x, y, z, t, c } = q,
      s = p.shape,
      b = l.bytes
    const xrow = b * s.x,
      yplane = xrow * s.y,
      zstep = yplane * s.c,
      tstep = zstep * s.z
    const start = x.start + y.start + z.start + c.start + t.start
    const dest = x.first * b + y.first * xrow + c.first * yplane + z.first * zstep + t.first * tstep
    for (let it = 0; it < t.n; it++)
      for (let iz = 0; iz < z.n; iz++)
        for (let ic = 0; ic < c.n; ic++)
          for (let j = 0; j < y.n; j++) {
            let u = start + it * t.stride + iz * z.stride + ic * c.stride + j * y.stride
            let v = dest + it * tstep + iz * zstep + ic * yplane + j * xrow
            if (x.stride === b) out.set(src.subarray(u, u + x.n * b), v)
            else
              for (let i = 0; i < x.n; i++, u += x.stride) {
                for (let k = 0; k < b; k++) out[v++] = src[u + k]
              }
          }
  }
  function restore(l, bytes) {
    check(bytes.length === l.expected)
    if (!l.shuffle || l.shuffle === 1) return bytes
    const out = new Uint8Array(l.expected),
      n = bytes.length / l.shuffle
    for (let digit = 0; digit < l.shuffle; digit++)
      for (let i = 0; i < n; i++) out[i * l.shuffle + digit] = bytes[digit * n + i]
    return out
  }
  function address(l, where) {
    const location = Array.from(l.axes, (k) => where[k].key)
    const grid = l.shard?.grid
    let index = 0
    if (grid)
      for (let i = 0; i < location.length; i++) {
        index = index * grid[i] + (location[i] % grid[i])
        location[i] = Math.floor(location[i] / grid[i])
      }
    const key = join(l.path, (l.prefix ? l.prefix + l.sep : '') + location.join(l.sep))
    return { key, index }
  }
  function reader(store, l, io) {
    const cache = new Map()
    let size = 0
    async function loadShard(member) {
      const h = l.shard,
        n = h.indexSize,
        at = h.start ? 0 : member.size - n
      check(at >= 0, 'A Zarr shard has an incomplete index.')
      const all = member.method === 8 ? await store.part(io, member) : null
      const buf = all ? all.subarray(at, at + n) : await store.part(io, member, at, n)
      const entry = { index: view(h.crc ? checked(buf) : buf), all, size: all?.length || n }
      while (cache.size > 0 && (cache.size >= 512 || size + entry.size > 24 * 1024 ** 2)) {
        const first = cache.keys().next().value
        size -= cache.get(first).size
        cache.delete(first)
      }
      cache.set(member, entry)
      size += entry.size
      return entry
    }
    return async (key, index) => {
      const member = store.members.get(key)
      if (!member) return
      if (!l.shard) {
        check(member.size <= maxBytes + 65536, 'Choose smaller Zarr chunks.')
        return store.part(io, member)
      }
      const h = l.shard,
        entry = cache.get(member) || (await loadShard(member))
      const start = entry.index.getBigUint64(index * 16, h.little)
      const n = entry.index.getBigUint64(index * 16 + 8, h.little)
      if (start === 0xffffffffffffffffn && start === n) return
      const pos = Number(start),
        len = Number(n)
      check(
        Number.isSafeInteger(pos) &&
          len > 0 &&
          len <= maxBytes + 65536 &&
          pos >= (h.start ? h.indexSize : 0) &&
          pos + len <= member.size - (h.start ? 0 : h.indexSize),
        'A chunk points outside its Zarr shard.',
      )
      return entry.all ? entry.all.subarray(pos, pos + len) : store.part(io, member, pos, len)
    }
  }
  function worker(l, io, decodeTiles, base64) {
    let pending = [],
      stored = 0
    async function finish() {
      if (!pending.length) return
      io.live()
      const result = await decodeTiles(
        { codec: l.compressor, size: l.expected, blocks: pending.map((t) => t.data) },
        io.signal,
      )
      io.live()
      check(
        Array.isArray(result?.blocks) && result.blocks.length === pending.length,
        'Missing decoded Zarr chunks.',
      )
      for (const [i, tile] of pending.entries()) {
        const text = result.blocks[i]
        check(typeof text === 'string' && text.length === 4 * Math.ceil(l.expected / 3))
        const bytes =
          typeof Uint8Array.fromBase64 === 'function'
            ? Uint8Array.fromBase64(text)
            : Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
        tile.write(bytes)
      }
      pending = []
      stored = 0
    }
    async function add(encoded, write) {
      check(
        typeof decodeTiles === 'function',
        'Use the built-in image worker for ' + l.compression + ' chunks.',
      )
      check(encoded.length > 0 && encoded.length <= maxBytes)
      if (
        pending.length >= 64 ||
        (pending.length + 1) * l.expected > maxBytes ||
        stored + encoded.length > maxBytes
      )
        await finish()
      io.reserve(l.expected)
      pending.push({ data: base64(encoded), write })
      stored += encoded.length
    }
    return { finish, add }
  }

  async function open(io, head, series, { types, base64, decodeTiles, folder }) {
    const store = await ZarrStore.open(io, folder)
    const { layouts, meta } = await ZarrMetadata.inspect(store, series, types)
    async function read(io, p, out, level) {
      const l = layouts[level],
        batch = worker(l, io, decodeTiles, base64),
        get = reader(store, l, io)
      const { groups, count } = partitions(p, l)
      let missing = 0,
        done = 0,
        blank
      const progress = () => {
        done++
        if (done === count || done % 32 === 0) io.progress(done, count)
      }
      io.progress(0, count)
      for (const q of chunks(groups)) {
        io.live()
        const { key, index } = address(l, q)
        const id = io.tiles ? level + ':' + key + ':' + index : ''
        const cached = io.tiles?.get(id)
        if (cached) {
          copy(p, l, q, cached, out)
          progress()
          continue
        }
        const raw = await get(key, index)
        if (!raw) {
          if (!blank) {
            const sample = fill(l)
            if (sample.every((x) => x === 0)) blank = true
            else {
              io.reserve(l.expected)
              blank = new Uint8Array(l.expected)
              blank.set(sample)
              for (let n = sample.length; n < blank.length; n *= 2) blank.copyWithin(n, 0, n)
            }
          }
          if (blank !== true) copy(p, l, q, blank, out)
          if (++missing % 4096 === 0) await new Promise((r) => setTimeout(r, 0))
          progress()
          continue
        }
        const bytes = l.crc ? checked(raw) : raw
        const write = (src) => {
          io.live()
          const data = restore(l, src)
          copy(p, l, q, data, out)
          if (io.tiles && data.byteLength <= 16 * 1024 ** 2)
            io.tiles.store(id, data.buffer.byteLength > data.length ? data.slice() : data)
          progress()
        }
        if (l.compressor === 'raw') write(bytes)
        else if (l.compressor === 'zlib' || l.compressor === 'gzip')
          write(await inflate(bytes, l.compressor === 'gzip' ? 'gzip' : 'deflate', l.expected, io))
        else await batch.add(bytes, write)
      }
      await batch.finish()
      if (count !== missing) io.log.codecs?.add(l.compression)
      io.log.chunks = { read: count - missing, filled: missing }
    }
    return { ...meta, read }
  }
  return { open }
})()
