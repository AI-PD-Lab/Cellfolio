// File exchange stays in the worksheet editor. A whole import commits together.
const WorkbookUI = (() => {
  const { field, help, request, binary, fileBytes } = LabUI
  const formats = /\.(xlsx?|pzfx|prismt?)$/i
  const dataFile = (file) => file && (formats.test(file.name) || /\.(csv|tsv)$/i.test(file.name))
  const pick = (key, label, initial, choices) => field(key, label, initial, 'select', { choices })
  const bind = (key, ui) => ui.query('#labOverlay [data-bind="' + key + '"]')
  const item = (t, i, on) =>
    '<label class="lab-check"><input type="checkbox" class="wb-which" value="' +
    i +
    '"' +
    (on ? ' checked' : '') +
    '><span>' +
    esc(t.name) +
    '<small>' +
    esc(
      [
        t.kind,
        t.rows != null ? t.rows + ' rows' : '',
        t.columns != null ? t.columns + ' columns' : '',
        t.hidden ? 'Hidden' : '',
        t.result ? 'Result' : '',
      ]
        .filter(Boolean)
        .join(' · '),
    ) +
    '</small></span></label>'
  async function open(ui, file, add, recovery) {
    const { query: q, all } = ui
    const format = file.name.split('.').pop().toLowerCase()
    const bytes = await fileBytes(file)
    const get = (options) => request('import', { format, bytes, ...options }, ui.events.signal)
    const prism = !format.startsWith('xls')
    const modern = prism && format !== 'pzfx'
    const initial = await get({ listOnly: true, includeResults: modern })
    if (!ui.alive()) return
    const sheets = initial.details
    const project = recovery && initial.project
    const hasFigure =
      project && (project.graphs.length || project.analyses.length || project.layouts.length)
    const first = Math.max(
      0,
      sheets.findIndex((t) => !t.hidden && !t.result && t.rows !== 0),
    )
    ui.message('Choose worksheets to import.')
    ui.overlay(
      'Import workbook',
      '<div class="lab-row"><strong class="wb-name">' +
        esc(file.name) +
        '</strong><div class="spacer"></div><button type="button" class="border" id="wbToggle">Select all</button></div>' +
        (hasFigure ? WorkbookReview.entry(project) : '') +
        '<div class="wb-choices lab-scroll">' +
        sheets.map((t, i) => item(t, i, i === first)).join('') +
        '</div>' +
        (prism
          ? pick('wbShape', 'Layout', 'wide', [
              ['wide', 'Wide · one column per measurement'],
              ['long', 'Long · one row per measurement'],
            ]) +
            field('wbExcluded', 'Include values marked as excluded', false, 'check') +
            help(
              'Long format keeps the original row, data set and replicate. Summary and multiple-variable tables keep their columns.',
            )
          : '') +
        initial.notes.map(help).join(''),
      'Import',
      async (layer) => {
        const indices = all('.wb-which:checked').map((el) => +el.value)
        if (!indices.length) throw Error('Select at least one worksheet.')
        const result = await get({
          indices,
          skipEmpty: true,
          includeResults: modern,
          ...(prism
            ? { layout: bind('wbShape', ui).value, includeExcluded: bind('wbExcluded', ui).checked }
            : {}),
        })
        if (!ui.alive() || !layer.contains(picker)) return
        const values = result.tables.map((t) =>
          Worksheets.asSheet(t, t.name, id(), { origin: file.name.slice(0, 200) }),
        )
        const notes = result.notes
          .filter((n) => !initial.notes.includes(n))
          .concat(result.tables.flatMap((t) => t.notes.map((n) => t.name + ' · ' + n)))
        add(values)
        if (notes.length) ui.overlay('Import notes', notes.map(help).join(''), 'Continue')
      },
      'folder-open',
    )
    const picker = q('#wbToggle')
    if (hasFigure)
      q('#wbRecover').onclick = () =>
        WorkbookReview.open(ui, {
          initial,
          get,
          file,
          recovery,
          excluded: bind('wbExcluded', ui).checked,
          back: () => open(ui, file, add, recovery),
        })
    const update = () => {
      const n = all('.wb-which:checked').length
      picker.innerText = n === sheets.length ? 'Clear all' : 'Select all'
      const submit = q('#labOverlay button[type=submit]')
      submit.disabled = !n
      submit.innerText = 'Import ' + n + (n === 1 ? ' sheet' : ' sheets')
    }
    picker.onclick = () => {
      const on = !!q('.wb-which:not(:checked)')
      all('.wb-which').forEach((el) => {
        el.checked = on
      })
      update()
    }
    for (const el of all('.wb-which')) el.onchange = update
    update()
  }
  const designs = [
    ['auto', 'Automatic'],
    ['xy', 'XY · first numeric column is X'],
    ['columns', 'Column'],
    ['grouped', 'Grouped'],
    ['nested', 'Nested'],
    ['survival', 'Survival · time and status'],
    ['variables', 'Multiple variables'],
    ['contingency', 'Contingency'],
    ['parts', 'Parts of whole'],
  ]
  const errors = [
    ['replicates', 'Raw values'],
    ['SD', 'Mean & SD'],
    ['SE', 'Mean & SEM'],
    ['CV', 'Mean & CV'],
    ['SDN', 'Mean, SD & N'],
    ['SEN', 'Mean, SEM & N'],
    ['CVN', 'Mean, CV & N'],
    ['low-high', 'Mean, low & high'],
    ['upper-lower-limits', 'Mean, upper & lower'],
  ]
  function save(ui, sheets, current, results, active, prism = false, exchange = false) {
    const { query: q } = ui
    const el = (key) => bind(key, ui)
    const ranges = [['current', 'Worksheet · ' + current.name]]
    if (active) ranges.push(['output', 'Result · ' + active.name])
    if (sheets.length > 1) ranges.push(['book', 'All worksheets (' + sheets.length + ')'])
    if (results.length)
      ranges.push([
        'report',
        'Worksheet and ' + results.length + ' result ' + (results.length === 1 ? 'table' : 'tables'),
      ])
    const form = 'wbFormat',
      which = 'wbRange'
    const formats = [
      ['xlsx', 'Excel workbook (.xlsx)'],
      ['pzfx', 'Prism XML data (.pzfx)'],
      ['csv', 'Comma-separated values (.csv)'],
      ['tsv', 'Tab-separated values (.tsv)'],
    ]
    ui.overlay(
      prism ? 'Open data in Prism' : 'Export data',
      pick(which, 'Include', active ? 'output' : 'current', ranges) +
        pick(
          form,
          'File format',
          prism ? 'pzfx' : 'xlsx',
          prism ? formats.filter((v) => v[0] === 'pzfx') : formats,
        ) +
        '<div id="wbDesign">' +
        pick('wbType', 'Prism table', 'auto', designs) +
        pick('wbRow', 'Row titles', 'auto', [
          ['auto', 'Detect from the first column'],
          ['yes', 'Use the first column'],
          ['no', 'No row titles'],
        ]) +
        '<div id="wbReps">' +
        pick('wbError', 'Measurement columns', 'replicates', errors) +
        field('wbRep', 'Columns per data set', 1, 'number', { min: 1, max: 256, step: 1 }) +
        help('Place each data set’s replicates or summary values in consecutive columns.') +
        '</div>' +
        help(
          'PZFX exports data only. Plots, analysis settings and links remain in the Cellfolio project.',
        ) +
        '</div>' +
        '<div id="wbPlain">' +
        help('Each sheet contains its current values. Column headings are included.') +
        '</div>' +
        (exchange && !prism ? DesktopExchange.option(true) : ''),
      prism ? 'Open copy' : 'Export',
      async (layer) => {
        const format = el(form).value,
          range = el(which).value
        const group =
          range === 'book'
            ? sheets
            : range === 'report'
              ? [current, ...results]
              : range === 'output'
                ? [active]
                : [current]
        const tables = group.map((t) => ({ name: t.name, ...Worksheets.contents(t) }))
        if (tables.some((t) => !t.rows.length)) throw Error('Remove empty sheets from the export first.')
        const name = tables.length === 1 ? tables[0].name : doc.name
        if (format === 'csv' || format === 'tsv') {
          if (tables.length !== 1) throw Error('Use Excel or Prism for several tables.')
          if (format === 'csv') LabUI.csv(tables[0])
          else
            download(
              '\uFEFF' + Worksheets.delimited([tables[0].headers, ...tables[0].rows], '\t', true),
              'text/tab-separated-values;charset=utf-8',
              'tsv',
              name,
            )
          return
        }
        const extra = {}
        if (format === 'pzfx') {
          extra.prismType = el('wbType').value
          if (el('wbRow').value !== 'auto') extra.rowTitles = el('wbRow').value === 'yes'
          if (!q('#wbReps').hidden) {
            extra.yFormat = extra.prismType === 'nested' ? 'replicates' : el('wbError').value
            extra.replicates = +el('wbRep').value
          }
        }
        if (prism) {
          const res = await DesktopExchange.request(
            { action: 'send', app: 'prism', format, label: name, tables, workbook: extra },
            ui.events.signal,
          )
          ui.message(
            'Opened ' + res.name + ' in Prism. Save changes there, then choose Prism › Bring back.',
          )
          return
        }
        const res = await request('workbook', { format, tables, ...extra }, ui.events.signal)
        if (!ui.alive() || !layer.contains(anchor)) return
        binary(res.bytes, res.mimeType, res.format, name)
        ui.message('Exported ' + tables.length + (tables.length === 1 ? ' table.' : ' tables.'))
      },
      'download',
    )
    const anchor = el(form)
    if (prism) anchor.parentElement.hidden = true
    const update = () => {
      const multi = ['book', 'report'].includes(el(which).value)
      for (const entry of el(form).options) entry.disabled = multi && ['csv', 'tsv'].includes(entry.value)
      if (multi && ['csv', 'tsv'].includes(el(form).value)) el(form).value = 'xlsx'
      q('#wbDesign').hidden = el(form).value !== 'pzfx'
      q('#wbPlain').hidden = el(form).value === 'pzfx'
      const design = el('wbType').value
      q('#wbReps').hidden = !['xy', 'grouped', 'nested'].includes(design)
      el('wbError').parentElement.hidden = design === 'nested'
      el('wbRep').parentElement.hidden = design !== 'nested' && el('wbError').value !== 'replicates'
      el('wbRep').disabled =
        q('#wbDesign').hidden || q('#wbReps').hidden || el('wbRep').parentElement.hidden
    }
    ;[which, form, 'wbType', 'wbError'].forEach((key) => (el(key).onchange = update))
    update()
  }
  return { open, save, formats, dataFile }
})()
