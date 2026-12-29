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
      return JSON.stringify(values.rows) === JSON.stringify(t.rows)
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
      const link = layer.chart?.link
      if (link)
        display
          .get(link.sheet)
          ?.push({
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
      const mapping = options.columns || prior.headers.map((_, i) => i)
      check(Array.isArray(mapping) && mapping.length, 'Choose valid columns in ' + t.name + '.')
      const columns = mapping.map((i) => {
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
      })
      const config = { ...options, columns }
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
      const key = JSON.stringify([sheet.id, sheet.revision, link.method, link.options])
      if (!cache.has(key))
        cache.set(
          key,
          await calculate({ method: link.method, options: link.options, table: contents(sheet) }),
        )
      return [sheet, cache.get(key)]
    }
    async function update(t) {
      if (completed.has(t.id)) return
      completed.add(t.id)
      if (!t.source) return
      const parent = index.get(t.source.sheet)
      check(parent, 'A source sheet for ' + t.name + ' is missing.')
      await update(parent)
      if (!force && !rebuild.includes(t.id) && parent.revision === t.source.revision) return
      try {
        const [sheet, result] = await run(t.source)
        const generated = fromResult(result, t.source.index, sheet, t.source.options, t.id)
        if (!generated.example) delete t.example
        Object.assign(t, { ...generated, name: t.name, revision: t.revision + 1 })
        logs.push({ type: 'sheet', id: t.id })
      } catch (error) {
        throw Error(t.name + ' · ' + error.message)
      }
    }
    for (const t of sheets) if (!only || only.includes(t.id)) await update(t)
    const checked = logs.length ? ScienceData.sheets(sheets) : sheets
    if (only) return { doc: { ...d, sheets: checked }, logs }
    const things = []
    for (const o of Artboards.items(d)) {
      const link = o.chart?.link
      const sheet = link && index.get(link.sheet)
      if (!link || !sheet || skipped.has(o.id) || (!force && sheet.revision === link.revision)) {
        things.push(o)
        continue
      }
      try {
        const [upstream, result] = await run(link)
        const chart = ScienceData.linked(
          upstream,
          result,
          link.index,
          o.chart.table ? 'table' : 'plot',
          link.options,
          o.chart.style,
        )
        ScientificDrawing.render(chart)
        things.push({ ...o, chart })
        logs.push({ type: 'chart', id: o.id })
      } catch (error) {
        throw Error((o.chart.title || 'Linked graph') + ' · ' + error.message)
      }
    }
    return { doc: { ...Artboards.replaceItems(d, things), sheets: checked }, logs }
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
    lineage,
    revise,
    repeat,
    refresh,
  }
})()
