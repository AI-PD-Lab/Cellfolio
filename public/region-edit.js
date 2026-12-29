// Image coordinates throughout. Never update pixel data while adjusting a selection.
const RegionEdit = (() => {
  const snap = (n, min, max) => Math.max(min, Math.min(max, n))
  const round = (n) => +n.toFixed(5)
  function extent(r) {
    if (r.w != null) return [r.x, r.y, r.x + r.w, r.y + r.h]
    const pts = r.points || [
      [r.x1, r.y1],
      [r.x2, r.y2],
    ]
    let x = Infinity,
      y = Infinity,
      u = -Infinity,
      v = -Infinity
    for (const [a, b] of pts) {
      x = Math.min(x, a)
      y = Math.min(y, b)
      u = Math.max(u, a)
      v = Math.max(v, b)
    }
    return [x, y, u, v]
  }
  function handles(r, scale) {
    const [x, y, u, v] = extent(r)
    if (r.type === 'mask') return [[(x + u) / 2, (y + v) / 2, -1]]
    if (r.type === 'line')
      return [
        [r.x1, r.y1, 0],
        [r.x2, r.y2, 1],
      ]
    if (r.points) {
      const step = Math.ceil(r.points.length / 180)
      return r.points.flatMap(([a, b], i) => (i % step && i !== r.points.length - 1 ? [] : [[a, b, i]]))
    }
    const w = u - x,
      h = v - y
    return [
      [x, y, 0],
      [(x + u) / 2, y, 1],
      [u, y, 2],
      [u, (y + v) / 2, 3],
      [u, v, 4],
      [(x + u) / 2, v, 5],
      [x, v, 6],
      [x, (y + v) / 2, 7],
    ].filter(([a, b, k]) => !(k % 2) || (k % 4 === 1 ? w : h) * scale > 24)
  }
  function draw(r, scale) {
    if (!r) return ''
    return handles(r, scale)
      .map(
        ([x, y, k]) =>
          '<circle data-grip="' +
          k +
          '" cx="' +
          x +
          '" cy="' +
          y +
          '" r="' +
          4 / scale +
          '" fill="#ffffff" stroke="#6748d6" stroke-width="' +
          1.7 / scale +
          '"/>',
      )
      .join('')
  }
  function nearest(r, x, y, scale) {
    if (!r) return null
    let at = null,
      d = 9 / scale
    for (const [a, b, k] of handles(r, scale)) {
      const distance = Math.hypot(x - a, y - b)
      if (distance <= d) {
        at = k
        d = distance
      }
    }
    return at
  }
  function distance(x, y, [u, v], [p, q]) {
    const f = snap(((x - u) * (p - u) + (y - v) * (q - v)) / ((p - u) ** 2 + (q - v) ** 2 || 1), 0, 1)
    return Math.hypot(x - u - f * (p - u), y - v - f * (q - v))
  }
  function hit(r, x, y, scale) {
    if (!r) return false
    const radius = 7 / scale
    const [l, t, b, d] = extent(r)
    if (x < l - radius || x > b + radius || y < t - radius || y > d + radius) return false
    if (r.type === 'rect') return true
    if (r.type === 'oval')
      return (
        ((x - (l + b) / 2) / ((b - l) / 2 + radius)) ** 2 +
          ((y - (t + d) / 2) / ((d - t) / 2 + radius)) ** 2 <=
        1
      )
    if (r.type === 'line') return distance(x, y, [r.x1, r.y1], [r.x2, r.y2]) < radius + (r.width || 1) / 2
    if (r.type === 'mask') {
      if (x < l || x >= b || y < t || y >= d) return false
      if (!r.rle) return (r.outlines || []).some((a) => hit({ type: 'polygon', points: a }, x, y, scale))
      const q = (Math.floor(y) - t) * r.w + Math.floor(x) - l
      let i = 0
      for (const [j, n] of r.rle.entries()) {
        i += n
        if (i > q) return j % 2 === 1
      }
      return false
    }
    if (!r.points?.length) return false
    if (r.type === 'point') return r.points.some(([a, b]) => Math.hypot(a - x, b - y) < radius)
    let inside = false
    const closed = r.type !== 'polyline'
    for (let i = closed ? 0 : 1; i < r.points.length; i++) {
      const a = r.points.at(i - 1),
        b = r.points[i]
      if (distance(x, y, a, b) <= radius) return true
      if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside
    }
    return closed && inside
  }
  function shift(r, u, v, shape) {
    const [l, t, b, d] = extent(r)
    const dx = snap(Math.round(u), -l, shape.x - b),
      dy = snap(Math.round(v), -t, shape.y - d)
    const moved = (pts) => pts.map(([x, y]) => [round(x + dx), round(y + dy)])
    if (r.points) return { ...r, points: moved(r.points) }
    if (r.type === 'line')
      return {
        ...r,
        x1: round(r.x1 + dx),
        y1: round(r.y1 + dy),
        x2: round(r.x2 + dx),
        y2: round(r.y2 + dy),
      }
    return {
      ...r,
      x: round(r.x + dx),
      y: round(r.y + dy),
      ...(r.outlines ? { outlines: r.outlines.map(moved) } : {}),
    }
  }
  function drag(s, x, y, shape, lock = false) {
    const { region: r, grip: k } = s
    if (k === -1) return shift(r, x - s.x, y - s.y, shape)
    x = snap(x, 0, shape.x)
    y = snap(y, 0, shape.y)
    if (r.type === 'line') {
      const other = k ? 1 : 2
      if (lock) {
        const dx = x - r['x' + other],
          dy = y - r['y' + other]
        const angle = (Math.round((Math.atan2(dy, dx) * 4) / Math.PI) * Math.PI) / 4
        const n = Math.hypot(dx, dy)
        x = round(snap(r['x' + other] + Math.cos(angle) * n, 0, shape.x))
        y = round(snap(r['y' + other] + Math.sin(angle) * n, 0, shape.y))
      }
      return Math.hypot(x - r['x' + other], y - r['y' + other]) > 0.001
        ? { ...r, ['x' + (k + 1)]: x, ['y' + (k + 1)]: y }
        : r
    }
    if (r.points) return { ...r, points: r.points.map((pt, i) => (i === k ? [x, y] : pt)) }
    const left = [0, 6, 7].includes(k),
      right = [2, 3, 4].includes(k)
    const up = [0, 1, 2].includes(k),
      down = [4, 5, 6].includes(k)
    const ax = left ? r.x + r.w : r.x,
      ay = up ? r.y + r.h : r.y
    let w = left || right ? Math.max(1, Math.abs(Math.round(x) - ax)) : r.w
    let h = up || down ? Math.max(1, Math.abs(Math.round(y) - ay)) : r.h
    const west = (left || right) && x < ax,
      north = (up || down) && y < ay
    const maxW = west ? ax : shape.x - ax,
      maxH = north ? ay : shape.y - ay
    if (lock && k % 2 === 0) {
      const kx = Math.min(Math.max(w / r.w, h / r.h), maxW / r.w, maxH / r.h)
      w = r.w * kx
      h = r.h * kx
    }
    w = Math.min(w, maxW)
    h = Math.min(h, maxH)
    if (w < 0.011 || h < 0.011) return r
    return { ...r, x: west ? ax - w : ax, y: north ? ay - h : ay, w, h }
  }
  function vertex(r, x, y, scale, remove) {
    if (!r?.points?.length) return null
    if (remove) {
      const i = nearest(r, x, y, scale)
      const min = { point: 1, polyline: 2 }[r.type] ?? 3
      if (i == null || r.points.length <= min) return null
      return { ...r, points: r.points.filter((_, k) => k !== i) }
    }
    if (r.points.length >= 12000) return null
    const points = r.points.slice()
    if (r.type === 'point') points.push([x, y])
    else {
      let d = 10 / scale,
        at = -1
      for (let i = r.type === 'polyline' ? 1 : 0; i < points.length; i++) {
        const v = distance(x, y, points.at(i - 1), points[i])
        if (v < d) {
          at = i
          d = v
        }
      }
      if (at < 0) return null
      points.splice(at, 0, [x, y])
    }
    return { ...r, points }
  }
  return { draw, nearest, hit, shift, drag, vertex }
})()
