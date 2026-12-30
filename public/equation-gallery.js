// Visual picker for the same equations that science_catalog exposes to MCP.
// The diagram is an example of a function, never a fit to the open worksheet.
const EquationGallery = (() => {
  const limits = ['initial', 'lower', 'upper', 'fixed']
  const headings = ['Start', 'From', 'To', 'Fix']
  const refs = (v) =>
    Array.isArray(v)
      ? v
      : v
        ? String(v)
            .split(',')
            .map((s) => s.trim())
        : []
  const item = (v) => (typeof v === 'string' ? { equation: v } : clone(v))
  const button = (key, title, i = '', extra = '') =>
    '<button type="button" data-eq="' +
    esc(key) +
    '" title="' +
    esc(title) +
    '" aria-label="' +
    esc(title) +
    '" ' +
    extra +
    '>' +
    (i ? ico(i) : esc(title)) +
    '</button>'
  const title = (m, meta) => m.name || meta.curveGallery[m.equation]?.title || 'Custom equation'
  function sketch(v) {
    if (!v) return ico('function-square')
    const line = v.path
      .map(
        (x, j) =>
          (j ? 'L' : 'M') +
          (3 + (72 * j) / (v.path.length - 1)).toFixed(2) +
          ' ' +
          (34 - 30 * x).toFixed(2),
      )
      .join('')
    return (
      '<svg viewBox="0 0 78 38" class="eqSpark" aria-hidden="true"><path d="M2 2V35H76" stroke="#d4d7e8" fill="none" stroke-width="1"/><path d="' +
      line +
      '" fill="none" stroke="currentColor" stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    )
  }
  function entry(name, v, meta) {
    if (name === 'curveModels') {
      const models = v.map(item)
      return (
        '<div class="eqStart">' +
        LabUI.button(
          'equations:' + name,
          'chart-spline',
          'Choose models · ' + models.length,
          'Compare a set of equations',
          'border',
        ) +
        '<p>' +
        models.map((m) => esc(title(m, meta))).join(' · ') +
        '</p></div>'
      )
    }
    const model = meta.curveGallery[v]
    return (
      '<button type="button" class="border eqBrowse" data-cmd="equations:' +
      esc(name) +
      '" title="Browse equations by shape">' +
      sketch(model) +
      '<span>Browse equations</span></button>'
    )
  }
  function open(ui, key, options, meta, save) {
    const multi = key === 'curveModels'
    let rows = multi ? options.curveModels.map(item) : [{ equation: options[key] }]
    let index = 0,
      group = '',
      words = ''
    const selected = () => rows[index]
    const groupNames = [...new Set(Object.values(meta.curveGallery).map((t) => t.family))]
    ui.overlay(
      multi ? 'Compare equations' : 'Choose an equation',
      '<div id="eqStage" class="' +
        (multi ? 'eqSet' : 'eqSingle') +
        '"><div class="eqCatalog"><div class="eqBar"><input id="eqSearch" type="search" aria-label="Filter equations" placeholder="Search by name, shape or parameter"><select aria-label="Equation family" id="eqFamily">' +
        LabUI.options([['', 'All families'], ...groupNames], '') +
        '</select></div><div class="eqTiles lab-scroll"></div><div class="eqLegend">The shapes use example parameters. Your data will be fitted after you apply the model.</div></div><div class="eqDetail lab-scroll"></div></div>',
      multi ? 'Fit candidates' : 'Use equation',
      () => {
        if (multi) {
          if (rows.length < 2 || rows.length > 10) throw Error('Choose 2–10 models.')
          const names = new Set()
          for (const m of rows) {
            const label = title(m, meta)
            if (names.has(label.toLowerCase()))
              throw Error('Name each model differently. Check ' + label + '.')
            names.add(label.toLowerCase())
            const parameters = CurveUI.names(m, meta)
            if (!m.equation && (!m.formula?.trim() || !parameters.length))
              throw Error('Use a formula with coefficients for ' + label + '.')
            for (const [i, p] of parameters.entries()) {
              const low = m.lower?.[i] ?? -Infinity,
                high = m.upper?.[i] ?? Infinity
              const initial = m.fixed?.[i] ?? m.initial?.[i]
              if (!(low < high) || (initial != null && (initial < low || initial > high)))
                throw Error('Check the bounds of ' + p + ' for ' + label + '.')
            }
          }
        }
        save(multi ? rows : selected().equation)
      },
    )
    const el = ui.query('#eqStage'),
      q = (s) => el.querySelector(s)
    const pop = el.closest('.lab-pop')
    pop.classList.add('eqPop')
    const tiles = q('.eqTiles'),
      right = q('.eqDetail')
    const redraw = (container) => lucide.createIcons({ root: container })
    function grid() {
      const filtered = Object.entries(meta.curveGallery).filter(
        ([id, m]) =>
          (!group || m.family === group) &&
          words
            .split(/\s+/)
            .every((w) =>
              [id, m.title, m.family, meta.equations[id], meta.parameterOrder[id]]
                .join(' ')
                .toLowerCase()
                .includes(w),
            ),
      )
      tiles.innerHTML =
        filtered
          .map(([id, m]) => {
            const chosen = rows.some((r) => r.equation === id)
            return (
              '<button type="button" class="eqModel" data-model="' +
              esc(id) +
              '" title="' +
              esc(meta.equations[id]) +
              '" aria-pressed="' +
              chosen +
              '">' +
              sketch(m) +
              '<span>' +
              esc(m.title) +
              '</span>' +
              (chosen ? ico('check') : '') +
              '</button>'
            )
          })
          .join('') || '<p class="eqNone">No equations match. Change the family or search term.</p>'
      redraw(tiles)
    }
    function list() {
      if (!multi) return ''
      return (
        '<div class="eqTop"><strong>' +
        rows.length +
        ' of 10 models</strong><span></span>' +
        button('custom', 'Custom formula', '', 'class="border" ' + (rows.length >= 10 ? 'disabled' : '')) +
        '</div><div class="eqList">' +
        rows
          .map(
            (m, i) =>
              '<div class="eqItem ' +
              (index === i ? 'on' : '') +
              '"><button type="button" data-pick="' +
              i +
              '" title="' +
              esc(title(m, meta)) +
              '"><span class="eqNumber">' +
              (i + 1) +
              '</span><span class="clip">' +
              esc(title(m, meta)) +
              '</span></button>' +
              button('copy-' + i, 'Copy and constrain', 'copy-plus', rows.length >= 10 ? 'disabled' : '') +
              button('remove-' + i, 'Remove', 'x', rows.length < 2 ? 'disabled' : '') +
              '</div>',
          )
          .join('') +
        '</div>'
      )
    }
    function coefficients(m) {
      const names = CurveUI.names(m, meta)
      if (!names.length) return '<p>Include a free coefficient, for example m in m*x.</p>'
      return (
        '<div class="eqParams"><table><thead><tr><th>Parameter</th>' +
        headings.map((t) => '<th>' + t + '</th>').join('') +
        '</tr></thead><tbody>' +
        names
          .map(
            (p, j) =>
              '<tr><th>' +
              esc(p) +
              '</th>' +
              limits
                .map(
                  (k, h) =>
                    '<td><input data-limit="' +
                    k +
                    '" data-j="' +
                    j +
                    '" type="number" step="any" placeholder="–" aria-label="' +
                    esc(p + ' ' + headings[h]) +
                    '" value="' +
                    esc(String(refs(m[k])[j] ?? '')) +
                    '"></td>',
                )
                .join('') +
              '</tr>',
          )
          .join('') +
        '</tbody></table></div><p>Leave values blank for automatic starts and the default bounds. Use Fix for a constant.</p>'
      )
    }
    function detail() {
      const m = selected()
      const info = meta.curveGallery[m.equation]
      const hint = info
        ? [
            info.domain === 'positive' ? 'X > 0' : info.domain === 'nonnegative' ? 'X ≥ 0' : '',
            info.positive.length ? 'Positive parameters · ' + info.positive.join(', ') : '',
          ]
            .filter(Boolean)
            .join(' · ')
        : ''
      right.innerHTML =
        list() +
        (multi
          ? '<label>Model label<input id="eqName" maxlength="64" value="' +
            esc(m.name || '') +
            '" placeholder="' +
            esc(info?.title || 'Custom equation') +
            '"></label>'
          : '<div class="eqPreview">' + sketch(info) + '</div><h4>' + esc(info.title) + '</h4>') +
        (info
          ? '<div class="eqFormula">y = ' +
            esc(meta.equations[m.equation]) +
            '</div><p>' +
            esc(hint) +
            '</p>'
          : '<label>Equation for y<input type="text" id="eqFormula" maxlength="320" spellcheck="false" value="' +
            esc(m.formula || '') +
            '"></label><p>Use x, multiplication (*) and named parameters. Changing the formula resets its parameter values.</p>') +
        (multi
          ? '<div id="eqCoefficients">' + coefficients(m) + '</div>'
          : '<p class="eqBadge">' +
            esc(info.family) +
            '</p><strong>Example parameters</strong><div class="eqExamples">' +
            CurveUI.names(m, meta)
              .map((s, i) => '<span>' + esc(s) + '</span><b>' + esc(info.example[i]) + '</b>')
              .join('') +
            '</div>')
      redraw(right)
      const active = right.querySelector('.eqItem.on')
      if (active) active.scrollIntoView({ block: 'nearest' })
    }
    function add(m) {
      if (!multi) rows = [m]
      else {
        if (rows.length === 10) {
          ui.query('#labOverlay .lab-error').textContent = 'Use up to 10 models.'
          return
        }
        rows.push(m)
        index = rows.length - 1
      }
      grid()
      detail()
    }
    el.onclick = (e) => {
      const b = e.target.closest('button')
      if (!b) return
      ui.query('#labOverlay .lab-error').textContent = ''
      const { model, pick, eq = '' } = b.dataset
      if (model) {
        const i = rows.findIndex((m) => m.equation === model)
        if (i < 0) add({ equation: model })
        else {
          index = i
          detail()
        }
      } else if (pick != null) {
        index = Number(pick)
        detail()
      } else if (eq === 'custom') add({ formula: 'c + A*exp(-k*x)', name: 'Custom ' + (rows.length + 1) })
      else if (eq.startsWith('copy-')) {
        const m = clone(rows[Number(eq.slice(5))])
        m.name = title(m, meta).slice(0, 55) + ' ' + (rows.length + 1)
        add(m)
      } else if (eq.startsWith('remove-')) {
        const i = Number(eq.slice(7))
        rows.splice(i, 1)
        index = Math.max(0, Math.min(index - (i < index ? 1 : 0), rows.length - 1))
        detail()
        grid()
      }
    }
    el.oninput = (e) => {
      const n = e.target
      if (n.id === 'eqSearch') {
        words = n.value.trim().toLowerCase()
        grid()
        return
      }
      if (n.id === 'eqFamily') {
        group = n.value
        grid()
        return
      }
      const m = selected()
      if (n.id === 'eqName') {
        if (n.value.trim()) m.name = n.value.trim()
        else delete m.name
        q('.eqItem.on .clip').textContent = title(m, meta)
      }
      if (n.id === 'eqFormula') {
        m.formula = n.value
        for (const k of limits) delete m[k]
        q('#eqCoefficients').innerHTML = coefficients(m)
      }
      if (n.dataset.limit) {
        const k = n.dataset.limit
        const v = Array.from(q('#eqCoefficients').querySelectorAll('[data-limit="' + k + '"]'), (input) =>
          input.value === '' ? null : input.valueAsNumber,
        )
        if (v.every((z) => z === null)) delete m[k]
        else m[k] = v
      }
    }
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.id === 'eqSearch') e.preventDefault()
    })
    grid()
    detail()
    q('#eqSearch').focus()
  }
  return { entry, open }
})()
