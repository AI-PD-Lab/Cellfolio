// Refits may take longer than a usual preview. Keep draft controls here until
// the user explicitly runs them, and reuse the exact reviewed answer on Apply.
const CurveRefits = (() => {
  const keys = [
    'curveBootstrap',
    'curveRefitScope',
    'curveUnits',
    'curveDraws',
    'curveEnvelope',
    'curveCoefficient',
    'curveJoint',
    'curveSamples',
  ]
  const choices = [
    [
      'residual',
      'Residuals',
      'Resample pooled errors at fixed X. Use when scaled errors have a similar spread.',
    ],
    ['wild', 'Wild', 'Keep each X and vary residual signs. Use when error spread changes across X.'],
    ['normal', 'Gaussian', 'Simulate independent errors using known or fitted measurement uncertainty.'],
    ['pairs', 'Observations', 'Resample complete observations, including X and any weights.'],
    ['replicates', 'Within X', 'Draw replicates at each X. Each level needs at least two observations.'],
  ]
  const short = (v) => (v == null ? '—' : Number(v.toPrecision(5)).toString())
  const records = (r, name) => r?.tables?.find((t) => t.name === name)?.rows || []
  function summary(settings) {
    const row = choices.find(([id]) => id === settings.curveBootstrap)
    const detail = row
      ? '<p>' +
        (settings.curveRefitScope === 'stability' ? 'All candidates · ' : '') +
        esc(row[1]) +
        ' · ' +
        (settings.curveDraws || 1000) +
        ' refits</p>'
      : ''
    return (
      '<div class="eqStart">' +
      LabUI.button(
        'curveRefits',
        'refresh-cw',
        row ? 'Edit bootstrap' : 'Bootstrap refits',
        'Estimate curve uncertainty by resampling',
        'border',
      ) +
      detail +
      '</div>'
    )
  }
  const outputs = {
    curves: 'Bootstrap mean curves',
    distribution: 'Bootstrap distribution',
    joint: 'Bootstrap joint estimates',
    estimates: 'Bootstrap intervals',
    weighted: 'Reweighted curve',
    first: 'First-place frequency',
    weights: 'Model weights',
    errors: 'Out-of-bag error',
    stability: 'Model stability',
    failures: 'Candidate refit status',
  }
  const conditional = (title) =>
    /^(?:Bootstrap |Individual refits$|Individual comparisons$|Out-of-bag |Weight variation$|Candidate resampling$|Reweighted estimates$)/.test(
      title,
    ) || Object.values(outputs).includes(title)
  function candidates(settings, meta) {
    return [
      [0, 'Top-ranked model'],
      ...(settings.curveModels || meta.controls.curveModels.default).map((model, i) => {
        const equation = typeof model === 'string' ? model : model.equation
        return [
          i + 1,
          i + 1 + ' · ' + (model.name || meta.curveGallery[equation]?.title || 'Custom equation'),
        ]
      }),
    ]
  }
  function open(ui, m, settings, meta, source, previous, current, save) {
    const fixed = !!settings.absolute
    const supportsRows = m.controls.includes('curveUnits')
    const cfg = Object.fromEntries(
      [...keys, 'seed', 'confidence', 'reviewCurve']
        .filter((k) => m.controls.includes(k))
        .map((k) => [k, settings[k] ?? meta.controls[k].default]),
    )
    const wasOn = cfg.curveBootstrap !== 'none'
    if (!wasOn) cfg.curveBootstrap = fixed ? 'normal' : 'residual'
    let pickedScheme = wasOn || fixed
    const t = Worksheets.contents(source)
    const canPair = () => supportsRows && ['pairs', 'wild', 'replicates'].includes(cfg.curveBootstrap)
    const number = (k, title, n, lo, hi, step = 1) =>
      `<label>${esc(title)}<input type="number" aria-label="${esc(title)}" data-rf="${k}" value="${n}" min="${lo}" max="${hi}" step="${step}" required></label>`
    const pick = (k, label, options) =>
      `<label>${esc(label)}<select data-rf="${k}" aria-label="${esc(label)}">${LabUI.options(options, cfg[k])}</select></label>`
    const tick = (k, label, on) =>
      `<label class="rf-tick"><input type="checkbox" data-rf="${k}" ${on ? 'checked' : ''}>${esc(label)}</label>`
    const btn = (k, label, icon = '') =>
      `<button type="button" class="border" data-refit="${k}">${icon ? ico(icon) : ''}${esc(label)}</button>`
    let opts = null,
      result = null,
      chosen =
        Object.keys(outputs).find((k) => outputs[k] === current) ||
        (current === 'Bootstrap parameters' ? 'estimates' : 'curves'),
      job = null,
      epoch = 0
    const models = m.id === 'curve_set' ? candidates(settings, meta) : null
    const all = () => cfg.curveRefitScope === 'stability'
    const observations = () => ['pairs', 'replicates'].includes(cfg.curveBootstrap)
    const rank = { aic: 'AIC', aicc: 'AICc', bic: 'BIC' }[settings.curveScore || 'aicc']
    const model = () =>
      all()
        ? models.length - 1 + ' candidate models · ' + (rank || 'Choose a criterion')
        : models
          ? models[cfg.reviewCurve]?.[1] || 'Choose a model'
          : settings.formula || meta.curveGallery[settings.equation]?.title || m.title
    const form = `<section id="rfEditor"><div class="rf-grid">
      <div class="rf-settings lab-scroll">
        ${models ? '<div class="rf-models">' + pick('curveRefitScope', 'Refit', meta.controls.curveRefitScope.choices) + '<div id="rfReference"></div><p id="rfScope"></p></div>' : ''}
        <h4>Sampling method</h4>
        <div class="rf-methods" role="group" aria-label="Sampling method">${choices.map(([id, label]) => `<button type="button" data-scheme="${id}" ${fixed && id !== 'normal' ? 'disabled' : ''}>${label}</button>`).join('')}</div>
        <p id="rfHint"></p>
        ${fixed ? '<p>Known measurement SD requires Gaussian simulation.</p>' : ''}
        ${supportsRows ? '<div id="rfPaired">' + tick('curveUnits', 'Keep worksheet rows together', cfg.curveUnits === 'rows') + '<p>Use when the measurements on a row are paired.</p></div>' : ''}
        <div class="rf-pair">${number('curveDraws', 'Refits', cfg.curveDraws, 200, 5000)}
          ${number('seed', 'Random seed', cfg.seed, 0, 2147483647)}</div>
        <div class="rf-pair">${number('confidence', 'Confidence (%)', Number((100 * cfg.confidence).toFixed(8)), 50, 99.999, 'any')}
          <div id="rfCoefficient"></div></div>
        <div id="rfJoint"></div>
        ${pick('curveEnvelope', 'Mean curve bands', meta.controls.curveEnvelope.choices)}
        <p id="rfBands"></p>
        ${tick('curveSamples', 'Include a table of individual refits', cfg.curveSamples)}
        ${m.id === 'curve_set' ? '<p>The same seed controls any random validation split.</p>' : ''}
        <div class="rf-footer">${btn('try', 'Preview refits', 'play')}${wasOn ? btn('off', 'Turn off') : ''}</div>
      </div>
      <div class="rf-view lab-scroll">
        <div class="rf-context"><b>${esc(model())}</b><span>${esc(source.name)}</span></div>
        <div id="rfStats" aria-live="polite"></div>
        <div class="rf-switch" role="group" aria-label="Preview results"></div>
        <div id="rfPreview"></div>
        <p id="rfExplain"></p>
      </div></div></section>`
    ui.overlay('Bootstrap uncertainty', form, 'Apply refits', async () => {
      if (!result && !(await calculate())) return false
      if (!root.isConnected || !result || !opts) return false
      save({ ...cfg }, { method: m.id, table: t, options: opts, result, output: outputs[chosen] })
    })
    const root = ui.query('#rfEditor')
    const pop = root.closest('.lab-pop')
    pop.classList.add('rf-pop')
    const q = (s) => root.querySelector(s)
    const set = (el, text) => (el.textContent = text)
    const status = q('#rfStats'),
      view = q('#rfPreview'),
      explain = q('#rfExplain')
    const error = pop.querySelector('.lab-error')
    const submit = pop.querySelector('button[type=submit]')
    const buttons = () => Array.from(root.querySelectorAll('.rf-switch button'))
    const setBusy = (on) => {
      submit.disabled = on
      q('[data-refit=try]').disabled = on
      root.setAttribute('aria-busy', String(on))
    }
    function stop() {
      epoch++
      job?.abort()
      job = null
      setBusy(false)
    }
    // A canceled modal must not keep an asynchronous request attached to the next one.
    const host = ui.query('#labOverlay')
    function cleanup() {
      watcher.disconnect()
      ui.events.signal.removeEventListener('abort', cleanup)
      stop()
    }
    const watcher = new MutationObserver(() => {
      if (!root.isConnected || host.hidden) cleanup()
    })
    watcher.observe(host, { childList: true, attributes: true, attributeFilter: ['hidden'] })
    ui.events.signal.addEventListener('abort', cleanup, { once: true })
    let available = []
    function pairing() {
      const list = available.filter(([i]) => i !== cfg.curveCoefficient)
      q('#rfJoint').innerHTML = list.length
        ? pick('curveJoint', 'Compare with', [[0, 'Next coefficient'], ...list])
        : cfg.curveJoint
          ? number('curveJoint', 'Compare with (0 for auto)', cfg.curveJoint, 0, 40)
          : ''
    }
    function coefficient(r) {
      const row = records(r, 'Bootstrap parameters')
      const names = row.map(([i, name]) => [i, i + ' · ' + name])
      available = names.slice()
      pairing()
      if (names.length && !names.some(([n]) => n === cfg.curveCoefficient))
        names.push([cfg.curveCoefficient, 'Choose another'])
      q('#rfCoefficient').innerHTML = names.length
        ? pick('curveCoefficient', 'Histogram', names)
        : number('curveCoefficient', 'Coefficient no.', cfg.curveCoefficient, 1, 40)
    }
    function scope() {
      const tabs = all()
        ? {
            first: 'First place',
            weights: 'Weights',
            weighted: 'Curve',
            errors: 'Errors',
            stability: 'Summary',
            failures: 'Fit status',
          }
        : { curves: 'Curves', distribution: 'Distribution', joint: 'Joint plot', estimates: 'Intervals' }
      if (!Object.hasOwn(tabs, chosen)) chosen = Object.keys(tabs)[0]
      q('.rf-switch').innerHTML = Object.entries(tabs)
        .map(([k, title]) => btn(k, title))
        .join('')
      if (!models) return
      const ref = q('#rfReference')
      ref.innerHTML =
        all() && observations()
          ? ''
          : pick('reviewCurve', all() ? 'Simulate from' : 'Model to refit', models)
      set(
        q('#rfScope'),
        all()
          ? !rank
            ? 'Choose AICc, AIC or BIC in Setup before comparing refits.'
            : observations()
              ? 'Refit every model to the same sampled rows. Check the errors on rows left out.'
              : 'Generate one sample from the selected model, then fit every candidate to it.'
          : 'Intervals assume the chosen model.',
      )
      for (const id of ['#rfCoefficient', '#rfJoint']) {
        const node = q(id)
        node.hidden = all()
        node.querySelectorAll('input,select').forEach((el) => {
          el.disabled = all()
        })
      }
      q('#rfCoefficient').parentElement.classList.toggle('rf-wide', all())
    }
    function scheme() {
      set(q('.rf-context b'), model())
      const key = cfg.curveBootstrap
      root
        .querySelectorAll('[data-scheme]')
        .forEach((el) => el.setAttribute('aria-pressed', String(el.dataset.scheme === key)))
      set(q('#rfHint'), choices.find(([id]) => id === key)[2])
      set(
        q('#rfBands'),
        {
          pointwise: 'Separate limits at each X.',
          simultaneous: all()
            ? 'One band across 241 points on the weighted curve.'
            : 'One band across all curves and all 241 positions per curve.',
          none: all()
            ? 'Show model rankings and weights without a band.'
            : 'Keep parameter intervals without plotting a band.',
        }[cfg.curveEnvelope],
      )
      if (supportsRows) {
        q('#rfPaired').hidden = !canPair()
        if (!canPair()) {
          cfg.curveUnits = 'independent'
          q('[data-rf=curveUnits]').checked = false
        }
      }
    }
    const display = (plot) => {
      view.innerHTML = ScientificDrawing.svg(ScienceData.chart({ plot, style: {} }))
    }
    function reset() {
      stop()
      opts = result = null
      set(error, '')
      set(status, 'Preview ' + cfg.curveDraws + ' refits to check the uncertainty.')
      set(explain, 'The preview shows the current fit. Refits leave the source observations unchanged.')
      for (const b of buttons()) {
        b.disabled = true
        b.setAttribute('aria-pressed', 'false')
      }
      const plot = previous?.plots?.find((t) => ['Fitted curves', 'Candidate curves'].includes(t.title))
      if (plot) display(plot)
      else view.replaceChildren()
      scheme()
    }
    function stabilityReview() {
      const ref = records(result, 'Candidate resampling')[0]
      if (!ref) throw Error('Run candidate resampling to assess stability.')
      const [, source, score, , total, n, ties, outside, state] = ref
      const available = new Map()
      for (const b of buttons()) {
        const k = b.dataset.refit
        const title = outputs[k]
        const data =
          result.plots.find((t) => t.title === title) || result.tables.find((t) => t.name === title)
        if (data) available.set(k, data)
        b.disabled = !data
      }
      if (!available.has(chosen)) chosen = available.keys().next().value
      for (const b of buttons()) b.setAttribute('aria-pressed', String(b.dataset.refit === chosen))
      const data = available.get(chosen)
      status.innerHTML =
        '<strong>' +
        n +
        ' of ' +
        total +
        ' complete</strong><span>' +
        (total - n) +
        ' omitted · ' +
        ties +
        ' tied · ' +
        outside +
        ' with narrower X ranges</span>'
      if (data.series) display(data)
      else
        view.innerHTML =
          '<table><thead><tr>' +
          data.headers.map((h) => '<th>' + esc(h) + '</th>').join('') +
          '</tr></thead><tbody>' +
          data.rows
            .map(
              (r) =>
                '<tr><th>' +
                esc(r[0]) +
                '</th>' +
                r
                  .slice(1)
                  .map((v) => '<td>' + short(v) + '</td>')
                  .join('') +
                '</tr>',
            )
            .join('') +
          '</tbody></table>'
      const hint = {
        first:
          'Each bar shows how often a model came first by ' + score + '. Tied models split first place.',
        weights: 'Compare original support with the mean weight across complete refits.',
        weighted:
          'Each refit recalculates the weights. The band describes variation in the weighted mean on this grid.',
        errors: 'Root mean square errors use omitted rows. Losses are averaged within each row first.',
        stability:
          'First (%) shares ties equally. Weight uses the original observations. Median Δ measures the gap from the best score within each draw.',
        failures: 'Only draws with an eligible score for every candidate count as complete.',
      }[chosen]
      set(
        explain,
        [
          hint,
          observations() ? '' : 'Simulated from ' + source + '.',
          n < 0.9 * total
            ? 'Results withheld below 90% complete comparisons.'
            : state === 'Withheld'
              ? 'Band withheld. Inspect the refits.'
              : '',
          n < total ? 'Check fit status for omissions.' : '',
          chosen === 'first' ? 'These frequencies depend on your sample.' : '',
          chosen === 'weighted' && n * (1 - cfg.confidence) < 20
            ? 'Few draws per tail. Increase refits for more stable limits.'
            : '',
        ]
          .filter(Boolean)
          .join(' '),
      )
    }
    function review() {
      if (all()) return stabilityReview()
      const ref = records(result, 'Bootstrap refits')[0]
      if (!ref)
        throw Error(
          result.notes?.find((t) => /diagnostic|leading model|unavailable/i.test(t)) ||
            'Choose an eligible model for uncertainty estimates.',
        )
      const [, unit, , total, n, bound, , , , state] = ref
      const measures = records(result, 'Bootstrap parameters')
      const curves = result.plots.find((t) => t.title === 'Bootstrap mean curves')
      const distribution = result.plots.find((t) => t.title === 'Bootstrap distribution')
      const joint = result.plots.find((t) => t.title === outputs.joint)
      const plots = { curves, distribution, joint, estimates: measures.length }
      for (const b of buttons()) b.disabled = !plots[b.dataset.refit]
      if (!plots[chosen]) chosen = curves ? 'curves' : distribution ? 'distribution' : 'estimates'
      for (const b of buttons()) b.setAttribute('aria-pressed', String(b.dataset.refit === chosen))
      status.innerHTML = `<strong>${n} of ${total} usable</strong><span>${total - n} omitted · ${bound} at a bound</span>`
      if (chosen === 'estimates') {
        view.innerHTML =
          '<table><thead><tr><th>Parameter</th><th>Estimate</th><th>Lower</th><th>Upper</th></tr></thead><tbody>' +
          measures
            .map(
              ([, label, v, , , , , lo, hi]) =>
                '<tr><th>' +
                esc(label) +
                '</th><td>' +
                short(v) +
                '</td><td>' +
                short(lo) +
                '</td><td>' +
                short(hi) +
                '</td></tr>',
            )
            .join('') +
          '</tbody></table>'
      } else display(plots[chosen])
      const candidate = records(result, 'Diagnostic model')[0]?.[0]
      const text =
        state === 'Withheld'
          ? 'Intervals withheld. Check the fit and the number of usable draws.'
          : chosen === 'estimates'
            ? 'Pointwise percentile limits for free coefficients. Shared values appear once.'
            : chosen === 'curves'
              ? 'The bands describe the fitted mean, excluding noise from a new observation.'
              : chosen === 'joint'
                ? 'Each dot pairs two estimates from one refit. The larger dot marks the original fit.'
                : 'Each bin counts estimates of the selected coefficient across usable refits.'
      const caveats = [
        total - n > 0 ? 'Check omitted draws in the refit table.' : '',
        bound ? 'Intervals near active bounds need care.' : '',
        cfg.confidence > 1 - 20 / total ? 'Few draws per tail. Increase refits to improve stability.' : '',
        unit === 'Paired rows' ? 'Resampled rows stay paired.' : '',
      ].filter(Boolean)
      set(explain, [(candidate ? candidate + ' · ' : '') + text, ...caveats].join(' '))
    }
    async function calculate() {
      if (!pop.reportValidity()) return false
      if (all() && !rank) {
        set(error, 'Choose AICc, AIC or BIC in Setup for candidate resampling.')
        return false
      }
      stop()
      set(error, '')
      setBusy(true)
      const token = epoch
      opts = { ...settings, ...cfg }
      job = new AbortController()
      set(status, 'Running ' + cfg.curveDraws + ' refits…')
      try {
        const answer = await LabUI.request('analyze', { method: m.id, table: t, options: opts }, job.signal)
        if (token !== epoch || !root.isConnected) return false
        result = answer
        if (!all()) coefficient(result)
        review()
        if (innerWidth <= 750) q('.rf-view').scrollIntoView({ block: 'nearest' })
        return true
      } catch (e) {
        if (token === epoch && root.isConnected) {
          result = opts = null
          set(status, 'Check the sampling settings.')
          set(error, e.message)
        }
        return false
      } finally {
        if (token === epoch) {
          job = null
          setBusy(false)
        }
      }
    }
    root.onclick = (e) => {
      const b = e.target.closest('button')
      if (!b || b.disabled) return
      if (b.dataset.scheme) {
        pickedScheme = true
        cfg.curveBootstrap = b.dataset.scheme
        scope()
        reset()
        return
      }
      const k = b.dataset.refit
      if (k === 'try') {
        calculate()
        return
      }
      if (k === 'off') {
        stop()
        save({ curveBootstrap: 'none' }, null)
        ui.dismiss()
        return
      }
      if (result && Object.hasOwn(outputs, k)) {
        chosen = k
        review()
      }
    }
    root.oninput = (e) => {
      const k = e.target.dataset.rf
      if (!k) return
      const field = e.target
      if (field.type === 'number') {
        if (!field.validity.valid || !field.value) {
          reset()
          return
        }
        cfg[k] = k === 'confidence' ? field.valueAsNumber / 100 : field.valueAsNumber
      } else if (field.type === 'checkbox') {
        cfg[k] = k === 'curveUnits' ? (field.checked ? 'rows' : 'independent') : field.checked
      } else
        cfg[k] = ['curveCoefficient', 'curveJoint', 'reviewCurve'].includes(k)
          ? Number(field.value)
          : field.value
      if (k === 'curveRefitScope') {
        if (!pickedScheme) cfg.curveBootstrap = all() ? 'pairs' : 'residual'
        if (!all()) coefficient(null)
        scope()
      }
      if (k === 'reviewCurve') {
        cfg.curveCoefficient = 1
        cfg.curveJoint = 0
        coefficient(null)
      }
      if (k === 'curveCoefficient') {
        if (cfg.curveJoint === cfg.curveCoefficient) cfg.curveJoint = 0
        pairing()
        chosen = 'distribution'
      }
      if (k === 'curveJoint') chosen = 'joint'
      reset()
    }
    coefficient(previous)
    scope()
    reset()
    if (wasOn && records(previous, all() ? 'Candidate resampling' : 'Bootstrap refits').length) {
      result = previous
      opts = { ...settings, ...cfg }
      review()
    }
    lucide.createIcons({ root })
  }
  return { keys, open, summary, candidates, conditional }
})()
