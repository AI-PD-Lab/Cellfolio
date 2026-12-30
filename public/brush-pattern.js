// Placed repeats are a compact recipe. The browser, vector export, MCP
// inspection and releasing a pattern into individual layers share this plan.
const BrushPattern = (() => {
  function check(v, msg = 'Check the pattern settings.') {
    if (!v) throw Error(msg)
  }
  function number(v, l, r) {
    check(Number.isFinite(v) && v >= l && v <= r, 'Use a value between ' + l + ' and ' + r + '.')
    return v
  }
  function placements(list) {
    check(Array.isArray(list) && list.length > 0 && list.length <= 241, 'Keep one to 241 repeats.')
    return list.map((m) => {
      check(m && typeof m === 'object' && typeof (m.flip ?? false) === 'boolean')
      return {
        at: number(m.at, 0, 1),
        scale: number(m.scale ?? 1, 0.01, 6),
        side: number(m.side ?? 0, -5, 5),
        turn: number(m.turn ?? 0, -360, 360),
        flip: !!m.flip,
      }
    })
  }
  function generate(o, count) {
    const n = count + (o.closed ? 0 : 1)
    return Array.from({ length: n }, (_, i) => ({ at: i / count, scale: 1, turn: 0, side: 0, flip: false }))
  }
  function plan(o, source, g = BioBrush.spine(o)) {
    const { samples, length, closed } = g,
      unit = o.unit || 32,
      ratio = (source?.w || 1) / (source?.h || 1)
    const w = unit * Math.min(1, ratio),
      h = unit * Math.min(1, 1 / ratio)
    const count = Math.max(
      closed ? 3 : 1,
      Math.min(240, Math.round(length / Math.max(1, w * (o.spacing || 1)))),
    )
    const placements = o.placements || generate(o, count)
    const stamps = placements.map((m) => {
      const distance = m.at * length
      let i = 1,
        j = samples.length - 1
      while (i < j) {
        const k = (i + j) >> 1
        if (samples[k].d < distance) i = k + 1
        else j = k
      }
      const prev = samples[i - 1],
        next = samples[i]
      const f = (distance - prev.d) / (next.d - prev.d || 1)
      const theta = Math.atan2(next.y - prev.y, next.x - prev.x)
      const angle = (o.follow === false ? 0 : (theta * 180) / Math.PI) + (o.offset || 0) + m.turn
      const amount = m.side * unit * (o.flipY ? -1 : 1)
      return {
        ...m,
        x: prev.x + f * (next.x - prev.x) - Math.sin(theta) * amount,
        y: prev.y + f * (next.y - prev.y) + Math.cos(theta) * amount,
        angle,
        flip: !!o.flipY !== m.flip,
      }
    })
    return { ...g, w, h, placements, stamps }
  }
  function inspect(o, a, index, g) {
    const p = plan(o, index.get(o.key), g),
      i = number(a.offset ?? 0, 0, 2600),
      n = number(a.limit ?? 80, 1, 2600)
    return {
      key: o.key,
      unit: o.unit,
      spacing: o.spacing,
      offset: o.offset,
      follow: o.follow,
      pinned: !!o.placements,
      total: p.stamps.length,
      positions: p.stamps.slice(i, i + n),
    }
  }
  return { placements, plan, inspect }
})()
