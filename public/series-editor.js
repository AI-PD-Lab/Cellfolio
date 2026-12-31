// An isolated draft lets users change sources, reorder series, and fix
// invalid column assignments before replacing a live graph.
const SeriesEditor = (() => {
  const M = SeriesGraph,
    W = Worksheets,
    S = ScienceData
  const row = (...values) => '<div class="sg-row">' + values.join('') + '</div>'
  const help = (s) => '<p class="sg-help">' + esc(s) + '</p>'
  const button = (k, icon, label = '', title = label, disabled = false, active = false) =>
    '<button type="button" data-sg="' +
    k +
    '" title="' +
    esc(title) +
    '" aria-label="' +
    esc(title) +
    '"' +
    (disabled ? ' disabled' : '') +
    (active ? ' class="selected"' : '') +
    '>' +
    (icon ? ico(icon) : '') +
    (label ? '<span>' + esc(label) + '</span>' : '') +
    '</button>'
  const field = (k, title, v, type = 'text', attrs = '') =>
    '<label>' +
    esc(title) +
    '<input type="' +
    type +
    '" data-sgv="' +
    k +
    '" value="' +
    esc(v ?? '') +
    '" ' +
    attrs +
    '></label>'
  const num = (k, t, v, lo = -1e9, hi = 1e9, step = 'any') =>
    field(k, t, v, 'number', 'min="' + lo + '" max="' + hi + '" step="' + step + '"')
  const toggle = (k, t, v) =>
    '<label class="sg-toggle"><input data-sgv="' +
    k +
    '" type="checkbox"' +
    (v ? ' checked' : '') +
    '>' +
    esc(t) +
    '</label>'
  const list = (a) => Object.fromEntries(a.map((k) => [k, k[0].toUpperCase() + k.slice(1)]))
  const select = (k, title, v, choices) =>
    '<label>' +
    esc(title) +
    '<select data-sgv="' +
    k +
    '">' +
    Object.entries(choices)
      .map(
        ([key, text]) =>
          '<option value="' +
          esc(key) +
          '"' +
          (String(v) === key ? ' selected' : '') +
          '>' +
          esc(text) +
          '</option>',
      )
      .join('') +
    '</select></label>'
  const note = (title, body, open = false) =>
    '<details data-sg-part="' +
    title +
    '"' +
    (open ? ' open' : '') +
    '><summary>' +
    title +
    '</summary>' +
    body +
    '</details>'
  const axes = { number: 'Numeric X', category: 'Categories' }
  const numberColumn = (t, i) => {
    const rows = t.rows
      .slice(0, 200)
      .map((r) => r[i])
      .filter((v) => v != null && String(v).trim())
    return rows.length && rows.every((v) => M.number(v) != null)
  }
  const starter = (t) => {
    const x = t.headers.length > 1 ? t.headers[0] : null,
      y = t.headers[1] || t.headers[0]
    const category = x && !numberColumn(t, 0)
    return {
      xMode: category ? 'category' : 'number',
      x: x || '',
      y: '',
      series: [{ sheet: t.id, shape: category ? 'bar' : 'linepoints', x, y }],
    }
  }
  const illustrative = () => {
    const demo = (a, n) => W.asSheet(a, n, id(), { example: true })
    const a = demo(
      {
        headers: ['Visit', 'Score', 'SEM'],
        rows: [
          [1, 3.8, 0.9],
          [2, 5.9, 0.8],
          [3, 7.1, 1.3],
          [4, 9.3, 0.7],
          [5, 11.2, 1.5],
          [6, 12.4, 1.1],
        ],
      },
      'Measurements',
    )
    const b = demo(
      {
        headers: ['Time', 'Prediction'],
        rows: Array.from({ length: 26 }, (_, j) => [
          1 + j / 5,
          +(3.8 + (2.25 * j) / 5 - 0.103 * (j / 5) ** 2).toFixed(3),
        ]),
      },
      'Model curve',
    )
    return {
      sheets: [a, b],
      config: {
        title: 'Measurements and prediction',
        x: 'Visit',
        y: 'Score',
        xMode: 'number',
        series: [
          { sheet: b.id, x: 'Time', y: 'Prediction', shape: 'line' },
          { sheet: a.id, x: 'Visit', y: 'Score', name: 'Observed ± SEM', shape: 'error', spread: 'SEM' },
        ],
      },
    }
  }
  function open(source = null, extract = false) {
    if (source?.locked) return toast('Unlock the graph first.')
    const origin = doc,
      c = source?.chart
    let sheets = [...(doc.sheets || [])],
      style = structuredClone(c?.style || {}),
      config,
      paneMode = 'setup',
      index = 0
    let page = 0,
      offset = 0,
      inputMode = 'grid',
      dirty = false,
      redo = [],
      undo = [],
      paste = '',
      initialDemo = false
    let saving = false,
      preview = null
    try {
      if (extract) {
        const a = M.capture(doc, c, c.title || source.layerName)
        config = structuredClone(a.chart.composition)
        style = structuredClone(a.chart.style)
        sheets.push(a.table)
      } else if (c?.composition) config = structuredClone(c.composition)
      else if (sheets.length) config = starter(sheets[0])
      else {
        ;({ sheets, config } = illustrative())
        initialDemo = true
        index = 1
      }
    } catch (e) {
      return toast(e.message)
    }
    modal(
      extract ? 'Make editable series copy' : source ? 'Edit graph series' : 'Combine series',
      '<div class="sg-editor">' +
        '<div class="sg-left"><div class="sg-caption">Data series <span id="sg-total"></span></div><div id="sg-list"></div>' +
        row(
          button('plus', 'plus', 'Series', 'Add a data series'),
          button('copy', 'copy', '', 'Duplicate series'),
          button('delete', 'trash-2', '', 'Remove series'),
        ) +
        '<div id="sg-sources"></div></div>' +
        '<section><div id="sg-tools">' +
        button('undo', 'undo-2', '', 'Undo edit') +
        button('redo', 'redo-2', '', 'Redo edit') +
        '<span id="sg-summary"></span>' +
        button('table', 'table-2', 'Data', 'Show or hide data', false, true) +
        '</div>' +
        '<div id="sg-preview"></div>' +
        '<div id="sg-grid"></div></section>' +
        '<div class="sg-right"><div class="sg-tabs">' +
        button('tab:setup', null, 'Series') +
        button('tab:rows', null, 'Rows') +
        button('tab:design', null, 'Graph') +
        '</div><div id="sg-side"></div></div></div>' +
        '<div class="sg-bottom"><span id="sg-message" role="status"></span>' +
        button(
          'format',
          'sliders-horizontal',
          'Apply & format',
          'Apply the graph, then edit all axes, legend and appearance settings',
        ) +
        '</div>',
      source && !extract ? 'Apply graph' : 'Insert graph',
    )
    const $s = (k) => root.querySelector('#sg-' + k),
      act = (k) => root.querySelector('[data-sg="' + k + '"]'),
      get = (k) => root.querySelector('[data-sgv="' + k + '"]')
    const root = dialog.querySelector('form'),
      submit = root.querySelector('button.primary'),
      side = $s('side'),
      grid = $s('grid')
    const current = () => config.series[index]
    const byKey = (k) => sheets.find((t) => t.id === k)
    const sourceFor = (s = current()) => byKey(s.sheet)
    const pos = (k, t = sourceFor()) => (typeof k === 'number' ? k : (t?.headers.indexOf(k) ?? -1))
    const tones = () => Array.from({ length: config.series.length }, (_, i) => ({ ...style.tones?.[i] }))
    const palette = () => S.paints[style.palette] || S.paints.orchard
    const color = (i) => style.tones?.[i]?.color || palette()[i % palette().length]
    const seriesName = (s, i) =>
      style.tones?.[i]?.name ||
      s.name ||
      sourceFor(s)?.headers[pos(s.y, sourceFor(s))] ||
      'Series ' + (i + 1)
    const capture = () => ({ ...structuredClone({ config, style, index, dirty }), sheets })
    const record = () => {
      undo.push(capture())
      if (undo.length > 28) undo.shift()
      redo = []
    }
    const error = (e) => {
      $s('message').textContent = String(e.message || e)
      $s('message').classList.add('sg-error')
    }
    const message = (t) => {
      $s('message').textContent = t
      $s('message').classList.remove('sg-error')
    }
    const writable = (t) => t && !t.source && !t.formulas && !t.imageResult
    const modified = () =>
      dirty || extract || sheets.some((t) => !origin.sheets?.some((q) => q.id === t.id))
    const used = () => new Set(config.series.map((s) => s.sheet))
    const kept = () => sheets.filter((t) => origin.sheets?.some((v) => v.id === t.id) || used().has(t.id))
    const restore = (from, to) => {
      if (!from.length) return
      to.push(capture())
      ;({ sheets, config, style, index, dirty } = from.pop())
      page = offset = 0
      inputMode = 'grid'
      render()
    }
    function rebuild() {
      if (!root.isConnected) return
      const pane = $s('preview')
      try {
        preview = M.compile({ sheets }, config, style, false)
        pane.innerHTML = ScientificDrawing.svg(preview.chart)
        const report = preview.reports[index]
        $s('summary').textContent =
          report.observations +
          ' values · ' +
          report.points +
          ' plotted' +
          (report.excluded ? ' · ' + report.excluded + ' filtered' : '')
        const omitted = preview.reports.reduce((n, r) => n + r.skipped, 0)
        const missing = omitted ? 'Skipped ' + omitted + ' incomplete rows. ' : ''
        const demo = config.series.some((s) => sourceFor(s)?.example)
        message(
          missing +
            (demo
              ? 'Includes example data. Choose a worksheet or paste your own.'
              : extract
                ? 'This copy uses plotted points. The original graph stays linked.'
                : dirty
                  ? 'Changing worksheet values also updates other linked layers.'
                  : 'Series stay linked to their worksheets.'),
        )
      } catch (e) {
        preview = null
        pane.innerHTML =
          '<div class="sg-unavailable">' +
          ico('chart-no-axes-combined') +
          '<strong>Check the series settings</strong>' +
          help(e.message) +
          '</div>'
        $s('summary').textContent = 'No preview'
        error(e)
        icons()
      }
      submit.disabled = act('format').disabled = !preview || saving || inputMode === 'paste'
      act('undo').disabled = !undo.length
      act('redo').disabled = !redo.length
    }
    function drawList() {
      $s('total').textContent = config.series.length
      $s('list').innerHTML = config.series
        .map(
          (s, i) =>
            '<button type="button" data-sg="choose:' +
            i +
            '"' +
            (i === index ? ' class="selected"' : '') +
            '><i style="background:' +
            color(i) +
            '"></i><span>' +
            esc(seriesName(s, i)) +
            '<small>' +
            esc(M.shapes[s.shape]) +
            ' · ' +
            esc(sourceFor(s)?.name || 'Missing worksheet') +
            '</small></span></button>',
        )
        .join('')
      act('delete').disabled = config.series.length <= 1
      act('copy').disabled = act('plus').disabled = config.series.length >= 120 || M.isPart(current().shape)
      $s('sources').innerHTML =
        '<div class="sg-caption">Worksheets</div>' +
        sheets
          .map(
            (t) =>
              '<button type="button" data-sg="source:' +
              t.id +
              '" title="Use ' +
              esc(t.name) +
              ' on this series"' +
              (current().sheet === t.id ? ' class="selected"' : '') +
              '>' +
              ico(t.source ? 'calculator' : t.example ? 'flask-conical' : 'sheet') +
              '<span>' +
              esc(t.name) +
              '<small>' +
              t.rows.length +
              ' rows' +
              (t.example ? ' · Example' : t.source ? ' · Calculated' : '') +
              '</small></span></button>',
          )
          .join('') +
        button('paste', 'clipboard-paste', 'Paste new sheet')
    }
    const chooseColumn = (s, k, label, optional = '', code = 'col:' + k) => {
      const t = sourceFor(s)
      if (!t) return ''
      const items = Object.fromEntries(t.headers.map((v, i) => [i, W.column(i) + ' · ' + v]))
      const j = pos(s[k], t)
      if (optional) items.none = optional
      if (s[k] != null && (j < 0 || j >= t.headers.length)) items.missing = 'Missing · ' + String(s[k])
      if (!optional && s[k] == null) items.missing = 'Choose a column'
      return select(
        code,
        label,
        s[k] == null ? (optional ? 'none' : 'missing') : items[j] ? j : 'missing',
        items,
      )
    }
    function seriesPanel() {
      const s = current(),
        t = sourceFor(),
        tone = style.tones?.[index] || {}
      const multiple = config.series.length > 1
      const choices = Object.fromEntries(sheets.map((t) => [t.id, t.name]))
      if (!t) choices[s.sheet] = 'Missing worksheet'
      const source = select('sheet', 'Worksheet', s.sheet, choices)
      if (!t) return source + help('Choose a worksheet or paste new values.')
      const shapeOptions = Object.fromEntries(
        Object.entries(M.shapes).filter(([k]) => !M.isPart(k) || !multiple),
      )
      const cols = row(
        chooseColumn(s, 'x', config.xMode === 'category' ? 'Category' : 'X', 'Row number'),
        chooseColumn(s, 'y', 'Y'),
      )
      const interval = M.errors.includes(s.shape)
      const extra = M.extra(s)
      const parts = []
      if (interval && (!s.summary || s.summary === 'raw'))
        parts.push(
          select('interval', 'Y interval', s.spread == null ? 'bounds' : 'spread', {
            bounds: 'Lower and upper limits',
            spread: 'Symmetric ± error',
          }),
        )
      for (let i = 0; i < extra.length; i += 2)
        parts.push(row(...extra.slice(i, i + 2).map((k) => chooseColumn(s, k, M.roles[k]))))
      const summaries = Object.fromEntries(
        Object.entries(M.summary).filter(([k]) =>
          ['raw', 'mean', 'median'].includes(k) ? k === 'raw' || !interval : interval,
        ),
      )
      return (
        source +
        row(select('shape', 'Draw as', s.shape, shapeOptions), colorField()) +
        cols +
        (!['segments', 'vectors', 'xyerror', 'bubble'].includes(s.shape)
          ? select('summary', 'Repeated X values', s.summary || 'raw', summaries)
          : '') +
        parts.join('') +
        field('series:name', 'Legend name', seriesName(s, index), 'text', 'maxlength="100"') +
        row(
          select('tone:axis', 'Y axis', tone.axis || 'left', { left: 'Left', right: 'Right' }),
          select('tone:marker', 'Symbol', tone.marker || 'circle', list(S.markers)),
        ) +
        row(
          button('up', 'arrow-up', '', 'Move series earlier', !index),
          button('down', 'arrow-down', '', 'Move series later', index === config.series.length - 1),
          toggle('visible', 'Visible', !tone.hidden),
        ) +
        note(
          'Line and points',
          row(
            num('tone:weight', 'Line width', tone.weight ?? 1.8, 0.1, 10),
            num('tone:dot', 'Point size', tone.dot ?? 4, 0.25, 18),
          ) +
            select('tone:pattern', 'Line style', tone.pattern || 'solid', list(['solid', 'dash', 'dot'])) +
            (!s.summary || s.summary === 'raw' ? chooseColumn(s, 'label', 'Point labels', 'None') : ''),
        ) +
        (interval || s.shape === 'xyerror' ? errorFields(tone, s.shape) : '') +
        splitPanel(s, t)
      )
    }
    function splitPanel(s, t) {
      if (M.isPart(s.shape)) return ''
      const item =
        t.headers.find(
          (h) =>
            ![pos(s.x, t), pos(s.y, t)].includes(t.headers.indexOf(h)) &&
            !numberColumn(t, t.headers.indexOf(h)),
        ) || t.headers[0]
      const cols = t.headers
        .map((h, j) =>
          j === pos(s.x, t)
            ? ''
            : toggle('chooseY:' + j, W.column(j) + ' · ' + h, j === pos(s.y, t) || numberColumn(t, j)),
        )
        .join('')
      return note(
        'Make multiple series',
        help(
          'Replace this series with one for each group that matches the current filters. Each group becomes an editable filter.',
        ) +
          chooseColumn({ sheet: t.id, level: item }, 'level', 'Group by', '', 'splitBy') +
          toggle('includeBlank', 'Include blanks', false) +
          button('splitBy', 'list-tree', 'Split by groups') +
          (M.extra(s).length
            ? ''
            : help('Or draw one series per selected Y column.') +
              '<div class="sg-choices">' +
              cols +
              '</div>' +
              button('columns', 'columns-3', 'Plot columns')) +
          (style.annotations?.some((q) => q.series != null)
            ? help('Point labels attached to the original series will be removed.')
            : ''),
        false,
      )
    }
    function errorFields(tone, shape) {
      const sides = { both: 'Both', plus: 'Higher only', minus: 'Lower only' }
      const band = shape === 'band',
        mode =
          tone.bandMode ||
          style.bandMode ||
          (style.errors === 'none' ? 'none' : style.fill === 'outline' ? 'lines' : 'ribbon')
      return note(
        band ? 'Interval band' : 'Error bars',
        (band
          ? select('tone:bandMode', 'Display', mode, {
              ribbon: 'Ribbon and limits',
              fill: 'Fill only',
              lines: 'Limit lines',
              bars: 'Error bars',
              none: 'Hide interval',
            }) +
            (mode === 'bars'
              ? num(
                  'tone:bandEvery',
                  'Bar every N values',
                  tone.bandEvery ?? style.bandEvery ?? 1,
                  1,
                  1000,
                  1,
                )
              : '') +
            (['fill', 'ribbon'].includes(mode)
              ? num('tone:band', 'Color strength', tone.band ?? style.band ?? 0.18, 0, 1, 0.01)
              : '')
          : '') +
          row(
            select(
              'tone:errorPattern',
              'Stroke',
              tone.errorPattern || style.errorPattern || 'solid',
              list(['solid', 'dash', 'dot']),
            ),
            num('tone:errorWeight', 'Width', tone.errorWeight ?? style.errorWeight ?? 1.8, 0.1, 10),
          ) +
          field('tone:errorColor', 'Color', tone.errorColor || style.errorColor || color(index), 'color') +
          select('tone:errorSide', 'Y interval', tone.errorSide || style.errorSide || 'both', sides) +
          (shape === 'xyerror'
            ? select('tone:xErrorSide', 'X interval', tone.xErrorSide || style.xErrorSide || 'both', sides)
            : ''),
      )
    }
    function colorField() {
      return field('tone:color', 'Color', color(index), 'color')
    }
    function rowsPanel() {
      const s = current(),
        t = sourceFor()
      if (!t) return help('Choose a worksheet on the Series tab.')
      return (
        '<h3>Rows in ' +
        esc(t.name) +
        '</h3>' +
        row(
          num('series:start', 'First', s.start ?? 1, 1, 1e5, 1),
          num('series:end', 'Last', s.end ?? '', 1, 1e5, 1),
        ) +
        help('Use row 1 for the first observation. Leave Last blank to include new rows.') +
        select('series:missing', 'Missing or nonnumeric values', s.missing || 'skip', {
          skip: 'Skip row',
          gap: 'Break the line',
          error: 'Show error',
        }) +
        toggle('series:sort', 'Order points by X', s.sort) +
        row(
          num('series:scale', 'Multiply Y by', s.scale ?? 1),
          num('series:offset', 'Then add', s.offset ?? 0),
        ) +
        '<h3>Match all filters</h3>' +
        (s.where || [])
          .map(
            (w, j) =>
              '<div class="sg-condition">' +
              chooseColumn(
                { sheet: t.id, column: w.column },
                'column',
                'Column',
                '',
                'filter:' + j + ':column',
              ) +
              select('filter:' + j + ':test', 'Condition', w.test, M.tests) +
              row(
                ['empty', 'filled'].includes(w.test)
                  ? ''
                  : field('filter:' + j + ':value', 'Value', w.value),
                button('removeFilter:' + j, 'trash-2', '', 'Remove filter'),
              ) +
              '</div>',
          )
          .join('') +
        button('filter', 'list-filter', 'Add filter', 'Add a row filter', (s.where?.length || 0) >= 8)
      )
    }
    function designPanel() {
      return (
        '<h3>Axis labels</h3>' +
        field('graph:title', 'Graph title', style.title ?? config.title, 'text', 'maxlength="120"') +
        select('graph:xMode', 'X axis', config.xMode, axes) +
        field('graph:x', 'X title', style.x ?? config.x, 'text', 'maxlength="120"') +
        field('graph:y', 'Y title', style.y ?? config.y, 'text', 'maxlength="120"') +
        (style.tones?.some((t) => t.axis === 'right')
          ? field('style:rightTitle', 'Right Y title', style.rightTitle, 'text', 'maxlength="110"')
          : '') +
        row(
          toggle('graph:legend', 'Legend', style.legend === 'none' ? false : config.legend !== false),
          toggle('graph:horizontal', 'Horizontal', config.horizontal),
        ) +
        (config.xMode === 'category'
          ? toggle('graph:sortCategories', 'Sort categories', config.sortCategories) +
            (config.categories && !config.sortCategories
              ? toggle('clearOrder', 'Keep imported category order', true)
              : '')
          : '') +
        '<h3>Appearance</h3>' +
        row(
          select(
            'style:ratio',
            'Proportions',
            style.ratio || 'landscape',
            list(['landscape', 'classic', 'wide', 'square', 'portrait', 'strip']),
          ),
          num('style:size', 'Label size', style.size || 14, 7, 30),
        ) +
        select('style:palette', 'Palette', style.palette || 'orchard', list(Object.keys(S.paints))) +
        button('clearColors', 'palette', 'Use palette for every series') +
        help(
          'Apply & format opens the full graph editor for axis scales, comparisons, legend and annotations.',
        )
      )
    }
    const openDetails = new Map()
    function drawControls() {
      const old = side.dataset.tab,
        top = side.scrollTop
      for (const node of side.querySelectorAll('details')) openDetails.set(node.dataset.sgPart, node.open)
      side.innerHTML = { setup: seriesPanel, rows: rowsPanel, design: designPanel }[paneMode]()
      side.dataset.tab = paneMode
      for (const node of side.querySelectorAll('details'))
        if (openDetails.has(node.dataset.sgPart)) node.open = openDetails.get(node.dataset.sgPart)
      for (const tab of ['setup', 'rows', 'design'])
        act('tab:' + tab).classList.toggle('selected', tab === paneMode)
      side.scrollTop = old === paneMode ? top : 0
    }

    const pageSize = 50,
      pageWidth = 16
    const cell = (i, j) => grid.querySelector('[data-sgc="' + i + ':' + j + '"]')
    function drawGrid() {
      const t = sourceFor()
      grid.hidden = inputMode === 'hidden'
      act('table').classList.toggle('selected', !grid.hidden)
      if (grid.hidden) {
        grid.innerHTML = ''
        return
      }
      if (inputMode === 'paste') {
        grid.innerHTML =
          '<div class="sg-paste">' +
          row(
            field('newName', 'New worksheet', 'Data ' + (sheets.length + 1), 'text', 'maxlength="100"'),
            toggle('headers', 'First row has headings', true),
          ) +
          '<textarea id="sg-text" spellcheck="false" aria-label="Paste data" placeholder="Paste values from a spreadsheet, CSV or tab-separated file.">' +
          esc(paste) +
          '</textarea>' +
          row(
            button('cancelPaste', null, 'Cancel'),
            button('usePaste', 'file-spreadsheet', 'Use worksheet'),
          ) +
          '</div>'
        return
      }
      if (!t) {
        grid.innerHTML = help('Choose a worksheet.')
        return
      }
      const edit = writable(t)
      const N = t.rows.length,
        C = t.headers.length
      page = Math.min(Math.floor(Math.max(0, N - 1) / pageSize), Math.max(0, page))
      offset = Math.min(Math.floor((C - 1) / pageWidth), Math.max(0, offset))
      const start = page * pageSize,
        end = Math.min(N, start + pageSize),
        left = offset * pageWidth,
        right = Math.min(C, left + pageWidth)
      const old = $s('table')
      const key = t.id + ':' + start + ':' + left
      const cols = t.headers.slice(left, right),
        s = current()
      const roles = Object.fromEntries(
        ['x', 'y', ...M.extra(s), 'label'].filter((k) => s[k] != null).map((k) => [pos(s[k]), M.roles[k]]),
      )
      const controls = row(
        '<strong title="' + esc(t.name) + '">' + esc(t.name) + '</strong>',
        edit ? button('addRow', 'plus', 'Row', 'Add a row') : '<small>Read only</small>',
        button('copySheet', 'clipboard-copy', '', 'Copy full worksheet'),
        C <= pageWidth
          ? ''
          : button('backCols', 'chevrons-left', '', 'Previous columns', left === 0) +
              button('moreCols', 'chevrons-right', '', 'Next columns', right === C),
        N <= pageSize
          ? '<small>' + N + ' rows</small>'
          : button('back', 'chevron-left', '', 'Previous rows', start === 0) +
              '<small>' +
              (start + 1) +
              '–' +
              end +
              ' / ' +
              N +
              '</small>' +
              button('more', 'chevron-right', '', 'Next rows', end === N),
      )
      grid.innerHTML =
        controls +
        '<div id="sg-table" data-range="' +
        key +
        '"><table><thead><tr><th></th>' +
        cols
          .map(
            (h, n) =>
              '<th title="' +
              esc(h) +
              '">' +
              esc(h) +
              (roles[n + left] ? '<em>' + esc(roles[n + left]) + '</em>' : '') +
              '</th>',
          )
          .join('') +
        (edit ? '<th></th>' : '') +
        '</tr></thead><tbody>' +
        t.rows
          .slice(start, end)
          .map(
            (r, n) =>
              '<tr><th>' +
              (n + start + 1) +
              '</th>' +
              cols
                .map(
                  (h, j) =>
                    '<td><input data-sgc="' +
                    (n + start) +
                    ':' +
                    (left + j) +
                    '" aria-label="' +
                    esc(h) +
                    ' row ' +
                    (n + start + 1) +
                    '" type="text" spellcheck="false" value="' +
                    esc(r[j + left] ?? '') +
                    '"' +
                    (edit ? '' : ' readonly') +
                    '></td>',
                )
                .join('') +
              (edit
                ? '<td>' +
                  button(
                    'deleteRow:' + (n + start),
                    'minus',
                    '',
                    'Remove row ' + (n + start + 1),
                    N === 1,
                  ) +
                  '</td>'
                : '') +
              '</tr>',
          )
          .join('') +
        '</tbody></table></div>'
      if (old?.dataset.range === key) {
        $s('table').scrollTop = old.scrollTop
        $s('table').scrollLeft = old.scrollLeft
      }
    }
    function render() {
      drawList()
      drawControls()
      drawGrid()
      rebuild()
      icons()
      $s('list').querySelector('.selected')?.scrollIntoView({ block: 'nearest' })
    }
    function updateSheet(t, rows) {
      if (!writable(t)) throw Error('Use an input sheet to edit values.')
      const next = { ...t, rows, revision: t.revision + 1 }
      S.sheets([next])
      record()
      sheets = sheets.map((s) => (s.id === t.id ? next : s))
      dirty = true
    }
    function enter(t, i, j, values) {
      const w = t.headers.length
      if (
        values.some((r) => r.length + j > w) ||
        values.length + i > 100000 ||
        w * (i + values.length) > 1000000
      )
        throw Error('Paste into a new worksheet to keep all columns, or select a smaller range.')
      const rows = t.rows.slice()
      values.forEach((v, k) => {
        const r = rows[i + k]?.slice() || Array(w).fill(null)
        v.forEach((x, b) => (r[j + b] = x === '' ? null : x))
        rows[i + k] = r
      })
      updateSheet(t, rows)
      rebuild()
    }
    grid.addEventListener('paste', (e) => {
      const el = e.target.closest('[data-sgc]'),
        v = e.clipboardData?.getData('text/plain')
      if (!el || el.readOnly || !v || !/\t|\n|\r/.test(v)) return
      e.preventDefault()
      try {
        const [i, j] = el.dataset.sgc.split(':').map(Number)
        enter(sourceFor(), i, j, W.parse(v, v.includes('\t') ? '\t' : undefined))
        render()
        cell(i, j)?.focus()
      } catch (e) {
        error(e)
      }
    })
    function setSheet(t, fresh = false) {
      const old = current(),
        start = starter(t)
      if (fresh) {
        config = start
        style = {}
        index = 0
      } else {
        const s = start.series[0],
          prev = sourceFor(old)
        if (config.series.length === 1 && old.x != null && config.x === prev?.headers[pos(old.x, prev)])
          config.x = start.x
        for (const k of Object.keys(M.roles)) {
          const label = prev?.headers[pos(old[k], prev)]
          if (label && t.headers.includes(label)) s[k] = label
        }
        if (old.shape) {
          s.shape = old.shape
          if (!old.x && old.x !== 0) delete s.x
          if (old.summary) s.summary = old.summary
          if (old.spread != null && s.spread == null) s.spread = t.headers[2] ?? ''
        }
        if (old.name) s.name = old.name
        config.series[index] = s
        if (config.series.length === 1 && !M.isPart(s.shape)) config.xMode = start.xMode
        fillRoles(s)
      }
      page = offset = 0
      inputMode = 'grid'
    }
    function fillRoles(s) {
      const t = sourceFor(s)
      if (!t) return
      if (M.isPart(s.shape)) config.xMode = 'category'
      if (['vectors', 'segments', 'xyerror'].includes(s.shape)) config.xMode = 'number'
      if (s.summary && s.summary !== 'raw') delete s.label
      const occupied = new Set(['x', 'y', ...M.extra(s)].map((k) => pos(s[k])))
      for (const k of M.extra(s))
        if (s[k] == null || s[k] === '') {
          const i = t.headers.findIndex((h, j) => !occupied.has(j) && numberColumn(t, j))
          if (i !== -1) {
            occupied.add(i)
            s[k] = t.headers[i]
          }
        }
    }
    function updateAxes() {
      if (style.tones?.some((t) => t.axis === 'right')) style.secondAxis = 'series'
      else if (style.secondAxis === 'series') style.secondAxis = 'none'
    }
    function changeValue(el) {
      const [k, p, f] = el.dataset.sgv.split(':')
      const t = sourceFor(),
        s = current(),
        value =
          el.type === 'checkbox'
            ? el.checked
            : el.type === 'number'
              ? el.value === ''
                ? null
                : el.valueAsNumber
              : el.value
      if (
        ['newName', 'headers', 'chooseY', 'splitBy', 'includeBlank'].includes(k) ||
        (value === 'missing' && (k === 'col' || f === 'column'))
      )
        return
      if (!el.checkValidity()) {
        el.reportValidity()
        return
      }
      record()
      switch (k) {
        case 'sheet':
          setSheet(byKey(value))
          break
        case 'col':
          if (value === 'none') delete s[p]
          else s[p] = t.headers[+value]
          break
        case 'shape':
          s.shape = value
          if (
            ['segments', 'vectors', 'xyerror', 'bubble'].includes(value) ||
            M.errors.includes(value) !== ['sem', 'sd', 'iqr', 'range'].includes(s.summary)
          )
            s.summary = 'raw'
          if (M.errors.includes(value) && s.low == null && t.headers.length === 3) s.spread = t.headers[2]
          fillRoles(s)
          break
        case 'interval':
          if (value === 'spread')
            s.spread =
              t.headers.find((h, i) => i !== pos(s.y) && i !== pos(s.x) && numberColumn(t, i)) ?? ''
          else delete s.spread
          fillRoles(s)
          break
        case 'summary':
          s.summary = value
          fillRoles(s)
          break
        case 'tone':
        case 'visible': {
          style.tones = tones()
          if (k === 'visible') style.tones[index].hidden = !value
          else if (value == null) delete style.tones[index][p]
          else style.tones[index][p] = value
          if (p === 'axis') updateAxes()
          break
        }
        case 'filter': {
          const w = s.where[+p]
          w[f] = f === 'column' ? t.headers[+value] : value
          if (f === 'test' && !['empty', 'filled'].includes(value)) w.value ??= ''
          break
        }
        case 'series':
          if (p === 'name' && style.tones?.[index]) delete style.tones[index].name
          if (value == null || value === '') delete s[p]
          else s[p] = value
          break
        case 'clearOrder':
          delete config.categories
          break
        case 'graph':
          if (['title', 'x', 'y', 'legend'].includes(p)) delete style[p]
          if (p === 'xMode' && value === 'number') delete config.categories
          config[p] = value
          break
        case 'style':
          if (value == null) delete style[p]
          else style[p] = value
          break
      }
      if (el.matches('input:not([type=checkbox])')) {
        if ((k === 'series' && p === 'name') || p === 'color') {
          drawList()
          icons()
        }
        rebuild()
        return
      }
      render()
    }
    root.addEventListener('change', (e) => {
      const el = e.target
      try {
        if (el.matches('[data-sgc]') && !el.readOnly) {
          const [i, j] = el.dataset.sgc.split(':').map(Number)
          enter(sourceFor(), i, j, [[el.value]])
        } else if (el.matches('[data-sgv]')) changeValue(el)
      } catch (e) {
        error(e)
        if (el.matches('[data-sgc]')) drawGrid()
      }
    })
    grid.addEventListener('input', (e) => {
      if (e.target.id === 'sg-text') paste = e.target.value
    })
    root.addEventListener('keydown', (e) => {
      if (e.isComposing) return
      const el = e.target
      if (e.key === 'Enter' && el.matches('input')) {
        e.preventDefault()
        const coord = el.dataset.sgc
        el.blur()
        if (coord) {
          const [i, j] = coord.split(':').map(Number),
            to = i + (e.shiftKey ? -1 : 1)
          if (to >= 0 && to < sourceFor().rows.length) {
            if (!cell(to, j)) {
              page = Math.floor(to / pageSize)
              drawGrid()
              icons()
            }
            cell(to, j)?.select()
          }
        }
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !el.matches('input,textarea')) {
        e.preventDefault()
        e.shiftKey ? restore(redo, undo) : restore(undo, redo)
      }
    })

    root.addEventListener('click', async (e) => {
      const el = e.target.closest('[data-sg]')
      if (!el || saving || el.disabled) return
      const [k, v] = el.dataset.sg.split(':')
      const t = sourceFor(),
        s = current()
      try {
        switch (k) {
          case 'format':
            return await commit(true)
          case 'backCols':
            offset--
            break
          case 'moreCols':
            offset++
            break
          case 'back':
            page--
            break
          case 'more':
            page++
            break
          case 'undo':
            return restore(undo, redo)
          case 'redo':
            return restore(redo, undo)
          case 'tab':
            paneMode = v
            drawControls()
            icons()
            return
          case 'choose':
            index = +v
            page = offset = 0
            inputMode = 'grid'
            break
          case 'table':
            inputMode = inputMode === 'hidden' ? 'grid' : 'hidden'
            break
          case 'paste':
            inputMode = 'paste'
            break
          case 'copySheet':
            await navigator.clipboard.writeText(W.delimited([t.headers, ...t.rows], '\t', true))
            message('Copied ' + t.name + ' with headings.')
            return
          case 'cancelPaste':
            inputMode = 'grid'
            break
          case 'usePaste': {
            const nt = W.asSheet(
              W.fromGrid(W.parse($s('text').value), get('headers').checked),
              get('newName').value.trim(),
              id(),
            )
            if (!nt.rows.length) throw Error('Include at least one row of values.')
            const fresh = initialDemo && config.series.every((x) => sourceFor(x)?.example)
            record()
            sheets = [...sheets, nt]
            setSheet(nt, fresh)
            paste = ''
            paneMode = 'setup'
            break
          }
          case 'addRow':
            updateSheet(t, [...t.rows, Array(t.headers.length).fill(null)])
            page = Math.floor(t.rows.length / pageSize)
            offset = 0
            render()
            cell(t.rows.length, 0)?.focus()
            return
          case 'deleteRow':
            updateSheet(
              t,
              t.rows.filter((_, i) => i !== +v),
            )
            break
          case 'source':
            if (v === s.sheet) return
            record()
            setSheet(byKey(v))
            break
          case 'columns':
          case 'splitBy': {
            const options =
              k === 'columns'
                ? {
                    columns: [...side.querySelectorAll('[data-sgv^="chooseY:"]:checked')].map(
                      (e) => t.headers[+e.dataset.sgv.split(':')[1]],
                    ),
                  }
                : { by: t.headers[+get('splitBy').value], empty: get('includeBlank').checked }
            const next = structuredClone({ config, style })
            M.split({ sheets }, next.config, next.style, index, options, preview?.chart.plot)
            record()
            config = next.config
            style = next.style
            const d = side.querySelector('details[data-sg-part="Make multiple series"]')
            if (d) d.open = false
            side.scrollTop = 0
            break
          }
          case 'clearColors':
            record()
            style.tones = tones().map(({ color, ...other }) => other)
            break
          case 'filter':
            record()
            ;(s.where ??= []).push({ column: s.y || 0, test: 'filled' })
            render()
            side.scrollTop = side.scrollHeight
            return
          case 'removeFilter':
            record()
            s.where.splice(+v, 1)
            break
          case 'delete':
          case 'plus':
          case 'copy':
          case 'up':
          case 'down': {
            record()
            const tone = tones(),
              prior = config.series.slice()
            if (k === 'delete') {
              config.series.splice(index, 1)
              tone.splice(index, 1)
              index = Math.max(0, index - 1)
            } else if (k === 'copy' || k === 'plus') {
              const n = structuredClone(s)
              if (k === 'plus' && t) {
                const options = t.headers.filter((h, j) => numberColumn(t, j) && j !== pos(s.x))
                const free = options.find(
                  (h) =>
                    !config.series.some((a) => a.sheet === t.id && pos(a.y, t) === t.headers.indexOf(h)),
                )
                n.y = free || options[(options.indexOf(t.headers[pos(s.y)]) + 1) % options.length] || s.y
                delete n.name
              }
              const newTone = k === 'copy' ? { ...tone[index] } : {}
              delete newTone.color
              config.series.splice(++index, 0, n)
              tone.splice(index, 0, newTone)
              paneMode = 'setup'
            } else {
              const to = index + (k === 'up' ? -1 : 1)
              config.series.splice(to, 0, config.series.splice(index, 1)[0])
              tone.splice(to, 0, tone.splice(index, 1)[0])
              index = to
            }
            page = offset = 0
            style.tones = tone
            try {
              M.reorder(
                style,
                preview?.chart.plot,
                config.series.map((s) => prior.indexOf(s)),
                { sheets },
                config,
              )
            } catch (e) {
              restore(undo, redo)
              throw e
            }
            updateAxes()
            inputMode = 'grid'
            break
          }
          default:
            return
        }
        render()
        if (k === 'paste') $s('text').focus()
      } catch (e) {
        error(e)
      }
    })
    async function commit(format = false) {
      if (!preview || saving || inputMode === 'paste' || !root.reportValidity()) return
      saving = true
      submit.disabled = act('format').disabled = true
      const work = root.querySelector('.sg-editor')
      work.inert = true
      message(dirty ? 'Updating linked analyses and graphs…' : 'Preparing graph…')
      try {
        let base = modified() ? { ...origin, sheets: kept() } : origin
        if (dirty) base = (await W.refresh(base, (payload) => LabUI.request('analyze', payload))).doc
        const replace = !!source && !extract
        const options = { action: replace ? 'replace' : 'insert', values: config, style }
        const r = engine.author.edit(base, [
          { op: 'seriesGraph', ids: replace ? [source.id] : [], options },
        ])
        await loadDoc(r.doc)
        if (!root.isConnected || !dialog.open) return
        if (origin !== doc) throw Error('The active page changed. Reopen this graph.')
        dialog.close()
        snapshot()
        doc = r.doc
        sel = r.selection
        mode = 'select'
        toolbar()
        finish()
        if (panel === 'layers' || panel === 'arrange') panelUI()
        if (format) await openDataLab({ target: one() })
      } catch (e) {
        if (root.isConnected && dialog.open) error(e)
        else toast(e.message)
      } finally {
        saving = false
        work.inert = false
        submit.disabled = act('format').disabled = !preview
      }
    }
    root.onsubmit = (e) => {
      e.preventDefault()
      commit()
    }
    root.querySelector('.sg-bottom').append(submit)
    render()
  }
  return { open }
})()
acts.seriesGraph = () => SeriesEditor.open()
acts.editSeries = () => SeriesEditor.open(one())
acts.extractSeries = () => SeriesEditor.open(one(), true)
acts.formatSeries = () => openDataLab({ target: one() })
