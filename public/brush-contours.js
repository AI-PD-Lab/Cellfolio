// An editable motif uses local units, independent of the brush bend, scale,
// jitter and side. Only numeric geometry and a few typed paint overrides
// travel in the project. Original library paths are never mutated.
const BrushContours = (() => {
  function check(v, message = 'Check the motif settings.') {
    if (!v) throw Error(message)
  }
  function obj(v, keys) {
    check(
      v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).every((k) => keys.includes(k)),
      'Use supported motif settings.',
    )
  }
  function number(v, lo = -5, hi = 5) {
    check(
      Number.isFinite(v) && v >= lo && v <= hi,
      'Use values from ' + lo + ' to ' + hi + ' in the motif.',
    )
    return v
  }
  function pair(v, limit = 5) {
    check(Array.isArray(v) && v.length === 2, 'Use an [x, y] pair.')
    return v.map((t) => number(t, -limit, limit))
  }
  const round = (v) => Math.round(v * 1e7) / 1e7 || 0
  const xy = ([x, y]) => [x, y]
  const plus = ([x, y], [u, v]) => [round(x + u), round(y + v)]
  const minus = ([x, y], [u, v]) => [round(x - u), round(y - v)]
  const mix = ([x, y], [u, v], t = 0.5) => [round(x + (u - x) * t), round(y + (v - y) * t)]
  const handle = (p, i) => plus(p, p.slice(i, i + 2))
  const nodelimit = 80
  const normalize = (nodes) => {
    check(
      Array.isArray(nodes) && nodes.length >= 2 && nodes.length <= nodelimit,
      'Use 2 to ' + nodelimit + ' points in a contour.',
    )
    return nodes.map((p) => {
      check(
        Array.isArray(p) && (p.length === 2 || p.length === 6),
        'Use [x, y] or [x, y, inX, inY, outX, outY] for each point.',
      )
      const node = p.map((t) => number(t) || 0)
      if (node.length === 2) node.push(0, 0, 0, 0)
      return node
    })
  }
  const colors = ['color', 'detail', 'edge', 'none']
  const paints = ['fill', 'stroke']
  function color(v) {
    check(
      typeof v === 'string' && (colors.includes(v) || /^#[0-9a-f]{6}$/i.test(v)),
      'Use a motif color, six-digit hex or none.',
    )
    return v
  }
  function resolve(t, v) {
    return v === 'color' || v === 'edge' || v === 'detail' ? t[v] : v
  }
  const keys = ['nodes', 'fill', 'stroke', 'hidden', 'width', 'closed']
  function component(item, count) {
    obj(item, ['part', ...keys])
    const part = item.part
    check(Number.isInteger(part) && part >= 0 && part < count, 'Choose a part of this motif.')
    const row = { part }
    if (Object.hasOwn(item, 'nodes')) row.nodes = normalize(item.nodes)
    for (const k of paints) if (Object.hasOwn(item, k)) row[k] = color(item[k])
    if (Object.hasOwn(item, 'width')) row.width = number(item.width, 0, 0.5)
    for (const k of ['closed', 'hidden'])
      if (Object.hasOwn(item, k)) {
        check(typeof item[k] === 'boolean')
        row[k] = item[k]
      }
    check(Object.keys(row).length > 1, 'Choose a change for the motif part.')
    return row
  }
  const costs = (list) => list?.reduce((a, p) => a + (p.nodes?.length || 1), 0) || 0
  function validate(parts, count) {
    check(Array.isArray(parts) && parts.length <= count && count > 0, 'Choose one edit per motif part.')
    const rows = parts.map((p) => component(p, count))
    check(new Set(rows.map((r) => r.part)).size === rows.length, 'Do not repeat a motif part.')
    check(costs(rows) <= 256, 'Use up to 256 edited points per motif.')
    return rows.sort((a, b) => a.part - b.part)
  }
  // Read only the absolute commands drawn by our built-in motifs. Merge
  // explicit return segments at a closed seam into the starting anchor.
  function capture(d, unit) {
    const nodes = [],
      closed = d.endsWith('Z')
    for (const cmd of d.matchAll(/([MLC])([^MLCZ]+)/g)) {
      const data = cmd[2]
        .trim()
        .split(/\s+/)
        .map((v) => round(Number(v) / unit))
      const [x, y] = data.slice(-2)
      const row = [x, y, 0, 0, 0, 0]
      if (cmd[1] === 'C') {
        const last = nodes.at(-1)
        last.splice(4, 2, ...minus(data, last))
        row.splice(2, 2, ...minus(data.slice(2), row))
      }
      nodes.push(row)
    }
    const a = nodes[0],
      z = nodes.at(-1)
    if (closed && nodes.length > 2 && a[0] === z[0] && a[1] === z[1]) {
      a.splice(2, 2, ...z.slice(2, 4))
      nodes.pop()
    }
    return { nodes, closed }
  }
  function path(nodes, closed, point = ([x, y]) => x + ' ' + y) {
    let d = 'M' + point(nodes[0])
    for (let i = 1; i < nodes.length + (closed ? 1 : 0); i++) {
      const a = nodes[i - 1],
        b = nodes[i % nodes.length]
      if (a[4] || a[5] || b[2] || b[3])
        d += 'C' + point(handle(a, 4)) + ' ' + point(handle(b, 2)) + ' ' + point(b)
      else if (i < nodes.length) d += 'L' + point(b)
    }
    return d + (closed ? 'Z' : '')
  }
  function bounds(parts, handles = true) {
    let x = Infinity,
      y = Infinity,
      r = -Infinity,
      b = -Infinity
    function add([u, v]) {
      x = Math.min(x, u)
      y = Math.min(y, v)
      r = Math.max(r, u)
      b = Math.max(b, v)
    }
    for (const { nodes } of parts)
      for (const p of nodes) {
        add(p)
        if (handles) {
          add(handle(p, 2))
          add(handle(p, 4))
        }
      }
    return { x, y, w: round(r - x), h: round(b - y), center: [round((r + x) / 2), round((b + y) / 2)] }
  }
  function joined(base, edits) {
    const entries = new Map((base || []).map((t) => [t.part, t]))
    for (const t of edits || []) entries.set(t.part, { ...entries.get(t.part), ...t })
    return [...entries.values()].sort((a, b) => a.part - b.part)
  }
  // Split a selected line or cubic at its parameter. Preserve smoothness
  // exactly, including the closing edge from the last point to the first.
  function split(nodes, closed, i, t = 0.5) {
    check(nodes.length < nodelimit, 'This path has reached its point limit.')
    check(i < nodes.length - 1 || closed, 'Choose a point with a segment after it.')
    number(t, 0.001, 0.999)
    const a = nodes[i],
      b = nodes[(i + 1) % nodes.length]
    if (a[4] || a[5] || b[2] || b[3]) {
      const u = handle(a, 4),
        v = handle(b, 2)
      const p = mix(a, u, t),
        q = mix(u, v, t),
        r = mix(v, b, t)
      const left = mix(p, q, t),
        right = mix(q, r, t)
      const m = mix(left, right, t)
      a.splice(4, 2, ...minus(p, a))
      b.splice(2, 2, ...minus(r, b))
      nodes.splice(i + 1, 0, [...m, ...minus(left, m), ...minus(right, m)])
    } else nodes.splice(i + 1, 0, [...mix(a, b, t), 0, 0, 0, 0])
    return nodes
  }
  function transform(parts, value) {
    const { scale = [1, 1], rotate = 0, translate = [0, 0], pivot = 'center' } = value
    obj(value, ['scale', 'rotate', 'translate', 'pivot'])
    const [sx, sy] = pair(scale, 30)
    check(Math.min(Math.abs(sx), Math.abs(sy)) >= 0.001, 'Keep a nonzero scale along both axes.')
    const [dx, dy] = pair(translate, 10)
    const box = bounds(parts, false)
    const origin = Array.isArray(pivot)
      ? pair(pivot)
      : pivot === 'center'
        ? box.center
        : pivot === 'first'
          ? xy(parts[0].nodes[0])
          : pivot === 'last'
            ? xy(parts.at(-1).nodes.at(-1))
            : pivot === 'origin'
              ? [0, 0]
              : null
    check(origin, 'Choose the center, origin, first or last point or a pivot pair.')
    const theta = (number(rotate, -720, 720) * Math.PI) / 180
    const c = Math.cos(theta),
      s = Math.sin(theta)
    const rotateBy = ([x, y]) => [round(c * sx * x - s * sy * y), round(s * sx * x + c * sy * y)]
    return parts.map((row) => ({
      ...row,
      nodes: row.nodes.map((p) => [
        ...plus(plus(origin, [dx, dy]), rotateBy(minus(p, origin))),
        ...rotateBy(p.slice(2)),
        ...rotateBy(p.slice(4)),
      ]),
    }))
  }
  function adjust(part, value) {
    obj(value, ['index', 'to', 'in', 'out', 'split', 'remove', 'smooth', 'corner'])
    const nodes = structuredClone(part.nodes),
      i = value.index
    check(Number.isInteger(i) && i >= 0 && i < nodes.length, 'Choose an existing point.')
    const p = nodes[i]
    if ('split' in value || 'remove' in value) {
      check(Object.keys(value).length === 2, 'Insert or remove one point at a time.')
      if ('split' in value) return split(nodes, part.closed, i, value.split)
      check(
        value.remove === true && nodes.length > (part.closed ? 3 : 2),
        'Keep three points on a closed contour or two on an open one.',
      )
      nodes.splice(i, 1)
      return nodes
    }
    if (value.to != null) p.splice(0, 2, ...pair(value.to))
    if (value.in != null) p.splice(2, 2, ...pair(value.in))
    if (value.out != null) p.splice(4, 2, ...pair(value.out))
    if ('smooth' in value || 'corner' in value) {
      check((value.smooth === true) !== (value.corner === true) && value.in == null && value.out == null)
      const u = i ? nodes[i - 1] : part.closed ? nodes.at(-1) : p
      const v = i + 1 < nodes.length ? nodes[i + 1] : part.closed ? nodes[0] : p
      const d = minus(v, u).map((t) => (value.corner ? 0 : round(t / (u === p || v === p ? 3 : 6))))
      p.splice(2, 4, ...(u === p ? [0, 0] : d.map((t) => -t)), ...(v === p ? [0, 0] : d))
    }
    return nodes
  }
  function change(rows, parts, request) {
    const { action, part, parts: indices, values } = request
    const edited = new Map((rows || []).map((p) => [p.part, p]))
    if (action === 'resetShape' && part == null && indices == null) return []
    check((part != null) !== (indices != null), 'Choose one part or a list of parts.')
    const slots = indices ?? [part]
    check(
      Array.isArray(slots) &&
        slots.length > 0 &&
        slots.length <= parts.length &&
        slots.every((i) => Number.isInteger(i) && i >= 0 && i < parts.length) &&
        new Set(slots).size === slots.length,
      'Choose existing motif parts, once each.',
    )
    if (action === 'resetShape') {
      for (const i of slots) edited.delete(i)
    } else {
      obj(values, [...keys, 'transform', 'point'])
      check(Object.keys(values).length > 0, 'Choose how to change the motif.')
      if ('transform' in values)
        check(values.transform && Object.keys(values.transform).length, 'Choose how to transform the part.')
      if ('point' in values)
        check(values.point && Object.keys(values.point).length > 1, 'Choose a point and a change.')
      check(
        ['transform', 'point', 'nodes'].filter((k) => Object.hasOwn(values, k)).length <= 1,
        'Choose one method to change the path.',
      )
      if (values.point != null || values.nodes != null)
        check(slots.length === 1, 'Edit points on one path at a time.')
      const selected = slots.map((i) => parts[i])
      const moved = values.transform != null ? transform(selected, values.transform) : null
      for (const [j, i] of slots.entries()) {
        const next = { ...edited.get(i), part: i }
        if (moved) next.nodes = moved[j].nodes
        if (values.point != null) next.nodes = adjust(parts[i], values.point)
        for (const k of keys)
          if (Object.hasOwn(values, k)) {
            if (values[k] == null) delete next[k]
            else next[k] = values[k]
          }
        if (Object.keys(next).length === 1) edited.delete(i)
        else edited.set(i, next)
      }
    }
    return validate([...edited.values()], parts.length)
  }
  return {
    validate,
    change,
    bounds,
    path,
    capture,
    joined,
    transform,
    adjust,
    resolve,
    costs,
    keys,
    handle,
    paints,
  }
})()
