// Color corrections use normalized sRGB display values. They never alter source
// measurements. The same validated controls drive preview, SVG and export.
const TonalAdjustments = (() => {
  const names = {
    curves: 'Curves',
    levels: 'Levels',
    exposure: 'Exposure & gamma',
    brightnessContrast: 'Brightness & contrast',
    balance: 'Color balance',
    mixer: 'Channel mixer',
    monochrome: 'Black & white',
    invert: 'Invert',
    threshold: 'Threshold',
    posterize: 'Posterize',
    gradientMap: 'Gradient map',
    recolor: 'Recolor',
    ...ColorRanges.names,
  }
  const channels = ['rgb', 'red', 'green', 'blue']
  const luma = [0.2126, 0.7152, 0.0722]
  const presets = {
    straight: [
      [0, 0],
      [1, 1],
    ],
    contrast: [
      [0, 0],
      [0.24, 0.15],
      [0.76, 0.85],
      [1, 1],
    ],
    lift: [
      [0, 0],
      [0.22, 0.39],
      [0.57, 0.68],
      [1, 1],
    ],
    print: [
      [0, 0],
      [0.17, 0.23],
      [0.59, 0.57],
      [0.84, 0.77],
      [1, 0.96],
    ],
    reverse: [
      [0, 1],
      [1, 0],
    ],
  }
  const raw = { curves: presets.straight, levels: [0, 1, 1, 0, 1] }
  const blank = (kind) => structuredClone(raw[kind])
  const is = (kind) => typeof kind === 'string' && Object.hasOwn(names, kind)
  function read(v, { check, obj, n, pick, arr, color, bool }) {
    if (Object.hasOwn(ColorRanges.names, v.kind)) return ColorRanges.read(v, { n, check, arr, obj, bool })
    const fields = {
      curves: 'channels interpolation',
      levels: 'channels extend',
      exposure: 'stopsEV gamma offset workingGamma',
      brightnessContrast: 'brightness contrast preserveEnds',
      balance: 'tones',
      mixer: 'matrix',
      monochrome: 'weights',
      threshold: 'cutoff',
      posterize: 'steps',
      gradientMap: 'map space',
      recolor: 'hue saturation lightness',
    }
    const { kind } = v
    obj(v, 'kind name hidden opacity ' + (fields[kind] || ''))
    const out = {}
    switch (kind) {
      case 'curves':
      case 'levels': {
        const data = v.channels ?? {}
        obj(data, channels.join(' '))
        const ch = (out.channels = { rgb: blank(kind) })
        if (kind === 'curves')
          out.interpolation = pick(v.interpolation ?? 'smooth', ['smooth', 'natural', 'linear'])
        if (kind === 'levels' && v.extend != null) out.extend = bool(v.extend)
        for (const [key, values] of Object.entries(data)) {
          if (kind === 'levels') {
            const [b, w, g, low, high] = arr(values, 5, 0, 10)
            check(
              w <= 1 && w > b && g >= 0.1 && low <= 1 && high <= 1,
              'Choose a black point below white, gamma from 0.1 to 10 and output levels from 0 to 1.',
            )
            ch[key] = [b, w, g, low, high]
          } else {
            check(
              Array.isArray(values) && values.length >= 2 && values.length <= 32,
              'Set 2–32 points on each curve.',
            )
            ch[key] = values.map((p, i) => {
              const point = arr(p, 2, 0, 1)
              check(
                !i || point[0] - values[i - 1][0] >= 0.000001,
                'Curve points need distinct inputs in increasing order.',
              )
              return point
            })
          }
        }
        break
      }
      case 'exposure':
        out.stopsEV = n(v.stopsEV ?? 0, -10, 10)
        if (v.workingGamma != null) out.workingGamma = n(v.workingGamma, 0.1, 10)
        out.offset = n(v.offset ?? 0, -1, 1)
        out.gamma = n(v.gamma ?? 1, 0.1, 10)
        break
      case 'brightnessContrast':
        out.brightness = n(v.brightness ?? 0, -1, 1)
        out.contrast = n(v.contrast ?? 1, 0, 4)
        if (v.preserveEnds != null) out.preserveEnds = bool(v.preserveEnds)
        break
      case 'balance':
      case 'mixer': {
        const mix = kind === 'mixer',
          field = mix ? 'matrix' : 'tones'
        const rows =
          v[field] ??
          (mix
            ? [
                [1, 0, 0, 0],
                [0, 1, 0, 0],
                [0, 0, 1, 0],
              ]
            : [
                [0, 0, 0],
                [0, 0, 0],
                [0, 0, 0],
              ])
        check(Array.isArray(rows) && rows.length === 3, 'Set three rows for this color correction.')
        out[field] = rows.map((r) => arr(r, mix ? 4 : 3, mix ? -2 : -1, mix ? 2 : 1))
        break
      }
      case 'monochrome':
        out.weights = arr(v.weights ?? luma, 3, -2, 2)
        break
      case 'threshold':
        out.cutoff = n(v.cutoff ?? 0.5)
        break
      case 'posterize':
        out.steps = n(v.steps ?? 6, 2, 64)
        check(Number.isInteger(out.steps), 'Choose a whole number of steps.')
        break
      case 'gradientMap': {
        const map = v.map ?? [
          [0, '#1F2058'],
          [0.46, '#417DC1'],
          [0.76, '#61CBB2'],
          [1, '#FDDF84'],
        ]
        check(Array.isArray(map) && map.length >= 2 && map.length <= 20, 'Choose 2–20 gradient colors.')
        out.space = pick(v.space ?? 'srgb', ['srgb', 'linear', 'oklab', 'step'])
        out.map = map.map((p, i) => {
          check(
            Array.isArray(p) && p.length === 2 && (!i || p[0] >= map[i - 1][0]),
            'Put gradient colors in order of brightness.',
          )
          return [n(p[0]), color(p[1])]
        })
        break
      }
      case 'recolor':
        out.hue = n(v.hue ?? 205, 0, 360)
        out.saturation = n(v.saturation ?? 0.78)
        out.lightness = n(v.lightness ?? 0, -1, 1)
    }
    return out
  }
  const clip = (x) => Math.max(0, Math.min(1, x))
  // Second derivatives for a natural cubic spline, also used when exchanging
  // curve points with a layered drawing. Endpoints have zero curvature.
  function secondDerivatives(knots) {
    const y = knots.map(() => 0),
      u = y.slice()
    for (let i = 1; i < knots.length - 1; i++) {
      const [x0, a] = knots[i - 1],
        [x1, b] = knots[i],
        [x2, c] = knots[i + 1]
      const f = (x1 - x0) / (x2 - x0),
        p = 2 + f * y[i - 1]
      y[i] = (f - 1) / p
      u[i] = ((6 * ((c - b) / (x2 - x1) - (b - a) / (x1 - x0))) / (x2 - x0) - f * u[i - 1]) / p
    }
    for (let i = y.length - 2; i > 0; i--) y[i] = y[i] * y[i + 1] + u[i]
    return y
  }
  // Monotone cubic Hermite interpolation. A reversal gets a horizontal
  // tangent so a flat section cannot acquire a spurious peak.
  function curve(knots, mode) {
    const second = mode === 'natural' ? secondDerivatives(knots) : null
    const m = knots.length - 1
    const h = knots.slice(1).map(([x], i) => x - knots[i][0])
    const slope = h.map((d, i) => (knots[i + 1][1] - knots[i][1]) / d)
    const tangent = knots.map((_, i) => {
      if (i === 0) return slope[0]
      if (i === m) return slope[m - 1]
      const a = slope[i - 1],
        b = slope[i]
      if (a * b <= 0) return 0
      const u = 2 * h[i] + h[i - 1],
        v = h[i] + 2 * h[i - 1]
      return (u + v) / (u / a + v / b)
    })
    return (x) => {
      if (x <= knots[0][0]) return knots[0][1]
      if (x >= knots[m][0]) return knots[m][1]
      const i = knots.findIndex((p) => p[0] > x) - 1
      const [x0, y0] = knots[i],
        y1 = knots[i + 1][1]
      const t = (x - x0) / h[i],
        s = 1 - t
      if (mode === 'linear') return y0 * s + y1 * t
      if (second)
        return clip(
          y0 * s + y1 * t + (((s ** 3 - s) * second[i] + (t ** 3 - t) * second[i + 1]) * h[i] ** 2) / 6,
        )
      return clip(
        y0 * s * s * (1 + 2 * t) +
          y1 * t * t * (1 + 2 * s) +
          h[i] * s * t * (s * tangent[i] - t * tangent[i + 1]),
      )
    }
  }
  function levels([b, w, g, low, high], extend = false) {
    return (x) => {
      const t = (x - b) / (w - b)
      return clip(low + (high - low) * (extend && (t < 0 || t > 1) ? t : clip(t) ** (1 / g)))
    }
  }
  function channel(v, k) {
    const p = v.channels[k] || raw[v.kind]
    return v.kind === 'curves' ? curve(p, v.interpolation) : levels(p, v.extend)
  }
  function shade(v, value) {
    const h = v.hue / 30,
      s = v.saturation
    const l = v.lightness >= 0 ? value + (1 - value) * v.lightness : value * (1 + v.lightness)
    const a = s * Math.min(l, 1 - l)
    return [0, 8, 4].map((n) => {
      const k = (n + h) % 12
      return l - a * Math.max(-1, Math.min(1, k - 3, 9 - k))
    })
  }
  const keep = (v) => Math.round(v * 1e6) / 1e6
  const samples = (f, count = 256) => Array.from({ length: count }, (_, i) => f(i / (count - 1)))
  function tables(v) {
    switch (v.kind) {
      case 'curves':
      case 'levels': {
        const master = channel(v, 'rgb')
        return channels.slice(1).map((c) => {
          const single = channel(v, c)
          return samples((x) => single(master(x)))
        })
      }
      case 'gradientMap':
      case 'recolor': {
        const r = samples((t) =>
          v.kind === 'gradientMap' ? ColorBook.rgb(FieldPaint.rampAt(v.map, t, v.space)[0]) : shade(v, t),
        )
        return [0, 1, 2].map((i) => r.map((color) => color[i]))
      }
      case 'balance':
        return [0, 1, 2].map((i) => {
          const [low, mid, high] = v.tones.map((row) => row[i])
          return samples((t) => clip(t + low * (1 - t) ** 2 + mid * 4 * t * (1 - t) + high * t * t))
        })
      default: {
        let fn
        switch (v.kind) {
          case 'invert':
            fn = (x) => 1 - x
            break
          case 'threshold':
            fn = (x) => Number(x >= v.cutoff)
            break
          case 'posterize':
            fn = (x) => x
            break
          case 'brightnessContrast':
            fn = (x) => {
              if (!v.preserveEnds) return clip((x - 0.5) * v.contrast + 0.5 + v.brightness)
              const y = clip(x + 2 * v.brightness * x * (1 - x))
              return clip(y + (v.contrast - 1) * 2 * y * (1 - y) * (2 * y - 1))
            }
            break
          case 'exposure':
            // Convert the exposure gain back to display space. Offset and output
            // gamma still operate after the gain, as on existing documents.
            fn = (x) => clip(2 ** (v.stopsEV / (v.workingGamma ?? 1)) * x + v.offset) ** (1 / v.gamma)
            break
          default:
            throw Error('Choose a tonal adjustment.')
        }
        return Array(3).fill(samples(fn, v.kind === 'posterize' ? v.steps : v.kind === 'invert' ? 2 : 256))
      }
    }
  }
  function render(v, src, emit) {
    if (Object.hasOwn(ColorRanges.names, v.kind)) return ColorRanges.render(v, src, emit)
    const mat = (rows) =>
      emit(
        'feColorMatrix',
        'in="' +
          src +
          '" type="matrix" values="' +
          [...rows.flatMap(([r, g, b, k]) => [r, g, b, 0, k ?? 0]), 0, 0, 0, 1, 0].join(' ') +
          '"',
      )
    if (v.kind === 'mixer') return mat(v.matrix)
    if (v.kind === 'monochrome') return mat(Array(3).fill(v.weights))
    if (['threshold', 'gradientMap'].includes(v.kind)) src = mat(Array(3).fill(luma))
    if (v.kind === 'recolor') src = ColorRanges.render({ kind: 'intensity' }, src, emit)
    const type = ['posterize', 'threshold'].includes(v.kind) ? 'discrete' : 'table'
    const fs = tables(v).map(
      (a, i) => '<feFunc' + 'RGB'[i] + ' type="' + type + '" tableValues="' + a.map(keep).join(' ') + '"/>',
    )
    return emit('feComponentTransfer', 'in="' + src + '"', fs.join(''))
  }
  // A small isolated preview in page coordinates. This is intentionally a
  // display histogram, not a histogram of the source measurement array.
  function sampleFrame(o, box, before) {
    const effects = (o.appearance?.effects || []).slice()
    if (o.blur) effects.push(Appearance.effect({ kind: 'blur', blur: o.blur }))
    if (o.shadow) effects.push(Appearance.effect({ kind: 'shadow', ...o.shadow }))
    const index = before ?? effects.length
    if (!Number.isInteger(index) || index < 0 || index > effects.length)
      throw Error('Choose a position within the effect stack.')
    if (![box.x, box.y, box.w, box.h].every(Number.isFinite) || o.inset || o.clips || o.maskLayer)
      throw Error('Choose a single independent layer to inspect its colors.')
    const { x, y } = box,
      w = Math.max(1, box.w, box.h / 480),
      h = Math.max(1, box.h, box.w / 480)
    const size = 480 / Math.max(w, h)
    const width = Math.max(1, Math.round(w * size)),
      height = Math.max(1, Math.round(h * size))
    const layer = {
      ...o,
      x: o.x - x,
      y: o.y - y,
      opacity: 1,
      hidden: false,
      blend: undefined,
      blur: undefined,
      shadow: undefined,
      appearance: { ...o.appearance, effects: effects.slice(0, index) },
    }
    if (!index) delete layer.appearance.effects
    if (!Object.keys(layer.appearance).length) delete layer.appearance
    return { scene: { w, h, things: [layer] }, x, y, w, h, width, height, before: index }
  }
  function distribution(pixels, premultiplied = false) {
    const hist = Object.fromEntries(channels.map((c) => [c, new Float64Array(256)]))
    for (let i = 0; i < pixels.length; i += 4) {
      const a = pixels[i + 3] / 255
      if (!a) continue
      const scale = premultiplied ? 1 / a : 1
      const r = Math.min(255, Math.round(pixels[i] * scale)),
        g = Math.min(255, Math.round(pixels[i + 1] * scale)),
        b = Math.min(255, Math.round(pixels[i + 2] * scale))
      hist.red[r] += a
      hist.green[g] += a
      hist.blue[b] += a
      hist.rgb[Math.round(r * luma[0] + g * luma[1] + b * luma[2])] += a
    }
    return hist
  }
  function extent(hist, trim = 0) {
    if (!Number.isFinite(trim) || trim < 0 || trim > 0.1)
      throw Error('Trim from 0 to 10% at each end of the range.')
    const sum = hist.reduce((n, k) => n + k, 0)
    if (!sum) return null
    function cut(p) {
      let t = 0
      for (let i = 0; i < hist.length; i++) {
        t += hist[i]
        if (t > p * sum && hist[i] > 0) return i
      }
      return 255
    }
    const black = cut(trim),
      white = trim === 0 ? hist.findLastIndex((x) => x > 0) : cut(1 - trim)
    return {
      black,
      white,
      mean: keep(hist.reduce((n, k, i) => n + k * i, 0) / sum),
      median: cut(0.5),
      levels: black < white ? [black / 255, white / 255, 1, 0, 1] : null,
    }
  }
  async function inspect(layer, box, settings, graphics) {
    if (!graphics?.pixels) throw Error('Use the desktop app to sample a layer.')
    const f = sampleFrame(layer, box, settings.before)
    const trim = settings.trim ?? 0
    if (!Number.isFinite(trim) || trim < 0 || trim > 0.1)
      throw Error('Trim from 0 to 10% at each end of the range.')
    const { pixels, width, height } = await graphics.pixels(f.scene, f.width)
    const counts = distribution(pixels, true)
    const summary = Object.fromEntries(
      channels.map((k) => [
        k,
        { ...extent(counts[k], trim), ...(settings.bins ? { bins: Array.from(counts[k], keep) } : {}) },
      ]),
    )
    return {
      layer: layer.id,
      before: f.before,
      trim,
      width,
      height,
      channels: summary,
      note: 'Approximate isolated display values from 0 to 255. RGB uses luminance. Bins weight pixels by opacity before layer blending. Levels are normalized. No source measurements were sampled.',
    }
  }
  const guide = {
    selective: {
      rangeOrder: ColorRanges.labels,
      componentOrder: ColorRanges.components,
      usage:
        'Set ranges to nine [cyan,magenta,yellow,black] rows in −1…1. relative true scales the change by available color. For grayMix set grays to six grayscale weights in −2…2 in the first six ranges. hsl accepts hue −180…180, saturation and lightness −1…1.',
    },
    histogram:
      'Use inspect_figure with histogram:{layer, before, trim, bins} for an isolated layer. Omit before for final artwork. Use 0 for the input to the first effect. trim is 0–0.1 per tail. Set bins:true to include all 256 bins. Suggested levels are for display only.',
    intent:
      'Display adjustments only. Source files, values, units and measurements are unchanged. Add to effects in back-to-front order. Use hidden to compare. Set opacity to mix with the previous appearance.',
    channels:
      'Curves and levels accept channels.rgb, red, green and blue. Apply rgb first. Omitted color channels are identity. Curve points are 2–32 increasing [input,output] pairs in 0–1 with smooth, natural or linear interpolation. Set extend:true for linear tails outside the input levels and preserveEnds:true for a curved brightnessContrast response. Level arrays are [black,white,gamma,outputBlack,outputWhite]. Gamma 0.1–10. All other levels 0–1. Black must be below white.',
    example: {
      kind: 'curves',
      channels: {
        rgb: presets.contrast,
        red: [
          [0, 0],
          [0.55, 0.61],
          [1, 1],
        ],
      },
    },
    color:
      'For mixer give three output rows [red,green,blue,bias] in −2…2. For balance give tones in shadows, midtones, highlights order with RGB offsets in −1…1. For monochrome set three weights. For gradientMap set map to 2–20 [brightness,hex] pairs in ascending order and space to srgb, linear, oklab or step.',
    range:
      'Exposure uses stopsEV from −10 to 10, offset −1 to 1 and output gamma 0.1–10. Optional input workingGamma from 0.1 to 10 divides the display gain exponent. Use 1 for direct display values (default) or 2.2 to approximate linear light. Recolor hue is 0–360, saturation 0–1 and lightness −1 to 1. Brightness −1 to 1 and contrast 0–4. Threshold uses cutoff 0–1. Posterize uses 2–64 integer steps.',
  }
  return {
    is,
    names,
    channels,
    presets,
    read,
    blank,
    secondDerivatives,
    curve,
    levels,
    channel,
    render,
    tables,
    guide,
    sampleFrame,
    distribution,
    extent,
    inspect,
  }
})()
