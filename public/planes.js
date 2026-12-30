// Orthographic and oblique views retain the native object box. The two
// projected unit vectors also drive hit testing, resizing and the active grid.
const PlaneStudio = (() => {
  const systems = {
    iso: 'Isometric',
    dimetric: 'Dimetric · 2:1',
    military: 'Military',
    cabinet: 'Cabinet',
    cavalier: 'Cavalier',
    axon: 'Axonometric',
    custom: 'Custom axes',
  }
  const faces = { top: 'Top', left: 'Left', right: 'Right' }
  const defaults = {
    system: 'iso',
    face: 'top',
    left: 30,
    right: 30,
    lengthX: 100,
    lengthY: 100,
    lengthZ: 100,
    turn: 0,
    spin: 0,
    scale: 100,
    depth: 0,
    light: 35,
    contrast: 32,
    side: 'auto',
    mirrorX: false,
    mirrorY: false,
  }
  const types = ['icon', 'image', 'rect', 'ellipse', 'path', 'chart', 'diagram', 'table', 'text']
  const actions = ['project', 'flat', 'stack', 'shift', 'grid', 'stop']
  const optionKeys = 'action values layout gap align dx dy dz applyGrid draw snap visible spacing'
  const contours = new Set(['rect', 'ellipse', 'path'])
  const valid = (o) => !!o && types.includes(o.kind) && !o.inset
  const solid = (o) => contours.has(o?.kind) && !o.noFill
  const demand = (v, message) => {
    if (!v) throw Error(message)
  }
  function num(v, min, max, label) {
    demand(
      Number.isFinite(v) && v >= min && v <= max,
      'Choose ' + label + ' between ' + min + ' and ' + max + '.',
    )
    return v
  }
  const rad = (a) => (a * Math.PI) / 180
  const cos = (a) => Math.cos(rad(a)),
    sin = (a) => Math.sin(rad(a))
  const add = (a, b) => [a[0] + b[0], a[1] + b[1]],
    sub = (a, b) => [a[0] - b[0], a[1] - b[1]],
    times = (a, t) => [a[0] * t, a[1] * t]
  const rotate = (a, t) => [a[0] * cos(t) - a[1] * sin(t), a[0] * sin(t) + a[1] * cos(t)]
  const clean = (n) => (Math.abs(n) < 1e-10 ? 0 : +n.toFixed(10))
  const center = (o) => [o.x + o.w / 2, o.y + o.h / 2]
  const mat = (u, v) => [...u, ...v].map(clean)
  const mul = (m, [x, y]) => [x * m[0] + y * m[2], x * m[1] + y * m[3]]
  const invert = ([a, b, c, d]) => [d, -b, -c, a].map((v) => v / (a * d - b * c))
  function settings(value = {}, stored = false) {
    demand(
      value &&
        typeof value === 'object' &&
        !Array.isArray(value) &&
        Object.keys(value).every((k) => Object.hasOwn(defaults, k) || (stored && k === 'sourceAngle')),
      'Choose listed plane settings.',
    )
    const s = { ...defaults, ...value }
    demand(
      Object.hasOwn(systems, s.system) &&
        typeof s.system === 'string' &&
        Object.hasOwn(faces, s.face) &&
        typeof s.face === 'string',
      'Choose a projection and a plane.',
    )
    for (const k of ['left', 'right']) num(s[k], 0, 78, k + ' slope')
    demand(s.left + s.right >= 12, 'Separate the two axes by at least 12°.')
    for (const k of ['lengthX', 'lengthY', 'lengthZ']) num(s[k], 20, 300, 'axis scale (%)')
    for (const k of ['spin', 'turn', 'light']) num(s[k], -360, 360, k + ' angle')
    num(s.scale, 5, 500, 'overall scale (%)')
    num(s.depth, 0, 5000, 'depth')
    num(s.contrast, 0, 100, 'shading')
    demand(
      s.side === 'auto' || (typeof s.side === 'string' && /^#[a-f\d]{6}$/i.test(s.side)),
      'Choose a side color or auto.',
    )
    demand(
      typeof s.mirrorX === 'boolean' && typeof s.mirrorY === 'boolean',
      'Choose whether to flip each axis.',
    )
    if (stored) s.sourceAngle = num(s.sourceAngle ?? 0, -36000, 36000, 'original angle')
    return s
  }
  const pairs = (s) => {
    const root = Math.sqrt(0.5)
    switch (s.system) {
      case 'dimetric':
        return [
          [1, 0.5],
          [1, -0.5],
          [0, 1],
        ]
      case 'military':
        return [
          [root, root],
          [root, -root],
          [0, 1],
        ]
      case 'cabinet':
        return [
          [1, 0],
          [root / 2, -root / 2],
          [0, 1],
        ]
      case 'cavalier':
        return [
          [1, 0],
          [root, -root],
          [0, 1],
        ]
      case 'axon':
        return [
          [1, 0.35],
          [1, -0.65],
          [0, 1],
        ]
      case 'custom':
        return [
          times([cos(s.left), sin(s.left)], s.lengthX / 100),
          times([cos(s.right), -sin(s.right)], s.lengthY / 100),
          [0, s.lengthZ / 100],
        ]
      default:
        return [
          [Math.sqrt(3) / 2, 0.5],
          [Math.sqrt(3) / 2, -0.5],
          [0, 1],
        ]
    }
  }
  // The third vector moves away from the visible face. All face bases have
  // positive determinant before optional reflection in their local coordinates.
  function axes(s) {
    const [x, y, z] = pairs(s).map((v) => times(rotate(v, s.turn), s.scale / 100))
    let [u, v, n] = s.face === 'top' ? [y, x, z] : s.face === 'left' ? [x, z, y] : [y, z, times(x, -1)]
    const front = mat(u, v)
    u = mul(front, rotate([s.mirrorX ? -1 : 1, 0], s.spin))
    v = mul(front, rotate([0, s.mirrorY ? -1 : 1], s.spin))
    return { u, v, n, x, y, z }
  }
  function matrix(s) {
    const { u, v } = axes(s),
      m = mat(u, v)
    if (!s.sourceAngle) return m
    return mat(mul(m, rotate([1, 0], s.sourceAngle)), mul(m, rotate([0, 1], s.sourceAngle)))
  }
  function affine(o, page = false) {
    const m = matrix(o.plane),
      c = page ? center(o) : [o.w / 2, o.h / 2]
    return [...m, ...sub(c, mul(m, c)).map(clean)]
  }
  const transform = (o) => (o.plane ? ' matrix(' + affine(o).join(' ') + ')' : '')
  const css = (o) => (o.plane ? ' matrix(' + affine(o).join(',') + ')' : '')
  function local(o, v, reverse = false) {
    if (!o.plane) return v
    const m = matrix(o.plane)
    return mul(reverse ? invert(m) : m, v)
  }
  function centerOffset(o, delta, reverse = false) {
    return reverse ? local(o, rotate(delta, -(o.rot || 0)), true) : rotate(local(o, delta), o.rot || 0)
  }
  function projected(o, x, y) {
    return add(center(o), centerOffset(o, [x - o.w / 2, y - o.h / 2]))
  }
  function depth(o) {
    return o.plane?.depth && solid(o) ? rotate(times(axes(o.plane).n, o.plane.depth), o.rot || 0) : [0, 0]
  }
  function corners(o, back = true) {
    const list = [
      [0, 0],
      [o.w, 0],
      [o.w, o.h],
      [0, o.h],
    ].map(([x, y]) => projected(o, x, y))
    const shift = depth(o)
    return back && (shift[0] || shift[1]) ? list.concat(list.map((p) => add(p, shift))) : list
  }
  function properties(o) {
    if (!o.plane) return {}
    const { sourceAngle, ...values } = o.plane
    return values
  }
  function inspect(o) {
    if (!o.plane) return null
    const points = corners(o),
      xs = points.map((v) => v[0]),
      ys = points.map((v) => v[1])
    return {
      values: properties(o),
      sourceAngle: o.plane.sourceAngle,
      corners: points.slice(0, 4).map((pt) => pt.map(clean)),
      depth: depth(o).map(clean),
      bounds: {
        x: Math.min(...xs),
        y: Math.min(...ys),
        w: Math.max(...xs) - Math.min(...xs),
        h: Math.max(...ys) - Math.min(...ys),
      },
    }
  }
  function attach(o, s) {
    demand(
      valid(o),
      'Choose an icon, photo, text frame, chart, diagram, rectangle, ellipse or curve. Connectors stay on the page.',
    )
    const sourceAngle = o.plane?.sourceAngle ?? (o.rot || 0)
    if (!o.plane) o.rot = 0
    o.plane = { ...s, depth: solid(o) ? s.depth : 0, sourceAngle }
  }
  function drawing(d) {
    if (d.drafting?.grid !== 'plane' || !d.drafting.drawOnPlane) return null
    const base = d.drafting.activePlane
    return d.drafting.angle && base ? { ...base, turn: (base.turn + d.drafting.angle) % 360 } : base
  }
  function place(d, list) {
    const s = drawing(d)
    if (s && list.length === 1 && valid(list[0]) && !list[0].plane) attach(list[0], s)
    return list
  }
  function frame(d, a, b) {
    const s = drawing(d)
    if (!s) return null
    const m = matrix(s),
      diagonal = mul(invert(m), sub(b, a))
    const mid = times(add(a, b), 0.5)
    const [w, h] = diagonal.map(Math.abs)
    return [mid[0] - w / 2, mid[1] - h / 2, mid[0] + w / 2, mid[1] + h / 2]
  }
  function grid(d, s, a) {
    d.drafting = Drafting.settings({
      ...d.drafting,
      grid: 'plane',
      visible: a.visible ?? true,
      gridSnap: a.snap ?? true,
      activePlane: s,
      drawOnPlane: a.draw ?? false,
      angle: 0,
      ...(a.spacing != null ? { spacing: a.spacing } : {}),
    })
  }
  const mean = (list) => times(list.map(center).reduce(add, [0, 0]), 1 / list.length)
  function edit(d, list, opts = {}) {
    const { action = 'project', values = {}, layout = 'together' } = opts
    demand(
      actions.includes(action) && ['together', 'each'].includes(layout),
      'Choose a projection action and layout.',
    )
    for (const key of ['applyGrid', 'snap', 'visible', 'draw', 'align'])
      if (opts[key] != null) demand(typeof opts[key] === 'boolean', 'Choose whether to use ' + key + '.')
    if (action === 'stop') {
      d.drafting = Drafting.settings({ ...d.drafting, drawOnPlane: false })
      return list
    }
    demand(
      values && typeof values === 'object' && !Array.isArray(values),
      'Supply a plane settings object.',
    )
    const first = list.find((o) => o.plane)
    const s = settings({
      ...(first ? properties(first) : d.drafting?.grid === 'plane' ? d.drafting.activePlane : null),
      ...values,
    })
    if (action === 'grid') {
      grid(d, s, opts)
      return list
    }
    demand(list.length, 'Select the layers to project.')
    demand(
      list.every((o) => !o.locked),
      'Unlock the selected layers first.',
    )
    if (action === 'shift') {
      const x = num(opts.dx ?? 0, -50000, 50000, 'X'),
        y = num(opts.dy ?? 0, -50000, 50000, 'Y'),
        z = num(opts.dz ?? 0, -50000, 50000, 'depth')
      for (const o of list) {
        const { u, v, n } = axes(settings({ ...(o.plane ? properties(o) : s), ...values }))
        const [a, b] = rotate(add(add(times(u, x), times(v, y)), times(n, z)), o.rot || 0)
        o.x += a
        o.y += b
      }
      return list
    }
    demand(action !== 'stack' || list.length > 1, 'Choose at least two layers for a stack.')
    demand(action !== 'flat' || first, 'Select a layer that is already on a plane.')
    demand(
      action === 'flat' || list.every(valid),
      'Choose shapes, curves, icons, images, text, diagrams or charts. Leave connectors on the page.',
    )
    const stack = action === 'stack',
      gap = num(opts.gap ?? 32, -5000, 5000, 'distance between layers')
    const common = mean(list),
      base = first ? matrix(properties(first)) : null,
      frame = matrix(s)
    const uniform =
      first &&
      list.every(
        (o) =>
          o.plane &&
          o.rot === first.rot &&
          matrix(properties(o)).every((v, i) => Math.abs(v - base[i]) < 1e-8),
      )
    const outer = uniform ? first.rot || 0 : 0
    const offset = stack ? rotate(times(axes(s).n, gap), outer) : null
    for (const [i, o] of list.entries()) {
      let delta = sub(center(o), common)
      if (layout === 'together') {
        if (uniform) delta = mul(invert(base), rotate(delta, -outer))
        if (action !== 'flat') {
          delta = mul(frame, delta)
        }
        if (uniform) delta = rotate(delta, outer)
      }
      if (stack)
        delta = add(opts.align === false ? delta : [0, 0], times(offset, (list.length - 1) / 2 - i))
      if (action === 'flat') {
        if (o.plane) {
          o.rot = (o.rot || 0) + o.plane.sourceAngle
          delete o.plane
        }
      } else attach(o, s)
      o.x = common[0] + delta[0] - o.w / 2
      o.y = common[1] + delta[1] - o.h / 2
    }
    if (opts.applyGrid && action !== 'flat') grid(d, s, opts)
    return list
  }

  // Build visible walls from closed outlines in the front plane. Simplifying
  // the projected polygons resolves self-intersections and normalizes nested
  // contours to opposite windings. One continuous underpaint seals edge seams.
  const cache = new Map()
  const cacheMax = 32
  function sides(o) {
    if (!o.plane?.depth || !solid(o) || !o.w || !o.h) return ''
    const s = o.plane
    const color =
      s.side === 'auto'
        ? o.appearance?.paints?.find((p) => p.visible !== false)?.color || o.gradient?.fill || o.color
        : s.side
    const key = JSON.stringify([o.kind, o.d, o.matrix, o.evenOdd, o.w, o.h, o.radius, color, s])
    if (cache.has(key)) return cache.get(key)
    const source = { ...o, x: 0, y: 0, rot: 0, plane: undefined }
    const curve = PathStudio.from(source)
    const paths = PathStudio.asLines(curve, Math.min(0.4, Math.max(0.05, Math.max(o.w, o.h) / 900)))
    if (!paths.length || !paths.every((p) => p.closed)) return ''
    const C = CurveClip,
      k = 256,
      c = [o.w / 2, o.h / 2],
      m = matrix(s)
    const outlines = paths.map((ring) =>
      ring.points.map((pt) => {
        const [x, y] = add(c, mul(m, sub(pt, c)))
        return { X: Math.round(x * k), Y: Math.round(y * k) }
      }),
    )
    demand(
      outlines.reduce((n, ring) => n + ring.length, 0) <= 4096,
      'Simplify the outline or use zero depth for a complex curve.',
    )
    const rings = C.Clipper.SimplifyPolygons(
      outlines,
      o.evenOdd ? C.PolyFillType.pftEvenOdd : C.PolyFillType.pftNonZero,
    )
    const walls = [],
      v = times(axes(s).n, s.depth),
      along = (p) => p[0] * v[0] + p[1] * v[1]
    const rgb = /^#[\da-f]{6}$/i.test(color) ? color : '#7060c7'
    const shade = (q) =>
      '#' +
      rgb
        .slice(1)
        .match(/../g)
        .map((h) => {
          const n = parseInt(h, 16)
          return Math.max(0, Math.min(255, Math.round(n * (1 - (s.contrast * (0.47 - 0.43 * q)) / 100))))
            .toString(16)
            .padStart(2, '0')
        })
        .join('')
    const path = (ps) => 'M' + ps.map(([x, y]) => +x.toFixed(4) + ' ' + +y.toFixed(4)).join('L') + 'Z'
    const base = shade(0)
    let painted = ''
    for (const ring of rings) {
      const pts = ring.map((p) => [p.X / k, p.Y / k])
      let a = pts.at(-1)
      for (const b of pts) {
        const [dx, dy] = sub(b, a),
          w = Math.hypot(dx, dy)
        // In down-positive SVG coordinates, the outward normal is (dy,-dx).
        const facing = dy * v[0] - dx * v[1]
        if (w > 1e-7 && facing > 1e-7) {
          const light = (dy * cos(s.light) - dx * sin(s.light)) / w
          const d = path([a, b, add(b, v), add(a, v)])
          painted += d
          walls.push({ order: along(a) + along(b), color: shade(light), d })
        }
        a = b
      }
    }
    demand(walls.length <= 4608, 'Simplify this contour before adding depth.')
    walls.sort((a, b) => a.order - b.order)
    const result = !walls.length
      ? ''
      : '<g data-plane-walls="true" stroke="none"><path fill="' +
        base +
        '" d="' +
        painted +
        '"/>' +
        walls.map((w) => '<path fill="' + w.color + '" d="' + w.d + '"/>').join('') +
        '</g>'
    if (cache.size >= cacheMax) cache.delete(cache.keys().next().value)
    cache.set(key, result)
    return result
  }
  const guide = () => ({
    actions,
    defaults,
    systems,
    faces,
    types,
    coordinates:
      'Project shapes, labels, images, charts, diagrams, icons and curves in their native size. The native box remains centered on the front face. inspect_figure gives transformed corners and bounds in page pixels. Attached connectors stay on the page.',
    project:
      'Set values for system and face. turn rotates the entire projection in degrees. spin rotates the source in its plane. mirrorX and mirrorY reflect local axes. scale is a percentage. For custom, use slopes left and right from 0 to 78 degrees (sum ≥12), lengthX, lengthY and lengthZ in percent. Depth in px adds shaded walls behind closed filled shapes. side is auto or #RRGGBB. light is an azimuth in degrees. contrast runs from 0 to 100.',
    placement:
      'Use layout together to fit a selection as a unit or each to retain individual centers. Flat removes the plane. To restore relative positions choose the same jointly projected selection. Stack centers the objects in layer order with a gap in depth units, or pass align false to preserve offsets. Shift by dx,dy in the plane and dz along the depth axis.',
    drawing:
      'Set applyGrid true with project, or use action grid by itself. The active plane controls the artboard grid. snap and visible default to true. Use spacing in pixels. Set draw true to place new single shapes, images, icons and labels on this plane. Stop leaves the grid on and switches back to ordinary drawing.',
    example: {
      op: 'plane',
      options: {
        action: 'project',
        values: { system: 'iso', face: 'top', depth: 12 },
        applyGrid: true,
        draw: true,
      },
    },
  })
  return {
    defaults,
    systems,
    faces,
    types,
    actions,
    optionKeys,
    guide,
    settings,
    axes,
    matrix,
    local,
    affine,
    transform,
    css,
    centerOffset,
    corners,
    projected,
    inspect,
    properties,
    valid,
    solid,
    edit,
    place,
    frame,
    drawing,
    sides,
  }
})()
