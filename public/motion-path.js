// Path coordinates come from the original page. A playback frame can move
// objects without moving or copying the guide itself. Sample by distance,
// independent of the number and spacing of the artist's nodes.
const MotionPath = (() => {
  const cache = new Map()
  function candidate(o) {
    return !!(
      o &&
      (o.kind === 'strand' ||
        (Routes.line(o) && !o.route?.branch && !o.from && !o.to && !o.brush) ||
        Appearance.shape(o))
    )
  }
  function geometry(o) {
    if (InkStudio.shape(o)) return InkStudio.spine(o)
    if (o.kind !== 'strand') return PathStudio.from(o)
    const scope = PathStudio.scope()
    const p = new scope.Path({
      segments: BioBrush.spine(o).samples.map(({ x, y }) => [x, y]),
      insert: false,
    })
    p.translate([o.x, o.y])
    if (o.plane) p.transform(new scope.Matrix(...PlaneStudio.affine(o, true)))
    if (o.rot) p.rotate(o.rot, [o.x + o.w / 2, o.y + o.h / 2])
    return p
  }
  function path(o) {
    if (!candidate(o)) return null
    // Compare the values too. Inspector edits may mutate a layer in place.
    const signature = [
      o.kind,
      o.x,
      o.y,
      o.w,
      o.h,
      o.rot,
      o.d,
      o.rx,
      o.ry,
      o.bend,
      o.radius,
      o.smooth,
      o.closed,
      !!o.ribbon,
      JSON.stringify([
        o.plane,
        o.route,
        o.matrix,
        o.points,
        o.tangents,
        InkStudio.shape(o) && o.construction.parts,
      ]),
    ]
    const saved = cache.get(o.id)
    if (saved && signature.every((v, i) => v === saved.signature[i])) return saved.curve
    let curve
    try {
      const parts = PathStudio.paths(geometry(o))
      if (parts.length === 1 && parts[0].length > 0.01 && Number.isFinite(parts[0].length)) curve = parts[0]
    } catch {
      // A replacement may have multiple contours, or editing may temporarily
      // collapse a path. Preserve independent layer settings in those cases.
    }
    cache.delete(o.id)
    if (cache.size >= 24) cache.delete(cache.keys().next().value)
    cache.set(o.id, { signature, curve })
    return curve
  }
  const usable = (o) => !!path(o)
  const score = (o) =>
    Routes.line(o) || o.kind === 'strand' || InkStudio.shape(o)
      ? 0
      : o.kind === 'path' && o.noFill
        ? 1
        : o.noFill
          ? 2
          : 3
  function choices(objects, selected) {
    const priority = new Set(selected.map((o) => o.id))
    const rank = (o) => score(o) + (priority.has(o.id) ? 0 : 4)
    return objects
      .filter((o) => (selected.length > 1 || !priority.has(o.id)) && candidate(o))
      .sort((a, b) => rank(a) - rank(b))
  }
  function project(guide, x, y) {
    const curve = path(guide)
    if (!curve) return null
    const location = curve.getNearestLocation([x, y])
    return location ? Math.max(0, Math.min(1, location.offset / curve.length)) : null
  }
  function segment(guide, start, end) {
    const curve = path(guide)
    if (!curve) return null
    const n = Math.max(2, Math.min(128, Math.ceil((curve.length * Math.abs(end - start)) / 4)))
    return Array.from({ length: n + 1 }, (_, i) =>
      curve.getPointAt(curve.length * Math.min(1, Math.max(0, start + ((end - start) * i) / n))),
    )
  }
  function sample(guide, at) {
    const curve = path(guide)
    if (!curve) return null
    const distance = Math.min(1, Math.max(0, at)) * curve.length
    const point = curve.getPointAt(distance)
    if (!point) return null
    const tangent = curve.getTangentAt(distance)
    return { x: point.x, y: point.y, angle: tangent?.angle || 0 }
  }
  function place(o, pose, t, source) {
    if (!t) return pose
    const point = sample(source.get(t.guide), t.at)
    if (!point) return pose
    const angle = t.facing === 'fixed' ? 0 : point.angle + (t.facing === 'reverse' ? 180 : 0)
    const theta = (angle * Math.PI) / 180,
      c = Math.cos(theta),
      s = Math.sin(theta)
    return {
      ...pose,
      angle: pose.angle + angle,
      dx: pose.dx + point.x - (o.x + o.w / 2) + c * t.offsetX - s * t.offsetY,
      dy: pose.dy + point.y - (o.y + o.h / 2) + s * t.offsetX + c * t.offsetY,
    }
  }
  function mix(a, b, t) {
    const track = { guide: a.guide, facing: a.facing }
    for (const k of ['at', 'offsetX', 'offsetY']) track[k] = a[k] + (b[k] - a[k]) * t
    return track
  }
  function solve(o, a, b, t, source, blend) {
    if (!a) return b.track ? place(o, b, b.track, source) : b
    if (!a.track && !b.track) return blend(a, b, t)
    if (a.track && b.track && a.track.guide === b.track.guide) {
      const track = mix(a.track, b.track, t)
      const pose = blend(a, b, t)
      const start = place(o, pose, track, source)
      if (a.track.facing === b.track.facing) return start
      return blend(start, place(o, pose, { ...track, facing: b.track.facing }, source), t)
    }
    // Joining or leaving a guide interpolates between the displayed endpoints.
    return blend(place(o, a, a.track, source), place(o, b, b.track, source), t)
  }
  return { candidate, usable, choices, score, sample, project, segment, solve }
})()
