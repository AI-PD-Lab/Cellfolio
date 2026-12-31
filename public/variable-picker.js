// Variable assignment and category order are local to the current calculation.
// Ordinals always address assigned inputs, never the physical worksheet.
const VariablePicker = (() => {
  function factors(m, config, cols) {
    const s = m.categorySlots
    if (!s || config.facet?.series || Object.entries(s.unless || {}).some(([k, v]) => config[k] === v))
      return []
    if (s.positions) return s.positions.filter((v) => v < cols.length)
    const start = s.start + (s.shiftWhen && config[s.shiftWhen] ? 1 : 0)
    return cols
      .map((_, j) => j)
      .slice(start, Math.min(cols.length - (s.skipLast || 0), start + (s.count ?? cols.length)))
  }
  function reassign(m, config, before, after, order = config.levelOrder) {
    const next = {}
    if (order)
      for (const j of factors(m, config, after)) {
        const i = before.indexOf(after[j])
        if (i >= 0 && Array.isArray(order[i])) next[j] = order[i].slice()
      }
    return next
  }
  function profile(t, i) {
    let numeric = 0,
      text = 0
    const values = new Map()
    let overflow = false
    const first = []
    for (const row of t.rows) {
      const label = String(row[i] ?? '').trim()
      if (!label) continue
      if (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(label) && Number.isFinite(Number(label)))
        numeric++
      else text++
      if (first.length < 3 && !first.includes(label)) first.push(label)
      if (values.size < 200 || values.has(label)) values.set(label, (values.get(label) || 0) + 1)
      else overflow = true
    }
    return {
      i,
      name: t.headers[i],
      letter: Worksheets.column(i),
      values,
      first,
      kind: text ? (numeric ? 'mixed' : 'labels') : numeric ? 'numbers' : 'empty',
      missing: t.rows.length - numeric - text,
      overflow,
      count: numeric + text,
      eligible:
        !overflow && values.size > 0 && [...values.keys()].every((v) => Array.from(v).length <= 120),
    }
  }
  const byName = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })
  function arrange(values, fixed = [], mode = 'custom') {
    const rows = [...values.keys()]
    if (mode === 'first') return rows
    if (mode === 'count') return rows.sort((a, b) => values.get(b) - values.get(a))
    if (mode === 'az' || mode === 'za') {
      const sign = mode === 'az' ? 1 : -1
      const numeric = rows.every((v) => Number.isFinite(Number(v)))
      return rows.sort((a, b) => sign * (numeric ? Number(a) - Number(b) : byName.compare(a, b)))
    }
    const seen = new Set(fixed)
    const result = [...fixed.filter((v) => values.has(v)), ...rows.filter((v) => !seen.has(v))]
    return mode === 'reverse' ? result.reverse() : result
  }
  function move(list, i, j) {
    if (i < 0 || j < 0 || i >= list.length || j >= list.length || i === j) return list
    const result = list.slice()
    result.splice(j, 0, ...result.splice(i, 1))
    return result
  }
  function ordered(config, i) {
    const values = config.levelOrder?.[i]
    return (
      Array.isArray(values) &&
      values.length > 0 &&
      values.length <= 200 &&
      values.every((v) => typeof v === 'string' && v.length <= 240)
    )
  }
  function entry(m, config, cols, t) {
    if (!m.roles?.length || config.facet?.series) return ''
    const slots = factors(m, config, cols)
    const defined = slots.filter((i) => ordered(config, i))
    return (
      '<div class="vp-tools">' +
      LabUI.button(
        'pickVariables',
        'list-filter',
        'Find inputs',
        'Search columns by name, type or values',
        'border',
      ) +
      (slots.length
        ? LabUI.button(
            'orderLevels',
            'list-ordered',
            defined.length ? 'Order · ' + defined.length : 'Order categories',
            'Order levels and choose the first group',
            'border',
          )
        : '') +
      '</div>' +
      (defined.length
        ? '<div class="vp-active">' +
          defined
            .map(
              (i) =>
                '<div title="' +
                esc(config.levelOrder[i].join(' · ')) +
                '">' +
                esc(t.headers[cols[i]]) +
                ' · ' +
                esc(config.levelOrder[i].join(' → ')) +
                '</div>',
            )
            .join('') +
          '</div>'
        : '')
    )
  }
  function open(ui, m, settings, sheet, cols, ordering, save) {
    const t = Worksheets.contents(sheet)
    const data = t.headers.map((v, i) => profile(t, i))
    let selected = cols.slice()
    const byColumn = new Map(
      factors(m, settings, cols)
        .filter((i) => ordered(settings, i))
        .map((i) => [cols[i], settings.levelOrder[i].slice()]),
    )
    const inputRows = () => VariableUI.slots(m, settings, selected, t.headers.length)
    let active = Math.max(
      0,
      inputRows().findIndex((r) => r.enabled && !r.has && !r.optional),
    )
    let target = factors(m, settings, selected)[0]
    let q = '',
      filter = 'all',
      drag = null
    const typeLabels = { numbers: 'Numeric', labels: 'Text', mixed: 'Mixed', empty: 'Empty' }
    const fmt = (n) => n.toLocaleString()
    function action(act, label, icon = '', opts = {}) {
      return `<button type="button" data-vp="${act}" ${opts.disabled ? 'disabled' : ''} ${opts.active != null ? 'aria-pressed="' + !!opts.active + '"' : ''}
        title="${esc(opts.title || label)}" aria-label="${esc(opts.title || label)}">${icon ? ico(icon) : ''}${esc(label)}</button>`
    }
    ui.overlay(
      m.title,
      '<div id="vpPicker"></div>',
      'Apply',
      () => {
        const rows = inputRows()
        if (selected.length < m.min || rows.some((r) => !r.has && !r.optional))
          throw Error('Choose a column for each required input.')
        const levelOrder = {}
        let size = 0
        for (const j of factors(m, settings, selected)) {
          const labels = byColumn.get(selected[j])
          if (!labels) continue
          const d = data[selected[j]]
          if (!d.eligible || labels.some((v) => !d.values.has(v)))
            throw Error(
              'Review category order for ' + d.name + '. Use First seen to restore the current categories.',
            )
          size += labels.reduce((n, l) => n + l.length, 0)
          levelOrder[j] = labels
        }
        if (size > 16000) throw Error('Specify fewer or shorter category labels.')
        save(selected, levelOrder)
      },
      'check',
    )
    const root = ui.query('#vpPicker')
    const find = (selector) => root.querySelector(selector)
    const error = (message) => {
      ui.query('#labOverlay .lab-error').textContent = message
    }
    function header() {
      const slots = factors(m, settings, selected)
      if (!slots.includes(target)) target = slots[0]
      if (!slots.length) ordering = false
      return `<div class="vp-nav">${action('variables', 'Variables', 'columns-3', { active: !ordering })}${m.categorySlots ? action('levels', 'Category order', 'list-ordered', { active: ordering, disabled: !slots.length }) : ''}<span>${esc(sheet.name)} · ${fmt(t.rows.length)} rows</span></div>`
    }
    function toolbar() {
      return `<div class="vp-search"><label>${ico('search')}<input type="search" aria-label="Find a column or category" value="${esc(q)}" placeholder="Find a column or category"></label>
        <select aria-label="Filter by column type">${LabUI.options(
          [
            ['all', 'All columns'],
            ['numbers', 'Numbers'],
            ['labels', 'Text'],
            ['mixed', 'Mixed'],
            ['few', '2–20 levels'],
            ['missing', 'Has blanks'],
          ],
          filter,
        )}</select></div>`
    }
    function left() {
      const rows = inputRows()
      if (!rows[active]?.enabled)
        active = Math.max(
          0,
          rows.findIndex((r) => r.enabled),
        )
      return `<div class="vp-aside"><h4>Assign to</h4>${rows
        .map((r, j) => {
          const d = r.has ? data[selected[r.index]] : null
          const desc = d ? d.letter + ' · ' + d.name : r.optional ? 'Optional' : 'Choose…'
          return `<div><button type="button" data-vp="slot:${j}" ${r.enabled ? '' : 'disabled'} aria-pressed="${j === active}" title="${esc(r.name + ' · ' + desc)}"><small>${esc(r.name)}</small><b>${esc(desc)}</b></button>${r.remove ? action('remove:' + j, '', 'x', { title: 'Remove ' + r.name }) : ''}</div>`
        })
        .join('')}</div>`
    }
    function choices() {
      const keyword = q.trim().toLowerCase()
      const current = inputRows()[active]
      const columns = data.filter((d) => {
        if (
          filter !== 'all' &&
          filter !== d.kind &&
          !(filter === 'missing' && d.missing) &&
          !(filter === 'few' && !d.overflow && d.values.size >= 2 && d.values.size <= 20)
        )
          return false
        if (!keyword) return true
        return [d.name, d.letter, ...d.values.keys()].some((v) => v.toLowerCase().includes(keyword))
      })
      const used = inputRows().filter((r) => r.has)
      return (
        `<div class="vp-count">${columns.length} columns · ${esc(current?.name || 'Input')}<span>Values</span></div>` +
        (columns
          .map((d) => {
            const usedBy = used.find((row) => selected[row.index] === d.i)
            const panel = settings.facet?.by?.includes(d.i)
            const swap = usedBy && usedBy.index !== current?.index
            const active = usedBy && !swap
            const desc = [
              d.overflow ? '200+ distinct' : d.values.size + ' distinct',
              d.missing ? fmt(d.missing) + ' blank' : '',
            ]
              .filter(Boolean)
              .join(' · ')
            const detail = panel
              ? 'Panel'
              : swap
                ? 'Swap · ' + usedBy.name
                : active
                  ? 'Assigned'
                  : fmt(d.count)
            return `<button type="button" class="vp-col" data-vp="choose:${d.i}" aria-pressed="${!!active}" ${panel || !current?.enabled || (!current.has && !!usedBy) ? 'disabled' : ''}>
          <span class="vp-code">${esc(d.letter)}</span>
          <div title="${esc(d.name)}"><b>${esc(d.name)}</b><small>${esc(d.first.join(' · ') || 'No values')}</small></div>
          <div class="vp-distinct"><strong class="vp-${d.kind}">${typeLabels[d.kind]}</strong><small>${esc(desc)}</small></div><span class="vp-badge" title="${esc(detail)}">${esc(detail)}</span></button>`
          })
          .join('') || '<p class="vp-empty">No columns match. Try a different filter.</p>')
      )
    }
    function orderView() {
      const d = data[selected[target]]
      const fixed = byColumn.get(d.i)
      const list = arrange(d.values, fixed)
      const absent = (fixed || []).filter((v) => !d.values.has(v))
      const aside = `<div class="vp-aside"><h4>Order by</h4>${factors(m, settings, selected)
        .map((j) => {
          const f = data[selected[j]]
          return `<button type="button" data-vp="target:${j}" aria-pressed="${target === j}"><small>${esc(f.letter)} · ${byColumn.has(f.i) ? 'Custom' : 'First seen'}</small><b>${esc(f.name)}</b></button>`
        })
        .join('')}</div>`
      const preset = (mode, label, icon) =>
        action('sort:' + mode, label, icon, { disabled: mode !== 'first' && !d.eligible })
      const top = `<div class="vp-sort">${preset('first', 'First seen', 'rotate-ccw')}${preset('az', 'A–Z')}${preset('za', 'Z–A')}${preset('count', 'Most first')}${preset('reverse', 'Reverse', 'arrow-down-up')}</div>`
      const warning = absent.length
        ? 'Missing · ' + absent.join(', ') + '. Choose First seen to reset.'
        : !d.eligible
          ? 'Choose 1–200 levels of up to 120 characters each.'
          : ''
      const rows = list
        .map((v, i) => {
          const act = (verb, icon, label, disabled) =>
            action(verb + ':' + i, '', icon, { disabled, title: label + ' ' + v })
          return `<div class="vp-level" draggable="true" data-rank="${i}">${ico('grip-vertical')}<span>${i + 1}</span><b title="${esc(v)}">${esc(v)}</b><small>${fmt(d.values.get(v))} rows</small>
          ${act('top', 'arrow-up-to-line', 'Move first', !i)}${act('up', 'chevron-up', 'Move up', !i)}${act('down', 'chevron-down', 'Move down', i === list.length - 1)}</div>`
        })
        .join('')
      return (
        aside +
        `<div class="vp-main">${top}<div class="vp-list">${warning ? '<p class="vp-warning">' + esc(warning) + '</p>' : ''}${d.eligible ? rows : ''}</div></div>`
      )
    }
    function render(focus = '', scroll = 0) {
      const nav = header()
      const body = ordering
        ? orderView()
        : left() +
          '<div class="vp-main">' +
          toolbar() +
          '<div class="vp-list">' +
          choices() +
          '</div></div>'
      const hint = ordering
        ? m.section === 'Make a graph'
          ? 'Drag to arrange categories in this graph. The worksheet stays in its original order.'
          : 'Drag to arrange categories. The first level can determine the reference and the sign of differences. Check the comparison labels.'
        : 'Choose an input on the left, then click a column. Counts and types describe the worksheet before omissions.'
      root.innerHTML = nav + '<div class="vp-section">' + body + '</div><p>' + esc(hint) + '</p>'
      icons()
      const list = find('.vp-list')
      list.scrollTop = scroll
      find('.vp-aside [aria-pressed=true]')?.scrollIntoView({ block: 'nearest' })
      const btn = focus && find('[data-vp="' + focus + '"]')
      if (btn && !btn.disabled) btn.focus({ preventScroll: true })
      if (focus === 'search') find('input')?.focus()
    }
    function swap(a, b, focus = '') {
      const d = data[selected[target]]
      const order = arrange(d.values, byColumn.get(d.i))
      const scroll = find('.vp-list').scrollTop
      byColumn.set(d.i, move(order, a, b))
      render(focus, b === 0 ? 0 : scroll)
      find('[data-rank="' + b + '"]')?.scrollIntoView({ block: 'nearest' })
    }
    root.onclick = (e) => {
      const btn = e.target.closest('[data-vp]')
      if (!btn || btn.disabled) return
      const [act, num] = btn.dataset.vp.split(':')
      const j = Number(num)
      error('')
      try {
        let scroll = 0,
          focus = ''
        if (act === 'variables' || act === 'levels') ordering = act === 'levels'
        if (act === 'target') target = j
        if (act === 'slot') {
          active = j
          focus = 'search'
        }
        if (act === 'choose' || act === 'remove') {
          const slot = inputRows()[act === 'remove' ? j : active]
          selected = VariableUI.assign(slot, act === 'remove' ? '' : j, selected)
          const next = inputRows().findIndex((r, k) => k > active && r.enabled && !r.optional)
          if (act === 'choose' && next !== -1) active = next
          q = ''
          filter = 'all'
        }
        if (act === 'sort') {
          const d = data[selected[target]]
          if (num === 'first') byColumn.delete(d.i)
          else byColumn.set(d.i, arrange(d.values, byColumn.get(d.i), num))
          focus = btn.dataset.vp
        }
        if (['top', 'up', 'down'].includes(act)) {
          const to = act === 'top' ? 0 : j + (act === 'up' ? -1 : 1)
          return swap(j, to, act + ':' + to)
        }
        render(focus, scroll)
      } catch (err) {
        error(err.message)
      }
    }
    function refresh() {
      q = find('input').value
      filter = find('select').value
      const list = find('.vp-list')
      list.innerHTML = choices()
      list.scrollTop = 0
    }
    root.oninput = (e) => {
      if (e.target.matches('input')) refresh()
    }
    root.onchange = (e) => {
      if (e.target.matches('select')) refresh()
    }
    root.onkeydown = (e) => {
      if (e.key === 'Enter' && e.target.matches('input')) {
        e.preventDefault()
        find('.vp-col:not(:disabled)')?.click()
      }
    }
    const clearDrop = () =>
      root.querySelectorAll('.vp-drop').forEach((el) => el.classList.remove('vp-drop'))
    root.ondragstart = (e) => {
      const row = e.target.closest('[data-rank]')
      if (!row || !e.dataTransfer) return
      drag = Number(row.dataset.rank)
      e.dataTransfer.effectAllowed = 'move'
      e.dataTransfer.setData('application/x-cellfolio-level', String(drag))
    }
    root.ondragover = (e) => {
      if (drag == null) return
      e.preventDefault()
      e.stopPropagation()
      const row = e.target.closest('[data-rank]')
      clearDrop()
      row?.classList.add('vp-drop')
    }
    root.ondrop = (e) => {
      if (drag == null) return
      e.preventDefault()
      e.stopPropagation()
      const row = e.target.closest('[data-rank]')
      const from = drag
      drag = null
      clearDrop()
      if (row) swap(from, Number(row.dataset.rank))
    }
    root.ondragend = () => {
      drag = null
      clearDrop()
    }
    render(ordering ? '' : 'search')
  }
  return { open, entry, reassign, factors, arrange, profile, move }
})()
