// Document-space coordinates for drawing aids, on-page measurements and MCP.
// Physical units use the same print width as Press, independently of zoom.
const Drafting = (() => {
  const defaults = {
    rulers: false,
    unit: 'px',
    ox: 0,
    oy: 0,
    visible: false,
    gridSnap: false,
    grid: 'square',
    activePlane: null,
    drawOnPlane: false,
    spacing: 20,
    height: 20,
    divisions: 1,
    angle: 0,
    skew: 60,
    spokes: 24,
    gridColor: '#7b6ab8',
    guideColor: '#0593ac',
    rulerColor: '#ba4389',
    strength: 28,
    edge: true,
    center: true,
    artboard: true,
    objects: true,
    lines: true,
    distances: true,
    sizes: true,
    locked: true,
    tolerance: 5,
    anchor: 0,
    pixels: false,
    baseline: 0,
    start: 0,
  }
  const grids = {
    plane: 'Drawing plane',
    square: 'Square',
    rect: 'Rectangular',
    iso: 'Isometric',
    dimetric: 'Dimetric · 2:1',
    tri: 'Triangular',
    oblique: 'Oblique',
    axon: 'Axonometric',
    polar: 'Polar',
  }
  const units = ['px', 'mm', 'cm', 'in', 'pt', 'pc']
  const range = (v, lo, hi, label, whole = false) => {
    if (!Number.isFinite(v) || v < lo || v > hi || (whole && !Number.isInteger(v)))
      throw Error('Use ' + label + ' between ' + lo + ' and ' + hi + '.')
    return v
  }
  const ranges = {
    ox: [-5000, 5000],
    oy: [-5000, 5000],
    spacing: [1, 5000],
    height: [1, 5000],
    divisions: [1, 16, true],
    angle: [-360, 360],
    skew: [10, 170],
    spokes: [3, 360, true],
    strength: [5, 100],
    baseline: [0, 5000],
    start: [-5000, 5000],
    tolerance: [1, 28],
    anchor: [0, 8, true],
  }
  function settings(value = {}) {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw Error('Check the drawing settings.')
    const out = { ...defaults }
    for (const [k, v] of Object.entries(value)) {
      if (!Object.hasOwn(defaults, k)) throw Error('Unknown drawing option: ' + k)
      if (k === 'activePlane') {
        out[k] = v == null ? null : PlaneStudio.settings(v)
        continue
      }
      const r = ranges[k]
      if (r) range(v, r[0], r[1], k, r[2])
      else if (
        k === 'unit'
          ? !units.includes(v)
          : k === 'grid'
            ? !Object.hasOwn(grids, v)
            : k.endsWith('Color')
              ? !(typeof v === 'string' && /^#[a-f\d]{6}$/i.test(v))
              : typeof v !== 'boolean'
      )
        throw Error('Check the ' + k + ' setting.')
      out[k] = v
    }
    if (out.grid === 'plane' && !out.activePlane) out.activePlane = PlaneStudio.settings()
    if (out.grid !== 'plane') out.drawOnPlane = false
    if (out.baseline > 0 && out.baseline < 1)
      throw Error('Set baseline spacing to at least 1 px, or 0 to hide it.')
    return out
  }
  const get = (d) => d.drafting || defaults
  function perUnit(d, unit = get(d).unit) {
    if (!units.includes(unit)) throw Error('Choose a ruler unit.')
    if (unit === 'px') return 1
    const inch = d.printWidth ? (d.w * 25.4) / d.printWidth : 96
    return inch / { mm: 25.4, cm: 2.54, in: 1, pt: 72, pc: 6 }[unit]
  }
  const rad = Math.PI / 180
  const rotate = (x, y, a) => [
    x * Math.cos(rad * a) - y * Math.sin(rad * a),
    x * Math.sin(rad * a) + y * Math.cos(rad * a),
  ]
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1]
  const cross = (a, b) => a[0] * b[1] - a[1] * b[0]
  const scaled = (a, m) => [a[0] * m, a[1] * m]
  const sum = (a, b) => [a[0] + b[0], a[1] + b[1]]
  const diff = (a, b) => [a[0] - b[0], a[1] - b[1]]
  const clean = (x) => Math.round(x * 1e8) / 1e8
  function basis(s) {
    if (s.grid === 'plane') {
      const { u, v } = PlaneStudio.axes(s.activePlane || PlaneStudio.defaults)
      return [rotate(...scaled(u, s.spacing), s.angle), rotate(...scaled(v, s.spacing), s.angle), false]
    }
    const w = s.spacing,
      h = s.height,
      g = s.grid,
      a =
        g === 'iso'
          ? [(w * Math.sqrt(3)) / 2, w / 2]
          : g === 'dimetric'
            ? [w, w / 2]
            : g === 'axon'
              ? [w, h / 2]
              : [w, 0],
      b =
        g === 'tri'
          ? [w / 2, (w * Math.sqrt(3)) / 2]
          : g === 'oblique'
            ? rotate(h, 0, s.skew)
            : [0, g === 'rect' || g === 'axon' ? h : w]
    return [rotate(...a, s.angle), rotate(...b, s.angle), ['iso', 'dimetric', 'tri', 'axon'].includes(g)]
  }
  // Reduce the two generator vectors first. Rounding independent intercepts
  // would miss a closer intersection on some highly oblique grids.
  function nearestLattice(p, u, v) {
    for (let i = 0; i < 48; i++) {
      if (dot(u, u) > dot(v, v)) [u, v] = [v, u]
      const multiple = Math.round(dot(u, v) / dot(u, u))
      if (!multiple) break
      v = diff(v, scaled(u, multiple))
    }
    const k = Math.round(cross(u, p) / cross(u, v))
    let best,
      cost = Infinity
    for (const i of [k, k - 1, k + 1]) {
      const row = scaled(v, i)
      const q = sum(row, scaled(u, Math.round(dot(diff(p, row), u) / dot(u, u))))
      const score = Math.hypot(...diff(p, q))
      if (score < cost) {
        best = q
        cost = score
      }
    }
    return best
  }
  function gridPoint(s, x, y) {
    const p = [x - s.ox, y - s.oy],
      step = s.spacing / s.divisions
    let q
    if (s.grid === 'polar') {
      const theta = Math.atan2(p[1], p[0]) / rad,
        a = s.angle + (Math.round(((theta - s.angle) * s.spokes) / 360) * 360) / s.spokes
      const dir = rotate(1, 0, a)
      q = scaled(dir, Math.round(dot(dir, p) / step) * step)
    } else {
      const [u, v] = basis(s)
      q = nearestLattice(p, scaled(u, 1 / s.divisions), scaled(v, 1 / s.divisions))
    }
    return sum(q, [s.ox, s.oy]).map(clean)
  }
  // Clip each line to the page, then coarsen very dense grids in screen space.
  // Snapping always uses the precise unthinned lattice.
  function paths(d, scale = 1) {
    const s = get(d),
      w = d.w,
      h = d.h,
      center = [s.ox, s.oy],
      points = [
        [0, 0],
        [w, 0],
        [0, h],
        [w, h],
      ]
    let major = '',
      minor = '',
      baseline = ''
    const fmt = (v) => Math.round(v * 1000) / 1000
    function clipped(p, dir, ray = false) {
      let lo = ray ? 0 : -Infinity,
        hi = Infinity
      for (const i of [0, 1]) {
        const end = i ? h : w
        if (Math.abs(dir[i]) < 1e-8) {
          if (p[i] < 0 || p[i] > end) return ''
        } else {
          const a = -p[i] / dir[i],
            b = (end - p[i]) / dir[i]
          lo = Math.max(lo, Math.min(a, b))
          hi = Math.min(hi, Math.max(a, b))
        }
      }
      return lo >= hi
        ? ''
        : 'M' +
            sum(p, scaled(dir, lo)).map(fmt).join(' ') +
            'L' +
            sum(p, scaled(dir, hi)).map(fmt).join(' ')
    }
    function each(lo, hi, dx, fn) {
      const step = Math.max(
        1,
        Math.ceil(5 / Math.max(0.00001, Math.abs(dx) * scale)),
        Math.ceil((hi - lo) / 1800),
      )
      const stride = step <= 1 ? 1 : s.divisions * Math.ceil(step / s.divisions)
      for (let i = stride * Math.ceil(lo / stride - 1e-8); i <= hi + 1e-8; i += stride) {
        const path = fn(i)
        if (i % s.divisions === 0) major += path
        else minor += path
      }
    }
    if (s.visible) {
      if (s.grid === 'polar') {
        const step = s.spacing / s.divisions
        const max = Math.max(...points.map((p) => Math.hypot(...diff(p, center))))
        const min = Math.hypot(Math.max(-s.ox, s.ox - w, 0), Math.max(-s.oy, s.oy - h, 0))
        each(Math.max(1, min / step), max / step, step, (i) => {
          const r = fmt(step * i)
          return (
            'M' +
            fmt(s.ox - r) +
            ' ' +
            s.oy +
            'a' +
            r +
            ' ' +
            r +
            ' 0 1 0 ' +
            2 * r +
            ' 0a' +
            r +
            ' ' +
            r +
            ' 0 1 0 ' +
            -2 * r +
            ' 0'
          )
        })
        for (let i = 0; i < s.spokes; i++)
          major += clipped(center, rotate(1, 0, s.angle + (i * 360) / s.spokes), true)
      } else {
        const [u, v, third] = basis(s)
        const family = (dir, offset) => {
          const jump = scaled(offset, 1 / s.divisions),
            den = cross(dir, jump),
            t = points.map((p) => cross(dir, diff(p, center)) / den)
          each(Math.min(...t), Math.max(...t), den / Math.hypot(...dir), (i) =>
            clipped(sum(center, scaled(jump, i)), dir),
          )
        }
        family(u, v)
        family(v, u)
        if (third) family(diff(u, v), v)
      }
    }
    if (s.baseline) {
      const step = s.baseline * Math.max(1, Math.ceil(4 / (scale * s.baseline)))
      for (
        let y = s.start + Math.max(0, Math.ceil(-s.start / step)) * step;
        y < h && baseline.length < 80000;
        y += step
      )
        baseline += 'M0 ' + fmt(y) + 'H' + w
    }
    return { major, minor, baseline }
  }
  const guide = () => ({
    units,
    grids,
    defaults,
    ranges,
    coordinates:
      'Use artboard pixels for geometry. unit changes readouts. ox,oy set both rulers and grid origin. Physical measurements use printWidth (mm), otherwise 96 px/in. Choose spacing in px and height for rect, oblique or axon. divisions subdivide one interval. angle rotates the grid in degrees. skew is the included angle of an oblique grid. spokes count polar rays. strength is opacity in %. baseline is the line spacing in px, or 0 to disable. start is the first baseline y.',
    snapping:
      'Set visible and gridSnap independently. Snapping takes precedence over smart alignment. anchor 0–8 runs across each row from top left to bottom right, 4 is center. For smart guides, toggle edge, center, artboard, objects, locked (include locked targets), lines, distances, sizes and pixels. tolerance is in screen pixels. Holding Command or Ctrl bypasses snapping.',
    inspect:
      'For inspect_figure, pass measure:{points:[[0,0],{id:"panel",anchor:4},[80,100]],unit:"mm",closed:true}. Enter 2–256 page points, layer IDs or {id,anchor}. Returns segment lengths, bearings, angles, nearest grid points, total length and optional polygon area. inspect_figure with drafting:true returns all guide positions and unit scale.',
    example: {
      op: 'drafting',
      options: {
        visible: true,
        grid: 'iso',
        rulers: true,
        unit: 'mm',
        spacing: 60,
        divisions: 3,
        gridSnap: true,
        ox: 80,
        oy: 100,
      },
    },
  })

  function panels(d) {
    const g = d.guides
    if (!g) return []
    return [
      ['x', d.w, g.cols],
      ['y', d.h, g.rows],
    ].map(([axis, size, count]) => {
      const x = axis === 'x'
      const [leading, trailing] = g.insets
        ? x
          ? [g.insets[3], g.insets[1]]
          : [g.insets[0], g.insets[2]]
        : [g.margin, g.margin]
      const gap = x ? g.gutter : (g.rowGap ?? g.gutter)
      const step = (size - leading - trailing - (count - 1) * gap) / count
      return { axis, size, count, leading, trailing, gap, step }
    })
  }
  function guides(d) {
    if (!d.guides?.visible) return []
    const lines = []
    for (const { axis, size, count, leading, gap, step } of panels(d)) {
      const custom = new Set(d.guides[axis]),
        positions = new Set()
      if (step > 0)
        for (let i = 0; i < count; i++) {
          const start = leading + i * (step + gap)
          positions.add(clean(start))
          positions.add(clean(start + step))
        }
      for (const pos of positions)
        if (pos > 0.001 && pos < size - 0.001 && !custom.has(pos)) lines.push({ axis, pos })
      for (const pos of custom) if (pos >= 0 && pos <= size) lines.push({ axis, pos, custom: true })
    }
    return lines
  }
  function info(d) {
    const s = get(d)
    return {
      options: s,
      pxPerUnit: perUnit(d),
      printWidthMm: d.printWidth || (d.w * 25.4) / 96,
      panels: panels(d),
      lines: guides(d),
    }
  }
  function anchor(box, index = 4) {
    range(index, 0, 8, 'anchor', true)
    return [box.x + (box.w * (index % 3)) / 2, box.y + (box.h * Math.floor(index / 3)) / 2]
  }
  function measure(d, { points, closed = false, unit = get(d).unit }, geometry) {
    if (!Array.isArray(points) || points.length < (closed ? 3 : 2) || points.length > 256)
      throw Error('Use 2–256 measurement points, at least three for area.')
    const u = perUnit(d, unit),
      s = get(d),
      segments = [],
      angles = [],
      coords = points.map((p) => {
        if (Array.isArray(p) && p.length === 2)
          return p.map((v) => range(v, -50000, 50000, 'point coordinates'))
        const o = d.things.find((o) => o.id === (typeof p === 'string' ? p : p?.id))
        if (!o) throw Error('Choose a layer on the current page or enter an [x,y] point.')
        return anchor(geometry.bounds(o), typeof p === 'string' ? 4 : (p.anchor ?? 4))
      })
    let length = 0,
      area = 0
    const n = coords.length
    for (let i = 0; i < n; i++) {
      const a = coords[i],
        b = coords[(i + 1) % n],
        c = coords[(i + n - 1) % n],
        v = diff(b, a)
      if (i + 1 < n || closed) {
        const dx = v[0] / u,
          dy = v[1] / u,
          distance = Math.hypot(dx, dy)
        segments.push({
          from: i,
          to: (i + 1) % n,
          dx,
          dy,
          length: distance,
          bearing: distance ? Math.atan2(dy, dx) / rad : null,
        })
        length += distance
        area += cross(a, b)
      }
      if ((i > 0 && i + 1 < n) || closed) {
        const w = diff(c, a)
        angles.push({
          at: i,
          degrees:
            Math.hypot(...v) * Math.hypot(...w) ? Math.atan2(Math.abs(cross(v, w)), dot(v, w)) / rad : null,
        })
      }
    }
    return {
      unit,
      pxPerUnit: u,
      points: coords,
      nearestGrid: coords.map((p) => gridPoint(s, ...p)),
      segments,
      angles,
      length,
      ...(closed ? { area: Math.abs(area) / (2 * u * u), areaUnit: unit + '²' } : {}),
      convention:
        'Page points and grid points use px. Bearings increase clockwise from right. Angles use the smaller included angle in degrees.',
    }
  }
  function targets(d, geometry, excluded = []) {
    const s = get(d),
      omit = new Set(excluded)
    const result = s.lines ? guides(d).map(({ axis, pos }) => ({ axis, [axis]: pos, w: 0, h: 0 })) : []
    if (s.artboard) result.push({ x: 0, y: 0, w: d.w, h: d.h })
    if (s.objects)
      result.push(
        ...geometry.units(
          d.things.filter(
            (o) => !omit.has(o.id) && !o.hidden && !o.from && !o.to && (s.locked || !o.locked),
          ),
        ),
      )
    return result
  }
  function snapLine(d, box, others, axis, delta, tolerance, point = false) {
    const s = get(d),
      size = axis === 'x' ? 'w' : 'h'
    let best
    const fractions = s.center ? (s.edge ? [0.5, 0, 1] : [0.5]) : s.edge ? [0, 1] : []
    const sources = point ? [0] : fractions
    for (const f of sources) {
      const base = box[axis] + box[size] * f + delta
      const consider = (at, target) => {
        const diff = at - base
        if (Math.abs(diff) <= tolerance && (!best || Math.abs(diff) < Math.abs(best.diff)))
          best = { axis, diff, at, target }
      }
      if (s.lines && axis === 'y' && s.baseline) {
        const k = Math.round((base - s.start) / s.baseline),
          y = s.start + k * s.baseline
        if (k >= 0 && y >= 0 && y <= d.h) consider(y, { axis })
      }
      for (const t of others) {
        if (t.axis) {
          if (t.axis === axis) consider(t[axis], t)
        } else for (const g of fractions) consider(t[axis] + t[size] * g, t)
      }
    }
    return best
  }
  function magnet(d, p, others, scale, smart = true) {
    const s = get(d)
    if (s.gridSnap) return gridPoint(s, ...p)
    return ['x', 'y'].map((axis, i) => {
      const hit =
        smart && snapLine(d, { x: p[0], y: p[1], w: 0, h: 0 }, others, axis, 0, s.tolerance / scale, true)
      return hit ? p[i] + hit.diff : s.pixels ? Math.round(p[i]) : p[i]
    })
  }
  // Restrict gap comparisons to neighbors whose perpendicular extents
  // overlap. Long rows and columns require one sort rather than all pairs.
  function spaceHit(box, others, axis, tolerance) {
    const horiz = axis === 'x',
      size = horiz ? 'w' : 'h',
      other = horiz ? 'y' : 'x',
      extent = horiz ? 'h' : 'w'
    const lo = box[axis],
      hi = lo + box[size],
      floor = box[other],
      ceil = floor + box[extent]
    let best
    const interval = (o) => [o[axis], o[axis] + o[size]]
    const coord = (o) => o[other] + o[extent] * 0.5
    const items = others
      .filter((t) => t.items && t[other] < ceil && t[other] + t[extent] > floor)
      .sort((a, b) => a[axis] - b[axis])
    const consider = (diff, gap, spans) => {
      if (gap <= 0 || Math.abs(diff) > tolerance || (best && Math.abs(best.diff) <= Math.abs(diff))) return
      best = { axis, diff, gap, spans }
    }
    let before, after
    for (let i = 0; i < items.length; i++) {
      const a = items[i],
        b = items[i + 1],
        [start, end] = interval(a)
      if (end <= lo + tolerance && (!before || before.end < end)) before = { item: a, end }
      if (start >= hi - tolerance && !after) after = { item: a, start }
      if (!b) continue
      const [next, last] = interval(b),
        gap = next - end
      if (gap <= 0 || Math.min(a[other] + a[extent], b[other] + b[extent]) <= Math.max(a[other], b[other]))
        continue
      const between = [end, next, (coord(a) + coord(b)) / 2]
      consider(last + gap - lo, gap, [between, [last, last + gap, (coord(b) + coord(box)) / 2]])
      consider(start - gap - hi, gap, [between, [start - gap, start, (coord(a) + coord(box)) / 2]])
    }
    if (before && after && before.item !== after.item) {
      const a = before.end,
        b = after.start,
        gap = (b - a - box[size]) / 2
      consider(a + gap - lo, gap, [
        [a, a + gap, coord(box)],
        [b - gap, b, coord(box)],
      ])
    }
    return best
  }
  function move(
    d,
    source,
    others,
    dx,
    dy,
    scale,
    smart,
    restrict = false,
    method = 'auto',
    index = get(d).anchor,
  ) {
    const s = get(d),
      guides = [],
      horizontal = Math.abs(dx) > Math.abs(dy),
      a = anchor(source, index)
    if (restrict) {
      if (horizontal) dy = 0
      else dx = 0
    }
    const grid = method === 'grid' || (method === 'auto' && s.gridSnap)
    const q = grid ? gridPoint(s, a[0] + dx, a[1] + dy) : null
    const box = { ...source, x: source.x + dx, y: source.y + dy }
    const result = ['x', 'y'].map((axis, i) => {
      if (restrict && (axis === 'x') !== horizontal) return 0
      const v = i ? dy : dx
      if (q) return q[i] - a[i]
      if (method === 'pixels') return Math.round(a[i] + v) - a[i]
      if (smart) {
        const tol = s.tolerance / scale,
          line = snapLine(d, source, others, axis, v, tol)
        const gap = s.distances && spaceHit(box, others, axis, tol)
        const hit = gap && (!line || Math.abs(gap.diff) < Math.abs(line.diff)) ? gap : line
        if (hit) {
          guides.push(hit)
          return v + hit.diff
        }
      }
      return s.pixels ? Math.round(a[i] + v) - a[i] : v
    })
    return { dx: result[0], dy: result[1], guides }
  }
  function size(d, source, others, handle, dx, dy, scale, smart, proportional, geometry) {
    const s = get(d),
      tol = s.tolerance / scale
    const base = geometry.resizedBox(source, handle, dx, dy, proportional)
    const result = { dx, dy, guides: [] }
    if (source.plane) {
      if (s.gridSnap) {
        const [u, v] = [[0, 0], [1, 0], [0, 1], [1, 1], null, [0, 0.5], [1, 0.5], [0.5, 0], [0.5, 1]][
          handle
        ]
        const p = PlaneStudio.projected({ ...source, ...base }, base.w * u, base.h * v)
        const q = gridPoint(s, ...p)
        result.dx += q[0] - p[0]
        result.dy += q[1] - p[1]
      }
      return result
    }
    if (source.rot % 360 || !source.w || !source.h) return result
    const [sx, sy] = [[-1, -1], [1, -1], [-1, 1], [1, 1], null, [-1, 0], [1, 0], [0, -1], [0, 1]][handle]
    const point = [base.x + (base.w * (sx + 1)) / 2, base.y + (base.h * (sy + 1)) / 2]
    const q = s.gridSnap ? gridPoint(s, ...point) : null
    const hits = []
    for (const [axis, i, sign, k] of [
      ['x', 0, sx, 'w'],
      ['y', 1, sy, 'h'],
    ]) {
      if (!sign) continue
      const val = point[i]
      let hit
      if (q) hit = { axis, diff: q[i] - val, at: q[i] }
      else if (smart) {
        hit = snapLine(d, { x: point[0], y: point[1], w: 0, h: 0 }, others, axis, 0, tol, true)
        if (s.sizes)
          for (const t of others) {
            if (!t.items || t[k] <= 0) continue
            const diff = (t[k] - base[k]) * sign
            if (Math.abs(diff) <= tol && (!hit || Math.abs(diff) < Math.abs(hit.diff)))
              hit = { axis, diff, matching: t }
          }
      }
      if (!hit && s.pixels) hit = { axis, diff: Math.round(val) - val, at: Math.round(val) }
      if (hit && base[k] + sign * hit.diff >= 1) hits.push({ ...hit, sign, k })
    }
    const show = (hit, box) => {
      if (hit.matching) {
        const spans = [box, hit.matching].map((o) =>
          hit.axis === 'x' ? [o.x, o.x + o.w, o.y + o.h / 2] : [o.y, o.y + o.h, o.x + o.w / 2],
        )
        result.guides.push({ axis: hit.axis, gap: box[hit.k], spans })
      } else if (!q) result.guides.push(hit)
    }
    if (!hits.length) return result
    if (proportional && sx && sy) {
      hits.sort((a, b) => Math.abs(a.diff / source[a.k]) - Math.abs(b.diff / source[b.k]))
      const hit = hits[0],
        factor = (base[hit.k] + hit.sign * hit.diff) / source[hit.k]
      if (factor < 0.02) return result
      result.dx = sx * (source.w * factor - source.w)
      result.dy = sy * (source.h * factor - source.h)
      show(hit, geometry.resizedBox(source, handle, result.dx, result.dy, true))
    } else {
      for (const h of hits)
        if (h.axis === 'x') result.dx += h.diff
        else result.dy += h.diff
      const box = geometry.resizedBox(source, handle, result.dx, result.dy, false)
      for (const h of hits) show(h, box)
    }
    return result
  }
  function apply(d, items, a, geometry) {
    const s = get(d),
      method = a.method ?? 'grid',
      each = a.each ?? false
    if (!['auto', 'grid', 'smart', 'pixels'].includes(method) || typeof each !== 'boolean')
      throw Error('Choose a snap method and whether to move each layer separately.')
    const others = targets(
      d,
      geometry,
      items.map((o) => o.id),
    )
    for (const batch of each ? items.map((o) => [o]) : [items]) {
      const { dx, dy } = move(
        d,
        geometry.box(batch),
        others,
        range(a.dx ?? 0, -50000, 50000, 'dx'),
        range(a.dy ?? 0, -50000, 50000, 'dy'),
        1,
        true,
        false,
        method,
        a.anchor ?? s.anchor,
      )
      for (const o of batch) {
        o.x += dx
        o.y += dy
      }
    }
    return items
  }

  function dimensions(d, a, geometry, engine) {
    const m = measure(d, a, geometry),
      items = [],
      group = crypto.randomUUID()
    const offset = range(a.offset ?? 0, -5000, 5000, 'offset'),
      fs = range(a.fs ?? 16, 6, 200, 'font size')
    const color = a.color ?? '#393766',
      precision = range(a.precision ?? 2, 0, 6, 'precision', true)
    if (typeof color !== 'string' || !/^#[a-f\d]{6}$/i.test(color))
      throw Error('Choose a six-digit dimension color.')
    if (a.label != null && (typeof a.label !== 'string' || a.label.length > 120 || m.segments.length !== 1))
      throw Error('Use up to 120 characters on a single dimension.')
    const line = (p, q, weight) => items.push(engine.line(...p, ...q, 'line', color, weight))
    const fmt = (v) => String(+v.toFixed(precision))
    const text = (x, y, v, rot) => {
      const o = engine.txt(v, x, y, fs, false, color)
      o.rot = rot
      items.push(o)
    }
    for (const segment of m.segments) {
      const { from, to, bearing, length } = segment
      if (length * m.pxPerUnit < 0.1) throw Error('Separate neighboring points before adding dimensions.')
      const angle = bearing > 90 ? bearing - 180 : bearing <= -90 ? bearing + 180 : bearing
      const normal = rotate(0, -1, angle),
        base = m.points[from],
        end = m.points[to]
      const a1 = sum(base, scaled(normal, offset)),
        b1 = sum(end, scaled(normal, offset))
      line(a1, b1, 1.3)
      for (const [p, q] of [
        [base, a1],
        [end, b1],
      ]) {
        if (Math.abs(offset) > fs * 0.3) line(p, q, 1)
        line(diff(q, scaled(normal, fs * 0.3)), sum(q, scaled(normal, fs * 0.3)), 1.6)
      }
      const center = sum(scaled(sum(a1, b1), 0.5), scaled(normal, (offset < 0 ? -1 : 1) * fs * 0.94))
      if (a.label !== '') text(...center, a.label ?? fmt(length) + ' ' + m.unit, angle)
    }
    if (m.area != null) {
      const center = scaled(m.points.reduce(sum, [0, 0]), 1 / m.points.length)
      text(...center, fmt(m.area) + ' ' + m.areaUnit, 0)
    }
    if (items.length + d.things.length > 1500) throw Error('Use fewer points for the dimension marks.')
    for (const item of items) item.group = group
    return items
  }
  return {
    dimensions,
    defaults,
    get,
    settings,
    guide,
    info,
    basis,
    grids,
    units,
    gridPoint,
    perUnit,
    paths,
    panels,
    guides,
    measure,
    targets,
    snapLine,
    magnet,
    move,
    size,
    apply,
    anchor,
  }
})()
