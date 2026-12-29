// Relational plots use real weights and explicit node indices. Every path, label
// and arrow is an ordinary vector mark in exported figures.
const FlowPlots = (() => {
  function check(p, valid, whole) {
    const [nodes, edges] = p.series,
      n = nodes.points.length,
      type = nodes.shape
    valid(
      p.series.length === 2 && nodes.labels?.length === n && n >= 2,
      'Use labeled nodes and connections.',
    )
    const index = (i) => whole(i, 0, n - 1)
    if (type === 'riverNode') {
      valid(
        edges.shape === 'riverLink' &&
          n <= 440 &&
          edges.points.length <= 3520 &&
          nodes.points.every(
            ([x, y, w, g]) => whole(x, 0, 11) && whole(y, 0, 59) && w > 0 && (g === 0 || g === 1),
          ),
        'Check the flow nodes.',
      )
      const maximum = Math.max(...nodes.points.map((v) => v[0]))
      const ord = new Set(nodes.points.map(([x, y]) => x * 60 + y))
      valid(
        maximum >= 1 &&
          ord.size === n &&
          (!p.categories || p.categories.length === maximum + 1) &&
          Array.from({ length: maximum + 1 }, (_, x) => ord.has(x * 60)).every(Boolean),
        'Check the flow stages.',
      )
      const ins = Array(n).fill(0),
        outs = Array(n).fill(0)
      for (const [a, b, v, l, r] of edges.points) {
        valid(
          index(a) &&
            index(b) &&
            index(l) &&
            index(r) &&
            nodes.points[a][0] + 1 === nodes.points[b][0] &&
            v > 0,
          'Check the flow links.',
        )
        ins[b] += v
        outs[a] += v
      }
      valid(
        nodes.points.every(([x, y, w], i) => Math.abs(w - Math.max(ins[i], outs[i])) <= 1e-7 * w),
        'Check flow balance.',
      )
    } else {
      valid(
        ['nodeChord', 'nodeMap', 'nodeArc'].includes(type) &&
          n <= 160 &&
          nodes.points.every(
            ([x, y, w, code]) => Math.abs(x) <= 10 && Math.abs(y) <= 10 && w >= 0 && whole(code, 0, n - 1),
          ),
        'Check the node data.',
      )
      const used = new Set()
      valid(
        edges.shape === 'nodeLink' &&
          edges.points.length <= 800 &&
          edges.points.every(([a, b, w, arrow]) => {
            used.add(a)
            used.add(b)
            return index(a) && index(b) && a !== b && w > 0 && (arrow === 0 || arrow === 1)
          }) &&
          used.size === n,
        'Check the connections.',
      )
    }
  }
  function inkFor(g, u, a, b) {
    const mode = g.s.flowColor || 'source'
    return mode === 'target' ? b : mode === 'neutral' ? g.mute : mode === 'mix' ? u.mix(a, b, 0.5) : a
  }
  function river(c, g, u) {
    const { W, top, bottom, fs, s, tone, bg, ink, path, xy, rect, label } = g
    const { p, sum, estimate, value, mix, clamp } = u
    const [a, e] = p.series
    const stages = Math.max(...a.points.map((t) => t[0])) + 1
    const titles = p.categories || [],
      ids = new Map()
    const rows = a.points.map(([x, y, w, ghost], i) => {
      const name = a.labels[i]
      if (!ghost && !ids.has(name)) ids.set(name, ids.size)
      return { i, x, y, w, ghost, name, incoming: [], outgoing: [], color: tone(ids.get(name) || 0).color }
    })
    const links = e.points.map(([a, b, w, l, r], i) => ({
      i,
      from: rows[a],
      to: rows[b],
      weight: w,
      ink: inkFor(g, u, rows[l].color, rows[r].color),
    }))
    for (const l of links) {
      l.from.outgoing.push(l)
      l.to.incoming.push(l)
    }
    const bands = Array.from({ length: stages }, (_, j) =>
      rows.filter((r) => r.x === j).sort((a, b) => a.y - b.y),
    )
    const size = Math.max(
      8,
      Math.min(fs, ((bottom - top) / Math.max(...bands.map((b) => b.length))) * 0.75),
    )
    const caption = (r) => r.name + (s.values ? '   ' + value(r.w) : '')
    const edge = (b) =>
      s.labels === false
        ? 15
        : Math.min(W * 0.185, Math.max(...b.map((r) => estimate(caption(r), size))) + 20)
    const begin = edge(bands[0]),
      end = W - edge(bands.at(-1)),
      step = (end - begin) / (stages - 1)
    const width = Math.min(s.nodeWidth ?? 15, step * 0.4)
    const t = top + 8 + (titles.length && s.labels !== false ? fs * 2.35 : 0)
    const height = bottom - 7 - t
    if (height < 45) throw Error('Use a taller graph or smaller labels.')
    const gap = Math.min(s.nodeGap ?? 17, (height * 0.45) / Math.max(1, ...bands.map((b) => b.length - 1)))
    const unit = Math.min(...bands.map((b) => (height - gap * (b.length - 1)) / sum(b, (v) => v.w)))
    for (const [i, band] of bands.entries()) {
      const x = begin + step * i
      if (titles.length && s.labels !== false)
        label(
          x,
          top + fs,
          titles[i],
          fs,
          'middle',
          ink,
          true,
          Math.min(step - 2, 2 * x - 8, 2 * (W - x) - 8),
        )
      let y = t + (height - gap * (band.length - 1) - unit * sum(band, (v) => v.w)) / 2
      for (const node of band) {
        const h = node.w * unit
        node.box = { x, y, h, w: node.ghost ? 0 : width }
        y += h + gap
      }
    }
    for (const v of rows) {
      const { x, y, h, w } = v.box
      let py = y + (h - unit * sum(v.incoming, (l) => l.weight)) / 2
      for (const l of v.incoming.sort((a, b) => a.from.y - b.from.y)) {
        l.b = [x - w / 2, py]
        py += l.weight * unit
      }
      py = y + (h - unit * sum(v.outgoing, (l) => l.weight)) / 2
      for (const l of v.outgoing.sort((a, b) => a.to.y - b.to.y)) {
        l.a = [x + w / 2, py]
        py += l.weight * unit
      }
    }
    for (const {
      a: [x, y],
      b: [r, b],
      weight,
      ink: color,
    } of links.sort((a, b) => b.weight - a.weight)) {
      const q = (r - x) * (s.curvature ?? 0.52)
      const h = unit * weight
      const d =
        'M' +
        xy(x, y) +
        'C' +
        xy(x + q, y) +
        ' ' +
        xy(r - q, b) +
        ' ' +
        xy(r, b) +
        'L' +
        xy(r, b + h) +
        'C' +
        xy(r - q, b + h) +
        ' ' +
        xy(x + q, y + h) +
        ' ' +
        xy(x, y + h) +
        'Z'
      const fill =
        s.fill === 'outline' ? 'none' : s.fill === 'solid' ? color : mix(bg, color, s.flowTint ?? 0.46)
      path(
        d,
        s.fill === 'outline' ? color : weight * unit < 1.6 ? fill : bg,
        s.fill === 'outline' ? 1 : 0.45,
        fill,
      )
    }
    for (const v of rows) {
      if (v.ghost) continue
      const { x, y, h, w } = v.box
      rect(x - w / 2, y, w, h, v.color, bg, 0.55, Math.min(w * 0.14, 2))
      if (s.labels === false) continue
      const last = v.x === stages - 1,
        first = v.x === 0
      const max = first || last ? Math.min(x, W - x) - w / 2 - 9 : step - w - 10
      const text = caption(v)
      const space = Math.min(estimate(text, size) + 6, max)
      const dy = y + h * 0.5
      const tx = first ? x - w / 2 - 7 : x + w / 2 + 7
      if (!first && !last) rect(tx - 3, dy - size * 0.67, space, size * 1.35, bg, 'none', 0, 2)
      if (max >= size * 1.2)
        label(tx, dy + size * 0.34, text, size, first ? 'end' : 'start', ink, false, max - 3)
    }
  }
  function chord(c, g, u) {
    const { s, bg, path, fs, tone, xy, label } = g
    const { p, key, tau, sum, rad, mix, estimate } = u
    const [a, e] = p.series
    const { r, cx, cy, angle, at, arc, strip, outside } = SpecialPlots.frame(
      g,
      u,
      key([]),
      Math.min(126, Math.max(...a.labels.map((v) => estimate(v, fs))) + 21),
      fs * 1.8,
    )
    const nodes = a.points.map(([x, y, w, id], i) => ({
      name: a.labels[i],
      i,
      color: tone(id).color,
      links: [],
    }))
    const links = e.points.map(([a, b, w]) => ({ a, b, w }))
    for (const l of links) {
      nodes[l.a].links.push(l)
      nodes[l.b].links.push(l)
    }
    const gap = Math.min((s.padAngle ?? 2) * rad, (tau * 0.42) / nodes.length)
    const unit = (tau - gap * nodes.length) / sum(links, (l) => l.w * 2)
    const d = r - Math.min(s.nodeWidth ?? 13, r * 0.35)
    let t = gap * 0.5
    for (const node of nodes) {
      const start = t
      const other = (l) => (node.i === l.a ? l.b : l.a)
      const delta = (l) => (other(l) - node.i + nodes.length) % nodes.length
      for (const l of node.links.sort((a, b) => delta(b) - delta(a))) {
        const end = t + l.w * unit
        l[node.i === l.a ? 'start' : 'end'] = [t, end]
        t = end
      }
      node.arc = [start, t]
      t += gap
    }
    const pull = s.curvature ?? 0.88
    const bend = (x, y) => 'C' + at(d * (1 - pull), x) + ' ' + at(d * (1 - pull), y) + ' ' + at(d, y)
    for (const l of links.sort((a, b) => b.w - a.w)) {
      const [x, y] = l.start,
        [u0, v] = l.end
      const col = inkFor(g, u, nodes[l.a].color, nodes[l.b].color)
      const fill =
        s.fill === 'outline' ? 'none' : s.fill === 'solid' ? col : mix(bg, col, s.flowTint ?? 0.56)
      const line = 'M' + at(d, x) + arc(d, x, y) + bend(y, u0) + arc(d, u0, v) + bend(v, x) + 'Z'
      path(line, s.fill === 'outline' ? col : bg, s.fill === 'outline' ? 1.1 : 0.65, fill)
    }
    for (const n of nodes) {
      const [a, b] = n.arc
      strip(a, b, d + 1.5, r, n.color, bg, 0.6)
      const title = n.name + (s.values ? ' ' + u.value(sum(n.links, (l) => l.w)) : '')
      if (s.labels !== false && (b - a) * r > fs * 0.75) outside((a + b) / 2, title, r + fs * 0.9, fs, true)
    }
  }
  function network(c, g, u) {
    const { s, fs, W, top, bottom, path, xy, marker, label, ink, bg, tone, line } = g
    const { p, shape, mix, value, estimate, clamp } = u
    const [a, e] = p.series
    const arc = shape === 'nodeArc'
    const limit = Math.max(...a.points.map((v) => v[2])) || 1
    const maxW = Math.max(...e.points.map((v) => v[2]))
    const radius = Math.min(
      s.nodeRadius ?? (arc ? 10 : 17),
      arc ? (0.29 * W) / a.points.length : (bottom - top) * 0.09,
    )
    const inset = radius + 10
    const low = bottom - inset - (s.labels !== false ? fs * 1.7 : 0)
    const mid = (low + top + inset) * 0.5
    const xs = a.points.map((v) => v[0]),
      ys = a.points.map((v) => v[1])
    const minX = Math.min(...xs),
      maxX = Math.max(...xs),
      minY = Math.min(...ys),
      maxY = Math.max(...ys)
    const equal = s.equal ?? p.equal
    const scale = Math.min((W - 2 * inset) / (maxX - minX || 1), (low - top - inset) / (maxY - minY || 1))
    const nodes = a.points.map(([u0, v0, w, group], i) => {
      const x = arc
        ? (W * (i + 0.5)) / a.points.length
        : equal
          ? W / 2 + (u0 - (minX + maxX) * 0.5) * scale
          : inset + (W - 2 * inset) * (maxX > minX ? (u0 - minX) / (maxX - minX) : 0.5)
      const y = arc
        ? low
        : equal
          ? mid - (v0 - (minY + maxY) * 0.5) * scale
          : top + inset + (low - top - inset) * (maxY > minY ? (maxY - v0) / (maxY - minY) : 0.5)
      return {
        x,
        y,
        r: radius * Math.sqrt(0.22 + (0.78 * w) / limit),
        color: tone(group).color,
        name: a.labels[i],
      }
    })
    const reverse = new Set(e.points.map(([i, j]) => i + '-' + j))
    const longest = arc ? (Math.max(...e.points.map(([i, j]) => Math.abs(i - j))) * W) / nodes.length : W
    const schedule = []
    for (const [i, j, w, directed] of e.points.slice().sort((x, y) => y[2] - x[2])) {
      const A = nodes[i],
        B = nodes[j]
      const tint = inkFor(g, u, A.color, B.color)
      const col = mix(bg, tint, s.flowTint ?? 0.69)
      const dx = B.x - A.x,
        dy = B.y - A.y,
        len = Math.hypot(dx, dy)
      if (len < 0.01) continue
      const width = (s.weight ?? 3) * Math.sqrt(w / maxW)
      const curve = arc
        ? Math.max(0.05, s.curvature ?? 0.91)
        : (s.curvature ?? (reverse.has(j + '-' + i) ? 0.18 : 0))
      const lift = arc
        ? Math.min((low - top) * 0.92, Math.sqrt(Math.abs(dx) / longest) * (low - top) * curve)
        : 0
      const px = arc ? (A.x + B.x) * 0.5 : (A.x + B.x) * 0.5 + dy * curve
      const py = arc ? low - 2 * lift : (A.y + B.y) * 0.5 - dx * curve
      const dir = Math.atan2(B.y - py, B.x - px)
      const start = Math.atan2(py - A.y, px - A.x)
      const x1 = A.x + Math.cos(start) * A.r,
        y1 = A.y + Math.sin(start) * A.r
      const x2 = B.x - Math.cos(dir) * B.r,
        y2 = B.y - Math.sin(dir) * B.r
      const head = directed && s.arrows !== false ? Math.min(len * 0.22, Math.max(6, width * 3.35)) : 0
      const ex = x2 - Math.cos(dir) * head * 0.69,
        ey = y2 - Math.sin(dir) * head * 0.69
      path(
        'M' + xy(x1, y1) + 'Q' + xy(px, py) + ' ' + xy(ex, ey),
        col,
        Math.max(0.55, width),
        'none',
        s.pattern,
      )
      if (head) {
        path(
          'M' +
            xy(x2, y2) +
            'L' +
            xy(x2 - head * Math.cos(dir - 0.39), y2 - head * Math.sin(dir - 0.39)) +
            'L' +
            xy(x2 - head * Math.cos(dir + 0.39), y2 - head * Math.sin(dir + 0.39)) +
            'Z',
          col,
          0.65,
          col,
        )
      }
      if (s.values)
        schedule.push(() => {
          const x = 0.25 * x1 + 0.5 * px + 0.25 * ex,
            y = 0.25 * y1 + 0.5 * py + 0.25 * ey
          const title = value(w),
            size = fs * 0.81
          const width = estimate(title, size) + 5
          rectText(x, y, title, size, width)
        })
    }
    function rectText(x, y, title, size, width) {
      g.rect(x - width / 2, y - size * 0.65, width, size * 1.28, bg, 'none', 0, 2)
      label(x, y + size * 0.31, title, size, 'middle', ink, false, width)
    }
    schedule.forEach((fn) => fn())
    nodes.forEach((o) => {
      const r = o.r
      marker(o.x, o.y, r + 1.4, 'circle', bg)
      marker(o.x, o.y, r, 'circle', o.color, s.hollow)
    })
    if (s.labels !== false) {
      for (const o of nodes) {
        const size = Math.min(fs, arc ? (W / a.points.length) * 0.72 : fs)
        const inside = !arc && estimate(o.name, size) <= o.r * 1.64 && size <= o.r * 1.48
        if (inside)
          label(
            o.x,
            o.y + size * 0.35,
            o.name,
            size,
            'middle',
            s.hollow ? ink : u.shade(o.color),
            true,
            o.r * 1.7,
          )
        else {
          const width = Math.min(arc ? W / a.points.length - 3 : W * 0.29, estimate(o.name, size) + 5)
          const px = clamp(o.x, width / 2 + 3, W - width / 2 - 3)
          rectText(px, o.y + o.r + size * 0.92, o.name, size, width)
        }
      }
    }
  }
  SpecialPlots.register(
    'flows',
    { riverNode: 4, riverLink: 5, nodeMap: 4, nodeChord: 4, nodeArc: 4, nodeLink: 4 },
    check,
    (c, g, u) => {
      if (u.shape === 'riverNode') river(c, g, u)
      else if (u.shape === 'nodeChord') chord(c, g, u)
      else network(c, g, u)
    },
  )

  function setCheck(p, valid, whole) {
    const [main, counts] = p.series,
      n = p.categories?.length
    valid(
      p.series.length === 2 &&
        ['setVenn', 'setColumns'].includes(main.shape) &&
        counts.shape === 'setTotals' &&
        whole(n, 2, main.shape === 'setVenn' ? 3 : 12),
      'Check the membership data.',
    )
    valid(
      counts.points.length === n &&
        counts.points.every(([i, n], j) => i === j && whole(n, 0, 1000000)) &&
        main.points.length <= 80 &&
        new Set(main.points.map((a) => a[0])).size === main.points.length &&
        main.points.every(([i, m]) => whole(i, 0, 2 ** n - 1) && whole(m, 0, 1000000)),
      'Check the set counts.',
    )
  }
  function venn(c, g, u) {
    const { W, top, bottom, s, fs, ink, bg, tone, path, xy, label } = g
    const { p, mix, value, fmt } = u
    const keys = p.categories
    const count = new Map(p.series[0].points)
    const three = keys.length === 3
    const centers = three
      ? [
          [-0.55, -0.34],
          [0.55, -0.34],
          [0, 0.61],
        ]
      : [
          [-0.54, 0],
          [0.54, 0],
        ]
    const r = Math.min((W - 60) / 3.2, (bottom - top - 4.1 * fs) / (three ? 2.95 : 2))
    if (r < 27) throw Error('Use a larger figure or reduce the text size.')
    const cx = W * 0.5,
      cy = (top + bottom) / 2 - (three ? 0.14 * r : 0)
    const at = (v) => [cx + v[0] * r, cy + v[1] * r]
    const q = (v) => xy(...at(v)),
      arc = (v) => 'A' + fmt(r) + ' ' + fmt(r) + ' 0 0 1 ' + q(v)
    const circle = (x, y) => 'M' + q([x - 1, y]) + arc([x + 1, y]) + arc([x - 1, y]) + 'Z'
    const tint = (i) => tone(i).color
    const amount = s.fill === 'outline' ? 0 : s.fill === 'solid' ? 0.83 : (s.flowTint ?? 0.28)
    const fills = {}
    const paint = (key, d, col, t) => {
      const fill = mix(bg, col, Math.min(1, t))
      fills[key] = fill
      path(d, 'none', 0, fill)
    }
    centers.forEach(([x, y], i) => paint(1 << i, circle(x, y), tint(i), amount))
    const inner = []
    for (let i = 0; i < keys.length; i++)
      for (let j = i + 1; j < keys.length; j++) {
        const [x, y] = centers[i],
          [ox, oy] = centers[j]
        const a = Math.atan2(oy - y, ox - x),
          d = Math.hypot(oy - y, ox - x),
          delta = Math.acos(d / 2)
        const point = (t) => [x + Math.cos(t), y + Math.sin(t)]
        const start = point(a - delta),
          end = point(a + delta)
        const col = mix(tint(i), tint(j), 0.5)
        paint((1 << i) | (1 << j), 'M' + q(start) + arc(end) + arc(start) + 'Z', col, amount * 1.72)
        if (three) inner.push(Math.hypot(...start) < Math.hypot(...end) ? start : end)
      }
    if (three) {
      inner.sort(([x, y], [a, b]) => Math.atan2(y, x) - Math.atan2(b, a))
      paint(
        7,
        'M' + q(inner[0]) + arc(inner[1]) + arc(inner[2]) + arc(inner[0]) + 'Z',
        mix(mix(tint(0), tint(1), 0.5), tint(2), 0.333),
        amount * 2.35,
      )
    }
    if (s.fill !== 'solid') centers.forEach(([x, y], i) => path(circle(x, y), tint(i), s.weight ?? 1.8))
    const positions = three
      ? [
          [0, 0],
          [-1, -0.58],
          [1, -0.58],
          [0, -0.8],
          [0, 1.15],
          [-0.62, 0.35],
          [0.62, 0.35],
          [0, -0.025],
        ]
      : [
          [0, 0],
          [-1, 0],
          [1, 0],
          [0, 0],
        ]
    for (const [key, n] of count) {
      if (!key) {
        label(W - 16, bottom - 5, 'Outside  ' + value(n), fs * 0.85, 'end', ink, false, W * 0.25)
        continue
      }
      const [x, y] = at(positions[key])
      const text = value(n)
      const size = Math.max(7, Math.min(fs * 1.16, r * 0.22, (r * 0.58) / Math.max(1, u.estimate(text, 1))))
      label(x, y + size * 0.35, text, size, 'middle', u.shade(fills[key]), true, r * 0.7)
    }
    if (s.labels !== false)
      keys.forEach((v, i) => {
        const [x, y] = at([i === 2 ? 0 : i === 0 ? -1.03 : 1.03, i === 2 ? 1.61 : three ? -1.34 : -1])
        const title = v + (s.setTotals ? '  (' + value(p.series[1].points[i][1]) + ')' : '')
        label(
          x,
          i === 2 ? y + fs * 1.35 : y - fs * 0.55,
          title,
          fs,
          'middle',
          ink,
          true,
          Math.min(W * 0.46, 2 * x - 15, 2 * (W - x) - 15),
        )
      })
  }
  function upset(c, g, u) {
    const { s, W, fs, ink, mute, bg, hair, top, bottom, tone, rect, label, marker, line } = g
    const { p, value, estimate, mix } = u
    const names = p.categories,
      cells = p.series[0].points,
      totals = p.series[1].points
    const margin = Math.min(W * 0.26, Math.max(...names.map((v) => estimate(v, fs))) + 19)
    const left = margin + (s.setTotals === false ? 8 : W * 0.19)
    const step = (W - left - 14) / cells.length
    const row = Math.min(fs * 2.15, ((bottom - top) * 0.48) / names.length)
    const y0 = bottom - names.length * row - 6
    const base = y0 - 12
    const height = base - top - fs * 1.95
    const size = Math.min(fs, row * 0.7)
    const number = Math.min(fs * 0.9, step * 0.63)
    const maxTotal = Math.max(1, ...totals.map((v) => v[1]))
    const totalPad = Math.max(26, ...totals.map((v) => estimate(value(v[1]), size * 0.86) + 12))
    const peak = Math.max(1, ...cells.map((v) => v[1]))
    const dot = Math.min(row, step) * 0.29
    const X = (j) => left + (j + 0.5) * step,
      Y = (i) => y0 + (i + 0.5) * row
    const bw = step * (s.barWidth ?? 0.7)
    for (const [i, n] of totals) {
      const y = Y(i)
      if (!(i % 2)) rect(left, y - row / 2, step * cells.length, row, mix(hair, bg, 0.59))
      label(left - 8, y + size * 0.33, names[i], size, 'end', ink, true, margin - 11)
      if (s.setTotals !== false) {
        const width = (Math.max(5, left - margin - totalPad) * n) / maxTotal
        rect(left - margin - width, y - row * 0.255, width, row * 0.51, tone(i).color)
        label(
          left - margin - width - 4,
          y + size * 0.31,
          value(n),
          size * 0.86,
          'end',
          mute,
          false,
          Math.max(13, left - margin - width - 5),
        )
      }
      cells.forEach(([mask], j) => {
        if (!(mask & (1 << i))) marker(X(j), y, dot * 0.76, 'circle', hair)
      })
    }
    line(left, base, W - 14, base, mute, 1.2)
    if (s.labels !== false) {
      label(left - 10, base - height * 0.62, 'Intersection', fs * 0.95, 'end', ink, true, left - 15)
      label(left - 10, base - height * 0.62 + fs * 1.3, 'size', fs * 0.95, 'end', ink, true, left - 15)
    }
    cells.forEach(([mask, n], i) => {
      const x = X(i),
        h = (n * height) / peak
      const ids = totals.map((v) => v[0]).filter((k) => mask & (1 << k))
      const col = s.colorByPoint ? tone(i).color : g.accent
      rect(x - bw / 2, base - h, bw, h, col)
      if (ids.length) {
        line(x, Y(ids[0]), x, Y(ids.at(-1)), ink, Math.min(2.8, dot * 0.6))
        for (const k of ids) marker(x, Y(k), dot, 'circle', s.colorByPoint ? col : ink)
      }
      if (s.values !== false && number >= 6)
        label(x, base - h - 5, value(n), number, 'middle', ink, false, step - 1)
    })
  }
  SpecialPlots.register('sets', { setColumns: 2, setTotals: 2, setVenn: 2 }, setCheck, (c, g, u) =>
    u.shape === 'setVenn' ? venn(c, g, u) : upset(c, g, u),
  )
  function mosaicCheck(p, valid, whole) {
    const n = p.categories?.length
    valid(
      whole(n, 2, 50) &&
        p.series.length <= 30 &&
        p.series.every(
          (a) =>
            a.shape === p.series[0].shape &&
            a.points.length === n &&
            a.points.every(([x, y], i) => x === i && y >= 0),
        ),
      'Check the contingency table.',
    )
  }
  function mosaic(c, g, u) {
    const { s, W, fs, bg, ink, hair, label, rect } = g
    const { p, active, key, sum, mix, shade, value, shape } = u
    const residual = shape === 'mosaicResid'
    const k = key(active.map((a) => ({ ...a, shape: 'bar' })))
    const t = k.top + 5,
      low = k.bottom - fs * 1.9
    const n = p.categories.length
    const left = 14,
      right = k.right - (residual && s.colorKey !== false ? 91 : 0)
    const cols = p.categories.map((v, i) => sum(active, (a) => a.points[i][1]))
    const total = sum(cols)
    if (!total || cols.some((y) => y <= 0)) throw Error('Leave a positive total in every group.')
    const high = Math.max(1, ...active.flatMap((a) => a.points.map((v) => Math.abs(v[2]))))
    const ramp = MatrixPlots.scale(g, u, [-high, high])
    const gap = s.tileGap ?? 3
    let x = left
    for (const [j, col] of cols.entries()) {
      const w = (col / total) * (right - left)
      let y = t
      for (const row of active) {
        const [, v, r] = row.points[j]
        const h = (v / col) * (low - t)
        const pad = Math.min(gap, w * 0.45, h * 0.45)
        const fill = residual ? ramp.color(r) : row.color
        rect(x + pad * 0.5, y + pad * 0.5, w - pad, h - pad, fill)
        if (h > fs * 1.5 && w > 20) {
          const name = s.labels !== false && residual ? row.name : ''
          const text = s.values ? value(v) : ''
          const z = shade(fill)
          const fitted = Math.min(fs, (w - 5) / Math.max(1, u.estimate(name, 1)))
          if (name && fitted >= 7)
            label(
              x + w / 2,
              y + h / 2 + (text && h > fs * 2.6 ? -0.18 : 0.32) * fitted,
              name,
              fitted,
              'middle',
              z,
              true,
              w - 4,
            )
          if (text && (!name || h > fs * 2.6))
            label(
              x + w / 2,
              y + h / 2 + (name ? 1.02 : 0.32) * fs,
              text,
              fs * 0.94,
              'middle',
              z,
              false,
              w - 10,
            )
        }
        y += h
      }
      label(x + w * 0.5, low + fs * 1.22, p.categories[j], fs, 'middle', ink, true, w - 4)
      x += w
    }
    if (residual) ramp.legend(right + 17, t + 4, low - t - 14, 80, 'Residual')
    k.draw()
  }
  SpecialPlots.register('mosaic', { mosaicResid: 3, mosaicRaw: 3 }, mosaicCheck, mosaic)
  return { river, chord, network }
})()
