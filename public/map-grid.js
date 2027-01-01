// An editable display grid travels with the illustration. Keep only the
// normalized 8-bit intensities and the transform into illustration space.
// Raw header, source units, labels and session camera stay in memory.
const MapGrid = (() => {
  const axes = ['x', 'y', 'z'],
    product = (v) => v.reduce((p, n) => p * n, 1)
  const policies = {
    auto: 'Use map header if possible',
    origin: 'Origin in Å',
    start: 'Grid starts',
    center: 'Center by eye',
  }
  const check = (v, m = 'Check the attached volume map.') => {
    if (!v) throw Error(m)
  }
  const choices = ['origin', 'start', 'center']
  const triple = (x) => Array.isArray(x) && x.length === 3
  function encode(buffer) {
    let s = ''
    for (let i = 0; i < buffer.length; i += 24576)
      s += String.fromCharCode(...buffer.subarray(i, i + 24576))
    return btoa(s)
  }
  function decode(d) {
    check(triple(d?.size) && d.size.every((n) => Number.isInteger(n) && n >= 2 && n <= 64))
    const length = product(d.size)
    check(
      typeof d.data === 'string' &&
        d.data.length === 4 * Math.ceil(length / 3) &&
        /^[A-Za-z0-9+/]+={0,2}$/.test(d.data),
    )
    const raw = atob(d.data)
    check(raw.length === length)
    const out = new Uint8Array(length)
    for (let i = 0; i < length; i++) out[i] = raw.charCodeAt(i)
    return out
  }
  function inverse(b) {
    const cross = (a, b) =>
      a.map((_, j) => a[(j + 1) % 3] * b[(j + 2) % 3] - a[(j + 2) % 3] * b[(j + 1) % 3])
    const [u, v, w] = b
    const c = cross(v, w),
      t = c.reduce((s, n, j) => s + u[j] * n, 0)
    check(
      Math.abs(t) > 1e-13,
      'This map has a degenerate grid. Check the spacing or choose another volume.',
    )
    return [c, cross(w, u), cross(u, v)].map((row) => row.map((x) => x / t))
  }
  function read(grid) {
    decode(grid)
    const vector = (r) => triple(r) && r.every((x) => Number.isFinite(x) && Math.abs(x) <= 65536)
    const { data, size, center, basis, placement } = grid
    check(
      choices.includes(placement) && vector(center) && triple(basis) && basis.every(vector),
      'Check the map position. For files in different coordinate systems, choose Center by eye.',
    )
    inverse(basis)
    return { size: [...size], data, center: [...center], basis: basis.map((r) => [...r]), placement }
  }
  function summary(d) {
    if (!d) return {}
    return { density: { size: d.size, placement: d.placement } }
  }
  function hasSource(parsed) {
    return !!parsed && parsed.format !== 'Cellfolio library'
  }
  function resolve(parsed, volume) {
    let p = volume.placement ?? 'auto'
    const { origin, start } = volume
    check(
      typeof p === 'string' && Object.hasOwn(policies, p),
      'Choose auto, origin, start or center for the map position.',
    )
    const calibrated = volume.spacing && hasSource(parsed)
    if (p === 'auto') {
      if (!calibrated) return 'center'
      p = origin && (origin.some((n) => n !== 0) || !start.some((n) => n !== 0)) ? 'origin' : 'start'
    }
    if (p !== 'center') {
      check(
        calibrated,
        'Header placement needs a calibrated, orthogonal map and the original structure coordinates. Choose Center by eye instead.',
      )
      check(
        p !== 'origin' || origin,
        'This map has no finite XYZ origin. Use Grid starts or Center by eye.',
      )
    }
    return p
  }
  // For a session, the input must already share the scene's world coordinates.
  // Apply the camera once, to the map and marker coordinates alike.
  function attach(volume, parsed, box, scale) {
    const { data, size, start, first, stride, origin } = volume
    const placement = resolve(parsed, volume),
      manual = placement === 'center'
    const spacing = volume.spacing || [1, 1, 1]
    const lens = !manual && parsed?.lens
    const apply = (v, isPoint) =>
      lens
        ? [0, 4, 8].map(
            (i) => lens[i] * v[0] + lens[i + 1] * v[1] + lens[i + 2] * v[2] + (isPoint ? lens[i + 3] : 0),
          )
        : v
    const step = spacing.map((n, j) => n * stride[j])
    const span = step.map((n, j) => n * (size[j] - 1))
    let center = [0, 0, 0]
    if (manual) scale = 2350 / Math.max(...span)
    else {
      const offset = placement === 'origin' ? origin : spacing.map((n, i) => n * start[i])
      center = apply(
        span.map((n, i) => n / 2 + first[i] * spacing[i] + offset[i]),
        true,
      ).map((n, i) => (n - box[i][0]) * scale)
    }
    const basis = step.map((n, j) =>
      apply(
        step.map((_, i) => (i === j ? n * scale : 0)),
        false,
      ),
    )
    return read({ size, data, center, basis, placement })
  }
  async function open(source, options = {}) {
    const { frame = 1, limit = 48, placement = 'auto', signal, onProgress } = options
    check(
      Number.isInteger(limit) && limit >= 8 && limit <= 64,
      'Choose a display resolution from 8 to 64 samples per side.',
    )
    check(
      typeof placement === 'string' && Object.hasOwn(policies, placement),
      'Choose a valid map position.',
    )
    const stack = await StackReader.open(source, { signal, onProgress })
    check(
      stack.format === 'MRC' && ![3, 4].includes(stack.map.mode),
      'Choose a real-valued MRC or CCP4 volume map.',
    )
    check(
      Number.isInteger(frame) && frame >= 1 && frame <= stack.shape.t,
      'Choose a volume from 1 to ' + stack.shape.t + '.',
    )
    const selection = { t: frame - 1 }
    for (const axis of axes) {
      const n = stack.shape[axis]
      check(n >= 2, 'The map must have at least two positions on every axis.')
      const step = Math.ceil((n - 1) / (limit - 1)),
        offset = Math.floor(((n - 1) % step) / 2)
      selection[axis] = [offset, n - 1, step]
    }
    const plan = StackReader.plan(stack, selection)
    const bytes = await stack.extract(plan, { signal, onProgress })
    const size = axes.map((k) => plan.shape[k])
    const [getter, width] = {
      float32: ['getFloat32', 4],
      int8: ['getInt8', 1],
      int16: ['getInt16', 2],
      uint16: ['getUint16', 2],
    }[stack.type]
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const count = product(size),
      values = new Uint8Array(count)
    const sample = (i) => view[getter](i * width, stack.endian === 'little')
    let low = Infinity,
      high = -Infinity
    for (let i = 0; i < count; i++) {
      const v = sample(i)
      low = Math.min(low, v)
      high = Math.max(high, v)
    }
    check(
      high > low,
      'This sampled grid is constant. Choose another volume or increase display resolution.',
    )
    const histogram = new Array(32).fill(0)
    for (let i = 0; i < count; i++) {
      const value = Math.round(((sample(i) - low) * 255) / (high - low))
      values[i] = value
      histogram[value >> 3]++
    }
    const { map, calibration, notes } = stack
    const spacing =
      calibration.unit === 'Å'
        ? [calibration.pixel_width, calibration.pixel_height, calibration.pixel_depth]
        : null
    const { start, origin, storageOrder } = map
    const first = axes.map((axis) => selection[axis][0]),
      stride = axes.map((axis) => selection[axis][2])
    const conflict = !!(
      spacing &&
      origin?.some((n) => n !== 0) &&
      start.some((n) => n !== 0) &&
      start.some((n, i) => Math.abs(n * spacing[i] - origin[i]) > spacing[i] * 0.001)
    )
    const info = {
      size,
      first,
      stride,
      shape: axes.map((k) => stack.shape[k]),
      frame,
      frames: stack.shape.t,
      limit,
      low,
      high,
      histogram,
      spacing,
      storageOrder,
      start,
      origin,
      conflict,
      notes: [...notes],
    }
    if (conflict) info.notes.push('Origin and grid starts disagree. Auto uses the origin alone.')
    if (!spacing) info.notes.push('Without orthogonal spacing, only manual positioning is available.')
    return { size, first, stride, spacing, start, origin, placement, data: encode(values), info }
  }
  return { open, read, decode, inverse, attach, resolve, summary, policies, hasSource }
})()
