// Vector warps share a unit square. Each source layer retains its own
// position relative to that square, even after a rotated group is resized.
const VectorWarp = (() => {
  const names = {
    bend: 'Bend',
    arc: 'Arc',
    arch: 'Arch',
    upperArc: 'Upper arc',
    lowerArc: 'Lower arc',
    bulge: 'Bulge',
    fisheye: 'Fish eye',
    pinch: 'Pinch',
    wave: 'Wave',
    twist: 'Twist',
    flag: 'Flag',
    rise: 'Rise',
    mesh: 'Linear mesh',
    smoothMesh: 'Smooth mesh',
    quad: 'Four corners',
    perspective: 'Perspective',
    envelope: 'Curved envelope',
  }
  const grids = { mesh: 3, smoothMesh: 3, quad: 2, perspective: 2, envelope: 4 }
  const grid = (id) => (Object.hasOwn(grids, id) ? grids[id] : 0)
  const canResize = (id) => id === 'mesh' || id === 'smoothMesh'
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)
  const cubic = (a, b, c, d, t) => {
    const u = 1 - t,
      v = u * u,
      w = t * t
    return a.map((k, i) => u * v * k + 3 * v * t * b[i] + 3 * u * w * c[i] + t * w * d[i])
  }
  // Cardinal interpolation with extrapolated end points. A regular grid
  // stays exactly straight, including between its first and last nodes.
  function interpolate(list, value, smooth) {
    const n = list.length - 1,
      f = Math.min(1, Math.max(0, value)) * n
    const j = Math.min(n - 1, Math.floor(f)),
      t = f - j
    const p = list[j],
      q = list[j + 1]
    if (!smooth || n === 1) return mix(p, q, t)
    const a = list[j - 1] || mix(p, q, -1)
    const b = list[j + 2] || mix(q, p, -1)
    return p.map((v, i) => {
      const s = (q[i] - a[i]) / 2,
        e = (b[i] - v) / 2,
        d = q[i] - v
      return v + t * (s + t * (3 * d - 2 * s - e + t * (s + e - 2 * d)))
    })
  }
  function mesh(m, smooth = false) {
    return (x, y) =>
      interpolate(
        m.map((row) => interpolate(row, x, smooth)),
        y,
        smooth,
      )
  }
  // A Coons patch exactly interpolates four cubic Bézier edges. The four
  // unused interior entries are ignored so every visible handle has one role.
  function envelope(m) {
    const top = m[0],
      bottom = m[3],
      left = m.map((r) => r[0]),
      right = m.map((r) => r[3])
    return (x, y) => {
      const cross = mix(cubic(...top, x), cubic(...bottom, x), y)
      const length = mix(cubic(...left, y), cubic(...right, y), x)
      const linear = mix(mix(top[0], top[3], x), mix(bottom[0], bottom[3], x), y)
      return [cross[0] + length[0] - linear[0], cross[1] + length[1] - linear[1]]
    }
  }
  function shape(kind, u) {
    if (kind === 'arch') return (x, y) => [x, y - u * Math.sin(Math.PI * x)]
    if (kind === 'rise') return (x, y) => [x, y + u * (1 - 2 * x)]
    if (kind === 'upperArc' || kind === 'lowerArc') {
      const top = kind === 'upperArc'
      return (x, y) => [x, y + 4 * u * x * (1 - x) * (top ? y - 1 : y)]
    }
    if (kind === 'fisheye' || kind === 'pinch') {
      const power = Math.pow(2, (kind === 'pinch' ? 1 : -1) * u * 1.6)
      return (x, y) => {
        const h = x - 0.5,
          v = y - 0.5,
          r = Math.SQRT2 * Math.hypot(h, v)
        if (r < 1e-10) return [x, y]
        const scale = Math.pow(r, power - 1)
        return [0.5 + h * scale, 0.5 + v * scale]
      }
    }
    return null
  }
  function resample(map, rows, cols) {
    return Array.from({ length: rows }, (_, j) =>
      Array.from({ length: cols }, (_, i) => map(i / (cols - 1), j / (rows - 1))),
    )
  }
  function handles(kind, m) {
    const l = []
    m.forEach((row, i) =>
      row.forEach((_, j) => {
        if (kind !== 'envelope' || i === 0 || i === 3 || j === 0 || j === 3) l.push([i, j])
      }),
    )
    return l
  }
  function lines(kind, m, map) {
    const out = []
    const n =
      kind === 'smoothMesh' || kind === 'envelope'
        ? Math.max(32, (m.length - 1) * 12, (m[0].length - 1) * 12)
        : 1
    if (n === 1) return [...m, ...m[0].map((_, i) => m.map((r) => r[i]))]
    const fraction = (i, count) => i / (count - 1)
    const count = kind === 'envelope' ? 5 : m.length
    const cols = kind === 'envelope' ? 5 : m[0].length
    for (let i = 0; i < count; i++)
      out.push(Array.from({ length: n + 1 }, (_, k) => map(k / n, fraction(i, count))))
    for (let i = 0; i < cols; i++)
      out.push(Array.from({ length: n + 1 }, (_, k) => map(fraction(i, cols), k / n)))
    return out
  }
  function setPoint(kind, m, r, c, xy, which = 'point') {
    const original = m[r][c]
    const delta = xy.map((v, i) => v - original[i])
    return m.map((row, i) =>
      row.map((p, j) => {
        if (i === r && j === c) return xy.slice()
        // Keep the directions of the two tangent handles when a corner moves.
        const linked =
          kind === 'envelope' &&
          (r === 0 || r === 3) &&
          (c === 0 || c === 3) &&
          Math.abs(i - r) + Math.abs(j - c) === 1
        if (linked || which === 'grid' || (which === 'row' && i === r) || (which === 'column' && j === c)) {
          return p.map((v, k) => Math.max(-10, Math.min(10, v + delta[k])))
        }
        return p.slice()
      }),
    )
  }
  function check(frame) {
    if (
      !Array.isArray(frame) ||
      frame.length !== 6 ||
      !frame.every((v) => Number.isFinite(v) && Math.abs(v) <= 1e9) ||
      !(Math.abs(frame[0] * frame[3] - frame[1] * frame[2]) > 1e-14)
    )
      throw Error('Use a nonempty frame for the warp.')
    return frame.slice()
  }
  function basis(values) {
    const [a, b, c, d, x, y] = check(values),
      den = a * d - b * c
    return {
      values,
      page: ([s, t]) => [x + a * s + c * t, y + b * s + d * t],
      unit: ([u, v]) => [((u - x) * d - (v - y) * c) / den, ((v - y) * a - (u - x) * b) / den],
    }
  }
  // Keep a finite warp height for horizontal lines (and vice versa).
  function frame(paths) {
    const boxes = paths.map((p) => p.bounds)
    const x = Math.min(...boxes.map((b) => b.x)),
      y = Math.min(...boxes.map((b) => b.y))
    const width = Math.max(...boxes.map((b) => b.right)) - x,
      height = Math.max(...boxes.map((b) => b.bottom)) - y
    const w = width < 0.0001 ? Math.max(0.01, 0.4 * height) : width
    const h = height < 0.0001 ? Math.max(0.01, 0.4 * width) : height
    return basis([w, 0, 0, h, x + (width - w) / 2, y + (height - h) / 2])
  }
  function store(space, o) {
    const [a, b, c, d, x, y] = space.values
    return check([a / o.w, b / o.h, c / o.w, d / o.h, (x - o.x) / o.w, (y - o.y) / o.h])
  }
  function recover(o) {
    if (!o.construction?.space) return null
    const [a, b, c, d, x, y] = check(o.construction.space)
    const values = [a * o.w, b * o.h, c * o.w, d * o.h, x * o.w + o.x, y * o.h + o.y]
    if (!o.rot && !o.plane) return basis(values)
    const s = PathStudio.scope()
    const transform = new s.Matrix()
    if (o.rot) transform.rotate(o.rot, new s.Point(o.x + o.w / 2, o.y + o.h / 2))
    if (o.plane) transform.append(new s.Matrix(...PlaneStudio.affine(o, true)))
    transform.append(new s.Matrix(...values))
    return basis(transform.values)
  }
  function same(os) {
    if (os.length < 2 || !os.every((o) => o.construction?.settings?.together && o.construction.space))
      return false
    const signature = JSON.stringify(os[0].construction.settings)
    const first = recover(os[0]).values
    return os
      .slice(1)
      .every(
        (o) =>
          JSON.stringify(o.construction.settings) === signature &&
          recover(o).values.every((v, i) => Math.abs(v - first[i]) < 0.001),
      )
  }
  return {
    names,
    grid,
    canResize,
    mesh,
    envelope,
    shape,
    resample,
    handles,
    lines,
    setPoint,
    check,
    basis,
    frame,
    store,
    recover,
    same,
  }
})()
