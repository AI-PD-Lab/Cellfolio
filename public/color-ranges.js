// Color-range adjustments for embedded images and editable artwork. Operate on
// unassociated RGB, then restore coverage once, even at antialiased edges.
const ColorRanges = (() => {
  const names = {
    hsl: 'Hue, saturation & lightness',
    grayMix: 'Black & white by color',
    selective: 'Selective color',
  }
  const labels = ['Reds', 'Yellows', 'Greens', 'Cyans', 'Blues', 'Magentas', 'Whites', 'Neutrals', 'Blacks']
  const components = ['Cyan', 'Magenta', 'Yellow', 'Black']
  const defaults = [0.3, 0.89, 0.59, 0.7, 0.11, 0.41]
  function read(v, { n, check, arr, obj, bool }) {
    const fields =
      v.kind === 'hsl' ? 'hue saturation lightness' : v.kind === 'selective' ? 'ranges relative' : 'grays'
    obj(v, 'kind name hidden opacity ' + fields)
    if (v.kind === 'hsl')
      return {
        hue: n(v.hue ?? 0, -180, 180),
        saturation: n(v.saturation ?? 0, -1, 1),
        lightness: n(v.lightness ?? 0, -1, 1),
      }
    if (v.kind === 'grayMix') return { grays: arr(v.grays ?? defaults, 6, -2, 2) }
    const ranges = v.ranges ?? Array.from({ length: 9 }, () => [0, 0, 0, 0])
    check(Array.isArray(ranges) && ranges.length === 9, 'Set nine selective color ranges.')
    return { ranges: ranges.map((a) => arr(a, 4, -1, 1)), relative: bool(v.relative ?? true) }
  }
  function render(v, src, emit) {
    const mat = (p, rows, alpha = [0, 0, 0, 0, 1]) =>
      emit(
        'feColorMatrix',
        'in="' +
          p +
          '" type="matrix" values="' +
          [...rows.flatMap(([r, g, b, k]) => [r, g, b, 0, k || 0]), ...alpha].join(' ') +
          '"',
      )
    const unit = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ]
    const map = (p, f) =>
      mat(
        p,
        unit.map((row, i) => f(row, i)),
      )
    const gain = (p, g, bias = 0) =>
      map(p, (row, i) => [...row.map((x) => x * (Array.isArray(g) ? g[i] : g)), bias])
    const combine = (a, b, k1, k2, k3, k4 = 0) =>
      emit(
        'feComposite',
        'in="' +
          a +
          '" in2="' +
          b +
          '" operator="arithmetic" k1="' +
          k1 +
          '" k2="' +
          k2 +
          '" k3="' +
          k3 +
          '" k4="' +
          k4 +
          '"',
      )
    const add = (a, b) => combine(a, b, 0, 1, 1)
    const mul = (a, b) => combine(a, b, 1, 0, 0)
    const blend = (a, b, mode) => emit('feBlend', 'in="' + a + '" in2="' + b + '" mode="' + mode + '"')
    const min = (a, b) => blend(a, b, 'darken')
    const max = (a, b) => blend(a, b, 'lighten')
    const dif = (a, b) => blend(a, b, 'difference')
    // An arithmetic subtraction on opaque layers would also zero both alphas.
    const positive = (a, b) => dif(a, min(a, b))
    const rgb = mat(src, unit)
    const cycle = (p, i) => map(p, (_, k) => unit[(k + i + 3) % 3])
    const left = cycle(rgb, 1),
      right = cycle(rgb, 2)
    const hi = max(rgb, max(left, right)),
      lo = min(rgb, min(left, right))
    const chroma = dif(hi, lo)
    function hue() {
      const turns = Math.round(v.hue / 120),
        rem = (v.hue - turns * 120) / 60
      let out = rgb
      if (Math.abs(rem) > 1e-8) {
        // Move each channel around the hue hexagon. In a rising or falling
        // sector the change is limited by the distance to the next vertex.
        const prev = rem > 0 ? right : left,
          next = rem > 0 ? left : right
        const delta = gain(chroma, Math.abs(rem))
        const rise = min(positive(prev, rgb), positive(delta, dif(next, lo)))
        const fall = min(positive(rgb, prev), positive(delta, dif(hi, next)))
        out = add(positive(rgb, fall), rise)
      }
      if (turns) out = cycle(out, -turns)
      if (v.saturation) {
        const mid = combine(hi, lo, 0, 0.5, 0.5)
        out = combine(out, mid, 0, 1 + v.saturation, -v.saturation)
      }
      if (v.lightness) out = gain(out, 1 - Math.abs(v.lightness), Math.max(v.lightness, 0))
      return out
    }
    if (v.kind === 'hueDistance') {
      // After rotating the target hue to red, the distance around the HSV
      // hexagon is (g + b - 2*lo + hi - r) / (3*chroma). Keep the numerator
      // nonnegative even where red is the high component. Color dodge divides
      // by the chroma in opaque sRGB. Neutral pixels are handled separately.
      const shifted = hue()
      const a = mat(positive(shifted, lo), Array(3).fill([0, 1 / 3, 1 / 3]))
      const b = mat(positive(hi, shifted), Array(3).fill([1 / 3, 0, 0]))
      return { distance: blend(gain(chroma, -1, 1), add(a, b), 'color-dodge'), chroma }
    }
    if (v.kind === 'chroma') return chroma
    function weight(i) {
      if (i === 6) return gain(lo, 2, -1)
      if (i === 8) return gain(hi, -2, 1)
      if (i === 7) {
        const black = weight(8),
          white = weight(6)
        return positive(gain(chroma, -1, 1), add(black, white))
      }
      const main = [0, 2, 1, 0, 2, 1][i]
      const side = (k) =>
        mat(rgb, Array(3).fill(unit[main].map((x, j) => (x - unit[k][j]) * (i % 2 ? -1 : 1))))
      return min(side((main + 1) % 3), side((main + 2) % 3))
    }
    function gray() {
      // Greys lie on the low channel. The chroma is the sum of up to
      // two adjacent six-sector hue weights.
      let lighter = lo,
        darker = null
      for (const [i, x] of v.grays.entries()) {
        if (!x) continue
        const delta = gain(weight(i), Math.abs(x))
        if (x > 0) lighter = add(lighter, delta)
        else darker = darker ? add(darker, delta) : delta
      }
      return darker ? positive(lighter, darker) : lighter
    }
    function selective() {
      let out = rgb
      for (const [i, row] of v.ranges.entries()) {
        if (!row.some(Boolean)) continue
        const amount = row.slice(0, 3).map((v) => Math.max(-1, Math.min(1, -v - row[3])))
        if (!amount.some(Boolean)) continue
        const zone = weight(i)
        for (const direction of [1, -1]) {
          const factor = amount.map((v) => Math.max(0, direction * v))
          if (!factor.some(Boolean)) continue
          let delta = gain(zone, factor)
          if (v.relative) delta = mul(delta, gain(rgb, -1, 1))
          out = direction === 1 ? add(out, delta) : positive(out, delta)
        }
      }
      return out
    }
    const result =
      v.kind === 'intensity'
        ? combine(hi, lo, 0, 0.5, 0.5)
        : v.kind === 'hsl'
          ? hue()
          : v.kind === 'grayMix'
            ? gray()
            : selective()
    return emit('feComposite', 'in="' + result + '" in2="' + src + '" operator="in"')
  }
  return { names, read, render, labels, components }
})()
