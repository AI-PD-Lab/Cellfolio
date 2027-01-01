// Leave-one-out checks share the curve preview frame. A selected case is a
// display choice only. It never writes exclusions into the source worksheet.
const CurveOmission = (() => {
  const keys = ['curveOmit', 'omitCase', 'omitParameter']
  const units = [
    [
      'reading',
      'Reading',
      'Leave out each fitted observation in turn. Use when individual observations are independent.',
    ],
    ['row', 'Row', 'Leave out a whole worksheet row at a time. Paired values in that row stay together.'],
    ['level', 'X value', 'Leave out every observation with the same X across all fitted responses.'],
  ]
  const charts = [
    [
      'fit',
      'Curves',
      'Omitted fit',
      'The solid curve uses all readings. The dashed curve leaves out the marked points.',
    ],
    [
      'impact',
      'Influence',
      'Refit influence',
      'Each stem shows how much predictions moved across all original X values, scaled by the observation errors. The dot marks the displayed case.',
    ],
    [
      'parameter',
      'Parameter',
      'Parameter change',
      'The change is the refitted value minus the full estimate. The dot marks the displayed case.',
    ],
    [
      'error',
      'Errors',
      'Left-out errors',
      'Each error is the observed value minus its prediction from the remaining data.',
    ],
    [
      'predicted',
      'Predictions',
      'Left-out predictions',
      'Points on the diagonal match their predictions. Check extrapolations beyond the retained X range.',
    ],
    [
      'details',
      'Estimates',
      'Omission coefficients',
      'Changes use the refitted value minus the original. Shared terms appear once. Fixed terms stay fixed.',
    ],
    [
      'cases',
      'All cases',
      'Omission cases',
      'Failures remain in the table. Pooled scores require every refit to succeed.',
    ],
  ]
  const matches = (name, title) => name === title || name?.startsWith(title + ' · ')
  const conditional = (title) =>
    charts.some(([, , t]) => matches(title, t)) ||
    ['Omission summary', 'Left-out readings', 'Omission changes'].includes(title)
  const number = (v) => (v == null ? '—' : Number(v.toPrecision(4)).toString())
  function summary(cfg) {
    const item = units.find(([key]) => key === cfg.curveOmit)
    return (
      '<div class="eqStart">' +
      LabUI.button(
        'curveOmission',
        'scan-line',
        item ? 'Edit omissions' : 'Leave one out',
        'Refit after leaving out one observation, row or X value',
        'border',
      ) +
      (item
        ? '<p>' + item[1] + ' · ' + (cfg.omitCase ? 'Case ' + cfg.omitCase : 'Largest shift') + '</p>'
        : '') +
      '</div>'
    )
  }
  function open(ui, m, settings, meta, source, previous, current, save) {
    const table = Worksheets.contents(source)
    const active = !!settings.curveOmit && settings.curveOmit !== 'none'
    const models = m.id === 'curve_set' ? CurveRefits.candidates(settings, meta) : null
    const independent = m.id === 'fit_series'
    const cfg = {
      curveOmit: active ? settings.curveOmit : 'reading',
      omitCase: settings.omitCase || 0,
      omitParameter: settings.omitParameter || 0,
      ...(models ? { reviewCurve: settings.reviewCurve || 0 } : {}),
      ...(independent ? { seriesReview: settings.seriesReview || 1 } : {}),
    }
    const select = (k, label, options) =>
      `<label>${esc(label)}<select data-om-field="${k}">${LabUI.options(options, cfg[k])}</select></label>`
    const btn = (k, label) => `<button type="button" class="border" data-om="${k}">${esc(label)}</button>`
    const columns = settings.columns ?? table.headers.map((v, i) => i)
    const series = independent
      ? columns
          .slice(1)
          .filter((v, i) => i % (settings.curveWidth || 1) === 0)
          .map((v, i) => [i + 1, i + 1 + ' · ' + table.headers[v]])
      : []
    const title = settings.formula || meta.curveGallery[settings.equation]?.title || m.title
    const form = `<section class="omEditor" id="rfEditor"><div class="rf-grid">
    <div class="rf-settings lab-scroll">
    ${models || independent ? '<div class="rf-models">' + (models ? select('reviewCurve', 'Candidate to check', models) : select('seriesReview', 'Curve to check', series)) + '</div>' : ''}
    <h4>Leave out one</h4>
    <div class="rf-methods" role="group" aria-label="Omission unit">${units.map(([k, label]) => btn(k, label)).join('')}</div>
    <p id="omHint"></p>
    <div class="rf-footer">${btn('run', 'Preview refits')}${active ? btn('off', 'Turn off') : ''}</div>
    <div id="omCompare" hidden>
    <div id="omParameter"></div>
    <div class="om-order"><h4>Inspect a case</h4><select aria-label="Sort omissions" id="omSort">
    <option value="5">By influence</option><option value="0">By case number</option><option value="4">By error</option></select></div>
    <div id="omList" class="lab-scroll" role="group" aria-label="Omissions"></div></div>
    <p>Source values and exclusions stay unchanged.</p>
    </div>
    <div class="rf-view lab-scroll">
    <div class="rf-context"><b>${esc(title)}</b><span>${esc(source.name)}</span></div>
    <div id="rfStats" role="status"></div>
    <div class="rf-switch" role="group" aria-label="Results" hidden>${charts.map(([k, title]) => btn(k, title)).join('')}</div>
    <div id="rfPreview"></div><p id="rfExplain"></p></div></div></section>`
    let options,
      result,
      job,
      token = 0,
      list = [],
      available = new Map()
    let output = charts.find(([, , t]) => matches(current, t))?.[0] || 'fit'
    ui.overlay('Leave one out', form, 'Apply checks', async () => {
      if (!result && !(await calculate())) return false
      if (!root.isConnected || !result || !options) return false
      const chosen = available.get(output)
      if (!chosen) return false
      save({ ...cfg }, { method: m.id, table, options, result, output: chosen.title || chosen.name })
    })
    const root = ui.query('.omEditor')
    const pop = root.closest('.lab-pop')
    pop.classList.add('rf-pop')
    const q = (s) => root.querySelector(s)
    const error = pop.querySelector('.lab-error')
    const submit = pop.querySelector('button[type=submit]')
    const status = q('#rfStats'),
      view = q('#rfPreview'),
      explain = q('#rfExplain'),
      actions = q('.rf-switch')
    const query = (k) => q('[data-om="' + k + '"]')
    const rows = (name) =>
      (result?.tables.find((t) => t.name === name)?.rows || []).map((r) => (independent ? r.slice(1) : r))
    const busy = (on) => {
      root.setAttribute('aria-busy', String(on))
      submit.disabled = on
      query('run').disabled = on
    }
    const stop = () => {
      token++
      job?.abort()
      job = null
      busy(false)
    }
    const host = ui.query('#labOverlay')
    const cleanup = () => {
      stop()
      watcher.disconnect()
      ui.events.signal.removeEventListener('abort', cleanup)
    }
    const watcher = new MutationObserver(() => {
      if (!root.isConnected || host.hidden) cleanup()
    })
    watcher.observe(host, { childList: true, attributes: true, attributeFilter: ['hidden'] })
    ui.events.signal.addEventListener('abort', cleanup, { once: true })
    const draw = (plot) => {
      view.innerHTML = ScientificDrawing.svg(ScienceData.chart({ plot, style: {} }))
    }
    function describe() {
      for (const [k, , help] of units) {
        query(k).setAttribute('aria-pressed', String(cfg.curveOmit === k))
        if (k === cfg.curveOmit)
          q('#omHint').textContent =
            help +
            (independent
              ? ' Only the selected curve is checked. Each fitted mean counts once when averaging is on.'
              : '')
      }
    }
    function reset() {
      stop()
      result = options = null
      available.clear()
      error.textContent = ''
      q('#omCompare').hidden = actions.hidden = true
      status.textContent = 'Preview the refits to compare cases.'
      const plot = previous?.plots.find((t) => ['Fitted curves', 'Candidate curves'].includes(t.title))
      if (plot) draw(plot)
      else view.replaceChildren()
      explain.textContent =
        'Choose a unit that keeps dependent observations together. The automatic case shows the largest change in fitted values.'
      describe()
    }
    function cases() {
      const selected = cfg.omitCase,
        sort = +q('#omSort').value
      const sorted = [...list].sort((a, b) =>
        sort === 0 ? a[0] - b[0] : (b[sort] ?? -1) - (a[sort] ?? -1) || a[0] - b[0],
      )
      const button = (
        i,
        label,
        right,
        disabled = false,
      ) => `<button type="button" data-omit-case="${i}" aria-pressed="${selected === i}" ${disabled ? 'disabled' : ''}>
       <span>${esc(label)}</span><b>${esc(right)}</b></button>`
      const target = q('#omList')
      const focus = target.contains(document.activeElement)
      target.innerHTML =
        button(0, 'Largest shift', 'Auto') +
        sorted
          .map(([i, label, n, beyond, rmse, shift, , state]) =>
            button(
              i,
              '#' + i + ' · ' + label,
              state === 'OK' ? (sort === 4 ? 'RMSE ' + number(rmse) : number(shift)) : state,
              state !== 'OK',
            ),
          )
          .join('')
      const pressed = target.querySelector('[aria-pressed=true]')
      if (pressed && focus) pressed.focus({ preventScroll: true })
      if (pressed && pressed.offsetParent) {
        const y = pressed.getBoundingClientRect().top - target.getBoundingClientRect().top
        if (y < 0 || y + pressed.offsetHeight > target.clientHeight) target.scrollTop += y - 10
      }
    }

    function show() {
      if (!result) return
      if (!available.has(output)) output = available.keys().next().value
      for (const [k] of charts) {
        query(k).hidden = !available.has(k)
        query(k).setAttribute('aria-pressed', String(output === k))
      }
      const data = available.get(output)
      if (data?.series) draw(data)
      else if (data) {
        const body = rows(data.name)
        const cols = output === 'cases' ? [0, 1, 2, 3, 4, 5, 7] : [0, 1, 3, 4, 5]
        const header = independent ? data.headers.slice(1) : data.headers
        const cell = (v) => esc(typeof v === 'number' || v == null ? number(v) : v)
        view.innerHTML =
          '<table><thead><tr>' +
          cols.map((i) => '<th>' + esc(header[i]) + '</th>').join('') +
          '</tr></thead><tbody>' +
          body
            .map((r) => '<tr>' + cols.map((i) => '<td>' + cell(r[i]) + '</td>').join('') + '</tr>')
            .join('') +
          '</tbody></table>'
      }
      view.scrollTop = 0
      const model = rows('Diagnostic model')[0]?.[0]
      const chosen = rows('Omission coefficients')[0]?.[2]
      explain.textContent = [
        model ? model + ' ·' : '',
        chosen ? 'Case ' + chosen + ' · ' + list[chosen - 1]?.[1] + '.' : '',
        charts.find(([k]) => output === k)?.[3],
        list.some((r) => r[7] !== 'OK')
          ? 'Only completed cases are plotted. Check All cases for details.'
          : '',
      ]
        .filter(Boolean)
        .join(' ')
    }
    function review() {
      const stats = rows('Omission summary')[0]
      if (!stats)
        throw Error(
          result?.notes.find((v) => /unique leading|unavailable for|Omission diagnostics/.test(v)) ||
            'Check the model and its parameter bounds.',
        )
      list = rows('Omission cases')
      available.clear()
      for (const [k, , name] of charts) {
        const entry =
          result.plots.find((t) => matches(t.title, name)) || result.tables.find((t) => t.name === name)
        if (entry) available.set(k, entry)
      }
      const [, total, count, n, outer, rmse] = stats
      status.innerHTML =
        ' <strong>' +
        count +
        ' of ' +
        total +
        ' refitted</strong><span>' +
        n +
        ' predictions · ' +
        outer +
        ' beyond X</span><span>' +
        (rmse == null ? 'Scores withheld' : 'RMSE ' + number(rmse)) +
        '</span>'
      q('#omCompare').hidden = actions.hidden = false
      const params = rows('Omission coefficients').map(([name], i) => [i + 1, name])
      q('#omParameter').innerHTML = params.length
        ? select('omitParameter', 'Parameter change', [[0, 'Automatic'], ...params])
        : ''
      cases()
      show()
    }
    async function calculate() {
      stop()
      const seq = token
      error.textContent = ''
      busy(true)
      status.textContent =
        'Refitting without each ' + units.find(([key]) => key === cfg.curveOmit)[1].toLowerCase() + '…'
      result = null
      options = { ...settings, ...cfg }
      job = new AbortController()
      try {
        const answer = await LabUI.request('analyze', { method: m.id, table, options }, job.signal)
        if (!root.isConnected || seq !== token) return false
        result = answer
        review()
        if (innerWidth <= 750) q('.rf-view').scrollIntoView({ block: 'nearest' })
        return true
      } catch (e) {
        if (seq === token && root.isConnected) {
          reset()
          cfg.omitCase = cfg.omitParameter = 0
          status.textContent = 'Could not finish the check.'
          error.textContent = e.message
        }
        return false
      } finally {
        if (seq === token) {
          job = null
          busy(false)
        }
      }
    }
    root.onclick = (e) => {
      const b = e.target.closest('button')
      if (!b || b.disabled) return
      const key = b.dataset.om
      if (key === 'off') {
        stop()
        save({ curveOmit: 'none', omitCase: 0, omitParameter: 0 }, null)
        ui.dismiss()
      } else if (key === 'run') calculate()
      else if (units.some(([k]) => k === key)) {
        if (cfg.curveOmit === key) return
        cfg.curveOmit = key
        cfg.omitCase = 0
        reset()
      } else if (b.dataset.omitCase != null) {
        const next = +b.dataset.omitCase
        if (next === cfg.omitCase && result) {
          output = 'fit'
          show()
          return
        }
        cfg.omitCase = next
        if (!['impact', 'parameter', 'details'].includes(output)) output = 'fit'
        calculate()
      } else if (result && available.has(key)) {
        output = key
        show()
      }
    }
    root.onchange = (e) => {
      const field = e.target.dataset.omField
      if (field === 'omitParameter') {
        cfg.omitParameter = +e.target.value
        output = 'parameter'
        calculate()
      } else if (field === 'reviewCurve' || field === 'seriesReview') {
        cfg[field] = +e.target.value
        cfg.omitCase = cfg.omitParameter = 0
        reset()
      } else if (e.target.id === 'omSort') cases()
    }
    reset()
    if (previous && active && previous.tables.some((t) => t.name === 'Omission summary')) {
      options = { ...settings, ...cfg }
      result = previous
      review()
    }
  }
  return { keys, conditional, summary, open }
})()
