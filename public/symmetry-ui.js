// A shared drawing guide for vector ink and biological or custom brushes.
// The axes never enter an export. Linked copies are normal page layers.
const SymmetryUI = (() => {
  const S = Symmetry
  let data = null,
    pivot = null,
    owner = null
  const key = () => [doc.w, doc.h, Artboards.active(doc), activeDraft].join('/')
  const levels = { single: 'Off', reflect: 'Mirror', rotate: 'Radial', both: 'Both' }
  function state() {
    const which = key()
    if (!data || owner !== which) {
      owner = which
      data = {
        mode: 'single',
        centerX: doc.w / 2,
        centerY: doc.h / 2,
        spokes: 6,
        angle: 90,
        locked: false,
        linked: true,
        show: true,
      }
      pivot = null
    }
    return data
  }
  function symmetry() {
    const s = state()
    if (s.mode === 'single') return null
    return S.settings({
      spokes: s.mode === 'reflect' ? 1 : s.spokes,
      mirror: s.mode !== 'rotate',
      angle: s.angle,
      centerX: s.centerX,
      centerY: s.centerY,
    })
  }
  const enabled = () =>
    panel === 'brushes' && ((mode === 'ink' && InkUI.drawing()) || (mode === 'strand' && !activeBrush()))
  function parameters() {
    const p = symmetry()
    return p ? { symmetry: p, linked: state().linked } : {}
  }
  const round = (v) => Math.round(v * 10) / 10
  const point = (x, y, r, degrees) => [
    x + r * Math.cos((degrees * Math.PI) / 180),
    y + r * Math.sin((degrees * Math.PI) / 180),
  ]
  function axis(p, px, extent, lock = false) {
    const { centerX: x, centerY: y, angle, spokes: n, mirror } = p
    const len = 2 * extent,
      lines = []
    const guide = (a, w, main) => {
      const [u, v] = point(x, y, len, a)
      return `<path d="M${x} ${y}L${u} ${v}" fill="none" stroke="${main ? '#7241d5' : '#917bc7'}" opacity="${main ? 0.88 : 0.6}" stroke-width="${w * px}" stroke-dasharray="${6 * px} ${5 * px}" pointer-events="none"/>`
    }
    for (let i = 0; i < n; i++) {
      if (mirror) {
        lines.push(guide(angle + (180 * i) / n, 1.3, i === 0))
        lines.push(guide(angle + 180 + (180 * i) / n, 1.3, i === 0))
      } else lines.push(guide(angle + (360 * i) / n, 1.2, i === 0))
    }
    const [u, v] = point(x, y, Math.min(96 * px, extent / 3), angle)
    const marker = (type, cx, cy, r, fill, body = '') =>
      `<g transform="translate(${cx} ${cy}) scale(${px})" ${lock ? 'pointer-events="none"' : 'data-axis="' + type + '" style="cursor:move;pointer-events:all"'}><circle r="${r}" fill="${fill}" stroke="#6946cb" stroke-width="1.7"/>${body}<title>${type === 'center' ? 'Move the symmetry center' : 'Rotate the axis · Shift for 15° steps'}</title></g>`
    return (
      '<g class="sym-axes">' +
      lines.join('') +
      marker(
        'center',
        x,
        y,
        lock ? 4 : 8,
        'white',
        lock ? '' : '<path d="M-5 0H5M0 -5V5" stroke="#6743c8" stroke-width="1.5"/>',
      ) +
      (lock ? '' : marker('angle', u, v, 6.2, '#7957d8', '<circle r="2" fill="white"/>')) +
      '</g>'
    )
  }
  function overlay() {
    if (!enabled()) return ''
    const p = symmetry(),
      s = state()
    if (!p || !s.show) return ''
    return axis(p, 1 / scale, Math.hypot(doc.w, doc.h), s.locked)
  }
  function preview(html) {
    if (!enabled()) return html
    const p = symmetry()
    if (!p) return html
    const token = 'cf-sim-' + ++shapeSerial
    return (
      '<defs><g id="' +
      token +
      '">' +
      html +
      '</g></defs>' +
      S.guide(p)
        .map((v) => '<use href="#' + token + '" transform="matrix(' + v.matrix.join(' ') + ')"/>')
        .join('')
    )
  }
  function place(v) {
    const p = symmetry()
    if (!p) return inserted(v)
    try {
      const d = { ...doc, things: [...doc.things, v] }
      S.create(d, [v], p, data.linked)
      const proposed = engine.validate(d)
      mode = 'select'
      change(() => {
        doc = proposed
        sel = [v.id]
      })
      toolbar()
      panelUI()
    } catch (error) {
      canvas()
      toast(error.message)
    }
  }
  function controls() {
    const s = state(),
      p = symmetry()
    const button = (key, label, on = false) =>
      `<button data-sm="${key}" type="button" class="${on ? 'is-on' : ''}" aria-pressed="${on}">${label}</button>`
    const modes = Object.entries(levels)
      .map(([v, label]) => button(v, label, s.mode === v))
      .join('')
    const input = (key, title, min, max, step = 0.1) =>
      `<label>${title}<input type="number" step="${step}" min="${min}" max="${max}" value="${round(s[key])}" data-sm-input="${key}" aria-label="Symmetry ${title}"></label>`
    return `<div class="sm-panel">
     <div class="sm-label">${ico('flip-horizontal-2')} Symmetry ${p ? '<span>' + S.total(p) + ' strokes</span>' : ''}</div>
     <div class="sm-mode">${modes}</div>
     ${
       !p
         ? ''
         : `<div class="sm-pair">
       ${s.mode !== 'reflect' ? input('spokes', 'Rotations', 2, 32, 1) : button('vertical', s.angle === 90 ? 'Horizontal' : 'Vertical')}
       ${input('angle', 'Axis °', -360, 360)}
       ${input('centerX', 'Center X', 0, doc.w)}
       ${input('centerY', 'Center Y', 0, doc.h)}
     </div>
     <div class="sm-actions">${button('center', 'Center')}${button('show', 'Guides', s.show)}${button('lock', s.locked ? 'Unlock' : 'Lock', s.locked)}</div>
     <label class="sm-linked"><input type="checkbox" data-sm-input="linked" ${s.linked ? 'checked' : ''}> Keep copies linked</label>
     <p>Drag the center or the violet dot. Hold Shift to rotate in 15° steps.</p>`
     }
    </div>`
  }
  function activate() {
    const s = state()
    if (s.mode === 'single') s.mode = 'reflect'
    InkUI.open('draw')
  }
  function event(e) {
    const b = e.target.closest('[data-sm]'),
      input = e.target.closest('[data-sm-input]')
    if (!e.target.closest('.sm-panel') || (!b && !input)) return
    const s = state()
    if (b && e.type === 'click') {
      e.stopImmediatePropagation()
      const k = b.dataset.sm
      if (Object.hasOwn(levels, k)) {
        s.mode = k
        if (k !== 'single' && mode !== 'ink' && mode !== 'strand') tool('strand')
      }
      if (k === 'center') {
        s.centerX = doc.w / 2
        s.centerY = doc.h / 2
      }
      if (k === 'show') s.show = !s.show
      if (k === 'vertical') s.angle = s.angle === 90 ? 0 : 90
      if (k === 'lock') s.locked = !s.locked
    } else if (input && e.type === 'change') {
      e.stopImmediatePropagation()
      const k = input.dataset.smInput
      if (input.type === 'checkbox') s[k] = input.checked
      else if (input.value && input.checkValidity()) s[k] = input.valueAsNumber
      else toast('Enter a number in range.')
    } else return
    brushPanel()
    canvas()
  }
  function move(p, kind, x, y, shift = false) {
    if (kind === 'center') {
      p.centerX = Math.min(doc.w, Math.max(0, round(x)))
      p.centerY = Math.min(doc.h, Math.max(0, round(y)))
    } else {
      const a = (Math.atan2(y - p.centerY, x - p.centerX) * 180) / Math.PI
      p.angle = shift ? Math.round(a / 15) * 15 : round(a)
    }
  }
  function control(e) {
    if (e.type === 'pointerdown') {
      const marker = e.target.closest('[data-axis]')
      if (!marker || e.button !== 0 || spaceDown || !enabled() || state().locked) return
      pivot = { which: marker.dataset.axis, id: e.pointerId, old: { ...state() } }
      stage.setPointerCapture(e.pointerId)
    }
    if (!pivot || pivot.id !== e.pointerId) return
    e.preventDefault()
    e.stopImmediatePropagation()
    if (e.type === 'pointermove') {
      move(data, pivot.which, ...pos(e), e.shiftKey)
      for (const el of document.querySelectorAll('.sm-panel input[type=number]'))
        el.value = data[el.dataset.smInput]
      canvas()
    }
    if (e.type === 'pointercancel') data = pivot.old
    if (e.type === 'pointercancel' || e.type === 'pointerup') {
      pivot = null
      brushPanel()
      canvas()
    }
  }
  for (const name of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'])
    stage.addEventListener(name, control, true)
  for (const name of ['click', 'change']) document.addEventListener(name, event, true)
  return { activate, axis, move, controls, overlay, preview, parameters, place }
})()
acts.symmetryInk = () => SymmetryUI.activate()
