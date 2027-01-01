// Keep only a replayable plan in chat. Raster sources and generated pages
// never enter conversation history, and a proposal can't change a later edit.
const ChatStory = (() => {
  const H = AssistantStory,
    S = Storyboard
  const key = () => JSON.stringify([activeDraft, Artboards.active(doc), saveIteration])
  const ready = (m) => m?.story && !m.receipt && m.story.scope === key()
  function request(intent, previous, chosen, recent) {
    const prior = (chosen || previous)?.story
    const msg = chosen || previous
    const revision =
      prior?.draft && !intent.forced && !intent.catalog && DraftStory.revision(prior.draft, intent.raw)
    if (intent.skill !== 'present' && !revision) return null
    const explicit =
      /\b(?:the |my |this |current |on )*(?:page|artboard|canvas|current figure|this figure|my figure)\b/i.test(
        intent.raw,
      )
    const source = msg?.plan ? msg : /\bdraft\b/i.test(intent.raw) ? recent : null
    if (source?.plan && !source.placed && DraftStory.refers(intent.raw)) {
      return { raw: intent.raw, draft: fromMessage(source) }
    }
    if (prior?.draft && (!explicit || revision)) {
      if (!ready(msg) && !chosen)
        return { error: 'The figure changed. Use New preview to check the draft on this page.' }
      return { raw: intent.raw, draft: prior.draft, previous: ready(msg) ? prior.plan : undefined }
    }
    if (!prior?.draft && /\b(?:draft|proposed diagram)\b/i.test(intent.raw))
      return { error: 'Build a diagram first, then choose Animate draft below its preview.' }
    if (explicit && prior?.draft) return { raw: intent.raw }
    if (prior && !msg.receipt && !ready(msg)) {
      if (chosen || (!intent.forced && !H.intent(intent.raw)))
        return { error: 'The figure changed. Start a fresh preview with “Reveal this figure in steps”.' }
      return { raw: intent.raw }
    }
    return { raw: intent.raw, previous: ready(msg) ? prior.plan : undefined }
  }
  function fromMessage(m) {
    return {
      figure: DraftStory.recipe(m.plan),
      placement: clone(m.plan.placement || { mode: 'auto' }),
      index: messages.indexOf(m),
    }
  }
  function animate(m) {
    if (chatBusy || !messages.includes(m)) return
    if (chatAttachment) return toast('Remove the attachment before previewing this diagram.')
    chatRevision = messages.indexOf(m)
    sendChat('Animate this draft', 'present')
  }
  function answer(task) {
    if (task.error) throw Error(task.error)
    const result = task.draft
      ? DraftStory.prepare(engine, doc, task.draft, task.raw, task.previous)
      : H.prepare(Artboards.page(doc), sel, task.raw, task.previous)
    const { info, step, commands } = result
    const draft = result.draft
    const text =
      info.steps.length +
      (info.steps.length === 1 ? ' step' : ' steps') +
      ' · ' +
      +(info.durationMs / 1000).toFixed(2) +
      ' s'
    return {
      skill: 'present',
      source: 'On this device',
      localOnly: true,
      text:
        text +
        '\n' +
        result.change +
        (result.insert ? ' · ' + draft.figure.name + '\n' + result.insert.info.note : ''),
      story: {
        plan: { commands, step },
        scope: key(),
        present: result.present,
        ...(draft ? { draft } : {}),
      },
    }
  }
  function source(m) {
    if (!ready(m)) throw Error('The artwork or page changed. Ask for a new preview.')
    if (m.story.draft) return DraftStory.replay(engine, doc, m.story.draft, m.story.plan)
    return { page: H.replay(Artboards.page(doc), m.story.plan.commands) }
  }
  function review(m, play = false) {
    try {
      const { page, insert } = source(m)
      StoryUI.open({
        steps: page.storyboard,
        insert,
        step: m.story.plan.step,
        present: play,
        autoplay: play,
        applied(steps) {
          if (insert) {
            if (insert.info.mode === 'board') fit()
            const parent = messages[m.story.draft.index]
            if (
              parent?.plan &&
              !parent.plan.unmatched?.length &&
              JSON.stringify(DraftStory.recipe(parent.plan)) === JSON.stringify(m.story.draft.figure)
            )
              parent.placed = true
          }
          m.receipt = insert
            ? 'Inserted the draft with ' + steps.length + ' steps. Undo removes both.'
            : steps
              ? steps.length +
                (steps.length === 1 ? ' step' : ' steps') +
                ' applied. Undo restores the previous version.'
              : 'Steps cleared.'
          delete m.story
          refreshChat()
        },
      })
    } catch (error) {
      toast(error.message)
    }
  }
  const cards = new WeakMap()
  function sync() {
    for (const m of messages) {
      const el = cards.get(m)
      if (!m.story || !el?.isConnected || !el.querySelector('img') || ready(m)) continue
      const bubble = el.parentElement
      el.remove()
      draw(bubble, m)
    }
  }
  function draw(bubble, m) {
    const card = document.createElement('div')
    card.className = 'cs-story'
    bubble.append(card)
    cards.set(m, card)
    if (!ready(m)) {
      card.innerHTML = '<small>The page has changed.</small><button class="border">New preview</button>'
      card.querySelector('button').onclick = () =>
        m.story.draft ? animate(m) : sendChat('Reveal this figure in steps', 'present')
      return
    }
    const plan = m.story.plan
    card.innerHTML =
      '<div class="cs-view"><img alt=""></div>' +
      '<div class="cs-controls"><button data-cs="prev" title="Previous step" aria-label="Previous step">' +
      ico('chevron-left') +
      '</button><output aria-live="polite"></output><button data-cs="next" title="Next step" aria-label="Next step">' +
      ico('chevron-right') +
      '</button></div>' +
      '<small></small><div class="cs-run"><button data-cs="play" class="border" title="Play in full screen">' +
      ico('presentation') +
      'Play</button><button data-cs="review" class="primary">Review steps</button></div>'
    const btn = (k) => card.querySelector('[data-cs="' + k + '"]')
    let drawNumber = 0
    async function show(delta = 0) {
      const current = ++drawNumber
      try {
        const { page: data, insert } = source(m),
          list = data.storyboard
        if (insert) {
          await loadDoc(data)
          if (current !== drawNumber || !card.isConnected || !ready(m)) return
        }
        plan.step = Math.min(list.length, Math.max(1, plan.step + delta))
        const j = plan.step - 1,
          s = list[j]
        const img = card.querySelector('img')
        const view = card.querySelector('.cs-view')
        view.style.aspectRatio = data.w + ' / ' + data.h
        const url = URL.createObjectURL(
          new Blob([svgDoc(S.frame(data, j))], { type: 'image/svg+xml;charset=utf-8' }),
        )
        const next = new Image()
        next.alt = 'Step ' + plan.step + ' · ' + s.name
        next.onload = next.onerror = () => URL.revokeObjectURL(url)
        next.src = url
        img.replaceWith(next)
        const out = card.querySelector('output')
        out.textContent = plan.step + ' / ' + list.length + ' · ' + s.name
        out.title = out.textContent
        btn('prev').disabled = !j
        btn('next').disabled = plan.step === list.length
        card.querySelector('small').textContent =
          +(s.holdMs / 1000).toFixed(3) +
          (s.turntable ? ' s · ' + s.turntable.frames + ' 3D frames' : ' s hold') +
          (j
            ? ' · ' +
              (s.transition === 'cut' || !s.transitionMs
                ? 'cut'
                : s.transition + ' ' + s.transitionMs + ' ms')
            : ' · opening step')
      } catch (error) {
        card.textContent = error.message
      }
    }
    btn('prev').onclick = () => show(-1)
    btn('next').onclick = () => show(1)
    btn('play').onclick = () => review(m, true)
    btn('review').onclick = () => review(m)
    show()
  }
  return { request, answer, draw, review, ready, sync, animate, fromMessage }
})()
