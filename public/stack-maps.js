// Random access for MRC2014 maps, 2D stacks and series of volumes.
// MAPC/MAPR/MAPS describe column, row and section, in that order.
const StackMaps = (() => {
  const modes = {
    0: 'int8',
    1: 'int16',
    2: 'float32',
    3: 'float32',
    4: 'float32',
    6: 'uint16',
    12: 'float32',
  }
  function half(h) {
    const mantissa = h & 1023,
      exp = (h >> 10) & 31,
      sign = h & 32768 ? -1 : 1
    return (
      sign *
      (exp === 31
        ? mantissa
          ? NaN
          : Infinity
        : exp
          ? (1 + mantissa / 1024) * 2 ** (exp - 15)
          : mantissa * 2 ** -24)
    )
  }
  async function open(io, head, series, { check, view, types, at }) {
    check(series === 0, 'A map has a single series.')
    check(io.size >= 1024, 'Choose an uncompressed MRC map or TIFF stack.')
    const header = await io.bytes(0, 1024),
      h = view(header)
    check(h.getUint32(208) >>> 8 === 0x4d4150, 'Choose an uncompressed MRC map or TIFF stack.')
    const notes = []
    const stamp = h.getUint16(212)
    let le = stamp === 0x4441 || stamp === 0x4444
    if (!le && stamp !== 0x1111) {
      const orders = [true, false].filter(
        (v) =>
          modes[h.getInt32(12, v)] &&
          [64, 68, 72]
            .map((i) => h.getInt32(i, v))
            .sort()
            .join() === '1,2,3',
      )
      check(orders.length === 1, 'This map has an ambiguous byte order.')
      le = orders[0]
      notes.push('Byte order was inferred from the map axes and mode.')
    }
    const i = (k) => h.getInt32(k * 4, le),
      f = (k) => h.getFloat32(k * 4, le)
    const w = i(0),
      height = i(1),
      sections = i(2),
      mode = i(3),
      type = modes[mode],
      extra = i(23)
    check(
      type && Math.min(w, height, sections) >= 1 && extra >= 0,
      'Check the map mode, dimensions and extended header.',
    )
    const order = [i(16), i(17), i(18)]
    check([...order].sort().join() === '1,2,3', 'Map axes must identify X, Y and Z exactly once.')
    const [col, row, section] = order.map((n) => 'xyz'[n - 1])
    const group = i(22),
      series3d = group >= 401 && group <= 630
    if (series3d)
      check(
        section === 'z' && i(9) > 0 && sections % i(9) === 0,
        'Volume series need a whole number of Z stacks.',
      )
    const depth = series3d ? i(9) : sections
    const shape = { [col]: w, [row]: height, [section]: depth, c: 1, t: sections / depth }
    const size = mode === 12 ? 2 : mode === 4 ? 8 : types[type],
      offset = 1024 + extra
    const length = w * height * sections * size
    io.bounds(offset, length)
    if (offset + length < io.size) notes.push('The file has extra bytes after its declared sections.')
    const storageOrder = (col + row + section).toUpperCase()
    const calibration = {}
    const angles = [f(13), f(14), f(15)]
    const spacing = [0, 1, 2].map((n) => (i(n + 7) > 0 ? f(n + 10) / i(n + 7) : 0))
    const ok = (v) => v >= 1e-15 && v <= 1e12
    if (!angles.every((a) => Math.abs(a - 90) <= 0.0001) && !angles.every((a) => a === 0))
      notes.push('Oblique grid. Array coordinates are in pixels.')
    else if (spacing.every(ok) || (shape.z === 1 && spacing.slice(0, 2).every(ok))) {
      Object.assign(calibration, {
        unit: 'Å',
        pixel_width: spacing[0],
        pixel_height: spacing[1],
        pixel_depth: ok(spacing[2]) ? spacing[2] : 1,
      })
      if (!ok(spacing[2])) notes.push('Section spacing is unknown. The plane uses a default depth of 1 Å.')
    } else notes.push('Missing or invalid spacing. Check calibration before measuring.')
    if (storageOrder !== 'XYZ')
      notes.push('Reordered ' + storageOrder + ' columns, rows and sections into spatial XYZ.')
    if (shape.t > 1) notes.push('One frame per volume. Timing is unspecified.')
    if (group === 0 && sections > 1)
      notes.push('Image stack. Confirm section spacing before measuring in 3D.')
    if ([3, 4].includes(mode)) notes.push('Only complex magnitudes will be retained. Phase is discarded.')
    async function read(io, { ranges: r, shape: s }, out) {
      const target = view(out)
      const stride = { x: 1, y: s.x, z: s.x * s.y, t: s.x * s.y * s.z }
      const span = ((s[col] - 1) * r[col][2] + 1) * size
      const step = r[col][2] * size
      const raw = ![3, 4, 12].includes(mode)
      for (let t = 0; t < s.t; t++) {
        for (let j = 0; j < s[section]; j++) {
          const seek =
            offset +
            (((at(r.t, t) * depth + at(r[section], j)) * height + r[row][0]) * w + r[col][0]) * size
          await io.rows(seek, s[row], w * size * r[row][2], span, (y, buf, a) => {
            const index = t * stride.t + j * stride[section] + y * stride[row]
            if (raw && col === 'x' && step === size) {
              out.set(buf.subarray(a, a + span), index * size)
              return
            }
            const v = raw ? null : view(buf)
            for (let x = 0; x < s[col]; x++) {
              const from = a + x * step,
                to = (index + x * stride[col]) * types[type]
              if (raw) {
                for (let k = 0; k < size; k++) out[to + k] = buf[from + k]
              } else {
                const number =
                  mode === 12
                    ? half(v.getUint16(from, le))
                    : mode === 3
                      ? Math.hypot(v.getInt16(from, le), v.getInt16(from + 2, le))
                      : Math.hypot(v.getFloat32(from, le), v.getFloat32(from + 4, le))
                check(
                  Number.isFinite(Math.fround(number)),
                  'This selection contains non-finite map values.',
                )
                target.setFloat32(to, number, le)
              }
            }
          })
          io.progress(t * s[section] + j + 1, s.t * s[section])
        }
      }
      if (mode === 2)
        for (let k = 0; k < out.length; k += 4)
          check(Number.isFinite(target.getFloat32(k, le)), 'This selection contains non-finite map values.')
    }
    return {
      format: 'MRC',
      shape,
      type,
      endian: le ? 'little' : 'big',
      calibration,
      seriesCount: 1,
      map: {
        storageOrder,
        mode,
        spaceGroup: group,
        volumeStack: series3d,
        start: [1, 2, 3].map((axis) => i(4 + order.indexOf(axis))),
        ...([49, 50, 51].map(f).every(Number.isFinite) ? { origin: [49, 50, 51].map(f) } : {}),
        orthogonal: angles.every((a) => Math.abs(a - 90) <= 0.0001) || angles.every((a) => a === 0),
      },
      notes,
      read,
    }
  }
  return { open }
})()
