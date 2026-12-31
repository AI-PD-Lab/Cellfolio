// Compare views using the same calculation, drawing and placement code as MCP.
// Keep inputs local to this dialog. No worksheet, graph or artboard is saved
// until the entire selection is ready and the user accepts it.
const ExploreUI = (() => {
  const D = DataExplorer
  const text = (value) => esc(String(value ?? ''))
  const icons = (root) => lucide.createIcons({ root })
  const button = (cmd, icon, label, cls = 'border', small = false) =>
    `<button type="button" class="${cls}" data-ge="${cmd}" title="${text(label)}" aria-label="${text(label)}">${icon ? ico(icon) : ''}${small ? '' : text(label)}</button>`
  const field = (key, label, items, selected, title = '') =>
    `<label class="geField" title="${text(title || label)}">${text(label)}<select data-f="${key}">${items.map(([v, s]) => `<option value="${text(v)}"${String(v) === String(selected) ? ' selected' : ''}>${text(s)}</option>`).join('')}</select></label>`
  const check = (key, label, v, disabled = false) =>
    `<label class="geCheck"><input data-f="${key}" type="checkbox" ${v ? 'checked' : ''} ${disabled ? 'disabled' : ''}>${text(label)}</label>`
  const hint = (msg) => `<p class="geHint">${text(msg)}</p>`
  function picture(entry, preset) {
    const chart = D.graphical(entry, preset)
    const [w, h] = ScienceData.sizes(chart)
    const art = engine.item('chart', 0, 0, w, h, { chart })
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgDoc({ w, h, things: [art] }))
  }
  function example() {
    // All values are illustrative. No random state is stored in the document.
    const rows = Array.from({ length: 36 }, (_, i) => {
      const t = Math.floor(i / 3),
        series = i % 3
      return [
        t + 1,
        ['A', 'B', 'C'][series],
        +(5 + series * 1.6 + t * 0.43 + Math.cos(i * 5) * 1.15).toFixed(2),
        +(10 - series * 0.75 - t * 0.28 + Math.sin(i * 3.1 + 2) * 1.3).toFixed(2),
      ]
    })
    return { headers: ['Time (min)', 'Group', 'Signal', 'Intensity'], rows }
  }
  function unique(base, label) {
    return Worksheets.unique([
      ...(base.sheets || []).map((s) => s.name),
      String(label || 'Worksheet')
        .replace(/[\x00-\x1f]/g, ' ')
        .slice(0, 110),
    ]).at(-1)
  }
  function selectedSheet() {
    const t = sel.length === 1 && one()
    return t?.chart?.link?.sheet || t?.table?.link?.sheet || t?.field?.sheet
  }
  function open(config = {}) {
    if ($('#graphExplorer')?.open) return
    const base = doc,
      start = activeDraft,
      revision = saveIteration
    const root = document.createElement('dialog')
    root.id = 'graphExplorer'
    root.setAttribute('aria-labelledby', 'geTitle')
    const pageOk = D.canUsePage(base)
    let tab = config.tab || 'views',
      sheet,
      snapshot,
      data,
      roles,
      plan,
      choices = [],
      notes = [],
      ready = false,
      task,
      sourceTask,
      workbook,
      origin = '',
      rendered,
      expanded
    let sample,
      extra,
      extraNotes = [],
      draftLabel = 'Pasted data',
      draftText = '',
      settings = {}
    const results = new Map()
    const sources = base.sheets || []
    const layout = {
      preset: 'paper',
      destination: pageOk ? 'page' : 'board',
      labels: 'lower',
      columns: 0,
      slices: false,
      frames: false,
      animate: false,
      ...config.layout,
    }
    const q = (s) => root.querySelector(s)
    const cmd = (k) => q('[data-ge="' + k + '"]')
    const f = (k) => q('[data-f="' + k + '"]')
    const here = () => root.open && root.isConnected
    const current = () =>
      doc === base &&
      activeDraft === start &&
      saveIteration === revision &&
      snapshot === JSON.stringify(sheet) &&
      (!sources.includes(sheet) || doc.sheets?.includes(sheet))
    root.innerHTML = `<div class="geHead">
        <div class="geTitle"><span>${ico('panels-top-left')}</span><div><h2 id="geTitle">Compare graphs</h2><p>Preview and arrange linked panels</p></div></div>
        <div class="geTabs" role="group" aria-label="Preview">${button('views', 'chart-no-axes-combined', 'Graphs', '')}${button('layout', 'layout-grid', 'Page layout', '')}${button('sheet', 'table-2', 'Data', '')}</div>
        <div class="geRight">${button('close', 'x', 'Close without placing', 'geIcon', true)}</div>
      </div>
      <div class="geBody">
        <div class="geRail">
          <div class="geSource">
            <div id="gePick"></div>
            <div class="gePair">${button('paste', 'clipboard-paste', 'Paste')}${button('file', 'folder-open', 'Open file')}</div>
            <input id="geFile" type="file" accept=".csv,.tsv,.txt,.xlsx,.xls,.pzfx,.prism,.prismt" hidden>
            <div id="geStats"></div>
          </div>
          <div id="geRoles"></div>
        </div>
        <div class="geDesk">
          <div class="geIntro"></div>
          <div class="geContent"></div>
          <div id="geTray"></div>
        </div>
      </div>
      <div class="geFoot">
        <div class="geStatus" role="status" aria-live="polite"></div>
        ${button('back', '', 'Cancel', '')}${button('place', 'plus', 'Add panels', 'primary')}
      </div>`
    document.body.append(root)
    const content = q('.geContent'),
      intro = q('.geIntro'),
      tray = q('#geTray'),
      side = q('#geRoles')
    function status(message, error = false) {
      const el = q('.geStatus')
      el.textContent = message || ''
      el.classList.toggle('geError', error)
    }
    function create(t, label, source) {
      return Worksheets.asSheet(t, unique(base, label), id(), {
        origin: String(source || label).slice(0, 200),
      })
    }
    function showSources() {
      const options = sources.map((t, i) => ['saved-' + i, t.name])
      if (extra) options.unshift(['input', extra.name])
      options.push(['example', 'Example · simulated signals'])
      if (!sheet) options.unshift(['', 'Choose a worksheet…'])
      q('#gePick').innerHTML = field(
        'source',
        'Worksheet',
        options,
        !sheet
          ? ''
          : sheet === sample
            ? 'example'
            : sheet === extra
              ? 'input'
              : 'saved-' + sources.indexOf(sheet),
      )
      q('#geStats').innerHTML = data
        ? `<p>${data.rows.toLocaleString()} ${data.rows === 1 ? 'row' : 'rows'} · ${data.columns.length} ${data.columns.length === 1 ? 'column' : 'columns'}${data.missing ? ' · ' + data.missing.toLocaleString() + ' empty' : ''}</p>` +
          (sheet === sample ? hint('Simulated data. Paste or open your own table to replace it.') : '')
        : ''
    }
    function use(t, first = false) {
      const profile = t && D.profile(t)
      const suggested = t && D.suggest(t, first ? config.roles : undefined, profile)
      task?.abort()
      sourceTask?.abort()
      expanded = null
      sheet = t
      snapshot = JSON.stringify(t)
      data = profile
      notes = sheet && sheet === extra ? extraNotes : []
      plan = suggested
      roles = plan?.roles
      results.clear()
      choices = plan
        ? first && config.views
          ? D.choose(plan, config.views).map((v) => v.id)
          : D.recommended(plan)
        : []
      if (!first) {
        tab = 'views'
        layout.columns = 0
      }
      if (!sheet || (!choices.length && tab === 'layout')) tab = 'views'
      showSources()
      status('')
      update()
      preview()
    }
    function chooseSource(value) {
      if (value === 'example') {
        sample ??= create(example(), 'Simulated signals', 'Simulated example')
        use(sample)
      } else use(value === 'input' ? extra : value.startsWith('saved-') ? sources[+value.slice(6)] : null)
    }
    function renderRoles() {
      if (!sheet)
        return (side.innerHTML = hint(
          'Select one of your saved worksheets above, or bring in a table. Changes stay here until you add the panels.',
        ))
      const { x, values, group, series, paired } = roles
      const numeric = data.columns.filter((c) => c.kind === 'numeric' && c.present >= 2)
      const category = data.columns.filter((c) => c.distinct >= 2 && c.distinct <= 32)
      const list = (items) => [['', 'None'], ...items.map((c) => [c.index, c.heading])]
      const y = numeric
        .map((c) => {
          const i = c.index,
            p = values.indexOf(i),
            active = p >= 0,
            busy = [x, group, series].includes(i)
          const title = busy
            ? 'Remove the other assignment first'
            : !active && values.length >= 6
              ? 'Choose up to six responses'
              : c.heading
          return `<label class="geValue" title="${text(title)}"><input type="checkbox" data-response="${i}"${active ? ' checked' : ''}${busy || (!active && values.length >= 6) ? ' disabled' : ''}><span>${text(c.heading)}</span>${active ? '<b>' + (p + 1) + '</b>' : c.identifier ? '<small>ID</small>' : ''}</label>`
        })
        .join('')
      side.innerHTML = `<div class="geLine"><h3>Columns</h3>${button('reset', 'rotate-ccw', 'Reset', 'geQuiet')}</div>
        <div class="geCaption">Responses · up to 6</div>
        <div class="geValues">${y || hint('No column contains two or more numbers without text.')}</div>
        ${field('x', 'Horizontal axis', list(numeric), x ?? '')}
        ${field('group', 'Group by', list(category), group ?? '', 'Choose a column with 2 to 32 categories.')}
        ${group == null ? '' : field('series', 'Second category', list(category.filter((c) => c.index !== group)), series ?? '')}
        ${values.length > 1 ? check('paired', 'Rows contain matched values', paired) : ''}
        <div class="geNotes">${[...notes, ...plan.notes].map(hint).join('')}</div>`
      icons(side)
    }
    function revise(key, value) {
      let next = { ...roles, values: [...roles.values] }
      if (key === 'reset') next = undefined
      else if (key === 'response') {
        const { i, on } = value
        if (on) next.values.push(i)
        else next.values = next.values.filter((k) => k !== i)
      } else if (key === 'paired') next.paired = value
      else {
        const n = value === '' ? null : Number(value)
        if (n != null) {
          next.values = next.values.filter((i) => i !== n)
          for (const k of ['x', 'group', 'series']) if (next[k] === n) next[k] = null
        }
        next[key] = n
        if (next.group == null) next.series = null
      }
      if (next && next.values.length < 2) next.paired = false
      // An empty selection is useful while swapping X and Y. Do not silently
      // turn an ID into a measurement, or choose another Y on the user's behalf.
      if (next && !next.values.length) {
        plan = { data, roles: next, options: [], notes: ['Select at least one numeric response.'] }
      } else plan = D.suggest(sheet, next, data)
      roles = plan.roles
      const keep = new Set(plan.options.map(cacheKey))
      for (const key of results.keys()) if (!keep.has(key)) results.delete(key)
      choices = D.recommended(plan)
      if (tab !== 'sheet') tab = 'views'
      layout.columns = 0
      expanded = null
      update()
      preview()
    }

    const cacheKey = (v) => JSON.stringify([v.method, v.options])
    const result = (v) => results.get(cacheKey(v))
    const entry = (v) => result(v)?.entry
    const error = (v) => result(v)?.error
    const selected = () => (choices.length ? D.choose(plan, choices) : [])
    const view = (id) => plan?.options.find((v) => v.id === id)
    const panelTitle = (v) =>
      v.id.includes('-')
        ? v.title +
          (v.method === 'hist'
            ? ' · Histogram'
            : v.method === 'grouped_values'
              ? ' · Groups'
              : ' · Scatter')
        : v.title
    const columns = () =>
      Math.min(choices.length || 1, layout.columns || [0, 1, 2, 3, 2, 3, 3][choices.length] || 2)
    function page() {
      if (!rendered)
        rendered = D.assemble(engine, base, sheet, selected().map(entry), {
          ...layout,
          columns: columns(),
          labels: choices.length === 1 ? 'none' : layout.labels,
          animate: choices.length >= 2 && layout.animate,
        })
      return rendered
    }
    function footer() {
      const picked = selected(),
        pending = picked.filter((v) => !result(v)).length
      const failed = picked.filter((v) => error(v))
      const editing = ['paste', 'book'].includes(tab)
      ready = !!picked.length && !failed.length && !pending && !editing
      const place = cmd('place')
      place.disabled = !ready
      const label = layout.destination === 'board' ? 'Add artboard' : 'Add to page'
      place.lastChild.textContent = label
      place.setAttribute('aria-label', label)
      place.title = label
      if (editing) return
      if (!sheet) status('Choose a worksheet to preview.')
      else if (failed.length) status('Remove the unavailable panel or change its columns.', true)
      else if (pending)
        status('Preparing ' + pending + ' selected ' + (pending === 1 ? 'panel' : 'panels') + '…')
      else if (!choices.length)
        status(plan.options.length ? 'Choose up to six panels.' : 'Review the column assignments.')
      else {
        const scope = layout.destination === 'board' ? 'New artboard' : 'Current page'
        status(
          scope +
            '  ·  ' +
            choices.length +
            ' linked ' +
            (choices.length === 1 ? 'panel' : 'panels') +
            (layout.animate && choices.length > 1 ? '  ·  ' + choices.length + ' steps' : '') +
            (sheet === sample ? '  ·  Simulated data' : ''),
        )
      }
    }
    function drawTray() {
      tray.hidden = !plan?.options.length || !['views', 'layout'].includes(tab) || !!expanded
      if (tray.hidden) return
      tray.innerHTML = `<div class="geTrayTitle"><b>Panel order</b><span>${choices.length} / 6</span></div>
        <div class="geOrder">${
          selected()
            .map(
              (v, i) => `<div class="geChip" data-id="${v.id}">
          <b>${i + 1}</b><span title="${text(panelTitle(v))}">${text(panelTitle(v))}</span>
          ${button('left', 'chevron-left', 'Move earlier', 'geIcon', true)}
          ${button('right', 'chevron-right', 'Move later', 'geIcon', true)}
          ${button('remove', 'x', 'Remove panel', 'geIcon', true)}</div>`,
            )
            .join('') || hint('Click a graph to add it here.')
        }</div>`
      const items = tray.querySelectorAll('.geChip')
      if (items.length) {
        items[0].querySelector('[data-ge="left"]').disabled = true
        items[items.length - 1].querySelector('[data-ge="right"]').disabled = true
      }
      icons(tray)
    }
    function changeOrder(ids, focus) {
      if (ids.length > 6)
        return status('Remove a panel before choosing another. Each page can hold up to six.', true)
      choices = ids
      if (layout.columns > ids.length) layout.columns = 0
      if (ids.length < 2) layout.animate = false
      if (!ids.length && tab === 'layout') tab = 'views'
      rendered = null
      if (tab === 'views' && !expanded) {
        refreshCards()
        drawTray()
        footer()
      } else update()
      if (focus) {
        const row = tray.querySelector('[data-id="' + focus + '"]')
        row?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      }
    }
    const toggle = (id) =>
      changeOrder(choices.includes(id) ? choices.filter((t) => t !== id) : [...choices, id], id)
    function refreshCards() {
      for (const row of content.querySelectorAll('.geCard')) {
        const n = choices.indexOf(row.dataset.id)
        row.querySelector('.geToggle').setAttribute('aria-pressed', String(n >= 0))
        const stamp = row.querySelector('.geStamp')
        stamp.textContent = n >= 0 ? n + 1 : '+'
      }
    }
    function showView(v) {
      const row = content.querySelector('[data-id="' + v.id + '"]')
      if (!row) return
      const frame = row.querySelector('.geImage')
      if (!frame) return
      const item = entry(v)
      if (item) {
        try {
          const img = document.createElement('img')
          img.alt = panelTitle(v) + ' · ' + v.columns.join(', ')
          img.src = picture(item, layout.preset)
          frame.replaceChildren(img)
        } catch (e) {
          results.set(cacheKey(v), { error: e.message })
        }
      }
      if (error(v)) {
        frame.classList.add('geError')
        frame.textContent = error(v)
      }
      const enlarge = row.querySelector('[data-ge="enlarge"]')
      if (enlarge) enlarge.disabled = !item || !!error(v)
    }
    function preview() {
      task?.abort()
      task = new AbortController()
      const { signal } = task
      const list = sheet ? [...new Set([...selected(), ...plan.options])] : []
      async function run() {
        for (const v of list) {
          if (signal.aborted || !here()) return
          if (result(v)) continue
          let res
          try {
            const value = await D.calculate(sheet, v, (payload) =>
              LabUI.request('analyze', payload, signal),
            )
            if (signal.aborted || !here()) return
            D.graphical(value, layout.preset)
            res = { entry: value }
          } catch (e) {
            if (signal.aborted || !here()) return
            res = { error: e.message }
          }
          results.set(cacheKey(v), res)
          if (tab === 'views') showView(v)
          if (!['paste', 'book'].includes(tab)) footer()
          if (tab === 'layout' && choices.includes(v.id)) drawPage()
        }
      }
      run().catch((e) => {
        if (here() && !signal.aborted) status(e.message, true)
      })
    }
    function drawViews() {
      if (!sheet || !plan.options.length) {
        intro.innerHTML = ''
        content.innerHTML = `<div class="geEmpty">${ico('chart-no-axes-combined')}<h3>${sheet ? 'Choose a numeric response' : 'Bring in your data'}</h3>
         ${hint(sheet ? 'See the Data tab for mixed cells, empty values and numeric columns.' : 'Open a worksheet or try the included example.')}
         ${sheet ? button('sheet', 'table-2', 'Check columns') : button('example', 'chart-spline', 'Use example')}</div>`
        return
      }
      if (expanded && entry(expanded)) {
        const v = expanded,
          item = entry(v)
        intro.innerHTML =
          button('shrink', 'arrow-left', 'All graphs') +
          `<b>${text(panelTitle(v))}</b>` +
          button(
            'choose',
            choices.includes(v.id) ? 'minus' : 'plus',
            choices.includes(v.id) ? 'Remove from page' : 'Add to page',
          )
        content.innerHTML = `<div class="geLarge" data-id="${v.id}"><div class="geImage"></div><p>${text(v.reason)}</p>${hint(v.columns.join(' · '))}${(item.result.notes || []).map(hint).join('')}</div>`
        showView(v)
        return
      }
      intro.innerHTML = `<div><h3>Graph options</h3><span>${plan.options.length} views · select up to six</span></div>
      ${button('recommend', 'sparkles', 'Suggested', 'geQuiet')}${button('clear', '', 'Clear', 'geQuiet')}`
      content.innerHTML = `<div class="geGrid">${plan.options
        .map((v) => {
          const details =
            v.kind === 'table'
              ? v.columns.join(', ')
              : v.columns.join(' · ') + ' · n = ' + v.complete.toLocaleString()
          return `<div class="geCard" data-id="${v.id}">
          <button type="button" class="geToggle" data-ge="toggle" aria-label="${text(panelTitle(v))}">
            <span class="geStamp"></span>
            <span class="geImage">Preparing preview…</span>
            <span class="geCardText"><b title="${text(panelTitle(v))}">${text(panelTitle(v))}</b>
            <small title="${text(details)}">${text(details)}</small><span>${text(v.reason)}</span></span>
          </button>
          ${button('enlarge', 'maximize-2', 'Inspect ' + panelTitle(v), 'geIcon geZoom', true)}
        </div>`
        })
        .join('')}</div>`
      plan.options.forEach(showView)
      refreshCards()
    }
    function drawPage() {
      const frame = q('#gePage')
      if (!frame) return
      if (!ready) {
        frame.textContent = choices.length
          ? 'Waiting for the selected panels. Return to Graphs to change the selection.'
          : 'Choose at least one graph.'
        return
      }
      try {
        const out = page()
        const img = document.createElement('img')
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgDoc(out.doc))
        img.alt = 'Layout with ' + choices.length + ' panels'
        frame.replaceChildren(img)
        q('#gePageSize').textContent = out.doc.w + ' × ' + out.doc.h + ' px'
      } catch (e) {
        frame.textContent = e.message
        status(e.message, true)
        cmd('place').disabled = true
      }
    }
    function drawLayout() {
      const n = choices.length
      const destination = [['board', 'New artboard']]
      if (pageOk) destination.unshift(['page', 'Current page'])
      intro.innerHTML = `<div><h3>Page layout</h3><span id="gePageSize"></span></div>${button('views', 'plus', 'Choose panels', 'geQuiet')}`
      content.innerHTML = `<div class="geLayout"><div class="geControls">
        ${field('destination', 'Destination', destination, layout.destination)}
        ${field(
          'preset',
          'Style',
          Object.entries(ScienceData.looks).map(([id, f]) => [id, f.name]),
          layout.preset,
        )}
        ${
          n > 1
            ? field(
                'columns',
                'Columns',
                Array.from({ length: n }, (_, i) => [i + 1, i + 1]),
                columns(),
              )
            : ''
        }
        ${
          n > 1
            ? field(
                'labels',
                'Panel labels',
                [
                  ['lower', 'a, b, c'],
                  ['upper', 'A, B, C'],
                  ['numbers', '1, 2, 3'],
                  ['none', 'None'],
                ],
                layout.labels,
              )
            : ''
        }
        <div class="geOptions">${n > 1 ? check('animate', 'Reveal in order', layout.animate) : ''}${check('frames', 'Panel frames', layout.frames)}${check('slices', 'Export areas', layout.slices)}</div>
        </div><div id="gePage"></div></div>`
      drawPage()
    }

    function grid(headers, rows, kind = '') {
      const row = (values, tag) =>
        '<tr>' +
        values
          .map(
            (value) =>
              `<${tag} title="${text(String(value ?? '').slice(0, 200))}">${text(String(value ?? '').slice(0, 150))}</${tag}>`,
          )
          .join('') +
        '</tr>'
      return `<div class="geTable ${kind}"><table><thead>${row(headers, 'th')}</thead><tbody>${rows.map((r) => row(r, 'td')).join('')}</tbody></table></div>`
    }
    function tablePreview(t) {
      const { headers, rows } = Worksheets.contents(t)
      return (
        grid(
          ['#', ...headers.slice(0, 48)],
          rows.slice(0, 50).map((r, i) => [i + 1, ...r.slice(0, 48)]),
          'geRows',
        ) +
        (rows.length > 50 || headers.length > 48
          ? hint('Showing the first 50 rows and 48 columns. Graphs use the whole worksheet.')
          : '')
      )
    }
    function drawSheet() {
      if (!sheet) {
        tab = 'views'
        return drawViews()
      }
      intro.innerHTML = `<div><h3>Worksheet</h3><span>${data.complete.toLocaleString()} of ${data.rows.toLocaleString()} rows complete</span></div>${button('views', 'chart-spline', 'Graph options', 'geQuiet')}`
      const info = data.columns.map((c) => {
        const used = roles.values.indexOf(c.index)
        const role =
          used >= 0
            ? 'Response ' + (used + 1)
            : roles.x === c.index
              ? 'X axis'
              : roles.group === c.index
                ? 'Group'
                : roles.series === c.index
                  ? 'Series'
                  : c.identifier
                    ? 'Identifier'
                    : c.address
                      ? 'Well'
                      : ''
        return [
          c.heading,
          role,
          c.kind === 'mixed'
            ? 'Text in rows ' + c.textRows.join(', ') + (c.present - c.numeric > 4 ? '…' : '')
            : c.kind,
          c.present,
          c.missing,
          c.distinct,
          c.kind === 'numeric' ? c.min + ' – ' + c.max : '',
        ]
      })
      content.innerHTML = `<div class="geData">
        <h3>${text(sheet.name)}</h3>
        ${grid(['Column', 'Use', 'Type', 'Values', 'Empty', 'Distinct', 'Range'], info, 'geSummary')}
        ${[...notes, ...plan.notes].map(hint).join('')}
        <h3>Source values</h3>
        ${tablePreview(sheet)}
        </div>`
    }
    function showPaste(source, label, from) {
      tab = 'paste'
      if (source != null) {
        draftText = source
        draftLabel = label
        origin = from
        settings = {}
      }
      update()
      q('#geText').focus()
    }
    function drawInput() {
      intro.innerHTML = `<div><h3>${tab === 'paste' ? 'Paste a table' : 'Open a workbook'}</h3><span>Read on this device</span></div>${button('return', 'x', 'Close input', 'geIcon', true)}`
      if (tab === 'book') {
        content.innerHTML = `<div class="geInput">
          <h3>${text(workbook.name)}</h3>
          ${field(
            'import',
            'Worksheet',
            workbook.meta.details.map((v, i) => [
              i,
              v.name + (v.hidden ? ' · Hidden' : '') + (v.result ? ' · Result' : ''),
            ]),
            workbook.index,
          )}
          <div id="geInputCheck"></div>${button('import', 'arrow-right', 'Compare graphs', 'primary')}</div>`
        showBook()
      } else {
        content.innerHTML = `<div class="geInput">
          <label class="geField">Worksheet name<input data-f="name" maxlength="100" value="${text(draftLabel)}"></label>
          <textarea id="geText" spellcheck="false" aria-label="Paste data" placeholder="Paste rows here, including headings"></textarea>
          <div class="geControls">
          ${field(
            'delimiter',
            'Separator',
            [
              ['auto', 'Detect'],
              ['tab', 'Tab'],
              ['comma', 'Comma'],
              ['semicolon', 'Semicolon'],
              ['pipe', 'Vertical bar'],
              ['column', 'Single column'],
            ],
            settings.delimiter || 'auto',
          )}
          ${field(
            'decimal',
            'Decimal mark',
            [
              ['auto', 'Detect'],
              ['point', 'Point'],
              ['comma', 'Comma'],
            ],
            settings.decimal || 'auto',
          )}
          ${field(
            'header',
            'First row',
            [
              ['auto', 'Detect'],
              ['yes', 'Column names'],
              ['no', 'Values'],
            ],
            settings.header || 'auto',
          )}
          ${button('read', 'arrow-right', 'Compare graphs', 'primary')}</div>
          <div id="geInputCheck"></div></div>`
        q('#geText').value = draftText
        readPaste()
      }
    }
    let timer
    function readPaste() {
      clearTimeout(timer)
      if (tab !== 'paste' || !here()) return
      const box = q('#geInputCheck')
      cmd('read').disabled = true
      draftText = q('#geText').value
      draftLabel = f('name').value
      settings = { delimiter: f('delimiter').value, decimal: f('decimal').value, header: f('header').value }
      if (!draftText.trim()) {
        box.replaceChildren()
        return
      }
      try {
        const { header, ...rest } = settings
        const result = PasteData.read({
          ...rest,
          text: draftText,
          header: header === 'auto' ? 'auto' : header === 'yes',
        })
        if (!result.canPlace) throw Error('Use a smaller table, or open this in Data Lab.')
        const t = create(result.table, draftLabel, origin || 'Pasted data')
        box.innerHTML =
          hint(
            t.rows.length +
              ' rows · ' +
              t.headers.length +
              ' columns · ' +
              (result.header ? 'first row used as names' : 'first row used as values'),
          ) +
          result.notes.map(hint).join('') +
          tablePreview(t)
        cmd('read').disabled = false
        return { t, messages: result.notes }
      } catch (e) {
        box.textContent = e.message
      }
    }
    function addInput(input) {
      if (!input) return
      const { t, messages } = input
      D.profile(t)
      extra = t
      extraNotes = messages
      use(t)
    }
    function startImport() {
      sourceTask?.abort()
      sourceTask = new AbortController()
      return sourceTask.signal
    }
    async function readFile(file) {
      if (!file) return
      const signal = startImport()
      const valid = () => here() && !signal.aborted
      const name = file.name.slice(0, 200),
        label = name.replace(/\.[^.]+$/, '').slice(0, 95)
      try {
        if (WorkbookUI.formats.test(name)) {
          status('Reading worksheets…')
          const format = name.split('.').at(-1).toLowerCase(),
            bytes = await LabUI.fileBytes(file)
          if (!valid()) return
          const meta = await LabUI.request('import', { format, bytes, listOnly: true }, signal)
          if (!valid()) return
          if (!meta?.details?.length) throw Error('This file has no readable worksheets.')
          workbook = {
            format,
            bytes,
            name,
            meta,
            index: Math.max(
              0,
              meta.details.findIndex((t) => !t.hidden && !t.result && t.rows !== 0),
            ),
          }
          tab = 'book'
          update()
        } else {
          if (!/\.(?:csv|tsv|txt)$/i.test(name)) throw Error('Open a workbook or a text table.')
          if (file.size > 16000000) throw Error('Use a smaller table, or open this in Data Lab.')
          const raw = await file.text()
          if (valid()) showPaste(raw, label, name)
        }
      } catch (e) {
        if (valid()) status(e.message, true)
      }
    }
    async function showBook() {
      const signal = startImport(),
        index = +f('import').value
      workbook.index = index
      workbook.input = null
      cmd('import').disabled = true
      const el = q('#geInputCheck')
      el.textContent = 'Reading worksheet…'
      const { format, bytes, name, meta } = workbook
      try {
        const result = await LabUI.request(
          'import',
          { format, bytes, indices: [index], skipEmpty: true },
          signal,
        )
        if (signal.aborted || !here() || tab !== 'book') return
        const t = result.tables?.[0]
        if (!t?.rows?.length) throw Error('Choose a nonempty worksheet.')
        const local = create(t, t.name || meta.details[index].name, name)
        const messages = [...new Set([...(meta.notes || []), ...(result.notes || []), ...(t.notes || [])])]
        workbook.input = { t: local, messages }
        el.innerHTML = messages.map(hint).join('') + tablePreview(local)
        cmd('import').disabled = false
      } catch (e) {
        if (here() && !signal.aborted && tab === 'book') el.textContent = e.message
      }
    }
    function update() {
      rendered = null
      const editing = ['paste', 'book'].includes(tab)
      for (const k of ['views', 'sheet', 'layout']) {
        cmd(k).setAttribute('aria-pressed', String(tab === k))
        cmd(k).disabled = (k === 'sheet' && !sheet) || (k === 'layout' && !choices.length)
      }
      cmd('paste').classList.toggle('active', tab === 'paste')
      if (editing) {
        side.innerHTML = hint(
          'Check the preview. The new worksheet is added only when you place its panels.',
        )
        status('Only the chosen worksheet will be added.')
      } else renderRoles()
      drawTray()
      footer()
      if (tab === 'views') drawViews()
      else if (tab === 'layout') drawLayout()
      else if (tab === 'sheet') drawSheet()
      else drawInput()
      content.scrollTop = 0
      icons(content)
      icons(intro)
    }

    function place() {
      if (!ready || !here()) return
      if (!current())
        return status('The active figure changed. Reopen Compare graphs to use its latest worksheet.', true)
      const out = page()
      LabUI.accept(out.doc, out.selection)
      root.close()
      if (out.destination === 'board') fit()
      config.applied?.(out)
    }
    function navigate(target) {
      sourceTask?.abort()
      if (tab === 'paste') readPaste()
      if (tab === 'book') workbook = null
      expanded = null
      tab = target
      update()
    }
    root.onclick = (e) => {
      const b = e.target.closest('button[data-ge]')
      if (!b || b.disabled) return
      const k = b.dataset.ge,
        id = b.closest('[data-id]')?.dataset.id
      try {
        if (k === 'close' || k === 'back') return root.close()
        if (k === 'place') return place()
        if (k === 'file') return q('#geFile').click()
        if (k === 'paste') {
          sourceTask?.abort()
          return showPaste()
        }
        if (k === 'read') return addInput(readPaste())
        if (k === 'import') return addInput(workbook?.input)
        if (k === 'return' || k === 'shrink') return navigate('views')
        if (['views', 'layout', 'sheet'].includes(k)) return navigate(k)
        if (k === 'example') return chooseSource('example')
        if (k === 'reset') return revise('reset')
        if (k === 'recommend') return changeOrder(D.recommended(plan))
        if (k === 'clear') return changeOrder([])
        if (k === 'toggle' || k === 'remove') return toggle(id)
        if (k === 'enlarge') {
          expanded = view(id)
          return update()
        }
        if (k === 'choose') return toggle(expanded.id)
        if (k === 'left' || k === 'right') {
          const i = choices.indexOf(id),
            j = i + (k === 'left' ? -1 : 1)
          if (i >= 0 && j >= 0 && j < choices.length) {
            const next = [...choices]
            ;[next[i], next[j]] = [next[j], next[i]]
            changeOrder(next, id)
            const item = tray.querySelector('[data-id="' + id + '"]')
            item?.querySelector('[data-ge="' + k + '"]:enabled')?.focus()
          }
        }
      } catch (e) {
        status(e.message, true)
      }
    }
    root.oninput = (e) => {
      if (e.target.id !== 'geText' && e.target.dataset.f !== 'name') return
      clearTimeout(timer)
      cmd('read').disabled = !q('#geText').value.trim()
      timer = setTimeout(readPaste, 180)
    }
    root.onchange = (e) => {
      const el = e.target,
        k = el.dataset.f
      try {
        if (el.id === 'geFile') {
          const file = el.files?.[0]
          el.value = ''
          return readFile(file)
        }
        if (k === 'source') return chooseSource(el.value)
        if (k === 'import') return showBook()
        if (tab === 'paste' && k) return readPaste()
        if (el.dataset.response !== undefined)
          return revise('response', { i: +el.dataset.response, on: el.checked })
        if (['x', 'group', 'series', 'paired'].includes(k))
          return revise(k, k === 'paired' ? el.checked : el.value)
        if (k && Object.hasOwn(layout, k)) {
          layout[k] = el.type === 'checkbox' ? el.checked : k === 'columns' ? +el.value : el.value
          rendered = null
          footer()
          drawPage()
        }
      } catch (e) {
        showSources()
        renderRoles()
        status(e.message, true)
      }
    }
    root.onkeydown = (e) => {
      e.stopPropagation()
      if (e.key === 'Escape' && (expanded || tab === 'book' || tab === 'paste')) {
        e.preventDefault()
        navigate('views')
      }
    }
    root.onclose = () => {
      clearTimeout(timer)
      task?.abort()
      sourceTask?.abort()
      results.clear()
      root.remove()
    }
    root.showModal()
    try {
      if (config.sheet && !sources.includes(config.sheet)) {
        if (sources.some((t) => t.id === config.sheet.id))
          throw Error('The saved worksheet changed. Choose it again.')
        extra = config.sheet
        extraNotes = config.notes || []
      }
      const initial =
        config.sheet ||
        sources.find((t) => t.id === selectedSheet()) ||
        (sources.length === 1 ? sources[0] : null)
      if (!initial && !sources.length) {
        sample = create(example(), 'Simulated signals', 'Simulated example')
        use(sample, true)
      } else use(initial, true)
    } catch (e) {
      use(null)
      status(e.message, true)
    }
    icons(root)
  }
  return { open, selectedSheet, picture }
})()
acts.exploreData = () => ExploreUI.open()
