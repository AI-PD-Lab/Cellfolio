// Cartesian data labels are anchored to data, not the current screen zoom. Only
// a live UI asks for the per-point interaction map. Exports keep vector marks.
const GraphLabels = (() => {
  function begin(g, p, dual, format) {
    const labels = g.s.annotations || []
    const points = new Map()
    const inspect = !!g.audit?.collect
    const keys = new Set(labels.filter((v) => v.series != null).map((q) => q.series * 50001 + q.point))
    function sample(a, j, point, x, y, tint) {
      const id = a.rawIndex * 50001 + j
      if (!inspect && !keys.has(id)) return
      const axis = dual.pick(a) ? 'right' : 'y'
      const settings = GraphAxes.tickStyle(g.s, axis)
      const name = a.name
      const value = GraphAxes.customFormat(
        y,
        { ...settings, digits: settings.digits ?? (settings.format === 'percent' ? 2 : 6) },
        format,
      )
      const category = p.categories?.[p.slotWidth ? Math.round(x) : x]
      const xLabel = category || GraphAxes.customFormat(x, GraphAxes.tickStyle(g.s, 'x'), format)
      const note = a.labels?.[j] || ''
      const raw = a.points[j]
      const area = ['bubble', 'heatBubble'].includes(a.shape) ? format(raw[2], { digits: 5 }) : null
      const mapped = ['heatPoints', 'heatBubble'].includes(a.shape)
        ? format(raw.at(-1), { digits: 5 })
        : null
      const extras = [
        area
          ? (g.s.areaTitle || (a.shape === 'heatBubble' ? p.rowLabels?.[0] || 'Area' : name)) + ' ' + area
          : '',
        mapped ? (g.s.rampTitle || name) + ' ' + mapped : '',
      ]
        .filter(Boolean)
        .join('  ·  ')

      points.set(id, {
        series: a.rawIndex,
        point: j,
        paint: a.paint,
        shape: a.shape,
        x,
        y,
        cx: point[0],
        cy: point[1],
        tint,
        axis,
        name,
        value,
        xLabel,
        note,
        area,
        mapped,
        extras,
      })
    }
    if (inspect) g.audit.samples = points
    return { sample, points }
  }
  function callouts(g, p, dual, locations, xAxis, yAxis, right, coord, estimate, format, clamp) {
    const { s, label, ink, bg, rect, xy, line, fs, W, H } = g
    const anchors = [],
      missing = []
    for (const [i, q] of (s.annotations || []).entries()) {
      const linked = q.series != null
      const hit = linked ? locations.points.get(q.series * 50001 + q.point) : null
      if (
        linked &&
        (!hit || (q.shape && q.shape !== hit.shape) || (q.paint != null && q.paint !== hit.paint))
      ) {
        missing.push(i)
        continue
      }
      const other = (hit?.axis || q.axis) === 'right'
      const ya = other ? right?.axis : yAxis
      if (!ya) {
        missing.push(i)
        continue
      }
      const x = hit?.x ?? q.x,
        y = hit?.y ?? q.y
      if (
        !hit &&
        (x < xAxis.min ||
          x > xAxis.max ||
          y < ya.min ||
          y > ya.max ||
          (xAxis.contains && !xAxis.contains(x)) ||
          (ya.contains && !ya.contains(y)))
      ) {
        missing.push(i)
        continue
      }
      const [cx, cy] = hit ? [hit.cx, hit.cy] : coord(x, y, other)
      const value =
        hit?.value ?? GraphAxes.customFormat(y, GraphAxes.tickStyle(s, other ? 'right' : 'y'), format)
      const content = q.content || 'text'
      const text =
        (content === 'value'
          ? value
          : content === 'pair'
            ? (hit?.xLabel ?? GraphAxes.customFormat(x, GraphAxes.tickStyle(s, 'x'), format)) +
              '  ·  ' +
              value
            : content === 'name'
              ? hit?.name
              : content === 'summary'
                ? (hit?.name || q.label || 'Y') + '  ' + value
                : content === 'area'
                  ? hit?.area
                  : content === 'mapped'
                    ? hit?.mapped
                    : content === 'detail'
                      ? hit?.note
                      : q.label) || value
      const col = q.color || ink
      const size = q.size || fs
      const h = size * 1.41
      const max = Math.min(W - 12, q.maxWidth || Math.min(W * 0.58, 248))
      const w = Math.min(max, Math.max(h, estimate(text, size) * 1.12 + 9))
      const tx = clamp(cx + (q.dx ?? 0), w / 2 + 3, W - w / 2 - 3)
      const ty = clamp(
        cy + (q.dy ?? (q.arrow ? (cy - g.top > h + 30 ? -32 : 32) : -size * 0.34)),
        h / 2 + 3,
        H - h / 2 - 3,
      )
      if (q.arrow) {
        const vx = tx - cx,
          vy = ty - cy,
          D = Math.hypot(vx, vy)
        const leave = Math.min(Math.abs((h / 2 + 1) / vy), Math.abs((w / 2 + 1) / vx)) * D
        if (D > leave + 6) {
          const c = vx / D,
            a = vy / D
          const at = (d, b = 0) => [cx + d * c - b * a, cy + d * a + b * c]
          const tip = hit ? Math.max(3, Math.min(11, g.tone(hit.paint).dot + 1.5)) : 2
          if (D - leave > tip) {
            const color = q.leaderColor || hit?.tint || col
            const weight = q.weight ?? 1.5
            line(...at(tip), ...at(D - leave), color, weight, q.pattern)
            if (q.head !== 'none') {
              const distance = Math.min(D - leave - tip, 6 + weight)
              if (q.head === 'dot') g.marker(...at(tip), weight + 1, 'circle', color)
              else
                g.path(
                  'M' +
                    xy(...at(tip + distance, distance * 0.53)) +
                    'L' +
                    xy(...at(tip)) +
                    'L' +
                    xy(...at(tip + distance, -distance * 0.53)),
                  color,
                  weight,
                )
            }
          }
        }
      }
      if (q.box || q.border)
        rect(
          tx - w / 2,
          ty - h / 2,
          w,
          h,
          q.box ? q.fill || bg : 'none',
          q.border || 'none',
          q.border ? 1 : 0,
          Math.min(q.corner ?? 3, h / 2),
        )
      label(tx, ty + size * 0.33, text, size, 'middle', col, q.bold !== false, w - 6)
      anchors.push({ index: i, x, y, tx, ty, cx, cy, w, h, text, linked })
    }
    if (g.audit?.axes) {
      g.audit.axes.callouts = anchors
      if (missing.length) g.audit.axes.hiddenCallouts = missing
    }
  }
  function automatic(g, dodge, bounds, point, text, options) {
    const { s, ink, label, fs } = g
    const { horizontal, leftward, dot, max, bold, color } = options
    const size = s.valueSize ?? fs * 0.84
    const direction = s.valuePlacement || 'auto'
    const gap = s.valueGap ?? 4
    const prefer = direction === 'auto' ? (horizontal ? (leftward ? 'left' : 'right') : 'above') : direction
    const box = dodge.point?.(point, text, size, max, prefer, dot + gap, bounds, s.valueOverlap || 'avoid')
    if (!box) return
    const [tx, ty, w, h] = box
    if (s.valueBacking) g.rect(tx - w * 0.5, ty - h * 0.5, w, h, g.bg, 'none', 0, 2)
    label(
      tx,
      ty + size * 0.32,
      text,
      size,
      'middle',
      s.valueColor || (s.valueMatch ? color : ink),
      bold,
      w - 3,
    )
  }
  return { begin, callouts, automatic }
})()
