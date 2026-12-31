// Route coordinates use a chord-local frame. A waypoint [u, v] lies u chord
// lengths along the line and v chord lengths to its local right.
const Routes = (() => {
  const modes = ['straight', 'arc', 'step', 'elbow', 'avoid', 'nodes', 'smooth', 'bezier']
  const tips = ['none', 'arrow', 'open', 'bar', 'dot', 'ring', 'diamond', 'square', 'fork']
  const anchors = ['auto', 'center', 'left', 'right', 'top', 'bottom', 'point']
  const line = (o) => ['line', 'arrow', 'leader'].includes(o?.kind)
  const check = (v, m = 'Check the connector settings.') => {
    if (!v) throw Error(m)
  }
  const range = (v, lo, hi) => {
    check(Number.isFinite(v) && v >= lo && v <= hi, 'Use a connector value from ' + lo + ' to ' + hi + '.')
    return v
  }
  const choice = (v, options) => {
    check(options.includes(v), 'Choose one of ' + options.join(', ') + '.')
    return v
  }
  const pair = (a, lo, hi) => {
    check(Array.isArray(a) && a.length === 2)
    return a.map((v) => range(v, lo, hi))
  }
  const digits = {
    labelSize: [4, 300],
    labelAt: [0, 1],
    labelOffset: [-2000, 2000],
    labelRotation: [-360, 360],
    startPad: [0, 1000],
    endPad: [0, 1000],
    tipScale: [0.2, 6],
    round: [0, 500],
    via: [-2, 3],
    bend: [-3, 3],
    clearance: [0, 500],
  }
  const enums = {
    mode: modes,
    start: tips,
    end: tips,
    startAnchor: anchors,
    endAnchor: anchors,
    axis: ['auto', 'x', 'y'],
    dash: ['solid', 'dash', 'dots', 'dash-dot', 'long'],
    placement: ['horizontal', 'along'],
  }
  const colors = ['labelColor', 'labelPaper']
  const names = [
    ...Object.keys(digits),
    ...Object.keys(enums),
    ...colors,
    'label',
    'startPoint',
    'endPoint',
    'nodes',
    'outline',
    'branch',
  ]
  function validate(r) {
    check(r && typeof r === 'object' && !Array.isArray(r))
    const result = {}
    for (const [k, v] of Object.entries(r)) {
      check(names.includes(k), 'Unknown connector option ' + k.slice(0, 40) + '.')
      if (v == null) continue
      if (Object.hasOwn(digits, k)) result[k] = range(v, ...digits[k])
      if (Object.hasOwn(enums, k)) result[k] = choice(v, enums[k])
      if (k === 'branch') result.branch = BranchArrows.validate(v)
      if (k === 'nodes') {
        check(Array.isArray(v) && v.length <= 64, 'Use up to 64 connector nodes.')
        result.nodes = v.map((p) => pair(p, -250, 250))
      }
      if (k === 'label') {
        check(typeof v === 'string' && v.length <= 200, 'Use a connector label up to 200 characters.')
        result.label = v.replace(/[\n\r]+/g, ' ')
      }
      if (k === 'outline') {
        check(typeof v === 'boolean')
        result.outline = v
      }
      if (colors.includes(k)) {
        check(typeof v === 'string' && (/^#[\da-f]{6}$/i.test(v) || (k === 'labelPaper' && v === 'none')))
        result[k] = v
      }
      if (k === 'startPoint' || k === 'endPoint') result[k] = pair(v, 0, 1)
    }
    for (const k of ['start', 'end'])
      if (result[k + 'Anchor'] === 'point')
        check(result[k + 'Point'], 'Specify the anchor point [x, y] from 0 to 1.')
    return result
  }
  function defaults(o) {
    return {
      mode: o.bend ? 'arc' : 'straight',
      start: o.tip === 'double' ? 'arrow' : 'none',
      end:
        o.kind === 'leader'
          ? 'dot'
          : o.kind === 'arrow'
            ? ['open', 'bar'].includes(o.tip)
              ? o.tip
              : 'arrow'
            : 'none',
      startAnchor: 'auto',
      endAnchor: 'auto',
      startPad: 5,
      endPad: 5,
      tipScale: 1,
      axis: 'auto',
      round: 8,
      via: 0.5,
      clearance: 12,
      bend: o.bend || -0.2,
      nodes: [],
      dash: o.dashed ? 'dash' : 'solid',
      label: '',
      labelAt: 0.5,
      labelOffset: 0,
      labelRotation: 0,
      labelSize: 16,
      labelColor: o.color || '#303451',
      labelPaper: '#ffffff',
      placement: 'horizontal',
      ...o.route,
    }
  }
  const cap = (x, l, h) => Math.max(l, Math.min(x, h))
  const rad = (v) => (v * Math.PI) / 180
  const rotate = (p, a) => [
    p[0] * Math.cos(rad(a)) - p[1] * Math.sin(rad(a)),
    p[0] * Math.sin(rad(a)) + p[1] * Math.cos(rad(a)),
  ]
  const mid = (o) => [o.x + o.w / 2, o.y + o.h / 2]
  const plus = ([x, y], [a, b]) => [x + a, y + b]
  const minus = ([x, y], [a, b]) => [x - a, y - b]
  const times = ([x, y], v) => [x * v, y * v]
  const dist = (a, b) => Math.hypot(...minus(b, a))
  const interpolate = (a, b, t) => plus(a, times(minus(b, a), t))
  const unit = (p) => times(p, 1 / (Math.hypot(...p) || 1))
  const angle = (a, b) => (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI
  const fmt = (p) => p.map((x) => Math.round(x * 1e4) / 1e4).join(' ')
  function ends(o) {
    const c = mid(o),
      v = rotate([o.w * (o.rx ? -0.5 : 0.5), o.h * (o.ry ? -0.5 : 0.5)], o.rot || 0)
    return [minus(c, v), plus(c, v)]
  }
  function endpoints(o, a, b) {
    Object.assign(o, {
      x: Math.min(a[0], b[0]),
      y: Math.min(a[1], b[1]),
      w: Math.abs(b[0] - a[0]),
      h: Math.abs(b[1] - a[1]),
      rx: b[0] < a[0],
      ry: b[1] < a[1],
      rot: 0,
    })
  }
  function along(a, b, p) {
    const [x, y] = minus(b, a),
      [u, v] = minus(p, a),
      s = Math.max(1e-10, x * x + y * y)
    return [(u * x + v * y) / s, (v * x - u * y) / s].map((t) => cap(t, -250, 250))
  }
  function point(a, b, [u, v]) {
    const [x, y] = minus(b, a)
    return plus(a, [u * x - v * y, u * y + v * x])
  }
  function anchor(o, other, side, padding, point, step) {
    const center = mid(o)
    const w = Math.max(0.01, o.w / 2),
      h = Math.max(0.01, o.h / 2),
      rot = o.rot || 0
    const direction = rotate(minus(other, center), -rot)
    const [dx, dy] = o.plane ? PlaneStudio.local(o, direction, true) : direction
    let off
    if (side === 'auto' && step)
      side = Math.abs(dx) / w >= Math.abs(dy) / h ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'top' : 'bottom'
    if (side === 'auto') {
      const scale =
        o.kind === 'ellipse' ? Math.hypot(dx / w, dy / h) : Math.max(Math.abs(dx) / w, Math.abs(dy) / h)
      const length = Math.hypot(...direction)
      const q = scale ? Math.min(0.49, 1 / scale + padding / Math.max(1, length)) : 0
      return plus(center, rotate(times(direction, q), rot))
    }
    if (side === 'point') {
      off = [(point[0] * 2 - 1) * w, (point[1] * 2 - 1) * h]
      const toward = minus([dx, dy], off)
      off = plus(off, times(unit(toward), padding))
    } else
      off = {
        center: [0, 0],
        left: [-w - padding, 0],
        right: [w + padding, 0],
        top: [0, -h - padding],
        bottom: [0, h + padding],
      }[side]
    return plus(center, rotate(o.plane ? PlaneStudio.local(o, off) : off, rot))
  }
  function orthogonal(a, b, r, axis = r.axis) {
    const [x, y] = a,
      [u, v] = b
    const horizontal = axis === 'x' || (axis === 'auto' && Math.abs(u - x) >= Math.abs(v - y))
    const z = horizontal ? x + (u - x) * r.via : y + (v - y) * r.via
    if (r.mode === 'elbow') return [horizontal ? [u, y] : [x, v]]
    return horizontal
      ? [
          [z, y],
          [z, v],
        ]
      : [
          [x, z],
          [u, z],
        ]
  }
  function detour(a, b, r, obstacles) {
    const [x, y] = a,
      [u, v] = b
    const cx = (x + u) / 2,
      cy = (y + v) / 2
    const blocks = obstacles
      .filter(
        (s) =>
          ![a, b].some(([X, Y]) => X >= s.x && X <= s.x + s.w && Y >= s.y && Y <= s.y + s.h) &&
          s.x < Math.max(x, u) + 100 &&
          s.x + s.w > Math.min(x, u) - 100 &&
          s.y < Math.max(y, v) + 100 &&
          s.y + s.h > Math.min(y, v) - 100,
      )
      .sort((p, q) => dist(mid(p), [cx, cy]) - dist(mid(q), [cx, cy]))
      .slice(0, 48)
    if (!blocks.length) return orthogonal(a, b, r)
    const padding = r.clearance
    const dirs = r.axis === 'auto' ? ['x', 'y'] : [r.axis]
    let best,
      cost = Infinity
    function tryRoute(points) {
      let total = 0,
        last = a
      for (const to of [...points, b]) {
        if (dist(last, to) < 0.0001) continue
        total += dist(last, to) + 9
        if (total >= cost) return
        const l = Math.min(last[0], to[0]),
          t = Math.min(last[1], to[1]),
          right = Math.max(last[0], to[0]),
          bottom = Math.max(last[1], to[1])
        for (const s of blocks) {
          if (
            right > s.x - padding + 0.01 &&
            l < s.x + s.w + padding - 0.01 &&
            bottom > s.y - padding + 0.01 &&
            t < s.y + s.h + padding - 0.01
          )
            total += 1e5
        }
        last = to
      }
      if (total < cost) {
        best = points
        cost = total
      }
    }
    for (const dir of dirs) {
      tryRoute(orthogonal(a, b, r, dir))
      tryRoute(orthogonal(a, b, { ...r, mode: 'elbow' }, dir))
      const at = new Set()
      for (const s of blocks)
        for (const edge of [s[dir] - padding, s[dir] + s[dir === 'x' ? 'w' : 'h'] + padding])
          if (!at.has(edge)) {
            at.add(edge)
            tryRoute(
              dir === 'x'
                ? [
                    [edge, y],
                    [edge, v],
                  ]
                : [
                    [x, edge],
                    [u, edge],
                  ],
            )
          }
    }
    return best || orthogonal(a, b, r)
  }
  function update(o, index, items, bounds) {
    if (o.route?.branch) return BranchArrows.update(o, index)
    const r = defaults(o)
    const from = index.get(o.from),
      to = index.get(o.to)
    if (o.from && (!from || line(from))) delete o.from
    if (o.to && (!to || line(to) || o.from === o.to)) delete o.to
    let [a, b] = ends(o)
    const step = ['step', 'elbow', 'avoid'].includes(r.mode)
    const origin = o.from ? mid(from) : a,
      dest = o.to ? mid(to) : b
    if (o.from) a = anchor(from, dest, r.startAnchor, r.startPad, r.startPoint, step)
    if (o.to) b = anchor(to, origin, r.endAnchor, r.endPad, r.endPoint, step)
    if (o.from || o.to) endpoints(o, a, b)
    if (r.mode === 'avoid' && o.route) {
      const blocks = items
        .filter((v) => !v.hidden && !line(v) && v !== from && v !== to && v.w * v.h >= 40)
        .map(bounds)
      const reach = Math.min(dist(a, b) / 5, Math.max(14, r.round + 6, 5 * (o.weight || 3) * r.tipScale))
      const lead = (anchor, p, side) => {
        if (!anchor || side === 'center') return p
        const local = anchor.plane
          ? PlaneStudio.centerOffset(anchor, minus(p, mid(anchor)), true)
          : rotate(minus(p, mid(anchor)), -(anchor.rot || 0))
        const dir =
          Math.abs(local[0]) / (anchor.w || 1) >= Math.abs(local[1]) / (anchor.h || 1)
            ? [Math.sign(local[0]), 0]
            : [0, Math.sign(local[1])]
        const q = plus(
          p,
          anchor.plane
            ? times(unit(PlaneStudio.centerOffset(anchor, dir)), reach)
            : rotate(times(dir, reach), anchor.rot || 0),
        )
        return blocks.some((s) => q[0] > s.x && q[0] < s.x + s.w && q[1] > s.y && q[1] < s.y + s.h) ? p : q
      }
      const left = lead(o.from ? from : null, a, r.startAnchor),
        right = lead(o.to ? to : null, b, r.endAnchor)
      const path = [a, left, ...detour(left, right, r, blocks), right, b],
        clean = []
      for (const p of path) {
        if (clean.length && dist(p, clean.at(-1)) < 0.001) continue
        if (clean.length >= 2) {
          const q = clean.at(-2),
            t = clean.at(-1)
          if (Math.abs(dist(q, t) + dist(t, p) - dist(q, p)) < 0.001) clean.pop()
        }
        clean.push(p)
      }
      o.route.nodes = clean.slice(1, -1).map((p) => along(a, b, p))
    }
  }
  function local(o) {
    return [
      [o.rx ? o.w : 0, o.ry ? o.h : 0],
      [o.rx ? 0 : o.w, o.ry ? 0 : o.h],
    ]
  }
  function world(o, p) {
    const c = [o.w / 2, o.h / 2]
    return plus(mid(o), rotate(minus(p, c), o.rot || 0))
  }
  function trace(o, pair) {
    if (o.route?.branch) return BranchArrows.trace(o, local(o))
    const r = defaults(o),
      [a, b] = pair || local(o)
    const middle =
      r.mode === 'arc'
        ? [point(a, b, [0.5, r.bend])]
        : r.mode === 'bezier'
          ? (r.nodes.length === 2
              ? r.nodes
              : [
                  [0.33, -0.23],
                  [0.67, 0.23],
                ]
            ).map((p) => point(a, b, p))
          : ['elbow', 'step'].includes(r.mode)
            ? orthogonal(a, b, r)
            : ['nodes', 'smooth', 'avoid'].includes(r.mode)
              ? r.nodes.map((p) => point(a, b, p))
              : []
    const controls = [a, ...middle, b]
    const samples = [a]
    const lengths = [0]
    const handles = []
    let d = 'M' + fmt(a)
    const add = (p) => {
      const l = dist(samples.at(-1), p)
      if (l > 1e-6) {
        samples.push(p)
        lengths.push(lengths.at(-1) + l)
      }
    }
    const linear = (p) => {
      d += 'L' + fmt(p)
      add(p)
    }
    const quad = (c, p) => {
      const start = samples.at(-1)
      d += 'Q' + fmt(c) + ' ' + fmt(p)
      for (let j = 1; j <= 20; j++) {
        const t = j / 20
        add(interpolate(interpolate(start, c, t), interpolate(c, p, t), t))
      }
    }
    const curve = (c1, c2, p) => {
      const start = samples.at(-1)
      d += 'C' + fmt(c1) + ' ' + fmt(c2) + ' ' + fmt(p)
      for (let j = 1; j <= 20; j++) {
        const t = j / 20
        const v = interpolate(c1, c2, t)
        add(
          interpolate(
            interpolate(interpolate(start, c1, t), v, t),
            interpolate(v, interpolate(c2, p, t), t),
            t,
          ),
        )
      }
    }
    if (r.mode === 'bezier') {
      curve(middle[0], middle[1], b)
      middle.forEach((p, index) => handles.push({ type: 'control', index, p }))
    } else if (r.mode === 'arc') {
      quad(middle[0], b)
      handles.push({
        type: 'arc',
        p: interpolate(interpolate(a, middle[0], 0.5), interpolate(middle[0], b, 0.5), 0.5),
      })
    } else {
      const round = ['nodes', 'avoid', 'step', 'elbow'].includes(r.mode) ? r.round : 0
      for (let i = 1; i < controls.length; i++) {
        const prev = controls[i - 1],
          p = controls[i],
          next = controls[i + 1]
        const begin = lengths.length - 1
        if (r.mode === 'smooth') {
          const u = controls[i - 2] || prev,
            v = next || p
          curve(plus(prev, times(minus(p, u), 1 / 6)), minus(p, times(minus(v, prev), 1 / 6)), p)
        } else if (round && next) {
          const q = Math.min(round, dist(prev, p) / 2, dist(next, p) / 2)
          if (q > 0.01) {
            linear(plus(p, times(unit(minus(prev, p)), q)))
            quad(p, plus(p, times(unit(minus(next, p)), q)))
          } else linear(p)
        } else linear(p)
        if (dist(prev, p) > 10 && middle.length < 64)
          handles.push({
            type: 'insert',
            index: i - 1,
            p:
              r.mode === 'smooth'
                ? samples[Math.floor((begin + samples.length - 1) / 2)]
                : interpolate(prev, p, 0.5),
          })
        if (next) handles.push({ type: 'node', index: i - 1, p })
      }
    }
    if (samples.length < 2) {
      samples.push(b)
      lengths.push(dist(a, b))
    }
    function at(t) {
      const target = lengths.at(-1) * t
      let i = 1
      while (i < samples.length - 1 && lengths[i] < target) i++
      const start = samples[i - 1],
        end = samples[i]
      const f = cap((target - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1), 0, 1)
      const tangent = angle(start, end)
      return { p: interpolate(start, end, f), tangent, start, end }
    }
    const info = at(r.labelAt)
    const theta = info.tangent
    const labelPos = plus(info.p, rotate([0, r.labelOffset], theta))
    const tilt =
      r.labelRotation + (r.placement === 'along' ? theta + (Math.abs(theta) > 90 ? 180 : 0) : -(o.rot || 0))
    const label = {
      p: labelPos,
      tilt,
      w:
        Array.from(r.label).reduce(
          (s, c) => s + (/[il.,’ ]/.test(c) ? 0.31 : /[MW%]/.test(c) ? 0.91 : 0.6),
          0,
        ) *
          r.labelSize +
        r.labelSize * 0.75,
      h: r.labelSize * 1.41,
    }
    return { r, d, a, b, middle, controls, samples, lengths, handles, at, label }
  }
  function bounds(o) {
    const g = trace(o)
    const pts = []
    for (const { samples, label, r } of g.parts || [g]) {
      for (const p of samples) pts.push(world(o, p))
      if (r.label)
        for (const x of [-0.5, 0.5])
          for (const y of [-0.5, 0.5])
            pts.push(world(o, plus(label.p, rotate([x * label.w, y * label.h], label.tilt))))
    }
    const xs = pts.map((p) => p[0]),
      ys = pts.map((p) => p[1])
    const x = Math.min(...xs),
      y = Math.min(...ys)
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
  }
  function project(o, pos, part) {
    const { samples, lengths } = part || trace(o),
      pt = plus([o.w / 2, o.h / 2], rotate(minus(pos, mid(o)), -(o.rot || 0)))
    let best
    for (let i = 1; i < samples.length; i++) {
      const a = samples[i - 1],
        b = samples[i],
        local = along(a, b, pt),
        t = cap(local[0], 0, 1),
        len = dist(a, b)
      const distance = dist(pt, interpolate(a, b, t))
      if (!best || best.distance > distance)
        best = {
          distance,
          labelAt: (lengths[i - 1] + t * len) / (lengths.at(-1) || 1),
          labelOffset: cap(local[1] * len, -2000, 2000),
        }
    }
    return best
  }
  function draw(o, edit, source) {
    const data = source || trace(o)
    if (data.parts) {
      if (o.drawProgress == null) return data.parts.map((g) => draw(g.object, edit, g)).join('')
      const trunk = data.parts[0]
      const stem = trunk.lengths.at(-1)
      const reach = Math.max(0, ...data.parts.slice(1).map((g) => g.lengths.at(-1) + dist(trunk.b, g.a)))
      const target = o.drawProgress * (stem + reach)
      return data.parts
        .map((g, i) => {
          const local = target - (i ? stem + dist(trunk.b, g.a) : 0)
          if (local <= 0) return ''
          const size = g.lengths.at(-1)
          return draw({ ...g.object, drawProgress: local < size ? local / size : undefined }, edit, g)
        })
        .join('')
    }
    const { r, a, samples, label } = data
    let { d, b } = data
    let tangent
    if (o.drawProgress != null) {
      const cut = data.at(o.drawProgress)
      b = cut.p
      tangent = cut.tangent
      const length = data.lengths.at(-1) * o.drawProgress
      const keep = samples.filter((_, i) => data.lengths[i] < length)
      d = 'M' + [...keep, b].map(fmt).join('L')
    }
    const c = o.color || '#39445e',
      w = o.weight || 3,
      t = w * r.tipScale
    const marker = (type, pos, theta) => {
      if (type === 'none') return ''
      const shape = {
        arrow: '<path d="M0 0L-5 -2.35V2.35Z" fill="' + c + '" stroke="none"/>',
        open: '<path d="M-4 -2L0 0L-4 2" fill="none"/>',
        bar: '<path d="M0 -3V3"/>',
        dot: '<circle r="1.75" fill="' + c + '" stroke="none"/>',
        ring: '<circle r="1.8" fill="white"/>',
        diamond: '<path d="M0 0L-3 -2L-6 0L-3 2Z" fill="' + c + '" stroke="none"/>',
        square: '<rect x="-1.7" y="-1.7" width="3.4" height="3.4" fill="' + c + '" stroke="none"/>',
        fork: '<path d="M0 -2.5L-4 0L0 2.5M-4 0H0" fill="none"/>',
      }[type]
      return (
        '<g transform="translate(' +
        fmt(pos) +
        ') rotate(' +
        theta +
        ') scale(' +
        t +
        ')" stroke="' +
        c +
        '" stroke-linecap="round" stroke-linejoin="round" stroke-width="1">' +
        shape +
        '</g>'
      )
    }
    const segments = { dash: [3, 2], dots: [0.01, 2.4], 'dash-dot': [4, 2, 0.01, 2], long: [7, 3] }[r.dash]
    const stroke = (color, weight, style = '') =>
      '<path d="' +
      d +
      '" stroke="' +
      color +
      '" stroke-width="' +
      weight +
      '" stroke-linecap="round" stroke-linejoin="round" fill="none" ' +
      style +
      '/>'
    let result = stroke(
      c,
      w,
      segments ? 'stroke-dasharray="' + segments.map((n) => n * w).join(' ') + '"' : '',
    )
    const start = angle(samples[Math.min(1, samples.length - 1)], a),
      end = tangent ?? angle(samples.at(-2), b)
    result += marker(r.start, a, start) + marker(r.end, b, end)
    if (edit) result += stroke('transparent', Math.max(14, w), 'pointer-events="stroke"')
    if (r.label && (o.drawProgress == null || r.labelAt <= o.drawProgress)) {
      result +=
        '<g transform="translate(' +
        fmt(label.p) +
        ') rotate(' +
        label.tilt +
        ')"' +
        (edit
          ? ' data-route-label="' +
            (data.arm == null ? 'label' : 'armLabel:' + data.arm) +
            '" style="cursor:move"'
          : '') +
        '>' +
        (r.labelPaper === 'none'
          ? ''
          : '<rect x="' +
            -label.w / 2 +
            '" y="' +
            -label.h / 2 +
            '" width="' +
            label.w +
            '" height="' +
            label.h +
            '" rx="' +
            r.labelSize * 0.2 +
            '" fill="' +
            r.labelPaper +
            '" ' +
            (r.outline ? 'stroke="' + c + '"' : '') +
            '/>') +
        '<text text-anchor="middle" y="' +
        r.labelSize * 0.34 +
        '" font-size="' +
        r.labelSize +
        '" font-family="Arial,sans-serif" fill="' +
        r.labelColor +
        '">' +
        r.label.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;') +
        '</text></g>'
    }
    return result
  }
  return {
    validate,
    defaults,
    trace,
    world,
    bounds,
    project,
    draw,
    line,
    modes,
    tips,
    anchors,
    names,
    ends,
    anchor,
    endpoints,
    along,
    update,
    detour,
    point,
  }
})()
