// Color calculations and swatch interchange shared by the editor and MCP.
// All document colors are sRGB. OKLCh edits compress chroma at fixed hue and
// lightness to fit sRGB. See CSS Color 4, conversion between predefined spaces.
const ColorBook = (() => {
  const ok = (v, m) => {
    if (!v) throw Error(m)
  }
  const clip = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
  const valid = (s) => typeof s === 'string' && /^#[a-f\d]{6}$/i.test(s)
  const hex = (v) => {
    if (typeof v === 'string' && /^#[a-f\d]{3}$/i.test(v))
      v = '#' + [...v.slice(1)].map((c) => c + c).join('')
    ok(valid(v), 'Use a three- or six-digit hex color.')
    return v.toUpperCase()
  }
  const bytes = (v) =>
    hex(v)
      .slice(1)
      .match(/../g)
      .map((s) => parseInt(s, 16))
  const rgb = (color) => bytes(color).map((x) => x / 255)
  const encode = (v) => {
    ok(v.length === 3 && v.every(Number.isFinite), 'Choose finite RGB values.')
    return (
      '#' +
      v
        .map((x) =>
          Math.round(clip(x) * 255)
            .toString(16)
            .padStart(2, '0'),
        )
        .join('')
        .toUpperCase()
    )
  }
  const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  const gamma = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)
  const rad = Math.PI / 180
  const lab = (color) => {
    const [r, g, b] = rgb(color).map(linear)
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ]
  }
  const lch = (color) => {
    const [l, a, b] = lab(color),
      c = Math.hypot(a, b)
    return [l, c, c < 1e-6 ? 0 : (Math.atan2(b, a) / rad + 360) % 360]
  }
  function linearLab(l, a, b) {
    const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3
    const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3
    const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3
    return [
      4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
      -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
      -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
    ]
  }
  function fromLab(l, a, b) {
    ok([l, a, b].every(Number.isFinite), 'Use finite Oklab coordinates.')
    const fits = (v) => v.every((c) => c >= -1e-7 && c <= 1 + 1e-7)
    l = clip(l)
    let v = linearLab(l, a, b)
    if (!fits(v)) {
      let lo = 0,
        hi = 1
      for (let j = 0; j < 20; j++) {
        const f = (lo + hi) / 2
        if (fits(linearLab(l, a * f, b * f))) lo = f
        else hi = f
      }
      v = linearLab(l, a * lo, b * lo)
    }
    return encode(v.map(gamma))
  }
  const fromLch = (l, c, h) => fromLab(l, c * Math.cos(h * rad), c * Math.sin(h * rad))
  const mix = (a, b, t) => fromLab(...lab(a).map((v, i) => v * (1 - t) + lab(b)[i] * t))
  const modes = {
    analogous: 'Analogous',
    complement: 'Complementary',
    split: 'Split complementary',
    triad: 'Triad',
    square: 'Square',
    tetrad: 'Tetrad',
    wheel: 'Even hue steps',
    light: 'Tints',
    dark: 'Shades',
    mono: 'Lightness scale',
    muted: 'Chroma scale',
    ramp: 'Two-color ramp',
    diverge: 'Diverging ramp',
  }
  function generate({ base = '#5944B5', end = '#D56F33', mode = 'analogous', count = 6, angle = 28 } = {}) {
    ok(Object.hasOwn(modes, mode), 'Choose a listed color harmony.')
    ok(Number.isInteger(count) && count >= 2 && count <= 64, 'Choose 2–64 swatches.')
    ok(Number.isFinite(angle) && angle >= 1 && angle <= 180, 'Choose a hue step from 1 to 180 degrees.')
    base = hex(base)
    end = hex(end)
    const [l, c, h] = lch(base)
    const turn = (a) => fromLch(l, c, h + a)
    const angles = {
      complement: [0, 180],
      split: [0, 180 - angle, 180 + angle],
      triad: [0, 120, 240],
      square: [0, 90, 180, 270],
      tetrad: [0, angle, 180, 180 + angle],
    }
    if (angles[mode]) return angles[mode].map(turn)
    return Array.from({ length: count }, (_, i) => {
      const t = i / (count - 1)
      if (mode === 'analogous') return turn(angle * (i - Math.floor((count - 1) / 2)))
      if (mode === 'wheel') return turn((i * 360) / count)
      if (mode === 'light') return mix(base, '#ffffff', t * 0.9)
      if (mode === 'dark') return mix(base, '#000000', t * 0.8)
      if (mode === 'muted') return fromLch(l, c * t, h)
      if (mode === 'mono') return fromLch(0.22 + 0.74 * t, c, h)
      if (mode === 'diverge') return t <= 0.5 ? mix(base, '#F9FAFC', t * 2) : mix('#F9FAFC', end, 2 * t - 1)
      return mix(base, end, t)
    })
  }
  function ramp(colors, t) {
    const v = clip(t) * (colors.length - 1)
    const i = Math.floor(v)
    return i === colors.length - 1 ? hex(colors[i]) : mix(colors[i], colors[i + 1], v - i)
  }
  function nearest(color, colors) {
    const start = lab(color)
    let best,
      d = Infinity
    for (const c of colors) {
      const diff = lab(c).reduce((sum, v, i) => sum + (start[i] - v) ** 2, 0)
      if (diff < d) {
        best = c
        d = diff
      }
    }
    return best
  }
  const methods = {
    exact: 'Replace colors',
    match: 'Nearest palette color',
    ramp: 'Map lightness to palette',
    tint: 'Tint by lightness',
    tune: 'Adjust hue & chroma',
    gray: 'Grayscale',
  }
  function recolor(
    color,
    {
      method,
      base = '#604BC4',
      colors = [],
      hue = 0,
      chroma = 100,
      light = 0,
      strength = 100,
      keepNeutrals = false,
    },
  ) {
    ok(Object.hasOwn(methods, method) && method !== 'exact', 'Choose a recoloring method.')
    ok(
      [hue, chroma, light, strength].every(Number.isFinite) &&
        Math.abs(hue) <= 360 &&
        chroma >= 0 &&
        chroma <= 300 &&
        Math.abs(light) <= 100 &&
        strength >= 0 &&
        strength <= 100,
      'Check hue, chroma, lightness and strength.',
    )
    if (['ramp', 'match'].includes(method))
      ok(colors.length > 0 && colors.length <= 256, 'Choose a palette first.')
    const [l, c, h] = lch(color)
    if (keepNeutrals && c < 0.026) return hex(color)
    let next
    if (method === 'ramp') next = ramp(colors, l)
    if (method === 'match') next = nearest(color, colors)
    if (method === 'gray') next = fromLab(l, 0, 0)
    if (method === 'tune') next = fromLch(l + light / 100, (c * chroma) / 100, h + hue)
    if (method === 'tint') {
      const [, bc, bh] = lch(base)
      next = fromLch(l, bc, bh)
    }
    return strength === 100 ? hex(next) : mix(color, next, strength / 100)
  }
  const sanitize = (s, n = 72) =>
    String(s || '')
      .replace(/[\x00-\x1f]/g, ' ')
      .trim()
      .slice(0, n)
  function palette(list) {
    ok(Array.isArray(list) && list.length > 0 && list.length <= 256, 'Use 1–256 color swatches.')
    return list.map((v, i) => ({
      color: hex(typeof v === 'string' ? v : v?.color),
      name: sanitize(v?.name, 64) || 'Color ' + (i + 1),
    }))
  }
  function describe(color, background = '#FFFFFF') {
    const [l, c, h] = lch(color)
    return {
      color: hex(color),
      rgb: bytes(color),
      oklch: [l, c, h].map((v) => +v.toFixed(5)),
      contrast: +Preflight.contrast(hex(color), hex(background)).toFixed(3),
      onColor:
        Preflight.contrast(hex(color), '#000000') > Preflight.contrast(hex(color), '#FFFFFF')
          ? '#000000'
          : '#FFFFFF',
    }
  }
  // Weighted median cut in Oklab. Ignore fully transparent pixels and
  // downweight translucent edges rather than compositing them over white.
  function sample(data, count = 8) {
    ok(Number.isInteger(count) && count > 0 && count <= 64, 'Choose 1–64 sample colors.')
    ok(data.length % 4 === 0 && data.length <= 4 * 4000000, 'Sample a smaller RGBA image.')
    const buckets = new Map()
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2],
        a = data[i + 3] / 255
      if (a < 0.05) continue
      const k = (r >> 3) * 1024 + (g >> 3) * 32 + (b >> 3)
      if (!buckets.has(k)) buckets.set(k, [0, 0, 0, 0])
      const row = buckets.get(k)
      row[0] += r * a
      row[1] += g * a
      row[2] += b * a
      row[3] += a
    }
    const items = [...buckets.values()].map((v) => {
      const c = encode(v.slice(0, 3).map((u) => u / (255 * v[3])))
      return { color: c, weight: v[3], pos: lab(c) }
    })
    ok(items.length, 'No visible colors to sample.')
    const cluster = (rows) => {
      let weight = 0
      const mean = [0, 0, 0],
        second = [0, 0, 0]
      for (const row of rows) {
        weight += row.weight
        for (let i = 0; i < 3; i++) {
          mean[i] += row.pos[i] * row.weight
          second[i] += row.pos[i] ** 2 * row.weight
        }
      }
      const variance = second.map((v, i) => Math.max(0, v - mean[i] ** 2 / weight))
      const score = rows.length === 1 ? -1 : Math.max(...variance)
      return {
        rows,
        weight,
        score,
        channel: variance.indexOf(score),
        color: fromLab(...mean.map((x) => x / weight)),
      }
    }
    const clusters = [cluster(items)]
    while (clusters.length < count) {
      clusters.sort((a, b) => b.score - a.score)
      if (clusters[0].score < 0) break
      const { rows, weight, channel } = clusters.shift()
      rows.sort((a, b) => a.pos[channel] - b.pos[channel])
      let left = 0,
        j = 0
      do {
        left += rows[j++].weight
      } while (j < rows.length - 1 && left < weight / 2)
      clusters.push(cluster(rows.slice(0, j)), cluster(rows.slice(j)))
    }
    return clusters.sort((a, b) => b.weight - a.weight).map((v) => v.color)
  }

  const formats = {
    json: 'Cellfolio palette',
    ase: 'Adobe Swatch Exchange',
    aco: 'Photoshop swatches',
    gpl: 'GIMP palette',
    css: 'CSS variables',
    txt: 'Hex list',
  }
  function writer() {
    const buf = new Uint8Array(160000),
      v = new DataView(buf.buffer)
    let p = 0
    const u16 = (n) => {
      v.setUint16(p, n)
      p += 2
    }
    const u32 = (n) => {
      v.setUint32(p, n)
      p += 4
    }
    const f32 = (n) => {
      v.setFloat32(p, n)
      p += 4
    }
    const ascii = (s) => {
      for (const c of s) buf[p++] = c.charCodeAt(0)
    }
    const text = (s, long = false) => {
      ;(long ? u32 : u16)(s.length + 1)
      for (let i = 0; i < s.length; i++) u16(s.charCodeAt(i))
      u16(0)
    }
    return { u16, u32, f32, ascii, text, finish: () => buf.slice(0, p) }
  }
  function exportFile(list, fmt = 'json', title = 'Cellfolio') {
    ok(Object.hasOwn(formats, fmt), 'Choose a palette file format.')
    list = palette(list)
    const name = sanitize(title) || 'Cellfolio'
    const w = writer()
    if (fmt === 'ase') {
      w.ascii('ASEF')
      w.u16(1)
      w.u16(0)
      w.u32(list.length)
      for (const row of list) {
        w.u16(1)
        w.u32(22 + row.name.length * 2)
        w.text(row.name)
        w.ascii('RGB ')
        rgb(row.color).forEach(w.f32)
        w.u16(2)
      }
      return w.finish()
    }
    if (fmt === 'aco') {
      for (const version of [1, 2]) {
        w.u16(version)
        w.u16(list.length)
        for (const row of list) {
          w.u16(0)
          bytes(row.color).forEach((x) => w.u16(257 * x))
          w.u16(0)
          if (version === 2) w.text(row.name, true)
        }
      }
      return w.finish()
    }
    const source =
      fmt === 'gpl'
        ? 'GIMP Palette\nName: ' +
          name +
          '\nColumns: 8\n#\n' +
          list.map((v) => bytes(v.color).join(' ') + '\t' + v.name).join('\n') +
          '\n'
        : fmt === 'css'
          ? ':root {\n' +
            list.map(({ color }, i) => '  --cf-' + (i + 1) + ': ' + color + ';').join('\n') +
            '\n}\n'
          : fmt === 'txt'
            ? list.map((v) => v.color).join('\n') + '\n'
            : JSON.stringify({ name, colors: list }, null, 2)
    return new TextEncoder().encode(source)
  }
  function reader(data) {
    const v = new DataView(data.buffer, data.byteOffset, data.byteLength)
    let p = 0
    const need = (n) => ok(n >= 0 && p + n <= v.byteLength, 'Incomplete palette file.')
    const u16 = () => {
      need(2)
      p += 2
      return v.getUint16(p - 2)
    }
    const u32 = () => {
      need(4)
      p += 4
      return v.getUint32(p - 4)
    }
    const f32 = () => {
      need(4)
      p += 4
      const n = v.getFloat32(p - 4)
      ok(Number.isFinite(n), 'Invalid color channel in the palette.')
      return n
    }
    const ascii = (n) => {
      need(n)
      p += n
      return String.fromCharCode(...data.slice(p - n, p))
    }
    const text = (long = false) => {
      const len = long ? u32() : u16()
      need(2 * len)
      ok(len <= 4096, 'Choose swatches with shorter names.')
      const result = new TextDecoder('utf-16be').decode(data.slice(p, p + 2 * len))
      p += len * 2
      return sanitize(result)
    }
    return {
      u16,
      u32,
      f32,
      ascii,
      text,
      tell: () => p,
      skip: (n) => {
        need(n)
        p += n
      },
    }
  }
  function lab50(l, a, b) {
    const f = (l + 16) / 116
    const toXYZ = (t) => (t > 6 / 29 ? t ** 3 : ((116 * t - 16) * 27) / 24389)
    const x = 0.96422 * toXYZ(f + a / 500),
      y = toXYZ(f),
      z = 0.82521 * toXYZ(f - b / 200)
    return encode(
      [
        3.1338561 * x - 1.6168667 * y - 0.4906146 * z,
        -0.9787684 * x + 1.9161415 * y + 0.033454 * z,
        0.0719453 * x - 0.2289914 * y + 1.4052427 * z,
      ].map(gamma),
    )
  }
  function importFile(data, format) {
    if (typeof data === 'string') data = new TextEncoder().encode(data)
    ok(
      data instanceof Uint8Array && data.length > 0 && data.length <= 512000,
      'Choose a palette under 500 KB.',
    )
    const r = reader(data),
      warnings = new Set()
    const { u16, u32, f32, ascii, text, tell, skip } = r
    let list = [],
      name = ''
    const cmyk = ([c, m, y, k]) => {
      warnings.add('CMYK colors are approximate sRGB conversions without a source profile.')
      return encode([c, m, y].map((v) => (1 - v) * (1 - k)))
    }
    const gray = (v) => encode([v, v, v])
    const checkCount = (n) => ok(n > 0 && n <= 256, 'Use 1–256 color swatches.')
    const add = (color, name) => {
      checkCount(list.length + 1)
      list.push({ color, name })
    }
    if (format === 'ase') {
      ok(ascii(4) === 'ASEF' && u16() === 1 && u16() === 0, 'Choose an ASE version 1 palette.')
      const n = u32()
      ok(n > 0 && n <= 4096, 'Too many swatch blocks.')
      for (let i = 0; i < n; i++) {
        const type = u16(),
          size = u32(),
          end = tell() + size
        ok(size <= data.length - tell(), 'A swatch block is truncated.')
        if (type === 0xc001) {
          const group = text()
          if (!name) name = group
        } else if (type === 1) {
          const label = text(),
            model = ascii(4).trim().toUpperCase()
          let color
          if (model === 'RGB') color = encode([f32(), f32(), f32()])
          else if (model === 'GRAY') color = gray(f32())
          else if (model === 'CMYK') color = cmyk([f32(), f32(), f32(), f32()])
          else if (model === 'LAB') color = lab50(100 * f32(), f32(), f32())
          else throw Error('Unsupported ASE color model.')
          if (u16() === 1) warnings.add('Spot swatches are imported as process colors in sRGB.')
          add(color, label)
        }
        skip(end - tell())
      }
    } else if (format === 'aco') {
      const signed = (v) => (v >= 32768 ? v - 65536 : v)
      const section = () => {
        const version = u16(),
          n = u16()
        ok(version === 1 || version === 2, 'Choose an ACO version 1 or 2 palette.')
        checkCount(n)
        list = []
        for (let i = 0; i < n; i++) {
          const model = u16(),
            v = [u16(), u16(), u16(), u16()]
          const [a, b, c] = v
          let color
          if (model === 0) color = encode([a, b, c].map((x) => x / 65535))
          else if (model === 1) {
            const h = (a / 65535) * 6,
              s = b / 65535,
              v = c / 65535
            color = encode(
              [5, 3, 1].map((n) => v * (1 - s * clip(Math.min((n + h) % 6, 4 - ((n + h) % 6))))),
            )
          } else if (model === 2) color = cmyk(v.map((x) => 1 - x / 65535))
          else if (model === 7) color = lab50(a / 100, signed(b) / 100, signed(c) / 100)
          else if (model === 8) color = gray(a / 10000)
          else throw Error('Unsupported Photoshop swatch model.')
          add(color, version === 2 ? text(true) : '')
        }
        return version
      }
      if (section() === 1 && tell() < data.length)
        ok(section() === 2, 'Check the second section of the ACO file.')
      ok(tell() === data.length, 'Check the size of the ACO file.')
    } else {
      const body = new TextDecoder().decode(data).trim()
      if (format === 'gpl') {
        const [header, ...lines] = body.split(/\r?\n/)
        ok(header === 'GIMP Palette', 'Choose a GIMP palette.')
        for (const v of lines) {
          if (v.startsWith('Name:')) name = sanitize(v.slice(5))
          else if (v.trim() && !/^(#|Columns:)/.test(v.trim())) {
            const row = v.match(/^\s*(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})(?:\s+(.*))?$/)
            ok(row && row.slice(1, 4).every((n) => +n <= 255), 'Check the RGB swatches in this GIMP file.')
            add(encode(row.slice(1, 4).map((n) => +n / 255)), row[4])
          }
        }
      } else if (format === 'json') {
        let v
        try {
          v = JSON.parse(body)
        } catch {
          throw Error('Choose a JSON file with a colors array.')
        }
        name = sanitize(v?.name)
        list = Array.isArray(v) ? v : v?.colors
      } else if (format === 'css' || format === 'txt') {
        const cleared = body.replace(/\/\*[\s\S]*?\*\//g, '')
        for (const m of cleared.matchAll(/#[a-f\d]{6}\b|#[a-f\d]{3}\b/gi)) add(hex(m[0]))
      } else throw Error('Choose an ASE, ACO, GPL, JSON, CSS or hex text palette.')
    }
    return { name, colors: palette(list), warnings: [...warnings] }
  }
  const b64 = (raw) => {
    let s = ''
    for (let i = 0; i < raw.length; i += 8192) s += String.fromCharCode(...raw.subarray(i, i + 8192))
    return btoa(s)
  }
  function decode(s) {
    ok(
      typeof s === 'string' && s.length < 700000 && /^[a-zA-Z0-9+/]*={0,2}$/.test(s),
      'Use base64 palette bytes under 500 KB.',
    )
    return Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
  }
  return {
    hex,
    lab50,
    valid,
    rgb,
    bytes,
    encode,
    lab,
    lch,
    fromLch,
    fromLab,
    linearLab,
    linear,
    gamma,
    mix,
    nearest,
    generate,
    modes,
    recolor,
    methods,
    describe,
    palette,
    sample,
    formats,
    importFile,
    exportFile,
    b64,
    decode,
  }
})()
