// Shared by the browser editor and command-line vector renderer.
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c],
  )

// Two independent control points support arcs and S-shaped bilayers.
function brushCurve(o) {
  const length = Math.hypot(o.w, o.h)
  const [a, b, c, d] = (o.controls || [1 / 3, (2 * (o.bend || 0)) / 3, 2 / 3, (2 * (o.bend || 0)) / 3]).map(
    (v) => v * length,
  )
  const sample = (t) => {
    const u = 1 - t
    return [
      3 * u * u * t * a + 3 * u * t * t * c + t * t * t * length,
      3 * u * u * t * b + 3 * u * t * t * d,
      Math.atan2(
        u * u * b + 2 * u * t * (d - b) - t * t * d,
        u * u * a + 2 * u * t * (c - a) + t * t * (length - c),
      ),
    ]
  }
  return { sample, controls: [a, b, c, d], trace: 'M0 0C' + [a, b, c, d, length, 0].join(' ') }
}
function brushPath(o, stroke, color) {
  const type = o.brush
  const curve = brushCurve(o)
  // Sample by arc length so the repeats do not bunch up on bends.
  const steps = 160,
    dist = [0]
  let prev = curve.sample(0)
  for (let i = 1; i <= steps; i++) {
    const q = curve.sample(i / steps)
    dist.push(dist.at(-1) + Math.hypot(q[0] - prev[0], q[1] - prev[1]))
    prev = q
  }
  const length = dist.at(-1)
  const count = Math.max(
    2,
    Math.min(600, Math.round(length / (stroke * (type === 'helix' ? 1.5 : 3.3) * (o.spacing || 1)))),
  )
  let result = '',
    first = '',
    second = '',
    idx = 1
  const point = (t, offset) => {
    const [x, y, angle] = curve.sample(t)
    return [x - offset * Math.sin(angle), y + offset * Math.cos(angle)].map(
      (x) => Math.round(x * 100) / 100,
    )
  }
  for (let i = 0; i <= count; i++) {
    const at = (i / count) * length
    while (idx < steps && dist[idx] < at) idx++
    const t = (idx - 1 + (at - dist[idx - 1]) / (dist[idx] - dist[idx - 1] || 1)) / steps
    if (type === 'membrane') {
      const [x, y] = point(t, 0)
      const angle = (curve.sample(t)[2] * 180) / Math.PI
      const lipid = path('M-.65 -3.4V-.45M.65 -3.4V-.45', 'none', color, 0.48) + cir(0, -4.7, 1.3, color)
      result += group(
        'translate(' + x + ' ' + y + ') rotate(' + angle + ') scale(' + stroke + ')',
        lipid + group('rotate(180)', lipid),
      )
    } else {
      const d = Math.sin((i * Math.PI) / 7) * 4.2 * stroke
      const a = point(t, d),
        b = point(t, -d)
      first += (i ? 'L' : 'M') + a.join(' ')
      second += (i ? 'L' : 'M') + b.join(' ')
      if (i % 2 === 0)
        result += path('M' + a.join(' ') + 'L' + b.join(' '), 'none', '#91b7ce', stroke * 0.55)
    }
  }
  if (type === 'helix')
    result += path(first, 'none', color, stroke) + path(second, 'none', '#279eaa', stroke)
  return result
}
function vectorDrawing(v) {
  const line = v.boundary ? 0 : v.outline
  const contour = v.boundary
    ? '<path d="' +
      esc(v.boundary) +
      '" fill="' +
      esc(v.layers.at(-1)[0]) +
      '" stroke="' +
      esc(v.ink) +
      '" stroke-width="' +
      v.outline * 2 +
      '"/>'
    : ''
  return (
    '<g stroke-linecap="round" stroke-linejoin="round" fill-rule="evenodd">' +
    contour +
    v.layers
      .map(
        ([fill, d]) =>
          '<path d="' +
          esc(d) +
          '" fill="' +
          esc(fill) +
          '" stroke="' +
          esc(line ? v.ink : fill) +
          '" stroke-width="' +
          (line || 0.75) +
          '"/>',
      )
      .join('') +
    '</g>'
  )
}
function traceDrawing(trace) {
  return (
    '<g fill="none" stroke-linecap="round" stroke-width="' +
    trace.width +
    '">' +
    trace.segments
      .map(
        ([color, x, y, ...p]) =>
          '<path stroke="' + color + '" d="M' + x + ' ' + y + 'C' + p.join(' ') + '"/>',
      )
      .join('') +
    '</g>'
  )
}
// Runs cover UTF-16 offsets, matching DOM selection offsets. Store only numeric
// emphasis flags, never HTML or the clipboard's markup.
function baseFlags(o) {
  return (o.bold ? 1 : 0) | (o.italic ? 2 : 0) | (o.underline ? 4 : 0)
}
function textPieces(o) {
  return o.runs?.length ? o.runs : [[0, o.text.length, baseFlags(o)]]
}
function drawTextBox(o) {
  const align = o.align || 'middle',
    x = align === 'start' ? 0 : align === 'end' ? o.w : o.w / 2
  const lines = [[]],
    soft = new Set(o.wraps || [])
  for (const [a, b, style] of textPieces(o)) {
    let chunk = ''
    const flush = () => {
      if (chunk) lines.at(-1).push([chunk, style])
      chunk = ''
    }
    for (let i = a; i < b; i++) {
      if (o.text[i] === '\n') {
        flush()
        lines.push([])
        continue
      }
      if (soft.has(i)) {
        flush()
        lines.push([])
      }
      chunk += o.text[i]
    }
    flush()
  }
  const pitch = o.fs * (o.leading || 1.25)
  const y = (o.h - (lines.length - 1) * pitch) / 2 + o.fs * 0.345
  const family = esc(o.family || 'Arial')
  return lines
    .map((row, i) => {
      const content = row
        .map(([t, f]) => {
          const shift = f & 8 ? 'super' : f & 16 ? 'sub' : 'baseline'
          return (
            '<tspan font-weight="' +
            (f & 1 ? 700 : 400) +
            '" font-style="' +
            (f & 2 ? 'italic' : 'normal') +
            '"' +
            (f & 4 ? ' text-decoration="underline"' : '') +
            (f & 24 ? ' baseline-shift="' + shift + '" font-size="' + o.fs * 0.7 + '"' : '') +
            '>' +
            esc(t) +
            '</tspan>'
          )
        })
        .join('')
      return (
        '<text xml:space="preserve" x="' +
        x +
        '" y="' +
        (y + i * pitch) +
        '" text-anchor="' +
        align +
        '" fill="' +
        o.color +
        '" font-family="' +
        family +
        ',sans-serif" font-size="' +
        o.fs +
        '">' +
        content +
        '</text>'
      )
    })
    .join('')
}
let shapeSerial = 0
function cropContour(mask, w, h) {
  const type = mask.shape
  if (type === 'oval')
    return '<ellipse cx="' + w / 2 + '" cy="' + h / 2 + '" rx="' + w / 2 + '" ry="' + h / 2 + '"/>'
  const poly =
    type === 'polygon'
      ? mask.points
      : type === 'hex'
        ? [
            [0.25, 0],
            [0.75, 0],
            [1, 0.5],
            [0.75, 1],
            [0.25, 1],
            [0, 0.5],
          ]
        : type === 'diamond'
          ? [
              [0.5, 0],
              [1, 0.5],
              [0.5, 1],
              [0, 0.5],
            ]
          : null
  if (poly) return '<polygon points="' + poly.map(([x, y]) => x * w + ',' + y * h).join(' ') + '"/>'
  return (
    '<rect width="' +
    w +
    '" height="' +
    h +
    '" rx="' +
    (type === 'round' ? Math.min(w, h) * 0.18 : 0) +
    '"/>'
  )
}
function cropDrawing(body, o) {
  const { w, h, crop: m } = o,
    token = 'crop' + ++shapeSerial
  return (
    '<defs><clipPath id="' +
    token +
    '">' +
    cropContour(m, w, h) +
    '</clipPath></defs><g clip-path="url(#' +
    token +
    ')">' +
    group(
      'translate(' + (-m.x * w) / m.w + ' ' + (-m.y * h) / m.h + ') scale(' + 1 / m.w + ' ' + 1 / m.h + ')',
      body,
    ) +
    '</g>'
  )
}
// A brush stores only the icon reference and normalized anchors. Arc-length
// sampling keeps repeats evenly spaced on straight, curved and closed paths.
function strandGeometry(o) {
  const points = o.points.map(([x, y]) => [x * o.w, y * o.h]),
    n = points.length,
    closed = o.closed
  const at = (i) => points[closed ? (i + n) % n : Math.min(n - 1, Math.max(0, i))]
  const samples = [{ x: points[0][0], y: points[0][1], d: 0 }],
    mids = []
  let length = 0
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = at(i - 1),
      b = at(i),
      c = at(i + 1),
      d = at(i + 2)
    const steps = o.smooth === false ? 2 : 24
    for (let j = 1; j <= steps; j++) {
      const t = j / steps,
        q = t * t,
        r = q * t
      const [x, y] = [0, 1].map((k) =>
        o.smooth === false
          ? b[k] + (c[k] - b[k]) * t
          : 0.5 *
            (2 * b[k] +
              (c[k] - a[k]) * t +
              (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * q +
              (3 * b[k] - a[k] - 3 * c[k] + d[k]) * r),
      )
      const prev = samples.at(-1)
      length += Math.hypot(x - prev.x, y - prev.y)
      samples.push({ x, y, d: length })
      if (j === steps / 2) mids.push([x, y])
    }
  }
  const trace = 'M' + samples.map((p) => p.x.toFixed(2) + ' ' + p.y.toFixed(2)).join('L')
  const source = byId[o.key],
    unit = o.unit || 32,
    ratio = (source.w || 1) / (source.h || 1)
  const w = unit * Math.min(1, ratio),
    h = unit * Math.min(1, 1 / ratio)
  const count = Math.max(closed ? 3 : 1, Math.min(240, Math.round(length / Math.max(1, w * o.spacing))))
  let index = 1
  const stamps = []
  for (let i = 0; i < count + (closed ? 0 : 1); i++) {
    const distance = (i / count) * length
    while (index < samples.length - 1 && samples[index].d < distance) index++
    const prev = samples[index - 1],
      next = samples[index],
      f = (distance - prev.d) / (next.d - prev.d || 1)
    const angle =
      (o.follow === false ? 0 : (Math.atan2(next.y - prev.y, next.x - prev.x) * 180) / Math.PI) +
      (o.offset || 0)
    stamps.push({ x: prev.x + f * (next.x - prev.x), y: prev.y + f * (next.y - prev.y), angle })
  }
  return { points, mids, trace, stamps, w, h }
}
// An instance keeps only edits keyed by the original drawing order. The source
// stays in the catalog. Only bundled drawings and validated traces pass here.
function partSource(o) {
  if (o.key) {
    const uri = art[o.key]
    return uri ? decodeURIComponent(uri.slice(uri.indexOf(',') + 1)) : ''
  }
  const w = o.vector?.w || 256,
    h = o.vector?.h || 256
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    w +
    '" height="' +
    h +
    '" viewBox="0 0 ' +
    w +
    ' ' +
    h +
    '">' +
    (o.vector ? vectorDrawing(o.vector) : traceDrawing(o.trace)) +
    '</svg>'
  )
}
function paintRamp(p, id) {
  const radial = p.ramp === 'radial',
    tag = radial ? 'radialGradient' : 'linearGradient'
  return (
    '<' +
    tag +
    ' id="' +
    id +
    '" ' +
    (radial ? 'cx=".38" cy=".32" r=".7"' : 'gradientTransform="rotate(' + (p.angle || 0) + ' .5 .5)"') +
    '><stop stop-color="' +
    p.fill +
    '"/><stop offset="1" stop-color="' +
    p.end +
    '"/></' +
    tag +
    '>'
  )
}
// Mix source RGB with a tinted luminance ramp and preserve source alpha.
function tintFilter(p, id) {
  const t = (p.strength ?? 75) / 100,
    rgb = p.tint
      .slice(1)
      .match(/../g)
      .map((h) => parseInt(h, 16) / 255)
  const matrix = rgb.flatMap((v, i) =>
    [0.2126, 0.7152, 0.0722]
      .map((c, j) => c * t * 0.76 + (i === j ? 1 - t : 0))
      .concat(0, t * (v - 0.5) * 0.8),
  )
  return (
    '<filter id="' +
    id +
    '-t" color-interpolation-filters="sRGB" x="-50%" y="-50%" width="200%" height="200%"><feColorMatrix type="matrix" values="' +
    matrix.concat(0, 0, 0, 1, 0).join(' ') +
    '"/></filter>'
  )
}
function partStyle(p, id) {
  let css = ''
  const set = (k, v) => {
    css += k + ':' + v + '!important;'
  }
  if (p.hidden) set('display', 'none')
  if (p.fill) set('fill', p.ramp ? 'url(#' + id + ')' : p.fill)
  if (p.stroke) set('stroke', p.stroke)
  if (p.weight != null) set('stroke-width', p.weight)
  if (p.opacity != null) set('opacity', p.opacity)
  if (p.dash) set('stroke-dasharray', p.dash === 'solid' ? 'none' : p.dash === 'dots' ? '1 4' : '7 4')
  if (p.tint || p.shade || p.saturation != null)
    set(
      'filter',
      (p.tint ? 'url(#' + id + '-t) ' : '') +
        'brightness(' +
        (100 + (p.shade || 0)) +
        '%) saturate(' +
        (p.saturation ?? 100) +
        '%)',
    )
  return css
}
function partMarkup(source, edits, inspect = false) {
  let slot = 0,
    skip = 0,
    defs = ''
  const body = source.replace(
    /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<(\/?)([\w:.-]+)\b(?:[^>"']|"[^"]*"|'[^']*')*>/g,
    (tag, close, name) => {
      if (!name) return tag
      if (/^(defs|mask|pattern|clipPath|marker|symbol|metadata|style|filter)$/i.test(name)) {
        if (close) skip--
        else if (!tag.endsWith('/>')) skip++
        return tag
      }
      if (skip || close || !/^(circle|ellipse|path|rect|line|polygon|polyline|text|image|use)$/.test(name))
        return tag
      const index = slot++,
        p = edits?.[index]
      if (!p && !inspect) return tag
      let attrs = inspect ? ' data-slot="' + index + '"' : ''
      if (p) {
        const id = 'cf-paint-' + index
        if (p.ramp) defs += paintRamp(p, id)
        if (p.tint) defs += tintFilter(p, id)
        if (p.d && name === 'path')
          tag = tag.replace(/\sd\s*=\s*(?:"[^"]*"|'[^']*')/, () => ' d="' + esc(p.d) + '"')
        if (p.name) attrs += ' data-cf-name="' + esc(p.name) + '"'
        if (p.matrix) {
          const m = 'matrix(' + p.matrix.join(' ') + ') '
          if (/\stransform\s*=/.test(tag)) tag = tag.replace(/(\stransform\s*=\s*["'])/, '$1' + m)
          else attrs += ' transform="' + m + '"'
        }
        const style = partStyle(p, id)
        if (style) {
          if (/\sstyle\s*=/.test(tag))
            tag = tag.replace(/(\sstyle\s*=\s*)(["'])(.*?)\2/s, (_, k, q, v) => k + q + v + ';' + style + q)
          else attrs += ' style="' + style + '"'
        }
      }
      return tag.replace(/^<[\w:.-]+/, (prefix) => prefix + attrs)
    },
  )
  return defs ? body.replace(/<svg\b[^>]*>/, (s) => s + '<defs>' + defs + '</defs>') : body
}
function partURI(o) {
  if (!o.parts || (!o.vector && !o.trace && !art[o.key])) return o.src || art[o.key] || ''
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(partMarkup(partSource(o), o.parts))
}
const layerBlends = [
  'normal',
  'multiply',
  'screen',
  'overlay',
  'darken',
  'lighten',
  'color-dodge',
  'color-burn',
  'hard-light',
  'soft-light',
  'difference',
  'exclusion',
  'hue',
  'saturation',
  'color',
  'luminosity',
]
function layerStyle(o) {
  const filters = []
  if (o.blur) filters.push('blur(' + o.blur + 'px)')
  if (o.shadow) {
    const s = o.shadow
    filters.push(
      'drop-shadow(' +
        s.x +
        'px ' +
        s.y +
        'px ' +
        s.blur +
        'px ' +
        s.color +
        Math.round(s.opacity * 255)
          .toString(16)
          .padStart(2, '0') +
        ')',
    )
  }
  const css =
    (o.blend ? 'mix-blend-mode:' + o.blend + ';' : '') +
    (filters.length ? 'filter:' + filters.join(' ') + ';' : '')
  return css ? 'style="' + esc(css) + '" ' : ''
}

function drawStrand(o, edit) {
  const { stamps, w, h, trace } = strandGeometry(o),
    token = 'stamp' + ++shapeSerial
  const img =
    '<image id="' +
    token +
    '" x="' +
    -w / 2 +
    '" y="' +
    -h / 2 +
    '" width="' +
    w +
    '" height="' +
    h +
    '" preserveAspectRatio="none" href="' +
    esc(partURI(o)) +
    '"/>'
  const uses = stamps
    .map(
      (p) =>
        '<use href="#' +
        token +
        '" transform="translate(' +
        p.x +
        ' ' +
        p.y +
        ') rotate(' +
        p.angle +
        ')' +
        (o.flipY ? ' scale(1 -1)' : '') +
        '"/>',
    )
    .join('')
  return (
    '<defs>' +
    img +
    '</defs>' +
    (o.hue ? '<g style="filter:hue-rotate(' + o.hue + 'deg)">' + uses + '</g>' : uses) +
    (edit ? path(trace, 'none', 'transparent', Math.max(14, h)) : '')
  )
}
// Axis positions use the numeric x column, including irregular spacing.
function chartDrawing(c) {
  const { type, title, y, headers, rows, palette } = c
  const colors = {
    ocean: ['#2567bf', '#e66b52', '#239582', '#9351b1'],
    forest: ['#087f71', '#d18324', '#5376cc', '#b15377'],
    violet: ['#6d4ad2', '#139b96', '#d25875', '#b39224'],
    ember: ['#c85434', '#355fac', '#2e967d', '#934eab'],
  }[palette]
  const ink = '#283b5a',
    muted = '#536987'
  const fmt = (n) =>
    n === 0
      ? '0'
      : Math.abs(n) < 0.001 || Math.abs(n) >= 10000
        ? n.toExponential(1)
        : String(+n.toPrecision(4))
  const label = (x, y, s, size = 14, anchor = 'middle', color = muted, bold = false, max = 180) =>
    '<text x="' +
    x +
    '" y="' +
    y +
    '" text-anchor="' +
    anchor +
    '" font-size="' +
    Math.min(size, max / Math.max(1, String(s).length * 0.59)) +
    '" font-weight="' +
    (bold ? 650 : 400) +
    '" font-family="Arial, sans-serif" fill="' +
    color +
    '">' +
    esc(s) +
    '</text>'
  const rule = (x, y, u, v, col = '#d8e1ee', w = 1) =>
    path('M' + x + ' ' + y + 'L' + u + ' ' + v, 'none', col, w)
  const block = (x, y, w, h, fill) =>
    '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + fill + '" rx="2"/>'
  let b = label(320, 32, title, 23, 'middle', ink, true, 590)
  const values = rows.flatMap((r) => r.slice(1)),
    low = Math.min(...values),
    high = Math.max(...values)
  const m = headers.length - 1
  if (type === 'matrix') {
    const dx = 450 / m,
      dy = 288 / rows.length
    b += label(100, 63, headers[0], 14, 'end', ink, true, 86)
    headers
      .slice(1)
      .forEach((v, i) => (b += label(110 + dx * (i + 0.5), 63, v, 15, 'middle', ink, true, dx - 3)))
    rows.forEach(([key, ...r], i) => {
      b += label(100, 76 + dy * (i + 0.5) + 5, key, 15, 'end', ink, true, 88)
      r.forEach((v, j) => {
        const a = high === low ? 0.6 : 0.06 + (0.94 * (v - low)) / (high - low),
          x = 110 + j * dx,
          y = 76 + i * dy
        b +=
          block(
            x,
            y,
            dx - 2,
            dy - 2,
            colors[0].replace(/[a-f0-9]{2}/gi, (hex) =>
              Math.round(255 + (parseInt(hex, 16) - 255) * a)
                .toString(16)
                .padStart(2, '0'),
            ),
          ) +
          label(
            x + dx / 2,
            y + dy / 2 + 5,
            fmt(v),
            Math.min(19, dy * 0.54),
            'middle',
            a > 0.68 ? 'white' : ink,
            true,
            dx - 5,
          )
      })
    })
    return b + label(335, 389, y, 15, 'middle', muted, false, 460)
  }
  const bar = type === 'bar',
    origin = bar ? Math.min(0, low) : low,
    top = bar ? Math.max(high, 0) : high
  const scaleTicks = (lo, hi, n) => {
    if (lo === hi) {
      const d = Math.max(1, Math.abs(lo) * 0.05)
      lo -= d
      hi += d
    }
    const raw = (hi - lo) / n,
      unit = 10 ** Math.floor(Math.log10(raw))
    const step = ([1, 2, 2.5, 5, 10].find((v) => v * unit >= raw) || 10) * unit
    if (!Number.isFinite(step) || step <= 0) throw Error('Use a wider numeric range.')
    const start = Math.floor(lo / step),
      end = Math.ceil(hi / step)
    return Array.from(
      { length: Math.min(12, end - start + 1) },
      (_, i) => +(step * (start + i)).toPrecision(14),
    )
  }
  const yt = scaleTicks(origin, top, 6),
    min = yt[0],
    max = yt.at(-1)
  const xs = rows.map((r) => r[0]),
    x0 = bar ? 0 : Math.min(...xs),
    x1 = bar ? rows.length : Math.max(...xs)
  const X = (v) => (x0 === x1 ? 350 : 84 + (524 * (v - x0)) / (x1 - x0)),
    Y = (v) => 331 - (245 * (v - min)) / (max - min)
  b +=
    group('translate(17 209) rotate(-90)', label(0, 0, y, 15, 'middle', ink, true, 224)) +
    label(346, 389, headers[0], 16, 'middle', ink, true, 502)
  headers.slice(1).forEach((key, i) => {
    const w = Math.min(192, 540 / m),
      x = 320 - (m * w) / 2 + w * i
    b += block(x, 51, 13, 13, colors[i]) + label(x + 20, 63, key, 14, 'start', ink, false, w - 26)
  })
  for (const v of yt) {
    b += rule(84, Y(v), 608, Y(v)) + label(77, Y(v) + 4, fmt(v), 13, 'end', muted, false, 49)
  }
  b += rule(84, 86, 84, 331, muted, 1.3) + rule(84, 331, 608, 331, muted, 1.3)
  if (bar) {
    b += rule(84, Y(0), 608, Y(0), muted)
    const span = 524 / rows.length,
      bw = (span * 0.78) / m
    rows.forEach(([key, ...r], i) => {
      const cx = X(i + 0.5)
      b += label(cx, 351, key, 14, 'middle', muted, false, span - 3)
      r.forEach(
        (v, j) =>
          (b += block(
            cx - (bw * m) / 2 + j * bw,
            Math.min(Y(v), Y(0)),
            bw * 0.94,
            Math.abs(Y(v) - Y(0)),
            colors[j],
          )),
      )
    })
  } else {
    const distinct = [...new Set(xs)].sort((a, b) => a - b)
    const ticks =
      distinct.length <= 9 && distinct.every((x, i) => !i || x - distinct[i - 1] >= (x1 - x0) * 0.1)
        ? distinct
        : scaleTicks(x0, x1, 7).filter((x) => x >= x0 && x <= x1)
    for (const v of ticks) {
      b += label(X(v), 351, fmt(v), 13)
    }
    for (let j = 1; j <= m; j++) {
      const pts = rows.map((r) => [X(r[0]), Y(r[j])])
      if (type === 'line') b += path('M' + pts.map((p) => p.join(' ')).join('L'), 'none', colors[j - 1], 3)
      if (type === 'scatter' || pts.length <= 40)
        b += pts
          .map(([u, v]) => cir(u, v, type === 'scatter' ? 4.5 : 4, colors[j - 1], '#ffffff', 1.1))
          .join('')
    }
  }
  return b
}

function svgThing(o, edit) {
  if (o.hidden) return ''
  const { w, h, color: c, weight: sw = 3 } = o
  let b = ''
  if (o.kind === 'icon' || o.kind === 'image') {
    // Stretch the whole SVG viewport, including artwork with its own viewBox ratio.
    const intrinsic = o.key && typeof byId !== 'undefined' ? byId[o.key] : null
    const iw = intrinsic?.w || (o.parts ? o.vector?.w || 256 : w),
      ih = intrinsic?.h || (o.parts ? o.vector?.h || 256 : h)
    b =
      '<image preserveAspectRatio="none" ' +
      (o.hue ? 'style="filter:hue-rotate(' + o.hue + 'deg)" ' : '') +
      'width="' +
      iw +
      '" height="' +
      ih +
      '" href="' +
      esc(partURI(o)) +
      '"/>'
    if ((intrinsic || o.parts) && iw && ih) b = group('scale(' + w / iw + ' ' + h / ih + ')', b)
  }
  if (o.vector && !o.parts)
    b = group('scale(' + w / o.vector.w + ' ' + h / o.vector.h + ')', vectorDrawing(o.vector))
  if (o.trace && !o.parts) b = group('scale(' + w / 256 + ' ' + h / 256 + ')', traceDrawing(o.trace))
  if (o.flip && (o.key || o.src)) b = group('translate(' + w + ' 0) scale(-1 1)', b)
  if (o.flipY && (o.key || o.src)) b = group('translate(0 ' + h + ') scale(1 -1)', b)
  if (o.crop) b = cropDrawing(b, o)
  if (o.kind === 'strand') b = drawStrand(o, edit)
  if (o.skew)
    b = group('translate(' + (-Math.tan((o.skew * Math.PI) / 180) * h) / 2 + ' 0) skewX(' + o.skew + ')', b)
  if (o.kind === 'chart') b = group('scale(' + w / 640 + ' ' + h / 400 + ')', chartDrawing(o.chart))
  if (o.kind === 'text') b = drawTextBox(o)
  const rampID = o.gradient ? 'cf-gradient-' + ++shapeSerial : ''
  const appearance =
    ' fill="' +
    (o.noFill ? 'none' : o.gradient ? 'url(#' + rampID + ')' : c) +
    '" stroke="' +
    (o.stroke || 'none') +
    '" stroke-width="' +
    sw +
    '"'
  if (o.kind === 'path')
    b =
      '<path transform="scale(' +
      w +
      ' ' +
      h +
      ') matrix(' +
      o.matrix.join(' ') +
      ')" d="' +
      esc(o.d) +
      '" fill-rule="' +
      (o.evenOdd ? 'evenodd' : 'nonzero') +
      '" stroke-linecap="' +
      (o.cap || 'butt') +
      '" stroke-linejoin="' +
      (o.join || 'miter') +
      '"' +
      (o.dashes ? ' stroke-dasharray="' + o.dashes.join(' ') + '"' : '') +
      appearance +
      '/>'
  if (o.kind === 'ellipse')
    b =
      '<ellipse cx="' +
      w / 2 +
      '" cy="' +
      h / 2 +
      '" rx="' +
      w / 2 +
      '" ry="' +
      h / 2 +
      '"' +
      appearance +
      '/>'
  if (o.kind === 'rect')
    b = '<rect width="' + w + '" height="' + h + '" rx="' + (o.radius ?? 6) + '"' + appearance + '/>'
  if (['arrow', 'line', 'leader'].includes(o.kind)) {
    let x = o.rx ? w : 0,
      y = o.ry ? h : 0,
      u = w - x,
      v = h - y,
      l = Math.hypot(w, h),
      a = (Math.atan2(v - y, u - x) * 180) / Math.PI
    const curve = (o.bend || 0) * l,
      angle = (Math.atan2(2 * curve, l) * 180) / Math.PI
    const trace = o.brush ? brushCurve(o).trace : 'M0 0Q' + l / 2 + ' ' + curve + ' ' + l + ' 0'
    const tip =
      o.tip === 'bar'
        ? path('M0 ' + -sw * 3 + 'V' + sw * 3, 'none', c, sw)
        : o.tip === 'open'
          ? path('M' + -sw * 4 + ' ' + -sw * 2 + 'L0 0L' + -sw * 4 + ' ' + sw * 2, 'none', c, sw)
          : path('M0 0l-' + sw * 5 + ' -' + sw * 2.35 + 'v' + sw * 4.7 + 'Z', c)
    b = group(
      'translate(' + x + ' ' + y + ') rotate(' + a + ')',
      (o.brush ? brushPath(o, sw, c) : path(trace, 'none', c, sw)) +
        (o.kind === 'arrow'
          ? group('translate(' + l + ' 0) rotate(' + -angle + ')', tip) +
            (o.tip === 'double' ? group('rotate(' + (180 + angle) + ')', tip) : '')
          : o.kind === 'leader'
            ? cir(l, 0, 4, c)
            : '') +
        (edit ? path(trace, 'none', 'transparent', Math.max(14, o.brush ? sw * 10 : sw)) : ''),
    )
  }
  if (o.dashed) b = b.replace('<path ', '<path stroke-dasharray="' + sw * 3 + ' ' + sw * 2 + '" ')
  if (o.gradient) b = '<defs>' + paintRamp(o.gradient, rampID) + '</defs>' + b
  const hit =
    edit && !['line', 'leader', 'arrow', 'strand'].includes(o.kind)
      ? '<rect class="hit" width="' + w + '" height="' + h + '"/>'
      : ''
  return (
    '<g transform="translate(' +
    o.x +
    ' ' +
    o.y +
    ') rotate(' +
    o.rot +
    ' ' +
    w / 2 +
    ' ' +
    h / 2 +
    ')" ' +
    (edit ? (o.locked ? 'pointer-events="none" ' : 'class="obj" data-id="' + o.id + '" ') : '') +
    layerStyle(o) +
    'opacity="' +
    o.opacity +
    '">' +
    b +
    hit +
    '</g>'
  )
}
function svgDoc(d, edit = false, transparent = false) {
  const gesture = edit && typeof strokeGesture !== 'undefined' ? strokeGesture : null
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    d.w +
    '" height="' +
    d.h +
    '" viewBox="0 0 ' +
    d.w +
    ' ' +
    d.h +
    '">' +
    (!edit && !transparent ? '<rect width="100%" height="100%" fill="white"/>' : '') +
    d.things
      .map((o) => svgThing(gesture?.target === o && gesture.preview ? gesture.preview : o, edit))
      .join('') +
    (gesture?.preview && !gesture.target ? svgThing(gesture.preview, true) : '') +
    (edit ? handles() : '') +
    '</svg>'
  )
}

function credit(o) {
  if (o?.reactome)
    return (
      o.name +
      ' · ' +
      o.author +
      ' · Reactome (' +
      o.reactome +
      '), CSHL, OICR and EBI · https://reactome.org/icon-lib · https://github.com/reactome/reactome_illustrations/blob/main/icons/' +
      o.reactome +
      '.svg · CC BY 4.0 https://creativecommons.org/licenses/by/4.0/ · scaled for the figure, may be cropped, repeated, rotated, flipped or recolored.'
    )
  if (o?.health)
    return (
      o.name +
      ' · Health Icons (CC0), recolored · https://healthicons.org/ · https://creativecommons.org/publicdomain/zero/1.0/'
    )
  if (o?.pdb)
    return (
      o.name +
      ' · Cellfolio schematic of protein Cα traces, from PDB ' +
      o.pdb +
      ' (CC0). Selected chains, domains or complexes may be shown. Original structure and citation at https://www.rcsb.org/structure/' +
      o.pdb
    )
  if (!o?.path) return 'Cellfolio original artwork'
  const link =
    o.license === 'cc-0'
      ? 'https://creativecommons.org/publicdomain/zero/1.0/'
      : 'https://creativecommons.org/licenses/by/' + o.license.slice(-3) + '/'
  return (
    o.name +
    ' by ' +
    o.author +
    ' ' +
    (authors[o.author] || '') +
    ' · ' +
    o.license.toUpperCase() +
    ' ' +
    link +
    ' · via Bioicons https://github.com/duerrsimon/bioicons/blob/main/static/icons/' +
    o.path.split('/').map(encodeURIComponent).join('/') +
    ' · placed in figure, may be cropped, repeated, scaled, rotated or edited by layer, color or opacity.'
  )
}
function credits(figure = doc) {
  return (
    [
      ...(figure.importCredit ? [figure.importCredit] : []),
      ...new Set(
        figure.things
          .filter((o) => o.key || o.iconName)
          .map((o) =>
            o.key
              ? credit(byId[o.key])
              : o.iconName +
                (o.pdbCode
                  ? ' · Cellfolio Cα trace from https://www.rcsb.org/structure/' +
                    o.pdbCode +
                    ' (CC0), first model, selected chains.'
                  : o.trace
                    ? ' · Cα trace from user-provided coordinates.'
                    : ' · User-supplied image. Check source permissions.'),
          ),
      ),
    ].join('\n\n') || 'No library icons in this figure.'
  )
}

function exportSvg(figure, transparent = false) {
  return svgDoc(figure, false, transparent).replace(
    '</svg>',
    () => '<desc>' + esc(credits(figure)) + '</desc></svg>',
  )
}
