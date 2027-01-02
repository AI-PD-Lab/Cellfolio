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
    if (o.drawProgress != null && i / count > o.drawProgress) break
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
function vectorDrawing(v, prefix) {
  if (v.paths) return VectorArtwork.markup(v, prefix)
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
      .map(([fill, d], i) => {
        const path = (data) =>
          '<path d="' +
          esc(data) +
          '" fill="' +
          esc(fill) +
          '" stroke="' +
          esc(line ? v.ink : fill) +
          '" stroke-width="' +
          (line || 0.75) +
          '"/>'
        if (!v.regions) return path(d)
        const name = (fill === 'none' ? 'Line ' : 'Color ') + (i + 1)
        return '<g data-name="' + name + '">' + IconTrace.paths(v, i).map(path).join('') + '</g>'
      })
      .join('') +
    '</g>'
  )
}
function traceDrawing(trace) {
  if (trace.illustration) return ProteinArt.markup(trace)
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
function drawTextBox(o, pick) {
  if(o.typeset)return TypeLayout.draw(o,'cf-type-'+ ++shapeSerial, pick)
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
        '"' +
        (o.tracking ? ' letter-spacing="' + o.fs * o.tracking + '"' : '') +
        '>' +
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
function strandGeometry(o) {
  return BrushPattern.plan(o, byId[o.key])
}
// An instance keeps only edits keyed by the original drawing order. The source
// stays in the catalog. Only bundled drawings and validated traces pass here.
function partSource(o, prefix) {
  if (o.chemical) return Chemistry.draw(o.chemical).svg
  if (o.key) {
    const uri = art[o.key]
    const original = o.illustration ? BioDesign.source(o.key,o.illustration) : uri ? decodeURIComponent(uri.slice(uri.indexOf(',') + 1)) : ''
    return o.inkMap ? ColorStyle.sourcePaints(original,o.inkMap) : original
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
    (o.vector ? vectorDrawing(o.vector, prefix) : traceDrawing(o.trace)) +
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
function partMarkup(source, edits, inspect = false, prefix = 'cf-paint-') {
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
        const id = prefix + index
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
  if (o.chemical) return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(partSource(o))
  if ((!o.artFrame && !o.parts && !o.inkMap && !o.illustration && !o.trace?.illustration && !o.vector?.paths) || (!o.vector && !o.trace && !art[o.key])) return o.src || art[o.key] || ''
  const source = partMarkup(partSource(o), o.parts)
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(o.artFrame ? ArtworkFrame.markup(source,o.artFrame) : source)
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

// A continuous schematic follows the same arc length parameterization as the
// motif brush. Indices always refer to the untrimmed drawing, even on bends.
function duplexGeometry(o, geometry = strandGeometry(o)) {
  return StrandDetails.geometry(o,geometry)
}
function drawDuplex(o, edit) {
  const g = strandGeometry(o),
    { spans, axis, side, length, half, n, details } = duplexGeometry(o, g),
    d = o.duplex
  const ink = [d.first, d.second],
    step = length / n,
    weight = Math.max(0.4, half * d.weight * 0.052)
  if (!length) return ''
  const palette = Object.fromEntries(Array.from('ATCG').map((base, i) => [base, d.bases[i]]))
  const mate = { A: 'T', T: 'A', C: 'G', G: 'C' }
  const fmt = (v) => +v.toFixed(3)
  const text = (x, y, t, c, size) =>
    '<text x="' +
    fmt(x) +
    '" y="' +
    fmt(y) +
    '" font-size="' +
    fmt(size) +
    '" fill="' +
    c +
    '" font-family="Arial, sans-serif" font-weight="700" text-anchor="middle">' +
    t +
    '</text>'
  const line = (a, b, c, w) => path('M' + a.map(fmt).join(' ') + 'L' + b.map(fmt).join(' '), 'none', c, w)
  const top = [],
    bottom = [],
    rails = [[], []],
    marks = [],
    labels = [],
    beads = []
  const count = d.single ? 1 : 2
  const to = n * (o.drawProgress ?? 1)
  for (let i = 0; i < n && i + 0.5 <= to; i++) {
    const t = (i + 0.5) / n,
      a = axis(t),
      p = side(0, t),
      q = side(1, t)
    const letter = d.sequence?.[i] || 'ATGCCATGTA'[i % 10]
    const present = spans.map(([l, r], s) => s < count && i >= l && i < r)
    const paired = present.every(Boolean)
    const gap = Math.min(step * 0.1, half * 0.1)
    const bw = Math.min(half * 0.73, step * 0.76)
    for (let s = 0; s < count; s++) {
      if (!present[s]) continue
      const base = s ? mate[letter] : letter,
        sign = (s ? 1 : -1) * (o.flipY ? -1 : 1)
      const v = details?.[s][i] || {}
      if (v.mark === 'none') continue
      const col = v.color || (d.colors ? palette[base] : ink[s])
      const uv = s ? q : p
      const lift = v.lift || 0
      if (d.look === 'twist' && !v.mark) {
        const fraction = 1 - (0.92 * (v.span ?? 1)) / (1 + lift)
        const end = [a.x + (uv[0] - a.x) * fraction, a.y + (uv[1] - a.y) * fraction]
        marks.push(line(uv, end, col, Math.min(step * 0.44, half * 0.25) * (v.width ?? 1)))
      } else {
        let ang = (a.angle * 180) / Math.PI
        if (ang > 90 || ang < -90) ang += 180
        const twist =
          d.look === 'twist'
            ? Math.cos(2 * Math.PI * ((d.phase || 0) + t * (d.turns ?? Math.max(1, Math.round(n / 10)))))
            : 1
        const dir = sign * (Math.cos(a.angle) < 0 ? -1 : 1) * (twist < 0 ? -1 : 1)
        const distance = half * (1 + lift) * Math.abs(twist)
        const wide =
          (v.mark === 'rung' || (!v.mark && d.look === 'rungs') ? Math.min(weight * 0.8, bw) : bw) *
          (v.width ?? 1)
        const h = (half - (paired ? gap : gap * 2)) * (v.span ?? 1) * Math.abs(twist)
        if (h < 0.001) continue
        const radius =
          v.mark === 'block' || (!v.mark && d.look === 'tiles') ? 0 : Math.min(wide * 0.24, h * 0.35)
        let shape =
          (v.mark && StrandDetails.symbol(v.mark, 0, dir * distance, dir, wide, h, col, fmt)) ||
          '<rect x="' +
            fmt(-wide / 2) +
            '" y="' +
            fmt(dir < 0 ? -distance : distance - h) +
            '" width="' +
            fmt(wide) +
            '" height="' +
            fmt(h) +
            '" rx="' +
            fmt(radius) +
            '" fill="' +
            col +
            '"/>'
        if ((v.mark === 'letter' || (!v.mark && d.look === 'letters')) && wide > 1 && h > 0.6) {
          const [red, green, blue] = col
            .slice(1)
            .match(/../g)
            .map((v) => parseInt(v, 16))
          const contrast = red * 0.299 + green * 0.587 + blue * 0.114 > 155 ? '#1e2b40' : '#ffffff'
          shape += text(
            0,
            dir * (distance - h / 2) +
              (v.mark || v.width || v.span ? Math.min(wide * 0.24, h * 0.26) : wide * 0.24),
            base,
            v.ink || contrast,
            Math.min(wide * 0.74, h * 0.78),
          )
        }
        if (!v.mark && d.look === 'beads' && v.showRail !== false)
          beads.push(
            cir(
              uv[0],
              uv[1],
              Math.min(step * 0.35, half * 0.23),
              v.rail || ink[s],
              '#ffffff',
              Math.min(1, step * 0.04),
            ),
          )
        marks.push(group('translate(' + fmt(a.x) + ' ' + fmt(a.y) + ') rotate(' + fmt(ang) + ')', shape))
      }
    }
  }
  for (let s = 0; s < count; s++) {
    const [l, end] = spans[s]
    const r = Math.min(end, to)
    if (r <= l) continue
    if (details?.[s].some((v) => v.rail || v.weight || v.lift || v.showRail === false)) {
      StrandDetails.paintRails({
        o,
        s,
        l,
        r,
        to,
        n,
        side,
        row: details[s],
        ink: ink[s],
        weight,
        fmt,
        top,
        bottom,
      })
    } else {
      const turns = d.turns ?? Math.max(1, Math.round(n / 10))
      const samples = d.look === 'twist' ? Math.max(8, (turns * 24) / n) : 4
      const steps = Math.max(16, Math.ceil((r - l) * samples))
      for (let j = 0; j <= steps; j++) {
        const t = (l + ((r - l) * j) / steps) / n,
          p = side(s, t)
        rails[s].push((j ? 'L' : 'M') + p.map(fmt).join(' '))
      }
      bottom.push(
        '<g data-name="Strand ' +
          (s + 1) +
          '">' +
          path(rails[s].join('') + (o.closed && to === n ? 'Z' : ''), 'none', ink[s], weight) +
          '</g>',
      )
      if (d.look === 'twist') {
        // Crossings move with the chosen helix origin, including fractional turns.
        const offset = (d.phase ?? 0) * 2
        for (let j = Math.floor(offset); j < turns * 2 + offset; j++) {
          if (j % 2 !== s) continue
          const a = Math.max(l / n, (j + 0.23 - offset) / (turns * 2)),
            b = Math.min(r / n, (j + 0.77 - offset) / (turns * 2))
          if (a >= b) continue
          const segment = Array.from(
            { length: 25 },
            (_, k) =>
              (k ? 'L' : 'M') +
              side(s, a + ((b - a) * k) / 24)
                .map(fmt)
                .join(' '),
          ).join('')
          top.push(path(segment, 'none', '#ffffff', weight * 1.52) + path(segment, 'none', ink[s], weight))
        }
      }
    }
    if (!o.closed && d.labels)
      for (const [i, t] of [l / n, r / n].entries()) {
        if (i && r < end) continue
        const p = side(s, t),
          a = axis(t),
          dir = i ? 1 : -1,
          fs = Math.max(2, half * 0.56)
        labels.push(
          text(
            p[0] + Math.cos(a.angle) * dir * fs * 0.91,
            p[1] + Math.sin(a.angle) * dir * fs * 0.91 + fs * 0.34,
            s === i ? '5′' : '3′',
            details?.[s][i ? end - 1 : l]?.rail || ink[s],
            fs,
          ),
        )
      }
  }
  return (
    '<g stroke-linecap="round" stroke-linejoin="round"><g data-name="Base pairs">' +
    marks.join('') +
    '</g>' +
    bottom.join('') +
    top.join('') +
    beads.join('') +
    labels.join('') +
    (edit ? path(g.trace, 'none', 'transparent', half * 2.35) : '') +
    '</g>'
  )
}
function drawStrand(o, edit, view) {
  if(o.ribbon)return BioBrush.draw(o,edit)
  if (o.duplex) return drawDuplex(o, edit)
  const { stamps, w, h, trace, choices } = strandGeometry(o),
    token = 'stamp' + ++shapeSerial
  const img = o.motif ? choices.map((box,i)=>{
    const factor=o.unit/Math.max(box.w,box.h)
    const draw=box.things.map(v=>svgThing(v,false,view)).join('')
    return '<g id="'+token+'-'+i+'">'+group('scale('+factor+') translate('+(-box.x-box.w/2)+' '+(-box.y-box.h/2)+')',draw)+'</g>'
  }).join('') :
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
    .filter((p) => o.drawProgress == null || p.at <= o.drawProgress)
    .map(
      (p) =>
        '<use href="#' +
        token + (o.motif?'-'+p.variant:'') +
        '" transform="translate(' +
        p.x +
        ' ' +
        p.y +
        ') rotate(' +
        p.angle +
        ')' +
        (p.scale !== 1 ? ' scale(' + p.scale + ')' : '') +
        (p.flip ? ' scale(1 -1)' : '') +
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
const plotPalettes = {
  ocean: ['#2567bf', '#e66b52', '#239582', '#9351b1'],
  forest: ['#087f71', '#d18324', '#5376cc', '#b15377'],
  violet: ['#6d4ad2', '#139b96', '#d25875', '#b39224'],
  ember: ['#c85434', '#355fac', '#2e967d', '#934eab'],
}
function chartDrawing(c, drawProgress, frameCursor) {
  if (c.type === 'scientific') return ScientificDrawing.render(c, null, null, drawProgress, frameCursor)
  const { type, title, y, headers, rows, palette } = c
  const colors = c.colors || plotPalettes[palette],
    weight = c.thickness ?? 3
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
    Math.min((size * (c.fontSize ?? 14)) / 14, max / Math.max(1, String(s).length * 0.59)) +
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
          (c.values === false
            ? ''
            : label(
                x + dx / 2,
                y + dy / 2 + 5,
                fmt(v),
                Math.min(19, dy * 0.54),
                'middle',
                a > 0.68 ? 'white' : ink,
                true,
                dx - 5,
              ))
      })
    })
    return b + label(335, 389, y, 15, 'middle', muted, false, 460)
  }
  const dist = ['box', 'strip'].includes(type),
    paired = type === 'paired',
    category = dist || paired || ['bar', 'stacked', 'error'].includes(type)
  const limits =
    type === 'error'
      ? rows.flatMap(([, a, e]) => [a - e, a + e])
      : type === 'stacked'
        ? [0, ...rows.map(([, ...vs]) => vs.reduce((a, b) => a + b))]
        : type === 'bar'
          ? [0, low, high]
          : [low, high]
  const origin = c.yMin ?? Math.min(...limits),
    top = c.yMax ?? Math.max(...limits)
  const keys = dist
    ? [...new Set(rows.map((r) => r[0]))]
    : paired
      ? headers.slice(1)
      : rows.map((r) => r[0])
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
    min = c.yMin ?? yt[0],
    max = c.yMax ?? yt.at(-1)
  const xs = rows.map((r) => r[0]),
    x0 = category ? 0 : Math.min(...xs),
    x1 = category ? keys.length : Math.max(...xs)
  const X = (v) => (x0 === x1 ? 350 : 84 + (524 * (v - x0)) / (x1 - x0)),
    Y = (v) => 331 - (245 * (v - min)) / (max - min)
  b +=
    group('translate(17 209) rotate(-90)', label(0, 0, y, 15, 'middle', ink, true, 224)) +
    label(346, 389, paired ? '' : headers[0], 16, 'middle', ink, true, 502)
  const series = type === 'band' || type === 'error' ? 1 : m
  if (c.legend !== false && !dist && !paired)
    headers.slice(1, 1 + series).forEach((key, i) => {
      const w = Math.min(192, 540 / series),
        x = 320 - (series * w) / 2 + w * i
      b += block(x, 51, 13, 13, colors[i]) + label(x + 20, 63, key, 14, 'start', ink, false, w - 26)
    })
  for (const v of yt.filter((v) => v >= min && v <= max)) {
    b +=
      (c.grid === false ? '' : rule(84, Y(v), 608, Y(v))) +
      label(77, Y(v) + 4, fmt(v), 13, 'end', muted, false, 49)
  }
  b += rule(84, 86, 84, 331, muted, 1.3) + rule(84, 331, 608, 331, muted, 1.3)
  const dot = (x, v, col) => cir(x, Y(v), weight + 1.4, col, '#ffffff', 1.1)
  if (category) {
    const span = 524 / keys.length,
      cap = Math.min(13, span * 0.16)
    const whisker = (x, v, u, col) => {
      for (const h of [v, u]) b += rule(x - cap, Y(h), x + cap, Y(h), col, weight * 0.7)
      b += rule(x, Y(v), x, Y(u), col, weight * 0.7)
    }
    if (paired)
      rows.forEach(([, ...vs]) => {
        b += path(
          'M' + vs.map((v, i) => X(i + 0.5) + ' ' + Y(v)).join('L'),
          'none',
          '#a6b7cd',
          weight * 0.56,
        )
      })
    if (['bar', 'stacked'].includes(type)) b += rule(84, Y(0), 608, Y(0), muted)
    keys.forEach((key, i) => {
      const x = X(i + 0.5),
        col = colors[i % 4]
      b += label(x, 354, key, 14, 'middle', muted, false, span - 3)
      if (paired) {
        for (const row of rows) b += dot(x, row[i + 1], col)
      } else if (dist) {
        const vs = rows
          .filter((r) => r[0] === key)
          .map((r) => r[1])
          .sort((a, b) => a - b)
        const q = (f) => {
          const p = f * (vs.length - 1),
            k = Math.floor(p)
          return vs[k] + (vs[Math.ceil(p)] - vs[k]) * (p - k)
        }
        const a = q(0.25),
          mid = q(0.5),
          z = q(0.75),
          iqr = z - a
        const safe = vs.filter((v) => v >= a - 1.5 * iqr && v <= z + 1.5 * iqr)
        const w = Math.min(72, span * 0.56)
        if (type === 'box') {
          whisker(x, safe[0], safe.at(-1), col)
          b += path(
            'M' + (x - w / 2) + ' ' + Y(z) + 'h' + w + 'V' + Y(a) + 'h-' + w + 'Z',
            '#ffffff',
            col,
            weight,
          )
        }
        vs.forEach((v, j) => {
          if (type === 'strip' || c.dots !== false || v < safe[0] || v > safe.at(-1))
            b += dot(x + ((((j + 1) * 0.618034) % 1) - 0.5) * w * 0.77, v, col)
        })
        b += rule(x - w * 0.55, Y(mid), x + w * 0.55, Y(mid), ink, weight)
        if (c.values) b += label(x, Y(vs.at(-1)) - 10, fmt(mid), 13, 'middle', ink, true, span - 4)
      } else if (type === 'error') {
        const [, v, e] = rows[i]
        whisker(x, v - e, v + e, colors[0])
        b += dot(x, v, colors[0])
        if (c.values) b += label(x + cap + 5, Y(v) + 4, fmt(v), 13, 'start', ink, false, span * 0.3)
      } else {
        const stacked = type === 'stacked',
          bw = (span * 0.74) / (stacked ? 1 : m)
        let sum = 0
        rows[i].slice(1).forEach((v, j) => {
          const left = x - span * 0.37 + (stacked ? 0 : j * bw),
            end = sum + v
          b += block(left, Math.min(Y(end), Y(sum)), bw * 0.96, Math.abs(Y(end) - Y(sum)), colors[j])
          if (c.values && !stacked)
            b += label(
              left + bw * 0.48,
              Y(end) + (v < 0 ? 15 : -6),
              fmt(v),
              12,
              'middle',
              ink,
              false,
              bw - 2,
            )
          if (stacked) sum = end
        })
        if (c.values && stacked) b += label(x, Y(sum) - 7, fmt(sum))
      }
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
    if (type === 'band') {
      const pts = [
        ...rows.map((r) => [X(r[0]), Y(r[2])]),
        ...rows
          .slice()
          .reverse()
          .map((r) => [X(r[0]), Y(r[3])]),
      ]
      const tint = colors[0].replace(/[a-f0-9]{2}/gi, (h) =>
        Math.round(204 + parseInt(h, 16) * 0.2).toString(16),
      )
      b += path('M' + pts.map((p) => p.join(' ')).join('L') + 'Z', tint, 'none', 0)
    }
    for (let j = 1; j <= series; j++) {
      const pts = rows.map((r) => [X(r[0]), Y(r[j])])
      if (type !== 'scatter')
        b += path('M' + pts.map((p) => p.join(' ')).join('L'), 'none', colors[j - 1], weight)
      if (type === 'scatter' || (c.dots ?? pts.length <= 40))
        b += pts
          .map(([u, v]) =>
            cir(u, v, type === 'scatter' ? weight + 1.5 : weight + 1, colors[j - 1], '#ffffff', 1.1),
          )
          .join('')
    }
  }
  return b
}

// Match the moving tip to arc length without moving the original controls.
function partialLine(l, curve, progress) {
  const pos = (t) => [l * t, 2 * curve * (1 - t) * t]
  const steps = 48,
    dist = [0]
  for (let i = 1; i <= steps; i++) {
    const [x, y] = pos(i / steps),
      [a, b] = pos((i - 1) / steps)
    dist.push(dist.at(-1) + Math.hypot(x - a, y - b))
  }
  const along = dist.at(-1) * progress
  let i = 1
  while (i < steps && dist[i] < along) i++
  const t = (i - 1 + (along - dist[i - 1]) / (dist[i] - dist[i - 1] || 1)) / steps
  const [x, y] = pos(t)
  const angle = (Math.atan2(2 * curve * (1 - 2 * t), l) * 180) / Math.PI
  return { x, y, angle, d: 'M0 0Q' + [(t * l) / 2, t * curve, x, y].join(' ') }
}
function artworkInFrame(o,w,h,iw,ih,source) {
  const f = o.artFrame
  if (!f) return group('scale(' + w / iw + ' ' + h / ih + ')', source)
  const transform = 'scale(' + w/(iw*f.w) + ' ' + h/(ih*f.h) + ') translate(' + (-f.x*iw) + ' ' + (-f.y*ih) + ')'
  return group(transform,source)
}
function svgThing(o, edit, view) {
  if (o.hidden || o.maskLayer || o.folioHidden) return ''
  const { w, h, color: c, weight: sw = 3 } = o
  const textHit = edit && o.typeset ? {} : null
  let b = ''
  if ((o.kind === 'icon' || o.kind === 'image') && !o.chemical && ((!o.trace && !o.vector) || (o.parts && !o.vector?.paths && !(o.artFrame && o.vector)))) {
    // Stretch the whole SVG viewport, including artwork with its own viewBox ratio.
    const intrinsic = o.key && typeof byId !== 'undefined' ? byId[o.key] : null
    const iw = (intrinsic?.w || (o.parts ? o.vector?.w || 256 : w)) * (o.artFrame?.w || 1),
      ih = (intrinsic?.h || (o.parts ? o.vector?.h || 256 : h)) * (o.artFrame?.h || 1)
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
  if (o.chemical) {
    // Mirror coordinates and reverse stereowedges together. Keep labels readable.
    const graph = o.flip || o.flipY
      ? Chemistry.transform(o.chemical,o.flipY ? 180 : 0,!!o.flip !== !!o.flipY)
      : o.chemical
    const picture = Chemistry.draw(graph)
    b = group('scale(' + w / picture.w + ' ' + h / picture.h + ')', picture.markup)
  }
  if (o.vector && (!o.parts || o.vector.paths || o.artFrame)) {
    const prefix = 'cf-vector-' + ++shapeSerial + '-'
    const source = o.parts
      ? partMarkup(partSource(o, prefix), o.parts, false, prefix).replace(/^<svg[^>]*>|<\/svg>$/g, '')
      : vectorDrawing(o.vector, prefix)
    b = artworkInFrame(o,w,h,o.vector.w,o.vector.h,source)
    if (o.hue && o.artFrame && o.parts && !o.vector.paths) b = '<g style="filter:hue-rotate('+o.hue+'deg)">'+b+'</g>'
  }
  if (o.trace && !o.parts) b = artworkInFrame(o,w,h,256,256,traceDrawing(o.trace))
  // A nested SVG can paint beyond its viewport in a native or print renderer.
  // Match the visible editor frame after moving or reshaping individual parts.
  if (b && (o.artFrame || (!o.vector?.paths && o.parts && Object.values(o.parts).some(p=>p.matrix||p.d||p.weight)))) {
    const clip = 'cf-artframe-' + ++shapeSerial
    b = '<defs><clipPath id="'+clip+'"><rect width="'+w+'" height="'+h+'"/></clipPath></defs><g clip-path="url(#'+clip+')">'+b+'</g>'
  }
  if (o.flip && (o.key || o.src || o.trace || o.vector)) b = group('translate(' + w + ' 0) scale(-1 1)', b)
  if (o.flipY && (o.key || o.src || o.trace || o.vector)) b = group('translate(0 ' + h + ') scale(1 -1)', b)
  if (o.crop) b = cropDrawing(b, o)
  if (o.table) b = FigureTables.layout(o,byId).things.map((z)=>svgThing(z,false,view)).join('')
  if (o.diagram) b = Diagrams.layout(o,byId).things.map((z)=>svgThing(z,false,view)).join('')
  if (o.inset) b = Insets.draw(o, (z,e)=>svgThing(z,e,view), cropContour, 'cf-zoom-' + ++shapeSerial)
  if (o.kind === 'strand') b = drawStrand(o, edit, view)
  if (o.skew)
    b = group('translate(' + (-Math.tan((o.skew * Math.PI) / 180) * h) / 2 + ' 0) skewX(' + o.skew + ')', b)
  if (o.kind === 'chart') {
    const [cw, ch] = o.chart.type === 'scientific' ? ScienceData.sizes(o.chart) : [640, 400]
    b = group('scale(' + w / cw + ' ' + h / ch + ')', chartDrawing(o.chart, o.drawProgress, o.frameCursor))
  }
  if (o.kind === 'text') {
    if (!o.typeset && (o.glyphWidth || o.slant)) {
      const fx = (o.glyphWidth || 100) / 100
      const shear = -Math.tan((o.slant || 0) * Math.PI / 180)
      b = group('matrix(' + [fx,0,shear,1,-shear*h/2,0].join(' ') + ')',drawTextBox({...o,w:w/fx}))
    } else b = drawTextBox(o, textHit)
  }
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
  if(o.route && !o.brush && typeof Routes!=='undefined') b=Routes.draw(o,edit)
  else if (['arrow', 'line', 'leader'].includes(o.kind)) {
    let x = o.rx ? w : 0,
      y = o.ry ? h : 0,
      u = w - x,
      v = h - y,
      l = Math.hypot(w, h),
      a = (Math.atan2(v - y, u - x) * 180) / Math.PI
    const curve = (o.bend || 0) * l,
      angle = (Math.atan2(2 * curve, l) * 180) / Math.PI
    const partial = o.drawProgress == null ? null : partialLine(l, curve, o.drawProgress)
    const trace = o.brush ? brushCurve(o).trace : partial?.d || 'M0 0Q' + l / 2 + ' ' + curve + ' ' + l + ' 0'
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
          ? group('translate(' + (partial?.x ?? l) + ' ' + (partial?.y ?? 0) + ') rotate(' + (partial?.angle ?? -angle) + ')', tip) +
            (o.tip === 'double' ? group('rotate(' + (180 + angle) + ')', tip) : '')
          : o.kind === 'leader'
            ? cir(partial?.x ?? l, partial?.y ?? 0, 4, c)
            : '') +
        (edit ? path(trace, 'none', 'transparent', Math.max(14, o.brush ? sw * 10 : sw)) : ''),
    )
  }
  if (o.contents) b = Publication.draw(o, edit)
  if (o.equation) b = EquationArt.draw(o)
  if (o.picture) b = PictureFrames.draw(o,b,edit,cropContour,'picframe-'+ ++shapeSerial)
  if (o.dashed && !o.route) b = b.replace('<path ', '<path stroke-dasharray="' + sw * 3 + ' ' + sw * 2 + '" ')
  if (o.gradient) b = '<defs>' + paintRamp(o.gradient, rampID) + '</defs>' + b
  if(o.appearance) b=Appearance.draw(o,b,'cf-fx-'+ ++shapeSerial,{
    rangePreview:view?.focusId && view.focusId!==o.id ? undefined : view?.rangePreview,
    livePreview:(!view?.focusId || view.focusId===o.id) && view?.livePreview,
    localFilter:view?.localFilter,
    uri:partURI,
    size:key=>[byId[key]?.w||1,byId[key]?.h||1],
  })
  if (o.flipY && ['text','equation','rect','ellipse'].includes(o.kind)) b=group('translate(0 '+h+') scale(1 -1)',b)
  if (o.scaleBar) b += ScaleMarks.draw(o)
  if (o.resource?.description) b='<title>'+esc(o.resource.description)+'</title>'+b
  const hit = textHit?.d
    ? '<path class="type-hit" fill="transparent" d="' + textHit.d + '"/>'
    : edit && !['line', 'leader', 'arrow', 'strand'].includes(o.kind)
      ? '<rect class="hit" width="' + w + '" height="' + h + '"/>'
      : ''
  const front = o.plane
    ? PlaneStudio.sides(o) + group(PlaneStudio.transform(o).trim(), b + hit)
    : b + hit
  const rendered = (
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
    front +
    '</g>'
  )
  return o.clipDrawing ? LayerClips.draw(o, rendered, (z,e)=>svgThing(z,e,view), 'cf-clip-' + ++shapeSerial) : rendered
}
function svgDoc(d, edit = false, transparent = false, view) {
  if (d.things.some((o) => o.inset || o.clips)) d = { ...d, things: Insets.bind(d.things) }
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
    (!transparent && (!edit || d.paper) ? '<rect width="100%" height="100%" fill="'+(d.paper || 'white')+'"/>' : '') +
    d.things
      .map((o) => svgThing(gesture?.target === o && gesture.preview ? gesture.preview : o, edit, view))
      .join('') +
    (gesture?.preview && !gesture.target ? SymmetryUI.preview(svgThing(gesture.preview, false)) : '') +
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
  const sources=figure.things.some((o) => o.inset || o.clips || o.diagram || o.table || o.motif || o.appearance?.paints) ? Insets.artwork(Insets.bind(figure.things)) : figure.things
  return (
    [
      ...(figure.importCredit ? [figure.importCredit] : []),
      ...new Set([...figure.things,...sources].filter(o=>o.resource).map(o=>FigureResources.attribution(o)).filter(Boolean)),
      ...new Set(
        sources
          .filter((o) => o.key || o.iconName)
          .map((o) =>
            o.key
              ? credit(byId[o.key])
              : o.iconName +
                (o.chemical
                  ? ' · Editable chemical structure drawn in Cellfolio.'
                  : o.pdbCode
                  ? ' · Cellfolio Cα trace from https://www.rcsb.org/structure/' +
                    o.pdbCode +
                    ' (CC0), schematic view of selected chains.'
                  : o.trace
                    ? ' · Cα trace from user-provided coordinates.'
                    : ' · User-supplied image. Check source permissions.'),
          ),
      ),
    ].join('\n\n') || 'No library icons in this figure.'
  )
}

function exportSvg(figure, transparent = false, view) {
  return svgDoc(figure, false, transparent, view).replace(
    /<\/svg>$/,
    () => '<desc>' + esc(credits(figure)) + '</desc></svg>',
  )
}
