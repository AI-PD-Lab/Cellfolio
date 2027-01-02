// Read-only project review. Only explicit native recipes may calculate values.
// Everything else, including a stored fit or equation, is ordinary worksheet data.
const WorkbookProjects = (() => {
  const check = (v, m) => {
    if (!v) throw Error(m)
  }
  const clean = (s, n = 120) =>
    String(s ?? '')
      .replace(/[\x00-\x1f]/g, ' ')
      .trim()
      .slice(0, n)
  const unique = (s) => Array.from(new Set(s))
  const methods = [
    'welch',
    'student',
    'paired',
    'mann_whitney',
    'wilcoxon',
    'anova',
    'factorial',
    'normality',
    'auc',
    'peak_area',
    'survival',
    'fit_series',
  ]
  const formats = {
    y_sd: 'sd',
    y_se: 'se',
    y_cv: 'cv',
    y_sd_n: 'sdn',
    y_se_n: 'sen',
    y_cv_n: 'cvn',
    y_plus_minus: 'distances',
    y_high_low: 'distances',
  }
  const raw = ['', 'y_single', 'y_replicates']
  const recordName = (v) => clean('Saved · ' + v.title)
  function listed(source, list, label, limit = 24) {
    check(
      Array.isArray(list) &&
        list.length <= limit &&
        list.every((i) => Number.isInteger(i) && i >= 0 && i < source.length) &&
        unique(list).length === list.length,
      'Choose up to ' + limit + ' distinct ' + label + ' by their zero-based indices.',
    )
    return list
  }
  function available(report, item, analysis = false) {
    if (!item || item.unresolved)
      return 'Some data links are missing. Include saved result sheets when inspecting the project.'
    if (!item.inputs.length || item.inputs.some((v) => !v.sets.length))
      return 'No recorded data column links.'
    if (item.inputs.some((v) => !report.details[v.sheet])) return 'Missing source worksheet.'
    if (analysis) {
      if (item.inputs.length !== 1 || report.details[item.inputs[0].sheet]?.result)
        return 'Recalculation needs a single original worksheet.'
      if (!methods.includes(item.proposal?.method))
        return 'Review the saved settings and values. This model cannot be repeated automatically.'
      if (item.status && item.status !== 'VALID')
        return 'Review the recorded calculation error in the original file.'
    }
    return ''
  }
  // A calculated overlay may be replaced only if every plotted response is an
  // input of the same recognized model, in the same order, on the same sheet.
  function linkedFit(report, item) {
    const ref = item?.refitAnalysis
    if (!Number.isInteger(ref) || available(report, item)) return
    const v = report.project.analyses[ref]
    if (available(report, v, true)) return
    if (
      v.proposal?.method !== 'fit_series' &&
      !(v.proposal?.method === 'survival' && [1, 100].includes(v.survivalScale))
    )
      return
    return ref
  }
  function plan(report, choice = {}) {
    const p = report?.project
    check(p && Array.isArray(report.details), 'Choose a compressed workbook project.')
    check(
      choice &&
        typeof choice === 'object' &&
        !Array.isArray(choice) &&
        Object.keys(choice).every((k) =>
          [
            'layout',
            'graphs',
            'refit',
            'analyses',
            'records',
            'sheets',
            'output',
            'error',
            'points',
            'mark',
            'arrange',
            'sourceLayout',
            'sourceLabels',
            'sourceType',
            'sourceRanges',
            'sourceLegend',
            'sourceRatio',
          ].includes(k),
        ),
      'Check the project recovery options.',
    )
    const {
      layout,
      graphs = [],
      refit = [],
      analyses = [],
      records = [],
      sheets = [],
      output = 'both',
      error = 'sd',
      points = true,
      mark = 'linepoints',
      arrange = {},
      sourceLayout,
      sourceLabels = true,
      sourceType = false,
      sourceRanges = 'auto',
      sourceLegend = false,
      sourceRatio = false,
    } = choice
    check(
      ['both', 'graph', 'table'].includes(output),
      'Choose a graph, table or both for a new calculation.',
    )
    check(
      ['sd', 'sem', 'ci', 'iqr', 'none'].includes(error) && typeof points === 'boolean',
      'Choose how to display replicates.',
    )
    check(
      ['points', 'linepoints', 'line', 'step', 'smooth'].includes(mark),
      'Choose a drawing style for XY observations.',
    )
    check(
      [sourceLabels, sourceType, sourceLegend, sourceRatio].every((b) => typeof b === 'boolean'),
      'Choose which drawing settings to recover.',
    )
    check(['auto', 'safe', 'saved'].includes(sourceRanges), 'Choose automatic, safe or saved limits.')
    listed(p.graphs, graphs, 'graphs', 12)
    listed(p.graphs, refit, 'graph refits', 12)
    listed(p.analyses, analyses, 'analyses', 12)
    listed(p.analyses, records, 'records')
    listed(report.details, sheets, 'worksheets', 120)
    const keep = [...sheets]
    let ids = [...graphs],
      name = 'Recovered results'
    if (layout != null) {
      listed(p.layouts, [layout], 'layouts')
      const page = p.layouts[layout]
      check(
        page.graphs.length && page.graphs.every(Number.isInteger),
        'A layout link is missing. Choose individual graphs.',
      )
      ids = unique([...page.graphs, ...ids])
      name = clean(page.title, 90)
    }
    const count = ids.length + analyses.length * (output === 'both' ? 2 : 1)
    check(count <= 12, 'Choose up to twelve panels. Each analysis can contribute a graph and table.')
    for (const [entries, values, isAnalysis] of [
      [p.graphs, ids, false],
      [p.analyses, analyses, true],
    ]) {
      for (const i of values) {
        const v = entries[i],
          why = available(report, v, isAnalysis)
        check(!why, (v?.title || 'Missing item') + ' · ' + why)
        keep.push(...v.inputs.map((o) => o.sheet))
      }
    }
    const replacements = refit.map((i) => {
      const index = linkedFit(report, p.graphs[i])
      check(
        ids.includes(i) && index != null,
        'Choose a selected graph with a compatible, fully linked calculation.',
      )
      for (const o of p.analyses[index].inputs) keep.push(o.sheet)
      return index
    })
    for (const i of records)
      check(p.analyses[i].records, 'No saved record for ' + p.analyses[i].title + '.')
    check(keep.length + records.length, 'Choose at least one graph, analysis, saved record or sheet.')
    const indices = unique(keep)
    check(indices.length + records.length <= 120, 'Select fewer worksheets and records.')
    const saved = layout != null ? p.layouts[layout].drawing : null
    const exact =
      saved &&
      count === ids.length &&
      count === saved.panels?.length &&
      ids.every((i) => saved.panels.some((v) => v.graph === i))
    check(arrange && typeof arrange === 'object' && !Array.isArray(arrange), 'Choose a page layout.')
    const preferLayout = sourceLayout ?? (exact && !arrange.arrangement && arrange.columns == null)
    check(
      sourceLayout === undefined || typeof sourceLayout === 'boolean',
      'Choose whether to use the original panel positions.',
    )
    check(!preferLayout || exact, 'Select just the linked graphs from a layout with saved positions.')
    let placement
    if (preferLayout) {
      const scale = 1800 / Math.max(saved.width, saved.height)
      placement = {
        width: Math.max(200, Math.round(saved.width * scale)),
        height: Math.max(200, Math.round(saved.height * scale)),
        slots: ids.map((i) => {
          const b = saved.panels.find((v) => v.graph === i)
          return {
            x: b.x / saved.width,
            y: b.y / saved.height,
            w: b.w / saved.width,
            h: b.h / saved.height,
          }
        }),
      }
    }
    if (count) ResultPages.shape(arrange, count, placement)
    const collect = unique([...records, ...analyses, ...replacements])
    check(collect.length <= 24, 'Choose up to 24 different records and analyses.')
    const request = {
      includeResults: true,
      records: collect,
      layout: 'wide',
      ...(indices.length ? { indices } : { listOnly: true }),
    }
    return {
      name,
      graphs: ids,
      refit,
      placement,
      sourceLabels,
      sourceType,
      sourceLegend,
      sourceRanges,
      sourceRatio,
      analyses,
      records,
      sheets: indices,
      output,
      mark,
      error,
      points,
      request,
      arrange,
      count,
    }
  }

  // A match is local to the individual numeric field. Do not equate complete
  // analyses because a rounded p value, an F statistic or one curve agreed.
  function compare(v, result, eventSource) {
    const pairs = v.record?.results ?? [],
      values = new Map()
    for (const [path, x] of pairs) values.set(path, values.has(path) ? null : x)
    const out = []
    function add(field, path, t, r, h) {
      const old = values.get(path)
      const table = result.tables[t]
      const value = table?.rows[r]?.[table.headers.indexOf(h)]
      numeric(field, old, value)
    }
    function numeric(field, old, value) {
      if (!Number.isFinite(old) || !Number.isFinite(value)) return
      const delta = value - old,
        tolerance = 1e-8 * Math.max(Math.abs(old), Math.abs(value), Number.MIN_VALUE)
      out.push({
        field,
        saved: old,
        calculated: value,
        difference: delta,
        agrees: Math.abs(delta) <= tolerance,
      })
    }
    if (result.method === 'fit_series' && v.record?.curveResults?.length) {
      const params = result.tables.find((t) => t.name === 'Parameter estimates')
      const by = result.tables.find((t) => t.name === 'By curve')
      const scales = result.tables.find((t) => t.name === 'Model fit')
      const saved = v.record.curveResults
      if (
        !params ||
        !by ||
        !scales ||
        saved.length !== by.rows.length ||
        saved.length !== scales.rows.length
      )
        return []
      for (const [i, entry] of saved.entries()) {
        const name = by.rows[i][0]
        if (name !== scales.rows[i][0]) continue
        const title = name + ' · '
        const rows = params.rows.filter((row) => row[0] === name)
        if (rows.length !== entry.estimates?.length) continue
        for (const [j, row] of rows.entries()) {
          const label = title + row[1] + (entry.reversed && [0, 1, 3].includes(j) ? ' (converted)' : '')
          numeric(label, entry.estimates[j], row[params.headers.indexOf('Estimate')])
        }
        for (const [field, t, h] of [
          ['df', scales, 'Residual df'],
          ['RSS', by, 'RSS'],
          ['R²', by, 'R²'],
          ['Residual scale', scales, 'Residual scale'],
        ]) {
          numeric(title + field, entry.summary?.[field], t.rows[i][t.headers.indexOf(h)])
        }
      }
    }
    if (result.method === 'welch') {
      const prefix = 'welchTTestModel / welchTTest / '
      add('Difference', 'welchTTestModel / differenceOfMeans / difference', 1, 0, 'Difference')
      add('t', prefix + 't', 1, 0, 't')
      add('df', prefix + 'df', 1, 0, 'df')
      add('p', prefix + 'pValue / value', 1, 0, 'p')
    }
    if (['anova', 'factorial'].includes(result.method)) {
      const two = result.method === 'factorial'
      for (const [r, term] of (two
        ? ['rowFactor', 'colFactor', 'rowFactorVsColFactor']
        : ['colFactor']
      ).entries()) {
        const pref = 'ordinaryAnovaModel / anovaTable / ' + term + ' / fTest / '
        const title = two ? ['Row', 'Group', 'Interaction'][r] + ' · ' : ''
        add(title + 'F', pref + 'f', two ? 0 : 1, r, 'F')
        add(title + 'p', pref + 'pValue / value', two ? 0 : 1, r, 'p')
      }
    }
    if (result.method === 'normality') {
      for (const [i, row] of result.tables[0].rows.entries())
        if (row[2] === 'Shapiro–Wilk') {
          const base = 'samples / ' + row[0] + ' / value / normalityModel / shapiroWilkTest / '
          add(row[0] + ' · W', base + 'W', 0, i, 'Statistic')
          add(row[0] + ' · p', base + 'pValue / value', 0, i, 'p')
        }
    }
    if (result.method === 'peak_area' && v.record?.peakResults)
      compareAreas(v.record.peakResults, result, numeric)
    if (result.method === 'auc' && !v.proposal?.totalsOnly && result.tables[0].rows.length === 1) {
      for (const [i, row] of result.tables[0].rows.entries())
        add(
          row[0] + ' · Total absolute area',
          'samples / ' + row[0] + ' / value / summary / totalArea',
          0,
          i,
          'Absolute area',
        )
    }
    if (result.method === 'survival') {
      const weights = result.tables.find((t) => t.name === 'Weight sensitivity')
      for (const [name, key] of [
        ['Log-rank', 'logrankMantelCoxTest'],
        ['Gehan–Breslow', 'gehanBreslowWilcoxonTest'],
      ]) {
        const table = result.tables.find((t) => t.name === name)
        const row = weights?.rows.find((r) => r[0] === name)
        if (!table && !row) continue
        for (const [suffix, field, header] of [
          ['χ²', 'chiSquared', 'Chi-square'],
          ['df', 'df', 'df'],
          ['p', 'pValue / value', 'p'],
        ]) {
          const path = 'curveComparison / ' + key + ' / ' + field
          const calculated = table
            ? table.rows[0][table.headers.indexOf(header)]
            : row[weights.headers.indexOf(header)]
          numeric(name + ' ' + suffix, values.get(path), calculated)
        }
      }
      if (eventSource && v.record?.eventResults)
        compareEvents(eventSource, v.record.eventResults, result, numeric)
    }
    return out
  }
  // Match groups to the original status columns. The event rows are sorted
  // by first appearance when reshaped. This can differ from both column order
  // and the order of the stored result objects.
  function compareAreas(samples, result, numeric) {
    const areas = result.tables.find((t) => t.name === 'Areas')
    const regions = result.tables.find((t) => t.name === 'Regions')
    const settings = result.tables.find((t) => t.name === 'Peak settings')
    if (!areas || !settings || samples.length !== areas.rows.length) return
    const get = (t, row, heading) => row?.[t.headers.indexOf(heading)]
    for (const [i, saved] of samples.entries()) {
      const a = areas.rows[i],
        name = a[0]
      if (settings.rows[i]?.[0] !== name) continue
      const title = name + ' · '
      numeric(title + 'Baseline', saved.baseline, get(settings, settings.rows[i], 'Fixed level'))
      for (const [key, head, label] of [
        ['totalArea', 'Absolute', 'Total absolute area'],
        ['totalPeakArea', 'Selected absolute', 'Selected absolute area'],
        ['netArea', 'Selected net', 'Selected net area'],
        ['peakCount', 'Selected', 'Selected peaks'],
      ])
        numeric(title + label, saved[key], get(areas, a, head))
      const list = saved.peaks
      if (!regions || !list?.length || list.length !== get(areas, a, 'Selected')) continue
      const local = regions.rows.filter((row) => row[0] === name && get(regions, row, 'Kept') === 'Yes')
      if (local.length !== list.length) continue
      // Pair disjoint intervals in increasing X order only when the counts match.
      for (const [key, head, label] of [
        ['firstX', 'From', 'Start X'],
        ['lastX', 'To', 'End X'],
        ['peakX', 'Peak X', 'Peak X'],
        ['peakY', 'Peak Y', 'Peak Y'],
        ['area', 'Area', 'Absolute area'],
        ['areaPercentage', 'Fraction of selected absolute area', 'Share (%)'],
      ]) {
        const rows = []
        for (const [j, item] of list.entries()) {
          const value = get(regions, local[j], head)
          if (!Number.isFinite(value) || !Number.isFinite(item[key])) continue
          const a = key === 'area' ? Math.abs(item[key]) : item[key]
          const b = key === 'area' ? Math.abs(value) : key === 'areaPercentage' ? value * 100 : value
          rows.push({ a, b, j, d: Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), Number.MIN_VALUE) })
        }
        const brief = rows.length > 8
        if (brief) rows.sort((a, b) => b.d - a.d)
        for (const { a, b, j } of brief ? rows.slice(0, 1) : rows)
          numeric(
            title +
              'Peak ' +
              (j + 1) +
              ' · ' +
              label +
              (brief ? ' (largest relative difference of ' + rows.length + ')' : ''),
            a,
            b,
          )
      }
    }
  }
  function compareEvents({ source, saved, scale }, totals, result, numeric) {
    const labels = source.ys.map((k) => source.sheet.headers[k])
    const summary = result.tables.find((t) => t.name === 'Survival summary')
    if (!summary || totals.length !== labels.length) return
    const life = result.tables.find((t) => t.name === 'Life table')
    const rowsByName = new Map()
    for (const row of life?.rows || []) {
      const group = row[0]
      if (!rowsByName.has(group)) rowsByName.set(group, [])
      rowsByName.get(group).push(row)
    }
    const names = new Map(
      (result.tables.find((t) => t.name === 'Group definitions')?.rows || []).map((r) => [r[2], r[0]]),
    )
    for (const [index, label] of labels.entries()) {
      const id = names.get(label) || label
      const row = summary.rows.find((r) => r[0] === id)
      check(row, 'Check the event records for “' + label + '”. Every linked group needs a time and status.')
      const previous = totals[index]
      const calculated = (key) => row[summary.headers.indexOf(key)]
      numeric(label + ' · Events', previous.events, calculated('Events'))
      numeric(label + ' · Censored', previous.censored, calculated('Censored'))
      if (previous.median != null && calculated('Median time') === 'Not reached')
        numeric(label + ' · Median reached', 1, 0)
      else numeric(label + ' · Median', previous.median, calculated('Median time'))
      if (!saved) continue
      const points = rowsByName.get(id)
      check(points?.length, 'Check the life table for “' + label + '”.')
      const at = life.headers.indexOf('Time'),
        y = life.headers.indexOf('Survival')
      const last = points.at(-1)[at]
      const readings = []
      let count = 0,
        prior = -1,
        cursor = 0,
        value = scale,
        worst
      for (const row of saved.sheet.rows) {
        const measured = row[saved.ys[index]]
        if (measured == null || measured === '') continue
        const time = row[saved.x]
        check(
          Number.isFinite(measured) &&
            measured >= 0 &&
            measured <= scale + 1e-8 &&
            Number.isFinite(time) &&
            time >= 0 &&
            time > prior,
          'Check the saved time order and survival units for “' + label + '”.',
        )
        prior = time
        if (time > last) continue
        while (cursor < points.length && points[cursor][at] <= time) value = scale * points[cursor++][y]
        count++
        const delta =
          Math.abs(value - measured) / Math.max(Math.abs(value), Math.abs(measured), Number.MIN_VALUE)
        if (count <= 12) readings.push({ time, measured, value })
        if (!worst || delta >= worst.delta) worst = { time, measured, value, delta }
      }
      check(worst, 'No saved step is within the follow-up for “' + label + '”.')
      if (count === readings.length) {
        for (const entry of readings)
          numeric(
            label + ' · Survival' + (scale === 100 ? ' (%)' : '') + ' at ' + entry.time,
            entry.measured,
            entry.value,
          )
        continue
      }
      numeric(
        label +
          ' · Survival' +
          (scale === 100 ? ' (%)' : '') +
          ' at ' +
          worst.time +
          ' · largest relative change of ' +
          count +
          ' checked',
        worst.measured,
        worst.value,
      )
    }
  }
  function eventSource(d, saved, scale) {
    const same = (field, i) => field.name === d.fields[i].name
    check(
      d.x != null && d.meta.kind === 'survival' && d.width === 1 && raw.includes(d.format),
      'Use one time column followed by individual event indicators.',
    )
    if (saved)
      check(
        saved.x != null &&
          saved.width === 1 &&
          raw.includes(saved.format) &&
          d.fields.length === saved.fields.length &&
          saved.fields.every(same) &&
          [1, 100].includes(scale),
        'Check the order, group names and scale of the saved survival curves before linking.',
      )
    return { source: d, saved, scale }
  }
  function dataMap(sheets, report, item) {
    return item.inputs.map(({ sheet: index, sets }) => {
      const meta = report.details[index],
        sheet = sheets.get(index),
        map = meta?.mapping
      check(sheet && map, 'Check the column order and select wide data for “' + meta?.name + '”.')
      const picked = sets.map((i) => map.sets.find((c) => c.index === i))
      check(
        picked.every(Boolean) && unique(picked).length === picked.length,
        'Some selected columns in “' + meta.name + '” could not be mapped.',
      )
      const types = unique(picked.map((c) => c.storage ?? map.format))
      const widths = unique(picked.map((c) => c.columns.length))
      check(
        widths.length === 1 && types.length === 1,
        'Select a data set with consistent subcolumns in “' + meta.name + '”.',
      )
      const x = map.x?.length === 1 ? map.x[0] : null,
        row = map.row?.length === 1 ? map.row[0] : null
      return {
        sheet,
        index,
        meta,
        fields: picked,
        ys: picked.flatMap((c) => c.columns),
        x,
        row,
        width: widths[0],
        format: types[0],
      }
    })
  }
  function checksForSeries(d) {
    check(d.x != null, 'A single X column is required in “' + d.sheet.name + '”.')
    check(
      raw.includes(d.format) || Object.hasOwn(formats, d.format),
      'Check the summary format in “' + d.sheet.name + '”.',
    )
  }
  function checkedStyle(preset, values) {
    return ScienceData.styleChange({}, { preset: preset ?? 'paper', values: { fill: 'solid', ...values } })
  }

  // Style recovery never supplies data values. Choose the widest displayed
  // extent including error bars before deciding whether fixed limits would clip.
  function recoverDrawing(chart, drawing, choice, item, warnings) {
    if (!drawing || !chart.plot?.series?.length) return
    const values = {},
      changes = [],
      labels = drawing.labels || {},
      p = chart.plot
    if (choice.sourceLabels) {
      for (const field of ['title', 'x', 'y']) {
        const name = labels[field]?.text
        if (name) {
          values[field] = clean(name)
          changes.push(field)
        }
      }
    }
    if (choice.sourceType) {
      const resize = (n, lo, hi) => Math.max(lo, Math.min(hi, Number(((n * 4) / 3).toFixed(2))))
      const points = labels.x?.points || labels.y?.points
      if (points) values.size = resize(points, 7, 32)
      if (labels.title?.points) values.titleSize = resize(labels.title.points, 9, 46)
      if (points || labels.title?.points) changes.push('sizes')
    }
    if (choice.sourceLegend && drawing.legend?.length) {
      const original = drawing.legend.map((v) => clean(v.text, 100))
      const curveNames =
        item.method === 'fit_series'
          ? new Map(p.series.filter((s) => !s.continueSeries).map((s) => [s.paint, s.name]))
          : null
      const names = p.series.map((s) => curveNames?.get(s.paint) || s.name || '')
      // Color and legend slots follow paint, not the order of paths. Points,
      // error bars, fit lines and censor marks can share a single paint slot.
      const slots = new Map()
      for (const [i, s] of p.series.entries()) {
        const slot = s.paint ?? i
        if (!slots.has(slot)) slots.set(slot, names[i])
        else if (slots.get(slot) !== names[i]) slots.set(slot, null)
      }
      const groups = unique([...slots.values()])
      const largest = Math.max(...slots.keys())
      if (
        groups.length === original.length &&
        groups.every(Boolean) &&
        unique(original).length === groups.length &&
        largest < 64
      ) {
        const index = new Map(groups.map((s, i) => [s, original[i]]))
        values.tones = Array.from(
          { length: Math.max(largest + 1, chart.style?.tones?.length || 0) },
          (_, i) => ({
            ...chart.style?.tones?.[i],
            ...(slots.has(i) ? { name: index.get(slots.get(i)) } : {}),
          }),
        )
        changes.push('legend')
      } else if (!groups.every((name) => original.includes(name)))
        warnings.push(
          item.title +
            ' · Kept the worksheet names because the number of plotted series differs from the saved legend.',
        )
    }
    const limited = []
    if (choice.sourceRanges !== 'auto')
      for (const axis of ['x', 'y']) {
        const rawRange = drawing.axes?.[axis]
        const converted = axis === 'y' && item.survivalScale === 100 && rawRange
        const range = converted
          ? {
              min: rawRange.min / 100,
              max: rawRange.max / 100,
              step: rawRange.step == null ? null : rawRange.step / 100,
            }
          : rawRange
        if (!range || (p.categories && axis === 'x')) continue
        const { min, max, step } = range
        let lo = Infinity,
          hi = -Infinity
        const add = (v) => {
          if (!Number.isFinite(v)) return
          lo = Math.min(lo, v)
          hi = Math.max(hi, v)
        }
        for (const s of p.series)
          for (const point of s.points || []) {
            if (!Array.isArray(point)) continue
            if (axis === 'x') add(point[0])
            else {
              add(point[1])
              if (['error', 'lineerror', 'band', 'ribbon'].includes(s.shape)) {
                add(point[2])
                add(point[3])
              }
            }
          }
        if (!Number.isFinite(lo)) continue
        const tol = (max - min) * 1e-10
        const clips = lo < min - tol || hi > max + tol
        const skip = hi < min || lo > max || (choice.sourceRanges === 'safe' && clips)
        if (clips) {
          const msg = skip
            ? 'Automatic limits keep all plotted values visible.'
            : 'The fixed range can hide values. Check the original or choose Fit to data.'
          const warning = item.title + ' · ' + axis.toUpperCase() + ' ' + min + ' to ' + max + ' · ' + msg
          warnings.push(warning)
          limited.push(axis)
        }
        if (skip) continue
        values[axis + 'Min'] = min
        values[axis + 'Max'] = max
        if (step != null) values[axis + 'Step'] = step
        changes.push(axis + 'Range')
      }
    const aspect = drawing.width / drawing.height
    if (choice.sourceRatio && drawing.traces) {
      values.ratio =
        aspect < 0.9
          ? 'portrait'
          : aspect < 1.17
            ? 'square'
            : aspect < 1.44
              ? 'classic'
              : aspect < 1.79
                ? 'landscape'
                : aspect < 2.34
                  ? 'wide'
                  : 'strip'
      changes.push('ratio')
    }
    item.drawing = { applied: changes, outside: limited }
    if (Object.keys(values).length) {
      chart.style = ScienceData.styleChange(chart.style, { values })
      if (values.title) chart.title = values.title
    }
  }
  async function prepare(report, choice, calculate, origin = 'Imported project') {
    const q = plan(report, choice),
      p = report.project,
      sheets = new Map(),
      outputs = [],
      items = [],
      warnings = [],
      added = [],
      reshaped = new Map()
    const byIndex = new Map(report.tables?.map((t) => [t.index, t]))
    const add = (t) => {
      added.push(t)
      return t
    }
    const run = async (sheet, method, options) => {
      const data = await calculate({ method, options, table: Worksheets.contents(sheet) })
      check(data?.method === method, 'Check the calculation for ' + sheet.name + '.')
      return data
    }
    for (const i of q.sheets) {
      const t = byIndex.get(i),
        m = report.details[i]
      check(t, 'Read the selected source sheets together first.')
      const label = m.result ? clean('Saved · ' + t.name.replace(/^saved · /i, '')) : t.name
      const sheet = add(
        Worksheets.asSheet(t, label, crypto.randomUUID(), {
          origin: clean((m.result ? 'Saved snapshot · ' : '') + origin, 200),
        }),
      )
      sheets.set(i, sheet)
      for (const n of t.notes || []) warnings.push(t.name + ' · ' + n)
    }
    for (const i of q.records) {
      const v = p.analyses[i],
        record = v.record
      check(record, 'Read the selected settings and results first.')
      const rows = [
        ...record.settings.map((r) => ['Setting', ...r]),
        ...record.results.map((r) => ['Saved result', ...r]),
      ]
      check(rows.length, 'No saved values for ' + v.title + '.')
      let value = recordName(v)
      if (record.limited) {
        value = clean('Partial · ' + value)
        warnings.push(
          'The saved record for ' + v.title + ' was shortened. See the original for the full list.',
        )
      }
      const sheet = add(
        Worksheets.asSheet({ headers: ['Section', 'Field', 'Value'], rows }, value, crypto.randomUUID(), {
          origin: clean('Saved snapshot · ' + origin, 200),
        }),
      )
      items.push({
        record: i,
        title: v.title,
        sheet: sheet.id,
        kind: 'snapshot',
        fields: rows.length,
        limited: record.limited,
      })
    }
    async function long(d, role, codes) {
      const event = role === 'events',
        x = event || role === 'xy' ? d.x : d.row
      check(
        x != null && raw.includes(d.format) && (!event || d.width === 1),
        'Check the first column and observation groups in ' + d.sheet.name + '.',
      )
      const options = {
        reshape: event ? 'events' : 'blocks',
        seriesWidth: d.width,
        columns: [x, ...d.ys],
        ...codes,
      }
      const key = d.sheet.id + JSON.stringify(options)
      if (reshaped.has(key)) return reshaped.get(key)
      const result = await run(d.sheet, 'reshape', options)
      const derived = Worksheets.fromResult(result, 0, d.sheet, options, crypto.randomUUID())
      derived.name = clean(d.sheet.name + ' · ' + (event ? 'Events' : 'Observations'))
      reshaped.set(key, add(derived))
      return derived
    }
    async function nativeOutput(request, info, preference, analysis = null) {
      const { sheet, method, options } = request,
        r = await run(sheet, method, options)
      const results = analysis ? compare(analysis, r, request.event) : []
      const index = preferred(r)
      const snapshot = info.snapshot
      const title = clean(info.title)
      const detail = {
        ...info,
        sheet: sheet.id,
        method,
        options,
        checks: results,
        notes: r.notes || [],
        outputNames: [],
      }
      if (results.some((n) => !n.agrees))
        warnings.push('Check differences between saved and recalculated values for ' + title + '.')
      for (const kind of preference === 'both'
        ? ['plot', 'table']
        : [preference === 'table' ? 'table' : 'plot']) {
        const at = kind === 'table' ? index : 0
        const entry = r[kind + 's'][at]
        check(
          entry,
          'No ' + kind + ' available for ' + title + '. Review the worksheet or choose a different output.',
        )
        const values = { title: kind === 'table' ? clean(entry.name) : title }
        if (kind === 'table')
          Object.assign(values, {
            rowCount: Math.min(entry.rows.length, 12),
            colCount: Math.min(entry.headers.length, 10),
          })
        if (kind === 'plot' && request.event?.scale === 100) {
          values.yFormat = 'percent'
          detail.survivalScale = 100
        }
        if (snapshot) values.subtitle = 'Saved result · independent of the source observations'
        else if (analysis) values.subtitle = clean('Recalculated · ' + (kind === 'table' ? title : r.title))
        else if (method === 'replicates') values.subtitle = clean(entry.title)
        const style = checkedStyle(q.arrange.preset, values)
        const chart = ResultPages.pin(ScienceData.linked(sheet, r, at, kind, options, style), r, kind, at)
        outputs.push({ kind, index: at, chart })
        detail.outputNames.push(entry.name || entry.title)
      }
      items.push(detail)
    }
    function eventOptions(d, settings) {
      return { ...settings, columns: [0, 1, 2], levelOrder: { 2: d.ys.map((k) => d.sheet.headers[k]) } }
    }
    async function survivalRequest(v, saved) {
      const d = dataMap(sheets, report, v)[0]
      const event = eventSource(d, saved, v.survivalScale)
      const sheet = await long(d, 'events', v.proposal.codes)
      return { method: 'survival', sheet, event, options: eventOptions(d, v.proposal.options) }
    }
    // A graph bound directly to raw event records may have a nonstandard code.
    // Never silently reinterpret a reversed signal as the default 1 = event.
    function eventCodes(d) {
      const matched = p.analyses.filter(
        (a) =>
          a.kind === 'SURVIVAL' &&
          a.inputs.some(
            (v) => v.sheet === d.index && v.sets.some((i) => d.fields.some((f) => f.index === i)),
          ),
      )
      const codes = unique(matched.map((v) => v.proposal && JSON.stringify(v.proposal.codes || {})))
      check(
        codes.length <= 1 && (!codes.length || codes[0]),
        'Check the event and censoring codes for this sheet. Select the corresponding recorded analysis or import the raw data separately.',
      )
      return matched[0]?.proposal?.codes
    }
    function curveRequest(v) {
      const d = dataMap(sheets, report, v)[0],
        r = v.proposal
      check(
        d.meta.kind === 'xy' && raw.includes(d.format) && d.fields.length <= 16,
        'Select up to sixteen curves of original XY observations for ' + v.title + '.',
      )
      checksForSeries(d)
      const curveDisplay =
        d.width > 1 && q.error !== 'none'
          ? q.points
            ? 'both'
            : 'summary'
          : q.points
            ? 'values'
            : 'summary'
      return {
        sheet: d.sheet,
        method: 'fit_series',
        options: {
          ...r.options,
          curveWidth: d.width,
          curveDisplay,
          error: q.error,
          columns: [d.x, ...d.ys],
        },
      }
    }
    for (const i of q.graphs) {
      const item = p.graphs[i],
        data = dataMap(sheets, report, item),
        snapshot = data.some((v) => v.meta.result)
      const info = { graph: i, title: item.title, snapshot }
      if (q.refit.includes(i)) {
        const index = linkedFit(report, item),
          analysis = p.analyses[index]
        check(
          ['survival', 'fit_series'].includes(analysis?.proposal?.method),
          'The linked fit has changed. Check the original file.',
        )
        await nativeOutput(
          analysis.proposal.method === 'survival'
            ? await survivalRequest(analysis, data[0])
            : curveRequest(analysis),
          { ...info, snapshot: false, analysis: index, refit: true, scope: analysis.proposal.scope },
          'graph',
          analysis,
        )
        continue
      }
      if (data.length === 1) {
        const d = data[0],
          { sheet, ys, x, format, width, meta } = d
        let spec
        if (meta.kind === 'survival') {
          const codes = eventCodes(d)
          const source = await long(d, 'events', codes)
          spec = { sheet: source, method: 'survival', options: eventOptions(d, { censorTicks: true }) }
          warnings.push(
            item.title +
              ' · Rebuilt using the codes ' +
              (codes?.eventCode ?? 1) +
              ' = event and ' +
              (codes?.censorCode ?? 0) +
              ' = censored.',
          )
        } else if (meta.kind === 'grouped') {
          const source = await long(d, 'categories')
          spec = {
            sheet: source,
            method: 'grouped_values',
            options: {
              columns: [0, 2, 1],
              categoryLayer: 'plain',
              categoryEstimate: 'dot',
              error: q.error,
              categoryDots: q.points ? 'auto' : 'hide',
            },
          }
        } else if (['column', 'columns'].includes(meta.kind) && width === 1 && raw.includes(format)) {
          spec = {
            sheet,
            method: q.points ? 'dotplot' : 'meanbar',
            options: { columns: ys, error: q.error, ...(q.points ? {} : { showData: false }) },
          }
        } else {
          checksForSeries(d)
          if (width > 1)
            spec = {
              sheet,
              method: 'replicates',
              options: {
                columns: [x, ...ys],
                seriesData: formats[format] ?? 'raw',
                seriesWidth: width,
                seriesPoints: q.points,
                error: q.error,
                connect: q.mark !== 'points',
              },
            }
          else {
            check(raw.includes(format), 'Check the number of columns per summary.')
            if (snapshot) {
              const step = /survival proportions/i.test(meta.view || '')
              const lines = d.fields.map((c) => ({
                name: c.name,
                sheet: sheet.id,
                x,
                y: c.columns[0],
                shape: step ? 'step' : 'line',
                missing: 'skip',
              }))
              const style = checkedStyle(q.arrange.preset, {
                title: item.title,
                subtitle: 'Saved result · independent of the source observations',
              })
              const { chart } = SeriesGraph.compile(
                { sheets: added },
                { x: sheet.headers[x], y: meta.view || 'Value', title: item.title, series: lines },
                style,
              )
              outputs.push({ kind: 'plot', index: 0, chart })
              items.push({ ...info, method: 'series', sheets: [sheet.id] })
              continue
            }
            spec = { sheet, method: 'xy', options: { columns: [x, ...ys], mark: q.mark } }
          }
        }
        await nativeOutput(spec, info, 'graph')
        continue
      }
      const series = []
      for (const d of data) {
        checksForSeries(d)
        const { x, sheet, meta } = d
        if (d.width === 1 && raw.includes(d.format)) {
          for (const c of d.fields) {
            series.push({
              sheet: sheet.id,
              x,
              y: c.columns[0],
              name: clean((meta.result ? 'Saved · ' : '') + c.name),
              shape: meta.result ? 'line' : q.mark,
              missing: 'gap',
            })
          }
        } else if (raw.includes(d.format)) {
          const obs = await long(d, 'xy')
          const names = unique(obs.rows.map((r) => r[1]))
          check(names.length === d.fields.length, 'Select groups with observations for the overlay.')
          for (const label of names) {
            const show = {
              sheet: obs.id,
              x: 0,
              y: 2,
              name: label,
              where: [{ column: 1, test: 'is', value: label }],
            }
            check(q.error !== 'ci', 'Choose SD, SEM, IQR or mean only for a mixed graph.')
            const interval = q.error !== 'none'
            series.push({
              ...show,
              shape: interval ? (q.mark === 'points' ? 'error' : 'lineerror') : q.mark,
              summary: interval ? q.error : 'mean',
            })
            if (q.points) series.push({ ...show, name: clean(label + ' · values'), shape: 'points' })
          }
        } else {
          check(
            ['sd', 'se', 'sdn', 'sen'].includes(formats[d.format]),
            'Use separate panels for asymmetric errors and point overlays.',
          )
          for (const c of d.fields)
            series.push({
              sheet: sheet.id,
              x,
              y: c.columns[0],
              spread: c.columns[1],
              name: c.name,
              shape: q.mark === 'points' ? 'error' : 'lineerror',
              missing: 'gap',
            })
        }
      }
      const style = checkedStyle(q.arrange.preset, {
        title: item.title,
        legend: 'bottom',
        ...(snapshot ? { subtitle: 'Saved curves stay fixed when the measurements change' } : {}),
      })
      // Use a single hue for the individual observations, summary and
      // stored trace of a named series. A dash identifies a saved trace.
      const palette = ScienceData.paints[style.palette || (style.theme === 'mono' ? 'slate' : 'orchard')]
      const roles = new Map()
      style.tones = series.map((v) => {
        const stored = data.some((d) => d.sheet.id === v.sheet && d.meta.result)
        const label = v.name.replace(stored ? /^Saved · / : / · values$/, '')
        if (!roles.has(label)) roles.set(label, roles.size)
        const k = roles.get(label),
          color = (k === 0 && style.accent) || palette[k % palette.length]
        return {
          color,
          ...(stored
            ? { pattern: 'dash', weight: 2.6 }
            : v.name.endsWith(' · values')
              ? { dot: 2, marker: 'circle' }
              : { dot: 4 }),
        }
      })
      const { chart } = SeriesGraph.compile(
        { sheets: added },
        { x: data[0].sheet.headers[data[0].x], y: 'Response', title: item.title, series },
        style,
      )
      outputs.push({ kind: 'plot', index: 0, chart })
      items.push({ ...info, method: 'series', sheets: unique(series.map((s) => s.sheet)) })
    }
    for (const i of q.analyses) {
      const v = p.analyses[i],
        d = dataMap(sheets, report, v)[0],
        r = v.proposal
      const { method, scope } = r
      check(
        methods.includes(method) && raw.includes(d.format),
        'Select original observations for ' + v.title + '.',
      )
      if (method === 'survival') {
        await nativeOutput(await survivalRequest(v), { analysis: i, title: v.title, scope }, q.output, v)
        continue
      }
      if (method === 'fit_series') {
        await nativeOutput(curveRequest(v), { analysis: i, title: v.title, scope }, q.output, v)
        continue
      }
      let sheet = d.sheet,
        columns = [...d.ys]
      if (method === 'factorial') {
        sheet = await long(d, 'categories')
        columns = [0, 1, 2]
      } else {
        check(d.width === 1, 'Select single columns of measurements for ' + v.title + '.')
        if (method === 'auc' || method === 'peak_area') {
          checksForSeries(d)
          columns.unshift(d.x)
        } else {
          check(['column', 'columns'].includes(d.meta.kind), 'Select a column design for ' + v.title + '.')
        }
        if (r.reverse) columns.reverse()
      }
      await nativeOutput(
        { sheet, method, options: { ...r.options, columns } },
        { analysis: i, title: v.title, scope },
        q.output,
        v,
      )
    }
    check(q.count === outputs.length, 'Review the panel count.')
    for (const [slot, index] of q.graphs.entries()) {
      const detail = items.find((r) => r.graph === index)
      recoverDrawing(outputs[slot].chart, p.graphs[index].drawing, q, detail, warnings)
    }
    ScienceData.sheets(added)
    return {
      sheets: added,
      outputs,
      items,
      warnings: unique(warnings),
      name: q.name,
      arrange: q.arrange,
      placement: q.placement,
    }
  }
  function preferred(r) {
    if (
      ['welch', 'student', 'paired', 'anova', 'mann_whitney', 'wilcoxon'].includes(r.method) &&
      r.tables.length > 1
    )
      return 1
    if (r.method === 'survival') {
      const comparison = r.tables.findIndex((t) => t.name === 'Weight sensitivity')
      if (comparison >= 0) return comparison
      if (['Log-rank', 'Gehan–Breslow'].includes(r.tables[1]?.name)) return 1
    }
    return 0
  }
  function place(engine, original, view, preview = false) {
    const used = new Set((original.sheets || []).map((s) => s.name))
    const additions = view.sheets.map((s) => {
      let name = s.name,
        i = 1
      while (used.has(name)) name = s.name.slice(0, 108) + ' (' + ++i + ')'
      used.add(name)
      return { ...s, name }
    })
    const doc = {
      ...original,
      sheets: ScienceData.sheets([...(original.sheets || []), ...additions]),
    }
    if (!view.outputs.length) return { doc: engine.validate(doc), selection: [], outputs: [], warnings: [] }
    const layout = { ...view.arrange }
    let page = doc
    if (layout.destination === 'fit') {
      check(
        DataExplorer.canUsePage(doc),
        'Use a new artboard to preserve existing artwork and export areas.',
      )
      const { width, height } = ResultPages.shape(layout, view.outputs.length, view.placement)
      layout.destination = 'page'
      page = engine.author.edit(doc, [{ op: 'canvas', options: { width, height, scale: false } }]).doc
    }
    return ResultPages.place(
      engine,
      page,
      view.name,
      view.outputs,
      layout,
      preview,
      (target, index, { arrangement, spanX, spanY }) => {
        const chart = structuredClone(target.chart)
        if (!index && target.kind === 'plot' && view.outputs.length > 1) {
          if (arrangement === 'feature') chart.style.ratio = spanY === 1 ? 'strip' : 'square'
          if (arrangement === 'banner') chart.style.ratio = spanX >= 2 ? 'strip' : 'wide'
        }
        return { ...target, chart }
      },
      view.placement,
    )
  }
  return Object.freeze({ available, linkedFit, plan, compare, prepare, place })
})()
