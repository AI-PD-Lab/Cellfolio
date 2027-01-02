// Read axis names, sampling and resolution transforms separately from the
// physical layout. Every decoded range is written in TZCYX memory order.
const ZarrMetadata = (() => {
  const { join, valid } = ZarrStore
  const check = (v, m = 'Check the array shape and chunk grid in the Zarr store.') => {
    if (!v) throw Error(m)
  }
  const clean = (s) =>
    typeof s === 'string'
      ? s
          .replace(/[\x00-\x1f\x7f]/g, ' ')
          .trim()
          .slice(0, 80)
      : ''
  const keys = 'tzcyx'
  const dimension = (n) => Number.isSafeInteger(n) && n >= 1 && n <= 0x7fffffff
  const product = (a) => a.reduce((p, n) => p * n, 1)
  const shapeOf = (axes, dims) => Object.fromEntries([...keys].map((k) => [k, dims[axes.indexOf(k)] ?? 1]))
  const units = {
    angstrom: 0.0001,
    nanometer: 0.001,
    micrometer: 1,
    millimeter: 1000,
    centimeter: 1e4,
    meter: 1e6,
    picometer: 1e-6,
    µm: 1,
    um: 1,
    nm: 0.001,
    mm: 1000,
  }
  const times = {
    nanosecond: 'ns',
    microsecond: 'µs',
    millisecond: 'ms',
    second: 's',
    minute: 'min',
    hour: 'h',
    day: 'd',
  }
  const names = { width: 'x', height: 'y', depth: 'z', channel: 'c', time: 't' }
  const types = {
    u1: 'uint8',
    i1: 'int8',
    u2: 'uint16',
    i2: 'int16',
    u4: 'uint32',
    i4: 'int32',
    f4: 'float32',
    f8: 'float64',
    b1: 'uint8',
  }
  const compression = {
    raw: 'Uncompressed',
    blosc: 'Blosc',
    zstd: 'Zstandard',
    gzip: 'Gzip',
    zlib: 'Deflate',
    lz4: 'LZ4',
  }
  const asKey = (axis) => {
    const n = clean(typeof axis === 'string' ? axis : axis?.name).toLowerCase()
    return Object.hasOwn(names, n) ? names[n] : n
  }
  function axisInfo(data, info, attrs) {
    const dims = data.shape?.length
    check(Array.isArray(data.shape) && dims >= 2 && dims <= 5 && data.shape.every(dimension))
    const labels = data.dimension_names ?? attrs?._ARRAY_DIMENSIONS
    const spec = info?.axes ?? labels ?? (!info && dims === 2 ? ['y', 'x'] : null)
    const msg = 'Use named X and Y dimensions and optional Z, channel and time axes.'
    check(Array.isArray(spec) && spec.length === dims, msg)
    const list = spec.map(asKey)
    check(
      list.includes('x') &&
        list.includes('y') &&
        new Set(list).size === dims &&
        list.every((s) => s.length === 1 && keys.includes(s)),
      msg,
    )
    if (labels && !(Array.isArray(labels) && labels.every((v) => v == null))) {
      check(
        Array.isArray(labels) && labels.length === dims && labels.every((k, i) => asKey(k) === list[i]),
        'Zarr dimension names disagree with the image axes.',
      )
    }
    for (const [i, v] of spec.entries())
      if (v?.type != null)
        check(v.type === (list[i] === 't' ? 'time' : list[i] === 'c' ? 'channel' : 'space'), msg)
    return {
      axes: list.join(''),
      units: Object.fromEntries(spec.map((a, i) => [list[i], clean(a?.unit).replaceAll('μ', 'µ')])),
    }
  }
  function coordinates(axes, dataset, info, unit, notes) {
    const scale = {},
      offset = {}
    for (const k of axes) {
      scale[k] = 1
      offset[k] = 0
    }
    for (const transforms of [dataset?.coordinateTransformations, info?.coordinateTransformations]) {
      if (transforms == null) continue
      const msg = 'Use explicit scale and translation vectors in Zarr metadata.'
      check(Array.isArray(transforms) && transforms.length <= 2, msg)
      for (const transform of transforms) {
        const k = transform?.type
        check(['scale', 'translation'].includes(k), msg)
        const vector = transform[k]
        check(
          Array.isArray(vector) &&
            vector.length === axes.length &&
            vector.every((v) => Number.isFinite(v) && Math.abs(v) <= 1e12 && (k !== 'scale' || v > 0)),
          msg,
        )
        for (let j = 0; j < axes.length; j++) {
          const a = axes[j]
          if (k === 'scale') {
            scale[a] *= vector[j]
            offset[a] *= vector[j]
          } else offset[a] += vector[j]
          check(Number.isFinite(scale[a]) && scale[a] > 0 && Number.isFinite(offset[a]), msg)
        }
      }
    }
    const cal = {},
      origin = {}
    if (info && !dataset?.coordinateTransformations)
      notes.add('No level scale was recorded. Verify the calibration before measuring.')
    const timed = unit.t
    if (axes.includes('t') && (timed || scale.t !== 1)) {
      const name = Object.hasOwn(times, timed) ? times[timed] : timed
      if (!name || name.length > 20)
        notes.add('Time has no recognized unit. Set the frame interval before measuring.')
      else {
        cal.time_unit = name
        cal.frame_interval = scale.t
        origin.t = offset.t
      }
    }
    const physical = (k) => Object.hasOwn(units, unit[k])
    const spatial = physical('x') && physical('y')
    const common = unit.x === unit.y && unit.x.length <= 20
    if (spatial || common) {
      const u = spatial ? 'µm' : unit.x || 'px'
      if (info || spatial || scale.x !== 1 || scale.y !== 1) cal.unit = u
      for (const [axis, key] of [
        ['x', 'pixel_width'],
        ['y', 'pixel_height'],
        ['z', 'pixel_depth'],
      ]) {
        if (!axes.includes(axis)) continue
        const factor =
          spatial && physical(axis) ? units[unit[axis]] : !spatial && unit[axis] === unit.x ? 1 : null
        if (factor == null) {
          notes.add('Depth uses a different unit. Check slice spacing before measuring volumes.')
          continue
        }
        if (cal.unit) cal[key] = scale[axis] * factor
        origin[axis] = offset[axis] * factor
      }
    } else notes.add('The X and Y units do not match. Set a common calibration before measuring.')
    for (const [k, v] of Object.entries(cal))
      if (!k.endsWith('unit'))
        check(v >= 1e-15 && v <= 1e12, 'The image sampling is outside the calibration range.')
    return { scale, offset, origin, calibration: cal }
  }
  function shardLayout(config, outer) {
    const chunk = config?.chunk_shape,
      index = config?.index_codecs
    check(
      Array.isArray(chunk) &&
        chunk.length === outer.length &&
        chunk.every((n, i) => dimension(n) && outer[i] % n === 0),
    )
    const grid = chunk.map((n, i) => outer[i] / n),
      n = product(grid)
    check(n <= 524288, 'Select Zarr shards with at most 524,288 inner chunks.')
    const location = config.index_location ?? 'end'
    const endian = index?.[0]?.configuration?.endian
    check(
      ['start', 'end'].includes(location) &&
        ['big', 'little'].includes(endian) &&
        Array.isArray(index) &&
        index[0]?.name === 'bytes' &&
        (index.length === 1 || (index.length === 2 && index[1]?.name === 'crc32c')),
      'Select a Zarr shard with a byte index and optional CRC32C.',
    )
    const crc = index.length === 2
    return {
      chunk,
      outer,
      grid,
      indexSize: 16 * n + (crc ? 4 : 0),
      crc,
      little: endian === 'little',
      start: location === 'start',
    }
  }
  function layout(data, typesByName) {
    const v = data.zarr_format,
      dim = data.shape.length
    check(v === 2 || (v === 3 && data.node_type === 'array'), 'Choose Zarr v2 or v3 numeric arrays.')
    const outer = v === 2 ? data.chunks : data.chunk_grid?.configuration?.chunk_shape
    check(
      (v === 2 || data.chunk_grid?.name === 'regular') &&
        Array.isArray(outer) &&
        outer.length === dim &&
        outer.every(dimension),
    )
    let endian = 'little',
      type,
      compressor = 'raw',
      crc = false,
      shard,
      shuffle = 0
    let order = outer.map((_, i) => i),
      sep,
      prefix
    const unsupported = 'Choose raw, zlib, gzip, LZ4, Blosc or Zstandard Zarr chunks.'
    const sampleMsg = 'Choose 8, 16 or 32-bit integers or 32 or 64-bit floating-point samples.'
    if (v === 2) {
      const match = typeof data.dtype === 'string' && /^([|<>])([ui][124]|f[48]|b1)$/.exec(data.dtype)
      check(match && types[match[2]] && (match[1] !== '|' || match[2][1] === '1'), sampleMsg)
      type = types[match[2]]
      endian = match[1] === '>' ? 'big' : 'little'
      check(['C', 'F'].includes(data.order), 'Choose row-major or column-major Zarr chunks.')
      if (data.order === 'F') order.reverse()
      sep = data.dimension_separator ?? '.'
      prefix = ''
      if (data.compressor != null) compressor = data.compressor.id
      const filters = data.filters ?? []
      check(
        Array.isArray(filters) && filters.length <= 1 && (!filters.length || filters[0]?.id === 'shuffle'),
        'Open Zarr v2 with no filters or a single byte shuffle.',
      )
      if (filters.length) {
        shuffle = filters[0].elementsize
        check(dimension(shuffle) && shuffle <= 32, 'Choose a valid shuffle width.')
      }
    } else {
      check(
        typeof data.data_type === 'string' &&
          (data.data_type === 'bool' || Object.hasOwn(typesByName, data.data_type)),
        sampleMsg,
      )
      type = data.data_type === 'bool' ? 'uint8' : data.data_type
      const key = data.chunk_key_encoding
      check(['default', 'v2'].includes(key?.name), 'Choose a standard Zarr chunk key encoding.')
      prefix = key.name === 'default' ? 'c' : ''
      sep = key.configuration?.separator ?? (prefix ? '/' : '.')
      let codecs = data.codecs
      if (codecs?.[0]?.name === 'sharding_indexed') {
        check(
          Array.isArray(codecs) && codecs.length === 1,
          'Select shards without additional outer filters.',
        )
        shard = shardLayout(codecs[0].configuration, outer)
        codecs = codecs[0].configuration.codecs
      }
      check(Array.isArray(codecs) && codecs.length <= 4, unsupported)
      codecs = codecs.slice()
      if (codecs[0]?.name === 'transpose') {
        order = codecs.shift().configuration?.order
        check(
          Array.isArray(order) &&
            order.length === dim &&
            new Set(order).size === dim &&
            order.every((i) => Number.isInteger(i) && i >= 0 && i < dim),
          'Check the Zarr transpose order.',
        )
      }
      check(codecs[0]?.name === 'bytes', 'Choose a byte-serialized Zarr array.')
      endian = codecs.shift().configuration?.endian ?? (typesByName[type] === 1 ? 'little' : null)
      check(['little', 'big'].includes(endian), 'Choose an explicit Zarr sample byte order.')
      if (codecs.at(-1)?.name === 'crc32c') {
        codecs.pop()
        crc = true
      }
      if (codecs.length) {
        check(codecs.length === 1, unsupported)
        compressor = codecs[0]?.name
        if (compressor === 'numcodecs.zlib') compressor = 'zlib'
      }
    }
    check(sep === '.' || sep === '/', 'Check the Zarr chunk separator.')
    check(typeof compressor === 'string' && Object.hasOwn(compression, compressor), unsupported)
    const chunks = shard?.chunk || outer
    const bytes = typesByName[type],
      expected = product(chunks) * bytes
    check(
      expected <= 32 * 1024 ** 2 && (!shuffle || expected % shuffle === 0),
      'Use Zarr chunks up to 32 MiB after decompression.',
    )
    const strides = Array(dim)
    let stride = bytes
    for (const i of order.slice().reverse()) {
      strides[i] = stride
      stride *= chunks[i]
    }
    const fill = data.fill_value
    check(fill !== undefined && (v === 2 || fill !== null), 'Check the Zarr fill value.')
    return {
      v,
      bytes,
      type,
      expected,
      chunks,
      endian,
      strides,
      shard,
      crc,
      compressor,
      compression: compression[compressor],
      sep,
      prefix,
      shuffle,
      fill,
    }
  }

  async function collect(store) {
    const series = [],
      plain = [],
      used = new Set()
    const variants = new Map()
    for (const base of store.groups) {
      const root = await store.load(join(base, 'zarr.json'))
      const attrs = root?.attributes ?? (await store.load(join(base, '.zattrs'))) ?? {}
      const multi = root ? attrs.ome : attrs
      const array = root?.node_type === 'array' || (!root && (await store.load(join(base, '.zarray'))))
      if (array) {
        plain.push({ base, attrs, data: root || array })
        continue
      }
      if (multi?.multiscales == null) continue
      check(
        Array.isArray(multi.multiscales) && multi.multiscales.length <= 1024,
        'Check the list of multiscale images.',
      )
      for (const info of multi.multiscales) {
        const version = multi.version ?? info?.version
        check(
          (!root && ['0.4', '0.3', undefined].includes(version)) ||
            (root?.zarr_format === 3 && version === '0.5'),
          'Choose an OME-Zarr 0.4 or 0.5 image.',
        )
        const levels = info?.datasets
        check(
          Array.isArray(levels) && levels.length > 0 && levels.length <= 33,
          'Choose up to 33 stored resolutions.',
        )
        const meta = levels.map((d) => {
          check(valid(d?.path), 'Choose images with local resolution paths inside the store.')
          const path = join(base, d.path)
          used.add(path)
          return { path, d }
        })
        check(new Set(meta.map((v) => v.path)).size === levels.length, 'Resolution paths must be distinct.')
        const heading =
          clean(info.name) ||
          clean(multi.omero?.name) ||
          clean(base.split('/').at(-1)) ||
          'Image ' + (series.length + 1)
        series.push({ meta, info, title: heading, channels: multi.omero?.channels, version: root ? 3 : 2 })
        check(series.length <= 4096, 'Choose a folder with at most 4,096 image series.')
      }
    }
    for (const item of plain) {
      variants.set(item.base, item)
      // Do not surface the underlying resolution arrays as duplicate series.
      if (used.has(item.base) || (series.length && series[0].info)) continue
      if (
        !item.data?.shape ||
        (!item.data.dimension_names && !item.attrs._ARRAY_DIMENSIONS && item.data.shape.length !== 2)
      )
        continue
      series.push({
        title: clean(item.base.split('/').at(-1)) || 'Array ' + (series.length + 1),
        meta: [{ path: item.base }],
      })
    }
    check(
      series.length > 0 && series.length <= 4096,
      'Choose an OME-Zarr image, a named Zarr array or a two-dimensional array.',
    )
    return { series, variants }
  }
  async function inspect(store, i, typesByName) {
    const { series, variants } = await collect(store)
    const source = series[i]
    check(source, 'Choose an available Zarr series.')
    const { info, meta, channels, version } = source,
      notes = new Set()
    const layouts = meta.map(({ path, d }) => {
      const record = variants.get(path)
      check(
        record && (!version || record.data.zarr_format === version),
        'The image is missing a resolution array or uses inconsistent Zarr versions.',
      )
      const { data, attrs } = record
      const { axes, units } = axisInfo(data, info, attrs)
      const shape = shapeOf(axes, data.shape)
      const coords = coordinates(axes, d, info, units, notes)
      return { ...layout(data, typesByName), ...coords, axes, shape, path }
    })
    const base = layouts[0]
    if (!info && base.axes === 'yx')
      notes.add('Using two-dimensional Y, X array order. Verify the pixel size.')
    const names = Array.isArray(channels)
      ? channels
          .slice(0, Math.min(base.shape.c, 4096))
          .map((c, j) => clean(c?.label) || 'Channel ' + (j + 1))
      : undefined
    const channelStyles =
      Array.isArray(channels) && channels.length === base.shape.c && base.shape.c <= 4096
        ? channels.map((c) => {
            const style = {}
            if (typeof c?.color === 'string' && /^[a-f0-9]{6}$/i.test(c.color))
              style.color = c.color.toUpperCase()
            if (typeof c?.active === 'boolean') style.visible = c.active
            if (typeof c?.inverted === 'boolean') style.inverted = c.inverted
            const { start, end } = c?.window || {}
            if (
              Number.isFinite(start) &&
              Number.isFinite(end) &&
              start < end &&
              Math.abs(start) < 1e38 &&
              Math.abs(end) < 1e38
            ) {
              style.low = start
              style.high = end
            }
            return style
          })
        : null
    if (Array.isArray(channels) && channels.length !== base.shape.c)
      notes.add('Channel labels and image dimensions disagree. Check the original channel order.')
    for (const [index, l] of layouts.entries()) {
      if (!index) continue
      const previous = layouts[index - 1],
        s = l.shape
      check(
        l.type === base.type &&
          l.axes === base.axes &&
          s.c === base.shape.c &&
          s.t === base.shape.t &&
          ['x', 'y', 'z'].every((a) => s[a] <= previous.shape[a]) &&
          ['x', 'y', 'z'].some((a) => s[a] < previous.shape[a]),
        'Choose levels of the same image, in descending spatial resolution.',
      )
      for (const k of 'xyzt') {
        if (!l.axes.includes(k)) continue
        const delta = Math.abs(base.scale[k] * base.shape[k] - l.scale[k] * s[k])
        const shift = Math.abs(base.offset[k] - l.offset[k])
        if (delta > l.scale[k] * 1.01 || shift > l.scale[k] * 1.01) {
          l.separate = true
          notes.add(
            'A resolution reports a different field of view. Select it directly and check the crop.',
          )
        }
      }
    }
    if (!base.calibration.unit || base.calibration.unit === 'px')
      notes.add('Verify the physical pixel size before measuring.')
    if (Object.values(base.origin).some((v) => v !== 0))
      notes.add(
        'The original coordinate offset is recorded with the source. Editing uses local image coordinates.',
      )
    if (layouts.some((l) => l.shard)) notes.add('Indexed shards are read one selected chunk at a time.')
    if (layouts.some((l) => l.fill == null))
      notes.add('This store has an unspecified fill value. Missing chunks cannot be imported.')
    const levels = layouts.map((l, index) => ({
      index,
      x: l.shape.x,
      y: l.shape.y,
      z: l.shape.z,
      tiled: true,
      compression: l.compression,
      ...(l.separate ? { separate: true } : {}),
    }))
    return {
      layouts,
      meta: {
        format: info ? 'OME-Zarr' : 'Zarr',
        type: base.type,
        endian: base.endian,
        shape: base.shape,
        calibration: base.calibration,
        seriesCount: series.length,
        seriesNames: series.map((s) => s.title),
        ...(names?.length ? { names } : {}),
        ...(channelStyles?.some((c) => Object.keys(c).length) ? { channelStyles } : {}),
        notes: [...notes],
        rgb: false,
        tiled: true,
        compression: base.compression,
        ...(levels.length > 1 ? { levels } : {}),
        levelInfo(level) {
          const l = layouts[level]
          return {
            shape: l.shape,
            endian: l.endian,
            calibration: l.calibration,
            store: {
              version: l.v,
              axes: l.axes,
              chunks: l.chunks,
              ...(l.shard ? { shard: l.shard.outer } : {}),
              origin: l.origin,
            },
          }
        },
      },
    }
  }
  return { inspect, shapeOf }
})()
