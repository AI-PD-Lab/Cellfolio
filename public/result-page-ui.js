// An overlay keeps the worksheet editor and current analysis intact until Apply.
const ResultPageUI = (() => {
  const P = ResultPages
  const label = (title, body) => `<label class="rp-field"><span>${esc(title)}</span>${body}</label>`
  const select = (k, title, choices, v) =>
    label(title, `<select data-rp-field="${k}">${LabUI.options(choices, v)}</select>`)
  const num = (k, title, v, min, max) =>
    label(title, `<input type="number" min="${min}" max="${max}" data-rp-field="${k}" value="${v}">`)
  const toggle = (k, title, on) =>
    `<label class="lab-check"><input type="checkbox" data-rp-field="${k}" ${on ? 'checked' : ''}>${esc(title)}</label>`
  const layouts = [
    ['grid', 'Grid', 'layout-grid'],
    ['feature', 'Focus', 'panels-top-left'],
    ['banner', 'Wide top', 'layout-dashboard'],
    ['row', 'Row', 'columns-3'],
    ['stack', 'Stack', 'rows-3'],
  ]
  function open(ui, { original, sheet, result, settings, kind, index, style, plan }, place) {
    const choices = P.list(result)
    const groups = P.collections(result)
    const current = kind + ':' + index
    const initial = groups.find((g) => g.ids.includes(current)) || groups[0]
    const byId = new Map(choices.map((v) => [v.id, v]))
    const pageOk = DataExplorer.canUsePage(original)
    let selected = initial?.ids.slice() || [current],
      collection = initial?.id || ''
    if (!selected.includes(current)) {
      selected = [current, ...selected].slice(0, 12)
      collection = ''
    }
    const layout = {
      arrangement: initial?.arrangement || 'grid',
      destination: pageOk ? 'page' : 'board',
      preset: 'paper',
      labels: 'lower',
      gap: 24,
      margin: 34,
      size: 30,
      frames: false,
      slices: false,
      animate: false,
      ...plan?.layout,
    }
    if (plan?.items) {
      if (plan.items.some((v) => byId.get(v.id)?.name !== v.name))
        throw Error('The saved outputs changed. Reopen this analysis and choose the panels again.')
      selected = plan.items.map((v) => v.id)
      collection = groups.find((g) => g.ids.join() === selected.join())?.id || ''
    }
    const edits = new Map()
    let keep = !!Object.keys(style).length,
      active = null,
      filter = '',
      valid = false
    const outputs = () =>
      selected.map((key) => {
        const { kind, index } = byId.get(key)
        return { kind, index, style: { ...(key === current && keep ? style : {}), ...edits.get(key) } }
      })
    const config = () => ({ ...layout, animate: selected.length > 1 && layout.animate })
    ui.overlay(
      'Arrange results',
      `<div id="rpPage">
      <section id="rpChoices">
        <div class="rp-cap"><strong>Results</strong><span id="rpCount"></span><button type="button" class="rp-link" data-rp="clear">Clear</button></div>
        ${select('collection', 'Start with', [['', 'Custom selection'], ...groups.map((o) => [o.id, o.name])], collection)}
        <label class="lab-search">${ico('search')}<input id="rpFind" type="search" aria-label="Filter results" placeholder="Find a graph or table"></label>
        <div id="rpList"></div>
      </section>
      <section class="rp-main">
        <div class="rp-choices" role="group" aria-label="Layout">${layouts.map(([k, title, icon]) => `<button type="button" data-rp-layout="${k}">${ico(icon)}${title}</button>`).join('')}</div>
        <div id="rpPaper"></div>
        <div class="rp-legend"><strong id="rpSource"></strong><span id="rpDim"></span></div>
        <div id="rpNotice" role="status"></div>
      </section>
      <section id="rpTools"><strong>Page</strong>
        ${select('destination', 'Place on', [...(pageOk ? [['page', 'This empty page']] : []), ['board', 'New artboard']], layout.destination)}
        ${select(
          'preset',
          'Style',
          Object.entries(ScienceData.looks).map(([k, v]) => [k, v.name]),
          layout.preset,
        )}
        <div id="rpGrid"></div>
        <div class="rp-pair">
          ${select(
            'labels',
            'Labels',
            [
              ['lower', 'a b c'],
              ['upper', 'A B C'],
              ['numbers', '1 2 3'],
              ['none', 'None'],
            ],
            layout.labels,
          )}
          ${num('size', 'Size', layout.size, 5, 320)}
          ${num('gap', 'Gap', layout.gap, 0, 1200)}
          ${num('margin', 'Margin', layout.margin, 0, 1800)}
        </div>
        <div class="rp-toggles">${toggle('frames', 'Panel frames', layout.frames)}${toggle('slices', 'Export areas', layout.slices)}${toggle('animate', 'Reveal in order', layout.animate)}${keep ? toggle('keep', 'Keep preview style', true) : ''}</div>
        <div id="rpPanel"></div>
      </section>
    </div>`,
      'Place panels',
      async () => {
        if (!valid) throw Error('Check the page preview.')
        return place(outputs(), config())
      },
      'layout-grid',
    )
    const root = ui.query('#rpPage'),
      q = (s) => root.querySelector(s),
      field = (k) => q('[data-rp-field="' + k + '"]')
    const submit = root.closest('form').querySelector('[type=submit]')
    const drawIcons = (el) => lucide.createIcons({ root: el })
    function preview() {
      valid = false
      const box = q('#rpPaper'),
        notice = q('#rpNotice')
      box.replaceChildren()
      q('#rpDim').textContent = ''
      notice.textContent = ''
      try {
        if (!selected.length) throw Error('Choose a graph or table to start.')
        const out = P.build(engine, original, sheet, result, settings, outputs(), config(), true)
        const img = new Image()
        img.alt = 'Preview of ' + selected.length + ' linked panels'
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgDoc(out.doc))
        box.append(img)
        q('#rpDim').textContent = out.doc.w + ' × ' + out.doc.h
        notice.textContent =
          out.warnings.join(' ') ||
          'Each panel stays linked to the worksheet. Use Panel studio to refine the layout.'
        notice.classList.toggle('warn', !!out.warnings.length)
        valid = true
      } catch (e) {
        box.textContent = e.message
      }
      submit.disabled = !valid
      submit.lastChild.textContent = selected.length === 1 ? 'Place panel' : 'Place panels'
    }
    function list() {
      const el = q('#rpList'),
        position = el.scrollTop
      const shown = choices.filter((v) => !selected.includes(v.id) && v.name.toLowerCase().includes(filter))
      const move = (v, dir, disabled) =>
        `<button type="button" class="rp-icon" data-rp-move="${dir}" title="Move ${esc(v.name)} ${dir === 1 ? 'down' : 'up'}" ${disabled ? 'disabled' : ''}>${ico(dir === 1 ? 'chevron-down' : 'chevron-up')}</button>`
      function line(v, i) {
        const picked = i >= 0
        return `<div class="rp-line" data-rp-id="${v.id}" data-picked="${picked}">
          <label title="${esc(v.name)}"><input type="checkbox" data-rp-add="${v.id}" aria-label="${esc(v.name)}" ${picked ? 'checked' : selected.length === 12 ? 'disabled' : ''}>${ico(v.kind === 'table' ? 'table-2' : 'chart-no-axes-combined')}<span>${esc(v.name)}</span></label>
          ${picked ? `<button type="button" class="rp-icon" data-rp="edit" title="Edit ${esc(v.name)}" aria-pressed="${active === v.id}">${ico('sliders-horizontal')}</button>${move(v, -1, !i)}${move(v, 1, i === selected.length - 1)}` : ''}
          </div>`
      }
      el.innerHTML =
        selected.map((k, i) => line(byId.get(k), i)).join('') +
        ['plot', 'table']
          .map((kind) => {
            const remaining = shown.filter((v) => v.kind === kind)
            return remaining.length
              ? `<div class="rp-group">${kind === 'plot' ? 'Graphs' : 'Tables'}</div>` +
                  remaining.map((v) => line(v, -1)).join('')
              : ''
          })
          .join('')
      el.scrollTop = position
      field('collection').value = collection
      q('#rpCount').textContent = selected.length + ' / 12'
      q('[data-rp=clear]').disabled = !selected.length
      drawIcons(el)
    }
    function panel() {
      const el = q('#rpPanel'),
        v = byId.get(active)
      if (!v) {
        el.replaceChildren()
        return
      }
      const item = outputs().find((o) => o.kind === v.kind && o.index === v.index)
      const s = item.style
      el.innerHTML = `<div class="rp-cap"><strong>Panel ${selected.indexOf(active) + 1}</strong><button class="rp-link" type="button" data-rp="done">Done</button></div>
      ${label('Title', `<input type="text" maxlength="120" data-rp-field="title" value="${esc(s.title ?? v.name)}">`)}
      ${
        v.kind === 'table'
          ? `<div class="rp-pair">
      ${num('firstRow', 'First row', (s.startRow || 0) + 1, 1, v.rows)}${num('firstCol', 'First col.', (s.startCol || 0) + 1, 1, v.columns)}
      ${num('rowCount', 'Rows', s.rowCount || Math.min(v.rows, 10), 1, 60)}${num('colCount', 'Columns', s.colCount || Math.min(6, v.columns), 1, 24)}
      </div>`
          : select(
              'ratio',
              'Shape',
              [
                ['', 'Auto'],
                ['landscape', 'Landscape'],
                ['classic', 'Classic'],
                ['square', 'Square'],
                ['wide', 'Wide'],
                ['portrait', 'Portrait'],
                ['strip', 'Strip'],
              ],
              s.ratio || '',
            )
      }
      ${toggle('showTitle', 'Show title', s.showTitle !== false)}`
      if (v.kind === 'table')
        el.prepend(document.createTextNode(v.rows + ' rows × ' + v.columns + ' columns'))
      el.scrollIntoView({ block: 'nearest' })
    }
    function tools() {
      for (const btn of root.querySelectorAll('[data-rp-layout]')) {
        const k = btn.dataset.rpLayout
        btn.setAttribute('aria-pressed', String(layout.arrangement === k))
        btn.disabled = k === 'row' && selected.length > 8
      }
      const cols = Array.from({ length: Math.min(8, selected.length) }, (_, i) => [
        String(i + 1),
        String(i + 1),
      ])
      q('#rpGrid').innerHTML =
        layout.arrangement === 'grid'
          ? select('columns', 'Columns', [['', 'Auto'], ...cols], String(layout.columns || ''))
          : ''
      field('animate').disabled = selected.length < 2
      field('size').disabled = layout.labels === 'none'
    }
    function refresh() {
      if (!selected.includes(active)) active = null
      if (layout.arrangement === 'row' && selected.length > 8) layout.arrangement = 'grid'
      if (layout.columns > selected.length || layout.arrangement !== 'grid') delete layout.columns
      list()
      tools()
      panel()
      preview()
    }
    root.onclick = (e) => {
      const b = e.target.closest('button')
      if (!b || b.disabled) return
      const id = b.closest('[data-rp-id]')?.dataset.rpId
      const { rp: action, rpMove: dir, rpLayout: arrangement } = b.dataset
      if (arrangement) layout.arrangement = arrangement
      else if (action === 'edit' || action === 'done')
        active = action === 'done' || active === id ? null : id
      else if (action === 'clear') {
        selected = []
        collection = ''
      } else if (dir) {
        const old = selected.indexOf(id),
          next = old + Number(dir)
        if (old < 0 || next < 0 || next >= selected.length) return
        selected.splice(old, 1)
        selected.splice(next, 0, id)
        collection = ''
      } else return
      refresh()
      if (id) q('[data-rp-id="' + id + '"]')?.scrollIntoView({ block: 'nearest' })
    }
    q('#rpFind').oninput = (e) => {
      filter = e.target.value.toLowerCase().trim()
      list()
    }
    root.onchange = (e) => {
      const input = e.target,
        { rpField: k, rpAdd: key } = input.dataset
      if (key) {
        selected = input.checked ? [...selected, key] : selected.filter((o) => o !== key)
        collection = ''
        return refresh()
      }
      if (!k) return
      const v =
        input.type === 'checkbox'
          ? input.checked
          : input.type === 'number'
            ? input.valueAsNumber
            : input.value
      if (k === 'collection') {
        collection = v
        const batch = groups.find((c) => c.id === v)
        if (batch) {
          selected = batch.ids.slice()
          layout.arrangement = batch.arrangement
          delete layout.columns
        }
        return refresh()
      }
      if (k === 'keep') {
        keep = v
        panel()
      } else if (k === 'columns') {
        if (v) layout.columns = +v
        else delete layout.columns
      } else if (
        ['ratio', 'title', 'showTitle', 'firstCol', 'firstRow', 'colCount', 'rowCount'].includes(k)
      ) {
        const editsForPanel = edits.get(active) || {}
        if (k === 'firstCol' || k === 'firstRow')
          editsForPanel[k === 'firstCol' ? 'startCol' : 'startRow'] = v - 1
        else if (k === 'ratio' && !v) delete editsForPanel.ratio
        else editsForPanel[k] = v
        edits.set(active, editsForPanel)
      } else layout[k] = v
      field('size').disabled = layout.labels === 'none'
      preview()
    }
    q('#rpSource').textContent = sheet.name
    refresh()
  }
  return { open }
})()
