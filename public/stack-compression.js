// Decode one selected TIFF strip or tile into a bounded destination. None
// of these codecs may allocate using lengths from the compressed stream.
const StackCompression = (() => {
  function invalid() {
    throw Error('A compressed TIFF block is missing, damaged or has the wrong length.')
  }
  function unpack(source, out) {
    let pos = 0,
      write = 0
    while (pos < source.length) {
      const flag = source[pos++]
      if (flag === 128) continue
      const length = flag < 128 ? flag + 1 : 257 - flag
      if (write + length > out.length || pos >= source.length) invalid()
      if (flag < 128) {
        if (pos + length > source.length) invalid()
        out.set(source.subarray(pos, pos + length), write)
        pos += length
      } else out.fill(source[pos++], write, write + length)
      write += length
    }
    if (write !== out.length) invalid()
  }
  function lzw(source, out) {
    const prefix = new Uint16Array(4096),
      suffix = new Uint8Array(4096),
      word = new Uint8Array(4096)
    let bits = 9,
      next = 258,
      previous = -1,
      first = 0,
      pos = 0,
      write = 0,
      buf = 0,
      used = 0,
      reset = false
    while (true) {
      while (used < bits) {
        if (pos >= source.length) invalid()
        buf = (buf << 8) | source[pos++]
        used += 8
      }
      used -= bits
      const code = (buf >>> used) & ((1 << bits) - 1)
      if (code === 256) {
        next = 258
        bits = 9
        previous = -1
        reset = true
        continue
      }
      if (code === 257) break
      if (!reset || code > next || (previous < 0 && code >= 256)) invalid()
      let length = 0,
        current = code
      if (code === next) {
        word[length++] = first
        current = previous
      }
      while (current >= 258) {
        if (length >= 4095 || current >= next) invalid()
        word[length++] = suffix[current]
        current = prefix[current]
      }
      if (current > 255 || length + write >= out.length) invalid()
      first = current
      out[write++] = first
      while (length) out[write++] = word[--length]
      if (previous >= 0 && next < 4096) {
        prefix[next] = previous
        suffix[next++] = first
        // TIFF switches bit widths one entry early.
        if (bits < 12 && next === (1 << bits) - 1) bits++
      }
      previous = code
    }
    if (write !== out.length) invalid()
  }
  async function inflate(source, out, io) {
    const stream = new Blob([source]).stream().pipeThrough(new DecompressionStream('deflate')).getReader()
    let pos = 0,
      done = false
    try {
      while (!done) {
        io.live()
        const result = await stream.read()
        if (result.done) {
          done = true
          break
        }
        if (pos + result.value.length > out.length) invalid()
        out.set(result.value, pos)
        pos += result.value.length
      }
    } catch (e) {
      if (e.name === 'AbortError') throw e
      invalid()
    } finally {
      if (!done) await stream.cancel().catch(() => {})
    }
    if (pos !== out.length) invalid()
  }
  function restore(data, layout, stride, width) {
    const { size, predictor, le } = layout
    const row = width * stride * size
    if (predictor === 2) {
      const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
      const delta = stride * size
      for (let y = 0; y < data.length; y += row)
        for (let i = y + delta; i < y + row; i += size) {
          if (size === 1) data[i] += data[i - delta]
          else if (size === 2) view.setUint16(i, view.getUint16(i, le) + view.getUint16(i - delta, le), le)
          else view.setUint32(i, view.getUint32(i, le) + view.getUint32(i - delta, le), le)
        }
    } else if (predictor === 3) {
      // Floating point bytes are grouped by significance, most significant
      // first. The differences carry across byte groups within a row.
      const saved = new Uint8Array(row),
        n = width * stride
      for (let y = 0; y < data.length; y += row) {
        saved.set(data.subarray(y, y + row))
        for (let i = stride; i < row; i++) saved[i] += saved[i - stride]
        for (let k = 0; k < size; k++) {
          const base = (le ? size - 1 - k : k) * n
          for (let i = 0; i < n; i++) data[y + i * size + k] = saved[base + i]
        }
      }
    }
  }
  async function block(io, layout, offset, length, stride, width, height) {
    const expected = width * height * stride * layout.size
    io.reserve(expected)
    io.live()
    const key = io.tiles
      ? [offset, length, layout.compression, layout.predictor, layout.size, stride, width, height].join('/')
      : ''
    const saved = io.tiles?.get(key)
    if (saved) return saved
    const source = await io.bytes(offset, length)
    const out = new Uint8Array(expected)
    if (layout.compression === 32773) unpack(source, out)
    else if (layout.compression === 5) lzw(source, out)
    else await inflate(source, out, io)
    restore(out, layout, stride, width)
    io.tiles?.store(key, out)
    return out
  }
  // Decode neighboring positions in a single trip to the app's local image
  // worker. The reader sends only the selected chunks and their shared tables.
  function batch(io, layout, stride, { check, mb, decodeTiles, base64 }) {
    const codec = layout.compression
    if (![7, 34712, 34925, 34926, 50000, 50001].includes(codec)) return null
    check(
      typeof decodeTiles === 'function',
      'The built-in image worker is required to read these TIFF tiles.',
    )
    const { w, type, size, photo, predictor, le, cacheKey } = layout
    const tables = layout.tables ? base64(layout.tables) : null
    let pending = [],
      stored = 0,
      expanded = 0
    async function flush() {
      if (!pending.length) return
      io.live()
      const decoded = await decodeTiles(
        {
          codec,
          type,
          photo,
          width: w,
          channels: stride,
          little: le,
          ...(tables ? { tables } : {}),
          blocks: pending.map(({ data, height }) => ({ data, height })),
        },
        io.signal,
      )
      io.live()
      check(
        Array.isArray(decoded?.blocks) && decoded.blocks.length === pending.length,
        'Missing decoded TIFF tiles.',
      )
      for (const [i, tile] of pending.entries()) {
        const { height, key, expected, write } = tile
        const data = decoded.blocks[i]
        check(
          typeof data === 'string' && data.length === 4 * Math.ceil(expected / 3),
          'Incomplete TIFF tile data.',
        )
        const out =
          typeof Uint8Array.fromBase64 === 'function'
            ? Uint8Array.fromBase64(data)
            : Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
        check(out.length === expected, 'The decoded tile has an unexpected length.')
        restore(out, layout, stride, w)
        io.tiles?.store(key, out)
        await write(out)
      }
      pending = []
      stored = expanded = 0
    }
    async function add(offset, length, height, write) {
      const expected = w * height * size * stride
      io.reserve(expected)
      io.live()
      check(
        length <= 32 * mb && expected <= 32 * mb,
        'Open a TIFF with compressed strips or tiles up to 32 MiB each.',
      )
      const key = io.tiles
        ? [offset, length, codec, cacheKey, photo, predictor, type, stride, w, height].join('/')
        : ''
      const saved = io.tiles?.get(key)
      if (saved) return write(saved)
      if (pending.length >= 64 || stored + length > 4 * mb || expanded + expected > 6 * mb) await flush()
      const data = base64(await io.bytes(offset, length))
      pending.push({ data, height, key, expected, write })
      stored += length
      expanded += expected
    }
    return { add, flush }
  }
  return { block, batch }
})()
