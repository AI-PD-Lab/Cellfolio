// Local drawing styles use one-based positions in the complete untrimmed
// sketch. A stroke can retain detail on a hidden strand or a trimmed end.
const StrandDetails = (() => {
  const marks = {
    letter: 'Letters',
    block: 'Blocks',
    capsule: 'Capsules',
    disc: 'Discs',
    pin: 'Pins',
    diamond: 'Diamonds',
    rung: 'Rungs',
    none: 'Backbone only',
  }
  const ranges = { width: [0.2, 1.5], span: [0.15, 1], weight: [0.15, 3], lift: [0, 2] }
  const inks = ['color', 'rail', 'ink']
  const keys = ['mark', ...inks, ...Object.keys(ranges), 'showRail']
  const check = (ok, message = 'Check the strand details.') => {
    if (!ok) throw Error(message)
  }
  function only(o, allowed) {
    check(o && typeof o === 'object' && !Array.isArray(o))
    check(
      Object.keys(o).every((k) => allowed.includes(k)),
      'Choose only supported strand drawing options.',
    )
  }
  function values(v, partial = false) {
    only(v, keys)
    const result = {}
    for (const k of keys) {
      if (!Object.hasOwn(v, k)) continue
      const x = v[k]
      if (x === null && partial) {
        result[k] = null
        continue
      }
      if (k === 'mark')
        check(
          typeof x === 'string' && Object.hasOwn(marks, x),
          'Choose a symbol for the selected positions.',
        )
      else if (k === 'showRail') check(typeof x === 'boolean', 'Choose whether to draw the backbone.')
      else if (inks.includes(k))
        check(
          typeof x === 'string' && /^#[a-f0-9]{6}$/i.test(x),
          'Use a six-digit hex color for the strand.',
        )
      else {
        const [low, high] = ranges[k]
        check(
          Number.isFinite(x) && x >= low && x <= high,
          'Keep ' + k + ' between ' + low + ' and ' + high + '.',
        )
      }
      result[k] = x
    }
    check(Object.keys(result).length, 'Choose a property to change.')
    return result
  }
  const both = ['A', 'B']
  function selection(n, { from, to = from, strand = 'both' }) {
    check(['A', 'B', 'both'].includes(strand), 'Choose strand A, B or both.')
    check(
      Number.isInteger(from) && Number.isInteger(to) && from >= 1 && to >= from && to <= n,
      'Choose positions from 1 to ' + n + ' in order.',
    )
    return { start: from - 1, end: to, rows: strand === 'both' ? [0, 1] : [strand === 'B' ? 1 : 0] }
  }
  const empty = (n) => both.map(() => Array.from({ length: n }, () => ({})))
  function expand(d) {
    const rows = empty(d.sites)
    for (const item of d.details || []) {
      const range = selection(d.sites, item)
      for (const row of range.rows)
        for (let i = range.start; i < range.end; i++) Object.assign(rows[row][i], item.values)
    }
    return rows
  }
  // Serialize contiguous equal settings only once, independent of the order
  // of user edits. A blank object inherits all brush values.
  function pack(rows) {
    const out = []
    rows.forEach((items, r) => {
      let previous = ''
      for (const [index, v] of items.entries()) {
        const style = {}
        for (const k of keys) if (v[k] != null) style[k] = v[k]
        const key = JSON.stringify(style)
        if (key !== '{}') {
          if (previous === key) out.at(-1).to = index + 1
          else out.push({ strand: both[r], from: index + 1, to: index + 1, values: style })
        }
        previous = key
      }
    })
    return out
  }
  function validate(n, details) {
    check(Array.isArray(details) && details.length <= 360, 'Use at most 360 strand detail ranges.')
    const list = Array.from(details, (item) => {
      only(item, ['strand', 'from', 'to', 'values'])
      selection(n, item)
      return { ...item, values: values(item.values) }
    })
    const runs = pack(expand({ sites: n, details: list }))
    return runs.length ? { details: runs } : {}
  }
  function strip(d) {
    const { details, ...rest } = d
    return rest
  }
  function revise(d, a) {
    only(a, ['action', 'from', 'to', 'strand', 'values', 'amount'])
    const { action } = a
    check(['paint', 'reset', 'arch'].includes(action), 'Choose paint, arch or reset for strand details.')
    const { start, end, rows } = selection(d.sites, a)
    if (d.single) check(a.strand === 'A', 'Choose strand A on a single-strand drawing.')
    const style = action === 'paint' ? values(a.values, true) : {}
    if (action !== 'paint') check(!Object.hasOwn(a, 'values'), 'Use values with paint only.')
    const amount = a.amount ?? 1
    if (action === 'arch')
      check(Number.isFinite(amount) && amount > 0 && amount <= 2, 'Choose an arch height up to 2.')
    else check(!Object.hasOwn(a, 'amount'), 'Set the height with arch only.')
    const full = expand(d)
    for (const row of rows) {
      for (let i = start; i < end; i++) {
        if (action === 'reset') full[row][i] = {}
        else if (action === 'arch') {
          const u = (i - start + 0.5) / (end - start)
          full[row][i].lift = Math.round(Math.sin(Math.PI * u) ** 2 * amount * 1e6) / 1e6
        } else Object.assign(full[row][i], style)
      }
    }
    const details = pack(full)
    return { ...strip(d), ...(details.length ? { details } : {}) }
  }
  function resize(d, n) {
    if (n === d.sites) return d
    if (!d.details) return { ...d, sites: n }
    check(Number.isInteger(n) && n >= 3 && n <= 180, 'Choose 3 to 180 positions.')
    const details = pack(expand(d).map((row) => row.slice(0, n)))
    return { ...strip(d), sites: n, ...(details.length ? { details } : {}) }
  }
  function piece(d, l, r) {
    if (!d.details) return {}
    const details = pack(expand(d).map((row) => row.concat(row).slice(l, r)))
    return details.length ? { details } : {}
  }
  function shift(rows, side, t, closed) {
    if (!rows) return 0
    const list = rows[side],
      n = list.length
    const at = (i) => list[closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))].lift || 0
    const x = t * n - 0.5,
      i = Math.floor(x),
      u = x - i
    // Shape-preserving Hermite interpolation avoids both a flat spot at
    // every position and overshoot outside the selected interval.
    const slope = (a, b) => (a * b <= 0 ? 0 : (2 * a * b) / (a + b))
    const y = at(i),
      z = at(i + 1),
      delta = z - y
    const l = slope(y - at(i - 1), delta),
      r = slope(delta, at(i + 2) - z)
    return y + delta * u * u * (3 - 2 * u) + u * (1 - u) * ((1 - u) * l - u * r)
  }
  function geometry(o, spine = BioBrush.spine(o)) {
    const { samples, length } = spine,
      d = o.duplex,
      n = d.sites
    const details = d.details?.length ? expand(d) : null
    const width = o.unit * (d.single ? 0.54 : 1),
      half = width * 0.32
    const axis = (t) => {
      const distance = Math.min(1, Math.max(0, t)) * length
      let lo = 1,
        hi = samples.length - 1
      while (lo < hi) {
        const j = (lo + hi) >> 1
        if (samples[j].d < distance) lo = j + 1
        else hi = j
      }
      const a = samples[lo - 1],
        b = samples[lo],
        f = (distance - a.d) / (b.d - a.d || 1)
      const angle = Math.atan2(b.y - a.y, b.x - a.x)
      return { x: a.x + f * (b.x - a.x), y: a.y + f * (b.y - a.y), angle }
    }
    const side = (s, t) => {
      const a = axis(t),
        sign = (s === 0 ? -1 : 1) * (o.flipY ? -1 : 1)
      const twist =
        d.look === 'twist'
          ? Math.cos(2 * Math.PI * ((d.phase || 0) + t * (d.turns ?? Math.max(1, Math.round(n / 10)))))
          : 1
      const lift = details ? shift(details, s, t, o.closed) : 0
      const off = sign * half * twist * (1 + lift)
      return [a.x - Math.sin(a.angle) * off, a.y + Math.cos(a.angle) * off]
    }
    const ends = o.closed ? [0, 0, 0, 0] : d.ends
    const spans = [
      [ends[0], n - ends[1]],
      [ends[2], n - ends[3]],
    ]
    const pins = spans.flatMap(([l, r], s) => [side(s, l / n), side(s, r / n)])
    return { spans, axis, side, pins, length, half, n, details }
  }

  function bounds(o, shape = geometry(o)) {
    const d = o.duplex,
      { n, half, side, spans, details } = shape
    let x = Infinity,
      y = Infinity,
      u = -Infinity,
      v = -Infinity
    const grow = (p, w) => {
      x = Math.min(x, p[0] - w)
      y = Math.min(y, p[1] - w)
      u = Math.max(u, p[0] + w)
      v = Math.max(v, p[1] + w)
    }
    const maxWeight = Math.max(1, ...(d.details || []).map((r) => r.values.weight ?? 1))
    const margin = Math.max(1, half * d.weight * 0.052 * maxWeight * 0.76)
    const turns = d.turns ?? Math.max(1, Math.round(n / 10))
    for (let s = 0; s < (d.single ? 1 : 2); s++) {
      const [l, r] = spans[s]
      const samples = Math.max((r - l) * 6, d.look === 'twist' ? Math.ceil(turns * 32) : 0)
      for (let j = 0; j <= samples; j++) grow(side(s, (l + ((r - l) * j) / samples) / n), margin)
      for (let i = l; i < r; i++) {
        const t = (i + 0.5) / n,
          p = side(s, t),
          q = shape.axis(t)
        const width = Math.min(half * 0.73, (shape.length / n) * 0.76) * (details?.[s][i].width ?? 1)
        const span = 1 / (1 + (details?.[s][i].lift ?? 0))
        grow(p, width * 0.55)
        grow([p[0] + (q.x - p[0]) * span, p[1] + (q.y - p[1]) * span], width * 0.55)
      }
      if (!o.closed && d.labels) for (const e of [l, r]) grow(side(s, e / n), Math.max(3, half * 0.99))
    }
    return [x, y, u - x, v - y]
  }
  function fit(o) {
    const [l, t, w, h] = bounds(o)
    const x = Math.min(0, l),
      y = Math.min(0, t),
      width = Math.max(o.w, w + l) - x,
      height = Math.max(o.h, h + t) - y
    if (width === o.w && height === o.h) return o
    check(width <= 50000 && height <= 50000, 'Reduce the brush size before fitting its box.')
    const [cx, cy] = BrushPath.world(o, x + width / 2, y + height / 2)
    const points = o.points.map(([u, v]) => [(u * o.w - x) / width, (v * o.h - y) / height])
    const tangents = o.tangents?.map((entry) =>
      entry.map(([u, v]) => [(u * o.w) / width, (v * o.h) / height]),
    )
    return {
      ...o,
      x: cx - width / 2,
      y: cy - height / 2,
      w: width,
      h: height,
      points,
      ...(tangents ? { tangents } : {}),
    }
  }
  function inspect(o, a = {}, spine) {
    const g = geometry(o, spine)
    const d = o.duplex,
      offset = a.offset ?? 0,
      limit = a.limit ?? 45
    check(
      Number.isInteger(offset) && offset >= 0 && Number.isInteger(limit) && limit > 0 && limit <= 2600,
      'Choose an offset and a positive limit.',
    )
    const total = d.sites,
      end = Math.min(total, offset + limit)
    const positions = []
    for (let i = offset; i < end; i++) {
      const row = { position: i + 1 }
      for (const s of d.single ? [0] : [0, 1]) {
        const [l, r] = g.spans[s],
          values = g.details?.[s][i]
        row[both[s]] = {
          visible: i >= l && i < r,
          point: g.side(s, (i + 0.5) / total),
          ...(values && Object.keys(values).length ? { values } : {}),
        }
      }
      positions.push(row)
    }
    return {
      schematic: !d.sequence || !!d.schematic,
      positions,
      total,
      offset,
      ...(end < total ? { nextOffset: end } : {}),
      drawingBounds: bounds(o, g),
    }
  }

  function guide() {
    return {
      actions: ['style', 'paint', 'reset', 'arch', 'fit'],
      fit: 'Expand the local brush bounds to include displaced lines and end labels without moving the drawing.',
      positions:
        'For paint, reset or arch use strand A, B or both and from, to in one-based, inclusive drawing order on the original path. Omit to for one position. Use A for a single strand. These are display styles only. Position 1 on strand B is opposite position 1 on A.',
      marks,
      ranges,
      paint:
        'Change only the listed values. color is the symbol fill, ink the letter color, rail the backbone color. showRail hides or restores a backbone section. mark chooses a symbol. width, span and weight multiply symbol width, length and backbone weight. lift moves the strand outward in units of its original distance from the center. Set a field to null to restore the brush default. reset removes all local styles in the range.',
      arch: 'Use amount above 0 and up to 2 to separate the selected positions with a smooth rise and fall. Other local settings remain intact.',
      examples: [
        {
          action: 'paint',
          strand: 'B',
          from: 4,
          to: 8,
          values: { mark: 'disc', color: '#9F456B', rail: '#541D50', weight: 1.4 },
        },
        { action: 'arch', from: 6, to: 13, strand: 'both', amount: 1.2 },
        { action: 'reset', strand: 'B', from: 4, to: 8 },
      ],
    }
  }

  // Symbols are drawn in the local tangent frame, from the backbone at y
  // toward the centerline. Width and distance along the normal are separate.
  function symbol(type, x, y, dir, w, h, fill, fmt) {
    const cy = y - (dir * h) / 2
    const radius = Math.min(w, h) / 2
    if (type === 'disc') return `<circle cx="${fmt(x)}" cy="${fmt(cy)}" r="${fmt(radius)}" fill="${fill}"/>`
    if (type === 'diamond') {
      const d = [
        [x, y],
        [x + w / 2, cy],
        [x, y - dir * h],
        [x - w / 2, cy],
      ]
      return `<path d="M${d.map((p) => p.map(fmt).join(' ')).join('L')}Z" fill="${fill}"/>`
    }
    if (type === 'pin') {
      const r = radius * 0.87,
        v = y - dir * (h - r)
      return `<path d="M${fmt(x)} ${fmt(y)}V${fmt(v)}" fill="none" stroke="${fill}" stroke-width="${fmt(r * 0.48)}" stroke-linecap="round"/><circle cx="${fmt(x)}" cy="${fmt(v)}" r="${fmt(r)}" fill="${fill}"/>`
    }
    if (type === 'capsule')
      return `<rect x="${fmt(x - w / 2)}" y="${fmt(Math.min(y, y - dir * h))}" width="${fmt(w)}" height="${fmt(h)}" rx="${fmt(radius)}" fill="${fill}"/>`
  }
  function rails(row, l, r, ink, weight) {
    const out = []
    for (let i = l; i < r; i++) {
      const v = row[i]
      if (v.showRail === false) continue
      const color = v.rail || ink,
        width = (v.weight ?? 1) * weight,
        end = Math.min(i + 1, r)
      const prev = out.at(-1)
      if (prev && prev.end === i && prev.color === color && prev.width === width) prev.end = end
      else out.push({ start: i, end, color, width })
    }
    return out
  }
  function paintRails({ o, s, l, r, to, n, side, row, ink, weight, fmt, top, bottom }) {
    const turns = o.duplex.turns ?? Math.max(1, Math.round(n / 10))
    const twist = o.duplex.look === 'twist'
    const samples = twist ? Math.max(10, (turns * 28) / n) : 8
    const path = (a, b, count) => {
      const steps = Math.max(2, Math.ceil(count))
      return Array.from(
        { length: steps + 1 },
        (_, i) =>
          (i ? 'L' : 'M') +
          side(s, (a + ((b - a) * i) / steps) / n)
            .map(fmt)
            .join(' '),
      ).join('')
    }
    const stroke = (d, color, width) =>
      `<path d="${d}" stroke="${color}" fill="none" stroke-width="${fmt(width)}" stroke-linecap="round" stroke-linejoin="round"/>`
    const runs = rails(row, l, r, ink, weight)
    const saved = []
    for (const run of runs) {
      const { start, end, color, width } = run
      const close = o.closed && start === 0 && end === n && to === n ? 'Z' : ''
      saved.push(stroke(path(start, end, Math.max(8, (end - start) * samples)) + close, color, width))
      if (twist) {
        const offset = (o.duplex.phase ?? 0) * 2
        for (let j = Math.floor(offset); j < turns * 2 + offset; j++) {
          if (j % 2 !== s) continue
          const a = Math.max(start, ((j + 0.23 - offset) * n) / (turns * 2))
          const b = Math.min(end, ((j + 0.77 - offset) * n) / (turns * 2))
          if (a >= b) continue
          const seg = path(a, b, Math.max(8, (b - a) * samples))
          top.push(stroke(seg, '#ffffff', width * 1.52) + stroke(seg, color, width))
        }
      }
    }
    if (saved.length) bottom.push(`<g data-name="Strand ${s + 1}">${saved.join('')}</g>`)
  }

  return {
    geometry,
    bounds,
    fit,
    inspect,
    symbol,
    rails,
    paintRails,
    keys,
    inks,
    marks,
    ranges,
    validate,
    selection,
    values,
    expand,
    pack,
    resize,
    revise,
    piece,
    shift,
    strip,
    guide,
  }
})()
