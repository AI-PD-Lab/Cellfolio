// Layer overlays are in the centred [-1,1] bounds of the written node.
// Work in document space so the painted area can differ from the original
// editing box (a rotated shape, a cropped bitmap or a group of curves).
import { compose, rgba, paintGeometry } from './vector.mjs'
const identity = [1, 0, 0, 0, 1, 0]
const arcHandle = (4 * (Math.SQRT2 - 1)) / 3

function bounds(root) {
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity
  function visit(item, base) {
    const m = compose(base, item.matrix || identity)
    function add(x, y) {
      const px = m[0] * x + m[1] * y + m[2],
        py = m[3] * x + m[4] * y + m[5]
      left = Math.min(left, px)
      top = Math.min(top, py)
      right = Math.max(right, px)
      bottom = Math.max(bottom, py)
    }
    if (item.children) for (const child of item.children) visit(child, m)
    if (item.type === 'path') {
      for (const path of item.paths) {
        add(...path.start)
        for (const c of path.curves) {
          add(c[0], c[1])
          add(c[2], c[3])
          add(c[4], c[5])
        }
      }
      return
    }
    if (item.type === 'text' && !item.frame && item !== root) {
      add(0, 0)
      return
    }
    const start = (-(item.align || 0) * (item.width || 0)) / 2
    const box =
      item.type === 'image'
        ? [0, 0, item.width, item.height]
        : item.type === 'text'
          ? item.frame?.bounds || [start, -item.size * 0.75, start + item.width, 0]
          : item.bounds
    if (!box) return
    const [x, y, r, b] = box,
      w = r - x,
      h = b - y
    // Include the control polygon, including the handles on round corners.
    const inset = Math.min(w, h) * (item.round || 0)
    const ox = (1 - arcHandle) * (item.type === 'ellipse' ? w / 2 : inset)
    const oy = (1 - arcHandle) * (item.type === 'ellipse' ? h / 2 : inset)
    for (const [px, dx] of [
      [x, ox],
      [r, -ox],
    ])
      for (const [py, dy] of [
        [y, oy],
        [b, -oy],
      ]) {
        add(px + dx, py)
        add(px, py + dy)
      }
  }
  visit(root, identity)
  const w = right - left,
    h = bottom - top
  if (!(w > 1e-8 && h > 1e-8 && w < 1e10 && h < 1e10)) return
  return [2 / w, 0, -(left + right) / w, 0, 2 / h, -(top + bottom) / h]
}

// The native curve parameter encodes a power of 1–5 on the long side
// of the midpoint. Invert that relation before writing the stop pairs.
function bias(mid = 0.5) {
  const k = Math.log(0.5) / Math.log(Math.max(mid, 1 - mid))
  return 0.5 + (Math.sign(mid - 0.5) * (Math.min(k, 5) - 1)) / 8
}

export function canOverlay(v) {
  return (
    ['linear', 'radial', 'conical'].includes(v.type) &&
    v.interpolation === 'srgb' &&
    v.spread === 'pad' &&
    Math.hypot(v.end[0] - v.start[0], v.end[1] - v.start[1]) > 1e-6
  )
}

function boxToPage(o) {
  const a = ((o.rot || 0) * Math.PI) / 180,
    u = Math.cos(a),
    v = Math.sin(a)
  const w = o.w,
    h = o.h * (o.flipY && ['text', 'equation', 'rect', 'ellipse'].includes(o.kind) ? -1 : 1)
  return [
    u * w,
    -v * h,
    o.x + o.w / 2 - (u * w - v * h) / 2,
    v * w,
    u * h,
    o.y + o.h / 2 - (v * w + u * h) / 2,
  ]
}

export function placeOverlays(list, item, o, note) {
  const effects = list?.filter((v) => v.kind === 'gradientOverlay')
  if (!effects?.length) return
  const space = bounds(item)
  const to = space ? compose(space, boxToPage(o)) : [2, 0, -1, 0, 2, -1]
  if (!space) note('A gradient uses the artwork bounds. Check placement on very thin layers.')
  for (const e of effects) e.paint = nativeRamp(e, to, note)
}
// Each gradient carries positions in its own object space. Its solid and
// gradient alpha values absorb the individual paint opacity. Keep stroke
// width and dash distances in the source coordinate system.
function nativeRamp(p, to, note, alpha = 1) {
  const [x, y] = p.start,
    dx = p.end[0] - x,
    dy = p.end[1] - y
  const aspect =
    p.type === 'radial' ? p.radius : p.type === 'conical' ? (p.aspect ?? 1) * (p.reverse ? -1 : 1) : 1
  const shear = p.type === 'conical' ? Math.tan(((p.shear || 0) * Math.PI) / 180) : 0
  const paint = {
    kind: { linear: 0, radial: 1, conical: 3 }[p.type],
    matrix: compose(to, [dx, (shear * dx - dy) * aspect, x, dy, (shear * dy + dx) * aspect, y]),
    stops: p.stops.map(([at, c, a, mid]) => ({ at, color: rgba(c, alpha * (a ?? 1)), bias: bias(mid) })),
  }
  if (p.stops.some((s) => s[3] != null && Math.abs(s[3] - 0.5) > 0.5 ** 0.2 - 0.5))
    note('Extreme gradient midpoints use the nearest available bias. Check the transition colors.')
  return paint
}

// A layer transparency is an FDsc in layer coordinates. Store effective
// visibility as the alpha of white stops. Folding density and inversion into
// the stops preserves the gradient without a second masking layer.
export function fadePaint(o, m, note) {
  if (
    !['linear', 'radial', 'conical'].includes(m.kind) ||
    m.interpolation === 'step' ||
    (m.spread && m.spread !== 'pad') ||
    m.feather ||
    o.skew ||
    o.plane ||
    o.scaleBar ||
    !(o.w > 0 && o.h > 0) ||
    Math.hypot(m.end[0] - m.start[0], m.end[1] - m.start[1]) < 1e-6
  )
    return
  const p = {
    type: m.kind,
    aspect: m.aspect,
    shear: m.shear,
    reverse: m.reverse,
    start: m.start,
    end: m.end,
    radius: m.radius ?? 1,
    stops: (
      m.levels || [
        [0, 1],
        [1, 0],
      ]
    ).map(([at, value, mid]) => [
      at,
      '#FFFFFF',
      1 - m.opacity + m.opacity * (m.invert ? 1 - value : value),
      mid,
    ]),
  }
  const fade = nativeRamp(p, boxToPage(o), note)
  if (m.opacity !== 1 || m.invert)
    note('Mask strength and inversion are included in the opacity of each transparency stop.')
  return fade
}

export function attachFade(item, fade) {
  // Logical groups can carry a transparency descriptor around a text or
  // image node. The image data and the frame stay on the original node.
  if (!['rect', 'ellipse', 'path', 'group'].includes(item.type)) item = { type: 'group', children: [item] }
  const [a, b, x, c, d, y] = item.matrix || identity
  const det = a * d - b * c
  if (!(Math.abs(det) > 1e-12)) return { type: 'group', children: [item], transparency: fade }
  const inverse = [d / det, -b / det, (b * y - d * x) / det, -c / det, a / det, (c * x - a * y) / det]
  const matrix = compose(inverse, fade.matrix)
  if (!matrix.every((v) => Number.isFinite(v) && Math.abs(v) < 1e10))
    return { type: 'group', children: [item], transparency: fade }
  return { ...item, transparency: { ...fade, matrix } }
}

export function paintStack(o, ctx, note) {
  if (
    !o.appearance?.paints?.length ||
    o.appearance.effects?.length ||
    o.appearance.masks?.some((v) => !v.hidden)
  )
    return
  const stack = o.appearance.paints.filter((p) => ctx.options.includeHidden || !p.hidden)
  if (!stack.length || stack.some((p) => p.blend !== 'normal' || (p.type !== 'solid' && !canOverlay(p))))
    return
  const geometry = paintGeometry(o, ctx.editor.PathStudio.scope())
  if (!geometry) return
  const [l, t, r, b] = geometry.bounds
  const to = [r - l, 0, l, 0, b - t, t]
  if (stack.some((p) => p.type !== 'solid') && (!(r > l) || !(b > t))) return
  const factor = ctx.editor.Appearance.strokeFactor(o)
  const fills = [],
    lines = [],
    order = []
  let gradients = 0,
    hidden = 0
  for (const p of stack) {
    const stroke = p.kind === 'stroke'
    const ink = p.type === 'solid' ? rgba(p.color, p.opacity) : nativeRamp(p, to, note, p.opacity)
    if (p.type !== 'solid') gradients++
    if (p.hidden) hidden++
    order.push(Number(stroke) + (p.hidden ? 2 : 0))
    if (!stroke) fills.push(ink)
    else {
      const weight = p.primary && o.weight ? o.weight : p.width / factor
      if (!(weight > 0 && weight < 1e7)) return
      lines.push({
        stroke: ink,
        weight,
        behind: !fills.length,
        align: { inside: 1, outside: 2, center: 0 }[p.side],
        cap: { round: 2, square: 1, butt: 0 }[p.cap],
        join: { round: 2, bevel: 1, miter: 0 }[p.join],
        dash: p.dashes?.map((v) => v / factor),
        offset: (p.phase || 0) / factor,
      })
    }
  }
  // An unpainted component still has its own empty descriptor. No absent
  // stroke should consume a later stroke's slot when the drawing is read.
  const active = (k) => {
    let i = 0,
      chosen = -1,
      visible = 0
    for (const p of stack)
      if (p.kind === k) {
        if (p.primary && !p.hidden) chosen = i
        if (!p.hidden) visible = i
        i++
      }
    return chosen >= 0 ? chosen : visible
  }
  if (!fills.length) {
    fills.push(null)
    order.push(0)
  }
  if (!lines.length) {
    lines.push({})
    order.push(1)
  }
  if (stack.length > 1) ctx.paintStacks++
  ctx.paintEntries += stack.length
  ctx.gradientPaints += gradients
  ctx.hiddenPaints += hidden
  return { ...geometry, paintStack: { fills, lines, order, fill: active('fill'), line: active('stroke') } }
}
