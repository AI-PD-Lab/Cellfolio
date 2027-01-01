// A shared, declarative appearance stack. Values are checked before any SVG is
// generated. Paths, transforms, colors and filter primitives never accept markup.
const Appearance = (() => {
  const modes = [
    'normal',
    'multiply',
    'screen',
    'overlay',
    'darken',
    'lighten',
    'color-dodge',
    'color-burn',
    'hard-light',
    'soft-light',
    'difference',
    'exclusion',
    'hue',
    'saturation',
    'color',
    'luminosity',
  ]
  const paints = ['solid', ...FieldPaint.ramps, 'mesh', 'diffusion', 'tile', 'hatch', 'dots', 'grid']
  const effects = {
    shadow: 'Outer shadow',
    innerShadow: 'Inner shadow',
    glow: 'Outer glow',
    innerGlow: 'Inner glow',
    outline: 'Outline',
    blur: 'Gaussian blur',
    color: 'Color overlay',
    gradientOverlay: 'Gradient overlay',
    bevel: 'Bevel',
    emboss: 'Emboss',
    saturation: 'Saturation',
    brightness: 'Brightness',
    contrast: 'Contrast',
    hue: 'Hue shift',
    ...TonalAdjustments.names,
  }
  const masks = {
    linear: 'Linear fade',
    radial: 'Radial fade',
    conical: 'Conical fade',
    mirror: 'Mirrored fade',
    diamond: 'Diamond fade',
    square: 'Square fade',
    spiral: 'Spiral fade',
    rect: 'Rectangle',
    ellipse: 'Ellipse',
    path: 'Curve',
    image: 'Image mask',
    brush: 'Brush mask',
    live: 'Live mask',
  }
  const combinations = {
    intersect: 'Intersect',
    add: 'Add',
    subtract: 'Subtract',
    xor: 'Exclude overlap',
    replace: 'Replace',
  }
  const parts = ['paints', 'effects', 'masks']
  const shape = (o) => ['rect', 'ellipse', 'path'].includes(o?.kind)
  const check = (v, m = 'Check the appearance settings.') => {
    if (!v) throw Error(m)
  }
  const obj = (v, names) => {
    check(v && typeof v === 'object' && !Array.isArray(v))
    for (const k of Object.keys(v))
      check(names.split(' ').includes(k), 'Unknown appearance setting “' + k.slice(0, 40) + '”.')
  }
  const n = (v, lo = 0, hi = 1) => {
    check(Number.isFinite(v) && v >= lo && v <= hi, 'Use values from ' + lo + ' to ' + hi + '.')
    return v
  }
  const index = (v, arr, append = false) => {
    check(
      Number.isInteger(v) && v >= 0 && v < arr.length + Number(append),
      'Choose an existing entry in this stack.',
    )
    return v
  }
  const color = (v) => {
    check(typeof v === 'string' && /^#[a-f\d]{6}$/i.test(v), 'Choose a six-digit hex color.')
    return v
  }
  const bool = (v) => {
    check(typeof v === 'boolean')
    return v
  }
  const pick = (v, list) => {
    check(list.includes(v), 'Choose a valid appearance option.')
    return v
  }
  const arr = (values, len, lo, hi) => {
    check(Array.isArray(values) && values.length === len)
    return values.map((x) => n(x, lo, hi))
  }
  const label = (v) => {
    check(typeof v === 'string' && v.length <= 80, 'Use a layer name of at most 80 characters.')
    return v
  }
  function shared(v) {
    return {
      ...(v.name ? { name: label(v.name) } : {}),
      ...(v.hidden != null ? { hidden: bool(v.hidden) } : {}),
      opacity: n(v.opacity ?? 1),
    }
  }
  function stops(v, fallback) {
    const l = v ?? fallback
    check(Array.isArray(l) && l.length >= 2 && l.length <= 20, 'Choose 2–20 color stops.')
    return l.map((p, i) => {
      check(
        Array.isArray(p) && p.length >= 2 && p.length <= 4 && (!i || p[0] >= l[i - 1][0]),
        'Put gradient stops in order.',
      )
      return [n(p[0]), color(p[1]), n(p[2] ?? 1), ...(p.length === 4 ? [n(p[3], 0.01, 0.99)] : [])]
    })
  }
  function coords(v) {
    return { start: arr(v.start ?? [0, 0.5], 2, -10, 10), end: arr(v.end ?? [1, 0.5], 2, -10, 10) }
  }
  function paint(v) {
    obj(
      v,
      'kind type color primary start end opacity blend hidden name stops spread radius width side cap join dashes phase angle spacing thickness background ' +
        FieldPaint.names +
        ' ' +
        TilePaint.names,
    )
    const kind = pick(v.kind, ['fill', 'stroke']),
      type = pick(v.type || 'solid', paints)
    const result = {
      kind,
      type,
      ...shared(v),
      blend: pick(v.blend || 'normal', modes),
      color: color(v.color ?? '#496EBC'),
    }
    if (v.primary != null) result.primary = bool(v.primary)
    if (kind === 'stroke') {
      Object.assign(result, {
        width: n(v.width ?? 2, 0.01, 500),
        side: pick(v.side || 'center', ['outside', 'center', 'inside']),
        join: pick(v.join || 'round', ['round', 'miter', 'bevel']),
        cap: pick(v.cap || 'round', ['butt', 'square', 'round']),
      })
      if (v.dashes?.length) {
        check(
          Array.isArray(v.dashes) && v.dashes.length <= 32 && v.dashes.some((d) => d > 0),
          'Give up to 32 dash lengths.',
        )
        result.dashes = v.dashes.map((x) => n(x, 0, 5000))
        result.phase = n(v.phase ?? 0, -5000, 5000)
      }
    }
    if (FieldPaint.ramps.includes(type)) {
      Object.assign(result, coords(v), {
        spread: pick(v.spread ?? 'pad', ['pad', 'repeat', 'reflect']),
        stops: stops(v.stops, [
          [0, v.color || '#496EBC'],
          [1, '#C9E9FF'],
        ]),
      })
      if (type !== 'linear' && !v.start) result.start = [0.5, 0.5]
      if (type === 'radial') result.radius = n(v.radius ?? 1, 0.01, 10)
      FieldPaint.read(v, result)
    } else if (type === 'mesh' || type === 'diffusion') {
      FieldPaint.read(v, result)
    } else if (type === 'tile') {
      TilePaint.read(v, result)
    } else if (type !== 'solid') {
      result.spacing = n(v.spacing ?? 12, 2, 500)
      result.thickness = n(v.thickness ?? 2, 0.1, 100)
      result.angle = n(v.angle ?? 45, -360, 360)
      if (v.background) result.background = color(v.background)
    }
    return result
  }
  function effect(v) {
    if (
      !v ||
      typeof v !== 'object' ||
      Array.isArray(v) ||
      (!Object.hasOwn(v, 'range') && !Object.hasOwn(v, 'mask'))
    )
      return rawEffect(v)
    const { range, mask: local, ...props } = v
    const result = rawEffect(props)
    if (local != null) {
      check(
        local.kind !== 'image' && local.combine == null,
        'Use a single shape, fade, live mask or brush mask on an effect.',
      )
      result.mask = mask(local)
    }
    if (range != null) result.range = EffectRange.read(range, { pick, obj, check, n, bool })
    return result
  }
  function rawEffect(v) {
    if (v?.kind === 'gradientOverlay') {
      obj(
        v,
        'kind type name hidden opacity blend color start end stops radius spread interpolation resolution turns aspect shear reverse',
      )
      const type = pick(v.type ?? 'linear', FieldPaint.ramps)
      const gradient = paint({ ...v, kind: 'fill', type })
      return { ...gradient, kind: v.kind, color: gradient.stops[0][1] }
    }
    if (v && TonalAdjustments.is(v.kind))
      return {
        kind: v.kind,
        ...shared(v),
        ...TonalAdjustments.read(v, { check, obj, n, pick, arr, color, bool }),
      }
    obj(
      v,
      'kind name hidden color light opacity blur spread x y width side angle depth amount lightOpacity blend' +
        (v?.kind === 'blur' ? ' preserveAlpha' : ''),
    )
    const kind = pick(v.kind, Object.keys(effects))
    const result = { kind, ...shared(v) }
    if (['hue', 'saturation', 'contrast', 'brightness'].includes(kind))
      result.amount = n(
        v.amount ?? (kind === 'hue' ? 30 : 1),
        kind === 'hue' ? -360 : 0,
        kind === 'hue' ? 360 : 4,
      )
    else if (kind !== 'blur')
      result.color = color(v.color ?? (kind.includes('Glow') || kind === 'glow' ? '#81CCFF' : '#344269'))
    if (['blur', 'glow', 'shadow', 'innerGlow', 'innerShadow', 'bevel', 'emboss'].includes(kind))
      result.blur = n(v.blur ?? 4, 0, 120)
    if (kind === 'blur' && v.preserveAlpha != null) result.preserveAlpha = bool(v.preserveAlpha)
    if (['glow', 'shadow', 'innerGlow', 'innerShadow'].includes(kind))
      result.spread = n(v.spread ?? 0, 0, 100)
    if (['shadow', 'innerShadow'].includes(kind)) {
      result.x = n(v.x ?? 3, -500, 500)
      result.y = n(v.y ?? 4, -500, 500)
    }
    if (kind === 'outline') {
      result.width = n(v.width ?? 2, 0.1, 150)
      result.side = pick(v.side ?? 'outside', ['outside', 'inside', 'center'])
    }
    if (['bevel', 'emboss'].includes(kind)) {
      result.light = color(v.light ?? '#ffffff')
      if (v.lightOpacity != null) result.lightOpacity = n(v.lightOpacity)
      result.depth = n(v.depth ?? 3, 0.1, 120)
      result.angle = n(v.angle ?? 45, -360, 360)
    }
    if (kind === 'color' && v.blend != null && v.blend !== 'normal') result.blend = pick(v.blend, modes)
    return result
  }
  function mask(v) {
    obj(
      v,
      v?.kind === 'live'
        ? 'kind name hidden opacity invert feather range combine'
        : v?.kind === 'brush'
          ? 'kind name hidden opacity invert feather base strokes combine'
          : 'kind name hidden opacity invert feather x y w h radius start end d matrix evenOdd angle src alpha levels combine extend interpolation resolution aspect shear reverse turns spread',
    )
    const kind = pick(v.kind, Object.keys(masks))
    check(
      v.extend == null || FieldPaint.ramps.includes(kind),
      'Only fades can extend beyond the object frame.',
    )
    const result = {
      kind,
      ...shared(v),
      invert: bool(v.invert ?? false),
      feather: n(v.feather ?? 0, 0, 150),
    }
    if (v.combine != null) result.combine = pick(v.combine, Object.keys(combinations))
    if (kind === 'live') {
      result.range = EffectRange.read(v.range ?? EffectRange.presets.highlights, {
        pick,
        obj,
        check,
        n,
        bool,
      })
      if (result.range.invert) {
        result.invert = !result.invert
        result.range.invert = false
      }
      return result
    }
    if (kind === 'brush') return Object.assign(result, BrushMask.read(v, { check, n, pick, obj, bool }))
    const isFade = FieldPaint.ramps.includes(kind)
    const sampled = isFade && !['linear', 'radial'].includes(kind)
    check(v.resolution == null || sampled, 'Resolution is available on sampled fades.')
    check(v.turns == null || kind === 'spiral', 'Turns require a spiral fade.')
    check(
      kind === 'conical' || [v.aspect, v.shear, v.reverse].every((n) => n == null),
      'Choose conical to edit the second axis.',
    )
    check(
      v.spread == null || (isFade && !['conical', 'spiral'].includes(kind)),
      'Choose a linear, radial, square, diamond or mirrored fade to repeat stops.',
    )
    check(v.interpolation == null || isFade, 'Choose a fade to set interpolation.')
    if (isFade) {
      if (v.interpolation != null) result.interpolation = pick(v.interpolation, ['srgb', 'step'])
      if (v.spread != null) result.spread = pick(v.spread, ['pad', 'repeat', 'reflect'])
      if (sampled) {
        const { type, ...field } = FieldPaint.read(v, { type: kind })
        Object.assign(result, field)
      }
      if (v.extend != null) result.extend = bool(v.extend)
      Object.assign(result, coords(v))
      if (kind !== 'linear' && !v.start) result.start = [0.5, 0.5]
      if (kind === 'radial' && v.radius != null) result.radius = n(v.radius, 0.01, 10)
      if (v.levels != null) {
        check(
          Array.isArray(v.levels) && v.levels.length >= 2 && v.levels.length <= 20,
          'Choose 2–20 mask stops.',
        )
        result.levels = v.levels.map((point, i) => {
          check(
            Array.isArray(point) &&
              point.length >= 2 &&
              point.length <= 3 &&
              (!i || v.levels[i - 1][0] <= point[0]),
            'Put mask stops in order.',
          )
          return [n(point[0]), n(point[1]), n(point[2] ?? 0.5, 0.01, 0.99)]
        })
      }
    } else {
      result.x = n(v.x ?? 0, -100, 100)
      result.y = n(v.y ?? 0, -100, 100)
      result.w = n(v.w ?? 1, 0.00001, 1000)
      result.h = n(v.h ?? 1, 0.00001, 1000)
      result.angle = n(v.angle ?? 0, -360, 360)
      if (kind === 'path') {
        check(
          typeof v.d === 'string' &&
            v.d.length < 250000 &&
            /^[Mm][MmZzLlHhVvCcSsQqTtAa0-9eE+.,\s-]+$/.test(v.d),
          'Provide a valid vector mask path.',
        )
        result.d = v.d
        result.matrix = arr(v.matrix ?? [1, 0, 0, 1, 0, 0], 6, -1e9, 1e9)
        result.evenOdd = bool(v.evenOdd ?? false)
      }
      if (kind === 'image') {
        check(
          typeof v.src === 'string' &&
            v.src.length > 24 &&
            v.src.length < 24 * 1024 ** 2 &&
            /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v.src),
          'Choose an embedded PNG, JPEG or WebP for the mask.',
        )
        result.src = v.src
        result.matrix = arr(v.matrix ?? [1, 0, 0, 1, 0, 0], 6, -1e9, 1e9)
        result.alpha = bool(v.alpha ?? false)
      }
      if (kind === 'rect') result.radius = n(v.radius ?? 0, 0, 0.5)
    }
    return result
  }
  function validate(v, o) {
    obj(v, 'paints effects masks')
    const out = {}
    for (const [k, fn, max] of [
      ['paints', paint, 16],
      ['masks', mask, 8],
      ['effects', effect, 16],
    ]) {
      if (v[k] == null) continue
      check(Array.isArray(v[k]) && v[k].length <= max, 'Use up to ' + max + ' ' + k + ' per object.')
      if (k === 'paints') check(shape(o), 'Choose a rectangle, ellipse or curve for fills and strokes.')
      if (v[k].length || k === 'paints') out[k] = v[k].map(fn)
      if (k === 'paints') {
        for (const kind of ['stroke', 'fill'])
          check(
            out[k].filter((p) => p.kind === kind && p.primary).length <= 1,
            'Only one fill and one stroke can follow the toolbar colors.',
          )
        for (const p of out[k]) {
          if (!p.primary) continue
          const c = p.kind === 'fill' ? o.color : o.stroke
          if (c) {
            p.color = color(c)
            if (p.stops) p.stops[0][1] = c
            if (p.nodes) p.nodes[0].color = c
          }
          if (p.kind === 'stroke' && o.weight)
            p.width = Math.max(0.01, Math.min(500, o.weight * strokeFactor(o)))
        }
      }
    }
    const brushes = [...(out.masks || []), ...(out.effects || []).map((e) => e.mask)].filter(
      (m) => m?.kind === 'brush',
    )
    check(
      brushes.reduce((n, m) => n + m.strokes.reduce((t, s) => t + s.points.length, 0), 0) <= 32768,
      'Use up to 32,768 brush points per layer.',
    )
    return out
  }
  const css = (blend) => (blend && blend !== 'normal' ? ' style="mix-blend-mode:' + blend + '"' : '')
  const frac = (v) => Math.round(v * 100000) / 100000
  function ax(p) {
    return { x1: p.start[0], y1: p.start[1], x2: p.end[0], y2: p.end[1] }
  }
  function grad(type, id, p, body, frame) {
    const scale = frame ? 'scale(' + frame.w + ' ' + frame.h + ') ' : ''
    const { x1, y1, x2, y2 } = ax(p)
    const coords =
      type === 'linear'
        ? (scale ? 'gradientTransform="' + scale + '" ' : '') +
          'x1="' +
          x1 +
          '" y1="' +
          y1 +
          '" x2="' +
          x2 +
          '" y2="' +
          y2 +
          '"'
        : 'cx="' +
          x1 +
          '" cy="' +
          y1 +
          '" r="' +
          Math.max(0.0001, Math.hypot(x2 - x1, y2 - y1)) +
          '" gradientTransform="' +
          scale +
          'translate(' +
          x1 +
          ' ' +
          y1 +
          ') rotate(' +
          frac((Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI) +
          ') scale(1 ' +
          (p.radius ?? 1) +
          ') translate(' +
          -x1 +
          ' ' +
          -y1 +
          ')"'
    return (
      '<' +
      type +
      'Gradient id="' +
      id +
      '" ' +
      (scale ? 'gradientUnits="userSpaceOnUse" ' : '') +
      coords +
      ' spreadMethod="' +
      (p.spread || 'pad') +
      '">' +
      body +
      '</' +
      type +
      'Gradient>'
    )
  }
  const stop = (x, c, a) => '<stop offset="' + x + '" stop-color="' + c + '" stop-opacity="' + a + '"/>'
  function paintSource(p, id, c, ratio, o, artwork) {
    if (p.type === 'tile') return TilePaint.pattern(p, id, c, ratio, o, artwork?.uri, artwork?.size)
    if (p.type === 'solid') return ''
    if (p.resolution) return FieldPaint.pattern(p, id)
    if (['linear', 'radial'].includes(p.type))
      return grad(
        p.type,
        id,
        p,
        FieldPaint.gradientStops(p)
          .map(([x, ink, a], i) => stop(x, !i && p.primary ? c : ink, a))
          .join(''),
      )
    const s = p.spacing / ratio,
      t = p.thickness / ratio,
      z = s / 2
    const bg = p.background
      ? '<rect width="' + s + '" height="' + s + '" fill="' + p.background + '"/>'
      : ''
    const line =
      p.type === 'dots'
        ? '<circle cx="' + z + '" cy="' + z + '" r="' + Math.min(z, t / 2) + '" fill="' + c + '"/>'
        : '<path d="M0 ' +
          z +
          'H' +
          s +
          (p.type === 'grid' ? ' M' + z + ' 0V' + s : '') +
          '" stroke="' +
          c +
          '" stroke-width="' +
          t +
          '"/>'
    return (
      '<pattern id="' +
      id +
      '" width="' +
      s +
      '" height="' +
      s +
      '" patternUnits="userSpaceOnUse" patternTransform="rotate(' +
      p.angle +
      ')">' +
      bg +
      line +
      '</pattern>'
    )
  }
  function geometry(o) {
    if (o.kind === 'path')
      return (
        'path transform="scale(' +
        o.w +
        ' ' +
        o.h +
        ') matrix(' +
        o.matrix.join(' ') +
        ')" d="' +
        o.d +
        '" fill-rule="' +
        (o.evenOdd ? 'evenodd' : 'nonzero') +
        '"'
      )
    if (o.kind === 'rect')
      return 'rect width="' + o.w + '" height="' + o.h + '" rx="' + (o.radius ?? 6) + '"'
    return 'ellipse cx="' + o.w / 2 + '" cy="' + o.h / 2 + '" rx="' + o.w / 2 + '" ry="' + o.h / 2 + '"'
  }
  function strokeFactor(o) {
    if (o.kind !== 'path') return 1
    const [a, b, c, d] = o.matrix
    return Math.max(0.000001, Math.sqrt(Math.abs((a * d - b * c) * o.w * o.h)))
  }
  function legacy(o) {
    const list = []
    if (!shape(o)) return list
    if (!o.noFill) {
      const p = { kind: 'fill', type: 'solid', color: o.color || '#9AB2D4', primary: true }
      if (o.gradient) {
        const g = o.gradient,
          k = (g.angle * Math.PI) / 180
        p.type = g.ramp
        p.stops = [
          [0, g.fill, 1],
          [1, g.end, 1],
        ]
        p.start = p.type === 'linear' ? [0.5 - 0.5 * Math.cos(k), 0.5 - 0.5 * Math.sin(k)] : [0.38, 0.32]
        p.end = p.type === 'linear' ? [0.5 + 0.5 * Math.cos(k), 0.5 + 0.5 * Math.sin(k)] : [1.08, 0.32]
      }
      list.push(paint(p))
    }
    if (o.stroke) {
      const sf = strokeFactor(o)
      list.push(
        paint({
          kind: 'stroke',
          color: o.stroke,
          primary: true,
          width: Math.max(0.01, Math.min(500, (o.weight ?? 3) * sf)),
          cap: o.cap || 'butt',
          join: o.join || 'miter',
          dashes: o.dashes?.map((v) => Math.min(5000, v * sf)),
        }),
      )
    }
    return list
  }
  function drawPaints(o, stack, id, artwork) {
    const shape = geometry(o),
      ratio = strokeFactor(o)
    let out = ''
    for (const [i, p] of stack.entries()) {
      if (p.hidden) continue
      const token = id + '-p' + i,
        fill = p.kind === 'fill'
      const color = p.primary ? (fill ? o.color : o.stroke) || p.color : p.color
      const src = paintSource(p, token, color, ratio, o, artwork)
      const ink = src ? 'url(#' + token + ')' : color
      let extra = src,
        wrap = '',
        code = ''
      if (!fill) {
        const sw =
          ((p.primary && o.weight ? o.weight * ratio : p.width) * (p.side === 'center' ? 1 : 2)) / ratio
        code =
          'fill="none" stroke="' +
          ink +
          '" stroke-width="' +
          sw +
          '" stroke-linecap="' +
          p.cap +
          '" stroke-linejoin="' +
          p.join +
          '"'
        if (p.dashes)
          code +=
            ' stroke-dasharray="' +
            p.dashes.map((x) => x / ratio).join(' ') +
            '" stroke-dashoffset="' +
            (p.phase || 0) / ratio +
            '"'
        if (p.side === 'inside') {
          extra +=
            '<clipPath id="' +
            token +
            '-clip"><' +
            shape +
            ' clip-rule="' +
            (o.evenOdd ? 'evenodd' : 'nonzero') +
            '"/></clipPath>'
          wrap = ' clip-path="url(#' + token + '-clip)"'
        }
        if (p.side === 'outside') {
          const bounds = box(o, p.width * 4 + 10)
          extra +=
            '<mask id="' +
            token +
            '-out" maskUnits="userSpaceOnUse" ' +
            bounds +
            '><rect ' +
            bounds +
            ' fill="white"/><' +
            shape +
            ' fill="black"/></mask>'
          wrap = ' mask="url(#' + token + '-out)"'
        }
      } else code = 'fill="' + ink + '" stroke="none"'
      out +=
        (extra ? '<defs>' + extra + '</defs>' : '') +
        '<g opacity="' +
        p.opacity +
        '"' +
        css(p.blend) +
        wrap +
        '><' +
        shape +
        ' ' +
        code +
        '/></g>'
    }
    return '<g style="isolation:isolate">' + out + '</g>'
  }
  function box(o, pad) {
    return (
      'x="' + -pad + '" y="' + -pad + '" width="' + (o.w + 2 * pad) + '" height="' + (o.h + 2 * pad) + '"'
    )
  }
  function maskDefinition(o, m, id, pad) {
    check(m.kind !== 'live', 'A live mask needs its source artwork.')
    const bounds = box(o, pad)
    const positive = m.invert !== (m.kind === 'brush' && m.base === 'show')
    const a = positive ? 'white' : 'black',
      b = positive ? 'black' : 'white'
    let def = '',
      inner
    if (m.kind === 'brush') {
      const brush = BrushMask.draw(o, m, id)
      def = brush.defs
      inner = brush.body
    } else if (m.start && m.resolution) {
      inner = FieldPaint.fadeImage(m, o, pad)
    } else if (['linear', 'radial'].includes(m.kind)) {
      const ramp =
        m.levels || m.interpolation === 'step'
          ? FieldPaint.gradientStops({
              interpolation: m.interpolation,
              stops: (
                m.levels || [
                  [0, 1],
                  [1, 0],
                ]
              ).map(([x, alpha, mid]) => [x, '#FFFFFF', alpha, mid]),
            })
              .map(([x, , alpha]) => stop(x, b, alpha))
              .join('')
          : stop(0, b, 1) + stop(1, a, 1)
      def = grad(m.kind, id + '-gradient', m, ramp, m.extend ? o : null)
      const rectangle = m.extend ? bounds : 'width="' + o.w + '" height="' + o.h + '"'
      inner = '<rect ' + rectangle + ' fill="url(#' + id + '-gradient)"/>'
    } else {
      const w = m.w * o.w,
        h = m.h * o.h,
        x = m.x * o.w,
        y = m.y * o.h
      let image = ''
      if (m.kind === 'image') {
        // Keep the source immutable. Map luminance or alpha to a white-on-black
        // mask in the compositing color space. Inversion also flips the backdrop.
        const token = id + '-pixels'
        if (m.invert || m.alpha) {
          const value = m.invert ? '0' : '1'
          const row = m.alpha ? '0 0 0 0 ' + value : '-0.2126 -0.7152 -0.0722 0 1'
          def +=
            '<filter id="' +
            token +
            '" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="' +
            [row, row, row, '0 0 0 1 0'].join(' ') +
            '"/></filter>'
        }
        image =
          '<image width="1" height="1" preserveAspectRatio="none" transform="scale(' +
          w +
          ' ' +
          h +
          ') matrix(' +
          m.matrix.join(' ') +
          ')" ' +
          (m.invert || m.alpha ? 'filter="url(#' + token + ')" ' : '') +
          'href="' +
          m.src +
          '"/>'
      }
      const g =
        m.kind === 'image'
          ? ''
          : m.kind === 'ellipse'
            ? 'ellipse cx="' + w / 2 + '" cy="' + h / 2 + '" rx="' + w / 2 + '" ry="' + h / 2 + '"'
            : m.kind === 'rect'
              ? 'rect width="' + w + '" height="' + h + '" rx="' + m.radius * Math.min(w, h) + '"'
              : 'path transform="scale(' +
                w +
                ' ' +
                h +
                ') matrix(' +
                m.matrix.join(' ') +
                ')" d="' +
                m.d +
                '" fill-rule="' +
                (m.evenOdd ? 'evenodd' : 'nonzero') +
                '"'
      inner =
        '<g transform="translate(' +
        x +
        ' ' +
        y +
        ') rotate(' +
        m.angle +
        ' ' +
        w / 2 +
        ' ' +
        h / 2 +
        ')">' +
        (image || '<' + g + ' fill="' + b + '"/>') +
        '</g>'
    }
    if (m.feather) {
      def +=
        '<filter id="' +
        id +
        '-blur" filterUnits="userSpaceOnUse" ' +
        bounds +
        '><feGaussianBlur stdDeviation="' +
        m.feather +
        '"/></filter>'
      inner = '<g filter="url(#' + id + '-blur)">' + inner + '</g>'
    }
    // Interpolate the mask with white when density is below one.
    def +=
      '<mask id="' +
      id +
      '" maskUnits="userSpaceOnUse" ' +
      bounds +
      '><rect ' +
      bounds +
      ' fill="' +
      a +
      '"/>' +
      inner +
      (m.opacity < 1 ? '<rect ' + bounds + ' fill="white" opacity="' + (1 - m.opacity) + '"/>' : '') +
      '</mask>'
    return def
  }
  // Composite white-on-black coverage in sRGB. Strength interpolates between
  // the previous mask and the chosen operation. Keeping each original mask as
  // its own definition also keeps path and gradient edits independent.
  function masked(o, list, id, body, pad, preview = false) {
    if (preview || LiveMasks.active(list))
      return LiveMasks.layer(o, list, id, body, pad, box(o, pad), maskDefinition, preview)
    const visible = list.map((m, i) => [m, id + '-mask' + i]).filter(([m]) => !m.hidden)
    if (!visible.length) return body
    if (visible.every(([m], i) => !i || !m.combine || m.combine === 'intersect')) {
      for (const [m, token] of visible)
        body = `<defs>${maskDefinition(o, m, token, pad)}</defs><g mask="url(#${token})">${body}</g>`
      return body
    }
    const bounds = box(o, pad)
    const rect = (fill, key) => `<rect ${bounds} fill="${fill}"${key ? ' mask="url(#' + key + ')"' : ''}/>`
    const gray = (key, invert = false) =>
      rect(invert ? 'white' : 'black') + rect(invert ? 'black' : 'white', key)
    const [base, first] = visible[0]
    let defs = maskDefinition(o, base, first, pad),
      prev = first
    for (const [v, token] of visible.slice(1)) {
      if (v.opacity === 0) continue
      const op = v.combine || 'intersect'
      const next = token + '-combined'
      // Intersect darkens the destination where the source mask is absent.
      defs += maskDefinition(
        o,
        { ...v, opacity: 1, invert: op === 'intersect' ? !v.invert : v.invert },
        token,
        pad,
      )
      let layer
      if (op === 'replace') layer = gray(token)
      else if (op === 'xor') layer = `<g mask="url(#${token})">${gray(prev, true)}</g>`
      else layer = rect(op === 'add' ? 'white' : 'black', token)
      defs += `<mask id="${next}" maskUnits="userSpaceOnUse" ${bounds} color-interpolation="sRGB">${gray(prev)}<g opacity="${v.opacity}">${layer}</g></mask>`
      prev = next
    }
    return `<defs>${defs}</defs><g mask="url(#${prev})">${body}</g>`
  }
  function overlayMask(o, value, id, ink) {
    return masked(
      o,
      [mask(value)],
      id,
      `<rect width="${o.w}" height="${o.h}" fill="${color(ink)}"/>`,
      Math.max(12, (value.feather || 0) * 3),
    )
  }
  function maskView(o, values, id) {
    const list = validate({ masks: values }, o).masks || []
    const rect = `<rect width="${o.w}" height="${o.h}"`
    return (
      rect +
      ' fill="black"/>' +
      masked(o, list, id, rect + ' fill="white"/>', Math.max(12, ...list.map((v) => v.feather * 3)))
    )
  }

  function padding(a) {
    let v = 0
    for (const p of a?.paints || [])
      if (p.kind === 'stroke' && !p.hidden) v = Math.max(v, p.width * (p.join === 'miter' ? 4 : 1))
    for (const p of a?.effects || [])
      if (!p.hidden) {
        if (['glow', 'shadow', 'blur', 'emboss'].includes(p.kind))
          v +=
            (p.blur || 0) * 4 +
            (p.spread || 0) +
            Math.max(Math.abs(p.x || 0), Math.abs(p.y || 0), p.depth || 0)
        if (p.kind === 'outline') v += p.width
      }
    return Math.ceil(v)
  }
  function filterStack(o, effects, id, body, pad, preview) {
    const spatial = (e) => e?.mask && !e.mask.hidden
    const target =
      Number.isInteger(preview) && (effects[preview]?.range || spatial(effects[preview]))
        ? effects[preview]
        : null
    const chain = effects.filter(
      (v) => v === target || (!v.hidden && (v.opacity > 0 || v.lightOpacity > 0)),
    )
    if (!chain.length) return body
    const code = []
    let input = 'SourceGraphic',
      seq = 0
    function emit(tag, attr, inside = '') {
      const name = 'r' + ++seq
      code.push('<' + tag + ' ' + attr + ' result="' + name + '">' + inside + '</' + tag + '>')
      return name
    }
    const alpha = (src) =>
      emit(
        'feColorMatrix',
        'in="' + src + '" type="matrix" values="0 0 0 0 0   0 0 0 0 0   0 0 0 0 0   0 0 0 1 0"',
      )
    const offset = (src, x, y) =>
      x || y ? emit('feOffset', 'in="' + src + '" dx="' + x + '" dy="' + y + '"') : src
    const morph = (src, width) =>
      width
        ? emit(
            'feMorphology',
            'in="' +
              src +
              '" operator="' +
              (width < 0 ? 'erode' : 'dilate') +
              '" radius="' +
              Math.abs(width) +
              '"',
          )
        : src
    const smooth = (src, r) =>
      r ? emit('feGaussianBlur', 'in="' + src + '" stdDeviation="' + r + '"') : src
    const comp = (a, b, op = 'over') =>
      emit('feComposite', 'in="' + a + '" in2="' + b + '" operator="' + op + '"')
    const tint = (a, c, strength) =>
      comp(emit('feFlood', 'flood-color="' + c + '" flood-opacity="' + strength + '"'), a, 'in')
    const mix = (src, opacity) =>
      opacity >= 1
        ? src
        : emit(
            'feComposite',
            'in="' +
              src +
              '" in2="' +
              input +
              '" operator="arithmetic" k2="' +
              opacity +
              '" k3="' +
              (1 - opacity) +
              '"',
          )
    let defs = ''
    function coverage(e, previous) {
      const range = e.range ? EffectRange.coverage(e.range, previous, emit) : null
      if (!spatial(e)) return range
      if (e.mask.kind === 'live') {
        const gate = LiveMasks.response(e.mask, previous, emit)
        return range ? comp(range, gate, 'in') : gate
      }
      const token = id + '-spatial' + effects.indexOf(e)
      const area = box(o, pad)
      defs +=
        maskDefinition(o, e.mask, token, pad) +
        `<g id="${token}-input" transform="translate(${pad} ${pad})"><rect ${area} fill="white" mask="url(#${token})"/></g>`
      const mask = emit('feImage', `${area} preserveAspectRatio="none" href="#${token}-input"`)
      return range ? comp(range, mask, 'in') : mask
    }
    const inner = (a, x, y, r, width = 0) => comp(a, offset(smooth(morph(a, -width), r), x, y), 'out')
    for (const e of chain) {
      const k = e.kind
      const previous = input
      if (target === e) {
        const mask = coverage(e, previous)
        const white = tint(mask, 'white', 1)
        const ink = comp(white, emit('feFlood', 'flood-color="black"'))
        comp(ink, previous, 'in')
        break
      }
      if (TonalAdjustments.is(k)) input = mix(TonalAdjustments.render(e, input, emit), e.opacity)
      else if (k === 'blur') {
        let blurred = smooth(input, e.blur)
        if (e.preserveAlpha && e.blur) {
          // Restore coverage from the incoming layer. An opaque intermediate
          // avoids multiplying semitransparent edge pixels by alpha twice.
          const colors = emit(
            'feColorMatrix',
            'in="' + blurred + '" type="matrix" values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 0 1"',
          )
          blurred = comp(colors, input, 'in')
        }
        input = mix(blurred, e.opacity)
      } else if (k === 'hue' || k === 'saturation')
        input = mix(
          emit(
            'feColorMatrix',
            'in="' +
              input +
              '" type="' +
              (k === 'hue' ? 'hueRotate' : 'saturate') +
              '" values="' +
              e.amount +
              '"',
          ),
          e.opacity,
        )
      else if (k === 'brightness' || k === 'contrast') {
        const intercept = k === 'contrast' ? (1 - e.amount) / 2 : 0
        input = mix(
          emit(
            'feComponentTransfer',
            'in="' + input + '"',
            ['R', 'G', 'B']
              .map(
                (c) =>
                  '<feFunc' + c + ' type="linear" slope="' + e.amount + '" intercept="' + intercept + '"/>',
              )
              .join(''),
          ),
          e.opacity,
        )
      } else {
        const a = alpha(input)
        if (k === 'gradientOverlay' || (k === 'color' && e.blend && e.blend !== 'normal')) {
          // Blend unassociated colors, then reapply the exact source coverage.
          const opaque = emit(
            'feComponentTransfer',
            'in="' + input + '"',
            '<feFuncA type="linear" slope="0" intercept="1"/>',
          )
          let fill
          if (k === 'gradientOverlay') {
            const token = id + '-overlay' + effects.indexOf(e)
            defs +=
              paintSource(e, token, e.color, 1, o) +
              `<g id="${token}-input" transform="translate(${pad} ${pad})"><rect width="${o.w}" height="${o.h}" fill="url(#${token})"/></g>`
            fill = emit('feImage', `${box(o, pad)} preserveAspectRatio="none" href="#${token}-input"`)
          } else fill = emit('feFlood', 'flood-color="' + e.color + '"')
          const overlay = emit('feBlend', 'in="' + fill + '" in2="' + opaque + '" mode="' + e.blend + '"')
          input = mix(comp(overlay, a, 'in'), e.opacity)
        } else if (k === 'color') input = mix(tint(a, e.color, 1), e.opacity)
        else if (k === 'outline') {
          const r = k === 'outline' && e.side === 'center' ? e.width * 0.5 : e.width
          const halo =
            e.side === 'outside'
              ? comp(morph(a, r), a, 'out')
              : e.side === 'inside'
                ? comp(a, morph(a, -r), 'out')
                : comp(morph(a, r), morph(a, -r), 'out')
          input = comp(tint(halo, e.color, e.opacity), input)
        } else if (k === 'bevel' || k === 'emboss') {
          const x = e.depth * Math.cos((e.angle * Math.PI) / 180),
            y = e.depth * Math.sin((e.angle * Math.PI) / 180)
          const light = inner(a, x, y, e.blur),
            dark = inner(a, -x, -y, e.blur)
          input = comp(
            tint(light, e.light, e.lightOpacity ?? e.opacity),
            comp(tint(dark, e.color, e.opacity), input),
          )
          if (k === 'emboss') {
            const l = comp(offset(smooth(a, e.blur), -x, -y), a, 'out')
            const d = comp(offset(smooth(a, e.blur), x, y), a, 'out')
            input = comp(
              input,
              comp(tint(l, e.light, e.lightOpacity ?? e.opacity), tint(d, e.color, e.opacity)),
            )
          }
        } else if (k === 'innerShadow' || k === 'innerGlow') {
          const v = inner(a, e.x || 0, e.y || 0, e.blur, e.spread)
          input = comp(tint(v, e.color, e.opacity), input)
        } else {
          const v = offset(smooth(morph(a, e.spread), e.blur), e.x || 0, e.y || 0)
          input = comp(input, tint(v, e.color, e.opacity))
        }
      }
      if (e.range || spatial(e)) {
        const mask = coverage(e, previous)
        input = emit(
          'feComposite',
          'in="' +
            comp(input, mask, 'in') +
            '" in2="' +
            comp(previous, mask, 'out') +
            '" operator="arithmetic" k2="1" k3="1"',
        )
      }
    }
    // A scaled layer and its filter bounds can round to different pixel
    // sizes. Start numeric composites with a common canvas so every input
    // has exactly the dimensions of the filter region, even after rotation.
    let stages = code.join('')
    if (stages.includes('operator="arithmetic"')) {
      stages =
        '<feMerge result="surface"><feMergeNode in="SourceGraphic"/></feMerge>' +
        stages.replaceAll('"SourceGraphic"', '"surface"')
    }
    return (
      '<defs>' +
      defs +
      '<filter id="' +
      id +
      '" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB" ' +
      box(o, pad) +
      '>' +
      stages +
      '</filter></defs><g filter="url(#' +
      id +
      ')">' +
      body +
      '</g>'
    )
  }
  function maskPadding(o, a = o.appearance) {
    return Math.max(
      12,
      padding(a) + 6,
      (o.unit || 0) * 2,
      (o.weight || 0) * 6,
      (o.fs || 0) * 0.6,
      ['strand', 'line', 'leader', 'arrow'].includes(o.kind) ? Math.max(o.h, o.w) : 0,
    )
  }
  function draw(o, body, id, artwork) {
    const a = validate(o.appearance, o)
    let target = a.paints ? drawPaints(o, a.paints, id, artwork) : body
    const pad = maskPadding(o, a)
    const live = LiveMasks.active(a.masks)
    const preview = !!artwork?.livePreview
    if (a.masks) target = masked(o, a.masks, id, target, pad, preview)
    if (!preview && a.effects) {
      target = filterStack(o, a.effects, id + '-fx', target, pad, artwork?.rangePreview)
    }
    const localMasks = (live || preview) && a.masks.some((m) => !m.hidden && m.kind !== 'live')
    const localEffects = a.effects?.some(
      (e) => !e.hidden && (e.kind === 'gradientOverlay' || (e.mask && !e.mask.hidden)),
    )
    if (artwork?.localFilter && (localMasks || localEffects)) target = artwork.localFilter(target, o, pad)
    return target
  }
  function pathMask(source, dest) {
    check(shape(source) && source !== dest, 'Use a separate rectangle, ellipse or curve as the mask.')
    check(
      dest.w > 0 && dest.h > 0 && source.w > 0 && source.h > 0,
      'Choose objects with a nonzero width and height.',
    )
    const [a, b, c, d, e, f] =
      source.kind === 'path' ? source.matrix : [1 / source.w, 0, 0, 1 / source.h, 0, 0]
    const flipped = (o) => o.flipY && ['text', 'equation', 'rect', 'ellipse'].includes(o.kind)
    const local = (fx, fy) => {
      const [px, py] = PlaneStudio.projected(
        source,
        fx * source.w,
        (flipped(source) ? 1 - fy : fy) * source.h,
      )
      const [u, v] = PlaneStudio.centerOffset(
        dest,
        [px - dest.x - dest.w / 2, py - dest.y - dest.h / 2],
        true,
      )
      return [u / dest.w + 0.5, (flipped(dest) ? -v : v) / dest.h + 0.5]
    }
    const map = (x, y) => local(x * a + y * c + e, x * b + y * d + f)
    const [x, y] = map(0, 0),
      [u, v] = map(1, 0),
      [p, q] = map(0, 1)
    const w = source.w,
      h = source.h,
      r = Math.min(source.radius ?? 6, w / 2, h / 2)
    const arc = ' A' + r + ' ' + r + ' 0 0 1 '
    let line = source.d
    if (source.kind === 'rect')
      line = r
        ? 'M' +
          r +
          ' 0 H' +
          (w - r) +
          arc +
          w +
          ' ' +
          r +
          ' V' +
          (h - r) +
          arc +
          (w - r) +
          ' ' +
          h +
          ' H' +
          r +
          arc +
          '0 ' +
          (h - r) +
          ' V' +
          r +
          arc +
          r +
          ' 0Z'
        : 'M0 0H' + w + 'V' + h + 'H0Z'
    if (source.kind === 'ellipse')
      line =
        'M0 ' +
        h / 2 +
        'A' +
        w / 2 +
        ' ' +
        h / 2 +
        ' 0 1 1 ' +
        w +
        ' ' +
        h / 2 +
        'A' +
        w / 2 +
        ' ' +
        h / 2 +
        ' 0 1 1 0 ' +
        h / 2 +
        'Z'
    // Center the handles on the copied outline, even when the target is
    // much larger than the source. Keep a safe fallback for extreme scales.
    const center = local(0.5, 0.5),
      right = local(1, 0.5),
      bottom = local(0.5, 1)
    const span = center.map((k, i) => {
      const a = right[i] - k,
        b = bottom[i] - k
      return 2 * (source.kind === 'ellipse' ? Math.hypot(a, b) : Math.abs(a) + Math.abs(b))
    })
    let [mw, mh] = span,
      left = center[0] - mw / 2,
      top = center[1] - mh / 2
    const fitted = [(u - x) / mw, (v - y) / mh, (p - x) / mw, (q - y) / mh, (x - left) / mw, (y - top) / mh]
    const fit =
      Math.abs(left) <= 100 &&
      Math.abs(top) <= 100 &&
      span.every((n) => n >= 0.00001 && n <= 1000) &&
      fitted.every((n) => Math.abs(n) <= 1e9)
    return mask({
      kind: 'path',
      name: (source.layerName || 'Vector mask').slice(0, 80),
      d: line,
      ...(fit
        ? { x: left, y: top, w: mw, h: mh, matrix: fitted }
        : { matrix: [u - x, v - y, p - x, q - y, x, y] }),
      evenOdd: !!source.evenOdd,
    })
  }
  const starter = {
    paints: () => [
      paint({ kind: 'fill', color: '#4478D1' }),
      paint({ kind: 'stroke', color: '#254A79', width: 2 }),
    ],
    effects: () =>
      Object.keys(effects).map((kind) =>
        effect({
          kind,
          opacity: ['shadow', 'innerShadow', 'glow', 'innerGlow', 'color', 'bevel', 'emboss'].includes(kind)
            ? 0.5
            : 1,
        }),
      ),
    masks: () => [...FieldPaint.ramps, 'ellipse', 'rect', 'brush', 'live'].map((kind) => mask({ kind })),
  }
  function defaults(section, kind) {
    const entry = starter[section]().find((v) => v.kind === kind)
    check(entry, 'Choose an available appearance item.')
    return entry
  }
  // Geometry is relative to the object. Keep a copied mask independent of its
  // source, including its fade stops and every pressure sample in a brush.
  function changeMask(current, patch) {
    check(
      current && patch && typeof patch === 'object' && !Array.isArray(patch),
      'Choose a mask and its new settings.',
    )
    const kind = patch.kind ?? current.kind
    const base = { ...current }
    if (kind !== current.kind) {
      const pair = (a, b) => [a, b].includes(current.kind) && [a, b].includes(kind)
      check(
        (FieldPaint.ramps.includes(kind) && FieldPaint.ramps.includes(current.kind)) ||
          pair('rect', 'ellipse'),
        'Switch between two fades or between rectangle and ellipse. For a different mask, set the full replacement.',
      )
      delete base.radius
      if (kind !== 'conical') for (const k of ['aspect', 'shear', 'reverse']) delete base[k]
      if (kind !== 'spiral') delete base.turns
      if (['linear', 'radial'].includes(kind)) delete base.resolution
      if (['conical', 'spiral'].includes(kind)) delete base.spread
      if (current.kind === 'linear' && kind !== 'linear')
        base.start = base.start.map((v, i) => (v + base.end[i]) / 2)
      if (kind === 'linear')
        base.start = base.start.map((v, i) => Math.min(10, Math.max(-10, 2 * v - base.end[i])))
    }
    const names = ['name', 'hidden', 'kind', 'opacity', 'invert', 'feather', 'combine']
    if (kind === 'live') names.push('range')
    else if (kind === 'brush') names.push('base', 'strokes')
    else if (FieldPaint.ramps.includes(kind))
      names.push(
        'start',
        'end',
        'levels',
        'extend',
        'resolution',
        'interpolation',
        'aspect',
        'shear',
        'reverse',
        'turns',
        'spread',
      )
    else {
      names.push('x', 'y', 'w', 'h', 'angle')
      if (kind === 'image') names.push('src', 'matrix', 'alpha')
      if (kind === 'path') names.push('d', 'matrix', 'evenOdd')
    }
    if (kind === 'radial' || kind === 'rect') names.push('radius')
    obj(patch, names.join(' '))
    return mask({ ...base, ...patch })
  }
  function placeMask(stack, i, m, replace) {
    const list = stack.effects || []
    const destination = list[index(i, list)]
    check(
      !destination.mask || replace === true,
      'The destination already has a mask. Choose another effect or set replace to true.',
    )
    check(m.kind !== 'image', 'Choose a shape, brush, live mask or fade to mask an effect.')
    const copy = structuredClone(m)
    delete copy.combine
    destination.mask = copy
  }
  function offsetMask(o, m, a) {
    const stroke = a.action === 'shiftStroke'
    check(m.kind !== 'live', 'A live mask follows the artwork. Edit its range to change the selection.')
    obj(a.values, 'dx dy')
    const { dx = 0, dy = 0 } = a.values
    n(dx, -100000, 100000)
    n(dy, -100000, 100000)
    check(dx || dy, 'Give a nonzero horizontal or vertical distance.')
    check(o.w > 0 && o.h > 0, 'Choose a layer with width and height.')
    const [u, v] = PlaneStudio.centerOffset(o, [dx, dy], true)
    const x = u / o.w,
      y = (v / o.h) * (o.flipY && ['text', 'equation', 'rect', 'ellipse'].includes(o.kind) ? -1 : 1)
    const shift = ([a, b, ...rest]) => [a + x, b + y, ...rest]
    if (stroke || m.kind === 'brush') {
      check(m.kind === 'brush', 'Choose a brush mask.')
      const rows = stroke ? [m.strokes[index(a.stroke, m.strokes)]] : m.strokes
      check(rows.length, 'Paint at least one stroke before moving a brush mask.')
      rows.forEach((s) => (s.points = s.points.map(shift)))
    } else if (m.start) {
      m.start = shift(m.start)
      m.end = shift(m.end)
    } else {
      m.x += x
      m.y += y
    }
  }
  function maskEdit(stack, a, o) {
    const { action, section, index: i, toSection, to, values } = a
    pick(section, ['effects', 'masks'])
    if (action === 'addMask') {
      const m = mask(values)
      if (section === 'effects') placeMask(stack, i, m, false)
      else {
        const list = (stack.masks ||= [])
        list.splice(index(i ?? list.length, list, true), 0, m)
      }
      return
    }
    const list = stack[section] || []
    const source = list[index(i, list)]
    const local = section === 'effects'
    const m = local ? source.mask : source
    check(m, 'Choose an existing layer or effect mask.')
    if (action === 'shiftMask' || action === 'shiftStroke') return offsetMask(o, m, a)
    if (action === 'updateMask') {
      const next = changeMask(m, values)
      if (local) source.mask = next
      else list[i] = next
      return
    }
    pick(toSection, ['effects', 'masks'])
    const moved = action === 'moveMask'
    const next = values == null ? structuredClone(m) : changeMask(m, values)
    if (toSection === 'effects') {
      check(!local || to !== i, 'Choose a different effect for this mask.')
      placeMask(stack, to, next, a.replace)
    } else {
      check(local, 'Use duplicate or move to arrange masks on the same layer.')
      const masks = (stack.masks ||= [])
      masks.splice(index(to ?? masks.length, masks, true), 0, next)
    }
    if (moved) {
      if (local) delete source.mask
      else list.splice(i, 1)
    }
  }
  function edit(o, a, source) {
    const { action, section, values, index: i, to } = a
    if (action === 'gradient') return edit(o, GradientEdit.patch(o, a))
    const stack = structuredClone(o.appearance || {})
    if (action === 'set') {
      const checked = values && validate(values, o)
      if (!checked || !Object.keys(checked).length) delete o.appearance
      else o.appearance = checked
      return
    }
    if (action === 'clear' && !section) {
      delete o.appearance
      return
    }
    if (action === 'sample') {
      check(source && source !== o, 'Choose a separate tile source.')
      const spec = { kind: 'fill', ...values, type: 'tile', source: TilePaint.snapshot(source) }
      return edit(o, { action: 'add', section: 'paints', values: spec, index: i })
    }
    if (BrushMask.actions.includes(action)) {
      BrushMask.edit(stack[section] || [], a, { check, index })
    } else if (
      ['addMask', 'updateMask', 'shiftMask', 'shiftStroke', 'moveMask', 'copyMask'].includes(action)
    ) {
      maskEdit(stack, a, o)
    } else if (action === 'shapeMask') {
      const m = mask({ ...pathMask(source, o), ...values })
      if (section === 'effects') placeMask(stack, i, m, a.replace)
      else {
        check(section == null || section === 'masks', 'Choose a layer or effect mask.')
        ;(stack.masks ||= []).push(m)
      }
    } else {
      pick(section, parts)
      if (action === 'clear') delete stack[section]
      else {
        const list = stack[section] ?? (section === 'paints' ? legacy(o) : [])
        if (action === 'add') list.splice(index(i ?? list.length, list, true), 0, values)
        else {
          const idx = index(i, list)
          if (action === 'update') {
            list[idx] = { ...list[idx], ...values }
            if (section === 'paints' && list[idx].primary) {
              const p = paint(list[idx])
              list[idx] = p
              if (values.color || values.stops || values.nodes) {
                const ink =
                  values.stops && p.stops
                    ? p.stops[0][1]
                    : values.nodes && p.nodes
                      ? p.nodes[0].color
                      : p.color
                if (p.stops) p.stops[0][1] = ink
                if (p.nodes) p.nodes[0].color = ink
                if (p.kind === 'fill') {
                  o.color = ink
                  if (o.gradient) o.gradient.fill = ink
                } else o.stroke = ink
              }
              if (p.kind === 'stroke' && values.width != null) {
                const w = p.width / strokeFactor(o)
                if (w >= 0.1 && w <= 100) o.weight = w
                else delete p.primary
              }
            }
          } else if (action === 'duplicate') {
            const duplicate = structuredClone(list[idx])
            delete duplicate.primary
            list.splice(idx + 1, 0, duplicate)
          } else if (action === 'move') list.splice(index(to, list), 0, list.splice(idx, 1)[0])
          else if (action === 'remove') list.splice(idx, 1)
          else throw Error('Choose an appearance action.')
        }
        stack[section] = list
      }
    }
    const result = validate(stack, o)
    if (Object.keys(result).length) o.appearance = result
    else delete o.appearance
  }
  function guide() {
    return {
      usage:
        'An object can have up to 16 paints on vector shapes, 8 masks on any layer, then 16 effects. Stacks are back to front. Individual entries may have name, hidden and opacity 0–1. Use action set with values {paints, masks, effects} for a full replacement, or add/update/duplicate/move/remove/clear on a section. Indices start at 0. A primary paint tracks the toolbar color and stroke weight. Removing all paints makes the shape invisible. Clearing the paints section restores native formatting. For a fitted path snapshot, use shapeMask with from and optional hideSource.',
      effects: starter.effects(),
      adjustments: TonalAdjustments.guide,
      lighting:
        'Gaussian blur accepts preserveAlpha to keep the original coverage. Give a bevel or emboss its own highlight strength with lightOpacity from 0 to 1. Omit it to follow opacity. Color and gradient overlays accept blend from blendModes. Use kind gradientOverlay with type linear, radial, conical, diamond, square, mirror or spiral. Supply start, end and stops as for a gradient fill. An overlay preserves the coverage of the incoming image, lettering or vector layer.',
      masks: starter.masks(),
      combinations,
      effectRange: EffectRange.guide,
      brushMask: BrushMask.guide,
      effectMask:
        'Set mask on a single effect to a shape, brush, live mask or fade (no image, no combine). Hidden masks leave the effect unrestricted. Use mask null to clear.',
      liveMask:
        'Use values {kind:"live",range:{channel:"luminance",low:0.6,high:1,soft:0.25}} to isolate highlights. Use a range from effectRange, with optional curve or innerBlur. Layer live masks all sample the unmasked artwork. A live mask on an effect additionally supports source input or original. Set invert, feather, combine and opacity on the mask itself.',
      maskEdits: {
        addMask:
          'Supply section masks to append a new layer mask or effects with index to add one to an unmasked effect. Supply the mask as values.',
        shift:
          'Use shiftMask or shiftStroke with values {dx,dy} in page pixels. Choose section masks or effects, index, and a zero-based stroke number for shiftStroke. The layer itself stays in place. Positive y moves down.',
        updateMask:
          'On section masks or effects, choose index and provide values for only the mask properties to change. You can switch kind between ellipse and rect or between any two fades. Fade values use start and end pairs in fractions of the object. Set extend true to continue a fade across strokes beyond the frame. Levels hold [position,visibility,midpoint] from 0 to 1. Strength is opacity. Feather is in document pixels.',
        transfer:
          'copyMask and moveMask take a source section and index, a toSection (masks or effects) and a zero-based to index. Omit to to append a new layer mask. Use replace true to replace an occupied effect mask. Image masks cannot transfer. Layer combination is removed when transferring to an effect. Add values for optional changes to the copy.',
        shapeMask:
          'Use shapeMask with from and section effects plus index to fit a separate curve to one effect. The original source is unchanged unless hideSource is true.',
      },
      combineMasks:
        'The first visible mask establishes coverage. Later masks use combine: intersect (default), add, subtract, xor to exclude overlap, or replace. Each strength mixes the result with the previous coverage. For example, a rectangle and an ellipse with combine subtract on the ellipse cut a round hole. Hidden masks are skipped.',
      paints: starter.paints(),
      paintTypes: paints,
      colorFields: FieldPaint.guide(),
      gradientEdit: GradientEdit.guide,
      tiles: TilePaint.guide(),
      blendModes: modes,
      coordinates:
        'For linear, radial, conical, diamond, square, mirror and spiral fades use levels with 2–20 [position, opacity, optional midpoint] triples on a 0–1 scale. Choose interpolation srgb or step. Use spread pad, reflect or repeat except on spiral and conical fades. For conical fades set aspect, shear in degrees and reverse. Spiral takes turns from -20 to 20. Shading resolution is 64–1536 for fades except linear and radial. Use kind image with src (embedded data URI for PNG, JPEG or WebP) for luminance masks, alpha true for the transparency channel. Its optional matrix maps the unit image to the mask. Mask x, y, w, h, start and end are fractions of the object size. Path masks take a d string and a six-element affine matrix to the unit square. Rotation is in degrees. Stroke widths, mask feather and radius of effects are in pixels.',
      gradient: {
        kind: 'fill',
        type: 'linear',
        start: [0, 0],
        end: [1, 1],
        spread: 'reflect',
        stops: [
          [0, '#2C7183', 1],
          [0.5, '#4BBDA0', 1],
          [1, '#C6EEE3', 0.95],
        ],
      },
      pattern: {
        kind: 'stroke',
        type: 'hatch',
        color: '#373554',
        background: '#ffffff',
        spacing: 6,
        thickness: 2,
        angle: 30,
        side: 'outside',
        width: 8,
        dashes: [18, 4],
      },
    }
  }
  return {
    validate,
    shape,
    mask,
    effect,
    paint,
    paintSource,
    paints,
    modes,
    effects,
    adjustments: TonalAdjustments,
    range: EffectRange,
    brushMask: BrushMask,
    masks,
    combinations,
    maskView,
    overlayMask,
    pathMask,
    changeMask,
    draw,
    padding,
    maskPadding,
    legacy,
    defaults,
    strokeFactor,
    FieldPaint,
    TilePaint,
    edit,
    guide,
  }
})()
