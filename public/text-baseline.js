// An open path in text-box coordinates. Each anchor has two relative handles.
// A closed path returns to its first anchor so that it has a definite start.
const TextBaseline = (() => {
  const limit = 512
  const check = (v, m = 'Check the text baseline.') => {
    if (!v) throw Error(m)
  }
  const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
  const mix = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]]
  const handle = (a, k) => [a[0] + a[k], a[1] + a[k + 1]]
  function validate(nodes) {
    check(
      Array.isArray(nodes) && nodes.length >= 2 && nodes.length <= limit,
      'Supply 2 to 512 baseline anchors.',
    )
    const list = Array.from(nodes, (v) => {
      check(
        Array.isArray(v) && [2, 6].includes(v.length) && Array.from(v).every(Number.isFinite),
        'Supply X, Y and optional in and out handles.',
      )
      const p = v.length === 2 ? [...v, 0, 0, 0, 0] : [...v]
      check(
        [...p.slice(0, 2), ...handle(p, 2), ...handle(p, 4)].every((n) => Math.abs(n) <= 12),
        'Keep the baseline and its handles within 12 frame widths and heights.',
      )
      return p
    })
    check(
      list
        .slice(1)
        .some((p, i) => distance(p, list[i]) > 1e-10 || p[2] || p[3] || list[i][4] || list[i][5]),
      'Draw a longer baseline.',
    )
    return list
  }
  function cubic(a, b) {
    return [a.slice(0, 2), handle(a, 4), handle(b, 2), b.slice(0, 2)]
  }
  function split(list, index, fraction = 0.5) {
    const out = validate(list)
    check(out.length < limit, 'Simplify the baseline before splitting it.')
    check(
      Number.isInteger(index) &&
        index >= 0 &&
        index + 1 < out.length &&
        Number.isFinite(fraction) &&
        fraction > 0 &&
        fraction < 1,
      'Choose a position inside a baseline segment.',
    )
    const a = out[index],
      b = out[index + 1],
      [p, q, r, s] = cubic(a, b)
    const at = (u, v) => mix(u, v, fraction)
    const u = at(p, q),
      v = at(q, r),
      w = at(r, s),
      j = at(u, v),
      k = at(v, w),
      m = at(j, k)
    a.splice(4, 2, ...sub(u, p))
    b.splice(2, 2, ...sub(w, s))
    out.splice(index + 1, 0, [...m, ...sub(j, m), ...sub(k, m)])
    return out
  }
  function sample(nodes) {
    const result = [nodes[0].slice(0, 2)]
    const n = nodes.length - 1
    // Keep every corner and allocate extra samples along longer cubic spans.
    const lengths = nodes.slice(1).map((b, i) => {
      const [p, q, r, s] = cubic(nodes[i], b)
      return distance(p, q) + distance(q, r) + distance(r, s)
    })
    const total = lengths.reduce((sum, z) => sum + z, 0) || 1
    const base = Math.min(8, Math.floor(2047 / n))
    const budget = Math.min(2047 - base * n, Math.max(256, n * 28))
    for (let i = 0; i < n; i++) {
      const [a, b, c, d] = cubic(nodes[i], nodes[i + 1])
      const steps = base + Math.floor((budget * lengths[i]) / total + 1e-10)
      for (let j = 1; j <= steps; j++) {
        const s = j / steps,
          q = 1 - s
        const axis = (k) => q ** 3 * a[k] + 3 * s * q * q * b[k] + 3 * s * s * q * c[k] + s ** 3 * d[k]
        result.push([axis(0), axis(1)])
      }
    }
    return result
  }
  function toPath(nodes, width = 1, height = 1) {
    const pair = (p) => [p[0] * width, p[1] * height]
    const start = pair(nodes[0])
    const curves = nodes.slice(1).map((b, i) => {
      const a = nodes[i]
      return [...pair(handle(a, 4)), ...pair(handle(b, 2)), ...pair(b)]
    })
    const closed = distance(start, pair(nodes.at(-1))) < 1e-7
    // A computed full turn can miss its first point by a few ulps. Write
    // the same pair at both ends so the encoder need not close an extra span.
    if (closed) curves.at(-1).splice(4, 2, ...start)
    return { start, curves, closed }
  }
  function fromPath(path, box) {
    if (!path?.curves?.length || path.curves.length >= limit) return
    const [l, t, w, h] = box
    const xy = (x, y) => [(x - l) / w, (y - t) / h]
    const result = [[...xy(...path.start), 0, 0, 0, 0]]
    for (const [x, y, u, v, a, b] of path.curves) {
      const current = result.at(-1),
        p = xy(a, b)
      current.splice(4, 2, ...sub(xy(x, y), current))
      result.push([...p, ...sub(xy(u, v), p), 0, 0])
    }
    if (path.closed && distance(result[0], result.at(-1)) > 1e-8)
      result.push([...result[0].slice(0, 2), 0, 0, 0, 0])
    try {
      return validate(result)
    } catch {
      return
    }
  }
  function generated(o, t) {
    if (t.mode === 'path') return t.pathNodes ? validate(t.pathNodes) : validate(t.points)
    check(['bend', 'wave', 'arc'].includes(t.mode), 'Use an arc, wave, bend or attached baseline.')
    const margin = t.padding + o.fs * 1.08 * Math.max(1, ...(t.marks || []).map((v) => v.style.scale ?? 1))
    const w = Math.max(0.001, o.w - 2 * margin) / o.w,
      h = Math.max(0.001, o.h - 2 * margin) / o.h
    // Elliptical spans of at most 45 degrees. The tangent length places
    // the cubic midpoint on the ellipse.
    if (t.mode === 'arc') {
      const count = Math.ceil(Math.abs(t.sweep) / 45),
        angle = (t.sweep * Math.PI) / 180
      const length = (4 / 3) * Math.tan(angle / count / 4)
      return validate(
        Array.from({ length: count + 1 }, (_, i) => {
          const a = (i / count - 0.5) * angle + ((t.rotation + (t.sweep < 0 ? 180 : 0)) * Math.PI) / 180
          const x = (w / 2) * Math.sin(a),
            y = (-h / 2) * Math.cos(a)
          const u = (w / 2) * length * Math.cos(a),
            v = (h / 2) * length * Math.sin(a)
          return [0.5 + x, 0.5 + y, i ? -u : 0, i ? -v : 0, i < count ? u : 0, i < count ? v : 0]
        }),
      )
    }
    // A bend is exactly quadratic. A wave uses cubic Hermite segments.
    const wave = t.mode === 'wave',
      n = wave ? Math.ceil(12 * t.cycles) : 1
    const a = (t.bend * h) / 2,
      omega = t.cycles * 2 * Math.PI
    return validate(
      Array.from({ length: n + 1 }, (_, i) => {
        const f = i / n,
          u = f - 0.5
        const y = wave ? Math.sin(omega * f) : 1 - 8 * u * u
        const dy = wave ? omega * Math.cos(omega * f) : -16 * u
        const hx = w / (3 * n),
          hy = (a * dy) / (3 * n)
        return [0.5 + u * w, 0.5 + y * a, i ? -hx : 0, i ? -hy : 0, i < n ? hx : 0, i < n ? hy : 0]
      }),
    )
  }
  const svg = (nodes, w, h) => {
    const p = toPath(nodes, w, h)
    return 'M' + p.start.join(' ') + p.curves.map((c) => 'C' + c.join(' ')).join('')
  }

  // Keep the most visible bends of older, heavily sampled paths. This only
  // runs on explicit request. Distances are always measured in local pixels.
  function reduce(o, points, count = 64) {
    check(Number.isInteger(count) && count >= 2 && count <= limit, 'Choose 2 to 512 anchors.')
    const xy = points.map((p) => [p[0] * o.w, p[1] * o.h])
    const selected = [0, points.length - 1],
      queue = []
    const add = (a, b) => {
      let best = -1,
        index = -1
      const x = xy[a],
        u = sub(xy[b], x),
        length = u[0] ** 2 + u[1] ** 2
      for (let j = a + 1; j < b; j++) {
        const d = sub(xy[j], x),
          t = length ? Math.min(1, Math.max(0, (d[0] * u[0] + d[1] * u[1]) / length)) : 0
        const score = (d[0] - t * u[0]) ** 2 + (d[1] - t * u[1]) ** 2
        if (score > best) {
          best = score
          index = j
        }
      }
      if (best > 1e-14) queue.push({ a, b, index, best })
    }
    add(...selected)
    while (queue.length && selected.length < count) {
      queue.sort((a, b) => a.best - b.best)
      const { a, b, index } = queue.pop()
      selected.push(index)
      add(a, index)
      add(index, b)
    }
    return {
      nodes: validate(selected.sort((a, b) => a - b).map((i) => points[i].slice(0, 2))),
      error: Math.sqrt(Math.max(0, ...queue.map((q) => q.best))),
    }
  }
  function detail(o, t = o.typeset) {
    if (!t || t.mode === 'frame') return
    const dense = t.mode === 'path' && !t.pathNodes && t.points.length > limit
    if (dense) return { mode: t.mode, samples: t.points.length, requiresSimplify: true }
    const nodes = generated(o, t)
    return { mode: t.mode, nodes, closed: distance(nodes[0], nodes.at(-1)) < 1e-9 }
  }
  const slots = { anchor: 0, in: 2, out: 4 }
  function revise(o, t, v) {
    check(v && typeof v === 'object' && !Array.isArray(v), 'Choose a baseline edit.')
    const { action, index: i, handle: side = 'anchor', smooth = true } = v
    const args = {
      simplify: ['count'],
      convert: [],
      move: ['index', 'handle', 'to', 'delta', 'smooth'],
      smooth: ['index'],
      corner: ['index'],
      split: ['index', 'fraction'],
      delete: ['index'],
    }
    check(Object.hasOwn(args, action) && typeof action === 'string', 'Choose a baseline edit.')
    check(
      Object.keys(v).every((k) => k === 'action' || args[action].includes(k)),
      'Check the options for this baseline edit.',
    )
    if (action === 'simplify') {
      check(t.mode === 'path', 'Simplify an attached or custom baseline.')
      return reduce(o, t.points, v.count).nodes
    }
    const info = detail(o, t)
    check(info, 'Use an arc, wave, bend or attached baseline.')
    check(!info.requiresSimplify, 'Simplify the sampled baseline before moving points.')
    const { nodes, closed } = info
    if (action === 'convert') return nodes
    check(Number.isInteger(i) && i >= 0 && i < nodes.length, 'Choose an existing point on the baseline.')
    if (action === 'split') return split(nodes, i, v.fraction)
    const last = nodes.length - 1,
      seam = closed && (i === 0 || i === last)
    const n = nodes[i],
      left = seam ? nodes[last] : n,
      right = seam ? nodes[0] : n
    const before = nodes[seam ? last - 1 : i - 1],
      after = nodes[seam ? 1 : i + 1]
    if (action === 'delete') {
      check(nodes.length > (closed ? 3 : 2), 'Keep at least two distinct baseline points.')
      if (seam) {
        nodes.pop()
        nodes.shift()
        const end = [...nodes[0]]
        nodes[0].splice(2, 2, 0, 0)
        end.splice(4, 2, 0, 0)
        nodes.push(end)
      } else nodes.splice(i, 1)
    } else if (action === 'move') {
      check(
        typeof side === 'string' && Object.hasOwn(slots, side) && typeof smooth === 'boolean',
        'Choose anchor, in or out.',
      )
      const k = slots[side],
        other = k === 2 ? 4 : 2,
        target = k === 2 ? left : right,
        opposite = k === 2 ? right : left
      check(k === 0 || (k === 2 ? before : after), 'This end has no such handle.')
      const value = v.to ?? v.delta
      check(
        (v.to === undefined) !== (v.delta === undefined) &&
          Array.isArray(value) &&
          value.length === 2 &&
          Number.isFinite(value[0]) &&
          Number.isFinite(value[1]),
        'Pass a position in frame fractions or a pixel delta.',
      )
      const position = k ? handle(target, k) : target
      const p = v.to || [position[0] + value[0] / o.w, position[1] + value[1] / o.h]
      if (k === 0) {
        left.splice(0, 2, ...p)
        if (seam) right.splice(0, 2, ...p)
      } else {
        const h = sub(p, target)
        target.splice(k, 2, ...h)
        const length = Math.hypot(h[0] * o.w, h[1] * o.h)
        if (smooth && length > 1e-8 && before && after) {
          const ratio = -Math.hypot(opposite[other] * o.w, opposite[other + 1] * o.h) / length
          opposite.splice(other, 2, ratio * h[0], ratio * h[1])
        }
      }
    } else if (action === 'corner') {
      left.splice(2, 2, 0, 0)
      right.splice(4, 2, 0, 0)
    } else {
      // Average unit chord directions in display space. Unequal adjacent
      // spans get unequal handles while keeping a shared tangent.
      const unit = (p, q) => {
        const x = (q[0] - p[0]) * o.w,
          y = (q[1] - p[1]) * o.h
        const d = Math.hypot(x, y)
        return d > 1e-9 ? [x / d, y / d, d] : [0, 0, 0]
      }
      const a = before ? unit(before, n) : [0, 0, 0],
        b = after ? unit(n, after) : [0, 0, 0]
      let dx = a[0] + b[0],
        dy = a[1] + b[1]
      if (Math.hypot(dx, dy) < 1e-9) {
        dx = -a[1]
        dy = a[0]
      }
      const len = Math.hypot(dx, dy)
      check(len > 1e-9, 'Move the point away from its neighbors first.')
      const vector = (length) => [(dx * length) / (3 * len * o.w), (dy * length) / (3 * len * o.h)]
      left.splice(2, 2, ...vector(-a[2]))
      right.splice(4, 2, ...vector(b[2]))
    }
    return validate(nodes)
  }
  // Recover the curve parameter at the pointer for an exact subdivision.
  function nearest(nodes, o, point) {
    let best = Infinity,
      index = 0,
      fraction = 0
    for (let i = 0; i < nodes.length - 1; i++) {
      const [a, b, c, d] = cubic(nodes[i], nodes[i + 1])
      const error = (f) => {
        const p = mix(a, b, f),
          q = mix(b, c, f),
          r = mix(c, d, f)
        const u = mix(mix(p, q, f), mix(q, r, f), f)
        return (u[0] * o.w - point[0]) ** 2 + (u[1] * o.h - point[1]) ** 2
      }
      let at = 0,
        local = Infinity
      for (let j = 0; j <= 32; j++) {
        const e = error(j / 32)
        if (e < local) {
          at = j / 32
          local = e
        }
      }
      let l = Math.max(0, at - 1 / 32),
        h = Math.min(1, at + 1 / 32)
      for (let k = 0; k < 32; k++) {
        const a = l + (h - l) / 3,
          b = h - (h - l) / 3
        if (error(a) < error(b)) h = b
        else l = a
      }
      const f = (l + h) / 2,
        e = error(f)
      if (e < best) {
        best = e
        index = i
        fraction = f
      }
    }
    return { index, fraction }
  }
  return {
    limit,
    validate,
    sample,
    split,
    fromPath,
    toPath,
    generated,
    svg,
    detail,
    revise,
    nearest,
    reduce,
  }
})()
