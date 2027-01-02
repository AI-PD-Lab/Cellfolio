// Field templates are plain text. Their only substitutions are worksheet
// cells and the page values listed below. No code, URLs or file lookups.
const DataFields = (() => {
  const ok = (v, m) => {
    if (!v) throw Error(m)
  }
  const integer = (n, min, max, label) => {
    ok(
      Number.isInteger(n) && n >= min && n <= max,
      'Choose ' + label + ' between ' + min + ' and ' + max + '.',
    )
    return n
  }
  const short = (s, max, label) => {
    ok(
      typeof s === 'string' && s.trim() && s.length <= max && !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(s),
      'Use 1–' + max + ' characters for ' + label + '.',
    )
    return s
  }
  const key = (s) => typeof s === 'string' && /^[\w.-]{1,100}$/.test(s)
  const hex = (v) => typeof v === 'string' && /^#[a-f\d]{6}$/i.test(v)
  const modes = {
    text: 'Text',
    fill: 'Fill color',
    stroke: 'Stroke color',
    tint: 'Color scale',
    opacity: 'Opacity',
    icon: 'Library icon',
  }
  const pageFields = {
    '@project': 'Project name',
    '@artboard': 'Artboard name',
    '@page': 'Page number',
    '@pages': 'Page count',
    '@letter': 'Panel letter',
    '@row': 'Row number',
    '@sheet': 'Worksheet name',
    ...Publication.pageFields,
  }
  const tags = /\{\{([^{}\r\n]{1,300})\}\}/g
  const allowed = [
    'mode',
    'sheet',
    'row',
    'pattern',
    'column',
    'fixed',
    'missing',
    'min',
    'max',
    'low',
    'high',
    'keyColumn',
    'keyValue',
    'original',
  ]
  const accepts = (o) => ['rect', 'ellipse', 'path'].includes(o.kind) && !o.appearance?.paints?.length
  function available(o) {
    const choices = ['opacity']
    if (o.kind === 'text' && !o.flow) choices.unshift('text')
    if (
      (accepts(o) || o.kind === 'text' || ['line', 'arrow', 'leader'].includes(o.kind)) &&
      !o.gradient &&
      !o.noFill
    )
      choices.push('fill', 'tint')
    if (accepts(o)) choices.push('stroke')
    if (o.kind === 'icon' && !o.parts) choices.push('icon')
    return Object.fromEntries(choices.map((k) => [k, modes[k]]))
  }
  function validate(v, o) {
    ok(
      v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).every((k) => allowed.includes(k)),
      'Check the data field settings.',
    )
    const { mode = 'text', fixed = false, missing = '—' } = v
    ok(
      Object.hasOwn(available(o), mode),
      'Choose a compatible layer. Bind independent text, a plain shape, an unmodified library icon or opacity.',
    )
    ok(typeof fixed === 'boolean', 'Choose whether to repeat the field.')
    const out = { mode, fixed }
    if (v.sheet != null) {
      ok(key(v.sheet), 'Choose the worksheet ID.')
      out.sheet = v.sheet
      out.row = integer(v.row ?? 0, 0, 99999, 'a zero-based row')
      if (v.keyColumn != null) {
        out.keyColumn = short(v.keyColumn, 180, 'the unique column')
        if (v.keyValue != null) out.keyValue = short(String(v.keyValue), 1000, 'the record ID')
      }
    }
    if (mode === 'text') {
      out.pattern = short(v.pattern, 4000, 'the text pattern')
      const vars = [...out.pattern.matchAll(tags)]
      ok(
        vars.length > 0 && vars.length <= 80 && !/\{\{|\}\}/.test(out.pattern.replace(tags, '')),
        'Insert 1–80 fields such as {{Sample}} or {{@page}}.',
      )
      out.missing = short(missing, 120, 'the missing value')
    } else {
      ok(out.sheet, 'Choose a worksheet for this field.')
      out.column = short(v.column, 180, 'the column heading')
    }
    if (mode === 'tint' || mode === 'opacity') {
      const { min = 0, max = 1 } = v
      ok(
        Number.isFinite(min) && Number.isFinite(max) && min !== max && Number.isFinite(max - min),
        'Set two different numeric endpoints.',
      )
      Object.assign(out, { min, max })
    }
    if (mode === 'tint') {
      const { low = '#e4eefb', high = '#295ba8' } = v
      ok(hex(low) && hex(high), 'Enter two colors as #rrggbb.')
      Object.assign(out, { low, high })
    }
    if (mode === 'icon') out.original = short(v.original || o.key, 180, 'the original library icon')
    return out
  }
  function letters(n) {
    let out = ''
    for (; n > 0; n = Math.floor((n - 1) / 26)) out = String.fromCharCode(97 + ((n - 1) % 26)) + out
    return out
  }
  function number(n) {
    ok(
      (typeof n === 'number' || (typeof n === 'string' && n.trim())) && Number.isFinite(+n),
      'Use numeric worksheet values for this format.',
    )
    return +n
  }
  function format(v, fmt) {
    if (!fmt || fmt === 'raw') return String(v)
    if (fmt === 'upper') return String(v).toUpperCase()
    if (fmt === 'lower') return String(v).toLowerCase()
    const n = number(v)
    if (fmt === 'a' || fmt === 'A') {
      const label = letters(integer(n, 1, 100000000, 'an index'))
      return fmt === 'a' ? label : label.toUpperCase()
    }
    if (/^0\d$/.test(fmt)) return String(n).padStart(+fmt[1], '0')
    if (fmt === 'p') {
      ok(n >= 0 && n <= 1, 'Choose a probability in 0–1 for the p format.')
      return n < 0.001 ? '<0.001' : n.toFixed(3)
    }
    const match = /^\.(\d{1,2})([efg%])$/.exec(fmt)
    ok(match && +match[1] <= 12, 'Choose a format such as .2f, .3g, .1%, .2e, p, a, A or 02.')
    const k = +match[1]
    if (match[2] === '%') {
      ok(Number.isFinite(n * 100), 'Use a smaller percentage.')
      return (100 * n).toFixed(k) + '%'
    }
    if (match[2] === 'e') return n.toExponential(k)
    if (match[2] === 'g') {
      ok(k > 0, 'Choose 1–12 significant digits.')
      return n.toPrecision(k)
    }
    return n.toFixed(k)
  }
  function col(sheet, name) {
    ok(sheet, 'Choose a worksheet first.')
    const i = /^#\d+$/.test(name) ? Number(name.slice(1)) - 1 : sheet.headers.indexOf(name)
    ok(i >= 0 && i < sheet.headers.length, 'Column “' + name + '” is missing from ' + sheet.name + '.')
    return i
  }
  const blank = (v) => v == null || !String(v).trim()
  function resolver(doc, book = Publication.index(doc)) {
    const pages = Artboards.records(doc),
      sheets = new Map((doc.sheets || []).map((t) => [t.id, t]))
    const lookup = new Map()
    const keys = (sheet, heading) => {
      const cache = sheet.id + '/' + heading
      if (!lookup.has(cache)) {
        const column = col(sheet, heading)
        const map = new Map()
        sheet.rows.forEach((v, i) => {
          const s = v[column]
          if (!blank(s)) map.set(String(s), map.has(String(s)) ? -1 : i)
        })
        lookup.set(cache, map)
      }
      return lookup.get(cache)
    }
    function locate(f) {
      const t = sheets.get(f.sheet)
      ok(!f.sheet || t, 'The worksheet for this field is missing.')
      let row = f.row || 0
      if (f.keyColumn) {
        const index = keys(t, f.keyColumn)
        if (f.keyValue == null) {
          const value = t.rows[row]?.[col(t, f.keyColumn)]
          ok(!blank(value), 'Select a row with a nonempty ID.')
          f.keyValue = short(String(value), 1000, 'the record ID')
        }
        row = index.get(f.keyValue)
        ok(row != null && row >= 0, 'Each linked record needs one matching ID in “' + f.keyColumn + '”.')
        f.row = row
      }
      ok(!t || row < t.rows.length, 'This row is no longer in the worksheet.')
      return { t, row }
    }
    function text(f, page) {
      const { t, row } = locate(f)
      const n = pages.findIndex((p) => p.id === page.id) + 1
      const builtins = {
        '@project': doc.name,
        '@artboard': page.name,
        '@page': n,
        '@pages': pages.length,
        '@letter': letters(n),
        '@row': row + 1,
        '@sheet': t?.name,
        ...Publication.values(book, page),
      }
      return f.pattern.replace(tags, (_, body) => {
        const split = body.lastIndexOf('|')
        const raw = (split === -1 ? body : body.slice(0, split)).trim()
        const fmt = split === -1 ? '' : body.slice(split + 1).trim()
        let value
        if (Object.hasOwn(builtins, raw)) {
          ok(t || !['@sheet', '@row'].includes(raw), 'Connect the row or worksheet name to a worksheet.')
          value = builtins[raw]
        } else if (/^@(caption|ref|folio|number|artboard|page):/.test(raw)) {
          value = Publication.ref(book, raw)
          ok(value !== undefined, 'Use a complete cross-reference key.')
        } else {
          const cell = /^=([A-Za-z]{1,2})(\d{1,6})$/.exec(raw)
          if (cell) {
            const i =
              Array.from(cell[1].toUpperCase()).reduce((v, s) => 26 * v + s.charCodeAt(0) - 64, 0) - 1
            ok(
              t && i < t.headers.length && +cell[2] > 0 && +cell[2] <= t.rows.length,
              'Cell ' + raw + ' is outside the worksheet.',
            )
            value = t.rows[+cell[2] - 1][i]
          } else {
            const i = col(t, raw)
            value = t.rows[row][i]
          }
        }
        return blank(value) ? f.missing : format(value, fmt)
      })
    }
    function resolve(f, page, icons) {
      if (f.mode === 'text') return short(text(f, page), 4000, 'the generated text')
      const { t, row } = locate(f)
      const v = t.rows[row][col(t, f.column)]
      ok(!blank(v), 'The linked cell is empty.')
      if (f.mode === 'icon') {
        ok(icons.has(f.original) && icons.has(String(v)), 'Use a library icon ID from Browse icons.')
        return String(v)
      }
      if (f.mode === 'fill' || f.mode === 'stroke') {
        ok(hex(v), 'Enter a #rrggbb color in the linked cell.')
        return v
      }
      const ratio = Math.max(0, Math.min(1, (number(v) - f.min) / (f.max - f.min)))
      if (f.mode === 'opacity') return ratio
      return (
        '#' +
        [1, 3, 5]
          .map((i) => {
            const n = (k) => parseInt(k.substring(i, i + 2), 16)
            return Math.round(n(f.low) + (n(f.high) - n(f.low)) * ratio)
              .toString(16)
              .padStart(2, '0')
          })
          .join('')
      )
    }
    return { resolve, text, locate }
  }
  const properties = {
    text: 'text',
    fill: 'color',
    stroke: 'stroke',
    tint: 'color',
    icon: 'key',
    opacity: 'opacity',
  }
  function capture(d) {
    if (!d?.things?.some((o) => o.field)) return
    return new Map(
      d.things
        .filter((o) => o.field)
        .map((o) => [o.id, [JSON.stringify(o.field), o[properties[o.field.mode]]]]),
    )
  }
  function refresh(d, icons, strict = false, before = null) {
    const result = { updated: 0, issues: [], icons: false, detached: 0 }
    const book = Publication.refresh(d)
    if (!Artboards.items(d).some((o) => o.field)) return result
    const engine = resolver(d, book)
    for (const page of Artboards.records(d))
      for (const o of page.things) {
        const f = o.field
        if (!f) continue
        const prop = properties[f.mode]
        let next
        delete o.fieldError
        if (o.running && o.folioHidden) continue
        try {
          next = engine.resolve(f, page, icons)
        } catch (e) {
          if (strict === true || (strict instanceof Set && strict.has(o.id)))
            throw Error((o.layerName || modes[f.mode]) + ' · ' + e.message)
          result.issues.push({ id: o.id, board: page.id, message: e.message })
          o.fieldError = e.message
          next =
            f.mode === 'text'
              ? f.missing
              : f.mode === 'icon'
                ? icons.has(f.original)
                  ? f.original
                  : o.key
                : f.mode === 'opacity'
                  ? 1
                  : '#aaaaaa'
        }
        const prior = before?.get(o.id)
        if (
          prior &&
          prior[0] === JSON.stringify(f) &&
          ((prior[1] !== o[prop] && o[prop] !== next) ||
            !Object.hasOwn(available(o), f.mode) ||
            o.symbol ||
            (f.mode === 'text' && (o.runs?.length || o.typeset?.marks?.length)))
        ) {
          delete o.field
          delete o.running
          delete o.runningAlign
          delete o.fieldError
          result.detached++
          continue
        }
        if (next === o[prop]) continue
        if (f.mode === 'text') {
          delete o.wraps
          delete o.runs
          if (o.typeset?.marks) delete o.typeset.marks
        }
        if (f.mode === 'icon') {
          delete o.parts
          delete o.partSets
          delete o.artFrame
          delete o.inkMap
          delete o.illustration
          delete o.iconName
          result.icons = true
        }
        o[prop] = next
        result.updated++
      }
    return result
  }

  const contextKeys = ['row', 'sheet', 'fixed', 'keyColumn', 'keyValue']
  function bind(items, options) {
    const { action = 'bind', field } = options
    ok(items.length && !items.some((o) => o.locked), 'Select unlocked artwork to edit data fields.')
    for (const o of items) {
      if (action === 'detach') {
        delete o.running
        delete o.runningAlign
        delete o.folioHidden
        delete o.field
        delete o.fieldError
        continue
      }
      if (action === 'record') {
        ok(o.field?.sheet, 'Choose layers connected to a worksheet first.')
        const next = { ...o.field }
        for (const k of contextKeys) if (Object.hasOwn(options, k)) next[k] = options[k]
        if (options.row != null && options.keyValue == null) delete next.keyValue
        if (!next.keyColumn) delete next.keyValue
        o.field = validate(next, o)
      } else {
        ok(action === 'bind', 'Choose a data field action.')
        const next = validate(field, o)
        if (next.mode === 'text')
          ok(
            !o.flow && !o.runs?.length && !o.typeset?.marks?.length,
            'Use a separate, uniformly formatted label. Keep mixed formatting in its own text box.',
          )
        ok(!o.symbol, 'Detach this layer from its symbol before assigning a data field.')
        o.field = next
      }
    }
    return items
  }

  const orderings = { across: 'Across, then down', down: 'Down, then across' }
  const origins = { tl: 'Top left', tr: 'Top right', bl: 'Bottom left', br: 'Bottom right' }
  const repeatKeys =
    'sheet start end step layout rows columns order origin margin gapX gapY scale linked name'.split(' ')
  function plan(d, items, a) {
    const pages = Artboards.records(d),
      page = pages.find((p) => p.id === Artboards.active(d))
    const { layout = 'pages', order = 'across', origin = 'tl', scale = 'fit', linked = true } = a
    ok(
      ['pages', 'grid'].includes(layout) &&
        Object.hasOwn(orderings, order) &&
        Object.hasOwn(origins, origin),
      'Choose a valid layout, order and starting corner.',
    )
    ok(
      ['fit', 'shrink', 'none'].includes(scale) && typeof linked === 'boolean',
      'Choose how to scale and whether to keep data links.',
    )
    const grid = layout === 'grid'
    const masters = d.masters ? MasterPages.locate(d) : new Map()
    const repeated = (grid && items.length ? items : page.things).filter((o) => !masters.has(o.id))
    const included = new Set(repeated.map((o) => o.id))
    const fixed = page.things.filter((o) => !included.has(o.id))
    const variable = repeated.filter((o) => o.field?.sheet && !o.field.fixed)
    const sheet = (d.sheets || []).find((t) => t.id === (a.sheet || variable[0]?.field.sheet))
    ok(sheet, 'Bind a text box or artwork layer to a worksheet first.')
    ok(
      variable.some((o) => o.field.sheet === sheet.id),
      'The repeated area needs at least one field using rows from ' + sheet.name + '.',
    )
    ok(!page.things.some((o) => o.flow), 'Unlink text stories before repeating this artboard.')
    const set = new Set(page.things.map((o) => o.id))
    for (const o of page.things) {
      for (const k of [
        o.from,
        o.to,
        o.pins?.frame,
        ...(o.clips || []).map((m) => m.source),
        ...(o.inset?.ids || []),
      ]) {
        ok(
          !set.has(k) || included.has(k) === included.has(o.id),
          'Include both ends of a connector, mask, detail inset or constraint in the repeated selection.',
        )
      }
    }
    const last = sheet.rows.length - 1
    const start = integer(a.start ?? 0, 0, last, 'a first row')
    const end = integer(a.end ?? last, start, last, 'a last row')
    const step = integer(a.step ?? 1, 1, 100000, 'the row step')
    const n = Math.floor((end - start) / step) + 1
    const cols = grid ? integer(a.columns ?? 2, 1, 24, 'a column count') : 1
    const rows = grid ? integer(a.rows ?? 2, 1, 24, 'a row count') : 1
    const span = cols * rows,
      count = Math.ceil(n / span)
    ok(
      count + pages.length <= 64,
      'This needs ' +
        count +
        ' new artboards. Choose fewer rows or more records per page. Projects hold up to 64 artboards.',
    )
    ok(
      repeated.length * Math.min(span, n) + fixed.length <= 1500,
      'Choose fewer records per artboard to stay within 1,500 layers.',
    )
    ok(
      Artboards.items(d).length + repeated.length * n + fixed.length * count <= 12000,
      'Use up to 12,000 layers across all artboards.',
    )
    const rowsize = (items) =>
      items.reduce(
        (b, o) =>
          b +
          (o.src?.length || 0) +
          (o.d?.length || 0) +
          (o.imageLab?.sources || []).reduce((n, s) => n + (s.bytes?.length || 0), 0),
        0,
      )
    ok(
      rowsize(repeated) * n + rowsize(fixed) * count <= 160 * 1024 * 1024,
      'Choose a smaller range for this artwork or reduce the size of embedded images.',
    )
    const margin = grid ? (a.margin ?? 30) : 0,
      xgap = grid ? (a.gapX ?? 16) : 0,
      ygap = grid ? (a.gapY ?? 16) : 0
    ok(
      [margin, xgap, ygap].every((v) => Number.isFinite(v) && v >= 0 && v <= 5000),
      'Use margins and gaps of 0–5,000 px.',
    )
    const w = (page.w - 2 * margin - (cols - 1) * xgap) / cols,
      h = (page.h - 2 * margin - (rows - 1) * ygap) / rows
    ok(w >= 10 && h >= 10, 'Reduce margins or cells to leave space for the artwork.')
    const geo = createGeometry()
    const b = geo.box(repeated)
    const fit = Math.min(w / Math.max(1, b.w), h / Math.max(1, b.h))
    const ratio = grid ? (scale === 'fit' ? fit : scale === 'none' ? 1 : Math.min(1, fit)) : 1
    ok(!grid || ratio <= fit + 1e-8, 'Choose Fit or Shrink so the artwork fits its cells.')
    ok(
      !grid || repeated.every((o) => !o.fs || (o.fs * ratio >= 4 && o.fs * ratio <= 700)),
      'This layout would make text smaller than 4 px or too large. Change the grid or text size.',
    )
    const records = Array.from({ length: n }, (_, i) => {
      const local = i % span
      let x = order === 'across' ? local % cols : Math.floor(local / rows)
      let y = order === 'across' ? Math.floor(local / cols) : local % rows
      if (origin[1] === 'r') x = cols - 1 - x
      if (origin[0] === 'b') y = rows - 1 - y
      const left = margin + x * (w + xgap),
        top = margin + y * (h + ygap)
      return {
        row: start + step * i,
        page: Math.floor(i / span),
        left,
        top,
        w,
        h,
        center: [left + w / 2, top + h / 2],
      }
    })
    return { repeated, fixed, sheet, count, n, records, linked, b, ratio, cols, rows, grid, source: page }
  }
  function generate(d, items, a, icons, preview = null) {
    const b = Artboards,
      geo = createGeometry()
    const spec = plan(d, items, a)
    const { repeated, fixed, sheet, count, n, records, linked, ratio, grid, source } = spec
    const entries = b
      .records(d)
      .map((p) => ({ ...p, things: p.things.map((o) => (o.field ? structuredClone(o) : o)) }))
    const newPages = [],
      ids = new Set(),
      mapped = []
    const title = a.name || '{{@sheet}} · {{@row}}'
    const names = new Set(entries.map((p) => p.name.toLowerCase()))
    const pattern = short(title, 250, 'the artboard naming pattern')
    const labels = resolver(d)
    if (preview != null) integer(preview, 0, count - 1, 'a preview page')
    for (let i = 0; i < count; i++) {
      const rows = records.filter((r) => r.page === i)
      const name = short(
        labels
          .text({ pattern, sheet: sheet.id, row: rows[0].row, missing: '—' }, source)
          .trim()
          .slice(0, 100),
        100,
        'each artboard name',
      )
      let suffix = 1,
        label = name
      while (names.has(label.toLowerCase())) label = name.slice(0, 91) + ' (' + ++suffix + ')'
      names.add(label.toLowerCase())
      const page = { ...source, id: 'board-' + crypto.randomUUID(), name: label, things: [] }
      delete page.section
      newPages.push(page)
      if (preview != null && i !== preview) continue
      if (grid) delete page.slices
      else if (page.slices) page.slices = page.slices.map((s) => ({ ...s, id: crypto.randomUUID() }))
      const outside = b.copy(fixed)
      page.things.push(...outside)
      for (const record of rows) {
        const copy = b.copy(repeated)
        for (const o of copy) {
          if (o.field?.sheet === sheet.id && !o.field.fixed) {
            o.field.row = record.row
            delete o.field.keyValue
          }
          if (grid && o.pins && !o.pins.frame) delete o.pins
        }
        if (grid) {
          geo.transform(copy, structuredClone(copy), spec.b, ratio, 0, record.center)
          if (copy.length > 1)
            LayerTree.wrap(copy, { id: crypto.randomUUID(), name: 'Row ' + (record.row + 1) })
        }
        page.things.push(...copy)
        mapped.push({ board: page.id, row: record.row, ids: copy.map((o) => o.id) })
      }
      Publication.remap(page.things, new Map(), new Map([[source.id, page.id]]))
      for (const o of page.things) ids.add(o.id)
      geo.connect(page.things)
    }
    const next = b.combine(d, [...entries, ...newPages], newPages[preview ?? 0].id)
    if (next.masters && linked) {
      for (const p of newPages)
        if (p.things.length)
          MasterPages.duplicated(
            next,
            { id: source.id, things: fixed },
            { id: p.id, things: p.things.slice(0, fixed.length) },
          )
      MasterPages.sync(next)
    }
    refresh(next, icons, ids)
    if (!linked) for (const p of newPages) for (const o of p.things) delete o.field
    return {
      doc: next,
      records: mapped,
      count,
      n,
      boards: newPages.map((p) => ({ id: p.id, name: p.name })),
    }
  }
  function guide() {
    return {
      modes,
      pageFields,
      orderings,
      origins,
      actions: ['bind', 'detach', 'record', 'generate'],
      fields: allowed,
      repeatOptions: repeatKeys,
      notes: [
        'Bind one field to each selected layer using {action:"bind",field:{mode:"text",sheet:"ID",row:0,pattern:"{{Sample}} · {{Mean|.2f}} ± {{SE|.2f}}"}}. Use plain, independent text frames. For page-only fields omit the sheet and row.',
        'Use exact column names, #1 for the first column, =B3 for a fixed cell, or @page, @letter, @artboard, @pages, @project, @sheet, @row. Printed numbers start at one. Use |.2f, |.3g, |.2e, |.1%, |p, |a, |A, |02, |upper or |lower to format a token. Missing cells show missing or —.',
        'For other modes set field.column. fill and stroke read #rrggbb. tint maps min..max to low..high colors. opacity maps min..max to 0..1. icon uses library IDs from browse_icons. Dynamic colors use native shapes or labels without gradient paint.',
        'Zero-based row is a table position. Set keyColumn to a unique column to follow a record by value after sorting. Use record to change row or sheet. detach freezes the current appearance.',
        'generate appends artboards and selects the first new page. It keeps the template intact. Use sheet, zero-based start and inclusive end, step, name pattern and linked (default true). Fields marked fixed or connected to other tables stay on their original records.',
        'layout pages repeats the active artboard once per row. layout grid repeats the selected layers or the whole artboard when ids is empty. Remaining layers are copied once per page behind the grid. Set rows, columns, order, origin, margin, gapX, gapY and scale (fit, shrink or none).',
      ],
    }
  }
  return {
    modes,
    pageFields,
    properties,
    capture,
    available,
    validate,
    format,
    letters,
    resolver,
    bind,
    refresh,
    plan,
    generate,
    orderings,
    origins,
    repeatKeys,
    guide,
  }
})()
