// The same window gestures apply to TIFF and volume maps. Keep the
// visible pixel rectangle separate from the range the user will keep.
const StackViewport = (() => {
  const N = StackNavigation
  const sides = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
  const button = (key, title, icon) =>
    `<button type="button" class="border" data-sw-action="${key}" title="${title}" aria-label="${title}">${ico(icon)}</button>`
  function layout() {
    return `<div class="sw-stage" id="swStage">
      <div id="swPlane" hidden tabindex="0" role="group" aria-label="Image preview" aria-describedby="swViewHelp">
        <canvas aria-label="Current plane"></canvas>
        <div id="swRect" hidden>${sides.map((k) => `<i data-sw-edge="${k}"></i>`).join('')}</div>
      </div>
      <span id="swViewMessage" role="status">Reading preview…</span>
    </div>
    <div class="sw-commands sw-zoom">
      ${button('minus', 'Zoom out (−)', 'minus')}
      <button type="button" class="border" data-sw-action="fit" id="swZoom" title="Fit the entire image (0)" aria-label="Fit the entire image">1×</button>
      ${button('plus', 'Zoom in (+)', 'plus')}
      ${button('hand', 'Pan the view (hold Space or Option while dragging)', 'hand')}
      ${button('useView', 'Set the crop to the visible area', 'crop')}
      <div id="swMap" title="Drag to navigate the whole image" aria-hidden="true"><canvas></canvas><i></i></div>
      <span id="swCoords"></span>
    </div>
    <span id="swViewHelp">Scroll over the image to zoom. Drag to crop, hold Shift for a square or hold Space to pan. Arrow keys move the crop by one pixel, or ten with Shift. Press 0 to fit.</span>`
  }
  function attach({ shape, el, selected, change, request, busy, initial, follow = false }) {
    const frame = el('#swPlane'),
      canvas = frame.querySelector('canvas'),
      rect = el('#swRect'),
      map = el('#swMap')
    const action = (k) => el('[data-sw-action="' + k + '"]')
    let view = initial ? N.frame(initial) : N.whole(shape),
      painted = null,
      key = '',
      hand = false,
      space = false,
      drag = null,
      overviewDrag = null
    const point = (e, element = frame) => {
      const b = element.getBoundingClientRect()
      return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height]
    }
    const coords = el('#swCoords')
    function info(p) {
      coords.textContent = p
        ? 'X ' + (p.x + 1) + ' · Y ' + (p.y + 1)
        : N.size(view.x).toLocaleString() + ' × ' + N.size(view.y).toLocaleString()
    }
    function render() {
      const area = selected()
      const whole = N.full(shape, view)
      const active = hand || space || drag?.mode === 'pan'
      frame.classList.toggle('is-pan', active)
      frame.classList.toggle('is-moving', drag?.mode === 'pan')
      action('hand').setAttribute('aria-pressed', String(hand))
      action('hand').classList.toggle('is-on', hand)
      const scale = Math.max(shape.x / N.size(view.x), shape.y / N.size(view.y))
      el('#swZoom').textContent = Number(scale.toPrecision(3)).toLocaleString() + '×'
      action('minus').disabled = whole
      action('useView').disabled = !area || whole
      action('plus').disabled = N.size(view.x) === 1 && N.size(view.y) === 1
      action('zoom').disabled = !area && !follow
      if (action('zoom').classList.contains('is-on') !== follow) {
        const b = action('zoom')
        b.innerHTML = ico(follow ? 'zoom-out' : 'zoom-in') + (follow ? 'Full view' : 'Zoom to crop')
        b.title = follow ? 'View the entire plane' : 'Zoom to crop'
        b.classList.toggle('is-on', follow)
        icons()
      }
      Object.assign(map.querySelector('i').style, N.relative(N.whole(shape), view))
      map.classList.toggle('is-active', !whole)
      if (painted) Object.assign(canvas.style, N.relative(view, painted))
      rect.hidden = !area || N.full(shape, area) || follow
      if (!rect.hidden) {
        rect.classList.toggle(
          'is-compact',
          (N.size(area.x) / N.size(view.x)) * frame.clientWidth < 25 ||
            (N.size(area.y) / N.size(view.y)) * frame.clientHeight < 25,
        )
        Object.assign(rect.style, N.relative(view, area))
      }
    }
    function paint(position) {
      painted = view
      const token = JSON.stringify(position)
      if (N.full(shape, view)) {
        const thumb = map.querySelector('canvas')
        thumb.width = 160
        thumb.height = Math.max(1, Math.min(160, Math.round((160 * shape.y) / shape.x)))
        thumb.getContext('2d').drawImage(canvas, 0, 0, thumb.width, thumb.height)
        key = token
      }
      map.querySelector('canvas').hidden = key !== token
      render()
    }
    function navigate(next, delay = 0, track = false) {
      view = N.frame(next)
      follow = track
      info()
      render()
      request(delay)
    }
    function magnet(delay = 0) {
      const selection = selected()
      if (follow && selection) navigate(selection, delay, true)
    }
    function panMode(enabled) {
      hand = enabled
      render()
    }
    function handle(k) {
      if (k === 'zoom') {
        if (follow) navigate(N.whole(shape))
        else if (selected()) navigate(selected(), 0, true)
      } else if (k === 'useView' && selected()) {
        change({ ...selected(), x: [view.x[0], view.x[1], 1], y: [view.y[0], view.y[1], 1] })
        follow = false
        render()
      } else if (k === 'fit') navigate(N.whole(shape))
      else if (k === 'plus' || k === 'minus') navigate(N.zoom(shape, view, k === 'plus' ? 2 : 0.5))
      else if (k === 'hand') panMode(!hand)
      else return false
      return true
    }
    frame.addEventListener(
      'wheel',
      (e) => {
        if (busy() || drag || !e.deltaY) return
        e.preventDefault()
        e.stopPropagation()
        const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 120 : 1)
        const factor = Math.pow(2, Math.max(-1, Math.min(1, -delta / 160)))
        navigate(N.zoom(shape, view, factor, ...point(e)), 80)
      },
      { passive: false },
    )
    function mode(e) {
      if (e.button === 1 || e.altKey || hand || space) return 'pan'
      if (e.shiftKey) return 'draw'
      return e.target.dataset.swEdge || (e.target === rect ? 'move' : 'draw')
    }
    frame.onpointerdown = (e) => {
      if (busy() || drag || e.button > 1) return
      const op = mode(e)
      if (!selected() && op !== 'pan') return
      e.preventDefault()
      frame.focus({ preventScroll: true })
      const start = point(e)
      drag = {
        id: e.pointerId,
        mode: op,
        start,
        origin: N.pixel(view, ...start),
        view,
        follow,
        selection: selected(),
      }
      frame.setPointerCapture(e.pointerId)
      render()
    }
    frame.onpointermove = (e) => {
      const fraction = point(e),
        current = N.pixel(view, ...fraction)
      if (!drag || drag.id !== e.pointerId || busy()) {
        info(current)
        return
      }
      if (drag.mode === 'pan') {
        const [dx, dy] = fraction.map((v, i) => (drag.start[i] - v) * N.size(i ? drag.view.y : drag.view.x))
        navigate(N.pan(shape, drag.view, dx, dy), 55)
      } else {
        follow = false
        change(N.adjust(shape, drag.selection, drag.mode, drag.origin, current, e.shiftKey))
      }
      info(N.pixel(view, ...fraction))
    }
    frame.onpointerleave = () => info()
    function finish(cancel = false) {
      if (!drag) return
      const previous = drag
      drag = null
      if (cancel) {
        if (previous.mode !== 'pan') change(previous.selection)
        navigate(previous.view, 0, previous.follow)
      } else render()
    }
    frame.onpointerup = frame.onlostpointercapture = (e) => {
      if (drag?.id === e.pointerId) finish()
    }
    frame.onpointercancel = (e) => {
      if (drag?.id === e.pointerId) finish(true)
    }
    frame.onblur = () => {
      space = false
      render()
    }
    frame.onkeyup = (e) => {
      if (e.code === 'Space') {
        space = false
        render()
      }
    }
    frame.onkeydown = (e) => {
      if (busy() || e.metaKey || e.ctrlKey) return
      const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key]
      if (e.key === 'Escape' && drag) finish(true)
      else if (e.code === 'Space') {
        space = true
        render()
      } else if (drag) return
      else if (e.key === '0') handle('fit')
      else if (e.key === '+' || e.key === '=') handle('plus')
      else if (e.key === '-' || e.key === '_') handle('minus')
      else if (dir) {
        const d = e.shiftKey ? 10 : 1
        if (hand || space || e.altKey) navigate(N.pan(shape, view, dir[0] * d, dir[1] * d), 50)
        else if (selected()) {
          change(N.pan(shape, selected(), dir[0] * d, dir[1] * d))
          magnet(60)
        }
      } else return
      e.stopPropagation()
      e.preventDefault()
    }
    function locate(e) {
      if (e.pointerId !== overviewDrag || busy()) return
      const [u, v] = point(e, map)
      navigate(
        N.pan(
          shape,
          view,
          shape.x * u - view.x[0] - N.size(view.x) / 2,
          shape.y * v - view.y[0] - N.size(view.y) / 2,
        ),
        40,
      )
    }
    map.onpointerdown = (e) => {
      if (busy() || e.button !== 0 || N.full(shape, view)) return
      e.preventDefault()
      overviewDrag = e.pointerId
      map.setPointerCapture(e.pointerId)
      locate(e)
    }
    map.onpointermove = locate
    map.onlostpointercapture = map.onpointerup = () => {
      overviewDrag = null
    }
    const scale = Math.min(62 / shape.x, 32 / shape.y)
    map.style.width = Math.max(9, Math.ceil(shape.x * scale)) + 'px'
    map.style.height = Math.max(9, Math.ceil(shape.y * scale)) + 'px'
    info()
    return {
      get view() {
        return view
      },
      get follow() {
        return follow
      },
      render,
      paint,
      magnet,
      handle,
    }
  }
  return { layout, attach }
})()
