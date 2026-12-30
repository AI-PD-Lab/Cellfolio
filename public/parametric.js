// Parameterized shapes always carry a path snapshot. They are regular curve
// layers for alignment, illustrations, masks and export.
const Parametric = (() => {
  const defs = new Map()
  const check = (v, m = 'Check the shape settings.') => {
    if (!v) throw Error(m)
  }
  const round = (v) => Math.round(v * 10000) / 10000
  const rad = (v) => (v * Math.PI) / 180
  const rotate = (a, r = 50, rx = r, cx = 50, cy = 50) => [
    cx + r * Math.cos(rad(a)),
    cy + rx * Math.sin(rad(a)),
  ]
  const pt = (p) => p.map(round).join(' ')
  const poly = (ps, close = true) => 'M' + ps.map(pt).join('L') + (close ? 'Z' : '')
  const rect = (x, y, w, h) =>
    poly([
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ])
  const ellipse = (x, y, w, h = w) =>
    'M' +
    pt([x - w, y]) +
    'a' +
    pt([w, h]) +
    ' 0 1 0 ' +
    pt([w * 2, 0]) +
    'a' +
    pt([w, h]) +
    ' 0 1 0 ' +
    pt([-w * 2, 0]) +
    'Z'
  const arc = (r, from, to, start = false) => {
    const step = to - from
    let d = start ? 'M' + pt(rotate(from, r)) : ''
    if (Math.abs(step) < 0.000001) return d
    if (Math.abs(step) >= 359.9999) return d + arc(r, from, from + step / 2) + arc(r, from + step / 2, to)
    return (
      d +
      'A' +
      r +
      ' ' +
      r +
      ' 0 ' +
      (Math.abs(step) > 180 ? '1' : '0') +
      ' ' +
      (step > 0 ? '1' : '0') +
      ' ' +
      pt(rotate(to, r))
    )
  }
  const seq = (n, fn) => Array.from({ length: n }, (_, i) => fn(i))
  const smooth = (points) => {
    const l = points.length,
      p = (i) => points[(i + l) % l]
    const ctrl = (v, a, b) => [v[0] + (a[0] - b[0]) / 6, v[1] + (a[1] - b[1]) / 6]
    return (
      'M' +
      pt(points[0]) +
      seq(
        l,
        (i) =>
          'C' +
          pt(ctrl(p(i), p(i + 1), p(i - 1))) +
          ' ' +
          pt(ctrl(p(i + 1), p(i), p(i + 2))) +
          ' ' +
          pt(p(i + 1)),
      ).join('') +
      'Z'
    )
  }
  const normal = (ps, margin = 0) => {
    const range = (i) => {
      const a = ps.map((p) => p[i])
      return [Math.min(...a), Math.max(...a)]
    }
    const [x, x1] = range(0),
      [y, y1] = range(1)
    return ps.map(([u, v]) => [
      margin + ((100 - 2 * margin) * (u - x)) / (x1 - x || 1),
      margin + ((100 - 2 * margin) * (v - y)) / (y1 - y || 1),
    ])
  }
  const circlePoints = (n, r, angle = -90) =>
    seq(n, (i) => rotate(angle + (360 * i) / n, typeof r === 'function' ? r(i) : r))
  const angles = { start: ['Start angle (°)', -90, -360, 360, 1], sweep: ['Sweep (°)', 265, 2, 360, 1] }
  const hole = ['Hole radius', 27, 1, 48, 0.5]
  const angle = ['Angle (°)', -90, -360, 360, 1]
  const repeat = ['Points', 5, 3, 48, 1]
  const inset = ['Inset', 18, 0, 49, 0.5]
  const depth = ['Depth', 20, 2, 47, 0.5]
  const span = ['Shaft height', 40, 4, 94, 1]
  const head = ['Tip length', 34, 5, 85, 1]
  const branch = ['Branch width', 16, 4, 32, 1]
  const mark = (x, y, field, axis = 'x', offset = 0, factor = 1) => ({ x, y, field, axis, offset, factor })
  const handleX =
    (k, y, f = 1, c = 0) =>
    (v) => [mark(c + v[k] * f, y, k, 'x', c, f)]
  const handleY =
    (k, x, f = 1, c = 0) =>
    (v) => [mark(x, c + v[k] * f, k, 'y', c, f)]
  const ring = (v, r = v.hole) =>
    arc(50, v.start, v.start + v.sweep, true) +
    'L' +
    pt(rotate(v.start + v.sweep, r)) +
    arc(r, v.start + v.sweep, v.start) +
    'Z'
  const arcHandles = (v, inner = false) => [
    { x: rotate(v.start)[0], y: rotate(v.start)[1], field: 'start', axis: 'angle', offset: 0 },
    {
      x: rotate(v.start + v.sweep)[0],
      y: rotate(v.start + v.sweep)[1],
      field: 'sweep',
      axis: 'sweep',
      offset: v.start,
    },
    ...(inner ? [mark(50 + v.hole, 50, 'hole', 'x', 50, 1)] : []),
  ]
  let category = 'Geometry'
  const add = (type, label, ratio, fields, draw, handles = () => [], tags = '') =>
    defs.set(type, { type, label, category, ratio, fields, draw, handles, tags })
  add(
    'rounded',
    'Rounded corners',
    1.45,
    {
      tl: ['Top left', 20, 0, 50, 1],
      tr: ['Top right', 8, 0, 50, 1],
      br: ['Bottom right', 20, 0, 50, 1],
      bl: ['Bottom left', 8, 0, 50, 1],
    },
    ({ tl, tr, br, bl }) =>
      'M' +
      tl +
      ' 0H' +
      (100 - tr) +
      'Q100 0 100 ' +
      tr +
      'V' +
      (100 - br) +
      'Q100 100 ' +
      (100 - br) +
      ' 100H' +
      bl +
      'Q0 100 0 ' +
      (100 - bl) +
      'V' +
      tl +
      'Q0 0 ' +
      tl +
      ' 0Z',
    (v) => [
      ...handleX('tl', 0)(v),
      ...handleY('tr', 100)(v),
      ...handleX('br', 100, -1, 100)(v),
      ...handleY('bl', 0, -1, 100)(v),
    ],
    'per corner rectangle square frame',
  )
  add(
    'halfRound',
    'Half-rounded rectangle',
    2.4,
    { radius: ['Top corner radius', 18, 0, 50, 1] },
    ({ radius: r }) => 'M0 100V' + r + 'Q0 0 ' + r + ' 0H' + (100 - r) + 'Q100 0 100 ' + r + 'V100Z',
    handleX('radius', 0),
    'panel header half round label block tab',
  )
  add(
    'polygon',
    'Regular polygon',
    1,
    { sides: ['Sides', 6, 3, 100, 1], angle },
    (v) => poly(normal(circlePoints(v.sides, 50, v.angle))),
    (v) => [{ x: rotate(v.angle)[0], y: rotate(v.angle)[1], field: 'angle', axis: 'angle', offset: 0 }],
    'pentagon hexagon octagon triangle',
  )
  add(
    'triangle',
    'Triangle',
    1.1,
    { apex: ['Apex X', 50, 0, 100, 1] },
    (v) =>
      poly([
        [0, 100],
        [v.apex, 0],
        [100, 100],
      ]),
    handleX('apex', 0),
  )
  add(
    'diamond',
    'Diamond',
    1,
    { apex: ['Center Y', 50, 5, 95, 1] },
    (v) =>
      poly([
        [0, v.apex],
        [50, 0],
        [100, v.apex],
        [50, 100],
      ]),
    handleY('apex', 0),
    'decision',
  )
  add(
    'kite',
    'Kite',
    0.85,
    { axis: ['Axis', 50, 10, 90, 1], left: ['Left Y', 34, 2, 97, 1], right: ['Right Y', 34, 2, 97, 1] },
    (v) =>
      poly([
        [v.axis, 0],
        [100, v.right],
        [v.axis, 100],
        [0, v.left],
      ]),
    (v) => [...handleX('axis', 0)(v), ...handleY('left', 0)(v), ...handleY('right', 100)(v)],
  )
  add(
    'trapezoid',
    'Trapezoid',
    1.45,
    { left: inset, right: ['Right inset', 18, 0, 49, 0.5] },
    (v) =>
      poly([
        [0, 100],
        [v.left, 0],
        [100 - v.right, 0],
        [100, 100],
      ]),
    (v) => [...handleX('left', 0)(v), ...handleX('right', 0, -1, 100)(v)],
  )
  add(
    'parallelogram',
    'Parallelogram',
    1.65,
    { slant: ['Slant', 23, -80, 80, 1] },
    (v) =>
      poly([
        [Math.max(v.slant, 0), 0],
        [100 + Math.min(v.slant, 0), 0],
        [100 - Math.max(v.slant, 0), 100],
        [-Math.min(v.slant, 0), 100],
      ]),
    (v) => [mark(50 + v.slant / 2, 0, 'slant', 'x', 50, 0.5)],
    'data input output',
  )
  add(
    'beveled',
    'Beveled rectangle',
    1.5,
    { inset },
    (v) => {
      const t = v.inset
      return poly([
        [t, 0],
        [100 - t, 0],
        [100, t],
        [100, 100 - t],
        [100 - t, 100],
        [t, 100],
        [0, 100 - t],
        [0, t],
      ])
    },
    handleX('inset', 0),
    'cut corners',
  )
  add(
    'frame',
    'Frame',
    1.4,
    { horizontal: ['Left and right', 7, 1, 48, 0.5], vertical: ['Top and bottom', 10, 1, 48, 0.5] },
    (v) =>
      rect(0, 0, 100, 100) + rect(v.horizontal, v.vertical, 100 - 2 * v.horizontal, 100 - 2 * v.vertical),
    (v) => [...handleX('horizontal', 50)(v), ...handleY('vertical', 50)(v)],
    'outline box',
  )
  add(
    'plus',
    'Cross',
    1,
    { thickness: ['Thickness', 31, 2, 48, 1], x: ['Center X', 50, 25, 75, 1] },
    (v) => {
      const t = v.thickness / 2,
        a = 50 - t,
        b = 50 + t,
        L = v.x - t,
        R = v.x + t
      return poly([
        [0, a],
        [L, a],
        [L, 0],
        [R, 0],
        [R, a],
        [100, a],
        [100, b],
        [R, b],
        [R, 100],
        [L, 100],
        [L, b],
        [0, b],
      ])
    },
    handleY('thickness', 10, 0.5, 50),
    'plus medical add',
  )
  add(
    'times',
    'Diagonal cross',
    1,
    { width: ['Width', 18, 2, 46, 1] },
    (v) => {
      const w = v.width
      return poly([
        [0, w],
        [w, 0],
        [50, 50 - w],
        [100 - w, 0],
        [100, w],
        [50 + w, 50],
        [100, 100 - w],
        [100 - w, 100],
        [50, 50 + w],
        [w, 100],
        [0, 100 - w],
        [50 - w, 50],
      ])
    },
    handleX('width', 0),
    'delete x multiply',
  )
  add(
    'heart',
    'Heart',
    1.1,
    { valley: ['Notch depth', 23, 2, 60, 1], tip: ['Tip X', 50, 15, 85, 1] },
    (v) =>
      'M50 ' +
      v.valley +
      ' C26 -23 -15 12 6 50 C14 67 34 85 ' +
      v.tip +
      ' 100 C65 87 85 67 94 50 C115 12 74 -23 50 ' +
      v.valley +
      'Z',
    (v) => [...handleY('valley', 50)(v), ...handleX('tip', 100)(v)],
  )
  add(
    'teardrop',
    'Teardrop',
    0.82,
    { tip: ['Tip X', 50, 0, 100, 1], neck: ['Shoulder height', 28, 0, 68, 1] },
    (v) =>
      'M' +
      v.tip +
      ' 0 C' +
      v.tip +
      ' ' +
      v.neck +
      ' 0 34 0 61 C0 113 100 113 100 61 C100 34 ' +
      v.tip +
      ' ' +
      v.neck +
      ' ' +
      v.tip +
      ' 0Z',
    handleX('tip', 0),
    'water droplet liquid',
  )
  add(
    'crescent',
    'Crescent',
    0.9,
    { amount: ['Inner bend', 20, 3, 75, 1] },
    (v) => 'M76 0C-24 0 -24 100 76 100Q' + (2 * v.amount - 76) + ' 50 76 0Z',
    handleX('amount', 50),
    'moon',
  )
  add(
    'lens',
    'Lens',
    0.7,
    { bend: ['Curvature', 67, 5, 67, 1] },
    (v) =>
      'M50 0C' +
      (50 + v.bend) +
      ' 22 ' +
      (50 + v.bend) +
      ' 78 50 100C' +
      (50 - v.bend) +
      ' 78 ' +
      (50 - v.bend) +
      ' 22 50 0Z',
    handleX('bend', 50, 0.75, 50),
    'optics',
  )
  add(
    'capsule',
    'Capsule',
    2.2,
    { cap: ['End roundness', 25, 2, 50, 1] },
    (v) =>
      'M' +
      v.cap +
      ' 0H' +
      (100 - v.cap) +
      'A' +
      v.cap +
      ' 50 0 0 1 ' +
      (100 - v.cap) +
      ' 100H' +
      v.cap +
      'A' +
      v.cap +
      ' 50 0 0 1 ' +
      v.cap +
      ' 0Z',
    handleX('cap', 0),
    'stadium terminator pill',
  )
  add(
    'cat',
    'Cat silhouette',
    1,
    { ears: ['Ear height', 20, 6, 40, 1], tail: ['Tail curl', 22, 5, 32, 1] },
    (v) =>
      'M16 7Q18 4 32 ' +
      v.ears +
      'Q47 ' +
      (v.ears - 7) +
      ' 59 ' +
      v.ears +
      'L76 5L75 35Q83 58 61 67Q64 72 67 82Q94 94 92 64Q90 ' +
      (60 - v.tail) +
      ' 100 53Q105 99 68 93Q69 99 65 99H23Q17 99 22 83L28 67Q6 58 15 34ZM29 41a4 6 0 1 0 8 0a4 6 0 1 0 -8 0ZM54 41a4 6 0 1 0 8 0a4 6 0 1 0 -8 0Z',
    handleY('ears', 32),
    'animal',
  )
  category = 'Radial'
  add(
    'ring',
    'Ring',
    1,
    { hole },
    (v) => ellipse(50, 50, 50) + ellipse(50, 50, v.hole),
    handleX('hole', 50, 1, 50),
    'donut doughnut annulus',
  )
  add(
    'pie',
    'Pie slice',
    1,
    angles,
    (v) => (v.sweep === 360 ? ellipse(50, 50, 50) : arc(50, v.start, v.start + v.sweep, true) + 'L50 50Z'),
    (v) => arcHandles(v),
    'sector wedge',
  )
  add(
    'arc',
    'Ring segment',
    1,
    { ...angles, hole },
    (v) => ring(v),
    (v) => arcHandles(v, true),
    'donut arc annular sector',
  )
  add(
    'segment',
    'Circle segment',
    1,
    angles,
    (v) => arc(50, v.start, v.start + v.sweep, true) + 'Z',
    (v) => arcHandles(v),
    'chord',
  )
  add(
    'star',
    'Star',
    1,
    { points: repeat, inner: ['Valley radius', 23, 1, 49, 1], angle },
    (v) => poly(normal(circlePoints(v.points * 2, (i) => (i % 2 ? v.inner : 50), v.angle))),
    handleX('inner', 50, 1, 50),
    'asterisk',
  )
  add(
    'doubleStar',
    'Double star',
    1,
    { points: repeat, inner: ['Inside', 25, 4, 44, 1], outer: ['Short points', 36, 10, 50, 1], angle },
    (v) =>
      poly(normal(circlePoints(v.points * 4, (i) => (i % 2 ? v.inner : i % 4 ? v.outer : 50), v.angle))),
    (v) => [...handleX('inner', 50, 1, 50)(v), ...handleX('outer', 50, -1, 50)(v)],
  )
  add(
    'gear',
    'Cog',
    1,
    {
      teeth: ['Teeth', 12, 3, 64, 1],
      root: ['Tooth root', 39, 23, 48, 1],
      bore: ['Bore radius', 14, 1, 22, 1],
      angle,
    },
    (v) =>
      poly(circlePoints(v.teeth * 4, (i) => (i % 4 < 2 ? 50 : v.root), v.angle)) + ellipse(50, 50, v.bore),
    (v) => [...handleX('bore', 50, 1, 50)(v), ...handleX('root', 50, -1, 50)(v)],
    'gear machinery',
  )
  add(
    'sun',
    'Sunburst',
    1,
    {
      rays: ['Rays', 12, 4, 50, 1],
      center: ['Center radius', 28, 2, 37, 1],
      length: ['Ray length', 14, 3, 28, 1],
    },
    (v) =>
      ellipse(50, 50, v.center) +
      seq(v.rays, (i) => {
        const a = (360 * i) / v.rays,
          b = Math.min(120 / v.rays, 8),
          r = Math.max(v.center + 2, 50 - v.length)
        return poly([rotate(a - b, r), rotate(a - b * 0.6), rotate(a + b * 0.6), rotate(a + b, r)])
      }).join(''),
    handleX('center', 50, 1, 50),
    'rays light',
  )
  add(
    'petals',
    'Petals',
    1,
    {
      points: ['Count', 8, 3, 32, 1],
      inner: ['Inside radius', 24, 1, 44, 1],
      bulge: ['Roundness', 0.8, 0.05, 1, 0.05],
    },
    (v) =>
      seq(v.points, (i) => {
        const a = (360 * i) / v.points,
          s = 180 / v.points
        return (
          (i ? 'L' : 'M') +
          pt(rotate(a - s, v.inner)) +
          'C' +
          pt(rotate(a - v.bulge * s, 58)) +
          ' ' +
          pt(rotate(a + v.bulge * s, 58)) +
          ' ' +
          pt(rotate(a + s, v.inner))
        )
      }).join('') + 'Z',
    handleX('inner', 50, 1, 50),
    'flower',
  )
  add(
    'scallop',
    'Scalloped seal',
    1,
    { count: ['Scallops', 14, 4, 48, 1], edge: ['Edge depth', 8, 1, 22, 1] },
    (v) =>
      seq(v.count, (i) => {
        const a = (360 * i) / v.count,
          s = 180 / v.count
        return (
          (i ? 'L' : 'M') +
          pt(rotate(a - s, 50 - v.edge)) +
          'Q' +
          pt(rotate(a, 50 + v.edge)) +
          ' ' +
          pt(rotate(a + s, 50 - v.edge))
        )
      }).join('') + 'Z',
    handleX('edge', 50, -1, 100),
    'seal cloud label',
  )
  add(
    'spiral',
    'Spiral',
    1,
    { turns: ['Turns', 3.3, 0.5, 9, 0.1], thickness: ['Thickness', 5, 1, 12, 0.5] },
    (v) => {
      const n = Math.ceil(v.turns * 72),
        t = Math.min(v.thickness, 42 / v.turns)
      const spiral = (d) =>
        seq(n + 1, (i) => rotate((i / n) * v.turns * 360, ((50 - t - 2) * i) / n + d + 2))
      return poly([...spiral(0), ...spiral(t).reverse()])
    },
    handleX('thickness', 50, -1, 100),
    'coil',
  )
  category = 'Arrows'
  const arrowShape = (v, double = false) => {
    const y = 50 - v.shaft / 2,
      a = 100 - v.head,
      x = double ? v.head : 0
    return poly([
      [x, y],
      [a, y],
      [a, 0],
      [100, 50],
      [a, 100],
      [a, 100 - y],
      [x, 100 - y],
      ...(double
        ? [
            [x, 100],
            [0, 50],
            [x, 0],
          ]
        : []),
    ])
  }
  const arrowHandles = (v) => [...handleX('head', 0, -1, 100)(v), ...handleY('shaft', 20, -0.5, 50)(v)]
  add(
    'arrow',
    'Block arrow',
    1.9,
    { head, shaft: span },
    (v) => arrowShape(v),
    arrowHandles,
    'process right',
  )
  add(
    'doubleArrow',
    'Double arrow',
    2.2,
    { head: ['Tip length', 23, 4, 48, 1], shaft: span },
    (v) => arrowShape(v, true),
    arrowHandles,
    'both ends',
  )
  add(
    'chevron',
    'Chevron',
    1.3,
    { head, tail: ['Tail notch', 30, 0, 75, 1] },
    (v) =>
      poly([
        [0, 0],
        [100 - v.head, 0],
        [100, 50],
        [100 - v.head, 100],
        [0, 100],
        [v.tail, 50],
      ]),
    (v) => [...handleX('head', 0, -1, 100)(v), ...handleX('tail', 50)(v)],
    'arrow stage',
  )
  add(
    'pentagon',
    'Process arrow',
    1.8,
    { head },
    (v) =>
      poly([
        [0, 0],
        [100 - v.head, 0],
        [100, 50],
        [100 - v.head, 100],
        [0, 100],
      ]),
    handleX('head', 0, -1, 100),
    'right decision',
  )
  add(
    'bentArrow',
    'Elbow arrow',
    1.6,
    { shaft: ['Thickness', 20, 6, 39, 1], head: ['Tip length', 26, 5, 55, 1] },
    (v) => {
      const h = 100 - v.head,
        t = v.shaft
      return poly([
        [0, 100],
        [0, 30 - t / 2],
        [h, 30 - t / 2],
        [h, 0],
        [100, 30],
        [h, 60],
        [h, 30 + t / 2],
        [t, 30 + t / 2],
        [t, 100],
      ])
    },
    handleX('head', 0, -1, 100),
    'right turn',
  )
  add(
    'fourArrow',
    'Four directions',
    1,
    { shaft: ['Thickness', 16, 4, 30, 1], head: ['Tip length', 22, 4, 31, 1] },
    (v) => {
      const a = 50 - v.shaft / 2,
        b = 100 - a,
        h = v.head,
        k = 32
      return poly(
        seq(4, (i) =>
          [
            [a, k],
            [a, h],
            [k, h],
            [50, 0],
            [100 - k, h],
            [b, h],
            [b, k],
          ].map(([x, y]) => {
            for (let j = 0; j < i; j++) [x, y] = [100 - y, x]
            return [x, y]
          }),
        ).flat(),
      )
    },
    handleY('head', 32),
    'move arrow',
  )
  add(
    'circularArrow',
    'Circular arrow',
    1,
    {
      start: angles.start,
      sweep: ['Sweep (°)', 270, 30, 323, 1],
      width: ['Shaft width', 14, 4, 21, 1],
      tip: ['Tip angle', 26, 9, 36, 1],
    },
    (v) => {
      const a = v.start,
        b = a + v.sweep,
        r = 36,
        t = v.width / 2
      return (
        arc(r + t, a, b, true) +
        'L' +
        pt(rotate(b, 50)) +
        'L' +
        pt(rotate(b + v.tip, r)) +
        'L' +
        pt(rotate(b, 20)) +
        'L' +
        pt(rotate(b, r - t)) +
        arc(r - t, b, a) +
        'Z'
      )
    },
    (v) => arcHandles(v),
    'cycle turn rotation',
  )
  add(
    'return',
    'U-turn arrow',
    1.15,
    { shaft: ['Shaft', 17, 5, 29, 1], head: ['Tip height', 28, 8, 44, 1] },
    (v) => {
      const a = 100 - v.head,
        t = v.shaft
      return (
        'M0 100V40C0 -13 86 -13 86 40V' +
        a +
        'H100L76 100L51 ' +
        a +
        'H' +
        (86 - t) +
        'V40C' +
        (86 - t) +
        ' ' +
        t +
        ' ' +
        t +
        ' ' +
        t +
        ' ' +
        t +
        ' 40V100Z'
      )
    },
    handleY('head', 92, -1, 100),
    'reverse U turn',
  )
  add(
    'curvedArrow',
    'Sweeping arrow',
    1.7,
    { shaft: ['Shaft width', 22, 5, 35, 1], head: ['Tip length', 25, 5, 48, 1] },
    (v) => {
      const t = v.shaft,
        x = 100 - v.head
      return 'M0 100Q7 17 ' + x + ' 17V0L100 35L' + x + ' 70V' + (17 + t) + 'Q25 ' + (17 + t) + ' 0 100Z'
    },
    handleX('head', 0, -1, 100),
    'bend curve',
  )
  add(
    'splitArrow',
    'Split arrow',
    1.6,
    { shaft: ['Thickness', 15, 4, 29, 1], head: ['Tip length', 25, 5, 40, 1] },
    (v) => {
      const t = v.shaft / 2,
        h = 100 - v.head
      return poly([
        [0, 50 - t],
        [26, 50 - t],
        [49, 20 - t],
        [h, 20 - t],
        [h, 0],
        [100, 20],
        [h, 40],
        [h, 20 + t],
        [52, 20 + t],
        [33, 50],
        [52, 80 - t],
        [h, 80 - t],
        [h, 60],
        [100, 80],
        [h, 100],
        [h, 80 + t],
        [49, 80 + t],
        [26, 50 + t],
        [0, 50 + t],
      ])
    },
    handleX('head', 0, -1, 100),
    'branch',
  )

  category = 'Flowchart'
  add(
    'process',
    'Process',
    1.8,
    { inset: ['Inner margin', 12, 3, 44, 1] },
    (v) => rect(0, 0, 100, 100) + 'M' + v.inset + ' 0V100M' + (100 - v.inset) + ' 0V100',
    handleX('inset', 0),
    'subprocess predefined',
  )
  add(
    'cylinder',
    'Cylinder',
    0.9,
    { cap: ['Top curve', 13, 3, 24, 1] },
    (v) => {
      const t = v.cap
      return (
        'M0 ' +
        t +
        'A50 ' +
        t +
        ' 0 0 1 100 ' +
        t +
        'V' +
        (100 - t) +
        'A50 ' +
        t +
        ' 0 0 1 0 ' +
        (100 - t) +
        'ZM0 ' +
        t +
        'A50 ' +
        t +
        ' 0 0 0 100 ' +
        t +
        'A50 ' +
        t +
        ' 0 0 1 0 ' +
        t
      )
    },
    handleY('cap', 0),
    'database storage',
  )
  add(
    'box',
    'Block',
    1.25,
    { depth },
    (v) => {
      const d = v.depth
      return (
        poly([
          [0, d],
          [d, 0],
          [100, 0],
          [100, 100 - d],
          [100 - d, 100],
          [0, 100],
        ]) +
        'M0 ' +
        d +
        'H' +
        (100 - d) +
        'M' +
        (100 - d) +
        ' ' +
        d +
        'V100M' +
        (100 - d) +
        ' ' +
        d +
        'L100 0'
      )
    },
    handleX('depth', 0),
    'cube 3d layer',
  )
  add(
    'funnel',
    'Filter',
    1.15,
    { stem: ['Stem width', 22, 4, 70, 1], tip: ['Stem height', 36, 10, 70, 1] },
    (v) =>
      poly([
        [0, 0],
        [100, 0],
        [50 + v.stem / 2, 100 - v.tip],
        [50 + v.stem / 2, 93],
        [50 - v.stem / 2, 100],
        [50 - v.stem / 2, 100 - v.tip],
      ]),
    handleX('stem', 85, 0.5, 50),
    'funnel',
  )
  add(
    'document',
    'Document',
    1.45,
    { wave: ['Wave height', 18, 3, 36, 1] },
    (v) =>
      'M0 0H100V' +
      (100 - v.wave) +
      'C64 ' +
      (100 - 2.6 * v.wave) +
      ' 43 ' +
      (100 + v.wave) +
      ' 0 ' +
      (100 - 0.9 * v.wave) +
      'Z',
    handleY('wave', 100, -1, 100),
    'file report',
  )
  add(
    'page',
    'Folded page',
    0.8,
    { fold: ['Fold size', 25, 5, 50, 1] },
    (v) =>
      poly([
        [0, 0],
        [100 - v.fold, 0],
        [100, v.fold],
        [100, 100],
        [0, 100],
      ]) +
      'M' +
      (100 - v.fold) +
      ' 0V' +
      v.fold +
      'H100',
    handleY('fold', 100),
    'file document note',
  )
  add(
    'monitor',
    'Display',
    1.6,
    { nose: ['Depth', 20, 8, 44, 1] },
    (v) =>
      'M0 50L' +
      v.nose +
      ' 0H' +
      (100 - v.nose) +
      'C' +
      (100 + 0.33 * v.nose) +
      ' 0 ' +
      (100 + 0.33 * v.nose) +
      ' 100 ' +
      (100 - v.nose) +
      ' 100H' +
      v.nose +
      'Z',
    handleX('nose', 0),
    'screen',
  )
  add(
    'delay',
    'Delay',
    1.5,
    { bend: ['Curve', 43, 6, 82, 1] },
    (v) => 'M0 0H' + (100 - v.bend) + 'A' + v.bend + ' 50 0 0 1 ' + (100 - v.bend) + ' 100H0Z',
    handleX('bend', 0, -1, 100),
    'wait',
  )
  add(
    'manual',
    'Manual input',
    1.7,
    { rise: ['Rise', 30, 1, 80, 1] },
    (v) =>
      poly([
        [0, v.rise],
        [100, 0],
        [100, 100],
        [0, 100],
      ]),
    handleY('rise', 0),
    'input',
  )
  add(
    'preparation',
    'Preparation',
    1.7,
    { depth },
    (v) =>
      poly([
        [0, 50],
        [v.depth, 0],
        [100 - v.depth, 0],
        [100, 50],
        [100 - v.depth, 100],
        [v.depth, 100],
      ]),
    handleX('depth', 0),
    'hexagon',
  )
  add(
    'reference',
    'Off-page link',
    0.95,
    { depth },
    (v) =>
      poly([
        [0, 0],
        [100, 0],
        [100, 100 - v.depth],
        [50, 100],
        [0, 100 - v.depth],
      ]),
    handleY('depth', 100, -1, 100),
    'point link',
  )
  add(
    'sort',
    'Sort',
    1,
    { middle: ['Center Y', 50, 22, 78, 1] },
    (v) =>
      poly([
        [50, 0],
        [100, v.middle],
        [50, 100],
        [0, v.middle],
      ]) +
      'M0 ' +
      v.middle +
      'H100',
    handleY('middle', 0),
    'decision',
  )
  add(
    'storage',
    'Internal storage',
    1.3,
    { x: ['Inset X', 16, 5, 80, 1], y: ['Inset Y', 22, 5, 80, 1] },
    (v) => rect(0, 0, 100, 100) + 'M0 ' + v.y + 'H100M' + v.x + ' 0V100',
    (v) => [...handleX('x', 0)(v), ...handleY('y', 0)(v)],
    'table',
  )
  category = 'Annotations'
  const tail = {
    tail: ['Tail X', 22, 0, 100, 1],
    base: ['Anchor', 42, 19, 81, 1],
    length: ['Tail height', 28, 8, 52, 1],
    width: ['Tail width', 18, 4, 35, 1],
  }
  const tailHandles = (v) => [
    ...handleX('tail', 100)(v),
    mark(100, 100 - v.length, 'length', 'y', 100, -1),
    mark(v.base, 100 - v.length, 'base', 'x'),
  ]
  add(
    'callout',
    'Callout',
    1.6,
    tail,
    (v) => {
      const y = 100 - v.length,
        w = v.width / 2
      return (
        'M8 0H92Q100 0 100 8V' +
        (y - 8) +
        'Q100 ' +
        y +
        ' 92 ' +
        y +
        'H' +
        (v.base + w) +
        'L' +
        v.tail +
        ' 100L' +
        (v.base - w) +
        ' ' +
        y +
        'H8Q0 ' +
        y +
        ' 0 ' +
        (y - 8) +
        'V8Q0 0 8 0Z'
      )
    },
    tailHandles,
    'speech bubble rectangular annotation',
  )
  add(
    'speech',
    'Speech bubble',
    1.55,
    tail,
    (v) => {
      const y = (100 - v.length) / 2
      const base = 90 + (50 - v.base) * 1.6,
        a = base + v.width * 0.65,
        b = base - v.width * 0.65
      return (
        'M' +
        pt(rotate(a, 50, y, 50, y)) +
        'A50 ' +
        y +
        ' 0 1 1 ' +
        pt(rotate(b, 50, y, 50, y)) +
        'L' +
        v.tail +
        ' 100Z'
      )
    },
    tailHandles,
    'oval callout',
  )
  add(
    'thought',
    'Thought bubble',
    1.2,
    { tail: tail.tail, size: ['Bubble size', 8, 3, 10, 1] },
    (v) =>
      ellipse(50, 34, 50, 34) + ellipse(30 + 0.4 * v.tail, 79, v.size) + ellipse(v.tail, 95, v.size * 0.5),
    handleX('tail', 95),
    'cloud',
  )
  add(
    'cloud',
    'Cloud',
    1.5,
    { count: ['Lobes', 9, 4, 24, 1], depth: ['Lobe depth', 9, 1, 18, 1] },
    (v) =>
      seq(v.count, (i) => {
        const a = (i * 360) / v.count,
          t = 180 / v.count,
          r = 49 - v.depth
        return (
          (i ? 'L' : 'M') +
          pt(rotate(a - t, r)) +
          'C' +
          pt(rotate(a - 1.15 * t, 50 + v.depth * 0.55)) +
          ' ' +
          pt(rotate(a + 1.15 * t, 50 + v.depth * 0.55)) +
          ' ' +
          pt(rotate(a + t, r))
        )
      }).join('') + 'Z',
    handleX('depth', 50, -1, 99),
    'cumulus bubble',
  )
  add(
    'banner',
    'Banner',
    2.4,
    { notch: ['Tail notch', 16, 1, 45, 1] },
    (v) =>
      poly([
        [0, 0],
        [100, 0],
        [100 - v.notch, 50],
        [100, 100],
        [0, 100],
        [v.notch, 50],
      ]),
    handleX('notch', 50),
    'ribbon flag',
  )
  add(
    'bookmark',
    'Bookmark',
    0.65,
    { notch: ['Notch height', 24, 1, 64, 1] },
    (v) =>
      poly([
        [0, 0],
        [100, 0],
        [100, 100],
        [50, 100 - v.notch],
        [0, 100],
      ]),
    handleY('notch', 50, -1, 100),
    'flag label',
  )
  add(
    'ticket',
    'Tag',
    1.75,
    { depth: ['Tip length', 25, 10, 46, 1], hole: ['Hole radius', 6, 1, 8, 0.5] },
    (v) =>
      poly([
        [0, 0],
        [100 - v.depth, 0],
        [100, 50],
        [100 - v.depth, 100],
        [0, 100],
      ]) + ellipse(100 - v.depth, 50, v.hole, v.hole * 1.6),
    handleX('depth', 0, -1, 100),
    'ticket label',
  )
  add(
    'bracket',
    'Bracket',
    0.32,
    { arm: ['Arm width', 18, 2, 65, 1], width: ['Cap thickness', 5, 1, 20, 0.5] },
    (v) =>
      poly([
        [0, 0],
        [100, 0],
        [100, v.width],
        [v.arm, v.width],
        [v.arm, 100 - v.width],
        [100, 100 - v.width],
        [100, 100],
        [0, 100],
      ]),
    handleX('arm', 50),
    'square brace',
  )
  add(
    'brace',
    'Brace',
    0.28,
    { middle: ['Center', 50, 22, 78, 1], width: ['Weight', 19, 6, 30, 1] },
    (v) => {
      const t = v.middle,
        w = v.width
      return (
        'M100 0Q40 0 40 14V' +
        (t - 14) +
        'Q40 ' +
        (t - 2) +
        ' 0 ' +
        (t - 2) +
        'V' +
        (t + 2) +
        'Q40 ' +
        (t + 2) +
        ' 40 ' +
        (t + 14) +
        'V86Q40 100 100 100V96Q' +
        (40 + w) +
        ' 96 ' +
        (40 + w) +
        ' 86V' +
        (t + 14) +
        'Q' +
        (40 + w) +
        ' ' +
        (t + 2) +
        ' ' +
        w +
        ' ' +
        t +
        'Q' +
        (40 + w) +
        ' ' +
        (t - 2) +
        ' ' +
        (40 + w) +
        ' ' +
        (t - 14) +
        'V14Q' +
        (40 + w) +
        ' 4 100 4Z'
      )
    },
    handleY('middle', 0),
    'curly bracket',
  )
  add(
    'pin',
    'Map pin',
    0.78,
    { hole: ['Opening', 17, 1, 28, 1], tip: ['Tip X', 50, 0, 100, 1] },
    (v) =>
      'M' +
      v.tip +
      ' 100C10 64 0 53 0 36A50 36 0 1 1 100 36C100 53 90 64 ' +
      v.tip +
      ' 100Z' +
      ellipse(50, 35, v.hole, v.hole * 0.72),
    handleX('tip', 100),
    'location',
  )
  add(
    'burst',
    'Burst',
    1,
    {
      rays: ['Points', 13, 5, 41, 1],
      depth: ['Valley depth', 20, 3, 38, 1],
      offset: ['Lean', 0.24, -0.8, 0.8, 0.02],
    },
    (v) =>
      poly(
        normal(
          seq(v.rays * 2, (i) =>
            rotate(((i + (i % 2 ? v.offset : 0)) * 180) / v.rays, 50 - (i % 2 ? v.depth : 0)),
          ),
        ),
      ),
    handleX('depth', 50, -1, 100),
    'explosion signal',
  )
  add(
    'bolt',
    'Lightning',
    0.67,
    { offset: ['Bolt width', 31, 4, 44, 1] },
    (v) =>
      poly([
        [52, 0],
        [95, 0],
        [48, 43],
        [100, 43],
        [16, 100],
        [v.offset + 8, 59],
        [0, 59],
      ]),
    handleX('offset', 59, 1, 8),
    'electric pulse flash',
  )
  add(
    'check',
    'Check mark',
    1.2,
    { depth: ['Weight', 19, 3, 28, 1] },
    (v) =>
      poly([
        [0, 54],
        [v.depth, 54 - v.depth],
        [36, 74 - v.depth],
        [100 - v.depth, 0],
        [100, v.depth],
        [36, 100],
      ]),
    handleX('depth', 42),
    'tick positive mark',
  )
  add(
    'target',
    'Target',
    1,
    { rings: ['Rings', 3, 1, 10, 1], weight: ['Band width (%)', 50, 5, 96, 1] },
    (v) =>
      seq(
        v.rings,
        (i) =>
          ellipse(50, 50, 50 - (i * 48) / v.rings) +
          ellipse(50, 50, 50 - ((i + v.weight / 100) * 48) / v.rings),
      ).join('') + ellipse(50, 50, 1.9),
    handleX('weight', 50, 0.5, 50),
    'concentric circles bullseye',
  )
  category = 'Science'
  const organic = {
    lobes: ['Lobes', 9, 4, 48, 1],
    roughness: ['Roughness', 13, 0, 42, 1],
    seed: ['Variation', 18, 1, 1000, 1],
  }
  function organicShape(v) {
    let state = v.seed
    const rnd = () => {
      state = (state * 16807) % 2147483647
      return state / 2147483647
    }
    return smooth(
      normal(
        seq(v.lobes, (i) => rotate((360 * (i + rnd() * 0.5)) / v.lobes, 50 - v.roughness * rnd())),
        3,
      ),
    )
  }
  add(
    'organic',
    'Irregular cell',
    1.16,
    organic,
    organicShape,
    handleX('roughness', 50, -1, 100),
    'biological blob organic compartment membrane',
  )
  add(
    'vesicle',
    'Vesicle',
    1,
    {
      thickness: ['Membrane thickness', 5, 1, 23, 1],
      x: ['Inner offset X', 0, -1, 1, 0.05],
      y: ['Inner offset Y', 0, -1, 1, 0.05],
    },
    (v) =>
      ellipse(50, 50, 50) +
      ellipse(50 + v.x * v.thickness * 0.67, 50 + v.y * v.thickness * 0.67, 50 - v.thickness),
    handleX('thickness', 50, -1, 100),
    'liposome membrane envelope',
  )
  add(
    'erythrocyte',
    'Biconcave cell',
    1.75,
    { depth: ['Concavity', 19, 1, 23, 1] },
    (v) =>
      'M0 50C0 0 19 -7 33 12Q50 ' +
      (12 + 2 * v.depth) +
      ' 67 12C81 -7 100 0 100 50C100 100 81 107 67 88Q50 ' +
      (88 - 2 * v.depth) +
      ' 33 88C19 107 0 100 0 50Z',
    handleY('depth', 50, 1, 12),
    'blood erythrocyte disc',
  )
  add(
    'pocket',
    'Binding pocket',
    1,
    { radius: ['Pocket size', 20, 4, 38, 1], direction: ['Direction (°)', -28, -360, 360, 1] },
    (v) => {
      const a = (2 * Math.asin(v.radius / 100) * 180) / Math.PI,
        x = rotate(v.direction, 50)
      const p = rotate(v.direction + a),
        q = rotate(v.direction - a)
      return (
        'M' + pt(p) + 'A50 50 0 1 1 ' + pt(q) + 'A' + v.radius + ' ' + v.radius + ' 0 0 0 ' + pt(p) + 'Z'
      )
    },
    (v) => [
      {
        x: rotate(v.direction)[0],
        y: rotate(v.direction)[1],
        field: 'direction',
        axis: 'angle',
        offset: 0,
      },
    ],
    'protein enzyme receptor pocket ligand',
  )
  add(
    'receptor',
    'Receptor',
    0.8,
    {
      mouth: ['Opening', 45, 12, 76, 1],
      stem: ['Stem width', 20, 6, 38, 1],
      depth: ['Pocket depth', 36, 8, 51, 1],
    },
    (v) => {
      const l = 50 - v.mouth / 2,
        r = 100 - l,
        a = 50 - v.stem / 2,
        b = 100 - a
      return (
        'M0 0H' +
        l +
        'V10Q50 ' +
        (v.depth * 2 - 10) +
        ' ' +
        r +
        ' 10V0H100V23Q99 59 ' +
        b +
        ' 59V100H' +
        a +
        'V59Q1 59 0 23Z'
      )
    },
    (v) => [
      ...handleX('mouth', 0, 0.5, 50)(v),
      ...handleY('depth', 50)(v),
      ...handleX('stem', 100, 0.5, 50)(v),
    ],
    'membrane protein',
  )
  add(
    'antibody',
    'Y-shaped antibody',
    1,
    { branch, split: ['Hinge height', 53, 36, 70, 1] },
    (v) => {
      const a = 50 - v.branch / 2,
        b = 100 - a,
        s = v.split
      return poly([
        [a, 100],
        [a, s + 6],
        [0, 14],
        [v.branch, 0],
        [50, s - 12],
        [100 - v.branch, 0],
        [100, 14],
        [b, s + 6],
        [b, 100],
      ])
    },
    (v) => [...handleX('branch', 100, 0.5, 50)(v), ...handleY('split', 50, 1, -12)(v)],
    'immunoglobulin IgG Y',
  )
  add(
    'channel',
    'Channel',
    1.1,
    { pore: ['Pore width', 20, 4, 46, 1], flare: ['Flare', 16, 1, 24, 1] },
    (v) => {
      const x = 50 - v.pore / 2,
        t = v.flare
      return (
        'M0 0H' +
        (x - t) +
        'Q' +
        (x + t) +
        ' 50 ' +
        (x - t) +
        ' 100H0Q' +
        t +
        ' 50 0 0ZM100 0H' +
        (100 - x + t) +
        'Q' +
        (100 - x - t) +
        ' 50 ' +
        (100 - x + t) +
        ' 100H100Q' +
        (100 - t) +
        ' 50 100 0Z'
      )
    },
    handleX('pore', 50, 0.5, 50),
    'transmembrane pore transporter',
  )
  add(
    'chromosome',
    'Chromosome',
    0.72,
    { arm: ['Arm size', 27, 12, 36, 1], split: ['Centromere', 42, 24, 76, 1] },
    (v) => {
      const w = v.arm / 2,
        m = v.split
      const arm = (l, c, r) =>
        'M' +
        (l - w) +
        ' 8Q' +
        l +
        ' -7 ' +
        (l + w) +
        ' 8L' +
        (c + w) +
        ' ' +
        m +
        'L' +
        (r + w) +
        ' 92Q' +
        r +
        ' 107 ' +
        (r - w) +
        ' 92L' +
        (c - w) +
        ' ' +
        m +
        'Z'
      return arm(19, 49 - w, 19) + arm(81, 51 + w, 81)
    },
    handleY('split', 50),
    'sister chromatids DNA',
  )
  add(
    'gene',
    'Gene block',
    3.3,
    { head: ['Tip length', 16, 4, 45, 1], notch: ['Notch', 6, 0, 40, 1] },
    (v) =>
      poly([
        [0, 0],
        [100 - v.head, 0],
        [100, 50],
        [100 - v.head, 100],
        [0, 100],
        [v.notch, 50],
      ]),
    (v) => [...handleX('head', 0, -1, 100)(v), ...handleX('notch', 50)(v)],
    'coding segment transcript',
  )
  add(
    'construct',
    'Domain row',
    3.8,
    { count: ['Domains', 4, 2, 20, 1], gap: ['Gap (%)', 12, 0, 70, 1], inset: ['Inset', 16, 1, 37, 1] },
    (v) => {
      const z = 100 / v.count,
        w = z * (1 - v.gap / 100),
        d = (w * v.inset) / 100
      return seq(v.count, (i) => {
        const x = i * z
        return poly([
          [x + d, 0],
          [x + w - d, 0],
          [x + w, 22],
          [x + w, 78],
          [x + w - d, 100],
          [x + d, 100],
          [x, 78],
          [x, 22],
        ])
      }).join('')
    },
    () => [],
    'protein repeat modular domains',
  )
  add(
    'sheet',
    'Beta strand',
    3.2,
    { head: ['Tip length', 24, 10, 55, 1], shaft: span },
    (v) => arrowShape(v),
    arrowHandles,
    'beta sheet secondary structure',
  )
  add(
    'helixBand',
    'Helical ribbon',
    2.4,
    { turns: ['Repeats', 3, 1, 16, 1], width: ['Width', 20, 2, 42, 1] },
    (v) => {
      const n = v.turns * 36,
        band = seq(n + 1, (i) => [
          (i * 100) / n,
          50 - v.width / 2 + (48 - v.width / 2) * Math.sin((i * Math.PI) / 18),
        ])
      return poly(
        band.concat(
          band
            .slice()
            .reverse()
            .map(([x, y]) => [x, y + v.width]),
        ),
      )
    },
    handleY('width', 0, -0.5, 50),
    'wave protein ribbon',
  )
  add(
    'membrane',
    'Bilayer strip',
    3.8,
    {
      count: ['Lipids', 14, 3, 100, 1],
      head: ['Head size (%)', 86, 14, 100, 1],
      space: ['Tail gap', 7, 1, 26, 1],
    },
    (v) => {
      const w = 100 / v.count,
        r = (w * 0.5 * v.head) / 100
      return seq(v.count, (i) => {
        const x = w * (i + 0.5)
        return (
          ellipse(x, 11, r, 11) +
          ellipse(x, 89, r, 11) +
          [1, -1]
            .map((s) => {
              const a = x + s * r * 0.35
              return (
                poly(
                  [
                    [a, 21],
                    [a, 50 - v.space / 2],
                  ],
                  false,
                ) +
                poly(
                  [
                    [a, 79],
                    [a, 50 + v.space / 2],
                  ],
                  false,
                )
              )
            })
            .join('')
        )
      }).join('')
    },
    () => [],
    'phospholipid membrane lipid bilayer',
  )
  add(
    'well',
    'Multiwell plate',
    1.5,
    {
      rows: ['Rows', 6, 1, 16, 1],
      cols: ['Columns', 9, 1, 24, 1],
      size: ['Well diameter (%)', 69, 10, 91, 1],
    },
    (v) => {
      const w = 96 / v.cols,
        h = 96 / v.rows
      return (
        rect(0, 0, 100, 100) +
        seq(v.cols * v.rows, (i) =>
          ellipse(
            2 + ((i % v.cols) + 0.5) * w,
            2 + (Math.floor(i / v.cols) + 0.5) * h,
            (w * v.size) / 200,
            (h * v.size) / 200,
          ),
        ).join('')
      )
    },
    () => [],
    'multiwell plate grid 96 wells',
  )
  add(
    'scale',
    'Graduated scale',
    4,
    {
      divisions: ['Divisions', 10, 1, 100, 1],
      height: ['Short tick height', 50, 10, 95, 1],
      major: ['Interval', 5, 1, 20, 1],
    },
    (v) => {
      return (
        rect(0, 91, 100, 9) +
        seq(v.divisions + 1, (i) =>
          poly(
            [
              [(i * 100) / v.divisions, i % v.major ? 100 - v.height : 0],
              [(i * 100) / v.divisions, 91],
            ],
            false,
          ),
        ).join('')
      )
    },
    () => [],
    'measurement ruler',
  )
  add(
    'axis',
    'Axes',
    1.3,
    { ticks: ['Ticks', 5, 1, 30, 1], size: ['Tick size', 5, 1, 16, 1] },
    (v) => {
      return (
        poly([
          [0, 0],
          [2, 0],
          [2, 98],
          [100, 98],
          [100, 100],
          [0, 100],
        ]) +
        seq(v.ticks, (i) => {
          const t = 2 + (98 * (i + 1)) / v.ticks
          return (
            poly(
              [
                [t, 98],
                [t, 98 - v.size],
              ],
              false,
            ) +
            poly(
              [
                [2, 100 - t],
                [2 + v.size, 100 - t],
              ],
              false,
            )
          )
        }).join('')
      )
    },
    handleY('size', 100, -1, 98),
    'graph chart axes ticks',
  )

  add(
    'inhibit',
    'Inhibition arrow',
    2.4,
    { bar: ['Bar thickness', 8, 2, 30, 1], shaft: ['Line thickness', 12, 3, 55, 1] },
    (v) => {
      const t = 100 - v.bar,
        y = 50 - v.shaft / 2
      return poly([
        [0, y],
        [t, y],
        [t, 0],
        [100, 0],
        [100, 100],
        [t, 100],
        [t, 100 - y],
        [0, 100 - y],
      ])
    },
    (v) => [...handleX('bar', 0, -1, 100)(v), ...handleY('shaft', 0, -0.5, 50)(v)],
    'inhibition repression T bar',
  )
  add(
    'tube',
    'Sample tube',
    0.51,
    { cap: ['Rim', 10, 3, 20, 1], tip: ['Cone length', 32, 12, 65, 1] },
    (v) =>
      poly([
        [0, 0],
        [100, 0],
        [100, v.cap],
        [90, v.cap],
        [90, 100 - v.tip],
        [58, 100],
        [42, 100],
        [10, 100 - v.tip],
        [10, v.cap],
        [0, v.cap],
      ]) +
      'M10 ' +
      v.cap +
      'H90',
    (v) => [...handleY('cap', 0)(v), ...handleY('tip', 90, -1, 100)(v)],
    'vial conical tube',
  )
  add(
    'pipette',
    'Pipette tip',
    0.37,
    { tip: ['Opening', 14, 2, 38, 1], shoulder: ['Shoulder height', 28, 8, 62, 1] },
    (v) =>
      poly([
        [0, 0],
        [100, 0],
        [100, v.shoulder],
        [82, v.shoulder + 8],
        [50 + v.tip / 2, 100],
        [50 - v.tip / 2, 100],
        [18, v.shoulder + 8],
        [0, v.shoulder],
      ]) +
      'M0 ' +
      v.shoulder +
      'H100',
    (v) => [...handleX('tip', 100, 0.5, 50)(v), ...handleY('shoulder', 100)(v)],
    'liquid pipette tip',
  )
  add(
    'flask',
    'Flask',
    0.9,
    { neck: ['Neck width', 31, 12, 65, 1], height: ['Neck height', 38, 12, 76, 1] },
    (v) => {
      const x = 50 - v.neck / 2,
        y = v.height
      return (
        'M' + x + ' 0H' + (100 - x) + 'V' + y + 'L98 89Q103 100 90 100H10Q-3 100 2 89L' + x + ' ' + y + 'Z'
      )
    },
    (v) => [...handleX('neck', 0, 0.5, 50)(v), ...handleY('height', 100)(v)],
    'glassware chemistry',
  )
  add(
    'lipid',
    'Phospholipid',
    0.4,
    { bend: ['Tail bend', 22, 0, 35, 1], size: ['Head size', 18, 12, 21, 1] },
    (v) =>
      ellipse(50, v.size, v.size * 2.35, v.size) +
      poly(
        [
          [34, v.size * 1.93],
          [34, 100],
        ],
        false,
      ) +
      poly(
        [
          [66, v.size * 1.93],
          [66, 67],
          [66 + v.bend, 83],
          [66 + v.bend, 100],
          [66 + v.bend, 83],
          [66, 67],
        ],
        false,
      ),
    (v) => [...handleY('size', 50, 2)(v), ...handleX('bend', 100, 1, 66)(v)],
    'membrane lipid',
  )
  add(
    'gel',
    'Gel schematic',
    1.32,
    {
      lanes: ['Lanes', 6, 1, 16, 1],
      wells: ['Bands per lane', 3, 1, 10, 1],
      seed: ['Variation', 8, 1, 1000, 1],
    },
    (v) => {
      let state = v.seed
      const rnd = () => {
        state = (state * 16807) % 2147483647
        return state / 2147483647
      }
      const w = 96 / v.lanes
      return (
        rect(0, 0, 100, 100) +
        seq(
          v.lanes,
          (i) =>
            rect(2 + w * (i + 0.2), 4, w * 0.6, 5) +
            seq(v.wells, (j) =>
              rect(2 + w * (i + 0.2), 13 + ((j + 0.1 + 0.44 * rnd()) * 82) / v.wells, w * 0.6, 2.4),
            ).join(''),
        ).join('')
      )
    },
    () => [],
    'schematic bands illustration',
  )
  add(
    'alignment',
    'Alignment sketch',
    2.35,
    {
      rows: ['Sequences', 6, 1, 24, 1],
      length: ['Length', 14, 2, 48, 1],
      gap: ['Gaps (%)', 15, 0, 60, 1],
      seed: ['Variation', 46, 1, 1000, 1],
    },
    (v) => {
      let state = v.seed
      const rnd = () => {
        state = (state * 16807) % 2147483647
        return state / 2147483647
      }
      const w = 100 / v.length,
        h = 100 / v.rows
      return seq(v.length * v.rows, (i) =>
        i % v.length && rnd() * 100 < v.gap
          ? ''
          : rect((i % v.length) * w, h * Math.floor(i / v.length), 0.76 * w, 0.7 * h),
      ).join('')
    },
    () => [],
    'illustration blocks bioinformatics sequence gaps',
  )
  const info = (type) => {
    check(defs.has(type), 'Choose a shape from the library.')
    return defs.get(type)
  }
  function validate(v) {
    const fields = info(v?.type).fields
    const values = {}
    check(v.values == null || (typeof v.values === 'object' && !Array.isArray(v.values)))
    for (const k of Object.keys(v.values || {}))
      check(Object.hasOwn(fields, k), 'Unknown shape setting ' + k.slice(0, 40) + '.')
    for (const [k, [label, def, min, max, step]] of Object.entries(fields)) {
      const n = v.values?.[k] ?? def
      check(
        Number.isFinite(n) && n >= min && n <= max && (step !== 1 || Number.isInteger(n)),
        label + ' must be ' + (step === 1 ? 'an integer ' : '') + 'between ' + min + ' and ' + max + '.',
      )
      values[k] = n
    }
    return { type: v.type, values }
  }
  const describe = (type) => {
    const { label, category, ratio, fields, tags } = info(type)
    return {
      type,
      label,
      category,
      ratio,
      tags,
      settings: Object.fromEntries(
        Object.entries(fields).map(([k, [label, value, min, max, step]]) => [
          k,
          { label, value, min, max, step },
        ]),
      ),
    }
  }
  const list = (a = {}) => {
    const query = String(a.query || '')
      .trim()
      .toLowerCase()
      .split(/\s+/)
    return [...defs.values()]
      .filter(
        (v) =>
          (!a.type || v.type === a.type) &&
          (!a.category || v.category === a.category) &&
          query.every((t) => [v.type, v.label, v.category, v.tags].join(' ').toLowerCase().includes(t)),
      )
      .map((v) => describe(v.type))
  }
  const defaults = (type) => validate({ type })
  const categories = [...new Set([...defs.values()].map((v) => v.category))]
  function geometry(raw, box) {
    const parametric = validate(raw)
    const d = info(raw.type).draw(parametric.values)
    check(typeof d === 'string' && d.length <= 250000 && /^[Mm][MmZzLlHhVvCcSsQqTtAa0-9eE+.,\s-]+$/.test(d))
    const native = { parametric, d, matrix: [0.01, 0, 0, 0.01, 0, 0], evenOdd: true }
    if (box && box.w > 0.01 && box.h > 0.01) {
      const shape = PathStudio.from({ ...native, kind: 'path', x: 0, y: 0, w: box.w, h: box.h })
      // A cubic control polygon may exceed its nominal box at extreme
      // parameter values. Keep all painted geometry inside the editing frame.
      const bounds = shape.bounds.clone()
      if (
        bounds.x < -0.00001 ||
        bounds.y < -0.00001 ||
        bounds.right > box.w + 0.00001 ||
        bounds.bottom > box.h + 0.00001
      ) {
        const x = Math.min(bounds.x, 0),
          y = Math.min(bounds.y, 0)
        shape.translate([-x, -y])
        shape.scale(
          box.w / (Math.max(box.w, bounds.right) - x),
          box.h / (Math.max(box.h, bounds.bottom) - y),
          [0, 0],
        )
      }
      native.d = shape.getPathData(null, 6)
      native.matrix = [1 / box.w, 0, 0, 1 / box.h, 0, 0]
    }
    return native
  }
  const handles = (v) => info(v.type).handles(v.values)
  const drag = (v, i, x, y) => {
    const t = handles(v)[i]
    const [label, def, min, max, step] = info(v.type).fields[t.field]
    let value
    if (t.axis === 'angle' || t.axis === 'sweep') {
      value = (Math.atan2(y - 50, x - 50) * 180) / Math.PI - t.offset
      if (t.axis === 'sweep') value = ((value % 360) + 360) % 360 || 360
    } else value = ((t.axis === 'x' ? x : y) - t.offset) / t.factor
    return validate({
      type: v.type,
      values: {
        ...v.values,
        [t.field]: Math.min(max, Math.max(min, round(Math.round(value / step) * step))),
      },
    })
  }
  const style = (o, a) => {
    const color = (key, v) => {
      check(typeof v === 'string' && /^#[a-f\d]{6}$/i.test(v), 'Use a hex color for ' + key + '.')
      o[key] = v
    }
    if (a.color) color('color', a.color)
    if (a.stroke === null) delete o.stroke
    else if (a.stroke) color('stroke', a.stroke)
    if (a.noFill != null) {
      if (a.noFill) o.noFill = true
      else delete o.noFill
    }
    if (a.width != null) {
      check(
        Number.isFinite(a.width) && a.width >= 0.1 && a.width <= 100,
        'Set a stroke width from 0.1 to 100 px.',
      )
      o.weight = Math.min(100, Math.max(0.1, a.width / Appearance.strokeFactor(o)))
    }
    if (a.rot != null) {
      check(Number.isFinite(a.rot) && Math.abs(a.rot) <= 3600)
      o.rot = a.rot
    }
    return o
  }
  function insert(doc, a, put) {
    const { ratio, label } = info(a.type)
    const w =
      a.w ?? (a.h != null ? a.h * ratio : Math.max(28, Math.min(doc.w * 0.34, doc.h * 0.28 * ratio)))
    const h = a.h ?? w / ratio
    check(
      [w, h].every((x) => Number.isFinite(x) && x > 0.01 && x <= 50000),
      'Choose a valid shape size.',
    )
    const v = geometry(a, { w, h })
    const o = put(
      doc,
      'path',
      { ...a, w, h },
      w,
      h,
      { ...v, layerName: label, join: 'round', cap: 'round', color: '#9FCEEF', stroke: '#396DA3' },
      false,
    )
    return style(o, { width: 2, ...a })
  }
  function revise(o, a) {
    check(o.kind === 'path' && o.parametric, 'Select an editable shape.')
    const v = o.parametric
    if (a.action === 'convert') {
      delete o.parametric
      return o
    }
    const type = a.type || v.type
    const values = { ...(type === v.type && !a.reset ? v.values : {}), ...a.values }
    if (type !== v.type && o.layerName === info(v.type).label) o.layerName = info(type).label
    const width = o.weight != null ? o.weight * Appearance.strokeFactor(o) : null
    for (const [key, pos] of [
      ['w', 'x'],
      ['h', 'y'],
    ])
      if (a[key] != null) {
        check(Number.isFinite(a[key]) && a[key] > 0.01 && a[key] <= 50000, 'Choose a valid shape size.')
        o[pos] += (o[key] - a[key]) / 2
        o[key] = a[key]
      }
    for (const key of ['x', 'y'])
      if (a[key] != null) {
        check(Number.isFinite(a[key]))
        o[key] = a[key]
      }
    Object.assign(o, geometry({ type, values }, o))
    if (width != null) o.weight = Math.min(100, Math.max(0.1, width))
    return style(o, a)
  }
  const guide = () => ({
    actions: ['insert', 'update', 'convert'],
    categories,
    usage:
      'Call browse_shapes with a query, category or exact type to see the adjustable values. Insert a shape with type, values and optional box x,y,w,h. Use action update to change values or the type without replacing the object. Stroke width is in pixels. Set stroke to null to remove. Set reset=true for defaults. Action convert keeps an ordinary path.',
    types: [...defs.keys()],
  })
  return {
    validate,
    defaults,
    list,
    describe,
    info,
    geometry,
    handles,
    drag,
    insert,
    revise,
    categories,
    guide,
  }
})()
