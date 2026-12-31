// Placed repeats are a compact recipe. The browser, vector export, MCP
// inspection and releasing a pattern into individual layers share this plan.
const BrushPattern = (() => {
  function check(v, msg = 'Check the pattern settings.') {
    if (!v) throw Error(msg)
  }
  function number(v, l, r) {
    check(Number.isFinite(v) && v >= l && v <= r, 'Use a value between ' + l + ' and ' + r + '.')
    return v
  }
  function placements(list) {
    check(Array.isArray(list) && list.length > 0 && list.length <= 241, 'Keep one to 241 repeats.')
    return list.map((m) => {
      normal(m, ['at', 'scale', 'side', 'turn', 'flip', 'variant'])
      check(Number.isInteger(m.variant ?? 0) && typeof (m.flip ?? false) === 'boolean')
      return {
        at: number(m.at, 0, 1),
        scale: number(m.scale ?? 1, 0.01, 6),
        side: number(m.side ?? 0, -5, 5),
        turn: number(m.turn ?? 0, -360, 360),
        flip: !!m.flip,
        variant: number(m.variant ?? 0, 0, 39),
      }
    })
  }
  const bounds = {
    count: [0, 240],
    phase: [-1, 1],
    shift: [-2, 2],
    scatter: [0, 2.5],
    turn: [0, 180],
    jitter: [0, 0.9],
    start: [0.1, 3],
    mid: [0.1, 3],
    end: [0.1, 3],
    seed: [0, 1000000],
  }
  const defaults = {
    count: 0,
    phase: 0,
    shift: 0,
    scatter: 0,
    turn: 0,
    jitter: 0,
    start: 1,
    mid: 1,
    end: 1,
    seed: 1,
    alternate: false,
    inside: false,
    order: 'together',
  }
  const kinds = ['icon', 'image', 'rect', 'ellipse', 'line', 'arrow', 'leader', 'path', 'text', 'equation']
  const choices = ['together', 'cycle', 'random']
  const geometry = () => createGeometry()
  const uuid = () => crypto.randomUUID()
  const extras = [
    'picture',
    'scaleBar',
    'pins',
    'tag',
    'folder',
    'folders',
    'group',
    'clipDrawing',
    'symbol',
    'data',
    'field',
    'sequence',
    'inset',
    'brush',
    'flow',
    'locked',
    'master',
    'plane',
    'textPin',
    'wrapRule',
    'wrap',
    'imageLab',
    'from',
    'to',
    'inks',
    'heading',
    'hyperlink',
    'running',
    'runningAlign',
    'linePin',
    'signature',
    'typeStyle',
  ]
  const normal = (raw, allowed) => {
    check(
      raw &&
        typeof raw === 'object' &&
        !Array.isArray(raw) &&
        Object.keys(raw).every((k) => allowed.includes(k)),
      'Check the pattern option names.',
    )
    return raw
  }
  function settings(raw = {}) {
    const value = { ...defaults, ...normal(raw, Object.keys(defaults)) }
    for (const [k, [a, b]] of Object.entries(bounds)) number(value[k], a, b)
    check(
      Number.isInteger(value.count) && Number.isInteger(value.seed),
      'Use whole numbers for the repeat count and seed.',
    )
    check(
      typeof value.alternate === 'boolean' &&
        typeof value.inside === 'boolean' &&
        choices.includes(value.order),
    )
    return value
  }
  const supported = (o) =>
    !!o &&
    kinds.includes(o.kind) &&
    !o.hidden &&
    o.opacity !== 0 &&
    !o.motif &&
    !o.picture &&
    !o.route &&
    !o.clips?.length &&
    !o.maskLayer &&
    !o.plane &&
    !o.brush &&
    !o.flow
  const canRepeat = (items) => items.length > 0 && items.length <= 40 && items.every(supported)
  function clean(o) {
    const p = { ...o }
    for (const k of extras) delete p[k]
    return p
  }
  function checkSources(items) {
    check(
      Array.isArray(items) && canRepeat(items),
      'Choose 1–40 visible shapes, lines, icons, images, equations or independent text layers. Release frames, effects with masks and linked text first.',
    )
  }
  function validate(raw, validatePage) {
    normal(raw, ['name', 'things', 'w', 'h'])
    checkSources(raw.things)
    check(
      typeof raw.name === 'string' && raw.name.trim() && raw.name.length <= 100,
      'Name this brush in 100 characters or fewer.',
    )
    check(JSON.stringify(raw).length <= 8000000, 'Use less than 8 MB of artwork per pattern.')
    const w = number(raw.w, 0.001, 50000),
      h = number(raw.h, 0.001, 50000)
    const d = validatePage({ name: raw.name, w: 1000, h: 1000, things: raw.things.map(clean) })
    checkSources(d.things)
    return { name: raw.name, w, h, things: d.things }
  }
  function snapshot(items, name) {
    checkSources(items)
    const bg = geometry().box(items)
    const w = Math.max(bg.w, 1),
      h = Math.max(bg.h, 1)
    const title =
      name || (items.length === 1 ? items[0].layerName || items[0].iconName || 'My motif' : 'My pattern')
    check(
      typeof title === 'string' && title.trim() && title.length <= 100,
      'Name this pattern in 100 characters or fewer.',
    )
    const things = items.map((o) => ({
      ...clean(o),
      x: o.x - bg.x + (w - bg.w) / 2,
      y: o.y - bg.y + (h - bg.h) / 2,
    }))
    return { name: title, w, h, things: structuredClone(things) }
  }
  function variants(o, source) {
    const m = o.motif
    if (!m) return [{ w: source?.w || 1, h: source?.h || 1, x: 0, y: 0 }]
    if (!o.repeats || o.repeats.order === 'together' || m.things.length === 1)
      return [{ w: m.w, h: m.h, x: 0, y: 0, things: m.things }]
    return m.things.map((item) => {
      const b = geometry().bounds(item)
      return { ...b, w: Math.max(b.w, 1), h: Math.max(b.h, 1), things: [item] }
    })
  }
  function generate(o, count, total) {
    const r = o.repeats || defaults
    const n = r.count || count + (o.closed || r.inside ? 0 : 1)
    const steps = Math.max(1, o.closed || r.inside ? n : n - 1)
    let seed = r.seed >>> 0
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return seed / 4294967296
    }
    const jitter = () => random() * 2 - 1
    return Array.from({ length: n }, (_, i) => {
      let at = n === 1 && !o.closed ? 0.5 : (i + (r.inside ? 0.5 : 0) + r.phase) / steps
      at = o.closed ? ((at % 1) + 1) % 1 : Math.min(1, Math.max(0, at))
      if (!o.closed && n > 1 && r.phase)
        at = (i + (r.inside ? 0.5 : 0) + Math.max(0, r.phase)) / (steps + Math.abs(r.phase))
      const q = at * 2
      const taper = q < 1 ? r.start * (1 - q) + r.mid * q : r.mid * (2 - q) + r.end * (q - 1)
      const variant = r.order === 'random' ? Math.floor(random() * total) : i % total
      return {
        at,
        scale: Math.max(0.01, taper * (1 + jitter() * r.jitter)),
        turn: jitter() * r.turn * (o.reflectedAngles ? -1 : 1),
        side: r.shift + jitter() * r.scatter,
        flip: !!(r.alternate && i % 2),
        variant,
      }
    })
  }
  function plan(o, source, g = BioBrush.spine(o)) {
    const { samples, length, closed } = g,
      unit = o.unit || 32,
      choices = variants(o, source),
      ratio = Math.max(...choices.map((c) => c.w / c.h))
    const w = unit * Math.min(1, ratio),
      h = unit * Math.min(1, 1 / ratio)
    const count = Math.max(
      closed ? 3 : 1,
      Math.min(240, Math.round(length / Math.max(1, w * (o.spacing || 1)))),
    )
    const placements = o.placements || generate(o, count, choices.length)
    const stamps = placements.map((m) => {
      const distance = m.at * length
      let i = 1,
        j = samples.length - 1
      while (i < j) {
        const k = (i + j) >> 1
        if (samples[k].d < distance) i = k + 1
        else j = k
      }
      const prev = samples[i - 1],
        next = samples[i]
      const f = (distance - prev.d) / (next.d - prev.d || 1)
      const theta = Math.atan2(next.y - prev.y, next.x - prev.x)
      const angle = (o.follow === false ? 0 : (theta * 180) / Math.PI) + (o.offset || 0) + m.turn
      const amount = m.side * unit * (o.flipY ? -1 : 1)
      const variant = m.variant || 0
      const box = choices[variant]
      check(!!box, 'Choose a motif index present in this pattern.')
      const factor = (unit * m.scale) / Math.max(box.w, box.h)
      return {
        ...m,
        variant,
        factor,
        w: box.w * factor,
        h: box.h * factor,
        x: prev.x + f * (next.x - prev.x) - Math.sin(theta) * amount,
        y: prev.y + f * (next.y - prev.y) + Math.cos(theta) * amount,
        angle,
        flip: !!o.flipY !== m.flip,
      }
    })
    return { ...g, w, h, placements, stamps, choices }
  }
  function inspect(o, a, index, g) {
    const p = plan(o, index.get(o.key), g),
      i = number(a.offset ?? 0, 0, 2600),
      n = number(a.limit ?? 80, 1, 2600)
    return {
      ...(o.motif
        ? {
            motif: {
              name: o.motif.name,
              w: o.motif.w,
              h: o.motif.h,
              layers: o.motif.things.map((v) => ({
                kind: v.kind,
                key: v.key,
                name: v.layerName || v.iconName,
              })),
            },
          }
        : { key: o.key }),
      values: o.repeats || defaults,
      unit: o.unit,
      spacing: o.spacing,
      offset: o.offset,
      follow: o.follow,
      pinned: !!o.placements,
      total: p.stamps.length,
      positions: p.stamps.slice(i, i + n),
    }
  }
  function ensure(o) {
    check(
      o?.kind === 'strand' && !o.ribbon && !o.duplex && !o.locked && !o.sequence,
      'Choose one unlocked pattern brush.',
    )
  }
  function preset(o, a, index, items) {
    check(!(a.key != null && items), 'Choose artwork or a library key.')
    if (a.key != null || items) {
      for (const field of ['key', 'motif', 'hue', 'parts', 'partSets', 'inkMap', 'placements'])
        delete o[field]
      if (items) o.motif = snapshot(items, a.name)
      else {
        check(index.has(a.key), 'Select an icon in the library.')
        o.key = a.key
      }
    }
    check(o.motif || index.has(o.key), 'Choose a motif by layer IDs or library key.')
    if (a.values != null) {
      normal(a.values, Object.keys(defaults))
      o.repeats = settings({ ...o.repeats, ...a.values })
    }
    if (a.form != null) {
      Object.assign(o, BioBrush.form(a.form))
      delete o.tangents
    }
    if (a.values != null || a.spacing != null || a.form || a.action === 'unpin') delete o.placements
    if (a.name != null) {
      check(typeof a.name === 'string' && a.name.trim() && a.name.length <= 100, 'Choose a brush name.')
      if (o.motif) o.motif = { ...o.motif, name: a.name }
      o.layerName = a.name
    }
    return BioBrush.format(o, a)
  }
  function create(d, a, index, put, items, from) {
    const round = BioBrush.closedForms.includes(a.form)
    const o = put(d, 'strand', a, round ? 380 : 610, round ? 380 : 242, {
      ...BioBrush.form(a.form || 'bend'),
      follow: true,
      unit: a.unit ?? 50,
      spacing: 1.24,
      offset: 0,
    })
    preset(o, a, index, items)
    if (from) Object.assign(o, BioBrush.guidePath(from, { ...a, unit: o.unit }))
    return o
  }
  function reset(v) {
    for (const key of ['motif', 'repeats', 'placements', 'reflectedAngles']) delete v[key]
  }
  function mark(o, a, index) {
    const p = plan(o, index.get(o.key)),
      list = p.placements.slice()
    if (a.action === 'pin') o.placements = placements(list)
    else if (a.action === 'add') {
      check(list.length < 241, 'Use no more than 241 placements.')
      list.push({ at: 0.5, ...normal(a.mark || {}, ['at', 'scale', 'turn', 'side', 'variant', 'flip']) })
      o.placements = placements(list)
    } else {
      check(Number.isInteger(a.index) && !!list[a.index], 'Choose a repeat index.')
      if (a.action === 'remove') list.splice(a.index, 1)
      else if (a.action === 'adjust') {
        normal(a.mark, ['at', 'scale', 'turn', 'side', 'variant', 'flip'])
        list[a.index] = { ...list[a.index], ...a.mark }
      } else throw Error('Choose a listed pattern action.')
      o.placements = placements(list)
    }
    check(
      o.placements.every((m) => m.variant < p.choices.length),
      'Select an available source variant.',
    )
    return o
  }
  function detached(d, o, a, index) {
    check(!o.plane && !o.clips?.length && !o.maskLayer, 'Release the mask or 3D plane first.')
    const result = [],
      g = geometry(),
      extend = a.action === 'extract',
      keep = extend || a.keep
    const planData = plan(o, index.get(o.key))
    const { stamps, choices } = planData
    const sizes = choices.map((c) => JSON.stringify(c.things || o).length)
    const bytes = extend
      ? sizes.reduce((a, b) => a + b, 0)
      : stamps.reduce((n, m) => n + sizes[m.variant], 0)
    const layerCount = extend
      ? o.motif?.things.length || 1
      : stamps.reduce((n, m) => n + (choices[m.variant].things?.length || 1), 0)
    check(
      layerCount + d.things.length - (keep ? 0 : 1) <= 1500,
      'Choose fewer repeats before separating into layers.',
    )
    check(bytes <= 32000000, 'Use a smaller motif before separating large repeats.')
    if (extend) {
      check(o.motif, 'Use a custom pattern before extracting artwork.')
      if (a.x != null) number(a.x, -50000, 50000)
      if (a.y != null) number(a.y, -50000, 50000)
    }
    const parts = extend
      ? [
          {
            variant: 0,
            factor: Math.min(1, (d.w * 0.8) / o.motif.w, (d.h * 0.8) / o.motif.h),
            angle: 0,
            flip: false,
          },
        ]
      : stamps
    for (const m of parts) {
      const b = extend ? { ...o.motif, x: 0, y: 0 } : choices[m.variant]
      const center = extend ? [a.x ?? d.w / 2, a.y ?? d.h / 2] : BrushPath.world(o, m.x, m.y)
      const angle = extend ? 0 : m.angle + o.rot
      if (!b.things) {
        const layer = {
          id: uuid(),
          kind: 'icon',
          key: o.key,
          x: center[0] - m.w / 2,
          y: center[1] - m.h / 2,
          w: m.w,
          h: m.h,
          rot: angle % 360,
          opacity: o.opacity ?? 1,
          flipY: m.flip,
        }
        for (const k of [
          'hue',
          'parts',
          'partSets',
          'inkMap',
          'resource',
          'folders',
          'group',
          'tag',
          'blend',
          'shadow',
          'blur',
          'hidden',
        ])
          if (o[k] != null) layer[k] = structuredClone(o[k])
        result.push(layer)
        continue
      }
      const raw = structuredClone(b.things)
      if (m.flip)
        for (const v of raw) {
          v.y = 2 * b.y + b.h - v.h - v.y
          v.rot = -v.rot
          if (v.kind === 'path') {
            const [a, b, c, d, e, f] = v.matrix
            v.matrix = [a, -b, c, -d, e, 1 - f]
          } else if (['line', 'arrow', 'leader'].includes(v.kind)) {
            v.ry = !v.ry
            if (v.bend) v.bend = -v.bend
          } else v.flipY = !v.flipY
        }
      const expanded = structuredClone(raw)
      g.transform(expanded, raw, b, m.factor, angle, center)
      const group = expanded.length > 1 && a.grouped !== false ? uuid() : null
      for (const v of expanded) {
        v.id = uuid()
        if (group) v.group = group
        if (!extend) {
          v.opacity = (v.opacity ?? 1) * (o.opacity ?? 1)
          if (o.hidden) v.hidden = true
          if (o.folders) v.folders = [...o.folders]
          if (o.group && !group) v.group = o.group
        }
        result.push(v)
      }
    }
    if (!keep) result[0].id = o.id
    d.things.splice(d.things.indexOf(o) + (keep ? 1 : 0), keep ? 0 : 1, ...result)
    return result
  }
  function apply(d, selected, a, index, sources) {
    check(selected.length === 1, 'Select one pattern brush.')
    const o = selected[0]
    ensure(o)
    if (['release', 'extract'].includes(a.action)) return detached(d, o, a, index)
    if (['set', 'unpin'].includes(a.action)) return [preset(o, a, index, sources)]
    return [mark(o, a, index)]
  }
  const args =
    'action key from sources samples pad form smooth follow closed points unit spacing offset flipY rot id x y w h name layerName values index mark keep grouped'
  const guide = () => ({
    actions: ['insert', 'set', 'pin', 'unpin', 'add', 'adjust', 'remove', 'extract', 'release'],
    inputs:
      'Use key or sources (one to 40 visible layer IDs) for the repeated artwork. With neither, insert uses selected source layers. Optional from is a curve ID. Shapes, icons, images, independent text and equations are embedded as a snapshot. Change the source with set.',
    forms: BioBrush.forms,
    values: defaults,
    bounds,
    orders: choices,
    distribution:
      'Count 0 fits the path automatically. Use phase in repeat intervals, shift and scatter in multiples of the unit, turn in degrees, jitter as a fraction of size. Start, mid and end scale the motif. Alternate reflects every other stamp. Inside keeps end stamps inside the path. Set values or spacing to redistribute pinned repeats.',
    individual:
      'Use inspect_brush to read local positions, then adjust with a zero-based index and mark. Add or remove also pins positions. Extract makes a fresh editable copy of the source at x,y. Release replaces the brush unless keep is true. Use grouped false for separate source layers.',
    mark: {
      at: [0, 1],
      scale: [0.01, 6],
      side: [-5, 5],
      turn: [-360, 360],
      flip: [false, true],
      variant: 'Zero-based source index (cycle and random only).',
    },
  })
  return {
    placements,
    plan,
    inspect,
    validate,
    snapshot,
    canRepeat,
    supported,
    settings,
    defaults,
    bounds,
    variants,
    create,
    apply,
    guide,
    args,
    reset,
  }
})()
