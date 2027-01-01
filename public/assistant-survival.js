// Result previews inherit the source worksheet and the selected columns.
// Only these display and test choices can be changed in a follow-up.
const AssistantSurvival = (() => {
  const weights = {
    'log rank': 'logrank',
    logrank: 'logrank',
    'gehan breslow': 'gb',
    'gehan breslow wilcoxon': 'gb',
    'tarone ware': 'tw',
    'peto peto': 'peto',
    'fleming harrington': 'fh',
  }
  const display = { survival: 'Kaplan–Meier', event: 'Cumulative events', nelson: 'Nelson–Aalen' }
  const check = (v, m) => {
    if (!v) throw Error(m)
  }
  const plain = (q) => q.replace(/[-–‐‑]/g, ' ').replace(/ +/g, ' ')
  const suffix =
    / (?:on|for|from) (?:this |the |my |selected |current )*(?:survival )?(?:graph|chart|plot|figure|table|curves?)$/
  function intent(q) {
    const s = plain(q).replace(suffix, '')
    const subject = s.replace(
      /^(?:compare|check|test|show|make|build|create|plot|give me|prepare|arrange) (?:me )?(?:(?:the|my|a|an) )?(?:(?:all|all five|all 5|five|5) )?/,
      '',
    )
    if (subject === s) return
    if (
      !/^(?:survival (?:test )?(?:weights|comparisons?|scores?|score (?:path|plot)|tests?|curves? and (?:scores?|tests?))|weighted log ?rank (?:tests?|scores?|comparisons?)|log ?rank (?:test )?(?:weights|scores?|and gehan breslow))(?: (?:page|results|panels|layout))?$/.test(
        subject,
      )
    )
      return
    if (/\b(?:never|not|avoid|except|unless|without|only|instead|don't|don’t)\b/.test(s)) return
    return {
      new: true,
      collection: 'survival',
      events: /\b(?:all five|all 5|all survival|five survival)\b/.test(s) ? { scoreWeights: 'all' } : {},
    }
  }
  function revision(q, state) {
    const s = plain(q)
      .replace(/^(?:switch to|use|choose|try|set|make|compare|give me|show|plot) (?:the |a )?/, '')
      .replace(/^(?:primary (?:test|weighting) (?:to |is )?)/, '')
      .replace(/ (?:as (?:the )?primary(?: test)?|test|weighting|weights)$/, '')
    if (Object.hasOwn(weights, s)) return { events: { weighting: weights[s] } }
    if (
      /^(?:all (?:five |5 )?|five |5 )(?:tests|weightings|test weights|weights)$/.test(
        plain(q).replace(/^(?:compare|use|show|add|include) /, ''),
      )
    )
      return { events: { scoreWeights: 'all' } }
    if (
      /^(?:standard|two standard|both standard|standard two|log ?rank and gehan breslow)(?: tests| comparisons| weights)?$/.test(
        s,
      )
    )
      return { events: { scoreWeights: 'standard' } }
    const fh =
      /^(?:use|set|try) (?:the )?(?:fleming[– -]harrington|fh)(?: powers| weights)?(?: to)?[ (]*(\d+(?:\.\d+)?)\s*(?:,|and| )\s*(\d+(?:\.\d+)?)\)?$/.exec(
        q,
      )
    if (fh) return { events: { weighting: 'fh', fhEarly: Number(fh[1]), fhLate: Number(fh[2]) } }
    for (const [pattern, eventView] of [
      [/^(?:survival|kaplan meier)(?: curves?| probability)?$/, 'survival'],
      [/^(?:cumulative events?|event probability)$/, 'event'],
      [/^(?:cumulative hazard|nelson aalen)(?: curve| hazard)?$/, 'nelson'],
    ])
      if (pattern.test(s)) return { events: { eventView } }
    const toggle =
      /^(show|hide|include|remove|add|drop) (?:the )?(?:pointwise )?(confidence bands?|confidence limits?|censor(?:ing)? (?:marks?|ticks?))$/.exec(
        q,
      )
    if (toggle)
      return {
        events: {
          [toggle[2].startsWith('censor') ? 'censorTicks' : 'curveCI']: ['show', 'include', 'add'].includes(
            toggle[1],
          ),
        },
      }
    const names = {
      curve: display[state.eventView],
      curves: display[state.eventView],
      'survival curve': display[state.eventView],
      'score plot': 'Cumulative score',
      'score path': 'Cumulative score',
      summary: 'Survival summary',
      'summary table': 'Survival summary',
      scores: 'Scores at event times',
      'event scores': 'Scores at event times',
      'score table': 'Scores at event times',
      'group scores': 'Group score contributions',
      weights: 'Weight sensitivity',
      tests: 'Weight sensitivity',
      comparison: 'Weight sensitivity',
      'risk table': 'Number at risk',
      'life table': 'Life table',
      percentiles: 'Event time percentiles',
      'selected times': 'Survival at selected times',
    }
    const m = /^(keep|only|keep only|show only|add|include|remove|drop|hide) (.+)$/.exec(q)
    if (!m) return
    const parts = m[2].split(/, (?:and )?| and | & /).map((v) => v.replace(/^the /, ''))
    if (parts.length > 12 || !parts.every((v) => Object.hasOwn(names, v))) return
    return {
      named: {
        action: ['add', 'include'].includes(m[1])
          ? 'add'
          : ['remove', 'drop', 'hide'].includes(m[1])
            ? 'remove'
            : 'keep',
        selected: parts.map((v) => names[v]),
      },
    }
  }
  function settings(method, options, prior, changes) {
    check(method === 'survival', 'Select a linked Kaplan–Meier graph or table with at least two groups.')
    const base = {
      eventView: options.eventView || 'survival',
      weighting: options.weighting || 'logrank',
      scoreWeights: options.scoreWeights === 'all' ? 'all' : 'standard',
      scorePath: true,
      curveCI: options.curveCI ?? false,
      censorTicks: options.censorTicks ?? true,
      fhEarly: options.fhEarly ?? 1,
      fhLate: options.fhLate ?? 0,
    }
    const value = { ...base, ...prior, ...changes }
    check(
      [prior, changes].every(
        (v) =>
          v == null ||
          (v &&
            typeof v === 'object' &&
            !Array.isArray(v) &&
            Object.keys(v).every((k) => Object.hasOwn(base, k))),
      ) &&
        Object.values(weights).includes(value.weighting) &&
        Object.hasOwn(display, value.eventView) &&
        ['all', 'standard'].includes(value.scoreWeights) &&
        value.scorePath === true &&
        typeof value.curveCI === 'boolean' &&
        typeof value.censorTicks === 'boolean',
      'Use a reviewed survival comparison and its original settings.',
    )
    check(
      [value.fhEarly, value.fhLate].every((x) => Number.isFinite(x) && x >= 0 && x <= 10),
      'Choose two powers from 0 to 10.',
    )
    return value
  }
  function remap(row, list, events) {
    const name = Object.values(display).includes(row.name) ? display[events.eventView] : row.name
    return list.find(
      (x) =>
        row.id.startsWith(x.kind + ':') &&
        (name === x.name ||
          (name.startsWith('Cumulative score · ') && x.name.startsWith('Cumulative score · '))),
    )
  }
  function describe(result) {
    const tests = result.tables.find((t) => t.name === 'Weight sensitivity')
    check(tests, 'Select at least two groups with observed events.')
    const complete = tests.rows.filter((r) => r[3] != null).length
    return [
      tests.rows[0][0] + ' primary · ' + complete + ' of ' + tests.rows.length + ' group tests estimable.',
      'The Weight sensitivity table applies Holm’s method across the requested tests. Choose the primary test before comparing outcomes.',
    ]
  }
  return { settings, intent, revision, remap, describe }
})()
