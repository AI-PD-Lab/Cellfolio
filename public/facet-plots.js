// A panel set keeps one flat series list for graph styles, point labels,
// inspection and source links. Panel descriptors own consecutive slices only.
const FacetPlots = (() => {
  function validate(v, series, check, whole, strings, normalize) {
    check(
      v &&
        typeof v === 'object' &&
        Array.isArray(v.by) &&
        [1, 2].includes(v.by.length) &&
        Array.isArray(v.cells) &&
        v.cells.length &&
        v.cells.length <= 36,
      'Choose one or two panel fields and 1–36 panels.',
    )
    const by = strings(v.by, 2, 120)
    check(by.every(Boolean) && new Set(by).size === by.length, 'Use different headings for panel fields.')
    const seen = new Set(),
      labels = by.map(() => new Map())
    let first = 0
    const cells = v.cells.map((cell) => {
      check(
        cell &&
          Array.isArray(cell.position) &&
          cell.position.length === by.length &&
          cell.position.every((n) => whole(n, 0, 35)) &&
          Array.isArray(cell.labels) &&
          cell.labels.length === by.length &&
          whole(cell.count, 1, series.length - first) &&
          whole(cell.rows, 1, 100000) &&
          cell.plot &&
          typeof cell.plot === 'object' &&
          !cell.plot.facets,
        'Check each panel’s position, labels and data.',
      )
      const position = cell.position.slice(),
        keys = strings(cell.labels, 2, 120)
      const id = position.join('/')
      check(!seen.has(id), 'Two graphs cannot share a grid position.')
      seen.add(id)
      position.forEach((v, i) => {
        const level = labels[i]
        check(
          keys[i] && (!level.has(v) || level.get(v) === keys[i]),
          'Use one label per level of each field.',
        )
        level.set(v, keys[i])
      })
      const part = series.slice(first, first + cell.count)
      check(
        part.every((s) => !['heat', 'pie', 'donut'].includes(s.shape) && !SpecialPlots.kind(s.shape)),
        'Choose Cartesian graphs for panels.',
      )
      const { series: omit, ...plot } = normalize({ ...cell.plot, series: part })
      check(!plot.risk, 'Use a single survival plot with its risk table.')
      first += cell.count
      return { labels: keys, position, rows: cell.rows, count: cell.count, plot }
    })
    for (const level of labels)
      check(
        Math.max(...level.keys()) + 1 === level.size && new Set(level.values()).size === level.size,
        'Use consecutive panel indices and unique labels.',
      )
    check(
      first === series.length && labels.reduce((n, x) => n * x.size, 1) <= 36,
      'Check panel series and grid dimensions.',
    )
    return { by, cells, series: v.series === true }
  }
  function layout(c) {
    const s = c.style,
      f = c.plot.facets
    let pos = f.cells.map((v) => v.position)
    const grid = f.by.length === 2,
      count = pos.length
    if (grid) {
      if (s.facetTranspose) pos = pos.map(([r, k]) => [k, r])
    } else {
      const n = Math.min(count, s.facetColumns || Math.ceil(Math.sqrt(count)))
      pos = pos.map(([i]) => [Math.floor(i / n), i % n])
    }
    const rows = Math.max(...pos.map((p) => p[0])) + 1
    const cols = Math.max(...pos.map((p) => p[1])) + 1
    const gap = s.facetGap ?? 14
    const size = s.facetSize ?? Math.max(14, (s.size ?? 14) * 1.14)
    const strip =
      s.facetLabels === 'none' && !s.facetCount && (!s.facetIndex || s.facetIndex === 'none')
        ? 0
        : Math.ceil(size * 2.15)
    return { pos, grid, rows, cols, gap, size, strip }
  }
  function dimensions(c, box) {
    const { cols, rows, strip, gap } = layout(c)
    const s = c.style,
      size = s.size ?? 14
    const heading =
      27 +
      (c.title && s.showTitle !== false ? (s.titleSize ?? 22) + 9 : 0) +
      (s.subtitle ? size + 8 : 0) +
      (s.footnote ? size + 5 : 0)
    const reserve =
      s.facetLegend !== 'each' && s.legend !== 'none' && !c.plot.facets.series ? size * 2.6 : 0
    const zoom = s.facetZoom ?? (cols >= 3 ? 142 : cols === 2 ? 120 : 100)
    box = [Math.max(345, (box[0] * 100) / zoom), Math.max(252, (box[1] * 100) / zoom)]
    return [
      cols * box[0] + gap * (cols - 1) + 24,
      Math.ceil(heading + rows * (box[1] + strip) + gap * (rows - 1) + reserve),
    ]
  }
  function parts(c) {
    let start = 0
    return c.plot.facets.cells.map((cell) => {
      const first = start
      start += cell.count
      return { ...cell, first, plot: { ...cell.plot, series: c.plot.series.slice(first, start) } }
    })
  }
  function ranges(items, scope) {
    const merged = new Map()
    const result = []
    const get = (key) => {
      if (!merged.has(key)) merged.set(key, [Infinity, -Infinity])
      return merged.get(key)
    }
    for (const { row, col, stats } of items) {
      const o = {}
      for (const field of ['x', 'y', 'right']) {
        const isX = field === 'x'
        if (scope === 'free' || scope === (isX ? 'freeX' : 'freeY')) continue
        const src = stats[field]
        if (!src || !src.every(Number.isFinite)) continue
        const dst = get(field + (scope === 'grid' ? (isX ? col : row) : ''))
        dst[0] = Math.min(dst[0], src[0])
        dst[1] = Math.max(dst[1], src[1])
        o[field] = dst
      }
      result.push(o)
    }
    return result
  }
  function caption(f, s, v) {
    const title =
      s.facetLabels === 'none'
        ? ''
        : v.labels
            .map((label, j) => (s.facetLabels === 'fields' ? f.by[j] + ' = ' + label : label))
            .join(' · ')
    return [title, s.facetCount ? 'Rows ' + v.rows : ''].filter(Boolean).join('   ·   ')
  }
  function draw(c, g, trace, { context, cartesian, legend, fmt }) {
    const { s, label, rect, add } = g
    const { pos, rows, cols, strip, gap, size } = layout(c)
    const f = c.plot.facets,
      scope = s.facetScales || 'fixed'
    const items = parts(c)
    const common = s.facetLegend !== 'each'
    const seen = new Set(),
      entries = []
    let maxSymbol = 0,
      vectorMax = 0
    for (const [i, v] of items.entries()) {
      const [row, col] = pos[i]
      const style = { ...s, showTitle: false, subtitle: '', footnote: '', transparent: true }
      if (common) style.legend = 'none'
      const tag = JSON.stringify(v.labels)
      const annotations = []
      if (style.annotations)
        style.annotations = style.annotations.flatMap((q, id) => {
          if (
            q.panel
              ? q.panel !== tag
              : q.series != null && (q.series < v.first || q.series >= v.first + v.count)
          )
            return []
          annotations.push(id)
          return [q.series == null ? q : { ...q, series: q.localSeries ?? q.series - v.first }]
        })
      v.annotations = annotations
      const chart = { title: '', style, plot: v.plot },
        ctx = context(chart)
      ctx.measure = (stats) => {
        Object.assign(v, { row, col, chart, stats })
        maxSymbol = Math.max(maxSymbol, stats.largest)
        vectorMax = Math.max(vectorMax, stats.vectorMax || 0)
        for (const entry of stats.legend) {
          if (seen.has(entry.name)) continue
          entries.push(entry)
          seen.add(entry.name)
        }
      }
      try {
        cartesian(chart, ctx)
      } catch (err) {
        throw Error(v.labels.join(' · ') + ' · ' + err.message)
      }
    }
    // A wide split already identifies each measurement by name in its strip.
    const shared = common && !(f.series && (!s.legend || s.legend === 'auto'))
    const key = legend(
      c,
      { ...g, s: { ...s, legend: !shared ? 'none' : s.legend === 'inside' ? 'bottom' : s.legend } },
      entries,
    )
    const width = (key.right + 10 - 12 - gap * (cols - 1)) / cols
    const height = (key.bottom - key.top - gap * (rows - 1)) / rows
    if (width < 230 || height - strip < 180)
      throw Error('Use smaller panel headings, a simpler legend or a taller aspect ratio.')
    const scale = ranges(items, scope)
    // Keep frames aligned even when brackets or labels differ in length.
    const frame = [0, 0, width, height - strip]
    for (const [i, v] of items.entries()) {
      const child = context(v.chart, null, [width, height - strip])
      child.shared = scale[i]
      child.maxSymbol = maxSymbol
      child.vectorMax = vectorMax
      child.measureFrame = (l, t, r, b, hSig, vSig) => {
        frame[0] = Math.max(frame[0], l)
        frame[1] = Math.max(frame[1], t)
        frame[2] = Math.min(frame[2], r)
        frame[3] = Math.min(frame[3], b)
        v.hSig = hSig
        v.vSig = vSig
      }
      try {
        cartesian(v.chart, child)
      } catch (err) {
        throw Error(v.labels.join(' · ') + ' · ' + err.message)
      }
    }
    if (g.audit) g.audit.panels = { rows, columns: cols, axes: scope, by: f.by, cells: [] }
    if (g.audit?.collect) {
      g.audit.samples = new Map()
      g.audit.axes = { callouts: [], inBreaks: 0, frame: [0, key.top, g.W, key.bottom], rightSeries: [] }
    }
    for (const [i, v] of items.entries()) {
      const { row, col, chart } = v
      const x = 12 + col * (width + gap),
        y = key.top + row * (height + gap)
      const text = caption(f, s, v)
      const prefix =
        s.facetIndex === 'letters'
          ? (i >= 26 ? 'a' : '') + String.fromCharCode(97 + (i % 26))
          : s.facetIndex === 'numbers'
            ? String(i + 1)
            : ''
      if (strip) {
        if (s.facetHeader === 'band') rect(x, y, width, strip, s.facetFill || g.hair, 'none', 0, 4)
        if (s.facetHeader === 'rule')
          g.line(x, y + strip - 1, x + width, y + strip - 1, s.facetFill || g.hair, 1.2)
        if (prefix)
          label(
            x + 9,
            y + strip * 0.5 + size * 0.33,
            prefix,
            size,
            'start',
            s.facetInk || g.ink,
            true,
            3 * size,
          )
        if (text)
          label(
            x + width / 2,
            y + strip * 0.5 + size * 0.33,
            text,
            size,
            'middle',
            s.facetInk || g.ink,
            true,
            width - (prefix ? 7 * size : 20),
          )
      }
      const top = y + strip
      const audit = g.audit ? { collect: !!g.audit.collect } : null
      const child = context(chart, trace ? (m) => trace({ ...m, panelX: x, panelY: top }) : null, [
        width,
        height - strip,
      ])
      child.audit = audit
      child.commonFrame = frame
      if (s.facetOuter) {
        const sameCol = items.filter((w) => w.col === col),
          sameRow = items.filter((w) => w.row === row)
        child.omitH = sameCol.some((w) => w.row > row) && sameCol.every((w) => w.hSig === v.hSig)
        child.omitV = sameRow.some((w) => w.col < col) && sameRow.every((w) => w.vSig === v.vSig)
      }
      child.shared = scale[i]
      child.maxSymbol = maxSymbol
      child.vectorMax = vectorMax
      try {
        cartesian(chart, child)
      } catch (err) {
        throw Error(v.labels.join(' · ') + ' · ' + err.message)
      }
      add('<g transform="translate(' + fmt(x) + ' ' + fmt(top) + ')">' + child.out.join('') + '</g></g>')
      if (audit) {
        const { collect, samples, ...summary } = audit
        const caption = JSON.stringify(v.labels)
        const axes = audit.axes
        if (axes?.callouts)
          axes.callouts = axes.callouts.map((m) => ({ ...m, index: v.annotations[m.index] }))
        if (collect) {
          const global = g.audit.axes
          global.inBreaks += axes.inBreaks
          global.rightSeries = [...new Set([...global.rightSeries, ...axes.rightSeries])]
          for (const mark of axes.callouts || [])
            global.callouts.push({
              ...mark,
              cx: x + mark.cx,
              cy: top + mark.cy,
              tx: x + mark.tx,
              ty: top + mark.ty,
            })
          for (const sample of samples?.values() || []) {
            const series = v.first + sample.series
            g.audit.samples.set(series * 50001 + sample.point, {
              ...sample,
              series,
              cx: x + sample.cx,
              cy: top + sample.cy,
              frameTop: top + axes.frame[1],
              panel: caption,
              localSeries: sample.series,
            })
          }
        }
        g.audit.panels.cells.push({
          row,
          col,
          labels: v.labels,
          rows: v.rows,
          series: v.first,
          count: v.count,
          origin: [x, top],
          ...summary,
        })
      }
    }
    if (g.audit?.collect && s.annotations?.length) {
      const ids = new Set(g.audit.axes.callouts.map((v) => v.index))
      const gone = s.annotations.flatMap((v, i) => (ids.has(i) ? [] : [i]))
      if (gone.length) g.audit.axes.hiddenCallouts = gone
    }
    key.draw()
  }
  return { validate, parts, layout, dimensions, draw }
})()
