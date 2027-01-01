// Portable data contracts for the editor, renderer, Worker and MCP.
// A chart stores the last successful drawing as well as an optional live binding.
// Readers without local scientific processing can still inspect, style and export it.
const ScienceData = (() => {
  const valid = (ok, message) => {
    if (!ok) throw Error(message)
  }
  const numeric = (n, min = -1e150, max = 1e150) => Number.isFinite(n) && n >= min && n <= max
  const whole = (n, lo, hi) => Number.isInteger(n) && numeric(n, lo, hi)
  const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
  const key = (s) =>
    typeof s === 'string' &&
    /^[\w.-]{1,100}$/.test(s) &&
    !['__proto__', 'prototype', 'constructor'].includes(s)
  const color = (s) => typeof s === 'string' && /^#[a-fA-F0-9]{6}$/.test(s)
  const text = (s, n = 120) =>
    String(s ?? '')
      .replace(/[\x00-\x08\x0B-\x1F]/g, ' ')
      .slice(0, n)
  const strings = (list, max = 1000, len = 120) => {
    valid(
      Array.isArray(list) &&
        list.length <= max &&
        list.every((v) => typeof v === 'string' || Number.isFinite(v)),
      'Check the list of labels.',
    )
    return list.map((v) => text(v, len))
  }
  const paints = {
    orchard: ['#2469B5', '#D64C38', '#138669', '#8E58A6', '#D68A0C', '#778697', '#CC5082', '#29A5B8'],
    colorblind: ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#E69F00', '#56B4E9', '#282C39', '#F0E442'],
    slate: ['#202532', '#737D91', '#AAB3C1', '#4F596E', '#BEC4CD', '#333B4A', '#949EAF', '#666E79'],
    cobalt: ['#3A51A7', '#319EBB', '#03A67C', '#E98243', '#C24455', '#673F7D', '#8AB44E', '#797F95'],
    meadow: ['#087F71', '#D18324', '#5376CC', '#B15377', '#374A63', '#60A684', '#BC5449', '#9B83BD'],
    plum: ['#6B42C5', '#0D9488', '#D25875', '#A87712', '#3E6FB2', '#AB69AE', '#508B60', '#5E6577'],
    flare: ['#A83136', '#E36F35', '#E9AE3F', '#4D75AB', '#184D64', '#954C7A', '#97733B', '#549385'],
    deep: ['#152B4A', '#23609D', '#439BC3', '#75C0CA', '#A6D4CF', '#8AA6C0', '#3D5768', '#3B7A77'],
  }
  const shapes = {
    ...(typeof SpecialPlots !== 'undefined' ? SpecialPlots.shapes : {}),
    raster: 2,
    link: 2,
    line: 2,
    points: 2,
    linepoints: 2,
    smooth: 2,
    dash: 2,
    area: 2,
    step: 2,
    censor: 2,
    stem: 2,
    bar: 2,
    stack: 2,
    hist: 4,
    error: 4,
    cap: 4,
    lineerror: 4,
    barerror: 4,
    band: 4,
    heat: 3,
    strip: 2,
    violin: 3,
    box: 6,
    bubble: 3,
    heatPoints: 3,
    heatBubble: 4,
    swarm: 2,
    rainLeft: 2,
    rainRight: 2,
    cloudLeft: 3,
    cloudRight: 3,
    ridge: 3,
    rug: 2,
    rugBottom: 2,
    xyerror: 6,
    stackArea: 4,
    floating: 4,
    candle: 5,
    bridges: 2,
    segments: 4,
    vectors: 4,
    nested: 2,
    groupMean: 2,
    fan: 6,
    donut: 2,
    pie: 2,
  }
  const markers = ['circle', 'square', 'diamond', 'triangle', 'plus', 'cross', 'down', 'none']
  const fonts = ['Arial', 'Helvetica', 'Georgia', 'Times New Roman', 'Verdana', 'Courier New']
  const families = ['landscape', 'classic', 'wide', 'square', 'portrait', 'strip']
  const note = (v) => text(v, 450)
  function plain(data, max = 20000, limits = {}) {
    let n = 0
    function copy(v, depth, bound = 120000) {
      valid(++n <= max && depth < 12, 'Settings are too large or deeply nested.')
      if (isObject(v)) {
        const names = Object.keys(v)
        valid(names.length <= 500 && names.every(key), 'Invalid setting name.')
        return Object.fromEntries(
          names.map((k) => [k, copy(v[k], depth + 1, Object.hasOwn(limits, k) ? limits[k] : undefined)]),
        )
      }
      if (Array.isArray(v)) return v.map((c) => copy(c, depth + 1))
      valid(
        v == null || typeof v === 'boolean' || numeric(v) || (typeof v === 'string' && v.length <= bound),
        'Invalid setting value.',
      )
      return v
    }
    return copy(data, 0)
  }
  function table(t, strict = false) {
    valid(
      isObject(t) &&
        Array.isArray(t.headers) &&
        t.headers.length >= 1 &&
        t.headers.length <= (strict ? 256 : 512),
      'Check column headings.',
    )
    const headers = strings(t.headers, 512, strict ? 120 : 240).map((v) => v.trim())
    if (strict)
      valid(
        headers.every(Boolean) && new Set(headers).size === headers.length,
        'Use a unique name for every column.',
      )
    valid(
      Array.isArray(t.rows) &&
        t.rows.length <= (strict ? 100000 : 1000000) &&
        t.rows.length * headers.length <= 1000000,
      'Use up to one million cells per table.',
    )
    const rows = t.rows.map((r, i) => {
      valid(
        Array.isArray(r) && r.length === headers.length,
        'Check the number of cells in row ' + (i + 1) + '.',
      )
      return r.map((v) => {
        valid(
          v == null ||
            Number.isFinite(v) ||
            (typeof v === 'string' && v.length <= 4096) ||
            typeof v === 'boolean',
          'Use numbers or text in each cell.',
        )
        return v == null ? null : typeof v === 'boolean' ? (strict ? Number(v) : v) : v
      })
    })
    return { name: text(t.name || 'Worksheet'), headers, rows }
  }
  function binding(value) {
    valid(isObject(value) && key(value.sheet) && key(value.method), 'Check the worksheet and method.')
    valid(whole(value.index ?? 0, 0, 500), 'Check the selected result.')
    const options = plain(value.options || {})
    valid(isObject(options) && JSON.stringify(options).length <= 50000, 'Check the analysis settings.')
    return {
      sheet: value.sheet,
      ...(value.inputHeaders ? { inputHeaders: strings(value.inputHeaders, 256, 120) } : {}),
      method: value.method,
      index: value.index ?? 0,
      ...(typeof value.outputName === 'string' && value.outputName ? { outputName: text(value.outputName, 160) } : {}),
      options,
      revision: whole(value.revision, 1, 1e9) ? value.revision : 1,
      ...(value.software ? { software: plain(value.software, 60) } : {}),
      ...(value.notes ? { notes: strings(value.notes, 200, 500) } : {}),
    }
  }
  function imageResult(link) {
    valid(
      isObject(link) && key(link.image) && whole(link.index, 0, 100000),
      'Check the linked image and result index.',
    )
    return {
      image: link.image,
      index: link.index,
      name: text(link.name, 160),
      ...(link.unit ? { unit: text(link.unit, 20) } : {}),
    }
  }
  function columnProgram(entry, t) {
    const p = entry.formulas
    valid(isObject(p) && !entry.source && !entry.imageResult, 'Use column formulas in an input worksheet.')
    valid(
      whole(p.count, 1, Math.min(12, t.headers.length - 1)) &&
        typeof p.text === 'string' &&
        p.text.length > 0 &&
        p.text.length <= 1800 &&
        whole(p.revision, 1, 1e9),
      'Check calculated columns.',
    )
    valid(
      Array.isArray(p.tokens) && p.tokens.length <= 1000 && JSON.stringify(p.tokens).length <= 96000,
      'Check worksheet formula references.',
    )
    const tokens = p.tokens.map((k) => {
      if (typeof k === 'string') return k
      valid(
        isObject(k) &&
          ['letter', 'heading'].includes(k.kind) &&
          typeof k.heading === 'string' &&
          t.headers.includes(k.heading),
        'A formula refers to a missing column.',
      )
      return { kind: k.kind, heading: k.heading }
    })
    return { text: p.text, count: p.count, revision: p.revision, tokens }
  }
  function sheets(values) {
    valid(Array.isArray(values) && values.length <= 120, 'Keep up to 120 worksheets in one project.')
    const ids = new Set()
    let count = 0
    const list = values.map((entry) => {
      valid(
        isObject(entry) && key(entry.id) && !ids.has(entry.id),
        'Every worksheet needs a unique identifier.',
      )
      ids.add(entry.id)
      valid(!entry.source || !entry.imageResult, 'Each sheet can have only one source.')
      const t = table(entry, true)
      count += t.headers.length * t.rows.length
      valid(count <= 2500000, 'The workbook has more than 2.5 million cells.')
      return {
        ...t,
        id: entry.id,
        revision: whole(entry.revision, 1, 1e9) ? entry.revision : 1,
        ...(entry.origin ? { origin: note(entry.origin) } : {}),
        ...(entry.source ? { source: binding(entry.source) } : {}),
        ...(entry.formulas ? { formulas: columnProgram(entry, t) } : {}),
        ...(entry.imageResult ? { imageResult: imageResult(entry.imageResult) } : {}),
        ...(entry.example === true ? { example: true } : {}),
      }
    })
    const byId = new Map(list.map((t) => [t.id, t]))
    for (const entry of list) {
      const seen = new Set([entry.id])
      for (let ref = entry.source; ref; ref = byId.get(ref.sheet)?.source) {
        valid(!seen.has(ref.sheet), 'Circular worksheet reference.')
        seen.add(ref.sheet)
      }
    }
    return list
  }
  function imageLab(value) {
    valid(
      isObject(value) &&
        Array.isArray(value.sources) &&
        value.sources.length >= 1 &&
        value.sources.length <= 12,
      'Choose up to 12 sources.',
    )
    let bytes = 0
    const sources = value.sources.map((src) => {
      if (src.sample === 'hdr') {
        if (src.bracket != null && (!Number.isFinite(src.bracket) || Math.abs(src.bracket) > 12))
          throw Error('Choose a test exposure between −12 and +12 EV.')
        return { sample: 'hdr', ...(src.bracket != null ? { bracket: src.bracket } : {}) }
      }
      if (src.sample === 'camera')
        return { sample: 'camera', ...(src.develop ? { develop: plain(src.develop, 40) } : {}) }
      if (['stack', 'spots', 'rgb', 'timelapse', 'volume', 'spectra', 'motion', 'cutouts'].includes(src.sample))
        return { sample: src.sample }
      if (src.canvas) {
        valid(
          isObject(src.canvas) && whole(src.canvas.width, 1, 16384) && whole(src.canvas.height, 1, 16384),
          'Choose a valid canvas size.',
        )
        return { name: text(src.name || 'Untitled', 180), canvas: plain(src.canvas, 32) }
      }
      valid(
        typeof src.bytes === 'string' &&
          /^(?:data:image\/[\w.+-]+;base64,)?[A-Za-z0-9+/]+=*$/.test(src.bytes),
        'Check the stored image data.',
      )
      bytes += src.bytes.length
      valid(bytes <= 91 * 1024 * 1024, 'The original images exceed the total image size limit.')
      const name = text(src.name || 'Image.png', 180)
        .split(/[\\/]/)
        .at(-1)
      valid(
        whole(src.series ?? 0, 0, 5000) && whole(src.level ?? 0, 0, 100) && whole(src.part ?? 0, 0, 95),
        'Check image series and resolution.',
      )
      return {
        name,
        bytes: src.bytes,
        ...(src.part != null ? { part: src.part } : {}),
        ...(src.raw ? { raw: plain(src.raw, src.raw.window ? 192 : 32) } : {}),
        ...(src.develop ? { develop: plain(src.develop, 40) } : {}),
        ...(src.matrix ? { matrix: true } : {}),
        series: src.series ?? 0,
        level: src.level ?? 0,
      }
    })
    const recipe = plain(value.recipe || {}, 300000, {
      xml: 12 * 1024 ** 2,
      training: 12 * 1024 ** 2,
      changes: 512000,
      marks: 2500000,
      cubeData: 5600000,
    })
    valid(
      isObject(recipe) &&
        Array.isArray(recipe.steps || []) &&
        (recipe.steps || []).length <= 80 &&
        (recipe.steps || []).every((step) => isObject(step) && key(step.op)) &&
        JSON.stringify(recipe).length <=
          ((Array.isArray(recipe.layers) && recipe.layers.some((layer) => layer?.effect === 'color_lut')) ||
          recipe.steps?.some((step) =>
            ['tracking.load_model', 'segment.restore_training'].includes(step.op),
          )
            ? 19 * 1024 ** 2
            : 4000000),
      'Invalid Image Lab recipe.',
    )
    return {
      sources, recipe,
      ...(value.engine ? { engine: text(value.engine) } : {}),
      ...(value.movie ? { movie: FigureMovie.validate(value.movie) } : {}),
    }
  }
  function plot(value) {
    valid(
      isObject(value) &&
        Array.isArray(value.series) &&
        value.series.length > 0 &&
        value.series.length <= 384,
      'Choose a plot with at least one series.',
    )
    let count = 0
    const series = value.series.map((s, i) => {
      valid(
        isObject(s) && Object.hasOwn(shapes, s.shape) && Array.isArray(s.points) && s.points.length > 0,
        'Choose a valid series type and data points.',
      )
      const n = shapes[s.shape]
      count += s.points.length
      valid(count <= 50000, 'Use up to 50,000 points in a plot.')
      valid(
        s.points.every((p) => Array.isArray(p) && p.length === n && p.every((v) => numeric(v))),
        'Check the numeric values in ' + text(s.name || 'series ' + (i + 1)) + '.',
      )
      if (['ridge', 'cloudLeft', 'cloudRight', 'violin'].includes(s.shape))
        valid(
          s.points.every((p) => p[2] >= 0 && p[2] <= 1.00001),
          'Use a relative density between zero and one.',
        )
      if (s.shape === 'bubble' || s.shape === 'heatBubble')
        valid(
          s.points.every((p) => p[2] >= 0),
          'Use nonnegative sizes.',
        )
      if (s.shape === 'pie' || s.shape === 'donut')
        valid(
          s.points.every((p) => p[1] > 0),
          'Pie values must be positive.',
        )
      const out = {
        name: text(s.name || 'Series ' + (i + 1)),
        shape: s.shape,
        points: s.points.map((p) => p.slice()),
        paint: whole(s.paint, 0, 1000) ? s.paint : i,
      }
      if (s.shape === 'vectors') VectorField.read(s, out, valid, numeric)
      if (numeric(s.pointRadius, 0.25, 18)) out.pointRadius = s.pointRadius
      if (s.labels?.length) {
        valid(s.labels.length === s.points.length, 'Check point labels.')
        out.labels = strings(s.labels, 50000)
      }
      for (const field of ['continueSeries', 'narrow']) if (s[field]) out[field] = true
      return out
    })
    const out = { title: text(value.title), x: text(value.x), y: text(value.y), series }
    if (typeof value.subtitle === 'string' && value.subtitle) out.subtitle = text(value.subtitle)
    for (const k of ['categories', 'rowLabels']) if (value[k]?.length) out[k] = strings(value[k], 2000)
    if (value.slotWidth != null) {
      valid(out.categories && numeric(value.slotWidth, 0.01, 1), 'Use a width within the category.')
      out.slotWidth = value.slotWidth
      if (value.jitterColor === true) out.jitterColor = true
    }
    if (value.tests?.length) {
      valid(
        Array.isArray(value.tests) && value.tests.length <= 1000 && out.categories,
        'Check linked comparison data.',
      )
      out.tests = value.tests.map((d) => {
        valid(
          whole(d.a, 0, out.categories.length - 1) &&
            whole(d.b, 0, out.categories.length - 1) &&
            d.a !== d.b &&
            numeric(d.p, 0, 1),
          'Check the comparison and p value.',
        )
        return { a: d.a, b: d.b, p: d.p, test: text(d.test), adjusted: !!d.adjusted }
      })
    }
    if (value.hideWeights === true && series[0].shape === 'forestRows') out.hideWeights = true
    if (value.continuousGrid === true && series[0].shape === 'heat') out.continuousGrid = true
    if (value.horizontal) out.horizontal = true
    if (value.invertY === true) out.invertY = true
    if (value.dual === true) out.dual = true
    if (value.equal === true) out.equal = true
    if (Array.isArray(value.colors) && value.colors.length <= 384 && value.colors.every(color))
      out.colors = value.colors.slice()
    if (value.legend === false) out.legend = false
    if (
      Array.isArray(value.domain) &&
      value.domain.length === 2 &&
      value.domain.every((v) => numeric(v)) &&
      value.domain[0] < value.domain[1]
    )
      out.domain = [...value.domain]
    if (value.bounds) {
      valid(
        Array.isArray(value.bounds) &&
          value.bounds.length === 4 &&
          value.bounds.every((v) => v == null || numeric(v)),
        'Check the plot bounds.',
      )
      out.bounds = [...value.bounds]
    }
    if (value.risk?.length) {
      valid(Array.isArray(value.risk) && value.risk.length <= 20, 'Use up to 20 risk groups.')
      let total = 0
      out.risk = value.risk.map((row) => {
        valid(
          isObject(row) &&
            Array.isArray(row.points) &&
            row.points.length > 0 &&
            (total += row.points.length) <= 100000,
          'Check risk table size.',
        )
        let last = -1,
          previous = null
        const points = row.points.map((point) => {
          valid(Array.isArray(point) && point.length === 4, 'Check risk table points.')
          const [time, n, d, c] = point
          valid(
            numeric(time, 0) &&
              time > last &&
              whole(n, 1, 100000) &&
              whole(d, 0, n) &&
              whole(c, 0, n - d) &&
              (previous === null || n === previous),
            'Check time order and numbers at risk.',
          )
          last = time
          previous = n - d - c
          return [time, n, d, c]
        })
        return { name: text(row.name), points }
      })
      if (value.riskTimes) {
        valid(
          Array.isArray(value.riskTimes) &&
            value.riskTimes.length <= 40 &&
            value.riskTimes.every((v, i, a) => numeric(v, 0) && (!i || v > a[i - 1])),
          'Use up to 40 distinct risk table times in order.',
        )
        out.riskTimes = value.riskTimes.slice()
      }
      if (value.medians) {
        valid(
          Array.isArray(value.medians) &&
            value.medians.length === out.risk.length &&
            value.medians.every((v) => v === null || numeric(v, 0)),
          'Check the median times for each group.',
        )
        out.medians = value.medians.slice()
      }
    }
    if (value.rules?.length) {
      valid(Array.isArray(value.rules) && value.rules.length <= 40, 'Use at most 40 reference lines.')
      out.rules = value.rules.map((r) => {
        valid(Array.isArray(r) && ['x', 'y'].includes(r[0]) && numeric(r[1]), 'Check reference lines.')
        return [r[0], r[1], text(r[2], 48)]
      })
    }
    if (series[0].shape === 'directionSector')
      out.direction = DirectionPlots.read(value.direction, valid, whole)
    if (typeof SpecialPlots !== 'undefined') SpecialPlots.check(out, valid, whole)
    if (series[0].shape === 'heat')
      valid(
        out.categories &&
          out.rowLabels &&
          series.every(
            (s) =>
              s.shape === 'heat' &&
              s.points.every(
                (p) =>
                  whole(p[0], 0, out.categories.length - 1) && whole(p[1], 0, out.rowLabels.length - 1),
              ),
          ),
        'Check the heatmap labels.',
      )
    if (value.raster != null || series.some((v) => v.shape === 'raster')) {
      const field = value.raster
      valid(
        series[0].shape === 'raster' &&
          series[0].points.length === 2 &&
          series.slice(1).every((v) => ['line', 'points', 'linepoints', 'dash'].includes(v.shape)) &&
          !value.categories &&
          !value.facets &&
          !value.dual &&
          out.bounds?.every((v) => numeric(v)) &&
          out.domain,
        'Choose a calibrated intensity map and optional traces.',
      )
      const [x0, x1, y0, y1] = out.bounds,
        [a, b] = series[0].points
      valid(
        x0 < x1 && y0 < y1 && x0 === a[0] && x1 === b[0] && y0 === a[1] && y1 === b[1],
        'The map must cover its calibrated coordinate range.',
      )
      valid(
        isObject(field) &&
          whole(field.width, 2, 8192) &&
          whole(field.height, 2, 4096) &&
          field.width * field.height <= 1000000 &&
          typeof field.values === 'string' &&
          field.values.length === 4 * Math.ceil((field.width * field.height * 4) / 3) &&
          /^[A-Za-z0-9+/]+={0,2}$/.test(field.values) &&
          atob(field.values).length === field.width * field.height * 4,
        'Use a float32 intensity map of at most one million samples.',
      )
      valid(
        ['night', 'ember', 'mono', 'negative'].includes(field.ramp),
        'Choose a starting palette for the map.',
      )
      out.raster = { width: field.width, height: field.height, ramp: field.ramp, values: field.values }
    }
    if (value.gridMeta != null)
      out.gridMeta = PositionMaps.validate(value.gridMeta, out, { valid, whole, strings, text, isObject })
    if (value.facets != null) {
      valid(!out.risk && !out.tests, 'Keep panel-specific tests in the corresponding panel.')
      out.facets = FacetPlots.validate(value.facets, series, valid, whole, strings, plot)
    }
    return out
  }
  const mapFields = typeof PositionMaps === 'undefined' ? {colors:[], flags:[], visual:[]} : PositionMaps
  const styleChoices = {
    ...mapFields.choices,
    ...DirectionPlots.choices,
    ...VectorField.choices,
    facetScales: ['fixed', 'freeX', 'freeY', 'free', 'grid'],
    facetLegend: ['shared', 'each'],
    facetHeader: ['plain', 'rule', 'band'],
    facetIndex: ['none', 'letters', 'numbers'],
    facetLabels: ['values', 'fields', 'none'],
    palette: Object.keys(paints),
    font: fonts,
    ratio: families,
    grid: ['none', 'major', 'both', 'vertical', 'dotted'],
    frame: ['left', 'box', 'none', 'origin'],
    legend: ['auto', 'none', 'bottom', 'right', 'top', 'inside'],
    symbol: markers,
    fill: ['tint', 'solid', 'outline'],
    valuePlacement: ['auto', 'above', 'below', 'right', 'left', 'middle'],
    valueOverlap: ['avoid', 'allow', 'hide'],
    breakLayout: ['equal', 'proportional'],
    breakSymbol: ['slashes', 'zigzag', 'gap'],
    xScale: GraphAxes.scales,
    yScale: GraphAxes.scales,
    rightScale: GraphAxes.scales,
    secondAxis: ['none', 'series', 'units'],
    rightFormat: GraphAxes.formats,
    xFormat: GraphAxes.formats,
    yFormat: GraphAxes.formats,
    format: ['auto', 'fixed', 'scientific', 'percent'],
    angle: ['auto', 'flat', 'diagonal', 'vertical'],
    riskMode: ['none', 'risk', 'events', 'censored', 'full', 'probability', 'riskPercent'],
    riskSchedule: ['axis', 'readings'],
    medianGuides: ['none', 'horizontal', 'both'],
    testMode: ['off', 'all', 'control', 'significant', 'chosen', 'letters'],
    testFormat: ['p', 'stars', 'both'],
    testAlphabet: ['lower', 'upper'],
    testOrder: ['forward', 'reverse'],
    theme: ['paper', 'clean', 'classic', 'dark', 'mono'],
    heat: ['diverge', 'sequential', 'viridis', 'fire', 'gray', 'icefire', 'magma', 'cividis', 'night', 'ember', 'mono', 'negative'],
    matrixView: ['mixed', 'tiles', 'text', 'dots'],
    triangle: ['full', 'lower', 'upper'],
    stripes: ['none', 'rows', 'columns', 'rules'],
    align: ['left', 'right', 'center'],
    heading: ['dark', 'light', 'plain'],
    pattern: ['solid', 'dash', 'dot'],
    errors: ['caps', 'lines', 'none'],
    bandMode: ['ribbon','fill','lines','bars','none'],
    errorSide: ['both', 'plus', 'minus'],
    xErrorSide: ['both', 'plus', 'minus'],
    errorPattern: ['solid', 'dash', 'dot'],
    pairPattern: ['solid', 'dash', 'dot'],
    pairPaint: ['neutral', 'series'],
    tileShape: ['square', 'soft', 'circle'],
    spokeGrid: ['polygon', 'round'],
    spaceColor: ['value', 'series'],
    flowColor: ['source', 'target', 'neutral', 'mix'],
  }
  const styleText = [
    'rightPrefix',
    'rightSuffix',
    'rightTitle',
    'xPrefix',
    'xSuffix',
    'yPrefix',
    'ySuffix',
    'title',
    'x',
    'y',
    'z',
    'rampTitle',
    'areaTitle',
    'forestHeading',
    'subtitle',
    'footnote',
    'prefix',
    'suffix',
  ]
  const styleColors = [
    ...mapFields.colors,
    ...DirectionPlots.colors,
    'facetFill',
    'facetInk',
    'testColor',
    'errorColor',
    'valueColor',
    'rightColor',
    'leftColor',
    'ink',
    'background',
    'lineColor',
    'accent',
    'low',
    'high',
    'middle',
  ]
  const styleBools = [
    ...mapFields.flags,
    ...DirectionPlots.flags,
    ...VectorField.flags,
    'facetCount',
    'facetTranspose',
    'facetOuter',
    'areaKey',
    'forestValues',
    'forestWeights',
    'forestNull',
    'forestArea',
    'forestBands',
    'forestCaps',
    'valueMatch',
    'valueBacking',
    'invertRight',
    'rightZero',
    'xOnlyTicks',
    'yOnlyTicks',
    'rightOnlyTicks',
    'values',
    'transparent',
    'hideX',
    'hideY',
    'invertX',
    'invertY',
    'horizontal',
    'equal',
    'xZero',
    'yZero',
    'bold',
    'hollow',
    'minor',
    'colorByPoint',
    'showLegendTitle',
    'labels',
    'showTitle',
    'zeroLine',
    'compact',
    'showRowNumbers',
    'showHeader',
    'firstBold',
    'heatValues',
    'showN',
    'colorKey',
    'scanPixels',
    'scanOutline',
    'clockwise',
    'scaleLabels',
    'reverseRamp',
    'clusterBands',
    'rowTree',
    'colTree',
    'squareCells',
    'filterTests',
    'matrixStars',
    'noDiagonal',
    'showPairP',
    'setTotals',
    'arrows',
    'profilePoints',
    'dropLines',
    'meshEdges',
    'spaceWalls',
    'fieldPoints',
    'hideZ',
  ]
  const styleRanges = {
    ...mapFields.ranges,
    ...VectorField.ranges,
    facetZoom: [65, 180],
    facetColumns: [1, 12, 1],
    facetGap: [0, 120],
    facetSize: [7, 52],
    valueSize: [6, 44],
    valueGap: [0, 80],
    breakSpace: [8, 80],
    xDigits: [0, 12, 1],
    yDigits: [0, 12, 1],
    rightDigits: [0, 12, 1],
    rightTicks: [2, 30, 1],
    rightStep: [1e-100, 1e100],
    rightMin: [],
    rightMax: [],
    rightFactor: [],
    rightOffset: [],
    azimuth: [-360, 360],
    elevation: [5, 85],
    height3d: [0.15, 3],
    meshWeight: [0.1, 6],
    binGap: [0, 8],
    nodeGap: [0, 80],
    nodeWidth: [1, 60],
    nodeRadius: [1, 55],
    flowTint: [0.02, 1],
    curvature: [0, 1],
    size: [7, 32],
    titleSize: [9, 46],
    weight: [0.1, 10],
    dot: [0.25, 18],
    barWidth: [0.1, 1],
    caps: [0, 24],
    errorWeight: [0.1, 10],
    pairWeight: [0.1, 10],
    pairStrength: [0, 1],
    axisWidth: [0.1, 7],
    jitter: [0, 0.9],
    swarmWidth: [0.1, 1],
    swarmGap: [0, 5],
    gridLevels: [2, 16, 1],
    treeWeight: [0.1, 8],
    treeSize: [0.25, 2.4],
    dotScale: [0.1, 1.2],
    startAngle: [-360, 360],
    padAngle: [0, 12],
    tileGap: [0, 16],
    innerRadius: [0, 0.9],
    densityWidth: [0.1, 1],
    whiskerWidth: [0.04, 1],
    groupPoint: [0.08, 1.5],
    gap: [0, 1],
    band: [0, 1],
    bandEvery: [1, 1000, 1],
    riskSize: [7, 24],
    testAlpha: [0.000001, 1],
    testLimit: [1, 10, 1],
    testSize: [6, 32],
    digits: [0, 12, 1],
    xTicks: [2, 30, 1],
    yTicks: [2, 30, 1],
    startRow: [0, 1000000, 1],
    rowCount: [1, 60, 1],
    startCol: [0, 512, 1],
    colCount: [1, 24, 1],
    xMin: [],
    xMax: [],
    yMin: [],
    yMax: [],
    heatGap: [0, 12],
    heatStepX: [0, 2000],
    heatStepY: [0, 2000],
    heatMin: [],
    heatMax: [],
    xStep: [1e-100, 1e100],
    yStep: [1e-100, 1e100],
    baseline: [],
    forestReference: [],
    rowHeight: [12, 80],
  }
  // Permanent, public style keys. MCP, the sidebar and saved projects use
  // the same choices and limits rather than maintaining separate copies.
  const looks = {
    paper: {
      name: 'Cellfolio',
      style: {
        theme: 'paper',
        palette: 'orchard',
        font: 'Arial',
        size: 14,
        titleSize: 22,
        weight: 2.3,
        dot: 4.1,
      },
    },
    journal: {
      name: 'Journal figure',
      style: {
        theme: 'classic',
        palette: 'colorblind',
        font: 'Helvetica',
        size: 15,
        titleSize: 18,
        weight: 1.75,
        dot: 3.75,
        axisWidth: 1.4,
        grid: 'none',
        fill: 'tint',
        heat: 'cividis',
      },
    },
    ink: {
      name: 'Black and white',
      style: {
        theme: 'mono',
        palette: 'slate',
        font: 'Arial',
        size: 14,
        titleSize: 19,
        weight: 2.15,
        dot: 4.4,
        axisWidth: 1.55,
        grid: 'none',
        heat: 'gray',
        hollow: true,
      },
    },
    lecture: {
      name: 'Talk and slides',
      style: {
        theme: 'clean',
        palette: 'plum',
        font: 'Helvetica',
        size: 19,
        titleSize: 28,
        weight: 3.35,
        dot: 5.6,
        axisWidth: 2,
        grid: 'none',
        bold: true,
      },
    },
    midnight: {
      name: 'Dark slides',
      style: {
        theme: 'dark',
        palette: 'cobalt',
        font: 'Helvetica',
        size: 17,
        titleSize: 25,
        weight: 2.85,
        dot: 5,
        axisWidth: 1.7,
        grid: 'major',
        heat: 'magma',
      },
    },
    quiet: {
      name: 'Light grid',
      style: {
        theme: 'paper',
        palette: 'deep',
        font: 'Arial',
        size: 14,
        titleSize: 20,
        weight: 2,
        dot: 3.8,
        axisWidth: 1.35,
        grid: 'dotted',
        fill: 'tint',
        heat: 'sequential',
      },
    },
    panels: {
      name: 'Compact panels',
      style: {
        theme: 'clean',
        palette: 'meadow',
        font: 'Arial',
        size: 13,
        titleSize: 17,
        weight: 2,
        dot: 3.8,
        axisWidth: 1.3,
        frame: 'box',
        grid: 'none',
        legend: 'none',
      },
    },
    traditional: {
      name: 'Classic serif',
      style: {
        theme: 'classic',
        palette: 'flare',
        font: 'Georgia',
        size: 15,
        titleSize: 21,
        weight: 2,
        dot: 4,
        axisWidth: 1.5,
        grid: 'none',
        frame: 'box',
        heat: 'icefire',
      },
    },
  }
  const visualKeys = [
    ...mapFields.visual,
    ...DirectionPlots.visual,
    ...VectorField.visual,
    'valueSize',
    'valuePlacement',
    'valueOverlap',
    'valueMatch',
    'valueGap',
    'valueBacking',
    'valueColor',
    ...new Set([
      'ink',
      'background',
      'lineColor',
      'accent',
      'low',
      'high',
      'middle',
      'reverseRamp',
      'pattern',
      'symbol',
      ...Object.values(looks).flatMap((a) => Object.keys(a.style)),
    ]),
  ]
  const sharedFields = [
    'facetLegend',
    'facetHeader',
    'facetIndex',
    'facetLabels',
    'facetFill',
    'facetInk',
    'facetCount',
    'facetOuter',
    'facetZoom',
    'facetGap',
    'facetSize',
    ...new Set([
      ...visualKeys,
      'bold',
      'fill',
      'grid',
      'frame',
      'errors',
      'heat',
      'tileGap',
      'innerRadius',
      'tileShape',
      'dotScale',
      'densityWidth',
      'whiskerWidth',
      'swarmWidth',
      'swarmGap',
      'barWidth',
      'caps',
      'errorPattern',
      'errorWeight',
      'errorColor',
      'pairStrength',
      'pairPaint',
      'pairWeight',
      'pairPattern',
      'jitter',
      'groupPoint',
      'axisWidth',
      'band',
      'bandMode',
      'bandEvery',
      'gap',
      'riskSize',
      'startAngle',
      'padAngle',
      'gridLevels',
      'spokeGrid',
      'azimuth',
      'elevation',
      'spaceColor',
      'spaceWalls',
      'height3d',
      'meshEdges',
      'meshWeight',
      'binGap',
      'nodeWidth',
      'nodeRadius',
      'nodeGap',
      'flowColor',
      'flowTint',
      'curvature',
      'treeWeight',
      'heading',
      'stripes',
      'firstBold',
      'rowHeight',
      'align',
    ]),
  ]
  const scaleFields = [
    'facetScales',
    'breakSpace',
    'breakLayout',
    'breakSymbol',
    'axisBreaks',
    'secondAxis',
    'rightMin',
    'rightMax',
    'rightZero',
    'rightStep',
    'rightTicks',
    'rightScale',
    'invertRight',
    'rightFactor',
    'rightOffset',
    'rightFormat',
    'rightDigits',
    'rightPrefix',
    'rightSuffix',
    'rightTitle',
    'xDigits',
    'yDigits',
    'xFormat',
    'yFormat',
    'xPrefix',
    'yPrefix',
    'xSuffix',
    'ySuffix',
    'xOnlyTicks',
    'yOnlyTicks',
    'rightOnlyTicks',
    'extraTicks',
    'xMin',
    'yMin',
    'xMax',
    'yMax',
    'xZero',
    'yZero',
    'xStep',
    'yStep',
    'xTicks',
    'yTicks',
    'xScale',
    'yScale',
    'equal',
    'invertX',
    'invertY',
    'heatMin',
    'heatMax',
  ]
  function sharedStyle(source, scales = false) {
    const checked = style(source)
    const allowed = scales ? [...sharedFields, ...scaleFields] : sharedFields
    const copy = Object.fromEntries(Object.entries(checked).filter(([k]) => allowed.includes(k)))
    if (checked.tones)
      copy.tones = checked.tones.map(({ name, hidden, axis, errorSide, xErrorSide, ...v }) =>
        scales && axis ? { ...v, axis } : v,
      )
    return copy
  }
  function matchStyle(current, source, { copyScales = false, copySeries = true } = {}) {
    const next = { ...current }
    for (const k of sharedFields) delete next[k]
    if (copyScales) for (const k of scaleFields) delete next[k]
    const { tones, ...visual } = sharedStyle(source, copyScales)
    if (copySeries && (tones || next.tones)) {
      const amount = Math.max(tones?.length || 0, next.tones?.length || 0)
      next.tones = Array.from({ length: amount }, (_, i) => {
        const { name, hidden, axis, errorSide, xErrorSide } = next.tones?.[i] || {}
        return {
          ...tones?.[i],
          ...(!copyScales && axis ? { axis } : {}),
          ...(errorSide ? { errorSide } : {}),
          ...(xErrorSide ? { xErrorSide } : {}),
          ...(name != null ? { name } : {}),
          ...(hidden != null ? { hidden } : {}),
        }
      })
    }
    return style({ ...next, ...visual })
  }
  function applyLook(current, name) {
    valid(Object.hasOwn(looks, name), 'Choose an existing chart preset.')
    const result = { ...current }
    for (const k of visualKeys) delete result[k]
    return { ...result, ...looks[name].style }
  }
  const colorField = { type: 'string', pattern: '^#[0-9A-Fa-f]{6}$' }
  const labelField = (maxLength) => ({ type: 'string', maxLength })
  const rangeField = (min = -1e150, max = 1e150, whole = false) => ({
    type: whole ? 'integer' : 'number',
    minimum: min,
    maximum: max,
  })
  const listField = (maxItems, items) => ({ type: 'array', items, maxItems })
  const choiceField = (choices) => ({ type: 'string', enum: [...choices] })
  const objectField = (properties, required = []) => ({
    type: 'object',
    properties,
    required,
    additionalProperties: false,
  })
  function styleSchema() {
    const fields = {}
    for (const [key, choices] of Object.entries(styleChoices)) fields[key] = choiceField(choices)
    for (const [key, range] of Object.entries(styleRanges)) fields[key] = rangeField(...range)
    for (const name of styleText) fields[name] = labelField(name === 'footnote' ? 240 : 120)
    for (const name of styleColors) fields[name] = { ...colorField }
    for (const name of styleBools) fields[name] = { type: 'boolean' }
    fields.tones = listField(
      384,
      objectField({
        name: labelField(100),
        color: colorField,
        hidden: { type: 'boolean' },
        axis: choiceField(['left', 'right']),
        marker: choiceField(markers),
        weight: fields.weight,
        dot: fields.dot,
        pattern: fields.pattern,
        bandMode: fields.bandMode,
        bandEvery: fields.bandEvery,
        band: fields.band,
        errorSide: fields.errorSide,
        xErrorSide: fields.xErrorSide,
        errorPattern: fields.errorPattern,
        errorWeight: fields.errorWeight,
        errorColor: fields.errorColor,
      }),
    )
    const anchor = { axis: choiceField(['x', 'y', 'right']), value: rangeField(), label: labelField(100) }
    fields.axisBreaks = listField(
      4,
      objectField(
        {
          axis: choiceField(['x', 'y']),
          from: rangeField(),
          to: rangeField(),
          step: rangeField(1e-100, 1e100),
          lastStep: rangeField(1e-100, 1e100),
          weight: rangeField(0.01, 100),
          lastWeight: rangeField(0.01, 100),
        },
        ['axis', 'from', 'to'],
      ),
    )
    fields.extraTicks = listField(120, objectField(anchor, ['axis', 'value']))
    fields.references = listField(
      80,
      objectField(
        {
          ...anchor,
          end: rangeField(),
          color: colorField,
          textColor: colorField,
          pattern: choiceField(['solid', 'dash', 'dot']),
          width: rangeField(0.1, 10),
          strength: rangeField(0, 1),
          place: choiceField(['near', 'middle', 'far']),
          front: { type: 'boolean' },
          border: { type: 'boolean' },
        },
        ['axis', 'value'],
      ),
    )
    fields.testPairs = listField(10, { type: 'string', pattern: '^\\d{1,3}-\\d{1,3}$' })
    fields.comparisons = listField(
      10,
      objectField({ a: rangeField(), b: rangeField(), label: labelField(60) }, ['a', 'b']),
    )
    fields.annotations = listField(
      80,
      objectField(
        {
          x: rangeField(),
          y: rangeField(),
          color: colorField,
          label: labelField(100),
          arrow: { type: 'boolean' },
          series: rangeField(0, 383, true),
          panel: labelField(1600),
          localSeries: rangeField(0, 383, true),
          point: rangeField(0, 49999, true),
          paint: rangeField(0, 1000, true),
          shape: choiceField(Object.keys(shapes)),
          axis: choiceField(['y', 'right']),
          dx: rangeField(-1200, 1200),
          dy: rangeField(-1200, 1200),
          head: choiceField(['arrow', 'dot', 'none']),
          content: choiceField(['value', 'pair', 'name', 'summary', 'detail', 'area', 'mapped', 'text']),
          weight: fields.weight,
          leaderColor: colorField,
          pattern: fields.pattern,
          fill: colorField,
          border: colorField,
          size: rangeField(6, 60),
          bold: { type: 'boolean' },
          box: { type: 'boolean' },
          corner: rangeField(0, 30),
          maxWidth: rangeField(20, 1000),
        },
        ['x', 'y'],
      ),
    )
    return objectField(fields)
  }
  function validateField(input, rule, name) {
    const fail = () => {
      throw Error('Check chart style “' + name + '”. See chart_guide for valid values.')
    }
    if (!rule) fail()
    if (rule.type === 'object') {
      if (!isObject(input) || rule.required.some((k) => !Object.hasOwn(input, k))) fail()
      for (const [k, v] of Object.entries(input)) {
        const key = name ? name + '.' + k : k
        if (!Object.hasOwn(rule.properties, k))
          throw Error('Unknown chart field “' + key + '”. See chart_guide.')
        validateField(v, rule.properties[k], key)
      }
    } else if (rule.type === 'array') {
      if (!Array.isArray(input) || input.length > rule.maxItems) fail()
      input.forEach((v, i) => validateField(v, rule.items, name + '[' + i + ']'))
    } else if (rule.type === 'number' || rule.type === 'integer') {
      if (
        !numeric(input, rule.minimum, rule.maximum) ||
        (rule.type === 'integer' && !Number.isInteger(input))
      )
        fail()
    } else if (
      typeof input !== rule.type ||
      (rule.enum && !rule.enum.includes(input)) ||
      (rule.pattern && !new RegExp(rule.pattern).test(input)) ||
      (rule.maxLength && input.length > rule.maxLength)
    )
      fail()
  }
  function styleChange(current, { values = {}, clear = [], preset, replace = false } = {}) {
    const schema = styleSchema()
    validateField(values, schema, '')
    valid(
      Array.isArray(clear) &&
        clear.every((k) => typeof k === 'string' && Object.hasOwn(schema.properties, k)),
      'List known chart fields to clear.',
    )
    valid(typeof replace === 'boolean', 'Choose whether to replace the current chart style.')
    let source = replace ? {} : current
    if (preset != null) source = applyLook(source, preset)
    const result = { ...source, ...values }
    for (const k of clear) delete result[k]
    return style(result)
  }
  function styleGuide(query = {}) {
    const schema = styleSchema()
    const { field, preset, search } = query
    const keys = Object.keys(schema.properties).sort()
    if (field) {
      valid(
        Object.hasOwn(schema.properties, field),
        'Unknown field. Omit field to list supported chart settings.',
      )
      return { field, definition: schema.properties[field] }
    }
    if (preset) {
      valid(Object.hasOwn(looks, preset), 'Unknown preset. Omit preset to list the built-in looks.')
      return { preset, ...looks[preset] }
    }
    const match = keys.filter((k) => !search || k.toLowerCase().includes(String(search).toLowerCase()))
    const examples = [
      {
        op: 'chartStyle',
        options: {
          values: {
            axisBreaks: [{ axis: 'x', from: 12, to: 65, step: 2, lastStep: 10 }],
            breakSpace: 24,
            breakSymbol: 'zigzag',
          },
        },
      },
      {
        op: 'chartStyle',
        options: {
          values: {
            secondAxis: 'series',
            rightTitle: 'Signal',
            rightScale: 'log',
            tones: [{ axis: 'left' }, { axis: 'right' }],
            references: [{ axis: 'right', value: 1, label: 'Threshold' }],
          },
        },
      },
      {
        op: 'chartStyle',
        options: {
          values: {
            secondAxis: 'units',
            rightTitle: '°F',
            rightFactor: 1.8,
            rightOffset: 32,
            extraTicks: [{ axis: 'y', value: 37, label: '37 °C' }],
          },
        },
      },
      {
        op: 'chartStyle',
        options: {
          preset: 'journal',
          values: {
            title: 'Response',
            legend: 'bottom',
            tones: [
              { name: 'Control', color: '#114772' },
              { name: 'Intervention', color: '#CB6436', marker: 'square' },
            ],
          },
        },
      },
      {
        op: 'chartStyle',
        options: {
          clear: ['xMax', 'yMax'],
          values: { testMode: 'significant', testFormat: 'stars', testAlpha: 0.05 },
        },
      },
      {
        op: 'chartStyle',
        options: {
          values: { testMode: 'letters', testAlpha: 0.05, testAlphabet: 'lower', testOrder: 'forward' },
        },
        requires: 'One current p value per pair. Shared letters indicate non-rejection, not equivalence.',
      },
      {
        method: 'plate_map',
        example: true,
        options: { plateSize:'96', mapSummary:'mean',mapScale:'column' },
        outputs: [{ kind:'plot',index:0,style:{heat:'icefire',mapView:'plate',mapMarks:'address',mapMissing:'cross',heatValues:true,mapKey:'bottom'} }],
      },
      {
        method: 'cluster_map',
        example: true,
        options: { cutRows: 3, cutCols: 3 },
        outputs: [
          { kind: 'plot', index: 0, style: { heat: 'icefire', treeWeight: 1.6 } },
          { kind: 'plot', index: 1, style: { horizontal: false } },
        ],
      },
    ]
    return {
      presets: Object.entries(looks).map(([id, v]) => ({ id, name: v.name })),
      fields: match,
      ...(query.schema || search
        ? { schema: objectField(Object.fromEntries(match.map((k) => [k, schema.properties[k]]))) }
        : {}),
      usage:
        'For a new analysis use analyze_figure outputs[].preset and outputs[].style. For an existing chart use edit_figure with chartStyle. Use from with an existing chart ID to copy its appearance. copySeries defaults true and preserves names and visibility. Set copyScales to include axis and color limits. Use bandMode ribbon, fill, lines, bars or none for fitted intervals and nested quantile fans. band sets color strength, bandEvery selects the stride for bars at distinct X values. Limits use errorColor, errorWeight, errorPattern and errorSide. Use errorSide and xErrorSide (both, plus, minus) to display one or both parts of an interval without changing the source. errorWeight, errorPattern and errorColor format the whiskers. Tone fields override the chart. Fields merge unless replace is true. Presets preserve titles, axis limits, links and individual series colors. clear removes named settings. Use inspect_chart to read the data, options, shapes and palette indices. Series styles are an array indexed by paint from zero. Annotations use x and y values. Set series and point indices to follow that plotted point on recalculation, with content value, pair, name, summary, detail or text. Position labels in local pixels with dx and dy. Use secondAxis series and tones[].axis left/right for different units in separate series. The units mode shows the same data with rightFactor × Y + rightOffset. The right axis is on top in horizontal graphs. Use up to two axisBreaks per numeric axis, each with a from and to value strictly inside the axis. Optional weight and step apply before the break, lastWeight and lastStep apply to the final segment. Set extraTicks and references in data units. Put end on a reference to create a band. Date ticks use UTC days since 1970, unix uses seconds, clock uses decimal hours, and duration uses seconds. Use options.facet.by in analyze_figure for grouped panels on supported methods. facetColumns controls wrapping, facetScales shares the numeric axes globally, freely, or within grid columns for X and grid rows for Y. Panel comparisons use the correction in options.facet.adjust. Choose settings appropriate to the chart type.',
      examples,
    }
  }
  function style(value = {}) {
    valid(isObject(value), 'Check graph style.')
    const out = {}
    for (const [name, options] of Object.entries(styleChoices))
      if (options.includes(value[name])) out[name] = value[name]
    for (const name of styleText)
      if (typeof value[name] === 'string') out[name] = text(value[name], name === 'footnote' ? 240 : 120)
    for (const name of styleColors) if (color(value[name])) out[name] = value[name]
    for (const name of styleBools) if (typeof value[name] === 'boolean') out[name] = value[name]
    for (const [name, range] of Object.entries(styleRanges)) {
      if (value[name] == null || value[name] === '') continue
      valid(
        numeric(value[name], ...range) && (!range[2] || Number.isInteger(value[name])),
        'Check ' + name + '.',
      )
      out[name] = value[name]
    }
    for (const k of ['x', 'y', 'heat', 'right'])
      if (out[k + 'Min'] != null && out[k + 'Max'] != null)
        valid(out[k + 'Min'] < out[k + 'Max'], 'Minimum must be below maximum.')
    if (value.tones) {
      valid(Array.isArray(value.tones) && value.tones.length <= 384, 'Check series colors.')
      out.tones = value.tones.map((v) => {
        if (!isObject(v)) return {}
        const tone = {}
        if (color(v.color)) tone.color = v.color
        if (color(v.errorColor)) tone.errorColor = v.errorColor
        if (numeric(v.errorWeight, 0.1, 10)) tone.errorWeight = v.errorWeight
        if (numeric(v.band, 0, 1)) tone.band = v.band
        if (whole(v.bandEvery, 1, 1000)) tone.bandEvery = v.bandEvery
        for (const k of ['errorSide','xErrorSide','errorPattern','bandMode'])
          if (styleChoices[k].includes(v[k])) tone[k] = v[k]
        if (typeof v.name === 'string') tone.name = text(v.name, 100)
        if (markers.includes(v.marker)) tone.marker = v.marker
        if (['solid', 'dash', 'dot'].includes(v.pattern)) tone.pattern = v.pattern
        if (['left', 'right'].includes(v.axis)) tone.axis = v.axis
        if (typeof v.hidden === 'boolean') tone.hidden = v.hidden
        if (numeric(v.dot, 0.25, 18)) tone.dot = v.dot
        if (numeric(v.weight, 0.1, 10)) tone.weight = v.weight
        return tone
      })
    }
    for (const k of ['extraTicks', 'references', 'axisBreaks']) {
      if (value[k] == null) continue
      validateField(value[k], styleSchema().properties[k], k)
      out[k] = value[k].map((entry) => ({ ...entry }))
    }
    if (value.testPairs) {
      valid(
        Array.isArray(value.testPairs) &&
          value.testPairs.length <= 10 &&
          value.testPairs.every((s) => typeof s === 'string' && /^\d{1,3}-\d{1,3}$/.test(s)),
        'Choose up to 10 comparison pairs.',
      )
      out.testPairs = [...new Set(value.testPairs)]
    }
    if (value.comparisons) {
      valid(
        Array.isArray(value.comparisons) && value.comparisons.length <= 10,
        'Show at most ten comparisons.',
      )
      out.comparisons = value.comparisons.map((item) => {
        valid(
          isObject(item) && numeric(item.a) && numeric(item.b) && item.a !== item.b,
          'Choose two different groups for each bracket.',
        )
        return { a: item.a, b: item.b, label: text(item.label, 60) }
      })
    }
    if (value.annotations) {
      valid(Array.isArray(value.annotations) && value.annotations.length <= 80, 'Use up to 80 annotations.')
      validateField(value.annotations, styleSchema().properties.annotations, 'annotations')
      out.annotations = value.annotations.map((p) => {
        valid(
          (p.series == null) === (p.point == null),
          'Pair series with a point index when following data.',
        )
        valid(
          p.localSeries == null || (p.panel && p.series != null),
          'Use localSeries only for a point linked to a named panel.',
        )
        valid(isObject(p) && numeric(p.x) && numeric(p.y), 'Check annotation coordinates.')
        return {
          ...p,
          x: p.x,
          y: p.y,
          label: text(p.label, 100),
          ...(color(p.color) ? { color: p.color } : {}),
          ...(p.arrow ? { arrow: true } : {}),
        }
      })
    }
    return out
  }
  function testLabel(test, mode = 'p') {
    const p = test.p
    const stars = p <= 0.0001 ? '****' : p <= 0.001 ? '***' : p <= 0.01 ? '**' : p <= 0.05 ? '*' : 'ns'
    const label =
      (test.adjusted ? 'adj. p' : 'p') + (p < 0.0001 ? ' < 0.0001' : ' = ' + Number(p.toPrecision(3)))
    return mode === 'stars' ? stars : mode === 'both' ? stars + '  ' + label : label
  }
  // A bounded edge-clique cover. Edges connect categories whose reported
  // p exceeds alpha. A group can belong to several sets. We never infer
  // transitivity from a chain of non-rejections, or fill in a missing test.
  function lettersFor(plot, s = {}) {
    const n = plot?.categories?.length || 0
    const tests = plot?.tests || []
    const unavailable = {
      message: 'Compare every pair once to use compact letters. Choose an all-pairs test in Setup.',
    }
    if (n < 2 || n > 45 || tests.length !== (n * (n - 1)) / 2) return unavailable
    const alpha = s.testAlpha ?? 0.05
    const ties = Array.from({ length: n }, () => new Set())
    const used = new Set()
    for (const { a, b, p } of tests) {
      const key = Math.min(a, b) * n + Math.max(a, b)
      if (used.has(key) || a === b || !ties[a] || !ties[b] || !numeric(p, 0, 1)) return unavailable
      used.add(key)
      if (p > alpha) {
        ties[a].add(b)
        ties[b].add(a)
      }
    }
    const shown = new Set()
    for (const series of plot.series || []) {
      if (series.shape === 'link' || s.tones?.[series.paint]?.hidden) continue
      for (const [x] of series.points) if (whole(x, 0, n - 1)) shown.add(x)
    }
    const indices = Array.from({ length: n }, (_, i) => i).filter((i) => shown.has(i))
    if (indices.length < 2) return { message: 'Show at least two groups to use compact letters.' }
    if (s.testOrder === 'reverse') indices.reverse()
    const counts = Array.from({ length: n }, () => new Uint16Array(n))
    const sets = []
    for (const i of indices) {
      for (const j of indices) {
        if (i === j || !ties[i].has(j) || counts[i][j]) continue
        const members = [i, j]
        let candidates = indices.filter((k) => ties[i].has(k) && ties[j].has(k))
        while (candidates.length) {
          let best,
            high = -1
          for (const k of candidates) {
            const score =
              members.filter((v) => !counts[k][v]).length * (n + 1) +
              candidates.filter((v) => ties[k].has(v)).length
            if (score > high) {
              high = score
              best = k
            }
          }
          members.push(best)
          candidates = candidates.filter((k) => ties[best].has(k))
        }
        for (const a of members) for (const b of members) counts[a][b]++
        sets.push(members)
      }
      if (!counts[i][i]) sets.push([i])
    }
    // Remove redundant cliques without losing any pair or isolated group.
    for (let i = sets.length - 1; i >= 0; i--) {
      const m = sets[i]
      if (m.every((a) => m.every((b) => counts[a][b] >= 2))) {
        for (const a of m) for (const b of m) counts[a][b]--
        sets.splice(i, 1)
      }
    }
    const groups = Array.from({ length: n }, () => [])
    const start = s.testAlphabet === 'upper' ? 65 : 97
    sets.forEach((v, j) => {
      const mark = String.fromCharCode(start + (j % 26)) + (j < 26 ? '' : String(Math.floor(j / 26) + 1))
      v.forEach((i) => groups[i].push(mark))
    })
    return {
      alpha,
      adjusted: tests.every((t) => t.adjusted),
      pairs: tests.length,
      letters: groups.flatMap((codes, i) =>
        codes.length
          ? [
              {
                index: i,
                group: plot.categories[i],
                codes,
                label: codes.join(sets.length <= 26 ? '' : '·'),
              },
            ]
          : [],
      ),
      meaning: 'Groups sharing a letter have p above the threshold. This does not establish equivalence.',
    }
  }
  function testsFor(plot, s = {}) {
    const choices = plot?.tests || []
    const manual = s.comparisons || []
    const chosen = choices.filter((t) => {
      if (manual.some((q) => (q.a === t.a && q.b === t.b) || (q.a === t.b && q.b === t.a))) return false
      if (s.tones?.[t.a]?.hidden || s.tones?.[t.b]?.hidden) return false
      if (s.testMode === 'control') return t.a === 0 || t.b === 0
      if (s.testMode === 'significant') return t.p <= (s.testAlpha ?? 0.05)
      if (s.testMode === 'chosen') return s.testPairs?.includes(t.a + '-' + t.b)
      return s.testMode === 'all'
    })
    const n = Math.max(0, Math.min(10 - manual.length, s.testMode === 'chosen' ? 10 : s.testLimit || 6))
    const shown = chosen.slice(0, n).map((t) => ({ ...t, label: testLabel(t, s.testFormat) }))
    return {
      chosen,
      shown,
      brackets: [...manual, ...shown].sort((a, b) => Math.abs(a.b - a.a) - Math.abs(b.b - b.a)),
    }
  }
  function chart(c) {
    valid(isObject(c) && !!c.plot !== !!c.table, 'Choose one graph or table.')
    const d = c.plot ? { plot: plot(c.plot) } : { table: table(c.table) }
    const s = style(c.style)
    if (d.plot?.raster && s.grid == null) s.grid = 'none'
    if (d.plot?.colors && !s.tones && !s.palette) s.tones = d.plot.colors.map((color) => ({ color }))
    if (d.plot?.dual && s.secondAxis == null) s.secondAxis = 'series'
    const result = {
      type: 'scientific',
      title: s.title ?? d.plot?.title ?? d.table?.name ?? '',
      style: s,
      ...d,
    }
    if (c.composition != null) {
      valid(
        !c.link && !c.imageResult && d.plot,
        'A series graph needs one editable plot and independent worksheet sources.',
      )
      result.composition = SeriesGraph.spec(c.composition)
    }
    if (c.link) result.link = binding(c.link)
    else if (c.imageResult) result.imageResult = imageResult(c.imageResult)
    return result
  }
  function linked(source, result, index = 0, kind = 'plot', options = {}, s = {}) {
    let value = (kind === 'table' ? result.tables : result.plots)[index]
    valid(value, 'This analysis did not produce the selected ' + kind + '.')
    // Keep an author's axis override in style. Rebuild the default label from
    // the linked measurement and its calibration on every recalculation.
    if (
      kind === 'plot' &&
      result.method === 'hist' &&
      value.x === 'Value' &&
      options.columns?.length === 1 &&
      source.imageResult
    ) {
      const field = source.headers[options.columns[0]]
      const { name, unit } = source.imageResult
      const area =
        (name === 'Measurements' && field === 'Area') ||
        (name === 'Particle Summary' && ['Total Area', 'Average Size'].includes(field))
      const length = unit && /^(?:pixels?|px)$/i.test(unit) ? 'px' : unit
      if (field) value = { ...value, x: field + (area && length ? ' (' + length + '²)' : '') }
    }
    if (kind === 'plot' && ['threshold', 'confusion'].includes(result.method))
      s = { heat: 'sequential', heatValues: true, ratio: 'square', colorKey: false, ...s }
    const key = kind === 'plot' ? 'title' : 'name'
    const title = value[key]
    const pin = ((options.curveBootstrap && options.curveBootstrap !== 'none') ||
      (options.curveOmit && options.curveOmit !== 'none')) && title &&
      title.length <= 160 && result[kind+'s'].filter(entry => entry[key] === title).length === 1
    return chart({
      [kind]: value,
      style: s,
      link: {
        ...(pin ? {outputName:title}:{}),
        method: result.method,
        options,
        index,
        sheet: source.id,
        inputHeaders: source.headers,
        revision: source.revision,
        notes: result.notes,
        software: result.software,
      },
    })
  }
  function riskPanel(c) {
    const s = c.style || {},
      risk = c.plot?.risk
    const mode = s.riskMode || (risk?.length <= 6 ? 'risk' : 'none')
    if (!risk?.length || mode === 'none' || (s.horizontal ?? c.plot.horizontal)) return { height: 0 }
    const rows = risk.map((row, i) => ({ ...row, i })).filter((row) => !s.tones?.[row.i]?.hidden)
    const size = s.riskSize || Math.max(9, Math.min(16, (s.size || 14) * 0.9)),
      line = Math.ceil(size * 1.55)
    const times = s.riskSchedule === 'readings' && c.plot.riskTimes?.length ? c.plot.riskTimes : null
    return { height: line * (1 + rows.length + Number(!!times)) + 19, mode, size, line, rows, times }
  }
  function riskCounts(row, ticks) {
    let j = 0,
      events = 0,
      censored = 0,
      probability = 1
    const pts = row.points
    return ticks.map((t) => {
      const eps = 1e-12 * Math.abs(t)
      while (j < pts.length && pts[j][0] < t - eps) {
        events += pts[j][2]
        censored += pts[j][3]
        probability *= 1 - pts[j][2] / pts[j][1]
        j++
      }
      const tied = pts[j] && Math.abs(pts[j][0] - t) <= eps
      return {
        risk: pts[j]?.[1] ?? 0,
        events: events + (tied ? pts[j][2] : 0),
        censored: censored + (tied ? pts[j][3] : 0),
        survival: pts[j] ? probability * (tied ? 1 - pts[j][2] / pts[j][1] : 1) : null,
      }
    })
  }
  function sizes(c) {
    const s = c.style || {}
    if (c.table) {
      const rows = Math.max(1, Math.min(s.rowCount || 10, c.table.rows.length - (s.startRow || 0)))
      const columns = Math.max(1, Math.min(s.colCount || 6, c.table.headers.length - (s.startCol || 0)))
      return [
        Math.max(310, Math.min(1800, columns * 125 + (s.showRowNumbers ? 32 : 0))),
        Math.max(
          80,
          (s.showTitle !== false && c.title ? 44 : 12) +
            (s.subtitle ? 22 : 0) +
            (rows + (s.showHeader === false ? 0 : 1)) * (s.rowHeight || 30) +
            (s.footnote ? 30 : 12),
        ),
      ]
    }
    const box = {
      landscape: [640, 400],
      classic: [600, 450],
      wide: [800, 400],
      square: [520, 520],
      portrait: [475, 600],
      strip: [800, 300],
    }[s.ratio] || [640, 400]
    if (c.plot?.facets) return FacetPlots.dimensions(c, box)
    if (c.plot?.series?.[0]?.shape === 'forestRows') {
      const size = s.size ?? 14
      return [
        box[0] + 120,
        Math.max(
          box[1],
          Math.ceil(
            122 +
              size * 1.64 * c.plot.series[0].points.length +
              Math.max(0, size - 14) * 7 +
              (s.footnote ? 24 : 0) +
              (s.subtitle ? 26 : 0),
          ),
        ),
      ]
    }
    return [box[0], box[1] + riskPanel(c).height]
  }
  // Find open space beside existing panels without moving existing artwork.
  // Limit candidate growth for illustrations containing many small elements.
  function placement(d, w, h, options = {}) {
    const bounds = options.bounds || { x: 0, y: 0, w: d.w, h: d.h }
    const { x, y, w: W, h: H } = bounds
    const pad = Math.min(W, H) * 0.045,
      space = [x + pad, y + pad, x + W - pad, y + H - pad]
    const boxes = d.things
      .filter((o) => !o.hidden && !options.ignore?.includes(o.id))
      .map((o) => {
        const r = ((o.angle ?? o.rot ?? 0) * Math.PI) / 180
        const c = Math.abs(Math.cos(r)),
          s = Math.abs(Math.sin(r))
        const halfW = (o.w * c + o.h * s) * 0.5 + pad * 0.65,
          halfH = (o.h * c + o.w * s) * 0.5 + pad * 0.65
        const x = o.x + o.w * 0.5,
          y = o.y + o.h * 0.5
        return [x - halfW, y - halfH, x + halfW, y + halfH]
      })
      .filter(
        ([l, t, r, b]) =>
          r > x &&
          b > y &&
          l < x + W &&
          t < y + H &&
          !(l <= x + pad && r >= x + W - pad && t <= y + pad && b >= y + H - pad),
      )
    const limit = Math.min((W * (options.width ?? 0.61)) / w, (H * (options.height ?? 0.78)) / h)
    const size = ([l, t, r, b]) => Math.min((r - l) / w, (b - t) / h)
    const bySize = (a, b) => size(b) - size(a) || a[1] - b[1] || a[0] - b[0]
    let free = [space]
    for (const [x0, y0, x1, y1] of boxes) {
      if (!free.length) break
      const possible = []
      for (const area of free) {
        const [l, t, r, b] = area
        if (x0 >= r || y0 >= b || x1 <= l || y1 <= t) {
          possible.push(area)
          continue
        }
        if (l < x0) possible.push([l, t, x0, b])
        if (x1 < r) possible.push([x1, t, r, b])
        if (t < y0) possible.push([l, t, r, y0])
        if (y1 < b) possible.push([l, y1, r, b])
      }
      free = []
      for (const cell of possible.sort(bySize)) {
        if (free.length >= 72) break
        if (size(cell) < limit * 0.3) break
        if (!free.some(([l, t, r, b]) => l <= cell[0] && t <= cell[1] && r >= cell[2] && b >= cell[3]))
          free.push(cell)
      }
    }
    const area = free[0] || space,
      scale = Math.min(size(area), limit * (free.length ? 1 : 0.75))
    const [l, t, r, b] = area
    return [(l + r - w * scale) / 2, (t + b - h * scale) / 2, w * scale, h * scale]
  }
  function pairedPanels(d, first, second) {
    const a = d.things.find((o) => o.id === first),
      b = d.things.find((o) => o.id === second)
    if (!a || !b || a.locked || b.locked || !a.h || !b.h || !a.w || !b.w) return d
    const ratios = [a.w / a.h, b.w / b.h],
      gap = 0.065
    const areas = [true, false].map((horizontal) => {
      const [u, v] = ratios.map((r) => (horizontal ? r : 1 / r)),
        distance = u + gap + v
      const [x, y, w, h] = placement(d, horizontal ? distance : 1, horizontal ? 1 : distance, {
        ignore: [first, second],
        width: 0.92,
        height: 0.88,
      })
      const side = horizontal ? h : w
      return {
        area: (u + v) * side * side,
        positions: horizontal
          ? [
              [x, y, u * side, h],
              [x + w - v * side, y, v * side, h],
            ]
          : [
              [x, y, w, u * side],
              [x, y + h - v * side, w, v * side],
            ],
      }
    })
    const { positions } = areas.sort((a, b) => b.area - a.area)[0]
    const things = d.things.map((o) => {
      const i = [first, second].indexOf(o.id)
      if (i < 0) return o
      const [x, y, w, h] = positions[i]
      return { ...o, x, y, w, h }
    })
    return { ...d, things }
  }
  // Match the same names, settings and alternate spellings locally and over MCP.
  function findTools(items, query = '') {
    const normalize = (s) =>
      String(s)
        .normalize('NFKD')
        .replace(/\p{M}/gu, '')
        .toLowerCase()
        .replace(/[-—–_.′'’/():,·]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    const token = normalize(query)
    if (!token) return items
    const words = token.split(' ')
    const hits = []
    for (const m of items) {
      const id = normalize(m.id)
      const title = normalize(m.title || m.name)
      const names = [title, id, normalize(m.keywords || '')].join(' ')
      const text =
        names + ' ' + normalize([m.section, m.category, m.help, m.description, m.design].join(' '))
      const match = (str, w) => (w.length < 2 ? (' ' + str + ' ').includes(' ' + w + ' ') : str.includes(w))
      if (!words.every((w) => match(text, w))) continue
      const rank =
        id === token || title === token
          ? 0
          : title.startsWith(token)
            ? 1
            : title.includes(token)
              ? 2
              : names.includes(token)
                ? 3
                : words.every((w) => match(names, w))
                  ? 4
                  : 5
      hits.push([rank, m])
    }
    return hits.sort((a, b) => a[0] - b[0]).map(([, m]) => m)
  }
  return {
    findTools,
    placement,
    riskPanel,
    riskCounts,
    testsFor,
    lettersFor,
    testLabel,
    pairedPanels,
    imageResult,
    sheets,
    table,
    plot,
    chart,
    linked,
    style,
    styleGuide,
    styleChange,
    styleSchema,
    looks,
    applyLook,
    visualKeys,
    sharedStyle,
    matchStyle,
    sizes,
    paints,
    markers,
    shapes,
    fonts,
    imageLab,
    binding,
  }
})()
