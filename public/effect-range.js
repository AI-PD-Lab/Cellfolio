// A range belongs to one effect. Only its blending coverage changes, so later
// effects see the result and all source artwork remains available for editing.
const EffectRange = (() => {
  const names = {
    luminance: 'Brightness range',
    hue: 'Hue range',
    chroma: 'Chroma',
    red: 'Red channel',
    green: 'Green channel',
    blue: 'Blue channel',
    alpha: 'Opacity range',
    detail: 'Local detail',
  }
  const presets = {
    shadows: { channel: 'luminance', low: 0, high: 0.25, soft: 0.25 },
    midtones: { channel: 'luminance', low: 0.35, high: 0.65, soft: 0.3 },
    highlights: { channel: 'luminance', low: 0.75, high: 1, soft: 0.25 },
  }
  const defaults = (channel) =>
    presets[channel] ||
    (channel === 'hue'
      ? { channel, center: 0, radius: 30, soft: 15, minimum: 0.05 }
      : channel === 'detail'
        ? { channel, low: 0.08, high: 1, soft: 0.07, blur: 5 }
        : { channel, low: 0.2, high: 0.8, soft: 0.12 })
  function read(v, { pick, obj, check, n, bool }) {
    const channel = pick(v?.channel ?? 'luminance', Object.keys(names))
    const hue = channel === 'hue'
    obj(
      v,
      'channel source invert soft ' +
        (hue ? 'center radius minimum' : channel === 'detail' ? 'low high blur' : 'low high'),
    )
    const out = {
      channel,
      source: pick(v.source ?? 'input', ['input', 'original']),
      invert: bool(v.invert ?? false),
    }
    out.soft = n(v.soft ?? (hue ? 15 : 0), 0, hue ? 180 : 1)
    if (hue) {
      out.center = n(v.center ?? 0, 0, 360)
      out.radius = n(v.radius ?? 30, 0, 180)
      out.minimum = n(v.minimum ?? 0.05)
    } else {
      out.low = n(v.low ?? 0)
      out.high = n(v.high ?? 1)
      check(out.high >= out.low, 'Set the lower limit at or below the upper limit.')
      if (channel === 'detail') out.blur = n(v.blur ?? 5, 0.1, 120)
    }
    return out
  }
  const clip = (x) => Math.min(1, Math.max(0, x))
  function amount(x, lo, hi, soft) {
    const d = Math.max(0, lo - x, x - hi)
    if (!d) return 1
    if (!soft || d >= soft) return 0
    const t = d / soft
    return 1 - t * t * (3 - 2 * t)
  }
  function value(v, x, chroma = 1) {
    const h = v.channel === 'hue'
    const a = h
      ? amount(x * 180, 0, v.radius, v.soft) * neutral(v, chroma)
      : amount(x, v.low, v.high, v.soft)
    return v.invert ? 1 - a : a
  }
  function neutral(v, x) {
    if (!x) return 0
    if (!v.minimum || x === 1) return 1
    return clip((x - v.minimum) / Math.min(0.04, 1 - v.minimum || 0.04))
  }
  function fromRGB(r, g, b, a) {
    const low = Math.min(r, g, b),
      high = Math.max(r, g, b),
      c = high - low
    let h = !c ? 0 : high === r ? (g - b) / c : high === g ? 2 + (b - r) / c : 4 + (r - g) / c
    return {
      luminance: 0.2126 * r + 0.7152 * g + 0.0722 * b,
      red: r,
      green: g,
      blue: b,
      alpha: a,
      chroma: c,
      hue: (h * 60 + 360) % 360,
    }
  }
  function coverage(v, input, emit) {
    const src = v.source === 'original' ? 'SourceGraphic' : input
    const matrix = (s, rows) =>
      emit('feColorMatrix', `in="${s}" type="matrix" values="${rows.flat().join(' ')}"`)
    const luma = [0.2126, 0.7152, 0.0722, 0, 0],
      zero = [0, 0, 0, 0, 0]
    const rows = {
      luminance: luma,
      red: [1, 0, 0, 0, 0],
      green: [0, 1, 0, 0, 0],
      blue: [0, 0, 1, 0, 0],
      alpha: [0, 0, 0, 1, 0],
    }
    const toAlpha = (s, row = rows.red) => matrix(s, [zero, zero, zero, row])
    const table = (s, f) => {
      const values = Array.from({ length: 256 }, (_, i) => Math.round(f(i / 255) * 100000) / 100000)
      return emit(
        'feComponentTransfer',
        `in="${s}"`,
        `<feFuncA type="table" tableValues="${values.join(' ')}"/>`,
      )
    }
    if (v.channel === 'hue') {
      const { distance, chroma } = ColorRanges.render({ kind: 'hueDistance', hue: -v.center }, src, emit)
      const angle = table(toAlpha(distance), (x) => amount(x * 180, 0, v.radius, v.soft))
      const weight = table(toAlpha(chroma), (x) => neutral(v, x))
      const gate = emit('feComposite', `in="${angle}" in2="${weight}" operator="in"`)
      return v.invert
        ? emit('feComponentTransfer', `in="${gate}"`, '<feFuncA type="linear" slope="-1" intercept="1"/>')
        : gate
    }
    let raw
    if (v.channel === 'detail') {
      // Blur in the source space, then compare unassociated luminances. A
      // constant-colored edge stays flat even where coverage fades to zero.
      const gray = (s) => matrix(s, [luma, luma, luma, [0, 0, 0, 0, 1]])
      const blur = emit('feGaussianBlur', `in="${src}" stdDeviation="${v.blur}"`)
      raw = toAlpha(emit('feBlend', `in="${gray(src)}" in2="${gray(blur)}" mode="difference"`))
    } else if (v.channel === 'chroma') raw = toAlpha(ColorRanges.render({ kind: 'chroma' }, src, emit))
    else raw = toAlpha(src, rows[v.channel])
    return table(raw, (x) => value(v, x))
  }
  const guide = {
    usage:
      'Set range on one effects entry. Use range:null to remove it. Only the effect’s contribution changes. Range is evaluated before that effect (source input) or before all effects (original). invert flips coverage. Use after the main artwork masks.',
    channels: names,
    presets,
    values:
      'Use low, high and soft in 0–1 for all except hue. Outside the limits, strength falls to zero over soft. Local detail uses the absolute difference from a Gaussian average with blur in 0.1–120 document pixels. Hue uses center 0–360 degrees, radius 0–180 degrees, soft 0–180 degrees and minimum chroma 0–1. Neutral colors are excluded from hue.',
    examples: [
      { kind: 'exposure', stopsEV: 0.7, range: presets.shadows },
      {
        kind: 'hsl',
        lightness: 0.2,
        range: { channel: 'hue', center: 210, radius: 25, soft: 12, minimum: 0.08 },
      },
      { kind: 'blur', blur: 3, range: { channel: 'detail', low: 0, high: 0.05, soft: 0.1, blur: 5 } },
    ],
  }
  return { names, presets, defaults, read, fromRGB, value, coverage, guide }
})()
