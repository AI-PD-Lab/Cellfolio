// Layer overlays are in the centred [-1,1] bounds of the written node.
// Work in document space so the painted area can differ from the original
// editing box (a rotated shape, a cropped bitmap or a group of curves).
import { compose, rgba } from './vector.mjs'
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

export function placeOverlays(list, item, o, note) {
  const effects = list?.filter((v) => v.kind === 'gradientOverlay')
  if (!effects?.length) return
  const space = bounds(item)
  const a = ((o.rot || 0) * Math.PI) / 180,
    u = Math.cos(a),
    v = Math.sin(a)
  const w = o.w,
    h = o.h * (o.flipY && ['text', 'equation', 'rect', 'ellipse'].includes(o.kind) ? -1 : 1)
  const from = [
    u * w,
    -v * h,
    o.x + o.w / 2 - (u * w - v * h) / 2,
    v * w,
    u * h,
    o.y + o.h / 2 - (v * w + u * h) / 2,
  ]
  const to = space ? compose(space, from) : [2, 0, -1, 0, 2, -1]
  if (!space) note('A gradient uses the artwork bounds. Check placement on very thin layers.')
  for (const e of effects) {
    const [x, y] = e.start,
      dx = e.end[0] - x,
      dy = e.end[1] - y
    const aspect = e.type === 'radial' ? e.radius : 1
    e.paint = {
      kind: { linear: 0, radial: 1, conical: 3 }[e.type],
      matrix: compose(to, [dx, -dy * aspect, x, dy, dx * aspect, y]),
      stops: e.stops.map(([at, c, alpha, mid]) => ({ at, color: rgba(c, alpha), bias: bias(mid) })),
    }
    if (e.stops.some((s) => s[3] != null && Math.abs(s[3] - 0.5) > 0.5 ** 0.2 - 0.5))
      note('Extreme gradient midpoints use the nearest available bias. Check the transition colors.')
  }
}
