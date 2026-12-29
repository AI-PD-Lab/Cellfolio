// Orthographic vector projection for spatial measurements, plus contour fields
// and binned maps. This file is shared by the canvas, export and MCP.
const SpatialPlots = (() => {
  function check(p, valid, whole) {
    const first = p.series[0],
      t = first.shape
    valid(
      p.series.every((a) => a.shape === t),
      'Keep one spatial plot type per graph.',
    )
    const multi = ['pointXYZ', 'trackXYZ', 'ridgeXYZ'].includes(t)
    valid(multi ? p.series.length <= 40 : p.series.length === 1, 'Check the number of spatial series.')
    if (t === 'pointXYZ' || t === 'trackXYZ' || t === 'colorXYZ')
      valid(
        p.series.every((a) => t !== 'trackXYZ' || a.points.length >= 2) &&
          p.series.reduce((s, a) => s + a.points.length, 0) <= 12000,
        'Use up to 12,000 locations. Each track needs at least two.',
      )
    if (t === 'ridgeXYZ')
      valid(
        p.categories?.length === p.series.length &&
          p.series.every(
            (a, i) =>
              a.points.length >= 2 &&
              a.points.every(([x, y], j) => y === i && (!j || x > a.points[j - 1][0])),
          ),
        'Use increasing X values and one series per trace.',
      )
    if (t === 'columnXYZ')
      valid(
        p.categories &&
          p.rowLabels &&
          p.categories.length <= 32 &&
          p.rowLabels.length <= 32 &&
          first.points.length <= 600 &&
          first.points.every(
            ([x, y]) => whole(x, 0, p.categories.length - 1) && whole(y, 0, p.rowLabels.length - 1),
          ),
        'Match every column to two categories.',
      )
    if (t === 'meshXYZ') {
      const grid = new Set(),
        cols = new Map(),
        rows = new Map()
      for (const [x, y, z, i, j] of first.points) {
        valid(
          whole(i, 0, 179) &&
            whole(j, 0, 179) &&
            !grid.has(i + j * 180) &&
            (!cols.has(i) || cols.get(i) === x) &&
            (!rows.has(j) || rows.get(j) === y),
          'Check the surface grid coordinates.',
        )
        grid.add(i + j * 180)
        cols.set(i, x)
        rows.set(j, y)
      }
      const increasing = (m) =>
        Array.from(m)
          .sort((a, b) => a[0] - b[0])
          .every((q, i, v) => !i || q[1] > v[i - 1][1])
      valid(
        first.points.length <= 10000 &&
          increasing(cols) &&
          increasing(rows) &&
          first.points.some(
            ([x, y, z, i, j]) =>
              i < 179 &&
              grid.has(i + 1 + j * 180) &&
              grid.has(i + (j + 1) * 180) &&
              grid.has(i + 1 + (j + 1) * 180),
          ),
        'Draw at least one complete square on a grid with increasing axes.',
      )
    }
    if (t === 'arrowXYZ')
      valid(first.points.length <= 3600 && first.points.every((v) => v[6] >= 0), 'Check vector magnitudes.')
  }
  function frame(c, g, u) {
    const { s, W, fs, top, bottom, ink, mute, bg, hair, line, label, pen, xy, path } = g
    const { shape, p, rad, active, mix, format, clamp } = u
    const mesh = shape === 'meshXYZ',
      bars = shape === 'columnXYZ',
      flow = shape === 'arrowXYZ',
      ridges = shape === 'ridgeXYZ',
      paths = shape === 'trackXYZ'
    const cloud = !mesh && !bars && !flow && !ridges
    const data = active.flatMap((a) => a.points)
    const mapped = shape === 'colorXYZ'
    const byHeight = mapped || s.spaceColor === 'value' || (!s.spaceColor && (mesh || bars || flow))
    const colorTitle = mapped
      ? (s.rampTitle ?? active[0].name)
      : flow
        ? 'Magnitude'
        : bars || mesh
          ? active[0].name
          : p.rowLabels?.[0] || 'Z'
    const values = data.map((v) => (mapped ? v[3] : flow ? v[6] : v[2]))
    const ramp = MatrixPlots.scale(g, u, [Math.min(...values), Math.max(...values)], 'viridis')
    const key =
      byHeight || !cloud
        ? { top, bottom, right: W - 15, draw() {} }
        : u.key(active.map((a) => ({ ...a, shape: paths ? 'line' : 'points' })))
    const keyWidth = byHeight && s.colorKey !== false ? Math.max(78, fs * 6) : 0
    const labelZ = s.z ?? (bars || mesh ? active[0].name : p.rowLabels?.[0] || 'Z')
    const category = [bars ? p.categories : null, bars ? p.rowLabels : ridges ? p.categories : null, null]
    const axis = (j) => {
      const labels = category[j]
      if (labels)
        return {
          map: (n) => (n + 0.5) / labels.length,
          ticks: labels.map((v, i) => i),
          text: (i) => labels[i],
        }
      const arr = data.map((v) => v[j])
      if (flow) for (const v of data) arr.push(v[j + 3])
      if (j === 2 && (bars || ridges)) arr.push(0)
      const lo = Math.min(...arr),
        hi = Math.max(...arr)
      const axis = u.axis(
        lo,
        hi,
        'linear',
        { padding: mesh ? 0 : cloud ? 0.06 : 0.025, zero: true, compact: true },
        4,
      )
      return { ...axis, text: (v) => format(v, s, true) }
    }
    const axes = [0, 1, 2].map(axis)
    const az = (s.azimuth ?? 34) * rad,
      el = (s.elevation ?? 28) * rad
    const ca = Math.cos(az),
      sa = Math.sin(az),
      ce = Math.cos(el),
      se = Math.sin(el),
      height = s.height3d ?? 0.76
    const ext = Math.abs(ca) + Math.abs(sa)
    const left = fs * 4.85 + 10,
      right = key.right - keyWidth - fs * 1.65,
      y0 = key.top + fs * 0.85,
      y1 = key.bottom - fs * 3.1
    const scale = Math.min((right - left) / ext, (y1 - y0) / (ext * se + height * ce))
    if (scale < 54) throw Error('Use a bigger ratio or a smaller font for this 3D graph.')
    const cx = (left + right) / 2,
      cy = (y0 + y1) / 2
    const project = ([x, y, z]) => [
      cx + scale * (ca * (x - 0.5) + sa * (y - 0.5)),
      cy + scale * ((sa * (x - 0.5) - ca * (y - 0.5)) * se - (z - 0.5) * height * ce),
    ]
    const normalized = (v) => [axes[0].map(v[0]), axes[1].map(v[1]), axes[2].map(v[2])]
    const depth = ([x, y, z]) => sa * x - ca * y
    const nearX = sa >= 0 ? 1 : 0,
      nearY = ca < 0 ? 1 : 0,
      bx = 1 - nearX,
      by = 1 - nearY
    const edgeX = ca < 0 ? 1 : 0,
      edgeY = sa < 0 ? 1 : 0
    const poly = (q, fill, stroke = 'none', weight = 0) =>
      path('M' + q.map((v) => xy(...project(v))).join('L') + 'Z', stroke, weight, fill)
    const rule = (a, b, color, width, pattern) => line(...project(a), ...project(b), color, width, pattern)
    const axisLine = s.lineColor || ink
    const walls = s.spaceWalls !== false
    if (walls) {
      poly(
        [
          [0, 0, 0],
          [1, 0, 0],
          [1, 1, 0],
          [0, 1, 0],
        ],
        mix(bg, ink, 0.028),
      )
      poly(
        [
          [bx, 0, 0],
          [bx, 1, 0],
          [bx, 1, 1],
          [bx, 0, 1],
        ],
        mix(bg, ink, 0.05),
      )
      poly(
        [
          [0, by, 0],
          [1, by, 0],
          [1, by, 1],
          [0, by, 1],
        ],
        mix(bg, ink, 0.019),
      )
    }
    if (s.grid !== 'none') {
      const grid = (a, b) => rule(a, b, hair, Math.min(pen, 0.9), s.grid === 'dotted' ? 'dot' : null)
      for (const x of axes[0].ticks.map(axes[0].map)) {
        grid([x, 0, 0], [x, 1, 0])
        if (walls) grid([x, by, 0], [x, by, 1])
      }
      for (const y of axes[1].ticks.map(axes[1].map)) {
        grid([0, y, 0], [1, y, 0])
        if (walls) grid([bx, y, 0], [bx, y, 1])
      }
      if (walls)
        for (const z of axes[2].ticks.map(axes[2].map)) {
          grid([bx, 0, z], [bx, 1, z])
          grid([0, by, z], [1, by, z])
        }
    }
    if (s.frame !== 'none' && walls) {
      rule([bx, 0, 0], [bx, 1, 0], hair, pen * 0.8)
      rule([0, by, 0], [1, by, 0], hair, pen * 0.8)
      rule([bx, by, 0], [bx, by, 1], hair, pen * 0.85)
    }
    const jobs = []
    const queue = (v, f, extra = 0) => jobs.push([depth(v) + extra, f])
    const half = (a, b) => a.map((v, i) => (v + b[i]) / 2)
    const zero = axes[2].map(0)
    if (mesh) {
      const index = new Map()
      for (const v of data) index.set(v[3] + v[4] * 180, v)
      for (const a of data) {
        if (a[3] === 179) continue
        const n = a[3] + a[4] * 180
        const b = index.get(n + 1),
          c = index.get(n + 181),
          d = index.get(n + 180)
        if (!b || !c || !d) continue
        const q = [a, b, c, d].map(normalized)
        const z = (a[2] + b[2] + c[2] + d[2]) / 4,
          color = byHeight ? ramp.color(z) : active[0].color
        const edge = mix(color, ink, 0.36)
        const drawEdge = s.meshEdges !== false || s.fill === 'outline'
        const center = half(q[0], q[2])
        queue(center, () =>
          poly(
            q,
            s.fill === 'outline' ? 'none' : color,
            drawEdge ? edge : color,
            drawEdge ? (s.meshWeight ?? 0.55) : 0.32,
          ),
        )
      }
    } else if (bars) {
      const w = ((s.barWidth ?? 0.72) * 0.5) / p.categories.length,
        h = ((s.barWidth ?? 0.72) * 0.5) / p.rowLabels.length
      for (const v of data) {
        const q = normalized(v),
          [x, y, z] = q
        const col = byHeight ? ramp.color(v[2]) : g.tone(v[0]).color
        const side = x + (nearX ? w : -w),
          front = y + (nearY ? h : -h)
        const edge = mix(col, ink, 0.47)
        queue(q, () => {
          const face = (q, t) => poly(q, s.fill === 'outline' ? 'none' : t, edge, s.meshWeight ?? 0.62)
          face(
            [
              [side, y - h, zero],
              [side, y + h, zero],
              [side, y + h, z],
              [side, y - h, z],
            ],
            mix(col, '#000000', 0.16),
          )
          face(
            [
              [x - w, front, zero],
              [x + w, front, zero],
              [x + w, front, z],
              [x - w, front, z],
            ],
            col,
          )
          const cap = Math.max(z, zero)
          face(
            [
              [x - w, y - h, cap],
              [x + w, y - h, cap],
              [x + w, y + h, cap],
              [x - w, y + h, cap],
            ],
            mix(col, '#FFFFFF', 0.17),
          )
          if (s.values) {
            const [px, py] = project(q)
            label(
              px,
              py + (z >= zero ? -5 : fs * 0.86),
              format(v[2], s),
              fs * 0.72,
              'middle',
              ink,
              true,
              Math.max(fs * 1.35, w * 2.7 * scale),
            )
          }
        })
      }
    } else if (ridges) {
      for (const a of active) {
        const q = a.points.map(normalized)
        const curve = 'M' + q.map((v) => xy(...project(v))).join('L')
        const start = q[0],
          end = q.at(-1),
          d = start[1]
        const col = byHeight ? ramp.color(Math.max(...a.points.map((v) => v[2]))) : a.color
        queue([0.5, d, 0], () => {
          if (s.fill !== 'outline')
            path(
              curve +
                'L' +
                xy(...project([end[0], d, zero])) +
                'L' +
                xy(...project([start[0], d, zero])) +
                'Z',
              'none',
              0,
              s.fill === 'solid' ? col : mix(bg, col, 0.42),
            )
          path(curve, s.fill === 'solid' ? mix(col, ink, 0.47) : col, a.weight, 'none', a.pattern)
        })
      }
    } else if (flow) {
      for (const v of data) {
        const p = normalized(v),
          q = normalized(v.slice(3)),
          a = project(p),
          b = project(q)
        const color = byHeight ? ramp.color(v[6]) : active[0].color
        const angle = Math.atan2(b[1] - a[1], b[0] - a[0])
        const head = Math.min((s.dot || 4.1) * 2.5, Math.hypot(b[1] - a[1], b[0] - a[0]) * 0.48)
        const tip = (delta) =>
          xy(b[0] - Math.cos(angle + delta) * head, b[1] - Math.sin(angle + delta) * head)
        queue(half(p, q), () => {
          if (!head) return g.marker(...a, 1.8, 'circle', color)
          line(...a, ...b, color, active[0].weight)
          path('M' + tip(0.38) + 'L' + xy(...b) + 'L' + tip(-0.38) + 'Z', color, 1, color)
        })
      }
    } else
      for (const a of active) {
        let prev
        for (const [i, v] of a.points.entries()) {
          const q = normalized(v),
            [x, y] = project(q)
          const color = byHeight ? ramp.color(v[mapped ? 3 : 2]) : a.color
          if (paths && prev) {
            const start = prev
            queue(half(q, start), () => rule(start, q, color, a.weight, a.pattern))
          }
          if (s.dropLines) rule([q[0], q[1], 0], q, mix(color, bg, 0.53), 0.9, 'dot')
          if (!paths || s.profilePoints || s.labels)
            queue(
              q,
              () => {
                if (!paths || s.profilePoints) g.marker(x, y, a.dot, a.marker, color, s.hollow)
                if (s.labels && a.labels?.[i])
                  label(x, y - a.dot - 3, a.labels[i], fs * 0.76, 'middle', ink, false, 93)
              },
              0.00001,
            )
          prev = q
        }
      }
    jobs.sort((a, b) => a[0] - b[0]).forEach(([, draw]) => draw())
    // Keep ticks on the camera-facing edges when crossing quadrants.
    const drawAxis = (n, at, title) => {
      if ((n === 0 && s.hideX) || (n === 1 && s.hideY) || (n === 2 && s.hideZ)) return
      const start = project(at(0)),
        end = project(at(1)),
        mid = project(at(0.5))
      const [dx, dy] = [end[0] - start[0], end[1] - start[1]],
        span = Math.hypot(dx, dy)
      const vertical = n === 2
      const dir = Math.abs(dx) < 1e-5 ? (mid[0] < cx ? 1 : -1) * Math.sign(dy) : dx < 0 ? -1 : 1
      const tx = vertical ? -1 : (-dy / span) * dir,
        ty = vertical ? 0 : Math.abs(dx) / span
      if (s.frame !== 'none') line(...start, ...end, axisLine, pen * 0.85)
      const axis = axes[n]
      const space = vertical
        ? fs * 1.28
        : Math.min(
            4.65 * fs,
            Math.max(fs * 1.85, ...axis.ticks.map((v) => u.estimate(axis.text(v), fs * 0.8) + 6)),
          )
      const step = Math.max(
        1,
        Math.ceil((space * (category[n] ? axis.ticks.length : axis.ticks.length - 1)) / span),
      )
      for (const [j, v] of axis.ticks.entries()) {
        if (j % step) continue
        const [x, y] = project(at(axis.map(v)))
        line(x, y, x + 4 * tx, y + 4 * ty, axisLine, 1)
        const distance = vertical ? 7 : fs * 1.08
        const near = n === 0 ? nearX : nearY
        const atCorner = !vertical && Math.abs(axis.map(v) - near) * span < space * 0.45
        const away = near ? -dir : dir
        const align = vertical ? 'end' : atCorner ? (away < 0 ? 'end' : 'start') : 'middle'
        const pad = atCorner ? away * fs * 0.18 : 0
        label(
          x + tx * distance + pad,
          y + ty * distance + fs * 0.26,
          axis.text(v),
          fs * 0.8,
          align,
          mute,
          false,
          vertical ? fs * 3.55 : Math.min(4.65 * fs, space * 1.2),
        )
      }
      if (title) {
        const shift = vertical ? fs * 4 : fs * 2.28 + Math.abs(tx) * Math.max(0, space * 0.53 - 5)
        const theta = vertical ? -90 : Math.atan2(dy * dir, dx * dir) / rad
        label(
          mid[0] + tx * shift,
          mid[1] + ty * shift + fs * 0.29,
          title,
          fs * 0.94,
          'middle',
          ink,
          true,
          span + fs * 0.84,
          theta,
        )
      }
    }
    drawAxis(0, (t) => [t, nearY, 0], s.x ?? p.x)
    drawAxis(1, (t) => [nearX, t, 0], s.y ?? p.y)
    drawAxis(2, (t) => [edgeX, edgeY, t], labelZ)
    if (keyWidth)
      ramp.legend(
        W - keyWidth - 5,
        key.top + fs,
        Math.min(185, key.bottom - key.top - 2 * fs),
        keyWidth,
        mapped || flow ? colorTitle : labelZ,
      )
    key.draw()
  }
  SpecialPlots.register(
    'orthographic',
    { pointXYZ: 3, colorXYZ: 4, trackXYZ: 3, arrowXYZ: 7, columnXYZ: 3, meshXYZ: 5, ridgeXYZ: 3 },
    check,
    frame,
  )

  function fieldCheck(p, valid, whole) {
    const first = p.series[0],
      shape = first.shape
    if (shape === 'contourBands') {
      valid(
        p.domain &&
          p.series.length <= 3 &&
          new Set(p.series.map((a) => a.shape)).size === p.series.length &&
          p.series.slice(1).every((a) => a.shape === 'isoLines' || a.shape === 'fieldSites'),
        'Use contour bands with an ordered range.',
      )
      for (const a of p.series) {
        if (a.shape === 'fieldSites') continue
        let last = -1,
          ring = -1,
          count = 0,
          level
        const min = a.shape === 'isoLines' ? 2 : 3
        for (const [x, y, z, k, r = 0] of a.points) {
          valid(
            whole(k, 0, 50000) && whole(r, 0, 50000) && z >= p.domain[0] && z <= p.domain[1],
            'Check the contour levels and indices.',
          )
          if (k !== last || r !== ring) {
            valid(
              ((k === last + 1 && r === 0) || (k === last && r === ring + 1)) && (!count || count >= min),
              'Check the contour rings.',
            )
            if (k !== last) level = z
            last = k
            ring = r
            count = 0
          }
          valid(level === z, 'Keep a single height within a contour.')
          count++
        }
        valid(count >= min, 'Use complete contour shapes.')
      }
    } else {
      valid(
        p.series.length === 1 &&
          ['hexField', 'rectField'].includes(shape) &&
          first.points.every(([x, y, v, w, h]) => w > 0 && h > 0),
        'Use bins with positive widths and heights.',
      )
    }
  }
  function field(c, g, u) {
    const { s, W, H, top, bottom, fs, ink, bg, hair, mute, xy, label, line, path, pen } = g
    const { shape, p, all, format, mix } = u
    const contours = shape === 'contourBands',
      hex = shape === 'hexField'
    const main = all[0],
      data = main.points,
      values = data.map((v) => v[2])
    const range = contours ? p.domain : [Math.min(...values), Math.max(...values)]
    const ramp = MatrixPlots.scale(g, u, range, 'viridis')
    const axis = (j) => {
      const a = data.map((v) => v[j] - (contours ? 0 : v[j + 3] * (j === 1 && hex ? 2 / 3 : 0.5)))
      const b = data.map((v) => v[j] + (contours ? 0 : v[j + 3] * (j === 1 && hex ? 2 / 3 : 0.5)))
      return u.axis(
        Math.min(...a),
        Math.max(...b),
        'linear',
        { padding: 0, compact: true },
        j === 0 ? 6 : 5,
      )
    }
    const xa = axis(0),
      ya = axis(1)
    const xTitle = s.x ?? p.x,
      yTitle = s.y ?? p.y
    const keyWidth = s.colorKey === false ? 0 : Math.max(82, fs * 6)
    let L =
        16 +
        (s.hideY
          ? 0
          : Math.min(5 * fs, Math.max(...ya.ticks.map((v) => u.estimate(format(v, s, true), fs * 0.85)))) +
            (yTitle ? 1.6 * fs : 0)),
      R = W - keyWidth - 28
    let T = top + fs,
      B = bottom - (s.hideX ? fs : xTitle ? 3.05 * fs : 1.55 * fs)
    if (s.equal) {
      const size = Math.min((R - L) / (xa.max - xa.min), (B - T) / (ya.max - ya.min))
      const addX = (R - L - size * (xa.max - xa.min)) / 2,
        addY = (B - T - size * (ya.max - ya.min)) / 2
      L += addX
      R -= addX
      B -= addY
      T += addY
    }
    if (R - L < 54 || B - T < 45) throw Error('Use a wider graph or turn off equal axis units.')
    const X = (x) => (s.invertX ? R - xa.map(x) * (R - L) : L + xa.map(x) * (R - L))
    const Y = (y) => (s.invertY ? T + ya.map(y) * (B - T) : B - ya.map(y) * (B - T))
    const labelFill = s.lineColor || ink
    if (s.grid && s.grid !== 'none') {
      const dot = s.grid === 'dotted' ? 'dot' : null
      for (const v of xa.ticks) line(X(v), B, X(v), T, hair, 1, dot)
      for (const v of ya.ticks) line(L, Y(v), R, Y(v), hair, 1, dot)
    }
    if (contours) {
      const iso = all.find((a) => a.shape === 'isoLines'),
        sites = all.find((a) => a.shape === 'fieldSites')
      const draw = (marks, lines) => {
        let d = '',
          current = -1,
          ring = -1,
          level = 0
        const flush = () => {
          if (!d) return
          const color = ramp.color(level)
          if (lines)
            path(
              d,
              s.lineColor || (s.fill === 'outline' ? color : mix(color, ink, 0.5)),
              s.weight ?? 1.1,
              'none',
              s.pattern,
            )
          else path(d + 'Z', color, 0.35, color)
        }
        for (const [x, y, z, k, r = 0] of marks) {
          if (k !== current) {
            flush()
            current = k
            d = ''
            ring = -1
            level = z
          }
          const start = r !== ring
          if (start && d && !lines) d += 'Z'
          d += (start ? 'M' : 'L') + xy(X(x), Y(y))
          ring = r
        }
        flush()
      }
      if (s.fill !== 'outline') draw(data, false)
      if (iso && (s.meshEdges !== false || s.fill === 'outline')) draw(iso.points, true)
      if (!iso && s.fill === 'outline') throw Error('Try more intervals to draw contour lines.')
      if (s.fieldPoints && sites)
        for (const [x, y, z] of sites.points) {
          if (x < xa.min || x > xa.max || y < ya.min || y > ya.max) continue
          const color = s.accent || ink
          if (!s.hollow) g.marker(X(x), Y(y), (s.dot ?? 2) + 0.55, 'circle', bg)
          g.marker(X(x), Y(y), s.dot ?? 2, s.symbol || 'circle', color, s.hollow)
        }
    } else {
      for (const [x, y, v, w, h] of data) {
        const color = ramp.color(v)
        const corners = hex
          ? [
              [0, 2 / 3],
              [0.5, 1 / 3],
              [0.5, -1 / 3],
              [0, -2 / 3],
              [-0.5, -1 / 3],
              [-0.5, 1 / 3],
            ]
          : [
              [-0.5, -0.5],
              [-0.5, 0.5],
              [0.5, 0.5],
              [0.5, -0.5],
            ]
        const d = 'M' + corners.map(([dx, dy]) => xy(X(x + w * dx), Y(y + h * dy))).join('L') + 'Z'
        const border = s.binGap ?? 0.45
        path(d, border ? bg : color, border || 0.28, color)
        if (s.values) {
          const width = Math.abs(X(x + w) - X(x)),
            height = Math.abs(Y(y + h) - Y(y)),
            size = Math.min(fs * 0.9, height * 0.65)
          if (size >= 5 && width >= 7)
            label(
              X(x),
              Y(y) + size * 0.31,
              format(v, s),
              size,
              'middle',
              u.shade(color),
              true,
              width * 0.91,
            )
        }
      }
    }
    if (s.frame === 'box') g.rect(L, T, R - L, B - T, 'none', labelFill, pen)
    if (!s.hideX) {
      if (s.frame !== 'none' && s.frame !== 'box') line(L, B, R, B, labelFill, pen)
      for (const x of xa.ticks) {
        line(X(x), B, X(x), B + 4, labelFill, 1)
        label(
          X(x),
          B + fs * 1.25,
          format(x, s, true),
          fs * 0.88,
          'middle',
          mute,
          false,
          ((R - L) / Math.max(xa.ticks.length - 1, 1)) * 0.92,
        )
      }
      if (xTitle) label((L + R) / 2, B + fs * 2.7, xTitle, fs, 'middle', ink, true, R - L)
    }
    if (!s.hideY) {
      if (s.frame !== 'none' && s.frame !== 'box') line(L, T, L, B, labelFill, pen)
      for (const y of ya.ticks) {
        line(L - 4, Y(y), L, Y(y), labelFill, 1)
        label(L - 8, Y(y) + fs * 0.31, format(y, s, true), fs * 0.88, 'end', mute, false, fs * 5.2)
      }
      if (yTitle)
        label(
          L -
            (yTitle ? 1.6 * fs : 0) -
            Math.min(fs * 5, Math.max(...ya.ticks.map((v) => u.estimate(format(v, s, true), fs * 0.85)))) +
            fs * 0.1,
          (T + B) / 2,
          yTitle,
          fs,
          'middle',
          ink,
          true,
          B - T,
          -90,
        )
    }
    if (keyWidth) ramp.legend(W - keyWidth - 5, T, Math.min(B - T, 230), keyWidth, s.z ?? main.name)
  }
  SpecialPlots.register(
    'field',
    { contourBands: 5, isoLines: 4, fieldSites: 3, hexField: 5, rectField: 5 },
    fieldCheck,
    field,
  )
  return { check, fieldCheck }
})()
