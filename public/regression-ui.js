// Compare specified regression models or screen whole predictor groups.
// Letters always refer to slots shown in Variables, regardless of sheet order.
const RegressionUI = (() => {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  const singleModel = (m) => m.controls.includes('hazardModel')
  function predictors(m, idx, options) {
    if (!singleModel(m)) return idx.slice(0, -1)
    const v = String(options[m.roleControl])
    const roles = m.roleChoices?.[v] || m.roles
    return idx.slice(roles.findIndex((r) => r.repeat))
  }
  const subjects = (input, idx, coding = {}) =>
    idx.map((col, i) => {
      const key = alphabet[i]
      const values = new Set()
      let text = false,
        count = 0
      for (const row of input.rows) {
        const x = row[col]
        if (x == null || String(x).trim() === '') continue
        if (!Number.isFinite(Number(x))) text = true
        count++
        if (values.size < 31) values.add(String(x).trim())
      }
      const levels = [...values]
      const factor = text || Object.hasOwn(coding, key)
      return { key, col, title: input.headers[col], count, text, factor, levels, ref: coding[key] ?? null }
    })
  function field(m, k, ctl, settings, idx, input) {
    const single = singleModel(m)
    if (!single && m.design !== 'regressionModels') return null
    const subset = m.id === 'best_subsets'
    if (k === 'termMandatory' || k === 'termModels' || k === 'hazardModel') return ''
    if (!['termCoding', 'termFocal', 'termBy'].includes(k)) return null
    const { button: b, help, field: f } = LabUI
    const v = settings[k] ?? ctl.default
    const rows = subjects(input, predictors(m, idx, settings), settings.termCoding)
    if (k === 'termCoding') {
      const selected = rows.filter((v) => v.factor).map((v) => v.title)
      const expr = subset
        ? 'Keep ' + (settings.termMandatory || 'no required predictors')
        : (single ? settings.hazardModel : settings.termModels) || 'all'
      return (
        '<div class="rg-overview">' +
        b(
          'termBuilder',
          'list-tree',
          subset ? 'Choose predictors' : single ? 'Build model' : 'Build models',
          'Edit regression terms and categorical references',
          'border',
        ) +
        '<code>' +
        esc(expr) +
        '</code>' +
        help('Predictors in order · ' + rows.map((v) => v.key + ' = ' + v.title).join(', ')) +
        (selected.length ? help('Categorical · ' + selected.join(', ')) : '') +
        '</div>'
      )
    }
    if (k === 'termFocal' || k === 'termBy') {
      const focal = k === 'termFocal'
      if (!focal && settings.termFocal === 'none') return ''
      const options = rows.filter((r) => focal || (r.factor && r.key !== settings.termFocal))
      if (!focal && !options.length && v === 'none') return ''
      const choices = [
        ...(focal ? [['auto', 'Automatic']] : []),
        ['none', 'None'],
        ...options.map((r) => [r.key, r.key + ' · ' + r.title]),
      ]
      if (!choices.some((o) => o[0] === v)) choices.push([v, 'Unavailable · ' + v])
      return f('option.' + k, ctl.label, v, 'select', { choices })
    }
    return null
  }
  function open(ui, m, input, idx, options, apply) {
    const { help, options: choices } = LabUI
    const single = singleModel(m)
    const rows = subjects(input, predictors(m, idx, options), options.termCoding)
    if (!rows.length || rows.length > 26) throw Error('Choose predictors and an outcome first.')
    const title = single
      ? (m.id === 'cox_intervals' ? idx.slice(1, 4) : idx.slice(0, 2))
          .map((i) => input.headers[i])
          .join(' · ')
      : input.headers[idx.at(-1)]
    const subset = m.id === 'best_subsets'
    const forced = new Set(
      String(options.termMandatory || '')
        .toUpperCase()
        .split(/[\s,+;]+/)
        .filter(Boolean),
    )
    let terms = single
      ? [String(options.hazardModel || 'all')]
      : String(options.termModels || 'all')
          .split(/[;\n|]/)
          .map((s) => s.trim())
          .filter(Boolean)
    if (!terms.length) terms = ['all']
    let current = 0
    let digits = 2
    const selected = new Set([rows[0].key])
    const button = (key, title, i = '', extra = '') =>
      '<button type="button" class="border" data-rg="' +
      key +
      '" ' +
      extra +
      '>' +
      (i ? ico(i) : '') +
      '<span>' +
      esc(title) +
      '</span></button>'
    const heading =
      '<div class="rg-y">' + ico('target') + '<strong>Outcome</strong><span>' + esc(title) + '</span></div>'
    const check = (key, value, label) =>
      '<label class="rg-choice"><input data-rg-edit="' +
      key +
      '" type="checkbox" ' +
      (value ? 'checked' : '') +
      '>' +
      label +
      '</label>'
    const dropdown = (key, label, v, l, disabled = false) =>
      '<label>' +
      label +
      '<select data-rg-edit="' +
      key +
      '" ' +
      (disabled ? 'disabled' : '') +
      '>' +
      choices(l, v) +
      '</select></label>'
    const predictor = (v) => {
      const { key, title, levels, text, factor, ref } = v
      const label = '<span class="rg-id">' + key + '</span><b>' + esc(title) + '</b>'
      const type = dropdown(
        'factor-' + key,
        'Type',
        factor ? 'factor' : 'number',
        [
          ['number', 'Numeric'],
          ['factor', 'Category'],
        ],
        text,
      )
      const levelsList = [['', 'First observed'], ...levels.map((f, i) => ['L' + i, f])]
      if (ref != null && !levels.includes(String(ref)))
        levelsList.push(['old', 'Unavailable · ' + String(ref)])
      const active =
        ref == null ? '' : levels.includes(String(ref)) ? 'L' + levels.indexOf(String(ref)) : 'old'
      const reference = factor
        ? dropdown('ref-' + key, options.termContrast === 'sum' ? 'Omit' : 'Reference', active, levelsList)
        : '<div><small>' + v.count + ' observed</small></div>'
      return (
        '<article>' +
        check('pick-' + key, subset ? forced.has(key) : selected.has(key), label) +
        '<div class="rg-encoding">' +
        type +
        reference +
        '</div>' +
        (factor && levels.length > 30 ? help('More than 30 levels. Check text in numeric columns.') : '') +
        '</article>'
      )
    }
    const lhs =
      '<section class="rg-vars"><h4>Predictors</h4>' +
      help(
        subset
          ? 'Select the predictors that every subset must contain.'
          : 'Select one or more predictors, then add a term on the right.',
      ) +
      '<div id="rgVariables"></div></section>'
    const rhs = subset
      ? '<section><h4>Candidate models</h4><div id="rgCount"></div>' +
        help(
          'Each categorical predictor enters with all its coefficients. Models use the same complete rows. Use the maximum size in Settings to limit the search.',
        ) +
        '</section>'
      : '<section><div class="rg-head">' +
        (single ? '<h4>Model</h4>' : '<h4>Models</h4>' + button('add', 'New model', 'plus')) +
        '</div><div id="rgModels"></div>' +
        '<h4 id="rgEdit">Edit terms</h4><div class="rg-tools">' +
        button('effects', 'Main effects') +
        button('interaction', 'Interaction') +
        button('full', 'Full interaction') +
        '<div class="rg-exponent">' +
        button('power', 'Power') +
        '<select data-rg-edit="exponent" aria-label="Power">' +
        choices(
          [2, 3, 4, 5, 6].map((v) => [v, '^' + v]),
          2,
        ) +
        '</select></div></div>' +
        '<div class="rg-tools">' +
        button('all', 'All predictors') +
        button('clear', single ? 'Clear terms' : 'Intercept only') +
        '</div>' +
        '<p id="rgAlert" role="status"></p>' +
        help(
          single
            ? 'Use one model without an intercept. A:B adds just the interaction. A*B also includes the two main effects.'
            : 'Every model includes an intercept. A:B adds just the interaction. A*B also includes the two main effects. Compare up to 12 models on the same observations.',
        ) +
        '</section>'
    ui.overlay(
      subset ? 'Choose required predictors' : single ? m.title : 'Regression models',
      '<div id="rgSetup"' +
        (single ? ' class="rg-single"' : '') +
        '>' +
        heading +
        '<div class="rg-body">' +
        lhs +
        rhs +
        '</div></div>',
      'Apply settings',
      () => {
        const termCoding = Object.fromEntries(rows.filter((r) => r.factor).map((r) => [r.key, r.ref]))
        const result = { termCoding }
        if (subset)
          result.termMandatory = rows
            .filter((r) => forced.has(r.key))
            .map((r) => r.key)
            .join(', ')
        else if (single) {
          const expr = terms[0].trim()
          if (!expr || expr === '1' || /[;\n|]/.test(expr) || expr.length > 1800)
            throw Error('Enter one model with at least one predictor.')
          result.hazardModel = expr
        } else {
          result.termModels = terms.map((t) => t.trim()).join('\n')
          if (terms.some((t) => !t.trim()) || result.termModels.length > 1800)
            throw Error('Keep each model on its own line, using up to 1,800 characters total.')
        }
        if (!single && !rows.some((r) => r.key === options.termBy && r.factor)) result.termBy = 'none'
        apply(result)
      },
    )
    const el = $('#rgSetup'),
      q = (k) => el.querySelector(k)
    function left() {
      q('#rgVariables').innerHTML = rows.map(predictor).join('')
    }
    function right() {
      if (subset) {
        const optional = rows.length - forced.size
        const max = +options.termSize || rows.length
        let count = 0,
          x = 1
        for (let i = 0; i <= Math.min(optional, max - forced.size); i++) {
          count += x
          x *= (optional - i) / (i + 1)
        }
        q('#rgCount').innerHTML =
          '<b>' +
          Math.round(count) +
          '</b> subsets before rank checks' +
          help(
            'Required predictors · ' +
              (rows
                .filter((r) => forced.has(r.key))
                .map((r) => r.title)
                .join(', ') || 'None'),
          )
        return
      }
      q('#rgAlert').textContent = ''
      q('#rgEdit').textContent = single ? 'Add terms' : 'Add to model ' + (current + 1)
      q('#rgModels').innerHTML = terms
        .map(
          (t, i) =>
            '<div class="rg-expression ' +
            (current === i ? 'rg-active' : '') +
            '"><span>' +
            (i + 1) +
            '</span><input aria-label="Model ' +
            (i + 1) +
            '" type="text" maxlength="1800" value="' +
            esc(t) +
            '" data-rg-expr="' +
            i +
            '">' +
            (single
              ? ''
              : button('copy-' + i, '', 'copy', 'aria-label="Copy model ' + (i + 1) + '"') +
                button(
                  'remove-' + i,
                  '',
                  'trash-2',
                  'aria-label="Remove model ' + (i + 1) + '" ' + (terms.length === 1 ? 'disabled' : ''),
                )) +
            '</div>',
        )
        .join('')
      icons()
    }
    const select = (i) => {
      current = i
      q('#rgEdit').textContent = single ? 'Add terms' : 'Add to model ' + (current + 1)
      el.querySelectorAll('.rg-expression').forEach((n, j) => n.classList.toggle('rg-active', i === j))
    }
    el.onfocusin = (e) => {
      if (e.target.dataset.rgExpr != null) select(+e.target.dataset.rgExpr)
    }
    el.oninput = (e) => {
      if (e.target.dataset.rgExpr != null) terms[+e.target.dataset.rgExpr] = e.target.value
    }
    el.onchange = (e) => {
      const node = e.target
      const [action, key] = (node.dataset.rgEdit || '').split('-')
      if (action === 'exponent') {
        digits = +node.value
        return
      }
      if (!key) return
      const row = rows.find((v) => v.key === key)
      if (action === 'pick') {
        const group = subset ? forced : selected
        if (node.checked) group.add(key)
        else group.delete(key)
        if (subset) right()
      } else if (action === 'factor') {
        row.factor = node.value === 'factor'
        row.ref = null
        left()
      } else if (action === 'ref')
        row.ref = node.value === 'old' ? row.ref : node.value ? row.levels[+node.value.slice(1)] : null
    }
    el.onclick = (e) => {
      const code = e.target.closest('[data-rg]')?.dataset.rg
      if (!code) return
      const [action, idx] = code.split('-')
      const keys = rows.filter((r) => selected.has(r.key)).map((r) => r.key)
      const alert = (msg) => (q('#rgAlert').textContent = msg)
      if (action === 'remove') {
        terms.splice(+idx, 1)
        current = Math.min(current, terms.length - 1)
      } else if (action === 'copy' || action === 'add') {
        if (terms.length >= 12) return alert('Compare at most 12 models.')
        current = terms.length
        terms.push(action === 'add' ? '1' : terms[+idx])
      } else if (action === 'all' || action === 'clear') {
        terms[current] = action === 'all' ? 'all' : single ? '' : '1'
      } else {
        if (!keys.length) return alert('Select a predictor first.')
        let extra = keys
        if (action === 'power') {
          if (keys.some((k) => rows.some((r) => r.key === k && r.factor)))
            return alert('Use powers with numeric predictors only.')
          extra = keys.map((k) => k + '^' + (digits || 2))
        } else if (action === 'interaction' || action === 'full') {
          if (keys.length < 2 || keys.length > 3) return alert('Select two or three predictors.')
          extra = [keys.join(action === 'full' ? '*' : ':')]
        }
        const parts = terms[current]
          .split('+')
          .map((t) => t.trim())
          .filter((x) => x && x !== '1')
        if (parts.some((t) => t.toLowerCase() === 'all') && action === 'effects')
          return alert('This model already includes every main effect.')
        terms[current] = [...new Set([...parts, ...extra])].join(' + ')
      }
      right()
    }
    left()
    right()
  }
  const columns = (m, idx, options, input) =>
    subjects(input, predictors(m, idx, options), options.termCoding)
  return { field, open, columns }
})()
