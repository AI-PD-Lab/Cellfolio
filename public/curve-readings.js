const CurveReadingsUI = (() => {
  const summary = (v) => {
    const count = v?.targets?.length || 0
    return (
      '<div class="eqStart">' +
      LabUI.button(
        'curveSummary',
        'sigma',
        count ? 'Derived values · ' + count : 'Add derived values',
        'Read positions and compare fit parameters',
        'border',
      ) +
      (count ? '<p>' + v.targets.map((t) => esc(t.name || t.formula || t.kind)).join(' · ') + '</p>' : '') +
      '</div>'
    )
  }
  const short = (x) => (x == null ? '–' : Number(x.toPrecision(5)).toString())
  function open(ui, m, settings, meta, source, save) {
    const multi = ['global_fit', 'fit_groups', 'formula_groups'].includes(m.id)
    const control = meta.controls.curveReadings
    const g = control.guide
    const cfg = clone({ ...control.default, ...settings.curveReadings })
    const t = Worksheets.contents(source)
    const xs = t.rows
      .map((row) => row[settings.columns[0]])
      .filter((v) => v != null && v !== '')
      .map(Number)
      .filter(Number.isFinite)
    const min = xs.reduce((a, b) => Math.min(a, b), Infinity),
      max = xs.reduce((a, b) => Math.max(a, b), -Infinity)
    const usable = Number.isFinite(min) && max > min
    const first = usable ? min : 0,
      last = usable ? max : 1
    const keys = CurveUI.names(settings, meta)
    const preferred = keys.includes('HalfLife') ? 'HalfLife' : keys[0] || ''
    const halfLife = ['exp_decay', 'exp_rise', 'exp_lag', 'exp_zero'].includes(settings.equation)
    const template = (kind) =>
      kind === 'parameter'
        ? { kind, formula: preferred }
        : kind === 'area'
          ? { kind, from: first, to: last }
          : {
              kind,
              value:
                kind === 'level'
                  ? 50
                  : kind === 'inverse'
                    ? 1
                    : Number(((last + first) / 2).toPrecision(8)),
            }
    const pick = (key, label, list) =>
      '<label>' +
      esc(label) +
      '<select data-comparison="' +
      key +
      '">' +
      LabUI.options(Object.entries(list), cfg[key]) +
      '</select></label>'
    const button = (key, title, i, label = true) =>
      '<button data-reading="' +
      key +
      '" title="' +
      esc(title) +
      '" aria-label="' +
      esc(title) +
      '" type="button" class="border">' +
      (i ? ico(i) : '') +
      (label ? esc(title) : '') +
      '</button>'
    const add = (name, icon) => button(name, g.kinds[name], icon)
    const tools =
      '<div class="cvActions">' +
      add('parameter', 'variable') +
      add('response', 'chart-line') +
      add('inverse', 'move-horizontal') +
      (g.levels.includes(settings.equation) ? add('level', 'percent') : '') +
      add('area', 'chart-area') +
      add('slope', 'trending-up') +
      (halfLife ? button('half', 'Half-life', 'hourglass') : '') +
      '</div>'
    const formulas = settings.formula || meta.equations[settings.equation]
    const form =
      '<div id="cvRead"><div class="cvEquation"><b>y = ' +
      esc(formulas) +
      '</b><span>' +
      esc(keys.join(' · ')) +
      '</span></div>' +
      tools +
      '<div class="cvLayout"><div class="cvInputs lab-scroll"><section id="cvItems"></section>' +
      (multi
        ? '<h4>Compare curves</h4><div class="cvCompare">' +
          pick('compare', 'Reference', g.comparisons) +
          pick('contrast', 'Measure', g.scales) +
          pick('adjust', 'Adjustment', g.adjustments) +
          '</div><p>Differences subtract the reference. Ratios divide by it and require positive values. Comparisons use the shared fit covariance.</p>'
        : '') +
      '<div class="cvBottom">' +
      button('reset', 'Clear all', 'list-x') +
      '<span>Up to 12 readings</span></div></div>' +
      '<div class="cvCheck lab-scroll"><h4>Preview</h4><div id="cvStatus" role="status"></div><div id="cvResults"></div></div></div></div>'
    let pending = 0,
      timer,
      calculating
    const stop = () => {
      clearTimeout(timer)
      calculating?.abort()
      pending++
    }
    async function compute() {
      const seq = ++pending
      calculating = new AbortController()
      const answer = await LabUI.request(
        'analyze',
        {
          method: m.id,
          table: t,
          options: {
            ...settings,
            ...(settings.curveBootstrap ? { curveBootstrap: 'none' } : {}),
            ...(settings.curveOmit ? { curveOmit: 'none' } : {}),
            curveReadings: cfg,
          },
        },
        calculating.signal,
      )
      if (seq !== pending || !el.isConnected) return
      return answer
    }
    function checkInputs() {
      for (const row of cfg.targets) {
        if (row.kind === 'parameter' && !row.formula?.trim())
          throw Error('Choose a fitted parameter or enter a formula.')
        if (['slope', 'response', 'inverse', 'level'].includes(row.kind) && !Number.isFinite(row.value))
          throw Error('Enter a numeric value.')
        if (
          row.kind === 'area' &&
          !(Number.isFinite(row.from) && Number.isFinite(row.to) && row.from < row.to)
        )
          throw Error('Enter an increasing X interval.')
      }
    }
    let lastValid = null
    ui.overlay('Derived values', form, 'Apply', async () => {
      stop()
      checkInputs()
      const fingerprint = JSON.stringify(cfg)
      if (cfg.targets.length && lastValid !== fingerprint) {
        const result = await compute()
        if (!result || !el.isConnected || JSON.stringify(cfg) !== fingerprint) return false
      }
      save(cfg)
    })
    const el = ui.query('#cvRead'),
      q = (s) => el.querySelector(s)
    const pop = el.closest('.lab-pop')
    pop.classList.add('cvPop')
    const status = q('#cvStatus')
    const result = q('#cvResults')
    const table = (head, rows) =>
      '<table><thead><tr>' +
      head.map((s) => '<th>' + esc(s) + '</th>').join('') +
      '</tr></thead><tbody>' +
      rows.map((r) => '<tr>' + r.map((s) => '<td>' + esc(s) + '</td>').join('') + '</tr>').join('') +
      '</tbody></table>'
    function preview() {
      stop()
      ui.query('#labOverlay .lab-error').textContent = ''
      result.replaceChildren()
      if (!cfg.targets.length) {
        status.textContent = 'Pick a reading above. Its estimate and confidence limits will appear here.'
        return
      }
      status.textContent = 'Calculating…'
      timer = setTimeout(async () => {
        if (!el.isConnected) return
        try {
          checkInputs()
          const out = await compute()
          if (!out) return
          lastValid = JSON.stringify(cfg)
          const data = out.tables.find((v) => v.name === 'Derived values')
          const contrasts = out.tables.find((v) => v.name === 'Derived comparisons')
          const ci = (a, b) => (a == null ? '–' : short(a) + ' … ' + short(b))
          const pc = Number(((settings.confidence ?? 0.95) * 100).toPrecision(5)) + '% CI'
          const labels = [...new Set(data.rows.map((row) => row[0]))]
          result.innerHTML =
            labels
              .map((label) => {
                const rows = data.rows.filter((r) => r[0] === label)
                const tests = contrasts?.rows.filter((r) => r[0] === label)
                return (
                  '<div class="cvReport"><strong>' +
                  esc(label) +
                  '</strong>' +
                  table(
                    ['Curve', 'Estimate', pc],
                    rows.map((r) => [r[1], short(r[2]), r[6] !== 'OK' ? r[6] : ci(r[4], r[5])]),
                  ) +
                  (tests?.length
                    ? table(
                        ['Curve / ref.', cfg.contrast === 'ratio' ? 'Ratio' : 'Difference', 'Adj. p'],
                        tests.map((r) => [
                          r[1] + ' / ' + r[2],
                          short(r[3]),
                          r[9] === 'OK' ? short(r[8]) : r[9],
                        ]),
                      )
                    : '') +
                  '</div>'
                )
              })
              .join('') +
            '<p>Pointwise confidence intervals use the delta method. The results tables include standard errors and status for each estimate.</p>'
          status.textContent = ''
        } catch (e) {
          if (e.name !== 'AbortError' && el.isConnected) status.textContent = e.message
        }
      }, 420)
    }
    const input = (key, label, value, type = 'text', extra = '') =>
      '<label>' +
      esc(label) +
      '<input data-cv-field="' +
      key +
      '" type="' +
      type +
      '" ' +
      (type === 'number' ? 'step="any"' : '') +
      ' value="' +
      esc(String(value ?? '')) +
      '" ' +
      extra +
      '></label>'
    function draw() {
      q('#cvItems').innerHTML =
        cfg.targets
          .map((r, j) => {
            const kind = r.kind
            const title = g.kinds[kind]
            const args =
              kind === 'parameter'
                ? input(
                    'formula',
                    'Parameter expression',
                    r.formula,
                    'text',
                    'maxlength="320" spellcheck="false" list="cvParams"',
                  )
                : kind === 'area'
                  ? input('from', 'First X', r.from, 'number') + input('to', 'Last X', r.to, 'number')
                  : input(
                      'value',
                      kind === 'inverse' ? 'Y' : kind === 'level' ? '% change' : 'X',
                      r.value,
                      'number',
                    )
            return (
              '<article data-cv="' +
              j +
              '"><div class="cvRow"><strong>' +
              esc(title) +
              '</strong>' +
              button('drop-' + j, 'Remove', 'x', false) +
              '</div>' +
              '<div class="cvFields">' +
              input('name', 'Label', r.name, 'text', 'maxlength="80" placeholder="Automatic"') +
              args +
              '</div>' +
              (kind === 'level'
                ? '<p>Percent of the transition from start to finish, including decreasing models. X stays on the input scale.</p>'
                : kind === 'parameter'
                  ? '<p>Use the exact case of each parameter. Use * for multiplication.</p>'
                  : '') +
              '</article>'
            )
          })
          .join('') +
        '<datalist id="cvParams">' +
        keys.map((k) => '<option value="' + esc(k) + '"></option>').join('') +
        '</datalist>'
      if (!cfg.targets.length)
        q('#cvItems').innerHTML =
          '<div class="cvBlank"><b>Read a value from the fit</b><p>Choose an expression, an interval or a point on the fitted curve. Current X range is ' +
          short(first) +
          ' to ' +
          short(last) +
          '.</p></div>'
      for (const b of el.querySelectorAll('.cvActions button')) b.disabled = cfg.targets.length >= 12
      for (const s of el.querySelectorAll('[data-comparison]'))
        s.disabled = s.dataset.comparison !== 'compare' && cfg.compare === 'none'
      lucide.createIcons({ root: el })
      preview()
    }
    el.onclick = (e) => {
      const key = e.target.closest('button[data-reading]')?.dataset.reading
      if (!key) return
      if (key === 'reset') cfg.targets = []
      else if (key.startsWith('drop-')) cfg.targets.splice(Number(key.slice(5)), 1)
      else {
        const r =
          key === 'half' ? { kind: 'parameter', name: 'Half-life', formula: 'ln(2)/k' } : template(key)
        cfg.targets.push(r)
      }
      draw()
      if (!key.startsWith('drop-')) q('#cvItems article:last-of-type')?.scrollIntoView({ block: 'nearest' })
    }
    el.oninput = (e) => {
      const input = e.target,
        k = input.dataset.cvField
      if (input.dataset.comparison) {
        cfg[input.dataset.comparison] = input.value
        for (const s of el.querySelectorAll('[data-comparison]'))
          s.disabled = s.dataset.comparison !== 'compare' && cfg.compare === 'none'
      } else if (k) {
        const current = cfg.targets[Number(input.closest('article').dataset.cv)]
        if (k === 'name' && !input.value.trim()) delete current[k]
        else
          current[k] =
            input.type === 'number' ? (input.value === '' ? null : input.valueAsNumber) : input.value
      } else return
      preview()
    }
    pop.addEventListener('click', (e) => {
      if (e.target.closest('[data-cmd=dismiss]')) stop()
    })
    ui.events.signal.addEventListener('abort', stop, { once: true })
    draw()
  }
  return { summary, open }
})()
