// Distort the outlines at display time. Words, emphasis and paragraph
// settings stay on the text frame. The same geometry is used for outlining.
const LetterWarp = (() => {
  const W = VectorWarp
  const fmt = (v) => Math.round(v * 10000) / 10000
  const pair = (p) => fmt(p[0]) + ' ' + fmt(p[1])
  const mix = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
  function cubic(a, b, c, d, t) {
    const u = 1 - t,
      k = u * u * t * 3,
      j = 3 * u * t * t
    return [
      a[0] * u * u * u + b[0] * k + c[0] * j + d[0] * t * t * t,
      a[1] * u * u * u + b[1] * k + c[1] * j + d[1] * t * t * t,
    ]
  }
  function validate(v) {
    if (
      !v ||
      typeof v !== 'object' ||
      Array.isArray(v) ||
      !Object.hasOwn(W.names, v.type) ||
      Object.keys(v).some((k) => !['type', 'amount', 'flip', 'mesh', 'handles', 'gridSize'].includes(k)) ||
      (v.flip != null && typeof v.flip !== 'boolean')
    )
      throw Error('Choose a lettering warp and its controls.')
    const { type, ...options } = v
    const a = PathStudio.recipe({ ...options, action: 'warp', warp: type })
    PathStudio.mapped(a) // Invalid perspective corners must never reach the renderer.
    return { type: a.warp, amount: a.amount, flip: a.flip, ...(a.mesh ? { mesh: a.mesh } : {}) }
  }
  function edit(v, values) {
    if (!values || typeof values !== 'object' || Array.isArray(values))
      throw Error('Choose a lettering warp and its controls.')
    const a = { ...v, ...values }
    if (
      v &&
      values.type &&
      values.type !== v.type &&
      !values.mesh &&
      !(W.canResize(v.type) && W.canResize(values.type))
    )
      delete a.mesh
    return validate(a)
  }
  const commands = new Map()
  // The bundled font data contains only absolute M/L/Q/C and Z commands.
  function read(d) {
    if (commands.has(d)) return commands.get(d)
    const parts = Array.from(d.matchAll(/([MLQCZ])([^MLQCZ]*)/g), (m) => {
      const a = (m[2].match(/-?\d+/g) || []).map(Number)
      return [m[1], ...Array.from({ length: a.length / 2 }, (_, i) => [a[i * 2], a[i * 2 + 1]])]
    })
    if (commands.size >= 512) commands.delete(commands.keys().next().value)
    commands.set(d, parts)
    return parts
  }
  function local(o, g) {
    const a = g.angle || 0,
      c = Math.cos(a),
      s = Math.sin(a)
    const rotate = ([x, y]) => [g.x + c * x - s * y, g.y + s * x + c * y]
    const stretch = (o.glyphWidth || 100) / 100
    const shear =
      (g.italic ? stretch * Math.tan((11 * Math.PI) / 180) : 0) + Math.tan(((o.slant || 0) * Math.PI) / 180)
    const point = ([x, y]) => rotate([(x * stretch + y * shear) * g.scale, -y * g.scale])
    return { rotate, point }
  }
  // Fit each mapped interval at 0, 1/3, 2/3 and 1. Subdivide only where
  // a check between samples exceeds the subpixel error target.
  function fit(evaluate, a, b, p, q, depth, tol) {
    const v = evaluate(a + (b - a) / 3),
      w = evaluate(a + (2 * (b - a)) / 3)
    const m = [],
      n = []
    for (let i = 0; i < 2; i++) {
      const r = (27 * v[i] - 8 * p[i] - q[i]) / 6,
        t = (27 * w[i] - p[i] - 8 * q[i]) / 6
      m[i] = (2 * r - t) / 3
      n[i] = (2 * t - r) / 3
    }
    const error = (x, y) => Math.max(Math.abs(x[0] - y[0]), Math.abs(x[1] - y[1]))
    const mid = (a + b) / 2
    if (
      depth > 0 &&
      [1 / 6, 0.5, 5 / 6].some((t) => error(cubic(p, m, n, q, t), evaluate(a + (b - a) * t)) > tol)
    ) {
      const pt = evaluate(mid)
      return fit(evaluate, a, mid, p, pt, depth - 1, tol) + fit(evaluate, mid, b, pt, q, depth - 1, tol)
    }
    if (error(m, mix(p, q, 1 / 3)) < 0.0005 && error(n, mix(p, q, 2 / 3)) < 0.0005) return 'L' + pair(q)
    return 'C' + pair(m) + ' ' + pair(n) + ' ' + pair(q)
  }
  function path(parts, project, depth, tol) {
    let output = '',
      p,
      start
    for (const [command, ...args] of parts) {
      if (command === 'M') {
        start = p = args[0]
        output += 'M' + pair(project(p))
        continue
      }
      const q = command === 'Z' ? start : args.at(-1)
      if (!p || !q) continue
      if (command === 'Z' && p[0] === q[0] && p[1] === q[1]) {
        output += 'Z'
        continue
      }
      const sample =
        command === 'C'
          ? (t) => cubic(p, args[0], args[1], q, t)
          : command === 'Q'
            ? (t) => mix(mix(p, args[0], t), mix(args[0], q, t), t)
            : (t) => mix(p, q, t)
      output += fit((t) => project(sample(t)), 0, 1, project(p), project(q), depth, tol)
      if (command === 'Z') output += 'Z'
      p = q
    }
    return output
  }
  function prepare(o, glyphs, v = o.typeset?.warp) {
    if (!v) return null
    const map = PathStudio.mapped({ ...v, warp: v.type })
    let left = Infinity,
      top = Infinity,
      right = -Infinity,
      bottom = -Infinity
    const include = ([x, y]) => {
      left = Math.min(left, x)
      top = Math.min(top, y)
      right = Math.max(right, x)
      bottom = Math.max(bottom, y)
      return [x, y]
    }
    const parts = new Map(),
      origins = new Map()
    for (const g of glyphs) {
      const { rotate, point } = local(o, g)
      origins.set(g, rotate)
      if (!g.d) {
        if (g.missing) {
          include(rotate([0, -0.8 * g.fs]))
          include(rotate([g.width, 0.18 * g.fs]))
        }
        continue
      }
      const list = read(g.d).map(([k, ...points]) => [k, ...points.map((p) => include(point(p)))])
      parts.set(g, list)
    }
    if (!Number.isFinite(left + top + right + bottom) || right - left < 0.01 || bottom - top < 0.01) {
      left = top = 0
      right = Math.max(1, o.w)
      bottom = Math.max(1, o.h)
    }
    const width = right - left,
      height = bottom - top
    const frame = W.basis([width, 0, 0, height, left, top])
    const world = ([x, y]) => frame.page(v.flip ? [y, x] : [x, y])
    const project = (p) => {
      const point = frame.unit(p)
      const [x, y] = v.flip ? point.reverse() : point
      // Decorations and baselines can extend past the ink. Carry the
      // edge displacement outside the grid without clipping highlights
      // or crossing a perspective vanishing point.
      const u = Math.max(0, Math.min(1, x)),
        t = Math.max(0, Math.min(1, y))
      const [a, b] = map(u, t)
      return world([a + x - u, b + y - t])
    }
    const heavy = glyphs.length > 240
    const render = (ps) => path(ps, project, heavy ? 1 : 4, heavy ? 0.24 : 0.045)
    const ink = (g) => render(parts.get(g) || [])
    const decorate = (g, x, y, w, h) => {
      const pos = origins.get(g)
      const a = [
        ['M', pos([x, y])],
        ['L', pos([x + w, y])],
      ]
      if (h) a.push(['L', pos([x + w, y + h])], ['L', pos([x, y + h])], ['Z'])
      return render(a)
    }
    const point = (g) => project([g.x, g.y])
    const bounds = () => {
      const a = [0, 0],
        b = [o.w, o.h]
      const extent = ([x, y]) => {
        a[0] = Math.min(a[0], x)
        a[1] = Math.min(a[1], y)
        b[0] = Math.max(b[0], x)
        b[1] = Math.max(b[1], y)
      }
      for (let i = 0; i <= 24; i++) for (let j = 0; j <= 12; j++) extent(world(map(i / 24, j / 12)))
      if (v.mesh) for (const [i, j] of W.handles(v.type, v.mesh)) extent(world(v.mesh[i][j]))
      return [a[0], a[1], b[0] - a[0], b[1] - a[1]]
    }
    const position = (g, p) => project(origins.get(g)(p))
    return { ink, decorate, frame, map, world, point, position, bounds }
  }
  return { validate, edit, prepare }
})()
