// Corners refer to the unmodified source nodes. Split the original cubic
// curves at their tangencies so that a later edit never rounds a previous cut.
function createCornerGeometry({ scope, paths, compound, num, int, check, one, pair, selectNodes }) {
  const kinds = ['round', 'smooth', 'chamfer', 'concave', 'notch']
  const cross = (a, b) => a.x * b.y - a.y * b.x
  const normal = (a) => new (scope().Point)(-a.y, a.x)
  const eps = 1e-6
  function read(a) {
    const c = { radius: num(a.radius ?? 12, 0, 5000), corner: one(a.corner ?? 'round', kinds) }
    if (a.nodes != null) {
      check(
        Array.isArray(a.nodes) && a.nodes.length > 0 && a.nodes.length <= 16000,
        'Choose a list of source corners.',
      )
      c.nodes = [...new Set(a.nodes.map((i) => int(i, 0, 15999)))]
    }
    if (a.cornerOverrides != null) {
      const seen = new Set()
      check(
        Array.isArray(a.cornerOverrides) && a.cornerOverrides.length <= 16000,
        'Choose up to 16,000 individual corner settings.',
      )
      c.cornerOverrides = a.cornerOverrides
        .map((item) => {
          check(
            item &&
              typeof item === 'object' &&
              !Array.isArray(item) &&
              Object.keys(item).every((k) => ['index', 'corner', 'radius'].includes(k)) &&
              (item.radius != null || item.corner != null),
            'Use a node index with a corner style or radius.',
          )
          const index = int(item.index, 0, 15999)
          check(!seen.has(index), 'Choose each corner only once.')
          seen.add(index)
          return {
            index,
            ...(item.corner != null ? { corner: one(item.corner, kinds) } : {}),
            ...(item.radius != null ? { radius: num(item.radius, 0, 5000) } : {}),
          }
        })
        .sort((u, v) => u.index - v.index)
    }
    return c
  }
  function attributes(a) {
    const allowed = a.nodes ? new Set(a.nodes) : null
    const override = new Map((a.cornerOverrides || []).map((o) => [o.index, o]))
    return (index) => {
      const local = override.get(index)
      return {
        corner: local?.corner ?? a.corner,
        radius: local?.radius ?? (!allowed || allowed.has(index) ? a.radius : 0),
      }
    }
  }
  function update(settings, indices, values) {
    const prior = attributes(settings)
    const changes = new Map((settings.cornerOverrides || []).map((o) => [o.index, o]))
    for (const i of indices) changes.set(i, { index: i, ...prior(i), ...values })
    settings.cornerOverrides = [...changes.values()].sort((a, b) => a.index - b.index)
  }
  // The center of a fillet lies on both offset curves. Newton iteration
  // solves for the two parameters using d(P+rN)/dt = (1-r*k) dP/dt.
  function tangent(c, t, r) {
    const p = c.getPointAtTime(t),
      u = c.getTangentAtTime(t)
    if (!u || !p || u.length < 0.9) return
    const factor = 1 - r * c.getCurvatureAtTime(t)
    if (!(factor > eps)) return
    return {
      p,
      u,
      center: p.add(normal(u).multiply(r)),
      derivative: c.getWeightedTangentAtTime(t).multiply(factor),
    }
  }
  function solve(v, r) {
    const a = v.before,
      b = v.after,
      d = r / v.tan,
      sign = v.sign
    let x = a.getTimeAt(a.length - d),
      y = b.getTimeAt(d)
    if (x == null || y == null) return
    for (let i = 0; i < 9; i++) {
      const left = tangent(a, x, r * sign),
        right = tangent(b, y, r * sign)
      if (!left || !right) return
      const diff = right.center.subtract(left.center)
      if (diff.length < eps * 0.1) {
        if (x < v.minTime - eps || y > v.maxTime + eps) return
        const turn = Math.atan2(sign * cross(left.u, right.u), left.u.dot(right.u))
        if (turn < eps || turn > Math.PI - eps) return
        return {
          x,
          y,
          start: left.p,
          end: right.p,
          center: left.center,
          entry: left.u,
          exit: right.u,
          turn,
          radius: r,
        }
      }
      const det = cross(left.derivative, right.derivative)
      if (Math.abs(det) < 1e-10) return
      x += cross(diff, right.derivative) / det
      y += cross(diff, left.derivative) / det
      if (!(x > 0 && x < 1 && y > 0 && y < 1)) return
    }
  }
  function locate(v, limit) {
    const before = v.before,
      after = v.after
    const circular = v.corner === 'round'
    if (circular && (!before.isStraight() || !after.isStraight())) {
      // Tight curves may have no solution at the requested radius. Keep the
      // largest local solution without stealing the neighboring corner.
      v.minTime = before.getTimeAt(before.length - v.left)
      v.maxTime = after.getTimeAt(v.right)
      const bound = Math.min(limit * v.tan, v.requested)
      let best = solve(v, bound)
      if (!best) {
        let lo = 0,
          hi = bound
        for (let i = 0; i < 13; i++) {
          const mid = (lo + hi) / 2
          const attempt = solve(v, mid)
          if (attempt) {
            best = attempt
            lo = mid
          } else hi = mid
        }
      }
      check(
        best && best.radius > eps,
        'This corner is too tight for a circular arc. Reduce its radius or choose Smooth.',
      )
      return best
    }
    const p = v.node.point
    const straightA = before.isStraight(),
      straightB = after.isStraight()
    const x = straightA ? 1 : before.getTimeAt(before.length - limit)
    const y = straightB ? 0 : after.getTimeAt(limit)
    const start = straightA ? p.subtract(v.entry.multiply(limit)) : before.getPointAtTime(x)
    const end = straightB ? p.add(v.exit.multiply(limit)) : after.getPointAtTime(y)
    const radius = circular ? limit * v.tan : limit
    const center = circular
      ? start.add(normal(v.entry).multiply(v.sign * radius))
      : start.add(end).subtract(p)
    return {
      start,
      end,
      x,
      y,
      center,
      turn: v.turn,
      radius,
      entry: before.getTangentAtTime(x),
      exit: after.getTangentAtTime(y),
    }
  }
  function nodeInfo(node, index, style) {
    const before = node.previous?.curve,
      after = node.next && node.curve
    const v = { node, index, corner: style.corner, requested: style.radius, available: false, want: 0 }
    if (!before || !after || Math.min(before.length, after.length) < eps) return v
    const entry = before.getTangentAtTime(1),
      exit = after.getTangentAtTime(0)
    if (!entry || !exit) return v
    const delta = Math.atan2(cross(entry, exit), entry.dot(exit)),
      turn = Math.abs(delta)
    if (turn < 1e-5 || turn > Math.PI - 1e-5) return v
    const tan = Math.tan((Math.PI - turn) / 2)
    const factor = style.corner === 'round' ? 1 / tan : 1
    const want = style.radius * factor
    return { ...v, available: true, before, after, entry, exit, sign: Math.sign(delta), turn, tan, want }
  }
  function calculate(p, settings) {
    const a = read(settings)
    if (a.nodes) selectNodes(p, a.nodes)
    const values = attributes(a),
      rows = []
    const groups = paths(p).map((path) => {
      const points = path.segments.map((node) => {
        const i = rows.length
        const v = nodeInfo(node, i, values(i))
        rows.push(v)
        return v
      })
      // Share a short edge in proportion to the two requested cuts. A lone
      // corner may occupy more than half of either adjacent edge.
      for (const c of path.curves) {
        const left = points[c.segment1.index],
          right = points[c.segment2.index]
        const room = c.length * (1 - 1e-6)
        const sum = left.want + right.want
        if (!sum) continue
        left.right = (room * left.want) / sum
        right.left = (room * right.want) / sum
      }
      return { path, points }
    })
    for (const change of a.cornerOverrides || [])
      check(rows[change.index]?.available, 'Choose an interior source node with a sharp turn.')
    for (const v of rows) {
      if (!v.available || v.want <= eps) continue
      const d = Math.min(v.left, v.right, v.want)
      if (d > eps) v.cut = locate(v, d)
    }
    return { rows, groups }
  }
  function joins(v) {
    const s = scope()
    const c = v.cut
    if (!c) return [v.node.clone()]
    const start = new s.Segment(c.start)
    const end = new s.Segment(c.end)
    const result = [start]
    if (v.corner === 'round') {
      // Split acute corners into circular arcs of at most ninety degrees.
      const pieces = Math.ceil((c.turn - 1e-8) / (Math.PI / 2))
      const angle = c.turn / pieces,
        handle = (4 / 3) * Math.tan(angle / 4) * c.radius
      let u = c.entry
      for (let j = 1; j <= pieces; j++) {
        result.at(-1).handleOut = u.multiply(handle)
        const last = j === pieces
        u = last ? c.exit : c.entry.rotate((v.sign * angle * j * 180) / Math.PI)
        const point = last ? end : new s.Segment(c.center.subtract(normal(u).multiply(v.sign * c.radius)))
        point.handleIn = u.multiply(-handle)
        result.push(point)
      }
      return result
    }
    if (v.corner === 'smooth') {
      const length = Math.min(c.radius * 0.83, c.start.getDistance(c.end) * 0.75)
      start.handleOut = c.entry.multiply(length)
      end.handleIn = c.exit.multiply(-length)
    } else if (v.corner === 'concave') {
      start.handleOut = c.end.subtract(v.node.point).multiply(0.55228475)
      end.handleIn = c.start.subtract(v.node.point).multiply(0.55228475)
    } else if (v.corner === 'notch') result.push(new s.Segment(c.center))
    result.push(end)
    return result
  }
  function build(p, a) {
    const { rows, groups } = calculate(p, a)
    check(
      rows.some((v) => v.available) || (!a.radius && !a.cornerOverrides?.length),
      'Select an open or closed path with a sharp turn.',
    )
    if (!rows.some((v) => v.cut)) {
      check(!a.radius || a.cornerOverrides?.length, 'Select an interior corner between two segments.')
      return p.clone({ insert: false })
    }
    const s = scope()
    const result = groups.map(({ path, points }) => {
      const pieces = points.map(joins)
      for (const c of path.curves) {
        const i = c.segment1.index,
          j = c.segment2.index
        const l = points[i].cut,
          r = points[j].cut
        if (!l && !r) continue
        const a = pieces[i].at(-1),
          b = pieces[j][0]
        if (c.isStraight()) {
          a.handleOut = [0, 0]
          b.handleIn = [0, 0]
        } else {
          const start = l?.y ?? 0,
            end = r?.x ?? 1
          check(start < end, 'The two corners overlap. Reduce their radii.')
          const part = c.getPart(start, end)
          a.handleOut = part.handle1
          b.handleIn = part.handle2
        }
      }
      return new s.Path({ insert: false, closed: path.closed, segments: pieces.flat() })
    })
    return compound(result, p.fillRule)
  }
  function describe(p, settings = {}) {
    return calculate(p, { radius: 0, ...settings }).rows.map((v) => {
      const c = v.cut,
        radius = c?.radius ?? 0
      return {
        index: v.index,
        point: pair(v.node.point),
        available: v.available,
        ...(v.available
          ? {
              corner: v.corner,
              requested: v.requested,
              radius,
              limited: radius + 1e-4 < v.requested,
              angle: 180 - (v.turn * 180) / Math.PI,
              curved: !v.before.isStraight() || !v.after.isStraight(),
              ...(c ? { handle: pair(c.center), start: pair(c.start), end: pair(c.end) } : {}),
            }
          : {}),
      }
    })
  }
  return { read, build, describe, kinds, attributes, update }
}
