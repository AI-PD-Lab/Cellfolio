// Resolution-independent scientific charts and tables. All coordinates and
// markup are generated here from validated numeric data, never from worksheet HTML.
const ScientificDrawing = (() => {
  let serial = 0
  const fmt = (v) => (Math.abs(v) < 0.00001 ? '0' : String(+v.toFixed(3)))
  const xml = (s) =>
    String(s ?? '').replace(
      /[<>"'&\x00-\x08\x0B-\x1F]/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c] || ' ',
    )
  const clamp = (n, lo, hi) => Math.min(Math.max(n, lo), hi)
  function mix(a, b, t) {
    return (
      '#' +
      [1, 3, 5]
        .map((i) =>
          Math.round(
            parseInt(a.slice(i, i + 2), 16) * (1 - clamp(t, 0, 1)) +
              parseInt(b.slice(i, i + 2), 16) * clamp(t, 0, 1),
          )
            .toString(16)
            .padStart(2, '0'),
        )
        .join('')
    )
  }
  function shade(a) {
    const c = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16))
    return c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114 > 152 ? '#141B2D' : '#FFFFFF'
  }
  function format(v, s = {}, axis = false) {
    if (v == null) return '–'
    if (typeof v !== 'number') return String(v)
    const n = s.digits ?? (axis ? 4 : 5)
    let z = v
    if (s.format === 'percent') z *= 100
    let label
    if (s.format === 'fixed' || s.format === 'percent')
      label = z.toFixed(s.digits ?? (s.format === 'percent' ? 0 : 2))
    else if (z === 0) label = '0'
    else if (s.format === 'scientific' || Math.abs(z) < 0.0001 || Math.abs(z) >= 1e6)
      label = z.toExponential(s.digits ?? 2).replace('e+', 'e')
    else label = String(+z.toPrecision(Math.max(1, n)))
    return (
      (s.prefix || '') + label.replace(/^-/, '−') + (s.format === 'percent' ? '%' : '') + (s.suffix || '')
    )
  }
  function axis(min, max, scale, options, target) {
    const log = scale === 'log' || scale === 'log2',
      base = scale === 'log2' ? 2 : 10,
      sqrt = scale === 'sqrt'
    const logit = scale === 'logit',
      asinh = scale === 'asinh',
      symmetric = scale === 'symlog'
    const transform = (x) =>
      logit
        ? Math.log(x / (1 - x))
        : asinh
          ? Math.asinh(x)
          : symmetric
            ? (Math.sign(x) * Math.log1p(Math.abs(x))) / Math.LN10
            : log
              ? Math.log(x) / Math.log(base)
              : sqrt
                ? Math.sqrt(x)
                : x
    const inverse = (x) =>
      logit
        ? 1 / (1 + Math.exp(-x))
        : asinh
          ? Math.sinh(x)
          : symmetric
            ? Math.sign(x) * Math.expm1(Math.LN10 * Math.abs(x))
            : log
              ? base ** x
              : sqrt
                ? x * x
                : x
    if (logit && [min, max, options.min, options.max].some((x) => x != null && !(x > 0 && x < 1)))
      throw Error('Use proportions strictly between 0 and 1 on a logit scale.')
    if (log && min <= 0) throw Error('Use positive values and interval limits for a log axis.')
    if (sqrt && min < 0) throw Error('Use nonnegative values for a square root axis.')
    let lo = transform(min),
      hi = transform(max)
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) throw Error('Check the axis values.')
    if (lo === hi) {
      const ext = log ? 0.4 : Math.abs(lo) * 0.12 || 1
      lo -= ext
      hi += ext
    }
    const a = options.min,
      b = options.max
    if ((log && ((a != null && a <= 0) || (b != null && b <= 0))) || (sqrt && (a < 0 || b < 0)))
      throw Error('Check the limits for the selected axis scale.')
    const delta = hi - lo
    const pad = delta * (options.padding ?? 0.05)
    if (a != null) lo = transform(a)
    else if (min !== 0 || !options.zero) lo -= pad
    if (b != null) hi = transform(b)
    else if (max !== 0 || !options.zero) hi += pad
    if (sqrt) lo = Math.max(0, lo)
    if (!(hi > lo)) throw Error('Choose axis limits that cover the data.')
    const span = hi - lo
    let approx = span / target
    if (!(approx > 0)) throw Error('Rescale very small values to show distinct ticks.')
    const unit = 10 ** Math.floor(Math.log10(approx))
    let step = options.step || unit * ([1, 2, 2.5, 5, 10].find((x) => x * unit >= approx * 0.9) || 10)
    if (log) step = Math.max(1, Math.ceil(span / (target + 1)))
    if (!step || !Number.isFinite(step) || span / step > 120) throw Error('Choose a larger tick interval.')
    if (!options.step && !log && !sqrt && !logit) {
      if (a == null && (min > 0 || (min === 0 && options.zero)) && lo < step * 0.32 && hi > 0) lo = 0
      if (b == null && (max < 0 || (max === 0 && options.zero)) && -hi < step * 0.32 && lo < 0) hi = 0
    }
    if (!options.compact && (options.nice || log)) {
      if (a == null) lo = Math.floor(lo / step + 1e-10) * step
      if (b == null) hi = Math.ceil(hi / step - 1e-10) * step
    }
    const ticks = [],
      minor = []
    const first = Math.ceil(lo / step - 1e-9)
    for (let i = 0; i < 122; i++) {
      const n = (first + i) * step
      if (n > hi + step * 1e-9) break
      const val = inverse(n)
      if (Number.isFinite(val)) ticks.push(+val.toPrecision(14))
    }
    if (logit && !options.step) {
      const fractions = [
        0.00001, 0.0001, 0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95,
        0.975, 0.99, 0.995, 0.999, 0.9999, 0.99999,
      ].filter((t) => transform(t) >= lo && transform(t) <= hi)
      if (fractions.length >= 2) {
        const keep = [fractions[0]]
        for (const v of fractions.slice(1, -1))
          if (
            transform(v) - transform(keep.at(-1)) >= span / (target + 1) &&
            transform(fractions.at(-1)) - transform(v) >= span / (target + 1)
          )
            keep.push(v)
        ticks.splice(0, ticks.length, ...keep, fractions.at(-1))
      }
    }
    if (ticks.length < 2) {
      ticks.length = 0
      for (let j = 0; j <= 4; j++) ticks.push(+inverse(lo + ((hi - lo) * j) / 4).toPrecision(8))
    }
    if (log && step === 1 && base === 10) {
      for (let i = Math.floor(lo); i <= Math.ceil(hi); i++)
        for (let v = 2; v <= 9; v++) {
          const m = 10 ** i * v
          if (transform(m) > lo && transform(m) < hi) minor.push(m)
        }
    } else if (!log) {
      for (let i = 1; i < ticks.length; i++) {
        const from = transform(ticks[i - 1]),
          to = transform(ticks[i])
        for (let j = 1; j <= 4; j++) minor.push(inverse(from + ((to - from) * j) / 5))
      }
    }
    return {
      map: (x) => clamp((transform(x) - lo) / (hi - lo), -50, 51),
      ticks,
      minor,
      min: inverse(lo),
      max: inverse(hi),
    }
  }
  const estimate = (str, fs) =>
    Array.from(String(str)).reduce(
      (w, c) =>
        w +
        (/[il.,:' |!]/.test(c)
          ? 0.29
          : /[A-ZMW%]/.test(c)
            ? 0.73
            : /[^\u0000-\u02FF]/.test(c)
              ? 0.85
              : 0.57),
      0,
    ) * fs
  function shorten(value, fs, width) {
    const label = String(value ?? '')
    if (!width || estimate(label, fs) <= width) return label
    let n = 0,
      s = 0
    for (const c of label) {
      if ((s += estimate(c, fs)) > width - fs) break
      n += c.length
    }
    return n ? label.slice(0, n).trimEnd() + '…' : '…'
  }
  function context(c, trace, panelSize) {
    const s = c.style || {},
      [W, H] = panelSize || ScienceData.sizes(c)
    const dark = s.theme === 'dark',
      classic = s.theme === 'classic',
      mono = s.theme === 'mono'
    const bg = s.background || (dark ? '#19203A' : '#FFFFFF'),
      ink = s.ink || (dark ? '#F0F3FE' : classic || mono ? '#15171D' : '#202D46')
    const mute = mix(ink, bg, classic ? 0.08 : 0.18),
      hair = mix(ink, bg, 0.84),
      lineColor = s.lineColor || ink
    const colors = ScienceData.paints[s.palette || (mono ? 'slate' : 'orchard')]
    const accent = s.accent || colors[0],
      fs = s.size ?? 14,
      titleSize = s.titleSize ?? (c.table ? 19 : 22),
      weight = s.weight ?? 2.3
    const pen = s.axisWidth ?? (classic ? 2 : 1.55)
    const out = [
      '<g font-family="' +
        xml(s.font || 'Arial') +
        '" fill="' +
        ink +
        '" stroke="none" stroke-linecap="round" stroke-linejoin="round">',
    ]
    const add = (v) => out.push(v)
    let clipBox = null
    const clipTrace = (box) => {
      clipBox = box
    }
    function rect(x, y, w, h, fill, stroke = 'none', sw = 0, r = 0, crisp = false) {
      if (w < 0) {
        x += w
        w = -w
      }
      if (h < 0) {
        y += h
        h = -h
      }
      trace?.({ kind: 'rect', x, y, w, h, fill, stroke, sw, r: Math.min(w / 2, h / 2, r), clip: clipBox })
      add(
        (crisp ? '<rect shape-rendering="crispEdges" x="' : '<rect x="') +
          fmt(x) +
          '" y="' +
          fmt(y) +
          '" width="' +
          fmt(w) +
          '" height="' +
          fmt(h) +
          '" rx="' +
          fmt(Math.min(w / 2, h / 2, r)) +
          '" fill="' +
          fill +
          '" stroke="' +
          stroke +
          '" stroke-width="' +
          sw +
          '"/>',
      )
    }
    function path(d, stroke, sw = 1, fill = 'none', pattern = 'solid') {
      if (!d) return
      trace?.({ kind: 'path', d, stroke, sw, fill, pattern, clip: clipBox })
      const dash =
        pattern === 'dash' ? ' stroke-dasharray="6 5"' : pattern === 'dot' ? ' stroke-dasharray="1 4"' : ''
      add(
        '<path d="' +
          d +
          '" stroke="' +
          stroke +
          '" stroke-width="' +
          sw +
          '" fill="' +
          fill +
          '"' +
          dash +
          '/>',
      )
    }
    const xy = (x, y) => fmt(x) + ' ' + fmt(y)
    const line = (x, y, x2, y2, stroke = lineColor, sw = pen, pattern) =>
      path('M' + xy(x, y) + 'L' + xy(x2, y2), stroke, sw, 'none', pattern)
    const label = (x, y, value, size = fs, align = 'middle', fill = ink, bold = false, max, rotate = 0) => {
      if (value == null || value === '') return
      const valueText = shorten(value, size, max)
      trace?.({
        kind: 'text',
        x,
        y,
        text: valueText,
        full: String(value),
        size,
        align,
        fill,
        bold,
        rotate,
        width: estimate(valueText, size),
        clip: clipBox,
      })
      add(
        '<text x="' +
          fmt(x) +
          '" y="' +
          fmt(y) +
          '" text-anchor="' +
          align +
          '" fill="' +
          fill +
          '" font-size="' +
          fmt(size) +
          '"' +
          (bold ? ' font-weight="700"' : '') +
          (rotate ? ' transform="rotate(' + rotate + ' ' + xy(x, y) + ')"' : '') +
          '>' +
          (valueText !== String(value) ? '<title>' + xml(value) + '</title>' : '') +
          xml(valueText) +
          '</text>',
      )
    }
    const marker = (x, y, r, symbol, color, hollow = false) => {
      if (symbol === 'none' || r <= 0) return
      const fill = hollow ? bg : color,
        sw = hollow ? Math.min(r * 0.5, 1.8) : 0.5
      if (symbol === 'square') rect(x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8, fill, color, sw)
      else if (symbol === 'circle') {
        trace?.({
          kind: 'ellipse',
          x: x - r,
          y: y - r,
          w: 2 * r,
          h: 2 * r,
          stroke: color,
          sw,
          fill,
          clip: clipBox,
        })
        add(
          '<circle cx="' +
            fmt(x) +
            '" cy="' +
            fmt(y) +
            '" r="' +
            fmt(r) +
            '" fill="' +
            fill +
            '" stroke="' +
            color +
            '" stroke-width="' +
            sw +
            '"/>',
        )
      } else if (symbol === 'plus' || symbol === 'cross') {
        if (symbol === 'plus') {
          line(x - r, y, x + r, y, color, 1.7)
          line(x, y - r, x, y + r, color, 1.7)
        } else {
          line(x - r * 0.85, y - r * 0.85, x + r * 0.85, y + r * 0.85, color, 1.7)
          line(x - r * 0.85, y + r * 0.85, x + r * 0.85, y - r * 0.85, color, 1.7)
        }
      } else if (symbol === 'diamond')
        path(
          'M' +
            xy(x - r * 1.25, y) +
            'L' +
            xy(x, y - r * 1.25) +
            'L' +
            xy(x + r * 1.25, y) +
            'L' +
            xy(x, y + r * 1.25) +
            'Z',
          color,
          sw,
          fill,
        )
      else {
        const d = symbol === 'down' ? -1 : 1
        path(
          'M' +
            xy(x, y - r * 1.3 * d) +
            'L' +
            xy(x - r * 1.18, y + r * 0.9 * d) +
            'L' +
            xy(x + r * 1.18, y + r * 0.9 * d) +
            'Z',
          color,
          sw,
          fill,
        )
      }
    }
    const tone = (id, pointRadius) => {
      const t = s.tones?.[id] || {}
      return {
        ...t,
        color: t.color || (dark ? mix(colors[id % colors.length], ink, 0.27) : colors[id % colors.length]),
        dot: t.dot ?? s.dot ?? pointRadius ?? 4.1,
        marker: t.marker || s.symbol || (mono ? ScienceData.markers[id % 6] : 'circle'),
        pattern: t.pattern || s.pattern || 'solid',
        bandMode: t.bandMode || s.bandMode || (s.errors === 'none' ? 'none' : s.fill === 'outline' ? 'lines' : 'ribbon'),
        bandEvery: t.bandEvery ?? s.bandEvery ?? 1,
        band: t.band ?? s.band,
        errorPattern: t.errorPattern || s.errorPattern || 'solid',
        errorSide: t.errorSide || s.errorSide || 'both',
        xErrorSide: t.xErrorSide || s.xErrorSide || 'both',
        errorColor: t.errorColor || s.errorColor,
        errorWeight: t.errorWeight ?? s.errorWeight,
        weight: t.weight ?? weight,
      }
    }
    if (!s.transparent) rect(0, 0, W, H, bg)
    const heading = s.showTitle !== false && c.title
    let top = c.table ? 9 : 15
    if (heading) {
      label(W / 2, top + titleSize * 0.85, c.title, titleSize, 'middle', ink, true, W - 22)
      top += titleSize + 9
    }
    const subtitle = s.subtitle ?? (s.showTitle !== false ? c.plot?.subtitle : '')
    if (subtitle) {
      label(W / 2, top + fs * 0.75, subtitle, fs, 'middle', mute, false, W - 22)
      top += fs + 8
    }
    let bottom = H - 12
    if (s.footnote) {
      label(W / 2, H - 9, s.footnote, fs * 0.84, 'middle', mute, false, W - 22)
      bottom -= fs + 5
    }
    return {
      s,
      W,
      H,
      top,
      bottom,
      ink,
      bg,
      accent,
      fs,
      titleSize,
      mute,
      hair,
      pen,
      classic,
      dark,
      tone,
      add,
      rect,
      path,
      line,
      label,
      marker,
      xy,
      out,
      clipTrace,
    }
  }
  function table(c, g) {
    const { s, W, top, ink, bg, fs, mute, hair, accent, rect, label, line } = g
    const data = c.table
    const from = Math.min(s.startRow || 0, Math.max(data.rows.length - 1, 0)),
      start = Math.min(s.startCol || 0, Math.max(data.headers.length - 1, 0))
    const headers = data.headers.slice(start, start + (s.colCount || 6)),
      rows = data.rows
        .slice(from, from + (s.rowCount || 10))
        .map((r) => r.slice(start, start + headers.length))
    if (s.showRowNumbers) {
      headers.unshift('#')
      rows.forEach((r, i) => r.unshift(from + i + 1))
    }
    const lineH = s.rowHeight || 30,
      size = Math.min(fs, lineH * 0.74)
    const lengths = headers.map((h, j) =>
      Math.max(3, estimate(h, size) / size, ...rows.map((row) => estimate(format(row[j], s), size) / size)),
    )
    const min = lengths.map((l, j) => (s.showRowNumbers && !j ? 3.5 : Math.min(24, l) + 3))
    const width = W - 18,
      total = min.reduce((a, b) => a + b, 0)
    const draw = (row, y, header, idx) => {
      const dark = header && (!s.heading || s.heading === 'dark')
      const stripe = s.stripes || 'rows'
      let x = 9
      row.forEach((v, j) => {
        const w = (width * min[j]) / total
        const shadeCell =
          !header && ((stripe === 'rows' && idx % 2 === 1) || (stripe === 'columns' && j % 2 === 1))
        const col = header
          ? dark
            ? accent
            : s.heading === 'plain'
              ? bg
              : mix(accent, bg, 0.84)
          : shadeCell
            ? mix(accent, bg, 0.93)
            : bg
        if (col !== bg || !s.transparent) rect(x, y, w + 0.1, lineH, col)
        const anchor = header
          ? 'start'
          : s.align === 'left'
            ? 'start'
            : s.align === 'right'
              ? 'end'
              : s.align === 'center'
                ? 'middle'
                : typeof v === 'number'
                  ? 'end'
                  : 'start'
        const xx = x + (anchor === 'middle' ? w / 2 : anchor === 'end' ? w - 8 : 8)
        label(
          xx,
          y + lineH / 2 + size * 0.35,
          header ? v : format(v, s),
          size,
          anchor,
          header ? (dark ? shade(accent) : ink) : v == null ? mute : ink,
          header || (s.firstBold && j === 0),
          w - 14,
        )
        x += w
      })
      if (header || stripe === 'rules')
        line(9, y + lineH, W - 9, y + lineH, header ? accent : hair, header ? 1.4 : 1)
    }
    let y = top
    if (s.showHeader !== false) {
      draw(headers, y, true, 0)
      y += lineH
    }
    rows.forEach((row, i) => {
      draw(row, y, false, i)
      y += lineH
    })
    line(9, y, W - 9, y, hair, 1)
  }
  function circular(c, g) {
    const { s, W, top, bottom, fs, ink, mute, bg, path, xy, label, marker, tone } = g
    const series = c.plot.series[0],
      wedges = series.points
        .map((p, i) => ({ name: c.plot.categories?.[i] || String(i + 1), value: p[1], ...tone(i) }))
        .filter((w) => !w.hidden)
    const total = wedges.reduce((a, b) => a + b.value, 0)
    if (!total) throw Error('Leave a category visible.')
    let start = -Math.PI * 0.5
    const legend = s.legend !== 'none',
      side = legend
        ? Math.min(W * 0.48, Math.max(180, ...wedges.map((w) => estimate(w.name, fs) + 100)))
        : 0
    const cx = (W - side) / 2,
      cy = (top + bottom) / 2,
      r = Math.min(cx - 14, (bottom - top - 14) / 2),
      inner = series.shape === 'donut' ? r * 0.55 : 0
    const xyPolar = (d, a) => xy(cx + d * Math.cos(a), cy + d * Math.sin(a))
    const rowHeight = Math.min(fs * 1.8, (bottom - top - 10) / wedges.length)
    const size = Math.min(fs, rowHeight * 0.72)
    wedges.forEach((w, i) => {
      const amount = w.value / total,
        end = start + Math.PI * 2 * Math.min(amount, 0.999999)
      const arc = (a, b, d, fwd) =>
        'A' + fmt(d) + ' ' + fmt(d) + ' 0 ' + (amount > 0.5 ? 1 : 0) + ' ' + fwd + ' ' + xyPolar(d, b)
      const d =
        'M' +
        xyPolar(r, start) +
        arc(start, end, r, 1) +
        (inner ? 'L' + xyPolar(inner, end) + arc(end, start, inner, 0) : 'L' + xy(cx, cy)) +
        'Z'
      path(d, bg, wedges.length === 1 ? 0 : 1.8, w.color)
      const angle = (start + end) / 2
      if ((s.values || !legend) && amount > 0.055) {
        const distance = inner ? r * 0.77 : r * 0.67
        label(
          cx + distance * Math.cos(angle),
          cy + distance * Math.sin(angle) + fs * 0.34,
          (amount * 100).toFixed(s.digits ?? 1) + '%',
          fs * 0.98,
          'middle',
          shade(w.color),
          true,
          r * 0.6,
        )
      }
      if (legend) {
        const y = cy + (i - (wedges.length - 1) / 2) * rowHeight
        marker(W - side + 11, y, size * 0.36, 'circle', w.color)
        label(W - side + 25, y + size * 0.34, w.name, size, 'start', ink, false, side - 108)
        label(
          W - 16,
          y + size * 0.34,
          (100 * amount).toFixed(s.digits ?? 1) + '%',
          size,
          'end',
          mute,
          false,
          72,
        )
      }
      start = end
    })
    if (inner) {
      label(cx, cy + fs * 0.15, format(total, s), fs * 1.4, 'middle', ink, true, inner * 1.7)
      label(cx, cy + fs * 1.28, 'Total', fs * 0.93, 'middle', mute, false, inner * 1.7)
    }
  }
  function heatmap(c, g) {
    const { s, W, top, bottom, fs, ink, mute, bg, rect, label } = g
    const { series, categories, rowLabels, domain } = c.plot
    const values = series.flatMap((t) => t.points)
    let min = s.heatMin ?? domain?.[0] ?? Math.min(...values.map((p) => p[2])),
      max = s.heatMax ?? domain?.[1] ?? Math.max(...values.map((p) => p[2]))
    if (
      (!s.heat || s.heat === 'diverge') &&
      s.heatMin == null &&
      s.heatMax == null &&
      !domain &&
      min < 0 &&
      max > 0
    ) {
      max = Math.max(-min, max)
      min = -max
    }
    if (min > max) throw Error('Check the heatmap color limits.')
    const palettes = {
      diverge: ['#255FAD', '#F7F9FC', '#C94650'],
      sequential: ['#EEF7FF', '#7DC6DF', '#183D85'],
      viridis: ['#440154', '#3B518B', '#20908C', '#60C95F', '#FDE725'],
      fire: ['#371349', '#9B2B61', '#EC6337', '#FFDA72'],
      gray: ['#FFFFFF', '#222222'],
      ...(typeof MatrixPlots === 'undefined' ? {} : MatrixPlots.palettes),
    }
    const colors =
      palettes[
        s.heat || (c.plot.continuousGrid ? 'magma' : domain?.[0] === 0 ? 'sequential' : 'diverge')
      ].slice()
    if (s.low) colors[0] = s.low
    if (s.high) colors[colors.length - 1] = s.high
    if (s.middle) colors[Math.floor(colors.length / 2)] = s.middle
    if (s.reverseRamp) colors.reverse()
    const color = (t) => {
      const a = clamp(t, 0, 1) * (colors.length - 1),
        lo = Math.floor(a)
      return mix(colors[lo], colors[lo + 1] || colors[lo], a - lo)
    }
    const titleX = s.x ?? c.plot.x,
      titleY = s.y ?? c.plot.y
    const axisRoom = titleY ? fs * 1.65 : 0
    const left = s.hideY
      ? 12
      : axisRoom + Math.min(W * 0.28, Math.max(...rowLabels.map((t) => estimate(t, fs))) + 24)
    const right = W - (s.colorKey === false ? 16 : 82)
    const cw = (right - left) / categories.length
    const angle =
      s.angle === 'vertical'
        ? -90
        : s.angle === 'diagonal'
          ? -45
          : s.angle === 'flat'
            ? 0
            : Math.max(...categories.map((v) => estimate(v, fs))) > cw - 6
              ? -55
              : 0
    const low =
      bottom -
      (!s.hideX && titleX ? fs * 1.55 : 0) -
      (s.hideX
        ? 0
        : angle
          ? Math.min(100, Math.max(...categories.map((v) => estimate(v, fs))) + 14)
          : fs + 14)
    const ch = (low - top) / rowLabels.length
    const pad = Math.min(
      Math.min(cw, ch) * 0.8,
      s.heatGap ?? (c.plot.continuousGrid ? 0 : Math.min(1.25, Math.min(cw, ch) * 0.04)),
    )
    const every = (requested, extent) => {
      if (requested > 0) return Math.max(1, Math.round(requested))
      const target = c.plot.continuousGrid ? fs * 2.35 : Math.max(11, fs * 0.95)
      const needed = Math.ceil(target / extent)
      return c.plot.continuousGrid
        ? [
            1, 2, 4, 5, 8, 10, 16, 20, 25, 32, 40, 50, 64, 80, 100, 128, 160, 200, 256, 500, 1000, 2000,
          ].find((v) => v >= needed) || 2000
        : Math.max(1, needed)
    }
    const stepX = every(s.heatStepX, cw),
      stepY = every(s.heatStepY, ch)
    const colorValue = (v) => (max === min ? 0.5 : (v - min) / (max - min))
    for (const [x, y, v] of values) {
      const col = color(colorValue(v))
      rect(left + x * cw, top + y * ch, cw - pad, ch - pad, col, 'none', 0, 0, pad === 0)
      if ((s.heatValues || s.values) && cw > 22 && ch >= 10)
        label(
          left + (x + 0.5) * cw,
          top + (y + 0.5) * ch + Math.min(fs, ch * 0.6) * 0.31,
          format(v, s),
          Math.min(fs, ch * 0.6),
          'middle',
          shade(col),
          false,
          cw - 6,
        )
    }
    if (!s.hideX)
      categories.forEach((v, k) => {
        if (k % stepX) return
        label(
          left + (k + 0.5) * cw,
          low + fs + 1,
          v,
          Math.min(fs, Math.max(9, cw * 0.83)),
          angle ? 'end' : 'middle',
          ink,
          false,
          angle ? bottom - low - 5 - (titleX ? fs * 1.55 : 0) : cw - 3,
          angle,
        )
      })
    if (!s.hideY)
      rowLabels.forEach((v, k) => {
        if ((c.plot.continuousGrid ? rowLabels.length - 1 - k : k) % stepY) return
        const size = Math.min(fs, Math.max(9, ch * 0.7))
        label(
          left - 9,
          top + (k + 0.5) * ch + 0.35 * size,
          v,
          size,
          'end',
          ink,
          false,
          left - 14 - axisRoom,
        )
      })
    if (!s.hideX && titleX)
      label((left + right) / 2, bottom - 4, titleX, fs, 'middle', ink, true, right - left)
    if (!s.hideY && titleY) label(fs + 3, (top + low) / 2, titleY, fs, 'middle', ink, true, low - top, -90)
    if (s.colorKey !== false) {
      const y = top + 9,
        h = low - top - 19
      for (let i = 0; i < 128; i++)
        rect(right + 16, y + (i * h) / 128, 12, h / 128 + 0.3, color(1 - i / 127), 'none', 0, 0, true)
      for (const v of [0, 0.5, 1])
        label(
          right + 34,
          y + h * v + fs * 0.3,
          format(max - (max - min) * v, { ...s, digits: s.digits ?? 3 }),
          fs * 0.87,
          'start',
          mute,
          false,
          46,
        )
    }
  }

  function pathLine(points, shape, swapped) {
    const xy = (p) => fmt(p[0]) + ' ' + fmt(p[1])
    let d = 'M' + xy(points[0])
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i]
      if (shape === 'step') d += 'L' + xy(swapped ? [a[0], b[1]] : [b[0], a[1]])
      if (shape === 'smooth') {
        // Keep interpolation inside the two bounding samples.
        const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
        d +=
          'C' +
          xy(swapped ? [a[0], m[1]] : [m[0], a[1]]) +
          ' ' +
          xy(swapped ? [b[0], m[1]] : [m[0], b[1]]) +
          ' ' +
          xy(b)
      } else d += 'L' + xy(b)
    }
    return d
  }
  function legend(c, g, items) {
    const { W, top, bottom, fs, ink, marker, line, label, s } = g
    const placement =
      s.legend === 'auto' || !s.legend
        ? c.plot.legend === false || items.length < 2
          ? 'none'
          : 'bottom'
        : s.legend
    const space = { top, bottom, right: W - 22, draw: () => {} }
    if (placement === 'none' || !items.length) return space
    const sz = fs * 0.91
    const entries = items.filter((m) => m.name)
    if (!entries.length) return space
    const width = Math.min(W * 0.36, Math.max(...entries.map((m) => estimate(m.name, sz))) + 45)
    const right = placement === 'right' || placement === 'inside'
    const slots = right ? 1 : Math.max(1, Math.floor((W - 24) / width))
    const rowCount = Math.ceil(entries.length / slots)
    const columns = Math.ceil(entries.length / rowCount)
    const rowHeight = Math.min(sz * 1.65, ((bottom - top) * (right ? 0.96 : 0.29)) / rowCount)
    const size = Math.min(sz, rowHeight * 0.8)
    if (size < 7.5) throw Error('Use a side legend, fewer series, or turn the legend off.')
    const content = rowHeight * rowCount
    let y0 = bottom - content
    if (placement === 'top') {
      y0 = top
      space.top += content + 8
    }
    if (placement === 'bottom') space.bottom -= content + 8
    if (placement === 'right') {
      space.right -= width
      y0 = (top + bottom - content) / 2
    }
    if (placement === 'inside') y0 = top + 10
    space.draw = () => {
      if (placement === 'inside') g.rect(W - width - 20, y0 - 4, width, content + 8, g.bg)
      entries.forEach((v, i) => {
        const col = i % columns,
          row = Math.floor(i / columns),
          len = Math.min(entries.length - row * columns, columns)
        const x = right
          ? W - width - (placement === 'inside' ? 12 : 0)
          : (W - len * width) / 2 + col * width + 6
        const y = y0 + rowHeight * (row + 0.5)
        if (['line', 'smooth', 'step', 'lineerror', 'linepoints', 'dash', 'band', 'area'].includes(v.shape))
          line(x, y, x + 19, y, v.color, v.weight, v.shape === 'dash' ? 'dash' : v.pattern)
        if (!['line', 'step', 'smooth', 'dash', 'band', 'area'].includes(v.shape))
          marker(
            x + 9,
            y,
            Math.min(5, size * 0.35),
            ['bar', 'stack', 'barerror', 'box', 'hist', 'violin'].includes(v.shape) ? 'square' : v.marker,
            v.color,
            s.hollow,
          )
        label(x + 26, y + size * 0.36, v.name, size, 'start', ink, false, width - 37)
      })
    }
    return space
  }
  // A deterministic packing of symbols in screen space. Only the categorical
  // coordinate moves. Shrink the common radius before allowing collisions.
  function packDots(ys, requested, room, direction = 0, gap = 0.6) {
    const order = ys.map((y, i) => i).sort((a, b) => ys[a] - ys[b] || a - b)
    const minimum = Math.min(0.48, requested)
    let r = Math.max(minimum, Math.min(room * 0.5, requested))
    for (;;) {
      const step = 2 * r + gap
      const count = Math.max(0, Math.min(256, Math.floor((room - r) / step)))
      const lanes = direction
        ? Array.from({ length: count + 1 }, (_, i) => direction * i)
        : [0, ...Array.from({ length: count }, (_, i) => [-1 - i, 1 + i]).flat()]
      const last = lanes.map(() => -Infinity)
      const offsets = ys.map(() => 0)
      let crowded = false
      for (const i of order) {
        const y = ys[i]
        let index = last.findIndex((v) => y - v >= step)
        if (index < 0) {
          if (r > minimum) {
            crowded = true
            break
          }
          index = i % last.length
        }
        last[index] = y
        offsets[i] = lanes[index] * step
      }
      if (!crowded) return { r, offsets }
      r = Math.max(minimum, r * 0.84)
    }
  }
  // Paint calibrated pixels under trace paths. Only generated PNGs can be
  // embedded. No SVG, image bytes, paths or URLs are accepted from the project.
  const scanTiles = new Map()
  function scanTile(field, ramp) {
    const { values, width, height } = field
    const signature = [
      width,
      height,
      ramp.min,
      ramp.max,
      ...Array.from({ length: 16 }, (_, i) => ramp.at(i / 15)),
    ].join(':')
    const cached = scanTiles.get(values)
    if (cached?.signature === signature) return cached.url
    const binary = atob(values)
    const raw = new Uint8Array(binary.length)
    for (let i = 0; i < raw.length; i++) raw[i] = binary.charCodeAt(i)
    const nums = new DataView(raw.buffer)
    const table = new Uint8ClampedArray(256 * 4)
    for (let i = 0; i < 256; i++) {
      const hex = ramp.at(i / 255)
      for (let j = 0; j < 3; j++) table[i * 4 + j] = parseInt(hex.slice(1 + j * 2, 3 + j * 2), 16)
      table[i * 4 + 3] = 255
    }
    const pixels = new Uint8ClampedArray(width * height * 4)
    for (let i = 0; i < width * height; i++) {
      const v = nums.getFloat32(i * 4, true)
      if (!Number.isFinite(v)) continue
      const k = Math.round(ramp.fraction(v) * 255) * 4
      pixels[4 * i] = table[k]
      pixels[4 * i + 1] = table[k + 1]
      pixels[4 * i + 2] = table[k + 2]
      pixels[4 * i + 3] = 255
    }
    const url = FieldPaint.png(pixels, width, height)
    if (scanTiles.size >= 4) scanTiles.delete(scanTiles.keys().next().value)
    scanTiles.set(values, { url, signature })
    return url
  }
  function paintScan(g, p, ramp, point) {
    const [x0, x1, y0, y1] = p.bounds
    const [x, y] = point(x0, y0),
      a = point(x1, y0),
      b = point(x0, y1)
    const matrix = [a[0] - x, a[1] - y, b[0] - x, b[1] - y, x, y]
    if (!matrix.every((v) => Number.isFinite(v) && Math.abs(v) < 1e8))
      throw Error('Use a wider axis range on this intensity map.')
    g.add(
      '<image width="1" height="1" preserveAspectRatio="none" transform="matrix(' +
        matrix.map(fmt).join(' ') +
        ')" href="' +
        scanTile(p.raster, ramp) +
        '"' +
        (g.s.scanPixels ? ' image-rendering="optimizeSpeed"' : '') +
        '/>',
    )
  }
  function cartesian(c, g) {
    const {
      s,
      W,
      H,
      top,
      bottom,
      ink,
      mute,
      bg,
      hair,
      fs,
      pen,
      tone,
      add,
      rect,
      path,
      line,
      label,
      marker,
      xy,
    } = g
    const p = c.plot,
      cats = p.categories || [],
      horizontal = s.horizontal ?? p.horizontal ?? false
    if (
      p.raster &&
      (s.axisBreaks?.length ||
        [s.xScale, s.yScale].some((key) => key && key !== 'linear') ||
        s.secondAxis === 'series')
    )
      throw Error('Use continuous linear axes to align pixels with the trace coordinates.')
    const xTitle = s.x ?? p.x,
      yTitle = s.y ?? p.y
    const groups = p.series
      .map((a, i) => ({
        ...a,
        ...tone(a.paint, a.pointRadius),
        name: tone(a.paint).name || a.name,
        rawIndex: i,
      }))
      .filter((a) => a.shape === 'raster' || !a.hidden)
    if (!groups.length) throw Error('Leave at least one series visible.')
    const legendItems = [],
      seen = new Set()
    const layers = [],
      barSeries = groups.filter((v) => v.shape === 'bar' || (c.composition && v.shape === 'barerror'))
    const paired = groups.some((v) => v.shape === 'link'),
      histogramCount = groups.filter((v) => v.shape === 'hist').length
    const positive = new Map(),
      negative = new Map()
    const base = s.baseline ?? 0
    const dual = GraphAxes.dual(s, p, groups, base)
    const X = [],
      Y = [],
      Y2 = []
    let includeRight = s.rightZero
    let includeY = s.yZero,
      includeX = s.xZero,
      largest = 0
    for (const a of groups) {
      const shape = a.shape
      const secondary = dual.pick(a)
      const extentY = secondary ? Y2 : Y
      const mode = secondary ? s.rightScale : s.yScale
      if (
        !['link', 'censor', 'heatPoints', 'heatBubble', 'raster'].includes(shape) &&
        !a.continueSeries &&
        !seen.has(a.name)
      ) {
        seen.add(a.name)
        legendItems.push(a)
      }
      const data = a.points.map((pt) => {
        const [x, y, l, h] = pt
        X.push(x)
        if (shape === 'segments' || shape === 'vectors') {
          X.push(l)
          extentY.push(h)
        }
        if (shape === 'xyerror' && s.errors !== 'none') {
          if (a.xErrorSide !== 'plus') X.push(l)
          if (a.xErrorSide !== 'minus') X.push(h)
          if (a.errorSide !== 'plus') extentY.push(pt[4])
          if (a.errorSide !== 'minus') extentY.push(pt[5])
        }
        if (shape === 'candle') extentY.push(...pt.slice(2))
        if ((shape === 'fan' || shape === 'band') && a.bandMode !== 'none') {
          if (a.errorSide !== 'plus') extentY.push(l)
          if (a.errorSide !== 'minus') extentY.push(h)
          if (shape === 'fan') {
            if (a.errorSide !== 'plus') extentY.push(pt[4])
            if (a.errorSide !== 'minus') extentY.push(pt[5])
          }
        }
        if (shape === 'floating' || shape === 'stackArea') extentY.push(l)
        if (shape === 'hist') X.push(l, h)
        if (shape === 'box') extentY.push(...pt.slice(2))
        if (['error', 'barerror', 'cap', 'lineerror'].includes(shape) && s.errors !== 'none') {
          if (a.errorSide !== 'plus') extentY.push(l)
          if (a.errorSide !== 'minus') extentY.push(h)
        }
        if (['bar', 'barerror', 'hist', 'stem', 'area', 'stack'].includes(shape)) {
          if (!['log', 'log2', 'logit'].includes(mode) || (base > 0 && (mode !== 'logit' || base < 1))) {
            extentY.push(base)
            if (secondary) includeRight = base === 0
            else includeY = base === 0
          }
        }
        if (shape === 'stack') {
          const stack = y >= 0 ? positive : negative
          const lo = stack.get(x) ?? base,
            hi = lo + y
          stack.set(x, hi)
          extentY.push(lo, hi)
          return [x, hi, lo, y]
        }
        if (shape === 'bubble' || shape === 'heatBubble') largest = Math.max(largest, l)
        extentY.push(y)
        return pt
      })
      if (shape !== 'raster') layers.push({ ...a, points: data })
    }
    const minMax = (v) =>
      v.reduce(([lo, hi], x) => [Math.min(lo, x), Math.max(hi, x)], [Infinity, -Infinity])
    if (s.xZero) X.push(0)
    if (s.yZero) Y.push(0)
    let [xmin, xmax] = minMax(X),
      [ymin, ymax] = minMax(Y)
    if ((s.equal ?? p.equal) && !cats.length && !p.bounds) {
      // A nearly collinear cloud should still get a readable, isotropic frame.
      const dx = xmax - xmin,
        dy = ymax - ymin
      if (dx > dy * 2.35 && s.yMin == null && s.yMax == null) {
        const center = (ymin + ymax) * 0.5
        ymin = center - dx / 4.7
        ymax = center + dx / 4.7
      }
      if (dy > dx * 2.35 && s.xMin == null && s.xMax == null) {
        const center = (xmin + xmax) * 0.5
        xmin = center - dy / 4.7
        xmax = center + dy / 4.7
      }
    }
    if (s.riskSchedule === 'readings' && s.riskMode !== 'none' && p.riskTimes?.length)
      xmax = Math.max(xmax, p.riskTimes.at(-1))
    if (g.measure)
      return g.measure({
        x: [xmin, xmax],
        y: [ymin, ymax],
        right: minMax(Y2),
        legend: legendItems,
        largest,
      })
    if (g.shared?.x) [xmin, xmax] = g.shared.x
    if (g.shared?.y) [ymin, ymax] = g.shared.y
    if (g.shared?.right) Y2.push(...g.shared.right)
    if (g.maxSymbol) largest = g.maxSymbol
    const stackLog = (s.yScale === 'log' || s.yScale === 'log2') && positive.size + negative.size
    if (stackLog) throw Error('Stacked bars use a linear value scale.')
    if (cats.length && s.xScale && s.xScale !== 'linear') throw Error('Category axes use equal spacing.')
    const xa = cats.length
      ? {
          ticks: cats.map((_, j) => j),
          minor: [],
          min: -0.5,
          max: cats.length - 0.5,
          map: (x) => (x + 0.5) / cats.length,
        }
      : axis(
          xmin,
          xmax,
          s.xScale,
          {
            min: s.xMin ?? p.bounds?.[0],
            max: s.xMax ?? p.bounds?.[1],
            step: s.xStep,
            padding: largest ? 0.09 : 0.048,
            zero: includeX,
          },
          s.xTicks || 6,
        )
    const ya = axis(
      ymin,
      ymax,
      s.yScale,
      {
        min: s.yMin ?? p.bounds?.[2],
        max: s.yMax ?? p.bounds?.[3],
        step: s.yStep,
        padding: largest ? 0.105 : 0.055,
        zero: includeY,
        nice: true,
      },
      s.yTicks || 5,
    )
    if (s.axisBreaks?.length) {
      if ((s.equal ?? p.equal) && !cats.length)
        throw Error('Turn off equal axis units before hiding a range.')
      if (dual.split && s.axisBreaks.some((q) => q.axis === 'y'))
        throw Error(
          'Use a shared Y scale or unit conversion to hide a Y range. Independent Y scales can share X breaks.',
        )
      if (s.frame === 'origin' && s.axisBreaks.some((q) => q.axis === 'y' && q.from < 0 && q.to > 0))
        throw Error('Move the axes away from the hidden origin.')
      GraphAxes.split(xa, 'x', s, axis, cats.length > 0)
      GraphAxes.split(ya, 'y', s, axis)
    }
    const xtick = GraphAxes.labels(xa, 'x', s, format, (t) => (cats.length ? cats[t] : null))
    const ytick = GraphAxes.labels(ya, 'y', s, format)
    const right = GraphAxes.other(
      g,
      s,
      ya,
      Y2,
      dual,
      includeRight,
      { axis, format, estimate, yFlip: p.invertY },
      horizontal,
    )
    const chartLeg = legend(c, g, legendItems)
    const mapped = groups.filter((v) => ['heatPoints', 'heatBubble'].includes(v.shape))
    const colorValues = mapped.flatMap((group) => group.points.map((p) => p.at(-1)))
    const ramp = p.raster ? MatrixPlots.scale(g, { clamp, mix, format }, p.domain, p.raster.ramp) : mapped.length
      ? MatrixPlots.scale(
          g,
          { clamp, mix, format },
          p.domain || [Math.min(...colorValues), Math.max(...colorValues)],
          'viridis',
        )
      : null
    const bubbles = groups.find((a) => a.shape === 'bubble' || a.shape === 'heatBubble')
    const areaKey = bubbles && s.areaKey !== false && largest > 0
    const colorKey = ramp && s.colorKey !== false
    if (colorKey || areaKey) {
      const keyWidth = Math.max(areaKey ? 108 : 87, fs * 6.4)
      chartLeg.right -= keyWidth
      const x = chartLeg.right + 10
      const available = chartLeg.bottom - chartLeg.top - 2 * fs
      const topY = chartLeg.top + fs
      const barHeight = colorKey ? Math.min(205, available * (areaKey ? 0.51 : 1)) : 0
      if (colorKey) ramp.legend(x, topY, barHeight, keyWidth, s.rampTitle ?? (p.raster ? p.series[0].name : mapped[0].name))
      if (areaKey) {
        const name =
          s.areaTitle ?? (p.rowLabels?.[0] || (bubbles.shape === 'heatBubble' ? 'Area' : bubbles.name))
        let y = topY + barHeight + (colorKey ? fs * 1.35 : 0)
        if (name) {
          label(x, y + fs * 0.8, name, fs * 0.84, 'start', ink, true, keyWidth)
          y += fs * 1.5
        }
        const space = chartLeg.bottom - y
        const count = space < fs * 5.2 ? 2 : 3
        const unit = space / count
        if (unit < fs) throw Error('Increase graph height or hide one of the keys.')
        const maxRadius = bubbles.dot * 4.4
        const base = Math.min(maxRadius, unit * 0.4, keyWidth * 0.18)
        const sizes = count === 3 ? [0.25, 0.5, 1] : [0.25, 1]
        const tint = bubbles.shape === 'heatBubble' ? mute : bubbles.color
        sizes.forEach((v, i) => {
          const at = y + unit * (i + 0.5)
          const area = v * largest * (base / maxRadius) ** 2
          marker(x + base, at, base * Math.sqrt(v), bubbles.marker, tint, s.hollow)
          label(
            x + base * 2 + 8,
            at + fs * 0.29,
            format(area, { ...s, digits: s.digits ?? 3 }),
            fs * 0.84,
            'start',
            mute,
            false,
            keyWidth - base * 2 - 9,
          )
        })
      }
    }
    if (right) {
      if (horizontal) chartLeg.top += right.space
      else chartLeg.right -= right.space
    }
    const labelColorY = dual.left || mute,
      titleColorY = dual.left || ink
    const hAxis = horizontal ? ya : xa,
      vAxis = horizontal ? xa : ya
    const hTitle = horizontal ? yTitle : xTitle,
      vTitle = horizontal ? xTitle : yTitle
    const tickH = horizontal ? ytick : xtick,
      tickV = horizontal ? xtick : ytick
    const offH = horizontal ? s.hideY : s.hideX,
      offV = horizontal ? s.hideX : s.hideY
    const maxW = Math.max(...vAxis.ticks.map((t) => estimate(tickV(t), fs)))
    const lengthH = Math.max(...hAxis.ticks.map((t) => estimate(tickH(t), fs)))
    const risk = ScienceData.riskPanel(c)
    const riskDigits = risk.height
      ? Math.max(...risk.rows.map((row) => String(row.points[0][1]).length), 1)
      : 1
    const sampleCount = '8'.repeat(riskDigits)
    const riskCell =
      risk.mode === 'full'
        ? [sampleCount, sampleCount, sampleCount].join(' / ')
        : risk.mode === 'probability'
          ? '100.0%'
          : risk.mode === 'riskPercent'
            ? sampleCount + ' / 100.0%'
            : sampleCount
    const riskEdge = risk.height
      ? Math.ceil(
          Math.max(
            estimate(riskCell, risk.size),
            ...(risk.times || [])
              .filter((v) => v >= xa.min && v <= xa.max)
              .map((t) => estimate(xtick(t), risk.size)),
          ) * 0.55,
        ) + 6
      : 0
    const riskWidth = risk.height
      ? Math.min(
          W * 0.29 + riskEdge * 0.5,
          Math.max(65, ...risk.rows.map((row) => estimate(tone(row.i).name || row.name, risk.size) + 22)) +
            riskEdge,
        )
      : 0
    const padL = Math.max(
      riskWidth,
      offV ? 12 : (vTitle ? fs * 1.6 : 0) + Math.min(maxW, W * (horizontal ? 0.32 : 0.22)) + 23,
    )
    const padR = Math.min(
      W - 16,
      chartLeg.right -
        Math.max(riskEdge, offH || (cats.length && !horizontal) ? 0 : Math.min(lengthH * 0.48, 44)),
    )
    const angle =
      s.angle === 'vertical'
        ? -90
        : s.angle === 'diagonal'
          ? -45
          : s.angle === 'flat' || offH
            ? 0
            : lengthH > (padR - padL) / hAxis.ticks.length - 5
              ? -45
              : 0
    const rotH = angle === -90 ? 1 : 0.7071
    const tickSpace = offH ? 0 : angle ? Math.min(H * 0.25, rotH * lengthH) + fs + 8 : fs + 13
    const brackets = ScienceData.testsFor(p, s).brackets
    const cld = s.testMode === 'letters' ? ScienceData.lettersFor(p, s) : null
    if (cld?.message) throw Error(cld.message)
    const letterSize = s.testSize || fs
    const widest = cld ? Math.max(...cld.letters.map((v) => estimate(v.label, letterSize))) * 1.12 : 0
    const rotateLetters = !horizontal && widest + 5 > (padR - padL) / Math.max(1, cats.length)
    const letterSpace = cld
      ? (horizontal || rotateLetters ? Math.max(letterSize, widest) : letterSize) + 12
      : 0
    const topSpace = (brackets.length ? brackets.length * (fs + 10) + 7 : 0) + letterSpace
    let L = padL,
      R = padR - (horizontal ? topSpace : 0),
      T = chartLeg.top + 8 + (horizontal ? 0 : topSpace),
      B = chartLeg.bottom - risk.height - tickSpace - (!offH && hTitle ? fs * 1.65 : 0)
    if (g.measureFrame) {
      const signature = (axis, tick, title) =>
        JSON.stringify([axis.min, axis.max, title, axis.ticks.map((t) => [t, tick(t)])])
      return g.measureFrame(L, T, R, B, signature(hAxis, tickH, hTitle), signature(vAxis, tickV, vTitle),
        { x: [xa.min, xa.max], y: [ya.min, ya.max], horizontal, equal: !!(s.equal ?? p.equal) && !cats.length })
    }
    if (g.commonFrame) {
      ;[L, T, R, B] = g.commonFrame
      if (c.groupView?.frame)
        chartLeg.bottom = B + risk.height + tickSpace + (!offH && hTitle ? fs * 1.65 : 0)
    }
    if ((s.equal ?? p.equal) && !cats.length) {
      if ((s.xScale || 'linear') !== 'linear' || (s.yScale || 'linear') !== 'linear')
        throw Error('Use two linear axes for equal distances.')
      const ratio = (hAxis.max - hAxis.min) / (vAxis.max - vAxis.min)
      const dx = Math.max(0, (R - L - (B - T) * ratio) / 2),
        dy = Math.max(0, (B - T - (R - L) / ratio) / 2)
      L += dx
      R -= dx
      T += dy
      B -= dy
      chartLeg.bottom -= dy
    }
    const w = R - L,
      h = B - T
    if (w < 90 || h < 65) throw Error('Give the graph more room. Reduce the type size, brackets or legend.')
    const xFlip = !!s.invertX,
      yFlip = s.invertY ?? p.invertY ?? false
    let region = null
    xa.layout?.(horizontal ? h : w)
    ya.layout?.(horizontal ? w : h)
    function Xpos(x) {
      const f = xa.map(x, region?.x),
        r = xFlip ? 1 - f : f
      return horizontal ? T + h * r : L + w * r
    }
    let activeAxis = ya
    function Ypos(y) {
      if (activeAxis !== ya) return right.place(y, L, R, T, B)
      const f = ya.map(y, region?.y),
        r = yFlip ? 1 - f : f
      return horizontal ? L + w * r : B - h * r
    }
    const Hpos = horizontal ? Ypos : Xpos,
      Vpos = horizontal ? Xpos : Ypos
    const coord = (x, y) => (horizontal ? [Ypos(y), Xpos(x)] : [Xpos(x), Ypos(y)])
    const swap = (a, b) => (horizontal ? [b, a] : [a, b])
    const xLength = horizontal ? h : w
    const groupWidth = xLength / Math.max(1, cats.length) * (p.slotWidth || 1)
    const barWidth = groupWidth * (s.barWidth ?? 0.66)
    const along = (x, y, x2, y2, stroke, sw, pattern) =>
      line(...swap(x, y), ...swap(x2, y2), stroke, sw, pattern)
    const slab = (x, y, b, d, fill, edge, sw) => rect(...swap(x, y), ...swap(b, d), fill, edge, sw)
    let atBase = Ypos(clamp(base, ya.min, ya.max))
    function selectSeries(a) {
      activeAxis = dual.pick(a) ? right.axis : ya
      atBase = Ypos(clamp(base, activeAxis.min, activeAxis.max))
    }
    const locations = GraphLabels.begin(g, p, dual, format)
    const { panes, horiz, vert } = GraphAxes.windows(xa, ya, Xpos, Ypos, horizontal)
    if (g.audit && typeof g.audit === 'object') {
      const detail = (a, scale, lab, title, flip) => ({
        title,
        scale,
        limits: [a.min, a.max],
        reversed: !!flip,
        ticks: a.ticks.length,
        tickLabels: a.ticks.slice(0, 100).map((position) => ({ position, label: lab(position) })),
        sections: a.parts?.map((part) => [part.min, part.max]) || [[a.min, a.max]],
      })
      const hidden = (x, y) => (xa.contains && !xa.contains(x)) || (ya.contains && !ya.contains(y))
      if (cld) g.audit.compactLetters = cld
      g.audit.axes = {
        horizontal,
        secondAxis: dual.mode,
        x: detail(xa, cats.length ? 'category' : s.xScale || 'linear', xtick, xTitle, xFlip),
        y: detail(ya, s.yScale || 'linear', ytick, yTitle, yFlip),
        ...(right
          ? {
              right: detail(
                right.axis,
                dual.split ? s.rightScale || 'linear' : 'converted',
                right.tick,
                s.rightTitle ?? dual.secondary[0]?.name ?? '',
                right.flip,
              ),
            }
          : {}),
        rightSeries: Array.from(new Set(dual.secondary.map((v) => v.paint))),
        inBreaks: groups.reduce((n, a) => n + a.points.filter(([x, y]) => hidden(x, y)).length, 0),
        frame: [L, T, R, B],
        panels: panes.map((v) => [v.left, v.top, v.right, v.bottom]),
      }
    }
    // Clip only data marks. Keep the final scales, grid, ticks and labels,
    // including layouts with axis breaks or a reversed or vertical X axis.
    // A movie marker uses the same numerical transform as a plotted point.
    // Hide it outside the visible range or inside a gap in the scale.
    const cursor = g.frameCursor
    let playhead
    if (cursor && !cats.length) {
      const byValue = Number.isFinite(cursor.x)
      const x = byValue ? clamp(cursor.x, xa.min, xa.max) : null
      const inRange = !byValue || (x === cursor.x && (!xa.contains || xa.contains(x)))
      const boundary = inRange || x !== cursor.x ? x : xa.parts?.find(part => part.min > x)?.min ?? x
      const position = byValue ? xa.map(boundary) : cursor.fraction
      if (Number.isFinite(position)) {
        const f = clamp(position, 0, 1)
        if (cursor.mode !== 'line') g.drawProgress = Math.min(f, g.drawProgress ?? 1)
        if (inRange && cursor.mode !== 'reveal' && /^#[a-fA-F0-9]{6}$/.test(cursor.color)) {
          playhead = (horizontal ? T : L) + xLength * (xFlip ? 1 - f : f)
        }
        if (g.audit) g.audit.cursor = { position: f, visible: playhead != null }
      }
    }
    let reveal = ''
    if (g.drawProgress != null && g.drawProgress < 1) {
      const along = xLength * g.drawProgress
      const start = (horizontal ? T : L) + (xFlip ? xLength - along : 0)
      const id = 'cftrace' + ++serial
      const clip = horizontal ? [-8000, start, 16000, along] : [start, -8000, along, 16000]
      const [x, y, width, height] = clip.map(fmt)
      add(
        '<defs><clipPath id="' +
          id +
          '"><rect x="' +
          x +
          '" y="' +
          y +
          '" width="' +
          width +
          '" height="' +
          height +
          '"/></clipPath></defs>',
      )
      reveal = '<g clip-path="url(#' + id + ')">'
    }
    if (p.raster) {
      if (reveal) add(reveal)
      const clip = 'cfmap' + ++serial
      add(
        '<defs><clipPath id="' +
          clip +
          '"><rect x="' +
          fmt(L) +
          '" y="' +
          fmt(T) +
          '" width="' +
          fmt(R - L) +
          '" height="' +
          fmt(B - T) +
          '"/></clipPath></defs><g clip-path="url(#' +
          clip +
          ')">',
      )
      paintScan(g, p, ramp, coord)
      add('</g>')
      if (reveal) add('</g>')
    }
    const grid = s.grid ?? (g.classic || s.theme === 'clean' ? 'none' : 'major')
    const gridDash = grid === 'dotted' ? 'dot' : 'solid'
    const axisStart =
      s.frame === 'origin'
        ? clamp(Ypos(clamp(0, ya.min, ya.max)), horizontal ? L : T, horizontal ? R : B)
        : horizontal
          ? L
          : B
    if (
      ['both', 'vertical'].includes(grid) ||
      (grid === 'major' && horizontal) ||
      (grid === 'dotted' && horizontal)
    ) {
      for (const tick of hAxis.ticks) GraphAxes.spine(g, vert, Hpos(tick), false, hair, 1, false, gridDash)
    }
    if (['both'].includes(grid) || ((grid === 'major' || grid === 'dotted') && !horizontal)) {
      for (const tick of vAxis.ticks) GraphAxes.spine(g, horiz, Vpos(tick), true, hair, 1, false, gridDash)
    }
    if (reveal) add(reveal)
    for (const pane of panes) {
      region = pane
      const { left: xl, right: xr, top: yt, bottom: yb } = pane
      const width = xr - xl,
        height = yb - yt
      const clipped = (x, y) => x < xl - 0.05 || x > xr + 0.05 || y < yt - 0.05 || y > yb + 0.05
      g.clipTrace([xl - 0.25, yt - 0.25, width + 0.5, height + 0.5])
      const clip = 'cfplot' + ++serial
      add(
        '<defs><clipPath id="' +
          clip +
          '"><rect x="' +
          fmt(xl - 0.25) +
          '" y="' +
          fmt(yt - 0.25) +
          '" width="' +
          fmt(width + 0.5) +
          '" height="' +
          fmt(height + 0.5) +
          '"/></clipPath></defs><g clip-path="url(#' +
          clip +
          ')">',
      )
      const dodge = GraphAxes.occupancy(
        g,
        layers,
        (a, [x, y]) => swap(Xpos(x), dual.pick(a) ? right.place(y, L, R, T, B) : Ypos(y)),
        estimate,
      )
      const refs = (front) =>
        GraphAxes.references(
          g,
          {
            x: { axis: pane.x || xa, pos: Xpos, horizontal: !horizontal },
            y: { axis: pane.y || ya, pos: Ypos, horizontal },
            right: right ? { axis: right.axis, pos: (t) => right.place(t, L, R, T, B), horizontal } : null,
          },
          [xl, yt, xr, yb],
          mix,
          front,
          dodge,
          [L, T, R, B],
        )
      refs(false)
      if (s.zeroLine && ya.min < 0 && ya.max > 0)
        along(Xpos(xa.min), Ypos(0), Xpos(xa.max), Ypos(0), mute, 1.3)
      for (const [a, n] of p.rules || []) {
        if (a === 'x' && xa.min <= n && xa.max >= n)
          along(Xpos(n), Ypos(ya.min), Xpos(n), Ypos(ya.max), mute, 1.25, 'dash')
        if (a === 'y' && ya.min <= n && ya.max >= n)
          along(Xpos(xa.min), Ypos(n), Xpos(xa.max), Ypos(n), mute, 1.25, 'dash')
      }
      if (
        p.medians &&
        ['horizontal', 'both'].includes(s.medianGuides) &&
        ya.min <= 0.5 &&
        ya.max >= 0.5 &&
        (!ya.contains || ya.contains(0.5))
      ) {
        along(Xpos(xa.min), Ypos(0.5), Xpos(xa.max), Ypos(0.5), mute, 1.2, 'dash')
        if (s.medianGuides === 'both') {
          p.medians.forEach((v, i) => {
            if (v == null || v < xa.min || v > xa.max || (xa.contains && !xa.contains(v)) || tone(i).hidden)
              return
            along(Xpos(v), Ypos(ya.min), Xpos(v), Ypos(0.5), tone(i).color, 1.35, 'dash')
          })
        }
      }
      const later = [],
        above = [],
        vectorRects = []
      const fillFor = (col, amount = 0.27) =>
        s.fill === 'outline' ? 'none' : s.fill === 'solid' ? col : mix(bg, col, amount)
      const densityWidth = groupWidth * (s.densityWidth ?? 0.76) * 0.5
      const dist = (x, y, amount) => swap(Xpos(x) + amount, Ypos(y))
      const jitter = (k, i) => {
        const r = Math.sin((i + 1) * 137.93 + k * 74.091) * 12345.6789
        return r - Math.floor(r) - 0.5
      }
      const caps = s.caps ?? (p.slotWidth ? Math.min(6, groupWidth * 0.26) : 6)
      function whisker(a, x, lo, hi, color, thick, side = 'both', width = caps, across = false) {
        if ((s.errors === 'none' && !['band','fan'].includes(a.shape)) || lo === hi) return
        const stroke = a.errorColor || color
        const pen = a.errorWeight ?? thick
        if (across) along(lo, x, hi, x, stroke, pen, a.errorPattern)
        else along(x, lo, x, hi, stroke, pen, a.errorPattern)
        if (s.errors === 'lines' || !width) return
        const cap = (v) => across
          ? along(v, x - width, v, x + width, stroke, pen)
          : along(x - width, v, x + width, v, stroke, pen)
        if (side !== 'plus') cap(lo)
        if (side !== 'minus') cap(hi)
      }
      const areaFirst = (v) =>
        [
          'band',
          'area',
          'violin',
          'barerror',
          'stackArea',
          'fan',
          'cloudLeft',
          'cloudRight',
          'ridge',
          'segments',
          'bridges',
          'nested',
        ].includes(v.shape)
          ? -1
          : [
                'strip',
                'points',
                'censor',
                'error',
                'rainLeft',
                'rainRight',
                'swarm',
                'groupMean',
                'xyerror',
                'rug',
                'rugBottom',
              ].includes(v.shape)
            ? 1
            : 0
      // Draw all interval fills below the bounds, estimates and marks.
      // A repeated X indicates a vertical step. Bars use its last value.
      const bounds = []
      for (const a of layers) {
        const fan = a.shape === 'fan'
        if ((!fan && a.shape !== 'band') || a.bandMode === 'none') continue
        selectSeries(a)
        const mode = a.bandMode
        const hasLow = a.errorSide !== 'plus',
          hasHigh = a.errorSide !== 'minus'
        const dot = a.errorColor || a.color
        const strength = a.band ?? (fan ? 0.17 : 0.18)
        for (let j = 0; j < (fan ? 2 : 1); j++) {
          const low = hasLow ? 2 + j * 2 : 1
          const high = hasHigh ? 3 + j * 2 : 1
          const weight = a.errorWeight ?? (j ? 0.85 : fan ? 0.65 : mode === 'lines' ? 1.15 : 0.7)
          const stroke = a.errorColor || mix(bg, dot, j ? 0.77 : fan ? 0.57 : mode === 'lines' ? 0.9 : 0.72)
          if (mode === 'bars') {
            let at = 0
            bounds.push(() => {
              selectSeries(a)
              for (let k = 0; k < a.points.length; k++) {
                const pt = a.points[k]
                if (pt[0] === a.points[k + 1]?.[0] || at++ % a.bandEvery) continue
                whisker(
                  a,
                  Xpos(pt[0]),
                  Ypos(pt[low]),
                  Ypos(pt[high]),
                  stroke,
                  weight,
                  a.errorSide,
                  j ? caps * 0.68 : caps,
                )
              }
            })
            continue
          }
          const lower = a.points.map((pt) => coord(pt[0], pt[low]))
          const upper = a.points.map((pt) => coord(pt[0], pt[high]))
          if (mode !== 'lines') {
            const amount = j ? Math.min(1, strength * 2.12) : strength
            const d = pathLine(lower.concat(upper.slice().reverse()), 'line', horizontal) + 'Z'
            if (amount > 0) path(d, 'none', 0, mix(bg, dot, amount))
          }
          if (mode !== 'fill')
            for (const curve of [hasLow && lower, hasHigh && upper])
              if (curve)
                bounds.push(() =>
                  path(pathLine(curve, 'line', horizontal), stroke, weight, 'none', a.errorPattern),
                )
        }
      }
      for (const draw of bounds) draw()
      for (const a of layers.sort((u, v) => areaFirst(u) - areaFirst(v))) {
        selectSeries(a)
        const { shape, points, color: col, dot, weight } = a
        const thickness = Math.min(weight, 2.1)
        const drawDot = (point, radius, tint) => {
          if (p.slotWidth && s.fill === 'solid' && !s.hollow)
            marker(...point, radius + 0.9, a.marker, bg)
          marker(...point, radius, a.marker, tint, s.hollow)
        }
        const pattern = shape === 'dash' ? 'dash' : a.pattern
        const fill = fillFor(col, shape === 'violin' ? 0.34 : 0.24)
        const px = points.map(([x, y]) => coord(x, y))
        if (['cloudLeft', 'cloudRight', 'ridge'].includes(shape)) {
          const sign = shape === 'cloudRight' ? 1 : -1
          const base = shape === 'ridge' ? groupWidth * 0.35 : sign * barWidth * 0.15
          const amp = shape === 'ridge' ? densityWidth * 1.95 : densityWidth * 0.92
          const hull = points.map(([x, y, d]) => dist(x, y, base + sign * amp * d))
          const foot = points
            .slice()
            .reverse()
            .map(([x, y]) => dist(x, y, base))
          path(
            pathLine(hull.concat(foot), 'line', horizontal) + 'Z',
            col,
            Math.min(1.7, weight),
            fillFor(col, 0.45),
          )
          continue
        }
        if (shape === 'stackArea') {
          const polygon = px.concat(
            points
              .slice()
              .reverse()
              .map((pt) => coord(pt[0], pt[2])),
          )
          path(
            pathLine(polygon, 'line', horizontal) + 'Z',
            s.fill === 'outline' ? col : bg,
            1,
            s.fill === 'outline' ? 'none' : s.fill === 'tint' ? mix(bg, col, 0.42) : col,
          )
          continue
        }
        if (shape === 'fan') {
          path(pathLine(px, 'line', horizontal), col, weight, 'none', a.pattern)
          continue
        }
        if (shape === 'link') {
          const seriesColor = s.pairPaint ? s.pairPaint === 'series' : !!p.slotWidth
          const ink = mix(seriesColor ? col : mute, bg, 1 - (s.pairStrength ?? (seriesColor ? 0.32 : 0.49)))
          path(pathLine(px, 'line', horizontal), ink, s.pairWeight ?? Math.max(0.7, weight * 0.58), 'none', s.pairPattern)
          continue
        }
        const isLine = [
          'line',
          'linepoints',
          'lineerror',
          'smooth',
          'dash',
          'step',
          'band',
          'area',
        ].includes(shape)
        if (shape === 'area') {
          path(
            pathLine(px, 'line', horizontal) +
              'L' +
              xy(...swap(Xpos(points.at(-1)[0]), atBase)) +
              'L' +
              xy(...swap(Xpos(points[0][0]), atBase)) +
              'Z',
            'none',
            0,
            fill,
          )
        }
        if (shape === 'area')
          later.push(() => path(pathLine(px, shape, horizontal), col, weight, 'none', pattern))
        else if (isLine) {
          const curve = pathLine(px, shape, horizontal)
          if (p.raster && s.scanOutline !== false) path(curve, shade(col), weight + 2, 'none', pattern)
          path(curve, col, weight, 'none', pattern)
        }
        if (shape === 'hist' && histogramCount > 1) {
          const stairs = points.flatMap(([x, y, a, b]) => [coord(a, y), coord(b, y)])
          stairs.unshift(swap(Xpos(points[0][2]), atBase))
          stairs.push(swap(Xpos(points.at(-1)[3]), atBase))
          path(pathLine(stairs, 'line', horizontal), col, weight, 'none', pattern)
          continue
        }
        if (shape === 'violin') {
          const side = (sign) => points.map(([x, y, v]) => dist(x, y, v * sign * densityWidth))
          path(
            pathLine(side(1).concat(side(-1).reverse()), 'line', horizontal) + 'Z',
            col,
            Math.min(1.7, weight),
            fill,
          )
          continue
        }
        const swarm = shape === 'swarm',
          rain = shape === 'rainLeft' || shape === 'rainRight',
          side = shape === 'rainLeft' ? -1 : 1
        const packed =
          swarm || rain
            ? packDots(
                points.map((p) => Ypos(p[1])),
                dot,
                groupWidth * (s.swarmWidth ?? 0.88) * (rain ? 0.365 : 0.5),
                swarm ? 0 : side,
                s.swarmGap ?? 0.6,
              )
            : null
        for (let j = 0; j < points.length; j++) {
          const [x, y, l, m, low, high] = points[j],
            u = Xpos(x),
            v = Ypos(y)
          const tint =
            shape === 'heatPoints'
              ? ramp.color(l)
              : shape === 'heatBubble'
                ? ramp.color(m)
                : s.colorByPoint
                  ? tone(cats.length ? Math.round(x) : j).color
                  : col
          const edge = mix(tint, ink, 0.28)
          let at = u
          const groupedBar = shape === 'bar' || (c.composition && shape === 'barerror')
          const extent = groupedBar ? barWidth / barSeries.length : barWidth
          const bb = groupedBar ? barSeries.findIndex((d) => d.rawIndex === a.rawIndex) : 0
          if (groupedBar) at += -barWidth / 2 + extent * (bb + 0.5)
          if ((shape === 'strip' || (p.jitterColor && shape === 'heatPoints')) && !paired) {
            const shift = jitter(a.paint, j)
            const right = p.jitterColor && layers.some((q) => q.shape === 'cloudLeft')
            at += right
              ? groupWidth * 0.15 + (shift + 0.5) * Math.min(60, groupWidth * Math.min(0.31, s.jitter ?? 0.31))
              : shift * Math.min(60, groupWidth * (s.jitter ?? 0.42))
          }
          if (packed) at += packed.offsets[j] + (rain ? side * (barWidth * 0.15 + packed.r + 1) : 0)
          const point = swap(at, v)
          if (!clipped(...point) && !['band', 'link', 'rug', 'rugBottom', 'bridges'].includes(shape))
            locations.sample(a, j, point, x, shape === 'stack' ? m : y, tint)
          if (packed) drawDot(point, packed.r, tint)
          if (shape === 'nested')
            marker(...point, dot * (s.groupPoint ?? 0.6), a.marker, mix(tint, bg, 0.41), s.hollow)
          if (shape === 'groupMean') {
            marker(...point, dot * 1.65, a.marker, ink)
            marker(...point, dot * 1.33, a.marker, tint, s.hollow)
          }
          if (shape === 'rug')
            along(u + groupWidth * 0.35, v, u + groupWidth * 0.435, v, tint, Math.min(1.45, weight))
          if (shape === 'rugBottom') along(u, v, u, v + (horizontal ? 8 : -8), tint, Math.min(1.4, weight))
          if (shape === 'xyerror') {
            if (s.errors !== 'none') {
              const ex1 = a.xErrorSide === 'plus' ? at : Xpos(l)
              const ex2 = a.xErrorSide === 'minus' ? at : Xpos(m)
              whisker(a, v, ex1, ex2, tint, thickness, a.xErrorSide, caps, true)
              const lo = a.errorSide === 'plus' ? v : Ypos(low)
              const hi = a.errorSide === 'minus' ? v : Ypos(high)
              whisker(a, at, lo, hi, tint, thickness, a.errorSide)
            }
            marker(...point, dot, a.marker, tint, s.hollow)
          }
          if (shape === 'bridges') {
            const u2 = Xpos(x + 1),
              direction = Math.sign(u2 - u)
            along(u + (direction * barWidth) / 2, v, u2 - (direction * barWidth) / 2, v, mute, 1, 'dash')
          }
          if (shape === 'floating' || shape === 'candle') {
            const v2 = Ypos(l)
            if (shape === 'candle') along(at, Ypos(m), at, Ypos(low), edge, thickness)
            const block = s.fill === 'outline' ? bg : s.fill === 'tint' ? mix(bg, tint, 0.35) : tint
            if (Math.abs(v - v2) < 0.01) along(at - extent / 2, v, at + extent / 2, v, tint, weight)
            else
              slab(
                at - extent / 2,
                v,
                extent,
                v2 - v,
                block,
                s.fill === 'outline' || shape === 'candle' ? edge : bg,
                shape === 'candle' ? 1.1 : 0.7,
              )
          }
          if (shape === 'segments' || shape === 'vectors') {
            const [x1, y1] = point,
              [x2, y2] = coord(l, m)
            const len = Math.hypot(x2 - x1, y2 - y1)
            if (len < 0.1) marker(x1, y1, Math.min(2, dot), a.marker, tint)
            else if (shape === 'segments') line(x1, y1, x2, y2, mix(tint, bg, 0.53), weight, pattern)
            else {
              const r = Math.min(len * 0.53, Math.max(dot * 2, weight * 3.4)),
                dx = (x2 - x1) / len,
                dy = (y2 - y1) / len
              line(x1, y1, x2 - dx * r * 0.65, y2 - dy * r * 0.65, tint, weight, pattern)
              path(
                'M' +
                  xy(x2, y2) +
                  'L' +
                  xy(x2 - dx * r + dy * r * 0.42, y2 - dy * r - dx * r * 0.42) +
                  'L' +
                  xy(x2 - dx * r - dy * r * 0.42, y2 - dy * r + dx * r * 0.42) +
                  'Z',
                'none',
                0,
                tint,
              )
            }
          }
          if (['bar', 'barerror', 'stack', 'hist'].includes(shape)) {
            const from = shape === 'stack' ? Ypos(l) : atBase
            const width =
              shape === 'hist'
                ? Math.abs(Xpos(m) - Xpos(l)) * (1 - (s.gap ?? 0.03))
                : extent * (groupedBar ? 1 - (s.gap ?? 0.06) : 1)
            const drawFill =
              s.fill === 'outline'
                ? 'none'
                : s.fill === 'tint' || (shape === 'barerror' && s.fill !== 'solid')
                  ? mix(bg, tint, 0.32)
                  : tint
            slab(
              at - width / 2,
              from,
              width,
              v - from,
              drawFill,
              s.fill === 'outline' || shape === 'barerror' ? tint : bg,
              s.fill === 'outline' || shape === 'barerror' ? 1.5 : shape === 'hist' ? 0.4 : 0.7,
            )
          }
          if (shape === 'stem') along(at, atBase, at, v, tint, weight)
          if (['error', 'cap', 'barerror', 'lineerror'].includes(shape)) {
            const stroke = shape === 'cap' || shape === 'barerror' ? ink : tint
            const from = a.errorSide === 'plus' || s.errors === 'none' ? v : Ypos(l)
            const to = a.errorSide === 'minus' || s.errors === 'none' ? v : Ypos(m)
            later.push(() => {
              whisker(a, at, from, to, stroke, thickness, a.errorSide)
              if (shape === 'cap')
                along(
                  at - Math.min(17, barWidth * 0.31),
                  v,
                  at + Math.min(17, barWidth * 0.31),
                  v,
                  stroke,
                  weight + 0.8,
                )
              else if (shape !== 'barerror') marker(...point, dot, a.marker, tint, s.hollow)
            })
          }
          if (shape === 'censor') {
            along(at, v - dot * 1.6, at, v + dot * 1.6, col, weight * 0.88)
          }
          if (shape === 'box') {
            const breadth = barWidth * (s.whiskerWidth ?? (a.narrow ? 0.235 : 0.84))
            whisker(a, u, Ypos(low), Ypos(high), edge, thickness, 'both', breadth * 0.24)
            slab(
              u - breadth / 2,
              Ypos(l),
              breadth,
              Ypos(m) - Ypos(l),
              s.fill === 'outline' || a.narrow ? bg : fill,
              edge,
              thickness,
            )
            along(u - breadth / 2, v, u + breadth / 2, v, ink, weight + 0.45)
          }
          if (
            ['strip', 'points', 'linepoints', 'stem', 'bubble', 'heatPoints', 'heatBubble'].includes(
              shape,
            ) ||
            (isLine && points.length === 1)
          ) {
            const radius =
              shape === 'bubble' || shape === 'heatBubble' ? Math.sqrt(l / (largest || 1)) * dot * 4.4 : dot
            drawDot(point, radius, tint)
          }
          const dataLabel = s.labels === false ? '' : a.labels?.[j]
          const showValue =
            s.values && (!isLine || points.length < 60) && !['censor', 'box'].includes(shape)
          if (shape === 'vectors' && (dataLabel || showValue)) {
            const [px, py] = coord(l, m)
            if (clipped(px, py)) continue
            const text = dataLabel || format(Math.hypot(l - x, m - y), s),
              size = fs * 0.88
            const tw = Math.min(estimate(text, size) + 6, 132, w * 0.73),
              th = size * 1.35
            const angle = Math.atan2(py - point[1], px - point[0])
            let tx, ty
            for (const j of [0, 1, -1, 2, -2, 3, -3, 4]) {
              const a = angle + (j * Math.PI) / 4
              tx = clamp(px + (tw * 0.5 + 7) * Math.cos(a), L + tw * 0.5, R - tw * 0.5)
              ty = clamp(py + (th * 0.5 + 5) * Math.sin(a), T + th * 0.5, B - th * 0.5)
              if (
                !vectorRects.some(([x, y, d]) => Math.abs(x - tx) < (d + tw) * 0.5 && Math.abs(y - ty) < th)
              )
                break
            }
            if (vectorRects.length < 400) vectorRects.push([tx, ty, tw])
            above.push(() => {
              rect(tx - tw * 0.5, ty - th * 0.5, tw, th, bg, 'none', 0, 2)
              label(tx, ty + size * 0.33, text, size, 'middle', ink, true, tw - 4)
            })
          } else if (dataLabel || showValue) {
            const z =
              dataLabel ||
              GraphAxes.customFormat(
                ['stack', 'floating'].includes(shape) ? m : y,
                GraphAxes.tickStyle(s, dual.pick(a) ? 'right' : 'y'),
                format,
              )
            const max = Math.max(36, Math.min(145, cats.length && !horizontal ? groupWidth - 5 : 120))
            if (!clipped(...point))
              above.push(() =>
                GraphLabels.automatic(g, dodge, [xl, yt, xr, yb], point, z, {
                  horizontal,
                  leftward: horizontal && v > xr - 45,
                  dot,
                  max,
                  bold: !!dataLabel,
                  color: tint,
                }),
              )
          }
        }
      }
      later.forEach((f) => f())
      activeAxis = ya
      refs(true)
      add('</g>')
      g.clipTrace(null)
      above.forEach((f) => f())
    }
    if (reveal) add('</g>')
    region = null
    if (playhead != null) {
      const alongX = horizontal ? vert : horiz
      const across = horizontal ? horiz : vert
      if (alongX.some(part => playhead >= part.min - 1e-6 && playhead <= part.max + 1e-6)) {
        add('<g class="cf-time-marker">')
        for (const part of across)
          along(playhead, part.min, playhead, part.max, cursor.color, Math.max(1.65, pen * 1.4))
        add('</g>')
      }
    }
    const keepH = GraphAxes.thin(hAxis, tickH, Hpos, fs, estimate, !angle)
    const keepV = GraphAxes.thin(vAxis, tickV, Vpos, fs, estimate, false)
    const hNudge = angle ? Math.min(16, fs) : 0
    if (s.frame !== 'none') {
      const box = s.frame === 'box'
      const edge = s.lineColor || ink
      if (box || !offH)
        GraphAxes.spine(
          g,
          horiz,
          horizontal ? B : axisStart,
          true,
          horizontal ? dual.left || edge : edge,
          pen,
        )
      if (box || !offV)
        GraphAxes.spine(
          g,
          vert,
          horizontal ? axisStart : L,
          false,
          horizontal ? edge : dual.left || edge,
          pen,
        )
      if (box && (!right || !horizontal)) GraphAxes.spine(g, horiz, T, true, edge, pen)
      if (box && (!right || horizontal)) GraphAxes.spine(g, vert, R, false, edge, pen)
    }
    if (!offH) {
      if (s.minor) for (const t of hAxis.minor) line(Hpos(t), B, Hpos(t), B + 3, mute, pen * 0.75)
      const spacing = w / Math.max(1, hAxis.ticks.length)
      const every = Math.max(1, Math.ceil((angle === 0 ? Math.min(lengthH + 7, 80) : fs * 1.13) / spacing))
      for (const [i, t] of hAxis.ticks.entries()) {
        const x = Hpos(t)
        if (s.frame !== 'none') line(x, B, x, B + 4.4, horizontal ? dual.left || undefined : undefined)
        if (g.omitH || (keepH ? !keepH.has(t) : i % every)) continue
        const max = angle
          ? Math.min((tickSpace - 5) / rotH, (x - 3) / Math.max(0.02, Math.cos((angle * Math.PI) / 180)))
          : spacing * every - 3
        label(
          x - (angle === -90 ? fs * 0.28 : angle ? 1 : 0),
          B + fs + 6 - hNudge * 0.34,
          tickH(t),
          fs,
          angle ? 'end' : 'middle',
          horizontal ? labelColorY : mute,
          s.bold,
          max,
          angle,
        )
      }
      if (hTitle && !g.omitH)
        label(
          (L + R) / 2,
          chartLeg.bottom - risk.height - 2,
          hTitle,
          fs * 1.08,
          'middle',
          horizontal ? titleColorY : ink,
          true,
          w + 26,
        )
    }
    if (!offV) {
      const every = Math.max(1, Math.ceil((fs * 1.1 * vAxis.ticks.length) / h))
      if (s.minor) for (const t of vAxis.minor) line(L - 3, Vpos(t), L, Vpos(t), mute, pen * 0.75)
      for (const [i, t] of vAxis.ticks.entries()) {
        const y = Vpos(t)
        if (s.frame !== 'none') line(L - 4.4, y, L, y, horizontal ? undefined : dual.left || undefined)
        if (!g.omitV && (keepV ? keepV.has(t) : i % every === 0))
          label(
            L - 10,
            y + fs * 0.35,
            tickV(t),
            fs,
            'end',
            horizontal ? mute : labelColorY,
            s.bold,
            L - (vTitle ? fs * 1.6 : 0) - 13,
          )
      }
      if (vTitle && !g.omitV)
        label(
          fs + 3,
          (T + B) / 2,
          vTitle,
          fs * 1.08,
          'middle',
          horizontal ? ink : titleColorY,
          true,
          h + 18,
          -90,
        )
    }
    right?.draw(L, R, T, B, horizontal ? horiz : vert)
    if (risk.height) {
      const size = risk.size,
        start = chartLeg.bottom - risk.height + size + 11
      const title = {
        risk: 'Number at risk',
        events: 'Cumulative events',
        censored: 'Cumulative censorings',
        full: 'At risk  /  cumulative events  /  cumulative censorings',
        probability: 'Survival probability',
        riskPercent: 'At risk  /  survival probability',
      }[risk.mode]
      const ticks = (risk.times || xa.ticks).filter(
        (t) => t >= 0 && t >= xa.min && t <= xa.max && (!xa.contains || xa.contains(t)),
      )
      if (risk.times && !ticks.length)
        throw Error('Choose a reading time in the visible range or use time-axis ticks.')
      const rows = risk.rows.map((row) => {
        const values = ScienceData.riskCounts(row, ticks).map((count) => {
          const survival = count.survival == null ? '—' : (100 * count.survival).toFixed(1) + '%'
          if (risk.mode === 'riskPercent') return count.risk + ' / ' + survival
          if (risk.mode === 'probability') return survival
          if (risk.mode === 'full') return [count.risk, count.events, count.censored].join(' / ')
          return String(count[risk.mode])
        })
        return { row, values }
      })
      const timeNames = risk.times ? ticks.map((t) => xtick(t)) : []
      const need = Math.max(
        16,
        ...timeNames.map((v) => estimate(v, size) + 8),
        ...rows.flatMap((r) => r.values.map((v) => estimate(v, size) + 8)),
      )
      let last = -Infinity
      const keep = ticks.map((t) => {
        const x = Xpos(t)
        if (Math.abs(x - last) < need) return false
        last = x
        return true
      })
      if (risk.times && keep.includes(false))
        throw Error('The reading times are too close. Use fewer times or a wider graph.')
      line(9, start - size - 3, R, start - size - 3, hair, 1)
      label(12, start + size * 0.12, title, size, 'start', ink, true, W - 22)
      if (risk.times) {
        label(
          L - 8 - riskEdge,
          start + risk.line,
          xTitle || 'Time',
          size,
          'end',
          ink,
          true,
          L - 19 - riskEdge,
        )
        ticks.forEach((v, j) => label(Xpos(v), start + risk.line, timeNames[j], size, 'middle', ink, true))
      }
      for (const [idx, { row, values }] of rows.entries()) {
        const col = tone(row.i),
          y = start + (idx + 1 + Number(!!risk.times)) * risk.line
        label(L - 8 - riskEdge, y, col.name || row.name, size, 'end', col.color, true, L - 19 - riskEdge)
        ticks.forEach((v, j) => {
          if (keep[j]) label(Xpos(v), y, values[j], size, 'middle', ink)
        })
      }
    }
    if (cld) {
      const size = Math.min(letterSize, groupWidth * 0.76)
      if (size < 6) throw Error('Give the groups more space to show compact letters or use a wider graph.')
      for (const row of cld.letters) {
        if (xa.contains && !xa.contains(row.index)) continue
        const at = Xpos(row.index),
          color = s.testColor || ink
        if (horizontal) label(R + 6, at + size * 0.35, row.label, size, 'start', color, true)
        else if (rotateLetters)
          label(at + size * 0.34, T - 6, row.label, size, 'start', color, true, undefined, -90)
        else label(at, T - 7, row.label, size, 'middle', color, true)
      }
    }
    for (const [k, q] of brackets.entries()) {
      if (xa.contains && (!xa.contains(q.a) || !xa.contains(q.b))) continue
      const x1 = Xpos(q.a),
        x2 = Xpos(q.b),
        y = T - 8 - letterSpace - k * (fs + 10)
      if (horizontal) {
        if (Math.min(x1, x2) < T || Math.max(x1, x2) > B)
          throw Error('Bracket positions must be inside the X axis.')
        const x = R + 8 + letterSpace + k * (fs + 10)
        path('M' + xy(x - 5, x1) + 'L' + xy(x, x1) + 'L' + xy(x, x2) + 'L' + xy(x - 5, x2), ink, 1.5)
        label(x + fs, (x1 + x2) / 2, q.label, fs, 'middle', ink, true, h, 90)
        continue
      }
      if (Math.min(x1, x2) < L || Math.max(x1, x2) > R)
        throw Error('Bracket positions must be inside the X axis.')
      path('M' + xy(x1, y + 5) + 'L' + xy(x1, y) + 'L' + xy(x2, y) + 'L' + xy(x2, y + 5), ink, 1.5)
      const half = Math.min(w, estimate(q.label, fs) * 1.12) / 2
      label(clamp((x1 + x2) / 2, L + half, R - half), y - 4, q.label, fs, 'middle', ink, true, w)
    }
    GraphLabels.callouts(
      g,
      p,
      dual,
      locations,
      xa,
      ya,
      right,
      (x, y, other) => swap(Xpos(x), other ? right.place(y, L, R, T, B) : Ypos(y)),
      estimate,
      format,
      clamp,
    )
    chartLeg.draw()
  }
  // Match only the displayed scales. Keep each graph's independent style
  // intact so unlinking can restore all of its original axis settings.
  function effective(c) {
    return c.groupView?.limits ? {...c, style:{...c.style,...c.groupView.limits}} : c
  }
  function canDraw(c) {
    const shape = c?.plot?.series?.[0]?.shape
    return (
      !!shape && !c.plot.facets && !['heat', 'donut', 'pie'].includes(shape) && !SpecialPlots.kind(shape)
    )
  }
  function measure(c) {
    if (!canDraw(c)) throw Error('Choose individual graphs with X and Y axes.')
    const g = context(c, null)
    let measurement
    g.measureFrame = (l, t, r, b, h, v, axes) => {
      measurement = { frame: [l, t, r, b], ...axes }
    }
    cartesian(c, g)
    if (!measurement) throw Error('This graph has no common axis frame.')
    return measurement
  }
  function render(c, trace, audit, drawProgress = 1, frameCursor) {
    c = effective(c)
    const g = context(c, typeof trace === 'function' ? trace : null)
    g.audit = audit
    if (frameCursor) g.frameCursor = frameCursor
    if (drawProgress >= 0 && drawProgress < 1) g.drawProgress = drawProgress
    if (c.groupView?.frame) g.commonFrame = c.groupView.frame
    if (c.table) table(c, g)
    else if (c.plot.facets) FacetPlots.draw(c, g, trace, { context, cartesian, legend, fmt })
    else if (typeof SpecialPlots !== 'undefined' && SpecialPlots.kind(c.plot.series[0].shape))
      SpecialPlots.draw(c, g, { legend, axis, format, mix, estimate, shade, pathLine, clamp, fmt, xml })
    else if (c.plot.series[0].shape === 'heat') {
      if (typeof PositionMaps !== 'undefined' && PositionMaps.active(c.plot, g.s))
        PositionMaps.draw(c, g, { estimate, format, shade, fmt, xml, clamp, mix })
      else heatmap(c, g)
    } else if (['donut', 'pie'].includes(c.plot.series[0].shape)) circular(c, g)
    else cartesian(c, g)
    const out = g.out.join('') + '</g>'
    if (/(?:d|x|y|cx|cy|width|height|r)="[^"]*(?:NaN|Infinity)/.test(out))
      throw Error('Check the axis values and scale.')
    return out
  }
  function svg(c, audit) {
    const [w, h] = ScienceData.sizes(c)
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" width="' +
      w +
      '" height="' +
      h +
      '" viewBox="0 0 ' +
      w +
      ' ' +
      h +
      '" role="img" aria-label="' +
      xml(c.title || 'Chart') +
      '">' +
      render(c, null, audit) +
      '</svg>'
    )
  }
  return { render, svg, format, packDots, measure, effective, canDraw }
})()
