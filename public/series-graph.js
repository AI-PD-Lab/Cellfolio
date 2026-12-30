// A figure graph can draw directly from several independent worksheets.
// Keep a plot snapshot for exchange. Rebuild all series together so filters,
// category order and comparisons cannot accidentally mix refreshes.
const SeriesGraph = (() => {
  const shapes = {
    points: 'Points',
    line: 'Line',
    linepoints: 'Line and symbols',
    step: 'Step line',
    smooth: 'Smooth line',
    dash: 'Dashed line',
    area: 'Area',
    stem: 'Stems',
    bubble: 'Bubbles',
    bar: 'Bars',
    stack: 'Stacked bars',
    error: 'Points with intervals',
    lineerror: 'Line with intervals',
    barerror: 'Bars with intervals',
    cap: 'Interval caps',
    band: 'Interval band',
    xyerror: 'X and Y intervals',
    segments: 'Segments',
    vectors: 'Vectors',
    rugBottom: 'Bottom rug',
    rug: 'Side rug',
    pie: 'Pie',
    donut: 'Doughnut',
  }
  const summary = {
    raw: 'Individual values',
    mean: 'Mean',
    sd: 'Mean ± SD',
    sem: 'Mean ± SEM',
    median: 'Median',
    iqr: 'Median and IQR',
    range: 'Mean and range',
  }
  const tests = {
    is: 'equals',
    isNot: 'does not equal',
    includes: 'contains',
    above: '>',
    below: '<',
    atLeast: '≥',
    atMost: '≤',
    empty: 'is empty',
    filled: 'has a value',
  }
  const roles = {
    x: 'X',
    y: 'Y',
    label: 'Point label',
    size: 'Size',
    xLow: 'X lower',
    xHigh: 'X upper',
    low: 'Lower',
    high: 'Upper',
    spread: 'Y error',
    toX: 'X end',
    toY: 'Y end',
  }
  const errors = ['barerror', 'lineerror', 'error', 'cap', 'band', 'xyerror']
  const contents = 'title x y xMode sortCategories categories series legend horizontal'.split(' ')
  const fields = [
    'sheet',
    'shape',
    'name',
    ...Object.keys(roles),
    'where',
    'start',
    'end',
    'sort',
    'summary',
    'missing',
    'scale',
    'offset',
  ]
  const escapeIndex = ['constructor', '__proto__', 'prototype']
  const own = (v, k) => Object.hasOwn(v, k)
  const check = (v, m = 'Check the series settings.') => {
    if (!v) throw Error(m)
  }
  const keys = (v, allowed) =>
    check(
      v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).every((k) => allowed.includes(k)),
      'Choose only supported graph and series fields.',
    )
  const string = (v, max = 120) => {
    check(
      typeof v === 'string' && v.length <= max && !/[\x00-\x08\x0b-\x1f]/.test(v),
      'Use text of up to ' + max + ' characters.',
    )
    return v
  }
  const bool = (v) => {
    check(typeof v === 'boolean', 'Choose whether to use the graph option.')
    return v
  }
  const index = (n, lo = 0, hi = 255) => {
    check(
      Number.isInteger(n) && n >= lo && n <= hi,
      'Use a row or column between ' + lo + ' and ' + hi + '.',
    )
    return n
  }
  const column = (v) => (typeof v === 'string' ? string(v) : index(v))
  const valid = (n) => Number.isFinite(n) && Math.abs(n) <= 1e150
  const finite = (v) => {
    check(valid(v), 'Choose a finite value between −10¹⁵⁰ and 10¹⁵⁰.')
    return v
  }
  const number = (v) => {
    if (typeof v === 'number') return valid(v) ? v : null
    if (typeof v !== 'string' || !/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(v.trim()))
      return null
    const x = Number(v)
    return valid(x) ? x : null
  }
  const choice = (v, items) => {
    check(typeof v === 'string' && own(items, v), 'Choose one of ' + Object.keys(items).join(', ') + '.')
    return v
  }
  const isEmpty = (v) => v == null || String(v).trim() === ''
  const text = (v) =>
    String(v ?? '')
      .trim()
      .replace(/[\x00-\x1f]/g, ' ')
  const isPart = (v) => ['pie', 'donut'].includes(v)
  const extra = (s) =>
    s.shape === 'bubble'
      ? ['size']
      : ['vectors', 'segments'].includes(s.shape)
        ? ['toX', 'toY']
        : errors.includes(s.shape) && (!s.summary || s.summary === 'raw')
          ? [
              ...(s.shape === 'xyerror' ? ['xLow', 'xHigh'] : []),
              ...(s.spread == null ? ['low', 'high'] : ['spread']),
            ]
          : []
  function condition(v) {
    keys(v, ['column', 'test', 'value'])
    const test = choice(v.test || 'is', tests)
    const z = { column: column(v.column), test }
    if (!['empty', 'filled'].includes(test)) {
      check(
        typeof v.value === 'string' || typeof v.value === 'boolean' || valid(v.value),
        'Enter the value to match.',
      )
      z.value = string(String(v.value), 1000)
      if (!['is', 'isNot', 'includes'].includes(test))
        check(number(z.value) != null, 'Enter a number for this filter.')
    }
    return z
  }
  function layer(v) {
    keys(v, fields)
    const sheet = string(v.sheet, 100)
    check(/^[\w.-]+$/.test(sheet) && !escapeIndex.includes(sheet), 'Choose a source worksheet.')
    const u = {
      sheet,
      shape: choice(v.shape || 'points', shapes),
      summary: choice(v.summary || 'raw', summary),
    }
    if (v.name != null) u.name = string(v.name)
    if (v.start != null) u.start = index(v.start, 1, 100000)
    if (v.end != null) u.end = index(v.end, u.start ?? 1, 100000)
    if (v.where != null) {
      check(Array.isArray(v.where) && v.where.length <= 8, 'Use up to eight conditions per series.')
      if (v.where.length) u.where = v.where.map(condition)
    }
    for (const k of ['scale', 'offset']) if (v[k] != null) u[k] = finite(v[k])
    if (v.sort != null) u.sort = bool(v.sort)
    if (v.missing != null) {
      check(['skip', 'gap', 'error'].includes(v.missing), 'For missing rows choose skip, gap or error.')
      u.missing = v.missing
    }
    if (['sd', 'sem', 'iqr', 'range'].includes(u.summary))
      check(errors.includes(u.shape), 'Choose a series with intervals for this summary.')
    if (errors.includes(u.shape) && u.summary !== 'raw')
      check(['sd', 'sem', 'iqr', 'range'].includes(u.summary), 'Choose a summary that computes intervals.')
    if (['vectors', 'segments', 'bubble', 'xyerror'].includes(u.shape))
      check(u.summary === 'raw', 'Use individual columns for this type of series.')
    if (u.summary !== 'raw') check(v.label == null, 'Use point labels on individual values only.')
    const roles = ['x', 'y', 'label', ...extra({ ...u, spread: v.spread })]
    for (const k of roles) {
      if (v[k] == null && ['x', 'label'].includes(k)) continue
      check(v[k] != null, 'Choose a source column for ' + k + '.')
      u[k] = column(v[k])
    }
    return u
  }
  function spec(v) {
    keys(v, contents)
    const xMode = v.xMode || 'number'
    check(['number', 'category'].includes(xMode), 'Select a numeric or categorical horizontal axis.')
    check(
      Array.isArray(v.series) && v.series.length >= 1 && v.series.length <= 120,
      'Choose 1 to 120 series for the graph.',
    )
    const out = { xMode, series: v.series.map(layer) }
    for (const k of ['x', 'y', 'title']) if (v[k] != null) out[k] = string(v[k])
    for (const k of ['sortCategories', 'legend', 'horizontal']) if (v[k] != null) out[k] = bool(v[k])
    if (v.categories != null && xMode === 'category') {
      check(
        Array.isArray(v.categories) && v.categories.length > 0 && v.categories.length <= 2000,
        'Use 1 to 2,000 category labels.',
      )
      const labels = v.categories.map((k) => text(string(k)))
      check(
        labels.every(Boolean) && new Set(labels).size === labels.length,
        'Use distinct category labels.',
      )
      out.categories = labels
    }
    if (out.series.some((s) => isPart(s.shape)))
      check(
        out.series.length === 1 && xMode === 'category',
        'Use one categorical series for a pie or doughnut.',
      )
    if (out.series.some((s) => ['xyerror', 'vectors', 'segments'].includes(s.shape)))
      check(xMode === 'number', 'Use numeric X values for XY intervals, segments or vectors.')
    return out
  }
  function match(cell, f) {
    const value = text(cell)
    switch (f.test) {
      case 'is':
        return value === f.value
      case 'isNot':
        return value !== f.value
      case 'includes':
        return value.toLowerCase().includes(f.value.toLowerCase())
      case 'empty':
        return !value
      case 'filled':
        return !!value
    }
    const a = number(cell),
      b = number(f.value)
    return (
      a != null &&
      (f.test === 'above' ? a > b : f.test === 'below' ? a < b : f.test === 'atLeast' ? a >= b : a <= b)
    )
  }
  function columnAt(sheet, key) {
    const pos = typeof key === 'string' ? sheet.headers.indexOf(key) : key
    check(pos >= 0 && pos < sheet.headers.length, 'Column “' + key + '” is missing in ' + sheet.name + '.')
    return pos
  }
  const quantile = (values, q) => {
    const p = (values.length - 1) * q,
      i = Math.floor(p)
    return values[i] * (1 - p + i) + values[Math.ceil(p)] * (p - i)
  }
  function summarize(batch, mode) {
    const bins = new Map()
    for (const {
      point: [x, y],
    } of batch) {
      if (!bins.has(x)) bins.set(x, [])
      bins.get(x).push(y)
    }
    const values = []
    for (const [x, ys] of bins) {
      const n = ys.length
      let mean = ys[0],
        M2 = 0
      for (let i = 1; i < n; i++) {
        const d = ys[i] - mean
        mean += d / (i + 1)
        M2 += d * (ys[i] - mean)
      }
      let point = [x, mean]
      if (mode === 'sd' || mode === 'sem') {
        check(n > 1, 'SD and SEM need at least two observations at each X value. Check ' + x + '.')
        const e = Math.sqrt(Math.max(0, M2) / (n - 1)) / (mode === 'sem' ? Math.sqrt(n) : 1)
        point.push(mean - e, mean + e)
      } else if (mode !== 'mean') {
        ys.sort((a, b) => a - b)
        if (mode === 'range') point.push(ys[0], ys.at(-1))
        else {
          point[1] = quantile(ys, 0.5)
          if (mode === 'iqr') point.push(quantile(ys, 0.25), quantile(ys, 0.75))
        }
      }
      values.push({ point, count: n })
    }
    return values
  }
  function compile(doc, values, style = {}, checkRender = true) {
    const v = spec(values)
    const sheets = new Map((doc.sheets || []).map((t) => [t.id, t]))
    const plot = {
      title: v.title || '',
      x: v.x || '',
      y: v.y || '',
      series: [],
      legend: v.legend !== false,
      horizontal: !!v.horizontal,
    }
    const categories = new Map((v.categories || []).map((q, i) => [q, i])),
      reports = []
    let visited = 0,
      nPoints = 0
    const category = v.xMode === 'category'
    for (const [i, s] of v.series.entries()) {
      const sh = sheets.get(s.sheet)
      check(sh, 'Series ' + (i + 1) + ' needs the missing worksheet “' + s.sheet + '”.')
      const at = (k) => columnAt(sh, k)
      const idx = Object.fromEntries(
        Object.keys(roles)
          .filter((k) => s[k] != null)
          .map((k) => [k, at(s[k])]),
      )
      const filters = (s.where || []).map((f) => ({ ...f, c: at(f.column) }))
      const name = s.name || sh.headers[idx.y]
      const row0 = (s.start || 1) - 1,
        last = Math.min(sh.rows.length, s.end ?? Infinity)
      check(last > row0, 'Choose rows containing values in ' + sh.name + '.')
      visited += last - row0
      check(visited <= 5000000, 'Use fewer input rows or fewer series.')
      const batches = [[]],
        omit = [],
        by = extra(s),
        scale = s.scale ?? 1,
        offset = s.offset ?? 0
      let matched = 0
      const part = isPart(s.shape)
      for (let j = row0; j < last; j++) {
        const row = sh.rows[j]
        if (!filters.every((k) => match(row[k.c], k))) continue
        matched++
        const x = s.x == null ? j + 1 : row[idx.x],
          y = number(row[idx.y]),
          xs = category ? text(x) : number(x)
        const extras = by.map((k) => number(row[idx[k]]))
        if (isEmpty(xs) || y == null || extras.some((x) => x == null)) {
          if (s.missing === 'error')
            throw Error(sh.name + ' · Row ' + (j + 1) + ' is incomplete or nonnumeric in ' + name + '.')
          omit.push(j + 1)
          if (
            s.missing === 'gap' &&
            s.summary === 'raw' &&
            ['line', 'linepoints', 'lineerror', 'smooth', 'step', 'band', 'area', 'dash'].includes(
              s.shape,
            ) &&
            batches.at(-1).length
          )
            batches.push([])
          continue
        }
        if (category) {
          check(xs.length <= 120, 'Shorten the category label on row ' + (j + 1) + ' to 120 characters.')
          if (!categories.has(xs)) categories.set(xs, categories.size)
          check(categories.size <= 2000, 'Choose up to 2,000 categories per graph.')
        }
        const corrected = finite(y * scale + offset)
        const point = [xs, corrected]
        if (s.shape === 'bubble') {
          check(extras[0] >= 0, name + ' · Use a nonnegative bubble size on row ' + (j + 1) + '.')
          point.push(...extras)
        } else if (s.shape === 'vectors' || s.shape === 'segments') {
          point.push(extras[0], finite(extras[1] * scale + offset))
        } else if (errors.includes(s.shape) && s.summary === 'raw') {
          if (s.shape === 'xyerror') {
            const [a, b] = extras.splice(0, 2)
            check(a <= xs && b >= xs, name + ' · Check X intervals on row ' + (j + 1) + '.')
            point.push(a, b)
          }
          const delta = s.spread != null ? extras[0] : null
          const lo = delta == null ? extras[0] : y - delta,
            hi = delta == null ? extras[1] : y + delta
          check(lo <= y && y <= hi, name + ' · Check Y intervals on row ' + (j + 1) + '.')
          const a = finite(lo * scale + offset),
            b = finite(hi * scale + offset)
          point.push(Math.min(a, b), Math.max(a, b))
        }
        check(!part || corrected > 0, 'Pie and doughnut values must be positive.')
        check(s.shape !== 'stack' || corrected >= 0, 'Stacked bars need nonnegative values.')
        batches.at(-1).push({ point, label: s.label != null ? text(row[idx.label]).slice(0, 120) : null })
      }
      check(batches[0].length, name + ' · No complete rows remain after filtering.')
      const notes = {
        name,
        sheet: sh.id,
        worksheet: sh.name,
        revision: sh.revision,
        rows: last - row0,
        excluded: last - row0 - matched,
        observations: matched - omit.length,
        skipped: omit.length,
        firstMissing: omit.slice(0, 12),
        points: 0,
      }
      for (const [k, batch] of batches.entries()) {
        if (!batch.length) continue
        const points = s.summary === 'raw' ? batch : summarize(batch, s.summary)
        if (s.sort && !category) points.sort((a, b) => a.point[0] - b.point[0])
        notes.points += points.length
        nPoints += points.length
        check(
          nPoints <= 50000 && plot.series.length < 384,
          'Use at most 50,000 points and 384 line segments per graph.',
        )
        const entry = { name, shape: s.shape, points: points.map((p) => p.point), paint: i }
        if (k) entry.continueSeries = true
        if (s.label != null) entry.labels = points.map((p) => p.label)
        plot.series.push(entry)
      }
      reports.push(notes)
    }
    if (category) {
      const labels = [...categories.keys()]
      if (v.sortCategories) labels.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
      const mapping = new Map(labels.map((label, i) => [label, i]))
      plot.categories = labels
      for (const entry of plot.series) {
        for (const row of entry.points) row[0] = mapping.get(row[0])
        if (v.series[entry.paint].sort || v.sortCategories) {
          const indices = entry.points
            .map((_, i) => i)
            .sort((a, b) => entry.points[a][0] - entry.points[b][0])
          entry.points = indices.map((i) => entry.points[i])
          if (entry.labels) entry.labels = indices.map((i) => entry.labels[i])
        }
      }
    }
    const chart = ScienceData.chart({ plot, composition: v, style })
    if (checkRender) ScientificDrawing.render(chart)
    return { chart, reports, points: nPoints }
  }

  const sources = (c) => [...new Set((c?.composition?.series || []).map((s) => s.sheet))]
  const uses = (o, id) => sources(o.chart).includes(id)
  function refresh(doc) {
    for (const o of Artboards.items(doc)) {
      const c = o.chart
      if (!c?.composition) continue
      delete o.seriesError
      try {
        o.chart = compile(doc, c.composition, c.style).chart
      } catch (e) {
        o.seriesError = e.message
      }
    }
    return doc
  }
  function inspect(doc, o) {
    if (!o.chart?.composition) return {}
    try {
      const { reports, points } = compile(doc, o.chart.composition, o.chart.style)
      return { composition: o.chart.composition, inputs: reports, pointCount: points, current: true }
    } catch (e) {
      return { composition: o.chart.composition, current: false, issue: e.message }
    }
  }
  // Materialize the points, not a reconstruction of any underlying statistical
  // observations. Keep columns in each series if its X coordinates differ.
  function capture(d, c, title = '') {
    const p = c.plot
    check(
      p?.series?.length && !p.facets && p.series.every((a) => own(shapes, a.shape) && !a.continueSeries),
      'This plot needs its original worksheets. Use a basic XY, category or interval graph to extract points.',
    )
    const categorical = !!p.categories?.length
    const x0 = p.series[0].points
    const shared = p.series.every(
      (s) => s.points.length === x0.length && s.points.every((a, j) => a[0] === x0[j][0]),
    )
    check(
      !categorical ||
        (p.categories.length === new Set(p.categories).size && p.categories.every((k) => k.trim())),
      'Give each category a unique nonempty label first.',
    )
    const len = Math.max(...p.series.map((s) => s.points.length))
    const columns = [],
      series = [],
      sheet = crypto.randomUUID()
    const column = (header, values) => {
      check(
        columns.length < 256 && len * (columns.length + 1) <= 1e6,
        'This plot needs more than one worksheet. Select fewer series.',
      )
      columns.push({ header, values })
      return columns.length - 1
    }
    for (const [i, s] of p.series.entries()) {
      const a = { name: s.name, shape: s.shape, sheet }
      const at = (k) => s.points.map((r) => r[k])
      const xs = categorical ? at(0).map((j) => p.categories[j]) : at(0)
      check(
        xs.every((x) => x != null),
        'This plot uses offsets that cannot be converted to worksheet categories.',
      )
      const name = s.name || 'Series ' + (i + 1)
      a.x = i && shared ? 0 : column(shared ? p.x || 'X' : name + ' · X', xs)
      a.y = column(name, at(1))
      for (const [idx, k] of extra(a).entries()) a[k] = column(name + ' · ' + roles[k], at(idx + 2))
      if (s.labels) a.label = column(name + ' · Label', s.labels)
      series.push(a)
    }
    const rows = Array.from({ length: len }, (_, r) => columns.map((a) => a.values[r] ?? null))
    const table = Worksheets.asSheet(
      { headers: columns.map((a) => a.header), rows },
      (title || p.title || 'Plotted values').slice(0, 120),
      sheet,
      { origin: 'Displayed graph values' },
    )
    const next = ScienceData.sheets([...(d.sheets || []), table])
    const v = {
      title: p.title || '',
      x: p.x || '',
      y: p.y || '',
      series,
      xMode: categorical ? 'category' : 'number',
      ...(categorical ? { categories: p.categories } : {}),
      legend: p.legend !== false,
      horizontal: !!p.horizontal,
    }
    const tones = p.series.some((s) => isPart(s.shape))
      ? c.style?.tones || []
      : p.series.map((s) => ({ ...c.style?.tones?.[s.paint] }))
    const result = compile({ sheets: next }, v, { ...c.style, tones })
    // Verify that even empty categories stayed in the same axis position.
    if (categorical)
      check(
        JSON.stringify(result.chart.plot.categories) === JSON.stringify(p.categories),
        'The plot uses custom category order or empty groups. Keep the plot and create a new graph from its inputs.',
      )
    return { table, ...result }
  }
  function expand(doc, s, options = {}) {
    keys(options, ['by', 'columns', 'empty', 'order'])
    check(
      (options.by != null) !== (options.columns != null),
      'Choose either a grouping column or a list of Y columns.',
    )
    const t = doc.sheets?.find((v) => v.id === s.sheet)
    check(t, 'Choose a worksheet before expanding series.')
    check(!isPart(s.shape), 'Use one series on a pie or doughnut.')
    const out = []
    if (options.columns != null) {
      const ids = options.columns
      check(Array.isArray(ids) && ids.length > 0 && ids.length <= 120, 'Select 1 to 120 Y columns.')
      check(new Set(ids.map((k) => columnAt(t, column(k)))).size === ids.length, 'Choose each column once.')
      check(
        !extra(s).length,
        'Use individual X and Y series, or compute intervals from repeated X, before plotting several Y columns.',
      )
      for (const y of ids) {
        const { name, ...other } = s
        out.push(layer({ ...other, y }))
      }
    } else {
      const k = columnAt(t, column(options.by))
      const terms = (s.where || []).map((v) => ({ ...condition(v), c: columnAt(t, v.column) }))
      check(terms.length < 8, 'Leave a filter available for the group column.')
      const groups = new Set()
      const empty = options.empty == null ? false : bool(options.empty)
      const order = options.order || 'observed'
      check(
        ['observed', 'alphabetical'].includes(order),
        'Use observed or alphabetical order for the groups.',
      )
      const first = index(s.start ?? 1, 1, 100000) - 1,
        last = Math.min(t.rows.length, index(s.end ?? 100000, 1, 100000))
      for (let j = first; j < last; j++) {
        const row = t.rows[j],
          value = text(row[k])
        if ((value || empty) && terms.every((f) => match(row[f.c], f))) groups.add(value)
        check(groups.size <= 120, 'Choose a column with up to 120 groups.')
      }
      check(groups.size, 'No groups match these row settings.')
      const labels = [...groups]
      if (order === 'alphabetical') labels.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
      for (const value of labels) {
        const f = value ? { column: options.by, test: 'is', value } : { column: options.by, test: 'empty' }
        out.push(layer({ ...s, name: value || '(Blank)', where: [...(s.where || []), f] }))
      }
    }
    return out
  }
  // Annotations address plot segments. One logical series can have several
  // segments if incomplete rows break the line.
  function reorder(style, prev, order, doc, v) {
    if (!prev?.series || !style.annotations?.some((q) => q.series != null)) return
    const map = new Map()
    const next = compile(doc, v, {}, false).chart.plot.series
    order.forEach((old, paint) => {
      if (old == null) return
      let k = 0
      for (let i = 0; i < prev.series.length; i++) {
        if (prev.series[i].paint !== old) continue
        while (k < next.length && next[k].paint !== paint) k++
        if (k < next.length && !map.has(i)) map.set(i, { series: k++, paint })
      }
    })
    style.annotations = style.annotations.flatMap((q) =>
      q.series == null ? [q] : map.has(q.series) ? [{ ...q, ...map.get(q.series) }] : [],
    )
  }
  function split(doc, v, style, at, options, prev) {
    const seq = v.series
    index(at, 0, seq.length - 1)
    const result = expand(doc, seq[at], options)
    check(seq.length - 1 + result.length <= 120, 'Use up to 120 series on each graph.')
    const order = seq.map((_, i) => i),
      tones = seq.map((_, i) => ({ ...style.tones?.[i] }))
    const { name, color, ...source } = tones[at]
    const edited = result.map((_, i) => (i || !color ? { ...source } : { ...source, color }))
    tones.splice(at, 1, ...edited)
    order.splice(at, 1, ...result.map(() => null))
    seq.splice(at, 1, ...result)
    style.tones = tones
    reorder(style, prev, order, doc, v)
  }
  function action(doc, c, a) {
    const action = a.action ?? (c ? 'replace' : 'insert')
    if (action === 'extract') {
      check(c?.plot, 'Choose the scientific graph to extract.')
      const result = capture(doc, c, a.name)
      doc.sheets = [...(doc.sheets || []), result.table]
      return result.chart
    }
    let v = structuredClone(c?.composition)
    const style =
      action === 'replace' && a.style
        ? structuredClone(a.style)
        : { ...structuredClone(c?.style || {}), ...a.style }
    if (action === 'insert' || action === 'replace') v = a.values
    else {
      check(v, 'Select a graph with linked series first.')
      const n = v.series.length
      const at = index(a.at ?? (action === 'add' ? n : 0), 0, action === 'add' ? n : n - 1)
      const tones = Array.from({ length: n }, (_, i) => style.tones?.[i] || {})
      const order = v.series.map((_, i) => i)
      if (action === 'split') {
        split(doc, v, style, at, a.values, c.plot)
        return compile(doc, v, style).chart
      }
      if (action === 'add') {
        order.splice(at, 0, null)
        v.series.splice(at, 0, a.values)
        tones.splice(at, 0, {})
      } else if (action === 'update') v.series[at] = { ...v.series[at], ...a.values }
      else if (action === 'remove') {
        v.series.splice(at, 1)
        order.splice(at, 1)
        tones.splice(at, 1)
      } else if (action === 'move') {
        const to = index(a.to, 0, n - 1)
        v.series.splice(to, 0, v.series.splice(at, 1)[0])
        order.splice(to, 0, order.splice(at, 1)[0])
        tones.splice(to, 0, tones.splice(at, 1)[0])
      } else if (action === 'axes') {
        keys(
          a.values,
          contents.filter((k) => k !== 'series'),
        )
        Object.assign(v, a.values)
      } else throw Error('Choose a supported series graph command.')
      style.tones = tones
      reorder(style, c.plot, order, doc, v)
    }
    return compile(doc, v, style).chart
  }
  const guide = () => ({
    actions: ['insert', 'replace', 'extract', 'add', 'update', 'remove', 'move', 'axes', 'split'],
    fields: contents,
    series: fields,
    roles,
    shapes,
    summary,
    filters: tests,
    split:
      'Replace a series at a zero-based index with a series per Y column using values.columns, or a series per observed level of values.by. Add empty true to include blank group labels, or order alphabetical. A split creates individual filters from the current groups. New levels need a new split or an added series. Point annotations on the split series are removed to prevent mislabeling groups.',
    linking:
      'Use edit_figure with op seriesGraph. Provide values with xMode number or category, title, x and y labels, horizontal, legend and series. Set categories to pin a specific order and keep empty positions. Unlisted category labels are appended. Each series draws from its own worksheet. Choose columns by name to follow that name across reordering, or by zero-based position to follow a slot when renamed. Without x, use the row number. Rows start at 1. Use inspect_chart to read the inputs, skipped rows, status and axis settings.',
    data: 'On each series set sheet, shape, y and optional x, name, label, sort, scale and offset. Provide size for bubbles, toX and toY for segments or vectors, and either low and high columns (absolute limits) or spread (symmetric error magnitude) for intervals. Use xLow and xHigh as well for XY intervals. Numeric inputs accept plain decimal and scientific notation. Y transformations apply before summaries.',
    rows: 'Use start and end for an inclusive block of data rows. Add where as an array of up to 8 filters with column, test and value. All must match. Use missing skip to omit incomplete points, gap for separate line segments, or error to reject them. Set summary to group replicate rows at identical X values. Sample SD and SEM require two or more observations per X. IQR uses interpolated 25th and 75th percentiles.',
    editing:
      'Use insert or replace with the whole graph. Add with one complete series, update with changed properties at a zero-based series index, move with at and to, remove with at. Axes updates graph-wide fields. Style uses chart_guide, including tones by series and secondAxis series for multiple Y scales. Extract takes a basic existing graph and creates a new worksheet of its plotted coordinates, discarding the old graph binding. Use detach to keep the last displayed snapshot.',
    examples: [
      {
        op: 'seriesGraph',
        options: {
          values: {
            xMode: 'number',
            x: 'Time (s)',
            y: 'Intensity',
            series: [
              { shape: 'linepoints', sheet: 'raw', x: 'Time', y: 'Intensity' },
              { shape: 'line', sheet: 'fit', x: 'Time', y: 'Model' },
            ],
          },
        },
      },
      {
        op: 'seriesGraph',
        ids: ['plot'],
        options: {
          action: 'add',
          values: { sheet: 'summary', shape: 'band', x: 0, y: 1, low: 2, high: 3 },
        },
      },
    ],
  })
  return {
    shapes,
    roles,
    summary,
    tests,
    errors,
    extra,
    spec,
    compile,
    split,
    expand,
    reorder,
    sources,
    uses,
    refresh,
    inspect,
    capture,
    action,
    guide,
    number,
    isPart,
  }
})()
