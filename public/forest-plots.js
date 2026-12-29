// Forest plots keep the numeric limits, study weights and summary estimates.
// The chart is rebuilt for each page size so the table and plotted rows agree.
const ForestPlots = (() => {
  function check(p, valid, whole) {
    const first = p.series[0],
      rows = first.points
    valid(
      p.series.length === 1 && rows.length <= 50 && first.labels?.length === rows.length,
      'Name every study and show up to 50 rows per forest plot.',
    )
    const ratio = rows[0][5]
    valid(
      rows.every(
        ([value, lo, hi, w, type, mode]) =>
          lo <= value &&
          value <= hi &&
          w >= 0 &&
          whole(type, 0, 2) &&
          whole(mode, 0, 1) &&
          mode === ratio &&
          (!mode || lo > 0),
      ),
      'Check the study estimates, interval limits, weights and scale.',
    )
  }
  function draw(c, g, u) {
    const {
      s,
      W,
      fs,
      top,
      bottom,
      ink,
      mute,
      hair,
      accent,
      marker,
      rect,
      path,
      xy,
      line,
      label,
      bg,
      pen,
      tone,
    } = g
    const main = u.active[0],
      p = c.plot
    const items = main.points.map(([v, lo, hi, w, type], index) => ({
      v,
      lo,
      hi,
      w,
      type,
      name: main.labels[index],
    }))
    const ratio = main.points[0][5] === 1,
      display = s.forestValues !== false,
      weight = !p.hideWeights && s.forestWeights !== false
    const ref = s.forestReference ?? (ratio ? 1 : 0)
    const showRef = s.forestNull !== false
    if (ratio && showRef && ref <= 0) throw Error('Use a positive reference for a ratio.')
    const transform = ratio ? Math.log2 : (v) => v
    const undo = ratio ? (v) => 2 ** v : (v) => v
    const bounds = items.flatMap((t) => [t.lo, t.hi])
    if (showRef) bounds.push(ref)
    if (ratio && ((s.xMin ?? 1) <= 0 || (s.xMax ?? 1) <= 0)) throw Error('Use positive limits for a ratio.')
    const num = (v) => u.format(v, { ...s, digits: s.digits ?? 3 })
    const range = (t) => (t.type === 2 ? '' : num(t.v) + '  ') + '[' + num(t.lo) + ', ' + num(t.hi) + ']'
    const f = Math.min(fs, ((bottom - top - 4.9 * fs - 12) / items.length) * 0.73)
    if (f < 6.5) throw Error('Reduce the font size or show fewer studies on this page.')
    const heading = s.forestHeading ?? p.rowLabels?.[0] ?? 'Estimate [interval]'
    const margin = 17
    const names = Math.min(W * 0.25, Math.max(76, ...items.map((t) => u.estimate(t.name, f) + 14)))
    const right = display
      ? Math.min(
          W * 0.3,
          Math.max(...items.map((t) => u.estimate(range(t), f * 0.9)), u.estimate(heading, f * 0.91)) + 14,
        )
      : 0
    const last = weight ? Math.max(63, f * 4.85) : 0
    const L = margin + names + 8,
      R = W - margin - right - last - 9
    const T = top + fs * 2.15,
      B = bottom - fs * 2.9
    if (R - L < 110 || T >= B) throw Error('Choose a wider forest plot or hide one of the columns.')
    const spacing = (B - T) / items.length
    const expanded = showRef ? bounds : items.flatMap((t) => [t.lo, t.hi])
    const ax = u.axis(
      transform(Math.min(...expanded)),
      transform(Math.max(...expanded)),
      'linear',
      {
        min: s.xMin == null ? undefined : transform(s.xMin),
        max: s.xMax == null ? undefined : transform(s.xMax),
        padding: 0.075,
      },
      Math.max(3, Math.floor((R - L) / 70)),
    )
    const X = (value) => L + (R - L) * (s.invertX ? 1 - ax.map(transform(value)) : ax.map(transform(value)))
    const axisTitle = s.x ?? p.x
    const nameX = margin + 3,
      valueX = R + 15,
      wtX = W - margin - 2
    label(nameX, T - 0.72 * fs, s.y ?? p.y ?? 'Study', f * 0.96, 'start', ink, true, names)
    if (display) label(valueX, T - 0.72 * fs, heading, f * 0.9, 'start', ink, true, right - 5)
    if (weight) label(wtX, T - 0.72 * fs, 'Weight', f * 0.9, 'end', ink, true, last)
    line(margin, T, W - margin, T, hair, 1.3)
    const mainColor = s.accent || main.color
    const summary = s.high || tone(2).color
    const maxWeight = Math.max(1e-12, ...items.filter((t) => !t.type).map((t) => t.w))
    const half = Math.min(spacing * 0.34, s.dot ?? 7.4)
    const width = s.weight ?? 1.55
    if (s.forestBands !== false)
      items.forEach((t, i) => {
        const y = T + spacing * i
        if (t.type === 1 || (!t.type && i % 2 === 1))
          rect(
            margin,
            y + 0.35,
            W - 2 * margin,
            spacing - 0.7,
            u.mix(bg, t.type ? summary : mute, t.type ? 0.083 : 0.048),
          )
      })
    let lastEnd = -Infinity
    const ticks = ax.ticks
      .map((raw) => ({ pos: L + (R - L) * (s.invertX ? 1 - ax.map(raw) : ax.map(raw)), v: undo(raw) }))
      .sort((a, b) => a.pos - b.pos)
    for (const { pos, v } of ticks) {
      if (!Number.isFinite(v) || pos < L - 0.1 || pos > R + 0.1) continue
      const title = num(Math.abs(v) < 1e-12 && !ratio ? 0 : v)
      const size = u.estimate(title, f * 0.85)
      if (pos - size / 2 < lastEnd + 6 || size > (R - L) * 0.48) continue
      lastEnd = pos + size / 2
      if (s.grid === 'major' || s.grid === 'both') line(pos, T, pos, B, hair, 0.8)
      line(pos, B, pos, B + 5, ink, 1.1)
      label(pos, B + fs * 1.35, title, f * 0.85, 'middle', mute, false, (R - L) * 0.48)
    }
    if (showRef && X(ref) >= L && X(ref) <= R) line(X(ref), T, X(ref), B, s.lineColor || mute, pen, 'dash')
    for (const [i, t] of items.entries()) {
      const y = T + spacing * (i + 0.5),
        bold = t.type === 1
      const col = bold ? summary : mainColor
      const center = X(t.v)
      const [a, b] = [X(t.lo), X(t.hi)].sort((a, b) => a - b)
      const x1 = u.clamp(a, L, R),
        x2 = u.clamp(b, L, R)
      label(nameX, y + 0.34 * f, t.name, f, 'start', bold ? col : t.type ? mute : ink, bold, names)
      if (display)
        label(valueX, y + 0.32 * f, range(t), f * 0.9, 'start', bold ? col : ink, bold, right - 4)
      if (weight && (!t.type || (bold && t.w > 0)))
        label(
          wtX,
          y + 0.32 * f,
          u.format(t.w / 100, { format: 'percent', digits: 1 }),
          f * 0.9,
          'end',
          bold ? col : mute,
          bold,
          last,
        )
      if (b < L || a > R) {
        const x = b < L ? L : R,
          d = b < L ? 1 : -1
        path('M' + xy(x + d * 5, y - 3) + 'L' + xy(x, y) + 'L' + xy(x + d * 5, y + 3), col, 1.5)
        continue
      }
      const tick = (x, clip, dir) => {
        if (clip)
          path('M' + xy(x + dir * 6, y - 3.5) + 'L' + xy(x, y) + 'L' + xy(x + dir * 6, y + 3.5), col, 1.4)
        else if (t.type === 2 || s.forestCaps !== false)
          line(x, y - spacing * 0.14, x, y + spacing * 0.14, col, width)
      }
      if (bold && center >= L && center <= R) {
        const size = Math.min(spacing * 0.32, 7)
        path(
          'M' + xy(x1, y) + 'L' + xy(center, y - size) + 'L' + xy(x2, y) + 'L' + xy(center, y + size) + 'Z',
          col,
          1.1,
          s.hollow ? bg : col,
        )
        if (a < L) tick(L, true, 1)
        if (b > R) tick(R, true, -1)
      } else {
        line(x1, y, x2, y, col, t.type === 2 ? width + 1 : width, t.type === 2 ? 'dash' : 'solid')
        tick(x1, a < L, 1)
        tick(x2, b > R, -1)
        if (!t.type && center >= L && center <= R && t.w > 0) {
          const radius = half * (s.forestArea === false ? 1 : Math.sqrt(t.w / maxWeight))
          marker(center, y, radius, s.symbol || 'square', col, s.hollow)
        }
      }
    }
    line(L, B, R, B, ink, pen)
    label((L + R) / 2, bottom - 1, axisTitle, f, 'middle', ink, true, R - L + 30)
  }
  SpecialPlots.register('forest', { forestRows: 6 }, check, draw)
  return { check, draw }
})()
