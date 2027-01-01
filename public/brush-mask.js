// Stored brush paths are local to the layer. Generate dab positions by arc
// length so opacity and flow do not depend on pointer event frequency.
const BrushMask = (() => {
  const maxStrokes = 128,
    maxPoints = 8192,
    maxStroke = 2048,
    maxDabs = 8192
  const actions = [
    'addStroke',
    'updateStroke',
    'removeStroke',
    'moveStroke',
    'duplicateStroke',
    'clearStrokes',
  ]
  const bases = ['show', 'hide']
  const pressure = ['off', 'size', 'flow', 'both']
  const defaults = {
    mode: 'hide',
    size: 0.12,
    hardness: 0.65,
    opacity: 1,
    flow: 1,
    spacing: 0.15,
    aspect: 1,
    angle: 0,
    pressure: 'size',
  }
  const flip = (mode) => (mode === 'hide' ? 'show' : 'hide')
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
  const round = (n) => Math.round(n * 1e5) / 1e5
  function read(v, { check, n, pick, obj, bool }) {
    const base = pick(v.base ?? 'show', bases)
    const list = v.strokes ?? []
    check(Array.isArray(list) && list.length <= maxStrokes, 'Use up to 128 brush strokes per mask.')
    let count = 0
    const strokes = list.map((s) => {
      obj(s, 'mode size hardness opacity flow spacing aspect angle pressure points hidden')
      check(
        Array.isArray(s.points) && s.points.length > 0 && s.points.length <= maxStroke,
        'Draw a stroke of 1–2,048 points.',
      )
      count += s.points.length
      check(count <= maxPoints, 'Use up to 8,192 points per mask.')
      return {
        mode: pick(s.mode ?? flip(base), bases),
        size: n(s.size ?? defaults.size, 0.0001, 4),
        hardness: n(s.hardness ?? defaults.hardness),
        flow: n(s.flow ?? defaults.flow, 0.01, 1),
        opacity: n(s.opacity ?? defaults.opacity),
        spacing: n(s.spacing ?? defaults.spacing, 0.02, 2),
        aspect: n(s.aspect ?? defaults.aspect, 0.05, 1),
        angle: n(s.angle ?? defaults.angle, -360, 360),
        pressure: pick(s.pressure ?? defaults.pressure, pressure),
        ...(s.hidden != null ? { hidden: bool(s.hidden) } : {}),
        points: s.points.map((p) => {
          check(
            Array.isArray(p) && (p.length === 2 || p.length === 3),
            'Give a mask point as [x, y] or [x, y, pressure].',
          )
          return [n(p[0], -2, 3), n(p[1], -2, 3), ...(p.length === 3 ? [n(p[2])] : [])]
        }),
      }
    })
    return { base, strokes }
  }
  function edit(list, a, { index, check }) {
    const { action, section, values, stroke, to } = a
    check(['masks', 'effects'].includes(section), 'Choose a painted layer or effect mask.')
    const entry = list[index(a.index, list)]
    if (section === 'effects' && action === 'addStroke' && !entry.mask)
      entry.mask = { kind: 'brush', base: 'hide', strokes: [] }
    const m = section === 'effects' ? entry.mask : entry
    check(m?.kind === 'brush', 'Choose a brush mask.')
    if (action === 'clearStrokes') {
      m.strokes = []
      return
    }
    const rows = m.strokes
    if (action === 'addStroke') {
      rows.splice(index(stroke ?? rows.length, rows, true), 0, values)
      return
    }
    const i = index(stroke, rows)
    if (action === 'updateStroke') {
      check(values && typeof values === 'object' && !Array.isArray(values), 'Supply stroke settings.')
      rows[i] = { ...rows[i], ...values }
    } else if (action === 'removeStroke') rows.splice(i, 1)
    else if (action === 'duplicateStroke') rows.splice(i + 1, 0, structuredClone(rows[i]))
    else if (action === 'moveStroke') rows.splice(index(to, rows), 0, rows.splice(i, 1)[0])
  }
  const short = (o) => Math.max(0.01, Math.min(o.w, o.h))
  const real = (o, p) => [p[0] * o.w, p[1] * o.h, p[2] ?? 1]
  function line(o, s) {
    const points = s.points.map((p) => real(o, p))
    const width = short(o) * s.size
    const solid =
      s.flow === 1 &&
      s.hardness === 1 &&
      s.aspect === 1 &&
      s.spacing <= 0.25 &&
      (s.pressure === 'off' || points.every((p) => p[2] === 1))
    let distance = 0
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i]
      distance += Math.hypot(a[0] - b[0], a[1] - b[1])
      b[3] = distance
    }
    const step = width * s.aspect * s.spacing
    return { s, points, solid, width, distance, step, needed: solid ? 0 : Math.ceil(distance / step) + 1 }
  }
  function dabs({ s, points, width, distance, step, needed }, budget) {
    const count = Math.max(2, Math.floor(budget * needed))
    const stride = Math.max(step, distance / (count - 1))
    const parts = []
    const size = s.pressure === 'size' || s.pressure === 'both'
    const flow = s.pressure === 'flow' || s.pressure === 'both'
    let j = 0
    for (let i = 0; i < count; i++) {
      const pos = Math.min(i * stride, distance)
      while (j < points.length - 1 && (points[j][3] ?? 0) < pos) j++
      const b = points[j],
        a = points[Math.max(0, j - 1)]
      const start = a[3] ?? 0
      const t = b[3] > start ? (pos - start) / (b[3] - start) : 0
      const x = round(a[0] + t * (b[0] - a[0])),
        y = round(a[1] + t * (b[1] - a[1]))
      const p = clamp(a[2] + t * (b[2] - a[2]), 0, 1)
      const r = round(width * 0.5 * (size ? p : 1)),
        alpha = round(s.flow * (flow ? p : 1))
      if (r > 0 && alpha > 0) {
        const transform = s.aspect === 1 ? '' : ` transform="rotate(${s.angle} ${x} ${y})"`
        const shape =
          s.aspect === 1
            ? `circle cx="${x}" cy="${y}" r="${r}"`
            : `ellipse cx="${x}" cy="${y}" rx="${r}" ry="${round(r * s.aspect)}"${transform}`
        parts.push(`<${shape}${alpha === 1 ? '' : ' opacity="' + alpha + '"'}/>`)
      }
      if (pos >= distance || distance - pos < stride * 0.35) break
    }
    return parts.join('')
  }
  function draw(o, m, id) {
    const records = m.strokes.filter((s) => !s.hidden && s.opacity > 0).map((s) => line(o, s))
    const total = records.reduce((n, r) => n + r.needed, 0)
    const budget = Math.min(1, (maxDabs - 2 * records.length) / Math.max(1, total))
    const ramps = new Map()
    const defs = [],
      body = []
    for (const l of records) {
      const { s, points, width } = l
      const color = (s.mode === 'show') !== m.invert ? 'white' : 'black'
      let inside
      if (l.solid) {
        const [x, y] = points[0]
        if (!l.distance) inside = `<circle cx="${x}" cy="${y}" r="${width / 2}" fill="${color}"/>`
        else {
          const d = points.map(([x, y]) => round(x) + ' ' + round(y)).join('L')
          inside = `<path d="M${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`
        }
      } else {
        let fill = color
        if (s.hardness < 1) {
          const key = color + s.hardness
          if (!ramps.has(key)) {
            const token = id + '-tip' + ramps.size
            defs.push(
              `<radialGradient id="${token}"><stop offset="${s.hardness}" stop-color="${color}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`,
            )
            ramps.set(key, 'url(#' + token + ')')
          }
          fill = ramps.get(key)
        }
        inside = `<g fill="${fill}">${dabs(l, budget)}</g>`
      }
      body.push(s.opacity === 1 ? inside : `<g opacity="${s.opacity}">${inside}</g>`)
    }
    return { defs: defs.join(''), body: body.join('') }
  }
  const guide = {
    usage:
      'A mask of kind brush has base show or hide and an ordered array of strokes. Each stroke reveals (mode show) or erases (mode hide). For an effect set its mask to a brush mask with base hide, or to null to clear. A mask and a color range multiply.',
    editing:
      'Use section masks or effects and zero-based index to target a mask. addStroke with values appends or inserts before stroke, creating a new hidden-base brush mask when an effect has none. For revisions pass stroke and values to updateStroke, or use removeStroke, duplicateStroke, moveStroke with to, or clearStrokes. Up to 128 strokes, 2,048 points per stroke and 8,192 in one mask.',
    settings:
      'Points are [x, y, pressure?] with x and y fractions of the unrotated layer and optional pressure 0–1. Size is diameter relative to the shorter edge, 0.0001–4. Opacity caps the stroke, flow sets opacity per dab, hardness the solid radius, aspect the short to long tip ratio, spacing the step in short tip diameters (0.02–2) and angle is in degrees. Pressure controls size, flow, both or off.',
    example: {
      kind: 'brush',
      base: 'show',
      strokes: [
        {
          ...defaults,
          points: [
            [0.2, 0.3],
            [0.75, 0.65],
          ],
        },
      ],
    },
    actions,
    pressure,
  }
  return { read, draw, edit, actions, guide, defaults, flip, short, maxStroke, maxStrokes, maxPoints }
})()
