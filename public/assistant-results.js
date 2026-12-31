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
  function intent(value) {
    const q = clean(value)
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
  function revision(value) {
    const q = clean(value)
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
    const update = previous && revision(question)
    if (previous)
      check(
        Object.keys(basis).every((k) => previous[k] === basis[k]),
        'The analysis or worksheet changed. Start another result page.',
      )
    const request = update ? {} : intent(question)
    check(update || request, 'Ask for a set of results, panel order or layout.')
    const diagnostics = update
      ? previous.diagnostics === true || !!update.reviewCurve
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
    const result = await calculate({ method: link.method, table: Worksheets.contents(sheet), options })
    const list = P.list(result)
    const sets = P.collections(result)
    const match = (row) => list.find((v) => v.id === row.id && v.name === row.name)
    let choices, layout
    if (update && (!update.reviewCurve || previous.diagnostics)) {
      check(
        Array.isArray(previous.items) && previous.items.length >= 1 && previous.items.length <= 12,
        'Use the last results proposal.',
      )
      choices = previous.items.map(match)
      check(
        choices.every(Boolean) && new Set(choices).size === choices.length,
        'The available results changed. Ask for the page again.',
      )
      layout = { ...previous.layout, ...update.layout }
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
      const group = update?.reviewCurve ? 'diagnostics' : request.collection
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
      items: choices.map(({ id, name }) => ({ id, name })),
    }
    const outputs = choices.map(({ kind, index }) => ({ kind, index }))
    const text = [result.title + ' · ' + sheet.name, ...choices.map((v, i) => i + 1 + '. ' + v.name)]
    const reviewed = result.tables.find((t) => t.name === 'Diagnostic model')?.rows[0]
    if (reviewed) text.push('Checked model · ' + reviewed[0])
    text.push('A new artboard will keep each panel linked to the worksheet.')
    return { state, outputs, sheet, options, result, text: text.join('\n') }
  }
  return { intent, revision, draft }
})()
