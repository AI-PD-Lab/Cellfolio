// Exclusions belong to the artwork. Projected polygons only live on the
// in-memory frame so a slice can be drawn without serializing source geometry.
const TextWrap = (() => {
  const exclusions = Symbol.for('cellfolio.text-exclusions')
  const modes = ['square', 'tight', 'through', 'jump', 'ellipse', 'custom']
  const shapes = ['box', 'ellipse', 'diamond', 'hexagon', 'custom']
  const sides = ['both', 'left', 'right', 'larger']
  const square = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ]
  const ellipse = Array.from({ length: 80 }, (_, i) => [
    0.5 + 0.5 * Math.cos((i * Math.PI) / 40),
    0.5 + 0.5 * Math.sin((i * Math.PI) / 40),
  ])
  const shapesByName = {
    box: square,
    ellipse,
    diamond: [
      [0.5, 0],
      [1, 0.5],
      [0.5, 1],
      [0, 0.5],
    ],
    hexagon: [
      [0.23, 0],
      [0.77, 0],
      [1, 0.5],
      [0.77, 1],
      [0.23, 1],
      [0, 0.5],
    ],
  }
  const check = (v, m = 'Check the text wrap settings.') => {
    if (!v) throw Error(m)
  }
  const num = (v, a, b) => {
    check(Number.isFinite(v) && v >= a && v <= b, 'Use a value between ' + a + ' and ' + b + '.')
    return v
  }
  const choice = (v, all) => {
    check(all.includes(v), 'Choose ' + all.join(', ') + '.')
    return v
  }
  function keys(v, fields) {
    check(v && typeof v === 'object' && !Array.isArray(v))
    for (const k of Object.keys(v))
      check(fields.split(' ').includes(k), 'Unknown text wrap setting “' + k.slice(0, 40) + '”.')
  }
  const ruleKeys = 'mode side gap top bottom left right points targets'
  const areaKeys = 'shape points ignore minWidth'
  function polygon(v) {
    check(Array.isArray(v) && v.length >= 3 && v.length <= 256, 'Use 3–256 outline points.')
    const points = v.map((p) => {
      check(Array.isArray(p) && p.length === 2, 'Use an x,y pair for each outline point.')
      return p.map((n) => num(n, -2, 3))
    })
    const [x, y] = points[0]
    const b = points.find((p) => p[0] !== x || p[1] !== y)
    check(
      b && points.some((p) => Math.abs((b[0] - x) * (p[1] - y) - (b[1] - y) * (p[0] - x)) > 1e-8),
      'Draw an outline with some area.',
    )
    return points
  }
  function rule(v) {
    keys(v, ruleKeys)
    const gap = num(v.gap ?? 8, 0, 5000)
    const r = { mode: choice(v.mode ?? 'tight', modes), side: choice(v.side ?? 'both', sides) }
    for (const k of ['top', 'right', 'bottom', 'left']) r[k] = num(v[k] ?? gap, 0, 5000)
    if (r.mode === 'custom') r.points = polygon(v.points)
    if (v.targets != null) {
      check(
        Array.isArray(v.targets) &&
          v.targets.length > 0 &&
          v.targets.length <= 128 &&
          v.targets.every((k) => typeof k === 'string' && /^[\w-]{1,80}$/.test(k)) &&
          new Set(v.targets).size === v.targets.length,
        'Choose one or more distinct text frames.',
      )
      r.targets = v.targets.slice()
    }
    return r
  }
  function area(v) {
    keys(v, areaKeys)
    const shape = choice(v.shape ?? 'box', shapes)
    check(v.ignore == null || typeof v.ignore === 'boolean', 'Choose whether to ignore artwork.')
    return {
      shape,
      ignore: v.ignore ?? false,
      minWidth: num(v.minWidth ?? 0, 0, 5000),
      ...(shape === 'custom' ? { points: polygon(v.points) } : {}),
    }
  }
  function remap(items, ids, keep = false) {
    for (const o of items)
      if (o.wrapRule?.targets) {
        const targets = o.wrapRule.targets.map((k) => ids.get(k) || (keep ? k : null)).filter(Boolean)
        if (!targets.length) delete o.wrapRule
        else o.wrapRule.targets = targets
      }
  }
  const isFrame = (o) => o.kind === 'text' && o.typeset?.mode === 'frame'
  const affects = (o, t) =>
    !!(
      o !== t &&
      o.wrapRule &&
      o.textPin?.mode !== 'inline' &&
      !o.hidden &&
      !o.maskLayer &&
      o.opacity !== 0 &&
      (!o.wrapRule.targets || o.wrapRule.targets.includes(t.id))
    )
  function releaseMissing(items) {
    const ids = new Map(items.filter((t) => t.kind === 'text').map((t) => [t.id, t.id]))
    remap(items, ids)
  }
  const extent = (rings) => {
    let x = Infinity,
      y = Infinity,
      r = -Infinity,
      b = -Infinity
    for (const poly of rings)
      for (const p of poly) {
        x = Math.min(x, p[0])
        y = Math.min(y, p[1])
        r = Math.max(r, p[0])
        b = Math.max(b, p[1])
      }
    return { x, y, r, b }
  }
  function fromWorld(o, [x, y]) {
    const [u, v] = PlaneStudio.centerOffset(o, [x - o.x - o.w / 2, y - o.y - o.h / 2], true)
    return [u + o.w / 2, v + o.h / 2]
  }
  const project = (o, [x, y]) => PlaneStudio.projected(o, x * o.w, y * o.h)
  function outline(o, style = o.wrapRule?.mode) {
    if (style === 'custom') return [o.wrapRule.points.map((p) => project(o, p))]
    if (style === 'ellipse') return [ellipse.map((p) => project(o, p))]
    if (['tight', 'through'].includes(style)) {
      if (o.kind === 'ellipse') return [ellipse.map((p) => project(o, p))]
      if (o.kind === 'path' || o.kind === 'rect') {
        try {
          const tol = Math.max(0.12, Math.min(o.w, o.h) / 640)
          const rings = PathStudio.asLines(PathStudio.from(o), tol)
            .map((a) => a.points)
            .filter((p) => p.length > 2)
          if (rings.length && rings.reduce((v, r) => v + r.length, 0) <= 2600) return rings
        } catch {
          /* Unavailable path renderer or an extremely detailed path. */
        }
      }
    }
    const b = createGeometry().bounds(o)
    return [square.map(([x, y]) => [b.x + b.w * x, b.y + b.h * y])]
  }
  function relative(source) {
    if (source.wrapRule?.mode === 'custom') return polygon(source.wrapRule.points)
    check(
      ['rect', 'path', 'ellipse'].includes(source.kind),
      'Use a closed shape or trace an artwork outline first.',
    )
    const rings = outline(source, 'tight')
    const signedArea = (p) =>
      Math.abs(
        p.reduce((a, [x, y], i) => {
          const [u, v] = p[(i + 1) % p.length]
          return a + x * v - y * u
        }, 0),
      )
    const outer = rings.sort((a, b) => signedArea(b) - signedArea(a))[0]
    return polygon(
      outer
        .filter((p, i) => !(i % Math.ceil(outer.length / 128)))
        .map((p) => {
          const [x, y] = fromWorld(source, p)
          return [x / Math.max(0.001, source.w), y / Math.max(0.001, source.h)]
        }),
    )
  }
  function sampleArtwork(layer) {
    check(
      ['icon', 'image', 'path', 'ellipse', 'rect', 'table', 'diagram', 'chart'].includes(layer.kind) &&
        layer.w > 0 &&
        layer.h > 0,
      'Trace an icon, image, chart, diagram, table or closed shape.',
    )
    check(!layer.clips, 'Release any clipping masks before tracing the visible edge.')
    const shape = { ...layer, x: 0, y: 0, rot: 0, opacity: 1, hidden: false }
    delete shape.plane
    const scale = 420 / Math.max(shape.w, shape.h)
    check(Math.min(shape.w, shape.h) * scale >= 4, 'Choose a less narrow object.')
    return {
      scene: { name: 'Outline sample', w: shape.w, h: shape.h, things: [shape] },
      width: Math.max(4, Math.round(shape.w * scale)),
    }
  }
  function trace(rgba, w, h, { threshold = 24, ignoreWhite = false, detail = 32 } = {}) {
    check(
      Number.isInteger(threshold) && threshold >= 1 && threshold <= 255,
      'Use an opacity threshold from 1 to 255.',
    )
    check(typeof ignoreWhite === 'boolean', 'Choose whether to exclude white.')
    check(Number.isInteger(detail) && detail >= 4 && detail <= 60, 'Use 4–60 horizontal bands.')
    check(rgba?.length === w * h * 4 && w > 0 && h > 0, 'Missing artwork pixels.')
    const left = [],
      right = []
    for (let i = 0; i < detail; i++) {
      const lo = Math.floor((h * i) / detail),
        hi = Math.floor((h * (i + 1)) / detail)
      let l = w,
        r = 0
      for (let y = lo; y < hi; y++) {
        for (let x = 0; x < w; x++) {
          const k = (y * w + x) * 4
          if (
            rgba[k + 3] < threshold ||
            (ignoreWhite && Math.min(rgba[k], rgba[k + 1], rgba[k + 2]) >= 248)
          )
            continue
          l = Math.min(l, x)
          r = Math.max(r, x + 1)
        }
      }
      if (l >= r) continue
      const top = lo / h,
        bottom = hi / h
      left.push([l / w, top], [l / w, bottom])
      right.push([r / w, top], [r / w, bottom])
    }
    check(!!left.length, 'No visible edge. Lower the opacity threshold or include white.')
    // At a shared boundary take the outside edge of the two bands. A
    // shortcut is valid only when it keeps every occupied pixel inside.
    function envelope(list, dir) {
      const points = []
      for (const [x, y] of list) {
        const last = points.at(-1)
        if (last?.[1] === y) last[0] = dir * Math.max(dir * x, dir * last[0])
        else points.push([x, y])
      }
      const result = [points[0]]
      for (let i = 0; i < points.length - 1;) {
        const [x, y] = points[i]
        let end = i + 1
        for (let j = points.length - 1; j > i + 1; j--) {
          const [u, v] = points[j]
          let good = true
          for (let k = i + 1; k < j; k++) {
            const [a, b] = points[k]
            const diff = dir * (x + ((u - x) * (b - y)) / (v - y) - a)
            if (diff < -1e-8 || diff > 0.42 / detail) {
              good = false
              break
            }
          }
          if (good) {
            end = j
            break
          }
        }
        result.push(points[end])
        i = end
      }
      return result
    }
    return polygon(envelope(left, -1).concat(envelope(right, 1).reverse()))
  }
  function framePolygon(o) {
    const a = o.textArea
    return a?.shape === 'custom' ? a.points : shapesByName[a?.shape] || square
  }
  function capacity(page) {
    const rules = page.things.filter((o) => o.wrapRule)
    if (!rules.length) return
    check(rules.length <= 128, 'Use up to 128 wrapping objects on each artboard.')
    const frames = page.things.filter(isFrame)
    check(
      rules.reduce((n, o) => n + (o.wrapRule.targets?.length || frames.length), 0) <= 12000,
      'Use a smaller selection of frames to wrap around each object.',
    )
  }
  function prepare(doc, skipFloats = false) {
    for (const page of Artboards.records(doc)) {
      const items = page.things
      if (!items.some((o) => o.wrapRule || o[exclusions])) continue
      releaseMissing(items)
      const sources = items.filter(
        (o) => o.wrapRule && !(skipFloats && o.textPin) && o.opacity !== 0 && !o.hidden && !o.maskLayer,
      )
      const cache = new Map()
      let pointBudget = 350000
      const geo = createGeometry()
      for (const frame of items) {
        if (frame[exclusions]) delete frame[exclusions]
        if (!isFrame(frame) || frame.textArea?.ignore || !sources.length) continue
        const box = geo.bounds(frame),
          rules = []
        for (const source of sources) {
          if (!affects(source, frame)) continue
          let entry = cache.get(source)
          if (!entry) {
            const rings = outline(source),
              bounds = extent(rings)
            entry = { rings, bounds }
            cache.set(source, entry)
          }
          const { rings, bounds: b } = entry
          const r = source.wrapRule
          const margin = Math.max(r.top, r.right, r.bottom, r.left) * 8
          if (
            b.r + margin <= box.x ||
            b.x - margin >= box.x + box.w ||
            b.b + margin <= box.y ||
            b.y - margin >= box.y + box.h
          )
            continue
          const cost = rings.reduce((n, r) => n + r.length, 0)
          const simplified = pointBudget < cost
          if (!simplified) pointBudget -= cost
          const contours = simplified
            ? [square.map(([x, y]) => [b.x + (b.r - b.x) * x, b.y + (b.b - b.y) * y])]
            : rings
          const paths = contours.map((poly) => poly.map((p) => fromWorld(frame, p)))
          const rect = extent(paths)
          if (
            rect.x - r.left >= frame.w ||
            rect.r + r.right <= 0 ||
            rect.y - r.top >= frame.h ||
            rect.b + r.bottom <= 0
          )
            continue
          rules.push({
            ...r,
            simplified,
            rings: paths,
            bounds: rect,
            id: source.id,
            evenOdd: !!source.evenOdd,
          })
        }
        if (rules.length) frame[exclusions] = rules
      }
    }
  }
  const active = (o) => !!(o[exclusions]?.length || (o.textArea && o.textArea.shape !== 'box'))
  const related = (o) => (o[exclusions] || []).map((r) => r.id)
  function merge(list) {
    const out = []
    for (const [x, r] of list.sort((a, b) => a[0] - b[0])) {
      const last = out.at(-1)
      if (last && x <= last[1] + 1e-6) last[1] = Math.max(last[1], r)
      else if (r > x) out.push([x, r])
    }
    return out
  }
  function subtract(a, b) {
    const result = []
    let j = 0
    for (let [x, z] of a) {
      while (j < b.length && b[j][1] <= x) j++
      for (let i = j; i < b.length && b[i][0] < z; i++) {
        const [p, q] = b[i]
        if (x < p) result.push([x, p])
        x = Math.max(x, q)
        if (x >= z) break
      }
      if (x < z) result.push([x, z])
    }
    return result
  }
  // For each x a vertical segment can change between ink and background
  // only at an edge. Project every edge cut by the entire line band, then
  // use one scan line for the strips that contain no edges. This protects
  // ascenders and descenders even along sloped sides and through holes.
  function projectBand(rings, y0, y1, inside = false, evenOdd = false) {
    const mid = (y0 + y1) / 2,
      cross = [],
      edges = [],
      filled = []
    for (const poly of rings) {
      let a = poly.at(-1)
      for (const b of poly) {
        const [x, y] = a,
          [u, v] = b
        a = b
        if (Math.max(y, v) <= y0 || Math.min(y, v) >= y1) continue
        if (v === y) {
          edges.push([Math.min(x, u), Math.max(x, u)])
          continue
        }
        const at = (d) => x + (u - x) * ((d - y) / (v - y))
        const top = at(Math.max(y0, Math.min(y, v))),
          bottom = at(Math.min(y1, Math.max(y, v)))
        edges.push([Math.min(top, bottom), Math.max(top, bottom)])
        if (y > mid !== v > mid) cross.push([at(mid), y < v ? 1 : -1])
      }
    }
    let start,
      level = 0
    for (const [x, d] of cross.sort((a, b) => a[0] - b[0])) {
      if (level === 0) start = x
      level = evenOdd ? 1 - level : level + d
      if (level === 0 && x > start) filled.push([start, x])
    }
    return inside ? subtract(filled, merge(edges)) : merge(filled.concat(edges))
  }
  function layoutArea(o, t) {
    const shape = o.textArea?.shape
    if (!shape || shape === 'box') return null
    const pad = t.padding
    return [framePolygon(o).map(([x, y]) => [pad + x * (o.w - 2 * pad), pad + y * (o.h - 2 * pad)])]
  }
  function openings(o, inside, x, y, width, h) {
    const end = x + width
    let list = inside
      ? projectBand(inside, y, y + h, true, true)
          .map(([a, b]) => [Math.max(x, a), Math.min(end, b)])
          .filter(([a, b]) => b > a)
      : [[x, end]]
    for (const rule of o[exclusions] || []) {
      const b = rule.bounds
      if (!list.length) break
      if (
        y + h <= b.y - rule.top ||
        y >= b.b + rule.bottom ||
        x >= b.r + rule.right ||
        end <= b.x - rule.left
      )
        continue
      if (rule.mode === 'jump') return []
      let a = projectBand(rule.rings, y - rule.bottom, y + h + rule.top, false, rule.evenOdd)
      if (!a.length) continue
      if (rule.mode !== 'through') a = [[a[0][0], a.at(-1)[1]]]
      a = merge(a.map(([l, r]) => [l - rule.left, r + rule.right]))
      const l = a[0][0],
        r = a.at(-1)[1]
      if (r <= x || l >= end) continue
      if (rule.side === 'both') list = subtract(list, a)
      else {
        const left = list.map(([p, q]) => [p, Math.min(q, l)]).filter(([p, q]) => q > p)
        const right = list.map(([p, q]) => [Math.max(p, r), q]).filter(([p, q]) => q > p)
        const best = (z) => z.reduce((v, [p, q]) => Math.max(v, q - p), 0)
        list = rule.side === 'left' || (rule.side === 'larger' && best(left) >= best(right)) ? left : right
      }
    }
    const min = Math.max(1, o.textArea?.minWidth || Math.min(o.fs * 2.7, width * 0.22))
    return list.filter(([p, q]) => q - p >= min - 1e-6)
  }

  // Compose fragments on one shared baseline. Re-measure if character styles
  // expand the line vertically. Only the successful pass consumes the story.
  function layout(o, t, from, stream, width, deliver) {
    const inside = layoutArea(o, t)
    const columns = Array.from({ length: t.columns }, () => ({ height: 0, rows: [] }))
    const draw = [],
      ranges = []
    const height = Math.max(0, o.h - 2 * t.padding)
    const bottom = o.h - t.padding
    const first = t.padding
    let end = from,
      visible = 0,
      overflowX = false,
      spent = 0
    function band(x, y, probe, checkpoint) {
      let pitch = probe.pitch
      const room = (pitch) => openings(o, inside, x, y, width, pitch)
      const protect = probe.initial ? Math.max(0, probe.drop) : 0
      for (let round = 0; round < 6; round++) {
        stream.restore(checkpoint)
        if (y + pitch + protect > bottom + 1e-5) return null
        const slots = room(pitch + protect)
        const parts = []
        let top = 0,
          base = 0,
          h = 0
        for (let j = 0; j < slots.length && !stream.done; j++) {
          const [l, r] = slots[j],
            before = stream.save()
          const row = stream.next(r - l)
          // Do not divide a word just to occupy a narrow sliver if it can
          // start on the other side. Always make progress on very long words.
          if (
            row.width > row.available + 1e-5 ||
            (row.split && slots.slice(j + 1).some(([p, q]) => q - p > r - l))
          ) {
            stream.restore(before)
            continue
          }
          parts.push({ x: l, right: r, row })
          top = Math.max(top, row.top)
          base = Math.max(base, row.bottom)
          h = Math.max(h, row.pitch)
          if (row.newpara) break
        }
        if (!parts.length) return null
        const required = Math.max(top + base, h)
        if (required > pitch + 1e-5) {
          pitch = required
          continue
        }
        const last = parts.at(-1).row
        return {
          top: y,
          pitch,
          baseY: y + (pitch - top - base) / 2 + top,
          parts,
          checkpoint,
          end: last.end,
          newpara: last.newpara,
          after: last.after,
          keep: last.keep,
          together: last.together,
          widows: last.widows,
          orphans: last.orphans,
        }
      }
      stream.restore(checkpoint)
      return null
    }
    function respectBreaks(rows) {
      if (stream.done || rows.length < 2) return
      const prior = rows.at(-1)
      if (!prior.keep && !prior.together && prior.orphans <= 1 && prior.widows <= 1) return
      let pos = rows.length
      if (!prior.newpara) {
        let start = pos - 1
        while (start && !rows[start - 1].newpara) start--
        if (prior.together || pos - start < prior.orphans) pos = start
        else if (prior.widows > 1) {
          const after = stream.save()
          let n = 0
          while (n < prior.widows && !stream.done) {
            n++
            if (stream.next(width).newpara) break
          }
          stream.restore(after)
          const limit = pos - (prior.widows - n)
          pos = limit - start >= prior.orphans ? limit : start
        }
      }
      while (pos && rows[pos - 1].newpara && rows[pos - 1].keep) {
        pos--
        while (pos && !rows[pos - 1].newpara) pos--
      }
      if (pos > 0 && pos < rows.length) {
        stream.restore(rows[pos].checkpoint)
        rows.splice(pos)
      }
    }
    function column(i, offset) {
      const rows = []
      const x = t.padding + i * (width + t.gutter)
      let y = first + offset
      let probe, checkpoint
      while (!stream.done && y < bottom && spent++ < 12000) {
        if (!probe) {
          checkpoint = stream.save()
          probe = stream.next(width)
          stream.restore(checkpoint)
          const prev = rows.at(-1)
          if (prev?.newpara) y += prev.after + probe.before
        }
        if (y + probe.pitch > bottom + 1e-5) break
        const line = band(x, y, probe, checkpoint)
        if (!line) {
          stream.restore(checkpoint)
          y += Math.max(height / 600, probe.pitch / 2, 0.01)
          if (probe.width > probe.available + 0.0001) {
            overflowX = true
            break
          }
          continue
        }
        rows.push(line)
        y += line.pitch
        probe = null
      }
      if (i < t.columns - 1 || (o.flow && !o.flow.last)) respectBreaks(rows)
      return { rows, height: rows.length ? rows.at(-1).top + rows.at(-1).pitch - first : 0 }
    }
    for (let i = 0; i < columns.length && !stream.done; i++) {
      const start = stream.save()
      let col = column(i, 0)
      // Centering a paragraph can put it next to different artwork. Accept
      // a second layout only if all of its text still fits.
      if (stream.done && t.vertical !== 'top' && col.rows.length) {
        const saved = stream.save()
        const slack = height - col.height
        const shift = slack * (t.vertical === 'middle' ? 0.5 : 1)
        if (shift > 0.1) {
          stream.restore(start)
          const moved = column(i, shift)
          if (stream.done) col = moved
          else stream.restore(saved)
        }
      }
      for (const line of col.rows) {
        for (const { row, x, right } of line.parts) {
          deliver(draw, row, x, line.baseY)
          ranges.push({ left: x, right, top: line.top, height: line.pitch, end: row.end, column: i })
        }
        delete line.checkpoint
        end = line.end
        visible++
      }
      columns[i] = col
    }
    const overflow = !stream.done || overflowX
    let rows = visible
    while (!stream.done) {
      stream.next(width)
      rows++
    }
    return {
      glyphs: draw,
      rows,
      columns,
      visible,
      overflow,
      overflowX,
      end,
      ranges,
      required: Math.max(...columns.map((c) => c.height)) + 2 * t.padding,
    }
  }
  function frame(o) {
    check(o.kind === 'text' && !o.locked && !o.symbol, 'Choose an unlocked text frame outside a symbol.')
    check(!o.typeset || o.typeset.mode === 'frame', 'Choose a text box instead of a curved baseline.')
    if (!o.typeset) {
      o.typeset = TypeLayout.validate(
        { mode: 'frame', vertical: 'top', clip: true, font: 'inter' },
        o.text.length,
      )
      delete o.wraps
    }
    return o
  }
  function edit(doc, layers, opts = {}) {
    const { action = 'set', ...a } = opts
    check(
      layers.length && layers.every((o) => !o.locked && !o.symbol),
      'Choose one or more unlocked layers outside a symbol.',
    )
    if (action === 'set') {
      const settings = rule(a)
      if (settings.targets) {
        for (const id of settings.targets) {
          const o = doc.things.find((o) => o.id === id)
          check(o && !layers.includes(o), 'Choose separate text frames on this artboard.')
          frame(o)
        }
      }
      for (const o of layers) o.wrapRule = structuredClone(settings)
    } else if (action === 'clear') {
      keys(a, '')
      for (const o of layers) delete o.wrapRule
    } else if (action === 'frame') {
      for (const o of layers) frame(o).textArea = area(a)
    } else if (action === 'boundary') {
      keys(a, 'from')
      const o = doc.things.find((v) => v.id === a.from)
      check(o && !layers.includes(o), 'Choose a separate source shape on this artboard.')
      const points = relative(o)
      for (const item of layers) frame(item).textArea = area({ ...item.textArea, shape: 'custom', points })
    } else if (action === 'resetFrame') {
      keys(a, '')
      for (const o of layers) delete o.textArea
    } else throw Error('Use set, clear, frame, boundary or resetFrame.')
    return layers
  }
  function describe(o) {
    const result = {}
    if (o.wrapRule) result.wrapRule = o.wrapRule
    if (o.textArea) result.textArea = o.textArea
    if (o[exclusions]) result.around = related(o)
    const simple = o[exclusions]?.filter((r) => r.simplified)
    if (simple?.length) result.boundingBoxes = simple.map((r) => r.id)
    return result
  }
  function inspect(doc, options = {}) {
    const { object, lines = false, offset = 0, limit = 60 } = options
    check(
      Number.isInteger(offset) && offset >= 0 && Number.isInteger(limit) && limit > 0 && limit <= 250,
      'Request 1–250 lines at a time.',
    )
    check(!lines || object, 'Choose a frame to inspect its lines.')
    const items = object
      ? doc.things.filter((x) => x.id === object)
      : doc.things.filter((x) => x.wrapRule || isFrame(x))
    check(!object || items.length, 'Choose an existing layer.')
    const rows = []
    for (const o of items) {
      const data = { id: o.id, ...describe(o) }
      if (isFrame(o)) {
        const result = TypeLayout.layout(o)
        Object.assign(data, {
          visible: result.visible,
          overflow: result.overflow,
          end: result.end,
          start: o.flow?.from || 0,
        })
        if (lines) {
          const list = result.ranges || []
          data.fragments = list.slice(offset, offset + limit)
          data.total = list.length
          if (offset + limit < list.length) data.nextOffset = offset + limit
        }
      }
      rows.push(data)
    }
    return { items: rows }
  }
  const guide = () => ({
    actions: ['set', 'clear', 'frame', 'boundary', 'resetFrame'],
    boundary:
      'Copy the largest closed outline or traced edge from a source artwork ID in from. The chosen text frame retains its original position and dimensions.',
    modes,
    sides,
    shapes,
    set: 'On artwork. Use gap or top, right, bottom, left in frame px. Applies to all advanced frames on the same board or pass targets with frame IDs to wrap specific labels. These become text frames.',
    frame:
      'On text. Set shape, ignore (skip obstacles), and minWidth (0 for automatic). Linked text flows into the next frame when space runs out. Narrow openings are skipped.',
    modesHelp:
      'square uses the page bounds, tight the vector silhouette, through permits holes, jump skips the full row. ellipse and custom use local outlines. Custom points are normalized [x,y] pairs in the layer box.',
    inspect:
      'Use inspect_text_wrap to check the frame, its sources and up to 250 openings per request. Positions are local to the frame.',
  })
  return {
    guide,
    inspect,
    sampleArtwork,
    trace,
    capacity,
    describe,
    edit,
    frame,
    rule,
    area,
    outline,
    relative,
    framePolygon,
    project,
    fromWorld,
    remap,
    releaseMissing,
    prepare,
    active,
    layout,
    openings,
    projectBand,
    related,
    modes,
    shapes,
    sides,
    isFrame,
    affects,
  }
})()
