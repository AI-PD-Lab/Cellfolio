// Edit masks in a private preview. Save the mask stack and any movement
// of its source layers together, or dismiss to leave the page untouched.
const ClipUI = (() => {
  const C = LayerClips
  const caption = (o) => layerCaption(o).slice(0, 55)
  const pick = (k, label, options, active) =>
    '<label>' +
    label +
    '<select data-lc="' +
    k +
    '">' +
    Object.entries(options)
      .map(
        ([v, n]) =>
          '<option value="' + esc(v) + '"' + (v === active ? ' selected' : '') + '>' + esc(n) + '</option>',
      )
      .join('') +
    '</select></label>'
  const toggle = (k, label, y) =>
    '<label class="saveLook"><input type="checkbox" data-lc="' +
    k +
    '" ' +
    (y ? 'checked' : '') +
    '>' +
    label +
    '</label>'
  const button = (k, icon, label, disabled = false, show = false) =>
    '<button type="button" data-lc-cmd="' +
    k +
    '" title="' +
    esc(label) +
    '" aria-label="' +
    esc(label) +
    '" ' +
    (disabled ? 'disabled' : '') +
    '>' +
    ico(icon) +
    (show ? label : '') +
    '</button>'
  const slider = (k, label, n, max, unit) =>
    '<label class="lcAdjust"><span>' +
    label +
    '</span><input aria-label="' +
    label +
    '" type="range" min="0" max="' +
    max +
    '" step="1" value="' +
    n +
    '" data-lc="' +
    k +
    '"><output>' +
    n +
    unit +
    '</output></label>'
  const message = (e) => e.message.replace(/^Command \d+ · \w+ · /, '')
  function commit(commands) {
    const result = engine.author.edit(doc, commands)
    change(() => {
      doc = result.doc
      sel = result.selection
    })
  }
  function quick(targets, src) {
    try {
      commit([{ op: 'clip', ids: targets.map((o) => o.id), options: { action: 'add', source: src.id } }])
      toast('Masked by ' + caption(src) + '. Open Live masks in Layers to adjust.')
    } catch (e) {
      toast(message(e))
    }
  }
  function remove(targets) {
    try {
      commit([{ op: 'clip', ids: targets.map((o) => o.id), options: { action: 'clear' } }])
    } catch (e) {
      toast(message(e))
    }
  }
  function open(selected = current(), from = null, existing = false) {
    if (!selected.length) return toast('Select the artwork to mask.')
    const { layers, users } = C.index(doc.things)
    let src = from,
      targets = selected
    if (!src && !existing && targets.length > 1 && !targets.every((o) => o.clips)) {
      src = targets.filter(C.sourceOK).at(-1)
      if (!src) return toast('Choose a shape, picture or text layer as the mask.')
      targets = targets.filter((o) => o !== src)
    } else if (!src && !existing && targets.length === 1 && !targets[0].clips && users.has(targets[0].id)) {
      src = targets[0]
      targets = users.get(src.id)
      existing = true
    }
    const ids = targets.map((o) => o.id)
    if (!ids.length || targets.some((o) => o.locked)) return toast('Select unlocked layers to mask.')
    const available = doc.things.filter((o) => !ids.includes(o.id) && C.sourceOK(o)).reverse()
    if (!available.length) return toast('Add a second layer to use as a mask.')
    const same = targets.every(
      (o) => JSON.stringify(o.clips || []) === JSON.stringify(targets[0].clips || []),
    )
    const offset = new Map()
    const base = () => (same ? [] : targets.map((o) => o.clips || []))
    const limit = 8 - (same ? 0 : Math.max(...base().map((list) => list.length)))
    const inherited = same ? clone(targets[0].clips || []) : []
    const make = (o) => ({
      ...C.defaults,
      mode: C.isShape(o) ? 'shape' : 'alpha',
      source: o.id,
      stencil: !o.locked,
    })
    const stack = inherited
    if (!same && existing) {
      const acceptable = targets.filter((o) => o.clips?.some((m) => m.source === src?.id))
      if (acceptable.length) return open([acceptable[0]], src, true)
    }
    if (!limit) return toast('Release a mask on the selected layers first.')
    if ((!existing && src) || !stack.length) {
      if (stack.length >= limit) return toast('Use up to eight live masks on a layer.')
      const source = src || available.find((o) => C.isShape(o) && !o.hidden) || available[0]
      stack.push(make(source))
    }
    let at = Math.max(0, src && existing ? stack.findIndex((m) => m.source === src.id) : stack.length - 1)
    let view = 'focus',
      clean = false,
      pointer = null,
      raf = 0
    const plan = () => {
      const used = new Set(stack.map((m) => m.source))
      const commands = []
      for (const [id, p] of offset)
        if (used.has(id) && (p.dx || p.dy)) commands.push({ op: 'move', ids: [id], options: p })
      if (same) commands.push({ op: 'clip', ids, options: { action: 'set', clips: stack } })
      else
        for (const m of stack) {
          const { source, ...values } = m
          commands.push({ op: 'clip', ids, options: { action: 'add', source, values } })
        }
      return commands
    }
    const label = targets.length === 1 ? caption(targets[0]) : targets.length + ' layers'
    modal(
      'Live masks',
      '<div class="modelStudio lcEditor"><section class="lcLeft"><div class="lcRow"><strong>' +
        esc(label) +
        '</strong><div>' +
        button('focus', 'focus', 'Fit artwork') +
        button('page', 'scan', 'Show artboard') +
        button('before', 'eye', 'Show without masks') +
        '</div></div><div id="lcCanvas"></div><div class="lcFoot"><span id="lcTip"></span>' +
        button('reset', 'rotate-ccw', 'Reset position') +
        '</div><p id="lcError" role="alert"></p></section>' +
        '<section class="lcRight"><div id="lcControls"></div></section></div>',
      'Apply masks',
    )
    const root = $('#dialog .lcEditor'),
      form = root.closest('form'),
      submit = form.querySelector('button.primary')
    const controls = $('#lcControls'),
      canvas = $('#lcCanvas'),
      tip = $('#lcTip'),
      error = $('#lcError')
    const currentMask = () => stack[at]
    const currentSource = () => layers.get(currentMask()?.source)
    const find = (k) => root.querySelector('[data-lc-cmd="' + k + '"]')
    function render() {
      const m = currentMask(),
        s = currentSource()
      const choices = available.map((o) => [
        o.id,
        caption(o) + '  ·  #' + (doc.things.indexOf(o) + 1) + (o.hidden ? '  (hidden)' : ''),
      ])
      const modes =
        s && C.isShape(s)
          ? C.modes
          : Object.fromEntries(Object.entries(C.modes).filter(([k]) => k !== 'shape'))
      const used = users.get(s?.id) || []
      controls.innerHTML =
        '<div class="lcRow"><b>' +
        (same ? 'Mask stack' : 'Add to each layer') +
        '</b>' +
        button('add', 'plus', 'Add mask', stack.length >= limit, true) +
        '</div>' +
        (!same ? '<p class="sub">Existing masks on each layer will be kept.</p>' : '') +
        '<div class="lcList">' +
        stack
          .map(
            (v, i) =>
              '<div class="lcItem' +
              (at === i ? ' active' : '') +
              '">' +
              '<button type="button" data-lc-cmd="pick:' +
              i +
              '" aria-pressed="' +
              (at === i) +
              '"><span>' +
              (i + 1) +
              '</span><strong>' +
              esc(caption(layers.get(v.source))) +
              '</strong><small>' +
              esc(i ? C.operations[v.op] : C.modes[v.mode]) +
              '</small></button>' +
              button(
                'toggle:' + i,
                v.disabled ? 'eye-off' : 'eye',
                v.disabled ? 'Enable mask' : 'Bypass mask',
              ) +
              button('delete:' + i, 'x', 'Remove this mask') +
              '</div>',
          )
          .join('') +
        '</div>' +
        (m
          ? '<div class="lcRow lcOrder"><b>Mask ' +
            (at + 1) +
            '</b><div>' +
            button('up', 'arrow-up', 'Earlier in order', at === 0) +
            button('down', 'arrow-down', 'Later in order', at === stack.length - 1) +
            '</div></div>' +
            pick('source', 'Source layer', Object.fromEntries(choices), m.source) +
            '<div class="lcPair">' +
            pick('mode', 'Read', modes, m.mode) +
            pick(
              'op',
              'Combine',
              at ? C.operations : { intersect: 'Reveal', add: 'Reveal (add)', subtract: 'Subtract' },
              m.op,
            ) +
            '</div>' +
            slider('strength', 'Strength', Math.round(m.strength * 100), 100, '%') +
            slider('feather', 'Feather', m.feather, 100, ' px') +
            '<div class="lcChecks">' +
            toggle('invert', 'Invert mask', m.invert) +
            toggle('stencil', 'Mask only', m.stencil) +
            '</div>' +
            '<p class="sub">' +
            (s.hidden
              ? 'This layer is hidden. Show it in Layers to enable the mask.'
              : m.disabled
                ? 'This mask is bypassed. Use the eye to turn it on.'
                : m.stencil
                  ? 'The source stays editable in Layers and is hidden in the figure.'
                  : used.some(
                        (o) => !ids.includes(o.id) && o.clips?.some((v) => v.source === s.id && v.stencil),
                      )
                    ? 'Another layer still uses this source as a mask only.'
                    : 'The source also appears on the page.') +
            (used.some((o) => !ids.includes(o.id)) ? ' Moving this source affects other layers too.' : '') +
            '</p>'
          : '<p class="sub">All live masks will be released. You can also add a new mask.</p>')
      icons()
      update()
    }
    function preview() {
      if (!root.isConnected) return
      const next = new Set(stack.map((m) => m.source))
      const s = currentSource()
      try {
        const rows = doc.things.map((o) => {
          const p = next.has(o.id) && offset.get(o.id)
          return { ...o, ...(p ? { x: o.x + p.dx, y: o.y + p.dy } : {}) }
        })
        const targets = rows.filter((o) => ids.includes(o.id))
        for (const target of targets) {
          if (view === 'before') delete target.clips
          else if (stack.length) target.clips = C.validate([...(same ? [] : target.clips || []), ...stack])
          else if (same) delete target.clips
        }
        C.checkPage(rows)
        if (
          s?.locked &&
          currentMask().stencil &&
          !users.get(s.id)?.some((o) => o.clips.some((m) => m.source === s.id && m.stencil))
        )
          throw Error('Unlock that source first or turn off Mask only.')
        const b = geo.box(targets)
        const pad = Math.max(24, Math.max(b.w, b.h) * 0.14)
        const box =
          view === 'page' ? [0, 0, doc.w, doc.h] : [b.x - pad, b.y - pad, b.w + pad * 2, b.h + pad * 2]
        let objects = Insets.bind(rows)
        if (view === 'before') objects = objects.filter((o) => ids.includes(o.id))
        const body = objects.map((o) => svgThing(o, false)).join('')
        const src = s && rows.find((o) => o.id === s.id)
        const outline =
          src && view !== 'before'
            ? '<rect x="' +
              src.x +
              '" y="' +
              src.y +
              '" width="' +
              src.w +
              '" height="' +
              src.h +
              '" fill="none" stroke="#6747db" stroke-width="1.25" stroke-dasharray="5 3" vector-effect="non-scaling-stroke" transform="rotate(' +
              (src.rot || 0) +
              ' ' +
              (src.x + src.w / 2) +
              ' ' +
              (src.y + src.h / 2) +
              ')"/>'
            : ''
        canvas.innerHTML =
          '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' +
          box.join(' ') +
          '">' +
          (doc.paper
            ? '<rect width="' + doc.w + '" height="' + doc.h + '" fill="' + doc.paper + '"/>'
            : '') +
          body +
          outline +
          '</svg>'
        const p = offset.get(s?.id)
        tip.textContent =
          view === 'before'
            ? 'Artwork without its live masks'
            : !s
              ? 'Unmasked'
              : s.locked
                ? 'Unlock this layer to move it.'
                : p
                  ? 'Offset  ' + Math.round(p.dx) + ', ' + Math.round(p.dy) + ' px'
                  : 'Drag in this preview to move the mask.'
        find('reset').disabled = !p
        for (const k of ['page', 'focus', 'before'])
          find(k).setAttribute('aria-pressed', String(k === view))
        canvas.classList.toggle('movable', !!s && !s.locked && view !== 'before')
        error.textContent = ''
        submit.disabled = !stack.length && !same
        clean = true
      } catch (e) {
        error.textContent = message(e)
        submit.disabled = true
      }
    }
    function update() {
      clean = false
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(preview)
    }
    controls.oninput = (e) => {
      const el = e.target,
        k = el.dataset.lc,
        m = currentMask()
      if (!m || !k) return
      if (el.type === 'range') {
        m[k] = +el.value / (k === 'strength' ? 100 : 1)
        el.nextElementSibling.textContent = el.value + (k === 'strength' ? '%' : ' px')
        update()
        return
      }
      m[k] = el.type === 'checkbox' ? el.checked : el.value
      if (k === 'source') {
        const s = currentSource()
        if (!C.isShape(s) && m.mode === 'shape') m.mode = 'alpha'
        if (s.locked) m.stencil = false
      }
      render()
    }
    root.onclick = (e) => {
      const key = e.target.closest('button')?.dataset.lcCmd
      if (!key) return
      const [k, i] = key.split(':')
      if (['focus', 'before', 'page'].includes(k)) {
        view = k
        update()
        return
      }
      if (k === 'pick') at = +i
      if (k === 'toggle') stack[+i].disabled = !stack[+i].disabled
      if (k === 'delete') {
        stack.splice(+i, 1)
        at = Math.max(0, Math.min(stack.length - 1, at - (+i < at ? 1 : 0)))
      }
      if (k === 'add') {
        const s = available.find((o) => !o.hidden && !stack.some((v) => v.source === o.id)) || available[0]
        stack.push(make(s))
        at = stack.length - 1
      }
      if (k === 'up' || k === 'down') {
        const n = at + (k === 'up' ? -1 : 1)
        stack.splice(n, 0, stack.splice(at, 1)[0])
        at = n
      }
      if (k === 'reset') offset.delete(currentSource()?.id)
      render()
    }
    canvas.onpointerdown = (e) => {
      const s = currentSource(),
        svg = canvas.querySelector('svg')
      if (!svg || !s || s.locked || view === 'before' || e.button !== 0) return
      e.preventDefault()
      const m = svg.getScreenCTM().inverse()
      const point = (e) => new DOMPoint(e.clientX, e.clientY).matrixTransform(m)
      pointer = { id: s.id, point, start: point(e), original: offset.get(s.id) || { dx: 0, dy: 0 } }
      canvas.setPointerCapture(e.pointerId)
    }
    canvas.onpointermove = (e) => {
      if (!pointer) return
      const { id, point, start, original } = pointer,
        p = point(e)
      let dx = p.x - start.x,
        dy = p.y - start.y
      if (e.shiftKey) {
        if (Math.abs(dx) > Math.abs(dy)) dy = 0
        else dx = 0
      }
      offset.set(id, { dx: original.dx + dx, dy: original.dy + dy })
      update()
    }
    canvas.onpointerup =
      canvas.onlostpointercapture =
      canvas.onpointercancel =
        () => {
          pointer = null
        }
    form.onsubmit = (e) => {
      e.preventDefault()
      if (!clean) preview()
      if (submit.disabled) return
      try {
        commit(plan())
        dialog.close()
        if (!stack.length) toast('Live masks released')
      } catch (e) {
        error.textContent = message(e)
      }
    }
    render()
  }
  return { open, quick, remove }
})()
acts.liveMask = () => ClipUI.open()
