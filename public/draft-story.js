// An animation of an unplaced diagram is still a proposal. Persist only
// the small figure recipe and storyboard commands. The @draft reference
// resolves to a fresh set of IDs every time an insertion is previewed.
const DraftStory = (() => {
  const ref = '@draft'
  const check = (v, why) => {
    if (!v) throw Error(why)
  }
  function animated(q) {
    return /\banimated (?:[a-z-]+ ){0,4}(?:figure|diagram|workflow|pipeline|storyboard|cycle|comparison|timeline|flowchart|pathway|schematic|grid)\b/i.test(
      q,
    )
  }
  function refers(q) {
    const s = q
      .trim()
      .toLowerCase()
      .replace(/^(?:(?:please|can you|could you|would you|now|and|also)\s+)+/, '')
    return (
      /\b(?:draft|proposal|previewed diagram|proposed (?:diagram|figure)|this design)\b/.test(s) ||
      /^(?:animate|reveal|present|play)(?:[.!?]?| (?:it|this|that|this diagram|the diagram|the workflow|this workflow)(?: (?:in|as|with|over|by|for|one|step|from) .*)?[.!?]?)$/.test(
        s,
      ) ||
      /^(?:turn|make|convert) (?:it|this|that|the diagram) into\b/.test(s)
    )
  }
  function recipe(p) {
    check(
      p?.steps?.length >= 2 && p.steps.every((s) => s.icon && !s.missing),
      'Choose artwork for all the stages in Review draft first.',
    )
    return {
      name: p.name,
      layout: p.layout || 'pathway',
      palette: p.palette || 'violet',
      ...(p.frame ? { frame: p.frame } : {}),
      steps: p.steps.map(({ icon, label }) => ({ icon, label })),
    }
  }
  function placement(doc, p) {
    if (doc.storyboard?.length) return { mode: 'board' }
    return p || { mode: 'auto' }
  }
  function attach(E, doc, draft) {
    const place = placement(doc, draft.placement)
    const p = DraftPlacement.plan(E, doc, recipe(draft.figure), place)
    if (doc.storyboard?.length) p.info.note = 'Add a new artboard to keep the current steps.'
    p.commands[p.commands.length - 1].as = 'draft'
    return p
  }
  function bind(previous, ids) {
    if (previous == null) return null
    const list = previous.commands
    check(
      Array.isArray(list) &&
        list.length &&
        list.length <= AssistantStory.limit &&
        list[0]?.options?.action === 'build',
      'Use the animation plan returned for this draft.',
    )
    return {
      step: previous.step,
      commands: list.map((c) => {
        check(
          Array.isArray(c?.ids) &&
            (c.ids.length === 0 || (c.ids.length === 1 && c.ids[0] === ref)) &&
            (c.options?.action !== 'build' || c.ids[0] === ref) &&
            c.options?.mode !== 'path' &&
            c.options?.track == null &&
            c.options?.guide == null,
          'This animation can change only the draft and its own steps.',
        )
        return { ...c, ids: c.ids.length ? ids.slice() : [] }
      }),
    }
  }
  function revision(draft, q) {
    // Step numbers normally address the presentation. "Stage" or explicit
    // artwork words target the corresponding content of the diagram.
    if (
      AssistantStory.intent(q, true) &&
      !/\b(?:icon|artwork|stage|palette|frame style|draft title)\b/i.test(q)
    )
      return null
    return AssistantSkills.refine(q, { ...draft.figure, fromChat: true })
  }
  function changeDiagram(E, draft, rev) {
    check(rev.plan, rev.error || 'Try “Use a timeline” or “Change the icon for step 2 to DNA”.')
    const plan = rev.plan
    const steps = plan.steps.map((s) => {
      if (s.icon) return { label: s.label, icon: s.icon }
      const candidate = StudioAssistant.draftIcon(
        E,
        { label: s.label, icon: s.term || s.label, artwork: !!s.term },
        plan.steps,
      )
      check(candidate?.id, 'Choose an available icon for “' + s.label + '” before animating this layout.')
      return { label: s.label, icon: candidate.id }
    })
    return { ...draft, figure: recipe({ ...plan, steps }), placement: plan.placement || draft.placement }
  }
  function prepare(E, doc, draft, q, previous) {
    const change = previous ? revision(draft, q) : null
    if (change) draft = changeDiagram(E, draft, change)
    const p = attach(E, doc, draft)
    const old = bind(previous, p.selection)
    const result = AssistantStory.prepare(
      Artboards.page(p.doc),
      p.selection,
      change ? 'Preview the steps' : q,
      old,
      true,
    )
    if (change)
      result.change =
        FigureDesign.layouts[draft.figure.layout] +
        ' · ' +
        FigureDesign.frames[draft.figure.frame || 'tint'] +
        ' · ' +
        draft.figure.palette
    const selected = new Set(p.selection)
    const commands = result.commands.map((c) => {
      check(
        !c.ids.length || (c.ids.length === selected.size && c.ids.every((id) => selected.has(id))),
        'Insert the draft before animating just some of its layers.',
      )
      return { ...c, ids: c.ids.length ? [ref] : [] }
    })
    bind({ commands, step: result.step }, p.selection)
    return { ...result, draft, commands, insert: p, edit: [...p.commands, ...commands] }
  }
  function replay(E, doc, draft, plan) {
    const p = attach(E, doc, draft)
    const pairs = bind(plan, p.selection)
    const page = AssistantStory.replay(Artboards.page(p.doc), pairs.commands)
    return { page, insert: p }
  }
  return { animated, refers, recipe, revision, prepare, replay }
})()
