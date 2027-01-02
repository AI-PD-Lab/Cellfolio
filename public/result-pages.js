// One calculation can contribute several independent, linked plots and tables.
// Panel studio owns the geometry, lettering and subsequent layout edits.
const ResultPages = (() => {
  const check = (v, message) => {
    if (!v) throw Error(message)
  }
  const styles = ['grid', 'feature', 'banner', 'row', 'stack']
  const allowed = new Set(
    'arrangement columns gap margin labels size color start frames slices animate destination preset'.split(
      ' ',
    ),
  )
  const clean = (s, n = 120) =>
    String(s ?? '')
      .replace(/[\x00-\x1f]/g, ' ')
      .trim()
      .slice(0, n)
  function list(result) {
    return ['plot', 'table'].flatMap((kind) =>
      result[kind + 's'].map((v, index) => {
        const name = kind === 'plot' ? v.title : v.name
        return {
          id: kind + ':' + index,
          kind,
          index,
          name: clean(name) || (kind === 'plot' ? 'Graph ' : 'Table ') + (index + 1),
          ...(kind === 'table' ? { rows: v.rows.length, columns: v.headers.length } : {}),
        }
      }),
    )
  }
  function collections(result) {
    const all = list(result)
    const plots = all.filter((v) => v.kind === 'plot')
    const tables = all.filter((v) => v.kind === 'table')
    const small = tables
      .slice()
      .sort(
        (a, b) =>
          Math.max(0, a.columns - 6) - Math.max(0, b.columns - 6) ||
          Math.max(0, a.rows - 10) - Math.max(0, b.rows - 10),
      )
    const out = []
    const add = (id, name, items, arrangement = 'grid') => {
      const chosen = [...new Set(items.filter(Boolean))].slice(0, 12)
      if (chosen.length < 2 || out.some((o) => o.ids.join() === chosen.map((x) => x.id).join())) return
      out.push({ id, name, ids: chosen.map((v) => v.id), arrangement })
    }
    const match = (choices, ...names) => names.map((pattern) => choices.find((v) => pattern.test(v.name)))
    if (result.method === 'peak_area') {
      add('peaks', 'Peak areas', [
        ...plots.slice(0, 8),
        ...match(tables, /^Areas$/, /^Regions$/, /^Peak settings$/),
      ])
    }
    if (
      result.method === 'survival' &&
      (plots.some((v) => v.name.startsWith('Cumulative score · ')) ||
        tables.some((v) => v.name === 'Weight sensitivity'))
    ) {
      add('survival', 'Survival comparisons', [
        ...match(plots, /^(?:Kaplan–Meier|Cumulative events|Nelson–Aalen)$/, /^Cumulative score · /),
        ...match(tables, /^Survival summary$/, /^Weight sensitivity$/),
        ...(!tables.some((v) => v.name === 'Weight sensitivity')
          ? match(tables, /^Group score contributions$/)
          : []),
      ])
    }
    if (result.method === 'curve_set') {
      add('curves', 'Model comparison', [
        ...match(plots, /^Candidate curves$/, /^Comparison by /, /^Residuals$/),
        ...match(tables, /^Nested curve tests$/),
        ...(!tables.some((v) => v.name === 'Nested curve tests') ? match(tables, /^Model ranking$/) : []),
      ])
    }
    if (tables.some((t) => t.name === 'Candidate resampling')) {
      const stability = [
        ...match(
          plots,
          /^Reweighted curve$/,
          /^First-place frequency$/,
          /^Model weights$/,
          /^Out-of-bag error$/,
        ),
        ...match(tables, /^Model stability$/),
      ].filter(Boolean)
      if (stability.length < 2)
        stability.push(...match(tables, /^Candidate refit status$/, /^Candidate resampling$/))
      add('stability', 'Model stability', stability.slice(0, 4))
    }
    if (tables.some((t) => t.name === 'Omission summary')) {
      const effects = match(
        plots,
        /^Omitted fit(?:$| · )/,
        /^Refit influence(?:$| · )/,
        /^Parameter change(?:$| · )/,
        /^Left-out errors(?:$| · )/,
      ).filter(Boolean)
      if (effects.length < 2) effects.push(...match(tables, /^Omission summary$/, /^Omission cases$/))
      add('omissions', 'Leave one out', effects, 'feature')
    }
    if (tables.some((t) => t.name === 'Bootstrap refits')) {
      const refits = [
        ...match(
          plots,
          /^Bootstrap mean curves$/,
          /^Bootstrap distribution$/,
          /^Bootstrap joint estimates$/,
        ),
        ...match(tables, /^Bootstrap intervals$/),
      ].filter(Boolean)
      if (refits.length < 2) refits.push(...match(tables, /^Bootstrap refits$/))
      add('uncertainty', 'Bootstrap uncertainty', refits)
    }
    const diag = match(
      plots,
      /^Observed and fitted$/,
      /^Residuals by fit$/,
      /^Normal Q–Q$/,
      /^Scale–location$/,
    )
    add('diagnostics', 'Residual checks', diag)
    const influence = match(plots, /^Cook.s distance$/i, /leverage/i, /influential|studentized/i)
    if (influence.some(Boolean))
      add('influence', 'Influence and spread', [...influence, ...diag].filter(Boolean).slice(0, 4))
    const prediction = match(
      plots,
      /^Held-out predictions$/,
      /^Predicted vs|^Observed and fitted$/,
      /^Comparison by /,
    )
    if (prediction[0])
      add(
        'prediction',
        'Prediction',
        [plots[0], ...prediction, ...match(tables, /^Validation folds$/)].filter(Boolean).slice(0, 4),
      )
    add('overview', 'Overview', [...plots.slice(0, 4), ...small].slice(0, 4))
    if (plots.length && small.length)
      add('report', 'Graph and tables', [plots[0], ...small.slice(0, 2)], 'feature')
    add('plots', 'Graphs', plots)
    add('tables', 'Tables', tables.slice(0, 4))
    return out
  }
  function shape(layout, n, placement) {
    check(
      layout &&
        typeof layout === 'object' &&
        !Array.isArray(layout) &&
        Object.keys(layout).every((k) => allowed.has(k)),
      'Check the result page settings.',
    )
    const arrangement = layout.arrangement ?? 'grid'
    check(styles.includes(arrangement), 'Choose a page arrangement.')
    check(Number.isInteger(n) && n >= 1 && n <= 12, 'Choose between one and twelve panels.')
    check(
      layout.animate === undefined || typeof layout.animate === 'boolean',
      'Choose whether to reveal panels in sequence.',
    )
    check(!layout.animate || n > 1, 'Choose at least two panels to build a presentation.')
    check(!layout.preset || Object.hasOwn(ScienceData.looks, layout.preset), 'Choose a graph style.')
    check(arrangement === 'grid' || layout.columns == null, 'Use column counts with a grid.')
    let columns = layout.columns ?? (n === 1 ? 1 : n === 2 || n === 4 ? 2 : n <= 9 ? 3 : 4)
    let spanX = 1,
      spanY = 1
    if (arrangement === 'row') columns = n
    if (arrangement === 'stack') columns = 1
    if (arrangement === 'banner' && n > 1) {
      columns = n <= 4 ? n - 1 : n % 3 === 1 ? 3 : 2
      spanX = columns
    }
    if (arrangement === 'feature' && n > 1) {
      columns = 3
      spanX = 2
      spanY = ((n - 2) % 3) + 1
    }
    check(
      Number.isInteger(columns) &&
        columns >= 1 &&
        columns <= 8 &&
        (columns <= n || arrangement === 'feature'),
      'Use one to eight columns, up to the number of panels.',
    )
    const settings = FigurePanels.settings({
      ...layout,
      columns,
      labels: layout.labels ?? (n > 1 ? 'lower' : 'none'),
    })
    const rows = Math.ceil((spanX * spanY + n - 1) / columns)
    const width = Math.min(5000, settings.margin * 2 + columns * 640 + (columns - 1) * settings.gap)
    const cell = 400 + (settings.labels === 'none' ? 0 : settings.size * 1.52) + (settings.frames ? 24 : 0)
    const height = Math.min(5000, Math.ceil(settings.margin * 2 + rows * cell + (rows - 1) * settings.gap))
    if (placement) {
      check(
        Array.isArray(placement.slots) && placement.slots.length === n,
        'The saved layout must match every panel.',
      )
      return {
        arrangement: 'manual',
        settings: { ...settings, manual: true },
        spanX: 1,
        spanY: 1,
        width: placement.width,
        height: placement.height,
      }
    }
    return { arrangement, settings, spanX, spanY, width, height }
  }
  function pin(chart, result, kind, index) {
    const key = kind === 'table' ? 'name' : 'title'
    const entries = result[kind + 's']
    const title = entries[index]?.[key]
    if (chart.link && title && title.length <= 160 && entries.filter((x) => x[key] === title).length === 1)
      chart.link.outputName = title
    return chart
  }
  function build(engine, original, sheet, result, options, outputs, layout = {}, preview = false) {
    check(
      original.sheets?.find((t) => t.id === sheet.id) === sheet,
      'Refresh the worksheet before building the page.',
    )
    return place(
      engine,
      original,
      result.title || sheet.name,
      outputs,
      layout,
      preview,
      (target, i, { arrangement, spanX, spanY }) => {
        check(
          target &&
            ['plot', 'table'].includes(target.kind) &&
            !target.target &&
            !target.box &&
            !target.title &&
            !target.replaceStyle &&
            target.link !== false,
          'Result pages use new linked plots and tables. Omit target, box, title and replaceStyle.',
        )
        const { kind, index = 0 } = target
        const entry = result[kind + 's'][index]
        check(
          entry && Number.isInteger(index) && index >= 0,
          'Check the ' + kind + ' index for panel ' + (i + 1) + '.',
        )
        const defaults = { fill: 'solid' }
        if (
          kind === 'plot' &&
          entry.title === 'Bootstrap joint estimates' &&
          target.style?.dot == null &&
          !target.style?.tones
        )
          defaults.tones = entry.series.map((s) => ({ dot: s.pointRadius ?? 4.1 }))
        if (!i && kind === 'plot' && !entry.facets) {
          if (arrangement === 'banner' && outputs.length > 1) defaults.ratio = spanX >= 2 ? 'strip' : 'wide'
          if (arrangement === 'feature' && spanY === 3) defaults.ratio = 'square'
          if (arrangement === 'feature' && spanY === 1 && outputs.length > 1) defaults.ratio = 'strip'
        }
        const style = ScienceData.styleChange(
          {},
          { preset: target.preset ?? layout.preset ?? 'paper', values: { ...defaults, ...target.style } },
        )
        const chart = pin(
          ScienceData.linked(sheet, result, index, kind, options, style),
          result,
          kind,
          index,
        )
        return { chart, kind, index }
      },
    )
  }
  // Recovered project pages can draw from several independent worksheets.
  function place(engine, original, title, outputs, layout, preview, draw, placement) {
    check(Array.isArray(outputs), 'Choose result panels.')
    const { settings, arrangement, spanX, spanY, width, height } = shape(layout, outputs.length, placement)
    const destination = layout.destination ?? (DataExplorer.canUsePage(original) ? 'page' : 'board')
    check(destination === 'board' || destination === 'page', 'Choose a new artboard or the empty page.')
    check(
      destination === 'board' || DataExplorer.canUsePage(original),
      'Use a new artboard to preserve existing artwork and export areas.',
    )
    let doc
    if (preview) {
      doc = engine.validate({
        name: 'Preview',
        w: destination === 'page' ? original.w : width,
        h: destination === 'page' ? original.h : height,
        things: [],
        paper: destination === 'page' ? original.paper : '#ffffff',
      })
    } else {
      doc = structuredClone(original)
      if (destination === 'board')
        doc = Artboards.edit(doc, {
          action: 'new',
          name: clean(title, 90),
          width,
          height,
          paper: '#ffffff',
        }).doc
    }
    const panels = [],
      placed = [],
      warnings = []
    for (const [i, target] of outputs.entries()) {
      const { chart, kind, index } = draw(target, i, { arrangement, spanX, spanY })
      const entry = chart[kind],
        style = chart.style || {}
      if (preview) {
        delete chart.link
        delete chart.composition
      }
      const name = clean(chart.title, 80) || 'Panel ' + (i + 1)
      if (
        kind === 'table' &&
        (style.startRow ||
          style.startCol ||
          entry.rows.length > (style.rowCount || 10) ||
          entry.headers.length > (style.colCount || 6))
      )
        warnings.push(
          name +
            ' shows a subset of ' +
            entry.rows.length +
            ' rows × ' +
            entry.headers.length +
            ' columns.',
        )
      const [w, h] = ScienceData.sizes(chart)
      ScientificDrawing.render(chart)
      const item = engine.author.insertChart(doc, chart, { x: 0, y: 0, w, h, layerName: name })
      const id = crypto.randomUUID()
      LayerTree.wrap([item], { id, name })
      doc.things.push(item)
      panels.push({
        id,
        name,
        ...(i ? {} : { spanX, spanY }),
        ...(placement ? { slot: placement.slots[i] } : {}),
      })
      placed.push({ kind, index, object: item.id })
    }
    doc.panelLayout = { settings, panels }
    const built = FigurePanels.build(engine, settings, undefined, doc)
    let next = built.doc
    if (layout.animate && !preview) {
      const shown = []
      next.storyboard = built.panels.map((p, i) => {
        shown.push(...LayerTree.members(next.things, p.id).map((o) => o.id))
        return {
          id: crypto.randomUUID(),
          name: panels[i].name,
          layers: [...shown],
          holdMs: 1500,
          transition: i ? 'draw' : 'cut',
          transitionMs: i ? 850 : 0,
          ease: 'smooth',
        }
      })
      next = engine.validate(next)
    }
    return {
      doc: next,
      board: Artboards.active(next),
      settings: built.settings,
      destination,
      arrangement,
      outputs: placed,
      panels: built.panels,
      selection: built.panels.flatMap((p) => p.layers),
      warnings,
    }
  }
  return { list, collections, shape, build, place, pin }
})()
