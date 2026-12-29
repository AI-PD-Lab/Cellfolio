// Inspect and reuse analysis steps without detaching linked worksheets.
const WorkflowUI = (() => {
  function open(ui, d, selected, meta, handlers) {
    const lineage = Worksheets.lineage(d)
    if (!lineage.length) throw Error('Open a worksheet first.')
    const { button: b, help, field: f, resultTable } = LabUI
    const sources = new Map(d.sheets.map((s) => [s.id, s]))
    const methods = new Map(meta.methods.map((m) => [m.id, m]))
    const title = (k) => methods.get(k)?.title || k
    const steps = new Map(lineage.map((s) => [s.id, s]))
    const display = (entry) =>
      entry.source
        ? title(entry.source.method)
        : entry.imageResult
          ? 'Image Lab'
          : entry.example
            ? 'Example'
            : 'Data'
    const glyph = (entry) => (entry.source ? 'calculator' : entry.imageResult ? 'image' : 'sheet')
    const info = (entry) => entry.rows.length + ' rows · ' + entry.headers.length + ' columns'
    let item = selected || lineage[0].id
    const child = (s) => b('focusSheet:' + s.id, glyph(s), s.name, 'View ' + s.name, 'border')
    function repeat() {
      const node = steps.get(item),
        s = sources.get(item)
      const choices = d.sheets
        .filter((t) => !node.path.includes(t.id) && item !== t.id && !node.descendants.includes(t.id))
        .map((t) => [t.id, t.name])
      if (!choices.length) throw Error('Import or create another worksheet to reuse this calculation.')
      const chain = [...node.path.slice(1), item].map((key) => sources.get(key))
      ui.overlay(
        'Repeat on new data',
        help(
          'Copy these ' +
            (chain.length === 1 ? 'settings' : chain.length + ' steps') +
            ' to new linked worksheets. The existing worksheets and graphs will stay in place.',
        ) +
          '<div class="wf-ordered">' +
          chain.map((v, i) => '<div><span>' + (i + 1) + '</span>' + esc(display(v)) + '</div>').join('') +
          '</div>' +
          f('wfTarget', 'Start with', choices[0][0], 'select', { choices }) +
          f('wfMatch', 'Match inputs', 'names', 'select', {
            choices: [
              ['names', 'By column name'],
              ['index', 'By position'],
            ],
          }) +
          help(
            'Each step uses its original column order and settings. Explicit references to a heading still require that heading.',
          ),
        'Repeat',
        async (layer) => {
          const args = [
            s.id,
            layer.querySelector('[data-bind=wfTarget]').value,
            layer.querySelector('[data-bind=wfMatch]').value === 'index',
          ]
          await handlers.repeat(...args, layer.querySelector('form'))
        },
        'copy-plus',
      )
    }
    function render() {
      const entry = sources.get(item),
        node = steps.get(item)
      const output = node.displays
        .map(
          (v) =>
            '<div class="wf-output">' +
            ico(v.kind === 'plot' ? 'chart-spline' : 'table-2') +
            '<span>' +
            esc(v.title) +
            '</span><small>' +
            esc(title(v.method)) +
            '</small></div>',
        )
        .join('')
      const earlier = node.path.map((k) => sources.get(k)).filter(Boolean)
      const code = entry.source?.options?.worksheetWhen || entry.source?.options?.worksheetMath
      const titleText = entry.source
        ? title(entry.source.method)
        : entry.imageResult
          ? 'Image measurements'
          : entry.origin || display(entry)
      const summary = entry.source ? methods.get(entry.source.method)?.help : ''
      const children = node.children.map((id) => child(sources.get(id))).join('')
      ui.query('#wfDetail').innerHTML =
        '<div class="wf-caption">' +
        ico(glyph(entry)) +
        '<h3>' +
        esc(entry.name) +
        '</h3></div>' +
        '<div class="wf-subtitle"><strong>' +
        esc(titleText) +
        '</strong><span>' +
        info(entry) +
        '</span></div>' +
        (node.missing
          ? help('One of the input worksheets is unavailable.')
          : node.stale
            ? help('Source data changed. Opening this sheet will refresh its calculations.')
            : '') +
        (earlier.length
          ? '<div class="wf-trail">' + earlier.map(child).join(ico('chevron-right')) + '</div>'
          : '') +
        (code ? '<pre>' + esc(code) + '</pre>' : summary ? help(summary) : '') +
        (entry.source
          ? '<div class="lab-row lab-wrap">' +
            b(
              'wfRevise',
              'sliders-horizontal',
              'Edit calculation',
              'Edit the source and settings for this result',
              'border',
            ) +
            b(
              'wfRepeat',
              'repeat-2',
              'Repeat on new data',
              'Copy all steps to a different source',
              'border',
            ) +
            '</div>'
          : '') +
        '<div class="wf-table">' +
        resultTable(entry, 0, Math.min(8, Math.max(1, Math.floor(640 / entry.headers.length)))) +
        '</div>' +
        (children || output ? '<h4>Used in</h4>' : '') +
        (children ? '<div class="wf-trail">' + children + '</div>' : '') +
        output
      for (const row of ui.all('#wfList [data-wf]'))
        row.setAttribute('aria-current', row.dataset.wf === item ? 'true' : 'false')
      icons()
    }
    const rows = lineage
      .map((node) => {
        const s = sources.get(node.id)
        return (
          '<button type="button" class="wf-sheet" data-wf="' +
          esc(s.id) +
          '" data-cmd="focusSheet:' +
          esc(s.id) +
          '" style="--level:' +
          Math.min(4, node.path.length) +
          '" title="' +
          esc(s.name) +
          '">' +
          (node.path.length ? ico('corner-down-right') : '') +
          ico(glyph(s)) +
          '<span><strong>' +
          esc(s.name) +
          '</strong><small>' +
          esc(display(s)) +
          '</small></span>' +
          (node.stale ? ico('refresh-cw') : '') +
          '</button>'
        )
      })
      .join('')
    ui.overlay(
      'Workbook',
      '<div id="wfWorkspace">' +
        '<div class="wf-nav"><label class="lab-search">' +
        ico('search') +
        '<input type="search" aria-label="Find a worksheet" placeholder="Find a worksheet…"></label>' +
        '<div id="wfList">' +
        rows +
        '</div></div><div id="wfDetail"></div></div>',
      'Open worksheet',
      () => handlers.open(item),
      'sheet',
    )
    const panel = ui.query('#wfWorkspace')
    panel.querySelector('input').oninput = (e) => {
      const v = e.target.value.toLowerCase().trim()
      for (const btn of panel.querySelectorAll('[data-wf]'))
        btn.hidden = !btn.textContent.toLowerCase().includes(v)
    }
    panel.addEventListener('click', (e) => {
      const cmd = e.target.closest('[data-cmd]')?.dataset.cmd
      if (!cmd) return
      e.stopPropagation()
      try {
        if (cmd.startsWith('focusSheet:')) {
          item = cmd.slice(11)
          render()
          ui.query('#wfDetail').scrollTop = 0
        } else if (cmd === 'wfRevise') {
          handlers.revise(item)
          ui.dismiss()
        } else if (cmd === 'wfRepeat') repeat()
      } catch (error) {
        ui.query('#labOverlay .lab-error').textContent = error.message
      }
    })
    render()
    ui.query('#wfList [aria-current=true]')?.scrollIntoView({ block: 'nearest' })
  }
  return { open }
})()
