// Pin and unpin ordinary layers without replacing text with placeholder
// characters. Switching artwork inspects another layer in the same draft.
const PinUI = (() => {
  const P = TextPins,
    T = TypeLayout,
    W = TextWrap
  const round = (v) => Math.round(v * 100) / 100
  const clamp = (n, min, max) => Math.min(max, Math.max(min, n))
  const title = (o) => layerCaption(o).replace(/\s+/g, ' ').slice(0, 55)
  const frames = (o) =>
    !o.locked && !o.hidden && !o.symbol && !o.maskLayer && o.kind === 'text' && (!o.typeset || W.isFrame(o))
  const art = (o) => P.valid(o) && P.enabled(o) && !o.locked
  const hNames = {
    caret: 'Character',
    columnStart: 'Left of column',
    columnCenter: 'Column center',
    columnEnd: 'Right of column',
    frameStart: 'Left of frame',
    frameCenter: 'Frame center',
    frameEnd: 'Right of frame',
  }
  const vNames = {
    baseline: 'Baseline',
    lineTop: 'Top of line',
    lineMiddle: 'Line center',
    lineBottom: 'Bottom of line',
    frameTop: 'Top of frame',
    frameMiddle: 'Frame center',
    frameBottom: 'Bottom of frame',
  }
  const labels = {
    inline: 'In line',
    float: 'Floating',
    baseline: 'Baseline',
    top: 'Top',
    middle: 'Middle',
    bottom: 'Bottom',
  }
  const layouts = [
    ['mark', 'circle', 'Legend marker'],
    ['symbol', 'type', 'Text symbol'],
    ['margin', 'panel-left', 'In margin'],
    ['inset', 'wrap-text', 'Wrap at right'],
  ]
  const number = (key, name, value, min = 0, max = 5000, step = 'any') =>
    LabUI.field(key, name, round(value), 'number', { min, max, step })
  const select = (key, name, v, list) =>
    LabUI.field(key, name, v, 'select', { choices: Array.isArray(list) ? list : Object.entries(list) })
  const pair = (a, b) => '<div class="tw-pair">' + a + b + '</div>'
  const fieldTitle = (key, icon, name, active = false) =>
    LabUI.button(key, icon, name, '', active ? 'is-on' : '')
  const heading = (name) => '<div class="tw-heading"><h3>' + esc(name) + '</h3></div>'
  const section = (name, body) => '<div class="tw-section">' + heading(name) + body + '</div>'
  const loc = (s) => s.replace(/\s+/g, ' ')
  const near = (s, at) =>
    '<div id="tp-near">' +
    (at > 28 ? '…' : '') +
    esc(loc(s.slice(Math.max(0, at - 28), at))) +
    '<i aria-label="Anchor"></i>' +
    esc(loc(s.slice(at, at + 46))) +
    (at < s.length - 46 ? '…' : '') +
    '</div>'
  function open() {
    const L = LabUI,
      b = L.button,
      help = L.help,
      base = doc
    const frameList = base.things.filter(frames),
      artList = base.things.filter(art).reverse()
    if (!frameList.length) return toast('Add or unlock a text box to pin artwork to it.')
    if (!artList.length)
      return toast('Add an icon, shape or image on this artboard, then choose Pin to text.')
    const selected = current()
    const frame0 = selected.find(frames)
    const source0 =
      selected.find(art) ||
      artList.find((o) => o.textPin && (!frame0 || o.textPin.frame === frame0.id)) ||
      artList[0]
    const byId = (id) => base.things.find((o) => o.id === id)
    const identify = (o) => [o.id, title(o) + ' · ' + (base.things.indexOf(o) + 1)]
    const ui = L.show({
      name: 'Pin to text',
      icon: 'pin',
      cls: 'tw-studio pin-studio',
      toolbar:
        b('undo', 'undo-2', '', 'Undo') +
        b('redo', 'redo-2', '', 'Redo') +
        '<span class="lab-divider"></span>' +
        b('focus', 'focus', 'Fit text') +
        b('page', 'scan', 'Artboard') +
        b('clean', 'eye', 'Preview'),
      left: '<div class="lab-scroll lab-pad" id="tp-source"></div>',
      center:
        '<div id="tw-header"><strong id="tw-title"></strong><span id="tw-count"></span></div><div id="tw-stage" tabindex="0" aria-label="Select a place in the text"></div><div id="tw-guide"></div>',
      right: '<div class="lab-scroll lab-pad" id="tp-settings"></div>',
      bottom: b('reset', 'rotate-ccw', 'Reset') + b('detach', 'unlink', 'Detach'),
      accept: 'Apply pin',
    })
    const q = ui.query,
      stage = q('#tw-stage'),
      left = q('#tp-source'),
      right = q('#tp-settings')
    const history = [],
      future = []
    let config,
      working,
      frame,
      source,
      view,
      clean = false,
      focus = false,
      drag = null,
      dirty = false,
      raf = 0,
      invalid = false
    const setting = (k) => q('[data-bind="' + k + '"]')
    const control = (k) => q('[data-cmd="' + k + '"]')
    const toggle = (k, yes) => control(k)?.classList.toggle('is-on', yes)
    function initial(o, f) {
      const existing = o.textPin
      const target =
        f ||
        frameList.find((t) => t.id === existing?.frame) ||
        frameList.slice().sort((a, b) => b.text.length - a.text.length)[0]
      const at = existing?.frame === target.id ? existing.at : target.flow?.from || 0
      const pin = P.rule({
        mode: 'inline',
        heightEm: 1.15,
        ...existing,
        ...(existing && !existing.heightEm ? { heightEm: 0 } : {}),
        frame: target.id,
        at,
      })
      return { id: o.id, pin, wrap: o.wrapRule && clone(o.wrapRule), detach: false }
    }
    function prepare() {
      const { id, pin, detach, wrap } = config
      const edit = Artboards.items(base).map((o) => {
        if (o.id === id || o.kind === 'text' || o.textPin || o.wrapRule || o.route || o.from || o.to)
          return clone(o)
        return o
      })
      working = Artboards.replaceItems(base, edit)
      source = working.things.find((t) => t.id === id)
      frame = working.things.find((t) => t.id === pin.frame)
      if (!detach) {
        P.edit(working, [source], pin)
        if (wrap) source.wrapRule = clone(wrap)
        else delete source.wrapRule
        W.capacity(working)
      } else delete source.textPin
      T.refresh(working)
    }
    function remember(previous) {
      history.push(previous)
      if (history.length > 60) history.shift()
      future.length = 0
      dirty = true
    }
    function change(fn, refresh = true) {
      if (drag) return
      const before = clone(config)
      try {
        fn()
        config.pin = P.rule(config.pin)
        if (config.wrap) config.wrap = W.rule(config.wrap)
        if (JSON.stringify(before) !== JSON.stringify(config)) remember(before)
        if (refresh) render()
        else preview()
      } catch (e) {
        config = before
        render()
        ui.check(e)
      }
    }
    function back(redo) {
      const list = redo ? future : history
      if (!list.length || drag) return
      ;(redo ? history : future).push(config)
      config = list.pop()
      dirty = !!history.length
      render()
    }
    function pickFrame(id) {
      const o = byId(id)
      config.pin.frame = id
      config.pin.at = o.flow?.from || 0
      config.detach = false
    }
    function preset(k) {
      const p = config.pin
      const basis = { frame: p.frame, at: p.at }
      config.detach = false
      if (k === 'mark' || k === 'symbol') {
        config.pin = {
          ...basis,
          mode: 'inline',
          heightEm: k === 'mark' ? 1 : 0.86,
          align: k === 'mark' ? 'middle' : 'baseline',
          left: 2,
          right: k === 'mark' ? 5 : 2,
        }
      } else if (k === 'inset') {
        config.pin = {
          ...basis,
          mode: 'float',
          horizontal: 'columnEnd',
          vertical: 'lineTop',
          anchorX: 1,
          anchorY: 0,
          heightEm: 4.5,
        }
        config.wrap = W.rule({ mode: 'tight', targets: [p.frame], gap: 7 })
      } else {
        config.pin = {
          ...basis,
          mode: 'float',
          horizontal: 'frameStart',
          vertical: 'lineMiddle',
          anchorX: 1,
          anchorY: 0.5,
          dx: -10,
          heightEm: 1.7,
        }
        config.wrap = null
      }
    }
    function renderLeft() {
      const { pin: p, id } = config
      const t = byId(p.frame)
      left.innerHTML =
        heading('Attach artwork') +
        select('art', 'Artwork layer', id, artList.map(identify)) +
        select('frame', 'Text frame', p.frame, frameList.map(identify)) +
        section(
          'Anchor',
          help('Click between letters below, or click the text in the preview.') +
            '<textarea readonly id="tp-text" aria-label="Choose a character" spellcheck="false">' +
            esc(t.text) +
            '</textarea>' +
            '<div class="lab-row tp-at">' +
            b('previous', 'chevron-left', '', 'Previous character') +
            number('at', 'Position', p.at, 0, t.text.length, 1) +
            b('next', 'chevron-right', '', 'Next character') +
            '</div>' +
            '<div id="tp-snippet"></div>',
        ) +
        section(
          'Quick styles',
          '<div class="tp-presets">' +
            layouts.map(([k, i, label]) => fieldTitle('style:' + k, i, label)).join('') +
            '</div>',
        )
      const input = q('#tp-text')
      const selectHere = () => anchor(input.selectionStart)
      input.addEventListener('click', selectHere)
      input.addEventListener('keyup', selectHere)
      const portion = t.text.length ? p.at / t.text.length : 0
      input.scrollTop = portion * Math.max(0, input.scrollHeight - input.clientHeight)
    }
    function renderSettings() {
      const { pin: p, wrap, detach } = config
      const floating = p.mode === 'float'
      right.innerHTML =
        heading('Placement') +
        '<div class="tp-modes">' +
        fieldTitle('mode:inline', 'type', 'In line', !floating && !detach) +
        fieldTitle('mode:float', 'image', 'Floating', floating && !detach) +
        '</div>' +
        (detach
          ? help('The layer stays where it is. Choose a placement to attach it again.')
          : help(
              floating
                ? 'Follow the chosen line without taking up space inside it.'
                : 'Reserve space between letters and follow the text as it reflows.',
            ) +
            section(
              'Size',
              L.field('relative', 'Scale with the type', !!p.heightEm, 'check') +
                (p.heightEm
                  ? number('heightEm', 'Height in em', p.heightEm, 0.1, 50)
                  : help('Keep the layer’s current dimensions.')),
            ) +
            (floating
              ? section(
                  'Follow',
                  select('horizontal', 'Horizontal reference', p.horizontal, hNames) +
                    select('vertical', 'Vertical reference', p.vertical, vNames) +
                    '<span class="tp-label">Attach this point of the artwork</span><div class="tp-origin"><div class="tp-nine">' +
                    [0, 0.5, 1]
                      .flatMap((y, j) =>
                        [0, 0.5, 1].map((x, i) =>
                          b(
                            'anchor:' + x + ':' + y,
                            null,
                            '',
                            ['Top', 'Middle', 'Bottom'][j] + ' ' + ['left', 'center', 'right'][i],
                            p.anchorX === x && p.anchorY === y ? 'is-on' : '',
                          ),
                        ),
                      )
                      .join('') +
                    '</div>' +
                    help('Drag the artwork in the preview to adjust its offset.') +
                    '</div>' +
                    pair(
                      number('dx', 'Across · px', p.dx, -50000, 50000),
                      number('dy', 'Down · px', p.dy, -50000, 50000),
                    ),
                ) +
                section(
                  'Text wrap',
                  select('wrap', 'Around the artwork', wrap?.mode || 'none', {
                    none: 'Off',
                    tight: 'Tight',
                    square: 'Rectangle',
                    ellipse: 'Ellipse',
                    jump: 'Above & below',
                    through: 'Through',
                    ...(wrap?.mode === 'custom' ? { custom: 'Drawn outline' } : {}),
                  }) + (wrap ? number('gap', 'All sides · px', wrap.top) : ''),
                )
              : section(
                  'Alignment',
                  select(
                    'align',
                    'With the letters',
                    p.align,
                    P.alignments.map((k) => [k, labels[k]]),
                  ) + number('rise', 'Raise · px', p.rise, -5000),
                ) +
                section(
                  'Spacing · px',
                  pair(number('left', 'Left', p.left), number('right', 'Right', p.right)) +
                    pair(number('top', 'Above', p.top), number('bottom', 'Below', p.bottom)),
                ) +
                (wrap ? help('Text wrap is paused while this layer is in line.') : '')))
    }
    function render() {
      const pos = right.scrollTop
      renderLeft()
      renderSettings()
      right.scrollTop = pos
      icons()
      preview()
    }
    const edge = (t, c) =>
      '<path d="M' +
      PlaneStudio.corners(t, false)
        .map((pt) => pt.map(round).join(' '))
        .join('L') +
      'Z" class="' +
      c +
      '"/>'
    const activeFrame = () => working.things.find((t) => t.id === P.location(source)?.frame) || frame
    function preview() {
      if (!ui.alive()) return
      try {
        prepare()
        const { pin: p, detach } = config
        const t = activeFrame(),
          loc = P.location(source)
        const problem = P.issues(source)
        const viewText = t.typeset ? T.layout(t) : null
        const bounds = geo.box([t, source])
        const pad = Math.max(8, Math.min(bounds.w, bounds.h) * 0.07)
        view =
          drag?.box ||
          (focus
            ? [bounds.x - pad, bounds.y - pad, bounds.w + 2 * pad, bounds.h + 2 * pad]
            : [0, 0, working.w, working.h])
        const units = Math.max(
          view[2] / Math.max(1, stage.clientWidth - 48),
          view[3] / Math.max(1, stage.clientHeight - 48),
        )
        let overlay = ''
        if (!clean) {
          overlay += edge(t, 'tw-frame-edge')
          if (loc?.anchor && !detach) {
            const [x, y] = loc.anchor
            const cx = source.x + source.w / 2,
              cy = source.y + source.h / 2
            overlay +=
              '<path class="tp-line" d="M' +
              x +
              ' ' +
              y +
              ' L' +
              cx +
              ' ' +
              cy +
              '"/>' +
              '<circle class="tp-halo" cx="' +
              x +
              '" cy="' +
              y +
              '" r="' +
              units * 7 +
              '"/>' +
              '<circle class="tp-pointer" cx="' +
              x +
              '" cy="' +
              y +
              '" r="' +
              units * 3.6 +
              '"/>'
          }
          overlay += edge(source, 'tw-art-edge')
        }
        stage.innerHTML =
          '<svg xmlns="http://www.w3.org/2000/svg" aria-label="Pin preview" viewBox="' +
          view.join(' ') +
          '"><rect x="' +
          view[0] +
          '" y="' +
          view[1] +
          '" width="' +
          view[2] +
          '" height="' +
          view[3] +
          '" fill="' +
          (working.paper || '#ffffff') +
          '"/>' +
          '<defs><clipPath id="tp-paper-crop"><rect x="' +
          view[0] +
          '" y="' +
          view[1] +
          '" width="' +
          view[2] +
          '" height="' +
          view[3] +
          '"/></clipPath></defs><g clip-path="url(#tp-paper-crop)">' +
          svgDoc(working, false, true) +
          '</g>' +
          overlay +
          '</svg>'
        stage.classList.toggle('tp-active', !clean && !detach)
        q('#tw-title').textContent = title(source) + ' · ' + (detach ? 'Detached' : labels[p.mode])
        const count = q('#tw-count')
        count.textContent = problem
          ? 'Anchor outside text'
          : round(source.w) +
            ' × ' +
            round(source.h) +
            ' px' +
            (viewText?.overflow ? ' · Text overflow' : '')
        count.classList.toggle('warn', !!problem || !!viewText?.overflow)
        q('#tw-guide').textContent = clean
          ? 'Preview without guides'
          : detach
            ? 'Detached artwork'
            : p.mode === 'inline'
              ? 'Drag the artwork to another word.'
              : 'Drag to move the artwork. Click text to move its anchor.'
        setting('at').value = p.at
        const text = q('#tp-text')
        if (document.activeElement !== text || text.selectionStart !== p.at)
          text.setSelectionRange(p.at, p.at)
        q('#tp-snippet').innerHTML = near(frame.text, p.at)
        if (drag?.move) for (const k of ['dx', 'dy']) setting(k).value = round(p[k])
        for (const k of ['page', 'focus']) toggle(k, focus === (k === 'focus'))
        toggle('clean', clean)
        control('undo').disabled = !history.length
        control('redo').disabled = !future.length
        control('detach').hidden = !byId(config.id).textPin || detach
        control('previous').disabled = p.at <= 0
        control('next').disabled = p.at >= frame.text.length
        ui.acceptEl.disabled = !!problem
        const label = detach ? 'Detach artwork' : 'Apply pin'
        if (ui.acceptEl.dataset.text !== label) {
          ui.acceptEl.dataset.text = label
          ui.acceptEl.innerHTML = ico(detach ? 'unlink' : 'pin') + label
          icons()
        }
        ui.message(
          problem ||
            (detach
              ? 'Keep the current position and size.'
              : viewText?.overflow
                ? 'Some text no longer fits in the frame.'
                : p.mode === 'float' && config.wrap
                  ? 'Position follows the line before text wraps around the artwork.'
                  : t !== frame
                    ? 'Follows the linked frame “' + title(t) + '”.'
                    : 'The artwork stays editable as a separate layer.'),
          !!problem || !!viewText?.overflow,
        )
        invalid = false
      } catch (e) {
        invalid = true
        ui.acceptEl.disabled = true
        ui.check(e)
      }
    }
    function anchor(at) {
      if (drag || config.detach) return
      const p = config.pin
      const n = P.boundary(byId(p.frame).text, at)
      if (n === p.at) return
      change(() => {
        p.at = n
      }, false)
    }
    ui.field = (key, el, ev) => {
      if (ev !== 'change' || drag) return
      const v = el.type === 'number' ? el.valueAsNumber : el.type === 'checkbox' ? el.checked : el.value
      if (el.type === 'number' && !Number.isFinite(v)) return render()
      if (key === 'at') return anchor(v)
      change(() => {
        const p = config.pin
        if (key === 'art') config = initial(byId(v))
        else if (key === 'frame') pickFrame(v)
        else if (key === 'relative') p.heightEm = v ? 1 : 0
        else if (key === 'wrap')
          config.wrap =
            v === 'none'
              ? null
              : W.rule({ targets: [p.frame], gap: config.wrap?.top ?? 7, ...config.wrap, mode: v })
        else if (key === 'gap') for (const k of ['top', 'right', 'bottom', 'left']) config.wrap[k] = v
        else p[key] = v
      }, el.type !== 'number')
    }
    ui.action = (cmd) => {
      if (drag) return
      const [k, v, y] = cmd.split(':')
      if (cmd === 'accept') {
        if (!invalid && !P.issues(source)) return L.accept(working, [source.id])
        return
      }
      if (cmd === 'undo' || cmd === 'redo') return back(cmd === 'redo')
      if (cmd === 'clean' || cmd === 'focus' || cmd === 'page') {
        if (cmd === 'clean') clean = !clean
        else focus = cmd === 'focus'
        return preview()
      }
      if (cmd === 'previous' || cmd === 'next') {
        const { at, frame } = config.pin
        const text = byId(frame).text
        return anchor(cmd === 'previous' ? at - 1 : at + (text.codePointAt(at) > 65535 ? 2 : 1))
      }
      change(() => {
        const p = config.pin
        if (k === 'mode') {
          config.detach = false
          if (v !== p.mode)
            config.pin = {
              frame: p.frame,
              at: p.at,
              mode: v,
              heightEm: p.heightEm,
              ...(v === 'float' ? { horizontal: 'frameStart', anchorX: 1, dx: -10 } : {}),
            }
        }
        if (k === 'style') preset(v)
        if (k === 'anchor') {
          p.anchorX = +v
          p.anchorY = +y
        }
        if (cmd === 'detach') config.detach = true
        if (cmd === 'reset') config = initial(byId(config.id))
      })
    }
    function point(e) {
      const v = stage.firstElementChild
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(v.getScreenCTM().inverse())
      return [p.x, p.y]
    }
    function locate(e) {
      const pt = point(e)
      if (drag.move) {
        const [x, y] = PlaneStudio.centerOffset(
          drag.frame,
          [pt[0] - drag.start[0], pt[1] - drag.start[1]],
          true,
        )
        config.pin.dx = clamp(round(drag.before.pin.dx + x), -50000, 50000)
        config.pin.dy = clamp(round(drag.before.pin.dy + y), -50000, 50000)
      } else {
        const next = drag.story
          .map((t) => {
            const [x, y] = W.fromWorld(t, pt)
            return { t, dist: Math.hypot(x - clamp(x, 0, t.w), y - clamp(y, 0, t.h)) }
          })
          .sort((a, b) => a.dist - b.dist)[0].t
        if (!drag.views.has(next)) drag.views.set(next, T.layout(next))
        config.pin.at = P.nearest(next, pt, drag.views.get(next))
      }
      preview()
    }
    stage.onpointerdown = (e) => {
      if (clean || config.detach || drag || invalid || e.button !== 0 || !e.target.closest('svg')) return
      e.preventDefault()
      const move = !!e.target.closest('.tw-art-edge') && config.pin.mode === 'float'
      const t = activeFrame()
      const story = t.flow ? working.things.filter((o) => o.flow?.id === t.flow.id && P.enabled(o)) : [t]
      drag = {
        id: e.pointerId,
        start: point(e),
        move,
        box: view.slice(),
        before: clone(config),
        frame: t,
        story,
        views: new Map(),
      }
      stage.setPointerCapture(e.pointerId)
      if (!move) locate(e)
    }
    stage.onpointermove = (e) => {
      if (drag?.id === e.pointerId) locate(e)
    }
    stage.onpointerup = stage.onpointercancel = (e) => {
      if (e.pointerId !== drag?.id) return
      if (e.type === 'pointercancel') config = drag.before
      else if (JSON.stringify(config) !== JSON.stringify(drag.before)) remember(drag.before)
      drag = null
      preview()
    }
    ui.keys = (e) => {
      if (e.target.closest?.('input,textarea,select') || drag) return
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        back(e.shiftKey)
      }
    }
    ui.dirty = () => dirty
    const resize = new ResizeObserver(() => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(preview)
    })
    resize.observe(stage)
    ui.events.signal.addEventListener(
      'abort',
      () => {
        resize.disconnect()
        cancelAnimationFrame(raf)
      },
      { once: true },
    )
    config = initial(source0, frame0)
    render()
    loadDoc(working).then(preview).catch(ui.check)
  }
  return { open, art, frames }
})()
acts.textPin = () => PinUI.open()
