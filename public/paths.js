// Path commands use page coordinates. Each output is a plain SVG path, so
// opening, publishing or printing the project never requires the geometry engine.
const PathStudio = (() => {
  let owner
  function scope() {
    if (!owner) {
      owner = new paper.PaperScope()
      owner.setup(new owner.Size(1, 1))
      owner.settings.insertItems = false
    }
    owner.activate()
    return owner
  }
  const ops = ['unite', 'subtract', 'intersect', 'exclude']
  const live = ['compound', 'contour', 'expand', 'profile', 'corners', 'warp']
  const basic = [
    'convert',
    'close',
    'open',
    'reverse',
    'smooth',
    'flatten',
    'simplify',
    'join',
    'break',
    'combine',
    'separate',
    'divide',
    'build',
    'knife',
    'release',
    'bake',
    'revise',
    'pressure',
    'node',
    'split',
    'removeNodes',
    'alignNodes',
    'distributeNodes',
    'transformNodes',
    'blend',
  ]
  const actions = [...ops, ...live, ...basic]
  const joins = ['round', 'miter', 'bevel'],
    caps = ['round', 'butt', 'square']
  const W = VectorWarp
  const modes = Object.keys(W.names)
  const settings =
    'action operations components operator index type enabled scale dx dy angle x y to reverse tolerance radius corner cornerOverrides width profile widthEdits join cap side miter amount mesh warp together gridSize handles nodes point handleIn handleOut edge align axis smooth closed t curve step path cuts regions separate discard base sourceSteps steps ease rotate samples flip winding keep live match count phase nib'
  const check = (condition, message = 'Check the curve settings.') => {
    if (!condition) throw Error(message)
  }
  const one = (v, a) => {
    check(a.includes(v), 'Choose one of ' + a.join(', ') + '.')
    return v
  }
  const num = (v, min = -50000, max = 50000) => {
    check(Number.isFinite(v) && v >= min && v <= max, 'Choose a value between ' + min + ' and ' + max + '.')
    return v
  }
  const int = (v, lo, hi) => {
    check(Number.isInteger(v), 'Choose a whole number.')
    return num(v, lo, hi)
  }
  const coord = (p, max = 50000) => {
    check(Array.isArray(p) && p.length === 2, 'Use a coordinate pair.')
    return p.map((n) => num(n, -max, max))
  }
  const pair = (p) => [p.x, p.y]
  const clamp = (a, b, v) => Math.max(a, Math.min(b, v))
  const id = () => crypto.randomUUID()
  const items = (o) => o.children || [o]
  const paths = (o) => Array.from(items(o))
  const segments = (o) => paths(o).flatMap((p) => p.segments)
  const shape = (o) => Appearance.shape(o) || (Routes.line(o) && !o.brush)
  // Signed path areas cancel on disconnected shapes with opposite winding.
  // Keep the exact Bézier integral unless there are crossings. In that case
  // reconstruct filled rings according to the object's SVG fill rule.
  function area(p) {
    if (p.children && !p.children.length) return 0
    const l = paths(p)
    const crossing =
      l.length > 120 ||
      l.some(
        (t, i) =>
          t.segments.length > 4000 ||
          t.getCrossings().length ||
          l.some((u, j) => j < i && t.bounds.intersects(u.bounds) && t.intersects(u)),
      )
    if (!crossing)
      return Math.abs(
        p.children ? p.clone({ insert: false }).reorient(p.fillRule !== 'evenodd', true).area : p.area,
      )
    const C = CurveClip,
      k = 10000
    const a = asLines(p, 0.002).map((t) =>
      t.points.map(([x, y]) => ({ X: Math.round(x * k), Y: Math.round(y * k) })),
    )
    const rings = C.Clipper.SimplifyPolygons(
      a,
      p.fillRule === 'evenodd' ? C.PolyFillType.pftEvenOdd : C.PolyFillType.pftNonZero,
    )
    return Math.abs(rings.reduce((n, t) => n + C.Clipper.Area(t), 0)) / (k * k)
  }
  function boundsCheck(p) {
    const l = segments(p)
    check(l.length >= 2, 'The result is empty. Try a different distance or overlapping shapes.')
    check(l.length <= 16000, 'Simplify the path to fewer than 16,000 nodes.')
    for (const s of l)
      for (const key of ['point', 'handleIn', 'handleOut']) {
        const t = s[key]
        check(
          Number.isFinite(t.x + t.y) && Math.max(Math.abs(t.x), Math.abs(t.y)) < 1e6,
          'Path coordinates are too far from the artboard.',
        )
      }
    return p
  }
  function parse(d) {
    const s = scope()
    check(
      typeof d === 'string' && d.length <= 420000 && /^[Mm][MmZzLlHhVvCcSsQqTtAa0-9eE+.,\s-]+$/.test(d),
      'Choose a valid SVG path of up to 420,000 characters.',
    )
    try {
      return s.PathItem.create(d)
    } catch {
      throw Error('This path could not be opened. Check the command coordinates.')
    }
  }
  function from(o) {
    check(shape(o), 'Choose rectangles, ellipses, curves or ordinary lines.')
    const s = scope()
    let p
    if (o.kind === 'path') {
      p = parse(o.d)
      const [a, b, c, d, e, f] = o.matrix
      p.transform(new s.Matrix(a * o.w, b * o.h, c * o.w, d * o.h, e * o.w + o.x, f * o.h + o.y))
    } else if (Routes.line(o)) {
      if (o.route) p = parse(Routes.trace(o).d)
      else {
        const x = o.rx ? o.w : 0,
          y = o.ry ? o.h : 0
        const dx = o.w - x * 2,
          dy = o.h - y * 2
        p = new s.Path()
        p.moveTo([x, y])
        p.quadraticCurveTo([o.w / 2 - (o.bend || 0) * dy, o.h / 2 + (o.bend || 0) * dx], [o.w - x, o.h - y])
      }
      p.translate([o.x, o.y])
    } else {
      const r = new s.Rectangle(o.x, o.y, o.w, o.h)
      p =
        o.kind === 'rect'
          ? new s.Path.Rectangle(r, new s.Size(o.radius ?? 6, o.radius ?? 6))
          : new s.Path.Ellipse(r)
    }
    if (o.plane) p.transform(new s.Matrix(...PlaneStudio.affine(o, true)))
    if (o.rot) p.rotate(o.rot, new s.Point(o.x + o.w / 2, o.y + o.h / 2))
    if (o.evenOdd) p.fillRule = 'evenodd'
    return boundsCheck(p)
  }
  function compound(ps, winding = 'evenodd') {
    const s = scope(),
      l = ps.flatMap(paths).filter((p) => p.segments.length > 1)
    check(l.length, 'The result has no remaining paths.')
    const p =
      l.length === 1
        ? l[0].clone({ insert: false })
        : new s.CompoundPath({ children: l.map((k) => k.clone({ insert: false })), insert: false })
    p.fillRule = winding
    return p
  }
  function data(shape, base, extra = {}) {
    boundsCheck(shape)
    const b = shape.bounds,
      x = b.x,
      y = b.y,
      w = Math.max(0.01, b.width),
      h = Math.max(0.01, b.height)
    const d = shape.getPathData(null, 6)
    check(d && d.length < 1e6 && Number.isFinite(w + h + x + y), 'Choose a smaller path.')
    const o = {
      ...base,
      kind: 'path',
      x,
      y,
      w,
      h,
      d,
      matrix: [1 / w, 0, 0, 1 / h, -x / w, -y / h],
      rot: 0,
      evenOdd: shape.fillRule === 'evenodd',
    }
    delete o.construction
    delete o.plane
    delete o.parametric
    if (base.kind !== 'path') delete o.symbol
    if (Routes.line(base)) {
      o.noFill = true
      o.stroke = base.color
      if (base.dashed) o.dashes = [(base.weight || 3) * 3, (base.weight || 3) * 2]
      for (const k of ['route', 'bend', 'from', 'to', 'rx', 'ry', 'dashed', 'tip']) delete o[k]
    }
    if (base.kind === 'path') {
      const scale = Appearance.strokeFactor(base)
      if (base.weight != null) o.weight = clamp(0.1, 100, base.weight * scale)
      if (base.dashes) o.dashes = base.dashes.map((v) => clamp(0, 50000, v * scale))
    }
    if (extra.filled) {
      o.color = base.stroke || base.color || '#5e5cab'
      for (const k of ['noFill', 'stroke', 'dashes', 'gradient', 'inks', 'weight']) delete o[k]
      if (o.appearance) {
        o.appearance = { ...o.appearance }
        delete o.appearance.paints
      }
    }
    if (extra.title) o.layerName = extra.title
    return o
  }
  const closed = (p) => paths(p).every((k) => k.closed)
  const needClosed = (ps) => check(ps.every(closed), 'Close the paths before using this operation.')
  function selectNodes(p, indices, all = false) {
    const l = segments(p)
    if (indices == null && all) return l
    check(
      Array.isArray(indices) && indices.length > 0 && indices.length <= 16000,
      'Select one or more node numbers.',
    )
    return [...new Set(indices)].map((i) => l[int(i, 0, l.length - 1)])
  }
  const nodeType = (s) =>
    s.handleIn.isZero() && s.handleOut.isZero() ? 'corner' : s.isSmooth() ? 'smooth' : 'independent'
  function inspect(o, a = {}) {
    const p = from(o),
      offset = int(a.offset ?? 0, 0, 20000),
      limit = int(a.limit ?? 100, 1, 1000)
    const summary = paths(p).map((t) => ({
      closed: t.closed,
      length: t.length,
      area: t.closed ? area(t) : null,
      nodes: t.segments.length,
    }))
    const l = segments(p)
    let detail
    if (a.corners) {
      const live = o.construction?.settings.action === 'corners'
      const original = live ? from(inputs(o)[0]) : o.kind === 'rect' ? from({ ...o, radius: 0 }) : p
      const info = corners.describe(original, live ? o.construction.settings : undefined)
      detail = {
        cornerCount: info.length,
        corners: info.slice(offset, offset + limit),
        ...(offset + limit < info.length ? { nextCornerOffset: offset + limit } : {}),
      }
    }
    let pressure
    if (a.pressure && o.construction?.settings.action === 'profile') {
      const current = StrokeProfile.current(o)
      const source = paths(from(inputs(o)[0]))
      pressure = {
        settings: current,
        paths: source.length,
        handles: StrokeProfile.handles(source[0], current),
      }
    }
    return {
      id: o.id,
      ...(pressure ? { pressure } : {}),
      ...detail,
      coordinates: 'Page pixels. In/out handles are vectors relative to the anchor.',
      total: l.length,
      paths: summary,
      area: closed(p) ? area(p) : null,
      length: summary.reduce((s, v) => s + v.length, 0),
      nodes: l.slice(offset, offset + limit).map((s, i) => ({
        index: offset + i,
        path: s.path.parent === p ? s.path.index : 0,
        point: pair(s.point),
        handleIn: pair(s.handleIn),
        handleOut: pair(s.handleOut),
        type: nodeType(s),
      })),
      ...(offset + limit < l.length ? { nextOffset: offset + limit } : {}),
      ...(o.construction
        ? {
            construction: {
              ...o.construction,
              ...(o.construction.space ? { frameOnPage: W.recover(o).values } : {}),
              parts: o.construction.parts.map(({ name, operator, hidden }) => ({ name, operator, hidden })),
            },
          }
        : {}),
    }
  }
  const asLines = (p, flat) => {
    const copy = p.clone({ insert: false })
    copy.flatten(flat)
    const all = segments(copy)
    check(all.length <= 20000, 'Increase the curve tolerance for this outline.')
    return paths(copy)
      .filter((t) => t.segments.length >= 2)
      .map((t) => ({ closed: t.closed, points: t.segments.map((v) => pair(v.point)) }))
  }
  function polygons(
    contours,
    tolerance,
    delta = 0,
    { cap, join, miter, fill = true, stroke = false, evenOdd = false } = {},
  ) {
    const C = CurveClip,
      s = scope(),
      k = 1000
    const toPath = (l) => l.map(([x, y]) => ({ X: Math.round(x * k), Y: Math.round(y * k) }))
    const pathList = contours.map((t) => toPath(t.points))
    const closed =
      fill || stroke
        ? C.Clipper.SimplifyPolygons(
            pathList,
            evenOdd ? C.PolyFillType.pftEvenOdd : C.PolyFillType.pftNonZero,
          )
        : pathList
    let result = closed
    if (delta !== 0) {
      const offset = new C.ClipperOffset(num(miter ?? 4, 1, 100), tolerance * k)
      const j =
        C.JoinType['jt' + { round: 'Round', miter: 'Miter', bevel: 'Square' }[one(join ?? 'round', joins)]]
      const e =
        C.EndType['etOpen' + { round: 'Round', butt: 'Butt', square: 'Square' }[one(cap ?? 'round', caps)]]
      if (fill) offset.AddPaths(closed, j, C.EndType.etClosedPolygon)
      else pathList.forEach((v, i) => offset.AddPath(v, j, contours[i].closed ? C.EndType.etClosedLine : e))
      result = new C.Paths()
      offset.Execute(result, delta * k)
    }
    const l = C.Clipper.CleanPolygons(result, Math.max(1, (tolerance * k) / 6)).filter((t) => t.length >= 3)
    check(
      l.reduce((n, t) => n + t.length, 0) <= 16000,
      'This contour has too many nodes. Increase the tolerance.',
    )
    return compound(
      l.map((v) => new s.Path({ segments: v.map((p) => [p.X / k, p.Y / k]), closed: true, insert: false })),
    )
  }
  function offset(p, a, width, expand = false) {
    const tolerance = num(a.tolerance ?? 0.18, 0.01, 8)
    const list = asLines(p, tolerance)
    if (!expand) needClosed([p])
    const side = one(a.side || 'center', ['center', 'inside', 'outside'])
    if (!expand || side === 'center')
      return polygons(list, tolerance, expand ? width / 2 : width, {
        ...a,
        fill: !expand,
        evenOdd: p.fillRule === 'evenodd',
      })
    needClosed([p])
    const q = polygons(list, tolerance, width * (side === 'outside' ? 1 : -1), {
      ...a,
      evenOdd: p.fillRule === 'evenodd',
    })
    return side === 'outside' ? q.subtract(p, { insert: false }) : p.subtract(q, { insert: false })
  }
  const profiles = {
    taper: [
      [0, 1],
      [1, 0.04],
    ],
    brush: [
      [0, 0.08],
      [0.2, 0.9],
      [0.5, 1.35],
      [0.85, 0.61],
      [1, 0],
    ],
    pressure: [
      [0, 0.04],
      [0.15, 0.88],
      [0.4, 1],
      [0.64, 0.52],
      [0.8, 1.15],
      [1, 0.15],
    ],
    ends: [
      [0, 1],
      [0.5, 0.15],
      [1, 1],
    ],
    pulse: [
      [0, 0.35],
      [0.25, 1.5],
      [0.5, 0.35],
      [0.75, 1.5],
      [1, 0.35],
    ],
    // Centerline widths use symmetric edges unless a third position marks
    // an intentional bias toward one side of the path.
    arrow: [
      [0, 0.32],
      [0.696, 0.32],
      [0.7, 1.35],
      [1, 0],
    ],
    twoWay: [
      [0, 0],
      [0.19, 1.26],
      [0.194, 0.31],
      [0.806, 0.31],
      [0.81, 1.26],
      [1, 0],
    ],
    halfArrow: [
      [0, 0.3],
      [0.696, 0.3],
      [0.7, 0.96, 0.6875],
      [1, 0],
    ],
    flare: [
      [0, 0.07],
      [0.28, 0.15],
      [0.58, 0.36],
      [0.81, 0.68],
      [1, 1.22],
    ],
    spindle: [
      [0, 0],
      [0.18, 0.53],
      [0.5, 1.24],
      [0.82, 0.53],
      [1, 0],
    ],
    comet: [
      [0, 0],
      [0.23, 0.07],
      [0.57, 0.21],
      [0.83, 0.48],
      [0.89, 0.94],
      [0.94, 1.03],
      [0.98, 0.75],
      [1, 0],
    ],
    stalk: [
      [0, 1.25],
      [0.045, 1.13],
      [0.13, 0.53],
      [0.4, 0.35],
      [0.7, 0.29],
      [0.86, 0.34],
      [1, 0.54],
    ],
    branch: [
      [0, 1.43],
      [0.075, 1],
      [0.21, 0.7],
      [0.46, 0.63],
      [0.51, 0.44],
      [0.8, 0.28],
      [1, 0.08],
    ],
    bead: [
      [0, 0.25],
      [0.36, 0.25],
      [0.41, 0.84],
      [0.455, 1.08],
      [0.5, 1.16],
      [0.545, 1.08],
      [0.59, 0.84],
      [0.64, 0.25],
      [1, 0.25],
    ],
    thread: [
      [0, 0.33],
      [0.12, 0.33],
      [0.16, 1.08],
      [0.2, 0.33],
      [0.46, 0.33],
      [0.5, 1.08],
      [0.54, 0.33],
      [0.8, 0.33],
      [0.84, 1.08],
      [0.88, 0.33],
      [1, 0.33],
    ],
    ribbon: [
      [0, 0.15],
      [0.18, 1, 0.5],
      [0.4, 0.3],
      [0.64, 1, -0.5],
      [0.88, 0.3],
      [1, 0.86, 0.37],
    ],
    scallop: [
      [0, 0.2],
      [0.125, 1, 0.8],
      [0.25, 0.2],
      [0.375, 1, 0.8],
      [0.5, 0.2],
      [0.625, 1, 0.8],
      [0.75, 0.2],
      [0.875, 1, 0.8],
      [1, 0.2],
    ],
    crescent: [
      [0, 0],
      [0.22, 0.72, 0.68],
      [0.5, 1.18, 0.8],
      [0.78, 0.72, 0.68],
      [1, 0],
    ],
    lance: [
      [0, 0.03],
      [0.28, 0.52],
      [0.71, 1.1],
      [1, 0],
    ],
    uniform: [
      [0, 1],
      [1, 1],
    ],
  }
  function profile(a) {
    const l =
      typeof a.profile === 'string'
        ? profiles[one(a.profile, Object.keys(profiles))]
        : a.profile || profiles.brush
    check(Array.isArray(l) && l.length >= 2 && l.length <= 64, 'Set two to 64 pressure handles.')
    return l.map((v, i) => {
      check(
        Array.isArray(v) && (v.length === 2 || v.length === 3),
        'Choose a position and width with optional edge balance.',
      )
      const [x, y] = v
      check(i ? x > l[i - 1][0] : x === 0, 'Set pressure handles in increasing order from 0 to 1.')
      if (i === l.length - 1) check(x === 1, 'End the profile at 1.')
      return [num(x, 0, 1), num(y, 0, 8), ...(v.length === 3 ? [num(v[2], -1, 1)] : [])]
    })
  }
  function variable(path, a) {
    const width = num(a.width ?? 12, 0.1, 1000)
    const outlines = []
    let count = 0
    for (const p of paths(path)) {
      const n = int(a.samples ?? Math.min(1400, Math.max(64, Math.ceil(p.length / 1.6))), 8, 2400)
      const positions = StrokeProfile.positions(n, a)
      count += positions.length - 1
      check(count <= 7500, 'Use fewer samples or fewer subpaths.')
      const a1 = [],
        b1 = []
      for (const f of positions) {
        const d = p.length * f,
          t = p.getPointAt(d),
          normal = p.getNormalAt(d)
        if (!t || !normal) continue
        const q = StrokeProfile.sample(a, f)
        const r = (q.width * width) / 2
        a1.push(pair(t.add(normal.multiply((1 + q.balance) * r))))
        b1.push(pair(t.subtract(normal.multiply((1 - q.balance) * r))))
      }
      outlines.push({ closed: true, points: a1.concat(b1.reverse()) })
    }
    return polygons(outlines, num(a.tolerance ?? 0.15, 0.01, 8))
  }
  const corners = createCornerGeometry({ scope, paths, compound, num, int, check, one, pair, selectNodes })

  const defaultMesh = (n = 3, m = n) =>
    Array.from({ length: n }, (_, j) => Array.from({ length: m }, (_, i) => [i / (m - 1), j / (n - 1)]))
  function readMesh(m) {
    check(
      Array.isArray(m) && m.length >= 2 && m.length <= 9 && m[0]?.length >= 2 && m[0].length <= 9,
      'Use a mesh of 2–9 rows and columns.',
    )
    return m.map((row) => {
      check(Array.isArray(row) && row.length === m[0].length, 'Give each row the same length.')
      return row.map((p) => coord(p, 10))
    })
  }
  const lerp = (a, b, t) => a + (b - a) * t
  const pointLerp = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]
  function mapped(a) {
    const type = one(a.warp ?? 'bend', modes),
      u = num(a.amount ?? 0.21, -4, 4)
    const custom = W.shape(type, u)
    if (custom) return custom
    const n = W.grid(type)
    const m = n ? readMesh(a.mesh || defaultMesh(n)) : null
    if (n && !W.canResize(type))
      check(
        m.length === n && m[0].length === n,
        'Use a ' + n + ' × ' + n + ' grid for ' + W.names[type] + '.',
      )
    if (type === 'envelope') return W.envelope(m)
    if (W.canResize(type) || type === 'quad') return W.mesh(m, type === 'smoothMesh')
    if (type === 'perspective') {
      check(m.length === 2 && m[0].length === 2, 'Use a 2 × 2 corner grid for perspective.')
      const [[[x0, y0], [x1, y1]], [[x3, y3], [x2, y2]]] = m
      const A = x1 - x2,
        B = x3 - x2,
        C = y1 - y2,
        D = y3 - y2,
        E = x0 - x1 + x2 - x3,
        F = y0 - y1 + y2 - y3
      const den = A * D - B * C
      check(Math.abs(den) > 1e-8, 'Separate the perspective corners.')
      const g = (E * D - B * F) / den,
        h = (A * F - E * C) / den
      check(Math.min(1 + g, 1 + h, 1 + g + h) > 0.0001, 'Keep the perspective corners in order.')
      return (x, y) => [
        (x0 + x * ((1 + g) * x1 - x0) + y * ((1 + h) * x3 - x0)) / (1 + g * x + h * y),
        (y0 + x * ((1 + g) * y1 - y0) + y * ((1 + h) * y3 - y0)) / (1 + g * x + h * y),
      ]
    }
    return (x, y) => {
      if (type === 'wave') return [x, y + u * Math.sin(Math.PI * 2 * x)]
      if (type === 'bend') return [x, y - u * 4 * x * (1 - x)]
      if (type === 'flag') return [x, y + u * x * Math.sin(2 * Math.PI * x)]
      if (type === 'bulge') {
        const a = 4 * x * (1 - x),
          b = 4 * y * (1 - y)
        return [x + u * b * (x - 0.5), y + u * a * (y - 0.5)]
      }
      if (type === 'arc') {
        if (!u) return [x, y]
        const angle = (x - 0.5) * Math.PI * u,
          r = 1 / (Math.PI * u)
        return [0.5 + Math.sin(angle) * (r + 0.5 - y), 0.5 + r - (r + 0.5 - y) * Math.cos(angle)]
      }
      const t = u * Math.PI * Math.max(0, 1 - Math.hypot(x - 0.5, y - 0.5) * Math.SQRT2)
      return [
        0.5 + (x - 0.5) * Math.cos(t) - (y - 0.5) * Math.sin(t),
        0.5 + (x - 0.5) * Math.sin(t) + (y - 0.5) * Math.cos(t),
      ]
    }
  }
  function resample(a, rows, cols = rows) {
    return readMesh(W.resample(mapped(a), int(rows, 2, 9), int(cols, 2, 9)))
  }
  function warp(p, a, space = W.frame([p])) {
    const s = scope()
    const map = mapped(a)
    const n = int(a.samples ?? 90, 4, 512)
    const convert = ([u, v]) => {
      let [xx, yy] = space.unit([u, v])
      if (a.flip) [xx, yy] = map(yy, xx).reverse()
      else [xx, yy] = map(xx, yy)
      return space.page([xx, yy])
    }
    let count = 0
    const out = asLines(p, num(a.tolerance ?? 0.15, 0.01, 8)).map(({ points, closed }) => {
      const list = []
      if (closed) points.push(points[0])
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1],
          b = points[i]
        const start = space.unit(a),
          end = space.unit(b)
        const parts = Math.max(
          1,
          Math.ceil(n * Math.max(Math.abs(start[0] - end[0]), Math.abs(start[1] - end[1]))),
        )
        count += parts
        check(count <= 16000, 'Lower the sample count for this warp.')
        for (let j = 0; j < parts; j++) list.push(convert(pointLerp(a, b, j / parts)))
      }
      if (!closed) list.push(convert(points.at(-1)))
      const path = new s.Path({ segments: list, closed, insert: false })
      path.reduce({ simplify: true })
      return path
    })
    return compound(out, p.fillRule)
  }
  function bool(ps, actions) {
    check(ps.length >= 2 && ps.length <= 80, 'Use 2–80 closed shapes.')
    needClosed(ps)
    let result = ps[0].clone({ insert: false })
    for (let i = 1; i < ps.length; i++) {
      const cmd = one(Array.isArray(actions) ? actions[i - 1] : actions, ops)
      result = result[cmd](ps[i], { insert: false })
      check(segments(result).length <= 16000, 'This path has too many segments.')
    }
    return boundsCheck(result)
  }
  // Separate disconnected islands but retain nested holes within their islands.
  function islands(p) {
    const l = paths(p)
      .filter((v) => v.closed && area(v) > 0.000001)
      .sort((a, b) => area(b) - area(a))
    const roots = [],
      info = []
    for (const t of l) {
      const inside = t.getInteriorPoint()
      const parent = info.findLast((v) => v.path.contains(inside))
      const depth = (parent?.depth ?? -1) + 1
      const root = depth % 2 ? parent.root : []
      if (depth % 2 === 0) roots.push(root)
      root.push(t)
      info.push({ path: t, root, depth })
    }
    return roots.map((l) => compound(l))
  }
  const rect = (p) => ({ x: p.bounds.x, y: p.bounds.y, w: p.bounds.width, h: p.bounds.height })
  function regions(ps) {
    check(ps.length >= 2 && ps.length <= 12, 'Use 2–12 overlapping shapes.')
    needClosed(ps)
    check(ps.reduce((n, p) => n + segments(p).length, 0) <= 2600, 'Simplify these shapes first.')
    let cells = []
    for (const [index, shape] of ps.entries()) {
      const next = []
      let pending = shape.clone({ insert: false })
      const add = (p, members) => {
        for (const v of islands(p)) {
          next.push({ path: v, members })
          check(next.length <= 240, 'Select fewer intersecting shapes.')
        }
      }
      for (const row of cells) {
        if (!row.path.bounds.intersects(shape.bounds)) {
          next.push(row)
          continue
        }
        const both = row.path.intersect(shape, { insert: false })
        if (area(both) < 1e-7) {
          next.push(row)
          continue
        }
        add(row.path.subtract(shape, { insert: false }), row.members)
        add(both, [...row.members, index])
        if (segments(pending).length) pending = pending.subtract(row.path, { insert: false })
      }
      add(pending, [index])
      cells = next
    }
    return cells.map((v, index) => ({ ...v, index, area: area(v.path), bounds: rect(v.path) }))
  }
  function knife(p, a) {
    const s = scope()
    check(
      Array.isArray(a.cuts) && a.cuts.length >= 2 && a.cuts.length <= 1500,
      'Draw a cut with two or more points.',
    )
    const points = a.cuts.map((v) => new s.Point(coord(v)))
    const start = points[0],
      end = points.at(-1)
    const dir = end.subtract(start)
    check(dir.length > 0.01, 'Extend the cut across the object.')
    const n = dir.normalize(),
      normal = n.rotate(90)
    const r = p.bounds.width + p.bounds.height + dir.length + start.getDistance(p.bounds.center) + 100
    const before = start.subtract(n.multiply(r)),
      after = end.add(n.multiply(r))
    const tool = new s.Path({ segments: points, insert: false })
    if (a.smooth && tool.segments.length > 2) tool.simplify(num(a.tolerance ?? 1, 0.01, 20))
    if (a.step !== false) {
      tool.insert(0, before)
      tool.add(after)
    }
    if (!closed(p)) {
      const all = []
      for (const t of paths(p)) {
        const offsets = t
          .getIntersections(tool)
          .map((v) => v.offset)
          .filter((v) => v > 0.0001 && v < t.length - 0.0001)
          .sort((a, b) => b - a)
        const split = []
        for (const offset of offsets) {
          const rest = t.splitAt(offset)
          if (rest?.length > 0.0001 && rest !== t) split.unshift(rest)
        }
        all.push(t, ...split)
      }
      return all
    }
    if (a.step === false) {
      check(!p.contains(start) && !p.contains(end), 'A finite cut must begin and end outside the shape.')
      tool.insert(0, before)
      tool.add(after)
    }
    tool.add(after.add(normal.multiply(2 * r)))
    tool.add(before.add(normal.multiply(2 * r)))
    tool.closed = true
    return [
      ...islands(p.intersect(tool, { insert: false })),
      ...islands(p.subtract(tool, { insert: false })),
    ]
  }
  function join(ps, match) {
    for (const p of ps) for (const t of paths(p)) check(!t.closed, 'Open each path before joining.')
    const l = ps.flatMap(paths)
    check(l.length >= 2, 'Select two or more open curves.')
    const a = l.shift().clone({ insert: false })
    while (l.length) {
      let index = 0,
        reverse = false,
        best = Infinity
      if (match !== false)
        l.forEach((v, i) => {
          for (const inv of [false, true]) {
            const d = a.lastSegment.point.getDistance((inv ? v.lastSegment : v.firstSegment).point)
            if (d < best) {
              best = d
              index = i
              reverse = inv
            }
          }
        })
      const b = l.splice(index, 1)[0].clone({ insert: false })
      if (reverse) b.reverse()
      a.join(b, 0.00001)
    }
    return a
  }
  function changeNodes(p, a) {
    const s = scope(),
      action = a.action
    if (['close', 'open', 'reverse', 'smooth', 'flatten', 'simplify'].includes(action)) {
      const ps = paths(p)
      for (const t of a.index == null ? ps : [ps[int(a.index, 0, ps.length - 1)]]) {
        if (action === 'close') t.closed = true
        else if (action === 'open') t.closed = false
        else if (action === 'reverse') t.reverse()
        else if (action === 'smooth')
          t.smooth({
            type: one(a.type || 'catmull-rom', ['catmull-rom', 'geometric', 'continuous', 'asymmetric']),
            factor: num(a.amount ?? 0.5, 0, 1),
          })
        else t[action](num(a.tolerance ?? (action === 'simplify' ? 1.5 : 0.25), 0.01, 100))
      }
      return [p]
    }
    const l = selectNodes(p, a.nodes ?? (a.index != null ? [a.index] : null))
    if (action === 'node') {
      for (const node of l) {
        if (a.point) node.point = new s.Point(coord(a.point))
        if (a.type === 'corner') node.handleIn = node.handleOut = new s.Point(0, 0)
        if (a.type === 'smooth') node.smooth({ type: 'catmull-rom' })
        if (a.handleIn) node.handleIn = new s.Point(coord(a.handleIn))
        if (a.handleOut) node.handleOut = new s.Point(coord(a.handleOut))
        if (a.dx || a.dy) node.point = node.point.add([num(a.dx ?? 0), num(a.dy ?? 0)])
        if (a.type === 'symmetric') {
          const u = node.handleOut.isZero() ? node.handleIn.multiply(-1) : node.handleOut
          node.handleOut = u
          node.handleIn = u.multiply(-1)
        }
      }
    } else if (action === 'split') {
      for (const node of l) {
        check(node.next, 'Choose a segment that has a following node.')
        const curve = node.curve
        check(curve.divideAtTime(num(a.t ?? 0.5, 0.000001, 0.999999)), 'This segment cannot be split.')
      }
    } else if (action === 'break') {
      const ps = paths(p)
      for (const node of l.slice().reverse()) {
        const t = node.path
        if (!t.closed && (!node.previous || !node.next)) continue
        const part = t.splitAt(node.location)
        if (part && part !== t) ps.push(part)
      }
      return ps
    } else if (action === 'removeNodes') {
      const before = paths(p)
      for (const node of l) node.remove()
      for (const path of before)
        check(
          path.segments.length >= (path.closed ? 3 : 2),
          'Leave at least two nodes per path or three for a closed shape.',
        )
    } else if (action === 'transformNodes') {
      const xy = l.map((v) => v.point)
      const xs = xy.map((v) => v.x),
        ys = xy.map((v) => v.y)
      const center = a.point
        ? new s.Point(coord(a.point))
        : new s.Point((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2)
      const factor = Array.isArray(a.scale)
        ? new s.Point(coord(a.scale, 100))
        : new s.Point(num(a.scale ?? 1, -100, 100), num(a.scale ?? 1, -100, 100))
      const angle = num(a.angle ?? 0, -36000, 36000),
        delta = new s.Point(num(a.dx ?? 0), num(a.dy ?? 0))
      for (const v of l) {
        v.point = v.point.subtract(center).multiply(factor).rotate(angle).add(center).add(delta)
        for (const k of ['handleIn', 'handleOut']) v[k] = v[k].multiply(factor).rotate(angle)
      }
    } else if (action === 'alignNodes' || action === 'distributeNodes') {
      const axis = one(a.axis || 'x', ['x', 'y'])
      l.sort((a, b) => a.point[axis] - b.point[axis])
      const lo = l[0].point[axis],
        hi = l.at(-1).point[axis]
      const v = a.to != null ? num(a.to) : a.edge === 'min' ? lo : a.edge === 'max' ? hi : (lo + hi) / 2
      check(
        l.length >= (action === 'alignNodes' ? 2 : 3),
        'Select at least two nodes to align or three to distribute.',
      )
      l.forEach((node, i) => {
        node.point[axis] = action === 'alignNodes' ? v : lerp(lo, hi, i / (l.length - 1))
      })
    } else throw Error('Choose a node operation.')
    return [p]
  }

  // A construction keeps source curves in a local unit square. The visible path
  // is a complete fallback, and editing recreates geometry after resize/rotation.
  function adjustGrid(c, handles) {
    check(c.mesh, 'Choose a grid or set gridSize to refine a preset before moving a point.')
    check(Array.isArray(handles) && handles.length && handles.length <= 162, 'Choose 1–162 control points.')
    const allowed = ['row', 'column', 'move', 'x', 'y', 'dx', 'dy', 'reset']
    const permitted = W.handles(c.warp, c.mesh)
    for (const a of handles) {
      check(
        a && typeof a === 'object' && !Array.isArray(a) && Object.keys(a).every((k) => allowed.includes(k)),
        'Check the control point settings.',
      )
      const r = int(a.row, 0, c.mesh.length - 1),
        j = int(a.column, 0, c.mesh[0].length - 1)
      check(
        permitted.some(([i, k]) => i === r && k === j),
        'Choose an edge control on the envelope.',
      )
      const move = one(
        a.move ?? 'point',
        W.canResize(c.warp) ? ['point', 'row', 'column', 'grid'] : ['point'],
      )
      if (a.reset != null) check(typeof a.reset === 'boolean', 'Choose whether to reset this point.')
      const fields = ['x', 'y', 'dx', 'dy'].filter((k) => a[k] != null)
      check(
        (a.reset ? !fields.length : fields.length) &&
          (a.x == null || a.dx == null) &&
          (a.y == null || a.dy == null),
        'Choose an absolute coordinate or a relative change per axis, or use reset alone.',
      )
      const p = c.mesh[r][j]
      const xy = a.reset
        ? [j / (c.mesh[0].length - 1), r / (c.mesh.length - 1)]
        : ['x', 'y'].map((k, i) =>
            a[k] != null ? num(a[k], -10, 10) : num(p[i] + num(a['d' + k] ?? 0, -20, 20), -10, 10),
          )
      c.mesh = W.setPoint(c.warp, c.mesh, r, j, xy, move)
    }
    return c
  }
  function recipe(a, type = a.action) {
    const c = { action: one(type, live) }
    if (['expand', 'profile'].includes(type)) c.width = num(a.width ?? 10, 0.1, 1000)
    if (['expand', 'contour'].includes(type)) {
      c.join = one(a.join ?? 'round', joins)
      c.miter = num(a.miter ?? 4, 1, 100)
      c.cap = one(a.cap ?? 'round', caps)
      c.side = one(a.side ?? 'center', ['center', 'inside', 'outside'])
    }
    if (['expand', 'contour', 'profile', 'warp'].includes(type))
      c.tolerance = num(a.tolerance ?? 0.15, 0.01, 8)
    if (['profile', 'warp'].includes(type) && a.samples != null)
      c.samples = int(a.samples, type === 'warp' ? 4 : 8, type === 'warp' ? 512 : 2400)
    if (type === 'contour') c.amount = num(a.amount ?? 10, -5000, 5000)
    if (type === 'corners') Object.assign(c, corners.read(a))
    if (type === 'profile') {
      c.profile = profile(a)
      if (a.nib) c.nib = InkStudio.read(a.nib)
      if (a.widthEdits != null) StrokeProfile.edits(c, a.widthEdits)
      c.reverse = !!a.reverse
      c.smooth = a.smooth !== false
    }
    if (type === 'warp') {
      c.warp = one(a.warp ?? 'bend', modes)
      const grid = W.grid(c.warp)
      if (grid) {
        c.mesh = readMesh(a.mesh ?? defaultMesh(grid))
        if (!W.canResize(c.warp))
          check(
            c.mesh.length === grid && c.mesh[0].length === grid,
            'Use a ' + grid + ' × ' + grid + ' grid for ' + W.names[c.warp] + '.',
          )
      }
      if (a.together != null)
        check(typeof a.together === 'boolean', 'Choose whether to warp the selection together.')
      if (a.together) c.together = true
      c.amount = num(a.amount ?? 0.21, -4, 4)
      c.flip = !!a.flip
      if (a.gridSize != null) {
        check(Array.isArray(a.gridSize) && a.gridSize.length === 2, 'Set gridSize to [rows, columns].')
        c.mesh = resample(c, ...a.gridSize)
        if (!W.canResize(c.warp)) c.warp = 'smoothMesh'
      }
      if (a.handles != null) adjustGrid(c, a.handles)
    }
    return c
  }
  function validate(v) {
    check(
      v && Array.isArray(v.parts) && v.parts.length > 0 && v.parts.length <= 80,
      'Check the source paths.',
    )
    const settings = recipe(v.settings || {})
    check(settings.action === 'compound' || v.parts.length === 1, 'This operation uses one source.')
    let size = 0
    const parts = v.parts.map((p, i) => {
      check(
        typeof p.d === 'string' && /^[Mm][MmZzLlHhVvCcSsQqTtAa0-9eE+.,\s-]+$/.test(p.d),
        'Invalid source path.',
      )
      size += p.d.length
      check(size <= 420000, 'Simplify the source paths.')
      check(Array.isArray(p.matrix) && p.matrix.length === 6, 'Check the source path placement.')
      const t = {
        matrix: p.matrix.map((v) => num(v, -1e9, 1e9)),
        d: p.d,
        evenOdd: !!p.evenOdd,
        hidden: !!p.hidden,
        operator: one(p.operator || 'unite', ops),
        name: typeof p.name === 'string' ? p.name.slice(0, 100) : 'Source ' + (i + 1),
        opacity: num(p.opacity ?? 1, 0, 1),
        noFill: !!p.noFill,
        weight: num(p.weight ?? 3, 0.1, 100),
      }
      for (const field of ['color', 'stroke'])
        if (p[field] != null) {
          check(typeof p[field] === 'string' && /^#[a-f\d]{6}$/i.test(p[field]), 'Invalid source color.')
          t[field] = p[field]
        }
      return t
    })
    return {
      settings,
      parts,
      ...(settings.action === 'warp' && v.space != null ? { space: W.check(v.space) } : {}),
    }
  }
  function inputs(o) {
    check(o.construction, 'Choose a live shape or compound.')
    return o.construction.parts.map((v, i) => ({
      ...v,
      layerName: v.name,
      ...(o.plane ? { plane: { ...o.plane, depth: 0 } } : {}),
      kind: 'path',
      id: o.id + '-' + i,
      x: o.x,
      y: o.y,
      w: o.w,
      h: o.h,
      rot: o.rot,
    }))
  }
  function build(ps, settings, parts, space) {
    const a = recipe(settings)
    const p = ps[0]
    if (a.action === 'compound') {
      const enabled = ps.map((t, i) => ({ path: t, ...parts[i] })).filter((v) => !v.hidden)
      check(enabled.length, 'Show at least one source shape.')
      if (enabled.length === 1) return enabled[0].path.clone({ insert: false })
      return bool(
        enabled.map((v) => v.path),
        enabled.slice(1).map((v) => v.operator),
      )
    }
    if (a.action === 'corners') return corners.build(p, a)
    if (a.action === 'profile') return a.nib ? InkStudio.nibOutline(p, a) : variable(p, a)
    if (a.action === 'warp') return warp(p, a, space)
    if (a.action === 'expand') return offset(p, a, a.width, true)
    return offset(p, a, a.amount)
  }
  function constructed(base, sources, ps, a, store, space) {
    const settings = recipe(a)
    const parts = sources.map((o, i) => {
      const line = Routes.line(o)
      return {
        d: ps[i].getPathData(null, 6),
        operator: o.operator || a.operations?.[i - 1] || a.operator || 'unite',
        hidden: !!o.hidden,
        name: o.layerName || o.name || 'Source ' + (i + 1),
        color: o.color || '#39425e',
        noFill: line || o.noFill,
        stroke: line ? o.color : o.stroke,
        weight: clamp(0.1, 100, (o.weight ?? 3) * Appearance.strokeFactor(o)),
        opacity: o.opacity ?? 1,
        evenOdd: !!o.evenOdd,
      }
    })
    if (!space && settings.action === 'warp') space = W.frame(ps)
    const result = build(ps, settings, parts, space)
    const filled =
      ['expand', 'profile'].includes(settings.action) &&
      settings.action !== base.construction?.settings?.action
    const item = data(result, base, { filled })
    if (store) {
      const matrix = item.matrix.slice()
      item.construction = validate({
        parts: parts.map((v) => ({ ...v, matrix })),
        settings,
        ...(space ? { space: W.store(space, item) } : {}),
      })
    }
    return item
  }
  function adjust(sources, paths, settings) {
    const s = scope()
    const l = settings.components ?? (settings.index != null ? [settings] : [])
    check(Array.isArray(l) && l.length <= 160, 'Edit up to 160 sources at once.')
    for (const a of l) {
      if (a.index != null) {
        const i = int(a.index, 0, sources.length - 1)
        if (a.enabled != null) sources[i].hidden = !a.enabled
        if (a.operator) sources[i].operator = one(a.operator, ops)
        const p = paths[i]
        if (a.scale != null) {
          const [u, v] = Array.isArray(a.scale) ? coord(a.scale, 100) : [num(a.scale, -100, 100), a.scale]
          check(Math.abs(u * v) > 1e-8, 'Choose a nonzero scale.')
          p.scale(u, v, p.bounds.center)
        }
        if (a.angle) p.rotate(num(a.angle, -36000, 36000), p.bounds.center)
        p.translate(new s.Point(num(a.dx ?? 0), num(a.dy ?? 0)))
        if (a.to != null) {
          const j = int(a.to, 0, paths.length - 1)
          for (const v of [sources, paths]) v.splice(j, 0, v.splice(i, 1)[0])
        }
      }
    }
  }
  function revise(o, a) {
    const settings =
      o.construction.settings.action === 'profile' ? StrokeProfile.current(o) : o.construction.settings
    const sources = inputs(o)
    const paths = sources.map(from)
    adjust(sources, paths, a)
    const next = { ...settings, ...a, action: settings.action }
    if (a.warp && a.warp !== settings.warp && !a.mesh) delete next.mesh
    return constructed(o, sources, paths, next, true, settings.action === 'warp' ? W.recover(o) : null)
  }
  function blend(os, ps, a) {
    const s = scope()
    check(ps.length === 2, 'Select two paths to blend.')
    check(
      ps.every((p) => paths(p).length === 1) && closed(ps[0]) === closed(ps[1]),
      'Choose two simple curves, both open or both closed.',
    )
    const samples = int(a.samples ?? 96, 4, 1600)
    const steps = int(a.steps ?? 5, 1, 200)
    check(samples * (steps + 2) <= 48000, 'Reduce the number of steps or samples.')
    const [x, y] = ps.map((p) => paths(p)[0])
    if (a.reverse) y.reverse()
    if (a.match !== false && x.closed && x.clockwise !== y.clockwise) y.reverse()
    const at = (p, t) => p.getPointAt(clamp(0, p.length, t * p.length)) || p.lastSegment.point
    const line = (p) =>
      Array.from({ length: samples }, (_, i) => at(p, i / (p.closed ? samples : samples - 1)))
    const l = line(x),
      r = line(y)
    let j = 0
    if (a.phase != null) j = int(a.phase, 0, samples - 1)
    else if (x.closed && a.match !== false) {
      const u = l[0].subtract(x.bounds.center).normalize(1)
      let best = Infinity
      for (const [i, t] of r.entries()) {
        const d = t.subtract(y.bounds.center).normalize(1).getDistance(u)
        if (d < best) {
          best = d
          j = i
        }
      }
    }
    const ink = (x, y, t) =>
      '#' +
      [1, 3, 5]
        .map((i) =>
          Math.round(lerp(parseInt(x.slice(i, i + 2), 16), parseInt(y.slice(i, i + 2), 16), t))
            .toString(16)
            .padStart(2, '0'),
        )
        .join('')
    const easing = one(a.ease || 'linear', ['linear', 'in', 'out', 'smooth'])
    const results = []
    for (let i = 1; i <= steps; i++) {
      const u = i / (steps + 1),
        t =
          easing === 'in'
            ? u * u
            : easing === 'out'
              ? 1 - (1 - u) ** 2
              : easing === 'smooth'
                ? u * u * (3 - 2 * u)
                : u
      const p = new s.Path({
        segments: l.map((v, i) => pointLerp(pair(v), pair(r[(i + j) % samples]), t)),
        closed: x.closed,
        insert: false,
      })
      if (a.smooth) p.smooth({ type: 'catmull-rom', factor: 0.5 })
      const o = data(p, os[0], { title: 'Blend ' + i })
      delete o.inks
      delete o.gradient
      if (o.appearance) {
        o.appearance = { ...o.appearance }
        delete o.appearance.paints
      }
      o.color = ink(os[0].color, os[1].color, t)
      o.opacity = lerp(os[0].opacity, os[1].opacity, t)
      if (o.stroke) o.stroke = ink(o.stroke, os[1].stroke || os[1].color, t)
      if (o.stroke)
        o.weight = clamp(0.1, 100, lerp(...os.map((v) => (v.weight ?? 3) * Appearance.strokeFactor(v)), t))
      results.push(o)
    }
    return results
  }
  // Updating multiple strokes must keep each original centerline, ink nib,
  // color, local angle and masks. Never apply a profile to an expanded copy.
  const profileName = (k) =>
    ({ twoWay: 'Two-way arrow', halfArrow: 'Half arrow' })[k] || k.charAt(0).toUpperCase() + k.slice(1)
  const linearProfile = (k) => ['arrow', 'twoWay', 'halfArrow', 'lance'].includes(k)
  const profileSource = (o) =>
    o?.construction?.settings?.action === 'profile' &&
    o.construction.parts.length === 1 &&
    !o.construction.parts[0].hidden
  const canPressure = (o) =>
    !!o &&
    !o.hidden &&
    !o.locked &&
    !o.plane &&
    (profileSource(o) ||
      (!o.construction &&
        !o.appearance?.paints &&
        !o.gradient &&
        !o.dashed &&
        !o.dashes &&
        !o.brush &&
        ((o.kind === 'line' && !o.route && !o.from && !o.to && !o.label && (!o.tip || o.tip === 'none')) ||
          (o.kind === 'path' && o.noFill && o.stroke && !o.parametric))))
  function validatePressure(a, chat = false) {
    const keys = 'action width profile reverse smooth widthEdits side match keep'
    check(
      a.action === 'pressure' && Object.keys(a).every((k) => keys.split(' ').includes(k)),
      'Choose a pressure setting.',
    )
    check(
      Object.keys(a).some((k) => !['action', 'keep'].includes(k)),
      'Choose a width or profile to change.',
    )
    if (a.match != null) {
      one(a.match, ['size', 'shape'])
      check(a.profile == null, 'Choose a preset or the profile from the first layer.')
    }
    if (a.width != null) num(a.width, 0.1, 1000)
    if (a.side != null) one(a.side, ['mirror', 'center'])
    if (a.profile != null) {
      if (chat) one(a.profile, Object.keys(profiles))
      else profile(a)
    }
    if (a.smooth != null) check(typeof a.smooth === 'boolean')
    if (a.reverse != null) check(typeof a.reverse === 'boolean' || a.reverse === 'toggle')
    if (a.widthEdits != null) {
      check(
        Array.isArray(a.widthEdits) && a.widthEdits.length > 0 && a.widthEdits.length <= (chat ? 32 : 128),
        'Choose the handles to edit.',
      )
      for (const entry of a.widthEdits) StrokeProfile.validateEdit(entry)
    }
    if (chat) check(!('keep' in a), 'Make a separate copy before editing its width.')
  }
  function pressureStrokes(os, a) {
    validatePressure(a)
    check(
      os.length <= 64 && os.every(canPressure),
      'Select up to 64 visible, unlocked pressure strokes, ink strokes, plain lines or unfilled curves.',
    )
    if (a.match)
      check(
        os.length > 1 && profileSource(os[0]),
        'Choose an existing pressure stroke below the other selected lines.',
      )
    const source = a.match ? StrokeProfile.current(os[0]) : null
    return os.map((o, i) => {
      if (source && !i) return structuredClone(o)
      const live = profileSource(o)
      if (!live && !source && !a.profile) throw Error('Choose a width preset to apply to an ordinary line.')
      const p = live
        ? StrokeProfile.current(o)
        : { width: clamp(0.1, 1000, (o.weight ?? 4) * Appearance.strokeFactor(o)) }
      const prior = source || p
      const next = recipe({
        ...p,
        action: 'profile',
        width: a.width ?? (a.match === 'size' ? source.width : p.width),
        reverse: a.reverse === 'toggle' ? !prior.reverse : (a.reverse ?? prior.reverse),
        profile: a.profile ?? prior.profile,
        smooth: a.smooth ?? (linearProfile(a.profile) ? false : prior.smooth),
        widthEdits: a.widthEdits,
      })
      if (a.side) StrokeProfile.sides(next, a.side)
      if (
        live &&
        p.width === next.width &&
        p.smooth === next.smooth &&
        p.reverse === next.reverse &&
        JSON.stringify(p.profile) === JSON.stringify(next.profile)
      )
        return structuredClone(o)
      return live ? revise(o, next) : constructed(o, [o], [from(o)], next, true)
    })
  }
  function create(os, a) {
    const action = one(a.action, actions)
    check(os.length && os.every(shape), 'Select vector shapes or ordinary lines first.')
    check(
      os.every((o) => !o.locked),
      'Unlock the source shapes first.',
    )
    if (action === 'pressure') return pressureStrokes(os, a)
    const ps = os.map(from)
    const base = os[0]
    if (ops.includes(action))
      return [
        a.live
          ? constructed(base, os, ps, { ...a, operator: action, action: 'compound' }, true)
          : data(bool(ps, action), base),
      ]
    if (action === 'blend') return blend(os, ps, a)
    if (action === 'combine')
      return [data(compound(ps, one(a.winding || 'evenodd', ['evenodd', 'nonzero'])), base)]
    if (action === 'join') {
      const t = join(ps, a.match)
      if (a.closed) t.closed = true
      return [data(t, base)]
    }
    if (action === 'divide' || action === 'build') {
      const l = regions(ps)
      const out = []
      if (action === 'build') {
        check(Array.isArray(a.regions) && a.regions.length, 'Choose regions from the shape builder.')
        const indices = new Set(a.regions.map((i) => int(i, 0, l.length - 1)))
        const selected = l.filter((v) => indices.has(v.index))
        const choices = selected.map((t) => t.path)
        if (!a.discard)
          out.push(
            data(
              choices.length === 1 ? choices[0] : bool(choices, 'unite'),
              os[int(a.base ?? 0, 0, os.length - 1)],
            ),
          )
        if (a.separate)
          for (const { path, members, index } of l)
            if (!indices.has(index)) out.push(data(path, os[members.at(-1)]))
      } else for (const v of l) out.push(data(v.path, os[v.members.at(-1)]))
      check(out.length, 'Keep at least one region.')
      return out
    }
    if (action === 'compound') {
      check(ps.length >= 2, 'Select at least two shapes for a compound.')
      const sources = os.map((o) => ({ ...o }))
      adjust(sources, ps, a)
      return [constructed(base, sources, ps, a, true)]
    }
    const space = action === 'warp' && a.together ? W.frame(ps) : undefined
    const results = os.flatMap((o, i) => {
      const p = ps[i]
      if (action === 'revise' || action === 'release' || action === 'bake') {
        check(o.construction, 'Choose a shape with a live construction.')
        if (action === 'bake') {
          const { construction, ...copy } = o
          return [copy]
        }
        if (action === 'release' && o.construction.settings.action === 'warp') {
          // A warp has exactly one source per layer. Its colors, linked
          // references and stacking order are still attached to that layer.
          return [data(from(inputs(o)[0]), o)]
        }
        if (action === 'release')
          return inputs(o).map((v) => {
            const p = from(v)
            const res = data(
              p,
              { ...v, weight: clamp(0.1, 100, v.weight / Math.max(1e-10, Appearance.strokeFactor(v))) },
              { title: v.layerName },
            )
            res.hidden = false
            res.weight = v.weight
            return res
          })
        return [revise(o, a)]
      }
      if (action === 'convert') return [data(p, o)]
      if (action === 'separate') {
        const l = a.separate || !closed(p) ? paths(p) : islands(p)
        check(l.length, 'There are no paths to separate.')
        return l.map((v) => data(v, o))
      }
      if (action === 'knife') return knife(p, a).map((v) => data(v, o))
      if (live.includes(action)) {
        const width = a.width ?? clamp(0.1, 1000, (o.weight ?? 4) * Appearance.strokeFactor(o))
        if (action === 'corners' && o.kind === 'rect') ps[i] = from({ ...o, radius: 0 })
        return [constructed(o, [o], [ps[i]], { ...a, width }, a.live !== false, space)]
      }
      return changeNodes(p, a).map((t) => data(t, o))
    })
    if (action === 'knife')
      check(results.length > os.length, 'Draw a cut through at least one selected object.')
    return results
  }
  function edit(doc, os, a) {
    const result = create(os, a)
    const keep = a.keep || a.action === 'blend'
    const oneToOne =
      result.length === os.length &&
      (!['divide', 'build', 'release', 'break', 'separate'].includes(a.action) ||
        (a.action === 'release' && os.every((o) => o.construction?.settings?.action === 'warp')))
    const selected = new Set(os)
    if (!keep && oneToOne) {
      for (const [i, v] of result.entries()) v.id = os[i].id
      const map = new Map(os.map((o, i) => [o, result[i]]))
      doc.things = doc.things.map((o) => map.get(o) || o)
    } else {
      const k = doc.things.indexOf(a.action === 'blend' ? os.at(-1) : keep ? os.at(-1) : os[0])
      for (const [i, v] of result.entries()) {
        v.id = keep || i ? id() : os[0].id
        if (keep || i || os.length > 1) delete v.symbol
        if (keep) LayerTree.put(v, [])
      }
      const addAt = k + (keep && a.action !== 'blend' ? 1 : 0)
      doc.things.splice(addAt, 0, ...result)
      if (!keep) doc.things = doc.things.filter((o) => !selected.has(o))
      const gone = new Set(os.slice(1).map((v) => v.id))
      if (!keep)
        for (const o of doc.things) {
          if (o.route?.branch)
            BranchArrows.remap(o, new Map([...gone].map((id) => [id, result[0].id])), true)
          for (const end of ['from', 'to']) if (gone.has(o[end])) o[end] = result[0].id
          if (o.from && o.from === o.to) {
            delete o.from
            delete o.to
          }
        }
    }
    return result
  }
  function guide() {
    return {
      actions,
      operations: ops,
      joins,
      caps,
      live,
      profiles,
      modes,
      warp: 'Use together true to warp all selected paths within one frame and retain each layer and its colors. Set flip true for the other axis. Mesh and smoothMesh take grids of 2–9 rows and columns. Supply normalized [x,y] pairs in row-major order. Quad and perspective use 2 × 2 corner points. Envelope uses four cubic edges on the border of a 4 × 4 grid. The interior four entries are ignored. Use revise on the original layers to change the warp. Set gridSize to [rows, columns] to sample the current warp as a mesh. Move handles with zero-based row and column, normalized x/y or dx/dy, or reset true. In a mesh, move can be point, row, column or grid. inspect_curve returns settings and the unit-to-page matrix frameOnPage.',
      pressureEdit:
        'Use action pressure to revise 1–64 visible pressure or ink strokes without replacing their centerlines or nibs. Apply a preset from profiles to plain lines or unfilled curves. Set width in page pixels, profile, smooth, reverse (boolean or toggle), side (center or mirror) and widthEdits. Each edit may set pixels for the full width of a handle. Use match shape to copy the lowest selected stroke profile or match size to copy its base width too. The source remains unchanged.',
      pressure:
        'Use inspect_curve with pressure true to get editable width handles. Profile entries are [position, width factor, optional balance]. The position runs from 0 to 1 along the path and the factor multiplies the base width. Balance is 0 for centered, 1 for the left edge only and -1 for the right edge only. Use widthEdits on profile or revise, with {index,left} or {index,right} in page pixels. Set both to fit exact distances. Use at to insert a handle, index and at to move one, or index and value null to remove an interior one.',
      corners:
        'Call inspect_curve with corners true for the original node positions and applied radii, even on an already rounded path. Use radius in page pixels and corner round, smooth, chamfer, concave or notch. On noncircular styles radius is the distance trimmed along each side. Optional nodes restrict the base style. Supply cornerOverrides as a list of {index, radius, corner}. Radius zero makes that corner sharp. Each list replaces the old overrides, including on revise. Send [] to clear. A short edge can limit the applied radius.',
      coordinates:
        'Use artboard pixels. Curves are converted to paths. Node numbers are zero-based across the subpaths in order. Get coordinates, region indexes and handles with inspect_curve. A line converts to its centerline without labels, terminals or live connections. Use keep to create a copy.',
      construction:
        'Contour, expanded and variable strokes, corners, warps and compounds store their sources by default. Choose revise to edit the same settings, bake to discard the sources or release to recover paths. A compound combines the first shape with the next ones using operations in stacking order. Use revise with index to set operator, move by dx/dy, rotate by angle, set enabled or reorder to a zero-based position. Use components as a list of these edits for a single transaction.',
      shapes:
        'Boolean operations use closed paths. Divide splits at intersections. For build, supply regions by index. separate=true retains unselected regions as individual shapes. discard=true removes selected regions. join joins open paths. separate with separate=true separates every subpath, otherwise holes stay with their parent.',
      examples: [
        { action: 'compound', operations: ['unite', 'subtract'] },
        { action: 'revise', index: 1, operator: 'subtract', dx: 10, angle: 15 },
        { action: 'contour', amount: 8, join: 'round', tolerance: 0.15 },
        { action: 'expand', width: 10, cap: 'round', side: 'center' },
        {
          action: 'profile',
          width: 12,
          profile: [
            [0, 0],
            [0.5, 1.3],
            [1, 0.1],
          ],
        },
        {
          action: 'profile',
          width: 20,
          profile: 'uniform',
          widthEdits: [
            { at: 0.4, left: 22 },
            { at: 0.72, right: 16 },
          ],
        },
        { action: 'corners', radius: 8, corner: 'chamfer', nodes: [0, 1] },
        {
          action: 'corners',
          radius: 8,
          cornerOverrides: [
            { index: 0, corner: 'smooth', radius: 24 },
            { index: 1, radius: 0 },
          ],
        },
        { action: 'warp', warp: 'mesh', mesh: defaultMesh() },
        { action: 'revise', gridSize: [5, 5], handles: [{ row: 2, column: 2, dy: -0.14, move: 'column' }] },
        { action: 'warp', warp: 'upperArc', together: true, amount: 0.24 },
        {
          action: 'warp',
          warp: 'smoothMesh',
          mesh: resample({ warp: 'bend', amount: 0.3 }, 3, 4),
          together: true,
        },
        {
          action: 'knife',
          cuts: [
            [15, 50],
            [100, 180],
            [240, 60],
          ],
        },
        { action: 'blend', steps: 6, ease: 'smooth', samples: 125 },
        { action: 'build', regions: [0, 2], separate: true },
        { action: 'split', index: 0, t: 0.5 },
        { action: 'node', index: 1, point: [30, 75], handleOut: [24, 0] },
        { action: 'transformNodes', nodes: [0, 1], angle: 20, scale: [2, 1.5], dx: 1 },
        { action: 'alignNodes', axis: 'x', edge: 'min', nodes: [2, 5] },
        { action: 'distributeNodes', nodes: [0, 2, 4], axis: 'y' },
        { action: 'break', index: 1 },
      ],
    }
  }
  return {
    scope,
    parse,
    asLines,
    adjust,
    settings,
    guide,
    inspect,
    regions,
    from,
    data,
    paths,
    polygons,
    shape,
    create,
    edit,
    validate,
    recipe,
    inputs,
    defaultMesh,
    mapped,
    warpTools: W,
    resample,
    corners,
    profiles,
    profileName,
    linearProfile,
    profileSource,
    canPressure,
    validatePressure,
    ops,
    modes,
    actions,
    live,
  }
})()
