// On-device review of linked results. Do not retain source tables or SVG data
// in the conversation passed to a connected writing model.
const ChatResults = (() => {
  const A = AssistantResults,
    previews = new WeakMap(),
    answers = new WeakMap()
  const scope = () => JSON.stringify([activeDraft, Artboards.active(doc), saveIteration])
  const stale = 'The page or worksheet changed. Select a linked graph or result table and ask again.'
  function request(raw, last, skill) {
    if (skill && !['plot', 'stats'].includes(skill)) return null
    const prior = last?.resultPlan
    if (prior && A.revision(raw, prior)) return { raw, previous: prior, object: prior.object }
    if (!A.intent(raw)) return null
    const target = sel.length === 1 && one()
    if (!target?.chart?.link && !prior) return null
    return { raw, object: target?.chart?.link ? target.id : prior?.object }
  }
  async function answer({ raw, object, previous }, signal) {
    const key = scope(),
      page = doc
    if (previous && previous.scope !== key) throw Error(stale)
    const method = page.things.find((o) => o.id === object)?.chart?.link?.method
    const catalog = await LabUI.catalog('catalog')
    const controls = catalog.methods.find((row) => row.id === method)?.controls || []
    // A rearrangement of the same reviewed refits does not need another
    // simulation. The saved plan contains only controls and identifiers.
    const prior = previous && answers.get(previous)
    const d = await A.draft(page, object, raw, previous, controls, (p) =>
      prior && prior.method === p.method && prior.options === JSON.stringify(p.options)
        ? prior.result
        : LabUI.request('analyze', p, signal),
    )
    if (signal.aborted) return
    if (doc !== page || key !== scope()) throw Error(stale)
    const out = ResultPages.build(
      engine,
      page,
      d.sheet,
      d.result,
      d.options,
      d.outputs,
      d.state.layout,
      true,
    )
    const msg = {
      skill: 'plot',
      localOnly: true,
      source: 'On this device',
      text: d.text + (out.warnings.length ? '\n' + out.warnings.join(' ') : ''),
      resultPlan: { ...d.state, scope: key },
    }
    if (d.state.refits || d.state.omissions || d.state.events || d.state.peaks)
      answers.set(msg.resultPlan, {
        method: d.state.method,
        options: JSON.stringify(d.options),
        result: d.result,
      })
    const src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgDoc(out.doc))
    if (src.length < 2500000) previews.set(msg, src)
    return msg
  }
  function show(bubble, m) {
    const state = m.resultPlan,
      valid = state.scope === scope()
    const box = document.createElement('div')
    box.className = 'cg-compare cr-results'
    const review = () => {
      if (chatBusy) return
      if (state.scope !== scope()) return toast(stale)
      const link = doc.things.find((o) => o.id === state.object)?.chart?.link
      const sheet = doc.sheets?.find((t) => t.id === state.sheet)
      if (!sheet || !link || sheet.revision !== state.revision) return toast(stale)
      const options = { ...Worksheets.linkedOptions(sheet, link) }
      if (state.diagnostics) options.fitChecks = 'all'
      if (state.reviewCurve) options.reviewCurve = state.reviewCurve
      if (state.refits) Object.assign(options, state.refits)
      if (state.omissions) Object.assign(options, state.omissions)
      if (state.events) Object.assign(options, state.events)
      if (state.peaks) Object.assign(options, state.peaks)
      openDataLab({
        method: state.method,
        sheetId: sheet.id,
        initialOptions: options,
        view: 'graph',
        arrange: state,
      })
    }
    if (valid && previews.has(m)) {
      const b = document.createElement('button'),
        img = new Image()
      b.className = 'cg-preview'
      b.type = 'button'
      b.onclick = review
      img.src = previews.get(m)
      img.alt = 'Review the proposed page'
      b.append(img)
      box.append(b)
    }
    if (valid) {
      const b = document.createElement('button')
      b.className = 'primary cr-review'
      b.type = 'button'
      b.textContent = 'Review layout'
      b.onclick = review
      box.append(b)
    }
    const hint = document.createElement('small')
    hint.textContent = !valid
      ? stale
      : state.peaks
        ? 'Try “Use baseline 0”, “Use X from 2 to 9” or “Keep peaks above the baseline”.'
        : state.events
          ? 'Try “Use all five weights”, “Show confidence bands” or “Add the risk table”.'
          : state.omissions
            ? 'Try “Show case 3”, “Use whole rows” or “Add the predictions”.'
            : state.refits?.curveRefitScope === 'stability'
              ? 'Try “Keep the curve and the weights”, “Use simultaneous bands” or “Add the fit status”.'
              : state.refits
                ? 'Try “Use 1,000 refits”, “Use simultaneous bands” or “Keep panels 1 and 3”.'
                : 'Try “Keep panels 1 and 3” or “Use two columns”.'
    box.append(hint)
    bubble.append(box)
  }
  return { request, answer, show }
})()
