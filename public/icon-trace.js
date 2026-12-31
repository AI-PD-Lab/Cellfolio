// Work only with decoded RGBA values. Both entry points use the same
// quantization, silhouette and path validation. Paths are generated here,
// never pulled from the input file or an assistant message.
const IconTrace = (() => {
  const palettes = {
    science: ['#30415f', '#4468a4', '#649dd3', '#9edfdc', '#c3e8f3', '#ebf8ff'],
    orchid: ['#3c325f', '#6c59a0', '#997ccb', '#d8b8ec', '#f5ddee', '#fff1ed'],
    coral: ['#743556', '#b74e6d', '#da7080', '#f5a599', '#ffcfbc', '#ffeee4'],
    moss: ['#205751', '#2e817a', '#55af9e', '#96d2b7', '#cde9c6', '#eff8db'],
    indigo: ['#231944', '#454193', '#5772bd', '#6faab9', '#b4d7e3', '#eaf7f9'],
    ochre: ['#553523', '#926043', '#ca864c', '#ecb963', '#ffdd8f', '#fff2db'],
    graphite: ['#172433', '#3e4c5c', '#6a7887', '#a1acb4', '#d4d8dd', '#f3f5f7'],
    marine: ['#173865', '#166173', '#218991', '#6ec5ae', '#afe5cf', '#e4f9e9'],
  }
  function cutBackground(data, w, h, threshold) {
    // Only remove matching pixels connected to the outside edge.
    const seen = new Uint8Array(w * h),
      queue = new Int32Array(w * h)
    let tail = 0,
      head = 0
    const base = [0, w - 1, w * (h - 1), w * h - 1].map((i) => data.slice(4 * i, 4 * i + 4))
    const distance = (a, b) => Math.max(...[0, 1, 2].map((k) => Math.abs(a[k] - b[k])))
    const score = (c) => base.filter((q) => distance(c, q) <= threshold).length
    const bg = base.sort((a, b) => score(b) - score(a))[0]
    if (bg[3] < 12) return 0
    function push(i) {
      if (seen[i]) return
      seen[i] = 1
      const j = 4 * i
      if (
        data[j + 3] &&
        Math.max(Math.abs(data[j] - bg[0]), Math.abs(data[j + 1] - bg[1]), Math.abs(data[j + 2] - bg[2])) >
          threshold
      )
        return
      data[j + 3] = 0
      queue[tail++] = i
    }
    for (let x = 0; x < w; x++) {
      push(x)
      push(w * (h - 1) + x)
    }
    for (let y = 0; y < h; y++) {
      push(w * y)
      push(w * y + w - 1)
    }
    while (head < tail) {
      const i = queue[head++]
      if (i % w) push(i - 1)
      if (i % w < w - 1) push(i + 1)
      if (i >= w) push(i - w)
      if (i < w * (h - 1)) push(i + w)
    }
    return tail
  }
  // Colors along an antialiased edge can produce many tiny isolated
  // islands. Merge small connected fragments with their nearest adjacent
  // color. Never grow the foreground or fill a transparent hole.
  function traceColors(image, options, detail) {
    const kit = ImageTracer
    const index = kit.colorquantization(image, options)
    const { palette, array } = index
    const width = array[0].length,
      height = array.length
    const seen = new Uint8Array(width * height)
    const queue = new Int32Array(seen.length)
    const contact = new Uint32Array(palette.length)
    const min = [26, 19, 14, 7][detail]
    const score = (a, b) => Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b)
    let color, head, tail
    function visit(k, y, x) {
      const other = array[y][x]
      if (other <= 0) return
      if (other !== color) {
        contact[other]++
        return
      }
      if (seen[k]) return
      queue[tail++] = k
      seen[k] = 1
    }
    for (let y = 1; y < height - 1; y++)
      for (let x = 1; x < width - 1; x++) {
        const origin = y * width + x
        color = array[y][x]
        if (seen[origin] || color <= 0) continue
        head = tail = 0
        contact.fill(0)
        visit(origin, y, x)
        while (head < tail) {
          const k = queue[head++],
            j = Math.floor(k / width),
            i = k - j * width
          visit(k - 1, j, i - 1)
          visit(k + 1, j, i + 1)
          visit(k - width, j - 1, i)
          visit(k + width, j + 1, i)
        }
        if (tail >= min) continue
        let best = 0,
          neighbor = 0
        for (let j = 1; j < contact.length; j++)
          if (contact[j]) {
            const v = contact[j] / (30 + score(palette[j], palette[color]))
            if (v > best) {
              best = v
              neighbor = j
            }
          }
        if (!neighbor) continue
        for (let k = 0; k < tail; k++) {
          const pos = queue[k],
            j = Math.floor(pos / width)
          array[j][pos - j * width] = neighbor
        }
      }
    const layers = palette.map((tone, i) => {
      if (tone.a < 96) return []
      const edges = kit.layeringstep(index, i)
      const paths = kit.pathscan(edges, options.pathomit)
      return kit.batchtracepaths(kit.internodes(paths, options), options.ltres, options.qtres)
    })
    return { layers, palette, width: width - 2, height: height - 2 }
  }
  function quantize(im, detail, colors) {
    const c = im,
      p = im.data
    const freq = new Map()
    for (let i = 0; i < p.length; i += 4) {
      if (p[i + 3] < 96) {
        p.fill(0, i, i + 4)
        continue
      }
      p[i + 3] = 255
      const n = (p[i] >> 4) * 256 + (p[i + 1] >> 4) * 16 + (p[i + 2] >> 4)
      if (!freq.has(n)) freq.set(n, { r: p[i], g: p[i + 1], b: p[i + 2], a: 255, count: 0 })
      freq.get(n).count++
    }
    const bins = [...freq.values()].sort((a, b) => b.count - a.count)
    if (!bins.length) throw Error('No visible shapes. Reduce the background tolerance.')
    // Deterministic, frequency-weighted seeds preserve small contrasting features.
    const seeds = [bins.shift()]
    while (bins.length && seeds.length < colors) {
      let best = -1,
        index = 0
      bins.forEach((v, i) => {
        const score =
          Math.sqrt(v.count) *
          Math.min(...seeds.map((q) => (q.r - v.r) ** 2 + (q.g - v.g) ** 2 + (q.b - v.b) ** 2))
        if (score > best) {
          best = score
          index = i
        }
      })
      seeds.push(bins.splice(index, 1)[0])
    }
    // Trace the outside separately so an outline need not surround every shade.
    const alpha = { data: new Uint8ClampedArray(p), width: c.width, height: c.height }
    for (let i = 0; i < alpha.data.length; i += 4) alpha.data.fill(0, i, i + 3)
    const background = { r: 0, g: 0, b: 0, a: 0 }
    const options = ImageTracer.checkoptions({
      pal: [background, ...seeds],
      colorquantcycles: 4,
      mincolorratio: 0,
      roundcoords: 1,
      pathomit: [28, 16, 6, 3][detail],
      ltres: 1,
      qtres: [3, 1.3, 0.55, 0.35][detail],
      rightangleenhance: false,
      strokewidth: 0,
    })
    const mono = ImageTracer.checkoptions({
      ...options,
      pal: [{ ...background }, { r: 0, g: 0, b: 0, a: 255 }],
      colorquantcycles: 1,
      pathomit: detail === 3 ? 2 : 5,
    })
    const shape = ImageTracer.imagedataToTracedata(alpha, mono)
    function pathData(model, i, options) {
      const lines = []
      model.layers[i].forEach((path, j) => {
        if (path.isholepath || !path.segments.length) return
        const d = ImageTracer.svgpathstring(model, i, j, options).match(/ d="([^"]+)"/)?.[1]
        if (d && /^[MLQZ0-9. ,+-]+$/i.test(d)) lines.push(d.trim())
      })
      return lines
    }
    const contours = pathData(shape, 1, mono)
    const boundary = contours.join(' ')
    const model = traceColors(im, options, detail)
    const layers = []
    for (const [i, paths] of model.layers.entries()) {
      const tone = model.palette[i]
      if (tone.a < 96) continue
      const regions = pathData(model, i, options)
      const d = regions.join(' ')
      if (d)
        layers.push({
          d,
          regions,
          color:
            '#' + [tone.r, tone.g, tone.b].map((n) => Math.round(n).toString(16).padStart(2, '0')).join(''),
          light: 0.21 * tone.r + 0.72 * tone.g + 0.07 * tone.b,
        })
    }
    if (!layers.length) throw Error('No shapes found. Increase detail or try a larger image.')
    layers.sort((a, b) => a.light - b.light)
    return { w: c.width, h: c.height, layers, boundary, contours }
  }
  const check = (condition, message) => {
    if (!condition) throw Error(message)
  }
  const modes = Object.freeze({ auto: 'Automatic', colors: 'By color', regions: 'Separate regions' })
  const styles = Object.freeze({
    science: 'Scientific',
    flat: 'Flat colors',
    duo: 'Two tones',
    outline: 'Line art',
    solid: 'Silhouette',
  })
  const themes = Object.freeze({
    science: 'Lagoon',
    orchid: 'Orchid',
    coral: 'Coral',
    moss: 'Sage',
    marine: 'Marine',
    indigo: 'Indigo',
    ochre: 'Ochre',
    graphite: 'Graphite',
    sample: 'From image',
  })
  const details = Object.freeze(['Simple', 'Medium', 'High', 'Fine'])
  const backgrounds = Object.freeze({
    auto: 'Automatic',
    keep: 'Keep background',
    remove: 'Remove edge color',
  })
  const validColor = (v) => typeof v === 'string' && /^#[\da-f]{6}$/i.test(v)
  function settings(options = {}) {
    check(options && typeof options === 'object' && !Array.isArray(options), 'Choose icon settings.')
    const base = {
      style: 'science',
      palette: options.style === 'flat' ? 'sample' : 'science',
      colors: 6,
      detail: 1,
      background: 'auto',
      trim: true,
      parts: 'auto',
      tolerance: 35,
      ink: '#314365',
      outline: options.style === 'outline' ? 1.5 : ['flat', 'solid'].includes(options.style) ? 0 : 1,
      swatches: [],
    }
    for (const key of Object.keys(options))
      check(Object.hasOwn(base, key), 'Unknown icon setting ' + key + '.')
    const s = { ...base, ...options }
    for (const [k, list] of [
      ['style', styles],
      ['parts', modes],
      ['palette', themes],
      ['background', backgrounds],
    ])
      check(typeof s[k] === 'string' && Object.hasOwn(list, s[k]), 'Choose a listed icon ' + k + '.')
    check(Number.isInteger(s.colors) && s.colors >= 2 && s.colors <= 12, 'Use 2 to 12 colors.')
    check(
      Number.isInteger(s.detail) && s.detail >= 0 && s.detail < details.length,
      'Use a detail level from 0 to 3.',
    )
    check(
      Number.isInteger(s.tolerance) && s.tolerance >= 0 && s.tolerance <= 170,
      'Use a background tolerance from 0 to 170.',
    )
    check(typeof s.trim === 'boolean', 'Choose whether to trim the transparent margin.')
    check(validColor(s.ink), 'Use an ink color like #314365.')
    check(
      Array.isArray(s.swatches) &&
        s.swatches.length <= 12 &&
        s.swatches.every((v) => v === null || validColor(v)),
      'Supply up to 12 hex colors in dark to light order. Use null to skip one.',
    )
    check(Number.isFinite(s.outline) && s.outline >= 0 && s.outline <= 4, 'Use an outline from 0 to 4.')
    if (s.style === 'outline') s.outline = Math.max(0.45, s.outline)
    return s
  }
  function change(current, patch) {
    const next = { ...current }
    if (patch.style && patch.style !== next.style) {
      const base = settings({ style: patch.style })
      next.outline = base.outline
      next.palette =
        patch.style === 'flat' ? 'sample' : next.palette === 'sample' ? 'science' : next.palette
    }
    if (
      ['style', 'colors', 'detail', 'palette', 'background', 'trim', 'tolerance'].some(
        (k) => k in patch && patch[k] !== current[k],
      )
    )
      next.swatches = []
    return settings({ ...next, ...patch })
  }
  // Sample each destination cell by fractional source area, before
  // quantization. Transparent RGB cannot bleed into a neighboring region.
  function resample(data, width, bounds, detail) {
    const [x0, y0, sw, sh] = bounds
    const factor = [144, 228, 340, 512][detail] / Math.max(sw, sh)
    const w = Math.max(2, Math.round(sw * factor)),
      h = Math.max(2, Math.round(sh * factor))
    const pad = 7,
      W = w + 2 * pad,
      H = h + 2 * pad
    const raw = new Float32Array(W * H * 4)
    const xs = sw / w,
      ys = sh / h
    for (let y = 0; y < h; y++) {
      const top = y0 + y * ys,
        bottom = Math.min(y0 + sh, y0 + (y + 1) * ys)
      for (let x = 0; x < w; x++) {
        const left = x0 + x * xs,
          right = Math.min(x0 + sw, x0 + (x + 1) * xs)
        let r = 0,
          g = 0,
          b = 0,
          a = 0
        for (let j = Math.floor(top); j < bottom; j++) {
          const dy = Math.min(j + 1, bottom) - Math.max(j, top)
          for (let i = Math.floor(left); i < right; i++) {
            const k = 4 * (width * j + i)
            const weight = (data[k + 3] * dy * (Math.min(i + 1, right) - Math.max(i, left))) / (xs * ys)
            a += weight
            r += data[k] * weight
            g += data[k + 1] * weight
            b += data[k + 2] * weight
          }
        }
        const n = 4 * ((y + pad) * W + x + pad)
        raw[n] = r
        raw[n + 1] = g
        raw[n + 2] = b
        raw[n + 3] = a
      }
    }
    const radius = [3, 2, 1, 0][detail]
    if (radius) {
      const sigma = [1.25, 0.78, 0.34][detail]
      const kernel = Array.from({ length: radius + 1 }, (_, i) => Math.exp((-i * i) / (2 * sigma * sigma)))
      const sum = kernel.reduce((s, n) => s + 2 * n, 0) - kernel[0]
      const pass = (source, out, step) => {
        for (let i = radius * step; i < source.length - radius * step; i++) {
          let v = source[i]
          for (let j = 1; j <= radius; j++) v += kernel[j] * (source[i + j * step] + source[i - j * step])
          out[i] = v / sum
        }
      }
      const scratch = new Float32Array(raw.length)
      pass(raw, scratch, 4)
      pass(scratch, raw, 4 * W)
    }
    const out = new Uint8ClampedArray(raw.length)
    for (let i = 0; i < raw.length; i += 4) {
      const a = raw[i + 3]
      if (a < 0.5) continue
      for (let j = 0; j < 3; j++) out[i + j] = raw[i + j] / a
      out[i + 3] = a
    }
    return { data: out, width: W, height: H }
  }
  function autoRemove(data, w, h, tolerance) {
    const ref = [0, w - 1, w * (h - 1), w * h - 1]
    if (ref.some((i) => data[i * 4 + 3] < 240)) return false
    let agree = 0,
      total = 0
    const ok = (i) => Math.max(...[0, 1, 2].map((k) => Math.abs(data[i * 4 + k] - data[k]))) <= tolerance
    const edge = (i) => {
      total++
      if (ok(i)) agree++
    }
    for (let x = 0; x < w; x++) {
      edge(x)
      edge((h - 1) * w + x)
    }
    for (let y = 0; y < h; y++) {
      edge(y * w)
      edge(y * w + w - 1)
    }
    if (agree < total * 0.87) return false
    for (let i = 0; i < w * h; i += Math.max(1, Math.floor((w * h) / 16000)))
      if (data[i * 4 + 3] > 95 && !ok(i)) return true
    return false
  }
  function process(pixels, options) {
    const s = settings(options)
    const { width: w, height: h } = pixels
    const p = pixels.pixels || pixels.data
    check(
      Number.isInteger(w) &&
        Number.isInteger(h) &&
        w >= 2 &&
        h >= 2 &&
        w <= 2048 &&
        h <= 2048 &&
        p?.length === w * h * 4,
      'Use a decoded source within 2–2048 pixels per side.',
    )
    const data = new Uint8ClampedArray(p)
    if (pixels.premultiplied) {
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] > 0 && data[i + 3] < 255)
          for (let k = 0; k < 3; k++) data[i + k] = Math.round((data[i + k] * 255) / data[i + 3])
      }
    }
    const remove =
      s.background === 'remove' || (s.background === 'auto' && autoRemove(data, w, h, s.tolerance))
    const removed = remove ? cutBackground(data, w, h, s.tolerance) : 0
    let x = w,
      y = h,
      X = -1,
      Y = -1
    for (let i = 0; i < w * h; i++)
      if (data[i * 4 + 3] > 5) {
        const u = i % w,
          v = Math.floor(i / w)
        x = Math.min(x, u)
        y = Math.min(y, v)
        X = Math.max(X, u)
        Y = Math.max(Y, v)
      }
    check(X >= 0, 'No foreground remains. Keep the background or lower the tolerance.')
    const bounds = s.trim ? [x, y, X - x + 1, Y - y + 1] : [0, 0, w, h]
    const im = resample(data, w, bounds, s.detail)
    const model = quantize(im, s.detail, s.colors)
    return { ...model, bounds, removed, source: [w, h] }
  }
  const tint = (a, b, t) =>
    '#' +
    [1, 3, 5]
      .map((i) =>
        Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  function paint(model, options) {
    const s = settings(options)
    const p = palettes[s.palette],
      n = model.layers.length
    const colors = model.layers.map((o, i) => {
      const t = i / Math.max(1, n - 1)
      if (s.swatches[i]) return s.swatches[i]
      if (!p) return o.color
      if (s.style === 'duo') return i < Math.ceil(n / 2) ? p[0] : p.at(-2)
      const k = (p.length - 1) * t
      return tint(p[Math.floor(k)], p[Math.ceil(k)], k - Math.floor(k))
    })
    let layers = model.layers.map((o, i) => [s.style === 'outline' ? 'none' : colors[i], o.d])
    if (s.style === 'solid') {
      check(model.boundary, 'This silhouette has no visible edge. Use a higher detail setting.')
      layers = [[s.ink, model.boundary]]
    }
    if (s.style === 'duo') {
      const first = s.swatches[0] || colors[0],
        last = s.swatches[1] || (p ? p.at(-2) : colors.at(-1))
      layers = [
        [
          first,
          model.layers
            .slice(0, Math.ceil(n / 2))
            .map((o) => o.d)
            .join(' '),
        ],
      ]
      if (n > 1)
        layers.push([
          last,
          model.layers
            .slice(Math.ceil(n / 2))
            .map((o) => o.d)
            .join(' '),
        ])
    }
    check(
      layers.every(([, d]) => d.length < 1500000) && (!model.boundary || model.boundary.length < 1500000),
      'Too many contours. Try fewer colors or lower detail.',
    )
    const vector = { w: model.w, h: model.h, layers, ink: s.ink, outline: s.outline }
    if (!['solid', 'outline'].includes(s.style) && model.boundary) vector.boundary = model.boundary
    return separate(vector, model, s.parts, s.style)
  }
  // The paths stay grouped by color for older readers. Optional offsets
  // separate complete islands, each with its own holes, in the parts editor.
  function cuts(lines) {
    let n = 0
    return lines
      .map((line) => {
        const start = n
        n += line.length + 1
        return start
      })
      .slice(1)
  }
  function regions(v) {
    const rows = v.regions
    let amount = v.layers.length
    check(Array.isArray(rows) && rows.length === v.layers.length, 'Check the icon region list.')
    return rows.map((row, i) => {
      const d = v.layers[i][1]
      check(
        Array.isArray(row) &&
          (amount += row.length) <= 512 &&
          row.every(
            (k, j) =>
              Number.isSafeInteger(k) &&
              k > 0 &&
              k < d.length &&
              k > (j ? row[j - 1] : 0) &&
              d[k] === 'M' &&
              d[k - 1] === ' ',
          ),
        'Use up to 512 separate regions and keep complete contours together.',
      )
      return [...row]
    })
  }
  function separate(vector, model, mode, family) {
    if (mode === 'colors') return vector
    const list = family === 'solid' ? [model.contours] : model.layers.map((v) => v.regions)
    const n = list.reduce((s, row) => s + row.length, 0)
    if (mode === 'auto' && n > 96) return vector
    check(
      n <= 512,
      'More than 512 separate regions. Choose parts by color, fewer colors or simpler detail.',
    )
    if (family === 'duo') {
      const first = list.splice(0, Math.ceil(list.length / 2))
      const other = list.splice(0, list.length)
      list.push(first.flat())
      if (other.length) list.push(other.flat())
    }
    if (n > vector.layers.length) vector.regions = regions({ ...vector, regions: list.map(cuts) })
    return vector
  }
  function inventory(v) {
    let count = v.boundary ? 1 : 0
    const groups = []
    for (const [i, [fill]] of v.layers.entries()) {
      const first = count
      count += 1 + (v.regions?.[i]?.length || 0)
      if (v.regions)
        groups.push({ name: (fill === 'none' ? 'Line ' : 'Color ') + (i + 1), first, last: count - 1 })
    }
    return { count, groups }
  }
  function paths(v, i) {
    const d = v.layers[i][1]
    const markers = v.regions?.[i]
    if (!markers?.length) return [d]
    return [...markers, d.length].map((k, j) => d.slice(j ? markers[j - 1] : 0, k).trim())
  }
  function source(src) {
    check(
      typeof src === 'string' &&
        src.length < 52000000 &&
        /^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/]+={0,2}$/i.test(src),
      'Choose an embedded PNG, JPEG or WebP under 36 MiB.',
    )
    const [w, h] = Preflight.header(src) || []
    check(
      w && h && Math.min(w, h) >= 2 && Math.max(w, h) <= 32768 && w * h <= 36000000,
      'Choose an image with at most 36 million pixels.',
    )
    return { kind: 'image', src, w, h, x: 0, y: 0, rot: 0, opacity: 1 }
  }
  function scene(o) {
    check(
      o?.kind === 'image' && o.src && !o.vector && !o.trace && !o.chemical,
      'Select one image with pixels. Edit existing icons using their parts.',
    )
    source(o.src)
    const { scene } = TextWrap.sampleArtwork(o)
    const scale = Math.min(1, 1400 / Math.max(scene.w, scene.h))
    const target = Math.min(1400, Math.max(...Preflight.header(o.src)))
    const width = Math.max(4, Math.round(scene.w * Math.max(scale, target / Math.max(scene.w, scene.h))))
    return { scene, width, height: Math.max(2, Math.round((width * scene.h) / scene.w)) }
  }
  function layer(E, doc, vector, src, name, box = {}) {
    const [x, y, w] = ScienceData.placement(doc, vector.w, vector.h, { width: 0.38, height: 0.38 })
    const width = box.w ?? w,
      height = (width * vector.h) / vector.w
    const title = name?.trim().slice(0, 90) || 'Traced icon'
    return E.item('image', box.x ?? x, box.y ?? y, width, height, {
      iconName: title,
      layerName: title,
      vector,
      src,
    })
  }
  function intent(question, follow = false) {
    const q = String(question || '')
      .trim()
      .toLowerCase()
      .replace(/[-‐‑]/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/[.?!]+$/, '')
    if (
      q.length > 450 ||
      /\b(?:don['’]t|not|never|avoid|should|how|why|which|what|where|explain|instead of|find|search|example)\b/.test(
        q,
      )
    )
      return null
    if (
      follow &&
      /\b(?:draft|diagram|workflow|graph|chart|histogram|steps?|palette for (?:the )?figure|cycle|labels?)\b/.test(
        q,
      )
    )
      return null
    const convert =
      /^(?:(?:please|(?:could|can|would) you(?: please)?|now) )?(?:(?:create|make|convert|turn|trace|vectori[sz]e|draw|restyle|generate|style|produce|transform)\b|image to icon\b|icon from\b)/.test(
        q,
      )
    const target =
      /\b(?:icons?|silhouette|line art|vector(?:ize|ise|ized|ised| artwork| drawing| image)?)\b/.test(q)
    if (!follow && (!convert || !target)) return null
    if (
      !convert &&
      !(
        follow &&
        /^(?:please |now |then )?(?:use|switch|change|add|give|more|less|remove|keep|try|set|reduce|increase|show|drop|thinner|thicker|simplify|separate|split|group|edit|with|without|in|no|simple|fine|high|low|medium|flat|solid|line|[0-9]+|(?:the )?(?:lagoon|orchid|coral|sage|graphite|marine|indigo|ochre))\b/.test(
          q,
        )
      )
    )
      return null
    const patch = {}
    for (const [key, name] of Object.entries(themes)) {
      if (new RegExp('\\b' + name.toLowerCase() + '\\b').test(q)) patch.palette = key
    }
    if (/\b(?:sample(?:d)?|original|source|actual|its own|the same) colou?rs?\b/.test(q))
      patch.palette = 'sample'
    if (/\b(?:silhouette|solid|single colou?r|one colou?r|monochrome|stencil)\b/.test(q))
      patch.style = 'solid'
    else if (/\b(?:line art|outline only|outlined? icon|line drawing|wireframe)\b/.test(q))
      patch.style = 'outline'
    else if (/\b(?:duotone|two tones?|two colou?rs?)\b/.test(q)) patch.style = 'duo'
    else if (/\b(?:flat|flat colou?rs?)\b/.test(q)) patch.style = 'flat'
    else if (/\b(?:scientific|shaded|layered)\b/.test(q)) patch.style = 'science'
    if (
      /\b(?:remove|drop|without|no|transparent|clear|cut out) (?:the |a |its )?(?:white |black |plain |colored |coloured )?background\b|\bcut it out\b/.test(
        q,
      )
    )
      patch.background = 'remove'
    if (/\b(?:leave|keep|retain|with) (?:the |a |its )?(?:original )?background\b/.test(q))
      patch.background = 'keep'
    let m
    if ((m = q.match(/\b(\d+) colou?rs?\b/))) patch.colors = +m[1]
    if (/\b(?:fine(?:st)?|maximum detail|preserve details|very high detail)\b/.test(q)) patch.detail = 3
    else if (/\b(?:high(?:er)? detail|more detail(?:ed)?)\b/.test(q)) patch.detail = 2
    else if (/\b(?:low(?:er)? detail|less detail(?:ed)?|simple|simpler|simplify)\b/.test(q))
      patch.detail = 0
    else if (/\bmedium detail\b/.test(q)) patch.detail = 1
    if (/\b(?:remove|no|without) (?:the |an? )?(?:border|outline|stroke)\b/.test(q)) patch.outline = 0
    else if ((m = q.match(/\b(\d+(?:\.\d+)?) ?(?:px )?(?:border|outline|stroke)\b/))) patch.outline = +m[1]
    else if (/\bthick(?:er)? (?:border|outline|stroke)\b/.test(q)) patch.outline = 2.5
    else if (/\bthin(?:ner)? (?:border|outline|stroke)\b/.test(q)) patch.outline = 0.6
    if ((m = q.match(/#[a-f0-9]{6}\b/))) patch.ink = m[0]
    else if (
      (m = q.match(
        /\b(red|brown|green|blue|teal|violet|gray|grey|orange|purple|turquoise|black|white|navy|yellow|pink|gold|crimson|mint)\b(?! background)/,
      )) &&
      (['outline', 'solid'].includes(patch.style) ||
        /\b(?:ink|stroke|outline|silhouette|color|colour)\b/.test(q))
    )
      patch.ink = StudioAssistant.plotColor(m[1])
    if (
      /\b(?:separate|individual|independent|split)(?: the| all| each)? (?:parts|regions|shapes|elements|pieces)\b/.test(
        q,
      )
    )
      patch.parts = 'regions'
    if (/\b(?:group|edit|organize|organise) (?:them |parts |regions )?by colou?r\b/.test(q))
      patch.parts = 'colors'
    if (!target && !Object.keys(patch).length) return null
    return patch
  }
  return Object.freeze({
    intent,
    regions,
    inventory,
    paths,
    modes,
    separate,
    palettes,
    styles,
    themes,
    backgrounds,
    details,
    settings,
    change,
    cutBackground,
    autoRemove,
    quantize,
    process,
    paint,
    scene,
    source,
    layer,
  })
})()
