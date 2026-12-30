// An analysis can be repeated on generated tables without changing the source.
const SimulationUI = (() => {
  const guide = (meta) => meta.controls.studyConfig.guide
  const groups = ['normal', 'lognormal', 'student', 'uniform', 'poisson', 'binomial', 'independent', 'pool']
  const tests = [
    ['lt', '<'],
    ['le', '≤'],
    ['gt', '>'],
    ['ge', '≥'],
    ['equal', '='],
    ['between', 'Between'],
    ['outside', 'Outside'],
  ]
  const option = (v, text, selected) =>
    '<option value="' +
    esc(String(v)) +
    '"' +
    (String(v) === String(selected) ? ' selected' : '') +
    '>' +
    esc(String(text)) +
    '</option>'
  const pick = (key, label, value, choices) =>
    '<label><span>' +
    esc(label) +
    '</span><select data-sim="' +
    esc(key) +
    '">' +
    choices.map(([v, n]) => option(v, n, value)).join('') +
    '</select></label>'
  const input = (key, label, value, type = 'text', extra = '') =>
    '<label><span>' +
    esc(label) +
    '</span><input data-sim="' +
    esc(key) +
    '" type="' +
    type +
    '" ' +
    (type === 'number' ? 'step="any" ' : '') +
    extra +
    ' value="' +
    esc(Array.isArray(value) ? value.join(', ') : String(value ?? '')) +
    '"></label>'
  const hint = (text) => '<p class="sim-help">' + esc(text) + '</p>'
  const button = (cmd, glyph, label, iconOnly = false) =>
    '<button data-sim-cmd="' +
    cmd +
    '" type="button" class="border" title="' +
    esc(label) +
    '" aria-label="' +
    esc(label) +
    '">' +
    ico(glyph) +
    (iconOnly ? '' : esc(label)) +
    '</button>'
  const num = (v) => (typeof v === 'number' ? String(+v.toPrecision(5)) : String(v ?? '–'))
  const title = (m, meta, settings) => {
    const s = settings.studyConfig || meta.controls.studyConfig.default
    const target = meta.methods.find((v) => v.id === s.method)
    return (
      '<div class="sim-card">' +
      LabUI.button('studyEdit', 'dices', 'Simulation design', '', 'border') +
      hint(
        [
          guide(meta).draw[s.draw],
          ...(m.id === 'study'
            ? [
                target?.title || 'Choose analysis',
                (s.metrics?.length || 1) +
                  ' tracked · ' +
                  (s.criteria?.length || 0) +
                  (s.criteria?.length === 1 ? ' criterion' : ' criteria'),
              ]
            : []),
        ].join(' · '),
      ) +
      '</div>'
    )
  }
  const fromAnalysis = (method, settings) => {
    const { columns, ...options } = settings
    delete options.agreementBoot
    delete options.rankPermute
    const draw = ['contingency', 'two_proportions'].includes(method.id)
      ? 'multinomial'
      : method.design === 'groups'
        ? 'independent'
        : 'rows'
    return { method: method.id, draw, settings: options }
  }
  function edit(ui, meta, table, options, repeat, apply) {
    const ref = guide(meta),
      catalog = meta.methods.filter((m) => m.studyAllowed)
    const draft = clone(options.studyConfig || meta.controls.studyConfig.default)
    draft.settings ||= {}
    draft.metrics ||= []
    draft.criteria ||= []
    const { columns } = options
    const labels = (columns || table.headers.map((v, i) => i)).map((i) => table.headers[i])
    const previewArgs = () => ({
      columns,
      studyConfig: clone(draft),
      seed: options.seed ?? 42,
      studyStart: options.studyStart ?? 0,
      ...(repeat ? { studyPilot: true } : {}),
    })
    let ticket = 0,
      cells = [],
      selected = new Set(),
      timer,
      clean = false,
      search = ''
    const q = (s) => ui.query('#simDesign ' + s)
    ui.overlay(
      repeat ? 'Monte Carlo study' : 'Generate a simulated worksheet',
      '<div id="simDesign"><div class="sim-input"></div><div class="sim-right"><div class="sim-run">' +
        button('preview', 'play', 'Preview run') +
        '<span aria-live="polite"></span></div><div class="sim-outputs"></div><div class="sim-criteria"></div></div></div>',
      repeat ? 'Run study' : 'Use design',
      async () => {
        if (!clean && !(await preview())) return false
        apply(clone(draft))
      },
      'play',
    )
    const root = ui.query('#simDesign')
    const main = q('.sim-input'),
      output = q('.sim-outputs'),
      criteria = q('.sim-criteria'),
      message = q('.sim-run span')
    const alive = () => ui.alive() && root.isConnected
    const method = () => catalog.find((v) => v.id === draft.method)
    const value = (k, v) => draft[k] ?? v
    const track = (m) => [m.table, m.row, m.column].join('/')
    function spec() {
      const fields = []
      const mode = draft.draw
      if (groups.includes(mode)) {
        const words = mode === 'binomial' ? 'Success probabilities' : 'Means'
        const dist = !['independent', 'pool'].includes(mode)
        const sd = dist && !['binomial', 'poisson'].includes(mode)
        const vector = (k, i) => {
          const raw = Array.isArray(draft[k]) ? draft[k] : String(value(k, '')).split(',')
          const v = raw.length === 1 ? raw[0] : raw[i]
          return (
            '<td><input type="number" step="any" data-sim="' +
            k +
            '.' +
            i +
            '" aria-label="' +
            esc(labels[i] + ' ' + k) +
            '" value="' +
            esc(String(v ?? '')) +
            '" placeholder="Auto"></td>'
          )
        }
        fields.push(
          '<div class="sim-matrix"><table><thead><tr><th>Column</th><th>N</th>' +
            (dist ? '<th>' + (mode === 'binomial' ? 'Pr' : 'Mean') + '</th>' : '') +
            (sd ? '<th>SD</th>' : '') +
            '</tr></thead><tbody>' +
            labels
              .map(
                (n, i) =>
                  '<tr><th title="' +
                  esc(n) +
                  '">' +
                  esc(n) +
                  '</th>' +
                  vector('sizes', i) +
                  (dist ? vector('means', i) : '') +
                  (sd ? vector('sd', i) : '') +
                  '</tr>',
              )
              .join('') +
            '</tbody></table></div>',
        )
        fields.push(
          hint(
            dist
              ? words +
                  (sd ? ' and SDs use the arithmetic scale.' : '.') +
                  ' Blank cells use observed values.'
              : mode === 'pool'
                ? 'Shuffle pooled values without replacement. Keep the total sample size.'
                : 'Sample nonempty values separately in each column. Leave N blank to keep its sample size.',
          ),
        )
        if (mode === 'normal')
          fields.push(
            input(
              'correlation',
              'Between-column correlation',
              value('correlation', 0),
              'number',
              'min="-1" max="1"',
            ),
          )
        if (mode === 'student')
          fields.push(input('df', 'Degrees of freedom', value('df', 5), 'number', 'min="2.01"'))
        if (mode === 'binomial')
          fields.push(input('trials', 'Trials per observation', value('trials', 1), 'number', 'min="1"'))
      }
      if (mode === 'rows')
        fields.push(
          input('sizes', 'Rows to draw', draft.sizes, 'number', 'min="1" placeholder="All complete rows"'),
          hint('Resample complete rows with replacement. This keeps pairs and covariates together.'),
        )
      if (mode === 'shuffle')
        fields.push(
          hint(
            'Permute only the last column, without replacement. Other columns remain in their original order.',
          ),
        )
      if (mode === 'multinomial')
        fields.push(
          input('sizes', 'Row totals', draft.sizes, 'text', 'placeholder="Use observed totals"'),
          hint(
            'Supply one total or a comma-separated total per row. Each row keeps its observed category probabilities.',
          ),
        )
      if (mode === 'xy') {
        const eq = draft.formula != null ? 'custom' : value('equation', 'line')
        const ctl = meta.controls.equation
        fields.push(
          pick('equation', 'Generating equation', eq, [...ctl.choices, ['custom', 'Custom formula']]),
        )
        if (eq === 'custom') fields.push(input('formula', 'Expression in x', draft.formula))
        else fields.push(hint(meta.equations[eq]))
        const parameters =
          eq === 'custom'
            ? CurveUI.names({ formula: draft.formula }, meta).join(', ')
            : meta.parameterOrder[eq]
        fields.push(
          input('parameters', 'Parameters in order', draft.parameters),
          hint(parameters || 'Set parameters in order of appearance.'),
          input(
            'replicates',
            'Replicates at each X',
            value('replicates', 1),
            'number',
            'min="1" max="100"',
          ),
          pick('scatter', 'Response scatter', value('scatter', 'gaussian'), Object.entries(ref.scatter)),
        )
        if (!['none', 'poisson'].includes(draft.scatter)) {
          fields.push(
            input(
              'noise',
              ['proportional', 'lognormal'].includes(draft.scatter)
                ? 'Coefficient of variation (%)'
                : 'Standard deviation',
              value('noise', 1),
              'number',
              'min="0"',
            ),
            input(
              'rho',
              'AR(1) correlation along X',
              value('rho', 0),
              'number',
              'min="-0.9999" max="0.9999"',
            ),
          )
        }
        fields.push(
          input('xError', 'X measurement error · SD', value('xError', 0), 'number', 'min="0"'),
          hint(
            'The first selected column supplies X. Responses are generated at those X values. Any X error is added afterward.',
          ),
        )
      }
      if (repeat) {
        const m = method()
        fields.push(
          '<h4>Repeated analysis</h4>',
          pick(
            'method',
            'Method',
            draft.method,
            catalog.map((v) => [v.id, v.title]).sort((a, b) => a[1].localeCompare(b[1])),
          ),
          hint(m?.help || ''),
        )
        if (m?.controls?.length) {
          const controls = m.controls
            .map((k) => {
              const c = meta.controls[k],
                id = 'settings.' + k
              const v = draft.settings[k] ?? (['agreementBoot', 'rankPermute'].includes(k) ? 0 : c.default)
              if (c.type === 'select') {
                const choices = m.choices?.[k]
                  ? c.choices.filter(([code]) => m.choices[k].includes(code))
                  : c.choices
                return pick(id, c.label, v, choices)
              }
              if (c.type === 'check')
                return (
                  '<label class="sim-check"><input type="checkbox" data-sim="' +
                  id +
                  '" ' +
                  (v ? 'checked' : '') +
                  '>' +
                  esc(c.label) +
                  '</label>'
                )
              if (c.type === 'number')
                return input(id, c.label + (k === 'confidence' ? ' · fraction' : ''), v, 'number')
              return input(id, c.label, v)
            })
            .join('')
          fields.push('<details><summary>Analysis settings</summary>' + controls + '</details>')
        }
      }
      main.innerHTML =
        '<h4>Generate data</h4>' +
        pick('draw', 'Source of variation', mode, Object.entries(ref.draw)) +
        fields.join('')
    }
    function config(e) {
      const key = e.target.dataset.sim
      if (!key) return
      const [kind, part] = key.split('.')
      const el = e.target
      const val =
        el.type === 'checkbox'
          ? el.checked
          : el.type === 'number' && el.value !== ''
            ? Number(el.value)
            : el.value
      if (kind === 'settings') {
        if (val === '' && el.type === 'number') delete draft.settings[part]
        else draft.settings[part] = val
      } else if (part != null) {
        const arr = Array.isArray(draft[kind]) ? draft[kind] : String(value(kind, '')).split(',')
        const newArr = labels.map((_, i) => (arr.length === 1 ? arr[0] : (arr[i] ?? '')))
        newArr[+part] = val
        draft[kind] = newArr
      } else {
        if (kind === 'draw') {
          for (const k of [
            'sizes',
            'means',
            'sd',
            'df',
            'trials',
            'correlation',
            'equation',
            'parameters',
            'formula',
            'scatter',
            'noise',
            'replicates',
            'rho',
            'xError',
          ])
            delete draft[k]
        }
        if (kind === 'method') {
          draft.settings = {}
          draft.metrics = []
          draft.criteria = []
          draft.filter = 'all'
          rules()
        }
        if (kind === 'equation') {
          delete draft.parameters
          if (val === 'custom') draft.formula = 'c+A*exp(-k*x)'
          else delete draft.formula
        }
        if (kind === 'scatter' && ['none', 'poisson'].includes(val)) delete draft.rho
        if (val === '' && el.type === 'number') delete draft[kind]
        else draft[kind] = val
      }
      if (['draw', 'method', 'equation', 'scatter'].includes(kind)) spec()
      refresh()
    }

    function rules() {
      if (!repeat) return
      const labels = draft.metrics.length
        ? draft.metrics.map((v) => v.label)
        : ['Automatic · p or first result']
      const list = draft.criteria
        .map((c, i) => {
          const id = 'criterion.' + i + '.'
          return (
            '<div class="sim-rule">' +
            pick(
              id + 'metric',
              'Result',
              String(c.metric),
              labels.map((n, j) => [j, j + 1 + '. ' + n]),
            ) +
            pick(id + 'op', 'Test', c.op, tests) +
            input(id + 'value', 'Threshold', c.value, 'number') +
            (['between', 'outside'].includes(c.op) ? input(id + 'high', 'Upper', c.high, 'number') : '') +
            button('remove:' + i, 'x', 'Remove rule', true) +
            '</div>'
          )
        })
        .join('')
      criteria.innerHTML =
        '<div class="sim-run"><strong>Hit criteria</strong>' +
        button('add', 'plus', 'Add rule') +
        '</div>' +
        (list
          ? list +
            '<div class="sim-split">' +
            pick('match', 'Classify as a hit when', draft.match || 'all', [
              ['all', 'All criteria match'],
              ['any', 'Any criterion matches'],
            ]) +
            pick('filter', 'Include rows', draft.filter || 'all', [
              ['all', 'All runs'],
              ['hits', 'Hits'],
              ['misses', 'Misses'],
              ['summary', 'Summary only'],
            ]) +
            '</div>'
          : hint(
              'Optional. For coverage, test whether the lower bound is ≤ the known value and the upper bound is ≥ it.',
            ))
      lucide.createIcons({ root: criteria })
    }
    function renderCells() {
      const rows = q('.sim-cells')
      if (!rows) return
      const old = rows.scrollTop
      selected = new Set(draft.metrics.map(track))
      const terms = search.toLowerCase().trim().split(/\s+/)
      const found = cells.filter((c) =>
        terms.every((t) => (c.title + ' ' + c.label).toLowerCase().includes(t)),
      )
      q('.sim-output-caption').textContent = draft.metrics.length
        ? draft.metrics.length + ' of 8 selected'
        : 'Automatic · p or first numeric result'
      rows.innerHTML =
        found
          .map((c) => {
            const active = selected.has(track(c))
            return (
              '<button type="button" class="sim-cell" data-track="' +
              track(c) +
              '" aria-pressed="' +
              active +
              '"><b>' +
              (active ? 1 + draft.metrics.findIndex((m) => track(m) === track(c)) : '+') +
              '</b><span><strong>' +
              esc(c.label) +
              '</strong><small>' +
              esc(c.title) +
              '</small></span><i>' +
              esc(num(c.value)) +
              '</i></button>'
            )
          })
          .join('') || hint('No result cells match.')
      rows.scrollTop = old
    }
    function summary(t) {
      return (
        '<div class="sim-preview"><table><thead><tr>' +
        t.headers
          .slice(0, 8)
          .map((n) => '<th>' + esc(n) + '</th>')
          .join('') +
        '</tr></thead><tbody>' +
        t.rows
          .slice(0, repeat ? 4 : 14)
          .map(
            (r) =>
              '<tr>' +
              r
                .slice(0, 8)
                .map((v) => '<td>' + esc(num(v)) + '</td>')
                .join('') +
              '</tr>',
          )
          .join('') +
        '</tbody></table></div>'
      )
    }
    async function preview() {
      if (!alive()) return false
      clearTimeout(timer)
      clean = false
      const stamp = ++ticket
      message.textContent = 'Calculating…'
      try {
        const r = await LabUI.request(
          'analyze',
          { method: repeat ? 'study' : 'simulate_design', options: previewArgs(), table },
          ui.events.signal,
        )
        if (!alive() || stamp !== ticket) return false
        const t = r.tables[0]
        message.textContent =
          t.rows.length +
          ' rows · ' +
          t.headers.length +
          ' columns · Run ' +
          ((options.studyStart ?? 0) + 1)
        output.innerHTML =
          '<details ' +
          (repeat ? '' : 'open') +
          '><summary>Generated worksheet</summary>' +
          summary(t) +
          '</details>'
        if (repeat) {
          cells = r.studyPreview.cells
          const shown = draft.metrics.map((m) =>
            cells.find(
              (c) =>
                (c.table === m.table || c.title === m.table || (m.table == null && c.table === 0)) &&
                (c.column === m.column ||
                  c.expect[1] === m.column ||
                  (m.column == null && c.column === 0)) &&
                c.row === (m.row ?? 0) &&
                (!m.expect || JSON.stringify(m.expect) === JSON.stringify(c.expect)),
            ),
          )
          if (!shown.every(Boolean)) {
            output.innerHTML +=
              hint('A saved metric is unavailable in this run. Choose its replacement.') +
              button('clear', 'rotate-ccw', 'Reset result selection')
            lucide.createIcons({ root: output })
            return false
          }
          draft.metrics = shown.map(({ table, row, column, label, expect }, i) => ({
            table,
            row,
            column,
            label: draft.metrics[i].label || label,
            expect,
          }))
          rules()
          output.innerHTML +=
            '<div class="sim-caption"><strong>Track results</strong><small class="sim-output-caption"></small></div><input id="simSearch" type="search" aria-label="Find a result" placeholder="Find a result cell" value="' +
            esc(search) +
            '"><div class="sim-cells"></div>'
          renderCells()
          q('#simSearch').oninput = (e) => {
            search = e.target.value
            renderCells()
          }
          const notes = r.studyPreview.notes || []
          if (notes.length)
            output.insertAdjacentHTML(
              'beforeend',
              '<details><summary>Preview notes</summary>' + notes.map(hint).join('') + '</details>',
            )
        } else {
          output.insertAdjacentHTML('beforeend', r.notes.map(hint).join(''))
        }
        clean = true
        return true
      } catch (e) {
        if (!alive() || stamp !== ticket) return false
        output.innerHTML = '<p class="lab-error">' + esc(e.message) + '</p>'
        message.textContent = 'Check the design'
        return false
      }
    }
    function refresh() {
      clean = false
      ticket++
      clearTimeout(timer)
      message.textContent = 'Updating…'
      timer = setTimeout(preview, 400)
    }
    spec()
    rules()
    main.oninput = config
    criteria.oninput = (e) => {
      if (!e.target.dataset.sim) return
      const [k, i, part] = e.target.dataset.sim.split('.')
      if (k !== 'criterion') draft[k] = e.target.value
      else {
        const row = draft.criteria[+i]
        row[part] = part === 'op' ? e.target.value : Number(e.target.value)
        if (part === 'op') {
          if (['between', 'outside'].includes(row.op)) row.high ??= row.value + 1
          else delete row.high
          rules()
        }
      }
    }
    root.addEventListener('click', (e) => {
      const node = e.target.closest('button')
      if (!node) return
      if (node.dataset.track) {
        const index = draft.metrics.findIndex((m) => track(m) === node.dataset.track)
        if (index !== -1) {
          draft.metrics.splice(index, 1)
          draft.criteria = draft.criteria
            .filter((c) => c.metric !== index)
            .map((c) => ({ ...c, metric: c.metric - (c.metric > index ? 1 : 0) }))
          if (!draft.criteria.length) draft.filter = 'all'
        } else {
          if (draft.metrics.length >= 8) {
            message.textContent = 'Track up to eight results.'
            return
          }
          const { table, row, column, label, expect } = cells.find((c) => track(c) === node.dataset.track)
          draft.metrics.push({ table, row, column, label, expect })
        }
        renderCells()
        rules()
        return
      }
      const [cmd, arg] = (node.dataset.simCmd || '').split(':')
      if (cmd === 'preview') return preview()
      if (cmd === 'clear') {
        draft.metrics = []
        draft.criteria = []
        draft.filter = 'all'
        preview()
      }
      if (cmd === 'add') {
        if (draft.criteria.length >= 12) {
          message.textContent = 'Use up to twelve hit criteria.'
          return
        }
        draft.criteria.push({ metric: 0, op: 'lt', value: 0.05 })
      }
      if (cmd === 'remove') {
        draft.criteria.splice(+arg, 1)
        if (!draft.criteria.length) draft.filter = 'all'
      }
      rules()
    })
    preview()
  }
  return { title, edit, fromAnalysis }
})()
