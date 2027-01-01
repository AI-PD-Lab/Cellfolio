// Convert the neutral tree from the embedded Affinity reader to Cellfolio objects.
// Keep the original cubic handles. Never evaluate document actions, external links,
// font files or SVG markup from the input.
const AffinityDocuments = (() => {
  const uid = () => crypto.randomUUID()
  const check = (ok, message) => {
    if (!ok) throw Error(message)
  }
  const clamp = (v, min = 0, max = 1) => Math.max(min, Math.min(max, v))
  const round = (n) => Math.round(n * 1e5) / 1e5
  const label = (s, fallback = '') =>
    String(s || '')
      .replace(/[\x00-\x1F]/g, ' ')
      .trim()
      .slice(0, 100) || fallback
  const imgSrc = (v) => 'data:' + v.mime + ';base64,' + v.data
  const sum = (arr) => arr.reduce((a, b) => a + b, 0)
  const mapPoint = ([a, b, c, d, e, f], x, y) => [a * x + c * y + e, b * x + d * y + f]
  const validBox = (v) => v?.length === 4 && v.every(Number.isFinite) && v[2] > 0 && v[3] > 0
  const appModes = [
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
  function blend(v, notes) {
    if (!v || v === 'PassThrough') return 'normal'
    const name = String(v)
      .replace(/([a-z])([A-Z])/g, '$1-$2')
      .toLowerCase()
    if (appModes.includes(name)) return name
    notes.add('Some blend modes are shown as Normal.')
    return 'normal'
  }
  function ink(v, notes) {
    if (v?.stops) return ink(v.stops[0]?.color, notes)
    if (!Array.isArray(v)) return { color: '#27324C', opacity: 1 }
    const [mode, r, g, b, k] = v
    const opacity = clamp(v.at(-1))
    if (mode === 'lab') return { color: ColorBook.lab50(r, g, b), opacity }
    if (mode === 'cmyk') notes.add('CMYK colors are converted to approximate sRGB values.')
    const rgb =
      mode === 'gray' ? [r, r, r] : mode === 'cmyk' ? [r, g, b].map((x) => (1 - x) * (1 - k)) : [r, g, b]
    return { color: ColorBook.encode(rgb), opacity }
  }
  function paint(value, kind, o, view, notes) {
    if (!value) return
    if (value.type === 'Bitmap') {
      const [a, b, c, d, tx, ty] = value.matrix
      const [x, y] = view.point(tx - a - c, ty - b - d)
      const w = Math.hypot(a, b) * view.s * 2,
        h = Math.hypot(c, d) * view.s * 2
      const src = imgSrc(value.image)
      try {
        const source = TilePaint.source({ kind: 'bitmap', src })
        if (value.extend !== 4) notes.add('Some bitmap fills repeat as tiles. Check crop and mirroring.')
        return {
          kind,
          type: 'tile',
          color: '#27324C',
          opacity: 1,
          source,
          gap: 0,
          tileFit: 'stretch',
          tileSize: [clamp(w, 1, 40000), clamp(h, 1, 40000)],
          angle: (Math.atan2(b, a) * 180) / Math.PI,
          shift: [clamp(x - o.x, -40000, 40000), clamp(y - o.y, -40000, 40000)],
        }
      } catch {
        notes.add('A bitmap fill is too large or could not be decoded.')
        return
      }
    }
    const p = { kind, type: 'solid', ...ink(value, notes) }
    if (!value.stops?.length) return p
    if (value.stops.length === 1) return p
    p.type = value.type.toLowerCase()
    p.opacity = 1
    const [xx, yx, xy, yy, e, f] = value.matrix
    const [sx, sy] = view.point(e, f)
    const x = (sx - o.x) / o.w,
      y = (sy - o.y) / o.h
    let a = (xx * view.s) / o.w,
      b = (yx * view.s) / o.h
    const c = (xy * view.s) / o.w,
      d = (yy * view.s) / o.h
    if (p.type === 'linear' && c * c + d * d > 1e-14) {
      // Obtain the direction normal to the isolines in object coordinates.
      const k = (a * d - b * c) / (c * c + d * d)
      a = k * d
      b = -k * c
    } else if (p.type === 'conical') {
      const axes = FieldPaint.axisValues(a, b, c, d)
      if (!axes) notes.add('A collapsed conical axis uses the standard sweep.')
      else {
        p.aspect = clamp(axes.aspect, 0.01, 100)
        p.shear = clamp(axes.shear, -89.9, 89.9)
        p.reverse = axes.reverse
        if (axes.aspect !== p.aspect || axes.shear !== p.shear)
          notes.add('Very narrow conical gradients use the nearest editable aspect and shear.')
      }
    } else if (p.type === 'radial') {
      // An ellipse only needs the singular radii and orientation of the map.
      const u = a * a + c * c,
        v = b * b + d * d,
        z = a * b + c * d
      const angle = Math.atan2(2 * z, u - v) / 2
      const r2 = (u + v + Math.hypot(u - v, 2 * z)) / 2
      if (r2 > 1e-14) {
        const aspect = Math.abs(a * d - b * c) / r2
        if (aspect < 0.01) notes.add('Very thin elliptical gradients are limited to a 100:1 ratio.')
        p.radius = clamp(aspect, 0.01, 1)
        a = Math.sqrt(r2) * Math.cos(angle)
        b = Math.sqrt(r2) * Math.sin(angle)
      }
    }
    const coord = (v) => {
      if (Math.abs(v) > 10) notes.add('A gradient extends beyond the editable range.')
      return clamp(v, -10, 10)
    }
    p.start = [coord(x), coord(y)]
    p.end = [coord(x + a), coord(y + b)]
    let stops = [...value.stops].sort((a, b) => a.at - b.at)
    if (stops.length > 20) {
      notes.add('Long gradients are sampled at 20 stops.')
      stops = Array.from({ length: 20 }, (_, i) => stops[Math.round((i * (stops.length - 1)) / 19)])
    }
    p.stops = stops.map((v) => {
      const c = ink(v.color, notes)
      return [clamp(v.at), c.color, c.opacity, clamp(v.mid ?? 0.5, 0.01, 0.99)]
    })
    p.color = p.stops[0][1]
    return p
  }
  function paintShape(n, o, view, notes) {
    const stack = [],
      strokes = [],
      fills = []
    for (const [i, entry] of (n.strokes || []).entries()) {
      const p = paint(entry.paint, 'stroke', o, view, notes)
      if (!p || entry.width <= 0) continue
      const pick = (v, allowed, defaultValue = 'round') =>
        allowed.includes(v?.toLowerCase()) ? v.toLowerCase() : defaultValue
      p.width = clamp(entry.width * view.s, 0.01, 500)
      p.cap = pick(entry.cap, ['square', 'butt', 'round'])
      p.join = pick(entry.join, ['bevel', 'miter', 'round'])
      p.side = pick(entry.align, ['inside', 'outside'], 'center')
      if (entry.dash?.[0]?.some((d) => d > 0)) {
        const dash = entry.dash[0].slice(0, 32).map((d) => clamp(d * view.s, 0, 5000))
        if (dash.some(Boolean)) {
          p.dashes = dash
          p.phase = clamp(entry.dash[1] * view.s, -5000, 5000)
        }
      }
      // Disabled pens still have draw-order slots. Preserve gaps so their
      // visibility and position cannot migrate to the next visible stroke.
      const slot = Number.isInteger(entry.slot) && entry.slot >= 0 && entry.slot < 32 ? entry.slot : i
      strokes[slot] = p
    }
    for (const fill of n.fills || []) {
      const p = paint(fill, 'fill', o, view, notes)
      if (p) p.opacity *= clamp(n.fillOpacity ?? 1)
      fills.push(p)
    }
    // A paint list is bottom first. Keep even disabled entries so they can be
    // turned back on in Appearance without touching the imported geometry.
    let fi = 0,
      si = 0
    for (const code of n.paintOrder || []) {
      const p = code & 1 ? strokes[si++] : fills[fi++]
      if (!p) continue
      if (code & 2) p.hidden = true
      stack.push(p)
    }
    stack.push(...fills.slice(fi).filter(Boolean), ...strokes.slice(si).filter(Boolean))
    if (stack.length > 16) notes.add('Only the top 16 fills and strokes on each curve are included.')
    const paints = stack.slice(-16)
    const primary = (p, kind) =>
      p && !p.hidden && paints.includes(p) ? p : paints.findLast((t) => t.kind === kind && !t.hidden)
    const fill = primary(fills[n.currentFill], 'fill')
    const line = primary(strokes[n.currentStroke], 'stroke')
    if (fill) {
      o.color = fill.color
      fill.primary = true
    } else o.noFill = true
    if (line) {
      o.stroke = line.color
      if (line.width >= 0.1 && line.width <= 100) {
        line.primary = true
        o.weight = line.width
      }
    }
    if (n.strokes?.some((v) => v.profile?.length)) {
      if (
        line &&
        paints.length === 1 &&
        n.strokes.length === 1 &&
        line.type === 'solid' &&
        !line.dashes &&
        line.width >= 0.1 &&
        o.d.length < 120000
      ) {
        // Affinity can store a vertical pressure segment right at x=0. Use the
        // width on the side of the discontinuity that contains the stroke.
        const stroke = n.strokes[0],
          nominal = stroke.width * view.s
        const width = clamp(nominal, 0.1, 1000)
        if (nominal > 8000)
          notes.add('A pressure line exceeded the maximum width. Check its thickest points.')
        const points = new Map(
          stroke.profile.map(([x, y]) => [clamp(x), clamp(y * (nominal / width), 0, 8)]),
        )
        let profile = [...points].sort((a, b) => a[0] - b[0])
        if (profile.length >= 2) {
          if (profile[0][0] > 0) profile.unshift([0, profile[0][1]])
          if (profile.at(-1)[0] < 1) profile.push([1, profile.at(-1)[1]])
          if (profile.length > 64)
            profile = Array.from(
              { length: 64 },
              (_, i) => profile[Math.round((i * (profile.length - 1)) / 63)],
            )
          try {
            const [live] = PathStudio.create([o], {
              action: 'profile',
              width,
              smooth: stroke.profileSmooth ?? true,
              profile,
              live: true,
            })
            live.opacity = line.opacity
            return live
          } catch {}
        }
      }
      notes.add('Some complex variable-width strokes use their nominal width.')
    }
    // Simple fills need no special appearance stack.
    if (paints.length !== 1 || !fill || fill.type !== 'solid' || fill.opacity !== 1)
      o.appearance = { paints }
    return o
  }
  function adjustment(a, notes, options, view) {
    if (!a.visible && !options.includeHidden) return
    if (a.masked || a.blend) {
      notes.add(
        'Masked or blended adjustments were skipped to avoid applying a local correction to the whole layer.',
      )
      return
    }
    const p = a.values || {}
    const val = (k, d = 0) => p[k]?.[0] ?? d
    const name = label(a.name).slice(0, 80)
    const common = {
      ...(name ? { name } : {}),
      ...(!a.visible ? { hidden: true } : {}),
      opacity: clamp(a.opacity ?? 1),
    }
    const make = (spec) => ({ type: 'adjustment', correction: Appearance.effect({ ...common, ...spec }) })
    const t = TonalAdjustments
    try {
      switch (a.tag) {
        case 'FlRN': {
          if (!p.Radi) {
            notes.add('An unsupported live filter was omitted. Check the original preview.')
            return
          }
          // The live radius spans roughly three standard deviations. The
          // ordinary layer-effect radius uses different units.
          const radius = (val('Radi') * view.s) / 3
          check(radius >= 0)
          if (radius > 120)
            notes.add('A Gaussian blur exceeded the available radius and was limited to 120 px.')
          return make({ kind: 'blur', blur: Math.min(120, radius), preserveAlpha: !!val('ProA') })
        }
        case 'ExRA': {
          check(p.Expo)
          const gamma = val('Gamm', 2.2)
          if (val('Lega'))
            notes.add('An older exposure adjustment uses display values. Check the midtones.')
          return make({
            kind: 'exposure',
            stopsEV: val('Expo'),
            workingGamma: val('Lega') ? 1 : Math.round(gamma * 1e6) / 1e6,
          })
        }
        case 'LeRA': {
          check(p.Blac && p.Whit && p.Gamm)
          const channel = ([b, w, g, l, h]) => [b, w, clamp(1 / g, 0.1, 10), l, h]
          const channels = {
            rgb: channel([val('Blac'), val('Whit', 1), val('Gamm', 1), val('OutB'), val('OutW', 1)]),
          }
          for (let i = 0; i < 5; i++) {
            const data = channel(
              ['BlkC', 'WhtC', 'GamC', 'OBlC', 'OWhC'].map((k, j) => p[k]?.[i] ?? [0, 1, 1, 0, 1][j]),
            )
            if (data.some((x, j) => Math.abs(x - [0, 1, 1, 0, 1][j]) > 1e-7)) {
              if (i < 3) channels[t.channels[i + 1]] = data
              else notes.add('Extra channel levels were omitted. Check transparency.')
            }
          }
          return make({ kind: 'levels', channels, extend: true })
        }
        case 'CrRA': {
          const channels = {}
          check(p.Mast)
          const interpolation = p.Mast.at(-1) ? 'linear' : 'natural'
          for (const [i, key] of ['Mast', 'C1Sp', 'C2Sp', 'C3Sp', 'C4Sp', 'C5Sp'].entries()) {
            const v = p[key]
            if (!v) continue
            const n = (v.length - 1) / 2
            check(Number.isInteger(n) && n >= 2 && n <= 32)
            const points = v.slice(0, n).map((x, j) => [clamp(x), clamp(v[j + n])])
            if (i > 0 && n === 2 && points[0].every((x) => x === 0) && points[1].every((x) => x === 1))
              continue
            if (i >= 4) {
              notes.add('Extra channel curves were omitted. Check transparency.')
              continue
            }
            if (!!v.at(-1) !== (interpolation === 'linear'))
              notes.add('Individual channel curves use the master interpolation setting.')
            channels[t.channels[i]] = points
          }
          return make({ kind: 'curves', channels, interpolation })
        }
        case 'InRA':
          return make({ kind: 'invert' })
        case 'RcRA': {
          check(p.RecH && p.RecS)
          return make({
            kind: 'recolor',
            hue: clamp(val('RecH') * 360, 0, 360),
            saturation: clamp(val('RecS')),
            lightness: clamp(val('RecL'), -1, 1),
          })
        }
        case 'BCRA': {
          check(p.Brig && p.Ctrs)
          return make({
            kind: 'brightnessContrast',
            brightness: val('Brig'),
            contrast: val('Ctrs'),
            preserveEnds: !val('Linr'),
          })
        }
        case 'HsRA': {
          check(p.HueA && p.SatA && p.LumA)
          if (val('HSV ') || ['HueC', 'SatC', 'LumC'].some((k) => p[k]?.some((x) => x !== 0)))
            notes.add('Only the master hue, saturation and lightness values were retained.')
          return make({
            kind: 'hsl',
            hue: clamp(val('HueA') * 360, -180, 180),
            saturation: val('SatA'),
            lightness: val('LumA'),
          })
        }
        case 'BWRA': {
          const keys = ['RedC', 'Yell', 'Gree', 'Cyan', 'Blue', 'Mage']
          check(keys.every((k) => p[k]))
          return make({ kind: 'grayMix', grays: keys.map((k) => val(k)) })
        }
        case 'SCRA': {
          check(p.Weig?.length === 36)
          return make({
            kind: 'selective',
            ranges: Array.from({ length: 9 }, (_, i) => p.Weig.slice(4 * i, 4 * i + 4)),
            relative: !!val('Rela', 1),
          })
        }
      }
    } catch {
      notes.add('An adjustment with incomplete or out-of-range controls was omitted.')
    }
  }
  function effect(v, view, notes) {
    if (v.type === 'adjustment') return structuredClone(v.correction)
    const p = ink(v.color || v.paint || v.shadow, notes)
    const e = { kind: v.type, color: p.color, opacity: clamp((v.alpha ?? v.shadowAlpha ?? 1) * p.opacity) }
    const px = (q, min = 0, max = 120) => clamp(q * view.s, min, max)
    switch (v.type) {
      case 'shadow':
      case 'inner':
        e.kind = v.type === 'shadow' ? 'shadow' : 'innerShadow'
        e.x = px(-Math.cos(v.angle) * v.distance, -500, 500)
        e.y = px(Math.sin(v.angle) * v.distance, -500, 500)
        e.blur = px(v.radius / 2)
        break
      case 'blur':
      case 'innerGlow':
      case 'glow':
        e.blur = px(v.radius / 2)
        break
      case 'outline':
        e.width = px(v.width, 0.1, 150)
        e.side = ['outside', 'inside', 'center'][v.align] || 'outside'
        break
      case 'bevel':
        e.kind = v.inner ? 'bevel' : 'emboss'
        e.light = ink(v.light, notes).color
        if (v.lightAlpha != null) e.lightOpacity = clamp(v.lightAlpha * ink(v.light, notes).opacity)
        e.angle = ((v.angle * 180) / Math.PI) % 360
        e.blur = px(v.size / 2)
        e.depth = px(v.depth, 0.1)
        break
      case 'overlay':
        if (v.paint?.stops) notes.add('Some gradient overlays use a solid color.')
        e.kind = 'color'
        e.blend = blend(v.blend, notes)
        break
      default:
        notes.add('An unsupported layer effect was omitted.')
        return
    }
    return e
  }
  // The axis extrema of a cubic occur at an endpoint or at an interior
  // root of its quadratic derivative. Handles themselves can be far outside it.
  function extrema(p, q, r, s, include) {
    const a = 3 * (q - r) + s - p,
      b = 2 * (p - 2 * q + r),
      c = q - p
    const test = (t) => {
      if (t > 0 && t < 1) {
        const u = 1 - t
        include(u * u * u * p + 3 * u * u * t * q + 3 * u * t * t * r + t * t * t * s)
      }
    }
    if (Math.abs(a) < 1e-10) {
      if (Math.abs(b) >= 1e-10) test(-c / b)
    } else {
      const k = b * b - 4 * a * c
      if (k >= 0) {
        const u = Math.sqrt(k)
        test((-b - u) / (2 * a))
        test((-b + u) / (2 * a))
      }
    }
  }
  function bounds(path) {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity
    const addX = (t) => {
      x0 = Math.min(x0, t)
      x1 = Math.max(x1, t)
    }
    const addY = (t) => {
      y0 = Math.min(y0, t)
      y1 = Math.max(y1, t)
    }
    for (const sub of path) {
      let [x, y] = sub.start
      addX(x)
      addY(y)
      for (const [a, b, c, d, e, f] of sub.curves) {
        extrema(x, a, c, e, addX)
        extrema(y, b, d, f, addY)
        addX(e)
        addY(f)
        x = e
        y = f
      }
    }
    return [x0, y0, x1 - x0, y1 - y0]
  }
  function outline(path, map) {
    const point = (x, y) => map(x, y).map(round).join(' ')
    let d = ''
    for (const step of path) {
      let [x, y] = step.start
      d += 'M' + point(x, y)
      for (const [a, b, c, g, u, v] of step.curves) {
        if (((a === u && b === v) || (a === x && b === y)) && c === u && g === v) d += 'L' + point(u, v)
        else d += 'C' + point(a, b) + ' ' + point(c, g) + ' ' + point(u, v)
        x = u
        y = v
      }
      if (step.closed) d += 'Z'
    }
    return d
  }
  // Parametric counterparts retain draggable controls. Preserve original
  // Beziers for compounds, masks, shears and shapes without a close match.
  function nativeShape(n, view, notes) {
    const d = n.drawing
    if (!d || n.children?.length || n.strokes?.some((v) => v.profile)) return
    const [a, b, c, e] = d.matrix
    if (!(a > 0 && e > 0) || Math.abs(b) + Math.abs(c) > 1e-8) return
    const [x0, y0, x1, y1] = d.bounds
    const [x, y] = view.point(...mapPoint(d.matrix, x0, y0))
    let w = (x1 - x0) * a * view.s,
      h = (y1 - y0) * e * view.s
    if (!(w > 0.01 && h > 0.01 && w <= 50000 && h <= 50000)) return
    const v = d.values
    let type,
      values = {}
    const percent = (x) => 100 * x
    const degree = (x) => (x * 180) / Math.PI
    switch (d.type) {
      case 'ShPi': {
        const start = v.AngS || 0,
          end = v.AngE ?? Math.PI * 2,
          hole = (v.IRad || 0) * 50
        const sweep = ((degree(end - start) % 360) + 360) % 360
        if (sweep < 0.0001 || sweep > 359.9999) {
          if (!hole) return
          type = 'ring'
          values = { hole }
        } else {
          type = hole ? 'arc' : 'pie'
          values = { start: -degree(end) % 360, sweep, ...(hole ? { hole } : {}) }
        }
        break
      }
      case 'ShTr':
        type = 'teardrop'
        values = { tip: percent(v.Tail ?? 0.5), neck: percent(v.Curv ?? 0.3) }
        break
      case 'ShCr':
        if (v.ArcL > 0 || v.ArcR > 0) return
        type = 'crescent'
        values = { amount: 50 * (1 + (v.ArcR ?? -0.3)) }
        w *= 0.5 / 0.76
        break
      case 'ShSg': {
        const pos0 = Math.min(v.Pos0 ?? 0.25, v.Pos1 ?? 0.75)
        const pos1 = Math.max(v.Pos0 ?? 0.25, v.Pos1 ?? 0.75)
        if (pos0 > 0 && pos1 < 1) return
        const arc = degree(Math.acos(clamp(pos0 > 0 ? 2 * pos0 - 1 : 1 - 2 * pos1, -1, 1)))
        type = 'segment'
        values = { start: ((pos0 > 0 ? 0 : 180) - degree(v.Angl || 0) - arc) % 360, sweep: 2 * arc }
        break
      }
      case 'ShDA':
        type = v.LSty && v.RSty ? 'doubleArrow' : 'arrow'
        values = { shaft: percent(v.Thck ?? 0.35), head: ((v.RPr1 || 0.45) * 100 * h) / w }
        break
      case 'ShDS':
        type = 'doubleStar'
        values = { points: v.Pnts, inner: v.IRad * 50, outer: 42 }
        break
      case 'ShCE':
      case 'ShCR':
        type = d.type === 'ShCE' ? 'speech' : 'callout'
        values = { tail: percent(v.TlEP ?? 0.25), length: percent(v.TlHg ?? 0.2) }
        break
      case 'ShHt':
        type = 'heart'
        values = { valley: percent(v.Sprd ?? 0.2) }
        break
      case 'ShCl':
        type = 'cloud'
        values = { count: v.Bubl, depth: (1 - v.IRad) * 50 }
        break
      case 'ShCg':
        type = 'gear'
        values = { teeth: v.Teth, root: v.IRad * 50, bore: v.Hole * 50 }
        break
      case 'ShpD':
        type = 'diamond'
        values = { apex: percent(v['Pos '] ?? 0.5) }
        break
      case 'ShpT':
        type = 'triangle'
        values = { apex: percent(v['Pos '] ?? 0.5) }
        break
      case 'ShTz':
        type = 'trapezoid'
        values = { left: percent(v.PosL ?? 0.25), right: percent(1 - (v.PosR ?? 0.75)) }
        break
      default:
        return
    }
    const fields = Parametric.info(type).fields
    for (const [k, val] of Object.entries(values)) {
      if (!(k in fields) || !Number.isFinite(val)) {
        delete values[k]
        continue
      }
      const [, , min, max, step] = fields[k]
      values[k] = clamp(step === 1 ? Math.round(val) : val, min, max)
    }
    try {
      const o = { kind: 'path', x, y, w, h, ...Parametric.geometry({ type, values }, { w, h }) }
      notes.add('Some shape controls are mapped to Cellfolio equivalents. Check their contours.')
      return paintShape(n, o, view, notes)
    } catch {
      notes.add('Some shapes were imported as ordinary curves.')
    }
  }
  function baseline(n, t, notes) {
    const first = n.baseline.path?.[0]
    if (!first?.curves.length || !validBox(n.box)) return
    const [l, top, w, h] = n.box
    const path = []
    const add = (x, y) => path.push([clamp((x - l) / w, -12, 12), clamp((y - top) / h, -12, 12)])
    const steps = clamp(Math.floor(2046 / first.curves.length), 1, 100)
    let [x, y] = first.start
    add(x, y)
    for (const [a, b, c, d, e, f] of first.curves) {
      for (let j = 1; j <= steps; j++) {
        const s = j / steps,
          q = 1 - s
        const axis = (p, r, u, v) => q ** 3 * p + 3 * s * q * q * r + 3 * s * s * q * u + s ** 3 * v
        add(axis(x, a, c, e), axis(y, b, d, f))
      }
      x = e
      y = f
    }
    if (path.length > 2048) {
      notes.add('A text baseline was resampled to 2,048 positions.')
      t.points = Array.from({ length: 2048 }, (_, i) => path[Math.round(((path.length - 1) * i) / 2047)])
    } else t.points = path
    const pathNodes = TextBaseline.fromPath(first, n.box)
    if (pathNodes) t.pathNodes = pathNodes
    if (n.baseline.path.length > 1) notes.add('Only the first curve of a text baseline was recovered.')
    t.mode = 'path'
    t.reverse = n.baseline.reverse
    t.start = clamp(n.baseline.start, 0, 0.999)
    t.end = clamp(n.baseline.end, t.start + 0.001, 1)
  }
  function shape(n, view, notes) {
    const native = nativeShape(n, view, notes)
    if (native) return native
    if (!n.path?.length) return
    const [l, t, w, h] = bounds(n.path)
    const [x, y] = view.point(l, t)
    const o = { kind: 'path', x, y, w: Math.max(0.01, w * view.s), h: Math.max(0.01, h * view.s) }
    o.d = outline(n.path, (a, b) => [(a - l) * view.s, (b - t) * view.s])
    if (o.d.length >= 1000000) {
      notes.add('A curve exceeds the path size limit.')
      return
    }
    o.matrix = [1 / o.w, 0, 0, 1 / o.h, 0, 0]
    if (n.evenOdd) o.evenOdd = true
    return paintShape(n, o, view, notes)
  }

  function basis(m, view, notes) {
    const [a, b, c, d] = m
    const sx = Math.hypot(a, b),
      sy = Math.hypot(c, d)
    if (Math.abs(a * c + b * d) > sx * sy * 1e-4)
      notes.add('Skewed text or pixel layers use their rotation and dimensions.')
    return { sx: view.s * sx, sy: view.s * sy, theta: Math.atan2(b, a), mirror: a * d - b * c < 0 }
  }
  function place(o, cx, cy, axes, notes) {
    o.x = cx - o.w / 2
    o.y = cy - o.h / 2
    if (axes.theta) o.rot = (axes.theta * 180) / Math.PI
    if (axes.mirror) {
      if (o.kind === 'image') o.flipY = true
      else notes.add('Reflected text and tables retain their normal reading direction.')
    }
    return o
  }
  // Keys are display names. Never resolve a file name or fetch an address.
  function assetName(n) {
    if (n.kind !== 'image') return ''
    const v = n.assetName || (/\.(?:png|jpe?g|bmp|webp|gif|tif{1,2})$/i.test(n.name || '') ? n.name : '')
    if (!v || typeof v !== 'string') return ''
    const leaf = v
      .split(/[?#]/)[0]
      .split(/[\\/:]/)
      .at(-1)
      .trim()
    return leaf.length <= 180 &&
      leaf !== '.' &&
      leaf !== '..' &&
      !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(leaf)
      ? leaf
      : ''
  }
  const assetKey = (name) => name.normalize('NFC').toLowerCase()
  function prepareImages(files = [], policy = 'missing') {
    check(
      ['missing', 'linked', 'all'].includes(policy),
      'Choose missing images, linked images or every matching placement.',
    )
    check(Array.isArray(files) && files.length <= 48, 'Choose up to 48 files at once.')
    const replacements = new Map()
    let bytes = 0
    for (const entry of files) {
      check(
        entry && typeof entry === 'object' && Object.keys(entry).every((k) => ['name', 'src'].includes(k)),
        'Supply a filename and an embedded image.',
      )
      const { name, src } = entry
      check(
        typeof name === 'string' && name && name === assetName({ kind: 'image', assetName: name }),
        'Use the source filename without any folder path.',
      )
      const key = assetKey(name)
      check(!replacements.has(key), 'Choose just one file for ' + name + '.')
      const header = typeof src === 'string' && /^data:image\/(jpeg|png|webp);base64,/.exec(src)
      const content = header && src.slice(header[0].length)
      check(
        content &&
          content.length % 4 === 0 &&
          content.length <= 16 * 1024 ** 2 &&
          (bytes += content.length) <= 32 * 1024 ** 2 &&
          /^[A-Za-z0-9+/]+={0,2}$/.test(content),
        'Use embedded PNG, JPEG or WebP pictures up to 12 MiB each and 24 MiB in total.',
      )
      const prefix = atob(content.slice(0, 24))
      const valid =
        header[1] === 'jpeg'
          ? prefix.startsWith('\xff\xd8\xff')
          : header[1] === 'png'
            ? prefix.startsWith('\x89PNG\r\n\x1a\n')
            : prefix.startsWith('RIFF') && prefix.slice(8, 12) === 'WEBP'
      check(valid, 'Check the format of ' + name + '. The file contents do not match the image type.')
      const [w, h] = Preflight.header(src) || []
      check(
        w && h && w <= 16384 && h <= 16384 && w * h <= 16000000,
        'Check the format of ' + name + ' or resize to at most 16 million pixels.',
      )
      replacements.set(key, { src, w, h })
    }
    return { replacements, policy }
  }
  function placement(n, images, view, notes) {
    const ref = assetName(n)
    const source = n.image || n.slot
    if (!source || !(source.width > 0 && source.height > 0)) return
    const { policy, replacements } = images
    const replacement =
      ref && (!n.image || policy === 'all' || (policy === 'linked' && n.assetLinked))
        ? replacements.get(assetKey(ref))
        : null
    if (!ref && !n.image) return
    const axes = basis(source.matrix, view, notes)
    const [cx, cy] = view.point(...mapPoint(source.matrix, source.width / 2, source.height / 2))
    const result = { w: source.width * axes.sx, h: source.height * axes.sy }
    if (ref) result.resource = { name: ref }
    let state
    if (replacement) {
      state = 'relinked'
      result.kind = 'image'
      result.src = replacement.src
      if (Math.abs((replacement.w * source.height) / (replacement.h * source.width) - 1) > 0.01) {
        result.picture = { shape: 'rect', fit: 'contain' }
        notes.add(
          'A replacement has different proportions. The whole image fits inside the original frame.',
        )
      }
      notes.add('Chosen images are embedded in this copy. Check their position and proportions.')
    } else if (n.image) {
      result.kind = 'image'
      result.src = imgSrc(n.image)
      if (ref) state = n.assetLinked ? 'cached' : 'embedded'
      if (n.assetLinked)
        notes.add('Some linked images use the stored preview. Choose replacements to update them.')
    } else {
      state = 'missing'
      result.kind = 'rect'
      result.noFill = true
      result.picture = { shape: 'rect', fit: 'contain' }
      notes.add(
        'Unavailable images remain as empty picture frames. Use Relink images or choose replacements in Resources.',
      )
    }
    return { object: place(result, cx, cy, axes, notes), state, name: ref }
  }
  function fontFor(r) {
    const name = (r.font || r.fallback || '').toLowerCase()
    return /mono|courier|consolas|menlo|fixed|typewriter/.test(name)
      ? 'mono'
      : /times|garamond|georgia|baskerville|palatino|caslon|cambria|didot|^serif|dejavu serif|literata/.test(
            name,
          )
        ? 'serif'
        : /inter|aptos|avenir|roboto|calibri|lato/.test(name)
          ? 'inter'
          : 'sans'
  }
  const align = (v) => (v === 'Center' ? 'middle' : v === 'Right' ? 'end' : 'start')
  const chars = (t) =>
    String(t || '')
      .replace(/\r\n?|[\u2028\u2029]/g, '\n')
      .replace(/[\x00-\x08\x0B-\x1F]/g, '')
  function frameSize(runs) {
    // A heading or an emphasized first letter can be much larger than
    // the body of the frame. Use the most represented size as its base.
    const sizes = new Map()
    let px = runs[0].size || 12,
      most = 0
    for (const r of runs) {
      if (!(r.size > 0)) continue
      const count = (sizes.get(r.size) || 0) + r.text.length
      sizes.set(r.size, count)
      if (count > most) {
        most = count
        px = r.size
      }
    }
    return px
  }
  function paragraphOverrides(r, n, base, o, scale, px, notes) {
    const p = r.paragraph
    if (!p) return
    const values = {}
    const put = (k, v, standard, min, max) => {
      if (Math.abs(v - standard) < 1e-6) return
      values[k] = clamp(v, min, max)
      if (v !== values[k]) notes.add('Some paragraph settings were limited to the supported spacing range.')
    }
    const a = p.align || n.align
    if (align(a) !== o.align) values.align = align(a)
    if ((a === 'Justify') !== (n.align === 'Justify')) values.justify = a === 'Justify'
    put('indent', (p.first || 0) * scale.sx, (base.first || 0) * scale.sx, -500, 500)
    put('left', (p.left || 0) * scale.sx, 0, 0, 2000)
    put('right', (p.right || 0) * scale.sx, 0, 0, 2000)
    put('before', (p.before || 0) * scale.sy, 0, 0, 2000)
    put('paraGap', (p.after || 0) * scale.sy, (base.after || 0) * scale.sy, 0, 2000)
    put('leading', (r.leading || p.leading || px * 1.2 * (p.auto || 1)) / px, o.leading, 1, 3)
    if (Object.keys(values).length) return { em: o.fs, values }
  }
  function textLayer(n, view, notes) {
    const runs = n.runs.filter((r) => r.text)
    if (!runs.length) return
    const head = runs[0],
      font = fontFor(head),
      px = Math.max(validBox(n.box) ? frameSize(runs) : head.size || 12, 0.01)
    const axes = basis(n.matrix, view, notes)
    const scale = basis(n.typeMatrix || n.matrix, view, notes)
    const ink0 = ink(head.fill, notes)
    const fs = clamp(px * scale.sy, 0.01, 5000),
      p = head.paragraph || {}
    const o = {
      kind: 'text',
      x: 0,
      y: 0,
      text: '',
      fs,
      color: ink0.color,
      align: align(n.align),
      runs: [],
      leading: clamp((head.leading || p.leading || px * 1.2 * (p.auto || 1)) / px, 1, 2.5),
      glyphWidth: clamp(((head.horizontal || 1) * 100 * scale.sx) / Math.max(1e-8, scale.sy), 1, 10000),
    }
    if (ink0.opacity !== 1) o.opacity = ink0.opacity
    const marks = []
    for (const r of runs) {
      const start = o.text.length
      let text = chars(r.text)
      if (start + text.length > 4000) {
        text = text.slice(0, 4000 - start).replace(/[\uD800-\uDBFF]$/, '')
        notes.add('Long stories stop at 4,000 characters per frame.')
      }
      if (!text) continue
      o.text += text
      const end = o.text.length,
        style = {}
      const color = ink(r.fill, notes)
      if (color.color !== o.color) style.color = color.color
      if (color.opacity !== ink0.opacity || r.fill?.stops)
        notes.add('Text uses solid colors with one opacity per frame.')
      const family = fontFor(r)
      if (family !== font) style.font = family
      if (r.size && r.size !== px) style.scale = clamp(r.size / px, 0.1, 10)
      if (r.tracking) style.tracking = clamp(r.tracking, -0.2, 1.5)
      if (r.strike) style.strike = true
      const features = r.features || []
      if (r.caps) style.case = 'uppercase'
      else if (features.includes('smcp')) style.case = 'smallCaps'
      const script = features.includes('sups')
        ? 8
        : features.includes('subs') || features.includes('sinf')
          ? 16
          : 0
      const paragraph = paragraphOverrides(r, n, p, o, scale, px, notes)
      if (paragraph) style.paragraph = paragraph
      if (Object.keys(style).length) marks.push({ start, end, style })
      const flags = (r.weight >= 600 ? 1 : 0) | (r.italic ? 2 : 0) | (r.underline ? 4 : 0) | script
      if (o.runs.at(-1)?.[2] === flags) o.runs.at(-1)[1] = end
      else o.runs.push([start, end, flags])
      if (
        r.stroke ||
        features.some((k) => !['smcp', 'sups', 'subs', 'sinf', '-kern', 'kern'].includes(k)) ||
        (r.horizontal || 1) !== (head.horizontal || 1)
      )
        notes.add('Check text outlines, OpenType features and character spacing.')
    }
    if (!o.text.trim()) return
    if (o.runs.length === 1) {
      const bits = o.runs[0][2]
      if (bits & 1) o.bold = true
      if (bits & 2) o.italic = true
      if (bits & 4) o.underline = true
      if (!(bits & 24)) delete o.runs
    }
    // Keep common single-line artistic labels in the normal text editor.
    // The font, alignment and baseline can transfer without changing metrics.
    const simpleFamily = [
      'Arial',
      'Helvetica',
      'Georgia',
      'Times New Roman',
      'Verdana',
      'Courier New',
    ].find((f) => f.toLowerCase() === head.font?.toLowerCase())
    if (
      simpleFamily &&
      n.tag === 'TxtA' &&
      !n.baseline &&
      !validBox(n.box) &&
      !o.text.includes('\n') &&
      n.align !== 'Justify' &&
      !p.first &&
      !p.left &&
      !p.right &&
      runs.every(
        (r) =>
          r.font === head.font &&
          !r.caps &&
          !r.strike &&
          !r.features?.some((k) => !['sups', 'subs', 'sinf'].includes(k)) &&
          !r.stroke &&
          !r.fill?.stops &&
          (r.horizontal || 1) === (head.horizontal || 1) &&
          (r.tracking || 0) === (head.tracking || 0),
      ) &&
      marks.every((m) => Object.keys(m.style).every((k) => k === 'tracking'))
    ) {
      o.family = simpleFamily
      if (head.tracking) o.tracking = clamp(head.tracking, -0.1, 0.5)
      const advance = Array.from(o.text).reduce(
        (w, c) => w + (/[ .,:;!ilI]/.test(c) ? 0.28 : /[MW@%]/.test(c) ? 0.92 : 0.58),
        0,
      )
      o.w = clamp((fs * (advance + (o.tracking || 0) * o.text.length) * o.glyphWidth) / 100, 1, 49000)
      o.h = clamp(fs * o.leading, 1, 49000)
      const [x, y] = view.point(...mapPoint(n.matrix, ...(n.anchor || [0, 0])))
      const dx = o.w * (o.align === 'start' ? 0.5 : o.align === 'end' ? -0.5 : 0),
        dy = -0.345 * fs
      const u = Math.cos(axes.theta),
        v = Math.sin(axes.theta)
      return place(o, x + u * dx - v * dy, y + v * dx + u * dy, axes, notes)
    }
    const t = { mode: 'frame', font, vertical: 'top', clip: false, marks }
    if (runs.every((r) => r.features?.includes('-kern'))) t.kern = false
    else if (runs.some((r) => r.features?.includes('-kern')))
      notes.add('Selected kerning settings use the frame default.')
    if (p.after) t.paraGap = clamp(p.after * scale.sy, 0, 2000)
    if (p.first) t.indent = clamp(p.first * scale.sx, -500, 1000)
    if (n.align === 'Justify') t.justify = true
    if (n.columns > 1) {
      t.columns = clamp(n.columns, 1, 12)
      t.gutter = clamp(n.gutter * axes.sx, 0, 2000)
      notes.add('Multiple columns use equal widths and one shared gutter.')
    }
    if (n.baseline) baseline(n, t, notes)
    if (n.tag === 'TxtS' && n.drawing?.type === 'ShpE') o.textArea = { shape: 'ellipse' }
    else if (n.tag === 'TxtS') notes.add('Some shaped text frames were converted to rectangles.')
    o.typeset = TypeLayout.validate(t, o.text.length)
    notes.add('Text stays editable using bundled fonts. Check line breaks and special symbols.')
    let mid
    if (validBox(n.box)) {
      const [x, y, w, h] = n.box
      o.w = Math.max(0.1, w * axes.sx)
      o.h = Math.max(0.1, h * axes.sy)
      mid = view.point(...mapPoint(n.matrix, x + w / 2, y + h / 2))
      const test = TypeLayout.layout(o)
      if (test.overflow)
        notes.add('Text extends beyond a source frame. Enlarge the frame or adjust the type.')
      if (test.missing.length) notes.add('Some characters may require a substitute font.')
    } else {
      const data = TypeLayout.layout({ ...o, w: 49999, h: 49999, align: 'start' })
      o.w = Math.max(1, ...data.columns.flatMap((c) => c.rows.map((r) => r.width))) + fs * 0.05
      o.h = Math.max(fs, data.required)
      const [x, y] = view.point(...mapPoint(n.matrix, ...(n.anchor || [0, 0])))
      const dx = o.w * (o.align === 'start' ? 0.5 : o.align === 'end' ? -0.5 : 0)
      const dy = o.h / 2 - (data.glyphs[0]?.y ?? fs)
      const u = Math.cos(axes.theta),
        v = Math.sin(axes.theta)
      mid = [x + u * dx - v * dy, y + v * dx + u * dy]
      if (data.missing.length) notes.add('Some characters may require a substitute font.')
    }
    return place(o, ...mid, axes, notes)
  }
  function tableLayer(n, view, notes) {
    const { rows, columns, cells } = n
    const w = columns.length - 1,
      h = rows.length - 1
    if (w < 1 || h < 1 || w > 40 || h > 120 || w * h > 2400 || w * h !== cells.length) {
      notes.add('An oversized or incomplete table was omitted.')
      return
    }
    const axes = basis(n.matrix, view, notes)
    const scale = basis(n.typeMatrix || n.matrix, view, notes).sy
    const sizes = (a, s) => a.slice(1).map((x, i) => clamp((x - a[i]) * s, 4, 5000))
    const heights = sizes(rows, axes.sy),
      widths = sizes(columns, axes.sx)
    const grid = Array.from({ length: h }, () => Array(w).fill(null))
    const merges = [],
      styles = {}
    const border = (v) => ({
      width: clamp(v.width * view.s, 0, 20),
      color: ink(v.paint, notes).color,
      dash: v.dash ? 'dash' : 'solid',
    })
    let count = 0
    cells.forEach((v, i) => {
      const r = Math.floor(i / w),
        c = i % w,
        k = Worksheets.column(c) + (r + 1)
      if (v.merged && c) {
        const prev = merges.at(-1)
        if (prev?.[0] === r && prev[3] === c - 1) prev[3] = c
        else merges.push([r, c - 1, r, c])
      }
      const text = v.runs.map((t) => chars(t.text)).join('')
      count += text.length
      grid[r][c] = text || null
      const z = (styles[k] = {})
      const first = v.runs[0]
      if (first)
        Object.assign(z, {
          fs: clamp((first.size || 12) * scale, 3, 200),
          ink: ink(first.fill, notes).color,
          bold: first.weight >= 600,
          italic: !!first.italic,
          underline: !!first.underline,
          font: fontFor(first),
          align: align(first.paragraph?.align),
        })
      z.vertical = v.valign === 'Center' ? 'middle' : v.valign === 'Bottom' ? 'bottom' : 'top'
      z.pad = clamp((v.padding?.[0] || 0) * axes.sx, 0, 200)
      const a = r * (w + 1) + c,
        b = r * w + c
      for (const [side, edge] of [
        ['left', n.vertical?.[a]],
        ['right', n.vertical?.[a + 1]],
        ['top', n.horizontal?.[b]],
        ['bottom', n.horizontal?.[b + w]],
      ])
        if (edge) z[side] = border(edge)
    })
    if (count > 160000 || merges.length > 512) {
      notes.add('A table has too much text or too many merged cells.')
      return
    }
    const table = FigureTables.validate({
      head: 0,
      band: false,
      lines: 'none',
      rows: grid,
      merges,
      heights,
      widths,
      styles,
    })
    const center = view.point(
      ...mapPoint(n.matrix, (columns[0] + columns.at(-1)) / 2, (rows[0] + rows.at(-1)) / 2),
    )
    notes.add('Imported tables use the first text style in each cell.')
    return place({ kind: 'table', table, w: sum(widths), h: sum(heights) }, ...center, axes, notes)
  }

  function localSpace(o, view) {
    const phi = ((o.rot || 0) * Math.PI) / 180,
      u = Math.cos(phi),
      v = Math.sin(phi)
    const local = (x, y) => {
      const point = view.point(x, y)
      const dx = point[0] - o.x - o.w / 2,
        dy = point[1] - o.y - o.h / 2
      return [(dx * u + dy * v) / o.w + 0.5, (dy * u - dx * v) / o.h + 0.5]
    }
    return local
  }
  function localGradient(value, o, local, notes) {
    const [a, b, c, d, tx, ty] = value.matrix
    const [x, y] = local(tx, ty),
      [ax, ay] = local(tx + a, ty + b),
      [bx, by] = local(tx + c, ty + d)
    const matrix = [(ax - x) * o.w, (ay - y) * o.h, (bx - x) * o.w, (by - y) * o.h, x * o.w, y * o.h]
    return paint(
      { ...value, matrix },
      'fill',
      { x: 0, y: 0, w: o.w, h: o.h },
      { s: 1, point: (a, b) => [a, b] },
      notes,
    )
  }
  function maskFor(entry, o, view, notes) {
    const local = localSpace(o, view)
    if (entry.fade) {
      const v = localGradient(entry.fade, o, local, notes)
      if (!v.stops || !['linear', 'radial', 'conical'].includes(v.type)) {
        notes.add('An unsupported transparency field was omitted.')
        return
      }
      return {
        kind: v.type,
        start: v.start,
        end: v.end,
        radius: v.radius,
        ...(v.type === 'conical' ? { aspect: v.aspect, shear: v.shear, reverse: v.reverse } : {}),
        levels: v.stops.map(([x, , a, m]) => [x, a, m]),
        extend: true,
        name: 'Transparency',
      }
    }
    if (entry.image) {
      const { matrix, width, height } = entry.image
      const [x, y] = local(...mapPoint(matrix, 0, 0))
      const [a, b] = local(...mapPoint(matrix, width, 0)),
        [c, d] = local(...mapPoint(matrix, 0, height))
      return {
        kind: 'image',
        src: imgSrc(entry.image),
        matrix: [a - x, b - y, c - x, d - y, x, y],
        name: 'Pixel mask',
      }
    }
    const d = outline(entry.path, local)
    if (d.length >= 250000) {
      notes.add('A clipping path is too complex for a vector mask.')
      return
    }
    return { kind: 'path', d, evenOdd: !!entry.evenOdd, name: entry.name || 'Vector mask' }
  }
  function viewport(box, raw, notes) {
    check(validBox(box), 'This spread has no usable page bounds.')
    const [x, y, w, h] = box
    const s = Math.min(5000 / Math.max(w, h), Math.max(1, 200 / Math.min(w, h)))
    const width = clamp(s * w, 200, 5000),
      height = clamp(s * h, 200, 5000)
    if (Math.abs(s - 1) > 1e-6)
      notes.add('The canvas was scaled to fit. Physical width is kept where possible.')
    const pw = (25.4 * width) / s / (raw.dpi || 96)
    return {
      w: width,
      h: height,
      s,
      printWidth: pw >= 1 && pw <= 2500 ? pw : undefined,
      point: (a, b) => [(a - x) * s + (width - w * s) / 2, (b - y) * s + (height - h * s) / 2],
    }
  }
  const layerNames = {
    path: 'Curve',
    image: 'Image',
    artboard: 'Artboard',
    layer: 'Layer',
    master: 'Master page',
    group: 'Group',
    table: 'Table',
  }
  function sourcePages(raw, options = {}) {
    const list = []
    function push(s, master = false) {
      const boards = s.nodes.filter((t) => t.kind === 'artboard' && validBox(t.box))
      if (options.splitBoards !== false && boards.length && boards.length === s.nodes.length) {
        for (const n of boards)
          list.push({
            nodes: [n],
            box: n.box,
            name: label(n.name, 'Artboard ' + (list.length + 1)),
            master,
          })
        return
      }
      const pages = s.pages || []
      if (options.splitSpreads && pages.length > 1 && pages.every(validBox)) {
        for (const box of pages)
          list.push({
            nodes: s.nodes,
            box,
            name: (master ? 'Master ' : 'Page ') + (list.length + 1),
            master,
            split: true,
          })
      } else
        list.push({
          nodes: s.nodes,
          box: s.bounds,
          name: label(
            s.name,
            (master ? 'Master ' : pages.length > 1 ? 'Spread ' : 'Page ') + (list.length + 1),
          ),
          master,
        })
    }
    for (const s of raw.spreads || []) push(s)
    if (options.masterPages) for (const s of raw.masters || []) push(s, true)
    return list
  }
  function warnings(raw) {
    const labels = [
      [
        'an embedded image file that could not be read',
        'Some source files are unavailable. Review their stored previews or replacements.',
      ],
      ['paragraph leading of an unknown kind', 'Some paragraphs use automatic line spacing.'],
      ['text fields such as page numbers', 'Automatic text fields, including page numbers, were omitted.'],
      ['text whose story could not be read', 'Some text frames could not be read. Check master pages.'],
      ['3D lighting', '3D lighting is approximated with a bevel.'],
      ['adjustment layers', 'Some adjustment layers were omitted. Check the image colors.'],
      ['unpaired stroke descriptors', 'Some strokes are incomplete in the source file.'],
      [
        'unknown layers attached to other layers',
        'Unsupported attached layers were omitted. Check clipping and effects.',
      ],
    ]
    return (raw.warnings || []).map((t) => labels.find(([key]) => t.startsWith(key))?.[1] || t)
  }
  function assetList() {
    const items = new Map()
    return {
      add(name, state) {
        if (!name || !state) return
        const key = assetKey(name)
        const entry = items.get(key) || { name, uses: 0, missing: 0, cached: 0, embedded: 0, relinked: 0 }
        entry.uses++
        entry[state]++
        items.set(key, entry)
      },
      values: () => [...items.values()],
    }
  }
  function overview(raw, options = {}) {
    const assets = assetList()
    const count = (ns, counts, hidden = false) => {
      for (const n of ns) {
        const off = hidden || n.visible === false
        if (n.kind !== 'adjustment') counts[n.kind] = (counts[n.kind] || 0) + 1
        for (const a of n.adjustments || []) {
          const key = a.tag === 'FlRN' ? 'filter' : 'adjustment'
          counts[key] = (counts[key] || 0) + 1
        }
        if (!off || options.includeHidden)
          assets.add(assetName(n), n.image ? (n.assetLinked ? 'cached' : 'embedded') : 'missing')
        if (off) counts.hidden = (counts.hidden || 0) + 1
        if (n.children) count(n.children, counts, off || n.kind === 'adjustment')
      }
    }
    const pages = sourcePages(raw, options).map(({ nodes, box, name, master }, i) => {
      const counts = {}
      count(nodes, counts)
      return { number: i + 1, name, master, bounds: box, counts }
    })
    return {
      version: raw.version,
      savedBy: raw.savedBy,
      dpi: raw.dpi,
      masters: raw.masters?.length || 0,
      spreads: raw.spreads?.length || 0,
      facing: raw.spreads?.some((s) => s.pages?.length > 1) || false,
      preview: raw.preview ? { width: raw.preview.width, height: raw.preview.height } : null,
      pages,
      notes: warnings(raw),
      assets: assets.values(),
    }
  }
  function makePage(item, raw, options, notes, budget) {
    const { w, h, printWidth, ...rest } = viewport(item.box, raw, notes)
    const view = { w, h, ...rest }
    const things = [],
      counts = {}
    const note = (k) => {
      counts[k] = (counts[k] || 0) + 1
    }
    function insert(o, n, state) {
      if (!o) return
      if (
        ![o.x, o.y, o.w, o.h].every((v) => Number.isFinite(v) && Math.abs(v) <= 50000) ||
        o.w <= 0 ||
        o.h <= 0
      ) {
        notes.add('A layer outside the editable coordinate range was omitted.')
        return
      }
      if (item.split) {
        const a = ((o.rot || 0) * Math.PI) / 180,
          r = Math.abs(Math.cos(a)),
          s = Math.abs(Math.sin(a))
        const x = o.x + o.w / 2,
          y = o.y + o.h / 2,
          dx = (r * o.w + s * o.h) / 2,
          dy = (r * o.h + s * o.w) / 2
        if (x + dx <= 0 || x - dx >= w || y + dy <= 0 || y - dy >= h) return
      }
      check(
        things.length < 40000,
        'This page has too many source objects. Choose another page or the embedded preview.',
      )
      o.id = uid()
      o.layerName = label(
        n.kind === 'image' && /[/\\]/.test(n.name || '') && o.resource?.name ? o.resource.name : n.name,
        o.kind === 'text' ? label(o.text, 'Text') : o.resource?.name || layerNames[n.kind] || 'Object',
      )
      if (state.opacity * (o.opacity ?? 1) < 1) o.opacity = state.opacity * (o.opacity ?? 1)
      if (state.blend !== 'normal') o.blend = state.blend
      const appearance = o.appearance || {}
      if (state.masks.length) {
        let cost = state.masks.reduce((t, m) => t + (m.image ? m.image.data.length : m.cost), 0)
        check((budget.clips -= cost) >= 0, 'Too many nested masks for one project. Choose fewer pages.')
        const masks = state.masks
          .slice(-8)
          .map((m) => maskFor(m, o, view, notes))
          .filter(Boolean)
        if (masks.length) appearance.masks = masks
        if (state.masks.length > 8) notes.add('Only the innermost eight masks on a layer are included.')
      }
      if (state.effects.length) {
        if (state.effects.some((v) => v.type !== 'adjustment'))
          notes.add('Layer effects are approximated. Check colors, blur and lighting.')
        appearance.effects = state.effects
          .slice(-16)
          .map((v) => {
            if (v.type === 'overlay' && v.paint?.stops?.length > 1) {
              const p = localGradient(v.paint, o, localSpace(o, view), notes)
              if (p?.stops && ['linear', 'radial', 'conical'].includes(p.type))
                return {
                  ...p,
                  kind: 'gradientOverlay',
                  blend: blend(v.blend, notes),
                  opacity: p.opacity * clamp(v.alpha ?? 1),
                }
            }
            return effect(v, view, notes)
          })
          .filter(Boolean)
        if (state.effects.length > 16) notes.add('Only the last 16 effects on a layer are included.')
      }
      if (Object.keys(appearance).length) o.appearance = appearance
      LayerTree.put(o, state.folders, { locked: !!n.locked, hidden: n.visible === false })
      check(
        (budget.bytes -= JSON.stringify(o).length) >= 0,
        'Choose fewer pages or a smaller document to stay within the project size limit.',
      )
      things.push(o)
      if (o.vector?.paths) {
        note('artwork')
        counts.parts = (counts.parts || 0) + o.vector.paths.length
      } else note(o.kind)
      return true
    }
    const clip = (path, evenOdd = false) => ({
      path,
      evenOdd,
      cost: path.reduce((n, x) => n + 30 + x.curves.length * 32, 0),
    })
    function adjustments(n) {
      const list = (n.adjustments || []).map((a) => adjustment(a, notes, options, view)).filter(Boolean)
      for (const value of list) note(value.correction.kind === 'blur' ? 'filter' : 'adjustment')
      if (list.some((v) => v.correction.kind === 'blur'))
        notes.add('Gaussian blur stays editable. Compare its softness and edges with the original.')
      if (list.some((v) => v.correction.kind !== 'blur'))
        notes.add(
          'Color adjustments are editable. Verify interpolation, channel weights and clipping against the original.',
        )
      return list
    }
    function chain(a, b) {
      if (a.length + b.length > 16) notes.add('Only the last 16 effects on a layer are included.')
      return a.length ? [...a, ...b].slice(-16) : b
    }
    function siblings(nodes, parent) {
      // A standalone adjustment affects preceding siblings in the same scope.
      // Walk backwards once, then place visible artwork in original paint order.
      const scopes = []
      let post = parent.effects
      for (let i = nodes.length - 1; i >= 0; i--) {
        const node = nodes[i]
        if (node.kind === 'adjustment') {
          const tail = adjustments(node)
          if (node.children?.length) {
            // A clipping child of a correction has no visible shape of its
            // own on the page. Never promote it to a visible sibling.
            notes.add(
              options.includeHidden
                ? 'Content clipped to an adjustment is available in a hidden group.'
                : 'Content clipped to an adjustment is hidden. Enable Include hidden layers to recover the group.',
            )
            if (options.includeHidden) scopes[i] = []
            else note('hidden')
          }
          if (tail.length && i > 1)
            notes.add(
              'Group adjustments and filters are editable on each affected member. Check overlapping artwork.',
            )
          post = chain(tail, post)
        } else scopes[i] = post
      }
      for (let i = 0; i < nodes.length; i++)
        if (scopes[i]) {
          const n = nodes[i]
          if (n.kind === 'adjustment')
            walk(
              {
                ...n,
                kind: 'group',
                name: n.name || 'Clipped content',
                visible: false,
                opacity: 1,
                adjustments: [],
                effects: [],
              },
              { ...parent, effects: [] },
            )
          else walk(n, { ...parent, effects: scopes[i] })
        }
    }
    // A group effect operates on the composited artwork. Repeating it on
    // individual paths changes overlaps, and creates a filter per curve.
    // Preserve group names as part selections without changing paint order.
    function styledGroup(n) {
      if (
        options.curves === 'layers' ||
        n.kind !== 'group' ||
        !n.children?.length ||
        n.path?.length ||
        !(
          n.effects?.length ||
          n.adjustments?.length ||
          n.opacity < 1 ||
          n.transparency ||
          n.mask?.length ||
          n.pixelMask
        )
      )
        return
      const paths = [],
        sets = [],
        used = new Set(),
        messages = new Set()
      let remaining = 24000,
        count = 0,
        bytes = 0
      function add(node, depth) {
        if (
          ++count > 24000 ||
          depth > 32 ||
          node.visible === false ||
          node.locked ||
          node.effects?.length ||
          node.adjustments?.length ||
          node.transparency ||
          node.mask?.length ||
          node.pixelMask ||
          (node.blend && !['Normal', 'PassThrough'].includes(node.blend))
        )
          return false
        if (node.kind === 'group') {
          if (node.opacity < 1 || node.path?.length || !node.children?.length) return false
          const first = paths.length
          for (const child of node.children) if (!add(child, depth + 1)) return false
          const length = paths.length - first
          const base = label(node.name).slice(0, 70).trim()
          if (base && length) {
            if (sets.length >= 128 || length > remaining) return false
            let name = base
            for (let i = 2; used.has(name.toLowerCase()); i++) {
              const suffix = ' ' + i
              name = base.slice(0, 70 - suffix.length) + suffix
            }
            used.add(name.toLowerCase())
            sets.push({ name, slots: Array.from({ length }, (_, i) => first + i) })
            remaining -= length
          }
          return true
        }
        if (
          node.kind !== 'path' ||
          node.children?.length ||
          paths.length >= 12000 ||
          node.strokes?.some((v) => v.profile?.length)
        )
          return false
        const part = shape(node, view, messages)
        if (!part || part.kind !== 'path' || (bytes += part.d.length) > 8 * 1024 * 1024) return false
        if (node.name) part.layerName = label(node.name)
        if (node.opacity < 1) part.opacity = (part.opacity ?? 1) * clamp(node.opacity)
        paths.push(part)
        return true
      }
      for (const child of n.children) if (!add(child, 1)) return
      if (paths.length < 2) return
      const result = VectorArtwork.group(paths, label(n.name, 'Vector artwork'))
      if (!result) return
      if (sets.length) result.partSets = PartSets.validate(sets, paths.length)
      for (const message of messages) notes.add(message)
      return result
    }
    function walk(n, parent) {
      if (n.visible === false && !options.includeHidden) {
        note('hidden')
        return
      }
      if (n.kind === 'master' && options.masters === 'omit') return
      const hasChildren = !!n.children?.length
      const artwork = styledGroup(n)
      let folders = parent.folders
      if (hasChildren && !artwork) {
        if (folders.length >= 23) notes.add('Some nested groups were flattened to keep layers editable.')
        else {
          const group = { id: uid(), name: label(n.name, layerNames[n.kind] || 'Group') }
          if (n.visible === false) group.hidden = true
          if (n.locked || (n.kind === 'master' && options.masters !== 'editable')) group.locked = true
          folders = [...folders, group]
        }
      }
      const mode = blend(n.blend, notes)
      if (hasChildren && !artwork && (n.opacity < 1 || mode !== 'normal' || n.effects?.length))
        notes.add('Group opacity, blends and effects apply to each member. Check overlapping artwork.')
      const masks = parent.masks.slice()
      if (n.mask?.length) masks.push(clip(n.mask))
      if (n.pixelMask) masks.push({ image: n.pixelMask })
      if (n.transparency?.stops)
        masks.push({ fade: n.transparency, cost: n.transparency.stops.length * 40 })
      const state = {
        folders,
        masks,
        opacity:
          parent.opacity *
          clamp(n.opacity ?? 1) *
          (Array.isArray(n.transparency) ? ink(n.transparency, notes).opacity : 1),
        effects: chain([...adjustments(n), ...(n.effects || [])], parent.effects),
        blend: mode === 'normal' ? parent.blend : mode,
      }
      if (artwork) {
        insert(artwork, n, state)
        return
      }
      let top
      if (n.kind === 'path' || n.kind === 'artboard') {
        const strokes = n.strokes || []
        if (hasChildren && strokes.some((s) => !s.behind))
          top = { ...n, strokes: strokes.filter((s) => !s.behind), fills: [] }
        const base = top ? { ...n, strokes: strokes.filter((s) => s.behind) } : n
        if (!hasChildren || base.strokes?.length || base.fills?.some(Boolean))
          insert(shape(base, view, notes), n, state)
      } else if (n.kind === 'text') insert(textLayer(n, view, notes), n, state)
      else if (n.kind === 'image') {
        const image = placement(n, budget.images, view, notes)
        if (image && insert(image.object, n, state)) {
          budget.assets.add(image.name, image.state)
          if (['relinked', 'missing', 'cached'].includes(image.state)) note(image.state)
        }
      } else if (n.kind === 'table') insert(tableLayer(n, view, notes), n, state)
      else if (n.kind === 'unknown') {
        note('unsupported')
        notes.add('Some source objects could not be represented. Compare with the saved preview.')
      }
      if (hasChildren) {
        const child = n.path?.length ? { ...state, masks: [...masks, clip(n.path, n.evenOdd)] } : state
        siblings(n.children, child)
      }
      if (top) insert(shape(top, view, notes), n, state)
    }
    const root = { opacity: 1, folders: [], masks: [], effects: [], blend: 'normal' }
    siblings(item.nodes, root)
    if (counts.hidden) notes.add('Hidden layers were omitted. Enable Include hidden layers to keep them.')
    if (!things.length) notes.add('At least one page has no supported visible artwork.')
    const grouped = VectorArtwork.compact(things, options.curves)
    if (grouped.parts) {
      counts.parts = (counts.parts || 0) + grouped.parts
      counts.artwork = (counts.artwork || 0) + grouped.layers
      counts.path = Math.max(0, (counts.path || 0) - grouped.parts)
    }
    if (counts.parts) notes.add(VectorArtwork.note({ parts: counts.parts, layers: counts.artwork }))
    check(
      grouped.things.length <= 1500,
      'This page exceeds 1,500 layers. Try grouping curves as editable parts or choose another page.',
    )
    return {
      page: {
        id: uid(),
        name: item.name,
        w,
        h,
        things: grouped.things,
        ...(printWidth ? { printWidth } : {}),
      },
      counts,
    }
  }
  function convert(raw, name, options = {}) {
    const notes = new Set(warnings(raw))
    const mode = options.mode || 'editable'
    check(['editable', 'preview'].includes(mode), 'Choose editable layers or a preview image.')
    check(
      ['locked', 'editable', 'omit'].includes(options.masters || 'locked'),
      'Choose a master page option.',
    )
    const preview = mode === 'preview'
    if (preview) check(raw.preview?.data, 'This document has no embedded preview.')
    const sources = preview ? [] : sourcePages(raw, options)
    if (preview) {
      const { width: w, height: h } = raw.preview
      sources.push({
        name: 'Preview',
        box: [0, 0, w, h],
        nodes: [
          { name: 'Saved preview', kind: 'image', image: { ...raw.preview, matrix: [1, 0, 0, 1, 0, 0] } },
        ],
      })
      notes.add('The saved preview is a single low-resolution image. It has no editable source layers.')
    }
    check(sources.length, 'No editable pages found. Try the embedded preview.')
    const numbers = preview ? [1] : (options.pages ?? sources.map((_, i) => i + 1))
    check(
      Array.isArray(numbers) &&
        numbers.length > 0 &&
        numbers.length <= 64 &&
        new Set(numbers).size === numbers.length &&
        numbers.every((v) => Number.isInteger(v) && v >= 1 && v <= sources.length),
      'Choose up to 64 different page numbers from the document.',
    )
    const pages = [],
      budget = {
        clips: 18000000,
        bytes: 24000000,
        images: prepareImages(preview ? [] : options.resources, options.relink),
        assets: assetList(),
      }
    const [first, ...rest] = numbers.map((number) => {
      const { page, counts } = makePage(sources[number - 1], raw, options, notes, budget)
      pages.push({ number, name: page.name, id: page.id, counts, layers: page.things.length })
      return page
    })
    const { id, name: firstName, ...body } = first
    const assets = budget.assets.values()
    const applied = assets.filter((o) => o.relinked).length
    if (budget.images.replacements.size > applied)
      notes.add(
        'Some chosen images did not match a selected placement. Check the names and replacement scope.',
      )
    return {
      assets,
      project: {
        name: label(String(name || '').replace(/\.(af|afdesign|afphoto|afpub)$/i, ''), 'Affinity figure'),
        ...body,
        ...(raw.artworkCredits && { importCredit: chars(raw.artworkCredits).slice(0, 32000) }),
        board: id,
        artboards: [{ id, name: firstName }, ...rest],
      },
      notes: [...notes],
      pages,
    }
  }
  return { overview, convert, prepareImages, assetKey, place: PdfDocuments.place }
})()
