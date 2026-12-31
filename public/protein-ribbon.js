// A schematic ribbon follows a moving frame in drawing space. Projection
// comes last, so turning a ribbon edge-on also turns its shading and width.
const ProteinRibbon = (() => {
  const diff = (a, b) => a.map((v, i) => v - b[i])
  const add = (a, b) => a.map((v, i) => v + b[i])
  const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0)
  const scale = (a, w) => a.map((v) => w * v)
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  function unit(a) {
    const len = Math.hypot(...a)
    return len < 1e-8 ? null : scale(a, 1 / len)
  }
  const perpendicular = (a, d) => unit(diff(a, scale(d, dot(a, d))))
  const fallback = (t) => perpendicular(Math.abs(t[1]) < 0.85 ? [0, 1, 0] : [1, 0, 0], t)
  const fraction = (a, b, t) => add(scale(a, 1 - t), scale(b, t))
  const round = (v) => Math.round(v * 100) / 100 || 0
  const types = { H: 1, E: 2 }
  const look = (v) => v.style === 'ribbon' || v.style === 'cartoon'
  // Preserve explicit breaks. A sheet uses the alternating, lateral component
  // of the backbone. A helix uses the local binormal. No geometry is used to
  // infer an annotation that the file did not supply.
  function trace(chain, v, rotate, orient) {
    const points = []
    for (let i = 0; i < chain.xyz.length; i += 3) points.push(chain.xyz.slice(i, i + 3))
    const marks = chain.secondary || ''
    const side = [],
      center = [],
      normal = [],
      tangent = []
    let lo = 0
    const type = (i) => (v.style === 'ribbon' ? 4 : types[marks[i]] || 0)
    for (const hi of [...chain.breaks, points.length]) {
      const at = (i) => points[Math.min(hi - 1, Math.max(lo, i))]
      let previous
      for (let j = lo; j < hi; j++) {
        const a = at(j - 1),
          b = at(j),
          c = at(j + 1)
        const t = unit(diff(c, a)) || unit(diff(c, b)) || unit(diff(b, a)) || [1, 0, 0]
        const mid = fraction(a, c, 0.5)
        const curve = diff(b, mid)
        const kind = type(j)
        const carry = previous && perpendicular(previous, t)
        let axis = kind === 2 ? perpendicular(curve, t) : unit(cross(t, curve))
        if (kind === 4 && carry && axis && Math.abs(dot(carry, axis)) < 0.32) axis = carry
        if (!axis) axis = carry || fallback(t)
        if (carry && dot(axis, carry) < 0) axis = scale(axis, -1)
        previous = axis
        side.push(axis)
        tangent.push(t)
        const strand = kind === 2 && j > lo && j < hi - 1
        center.push(strand ? fraction(b, mid, v.smooth * 0.48) : b)
      }
      const smooth = []
      for (let j = lo; j < hi; j++) {
        const t = tangent[j],
          kind = type(j)
        let a = side[j]
        if (kind === 2 || kind === 4) {
          let total = scale(a, 2)
          for (const k of [j - 1, j + 1])
            if (k >= lo && k < hi && type(k) === kind) total = add(total, side[k])
          a = perpendicular(total, t) || a
        }
        const twist = (v.twist * Math.PI) / 180
        if (twist) a = add(scale(a, Math.cos(twist)), scale(cross(t, a), Math.sin(twist)))
        smooth.push(a)
        normal.push(orient(...cross(t, a)))
      }
      for (let i = lo; i < hi; i++) side[i] = orient(...smooth[i - lo])
      lo = hi
    }
    const projected = center.map((q) => rotate(...q))
    const breaks = new Set(chain.breaks)
    const segment = (i) =>
      i <= 0 || i >= points.length || breaks.has(i) || type(i - 1) !== type(i) ? 0 : type(i)
    function rail(i) {
      const shape = segment(i)
      if (!shape) return null
      const start = segment(i - 1) !== shape,
        end = segment(i + 1) !== shape
      const arrow = shape === 2 && end
      const width = shape === 2 ? v.sheetWidth : shape === 1 ? v.helixWidth : v.ribbonWidth
      const n = unit(add(normal[i - 1], normal[i])) || normal[i]
      const face = dot(n, [-0.31, -0.42, 0.85])
      const nx = n[2]
      const lighting = Math.max(-1, Math.min(1, 0.52 * face + 0.22 * Math.abs(nx) - 0.2))
      const a = side[i - 1],
        b = side[i]
      const prev = start ? a : side[i - 2],
        next = end ? b : side[i + 1]
      const p = add(a, scale(diff(b, prev), v.smooth / 6))
      const q = add(b, scale(diff(a, next), v.smooth / 6))
      return { a, b, p, q, arrow, shape, start, end, lighting, width }
    }
    return { points: projected, rail }
  }
  // These are projected offsets, plus the two end flags. A fixed view can
  // keep this small list without any of the editable 3D drawing.
  function offsets(rail, width) {
    if (!rail) return null
    const { a, b, p, q, arrow, start, end } = rail
    const u = width * (arrow ? 0.88 : 0.5),
      v = arrow ? 0 : width * 0.5
    return [
      round(u * a[0]),
      round(u * a[1]),
      round(v * b[0]),
      round(v * b[1]),
      Number(start || arrow) + 2 * Number(end),
      ...(arrow ? [] : [round(u * p[0]), round(u * p[1]), round(v * q[0]), round(v * q[1])]),
    ]
  }
  function strip(s, settings, delta, width, shade) {
    const [paint, x, y, ax, ay, bx, by, X, Y] = s
    const [u, v, U, V, flags, p, q, r, t] = delta
    const side = (sign, rev = false) => {
      const points = [
        [x, y, u, v],
        [ax, ay, p ?? (2 * u + U) / 3, q ?? (2 * v + V) / 3],
        [bx, by, r ?? (u + 2 * U) / 3, t ?? (v + 2 * V) / 3],
        [X, Y, U, V],
      ]
      if (rev) points.reverse()
      const a = points.map(([x, y, u, v]) => round(x + sign * u) + ' ' + round(y + sign * v))
      return a[0] + 'C' + a.slice(1).join(' ')
    }
    const top = side(1),
      bottom = side(-1, true)
    const fill = 'M' + top + 'L' + bottom + 'Z'
    const center = 'M' + x + ' ' + y + 'C' + [ax, ay, bx, by, X, Y].join(' ')
    const line = (d, ink, w) => '<path d="' + d + '" stroke="' + ink + '" stroke-width="' + round(w) + '"/>'
    const edge = settings.edge * Math.min(width * 0.45, 7)
    const min = width * 0.12
    const rim = 'M' + top + (flags & 2 ? 'L' : 'M') + bottom + (flags & 1 ? 'L' + top.split('C')[0] : '')
    const ink = settings.ink
    // A very narrow centerline represents the edge of a strip seen end-on.
    // It also prevents cracks where projected cross sections turn over.
    let body = line(center, paint, min)
    body += '<path d="' + fill + '" fill="' + paint + '" stroke="' + paint + '" stroke-width="0.48"/>'
    if (settings.light > 0)
      body += line('M' + side(0.72), shade(paint, 0.42 * settings.light), width * 0.087)
    if (edge > 0) body += line(rim, ink, edge)
    return { body, rim: edge > 0 ? line(center, ink, min + 2 * edge) : '' }
  }
  return { trace, look, offsets, strip }
})()
