// Define covariate profiles in worksheet units. Field names travel with
// each plan so a column change can't silently reinterpret a saved curve.
const EventProfiles = (() => {
  function entry(s) {
    const rows = s.eventProfiles?.rows || []
    return (
      '<div class="vp-tools">' +
      LabUI.button(
        'eventProfiles',
        'chart-spline',
        rows.length ? 'Edit curves · ' + rows.length : 'Estimate curves',
        'Set predictor values for fitted curves',
        'border',
      ) +
      '</div>' +
      (rows.length
        ? '<div class="vp-active">' +
          rows
            .slice(0, 3)
            .map((r) => '<div>' + esc(String(r?.name || '')) + '</div>')
            .join('') +
          (rows.length > 3 ? '<div>+' + (rows.length - 3) + ' more</div>' : '') +
          '</div>'
        : '')
    )
  }

  const percentile = (xs, p) => {
    if (!xs.length) return ''
    const index = (xs.length - 1) * p,
      lo = Math.floor(index)
    return Number((xs[lo] + (index - lo) * (xs[Math.ceil(index)] - xs[lo])).toPrecision(8))
  }
  function open(ui, m, s, meta, input, idx, apply) {
    const { options, help } = LabUI
    const columns = RegressionUI.columns(m, idx, s, input)
    const expression = String(s.hazardModel || 'all')
      .replace(/\s/g, '')
      .toUpperCase()
    const active = columns
      .map((v, i) => ({ ...v, i }))
      .filter((v) => expression.includes('ALL') || expression.includes('.') || expression.includes(v.key))
    if (!active.length) throw Error('Choose a model with at least one predictor first.')
    const fields = columns.map((v) => v.title)
    const data = input.rows.filter((row) =>
      active.every((v) => row[v.col] != null && String(row[v.col]).trim()),
    )
    for (const v of active) {
      if (v.factor) {
        v.list = [...new Set(data.map((row) => String(row[v.col]).trim()))].slice(0, 31)
        const ref = String(v.ref ?? v.list[0])
        if (v.list.includes(ref)) v.list = [ref, ...v.list.filter((k) => k !== ref)]
        v.base = v.list[0] ?? ''
      } else {
        v.nums = data
          .map((row) => Number(row[v.col]))
          .filter(Number.isFinite)
          .sort((a, b) => a - b)
        v.base = percentile(v.nums, 0.5)
      }
    }
    const prior = s.eventProfiles
    const matched = Array.isArray(prior?.fields) && JSON.stringify(fields) === JSON.stringify(prior.fields)
    const hasPlan = Array.isArray(prior?.rows) && prior.rows.length > 0
    const changed = hasPlan && !matched
    const base = () => {
      const cells = columns.map(() => null)
      for (const field of active) cells[field.i] = field.base
      return cells
    }
    const vary = active.find((v) => v.factor && v.list.length <= 12) || active[0]
    const range = (v) => {
      const proposed = v.factor ? v.list : [0.25, 0.5, 0.75].map((p) => percentile(v.nums, p))
      return [...new Set(proposed)].slice(0, 12).map((value) => {
        const values = base()
        values[v.i] = value
        return { name: (v.factor ? String(value) : v.title + ' ' + value).slice(0, 64), values }
      })
    }
    let rows = hasPlan
      ? prior.rows.slice(0, 12).map((row) => {
          const values = base()
          for (const v of active) {
            const j = prior.fields?.indexOf(v.title)
            if (j >= 0 && row.values?.[j] != null) values[v.i] = row.values[j]
          }
          return { name: String(row.name || ''), values }
        })
      : range(vary)
    const button = (cmd, name, title, icon, disabled = false) =>
      `<button type="button" class="border" data-ep="${cmd}" title="${esc(title)}" aria-label="${esc(title)}" ${disabled ? 'disabled' : ''}>${ico(icon)}${name ? '<span>' + esc(name) + '</span>' : ''}</button>`
    const selector = (id, label, pairs, value) =>
      `<label for="${id}">${label}<select id="${id}">${options(pairs, value)}</select></label>`
    const timed = m.id === 'cox_intervals'
    const quantity =
      m.id === 'fine_gray'
        ? 'Cumulative incidence'
        : timed && s.intervalMode === 'recurrent'
          ? 'Cumulative rate'
          : 'Survival'
    const tableHeader =
      '<th scope="col">Profile name</th>' +
      active
        .map(
          (v) =>
            `<th scope="col"><b>${esc(v.title)}</b><small>${v.factor ? v.list.length + ' categories' : v.nums.length ? esc(String(v.nums[0])) + ' to ' + esc(String(v.nums.at(-1))) : 'Numeric'}</small></th>`,
        )
        .join('') +
      '<th scope="col" aria-label="Row actions"></th>'
    const buttonBar = `<div class="ep-tools">${selector(
      'epVary',
      'Vary',
      active.map((v) => [String(v.i), v.title]),
      vary.i,
    )}${button('vary', 'Fill rows', 'Replace rows with categories or quartiles', 'list-restart')}<span class="spacer"></span>${button('add', 'Add profile', 'Add a profile at the reference levels and medians', 'plus')}</div>`
    ui.overlay(
      quantity + ' by profile',
      `<div id="epPanel">
      ${help('Give each curve a name and enter predictor values in the original units. The first row is the reference.')}
      ${changed ? '<p class="ep-warn">Predictor columns changed. Values follow matching names. Check the new columns before applying.</p>' : ''}
      ${buttonBar}
      <p class="ep-hint" id="epGuide"></p>
      <div class="ep-table"><table><thead><tr>${tableHeader}</tr></thead><tbody id="epRows"></tbody></table><p id="epEmpty" hidden>Apply to remove profile curves, or add a new row.</p></div>
      <div class="ep-bar"><div id="epCount" role="status"></div>${button('clear', 'Clear rows', 'Remove all profiles', 'eraser')}</div>
      <div id="epControls"><div class="ep-options">
        <label class="ep-bands"><input type="checkbox" id="epBands" ${s.eventBands ? 'checked' : ''}>Confidence bands</label>
        <label>Read at times<input id="epTimes" type="text" maxlength="500" placeholder="e.g. 3, 6, 12" value="${esc(String(s.profileTimes || ''))}"></label>
      </div>
      <div class="ep-options" id="epCompare">
        ${selector('epPairs', 'Compare hazards', meta.controls.profileCompare.choices, s.profileCompare || 'first')}
        ${selector('epAdjust', 'Adjust p values', meta.controls.adjust.choices, s.adjust || 'holm')}
      </div></div></div>`,
      'Apply profiles',
      () => {
        if (!rows.length)
          return apply({ eventProfiles: {}, eventBands: false, profileTimes: '', profileCompare: 'first' })
        const titles = new Set()
        const normalized = rows.map((row) => {
          const name = row.name.trim()
          if (!name || name.length > 64 || titles.has(name))
            throw Error('Give each profile a distinct name up to 64 characters.')
          titles.add(name)
          const values = base()
          for (const v of active) {
            const raw = row.values[v.i]
            if (
              String(raw ?? '').trim() === '' ||
              (v.factor ? !v.list.includes(String(raw)) : !Number.isFinite(Number(raw)))
            )
              throw Error('Check ' + v.title + ' in ' + name + '.')
            values[v.i] = v.factor ? String(raw) : Number(raw)
          }
          return { name, values }
        })
        const times = q('#epTimes').value.trim()
        if (times) {
          const list = times.split(/[,\s]+/).map(Number)
          if (
            list.length > 40 ||
            list.some((v, i) => v < 0 || !Number.isFinite(v) || (i && v <= list[i - 1]))
          )
            throw Error('Use up to 40 increasing nonnegative times.')
        }
        apply({
          eventProfiles: { fields, rows: normalized },
          profileTimes: times,
          eventBands: q('#epBands').checked,
          profileCompare: q('#epPairs').value,
          adjust: q('#epAdjust').value,
        })
      },
    )
    const panel = $('#epPanel'),
      q = (sel) => panel.querySelector(sel)
    function cell(v, row, j) {
      const value = String(row.values[v.i] ?? '')
      const common = `data-ep-val="${v.i}" aria-label="${esc(v.title)} · row ${j + 1}"`
      if (!v.factor) return `<input ${common} type="number" step="any" value="${esc(value)}">`
      const choices = v.list.map((k) => [k, k])
      if (!v.list.includes(value)) choices.unshift([value, 'Unavailable · ' + value])
      return `<select ${common}>${options(choices, value)}</select>`
    }
    const selected = () => active.find((v) => v.i === Number(q('#epVary').value))
    function summary() {
      const v = selected(),
        k = rows.length
      q('#epGuide').textContent =
        (v.factor
          ? v.list.length > 12
            ? 'Fill with the first 12 categories'
            : 'Fill with each category'
          : 'Fill with the lower quartile, median and upper quartile') +
        '. Other predictors start at their reference or median.'
      q('#epCount').textContent = k + ' / 12 profiles'
      q('[data-ep="add"]').disabled = k >= 12
      q('[data-ep="clear"]').disabled = !k
      q('#epControls').hidden = !k
      q('#epEmpty').hidden = !!k
      q('#epCompare').hidden = k < 2
      q('#epAdjust').disabled = q('#epPairs').value === 'none'
    }
    function render() {
      q('#epRows').innerHTML = rows
        .map(
          (row, j) =>
            `<tr data-ep-row="${j}"><th scope="row"><input data-ep-val="name" aria-label="Name · row ${j + 1}" maxlength="64" value="${esc(row.name)}"></th>${active.map((v) => '<td>' + cell(v, row, j) + '</td>').join('')}<td><div class="ep-actions">${j ? button('first', '', 'Use as reference', 'arrow-up-to-line') : '<span title="Reference">Ref</span>'}${button('copy', '', 'Duplicate profile', 'copy', rows.length >= 12)}${button('remove', '', 'Remove profile', 'trash-2')}</div></td></tr>`,
        )
        .join('')
      summary()
      icons()
    }
    function update(e) {
      const k = e.target.dataset.epVal
      if (k == null) return
      const row = rows[Number(e.target.closest('tr').dataset.epRow)]
      if (k === 'name') row.name = e.target.value
      else row.values[Number(k)] = e.target.value
    }
    panel.oninput = update
    panel.onchange = (e) => {
      update(e)
      summary()
    }
    panel.onclick = (e) => {
      const node = e.target.closest('[data-ep]')
      if (!node || node.disabled) return
      const k = node.dataset.ep,
        i = Number(node.closest('tr')?.dataset.epRow)
      if (k === 'vary') rows = range(selected())
      else if (k === 'clear') rows = []
      else if (k === 'first') rows.unshift(...rows.splice(i, 1))
      else if (k === 'remove') rows.splice(i, 1)
      else if (k === 'add' || k === 'copy') {
        let num = rows.length + 1
        while (rows.some((r) => r.name === 'Profile ' + num)) num++
        rows.push({ name: 'Profile ' + num, values: k === 'copy' ? rows[i].values.slice() : base() })
      }
      render()
      if (k === 'add' || k === 'copy') {
        const field = q('tr:last-child input[data-ep-val="name"]')
        field.focus()
        field.select()
      }
    }
    render()
  }
  return { open, entry }
})()
