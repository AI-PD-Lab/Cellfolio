// Produce genuine DrawingML charts with a value-only Excel workbook.
// No formulas, file paths or external data links are copied from source sheets.
// Complex scientific plots continue through the existing SVG/PNG path.
const SlideCharts = (() => {
  const ns = 'http://schemas.openxmlformats.org/drawingml/2006/chart'
  const main = 'http://schemas.openxmlformats.org/drawingml/2006/main'
  const packageRel = 'http://schemas.openxmlformats.org/package/2006/relationships'
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  const sheetNS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
  const xmlDecl = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
  const supported = [
    'points',
    'line',
    'linepoints',
    'dash',
    'error',
    'lineerror',
    'xyerror',
    'bar',
    'barerror',
    'stack',
    'bubble',
    'pie',
    'donut',
    'area',
  ]
  const intervals = ['error', 'lineerror', 'xyerror', 'barerror']
  const marks = ['points', 'linepoints', 'error', 'lineerror', 'xyerror']
  const lines = ['line', 'linepoints', 'lineerror', 'dash']
  const bars = ['bar', 'barerror', 'stack']
  const has = (arr, shape) => arr.includes(shape)
  const xlColumn = (i) => {
    let text = ''
    for (let j = i + 1; j > 0; j = Math.floor((j - 1) / 26))
      text = String.fromCharCode(65 + ((j - 1) % 26)) + text
    return text
  }
  const cellLimit = 1000000
  function quick(c, colors) {
    const { type, headers, rows } = c
    const xy = ['line', 'scatter'].includes(type)
    const kind = {
      line: (c.dots ?? rows.length <= 40) ? 'linepoints' : 'line',
      scatter: 'points',
      bar: 'bar',
      stacked: 'stack',
      error: 'error',
    }[type]
    if (!kind) return null
    const palette = c.colors || colors?.[c.palette] || ScienceData.paints.orchard
    const series = headers.slice(1, type === 'error' ? 2 : undefined).map((name, i) => ({
      name,
      shape: kind,
      paint: i,
      points: rows.map((r, j) => [
        xy ? r[0] : j,
        r[i + 1],
        ...(type === 'error' ? [r[1] - r[2], r[1] + r[2]] : []),
      ]),
    }))
    return {
      title: c.title,
      style: {
        weight: c.thickness || 3,
        tones: palette.map((color) => ({ color })),
        size: c.fontSize || 14,
        grid: c.grid === false ? 'none' : 'major',
        legend: c.legend === false ? 'none' : 'bottom',
        values: c.values,
        yMin: c.yMin,
        yMax: c.yMax,
      },
      plot: { series, x: xy ? headers[0] : '', y: c.y, categories: xy ? null : rows.map((r) => r[0]) },
    }
  }
  const picture = (reason) => ({ reason })
  const issues = (p) =>
    [
      'risk',
      'facets',
      'panels',
      'links',
      'comparisons',
      'events',
      'tests',
      'brackets',
      'annotations',
      'polygons',
      'arrows',
      'guides',
      'bands',
      'regions',
    ].some((k) => p[k]?.length)
  function plan(o, palettes) {
    if (
      o.rot ||
      o.flip ||
      o.flipY ||
      o.clips ||
      o.plane ||
      o.skew ||
      o.appearance ||
      o.crop ||
      o.seriesError ||
      (o.opacity != null && o.opacity !== 1)
    )
      return picture('transformed, clipped or stale graph')
    const quickChart = o.chart?.type !== 'scientific'
    const c = quickChart ? quick(o.chart, palettes) : ScientificDrawing.effective(o.chart)
    const s = c?.style || {},
      p = c?.plot
    if (!p || !p.series?.length || p.series.length > 120) return picture('custom layout or table')
    if (
      issues(p) ||
      p.facet ||
      s.annotations?.length ||
      s.references?.length ||
      s.axisBreaks?.length ||
      s.extraTicks?.length ||
      s.subtitle ||
      s.footnote ||
      s.baseline ||
      s.equal ||
      p.equal ||
      s.secondAxis === 'units' ||
      s.zeroLine
    )
      return picture('annotations, reference marks or custom axes')
    if (
      ['x', 'y', 'right'].some(
        (k) =>
          (s[k + 'Scale'] && !['linear', 'log', 'log2'].includes(s[k + 'Scale'])) ||
          (s[k + 'Format'] && !['auto', 'fixed', 'scientific', 'percent'].includes(s[k + 'Format'])) ||
          s[k + 'Prefix'] ||
          s[k + 'Suffix'] ||
          s[k + 'OnlyTicks'],
      )
    )
      return picture('custom tick format or transformed scale')
    const series = p.series.filter((q) => !s.tones?.[q.paint]?.hidden)
    const shapes = series.map((q) => q.shape)
    if (
      !series.length ||
      series.some(
        (q) =>
          !supported.includes(q.shape) ||
          !q.points?.length ||
          q.points.length > 32000 ||
          q.continueSeries ||
          (q.labels?.some(Boolean) && s.labels !== false),
      )
    )
      return picture('specialized series, point labels, gaps or more than 32,000 observations')
    const ring = shapes.some((x) => x === 'pie' || x === 'donut')
    const category = !!p.categories?.length
    const horizontal = s.horizontal ?? p.horizontal ?? false
    if (
      ring &&
      (!category ||
        series.length !== 1 ||
        series[0].points.some((v, i) => v[0] !== i || v[1] <= 0) ||
        series[0].points.length !== p.categories.length)
    )
      return picture('part-to-whole data with missing categories')
    if (horizontal && !shapes.every((x) => bars.includes(x))) return picture('transposed plot')
    if (
      (shapes.includes('stack') && !shapes.every((x) => x === 'stack')) ||
      (shapes.includes('bubble') && (category || !shapes.every((x) => x === 'bubble'))) ||
      (category && shapes.includes('xyerror')) ||
      (!category && shapes.some((x) => bars.includes(x) || x === 'area'))
    )
      return picture('mixed coordinate systems or numeric bar spacing')
    if (
      category &&
      series.some((q) =>
        q.points.some(
          ([i], j, a) =>
            !Number.isInteger(i) || i < 0 || i >= p.categories.length || (j > 0 && i <= a[j - 1][0]),
        ),
      )
    )
      return picture('repeated or reordered category positions')
    if (!ring && s.tones?.some((q) => q.hidden) && s.secondAxis === 'series')
      return picture('hidden series on multiple axes')
    if (
      shapes.some((x) => intervals.includes(x)) &&
      s.errors !== 'none' &&
      series.some(
        (q) =>
          intervals.includes(q.shape) &&
          q.points.some(
            (pt) =>
              pt.length !== (q.shape === 'xyerror' ? 6 : 4) ||
              (q.shape === 'xyerror' && (pt[2] > pt[0] || pt[3] < pt[0])) ||
              pt.at(-2) > pt[1] ||
              pt.at(-1) < pt[1],
          ),
      )
    )
      return picture('intervals outside central values')
    if (shapes.includes('bubble') && series.some((q) => q.points.some((v) => v[2] <= 0)))
      return picture('nonpositive bubble sizes')
    if (category && p.categories.length * series.length > cellLimit / 4)
      return picture('large sparse category matrix')
    const audit = {}
    if (!quickChart && !ring) ScientificDrawing.render(c, null, audit)
    const axes = audit.axes || {
      x: { title: p.x, scale: category ? 'category' : 'linear', limits: [] },
      y: { title: p.y, scale: 'linear', limits: [s.yMin, s.yMax] },
    }
    if (!ring && !quickChart && !audit.axes) return picture('custom plot axes')
    const palette =
      ScienceData.paints[s.palette || (s.theme === 'mono' ? 'slate' : 'orchard')] ||
      ScienceData.paints.orchard
    const tone = (id) => {
      const t = s.tones?.[id] || {}
      return {
        color: t.color || palette[id % palette.length],
        dot: t.dot ?? s.dot ?? 4.1,
        marker: t.marker || s.symbol || (s.theme === 'mono' ? ScienceData.markers[id % 6] : 'circle'),
        weight: t.weight ?? s.weight ?? 2.3,
        pattern: t.pattern || s.pattern || 'solid',
        errorPattern: t.errorPattern || s.errorPattern,
        errorSide: t.errorSide || s.errorSide || 'both',
        xErrorSide: t.xErrorSide || s.xErrorSide || 'both',
        errorWeight: t.errorWeight ?? s.errorWeight,
        errorColor: t.errorColor || s.errorColor,
        name: t.name,
      }
    }
    const parts = series.map((q, j) => {
      const style = tone(q.paint ?? j)
      const name = style.name || q.name || 'Series ' + (j + 1)
      const axis = axes.rightSeries?.includes(q.paint) && axes.right ? 1 : 0
      const kind = ring
        ? q.shape === 'pie'
          ? 'pie'
          : 'doughnut'
        : q.shape === 'bubble'
          ? 'bubble'
          : !category
            ? 'scatter'
            : bars.includes(q.shape)
              ? 'bar'
              : q.shape === 'area'
                ? 'area'
                : 'line'
      return { ...q, style, axis, name, kind }
    })
    if (parts.some((q) => q.axis) && parts.every((q) => q.axis)) return picture('missing primary axis')
    const legend =
      s.legend && s.legend !== 'auto'
        ? s.legend
        : !ring && (p.legend === false || series.length < 2)
          ? 'none'
          : 'bottom'
    return { c, s, p, parts, axes, legend, category, horizontal, tone, ring }
  }
  // Write inline strings even for values beginning with =, +, - or @.
  // The cached worksheet contains only the coordinates actually exported.
  function workbook(columns, xml, archive) {
    const files = archive()
    const put = (name, data) => files.put(name, xmlDecl + data)
    const link = (target, type) =>
      '<Relationships xmlns="' +
      packageRel +
      '"><Relationship Id="rId1" Type="' +
      rel +
      '/' +
      type +
      '" Target="' +
      target +
      '"/></Relationships>'
    const kind = 'application/vnd.openxmlformats-officedocument.spreadsheetml.'
    put(
      '[Content_Types].xml',
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="' +
        kind +
        'sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="' +
        kind +
        'worksheet+xml"/></Types>',
    )
    put('_rels/.rels', link('xl/workbook.xml', 'officeDocument'))
    put('xl/_rels/workbook.xml.rels', link('worksheets/sheet1.xml', 'worksheet'))
    put(
      'xl/workbook.xml',
      '<workbook xmlns="' +
        sheetNS +
        '" xmlns:r="' +
        rel +
        '"><sheets><sheet name="Data" sheetId="1" r:id="rId1"/></sheets></workbook>',
    )
    const rows = []
    for (const { letter, values, header } of columns) {
      const cell = (n, v) => {
        if (v == null) return
        const ref = letter + (n + 1)
        const txt =
          typeof v === 'number'
            ? '<c r="' + ref + '"><v>' + v + '</v></c>'
            : '<c r="' +
              ref +
              '" t="inlineStr"><is><t>' +
              xml(String(v).replace(/_x(?=[0-9a-f]{4}_)/gi, '_x005F_x')) +
              '</t></is></c>'
        rows[n] = (rows[n] || '') + txt
      }
      cell(0, header)
      values.forEach((v, i) => cell(i + 1, v))
    }
    const width = columns.length
    const body = rows.map((v, i) => '<row r="' + (i + 1) + '">' + v + '</row>').join('')
    put(
      'xl/worksheets/sheet1.xml',
      '<worksheet xmlns="' +
        sheetNS +
        '"><dimension ref="A1:' +
        xlColumn(width - 1) +
        rows.length +
        '"/><sheetViews><sheetView workbookViewId="0"/></sheetViews><cols><col min="1" max="' +
        width +
        '" width="19" customWidth="1"/></cols><sheetData>' +
        body +
        '</sheetData></worksheet>',
    )
    return files.finish()
  }

  function create(data, o, lib) {
    const { c, s, p, parts, axes, legend, category, horizontal, tone, ring } = data
    const { xml, archive, solid, nofill, emptyLine, scale } = lib
    const value = (k, v) => (v == null ? '' : '<c:' + k + ' val="' + xml(v) + '"/>')
    const tag = (k, body) => '<c:' + k + '>' + body + '</c:' + k + '>'
    const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))
    const graphWidth = c.type === 'scientific' ? ScienceData.sizes(c)[0] : 640
    const unit = (scale * o.w) / graphWidth
    const pt = (n) => clamp(Math.round((n * unit) / 127), 100, 40000)
    const ink = s.ink || (s.theme === 'dark' ? '#f0f3fe' : '#202d46')
    const background = s.background || (s.theme === 'dark' ? '#19203a' : '#ffffff')
    const font = xml(s.font || 'Arial')
    const line = (color, w, pattern) =>
      '<a:ln w="' +
      clamp(Math.round(unit * w), 1, 20116800) +
      '">' +
      solid(color) +
      '<a:prstDash val="' +
      (pattern === 'dot' ? 'sysDot' : pattern === 'dash' ? 'dash' : 'solid') +
      '"/></a:ln>'
    const textColor = (size, bold) =>
      '<a:defRPr sz="' +
      pt(size) +
      '" b="' +
      (bold ? '1' : '0') +
      '">' +
      solid(ink) +
      '<a:latin typeface="' +
      font +
      '"/></a:defRPr>'
    const textProps = (size = s.size ?? 14) =>
      tag(
        'txPr',
        '<a:bodyPr/><a:lstStyle/><a:p><a:pPr>' +
          textColor(size, false) +
          '</a:pPr><a:endParaRPr lang="en-US"/></a:p>',
      )
    const title = (label, vertical = false, heading = false) =>
      label
        ? tag(
            'title',
            tag(
              'tx',
              tag(
                'rich',
                '<a:bodyPr' +
                  (vertical ? ' rot="-5400000"' : '') +
                  '/><a:lstStyle/><a:p><a:pPr>' +
                  textColor(heading ? (s.titleSize ?? 22) : (s.size ?? 14) * 1.05, heading) +
                  '</a:pPr><a:r><a:rPr lang="en-US"/><a:t>' +
                  xml(label) +
                  '</a:t></a:r></a:p>',
              ),
            ) +
              '<c:layout/>' +
              value('overlay', 0),
          )
        : ''
    const columns = []
    const add = (header, values) => {
      const col = { letter: xlColumn(columns.length), values, header }
      columns.push(col)
      return col
    }
    const ref = (key, col, str = false, heading = false) => {
      const values = heading ? [col.header] : col.values
      const type = str ? 'str' : 'num'
      const pts = values
        .map((v, i) => (v == null ? '' : '<c:pt idx="' + i + '">' + tag('v', xml(v)) + '</c:pt>'))
        .join('')
      const a = 'Data!$' + col.letter,
        range = heading ? a + '$1' : a + '$2:$' + col.letter + '$' + (values.length + 1)
      return tag(
        key,
        tag(
          type + 'Ref',
          tag('f', range) +
            tag(
              type + 'Cache',
              (str ? '' : tag('formatCode', 'General')) + value('ptCount', values.length) + pts,
            ),
        ),
      )
    }
    const cats = category ? add(axes.x.title || p.x || 'Category', p.categories) : null
    // Store asymmetric error lengths alongside each series. Excel and
    // DrawingML both require magnitudes relative to the plotted value.
    const errors = (q, points, direction) => {
      if (s.errors === 'none') return ''
      const j = direction === 'x' ? 0 : 1,
        lo = direction === 'x' || q.shape !== 'xyerror' ? 2 : 4
      const key = q.name + ' · ' + direction.toUpperCase()
      const a = add(
        key + ' −',
        points.map((r) => (r ? r[j] - r[lo] : null)),
      )
      const b = add(
        key + ' +',
        points.map((r) => (r ? r[lo + 1] - r[j] : null)),
      )
      return tag(
        'errBars',
        value('errDir', horizontal && direction === 'y' ? 'x' : direction) +
          value('errBarType', direction === 'x' ? q.style.xErrorSide : q.style.errorSide) +
          value('errValType', 'cust') +
          value('noEndCap', s.errors === 'lines' || s.caps === 0 ? 1 : 0) +
          ref('plus', b) +
          ref('minus', a) +
          tag(
            'spPr',
            line(
              q.style.errorColor || (q.shape === 'barerror' ? ink : q.style.color),
              q.style.errorWeight ?? Math.min(q.style.weight, 2.1),
              q.style.errorPattern,
            ),
          ),
      )
    }
    let previousX = null
    const series = (q, i) => {
      const { style: t, shape, kind } = q
      let pts = q.points
      if (category) {
        pts = Array(p.categories.length).fill(null)
        q.points.forEach((r) => (pts[r[0]] = r))
      }
      const xy = kind === 'scatter' || kind === 'bubble'
      const xx = xy ? pts.map((r) => r[0]) : null
      const same =
        xy && previousX?.values.length === xx.length && xx.every((x, j) => x === previousX.values[j])
      const x = category ? cats : same ? previousX : add(axes.x.title || p.x || 'X', xx)
      if (xy) previousX = x
      const y = add(
        q.name,
        pts.map((r) => r?.[1]),
      )
      const header = value('idx', i) + value('order', i) + ref('tx', y, true, true)
      const markers = kind === 'line' || kind === 'scatter'
      const showMarker = marks.includes(shape) && t.marker !== 'none'
      const symbol = { cross: 'x', plus: 'plus', down: 'triangle' }[t.marker] || t.marker
      const fill = solid(t.color)
      const edge = lines.includes(shape)
        ? line(t.color, t.weight, shape === 'dash' ? 'dash' : t.pattern)
        : emptyLine
      const drawn = markers
        ? nofill + edge
        : s.fill === 'outline' && !ring
          ? nofill + line(t.color, 1.4)
          : fill + emptyLine
      const appearance = tag('spPr', drawn)
      const marker = markers
        ? tag(
            'marker',
            value('symbol', showMarker ? symbol : 'none') +
              (showMarker
                ? value('size', clamp(Math.round(pt(t.dot * 2) / 100), 2, 72)) +
                  tag('spPr', (s.hollow ? solid(background) : fill) + line(t.color, 1))
                : ''),
          )
        : ''
      const invert = ['bar', 'bubble'].includes(kind) ? value('invertIfNegative', 0) : ''
      const colors = ring
        ? pts
            .map((_, j) => tag('dPt', value('idx', j) + tag('spPr', solid(tone(j).color) + emptyLine)))
            .join('')
        : ''
      const uncertainty = intervals.includes(shape)
        ? (shape === 'xyerror' ? errors(q, pts, 'x') : '') + errors(q, pts, 'y')
        : ''
      const coords = ref(xy ? 'xVal' : 'cat', x, !xy) + ref(xy ? 'yVal' : 'val', y)
      const bubble =
        kind === 'bubble'
          ? ref(
              'bubbleSize',
              add(
                q.name + ' · Size',
                pts.map((r) => r[2]),
              ),
            ) + value('bubble3D', 0)
          : ''
      return tag(
        'ser',
        header +
          appearance +
          invert +
          marker +
          colors +
          uncertainty +
          coords +
          bubble +
          (markers ? value('smooth', 0) : ''),
      )
    }
    const id = (axis, vertical) => 701000 + axis * 10 + (vertical ? 2 : 1)
    const groups = new Map()
    parts.forEach((q, i) => {
      const k = q.kind + q.axis
      if (!groups.has(k)) groups.set(k, { kind: q.kind, axis: q.axis, content: '' })
      groups.get(k).content += series(q, i)
    })
    const group = ({ kind, axis, content }) => {
      const stack = parts[0].shape === 'stack'
      const pre =
        kind === 'scatter'
          ? value('scatterStyle', 'lineMarker')
          : kind === 'bar'
            ? value('barDir', horizontal ? 'bar' : 'col') +
              value('grouping', stack ? 'stacked' : 'clustered')
            : ['line', 'area'].includes(kind)
              ? value('grouping', 'standard')
              : ''
      const detail =
        kind === 'bar'
          ? value('gapWidth', clamp(Math.round((1 / (s.barWidth ?? 0.7) - 1) * 100), 0, 500)) +
            value('overlap', stack ? 100 : 0)
          : kind === 'line'
            ? value('marker', 1) + value('smooth', 0)
            : kind === 'doughnut'
              ? value('firstSliceAng', 0) + value('holeSize', 55)
              : kind === 'bubble'
                ? value('bubble3D', 0) +
                  value('bubbleScale', 100) +
                  value('showNegBubbles', 0) +
                  value('sizeRepresents', 'area')
                : ''
      const nums = s.values || (ring && legend === 'none')
      const labels = nums
        ? tag(
            'dLbls',
            textProps() +
              value('showLegendKey', 0) +
              value('showVal', ring ? 0 : 1) +
              value('showCatName', 0) +
              value('showSerName', 0) +
              value('showPercent', ring ? 1 : 0) +
              value('showBubbleSize', 0),
          )
        : ''
      const axes = ring ? '' : value('axId', id(axis, false)) + value('axId', id(axis, true))
      return tag(kind + 'Chart', pre + value('varyColors', ring ? 1 : 0) + content + labels + detail + axes)
    }
    const axisXml = (which, n, dep) => {
      const d = axes[which]
      const cat = category && !dep,
        hide = n === 1 && !dep
      const vertical = horizontal !== dep
      const opposite = which === 'right' ? axes.x : dep ? axes.x : n ? axes.right : axes.y
      const reversed = horizontal && !dep ? !d.reversed : d.reversed
      const high = !!n !== !!opposite?.reversed
      const where = vertical ? (high ? 'r' : 'l') : high ? 't' : 'b'
      const name = cat ? 'catAx' : 'valAx',
        log = d.scale === 'log' ? 10 : d.scale === 'log2' ? 2 : null
      const scaling = tag(
        'scaling',
        value('logBase', log) +
          value('orientation', reversed ? 'maxMin' : 'minMax') +
          (cat ? '' : value('max', d.limits[1]) + value('min', d.limits[0])),
      )
      const gridStyle = s.grid ?? (['classic', 'clean'].includes(s.theme) ? 'none' : 'major')
      const grid =
        !n && (gridStyle === 'both' || (gridStyle === 'vertical' ? !dep : dep && gridStyle !== 'none'))
          ? tag(
              'majorGridlines',
              tag(
                'spPr',
                line(
                  s.theme === 'dark' ? '#485067' : '#e0e5ef',
                  0.85,
                  gridStyle === 'dotted' ? 'dot' : 'solid',
                ),
              ),
            )
          : ''
      const tickFormat = s[which + 'Format'] || 'auto',
        digits = s[which + 'Digits'] ?? 2
      const decimal = digits ? '.' + '0'.repeat(digits) : ''
      const fmt =
        tickFormat === 'auto'
          ? 'General'
          : '0' + decimal + (tickFormat === 'percent' ? '%' : tickFormat === 'scientific' ? 'E+00' : '')
      const num = cat ? '' : '<c:numFmt formatCode="' + xml(fmt) + '" sourceLinked="0"/>'
      const spec =
        value('axId', id(n, dep)) +
        scaling +
        value('delete', hide ? 1 : 0) +
        value('axPos', where) +
        grid +
        (hide ? '' : title(d.title, vertical)) +
        num +
        value('majorTickMark', hide ? 'none' : 'out') +
        value('minorTickMark', 'none') +
        value('tickLblPos', hide ? 'none' : 'nextTo') +
        tag('spPr', hide ? emptyLine : line(ink, s.axisWidth ?? 1.55)) +
        textProps() +
        value('crossAx', id(n, !dep)) +
        value('crosses', (horizontal && dep ? !high : high) ? 'max' : 'min')
      const diffs = (d.tickLabels || []).slice(1).map((v, i) => v.position - d.tickLabels[i].position)
      const regular = diffs[0] > 0 && diffs.every((v) => Math.abs(v - diffs[0]) < diffs[0] * 1e-8)
      const step = log ? null : (s[which + 'Step'] ?? (regular ? +diffs[0].toPrecision(12) : null))
      return tag(
        name,
        spec +
          (cat
            ? value('auto', 0) +
              value('lblAlgn', 'ctr') +
              value('lblOffset', 100) +
              value('noMultiLvlLbl', 1)
            : (category ? value('crossBetween', 'between') : '') + value('majorUnit', step)),
      )
    }
    const charts = [...groups.values()].map(group).join('')
    const definitions = ring
      ? ''
      : axisXml('x', 0, false) +
        axisXml('y', 0, true) +
        (parts.some((q) => q.axis) ? axisXml('x', 1, false) + axisXml('right', 1, true) : '')
    let layout = '<c:layout/>'
    if (c.groupView?.frame) {
      const [l,t,r,b] = c.groupView.frame
      const [width,height] = ScienceData.sizes(c)
      layout = tag('layout',tag('manualLayout',
        value('layoutTarget','inner') + value('xMode','edge') + value('yMode','edge') +
        value('wMode','factor') + value('hMode','factor') +
        value('x',l/width) + value('y',t/height) + value('w',(r-l)/width) + value('h',(b-t)/height)))
    }
    const plot = tag('plotArea', layout + charts + definitions + tag('spPr', nofill + emptyLine))
    const key =
      legend === 'none'
        ? ''
        : tag(
            'legend',
            value('legendPos', { right: 'r', inside: 'r', top: 't' }[legend] || 'b') +
              '<c:layout/>' +
              value('overlay', legend === 'inside' ? 1 : 0) +
              textProps(),
          )
    const label = s.showTitle === false ? '' : c.title
    const content =
      title(label, false, true) +
      value('autoTitleDeleted', label ? 0 : 1) +
      plot +
      key +
      value('plotVisOnly', 1) +
      value('dispBlanksAs', 'gap') +
      value('showDLblsOverMax', 0)
    const body =
      '<c:chartSpace xmlns:c="' +
      ns +
      '" xmlns:a="' +
      main +
      '" xmlns:r="' +
      rel +
      '">' +
      value('date1904', 0) +
      value('lang', 'en-US') +
      value('roundedCorners', 0) +
      tag('chart', content) +
      tag('spPr', (s.transparent ? nofill : solid(background)) + emptyLine) +
      textProps() +
      '<c:externalData r:id="rId1"><c:autoUpdate val="0"/></c:externalData></c:chartSpace>'
    return { body, workbook: workbook(columns, xml, archive), series: parts.length }
  }
  return { ns, plan, create }
})()
