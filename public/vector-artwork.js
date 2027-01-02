// Keep long runs of simple curves together, without rasterization.
// Every subpath keeps its own paint, local coordinates and part number.
// Text, filters, clipping, live shapes and nested folders stay separate.
const VectorArtwork = (() => {
  const policies = { auto: 'Automatic', parts: 'Group as editable parts', layers: 'Separate layers' }
  const check = (v, m = 'Check the vector artwork.') => {
    if (!v) throw Error(m)
  }
  const num = (v, lo = 0, hi = 1) => {
    check(Number.isFinite(v) && v >= lo && v <= hi)
    return v
  }
  const pick = (v, list) => {
    check(list.includes(v))
    return v
  }
  const color = (c) => {
    check(typeof c === 'string' && /^#[a-fA-F0-9]{6}$/.test(c))
    return c
  }
  const safe = (s) => typeof s === 'string' && s.length > 0 && s.length <= 100 && !/[\u0000-\u001f]/.test(s)
  const bound = 12000
  const maxChars = 8 * 1024 * 1024
  const caps = ['butt', 'square', 'round'],
    joins = ['miter', 'round', 'bevel']
  const mul = ([a, b, c, d, e, f], [u, v, w, x, y, z]) => [
    a * u + c * v,
    b * u + d * v,
    a * w + c * x,
    b * w + d * x,
    a * y + c * z + e,
    b * y + d * z + f,
  ]
  const move = (x, y) => [1, 0, 0, 1, x, y]
  const stretch = (x, y) => [x, 0, 0, y, 0, 0]
  const point = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]
  const rotate = (deg, x, y) => {
    const t = (deg * Math.PI) / 180,
      c = Math.cos(t),
      s = Math.sin(t)
    return [c, s, -s, c, x - c * x + s * y, y - s * x - c * y]
  }
  const scaled = (m) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]))
  const gradientKeys = ['type', 'start', 'end', 'radius', 'spread', 'interpolation', 'stops']
  function gradientFields(value) {
    return Object.fromEntries(gradientKeys.filter((k) => value[k] != null).map((k) => [k, value[k]]))
  }
  function gradient(v, ink) {
    check(
      ink &&
        v &&
        ['linear', 'radial'].includes(v.type) &&
        Array.isArray(v.stops) &&
        Object.keys(v).every((k) => gradientKeys.includes(k)),
      'Check the vector part gradient.',
    )
    const p = Appearance.paint({ ...v, kind: 'fill' })
    p.stops[0][1] = ink
    return gradientFields(p)
  }
  // Budget the interpolated SVG too. A curved transition may need
  // 24 samples while a straight sRGB interval needs just one.
  function gradientCost(v) {
    if (!v) return 0
    return v.stops.reduce(
      (size, s, i) =>
        size +
        (i === v.stops.length - 1 || ((v.interpolation ?? 'srgb') === 'srgb' && (s[3] ?? 0.5) === 0.5)
          ? 1
          : 24),
      0,
    )
  }
  const maxStops = 64000
  function validate(v) {
    check(
      Array.isArray(v?.paths) && v.paths.length > 0 && v.paths.length <= bound,
      'Choose 1 to 12,000 vector parts.',
    )
    let count = 0,
      stops = 0
    const paths = v.paths.map((row) => {
      check(
        row &&
          typeof row.d === 'string' &&
          row.d.length < 1000000 &&
          (count += row.d.length) <= maxChars &&
          /^[Mm][MmZzLlHhVvCcSsQqTtAa0-9eE+.,\s-]+$/.test(row.d),
        'Check the vector part geometry.',
      )
      check(Array.isArray(row.matrix) && row.matrix.length === 6)
      const p = { d: row.d, matrix: row.matrix.map((x) => num(x, -1e8, 1e8)) }
      if (row.name != null) {
        check(safe(row.name))
        p.name = row.name
      }
      if (row.fill != null) p.fill = color(row.fill)
      if (row.stroke != null) {
        p.stroke = color(row.stroke)
        p.width = num(row.width, 1e-8, 5e6)
        p.cap = pick(row.cap || 'butt', caps)
        p.join = pick(row.join || 'miter', joins)
        if (row.dashes != null) {
          check(
            Array.isArray(row.dashes) &&
              row.dashes.length > 0 &&
              row.dashes.length <= 32 &&
              row.dashes.some((v) => v > 0),
          )
          p.dashes = row.dashes.map((v) => num(v, 0, 5e7))
          p.phase = num(row.phase ?? 0, -5e7, 5e7)
        }
      }
      for (const field of ['fill', 'stroke']) {
        const k = field + 'Gradient'
        if (row[k] == null) continue
        p[k] = gradient(row[k], p[field])
        check(
          (stops += gradientCost(p[k])) <= maxStops,
          'Reduce the number of gradient stops in this artwork.',
        )
      }
      if (row.evenOdd === true) p.evenOdd = true
      for (const k of ['opacity', 'fillOpacity', 'strokeOpacity']) if (row[k] != null) p[k] = num(row[k])
      check(p.stroke || p.fill, 'Each vector part needs a fill or a stroke.')
      return p
    })
    return { w: num(v.w, 0.0001, 50000), h: num(v.h, 0.0001, 50000), paths }
  }
  const escapeValue = (s) =>
    String(s).replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c],
    )
  function markup(v, prefix = 'cf-vector-paint-') {
    let body = '',
      defs = ''
    check(/^[A-Za-z][A-Za-z0-9_-]*$/.test(prefix))
    for (const [slot, p] of v.paths.entries()) {
      const paint = (k) => {
        const g = p[k + 'Gradient']
        if (!g) return p[k] || 'none'
        const token = prefix + 'part-' + slot + '-' + k
        defs += Appearance.paintSource(g, token, p[k], 1)
        return 'url(#' + token + ')'
      }
      const attrs = [
        ['d', p.d],
        ['transform', 'matrix(' + p.matrix.join(' ') + ')'],
        ['data-name', p.name],
        ['fill', paint('fill')],
        ['fill-rule', p.evenOdd ? 'evenodd' : undefined],
        ['fill-opacity', p.fillOpacity],
        ['stroke', paint('stroke')],
        ['stroke-width', p.width],
        ['stroke-opacity', p.strokeOpacity],
        ['stroke-linecap', p.cap],
        ['stroke-linejoin', p.join],
        ['stroke-dasharray', p.dashes?.join(' ')],
        ['stroke-dashoffset', p.phase || undefined],
        ['opacity', p.opacity],
      ]
      body +=
        '<path' +
        attrs
          .filter(([, v]) => v != null)
          .map(([k, v]) => ' ' + k + '="' + escapeValue(v) + '"')
          .join('') +
        '/>'
    }
    return (defs ? '<defs>' + defs + '</defs>' : '') + body
  }
  function local(o) {
    const pos = mul(move(o.x, o.y), rotate(o.rot || 0, o.w / 2, o.h / 2))
    return mul(pos, mul(stretch(o.w, o.h), o.matrix))
  }
  function basic(o) {
    if (
      o.kind !== 'path' ||
      o.parametric ||
      o.construction ||
      o.gradient ||
      o.plane ||
      o.clipDrawing ||
      o.appearance?.masks?.length ||
      o.appearance?.effects?.length ||
      (o.blend && o.blend !== 'normal') ||
      o.pins ||
      o.wrapRule ||
      o.textPin ||
      o.sequence ||
      o.figStage ||
      o.symbol ||
      o.link ||
      o.contour ||
      o.pattern ||
      o.tag ||
      !o.matrix
    )
      return
    const m = local(o)
    const scale = scaled(m)
    if (!(scale > 1e-8) || m.some((x) => !Number.isFinite(x) || Math.abs(x) > 1e8)) return
    let paints = o.appearance?.paints
    if (paints == null) {
      paints = []
      if (!o.noFill) paints.push({ kind: 'fill', type: 'solid', color: o.color || '#27324c' })
      if (o.stroke && (o.weight ?? 3) > 0)
        paints.push({
          kind: 'stroke',
          type: 'solid',
          color: o.stroke,
          primary: true,
          width: (o.weight ?? 3) * scale,
          cap: o.cap || 'butt',
          join: o.join || 'miter',
          dashes: o.dashes?.map((n) => n * scale),
        })
    }
    if (
      !paints.length ||
      paints.length > 2 ||
      (paints.length === 2 && (paints[0].kind !== 'fill' || paints[1].kind !== 'stroke'))
    )
      return
    const row = { matrix: m, d: o.d }
    if (o.layerName && safe(o.layerName)) row.name = o.layerName
    if (o.opacity != null && o.opacity !== 1) row.opacity = o.opacity
    if (o.evenOdd) row.evenOdd = true
    for (const p of paints) {
      if (
        !['solid', 'linear', 'radial'].includes(p.type) ||
        p.hidden ||
        p.name ||
        (p.blend && p.blend !== 'normal') ||
        (p.side && p.side !== 'center')
      )
        return
      const fill = p.kind === 'fill'
      const ink = (p.primary && (fill ? o.color : o.stroke)) || p.stops?.[0]?.[1] || p.color
      if (!/^#[a-fA-F0-9]{6}$/.test(ink)) return
      row[p.kind] = ink
      if (p.type !== 'solid') row[p.kind + 'Gradient'] = gradientFields(p)
      if (p.opacity != null && p.opacity !== 1) row[p.kind + 'Opacity'] = p.opacity
      if (!fill) {
        row.width = p.primary && o.weight ? o.weight : p.width / scale
        if (!(row.width >= 1e-8 && row.width <= 5e6)) return
        row.cap = p.cap || 'round'
        row.join = p.join || 'round'
        if (p.dashes?.length) {
          row.dashes = p.dashes.map((n) => n / scale)
          row.phase = (p.phase || 0) / scale
          if (
            Math.abs(row.phase) > 5e7 ||
            row.dashes.some((n) => n > 5e7) ||
            row.dashes.every((n) => n === 0)
          )
            return
        }
      }
    }
    return row
  }
  function pack(rows, name) {
    let x = Infinity,
      y = Infinity,
      r = -Infinity,
      b = -Infinity
    for (const [o, p] of rows) {
      const c = rotate(o.rot || 0, o.w / 2, o.h / 2)
      const m = p.matrix
      const bleed = p.stroke ? p.width * Math.max(Math.hypot(m[0], m[1]), Math.hypot(m[2], m[3])) * 0.72 : 0
      for (const a of [0, o.w])
        for (const d of [0, o.h]) {
          const [u, v] = point(c, a, d)
          x = Math.min(x, u + o.x - bleed)
          y = Math.min(y, v + o.y - bleed)
          r = Math.max(r, u + o.x + bleed)
          b = Math.max(b, v + o.y + bleed)
        }
    }
    const w = Math.max(0.01, r - x),
      h = Math.max(0.01, b - y)
    if ([x, y, w, h].some((t) => !Number.isFinite(t) || Math.abs(t) > 50000)) return
    const head = rows[0][0]
    const folders = LayerTree.path(head)
    const paths = rows.map(([, p]) => ({ ...p, matrix: mul(move(-x, -y), p.matrix) }))
    const vector = validate({ w, h, paths })
    const layerName = name || folders.at(-1)?.name || 'Vector artwork'
    const out = {
      id: head.id,
      kind: 'image',
      x,
      y,
      w,
      h,
      rot: 0,
      opacity: 1,
      layerName,
      iconName: layerName,
      vector,
    }
    LayerTree.put(out, folders, {
      locked: LayerTree.own(head, 'locked'),
      hidden: LayerTree.own(head, 'hidden'),
    })
    return out
  }
  // A bounding box shared by every curve lets one overlay, mask or
  // adjustment composite the finished artwork as a single layer.
  function group(items, name) {
    if (!items.length || items.length > bound) return
    let size = 0,
      stops = 0
    const rows = []
    for (const o of items) {
      const p = basic(o)
      if (
        !p ||
        (size += p.d.length) > maxChars ||
        (stops += gradientCost(p.fillGradient) + gradientCost(p.strokeGradient)) > maxStops
      )
        return
      rows.push([o, p])
    }
    return pack(rows, name)
  }
  function compact(things, policy = 'auto', limit = 1500) {
    check(
      typeof policy === 'string' && Object.hasOwn(policies, policy),
      'Choose an import option for curves.',
    )
    const required = things.length > limit
    const out = []
    let parts = 0,
      layers = 0
    if (policy === 'layers' || (policy === 'auto' && !required)) return { things, parts, layers }
    let rows = [],
      last = null,
      total = 0,
      stops = 0
    const flush = () => {
      if (!rows.length) return
      const item = rows.length > 1 && pack(rows)
      if (item) {
        parts += rows.length
        layers++
        out.push(item)
      } else for (const [o] of rows) out.push(o)
      rows = []
      total = 0
      stops = 0
    }
    for (const o of things) {
      const primitiveShape =
        required && (o.kind === 'rect' || o.kind === 'ellipse') && o.w > 0 && o.h > 0 && !o.parametric
      const p = basic(primitiveShape ? primitive(o) : o)
      if (!p) {
        flush()
        out.push(o)
        continue
      }
      const key =
        LayerTree.path(o)
          .map((g) => g.id)
          .join('/') +
        '#' +
        +!!o.hidden +
        '#' +
        +!!o.locked
      const cost = gradientCost(p.fillGradient) + gradientCost(p.strokeGradient)
      if (key !== last || rows.length === bound || total + p.d.length > maxChars || stops + cost > maxStops)
        flush()
      stops += cost
      total += p.d.length
      rows.push([o, p])
      last = key
    }
    flush()
    return { things: out, parts, layers }
  }
  function note({ parts, layers }) {
    return (
      parts.toLocaleString('en-US') +
      ' curves kept as editable parts in ' +
      layers +
      ' vector ' +
      (layers === 1 ? 'layer.' : 'layers.') +
      ' Use Edit parts to change individual paths.'
    )
  }
  // Convert a simple primitive to the same local path coordinates used
  // by imported drawings. Offsets and stroke widths remain unrounded.
  function primitive(o) {
    if (o.kind === 'path') return o
    const w = o.w,
      h = o.h,
      a = w / 2,
      b = h / 2
    check(w > 0 && h > 0 && (o.kind === 'rect' || o.kind === 'ellipse'), 'Choose simple shapes or curves.')
    let d
    if (o.kind === 'ellipse') {
      d = 'M' + [0, b] + 'A' + [a, b, 0, 1, 1, w, b] + 'A' + [a, b, 0, 1, 1, 0, b] + 'Z'
    } else {
      const r = Math.max(0, Math.min(a, b, o.radius ?? 6))
      const arc = 'A' + [r, r, 0, 0, 1] + ','
      d = r
        ? 'M' +
          [r, 0] +
          'H' +
          (w - r) +
          arc +
          [w, r] +
          'V' +
          (h - r) +
          arc +
          [w - r, h] +
          'H' +
          r +
          arc +
          [0, h - r] +
          'V' +
          r +
          arc +
          [r, 0] +
          'Z'
        : 'M0 0H' + w + 'V' + h + 'H0Z'
    }
    return { ...o, kind: 'path', d, matrix: [1 / w, 0, 0, 1 / h, 0, 0] }
  }
  function combine(doc, items, a, uid) {
    check(items.length >= 2, 'Select at least two adjacent curves or simple shapes.')
    const selected = new Set(items)
    const source = doc.things.filter((o) => selected.has(o))
    const first = doc.things.indexOf(source[0]),
      last = doc.things.indexOf(source.at(-1))
    check(last - first + 1 === source.length, 'Select adjacent layers so the drawing order stays intact.')
    const head = source[0]
    const folder = (o) =>
      LayerTree.path(o)
        .map((g) => g.id)
        .join('/')
    const shared = folder(head)
    const rows = source.map((o) => {
      check(
        !o.locked && !o.hidden && folder(o) === shared,
        'Choose visible, unlocked shapes in a single folder.',
      )
      const p = basic(primitive(o))
      check(
        p,
        'Choose plain curves or shapes with solid paint or linear or radial gradients. Leave live shapes, special strokes, masks, effects and linked layers separate.',
      )
      return [o, p]
    })
    if (a.name != null) check(safe(a.name), 'Enter a name of up to 100 characters.')
    const out = pack(rows, a.name)
    check(out, 'This selection is too large to combine.')
    if (a.keep) {
      out.id = uid()
      doc.things.splice(last + 1, 0, out)
    } else {
      const map = new Map(source.slice(1).map((o) => [o.id, head.id]))
      doc.things.splice(first, source.length, out)
      for (const o of doc.things) {
        if (o.route?.branch) BranchArrows.remap(o, map, true)
        for (const end of ['from', 'to']) if (map.has(o[end])) o[end] = head.id
        if (o.from && o.from === o.to) {
          delete o.from
          delete o.to
        }
      }
    }
    return [out]
  }
  function sourceRows(v) {
    if (v.paths) return v.paths
    const paths = []
    function row(d, fill, stroke, width, name) {
      paths.push({
        d,
        ...(fill !== 'none' ? { fill } : {}),
        ...(stroke !== 'none' && width > 0 ? { stroke, width, cap: 'round', join: 'round' } : {}),
        matrix: [1, 0, 0, 1, 0, 0],
        evenOdd: true,
        name,
      })
    }
    if (v.boundary) row(v.boundary, v.layers.at(-1)[0], v.ink, v.outline * 2, 'Outline')
    const line = v.boundary ? 0 : v.outline
    for (const [i, [fill]] of v.layers.entries())
      for (const d of IconTrace.paths(v, i))
        row(d, fill, line ? v.ink : fill, line || 0.75, 'Color ' + (i + 1))
    return paths
  }
  function released(o, raw, slot, matrix, uid) {
    const edit = o.parts?.[slot] || {}
    check(
      !edit.tint && !edit.ramp && !edit.shade && (edit.saturation == null || edit.saturation === 100),
      'Remove tint, shading or gradients on the chosen parts before expanding them.',
    )
    const d = edit.d || raw.d,
      m = mul(matrix, edit.matrix ? mul(edit.matrix, raw.matrix) : raw.matrix)
    const path = PathStudio.parse(d)
    let bounds
    try {
      const s = PathStudio.scope()
      path.transform(new s.Matrix(...m))
      bounds = path.bounds.clone()
    } finally {
      path.remove()
    }
    const { x, y } = bounds,
      w = Math.max(0.01, bounds.width),
      h = Math.max(0.01, bounds.height)
    const fill = edit.fill ?? raw.fill,
      stroke = edit.stroke ?? raw.stroke
    const sf = scaled(m)
    const item = {
      id: uid(),
      kind: 'path',
      x,
      y,
      w,
      h,
      rot: 0,
      opacity: edit.opacity ?? raw.opacity ?? 1,
      d,
      matrix: [m[0] / w, m[1] / h, m[2] / w, m[3] / h, (m[4] - x) / w, (m[5] - y) / h],
      layerName: edit.name || raw.name || 'Curve ' + (slot + 1),
    }
    if (raw.evenOdd) item.evenOdd = true
    const paints = []
    if (fill && fill !== 'none') {
      item.color = fill
      paints.push({
        kind: 'fill',
        type: 'solid',
        ...(!edit.fill && raw.fillGradient ? structuredClone(raw.fillGradient) : {}),
        primary: true,
        color: fill,
        opacity: raw.fillOpacity ?? 1,
      })
    } else item.noFill = true
    const weight = edit.weight ?? raw.width ?? 1
    if (stroke && stroke !== 'none' && weight > 0) {
      item.stroke = stroke
      const width = weight * sf
      const line = {
        kind: 'stroke',
        type: 'solid',
        ...(!edit.stroke && raw.strokeGradient ? structuredClone(raw.strokeGradient) : {}),
        color: stroke,
        width,
        opacity: raw.strokeOpacity ?? 1,
        side: 'center',
        cap: raw.cap || 'butt',
        join: raw.join || 'miter',
      }
      if (weight >= 0.1 && weight <= 100) {
        line.primary = true
        item.weight = weight
      }
      const dash = edit.dash ? { dash: [7, 4], dots: [1, 4] }[edit.dash] : raw.dashes
      if (dash) {
        line.dashes = dash.map((x) => x * sf)
        line.phase = (raw.phase || 0) * sf
      }
      check(
        width >= 0.01 && width <= 500,
        'Resize this drawing before expanding strokes wider than 500 px or thinner than 0.01 px.',
      )
      paints.push(line)
    }
    check(paints.length, 'Give the chosen parts a visible fill or stroke.')
    if (
      paints.length > 1 ||
      paints[0].kind === 'stroke' ||
      paints[0].opacity !== 1 ||
      paints[0].type !== 'solid'
    )
      item.appearance = { paints }
    LayerTree.put(item, LayerTree.path(o), { locked: !!edit.locked, hidden: !!edit.hidden })
    return item
  }
  function expand(doc, items, a, uid) {
    const o = items[0]
    check(
      items.length === 1 && o.vector && !o.locked && !o.hidden,
      'Select one unlocked vector artwork layer.',
    )
    check(
      !o.crop &&
        !o.picture &&
        !o.plane &&
        !o.clipDrawing &&
        !o.symbol &&
        !o.pins &&
        !o.textPin &&
        !o.wrapRule &&
        !o.sequence &&
        (a.keep || !o.appearance) &&
        !o.hue &&
        (!o.blend || o.blend === 'normal') &&
        o.opacity === 1,
      'Remove the outer crop, effects, links or opacity before separating curves.',
    )
    const paths = sourceRows(o.vector)
    let slots
    if (a.name != null || a.group != null || a.slots != null)
      slots = PartSets.choose(PartSets.inventory(o), o.partSets || [], a)
    else slots = paths.map((_, i) => i)
    const chosen = new Set(slots)
    check(
      slots.length && slots.length + doc.things.length - (a.keep ? 0 : 1) <= 1500,
      'Choose fewer parts to keep up to 1,500 layers on this page.',
    )
    check(a.keep || !o.partSets?.length, 'Keep a copy of the artwork to retain its saved part sets.')
    const f = o.artFrame || { x: 0, y: 0, w: 1, h: 1 }
    const sx = o.w / (o.vector.w * f.w),
      sy = o.h / (o.vector.h * f.h)
    const page = mul(move(o.x, o.y), rotate(o.rot || 0, o.w / 2, o.h / 2))
    const matrix = mul(
      page,
      mul(
        move(o.flip ? o.w : 0, o.flipY ? o.h : 0),
        mul(stretch(o.flip ? -sx : sx, o.flipY ? -sy : sy), move(-f.x * o.vector.w, -f.y * o.vector.h)),
      ),
    )
    const list = [],
      selected = []
    let start = 0
    function remainder(end) {
      if (a.keep || end <= start) return
      const node = {
        ...o,
        id: uid(),
        vector: { w: o.vector.w, h: o.vector.h, paths: paths.slice(start, end) },
      }
      delete node.src
      delete node.parts
      for (let i = start; i < end; i++)
        if (o.parts?.[i]) {
          node.parts ??= {}
          node.parts[i - start] = o.parts[i]
        }
      list.push(node)
    }
    for (let i = 0; i < paths.length; i++)
      if (chosen.has(i)) {
        remainder(i)
        const item = released(o, paths[i], i, matrix, uid)
        selected.push(item)
        list.push(item)
        start = i + 1
      }
    remainder(paths.length)
    check(
      list.length + doc.things.length - (a.keep ? 0 : 1) <= 1500,
      'Select one continuous range or fewer curves to stay within the page limit.',
    )
    const index = doc.things.indexOf(o)
    if (!a.keep) (list.find((row) => row.vector) || list[0]).id = o.id
    doc.things.splice(index + (a.keep ? 1 : 0), a.keep ? 0 : 1, ...list)
    return selected
  }
  function edit(doc, items, a, uid) {
    check(a.keep == null || typeof a.keep === 'boolean', 'Choose whether to keep the original artwork.')
    return a.action === 'combine' ? combine(doc, items, a, uid) : expand(doc, items, a, uid)
  }
  // Geometry-only hosts have neither browser SVG layout nor a pixel renderer.
  // Read only elements already numbered by partMarkup. Keep a conservative
  // footprint for text and reusable symbols with no local outlines.
  function boundsSVG(xml) {
    const source = ArtworkFrame.sourceBox(xml)
    const world = [1, 0, 0, 1, 0, 0]
    const base = { matrix: world, stroke: 'none', fill: 'black', width: 1, visible: true }
    const stack = [base]
    let left = Infinity,
      top = Infinity,
      right = -Infinity,
      bottom = -Infinity
    let provisional = false
    const list = (value) =>
      (String(value || '').match(/[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/g) || []).map(Number)
    const num = (v, d = 0) => (Number.isFinite(parseFloat(v)) ? parseFloat(v) : d)
    function transform(m, value) {
      if (!value) return m
      for (const [, key, values] of value.matchAll(/([A-Za-z]+)\s*\(([^()]*)\)/g)) {
        const a = list(values)
        if (!a.length || !a.every(Number.isFinite)) continue
        let t
        if (key === 'matrix' && a.length === 6) t = a
        if (key === 'translate') t = move(a[0], a[1] || 0)
        if (key === 'rotate') t = rotate(a[0], a[1] || 0, a[2] || 0)
        if (key === 'scale') t = stretch(a[0], a[1] ?? a[0])
        if (key === 'skewX') t = [1, 0, Math.tan((a[0] * Math.PI) / 180), 1, 0, 0]
        if (key === 'skewY') t = [1, Math.tan((a[0] * Math.PI) / 180), 0, 1, 0, 0]
        if (t) m = mul(m, t)
      }
      return m
    }
    function box(x, y, w, h, dx, dy) {
      if (![x, y, w, h, dx, dy].every(Number.isFinite)) return
      left = Math.min(left, x - dx)
      top = Math.min(top, y - dy)
      right = Math.max(right, x + w + dx)
      bottom = Math.max(bottom, y + h + dy)
    }
    function primitive(type, a, m, stroke) {
      const dx = stroke * Math.hypot(m[0], m[2]),
        dy = stroke * Math.hypot(m[1], m[3])
      if (type === 'path' && a.d && a.d.trim()) {
        let path
        try {
          path = PathStudio.parse(a.d.trim())
          if (!path.isEmpty()) {
            const S = PathStudio.scope()
            path.transform(new S.Matrix(...m))
            const b = path.bounds
            box(b.x, b.y, b.width, b.height, dx, dy)
            return
          }
        } catch {
          provisional = true
        } finally {
          path?.remove()
        }
      } else if (type === 'ellipse' || type === 'circle') {
        const rx = num(a.r ?? a.rx),
          ry = num(a.r ?? a.ry)
        const [x, y] = point(m, num(a.cx), num(a.cy))
        const w = Math.hypot(m[0] * rx, m[2] * ry),
          h = Math.hypot(m[1] * rx, m[3] * ry)
        if (w && h) box(x - w, y - h, w * 2, h * 2, dx, dy)
        return
      } else if (type === 'rect' || type === 'image') {
        const x = num(a.x),
          y = num(a.y),
          w = num(a.width),
          h = num(a.height)
        if (w > 0 && h > 0)
          for (const u of [x, x + w]) for (const v of [y, y + h]) box(...point(m, u, v), 0, 0, dx, dy)
        return
      } else if (type === 'line' || type === 'polygon' || type === 'polyline') {
        const vertices = type === 'line' ? [a.x1, a.y1, a.x2, a.y2].map((v) => num(v)) : list(a.points)
        for (let i = 1; i < vertices.length; i += 2)
          box(...point(m, vertices[i - 1], vertices[i]), 0, 0, dx, dy)
        return
      }
      provisional = true
      box(source.x, source.y, source.w, source.h, 0, 0)
    }
    for (const [tag, end, type] of xml.matchAll(
      /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<(\/?)([\w:.-]+)\b(?:[^>"']|"[^"]*"|'[^']*')*>/g,
    )) {
      if (!type) continue
      if (end) {
        if (stack.length > 1) stack.pop()
        continue
      }
      const parent = stack.at(-1),
        a = Object.create(null)
      for (const [, name, , value] of tag.matchAll(/\s([\w:.-]+)\s*=\s*(["'])(.*?)\2/gs)) a[name] = value
      for (const row of (a.style || '').split(';')) {
        const idx = row.indexOf(':')
        if (idx > 0)
          a[row.slice(0, idx).trim()] = row
            .slice(idx + 1)
            .replace(/!important/g, '')
            .trim()
      }
      const matrix = transform(parent.matrix, a.transform)
      const current = {
        matrix,
        stroke: a.stroke ?? parent.stroke,
        fill: a.fill ?? parent.fill,
        width: num(a['stroke-width'], parent.width),
        visible:
          parent.visible && a.display !== 'none' && a.visibility !== 'hidden' && num(a.opacity, 1) > 0,
      }
      if (!tag.endsWith('/>')) stack.push(current)
      if (!current.visible || a['data-slot'] == null) continue
      const stroke = current.stroke !== 'none' && num(a['stroke-opacity'], 1) > 0 ? current.width / 2 : 0
      if (
        !stroke &&
        !['image', 'use', 'text'].includes(type) &&
        (current.fill === 'none' || num(a['fill-opacity'], 1) === 0)
      )
        continue
      primitive(type, a, matrix, stroke)
    }
    const ink = Number.isFinite(left + right + top + bottom)
      ? { x: left, y: top, w: right - left, h: bottom - top }
      : null
    return { source, ink, estimated: true, ...(provisional ? { preservedSource: true } : {}) }
  }
  return { validate, markup, group, compact, policies, note, edit, sourceRows, boundsSVG }
})()
