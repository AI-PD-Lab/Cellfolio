// Narrow gradient edits are resolved on the saved layer, so chat doesn't
// have to receive the artwork, hidden paints, other stops or a local mask.
const GradientEdit = (() => {
  const check = (v, m = 'Check the gradient settings.') => {
    if (!v) throw Error(m)
  }
  const record = (o, keys) =>
    check(
      o &&
        typeof o === 'object' &&
        !Array.isArray(o) &&
        Object.keys(o).length &&
        Object.keys(o).every((k) => keys.split(' ').includes(k)),
    )
  const num = (x, lo = 0, hi = 1) =>
    check(Number.isFinite(x) && x >= lo && x <= hi, 'Use a value from ' + lo + ' to ' + hi + '.')
  const index = (x, n) =>
    check(Number.isInteger(x) && x >= 0 && x < n, 'Choose an existing entry in the gradient.')
  function validate(o) {
    record(o, 'section action index values')
    check(
      o.action === 'gradient' && ['paints', 'effects'].includes(o.section),
      'Choose a paint or an overlay.',
    )
    index(o.index, 16)
    const v = o.values
    record(v, 'angle turn length aspect shear reverse reverseStops stop insert remove')
    if ('angle' in v) num(v.angle, -360, 360)
    if ('turn' in v) num(v.turn, -360, 360)
    check(!('turn' in v && 'angle' in v), 'Choose an absolute angle or a relative turn.')
    if ('length' in v) num(v.length, 0.0001, 30)
    if ('aspect' in v) num(v.aspect, 0.01, 100)
    if ('shear' in v) num(v.shear, -89.9, 89.9)
    if ('reverse' in v) check(v.reverse === true || v.reverse === false || v.reverse === 'toggle')
    if ('reverseStops' in v) check(v.reverseStops === true)
    check(
      ['stop', 'insert', 'remove', 'reverseStops'].filter((k) => k in v).length <= 1,
      'Change one stop or reverse the colors at a time.',
    )
    if ('remove' in v) index(v.remove, 20)
    for (const k of ['stop', 'insert']) {
      if (!(k in v)) continue
      const s = v[k]
      if (k === 'stop') {
        record(s, 'index at color opacity midpoint')
        index(s.index, 20)
        check(Object.keys(s).length > 1, 'Choose a color, opacity, position or midpoint for the stop.')
      } else {
        record(s, 'at color opacity midpoint')
        check('at' in s && 'color' in s, 'Choose a position and a color for the new stop.')
      }
      if ('at' in s) num(s.at)
      if ('opacity' in s) num(s.opacity)
      if ('midpoint' in s) num(s.midpoint, 0.01, 0.99)
      if ('color' in s)
        check(
          typeof s.color === 'string' && /^#[a-f\d]{6}$/i.test(s.color),
          'Choose a six-digit hex color.',
        )
    }
  }
  function axes(p) {
    const dx = p.end[0] - p.start[0],
      dy = p.end[1] - p.start[1]
    return { angle: (Math.atan2(dy, dx) * 180) / Math.PI, length: Math.hypot(dx, dy) }
  }
  function direction(p, v) {
    const { angle, length } = axes(p)
    const a = ((v.angle ?? angle + (v.turn || 0)) * Math.PI) / 180
    const r = v.length ?? length
    const end = [p.start[0] + r * Math.cos(a), p.start[1] + r * Math.sin(a)]
    check(r > 1e-8, 'Move the gradient end away from its start.')
    check(
      end.every((n) => Math.abs(n) <= 10 + 1e-10),
      'The end would be outside the editable area. Shorten the axis first.',
    )
    return end.map((x) => Math.max(-10, Math.min(10, x)))
  }
  function reverse(stops) {
    return stops.map((_, i) => {
      const j = stops.length - 1 - i,
        [at, c, a] = stops[j],
        mid = stops[j - 1]?.[3]
      return [1 - at, c, a, ...(mid == null ? [] : [Math.max(0.01, Math.min(0.99, 1 - mid))])]
    })
  }
  function patch(o, spec) {
    validate(spec)
    const p = o.appearance?.[spec.section]?.[spec.index]
    check(
      p &&
        !p.hidden &&
        p.stops &&
        FieldPaint.ramps.includes(p.type) &&
        ['stroke', 'fill', 'gradientOverlay'].includes(p.kind),
      'Choose a visible gradient fill, stroke or overlay.',
    )
    const v = spec.values,
      values = {}
    if ('angle' in v || 'length' in v || 'turn' in v) values.end = direction(p, v)
    if ('aspect' in v) {
      check(['radial', 'conical'].includes(p.type), 'Use a radial or conical gradient for an axis ratio.')
      if (p.type === 'radial') {
        num(v.aspect, 0.01, 10)
        values.radius = v.aspect
      } else values.aspect = v.aspect
    }
    if ('shear' in v || 'reverse' in v) {
      check(p.type === 'conical', 'Only conical gradients have a sweep and a shear angle.')
      if ('shear' in v) values.shear = v.shear
      if ('reverse' in v) values.reverse = v.reverse === 'toggle' ? !p.reverse : v.reverse
    }
    if (v.reverseStops) values.stops = reverse(p.stops)
    if (v.stop || v.insert || 'remove' in v) {
      const list = structuredClone(p.stops)
      if ('remove' in v) {
        index(v.remove, list.length)
        check(list.length > 2, 'Leave at least two stops in the gradient.')
        list.splice(v.remove, 1)
      } else {
        const s = v.stop || v.insert
        let i = s.index
        if (v.insert) {
          check(list.length < 20, 'Use at most 20 stops.')
          i = list.findLastIndex(([t]) => t <= s.at) + 1
          list.splice(i, 0, [s.at, s.color, s.opacity ?? 1])
        } else index(i, list.length)
        const entry = list[i]
        if ('at' in s) {
          check(
            s.at >= (list[i - 1]?.[0] ?? 0) && s.at <= (list[i + 1]?.[0] ?? 1),
            'Keep the stop between its neighbors.',
          )
          entry[0] = s.at
        }
        if ('color' in s) entry[1] = s.color
        if ('opacity' in s) entry[2] = s.opacity
        if ('midpoint' in s) {
          check(i < list.length - 1, 'The last stop has no following midpoint.')
          entry[3] = s.midpoint
        }
      }
      values.stops = list
    }
    if (values.stops) values.color = values.stops[0][1]
    return { ...spec, action: 'update', values }
  }
  const guide = {
    target:
      'Use appearance action gradient, section paints or effects, and the zero-based index of a visible gradient on the selected layer. Only the requested settings change. Keep the existing type and any mask.',
    axes: 'Set values.angle (clockwise degrees from the horizontal before object scaling) or turn (relative degrees). length is the distance from the fixed start to the end in local fractions. Use aspect for a radial or conical gradient. Conical also takes shear in degrees and reverse as true, false or toggle.',
    stops:
      'Use values.stop with zero-based index and any of at, color, opacity and midpoint. Use insert with at and color, remove with a zero-based index or reverseStops true to reverse colors. Positions and opacity run from 0 to 1. The midpoint to the next stop runs from 0.01 to 0.99.',
    example: {
      action: 'gradient',
      section: 'paints',
      index: 0,
      values: { turn: 15, stop: { index: 1, color: '#448D82', opacity: 0.8 } },
    },
  }
  return { axes, direction, reverse, validate, patch, guide }
})()
