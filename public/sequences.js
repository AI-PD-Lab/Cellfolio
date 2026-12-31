// A linked sequence is made of ordinary figure layers. Each generated layer
// carries its own source references so that partial copies remain usable.
// Keeping the realized artwork also preserves vector export in older readers.
const Sequences = (() => {
  const P = PathStudio
  const modes = {
    blend: 'Blend',
    path: 'Along a curve',
    line: 'Line',
    grid: 'Grid',
    ring: 'Ring',
    spiral: 'Spiral',
    symmetry: 'Symmetry',
    field: 'Scatter',
  }
  const easing = {
    linear: 'Even',
    in: 'Ease in',
    out: 'Ease out',
    smooth: 'Smooth',
    sine: 'Sine',
    hold: 'Hold then change',
  }
  const spaces = { lab: 'Perceptual', rgb: 'RGB', short: 'Hue · short', long: 'Hue · long' }
  const defaults = {
    steps: 5,
    spacing: 0,
    bend: 0,
    ease: 'linear',
    styleEase: 'linear',
    turnEase: 'linear',
    bias: 0,
    turns: 0,
    follow: false,
    reverse: false,
    phase: 0,
    match: true,
    start: 0,
    end: 100,
  }
  const limits = {
    centerX: [-50000, 50000],
    centerY: [-50000, 50000],
    spokes: [1, 32, true],
    steps: [1, 360, true],
    spacing: [0, 10000],
    bend: [-3000, 3000],
    bias: [-95, 95],
    turns: [-12, 12, true],
    phase: [-100, 100],
    start: [0, 99.99],
    end: [0.01, 100],
    samples: [12, 320, true],
    count: [2, 400, true],
    dx: [-10000, 10000],
    dy: [-10000, 10000],
    columns: [1, 400, true],
    stagger: [-200, 200],
    radius: [1, 5000],
    outer: [1, 10000],
    sweep: [-3600, 3600],
    angle: [-3600, 3600],
    twist: [-3600, 3600],
    scale: [1, 2000],
    fade: [0, 100],
    jitter: [0, 1000],
    spin: [0, 360],
    vary: [0, 95],
    seed: [1, 10000000, true],
    gap: [0, 1000],
  }
  const initial = {
    ...defaults,
    mode: 'line',
    samples: 96,
    smooth: false,
    space: 'lab',
    count: 6,
    dx: 80,
    dy: 80,
    columns: 4,
    stagger: 0,
    radius: 160,
    outer: 300,
    sweep: 360,
    angle: 0,
    twist: 0,
    scale: 100,
    fade: 100,
    jitter: 0,
    spin: 0,
    vary: 0,
    seed: 47,
    gap: 0,
    avoid: false,
    reverseOrder: false,
    cycle: true,
  }
  const options = Object.keys(initial).concat([
    'guide',
    'stops',
    'stages',
    'endColor',
    'centerX',
    'centerY',
    'spokes',
    'mirror',
  ])
  const validId = (k) => typeof k === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(k)
  const check = (v, m = 'Check the arrangement settings.') => {
    if (!v) throw Error(m)
  }
  const dict = (v, keys) => {
    check(v && typeof v === 'object' && !Array.isArray(v))
    for (const k of Object.keys(v))
      check(keys.includes(k), 'Unknown arrangement option “' + k.slice(0, 40) + '”.')
  }
  function setting(k, v) {
    if (Object.hasOwn(limits, k)) {
      const [lo, hi, integer] = limits[k]
      check(
        Number.isFinite(v) && v >= lo && v <= hi && (!integer || Number.isInteger(v)),
        'For ' +
          k +
          ' use ' +
          (integer ? 'a whole number ' : 'a value ') +
          'from ' +
          lo +
          ' to ' +
          hi +
          '.',
      )
    } else if (k === 'guide') check(validId(v), 'Choose a valid guide layer.')
    else if (k === 'endColor')
      check(/^#[a-fA-F0-9]{6}$/.test(v) && typeof v === 'string', 'Use a six-digit end color.')
    else if (k === 'mirror' || typeof initial[k] === 'boolean')
      check(typeof v === 'boolean', 'Choose true or false for ' + k + '.')
    else
      check(
        typeof v === 'string' && Object.hasOwn(k === 'mode' ? modes : k === 'space' ? spaces : easing, v),
        'Check the ' + k + ' option.',
      )
    return v
  }
  const stage = (plan, i) => ({ ...plan, ...plan.stages?.[i] })
  function normal(raw) {
    dict(raw, options)
    const p = { ...initial }
    for (const [k, v] of Object.entries(raw)) {
      if (v == null || k === 'stops' || k === 'stages') continue
      p[k] = setting(k, v)
    }
    const ids = raw.stops
    check(
      Array.isArray(ids) && ids.every(validId) && new Set(ids).size === ids.length,
      'Choose distinct original layers for the arrangement.',
    )
    check(
      p.mode === 'blend' ? ids.length >= 2 && ids.length <= 12 : ids.length === 1,
      p.mode === 'blend' ? 'Choose 2–12 vector shapes to blend.' : 'Select one object to repeat.',
    )
    p.stops = [...ids]
    if (p.mode === 'symmetry') {
      check(p.centerX != null && p.centerY != null, 'Choose a center point.')
      Object.assign(p, Symmetry.plan(p))
    }
    if (raw.stages != null) {
      check(
        Array.isArray(raw.stages) && raw.stages.length <= ids.length - 1,
        'Use at most one override per transition.',
      )
      p.stages = raw.stages.map((o) => {
        if (o == null) return {}
        dict(o, Object.keys(defaults).concat('guide'))
        return Object.fromEntries(
          Object.entries(o)
            .filter(([, v]) => v != null)
            .map(([k, v]) => [k, setting(k, v)]),
        )
      })
    }
    if (!['blend', 'path', 'field'].includes(p.mode)) delete p.guide
    if (p.mode === 'path') check(p.guide, 'Choose a curve to follow.')
    for (let i = 0; i < Math.max(1, ids.length - 1); i++) {
      const s = stage(p, i)
      check(!ids.includes(s.guide), 'Choose a separate guide path.')
      check(s.start < s.end, 'Guide start must come before its end.')
    }
    return p
  }
  function validate(v) {
    dict(v, ['run', 'slot', 'stage', 'total', 'plan'])
    check(
      validId(v.run) &&
        Number.isInteger(v.stage) &&
        Number.isInteger(v.slot) &&
        Number.isInteger(v.total) &&
        v.slot > 0 &&
        v.slot <= v.total &&
        v.total <= 400,
      'Invalid generated step.',
    )
    const p = normal(v.plan)
    check(v.stage >= 0 && v.stage < Math.max(p.stops.length - 1, 1), 'Unknown transition.')
    return { run: v.run, stage: v.stage, slot: v.slot, total: v.total, plan: p }
  }
  const referenceIds = (p) => [
    ...new Set([...p.stops, p.guide, ...(p.stages || []).map((o) => o.guide)].filter(Boolean)),
  ]
  const allowed = (o) =>
    !!o &&
    !o.sequence &&
    !o.plane &&
    !o.clips &&
    !o.master &&
    !o.field &&
    !o.inset &&
    !o.story &&
    !o.from &&
    !o.to &&
    !o.metric &&
    !o.scaleBar
  const repeatable = (o) =>
    allowed(o) &&
    ['rect', 'ellipse', 'icon', 'image', 'path', 'strand', 'text', 'line', 'arrow', 'leader'].includes(
      o.kind,
    ) &&
    !o.imageLab
  const blendable = (o) => allowed(o) && P.shape(o)
  const stamp = () => crypto.randomUUID()
  const clamp = (a, b, x) => Math.min(b, Math.max(a, x))
  const lerp = (a, b, t) => a + (b - a) * t
  const point = (a, b, t) => a.map((v, i) => lerp(v, b[i], t))
  const mid = (o) => [o.x + o.w / 2, o.y + o.h / 2]
  const rad = (a) => (Math.PI * a) / 180
  const unit = (a) => [Math.cos(rad(a)), Math.sin(rad(a))]
  const rot = ([x, y], a) => {
    const [c, s] = unit(a)
    return [c * x - s * y, s * x + c * y]
  }
  const sum = (a, b, m = 1) => [a[0] + b[0] * m, a[1] + b[1] * m]
  const angle = (v) => (Math.atan2(v[1], v[0]) * 180) / Math.PI
  const normalAngle = (a) => (((a % 360) + 540) % 360) - 180
  const length = (v) => Math.hypot(...v)
  const pair = (p) => [p.x, p.y]
  const ease = (kind, t, bias = 0) => {
    if (bias) t = t / (t + (1 - t) * Math.pow(9, bias / 95))
    if (kind === 'smooth') return t * t * (3 - 2 * t)
    if (kind === 'in') return t * t
    if (kind === 'out') return t * (2 - t)
    if (kind === 'sine') return (1 - Math.cos(t * Math.PI)) / 2
    if (kind === 'hold') return t < 0.5 ? 0 : 2 * t - 1
    return t
  }
  function paint(a, b, t, space) {
    if (!a || !b || a === b) return a || b
    if (space === 'lab') return ColorBook.mix(a, b, t)
    if (space === 'rgb')
      return (
        '#' +
        [1, 3, 5]
          .map((i) =>
            Math.round(lerp(parseInt(a.slice(i, i + 2), 16), parseInt(b.slice(i, i + 2), 16), t))
              .toString(16)
              .padStart(2, '0'),
          )
          .join('')
      )
    const [l, c, h] = ColorBook.lch(a),
      [L, C, H] = ColorBook.lch(b)
    const base = c < 0.0001 ? H : h
    let d = C < 0.0001 ? 0 : normalAngle(H - base)
    if (space === 'long' && Math.abs(d) > 1e-6) d += d < 0 ? 360 : -360
    return ColorBook.fromLch(lerp(l, L, t), lerp(c, C, t), base + d * t)
  }
  function curve(o) {
    check(blendable(o), 'Choose an independent vector shape or an ordinary line.')
    const parts = P.paths(P.from(o))
    check(
      parts.length === 1 && parts[0].length > 0.01,
      'Choose a single, non-empty contour. Separate compound paths first.',
    )
    check(parts[0].segments.length <= 4096, 'Simplify paths with over 4,096 nodes before arranging them.')
    return parts[0]
  }
  const sample = (p, t) => pair(p.getPointAt(clamp(0, p.length, p.length * t)) || p.lastSegment.point)
  // Fit an arbitrary open spine to each pair of endpoints with a similarity
  // transform. A repeated motif follows a translated (unscaled) copy instead.
  function spine(a, b, s, guide) {
    let fn,
      dist,
      loop = false
    const to = b ? sum(b, a, -1) : null
    if (guide) {
      const path = curve(guide)
      const u = s.start / 100,
        v = s.end / 100
      const locate = (t) => sample(path, lerp(u, v, s.reverse ? 1 - t : t))
      const q = locate(0),
        d = sum(locate(1), q, -1)
      if (b)
        check(
          length(to) > 0.01 && length(d) > 0.01,
          'Use an open part of the guide and two distinct centers.',
        )
      const factor = b ? length(to) / length(d) : 1
      const turn = b ? angle(to) - angle(d) : 0
      dist = path.length * (v - u) * factor
      loop = path.closed && u === 0 && v === 1
      fn = (t) => sum(a, rot(sum(locate(t), q, -1), turn), factor)
    } else {
      check(b, 'Choose a guide for this arrangement.')
      if (!s.bend) {
        fn = (t) => point(a, b, t)
        dist = length(to)
      } else {
        const C = P.scope()
        const p = new C.Path({ insert: false })
        p.moveTo(a)
        p.quadraticCurveTo(sum(point(a, b, 0.5), unit(angle(to) + 90), 2 * s.bend), b)
        dist = p.length
        fn = (t) => sample(p, t)
      }
    }
    const tangent = (t) => angle(sum(fn(Math.min(1, t + 0.00005)), fn(Math.max(0, t - 0.00005)), -1))
    return { at: fn, dist, loop, tangent }
  }
  function style(o) {
    const line = Routes.line(o)
    const scale = Appearance.strokeFactor(o)
    return {
      color: o.color || o.stroke || '#334155',
      noFill: line || o.noFill,
      stroke: line ? o.color : o.stroke,
      weight: (o.weight ?? 3) * scale,
      opacity: o.opacity ?? 1,
      gradient: o.gradient,
    }
  }
  function morph(a, b, s, guide) {
    const C = P.scope(),
      p = curve({ ...a, rot: 0 }),
      q = curve({ ...b, rot: 0 })
    check(p.closed === q.closed, 'Both shapes must be closed, or both open.')
    const ca = mid(a),
      cb = mid(b),
      sa = style(a),
      sb = style(b)
    check(!!sa.noFill === !!sb.noFill, 'Blend either two filled shapes or two outlines.')
    const route = spine(ca, cb, s, guide)
    const count = s.spacing ? Math.max(1, Math.round(route.dist / s.spacing) - 1) : s.steps
    check(count <= 360 && count * s.samples <= 64000, 'Use wider spacing or fewer steps and samples.')
    if (s.match && p.closed && p.clockwise !== q.clockwise) q.reverse()
    if (s.reverse && !guide) q.reverse()
    const samples = s.samples
    function contour(path, center) {
      return Array.from({ length: samples }, (_, i) =>
        sum(sample(path, i / (samples - (path.closed ? 0 : 1))), center, -1),
      )
    }
    const one = contour(p, ca),
      two = contour(q, cb)
    let offset = 0
    if (s.match && p.closed) {
      let best = Infinity
      const n = Math.min(24, samples)
      for (let j = 0; j < samples; j++) {
        let score = 0
        for (let l = 0; l < n; l++) {
          const i = Math.floor((l * samples) / n)
          const u = one[i],
            v = two[(i + j) % samples]
          score += length(sum(u, v, -1)) ** 2
        }
        if (score < best) {
          best = score
          offset = j
        }
      }
    }
    if (p.closed) offset = (offset + Math.round((s.phase * samples) / 100) + samples) % samples
    const start = a.rot || 0,
      delta = normalAngle((b.rot || 0) - start) + 360 * s.turns
    const at0 = s.follow ? route.tangent(0) : 0
    const at1 = s.follow ? at0 + normalAngle(route.tangent(1) - at0) : 0
    const build = (i) => {
      const u = i / (count + 1)
      const t = ease(s.ease, u, s.bias),
        f = ease(s.styleEase, u),
        turn = ease(s.turnEase, u)
      const position = route.at(t)
      const degrees =
        start + turn * delta + (s.follow ? normalAngle(route.tangent(t) - lerp(at0, at1, t)) : 0)
      const path = new C.Path({
        insert: false,
        closed: p.closed,
        segments: one.map((v, j) => sum(position, rot(point(v, two[(j + offset) % samples], f), degrees))),
      })
      if (s.smooth) path.smooth({ type: 'catmull-rom', factor: 0.5 })
      const mix = (x, y) => paint(x, y, f, s.space)
      const v = P.data(path, {
        kind: 'path',
        color: mix(sa.color, sb.color),
        opacity: lerp(sa.opacity, sb.opacity, f),
        matrix: [1, 0, 0, 1, 0, 0],
        w: 1,
        h: 1,
      })
      if (sa.noFill) v.noFill = true
      if (sa.stroke || sb.stroke) {
        v.stroke = mix(sa.stroke || sa.color, sb.stroke || sb.color)
        v.weight = clamp(0.1, 100, lerp(sa.stroke ? sa.weight : 0, sb.stroke ? sb.weight : 0, f))
        v.cap = a.cap || 'round'
        v.join = a.join || 'round'
      }
      if (sa.gradient || sb.gradient) {
        const g = sa.gradient,
          h = sb.gradient
        const base = g && h ? (f < 0.5 ? g : h) : g || h
        v.gradient = {
          ramp: base.ramp,
          fill: mix(g?.fill || sa.color, h?.fill || sb.color),
          end: mix(g?.end || sa.color, h?.end || sb.color),
          angle: lerp(g?.angle || 0, h?.angle || 0, f),
        }
      }
      return v
    }
    return { count, build, dist: route.dist }
  }

  // Random sequential placement with clearance to every boundary segment.
  // The bounding disc also protects a rotated or resized copy at a concavity.
  function scatter(o, s, guide) {
    const center = mid(o)
    const radius =
      (o.kind === 'ellipse' || o.kind === 'icon' ? Math.max(o.w, o.h) : Math.hypot(o.w, o.h)) / 2
    const spots = [[...center, radius]]
    let boundary = null,
      box = null,
      budget = 18000000
    if (guide) {
      const path = curve(guide)
      check(path.closed, 'Choose a closed silhouette to contain the copies.')
      box = path.bounds
      boundary = P.asLines(path, 0.3)[0].points
      check(boundary.length <= 1000, 'Simplify the boundary to fewer than 1,000 edges.')
    }
    function inside(x, y, r) {
      if (!boundary) return true
      let inside = false
      for (let j = 0, k = boundary.length - 1; j < boundary.length; k = j++) {
        const [u, v] = boundary[k],
          [a, b] = boundary[j]
        const dx = a - u,
          dy = b - v
        if (v > y !== b > y && x < u + (dx * (y - v)) / dy) inside = !inside
        const t = clamp(0, 1, ((x - u) * dx + (y - v) * dy) / (dx * dx + dy * dy || 1))
        if ((x - u - t * dx) ** 2 + (y - v - t * dy) ** 2 < (r + 0.31) ** 2) return false
      }
      return inside
    }
    return (random, scale) => {
      const r = radius * scale
      for (let i = 0; i < 800; i++) {
        budget -= spots.length + (boundary?.length || 0)
        if (budget < 0) break
        const v = box
          ? [box.x + random() * box.width, box.y + random() * box.height]
          : sum(center, rot([random() * s.dx, random() * s.dy], s.angle))
        const [x, y] = sum(v, unit(random() * 360), s.jitter * Math.sqrt(random()))
        if (s.avoid && spots.some(([u, v, z]) => (x - u) ** 2 + (y - v) ** 2 < (r + z + s.gap) ** 2))
          continue
        if (!inside(x, y, r + s.gap)) continue
        spots.push([x, y, r])
        return [x, y]
      }
      throw Error(
        'Could place ' +
          (spots.length - 1) +
          ' copies. Try fewer objects, a larger region or a smaller gap.',
      )
    }
  }
  function guideStart(guide, p) {
    const path = curve(guide)
    return sample(path, (p.reverse ? p.end : p.start) / 100)
  }
  function repeat(o, s, guide) {
    if (s.mode === 'symmetry') return Symmetry.repeat(o, s)
    check(repeatable(o), 'Choose an independent shape, icon, line, brush, text frame or ordinary image.')
    const a = mid(o),
      G = createGeometry()
    const place = s.mode === 'field' ? scatter(o, s, guide) : null
    const route = s.mode === 'path' ? spine(a, null, s, guide) : null
    const circle = s.mode === 'ring' || s.mode === 'spiral'
    const loop = s.cycle && (s.mode === 'ring' || !!route?.loop)
    const dist = route?.dist ?? (s.mode === 'ring' ? Math.abs(rad(s.sweep) * s.radius) : 0)
    const count =
      s.spacing && dist > 0 ? Math.max(1, Math.round(dist / s.spacing) - (loop ? 1 : 0)) : s.count - 1
    check(count < 400, 'Use a larger step distance to place up to 400 objects.')
    check(
      JSON.stringify(o).length * count < 8e6,
      'Reduce the number of copies or simplify the source artwork (8 MB per arrangement).',
    )
    const r0 = route && s.follow ? route.tangent(0) : 0
    const build = (i) => {
      let seed = ((i * 2246822519) ^ s.seed) >>> 0
      const rnd = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
        return seed / 4294967296
      }
      const u = i / count,
        t = ease(s.ease, i / (count + (loop ? 1 : 0)), s.bias)
      let center,
        angle = s.twist * ease(s.turnEase, u)
      if (route) {
        center = route.at(t)
        if (s.follow) angle += route.tangent(t) - r0
      } else if (circle) {
        const r = s.mode === 'spiral' ? lerp(s.radius, s.outer, t) : s.radius
        center = sum(sum(a, unit(s.angle), -s.radius), unit(s.angle + s.sweep * t), r)
        if (s.follow) angle += s.sweep * t
      } else if (s.mode === 'grid') {
        const row = Math.floor(i / s.columns)
        center = sum(
          a,
          rot([((i % s.columns) + ((row % 2) * s.stagger) / 100) * s.dx, row * s.dy], s.angle),
        )
      } else if (s.mode === 'field') {
        rnd()
        center = sum(a, rot([rnd() * s.dx, rnd() * s.dy], s.angle))
      } else center = sum(a, rot([s.dx, s.dy], s.angle), t * count)
      center = sum(center, unit(rnd() * 360), Math.sqrt(rnd()) * s.jitter)
      angle += (2 * rnd() - 1) * s.spin
      const f = ease(s.styleEase, u)
      const scale = lerp(1, s.scale / 100, f) * (1 + ((2 * rnd() - 1) * s.vary) / 100)
      if (place) center = place(rnd, scale)
      const result = structuredClone(o)
      for (const k of [
        'id',
        'symbol',
        'pins',
        'inks',
        'locked',
        'hidden',
        'group',
        'folders',
        'ownHidden',
        'ownLocked',
        'review',
      ])
        delete result[k]
      G.transform([result], [o], o, scale, angle, center)
      if (o.kind === 'path' && o.weight) result.weight = o.weight
      if (o.radius != null) result.radius = clamp(0, 5000, o.radius * scale)
      if (result.fs) result.fs = clamp(4, 500, result.fs)
      result.opacity = lerp(o.opacity ?? 1, ((o.opacity ?? 1) * s.fade) / 100, f)
      if (s.endColor) {
        const fill = (k) => {
          if (result[k]) result[k] = paint(result[k], s.endColor, f, s.space)
        }
        fill('color')
        if (o.noFill) fill('stroke')
        if (result.gradient)
          for (const k of ['fill', 'end'])
            result.gradient[k] = paint(result.gradient[k], s.endColor, f, s.space)
        if (o.illustration) {
          const c = BioDesign.colors(o.illustration)
          result.illustration.colors = Object.fromEntries(
            Object.entries(c).map(([k, v]) => [k, paint(v, s.endColor, f, s.space)]),
          )
        }
      }
      return result
    }
    return { count, build, dist }
  }
  const slot = (q) => q.stage + ':' + q.slot
  const base = (list) => new Map(list.map((o) => [o.id, o]))
  function compute(things, raw, existing = [], auto = false) {
    const p = normal(raw),
      byId = base(things)
    check(
      referenceIds(p).every((id) => byId.has(id)),
      'One of the original layers is missing.',
    )
    const sources = p.stops.map((id) => byId.get(id))
    const old = new Map(existing.map((o) => [slot(o.sequence), o]))
    const totals = new Map(existing.map((o) => [o.sequence.stage, o.sequence.total]))
    const run = existing[0]?.sequence.run || stamp()
    const stages = [],
      made = []
    let size = 0,
      cost = 0
    const n = Math.max(sources.length - 1, 1)
    const path = LayerTree.path(sources[0]).filter((g, i) =>
      sources.every((o) => LayerTree.path(o)[i]?.id === g.id),
    )
    for (let i = 0; i < n; i++) {
      const s = stage(p, i),
        guide = byId.get(s.guide)
      const r =
        p.mode === 'blend' ? morph(sources[i], sources[i + 1], s, guide) : repeat(sources[0], s, guide)
      const count = r.count
      cost += count * (p.mode === 'blend' ? s.samples : 1)
      check(
        made.length + count <= 400 && cost <= 64000,
        'Use at most 400 generated layers and 64,000 sampled points.',
      )
      stages.push({ index: i, count, length: r.dist })
      for (let j = 1; j <= count; j++) {
        const key = i + ':' + j,
          prior = old.get(key)
        // Explicit edits restore the requested count. Automatic edits keep
        // holes left by deleted or manually detached copies.
        if (auto && !prior && j <= (totals.get(i) ?? count)) continue
        const o = r.build(j)
        check(
          [o.x, o.y, o.w, o.h].every((v) => Number.isFinite(v) && Math.abs(v) <= 50000),
          'Keep the arrangement within 50,000 pixels.',
        )
        o.id = prior?.id || stamp()
        o.layerName =
          prior?.layerName ||
          (n > 1 ? 'Stage ' + (i + 1) + ' · ' : '') +
            modes[s.mode] +
            ' ' +
            (j + (s.mode === 'blend' ? 0 : 1))
        if (prior?.tag != null) o.tag = prior.tag
        LayerTree.put(o, prior ? LayerTree.path(prior) : path, {
          hidden: !!prior?.hidden,
          locked: !!prior?.locked,
        })
        o.sequence = { run, stage: i, slot: j, total: count, plan: p }
        size += JSON.stringify(o).length
        check(size < 12e6, 'Choose a smaller arrangement. Keep the generated layers under 12 MB.')
        made.push(o)
      }
    }
    check(
      made.length + things.length - existing.length <= 1500,
      'The page can hold 1,500 layers. Reduce the count.',
    )
    return { made, stages, plan: p, run, sources }
  }
  function runs(things) {
    const result = new Map()
    for (const o of things)
      if (o.sequence) {
        const k = o.sequence.run
        if (!result.has(k)) result.set(k, [])
        result.get(k).push(o)
      }
    return result
  }
  function find(things, items, run) {
    const selected = new Set(items.map((o) => o.id)),
      all = runs(things)
    if (run) {
      check(all.has(run), 'Choose an existing arrangement on this artboard.')
      return all.get(run)
    }
    const explicit = new Set(items.map((o) => o.sequence?.run).filter(Boolean))
    const candidates = explicit.size
      ? [...explicit].map((k) => all.get(k)).filter(Boolean)
      : [...all.values()].filter((r) => r[0].sequence.plan.stops.some((id) => selected.has(id)))
    check(candidates.length === 1, 'Select a generated layer from one arrangement.')
    return candidates[0]
  }
  function update(things, old, p, auto = false) {
    const result = compute(things, p, old, auto)
    const existing = new Set(old.map((o) => o.id))
    const wanted = base(result.made)
    const removed = new Set([...existing].filter((id) => !wanted.has(id)))
    check(!old.some((o) => o.locked), 'Unlock the generated layers before updating the arrangement.')
    check(
      !things.some(
        (o) =>
          removed.has(o.from) ||
          removed.has(o.to) ||
          o.inset?.ids?.some((id) => removed.has(id)) ||
          o.clips?.some((m) => removed.has(m.source)),
      ),
      'Detach references to the affected steps before reducing their count.',
    )
    const first = old.length
      ? things.findIndex((o) => existing.has(o.id))
      : things.indexOf(result.sources[0]) + 1
    if (!auto || removed.size || result.made.length !== old.length) {
      const out = things.filter((o) => !existing.has(o.id))
      const add = p.reverseOrder ? [...result.made].reverse() : result.made
      out.splice(first, 0, ...add)
      things.splice(0, things.length, ...out)
    } else {
      for (const [i, o] of things.entries()) if (wanted.has(o.id)) things[i] = wanted.get(o.id)
    }
    return result.made
  }
  function references(plan, fn) {
    const copy = structuredClone(plan)
    copy.stops = copy.stops.map(fn)
    if (copy.guide) copy.guide = fn(copy.guide)
    for (const s of copy.stages || []) if (s?.guide) s.guide = fn(s.guide)
    return copy
  }
  function remap(copies, ids) {
    for (const members of runs(copies).values()) {
      const p = members[0].sequence.plan
      const linked = referenceIds(p).every((id) => ids.has(id))
      const run = stamp(),
        plan = linked ? references(p, (id) => ids.get(id)) : null
      for (const o of members) {
        if (!linked) delete o.sequence
        else o.sequence = { ...o.sequence, run, plan }
      }
    }
  }
  function checkPage(things) {
    const byId = base(things)
    for (const members of runs(things).values()) {
      const p = members[0].sequence.plan,
        keys = new Set()
      const text = JSON.stringify(p)
      if (!referenceIds(p).every((id) => byId.has(id))) {
        for (const o of members) delete o.sequence
        continue
      }
      check(
        referenceIds(p).every((id) => !byId.get(id).sequence),
        'A sequence cannot use generated steps as inputs. Detach the steps first.',
      )
      for (const o of members) {
        check(
          !keys.has(slot(o.sequence)) && JSON.stringify(o.sequence.plan) === text,
          'All linked steps must have distinct positions in the same arrangement.',
        )
        check(
          !o.symbol &&
            !o.master &&
            !o.pins &&
            !o.field &&
            !o.clips &&
            !o.plane &&
            !o.story &&
            !o.from &&
            !o.to,
          'Detach the step before linking it elsewhere.',
        )
        check(
          p.mode === 'blend' ? o.kind === 'path' : o.kind === byId.get(p.stops[0]).kind,
          'The step must match the source type.',
        )
        keys.add(slot(o.sequence))
      }
    }
  }
  // Skip labels, visibility and folder metadata. These are valid local edits.
  const signature = ({
    id,
    layerName,
    tag,
    sequence,
    hidden,
    locked,
    group,
    folders,
    ownHidden,
    ownLocked,
    ...o
  }) => JSON.stringify(o)
  const pages = (d) => (d ? Artboards.records(d) : [])
  const capture = (d) => {
    if (!pages(d).some((p) => p.things.some((o) => o.sequence))) return null
    return new Map(
      pages(d)
        .filter((p) => p.things.some((o) => o.sequence))
        .map((p) => {
          const linked = new Set(
            [...runs(p.things).values()].flatMap((list) => referenceIds(list[0].sequence.plan)),
          )
          return [
            p.id,
            new Map(
              p.things.filter((o) => o.sequence || linked.has(o.id)).map((o) => [o.id, signature(o)]),
            ),
          ]
        }),
    )
  }
  function sync(previous, d) {
    const warnings = new Set()
    let released = 0,
      changed = 0
    for (const page of pages(d)) {
      const groups = runs(page.things)
      if (!groups.size) continue
      const index = base(page.things),
        before = previous?.get(page.id)
      for (const group of groups.values()) {
        const p = group[0].sequence.plan,
          ids = referenceIds(p)
        const detach = () => {
          for (const o of group) delete o.sequence
          released += group.length
        }
        if (!ids.every((k) => index.has(k) && !index.get(k).sequence)) {
          detach()
          continue
        }
        if (!before || !ids.every((k) => before.has(k))) continue
        const moved = (o) => before.has(o.id) && before.get(o.id) !== signature(o)
        if (!ids.some((k) => moved(index.get(k)))) {
          for (const o of group)
            if (moved(o)) {
              delete o.sequence
              released++
            }
          continue
        }
        try {
          const made = update(page.things, group, p, true)
          changed += made.length
        } catch (e) {
          detach()
          warnings.add(e.message)
        }
      }
    }
    return { changed, released, warnings: [...warnings] }
  }
  function plans(things, id) {
    const result = []
    for (const [run, members] of runs(things)) {
      const plan = members[0].sequence.plan
      if (id && !members.some((o) => o.id === id) && !referenceIds(plan).includes(id)) continue
      const steps = members
        .map((o) => ({ id: o.id, slot: o.sequence.slot, stage: o.sequence.stage, total: o.sequence.total }))
        .sort((a, b) => a.stage - b.stage || a.slot - b.slot)
      result.push({ run, plan, steps })
    }
    return result
  }
  function apply(doc, items, a, key = (id) => id) {
    const action = a.action || 'create'
    check(
      ['create', 'edit', 'replace', 'refresh', 'select', 'sources', 'detach', 'expand'].includes(action),
      'Choose a known arrangement action.',
    )
    const old = action === 'create' ? [] : find(doc.things, items, a.run)
    const previous = old[0]?.sequence.plan
    const selected = new Set(items)
    if (action === 'detach' || action === 'expand') {
      const l = action === 'expand' ? old : old.filter((o) => selected.has(o))
      check(l.length && !l.some((o) => o.locked), 'Choose unlocked steps to detach.')
      for (const o of l) delete o.sequence
      return l
    }
    if (action === 'select') return old
    if (action === 'sources') {
      const byId = base(doc.things)
      return previous.stops.map((id) => byId.get(id))
    }
    const patch = Object.fromEntries(options.filter((k) => Object.hasOwn(a, k)).map((k) => [k, a[k]]))
    if (patch.stops) {
      check(Array.isArray(patch.stops), 'Pass the layer IDs of the original shapes in order.')
      patch.stops = patch.stops.map(key)
    }
    if (patch.guide) patch.guide = key(patch.guide)
    if (patch.stages) {
      check(Array.isArray(patch.stages), 'Choose one set of overrides per transition.')
      patch.stages = patch.stages.map((q) => (q?.guide ? { ...q, guide: key(q.guide) } : q))
    }
    if (patch.mode === 'symmetry' && (action === 'replace' || previous?.mode !== 'symmetry')) {
      patch.centerX ??= doc.w / 2
      patch.centerY ??= doc.h / 2
      patch.angle ??= 90
    }
    const settings = normal({
      mode: items.length > 1 ? 'blend' : 'line',
      stops: items.map((o) => o.id),
      ...(action === 'replace' ? {} : previous),
      ...patch,
    })
    return update(doc.things, old, settings)
  }
  function guide() {
    return {
      modes,
      easing,
      spaces,
      limits,
      defaults: initial,
      symmetry: Symmetry.examples(),
      overrides: Object.keys(defaults).concat('guide'),
      use: 'Use edit_figure op sequence. Select originals in order, or specify stops. Blend 2–12 simple open or closed shapes, or repeat one layer. Each output is a native editable layer. Move or style an original to refresh. Direct edits to a generated step make it independent. The command selects generated steps.',
      actions:
        'Create (default), edit with changed fields, replace with new settings, refresh, select generated layers, sources, detach selected steps or expand to unlink all. For existing sequences select one step or supply run from inspect_sequences. Editing a sequence restores omitted steps.',
      placement:
        'count includes the original. steps counts intermediate shapes per transition. Positive spacing chooses the nearest whole intervals along guides, rings and blends. Offsets and radius are in page pixels. Angles and twist are degrees, scale and fade are final percentages. The ring starts at the source. Its center is one radius back along angle. cycle omits the duplicate endpoint.',
      path: 'Supply guide as a layer ID. Repeats start at the original and follow a translated copy of the curve. A blend fits the guide between source centers. Choose start and end as percentages of path length. Use stages for per-pair settings. Set follow to orient to the tangent. Guides stay editable and may be hidden.',
      scatter:
        'For field mode use guide to distribute copies within a closed path, or supply width dx and height dy. The original stays in place. Use avoid to keep copies apart and gap for clearance in pixels. Use seed for a reproducible layout.',
      appearance:
        'A blend interpolates solid or simple gradient fills, opacity, basic outline, geometry and rotation. Use turnEase for rotation, styleEase for paint and shape, ease and bias for position. turns adds full rotations. Increase samples to preserve fine geometry. Use match and phase for closed contours.',
      examples: [
        {
          op: 'sequence',
          ids: ['a', 'b', 'c'],
          options: {
            mode: 'blend',
            steps: 6,
            stages: [{ bend: 40 }, { steps: 3, turns: 1 }],
            space: 'lab',
          },
        },
        {
          op: 'sequence',
          ids: ['cell'],
          options: { mode: 'ring', count: 12, radius: 180, follow: true, angle: -90 },
        },
        {
          op: 'sequence',
          ids: ['dot'],
          options: { mode: 'path', guide: 'spline', spacing: 45, scale: 60 },
        },
        { op: 'sequence', ids: ['step'], options: { action: 'edit', count: 20 } },
      ],
    }
  }
  return {
    options,
    initial,
    limits,
    defaults,
    modes,
    easing,
    spaces,
    normal,
    validate,
    checkPage,
    guideStart,
    repeatable,
    blendable,
    compute,
    capture,
    sync,
    remap,
    plans,
    apply,
    guide,
    find,
    referenceIds,
    paint,
  }
})()
