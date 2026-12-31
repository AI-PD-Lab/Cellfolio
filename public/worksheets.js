// Shared worksheet transformations, clipboard interchange and dependency updates.
const Worksheets = (() => {
  function check(condition, message) {
    if (!condition) throw Error(message)
  }
  function column(n) {
    let out = ''
    for (n++; n > 0; n = Math.floor((n - 1) / 26)) out = String.fromCharCode(65 + ((n - 1) % 26)) + out
    return out
  }
  function parse(text, separator) {
    text = String(text)
      .replace(/^\uFEFF/, '')
      .replace(/\r\n?/g, '\n')
    if (!separator) {
      const first = text.split('\n')[0]
      separator = first.includes('\t') ? '\t' : first.includes(';') && !first.includes(',') ? ';' : ','
    }
    const rows = []
    let row = [],
      value = '',
      quoted = false,
      cells = 0
    const cell = () => {
      check(value.length <= 4096, 'Keep each cell under 4,096 characters.')
      check(++cells <= 1000256 && row.length < 256, 'Paste up to 256 columns and one million cells.')
      row.push(value)
      value = ''
    }
    for (let i = 0; i < text.length; i++) {
      const c = text[i]
      if (c === '"' && (quoted || !value)) {
        if (quoted && text[i + 1] === '"') {
          value += '"'
          i++
        } else quoted = !quoted
      } else if (!quoted && c === separator) cell()
      else if (!quoted && c === '\n') {
        cell()
        rows.push(row)
        row = []
      } else value += c
    }
    check(!quoted, 'A quoted field has no closing quotation mark.')
    if (value || row.length) {
      cell()
      rows.push(row)
    }
    while (rows.length && rows.at(-1).every((v) => !v.trim())) rows.pop()
    check(rows.length > 0 && rows.length <= 100001, 'Choose a table with up to 100,000 rows.')
    return rows
  }
  function unique(names) {
    const used = new Set()
    return names.map((value, i) => {
      const base =
        String(value ?? '')
          .trim()
          .slice(0, 120) || column(i)
      let n = 1,
        name = base
      while (used.has(name)) name = base.slice(0, 109) + ' (' + ++n + ')'
      used.add(name)
      return name
    })
  }
  function fromGrid(rows, heading = true) {
    const width = rows.reduce((n, r) => Math.max(n, r.length), 0)
    check(
      width > 0 && width <= 256 && width * (rows.length - Number(heading)) <= 1000000,
      'Use up to 256 columns and one million cells.',
    )
    const headers = unique(Array.from({ length: width }, (_, j) => (heading ? rows[0][j] : column(j))))
    return {
      headers,
      rows: rows
        .slice(heading ? 1 : 0)
        .map((row) => Array.from({ length: width }, (_, j) => row[j] ?? null)),
    }
  }
  function delimited(rows, separator = '\t', guard = false) {
    return rows
      .map((row) =>
        row
          .map((cell) => {
            let value = String(cell ?? '')
            if (
              guard &&
              typeof cell === 'string' &&
              /^[\s]*[=@+\-]/.test(value) &&
              !Number.isFinite(Number(value))
            )
              value = "'" + value
            return value.includes(separator) || /["\r\n]/.test(value)
              ? '"' + value.replaceAll('"', '""') + '"'
              : value
          })
          .join(separator),
      )
      .join('\r\n')
  }
  function hasLabels(rows) {
    return (
      rows.length > 1 &&
      rows[0].some(
        (v, j) =>
          String(v ?? '').trim() &&
          !Number.isFinite(Number(v)) &&
          rows
            .slice(1, 8)
            .some((r) => r[j] != null && String(r[j]).trim() && Number.isFinite(Number(r[j]))),
      )
    )
  }
  function empty(width = 3, rows = 8) {
    return {
      headers: Array.from({ length: width }, (_, j) => column(j)),
      rows: Array.from({ length: rows }, () => Array(width).fill(null)),
    }
  }
  function inputWidth(t) {
    return t.headers.length - (t.formulas?.count || 0)
  }
  function rawColumns(t) {
    if (!t.formulas) return { ...t }
    const { formulas, ...base } = t
    const n = inputWidth(t)
    return { ...base, headers: base.headers.slice(0, n), rows: base.rows.map((r) => r.slice(0, n)) }
  }
  function rebind(prior, next) {
    if (!prior.formulas || !next.formulas) return
    if (
      prior.headers.length === next.headers.length &&
      prior.headers.every((s, i) => s === next.headers[i])
    )
      return
    const from = inputWidth(prior),
      to = inputWidth(next)
    check(to > 0, 'Keep at least one source column.')
    check(
      prior.headers.slice(from).every((s, i) => s === next.headers[i + to]),
      'Edit calculated columns with Formulas.',
    )
    const renamed = from === to
    const tokens = prior.formulas.tokens.map((k) => {
      if (typeof k === 'string') return k
      const heading = renamed ? next.headers[prior.headers.indexOf(k.heading)] : k.heading
      check(
        next.headers.includes(heading),
        'A formula still uses “' + k.heading + '”. Change the formula before removing that input.',
      )
      return { ...k, heading }
    })
    const text = tokens
      .map((k) =>
        typeof k === 'string'
          ? k
          : k.kind === 'heading'
            ? 'col(' + JSON.stringify(k.heading) + ')'
            : column(next.headers.indexOf(k.heading)),
      )
      .join('')
    check(
      text.length <= 1800,
      'The new headings make the formulas too long. Use shorter names or column letters.',
    )
    next.formulas = { ...next.formulas, tokens, text }
  }
  async function formulas(t, script, calculate, { refresh = false, freeze = false } = {}) {
    check(
      !t.source && !t.imageResult,
      'Add formulas to an input sheet, or duplicate the calculated sheet first.',
    )
    const base = rawColumns(t)
    const revision = t.revision + (refresh ? 0 : 1)
    if (freeze) {
      check(
        t.formulas && t.formulas.revision === t.revision,
        'Refresh the calculated columns before converting them to values.',
      )
      const { formulas, ...frozen } = t
      return { ...frozen, revision }
    }
    const text = script?.trim()
    if (!text) {
      check(t.formulas, 'Enter at least one formula.')
      return { ...base, revision }
    }
    const n = base.headers.length
    const blank = !base.rows.length
    const payload = {
      method: 'calculate',
      options: { worksheetMath: text, includeInput: false },
      table: { headers: base.headers, rows: blank ? [base.headers.map(() => null)] : base.rows },
    }
    const result = await calculate(payload)
    const values = result.tables[0]
    check(
      values.headers.length + n <= 256,
      'Make space for the calculated columns. A worksheet holds up to 256 columns.',
    )
    const headers = [...base.headers, ...values.headers]
    const rows = base.rows.map((r, i) => [...r, ...values.rows[i]])
    const program = { text, count: values.headers.length, tokens: result.columnCode, revision }
    return ScienceData.sheets([{ ...base, headers, rows, revision, formulas: program }])[0]
  }
  function contents(t) {
    const blank = (row) => row.every((v) => v == null || !String(v).trim())
    let end = t.rows.length
    while (end && blank(t.rows[end - 1])) end--
    return { headers: t.headers, rows: t.rows.slice(0, end) }
  }
  function asSheet(table, name, id, extra = {}) {
    const data = {
      headers: unique(table.headers),
      rows: table.rows,
      name: name || table.name || 'Worksheet',
    }
    return ScienceData.sheets([{ ...data, id, revision: 1, ...extra }])[0]
  }
  function fromResult(r, key, source, options, id) {
    const t = r.tables[key]
    check(t, 'Select a table in Results.')
    return asSheet(t, t.name, id, {
      source: {
        sheet: source.id,
        inputHeaders: source.headers,
        revision: source.revision,
        index: key,
        method: r.method,
        options,
        software: r.software,
      },
      origin: r.title,
      example: !!source.example,
    })
  }
  function selectColumns(headers, method, preferred, rows) {
    // Leave label-only columns out of the default wide numeric selection.
    // Keep mixed columns in view so invalid numbers still surface as errors.
    if (
      !preferred &&
      rows?.length &&
      (['groups', 'paired'].includes(method.design) || method.id === 'xy')
    ) {
      const candidates = headers
        .map((_, i) => i)
        .filter((i) =>
          rows.some((row) => {
            const v = row[i]
            return v != null && String(v).trim() !== '' && Number.isFinite(Number(v))
          }),
        )
      const isBatch = headers.slice(0, 4).join('|') === 'Batch index|Source file|Batch group|Spatial unit'
      const measurements = isBatch
        ? candidates.filter(
            (i) => i > 3 && !/^(Index|Frame|Slice|C|Channel|Group|Label)$/i.test(headers[i]),
          )
        : candidates
      if (measurements.length) preferred = measurements.slice(0, method.max)
      if (isBatch && measurements.length) return preferred
    }
    const indices = (preferred || [])
      .map((v) => (typeof v === 'string' ? headers.indexOf(v) : v))
      .filter((i) => Number.isInteger(i) && i >= 0 && i < headers.length)
    const valid = indices.length >= method.min && indices.length <= method.max
    return valid ? indices : headers.map((_, i) => i).slice(0, method.max)
  }
  function imageLink(id, result, index, plot = false) {
    const value = (plot ? result.plots : result.tables)[index]
    check(value, 'Select an image result.')
    const unit = result.images?.[result.image]?.calibration?.unit
    return ScienceData.imageResult({ image: id, index, name: plot ? value.title : value.name, unit })
  }
  function dependents(d, image) {
    const links = (d.sheets || []).filter((s) => s.imageResult?.image === image).map((s) => s.name)
    return links.concat(
      Artboards.items(d)
        .filter((o) => o.chart?.imageResult?.image === image)
        .map((o) => o.chart.title || 'Profile'),
    )
  }
  async function imageUpdate(d, image, result, calculate, { detach = false } = {}) {
    const logs = []
    const retrieve = (ref, plot = false) => {
      const entries = plot ? result.plots : result.tables
      const sameName = (t) => (t.title || t.name || '').slice(0, 160) === ref.name
      const found =
        entries[ref.index] && sameName(entries[ref.index])
          ? ref.index
          : entries.filter(sameName).length === 1
            ? entries.findIndex(sameName)
            : -1
      check(
        found >= 0,
        '“' + ref.name + '” is missing. Restore the measurement or turn off linked results in Image Lab.',
      )
      return [entries[found], imageLink(image, result, found, plot)]
    }
    const sheets = (d.sheets || []).map((t) => {
      if (t.imageResult?.image !== image) return t
      const { imageResult, ...copy } = t
      logs.push({ type: detach ? 'detach' : 'measurement', id: t.id })
      if (detach) return copy
      const [entry, updated] = retrieve(imageResult)
      check(
        JSON.stringify(t.headers) === JSON.stringify(unique(entry.headers)),
        'Measurement columns changed in “' +
          t.name +
          '”. Turn off linked results to keep the previous values.',
      )
      const values = asSheet(entry, t.name, t.id, {
        revision: t.revision + 1,
        imageResult: updated,
        origin: t.origin,
        example: t.example,
      })
      return updated.unit === t.imageResult.unit && JSON.stringify(values.rows) === JSON.stringify(t.rows)
        ? { ...values, revision: t.revision }
        : values
    })
    const things = Artboards.items(d).map((o) => {
      if (o.chart?.imageResult?.image !== image) return o
      const { imageResult, ...snapshot } = o.chart
      logs.push({ type: detach ? 'detach' : 'profile', id: o.id })
      if (detach) return { ...o, chart: snapshot }
      const kind = snapshot.plot ? 'plot' : 'table'
      const [entry, updated] = retrieve(imageResult, kind === 'plot')
      const chart = ScienceData.chart({ ...snapshot, [kind]: entry, imageResult: updated })
      ScientificDrawing.render(chart)
      return { ...o, chart }
    })
    const next = { ...Artboards.replaceItems(d, things), sheets }
    if (detach || !logs.length) return { doc: next, logs }
    const refreshed = await refresh(next, calculate)
    return { doc: refreshed.doc, logs: logs.concat(refreshed.logs) }
  }
  // Resolve upstream transformations before any chart is updated. The caller
  // commits the returned document only after all computations have succeeded.
  // A workbook is a forest of one-input calculations with chart leaves.
  // Never run imported settings just to inspect the lineage.
  function lineage(d) {
    const sheets = d.sheets || [],
      map = new Map(sheets.map((s) => [s.id, s]))
    const children = new Map(sheets.map((s) => [s.id, []]))
    for (const entry of sheets) children.get(entry.source?.sheet)?.push(entry.id)
    const display = new Map(sheets.map((s) => [s.id, []]))
    for (const layer of Artboards.items(d)) {
      const table = layer.table
      if (table?.link)
        display.get(table.link.sheet)?.push({
          id: layer.id,
          kind: 'table',
          method: 'range',
          title: layer.layerName || table.title,
          stale: !!layer.tableError || table.link.revision !== map.get(table.link.sheet)?.revision,
        })
      if (layer.chart?.composition)
        for (const id of SeriesGraph.sources(layer.chart))
          display
            .get(id)
            ?.push({
              id: layer.id,
              kind: 'plot',
              method: 'seriesGraph',
              title: layer.layerName || layer.chart.title || 'Series graph',
              stale: !!layer.seriesError,
            })
      const link = layer.chart?.link
      if (link)
        display.get(link.sheet)?.push({
          id: layer.id,
          kind: layer.chart.table ? 'table' : 'plot',
          method: link.method,
          title: layer.layerName || layer.chart.title || link.method,
          stale: link.revision !== map.get(link.sheet)?.revision,
        })
    }
    const ancestors = new Map(),
      output = []
    for (const t of sheets) {
      let node = t,
        stale = false,
        missing = false
      const path = []
      while (node?.source) {
        const ref = node.source
        check(!path.includes(ref.sheet) && ref.sheet !== t.id, 'Circular worksheet reference.')
        path.unshift(ref.sheet)
        node = map.get(ref.sheet)
        stale ||= node?.revision !== ref.revision
        if (!node) missing = true
      }
      if (node?.formulas) stale ||= node.formulas.revision !== node.revision
      ancestors.set(t.id, { path, stale, missing })
    }
    function visit(id) {
      const t = map.get(id)
      const { path, stale, missing } = ancestors.get(id)
      const descendants = sheets.filter((s) => ancestors.get(s.id).path.includes(id)).map((s) => s.id)
      output.push({
        id,
        path,
        stale,
        missing,
        children: children.get(id),
        descendants,
        displays: display.get(id).map((v) => ({ ...v, stale: v.stale || stale })),
        kind: t.source ? 'calculation' : t.imageResult ? 'image' : 'data',
      })
      children.get(id).forEach(visit)
    }
    sheets.filter((s) => !map.has(s.source?.sheet)).forEach((t) => visit(t.id))
    return output
  }

  async function revise(d, id, patch, calculate) {
    const existing = d.sheets?.find((t) => t.id === id)
    const prior = existing?.source
    check(prior, 'Select a calculated worksheet to edit its method.')
    const method = patch.method ?? prior.method
    const replace = method !== prior.method
    const source = ScienceData.binding({
      method,
      sheet: patch.sheet ?? prior.sheet,
      options: patch.options ?? (replace ? {} : prior.options),
      index: patch.index ?? (replace ? 0 : prior.index),
    })
    const sheets = d.sheets.map((t) => (t === existing ? { ...existing, source } : t))
    return refresh({ ...d, sheets }, calculate, { rebuild: [id] })
  }

  // Reuse a complete calculation chain on another worksheet. Inputs are
  // resolved by heading at each step unless the caller chooses positional mapping.
  async function repeat(d, id, other, calculate, makeId, byPosition = false) {
    const spec = lineage(d).find((v) => v.id === id)
    check(spec?.path.length && !spec.missing, 'Choose a calculation with an available source.')
    const parent = spec.path[0]
    check(other !== parent, 'Choose another input worksheet.')
    if (lineage(d).some((s) => s.id === other && s.stale))
      d = (await refresh(d, calculate, { only: [other] })).doc
    const items = new Map(d.sheets.map((s) => [s.id, s]))
    const first = items.get(other)
    check(first, 'Choose an input worksheet.')
    const names = new Set(d.sheets.map((s) => s.name))
    const path = [...spec.path.slice(1), id].map((k) => items.get(k))
    const used = new Set(items.keys())
    check(used.size + path.length <= 120, 'This chain would exceed 120 worksheets.')
    let source = first
    const created = []
    const next = []
    for (const t of path) {
      const prior = items.get(t.source.sheet)
      const { method, options, index } = t.source
      const mapping =
        options.columns ||
        prior.headers.map((_, i) => i).filter((i) => !facetColumns(prior.headers, options).includes(i))
      check(Array.isArray(mapping) && mapping.length, 'Choose valid columns in ' + t.name + '.')
      const mapInput = (i) => {
        const position = typeof i === 'string' ? prior.headers.indexOf(i) : i
        const title = prior.headers[position]
        const target = byPosition ? position : source.headers.indexOf(title)
        check(
          title != null && Number.isInteger(target) && target >= 0 && target < source.headers.length,
          t.name +
            ' needs ' +
            (byPosition ? 'column ' + (Number(position) + 1) : 'a column named “' + (title ?? i) + '”') +
            ' in ' +
            source.name +
            '.',
        )
        return target
      }
      const columns = mapping.map(mapInput)
      const config = { ...options, columns }
      if (options.facet?.by) config.facet = { ...options.facet, by: options.facet.by.map(mapInput) }
      try {
        const result = await calculate({ method, options: config, table: contents(source) })
        const key = makeId()
        check(!used.has(key), 'The new worksheet needs a unique ID.')
        used.add(key)
        const generated = fromResult(result, index, source, config, key)
        const suffix = ' · ' + first.name.slice(0, 55)
        const base = t.name.slice(0, 120 - suffix.length) + suffix
        let attempt = base,
          n = 1
        while (names.has(attempt)) {
          const end = ' ' + ++n
          attempt = base.slice(0, 120 - end.length) + end
        }
        names.add(attempt)
        generated.name = attempt
        next.push(generated)
        created.push(key)
        source = generated
      } catch (error) {
        throw Error(t.name + ' · ' + error.message)
      }
    }
    return { doc: { ...d, sheets: ScienceData.sheets([...d.sheets, ...next]) }, created }
  }
  function facetColumns(headers, options) {
    const keys = options.facet?.by
    if (!Array.isArray(keys)) return []
    return keys.map((k) => (typeof k === 'string' ? headers.indexOf(k) : k))
  }
  function linkedOptions(sheet, link) {
    const previous = link.inputHeaders,
      options = link.options || {}
    if (
      !previous ||
      !previous.length ||
      (previous.length === sheet.headers.length && previous.every((h, i) => h === sheet.headers[i]))
    )
      return options
    const columns =
      options.columns ||
      previous.map((_, i) => i).filter((i) => !facetColumns(previous, options).includes(i))
    check(Array.isArray(columns), 'Choose input columns for ' + sheet.name + '.')
    const match = (i) => {
      // Explicit column names are strict. Only positional bindings may follow
      // an in-place rename. A named measurement must never change silently.
      if (typeof i === 'string') {
        check(
          sheet.headers.includes(i),
          'The input “' + i + '” is missing in ' + sheet.name + '. Restore it or edit the calculation.',
        )
        return i
      }
      const old = previous[i]
      const to = sheet.headers.indexOf(old)
      if (to >= 0) return to
      // An in-place header rename can keep its position. A removed or
      // shifted input must never silently select an unrelated measurement.
      if (old != null && sheet.headers.length === previous.length && !previous.includes(sheet.headers[i]))
        return i
      throw Error(
        'The input “' +
          (old ?? i) +
          '” is missing in ' +
          sheet.name +
          '. Restore it or edit the calculation.',
      )
    }
    const mapped = columns.map(match)
    return {
      ...options,
      columns: mapped,
      ...(options.facet?.by ? { facet: { ...options.facet, by: options.facet.by.map(match) } } : {}),
    }
  }
  async function refresh(d, calculate, { force = false, skip = [], rebuild = [], only = null } = {}) {
    const sheets = ScienceData.sheets(d.sheets || [])
    const cache = new Map(),
      index = new Map(sheets.map((s) => [s.id, s]))
    const completed = new Set(),
      logs = [],
      skipped = new Set(skip)
    async function run(link) {
      const sheet = index.get(link.sheet)
      check(
        sheet,
        'The linked worksheet is no longer available. Save a separate copy or restore the sheet.',
      )
      const options = linkedOptions(sheet, link)
      const key = JSON.stringify([sheet.id, sheet.revision, link.method, options])
      if (!cache.has(key))
        cache.set(key, await calculate({ method: link.method, options, table: contents(sheet) }))
      return [sheet, cache.get(key), options]
    }
    async function update(t) {
      if (completed.has(t.id)) return
      completed.add(t.id)
      if (t.formulas && (force || t.formulas.revision !== t.revision)) {
        try {
          const next = await formulas(t, t.formulas.text, calculate, { refresh: !force })
          Object.assign(t, next)
          logs.push({ type: 'formulas', id: t.id })
        } catch (error) {
          throw Error(t.name + ' · ' + error.message)
        }
      }
      if (!t.source) return
      const parent = index.get(t.source.sheet)
      check(parent, 'A source sheet for ' + t.name + ' is missing.')
      await update(parent)
      if (!force && !rebuild.includes(t.id) && parent.revision === t.source.revision) return
      try {
        const [sheet, result, options] = await run(t.source)
        const generated = fromResult(result, t.source.index, sheet, options, t.id)
        if (!generated.example) delete t.example
        Object.assign(t, { ...generated, name: t.name, revision: t.revision + 1 })
        logs.push({ type: 'sheet', id: t.id })
      } catch (error) {
        throw Error(t.name + ' · ' + error.message)
      }
    }
    for (const t of sheets) if (!only || only.includes(t.id)) await update(t)
    const checked = logs.length ? ScienceData.sheets(sheets) : sheets
    if (only) {
      const updated = {
        ...Artboards.replaceItems(
          d,
          Artboards.items(d).map((o) => (o.table?.link || o.chart?.composition || o.plotGroup ? { ...o } : o)),
        ),
        sheets: checked,
      }
      if (typeof FigureTables !== 'undefined') FigureTables.refresh(updated)
      if (typeof SeriesGraph !== 'undefined') SeriesGraph.refresh(updated)
      if (typeof PlotGroups !== 'undefined') PlotGroups.refresh(updated)
      return { doc: updated, logs }
    }
    const things = []
    for (const o of Artboards.items(d)) {
      const link = o.chart?.link
      const sheet = link && index.get(link.sheet)
      if (!link || !sheet || skipped.has(o.id) || (!force && sheet.revision === link.revision)) {
        things.push(o.table?.link || o.chart?.composition || o.plotGroup ? { ...o } : o)
        continue
      }
      try {
        const [upstream, result, options] = await run(link)
        const kind = o.chart.table ? 'table' : 'plot'
        let position = link.index
        if (link.outputName) {
          // A conditional diagnostic or an optional test may disappear. Never
          // silently substitute the next result into an existing panel.
          const names = result[kind + 's'].map((v) => o.chart.table ? v.name : v.title)
          position = names.indexOf(link.outputName)
          check(position >= 0 && position === names.lastIndexOf(link.outputName),
            'Check the linked result “' + link.outputName + '”. It is missing or ambiguous after recalculation.')
        }
        const chart = ScienceData.linked(
          upstream,
          result,
          position,
          kind,
          options,
          o.chart.style,
        )
        if (link.outputName) chart.link.outputName = link.outputName
        ScientificDrawing.render(chart)
        let size = {}
        if (chart.plot?.facets && o.chart.plot?.facets) {
          const [oldW, oldH] = ScienceData.sizes(o.chart),
            [newW, newH] = ScienceData.sizes(chart)
          if (oldW * newH !== oldH * newW) {
            const h = (o.h * (oldW * newH)) / (newW * oldH)
            const constrain = Math.min(1, Math.max(o.h, o.w * 2) / h)
            size = { w: o.w * constrain, h: h * constrain }
          }
        }
        things.push({ ...o, chart, ...size })
        logs.push({ type: 'chart', id: o.id })
      } catch (error) {
        throw Error((o.chart.title || 'Linked graph') + ' · ' + error.message)
      }
    }
    const updated = { ...Artboards.replaceItems(d, things), sheets: checked }
    if (typeof FigureTables !== 'undefined') FigureTables.refresh(updated)
    if (typeof SeriesGraph !== 'undefined') SeriesGraph.refresh(updated)
    if (typeof PlotGroups !== 'undefined') PlotGroups.refresh(updated)
    return { doc: updated, logs }
  }
  return {
    imageLink,
    dependents,
    imageUpdate,
    parse,
    column,
    fromGrid,
    unique,
    hasLabels,
    delimited,
    empty,
    contents,
    asSheet,
    fromResult,
    selectColumns,
    inputWidth,
    rawColumns,
    rebind,
    formulas,
    linkedOptions,
    lineage,
    revise,
    repeat,
    refresh,
  }
})()
