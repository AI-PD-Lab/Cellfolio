// Advanced axis formatting shared by all Cartesian plots. Per-series axis
// assignments use a paint index so intervals and estimates stay together.
const GraphAxes = (() => {
  const formats = [
    'auto',
    'fixed',
    'scientific',
    'percent',
    'engineering',
    'si',
    'duration',
    'clock',
    'days',
    'date',
    'yearMonth',
    'unix',
  ]
  const scales = ['linear', 'log', 'log2', 'sqrt', 'symlog', 'asinh', 'logit']
  const eligible = (p) =>
    p.series.every(
      (a) =>
        !['link', 'stack', 'stackArea', 'bridges', 'censor', 'pairR', 'heat', 'pie', 'donut'].includes(
          a.shape,
        ),
    ) && !p.risk?.length
  function customFormat(n, s, format) {
    if (s.format === 'percent' && s.digits == null && n > 0 && n < 1) {
      const delta = Math.min(n, 1 - n) * 100
      if (delta < 0.5)
        return format(n, { ...s, digits: Math.min(12, Math.ceil(-Math.log10(delta)) + 1) }, true)
    }
    if (!['engineering', 'si', 'duration', 'clock', 'days', 'date', 'yearMonth', 'unix'].includes(s.format))
      return format(n, s, true)
    let label = ''
    if (s.format === 'engineering' || s.format === 'si') {
      const power = n ? Math.floor(Math.log10(Math.abs(n)) / 3) * 3 : 0
      const ordinal = power / 3 + 8
      const si = ['y', 'z', 'a', 'f', 'p', 'n', 'µ', 'm', '', 'k', 'M', 'G', 'T', 'P', 'E', 'Z', 'Y']
      label = format(n / 10 ** power, { digits: s.digits ?? 4 }, true)
      if (s.format === 'si' && si[ordinal] != null) label += si[ordinal]
      else if (power) label += 'e' + power
    } else if (['date', 'yearMonth', 'unix'].includes(s.format)) {
      const date = new Date(Math.round(n * (s.format === 'unix' ? 1000 : 86400000)))
      if (!Number.isFinite(date.getTime())) throw Error('Use valid dates on the axis.')
      label = date.toISOString().slice(0, s.format === 'yearMonth' ? 7 : 10)
    } else {
      const k = Math.round(Math.abs(n) * (s.format === 'days' ? 86400 : s.format === 'clock' ? 3600 : 1))
      const pad = (v) => String(v).padStart(2, '0')
      label =
        (n < 0 ? '−' : '') +
        Math.floor(k / 3600) +
        ':' +
        pad(Math.floor(k / 60) % 60) +
        (s.format === 'clock' ? '' : ':' + pad(k % 60))
    }
    return (s.prefix || '') + label + (s.suffix || '')
  }
  function tickStyle(s, side) {
    const base = side === 'y'
    return {
      format: s[side + 'Format'] ?? (base ? s.format : 'auto'),
      digits: s[side + 'Digits'] ?? (side === 'right' ? undefined : s.digits),
      prefix: s[side + 'Prefix'] ?? (base ? s.prefix : ''),
      suffix: s[side + 'Suffix'] ?? (base ? s.suffix : ''),
    }
  }
  function labels(axis, side, s, format, defaultLabel) {
    const custom = (s.extraTicks || []).filter(
      (a) =>
        a.axis === side &&
        a.value >= axis.min &&
        a.value <= axis.max &&
        (!axis.contains || axis.contains(a.value)),
    )
    const close = (x, y) => Math.abs(x - y) <= Math.max(Math.abs(x), Math.abs(y), Number.MIN_VALUE) * 1e-12
    if (s[side + 'OnlyTicks']) axis.ticks = []
    for (const entry of custom) {
      if (!axis.ticks.some((n) => close(entry.value, n))) axis.ticks.push(entry.value)
    }
    if (!axis.ticks.length)
      throw Error(
        'Place a custom tick within the ' +
          (side === 'right' ? 'second' : side.toUpperCase()) +
          ' axis range.',
      )
    axis.ticks.sort((x, y) => x - y)
    const settings = tickStyle(s, side)
    const lab = (t) => {
      const name = custom.find((v) => close(t, v.value))?.label
      return name || defaultLabel?.(t) || customFormat(t, settings, format)
    }
    axis.custom = (t) => custom.some((v) => close(t, v.value))
    return lab
  }
  function dual(s, p, groups, base) {
    const mode = s.secondAxis ?? (groups.some((a) => a.axis === 'right') ? 'series' : 'none')
    const split = mode === 'series'
    if (split && !eligible(p))
      throw Error(
        'Use independent series for two Y scales. Linked pairs, stacks and survival curves need a shared axis.',
      )
    const right = new Set()
    if (split) {
      for (const a of groups) if (a.axis === 'right') right.add(a.paint)
      if (!right.size && new Set(groups.map((a) => a.paint)).size > 1 && !s.tones?.some((a) => a.axis))
        right.add(groups.at(-1).paint)
      if (!right.size || groups.every((a) => right.has(a.paint)))
        throw Error('Leave at least one visible series on each Y axis.')
    }
    if (mode === 'units' && s.rightFactor === 0) throw Error('Choose a nonzero conversion factor.')
    const pick = (a) => right.has(a.paint)
    const primary = groups.filter((a) => !pick(a)),
      secondary = groups.filter(pick)
    const tone = (arr) => (new Set(arr.map((a) => a.paint)).size === 1 ? arr[0]?.color : null)
    return {
      mode,
      split,
      pick,
      primary,
      secondary,
      left: s.leftColor || (split && tone(primary)) || null,
      right: s.rightColor || (split && tone(secondary)) || null,
    }
  }
  function other(g, s, y, rightData, dual, includeZero, tools, horizontal) {
    const { mode, split } = dual
    if (mode === 'none') return null
    const { axis, format, estimate } = tools
    const { fs, W, ink, mute, label, line, pen } = g
    const color = dual.right || s.lineColor || ink
    const title = s.rightTitle ?? (split ? dual.secondary[0].name : '')
    const offset = s.rightOffset ?? 0,
      mult = s.rightFactor ?? 1
    const change = (v) => v * mult + offset
    const flip = split ? s.invertRight : (s.invertY ?? tools.yFlip)
    let a
    if (split) {
      if (s.rightZero) rightData.push(0)
      const [lo, hi] = rightData.reduce(
        ([l, h], x) => [Math.min(l, x), Math.max(h, x)],
        [Infinity, -Infinity],
      )
      a = axis(
        lo,
        hi,
        s.rightScale,
        {
          min: s.rightMin,
          max: s.rightMax,
          step: s.rightStep,
          padding: 0.055,
          zero: includeZero || s.rightZero,
          nice: true,
        },
        s.rightTicks || 5,
      )
    } else {
      const lo = change(y.min),
        hi = change(y.max)
      if (!Number.isFinite(lo) || !Number.isFinite(hi) || lo === hi)
        throw Error('Choose a conversion that preserves the range.')
      a = {
        min: Math.min(lo, hi),
        max: Math.max(lo, hi),
        ticks: y.ticks.map(change),
        minor: y.minor.map(change),
        map: (t) => y.map((t - offset) / mult),
      }
    }
    const tick = labels(a, 'right', s, format)
    const maxW = Math.max(...a.ticks.map((t) => estimate(tick(t), fs)))
    const space = (title ? fs * 1.72 : 0) + (horizontal ? fs + 15 : Math.min(W * 0.185, maxW) + 19)
    const place = (value, L, R, T, B) => {
      const f = a.map(value),
        r = flip ? 1 - f : f
      return horizontal ? L + (R - L) * r : B - (B - T) * r
    }
    function draw(L, R, T, B, spans) {
      const size = horizontal ? R - L : B - T
      const pos = (v) => place(v, L, R, T, B)
      const span = size / Math.max(1, a.ticks.length)
      const every = Math.max(1, Math.ceil((horizontal ? Math.min(maxW + 7, 85) : fs * 1.15) / span))
      if (s.frame !== 'none') {
        spine(g, spans, horizontal ? T : R, horizontal, color, pen)
      }
      const mark = (v, n, width) => {
        const x = pos(v)
        if (horizontal) line(x, T - n, x, T, color, width)
        else line(R, x, R + n, x, color, width)
      }
      if (s.minor) for (const v of a.minor) mark(v, 3, pen * 0.7)
      for (const [j, v] of a.ticks.entries()) {
        if (s.frame !== 'none') mark(v, 4.4, pen)
        if (j % every && !a.custom(v)) continue
        if (horizontal)
          label(pos(v), T - 8, tick(v), fs, 'middle', dual.right || mute, s.bold, span * every - 3)
        else
          label(
            R + 10,
            pos(v) + fs * 0.35,
            tick(v),
            fs,
            'start',
            dual.right || mute,
            s.bold,
            Math.min(W * 0.185, maxW) + 4,
          )
      }
      if (title) {
        if (horizontal)
          label((L + R) / 2, T - space + fs, title, fs * 1.08, 'middle', color, true, size + 16)
        else
          label(R + space - fs * 0.5, (T + B) / 2, title, fs * 1.08, 'middle', color, true, size + 16, 90)
      }
    }
    return { axis: a, tick, flip, space, draw, place }
  }
  // Mark occupied cells once, then try positions along each reference line.
  // This keeps labels out of the samples without moving any measurements.
  function occupancy(g, groups, project, estimate) {
    if (
      !g.s.values &&
      !(g.s.labels !== false && groups.some((a) => a.labels?.length)) &&
      !g.s.references?.some((a) => a.label)
    )
      return () => [0, 0]
    const cell = 5,
      cols = Math.ceil(g.W / cell),
      rows = Math.ceil(g.H / cell),
      busy = new Uint8Array(cols * rows)
    function box(x, y, w, h, write) {
      const x0 = Math.max(0, Math.floor(x / cell)),
        x1 = Math.min(cols - 1, Math.floor((x + w) / cell))
      const y0 = Math.max(0, Math.floor(y / cell)),
        y1 = Math.min(rows - 1, Math.floor((y + h) / cell))
      let score = 0
      for (let j = y0; j <= y1; j++)
        for (let i = x0; i <= x1; i++) {
          if (write) busy[i + j * cols] = 1
          else score += busy[i + j * cols]
        }
      return score
    }
    for (const a of groups) {
      const radius = Math.max(2, a.dot || 4)
      let last = null
      const connected = ['line', 'linepoints', 'lineerror', 'smooth', 'dash'].includes(a.shape)
      for (const row of a.points) {
        const [x, y] = project(a, row)
        if (connected && last) {
          const n = Math.min(64, Math.ceil(Math.hypot(x - last[0], y - last[1]) / cell))
          for (let i = 1; i < n; i++)
            box(x + ((last[0] - x) * i) / n - 1, y + ((last[1] - y) * i) / n - 1, 2, 2, true)
        }
        box(x - radius, y - radius, radius * 2, radius * 2, true)
        last = [x, y]
      }
    }
    const offset = (x, y, text, size, align, vertical, length) => {
      const w = Math.min(length, estimate(text, size) * 1.13),
        h = size * 1.22
      const direction = align === 'start' ? 1 : align === 'end' ? -1 : 0
      const span = (length - w) * (direction ? 1 : 0.5)
      let best = [0, 0],
        least = Infinity,
        bounds
      for (let i = 0; i <= Math.ceil(span / cell); i++) {
        const d = Math.min(span, i * cell) * (direction || (i % 2 ? -1 : 1))
        const b = vertical
          ? [x - h * 0.8, y - d - w * (1 + direction) * 0.5, h, w]
          : [x + d - w * (1 - direction) * 0.5, y - h * 0.8, w, h]
        const score = box(...b, false) + i * 0.12
        if (score < least) {
          best = vertical ? [0, -d] : [d, 0]
          least = score
          bounds = b
        }
        if (!score) break
      }
      if (bounds) box(...bounds, true)
      return best
    }
    offset.point = (point, text, size, max, prefer, delta, [L, T, R, B], mode) => {
      const w = Math.min(R - L - 1, max, Math.max(size, estimate(text, size) * 1.11 + 5)),
        h = size * 1.22
      if (w < 5 || h < 5) return
      const x = w * 0.5 + delta,
        y = h * 0.5 + delta
      const [cx, cy] = point
      const shifts = { above: [0, -y], below: [0, y], left: [-x, 0], right: [x, 0], middle: [0, 0] }
      const options = [...new Set([prefer, 'above', 'below', 'right', 'left'])].map((k) => shifts[k])
      if (mode !== 'allow') options.push([x * 0.83, -y], [x * 0.83, y], [-x * 0.83, -y], [-x * 0.83, y])
      let least = Infinity,
        bounds,
        best
      for (const [i, [dx, dy]] of options.entries()) {
        const tx = Math.max(L + w / 2, Math.min(cx + dx, R - w / 2)),
          ty = Math.max(T + h / 2, Math.min(cy + dy, B - h / 2))
        const b = [tx - w * 0.5, ty - h * 0.5, w, h]
        const occlusion = box(...b, false)
        const outside = Math.abs(cx + dx - tx) + Math.abs(cy + dy - ty)
        const score = occlusion * 6 + outside + i * 0.5
        if (least > score) {
          least = score
          bounds = b
          best = [tx, ty, w, h]
        }
        if (mode === 'allow' || (!outside && !occlusion)) break
      }
      if (mode === 'hide' && least > 5) return
      if (bounds) box(...bounds, true)
      return best
    }
    return offset
  }
  function references(g, axes, rect, mix, foreground, dodge, full) {
    const { s, label, ink, bg, fs, line } = g
    const [L, T, R, B] = rect
    for (const mark of s.references || []) {
      if (!!mark.front !== foreground) continue
      const a = axes[mark.axis]
      if (!a) continue
      const { axis, horizontal, pos } = a
      const lo = Math.min(mark.value, mark.end ?? mark.value),
        hi = Math.max(mark.value, mark.end ?? mark.value)
      if (lo > axis.max || hi < axis.min) continue
      const v1 = pos(Math.max(lo, axis.min)),
        v2 = pos(Math.min(hi, axis.max))
      const center = (v1 + v2) / 2
      const col = mark.color || g.accent
      const rule = (v) =>
        horizontal
          ? line(v, T, v, B, col, mark.width ?? 1.35, mark.pattern || 'dash')
          : line(L, v, R, v, col, mark.width ?? 1.35, mark.pattern || 'dash')
      if (mark.end != null && hi > lo) {
        const color = mix(bg, col, mark.strength ?? 0.17)
        if (horizontal) g.rect(v1, T, v2 - v1, B - T, color)
        else g.rect(L, v1, R - L, v2 - v1, color)
        if (mark.border) {
          if (lo >= axis.min) rule(v1)
          if (hi <= axis.max) rule(v2)
        }
      } else rule(v1)
      if (mark.label) {
        const action = mark.place ?? 'far'
        if (horizontal ? center < L || center > R : center < T || center > B) continue
        const start = horizontal ? B === full[3] : L === full[0],
          end = horizontal ? T === full[1] : R === full[2]
        if (action === 'near' ? !start : action === 'far' ? !end : !start && !end) continue
        let size = fs * 0.84,
          n = mark.label
        const caption = mark.place ?? 'far'
        const middle = caption === 'middle',
          near = caption === 'near'
        const length = horizontal ? B - T : R - L
        let x = horizontal ? center : middle ? (L + R) / 2 : near ? L + 5 : R - 5
        let y = horizontal ? (middle ? (T + B) / 2 : near ? B - 6 : T + 6) : center
        const align = middle ? 'middle' : near ? 'start' : 'end'
        const rotated = horizontal ? -90 : 0
        if (horizontal) x += x - L > size * 1.4 ? -4 : size
        else y += y - T > size * 1.4 ? -5 : size
        const [dx, dy] = dodge(x, y, n, size, align, horizontal, length - 12)
        label(x + dx, y + dy, n, size, align, mark.textColor || col, true, length - 10, rotated)
      }
    }
  }
  function split(axis, side, s, build, categorical = false) {
    const cuts = (s.axisBreaks || []).filter((v) => v.axis === side).sort((a, b) => a.from - b.from)
    if (!cuts.length) return
    if (categorical) throw Error('Use numeric positions to add a break to the X axis.')

    if (cuts.length > 2) throw Error('Use at most two breaks on each axis.')
    const map = axis.map,
      mode = s[side + 'Scale']
    const sections = []
    let cursor = axis.min
    for (const entry of cuts) {
      if (!(cursor < entry.from && entry.from < entry.to && entry.to < axis.max))
        throw Error(
          'Keep each ' + side.toUpperCase() + ' break inside the axis and separate from the other breaks.',
        )
      sections.push([cursor, entry.from, entry.step, entry.weight])
      cursor = entry.to
    }
    const last = cuts.at(-1)
    sections.push([cursor, axis.max, last.lastStep, last.lastWeight])
    const parts = sections.map(([min, max, step, weight]) => {
      const target = Math.max(2, Math.round((s[side + 'Ticks'] || 6) / sections.length))
      const q = build(
        min,
        max,
        mode,
        { min, max, step: step ?? s[side + 'Step'], compact: true, padding: 0 },
        target,
      )
      const span = map(max) - map(min)
      if (!Number.isFinite(span) || span <= 1e-12)
        throw Error('Keep a wider visible interval next to the break.')
      const factor = (s.breakLayout === 'proportional' ? span : 1) * (weight ?? 1)
      return { ...q, min, max, factor }
    })
    let sum = parts.reduce((z, a) => z + a.factor, 0)
    axis.ticks = parts.flatMap((a) => a.ticks)
    axis.minor = parts.flatMap((a) => a.minor)
    axis.parts = parts
    axis.contains = (x) => !cuts.some((v) => x > v.from && x < v.to)
    axis.cut = cuts
    axis.layout = (distance) => {
      const gap = (s.breakSpace ?? 22) / distance
      const usable = 1 - gap * cuts.length
      let start = 0
      for (const q of parts) {
        q.start = start
        q.span = (q.factor / sum) * usable
        if (q.span * distance < 15)
          throw Error('Use equal sections, smaller gaps or different weights so each section is visible.')
        q.end = q.start + q.span
        start = q.end + gap
      }
    }
    axis.layout(550)
    axis.map = (v, part = null) => {
      const q = part || parts.find((q) => v <= q.max) || parts.at(-1)
      return q.start + q.span * q.map(v)
    }
  }
  function windows(xa, ya, Xpos, Ypos, horizontal) {
    const bounds = (axis, pos) =>
      (axis.parts || [axis]).map((part) => {
        const a = pos(part.min),
          b = pos(part.max)
        return { min: Math.min(a, b), max: Math.max(a, b), part: axis.parts ? part : null }
      })
    const xs = bounds(xa, Xpos),
      ys = bounds(ya, Ypos)
    const panes = xs.flatMap((x) =>
      ys.map((y) => {
        const [h, v] = horizontal ? [y, x] : [x, y]
        return { x: x.part, y: y.part, left: h.min, right: h.max, top: v.min, bottom: v.max }
      }),
    )
    return { panes, horiz: horizontal ? ys : xs, vert: horizontal ? xs : ys }
  }
  function spine(g, rows, origin, horizontal, stroke, pen, marks = true, pattern) {
    const at = (d, t = 0) => (horizontal ? [d, origin + t] : [origin + t, d])
    const rule = (a, b) => g.line(...a, ...b, stroke, pen, pattern)
    const sorted = rows.slice().sort((a, b) => a.min - b.min)
    for (const [j, { min, max }] of sorted.entries()) {
      rule(at(min), at(max))
      if (!marks || !j || g.s.breakSymbol === 'gap') continue
      const end = sorted[j - 1].max,
        mid = (end + min) * 0.5
      const spread = Math.min(5, (min - end) * 0.21),
        d = Math.min(3.2, spread * 0.88),
        height = 3.3 + Math.min(3, pen)
      if (g.s.breakSymbol === 'zigzag') {
        const points = [
          at(end),
          at(mid - spread),
          at(mid - 0.55 * spread, height),
          at(mid + 0.55 * spread, -height),
          at(mid + spread),
          at(min),
        ]
        for (let i = 1; i < points.length; i++) rule(points[i - 1], points[i])
      } else for (const c of [mid - spread, mid + spread]) rule(at(c - d, height), at(c + d, -height))
    }
  }
  function thin(axis, tick, pos, fs, measure, horizontal) {
    if (!axis.parts && !axis.ticks.some(axis.custom)) return null
    const list = axis.ticks
      .map((v) => {
        const w = horizontal ? Math.min(measure(tick(v), fs) + 6, 110) : fs * 1.14
        return {
          v,
          pos: pos(v),
          w,
          priority: axis.custom(v)
            ? 2
            : axis.parts?.some((q) => Math.abs(q.min - v) < 1e-10 || Math.abs(q.max - v) < 1e-10)
              ? 1
              : 0,
        }
      })
      .sort((a, b) => b.priority - a.priority || a.pos - b.pos)
    const used = []
    for (const item of list)
      if (!used.some((a) => Math.abs(item.pos - a.pos) < (a.w + item.w) / 2)) used.push(item)
    return new Set(used.map((v) => v.v))
  }
  return {
    split,
    windows,
    spine,
    thin,
    formats,
    scales,
    eligible,
    customFormat,
    tickStyle,
    labels,
    dual,
    other,
    references,
    occupancy,
  }
})()
