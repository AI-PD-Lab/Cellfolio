// Distances belong to the same sampled curve used for drawing. Keep cubic
// tangents after cuts so the remaining curve stays editable without refitting.
const BrushPath = (() => {
  function check(test, why = 'Check the brush geometry.') {
    if (!test) throw Error(why)
  }
  const inRange = (x, lo = 0, hi = 1) => Number.isFinite(x) && x >= lo && x <= hi
  const lerp = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t)
  const add = (a, b, f = 1) => a.map((v, k) => v + b[k] * f)
  const sub = (a, b, f = 1) => a.map((v, k) => (v - b[k]) * f)
  const scaled = (o, p) => [p[0] * o.w, p[1] * o.h]
  const relative = (o, p) => [p[0] / o.w, p[1] / o.h]
  const EPS = 1e-8
  const clamp = (x) => Math.min(1, Math.max(0, x))
  const uuid = () => crypto.randomUUID()
  const G = () => createGeometry()
  const checkVec = (v) => Array.isArray(v) && v.length === 2 && v.every((x) => inRange(x, -100, 100))
  function validate(o) {
    check(
      o.w > 0 &&
        o.h > 0 &&
        Array.isArray(o.tangents) &&
        o.tangents.length === o.points.length &&
        o.tangents.every((pair) => Array.isArray(pair) && pair.length === 2 && pair.every(checkVec)),
      'Use incoming and outgoing control offsets for every anchor.',
    )
    return o.tangents.map((pair) => pair.map((v) => v.slice()))
  }
  function handles(o) {
    if (o.tangents) return structuredClone(o.tangents)
    const n = o.points.length
    const point = (i) => o.points[o.closed ? (i + n) % n : Math.min(n - 1, Math.max(0, i))]
    return o.points.map((p, i) => {
      if (o.smooth === false) return [sub(point(i - 1), p, 1 / 3), sub(point(i + 1), p, 1 / 3)]
      const out = sub(point(i + 1), point(i - 1), 1 / 6)
      return [out.map((x) => -x), out]
    })
  }
  function splitCubic([a, b, c, d], t) {
    const u = lerp(a, b, t),
      v = lerp(b, c, t),
      w = lerp(c, d, t)
    const e = lerp(u, v, t),
      f = lerp(v, w, t),
      p = lerp(e, f, t)
    return [
      [a, u, e, p],
      [p, f, w, d],
    ]
  }
  function trimCubic(curve, lo, hi) {
    const left = hi < 1 ? splitCubic(curve, hi)[0] : curve
    return lo > 0 ? splitCubic(left, lo / hi)[1] : left
  }
  function segments(o) {
    const points = o.points,
      n = points.length,
      hs = handles({ ...o, tangents: o.smooth === false ? null : o.tangents })
    return points.slice(0, o.closed ? n : n - 1).map((p, i) => {
      const j = (i + 1) % n,
        q = points[j]
      return [p, add(p, hs[i][1]), add(q, hs[j][0]), q].map((v) => scaled(o, v))
    })
  }
  function distanceIndex(g, f) {
    const count = g.n - (g.closed ? 0 : 1),
      samples = g.samples
    if (f <= 0) return 0
    if (f >= 1) return count
    const d = f * g.length
    let i = 1,
      j = samples.length - 1
    while (i < j) {
      const k = (i + j) >> 1
      if (samples[k].d < d) i = k + 1
      else j = k
    }
    const a = samples[i - 1].d,
      b = samples[i].d
    return ((i - 1 + (d - a) / (b - a || 1)) * count) / (samples.length - 1)
  }
  function closest(o, x, y) {
    const g = BioBrush.spine(o)
    let d = Infinity,
      at = 0
    for (let i = 1; i < g.samples.length; i++) {
      const a = g.samples[i - 1],
        b = g.samples[i],
        dx = b.x - a.x,
        dy = b.y - a.y
      const t = clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1))
      const q = Math.hypot(a.x + dx * t - x, a.y + dy * t - y)
      if (q < d) {
        d = q
        at = (a.d + (b.d - a.d) * t) / (g.length || 1)
      }
    }
    return { at, distance: d }
  }
  function local(o, x, y) {
    const v = G().rotate(x - o.x - o.w / 2, y - o.y - o.h / 2, -(o.rot || 0))
    return add(v, [o.w / 2, o.h / 2])
  }
  function world(o, x, y) {
    return add([o.x + o.w / 2, o.y + o.h / 2], G().rotate(x - o.w / 2, y - o.h / 2, o.rot || 0))
  }
  // Coordinates can extend outside the old box. Recenter it in the rotated
  // frame, keeping the page positions and orientation of the source artwork.
  function frame(o, points, vectors) {
    const x = points.map((p) => p[0]),
      y = points.map((p) => p[1]),
      pad = o.unit * (o.ribbon ? 1.12 : 0.5)
    const origin = [Math.min(...x) - pad, Math.min(...y) - pad],
      w = Math.max(...x) + pad - origin[0],
      h = Math.max(...y) + pad - origin[1]
    const center = world(o, origin[0] + w / 2, origin[1] + h / 2)
    const q = { ...o, x: center[0] - w / 2, y: center[1] - h / 2, w, h }
    q.points = points.map((p) => relative(q, sub(p, origin)).map(clamp))
    if (vectors) q.tangents = vectors.map((pair) => pair.map((v) => relative(q, v)))
    else delete q.tangents
    return q
  }
  function rebuild(o, curves, closed = false) {
    check(curves.length, 'Keep a visible piece of the path.')
    const points = curves.map((c) => c[0]),
      last = curves.at(-1)
    if (!closed) points.push(last[3])
    check(points.length <= 64, 'This cut needs another anchor. Remove a point first.')
    const vectors = points.map((p, i) => {
      const left = i ? curves[i - 1] : closed ? last : null,
        right = curves[i]
      return [left ? sub(left[2], p) : [0, 0], right ? sub(right[1], p) : [0, 0]]
    })
    return frame({ ...o, closed }, points, o.smooth !== false ? vectors : null)
  }
  function slice(o, g, lo, hi) {
    const cells = segments(o),
      curves = []
    for (let turn = 0; turn < Math.ceil(hi); turn++) {
      const l = distanceIndex(g, lo - turn),
        r = distanceIndex(g, hi - turn)
      for (let j = 0; j < cells.length; j++) {
        const a = clamp(l - j),
          b = clamp(r - j)
        if (b - a > EPS) curves.push(trimCubic(cells[j], a, b))
      }
    }
    return rebuild(o, curves)
  }
  function addAnchor(o, index, t = 0.5) {
    const list = segments(o)
    check(list[index] && t > 0 && t < 1, 'Choose a spot between two anchors.')
    list.splice(index, 1, ...splitCubic(list[index], t))
    return rebuild(o, list, !!o.closed)
  }
  function moveAnchor(o, i, x, y, remove = false) {
    const points = o.points.map((p) => scaled(o, p)),
      vectors = o.tangents?.map((pair) => pair.map((v) => scaled(o, v)))
    check(points[i], 'Choose an anchor.')
    if (remove) {
      check(points.length > (o.closed ? 3 : 2), 'Keep enough points to draw the path.')
      points.splice(i, 1)
      vectors?.splice(i, 1)
    } else points[i] = local(o, x, y)
    return frame(o, points, vectors)
  }
  function changeHandle(o, index, side, delta, lock) {
    check(
      Number.isInteger(index) && o.points[index] && [0, 1].includes(side) && checkVec(delta),
      'Choose an anchor, a side and a valid control vector.',
    )
    const tangents = handles(o),
      pair = tangents[index]
    pair[side] = delta
    if (lock) {
      const size = Math.hypot(...scaled(o, pair[1 - side])) || Math.hypot(...scaled(o, delta))
      pair[1 - side] = delta.map((v) => (-v * size) / (Math.hypot(...scaled(o, delta)) || 1))
    }
    return { ...o, smooth: true, tangents }
  }
  function dragHandle(o, index, side, x, y, lock) {
    return changeHandle(o, index, side, sub(relative(o, local(o, x, y)), o.points[index]), lock)
  }

  function intervals(lo, hi) {
    // When cutting a ring, the retained piece can cross its original seam.
    const norm = (s) => clamp((s - lo) / (hi - lo))
    const project = (a, b) => {
      const ranges = []
      for (let turn = 0; turn < Math.ceil(hi); turn++) {
        const start = norm(a + turn),
          end = norm(b + turn)
        if (end - start > EPS) {
          if (ranges.length && Math.abs(start - ranges.at(-1)[1]) < EPS) ranges.at(-1)[1] = end
          else ranges.push([start, end])
        }
      }
      return ranges
    }
    const position = (s, closed) => {
      if (closed && s < lo - EPS) s += 1
      if (s < lo - EPS || s > hi + EPS || (s >= hi - EPS && (closed || hi < 1 - EPS))) return null
      return norm(s)
    }
    return { project, position }
  }
  function section(o, g, p, lo, hi) {
    const { project, position } = intervals(lo, hi)
    const r = structuredClone(o.ribbon),
      h = BioBrush.geometry(o)
    const samples = []
    if (r.profile.length) {
      const sites = [lo, hi]
      for (const [x] of r.profile)
        for (let k = 0; k < Math.ceil(hi); k++) if (x + k > lo + EPS && x + k < hi - EPS) sites.push(x + k)
      for (const s of Array.from(new Set(sites)).sort((a, b) => a - b)) {
        const t = (s - lo) / (hi - lo)
        samples.push([clamp(t), Math.min(4, Math.max(0.12, h.scale(s > 1 ? s - 1 : s)))])
      }
      check(samples.length <= 24, 'Remove a width stop before cutting this section.')
    }
    r.profile = samples
    r.gaps = r.gaps.flatMap((pair) => project(...pair))
    r.pins = r.pins.flatMap((pin) => {
      const at = position(pin.at, o.closed)
      return at == null ? [] : [{ ...pin, at }]
    })
    const frequencies = BioBrush.frequencies(o, g)
    r.tracks = r.tracks.flatMap((track, index) => {
      const freq =
        frequencies[index] ||
        Math.max(
          o.closed ? 3 : 1,
          Math.min(460, Math.round(g.length / Math.max(0.5, track.step * o.unit * o.spacing))),
        )
      const phase = BioBrush.lines.includes(track.kind) ? track.phase : (track.phase - freq * lo) % 1
      return project(track.start, track.end).map(([start, end]) => {
        const out = { ...track, start, end, phase }
        if (track.copies) {
          out.copies = track.copies.flatMap((edit) => {
            const assigned = position(edit.position ?? edit.at, o.closed)
            if (assigned == null || assigned < start - EPS || assigned > end + EPS) return []
            const at = position(edit.at, o.closed) ?? assigned
            return [{ ...edit, at, ...(edit.position == null ? {} : { position: assigned }) }]
          })
        }
        return out
      })
    })
    check(r.pins.length || r.tracks.length, 'One section would be empty. Choose another cut.')
    return BioBrush.validate(r)
  }
  function letters(d) {
    return d.sequence || 'ATGCCATGTA'.repeat(Math.ceil(d.sites / 10)).slice(0, d.sites)
  }
  function duplex(o, lo, hi) {
    const d = structuredClone(o.duplex),
      n = d.sites,
      l = Math.round(n * lo),
      r = Math.round(n * hi)
    const text = letters(d)
    if (d.details) {
      const section = StrandDetails.piece(d, l, r)
      delete d.details
      Object.assign(d, section)
    }
    if (!d.sequence) d.schematic = true
    d.sequence = (text + text).slice(l, r)
    d.sites = r - l
    check(d.sites >= 3, 'Leave at least three positions on each piece.')
    d.ends = o.closed
      ? [0, 0, 0, 0]
      : d.ends.map((v, i) => (d.single && i >= 2 ? 0 : Math.max(0, i % 2 ? v - (n - r) : v - l)))
    check(
      d.ends[0] + d.ends[1] < d.sites && d.ends[2] + d.ends[3] < d.sites,
      'Choose a cut that leaves a base on each visible strand.',
    )
    const turns = d.turns ?? Math.max(1, Math.round(n / 10))
    d.phase = ((d.phase || 0) + lo * turns) % 1
    d.turns = turns * (hi - lo)
    return d
  }
  function fractions(o, a) {
    const snap = (f) => (o.duplex ? Math.round(f * o.duplex.sites) / o.duplex.sites : f)
    const l = snap(a.at),
      r = snap(a.to)
    check(inRange(a.at), 'Choose a cut position from 0 to 1.')
    if (a.action === 'cut') {
      if (o.closed) return [[l, l + 1]]
      check(l > 0 && l < 1, 'Cut between the two ends of the path.')
      return [
        [0, l],
        [l, 1],
      ]
    }
    check(
      ['trim', 'gap'].includes(a.action) && inRange(a.to) && l + EPS < r,
      'Choose the start before the end.',
    )
    if (a.action === 'trim') return [[l, r]]
    check(r - l < 1, 'Leave part of the brush in place.')
    return o.closed
      ? [[r, 1 + l]]
      : [
          [0, l],
          [r, 1],
        ].filter(([a, b]) => b - a > EPS)
  }
  function pieces(o, a, index) {
    check(
      o?.kind === 'strand' && !o.locked && !o.sequence && !o.plane,
      'Select an unlocked brush on the page. Detach linked copies or a perspective plane first.',
    )
    const g = BioBrush.spine(o)
    const plan = o.duplex || o.ribbon ? null : BrushPattern.plan(o, index.get(o.key), g)
    return fractions(o, a).map(([lo, hi], i) => {
      check((hi - lo) * g.length > 0.01, 'Keep a longer piece of the path.')
      const p = slice(structuredClone(o), g, lo, hi)
      if (i) {
        p.id = uuid()
        if (p.layerName) p.layerName = p.layerName.slice(0, 70) + ' · ' + (i + 1)
        delete p.textPin
      }
      if (o.ribbon) p.ribbon = section(o, g, p, lo, hi)
      else if (o.duplex) p.duplex = duplex(o, lo, hi)
      else {
        const { position } = intervals(lo, hi)
        p.placements = plan.placements
          .flatMap((mark) => {
            const at = position(mark.at, o.closed)
            return at == null ? [] : [{ ...mark, at }]
          })
          .sort((a, b) => a.at - b.at)
        check(
          p.placements.length,
          'Keep at least one repeat on each piece. Move the cut or reduce the spacing.',
        )
      }
      return p
    })
  }
  function apply(d, items, a, index) {
    check(
      items.length === 1 && items[0].kind === 'strand' && !items[0].locked,
      'Select one unlocked brush stroke.',
    )
    const o = items[0]
    let value
    if (a.action === 'handles') value = { ...o, smooth: true, tangents: handles(o) }
    else if (a.action === 'auto') {
      delete o.tangents
      o.smooth = true
      return [o]
    } else if (a.action === 'corner') {
      delete o.tangents
      o.smooth = false
      return [o]
    } else if (a.action === 'control') value = changeHandle(o, a.index, a.side, a.delta, !!a.link)
    else if (a.action === 'insert') {
      check(inRange(a.at), 'Choose a position on the stroke.')
      const g = BioBrush.spine(o),
        i = distanceIndex(g, a.at)
      check(Math.abs(i - Math.round(i)) > EPS, 'There is already an anchor here.')
      value = addAnchor(o, Math.floor(i), i % 1)
    } else if (a.action === 'remove') {
      check(Number.isInteger(a.index), 'Choose an anchor by index.')
      value = moveAnchor(o, a.index, 0, 0, true)
    } else {
      const result = pieces(o, a, index)
      check(d.things.length - 1 + result.length <= 1500, 'The page has too many layers.')
      d.things.splice(d.things.indexOf(o), 1, ...result)
      return result
    }
    d.things[d.things.indexOf(o)] = value
    return [value]
  }
  function inspect(o, a, index) {
    check(o.kind === 'strand', 'Choose a brush stroke.')
    const g = BioBrush.spine(o)
    const info = {
      id: o.id,
      closed: o.closed,
      mode: o.smooth === false ? 'corner' : o.tangents ? 'handles' : 'auto',
      anchors: o.points,
      controls: handles(o),
      length: g.length,
    }
    if (o.ribbon) return { ...info, ...BioBrush.inspect(o, a) }
    if (o.duplex)
      return {
        ...info,
        duplex: { ...o.duplex, sequence: letters(o.duplex) },
        ...StrandDetails.inspect(o, a, g),
      }
    return { ...info, ...BrushPattern.inspect(o, a, index, g) }
  }
  const guide = () => ({
    actions: ['cut', 'trim', 'gap', 'insert', 'remove', 'handles', 'auto', 'corner', 'control'],
    positions:
      'at and to measure distance along the curve from 0 to 1. DNA snaps to boundaries between positions. A single cut opens a ring. Trim keeps the interval and gap removes it.',
    nodes:
      'Insert an anchor at a distance fraction or remove a zero-based index. Handles converts a smooth curve to editable cubic controls. Control takes index, side (0 in, 1 out), delta [dx,dy] as offsets from the anchor divided by layer width and height, and link to align its opposite handle. Auto resets automatic smoothing and corner uses straight segments.',
  })
  return {
    validate,
    handles,
    closest,
    world,
    local,
    addAnchor,
    moveAnchor,
    dragHandle,
    letters,
    pieces,
    apply,
    inspect,
    guide,
  }
})()
