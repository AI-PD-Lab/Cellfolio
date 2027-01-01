// Keep the next stroke separate from the selected stroke. A drag edits the
// private Appearance copy and becomes a single history entry on pointer-up.
function createBrushMaskEditor({ q, base, b, btn, row, pick, range, check, help, round }) {
  const B = BrushMask,
    A = Appearance
  const draft = { ...B.defaults }
  let local = false,
    index = -1,
    view = 'result',
    advanced = false,
    options = false
  const active = (v, mode) =>
    mode === 'masks' ? v?.kind === 'brush' : mode === 'effects' && local && v?.mask?.kind === 'brush'
  const current = (v, mode) => (active(v, mode) ? (mode === 'masks' ? v : v.mask) : null)
  const pen = (m) => m.strokes[index] || draft
  function leave(m) {
    local = false
    index = -1
    view = 'result'
    if (m?.kind === 'brush') draft.mode = B.flip(m.base)
  }
  function command(k, icon, label, pressed, more = '') {
    return b(
      'dab:' + k,
      icon,
      label,
      '',
      '',
      (pressed == null ? '' : 'aria-pressed="' + pressed + '" ') + more,
    )
  }
  const group = (...values) => '<div class="range-tabs">' + values.join('') + '</div>'
  const actions = (...values) => '<div class="range-actions">' + values.join('') + '</div>'
  const fold = (key, title, on) =>
    b(
      'dab:' + key,
      on ? 'chevron-up' : 'chevron-down',
      title,
      '',
      'ap-brush-fold',
      'aria-expanded="' + on + '"',
    )
  function effectPanel(v) {
    return actions(
      !v.mask || v.mask.kind === 'brush'
        ? command('open', 'paintbrush', v.mask ? 'Edit brush mask' : 'Paint mask')
        : command('view', 'scan', A.masks[v.mask.kind], view === 'mask'),
      ...(v.mask
        ? [
            btn(
              'dab:toggle',
              v.mask.hidden ? 'eye-off' : 'eye',
              v.mask.hidden ? 'Enable effect mask' : 'Disable effect mask',
            ),
            btn('dab:clear', 'trash-2', 'Remove effect mask'),
          ]
        : []),
    )
  }
  function panel(m, effect, combine) {
    if (!m.strokes[index]) index = -1
    const s = pen(m)
    const n = m.strokes.length
    const list = [
      [-1, 'New stroke'],
      ...m.strokes
        .map((t, i) => [
          i,
          'Stroke ' +
            (i + 1) +
            ' · ' +
            (t.mode === 'show' ? 'Reveal' : 'Hide') +
            ' · ' +
            round(t.size * B.short(base)) +
            ' px' +
            (t.hidden ? ' · Off' : ''),
        ])
        .reverse(),
    ]
    const label = effect ? 'Effect' : 'Layer'
    const rangeSize = Math.max(1, Math.min(600, round(B.short(base) * 0.75)))
    const diameter = round(s.size * B.short(base))
    let body = effect
      ? actions(
          command('back', 'arrow-left', 'Effect settings'),
          command('toggle', m.hidden ? 'eye-off' : 'eye', m.hidden ? 'Enable' : 'Disable'),
        )
      : ''
    body += group(
      command('show', 'paintbrush', 'Reveal', s.mode === 'show'),
      command('hide', 'eraser', 'Hide', s.mode === 'hide'),
    )
    body += group(
      ...[
        ['result', 'Result'],
        ['overlay', 'Overlay'],
        ['mask', 'Mask'],
      ].map(([id, name]) => command(id, '', name, view === id)),
    )
    if (m.hidden) body += help(label + ' mask is off. Enable it before painting.')
    body += pick('dab.stroke', 'Edit', index, list)
    if (index >= 0)
      body += row(
        b('dab:new', 'plus', 'New') +
          btn('dab:strokeToggle', s.hidden ? 'eye-off' : 'eye', s.hidden ? 'Show stroke' : 'Hide stroke') +
          btn('dab:up', 'arrow-up', 'Raise stroke') +
          btn('dab:down', 'arrow-down', 'Lower stroke') +
          btn('dab:duplicate', 'copy-plus', 'Duplicate stroke') +
          btn('dab:remove', 'trash-2', 'Delete stroke'),
      )
    body +=
      range('dab.size', 'Size (px)', diameter, Math.min(1, rangeSize), Math.max(rangeSize, diameter), 0.1) +
      range('dab.hardness', 'Hardness (%)', round(100 * s.hardness)) +
      range('dab.opacity', 'Stroke opacity (%)', round(100 * s.opacity)) +
      range('dab.flow', 'Flow (%)', round(100 * s.flow), 1)
    body += fold('advanced', 'Brush tip & pressure', advanced)
    if (advanced)
      body +=
        pick('dab.pressure', 'Pen pressure', s.pressure, [
          ['off', 'Ignore pressure'],
          ['size', 'Size'],
          ['flow', 'Flow'],
          ['both', 'Size and flow'],
        ]) +
        range('dab.aspect', 'Roundness (%)', round(100 * s.aspect), 5) +
        range('dab.angle', 'Angle (°)', s.angle, -180, 180) +
        range('dab.spacing', 'Spacing (%)', round(100 * s.spacing), 2, 200)
    body += fold('options', label + ' mask settings', options)
    if (options)
      body +=
        LabUI.field('dab.name', 'Mask name', m.name || '', 'text', {
          maxlength: 80,
          placeholder: 'Brush mask',
        }) +
        pick('dab.base', 'Start with', m.base, [
          ['show', 'Reveal all'],
          ['hide', 'Hide all'],
        ]) +
        check('dab.invert', 'Invert mask', m.invert) +
        range('dab.strength', 'Mask strength (%)', round(100 * m.opacity)) +
        range('dab.feather', 'Feather (px)', m.feather, 0, 150, 0.25) +
        combine +
        (n ? actions(command('empty', 'eraser', 'Clear strokes')) : '') +
        (effect ? actions(command('clear', 'trash-2', 'Remove mask')) : '')
    return (
      '<div class="ap-mask-brush">' +
      body +
      help(
        'X switches tools. [ and ] change size. Select a stroke to change its settings or drag it to a new position.',
      ) +
      '</div>'
    )
  }
  function action(v, mode, key) {
    if (key === 'open') {
      const add = !v.mask
      if (add) v.mask = A.mask({ kind: 'brush', base: 'hide' })
      leave(v.mask)
      local = true
      return add
    }
    if (key === 'back') {
      leave()
      return false
    }
    if (key === 'clear') {
      delete v.mask
      leave()
      return true
    }
    if (key === 'toggle') {
      v.mask.hidden = !v.mask.hidden
      return true
    }
    if (key === 'view') {
      view = view === 'mask' ? 'result' : 'mask'
      return false
    }
    const m = current(v, mode)
    if (!m) return false
    const s = pen(m),
      l = m.strokes
    if (key === 'new') index = -1
    else if (key === 'advanced') advanced = !advanced
    else if (key === 'options') options = !options
    else if (['mask', 'overlay', 'result'].includes(key)) view = key
    else if (['show', 'hide', 'switch'].includes(key)) {
      s.mode = key === 'switch' ? B.flip(s.mode) : key
      return index >= 0
    } else if (key === 'empty') {
      index = -1
      l.length = 0
      return true
    } else if (index >= 0) {
      if (key === 'remove') {
        l.splice(index, 1)
        index = -1
      } else if (key === 'duplicate') {
        if (l.length >= B.maxStrokes || pointCount(m) + s.points.length > B.maxPoints)
          throw Error('This mask is full. Start a new mask.')
        l.splice(++index, 0, structuredClone(s))
      } else if (key === 'strokeToggle') s.hidden = !s.hidden
      else if (key === 'up' || key === 'down') {
        const target = index + (key === 'up' ? 1 : -1)
        if (!l[target]) return false
        l.splice(target, 0, l.splice(index, 1)[0])
        index = target
      } else return false
      return true
    }
    return false
  }
  function update(m, k, value) {
    if (k === 'stroke') {
      index = Number(value)
      return false
    }
    if (k === 'base') {
      m.base = value
      draft.mode = B.flip(value)
      return true
    }
    if (k === 'name') {
      if (value.trim()) m.name = value
      else delete m.name
      return true
    }
    if (k === 'strength') {
      m.opacity = value / 100
      return true
    }
    if (k === 'invert' || k === 'feather') {
      m[k] = value
      return true
    }
    const s = pen(m)
    s[k] =
      k === 'size'
        ? clamp(value / B.short(base), 0.0001, 4)
        : ['pressure', 'angle'].includes(k)
          ? value
          : value / 100
    return index >= 0
  }
  const transform = () =>
    `translate(${base.x} ${base.y}) rotate(${base.rot} ${base.w / 2} ${base.h / 2})` +
    PlaneStudio.transform(base) +
    (base.flipY && ['text', 'equation', 'rect', 'ellipse'].includes(base.kind)
      ? ' translate(0 ' + base.h + ') scale(1 -1)'
      : '')
  function overlay(m) {
    const s = pen(m)
    const tip = (B.short(base) * s.size) / 2
    const color = s.mode === 'hide' ? '#d33561' : '#087b70'
    const edge = ' vector-effect="non-scaling-stroke" fill="none" pointer-events="none" '
    const ellipse = `<ellipse rx="${tip}" ry="${tip * s.aspect}" transform="rotate(${s.angle})" ${edge}`
    const cursor = `<g id="apBrushCursor" visibility="hidden">${ellipse} stroke="white" stroke-width="3"/>${ellipse} stroke="${color}" stroke-width="1.5"/><circle r="1" fill="${color}"/></g>`
    const path =
      index < 0
        ? ''
        : `<path d="M${s.points.map(([x, y]) => x * base.w + ' ' + y * base.h).join('L')}" ${edge} stroke="#542fbe" stroke-width="2" stroke-dasharray="4 2"/><circle cx="${s.points[0][0] * base.w}" cy="${s.points[0][1] * base.h}" r="2" stroke="#542fbe" fill="white" ${edge.replace('fill="none"', '')}/>`
    return `<g transform="${transform()}" id="apBrushSpace" pointer-events="none">${path}${cursor}</g>`
  }
  function front(m, mode) {
    if (view !== 'overlay') return ''
    const layer = mode === 'masks'
    return `<g transform="${transform()}" opacity=".38" pointer-events="none">${A.overlayMask(base, { ...m, hidden: false, invert: layer ? !m.invert : m.invert }, 'ap-brush-overlay', layer ? '#e82e67' : '#01b9b3')}</g>`
  }
  const pointCount = (m) => m.strokes.reduce((n, s) => n + s.points.length, 0)
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))
  const unit = (v) => Math.round(clamp(v, -2, 3) * 1e5) / 1e5
  const at = (e, inv) => new DOMPoint(e.clientX, e.clientY).matrixTransform(inv)
  const coord = (e, p) => [
    unit(p.x / base.w),
    unit(p.y / base.h),
    ...(e.pointerType === 'pen' && e.pressure > 0 ? [round(e.pressure)] : []),
  ]
  function hover(e) {
    const el = q('#apBrushCursor')
    if (!el) return
    el.setAttribute('visibility', e ? 'visible' : 'hidden')
    if (!e) return
    const p = at(e, q('#apBrushSpace').getScreenCTM().inverse())
    el.setAttribute('transform', `translate(${p.x} ${p.y})`)
  }
  function begin(m, e) {
    const inv = q('#apBrushSpace').getScreenCTM().inverse()
    const p = at(e, inv)
    if (index >= 0) return { inv, p, move: m.strokes[index], points: m.strokes[index].points }
    const limit = Math.min(B.maxStroke, B.maxPoints - pointCount(m))
    if (m.strokes.length >= B.maxStrokes || limit < 1)
      throw Error('This mask is full. Start another mask to continue painting.')
    const next = { ...draft, points: [coord(e, p)] }
    if (e.altKey || e.button === 5) next.mode = B.flip(next.mode)
    m.strokes.push(next)
    return { inv, p, next, limit }
  }
  function move(d, e, final = false) {
    const p = at(e, d.inv)
    if (d.move) {
      d.move.points = d.points.map(([x, y, ...rest]) => [
        unit(x + (p.x - d.p.x) / base.w),
        unit(y + (p.y - d.p.y) / base.h),
        ...rest,
      ])
      return
    }
    const l = d.next.points
    if (l.length >= d.limit) return
    const a = coord(e, p),
      b = l[l.length - 1]
    if (
      Math.hypot((a[0] - b[0]) * base.w, (a[1] - b[1]) * base.h) <
      (final ? 0.001 : Math.max(0.15, B.short(base) * d.next.size * 0.018))
    )
      return
    if (final && a.length === 2 && b.length === 3) a.push(b[2])
    l.push(a)
  }
  function shortcut(e, m) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.matches('input:not([type=range]),textarea,select'))
      return null
    if (e.key.toLowerCase() === 'x') return 'switch'
    if (e.key === '[' || e.key === ']') {
      const s = pen(m)
      s.size = clamp(
        s.size * (e.key === '[' ? 1 / 1.18 : 1.18),
        Math.min(1, 1 / B.short(base)),
        Math.max(0.75, s.size),
      )
      return 'size'
    }
    return null
  }
  const message = (m, mode) =>
    m.hidden
      ? 'Enable the mask to paint.'
      : index >= 0
        ? 'Drag to move this stroke. Choose New to continue painting.'
        : (pen(m).mode === 'show' ? 'Reveal' : 'Hide') +
          (mode === 'effects' ? ' the effect' : ' the layer') +
          ' by dragging. Hold Alt or Option to switch temporarily.'
  return {
    leave,
    resetSelection: () => {
      index = -1
    },
    active,
    current,
    panel,
    effectPanel,
    action,
    update,
    transform,
    overlay,
    front,
    hover,
    begin,
    move,
    shortcut,
    message,
    editing: () => index >= 0,
    view: () => view,
  }
}
