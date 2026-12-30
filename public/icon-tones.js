// Palette families for library artwork. Work from original literal paints so
// independent adjustments remain reversible even if two colors become identical.
const IconTones = (() => {
  const C = ColorBook
  const check = (test, why) => {
    if (!test) throw Error(why)
  }
  const themes = {
    lagoon: ['Lagoon', '#8AD2D1', '#6871BA', '#EA9769', '#779A70', '#C65977'],
    indigo: ['Indigo', '#A8B9F0', '#795AAB', '#3B9FBA', '#E29572', '#B95781'],
    orchid: ['Orchid', '#D7AFE4', '#864C86', '#5E7EBB', '#CB804B', '#559A96'],
    ember: ['Ember', '#FFD39F', '#CD6353', '#845380', '#6687B3', '#8EAC6C'],
    marine: ['Marine', '#8CC6E7', '#436AA0', '#44ADA3', '#D39D53', '#B95F69'],
    spruce: ['Spruce', '#99CEB3', '#377B77', '#C6A755', '#826696', '#CE765E'],
    plum: ['Plum', '#EDB5C9', '#813F69', '#728EBA', '#6477A6', '#4B9385'],
    mineral: ['Mineral', '#CBD3DF', '#647489', '#91ABA2', '#A68395', '#B79868'],
    clay: ['Clay', '#ECC2AA', '#A16160', '#6B9E97', '#475671', '#C59A56'],
    paper: ['Graphite', '#C9C9C9', '#858585', '#656565', '#A1A1A1', '#424242'],
    contrast: ['Contrast', '#70C1F1', '#E17B30', '#26916B', '#B1588F', '#635AB9'],
    dusk: ['Dusk', '#C5BFE9', '#535DA2', '#DD8EA4', '#48A3A6', '#EAC06F'],
  }
  const presets = Object.entries(themes).map(([id, [name, ...colors]]) => ({ id, name, colors }))
  const neutral = (c) => c < 0.008
  const hueName = (h) =>
    [
      'Pink',
      'Red',
      'Orange',
      'Amber',
      'Yellow',
      'Lime',
      'Green',
      'Mint',
      'Teal',
      'Cyan',
      'Sky',
      'Blue',
      'Indigo',
      'Violet',
      'Purple',
      'Magenta',
      'Rose',
    ][
      [12, 40, 59, 80, 106, 131, 157, 175, 197, 219, 244, 266, 281, 300, 318, 339, 360].findIndex(
        (x) => h <= x,
      )
    ]
  const separation = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b))
  const labels = {
    b357: {
      labels: [
        'Cytoplasm fill',
        'Nuclear fill',
        'Cell highlight',
        'Cell shadow',
        'Nuclear shadow',
        'Nuclear highlight',
        'Nuclear rim',
        'Cell rim',
        'Cell outline',
        'Nuclear outline',
        'Glint',
      ],
      groups: [
        ['Cytoplasm', 0, 2, 3, 7, 8],
        ['Nucleus', 1, 4, 5, 6, 9, 10],
      ],
      roles: { '#ABD4EB': 'Cytoplasm', '#CCA6BD': 'Nucleus', '#585759': 'Outlines', '#FFFFFF': 'Glint' },
    },
  }
  function structure(key, total) {
    const info = Object.hasOwn(labels, key) ? labels[key] : null
    if (!info || total !== info.labels.length) return null
    return {
      names: info.labels.slice(),
      groups: info.groups.map(([label, ...members]) => ({ label, members, depth: 0 })),
    }
  }
  function model(svg, key) {
    const pairs = ColorStyle.literalList(svg)
    const total = pairs.length
    if (total > 4096)
      return {
        total,
        families: [],
        reason: 'This drawing uses more than 4,096 colors. Choose individual layers to edit them.',
      }
    const roles = Object.hasOwn(labels, key) ? labels[key].roles : {}
    const items = pairs.map(([color, count], i) => {
      const [l, c, h] = C.lch(color)
      return { color, count, i, l, c, h }
    })
    // Give chromatic colors first choice of cluster, then bring in pale shades
    // using circular hue distance. Separate neutral ink, gray and white.
    const groups = []
    for (const entry of items.slice().sort((a, b) => b.c - a.c)) {
      const { l, c, h } = entry
      const type = neutral(c) ? (l > 0.925 ? 'Highlights' : l < 0.55 ? 'Ink' : 'Grays') : ''
      const distance = (f) => separation(f.h, h)
      let family = groups
        .filter((f) => f.type === type && (type || distance(f) < (c < 0.03 ? 34 : 27)))
        .sort((a, b) => distance(a) - distance(b))[0]
      if (!family) {
        family = { type, h, list: [] }
        groups.push(family)
      }
      family.list.push(entry)
    }
    const names = {}
    const families = groups
      .map(({ type, list }) => {
        list.sort((a, b) => a.i - b.i)
        const i = list[0].i
        const candidate =
          list.find((t) => roles[t.color]) ||
          list
            .filter((v) => v.c >= 0.025 && v.l >= 0.24 && v.l <= 0.9)
            .sort((a, b) => b.count - a.count)[0] ||
          list.slice().sort((a, b) => b.count - a.count)[0]
        const title = roles[candidate.color] || type || hueName(candidate.h)
        const values = list
          .slice()
          .sort((a, b) => b.l - a.l)
          .map((t) => t.color)
        const uses = list.reduce((n, t) => n + t.count, 0)
        return { i, title, anchor: candidate.color, neutral: !!type, colors: values, uses }
      })
      .sort((a, b) => Number(a.neutral) - Number(b.neutral) || a.i - b.i)
    for (const f of families) {
      delete f.i
      const k = (names[f.title] = (names[f.title] || 0) + 1)
      if (k > 1) f.title += ' ' + k
    }
    return { total, families }
  }
  function inspect(svg, item) {
    const m = model(svg, item.key)
    return {
      ...m,
      families: m.families.map((f) => {
        const colors =
          f.colors.length > 96
            ? [f.anchor, ...f.colors.filter((v) => v !== f.anchor).slice(0, 95)]
            : f.colors
        return {
          ...f,
          colors,
          count: f.colors.length,
          ...(colors.length < f.colors.length ? { sampled: true } : {}),
          current: colors.map((color) => item.inkMap?.[color] || color),
        }
      }),
      locked: locked(item.parts),
      operation: 'iconColors',
    }
  }
  function tone(base, color, target, depth) {
    if (depth === 0 || color === base) return target
    if (base === target && depth === 100) return color
    const [l0, c0, h0] = C.lch(base)
    const [l, c, h] = C.lch(color)
    const [lt, ct, ht] = C.lch(target)
    // Scale each half of the source ramp into the available headroom.
    // Preserve the pivot exactly. Avoid highlights turning neon near white.
    const up = l >= l0
    const delta = up ? (l - l0) / Math.max(1e-8, 1 - l0) : (l - l0) / Math.max(1e-8, l0)
    const fraction = (delta * depth) / 100
    const light = lt + fraction * (up ? 1 - lt : lt)
    const chroma = ct * Math.max(0.05, 1 + ((c / Math.max(0.018, c0) - 1) * depth) / 100)
    const dh = ((h - h0 + 540) % 360) - 180
    return C.fromLch(
      light,
      neutral(c0) ? ct * (1 - Math.min(1, Math.abs(fraction))) : Math.min(chroma, 0.44),
      ht + (neutral(c0) ? 0 : (dh * depth) / 100),
    )
  }
  const locked = (parts) => Object.values(parts || {}).some((p) => p?.locked)
  function change(m, map, a) {
    const {
      action = 'theme',
      anchor,
      colors,
      preset,
      to,
      depth = 100,
      strength = 100,
      includeNeutrals = false,
      offset = 0,
    } = a
    check(['theme', 'family', 'swatch', 'reset'].includes(action), 'Choose theme, family, swatch or reset.')
    const result = { ...map }
    if (action === 'reset' && anchor == null) return {}
    check(m.total && m.families.length, m.reason || 'This drawing has no source colors.')
    check(
      Number.isFinite(depth) &&
        depth >= 0 &&
        depth <= 180 &&
        Number.isFinite(strength) &&
        strength >= 0 &&
        strength <= 100,
      'Use a shade range of 0–180% and a strength of 0–100%.',
    )
    const paint = (f, color, single = false) => {
      for (const src of single ? [C.hex(anchor)] : f.colors) {
        const next = action === 'reset' ? src : single ? color : tone(f.anchor, src, color, depth)
        const dest = strength === 100 ? next : strength === 0 ? src : C.mix(src, next, strength / 100)
        if (dest === src) delete result[src]
        else result[src] = dest
      }
    }
    if (action === 'theme') {
      check((preset == null) !== (colors == null), 'Choose either a theme or a list of colors.')
      const list = preset == null ? colors : presets.find((p) => p.id === preset)?.colors
      check(
        Array.isArray(list) && list.length >= 1 && list.length <= 256,
        'Choose an available theme or 1–256 colors.',
      )
      check(
        Number.isInteger(offset) && Math.abs(offset) <= 10000 && typeof includeNeutrals === 'boolean',
        'Check palette offset and neutral colors.',
      )
      const chunks = list.map(C.hex)
      const use = m.families.filter((f) => includeNeutrals || !f.neutral)
      check(use.length, 'Include neutral colors to recolor this drawing.')
      use.forEach((f, j) =>
        paint(f, chunks[(((j + offset) % chunks.length) + chunks.length) % chunks.length]),
      )
    } else {
      const v = C.hex(anchor)
      const f = m.families.find((t) => t.colors.includes(v))
      check(f, 'Choose an original paint from inspect_artwork.')
      paint(f, action === 'reset' ? v : C.hex(to), action === 'swatch')
    }
    return ColorStyle.validate(result)
  }
  function edit(items, a, source) {
    check(items.length > 0 && items.length <= 250, 'Choose 1–250 library icons or icon brushes.')
    const memo = new Map()
    const result = items.map((o) => {
      check(!o.locked && !locked(o.parts), 'Unlock the icon and its parts before changing its base colors.')
      check(o.key && !o.duplex && !o.ribbon, 'Choose a library icon or an icon brush.')
      const ref = o.illustration ? o : o.key
      if (!memo.has(ref)) {
        const raw = o.illustration ? BioDesign.source(o.key, o.illustration) : source?.(o.key)
        check(raw, 'Load this icon before changing its base colors.')
        memo.set(ref, model(raw, o.key))
      }
      return change(memo.get(ref), o.inkMap, a)
    })
    items.forEach((o, j) => {
      if (Object.keys(result[j]).length) o.inkMap = result[j]
      else delete o.inkMap
    })
    return items
  }
  function guide() {
    return {
      presets,
      actions: {
        theme:
          'Apply preset or colors (1–256 hex colors). Offset cycles the palette. Neutral inks and highlights are skipped unless includeNeutrals is true.',
        family:
          'Provide the original anchor from inspect_artwork.baseColors. Use the to field for the new hex color. Retains relative shadows and highlights.',
        swatch: 'Change one original hex color (anchor) to another (to).',
        reset: 'Restore all original colors or just the family containing anchor.',
      },
      guide:
        'For unlocked library icons and stamped brushes. Source paint changes retain gradients, transparency and explicit layer overrides. Use depth 0 for solid color, 100 for natural shading and up to 180 for strong contrast. Strength is a percent of the change from the original.',
      example: { action: 'family', anchor: '#CCA6BD', to: '#7968C9', depth: 90 },
    }
  }
  return { presets, structure, model, inspect, locked, change, edit, guide }
})()
