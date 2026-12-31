// Matrix displays, linked dendrograms and exploratory panels. These functions
// never run an analysis. Offline viewers render stored numerical outputs.
const MatrixPlots = (() => {
  const palettes = {
    night: ['#0e132b', '#243071', '#135e9b', '#098994', '#47cbb3', '#fee992', '#fffdee'],
    ember: ['#140f29', '#432668', '#913764', '#d35d49', '#f8a329', '#ffdd75', '#fffff7'],
    mono: ['#070a12', '#ffffff'],
    negative: ['#ffffff', '#070a12'],
    diverge: ['#255FAD', '#F7F9FC', '#C94650'],
    sequential: ['#EEF7FF', '#7DC6DF', '#183D85'],
    viridis: ['#440154', '#3B518B', '#20908C', '#60C95F', '#FDE725'],
    fire: ['#371349', '#9B2B61', '#EC6337', '#FFDA72'],
    gray: ['#FFFFFF', '#222222'],
    icefire: ['#0A659D', '#61C2B7', '#F5F5EF', '#EDAA47', '#922657'],
    magma: ['#140E36', '#632087', '#B5367A', '#F86B5C', '#FFB679', '#FDFDBF'],
    cividis: ['#00224E', '#30476B', '#626D72', '#948E75', '#C8B767', '#FDE737'],
  }
  function scale(g, u, domain, defaultKey = 'diverge') {
    const { s, label, rect, fs, ink, mute } = g
    const name = s.heat || defaultKey,
      colors = palettes[name].slice()
    if (s.low) colors[0] = s.low
    if (s.high) colors[colors.length - 1] = s.high
    if (s.middle) colors[Math.floor(colors.length / 2)] = s.middle
    if (s.reverseRamp) colors.reverse()
    let [min, max] = domain
    if (
      s.heatMin == null &&
      s.heatMax == null &&
      ['diverge', 'icefire'].includes(name) &&
      min < 0 &&
      max > 0
    ) {
      max = Math.max(max, -min)
      min = -max
    }
    min = s.heatMin ?? min
    max = s.heatMax ?? max
    if (min > max) throw Error('Check the color scale limits.')
    const fraction = (v) => (max === min ? 0.5 : u.clamp((v - min) / (max - min), 0, 1))
    const at = (v) => {
      const t = u.clamp(v, 0, 1) * (colors.length - 1),
        lo = Math.floor(t)
      return u.mix(colors[lo], colors[lo + 1] || colors[lo], t - lo)
    }
    const color = (v) => at(fraction(v))
    function legend(x, y, h, width = 70, title = '') {
      if (s.colorKey === false) return
      if (title) {
        label(x, y + fs * 0.8, title, fs * 0.84, 'start', ink, true, width)
        y += fs * 1.72
        h -= fs * 1.72
      }
      const count = 128
      for (let i = 0; i < count; i++)
        rect(x, y + (h * i) / count, 11, h / count + (i === count - 1 ? 0 : 1), at(1 - i / (count - 1)))
      const ticks = h > fs * 6 && min !== max ? [1, 0.5, 0] : min === max ? [0.5] : [1, 0]
      for (const v of ticks)
        label(
          x + 16,
          y + h * (1 - v) + fs * 0.29,
          u.format(min + v * (max - min), { ...s, digits: s.digits ?? 3 }),
          fs * 0.84,
          'start',
          mute,
          false,
          width - 17,
        )
    }
    return { legend, color, min, max, at, fraction }
  }
  const matrix = new Set(['treeGrid', 'distanceGrid', 'dotGrid', 'corrGrid'])
  const branch = new Set(['rowTree', 'colTree'])
  function check(p, valid, whole) {
    const first = p.series[0],
      shape = first.shape,
      n = p.categories?.length,
      m = p.rowLabels?.length
    valid(whole(n, 1, 200), 'Check matrix labels.')
    const inside = (x, y) => whole(x, 0, n - 1) && whole(y, 0, m - 1)
    const testTree = (t, k) =>
      branch.has(t.shape) &&
      t.points.length === k - 1 &&
      t.points.every(
        ([l, r, lo, hi, h, id]) =>
          0 <= l &&
          l < r &&
          r <= k - 1 &&
          lo >= 0 &&
          hi >= 0 &&
          h + 1e-8 >= Math.max(lo, hi) &&
          whole(id, 0, k),
      )
    if (branch.has(shape)) {
      valid(
        p.series.length === 2 &&
          testTree(first, n) &&
          p.series[1].shape === 'leafColor' &&
          p.series[1].points.length === n &&
          p.series[1].points.every(([k, id], i) => k === i && whole(id, 0, n)),
        'Check the dendrogram.',
      )
    } else {
      valid(
        matrix.has(shape) && whole(m, 1, 200) && first.points.every(([x, y]) => inside(x, y)),
        'Check matrix cells.',
      )
      const ids = new Set(first.points.map(([x, y]) => x + y * n))
      valid(
        ids.size === first.points.length && (shape === 'dotGrid' || ids.size === n * m),
        'Each position needs one value.',
      )
      if (shape === 'treeGrid') {
        valid(
          first.points.every(([x, y, z, a, b]) => whole(a, 0, m) && whole(b, 0, n)) &&
            p.series.length >= 2 &&
            p.series.length <= 3 &&
            new Set(p.series.map((s) => s.shape)).size === p.series.length &&
            p.series.slice(1).every((t) => testTree(t, t.shape === 'rowTree' ? m : n)),
          'Check the dendrogram and cluster assignments.',
        )
      } else valid(p.series.length === 1, 'Select one matrix.')
      if (shape === 'distanceGrid')
        valid(m === n && first.points.every((v) => v[2] >= 0), 'Use a square, nonnegative distance matrix.')
      if (shape === 'dotGrid')
        valid(
          first.points.every((v) => v[3] >= 0) && first.points.some((v) => v[3] > 0),
          'Check marker areas.',
        )
      if (shape === 'corrGrid')
        valid(
          m === n && first.points.every(([, , r, p]) => Math.abs(r) <= 1.000001 && p >= 0 && p <= 1),
          'Check coefficients and probabilities.',
        )
    }
  }
  function mergeTree(g, t, point) {
    const { s, tone, line, mute } = g
    const limit = Math.max(...t.points.map((v) => v[4])) || 1
    const pen = s.treeWeight ?? 1.4
    for (const [a, b, x, y, d, id] of t.points) {
      const color = id && s.clusterBands !== false ? tone(id - 1).color : mute
      const l = point(a, d / limit),
        r = point(b, d / limit)
      line(...point(a, x / limit), ...l, color, pen)
      line(...l, ...r, color, pen)
      line(...point(b, y / limit), ...r, color, pen)
    }
    return limit
  }
  function dendrogram(c, g, u) {
    const { s, fs, W, top, bottom, ink, mute, hair, rect, line, label, tone } = g
    const { all, p, value, estimate } = u
    const names = p.categories,
      groups = all[1].points
    const colored = s.clusterBands !== false && groups.some((v) => v[1])
    const horizontal = s.horizontal !== false
    const labelWidth =
      s.labels === false
        ? 0
        : Math.min(
            Math.max(...names.map((v) => estimate(v, fs))) + 18,
            horizontal ? W * 0.36 : (bottom - top) * 0.34,
          )
    const l = horizontal ? 30 : fs * 4,
      r = W - (horizontal ? labelWidth + 16 : 18)
    const t = top + 10,
      b = bottom - (horizontal ? fs * 3.4 : labelWidth + 10)
    const step = (horizontal ? b - t : r - l) / names.length
    const size = Math.min(step * 0.72, fs)
    const point = (i, d) =>
      horizontal ? [r - (r - l) * d, t + step * (i + 0.5)] : [l + step * (i + 0.5), b - (b - t) * d]
    const max = Math.max(...all[0].points.map((v) => v[4]))
    if (s.scaleLabels !== false) {
      for (let i = 0; i <= (max ? 4 : 0); i++) {
        const f = i / 4,
          [x, y] = point(-0.5, f),
          [x2, y2] = point(names.length - 0.5, f)
        if (s.grid !== 'none') line(x, y, x2, y2, hair, 1, 'dot')
        label(
          horizontal ? x : l - 9,
          horizontal ? b + fs * 1.3 : y + fs * 0.3,
          u.format(max * f, { ...s, digits: s.digits ?? 3 }),
          fs * 0.85,
          horizontal ? 'middle' : 'end',
          mute,
          false,
          fs * 3.1,
        )
      }
      label(
        horizontal ? (l + r) / 2 : l - fs * 2.85,
        horizontal ? bottom - 4 : (t + b) / 2,
        p.x,
        fs,
        'middle',
        ink,
        true,
        horizontal ? r - l : b - t,
        horizontal ? 0 : -90,
      )
    }
    mergeTree(g, all[0], point)
    const stride = Math.max(1, Math.ceil(9 / step))
    names.forEach((v, i) => {
      const [x, y] = point(i, 0)
      const id = groups[i][1]
      const color = colored && id ? tone(id - 1).color : ink
      if (colored) {
        if (horizontal) rect(x + 3, y - step * 0.47, 5, step * 0.94, color)
        else rect(x - step * 0.47, y + 3, step * 0.94, 5, color)
      }
      if (i % stride === 0 && s.labels !== false) {
        const z = Math.max(7, size)
        label(
          horizontal ? x + (colored ? 13 : 7) : x + z * 0.32,
          horizontal ? y + z * 0.31 : y + (colored ? 14 : 7),
          v,
          z,
          'start',
          color,
          false,
          labelWidth - 5,
          horizontal ? 0 : 90,
        )
      }
    })
  }
  const stars = (q) => (q < 0.0001 ? '****' : q < 0.001 ? '***' : q < 0.01 ? '**' : q < 0.05 ? '*' : '')
  function grid(c, g, u) {
    const { s, fs, W, top, bottom, ink, mute, bg, hair, rect, label, marker, tone } = g
    const { p, shape, estimate, shade, value, format } = u
    const main = p.series[0],
      pts = main.points
    const dot = shape === 'dotGrid',
      corr = shape === 'corrGrid',
      distance = shape === 'distanceGrid'
    const nx = p.categories.length,
      ny = p.rowLabels.length
    const get = (a) => p.series.find((v) => v.shape === a)
    const rt = s.rowTree === false ? null : get('rowTree'),
      ct = s.colTree === false ? null : get('colTree')
    const rowBand = s.clusterBands !== false && shape === 'treeGrid' && pts.some((v) => v[3] > 0)
    const colBand = s.clusterBands !== false && shape === 'treeGrid' && pts.some((v) => v[4] > 0)
    const ramp = scale(
      g,
      u,
      p.domain || [Math.min(...pts.map((v) => v[2])), Math.max(...pts.map((v) => v[2]))],
      distance ? 'viridis' : 'diverge',
    )
    const largest = dot ? Math.max(...pts.map((v) => v[3])) : 1
    const keyWidth = s.colorKey === false ? 0 : dot ? 104 : 80
    const rw = s.hideY ? 0 : Math.min(W * 0.25, Math.max(...p.rowLabels.map((t) => estimate(t, fs))) + 15)
    const side = rt ? Math.min(126, W * 0.17 * (s.treeSize ?? 1)) : 0
    const head = ct ? Math.min((bottom - top) * 0.34, 68 * (s.treeSize ?? 1)) : 0
    const xTitle = dot ? (s.x ?? p.x) : '',
      yTitle = dot ? (s.y ?? p.y) : ''
    const left = 16 + (rt ? side : rw + (yTitle && !s.hideY ? fs * 1.5 : 0)) + (rowBand ? 10 : 0)
    const right = W - keyWidth - 16 - (rt ? rw : 0)
    const t = top + 5 + head + (colBand ? 10 : 0)
    const maxX = Math.max(...p.categories.map((v) => estimate(v, fs)))
    const square = s.squareCells ?? (corr || distance)
    const tilt =
      s.angle === 'vertical'
        ? -90
        : s.angle === 'diagonal'
          ? -45
          : s.angle === 'flat'
            ? 0
            : maxX > Math.min((right - left) / nx, square ? (bottom - t - fs - 8) / ny : Infinity) - 4
              ? -55
              : 0
    const low =
      bottom - (s.hideX ? 4 : (xTitle ? fs * 1.65 : 0) + (tilt ? Math.min(95, maxX + 13) : fs + 8))
    const sideLength = Math.min((right - left) / nx, (low - t) / ny)
    const cw = square ? sideLength : (right - left) / nx,
      ch = square ? sideLength : (low - t) / ny
    if (cw < 0.65 || ch < 0.65 || low <= t || right <= left)
      throw Error('Give the matrix more room or hide some labels.')
    const x0 = left + (right - left - cw * nx) / 2,
      y0 = t + (low - t - ch * ny) / 2
    const x1 = x0 + cw * nx,
      y1 = y0 + ch * ny
    const X = (x) => x0 + (x + 0.5) * cw,
      Y = (y) => y0 + (y + 0.5) * ch
    const gap = Math.min(s.tileGap ?? 0.9, cw * 0.24, ch * 0.24)
    if (rt) mergeTree(g, rt, (i, h) => [x0 - h * (side - 6) - (rowBand ? 13 : 5), Y(i)])
    if (ct) mergeTree(g, ct, (i, h) => [X(i), y0 - h * (head - 6) - (colBand ? 13 : 5)])
    const rowStrips = new Set(),
      colStrips = new Set()
    const keyHeight = Math.max(Math.min(68, y1 - y0), Math.min(212, (y1 - y0) * (dot ? 0.42 : 0.87)))
    const keyTop = y0 + 3 + keyHeight + fs * 1.6
    const keyStep = Math.min(48, (y1 - keyTop - fs * 0.5) / 3)
    const maxR = Math.min(
      (Math.min(cw, ch) - gap) * 0.45 * (s.dotScale ?? 1),
      dot && s.colorKey !== false && keyStep >= 9 ? keyStep * 0.425 : Infinity,
    )
    const mode = s.matrixView || (corr ? 'mixed' : dot ? 'dots' : 'tiles')
    const cutoff = s.testAlpha ?? 0.05
    for (const [x, y, v, w, cc] of pts) {
      const cx = X(x),
        cy = Y(y),
        col = ramp.color(v)
      if (rowBand && w && !rowStrips.has(y)) {
        rect(x0 - 10, cy - ch / 2, 7, ch, tone(w - 1).color)
        rowStrips.add(y)
      }
      if (colBand && cc && !colStrips.has(x)) {
        rect(cx - cw / 2, y0 - 10, cw, 7, tone(cc - 1).color)
        colStrips.add(x)
      }
      if (
        (distance || corr) &&
        ((s.triangle === 'lower' && y < x) ||
          (s.triangle === 'upper' && y > x) ||
          (s.noDiagonal && x === y))
      )
        continue
      if (corr && s.filterTests && w > cutoff && x !== y) continue
      const bubble = dot || mode === 'dots' || (mode === 'mixed' && y > x)
      const textOnly = mode === 'text' || (mode === 'mixed' && y <= x)
      const size = Math.min(fs, ch * 0.56, cw * 0.4)
      let color = ink
      if (textOnly && !dot) {
        color = x === y ? mute : Math.abs(v) > 0.3 ? u.mix(col, ink, 0.38) : ink
      } else if (bubble) {
        if (s.grid !== 'none') rect(cx - cw / 2, cy - ch / 2, cw, ch, 'none', hair, 0.6)
        const area = dot ? w / largest : corr ? Math.abs(v) : ramp.fraction(v)
        const r = maxR * Math.sqrt(area)
        if (r > 0) marker(cx, cy, r, s.symbol || 'circle', col, s.hollow)
        if (!s.hollow && r > size * 1.24) color = shade(col)
      } else {
        rect(cx - (cw - gap) / 2, cy - (ch - gap) / 2, cw - gap, ch - gap, col)
        color = shade(col)
      }
      const showStars = corr && s.matrixStars && x !== y && w <= cutoff
      const suffix = showStars ? stars(w) : ''
      if (size >= 6 && (s.heatValues || textOnly || showStars)) {
        const text = s.heatValues || textOnly ? format(v, { ...s, digits: s.digits ?? (corr ? 2 : 3) }) : ''
        const split = text && suffix && ch > size * 1.72
        const caption = split ? text : text + suffix
        const z = Math.min(size, (cw - 3) / Math.max(1, estimate(caption, 1)))
        if (z >= 5.4)
          label(cx, cy + z * (split ? -0.08 : 0.32), caption, z, 'middle', color, x === y && corr, cw - 1)
        if (split)
          label(
            cx,
            cy + Math.min(ch * 0.46, z * 0.98),
            suffix,
            Math.min(z, size * 0.94),
            'middle',
            color,
            true,
            cw - 1,
          )
      }
    }
    if (!s.hideY) {
      const step = Math.max(1, Math.ceil(10 / ch))
      const size = Math.max(7, Math.min(fs, ch * step * 0.76))
      p.rowLabels.forEach((v, j) => {
        if (j % step === 0)
          label(rt ? x1 + 8 : x0 - 8, Y(j) + size * 0.34, v, size, rt ? 'start' : 'end', ink, false, rw - 8)
      })
      if (yTitle) label(fs + 2, (y0 + y1) / 2, yTitle, fs, 'middle', ink, true, y1 - y0, -90)
    }
    if (!s.hideX) {
      const step = Math.max(1, Math.ceil((tilt ? 10 : 16) / cw))
      const size = Math.max(7, Math.min(fs, cw * step * 0.82))
      p.categories.forEach((v, i) => {
        if (i % step === 0)
          label(
            X(i) + (tilt ? size * 0.27 : 0),
            y1 + size * 0.97,
            v,
            size,
            tilt ? 'end' : 'middle',
            ink,
            false,
            tilt ? 94 : cw * step - 2,
            tilt,
          )
      })
      if (xTitle) label((x0 + x1) / 2, bottom - 1, xTitle, fs, 'middle', ink, true, x1 - x0)
    }
    if (s.colorKey !== false) {
      const keyX = Math.min(W - keyWidth, x1 + (rt ? rw : 0) + 19)
      const h = keyHeight
      const ky = dot ? y0 + 3 : (y0 + y1 - h) / 2
      ramp.legend(keyX, ky, h, keyWidth - 6, dot ? main.name : '')
      if (dot) {
        const top = keyTop
        const title = main.labels?.[0] || 'Area'
        const step = keyStep
        if (step >= 9) {
          label(keyX, top, title, fs * 0.84, 'start', ink, true, keyWidth - 6)
          const r = maxR
          for (const [j, amount] of [0.1, 0.5, 1].entries()) {
            const y = top + step * (j + 0.85)
            marker(keyX + r, y, Math.sqrt(amount) * r, s.symbol || 'circle', mute, s.hollow)
            label(
              keyX + 2 * r + 7,
              y + fs * 0.27,
              format(largest * amount, { ...s, digits: s.digits ?? 2 }),
              fs * 0.83,
              'start',
              mute,
              false,
              keyWidth - 2 * r - 14,
            )
          }
        }
      }
    }
  }
  SpecialPlots.register(
    'matrix',
    { treeGrid: 5, rowTree: 6, colTree: 6, leafColor: 2, dotGrid: 4, corrGrid: 4, distanceGrid: 3 },
    check,
    (c, g, u) => (branch.has(u.shape) ? dendrogram(c, g, u) : grid(c, g, u)),
  )

  function pairCheck(p, valid, whole) {
    const n = p.categories?.length
    valid(
      whole(n, 2, 9) &&
        p.series.length >= 3 &&
        p.series.length <= 26 &&
        p.series[0].shape === 'pairHist' &&
        p.series[1].shape === 'pairR' &&
        p.series.slice(2).every((a) => a.shape === 'pairPoint'),
      'Select compatible columns for pair panels.',
    )
    const inBounds = (i) => whole(i, 0, n - 1)
    const hist = p.series[0].points
    valid(
      hist.length <= 64 * n &&
        new Set(hist.map((v) => v[0])).size === n &&
        hist.every(([i, l, h, y]) => inBounds(i) && h > l && whole(y, 0, 50000)),
      'Check the histogram limits.',
    )
    const limits = Array.from({ length: n }, (_, i) => limitsFor(hist, i))
    valid(
      limits.every((v) => v.h > v.l && v.max >= 1),
      'Check the histogram counts.',
    )
    valid(
      p.series[1].points.every(
        ([i, j, r, q, z]) =>
          inBounds(i) &&
          inBounds(j) &&
          i < j &&
          Math.abs(r) <= 1.00001 &&
          q >= 0 &&
          q <= 1 &&
          z >= 0 &&
          z <= 1,
      ),
      'Check matrix coefficients.',
    )
    valid(
      p.series
        .slice(2)
        .every((a) =>
          a.points.every(
            ([i, j, x, y]) =>
              inBounds(i) &&
              inBounds(j) &&
              i < j &&
              x >= limits[i].l &&
              x <= limits[i].h &&
              y >= limits[j].l &&
              y <= limits[j].h,
          ),
        ),
      'Check scatterplot points.',
    )
  }
  function limitsFor(hist, i) {
    const v = hist.filter((row) => row[0] === i)
    return {
      l: Math.min(...v.map((r) => r[1])),
      h: Math.max(...v.map((r) => r[2])),
      max: Math.max(...v.map((r) => r[3])),
    }
  }
  function pairs(c, g, u) {
    const { s, W, fs, mute, hair, bg, ink, rect, label, marker } = g
    const { p, active, key, mix, format, shade } = u
    const groups = active.filter((v) => v.shape === 'pairPoint')
    if (!groups.length) throw Error('Show at least one group of points.')
    const k = key(groups)
    const n = p.categories.length
    const plotSize = Math.min(k.right - 12, k.bottom - k.top)
    const step = plotSize / n,
      half = step * 0.5
    const x0 = (k.right + 22 - plotSize) / 2,
      y0 = (k.top + k.bottom - plotSize) / 2
    const gap = Math.min(step * 0.16, s.tileGap ?? 3)
    const T = (i) => y0 + i * step,
      L = (i) => x0 + i * step
    const ramp = scale(g, u, [-1, 1])
    const hist = p.series[0].points
    const limits = Array.from({ length: n }, (_, i) => limitsFor(hist, i))
    const pad = Math.min(half * 0.26, 5) + gap * 0.5
    const span = step - 2 * pad
    const at = (i, x) => pad + ((x - limits[i].l) / (limits[i].h - limits[i].l)) * span
    const size = Math.max(7, Math.min(fs, step * 0.145))
    for (let i = 0; i < n; i++)
      for (let j = i; j < n; j++)
        rect(L(i) + gap * 0.5, T(j) + gap * 0.5, step - gap, step - gap, bg, hair, 0.85)
    for (const [i, l, h, m] of hist) {
      const x = L(i) + at(i, l),
        y = T(i) + step - pad
      const w = at(i, h) - at(i, l),
        height = (span * 0.69 * m) / limits[i].max
      rect(x, y - height, Math.max(0.1, w * 0.93), height, mix(g.accent, bg, 0.22))
    }
    for (let i = 0; i < n; i++)
      label(
        L(i) + half,
        T(i) + size * 1.35 + gap * 0.5,
        p.categories[i],
        size,
        'middle',
        ink,
        true,
        step - gap - 5,
      )
    for (const [i, j, r, raw, q] of p.series[1].points) {
      const x = L(j) + half,
        y = T(i) + half
      const filtered = s.filterTests && q > (s.testAlpha ?? 0.05)
      const col = filtered ? mix(hair, bg, 0.75) : ramp.color(r)
      rect(x - half + gap * 0.5, y - half + gap * 0.5, step - gap, step - gap, col)
      if (!filtered) {
        const secondary = s.showPairP !== false && span > 24
        label(
          x,
          y + size * (secondary ? 0.06 : 0.38),
          format(r, { ...s, digits: s.digits ?? 2 }),
          size * 1.36,
          'middle',
          shade(col),
          true,
          step - gap - 4,
        )
        if (secondary)
          label(
            x,
            y + size * 1.26,
            'p ' + (q < 0.001 ? '< 0.001' : format(q, { digits: 2 })),
            size * 0.82,
            'middle',
            shade(col),
            false,
            step - gap - 6,
          )
      }
    }
    for (const row of groups)
      for (const [i, j, x, y] of row.points) {
        const r = Math.min(pad * 0.77, span * 0.1, row.dot * 0.46)
        marker(L(i) + at(i, x), T(j) + step - at(j, y), r, row.marker, row.color, s.hollow)
      }
    k.draw()
  }
  SpecialPlots.register('pairs', { pairHist: 4, pairR: 5, pairPoint: 4 }, pairCheck, pairs)
  function profileCheck(p, valid, whole) {
    const n = p.categories?.length
    const first = p.series[0]
    valid(
      whole(n, 2, 24) &&
        first.shape === 'profileLimits' &&
        first.points.length === n &&
        first.points.every(([k, l, h], i) => i === k && h > l),
      'Check parallel axes.',
    )
    valid(
      p.series.length >= 2 &&
        p.series.length <= 25 &&
        p.series
          .slice(1)
          .every(
            (a) =>
              a.shape === 'profileLine' &&
              a.points.length % n === 0 &&
              a.points.every(
                ([i, y, z], j) =>
                  i === j % n &&
                  Math.floor(j / n) === z &&
                  y >= first.points[i][1] &&
                  y <= first.points[i][2],
              ),
          ),
      'Check parallel data.',
    )
  }
  function parallel(c, g, u) {
    const { s, fs, bg, mute, ink, label, path, line, marker } = g
    const { active, p, format, pathLine, key, mix } = u
    const rows = active.filter((a) => a.shape === 'profileLine')
    if (!rows.length) throw Error('Show at least one series.')
    const k = key(rows.map((a) => ({ ...a, shape: 'line' })))
    const n = p.categories.length
    const left = Math.min(65, fs * 4),
      right = k.right - left + 18
    const top = k.top + (s.labels === false ? 8 : fs * 1.8) + (s.scaleLabels === false ? 0 : fs * 1.5)
    const bottom = k.bottom - (s.scaleLabels === false ? 7 : fs * 1.55)
    if (bottom - top < 50) throw Error('Give the profiles more room.')
    const step = (right - left) / (n - 1)
    const X = (i) => left + step * i
    const at = (i, v) => {
      const [, l, h] = p.series[0].points[i]
      return [X(i), bottom - ((v - l) / (h - l)) * (bottom - top)]
    }
    const size = Math.max(7, Math.min(fs, step * 0.28))
    const fmt = (v) => format(v, { ...s, digits: s.digits ?? 3 })
    for (const [i, l, h] of p.series[0].points) {
      const x = X(i)
      line(x, top, x, bottom, mute, g.pen * 0.7)
      if (s.labels !== false) label(x, k.top + size, p.categories[i], size, 'middle', ink, true, step - 4)
      if (s.scaleLabels !== false) {
        label(x, top - 5, fmt(h), size * 0.86, 'middle', mute, false, step - 2)
        label(x, bottom + size * 1.4, fmt(l), size * 0.86, 'middle', mute, false, step - 2)
      }
      if (s.grid !== 'none') {
        const count = s.gridLevels ?? 4
        for (let j = 0; j <= count; j++)
          line(
            x - 4,
            top + (j * (bottom - top)) / count,
            x + 4,
            top + (j * (bottom - top)) / count,
            mute,
            1,
          )
      }
    }
    for (const row of rows)
      for (let j = 0; j < row.points.length; j += n) {
        const data = row.points.slice(j, j + n).map(([i, y]) => at(i, y))
        const color = rows.length === 1 ? mix(row.color, bg, ((j / n) % 5) * 0.136) : row.color
        path(pathLine(data, 'line'), color, row.weight * 0.61, 'none', row.pattern)
        if (s.profilePoints)
          for (const pos of data) marker(...pos, row.dot * 0.68, row.marker, color, s.hollow)
      }
    k.draw()
  }
  SpecialPlots.register('profiles', { profileLimits: 3, profileLine: 3 }, profileCheck, parallel)
  return { palettes, scale }
})()
