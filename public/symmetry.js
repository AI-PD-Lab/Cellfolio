// Orthogonal transforms about a page point. Mirrored and rotated copies
// remain normal layers with the editable source recorded by Sequences.
const Symmetry = (() => {
  function check(test, message = 'Check the symmetry settings.') {
    if (!test) throw Error(message)
  }
  const defaults = { spokes: 1, mirror: true, angle: 90 }
  const keys = ['centerX', 'centerY', 'spokes', 'mirror', 'angle']
  const radians = (deg) => (deg * Math.PI) / 180
  const norm = (a) => ((((a + 540) % 360) + 360) % 360) - 180
  const total = (p) => p.spokes * (p.mirror ? 2 : 1)
  function settings(raw, d) {
    check(
      raw &&
        typeof raw === 'object' &&
        !Array.isArray(raw) &&
        Object.keys(raw).every((k) => keys.includes(k)),
      'Use centerX, centerY, angle, spokes and mirror.',
    )
    const p = { ...defaults, centerX: (d?.w || 0) / 2, centerY: (d?.h || 0) / 2, ...raw }
    check(Number.isInteger(p.spokes) && p.spokes >= 1 && p.spokes <= 32, 'Choose 1–32 rotations.')
    check(
      typeof p.mirror === 'boolean' && total(p) > 1,
      'Choose at least two rotations or switch on Mirror.',
    )
    check(
      [p.centerX, p.centerY].every((v) => Number.isFinite(v) && Math.abs(v) <= 50000),
      'Place the center on or near the page.',
    )
    check(Number.isFinite(p.angle) && Math.abs(p.angle) <= 3600, 'Choose a mirror angle in degrees.')
    return p
  }
  const plan = (p) => settings(Object.fromEntries(keys.filter((k) => p[k] != null).map((k) => [k, p[k]])))
  function operation(p, i) {
    const reflected = p.mirror && !!(i % 2)
    const theta = ((p.mirror ? Math.floor(i / 2) : i) * 360) / p.spokes + (reflected ? p.angle * 2 : 0)
    const a = Math.cos(radians(theta)),
      b = Math.sin(radians(theta))
    const matrix = [a, b, reflected ? b : -b, reflected ? -a : a]
    const [c, d] = matrix.slice(2)
    const tx = p.centerX - a * p.centerX - c * p.centerY,
      ty = p.centerY - b * p.centerX - d * p.centerY
    const point = (x, y) => [x * a + y * c + tx, x * b + y * d + ty]
    return { reflected, theta, matrix: [...matrix, tx, ty], point }
  }
  function guide(p) {
    const n = total(p)
    return Array.from({ length: n }, (_, i) => operation(p, i))
  }
  // Reflect local geometry before applying page rotation, including the
  // centerline of a variable-width or editable compound path.
  const invert = ([a, b, c, d, e, f]) => [a, -b, c, -d, e, 1 - f]
  function mirror(v) {
    if (v.kind === 'path') {
      v.matrix = invert(v.matrix)
      for (const part of v.construction?.parts || []) part.matrix = invert(part.matrix)
      if (v.gradient?.angle) v.gradient.angle = -v.gradient.angle
    } else if (['line', 'arrow', 'leader'].includes(v.kind)) {
      v.ry = !v.ry
      if (v.bend) v.bend = -v.bend
      if (v.controls) v.controls = v.controls.map((value, i) => (i % 2 ? -value : value))
    } else if (v.kind === 'strand') {
      v.points = v.points.map(([x, y]) => [x, 1 - y])
      if (v.tangents) v.tangents = v.tangents.map((pair) => pair.map(([x, y]) => [x, -y]))
      v.flipY = !v.flipY
      v.offset = -v.offset
      if (v.placements) for (const m of v.placements) m.turn = -m.turn
      if (v.repeats?.turn && !v.placements) v.reflectedAngles = !v.reflectedAngles
    } else {
      v.flipY = !v.flipY
      if (v.skew) v.skew = -v.skew
      if (v.crop) {
        v.crop.y = Math.max(0, 1 - v.crop.y - v.crop.h)
        if (v.crop.points) v.crop.points = v.crop.points.map(([x, y]) => [x, 1 - y])
      }
    }
    return v
  }
  function copy(o, step) {
    const [cx, cy] = step.point(o.x + o.w / 2, o.y + o.h / 2)
    const q = structuredClone(o)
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
      'textPin',
      'heading',
      'hyperlink',
      'sequence',
    ])
      delete q[k]
    q.x = cx - q.w / 2
    q.y = cy - q.h / 2
    q.rot = norm(step.theta + (step.reflected ? -o.rot : o.rot))
    if (step.reflected) mirror(q)
    return q
  }
  function repeat(o, s) {
    check(
      Sequences.repeatable(o) && !o.route,
      'Select an independent drawing, brush stroke, icon, image or text layer.',
    )
    const p = plan(s),
      steps = guide(p),
      count = steps.length - 1
    check(count * JSON.stringify(o).length <= 8000000, 'Reduce the symmetry count or simplify the artwork.')
    return {
      count,
      dist: Math.hypot(o.x + o.w / 2 - p.centerX, o.y + o.h / 2 - p.centerY),
      build: (i) => copy(o, steps[i]),
    }
  }
  function create(d, sources, raw, linked = true) {
    const p = settings(raw, d)
    check(
      sources.length && (total(p) - 1) * sources.length + d.things.length <= 1500,
      'Choose artwork and keep the result within 1,500 layers.',
    )
    check(typeof linked === 'boolean', 'Choose whether copies stay linked.')
    const results = []
    for (const o of sources) {
      const rows = Sequences.apply(d, [o], { ...p, action: 'create', mode: 'symmetry' })
      if (!linked) for (const copy of rows) delete copy.sequence
      results.push(...rows)
    }
    return results
  }
  const examples = () => ({
    vertical: { spokes: 1, mirror: true, angle: 90 },
    horizontal: { spokes: 1, mirror: true, angle: 0 },
    radial: { spokes: 6, mirror: false },
    kaleidoscope: { spokes: 6, mirror: true, angle: 30 },
    center:
      'centerX and centerY default to the page center. Angle is the mirror axis in clockwise degrees from the horizontal. Each rotation adds a reflected partner when mirror is on. The source remains editable.',
  })
  return { defaults, settings, keys, guide, repeat, total, create, plan, copy, mirror, examples }
})()
