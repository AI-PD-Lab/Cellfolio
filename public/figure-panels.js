// A layout stores group and decoration IDs. Artwork, text and data are ordinary
// project layers, retained in place as the panels move between grid cells.
const FigurePanels = (() => {
  const id = () => crypto.randomUUID()
  // Only live captures know which source they came from. A matching sheet ID
  // or filename from a different project is never enough to combine data.
  const origins = new WeakMap()
  const check = (ok, message) => {
    if (!ok) throw Error(message)
  }
  function number(v, lo, hi, name, whole = false) {
    check(
      Number.isFinite(v) && v >= lo && v <= hi && (!whole || Number.isInteger(v)),
      'Use ' + name + ' between ' + lo + ' and ' + hi + '.',
    )
    return v
  }
  function text(v, n) {
    check(
      typeof v === 'string' && v.length <= n && !/[\u0000-\u001f]/.test(v),
      'Use a single line of up to ' + n + ' characters.',
    )
    return v.trim()
  }
  function key(v) {
    check(
      typeof v === 'string' &&
        /^[\w-]{1,80}$/.test(v) &&
        !['__proto__', 'prototype', 'constructor'].includes(v),
      'Invalid panel reference.',
    )
    return v
  }
  function settings(value = {}) {
    const labels = value.labels ?? 'lower',
      color = value.color ?? '#202838'
    check(['lower', 'upper', 'numbers', 'none'].includes(labels), 'Choose a panel lettering style.')
    check(typeof color === 'string' && /^#[\da-f]{6}$/i.test(color), 'Choose a panel label color.')
    const result = {
      columns: number(value.columns ?? 2, 1, 8, 'a column count', true),
      margin: number(value.margin ?? 34, 0, 1800, 'a page margin'),
      gap: number(value.gap ?? 24, 0, 1200, 'a panel gap'),
      size: number(value.size ?? 30, 5, 320, 'a label size'),
      start: number(value.start ?? 1, 1, 999, 'a starting index', true),
      labels,
      color,
    }
    for (const k of ['titles', 'frames', 'slices', 'sameScale']) {
      result[k] = value[k] ?? false
      check(typeof result[k] === 'boolean', 'Choose whether to use ' + k + '.')
    }
    if (value.manual != null) {
      check(typeof value.manual === 'boolean', 'Choose grid or custom positions.')
      if (value.manual) result.manual = true
    }
    return result
  }
  function slot(input) {
    check(input && typeof input === 'object' && !Array.isArray(input), 'Give a panel position on the page.')
    const { x, y, w, h } = input
    for (const [k, v] of Object.entries({ x, y, w, h }))
      number(v, k === 'w' || k === 'h' ? 0.004 : 0, 1, 'panel ' + k + ' as a fraction of the page')
    check(x + w <= 1.0000001 && y + h <= 1.0000001, 'Keep the panel inside the page.')
    return { x: Math.min(x, 1 - w), y: Math.min(y, 1 - h), w, h }
  }
  function spec(v) {
    const align = v.align ?? 'center'
    check(['left', 'center', 'right', 'top', 'bottom'].includes(align), 'Choose a panel alignment.')
    return {
      name: text(v.name ?? '', 80),
      label: text(v.label ?? '', 12),
      spanX: number(v.spanX ?? 1, 1, 8, 'a panel column span', true),
      spanY: number(v.spanY ?? 1, 1, 8, 'a panel row span', true),
      scale: number(v.scale ?? 1, 0.05, 1, 'an artwork scale'),
      align,
      ...(v.slot != null ? { slot: slot(v.slot) } : {}),
    }
  }
  const decors = ['letter', 'heading', 'frame']
  function validate(layout) {
    check(
      layout && Array.isArray(layout.panels) && layout.panels.length > 0 && layout.panels.length <= 36,
      'Use 1 to 36 panels.',
    )
    const seen = new Set()
    const panels = layout.panels.map((v) => {
      const out = { ...spec(v), factor: number(v.factor ?? 1, 1e-8, 1e8, 'a saved panel scale') }
      for (const k of ['id', ...decors, 'slice']) {
        if (k !== 'id' && !v[k]) continue
        const ref = key(v[k])
        check(!seen.has(ref), 'Each panel needs separate layers.')
        seen.add(ref)
        out[k] = ref
      }
      return out
    })
    const config = settings(layout.settings)
    if (config.manual)
      check(
        panels.every((v) => v.slot),
        'Set a position for each panel before using a custom layout.',
      )
    return { settings: config, panels }
  }
  function duplicate(source, destination) {
    const ids = new Map()
    source.things.forEach((o, i) => {
      const copy = destination.things[i]
      ids.set(o.id, copy.id)
      LayerTree.path(o).forEach((g, j) => ids.set(g.id, LayerTree.path(copy)[j].id))
    })
    source.slices?.forEach((s, i) => ids.set(s.id, destination.slices[i].id))
    const layout = validate(source.panelLayout)
    for (const p of layout.panels)
      for (const k of ['id', ...decors, 'slice']) if (p[k]) p[k] = ids.get(p[k]) || id()
    return layout
  }
  function letter(s, p, i) {
    if (s.labels === 'none') return ''
    if (p.label) return p.label
    const n = s.start + i
    return s.labels === 'numbers'
      ? String(n)
      : s.labels === 'upper'
        ? Worksheets.column(n - 1)
        : Worksheets.column(n - 1).toLowerCase()
  }
  function locate(doc, panels, options = {}, measure) {
    check(panels.length && panels.length <= 36, 'Select 1 to 36 panels.')
    const s = settings(options),
      cols = s.columns
    if (s.manual) {
      const pad = s.frames ? Math.min(14, s.size * 0.42) : 0
      return panels.map((v, i) => {
        const p = spec(v),
          box = p.slot
        check(box, 'Set a position for panel ' + (i + 1) + '.')
        const x = doc.w * box.x,
          y = doc.h * box.y,
          w = doc.w * box.w,
          h = doc.h * box.h
        const mark = letter(s, p, i)
        const header = mark || (s.titles && p.name) ? s.size * 1.52 : 0
        const inner = { x: x + pad, y: y + pad + header, w: w - 2 * pad, h: h - 2 * pad - header }
        check(
          inner.w >= 19.999 && inner.h >= 19.999,
          'Enlarge panel ' + (i + 1) + ' or reduce its label size.',
        )
        return { x, y, w, h, inner, pad, mark }
      })
    }
    const occupied = new Set()
    let rows = 1,
      cursor = 0
    const boxes = panels.map((entry, i) => {
      const p = spec(entry)
      check(
        p.spanX <= cols,
        'Panel ' + (i + 1) + ' needs more columns. Increase Columns or reduce its width.',
      )
      for (; cursor < cols * 288; cursor++) {
        const c = cursor % cols,
          r = Math.floor(cursor / cols)
        if (c + p.spanX > cols) continue
        const cells = []
        for (let y = 0; y < p.spanY; y++)
          for (let x = 0; x < p.spanX; x++) cells.push(cursor + x + cols * y)
        if (cells.some((k) => occupied.has(k))) continue
        for (const k of cells) occupied.add(k)
        rows = Math.max(rows, r + p.spanY)
        return { r, c, mark: letter(s, p, i), ...p }
      }
      throw Error('Reduce the panel spans.')
    })
    const cw = (doc.w - 2 * s.margin - (cols - 1) * s.gap) / cols
    const pad = s.frames ? Math.min(14, s.size * 0.42) : 0
    const header = boxes.some((b) => b.mark || (s.titles && b.name)) ? s.size * 1.52 : 0
    if (measure) {
      const height = boxes.map((b, i) => {
        const inner = (cw + s.gap) * b.spanX - s.gap - 2 * pad
        const rect = measure[i]
        const needed = (inner * rect.h) / Math.max(0.01, rect.w)
        return (Math.max(20, needed) + 2 * pad + header + s.gap) / b.spanY - s.gap
      })
      const required = rows * Math.max(24, ...height) + (rows - 1) * s.gap + 2 * s.margin
      doc.h = Math.min(doc.h, Math.max(200, Math.ceil(required)))
    }
    const ch = (doc.h - 2 * s.margin - (rows - 1) * s.gap) / rows
    check(cw >= 24 && ch >= 24, 'Make the canvas larger or reduce the margin and gaps.')
    return boxes.map((b, i) => {
      const w = cw * b.spanX + s.gap * (b.spanX - 1),
        h = ch * b.spanY + s.gap * (b.spanY - 1)
      const x = s.margin + b.c * (cw + s.gap),
        y = s.margin + b.r * (ch + s.gap)
      const inner = { x: x + pad, y: y + pad + header, w: w - 2 * pad, h: h - 2 * pad - header }
      check(
        inner.w >= 20 && inner.h >= 20,
        'Panel ' + (i + 1) + ' is too small. Reduce spacing or enlarge the figure.',
      )
      return { x, y, w, h, inner, pad, mark: b.mark }
    })
  }
  function capture(engine, source, v = {}) {
    const page = Artboards.choose(source, v.board)
    const ids = v.ids ?? page.things.filter((o) => !o.hidden).map((o) => o.id)
    check(ids.length, 'Choose an artboard with visible artwork.')
    const name = text(v.name ?? page.name.slice(0, 80), 80)
    const artwork = ArtworkKit.capture(engine, source, ids, {
      board: v.board,
      name: name || 'Panel',
      includeData: v.includeData === true,
    })
    if (v.includeData) {
      const selected = new Set(ids)
      const originals = LayerClips.selection(
        page.things,
        page.things.filter((o) => selected.has(o.id)),
      )
      origins.set(artwork, { source, originals })
    }
    return { ...spec({ ...v, name }), artwork }
  }
  function shareData(doc, blocks) {
    const projects = new Map()
    const redirects = new Map()
    for (const { origin, items, sheets, asset } of blocks) {
      if (!origin) continue
      const { source, originals } = origin
      if (!projects.has(source)) projects.set(source, { images: new Map(), links: [], sheets: new Map() })
      const seen = projects.get(source)
      for (let i = 0; i < items.length; i++) {
        const from = originals[i],
          placed = items[i]
        if (placed.imageLab && from.imageLab)
          seen.images.set(from.id, seen.images.has(from.id) ? null : placed.id)
        if (from.chart?.imageResult && placed.chart) seen.links.push([from.chart.imageResult, placed.chart])
      }
      for (let i = 0; i < sheets.length; i++) {
        const placed = sheets[i],
          key = asset.sheets[i].id
        if (seen.sheets.has(key)) {
          redirects.set(placed.id, seen.sheets.get(key).id)
          continue
        }
        seen.sheets.set(key, placed)
        const original = source.sheets?.find((v) => v.id === key)
        if (original?.imageResult) seen.links.push([original.imageResult, placed])
      }
    }
    for (const { images, links } of projects.values())
      for (const [result, target] of links) {
        const replacement = images.get(result.image)
        check(
          replacement !== null,
          'The measured image appears more than once. Turn off shared worksheets or keep a single copy of that image.',
        )
        if (replacement) target.imageResult = { ...structuredClone(result), image: replacement }
      }
    if (!redirects.size) return
    doc.sheets = doc.sheets.filter((t) => !redirects.has(t.id))
    const redirect = (ref) => {
      if (redirects.has(ref?.sheet)) ref.sheet = redirects.get(ref.sheet)
    }
    for (const t of doc.sheets) redirect(t.source)
    for (const o of doc.things) for (const r of ArtworkKit.references(o)) redirect(r)
  }
  function read(doc) {
    if (!doc.panelLayout) return null
    const layout = validate(doc.panelLayout)
    const panels = layout.panels.map((p, i) => {
      const members = LayerTree.members(doc.things, p.id)
      const used = (k) => members.find((o) => o.id === p[k])
      const heading = used('heading'),
        mark = used('letter')
      if (heading?.kind === 'text') p.name = heading.text.replace(/[\u0000-\u001f]/g, ' ').slice(0, 80)
      if (mark?.kind === 'text' && mark.text !== letter(layout.settings, p, i))
        p.label = mark.text.replace(/[\u0000-\u001f]/g, ' ').slice(0, 12)
      const artwork = members.filter((o) => !decors.some((k) => p[k] === o.id))
      return { ...p, count: artwork.length }
    })
    return { settings: layout.settings, panels }
  }
  function fit(items, box, factor, p) {
    const G = createGeometry(),
      b = G.box(items)
    const k = factor * p.scale
    const fx = p.align === 'left' ? 0 : p.align === 'right' ? 1 : 0.5
    const fy = p.align === 'top' ? 0 : p.align === 'bottom' ? 1 : 0.5
    G.transform(items, structuredClone(items), b, k, 0, [
      box.x + fx * box.w + (0.5 - fx) * b.w * k,
      box.y + fy * box.h + (0.5 - fy) * b.h * k,
    ])
  }
  function factor(items, b) {
    const area = createGeometry().box(items)
    return Math.min(b.w / Math.max(0.01, area.w), b.h / Math.max(0.01, area.h), 1000)
  }
  function build(engine, opts, inputs, existing) {
    const doc = existing
      ? engine.validate(structuredClone(existing))
      : engine.validate({
          name: opts.name || 'Assembled figure',
          w: opts.width ?? 1800,
          h: opts.height ?? 1200,
          things: [],
          printWidth: opts.printWidth ?? 180,
        })
    if (existing && opts.name) doc.name = text(opts.name, 100)
    if (existing && opts.height != null) doc.h = number(opts.height, 200, 5000, 'a figure height')
    if (existing && opts.width != null) doc.w = number(opts.width, 200, 5000, 'a figure width')
    if (existing && opts.printWidth != null)
      doc.printWidth = number(opts.printWidth, 1, 2500, 'a print width')
    const previous = existing && read(doc)
    if (existing) check(previous, 'This artboard has no saved panel layout.')
    const s = settings({ ...previous?.settings, ...opts })
    const requested = inputs ?? previous?.panels
    check(
      Array.isArray(requested) && requested.length > 0 && requested.length <= 36,
      'Choose 1 to 36 panels.',
    )
    const old = new Map((previous?.panels || []).map((p) => [p.id, p]))
    if (previous)
      check(
        requested.length === old.size && new Set(requested.map((v) => v.id)).size === old.size,
        'Keep each panel once when reordering.',
      )
    const panels = requested.map((v) => {
      check(!previous || old.has(v.id), 'Unknown panel. Use a group ID from the saved layout.')
      return { ...spec({ ...old.get(v.id), ...v }), id: previous ? v.id : id() }
    })
    const remove = new Set(),
      removeSlice = new Set()
    const blocks = panels.map((p, i) => {
      if (!previous) {
        const asset = requested[i].artwork,
          offset = doc.sheets?.length || 0
        const items = ArtworkKit.place(engine, doc, { artwork: asset, group: false })
        const group = { id: p.id, name: p.name || 'Panel ' + (i + 1) }
        LayerTree.wrap(items, group)
        return { items, group, asset, origin: origins.get(asset), sheets: doc.sheets?.slice(offset) || [] }
      }
      const prior = old.get(p.id)
      if (prior.slice) removeSlice.add(prior.slice)
      const members = LayerTree.members(doc.things, p.id)
      check(
        members.every((o) => LayerTree.path(o)[0]?.id === p.id),
        'Move nested panel groups back to the top level before updating.',
      )
      const extras = {}
      for (const k of decors) {
        const o = members.find((t) => t.id === prior[k])
        if (!o || o.kind !== (k === 'frame' ? 'rect' : 'text')) continue
        extras[k] = o
        remove.add(o.id)
      }
      const items = members.filter((o) => !remove.has(o.id))
      check(
        items.length,
        'Panel ' + (i + 1) + ' no longer has grouped artwork. Undo the ungrouping or create a new layout.',
      )
      const group = LayerTree.path(items[0])[0]
      check(!group.locked, 'Unlock panel ' + (i + 1) + ' before updating the layout.')
      return { items, group, extras }
    })
    if (!previous && opts.shareData) shareData(doc, blocks)
    doc.things = doc.things.filter((o) => !remove.has(o.id))
    const slices = (doc.slices || []).filter((v) => !removeSlice.has(v.id))
    const limit = doc.h
    const measures = opts.fitHeight ? blocks.map(({ items }) => createGeometry().box(items)) : null
    let boxes = locate(doc, panels, s, measures)
    if (previous && doc.h < limit) {
      const assigned = new Set(blocks.flatMap((b) => b.items))
      const outside = doc.things.filter((o) => !assigned.has(o))
      const others = outside.map((o) => createGeometry().box([o])).concat(slices)
      const minHeight = Math.max(doc.h, ...others.map((b) => Math.ceil(b.y + b.h)))
      if (minHeight > doc.h) {
        doc.h = Math.min(limit, minHeight)
        boxes = locate(doc, panels, s)
      }
    }
    const priorScale = panels.map((p) => old.get(p.id)?.factor ?? 1)
    const scales = blocks.map(({ items }, i) => factor(items, boxes[i].inner) * priorScale[i])
    const report = []
    for (const [i, p] of panels.entries()) {
      const { items, group, extras } = blocks[i],
        box = boxes[i],
        prior = old.get(p.id)
      const scale = s.sameScale ? Math.min(...scales) : scales[i]
      fit(items, box.inner, scale / priorScale[i], p)
      p.factor = scale * p.scale
      const tag = (box.mark || String(i + 1)) + (p.name ? ' · ' + p.name : '')
      const decorate = (kind, o) => {
        if (extras?.[kind]) o.id = extras[kind].id
        LayerTree.wrap([o], group)
        doc.things.push(o)
        p[kind] = o.id
      }
      const { x, y, w, h, pad } = box
      if (s.frames)
        decorate(
          'frame',
          engine.item('rect', x, y, w, h, {
            noFill: true,
            stroke: '#bfc6d1',
            weight: 1.5,
            layerName: 'Panel frame',
          }),
        )
      const addText = (kind, value, offset, fs, bold) => {
        const room = w - 2 * pad - offset
        check(room >= 8, 'Shorten the panel letter or enlarge the panel.')
        const size = Math.min(fs, room / Math.max(1, Array.from(value).length * 0.68))
        check(size >= 3, 'Shorten the title for panel ' + (i + 1) + '.')
        decorate(
          kind,
          engine.item(
            'text',
            x + pad + offset,
            y + pad + 0.53 * (s.size - size),
            kind === 'letter' ? Math.min(room, size * (0.74 * value.length + 0.4)) : room,
            1.34 * size,
            {
              text: value,
              color: s.color,
              fs: size,
              bold,
              align: 'start',
              layerName: kind === 'letter' ? 'Panel label' : 'Panel title',
            },
          ),
        )
      }
      if (box.mark) addText('letter', box.mark, 0, s.size, true)
      if (s.titles && p.name)
        addText(
          'heading',
          p.name,
          box.mark ? s.size * (0.74 * box.mark.length + 0.5) : 0,
          s.size * 0.76,
          false,
        )
      if (s.slices) {
        p.slice = prior?.slice || id()
        slices.push({ x, y, w, h, name: ('Panel ' + tag).slice(0, 100), id: p.slice })
      }
      report.push({
        id: p.id,
        name: p.name,
        letter: box.mark,
        box: { x, y, w, h },
        scale: scale * p.scale,
        layers: items.map((o) => o.id),
        ...(p.slice ? { slice: p.slice } : {}),
      })
    }
    if (slices.length) doc.slices = slices
    else delete doc.slices
    doc.panelLayout = { settings: s, panels }
    createGeometry().connect(doc.things)
    const result = engine.validate(doc)
    return { doc: result, panels: report, settings: s }
  }
  return { settings, spec, validate, duplicate, capture, locate, read, build }
})()
