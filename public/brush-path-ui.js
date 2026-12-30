// The preview is transient. Only Apply replaces layers and records history.
const BrushPathUI = (() => {
  let session = null,
    drag = null
  const actions = { cut: 'Cut', trim: 'Keep range', gap: 'Remove' }
  const active = (o) => !!session && o === session.o && panel === 'brushes' && activeBrush() === o
  function commit(options, op = 'brushEdit') {
    try {
      const result = engine.author.edit(doc, [{ op, ids: sel, options }])
      session = drag = null
      change(() => {
        doc = result.doc
        sel = result.selection
      })
      if (op === 'brushEdit' && result.selection.length > 1)
        toast('Separated into two editable pieces. Select one to reshape it.')
      return true
    } catch (error) {
      toast(error.message)
      return false
    }
  }
  function toggle(o) {
    if (!o || o.locked) return toast('Select an unlocked brush.')
    session = active(o) ? null : { o, action: 'cut', at: 0.5, to: 0.75 }
    if (session) session.at = Math.round(session.at * limits(o)) / limits(o)
    drag = null
    brushPanel()
    canvas()
  }
  function cancel() {
    if (!session) return
    session = drag = null
    brushPanel()
    canvas()
  }
  function options() {
    const { action, at, to } = session
    return { action, at, ...(action === 'cut' ? {} : { to }) }
  }
  function prefix(o, button) {
    if (!o || session?.o !== o) session = drag = null
    if (!o) return ''
    return (
      '<div class="brushSwitches bp-tools">' +
      button('scissors', 'Cut & trim', 'scissors', active(o)) +
      button(
        'handles',
        o.tangents && o.smooth ? 'Auto bends' : 'Bézier',
        'spline',
        !!o.tangents && o.smooth,
      ) +
      '</div>' +
      (active(o) ? editor(o) : '')
    )
  }
  function limits(o) {
    return o.duplex ? o.duplex.sites : 1000
  }
  function value(o, f) {
    return o.duplex
      ? Math.round(f * o.duplex.sites) + ' of ' + o.duplex.sites
      : Math.round(f * 1000) / 10 + '%'
  }
  function editor(o) {
    const { action } = session,
      n = limits(o)
    const b = (k, v) => `<button data-bp="${k}" class="${action === k ? 'active' : ''}">${v}</button>`
    const slider = (k, label) =>
      `<label class="brushRange">${label}<output>${value(o, session[k])}</output><input data-bp-slider="${k}" aria-label="${label}" type="range" min="0" max="${n}" step="1" value="${Math.round(session[k] * n)}"></label>`
    return `<section class="bp-trim">
        <div class="bp-radio">${Object.entries(actions)
          .map((k) => b(...k))
          .join('')}</div>
        ${slider('at', action === 'cut' ? 'Cut at' : 'From')}${action === 'cut' ? '' : slider('to', 'To')}
        <p>${action === 'cut' ? (o.closed ? 'Open the ring at the marker.' : 'Divide into two editable pieces.') : 'The red section will be removed.'} ${o.duplex ? 'Cuts snap between bases. ' : ''}Drag the markers on the canvas.</p>
        <div class="bp-footer">${b('cancel', 'Cancel')}<button class="primary" data-bp="apply">${action === 'cut' ? (o.closed ? 'Open ring' : 'Cut here') : action === 'trim' ? 'Keep range' : 'Remove range'}</button></div>
        </section>`
  }
  function command(o, b) {
    const action = b.dataset.bp,
      k = b.dataset.brushAction
    if (k === 'scissors') {
      toggle(o)
      return true
    }
    if (k === 'handles') {
      commit({ action: o.smooth && o.tangents ? 'auto' : 'handles' })
      return true
    }
    if (!action || !active(o)) return false
    if (action === 'apply') commit(options())
    else if (action === 'cancel') cancel()
    else if (Object.hasOwn(actions, action)) {
      if (session.action === 'cut' && action !== 'cut') {
        const n = limits(o)
        session.at = Math.round(n * 0.3) / n
        session.to = Math.round(n * 0.7) / n
      }
      session.action = action
      brushPanel()
      canvas()
    }
    return true
  }
  function sync() {
    if (!session) return
    const o = session.o
    for (const input of document.querySelectorAll('[data-bp-slider]')) {
      const f = session[input.dataset.bpSlider]
      input.value = Math.round(f * limits(o))
      input.previousElementSibling.textContent = value(o, f)
    }
    canvas()
  }
  function move(k, f) {
    const n = limits(session.o)
    const q = Math.max(0, Math.min(n, Math.round(f * n)))
    session[k] =
      (session.action === 'cut'
        ? q
        : k === 'at'
          ? Math.min(q, Math.round(session.to * n) - 1)
          : Math.max(q, Math.round(session.at * n) + 1)) / n
    sync()
  }
  function input(el) {
    const k = el.dataset.bpSlider
    if (!k || !session) return false
    move(k, el.valueAsNumber / limits(session.o))
    return true
  }
  function at(g, f) {
    const d = f * g.length
    let j = 1
    while (j < g.samples.length - 1 && g.samples[j].d < d) j++
    const a = g.samples[j - 1],
      b = g.samples[j]
    const t = (d - a.d) / (b.d - a.d || 1)
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, d }
  }
  function overlay(o, g) {
    if (!active(o)) return ''
    const keys = session.action === 'cut' ? ['at'] : ['at', 'to']
    const marks = keys.map((k) => [k, at(g, session[k])])
    const wide = Math.max(16 / scale, o.unit)
    const line = (lo, hi) => {
      if (lo >= hi) return ''
      const a = at(g, lo),
        b = at(g, hi)
      const points = [a, ...g.samples.filter((p) => p.d > a.d && p.d < b.d), b]
      return `<path d="M${points.map((v) => v.x + ' ' + v.y).join('L')}" fill="none" stroke="#cd344a" stroke-dasharray="${7 / scale} ${4 / scale}" stroke-width="${4 / scale}" pointer-events="none"/>`
    }
    const { action, at: l, to: r } = session
    const range = action === 'gap' ? line(l, r) : action === 'trim' ? line(0, l) + line(r, 1) : ''
    return (
      `<path data-bp-mark="rail" d="${g.trace}" stroke="transparent" stroke-width="${wide}" fill="none" style="cursor:crosshair;pointer-events:stroke"/>${range}` +
      marks
        .map(
          (
            [k, { x, y }],
            i,
          ) => `<g transform="translate(${x} ${y}) scale(${1 / scale})" data-bp-mark="${k}" style="cursor:grab;pointer-events:all">
        <circle r="9" stroke="white" stroke-width="2.5" fill="#732bcb"/><path stroke="white" d="M-3 -3L3 3M-3 3L3 -3" stroke-width="1.6"/>
        <g transform="translate(0 ${i ? 27 : -27})"><rect x="-32" y="-10" width="64" height="20" rx="6" fill="#33214e"/>
        <text y="4" text-anchor="middle" fill="white" font-size="11" font-family="Arial">${value(o, session[k])}</text></g></g>`,
        )
        .join('')
    )
  }
  function controls(o, g) {
    if (!o.tangents || o.smooth === false || active(o)) return ''
    return g.points
      .flatMap(([x, y], i) =>
        o.tangents[i].map(([u, v], side) => {
          if (!o.closed && (side ? i === g.points.length - 1 : i === 0)) return ''
          const a = x + u * o.w,
            b = y + v * o.h
          return `<path d="M${x} ${y}L${a} ${b}" stroke-width="${1.5 / scale}" stroke="#8856d9" pointer-events="none"/>
        <circle cx="${a}" cy="${b}" r="${4.6 / scale}" stroke="#6930c0" fill="#f3eaff" stroke-width="${1.7 / scale}" style="cursor:move" data-anchor="handle" data-index="${i}" data-side="${side}"><title>Drag to curve · Option-drag to move independently</title></circle>`
        }),
      )
      .join('')
  }
  function gesture(e) {
    if (!session || !active(session.o)) return false
    const k = e.target.closest('[data-bp-mark]')?.dataset.bpMark
    if (!drag && (!k || e.type !== 'pointerdown' || e.button !== 0 || spaceDown)) return false
    e.preventDefault()
    e.stopImmediatePropagation()
    if (e.type === 'pointerup' || e.type === 'pointercancel') {
      drag = null
      return true
    }
    const o = session.o
    const { at: f } = BrushPath.closest(o, ...BrushPath.local(o, ...pos(e)))
    if (!drag) {
      const closest =
        session.action === 'cut' || Math.abs(session.at - f) < Math.abs(session.to - f) ? 'at' : 'to'
      drag = k === 'rail' ? closest : k
      stage.setPointerCapture(e.pointerId)
      if (k !== 'rail') return true
    }
    move(drag, f)
    return true
  }
  for (const name of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'])
    stage.addEventListener(name, gesture, true)
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && session && active(session.o) && !document.querySelector('dialog[open]')) {
        e.preventDefault()
        e.stopImmediatePropagation()
        cancel()
      }
    },
    true,
  )
  return { prefix, active, toggle, commit, overlay, controls, command, input }
})()
acts.cutBrush = () => {
  if (!activeBrush()) return toast('Select one brush.')
  mode = 'select'
  openPanel('brushes')
  if (!BrushPathUI.active(activeBrush())) BrushPathUI.toggle(activeBrush())
}
