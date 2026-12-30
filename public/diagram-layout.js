// Produce native, unrotated figure layers in local coordinates. The editor,
// press renderer and “Separate layers” use precisely the same geometry.
function diagramLayout(o, index, edges, palette, lookup) {
  const s = o.diagram,
    a = s.steps,
    n = a.length,
    kind = s.layout
  const W = Math.max(0.01, o.w),
    H = Math.max(0.01, o.h)
  const clamp = (v, l, h) => Math.max(l, Math.min(v, h))
  const gap = s.gap / 100,
    scale = s.size / 100,
    ico = s.iconSize / 100
  const shapes = [],
    arrows = [],
    fg = [],
    nodes = [],
    warnings = []
  const tops = new Map(),
    placed = new Map()
  const at = (i) => a[i].color || palette[i % palette.length]
  const vertical = s.direction === 'down' || (s.direction === 'auto' && H > W)
  const contrast = (c) => {
    const y = c
      .slice(1)
      .match(/../g)
      .reduce((v, p, i) => {
        const u = parseInt(p, 16) / 255
        return v + [0.2126, 0.7152, 0.0722][i] * (u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4)
      }, 0)
    return y > 0.205 ? '#121b2c' : '#ffffff'
  }
  let serial = 0,
    group = null
  function item(arr, kind, x, y, w, h, extras) {
    const u = { id: 'd' + ++serial, kind, x: x - w / 2, y: y - h / 2, w, h, rot: 0, opacity: 1, ...extras }
    if (group) group.push(u.id)
    arr.push(u)
    return u
  }
  function rect(x, y, w, h, color, radius = 0, target = shapes, title = 'Background') {
    return item(target, 'rect', x, y, w, h, { color, radius, layerName: title })
  }
  function bar(x, y, u, v, color, width, name) {
    return item(shapes, 'line', (x + u) / 2, (y + v) / 2, Math.abs(x - u), Math.abs(y - v), {
      color,
      weight: clamp(width, 0.1, 100),
      rx: x > u,
      ry: y > v,
      layerName: name,
    })
  }
  function label(text, x, y, w, h, size, color, bold = false, align = 'middle') {
    const t = item(fg, 'text', x, y, Math.max(0.001, w), Math.max(0.001, h), {
      text: String(text),
      color,
      fs: clamp(size, 0.01, 5000),
      leading: 1.13,
      bold,
      align,
      typeset: { font: 'inter', vertical: 'middle', clip: true },
    })
    if (TypeLayout.layout(t).overflow) {
      let lo = 0.01,
        hi = t.fs
      for (let j = 0; j < 9; j++) {
        t.fs = (lo + hi) / 2
        if (TypeLayout.layout(t).overflow) hi = t.fs
        else lo = t.fs
      }
      t.fs = lo
    }
    return t
  }
  function iconEntry(k, x, y, d) {
    const e = lookup(index, k)
    const r = e?.w / e?.h || 1
    item(fg, 'icon', x, y, d * Math.min(1, r), d * Math.min(1, 1 / r), { key: k })
  }
  const time = s.times && a.some((v) => v.time)
  const notes = s.notes && a.some((v) => v.note)
  const hasArt = s.icons && a.some((v) => v.icon)
  const baseH = (hasArt ? 65 * ico : 0) + (notes ? 40 : 0) + (time ? 27 : 0) + (s.numbers ? 21 : 0) + 61
  function card(i, x, y, w, h, f, settings = {}) {
    const u = a[i],
      k = u.id,
      c = at(i),
      mode = u.shape || s.shape
    const solid = s.style === 'solid',
      simple = s.style === 'minimal'
    const ink = solid ? contrast(c) : s.ink
    const d = mode === 'diamond',
      oval = mode === 'oval',
      pill = mode === 'pill'
    const accent = solid ? ink : contrast(c) === '#ffffff' ? c : s.ink
    const root = solid ? c : s.paper
    const hasNote = s.notes && u.note,
      hasTime = s.times && u.time,
      img = s.icons && u.icon
    group = []
    const sw = clamp(f * (s.style === 'outline' ? 2.4 : 1.55), 0.1, 100)
    const shape = d ? 'path' : oval ? 'ellipse' : 'rect'
    const attr = d
      ? { d: 'M.5 0L1 .5L.5 1L0 .5Z', matrix: [1, 0, 0, 1, 0, 0] }
      : { radius: pill ? Math.min(w, h) / 2 : mode === 'square' ? 0 : Math.min(w / 8, h / 7, 14 * f) }
    const base = item(shapes, shape, x, y, w, h, {
      ...attr,
      color: simple ? s.paper : d && !solid ? c : root,
      layerName: u.title.slice(0, 82) + ' · frame',
      ...(simple ? { noFill: true } : solid || d ? {} : { stroke: c, weight: sw }),
    })
    if (d && !solid && !simple)
      item(fg, 'path', x, y, Math.max(w * 0.6, w - 3 * sw), Math.max(h * 0.6, h - 3 * sw), {
        ...attr,
        color: root,
        layerName: 'Inside',
      })
    const horizontal = settings.horizontal ?? (!d && !oval && w > h * 1.94)
    const placeNum = s.numbers
    const l = placeNum && !horizontal ? Math.min(h * 0.18, 24 * f) : 0
    const areaW = w * (d ? 0.54 : oval ? 0.71 : pill ? 0.77 : 0.89)
    const areaH = h * (d ? 0.54 : oval ? 0.7 : 0.88)
    let cx = x,
      cy = y + (d || oval ? 0 : l * 0.32)
    let tw = areaW,
      th = areaH - (d || oval ? 0 : l * 0.74)
    if (placeNum) {
      const b = Math.min(w * 0.24, Math.min(25 * f, h * (horizontal ? 0.46 : 0.23)))
      const px = horizontal ? x - areaW / 2 + b / 2 : x,
        py = horizontal ? y : y - h / 2 + (simple ? b * 0.64 : d || oval ? b * 0.42 : b * 0.25)
      const fill = solid ? ink : c
      item(fg, 'ellipse', px, py, b, b, { color: fill, layerName: 'Number' })
      label(String(s.first + i), px, py, b * 0.84, b * 0.89, b * 0.56, solid ? c : contrast(c), true)
      if (horizontal) {
        tw -= b * 1.22
        cx += b * 0.61
      }
    }
    if (img && horizontal) {
      const size = Math.max(0.001, Math.min(tw * 0.34, th * 0.89, 60 * f * ico))
      iconEntry(img, cx - tw / 2 + size / 2, cy, size)
      tw -= size * 1.18
      cx += size * 0.59
    }
    const header = hasTime ? 24 : 0
    const info = hasNote ? Math.min(62, 23 + Math.floor(u.note.length / 21) * 15) : 0
    const art = img && !horizontal ? 65 * ico : 0
    const title = u.title.length > 15 ? 44 : 30
    const full = art + header + title + info
    const q = Math.min(f * 1.25, th / full)
    let top = cy - (full * q) / 2
    if (hasTime) {
      label(u.time, cx, top + (header * q) / 2, tw, header * q, 15 * f * scale, accent, true)
      top += q * header
    }
    if (art) {
      iconEntry(img, cx, top + art * q * 0.48, Math.min(tw, art * q * 0.9))
      top += q * art
    }
    label(u.title, cx, top + (title * q) / 2, tw, title * q, 18 * f * scale, ink, true)
    top += q * title
    if (hasNote) label(u.note, cx, top + (info * q) / 2, tw, info * q, 14.4 * f * scale, ink)
    nodes.push({ id: k, title: u.title, x: x - w / 2, y: y - h / 2, w, h, ids: group })
    group = null
    tops.set(k, base)
    placed.set(k, { x, y, w, h, f, ...settings })
  }
  const pad = Math.min(W, H) * 0.038
  const headline = s.title && kind !== 'cycle' ? Math.min(W * 0.1, H * 0.15, Math.min(W, H) * 0.075) : 0
  const x0 = pad,
    y0 = pad + headline,
    width = W - 2 * pad,
    height = H - 2 * pad - headline
  const mx = W / 2,
    my = y0 + height / 2
  if (headline)
    label(s.title, mx, pad + headline * 0.32, width, headline * 0.9, headline * 0.65, s.ink, true)
  let unit = 1
  function grid() {
    let best = -1,
      cols = 1
    const auto = s.direction === 'auto' && s.columns === 0
    const h0 = Math.max(80, baseH)
    const gx = (kind === 'grid' ? 16 : 47) * gap
    const gy = (kind === 'grid' ? 21 : 49) * gap
    const lower = auto ? 1 : s.columns ? Math.min(n, s.columns) : vertical ? 1 : n
    for (let k = lower; k <= (auto ? n : lower); k++) {
      const rows = Math.ceil(n / k)
      const q = Math.min(width / (k * 148 + (k - 1) * gx), height / (rows * h0 + (rows - 1) * gy))
      const quality = q * (1 - 0.07 * (1 - n / (k * rows)))
      if (quality > best) {
        best = quality
        cols = k
        unit = q
      }
    }
    const rows = Math.ceil(n / cols)
    const cw = Math.min(240 * unit, (width - (cols - 1) * gx * unit) / cols)
    const ch = Math.min(h0 * 1.26 * unit, (height - (rows - 1) * gy * unit) / rows)
    const dx = cw + gx * unit,
      dy = ch + gy * unit
    const snake = kind === 'steps' && s.links == null
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / cols)
      const count = snake ? cols : Math.min(n - row * cols, cols)
      const col = snake && row % 2 ? cols - 1 - (i % cols) : i % cols
      card(i, mx + (col - (count - 1) / 2) * dx, my + (row - (rows - 1) / 2) * dy, cw, ch, unit, {
        row,
        col,
      })
    }
  }
  function radial() {
    const center = kind === 'mind' || n === 1
    const count = n - (center ? 1 : 0),
      coords = []
    for (let j = 0; j < count; j++) {
      const angle = count === 2 ? j * Math.PI : -Math.PI / 2 + (j * 2 * Math.PI) / count
      coords.push([Math.cos(angle), Math.sin(angle)])
    }
    if (center) coords.unshift([0, 0])
    const h0 = Math.max(82, baseH)
    // Fit the largest equal rectangles whose projected intervals do not overlap.
    let lo = 0,
      hi = Math.min(width / 154, height / h0)
    const position = (q, [x, y]) => [mx + (x * (width - 156 * q)) / 2, my + (y * (height - h0 * q)) / 2]
    for (let z = 0; z < 20; z++) {
      const q = (lo + hi) / 2
      const pts = coords.map((p) => position(q, p))
      const hit = pts.some(([x, y], j) =>
        pts
          .slice(0, j)
          .some(
            ([u, v]) => Math.abs(x - u) < (156 + gap * 39) * q && Math.abs(y - v) < (h0 + gap * 34) * q,
          ),
      )
      if (hit) hi = q
      else lo = q
    }
    unit = Math.max(0.000001, lo)
    coords.forEach((v, i) => card(i, ...position(unit, v), 154 * unit, h0 * unit, unit))
    if (kind === 'cycle' && s.title && n > 1) {
      const freeX = Math.max(...coords.map((p) => Math.abs(p[0]))) > 0.1
      const tw = freeX ? Math.min(0.4 * width, width - 314 * unit) : width * 0.6
      if (tw > width * 0.07) label(s.title, mx, my, tw, height * 0.17, 24 * unit * scale, s.ink, true)
      else warnings.push('Use a wider frame to show the center title.')
    }
  }
  function timeline() {
    const l = vertical ? height : width,
      cross = vertical ? width : height,
      h0 = Math.max(91, baseH)
    const cw0 = vertical ? 194 : 166,
      ch0 = vertical ? h0 * 0.8 : h0
    const along = vertical ? ch0 : cw0,
      across = vertical ? cw0 : ch0
    const spacing = (n > 2 ? 0.69 : 0.95) + 0.11 * gap
    unit = Math.min(l / (along * (1 + spacing * (n - 1))), cross / (across * 2 + 78 * gap))
    const step = Math.min(along * 1.5 * unit, (l - along * unit) / Math.max(1, n - 1))
    const offset = (across * unit) / 2 + 36 * gap * unit
    const point = (u, v) => [mx + (vertical ? v : u), my + (vertical ? u : v)]
    const rail = (Math.max(0, n - 1) * step + unit * along * 0.66) / 2
    if (s.connector !== 'none' && !s.links)
      bar(...point(-rail, 0), ...point(rail, 0), s.line, 2.4 * unit, 'Timeline')
    for (let i = 0; i < n; i++) {
      const dir = i % 2 ? 1 : -1,
        z = (i - (n - 1) / 2) * step
      if (!s.links && s.connector !== 'none') {
        bar(...point(z, 0), ...point(z, dir * 37 * unit * gap), at(i), 1.9 * unit, 'Milestone stem')
        item(shapes, 'ellipse', ...point(z, 0), 13 * unit, 13 * unit, {
          color: at(i),
          stroke: s.paper,
          weight: clamp(2 * unit, 0.1, 100),
          layerName: 'Milestone',
        })
      }
      card(i, ...point(z, dir * offset), cw0 * unit, ch0 * unit, unit)
    }
  }

  function lanes() {
    const lanes = [...new Set(a.map((u) => u.lane || 'Steps'))]
    const byLane = a.map((u) => lanes.indexOf(u.lane || 'Steps')),
      k = lanes.length
    const w0 = vertical ? 165 : 156,
      h0 = Math.max(84, baseH)
    const dx = gap * (vertical ? 26 : 42),
      dy = gap * (vertical ? 44 : 22)
    const side = vertical ? 0 : 131,
      head = vertical ? 52 : 0
    unit = Math.min(
      width / ((w0 + dx) * (vertical ? k : n) + side),
      height / ((h0 + dy) * (vertical ? n : k) + head),
    )
    const x = mx - (((vertical ? k : n) * (w0 + dx) + side) * unit) / 2,
      y = my - (((vertical ? n : k) * (h0 + dy) + head) * unit) / 2
    const cw = (w0 + dx) * unit,
      ch = (h0 + dy) * unit
    lanes.forEach((v, j) => {
      const u = vertical ? x + (j + 0.5) * cw : x + (side * unit) / 2
      const z = vertical ? y + (head * unit) / 2 : y + (j + 0.5) * ch
      const c = palette[j % palette.length],
        r = unit * 8
      const w = vertical ? cw - 6 * unit : (side - 8) * unit,
        h = vertical ? (head - 7) * unit : ch - 8 * unit
      rect(u, z, w, h, c, r, shapes, 'Lane header')
      label(v, u, z, w * 0.9, h * 0.86, 17 * unit * scale, contrast(c), true)
      if (j + 1 < k) {
        const from = vertical ? [u + cw / 2, y] : [x, z + ch / 2]
        const end = vertical ? [from[0], y + head * unit + n * ch] : [x + side * unit + n * cw, from[1]]
        bar(...from, ...end, '#c7cdd8', 1.2 * unit, 'Lane boundary')
      }
    })
    for (let i = 0; i < n; i++) {
      const j = byLane[i]
      card(
        i,
        x + side * unit + ((vertical ? j : i) + 0.5) * cw,
        y + head * unit + ((vertical ? i : j) + 0.5) * ch,
        w0 * unit,
        h0 * unit,
        unit,
        { row: vertical ? i : j, col: vertical ? j : i },
      )
    }
  }
  function schedule() {
    const ranges = a.map((v, i) => {
      const l = v.start ?? v.end ?? i
      return [l, v.end ?? (v.start == null ? l + 1 : l)]
    })
    let min = Math.min(...ranges.map((u) => u[0])),
      max = Math.max(...ranges.map((u) => u[1]))
    if (min === max) {
      min -= 0.5
      max += 0.5
    }
    const tick = s.ticks
    unit = Math.min(width / (340 + Math.max(302, tick * 39)), height / (68 + 56 * n))
    const left = 217 * unit
    const row = Math.min(77 * unit, (height - 60 * unit) / n)
    const top = my - (row * n + 55 * unit) / 2
    const x = x0 + left + 32 * unit
    const w = width - left - 64 * unit
    const axis = (v) => x + (w * (v - min)) / (max - min)
    const dt = (max - min) / (tick - 1)
    const fmt = (v) =>
      Math.abs(v) < dt * 1e-8 ? '0' : String(+v.toFixed(clamp(2 - Math.floor(Math.log10(dt)), 0, 12)))
    const ts = Array.from({ length: tick }, (_, i) => fmt(min + i * dt))
    if (new Set(ts).size < tick)
      warnings.push('Tick values overlap at this precision. Change the range or units.')
    for (let j = 0; j < tick; j++) {
      const u = x + (w * j) / (tick - 1)
      label(ts[j], u, top + 22 * unit, (w / (tick - 1)) * 0.92, 36 * unit, 15.8 * unit * scale, s.ink, true)
      bar(u, top + 45 * unit, u, top + 52 * unit + row * n, '#c6cfdc', 1.15 * unit, 'Time division')
    }
    if (s.unit)
      label(
        s.unit,
        x0 + left / 2,
        top + 22 * unit,
        left * 0.94,
        34 * unit,
        16.8 * unit * scale,
        s.ink,
        true,
        'start',
      )
    bar(x0, top + 45 * unit, x0 + width, top + 45 * unit, s.line, 1.6 * unit, 'Axis')
    for (let i = 0; i < n; i++) {
      const v = a[i],
        c = at(i),
        y = top + 52 * unit + (i + 0.5) * row
      group = []
      if (i + 1 < n) bar(x0, y + row / 2, x0 + width, y + row / 2, '#dde2ea', 0.9 * unit, 'Row boundary')
      const [l, h] = ranges[i],
        size = v.icon && s.icons ? Math.min(row * 0.74, 41 * unit * ico) : 0
      if (size) iconEntry(v.icon, x0 + size / 2, y, size)
      const txt = (s.numbers ? s.first + i + '. ' : '') + v.title
      const note = [s.times && v.time, s.notes && v.note].filter(Boolean).join(' · ')
      const tw = (left - size) * 0.9,
        tx = x0 + left - tw / 2
      label(
        txt,
        tx,
        y - (note ? row * 0.16 : 0),
        tw,
        (note ? 0.52 : 0.87) * row,
        17 * unit * scale,
        s.ink,
        true,
        'start',
      )
      if (note) label(note, tx, y + row * 0.27, tw, row * 0.4, 13.4 * unit * scale, s.ink, false, 'start')
      const z = (axis(h) + axis(l)) / 2,
        wid = axis(h) - axis(l)
      if (l === h) {
        const b = 0.46 * row
        const mark = rect(z, y, b, b, c, 2 * unit, fg, 'Milestone')
        mark.rot = 45
      } else {
        const b = rect(
          z,
          y,
          Math.max(wid, 0.01),
          row * 0.53,
          c,
          s.shape === 'square' ? 0 : 5 * unit,
          fg,
          'Duration',
        )
        if (s.style === 'outline')
          Object.assign(b, { color: s.paper, stroke: c, weight: clamp(unit * 2, 0.1, 100) })
      }
      nodes.push({
        id: v.id,
        title: v.title,
        x: x0,
        y: y - row / 2,
        w: width,
        h: row,
        ids: group,
        start: l,
        end: h,
      })
      group = null
    }
    if (s.links?.length) warnings.push('Connections are retained and hidden in time ranges.')
  }
  // Back edges are excluded from ranking, retained for drawing. Two passes
  // on adjacent columns reduce crossings without changing the saved order.
  function flow() {
    const ids = new Map(a.map((v, i) => [v.id, i]))
    const outs = a.map(() => []),
      ins = a.map(() => [])
    for (const e of edges) outs[ids.get(e.from)].push(ids.get(e.to))
    const finished = new Set(),
      pending = new Set(),
      order = []
    function visit(i) {
      if (finished.has(i)) return
      pending.add(i)
      for (const j of outs[i]) {
        if (pending.has(j)) continue
        ins[j].push(i)
        visit(j)
      }
      pending.delete(i)
      finished.add(i)
      order.push(i)
    }
    a.forEach((v, i) => visit(i))
    const rank = a.map(() => 0)
    for (const i of order.reverse()) rank[i] = Math.max(0, ...ins[i].map((j) => rank[j] + 1))
    const rows = Array.from({ length: Math.max(...rank) + 1 }, () => [])
    rank.forEach((r, i) => rows[r].push(i))
    const where = (i) => rows[rank[i]].indexOf(i) / rows[rank[i]].length
    for (const [list, pre] of [
      [rows, ins],
      [[...rows].reverse(), outs],
    ]) {
      for (const r of list) {
        const center = (i) =>
          pre[i].length ? pre[i].reduce((z, j) => z + where(j), 0) / pre[i].length : where(i)
        const centers = new Map(r.map((i) => [i, center(i)]))
        r.sort((i, j) => centers.get(i) - centers.get(j))
      }
    }
    const m = rows.length,
      k = Math.max(...rows.map((r) => r.length))
    const cw = 162,
      ch = Math.max(81, baseH)
    const hGap = gap * (vertical ? 28 : edges.some((v) => v.label) ? 104 : 65),
      vGap = gap * (vertical ? 60 : 34)
    const feedback = edges.some((e) => rank[ids.get(e.to)] <= rank[ids.get(e.from)])
    const margin = feedback ? 46 : 0
    const cols = vertical ? k : m,
      num = vertical ? m : k
    unit = Math.min(
      width / (cols * cw + (cols - 1) * hGap + margin),
      height / (num * ch + (num - 1) * vGap + margin),
    )
    const dx = unit * (cw + hGap),
      dy = unit * (ch + vGap)
    for (let r = 0; r < m; r++) {
      const count = rows[r].length
      rows[r].forEach((i, j) => {
        const lane = j - (count - 1) / 2,
          z = r - (m - 1) / 2
        card(
          i,
          mx + (vertical ? lane : z) * dx,
          my + (vertical ? z : lane) * dy,
          cw * unit,
          ch * unit,
          unit,
          { rank: r, slot: j },
        )
      })
    }
  }
  if (kind === 'schedule') schedule()
  else if (kind === 'cycle' || kind === 'mind') radial()
  else if (kind === 'timeline') timeline()
  else if (kind === 'flow' || kind === 'tree') flow()
  else if (kind === 'lanes') lanes()
  else grid()
  const lookupShape = new Map(shapes.map((z) => [z.id, z]))
  const graph = ['flow', 'tree', 'lanes'].includes(kind)
  const visible = kind !== 'schedule' && s.connector !== 'none' && !(kind === 'timeline' && !s.links)
  if (visible)
    for (const e of edges) {
      const u = tops.get(e.from),
        v = tops.get(e.to)
      const z = placed.get(e.from),
        p = placed.get(e.to)
      const axis = vertical ? 'y' : 'x'
      const mode = e.mode || s.connector
      const automatic = mode === 'auto'
      const circular = kind === 'cycle'
      const routed = automatic ? (graph ? 'step' : circular && n === 2 ? 'arc' : 'straight') : mode
      const side = vertical ? ['bottom', 'top'] : ['right', 'left']
      const back = graph && z.rank != null && z.rank >= p.rank && automatic
      const f = clamp(unit, 0.055, 36)
      const r = {
        mode: routed,
        startPad: Math.min(990, 4 * f),
        endPad: Math.min(990, 5 * f),
        round: Math.min(400, 10 * f),
        axis: graph ? axis : 'auto',
        end: e.tip || s.tip,
        labelColor: s.ink,
        labelPaper: s.paper,
        labelSize: clamp(14.5 * f * scale, 4, 300),
        tipScale: 0.85,
        dash: e.dashed ? 'dash' : 'solid',
      }
      if (e.label) r.label = e.label
      if (graph && ['step', 'elbow'].includes(routed)) {
        r.startAnchor = side[0]
        r.endAnchor = side[1]
      }
      if (back) {
        const lateral = vertical ? 'x' : 'y'
        const bottom = z[lateral] >= (vertical ? mx : my)
        r.startAnchor = r.endAnchor = vertical ? (bottom ? 'right' : 'left') : bottom ? 'bottom' : 'top'
        r.mode = 'nodes'
      }
      const line = item(arrows, 'arrow', 0, 0, 1, 1, {
        from: u.id,
        to: v.id,
        color: e.color || s.line,
        weight: clamp(2.35 * f, 0.1, 100),
        route: r,
        layerName: (
          a.find((t) => t.id === e.from).title +
          ' → ' +
          a.find((t) => t.id === e.to).title
        ).slice(0, 100),
      })
      Routes.update(line, lookupShape, shapes)
      if (back) {
        const [a, b] = Routes.ends(line)
        const margin = vertical
          ? r.startAnchor === 'right'
            ? W - pad * 0.48
            : pad * 0.48
          : r.startAnchor === 'bottom'
            ? H - pad * 0.48
            : y0 * 0.98
        const poly = vertical
          ? [
              [margin, a[1]],
              [margin, b[1]],
            ]
          : [
              [a[0], margin],
              [b[0], margin],
            ]
        r.nodes = poly.map((p) => Routes.along(a, b, p))
      }
      if (e.label) {
        const dist = Math.hypot(line.w, line.h)
        const maxW = Math.max(dist * 0.95, (graph && !vertical ? 70 : 60) * f)
        r.labelSize = clamp(Math.min(r.labelSize, maxW / Math.max(1, e.label.length * 0.62)), 4, 300)
        if (r.labelSize * e.label.length * 0.56 > maxW * 1.1)
          warnings.push('Shorten “' + e.label + '” or increase diagram spacing.')
      }
    }
  const things = [...shapes, ...arrows, ...fg]
  const sizes = things.filter((t) => t.kind === 'text').map((t) => t.fs)
  if (Math.min(...sizes) < 8)
    warnings.push('Some text is smaller than 8 px. Enlarge the diagram or shorten the labels.')
  return { things, nodes, edges: edges.map((e) => ({ ...e, visible })), warnings: [...new Set(warnings)] }
}
