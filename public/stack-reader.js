// Shared by the editor and MCP. A reader gets only the user's File, or
// a bounded byte-range function. It never accepts a path or a network URL.
const StackReader = (() => {
  const mb = 1024 ** 2,
    max = 64 * mb
  const axes = ['x', 'y', 'z', 'c', 't']
  const types = { uint8: 1, int8: 1, uint16: 2, int16: 2, uint32: 4, int32: 4, float32: 4, float64: 8 }
  const extensions = ['tif', 'tiff', 'map', 'mrc', 'mrcs', 'rec', 'ccp4', 'zarr', 'zip']
  const storeName = (name) => /(?:\.zarr(?:\.zip)?|\.ngff\.zip)$/i.test(name)
  const supports = (name) => extensions.includes(String(name).toLowerCase().split('.').at(-1))
  const check = (v, m) => {
    if (!v) throw Error(m)
  }
  const integers = (...values) => values.every(Number.isSafeInteger)
  const view = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  function rangeReader(source, { signal, onProgress } = {}, metadata = false) {
    let calls = 0,
      total = 0,
      expanded = 0,
      spent = Date.now()
    const size = source.size
    check(integers(size) && size > 0, 'Choose a nonempty stack file.')
    const read =
      typeof source.read === 'function'
        ? (start, len) => source.read(start, len)
        : async (start, len) => new Uint8Array(await source.slice(start, start + len).arrayBuffer())
    function live() {
      if (signal?.aborted) throw new DOMException('Reading cancelled.', 'AbortError')
    }
    function bounds(start, len) {
      check(
        integers(start, len, start + len) && start >= 0 && len > 0 && start + len <= size,
        'A stack offset or length is outside this file. Check for missing data.',
      )
    }
    async function bytes(start, len) {
      live()
      bounds(start, len)
      total += len
      check(
        len <= max && total <= (metadata ? 128 : 2048) * mb && ++calls <= 600000,
        metadata
          ? 'The stack index is too large to inspect.'
          : 'This range needs too many data blocks. Use a smaller region or fewer planes.',
      )
      if (Date.now() - spent >= 32) {
        await new Promise((resolve) => setTimeout(resolve, 0))
        spent = Date.now()
        live()
      }
      const result = await read(start, len)
      live()
      check(
        result instanceof Uint8Array && result.byteLength === len,
        'The file changed or a section could not be read.',
      )
      return result
    }
    function reserve(n) {
      expanded += n
      check(
        integers(n) && n > 0 && n <= max && expanded <= 2048 * mb,
        'The compressed blocks are too large. Select fewer planes or smaller tiles.',
      )
    }
    const progress = (current, count = 0) => {
      live()
      onProgress?.({ current, count, bytes: total, metadata })
    }
    // Group nearby scan lines, never the whole source plane. A tiny
    // rectangle in a very wide image stays a small read.
    async function rows(first, n, stride, span, copy) {
      bounds(first, (n - 1) * stride + span)
      check(
        integers(n, stride, span) && n > 0 && stride >= span && span <= max,
        'Choose fewer adjacent pixels in each row.',
      )
      const group = stride > Math.max(4096, span * 4) ? 1 : Math.max(1, Math.floor((2 * mb) / stride))
      for (let j = 0; j < n; j += group) {
        const m = Math.min(n - j, group)
        const buf = await bytes(first + j * stride, (m - 1) * stride + span)
        for (let i = 0; i < m; i++) copy(j + i, buf, i * stride)
      }
    }
    return { size, bytes, bounds, progress, live, reserve, rows, signal }
  }

  function range(v, n, axis) {
    let [a, b, s] = [0, n - 1, 1]
    if (v !== undefined) {
      if (Number.isSafeInteger(v)) a = b = v
      else {
        check(
          Array.isArray(v) && (v.length === 2 || v.length === 3),
          'Choose one index or [first, last, step] for ' + axis.toUpperCase() + '.',
        )
        ;[a, b, s = 1] = v
      }
    }
    check(
      integers(a, b, s) && a >= 0 && a <= b && b < n && s >= 1 && s <= n,
      'Check the ' + axis.toUpperCase() + ' range. Indices run from 0 to ' + (n - 1) + '.',
    )
    return [a, b, s]
  }
  function count([first, last, step]) {
    return 1 + Math.floor((last - first) / step)
  }
  function at([a, , s], i) {
    return a + i * s
  }
  const mib = (bytes) => +(bytes / mb).toFixed(2)
  function plan(stack, selection = {}, limit = max) {
    check(
      selection &&
        typeof selection === 'object' &&
        !Array.isArray(selection) &&
        Object.keys(selection).every((k) => axes.includes(k)),
      'Choose ranges on X, Y, Z, C or T.',
    )
    check(
      integers(limit) && limit > 0 && limit <= max,
      'There is no space left in this image. Open the range as a new image.',
    )
    const shape = {},
      ranges = {}
    for (const k of axes) {
      ranges[k] = range(selection[k], stack.shape[k], k)
      shape[k] = count(ranges[k])
    }
    const { x, y, z, c, t } = shape
    const bytes = x * y * z * c * t * types[stack.type]
    const issues = []
    if (bytes > limit || !Number.isSafeInteger(bytes))
      issues.push('Keep the selection within ' + mib(limit) + ' MiB.')
    if (x > 16384 || y > 16384 || x * y > 32000000)
      issues.push('Choose up to 32 megapixels and 16,384 px per side.')
    if (z * t > 4096) issues.push('Choose up to 4,096 planes across Z and time.')
    if (c > 96) issues.push('Select up to 96 channels.')
    const calibration = { ...stack.calibration }
    for (const [key, axis] of [
      ['pixel_width', 'x'],
      ['pixel_height', 'y'],
      ['pixel_depth', 'z'],
      ['frame_interval', 't'],
    ]) {
      if (calibration[key]) {
        calibration[key] *= ranges[axis][2]
        if (!Number.isFinite(calibration[key]) || calibration[key] > 1e12)
          issues.push('The selected step exceeds the calibration limit.')
      }
    }
    const names =
      stack.names && c <= 96
        ? Array.from(
            { length: c },
            (_, i) => stack.names[at(ranges.c, i)] || 'Channel ' + (at(ranges.c, i) + 1),
          )
        : undefined
    return {
      ranges,
      shape,
      bytes,
      limit,
      issues,
      fits: !issues.length,
      calibration,
      names,
      ...(stack.channelStyles && c <= 96
        ? { display: Array.from({ length: c }, (_, i) => stack.channelStyles[at(ranges.c, i)] || {}) }
        : {}),
      rgb: !!stack.rgb && c === 3,
    }
  }
  // An explicit choice in the editor. Never shrink an MCP selection implicitly.
  function fit(stack, selection = {}, limit = max, mode = 'sample') {
    const { ranges } = plan(stack, selection, limit)
    const stride = (k, n) => {
      ranges[k][2] = Math.min(stack.shape[k], Math.max(n, ranges[k][2]))
    }
    const shorten = (k, n) => {
      ranges[k][1] = Math.min(ranges[k][1], at(ranges[k], Math.max(1, n) - 1))
    }
    shorten('c', 96)
    for (let i = 0; i < 120; i++) {
      const p = plan(stack, ranges, limit)
      if (p.fits) return p.ranges
      const { x, y, z, c, t } = p.shape
      if (mode === 'first') {
        if (t > 1) shorten('t', Math.min(Math.floor(4096 / z), Math.floor((t * limit) / p.bytes)))
        else if (z > 1) shorten('z', Math.min(4096, Math.floor((z * limit) / p.bytes)))
        else if (x > 1 || y > 1) {
          const q = Math.min(1, Math.sqrt(Math.min(32000000 / (x * y), limit / p.bytes)))
          shorten('x', Math.min(16384, Math.floor(x * q)))
          shorten('y', Math.min(16384, Math.floor(y * q)))
        } else if (c > 1) shorten('c', Math.floor((c * limit) / p.bytes))
        else break
      } else {
        if (z * t > 4096 || (x <= 128 && y <= 128 && (z > 1 || t > 1))) {
          const k = z > t ? 'z' : 't'
          stride(k, ranges[k][2] * 2)
        } else if (x > 1 || y > 1) {
          for (const k of ['x', 'y']) if (p.shape[k] > 1) stride(k, ranges[k][2] * 2)
        } else if (c > 1) shorten('c', Math.floor((c * limit) / p.bytes))
        else break
      }
    }
    throw Error('There is too little space for this selection. Open a new range or use fewer channels.')
  }

  // Resolution changes reuse one index. Keep the range access function
  // private even when the caller serializes the public level descriptions.
  const scopes = new WeakMap()
  function atLevel(stack, level) {
    const resolver = scopes.get(stack)
    check(resolver, 'Open a stack before choosing its resolution.')
    return level === (stack.level ?? 0) ? stack : resolver(level)
  }
  // Map both edges outwards, including the last pixel. Products of the
  // largest supported plane dimensions can exceed the exact Number range.
  function remap(stack, selection, target) {
    check(
      scopes.has(stack) && scopes.get(stack) === scopes.get(target),
      'Choose resolutions of the same stack.',
    )
    const { ranges } = plan(stack, selection)
    if (stack === target) return ranges
    for (const k of ['x', 'y', 'z']) {
      if (k === 'z' && stack.shape.z === target.shape.z) continue
      const [a, b] = ranges[k],
        n = BigInt(stack.shape[k]),
        m = BigInt(target.shape[k])
      ranges[k] = [Number((BigInt(a) * m) / n), Number((BigInt(b + 1) * m - 1n) / n), 1]
    }
    return ranges
  }
  // Reuse decoded tiles only while previewing one immutable local File.
  // Import always rereads the source. Never cache desktop access tickets.
  const navigating = Symbol(),
    sourceLog = Symbol()
  function previewTiles() {
    const cache = new Map()
    let bytes = 0
    function remove(key) {
      const block = cache.get(key)
      if (block) {
        bytes -= block.byteLength
        cache.delete(key)
      }
      return block
    }
    function store(key, block) {
      if (block.byteLength > 16 * mb) return
      remove(key)
      while (cache.size >= 512 || bytes + block.byteLength > 16 * mb) remove(cache.keys().next().value)
      cache.set(key, block)
      bytes += block.byteLength
    }
    return {
      get(key) {
        const block = remove(key)
        if (block) store(key, block)
        return block
      },
      store,
    }
  }
  // A low-resolution preview never changes the import selection. If a
  // requested Z, channel or frame lacks its overview, try a finer level.
  async function preview(stack, area, position, options = {}) {
    const levels = stack.levels
      ?.filter(
        (l) =>
          l.index === stack.level ||
          (l.index > stack.level && !l.separate && !stack.levels[stack.level]?.separate),
      )
      .reverse() || [{ index: 0 }]
    for (const { index } of levels) {
      const current = atLevel(stack, index)
      const ranges = remap(stack, area, current),
        selection = { ...position }
      if (current.shape.z !== stack.shape.z && Number.isInteger(position.z))
        selection.z = Math.min(
          current.shape.z - 1,
          Math.floor(((position.z + 0.5) * current.shape.z) / stack.shape.z),
        )
      if (current.rgb) delete selection.c
      const extent = Math.max(...['x', 'y'].map((k) => ranges[k][1] - ranges[k][0] + 1))
      if (current !== stack && extent < 480) continue
      const step = Math.max(1, Math.ceil(extent / 640))
      for (const k of ['x', 'y']) {
        const [a, b] = ranges[k]
        selection[k] = [a, b, Math.min(b - a + 1, step)]
      }
      const p = plan(current, selection)
      try {
        const log = {}
        const bytes = await current.extract(p, { ...options, [navigating]: true, [sourceLog]: log })
        return { source: current, plan: p, step, bytes, palette16: log.palette16 }
      } catch (e) {
        if (current === stack || e.name === 'AbortError' || options.signal?.aborted) throw e
      }
    }
  }
  async function open(source, options = {}) {
    const name = String(source.name || 'Image')
      .split(/[\\/]/)
      .at(-1)
      .slice(-180)
    const io = rangeReader(source, options, true)
    const folder = source.directoryIndex
    const head = folder ? new Uint8Array() : await io.bytes(0, Math.min(io.size, 16))
    const zarr = !!folder || (head.length >= 4 && view(head).getUint32(0, true) === 0x04034b50)
    const tiff = head.length >= 8 && head[0] === head[1] && (head[0] === 73 || head[0] === 77)
    const series = options.series ?? 0
    check(Number.isSafeInteger(series) && series >= 0 && series <= 65535, 'Choose a valid series number.')
    const parser = zarr ? StackZarr : tiff ? StackTiff : StackMaps
    const response = await parser.open(io, head, series, {
      check,
      view,
      types,
      at,
      count,
      mb,
      folder,
      Parser: options.Parser || globalThis.DOMParser,
      decodeTiles: options.decodeTiles,
      base64,
    })
    const { read, levelInfo, ...meta } = response
    check(
      axes.every((k) => integers(meta.shape[k]) && meta.shape[k] > 0 && meta.shape[k] <= 0x7fffffff) &&
        types[meta.type],
      'The file has invalid stack dimensions or sample type.',
    )
    io.live()
    await source.verify?.()
    const tiles =
      zarr || (tiff && typeof source.read !== 'function' && typeof source.slice === 'function')
        ? previewTiles()
        : null
    function resolve(level) {
      const descriptor = meta.levels?.find((item) => item.index === level)
      check(
        Number.isSafeInteger(level) && (level === 0 || descriptor),
        'Choose an available stack resolution. Level 0 is the original.',
      )
      const shape = { ...meta.shape },
        calibration = { ...meta.calibration }
      if (descriptor) {
        shape.x = descriptor.x
        shape.y = descriptor.y
        for (const [key, k] of [
          ['pixel_width', 'x'],
          ['pixel_height', 'y'],
        ])
          if (calibration[key]) calibration[key] *= meta.shape[k] / shape[k]
      }
      const stack = {
        name,
        size: source.size,
        ...meta,
        series,
        shape,
        calibration,
        ...(levelInfo ? levelInfo(level) : {}),
        ...(descriptor ? { level, compression: descriptor.compression, tiled: descriptor.tiled } : {}),
        async extract(p, options = {}) {
          check(p.fits, p.issues.join(' '))
          const data = new Uint8Array(p.bytes)
          const block = rangeReader(source, options)
          if (options[navigating]) block.tiles = tiles
          block.log = options[sourceLog] || {}
          block.progress(0, p.shape.z * p.shape.t * p.shape.c)
          await read(block, p, data, level)
          await source.verify?.()
          block.live()
          return data
        },
      }
      scopes.set(stack, resolve)
      return stack
    }
    return resolve(options.level ?? 0)
  }
  function info(stack) {
    const { extract, palette16, ...details } = stack
    return details
  }
  function metadata(stack, p) {
    const { shape: s } = p
    return {
      width: s.x,
      height: s.y,
      channels: s.c,
      frames: s.t,
      slices: s.z,
      order: 'CZT',
      type: stack.type,
      endian: stack.endian,
      rgb: p.rgb,
      window: {
        format: stack.format,
        shape: stack.shape,
        ranges: p.ranges,
        series: stack.series,
        ...(stack.palette16 ? { palette16: stack.palette16 } : {}),
        ...(stack.store ? { store: { ...stack.store, ...(p.display ? { display: p.display } : {}) } } : {}),
        ...(stack.sampleBits ? { sampleBits: stack.sampleBits } : {}),
        ...(stack.level
          ? {
              level: stack.level,
              fullSize: {
                x: stack.levels[0].x,
                y: stack.levels[0].y,
                ...(stack.store ? { z: stack.levels[0].z } : {}),
              },
            }
          : {}),
        calibration: p.calibration,
        ...(p.names ? { names: p.names } : {}),
        ...(stack.inverted ? { inverted: true } : {}),
        ...([3, 4].includes(stack.map?.mode) ? { magnitude: true } : {}),
      },
    }
  }
  function base64(data) {
    if (typeof data.toBase64 === 'function') return data.toBase64()
    let encoded = ''
    for (let i = 0; i < data.length; i += 24576)
      encoded += btoa(String.fromCharCode(...data.subarray(i, i + 24576)))
    return encoded
  }
  async function read(stack, selection = {}, options = {}) {
    const p = plan(stack, selection, options.limit)
    const log = { codecs: new Set() }
    const pixels = await stack.extract(p, { ...options, [sourceLog]: log })
    const raw = metadata(stack, p)
    if (log.codecs.size) raw.window.codecs = [...log.codecs]
    if (log.palette16) raw.window.palette16 = log.palette16
    if (log.chunks && raw.window.store) Object.assign(raw.window.store, log.chunks)
    return {
      name:
        (stack.store
          ? stack.name.replace(/(?:\.(?:ome\.)?(?:zarr|ngff))?(?:\.zip)?$/i, '')
          : stack.name.replace(/\.[^.]*$/, '')
        ).slice(0, 159) + ' · range.raw',
      bytes: base64(pixels),
      raw,
    }
  }
  return {
    open,
    atLevel,
    remap,
    preview,
    info,
    plan,
    fit,
    metadata,
    read,
    supports,
    directory: ZarrStore.directory,
    storeName,
    extensions,
    axes,
    types,
    max,
    at,
    count,
    mib,
    view,
  }
})()
