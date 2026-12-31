// Keep only a replayable plan in chat. Raster sources and generated pages
// never enter conversation history, and a proposal can't change a later edit.
const ChatStory = (() => {
  const H = AssistantStory,
    S = Storyboard
  const key = () => JSON.stringify([activeDraft, Artboards.active(doc), saveIteration])
  const ready = (m) => m?.story && !m.receipt && m.story.scope === key()
  function request(intent, previous, chosen) {
    if (intent.skill !== 'present') return null
    const prior = (chosen || previous)?.story
    const msg = chosen || previous
    if (prior && !msg.receipt && !ready(msg)) {
      if (chosen || (!intent.forced && !H.intent(intent.raw)))
        return { error: 'The figure changed. Start a fresh preview with “Reveal this figure in steps”.' }
      return { raw: intent.raw }
    }
    return { raw: intent.raw, previous: ready(msg) ? prior.plan : undefined }
  }
  function answer(task) {
    if (task.error) throw Error(task.error)
    const result = H.prepare(Artboards.page(doc), sel, task.raw, task.previous)
    const { info, step, commands } = result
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
      text: text + '\n' + result.change,
      story: { plan: { commands, step }, scope: key(), present: result.present },
    }
  }
  function source(m) {
    if (!ready(m)) throw Error('The artwork or page changed. Ask for a new preview.')
    return H.replay(Artboards.page(doc), m.story.plan.commands)
  }
  function review(m, play = false) {
    try {
      const data = source(m)
      StoryUI.open({
        steps: data.storyboard,
        step: m.story.plan.step,
        present: play,
        autoplay: play,
        applied(steps) {
          m.receipt = steps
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
      card.querySelector('button').onclick = () => sendChat('Reveal this figure in steps', 'present')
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
    function show(delta = 0) {
      try {
        const data = source(m),
          list = data.storyboard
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
          ' s hold' +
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
  return { request, answer, draw, review, ready, sync }
})()
