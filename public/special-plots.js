// Specialized displays share the vector renderer, style tokens and escaping with
// XY charts. Only the numeric input contract varies by geometry.
const SpecialPlots = (() => {
  const shapes = Object.create(null),
    kinds = new Map()
  function register(kind, dimensions, validate, render) {
    for (const [name, n] of Object.entries(dimensions)) {
      shapes[name] = n
      kinds.set(name, { kind, validate, render })
    }
  }
  const kind = (shape) => kinds.get(shape)?.kind
  function check(p, valid, whole) {
    const first = p.series[0].shape
    if (!kinds.has(first)) {
      valid(!p.series.some((a) => kinds.has(a.shape)), 'Choose matching graph series.')
      return
    }
    const group = kinds.get(first)
    valid(
      p.series.every((a) => kind(a.shape) === group.kind),
      'Choose matching graph series.',
    )
    group.validate(p, valid, whole)
  }
  const tau = Math.PI * 2,
    rad = tau / 360
  const sum = (arr, key = (x) => x) => arr.reduce((v, row) => v + key(row), 0)
  function draw(c, g, u) {
    const p = c.plot
    const all = p.series.map((a, i) => ({
      ...a,
      ...g.tone(a.paint),
      name: g.tone(a.paint).name || a.name,
      i,
    }))
    const active = all.filter((a) => !a.hidden)
    if (!active.length) throw Error('Leave a series visible.')
    const shape = p.series[0].shape
    const key = (items = active) => u.legend(c, g, items)
    const value = (n) => u.format(n, g.s)
    const pct = (v) => u.format(v, { format: 'percent', digits: g.s.digits ?? 1 })
    kinds.get(shape).render(c, g, { ...u, key, p, value, pct, all, active, shape, rad, tau, sum })
  }
  function frame(g, u, k, rx, ry) {
    const { s, xy, fs } = g
    const cx = (k.right + 22) / 2,
      cy = (k.top + k.bottom) / 2
    const r = Math.min(cx - rx, (k.bottom - k.top) / 2 - ry)
    if (r < 42) throw Error('Give the plot more room or reduce the text size.')
    const direction = s.clockwise === false ? -1 : 1
    const angle = (a) => rad * ((s.startAngle || 0) - 90) + direction * a
    const point = (d, a) => [cx + d * Math.cos(angle(a)), cy + d * Math.sin(angle(a))]
    const at = (d, a) => xy(...point(d, a))
    const arc = (r, a, b) =>
      'A' +
      u.fmt(r) +
      ' ' +
      u.fmt(r) +
      ' 0 ' +
      (Math.abs(b - a) > Math.PI ? 1 : 0) +
      ' ' +
      (direction * (b - a) > 0 ? 1 : 0) +
      ' ' +
      at(r, b)
    const strip = (a, b, inner, outer, fill, edge = g.bg, sw = 1) => {
      if (b <= a || outer <= inner) return
      const end = Math.min(b, a + tau - 0.0001)
      const d =
        'M' +
        at(outer, a) +
        arc(outer, a, end) +
        (inner > 0 ? 'L' + at(inner, end) + arc(inner, end, a) : 'L' + xy(cx, cy)) +
        'Z'
      g.path(d, edge, sw, fill)
    }
    const outside = (a, name, d = r + 13, sz = fs, bold = false, maxLength = 1000) => {
      const [x, y] = point(d, a)
      const dx = Math.cos(angle(a))
      const mode = Math.abs(dx) < 0.2 ? 'middle' : dx > 0 ? 'start' : 'end'
      const width = mode === 'middle' ? Math.min(k.right - x, x - 13) * 2 : dx > 0 ? k.right - x : x - 12
      g.label(x, y + 0.34 * sz, name, sz, mode, g.ink, bold, Math.max(14, Math.min(width, maxLength)))
    }
    return { r, cx, cy, angle, point, at, arc, strip, outside }
  }
  const nice = (x) => {
    if (x <= 0) return 1
    const step = 10 ** Math.floor(Math.log10(x))
    return Math.max(x, (Math.ceil((x / step) * 2) / 2) * step)
  }
  const toneFill = (g, u, col, amount = 0.42) => {
    if (g.s.fill === 'outline') return g.bg
    return g.s.fill === 'tint' ? u.mix(g.bg, col, amount) : col
  }
  function radialCheck(p, valid, whole) {
    const { shape } = p.series[0],
      n = p.categories?.length
    valid(p.series.length <= 32 && p.series.every((a) => a.shape === shape), 'Choose matching radial data.')
    if (shape === 'ternary') {
      valid(
        n === 3 &&
          p.series.every((a) =>
            a.points.every((v) => v.every((y) => y >= 0 && y <= 1) && Math.abs(sum(v) - 1) < 0.00001),
          ),
        'Ternary points need three fractions adding up to one.',
      )
      return
    }
    if (shape === 'polar' || shape === 'polarDots') {
      valid(
        p.series.every((a) => a.points.every(([x, y]) => x >= 0 && x <= 360 && y >= 0)),
        'Check the polar angles and radii.',
      )
      return
    }
    const rose = shape.startsWith('rose')
    valid(
      whole(n, 3, rose ? 72 : 24) && p.series.every((a) => a.points.length === n),
      'Check your category labels.',
    )
    valid(
      p.series.every((a, k) =>
        a.points.every(([x, y, l, h], i) =>
          rose
            ? Math.abs(x) <= 720 &&
              Math.abs(y) <= 720 &&
              x < y &&
              y - x <= 120.0001 &&
              l >= 0 &&
              h >= l &&
              l === (k ? p.series[k - 1].points[i][3] : 0) &&
              x === p.series[0].points[i][0] &&
              y === p.series[0].points[i][1]
            : x === i && y >= 0,
        ),
      ),
      'Check spoke values and sector limits.',
    )
  }
  function radial(c, g, u) {
    const { s, fs, hair, ink, mute, bg, path, line, label, marker, xy } = g
    const { p, active, shape, key, value, pathLine, clamp, mix } = u
    const radar = shape === 'radar',
      rose = shape.startsWith('rose'),
      area = shape === 'roseArea'
    const k = key(
      active.map((a) => ({ ...a, shape: rose ? 'bar' : shape === 'polarDots' ? 'points' : 'linepoints' })),
    )
    const { r, cx, cy, point, at, arc, strip, outside } = frame(g, u, k, fs * 4.3, fs * 1.8)
    const levels = s.gridLevels ?? 5
    let largest = 0
    const layers = []
    const totals = new Map()
    for (const a of active) {
      const ps = a.points.map(([x, y, lo, hi], i) => {
        if (!rose) {
          largest = Math.max(largest, y)
          return [radar ? (tau * i) / p.categories.length : x * rad, y]
        }
        const low = totals.get(i) || 0
        const high = low + (hi - lo)
        totals.set(i, high)
        largest = Math.max(largest, high)
        return [rad * x, rad * y, low, high]
      })
      layers.push({ ...a, ps })
    }
    const limit = s.yMax ?? p.domain?.[1] ?? nice(largest)
    if (limit <= 0 || limit < largest - 1e-10)
      throw Error('Use a positive maximum at least as large as the largest radius.')
    const radius = (y) => r * (area ? Math.sqrt(y / limit) : y / limit)
    const cats = p.categories || Array.from({ length: 8 }, (_, i) => i * 45 + '°')
    const spokes = cats.map((_, i) =>
      rose ? (layers[0].ps[i][0] + layers[0].ps[i][1]) * 0.5 : (tau * i) / cats.length,
    )
    const size = Math.min(fs, Math.max(8, ((r * tau) / cats.length) * 0.78))
    const circle = (d, col, w) => {
      if (radar && s.spokeGrid !== 'round')
        path(
          pathLine(
            spokes.map((a) => point(d, a)),
            'line',
          ) + 'Z',
          col,
          w,
        )
      else path('M' + at(d, 0) + arc(d, 0, Math.PI) + arc(d, Math.PI, tau), col, w)
    }
    if (s.grid !== 'none') {
      for (let j = 1; j <= levels; j++)
        circle((r * j) / levels, j === levels ? mix(mute, bg, 0.5) : hair, 1)
      for (const a of spokes) line(cx, cy, ...point(r, a), hair, 1, s.grid === 'dotted' ? 'dot' : 'solid')
    }
    if (rose) {
      for (const row of layers) {
        for (const [a, b, lo, hi] of row.ps) {
          if (hi === lo) continue
          const pad = clamp(((s.padAngle ?? 1) * rad) / 2, 0, (b - a) * 0.44)
          const stroke = s.fill === 'outline' ? row.color : bg
          strip(
            a + pad,
            b - pad,
            radius(lo),
            radius(hi),
            toneFill(g, u, row.color),
            stroke,
            s.fill === 'outline' ? row.weight : 1,
          )
          if (s.values && radius(hi) - radius(lo) > fs * 1.3) {
            const d = (radius(lo) + radius(hi)) / 2
            if (d * (b - a) > fs * 1.6) {
              const [x, y] = point(d, (a + b) / 2)
              label(
                x,
                y + size * 0.3,
                value(hi - lo),
                size * 0.82,
                'middle',
                u.shade(toneFill(g, u, row.color)),
                true,
                d * (b - a) * 0.83,
              )
            }
          }
        }
      }
    } else {
      for (const a of layers) {
        a.line = a.ps.map(([t, y]) => point(radius(y), t))
        if (radar && (s.fill === 'solid' || s.fill === 'tint'))
          path(pathLine(a.line, 'line') + 'Z', 'none', 0, toneFill(g, u, a.color, 0.24))
      }
      for (const a of layers) {
        if (shape !== 'polarDots')
          path(pathLine(a.line, 'line') + (radar ? 'Z' : ''), a.color, a.weight, 'none', a.pattern)
        for (const [i, [x, y]] of a.line.entries()) {
          marker(x, y, a.dot, a.marker, a.color, s.hollow)
          if (s.values) label(x, y - a.dot - 3, value(a.ps[i][1]), size * 0.82, 'middle', ink, true, 70)
        }
      }
    }
    const skip = Math.ceil((cats.length * size * 1.6) / (tau * r))
    if (s.labels !== false)
      cats.forEach((v, i) => {
        if (i % skip === 0)
          outside(
            spokes[i],
            v,
            r + fs * 0.99,
            size,
            false,
            Math.max(30, Math.min(135, ((r * tau) / cats.length) * 1.2)),
          )
      })
    if (s.scaleLabels !== false) {
      let a = rose ? layers[0].ps[0][0] : radar ? 0 : Math.PI / 8
      const z = clamp(0.78 * fs, 8, (r / levels) * 0.68)
      // Prefer a gap between measured points for the radial labels.
      if (!rose && !radar) {
        const occupied = new Array(48).fill(0)
        for (const row of layers)
          for (const [t, y] of row.ps) {
            const d = (radius(y) * levels) / r
            if (d < 0.4 || Math.abs(d - Math.round(d)) > Math.min(0.5, ((row.dot + z * 0.65) * levels) / r))
              continue
            const index = Math.round((t * 48) / tau)
            const half = Math.min(23, Math.ceil(((row.dot + z * 1.6) * 48) / (tau * radius(y))))
            for (let j = -half; j <= half; j++)
              occupied[(index + j + 48) % 48] += 1 - Math.abs(j) / (half + 1)
          }
        let best = Infinity
        for (let i = 0; i < 48; i++) {
          const score = occupied[i] + (i % 6 === 0 ? 0.85 : 0)
          if (score < best) {
            best = score
            a = (i * tau) / 48
          }
        }
      }
      const stride = Math.max(1, Math.ceil(((z + 4) * levels) / r))
      for (let i = levels; i >= 1; i -= stride) {
        const d = Math.max(
            0,
            ((r * i) / levels) * (radar && s.spokeGrid !== 'round' ? Math.cos(Math.PI / cats.length) : 1) -
              (rose ? z * 0.66 : 0),
          ),
          [px, py] = point(d, a + (radar ? Math.PI / cats.length : 0))
        const text = value(limit * (i / levels) ** (area ? 2 : 1))
        const width = Math.min(r * 0.5, u.estimate(text, z) + 5)
        g.rect(px - width / 2, py - z * 0.57, width, z * 1.16, bg, 'none', 0, 2)
        label(px, py + z * 0.35, text, z, 'middle', mute, false, width)
      }
    }
    k.draw()
  }
  function ternary(c, g, u) {
    const { s, fs, bg, ink, hair, mute, label, line, marker, path } = g
    const { active, p, key, pathLine } = u
    const k = key()
    const L = fs * 4.25,
      E = k.right - fs * 3
    const side = Math.min(E - L, ((k.bottom - k.top - fs * 4.7) * 2) / Math.sqrt(3))
    if (side < 80) throw Error('Give the triangle more room.')
    const h = (side * Math.sqrt(3)) / 2
    const x = (L + E - side) / 2,
      y = (k.top + k.bottom + h) / 2
    const at = ([a, b, d]) => [x + side * (0.5 * a + d), y - h * a]
    const corners = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ]
    const n = s.gridLevels ?? 5
    path(pathLine(corners.map(at), 'line') + 'Z', ink, g.pen)
    const size = Math.min(fs * 0.82, (0.53 * side) / n)
    for (let i = 1; i < n; i++) {
      const v = i / n,
        pct = String(+(100 * v).toFixed(2)) + '%'
      for (let j = 0; j < 3; j++) {
        const a = [0, 0, 0],
          b = [0, 0, 0]
        a[j] = b[j] = v
        a[(j + 1) % 3] = b[(j + 2) % 3] = 1 - v
        const [px, py] = at(a)
        if (s.grid !== 'none') line(px, py, ...at(b), hair, 1, s.grid === 'dotted' ? 'dot' : 'solid')
        if (s.scaleLabels !== false)
          label(
            px + [-7, 0, 7][j],
            py + [size * 0.3, size * 1.43, size * 0.3][j],
            pct,
            size,
            ['end', 'middle', 'start'][j],
            mute,
            false,
            fs * 4,
          )
      }
    }
    if (s.labels !== false)
      corners.forEach((v, j) => {
        const [px, py] = at(v)
        label(
          px,
          py + (j === 0 ? -fs * 0.86 : fs * 2.08),
          p.categories[j],
          fs,
          'middle',
          ink,
          true,
          Math.min(side * 0.63, px * 2 - 4, (k.right - px + 12) * 2),
        )
      })
    for (const a of active) for (const v of a.points) marker(...at(v), a.dot, a.marker, a.color, s.hollow)
    k.draw()
  }
  register(
    'radial',
    { radar: 2, polar: 2, polarDots: 2, roseArea: 4, roseLength: 4, ternary: 3 },
    radialCheck,
    (c, g, u) => (u.shape === 'ternary' ? ternary(c, g, u) : radial(c, g, u)),
  )

  function partCheck(p, valid, whole) {
    const type = p.series[0].shape
    valid(
      p.series.length <= 24 &&
        p.series.every(
          (a) =>
            a.shape === type &&
            a.points.every(
              ([x, y], j) =>
                y >= 0 &&
                x ===
                  (a.points.length === 1 && ['waffle', 'stageFunnel', 'radialBar'].includes(type)
                    ? a.paint
                    : j),
            ),
        ),
      'Check category and amount data.',
    )
    valid(
      p.series.some((a) => a.points.some((v) => v[1] > 0)),
      'Include positive amounts.',
    )
    if (type === 'rings') {
      valid(
        whole(p.categories?.length, 1, 12) &&
          p.series.every((a) => a.points.length === p.categories.length) &&
          p.categories.every((v, i) => p.series.some((a) => a.points[i][1] > 0)),
        'Enter a positive total for each ring.',
      )
    } else if (type === 'treemap' || type === 'sunburst') {
      valid(
        sum(p.series, (a) => a.points.length) <= 320 &&
          p.series.every((a) => a.labels?.length === a.points.length && a.points.every((v) => v[1] > 0)),
        'Use positive, labeled amounts.',
      )
    } else {
      valid(
        p.series.every((a) => a.points.length === 1),
        'Use one amount per entry.',
      )
      if (type === 'waffle') {
        const count = sum(p.series, (a) => a.points[0][2])
        valid(
          p.series.every((a) => whole(a.points[0][2], 0, 1600)) && whole(Math.sqrt(count), 3, 40),
          'Check the tile count and grid size.',
        )
      }
      if (type === 'stageFunnel')
        valid(
          p.series.every((a, i) => !i || a.points[0][1] <= p.series[i - 1].points[0][1]),
          'Stage counts must decrease or stay constant.',
        )
    }
  }
  function parts(c, g, u) {
    const { s, ink, mute, bg, hair, fs, label, rect, marker, line } = g
    const { active, shape, all, value, key, pct, clamp, mix, p } = u
    const rows = active.map((a) => ({ ...a, y: a.points[0][1], shape: 'bar' }))
    const total = sum(rows, (a) => a.y)
    if (!total) throw Error('Show a category with a positive amount.')
    const k = key(
      rows.map((a) => ({
        ...a,
        name: a.name + (shape === 'waffle' && s.values !== false ? '   ' + pct(a.y / total) : ''),
      })),
    )
    if (shape === 'waffle') {
      const count = sum(all, (a) => a.points[0][2]),
        n = Math.sqrt(count)
      if (active.length !== all.length) {
        // Reallocate visible categories with the same stable largest-remainder rule.
        const ideal = rows.map((a) => (count * a.y) / total)
        const sizes = ideal.map(Math.floor)
        const order = sizes.map((_, i) => i).sort((a, b) => sizes[a] - ideal[a] - (sizes[b] - ideal[b]))
        const left = count - sum(sizes)
        for (let i = 0; i < left; i++) sizes[order[i]]++
        rows.forEach((v, i) => {
          v.tiles = sizes[i]
        })
      }
      const w = k.right - 14,
        h = k.bottom - k.top
      const step = Math.min(w, h) / n
      const gap = clamp(s.tileGap ?? 2, 0, step * 0.73)
      const width = step - gap
      const x0 = 14 + (w - step * n) / 2,
        y0 = k.top + (h + step * n) / 2
      let i = 0
      for (const row of rows) {
        for (let j = 0; j < (row.tiles ?? row.points[0][2]); j++, i++) {
          const x = x0 + ((i % n) + 0.5) * step,
            y = y0 - (Math.floor(i / n) + 0.5) * step
          if (s.tileShape === 'circle') marker(x, y, width / 2, 'circle', row.color, s.fill === 'outline')
          else
            rect(
              x - width / 2,
              y - width / 2,
              width,
              width,
              toneFill(g, u, row.color),
              s.fill === 'outline' ? row.color : 'none',
              Math.min(1.7, width * 0.17),
              s.tileShape === 'soft' ? width * 0.21 : 0,
            )
        }
      }
    } else if (shape === 'stageFunnel') {
      const w = k.right - 20,
        h = k.bottom - k.top,
        step = h / rows.length
      const top = k.top + Math.min(10, step * 0.07)
      const size = Math.min(fs, step * 0.62)
      const edge = 20 + Math.min(w * 0.33, Math.max(...rows.map((a) => u.estimate(a.name, size))) + 18)
      const rest =
        s.values !== false
          ? Math.min(
              w * 0.28,
              Math.max(...rows.map((a) => u.estimate(value(a.y) + ' · ' + pct(a.y / rows[0].y), size))) +
                20,
            )
          : 8
      const span = k.right - edge - rest
      for (const [i, row] of rows.entries()) {
        const center = top + (i + 0.44) * step
        const width = (row.y / rows[0].y) * span
        const h = Math.min(step - Math.min(s.tileGap ?? 4, step * 0.4), 64)
        rect(
          edge + (span - width) / 2,
          center - h / 2,
          width,
          h,
          toneFill(g, u, row.color),
          s.fill === 'outline' ? row.color : 'none',
          1.5,
        )
        label(edge - 9, center + size * 0.34, row.name, size, 'end', ink, true, edge - 20)
        if (s.values !== false)
          label(
            edge + span + 10,
            center + size * 0.34,
            value(row.y) + ' · ' + pct(row.y / rows[0].y),
            size,
            'start',
            mute,
            false,
            rest - 9,
          )
      }
    } else if (shape === 'radialBar') {
      const max = Math.max(...rows.map((a) => a.y))
      const limit = s.yMax ?? nice(max)
      if (limit < max) throw Error('Set the maximum to the largest value or above.')
      const { r, cx, cy, strip } = frame({ ...g, s: { ...s, startAngle: 0, clockwise: true } }, u, k, 10, 9)
      const hole = r * (s.innerRadius ?? 0.26)
      const dr = (r - hole) / rows.length
      const size = Math.min(fs, dr * 0.68)
      const gap = Math.min(s.tileGap ?? 4, dr * 0.56)
      for (const [i, row] of rows.entries()) {
        const d = r - i * dr
        strip(0, 1.5 * Math.PI, d - dr + gap, d, mix(bg, hair, 0.6), bg, 0.2)
        strip(
          0,
          (1.5 * Math.PI * row.y) / limit,
          d - dr + gap,
          d,
          toneFill(g, u, row.color),
          s.fill === 'outline' ? row.color : bg,
          s.fill === 'outline' ? 1.5 : 0.4,
        )
        const text = row.name + (s.values !== false ? '   ' + value(row.y) : '')
        label(cx - 8, cy - d + (dr - gap) / 2 + size * 0.34, text, size, 'end', ink, false, cx - 17)
      }
      if (s.scaleLabels !== false)
        label(cx, cy + size * 0.34, 'Max ' + value(limit), size * 0.88, 'middle', mute, true, 2 * hole - 4)
    }
    k.draw()
  }
  function rings(c, g, u) {
    const { s, ink, bg, fs, label } = g
    const { active, shape, p, value, key, pct, mix, shade } = u
    const sun = shape === 'sunburst'
    const k = key(active.map((a) => ({ ...a, shape: 'bar' })))
    const { r, angle, point, strip } = frame(g, u, k, 12, 8)
    const inner = r * (s.innerRadius ?? (sun ? 0.23 : 0.3))
    const gap = (s.padAngle ?? 0) * rad
    const allText = []
    const slice = (a, b, d1, d2, col, name, force = false) => {
      if (b <= a) return
      const z = Math.min(gap / 2, (b - a) * 0.4)
      const paint = toneFill(g, u, col, 0.47)
      strip(a + z, b - z, d1, d2, paint, s.fill === 'outline' ? col : bg, s.fill === 'outline' ? 1.4 : 1.55)
      let size = Math.min(fs * 0.91, (d2 - d1) * 0.52)
      if (!name || size < 6) return
      const radius = (d1 + d2) / 2,
        mid = (a + b) / 2
      const width = Math.min(radius * (b - a - 2 * z) * 0.83, radius * 1.35)
      size = Math.min(size, Math.max(8, (width - 2) / Math.max(0.25, u.estimate(name, 1))))
      if (width < size * 1.35 || (!force && width < u.estimate(name, size) * 0.67)) return
      const [x, y] = point(radius, mid)
      let degrees = (angle(mid) / rad + 90 + 720) % 360
      if (degrees > 90 && degrees < 270) degrees += 180
      allText.push(() =>
        label(x, y + size * 0.32, name, size, 'middle', shade(paint), force, width, +degrees.toFixed(3)),
      )
    }
    if (sun) {
      const total = sum(active, (a) => sum(a.points, (v) => v[1]))
      let start = 0
      const mid = inner + (r - inner) * 0.43
      active.forEach((row) => {
        const subtotal = sum(row.points, (v) => v[1])
        slice(
          start,
          start + (tau * subtotal) / total,
          inner,
          mid,
          row.color,
          s.labels === false ? '' : row.name,
          true,
        )
        row.points.forEach(([, y], i) => {
          const end = start + (tau * y) / total
          const text = (s.labels === false ? '' : row.labels[i]) + (s.values ? ' ' + value(y) : '')
          slice(start, end, mid, r, mix(row.color, bg, 0.1 + (0.42 * i) / row.points.length), text)
          start = end
        })
      })
      const [x, y] = point(0, 0)
      if (s.values) label(x, y + fs * 0.32, value(total), fs, 'middle', ink, true, inner * 1.8)
    } else {
      const names = p.categories,
        dr = (r - inner) / names.length
      const blank =
        s.labels === false
          ? 0
          : Math.min(
              1.12,
              Math.max(
                0.32,
                ...names.map(
                  (n, i) =>
                    ((u.estimate(n, Math.min(fs * 0.86, dr * 0.65)) + 6) / (inner + (i + 0.5) * dr)) * 1.12,
                ),
              ),
            )
      for (const [i, name] of names.entries()) {
        const d = inner + i * dr
        const total = sum(active, (a) => a.points[i][1])
        if (!total) throw Error('Leave a positive amount visible in every ring.')
        let start = blank / 2
        for (const row of active) {
          const fraction = row.points[i][1] / total
          const end = start + (tau - blank) * fraction
          slice(start, end, d, d + dr, row.color, s.values ? pct(fraction) : '')
          start = end
        }
        if (blank) {
          const [x, y] = point(d + 0.5 * dr, 0)
          const size = Math.min(
            fs * 0.86,
            dr * 0.65,
            Math.max(8, ((d + 0.5 * dr) * blank * 0.88 - 2) / Math.max(0.25, u.estimate(name, 1))),
          )
          let rot = (angle(0) / rad + 90 + 720) % 360
          if (rot > 90 && rot < 270) rot += 180
          label(x, y + size * 0.35, name, size, 'middle', ink, true, (d + 0.5 * dr) * blank * 0.88, rot)
        }
      }
    }
    for (const text of allText) text()
    k.draw()
  }
  // Weighted binary partitions keep tile ratios exact, with bounded recursion
  // even when one observation carries almost the entire weight.
  function partition(rows, x, y, w, h, write) {
    if (!rows.length) return
    if (rows.length === 1) {
      write(rows[0], x, y, w, h)
      return
    }
    const total = sum(rows, (r) => r.amount)
    let upto = 1,
      t = rows[0].amount
    while (
      upto < rows.length - 1 &&
      Math.abs(t + rows[upto].amount - total / 2) < Math.abs(t - total / 2)
    ) {
      t += rows[upto].amount
      upto++
    }
    const ratio = t / total
    if (w > h) {
      partition(rows.slice(0, upto), x, y, w * ratio, h, write)
      partition(rows.slice(upto), x + w * ratio, y, w * (1 - ratio), h, write)
    } else {
      partition(rows.slice(0, upto), x, y, w, h * ratio, write)
      partition(rows.slice(upto), x, y + h * ratio, w, h * (1 - ratio), write)
    }
  }
  function treemap(c, g, u) {
    const { s, fs, ink, bg, label, rect } = g
    const { active, key, value, mix, shade } = u
    const k = key(active.map((a) => ({ ...a, shape: 'bar' })))
    const rows = active
      .map((a) => ({ ...a, amount: sum(a.points, (v) => v[1]) }))
      .sort((a, b) => b.amount - a.amount)
    const gap = s.tileGap ?? 2
    partition(rows, 14, k.top, k.right - 14, k.bottom - k.top, (row, x, y, w, h) => {
      const cells = row.points.map((v, i) => ({ amount: v[1], name: row.labels[i], i }))
      partition(cells, x, y, w, h, (item, x1, y1, w1, h1) => {
        const i = item.i,
          header = s.labels !== false && i === 0
        const color = i ? mix(row.color, bg, 0.14 + (i * 0.44) / cells.length) : row.color
        const paint = toneFill(g, u, color, 0.56)
        const pad = Math.min(gap * 0.5, w1 * 0.24, h1 * 0.24)
        rect(
          x1 + pad,
          y1 + pad,
          w1 - 2 * pad,
          h1 - 2 * pad,
          paint,
          s.fill === 'outline' ? color : 'none',
          1.5,
        )
        const labels = [
          ...(header ? [row.name] : []),
          ...(s.labels === false ? [] : [item.name]),
          ...(s.values ? [value(item.amount)] : []),
        ]
        const size = Math.min(fs, (h1 - 9) / Math.max(1, labels.length) / 1.44)
        if (w1 > 25 && size >= 7) {
          labels.forEach((name, j) => {
            label(
              x1 + w1 / 2,
              y1 + h1 / 2 + (j - (labels.length - 1) * 0.5) * size * 1.36 + size * 0.35,
              name,
              header && j === 0 ? size * 1.03 : size * 0.93,
              'middle',
              shade(paint),
              header && j === 0,
              w1 - 8,
            )
          })
        }
      })
      rect(x, y, w, h, 'none', bg, Math.max(2, gap * 1.8))
    })
    k.draw()
  }
  register(
    'parts',
    { waffle: 3, stageFunnel: 2, radialBar: 2, rings: 2, treemap: 2, sunburst: 2 },
    partCheck,
    (c, g, u) =>
      u.shape === 'treemap'
        ? treemap(c, g, u)
        : ['rings', 'sunburst'].includes(u.shape)
          ? rings(c, g, u)
          : parts(c, g, u),
  )
  return { register, kind, shapes, check, draw, frame, toneFill, nice, partition }
})()
