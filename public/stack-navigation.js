// All geometry uses inclusive pixel bounds in the oriented image. Preview
// navigation and the selection to be saved are independent rectangles.
const StackNavigation = (() => {
  const keys = ['x', 'y']
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
  const size = ([a, b]) => b - a + 1
  const whole = (shape) => ({ x: [0, shape.x - 1, 1], y: [0, shape.y - 1, 1] })
  const full = (shape, box) => keys.every((k) => box[k][0] === 0 && box[k][1] === shape[k] - 1)
  const frame = (box) => ({ x: [box.x[0], box.x[1], 1], y: [box.y[0], box.y[1], 1] })
  function pixel(view, u, v) {
    return Object.fromEntries(
      keys.map((k, i) => {
        const [a, b] = view[k]
        return [k, clamp(a + Math.floor((i ? v : u) * size(view[k])), a, b)]
      }),
    )
  }
  function pan(shape, box, dx, dy) {
    const next = { ...box }
    for (const k of keys) {
      const [a, b, step = 1] = box[k]
      const d = clamp(Math.round(k === 'x' ? dx : dy), -a, shape[k] - b - 1)
      next[k] = [a + d, b + d, step]
    }
    return next
  }
  function zoom(shape, view, factor, u = 0.5, v = 0.5) {
    const next = {}
    for (const k of keys) {
      const n = size(view[k]),
        m = clamp(Math.round(n / factor), 1, shape[k])
      const anchor = clamp(k === 'x' ? u : v, 0, 1)
      const lo = clamp(Math.round(view[k][0] + (n - m) * anchor), 0, shape[k] - m)
      next[k] = [lo, lo + m - 1, 1]
    }
    return next
  }
  function adjust(shape, box, op, start, point, square = false) {
    if (op === 'move') return pan(shape, box, point.x - start.x, point.y - start.y)
    const next = { ...box }
    if (op === 'draw' && square) {
      const dx = point.x < start.x ? -1 : 1,
        dy = point.y < start.y ? -1 : 1
      const d = Math.min(
        Math.max(Math.abs(start.x - point.x), Math.abs(start.y - point.y)),
        dx < 0 ? start.x : shape.x - 1 - start.x,
        dy < 0 ? start.y : shape.y - 1 - start.y,
      )
      point = { x: start.x + dx * d, y: start.y + dy * d }
    }
    for (const k of keys) {
      let [a, b, step = 1] = box[k]
      const v = clamp(point[k], 0, shape[k] - 1)
      if (op === 'draw') {
        a = Math.min(start[k], v)
        b = Math.max(start[k], v)
      } else if (op.includes(k === 'x' ? 'w' : 'n')) a = Math.min(v, b)
      else if (op.includes(k === 'x' ? 'e' : 's')) b = Math.max(v, a)
      next[k] = [a, b, step]
    }
    return next
  }
  // Coordinates can extend outside the viewport. The clipping container
  // hides off-screen edges and handles without moving them to false positions.
  function relative(view, box) {
    const percent = (k, n) => (100 * n) / size(view[k]) + '%'
    return {
      left: percent('x', box.x[0] - view.x[0]),
      top: percent('y', box.y[0] - view.y[0]),
      width: percent('x', size(box.x)),
      height: percent('y', size(box.y)),
    }
  }
  return { whole, full, frame, size, pixel, pan, zoom, adjust, relative }
})()
