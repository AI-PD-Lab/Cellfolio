// Input binding shared by the chat panel and the read-only project assistant.
// Use exact worksheet names, heading text or explicit column letters. Never put
// data values in a prompt. Ambiguous assignments require a choice.
const AssistantData = (() => {
  const clean = (value) =>
    String(value ?? '')
      .trim()
      .replace(/^["“‘](.+)["”’]$/, '$1')
      .trim()
  const normalize = (s) => clean(s).normalize('NFKC').toLowerCase().replace(/\s+/g, ' ')
  const general =
    /^(?:(?:my|this|that|the|these|those|active|current|selected|first|two|three|all|both|numeric)\s+)*(?:data|results?|measurements|values?|worksheet|sheet|table|selection|columns?|samples?|groups?)$/i
  const rel = /\s+(?:versus|vs\.?|against|on)\s+/i
  const unquote = (s) => s.replace(/"[^"]*"|“[^”]*”|‘[^’]*’/g, (match) => '_'.repeat(match.length))
  const methodWord =
    /\b(?:data:[a-z_\d]+|(?:circular|directional|axial) mean|mean direction|histograms?|raincloud|boxplot|scatterplot|heat ?map|biplot|violin|barplot|plots?|chart|graph|dots?|curve|(?:t[- ]?)?tests?|anova|manova|ancova|regression|correlation|statistics|analysis|pca|roc|wilcoxon|mann[-– ]whitney|distribution|summary|confidence intervals?|model)\b/i
  function parse(input) {
    const raw = String(input ?? '')
      .trim()
      .slice(0, 1600)
      .replace(/[.?!]+\s*$/, '')
    let subject = raw,
      fields = '',
      sheetName = '',
      reversed = false
    const histogram =
      /\bhistograms?\b/i.test(unquote(subject)) &&
      unquote(subject).match(/\s+(?:with|using|in|into) (\d{1,5}|automatic) (?:equal )?bins?$/i)
    if (histogram) subject = subject.slice(0, histogram.index)
    const sheet = unquote(subject).match(
      /\s+(?:on|in|from|using)\s+(?:(?:the|my)\s+)?(?:worksheet|sheet)\s+(?:(?:named|called)\s+)?/i,
    )
    if (sheet) {
      const tail = subject.slice(sheet.index + sheet[0].length).trim()
      const split = unquote(tail).search(/\s+(?:using|for|with|on)\s+(?:(?:the|these) )?(?:columns?\s+)?/i)
      sheetName = clean(split === -1 ? tail : tail.slice(0, split))
      if (sheetName) subject = subject.slice(0, sheet.index) + (split < 0 ? '' : tail.slice(split))
    }
    const compare = subject.match(/^(?:please\s+)?compare\s+(.+?)\s+(?:with|using|via)\s+((?:an? )?.+)$/i)
    const simple = subject.match(
      /^(?:please\s+)?(?:plot|graph|chart|draw)\s+(.+?)(?:\s+as\s+(?:an?\s+)?(.+))?$/i,
    )
    const analysis = subject.match(
      /^(?:please\s+)?analy[sz]e\s+(.+?)\s+(?:with|using|via)\s+((?:an? )?(?:(?:rayleigh|kuiper)(?:'s)? test|(?:circular|axial) statistics))$/i,
    )
    if (analysis) {
      subject = 'Run ' + analysis[2]
      fields = analysis[1]
    } else if (compare && methodWord.test(compare[2])) {
      subject = 'Run ' + compare[2]
      fields = compare[1]
    } else if (
      simple &&
      !methodWord.test(unquote(simple[1])) &&
      (rel.test(unquote(simple[1])) || simple[2])
    ) {
      subject = 'Plot ' + (simple[2] || 'a scatter plot')
      fields = simple[1]
    } else {
      const separators = [...unquote(subject).matchAll(/\s+(?:using|of|for|from|on|with)\s+/gi)]
      for (const token of separators) {
        const first = subject.slice(0, token.index).trim(),
          last = subject.slice(token.index + token[0].length).trim()
        if (!last || !methodWord.test(first) || /^(?:plot|graph|chart)$/i.test(first)) continue
        if (
          /(?:analysis|test|coefficient|standard error)$/i.test(first) &&
          /^of$/i.test(token[0].trim()) &&
          /^(?:variance|covariance|normality|fit|proportions?|the mean|variation)\b/i.test(last)
        )
          continue
        if (
          /^(?:individual (?:points|values)|shared bins|(?:error|confidence) (?:bars|bands|intervals))\b/i.test(
            last,
          )
        )
          continue
        if (!general.test(last)) fields = last
        subject = first
        break
      }
    }
    const relation = rel.exec(unquote(fields))
    if (relation && /\b(?:scatter|scatterplot|line|xy|linear regression)\b/i.test(subject)) reversed = true
    return {
      subject,
      fields,
      sheetName,
      reversed,
      ...(histogram ? { bins: Number(histogram[1]) || 0 } : {}),
    }
  }
  function lookup(sheets, parsed) {
    if (!parsed.sheetName) return null
    const hits = sheets.filter((t) => normalize(t.name) === normalize(parsed.sheetName))
    return hits.length === 1 ? hits[0] : null
  }
  function requested(sheet, parsed) {
    if (!parsed.fields) return null
    const names = sheet.headers.map(normalize)
    const resolve = (str, letter = false) => {
      const prefix = /^(?:the\s+)?columns?\s+/i
      const value = clean(str.trim().replace(prefix, ''))
      const quoted = /^["“‘]/.test(str.trim().replace(prefix, ''))
      if (!quoted && (letter || prefix.test(str.trim())) && /^[a-z]{1,3}$/i.test(value)) {
        const pos = names.findIndex((_, i) => Worksheets.column(i) === value.toUpperCase())
        if (pos !== -1) return pos
      }
      const hits = names.map((h, i) => (h === normalize(value) ? i : -1)).filter((i) => i >= 0)
      return hits.length === 1 ? hits[0] : -1
    }
    const fields = parsed.fields.trim()
    const direct = resolve(fields)
    if (direct >= 0) return [direct]
    const letter = /^(?:the\s+)?columns?\s+/i.test(fields)
    const parts = []
    let cursor = 0
    // Do not split headings such as "Area, total" or "Dose and time".
    const blanked = fields.replace(/"[^"]*"|“[^”]*”|‘[^’]*’/g, (match) => '_'.repeat(match.length))
    for (const token of blanked.matchAll(
      /\s*[,;&+]\s*(?:and\s+)?|\s+(?:and|versus|vs\.?|against|on)\s+/gi,
    )) {
      parts.push(fields.slice(cursor, token.index))
      cursor = token.index + token[0].length
    }
    parts.push(fields.slice(cursor))
    const cols = parts.map((part) => resolve(part, letter))
    if (cols.some((i) => i < 0) || new Set(cols).size !== cols.length) return []
    return parsed.reversed && cols.length === 2 ? cols.reverse() : cols
  }
  function defaults(catalog, method, options) {
    const setup = {}
    for (const key of method.controls || []) {
      const field = catalog.controls?.[key]
      if (field?.default != null) setup[key] = field.default
    }
    return { ...setup, ...options }
  }
  function plan(catalog, id, sheet, parsed, options = {}, manual) {
    const method = catalog.methods.find((row) => row.id === id)
    if (!method || !sheet) throw Error('Choose a method and a worksheet.')
    const settings = defaults(catalog, method, options)
    const max = Math.min(sheet.headers.length, VariableUI.limit(method, settings))
    const explicit = manual !== undefined ? manual : requested(sheet, parsed)
    const picked = explicit !== null
    const cols = picked
      ? explicit.slice()
      : VariableUI.fit(
          method,
          settings,
          Worksheets.selectColumns(sheet.headers, method, undefined, sheet.rows),
        )
    const valid =
      cols.length >= method.min &&
      cols.length <= max &&
      new Set(cols).size === cols.length &&
      cols.every((i) => Number.isSafeInteger(i) && i >= 0 && i < sheet.headers.length)
    let issue = ''
    if (
      id === 'hist' &&
      settings.bins != null &&
      (!Number.isInteger(settings.bins) || settings.bins < 0 || settings.bins > 500)
    )
      issue = 'Use 1 to 500 bins, or 0 for automatic bins.'
    else if (method.settingsOnly) issue = 'Review the design and settings in Data Lab.'
    else if (!Worksheets.contents(sheet).rows.length) issue = 'This worksheet has no observations.'
    else if (max < method.min) issue = 'Choose a worksheet with at least ' + method.min + ' columns.'
    else if (!valid)
      issue =
        explicit?.length === 0 && manual === undefined
          ? 'I couldn’t match those headings. Choose the columns below.'
          : method.min === max
            ? 'Choose ' + max + (max === 1 ? ' column.' : ' distinct columns.')
            : 'Choose ' + method.min + ' to ' + max + ' distinct columns.'
    const chosen = valid
      ? cols
      : manual === undefined
        ? []
        : cols.filter((i) => i >= 0 && i < sheet.headers.length)
    const slots = VariableUI.slots(method, settings, chosen, sheet.headers.length)
    const columns = chosen.map((i, k) => ({
      index: i,
      heading: sheet.headers[i],
      role: slots.find((slot) => slot.has && slot.index === k)?.name || 'Column ' + (k + 1),
    }))
    return {
      id,
      sheet: sheet.id,
      revision: sheet.revision,
      rows: Worksheets.contents(sheet).rows.length,
      min: method.min,
      max,
      columns,
      slots,
      options: { ...options, columns: chosen },
      issue,
      explicit: picked,
    }
  }
  function outputs(answer, kind) {
    const items = []
    for (const [type, rows] of [
      ['plot', answer.plots],
      ['table', answer.tables],
    ]) {
      for (const [index, data] of rows.entries()) {
        const title = type === 'plot' ? data.title : data.name
        items.push({
          kind: type,
          index,
          title: title || (type === 'plot' ? 'Graph ' : 'Table ') + (index + 1),
        })
      }
    }
    const firstTable =
      items.find((r) => r.kind === 'table' && normalize(r.title) === normalize(answer.title)) ||
      items.find((r) => r.kind === 'table')
    const first = (kind === 'stats' ? firstTable : null) || items[0]
    return { items, first, firstTable }
  }
  function excerpt(table, height = 6, width = 12) {
    return {
      name: table.name,
      rows: table.rows.length,
      columns: table.headers.length,
      headers: table.headers.slice(0, width),
      values: table.rows
        .slice(0, height)
        .map((row) =>
          row
            .slice(0, width)
            .map((v) => (typeof v === 'string' && v.length > 180 ? v.slice(0, 179) + '…' : v)),
        ),
    }
  }
  return Object.freeze({ parse, lookup, requested, plan, outputs, excerpt })
})()
