// Color stops, patterned fills and shared on-image controls in Image Lab.
function pixelFillEditor({
  w,
  h,
  catalog,
  choice,
  controls,
  group,
  slider,
  both,
  num,
  row,
  cmds,
  inputColor,
  help,
  clip,
  fx,
  refresh,
  saveChange,
  panelUI,
  q,
  all,
  marks,
  editing,
}) {
  let index = 0
  const presets = {
    Alpine: ['#153d5d', '#317989', '#98cdba', '#f7f6d4'],
    Ember: ['#321d49', '#743d79', '#cb5663', '#feac62', '#ffe9b1'],
    Glacier: ['#1b3259', '#637fcd', '#e5f7fa'],
    'Blue to orange': ['#164675', '#72afcf', '#fcfaf2', '#f8b96d', '#ae471e'],
    Depth: ['#28235b', '#5049bb', '#158db2', '#00b994', '#e4ed7e'],
    'Light to dark': ['#ffffff', '#15152f'],
    Fade: ['#7954d9', '#7954d9'],
  }
  const styles = catalog.gradient.slice(1)
  const isCircle = (k) => k === 'conic' || k === 'spiral'
  const stretch = (k) => ['ellipse', 'square', 'diamond', 'spiral'].includes(k)
  const pos = (n) => Math.round(n * 1e4) / 1e4
  const pct = (n) => Math.round(n * 10000) / 100
  const stops = (l) =>
    l.stops || [
      [0, l.color || '#7954D9', 1],
      [1, l.endColor || '#FFFFFF', 1],
    ]
  const set = (l, a) => {
    l.stops = a
    l.color = a[0][1]
    l.endColor = a.at(-1)[1]
    index = clip(index, 0, a.length - 1)
  }
  function stopInfo(l) {
    const a = stops(l)
    index = clip(index, 0, a.length - 1)
    return { a, stop: a[index], locked: index === 0 || index === a.length - 1 }
  }
  function add(l, x) {
    const a = stops(l)
    if (a.length >= 32) return
    if (x === undefined) {
      let i = 0
      for (let j = 1; j < a.length - 1; j++) if (a[j + 1][0] - a[j][0] > a[i + 1][0] - a[i][0]) i = j
      x = pos((a[i][0] + a[i + 1][0]) / 2)
    }
    const i = a.findIndex((v) => v[0] >= x)
    if (i <= 0 || x <= a[i - 1][0] || x >= a[i][0]) return
    const [xa, ca, aa = 1] = a[i - 1],
      [xb, cb, ab = 1] = a[i],
      t = (x - xa) / (xb - xa)
    const lerp = (a, b) => a + (b - a) * t
    const c =
      '#' +
      [1, 3, 5]
        .map((k) =>
          Math.round(lerp(parseInt(ca.slice(k, k + 2), 16), parseInt(cb.slice(k, k + 2), 16)))
            .toString(16)
            .padStart(2, '0'),
        )
        .join('')
    a.splice(i, 0, [x, c, pos(lerp(aa, ab))])
    index = i
    set(l, a)
  }
  function choose(l, cmd, name) {
    const { a, locked } = stopInfo(l)
    if (cmd === 'grAdd') add(l)
    if (cmd === 'grRemove' && !locked) {
      a.splice(index, 1)
      set(l, a)
    }
    if (cmd === 'grReverse') {
      index = a.length - 1 - index
      set(
        l,
        a
          .slice()
          .reverse()
          .map(([t, c, o]) => [1 - t, c, o ?? 1]),
      )
    }
    if (cmd === 'grPreset' && Object.hasOwn(presets, name)) {
      index = 0
      const p = presets[name]
      set(
        l,
        p.map((c, i) => [pos(i / (p.length - 1)), c, name === 'Fade' && i ? 0 : 1]),
      )
    }
    saveChange()
    panelUI()
    refresh(0)
  }
  function moveStop(l, x) {
    const { a, stop, locked } = stopInfo(l)
    if (locked) return
    const lo = pos(a[index - 1][0] + 0.0001),
      hi = pos(a[index + 1][0] - 0.0001)
    if (lo > hi) return
    stop[0] = clip(pos(x), lo, hi)
    set(l, a)
  }
  function update(l, name, v, final) {
    const { a, stop } = stopInfo(l)
    if (name === 'position') {
      moveStop(l, v / 100)
      if (final) panelUI()
    } else {
      if (name === 'color') stop[1] = v
      else stop[2] = v / 100
      set(l, a)
    }
    repaint(l)
  }
  const colorAt = ([, c, o = 1]) =>
    c +
    Math.round(o * 255)
      .toString(16)
      .padStart(2, '0')
  function repaint(l) {
    const track = q('#pxTrack')
    if (!track) return
    const a = stops(l)
    const mode = { linear: ' in srgb-linear', oklab: ' in oklab' }[l.mode] || ''
    const stopsCSS = a
      .map((t, i) => {
        const s = colorAt(t)
        if (l.mode !== 'steps') return s + ' ' + pct(t[0]) + '%'
        const lo = i ? pct((a[i - 1][0] + t[0]) / 2) : 0
        const hi = i < a.length - 1 ? pct((a[i + 1][0] + t[0]) / 2) : 100
        return s + ' ' + lo + '% ' + hi + '%'
      })
      .join(', ')
    track.style.backgroundImage = 'linear-gradient(to right' + mode + ',' + stopsCSS + ')'
    for (const [i, el] of [...track.children].entries()) {
      const [x, c] = a[i]
      el.style.background = c
      el.style.left = pct(x) + '%'
      el.classList.toggle('picked', i === index)
      el.setAttribute('aria-pressed', String(i === index))
      el.title = 'Stop ' + (i + 1) + ' at ' + pct(x) + '%'
    }
  }
  function bind(l) {
    const track = q('#pxTrack')
    if (!track) return
    let moving = false,
      changed = false
    const at = (e) => clip((e.clientX - track.getBoundingClientRect().left) / track.clientWidth, 0, 1)
    const commit = () => {
      if (changed) saveChange()
      moving = false
      changed = false
      panelUI()
      refresh(25)
    }
    track.onpointerdown = (e) => {
      if (e.button) return
      e.preventDefault()
      const target = e.target.dataset.stop
      if (target === undefined) {
        add(l, pos(at(e)))
        changed = true
        commit()
        return
      }
      index = +target
      track.setPointerCapture(e.pointerId)
      moving = true
      repaint(l)
    }
    track.onpointermove = (e) => {
      if (!moving) return
      moveStop(l, at(e))
      changed = true
      repaint(l)
      const input = q('[data-pval="stop.position"]')
      if (input) input.value = pct(stops(l)[index][0])
      refresh(80)
    }
    track.onpointerup = track.onpointercancel = () => {
      if (moving) commit()
    }
    track.onkeydown = (e) => {
      const i = e.target.dataset.stop
      if (i == null || !['ArrowLeft', 'ArrowRight', 'Enter', ' ', 'Backspace', 'Delete'].includes(e.key))
        return
      e.preventDefault()
      e.stopPropagation()
      index = +i
      if (['Backspace', 'Delete'].includes(e.key)) choose(l, 'grRemove')
      else {
        const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
        if (d) {
          moveStop(l, stops(l)[index][0] + d * (e.shiftKey ? 0.1 : 0.01))
          changed = true
        }
        commit()
      }
      q('[data-stop="' + index + '"]')?.focus()
    }
    repaint(l)
  }
  const axesButton = () =>
    cmds(
      'axes',
      'move',
      'Edit on image',
      'Drag handles in the image',
      'border px-axes-btn ' + (editing() ? 'is-on' : ''),
    )
  function gradientFields(scope, c, k) {
    return (
      axesButton() +
      (k === 'radial' ? '' : slider(scope + 'angle', 'Angle (°)', c.angle || 0, -360, 360, 0.1)) +
      (k === 'conic' ? '' : slider(scope + 'span', 'Span (%)', c.span ?? 100, 0.1, 1000, 0.1)) +
      (stretch(k) ? slider(scope + 'aspect', 'Aspect (%)', c.aspect ?? 100, 1, 1000, 0.1) : '') +
      (isCircle(k) ? slider(scope + 'turns', 'Turns', c.turns ?? 1, 0.1, 32, 0.1) : '') +
      both(
        num(scope + 'cx', 'Center X (%)', c.cx ?? 50, -100, 200),
        num(scope + 'cy', 'Center Y (%)', c.cy ?? 50, -100, 200),
      ) +
      both(
        choice(scope + 'repeat', 'Extend', c.repeat || (isCircle(k) ? 'repeat' : 'pad'), [
          ['pad', 'Hold ends'],
          ['repeat', 'Repeat'],
          ['mirror', 'Mirror'],
        ]),
        num(scope + 'offset', 'Offset (%)', c.offset || 0, -1000, 1000),
      )
    )
  }
  function strip(l) {
    const { a, stop, locked } = stopInfo(l)
    return (
      '<div class="px-grad-back"><div id="pxTrack" title="Click to add a color stop">' +
      a
        .map(
          (s, i) =>
            '<button type="button" aria-label="Color stop ' + (i + 1) + '" data-stop="' + i + '"></button>',
        )
        .join('') +
      '</div></div>' +
      row(
        '<b>Stop ' +
          (index + 1) +
          ' of ' +
          a.length +
          '</b><span class="spacer"></span>' +
          (a.length < 32 ? cmds('grAdd', 'plus', '', 'Add color stop') : '') +
          (!locked ? cmds('grRemove', 'trash-2', '', 'Remove this color stop') : '') +
          cmds('grReverse', 'arrow-left-right', '', 'Reverse colors'),
      ) +
      inputColor('stop.color', 'Color', stop[1]) +
      both(
        locked
          ? '<div class="lab-field"><span>Position (%)</span><input disabled value="' +
              pct(stop[0]) +
              '"></div>'
          : num('stop.position', 'Position (%)', pct(stop[0]), 0, 100, 0.01),
        num('stop.opacity', 'Opacity (%)', pct(stop[2] ?? 1), 0, 100, 0.01),
      ) +
      both(
        choice('mode', 'Blend colors', l.mode || 'rgb', [
          ['rgb', 'sRGB'],
          ['linear', 'Linear light'],
          ['oklab', 'Oklab'],
          ['steps', 'Steps'],
        ]),
        choice('stop.preset', 'Palette', '', [['', 'Choose…'], ...Object.keys(presets).map((n) => [n, n])]),
      )
    )
  }
  function fillPanel(l) {
    const k = l.gradient || 'solid',
      p = l.pattern || 'none'
    return (
      group(
        'Fill',
        choice('gradient', 'Style', k, controls(catalog.gradient)) +
          (k === 'solid'
            ? inputColor('color', 'Color', l.color || '#7954D9')
            : strip(l) + gradientFields('', l, k)),
      ) +
      group(
        'Pattern',
        choice('pattern', 'Texture', p, controls(catalog.pattern)) +
          (p === 'none'
            ? ''
            : inputColor('patternColor', 'Ink color', l.patternColor || '#343752') +
              (k === 'solid' ? axesButton() : '') +
              both(
                num('period', 'Spacing (px)', l.period ?? 24, 2, 2000),
                num('rotation', 'Angle (°)', l.rotation ?? 0, -360, 360),
              ) +
              slider('weight', 'Weight (%)', l.weight ?? (p === 'checker' ? 100 : 25), 1, 100) +
              slider('ink', 'Ink (%)', l.ink ?? 100) +
              slider('paper', 'Background (%)', l.paper ?? 100) +
              (k === 'solid'
                ? both(
                    num('cx', 'Center X (%)', l.cx ?? 50, -100, 200),
                    num('cy', 'Center Y (%)', l.cy ?? 50, -100, 200),
                  )
                : '') +
              help('Lower Background to let the image show through the gaps.')),
      )
    )
  }

  function geometry(l, mask) {
    const type = mask ? 'mask' : l?.kind
    if (!l || !['fill', 'mask', 'adjust'].includes(type)) return
    const adj = type === 'adjust'
    const p = mask || (adj ? l.params || {} : l)
    const fxlist = adj ? fx.get(l.effect)?.controls : []
    const item = (k) => fxlist?.find((c) => c.key === k)
    const get = (k, fallback) => p[k] ?? item(k)?.default ?? fallback
    const focus = adj && l.effect === 'focus'
    const band = focus && get('shape') === 'Band'
    const k = adj ? l.effect : mask ? p.kind : p.gradient || 'solid'
    const pattern = k === 'solid' && p.pattern && p.pattern !== 'none'
    if (adj ? !item('x') || !item('y') : !styles.includes(k) && !pattern) return
    const x = adj ? 'x' : 'cx',
      y = adj ? 'y' : 'cy'
    const cx = w * get(x, 50) * 0.01,
      cy = h * get(y, 50) * 0.01
    const angular = adj ? !!item('angle') && k !== 'twirl' : k !== 'radial'
    const a = pattern ? 'rotation' : 'angle'
    const angle = angular ? get(a, 0) : 0
    const theta = (Math.PI * angle) / 180
    const size = adj
      ? focus
        ? 'width'
        : item('extent')
          ? 'extent'
          : ['vignette', 'twirl'].includes(k)
            ? 'radius'
            : null
      : pattern
        ? 'period'
        : k === 'conic'
          ? null
          : 'span'
    const base = (rad) =>
      k === 'linear'
        ? (Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad))) / 2
        : (focus || size === 'extent' ? Math.min(w, h) : Math.max(w, h)) / 2
    const r = pattern
      ? get('period', 24)
      : size
        ? (base(theta) * get(size, 100)) / 100
        : Math.min(w, h) * 0.28
    const ry = focus ? (band ? r : r / get('aspect', 1)) : stretch(k) ? (r * get('aspect', 100)) / 100 : r
    const aspect = focus ? !band : stretch(k)
    return {
      p,
      adj,
      mask,
      k,
      x,
      y,
      cx,
      cy,
      angle,
      theta,
      a,
      angular,
      pattern,
      size,
      base,
      r,
      ry,
      aspect,
      focus,
      band,
      item,
    }
  }
  function handles(g, scale) {
    if (!g) return ''
    const { cx, cy, r, ry, angle, k, angular, aspect, band, size } = g
    const line = (x, y, u, v) => '<path d="M' + x + ' ' + y + ' L' + u + ' ' + v + '"/>'
    const point = (key, x, y, main = false) =>
      '<circle data-axis="' +
      key +
      '" class="px-grip" cx="' +
      x +
      '" cy="' +
      y +
      '" r="' +
      (main ? 7 : 5.5) * scale +
      '" fill="' +
      (main ? '#6855dc' : '#fff') +
      '" stroke="' +
      (main ? 'white' : '#6550d1') +
      '" stroke-width="' +
      2 * scale +
      '"/>'
    const end = angular || size
    const start = k === 'linear' ? -r : 0
    const dist = Math.max(r, scale * 22)
    const height = Math.max(ry, scale * 22)
    let axes = end ? line(start, 0, dist, 0) : ''
    if (band) {
      const d = Math.hypot(w, h)
      axes += line(-d, ry, d, ry) + line(-d, -ry, d, -ry) + line(0, 0, 0, height)
    } else if (
      ['radial', 'ellipse', 'vignette', 'twirl', 'focus', 'sphere'].includes(k) ||
      size === 'extent'
    ) {
      axes += '<ellipse cx="0" cy="0" rx="' + r + '" ry="' + ry + '"/>'
    } else if (k === 'square')
      axes += '<rect x="' + -r + '" y="' + -ry + '" width="' + 2 * r + '" height="' + 2 * ry + '"/>'
    else if (k === 'diamond') axes += '<path d="M' + r + ' 0L0 ' + ry + 'L' + -r + ' 0L0 ' + -ry + 'Z"/>'
    if (aspect) axes += line(0, 0, 0, height)
    if (!end) axes += line(-16 * scale, 0, 16 * scale, 0) + line(0, -16 * scale, 0, 16 * scale)
    return (
      '<g transform="translate(' +
      cx +
      ' ' +
      cy +
      ') rotate(' +
      angle +
      ')"><g fill="none" pointer-events="none"><g stroke="#191d46" stroke-width="' +
      3 * scale +
      '">' +
      axes +
      '</g><g stroke="white" stroke-width="' +
      1.8 * scale +
      '">' +
      axes +
      '</g></g>' +
      (end ? point('end', dist, 0) : '') +
      (aspect || band ? point('aspect', 0, height) : '') +
      (k === 'linear' ? point('start', -dist, 0) : '') +
      point('center', 0, 0, true) +
      '</g>'
    )
  }
  function dragAxis(l, { g, axis }, point, snap) {
    const { adj, p, x, y, cx, cy, a, size, item, base, angular, pattern, focus, band, r } = g
    const target = adj ? (l.params ||= {}) : p
    function put(key, n, lo, hi) {
      const f = item(key),
        m = f?.step || 0.1
      const val = pos(clip(Math.round(n / m) * m, f?.lo ?? lo, f?.hi ?? hi))
      target[key] = val
      const bind = (adj ? 'params.' : g.mask ? 'mask.' : '') + key
      for (const field of all('[data-pval="' + bind + '"]')) field.value = val
    }
    if (axis === 'center') {
      put(x, (point[0] * 100) / w, -100, 200)
      put(y, (point[1] * 100) / h, -100, 200)
    } else {
      let dx = point[0] - cx,
        dy = point[1] - cy
      const d = Math.hypot(dx, dy)
      if (axis === 'aspect') {
        const reach = Math.abs(dy * Math.cos(g.theta) - dx * Math.sin(g.theta))
        if (band) put(size, (reach * 100) / base(g.theta))
        else put('aspect', focus ? r / Math.max(1e-5, reach) : (100 * reach) / Math.max(1e-5, r), 1, 1000)
      } else {
        if (axis === 'start') {
          dx = -dx
          dy = -dy
        }
        let angle = (Math.atan2(dy, dx) * 180) / Math.PI
        if (snap) angle = Math.round(angle / 15) * 15
        if (angular) put(a, angle, -360, 360)
        if (size && !band)
          put(
            size,
            pattern ? d : (d * 100) / base((angle * Math.PI) / 180),
            pattern ? 2 : 0.1,
            pattern ? 2000 : 1000,
          )
      }
    }
  }
  return {
    fillPanel,
    gradientFields,
    bind,
    repaint,
    choose,
    reset() {
      index = 0
    },
    update,
    geometry,
    axesButton,
    handles,
    dragAxis,
  }
}
