// A branching connector is one editable layer. Arm positions use the same
// along/perpendicular coordinates as ordinary route waypoints. Resolved
// positions survive detaching a target or copying only the connector.
const BranchArrows = (() => {
  const R = Routes
  const styles = { curve: 'Curved', tree: 'Tree', fork: 'Angled', fan: 'Straight', bracket: 'Bracket' }
  const axes = { auto: 'Automatic', x: 'Horizontal', y: 'Vertical', direct: 'Toward center' }
  const assert = (v, t = 'Check the branching arrow settings.') => {
    if (!v) throw Error(t)
  }
  const range = (v, lo, hi) => {
    assert(Number.isFinite(v) && v >= lo && v <= hi, 'Use a value between ' + lo + ' and ' + hi + '.')
    return v
  }
  const keys = (v, fields) => {
    assert(v && typeof v === 'object' && !Array.isArray(v))
    for (const k of Object.keys(v))
      assert(fields.includes(k), 'Unknown branch setting ' + k.slice(0, 40) + '.')
  }
  const number = (x) => Math.round(x * 1e8) / 1e8
  const mid = (o) => [o.x + o.w / 2, o.y + o.h / 2]
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
  const average = (list) =>
    list.reduce((v, p) => [v[0] + p[0] / list.length, v[1] + p[1] / list.length], [0, 0])
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
  const free = (f, i) => [1, (i / (f.arms.length - 1) - 0.5) * f.span]
  const armKeys = ['at', 'target', 'anchor', 'tip', 'label', 'color', 'labelAt', 'labelOffset', 'dash']
  const names = ['style', 'axis', 'arms', 'span', 'split', 'tension']
  const fields = [
    'start',
    'end',
    'startAnchor',
    'startPoint',
    'startPad',
    'endPad',
    'tipScale',
    'round',
    'dash',
    'label',
    'labelAt',
    'labelOffset',
    'labelSize',
    'labelColor',
    'labelPaper',
    'placement',
    'outline',
    'labelRotation',
  ]
  function arm(v) {
    keys(v, armKeys)
    const result = {}
    if (v.target != null) {
      assert(
        typeof v.target === 'string' && /^[\w-]{1,80}$/.test(v.target),
        'Choose a valid branch target.',
      )
      result.target = v.target
    }
    if (v.anchor != null) {
      assert(R.anchors.includes(v.anchor) && v.anchor !== 'point', 'Choose an edge, auto or center.')
      result.anchor = v.anchor
    }
    if (v.at != null) {
      assert(Array.isArray(v.at) && v.at.length === 2, 'Use [along, across] for an endpoint.')
      result.at = v.at.map((n) => range(n, -250, 250))
    }
    const a = R.validate({
      end: v.tip,
      dash: v.dash,
      label: v.label,
      labelAt: v.labelAt,
      labelOffset: v.labelOffset,
      labelColor: v.color,
    })
    const { end, labelColor, ...extra } = a
    return {
      ...result,
      ...extra,
      ...(labelColor ? { color: labelColor } : {}),
      ...(end ? { tip: end } : {}),
    }
  }
  function validate(settings) {
    keys(settings, names)
    const {
      style = 'curve',
      axis = 'auto',
      split = 0.34,
      span = 0.8,
      tension = 0.46,
      arms = [{}, {}, {}],
    } = settings
    assert(Object.hasOwn(styles, style) && Object.hasOwn(axes, axis))
    assert(Array.isArray(arms) && arms.length >= 2 && arms.length <= 32, 'Use 2 to 32 branches.')
    return {
      style,
      axis,
      split: range(split, 0.01, 0.99),
      span: range(span, 0.01, 12),
      tension: range(tension, 0, 1),
      arms: arms.map(arm),
    }
  }
  function count(f, n) {
    assert(Number.isInteger(n) && n >= 2 && n <= 32, 'Choose 2 to 32 branches.')
    return { ...f, arms: Array.from({ length: n }, (_, i) => f.arms?.[i] || {}) }
  }
  function remap(o, ids, keep = false) {
    const f = o.route?.branch
    if (!f) return
    const arms = f.arms.map((v) => {
      if (!v.target) return v
      if (ids.has(v.target)) return { ...v, target: ids.get(v.target) }
      if (keep) return v
      const { target, ...rest } = v
      return rest
    })
    o.route = { ...o.route, branch: { ...f, arms } }
  }
  function detach(o) {
    delete o.from
    delete o.to
    if (o.route?.branch) remap(o, new Map())
  }
  const linked = (o) => !!(o.from || o.to || o.route?.branch?.arms.some((v) => v.target))
  function update(o, index) {
    const r = R.defaults(o),
      f = r.branch
    delete o.to
    let root = index.get(o.from)
    if (!root || R.line(root)) {
      delete o.from
      root = null
    }
    const arms = f.arms.map((v) => {
      if (!v.target) return v
      const t = index.get(v.target)
      if (t && !R.line(t) && v.target !== o.from) return v
      const { target, ...rest } = v
      return rest
    })
    const fixed = arms.every((v) => v.target)
    let [a, b] = R.ends(o)
    const origin = root ? mid(root) : a
    const destination = fixed ? average(arms.map((v) => mid(index.get(v.target)))) : b
    const horizontal =
      f.axis === 'x' ||
      (f.axis === 'auto' && Math.abs(destination[0] - origin[0]) >= Math.abs(destination[1] - origin[1]))
    const along = horizontal ? 0 : 1,
      across = 1 - along
    const direction = Math.sign(destination[along] - origin[along]) || 1
    const facing = (first) =>
      f.axis === 'direct'
        ? 'auto'
        : horizontal
          ? first === (direction === 1)
            ? 'right'
            : 'left'
          : first === (direction === 1)
            ? 'bottom'
            : 'top'
    if (root)
      a = R.anchor(
        root,
        destination,
        r.startAnchor === 'auto' && fixed ? facing(true) : r.startAnchor,
        r.startPad,
        r.startPoint,
        true,
      )
    const attached = arms.map((v) => {
      if (!v.target) return null
      const obj = index.get(v.target)
      const side = (v.anchor || 'auto') === 'auto' && fixed ? facing(false) : v.anchor || 'auto'
      return R.anchor(obj, origin, side, r.endPad, null, true)
    })
    if (fixed) {
      b = average(attached)
      if (f.axis !== 'direct') {
        b[across] = a[across]
        if ((b[along] - a[along]) * direction < 4) b[along] = a[along] + direction * 4
      }
    }
    if ((fixed || root || attached.some(Boolean)) && dist(a, b) < 4) b = [a[0] + 4, a[1]]
    if (fixed || root || (attached.some(Boolean) && Math.hypot(o.w, o.h) < 4)) R.endpoints(o, a, b)
    o.route = {
      ...o.route,
      branch: {
        ...f,
        arms: arms.map((v, i) => (attached[i] ? { ...v, at: R.along(a, b, attached[i]).map(number) } : v)),
      },
    }
  }
  function trace(o, [a, b]) {
    const { branch: f, ...r } = R.defaults(o)
    const z = f.split
    const pivot = R.point(a, b, [z, 0])
    const opts = f.arms.map((v, i) => v.at || free(f, i))
    const parts = []
    function part(p, q, style, c, index) {
      const layer = { ...o, color: c || o.color, route: { ...r, mode: 'straight', nodes: [], ...style } }
      const g = R.trace(layer, [p, q])
      parts.push({ ...g, object: layer, arm: index })
    }
    part(a, pivot, { end: 'none' })
    for (const [i, v] of f.arms.entries()) {
      const [u, k] = opts[i]
      const q = R.point(a, b, [u, k])
      let p = pivot,
        controls = [],
        mode = 'straight',
        round = r.round
      if (f.style === 'tree' || f.style === 'bracket') {
        // Split each half of a shared rail between adjacent outlets. This
        // avoids stacking colored or dashed strokes on top of each other.
        const sign = Math.sign(k)
        const same = opts.map((t) => t[1]).filter((h) => Math.sign(h) === sign)
        const prior =
          sign * Math.max(0, ...same.filter((h) => Math.abs(h) < Math.abs(k) - 1e-8).map(Math.abs))
        const outer = !same.some((h) => Math.abs(h) > Math.abs(k) + 1e-8)
        p = R.point(a, b, [z, prior])
        if (!outer || f.style === 'bracket') round = 0
        if (Math.abs(prior - k) > 1e-7) controls = [[z, k]]
        mode = 'nodes'
      } else if (f.style === 'curve') {
        mode = 'bezier'
        const h = (u - z) * f.tension
        controls = [
          [z + h, 0],
          [u - h, k],
        ]
      } else if (f.style === 'fork') {
        mode = 'nodes'
        const h = Math.min(Math.abs(u - z) * (0.15 + 0.8 * f.tension), Math.abs(k)) * Math.sign(u - z)
        if (Math.abs(h) > 1e-7) controls = [[z + h, k]]
      }
      if (dist(p, q) < 1e-4) mode = 'straight'
      const nodes = controls.map((pt) => R.along(p, q, R.point(a, b, pt)))
      part(
        p,
        q,
        {
          start: 'none',
          end: v.tip ?? r.end,
          mode,
          nodes,
          round,
          dash: v.dash ?? r.dash,
          label: v.label || '',
          labelAt: v.labelAt ?? 0.57,
          labelOffset: v.labelOffset ?? 0,
        },
        v.color,
        i,
      )
    }
    return {
      ...parts[0],
      a,
      b,
      pivot,
      parts,
      object: o,
      r: { ...r, branch: f },
      d: parts.map((g) => g.d).join(''),
    }
  }
  function worldInfo(o) {
    assert(o?.route?.branch, 'Select a branching arrow.')
    const g = R.trace(o),
      map = (p) => R.world(o, p).map(number)
    return {
      id: o.id,
      root: o.from || null,
      start: map(g.a),
      end: map(g.b),
      junction: map(g.pivot),
      style: g.r.branch.style,
      axis: g.r.branch.axis,
      stroke: o.color,
      weight: o.weight,
      route: o.route,
      branches: g.parts.slice(1).map((t, index) => ({
        index,
        target: g.r.branch.arms[index].target || null,
        tip: t.r.end,
        color: t.object.color,
        point: map(t.b),
        label: t.r.label,
        labelPosition: map(t.label.p),
      })),
    }
  }
  function release(d, o, engine) {
    const g = R.trace(o)
    const segments = g.parts.map((t, i) => {
      const [a, b] = [t.a, t.b].map((p) => R.world(o, p))
      const output = engine.line(...a, ...b, 'arrow', t.object.color, o.weight)
      const { id, route, rx, ry, rot, flip, flipY, ...rest } = o
      const q = {
        ...output,
        ...rest,
        id: output.id,
        x: output.x,
        y: output.y,
        w: output.w,
        h: output.h,
        kind: 'arrow',
        color: t.object.color,
        rot: 0,
        layerName: i ? 'Branch ' + i : 'Trunk',
        route: { ...t.object.route },
      }
      delete q.from
      delete q.to
      delete q.symbol
      delete q.pins
      // Baking rotation may cross the 90° threshold used to keep labels upright.
      if (q.route.label && q.route.placement === 'along') {
        const shift = t.label.tilt + (o.rot || 0) - R.trace(q).label.tilt
        q.route.labelRotation = (q.route.labelRotation + shift) % 360
      }
      if (i === 0) q.id = id
      return q
    })
    d.things.splice(d.things.indexOf(o), 1, ...segments)
    return segments
  }
  const guide = () => ({
    styles,
    axes,
    markers: R.tips,
    settings: names,
    route: fields,
    perBranch: armKeys,
    usage:
      'Use edit_figure with op branch. Insert from [x,y] start and end (center of the outlets), or use root and targets with layer IDs. The first of 3 to 33 selected objects can act as root. Use action update with values, count, root, route or arms. Use action arm with a zero-based index and values. Use null to remove an override, target or root. Use detach to unpin all ends, distribute to reset free ends, reverse to switch the shared tips, release to separate the lines.',
    units:
      'split is the fork position (0.01 to 0.99). span is total spread divided by length (0.01 to 12). tension is 0 to 1. Each arm at is [along, perpendicular] relative to the start–end vector. A target takes precedence. Give route.end the shared branch tip and route.start the trunk tip. Set round in route for the corner radius.',
    examples: [
      {
        op: 'branch',
        options: {
          count: 4,
          start: [180, 250],
          end: [510, 250],
          values: { style: 'tree', span: 0.72, split: 0.45 },
          route: { round: 20 },
        },
      },
      {
        op: 'branch',
        options: { root: 'A', targets: ['B', 'C', 'D'], route: { start: 'arrow', end: 'none' } },
      },
      {
        op: 'branch',
        options: { action: 'arm', index: 0, values: { label: 'Output', tip: 'bar', color: '#b95435' } },
      },
    ],
  })
  return {
    styles,
    axes,
    validate,
    arm,
    count,
    remap,
    detach,
    linked,
    update,
    trace,
    worldInfo,
    release,
    guide,
    fields,
    free,
  }
})()
