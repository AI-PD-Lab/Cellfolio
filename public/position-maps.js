// Sparse tables preserve row and column coordinates. An absent observation is
// never assigned a point at zero, even when the map is rotated or transposed.
const PositionMaps = (() => {
  const scales = [
    'none',
    'row',
    'column',
    'global',
    'centerRow',
    'centerColumn',
    'rangeRow',
    'rangeColumn',
    'log2',
    'log10',
  ]
  const choices = {
    mapView: ['tiles', 'circles', 'plate', 'hexagons'],
    mapMissing: ['cross', 'open', 'solid', 'empty'],
    mapMarks: ['value', 'count', 'address', 'row', 'column'],
    mapKey: ['right', 'left', 'top', 'bottom'],
    mapLabels: ['top', 'bottom'],
    mapRamp: ['linear', 'log', 'quantile', 'power'],
  }
  const colors = ['mapEdge', 'mapEmpty', 'mapBase', 'mapOutline', 'mapKeyInk']
  const flags = ['mapFlipY', 'mapFlipX', 'mapTranspose', 'mapFrame', 'mapMissingKey', 'mapEqual']
  const ranges = {
    mapEdgeWidth: [0, 8],
    mapOutlineWidth: [0, 10],
    mapRadius: [0, 80],
    mapCorner: [0, 50],
    mapPadding: [0, 80],
    mapMargin: [0, 60],
    mapBins: [0, 32, true],
    mapMid: [],
    mapPower: [0.025, 20],
    mapKeySize: [6, 48],
    mapMarkSize: [3, 42],
    mapKeyTicks: [2, 11, true],
  }
  const visual = [
    ...colors,
    ...flags.filter((k) => !['mapTranspose', 'mapFlipX', 'mapFlipY'].includes(k)),
    ...Object.keys(ranges).filter((k) => !['mapMid', 'mapPower'].includes(k)),
    ...Object.keys(choices).filter((k) => !['mapMarks', 'mapRamp'].includes(k)),
  ]
  const extraKeys = [
    ...visual,
    'mapMid',
    'mapPower',
    'mapMarks',
    'mapRamp',
    'mapTranspose',
    'mapFlipX',
    'mapFlipY',
  ]
  function validate(v, p, { valid, whole, strings, text, isObject }) {
    valid(isObject(v) && p.series.length === 1 && p.series[0].shape === 'heat', 'Use one matrix of values.')
    valid(p.categories.length * p.rowLabels.length <= 50000, 'Keep the display to 50,000 cells.')
    valid(typeof v.plate === 'boolean' && scales.includes(v.scale), 'Check the position map metadata.')
    const levels = v.levels?.length ? strings(v.levels, 32) : []
    valid(
      new Set(levels).size === levels.length && (!levels.length || v.scale === 'none'),
      'Check the category labels.',
    )
    const data = p.series[0].points
    valid(
      Array.isArray(v.counts) &&
        v.counts.length === data.length &&
        v.counts.every((n) => whole(n, 1, 100000)),
      'Supply the observation count for each position.',
    )
    const used = new Set()
    for (const [x, y, z] of data) {
      const key = x + ':' + y
      valid(
        !used.has(key) && (!levels.length || whole(z, 0, levels.length - 1)),
        'Each cell needs one value and a valid category.',
      )
      used.add(key)
    }
    return { plate: v.plate, scale: v.scale, unit: text(v.unit || ''), levels, counts: [...v.counts] }
  }
  const active = (p, s) => !!p.gridMeta || extraKeys.some((k) => s[k] != null)
  function distribution(s, values, domain, colors, u) {
    const { mix, clamp } = u
    let min = s.heatMin ?? domain?.[0] ?? Math.min(...values)
    let max = s.heatMax ?? domain?.[1] ?? Math.max(...values)
    if (
      !domain &&
      s.heatMin == null &&
      s.heatMax == null &&
      ['diverge', 'icefire'].includes(s.heat || 'diverge') &&
      min < 0 &&
      max > 0 &&
      s.mapMid == null
    ) {
      max = Math.max(-min, max)
      min = -max
    }
    if (min > max) throw Error('Check the heatmap color limits.')
    const ramp = s.mapRamp || 'linear',
      power = s.mapPower ?? 0.6
    if (ramp === 'log' && (min <= 0 || values.some((v) => v <= 0)))
      throw Error('A log color scale needs only positive numbers and positive limits.')
    if (s.mapMid != null && ramp === 'linear' && (min >= s.mapMid || s.mapMid >= max))
      throw Error('Place the middle color between the low and high values.')
    const sorted =
      ramp === 'quantile' ? [...values].filter((v) => v >= min && v <= max).sort((a, b) => a - b) : null
    if (sorted && !sorted.length) throw Error('The selected color range has no values to rank.')
    const ranks = new Map()
    if (sorted) {
      for (let i = 0; i < sorted.length;) {
        let j = i
        while (j + 1 < sorted.length && sorted[j + 1] === sorted[i]) j++
        ranks.set(sorted[i], sorted.length === 1 ? 0.5 : (i + j) / (2 * (sorted.length - 1)))
        i = j + 1
      }
    }
    const position = (v) => {
      if (v < min) return 0
      if (v > max) return 1
      if (min === max) return 0.5
      if (sorted) return ranks.get(v) ?? 0.5
      if (ramp === 'log') return (Math.log(v) - Math.log(min)) / (Math.log(max) - Math.log(min))
      if (ramp === 'power') return ((v - min) / (max - min)) ** power
      if (s.mapMid != null)
        return v <= s.mapMid
          ? (v - min) / (2 * (s.mapMid - min))
          : 0.5 + (v - s.mapMid) / (2 * (max - s.mapMid))
      return (v - min) / (max - min)
    }
    const value = (t) => {
      if (min === max) return min
      if (sorted) {
        const x = (sorted.length - 1) * t,
          j = Math.floor(x)
        return sorted[j] + (x - j) * ((sorted[j + 1] ?? sorted[j]) - sorted[j])
      }
      if (ramp === 'log') return Math.exp(Math.log(min) + t * (Math.log(max) - Math.log(min)))
      if (ramp === 'power') return min + Math.pow(t, 1 / power) * (max - min)
      if (s.mapMid != null)
        return t <= 0.5 ? min + 2 * t * (s.mapMid - min) : s.mapMid + (2 * t - 1) * (max - s.mapMid)
      return min + t * (max - min)
    }
    const bins = s.mapBins || 0
    const sample = (t) => {
      t = min === max ? 0.5 : clamp(t, 0, 1)
      if (bins >= 2 && min !== max) t = Math.min(bins - 1, Math.floor(t * bins)) / (bins - 1)
      const n = (colors.length - 1) * t,
        i = Math.floor(n)
      return mix(colors[i], colors[i + 1] || colors[i], n - i)
    }
    return { min, max, sample, value, paint: (v) => sample(position(v)), ramp }
  }
  function draw(c, g, u) {
    const p = c.plot,
      m = p.gridMeta || {},
      series = p.series,
      levels = m.levels || [],
      categorical = levels.length > 0
    const { s, W, fs, top, bottom, ink, mute, bg, hair, rect, path, line, label, tone, add } = g
    const { fmt, shade, estimate, format, xml } = u
    const number = (v) => format(v, { ...s, digits: s.digits ?? 3 })
    const view = s.mapView || (m.plate ? 'plate' : 'tiles')
    const plate = view === 'plate',
      equal = plate || view === 'circles' || s.mapEqual === true
    const data = series.flatMap((t) => t.points)
    const n = p.categories.length,
      l = p.rowLabels.length
    if (n * l > 50000) throw Error('Reduce the map to 50,000 positions.')
    const trans = s.mapTranspose
    const X = trans ? p.rowLabels : p.categories,
      Y = trans ? p.categories : p.rowLabels
    const topAxis = (s.mapLabels || (plate ? 'top' : 'bottom')) === 'top'
    const titleX = (s.hideX ? '' : (s.x ?? (trans ? p.y : p.x))) || ''
    const titleY = (s.hideY ? '' : (s.y ?? (trans ? p.x : p.y))) || ''
    const palette = s.heat || (p.continuousGrid ? 'magma' : p.domain?.[0] === 0 ? 'sequential' : 'diverge')
    const colors = [...MatrixPlots.palettes[palette]]
    if (s.low) colors[0] = s.low
    if (s.high) colors[colors.length - 1] = s.high
    if (s.middle) {
      if (colors.length % 2) colors[Math.floor(colors.length / 2)] = s.middle
      else colors.splice(colors.length / 2, 0, s.middle)
    }
    if (s.reverseRamp) colors.reverse()
    const signature = new Map(data.map(([x, y, z], i) => [y * n + x, { z, i }]))
    const missing = n * l - signature.size
    const values = data.map((p) => p[2])
    const scale = categorical ? null : distribution(s, values, p.domain, colors, u)
    const keyed = s.colorKey !== false
    const keySide = s.mapKey || 'right',
      horizontal = keySide === 'top' || keySide === 'bottom'
    const gap = s.mapMargin ?? 9,
      pad = s.mapPadding ?? (plate ? 11 : 0)
    const missingKey = !!missing && s.mapMissingKey !== false
    const legendFs = s.mapKeySize ?? fs * 0.9
    const keyTitle = s.rampTitle ?? m.unit ?? ''
    const titleHeight = keyTitle ? legendFs + 7 : 0
    const keyItems = levels.length + (missingKey ? 1 : 0)
    const entriesPerRow = Math.max(2, Math.floor((W - 50) / 115))
    const horizH =
      (categorical ? Math.ceil(keyItems / entriesPerRow) * (legendFs + 9) : legendFs + 26) +
      titleHeight +
      12
    const keySpace = keyed ? (horizontal ? horizH : Math.min(W * 0.29, categorical ? 156 : 108)) : 0
    let left = 14 + (keySide === 'left' ? keySpace : 0),
      right = W - 14 - (keySide === 'right' ? keySpace : 0)
    let y0 = top + (keySide === 'top' ? keySpace : 0),
      y1 = bottom - (keySide === 'bottom' ? keySpace : 0)
    if (titleX) y1 -= fs * 1.65
    if (titleY) left += fs * 1.65
    const keyFrame = { left, right, top: y0, bottom: y1 }
    const longest = (a) => Math.max(...a.map((v) => estimate(v, fs)))
    const rowWidth = s.hideY ? 0 : Math.min(longest(Y) + 6, W * 0.24)
    if (!s.hideY) left += rowWidth + gap
    const maxW = longest(X)
    const angle =
      s.angle === 'vertical'
        ? -90
        : s.angle === 'diagonal'
          ? -45
          : s.angle === 'flat'
            ? 0
            : maxW > (right - left - 2 * pad) / X.length - 4
              ? -55
              : 0
    const tickRoom = s.hideX ? 0 : gap + (angle ? Math.min(96, maxW + 6) : fs)
    if (topAxis) y0 += tickRoom
    else y1 -= tickRoom
    const aw = right - left - 2 * pad,
      ah = y1 - y0 - 2 * pad
    if (aw < 16 || ah < 16)
      throw Error('Make more space for the map or reduce its label size, border padding or legend.')
    let cw = aw / X.length,
      ch = ah / Y.length
    if (equal) cw = ch = Math.min(cw, ch)
    const width = cw * X.length,
      height = ch * Y.length
    const x0 = left + (right - left - width) / 2,
      yt = y0 + (y1 - y0 - height) / 2
    const cell = Math.min(cw, ch),
      space = Math.min(
        cell * 0.92,
        s.heatGap ?? (plate ? cell * 0.16 : p.continuousGrid ? 0 : Math.min(1.25, cell * 0.04)),
      )
    const edge = s.mapEdge || (g.dark ? '#d6e0ef' : '#647187')
    const edgeWidth = Math.min(s.mapEdgeWidth ?? (plate ? 0.85 : 0), cell * 0.2)
    const outline = s.mapOutline || hair
    const empty = s.mapEmpty || (g.dark ? '#40455e' : '#f2f4f8')
    const frame = s.mapFrame ?? plate
    const frameWidth = s.mapOutlineWidth ?? 1.8
    if (frame)
      rect(
        x0 - pad,
        yt - pad,
        width + 2 * pad,
        height + 2 * pad,
        s.mapBase || bg,
        outline,
        frameWidth,
        s.mapRadius ?? 12,
      )
    const geometry = (cx, cy, w, h, fill, na = false) => {
      const stroke = na || edgeWidth ? edge : 'none',
        sw = na ? Math.max(0.6, edgeWidth) : edgeWidth
      if (view === 'hexagons') {
        const d =
          Array.from(
            { length: 6 },
            (_, i) =>
              (i ? 'L' : 'M') +
              fmt(cx + w * 0.5 * Math.cos((i * Math.PI) / 3)) +
              ' ' +
              fmt(cy + (h / Math.sqrt(3)) * Math.sin((i * Math.PI) / 3)),
          ).join('') + 'Z'
        path(d, stroke, sw, fill)
      } else
        rect(
          cx - w / 2,
          cy - h / 2,
          w,
          h,
          fill,
          stroke,
          sw,
          plate || view === 'circles' ? Math.max(w, h) / 2 : (Math.min(w, h) * (s.mapCorner || 0)) / 100,
        )
      if (na && (s.mapMissing || 'cross') === 'cross') {
        const r = Math.min(w, h) * 0.18
        line(cx - r, cy - r, cx + r, cy + r, edge, Math.min(1.5, cell * 0.07))
        line(cx - r, cy + r, cx + r, cy - r, edge, Math.min(1.5, cell * 0.07))
      }
    }
    const categoryColor = (i) => {
      if (s.tones?.[i]?.color || i < ScienceData.paints[s.palette || 'orchard'].length) return tone(i).color
      return ColorBook.fromLch(0.64 + 0.12 * (i % 2), 0.17, (i * 137.508) % 360)
    }
    const cw0 = cw - space,
      ch0 = ch - space
    const show = s.heatValues,
      marks = s.mapMarks || 'value'
    let omitted = 0
    for (let i = 0; i < Y.length; i++)
      for (let j = 0; j < X.length; j++) {
        const tx = s.mapFlipX ? X.length - 1 - j : j,
          ty = s.mapFlipY ? Y.length - 1 - i : i
        const x = trans ? ty : tx,
          y = trans ? tx : ty
        const value = signature.get(y * n + x)
        if (!value && s.mapMissing === 'empty') continue
        const cx = x0 + (j + 0.5) * cw,
          cy = yt + (i + 0.5) * ch
        const address = m.plate
          ? p.rowLabels[y] + p.categories[x]
          : p.rowLabels[y] + ' · ' + p.categories[x]
        const text = value ? (categorical ? levels[value.z] : number(value.z)) : 'Missing'
        const count = value ? (m.counts?.[value.i] ?? 1) : 0
        const mark =
          marks === 'address'
            ? address
            : marks === 'row'
              ? p.rowLabels[y]
              : marks === 'column'
                ? p.categories[x]
                : marks === 'count'
                  ? String(count)
                  : text
        const fill = !value
          ? s.mapMissing === 'open'
            ? 'none'
            : empty
          : categorical
            ? categoryColor(value.z)
            : scale.paint(value.z)
        const tip =
          address +
          ' · ' +
          (value && !categorical ? String(value.z) : text) +
          (count > 1 ? ' · n = ' + count : '')
        if (data.length < 12000) add('<g><title>' + xml(tip) + '</title>')
        geometry(cx, cy, cw0, ch0, fill, !value)
        if (show && (value || (marks === 'address' && !['cross', undefined].includes(s.mapMissing)))) {
          const size = Math.min(s.mapMarkSize ?? fs, ch0 * 0.54)
          const limit = cw0 * (plate || view === 'circles' ? 0.79 : 0.93)
          const fitted = Math.min(size, (size * limit) / Math.max(estimate(mark, size), 0.1))
          if (fitted >= 3.5)
            label(
              cx,
              cy + fitted * 0.32,
              mark,
              fitted,
              'middle',
              s.valueColor || (fill === 'none' ? ink : shade(fill)),
              false,
              limit,
            )
          else omitted++
        }
        if (data.length < 12000) add('</g>')
      }
    const stepX = s.heatStepX || Math.max(1, Math.ceil(Math.min(fs * 0.95, maxW + 2) / cw))
    const stepY = s.heatStepY || Math.max(1, Math.ceil((fs * 0.9) / ch))
    if (!s.hideX)
      for (let i = 0; i < X.length; i += stepX) {
        const cx = x0 + (i + 0.5) * cw,
          cy = topAxis ? yt - pad - gap : yt + height + pad + gap
        const q = Math.min(fs, cw * stepX * 0.85 + 1)
        label(
          cx,
          cy + (angle ? 0 : topAxis ? 0 : q * 0.88),
          X[s.mapFlipX ? X.length - i - 1 : i],
          q,
          angle ? (topAxis ? 'start' : 'end') : 'middle',
          ink,
          plate,
          angle ? tickRoom - gap : cw * stepX,
          angle,
        )
      }
    if (!s.hideY)
      for (let i = 0; i < Y.length; i += stepY) {
        const q = Math.min(fs, ch * stepY * 0.8)
        label(
          x0 - pad - gap,
          yt + (i + 0.5) * ch + q * 0.34,
          Y[s.mapFlipY ? Y.length - i - 1 : i],
          q,
          'end',
          ink,
          plate,
          rowWidth,
        )
      }
    if (titleX) label(x0 + width / 2, keyFrame.bottom + fs * 1.25, titleX, fs, 'middle', ink, true, width)
    if (titleY)
      label(
        keyFrame.left - fs,
        (keyFrame.top + keyFrame.bottom) / 2,
        titleY,
        fs,
        'middle',
        ink,
        true,
        keyFrame.bottom - keyFrame.top,
        -90,
      )
    if (g.audit) {
      g.audit.map = {
        view,
        rows: Y.length,
        columns: X.length,
        present: signature.size,
        missing,
        zeros: categorical ? null : values.filter((v) => v === 0).length,
        levels,
        transformation: m.scale || 'none',
        ...(scale
          ? {
              domain: [scale.min, scale.max],
              colorScale: scale.ramp,
              clipped: values.filter((v) => v < scale.min || v > scale.max).length,
            }
          : {}),
        labelsOmitted: omitted,
        frame: { x: x0, y: yt, w: width, h: height },
        transpose: !!trans,
        flipY: !!s.mapFlipY,
        flipX: !!s.mapFlipX,
      }
    }
    if (!keyed) return
    const keyInk = s.mapKeyInk || mute
    const kx = horizontal ? 19 : keySide === 'left' ? 11 : W - keySpace + 1
    const ky = horizontal ? (keySide === 'top' ? top + 2 : bottom - keySpace + 7) : top + 9
    const kw = horizontal ? W - 38 : keySpace - 10
    const first = ky + titleHeight
    const kh = horizontal ? keySpace - titleHeight - 12 : bottom - first - 10
    if (keyTitle) label(kx, ky + legendFs * 0.85, keyTitle, legendFs, 'start', keyInk, true, kw)
    const missingLabel = (x, y, w, size) => {
      geometry(x + size / 2, y + size / 2, size, size, s.mapMissing === 'open' ? 'none' : empty, true)
      label(x + size + 5, y + size * 0.82, 'Missing', size, 'start', keyInk, false, w - size - 5)
    }
    if (categorical) {
      const cols = horizontal ? entriesPerRow : 1
      const rowH = Math.min(legendFs + 9, kh / Math.ceil(keyItems / cols)),
        font = Math.min(legendFs, rowH * 0.78)
      const size = Math.min(13, font),
        w = kw / cols
      for (let i = 0; i < keyItems; i++) {
        const x = kx + (i % cols) * w,
          y = first + Math.floor(i / cols) * rowH
        if (i === levels.length) missingLabel(x, y, w, font)
        else {
          rect(x, y, size, size, categoryColor(i), 'none', 0, 2)
          label(x + size + 6, y + font * 0.86, levels[i], font, 'start', keyInk, false, w - size - 9)
        }
      }
      return
    }
    const thick = 11
    const len = horizontal ? kw - (missingKey ? 110 : 12) : kh - (missingKey ? legendFs + 21 : 0)
    const x = kx + (horizontal ? 8 : 0),
      y = first + (horizontal ? 0 : 5)
    const bands = scale.min === scale.max ? 1 : s.mapBins >= 2 ? s.mapBins : 96
    for (let i = 0; i < bands; i++) {
      const d = (len * i) / bands
      const color = scale.sample(bands === 1 ? 0.5 : i / (bands - 1))
      if (horizontal) rect(x + d, y, len / bands + 0.2, thick, color, 'none', 0, 0, true)
      else rect(x, y + len - d - len / bands, thick, len / bands + 0.2, color, 'none', 0, 0, true)
    }
    const ticks = scale.min === scale.max ? 1 : (s.mapKeyTicks ?? 3)
    for (let i = 0; i < ticks; i++) {
      const t = ticks === 1 ? 0.5 : i / (ticks - 1),
        value = number(scale.value(t))
      if (horizontal)
        label(
          x + t * len,
          y + thick + legendFs + 4,
          value,
          legendFs,
          i === 0 && ticks > 1 ? 'start' : i === ticks - 1 && ticks > 1 ? 'end' : 'middle',
          keyInk,
          false,
          Math.max(16, len / ticks - 2),
        )
      else
        label(
          x + thick + 6,
          y + (1 - t) * len + legendFs * 0.3,
          value,
          legendFs,
          'start',
          keyInk,
          false,
          kw - thick - 7,
        )
    }
    if (missingKey)
      missingLabel(
        horizontal ? x + len + 18 : x,
        horizontal ? first : y + len + 16,
        horizontal ? 82 : kw,
        Math.min(legendFs, 13),
      )
  }
  return { validate, active, draw, colors, flags, ranges, choices, visual, distribution }
})()
