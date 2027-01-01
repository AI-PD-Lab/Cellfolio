// Pure document-space geometry, shared by pointer tools and the inspector.
function createGeometry(groupOf = (o) => o.group) {
  const rad = (a) => (a * Math.PI) / 180
  function rotate(x, y, angle) {
    const c = Math.cos(rad(angle)),
      s = Math.sin(rad(angle))
    return [x * c - y * s, x * s + y * c]
  }
  function extent(points) {
    const xs = points.map((p) => p[0]),
      ys = points.map((p) => p[1])
    const x = Math.min(...xs),
      y = Math.min(...ys)
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
  }
  const ends = (o) => [
    [o.x, o.y],
    [o.x + o.w, o.y + o.h],
  ]
  function bounds(o) {
    if (o.plane) return extent(PlaneStudio.corners(o))
    if (o.route && typeof Routes !== 'undefined') return Routes.bounds(o)
    const { w, h, x, y } = o
    const points = ['line', 'arrow', 'leader'].includes(o.kind)
      ? [
          [o.rx ? w : 0, o.ry ? h : 0],
          [o.rx ? 0 : w, o.ry ? 0 : h],
        ]
      : [
          [0, 0],
          [w, 0],
          [w, h],
          [0, h],
        ]
    return extent(
      points.map(([u, v]) => {
        const [a, b] = rotate(u - w / 2, v - h / 2, o.rot || 0)
        return [x + w / 2 + a, y + h / 2 + b]
      }),
    )
  }
  const box = (items) => extent(items.flatMap((o) => ends(bounds(o))))
  function units(items) {
    const groups = new Map()
    for (const o of items) {
      const group = groupOf(o)
      const k = group ? 'g:' + group : 'o:' + o.id
      if (!groups.has(k)) groups.set(k, [])
      groups.get(k).push(o)
    }
    return [...groups.values()].map((items) => ({ ...box(items), items }))
  }
  function marqueeParts(o) {
    if (
      o.kind === 'text' &&
      o.typeset &&
      o.typeset.mode !== 'frame' &&
      !o.plane &&
      typeof TypeLayout !== 'undefined'
    ) {
      const regions = TypeLayout.hitRegions(o)
      if (regions) {
        const x = o.w / 2,
          y = o.h / 2
        return regions.map((points) =>
          extent(
            points.map(([u, v]) => {
              const [a, b] = rotate(u - x, v - y, o.rot || 0)
              return [o.x + x + a, o.y + y + b]
            }),
          ),
        )
      }
    }
    return [bounds(o)]
  }
  function marquee(items, start, end, prior = [], subtract = false) {
    const b = extent([start, end]),
      right = end[0] >= start[0]
    const next = new Set(prior)
    for (const u of units(items.filter((o) => !o.locked && !o.hidden))) {
      const letters = u.items.some((o) => o.kind === 'text' && o.typeset && o.typeset.mode !== 'frame')
      const areas = letters ? u.items.flatMap(marqueeParts) : [u]
      const match = right
        ? areas.every((v) => v.x >= b.x && v.y >= b.y && v.x + v.w <= b.x + b.w && v.y + v.h <= b.y + b.h)
        : areas.some((v) => v.x <= b.x + b.w && v.x + v.w >= b.x && v.y <= b.y + b.h && v.y + v.h >= b.y)
      if (match) for (const o of u.items) subtract ? next.delete(o.id) : next.add(o.id)
    }
    return [...next]
  }
  function arrange(items, axis, type, page, gap) {
    const groups = units(items),
      dim = axis === 'x' ? 'w' : 'h'
    if (!groups.length) return
    const target = page || box(items)
    function shift(u, to) {
      for (const o of u.items) o[axis] += to - u[axis]
    }
    if (type === 'space' || type === 'gap') {
      if (groups.length < 2) return
      groups.sort((a, b) => a[axis] - b[axis])
      const space =
        type === 'gap' ? gap : (target[dim] - groups.reduce((s, u) => s + u[dim], 0)) / (groups.length - 1)
      let cursor = target[axis]
      for (const u of groups) {
        shift(u, cursor)
        cursor += u[dim] + space
      }
    } else for (const u of groups) shift(u, target[axis] + (target[dim] - u[dim]) * Number(type))
  }
  function transform(dest, src, box, ratio, angle, center) {
    const cx = box.x + box.w / 2,
      cy = box.y + box.h / 2
    for (let i = 0; i < dest.length; i++) {
      const o = dest[i],
        p = src[i]
      const [x, y] = rotate(p.x + p.w / 2 - cx, p.y + p.h / 2 - cy, angle)
      o.w = p.w * ratio
      o.h = p.h * ratio
      o.x = center[0] + x * ratio - o.w / 2
      o.y = center[1] + y * ratio - o.h / 2
      o.rot = (p.rot + angle) % 360
      if (p.plane?.depth) o.plane = { ...p.plane, depth: Math.min(5000, p.plane.depth * ratio) }
      if (p.picture) {
        o.picture = { ...p.picture,
          width: Math.min(50000, Math.max(.001, p.picture.width * ratio)),
          weight: Math.min(200, Math.max(.01, p.picture.weight * ratio)),
        }
      }
      if (p.contents) o.contents = {...p.contents,size:Math.min(400,Math.max(1,p.contents.size*ratio))}
      if (p.fs) o.fs = p.fs * ratio
      if (p.textPin && o.textPin) {
        o.textPin = { ...o.textPin }
        for(const k of ['top','right','bottom','left','rise','dx','dy']) {
          if(p.textPin[k]==null)continue
          const max=['dx','dy'].includes(k)?50000:5000
          o.textPin[k]=Math.max(-max,Math.min(max,p.textPin[k]*ratio))
        }
      }
      if (p.wrapRule && o.wrapRule) {
        o.wrapRule = { ...o.wrapRule }
        for(const k of ['top','right','bottom','left']) o.wrapRule[k] = Math.min(5000, p.wrapRule[k] * ratio)
      }
      if (p.textArea?.minWidth) o.textArea = { ...p.textArea, minWidth: Math.min(5000, p.textArea.minWidth * ratio) }
      if (p.route) {
        o.route = { ...p.route }
        if (p.route.branch)
          o.route.branch = {
            ...p.route.branch,
            arms: p.route.branch.arms.map((v) =>
              v.labelOffset == null
                ? v
                : { ...v, labelOffset: Math.max(-2000, Math.min(2000, v.labelOffset * ratio)) },
            ),
          }
        for (const [k, min, max] of [
          ['startPad', 0, 1000],
          ['endPad', 0, 1000],
          ['round', 0, 500],
          ['labelSize', 4, 300],
          ['labelOffset', -2000, 2000],
          ['clearance', 0, 500],
        ])
          if (p.route[k] != null) o.route[k] = Math.min(max, Math.max(min, p.route[k] * ratio))
      }
      if (p.unit) o.unit = Math.max(1, Math.min(1000, p.unit * ratio))
      if (p.weight) o.weight = Math.max(0.1, Math.min(100, p.weight * ratio))
    }
  }
  // Corner handles use both axes. A side handle constrains the drag to its local axis.
  function resizedBox(p, handle, dx, dy, proportional) {
    const [sx, sy] = [[-1, -1], [1, -1], [-1, 1], [1, 1], null, [-1, 0], [1, 0], [0, -1], [0, 1]][handle]
    const [a, b] = p.plane ? PlaneStudio.centerOffset(p, [dx, dy], true) : rotate(dx, dy, -(p.rot || 0))
    let w = p.w + sx * a,
      h = p.h + sy * b
    const f =
      proportional && sx && sy && p.w && p.h
        ? Math.max(0.02, (p.w * w + p.h * h) / (p.w * p.w + p.h * p.h))
        : null
    if (f !== null) {
      w = p.w * f
      h = p.h * f
    }
    const line = ['arrow', 'leader', 'line'].includes(p.kind)
    w = Math.max(line ? 0 : 1, w)
    h = Math.max(line ? 0 : 1, h)
    const delta = [((w - p.w) * sx) / 2, ((h - p.h) * sy) / 2]
    const [x, y] = p.plane ? PlaneStudio.centerOffset(p, delta) : rotate(...delta, p.rot || 0)
    return { x: p.x + (p.w - w) / 2 + x, y: p.y + (p.h - h) / 2 + y, w, h }
  }
  function stretch(dest, src, box, next) {
    const sx = next.w / (box.w || 1),
      sy = next.h / (box.h || 1)
    for (const [i, p] of src.entries()) {
      const o = dest[i]
      o.w = p.w * sx
      o.h = p.h * sy
      o.x = next.x + (p.x - box.x) * sx
      o.y = next.y + (p.y - box.y) * sy
      if (p.fs) o.fs = p.fs
      if (p.weight) o.weight = p.weight
    }
  }
  function guide(source, others, axis, delta, tolerance) {
    const size = axis === 'x' ? 'w' : 'h'
    let best
    for (const target of others)
      if (!target.axis || target.axis === axis)
        for (const f of [0.5, 0, 1])
          for (const g of [0.5, 0, 1]) {
            const at = target[axis] + target[size] * g
            const diff = at - (source[axis] + source[size] * f + delta)
            if (Math.abs(diff) <= tolerance && (!best || Math.abs(diff) < Math.abs(best.diff)))
              best = { diff, at, target }
          }
    return best
  }
  function connect(items) {
    const index = new Map(items.map((o) => [o.id, o]))
    for (const o of items) {
      if (o.route && typeof Routes !== 'undefined') {
        Routes.update(o, index, items, bounds)
        continue
      }
      if (!o.from || !o.to) continue
      const a = index.get(o.from),
        b = index.get(o.to)
      if (!a || !b || a === b) {
        delete o.from
        delete o.to
        continue
      }
      const start = bounds(a),
        end = bounds(b)
      const x = start.x + start.w / 2,
        y = start.y + start.h / 2
      const dx = end.x + end.w / 2 - x,
        dy = end.y + end.h / 2 - y
      const length = Math.hypot(dx, dy)
      const inset = (u) =>
        Math.min(
          0.49,
          Math.min(dx ? u.w / (2 * Math.abs(dx)) : Infinity, dy ? u.h / (2 * Math.abs(dy)) : Infinity) +
            5 / Math.max(1, length),
        )
      const t = inset(start),
        s = 1 - inset(end)
      Object.assign(o, {
        x: x + Math.min(t * dx, s * dx),
        y: y + Math.min(t * dy, s * dy),
        w: Math.abs(dx) * (s - t),
        h: Math.abs(dy) * (s - t),
        rx: dx < 0,
        ry: dy < 0,
        rot: 0,
      })
    }
  }
  return { bounds, box, units, marquee, arrange, transform, resizedBox, stretch, guide, connect, rotate }
}
