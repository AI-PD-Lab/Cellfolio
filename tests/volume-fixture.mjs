export function makeVolume({
  order = 'XYZ',
  shape = [41, 35, 31],
  spacing = [1, 1, 1],
  angles = [90, 90, 90],
  origin = [-20, -17, -15],
  start = [0, 0, 0],
  mode = 2,
  frames = 1,
  le = true,
  field = (x, y, z, t) => {
    const X = x / ((shape[0] - 1) * 0.5) - 1,
      Y = y / ((shape[1] - 1) * 0.5) - 1,
      Z = z / ((shape[2] - 1) * 0.5) - 1
    const a = (x, y, z) => Math.exp(-((X - x) ** 2 * 4 + (Y - y) ** 2 * 6 + (Z - z) ** 2 * 5))
    return (
      a(-0.33, 0.17, -0.08) +
      0.81 * a(0.31, -0.23, -0.27) +
      0.68 * a(0.26, 0.26, 0.33) +
      0.49 * a(-0.49, -0.41, 0.4) +
      t * 5 +
      X * t
    )
  },
} = {}) {
  const q = [...order].map((k) => 'XYZ'.indexOf(k)),
    [w, h, d] = q.map((i) => shape[i])
  const size = { 0: 1, 1: 2, 2: 4, 3: 4, 4: 8, 6: 2, 12: 2 }[mode],
    bytes = Buffer.alloc(1024 + w * h * d * frames * size)
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const i = (k, n) => v.setInt32(k * 4, n, le),
    f = (k, n) => v.setFloat32(k * 4, n, le)
  ;[w, h, d * frames, mode, ...q.map((i) => start[i]), ...shape].forEach((n, j) => i(j, n))
  ;[...spacing.map((n, j) => n * shape[j]), ...angles].forEach((n, j) => f(j + 10, n))
  q.forEach((n, j) => i(16 + j, n + 1))
  i(22, frames > 1 ? 401 : 1)
  origin.forEach((n, j) => f(49 + j, n))
  bytes.write('MAP ', 208)
  v.setUint16(212, le ? 0x4441 : 0x1111)
  let off = 1024
  for (let t = 0; t < frames; t++)
    for (let k = 0; k < d; k++)
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) {
          const p = [0, 0, 0]
          p[q[0]] = i
          p[q[1]] = j
          p[q[2]] = k
          const value = field(...p, t)
          if (mode === 0) v.setInt8(off, value)
          else if (mode === 1) v.setInt16(off, value, le)
          else if (mode === 6 || mode === 12) v.setUint16(off, value, le)
          else v.setFloat32(off, value, le)
          off += size
        }
  const name = 'Synthetic volume.mrc'
  return {
    name,
    size: bytes.length,
    read: (offset, n) => bytes.subarray(offset, offset + n),
    file: { name, bytes: bytes.toString('base64') },
    bytes,
  }
}
