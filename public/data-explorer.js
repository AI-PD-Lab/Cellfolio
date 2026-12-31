// Plan a small set of complementary views on the local worksheet. The plan is
// independent of observed effect sizes. It never tests hypotheses, drops a
// text value from a numeric column, or assumes that two columns are paired.
const DataExplorer = (() => {
  const check = (ok, message) => {
    if (!ok) throw Error(message)
  }
  const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/
  const clean = (v) => String(v ?? '').trim()
  function number(v) {
    if (typeof v !== 'number' && !decimal.test(clean(v))) return null
    const n = Number(v)
    return Number.isFinite(n) && Math.abs(n) <= 1e100 ? n : null
  }
  function isDate(v) {
    if (!/^\d{4}-\d\d-\d\d$/.test(v)) return false
    const d = new Date(v + 'T00:00:00Z')
    return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v
  }
  function name(h) {
    return h
      .toLowerCase()
      .replace(/[_-]/g, ' ')
      .replace(/\s*[([][^)\]]*[)\]]\s*$/, '')
      .replace(/\s+/g, ' ')
      .trim()
  }
  const idName =
    /^(?:(?:subject|sample|patient|animal|participant|individual|record|cell|image|file|row|observation|case|donor|replicate|experiment|series|object)\s*)?(?:id|identifier|index|no\.?|number|#)$|^(?:subject|sample|patient|animal|participant|individual|replicate|donor|source file|filename|index|barcode)$/
  const groupName =
    /^(?:group|arm|cohort|treatment|condition|category|class|type|session|batch|batch group|series|variant|genotype|strain|cell type|cell line|model|dataset|label|sex|gender|site|factor|split|phase)\b/
  const timeName =
    /^(?:x|time|epoch|step|frame|iteration|day|week|month|year|minute|hour|dose|distance|position|duration|concentration|wavelength|temperature|frequency|cycle|trial|elapsed|date)s?\b/
  function profile(sheet) {
    const { headers, rows } = Worksheets.contents(sheet)
    check(
      headers.length > 0 &&
        headers.length <= 256 &&
        rows.length <= 100000 &&
        rows.length * headers.length <= 1000000,
      'Choose a worksheet with up to 256 columns and one million cells.',
    )
    const blanks = new Uint16Array(rows.length)
    const columns = headers.map((heading, index) => {
      let low = Infinity,
        high = -Infinity,
        previous,
        ascending = true,
        descending = true,
        missing = 0,
        numeric = 0,
        well = 0,
        dates = 0
      const distinct = new Set(),
        unexpected = []
      for (let j = 0; j < rows.length; j++) {
        const v = rows[j][index],
          s = clean(v)
        if (!s) {
          missing++
          blanks[j]++
          continue
        }
        const value = number(v)
        distinct.add(s)
        if (value != null) {
          numeric++
          if (previous != null) {
            if (value <= previous) ascending = false
            if (value >= previous) descending = false
          }
          previous = value
          low = Math.min(low, value)
          high = Math.max(high, value)
        } else {
          if (unexpected.length < 4) unexpected.push(j + 1)
          if (/^[a-z]{1,2}0?[1-9]\d?$/i.test(s)) well++
          if (isDate(s)) dates++
        }
      }
      const present = rows.length - missing
      const kind = !present
        ? 'empty'
        : numeric === present
          ? 'numeric'
          : numeric
            ? 'mixed'
            : dates === present
              ? 'date'
              : 'text'
      const label = name(heading)
      const identifier = idName.test(label) || /^id\b/.test(label)
      const address =
        present > 1 && well === present && /^(?:well|address|plate position|location)\b/.test(label)
      const category = !!(
        present &&
        !identifier &&
        !address &&
        kind !== 'date' &&
        distinct.size >= 2 &&
        distinct.size <= 32 &&
        (groupName.test(label) || (kind === 'text' && distinct.size < present))
      )
      const measure = kind === 'numeric' && !identifier && !category && numeric >= 2
      return {
        index,
        heading,
        kind,
        present,
        missing,
        distinct: distinct.size,
        identifier,
        address,
        category,
        measure,
        axis: measure && timeName.test(label),
        ...(kind === 'numeric'
          ? {
              min: low,
              max: high,
              order: numeric < 2 ? '' : ascending ? 'increasing' : descending ? 'decreasing' : '',
            }
          : {}),
        ...(kind === 'mixed' ? { numeric, textRows: unexpected } : {}),
      }
    })
    const occupied = rows.length - blanks.filter((n) => n === headers.length).length
    const missing = columns.reduce((s, c) => s + c.missing, 0)
    return {
      sheet: sheet.id,
      revision: sheet.revision,
      rows: rows.length,
      occupied,
      complete: blanks.filter((v) => v === 0).length,
      missing,
      columns,
    }
  }
  function indexOf(data, v) {
    const c =
      typeof v === 'string'
        ? data.columns.find((f) => f.heading === v)
        : Number.isSafeInteger(v)
          ? data.columns[v]
          : null
    check(c, 'Choose an existing heading or a zero-based column index.')
    return c.index
  }
  const own = (a, k) => Object.hasOwn(a, k)
  function roles(data, choice = {}) {
    check(
      choice &&
        typeof choice === 'object' &&
        !Array.isArray(choice) &&
        Object.keys(choice).every((k) => ['values', 'x', 'group', 'series', 'paired'].includes(k)),
      'Check the worksheet column settings.',
    )
    const fields = data.columns
    const index = (v) => indexOf(data, v)
    const explicit = own(choice, 'values')
    check(
      !explicit || (Array.isArray(choice.values) && choice.values.length >= 1 && choice.values.length <= 6),
      'Choose one to six numeric responses.',
    )
    const specified = explicit ? choice.values.map(index) : []
    const requested = (k) => (choice[k] == null ? null : index(choice[k]))
    const group = own(choice, 'group')
      ? requested('group')
      : (fields.find(
          (c) =>
            c.category &&
            c.distinct < c.present &&
            !specified.includes(c.index) &&
            ![requested('x'), requested('series')].includes(c.index),
        )?.index ?? null)
    const series = requested('series')
    const measures = fields.filter((c) => c.measure && c.index !== group && c.index !== series)
    const remaining = measures.filter((c) => !specified.includes(c.index))
    const primary = remaining.find((c) => c.axis && c.distinct > 1)?.index
    check(
      choice.paired == null || typeof choice.paired === 'boolean',
      'Confirm whether responses are matched by row.',
    )
    const paired = choice.paired === true
    const x = own(choice, 'x')
      ? requested('x')
      : paired
        ? null
        : primary != null && (explicit || measures.length > 1)
          ? primary
          : group == null && !explicit && remaining.length > 1
            ? remaining[0].index
            : null
    const values = explicit
      ? specified
      : measures
          .filter((f) => f.index !== x)
          .slice(0, 4)
          .map((f) => f.index)
    const used = [x, group, series, ...values].filter((k) => k != null)
    check(used.length === new Set(used).size, 'Use different columns for each role.')
    for (const k of [...values, ...(x == null ? [] : [x])])
      check(
        fields[k].kind === 'numeric' && fields[k].present >= 2,
        'Use at least two numbers and only empty cells for missing values in “' + fields[k].heading + '”.',
      )
    check(series == null || group != null, 'Choose a group before adding a second category.')
    for (const k of [group, series])
      if (k != null)
        check(
          fields[k].distinct >= 2 && fields[k].distinct <= 32,
          'Choose a category with 2 to 32 distinct labels.',
        )
    check(!paired || values.length >= 2, 'Confirm at least two matched response columns.')
    return { values, x, group, series, paired }
  }
  function complete(rows, indices) {
    let n = 0
    for (const row of rows) if (indices.every((i) => clean(row[i]) !== '')) n++
    return n
  }
  function suggest(sheet, choice, known) {
    const data = known ?? profile(sheet)
    const use = roles(data, choice)
    const { values, x, group, series, paired } = use
    const y = values[0],
      columns = data.columns,
      rows = Worksheets.contents(sheet).rows
    const names = (indices) => indices.map((i) => columns[i].heading)
    const options = [],
      notes = []
    const mixed = columns.filter((c) => c.kind === 'mixed' && !c.category)
    if (mixed.length)
      notes.push(
        'Mixed columns contain both numbers and text. Check the indicated rows. Leave missing measurements blank.',
      )
    if (columns.some((c) => c.kind === 'date'))
      notes.push('Convert calendar dates to elapsed time in Data Lab before using a numeric axis.')
    if (data.occupied < data.rows)
      notes.push(
        data.rows -
          data.occupied +
          ' empty rows separate observations. Check whether these rows mark a break in a sequence.',
      )
    if (!values.length) {
      notes.push(
        'Choose a numeric response with at least two values. Numeric identifiers are excluded from automatic suggestions.',
      )
      return { data, roles: use, options, notes }
    }
    const add = (id, title, reason, method, indices, settings = {}, kind = 'plot', index = 0) => {
      const count = complete(rows, indices)
      if (!count && indices.length > 1 && method !== 'describe' && method !== 'hist') return
      options.push({
        id,
        title,
        reason,
        method,
        columns: names(indices),
        options: { columns: indices, ...settings },
        kind,
        index,
        complete: count,
      })
    }
    const selected = columns[y]
    const groupings = series == null ? [group, y] : [group, y, series]
    const well = columns.find((c) => c.address && c.distinct === c.present)?.index
    if (well != null && well !== y)
      add('plate', 'Plate map', 'Place each reading at its well address.', 'plate_map', [well, y], {
        plateAddress: 'well',
        plateSize: 'auto',
      })
    if (paired) {
      const size = complete(rows, values)
      if (size >= 2)
        add(
          'paired',
          'Matched observations',
          'Connect the measurements in each complete row.',
          'before_after',
          values,
        )
      else notes.push('A matched plot needs at least two complete rows.')
    }
    if (group != null) {
      add(
        'groups',
        'Individual values',
        'Compare observations within each category.',
        'grouped_values',
        groupings,
        { categoryLayer: 'plain', categoryDots: 'swarm', categoryEstimate: 'off' },
      )
      add(
        'boxes',
        'Box and points',
        'See the median, spread and individual observations.',
        'grouped_values',
        groupings,
        { categoryLayer: 'box', categoryDots: 'strip', categoryEstimate: 'off' },
      )
      if (series == null && selected.present >= columns[group].distinct * 5)
        add(
          'density',
          'Raincloud',
          'Compare the shape and spread within each group.',
          'long_groups',
          [group, y],
          { scatterSummary: 'raincloud', showData: true },
        )
    }
    if (x != null) {
      const axis = columns[x],
        together = complete(rows, [x, y])
      if (together >= 2) {
        if (axis.order && axis.axis && axis.missing === 0)
          add(
            'line',
            'Connected observations',
            'The X values are ordered. Connect them in row order.',
            'xy',
            [x, y],
            { mark: 'linepoints' },
          )
        add('scatter', 'Scatter', 'Show pairs of numeric values without fitting a model.', 'xy', [x, y], {
          mark: 'points',
        })
        if (together >= 150 && axis.distinct >= 10 && selected.distinct >= 10)
          add('hexagons', 'Binned density', 'Show concentrations of overlapping points.', 'hexbin', [x, y])
      } else notes.push('Too few rows have both numeric coordinates.')
    }
    if (group == null) {
      const category = columns.find(
        (c) =>
          c.kind === 'text' &&
          !c.identifier &&
          !c.address &&
          c.present === c.distinct &&
          c.present >= 2 &&
          c.distinct <= 20 &&
          c.missing === 0,
      )
      if (category)
        add('labels', 'Labeled bars', 'Each row has a distinct label.', 'bars', [category.index, y], {
          barMode: 'horizontal',
        })
    }
    add('histogram', 'Histogram', 'Count measurements in equal-width intervals.', 'hist', [y], { bins: 0 })
    add(
      'cumulative',
      'Cumulative distribution',
      'Check the fraction at or below each value.',
      'cumulative',
      [y],
    )
    if (group == null)
      add(
        'points',
        'Individual values',
        'See every observation with the median and interquartile range.',
        'dotplot',
        [y],
        { error: 'iqr' },
      )
    if (x == null && group == null && selected.present > 2)
      add('order', 'Observation order', 'Review variation in worksheet order.', 'sequence_plot', [y], {
        mark: 'points',
      })
    if (values.length > 1) {
      for (const [i, v] of values.entries()) {
        if (i === 0) continue
        const title = columns[v].heading
        if (group != null)
          add(
            'groups-' + v,
            title,
            'Use the same categories for this response.',
            'grouped_values',
            series == null ? [group, v] : [group, v, series],
            { categoryLayer: 'plain', categoryDots: 'swarm', categoryEstimate: 'off' },
          )
        else if (x != null && complete(rows, [x, v]) >= 2)
          add('scatter-' + v, title, 'Show another response against the same X column.', 'xy', [x, v], {
            mark: 'points',
          })
        add('histogram-' + v, title, 'Show the distribution of another measurement.', 'hist', [v], {
          bins: 0,
        })
      }
    }
    add(
      'summary',
      'Descriptive statistics',
      'Summarize columns separately. Empty cells are omitted within each column.',
      'describe',
      values,
      {},
      'table',
      0,
    )
    return { data, roles: use, options, notes }
  }

  function choose(plan, views) {
    check(
      Array.isArray(views) && views.length > 0 && views.length <= 6 && new Set(views).size === views.length,
      'Choose one to six different panels.',
    )
    return views.map((id) => {
      const v = plan.options.find((opt) => opt.id === id)
      check(v, 'Choose a suggested view for the current column assignments.')
      return v
    })
  }
  function recommended(plan) {
    const ids = plan.options.map((v) => v.id)
    if (!ids.length) return []
    const selected = [ids[0]]
    // Prefer a second measurement over a different encoding of the first.
    const extra = ids.find(
      (k) => k.startsWith('groups-') || k.startsWith('scatter-') || k.startsWith('histogram-'),
    )
    if (extra) selected.push(extra)
    for (const id of ['histogram', 'points', 'cumulative', 'summary']) {
      if (ids.includes(id) && !selected.includes(id)) selected.push(id)
      if (selected.length === 4) break
    }
    return selected.slice(0, 4)
  }
  async function calculate(sheet, view, analyze) {
    check(typeof analyze === 'function', 'Open the desktop app to preview the worksheet.')
    const result = await analyze({
      method: view.method,
      table: Worksheets.contents(sheet),
      options: view.options,
    })
    check(result?.method === view.method, 'Review this result in Data Lab.')
    return { sheet, view, result }
  }
  function graphical(entry, preset = 'paper') {
    const { view: v, result: r, sheet } = entry
    check(typeof preset === 'string' && own(ScienceData.looks, preset), 'Choose a graph style.')
    const [a, b, c] = v.columns
    const heading = {
      xy: b + ' vs ' + a,
      hexbin: b + ' vs ' + a,
      grouped_values: b + ' by ' + a + (c ? ' and ' + c : ''),
      long_groups: b + ' by ' + a,
      plate_map: b + ' by well',
      cumulative: a + ' · cumulative distribution',
      hist: a + ' · histogram',
      dotplot: a + ' · median and IQR',
      sequence_plot: a + ' in worksheet order',
      before_after: 'Matched measurements',
      bars: b + ' by ' + a,
      describe: 'Descriptive statistics',
    }[v.method]
    const values = { title: (heading || v.title).slice(0, 120), fill: 'solid' }
    if (v.method === 'cumulative') Object.assign(values, { x: a, yMin: 0, yMax: 1 })
    if (v.method === 'hist' && !sheet.imageResult) values.x = a
    if (v.kind === 'table') {
      const t = r.tables[v.index]
      values.colCount = Math.min(t.headers.length, 24)
      values.rowCount = Math.min(t.rows.length, 60)
    }
    const look = ScienceData.styleChange({}, { preset, values })
    const chart = ScienceData.linked(sheet, r, v.index, v.kind, v.options, look)
    return chart
  }
  function canUsePage(doc) {
    return !doc.things.length && !doc.panelLayout && !doc.storyboard?.length && !doc.slices?.length
  }
  function assemble(engine, original, sheet, entries, layout = {}) {
    check(
      Array.isArray(entries) &&
        entries.length >= 1 &&
        entries.length <= 6 &&
        entries.every((item) => item.sheet === sheet) &&
        new Set(entries.map((o) => o.view.id)).size === entries.length,
      'Choose up to six different results from the same worksheet.',
    )
    check(
      layout &&
        typeof layout === 'object' &&
        !Array.isArray(layout) &&
        Object.keys(layout).every((k) =>
          [
            'columns',
            'labels',
            'slices',
            'preset',
            'destination',
            'animate',
            'gap',
            'margin',
            'frames',
          ].includes(k),
        ),
      'Check the graph layout settings.',
    )
    const destination = layout.destination ?? (canUsePage(original) ? 'page' : 'board')
    check(destination === 'board' || destination === 'page', 'Choose the empty page or a new artboard.')
    check(
      destination !== 'page' || canUsePage(original),
      'Use a new artboard to preserve existing artwork and export areas.',
    )
    check(
      layout.animate === undefined || typeof layout.animate === 'boolean',
      'Choose whether to animate the panels.',
    )
    const n = entries.length
    const columns = layout.columns ?? (n === 1 ? 1 : n === 3 || n >= 5 ? 3 : 2)
    const settings = FigurePanels.settings({
      columns,
      labels: layout.labels ?? (n > 1 ? 'lower' : 'none'),
      slices: layout.slices ?? false,
      frames: layout.frames ?? false,
      gap: layout.gap ?? 24,
      margin: layout.margin ?? 34,
    })
    check(columns <= n, 'Use no more columns than panels.')
    const width = Math.min(5000, settings.margin * 2 + columns * 640 + (columns - 1) * settings.gap)
    const nRows = Math.ceil(n / columns)
    const height = Math.min(
      5000,
      settings.margin * 2 + nRows * (settings.labels === 'none' ? 400 : 446) + (nRows - 1) * settings.gap,
    )
    const existing = original.sheets?.find((s) => s.id === sheet.id)
    check(!existing || existing === sheet, 'The source worksheet changed. Prepare the panels again.')
    let doc = structuredClone(original)
    if (destination === 'board') {
      doc = Artboards.edit(doc, {
        action: 'new',
        name: ('Graphs · ' + sheet.name).replace(/[\x00-\x1f]/g, ' ').slice(0, 90),
        width,
        height,
        paper: '#ffffff',
      }).doc
    }
    if (!existing) doc.sheets = [...(doc.sheets || []), structuredClone(sheet)]
    const panels = []
    for (const entry of entries) {
      const chart = graphical(entry, layout.preset)
      const [w, h] = ScienceData.sizes(chart)
      const name = (chart.style.title || entry.view.title).replace(/[\x00-\x1f]/g, ' ').slice(0, 80)
      const item = engine.author.insertChart(doc, chart, { x: 0, y: 0, w, h, layerName: name })
      ScientificDrawing.render(chart)
      const id = crypto.randomUUID()
      LayerTree.wrap([item], { id, name })
      doc.things.push(item)
      panels.push({ id, name })
    }
    // Adopt the groups in Panel studio. Updating that layout keeps the original
    // sheet IDs, including dependencies on image measurements and formulas.
    doc.panelLayout = { settings, panels }
    const built = FigurePanels.build(engine, settings, undefined, doc)
    let result = built.doc
    if (layout.animate) {
      check(n >= 2, 'Choose at least two panels to build a presentation.')
      const groups = built.panels.map((p) => LayerTree.members(result.things, p.id))
      const shown = []
      result.storyboard = groups.map((group, i) => {
        shown.push(...group.map((o) => o.id))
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
      result = engine.validate(result)
    }
    return {
      doc: result,
      board: Artboards.active(result),
      sheet: sheet.id,
      destination,
      panels: built.panels,
      selection: built.panels.flatMap((p) => p.layers),
      settings: built.settings,
    }
  }
  function intent(value) {
    const raw = String(value ?? '')
      .trim()
      .replace(/^\/(?:plot|stats)\s+/i, '')
      .replace(/^(?:please |could you |can you )/i, '')
    const q = raw.toLowerCase().replace(/[.?!]+\s*$/, '')
    return (
      /^(?:explore|describe|profile|inspect|understand|explain|review|summari[sz]e)\s+(?:(?:this|the|my|these|that|attached|current|selected|pasted)\s+)*(?:data(?:set)?|worksheet|spreadsheet|sheet|table|columns|variables)\b/.test(
        q,
      ) ||
      /^(?:what|which)\s+(?:(?:kinds?|types?) of )?(?:plots?|charts?|graphs?|visuali[sz]ations?)\s+(?:can|could|should|would|do|fit|suit|work|make|are)\b/.test(
        q,
      ) ||
      /^(?:what|how)\s+(?:should|can|could|would|do)\s+(?:we|i|you)\s+(?:plot|graph|visuali[sz]e)(?:\s+(?:(?:this|the|my|these|that|attached|current|selected|pasted|from|on|with|for|in)\s*)*(?:dataset|data|worksheet|spreadsheet|sheet|table|columns|variables|results)\b.*)?$/.test(
        q,
      ) ||
      /^(?:suggest|recommend|choose|compare|show|give)(?: me)?(?: (?:some|a few|possible|different|suitable|the best|three|four|several|a|graph|chart|plot))*\s+(?:plots?|graphs?|charts?|views|visuali[sz]ations?|graph options|plot options)(?:\s+(?:for|from|on|using|of|to)\s+.+)?$/.test(
        q,
      ) ||
      /^(?:assemble|make|create|build|plot) (?:me )?(?:a )?(?:multi[ -]?panel(?: figure of)?|panel of|set of|page of)\s+(?:graphs?|charts?|plots?)\b/.test(
        q,
      )
    )
  }
  function explain(plan) {
    const { rows, columns, missing } = plan.data
    const { x, values, group } = plan.roles
    const count = columns.filter((c) => c.kind === 'numeric').length
    const list = [
      rows +
        (rows === 1 ? ' row' : ' rows') +
        ' and ' +
        columns.length +
        (columns.length === 1 ? ' column.' : ' columns.'),
      count +
        (count === 1 ? ' numeric column' : ' numeric columns') +
        (missing ? ', ' + missing + (missing === 1 ? ' empty cell.' : ' empty cells.') : '.'),
    ]
    if (values.length) {
      const what = [
        group != null ? 'by ' + columns[group].heading : '',
        x != null ? 'against ' + columns[x].heading : '',
      ]
        .filter(Boolean)
        .join(' and ')
      list.push('Start with ' + columns[values[0]].heading + (what ? ' ' + what : '') + '.')
    } else list.push('Choose a numeric response to see graph ideas.')
    return list.join(' ')
  }
  return Object.freeze({
    profile,
    roles,
    suggest,
    choose,
    recommended,
    calculate,
    graphical,
    assemble,
    canUsePage,
    intent,
    explain,
  })
})()
