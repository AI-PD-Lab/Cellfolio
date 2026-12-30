// Compute the table once, using the same editable type and path layers for
// native drawing, print, separate layers and the interactive editor.
function figureTableLayout(o, index, { cells, edges, dimensions, lookup }) {
  const t = o.table,
    [cw, ch] = dimensions(t),
    sx = o.w / cw,
    sy = o.h / ch,
    k = Math.min(sx, sy)
  const stops = (v, f) =>
    v.reduce(
      (l, x) => {
        l.push(l.at(-1) + x * f)
        return l
      },
      [0],
    )
  const xs = stops(t.widths, sx),
    ys = stops(t.heights, sy)
  const { data, cover } = cells(t),
    background = [],
    labels = [],
    lines = []
  const regions = [],
    smaller = [],
    clipped = [],
    warnings = []
  let serial = 0
  const item = (list, ids, kind, name, x, y, w, h, style) => {
    const z = { id: 'cell' + ++serial, kind, layerName: name, x, y, w, h, opacity: 1, rot: 0, ...style }
    list.push(z)
    ids?.push(z.id)
    return z
  }
  const block = (ids, name, x, y, w, h, color) =>
    item(background, ids, 'rect', name, x, y, w, h, { color, radius: 0 })
  for (const { key, area, style: s, text } of Object.values(data)) {
    const [r, c, b, d] = area,
      x = xs[c],
      y = ys[r],
      w = xs[d + 1] - x,
      h = ys[b + 1] - y
    const ids = []
    const cell = { key, area, text, x, y, w, h, ids }
    regions.push(cell)
    if (s.fill !== 'none') block(ids, key + ' · Fill', x, y, w, h, s.fill)
    if (s.bar?.span > 0)
      block(
        ids,
        key + ' · Data bar',
        x + w * (0.035 + s.bar.start * 0.93),
        y + h * 0.16,
        w * s.bar.span * 0.93,
        h * 0.68,
        s.bar.ink,
      )
    const pad = Math.min(k * s.pad, w * 0.44, h * 0.33)
    let tx = x + pad,
      tw = w - 2 * pad
    const ty = y + pad,
      th = h - 2 * pad
    if (s.icon) {
      const icon = lookup(index, s.icon)
      const ratio = icon?.w / icon?.h || 1
      const size = Math.max(
        0.001,
        Math.min(tw * (text ? 0.46 : 1), th, (s.iconSize ?? Number.MAX_VALUE) * k),
      )
      const iw = size * Math.min(1, ratio),
        ih = size * Math.min(1, 1 / ratio)
      const dx = text ? (s.iconAlign === 'end' ? tw - iw : 0) : (tw - iw) * 0.5
      item(labels, ids, 'icon', key + ' · Icon', tx + dx, ty + (th - ih) / 2, iw, ih, { key: s.icon })
      const offset = iw + Math.min(pad, tw * 0.12)
      if (s.iconAlign !== 'end') tx += offset
      tw -= offset
    }
    if (!text) continue
    const font = Math.min(5000, Math.max(0.01, k * s.fs))
    const layer = item(
      labels,
      ids,
      'text',
      key + ' · ' + text.slice(0, 78),
      tx,
      ty,
      Math.max(0.01, tw),
      Math.max(0.01, th),
      {
        color: s.ink,
        fs: font,
        align: s.align,
        leading: 1.15,
        text,
        bold: !!s.bold,
        italic: !!s.italic,
        underline: !!s.underline,
        typeset: { font: s.font, vertical: s.vertical, clip: true },
      },
    )
    const overflow = () => TypeLayout.layout(layer).overflow
    if (overflow()) {
      if (s.fit) {
        let lo = 0.01,
          hi = font
        for (let i = 0; i < 9; i++) {
          layer.fs = (lo + hi) / 2
          if (overflow()) hi = layer.fs
          else lo = layer.fs
        }
        layer.fs = lo
        smaller.push(key)
      }
      if (overflow()) clipped.push(key)
    }
    cell.fs = layer.fs
  }
  const segments = edges(t, cover)
  for (const line of segments) {
    const { vertical, axis, start, end, color, dash } = line
    const weight = Math.max(0.1, Math.min(100, line.width * k))
    const length = vertical ? ys[end] - ys[start] : xs[end] - xs[start]
    if (length <= 0) continue
    const x = xs[vertical ? axis : start],
      y = ys[vertical ? start : axis]
    if (dash === 'solid') {
      item(
        lines,
        null,
        'rect',
        'Table rule',
        x - (vertical ? weight / 2 : 0),
        y - (vertical ? 0 : weight / 2),
        vertical ? weight : length,
        vertical ? length : weight,
        { color, radius: 0 },
      )
      continue
    }
    const w = vertical ? weight : length,
      h = vertical ? length : weight
    const dot = dash === 'dot'
    const d = vertical ? 'M0 0V' + length : 'M0 0H' + length
    item(lines, null, 'path', 'Table rule', x, y, w, h, {
      d,
      matrix: [1 / w, 0, 0, 1 / h, 0, 0],
      weight,
      stroke: color,
      noFill: true,
      color,
      cap: dot ? 'round' : 'butt',
      dashes: [dot ? 0.01 : 3 * weight, weight * (dot ? 2.45 : 1.6)],
    })
  }
  if (clipped.length)
    warnings.push(
      'Text is clipped in ' +
        clipped.slice(0, 8).join(', ') +
        (clipped.length > 8 ? ' and ' + (clipped.length - 8) + ' more cells.' : '.'),
    )
  if (smaller.length)
    warnings.push(
      'Text was reduced to fit in ' + smaller.length + (smaller.length === 1 ? ' cell.' : ' cells.'),
    )
  return {
    things: background.concat(labels, lines),
    regions,
    smaller,
    clipped,
    warnings,
    data,
    cover,
    segments,
    xs,
    ys,
  }
}
