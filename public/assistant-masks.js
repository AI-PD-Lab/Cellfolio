// Chat names an area or a stroke. Positions are resolved on the user's layer.
// The review never needs a mask's path, image, name or pressure samples.
const AssistantMasks = (() => {
  const keys = [
    'addMask',
    'updateMask',
    'copyMask',
    'moveMask',
    'shiftMask',
    'shiftStroke',
    'updateStroke',
    'duplicateStroke',
    'moveStroke',
  ]
  const accepts = (o) => keys.includes(o.action)
  const shapes = ['rect', 'ellipse', ...FieldPaint.ramps, 'live']
  const properties =
    'kind opacity invert feather x y w h radius start end angle levels extend range resolution aspect shear reverse turns spread interpolation'
  const pen = 'size hardness flow opacity aspect angle spacing pressure mode'
  const strokeActions = ['shiftStroke', 'updateStroke', 'duplicateStroke', 'moveStroke']
  const fields = {
    addMask: 'values',
    updateMask: 'values',
    copyMask: 'toSection to',
    moveMask: 'toSection to',
    shiftMask: 'values',
    shiftStroke: 'stroke values',
    updateStroke: 'stroke values',
    duplicateStroke: 'stroke',
    moveStroke: 'stroke to',
  }
  const guide = {
    usage:
      'Use section masks for a layer mask or effects for the mask on an effect. Use zero-based index and stroke. Number from one in replies. Do not send stroke paths, image bytes, hidden settings or mask replacements.',
    addMask:
      'Use values.kind rect, ellipse, live, or a fade such as linear, radial, mirror, diamond, square, spiral or conical. A live mask uses range with channel luminance, hue, red, green, blue, alpha, chroma or detail. Use low and high 0–1 with soft falloff. Detail may have innerBlur 0 to below blur in px. Hue uses center, radius and soft in degrees. Use curve of [input,coverage] 0–1 pairs and interpolation smooth or linear. Append a layer mask without an index or choose one unmasked effect by index.',
    updateMask: properties,
    updateStroke: pen,
    movement:
      'shiftMask or shiftStroke take values {dx,dy} in page pixels. moveStroke reorders to the zero-based to slot. duplicateStroke makes an independent copy.',
    transfer:
      'copyMask or moveMask with toSection masks appends a layer mask. Use toSection effects with to for an unmasked effect.',
  }
  const summary = (m) => ({
    kind: m.kind,
    opacity: m.opacity,
    feather: m.feather,
    invert: m.invert,
    ...(m.start ? { extend: !!m.extend } : {}),
    ...(m.strokes ? { strokeCount: m.strokes.length } : {}),
    ...(m.kind === 'live'
      ? { range: { ...m.range, ...(m.range.curve ? { curve: m.range.curve.map((v) => v.slice()) } : {}) } }
      : {}),
  })
  function check(condition, message = 'Choose an editable mask or stroke.') {
    if (!condition) throw Error(message)
  }
  function only(o, allowed) {
    check(
      o &&
        typeof o === 'object' &&
        !Array.isArray(o) &&
        Object.keys(o).length > 0 &&
        Object.keys(o).every((k) => allowed.split(' ').includes(k)),
      'This mask proposal includes unsupported settings.',
    )
  }
  function validate(o) {
    check(accepts(o))
    const { action, section, index, stroke, values, to, toSection } = o
    only(o, 'action section index ' + fields[action])
    const slot = (i, max) => Number.isInteger(i) && i >= 0 && i < max
    check(section === 'masks' || section === 'effects')
    if (action === 'addMask' && section === 'masks') check(index === undefined)
    else check(slot(index, section === 'masks' ? 8 : 16))
    if (strokeActions.includes(action)) check(slot(stroke, 128))
    if (action === 'moveStroke') check(slot(to, 128))
    if (action === 'updateStroke') only(values, pen)
    if (action === 'addMask' || action === 'updateMask') {
      only(values, properties)
      if (action === 'addMask' || Object.hasOwn(values, 'kind'))
        check(shapes.includes(values.kind), 'Use an ellipse, rectangle, fade or live mask.')
      if (Object.hasOwn(values, 'range')) {
        check(
          values.range && (values.kind == null || values.kind === 'live'),
          'Choose a live mask to select a range.',
        )
        Appearance.mask({ kind: 'live', range: values.range })
      }
      if (action === 'addMask') Appearance.changeMask(Appearance.mask({ kind: values.kind }), values)
    }
    if (action === 'shiftMask' || action === 'shiftStroke') {
      only(values, 'dx dy')
      check(Object.values(values).every(Number.isFinite), 'Give a distance in pixels.')
    }
    if (action === 'copyMask' || action === 'moveMask') {
      check(
        toSection === 'masks'
          ? section === 'effects' && to === undefined
          : toSection === 'effects' && slot(to, 16),
      )
    }
  }
  function onLayer(layer, o) {
    check(layer && !layer.hidden && !layer.locked, 'Select an unlocked layer.')
    const { section, index, action, stroke } = o
    const a = layer.appearance || {}
    const item = a[section]?.[index]
    const m = section === 'effects' ? item?.mask : item
    if (action === 'addMask') {
      if (section === 'effects')
        check(item && !item.hidden && !item.mask, 'Choose a visible effect without a mask.')
    } else {
      check(
        item && !item.hidden && m && !m.hidden,
        'Choose a visible mask. Number masks and effects from one at the bottom of their lists.',
      )
      if (strokeActions.includes(action)) {
        const row = m.strokes?.[stroke]
        check(row && !row.hidden, 'Choose a visible brush stroke, counting from one.')
        if (action === 'moveStroke')
          check(m.strokes[o.to] && !m.strokes[o.to].hidden, 'Choose a visible destination stroke.')
      }
      if (o.toSection === 'effects') {
        const target = a.effects?.[o.to]
        check(
          target && !target.hidden && !target.mask,
          'Choose a visible destination effect without a mask.',
        )
      }
    }
  }
  const clean = (s) =>
    s
      .toLowerCase()
      .trim()
      .replace(/[\u2010-\u2015\u2212]/g, '-')
      .replace(/^(?:(?:can|could|would) you |please )+/, '')
      .replace(/[.!]+$/, '')
      .replace(/\s+/g, ' ')
      .replace(
        /\b(first|second|third|fourth|fifth) (?:layer )?(mask|effect|adjustment|stroke)\b/g,
        (_, n, k) => k + ' ' + ('first second third fourth fifth'.split(' ').indexOf(n) + 1),
      )
      .replace(/\b(?:my|the|this|a|an|selected)\s+/g, '')
      .replace(/\b(?:degrees?|deg)\b/g, '°')
      .replace(/\bpixels?\b/g, 'px')
      .replace(/\badjustment\b/g, 'effect')
      .replace(/\b(mask|effect|stroke) (?:number |#)\s*(\d+)/g, '$1 $2')
      .replace(/\blayer mask\b/g, 'mask')
      .replace(/\bbrush stroke\b/g, 'stroke')
      .replace(/\bmask (?:on|of|for|from) effect (\d+)/g, 'effect $1 mask')
      .replace(/\beffect (\d+)(?:'s|’s) mask\b/g, 'effect $1 mask')
      .replace(/\bstroke (\d+) (?:on|of|in|from) ((?:effect \d+ )?mask(?: \d+)?)\b/g, '$2 stroke $1')
      .replace(/\bstroke (\d+) (?:on|of|in|from) effect (\d+)\b/g, 'effect $2 mask stroke $1')
      .replace(/\s+/g, ' ')
      .trim()
  function intent(value) {
    const s = clean(value)
    if (
      !/^(?:add|give|use|apply|set|change|make|limit|restrict|mask|invert|feather|rotate|turn|move|shift|nudge|copy|duplicate|soften|resize|paint|fade|reverse|reorder|extend|clip|confine)\b/.test(
        s,
      )
    )
      return false
    if (
      /\b(?:segmentation|binary|threshold|binarize|macro|batch|track|plot|chart|histogram|particles?|dilation|erode|dilate|contours?|mask to selection|icon|symbol|drawing of|template|diagram|photo mask)\b|["“”\u2192?]|->|=>/.test(
        s,
      )
    )
      return false
    return /\bmask\b|\b(?:linear|radial|conical|spiral|mirror|mirrored|diamond|square) fade\b|\bstroke \d+\b(?!\s*(?:px|pt|mm|%))|\beffect \d+ to (?:left|right|upper|lower|top|bottom) half\b/.test(
      s,
    )
  }
  function existing(o, ref, stroke) {
    const a = o.appearance || {}
    const choices = []
    const add = (m, section, index) => {
      if (m && !m.hidden && (!stroke || m.kind === 'brush')) choices.push({ section, index, m })
    }
    if (ref?.startsWith('effect ')) {
      const i = +ref.split(' ')[1] - 1
      if (!a.effects?.[i]?.hidden) add(a.effects?.[i]?.mask, 'effects', i)
    } else if (ref && /\d/.test(ref)) {
      const i = +ref.split(' ')[1] - 1
      add(a.masks?.[i], 'masks', i)
    } else {
      a.masks?.forEach((m, i) => add(m, 'masks', i))
      if (!ref)
        a.effects?.forEach((e, i) => {
          if (!e.hidden) add(e.mask, 'effects', i)
        })
    }
    check(
      choices.length === 1,
      'Name one visible mask, for example “mask 1” or “effect 2 mask”. Count from the bottom of each list.',
    )
    return choices[0]
  }
  const kinds = {
    ellipse: 'ellipse',
    elliptical: 'ellipse',
    circle: 'ellipse',
    circular: 'ellipse',
    rectangle: 'rect',
    rectangular: 'rect',
    ...Object.fromEntries(FieldPaint.ramps.map((k) => [k, k])),
    mirrored: 'mirror',
  }
  function region(name, o) {
    const kind = kinds[name]
    if (FieldPaint.ramps.includes(kind)) return { kind }
    check(kind)
    const circle = /^circ/.test(name)
    const size = 0.68 * Math.min(o.w, o.h)
    const w = circle ? size / o.w : 0.7,
      h = circle ? size / o.h : 0.7
    return { kind, x: (1 - w) / 2, y: (1 - h) / 2, w, h }
  }
  function rangeFor(raw) {
    let s = raw.replace(/^live /, '').replace(/^(?:luminosity|luma|luminance)\b/, 'brightness')
    if (s === 'live') s = 'highlights'
    if (s === 'highlight' || s === 'shadow' || s === 'midtone') s += 's'
    if (/^(?:red|orange|yellow|green|cyan|teal|blue|purple|violet|magenta|pink)$/.test(s)) s += ' hues'
    const channel = s.match(
      /^(brightness|red channel|green channel|blue channel|chroma|alpha|opacity|hue)(?: range)?$/,
    )
    if (channel) {
      const key = channel[1].split(' ')[0]
      return EffectRange.defaults(key === 'brightness' ? 'luminance' : key === 'opacity' ? 'alpha' : key)
    }
    const band = s.match(
      /^(band[ -]?pass(?: detail)?|detail|fine details?|edges?)(?: (?:between |from |at )?(\d+(?:\.\d+)?)\s*(?:px)?(?: to | and | *- *)(\d+(?:\.\d+)?)\s*px)?$/,
    )
    if (band) {
      const pair = band[2] != null || band[1].startsWith('band')
      return {
        channel: 'detail',
        low: pair ? 0.04 : 0.08,
        high: 1,
        soft: pair ? 0.04 : 0.07,
        innerBlur: band[2] != null ? +band[2] : pair ? 1.5 : 0,
        blur: band[3] != null ? +band[3] : pair ? 6 : 5,
      }
    }
    return AssistantTones.restriction(s)
  }
  function describeRange(r) {
    if (r.curve) return EffectRange.names[r.channel] + ' · ' + r.curve.length + ' curve points'
    if (r.channel === 'hue') return 'hues within ' + r.radius + '° of ' + r.center + '°'
    if (r.channel === 'detail') return 'detail between ' + (r.innerBlur || 0) + ' and ' + r.blur + ' px'
    return EffectRange.names[r.channel] + ' ' + Math.round(r.low * 255) + '–' + Math.round(r.high * 255)
  }
  function liveProposal(s) {
    const t = s
      .replace(
        /^(add|apply|use) (?:live )?(band[ -]?pass|detail) mask ((?:between |from |at )?[\d.]+\s*(?:px)?(?: to | and | *- *)[\d.]+\s*px)(.*)$/,
        '$1 $2 $3 mask$4',
      )
      .replace(/^add live mask (?:for|of|using) (.+)$/, 'add $1 mask')
      .replace(/^add (?:live )?mask (?:for|of|using) (.+)$/, 'add $1 mask')
      .replace(/^mask (?:layer|selection) (?:to|by|for) (.+)$/, 'add $1 mask')
    const m = /^(?:add|use|apply) (.+?) mask(?: (?:to|on|for) (layer|selection|effect \d+))?$/.exec(t)
    if (!m) return null
    const range = rangeFor(m[1])
    if (!range) return null
    const local = m[2]?.startsWith('effect ')
    return {
      action: 'addMask',
      section: local ? 'effects' : 'masks',
      ...(local ? { index: +m[2].split(' ')[1] - 1 } : {}),
      values: { kind: 'live', range },
    }
  }
  function revise(v, text) {
    const transfer = /^(?:set|change) target (?:to|for) (.+)$/.exec(text)
    if (transfer) {
      const range = rangeFor(transfer[1])
      if (range) return { range: { ...range, source: v.source } }
    }
    const band = /^(?:set|change) target (?:band|detail) (?:between |from |to )?(.+)$/.exec(text)
    if (band) {
      const range = rangeFor('band pass ' + band[1])
      if (range && v.channel === 'detail')
        return { range: { ...v, blur: range.blur, innerBlur: range.innerBlur } }
    }
    const pt =
      /^(?:set|move) (?:point (\d+) (?:of |on |in )?target|target (?:curve )?point (\d+)) to (\d+(?:\.\d+)?)\s*%(?: (?:strength|coverage))?$/.exec(
        text,
      )
    if (pt) {
      const curve = structuredClone(v.curve || EffectRange.points(v))
      const i = +(pt[1] || pt[2]) - 1
      check(
        curve[i] && +pt[3] <= 100,
        'Choose a mask point from 1 to ' + curve.length + ' and coverage from 0 to 100%.',
      )
      curve[i][1] = +pt[3] / 100
      return { range: { ...v, curve } }
    }
    const style =
      /^(?:set|change|make) target (?:curve|interpolation)(?: to)? (linear|straight|smooth)$/.exec(text)
    if (style)
      return {
        range: {
          ...v,
          curve: v.curve || EffectRange.points(v),
          interpolation: style[1] === 'smooth' ? 'smooth' : 'linear',
        },
      }
    return null
  }
  function proposal(o, s) {
    const half = s.match(
      /^(?:limit|restrict|apply) effect (\d+) to (left|right|top|bottom|upper|lower) half$/,
    )
    if (half) {
      const d = half[2],
        horizontal = ['left', 'right'].includes(d)
      const flipped = !!o.flipY && ['text', 'equation', 'rect', 'ellipse'].includes(o.kind)
      return {
        action: 'addMask',
        section: 'effects',
        index: +half[1] - 1,
        values: {
          kind: 'rect',
          x: d === 'right' ? 0.5 : 0,
          y: !horizontal && /^(?:bottom|lower)$/.test(d) !== flipped ? 0.5 : 0,
          w: horizontal ? 0.5 : 1,
          h: horizontal ? 1 : 0.5,
        },
      }
    }
    s = s.replace(/^(soften|feather) edges of /, '$1 ')
    const feathered = s.match(/^(.+) with (\d+(?:\.\d+)?)\s*px (?:of )?(?:feather|feathering)$/)
    if (feathered && /^(?:add|use|apply|give|mask) /.test(s)) {
      const opt = proposal(o, feathered[1])
      if (opt?.action === 'addMask') return { ...opt, values: { ...opt.values, feather: +feathered[2] } }
      return null
    }
    s = s
      .replace(/^give (effect \d+|layer) (.+)$/, 'add $2 to $1')
      .replace(/^mask (effect \d+|layer) with (.+)$/, 'add $2 mask to $1')
      .replace(/^add (radial|linear) fade mask to /, 'add $1 fade to ')
    const live = liveProposal(s)
    if (live) return live
    const add = s.match(
      /^(?:add|use|apply) (rectangular|rectangle|ellipse|elliptical|circle|circular|linear|radial|conical|spiral|mirror|mirrored|diamond|square) (?:fade(?: mask)?|mask)(?: (?:to|on|for) (layer|selection|effect \d+))?$/,
    )
    if (add) {
      const local = add[2]?.startsWith('effect ')
      return {
        action: 'addMask',
        section: local ? 'effects' : 'masks',
        ...(local ? { index: +add[2].split(' ')[1] - 1 } : {}),
        values: region(add[1], o),
      }
    }
    const transfer = s.match(/^(move|copy) ((?:effect \d+ )?mask(?: \d+)?) to (effect \d+|layer)$/)
    if (transfer) {
      const { section, index } = existing(o, transfer[2])
      const local = transfer[3] !== 'layer'
      return {
        action: transfer[1] + 'Mask',
        section,
        index,
        toSection: local ? 'effects' : 'masks',
        ...(local ? { to: +transfer[3].split(' ')[1] - 1 } : {}),
      }
    }
    const pattern =
      /\b(?:(effect \d+ mask|mask(?: \d+(?!\s*(?:px|°|%)))?) )?stroke (\d+)\b|\b(effect \d+ mask|mask(?: \d+(?!\s*(?:px|°|%)))?)\b/
    const match = s.match(pattern)
    if (!match) return null
    const stroke = match[2] === undefined ? null : +match[2] - 1
    const { m, section, index } = existing(o, match[1] || match[3], stroke !== null)
    const base = { section, index, ...(stroke !== null ? { stroke } : {}) }
    const text = s.replace(pattern, 'target')
    const update = (values) => ({
      ...base,
      action: stroke === null ? 'updateMask' : 'updateStroke',
      values,
    })
    if (m.start && stroke === null) {
      if ((text === 'reverse target sweep' || text === 'reverse sweep of target') && m.kind === 'conical')
        return update({ reverse: !m.reverse })
      if (m.kind === 'spiral') {
        const spin = text.match(/^(?:set|change|make) target(?: turns)?(?: to)? (-?\d+(?:\.\d+)?) turns?$/)
        if (spin) return update({ turns: +spin[1] })
      }
      const style = text.match(/^(?:set|change|make) target(?: transition)?(?: to)? (hard steps|smooth)$/)
      if (style) return update({ interpolation: style[1] === 'smooth' ? 'srgb' : 'step' })
      const outside = text.match(
        /^(?:set|change|make) target(?: outside stops)?(?: to)? (repeat|reflect|extend)$/,
      )
      if (outside) return update({ spread: outside[1] === 'extend' ? 'pad' : outside[1] })
      if (
        /^(?:extend target (?:beyond|outside|past) (?:frame|shape|bounds|edge)|extend target (?:over|across) (?:stroke|outline))$/.test(
          text,
        )
      )
        return update({ extend: true })
      if (/^(?:clip|confine|limit) target (?:to|inside) (?:frame|shape|bounds)$/.test(text))
        return update({ extend: false })
    }
    if (m.kind === 'live' && stroke === null) {
      const patch = revise(m.range, text)
      if (patch) return update(patch)
    }
    const shift = text.match(
      /^(?:move|shift|nudge) target (?:(left|right|up|down)(?: by)? (\d+(?:\.\d+)?)\s*(?:px)?|(?:by )?(\d+(?:\.\d+)?)\s*(?:px)? (?:to )?(left|right|up|down))$/,
    )
    if (shift) {
      const dir = shift[1] || shift[4],
        n = Number(shift[2] || shift[3])
      return {
        ...base,
        action: stroke === null ? 'shiftMask' : 'shiftStroke',
        values: ['left', 'right'].includes(dir)
          ? { dx: dir === 'left' ? -n : n }
          : { dy: dir === 'up' ? -n : n },
      }
    }
    const main = text
      .replace(/^(set|change) ([a-z]+) of target /, '$1 target $2 ')
      .replace(
        /^(set|make|change) target(?: to| at)? (\d+(?:\.\d+)?)\s*% (opacity|strength|hardness|flow|roundness|spacing|width|height)$/,
        '$1 target $3 $2%',
      )
    const percent = main.match(
      /^(?:set|change|make) target (opacity|strength|hardness|flow|roundness|spacing|width|height)(?: to| at)? (\d+(?:\.\d+)?)\s*%$/,
    )
    if (percent) {
      const prop = percent[1],
        n = Number(percent[2]) / 100
      if (prop === 'opacity' || prop === 'strength') return update({ opacity: n })
      if (stroke !== null && ['hardness', 'flow', 'roundness', 'spacing'].includes(prop))
        return update({ [prop === 'roundness' ? 'aspect' : prop]: n })
      if (stroke === null && m.w && ['width', 'height'].includes(prop)) {
        const [p, k] = prop === 'width' ? ['x', 'w'] : ['y', 'h']
        return update({ [k]: n, [p]: m[p] + (m[k] - n) / 2 })
      }
    }
    const turn = main.match(
      /^(?:rotate|turn|set|change) target(?: angle)?(?: by| to)? (-?\d+(?:\.\d+)?)\s*°?$/,
    )
    if (turn && (/^(?:rotate|turn)/.test(main) || / angle|°/.test(main)) && (stroke !== null || m.w)) {
      const previous = stroke === null ? m : m.strokes[stroke]
      check(previous, 'Choose a visible stroke.')
      const relative = /^(rotate|turn)/.test(main) && !main.includes(' to ')
      return update({ angle: (Number(turn[1]) + (relative ? previous.angle : 0)) % 360 })
    }
    if (stroke !== null) {
      if (text === 'duplicate target') return { ...base, action: 'duplicateStroke' }
      const order = text.match(/^(?:move|reorder) target (?:to (?:position |slot |stroke )?)(\d+)$/)
      if (order) return { ...base, action: 'moveStroke', to: +order[1] - 1 }
      const size = main.match(
        /^(?:set|make|change|resize) target(?: size| width| diameter)?(?: to)? (\d+(?:\.\d+)?)\s*px(?: wide)?$/,
      )
      if (size) return update({ size: +size[1] / BrushMask.short(o) })
      const pressure = main.match(
        /^(?:make|set|change) target (?:pen )?pressure(?: to)? (off|size|flow|both|size and flow)$/,
      )
      if (pressure) return update({ pressure: pressure[1] === 'size and flow' ? 'both' : pressure[1] })
      const mode = main.match(/^(?:make|set|change) target(?: to)? (hide|reveal|show)$/)
      if (mode) return update({ mode: mode[1] === 'hide' ? 'hide' : 'show' })
    } else {
      if (text === 'invert target' || text === 'reverse target') return update({ invert: !m.invert })
      const feather = main.match(
        /^(?:set|change|feather|soften) target(?: feather| feathering)?(?: by| to)? (\d+(?:\.\d+)?)\s*px$/,
      )
      if (feather && /feather|soften/.test(main)) return update({ feather: +feather[1] })
      const shape = text.match(
        /^(?:set|make|change|turn) target(?: to| into)? (rectangle|rectangular|ellipse|elliptical|linear|radial|conical|spiral|mirror|mirrored|diamond|square)(?: fade| mask)?$/,
      )
      if (shape) return update({ kind: kinds[shape[1]] })
      if (
        /^(?:set|make|change|turn) target(?: to| into)? (?:circle|circular)(?: mask)?$/.test(text) &&
        ['rect', 'ellipse'].includes(m.kind)
      ) {
        const d = Math.min(m.w * o.w, m.h * o.h),
          w = d / o.w,
          h = d / o.h
        return update({ kind: 'ellipse', x: m.x + (m.w - w) / 2, y: m.y + (m.h - h) / 2, w, h })
      }
    }
    return null
  }

  const hint = (text) => ({ text, used: true, actions: ['appearance'] })
  function suggest(c, raw, env) {
    if (!intent(raw)) return null
    if (
      c.scope !== 'selected' ||
      c.omitted ||
      !c.layers.length ||
      c.layers.some((l) => l.locked) ||
      c.layers.length > 48
    )
      return hint('Select up to 48 unlocked layers to preview this mask change.')
    const s = clean(raw)
    if (
      /\b(?:never|ignore|without|avoid|except|unless|not|instead|also|delete|remove|hide layer|reset)\b|don['’]t/.test(
        s,
      )
    )
      return hint('Ask for one mask change at a time. Try “Feather mask 1 by 6 px”.')
    const commands = []
    const labels = new Set()
    try {
      for (const { ref } of c.layers) {
        const o = env.doc?.things.find((t) => t.id === env.refs?.get(ref))
        check(o && !o.hidden && !o.locked, 'Select visible unlocked artwork.')
        const options = proposal(o, s)
        if (!options)
          return hint(
            'Try “Add a live mask for highlights”, “Move stroke 2 up 12 px” or “Copy mask 1 to effect 2”.',
          )
        validate(options)
        onLayer(o, options)
        const target = { ...o }
        Appearance.edit(target, options)
        if (JSON.stringify(target.appearance) === JSON.stringify(o.appearance)) continue
        const name =
          options.section === 'effects'
            ? 'effect ' + (options.index + 1)
            : options.index == null
              ? 'layer'
              : 'layer mask ' + (options.index + 1)
        const mask = options.section === 'effects' ? 'the mask on ' + name : name
        const word = options.stroke != null ? 'stroke ' + (options.stroke + 1) + ' on ' + name : mask
        const delta = options.values?.dx || options.values?.dy
        const direction = options.values?.dx ? (delta < 0 ? 'left' : 'right') : delta < 0 ? 'up' : 'down'
        const distance = ' ' + direction + ' ' + Math.abs(delta) + ' px'
        const details = () =>
          Object.entries(options.values)
            .flatMap(([k, n]) => {
              if (k === 'kind') return [Appearance.masks[n].toLowerCase()]
              if (k === 'range') return [describeRange(n)]
              if (k === 'angle') return [n + '°']
              if (k === 'size') return [Math.round(n * BrushMask.short(o) * 100) / 100 + ' px diameter']
              if (k === 'interpolation') return [n === 'step' ? 'hard steps' : 'smooth transition']
              if (k === 'reverse') return [n ? 'reversed sweep' : 'forward sweep']
              if (k === 'turns') return [n + ' turns']
              if (k === 'spread') return [n === 'pad' ? 'extended stops' : n + ' stops']
              if (k === 'extend') return [n ? 'extended beyond frame' : 'limited to frame']
              if (k === 'invert') return [n ? 'inverted' : 'normal']
              if (k === 'feather') return [n + ' px feather']
              if (['opacity', 'flow', 'hardness', 'spacing', 'w', 'h', 'aspect'].includes(k))
                return [
                  Math.round(n * 10000) / 100 +
                    '% ' +
                    ({ w: 'width', h: 'height', aspect: 'roundness' }[k] || k),
                ]
              if (k === 'pressure') return ['pressure ' + n]
              if (k === 'mode') return [n === 'show' ? 'reveal' : 'hide']
              return []
            })
            .join(', ')
        const destination =
          options.toSection === 'effects' ? 'effect ' + (options.to + 1) : 'a new layer mask'
        const summary = {
          addMask: () =>
            Appearance.masks[options.values.kind] +
            (options.values.range ? ' for ' + describeRange(options.values.range) : '') +
            ' on ' +
            name,
          updateMask: () => 'Set ' + mask + ' to ' + details(),
          shiftMask: () => 'Move ' + word + distance,
          shiftStroke: () => 'Move ' + word + distance,
          updateStroke: () => 'Set ' + word + ' to ' + details(),
          duplicateStroke: () => 'Duplicate ' + word,
          moveStroke: () => 'Reorder ' + word + ' to position ' + (options.to + 1),
          copyMask: () => 'Copy ' + mask + ' to ' + destination,
          moveMask: () => 'Move ' + mask + ' to ' + destination,
        }
        labels.add(summary[options.action]())
        const same = commands.find((c) => JSON.stringify(c.options) === JSON.stringify(options))
        if (same) same.ids.push(ref)
        else commands.push({ op: 'appearance', ids: [ref], options })
      }
    } catch (error) {
      return hint(error.message)
    }
    if (!commands.length) return hint('The selected masks already use those settings.')
    const count = commands.reduce((n, c) => n + c.ids.length, 0)
    return {
      text:
        [...labels].join(', ') +
        '. Review ' +
        (count === 1 ? 'the selected layer' : count + ' layers') +
        ' before applying. Source pixels stay unchanged.',
      commands,
      used: true,
    }
  }
  return { summary, guide, accepts, validate, onLayer, intent, suggest }
})()
