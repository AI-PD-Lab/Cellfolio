// Orthographic and perspective views of a display grid. Filled surfaces
// trace the first threshold crossing on each viewing ray. Wire views
// extract level lines on planes in the original spatial axes.
const MapDrawing = (() => {
  const modes = {
    mesh: 'Wire mesh',
    contours: 'Contour stack',
    slice: 'Single slice',
    surface: 'Shaded surface',
    solid: 'Solid surface',
    outline: 'Silhouette edge',
  }
  const defaults = {
    mode: 'mesh',
    level: 0.36,
    axis: 'z',
    from: 0,
    to: 1,
    slice: 0.5,
    spacing: 2,
    position: 'back',
    color: '#397da2',
    width: 0.75,
    opacity: 1,
    x: 0,
    y: 0,
    z: 0,
    scale: 1,
    turnX: 0,
    turnY: 0,
    turnZ: 0,
    flip: 'off',
    hidden: false,
  }
  const choices = {
    mode: Object.keys(modes),
    axis: ['x', 'y', 'z'],
    position: ['back', 'front'],
    flip: ['off', 'x', 'y', 'z'],
  }
  const ranges = {
    level: [0, 1],
    from: [0, 1],
    to: [0, 1],
    slice: [0, 1],
    spacing: [1, 16],
    width: [0.1, 5],
    opacity: [0, 1],
    x: [-3, 3],
    y: [-3, 3],
    z: [-3, 3],
    scale: [0.05, 5],
    turnX: [-180, 180],
    turnY: [-180, 180],
    turnZ: [-180, 180],
  }
  const check = (v, m = 'Check the volume illustration settings.') => {
    if (!v) throw Error(m)
  }
  const hex = (v) => typeof v === 'string' && /^#[a-fA-F0-9]{6}$/.test(v)
  const valid = (v, k) => Number.isFinite(v) && v >= ranges[k][0] && v <= ranges[k][1]
  function style(raw = {}) {
    const v = { ...defaults }
    check(raw && typeof raw === 'object' && !Array.isArray(raw))
    for (const [k, value] of Object.entries(raw)) {
      check(Object.hasOwn(defaults, k), 'Unknown volume setting ' + k.slice(0, 40) + '.')
      check(
        Object.hasOwn(choices, k)
          ? choices[k].includes(value)
          : Object.hasOwn(ranges, k)
            ? valid(value, k) && (k !== 'spacing' || Number.isInteger(value))
            : k === 'color'
              ? hex(value)
              : typeof value === 'boolean',
        'Check the map setting for ' + k + '.',
      )
      v[k] = value
    }
    check(v.from < v.to, 'Start the volume before its last section.')
    return v
  }
  const maxBytes = 420000
  const round = (v) => Math.round(v * 10) / 10
  const add = (a, b) => a.map((n, j) => n + b[j])
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
  function scene(d, v, rotate, grow, include) {
    if (!d) return
    const cfg = style(v.density)
    if (cfg.hidden || !cfg.opacity) return
    const { size } = d
    const mid = size.map((n) => (n - 1) / 2),
      axis = 'xyz'.indexOf(cfg.axis)
    const start = [0, 0, 0],
      end = size.map((n) => n - 1)
    if (cfg.mode !== 'slice') {
      start[axis] = cfg.from * end[axis]
      end[axis] *= cfg.to
    }
    const center = rotate(...add(d.center, [cfg.x * 2046, cfg.y * 2046, cfg.z * 2046]))
    const basis = d.basis.map((r, j) => {
      const vector = r.map((x) => x * cfg.scale * ('xyz'.indexOf(cfg.flip) === j ? -1 : 1))
      for (const [axis, deg] of [cfg.turnX, cfg.turnY, cfg.turnZ].entries()) {
        if (!deg) continue
        const a = (axis + 1) % 3,
          b = (axis + 2) % 3
        const u = vector[a],
          v = vector[b],
          angle = (deg * Math.PI) / 180
        vector[a] = u * Math.cos(angle) - v * Math.sin(angle)
        vector[b] = u * Math.sin(angle) + v * Math.cos(angle)
      }
      return rotate(...vector)
    })
    const world = (p) =>
      center.map(
        (c, j) =>
          c + basis[0][j] * (p[0] - mid[0]) + basis[1][j] * (p[1] - mid[1]) + basis[2][j] * (p[2] - mid[2]),
      )
    const k = v.perspective / 4200
    function project(p) {
      const [a, b, z] = world(p),
        w = 1 - k * z
      check(w > 0.07, 'Part of the map is past the camera. Reduce perspective, scale or Z position.')
      return [a / w, b / w]
    }
    // Frame the complete map once. Scrubbing through cuts leaves the
    // model stationary and does not change the trace's depth colors.
    for (let i = 0; i < 8; i++) {
      const corner = size.map((n, j) => (i & (1 << j) ? n - 1 : 0))
      grow(project(corner))
      include?.(world(corner))
    }
    const bytes = MapGrid.decode(d),
      level = clamp(cfg.level * 255, 0.001, 254.999)
    const u = { size, mid, bytes, center, basis, axis, start, end, k, cfg, project, level }
    return (map, origin, scale, shade, quick) => {
      const { mode, position, color, width, opacity } = cfg
      const result = { mode, position, color, width, opacity, path: '', layers: [] }
      if (['surface', 'solid', 'outline'].includes(mode)) fill(u, origin, scale, shade, v, quick, result)
      else result.path = lines(u, map, quick)
      return result
    }
  }
  // Marching squares. Shared edges have a single identifier so adjacent
  // cells become a continuous path. Resolve saddle cells by the bilinear
  // interpolant rather than the order in which the corners were visited.
  function lines(u, map, quick) {
    const { bytes, size, level, cfg, axis, project, start, end } = u
    const directions = cfg.mode === 'mesh' ? [0, 1, 2] : [axis]
    const stride = [1, size[0], size[0] * size[1]]
    function plane(z, w, remaining) {
      const x = (z + 1) % 3,
        y = (z + 2) % 3
      const nx = size[x],
        ny = size[y],
        dx = stride[x],
        dy = stride[y]
      const a0 = z === axis ? 0 : start[axis],
        a1 = z === axis ? Infinity : end[axis]
      const adj = new Map(),
        edges = new Map()
      const at = (i, j) => bytes[w * stride[z] + i * dx + j * dy] - level
      const neighbours = (id) => adj.get(id)
      const origin = [0, 0, 0]
      origin[z] = w
      const point = (i, j, h, v0, v1) => {
        const id = (i + j * nx) * 2 + h
        if (!edges.has(id)) {
          const f = v0 / (v0 - v1)
          const p = origin.slice()
          p[x] = i + (1 - h) * f
          p[y] = j + h * f
          edges.set(id, p)
        }
        return id
      }
      let used = 0
      const paths = []
      const segment = (a, b) => {
        if (!neighbours(a)) adj.set(a, new Set())
        if (!neighbours(b)) adj.set(b, new Set())
        neighbours(a).add(b)
        neighbours(b).add(a)
        used++
      }
      for (let j = 0; j < ny - 1; j++) {
        if (y === axis && (j + 1 < a0 || j > a1)) continue
        for (let i = 0; i < nx - 1; i++) {
          if (x === axis && (i + 1 < a0 || i > a1)) continue
          const a = at(i, j),
            b = at(i + 1, j),
            c = at(i + 1, j + 1),
            d = at(i, j + 1)
          const f = a >= 0,
            g = b >= 0,
            h = c >= 0,
            l = d >= 0
          if (f === g && g === h && h === l) continue
          const ids = []
          if (f !== g) ids.push(point(i, j, 0, a, b))
          if (g !== h) ids.push(point(i + 1, j, 1, b, c))
          if (h !== l) ids.push(point(i, j + 1, 0, d, c))
          if (l !== f) ids.push(point(i, j, 1, a, d))
          if (ids.length === 4) {
            if (a * c < b * d) ids.unshift(ids.pop())
            segment(ids[2], ids[3])
          }
          segment(ids[0], ids[1])
          if (used > remaining) return null
        }
      }
      function emit(first) {
        let id = first,
          last = '',
          loop = true
        const path = []
        const xy = (v) => map(project(v)).map(round).join(',')
        do {
          const next = neighbours(id).values().next().value
          if (next == null) break
          neighbours(id).delete(next)
          neighbours(next).delete(id)
          const p = edges.get(id),
            q = edges.get(next)
          let left = p,
            right = q
          if (z !== axis) {
            const a = p[axis],
              b = q[axis]
            if (Math.max(a, b) < a0 || Math.min(a, b) > a1) {
              last = ''
              id = next
              loop = false
              continue
            }
            const clipped = (s) =>
              s[axis] >= a0 && s[axis] <= a1
                ? s
                : p.map((c, j) => c + ((q[j] - c) * (clamp(s[axis], a0, a1) - a)) / (b - a))
            left = clipped(p)
            right = clipped(q)
          }
          const v = xy(left),
            w = xy(right)
          if (v !== w) {
            if (last !== v) {
              if (path.length) loop = false
              path.push('M' + v)
            }
            path.push('L' + w)
            last = w
          }
          id = next
        } while (id !== first)
        if (path.length)
          paths.push(path.join('') + (loop && id === first && last === xy(edges.get(first)) ? 'Z' : ''))
      }
      for (const [id, links] of adj) if (links.size === 1) emit(id)
      for (const [id, links] of adj) if (links.size) emit(id)
      return { path: paths.join(''), used }
    }
    const max = quick ? 5300 : 23300
    const single = cfg.mode === 'slice'
    for (let step = single ? 1 : cfg.spacing * (quick ? 2 : 1); step <= 128; step *= 2) {
      const paths = []
      let remaining = max
      for (const z of directions) {
        const lo = Math.ceil(start[z]),
          hi = Math.floor(end[z])
        const pivot = single
          ? Math.round(cfg.slice * (size[z] - 1))
          : lo + Math.floor(((hi - lo) % step) / 2)
        if (hi < lo) continue
        for (let w = pivot; w <= hi; w += step) {
          const r = plane(z, w, remaining)
          if (!r) {
            remaining = -1
            break
          }
          remaining -= r.used
          paths.push(r.path)
          if (single) break
        }
        if (remaining < 0) break
      }
      if (remaining >= 0) {
        const path = paths.join('')
        if (path.length < maxBytes) return path
      }
      if (single) break
    }
    if (quick) return ''
    throw Error('This map is too busy to draw as lines. Choose a lower resolution or a surface view.')
  }
  // A ray is linear in camera depth, including for a perspective view.
  // Clip the ray in grid coordinates first. Take at least two samples per
  // voxel crossing and refine the first hit by linear interpolation.
  function fill(u, origin, scale, shade, v, quick, result) {
    const { size, mid, bytes, center, basis, start, end, k, cfg, level } = u
    const inv = MapGrid.inverse(basis)
    const constant = mid.map((m, i) => m - dot(inv[i], center))
    const nx = size[0],
      ny = size[1],
      xy = nx * ny
    const sample = (x, y, z) => {
      const i = clamp(Math.floor(x), 0, nx - 2),
        j = clamp(Math.floor(y), 0, ny - 2),
        k = clamp(Math.floor(z), 0, size[2] - 2)
      const a = clamp(x - i, 0, 1),
        b = clamp(y - j, 0, 1),
        c = clamp(z - k, 0, 1)
      const q = i + j * nx + k * xy,
        p = q + xy
      const front =
        (bytes[q] * (1 - a) + bytes[q + 1] * a) * (1 - b) +
        (bytes[q + nx] * (1 - a) + bytes[q + nx + 1] * a) * b
      const back =
        (bytes[p] * (1 - a) + bytes[p + 1] * a) * (1 - b) +
        (bytes[p + nx] * (1 - a) + bytes[p + nx + 1] * a) * b
      return front * (1 - c) + back * c
    }
    const n = quick ? 88 : 240,
      weight = 256 / n / scale
    const mask = new Uint8Array(n * n),
      depth = new Float32Array(n * n)
    const c = [0, 0, 0],
      rate = [0, 0, 0]
    const solid = cfg.mode !== 'surface'
    for (let j = 0; j < n; j++) {
      const y = origin[1] + (j + 0.5 - n / 2) * weight
      next: for (let i = 0; i < n; i++) {
        const x = origin[0] + (i + 0.5 - n / 2) * weight
        let lo = -Infinity,
          hi = Infinity,
          speed = 0
        for (let q = 0; q < 3; q++) {
          const t = inv[q][0] * x + inv[q][1] * y
          const a = (c[q] = constant[q] + t),
            b = (rate[q] = inv[q][2] - k * t)
          if (Math.abs(b) < 1e-14) {
            if (a < start[q] || a > end[q]) continue next
            continue
          }
          speed = Math.max(speed, Math.abs(b))
          const from = (start[q] - a) / b,
            to = (end[q] - a) / b
          lo = Math.max(lo, Math.min(from, to))
          hi = Math.min(hi, Math.max(from, to))
          if (lo > hi) continue next
        }
        if (!speed) continue
        const steps = clamp(Math.ceil((hi - lo) * speed * (quick ? 1.1 : 2.2)), 1, 160),
          inc = (hi - lo) / steps
        let previous = 0
        for (let s = 0; s <= steps; s++) {
          let h = hi - s * inc
          const m = sample(c[0] + h * rate[0], c[1] + h * rate[1], c[2] + h * rate[2])
          if (m >= level) {
            const idx = i + j * n
            mask[idx] = 1
            if (s > 0) h += (inc * (m - level)) / (m - previous)
            if (!solid) depth[idx] = h / weight
            break
          }
          previous = m
        }
      }
    }
    const F = ProteinEnvelope
    const outline = F.vectorize(n, (i) => mask[i], 5)
    result.path = outline
    if (!outline || cfg.mode === 'outline') return
    if (solid) {
      result.layers = [[cfg.color, outline]]
      return
    }
    const tones = new Uint8Array(n * n),
      z = F.blur(depth, n, 1),
      s = F.blur(mask, n, 1)
    const light = ((v.lamp ?? -128) * Math.PI) / 180
    for (let i = 0; i < s.length; i++) if (s[i]) z[i] /= s[i]
    const height = (p, i) => (s[p] ? z[p] : z[i])
    const lx = 0.77 * Math.cos(light),
      ly = 0.77 * Math.sin(light)
    for (let i = 0; i < s.length; i++) {
      if (!mask[i]) continue
      const dx = i % n === 0 || i % n === n - 1 ? 0 : (height(i - 1, i) - height(i + 1, i)) * 0.5
      const dy = (height(i - n, i) - height(i + n, i)) * 0.5
      const t = (dx * lx + dy * ly + 0.64) / Math.hypot(dx, dy, 1)
      tones[i] = clamp(Math.floor(1.7 + t * 3.25), 0, 4)
    }
    let total = outline.length
    for (const [t, h] of [-0.4, -0.23, -0.06, 0.17, 0.42].entries()) {
      const d = t === 0 ? outline : F.vectorize(n, (i) => tones[i] >= t, 8)
      if (!d) continue
      total += d.length
      check(total <= maxBytes, 'The surface is too detailed. Try a solid view or lower resolution.')
      result.layers.push([shade(cfg.color, h * (0.45 + v.light)), d])
    }
  }
  function validate(raw) {
    check(raw && Object.hasOwn(modes, raw.mode) && typeof raw.mode === 'string')
    const { mode, position, color, width, opacity, layers } = raw
    check(
      choices.position.includes(position) &&
        valid(width, 'width') &&
        valid(opacity, 'opacity') &&
        hex(color),
    )
    let total = 0
    function path(d, closed) {
      check(
        typeof d === 'string' &&
          (total += d.length) <= maxBytes &&
          (!d || (/^M[-MLQZ\d. ,+]+$/.test(d) && (!closed || d.endsWith('Z')))),
        'Check the projected map paths.',
      )
      return d
    }
    check(Array.isArray(layers) && layers.length <= 5)
    return {
      mode,
      position,
      color,
      width,
      opacity,
      path: path(raw.path, false),
      layers: layers.map((row) => {
        check(Array.isArray(row) && row.length === 2 && hex(row[0]))
        return [row[0], path(row[1], true)]
      }),
    }
  }
  function markup(raw, position) {
    if (!raw?.path || raw.position !== position) return ''
    const { color, width, opacity, path, layers } = validate(raw)
    const body = layers.length
      ? layers.map(([c, d]) => '<path fill="' + c + '" fill-rule="evenodd" d="' + d + '"/>').join('')
      : '<path stroke="' + color + '" stroke-width="' + width + '" d="' + path + '"/>'
    return '<g data-name="Volume map" opacity="' + opacity + '">' + body + '</g>'
  }
  function guide() {
    return {
      modes,
      defaults,
      ranges,
      choices,
      placement: MapGrid.policies,
      use: 'Pass a density map to import_protein. Change individual values.density fields with op protein, action update. Threshold level is a fraction of the sampled intensity range. Use from and to for a slab, or slice for a single plane. Offsets x, y and z are fractions of the original drawing span. Use turnX, turnY, turnZ in degrees to rotate the map about its center in that order. Mesh spacing is in sampled planes and may increase for very dense views. Use action removeMap to keep only the model, or fix to retain only visible vector paths.',
    }
  }
  return { modes, defaults, ranges, choices, style, scene, validate, markup, guide }
})()
