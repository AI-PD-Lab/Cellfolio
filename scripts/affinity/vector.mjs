// Read Cellfolio's regenerated vector drawing, never arbitrary SVG from a file.
// No CSS engine, external references, original metadata or links are copied.
export class PixelLayer extends Error {}
const raster = (reason) => {
  throw new PixelLayer(reason)
}
const numeric = (n) => Number.isFinite(n) && Math.abs(n) < 1e8
const num = (n, otherwise = 0) => {
  if (n == null || n === '') return otherwise
  const t = Number(String(n).replace(/px$/i, ''))
  if (!numeric(t)) raster('length or coordinate')
  return t
}
const bounded = (n, max = 1) => Math.max(0, Math.min(max, n))
const fraction = (s, d = 1) => (s?.endsWith?.('%') ? num(s.slice(0, -1)) / 100 : num(s, d))
const unit = (s, d = 1) => bounded(fraction(s, d))
const numbers = (s) => {
  if (!s) return []
  const data = String(s).trim()
  const list = data.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g) || []
  if (data.replace(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g, '').replace(/[\s,]/g, ''))
    raster('numeric format')
  return list.map((v) => num(v))
}
const id = [1, 0, 0, 0, 1, 0]
export function compose([a, b, x, c, d, y], [e, f, u, g, h, v]) {
  const out = [
    a * e + b * g,
    a * f + b * h,
    x + a * u + b * v,
    c * e + d * g,
    c * f + d * h,
    y + c * u + d * v,
  ]
  if (!out.every(numeric)) raster('large transform')
  return out
}
const move = (x, y) => [1, 0, x, 0, 1, y]
const scaling = (x, y = x) => [x, 0, 0, 0, y, 0]
const nonSingular = ([a, b, , c, d]) => Math.abs(a * d - b * c) > 1e-14
function transform(s) {
  if (!s || s === 'none') return id
  let t = id
  const extra = s.replace(/([a-z]+)\s*\(([^()]*)\)/gi, (_, f, args) => {
    const v = numbers(args)
    const [a, b = 0, c = 0, d, e, g] = v
    const rad = (a * Math.PI) / 180
    const u = Math.cos(rad),
      w = Math.sin(rad)
    const m =
      f === 'matrix' && v.length === 6
        ? [a, c, e, b, d, g]
        : f === 'rotate' && (v.length === 1 || v.length === 3)
          ? [u, -w, b - b * u + c * w, w, u, c - b * w - c * u]
          : f === 'translate' && v.length <= 2
            ? move(a, b)
            : f === 'scale' && v.length <= 2
              ? scaling(a, v[1])
              : f === 'skewX' && v.length === 1
                ? [1, Math.tan(rad), 0, 0, 1, 0]
                : f === 'skewY' && v.length === 1
                  ? [1, 0, 0, Math.tan(rad), 1, 0]
                  : raster('transform')
    t = compose(t, m)
    return ''
  })
  if (extra.replace(/[\s,]/g, '')) raster('transform')
  return t
}
const palette = {
  black: '#000000',
  white: '#ffffff',
  red: '#ff0000',
  green: '#008000',
  blue: '#0000ff',
  gray: '#808080',
  grey: '#808080',
  silver: '#c0c0c0',
  yellow: '#ffff00',
  cyan: '#00ffff',
  aqua: '#00ffff',
  magenta: '#ff00ff',
  lime: '#00ff00',
  orange: '#ffa500',
  purple: '#800080',
  navy: '#000080',
  teal: '#008080',
  pink: '#ffc0cb',
  brown: '#a52a2a',
  maroon: '#800000',
  olive: '#808000',
  darkgray: '#a9a9a9',
  lightgray: '#d3d3d3',
  whitesmoke: '#f5f5f5',
  transparent: '#00000000',
}
export function rgba(value, alpha = 1) {
  let v = String(value).trim().toLowerCase()
  if (Object.hasOwn(palette, v)) v = palette[v]
  if (v === 'none') return null
  if (/^#(?:[a-f0-9]{3,4}|[a-f0-9]{6}|[a-f0-9]{8})$/.test(v)) {
    if (v.length <= 5) v = '#' + [...v.slice(1)].map((c) => c + c).join('')
    const [r, g, b, a = 1] = v
      .slice(1)
      .match(/../g)
      .map((c) => parseInt(c, 16) / 255)
    return [r, g, b, bounded(a * alpha)]
  }
  const match = v.match(/^rgba?\(([^()]+)\)$/)
  if (match) {
    const vs = match[1].trim().split(/[,/\s]+/)
    if (vs.length === 3 || vs.length === 4)
      return [
        ...vs.slice(0, 3).map((c) => (c.includes('%') ? unit(c) : bounded(num(c) / 255))),
        unit(vs[3]) * alpha,
      ]
  }
  raster('color format')
}
const modes = new Map(
  Object.entries({
    normal: 0,
    darken: 1,
    multiply: 2,
    'color-burn': 3,
    lighten: 4,
    screen: 5,
    'color-dodge': 6,
    overlay: 8,
    'soft-light': 9,
    'hard-light': 10,
    difference: 14,
    exclusion: 15,
    hue: 17,
    saturation: 18,
    luminosity: 19,
    color: 20,
  }),
)
export const blend = (key) => modes.get(key) || 0
const link = (s) => s?.trim().match(/^url\(\s*["']?#([^'")\s]+)["']?\s*\)$/)?.[1]
const tag = (el) => el.localName || el.nodeName
const children = (el) => Array.from(el.childNodes || []).filter((n) => n.nodeType === 1)
const href = (el) => el.getAttribute('href') || el.getAttribute('xlink:href') || ''
const attributes = (el) => {
  const attrs = Object.create(null)
  for (const a of Array.from(el.attributes || [])) attrs[a.name] = a.value
  for (const field of (attrs.style || '').split(';')) {
    const i = field.indexOf(':')
    if (i > 0) attrs[field.slice(0, i).trim()] = field.slice(i + 1).trim()
  }
  return attrs
}
const inherited = [
  'fill',
  'stroke',
  'stroke-width',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stroke-opacity',
  'fill-opacity',
  'stroke-linejoin',
  'stroke-linecap',
  'stroke-miterlimit',
  'fill-rule',
  'color',
  'font-size',
  'font-weight',
  'font-family',
  'font-style',
  'text-decoration',
  'text-anchor',
  'baseline-shift',
  'letter-spacing',
  'visibility',
  'paint-order',
  'vector-effect',
]
function inherit(parent, a) {
  const style = { ...parent }
  for (const k of inherited) if (a[k] != null && a[k] !== 'inherit') style[k] = a[k]
  return style
}
function gradient(el, ctx, bounds, opacity, depth = 0) {
  if (!el || depth > 5 || !['linearGradient', 'radialGradient'].includes(tag(el)))
    raster('pattern or unresolved paint')
  const a = attributes(el),
    radial = tag(el) === 'radialGradient'
  if (a.spreadMethod && a.spreadMethod !== 'pad') raster('repeating gradient')
  const [x, y, x2, y2] = bounds
  const page = a.gradientUnits === 'userSpaceOnUse'
  const at = (s, d, span) => (s?.endsWith?.('%') ? fraction(s) * span : num(s, d))
  const w = page ? ctx.width : 1,
    h = page ? ctx.height : 1
  let base = compose(page ? id : [x2 - x, 0, x, 0, y2 - y, y], transform(a.gradientTransform))
  if (radial) {
    const cx = at(a.cx, w / 2, w),
      cy = at(a.cy, h / 2, h)
    const size = Math.hypot(w, h) / Math.SQRT2,
      r = at(a.r, size / 2, size)
    if (at(a.fx, cx, w) !== cx || at(a.fy, cy, h) !== cy || a.fr) raster('offset gradient focus')
    base = compose(base, [r, 0, cx, 0, r, cy])
  } else {
    const x1 = at(a.x1, 0, w),
      y1 = at(a.y1, 0, h)
    const dx = at(a.x2, w, w) - x1,
      dy = at(a.y2, 0, h) - y1
    base = compose(base, [dx, -dy, x1, dy, dx, y1])
  }
  let stops = children(el)
    .filter((e) => tag(e) === 'stop')
    .map((e) => {
      const z = attributes(e)
      return {
        at: unit(z.offset, 0),
        color: rgba(z['stop-color'] || '#000', opacity * unit(z['stop-opacity'])) || [0, 0, 0, 0],
      }
    })
  if (!stops.length && href(el).startsWith('#'))
    stops = gradient(ctx.defs.get(href(el).slice(1)), ctx, bounds, opacity, depth + 1).stops
  if (!stops.length || stops.length > 256 || !nonSingular(base)) raster('gradient bounds')
  if (stops.length === 1) return stops[0].color
  return { kind: radial ? 1 : 0, matrix: base, stops }
}
function appearance(s, ctx, bounds) {
  const paint = (v, alpha) => {
    const key = link(v)
    return key
      ? gradient(ctx.defs.get(key), ctx, bounds, alpha)
      : rgba(v === 'currentColor' ? s.color || 'black' : v, alpha)
  }
  const fill = paint(s.fill ?? 'black', unit(s['fill-opacity']))
  const weight = num(s['stroke-width'], 1)
  const stroke = weight > 0 ? paint(s.stroke ?? 'none', unit(s['stroke-opacity'])) : null
  if (!stroke) return { fill }
  let dash = s['stroke-dasharray']
  if (dash && dash !== 'none') {
    dash = numbers(dash)
    if (dash.length % 2) dash = [...dash, ...dash]
    if (!dash.length || dash.some((n) => n < 0) || dash.length > 64 || !dash.some(Boolean))
      raster('dash pattern')
  } else dash = undefined
  if (s['vector-effect'] && s['vector-effect'] !== 'none' && s['vector-effect'] !== 'non-scaling-stroke')
    raster('stroke scaling')
  return {
    fill,
    stroke,
    weight,
    offset: num(s['stroke-dashoffset']),
    dash,
    miter: Math.max(1, num(s['stroke-miterlimit'], 4)),
    cap: s['stroke-linecap'] === 'round' ? 2 : s['stroke-linecap'] === 'square' ? 1 : 0,
    join: s['stroke-linejoin'] === 'round' ? 2 : s['stroke-linejoin'] === 'bevel' ? 1 : 0,
    nonScaling: s['vector-effect'] === 'non-scaling-stroke',
    behind: s['paint-order']?.startsWith('stroke'),
  }
}

// Paper is already shipped with Cellfolio for path editing. Ask the same
// engine for cubic segments so arcs and relative commands stay precise.
function curves(d, ctx) {
  if (!d) return null
  if (typeof d !== 'string' || d.length > 420000 || !/^\s*[Mm][MmZzLlHhVvCcSsQqTtAa0-9eE+.,\s-]+$/.test(d))
    raster('complex path')
  let item
  try {
    item = ctx.scope.PathItem.create(d)
  } catch {
    raster('path command')
  }
  const paths = []
  for (const path of item.children || [item]) {
    const list = path.segments
    if (!list || list.length < 2) continue
    if ((ctx.segments -= list.length) < 0) raster('complex path')
    const values = []
    for (let i = 1; i < list.length + (path.closed ? 1 : 0); i++) {
      const p = list[i - 1],
        q = list[i % list.length],
        a = p.point,
        b = q.point
      const c = [a.x + p.handleOut.x, a.y + p.handleOut.y, b.x + q.handleIn.x, b.y + q.handleIn.y, b.x, b.y]
      if (!c.every(numeric)) raster('curve with non-finite handles')
      values.push(c)
    }
    paths.push({ closed: path.closed, start: [list[0].point.x, list[0].point.y], curves: values })
  }
  if (!paths.length) return null
  const b = item.bounds,
    bounds = [b.left, b.top, b.right, b.bottom]
  if (!bounds.every(numeric)) raster('curve bounds')
  return { type: 'path', bounds, paths }
}
function shape(kind, a, ctx) {
  const x = num(a.x),
    y = num(a.y),
    w = num(a.width),
    h = num(a.height)
  switch (kind) {
    case 'ellipse':
    case 'circle': {
      const rx = num(a.r ?? a.rx),
        ry = num(a.r ?? a.ry),
        cx = num(a.cx),
        cy = num(a.cy)
      if (!(rx > 0 && ry > 0)) return null
      return { type: 'ellipse', bounds: [cx - rx, cy - ry, cx + rx, cy + ry] }
    }
    case 'rect': {
      if (!(w > 0 && h > 0)) return null
      const rx = bounded(num(a.rx ?? a.ry), w / 2),
        ry = bounded(num(a.ry ?? a.rx), h / 2)
      if (rx && ry && rx !== ry) {
        const arc = ' A ' + rx + ' ' + ry + ' 0 0 1 '
        return curves(
          'M' +
            (x + rx) +
            ' ' +
            y +
            ' H ' +
            (x + w - rx) +
            arc +
            (x + w) +
            ' ' +
            (y + ry) +
            ' V ' +
            (y + h - ry) +
            arc +
            (x + w - rx) +
            ' ' +
            (y + h) +
            ' H ' +
            (x + rx) +
            arc +
            x +
            ' ' +
            (y + h - ry) +
            ' V ' +
            (y + ry) +
            arc +
            (x + rx) +
            ' ' +
            y +
            ' Z',
          ctx,
        )
      }
      return { type: 'rect', bounds: [x, y, x + w, y + h], round: Math.min(rx, ry) / Math.min(w, h) }
    }
    case 'line':
      return curves('M' + [num(a.x1), num(a.y1), num(a.x2), num(a.y2)].join(' '), ctx)
    case 'polyline':
    case 'polygon':
      return curves('M' + numbers(a.points).join(' ') + (kind === 'polygon' ? 'Z' : ''), ctx)
    case 'path':
      return curves(a.d, ctx)
    default:
      raster('special artwork')
  }
}
const families = new Map([
  ['sans-serif', 'Arial'],
  ['sans', 'Arial'],
  ['system-ui', 'Arial'],
  ['serif', 'Times New Roman'],
  ['monospace', 'Courier New'],
])
function font(s) {
  const name = (s['font-family'] || 'Arial').split(',')[0].replace(/^['"\s]+|['"\s]+$/g, '')
  const family = families.get(name.toLowerCase()) || name
  const bold = /bold|^[6-9]00$/.test(s['font-weight']),
    italic = /italic|oblique/.test(s['font-style'])
  const style = (bold ? 'Bold' : '') + (italic ? 'Italic' : '')
  const clean = family.replace(/[^A-Za-z0-9_-]/g, '')
  const root = clean === 'TimesNewRoman' ? 'TimesNewRomanPS' : clean
  const suffix = ['Arial', 'TimesNewRomanPS', 'CourierNew'].includes(root) ? 'MT' : ''
  const post = root + (style ? '-' + style : '') + suffix
  return { family, post, bold, italic }
}
function textLayer(el, s, ctx) {
  const a = attributes(el)
  if (a.rotate || a.dx || a.dy || a.textLength) raster('positioned text')
  const runs = [],
    size = num(s['font-size'], 16)
  let width = 0
  function read(current, style) {
    for (const n of Array.from(current.childNodes)) {
      if (n.nodeType === 1) {
        const a = attributes(n)
        if (
          tag(n) !== 'tspan' ||
          a.x ||
          a.y ||
          a.dx ||
          a.dy ||
          a.transform ||
          a.opacity ||
          a.rotate ||
          (a['baseline-shift'] && !['baseline', 'super', 'sub'].includes(a['baseline-shift']))
        )
          raster('positioned text')
        read(n, inherit(style, a))
        continue
      }
      if (n.nodeType !== 3 || !n.data) continue
      const text = n.data,
        face = font(style),
        fs = num(style['font-size'], size)
      if (fs <= 0 || fs > 1e4 || /[\0\r\n\u2028\u2029]/.test(text)) raster('special typography')
      const shift = style['baseline-shift']
      const script = shift === 'super' ? 'sups' : shift === 'sub' ? 'subs' : ''
      if (script && Math.abs(fs - size * 0.7) > 0.001) raster('custom script size')
      const tracking = style['letter-spacing'] === 'normal' ? 0 : num(style['letter-spacing']) / fs
      const decoration = style['text-decoration'] || ''
      const paint = appearance(style, ctx, [0, -fs, fs, 0])
      if (!paint.fill || paint.fill?.stops || paint.stroke?.stops) raster('text fill')
      for (const c of text)
        width +=
          fs *
          ((/[ \tijlI.,:;|!]/.test(c)
            ? 0.27
            : /[MmW@%]/.test(c)
              ? 0.88
              : /[a-z0-9]/.test(c)
                ? 0.545
                : 0.66) *
            (face.bold ? 1.055 : 1) +
            tracking)
      runs.push({
        ...face,
        ...paint,
        text,
        size: script ? size : fs,
        script,
        tracking,
        underline: decoration.includes('underline'),
        strike: decoration.includes('line-through'),
      })
    }
  }
  read(el, s)
  if (!runs.length || width <= 0) return null
  const text = runs.map((r) => r.text).join('')
  if (!text.trim()) return null
  if (text.length > 32000 || runs.length > 512) raster('long label')
  const anchor = s['text-anchor'],
    align = anchor === 'middle' ? 1 : anchor === 'end' ? 2 : 0
  const baseline = a['dominant-baseline'] || a['alignment-baseline']
  const shift = ['middle', 'central'].includes(baseline)
    ? 0.345 * size
    : ['hanging', 'text-before-edge'].includes(baseline)
      ? 0.82 * size
      : 0
  return { type: 'text', ...runs[0], text, runs, width, align, matrix: move(num(a.x), num(a.y) + shift) }
}
function tint(item, value, ctx) {
  if (item.type === 'image') raster('image filter')
  const key = value.match(/^url\(\s*#([^)]+)\s*\)(.*)$/)
  const filter = key ? ctx.defs.get(key[1]) : null
  const parts = filter ? children(filter) : []
  if (
    !filter ||
    parts.length !== 1 ||
    tag(parts[0]) !== 'feColorMatrix' ||
    parts[0].getAttribute('type') !== 'matrix' ||
    key[2]
      .trim()
      .replace(/(?:brightness|saturate)\(100%\)/g, '')
      .trim()
  )
    raster('filter')
  const values = numbers(parts[0].getAttribute('values'))
  if (values.length !== 20) raster('color adjustment')
  const channel = (p, i) => bounded(p.reduce((v, k, j) => v + values[i * 5 + j] * k, values[i * 5 + 4]))
  const adjust = (p) =>
    p?.stops
      ? { ...p, stops: p.stops.map((stop) => ({ ...stop, color: adjust(stop.color) })) }
      : p
        ? [0, 1, 2, 3].map((i) => channel(p, i))
        : p
  if (item.children) {
    for (const c of item.children) tint(c, value, ctx)
  } else if (item.type === 'image' || item.type === 'text') raster('filtered lettering or pixels')
  else {
    item.fill = adjust(item.fill)
    item.stroke = adjust(item.stroke)
  }
}

// The generated vector clip and its owner share page coordinates. This
// also keeps an imported crop editable on later saves of a placed image.
export function vectorMask(o, m, scope) {
  if (
    !['ellipse', 'rect', 'path'].includes(m.kind) ||
    m.invert ||
    m.feather ||
    m.opacity !== 1 ||
    o.skew ||
    o.plane
  )
    return
  const w = o.w * m.w,
    h = o.h * m.h
  const props =
    m.kind === 'ellipse'
      ? { cx: w / 2, cy: h / 2, rx: w / 2, ry: h / 2 }
      : m.kind === 'rect'
        ? { width: w, height: h, rx: m.radius * Math.min(w, h) }
        : { d: m.d }
  const mask = shape(m.kind, props, { scope, segments: 170000 })
  if (!mask) return
  const matrix = transform(
    'translate(' +
      o.x +
      ' ' +
      o.y +
      ') rotate(' +
      (o.rot || 0) +
      ' ' +
      o.w / 2 +
      ' ' +
      o.h / 2 +
      ') ' +
      (o.flipY && ['text', 'equation', 'rect', 'ellipse'].includes(o.kind)
        ? 'translate(0 ' + o.h + ') scale(1 -1) '
        : '') +
      'translate(' +
      m.x * o.w +
      ' ' +
      m.y * o.h +
      ') rotate(' +
      m.angle +
      ' ' +
      w / 2 +
      ' ' +
      h / 2 +
      ')' +
      (m.kind === 'path' ? ' scale(' + w + ' ' + h + ') matrix(' + m.matrix.join(' ') + ')' : ''),
  )
  if (!nonSingular(matrix)) return
  return { ...mask, matrix, evenOdd: !!m.evenOdd, fill: [1, 1, 1, 1], name: m.name || 'Clip' }
}
// An Appearance paint stack draws one local outline many times. Encode the
// outline once, in exactly the coordinate space where SVG applies its paint.
// Using transformed page bounds here would rotate gradients twice.
export function paintGeometry(o, scope) {
  if (
    !['rect', 'ellipse', 'path'].includes(o.kind) ||
    o.clipDrawing ||
    o.clips?.length ||
    o.contents ||
    o.picture ||
    o.plane ||
    o.skew ||
    o.scaleBar ||
    o.inset ||
    o.equation
  )
    return
  const w = o.w,
    h = o.h
  const attrs =
    o.kind === 'path'
      ? { d: o.d }
      : o.kind === 'rect'
        ? { width: w, height: h, rx: o.radius ?? 6 }
        : { cx: w / 2, cy: h / 2, rx: w / 2, ry: h / 2 }
  const geometry = shape(o.kind, attrs, { scope, segments: 170000 })
  if (!geometry) return
  const move =
    'translate(' + o.x + ' ' + o.y + ') rotate(' + (o.rot || 0) + ' ' + w / 2 + ' ' + h / 2 + ') '
  const local =
    o.kind === 'path'
      ? 'scale(' + w + ' ' + h + ') matrix(' + o.matrix.join(' ') + ')'
      : o.flipY
        ? 'translate(0 ' + h + ') scale(1 -1)'
        : ''
  const matrix = transform(move + local)
  if (!nonSingular(matrix)) return
  return { ...geometry, matrix, evenOdd: !!o.evenOdd }
}

// A live variable stroke stores the centerline beside its expanded outline.
// Only exchange the centerline when its reconstructed outline matches what
// is visible. Nonuniform transforms, offset nibs and compound paths use the
// existing outline export instead of replacing their geometry.
function matchesOutline(o, part, settings, paths, scale) {
  if (checkProfileOutline(o, part, settings, paths, scale)) return true
  // Older straight strokes used the same sampled contour as bent strokes.
  // Validate those files against their original outline before exporting.
  if (!/[CcSsQqTtAa]/.test(o.d)) {
    const source = paths.parse(part.d)
    if (!source.children && source.segments.length === 2) {
      const samples = settings.samples ?? Math.min(1400, Math.max(64, Math.ceil(source.length / 1.6)))
      try {
        return checkProfileOutline(o, part, settings, paths, scale, samples)
      } catch {
        return false
      }
    }
  }
  return false
}
function checkProfileOutline(o, part, settings, paths, scale, samples) {
  const base = { ...part, x: 0, y: 0, w: 1, h: 1, rot: 0, matrix: [1, 0, 0, 1, 0, 0] }
  const [next] = paths.create([base], {
    action: 'profile',
    width: settings.width,
    profile: settings.profile,
    smooth: settings.smooth,
    reverse: settings.reverse,
    samples,
    live: false,
  })
  if (next.d === o.d) return true
  const a = paths.parse(o.d),
    b = paths.parse(next.d)
  if (
    !a.closed ||
    !b.closed ||
    a.children ||
    b.children ||
    a.segments.length > 4000 ||
    b.segments.length > 4000
  )
    return false
  // A rounded source point can give the contour simplifier a different
  // sequence of knots. Compare distances along the outlines, not indices.
  const close = (x, y) => Math.abs(x - y) * scale <= 0.65
  if (
    !close(a.length, b.length) ||
    !['left', 'right', 'top', 'bottom'].every((k) => close(a.bounds[k], b.bounds[k]))
  )
    return false
  if (Math.abs(a.area - b.area) > Math.max(0.5 / (scale * scale), 0.006 * Math.abs(a.area))) return false
  for (let i = 0; i < 64; i++) {
    const left = a.getPointAt((a.length * i) / 64),
      right = b.getPointAt((b.length * i) / 64)
    if (!left || !right || left.getDistance(right) * scale > 0.65) return false
  }
  return true
}
export function pressureGeometry(o, paths) {
  const settings = o.construction?.settings
  if (
    o.kind !== 'path' ||
    settings?.action !== 'profile' ||
    settings.nib ||
    o.construction.parts.length !== 1 ||
    o.noFill ||
    !o.color ||
    o.stroke ||
    o.gradient ||
    o.appearance?.paints ||
    o.appearance?.effects?.length ||
    o.appearance?.masks?.some((m) => !m.hidden) ||
    o.d.length > 120000 ||
    settings.profile.some(([, , bias]) => bias)
  )
    return
  const part = paths.inputs(o)[0]
  if (!part || part.hidden || part.d.length > 80000 || part.matrix.some((x, i) => x !== o.matrix[i])) return
  const geometry = paintGeometry(part, paths.scope())
  if (
    !geometry ||
    geometry.paths.length !== 1 ||
    geometry.paths[0].closed ||
    geometry.paths[0].curves.length > 1200
  )
    return
  const [a, b, , c, d] = geometry.matrix
  const scale = Math.hypot(a, c)
  if (
    scale <= 1e-8 ||
    Math.abs(scale - Math.hypot(b, d)) > 1e-6 * scale ||
    Math.abs(a * b + c * d) > 1e-6 * scale * scale
  )
    return
  const multiple = Math.max(1, ...settings.profile.map((v) => v[1]))
  const weight = settings.width * multiple
  if (weight * scale < 0.1 || weight * scale > 8000 || !matchesOutline(o, part, settings, paths, scale))
    return
  const knots = settings.profile.map(([x, v]) => [settings.reverse ? 1 - x : x, v / multiple])
  if (settings.reverse) knots.reverse()
  if (knots.some(([x], i) => i && x <= knots[i - 1][0])) return
  return {
    ...geometry,
    weight,
    cap: 0,
    join: 2,
    stroke: rgba(o.color),
    pressure: { knots, smooth: settings.smooth },
  }
}

function group(layers) {
  return !layers.length ? null : layers.length === 1 ? layers[0] : { type: 'group', children: layers }
}
const ignored = new Set([
  'title',
  'desc',
  'defs',
  'metadata',
  'clipPath',
  'mask',
  'filter',
  'linearGradient',
  'radialGradient',
  'pattern',
  'marker',
])
function readNode(el, parent, ctx, depth = 0) {
  if (depth > 56 || --ctx.nodes < 0) raster('many nested elements')
  const kind = tag(el)
  if (ignored.has(kind)) return null
  const a = attributes(el),
    s = inherit(parent, a)
  if (
    a.display === 'none' ||
    a.visibility === 'hidden' ||
    a.visibility === 'collapse' ||
    unit(a.opacity) === 0
  )
    return null
  if (
    (a.mask && a.mask !== 'none') ||
    a['marker-start'] ||
    a['marker-end'] ||
    a['marker-mid'] ||
    (a.class && ctx.css)
  )
    raster('mask or styled object')
  const opacity = unit(a.opacity)
  let matrix = transform(a.transform),
    item
  if (!nonSingular(matrix)) return null
  if (kind === 'g' || kind === 'svg' || kind === 'a') {
    if (kind === 'svg' && depth) raster('nested canvas')
    item = group(
      children(el)
        .map((n) => readNode(n, s, ctx, depth + 1))
        .filter(Boolean),
    )
  } else if (kind === 'use') {
    const key = href(el)
    const target = key.startsWith('#') && ctx.defs.get(key.slice(1))
    if (!target || ctx.active.has(target)) raster('unresolved repeat')
    ctx.active.add(target)
    item = readNode(target, s, ctx, depth + 1)
    ctx.active.delete(target)
    matrix = compose(matrix, move(num(a.x), num(a.y)))
  } else if (kind === 'text') item = textLayer(el, s, ctx)
  else if (kind === 'image') {
    // Match a single original from a validated image layer. The surrounding
    // SVG supplies all transforms and the actual crop or frame geometry.
    const picture = ctx.picture
    if (!picture || href(el) !== '#placed-bitmap' || a.preserveAspectRatio !== 'none' || a.filter)
      raster('image')
    const { width, height } = picture
    const sx = num(a.width) / width,
      sy = num(a.height) / height
    if (!(sx > 0 && sy > 0)) raster('invalid image dimensions')
    item = { type: 'image', ...picture, matrix: [sx, 0, num(a.x), 0, sy, num(a.y)] }
    ctx.picture = null
  } else {
    const path = shape(kind, a, ctx)
    if (!path) return null
    const paint = appearance(s, ctx, path.bounds)
    if (!paint.fill && !paint.stroke) return null
    item = { ...path, ...paint, evenOdd: s['fill-rule'] === 'evenodd' }
  }
  if (!item) return null
  if (a.filter && a.filter !== 'none') tint(item, a.filter, ctx)
  const clip = a['clip-path']
  if (clip && clip !== 'none') {
    const template = ctx.defs.get(link(clip))
    if (
      !template ||
      tag(template) !== 'clipPath' ||
      template.getAttribute('clipPathUnits') === 'objectBoundingBox' ||
      children(template).length !== 1
    )
      raster('compound clipping')
    const mask = readNode(children(template)[0], {}, ctx, depth + 1)
    if (!mask || !['rect', 'ellipse', 'path'].includes(mask.type)) raster('clipping group')
    mask.fill = [1, 1, 1, 1]
    mask.stroke = null
    mask.weight = 0
    mask.name = 'Clip'
    mask.matrix = compose(transform(template.getAttribute('transform')), mask.matrix || id)
    item = { type: 'group', children: [item], mask }
  }
  const mode = blend(a['mix-blend-mode'])
  if (mode && item.blend) item = { type: 'group', children: [item] }
  if (mode) item.blend = mode
  item.matrix = compose(matrix, item.matrix || id)
  item.opacity = opacity * (item.opacity ?? 1)
  const name = a['data-cf-name'] || a['data-name'] || a['inkscape:label']
  if (name) item.name = name.slice(0, 160)
  if (item.type === 'text' && !item.name) item.name = item.text.slice(0, 70)
  return item
}
export function readVector(xml, DOMParser, scope, width, height, picture) {
  if (xml.length > 6 * 1024 ** 2 || /<!DOCTYPE|<!ENTITY/i.test(xml)) raster('dense artwork')
  const parser = new DOMParser({ onError: () => raster('unsupported markup') })
  const svg = parser.parseFromString(xml, 'image/svg+xml').documentElement
  if (!svg || tag(svg) !== 'svg') raster('unsupported artwork')
  const ctx = {
    scope,
    width,
    height,
    defs: new Map(),
    active: new Set(),
    picture,
    nodes: 40000,
    segments: 170000,
    css: false,
  }
  const all = svg.getElementsByTagName('*')
  if (all.length > 40000) raster('dense artwork')
  for (let i = 0; i < all.length; i++) {
    const node = all[i],
      ref = node.getAttribute('id')
    if (ref) ctx.defs.set(ref, node)
    if (tag(node) === 'style') ctx.css = true
  }
  const result = readNode(svg, {}, ctx)
  if (ctx.picture) raster('missing image placement')
  return result
}

// A native column frame keeps all its author-entered paragraph breaks.
// Reconstruct it from unwrapped text. Never export clipped overflow, inline
// attachments, or the rest of a threaded story as part of a single frame.
function columnFrame(o, data, TypeLayout) {
  const t = o.typeset
  const along = t.mode !== 'frame'
  const ellipse = o.textArea?.shape === 'ellipse'
  if (o.flow || o.slant || data.overflow || (!along && !data.columns) || data.attachments?.length) return
  if (ellipse && (t.padding || t.columns !== 1 || t.vertical !== 'top' || o.textArea.minWidth)) return
  const story = TypeLayout.storyText(ellipse ? { ...o, textArea: undefined } : o)
  if (story.wrapped || story.paragraphs.some((p) => p.complex)) return
  let baseline,
    factor = 1
  if (along) {
    if (ellipse || t.tilt || t.upright || t.offset || /[\n\r\t]/.test(o.text) || !data.path?.length) return
    if (t.end - t.start < 0.001) return
    const B = TypeLayout.curves
    let nodes
    try {
      nodes = B.generated(o, t)
    } catch {
      return
    }
    const path = B.toPath(nodes, o.w, o.h)
    // Keep editable node handles rather than the displayed sampling points.
    baseline = { path, reverse: t.reverse, start: t.start, end: t.end }
    factor = data.scale
    if (!(factor > 0 && factor <= 100)) return
  }
  const pad = along ? 0 : t.padding
  const width = o.w - pad * 2
  const available = o.h - pad * 2
  const columns = along ? 1 : t.columns
  const column = (width - (columns - 1) * t.gutter) / columns
  if (column < 1 || available < 1) return
  const vertical = t.vertical === 'bottom' ? 1 : t.vertical === 'middle' ? 0.5 : 0
  const shift = along ? 0 : (available - data.columns[0].height) * vertical
  if (
    !along &&
    data.columns.some((c) => c.rows.length && Math.abs(shift - (available - c.height) * vertical) > 0.001)
  )
    return
  const x = pad,
    y = pad + shift
  const paragraphs = []
  let offset = 0
  for (const p of story.paragraphs) {
    // Character counts in StBl are Unicode scalar offsets, including one
    // separator or the terminal null, while editor selections use UTF-16.
    offset += Array.from(o.text.slice(p.start, p.end)).length + 1
    paragraphs.push({
      end: offset,
      align: along
        ? o.align === 'middle'
          ? 1
          : o.align === 'end'
            ? 2
            : 0
        : p.justify
          ? 3
          : p.align === 'middle'
            ? 1
            : p.align === 'end'
              ? 2
              : 0,
      ...(!along
        ? {
            leading: p.leading,
            first: p.indent,
            left: p.left,
            right: p.right,
            before: p.before,
            after: p.after,
          }
        : {}),
    })
  }
  const glyphWidth = (o.glyphWidth || 100) / 100
  const runs = []
  let prefix = '',
    previous
  for (const g of story.letters) {
    if (g.linebreak) {
      if (runs.length) runs.at(-1).text += '\u2029'
      else prefix += '\u2029'
      continue
    }
    const source = g.source
    if (g.inlineId || g.highlight || g.tab || !source || source.manualShift) return
    // A single Unicode character can produce more than one visible capital.
    if (!source.first) continue
    if (!['normal', 'uppercase', 'smallCaps'].includes(source.mode)) return
    const settings = {
      size: source.size * factor,
      capitals: source.mode === 'uppercase',
      smallCaps: source.mode === 'smallCaps',
      kern: t.kern,
      script: source.script,
      family: TypeLayout.fonts[g.font],
      bold: g.bold,
      italic: g.italic,
      fill: rgba(g.color),
      tracking: (g.extra + (data.gaps || 0)) / (g.fs * glyphWidth) || 0,
      horizontal: glyphWidth,
      underline: g.underline,
      strike: g.strike,
    }
    if (settings.size < 0.01 || settings.size > 5000 || settings.tracking < -0.2 || settings.tracking > 1.5)
      return
    const key = JSON.stringify(settings)
    if (previous === key) runs.at(-1).text += source.raw
    else {
      const suffix =
        (g.bold ? 'Bold' : '') +
        (g.italic ? (g.font === 'inter' || g.font === 'serif' ? 'Italic' : 'Oblique') : '')
      const root = settings.family.replaceAll(' ', '')
      const post = root + (suffix ? '-' + suffix : g.font === 'inter' ? '-Regular' : '')
      runs.push({ ...settings, post, text: prefix + source.raw })
      previous = key
      prefix = ''
    }
  }
  if (!runs.length || runs.length > 1024 || paragraphs.length > 1024) return
  const text = runs.map((r) => r.text).join('')
  if (text !== o.text.replaceAll('\n', '\u2029')) return
  const matrix = transform(
    'translate(' + o.x + ' ' + o.y + ') rotate(' + (o.rot || 0) + ' ' + o.w / 2 + ' ' + o.h / 2 + ')',
  )
  const frame = {
    bounds: [x, y, x + width, pad + available],
    widths: Array(columns).fill(column),
    gutters: Array(columns - 1).fill(t.gutter),
    baseline,
    ellipse,
    inset: !!(x || y),
    paragraphs,
  }
  return {
    type: 'text',
    ...runs[0],
    text,
    width,
    runs,
    matrix,
    frame,
    substituted: story.letters.some((g) => g.missing),
    features: runs.some((r) => r.smallCaps || r.script),
  }
}

// Keep measured lines editable when a shared frame would substantially
// change their positions. Unsupported decorations still use outlines.
export function frameText(o, TypeLayout, mode = 'frames') {
  const t = o.typeset
  if (
    !t ||
    o.plane ||
    o.clips ||
    o.clipDrawing ||
    o.appearance ||
    o.scaleBar ||
    (o.textArea && o.textArea.shape !== 'ellipse') ||
    o.skew ||
    t.background ||
    t.border ||
    t.warp ||
    t.outline ||
    t.highlight
  )
    return null
  const data = TypeLayout.layout(o)
  if (
    !data.glyphs.length ||
    data.attachments?.length ||
    (t.clip && data.overflow) ||
    data.glyphs.some((g) => g.leader || g.highlight || g.tab || (t.mode === 'frame' && g.angle))
  )
    return null
  const native = mode === 'frames' && columnFrame(o, data, TypeLayout)
  if (native) return native
  if (t.mode !== 'frame' || o.textArea || data.glyphs.some((g) => g.missing)) return null
  const lines = []
  for (const g of data.glyphs) {
    let row = lines.at(-1)
    if (!row || Math.abs(row.y - g.y) > 0.001 || g.x < row.x - 0.1 || g.x > row.end + 0.15 * g.fs) {
      if (g.space) continue
      row = { x: g.x, y: g.y, end: g.x, spans: [] }
      lines.push(row)
    }
    row.end = g.x + g.width
    const settings = {
      size: g.fs,
      ...font({
        'font-family': g.font === 'serif' ? 'Georgia' : g.font === 'mono' ? 'Courier New' : 'Arial',
        'font-weight': g.bold ? 'bold' : 'normal',
        'font-style': g.italic ? 'italic' : 'normal',
      }),
      fill: rgba(g.color),
      tracking: g.extra / g.fs || 0,
      underline: !!g.underline,
      strike: !!g.strike,
    }
    const key = JSON.stringify(settings)
    const span = row.spans.at(-1)
    if (span && span.key === key) span.text += g.c
    else row.spans.push({ ...settings, key, text: g.c })
  }
  if (!lines.length || lines.length > 512) return null
  const layers = lines.map((row) => {
    const runs = row.spans,
      head = runs[0],
      text = runs.map((r) => r.text).join('')
    const width = Math.max(1, row.end - row.x)
    const align = o.align === 'middle' ? 1 : o.align === 'end' ? 2 : 0
    const matrix = [
      (o.glyphWidth || 100) / 100,
      -Math.tan(((o.slant || 0) * Math.PI) / 180),
      row.x + (align * width) / 2,
      0,
      1,
      row.y,
    ]
    return { type: 'text', name: text.slice(0, 70), ...head, width, text, runs, align, matrix }
  })
  const layer = group(layers)
  const base = transform(
    'translate(' + o.x + ' ' + o.y + ') rotate(' + (o.rot || 0) + ' ' + o.w / 2 + ' ' + o.h / 2 + ')',
  )
  layer.matrix = compose(base, layer.matrix || id)
  return layer
}
