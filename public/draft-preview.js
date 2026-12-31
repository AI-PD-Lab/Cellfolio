// Preview is built from the same editable results we will insert. Keep
// imported artwork inside image elements in this non-editable surface.
const DraftPreview = (() => {
  let next,
    lock,
    mark = 0,
    settings,
    alone
  const markup = () =>
    '<div class="buildPreview">' +
    '<div class="dp-controls"><label>Placement<select id="dpMode">' +
    Object.entries(DraftPlacement.modes)
      .map(([v, s]) => '<option value="' + v + '">' + s + '</option>')
      .join('') +
    '</select></label>' +
    '<button id="dpFocus" type="button" class="border" aria-pressed="false">Draft only</button></div>' +
    '<div id="dpStage"><div id="diagram"></div></div>' +
    '<div id="dpWidth"><label for="dpSize">Width</label><input id="dpSize" type="range" min="1"><output id="dpPixels" for="dpSize"></output></div>' +
    '<div id="dpStatus" role="status"></div><div id="finder" hidden></div></div>'
  const get = () => {
    if (!next || !lock || doc !== lock.doc || activeDraft !== lock.key || saveIteration !== lock.revision)
      throw Error('The preview needs refreshing. Check your placement.')
    return next
  }
  const pos = (b) => ({ mode: 'custom', x: b.x + b.w / 2, y: b.y + b.h / 2, width: b.w })
  function begin(preferred) {
    settings = preferred ? { ...preferred } : { mode: 'auto' }
    alone = false
    const mode = $('#dpMode')
    mode.value = settings.mode
    const visible = doc.things.filter((o) => !o.hidden)
    for (const o of mode.options) {
      if (o.value === 'right' || o.value === 'below') o.disabled = !visible.length || !!doc.panelLayout
      if (o.value === 'board') o.disabled = Artboards.records(doc).length >= 64
    }
    function clear() {
      if (mode.isConnected || !$('#dpMode')) {
        mark++
        next = lock = null
      }
    }
    dialog.addEventListener('close', clear, { once: true })
    mode.onchange = () => {
      alone = false
      settings =
        mode.value === 'custom' && next && !['right', 'below', 'board'].includes(next.info.mode)
          ? pos(next.info.box)
          : { mode: mode.value }
      previewDraft()
    }
    $('#dpFocus').onclick = () => {
      alone = !alone
      previewDraft()
    }
    $('#dpSize').oninput = (e) => {
      if (!next && settings.mode !== 'custom') return
      if (settings.mode !== 'custom') settings = pos(next.info.box)
      settings.width = +e.target.value
      mode.value = 'custom'
      previewDraft()
    }
  }
  function interactions(target, frame, group, b) {
    const { w, h } = doc
    const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value))
    let start = null,
      at
    const move = (dx, dy) => {
      dx = clamp(dx, -b.x, w - b.x - b.w)
      dy = clamp(dy, -b.y, h - b.y - b.h)
      at = { ...pos(b), x: b.x + b.w / 2 + dx, y: b.y + b.h / 2 + dy }
      group.setAttribute('transform', 'translate(' + dx + ' ' + dy + ')')
      frame.style.left = ((b.x + dx) * 100) / w + '%'
      frame.style.top = ((b.y + dy) * 100) / h + '%'
    }
    const finish = () => {
      if (!at) return
      const restore = document.activeElement === frame
      settings = at
      $('#dpMode').value = 'custom'
      previewDraft().then(() => {
        if (restore) $('#dpHandle')?.focus({ preventScroll: true })
      })
    }
    frame.onpointerdown = (e) => {
      if (e.button !== 0 || start) return
      e.preventDefault()
      frame.focus({ preventScroll: true })
      start = { x: e.clientX, y: e.clientY, id: e.pointerId }
      at = null
      frame.setPointerCapture(e.pointerId)
    }
    frame.onpointermove = (e) => {
      if (e.pointerId !== start?.id) return
      const area = target.getBoundingClientRect()
      move(((e.clientX - start.x) * w) / area.width, ((e.clientY - start.y) * h) / area.height)
    }
    frame.onpointerup = (e) => {
      if (e.pointerId !== start?.id) return
      start = null
      finish()
    }
    frame.onpointercancel = () => {
      start = null
      move(0, 0)
    }
    frame.onkeydown = (e) => {
      const delta = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key]
      if (!delta) return
      e.preventDefault()
      e.stopPropagation()
      move(...delta.map((v) => v * (e.shiftKey ? 10 : 1)))
      finish()
    }
  }
  function draw(target, review, view, enabled) {
    const { w, h } = view
    const ids = new Set(review?.selection)
    const b = review?.info.box
    const layer = (things, transparent = false) => {
      const image = document.createElementNS('http://www.w3.org/2000/svg', 'image')
      image.setAttribute('width', w)
      image.setAttribute('height', h)
      const xml = svgDoc({ ...view, things }, false, transparent)
      image.setAttribute('href', 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml))
      return image
    }
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h)
    svg.setAttribute('role', 'img')
    svg.setAttribute('aria-label', alone ? 'Preview of draft' : 'Preview after placement')
    target.style.setProperty('--dp-ratio', w / h)
    target.replaceChildren(svg)
    if (!enabled) {
      svg.append(layer(view.things))
      return
    }
    const fg = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    fg.append(
      layer(
        view.things.filter((o) => ids.has(o.id)),
        true,
      ),
    )
    svg.append(layer(view.things.filter((o) => !ids.has(o.id))), fg)
    const control = document.createElement('button')
    control.id = 'dpHandle'
    control.type = 'button'
    control.title = 'Drag to move the diagram. Use arrow keys for small adjustments.'
    control.setAttribute('aria-label', 'Position draft with arrow keys')
    Object.assign(control.style, {
      left: (b.x * 100) / w + '%',
      top: (b.y * 100) / h + '%',
      width: (b.w * 100) / w + '%',
      height: (b.h * 100) / h + '%',
    })
    target.append(control)
    interactions(target, control, fg, b)
  }
  async function render(figure) {
    const token = ++mark
    const target = $('#diagram'),
      place = $('#placeDraft'),
      open = $('#dialog button.primary')
    if (!target || !place || !target.isConnected) return
    const status = $('#dpStatus')
    const page = doc
    const current = { doc, key: activeDraft, revision: saveIteration }
    next = lock = null
    place.disabled = open.disabled = true
    const focus = $('#dpFocus')
    focus.setAttribute('aria-pressed', String(alone))
    focus.textContent = alone ? 'Show page' : 'Draft only'
    $('#dpWidth').hidden = alone
    place.textContent = 'Insert in this figure'
    status.classList.remove('warn')
    const valid = () =>
      token === mark &&
      target.isConnected &&
      dialog.open &&
      current.doc === doc &&
      current.key === activeDraft
    try {
      if (figure.steps.some((s) => !s.icon)) throw Error('Choose an icon for each question mark.')
      if (figure.steps.some((s) => !s.label.trim()) || !figure.name.trim())
        throw Error('Enter a title and all labels.')
      const artwork = engine.compose(figure)
      await loadDoc(artwork)
      if (!valid()) return
      open.disabled = false
      $$('#steps img').forEach((el, i) => {
        if (figure.steps[i] && art[figure.steps[i].icon]) el.src = art[figure.steps[i].icon]
      })
      const review = DraftPlacement.plan(engine, page, figure, settings)
      const board = review.info.mode === 'board'
      const enabled = !alone && !board && !['right', 'below'].includes(review.info.mode)
      const view = alone ? artwork : review.doc
      if (!alone) await loadDoc(view)
      if (!valid()) return
      draw(target, review, view, enabled)
      const b = review.info.box
      $('#dpWidth').hidden = !enabled
      const size = $('#dpSize')
      size.min = Math.max(2, Math.round(Math.min(page.w * 0.12, b.w * 0.75)))
      size.max = Math.max(+size.min, Math.floor(Math.min(page.w * 0.96, (page.h * 0.96 * b.w) / b.h)))
      size.value = Math.round(b.w)
      $('#dpPixels').textContent = Math.round(b.w) + ' px'
      if (board) place.textContent = 'Add artboard'
      status.textContent = alone
        ? 'Open in new tab uses this standalone layout.'
        : review.info.note +
          (review.info.smallText
            ? ' Small labels at this size.'
            : enabled
              ? ' Drag the outline to adjust.'
              : '')
      status.classList.toggle('warn', !alone && (review.info.overlap || review.info.smallText))
      lock = current
      next = review
      place.disabled = alone
    } catch (error) {
      if (!valid()) return
      target.replaceChildren()
      $('#dpWidth').hidden = true
      status.classList.add('warn')
      status.textContent = error.message
    }
  }
  const states = new WeakMap()
  function chat(bubble, preview, m) {
    const box = document.createElement('div')
    box.className = 'dp-chat'
    DraftDesigns.strip(bubble, m, () => (m.plan.placement ? renderPage() : standalone()))
    bubble.append(box)
    const display = document.createElement('button')
    display.type = 'button'
    display.className = 'border chatTool dp-show'
    display.textContent = 'Show on page'
    display.onclick = () => {
      m.plan.placement = { mode: 'auto' }
      renderPage()
    }
    const state = { box, display, token: 0 }
    states.set(m, state)
    const standalone = () => {
      ++state.token
      delete m.plan.placement
      state.view = null
      box.replaceChildren(display)
      preview.alt = 'Draft of ' + m.plan.name
      renderChatDraft(preview, m.plan)
    }
    function renderPage() {
      const token = ++state.token
      const page = doc,
        key = activeDraft,
        revision = saveIteration,
        branch = past.at(-1)
      const line = document.createElement('small')
      line.className = 'cd-order'
      const label = document.createElement('label')
      label.textContent = 'On this page'
      const select = document.createElement('select')
      select.setAttribute('aria-label', 'Place diagram')
      select.add(new Option('Draft only', ''))
      const visible = page.things.some((o) => !o.hidden)
      for (const [key, name] of Object.entries(DraftPlacement.modes)) {
        if (key === 'custom' || (!visible && ['right', 'below'].includes(key))) continue
        select.add(new Option(name, key))
      }
      select.value = m.plan.placement.mode
      label.append(select)
      select.onchange = () => {
        if (!select.value) return standalone()
        m.plan.placement = { mode: select.value }
        renderPage()
      }
      const apply = document.createElement('button')
      apply.type = 'button'
      apply.className = 'primary dp-insert'
      apply.disabled = true
      apply.textContent = 'Loading preview…'
      chatRendering.delete(preview)
      preview.removeAttribute('src')
      preview.alt = 'Preview of ' + m.plan.name + ' on the current page'
      box.replaceChildren(label, line, apply)
      const current = () => token === state.token && box.isConnected && messages.includes(m)
      const stable = () =>
        activeDraft === key && doc === page && saveIteration === revision && past.at(-1) === branch
      const stale = () => {
        if (!current()) return
        state.view = null
        line.textContent = 'The page changed. Refresh the placement to check it.'
        apply.disabled = false
        apply.textContent = 'Refresh preview'
        apply.onclick = renderPage
      }
      state.view = { stable, stale }
      ;(async () => {
        try {
          const data = DraftPlacement.plan(engine, page, m.plan, m.plan.placement)
          await loadDoc(data.doc)
          if (!current()) return
          if (!stable()) return stale()
          preview.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgDoc(data.doc))
          await preview.decode()
          if (!current()) return
          if (!stable()) return stale()
          line.classList.toggle('cd-warn', data.info.overlap || data.info.smallText)
          line.textContent = data.info.note + (data.info.smallText ? ' Small labels at this size.' : '')
          apply.disabled = false
          const board = data.info.mode === 'board'
          apply.textContent = board ? 'Add artboard' : 'Insert diagram'
          apply.onclick = () => {
            if (!stable()) return stale()
            if (!current() || chatBusy || m.placed || drag || dialog.open || !home.hidden || $('#lab').open)
              return
            state.view = null
            change(() => {
              doc = data.doc
              sel = data.selection.slice()
            })
            if (board) fit()
            m.placed = true
            chatRevision = -1
            messages.push({
              text: board
                ? 'Inserted on a new artboard as an editable group.'
                : 'Inserted as an editable group. Undo restores the previous page.',
            })
            refreshChat()
          }
        } catch (error) {
          if (!current()) return
          state.view = null
          line.classList.add('cd-warn')
          line.textContent = error.message
          apply.textContent = 'Choose another placement'
          renderChatDraft(preview, m.plan)
        }
      })()
    }
    if (m.plan.placement && m === messages.at(-1)) renderPage()
    else {
      renderChatDraft(preview, m.plan)
      box.replaceChildren(display)
    }
  }
  function sync() {
    for (const m of messages) {
      const state = states.get(m)
      if (state?.box.isConnected && state.view && !state.view.stable()) state.view.stale()
    }
  }
  return { markup, begin, get, render, chat, sync }
})()
