// Field colors stay parametric in the project. Standard gradients use SVG
// stops. Other fields use a portable embedded color tile inside the path.
const FieldPaint = (() => {
  const ramps = ['linear', 'radial', 'conical', 'diamond', 'square', 'mirror', 'spiral']
  const titles = {
    conical: 'Conical',
    mirror: 'Mirrored',
    diamond: 'Diamond',
    square: 'Square',
    spiral: 'Spiral',
    mesh: 'Color mesh',
    diffusion: 'Diffusion',
  }
  const spaces = { srgb: 'sRGB', linear: 'Linear RGB', oklab: 'Oklab', step: 'Hard steps' }
  const shapes = {
    point: 'Spot',
    line: 'Line',
    curve: 'Quadratic curve',
    ellipse: 'Ellipse',
    arc: 'Arc',
    polyline: 'Freehand',
    loop: 'Closed line',
  }
  const names = 'interpolation resolution sources grid nodes softness turns falloff aspect shear reverse'
  const check = (v, m = 'Check the color field settings.') => {
    if (!v) throw Error(m)
  }
  const num = (v, lo = 0, hi = 1) => {
    check(
      typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi,
      'Use values from ' + lo + ' to ' + hi + '.',
    )
    return v
  }
  const int = (v, lo, hi) => {
    check(Number.isInteger(v))
    return num(v, lo, hi)
  }
  const keys = (v, l) => {
    check(v && typeof v === 'object' && !Array.isArray(v))
    for (const k of Object.keys(v)) check(l.split(' ').includes(k), 'Unknown color field setting ' + k)
  }
  const pick = (v, m) => {
    check(Object.hasOwn(m, v), 'Choose a listed color field option.')
    return v
  }
  const clip = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v))
  const ease = (t) => t * t * (3 - 2 * t)
  const pos = (x, r) => x * (1 - r) + ease(x) * r
  const colors = ['#373F8D', '#3E92BF', '#BFE4E4', '#6AD6AF', '#F2D677', '#C94879']
  const rgba = (c, a, space) => {
    const C = ColorBook
    const values = space === 'oklab' ? C.lab(c) : space === 'linear' ? C.rgb(c).map(C.linear) : C.rgb(c)
    return [...values, a]
  }
  const rgb = (vec, space) => {
    const C = ColorBook
    if (space === 'oklab') return C.linearLab(vec[0], vec[1], vec[2]).map(C.gamma)
    return space === 'linear' ? vec.slice(0, 3).map(C.gamma) : vec.slice(0, 3)
  }
  function rampAt(stops, t, space = 'srgb') {
    let i = stops.findIndex((v) => v[0] > t)
    if (i <= 0) {
      const [, c, a = 1] = i === 0 ? stops[0] : stops.at(-1)
      return [c, a]
    }
    const [x, a, u = 1, m = 0.5] = stops[i - 1],
      [y, b, v = 1] = stops[i]
    let f = (t - x) / (y - x)
    if (space === 'step') f = 0
    else if (m !== 0.5) f = f ** (-Math.LN2 / Math.log(m))
    const l = rgba(a, u, space),
      h = rgba(b, v, space)
    const z = l.map((value, j) => value + (h[j] - value) * f)
    return [ColorBook.encode(rgb(z, space)), z[3]]
  }
  // Preserve discontinuities at coincident stops. Midpoints are the distance
  // at which the two adjacent colors contribute equally.
  function gradientStops(p) {
    const stops = p.stops,
      space = p.interpolation || 'srgb'
    if (space === 'srgb' && stops.every((v) => v.length < 4 || v[3] === 0.5)) return stops
    const result = []
    for (let j = 0; j < stops.length - 1; j++) {
      const [a, c, u, m = 0.5] = stops[j],
        [b] = stops[j + 1]
      result.push([a, c, u])
      if (b === a) continue
      if (space === 'step') {
        result.push([b, c, u])
        continue
      }
      const n = space === 'srgb' && m === 0.5 ? 1 : 24
      for (let i = 1; i < n; i++) {
        const t = a + ((b - a) * i) / n
        result.push([t, ...rampAt(stops, t, space)])
      }
    }
    result.push(stops.at(-1))
    return result
  }
  function seed(shape = 'point', color = '#FFE7AE', index = 0) {
    const dy = (((index + 1) % 5) - 2) * 0.08
    const points = {
      point: [[0.45 + dy, 0.5 - dy]],
      line: [
        [0.2, 0.3 + dy],
        [0.8, 0.7 + dy],
      ],
      curve: [
        [0.1, 0.64 + dy],
        [0.38, 0.05 + dy],
        [0.87, 0.41 + dy],
      ],
      ellipse: [
        [0.25, 0.25 + dy],
        [0.75, 0.75 + dy],
      ],
      arc: [
        [0.12, 0.15 + dy],
        [0.89, 0.9 + dy],
      ],
      polyline: [
        [0.1, 0.5 + dy],
        [0.35, 0.27 + dy],
        [0.55, 0.57 + dy],
        [0.9, 0.37 + dy],
      ],
      loop: [
        [0.16, 0.5 + dy],
        [0.38, 0.25 + dy],
        [0.72, 0.27 + dy],
        [0.85, 0.68 + dy],
        [0.39, 0.8 + dy],
      ],
    }
    return {
      shape,
      color,
      opacity: 1,
      reach: 0.27,
      points: points[shape],
      ...(shape === 'arc' ? { from: 184, to: 330 } : {}),
    }
  }
  function initial() {
    return [
      {
        ...seed('curve', '#ECFCFF'),
        reach: 0.3,
        points: [
          [0.12, 0.56],
          [0.19, 0.13],
          [0.66, 0.15],
        ],
      },
      {
        ...seed('arc', '#273E7B'),
        reach: 0.55,
        from: 15,
        to: 131,
        points: [
          [0.07, 0.06],
          [0.96, 0.97],
        ],
      },
      { ...seed('point', '#8AE3D2'), reach: 0.36, points: [[0.58, 0.44]] },
    ]
  }
  function source(v) {
    keys(v, 'shape points color opacity reach from to')
    const shape = pick(v.shape ?? 'point', shapes)
    const n = { point: 1, line: 2, ellipse: 2, arc: 2, curve: 3 }[shape]
    const pts = v.points
    check(
      Array.isArray(pts) &&
        (n ? pts.length === n : pts.length >= (shape === 'loop' ? 3 : 2) && pts.length <= 64),
      'Supply ' + (n || 'up to 64') + ' positions for the ' + shapes[shape].toLowerCase() + '.',
    )
    const result = {
      shape,
      points: pts.map((p) => {
        check(Array.isArray(p) && p.length === 2, 'Use [x, y] positions.')
        return p.map((f) => num(f, -3, 4))
      }),
      color: ColorBook.hex(v.color ?? '#FFFFFF'),
      opacity: num(v.opacity ?? 1),
      reach: num(v.reach ?? 0.25, 0.008, 4),
    }
    if (shape === 'arc') {
      result.from = num(v.from ?? 0, -720, 720)
      result.to = num(v.to ?? 180, -720, 720)
    }
    return result
  }
  function mesh(grid, color, old) {
    const [cols, rows] = grid
    return Array.from({ length: rows * cols }, (_, i) => {
      const x = (i % cols) / (cols - 1),
        y = Math.floor(i / cols) / (rows - 1)
      if (old) {
        const sample = sampleMesh(old, x, y)
        if (sample) return { x, y, color: sample[0], opacity: sample[1] }
      }
      return {
        x,
        y,
        color: !i
          ? color
          : ColorBook.mix(ColorBook.mix(color, '#77DAEA', x), ColorBook.mix('#653282', '#F3B591', x), y),
        opacity: 1,
      }
    })
  }
  const quad = (p, i) => [p.nodes[i], p.nodes[i + 1], p.nodes[i + p.grid[0] + 1], p.nodes[i + p.grid[0]]]
  function cells(p) {
    const [cols, rows] = p.grid
    const list = []
    for (let y = 0; y < rows - 1; y++) for (let x = 0; x < cols - 1; x++) list.push(quad(p, y * cols + x))
    return list
  }
  function validMesh(p) {
    for (const corners of cells(p)) {
      for (let i = 0; i < 4; i++) {
        const a = corners[i],
          b = corners[(i + 1) % 4],
          c = corners[(i + 2) % 4]
        if ((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) < 1e-5) return false
      }
    }
    return true
  }
  function read(v, p) {
    const t = p.type
    const field = ['mesh', 'diffusion'].includes(t)
    p.interpolation = pick(v.interpolation ?? (field ? 'oklab' : 'srgb'), spaces)
    if (t === 'linear' || t === 'radial') return p
    p.resolution = int(v.resolution ?? (field ? 384 : 512), 64, 1536)
    if (t === 'conical') {
      p.aspect = num(v.aspect ?? 1, 0.01, 100)
      p.shear = num(v.shear ?? 0, -89.9, 89.9)
      check(
        v.reverse == null || typeof v.reverse === 'boolean',
        'Choose whether to reverse the conical gradient.',
      )
      p.reverse = !!v.reverse
    }
    if (t === 'spiral') p.turns = num(v.turns ?? 1.5, -20, 20)
    if (t === 'diffusion') {
      p.resolution = Math.min(p.resolution, 768)
      const list = v.sources ?? initial()
      check(Array.isArray(list) && list.length >= 1 && list.length <= 24, 'Use 1–24 diffusion sources.')
      p.sources = list.map(source)
      p.falloff = num(v.falloff ?? 2, 1, 6)
    } else if (t === 'mesh') {
      const g = v.grid ?? [3, 3]
      check(Array.isArray(g) && g.length === 2, 'Give the number of columns and rows.')
      p.grid = g.map((n) => int(n, 2, 8))
      const [cols, rows] = p.grid
      const nodes = v.nodes ?? mesh(p.grid, p.color)
      check(
        Array.isArray(nodes) && nodes.length === cols * rows,
        'Give one color node at each grid position.',
      )
      p.nodes = nodes.map((v, i) => {
        keys(v, 'x y color opacity')
        const col = i % cols,
          row = Math.floor(i / cols)
        const x = num(v.x ?? col / (cols - 1)),
          y = num(v.y ?? row / (rows - 1))
        check(
          (col !== 0 || x === 0) &&
            (col !== cols - 1 || x === 1) &&
            (row !== 0 || y === 0) &&
            (row !== rows - 1 || y === 1),
          'Keep border nodes on their side of the mesh.',
        )
        return { x, y, color: ColorBook.hex(v.color), opacity: num(v.opacity ?? 1) }
      })
      check(validMesh(p), 'Keep each mesh cell convex. Move the node closer to its original position.')
      p.softness = num(v.softness ?? 0.7)
    }
    return p
  }
  // Invert each bilinear quadrilateral analytically. The positive
  // Jacobian picks the root on the convex patch, even close to a corner.
  function patch(q, space, softness) {
    const [a, b, c, d] = q
    const ex = b.x - a.x,
      ey = b.y - a.y,
      fx = d.x - a.x,
      fy = d.y - a.y
    const gx = c.x - b.x - fx,
      gy = c.y - b.y - fy
    const det = ex * fy - ey * fx,
      A = ex * gy - ey * gx
    const l = q.map((n) => rgba(n.color, n.opacity, space))
    return (x, y, out) => {
      x -= a.x
      y -= a.y
      const B = det - (x * gy - y * gx),
        C = y * fx - x * fy
      const discriminant = B * B - 4 * A * C
      if (discriminant < 0) return false
      const root = Math.sqrt(discriminant)
      let u = B >= 0 ? (-2 * C) / (B + root) : (-B + root) / (2 * A)
      const hx = fx + gx * u,
        hy = fy + gy * u
      let v = ((x - ex * u) * hx + (y - ey * u) * hy) / (hx * hx + hy * hy)
      if (!Number.isFinite(u) || !Number.isFinite(v)) return false
      if (u < -0.00001 || v < -0.00001 || u > 1.00001 || v > 1.00001) return false
      if (space === 'step') {
        u = Math.round(u)
        v = Math.round(v)
      } else {
        u = pos(clip(u), softness)
        v = pos(clip(v), softness)
      }
      for (let j = 0; j < 4; j++)
        out[j] = (1 - v) * ((1 - u) * l[0][j] + u * l[1][j]) + v * ((1 - u) * l[3][j] + u * l[2][j])
      return true
    }
  }
  function sampleMesh(p, x, y) {
    const out = []
    for (const q of cells(p))
      if (patch(q, p.interpolation, p.softness)(x, y, out))
        return [ColorBook.encode(rgb(out, p.interpolation)), clip(out[3])]
    return null
  }
  function trace(s) {
    const { points: g, shape: k } = s,
      [a, b, c] = g
    if (k === 'loop') return [...g, a]
    if (k === 'curve')
      return Array.from({ length: 25 }, (_, i) => {
        const u = i / 24,
          v = 1 - u
        return [0, 1].map((j) => v * v * a[j] + 2 * u * v * b[j] + u * u * c[j])
      })
    if (k === 'arc' || k === 'ellipse') {
      const start = k === 'arc' ? s.from : 0,
        turn = k === 'arc' ? s.to - s.from : 360
      const count = Math.max(8, Math.min(90, Math.ceil(Math.abs(turn) / 7)))
      return Array.from({ length: count + 1 }, (_, i) => {
        const t = ((start + (turn * i) / count) * Math.PI) / 180
        return [
          (a[0] + b[0] + Math.abs(b[0] - a[0]) * Math.cos(t)) / 2,
          (a[1] + b[1] + Math.abs(b[1] - a[1]) * Math.sin(t)) / 2,
        ]
      })
    }
    return g
  }

  // Squared Euclidean distance to each source curve. Two lower-envelope
  // passes keep the cost linear in tile area, even for long freehand marks.
  function distance(s, n) {
    const h = Math.ceil(n * 0.3)
    const size = n + 2 * h
    const chain = trace(s)
    const result = new Float32Array(n * n)
    if (chain.length === 1) {
      const [a, b] = chain[0]
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) result[j * n + i] = ((i + 0.5) / n - a) ** 2 + ((j + 0.5) / n - b) ** 2
      return result
    }
    const field = new Float32Array(size * size).fill(Infinity)
    const labels = new Int16Array(size * size).fill(-1)
    const draw = (x, y, id) => {
      x = x * n + h - 0.5
      y = y * n + h - 0.5
      const u = Math.floor(x),
        v = Math.floor(y)
      for (let q = v; q <= v + 1; q++)
        for (let p = u; p <= u + 1; p++) {
          if (p < 0 || q < 0 || p >= size || q >= size) continue
          const j = q * size + p
          const d = (x - p) ** 2 + (y - q) ** 2
          if (d < field[j]) {
            field[j] = d
            labels[j] = id
          }
        }
    }
    draw(...chain[0], 0)
    const edges = [],
      segments = []
    for (let i = 1; i < chain.length; i++) {
      const [a, b] = chain[i - 1],
        [x, y] = chain[i],
        dx = x - a,
        dy = y - b
      const count = Math.max(1, Math.ceil(1.7 * n * Math.hypot(dx, dy)))
      for (let j = 1; j <= count; j++) draw(a + (dx * j) / count, b + (dy * j) / count, i - 1)
      const edge = [a, b, dx, dy, dx * dx + dy * dy || 1]
      segments.push(edge)
      if (Math.min(a, b, x, y) < -0.28 || Math.max(a, b, x, y) > 1.28) edges.push(edge)
    }
    const ids = new Int16Array(size)
    const loc = new Int32Array(size),
      until = new Float64Array(size + 1),
      f = new Float64Array(size)
    function pass(start, stride) {
      let k = -1
      for (let i = 0, ix = start; i < size; i++, ix += stride) {
        f[i] = field[ix]
        ids[i] = labels[ix]
        if (!Number.isFinite(f[i])) continue
        let at = -Infinity
        while (k >= 0) {
          const q = loc[k]
          at = ((f[i] - f[q]) / (i - q) + i + q) * 0.5
          if (at > until[k]) break
          k--
        }
        loc[++k] = i
        until[k] = k ? at : -Infinity
      }
      if (k < 0) return
      until[k + 1] = Infinity
      let j = 0
      for (let i = 0, ix = start; i < size; i++, ix += stride) {
        while (until[j + 1] < i) j++
        const q = loc[j]
        field[ix] = (i - q) ** 2 + f[q]
        labels[ix] = ids[q]
      }
    }
    for (let i = 0; i < size; i++) pass(i * size, 1)
    for (let i = h; i < n + h; i++) pass(i, size)
    // Project onto the winning segment and neighbors in continuous
    // coordinates, so a scaled highlight never acquires pixel stair steps.
    const squared = (s, x, y) => {
      const u = x - s[0],
        v = y - s[1],
        t = clip((u * s[2] + v * s[3]) / s[4])
      return (u - t * s[2]) ** 2 + (v - t * s[3]) ** 2
    }
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const x = (i + 0.5) / n,
          y = (j + 0.5) / n
        const win = labels[(j + h) * size + i + h]
        let best = Infinity
        if (win >= 0)
          for (let k = Math.max(win - 1, 0); k <= Math.min(win + 1, segments.length - 1); k++)
            best = Math.min(best, squared(segments[k], x, y))
        for (let r = 0; r < edges.length; r++) best = Math.min(best, squared(edges[r], x, y))
        result[j * n + i] = best
      }
    return result
  }
  function diffuse(p, n, out) {
    const space = p.interpolation
    const total = n * n,
      bg = rgba(p.color, 1, space)
    const a = new Float32Array(total * 5)
    for (let i = 0; i < total; i++) {
      const k = i * 5
      a[k] = bg[0]
      a[k + 1] = bg[1]
      a[k + 2] = bg[2]
      a[k + 3] = 1
      a[k + 4] = 1
    }
    for (const s of p.sources) {
      const f = distance(s, n)
      const c = rgba(s.color, s.opacity, space)
      const r2 = s.reach ** 2
      for (let i = 0; i < total; i++) {
        const k = i * 5
        const ratio = r2 / Math.max(f[i], 1e-10)
        const weight = p.falloff === 2 ? ratio : ratio ** (p.falloff / 2)
        if (space === 'step') {
          if (weight > a[k + 4]) {
            for (let j = 0; j < 4; j++) a[k + j] = c[j]
            a[k + 4] = weight
          }
        } else {
          for (let j = 0; j < 4; j++) a[k + j] += c[j] * weight
          a[k + 4] += weight
        }
      }
    }
    const tmp = [0, 0, 0, 0]
    for (let i = 0; i < total; i++) {
      for (let j = 0; j < 4; j++) tmp[j] = a[5 * i + j] / (space === 'step' ? 1 : a[5 * i + 4])
      output(out, i * 4, tmp, space)
    }
  }
  function output(out, i, z, space) {
    let r = z[0],
      g = z[1],
      b = z[2]
    if (space === 'oklab') [r, g, b] = ColorBook.linearLab(r, g, b)
    if (space === 'linear' || space === 'oklab') {
      r = ColorBook.gamma(r)
      g = ColorBook.gamma(g)
      b = ColorBook.gamma(b)
    }
    out[i] = r * 255
    out[i + 1] = g * 255
    out[i + 2] = b * 255
    out[i + 3] = z[3] * 255
  }
  function patches(p, n, out) {
    const tmp = [0, 0, 0, 0]
    for (const q of cells(p)) {
      const x = q.map((v) => v.x * n),
        y = q.map((v) => v.y * n)
      const fromX = Math.floor(Math.min(...x)),
        toX = Math.ceil(Math.max(...x))
      const fromY = Math.floor(Math.min(...y)),
        toY = Math.ceil(Math.max(...y))
      const value = patch(q, p.interpolation, p.softness)
      for (let j = fromY; j < toY; j++)
        for (let i = fromX; i < toX; i++) {
          if (value((i + 0.5) / n, (j + 0.5) / n, tmp)) output(out, (j * n + i) * 4, tmp, p.interpolation)
        }
    }
  }
  // Paint coordinates are fractions of the untransformed shape. A conical
  // gradient needs both basis vectors when the shape is stretched or mirrored.
  function crossAxis(p) {
    const [x, y] = p.start,
      dx = p.end[0] - x,
      dy = p.end[1] - y
    const cone = p.type === 'conical'
    const ratio = cone ? (p.aspect ?? 1) * (p.reverse ? -1 : 1) : (p.radius ?? 1)
    const shear = cone ? Math.tan(((p.shear || 0) * Math.PI) / 180) : 0
    return [x + ratio * (shear * dx - dy), y + ratio * (shear * dy + dx)]
  }
  function axisValues(dx, dy, ux, uy) {
    const norm = dx * dx + dy * dy,
      cross = dx * uy - dy * ux
    if (norm < 1e-14 || Math.abs(cross) < 1e-14) return
    const dot = dx * ux + dy * uy
    const aspect = Math.abs(cross) / norm,
      shear = (Math.atan(dot / cross) * 180) / Math.PI
    return { aspect, shear, reverse: cross < 0 }
  }
  function updateAxis(p, point, perpendicular = false) {
    const [x, y] = p.start
    const spec = axisValues(p.end[0] - x, p.end[1] - y, point[0] - x, point[1] - y)
    if (!spec) return
    if (p.type === 'radial') p.radius = Math.max(0.01, Math.min(10, spec.aspect))
    if (p.type === 'conical') {
      p.aspect = Math.max(0.01, Math.min(100, spec.aspect))
      p.reverse = spec.reverse
      p.shear = perpendicular ? 0 : Math.min(89.9, Math.max(-89.9, spec.shear))
    }
  }
  // Conical stops run around the two editable axes. On a spiral the
  // guide uses a fixed radius so position includes the turn offset there.
  function sweepRing(p) {
    const type = p.type || p.kind
    if (!['spiral', 'conical'].includes(type)) return
    const a = p.start,
      u = [p.end[0] - a[0], p.end[1] - a[1]]
    const other = crossAxis({ ...p, type })
    const v = [other[0] - a[0], other[1] - a[1]]
    const det = u[0] * v[1] - u[1] * v[0]
    if (Math.abs(det) < 1e-10) return
    const r = 0.78,
      shift = type === 'spiral' ? r * (p.turns ?? 1.5) : 0
    const point = (t) => {
      const phase = (t - shift) * 2 * Math.PI
      return [0, 1].map((i) => a[i] + r * (u[i] * Math.cos(phase) + v[i] * Math.sin(phase)))
    }
    function drag(t, dx, dy) {
      const current = point(t)
      const x = current[0] + dx - a[0],
        y = current[1] + dy - a[1]
      const b = (x * v[1] - y * v[0]) / det,
        c = (y * u[0] - x * u[1]) / det
      if (Math.hypot(b, c) < 1e-6) return t
      const next = Math.atan2(c, b) / (2 * Math.PI) + shift
      return clip(next + Math.round(t - next))
    }
    function path(map) {
      return 'M' + Array.from({ length: 96 }, (_, i) => map(point(i / 96)).join(' ')).join('L') + 'Z'
    }
    return { point, drag, path }
  }
  function radial(p, n, out) {
    const cone = p.type === 'conical'
    const shear = cone ? Math.tan(((p.shear || 0) * Math.PI) / 180) : 0
    const aspect = cone ? (p.aspect ?? 1) * (p.reverse ? -1 : 1) : 1
    const [u, v] = p.start,
      dx = p.end[0] - u,
      dy = p.end[1] - v
    const [left, top, width, height] = p.region || [0, 0, 1, 1]
    const norm = Math.max(1e-10, dx * dx + dy * dy),
      size = 2048
    const ramp = new Uint8ClampedArray((size + 1) * 4)
    for (let i = 0; i <= size; i++) {
      const [c, a] = rampAt(p.stops, i / size, p.interpolation)
      const [r, g, b] = ColorBook.bytes(c)
      ramp[4 * i] = r
      ramp[4 * i + 1] = g
      ramp[4 * i + 2] = b
      ramp[4 * i + 3] = a * 255
    }
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const a = left + (width * (i + 0.5)) / n - u,
          b = top + (height * (j + 0.5)) / n - v
        const x = (a * dx + b * dy) / norm,
          y = (b * dx - a * dy) / norm
        let t
        if (p.type === 'diamond') t = Math.abs(x) + Math.abs(y)
        else if (p.type === 'square') t = Math.max(Math.abs(x), Math.abs(y))
        else if (p.type === 'mirror') t = Math.abs(x)
        else {
          t = Math.atan2(y / aspect, x - y * shear) / (2 * Math.PI)
          if (p.type === 'spiral') t += Math.hypot(x, y) * p.turns
          t -= Math.floor(t)
        }
        if (p.spread === 'reflect') t = 1 - Math.abs((t % 2) - 1)
        else if (p.spread === 'repeat') t -= Math.floor(t)
        const l = Math.round(clip(t) * size) * 4,
          k = 4 * (j * n + i)
        out[k] = ramp[l]
        out[k + 1] = ramp[l + 1]
        out[k + 2] = ramp[l + 2]
        out[k + 3] = ramp[l + 3]
      }
  }
  function pixels(p, n = p.resolution) {
    int(n, 16, 1536)
    const out = new Uint8ClampedArray(n * n * 4)
    if (p.type === 'mesh') patches(p, n, out)
    else if (p.type === 'diffusion') {
      // Diffusion is deliberately band limited. Extra resolution adds little
      // after color quantization and can otherwise crowd out large documents.
      diffuse(p, n, out)
    } else radial(p, n, out)
    return out
  }
  const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
    for (let j = 0; j < 8; j++) i = i & 1 ? (i >>> 1) ^ 0xedb88320 : i >>> 1
    return i
  })
  function chunk(type, data) {
    const part = new Uint8Array(data.length + 12),
      view = new DataView(part.buffer)
    view.setUint32(0, data.length)
    for (let i = 0; i < 4; i++) part[i + 4] = type.charCodeAt(i)
    part.set(data, 8)
    let crc = 0xffffffff
    for (let i = 4; i < part.length - 4; i++) crc = crcTable[(crc ^ part[i]) & 255] ^ (crc >>> 8)
    view.setUint32(part.length - 4, crc ^ 0xffffffff)
    return part
  }
  function png(rgba, width = Math.sqrt(rgba.length / 4), height = width) {
    if (
      !Number.isInteger(width) ||
      !Number.isInteger(height) ||
      width < 1 ||
      height < 1 ||
      width * height * 4 !== rgba.length
    )
      throw Error('Check raster image dimensions.')
    const stride = 4 * width
    const header = new Uint8Array(13),
      view = new DataView(header.buffer)
    view.setUint32(0, width)
    view.setUint32(4, height)
    header[8] = 8
    header[9] = 6
    const rows = new Uint8Array(height * (stride + 1))
    let offset = 0
    for (let y = 0; y < height; y++) {
      rows[offset++] = 1
      for (let x = 0; x < stride; x++) {
        const k = y * stride + x
        rows[offset++] = rgba[k] - (x >= 4 ? rgba[k - 4] : 0)
      }
    }
    const blocks = [
      new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk('IHDR', header),
      chunk('IDAT', CellfolioZip.zlibSync(rows, { level: 3 })),
      chunk('IEND', new Uint8Array()),
    ]
    const result = new Uint8Array(blocks.reduce((sum, v) => sum + v.length, 0))
    offset = 0
    for (const b of blocks) {
      result.set(b, offset)
      offset += b.length
    }
    return 'data:image/png;base64,' + ColorBook.b64(result)
  }
  const cache = new Map()
  let bytes = 0,
    quick = false
  function tile(p, fast = false) {
    const n = fast ? Math.min(p.resolution, 128) : p.resolution
    const key = JSON.stringify({
      ...p,
      resolution: n,
      name: undefined,
      opacity: undefined,
      blend: undefined,
    })
    if (cache.has(key)) {
      const v = cache.get(key)
      cache.delete(key)
      cache.set(key, v)
      return v
    }
    const result = png(pixels(p, n))
    bytes += result.length
    cache.set(key, result)
    while (bytes > 12000000 || cache.size > 80) {
      const first = cache.keys().next().value
      bytes -= cache.get(first).length
      cache.delete(first)
    }
    return result
  }
  // Field geometry stays in object coordinates. The padded image includes
  // outside strokes without stretching a sweep or shifting its center.
  function fadeImage(m, o, pad) {
    const inset = m.extend ? pad : 0
    const width = o.w + 2 * inset,
      height = o.h + 2 * inset
    const color = m.invert ? '#000000' : '#ffffff'
    const levels = m.levels || [
      [0, 1],
      [1, 0],
    ]
    const src = tile(
      {
        type: m.kind,
        start: m.start,
        end: m.end,
        aspect: m.aspect,
        shear: m.shear,
        reverse: m.reverse,
        turns: m.turns,
        resolution: m.resolution,
        interpolation: m.interpolation,
        spread: m.spread || 'pad',
        stops: levels.map(([at, opacity, mid]) => [at, color, opacity, mid ?? 0.5]),
        region: [-inset / o.w, -inset / o.h, width / o.w, height / o.h],
      },
      quick,
    )
    return (
      '<image x="' +
      -inset +
      '" y="' +
      -inset +
      '" width="' +
      width +
      '" height="' +
      height +
      '" preserveAspectRatio="none" href="' +
      src +
      '"/>'
    )
  }
  function pattern(p, id) {
    const src = tile(p, quick)
    return (
      '<pattern id="' +
      id +
      '" width="1" height="1" patternUnits="objectBoundingBox" viewBox="0 0 1 1" preserveAspectRatio="none"><image width="1" height="1" preserveAspectRatio="none" href="' +
      src +
      '"/></pattern>'
    )
  }
  function draft(fn) {
    quick = true
    try {
      return fn()
    } finally {
      quick = false
    }
  }
  function guide() {
    return {
      types: titles,
      interpolation: spaces,
      axes: 'Radial gradients use radius for the perpendicular axis ratio (0.01–10). Conical fills, strokes and gradientOverlay effects use aspect (0.01–100), shear in degrees (−89.9 to 89.9) and reverse to sweep counterclockwise. The first axis runs from start to end.',
      ramp: 'Use stops [offset, color, opacity, midpoint] in order from 0 to 1. Opacity and midpoint are optional. The midpoint fraction (0.01–0.99) sets the 50% blend position before the next stop.',
      curves:
        'Each diffusion source uses normalized points, a color, opacity and reach. For a curve use start, control and end. For an ellipse or arc use opposite box corners and optional from / to angles in degrees. The paint color supplies the background.',
      sourceShapes: shapes,
      mesh: 'grid is [columns, rows] from 2 to 8. Provide nodes {x, y, color, opacity} row by row. x, y are optional for regular spacing. Keep edges on their side and every patch convex. softness ranges from 0–1.',
      examples: [
        { kind: 'fill', type: 'diffusion', color: '#7195D0', sources: initial() },
        { kind: 'fill', type: 'mesh', grid: [3, 3] },
        {
          kind: 'fill',
          type: 'conical',
          start: [0.5, 0.5],
          end: [0.5, 0],
          interpolation: 'oklab',
          stops: [
            [0, '#E97280'],
            [0.5, '#4A57C6'],
            [1, '#E97280'],
          ],
        },
      ],
      output:
        'Linear and elliptical radial gradients use SVG stops. Other types embed a sampled PNG inside a vector path. Set resolution from 64 to 1536 pixels per side, up to 768 for diffusion.',
    }
  }
  return {
    ramps,
    titles,
    spaces,
    shapes,
    names,
    colors,
    seed,
    initial,
    trace,
    mesh,
    validMesh,
    read,
    rampAt,
    crossAxis,
    sweepRing,
    axisValues,
    updateAxis,
    gradientStops,
    pattern,
    fadeImage,
    png,
    pixels,
    draft,
    guide,
    distance,
    sampleMesh,
  }
})()
