// Plan comparisons by named cells. The calculation rechecks all factors and
// coefficients when the worksheet changes, including in an automated workflow.
const ContrastPlan = (() => {
  function selected(s) {
    return [s.contrastSet, s.summaryFollow, s.longFollow, s.posthoc].includes('planned')
  }
  function supports(s, method) {
    if (method === 'tukey')
      return (
        s.contrastSet === 'all' &&
        (!s.nestedInference || s.nestedInference === 'classic') &&
        (!s.modelTerms || s.modelTerms === 'all')
      )
    if (method === 'maxT')
      return (
        (!s.summaryF || s.summaryF === 'equal') &&
        (!s.longF || s.longF === 'anova') &&
        (!s.dfMethod || s.dfMethod === 'wald' || s.estimateMethod === 'ml') &&
        (!s.nestedInference || s.nestedInference === 'classic')
      )
    return true
  }
  function options(s, k, list) {
    if (k === 'longFollow' && ['kruskal', 'friedman'].includes(s.longF) && s.longFollow !== 'planned')
      return list.filter(([id]) => id !== 'planned')
    if (k === 'contrastInference') return list.filter(([id]) => supports(s, id))
    if (k === 'family') return list.filter(([id]) => id === 'study' || (id === 'named') === selected(s))
    return list
  }
  function sync(s, k) {
    if (!('contrastPlan' in s)) return
    if (!supports(s, s.contrastInference)) s.contrastInference = 'pointwise'
    if (s.family !== 'study' && (s.family === 'named') !== selected(s)) s.family = 'study'
    if (s.contrastInference === 'tukey' && s.compareAt && s.compareAt !== 'cells' && k !== 'family')
      s.family = 'slice'
  }
  function entry(s) {
    const rows = s.contrastPlan?.rows
    const n = Array.isArray(rows) ? rows.length : 0
    return (
      '<div class="vp-tools">' +
      LabUI.button(
        'comparisonPlan',
        'list-checks',
        n ? 'Edit comparisons · ' + n : 'Choose comparisons',
        'Choose specific cells or build a weighted contrast',
        'border',
      ) +
      '</div>' +
      (n
        ? '<div class="vp-active">' +
          rows
            .slice(0, 3)
            .map((r) => '<div>' + esc(String(r?.name ?? '')) + '</div>')
            .join('') +
          (n > 3 ? '<div>+ ' + (n - 3) + ' more</div>' : '') +
          '</div>'
        : '')
    )
  }
  const keyOf = (cell) => JSON.stringify(cell)
  function choices(m, s, table, cols) {
    if (m.comparisonInput) {
      const shape = m.comparisonInput
      if (cols.length < m.min) throw Error('Choose your groups and measurements first.')
      if (shape === 'summary' && cols.length !== 4)
        throw Error('Assign the group name, mean, SD or SEM, and N columns before planning.')
      if (shape === 'long' && ['kruskal', 'friedman'].includes(s.longF))
        throw Error('Choose a mean-based analysis to plan weighted comparisons.')
      const text = (r, i) => String(r[i] ?? '').trim()
      let names, ns
      if (shape === 'columns') {
        names = cols.map((j) => table.headers[j])
        const complete =
          m.id === 'repeated' ? table.rows.filter((row) => cols.every((j) => text(row, j))) : table.rows
        ns = cols.map((j) => complete.reduce((n, r) => n + Number(!!text(r, j)), 0))
      } else if (shape === 'summary') {
        names = table.rows.map((r) => text(r, cols[0]))
        ns = table.rows.map((r) => Number(text(r, cols[3])))
      } else {
        const profile = VariablePicker.profile(table, cols[0])
        names = VariablePicker.arrange(profile.values, s.levelOrder?.[0])
        ns = names.map((v) => profile.values.get(v))
      }
      if (
        names.length < 2 ||
        names.length > 40 ||
        names.some((n) => !n) ||
        new Set(names).size !== names.length
      )
        throw Error('Use 2–40 groups with distinct names.')
      const cells = names.map((v) => [v]),
        keys = new Map(cells.map((c, i) => [keyOf(c), i]))
      const counts = new Map(cells.map((c, i) => [keyOf(c), ns[i]]))
      return { names, cells, keys, counts, levels: [names], factors: ['Group'] }
    }
    const slots = VariablePicker.factors(m, s, cols),
      factors = slots.map((i) => table.headers[cols[i]])
    if (cols.length < m.min || !factors.length)
      throw Error('Choose your factors and outcome before planning comparisons.')
    const levels = slots.map((i) => {
      const profile = VariablePicker.profile(table, cols[i])
      if (!profile.eligible)
        throw Error('Choose a column with up to 200 short levels for ' + profile.name + '.')
      return VariablePicker.arrange(profile.values, s.levelOrder?.[i])
    })
    const count = levels.reduce((n, list) => n * list.length, 1)
    if (count < 2 || count > 150) throw Error('Use 2–150 combinations of factor levels.')
    const cells = levels.reduce((prev, vals) => prev.flatMap((c) => vals.map((v) => [...c, v])), [[]])
    const keys = new Map(cells.map((c, i) => [keyOf(c), i]))
    const counts = new Map()
    for (const row of table.rows) {
      if (cols.some((i) => !String(row[i] ?? '').trim())) continue
      const k = keyOf(slots.map((i) => String(row[cols[i]]).trim()))
      counts.set(k, (counts.get(k) || 0) + 1)
    }
    const names = cells.map((c) => c.join(' · '))
    if (new Set(names).size !== names.length)
      for (const [i, c] of cells.entries())
        names[i] = '[' + (i + 1) + '] ' + c.map((v, j) => factors[j] + ' = ' + v).join(' · ')
    return { factors, levels, cells, keys, counts, names }
  }
  function open(ui, m, s, sheet, cols, save) {
    const t = Worksheets.contents(sheet)
    const { factors, cells, keys, levels, counts, names } = choices(m, s, t, cols)
    const prior = s.contrastPlan
    const matches = keyOf(prior?.factors) === keyOf(factors)
    const hasPlan = Array.isArray(prior?.rows) && prior.rows.length > 0
    function index(cell) {
      return keys.get(keyOf(cell)) ?? -1
    }
    const label = (cell) =>
      names[index(cell)] ?? 'Missing · ' + (Array.isArray(cell) ? cell.join(' · ') : 'pick a cell')
    const term = (i, w) => ({ cell: cells[i], weight: w })
    const pair = (i = 1, j = 0) => ({ name: '', family: '', terms: [term(i, 1), term(j, -1)] })
    function normalize(r) {
      const row = {
        name: String(r?.name ?? '').slice(0, 100),
        family: String(r?.family ?? '').slice(0, 60),
      }
      row.terms =
        Array.isArray(r?.terms) && r.terms.length >= 2
          ? r.terms.slice(0, 32).map((u) => ({
              cell: Array.isArray(u?.cell) ? u.cell.map(String) : [],
              weight: Number(u?.weight),
            }))
          : pair().terms
      return row
    }
    function display(r, i) {
      if (r.name.trim()) return r.name.trim()
      if (
        r.terms.length === 2 &&
        r.terms.some((u) => u.weight === 1) &&
        r.terms.some((u) => u.weight === -1)
      )
        return (
          label(r.terms.find((u) => u.weight === 1).cell) +
          ' − ' +
          label(r.terms.find((u) => u.weight === -1).cell)
        ).slice(0, 100)
      return 'Comparison ' + (i + 1)
    }
    let rows = hasPlan && matches ? prior.rows.slice(0, 60).map(normalize) : [pair()]
    let active = 0,
      mode = s.family === 'named' ? 'named' : 'study'
    function uniquePair() {
      for (let j = 0; j < cells.length; j++)
        for (let i = j + 1; i < cells.length; i++) {
          if (
            !rows.some(
              (r) => r.terms.length === 2 && [i, j].every((k) => r.terms.some((u) => index(u.cell) === k)),
            )
          )
            return pair(i, j)
        }
      return pair()
    }
    function validate() {
      if (!rows.length) throw Error('Add a comparison.')
      const signatures = new Set(),
        titles = new Set()
      const result = rows.map((r, i) => {
        const name = display(r, i),
          family = r.family.trim()
        function fail(message) {
          active = i
          render()
          throw Error(name + ' · ' + message)
        }
        if (titles.has(name)) fail('Choose a distinct name.')
        titles.add(name)
        if (mode === 'named' && !family) fail('Give this family a name.')
        const map = new Map()
        for (const u of r.terms) {
          const j = index(u.cell)
          if (j < 0) fail('Choose a replacement for the missing cell.')
          if (map.has(j)) fail('Use each cell once.')
          if (!(Math.abs(u.weight) >= 1e-8 && Math.abs(u.weight) <= 1e6))
            fail('Use a nonzero weight or remove this term.')
          map.set(j, u.weight)
        }
        const weights = cells.map((c, i) => map.get(i) || 0)
        if (
          Math.abs(weights.reduce((a, b) => a + b, 0)) >
          1e-10 * weights.reduce((a, b) => a + Math.abs(b), 0)
        )
          fail('Weights must sum to zero.')
        const scale = weights.reduce((a, b) => (Math.abs(a) >= Math.abs(b) ? a : b))
        const signature = keyOf(weights.map((v) => +(v / scale).toFixed(13)))
        if (signatures.has(signature)) fail('This repeats another comparison.')
        signatures.add(signature)
        return { name, ...(family ? { family } : {}), terms: r.terms }
      })
      const plan = { factors, rows: result }
      if (keyOf(plan).length > 30000) throw Error('Use fewer comparisons or shorter names.')
      return { [m.contrastSelector]: 'planned', contrastPlan: plan, family: mode }
    }
    ui.overlay('Plan comparisons', '<div id="cpPlan"></div>', 'Use plan', () => save(validate()), 'check')
    const root = ui.query('#cpPlan')
    const error = (v) => {
      ui.query('#labOverlay .lab-error').textContent = v
    }
    function button(action, icon, title, style = '', disabled = false, hide = false) {
      return `<button type="button" class="${style}" data-cp="${action}" title="${esc(title)}" aria-label="${esc(title)}" ${disabled ? 'disabled' : ''}>${ico(icon)}${hide ? '' : esc(title)}</button>`
    }
    const mini = (act, icon, title, disabled = false) => button(act, icon, title, 'cp-mini', disabled, true)
    function items() {
      return rows
        .map(
          (r, i) =>
            `<button type="button" data-cp="row:${i}" aria-pressed="${i === active}"><b>${i + 1}</b><span>${esc(display(r, i))}<small>${esc(mode === 'named' ? r.family || 'Choose family' : r.terms.length === 2 ? 'Pair' : r.terms.length + ' terms')}</small></span></button>`,
        )
        .join('')
    }
    function line(u, i, r) {
      const idx = index(u.cell)
      const list = cells.map((c, j) => [j, names[j] + (counts.has(keyOf(c)) ? '' : ' · no rows')])
      if (idx < 0) list.unshift([-1, label(u.cell)])
      return `<div class="cp-term" data-sign="${u.weight > 0 ? 'plus' : u.weight < 0 ? 'minus' : ''}">
        <input aria-label="Weight ${i + 1}" data-cp-weight="${i}" type="number" step="any" min="-1000000" max="1000000" value="${Number.isFinite(u.weight) ? u.weight : ''}">
        <select data-cp-cell="${i}" aria-label="Cell ${i + 1}" title="${esc(label(u.cell))}">${LabUI.options(list, idx)}</select>
        <span title="${m.comparisonInput ? 'Reported observations' : 'Complete worksheet rows'}">${counts.get(keyOf(u.cell)) || 0}</span>
        ${mini('remove:' + i, 'x', 'Remove term ' + (i + 1), r.terms.length <= 2)}</div>`
    }
    function formula() {
      const r = rows[active]
      const sum = r.terms.reduce((s, u) => s + Number(u.weight || 0), 0)
      const expression = r.terms
        .map(
          (u, i) =>
            `<span>${u.weight < 0 ? '− ' : i ? '+ ' : ''}${Math.abs(u.weight) === 1 ? '' : +Math.abs(u.weight || 0).toPrecision(5) + ' × '}</span>${esc(label(u.cell))}`,
        )
        .join(' ')
      return `<div><b>${m.id === 'longitudinal' ? 'Group slopes' : 'Estimated means'}</b><span>Σ weights &nbsp; ${Math.abs(sum) < 1e-12 ? 0 : +sum.toPrecision(6)}</span></div><p>${expression}</p>`
    }
    function render() {
      const r = rows[active],
        maxed = rows.length >= 60
      const showChange = levels.filter((l) => l.length > 1).length >= 2
      const previous = root.querySelector('.cp-nav')?.scrollTop || 0
      root.innerHTML = `${hasPlan && !matches ? '<div class="cp-warning">The assigned factors changed. Rebuild the plan for the columns below, or cancel to keep your old plan.</div>' : ''}
        <div class="cp-header"><span>${esc(factors.join(' × '))}<small>${cells.length} ${m.comparisonInput ? 'groups' : 'cells'} · ${esc(m.comparisonInput ? m.title : t.headers[cols.at(-1)])}</small></span>
        <select id="cpMode" aria-label="How to adjust comparisons">${LabUI.options(
          [
            ['study', 'One family for all tests'],
            ['named', 'Separate named families'],
          ],
          mode,
        )}</select></div>
        <div class="cp-split">
          <div class="cp-aside"><div class="cp-bar"><strong>Comparisons · ${rows.length}</strong>${mini('up', 'chevron-up', 'Move up', !active)}${mini('down', 'chevron-down', 'Move down', active === rows.length - 1)}</div>
          <div class="cp-nav">${items()}</div>
          <div class="cp-add">${button('pair', 'plus', 'Add pair', '', maxed)}${showChange ? button('change', 'diff', 'Change vs change', '', maxed) : ''}</div></div>
          <div class="cp-section">
          <div class="cp-bar"><strong>Comparison ${active + 1}</strong>${mini('duplicate', 'copy', 'Duplicate', maxed)}${mini('delete', 'trash-2', 'Delete comparison', rows.length === 1)}</div>
          <label>Name<input id="cpName" placeholder="${esc(display({ ...r, name: '' }, active))}" maxlength="100" value="${esc(r.name)}"></label>
          ${
            mode === 'named'
              ? `<label>Family<input id="cpFamily" list="cpSets" maxlength="60" placeholder="e.g. Follow-up visits" value="${esc(r.family)}"></label><datalist id="cpSets">${Array.from(
                  new Set(rows.map((r) => r.family).filter(Boolean)),
                )
                  .map((s) => '<option value="' + esc(s) + '"></option>')
                  .join('')}</datalist>`
              : ''
          }
          <div class="cp-col"><span>Weight</span><span>${esc(factors.join(' · '))}</span><span>${m.comparisonInput === 'summary' ? 'N' : 'Rows'}</span></div>
          <div class="cp-terms">${r.terms.map((t, i) => line(t, i, r)).join('')}</div>
          <div class="cp-tools">${button('term', 'plus', 'Term', '', r.terms.length >= Math.min(cells.length, 32))}${button('reverse', 'arrow-left-right', 'Reverse sign')}${button('balance', 'equal', 'Balance last', '', r.terms.length < 3)}</div>
          <div id="cpFormula">${formula()}</div>
          <p>Use +1 and −1 for a pair. To average two cells, give each a weight of 0.5. All weights must add to zero.</p>
          </div>
        </div>`
      icons()
      const nav = root.querySelector('.cp-nav')
      nav.scrollTop = previous
      const current = nav.children[active]
      if (
        current.offsetTop < nav.scrollTop ||
        current.offsetTop + current.offsetHeight > nav.scrollTop + nav.clientHeight
      )
        current.scrollIntoView({ block: 'nearest' })
    }
    function refresh() {
      root.querySelector('.cp-nav').innerHTML = items()
      root.querySelector('#cpFormula').innerHTML = formula()
      root.querySelector('#cpName').placeholder = display({ ...rows[active], name: '' }, active)
    }
    root.oninput = (e) => {
      error('')
      const el = e.target,
        r = rows[active]
      if (el.id === 'cpName') r.name = el.value
      else if (el.id === 'cpFamily') r.family = el.value
      else if (el.hasAttribute('data-cp-weight')) {
        const value = el.valueAsNumber
        r.terms[+el.dataset.cpWeight].weight = value
        el.parentNode.dataset.sign = value > 0 ? 'plus' : value < 0 ? 'minus' : ''
      } else return
      refresh()
    }
    root.onchange = (e) => {
      const el = e.target
      if (el.id === 'cpMode') {
        mode = el.value
        render()
      }
      if (el.hasAttribute('data-cp-cell')) {
        const u = rows[active].terms[+el.dataset.cpCell]
        if (cells[+el.value]) u.cell = cells[+el.value]
        el.title = label(u.cell)
        el.nextElementSibling.textContent = counts.get(keyOf(u.cell)) || 0
        refresh()
      }
      error('')
    }
    function add(row) {
      if (!row.family) row.family = rows[active]?.family || ''
      rows.push(row)
      active = rows.length - 1
    }
    root.onclick = (e) => {
      const main = e.target.closest('button[data-cp]')
      if (!main || main.disabled) return
      const [op, n] = main.dataset.cp.split(':'),
        r = rows[active]
      error('')
      if (op === 'row') active = +n
      if (op === 'up' || op === 'down') {
        const target = active + (op === 'up' ? -1 : 1)
        rows.splice(target, 0, ...rows.splice(active, 1))
        active = target
      }
      if (op === 'delete') {
        rows.splice(active, 1)
        active = Math.min(active, rows.length - 1)
      }
      if (op === 'duplicate') add(normalize({ ...r, name: '' }))
      if (op === 'pair') add(uniquePair())
      if (op === 'change') {
        const dims = levels.map((a, i) => (a.length > 1 ? i : -1)).filter((i) => i >= 0)
        const a = dims[0],
          b = dims.at(-1)
        function cell(x, y) {
          const c = cells[0].slice()
          c[a] = levels[a][x]
          c[b] = levels[b][y]
          return index(c)
        }
        add({
          name: '',
          terms: [term(cell(1, 1), 1), term(cell(1, 0), -1), term(cell(0, 1), -1), term(cell(0, 0), 1)],
        })
      }
      if (op === 'reverse') r.terms = r.terms.map((u) => ({ ...u, weight: -u.weight }))
      if (op === 'balance') r.terms.at(-1).weight = -r.terms.slice(0, -1).reduce((s, u) => s + u.weight, 0)
      if (op === 'remove') r.terms.splice(+n, 1)
      if (op === 'term') {
        const i = cells.findIndex((c) => r.terms.every((u) => keyOf(c) !== keyOf(u.cell)))
        if (i >= 0) r.terms.push(term(i, 1))
      }
      render()
      if (op === 'term') root.querySelector('.cp-terms').lastElementChild.querySelector('input').focus()
    }
    render()
  }
  return { open, choices, sync, entry, options, selected }
})()
