// A pressure stroke keeps one ordinary curve as its spine and one compact
// width profile. Its visible outline is an SVG path even outside the editor.
const InkStudio = (() => {
  const tips = {
    round: 'Round',
    flat: 'Flat',
    italic: 'Italic',
    liner: 'Twin line',
    rake: 'Rake',
    dry: 'Dry brush',
    broken: 'Broken line',
    beads: 'Beads',
    dots: 'Dots',
    hatch: 'Hatching',
    teeth: 'Teeth',
    thread: 'Stitches',
    wave: 'Wave',
    zigzag: 'Zigzag',
    ribbon: 'Crossing lines',
    sketch: 'Sketch',
  }
  const inputNames = { uniform: 'Fixed', pressure: 'Pen pressure', velocity: 'Speed', auto: 'Pen or speed' }
  const stabilizers = { none: 'Off', window: 'Moving average', rope: 'Rope' }
  const presets = {
    fineliner: ['Fineliner', 3, 'round', 'uniform'],
    pencil: ['Pencil', 4, 'round', 'uniform', { jitter: 0.04 }],
    pen: ['Fountain pen', 9, 'round', 'brush'],
    taper: ['Taper', 10, 'round', 'taper'],
    wash: ['Highlighter', 23, 'flat', 'uniform', {}, 0.5],
    bold: ['Broad marker', 26, 'flat', 'uniform'],
    calligraphy: ['Calligraphy', 18, 'italic', 'uniform', { angle: 33, aspect: 0.2 }],
    reed: ['Reed', 16, 'italic', 'pressure', { angle: -38, aspect: 0.34 }],
    fine: ['Technical pair', 10, 'liner', 'uniform', { aspect: 0.19 }],
    rail: ['Twin taper', 13, 'liner', 'brush', { aspect: 0.3 }],
    rake: ['Rake', 28, 'rake', 'uniform', { count: 5, aspect: 0.4 }],
    bristle: ['Bristle', 23, 'dry', 'brush', { count: 9, aspect: 0.69, jitter: 0.28 }],
    charcoal: ['Charcoal', 19, 'dry', 'pressure', { count: 7, aspect: 0.9, jitter: 0.53 }],
    dash: ['Dash', 8, 'broken', 'uniform', { spacing: 2.55, aspect: 0.58 }],
    dotted: ['Fine dots', 6, 'dots', 'uniform', { spacing: 1.75 }],
    bead: ['Beads', 14, 'beads', 'uniform', { spacing: 1.68, aspect: 0.13 }],
    stripes: ['Hatching', 20, 'hatch', 'uniform', { spacing: 0.45, aspect: 0.09, angle: 24 }],
    comb: ['Comb', 14, 'teeth', 'uniform', { spacing: 0.65, aspect: 0.14 }],
    suture: ['Suture', 18, 'thread', 'uniform', { spacing: 0.75, aspect: 0.12, angle: 20 }],
    wave: ['Wave', 18, 'wave', 'uniform', { aspect: 0.15, spacing: 2.1 }],
    signal: ['Zigzag', 18, 'zigzag', 'uniform', { aspect: 0.15, spacing: 1.45 }],
    weave: ['Braid', 19, 'ribbon', 'uniform', { aspect: 0.16, spacing: 2.3 }],
    draft: ['Sketch', 8, 'sketch', 'ends', { count: 3, aspect: 0.53, jitter: 0.72 }],
  }
  const options =
    'action id layerName preset points width color opacity profile nib closed smooth reverse start end stabilizer radius simplify controller minimum speed tolerance index at value samples keep symmetry linked'
  const check = (v, m = 'Check the vector brush settings.') => {
    if (!v) throw Error(m)
  }
  const one = (v, a) => {
    check(Object.hasOwn(a, v), 'Choose a listed brush setting.')
    return v
  }
  const limit = (v, min, max) => Math.max(min, Math.min(max, v))
  const num = (v, min, max) => {
    check(
      typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max,
      'Choose a value from ' + min + ' to ' + max + '.',
    )
    return v
  }
  const fmt = (v) => Math.round(v * 100000) / 100000
  const shape = (o) => o?.construction?.settings?.action === 'profile' && !!o.construction.settings.nib
  function read(v) {
    check(v && typeof v === 'object' && !Array.isArray(v))
    const result = {
      kind: one(v.kind ?? 'round', tips),
      angle: num(v.angle ?? 30, -360, 360),
      aspect: num(v.aspect ?? 0.23, 0.02, 1),
      count: num(v.count ?? 5, 2, 16),
      spacing: num(v.spacing ?? 1.5, 0.1, 20),
      jitter: num(v.jitter ?? 0, 0, 1),
      seed: num(v.seed ?? 1, 0, 2147483647),
      offset: num(v.offset ?? 0, -1, 1),
    }
    check(
      Number.isInteger(result.seed) && Number.isInteger(result.count),
      'Use whole numbers for seed and strand count.',
    )
    for (const k of Object.keys(v)) check(Object.hasOwn(result, k), 'Unknown brush setting ' + k)
    return result
  }
  function preset(id) {
    const [label, width, kind, key, params = {}, opacity = 1] = presets[one(id, presets)]
    return {
      label,
      width,
      opacity,
      profile: PathStudio.profiles[key].map((v) => v.slice()),
      nib: read({ kind, ...params }),
    }
  }
  const interp = (list, t, smooth = true) => {
    t = limit(t, 0, 1)
    const j = list.findIndex((v, i) => i > 0 && v[0] >= t)
    const [x, y] = list[j - 1],
      [u, z] = list[j]
    const f = (t - x) / (u - x)
    return y + (z - y) * (smooth ? f * f * (3 - 2 * f) : f)
  }
  const value = (p, t) => interp(p.profile, p.reverse ? 1 - t : t, p.smooth)
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
  const shift = ([x, y], nx, ny, d) => [x + nx * d, y + ny * d]
  const at = (path, f) => {
    const t = limit(f, 0, 1) * path.length
    const a = path.getPointAt(t),
      n = path.getNormalAt(t)
    check(a && n, 'Replace overlapping anchors on this stroke.')
    return [a.x, a.y, n.x, n.y]
  }
  function nibOutline(path, p, recording = null) {
    const v = p.nib,
      k = v.kind,
      r = p.width / 2
    const angle = (v.angle * Math.PI) / 180
    let seed = v.seed || 293
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return seed / 2147483648 - 1
    }
    const polygons = []
    let total = 0
    let mark = 0
    const add = (pts) => {
      if (recording) recording.push({ points: pts, begin: mark })
      total += pts.length
      check(total <= 18000, 'Shorten the stroke or reduce brush detail.')
      // Keep all solid marks in one winding direction so intersecting marks
      // meet without tiny transparent seams.
      let area = 0
      for (let j = 0, i = pts.length - 1; j < pts.length; i = j++)
        area += pts[i][0] * pts[j][1] - pts[i][1] * pts[j][0]
      polygons.push({ closed: true, points: area < 0 ? pts.reverse() : pts })
    }
    const disk = (center, radius, steps = 16) => {
      if (radius > 0.003)
        add(
          Array.from({ length: steps }, (_, i) =>
            shift(center, Math.cos((2 * Math.PI * i) / steps), Math.sin((2 * Math.PI * i) / steps), radius),
          ),
        )
    }
    const line = (a, b, width) => {
      const d = dist(a, b)
      if (!d || width < 0.004) return
      const nx = (a[1] - b[1]) / d,
        ny = (b[0] - a[0]) / d
      add([
        shift(a, nx, ny, width / 2),
        shift(b, nx, ny, width / 2),
        shift(b, nx, ny, -width / 2),
        shift(a, nx, ny, -width / 2),
      ])
    }
    const paths = PathStudio.paths(path)
    check(paths.length <= 32, 'Use up to 32 subpaths for a vector brush.')
    const strands =
      k === 'liner' || k === 'ribbon' ? 2 : ['rake', 'dry', 'sketch'].includes(k) ? v.count : 1
    const repeat = ['dots', 'beads', 'hatch', 'teeth', 'thread', 'broken'].includes(k)
    const waving = ['wave', 'ribbon', 'zigzag'].includes(k)
    const distance = recording ? paths.reduce((sum, curve) => sum + curve.length, 0) : 1
    let completed = 0
    for (const curve of paths) {
      const length = curve.length
      const start = completed
      completed += length
      const along = (t) => (start + t * length) / distance
      if (length < 0.01) continue
      const count = Math.max(1, Math.round(length / (p.width * v.spacing)))
      if (repeat) check(count <= 850, 'Increase the spacing or brush width for this path.')
      const budget = Math.floor(12300 / (paths.length * strands * 2))
      const n = limit(
        p.samples ??
          Math.ceil(Math.max(32, length / Math.max(1, Math.min(3, r * 0.6)), waving ? count * 14 : 0)),
        8,
        Math.max(8, Math.min(budget, 2400)),
      )
      const field = (t) => {
        const [x, y, nx, ny] = at(curve, t)
        const radius = value(p, t) * r
        return { t, x, y, nx, ny, radius, center: shift([x, y], nx, ny, v.offset * radius) }
      }
      const samples = Array.from({ length: n + 1 }, (_, i) => field(i / n))
      const strip = (list, strand = 0, constant = null) => {
        const left = [],
          right = []
        let prev = 0
        for (const s of list) {
          let { t, nx, ny, radius, center } = s
          let thick = constant != null ? radius * constant : radius,
            off = 0
          if (waving) {
            const u = Math.PI * 2 * count * t
            const f = k === 'zigzag' ? (2 * Math.asin(Math.sin(u))) / Math.PI : Math.sin(u)
            thick = radius * v.aspect
            off = (radius - thick) * f * (strand === 0 ? 1 : -1)
          } else if (strands > 1) {
            thick = k === 'liner' ? radius * v.aspect : (radius * v.aspect) / strands
            off = (radius - thick) * ((2 * strand) / (strands - 1) - 1)
          }
          if (v.jitter) {
            prev = 0.72 * prev + 0.28 * random()
            off += radius * v.jitter * prev * (k === 'sketch' ? 1.5 : 0.6)
            thick *= Math.max(0.03, 1 + v.jitter * random())
          }
          const c = shift(center, nx, ny, off)
          let ax = nx,
            ay = ny
          if (k === 'italic') {
            // The ellipse support function keeps a nib at its fixed page angle.
            const u = Math.cos(angle),
              w = Math.sin(angle)
            const a = nx * u + ny * w,
              b = -nx * w + ny * u
            const denom = Math.hypot(a, b * v.aspect)
            ax = (a * u - b * w * v.aspect ** 2) / denom
            ay = (a * w + b * u * v.aspect ** 2) / denom
          }
          left.push(shift(c, ax, ay, thick))
          right.push(shift(c, ax, ay, -thick))
          if (
            !curve.closed &&
            ['round', 'liner', 'rake', 'wave', 'sketch'].includes(k) &&
            (t === 0 || t === 1)
          ) {
            if (recording) mark = along(t)
            disk(c, thick, 22)
          }
        }
        if (recording) {
          total += left.length * 2
          check(total <= 18000, 'Shorten the stroke or reduce brush detail.')
          recording.push({ begin: along(list[0].t), end: along(list.at(-1).t), left, right })
        } else add(left.concat(right.reverse()))
      }
      if (!repeat) {
        for (let i = 0; i < strands; i++) strip(samples, i)
        continue
      }
      if (k === 'beads' || k === 'thread' || k === 'teeth') strip(samples, 0, v.aspect)
      for (let i = 0; i <= count; i++) {
        if (i === count && (curve.closed || k === 'broken')) break
        if (recording) mark = along(i / count)
        const { center, nx, ny, radius } = field(i / count)
        if (k === 'dots' || k === 'beads') disk(center, radius)
        else if (k === 'broken') {
          const m = limit(Math.ceil(n / count), 2, 64)
          strip(Array.from({ length: m + 1 }, (_, j) => field((i + (v.aspect * j) / m) / count)))
        } else {
          const a = k === 'teeth' ? 0 : angle
          const x = nx * Math.cos(a) - ny * Math.sin(a),
            y = nx * Math.sin(a) + ny * Math.cos(a)
          line(
            shift(center, x, y, k === 'teeth' ? 0 : -radius),
            shift(center, x, y, radius),
            v.aspect * radius * 2,
          )
        }
      }
    }
    if (recording) return
    check(
      polygons.length && polygons.some((v) => v.points.length >= 3),
      'Draw a longer stroke with a visible width.',
    )
    return PathStudio.polygons(polygons, p.tolerance ?? 0.08)
  }

  // Keep the pressure, spacing and jitter samples of the complete brush.
  // Cutting and restroking the spine at every frame would shift earlier marks.
  const recordings = new WeakMap()
  function reveal(o, fraction) {
    const c = o.construction,
      source = c.parts[0].d,
      spec = JSON.stringify(c.settings)
    let cached = recordings.get(c)
    if (!cached || cached.source !== source || cached.spec !== spec) {
      const recorded = []
      nibOutline(PathStudio.parse(source), c.settings, recorded)
      cached = { recorded, source, spec }
      recordings.set(c, cached)
    }
    const parts = []
    const xy = (p) => Math.round(p[0] * 1000) / 1000 + ' ' + Math.round(p[1] * 1000) / 1000
    const emit = (pts) => {
      if (pts.length < 3) return
      let area = 0
      for (let j = pts.length - 1, i = 0; i < pts.length; j = i++)
        area += pts[i][0] * pts[j][1] - pts[i][1] * pts[j][0]
      if (area === 0) return
      const ring = area < 0 ? pts.slice().reverse() : pts
      parts.push('M' + ring.map(xy).join('L') + 'Z')
    }
    for (const segment of cached.recorded) {
      if (fraction < segment.begin) continue
      if (segment.points) {
        emit(segment.points)
        continue
      }
      const { begin, end, left, right } = segment
      if (fraction <= begin || end <= begin) continue
      const at = Math.min(1, (fraction - begin) / (end - begin)) * (left.length - 1)
      const n = Math.floor(at),
        mix = at - n
      const cut = (side) => {
        const pts = side.slice(0, n + 1)
        if (mix && n < side.length - 1) {
          const a = side[n],
            b = side[n + 1]
          pts.push([a[0] + (b[0] - a[0]) * mix, a[1] + (b[1] - a[1]) * mix])
        }
        return pts
      }
      emit(cut(left).concat(cut(right).reverse()))
    }
    return parts.join('')
  }

  function samples(points) {
    check(
      Array.isArray(points) && points.length >= 2 && points.length <= 8192,
      'Draw a stroke with 2 to 8,192 samples.',
    )
    const result = []
    let time = -1
    for (const entry of points) {
      check(
        Array.isArray(entry) && entry.length >= 2 && entry.length <= 4,
        'Use X,Y with optional pressure and milliseconds.',
      )
      const [x, y, pressure, ms] = entry
      const pt = [
        num(x, -50000, 50000),
        num(y, -50000, 50000),
        pressure == null ? null : num(pressure, 0, 1),
        ms == null ? time + 12 : num(ms, 0, 1e12),
      ]
      check(pt[3] >= time, 'Give samples in time order.')
      time = pt[3]
      if (!result.length || dist(result.at(-1), pt) > 0.005) result.push(pt)
      else if (pressure != null) result.at(-1)[2] = pressure
    }
    check(result.length >= 2, 'Draw a longer line.')
    return result
  }
  function stabilize(points, how = 'none', radius = 6) {
    one(how, stabilizers)
    num(radius, 0, 250)
    if (how === 'none' || radius === 0 || points.length < 3) return points
    let result = [points[0]]
    if (how === 'rope') {
      for (const q of points.slice(1, -1)) {
        const prev = result.at(-1)
        const d = dist(q, prev)
        if (d > radius + 0.01)
          result.push([
            q[0] + (radius * (prev[0] - q[0])) / d,
            q[1] + (radius * (prev[1] - q[1])) / d,
            q[2],
            q[3],
          ])
      }
    } else {
      const k = Math.round(Math.min(radius, 48))
      for (let i = 1; i < points.length - 1; i++) {
        const span = Math.min(k, i, points.length - i - 1)
        const sum = [0, 0]
        let n = 0
        for (let j = i - span; j <= i + span; j++) {
          const w = span + 1 - Math.abs(j - i)
          sum[0] += points[j][0] * w
          sum[1] += points[j][1] * w
          n += w
        }
        result.push([sum[0] / n, sum[1] / n, ...points[i].slice(2)])
      }
    }
    if (dist(result.at(-1), points.at(-1)) > 0.005) result.push(points.at(-1))
    return result
  }
  function compressProfile(list, cap = 64) {
    if (list.length < 3) return list
    const split = (a, b) => {
      const [x, y] = list[a],
        [x1, y1] = list[b]
      let error = 0,
        index = 0
      for (let j = a + 1; j < b; j++) {
        const h = Math.abs(y + ((y1 - y) * (list[j][0] - x)) / (x1 - x) - list[j][1])
        if (h > error) {
          error = h
          index = j
        }
      }
      return { a, b, error, index }
    }
    const parts = [split(0, list.length - 1)]
    while (parts.length + 1 < cap) {
      parts.sort((a, b) => b.error - a.error)
      const best = parts[0]
      if (best.error < 0.022) break
      parts.shift()
      parts.push(split(best.a, best.index), split(best.index, best.b))
    }
    return [...parts.sort((a, b) => a.a - b.a).map((v) => list[v.a]), list.at(-1)]
  }
  function widths(points, settings, controls) {
    const mode = one(controls.controller || 'uniform', inputNames)
    if (mode === 'uniform') return settings.profile
    const pen = mode === 'auto' ? points.some((v) => v[2] != null) : mode === 'pressure'
    if (mode === 'pressure')
      check(
        points.some((v) => v[2] != null),
        'Provide pressure in each point, or choose Pen or speed.',
      )
    const minimum = num(controls.minimum ?? 0.14, 0, 1)
    const speed = num(controls.speed ?? 0.9, 0.05, 12)
    let len = 0,
      previous = 1
    const values = points.map((q, i) => {
      const prev = points[i - 1] || points[1]
      const d = dist(prev, q)
      if (i) len += d
      const force = pen ? (q[2] ?? previous) : 1 / (1 + (speed * d) / Math.max(1, Math.abs(q[3] - prev[3])))
      previous = i ? 0.48 * force + 0.52 * previous : force
      return [len, minimum + (1 - minimum) * previous]
    })
    check(len > 0, 'Draw a longer stroke.')
    const list = []
    for (const [d, w] of values) {
      const t = fmt(d / len)
      if (list.at(-1)?.[0] === t) list.pop()
      list.push([t, fmt(w * value(settings, t))])
    }
    // Preserve a selected taper even on a straight two-sample drag.
    for (const [x] of settings.profile) {
      const t = settings.reverse ? 1 - x : x
      if (!list.some((v) => Math.abs(v[0] - t) < 1e-5)) {
        const factor = interp(
          values.map(([d, w]) => [d / len, w]),
          t,
          false,
        )
        list.push([t, fmt(factor * value(settings, t))])
      }
    }
    return compressProfile(list.sort((a, b) => a[0] - b[0]))
  }
  function inputPath(points, settings = {}) {
    const s = PathStudio.scope()
    const p = new s.Path({ segments: points.map((v) => v.slice(0, 2)), insert: false })
    p.closed = !!settings.closed
    const tolerance = num(settings.simplify ?? 1.4, 0, 60)
    if (tolerance && p.segments.length > 2) p.simplify(tolerance)
    check(
      p.segments.length >= (p.closed ? 3 : 2) && p.length >= 0.2,
      'Draw a longer stroke or reduce simplification.',
    )
    return p
  }
  function spec(options = {}, existing) {
    const current = existing || {}
    const v = preset(options.preset || 'fineliner')
    const base = options.preset ? v : current
    const nib = read({ ...v.nib, ...base.nib, ...options.nib })
    const settings = PathStudio.recipe({
      action: 'profile',
      nib,
      width: options.width ?? base.width ?? v.width,
      profile: options.profile ?? base.profile ?? v.profile,
      reverse: options.reverse ?? base.reverse,
      smooth: options.smooth ?? base.smooth,
      tolerance: options.tolerance ?? base.tolerance ?? 0.08,
      samples: options.samples ?? base.samples,
    })
    return settings
  }
  function current(o) {
    check(shape(o), 'Choose an editable ink stroke.')
    const a = structuredClone(o.construction.settings)
    const [A, B, C, D] = o.matrix
    a.width = limit(a.width * Appearance.strokeFactor(o), 0.1, 1000)
    if (a.nib.kind === 'italic') {
      const rad = (a.nib.angle * Math.PI) / 180
      const x = (A * Math.cos(rad) + C * Math.sin(rad)) * o.w,
        y = (B * Math.cos(rad) + D * Math.sin(rad)) * o.h
      a.nib.angle = (((Math.atan2(y, x) * 180) / Math.PI + (o.rot || 0) + 540) % 360) - 180
    }
    if (A * D - B * C < 0) a.nib.offset *= -1
    return a
  }
  function spine(o) {
    check(shape(o), 'Select an ink stroke first.')
    return PathStudio.from(PathStudio.inputs(o)[0])
  }
  function rebuild(o, p, spec) {
    const source = PathStudio.inputs(o)[0]
    const path = PathStudio.data(p, source)
    delete path.hidden
    const item = PathStudio.create([path], { ...spec, action: 'profile' })[0]
    const result = { ...o }
    for (const k of ['x', 'y', 'w', 'h', 'd', 'matrix', 'rot', 'construction', 'evenOdd'])
      result[k] = item[k]
    return result
  }
  function style(o, a) {
    if (a.color != null) {
      check(/^#[a-fA-F0-9]{6}$/.test(a.color), 'Supply a six-digit ink color.')
      o.color = a.color
      if (shape(o)) {
        o.construction.parts[0].stroke = a.color
        o.construction.parts[0].color = a.color
      }
    }
    if (a.opacity != null) o.opacity = num(a.opacity, 0, 1)
    if (a.layerName != null) o.layerName = String(a.layerName).slice(0, 100)
    return o
  }
  function draw(a) {
    const pts = stabilize(samples(a.points), a.stabilizer, a.radius)
    const source = inputPath(pts, a)
    const settings = spec(a)
    const v = preset(a.preset || 'fineliner')
    const color = a.color ?? '#344764'
    const base = PathStudio.data(source, {
      id: a.id ?? crypto.randomUUID(),
      kind: 'line',
      color,
      stroke: color,
      weight: Math.min(settings.width, 100),
      noFill: true,
      opacity: a.opacity ?? v.opacity,
      layerName: a.layerName || v.label,
    })
    if (a.controller && a.controller !== 'uniform') {
      settings.profile = widths(pts, settings, a)
      settings.reverse = false
    }
    return style(PathStudio.create([base], settings)[0], a)
  }
  function widthEdit(p, a) {
    const list = p.profile
    if (a.index == null) {
      const t = num(a.at, 0.00001, 0.99999)
      check(list.length < 64, 'Keep at most 64 width handles.')
      const i = list.findIndex((v) => v[0] >= t)
      check(list[i - 1][0] < t && list[i][0] > t, 'Choose a position between existing handles.')
      list.splice(i, 0, [t, a.value == null ? interp(list, t, p.smooth) : num(a.value, 0, 8)])
    } else {
      const i = num(a.index, 0, list.length - 1)
      check(Number.isInteger(i))
      if (a.value === null) {
        check(i > 0 && i < list.length - 1, 'Keep the first and last width handles.')
        list.splice(i, 1)
      } else {
        if (a.at != null) {
          const x = num(a.at, 0, 1)
          check(
            i > 0 && i < list.length - 1 && list[i - 1][0] < x && list[i + 1][0] > x,
            'Move between adjacent handles.',
          )
          list[i][0] = x
        }
        if (a.value != null) list[i][1] = num(a.value, 0, 8)
      }
    }
    return p
  }
  function subprofile(p, start, end) {
    const list = [[0, value(p, start)]]
    const ticks = p.profile.map(([x]) => (p.reverse ? 1 - x : x)).sort((a, b) => a - b)
    for (const t of ticks) if (t > start && t < end) list.push([(t - start) / (end - start), value(p, t)])
    list.push([1, value(p, end)])
    return { ...p, profile: list, reverse: false }
  }
  function piece(path, start, end, minimum = 0.2) {
    let out = path.clone({ insert: false })
    const length = path.length
    if (end < 1) out.splitAt(length * end)
    if (start > 0) out = out.splitAt(length * start)
    check(out && out.length >= minimum, 'Keep a longer section of the stroke.')
    return out
  }
  function modify(o, a) {
    check(!o.locked, 'Unlock this layer first.')
    const action = a.action || 'apply'
    if (action === 'apply' && !shape(o)) {
      check(PathStudio.shape(o), 'Select an unlocked curve, shape or ordinary line.')
      const result = PathStudio.create([o], spec(a))[0]
      return style(result, a)
    }
    const proposed = spec(a, current(o))
    if (action === 'width') widthEdit(proposed, a)
    let path = spine(o)
    if (action === 'spine') {
      const pts = stabilize(samples(a.points), a.stabilizer, a.radius)
      path = inputPath(pts, a)
      if (a.controller && a.controller !== 'uniform') {
        proposed.profile = widths(pts, proposed, a)
        proposed.reverse = false
      }
    } else if (action === 'extend' || action === 'trim') {
      check(!path.closed && PathStudio.paths(path).length === 1, 'Select one open brush stroke.')
      if (action === 'trim') {
        const s = num(a.start ?? 0, 0, 1),
          e = num(a.end ?? 1, 0, 1)
        check(e > s, 'Trim from a lower to a higher fraction.')
        return style(rebuild(o, piece(path, s, e), subprofile(proposed, s, e)), a)
      }
      const pts = stabilize(samples(a.points), a.stabilizer, a.radius)
      const addAtStart = a.start === true
      if (addAtStart) path.reverse()
      const end = path.lastSegment.point
      if (dist([end.x, end.y], pts[0]) > 0.01) pts.unshift([end.x, end.y])
      const ext = inputPath(pts, { simplify: a.simplify })
      path.join(ext, 0.05)
      if (addAtStart) path.reverse()
    } else check(['apply', 'width'].includes(action), 'Choose draw, apply, width, spine, trim or extend.')
    return style(rebuild(o, path, proposed), a)
  }
  // Cut sections from a live centerline. A stroke remains editable on either
  // side of the eraser. Overlapping branches are treated independently.
  function erase(o, points, radius, tracks) {
    check(shape(o) && !o.locked, 'Choose an unlocked vector brush stroke.')
    const p = spine(o)
    check(PathStudio.paths(p).length === 1, 'Separate compound brush strokes before erasing.')
    const line = PathStudio.paths(p)[0]
    const b = line.bounds
    const segments = []
    let left = Infinity,
      top = Infinity,
      right = -Infinity,
      bottom = -Infinity
    // Each reflected sweep is independent. Do not join the end of one sweep
    // to the start of the next or the eraser would cut across the center.
    for (const track of tracks || [points]) {
      for (let j = 0; j < track.length; j++) {
        const [x, y] = track[j],
          [u, v] = track[j + 1] || track[j]
        const x1 = Math.min(x, u) - radius,
          x2 = Math.max(x, u) + radius,
          y1 = Math.min(y, v) - radius,
          y2 = Math.max(y, v) + radius
        if (b.right < x1 || b.left > x2 || b.bottom < y1 || b.top > y2) continue
        left = Math.min(left, x1)
        top = Math.min(top, y1)
        right = Math.max(right, x2)
        bottom = Math.max(bottom, y2)
        const dx = u - x,
          dy = v - y
        segments.push({ x, y, dx, dy, m: dx * dx + dy * dy || 1 })
      }
    }
    if (!segments.length) return [o]
    const box = [left, top, right, bottom]
    const hit = (t) => {
      const { x, y } = line.getPointAt(t * line.length)
      if (x < box[0] || y < box[1] || x > box[2] || y > box[3]) return false
      for (const s of segments) {
        const dx = x - s.x,
          dy = y - s.y
        const u = limit((dx * s.dx + dy * s.dy) / s.m, 0, 1)
        if ((dx - u * s.dx) ** 2 + (dy - u * s.dy) ** 2 <= radius ** 2) return true
      }
      return false
    }
    const n = limit(Math.ceil(line.length / Math.min(3, radius * 0.25)), 24, 8000)
    check(n * segments.length < 16000000, 'Use a shorter eraser movement or larger radius.')
    const kept = []
    let inside = hit(0),
      start = 0,
      changed = inside
    for (let i = 1; i <= n; i++) {
      const state = hit(i / n)
      if (state === inside) continue
      changed = true
      let lo = (i - 1) / n,
        hi = i / n
      for (let j = 0; j < 12; j++) {
        const mid = (lo + hi) / 2
        if (hit(mid) === inside) lo = mid
        else hi = mid
      }
      const t = (lo + hi) / 2
      if (!inside) kept.push([start, t])
      else start = t
      inside = state
    }
    if (!changed) return [o]
    if (!inside) kept.push([start, 1])
    check(kept.length <= 64, 'Use shorter eraser strokes.')
    if (line.closed) {
      line.splitAt(0)
      // The seam is not an eraser cut. Rejoin adjacent surviving arcs.
      if (kept.length > 1 && kept[0][0] === 0 && kept.at(-1)[1] === 1) {
        const [last] = kept.pop()
        kept[0] = [last, 1 + kept[0][1]]
      }
    }
    const p0 = current(o)
    return kept
      .filter(([start, end]) => (end - start) * line.length > 0.45)
      .map(([start, end], i) => {
        let path, settings
        if (end > 1) {
          const u = (1 - start) / (end - start)
          const tail = subprofile(p0, start, 1),
            head = subprofile(p0, 0, end - 1)
          const profile = [
            ...tail.profile.map(([x, y]) => [x * u, y]),
            ...head.profile.slice(1).map(([x, y]) => [u + x * (1 - u), y]),
          ]
          profile[profile.length - 1][0] = 1
          settings = { ...tail, profile: profile.length <= 64 ? profile : compressProfile(profile) }
          path = piece(line, start, 1, 0)
          path.join(piece(line, 0, end - 1, 0), 0.01)
        } else {
          settings = subprofile(p0, start, end)
          path = piece(line, start, end)
        }
        const result = rebuild(o, path, settings)
        if (i) {
          delete result.symbol
          result.id = crypto.randomUUID()
        }
        return result
      })
  }
  function eraser(doc, items, a) {
    const radius = num(a.radius ?? 12, 0.1, 1000)
    check(Array.isArray(a.points) && a.points.length && a.points.length <= 2048, 'Supply eraser points.')
    const points = a.points.map((pt) => [num(pt?.[0], -50000, 50000), num(pt?.[1], -50000, 50000)])
    check(items.length > 0 && items.length <= 256, 'Select up to 256 ink strokes.')
    const set = new Set(items)
    const result = []
    const config = a.symmetry == null ? null : Symmetry.settings(a.symmetry, doc)
    const tracks = config
      ? Symmetry.guide(config).map((t) => points.map(([x, y]) => t.point(x, y)))
      : [points]
    const linked = new Map(),
      ignored = new Set(),
      removed = new Set(),
      extra = []
    for (const o of doc.things) {
      const p = o.sequence?.plan
      if (p?.mode !== 'symmetry') continue
      const id = p.stops[0]
      if (!linked.has(id)) linked.set(id, [])
      linked.get(id).push(o)
    }
    const match = new Set()
    for (const o of items) {
      const group = linked.get(o.id)
      if (!config || !group || group.length !== Symmetry.total(config) - 1) continue
      if (
        group.every(
          (v) => !v.hidden && !v.locked && Symmetry.keys.every((k) => v.sequence.plan[k] === config[k]),
        )
      ) {
        match.add(o.id)
        group.forEach((v) => ignored.add(v))
      }
    }
    doc.things = doc.things.flatMap((o) => {
      if (!set.has(o) || ignored.has(o)) return [o]
      const cuts = erase(o, points, radius, tracks)
      if (cuts[0] !== o) {
        for (const v of cuts) delete v.sequence
        if (match.has(o.id)) {
          if (!cuts.length) linked.get(o.id).forEach((v) => removed.add(v))
          else extra.push(...cuts.slice(1))
        } else for (const v of linked.get(o.id) || []) delete v.sequence
      }
      result.push(...cuts)
      return cuts
    })
    if (removed.size) doc.things = doc.things.filter((v) => !removed.has(v))
    if (extra.length) Symmetry.create(doc, extra, config)
    return result
  }
  function edit(doc, items, a) {
    if (a.action === 'erase') return eraser(doc, items, a)
    const copy = !!a.keep
    const changed = items.map((o) => modify(o, a))
    check(items.length, 'Select a curve or ink stroke.')
    if (copy) {
      for (const v of changed) {
        v.id = crypto.randomUUID()
        delete v.symbol
        LayerTree.put(v, [])
        doc.things.push(v)
      }
    } else for (const [i, o] of items.entries()) doc.things[doc.things.indexOf(o)] = changed[i]
    return changed
  }
  function inspect(o) {
    const p = spine(o)
    const settings = current(o)
    const paths = PathStudio.paths(p)
    const handles = settings.profile.map(([f, width], index) => {
      const t = settings.reverse ? 1 - f : f
      const [x, y, nx, ny] = at(paths[0], t)
      return { index, at: f, width, point: [fmt(x), fmt(y)], normal: [fmt(nx), fmt(ny)] }
    })
    return {
      settings,
      paths: paths.length,
      closed: !!paths[0].closed,
      handles,
      source: PathStudio.inspect(PathStudio.inputs(o)[0]),
    }
  }
  function guide() {
    return {
      presets: Object.fromEntries(Object.keys(presets).map((k) => [k, preset(k)])),
      tips,
      symmetry: Symmetry.examples(),
      inputNames,
      stabilizers,
      actions: {
        draw: 'Start from [x,y] or [x,y,pressure,milliseconds] samples in page pixels. Pressure and minimum are fractions. Use simplify:0 for exact vertices.',
        apply:
          'Apply options to selected paths, shapes, lines or previous ink. Use keep to return separate copies.',
        width:
          'Insert a handle with at (0–1) and value (0–8 times width). Change by zero-based index. value:null removes an interior handle.',
        spine: 'Replace the source path, keeping the style.',
        extend: 'Append new points, or use start:true to prepend.',
        erase: 'Cut the centerline at points along an eraser track with a radius in page pixels.',
        trim: 'Keep only the centerline from start to end as fractions from 0 to 1.',
      },
      nib: 'kind, aspect (0.02–1), angle in degrees, count (2–16), spacing in widths, jitter (0–1), seed and offset (−1 to 1).',
      notes:
        'The centerline and width handles remain editable. Use inspect_ink for both. The curve operation release restores the spine and bake keeps only the outline.',
      example: {
        action: 'draw',
        preset: 'calligraphy',
        color: '#24597D',
        width: 18,
        controller: 'pressure',
        points: [
          [50, 160, 0.12, 0],
          [90, 50, 0.95, 43],
          [150, 144, 0.72, 80],
          [205, 85, 0.2, 135],
        ],
      },
    }
  }
  return {
    options,
    tips,
    presets,
    inputNames,
    stabilizers,
    shape,
    read,
    preset,
    spec,
    nibOutline,
    reveal,
    draw,
    edit,
    inspect,
    guide,
    modify,
    spine,
    current,
    value,
    at,
    stabilize,
    samples,
    widths,
    inputPath,
    rebuild,
    widthEdit,
    subprofile,
    piece,
    compressProfile,
  }
})()
