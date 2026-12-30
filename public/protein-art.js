// Make a schematic drawing from a coordinate file. Discard the source
// records, scale, coordinate origin, residue labels and all non-trace sites.
// A saved drawing contains short integer polylines in illustration space.
const ProteinArt = (() => {
  const limit = 24 * 1024 * 1024
  const maxSites = 6500
  const maxChains = 256
  const styles = {
    trace: 'Line',
    tube: 'Tube',
    band: 'Variable width',
    beads: 'Beads',
    cloud: 'Cloud',
    silhouette: 'Silhouette',
  }
  const modes = { chain: 'By chain', length: 'Along path', depth: 'Front to back', one: 'One color' }
  const palettes = {
    classic: ['#6753c4', '#128c89', '#e78654', '#477fb9', '#c7557a', '#82973b'],
    coast: ['#285d92', '#38929d', '#e49054', '#725a9d', '#ca5d62', '#67a46d'],
    garden: ['#226b66', '#8aa954', '#3e88a5', '#c1824c', '#557697', '#826295'],
    flame: ['#993f55', '#d6644b', '#f2ad52', '#ee8241', '#a74976', '#673f6f'],
    iris: ['#4b48a3', '#7055b3', '#9b68cd', '#cc639a', '#94609e', '#7164cb'],
    spectrum: ['#4568b6', '#1c92b6', '#249f87', '#94b757', '#edbb49', '#df6c43', '#bd4673'],
    ink: ['#334359', '#596982', '#8597ac', '#687a90', '#44516c'],
  }
  const design = {
    style: 'tube',
    mode: 'chain',
    palette: 'classic',
    base: '#5847ba',
    ink: '#293650',
    yaw: 0,
    pitch: 0,
    roll: 0,
    size: 1,
    depth: 0.46,
    light: 0.35,
    edge: 0.13,
    fit: 0.92,
    perspective: 0,
    smooth: 1,
  }
  const ranges = {
    yaw: [-360, 360],
    pitch: [-360, 360],
    roll: [-360, 360],
    size: [0.2, 3],
    depth: [0, 1],
    light: [0, 1],
    edge: [0, 1],
    fit: [0.25, 1],
    perspective: [0, 1],
    smooth: [0, 1],
  }
  const choices = { style: styles, mode: modes, palette: palettes }
  const check = (v, m = 'Check the structure illustration.') => {
    if (!v) throw Error(m)
  }
  const num = (v, lo, hi) => {
    check(Number.isFinite(v) && v >= lo && v <= hi, 'Use a value between ' + lo + ' and ' + hi + '.')
    return v
  }
  const integer = (n, min, max) => {
    check(Number.isInteger(n))
    return num(n, min, max)
  }
  const key = (s) => typeof s === 'string' && /^[a-zA-Z0-9._:+-]{1,24}$/.test(s)
  const validCode = (s) => typeof s === 'string' && /^(?:[0-9][A-Z0-9]{3}|PDB_[A-Z0-9]{8})$/i.test(s)
  const hex = (v) => {
    check(typeof v === 'string' && /^#[a-f0-9]{6}$/i.test(v), 'Choose a six-digit hex color.')
    return v.toLowerCase()
  }
  const norm = (s) => (s == null || s === '?' || s === '.' ? '' : String(s).trim())
  const number = (v) => (norm(v) === '' ? NaN : Number(v))
  const clip = (v, a, b) => Math.max(a, Math.min(v, b))
  const round = (v) => Math.round(100 * v) / 100
  function* lines(source) {
    let start = 0
    while (start < source.length) {
      const i = source.indexOf('\n', start)
      yield source.slice(start, i < 0 ? undefined : i)
      if (i < 0) break
      start = i + 1
    }
  }
  function* records(source) {
    let model = 1,
      run = 0
    for (const s of lines(source)) {
      if (s.startsWith('MODEL ')) {
        model = Number(s.slice(6).trim()) || model
        run++
        continue
      }
      if (s.startsWith('TER') || s.startsWith('ENDMDL')) {
        if (s.startsWith('ENDMDL')) model++
        run++
        continue
      }
      if (!s.startsWith('ATOM  ') || s.slice(12, 16).trim() !== 'CA' || s.length < 54) continue
      yield {
        model,
        run,
        key: s[21].trim() || '_',
        id: s.slice(22, 27),
        alt: s[16].trim(),
        point: [30, 38, 46].map((i) => number(s.slice(i, i + 8))),
      }
    }
  }
  // The CIF reader is deliberately limited to tabular ATOM entries. Multi-line
  // strings, quoted tokens and unrelated loops are skipped as whole values.
  function* tokens(source) {
    let multi = false
    for (const s of lines(source)) {
      if (s.startsWith(';')) {
        if (!multi) yield { value: '', quoted: true }
        multi = !multi
        continue
      }
      if (multi) continue
      let i = 0
      while (i < s.length) {
        while (i < s.length && /\s/.test(s[i])) i++
        if (i >= s.length || s[i] === '#') break
        const first = s[i]
        if (first === "'" || first === '"') {
          const k = ++i
          while (i < s.length && !(s[i] === first && (i + 1 === s.length || /\s/.test(s[i + 1])))) i++
          check(i < s.length, 'A quoted value in the CIF file is incomplete.')
          yield { value: s.slice(k, i++), quoted: true }
        } else {
          const k = i++
          while (i < s.length && !/\s/.test(s[i])) i++
          yield { value: s.slice(k, i), quoted: false }
        }
      }
    }
    check(!multi, 'A text field in the CIF file is incomplete.')
  }
  function* cif(source) {
    const list = tokens(source)
    let t = list.next().value,
      runs = 0
    const next = () => {
      t = list.next().value
    }
    while (t) {
      if (t.quoted || t.value.toLowerCase() !== 'loop_') {
        next()
        continue
      }
      next()
      const names = []
      while (t && !t.quoted && t.value.startsWith('_')) {
        check(names.length < 2048, 'Too many fields in a CIF loop.')
        names.push(t.value.toLowerCase())
        next()
      }
      if (!names.some((v) => v.startsWith('_atom_site.'))) continue
      const index = Object.fromEntries(names.map((v, i) => [v, i]))
      const required = ['cartn_x', 'cartn_y', 'cartn_z']
      if (!required.every((k) => Object.hasOwn(index, '_atom_site.' + k))) continue
      const row = [],
        value = (...fields) => {
          for (const k of fields) {
            const v = norm(row[index['_atom_site.' + k]])
            if (v) return v
          }
          return ''
        }
      runs++
      while (t) {
        if (!t.quoted && /^(?:_|loop_$|stop_$|data_|save_|global_)/i.test(t.value)) break
        row.push(t.value)
        next()
        if (row.length < names.length) continue
        if (
          value('group_pdb').toUpperCase() === 'ATOM' &&
          value('label_atom_id', 'auth_atom_id') === 'CA'
        ) {
          const chain = value('auth_asym_id', 'label_asym_id') || '_'
          yield {
            run: runs,
            model: Number(value('pdbx_pdb_model_num') || 1),
            key: chain,
            id: value('auth_seq_id', 'label_seq_id') + ':' + value('pdbx_pdb_ins_code'),
            alt: value('label_alt_id', 'auth_alt_id'),
            point: required.map((k) => number(value(k))),
          }
        }
        row.length = 0
      }
      check(!row.length, 'An atom record in this CIF file is incomplete.')
    }
  }
  function parse(source, model) {
    check(
      typeof source === 'string' && source.trim() && source.length <= limit && !source.includes('\0'),
      'Choose a PDB or mmCIF text file up to 24 MB.',
    )
    if (model != null) integer(model, 1, 100000)
    source = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
    const mmcif = /^\s*_atom_site\./im.test(source)
    const byKey = new Map(),
      models = new Set(),
      seen = new Set()
    const available = mmcif ? cif(source) : records(source)
    let total = 0
    for (const row of available) {
      if (
        !Number.isInteger(row.model) ||
        row.model < 1 ||
        row.model > 100000 ||
        !row.point.every((v) => Number.isFinite(v) && Math.abs(v) < 1e6) ||
        !['', 'A', '1'].includes(row.alt)
      )
        continue
      models.add(row.model)
      model ??= row.model
      if (row.model !== model) continue
      const label = key(row.key) ? row.key : row.key.replace(/[^a-zA-Z0-9._:+-]/g, '_').slice(0, 24) || '_'
      const id = JSON.stringify([row.run, row.key, row.id])
      if (seen.has(id)) continue
      seen.add(id)
      const c = byKey.get(label) || { key: label, points: [], breaks: [] }
      const prev = c.points.at(-1),
        q = row.point
      if (prev && (c.run !== row.run || Math.hypot(...q.map((v, j) => v - prev[j])) > 5))
        c.breaks.push(c.points.length)
      c.points.push(q)
      c.run = row.run
      byKey.set(label, c)
      check(
        ++total <= 160000 && byKey.size <= 4096,
        'Choose a smaller file or export a selection from the source viewer.',
      )
    }
    check(
      total >= 2,
      models.size
        ? 'No trace in this model. Choose another model.'
        : 'No continuous Cα drawing found. Choose a PDB or mmCIF file with connected positions.',
    )
    return {
      model,
      models: [...models],
      format: mmcif ? 'mmCIF' : 'PDB',
      chains: [...byKey.values()].map(({ key, points, breaks }) => ({ key, points, breaks })),
      count: total,
    }
  }
  function sketch(parsed, selection) {
    let ids = null
    if (selection != null) {
      check(
        Array.isArray(selection) &&
          selection.length > 0 &&
          selection.length <= maxChains &&
          selection.every(key),
        'Choose 1 to 256 chains.',
      )
      ids = new Set(selection)
    }
    const chains = parsed.chains.filter((c) => !ids || ids.has(c.key))
    if (ids) check(chains.length === ids.size, 'A chosen chain is missing from this model.')
    const n = chains.reduce((n, c) => n + c.points.length, 0)
    check(
      n > 1 && n <= maxSites && chains.length <= maxChains,
      'Choose up to 6,500 positions and 256 chains for one icon.',
    )
    const points = chains.flatMap((v) => v.points)
    const box = [0, 1, 2].map((j) => {
      const v = points.map((p) => p[j]),
        lo = Math.min(...v),
        hi = Math.max(...v)
      return [(lo + hi) / 2, hi - lo]
    })
    const scale = 2046 / Math.max(0.00001, ...box.map(([m, r]) => r))
    return {
      model: parsed.model,
      chains: chains.map((v) => ({
        key: v.key,
        breaks: v.breaks.slice(),
        xyz: v.points.flatMap((q) => q.map((t, j) => Math.round((t - box[j][0]) * scale))),
      })),
    }
  }
  function validateDrawing(d) {
    check(Array.isArray(d?.chains) && d.chains.length > 0 && d.chains.length <= maxChains)
    const keys = new Set()
    let total = 0
    const chains = d.chains.map((c) => {
      check(key(c?.key) && !keys.has(c.key))
      keys.add(c.key)
      check(Array.isArray(c.xyz) && c.xyz.length % 3 === 0 && c.xyz.length > 0)
      const n = c.xyz.length / 3
      total += n
      check(total <= maxSites && Array.isArray(c.breaks) && c.breaks.length < n)
      const breaks = c.breaks.map((b, i) => integer(b, i ? c.breaks[i - 1] + 1 : 1, n - 1))
      return { key: c.key, breaks, xyz: c.xyz.map((v) => integer(v, -1023, 1023)) }
    })
    check(total >= 2)
    return { model: integer(d.model, 1, 100000), chains }
  }
  function style(raw = {}, d) {
    const settings = { ...design },
      keys = d ? new Set(d.chains.map((c) => c.key)) : null
    check(raw && typeof raw === 'object' && !Array.isArray(raw))
    const validKeys = new Set([...Object.keys(design), 'chains'])
    for (const [k, v] of Object.entries(raw)) {
      check(validKeys.has(k), 'Unknown illustration setting ' + k.slice(0, 40) + '.')
      if (k in choices && Object.hasOwn(choices, k)) {
        check(typeof v === 'string' && Object.hasOwn(choices[k], v), 'Choose an available ' + k + '.')
        settings[k] = v
      } else if (Object.hasOwn(ranges, k)) settings[k] = num(v, ...ranges[k])
      else if (k === 'chains') {
        check(Array.isArray(v) && v.length <= maxChains, 'Use a list of chain settings.')
        const seen = new Set()
        settings.chains = v.map((t) => {
          check(key(t?.key) && (!keys || keys.has(t.key)) && !seen.has(t.key), 'Check the chain labels.')
          seen.add(t.key)
          check(
            Object.keys(t).every((k) => ['key', 'color', 'hidden', 'size'].includes(k)),
            'Check the chain overrides.',
          )
          const out = { key: t.key }
          if (t.hidden != null) {
            check(typeof t.hidden === 'boolean')
            if (t.hidden) out.hidden = true
          }
          if (t.color != null) out.color = hex(t.color)
          if (t.size != null) out.size = num(t.size, 0.2, 3)
          return out
        })
      } else settings[k] = hex(v)
    }
    return settings
  }

  const byte = (n) => clip(Math.round(n), 0, 255).toString(16).padStart(2, '0')
  function mix(a, b, t) {
    return (
      '#' +
      [1, 3, 5]
        .map((i) => {
          const v = parseInt(a.slice(i, i + 2), 16),
            w = parseInt(b.slice(i, i + 2), 16)
          return byte(v + (w - v) * t)
        })
        .join('')
    )
  }
  const shade = (a, v) => mix(a, v < 0 ? '#142444' : '#ffffff', Math.abs(v))
  const tint = (list, n) => {
    const q = clip(n, 0, 1) * (list.length - 1)
    return mix(list[Math.floor(q)], list[Math.ceil(q)], q % 1)
  }
  function rotation(v) {
    const [a, b, c] = [v.yaw, v.pitch, v.roll].map((t) => (t * Math.PI) / 180)
    const [sa, sb, sc] = [a, b, c].map(Math.sin)
    const [ca, cb, cc] = [a, b, c].map(Math.cos)
    return (x, y, z) => {
      const u = x * ca - z * sa,
        w = x * sa + z * ca,
        t = w * sb - y * cb,
        h = w * cb + y * sb
      const scale = 1 / (1 - (v.perspective * h) / 4200)
      return [(u * cc - t * sc) * scale, (u * sc + t * cc) * scale, h]
    }
  }
  function project(drawing, raw = {}, retain = true) {
    const d = validateDrawing(drawing),
      v = style(raw, d)
    const rotate = rotation(v),
      palette = palettes[v.palette]
    const overrides = new Map((v.chains || []).map((t) => [t.key, t]))
    const lines = []
    const a = [Infinity, Infinity, Infinity],
      b = [-Infinity, -Infinity, -Infinity]
    const grow = (point) => {
      for (let i = 0; i < 3; i++) {
        a[i] = Math.min(a[i], point[i])
        b[i] = Math.max(b[i], point[i])
      }
    }
    for (const [index, c] of d.chains.entries()) {
      const opt = overrides.get(c.key) || {}
      if (opt.hidden) continue
      const points = []
      for (let i = 0; i < c.xyz.length; i += 3) points.push(rotate(c.xyz[i], c.xyz[i + 1], c.xyz[i + 2]))
      const breaks = new Set(c.breaks)
      for (let j = 1; j < points.length; j++) {
        if (breaks.has(j)) continue
        const p = points[j - 1],
          q = points[j],
          prev = breaks.has(j - 1) ? p : points[j - 2] || p,
          next = breaks.has(j + 1) ? q : points[j + 1] || q
        const left = p.map((t, i) => t + ((q[i] - prev[i]) * v.smooth) / 6)
        const right = q.map((t, i) => t - ((next[i] - p[i]) * v.smooth) / 6)
        const depth = (q[2] + p[2]) / 2
        const length = Math.hypot(...q.map((x, i) => x - p[i]))
        if (length < 0.00001) continue
        const k = clip(Math.hypot(q[0] - p[0], q[1] - p[1]) / length, 0, 1)
        const scale = (opt.size || 1) * (v.style === 'band' ? 0.4 + 0.95 * k * k : 1)
        ;[p, q, left, right].forEach(grow)
        lines.push({
          index,
          opt,
          scale,
          points: [p, left, right, q],
          depth,
          t: (j - 0.5) / (points.length - 1),
        })
      }
    }
    check(lines.length, 'No connected paths are visible. Choose another chain or model.')
    const xy = Math.max(1, b[0] - a[0], b[1] - a[1])
    const nominal = clip(100 / Math.sqrt(lines.length), 3, 9)
    const thickness = { trace: 0.55, tube: 1, band: 1.35, beads: 1, cloud: 2.5, silhouette: 2.5 }[v.style]
    const width = round(clip(nominal * v.size * thickness, 0.15, 15))
    const details = lines.map((s) => round(clip(s.scale * width, 0.12, 32)))
    const maximum = Math.max(...details)
    const extent = maximum * ((v.style === 'beads' ? 0.84 : 0.5) + v.edge * 0.5) + 1.4
    const mag = ((256 - 2 * extent) * v.fit) / xy
    const map = (point) => [0, 1].map((i) => round(128 + (point[i] - (a[i] + b[i]) / 2) * mag))
    const segments = [],
      widths = []
    for (const g of lines) {
      const f = (g.depth - a[2]) / Math.max(1, b[2] - a[2])
      let color =
        g.opt.color ||
        (v.mode === 'one'
          ? v.base
          : v.mode === 'chain'
            ? palette[g.index % palette.length]
            : tint(palette, v.mode === 'length' ? g.t : f))
      if (v.style !== 'silhouette' && v.depth > 0) color = shade(color, (f - 0.5) * v.depth * 1.35)
      g.paint = color
      g.width = round(clip(g.scale * width, 0.12, 32))
    }
    lines.sort((u, v) => u.depth - v.depth)
    for (const g of lines) {
      segments.push([g.paint, ...g.points.flatMap(map)])
      widths.push(g.width)
    }
    return {
      width,
      segments,
      illustration: { style: v.style, ink: v.ink, light: v.light, edge: v.edge, widths },
      ...(retain ? { drawing: d, view: v } : {}),
    }
  }
  function extras(trace) {
    const t = trace.illustration
    if (!t) return {}
    const { style: look, ink, light, edge, widths } = t
    check(typeof look === 'string' && Object.hasOwn(styles, look))
    check(Array.isArray(widths) && widths.length === trace.segments.length)
    const result = {
      illustration: {
        style: look,
        ink: hex(ink),
        light: num(light, 0, 1),
        edge: num(edge, 0, 1),
        widths: widths.map((v) => num(v, 0.1, 32)),
      },
    }
    if (trace.drawing) {
      result.drawing = validateDrawing(trace.drawing)
      result.view = style(trace.view, result.drawing)
    }
    return result
  }
  // Outline pass runs behind the drawing, so every path can be styled
  // independently without seams at the ends of its cubic pieces.
  function markup(trace) {
    const { style: look, ink, light, edge, widths } = trace.illustration
    const beads = look === 'beads',
      shiny = ['tube', 'band', 'cloud'].includes(look)
    const stroke = (color, w, d, move = '') =>
      '<path stroke="' + color + '" stroke-width="' + round(w) + '" d="' + d + '"' + move + '/>'
    const ball = (color, w, x, y) =>
      '<circle cx="' + x + '" cy="' + y + '" r="' + round(w) + '" fill="' + color + '"/>'
    let rim = '',
      body = ''
    // Put the glint across the join after both neighboring pieces are
    // painted. Otherwise round end caps break the highlight into dots.
    const joins = new Map()
    const highlights = []
    if (shiny && light > 0) {
      for (const [i, s] of trace.segments.entries()) {
        joins.set(s[1] + ',' + s[2], i)
        joins.set(s[7] + ',' + s[8], i)
      }
    }
    for (const [i, s] of trace.segments.entries()) {
      const [color, x, y, ...p] = s
      const d = 'M' + x + ' ' + y + 'C' + p.join(' '),
        w = widths[i]
      if (edge > 0) rim += stroke(ink, (beads ? 0.38 : 1) * w + w * edge, d)
      if (beads) {
        body += stroke(shade(color, -0.35), w * 0.38, d)
        for (const [u, v] of [[x, y], p.slice(4)]) {
          if (edge > 0) body += ball(ink, w * (0.84 + edge * 0.5), u, v)
          body += ball(color, w * 0.84, u, v)
          if (light > 0)
            body += ball(shade(color, light * 0.93), w * 0.35, round(u - 0.21 * w), round(v - 0.27 * w))
        }
      } else {
        body += stroke(color, w, d)
        if (shiny && light > 0) {
          let after = i
          const endpoints = [
            [x, y],
            [p[4], p[5]],
          ]
          for (const [u, v] of endpoints) {
            let j = joins.get(u + ',' + v)
            for (let step = 0; j > i && step < 4; step++) {
              after = Math.max(after, j)
              const neighbor = trace.segments[j]
              const end = neighbor[1] === u && neighbor[2] === v ? 7 : 1
              if (Math.hypot(neighbor[end] - u, neighbor[end + 1] - v) > w * 0.6) break
              const next = joins.get(neighbor[end] + ',' + neighbor[end + 1])
              if (next <= j) break
              j = next
            }
          }
          highlights[after] =
            (highlights[after] || '') +
            stroke(
              shade(color, light * 0.76),
              w * (look === 'band' ? 0.38 : 0.47),
              d,
              ' transform="translate(' + round(-w * 0.1) + ' ' + round(-w * 0.16) + ')"',
            )
          body += highlights[i] || ''
        }
      }
    }
    return (
      '<g fill="none" stroke="none" stroke-linecap="round" stroke-linejoin="round">' + rim + body + '</g>'
    )
  }
  function leaflet(t) {
    if (!t?.drawing)
      return { editable: false, segments: t.segments.length, style: t.illustration?.style || 'trace' }
    const chains = t.drawing.chains.map((c) => ({
      key: c.key,
      positions: c.xyz.length / 3,
      paths: c.breaks.length + 1,
    }))
    return { editable: true, segments: t.segments.length, model: t.drawing.model, chains, values: t.view }
  }
  function preview(text, model) {
    const d = parse(text, model)
    return {
      format: d.format,
      model: d.model,
      models: d.models.slice(0, 100),
      modelCount: d.models.length,
      positions: d.count,
      chains: d.chains.map((c) => ({ key: c.key, positions: c.points.length, paths: c.breaks.length + 1 })),
    }
  }
  function fixed(trace) {
    const { drawing, view, ...out } = trace
    return out
  }
  function guide() {
    return {
      styles,
      modes,
      palettes,
      defaults: design,
      ranges,
      maxSites,
      maxChains,
      usage:
        'Use edit_figure with op protein. Supply text (PDB or mmCIF) or an RCSB code, and optionally model and a list of chain keys in include. It draws schematic Cα paths only. Set retain false for fixed projected paths. The editable version keeps a normalized 3D illustration of the selected chains, including hidden ones. No source file, residue labels or session is retained.',
      editing:
        'Select one editable illustration. Use action update with values, or action fix to discard the 3D drawing. values.chains replaces chain overrides with a list of {key,color?,size?,hidden?}. Position, rotation, scaling and cropping of the layer remain independent. Reprojection resets per-path paint overrides only when resetParts is true. Use inspect_protein for the chain list and view settings.',
      examples: [
        {
          op: 'protein',
          options: {
            action: 'update',
            values: {
              style: 'tube',
              mode: 'chain',
              yaw: 25,
              pitch: -15,
              chains: [{ key: 'A', color: '#385FA2', size: 1.3 }],
            },
          },
        },
        { op: 'protein', options: { action: 'fix' } },
      ],
    }
  }
  async function download(code) {
    check(validCode(code), 'Enter a four-character PDB code or an extended PDB ID.')
    const res = await fetch('https://files.rcsb.org/download/' + code.toLowerCase() + '.cif', {
      signal: AbortSignal.timeout(24000),
      redirect: 'error',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
    check(res.ok && res.body, 'No mmCIF file was found. Check the code or choose a local file.')
    const sizeMessage = 'Choose a file up to 24 MB.'
    check(Number(res.headers.get('content-length') || 0) <= limit, sizeMessage)
    const decoder = new TextDecoder(),
      reader = res.body.getReader()
    let text = '',
      n = 0
    try {
      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        n += value.length
        check(n <= limit, sizeMessage)
        text += decoder.decode(value, { stream: true })
      }
      return text + decoder.decode()
    } finally {
      await reader.cancel().catch(() => {})
    }
  }
  return {
    parse,
    sketch,
    project,
    style,
    extras,
    markup,
    leaflet,
    preview,
    fixed,
    guide,
    download,
    validCode,
    limit,
    styles,
    modes,
    palettes,
    design,
    maxSites,
    maxChains,
  }
})()
