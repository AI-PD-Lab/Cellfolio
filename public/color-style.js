// Color remapping records only literal sRGB replacements on stock artwork.
// Paths, IDs, gradient references, alpha, existing part edits and originals stay intact.
const ColorStyle = (() => {
  const C = ColorBook
  const ok = (v, m) => {
    if (!v) throw Error(m)
  }
  const source = (o) => o.key && !o.ribbon && !o.duplex
  const within = (o, hidden = false) => !o.locked && (hidden || !o.hidden)
  function validate(v) {
    ok(
      v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length <= 4096,
      'Use at most 4,096 literal color replacements per icon.',
    )
    const result = {}
    for (const [from, to] of Object.entries(v)) {
      ok(C.valid(from) && C.valid(to), 'Only six-digit RGB colors can replace icon paints.')
      if (from.toUpperCase() !== to.toUpperCase()) result[from.toUpperCase()] = to.toUpperCase()
    }
    return result
  }
  const keywords = {
    black: '#000000',
    white: '#ffffff',
    red: '#ff0000',
    green: '#008000',
    blue: '#0000ff',
    gray: '#808080',
    grey: '#808080',
    yellow: '#ffff00',
    cyan: '#00ffff',
    magenta: '#ff00ff',
    aqua: '#00ffff',
    silver: '#c0c0c0',
    maroon: '#800000',
    navy: '#000080',
    olive: '#808000',
  }
  function sourcePaints(svg, map = {}, visit) {
    return svg.replace(
      /((?:^|[\s;{"'])(?:fill|stroke|color|stop-color|flood-color)\s*(?:=\s*['"]\s*|:\s*))(#[\da-f]{3,8}\b|rgba?\([^)]{1,84}\)|[a-z]{3,15}\b)(?=[\s!;}<"']|$)/gi,
      (all, prefix, value) => {
        const v = value.toLowerCase()
        let color,
          alpha = ''
        if (/^#(?:[a-f\d]{3}|[a-f\d]{4}|[a-f\d]{6}|[a-f\d]{8})$/.test(v)) {
          let full = v.slice(1)
          if (full.length < 5) full = [...full].map((x) => x + x).join('')
          color = '#' + full.slice(0, 6)
          alpha = full.slice(6)
        } else if (v.startsWith('rgb')) {
          const vals = v
            .slice(v.indexOf('(') + 1, -1)
            .trim()
            .split(/[\s,\/]+/)
          if (![3, 4].includes(vals.length) || vals.some((t) => !/^(\d*\.?\d+)%?$/.test(t))) return all
          const norm = vals.map((t, i) => parseFloat(t) / (t.endsWith('%') ? 100 : i < 3 ? 255 : 1))
          if (!norm.every(Number.isFinite)) return all
          color = C.encode(norm.slice(0, 3))
          if (norm.length === 4) alpha = C.encode([norm[3], 0, 0]).slice(1, 3)
        } else if (Object.hasOwn(keywords, v)) color = keywords[v]
        else return all
        color = color.toUpperCase()
        visit?.(map[color] || color, color)
        return map[color] ? prefix + map[color] + alpha : all
      },
    )
  }
  function literalList(svg) {
    const swatches = new Map()
    sourcePaints(svg, {}, (c) => swatches.set(c, (swatches.get(c) || 0) + 1))
    return [...swatches]
  }
  const resolveTone = (s, i) => {
    const mono = s.theme === 'mono'
    const colors = ScienceData.paints[s.palette || (mono ? 'slate' : 'orchard')]
    const color = colors[i % colors.length]
    if (s.theme !== 'dark') return color
    const ink = C.bytes(s.ink || '#F0F3FE')
    return C.encode(C.bytes(color).map((v, j) => (0.73 * v + 0.27 * ink[j]) / 255))
  }
  const graphIds = (c) => [
    ...new Set(
      (c.plot?.series || [])
        .filter((s) => !['link', 'rowTree', 'colTree', 'heat'].includes(s.shape))
        .map((s) => s.paint)
        .filter((i) => Number.isInteger(i) && i >= 0 && i < 384),
    ),
  ]
  function chartTone(c, i, v) {
    const s = c.style
    s.tones ??= []
    while (s.tones.length <= i) s.tones.push({})
    s.tones[i] = { ...s.tones[i], color: v }
  }
  // The same enumeration is used for preview, statistics and actual edits.
  function each(o, visit) {
    for (const [t, k] of FigureLinks.paints(o))
      visit(t[k], (v) => {
        t[k] = v
      })
    function record(t, keys) {
      if (t)
        for (const k of keys)
          if (C.valid(t[k]))
            visit(t[k], (v) => {
              t[k] = v
            })
    }
    record(o.scaleBar, ['color', 'background', 'textColor'])
    record(o.vector, ['ink'])
    for (const v of o.vector?.layers || []) if (Array.isArray(v)) record(v, [0])
    if (o.duplex?.bases) record(o.duplex.bases, Object.keys(o.duplex.bases))
    if (o.diagram) {
      const s = o.diagram
      record(s, ['ink', 'paper', 'line'])
      const pal = Diagrams.palettes[s.palette]
      s.steps.forEach((v, i) =>
        visit(v.color || pal[i % pal.length], (c) => {
          v.color = c
        }),
      )
      for (const row of s.links || []) record(row, ['color'])
    }
    if (o.chart?.type === 'scientific') {
      const c = o.chart,
        s = c.style
      record(s, [
        'facetFill',
        'facetInk',
        'testColor',
        'valueColor',
        'rightColor',
        'leftColor',
        'lineColor',
        'low',
        'high',
        'middle',
      ])
      for (const row of [
        ...(s.references || []),
        ...(s.annotations || []),
        ...(s.bands || []),
        ...(s.callouts || []),
      ])
        record(row, ['color', 'background', 'stroke'])
      for (const id of graphIds(c))
        visit(s.tones?.[id]?.color || resolveTone(s, id), (v) => chartTone(c, id, v))
    }
  }
  function scope(d, selected, { scope = selected.length ? 'selection' : 'board' } = {}) {
    ok(['selection', 'board', 'project'].includes(scope), 'Choose selection, board or project.')
    ok(scope !== 'selection' || selected.length, 'Select the layers to recolor.')
    return scope === 'selection' ? selected : scope === 'project' ? Artboards.items(d) : d.things
  }
  function inspect(items, provider, includeHidden = false) {
    const palette = new Map(),
      assets = new Map()
    let locked = 0,
      hidden = 0,
      linked = 0
    for (const o of items) {
      if (o.locked) locked++
      if (o.hidden) hidden++
      if (!within(o, includeHidden)) continue
      if (o.symbol || o.inks || o.field || o.typeset?.paragraphStyle) linked++
      const record = (color, count = 1, key) => {
        color = color.toUpperCase()
        if (!palette.has(color))
          palette.set(color, { color, count: 0, keys: new Set(), layers: new Set(), kinds: new Set() })
        const r = palette.get(color)
        r.layers.add(o.id)
        r.kinds.add(o.kind)
        if (key) r.keys.add(key)
        r.count += count
      }
      each(o, (v) => record(v))
      if (source(o) && provider) {
        const ref = o.illustration ? o : o.key
        if (!assets.has(ref))
          assets.set(
            ref,
            literalList(o.illustration ? BioDesign.source(o.key, o.illustration) : provider(o.key)),
          )
        for (const [v, count] of assets.get(ref)) record(o.inkMap?.[v] || v, count, o.key)
      }
    }
    const colors = [...palette.values()].map(({ color, count, keys, layers, kinds }) => ({
      color,
      count,
      keys: [...keys],
      layers: layers.size,
      kinds: [...kinds],
    }))
    colors.sort((a, b) => b.layers - a.layers || b.count - a.count || a.color.localeCompare(b.color))
    return { colors, total: colors.length, inspected: items.length, locked, hidden, linked }
  }
  function swaps(mappings) {
    ok(
      Array.isArray(mappings) && mappings.length > 0 && mappings.length <= 512,
      'Choose 1–512 colors to replace.',
    )
    const map = new Map()
    for (const m of mappings) {
      const from = C.hex(m?.from),
        to = C.hex(m?.to)
      ok(!map.has(from), 'Each source color needs one destination.')
      const keys = m.keys
      ok(
        keys == null ||
          (Array.isArray(keys) &&
            keys.length <= 7000 &&
            keys.every((k) => typeof k === 'string' && k.length <= 100)),
        'Provide library keys from the color inspection.',
      )
      map.set(from, { to, keys: keys ? new Set(keys) : null })
    }
    return map
  }
  function remap(o, map, icons = true, originals) {
    each(o, (v, set) => {
      const row = map.get(v.toUpperCase())
      if (row) set(row.to)
    })
    if (source(o) && icons) {
      const result = {}
      const previous = o.inkMap || {}
      // Look up each old color once. Swaps and cycles are simultaneous.
      for (const original of originals || new Set([...Object.keys(previous), ...map.keys()])) {
        const current = previous[original] || original
        const entry = map.get(current)
        const next = entry && (!entry.keys || entry.keys.has(o.key)) ? entry.to : current
        if (next !== original) result[original] = next
      }
      if (Object.keys(result).length) o.inkMap = validate(result)
      else delete o.inkMap
    }
  }
  function edit(d, a, selected, provider) {
    for (const key of ['includeHidden', 'icons', 'duplicates'])
      if (a[key] != null) ok(typeof a[key] === 'boolean', 'Choose whether to use ' + key + '.')
    if (a.action === 'save') {
      const list = C.palette(a.colors)
      const before = d.swatches || []
      const present = new Set(before.map((v) => v.color.toUpperCase()))
      const rows = list.filter((v) => {
        if (!a.duplicates && present.has(v.color)) return false
        present.add(v.color)
        return true
      })
      ok(before.length + rows.length <= 256, 'Keep at most 256 global colors per project.')
      d.swatches = [...before, ...rows.map((v) => ({ id: crypto.randomUUID(), ...v }))]
      return selected
    }
    const targets = scope(d, selected, a).filter((o) => within(o, a.includeHidden))
    ok(targets.length, 'Choose unlocked layers in the requested scope.')
    if (a.action === 'map') {
      const map = swaps(a.mappings)
      ok(targets.length * map.size < 1000000, 'Choose fewer colors or target a smaller group of layers.')
      const cache = new Map()
      for (const o of targets) {
        const ref = o.illustration ? o : o.key
        if (a.icons !== false && source(o) && provider && !cache.has(ref)) {
          const svg = o.illustration ? BioDesign.source(o.key, o.illustration) : provider(o.key)
          cache.set(ref, svg ? literalList(svg).map(([v]) => v) : undefined)
        }
        remap(o, map, a.icons !== false, cache.get(ref))
      }
    } else if (a.action === 'resetIcons') {
      for (const o of targets) delete o.inkMap
    } else if (a.action === 'apply') {
      const colors = C.palette(a.colors).map((v) => v.color)
      const key = a.target ?? 'color'
      ok(
        ['color', 'stroke', 'end', 'graph', 'diagram'].includes(key),
        'Choose fill, stroke, gradient end, graph or diagram colors.',
      )
      let n = 0
      for (const o of targets) {
        const next = () => colors[n++ % colors.length]
        if (key === 'graph') {
          if (o.chart?.type === 'scientific')
            for (const i of graphIds(o.chart)) chartTone(o.chart, i, next())
        } else if (key === 'diagram') {
          for (const node of o.diagram?.steps || []) node.color = next()
        } else if (key === 'end') {
          if (o.gradient) o.gradient.end = next()
        } else if (key === 'stroke') {
          if (Appearance.shape(o)) {
            o.stroke = next()
            o.weight ||= 2
          }
        } else if (C.valid(o.color)) {
          o.color = next()
          if (o.gradient) o.gradient.fill = o.color
          delete o.noFill
        }
      }
      ok(n > 0, 'Choose artwork that uses this paint. For source icon colors use Replace colors.')
    } else throw Error('Choose a palette action.')
    return selected
  }
  function guide() {
    return {
      actions: ['map', 'save', 'apply', 'resetIcons'],
      scope: ['selection', 'board', 'project'],
      targets: ['color', 'stroke', 'end', 'graph', 'diagram'],
      guide:
        'Use inspect_colors for the explicit paints and original icon colors. Map is simultaneous. Use keys on each mapping to limit stock icon edits or icons:false to skip originals. Original alpha and later part overrides are preserved. Save imports named global colors, skipping duplicate RGB values unless duplicates:true. Apply cycles colors over editable paints in layer order. Hidden and locked layers are skipped unless includeHidden allows hidden layers. Changing a linked color directly unlinks that binding. Symbols can propagate changes.',
      example: {
        action: 'map',
        scope: 'selection',
        mappings: [{ from: '#228C9F', to: '#56388A', keys: ['tc'] }],
      },
    }
  }
  return { validate, sourcePaints, literalList, scope, each, inspect, swaps, remap, edit, guide }
})()
