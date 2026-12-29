// Parameter order comes from the same model catalog served to MCP. Custom
// expressions list each coefficient once, at its first appearance.
const CurveUI = (() => {
  const fields = ['initial', 'lower', 'upper', 'fixed', 'shared', 'parameters']
  function keys(m, options) {
    return fields.filter((k) => m.controls.includes(k) && (k !== 'shared' || options.fitShare !== false))
  }
  function names(options, meta) {
    if (options.equation)
      return (meta.parameterOrder[options.equation] || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    const formula = String(options.formula || options.plotFormula || '')
    const tokens =
      formula.replace(/(?:\d+\.?\d*|\.\d+)[eE][+-]?\d+/g, ' ').match(/[A-Za-z][A-Za-z0-9_]*/g) || []
    const exclude = new Set(['pi', 'x', 'e', ...meta.functions])
    return [...new Set(tokens.filter((k) => !exclude.has(k)))].slice(0, 10)
  }
  const read = (v) =>
    Array.isArray(v)
      ? v
      : String(v ?? '')
          .split(',')
          .map((v) => v.trim())
  function control(m, options, meta, k) {
    const cols = keys(m, options)
    if (k === 'shared' && options.fitShare === false) return ''
    if (!cols.includes(k)) return null
    if (k !== m.controls.find((k) => cols.includes(k))) return ''
    const labels = names(options, meta)
    if (!labels.length) return LabUI.help('Use a letter other than x to add a parameter.')
    const parts = []
    if (cols.includes('shared')) {
      const fixed = read(options.fixed)
      const total = labels.filter(
        (key, i) =>
          (fixed[i] == null || fixed[i] === '') &&
          (options.shared === 'all' || read(options.shared).includes(key)),
      ).length
      parts.push(total + ' shared')
    }
    const fixed = read(options.fixed).filter((v) => v !== null && v !== '').length
    if (fixed) parts.push(fixed + ' fixed')
    const title = cols.includes('parameters') ? 'Set parameter values' : 'Edit parameters'
    return (
      '<div class="dl-param">' +
      LabUI.button('fitEdit', 'sliders-horizontal', title, '', 'border') +
      (parts.length ? LabUI.help(parts.join(' · ')) : '') +
      '</div>'
    )
  }
  function edit(ui, m, options, meta, change) {
    const labels = names(options, meta)
    const keysHere = keys(m, options)
    const heads = {
      initial: 'Initial',
      lower: 'Lower',
      upper: 'Upper',
      fixed: 'Fixed',
      shared: 'Share',
      parameters: 'Value',
    }
    const h = '<tr><th>Parameter</th>' + keysHere.map((k) => '<th>' + heads[k] + '</th>').join('') + '</tr>'
    const rows = labels
      .map(
        (v, i) =>
          '<tr><th scope="row">' +
          esc(v) +
          '</th>' +
          keysHere
            .map((k) => {
              const a = read(options[k]),
                attrs =
                  ' data-coeff="' +
                  k +
                  '" data-index="' +
                  i +
                  '" aria-label="' +
                  esc(v + ' ' + heads[k]) +
                  '"'
              if (k === 'shared')
                return (
                  '<td><input type="checkbox"' +
                  attrs +
                  (options.shared === 'all' || a.includes(v) ? ' checked' : '') +
                  '></td>'
                )
              return (
                '<td><input type="number" step="any" placeholder="' +
                (['initial', 'parameters'].includes(k) ? 'Auto' : '—') +
                '"' +
                attrs +
                ' value="' +
                esc(a[i] ?? '') +
                '"></td>'
              )
            })
            .join('') +
          '</tr>',
      )
      .join('')
    const description = options.equation
      ? meta.equations[options.equation]
      : options.formula || options.plotFormula
    const hint = keysHere.includes('parameters')
      ? 'Leave fields blank for default values.'
      : 'Blank values use automatic starts and the model’s default bounds.' +
        (keysHere.includes('fixed') ? ' A fixed value stays constant during the fit.' : '') +
        (keysHere.includes('shared') ? ' Share a parameter to estimate one value across all curves.' : '')
    const buttons =
      '<div class="lab-row"><button type="button" class="border" id="cfParamsReset">Reset values</button>' +
      (keysHere.includes('shared')
        ? '<button type="button" id="cfParamsShare">Toggle all shared</button>'
        : '') +
      '</div>'
    ui.overlay(
      'Parameters',
      LabUI.help(description) +
        '<div class="dl-coeff-wrap lab-scroll"><table class="dl-coeff"><thead>' +
        h +
        '</thead><tbody>' +
        rows +
        '</tbody></table></div>' +
        buttons +
        LabUI.help(hint),
      'Apply',
      (layer) => {
        const values = {}
        for (const k of keysHere) {
          const nodes = Array.from(layer.querySelectorAll('[data-coeff="' + k + '"]'))
          values[k] =
            k === 'shared'
              ? nodes.filter((node) => node.checked).map((node) => labels[+node.dataset.index])
              : nodes.map((node) => (node.value === '' ? null : +node.value))
          if (k !== 'shared' && values[k].every((v) => v === null)) values[k] = ''
        }
        for (let j = 0; j < labels.length; j++) {
          const min = values.lower?.[j] ?? -Infinity,
            max = values.upper?.[j] ?? Infinity
          const fixed = values.fixed?.[j],
            start = fixed ?? values.initial?.[j]
          if (!(min < max) || (start != null && (start < min || start > max)))
            throw Error('Check the bounds for ' + labels[j] + '.')
        }
        change(values)
      },
    )
    const { query: q, all } = ui
    const share = all('#labOverlay [data-coeff=shared]')
    if (share.length)
      q('#cfParamsShare').onclick = () => {
        const next = share.some((n) => !n.checked && !n.disabled)
        for (const n of share) if (!n.disabled) n.checked = next
      }
    const refresh = () => {
      for (const row of all('.dl-coeff tbody tr')) {
        const fixed = row.querySelector('[data-coeff=fixed]')?.value
        for (const n of row.querySelectorAll('[data-coeff=initial],[data-coeff=shared]'))
          n.disabled = !!fixed
      }
    }
    q('#cfParamsReset').onclick = () => {
      for (const n of all('.dl-coeff input'))
        if (n.type === 'checkbox') n.checked = true
        else n.value = ''
      refresh()
    }
    q('.dl-coeff').oninput = refresh
    refresh()
  }
  return { control, edit, fields, names }
})()
