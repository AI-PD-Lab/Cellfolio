// Read-only plans refer to a chart already linked to a worksheet.
// Each revision reruns the saved method and keeps only named result identifiers.
const AssistantResults = (() => {
  const P = ResultPages
  const check = (v, s) => {
    if (!v) throw Error(s)
  }
  const clean = (v) =>
    String(v || '')
      .trim()
      .normalize('NFKC')
      .toLowerCase()
      .replace(/^\/(?:stats|plot)\s+/, '')
      .replace(/^(?:(?:please|(?:could|can|would) you|now|then|also) )+/, '')
      .replace(/[?!\.]+$/, '')
      .replace(/\s+/g, ' ')
  const ids = {
    diagnostics:
      /^(?:(?:residual|regression|fit|model) )?(?:diagnostics?|diagnostic plots|diagnostic graphs|residual checks|residual plots)$/,
    influence: /^(?:influence|influence (?:plots|checks|diagnostics))$/,
    curves: /^(?:model comparison|curve comparison|model comparisons|candidate curves)$/,
    prediction: /^(?:prediction|predictions|validation|prediction checks)$/,
    tables: /^(?:result |summary )?tables$/,
    plots: /^(?:all )?(?:result |analysis )?(?:plots|graphs)$/,
    report: /^(?:summary|graph and tables|plot and tables|report)$/,
  }
  // A refit proposal only retains validated analysis controls. It never includes
  // a worksheet, the parameter draws, rendered graphics or an editable script.
  const schemes = {
    residual: 'residual',
    residuals: 'residual',
    'centered residuals': 'residual',
    wild: 'wild',
    normal: 'normal',
    gaussian: 'normal',
    'gaussian simulation': 'normal',
    pairs: 'pairs',
    observations: 'pairs',
    observation: 'pairs',
    case: 'pairs',
    cases: 'pairs',
    'within x': 'replicates',
    'within-x': 'replicates',
    replicates: 'replicates',
  }
  const names = {
    residual: 'Centered residuals',
    wild: 'Wild',
    normal: 'Gaussian',
    pairs: 'Observations',
    replicates: 'Within X',
  }
  const numeric = {
    curveDraws: [200, 5000, 'refits'],
    seed: [0, 2147483647, 'for the random seed'],
    curveCoefficient: [1, 40, 'for the histogram coefficient'],
    curveJoint: [0, 40, 'for the second coefficient'],
    confidence: [0.5, 0.99999, 'for the confidence level'],
  }
  const enums = {
    curveBootstrap: Object.keys(names),
    curveRefitScope: ['model', 'stability'],
    curveEnvelope: ['pointwise', 'simultaneous', 'none'],
    curveUnits: ['rows', 'independent'],
  }
  const refitKeys = [...Object.keys(numeric), ...Object.keys(enums), 'curveSamples']
  function refitIntent(q) {
    const stable = q
      .replace(
        / (?:for|from|on) (?:the |this |my |selected |current )*(?:comparison|graph|chart|plot|figure|fit)$/,
        '',
      )
      .match(
        /^(?:(?:show|check|test|plot|run|evaluate|assess|compare|give|make|build|create|bootstrap|refit|rank) (?:me )?(?:a |the )?)?(?:(?:candidate |curve |model |model selection )?stability|all (?:candidate )?(?:models|candidates|curves))(?: (?:with|using|over) (\d{1,9}|\d,\d{3}) (?:(wild|residuals?|observations?|pairs|gaussian|normal|case|within[- ]x|replicates) )?(?:(?:bootstrap )?(?:refits?|samples|draws|runs)|bootstraps))?(?: page| report| figure| plots)?$/,
      )
    if (stable && (q.includes('stability') || /bootstrap|refit|draws|samples/.test(q)))
      return {
        new: true,
        collection: 'stability',
        refits: {
          curveRefitScope: 'stability',
          ...(stable[1] ? { curveDraws: Number(stable[1].replace(',', '')) } : {}),
          ...(stable[2] ? { curveBootstrap: schemes[stable[2]] } : {}),
        },
      }
    if (!/\b(?:bootstrap(?:ping)?|refits?|uncertainty)\b/.test(q)) return null
    const part = q
      .replace(
        /^(?:run|do|use|make|create|build|prepare|show|give|plot|try|add|repeat|switch to|change to|rerun|simulate) (?:me )?(?:a |an |the |my )?(?:page of )?/,
        '',
      )
      .replace(
        / (?:for|from|of|on) (?:the |this |my |current |selected )*(?:fit|curves?|graph|plot|chart|regression|model|analysis)$/,
        '',
      )
      .replace(/ (?:panels|artboard|layout|figure|page|results|plots|report)$/, '')
    if (/^(?:bootstrap(?: uncertainty)?|curve uncertainty|uncertainty)$/.test(part))
      return { new: true, collection: 'uncertainty', refits: {} }
    const m = part.match(
      /^(?:(\d{1,9}|\d,\d{3}) )?(?:(paired|independent) )?(?:(wild|residuals?|observations?|pairs|gaussian|normal|case|within[- ]x|replicates) )?(?:bootstrap(?:ping)?(?: refits?| runs?| draws?| samples?| replicates?)?|refits?)(?: (?:with|using) (paired|independent) rows)?$/,
    )
    if (!m || (!m[1] && !m[3] && !part.includes('bootstrap'))) return null
    if (m[2] && m[4] && m[2] !== m[4]) return null
    const refits = {}
    if (m[1]) refits.curveDraws = Number(m[1].replace(',', ''))
    if (m[3]) refits.curveBootstrap = schemes[m[3]]
    if (m[2] || m[4]) refits.curveUnits = (m[2] || m[4]) === 'paired' ? 'rows' : 'independent'
    return { new: true, collection: 'uncertainty', refits }
  }
  function refitRevision(q) {
    const direct = refitIntent(q)
    if (direct && Object.keys(direct.refits).length) return direct.refits
    const clean = q.replace(
      /^(?:switch to|use|try|set|change to|choose|give me|show|make it|plot|change) (?:me )?(?:a |the )?/,
      '',
    )
    if (Object.hasOwn(schemes, clean)) return { curveBootstrap: schemes[clean] }
    if (
      /^(?:pair (?:the )?rows|paired rows|keep (?:the )?(?:worksheet )?rows together|resample rows together)$/.test(
        clean,
      )
    )
      return { curveUnits: 'rows' }
    if (
      /^(?:unpair (?:the )?rows|independent (?:rows|curves|sampling)|resample (?:the )?curves independently)$/.test(
        clean,
      )
    )
      return { curveUnits: 'independent' }
    if (
      /^(?:remove|hide|omit|disable|turn off|no) (?:the )?(?:confidence |mean |curve )?bands?$/.test(clean)
    )
      return { curveEnvelope: 'none' }
    const band = clean.match(
      /^(?:(\d{1,3}(?:\.\d{1,5})?)% )?(pointwise|simultaneous)(?: confidence| mean| curve)?(?: bands?| intervals?)?$/,
    )
    if (band) return { curveEnvelope: band[2], ...(band[1] ? { confidence: Number(band[1]) / 100 } : {}) }
    const conf = clean.match(
      /^(?:confidence(?: level)? (?:to )?)?(\d{1,3}(?:\.\d{1,5})?)%(?: confidence(?: level| bands?| intervals?)?)?$/,
    )
    if (conf) return { confidence: Number(conf[1]) / 100 }
    const seed = clean.match(/^(?:random )?seed (?:to )?(\d{1,11})$/)
    if (seed) return { seed: Number(seed[1]) }
    const draws = clean.match(/^(\d{1,9}|\d,\d{3}) (?:draws|samples|iterations)$/)
    if (draws) return { curveDraws: Number(draws[1].replace(',', '')) }
    const pair = clean.match(
      /^(?:compare |joint plot (?:for |of )?|plot )?(?:parameters?|coefficients?) (\d{1,2}) (?:and|against|vs\.?|versus|with) (?:(?:parameter|coefficient) )?(\d{1,2})$/,
    )
    if (pair) return { curveCoefficient: Number(pair[1]), curveJoint: Number(pair[2]) }
    const coefficient = clean.match(
      /^(?:distribution|histogram) (?:of |for )?(?:coefficient|parameter) (\d{1,2})$/,
    )
    if (coefficient) return { curveCoefficient: Number(coefficient[1]), curveJoint: 0 }
    const samples = q.match(
      /^(keep|save|include|enable|hide|remove|omit|drop|exclude) (?:a table of |the )?(?:individual|all|raw) (?:draws|refits|samples)$/,
    )
    if (samples) return { curveSamples: ['keep', 'save', 'include', 'enable'].includes(samples[1]) }
    return null
  }
  function refitSettings(options, controls, prior, changes, reset) {
    check(
      controls.includes('curveBootstrap'),
      'Select a linked constrained, global, grouped, standard, custom or candidate curve fit for bootstrap refits.',
    )
    check(
      !options.curveLoss || options.curveLoss === 'linear',
      'Choose least squares in Setup before requesting refits.',
    )
    const allowed = refitKeys.filter((k) => controls.includes(k))
    const defaults = {
      curveRefitScope: 'model',
      curveBootstrap: options.absolute
        ? 'normal'
        : changes?.curveRefitScope === 'stability'
          ? 'pairs'
          : 'residual',
      curveDraws: 1000,
      curveUnits: 'independent',
      seed: 42,
      confidence: 0.95,
      curveEnvelope: 'pointwise',
      curveCoefficient: 1,
      curveJoint: 0,
      curveSamples: false,
    }
    const values = Object.fromEntries(
      allowed.map((k) => [
        k,
        (k === 'curveBootstrap' && options[k] === 'none' ? null : options[k]) ?? defaults[k],
      ]),
    )
    for (const patch of [prior, reset ? { curveCoefficient: 1, curveJoint: 0 } : null, changes]) {
      if (!patch) continue
      for (const [k, v] of Object.entries(patch)) {
        check(
          allowed.includes(k),
          k === 'curveRefitScope'
            ? 'Select a linked candidate curve comparison for model stability.'
            : k === 'curveUnits'
              ? 'Paired worksheet rows need a global fit.'
              : 'Use the previous bootstrap proposal.',
        )
        if (Object.hasOwn(numeric, k)) {
          const [min, max, title] = numeric[k]
          check(
            Number.isFinite(v) && (k === 'confidence' || Number.isInteger(v)) && v >= min && v <= max,
            'Choose ' + min + ' to ' + max + ' ' + title + '.',
          )
        } else if (Object.hasOwn(enums, k)) check(enums[k].includes(v), 'Check the refit settings.')
        else check(typeof v === 'boolean', 'Check whether to include the individual refits.')
        values[k] = v
      }
    }
    check(
      !options.absolute || values.curveBootstrap === 'normal',
      'Known measurement uncertainty requires Gaussian simulation.',
    )
    check(
      values.curveUnits !== 'rows' || ['pairs', 'wild', 'replicates'].includes(values.curveBootstrap),
      'Choose wild or observation sampling with paired rows, or choose independent curves first.',
    )
    if (values.curveRefitScope === 'stability') {
      check(
        !['mae', 'rmse'].includes(options.curveScore),
        'Choose AICc, AIC or BIC in Setup before comparing refits.',
      )
      check(
        !changes?.curveCoefficient && !changes?.curveJoint,
        'For coefficient distributions, refit one model at a time.',
      )
    }
    check(values.curveCoefficient !== values.curveJoint, 'Choose two different free coefficients.')
    return values
  }
  function omissionRequest(q) {
    const direct = q.match(
      /^(?:(?:show|try|run|use|check|make|build|create|plot|compare|give me) (?:me )?(?:a |the )?)?(?:leave[- ]one[- ]out(?: (?:checks|diagnostics|refits|predictions|validation|page|plots|analysis))?|omission (?:checks|diagnostics|plots|page)|case deletion (?:plots|diagnostics|checks))(?: (?:by|per) (?:each )?(reading|observation|worksheet row|row|x value|x|level))?(?: (?:for|from|on) (?:the |this |my |selected )*(?:graph|chart|curve|fit|model))?$/,
    )
    const repeat = q.match(
      /^(?:leave (?:out )?(?:one|each)|(?:refit|fit) (?:without|leaving out|omitting) (?:one|each)) (reading|observation|worksheet row|row|x value|x|level)(?: out)?(?: (?:at a time|in turn))?(?: (?:in|on|for) (?:the |this )?(?:graph|chart|curve|fit|model))?$/,
    )
    if (!direct && !repeat) return null
    const unit = direct?.[1] || repeat?.[1] || 'reading'
    return {
      new: true,
      collection: 'omissions',
      omissions: {
        curveOmit: unit.includes('row') ? 'row' : /^(x|level)/.test(unit) ? 'level' : 'reading',
      },
    }
  }
  function omissionRevision(q) {
    const display = q.match(
      /^(?:show|try|inspect|highlight|view|use|review|compare|switch to) (?:the )?(case|omission|parameter|coefficient|series) #?(\d{1,4})$/,
    )
    if (display) {
      const field = {
        case: 'omitCase',
        omission: 'omitCase',
        parameter: 'omitParameter',
        coefficient: 'omitParameter',
        series: 'seriesReview',
      }[display[1]]
      return { omissions: { [field]: Number(display[2]) } }
    }
    if (
      /^(?:use|show|highlight|inspect) (?:the )?(?:largest shift|most influential case|automatic case)$/.test(
        q,
      )
    )
      return { omissions: { omitCase: 0 } }
    if (/^(?:use|show|highlight) (?:the )?(?:automatic parameter|most affected coefficient)$/.test(q))
      return { omissions: { omitParameter: 0 } }
    const omit = omissionRequest(q)
    if (omit) return { omissions: { ...omit.omissions, omitCase: 0 } }
    const change = q.match(
      /^(?:use|switch to|group by|check by|refit by) (?:whole |individual |each |distinct |worksheet )?(rows?|observations?|readings?|x values?|levels?)$/,
    )
    if (change)
      return {
        omissions: {
          curveOmit: change[1].startsWith('row')
            ? 'row'
            : /^(x|level)/.test(change[1])
              ? 'level'
              : 'reading',
          omitCase: 0,
        },
      }
    const named = panelNames(q, {
      fit: 'Omitted fit',
      curve: 'Omitted fit',
      curves: 'Omitted fit',
      overlay: 'Omitted fit',
      influence: 'Refit influence',
      impact: 'Refit influence',
      shifts: 'Refit influence',
      parameter: 'Parameter change',
      changes: 'Parameter change',
      'parameter change': 'Parameter change',
      errors: 'Left-out errors',
      predictions: 'Left-out predictions',
      summary: 'Omission summary',
      cases: 'Omission cases',
      'case table': 'Omission cases',
      readings: 'Left-out readings',
      coefficients: 'Omission coefficients',
      estimates: 'Omission coefficients',
      'change table': 'Omission changes',
    })
    if (named) return { named }
    return null
  }
  function omissionSettings(options, controls, prior, changes, reset) {
    check(controls.includes('curveOmit'), 'Choose a linked curve fit that supports leave-one-out checks.')
    check(
      !options.curveLoss || options.curveLoss === 'linear',
      'Choose least squares to use omission diagnostics.',
    )
    const allowed = [
      'curveOmit',
      'omitCase',
      'omitParameter',
      ...(controls.includes('seriesReview') ? ['seriesReview'] : []),
    ]
    for (const entry of [prior, changes]) {
      if (!entry) continue
      check(
        typeof entry === 'object' &&
          !Array.isArray(entry) &&
          Object.keys(entry).every((k) => allowed.includes(k)),
        'Choose an omission unit, case and free coefficient for this fit.',
      )
      if (Object.hasOwn(entry, 'curveOmit'))
        check(
          ['reading', 'row', 'level'].includes(entry.curveOmit),
          'Choose an observation, row or X value.',
        )
      for (const field of allowed.slice(1))
        if (Object.hasOwn(entry, field)) {
          const n = entry[field]
          check(
            Number.isInteger(n) &&
              n >= (field === 'seriesReview' ? 1 : 0) &&
              n <= { omitCase: 600, omitParameter: 40, seriesReview: 16 }[field],
            'Check the case, free coefficient or series number.',
          )
        }
    }
    return {
      curveOmit: 'reading',
      omitCase: 0,
      omitParameter: 0,
      ...(controls.includes('seriesReview') ? { seriesReview: options.seriesReview || 1 } : {}),
      ...prior,
      ...(reset || changes?.seriesReview ? { omitCase: 0, omitParameter: 0 } : {}),
      ...changes,
    }
  }
  function intent(value) {
    const q = clean(value)
    const peaks = AssistantPeaks.intent(q)
    if (peaks) return peaks
    const events = AssistantSurvival.intent(q)
    if (events) return events
    const omit = omissionRequest(q)
    if (omit) return omit
    const refits = refitIntent(q)
    if (refits) return refits
    if (
      /^(?:arrange|assemble|lay out|combine|collect|place|show|plot) (?:my |these |the |its |all )*(?:analysis |fit |model )?results(?: (?:on|in|as|into) (?:a |one |a new |a single )?(?:page|figure|artboard|layout|grid))?(?: (?:for|from) (?:the |this |selected )*(?:fit|layer|graph|chart|analysis|plot))?$/.test(
        q,
      )
    )
      return { new: true }
    const part = q
      .replace(
        /^(?:prepare|create|build|make|show|arrange|use|switch to|lay out|show me|give me|plot|add|assemble) (?:me )?(?:the |a |an |my |these )?(?:page of |grid of )?/,
        '',
      )
      .replace(
        / (?:for|from|of) (?:the |this |selected |current |my )*(?:fit|graph|chart|model|analysis|plot)$/,
        '',
      )
      .replace(/ (?:page|panels|artboard|layout|figure)$/, '')
    for (const [collection, re] of Object.entries(ids)) {
      if (!re.test(part)) continue
      if (
        !/\b(?:page|artboard|panels|layout|figure|selected|results?|diagnostic|diagnostics|residual)\b/.test(
          q,
        )
      )
        return null
      return { new: true, collection }
    }
    return null
  }
  function refitPanels(q, stability) {
    const names = {
      intervals: 'Bootstrap intervals',
      'interval table': 'Bootstrap intervals',
      'coefficient table': 'Bootstrap intervals',
      distribution: 'Bootstrap distribution',
      histogram: 'Bootstrap distribution',
      curves: 'Bootstrap mean curves',
      'mean curves': 'Bootstrap mean curves',
      'curve plot': 'Bootstrap mean curves',
      'joint estimates': 'Bootstrap joint estimates',
      'joint plot': 'Bootstrap joint estimates',
      scatterplot: 'Bootstrap joint estimates',
      contrasts: 'Bootstrap contrasts',
      readings: 'Bootstrap readings',
      parameters: 'Bootstrap parameters',
      'refit counts': 'Bootstrap refits',
      'sampling details': stability ? 'Candidate resampling' : 'Bootstrap refits',
      ...(stability
        ? {
            curves: 'Reweighted curve',
            curve: 'Reweighted curve',
            'weighted curve': 'Reweighted curve',
            'reweighted curve': 'Reweighted curve',
            'first place': 'First-place frequency',
            'first-place frequency': 'First-place frequency',
            'win rates': 'First-place frequency',
            rankings: 'First-place frequency',
            weights: 'Model weights',
            'model weights': 'Model weights',
            errors: 'Out-of-bag error',
            'out-of-bag errors': 'Out-of-bag error',
            'out of bag errors': 'Out-of-bag error',
            summary: 'Model stability',
            'stability table': 'Model stability',
            'fit status': 'Candidate refit status',
            'weight variation': 'Weight variation',
            'error table': 'Out-of-bag errors',
            'refit counts': 'Candidate resampling',
          }
        : {}),
    }
    return panelNames(q, names, true)
  }
  function panelNames(q, names, bootstrap = false) {
    const command = q.match(/^(show only|keep only|keep|only|add|include|remove|drop|hide) (.+)$/)
    if (!command) return null
    const selected = command[2]
      .split(/, (?:and )?| and | & /)
      .map((s) => s.replace(bootstrap ? /^(?:the )?(?:bootstrap )?/ : /^the /, ''))
    if (!selected.length || selected.length > 12 || !selected.every((s) => Object.hasOwn(names, s)))
      return null
    return {
      action: ['add', 'include'].includes(command[1])
        ? 'add'
        : ['remove', 'drop', 'hide'].includes(command[1])
          ? 'remove'
          : 'keep',
      selected: selected.map((s) => names[s]),
    }
  }
  function revision(value, prior) {
    const q = clean(value)
    const peak = prior?.peaks && AssistantPeaks.revision(q)
    if (peak) return peak
    const event = prior?.events && AssistantSurvival.revision(q, prior.events)
    if (event) return event
    const omission = prior?.omissions && omissionRevision(q)
    if (omission) return omission
    const changes = prior?.refits && refitRevision(q)
    if (changes?.curveRefitScope && changes.curveRefitScope !== prior.refits.curveRefitScope) return null
    if (changes) return { refits: changes }
    const named = prior?.refits && refitPanels(q, prior?.refits?.curveRefitScope === 'stability')
    if (named) return { named }
    const fit = q.match(
      /^(?:use|review|check|inspect|show)(?: (?:the )?diagnostics (?:for|of))? (?:model|candidate|curve) (10|[1-9])$/,
    )
    if (fit) return { reviewCurve: +fit[1] }
    const letters = q.match(
      /^(?:use|switch to|set (?:the )?(?:panel )?labels to) (numbers|numeric|digits|letters|uppercase|lowercase|upper case|lower case|capital letters|uppercase letters|lowercase letters)(?: labels)?$/,
    )
    if (letters)
      return {
        layout: {
          labels: /numbers|numeric|digits/.test(letters[1])
            ? 'numbers'
            : /upper|capital/.test(letters[1])
              ? 'upper'
              : 'lower',
        },
      }
    const measure = q.match(
      /^(?:set (?:the )?|use (?:a )?)(?:(?:panel |page )?(gap|margin|label size)(?: of| to)? (\d{1,4})|(\d{1,4})(?: px|px)? (?:panel |page )?(gap|margin|label size))$/,
    )
    if (measure) {
      const field = measure[1] || measure[4]
      return { layout: { [field === 'label size' ? 'size' : field]: Number(measure[2] || measure[3]) } }
    }
    const layout = q.match(
      /^(?:(?:use|try|switch to|apply|make it|arrange them in) )?(?:the |a )?(grid|focus|feature|wide top|banner|row|stack)(?: layout)?$/,
    )
    if (layout)
      return { layout: { arrangement: { focus: 'feature', 'wide top': 'banner' }[layout[1]] || layout[1] } }
    const toggle = q.match(
      /^(add|show|enable|include|remove|disable|hide) (?:the )?(?:panel )?(frames|export areas|slices|labels)$/,
    )
    if (toggle) {
      const key = toggle[2] === 'export areas' ? 'slices' : toggle[2]
      const yes = ['add', 'show', 'enable', 'include'].includes(toggle[1])
      return { layout: { [key]: key === 'labels' ? (yes ? 'lower' : 'none') : yes } }
    }
    const what = q.match(
      /^(keep|keep only|only|remove|drop|hide|show only) (?:the )?panels? ((?:\d{1,2})(?:(?: *, *| and | *,? *& *)\d{1,2})*)$/,
    )
    if (what)
      return {
        indexes: what[2].match(/\d+/g).map(Number),
        remove: ['remove', 'drop', 'hide'].includes(what[1]),
      }
    const next = DataExplorer.alteration(value)
    return next && (next.move || next.layout) ? next : null
  }
  async function draft(doc, object, question, previous, controls, calculate) {
    const source = doc.things.find((o) => o.id === object && !o.hidden)
    const link = source?.chart?.link
    check(link, 'Select one linked plot or result table on this page.')
    const sheet = doc.sheets?.find((s) => s.id === link.sheet)
    check(
      sheet && sheet.revision === link.revision,
      'Refresh the linked worksheet and select the result again.',
    )
    const basis = {
      board: Artboards.active(doc),
      sheet: sheet.id,
      revision: sheet.revision,
      object,
      method: link.method,
    }
    const update = previous && revision(question, previous)
    if (previous)
      check(
        Object.keys(basis).every((k) => previous[k] === basis[k]),
        'The analysis or worksheet changed. Start another result page.',
      )
    const request = update ? {} : intent(question)
    check(update || request, 'Ask for a set of results, panel order or layout.')
    const sampling = update ? !!previous.refits : !!request.refits
    const omitted = update ? !!previous.omissions : !!request.omissions
    const areas = update ? !!previous.peaks : !!request.peaks
    const survival = update ? !!previous.events : !!request.events
    check(
      [sampling, omitted, survival, areas].filter(Boolean).length <= 1,
      'Review sampling, omission, survival and peak settings separately.',
    )
    const diagnostics = update
      ? previous.diagnostics === true || (!sampling && !omitted && !!update.reviewCurve)
      : ['diagnostics', 'influence'].includes(request.collection)
    const reviewCurve = update?.reviewCurve ?? (update ? previous.reviewCurve : null)
    const options = { ...Worksheets.linkedOptions(sheet, link) }
    if (diagnostics && controls.includes('fitChecks')) options.fitChecks = 'all'
    if (reviewCurve != null) {
      check(
        link.method === 'curve_set' &&
          Number.isInteger(reviewCurve) &&
          reviewCurve >= 1 &&
          reviewCurve <= 10,
        'Choose a numbered candidate in a curve comparison.',
      )
      options.reviewCurve = reviewCurve
    }
    const refits = sampling
      ? refitSettings(
          options,
          controls,
          update ? previous.refits : null,
          update?.refits || request?.refits,
          !!update?.reviewCurve,
        )
      : null
    if (refits) Object.assign(options, refits)
    const omissions = omitted
      ? omissionSettings(
          options,
          controls,
          update ? previous.omissions : null,
          update?.omissions || request?.omissions,
          !!update?.reviewCurve,
        )
      : null
    if (omissions) Object.assign(options, omissions)
    const events = survival
      ? AssistantSurvival.settings(
          link.method,
          options,
          update ? previous.events : null,
          update?.events || request?.events,
        )
      : null
    if (events) Object.assign(options, events)
    const peaks = areas
      ? AssistantPeaks.settings(
          link.method,
          options,
          update ? previous.peaks : null,
          update?.peaks || request?.peaks,
        )
      : null
    if (peaks) Object.assign(options, peaks)
    const result = await calculate({ method: link.method, table: Worksheets.contents(sheet), options })
    const eventNotes = events ? AssistantSurvival.describe(result) : []
    const stable = refits?.curveRefitScope === 'stability'
    const counts =
      refits &&
      result.tables.find((t) => t.name === (stable ? 'Candidate resampling' : 'Bootstrap refits'))?.rows[0]
    if (refits)
      check(
        counts,
        result.notes?.find((t) => /diagnostics unavailable|unique leading/i.test(t)) ||
          'Choose an identified model to refit.',
      )
    const omissionRow = (name) =>
      result.tables.find((t) => t.name === name)?.rows[0]?.slice(link.method === 'fit_series' ? 1 : 0)
    const cases = omissions && omissionRow('Omission summary')
    if (omissions)
      check(
        cases,
        result.notes?.find((t) => /diagnostics unavailable|unique leading|Omission diagnostics/.test(t)) ||
          'Choose an identified model to refit.',
      )
    const list = P.list(result)
    const sets = P.collections(result)
    const match = (row) => list.find((v) => v.id === row.id && v.name === row.name)
    let choices, layout
    if (update && (!update.reviewCurve || previous.diagnostics || sampling || omitted)) {
      check(
        Array.isArray(previous.items) && previous.items.length >= 1 && previous.items.length <= 12,
        'Use the last results proposal.',
      )
      const band = stable ? 'Reweighted curve' : 'Bootstrap mean curves'
      const requested = refits && update.refits?.curveEnvelope
      const fixed = stable && !['pairs', 'replicates'].includes(refits.curveBootstrap)
      const keep = previous.items.filter(
        (row) =>
          (requested !== 'none' || row.name !== band) &&
          (!fixed || !/^Out-of-bag /.test(row.name)) &&
          !(
            peaks &&
            update.peaks &&
            row.name === 'Regions' &&
            row.id.startsWith('table:') &&
            !list.some((v) => v.kind === 'table' && v.name === 'Regions')
          ),
      )
      choices = keep.map((row) => {
        const item = match(row)
        if (item) return item
        if (events && update.events) return AssistantSurvival.remap(row, list, events)
        if (omitted && (update.omissions || update.reviewCurve)) {
          const key = link.method === 'fit_series' ? row.name.split(' · ')[0] : row.name
          const named = list.filter(
            (x) => (x.name === key || x.name.startsWith(key + ' · ')) && row.id.startsWith(x.kind + ':'),
          )
          return named.length === 1 ? named[0] : null
        }
        if (!(peaks && update.peaks) && (!sampling || (!update.refits && !update.reviewCurve))) return item
        // Optional per-draw tables can move a later output. Retain the same
        // unique name and kind when recalculating the reviewed proposal.
        const named = list.filter((x) => x.name === row.name && row.id.startsWith(x.kind + ':'))
        return named.length === 1 ? named[0] : null
      })
      if (requested && requested !== 'none' && !keep.some((row) => row.name === band)) {
        const curve = list.find((v) => v.name === band && v.kind === 'plot')
        check(curve, 'A mean band is unavailable for this fit. Check the usable draws.')
        choices.unshift(curve)
      }
      check(
        choices.every(Boolean) && new Set(choices).size === choices.length,
        'The available results changed. Ask for the page again.',
      )
      layout = { ...previous.layout, ...update.layout }
      if (update.named) {
        const { selected, action } = update.named
        const items = selected.map((name) =>
          list.find((x) => x.name === name || ((omitted || events) && x.name.startsWith(name + ' · '))),
        )
        check(
          items.every(Boolean) && new Set(items).size === items.length,
          peaks
            ? 'Choose an available peak table. A flat signal can leave the regions table empty.'
            : events
              ? 'Choose different available survival panels. Set reading times before requesting the selected times table.'
              : omitted
                ? 'Choose distinct available omission results. Check the refit table.'
                : 'Choose distinct available bootstrap results. Check the fit and the derived readings.',
        )
        if (action === 'add') choices = [...new Set([...choices, ...items])]
        else if (action === 'remove') {
          check(
            items.every((i) => choices.includes(i)),
            'Only remove panels in the current preview.',
          )
          choices = choices.filter((i) => !items.includes(i))
        } else choices = items
      }
      if (update.indexes) {
        const nums = update.indexes.map((v) => v - 1)
        check(
          nums.every((i) => i >= 0 && i < choices.length) && new Set(nums).size === nums.length,
          'Choose distinct panel numbers in this preview.',
        )
        choices = update.remove ? choices.filter((_, i) => !nums.includes(i)) : nums.map((i) => choices[i])
      }
      if (update.move) {
        const [from, next] = update.move
        const to = next === 'first' ? 1 : next === 'last' ? choices.length : next
        check(
          from >= 1 && to >= 1 && from <= choices.length && to <= choices.length,
          'Choose two positions in the preview.',
        )
        choices.splice(to - 1, 0, choices.splice(from - 1, 1)[0])
      }
      if (update.layout?.columns) layout.arrangement = 'grid'
      if (layout.arrangement !== 'grid' || (layout.columns > choices.length && !update.layout?.columns))
        delete layout.columns
    } else {
      const group = stable
        ? 'stability'
        : refits
          ? 'uncertainty'
          : update?.reviewCurve
            ? 'diagnostics'
            : request.collection
      const wanted = group && sets.find((g) => g.id === group)
      const first = link.outputName
        ? list.find((v) => v.kind === (source.chart.plot ? 'plot' : 'table') && v.name === link.outputName)
        : list.find((v) => v.id === (source.chart.plot ? 'plot:' : 'table:') + link.index)
      const chosen = wanted || (!group && (sets.find((g) => g.ids.includes(first?.id)) || sets[0]))
      check(
        chosen,
        'This analysis has no matching result set. ' +
          (sets.length
            ? 'Available sets include ' + sets.map((g) => g.name).join(', ') + '.'
            : 'Open Data & graphs to inspect the available outputs.'),
      )
      choices = chosen.ids.map((id) => list.find((v) => v.id === id))
      layout = { arrangement: chosen.arrangement, ...(update ? previous.layout : {}) }
      if (!group && first && !choices.includes(first)) choices = [first, ...choices].slice(0, 12)
    }
    check(choices.length, 'Keep at least one result panel.')
    if (choices.length === 1) layout.animate = false
    layout.destination = 'board'
    P.shape(layout, choices.length)
    const state = {
      ...basis,
      layout,
      diagnostics,
      ...(reviewCurve != null ? { reviewCurve } : {}),
      ...(refits ? { refits } : {}),
      ...(omissions ? { omissions } : {}),
      ...(events ? { events } : {}),
      ...(peaks ? { peaks } : {}),
      items: choices.map(({ id, name }) => ({ id, name })),
    }
    const outputs = choices.map(({ kind, index }) => ({ kind, index }))
    const text = [result.title + ' · ' + sheet.name, ...choices.map((v, i) => i + 1 + '. ' + v.name)]
    text.push(...eventNotes)
    if (peaks) text.push(...AssistantPeaks.describe(result))
    const reviewed = result.tables.find((t) => t.name === 'Diagnostic model')?.rows[0]
    if (reviewed) text.push('Checked model · ' + reviewed[0])
    if (omissions) {
      const [unit, total, n, held, beyond, rmse] = cases
      const chosen = omissionRow('Omission coefficients')?.[2]
      text.push(
        unit +
          ' · ' +
          n +
          ' of ' +
          total +
          ' refitted · ' +
          held +
          ' predictions · ' +
          beyond +
          ' beyond the retained X range.',
      )
      if (chosen)
        text.push(
          'Case ' +
            chosen +
            (omissions.omitCase ? '' : ' · largest shift') +
            (omissions.omitParameter ? ' · parameter ' + omissions.omitParameter : '') +
            '.',
        )
      if (rmse != null) text.push('Left-out RMSE · ' + Number(rmse.toPrecision(5)))
      else text.push('Scores withheld. Review the missing cases before interpreting the plots.')
      text.push(
        'Solid curves use all readings. Dashed curves leave out the marked observations. The worksheet stays unchanged.',
      )
    }
    if (stable) {
      const [, source, score, seed, total, n, ties, outside, state] = counts
      text.push(
        names[refits.curveBootstrap] +
          ' · ' +
          source +
          ' · ' +
          score +
          ' · ' +
          n +
          ' of ' +
          total +
          ' complete comparisons · seed ' +
          seed,
      )
      if (n < total || ties || outside)
        text.push(total - n + ' omitted · ' + ties + ' tied · ' + outside + ' with a narrower X range.')
      if (n < 0.9 * total) text.push('Stability estimates withheld. Fewer than 90% of draws were complete.')
      else {
        text.push(
          'Each comparison uses the same rows for every model. First-place shares depend on this sample.',
        )
        if (state === 'Reported')
          text.push(
            Number((refits.confidence * 100).toFixed(5)) +
              '% ' +
              refits.curveEnvelope +
              ' band for the reweighted mean.',
          )
        if (state === 'Withheld') text.push('Band withheld. Check the fit and the number of usable draws.')
        if (choices.some((row) => /^Out-of-bag /.test(row.name)))
          text.push('Out-of-bag errors use rows left out of each draw.')
      }
      if (refits.curveSamples) text.push('Individual comparisons included in Results.')
    } else if (refits) {
      text.push(
        names[refits.curveBootstrap] +
          ' · ' +
          counts[1] +
          ' · ' +
          counts[4] +
          ' of ' +
          counts[3] +
          ' usable refits · seed ' +
          refits.seed,
      )
      const band = {
        none: 'no mean band',
        pointwise: 'pointwise mean bands',
        simultaneous: 'simultaneous mean band',
      }[refits.curveEnvelope]
      text.push(Number((refits.confidence * 100).toFixed(5)) + '% intervals · ' + band)
      const parameters = result.tables.find((t) => t.name === 'Bootstrap parameters')?.rows || []
      const x = refits.curveCoefficient - 1,
        y = refits.curveJoint ? refits.curveJoint - 1 : (x + 1) % parameters.length
      if (parameters[x])
        text.push(
          'Distribution · ' +
            parameters[x][1] +
            (parameters.length > 1 && parameters[y] ? ' vs ' + parameters[y][1] : ''),
        )
      if (refits.curveSamples) text.push('Individual draws included in Results.')
      if (counts[4] < counts[3] || counts[5])
        text.push(
          counts[3] -
            counts[4] +
            ' omitted · ' +
            counts[5] +
            ' at a bound. Inspect the refits before reporting intervals.',
        )
      if (counts[9] === 'Withheld')
        text.push('Limits withheld. Check the fit and the number of usable draws.')
      else if ((counts[4] * (1 - refits.confidence)) / 2 < 10)
        text.push('Few draws per tail. Increase refits to improve stability.')
      if (link.method === 'curve_set') text.push('Intervals assume the chosen model.')
    }
    text.push('A new artboard will keep each panel linked to the worksheet.')
    return { state, outputs, sheet, options, result, text: text.join('\n') }
  }
  return { intent, revision, draft }
})()
