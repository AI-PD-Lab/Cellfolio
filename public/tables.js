// An illustration table is a first-class figure layer. Its grid is also a
// portable snapshot, so a lost worksheet never silently erases published text.
const FigureTables = (() => {
  const max = { rows: 120, columns: 40, cells: 2400, characters: 160000, merges: 512, rules: 24 }
  const check = (v, m = 'Check the table settings.') => {
    if (!v) throw Error(m)
  }
  const own = (o, k) => Object.hasOwn(o, k)
  const record = (o) => o && typeof o === 'object' && !Array.isArray(o)
  const fields = (o, keys) => {
    check(record(o) && Object.keys(o).every((k) => keys.includes(k)), 'Choose only supported table fields.')
  }
  const integer = (n, a, b, title = 'position') => {
    check(
      Number.isInteger(n) && n >= a && n <= b,
      'Choose a ' + title + ' between ' + a + ' and ' + b + '.',
    )
    return n
  }
  const num = (n, a, b, label) => {
    check(Number.isFinite(n) && n >= a && n <= b, 'Choose ' + label + ' between ' + a + ' and ' + b + '.')
    return n
  }
  const bool = (v) => {
    check(typeof v === 'boolean', 'Choose whether to use the table option.')
    return v
  }
  const str = (s, size = 100) => {
    check(
      typeof s === 'string' && s.length <= size && !/[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(s),
      'Use plain text of up to ' + size + ' characters.',
    )
    return s
  }
  const hex = (v) => {
    check(typeof v === 'string' && /^#[a-f\d]{6}$/i.test(v), 'Choose a six-digit hex color.')
    return v
  }
  const paint = (v) => (v === 'none' ? v : hex(v))
  const one = (v, a) => {
    check(a.includes(v), 'Choose one of ' + a.join(', ') + '.')
    return v
  }
  const lookup = (i, k) => (i?.get ? i.get(k) : own(i || {}, k) ? i[k] : null)
  const numeric = (v) => {
    if (v == null || v === '' || typeof v === 'boolean') return null
    if (typeof v === 'string' && !/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(v.trim()))
      return null
    const x = Number(v)
    return Number.isFinite(x) ? x : null
  }
  const cellValue = (x) => {
    if (x == null) return null
    if (typeof x === 'string') return str(x, 4000).replace(/\r\n?/g, '\n')
    check(Number.isFinite(x) || typeof x === 'boolean', 'Enter numbers or plain text in each cell.')
    return x
  }
  const col = Worksheets.column
  const address = (r, c) => col(c) + (r + 1)
  function coordinate(k) {
    const m = typeof k === 'string' && /^([A-Za-z]{1,3})([1-9]\d{0,6})$/.exec(k)
    check(m, 'Use a cell address such as B2.')
    return [+m[2] - 1, [...m[1].toUpperCase()].reduce((v, z) => v * 26 + z.charCodeAt(0) - 64, 0) - 1]
  }
  function range(v, h = max.rows, w = max.columns) {
    if (typeof v === 'string') {
      const p = v.split(':')
      check(p.length <= 2, 'Use an address such as A2 or B2:D5.')
      v = p.flatMap(coordinate)
    }
    check(Array.isArray(v) && [2, 4].includes(v.length), 'Choose one cell or a rectangular range.')
    const [r, c, b = r, d = c] = v
    for (const n of [r, b]) integer(n, 0, h - 1, 'row index')
    for (const n of [c, d]) integer(n, 0, w - 1, 'column index')
    return [Math.min(r, b), Math.min(c, d), Math.max(r, b), Math.max(c, d)]
  }
  const label = ([r, c, b = r, d = c]) => address(r, c) + (r === b && c === d ? '' : ':' + address(b, d))
  const inside = ([a, b, c, d], r, j) => r >= a && r <= c && j >= b && j <= d
  const intersects = (v, w) => v[2] >= w[0] && v[0] <= w[2] && v[3] >= w[1] && v[1] <= w[3]
  const all = (t) => [0, 0, t.rows.length - 1, t.rows[0].length - 1]
  const rect = (t, v) => range(v, t.rows.length, t.rows[0].length)
  const each = ([r, c, b, d], fn) => {
    for (let i = r; i <= b; i++) for (let j = c; j <= d; j++) fn(i, j, address(i, j))
  }
  const themes = {
    journal: [
      'Journal',
      '#ffffff',
      '#17253a',
      '#ffffff',
      '#ffffff',
      '#17253a',
      '#243750',
      '#456a9c',
      'journal',
    ],
    cloud: ['Cloud', '#ffffff', '#233656', '#eff3f9', '#e7edf7', '#233656', '#b4c3d6', '#365898', 'rows'],
    lagoon: ['Lagoon', '#ffffff', '#16333a', '#eff8f6', '#147a78', '#ffffff', '#9cc7c3', '#108a86', 'rows'],
    indigo: ['Indigo', '#ffffff', '#2e2850', '#f5f3fc', '#6250b9', '#ffffff', '#c6bfe6', '#7253c7', 'grid'],
    ocean: ['Ocean', '#ffffff', '#182f49', '#edf6fc', '#244873', '#ffffff', '#aecde1', '#398bc4', 'grid'],
    sage: ['Sage', '#ffffff', '#202d24', '#eef4e9', '#d5e6ca', '#243c2b', '#a1b695', '#577e48', 'rows'],
    amber: ['Amber', '#fffdf9', '#392a1e', '#fff4df', '#ffd584', '#462812', '#d8b27f', '#b66535', 'rows'],
    coral: ['Coral', '#ffffff', '#412733', '#fff2ef', '#b14454', '#ffffff', '#eca999', '#c65d42', 'rows'],
    mono: [
      'Monochrome',
      '#ffffff',
      '#161616',
      '#eeeeee',
      '#252525',
      '#ffffff',
      '#aaaaaa',
      '#454545',
      'grid',
    ],
    plain: ['Borderless', 'none', '#283650', 'none', 'none', '#111d38', '#bcc3d1', '#3461a4', 'none'],
  }
  const colors = ['paper', 'ink', 'stripe', 'heading', 'headingInk', 'line', 'accent']
  const theme = (name) => {
    check(typeof name === 'string' && own(themes, name), 'Choose a table theme.')
    const v = themes[name]
    return { theme: name, ...Object.fromEntries(colors.map((k, i) => [k, v[i + 1]])), lines: v[8] }
  }
  const fonts = ['inter', 'sans', 'serif', 'mono']
  const lineTypes = ['journal', 'grid', 'rows', 'columns', 'none']
  const formats = [
    'auto',
    'number',
    'integer',
    'percent',
    'scientific',
    'significant',
    'pvalue',
    'thousands',
    'plus',
    'text',
  ]
  const alignments = ['auto', 'start', 'middle', 'end']
  const rules = ['heat', 'bar', 'above', 'below', 'between', 'equal', 'missing', 'text', 'duplicate']
  const sides = ['top', 'right', 'bottom', 'left']
  const defaults = {
    ...theme('journal'),
    title: 'Table',
    head: 1,
    stub: 0,
    foot: 0,
    weight: 1,
    frame: 0,
    fs: 16,
    pad: 8,
    font: 'inter',
    fit: true,
    band: true,
  }
  const dimensions = (t) => [t.widths.reduce((x, y) => x + y, 0), t.heights.reduce((x, y) => x + y, 0)]
  function shape(h, w) {
    integer(h, 1, max.rows, 'row count')
    integer(w, 1, max.columns, 'column count')
    check(h * w <= max.cells, 'Choose at most ' + max.cells + ' cells per table.')
  }
  function matrix(rows) {
    check(Array.isArray(rows) && Array.isArray(rows[0]), 'Supply rows as an array of arrays.')
    const n = rows[0].length
    shape(rows.length, n)
    let count = 0
    return rows.map((v) => {
      check(Array.isArray(v) && v.length === n, 'Give every row the same number of columns.')
      return v.map((x) => {
        const y = cellValue(x)
        count += String(y ?? '').length
        check(count <= max.characters, 'Use at most ' + max.characters + ' characters in the table.')
        return y
      })
    })
  }
  const blank = (h, w) => {
    shape(h, w)
    return Array.from({ length: h }, () => Array(w).fill(null))
  }
  const fromPaste = (text) => {
    const data = Worksheets.parse(str(text, 800000)).slice()
    const n = data.reduce((v, r) => Math.max(v, r.length), 0)
    shape(data.length, n)
    return data.map((r) => r.concat(Array(n - r.length).fill(null)))
  }
  function border(v) {
    fields(v, ['width', 'color', 'dash'])
    return {
      width: num(v.width ?? 1, 0, 20, 'stroke weight'),
      color: hex(v.color ?? '#445168'),
      dash: one(v.dash ?? 'solid', ['solid', 'dash', 'dot']),
    }
  }
  const cellStyleFields =
    'fill ink bold italic underline align vertical font fs pad fit format digits prefix suffix icon iconSize iconsOnly iconAlign top right bottom left'.split(
      ' ',
    )
  function cellStyle(v, index) {
    fields(v, cellStyleFields)
    const z = {}
    for (const [k, x] of Object.entries(v)) {
      if (sides.includes(k)) z[k] = border(x)
      else if (k === 'fill') z[k] = paint(x)
      else if (k === 'ink') z[k] = hex(x)
      else if (k === 'align') z[k] = one(x, alignments)
      else if (k === 'vertical') z[k] = one(x, ['top', 'middle', 'bottom'])
      else if (k === 'font') z[k] = one(x, fonts)
      else if (k === 'format') z[k] = one(x, formats)
      else if (k === 'digits') z[k] = integer(x, 0, 12, 'precision')
      else if (k === 'fs') z[k] = num(x, 3, 200, 'font size')
      else if (k === 'pad') z[k] = num(x, 0, 200, 'inset')
      else if (k === 'iconSize') z[k] = num(x, 8, 400, 'icon size')
      else if (k === 'iconAlign') z[k] = one(x, ['start', 'end'])
      else if (k === 'icon') {
        str(x, 180)
        check(lookup(index, x), 'Choose an icon in the Cellfolio library.')
        z[k] = x
      } else if (k === 'prefix' || k === 'suffix') z[k] = str(x, 60)
      else z[k] = bool(x)
    }
    return z
  }
  function rule(t, v) {
    fields(v, [
      'mode',
      'range',
      'low',
      'mid',
      'high',
      'color',
      'ink',
      'min',
      'max',
      'target',
      'bold',
      'barsOnly',
    ])
    const mode = one(v.mode, rules)
    const z = { mode, range: rect(t, v.range) }
    for (const k of ['low', 'mid', 'high', 'color', 'ink']) if (v[k] != null) z[k] = hex(v[k])
    for (const k of ['min', 'max']) if (v[k] != null) z[k] = num(v[k], -1e150, 1e150, k)
    for (const k of ['bold', 'barsOnly']) if (v[k] != null) z[k] = bool(v[k])
    if (mode === 'between' || (['heat', 'bar'].includes(mode) && z.min != null && z.max != null))
      check(z.max > z.min, 'Choose a maximum greater than the minimum.')
    if (['above', 'below'].includes(mode)) z.target = num(v.target, -1e150, 1e150, 'threshold')
    if (['equal', 'text'].includes(mode)) z.target = str(String(v.target ?? ''), 500)
    return z
  }
  const lookupSheet = (d, id) => (d?.sheets || []).find((t) => t.id === id)
  function linkFields(v) {
    fields(v, ['sheet', 'range', 'revision'])
    check(typeof v.sheet === 'string' && /^[\w-]{1,100}$/.test(v.sheet), 'Choose the worksheet ID.')
    const area = range(v.range, 100001, 256)
    shape(area[2] - area[0] + 1, area[3] - area[1] + 1)
    return { sheet: v.sheet, range: area, revision: integer(v.revision ?? 1, 0, 1e9, 'revision') }
  }
  function read(d, options) {
    fields(options, ['sheet', 'range', 'revision'])
    const t = lookupSheet(d, options.sheet)
    check(t, 'This worksheet is no longer available. Relink the table or use its saved values.')
    const [r, c, b, j] = range(
      options.range ?? [0, 0, t.rows.length, t.headers.length - 1],
      t.rows.length + 1,
      t.headers.length,
    )
    shape(b - r + 1, j - c + 1)
    const rows = []
    for (let i = r; i <= b; i++) rows.push((i === 0 ? t.headers : t.rows[i - 1]).slice(c, j + 1))
    return { rows: matrix(rows), link: { sheet: t.id, range: [r, c, b, j], revision: t.revision || 1 } }
  }
  function sizes(x, n, a) {
    if (x == null) return Array(n).fill(a)
    check(Array.isArray(x) && x.length === n, 'Provide a size for every row or column.')
    return x.map((v) => num(v, 4, 5000, 'row height or column width'))
  }
  const allowed = [
    ...Object.keys(defaults),
    'rows',
    'widths',
    'heights',
    'styles',
    'rules',
    'merges',
    'link',
  ]
  function validate(item, index) {
    fields(item, allowed)
    const v = { ...defaults, ...theme(item.theme ?? defaults.theme), ...item }
    const rows = matrix(v.rows),
      h = rows.length,
      w = rows[0].length
    const t = {
      rows,
      title: str(v.title),
      theme: v.theme,
      head: integer(v.head, 0, h, 'header count'),
      foot: integer(v.foot, 0, h - v.head, 'footer count'),
      stub: integer(v.stub, 0, w, 'label column count'),
      lines: one(v.lines, lineTypes),
      weight: num(v.weight, 0, 20, 'line weight'),
      frame: num(v.frame, 0, 20, 'border width'),
      fs: num(v.fs, 3, 200, 'font size'),
      font: one(v.font, fonts),
      pad: num(v.pad, 0, 200, 'inset'),
      fit: bool(v.fit),
      band: bool(v.band),
    }
    for (const key of colors)
      t[key] = ['stripe', 'paper', 'heading'].includes(key) ? paint(v[key]) : hex(v[key])
    t.widths = sizes(v.widths, w, 128)
    t.heights = sizes(v.heights, h, 40)
    t.styles = {}
    const styles = item.styles ?? {}
    check(record(styles) && Object.keys(styles).length <= max.cells, 'Use up to one style per cell.')
    for (const [k, s] of Object.entries(styles)) {
      const r = rect(t, k)
      check(label(r) === k, 'Name each cell style with a single cell, such as B2.')
      const out = cellStyle(s, index)
      if (Object.keys(out).length) t.styles[k] = out
    }
    const merges = item.merges ?? [],
      used = new Set()
    check(Array.isArray(merges) && merges.length <= max.merges, 'Merge up to 512 ranges.')
    t.merges = merges.map((k) => {
      const v = rect(t, k)
      check(v[0] !== v[2] || v[1] !== v[3], 'Choose two or more cells to merge.')
      each(v, (r, c, key) => {
        check(!used.has(key), 'Merged cells cannot overlap.')
        used.add(key)
      })
      return v
    })
    const rules = item.rules ?? []
    check(Array.isArray(rules) && rules.length <= max.rules, 'Use up to 24 rules.')
    t.rules = rules.map((v) => rule(t, v))
    if (item.link != null) {
      t.link = linkFields(item.link)
      const [a, b, c, e] = t.link.range
      check(c - a + 1 === h && e - b + 1 === w, 'Relink a range that matches the table dimensions.')
    }
    return t
  }

  const presets = {
    results: {
      title: 'Model comparison',
      theme: 'journal',
      rows: [
        ['Method', 'Samples', 'Score', '95% interval'],
        ['Baseline', 42, 0.742, '0.67–0.81'],
        ['Model A', 42, 0.804, '0.74–0.86'],
        ['Model B', 42, 0.851, '0.79–0.90'],
      ],
      stub: 1,
      widths: [148, 106, 108, 148],
      styles: {
        C4: { bold: true },
        C2: { format: 'number', digits: 3 },
        C3: { format: 'number', digits: 3 },
      },
    },
    groups: {
      title: 'Study summary',
      theme: 'cloud',
      head: 2,
      rows: [
        ['Group', 'Phase I', null, 'Phase II', null],
        [null, 'n', 'Median', 'n', 'Median'],
        ['A', 30, 19.5, 26, 22.7],
        ['B', 24, 18.1, 22, 20.2],
        ['C', 27, 17.4, 25, 23.5],
      ],
      widths: [132, 64, 114, 64, 114],
      merges: ['A1:A2', 'B1:C1', 'D1:E1'],
      styles: { B1: { align: 'middle' }, D1: { align: 'middle' } },
      stub: 1,
    },
    matrix: {
      title: 'Example matrix',
      theme: 'plain',
      stub: 1,
      rows: [
        ['Sample', 'A', 'B', 'C', 'D', 'E'],
        ['Day 1', 0.3, -0.6, 0.6, 0.4, 0.7],
        ['Day 2', 0, 0.5, -0.4, 0.2, 0.3],
        ['Day 3', -0.5, 0.2, 0.8, -0.4, -0.9],
        ['Day 4', 0.9, 0.4, 0.7, 1, -0.2],
      ],
      widths: [120, 68, 68, 68, 68, 68],
      rules: [
        { range: 'B2:F5', mode: 'heat', min: -1, max: 1, low: '#35629b', mid: '#f7f7f7', high: '#c24c39' },
      ],
    },
    bars: {
      title: 'Relative contribution',
      theme: 'lagoon',
      rows: [
        ['Feature', 'Estimate', 'Direction'],
        ['Shape', 0.62, 'Increase'],
        ['Intensity', 0.47, 'Increase'],
        ['Area', -0.35, 'Decrease'],
        ['Location', -0.72, 'Decrease'],
      ],
      widths: [142, 188, 140],
      rules: [{ mode: 'bar', range: 'B2:B5', min: -1, max: 1, low: '#efb7a3', high: '#a1d6c6' }],
    },
    plan: {
      title: 'Project milestones',
      theme: 'indigo',
      stub: 1,
      rows: [
        ['Workstream', 'Week 1', 'Week 2', 'Week 3', 'Week 4'],
        ['Data', 'Import', 'Review', '', ''],
        ['Models', '', 'Fit', 'Compare', ''],
        ['Results', '', '', 'Figures', 'Report'],
      ],
      widths: [147, 105, 105, 105, 105],
      rules: [{ mode: 'missing', range: 'B2:E4', color: '#f4f3fc' }],
    },
    glossary: {
      title: 'Figure key',
      theme: 'ocean',
      rows: [
        ['Label', 'Description'],
        ['a', 'Original image'],
        ['b', 'Filtered display'],
        ['c', 'Object counts'],
        ['d', 'Group comparison'],
      ],
      widths: [76, 310],
      stub: 1,
    },
    blank: { title: 'Table', rows: blank(4, 4) },
  }
  const catalog = () =>
    Object.entries(presets).map(([id, t]) => ({
      id,
      title: t.title,
      rows: t.rows.length,
      columns: t.rows[0].length,
    }))
  function create(d, a, index) {
    check(record(a), 'Choose table settings.')
    if (a.values != null) fields(a.values, allowed)
    let v = {}
    if (a.preset != null) {
      check(typeof a.preset === 'string' && own(presets, a.preset), 'Choose a table preset.')
      v = structuredClone(presets[a.preset])
    }
    const source = [
      a.preset != null,
      a.sheet != null,
      a.rows != null || a.columns != null,
      a.text != null,
      a.values?.rows != null,
    ]
    check(
      source.filter(Boolean).length <= 1,
      'Start with a preset, worksheet, row data, delimited text or a blank grid.',
    )
    if (a.sheet != null) {
      const src = read(d, { sheet: a.sheet, range: a.range })
      v = { ...src, title: lookupSheet(d, a.sheet).name.slice(0, 100), head: +(src.link.range[0] === 0) }
      if (a.linked === false) delete v.link
    } else if (a.text != null) v.rows = fromPaste(a.text)
    else if (a.preset == null && !a.values?.rows)
      v.rows = Array.isArray(a.rows) ? a.rows : blank(a.rows ?? 4, a.columns ?? 4)
    const result = validate({ ...v, ...a.values }, index)
    if (result.link) Object.assign(result, read(d, result.link))
    return result
  }
  const actions = [
    'insert',
    'replace',
    'update',
    'theme',
    'cell',
    'paste',
    'clear',
    'format',
    'border',
    'merge',
    'unmerge',
    'size',
    'insertRow',
    'insertColumn',
    'removeRow',
    'removeColumn',
    'moveRow',
    'moveColumn',
    'transpose',
    'sort',
    'rule',
    'removeRule',
    'clearRules',
    'link',
    'unlink',
    'release',
  ]
  const options =
    'action id layerName x y w h rot preset values rows columns text sheet range linked value style edges width height at count to sort reverse rule clear fit'
  function remap(t, isRow, order, sort = false) {
    const changed = isRow ? 0 : 1,
      list = order.map((n, i) => [n, i]).filter(([n]) => n != null)
    const index = new Map(list)
    const h = isRow ? order.length : t.rows.length,
      w = isRow ? t.rows[0].length : order.length
    shape(h, w)
    if (isRow) {
      t.rows = order.map((i) => (i == null ? Array(w).fill(null) : t.rows[i]))
      t.heights = order.map((i) => (i == null ? 40 : t.heights[i]))
      t.head = Math.min(h, t.head)
      t.foot = Math.min(h - t.head, t.foot)
    } else {
      t.rows = t.rows.map((row) => order.map((j) => (j == null ? null : row[j])))
      t.widths = order.map((i) => (i == null ? 128 : t.widths[i]))
      t.stub = Math.min(w, t.stub)
    }
    const styles = {}
    for (const [k, s] of Object.entries(t.styles)) {
      const p = coordinate(k)
      if (!index.has(p[changed])) continue
      p[changed] = index.get(p[changed])
      styles[address(...p)] = s
    }
    t.styles = styles
    const map = (v, strict) => {
      const first = v[changed],
        last = v[changed + 2]
      const points = list.filter(([n]) => n >= first && n <= last).map(([, i]) => i)
      if (!points.length) return null
      const min = Math.min(...points),
        max = Math.max(...points)
      if (strict)
        check(
          order.slice(min, max + 1).every((n) => n == null || (n >= first && n <= last)),
          'Split merged cells before moving this row or column.',
        )
      const p = [...v]
      p[changed] = min
      p[changed + 2] = max
      return p
    }
    t.merges = t.merges.map((v) => map(v, true)).filter((v) => v && (v[0] !== v[2] || v[1] !== v[3]))
    if (!sort) t.rules = t.rules.map((v) => ({ ...v, range: map(v.range, false) })).filter((v) => v.range)
  }
  function transpose(t) {
    t.rows = t.rows[0].map((_, c) => t.rows.map((row) => row[c]))
    const styles = {}
    for (const [k, s] of Object.entries(t.styles)) {
      const [r, c] = coordinate(k)
      const next = { ...s }
      for (const [from, to] of [
        ['top', 'left'],
        ['bottom', 'right'],
        ['left', 'top'],
        ['right', 'bottom'],
      ]) {
        if (s[from]) next[to] = s[from]
        else delete next[to]
      }
      styles[address(c, r)] = next
    }
    t.styles = styles
    const swap = ([r, c, b, d]) => [c, r, d, b]
    t.merges = t.merges.map(swap)
    t.rules = t.rules.map((q) => ({ ...q, range: swap(q.range) }))
    const head = t.head
    t.head = t.stub
    t.stub = head
    t.foot = 0
    t.heights = Array(t.rows.length).fill(40)
    t.widths = Array(t.rows[0].length).fill(128)
  }
  function sortRows(t, a) {
    const n = t.rows.length,
      by = integer(a.sort ?? 0, 0, t.rows[0].length - 1, 'sort column')
    const order = Array.from({ length: n }, (_, i) => i),
      from = t.head,
      to = n - t.foot
    check(
      !t.merges.some((v) => v[0] !== v[2] && v[2] >= from && v[0] < to),
      'Split vertical merges in the body before sorting.',
    )
    const sorted = order.slice(from, to).sort((a1, b1) => {
      const x = t.rows[a1][by],
        y = t.rows[b1][by]
      if (x == null || x === '' || y == null || y === '')
        return +(x == null || x === '') - +(y == null || y === '')
      const u = numeric(x),
        v = numeric(y)
      const delta =
        u !== null && v !== null ? u - v : String(x).localeCompare(String(y), 'en', { numeric: true })
      return a.reverse ? -delta : delta
    })
    order.splice(from, sorted.length, ...sorted)
    remap(t, true, order, true)
  }
  function adjust(t, a, area) {
    const isRow = a.action.endsWith('Row'),
      n = isRow ? t.rows.length : t.rows[0].length
    const insert = a.action.startsWith('insert'),
      move = a.action.startsWith('move')
    const at = integer(
      a.at ?? (a.range != null ? area[isRow ? 0 : 1] : insert ? n : n - 1),
      0,
      n - 1 + (insert ? 1 : 0),
    )
    const count = integer(a.count ?? 1, 1, insert ? (isRow ? max.rows : max.columns) : n - at, 'count')
    const order = Array.from({ length: n }, (_, i) => i)
    if (insert) order.splice(at, 0, ...Array(count).fill(null))
    else {
      const moving = order.splice(at, count)
      if (move) order.splice(integer(a.to, 0, order.length), 0, ...moving)
    }
    remap(t, isRow, order)
  }
  function paintBorder(t, area, a) {
    const edges = a.edges ?? 'outline'
    one(edges, [...sides, 'outline', 'inside', 'all', 'none', 'horizontal', 'vertical'])
    const v =
      edges === 'none'
        ? { color: t.line, width: 0, dash: 'solid' }
        : border(a.style ?? { color: t.line, width: t.weight })
    each(area, (r, c, k) => {
      const values = (t.styles[k] ||= {})
      const boundary = [r === area[0], c === area[3], r === area[2], c === area[1]]
      const other = [
        [r - 1, c],
        [r, c + 1],
        [r + 1, c],
        [r, c - 1],
      ]
      for (const [i, name] of sides.entries()) {
        if (
          ['all', 'none'].includes(edges) ||
          ((edges === name || edges === 'outline') && boundary[i]) ||
          (edges === 'inside' && !boundary[i]) ||
          (edges === 'horizontal' && !(i % 2)) ||
          (edges === 'vertical' && i % 2)
        ) {
          values[name] = { ...v }
          const [u, p] = other[i]
          if (inside(all(t), u, p)) (t.styles[address(u, p)] ||= {})[sides[(i + 2) % 4]] = { ...v }
        }
      }
    })
  }
  function edit(d, current, a, index) {
    const action = one(a.action, actions)
    if (action === 'replace' || action === 'insert') return create(d, a, index)
    if (
      current.link &&
      [
        'cell',
        'paste',
        'clear',
        'sort',
        'transpose',
        'insertRow',
        'removeRow',
        'insertColumn',
        'removeColumn',
        'moveRow',
        'moveColumn',
      ].includes(action)
    )
      throw Error('Edit the linked worksheet, or detach to edit this copy.')
    const t = structuredClone(current)
    const rng = ['cell', 'paste'].includes(action) ? 'A1' : all(t)
    const area = action === 'link' ? all(t) : rect(t, a.range ?? rng)
    const [r, c, b, e] = area
    if (action === 'update') {
      fields(a.values, Object.keys(defaults).concat('widths', 'heights'))
      if (a.values.theme) Object.assign(t, theme(a.values.theme))
      Object.assign(t, a.values)
    } else if (action === 'theme') Object.assign(t, theme(a.value))
    else if (action === 'unlink') delete t.link
    else if (action === 'link') {
      const src = read(d, { sheet: a.sheet, range: a.range })
      check(
        src.rows.length === t.rows.length && src.rows[0].length === t.rows[0].length,
        'Match the worksheet range to this grid or create a new table.',
      )
      Object.assign(t, src)
    } else if (action === 'cell' || action === 'clear') {
      each(area, (u, v) => {
        t.rows[u][v] = action === 'clear' ? null : cellValue(a.value)
      })
    } else if (action === 'paste') {
      const source = a.text != null ? fromPaste(a.text) : matrix(a.rows)
      const h = Math.max(t.rows.length, r + source.length),
        w = Math.max(t.rows[0].length, c + source[0].length)
      shape(h, w)
      while (t.widths.length < w) t.widths.push(128)
      while (t.heights.length < h) t.heights.push(40)
      while (t.rows.length < h) t.rows.push([])
      for (const row of t.rows) while (row.length < w) row.push(null)
      for (const [i, row] of source.entries()) t.rows[r + i].splice(c, row.length, ...row)
    } else if (action === 'format') {
      fields(a.style ?? {}, cellStyleFields)
      each(area, (_, __, k) => {
        const z = a.clear ? {} : { ...t.styles[k] }
        for (const [key, value] of Object.entries(a.style || {})) {
          if (value === null) delete z[key]
          else z[key] = value
        }
        t.styles[k] = z
      })
    } else if (action === 'border') paintBorder(t, area, a)
    else if (action === 'merge') {
      check(b > r || e > c, 'Select two or more cells.')
      const merged = []
      for (const old of t.merges) {
        if (!intersects(old, area)) merged.push(old)
        else
          check(
            inside(area, old[0], old[1]) && inside(area, old[2], old[3]),
            'Split the partially selected merge first.',
          )
      }
      t.merges = [...merged, area]
    } else if (action === 'unmerge') t.merges = t.merges.filter((x) => !intersects(x, area))
    else if (action === 'size') {
      check(a.width != null || a.height != null, 'Choose a width or height.')
      if (a.width != null) t.widths.fill(a.width, c, e + 1)
      if (a.height != null) t.heights.fill(a.height, r, b + 1)
    } else if (action === 'rule') {
      check(record(a.rule), 'Choose a rule and its settings.')
      const value = { ...a.rule, range: a.range ?? a.rule.range ?? area }
      if (a.at == null) t.rules.push(value)
      else t.rules[integer(a.at, 0, t.rules.length - 1)] = value
    } else if (action === 'removeRule') t.rules.splice(integer(a.at, 0, t.rules.length - 1), 1)
    else if (action === 'clearRules') t.rules = []
    else if (action === 'transpose') transpose(t)
    else if (action === 'sort') sortRows(t, a)
    else if (/(Row|Column)$/.test(action)) adjust(t, a, area)
    else throw Error('Choose a table editing action.')
    return validate(t, index)
  }

  function display(value, style) {
    if (value == null || value === '') return ''
    const x = numeric(value),
      digits = style.digits ?? 2,
      f = style.format
    let text = String(value)
    if (x != null)
      switch (f) {
        case 'number':
          text = x.toFixed(digits)
          break
        case 'integer':
          text = x.toFixed(0)
          break
        case 'plus':
          text = (x > 0 ? '+' : '') + x.toFixed(digits)
          break
        case 'percent':
          text = Number.isFinite(x * 100) ? (x * 100).toFixed(digits) + '%' : text
          break
        case 'significant':
          text = x.toPrecision(Math.max(1, digits))
          break
        case 'scientific':
          text = x.toExponential(digits)
          break
        case 'thousands':
          text = x.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
          break
        case 'pvalue': {
          const n = Math.max(1, style.digits ?? 3)
          if (x >= 0 && x <= 1) text = x < 10 ** -n ? '<' + (10 ** -n).toFixed(n) : x.toFixed(n)
          break
        }
      }
    return (style.prefix || '') + text + (style.suffix || '')
  }
  function mix(a, b, t) {
    const f = (c, k) => parseInt(c.slice(k, k + 2), 16)
    return (
      '#' +
      [1, 3, 5]
        .map((k) =>
          Math.round(f(a, k) * (1 - t) + f(b, k) * t)
            .toString(16)
            .padStart(2, '0'),
        )
        .join('')
    )
  }
  function contrast(c) {
    if (!c || c === 'none') return '#17253a'
    const l = c
      .slice(1)
      .match(/../g)
      .reduce((s, p, i) => {
        const x = parseInt(p, 16) / 255
        return s + [0.2126, 0.7152, 0.0722][i] * (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)
      }, 0)
    return l > 0.2 ? '#151d2b' : '#ffffff'
  }
  const bound = (x) => Math.min(1, Math.max(0, x))
  function prepare(t) {
    return t.rules.map((v) => {
      const numbers = [],
        counts = new Map()
      each(v.range, (r, c) => {
        const value = t.rows[r][c],
          n = numeric(value)
        if (n != null) numbers.push(n)
        const key = String(value ?? '')
        counts.set(key, (counts.get(key) || 0) + 1)
      })
      const zero = v.mode === 'bar' ? [0] : []
      const low = v.min ?? Math.min(...numbers, ...zero),
        high = v.max ?? Math.max(...numbers, ...zero)
      const pos = (x) => (low < high ? bound((x - low) / (high - low)) : 0.5)
      return (i, j, value, style) => {
        if (!inside(v.range, i, j)) return
        const x = numeric(value),
          s = String(value ?? '')
        if (v.mode === 'heat' || v.mode === 'bar') {
          if (x == null) return
          const k = pos(x)
          if (v.mode === 'bar') {
            const origin = pos(0)
            const end = low === high ? origin : k
            style.bar = {
              start: Math.min(end, origin),
              span: Math.abs(end - origin),
              ink: x < 0 ? v.low || '#f1b6a2' : v.high || '#afd8ee',
            }
            if (v.barsOnly) style.iconsOnly = true
          } else {
            const a = v.low || '#4772b1',
              b = v.mid || '#f6f7f9',
              c = v.high || '#b94238'
            style.fill = k > 0.5 ? mix(b, c, 2 * k - 1) : mix(a, b, 2 * k)
            style.ink = v.ink || contrast(style.fill)
          }
          return
        }
        if (
          v.mode === 'missing'
            ? !s.trim()
            : v.mode === 'text'
              ? s.toLowerCase().includes(v.target.toLowerCase())
              : v.mode === 'equal'
                ? s === v.target
                : v.mode === 'duplicate'
                  ? s !== '' && counts.get(s) > 1
                  : x !== null &&
                    (v.mode === 'between'
                      ? x >= v.min && x <= v.max
                      : v.mode === 'above'
                        ? x > v.target
                        : x < v.target)
        ) {
          style.fill = v.color || '#fff1c9'
          style.ink = v.ink || contrast(style.fill)
          if (v.bold != null) style.bold = v.bold
        }
      }
    })
  }
  function cells(t) {
    const spans = {},
      cover = {},
      rules = prepare(t),
      data = {}
    for (const area of t.merges) {
      const key = address(area[0], area[1])
      spans[key] = area
      each(area, (r, c, k) => {
        if (k !== key) cover[k] = key
      })
    }
    each(all(t), (r, c, key) => {
      if (cover[key]) return
      const value = t.rows[r][c],
        head = r < t.head,
        foot = r >= t.rows.length - t.foot
      const fill = head ? t.heading : t.band && (r - t.head) % 2 ? t.stripe : t.paper
      const style = {
        fill,
        ink: head ? t.headingInk : t.ink,
        bold: head || foot || c < t.stub,
        align: 'auto',
        font: t.font,
        fs: t.fs,
        fit: t.fit,
        pad: t.pad,
        vertical: 'middle',
        format: 'auto',
        ...t.styles[key],
      }
      if (style.align === 'auto')
        style.align =
          numeric(value) == null || style.format === 'text'
            ? head && c >= t.stub
              ? 'middle'
              : 'start'
            : 'end'
      for (const fn of rules) fn(r, c, value, style)
      const area = spans[key] || [r, c, r, c]
      data[key] = { r, c, key, area, style, value, text: style.iconsOnly ? '' : display(value, style) }
    })
    return { data, cover }
  }
  function edges(t, cover) {
    const h = t.rows.length,
      w = t.rows[0].length
    const owner = (r, c) => cover[address(r, c)] || address(r, c)
    const result = []
    const stroke = (vertical, axis, start) => {
      const n = vertical ? w : h
      const last = axis === n,
        first = !axis
      const a = vertical ? [start, axis - 1] : [axis - 1, start]
      const b = vertical ? [start, axis] : [axis, start]
      if (!first && !last && owner(...a) === owner(...b)) return
      const prev = first ? null : t.styles[address(...a)]?.[vertical ? 'right' : 'bottom']
      const next = last ? null : t.styles[address(...b)]?.[vertical ? 'left' : 'top']
      const special = !vertical && [0, t.head, h - t.foot, h].includes(axis)
      let width = 0
      if (t.lines === 'journal') width = special ? (first || last ? 1.8 : 1.15) * t.weight : 0
      if (t.lines === 'grid' || (vertical ? t.lines === 'columns' : t.lines === 'rows'))
        width = t.weight * (special ? 1.35 : 1)
      if (first || last) width = Math.max(width, t.frame)
      const chosen = prev || next || { width, color: t.line, dash: 'solid' }
      if (!chosen.width) return
      const older = result.at(-1)
      if (
        older?.vertical === vertical &&
        older.axis === axis &&
        older.end === start &&
        older.width === chosen.width &&
        older.color === chosen.color &&
        older.dash === chosen.dash
      )
        older.end++
      else result.push({ ...chosen, vertical, axis, start, end: start + 1 })
    }
    for (let i = 0; i <= h; i++) for (let j = 0; j < w; j++) stroke(false, i, j)
    for (let j = 0; j <= w; j++) for (let i = 0; i < h; i++) stroke(true, j, i)
    return result
  }
  function refresh(d) {
    for (const o of Artboards.items(d)) {
      if (!o.table?.link) continue
      delete o.tableError
      try {
        const next = read(d, o.table.link)
        if (
          o.table.link.revision !== next.link.revision ||
          JSON.stringify(o.table.rows) !== JSON.stringify(next.rows)
        )
          o.table = { ...o.table, ...next }
      } catch (e) {
        o.tableError = e.message
      }
    }
    return d
  }
  const artwork = (things) =>
    things.flatMap((o) =>
      o.table
        ? Object.values(o.table.styles)
            .filter((v) => v.icon)
            .map((v) => ({ kind: 'icon', key: v.icon }))
        : [o],
    )
  const cache = new WeakMap()
  function layout(o, index) {
    const key = JSON.stringify([o.w, o.h, o.table]),
      prior = cache.get(o)
    if (prior?.key === key && prior.index === index) return prior.scene
    const scene = figureTableLayout(o, index, { cells, edges, dimensions, lookup })
    cache.set(o, { key, index, scene })
    return scene
  }
  function inspect(o, index, area, details = false) {
    check(o.table, 'Choose an editable table.')
    const t = o.table
    const region = area ? rect(t, area) : all(t)
    const { things, regions, warnings, smaller, clipped } = layout(o, index)
    const [r, c, b, j] = region
    const values = t.rows.slice(r, b + 1).map((row) => row.slice(c, j + 1))
    return {
      id: o.id,
      title: t.title,
      rows: t.rows.length,
      columns: t.widths.length,
      range: label(region),
      values,
      ...(!area ? { spec: t } : {}),
      ...(o.tableError ? { issue: o.tableError } : {}),
      layerCount: things.length,
      smaller,
      clipped,
      warnings,
      ...(details
        ? {
            coordinates: 'Native page pixels relative to the unrotated table frame.',
            cells: regions.filter((v) => intersects(v.area, region)).map(({ ids, ...cell }) => cell),
          }
        : {}),
    }
  }
  function release(d, o, index) {
    check(
      o.table && !o.locked && !o.plane && !o.clips && !o.blend && !o.symbol && !o.master && !o.appearance,
      'Detach shared content and effects and return to flat view before separating the table.',
    )
    check(
      !d.things.some(
        (v) =>
          v.from === o.id ||
          v.to === o.id ||
          v.inset?.ids?.includes(o.id) ||
          v.clips?.some((m) => m.source === o.id),
      ),
      'Detach references to the table before separating it.',
    )
    const { things, regions } = layout(o, index)
    check(
      things.length >= 1 && things.length + d.things.length <= 1501,
      'Separate a smaller table with visible content. The page can hold 1,500 layers.',
    )
    const copy = structuredClone(things),
      ids = new Map(copy.map((v) => [v.id, v]))
    for (const cell of regions) {
      if (cell.ids.length > 1)
        LayerTree.wrap(
          cell.ids.map((id) => ids.get(id)),
          { name: cell.key, id: crypto.randomUUID() },
        )
    }
    LayerTree.wrap(copy, { name: o.table.title || 'Table', id: crypto.randomUUID() })
    for (const g of [...LayerTree.path(o)].reverse()) LayerTree.wrap(copy, g)
    for (const v of copy) {
      v.id = crypto.randomUUID()
      v.opacity *= o.opacity ?? 1
      if (o.hidden) v.hidden = true
      if (o.tag) v.tag = o.tag
    }
    createGeometry().transform(copy, things, { x: 0, y: 0, w: o.w, h: o.h }, 1, o.rot || 0, [
      o.x + o.w / 2,
      o.y + o.h / 2,
    ])
    d.things.splice(d.things.indexOf(o), 1, ...copy)
    return copy
  }
  const guide = () => ({
    presets: catalog(),
    themes: Object.keys(themes),
    actions,
    options: options.split(' '),
    defaults,
    limits: max,
    formats,
    alignments,
    fonts,
    lineTypes,
    rules,
    cellStyleFields,
    addresses:
      'Use A1 or B2:D6 for range. Arrays use zero-based row,column or row,column,lastRow,lastColumn, inclusive. Positions at, to and sort are zero-based. Row 1 includes the worksheet header row in linked ranges.',
    creation:
      'Supply a preset, a rows matrix, delimited text, row and column counts or a sheet ID with optional range. Set linked false for a snapshot. Replace accepts the same options. Values can include overrides, widths, heights, styles by address, rules and merges. Dimensions are local pixels and scale to fit the frame. Use fit true when editing to resize the table frame to new proportions.',
    content:
      'Cell fills the range with value. Clear removes only values. Paste takes rows or text starting at the upper left and expands as needed. Merge displays the upper left cell. Unmerge restores all others. Link needs a sheet and matching dimensions. Unlink freezes the last snapshot for free editing. Edit live values in the source worksheet.',
    formatting:
      'Format applies style to range. Set clear true to reset formatting first, or null to remove an individual override. Use hex fill and ink, false or true for bold, italic, underline and fit. Vertical is top, middle or bottom. Use digits for number formats. icon is a library key. iconsOnly hides text. For border use edges outline, inside, horizontal, vertical, all, none or one side and style with width, color and dash (solid, dash or dot).',
    layout:
      'Update changes table-wide settings in values. Theme takes a theme name in value. Size sets width or height for selected columns or rows. Insert and remove actions take at and count. Move a block to a final index with to. Sort by column index sort, optionally reverse. Header and footer rows stay in place. Transpose swaps rows and columns. Release separates the displayed result into grouped figure layers.',
    rulesHelp:
      'Rule takes mode in rule, plus range. Heat uses low, mid and high hex colors. Bar uses low and high and optional barsOnly. Both accept min and max. Above, below, equal and text use target. Between uses min and max. For flags set color, ink or bold. RemoveRule takes at, clearRules removes every rule. Later rules can override earlier ones.',
    examples: [
      { op: 'table', as: 'result', options: { preset: 'results', id: 'summary' } },
      {
        op: 'table',
        ids: ['@result'],
        options: { action: 'format', range: 'C2:C4', style: { format: 'percent', digits: 1, bold: true } },
      },
      {
        op: 'table',
        ids: ['summary'],
        options: {
          action: 'rule',
          range: 'C2:C4',
          rule: { mode: 'heat', low: '#d4e5e9', high: '#0f7065' },
        },
      },
      { op: 'table', options: { sheet: 'worksheet', range: 'A1:D6', values: { theme: 'lagoon' } } },
    ],
  })
  return {
    max,
    defaults,
    catalog,
    theme,
    themes,
    fonts,
    formats,
    alignments,
    lineTypes,
    rules,
    cellStyleFields,
    options,
    actions,
    guide,
    validate,
    create,
    edit,
    inspect,
    release,
    layout,
    cells,
    edges,
    display,
    numeric,
    dimensions,
    artwork,
    refresh,
    address,
    coordinate,
    rect,
    range,
    each,
    intersects,
    inside,
    all,
    label,
    read,
    fromPaste,
  }
})()
