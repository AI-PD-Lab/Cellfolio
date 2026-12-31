// Figure-level graph alignment. Only membership and rules are authoritative.
// The displayed limits and plotting rect are re-measured from the individual
// graphs after worksheet edits, independently for each artboard.
const PlotGroups = (() => {
  const check = (v, m) => {
    if (!v) throw Error(m)
  }
  const cap = 24
  const modes = ['none', 'union', 'reference']
  const shape = (o) => o?.chart?.plot?.series?.[0]?.shape
  function eligible(o) {
    const key = shape(o)
    return (
      o?.kind === 'chart' &&
      o.chart?.type === 'scientific' &&
      !!key &&
      !o.chart.plot.facets &&
      !['heat', 'donut', 'pie'].includes(key) &&
      !SpecialPlots.kind(key)
    )
  }
  const title = (o) => o.layerName || o.chart?.title || 'Graph'
  const uid = () => crypto.randomUUID()
  const checkKey = (k) => typeof k === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(k)
  function validate(v) {
    check(
      checkKey(v?.id) &&
        modes.includes(v.x) &&
        modes.includes(v.y) &&
        typeof v.align === 'boolean' &&
        typeof v.reference === 'boolean',
      'Invalid graph matching settings.',
    )
    return { id: v.id, x: v.x, y: v.y, align: v.align, reference: v.reference }
  }
  const bare = (c) => {
    if (!c?.groupView) return c
    const { groupView, ...chart } = c
    return chart
  }
  function forget(o) {
    delete o.plotGroup
    if (o.chart?.groupView) o.chart = bare(o.chart)
  }
  function gather(items) {
    const groups = new Map()
    for (const o of items) {
      const k = o.plotGroup?.id
      if (!k) continue
      if (!groups.has(k)) groups.set(k, [])
      groups.get(k).push(o)
    }
    return groups
  }
  function remap(items) {
    for (const same of gather(items).values()) {
      const id = uid()
      for (const o of same) {
        if (same.length === 1) {
          forget(o)
          continue
        }
        o.plotGroup = { ...o.plotGroup, id }
      }
    }
  }
  function compareAxis(models, first, axis, limits) {
    const mode = first.o.plotGroup[axis]
    if (mode === 'none') return
    const upper = axis.toUpperCase()
    const signature = (p) => {
      const c = p.chart,
        s = c.style
      return JSON.stringify([
        axis === 'x' ? c.plot.categories || [] : [],
        s[axis + 'Scale'] || 'linear',
        s['invert' + upper] ?? (axis === 'y' ? !!c.plot.invertY : false),
        p.raw.horizontal,
      ])
    }
    check(
      !models.some((p) => p.chart.style.axisBreaks?.some((q) => q.axis === axis)),
      'Use independent ' + upper + ' limits for axes with a range break.',
    )
    const signature0 = signature(first)
    check(
      models.every((p) => signature(p) === signature0),
      'Match the ' +
        upper +
        ' scale, direction, orientation and category order, or leave this range independent.',
    )
    if (axis === 'x' && first.chart.plot.categories?.length) return
    const s = first.chart.style
    const low = mode === 'reference' ? first.raw[axis][0] : Math.min(...models.map((m) => m.raw[axis][0]))
    const high = mode === 'reference' ? first.raw[axis][1] : Math.max(...models.map((m) => m.raw[axis][1]))
    check(
      Number.isFinite(low) && Number.isFinite(high) && low < high,
      'Check the range of the matched ' + upper + ' axis.',
    )
    limits[axis + 'Min'] = low
    limits[axis + 'Max'] = high
    limits[axis + 'Step'] = mode === 'reference' ? (s[axis + 'Step'] ?? null) : null
    limits[axis + 'Ticks'] = s[axis + 'Ticks'] ?? (axis === 'x' ? 6 : 5)
    if (mode === 'reference') {
      for (const p of models) {
        const [l, h] = p.raw[axis]
        if (l < low - (high - low) * 1e-8 || h > high + (high - low) * 1e-8) p.narrowed.push(upper)
      }
    }
  }

  function measure(items) {
    check(items.length >= 2 && items.length <= cap, 'Match 2–24 graphs on the same artboard.')
    const reference = items.find((v) => v.plotGroup.reference) || items[0]
    const rule = reference.plotGroup
    check(
      items.every((o) => ['x', 'y', 'align'].every((k) => o.plotGroup[k] === rule[k])),
      'These graphs have different matching rules. Match them again.',
    )
    const models = items.map((o) => {
      check(eligible(o), 'Choose individual graphs with X and Y axes. Review ' + title(o) + '.')
      check(!o.seriesError, 'Update the source data for ' + title(o) + ' before matching this graph.')
      const chart = bare(o.chart)
      const raw = ScientificDrawing.measure(chart)
      const [width, height] = ScienceData.sizes(chart)
      const baseHeight = height - ScienceData.riskPanel(chart).height
      return { o, raw, chart, width, height, baseHeight, narrowed: [] }
    })
    check(items.filter((o) => o.plotGroup.reference).length <= 1, 'Choose a single reference graph.')
    const lead = models.find((p) => p.o === reference)
    const limits = {}
    for (const axis of ['x', 'y']) compareAxis(models, lead, axis, limits)
    for (const m of models) {
      m.rendered = Object.keys(limits).length
        ? ScientificDrawing.measure({ ...m.chart, style: { ...m.chart.style, ...limits } })
        : m.raw
    }
    // Normalize to the actual plotting canvas. Survival tables below the
    // graph add height without changing the axes.
    let common
    if (rule.align) {
      check(!models.some((m) => m.raw.equal), 'Turn off equal axis units before matching plot areas.')
      common = [0, 0, 1, 1]
      for (const m of models) {
        const [l, t, r, b] = m.rendered.frame
        common = [
          Math.max(common[0], l / m.width),
          Math.max(common[1], t / m.baseHeight),
          Math.min(common[2], r / m.width),
          Math.min(common[3], b / m.baseHeight),
        ]
      }
    }
    for (const m of models) {
      const groupView = { limits }
      if (common) {
        const [l, t, r, b] = common
        groupView.frame = [l * m.width, t * m.baseHeight, r * m.width, b * m.baseHeight]
        check(
          (r - l) * m.width >= 90 && (b - t) * m.baseHeight >= 65,
          'The labels and legends leave too little room for a shared plot. Reduce their size or use independent plot areas.',
        )
      }
      if (m.narrowed.length) groupView.narrowed = m.narrowed
      m.next = { ...m.chart, groupView }
      // Validate final positions including risk labels and user annotations
      // before replacing any of the displayed charts.
      ScientificDrawing.render(m.next)
    }
    return models
  }
  // Style controls and worksheet updates can change chart data in place.
  // Cache only identical inputs and derived settings, never just object identity.
  const signature = (o) => JSON.stringify([o.chart, o.plotGroup, o.seriesError])
  const cache = new WeakMap()
  function refreshPage(items, strict) {
    const notes = []
    for (const o of items) if (!o.plotGroup && o.chart?.groupView) o.chart = bare(o.chart)
    for (const list of gather(items).values()) {
      if (list.length < 2) {
        forget(list[0])
        continue
      }
      if (!list.some((o) => o.plotGroup.reference)) {
        // With the reference removed, keep every remaining series visible.
        for (const [i, o] of list.entries()) {
          const next = { ...o.plotGroup, reference: i === 0 }
          for (const key of ['x', 'y']) if (next[key] === 'reference') next[key] = 'union'
          o.plotGroup = next
        }
      }
      const record = cache.get(list[0].chart)
      if (
        !strict &&
        record?.size === list.length &&
        list.every((o) => cache.get(o.chart) === record && record.get(o.chart) === signature(o))
      )
        continue
      try {
        const models = measure(list)
        const known = new Map()
        for (const m of models) {
          m.o.chart = m.next
          known.set(m.next, signature(m.o))
          cache.set(m.next, known)
        }
      } catch (e) {
        if (strict === list[0].plotGroup.id) throw e
        const warning = String(e.message).slice(0, 320)
        notes.push(warning)
        for (const o of list) if (o.chart) o.chart = { ...bare(o.chart), groupView: { warning } }
      }
    }
    return notes
  }
  function refresh(d) {
    if (!d) return []
    return Artboards.records(d).flatMap((page) => refreshPage(page.things))
  }
  function inspect(d, o) {
    const v = o.plotGroup
    if (!v) return null
    const others = d.things.filter((q) => q.plotGroup?.id === v.id)
    return {
      ...v,
      reference: (others.find((q) => q.plotGroup.reference) || others[0])?.id,
      members: others.map((q) => q.id),
      ...o.chart?.groupView,
    }
  }

  const sizes = ['reference', 'landscape', 'classic', 'wide', 'square', 'portrait', 'strip']
  const actions = ['match', 'detach']
  const layouts = ['keep', 'row', 'column', 'grid']
  const areas = ['page', 'selection']
  const copies = ['none', 'chart', 'series']
  function config(a, n) {
    const l = a.layout ?? 'keep'
    const options = {
      action: a.action ?? 'match',
      x: a.x ?? 'none',
      y: a.y ?? 'none',
      align: a.align ?? true,
      layout: l,
      ratio: a.ratio ?? 'reference',
      area: a.area ?? 'page',
      columns: a.columns ?? Math.ceil(Math.sqrt(n)),
      gap: a.gap ?? 18,
      margin: a.margin ?? (a.area === 'selection' ? 0 : 24),
      copy: a.copy ?? 'none',
    }
    const choices = {
      action: actions,
      x: modes,
      y: modes,
      layout: layouts,
      area: areas,
      ratio: sizes,
      copy: copies,
    }
    for (const [k, v] of Object.entries(choices)) check(v.includes(options[k]), 'Check graph ' + k + '.')
    check(typeof options.align === 'boolean', 'Choose whether to match the plot areas.')
    check(
      Number.isInteger(options.columns) && options.columns >= 1 && options.columns <= cap,
      'Choose a grid with 1–24 columns.',
    )
    for (const k of ['gap', 'margin'])
      check(
        Number.isFinite(options[k]) && options[k] >= 0 && options[k] <= 2000,
        'Use a graph ' + k + ' from 0 to 2,000 pixels.',
      )
    return options
  }
  function place(d, items, a) {
    const n = items.length
    const columns = a.layout === 'row' ? n : a.layout === 'column' ? 1 : Math.min(a.columns, n)
    const rows = Math.ceil(n / columns)
    const local = a.area === 'selection'
    const x = (local ? Math.min(...items.map((o) => o.x)) : 0) + a.margin
    const y = (local ? Math.min(...items.map((o) => o.y)) : 0) + a.margin
    const w = (local ? Math.max(...items.map((o) => o.x + o.w)) : d.w) - a.margin - x
    const h = (local ? Math.max(...items.map((o) => o.y + o.h)) : d.h) - a.margin - y
    const native = items.map((o) => ScienceData.sizes(o.chart))
    const heights = Array.from({ length: rows }, (_, j) =>
      Math.max(...native.slice(j * columns, (j + 1) * columns).map((q) => q[1])),
    )
    const total = heights.reduce((u, v) => u + v, 0)
    const cw = native[0][0]
    const scale = Math.min((w - (columns - 1) * a.gap) / (cw * columns), (h - (rows - 1) * a.gap) / total)
    check(
      scale > 0 && Math.min(cw, ...heights) * scale >= 24,
      'Make more room for the graphs. Reduce the margin, gaps or number of columns.',
    )
    const left = x + (w - (columns - 1) * a.gap - cw * columns * scale) / 2
    let top = y + (h - (rows - 1) * a.gap - total * scale) / 2
    for (const [i, o] of items.entries()) {
      const [width, height] = native[i]
      o.w = scale * width
      o.h = scale * height
      o.x = left + (i % columns) * (o.w + a.gap)
      o.y = top
      if ((i + 1) % columns === 0) top += heights[Math.floor(i / columns)] * scale + a.gap
    }
  }

  function apply(d, items, input = {}) {
    check(items.length >= 1 && new Set(items).size === items.length, 'Select each graph once.')
    check(
      items.every((o) => !o.locked && d.things.includes(o)),
      'Choose unlocked graphs on this artboard.',
    )
    const a = config(input, items.length)
    const match = a.action === 'match'
    const updated = items.map((o) => ({ ...o, chart: bare(o.chart) }))
    if (match) {
      check(
        items.length >= 2 && items.length <= cap && items.every(eligible),
        'Select 2–24 individual graphs with X and Y axes.',
      )
      const arranged = a.layout !== 'keep'
      if (arranged)
        check(
          items.every(
            (o) => !(o.rot || o.skew || o.flip || o.flipY || o.plane || o.crop || o.clips?.length),
          ),
          'Remove rotations, reflections, crops and projections before arranging graphs in a grid.',
        )
      const lead = input.reference != null ? updated.find((o) => o.id === input.reference) : updated[0]
      check(lead, 'Choose the reference graph from your selection.')
      const id = uid()
      const share = a.align || a.x !== 'none' || a.y !== 'none'
      check(
        share || arranged || a.copy !== 'none',
        'Choose plot alignment, shared limits, a layout or a style to copy.',
      )
      const ratio = a.ratio === 'reference' ? lead.chart.style.ratio || 'landscape' : a.ratio
      for (const o of updated) {
        const prev = o.chart.style
        const base =
          a.copy === 'none' || o === lead
            ? prev
            : ScienceData.matchStyle(prev, lead.chart.style, { copySeries: a.copy === 'series' })
        const style = { ...base }
        if (arranged) style.ratio = ratio
        else if (prev.ratio) style.ratio = prev.ratio
        else delete style.ratio
        o.chart = { ...o.chart, style }
        if (share) o.plotGroup = { id, reference: lead === o, align: a.align, x: a.x, y: a.y }
        else {
          forget(o)
          ScientificDrawing.render(o.chart)
        }
      }
      if (arranged) place(d, updated, a)
      if (share) refreshPage(updated, id)
    } else {
      check(
        items.every((o) => o.plotGroup),
        'Select matched graphs to detach.',
      )
      updated.forEach(forget)
    }
    items.forEach((o, i) => {
      const next = updated[i]
      if (!next.plotGroup) delete o.plotGroup
      Object.assign(o, next)
    })
    refreshPage(d.things)
    return items
  }

  return { cap, eligible, validate, apply, refresh, remap, inspect, config, measure }
})()
