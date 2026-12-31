// Delimited data stays inert. A preview never consults the system clipboard,
// evaluates expressions or sends the rows to an analysis worker.
const PasteData = (() => {
  const separators = { tab: '\t', comma: ',', semicolon: ';', pipe: '|', column: '\u0000' }
  const number = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/
  const comma = /^[+-]?(?:\d*,\d+|\d+,)(?:[eE][+-]?\d+)?$/
  const isNum = (v) => number.test(String(v).trim()) && Number.isFinite(Number(v))
  const filled = (v) => v != null && !!String(v).trim()
  const check = (v, m) => {
    if (!v) throw Error(m)
  }
  const address = (v) => /^([A-Z]|[A-C][A-Z])0*([1-9]\d?|1\d\d|200)$/i.test(String(v).trim())
  const rowName = (v) => /^([A-Z]|[A-C][A-Z])$/i.test(String(v).trim())
  function sniff(raw) {
    // Count consistently placed separators outside quotes across several records.
    const text = raw.slice(0, 65536).replace(/\r\n?/g, '\n')
    let quoted = false
    const lines = [{}]
    for (let i = 0; i < text.length && lines.length <= 24; i++) {
      const c = text[i]
      if (c === '"') {
        if (quoted && text[i + 1] === '"') i++
        else quoted = !quoted
      } else if (!quoted) {
        if (c === '\n') lines.push({})
        else if ('\t,;|'.includes(c)) lines.at(-1)[c] = (lines.at(-1)[c] || 0) + 1
      }
    }
    let best = 'column',
      score = 0
    for (const name of ['tab', 'semicolon', 'pipe', 'comma']) {
      const counts = new Map()
      let total = 0,
        mode = 0
      for (const l of lines) {
        const n = l[separators[name]]
        if (!n) continue
        total++
        counts.set(n, (counts.get(n) || 0) + 1)
        mode = Math.max(mode, counts.get(n))
      }
      if (!total) continue
      const value = name === 'tab' ? 5000 : total * 2 + mode * 3
      if (value > score) {
        best = name
        score = value
      }
    }
    return best
  }
  function likely(raw) {
    const text = raw.slice(0, 65536).trimEnd()
    if (raw.includes('\t')) return true
    if (!/[\n\r]/.test(text)) return false
    const lines = text
        .split(/\r\n?|\n/)
        .filter((s) => s.trim())
        .slice(0, 24),
      sep = sniff(text)
    if (lines.length < 2) return false
    if (sep === 'column') return lines.slice(1).every((s) => isNum(s))
    if (lines.slice(0, 2).some((s) => !s.includes(separators[sep]))) return false
    if (sep === 'pipe' || sep === 'semicolon') return true
    return lines.slice(1).some((l) => l.split(',').some((v) => isNum(v.replace(/^"|"$/g, ''))))
  }
  function suggestions(t, p) {
    const { headers, rows } = t,
      result = [],
      n = rows.length
    const columns = p.fields
      .filter((f) => f.kind === 'numeric' && rows.every((r) => !filled(r[f.column]) || isNum(r[f.column])))
      .map((f) => f.column)
    const labels = p.fields.filter((f) => f.kind === 'text').map((f) => f.column)
    const offer = (method, title, why, columns, options = {}) =>
      result.push({ method, title, why, options: { columns, ...options } })
    if (!n) return result
    const locations = labels.find(
      (j) =>
        rows.every((r) => address(r[j])) &&
        (/\b(well|wells|plate|address|position|location)\b/i.test(headers[j]) ||
          (/^[A-Z]{1,2}$/.test(headers[j]) && rows.every((r) => /^[A-P]\d/i.test(String(r[j]).trim()))) ||
          (new Set(rows.map((r) => String(r[j]).replace(/\d/g, '').trim().toUpperCase())).size > 1 &&
            !/\b(visit|sample|subject|patient|id)\b/i.test(headers[j]))),
    )
    const tag = labels.find((j) => !p.fields[j].missing),
      i = tag ?? 0
    const distinct = (j) => new Set(rows.map((r) => String(r[j] ?? '').trim())).size
    const complete = (cols) => rows.some((r) => cols.every((j) => filled(r[j])))
    if (locations != null) {
      const choice = columns[0] ?? labels.find((c) => c !== locations)
      if (
        choice != null &&
        (columns.length > 0 || distinct(choice) <= 32) &&
        new Set(
          rows.map((r) =>
            String(r[locations])
              .trim()
              .toUpperCase()
              .replace(/^([A-Z]+)0+/, '$1'),
          ),
        ).size === n
      )
        offer('plate_map', 'Plate map', 'Well addresses and ' + headers[choice], [locations, choice], {
          mapValues: columns.length ? 'number' : 'category',
        })
    }
    if (
      tag != null &&
      rows.every((r) => rowName(r[i])) &&
      distinct(i) === n &&
      columns.length &&
      columns.length <= 200 &&
      columns.every((j) => /^\d+$/.test(headers[j]) && +headers[j] >= 1 && +headers[j] <= 200)
    )
      offer('plate_grid', 'Plate grid', 'Row letters and numbered columns', [i, ...columns])
    if (labels.length >= 2 && columns.length) {
      const [a, b] = labels,
        set = new Set()
      for (const row of rows)
        if (filled(row[a]) && filled(row[b]))
          set.add(JSON.stringify([String(row[a]).trim(), String(row[b]).trim()]))
      if (set.size === n && distinct(a) * distinct(b) <= 10000 && distinct(a) <= 100 && distinct(b) <= 100)
        offer('factor_map', 'Category heatmap', headers[a] + ' × ' + headers[b], [a, b, columns[0]])
    }
    if (tag != null && columns.length) {
      const count = distinct(i),
        group = [i, ...columns.slice(0, 31)]
      if (count < n && count <= 32 && n >= 3 && n <= 42000) {
        if (count > 1 && columns.length > 1 && complete([i, columns[0], columns[1]]))
          offer(
            'replicates_long',
            'Grouped XY',
            'Mean by ' + headers[i] + ' at each ' + headers[columns[0]],
            [columns[0], i, columns[1]],
            { error: 'none', showData: true },
          )
        const y = columns[columns.length === 2 ? 1 : 0]
        offer('long_groups', 'Grouped points', headers[y] + ' by ' + headers[i], [i, y], {
          scatterSummary: 'points',
        })
      }
      if (count === n && n <= 160 && complete(group))
        offer('bars', 'Category bars', 'One bar group per ' + headers[i], group)
      if (
        count === n &&
        n >= 2 &&
        n <= 200 &&
        columns.length >= 2 &&
        columns.length <= 120 &&
        complete([i, ...columns])
      )
        offer('heatmap', 'Heatmap', 'Labeled rows with numeric columns', [i, ...columns])
    }
    if (columns.length >= 2 && n >= 2 && complete(columns.slice(0, 2))) {
      const x = columns[0],
        vs = columns.slice(0, 32)
      const sorted = rows.every((r, k) => filled(r[x]) && (!k || +rows[k - 1][x] < +r[x]))
      offer('xy', sorted ? 'Lines & points' : 'Scatter plot', headers[x] + ' on the horizontal axis', vs, {
        mark: sorted ? 'linepoints' : 'points',
      })
    }
    if (columns.length && n > 1) {
      const vs = columns.filter((j) => p.fields[j].present >= 2).slice(0, 32)
      if (vs.length && n <= 10000) offer('dotplot', 'Individual points', 'One group per numeric column', vs)
      if (p.fields[columns[0]].present >= 4)
        offer('hist', 'Histogram', 'Distribution of ' + headers[columns[0]], [columns[0]])
    }
    if (columns.length) offer('describe', 'Summary statistics', 'Summarize numeric columns', columns)
    return result
  }
  function read({ text, delimiter = 'auto', decimal = 'auto', header = 'auto', name = 'Pasted data' }) {
    check(
      typeof text === 'string' && text.trim() && text.length <= 16000000 && !text.includes('\u0000'),
      'Paste text with at least one value, up to 16 million characters.',
    )
    check(
      typeof name === 'string' && name.trim() && name.length <= 120,
      'Name the worksheet in 1 to 120 characters.',
    )
    check(
      header === 'auto' || typeof header === 'boolean',
      'Choose whether the first row contains column names.',
    )
    check(delimiter === 'auto' || Object.hasOwn(separators, delimiter), 'Choose a separator.')
    check(['auto', 'point', 'comma'].includes(decimal), 'Choose a decimal mark.')
    if (delimiter === 'auto') delimiter = sniff(text)
    const data = Worksheets.parse(text, separators[delimiter]),
      notes = []
    if (decimal === 'auto') {
      // An ambiguous 1,234 remains literal until the user chooses the decimal mark.
      const values = data
        .slice(0, 200)
        .flat()
        .map((x) => x.trim())
      const mixed = values.some((v) => v.includes('.') && isNum(v))
      const matches = values.filter((v) => comma.test(v))
      decimal =
        !mixed && matches.some((v) => !/^[-+]?\d{1,3},\d{3}$/.test(v)) && delimiter !== 'comma'
          ? 'comma'
          : 'point'
      if (matches.length && decimal === 'point')
        notes.push('Some values contain commas. Check the decimal mark before graphing.')
    }
    const normalized = (v) => (decimal === 'comma' && comma.test(v.trim()) ? v.trim().replace(',', '.') : v)
    const sample = data.slice(0, 8).map((r) => r.map(normalized))
    if (header === 'auto')
      header =
        Worksheets.hasLabels(sample) ||
        (sample.length > 1 &&
          sample[0].some(
            (v, j) =>
              filled(v) &&
              !isNum(v) &&
              !comma.test(v.trim()) &&
              (sample.slice(1).every((r) => comma.test(String(r[j] ?? '').trim())) ||
                (/^(?:well|address|position)$/i.test(v.trim()) &&
                  sample.slice(1).every((r) => address(r[j])))),
          )) ||
        (sample.length > 1 &&
          sample[0].length > 1 &&
          sample[0].slice(1).every(isNum) &&
          (!filled(sample[0][0]) || /^(row|well|plate)$/i.test(sample[0][0].trim())) &&
          sample.slice(1).every((r) => rowName(r[0])))
    check(!header || data.length > 1, 'Include data below the headers, or turn off “First row has names”.')
    const t = Worksheets.fromGrid(data, header)
    t.name = name.trim()
    const height = data.length,
      w = t.headers.length
    if (data.some((r) => r.length !== w))
      notes.push('Rows of different lengths are padded with empty cells.')
    if (header && t.headers.some((s, j) => s !== String(data[0][j] ?? '').trim()))
      notes.push('Blank, duplicate or long column names were adjusted.')
    let converted = 0,
      characters = header ? t.headers.join('').length : 0
    for (const row of t.rows)
      for (const [j, x] of row.entries())
        if (x != null) {
          const v = normalized(x)
          if (v !== x) converted++
          row[j] = v
          characters += v.length
        }
    if (converted)
      notes.push('Converted ' + converted + ' decimal comma' + (converted === 1 ? '' : 's') + ' to points.')
    const p = AnalysisGuide.profile(t)
    const limit = FigureTables.max
    const fits =
      height <= limit.rows &&
      w <= limit.columns &&
      height * w <= limit.cells &&
      characters <= limit.characters &&
      data.every((row) => row.every((v) => v.length <= 4000))
    return {
      table: t,
      profile: p,
      delimiter,
      decimal,
      header,
      notes,
      canPlace: fits,
      suggestions: suggestions(t, p),
    }
  }
  function preview(input) {
    const { table, ...info } = read(input)
    return {
      ...info,
      headers: table.headers,
      rows: table.rows
        .slice(0, 10)
        .map((row) => row.map((v) => (typeof v === 'string' ? v.slice(0, 128) : v))),
      truncated:
        table.rows.length > 10 || table.rows.slice(0, 10).some((row) => row.some((v) => v?.length > 128)),
      next: 'Use edit_figure with op paste, the same text and options, mode worksheet or table, and a fresh sheet ID. Use analyze_figure with that sheet and a suggested method and options. Check column roles and missing values before placing a graph.',
    }
  }
  return { read, preview, likely, sniff, suggestions }
})()
