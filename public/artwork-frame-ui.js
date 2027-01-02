// The dashed frame is an editor overlay, never part of the icon or its export.
const ArtworkFrameUI = (() => {
  function create({ object, view, svg, box, parts, remember, recenter, update }) {
    const A = ArtworkFrame
    if (!A.eligible(object)) return null
    const source = { ...box }
    const edge = document.createElementNS(svgNS, 'rect')
    edge.setAttribute('pointer-events', 'none')
    edge.setAttribute('fill', 'none')
    edge.setAttribute('stroke-dasharray', '4 4')
    edge.setAttribute('stroke-width', '1')
    edge.setAttribute('vector-effect', 'non-scaling-stroke')
    edge.setAttribute('data-art-frame', '')
    svg.append(edge)
    const bar = document.createElement('div')
    bar.className = 'peFrame'
    bar.innerHTML =
      '<div class="peFrameLine"><strong>Frame</strong><output id="peFrameSize"></output>' +
      '<button type="button" id="peFrameExpand" title="Grow the frame to show all visible parts">Expand</button>' +
      '<button type="button" id="peFrameFit" title="Trim or expand the frame around all visible parts">Fit to art</button>' +
      '<button type="button" id="peFrameOriginal" title="Return to the original icon frame">Original</button>' +
      '<button type="button" id="peFrameMore" aria-label="Frame options" aria-expanded="false" title="Frame options">' +
      ico('sliders-horizontal') +
      '</button></div>' +
      '<div class="peFrameLine" id="peFrameSettings" hidden><label>Padding <input type="number" step="0.5" min="0" max="50" value="2" id="peFramePad"> %</label>' +
      '<label title="Fit the drawing inside its existing page dimensions"><input type="checkbox" id="peFrameKeep"> Keep size on page</label></div>' +
      '<div id="peFrameStatus" role="status" hidden></div>'
    view.after(bar)
    const keep = $('#peFrameKeep'),
      pad = $('#peFramePad'),
      status = $('#peFrameStatus'),
      size = $('#peFrameSize')
    let frame = { ...(object.artFrame || A.initial) },
      changed = false,
      timer,
      overflow = false
    keep.disabled = keep.checked = !!object.crop
    function measure(list = parts) {
      // Focus mode hides the unselected shapes only in the editing preview.
      const solo = svg.getAttribute('data-pe-solo')
      if (solo != null) svg.removeAttribute('data-pe-solo')
      try {
        return {
          source,
          ink: A.bounds(
            svg,
            list.map((p) => p.n),
          ),
        }
      } finally {
        if (solo != null) svg.setAttribute('data-pe-solo', solo)
      }
    }
    function message(text, warn = false) {
      status.hidden = !text
      status.textContent = text
      bar.classList.toggle('warn', warn)
    }
    function show() {
      const f = A.absolute(source, frame)
      for (const [k, v] of Object.entries({ x: f.x, y: f.y, width: f.w, height: f.h }))
        edge.setAttribute(k, v)
      edge.setAttribute('stroke', overflow ? '#c46221' : '#98a4bf')
      $('#peFrameOriginal').disabled = A.inside(frame, A.initial, 1e-8) && A.inside(A.initial, frame, 1e-8)
      size.value = +f.w.toFixed(2) + ' × ' + +f.h.toFixed(2)
      size.title = 'Width × height in icon coordinates'
      if (overflow) message('Artwork extends past the frame. Choose Expand to include it.', true)
      else if (object.crop)
        message('Your page crop stays in place. The frame changes the drawing inside it.')
      else if (changed)
        message(
          keep.checked
            ? 'The drawing will fit inside its current size on the page.'
            : 'The drawing stays in place as the frame changes.',
        )
      else message('')
    }
    function scan() {
      clearTimeout(timer)
      if (!svg.isConnected) return
      const { ink } = measure()
      overflow = !!ink && !A.inside(frame, A.fractions(source, ink), 0.001)
      show()
    }
    function queue() {
      clearTimeout(timer)
      timer = setTimeout(scan, 100)
    }
    function set(f, touched = true) {
      frame = f
      changed = touched
      Object.assign(box, A.absolute(source, f))
      recenter()
      scan()
    }
    function revise(mode) {
      try {
        const f = A.fit(frame, mode, pad.valueAsNumber, mode === 'original' ? null : measure())
        A.state(object, f, keep.checked)
        remember()
        set(f)
        update()
      } catch (e) {
        message(e.message, true)
      }
    }
    for (const action of ['Fit', 'Expand', 'Original'])
      $('#peFrame' + action).onclick = () => revise(action.toLowerCase())
    $('#peFrameMore').onclick = (e) => {
      const target = $('#peFrameSettings')
      target.hidden = !target.hidden
      e.currentTarget.setAttribute('aria-expanded', String(!target.hidden))
    }
    keep.onchange = () => show()
    pad.oninput = () => {
      if (!Number.isFinite(pad.valueAsNumber) || pad.valueAsNumber < 0 || pad.valueAsNumber > 50)
        message('Choose a margin from 0 to 50%.', true)
      else message('Choose Expand or Fit to art to use this margin.', overflow)
    }
    function restore(state) {
      const f = state?.frame || { ...A.initial }
      keep.checked = state?.keep ?? !!object.crop
      if (state) pad.value = state.padding
      if (['x', 'y', 'w', 'h'].some((k) => f[k] !== frame[k]) || !!state?.changed !== changed)
        set(f, state ? state.changed : true)
      else queue()
    }
    show()
    return {
      queue,
      restore,
      snapshot: () => ({ frame: { ...frame }, changed, keep: keep.checked, padding: pad.value }),
      state: (o) => (changed ? A.state(o, frame, keep.checked || !!o.crop) : {}),
      extract: (split, ids) => {
        if (object.crop) return false
        const m = measure(ids.map((i) => parts[i]))
        if (!m.ink) return false
        const f = A.fit(frame, 'fit', 2, m)
        A.apply(split, f, false)
        return true
      },
    }
  }
  return { create }
})()
