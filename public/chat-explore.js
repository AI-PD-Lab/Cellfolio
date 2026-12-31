// Graph comparisons run only in the local worker. Keep the table, headings,
// generated panels and follow-up prompts out of connected model context.
const ChatExplore = (() => {
  const D = DataExplorer
  function request(raw, last, requested, attachment) {
    if ((attachment && attachment.type !== 'data') || (requested && !['plot', 'stats'].includes(requested)))
      return null
    if (!attachment && last?.exploration?.state && D.alteration(raw))
      return { raw, previous: last.exploration }
    if (!D.intent(raw)) return null
    const sources = doc.sheets || [],
      parsed = AssistantData.parse(raw)
    const sheet =
      attachment?.sheet ||
      (parsed.sheetName
        ? AssistantData.lookup(sources, parsed)
        : sources.find((t) => t.id === ExploreUI.selectedSheet()) ||
          (sources.length === 1 ? sources[0] : null))
    return { raw, sheet, attached: !!attachment, missing: !sheet && !!parsed.sheetName }
  }
  function source(g) {
    return g.attachment || doc.sheets?.find((t) => t.id === g.state?.sheet)
  }
  function same(g) {
    if (!g?.state) return false
    const t = source(g)
    return (
      t &&
      t.revision === g.state.revision &&
      JSON.stringify(t) === g.snapshot &&
      (!g.attachment || !doc.sheets?.some((s) => s.id === t.id))
    )
  }
  const msg = (text, exploration = {}) => ({
    skill: 'plot',
    localOnly: true,
    source: 'On this device',
    text,
    exploration,
  })
  async function answer({ raw, sheet, attached, missing, previous }, signal) {
    if (previous) {
      if (!same(previous)) return msg('The source has changed. Choose a worksheet for a new comparison.')
      sheet = source(previous)
      attached = !!previous.attachment
    }
    if (!sheet) {
      const note = missing ? 'I couldn’t match that worksheet name. ' : ''
      return msg(
        note +
          (doc.sheets?.length
            ? 'Choose the worksheet to compare.'
            : 'Attach a worksheet or open Compare graphs to paste values or try a simulated example.'),
      )
    }
    let trial
    try {
      trial = D.draft(sheet, undefined, previous?.state, raw)
    } catch (error) {
      return msg(error.message, previous || { attachment: attached ? sheet : null })
    }
    const { plan, state } = trial
    const g = {
      state,
      snapshot: JSON.stringify(sheet),
      attachment: attached ? sheet : null,
      name: sheet.name,
      notes: plan.notes,
    }
    if (!state.views.length) return msg(D.explain(plan), g)
    const options = D.choose(plan, state.views),
      entries = []
    g.labels = options.map((v) => v.title)
    const labels = g.labels.map((v, i) => i + 1 + '. ' + v).join('\n')
    try {
      for (const v of options) {
        if (signal.aborted) return null
        entries.push(await D.calculate(sheet, v, (payload) => LabUI.request('analyze', payload, signal)))
      }
      if (signal.aborted) return null
      const out = D.assemble(engine, doc, sheet, entries, state.layout)
      g.width = out.doc.w
      g.height = out.doc.h
      g.columns = out.settings.columns
      const src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgDoc(out.doc))
      if (src.length < 2500000) g.src = src
    } catch (e) {
      if (signal.aborted) return null
      g.error = e.message
    }
    return msg(D.explain(plan) + '\n\n' + labels, g)
  }
  const node = (type, cls, label) => {
    const el = document.createElement(type)
    el.className = cls
    if (label != null) el.textContent = label
    return el
  }
  function show(bubble, m) {
    const g = m.exploration
    const card = node('div', 'cg-compare')
    const valid = same(g)
    const saved = doc.sheets || []
    let select
    if (!g.state && !g.attachment && saved.length) {
      select = node('select', 'cg-sheets')
      select.setAttribute('aria-label', 'Worksheet to compare')
      for (const s of saved) select.add(new Option(s.name, s.id))
      card.append(select)
    }
    function open(tab) {
      if (chatBusy) return
      if (chatAttachment) return toast('Review or remove the attached file first.')
      const matched = same(g)
      const sheet = select
        ? saved.find((t) => t.id === select.value)
        : g.state && !matched
          ? undefined
          : source(g)
      const settings = matched && g.state.views.length ? { ...g.state, tab } : {}
      ExploreUI.open({
        ...settings,
        sheet,
        applied: (out) => {
          m.receipt =
            'Placed ' +
            out.panels.length +
            ' linked ' +
            (out.panels.length === 1 ? 'panel' : 'panels') +
            '.'
          m.exploration = { done: true }
          refreshChat()
        },
      })
    }
    if (g.done) return
    if (valid) {
      const size = g.width
        ? [
            g.width + ' × ' + g.height,
            g.columns + (g.columns === 1 ? ' column' : ' columns'),
            g.state.layout.animate ? 'animated' : '',
          ]
            .filter(Boolean)
            .join(' · ')
        : ''
      card.append(node('b', 'cg-name', g.name))
      if (g.src) {
        const thumb = node('button', 'cg-preview')
        thumb.title = 'Review these panels'
        const img = node('img', '')
        img.src = g.src
        img.alt = g.labels.join(', ')
        thumb.append(img)
        thumb.onclick = () => open('layout')
        card.append(thumb)
      }
      if (size) card.append(node('small', '', size))
      if (g.error) card.append(node('small', 'cd-warn', g.error))
      for (const note of g.notes) card.append(node('small', 'cd-warn', note))
    } else if (g.state)
      card.append(
        node('small', 'cd-warn', 'The worksheet has changed. Compare the current values to continue.'),
      )
    const see = node('button', 'border cg-open', 'Compare graphs')
    see.type = 'button'
    see.onclick = () => open('views')
    card.append(see)
    if (valid && g.width) {
      const review = node('button', 'primary cg-review', 'Review page')
      review.type = 'button'
      review.onclick = () => open('layout')
      card.append(review)
      if (m === messages.at(-1))
        card.append(
          node(
            'small',
            '',
            g.state.views.length > 1
              ? 'Try “Move panel 2 first” or “Animate the panels”.'
              : 'Try “Add summary” or “Use the journal style”.',
          ),
        )
    }
    bubble.append(card)
  }
  return { request, answer, show }
})()
