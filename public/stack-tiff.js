// Seekable classic TIFF and BigTIFF. Index the IFD chain without decoding
// pixels. Read only the selected strip/tile entries, even for large slides.
const StackTiff = (() => {
  const codecs = {
    1: 'Uncompressed',
    5: 'LZW',
    7: 'JPEG',
    8: 'Deflate',
    32946: 'Deflate',
    32773: 'PackBits',
    34712: 'JPEG 2000',
    34925: 'LZMA',
    34926: 'Zstandard',
    50000: 'Zstandard',
    50001: 'WebP',
  }
  const widths = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 16: 8 }
  const known = new Set([
    254, 256, 257, 258, 259, 262, 266, 270, 273, 274, 277, 278, 279, 282, 283, 284, 296, 317, 320, 322, 323,
    324, 325, 338, 339, 347, 32997, 32998,
  ])
  async function index(io, head, { check, view, mb }) {
    const header = view(head),
      le = head[0] === 73,
      id = header.getUint16(2, le),
      big = id === 43
    check(
      (id === 42 || big) &&
        (!big || (head.length === 16 && header.getUint16(4, le) === 8 && header.getUint16(6, le) === 0)),
      'Choose a classic TIFF or BigTIFF file.',
    )
    const offsetWidth = big ? 8 : 4,
      entryWidth = big ? 20 : 12,
      countWidth = big ? 8 : 2
    function number(data, pos, width) {
      const value =
        width === 1
          ? data.getUint8(pos)
          : width === 2
            ? data.getUint16(pos, le)
            : width === 4
              ? data.getUint32(pos, le)
              : Number(data.getBigUint64(pos, le))
      check(Number.isSafeInteger(value), 'A TIFF index is too large to address exactly.')
      return value
    }
    const chain = [],
      visited = new Set()
    let last = -1,
      cache = null,
      start = -1
    async function read(pos, length) {
      // Some writers store an uninterrupted array of directories after
      // all pixel data. Coalesce only when positions confirm adjacency.
      if (cache && pos >= start && pos + length <= start + cache.length)
        return view(cache.subarray(pos - start, pos - start + length))
      if (pos === last && io.size - pos >= 8192) {
        start = pos
        cache = await io.bytes(pos, Math.min(io.size - pos, 32768))
        return view(cache.subarray(0, length))
      }
      return view(await io.bytes(pos, length))
    }
    let pointer = number(header, big ? 8 : 4, offsetWidth)
    while (pointer !== 0) {
      check(
        !visited.has(pointer) && pointer >= (big ? 16 : 8),
        'The stack directory contains a cycle or invalid offset.',
      )
      check(chain.length < 262144, 'Choose up to 262,144 TIFF directories.')
      visited.add(pointer)
      const n = number(await read(pointer, countWidth), 0, countWidth)
      check(n > 0 && n <= 4096, 'Invalid number of fields in a TIFF directory.')
      const offset = pointer + countWidth
      chain.push({ offset, n })
      const end = offset + n * entryWidth
      pointer = number(await read(end, offsetWidth), 0, offsetWidth)
      last = end + offsetWidth
      if (chain.length % 256 === 0) io.progress(chain.length)
    }
    check(chain.length, 'This TIFF has no image directories.')
    async function directory(io, page, child = null) {
      check(chain[page], 'A requested TIFF plane is missing.')
      let { offset, n } = chain[page]
      if (child !== null) {
        check(child >= (big ? 16 : 8) && !visited.has(child), 'Invalid TIFF overview offset.')
        n = number(view(await io.bytes(child, countWidth)), 0, countWidth)
        check(n > 0 && n <= 4096, 'Invalid number of fields in a TIFF overview.')
        offset = child + countWidth
      }
      const raw = await io.bytes(offset, n * entryWidth),
        data = view(raw)
      const tags = new Map()
      let sub = -1
      for (let pos = 0; pos < raw.length; pos += entryWidth) {
        const id = data.getUint16(pos, le)
        if (id === 330) {
          // Parse optional SubIFDs separately. An invalid overview must
          // not prevent the user from reading the full-size image.
          sub = sub === -1 ? pos : -2
          continue
        }
        if (!known.has(id) || (id === 254 && child === null) || (id === 270 && tags.has(id))) continue
        check(!tags.has(id), 'A TIFF directory contains duplicate fields.')
        const kind = data.getUint16(pos + 2, le),
          count = number(data, pos + 4, offsetWidth)
        const width = widths[kind]
        check(width && count > 0 && count <= 0x7fffffff, 'This TIFF uses unsupported fields or empty tags.')
        const length = width * count
        const slot = pos + 4 + offsetWidth
        const inline = length <= offsetWidth
        const at = inline ? slot : number(data, slot, offsetWidth)
        if (!inline) io.bounds(at, length)
        let first = -1,
          window = null
        async function get(i = 0) {
          check(
            i >= 0 && i < count && kind !== 2 && kind !== 5 && kind !== 7,
            'The TIFF index has an invalid value or data type.',
          )
          if (inline) return number(data, at + i * width, width)
          if (window && i >= first && (i - first + 1) * width <= window.byteLength)
            return number(window, (i - first) * width, width)
          first = i
          window = view(await io.bytes(at + i * width, Math.min(4096, (count - i) * width)))
          return number(window, 0, width)
        }
        async function bytes(limit) {
          check(length <= limit, 'TIFF description or field is too long.')
          return inline ? raw.subarray(at, at + length) : io.bytes(at, length)
        }
        tags.set(id, { kind, count, get, bytes })
      }
      async function children() {
        if (sub === -1) return []
        check(sub >= 0 && child === null, 'Invalid TIFF overview directory.')
        const kind = data.getUint16(sub + 2, le)
        const width = kind === 4 || kind === 13 ? 4 : big && (kind === 16 || kind === 18) ? 8 : 0
        const count = number(data, sub + 4, offsetWidth)
        check(width && count > 0 && count <= 32, 'Choose a TIFF with up to 32 stored overview levels.')
        const slot = sub + 4 + offsetWidth,
          length = count * width
        const list =
          length <= offsetWidth
            ? view(raw.subarray(slot, slot + length))
            : view(await io.bytes(number(data, slot, offsetWidth), length))
        const offsets = Array.from({ length: count }, (_, i) => number(list, i * width, width))
        check(
          new Set(offsets).size === count && offsets.every((p) => p >= (big ? 16 : 8) && !visited.has(p)),
          'An overview offset is missing or repeated.',
        )
        return offsets
      }
      async function description() {
        const entry = tags.get(270)
        if (!entry || entry.kind !== 2) return ''
        const buf = await entry.bytes(8 * mb)
        let text = new TextDecoder().decode(buf)
        if (text.includes('\ufffd') && !text.includes('<OME')) text = new TextDecoder('latin1').decode(buf)
        return text.replace(/\0+$/, '').trim()
      }
      async function layout() {
        async function scalar(key, fallback = 0) {
          const tag = tags.get(key)
          if (!tag) return fallback
          check(tag.count === 1, 'Expected a single TIFF field value.')
          return tag.get()
        }
        async function rational(id) {
          const tag = tags.get(id)
          if (!tag || tag.kind !== 5 || tag.count !== 1) return 0
          const v = view(await tag.bytes(8))
          return v.getUint32(0, le) / v.getUint32(4, le)
        }
        const x = await scalar(256),
          y = await scalar(257),
          samples = await scalar(277, 1)
        check(
          x > 0 && y > 0 && Math.max(x, y) <= 2147483647 && samples > 0 && samples <= 96,
          'Check TIFF dimensions and samples per pixel.',
        )
        async function same(key, fallback) {
          const tag = tags.get(key)
          if (!tag) return fallback
          check(tag.count === 1 || tag.count === samples, 'Unexpected number of TIFF channel fields.')
          const first = await tag.get()
          for (let i = 1; i < tag.count; i++)
            check((await tag.get(i)) === first, 'Choose a TIFF with the same format in every channel.')
          return first
        }
        const bits = await same(258, 1),
          format = await same(339, 1),
          size = Math.ceil(bits / 8),
          packed = bits !== size * 8,
          fill = await scalar(266, 1)
        const type = (format === 3 ? 'float' : format === 2 ? 'int' : 'uint') + size * 8
        check(
          (format === 3 && [32, 64].includes(bits)) ||
            ([1, 2, 4].includes(format) && ((bits >= 1 && bits <= 16) || bits === 32)),
          'Open a 1–16 or 32-bit integer or 32 or 64-bit float TIFF.',
        )
        const compression = await scalar(259, 1),
          photo = await scalar(262, 1)
        const predictor = await scalar(317, 1),
          planar = await scalar(284, 1),
          orientation = await scalar(274, 1)
        check(
          codecs[compression],
          'Use uncompressed, LZW, Deflate, PackBits, Zstandard, LZMA, JPEG, JPEG 2000 or WebP TIFF data.',
        )
        check(
          ([0, 1, 2].includes(photo) && (photo !== 2 || samples >= 3)) ||
            (photo === 3 && bits <= 8 && samples === 1 && format === 1) ||
            (photo === 4 && bits === 1 && samples === 1 && format === 1) ||
            (photo === 6 && compression === 7 && samples === 3 && planar === 1),
          'Choose grayscale, RGB, a one-bit mask or a palette TIFF with up to 256 colors.',
        )
        check(
          [1, 2].includes(planar) &&
            orientation >= 1 &&
            orientation <= 8 &&
            (fill === 1 || (fill === 2 && bits === 1 && compression === 1)),
          'Unsupported TIFF orientation, fill order or layout.',
        )
        check(
          (await scalar(32997, 1)) === 1 && (await scalar(32998, 1)) === 1,
          'Choose a stack with separate 2D TIFF pages.',
        )
        check(
          predictor === 1 ||
            (compression !== 1 && ((predictor === 2 && format !== 3) || (predictor === 3 && format === 3))),
          'Unsupported TIFF predictor.',
        )
        // Keep every 16-bit colormap entry, even when two colors look
        // identical in the 8-bit display. Never substitute colors for data.
        let palette
        if (photo === 3) {
          const tag = tags.get(320),
            count = 2 ** bits
          check(
            tag?.kind === 3 && tag.count === 3 * count && ![7, 34712, 50001].includes(compression),
            'Check the indexed TIFF palette, sample precision and compression.',
          )
          const entries = view(await tag.bytes(1536))
          palette = ''
          for (let i = 0; i < count; i++)
            for (let k = 0; k < 3; k++)
              palette += entries
                .getUint16(2 * (i + k * count), le)
                .toString(16)
                .padStart(4, '0')
        }
        if (packed)
          check(
            predictor === 1 && ![7, 34712, 50001].includes(compression),
            'Choose packed samples without a predictor or image compression.',
          )
        const colors = planar === 2 ? 1 : samples
        if ([7, 34712, 50001].includes(compression))
          check(predictor === 1, 'Image-compressed tiles cannot use a separate TIFF predictor.')
        let tables
        if (compression === 7) {
          check(
            type === 'uint8' && (colors === 1 || (colors === 3 && [2, 6].includes(photo))),
            'Choose an 8-bit grayscale or color JPEG TIFF.',
          )
          const tag = tags.get(347)
          if (tag) {
            check([1, 7].includes(tag.kind), 'Check the TIFF JPEG tables.')
            tables = await tag.bytes(mb)
          }
        }
        if (compression === 34712)
          check(
            ['uint8', 'int8', 'uint16', 'int16'].includes(type) && [1, 3, 4].includes(colors),
            'Use grayscale, RGB or RGBA JPEG 2000 tiles with 8- or 16-bit integers.',
          )
        if (compression === 50001)
          check(
            type === 'uint8' && photo === 2 && [3, 4].includes(colors),
            'Use color WebP tiles with three or four components.',
          )
        const tiled = tags.has(324)
        const w = tiled ? await scalar(322) : x,
          h = tiled ? await scalar(323) : Math.min(y, await scalar(278, y))
        check(w > 0 && h > 0 && Math.max(w, h) <= 2147483647, 'Choose a valid strip or tile size.')
        const columns = Math.ceil(x / w),
          rows = Math.ceil(y / h),
          chunks = rows * columns
        const offsets = tags.get(tiled ? 324 : 273),
          lengths = tags.get(tiled ? 325 : 279)
        const needed = chunks * (planar === 2 ? samples : 1)
        check(
          offsets && lengths && offsets.count === needed && lengths.count === needed,
          'Missing TIFF strip or tile offsets or byte counts.',
        )
        const resolution = { x: await rational(282), y: await rational(283), unit: await scalar(296, 1) }
        return {
          x,
          y,
          samples,
          type,
          size,
          bits,
          packed,
          palette,
          fill,
          compression,
          tables,
          cacheKey: offset,
          photo,
          predictor,
          planar,
          orientation,
          tiled,
          w,
          h,
          columns,
          rows,
          chunks,
          offsets,
          lengths,
          resolution,
          subfile: await scalar(254, null),
          le,
        }
      }
      return { description, layout, children }
    }
    return { directory, le, big, n: chain.length }
  }
  function direction(plane, p) {
    const { x, y, orientation: o } = plane,
      s = p.shape
    function axis(k, limit, reverse) {
      const [a, , step] = p.ranges[k],
        n = s[k],
        stride = k === 'x' ? 1 : s.x
      const start = reverse ? limit - 1 - a - (n - 1) * step : a
      return { start, n, step, stride: reverse ? -stride : stride, offset: reverse ? (n - 1) * stride : 0 }
    }
    return [
      axis(o >= 5 ? 'y' : 'x', x, [2, 3, 7, 8].includes(o)),
      axis(o >= 5 ? 'x' : 'y', y, [3, 4, 6, 7].includes(o)),
    ]
  }
  function* spans(axis, width) {
    const { start, step, n } = axis
    for (let i = 0; i < n;) {
      const first = start + i * step,
        block = Math.floor(first / width)
      const length = Math.min(n - i, Math.ceil(((block + 1) * width - first) / step))
      yield { block, i, first: first - block * width, length }
      i += length
    }
  }
  // Pixels narrower than a byte or crossing a byte boundary are stored
  // high bit first, with padding at the end of each scanline. Unpack only
  // requested samples. Large uncompressed rows stay on disk outside the crop.
  async function packedRows(io, plane, bx, by, u, v, out, channels, offset, row, decoded, mb) {
    const { bits, size, le, planar, samples, type, fill } = plane
    const pixel = bits * (planar === 1 ? samples : 1)
    const delta = u.step * pixel
    const group = decoded ? bx.length : Math.max(1, Math.floor((4 * mb * 8) / delta))
    const sign = type.startsWith('int') ? 1 << (bits - 1) : 0
    const mask = (1 << bits) - 1
    const skip = v.step * row
    for (let j = 0; j < bx.length; j += group) {
      const n = Math.min(group, bx.length - j)
      const first = (bx.first + j * u.step) * pixel
      const start = Math.floor(first / 8)
      const span = Math.ceil((first + (n - 1) * delta + pixel) / 8) - start
      const local = by.first * row + start
      function copy(k, data, position) {
        const index = (by.i + k) * v.stride + v.offset + (bx.i + j) * u.stride + u.offset
        for (const { sample, dest } of channels) {
          let at = (first % 8) + (planar === 1 ? sample * bits : 0)
          let to = dest + index * size
          for (let i = 0; i < n; i++, at += delta, to += u.stride * size) {
            const b = position + Math.floor(at / 8),
              bit = at % 8
            const stop = bit + bits
            let code = data[b]
            if (fill === 2) code = (code >> bit) & 1
            else if (stop <= 8) code = (code >> (8 - stop)) & mask
            else if (stop <= 16) code = (((code << 8) | data[b + 1]) >> (16 - stop)) & mask
            else code = (((code << 16) | (data[b + 1] << 8) | data[b + 2]) >> (24 - stop)) & mask
            const value = (code ^ sign) - sign
            if (size === 1) out[to] = value
            else {
              out[to + (le ? 0 : 1)] = value
              out[to + (le ? 1 : 0)] = value >> 8
            }
          }
        }
      }
      if (decoded) for (let k = 0; k < by.length; k++) copy(k, decoded, local + k * skip)
      else await io.rows(offset + local, by.length, skip, span, copy)
    }
  }
  async function pixels(io, p, out, plane, channels, shift, utils) {
    const { check, mb } = utils
    const { x, y, size, w, h, samples, planar, columns, chunks, tiled, offsets, lengths, compression } =
      plane
    const stride = planar === 1 ? samples : 1,
      pixelSize = stride * size
    const [u, v] = direction(plane, p)
    const row = Math.ceil((w * plane.bits * stride) / 8)
    // Lossless compression sees the packed bytes, including row padding.
    const storage =
      plane.packed || plane.palette ? { ...plane, type: 'uint8', w: row, size: 1, photo: 1 } : plane
    const storedChannels = plane.packed ? 1 : stride
    const queue = StackCompression.batch(io, storage, storedChannels, utils)
    for (const by of spans(v, h))
      for (const bx of spans(u, w)) {
        const block = by.block * columns + bx.block + (planar === 2 ? channels[0].sample * chunks : 0)
        const start = await offsets.get(block),
          length = await lengths.get(block)
        const height = tiled ? h : Math.min(y - by.block * h, h)
        const expected = height * row
        check(Number.isSafeInteger(expected) && expected > 0, 'A TIFF block is too large to address.')
        const offset = start + shift
        if (!start && !length && shift === 0) continue // TIFF sparse block, implicit zeros
        check(start > 0 && length > 0, 'The selected strip or tile is missing.')
        io.bounds(offset, length)
        async function write(decoded) {
          if (!decoded) check(length >= expected, 'The requested block ends before its last pixel.')
          if (plane.packed)
            return packedRows(io, plane, bx, by, u, v, out, channels, offset, row, decoded, mb)
          const delta = u.step * pixelSize
          const group = decoded ? bx.length : Math.max(1, Math.floor((4 * mb) / delta))
          for (let j = 0; j < bx.length; j += group) {
            const n = Math.min(group, bx.length - j)
            const span = (n - 1) * delta + pixelSize,
              skip = row * v.step
            const local = by.first * row + (bx.first + j * u.step) * pixelSize
            function copy(k, source, position) {
              const index = (by.i + k) * v.stride + v.offset + (bx.i + j) * u.stride + u.offset
              for (const { sample, dest } of channels) {
                let from = position + (planar === 1 ? sample * size : 0),
                  to = dest + index * size
                if (stride === 1 && u.stride === 1 && u.step === 1) {
                  out.set(source.subarray(from, from + n * size), to)
                } else {
                  for (let i = 0; i < n; i++, from += delta, to += u.stride * size) {
                    for (let b = 0; b < size; b++) out[to + b] = source[from + b]
                  }
                }
              }
            }
            if (decoded) for (let k = 0; k < by.length; k++) copy(k, decoded, local + k * skip)
            else await io.rows(offset + local, by.length, skip, span, copy)
          }
        }
        if (queue) await queue.add(offset, length, height, write)
        else
          await write(
            compression === 1
              ? null
              : await StackCompression.block(
                  io,
                  storage,
                  offset,
                  length,
                  storedChannels,
                  storage.w,
                  height,
                ),
          )
      }
    await queue?.flush()
  }

  async function open(io, head, series, utils) {
    const { check, at } = utils
    const dir = await index(io, head, utils)
    const first = await dir.directory(io, 0)
    const text = await first.description()
    const ome = /<(?:[\w.-]+:)?OME(?:\s|>)/.test(text)
    let model,
      base,
      root = first
    if (ome) {
      model = StackTags.parseOME(text, series, dir.n, utils)
      const start = model.page(0, 0, 0)
      if (start) root = await dir.directory(io, start)
      base = await root.layout()
    } else {
      check(series === 0, 'This stack has one series.')
      base = await first.layout()
      model = StackTags.generic(text, base, dir.n, dir.big, check)
    }
    const { info, page, virtual, samples } = model
    const { shape, calibration, notes } = info
    check(
      shape.x === base.x && shape.y === base.y && samples === base.samples,
      'The plane dimensions disagree with the series metadata.',
    )
    const { size, type, photo, orientation } = base
    let planeBytes = 0
    if (virtual) {
      check(
        base.compression === 1 && base.planar === 1 && !base.tiled,
        'A single-directory stack requires contiguous, uncompressed image planes.',
      )
      const bytesPerRow = Math.ceil((base.x * samples * base.bits) / 8)
      planeBytes = bytesPerRow * base.y
      const first = await base.offsets.get()
      check(first > 0 && base.chunks <= 262144, 'Check the first stack offset and number of strips.')
      for (let i = 0; i < base.chunks; i++) {
        const span = Math.min(base.h, base.y - i * base.h) * bytesPerRow
        check(
          (await base.offsets.get(i)) === first + base.h * bytesPerRow * i &&
            (await base.lengths.get(i)) === span,
          'This single-directory stack has gaps between strips.',
        )
      }
      io.bounds(first, ((planeBytes * shape.c) / samples) * shape.z * shape.t)
      notes.push('One directory describes a contiguous sequence of planes.')
    }
    if (orientation >= 5) {
      ;[shape.x, shape.y] = [shape.y, shape.x]
      if (calibration.pixel_width)
        [calibration.pixel_width, calibration.pixel_height] = [
          calibration.pixel_height,
          calibration.pixel_width,
        ]
    }
    if (base.packed)
      notes.push(
        'Packed ' + base.bits + '-bit samples open as ' + type + ' without rescaling their values.',
      )
    if (photo === 3)
      notes.push('The palette controls display colors. Measurements use the original index values.')
    if (photo === 4) notes.push('This is a transparency mask. Zero means transparent and one means opaque.')
    if (orientation !== 1) notes.push('The preview and ranges follow the TIFF display orientation.')
    if (photo === 2 && shape.c === 4) notes.push('The fourth sample is retained as a separate channel.')
    if (photo === 0) notes.push('White is zero. Display colors are inverted. Pixel values are unchanged.')
    if (['int8', 'int16', 'int32', 'uint32', 'float64'].includes(type))
      notes.push('The selected source keeps the original values. Processing uses 32-bit floating point.')
    const levels = [],
      extra = new Map(),
      palettes = new Map()
    function addLevel(index, plane) {
      const cautions = []
      if ([7, 34712, 50001].includes(plane.compression))
        cautions.push(
          codecs[plane.compression] +
            ' can use lossy compression. Pixel values may differ from the original measurements.',
        )
      if (plane.photo === 6) cautions.push('JPEG color samples are decoded as red, green and blue.')
      extra.set(index, cautions)
      if (plane.palette) palettes.set(index, plane.palette)
      const { x, y, compression, tiled } = plane
      levels.push({
        index,
        x: orientation >= 5 ? y : x,
        y: orientation >= 5 ? x : y,
        compression: codecs[compression],
        tiled,
      })
    }
    function compatible(plane) {
      return (
        ['type', 'bits', 'samples', 'orientation'].every((k) => plane[k] === base[k]) &&
        (plane.photo === photo || ([2, 6].includes(photo) && [2, 6].includes(plane.photo)))
      )
    }
    async function overview(io, id, offset) {
      const plane = await (await dir.directory(io, id, offset)).layout()
      const { x, y, subfile } = plane
      check(
        compatible(plane) &&
          (subfile === null ? ome : subfile === 1 || subfile === 3) &&
          x <= base.x &&
          y <= base.y &&
          (x < base.x || y < base.y) &&
          Math.abs(x * base.y - y * base.x) <= base.x + base.y,
        'A TIFF overview does not match the main plane.',
      )
      return plane
    }
    addLevel(0, base)
    const primary = page(0, 0, 0)
    let roots = []
    if (!virtual) {
      try {
        roots = await root.children()
      } catch {
        io.live()
        notes.push('The overview index is invalid. The original size is still available.')
      }
      let previous = base
      for (let i = 0; i < roots.length; i++) {
        try {
          const plane = await overview(io, primary, roots[i])
          check(
            plane.x <= previous.x &&
              plane.y <= previous.y &&
              (plane.x < previous.x || plane.y < previous.y),
            'Overview sizes must decrease.',
          )
          addLevel(i + 1, plane)
          previous = plane
        } catch {
          io.live()
          notes.push('Skipped stored level ' + (i + 1) + '. Its size, format or directory is incompatible.')
        }
      }
    }
    async function read(io, p, out, level = 0) {
      const target = levels.find((item) => item.index === level)
      check(target, 'Choose an available TIFF resolution.')
      const seen = new Map(roots.map((offset) => [offset, primary]))
      const { ranges: r, shape: s } = p,
        planeSize = s.x * s.y * size
      let done = 0
      const total = s.c * s.t * s.z
      for (let t = 0; t < s.t; t++)
        for (let z = 0; z < s.z; z++) {
          const groups = new Map()
          for (let c = 0; c < s.c; c++) {
            const channel = at(r.c, c),
              id = page(at(r.z, z), channel, at(r.t, t))
            if (!groups.has(id)) groups.set(id, [])
            groups.get(id).push({ sample: channel % samples, dest: ((t * s.z + z) * s.c + c) * planeSize })
          }
          for (const [id, channels] of groups) {
            const parent = await dir.directory(io, virtual ? 0 : id)
            let selected = await parent.layout()
            check(
              compatible(selected) && selected.x === base.x && selected.y === base.y,
              'Selected TIFF pages use different sizes, orientations or pixel types. Choose a matching range.',
            )
            if (level) {
              const offsets = await parent.children()
              const ptr = offsets[level - 1]
              check(
                ptr && (!seen.has(ptr) || seen.get(ptr) === id),
                'A selected plane has no distinct overview at this level. Choose the original resolution or a smaller plane range.',
              )
              seen.set(ptr, id)
              selected = await overview(io, id, ptr)
              check(
                (orientation >= 5 ? selected.y : selected.x) === target.x &&
                  (orientation >= 5 ? selected.x : selected.y) === target.y,
                'The selected planes have inconsistent overview sizes. Choose the original resolution or a smaller plane range.',
              )
            }
            if (selected.palette) {
              check(
                !io.log.palette16 || selected.palette === io.log.palette16,
                'This range uses different TIFF palettes. Open matching planes together.',
              )
              io.log.palette16 = selected.palette
            }
            io.log.codecs?.add(codecs[selected.compression])
            if (selected.planar === 1) await pixels(io, p, out, selected, channels, id * planeBytes, utils)
            else
              for (const channel of channels)
                await pixels(io, p, out, selected, [channel], id * planeBytes, utils)
            done += channels.length
            io.progress(done, total)
          }
        }
    }
    return {
      ...info,
      type,
      endian: dir.le ? 'little' : 'big',
      rgb: [2, 6].includes(photo) && shape.c === 3 && type === 'uint8' && !base.packed,
      ...(base.packed ? { sampleBits: base.bits } : {}),
      inverted: photo === 0,
      big: dir.big,
      ...(levels.length > 1 ? { levels } : {}),
      levelInfo: (level) => ({
        notes: [...notes, ...extra.get(level)],
        ...(palettes.has(level) ? { palette16: palettes.get(level), paletteSize: 2 ** base.bits } : {}),
      }),
      compression: codecs[base.compression],
      tiled: base.tiled,
      read,
    }
  }
  return { open }
})()
