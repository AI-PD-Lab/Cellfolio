// Return only schematic positions, marker groups, annotation marks and limited colors.
// References, scripts and arbitrary session contents never leave this worker.
const SessionView = (() => {
  const { check } = SessionBytes
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]
  const valid = (m) =>
    Array.isArray(m) &&
    m.length >= 12 &&
    m.slice(0, 12).every((n) => Number.isFinite(n) && Math.abs(n) < 1e7)
  const apply = (m, p) => [0, 4, 8].map((i) => m[i] * p[0] + m[i + 1] * p[1] + m[i + 2] * p[2] + m[i + 3])
  const transpose = (m) =>
    valid(m) ? [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0] : null
  const color = (rgb, scale = 1) => {
    if (
      !Array.isArray(rgb) ||
      rgb.length < 3 ||
      !rgb.slice(0, 3).every((n) => Number.isFinite(n) && n >= 0 && n <= scale)
    )
      return
    return (
      '#' +
      rgb
        .slice(0, 3)
        .map((n) =>
          Math.round((255 * n) / scale)
            .toString(16)
            .padStart(2, '0'),
        )
        .join('')
    )
  }
  const title = (raw, fallback = 'Drawing') =>
    (typeof raw === 'string'
      ? raw
          .slice(0, 120)
          .replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, '')
          .trim()
      : '') || fallback
  const elements =
    'X H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og'.split(
      ' ',
    )
  function author(format, items, camera, notes = []) {
    const count = items.length
    check(count, 'No Cα trace found. Choose a session that contains protein chains.')
    check(count <= 512, 'Choose a session with fewer objects or selections.')
    const models = new Set()
    let total = 0
    for (const item of items) {
      total += item.states.length
      check(item.states.length && total <= 20000, 'Choose a session with fewer states.')
      if (item.visible && !item.componentsOnly) for (const id of item.states) models.add(id)
    }
    const visible = items.filter((v) => v.visible)
    items = items.filter((v) => !v.componentsOnly)
    check(items.length, 'No Cα trace found. Choose a session that contains protein chains.')
    if (visible.length > 1 && models.size) {
      const states = [...models].sort((a, b) => a - b)
      items.unshift({
        name: 'All visible objects',
        group: visible,
        states,
        visible: true,
        kind: 'combined',
      })
    }
    const list = items.map((item, i) => ({
      index: i + 1,
      name: title(item.name, 'Drawing ' + (i + 1)),
      kind: item.kind || 'object',
      visible: Boolean(item.visible),
      states: item.states,
    }))
    const initial = items.findIndex((v) => v.visible)
    const info = { format, items: list, initial: initial < 0 ? 1 : initial + 1, view: valid(camera), notes }
    function one(index = info.initial, state, view = true) {
      const row = list[index - 1],
        source = items[index - 1]
      check(Number.isInteger(index) && row && source, 'Choose a drawing listed in this session.')
      state = state ?? row.states[0]
      check(Number.isInteger(state) && row.states.includes(state), 'Choose an available state.')
      const parts = source.group || [source]
      const chains = [],
        used = new Set(),
        suffixes = new Map()
      let count = 0
      const lens = view && info.view ? camera : identity
      let inspected = 0
      const groups = ProteinComponents.collect()
      let componentLimit = false
      for (const [part, obj] of parts.entries()) {
        const frame = obj.states.includes(state) ? state : obj.states.length === 1 ? obj.states[0] : null
        if (frame == null) continue
        const marks = obj.points(frame)
        inspected += marks.length
        check(inspected <= 250000, 'Choose a smaller selection or an individual object.')
        const rows = new Map(),
          seen = new Set(),
          extra = [],
          labels = new Map()
        if (marks.componentLimit) componentLimit = true
        for (const p of marks) {
          const { point, chain, ss, color, site } = p
          check(
            point.length === 3 && point.every((n) => Number.isFinite(n) && Math.abs(n) < 1e7),
            'Invalid positions in the chosen session.',
          )
          const key = title(chain, '_')
            .replace(/[^a-zA-Z0-9._:+-]/g, '_')
            .slice(0, 24)
          if (p.component) {
            const v = apply(lens, point)
            check(
              v.every((n) => Number.isFinite(n) && Math.abs(n) < 1e7),
              'Invalid marker transform in this session.',
            )
            extra.push({ ...p.component, chain: key, point: v })
            continue
          }
          if (site != null) {
            const id = key + ' ' + site
            if (seen.has(id)) continue
            seen.add(id)
          }
          let c = rows.get(key)
          if (!c) {
            c = { key, points: [], breaks: [], marks: [], color }
            rows.set(key, c)
          }
          const v = apply(lens, point)
          check(
            v.every((n) => Number.isFinite(n) && Math.abs(n) < 1e7),
            'Invalid camera transform in this session.',
          )
          const prev = c.points.at(-1)
          if (prev && Math.hypot(...v.map((n, j) => n - prev[j])) > 5) c.breaks.push(c.points.length)
          if (color !== c.color) c.color = undefined
          c.points.push(v)
          c.marks.push(ss === 'H' ? 'H' : ss === 'E' || ss === 'S' ? 'E' : '.')
          check(++count <= 160000, 'Select one object with at most 160,000 positions.')
        }
        for (const c of rows.values()) {
          let key = c.key
          if (used.has(key)) {
            let n = suffixes.get(key) || 2
            while (used.has((key = c.key.slice(0, 17) + '_' + n++))) {}
            suffixes.set(c.key, n)
          }
          used.add(key)
          labels.set(c.key, key)
          const secondary = c.marks.join('')
          chains.push({
            key,
            points: c.points,
            breaks: c.breaks,
            ...(/[HE]/.test(secondary) ? { secondary } : {}),
            ...(c.color ? { color: c.color } : {}),
          })
          check(chains.length <= 4096, 'Choose a smaller group of chains.')
        }
        for (const m of extra)
          groups.atom({
            ...m,
            scope: part,
            chain: labels.get(m.chain) || m.chain,
            serial: part + ':' + m.serial,
          })
        if (extra.length && marks.links) marks.links((a, b) => groups.link(part + ':' + a, part + ':' + b))
      }
      check(
        count > 1 && chains.some((c) => c.points.length - c.breaks.length >= 2),
        'This selection has no connected Cα trace. Choose another object or state.',
      )
      return {
        format,
        name: row.name,
        model: state,
        models: [state],
        index,
        ...(view && info.view ? { lens: lens.slice(0, 12) } : {}),
        chains,
        count,
        ...groups.finish(),
        ...(componentLimit ? { componentLimit: true } : {}),
      }
    }
    function select(index = info.initial, state, view = true, models) {
      if (models == null) return one(index, state, view)
      const list = ProteinModels.list(models, state)
      state ??= models[0]
      const drawing = one(index, state, view)
      let count = drawing.count
      const frames = []
      for (const model of list) {
        if (model === state) continue
        const part = one(index, model, view)
        count += part.count
        check(count <= 160000, 'Select fewer states for the comparison.')
        const { chains, components } = part
        frames.push({ model, chains, ...(components ? { components } : {}) })
      }
      return { ...drawing, models: list, ...(frames.length ? { frames } : {}) }
    }
    return { info, select }
  }
  return { identity, valid, apply, transpose, color, title, author, elements }
})()
