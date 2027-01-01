// A graphic envelope around the *drawing*, not a molecular surface.
// Sample rounded strokes in the active view, shade the visible relief and
// trace opaque tone regions. Only their vector paths survive in a fixed icon.
const ProteinEnvelope = (() => {
  const modes = {
    shade: 'Shaded',
    solid: 'Solid colors',
    levels: 'Depth contours',
    outline: 'Outline only',
  }
  const cores = { trace: 'Line', ribbon: 'Ribbon', cartoon: 'Cartoon' }
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
  const round = (n) => Math.round(n * 100) / 100
  const limit = 650000
  function radius(lines, span, v) {
    const steps = lines
      .map((g) => {
        const [a, , , b] = g.points
        return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
      })
      .sort((a, b) => a - b)
    const base = clamp((steps[steps.length >>> 1] * 156) / span, 4.2, 30) * v.size
    let extent = 0
    for (const g of lines) {
      g.radius = clamp(base * g.radiusScale, 1.5, 42)
      extent = Math.max(extent, g.radius)
    }
    return extent + 4
  }
  // Weighted box filters, independently along each axis. A masked average
  // avoids a dark border at the edge of the silhouette.
  function blur(data, n, r) {
    const a = new Float32Array(data),
      b = new Float32Array(n * n)
    const sweep = (prev, next, d, inc) => {
      for (let j = 0; j < n; j++) {
        const origin = j * inc
        let total = 0
        for (let i = 0; i < r; i++) total += prev[origin + i * d]
        for (let i = 0; i < n; i++) {
          if (i + r < n) total += prev[origin + (i + r) * d]
          if (i > r) total -= prev[origin + (i - r - 1) * d]
          next[origin + i * d] = total / (r * 2 + 1)
        }
      }
    }
    for (let i = 0; i < 2; i++) {
      sweep(a, b, 1, n)
      sweep(b, a, n, 1)
    }
    return a
  }
  function vectorize(n, mask, omit = 8) {
    const kit = ImageTracer
    const opt = kit.checkoptions({
      scale: 256 / n,
      rightangleenhance: false,
      pathomit: omit,
      roundcoords: 1,
      ltres: 0.72,
      qtres: 1.35,
      strokewidth: 0,
    })
    const indexed = Array.from({ length: n + 2 }, () => new Uint8Array(n + 2))
    let used = 0
    for (let y = 0, i = 0; y < n; y++) {
      const row = indexed[y + 1]
      for (let x = 0; x < n; x++, i++)
        if (mask(i)) {
          row[x + 1] = 1
          used++
        }
    }
    if (!used) return ''
    const layer = kit.layeringstep({ array: indexed }, 1)
    const paths = kit.pathscan(layer, omit)
    const curves = kit.batchtracepaths(kit.internodes(paths, opt), opt.ltres, opt.qtres)
    const result = { layers: [curves], palette: [{ r: 0, g: 0, b: 0, a: 255 }] }
    const data = []
    for (const [i, p] of curves.entries()) {
      if (p.isholepath || !p.segments.length) continue
      const d = kit.svgpathstring(result, 0, i, opt).match(/ d="([^"]+)"/)?.[1]
      if (d && /^[MLQZ\d. ,+-]+$/.test(d)) data.push(d.trim().replace(/ ?([MLQZ]) ?/g, '$1'))
    }
    return data.join('')
  }
  function render(rows, segments, mag, v, shade, preview) {
    const mode = v.envelopeMode || 'shade'
    const cut = v.cutaway ?? 0
    const showCore = mode === 'outline' || cut > 0
    const light = ((v.lamp ?? -128) * Math.PI) / 180
    const lx = Math.cos(light) * 0.75,
      ly = Math.sin(light) * 0.75,
      lz = 0.66
    const softness = v.softness ?? 0.5
    const density = rows.reduce((s, g) => s + g.radius * g.radius, 0)
    const n = preview?.quick ? 112 : density > 650000 ? 128 : rows.length > 3800 ? 192 : 256
    const k = n / 256,
      length = n * n
    const front = new Float32Array(length).fill(-Infinity)
    const colors = new Uint16Array(length)
    const seen = new Map(),
      swatches = []
    let steps = 0
    for (const [i, g] of rows.entries()) {
      if (!seen.has(g.albedo)) {
        seen.set(g.albedo, swatches.length)
        swatches.push(g.albedo)
      }
      const col = seen.get(g.albedo)
      const r = Math.max(1.35, g.radius * k)
      const [_, x0, y0, x1, y1, x2, y2, x3, y3] = segments[i]
      const z0 = g.points[0][2] * mag,
        z3 = g.points[3][2] * mag
      const distance = Math.hypot(x3 - x0, y3 - y0, z3 - z0)
      const intervals = clamp(Math.ceil((distance * k) / (r * 0.92)), 1, rows.length > 3000 ? 4 : 32)
      for (let j = 0; j <= intervals; j++) {
        const t = j / intervals,
          u = 1 - t
        const a = u * u * u,
          b = 3 * u * u * t,
          c = 3 * u * t * t,
          d = t * t * t
        const x = (a * x0 + b * x1 + c * x2 + d * x3) * k - 0.5,
          y = (a * y0 + b * y1 + c * y2 + d * y3) * k - 0.5
        const z = (z0 * u + z3 * t) * k
        const top = Math.max(0, Math.ceil(y - r)),
          bottom = Math.min(n - 1, Math.floor(y + r))
        const left = Math.max(0, Math.ceil(x - r)),
          right = Math.min(n - 1, Math.floor(x + r))
        steps += (right - left + 1) * (bottom - top + 1)
        if (steps > 65000000)
          throw Error('Reduce the envelope size or select fewer chains for this drawing.')
        for (let yy = top; yy <= bottom; yy++) {
          const dy = r * r - (yy - y) * (yy - y)
          for (let xx = left, index = yy * n + left; xx <= right; xx++, index++) {
            const dz = dy - (xx - x) * (xx - x)
            if (dz < 0) continue
            const f = z + Math.sqrt(dz)
            if (f <= front[index] + 0.00005) continue
            front[index] = f
            colors[index] = col
          }
        }
      }
    }
    const model = new Float32Array(length),
      inside = new Float32Array(length)
    const rad = ((v.cutAngle || 0) * Math.PI) / 180,
      nx = Math.cos(rad),
      ny = Math.sin(rad)
    const project = (i) => ((i % n) + 0.5 - n / 2) * nx + (Math.floor(i / n) + 0.5 - n / 2) * ny
    let low = Infinity,
      high = -Infinity,
      start = Infinity,
      end = -Infinity
    for (let i = 0; i < length; i++) {
      if (front[i] === -Infinity) continue
      inside[i] = 1
      model[i] = front[i]
      if (front[i] < low) low = front[i]
      if (front[i] > high) high = front[i]
      const s = project(i)
      start = Math.min(start, s - 0.5)
      end = Math.max(end, s + 0.5)
    }
    if (!Number.isFinite(low)) throw Error('Increase the envelope radius to show this drawing.')
    if (preview) preview.span = [start / k, end / k, nx, ny]
    const edge = start + (1 - cut) * (end - start)
    const visible = (i) => inside[i] && project(i) < edge
    const outline = vectorize(n, visible, 3)
    const skin = { outline, layers: [], mode, showCore }
    if (!outline && !showCore) throw Error('Increase the envelope radius to show this drawing.')
    const above = (x, y, z) => {
      const i = Math.floor(y * k) * n + Math.floor(x * k)
      return mode !== 'outline' && visible(i) && z * k * mag < front[i]
    }
    if (mode === 'outline' || !outline) return { skin, above }
    const freq = new Uint32Array(swatches.length)
    for (let i = 0; i < length; i++) if (visible(i)) freq[colors[i]]++
    const order = Array.from(freq.keys())
      .filter((i) => freq[i] > 0)
      .sort((a, b) => freq[b] - freq[a])
    const palette = order.slice(0, 12)
    if (order.length > palette.length) {
      const rgb = swatches.map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)))
      const near = swatches.map((_, i) => {
        if (palette.includes(i)) return i
        const dist = (j) => rgb[i].reduce((s, c, k) => s + (c - rgb[j][k]) ** 2, 0)
        return palette.reduce((a, b) => (dist(a) < dist(b) ? a : b))
      })
      for (let i = 0; i < length; i++) colors[i] = near[colors[i]]
    }
    const first = palette[0]
    const tones = new Uint8Array(length)
    const levels = mode === 'solid' ? 1 : mode === 'levels' ? 6 : 5
    if (levels > 1) {
      const radius = 1 + Math.round(softness * 4 * k)
      const mass = blur(inside, n, radius),
        smooth = blur(model, n, radius)
      for (let i = 0; i < length; i++) if (mass[i] > 0.0001) smooth[i] /= mass[i]
      const relief = (i) => smooth[i] + (mass[i] - 1) * (3 + radius)
      for (let i = 0; i < length; i++) {
        if (!visible(i)) continue
        const depth = clamp((smooth[i] - low) / Math.max(1, high - low), 0, 1)
        const x = relief(i - 1) - relief(i + 1),
          y = relief(i - n) - relief(i + n)
        const facing = (lx * x + ly * y + 2 * lz) / Math.sqrt(x * x + y * y + 4)
        const lum =
          mode === 'levels'
            ? depth
            : clamp(0.45 + v.light * (facing - 0.42) * 1.1 + v.depth * (depth - 0.55) * 0.76, 0, 1)
        tones[i] = clamp(Math.floor(lum * levels), 0, levels - 1)
      }
    }
    let bytes = outline.length
    const add = (color, path) => {
      if (!path) return
      bytes += path.length
      if (bytes > limit) throw Error('The envelope is too detailed. Choose fewer colors or solid shading.')
      skin.layers.push([color, path])
    }
    for (const c of palette) {
      const tint = (t) => {
        if (mode === 'solid') return swatches[c]
        const factor = mode === 'levels' ? (t / 5 - 0.48) * 0.82 : [-0.35, -0.17, 0, 0.2, 0.44][t]
        return shade(swatches[c], factor)
      }
      add(tint(0), c === first ? outline : vectorize(n, (i) => visible(i) && colors[i] === c, 5))
      for (let t = 1; t < levels; t++)
        add(
          tint(t),
          vectorize(n, (i) => visible(i) && colors[i] === c && tones[i] >= t, 9),
        )
    }
    return { skin, above }
  }
  function validate(skin) {
    const check = (x) => {
      if (!x) throw Error('Check the envelope geometry.')
    }
    check(
      skin &&
        typeof skin.mode === 'string' &&
        Object.hasOwn(modes, skin.mode) &&
        typeof skin.showCore === 'boolean',
    )
    let bytes = 0
    const path = (d) => {
      check(typeof d === 'string' && (bytes += d.length) <= limit && (!d || /^M[-MLQZ\d. ,+]+Z$/.test(d)))
      return d
    }
    const outline = path(skin.outline)
    check(Array.isArray(skin.layers) && skin.layers.length <= 72 && (skin.showCore || outline))
    const layers = skin.layers.map((g) => {
      check(Array.isArray(g) && g.length === 2 && typeof g[0] === 'string' && /^#[a-f0-9]{6}$/i.test(g[0]))
      return [g[0], path(g[1])]
    })
    return { outline, layers, mode: skin.mode, showCore: skin.showCore }
  }
  function markup({ skin, edge, ink }) {
    if (!skin?.outline) return ''
    const draw = (d, fill, c, w) =>
      '<path fill-rule="evenodd" d="' +
      d +
      '" fill="' +
      fill +
      '" stroke="' +
      c +
      '" stroke-width="' +
      round(w) +
      '"/>'
    const border = skin.mode === 'outline' ? Math.max(0.7, edge * 3.8) : edge * 3.8
    let out = border ? draw(skin.outline, 'none', ink, border) : ''
    if (skin.mode !== 'outline') {
      for (const [color, d] of skin.layers) out += draw(d, color, color, 0.32)
      if (skin.mode === 'levels') {
        for (const [, d] of skin.layers.slice(1)) out += draw(d, 'none', ink, 0.26 + edge * 0.43)
      }
    }
    return out
  }
  return { modes, cores, radius, render, validate, markup, vectorize, blur }
})()
