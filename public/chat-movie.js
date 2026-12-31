// Pixels and rendered pages live only in the current on-device preview.
// Never put them, or data extracted from them, into a provider conversation.
const ChatMovie = (() => {
  const A = AssistantMovie
  const cache = new WeakMap(),
    cards = new WeakMap()
  const scope = () => JSON.stringify([activeDraft, Artboards.active(doc), saveIteration])
  const ready = (m) => m?.movie && m.movie.scope === scope() && messages.includes(m) && cache.has(m)
  const stale = 'The page changed. Ask to play the image again to use the current figure.'
  function request(raw, last, skill) {
    if (skill && skill !== 'present') return null
    if (!A.intent(raw, !!last?.movie)) return null
    const prior = ready(last) ? last : null
    if (!prior && !A.intent(raw)) return { error: stale }
    return { raw, prior }
  }
  async function answer(task, signal) {
    if (task.error) throw Error(task.error)
    const key = scope(),
      page = doc
    const previous = task.prior?.movie.plan
    const old = cache.get(task.prior)
    const reuse = async (image, cfg, read) => {
      const clip = old?.page.things.find((o) => o.id === image.id)?.imageLab?.movie
      if (clip && JSON.stringify(FigureMovie.settings(clip.config)) === JSON.stringify(cfg)) return clip
      return FigureMovie.render(image.imageLab, cfg, read)
    }
    const { plan, result, text } = await A.prepare(
      page,
      previous ? [] : sel,
      task.raw,
      previous,
      (p) => LabUI.request('image', p, signal),
      reuse,
    )
    if (signal.aborted) return
    if (scope() !== key || doc !== page) throw Error(stale)
    const m = {
      skill: 'present',
      source: 'On this device',
      localOnly: true,
      text,
      movie: { scope: key, plan, at: Math.floor((result.step.movie.count - 1) / 2) },
    }
    cache.set(m, result)
    return m
  }
  function forget(m) {
    cache.delete(m)
    cards.delete(m)
    delete m.movie
  }
  function review(m) {
    if (!ready(m)) return toast(stale)
    const { plan, at } = m.movie
    MovieUI.open({
      proposal: cache.get(m),
      at,
      step: plan.step,
      fps: plan.fps,
      selection: plan.images,
      alive: () => ready(m),
      apply(result) {
        if (!ready(m)) throw Error(stale)
        LabUI.accept(result.page, result.step?.movie.images || plan.images)
        m.receipt = result.step
          ? 'Step ' +
            (result.index + 1) +
            ' saved with ' +
            result.step.movie.count +
            ' frames. Undo restores the previous figure.'
          : 'Stored frames removed. The original image stays editable.'
        forget(m)
        refreshChat()
      },
    })
  }
  function draw(bubble, m) {
    const card = document.createElement('div')
    card.className = 'cs-story cs-movie'
    bubble.append(card)
    cards.set(m, card)
    if (!ready(m)) {
      cache.delete(m)
      card.innerHTML =
        '<small>This preview is out of date.</small><button class="border">New preview</button>'
      card.querySelector('button').onclick = () => sendChat('Play this image stack', 'present')
      return
    }
    const { page, step, index, clips } = cache.get(m)
    card.innerHTML =
      '<div class="cs-view"><img alt=""></div>' +
      '<div class="cs-controls"><button data-cm="prev" title="Previous frame" aria-label="Previous frame">' +
      ico('chevron-left') +
      '</button>' +
      '<input type="range" min="1" step="1" aria-label="Preview image frame"><button data-cm="next" title="Next frame" aria-label="Next frame">' +
      ico('chevron-right') +
      '</button></div>' +
      '<output></output><div class="cs-run"><button class="primary" data-cm="review">' +
      ico('film') +
      'Review playback</button></div>'
    const btn = (k) => card.querySelector('[data-cm="' + k + '"]')
    const slider = card.querySelector('input')
    slider.max = step.movie.count
    const view = card.querySelector('.cs-view')
    view.style.aspectRatio = page.w + ' / ' + page.h
    function show(n) {
      if (!ready(m)) return sync()
      const v = step.movie,
        at = (m.movie.at = Math.max(0, Math.min(v.count - 1, n)))
      const idx = (v.startFrame ?? 1) - 1 + (v.reverse ? v.count - 1 - at : at)
      const title = 'Frame ' + (at + 1) + ' / ' + v.count + ' · ' + clips[0].labels[idx]
      slider.value = at + 1
      slider.setAttribute('aria-valuetext', title)
      card.querySelector('output').textContent = title
      btn('prev').disabled = !at
      btn('next').disabled = at === v.count - 1
      const next = new Image()
      next.alt = title
      try {
        const svg = svgDoc(Storyboard.frame(page, index, 1, at))
        const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
        next.onload = next.onerror = () => URL.revokeObjectURL(url)
        next.src = url
        view.replaceChildren(next)
      } catch (error) {
        view.textContent = error.message
      }
    }
    slider.oninput = () => show(+slider.value - 1)
    btn('prev').onclick = () => show(m.movie.at - 1)
    btn('next').onclick = () => show(m.movie.at + 1)
    btn('review').onclick = () => review(m)
    show(m.movie.at)
  }
  function sync() {
    for (const m of messages) {
      if (!m.movie || ready(m)) continue
      cache.delete(m)
      const el = cards.get(m)
      if (!el?.isConnected || !el.querySelector('img')) continue
      const bubble = el.parentElement
      el.remove()
      draw(bubble, m)
    }
  }
  return { request, answer, draw, sync, forget, ready }
})()
