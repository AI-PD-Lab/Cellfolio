// Linked fields and record layouts use the same project and calculation
// paths as the artboard manager. Cancel leaves imported tables uncommitted.
const FieldEditor = (() => {
  const F = DataFields,
    B = Artboards,
    W = Worksheets
  const option = (id, title, selected) =>
    '<option value="' +
    esc(String(id)) +
    '" ' +
    (String(id) === String(selected) ? 'selected' : '') +
    '>' +
    esc(title) +
    '</option>'
  const list = (key, title, value, entries) =>
    '<label>' +
    title +
    '<select data-df="' +
    key +
    '">' +
    entries.map(([v, t]) => option(v, t, value)).join('') +
    '</select></label>'
  const select = (key, title, value, values) => list(key, title, value, Object.entries(values))
  const input = (key, title, value, type = 'text', extra = '') =>
    '<label>' +
    title +
    '<input data-df="' +
    key +
    '" type="' +
    type +
    '" ' +
    extra +
    ' value="' +
    esc(String(value ?? '')) +
    '"></label>'
  const number = (key, title, value, min, max) =>
    input(key, title, value, 'number', 'step="1" min="' + min + '" max="' + max + '"')
  const check = (key, title, v) =>
    '<label class="saveLook"><input type="checkbox" data-df="' +
    key +
    '" ' +
    (v ? 'checked' : '') +
    '>' +
    title +
    '</label>'
  const row = (...body) => '<div class="dfRow">' + body.join('') + '</div>'
  const btn = (k, g, n, icon = false, off = false) =>
    '<button type="button" class="border" data-dfc="' +
    k +
    '" title="' +
    esc(n) +
    '" aria-label="' +
    esc(n) +
    '" ' +
    (off ? ' disabled' : '') +
    '>' +
    ico(g) +
    (icon ? '' : esc(n)) +
    '</button>'
  const tip = (s) => '<p class="sub">' + esc(s) + '</p>'
  const fmt = {
    '': 'As entered',
    '.1f': '1 decimal',
    '.2f': '2 decimals',
    '.3f': '3 decimals',
    '.3g': '3 significant digits',
    '.2e': 'Scientific notation',
    '.0%': 'Percentage',
    '.1%': '% · 1 decimal',
    p: 'P value',
    upper: 'Uppercase',
    lower: 'Lowercase',
  }
  const token = (name, format) => '{{' + name + (format ? '|' + format : '') + '}}'
  const tokenName = (s, i) =>
    s.length > 200 || s.trim() !== s || /[|{}\n\r]/.test(s) || /^(@|#|=)/.test(s) ? '#' + (i + 1) : s

  function open(repeat = false, selected = one()) {
    if (typeSession && !endType()) return
    if (!doc.things.includes(selected) || selected?.locked || selected?.symbol) selected = null
    const book = structuredClone(doc),
      choices = book.things.filter((o) => !o.locked && !o.symbol)
    const source = current().map((o) => o.id)
    const n = book.things.filter((o) => o.field?.sheet && !o.field.fixed).length
    let newId = crypto.randomUUID(),
      dirty = false,
      created = 0
    const pending = new Set()
    let fresh = {
      id: newId,
      kind: 'text',
      x: doc.w * 0.12,
      y: doc.h * 0.4,
      w: doc.w * 0.76,
      h: Math.max(58, doc.h * 0.14),
      fs: Math.min(42, Math.max(15, Math.round(doc.w / 35))),
      color: '#30324d',
      layerName: 'Linked label',
      text: 'Value',
      rot: 0,
      opacity: 1,
    }
    const target = () => choices.find((o) => o.id === layer) || fresh
    const sheet = (id) => book.sheets?.find((t) => t.id === id)
    const firstData = book.things.find((o) => o.field?.sheet && !o.field.fixed)?.field
    let layer = choices.find((o) => o.id === selected?.id)?.id || newId
    if (repeat && !n) repeat = false
    let active = repeat ? 'repeat' : 'bind',
      page = 0,
      mode = 'text',
      value = {},
      format = '',
      showOrder = true,
      zoom = false,
      timer,
      proposed = null,
      tick = 0
    let lastSheet = selected?.field?.sheet || firstData?.sheet || book.sheets?.[0]?.id || ''
    let spec = {
      sheet: firstData?.sheet || lastSheet,
      layout: 'pages',
      start: 0,
      end: 0,
      step: 1,
      rows: 2,
      columns: 2,
      margin: 26,
      gapX: 18,
      gapY: 18,
      scale: 'fit',
      origin: 'tl',
      order: 'across',
      linked: true,
      name: '{{@sheet}} · {{@row}}',
      selection: false,
    }
    spec.end = Math.max(0, (sheet(spec.sheet)?.rows.length || 1) - 1)
    const activeSheet = () => sheet(active === 'bind' ? value.sheet : spec.sheet)
    const sourceLabel = (o) => layerCaption(o).slice(0, 51) + ' · #' + (book.things.indexOf(o) + 1)
    function init() {
      dirty = false
      const o = target(),
        saved = o.field
      mode =
        saved?.mode ||
        (o.kind === 'text' && !o.flow
          ? 'text'
          : F.available(o).tint
            ? 'tint'
            : o.kind === 'icon' && !o.parts
              ? 'icon'
              : 'opacity')
      const id = saved?.sheet || lastSheet
      value = {
        mode,
        sheet: saved && !saved.sheet ? '' : id,
        row: 0,
        pattern: o === fresh ? '{{@artboard}}' : '',
        missing: '—',
        fixed: false,
        min: 0,
        max: 1,
        low: '#e8edf9',
        high: '#5949b7',
        column: sheet(id)?.headers[0] || '',
        ...saved,
      }
      if (!saved && mode === 'text') {
        if (o !== fresh && /\{\{[^{}]+\}\}/.test(o.text)) value.pattern = o.text
        else if (sheet(id)) value.pattern = token(tokenName(sheet(id).headers[0], 0))
        else if (o !== fresh) value.pattern = o.text + ' · {{@page}}'
      }
      if (!saved && sheet(id) && mode === 'icon')
        value.column = sheet(id).headers.find((v) => /icon|asset/i.test(v)) || value.column
    }
    init()
    modal(
      'Fields & data merge',
      '<div class="modelStudio dfEditor"><div class="dfMain"><div class="dfBar"><div>' +
        btn('bind', 'braces', 'Data field') +
        btn('repeat', 'layout-grid', 'Repeat records') +
        '</div>' +
        btn('zoom', 'focus', 'Zoom to selected layer', true) +
        '</div><div id="dfCanvas"></div>' +
        '<div class="dfBar"><b id="dfState"></b><div>' +
        btn('prev', 'chevron-left', 'Previous', true) +
        '<span id="dfPage"></span>' +
        btn('next', 'chevron-right', 'Next', true) +
        '</div></div>' +
        '<div id="dfGrid"></div></div><div id="dfSide"><div id="dfForm"></div><p role="alert" id="dfError"></p></div></div>' +
        '<input id="dfFile" type="file" accept=".csv,.tsv,.txt" hidden>',
      'Apply field',
    )
    const body = $('#dialog .dfEditor'),
      controls = $('#dfForm'),
      canvas = $('#dfCanvas'),
      state = $('#dfState'),
      grid = $('#dfGrid'),
      error = $('#dfError')
    const form = body.closest('form'),
      submit = form.querySelector('button.primary')
    const command = (k) => body.querySelector('[data-dfc="' + k + '"]')
    const control = (k) => body.querySelector('[data-df="' + k + '"]')
    const showError = (e) => {
      error.textContent = e.message || String(e)
      if (!proposed) submit.disabled = true
    }
    const chooseSheet = (id, optional) =>
      list('sheet', 'Worksheet', id, [
        ...(optional || !book.sheets?.length
          ? [['', optional ? 'Page fields only' : 'Choose a worksheet']]
          : []),
        ...(book.sheets || []).map((t) => [t.id, t.name + ' · ' + t.rows.length + ' rows']),
      ])
    const tableBar = () =>
      '<div class="dfLinks">' +
      btn('file', 'file-up', 'CSV or TSV') +
      btn('paste', 'clipboard', 'Paste table') +
      '</div>'
    function renderField() {
      const o = target(),
        t = activeSheet()
      const selected = list('layer', 'Layer', layer, [
        [newId, '+ New linked label'],
        ...choices.map((o) => [o.id, sourceLabel(o)]),
      ])
      const modePick = select('mode', 'Change', mode, F.available(o))
      const source = chooseSheet(value.sheet, mode === 'text') + tableBar()
      const rows = t
        ? row(
            number('row', 'Row', value.row + 1, 1, t.rows.length),
            list('keyColumn', 'Follow by', value.keyColumn || '', [
              ['', 'Row position'],
              ...t.headers.map((n) => [n, 'ID · ' + n]),
            ]),
          )
        : ''
      const text =
        '<label>Label pattern<textarea data-df="pattern" rows="3" maxlength="4000" spellcheck="false">' +
        esc(value.pattern) +
        '</textarea></label>' +
        '<div class="dfFields">' +
        Object.keys(F.pageFields)
          .filter((k) => t || !['@row', '@sheet'].includes(k))
          .map(
            (k) => '<button type="button" data-dfc="token:' + k + '">' + esc(F.pageFields[k]) + '</button>',
          )
          .join('') +
        '</div>' +
        (t
          ? row(
              select('format', 'Insert values as', format, fmt),
              input('missing', 'Empty cell', value.missing),
            )
          : '') +
        tip(
          t
            ? 'Select a column heading below the preview to insert a field. Select a value to insert a fixed cell.'
            : 'Insert page fields at the text cursor. Values update with the project.',
        )
      const column = t
        ? select(
            'column',
            'Column',
            value.column,
            Object.fromEntries(t.headers.map((v, i) => [tokenName(v, i), v])),
          )
        : ''
      const scale = ['opacity', 'tint'].includes(mode)
        ? row(
            input('min', mode === 'opacity' ? '0% at' : 'Low at', value.min, 'number', 'step="any"'),
            input('max', mode === 'opacity' ? '100% at' : 'High at', value.max, 'number', 'step="any"'),
          ) +
          (mode === 'tint'
            ? row(
                input('low', 'Low color', value.low, 'color'),
                input('high', 'High color', value.high, 'color'),
              )
            : '')
        : ''
      const other =
        column +
        scale +
        tip(
          mode === 'icon'
            ? 'This column must contain Cellfolio library IDs. Right-click a library icon to copy its ID.'
            : mode === 'tint' || mode === 'opacity'
              ? 'Values outside the chosen interval use the closest endpoint.'
              : 'Supply six-digit color codes, for example #7F62BD.',
        )
      return (
        row(selected, modePick) +
        '<div class="dfHint"><span id="dfPending"></span>' +
        btn('reset', 'rotate-ccw', 'Discard current field edits', true) +
        '</div>' +
        source +
        rows +
        (mode === 'text' ? text : other) +
        (t ? check('fixed', 'Keep this record when repeating', value.fixed) : '') +
        (o.field ? btn('detach', 'unlink', 'Keep value and detach') : '')
      )
    }
    function renderRepeat() {
      const t = activeSheet(),
        n = t?.rows.length || 1
      const g = spec.layout === 'grid'
      return (
        chooseSheet(spec.sheet, false) +
        (book.things.some((o) => o.field?.sheet === spec.sheet && !o.field.fixed)
          ? ''
          : tip('First add a field connected to this worksheet.')) +
        row(
          number('start', 'First row', spec.start + 1, 1, n),
          number('end', 'Last row', spec.end + 1, 1, n),
          number('step', 'Step', spec.step, 1, 100000),
        ) +
        select('layout', 'Create', spec.layout, {
          pages: 'One artboard per record',
          grid: 'Grid of records on each artboard',
        }) +
        (g
          ? (source.length
              ? check('selection', 'Repeat only selected layers (' + source.length + ')', spec.selection)
              : '') +
            row(
              number('columns', 'Columns', spec.columns, 1, 24),
              number('rows', 'Rows', spec.rows, 1, 24),
              number('margin', 'Margin (px)', spec.margin, 0, 5000),
            ) +
            row(
              number('gapX', 'Column gap (px)', spec.gapX, 0, 5000),
              number('gapY', 'Row gap (px)', spec.gapY, 0, 5000),
            ) +
            row(
              select('origin', 'Start', spec.origin, F.origins),
              select('order', 'Order', spec.order, F.orderings),
            ) +
            select('scale', 'Artwork size', spec.scale, {
              fit: 'Fit each cell',
              shrink: 'Shrink if needed',
              none: 'Keep original size',
            }) +
            check('showOrder', 'Preview row numbers', showOrder)
          : '') +
        input('name', 'Artboard naming pattern', spec.name, 'text', 'maxlength="250"') +
        check('linked', 'Keep worksheet fields live', spec.linked) +
        tip(
          'New artboards are added after the last page. Your original stays in the project.' +
            (g && spec.selection ? ' Other layers are copied once per page, behind the grid.' : ''),
        )
      )
    }
    function pendingLabel() {
      const p = body.querySelector('#dfPending')
      if (p)
        p.textContent = pending.size
          ? pending.size + (pending.size === 1 ? ' field ready' : ' fields ready') + ' · Apply to save all'
          : 'Choose another layer to link more fields.'
    }
    function stage() {
      if (active !== 'bind' || !dirty) return true
      try {
        const draft = project(false)
        const targetLayer = target()
        if (layer === newId) {
          choices.push(draft.o)
          book.things.push(draft.o)
          newId = crypto.randomUUID()
          created++
          fresh = {
            ...fresh,
            id: newId,
            y: Math.min(doc.h - fresh.h, doc.h * 0.4 + created * (fresh.h + 5)),
          }
        } else {
          const n = book.things.indexOf(targetLayer)
          book.things[n] = draft.o
          choices[choices.indexOf(targetLayer)] = draft.o
        }
        if (draft.o.field.sheet && !draft.o.field.fixed) {
          spec.sheet = draft.o.field.sheet
          spec.end = sheet(spec.sheet).rows.length - 1
        }
        pending.add(layer)
        dirty = false
        init()
        return true
      } catch (e) {
        showError(e)
        return false
      }
    }
    function render() {
      for (const k of ['bind', 'repeat']) command(k).setAttribute('aria-pressed', String(active === k))
      command('zoom').hidden = active !== 'bind'
      controls.innerHTML = active === 'bind' ? renderField() : renderRepeat()
      pendingLabel()
      icons()
      draw()
    }
    function table() {
      const t = activeSheet()
      if (!t) {
        grid.innerHTML = tip('Connect a worksheet to add data, calculation results or image measurements.')
        return
      }
      const at = active === 'bind' ? value.row : (proposed?.record ?? spec.start)
      const first = Math.max(0, Math.min(t.rows.length - 5, at - 2)),
        last = Math.min(t.rows.length, first + 5)
      const hit = value.column
      grid.innerHTML =
        '<table><thead><tr><th></th>' +
        t.headers
          .map(
            (v, i) =>
              '<th><button data-dfc="col:' +
              i +
              '" type="button" title="' +
              esc(v) +
              '">' +
              esc(v) +
              '</button></th>',
          )
          .join('') +
        '</tr></thead><tbody>' +
        t.rows
          .slice(first, last)
          .map(
            (r, z) =>
              '<tr class="' +
              (z + first === at ? 'chosen' : '') +
              '"><th><button data-dfc="row:' +
              (z + first) +
              '" type="button">' +
              (z + first + 1) +
              '</button></th>' +
              r
                .map(
                  (v, i) =>
                    '<td' +
                    (mode !== 'text' && active === 'bind' && hit === tokenName(t.headers[i], i)
                      ? ' class="chosen"'
                      : '') +
                    '><button type="button" title="' +
                    esc(String(v ?? '')) +
                    '" data-dfc="cell:' +
                    (z + first) +
                    ':' +
                    i +
                    '">' +
                    esc(String(v ?? '–')) +
                    '</button></td>',
                )
                .join('') +
              '</tr>',
          )
          .join('') +
        '</tbody></table>'
    }
    function binding() {
      const opt = { mode }
      if (value.sheet) {
        Object.assign(opt, { sheet: value.sheet, row: value.row, fixed: value.fixed })
        if (value.keyColumn) opt.keyColumn = value.keyColumn
      }
      if (mode === 'text') Object.assign(opt, { pattern: value.pattern, missing: value.missing })
      else opt.column = value.column
      if (['tint', 'opacity'].includes(mode)) Object.assign(opt, { min: value.min, max: value.max })
      if (mode === 'tint') Object.assign(opt, { low: value.low, high: value.high })
      return opt
    }
    function project(full) {
      if (active === 'repeat') {
        const { selection, ...options } = spec
        const subjects =
          spec.layout === 'grid' && selection ? book.things.filter((o) => source.includes(o.id)) : []
        const plan = F.plan(book, subjects, options)
        page = Math.min(plan.count - 1, Math.max(0, page))
        const data = engine.mergeRecords(book, subjects, options, full ? null : page)
        const records = plan.records.filter((r) => r.page === page)
        return { ...data, records, record: records[0].row, select: [] }
      }
      const o = clone(target())
      F.bind([o], { field: binding() })
      const work = { ...book, things: book.things.slice() }
      if (layer === newId) work.things.push(o)
      else work.things[work.things.findIndex((v) => v.id === layer)] = o
      engine.refreshFields(work, new Set([o.id]))
      return { doc: work, select: [o.id], o }
    }
    async function draw() {
      const current = ++tick
      clearTimeout(timer)
      error.textContent = ''
      proposed = null
      submit.disabled = true
      canvas.innerHTML = ''
      const single = active === 'bind',
        t = activeSheet(),
        o = target()
      submit.textContent = single
        ? o === fresh
          ? 'Insert linked label'
          : 'Apply field'
        : 'Create artboards'
      state.textContent = ''
      command('zoom').setAttribute('aria-pressed', String(zoom))
      try {
        const p = project(false)
        proposed = p
        const v = p.doc
        if (v.things.some((o) => o.key)) await loadDoc(v)
        if (current !== tick || !body.isConnected) return
        const focus = single && zoom ? geo.box([p.o]) : null
        const margin = focus ? Math.max(focus.w, focus.h) * 0.14 + 8 : 0
        const box = focus
          ? [focus.x - margin, focus.y - margin, focus.w + margin * 2, focus.h + margin * 2]
          : [0, 0, v.w, v.h]
        const overlays =
          !single && spec.layout === 'grid' && showOrder
            ? p.records
                .map((r) => {
                  const fs = Math.min(v.w / 35, r.h / 6, r.w / 5)
                  return (
                    '<g transform="translate(' +
                    r.left +
                    ' ' +
                    r.top +
                    ')"><rect width="' +
                    r.w +
                    '" height="' +
                    r.h +
                    '" stroke="#8363ca" stroke-opacity=".5" stroke-dasharray="6 4" stroke-width="1" vector-effect="non-scaling-stroke" fill="none"/><rect width="' +
                    fs * 1.95 +
                    '" height="' +
                    fs * 1.4 +
                    '" fill="#644bc1" rx="' +
                    fs * 0.23 +
                    '"/><text x="' +
                    fs * 0.97 +
                    '" y="' +
                    fs +
                    '" font-family="Arial" text-anchor="middle" fill="white" font-size="' +
                    fs * 0.85 +
                    '">' +
                    (r.row + 1) +
                    '</text></g>'
                  )
                })
                .join('')
            : ''
        canvas.innerHTML =
          '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' +
          box.join(' ') +
          '"><rect x="' +
          box[0] +
          '" y="' +
          box[1] +
          '" width="' +
          box[2] +
          '" height="' +
          box[3] +
          '" fill="' +
          (v.paper || '#ffffff') +
          '"/>' +
          Insets.bind(v.things)
            .map((o) => svgThing(o, false))
            .join('') +
          overlays +
          '</svg>'
        state.textContent = single
          ? mode === 'text'
            ? p.o.text
            : mode === 'icon'
              ? p.o.key
              : String(p.o[F.properties[mode]])
          : p.n + ' records · ' + p.count + ' new ' + (p.count === 1 ? 'artboard' : 'artboards')
        state.title = state.textContent
        const count = single ? t?.rows.length || 1 : p.count
        const at = single ? value.row : page
        command('prev').disabled = at === 0
        command('next').disabled = at >= count - 1
        $('#dfPage').textContent = (single ? 'Row ' : 'Page ') + (at + 1) + ' / ' + count
        if (!t && single) $('#dfPage').textContent = 'Page field'
        submit.textContent = single
          ? submit.textContent
          : 'Create ' + p.count + (p.count === 1 ? ' artboard' : ' artboards')
        if (single && pending.size) submit.textContent = 'Apply fields'
        submit.disabled = false
      } catch (e) {
        if (current !== tick) return
        proposed = null
        showError(e)
      }
      table()
    }

    function insert(name, f = '') {
      const el = active === 'bind' ? control('pattern') : control('name')
      if (!el) return
      const text = token(name, f)
      const a = el.selectionStart,
        b = el.selectionEnd
      el.focus()
      el.setRangeText(text, a, b, 'end')
      if (active === 'bind') {
        value.pattern = el.value
        dirty = true
      } else spec.name = el.value
      draw()
    }
    function importData(text, title) {
      const rows = W.fromGrid(W.parse(text))
      if (!rows.rows.length) throw Error('Include a heading row and at least one data row.')
      const t = W.asSheet(rows, title.slice(0, 118) || 'Data', crypto.randomUUID())
      book.sheets = [...(book.sheets || []), t]
      lastSheet = t.id
      dirty = true
      value.sheet = t.id
      value.row = 0
      value.keyColumn = ''
      value.column = tokenName(t.headers[0], 0)
      if (mode === 'text' && (target() === fresh || !value.pattern)) value.pattern = token(value.column)
      spec.sheet = t.id
      spec.start = 0
      spec.end = t.rows.length - 1
      render()
    }
    $('#dfFile').onchange = async (e) => {
      try {
        const f = e.target.files[0]
        if (!f) return
        e.target.value = ''
        if (f.size > 20 * 1024 * 1024) throw Error('Choose a CSV or TSV file under 20 MB.')
        const raw = await f.text()
        if (body.isConnected) importData(raw, f.name.replace(/\.\w+$/, ''))
      } catch (e) {
        showError(e)
      }
    }
    body.onclick = (e) => {
      const action = e.target.closest('button')?.dataset.dfc
      if (!action) return
      const [k, i, j] = action.split(':')
      if (k === 'file') return $('#dfFile').click()
      if (k === 'paste') {
        controls.innerHTML =
          '<label>Paste a table with column headings<textarea id="dfPaste" rows="10"></textarea></label>' +
          input('title', 'Worksheet name', 'Data') +
          row(btn('cancelPaste', 'x', 'Cancel'), btn('import', 'table', 'Add worksheet'))
        icons()
        $('#dfPaste').focus()
        submit.disabled = true
        return
      }
      if (k === 'cancelPaste') return render()
      if (k === 'import') {
        try {
          importData($('#dfPaste').value, control('title').value)
        } catch (e) {
          showError(e)
        }
        return
      }
      if (k === 'reset') {
        init()
        render()
        return
      }
      if (k === 'bind' || k === 'repeat') {
        if (k !== active && !stage()) return
        active = k
        page = 0
        render()
        return
      }
      if (k === 'detach') {
        try {
          const next = engine.author.edit(book, [
            { op: 'dataField', ids: [layer], options: { action: 'detach' } },
          ])
          dialog.close()
          change(() => {
            doc = next.doc
            sel = next.selection
          })
        } catch (e) {
          showError(e)
        }
        return
      }
      if (k === 'zoom') {
        zoom = !zoom
        return draw()
      }
      if (k === 'prev' || k === 'next') {
        const dx = k === 'next' ? 1 : -1
        if (active === 'bind') {
          dirty = true
          value.row = Math.max(0, Math.min((activeSheet()?.rows.length || 1) - 1, value.row + dx))
          if (control('row')) control('row').value = value.row + 1
        } else page += dx
        return draw()
      }
      if (k === 'token') return insert(i)
      if (k === 'row') {
        if (active === 'repeat') {
          spec.start = +i
          page = 0
        } else {
          value.row = +i
          dirty = true
        }
        return render()
      }
      if (k === 'col' || k === 'cell') {
        const t = activeSheet()
        const pos = +(k === 'col' ? i : j),
          n = tokenName(t.headers[pos], pos)
        if (active === 'repeat') return insert(n)
        if (mode === 'text') return insert(k === 'col' ? n : '=' + W.column(pos) + (+i + 1), format)
        dirty = true
        value.column = n
        if (k === 'cell') value.row = +i
        render()
      }
    }
    controls.oninput = (e) => {
      const el = e.target,
        k = el.dataset.df
      if (!k || k === 'title') return
      let v =
        el.type === 'checkbox'
          ? el.checked
          : el.type === 'number'
            ? el.value === ''
              ? NaN
              : +el.value
            : el.value
      if (k === 'layer') {
        const adding = v === newId
        if (!stage()) {
          el.value = layer
          return
        }
        layer = adding ? newId : v
        init()
        render()
        return
      }
      if (active === 'bind' && k !== 'format') dirty = true
      if (k === 'mode') {
        mode = v
        render()
        return
      }
      if (k === 'format') {
        format = v
        return
      }
      if (k === 'showOrder') {
        showOrder = v
        return draw()
      }
      if (['row', 'start', 'end'].includes(k)) v -= 1
      const data = active === 'bind' ? value : spec
      data[k] = v
      if (k === 'sheet') {
        lastSheet = v
        const t = sheet(v)
        if (active === 'bind') {
          value.row = 0
          value.keyColumn = ''
          if (t) {
            value.column = tokenName(t.headers[0], 0)
            if (!value.pattern || (value.pattern === '{{@artboard}}' && target() === fresh))
              value.pattern = token(value.column)
          }
        }
        spec.start = 0
        spec.sheet = v || firstData?.sheet || ''
        spec.end = Math.max(0, (sheet(spec.sheet)?.rows.length || 1) - 1)
        page = 0
        render()
        return
      }
      if (k === 'layout') {
        page = 0
        return render()
      }
      if (active === 'repeat') page = 0
      tick++
      clearTimeout(timer)
      submit.disabled = true
      timer = setTimeout(draw, k === 'pattern' || k === 'name' ? 120 : 30)
    }
    form.onsubmit = (e) => {
      e.preventDefault()
      if (submit.disabled) return
      try {
        const p = project(true)
        const updated = engine.validate(p.doc)
        dialog.close()
        if (active === 'repeat') applyBoard(updated)
        else {
          change(() => {
            doc = updated
            sel = p.select
          })
          loadDoc(doc)
            .then(canvas)
            .catch(() => toast('One of the linked icons is unavailable.'))
        }
      } catch (e) {
        showError(e)
      }
    }
    dialog.addEventListener(
      'close',
      () => {
        clearTimeout(timer)
        tick++
      },
      { once: true },
    )
    render()
  }
  function iconInfo(o) {
    const item = byId[o.id]
    if (!item) return
    modal(
      nameOf(item),
      '<div class="dfInfo"><img id="dfIcon" alt=""><label>Library ID<input id="dfKey" readonly value="' +
        esc(item.id) +
        '"></label>' +
        tip(credit(item)) +
        tip('Use this ID in a worksheet to change an icon with Data fields.') +
        '</div>',
      'Copy ID',
      () => {
        navigator.clipboard
          .writeText(item.id)
          .then(() => toast('Copied ' + item.id))
          .catch(() => toast('Library ID · ' + item.id))
      },
    )
    const el = $('#dfIcon')
    loadIcon(item.id)
      .then((src) => (el.src = src))
      .catch(() => {})
    $('#dfKey').select()
  }
  return { open, iconInfo }
})()
acts.dataField = () => FieldEditor.open()
acts.mergeRecords = () => FieldEditor.open(true)
