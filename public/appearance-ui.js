// Appearance is edited on a private copy. Apply makes a single undo entry.
// A section that wasn't touched retains the individual values on each object.
function appearanceDialog(initial = '', adjust = false) {
  const quickBrush = initial === 'brush'
  if (quickBrush) initial = 'masks'
  const A = Appearance
  const items = current().filter((o) => !o.locked && !o.hidden),
    base = items[0]
  if (!base) return toast('Select unlocked layers first.')
  const shapes = items.every(A.shape)
  const { button: b, show, field: f, both, options, help } = LabUI
  const titles = { paints: 'Fills & strokes', masks: 'Masks', effects: 'Effects' }
  const titles2 = { fill: 'Fill', stroke: 'Stroke', ...A.masks, ...A.effects }
  const icons2 = {
    stroke: 'pen-line',
    fill: 'paint-bucket',
    linear: 'blend',
    radial: 'circle-dot',
    ellipse: 'circle',
    rect: 'square',
    path: 'spline',
    image: 'image',
    brush: 'paintbrush',
    live: 'contrast',
    shadow: 'layers',
    glow: 'sun',
    outline: 'scan',
    hue: 'palette',
    color: 'paint-bucket',
    blur: 'droplets',
    bevel: 'box',
    emboss: 'box',
    contrast: 'contrast',
    saturation: 'palette',
    brightness: 'sun',
  }
  const cap = (v) => v.charAt(0).toUpperCase() + v.slice(1).replaceAll('-', ' ')
  const choices = (a) => a.map((v) => [v, cap(v)])
  const first = (o) => {
    const a = clone(o.appearance || {})
    a.paints = shapes ? (a.paints ? A.validate({ paints: a.paints }, o).paints : A.legacy(o)) : []
    a.effects ??= []
    a.masks ??= []
    if (o.blur) a.effects.push(A.effect({ kind: 'blur', blur: o.blur }))
    if (o.shadow) a.effects.push(A.effect({ kind: 'shadow', ...o.shadow }))
    return a
  }
  let stacks = first(base),
    mode = initial || (shapes ? 'paints' : 'effects'),
    at = adjust ? stacks.effects.findLastIndex((v) => TonalAdjustments.is(v.kind)) : stacks[mode].length - 1
  if (quickBrush) at = stacks.masks.findLastIndex((m) => m.kind === 'brush' && !m.hidden)
  let dirty = new Set(),
    opacity = base.opacity ?? 1,
    blend = base.blend || 'normal',
    stopIndex = 0,
    zoom = 1,
    context = 'detail',
    compared = false,
    maskPreview = false,
    drag = null,
    valid = true
  let colorChanged = false,
    strokeChanged = false,
    resetPaints = false,
    widthChanged = false,
    activeField = '',
    hover = null
  const undo = [],
    redo = []
  const ui = show({
    name: 'Appearance',
    icon: 'blend',
    cls: 'ap',
    toolbar:
      b('undo', 'undo-2', '', 'Undo appearance change') +
      b('redo', 'redo-2', '', 'Redo appearance change') +
      '<span class="lab-divider"></span>' +
      b('copy', 'copy-plus', 'Save style', 'Keep this style in this browser') +
      b('styles', 'library', 'Styles', 'Apply or remove a saved style') +
      b(
        'clear',
        'eraser',
        'Clear',
        'Clear fills, strokes, masks and effects and return to the native style',
      ),
    left: '<div class="lab-side-head"><h3>Appearance</h3><span class="ap-target"></span></div><div class="lab-scroll" id="apStack"></div>',
    center:
      '<div class="ap-cbar lab-row"><div id="apScope"></div><div class="spacer"></div>' +
      b('compare', 'columns-2', 'Original', 'Toggle the unedited selection') +
      '<span class="lab-divider"></span>' +
      b('less', 'minus', '', 'Zoom out') +
      b('fit', 'scan', 'Fit') +
      b('more', 'plus', '', 'Zoom in') +
      '</div>' +
      '<div id="apPreview"><svg xmlns="http://www.w3.org/2000/svg" aria-label="Appearance preview"></svg></div>' +
      '<div id="apHelp" class="lab-help"></div>',
    right:
      '<div class="lab-side-head"><h3 id="apTitle"></h3></div><div class="lab-scroll" id="apPanel"></div>',
    bottom: b('cancelChanges', 'rotate-ccw', 'Reset', 'Reset this editor'),
    accept: 'Apply appearance',
  })
  const { query: q, all } = ui
  const svg = q('#apPreview svg'),
    panel = q('#apPanel')
  const go = (k) => q('[data-cmd="' + k + '"]')
  const list = () => stacks[mode],
    entry = () => list()[at]
  const toData = () =>
    JSON.stringify({
      stacks,
      mode,
      at,
      opacity,
      blend,
      dirty: [...dirty],
      colorChanged,
      strokeChanged,
      widthChanged,
      resetPaints,
    })
  let last = toData()
  const msg = () =>
    items.length === 1
      ? 'Apply keeps the artwork editable.'
      : 'Editing ' + items.length + ' layers. Only the sections you change will be shared.'
  const btn = (k, i, t) => b(k, i, '', t)
  const pick = (k, t, v, choices) => f(k, t, v, 'select', { choices })
  const range = (k, t, v, lo = 0, hi = 100, step = 1) => f(k, t, v, 'range', { min: lo, max: hi, step })
  const num = (k, t, v, min, max, step = 0.01) => f(k, t, v, 'number', { min, max, step })
  const hex = (k, t, v) => f(k, t, v, 'color')
  const cap01 = (v) => Math.min(1, Math.max(0, v))
  const round = (v) => Math.round(v * 100) / 100
  const check = (k, t, v) => f(k, t, v, 'check')
  const limit = (k) => ({ paints: 16, effects: 16, masks: 8 })[k]
  const heading = (v) =>
    v.name ||
    (v.kind === 'live'
      ? (v.range.innerBlur > 0 ? 'Band-pass detail' : EffectRange.names[v.range.channel]) + ' mask'
      : titles2[v.kind])
  const row = (body) => '<div class="lab-row ap-row">' + body + '</div>'
  const tileEditor = createTileEditor({
    q,
    ui,
    base,
    pick,
    b,
    both,
    hex,
    range,
    check,
    row,
    num,
    entry,
    items,
    record,
    redraw,
    help,
  })
  ui.files = (files) => tileEditor.file(entry(), files[0])
  const tones = createAdjustmentEditor({ q, b, both, help, pick, num, range, hex, round })
  const curves = createMaskCurveEditor({ q, b, num, both, help, pick, round, tones })
  const reach = createEffectRangeEditor({ q, b, pick, both, help, range, check, round, tones, curves })
  const fieldEditor = createPaintEditor({ q, b, btn, row, pick, both, hex, num, range, help, base })
  const brush = createBrushMaskEditor({ q, base, b, btn, row, pick, range, check, help, round })
  const activeBrush = () => brush.current(entry(), mode)
  const area = createAreaMaskEditor({
    ui,
    q,
    base,
    items,
    heading,
    pick,
    b,
    btn,
    check,
    help,
    icons2,
    state: () => ({ stacks, mode, at }),
    activate(k, i, source) {
      if (source) dirty.add(source)
      mode = k
      at = i
      maskPreview = compared = false
      brush.leave(k === 'masks' ? entry() : null)
      area.leave()
      reach.leave()
      if (k === 'effects') {
        if (entry().mask?.kind === 'brush') brush.action(entry(), mode, 'open')
        else area.enter()
      }
      record(mode)
      redraw(true)
      q('#apStack .current')?.scrollIntoView({ block: 'nearest' })
    },
  })
  const localArea = () => area.current(entry(), mode)
  const subject = () => localArea() || entry()
  const editingMask = () => mode === 'masks' || !!localArea()
  const selected = items.map((o) => o.id)
  const label = items.length > 1 ? items.length + ' layers' : layerCaption(base)
  q('.ap-target').textContent = label
  ui.dirty = () => dirty.size > 0
  ui.message(msg())
  function record(key, skip = false) {
    if (key) dirty.add(key)
    const now = toData()
    if (now !== last) {
      if (!skip) {
        undo.push(last)
        if (undo.length > 60) undo.shift()
      }
      redo.length = 0
      last = now
    }
    go('undo').disabled = !undo.length
    go('redo').disabled = !redo.length
  }
  function restore(value) {
    const a = JSON.parse(value)
    stacks = a.stacks
    mode = a.mode
    at = a.at
    blend = a.blend
    opacity = a.opacity
    dirty = new Set(a.dirty)
    colorChanged = a.colorChanged
    strokeChanged = a.strokeChanged
    resetPaints = a.resetPaints
    widthChanged = a.widthChanged
    stopIndex = 0
    activeField = ''
    last = value
    tones.restore(entry())
    if (!activeBrush()) brush.leave()
    if (!localArea()) area.leave()
    brush.resetSelection()
    redraw(true)
  }
  function history(forward) {
    const source = forward ? redo : undo,
      dest = forward ? undo : redo
    if (!source.length) return
    dest.push(toData())
    restore(source.pop())
  }
  function update(o) {
    const next = { ...o }
    if (dirty.has('opacity')) next.opacity = opacity
    if (dirty.has('blend')) {
      if (blend === 'normal') delete next.blend
      else next.blend = blend
    }
    const a = { ...o.appearance }
    for (const k of Object.keys(titles))
      if (dirty.has(k)) {
        if (stacks[k].length || (k === 'paints' && !resetPaints)) a[k] = clone(stacks[k])
        else delete a[k]
        if (k === 'effects') {
          delete next.shadow
          delete next.blur
        }
        if (k === 'paints') {
          for (const v of a.paints || [])
            if (v.primary) {
              if (v.kind === 'fill') {
                if (colorChanged) next.color = v.stops?.[0][1] || v.nodes?.[0].color || v.color
                if (v.type === 'solid') delete next.gradient
              } else {
                if (strokeChanged) next.stroke = v.stops?.[0][1] || v.nodes?.[0].color || v.color
                if (widthChanged) {
                  const w = v.width / A.strokeFactor(o)
                  if (w >= 0.1 && w <= 100) next.weight = w
                  else delete v.primary
                }
              }
            }
        }
      }
    if (Object.keys(a).length) next.appearance = A.validate(a, next)
    else delete next.appearance
    return next
  }
  function apply() {
    if (!valid || drag) return
    if (!dirty.size) return ui.close()
    const replacements = items.map(update)
    const checked = engine.validate({
      ...doc,
      things: doc.things.map((o) => (items.includes(o) ? replacements[items.indexOf(o)] : o)),
    })
    const replace = new Map(checked.things.filter((o) => selected.includes(o.id)).map((o) => [o.id, o]))
    ui.close()
    change(() => {
      doc.things = doc.things.map((o) => replace.get(o.id) || o)
    })
  }
  const stateColor = (v) => {
    if (v.map)
      return (
        'linear-gradient(90deg,' + v.map.map(([x, c]) => c + ' ' + round(100 * x) + '%').join(',') + ')'
      )
    if (v.nodes) return 'linear-gradient(90deg,' + v.nodes.map((n) => n.color).join(',') + ')'
    if (v.sources)
      return 'linear-gradient(90deg,' + [v.color, ...v.sources.map((n) => n.color)].join(',') + ')'
    if (v.stops?.length)
      return (
        'linear-gradient(90deg,' +
        FieldPaint.gradientStops(v)
          .map(
            ([p, c, a]) =>
              c +
              Math.round(255 * a)
                .toString(16)
                .padStart(2, '0') +
              ' ' +
              round(p * 100) +
              '%',
          )
          .join(',') +
        ')'
      )
    return v.color || ''
  }
  function stackUI() {
    const out = q('#apStack')
    const row = (v, i, k) =>
      '<div draggable="true" class="ap-item' +
      (k === mode && at === i ? ' current' : '') +
      '" data-section="' +
      k +
      '" data-index="' +
      i +
      '">' +
      btn('visible:' + k + ':' + i, v.hidden ? 'eye-off' : 'eye', v.hidden ? 'Show' : 'Hide') +
      '<button type="button" class="ap-choice" data-cmd="pick:' +
      k +
      ':' +
      i +
      '">' +
      (stateColor(v)
        ? '<i class="ap-sample" style="background:' + stateColor(v) + '"></i>'
        : ico(icons2[v.kind] || 'sliders-horizontal')) +
      '<span>' +
      (k === 'masks' && stacks.masks.slice(0, i).some((m) => !m.hidden)
        ? esc(A.combinations[v.combine || 'intersect']) + ' · '
        : '') +
      esc(heading(v)) +
      (v.range && v.kind !== 'live' ? ' · ' + esc(EffectRange.names[v.range.channel]) : '') +
      (v.mask
        ? ' · ' + esc(A.masks[v.mask.kind]) + (v.mask.hidden ? ' (off)' : '')
        : v.kind === 'brush'
          ? ' · ' + v.strokes.length
          : '') +
      (v.kind === 'stroke' ? ' · ' + round(v.width) + ' px' : '') +
      '</span><small>' +
      Math.round(v.opacity * 100) +
      '%</small></button></div>'
    out.innerHTML =
      Object.entries(titles)
        .filter(([k]) => shapes || k !== 'paints')
        .map(
          ([k, t]) =>
            '<div class="ap-block"><div class="lab-row"><button type="button" class="ap-label" data-cmd="pick:' +
            k +
            '">' +
            esc(t) +
            '</button><div class="spacer"></div>' +
            (k === 'paints'
              ? btn('add:paints:fill', 'paint-bucket', 'Add fill') +
                btn('add:paints:stroke', 'pen-line', 'Add stroke')
              : btn('menu:' + k, 'plus', 'Add ' + (k === 'masks' ? 'mask' : 'effect'))) +
            '</div>' +
            (k === 'paints'
              ? ''
              : '<select class="ap-add-select" aria-label="Add ' +
                (k === 'masks' ? 'mask' : 'effect') +
                '" data-bind="add:' +
                k +
                '"><option value="">Add ' +
                (k === 'masks' ? 'mask' : 'effect') +
                '…</option>' +
                options(
                  Object.entries(k === 'masks' ? A.masks : A.effects).filter(
                    ([kind]) => kind !== 'path' && !TonalAdjustments.is(kind),
                  ),
                ) +
                (k === 'effects'
                  ? '<optgroup label="Color adjustments">' +
                    options(Object.entries(TonalAdjustments.names)) +
                    '</optgroup>'
                  : '') +
                '</select>') +
            stacks[k]
              .map((v, i) => row(v, i, k))
              .reverse()
              .join('') +
            (k === 'paints' && !stacks.paints.length ? help('Add a fill or a stroke.') : '') +
            '</div>',
        )
        .join('') +
      '<div class="ap-block"><h4>Object</h4>' +
      pick('blend', 'Blend', blend, choices(A.modes)) +
      range('opacity', 'Opacity (%)', round(opacity * 100)) +
      '</div>'
    icons()
  }
  function coords(p, mask = false) {
    const prefix = 'v.'
    const fields = ['start', 'end'].map((k, i) =>
      both(
        ...['X', 'Y'].map((axis, j) =>
          num(
            prefix + k + '.' + j,
            (i ? 'End ' : 'Start ') + axis + ' (%)',
            round(p[k][j] * 100),
            -1000,
            1000,
          ),
        ),
      ),
    )
    const axes = p.stops ? GradientEdit.axes(p) : null
    return (
      (axes
        ? both(
            num('ramp.angle', 'Axis angle (°)', round(axes.angle), -360, 360),
            num('ramp.length', 'Length (%)', round(axes.length * 100), 0.01, 3000),
          )
        : '') +
      fields.join('') +
      row(
        b('reverse', 'arrow-right-left', p.stops ? 'Reverse colors' : 'Reverse') +
          b('horizontal', 'move-horizontal', 'Horizontal') +
          b('vertical', 'move-vertical', 'Vertical'),
      )
    )
  }
  function colors(v) {
    if (v.type === 'tile') return tileEditor.panel(v)
    if (v.nodes || v.sources) return fieldEditor.panel(v)
    const ramp = !!v.stops
    if (!ramp) {
      return (
        hex('v.color', 'Color', v.color) +
        (v.type === 'solid'
          ? ''
          : range('v.spacing', 'Repeat (px)', v.spacing, 2, 200, 0.5) +
            range('v.thickness', 'Thickness (px)', v.thickness, 0.1, 80, 0.1) +
            range('v.angle', 'Angle (°)', v.angle, -180, 180) +
            check('background', 'Include background', !!v.background) +
            (v.background ? hex('v.background', 'Background', v.background) : ''))
      )
    }
    const stops = v.stops
    stopIndex = Math.max(0, Math.min(stops.length - 1, stopIndex))
    const [where, c, a] = stops[stopIndex]
    return (
      '<div class="ap-stops"><div class="ap-track" style="background:' +
      stateColor(v) +
      '"></div>' +
      stops
        .map(
          ([x, ink], i) =>
            '<button type="button" data-cmd="stop:' +
            i +
            '" data-stop="' +
            i +
            '" title="Stop ' +
            (i + 1) +
            '" style="--ink:' +
            ink +
            ';left:' +
            x * 100 +
            '%" class="' +
            (i === stopIndex ? 'picked' : '') +
            '"></button>',
        )
        .join('') +
      '</div>' +
      row(
        btn('minusStop', 'minus', 'Remove stop') +
          '<span>Stop ' +
          (stopIndex + 1) +
          ' of ' +
          stops.length +
          '</span>' +
          btn('plusStop', 'plus', 'Add stop'),
      ) +
      hex('stop.color', 'Color', c) +
      range('stop.at', 'Position (%)', round(where * 100), 0, 100, 0.1) +
      range('stop.opacity', 'Stop opacity (%)', round(a * 100)) +
      (stopIndex < stops.length - 1 && v.interpolation !== 'step'
        ? range('stop.mid', 'Midpoint to next (%)', round((stops[stopIndex][3] ?? 0.5) * 100), 1, 99, 1)
        : '') +
      (['conical', 'spiral'].includes(v.type) ? row(b('closeRamp', 'repeat', 'Match end colors')) : '') +
      fieldEditor.options(v) +
      (['conical', 'spiral'].includes(v.type)
        ? ''
        : pick(
            'v.spread',
            'Outside stops',
            v.spread,
            ['pad', 'repeat', 'reflect'].map((k) => [k, k === 'pad' ? 'Extend' : cap(k)]),
          )) +
      (v.type === 'radial' ? range('v.radius', 'Aspect ratio', v.radius, 0.01, 10, 0.01) : '') +
      (v.type === 'conical' ? sweep(v) : '') +
      coords(v)
    )
  }
  function pen(v) {
    return (
      num('v.width', 'Stroke width (px)', v.width, 0.01, 500) +
      both(
        pick('v.side', 'Position', v.side, choices(['inside', 'center', 'outside'])),
        pick('v.join', 'Join', v.join, choices(['miter', 'round', 'bevel'])),
      ) +
      pick('v.cap', 'Line cap', v.cap, choices(['round', 'butt', 'square'])) +
      f('dash', 'Dash lengths (px)', v.dashes?.join(' ') || '', 'text', { placeholder: 'Solid' }) +
      (v.dashes ? num('v.phase', 'Dash offset (px)', v.phase || 0, -5000, 5000) : '')
    )
  }
  function paintPanel(v) {
    return (
      pick(
        'v.type',
        'Paint',
        v.type,
        A.paints.map((k) => [k, FieldPaint.titles[k] || cap(k)]),
      ) +
      (v.kind === 'stroke' ? pen(v) : '') +
      colors(v) +
      pick('v.blend', 'Blend', v.blend, choices(A.modes))
    )
  }
  function effectPanel(v) {
    if (v.kind === 'gradientOverlay')
      return (
        pick(
          'v.type',
          'Gradient',
          v.type,
          FieldPaint.ramps.map((k) => [k, FieldPaint.titles[k] || cap(k)]),
        ) +
        colors(v) +
        pick('v.blend', 'Blend with artwork', v.blend, choices(A.modes))
      )
    if (TonalAdjustments.is(v.kind)) return tones.panel(v)
    let html = ''
    if (v.color) html += hex('v.color', v.light ? 'Shade' : 'Color', v.color)
    if (v.light)
      html +=
        hex('v.light', 'Highlight', v.light) +
        check('v.separateLight', 'Independent highlight strength', v.lightOpacity != null) +
        (v.lightOpacity != null
          ? range('v.lightOpacity', 'Highlight (%)', round(v.lightOpacity * 100))
          : '')
    if (v.kind === 'color')
      html += pick('v.blend', 'Blend with artwork', v.blend || 'normal', choices(A.modes))
    if (v.x != null)
      html += both(num('v.x', 'Offset X (px)', v.x, -500, 500), num('v.y', 'Offset Y (px)', v.y, -500, 500))
    if (v.blur != null) html += range('v.blur', 'Blur (px)', v.blur, 0, 120, 0.25)
    if (v.kind === 'blur') html += check('v.preserveAlpha', 'Preserve transparency', !!v.preserveAlpha)
    if (v.spread != null) html += range('v.spread', 'Spread (px)', v.spread, 0, 100, 0.25)
    if (v.depth != null)
      html +=
        range('v.depth', 'Depth (px)', v.depth, 0.1, 120, 0.1) +
        range('v.angle', 'Lighting (°)', v.angle, -180, 180)
    if (v.kind === 'outline')
      html +=
        range('v.width', 'Width (px)', v.width, 0.1, 100, 0.1) +
        pick('v.side', 'Position', v.side, choices(['outside', 'center', 'inside']))
    if (v.amount != null)
      html +=
        v.kind === 'hue'
          ? range('v.amount', 'Angle (°)', v.amount, -360, 360)
          : range('v.amount', titles2[v.kind], v.amount, 0, 4, 0.02)
    return html
  }
  function chooseMask(replace) {
    const field = document.createElement('input')
    field.type = 'file'
    field.accept = 'image/png,image/jpeg,image/webp'
    field.onchange = () =>
      ui.event(async () => {
        const file = field.files?.[0]
        if (!file) return
        if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 12000000)
          throw Error('Choose a PNG, JPEG or WebP under 12 MB.')
        const src = 'data:' + file.type + ';base64,' + (await LabUI.fileBytes(file))
        const img = new Image()
        img.src = src
        await img.decode()
        if (img.naturalWidth * img.naturalHeight > 16000000)
          throw Error('Choose a mask up to 16 megapixels.')
        if (replace) {
          replace.src = src
          record('masks')
          redraw(true)
        } else add('masks', 'image', A.mask({ kind: 'image', src }))
      })
    field.click()
  }
  const levels = (v) =>
    v.levels || [
      [0, 1, 0.5],
      [1, 0, 0.5],
    ]
  function sweep(v) {
    return (
      both(
        num('v.aspect', 'Axis ratio', +(v.aspect ?? 1).toFixed(4), 0.01, 100),
        num('v.shear', 'Shear (°)', round(v.shear || 0), -89.9, 89.9),
      ) + row(check('v.reverse', 'Reverse sweep', v.reverse) + b('resetAxis', 'rotate-ccw', 'Reset axes'))
    )
  }
  function fadePanel(v) {
    const l = levels(v)
    return (
      (v.kind === 'radial'
        ? num('v.radius', 'Height to width (%)', round((v.radius ?? 1) * 100), 1, 1000)
        : '') +
      (v.kind === 'conical' ? sweep(v) : '') +
      (v.kind === 'spiral' ? range('v.turns', 'Turns', v.turns, -20, 20, 0.05) : '') +
      (v.resolution ? num('v.resolution', 'Shading resolution (px)', v.resolution, 64, 1536, 1) : '') +
      pick('v.interpolation', 'Transition', v.interpolation || 'srgb', [
        ['srgb', 'Smooth'],
        ['step', 'Hard steps'],
      ]) +
      (['conical', 'spiral'].includes(v.kind)
        ? ''
        : pick('v.spread', 'Outside stops', v.spread || 'pad', [
            ['pad', 'Extend'],
            ['repeat', 'Repeat'],
            ['reflect', 'Reflect'],
          ])) +
      check('v.extend', 'Extend beyond frame', !!v.extend) +
      '<h4>Visibility along fade</h4>' +
      (v.interpolation === 'step' && l.length === 2
        ? help('Add an intermediate stop for a second visibility band inside the fade.')
        : '') +
      l
        .map(
          ([x, y, mid], i) =>
            both(
              num('level.' + i + '.0', 'Position (%)', round(x * 100), 0, 100),
              num('level.' + i + '.1', 'Visible (%)', round(y * 100), 0, 100),
            ) +
            (i + 1 < l.length && v.interpolation !== 'step'
              ? range('level.' + i + '.2', 'Midpoint (%)', round(mid * 100), 1, 99, 1)
              : '') +
            (l.length > 2 ? b('removeLevel:' + i, 'minus', 'Remove stop ' + (i + 1)) : ''),
        )
        .join('') +
      (l.length < 20 ? b('addLevel', 'plus', 'Add stop') : '')
    )
  }
  function combine(v) {
    return stacks.masks.slice(0, at).some((m) => !m.hidden)
      ? pick(
          'v.combine',
          'Combine with masks below',
          v.combine || 'intersect',
          Object.entries(A.combinations),
        )
      : ''
  }
  function maskPanel(v, local = false) {
    return (
      area.controls(v, local) +
      (local
        ? f('v.name', 'Mask name', v.name || '', 'text', { maxlength: 80, placeholder: A.masks[v.kind] }) +
          range('v.opacity', 'Mask strength (%)', round(v.opacity * 100))
        : row(
            b(
              'maskPreview',
              maskPreview ? 'image' : 'scan',
              maskPreview ? 'Show artwork' : 'Show combined mask',
            ),
          ) +
          (combine(v) ||
            help(
              'The bottom visible mask defines the starting area. Add another mask to cut away or reveal more.',
            ))) +
      (v.kind === 'image'
        ? b('replaceMask', 'image', 'Replace image') +
          check('v.alpha', 'Use transparency only', v.alpha) +
          help(
            v.alpha ? 'Opaque areas show the layer.' : 'White areas show the layer. Black areas hide it.',
          )
        : '') +
      (v.kind === 'live' ? reach.panel(v, null, local) : '') +
      check('v.invert', 'Invert', v.invert) +
      range('v.feather', 'Feather (px)', v.feather, 0, 150, 0.25) +
      (v.kind === 'live'
        ? ''
        : v.start
          ? coords(v, true) + fadePanel(v)
          : both(
              num('v.x', 'Left (%)', round(v.x * 100), -10000, 10000),
              num('v.y', 'Top (%)', round(v.y * 100), -10000, 10000),
            ) +
            both(
              num('v.w', 'Width (%)', round(v.w * 100), 0.01, 100000),
              num('v.h', 'Height (%)', round(v.h * 100), 0.01, 100000),
            ) +
            (v.kind === 'rect' ? range('v.radius', 'Corners (%)', round(v.radius * 100), 0, 50) : '') +
            range('v.angle', 'Rotation (°)', ((v.angle + 540) % 360) - 180, -180, 180)) +
      area.transferActions(v, local) +
      (local ? row(b('area:remove', 'trash-2', 'Remove mask')) : '')
    )
  }
  function panelUI(reset = false) {
    const v = entry()
    const old = panel.scrollTop
    const nested = mode === 'effects' && (activeBrush() || localArea())
    q('#apTitle').textContent = v ? heading(v) + (nested ? ' · Mask' : '') : titles[mode]
    if (!v) {
      const corrections = adjust && mode === 'effects'
      if (corrections) q('#apTitle').textContent = 'Color adjustments'
      const add =
        mode === 'paints'
          ? { fill: 'Fill', stroke: 'Stroke' }
          : mode === 'masks'
            ? A.masks
            : corrections
              ? TonalAdjustments.names
              : A.effects
      panel.innerHTML =
        '<div class="ap-empty">' +
        help(
          corrections
            ? 'Adjust the displayed colors without changing source data.'
            : 'Choose an item to add it to the selected artwork.',
        ) +
        Object.entries(add)
          .filter(([k]) => k !== 'path')
          .map(([k, t]) => b('add:' + mode + ':' + k, icons2[k] || 'sliders-horizontal', t))
          .join('') +
        '</div>'
    } else {
      panel.innerHTML =
        (nested
          ? ''
          : row(
              btn('raise', 'arrow-up', 'Move up') +
                btn('lower', 'arrow-down', 'Move down') +
                btn('duplicate', 'copy-plus', 'Duplicate') +
                btn('remove', 'trash-2', 'Remove') +
                '<div class="spacer"></div>' +
                b('reset', 'rotate-ccw', 'Reset'),
            )) +
        (localArea()
          ? maskPanel(localArea(), true)
          : activeBrush()
            ? brush.panel(activeBrush(), mode === 'effects', mode === 'masks' ? combine(v) : '') +
              area.transferActions(activeBrush(), mode === 'effects')
            : f('v.name', 'Name', v.name || '', 'text', { maxlength: 80, placeholder: titles2[v.kind] }) +
              range(
                'v.opacity',
                mode === 'masks'
                  ? 'Mask strength (%)'
                  : v.lightOpacity != null
                    ? 'Shade (%)'
                    : 'Opacity (%)',
                round(v.opacity * 100),
              ) +
              (mode === 'paints'
                ? paintPanel(v)
                : mode === 'masks'
                  ? maskPanel(v)
                  : area.menu(v) + reach.panel(v, effectPanel)))
      if (!nested) {
        go('raise').disabled = at === list().length - 1
        go('lower').disabled = at === 0
        go('duplicate').disabled = list().length >= limit(mode)
      }
      if (subject()?.kind === 'live') {
        const mask = subject()
        reach.update(mask)
        const slot = localArea() && mask.range.source !== 'original' ? at : 0
        tones.load(
          mask,
          slot,
          () => {
            const source = update(base)
            if (!localArea()) source.appearance = { ...source.appearance, masks: [] }
            return TonalAdjustments.sampleFrame(source, geo.box([base]), slot)
          },
          () => ui.alive() && subject() === mask,
          () => reach.update(mask),
        )
      } else if (
        mode === 'effects' &&
        !nested &&
        (v.channels || v.kind === 'gradientMap' || reach.active(v))
      ) {
        const slot = reach.active(v) && v.range.source === 'original' ? 0 : at
        if (reach.active(v)) reach.update(v)
        tones.load(
          v,
          slot,
          () => TonalAdjustments.sampleFrame(update(base), geo.box([base]), slot),
          () => ui.alive() && entry() === v,
          reach.active(v) ? () => reach.update(v) : undefined,
        )
      } else tones.invalidate()
      if (go('minusStop')) go('minusStop').disabled = v.stops.length <= 2
      if (go('plusStop')) go('plusStop').disabled = v.stops.length >= 20
    }
    panel.scrollTop = reset ? 0 : old
    icons()
  }

  const initialData = toData()
  function pickEntry(k, i) {
    area.leave()
    reach.leave()
    brush.leave(k === 'masks' ? stacks.masks[i] : null)
    fieldEditor.reset()
    tones.invalidate()
    mode = k
    at = i
    stopIndex = 0
    activeField = ''
    last = toData()
  }
  function preview() {
    try {
      const changed = new Map(items.map((o) => [o, update(o)]))
      const results = compared ? items : items.map((o) => changed.get(o))
      const full = context === 'page'
      const box = full ? { x: 0, y: 0, w: doc.w, h: doc.h } : geo.box(items)
      const pad = full
        ? Math.max(box.w, box.h) * 0.025
        : Math.max(14, Math.max(box.w, box.h) * 0.12, ...results.map((o) => A.padding(o.appearance) + 6))
      const w = (box.w + 2 * pad) / zoom,
        h = (box.h + 2 * pad) / zoom
      svg.setAttribute('viewBox', [box.x + (box.w - w) / 2, box.y + (box.h - h) / 2, w, h].join(' '))
      const shown = full ? doc.things.map((o) => (compared ? o : changed.get(o) || o)) : results
      const bg = full
        ? '<rect width="' + doc.w + '" height="' + doc.h + '" fill="' + (doc.paper || '#ffffff') + '"/>'
        : ''
      const v = subject()
      const m = activeBrush()
      let handles = '',
        message = compared
          ? 'Original artwork. Select Original to return to the edited preview.'
          : 'Drag rows to reorder them within each section.'
      if (
        v &&
        !compared &&
        !v.hidden &&
        !m &&
        base.w &&
        base.h &&
        v.kind !== 'live' &&
        (v.start || v.nodes || v.sources || v.type === 'tile' || editingMask())
      ) {
        const z = Math.max(w / Math.max(1, svg.clientWidth), h / Math.max(1, svg.clientHeight))
        const guide = (d) =>
          '<path d="' +
          d +
          '" stroke="white" stroke-width="' +
          3 * z +
          '" fill="none"/><path d="' +
          d +
          '" stroke="#5534bf" stroke-width="' +
          1.25 * z +
          '" fill="none" stroke-dasharray="' +
          5 * z +
          ' ' +
          3 * z +
          '"/>'
        const handle = (p, k, c) =>
          '<circle cx="' +
          p[0] +
          '" cy="' +
          p[1] +
          '" r="' +
          6 * z +
          '" fill="' +
          c +
          '" stroke="white" stroke-width="' +
          3 * z +
          '"/><circle data-handle="' +
          k +
          '" tabindex="0" role="button" aria-label="Move ' +
          k +
          '" cx="' +
          p[0] +
          '" cy="' +
          p[1] +
          '" r="' +
          7 * z +
          '" fill="transparent" stroke="#5534bf" stroke-width="' +
          1.5 * z +
          '"/>'
        const point = ([x, y]) => [x * base.w, y * base.h]
        handles = '<g transform="' + brush.transform() + '" id="apHandleSpace">'
        if (editingMask()) {
          const drawing = area.overlay(v, handle, guide, z)
          handles += drawing.html
          message = drawing.message
        } else if (v.type === 'tile') {
          handles += tileEditor.overlay(v, handle, guide)
          message = 'Drag purple to move the pattern, white to resize, and gold to rotate.'
        } else if (v.nodes || v.sources) {
          const field = fieldEditor.overlay(v, point, handle, guide, z)
          handles += field.html
          message = field.message
        } else if (v.start) {
          const a = point(v.start),
            b = point(v.end)
          handles +=
            guide('M' + a.join(' ') + 'L' + b.join(' ')) +
            handle(a, 'start', v.stops?.[0][1] || '#5534bf') +
            handle(b, 'end', v.stops?.at(-1)[1] || '#ffffff')
          const circle = FieldPaint.sweepRing(v)
          if (circle) handles += guide(circle.path(point))
          if (v.stops)
            v.stops.forEach(([x, c], index) => {
              if (x > 0.001 && x < 0.999)
                handles += handle(
                  circle ? point(circle.point(x)) : [a[0] + x * (b[0] - a[0]), a[1] + x * (b[1] - a[1])],
                  'ramp-' + index,
                  c,
                )
            })
          message = 'Drag the two handles to position the ' + (v.stops ? 'gradient.' : 'fade.')
          if (v.stops && ['radial', 'conical'].includes(v.type)) {
            const end = point(FieldPaint.crossAxis(v))
            handles += guide('M' + a.join(' ') + 'L' + end.join(' ')) + handle(end, 'axis', '#efac37')
            message =
              v.type === 'conical'
                ? 'Drag gold to stretch, shear or reverse the sweep. Hold Shift to keep a right angle.'
                : 'Drag gold to change the height of the ellipse.'
          }
        }
        handles += '</g>'
      }
      if (m && !compared) {
        handles = brush.overlay(m)
        message = brush.message(m, mode)
      }
      if (items.length > 1 && handles) message += ' Handles are shown on the first layer.'
      q('#apHelp').textContent = compared || m ? message : reach.message(v) || tones.helpText(v) || message
      const maskOnly = !compared && localArea() && area.view() === 'area'
      const combined = !compared && localArea() && area.view() === 'combined' && !v.hidden
      const coverage =
        maskOnly || (!compared && (m ? brush.view() === 'mask' : maskPreview) && mode === 'masks' && v)
      if (coverage)
        q('#apHelp').textContent = 'White reveals the layer. Black hides it. Gray keeps partial coverage.'
      if (maskOnly)
        q('#apHelp').textContent =
          'White selects the effect area. This preview shows only the mask, even when it is off.'
      if (combined)
        q('#apHelp').textContent =
          'White selects where the mask and tone range overlap. Black leaves the artwork unchanged.'
      const showRange =
        combined ||
        (!compared &&
          (reach.showing(v) ||
            (mode === 'effects' && v?.mask && !v.mask.hidden && brush.view() === 'mask')))
      const liveView = () => {
        const sample = clone(changed.get(base))
        Object.assign(sample, { hidden: false, opacity: 1, blend: undefined })
        if (maskOnly) {
          const effect = sample.appearance.effects[at]
          delete effect.range
          effect.mask.hidden = false
          return svgThing(sample, false, { rangePreview: at })
        }
        return svgThing(sample, false, { livePreview: true })
      }
      const render = () =>
        coverage && (maskOnly ? v.kind === 'live' : LiveMasks.active(stacks.masks))
          ? liveView()
          : coverage
            ? `<g id="apCoverage" transform="${brush.transform()}">${A.maskView(base, maskOnly ? [{ ...v, hidden: false }] : stacks.masks, 'ap-coverage')}</g>`
            : showRange
              ? svgThing({ ...changed.get(base), blend: undefined, opacity: 1, hidden: false }, false, {
                  rangePreview: at,
                })
              : shown.map((o) => svgThing(o, false)).join('')
      svg.style.cursor =
        m && !compared
          ? brush.editing()
            ? 'move'
            : 'crosshair'
          : (v?.sources && fieldEditor.drawing()) || reach.picking(v) || tones.control(v)
            ? 'crosshair'
            : ''
      svg.innerHTML =
        bg +
        (drag || activeField ? FieldPaint.draft(render) : render()) +
        (m && !compared ? brush.front(m, mode) : '') +
        handles
      ui.message(msg())
      valid = true
      ui.wait(false)
    } catch (e) {
      valid = false
      ui.wait(true)
      ui.check(e)
    }
  }
  function redraw(reset = false) {
    stackUI()
    panelUI(reset)
    q('#apScope').innerHTML = LabUI.toggle(
      'scope:',
      [
        ['detail', 'Selection'],
        ['page', 'Figure'],
      ],
      context,
    )
    go('compare').classList.toggle('is-on', compared)
    go('compare').setAttribute('aria-pressed', String(compared))
    icons()
    record()
    preview()
  }
  function add(k, kind, v) {
    if (k === 'masks' && kind === 'image' && !v) {
      redraw()
      return chooseMask()
    }
    if (stacks[k].length >= limit(k)) throw Error('Use up to ' + limit(k) + ' ' + k + ' per object.')
    const a = v ? clone(v) : A.defaults(k, kind)
    if (v) delete a.primary
    if (k === 'paints') resetPaints = false
    if (k === 'paints' && !v && !stacks[k].some((p) => p.kind === a.kind)) {
      a.primary = true
      if (a.kind === 'stroke') strokeChanged = widthChanged = true
      else colorChanged = true
    }
    const idx = v ? at + 1 : stacks[k].length
    stacks[k].splice(idx, 0, a)
    area.leave()
    brush.leave(k === 'masks' ? a : null)
    reach.leave()
    mode = k
    at = idx
    stopIndex = 0
    record(mode)
    redraw(true)
    q('#apStack .current')?.scrollIntoView({ block: 'nearest' })
  }
  function moveEntry(k, from, to) {
    const l = stacks[k]
    if (from === to || to < 0 || to >= l.length) return
    l.splice(to, 0, l.splice(from, 1)[0])
    area.leave()
    reach.leave()
    brush.leave(k === 'masks' ? l[to] : null)
    mode = k
    at = to
    stopIndex = 0
    record(mode)
    redraw()
  }
  function edited(k, key, eventName, rerender = false) {
    compared = false
    const skip = activeField === key
    activeField = eventName === 'input' ? key : ''
    record(k, skip)
    if (rerender) return redraw()
    if (eventName === 'change' && k !== 'opacity' && k !== 'blend') stackUI()
    go('compare').classList.remove('is-on')
    go('compare').setAttribute('aria-pressed', 'false')
    preview()
  }
  function syncStops(v) {
    if (v.primary && v.color !== v.stops[0][1]) {
      if (v.kind === 'fill') colorChanged = true
      else strokeChanged = true
    }
    v.color = v.stops[0][1]
    if (q('.ap-track')) q('.ap-track').style.background = stateColor(v)
    all('#apPanel [data-stop]').forEach((el, i) => {
      const s = v.stops[i]
      if (!s) return
      el.style.setProperty('--ink', s[1])
      el.style.left = s[0] * 100 + '%'
    })
  }
  ui.field = (key, field, eventName) => {
    if (!q('#labOverlay').hidden) return
    if (key.startsWith('add:')) {
      if (eventName === 'change' && field.value) add(key.split(':')[1], field.value)
      return
    }
    if (['checkbox', 'select-one'].includes(field.type) && eventName === 'input') return
    const isNumber = ['range', 'number'].includes(field.type)
    if (
      isNumber &&
      (!Number.isFinite(field.valueAsNumber) ||
        field.validity.rangeOverflow ||
        field.validity.rangeUnderflow)
    ) {
      if (eventName === 'change') redraw()
      return
    }
    let val = isNumber ? field.valueAsNumber : field.type === 'checkbox' ? field.checked : field.value
    if (key === 'opacity' || key === 'blend') {
      if (key === 'opacity') opacity = cap01(val / 100)
      else blend = val
      return edited(key, key, eventName)
    }
    const v = subject()
    if (!v) return
    if (key === 'area.kind') {
      const next = A.changeMask(v, { kind: val })
      if (localArea()) entry().mask = next
      else list()[at] = next
      return edited(mode, key, eventName, true)
    }
    const [scope, name, axis] = key.split('.')
    let rebuild = false
    if (scope === 'dab') {
      const changed = brush.update(activeBrush(), name, val)
      if (changed) return edited(mode, key, eventName, eventName === 'change')
      if (eventName === 'change') panelUI()
      preview()
      return
    }
    if (scope === 'maskCurve') {
      const change = curves.field(v, name, val)
      if (change === 'view') return panelUI()
      return edited(mode, key, eventName, eventName === 'change')
    }
    if (scope === 'ramp') {
      try {
        v.end = GradientEdit.direction(v, { [name]: name === 'length' ? val / 100 : val })
        for (const [i, t] of v.end.entries()) q('[data-bind="v.end.' + i + '"]').value = round(t * 100)
      } catch (error) {
        if (eventName === 'change') {
          panelUI()
          throw error
        }
        return
      }
    } else if (scope === 'reach') rebuild = reach.edit(v, name, val)
    else if (scope === 'tone') {
      rebuild = tones.edit(v, name, axis, val, eventName === 'change')
      if (rebuild === 'panel') return panelUI()
    } else if (scope === 'level') {
      const l = (v.levels = levels(v))
      const i = +name,
        j = +axis
      l[i][j] = j === 0 ? Math.max(l[i - 1]?.[0] ?? 0, Math.min(l[i + 1]?.[0] ?? 1, val / 100)) : val / 100
      if (eventName === 'change') rebuild = true
    } else if (scope === 'tile') rebuild = tileEditor.edit(v, name, val)
    else if (scope === 'field') {
      rebuild = fieldEditor.edit(v, name, val)
      if (name === 'tool' || name === 'part') return redraw()
      if (v.nodes && name === 'color') {
        v.color = v.nodes[0].color
        if (v.primary) {
          if (v.kind === 'fill') colorChanged = true
          else strokeChanged = true
        }
      }
      if (name === 'color' && q('.fp-current')) q('.fp-current').style.setProperty('--fp-color', val)
      if (eventName === 'change' && ['x', 'y'].includes(name)) rebuild = true
    } else if (key === 'dash') {
      if (eventName !== 'change') return
      const parts = val.trim() ? val.trim().split(/[ ,]+/).map(Number) : []
      try {
        const clean = A.paint({ ...v, dashes: parts })
        list()[at] = clean
        rebuild = true
      } catch (e) {
        panelUI()
        throw e
      }
    } else if (key === 'background') {
      if (val) v.background = '#FFFFFF'
      else delete v.background
      rebuild = true
    } else if (scope === 'stop') {
      const l = v.stops
      if (name === 'color') l[stopIndex][1] = val
      if (name === 'opacity') l[stopIndex][2] = val / 100
      if (name === 'mid') l[stopIndex][3] = val / 100
      if (name === 'at') {
        const min = l[stopIndex - 1]?.[0] ?? 0,
          max = l[stopIndex + 1]?.[0] ?? 1
        const n = Math.max(min, Math.min(val / 100, max))
        l[stopIndex][0] = n
        field.value = round(n * 100)
        field.nextElementSibling.value = field.value
      }
      syncStops(v)
    } else if (scope === 'v') {
      if (axis != null) {
        v[name][Number(axis)] = val / 100
        if (v.stops && (name === 'start' || name === 'end')) {
          const spec = GradientEdit.axes(v)
          q('[data-bind="ramp.angle"]').value = round(spec.angle)
          q('[data-bind="ramp.length"]').value = round(spec.length * 100)
        }
      } else if (name === 'separateLight') {
        if (val) v.lightOpacity = v.opacity
        else delete v.lightOpacity
        rebuild = true
      } else if (name === 'type') {
        fieldEditor.reset()
        const next = { ...v, type: val }
        if (
          FieldPaint.ramps.includes(val) &&
          val !== 'linear' &&
          v.type === 'linear' &&
          v.start[0] === 0 &&
          v.start[1] === 0.5
        )
          next.start = [0.5, 0.5]
        if (val === 'linear' && v.type !== 'linear' && v.start?.[0] === 0.5 && v.start[1] === 0.5)
          next.start = [0, 0.5]
        list()[at] = v.kind === 'gradientOverlay' ? A.effect(next) : A.paint(next)
        stopIndex = 0
        rebuild = true
      } else {
        if (
          name === 'opacity' ||
          name === 'lightOpacity' ||
          (editingMask() && ['x', 'y', 'w', 'h', 'radius'].includes(name))
        )
          val /= 100
        if (name === 'color' && v.primary) {
          if (v.kind === 'fill') colorChanged = true
          else strokeChanged = true
        }
        if (name === 'width' && v.primary) widthChanged = true
        v[name] = val
        if (v.kind === 'live' && name === 'invert') reach.update(v)
        if (name === 'interpolation') rebuild = true
        if (name === 'name' && !localArea()) q('#apTitle').textContent = heading(v)
      }
    } else return
    edited(mode, key, eventName, rebuild)
  }
  const storeKey = 'cellfolio.appearances.1'
  function presets() {
    const out = []
    try {
      for (const p of JSON.parse(localStorage.getItem(storeKey) || '[]').slice(0, 100)) {
        if (
          typeof p.name !== 'string' ||
          p.name.length > 80 ||
          !A.modes.includes(p.blend) ||
          !Number.isFinite(p.opacity)
        )
          continue
        const stack = A.validate(p.stack, { kind: 'rect' })
        out.push({ name: p.name, stack, blend: p.blend, opacity: cap01(p.opacity) })
      }
    } catch {}
    return out
  }
  function storeStyles(l) {
    try {
      localStorage.setItem(storeKey, JSON.stringify(l))
    } catch {
      throw Error('The saved style library is full. Remove a style first.')
    }
  }
  function saveStyle() {
    const l = presets()
    ui.overlay(
      'Save style',
      f('apStyle', 'Style name', 'Style ' + (l.length + 1), 'text', { maxlength: 80 }) +
        help('This style will be available in other figures on this device. Existing names are updated.'),
      'Save style',
      (layer) => {
        const name = layer.querySelector('input').value.trim()
        if (!name) throw Error('Name this style.')
        const next = l.filter((p) => p.name !== name)
        if (next.length >= 100) throw Error('Remove a saved style first.')
        const stack = A.validate(stacks, { kind: 'rect' })
        if (!shapes || resetPaints) delete stack.paints
        next.unshift({ name, stack, blend, opacity })
        storeStyles(next)
        ui.message('Saved “' + name + '”.')
      },
    )
  }
  function styles() {
    const l = presets()
    if (!l.length) return ui.message('Use Save style to keep your first style on this device.')
    ui.overlay(
      'Saved styles',
      pick(
        'apStyle',
        'Style',
        0,
        l.map((p, i) => [i, p.name]),
      ) +
        row(b('deleteStyle', 'trash-2', 'Remove style')) +
        help(
          'Applying replaces the current masks, effects, blend and opacity. On shapes it also replaces stored paints.',
        ),
      'Use style',
      async (layer) => {
        const p = l[layer.querySelector('select').value]
        if (!p) throw Error('Choose a saved style.')
        const s = p.stack
        if (shapes && s.paints)
          await Promise.all(
            s.paints.filter((p) => p.source?.kind === 'icon').map((p) => loadIcon(p.source.key)),
          )
        if (!ui.alive()) return
        area.leave()
        reach.leave()
        brush.leave()
        stacks.effects = clone(s.effects || [])
        stacks.masks = clone(s.masks || [])
        if (shapes && s.paints) {
          stacks.paints = clone(s.paints)
          dirty.add('paints')
          colorChanged = strokeChanged = widthChanged = true
          resetPaints = false
        }
        opacity = p.opacity
        blend = p.blend
        for (const k of ['masks', 'effects', 'opacity', 'blend']) dirty.add(k)
        at = list().length - 1
        stopIndex = 0
        record()
        redraw(true)
      },
    )
  }
  ui.action = (cmd) => {
    const [key, k, i] = cmd.split(':')
    const v = subject()
    activeField = ''
    if (key === 'area' && entry()) {
      if (['edit', 'back', 'remove'].includes(k)) {
        brush.leave()
        reach.leave()
      }
      const result = area.action(entry(), k)
      if (!result) return
      if (result === 'changed') record(mode)
      compared = false
      return redraw(k === 'edit' || k === 'back' || k === 'remove')
    }
    if (key === 'dab' && v) {
      if (k === 'open') reach.leave()
      const change = brush.action(v, mode, k)
      if (change) record(mode)
      compared = false
      return redraw(k === 'open' || k === 'back')
    }
    if (key === 'reachCurve' && v?.range) {
      reach.action('stop')
      if (curves.action(v, k)) edited(mode, 'reachCurve', 'change', true)
      return
    }
    if (key === 'range' && v?.range) {
      reach.action(k)
      compared = false
      return redraw()
    }
    if (key === 'maskPreview') {
      maskPreview = !maskPreview
      compared = false
      return redraw()
    }
    if (key === 'accept') return apply()
    if (key === 'tone' && v) {
      if (!tones.action(v, k, i)) {
        panelUI()
        preview()
        return
      }
      return edited(mode, cmd, 'change', true)
    }
    if (key === 'tile' && v) return tileEditor.action(v, k)
    if (key === 'field' && v) {
      fieldEditor.action(v, k, i)
      if (!['pick', 'display', 'draw'].includes(k)) record(mode)
      return redraw()
    }
    if (key === 'undo' || key === 'redo') return history(key === 'redo')
    if (key === 'cancelChanges') {
      if (toData() !== initialData) {
        undo.push(toData())
        redo.length = 0
        restore(initialData)
      }
      return
    }
    if (key === 'clear') {
      area.leave()
      brush.leave()
      reach.leave()
      stacks = { masks: [], effects: [], paints: [] }
      resetPaints = true
      dirty = new Set(
        shapes
          ? ['paints', 'effects', 'masks', 'opacity', 'blend']
          : ['effects', 'masks', 'opacity', 'blend'],
      )
      opacity = 1
      blend = 'normal'
      at = -1
      stopIndex = 0
      record()
      redraw(true)
      return
    }
    if (key === 'copy') return saveStyle()
    if (key === 'styles') return styles()
    if (key === 'deleteStyle') {
      const l = presets()
      l.splice(Number(q('#labOverlay select').value), 1)
      storeStyles(l)
      ui.dismiss()
      styles()
      return
    }
    if (key === 'scope') {
      context = k
      zoom = 1
      redraw()
      return
    }
    if (key === 'compare') {
      compared = !compared
      redraw()
      return
    }
    if (['more', 'less', 'fit'].includes(key)) {
      zoom = key === 'fit' ? 1 : Math.max(0.15, Math.min(16, zoom * (key === 'more' ? 1.3 : 1 / 1.3)))
      preview()
      return
    }
    if (key === 'pick' || key === 'menu') {
      pickEntry(k, i == null ? -1 : Number(i))
      redraw(true)
      if (key === 'menu') {
        const field = q('select[data-bind="add:' + k + '"]')
        field.focus()
        try {
          field.showPicker?.()
        } catch {}
      }
      return
    }
    if (key === 'visible') {
      const row = stacks[k][i]
      row.hidden = !row.hidden
      record(k)
      redraw()
      return
    }
    if (key === 'add') return add(k, i)
    if (!v) return
    if (key === 'addLevel' || key === 'removeLevel') {
      const l = (v.levels = levels(v))
      if (key === 'addLevel' && l.length < 20) {
        let max = -1,
          at = 0
        for (let i = 0; i < l.length - 1; i++) {
          const gap = l[i + 1][0] - l[i][0]
          if (gap > max) {
            max = gap
            at = i
          }
        }
        const u = l[at],
          w = l[at + 1]
        l.splice(at + 1, 0, [u[0] + max * u[2], (u[1] + w[1]) / 2, 0.5])
        u[2] = 0.5
      } else if (key === 'removeLevel' && l.length > 2) l.splice(Number(k), 1)
      record(mode)
      redraw()
      return
    }
    if (key === 'replaceMask') return chooseMask(v)
    if (key === 'duplicate') return add(mode, v.kind, v)
    if (key === 'raise' || key === 'lower') return moveEntry(mode, at, at + (key === 'raise' ? 1 : -1))
    if (key === 'reset' || key === 'remove') brush.leave()
    if (key === 'remove') {
      list().splice(at, 1)
      at = Math.min(at, list().length - 1)
      stopIndex = 0
    } else if (key === 'reset') {
      list()[at] =
        v.kind === 'image'
          ? A.mask({ kind: 'image', src: v.src, matrix: v.matrix })
          : v.kind === 'path'
            ? A.mask({ kind: 'path', d: v.d, matrix: v.matrix, evenOdd: v.evenOdd })
            : A.defaults(mode, v.kind)
      if (v.primary) {
        list()[at].primary = true
        if (v.kind === 'stroke') strokeChanged = widthChanged = true
        else colorChanged = true
      }
      stopIndex = 0
    } else if (key === 'stop') {
      stopIndex = Number(k)
      panelUI()
      return
    } else if (key === 'plusStop') {
      const l = v.stops
      const j = stopIndex === l.length - 1 ? stopIndex - 1 : stopIndex
      const t = (l[j][0] + l[j + 1][0]) / 2
      l.splice(j + 1, 0, [t, ...FieldPaint.rampAt(l, t, v.interpolation)])
      stopIndex = j + 1
    } else if (key === 'minusStop') {
      v.stops.splice(stopIndex, 1)
      stopIndex = Math.min(stopIndex, v.stops.length - 1)
      syncStops(v)
    } else if (key === 'resetAxis' && (v?.type === 'conical' || v?.kind === 'conical')) {
      Object.assign(v, { aspect: 1, shear: 0, reverse: false })
    } else if (key === 'closeRamp') {
      const l = v.stops
      l[l.length - 1] = [1, l[0][1], l[0][2]]
      syncStops(v)
    } else if (key === 'reverse') {
      if (v.stops) {
        const l = v.stops
        v.stops = GradientEdit.reverse(l)
        stopIndex = l.length - stopIndex - 1
        syncStops(v)
      } else if (editingMask()) {
        const l = levels(v)
        v.levels = l
          .map(([t, a], i) => [1 - t, a, i === 0 ? 0.5 : Math.max(0.01, Math.min(0.99, 1 - l[i - 1][2]))])
          .reverse()
      } else [v.start, v.end] = [v.end, v.start]
    } else if (key === 'horizontal' || key === 'vertical') {
      v.start =
        (v.start && v.kind !== 'linear' && !v.stops) || (v.stops && v.type !== 'linear')
          ? [0.5, 0.5]
          : key === 'horizontal'
            ? [0, 0.5]
            : [0.5, 0]
      v.end = key === 'horizontal' ? [1, 0.5] : [0.5, 1]
    } else return
    record(mode)
    redraw()
  }
  ui.keys = (e) => {
    if (drag) return
    if (activeBrush()) {
      const command = brush.shortcut(e, activeBrush())
      if (command) {
        e.preventDefault()
        if (command === 'switch') brush.action(entry(), mode, command)
        if (brush.editing()) record(mode)
        return redraw()
      }
    }
    if ((e.metaKey || e.ctrlKey) && ['z', 'y'].includes(e.key.toLowerCase())) {
      e.preventDefault()
      history(e.shiftKey || e.key.toLowerCase() === 'y')
    }
  }
  function displace(key, v, old, dx, dy, e) {
    if (editingMask()) {
      const box = svg.viewBox.baseVal
      const z = Math.max(
        box.width / Math.max(1, svg.clientWidth),
        box.height / Math.max(1, svg.clientHeight),
      )
      return area.move(key, v, old, dx, dy, e, z)
    }
    if (v.type === 'tile') return tileEditor.move(v, key, old, dx, dy)
    if (v.sources || v.nodes) return fieldEditor.move(v, key, old, dx, dy)
    if (key === 'axis') {
      const initial = FieldPaint.crossAxis(old)
      return FieldPaint.updateAxis(v, [initial[0] + dx / base.w, initial[1] + dy / base.h], e.shiftKey)
    }
    if (key.startsWith('ramp-')) {
      const [x, y] = old.start,
        ax = (old.end[0] - x) * base.w,
        ay = (old.end[1] - y) * base.h
      const circle = FieldPaint.sweepRing(old)
      const t = circle
        ? circle.drag(old.stops[stopIndex][0], dx / base.w, dy / base.h)
        : old.stops[stopIndex][0] + (ax * dx + ay * dy) / Math.max(0.000001, ax * ax + ay * ay)
      v.stops[stopIndex][0] = Math.max(
        v.stops[stopIndex - 1]?.[0] ?? 0,
        Math.min(v.stops[stopIndex + 1]?.[0] ?? 1, t),
      )
      syncStops(v)
      return
    }
    if (key === 'start' || key === 'end') {
      v[key] = [
        Math.min(10, Math.max(-10, old[key][0] + dx / base.w)),
        Math.min(10, Math.max(-10, old[key][1] + dy / base.h)),
      ]
    }
  }
  panel.onpointerdown = (e) => {
    const v = entry(),
      track = q('.ap-track'),
      target = e.target.closest('[data-stop]')
    const curve = e.target.closest('#apLiveCurve svg')
    if (curve && !drag && e.button === 0 && subject()?.range?.curve) {
      const state = toData(),
        box = curve.getBoundingClientRect()
      if (!curves.begin(subject(), e, box)) return
      e.preventDefault()
      compared = false
      drag = { key: 'coverage', box, state, id: e.pointerId }
      panel.setPointerCapture(e.pointerId)
      if (state !== toData()) dirty.add(mode)
      preview()
      return
    }
    const chart = e.target.closest('#toneChart')
    if (v && chart && !drag && e.button === 0) {
      const state = toData(),
        box = chart.getBoundingClientRect()
      const op = tones.begin(v, e, box)
      if (!op) return
      e.preventDefault()
      compared = false
      drag = { key: 'tone', box, state, id: e.pointerId }
      panel.setPointerCapture(e.pointerId)
      panelUI()
      if (op !== 'pick') dirty.add(mode)
      preview()
      return
    }
    if (!track || !v?.stops || e.button !== 0 || drag || (!target && e.target !== track)) return
    const box = track.getBoundingClientRect()
    if (!target && v.stops.length >= 20) return
    e.preventDefault()
    const state = toData()
    if (target) stopIndex = +target.dataset.stop
    else {
      const t = cap01((e.clientX - box.left) / box.width)
      const row = [t, ...FieldPaint.rampAt(v.stops, t, v.interpolation)]
      stopIndex = v.stops.findIndex((v) => v[0] > t)
      if (stopIndex < 0) stopIndex = v.stops.length
      v.stops.splice(stopIndex, 0, row)
      dirty.add(mode)
      syncStops(v)
      panelUI()
      preview()
    }
    drag = { key: 'strip', box, state, id: e.pointerId, x: e.clientX, from: v.stops[stopIndex][0] }
    panel.setPointerCapture(e.pointerId)
  }
  panel.onkeydown = (e) => {
    if (
      e.target.id !== 'apLiveCurve' ||
      !subject()?.range?.curve ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      drag
    )
      return
    if (!curves.key(subject(), e)) return
    e.preventDefault()
    e.stopPropagation()
    edited(mode, 'reachCurve', 'change', true)
    q('#apLiveCurve')?.focus({ preventScroll: true })
  }
  panel.onpointermove = (e) => {
    if (drag?.key === 'coverage' && drag.id === e.pointerId) {
      curves.move(subject(), e, drag.box)
      dirty.add(mode)
      preview()
      return
    }
    if (drag?.key === 'tone' && drag.id === e.pointerId) {
      tones.move(entry(), e, drag.box)
      dirty.add(mode)
      preview()
      return
    }
    if (drag?.key !== 'strip' || drag.id !== e.pointerId) return
    const v = entry(),
      l = v.stops
    const t = drag.from + (e.clientX - drag.x) / drag.box.width
    l[stopIndex][0] = Math.max(l[stopIndex - 1]?.[0] ?? 0, Math.min(l[stopIndex + 1]?.[0] ?? 1, t))
    syncStops(v)
    dirty.add(mode)
    preview()
  }
  panel.onpointerup = (e) => {
    if (!['tone', 'strip', 'coverage'].includes(drag?.key) || drag.id !== e.pointerId) return
    const focus = drag.key === 'coverage'
    const moved = drag.state !== toData()
    drag = null
    if (moved) record(mode)
    redraw()
    if (focus) q('#apLiveCurve')?.focus({ preventScroll: true })
  }
  panel.onpointercancel = () => {
    if (!['tone', 'strip', 'coverage'].includes(drag?.key)) return
    const { state } = drag
    drag = null
    restore(state)
  }
  const samplePosition = (e) =>
    new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse())
  svg.onpointerleave = () => {
    brush.hover(null)
    tones.hover(entry(), null)
  }
  svg.onpointerdown = (e) => {
    const v = subject()
    if (activeBrush() && !compared) {
      const m = activeBrush()
      if (drag || v.hidden || m.hidden || ![0, 5].includes(e.button) || !q('#apBrushSpace')) return
      e.preventDefault()
      if (!base.w || !base.h) {
        q('#apHelp').textContent = 'Choose a layer with width and height.'
        return
      }
      const state = toData()
      try {
        const stroke = brush.begin(m, e)
        drag = { key: 'dab', id: e.pointerId, state, stroke }
        svg.setPointerCapture(e.pointerId)
        if (stroke.next) dirty.add(mode)
        preview()
        brush.hover(e)
      } catch (err) {
        ui.check(err)
      }
      return
    }
    if (!drag && e.button === 0 && !compared && reach.picking(v)) {
      e.preventDefault()
      const result = reach.sample(v, samplePosition(e))
      if (result === true) edited(mode, 'reach.pick', 'change', true)
      else q('#apHelp').textContent = result || 'Click a visible part of the first layer.'
      return
    }
    if (!drag && e.button === 0 && !compared && tones.control(v)) {
      const state = toData()
      if (!tones.startSample(v, samplePosition(e))) return
      e.preventDefault()
      drag = { key: 'toneSample', state, id: e.pointerId, y: e.clientY, old: clone(tones.list(v)) }
      svg.setPointerCapture(e.pointerId)
      if (state !== toData()) dirty.add(mode)
      panelUI()
      preview()
      return
    }
    const key = v?.sources && fieldEditor.drawing() ? 'mark' : e.target.dataset.handle
    if (!key || e.button !== 0 || !v || !q('#apHandleSpace')) return
    e.preventDefault()
    const inv = q('#apHandleSpace').getScreenCTM().inverse()
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(inv)
    const state = toData()
    if (v.sources || v.nodes) fieldEditor.begin(v, key, p)
    if (key.startsWith('ramp-')) stopIndex = +key.slice(5)
    drag = { key, p, inv, old: clone(v), state, id: e.pointerId }
    svg.setPointerCapture(e.pointerId)
    if (key === 'mark') {
      dirty.add(mode)
      preview()
    }
  }
  svg.onpointermove = (e) => {
    if (!drag && activeBrush() && !compared) return brush.hover(e)
    if (drag?.key === 'dab' && drag.id === e.pointerId) {
      const samples = e.getCoalescedEvents?.()
      for (const sample of samples?.length ? samples : [e]) brush.move(drag.stroke, sample)
      dirty.add(mode)
      preview()
      brush.hover(e)
      return
    }
    if (!drag && !compared && tones.control(entry())) return tones.hover(entry(), samplePosition(e))
    if (!drag || drag.id !== e.pointerId) return
    if (drag.key === 'toneSample') {
      tones.slide(entry(), drag.old, e.clientY - drag.y)
      if (drag.state !== toData()) dirty.add(mode)
      preview()
      return
    }
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(drag.inv)
    displace(drag.key, subject(), drag.old, p.x - drag.p.x, p.y - drag.p.y, e)
    dirty.add(mode)
    preview()
  }
  svg.onpointerup = (e) => {
    if (drag?.id !== e.pointerId) return
    if (drag.key === 'dab') brush.move(drag.stroke, e, true)
    const moved = drag.state !== toData()
    drag = null
    if (moved) record(mode)
    redraw()
  }
  svg.onpointercancel = () => {
    if (!drag) return
    const { state } = drag
    drag = null
    restore(state)
  }
  svg.onkeydown = (e) => {
    const key = e.target.dataset.handle
    if (!key || !['ArrowLeft', 'ArrowUp', 'ArrowDown', 'ArrowRight'].includes(e.key)) return
    e.preventDefault()
    const d = e.shiftKey ? 10 : 1
    displace(
      key,
      subject(),
      clone(subject()),
      d * ((e.key === 'ArrowRight') - (e.key === 'ArrowLeft')),
      d * ((e.key === 'ArrowDown') - (e.key === 'ArrowUp')),
      e,
    )
    record(mode)
    redraw()
    q('[data-handle="' + key + '"]')?.focus()
  }
  const shelf = q('#apStack')
  shelf.ondragstart = (e) => {
    const { section, index } = e.target.closest('.ap-item')?.dataset || {}
    if (!section) return
    hover = { section, index: Number(index) }
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', section)
  }
  shelf.ondragover = (e) => {
    const row = e.target.closest('.ap-item')
    if (!hover || row?.dataset.section !== hover.section) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    for (const n of all('.ap-drag')) n.classList.remove('ap-drag')
    row.classList.add('ap-drag')
  }
  shelf.ondrop = (e) => {
    const row = e.target.closest('.ap-item')
    if (!hover || row?.dataset.section !== hover.section) return
    e.preventDefault()
    const { section, index } = hover
    hover = null
    moveEntry(section, index, Number(row.dataset.index))
  }
  shelf.ondragend = () => {
    hover = null
    for (const n of all('.ap-drag')) n.classList.remove('ap-drag')
  }
  const observer = new ResizeObserver(() => {
    if (ui.alive() && !drag) preview()
  })
  observer.observe(svg)
  ui.events.signal.addEventListener('abort', () => observer.disconnect())
  if (quickBrush && at === -1 && stacks.masks.length < limit('masks')) add('masks', 'brush')
  else {
    brush.leave(mode === 'masks' ? entry() : null)
    redraw(true)
  }
}
acts.paintMask = () => appearanceDialog('brush')
acts.appearance = () => appearanceDialog()
acts.colorAdjustments = () => appearanceDialog('effects', true)
acts.effects = () => appearanceDialog('effects')
acts.shapeMask = () => {
  const selected = doc.things.filter((o) => sel.includes(o.id) && !o.hidden)
  const source = selected.filter(Appearance.shape).at(-1)
  if (selected.length < 2 || !source)
    return toast('Select artwork and a front rectangle, ellipse or curve to use as its mask.')
  try {
    const edited = engine.author.edit(
      doc,
      [
        {
          op: 'appearance',
          ids: selected.map((o) => o.id),
          options: { action: 'shapeMask', from: source.id, hideSource: true },
        },
      ],
      sel,
    )
    change(() => {
      doc = edited.doc
      sel = edited.selection
    })
    toast('Clipped to ' + layerCaption(source) + '. The original shape is hidden in Layers.')
  } catch (e) {
    toast(e.message)
  }
}
