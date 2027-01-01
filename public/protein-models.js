// A model set is a collection of schematic paths on one shared drawing
// frame. Preserve the file's placement. Never attempt registration, matching
// of residues or interpolation of a path that was absent in the source.
const ProteinModels = (() => {
  const maxFrames = 24
  const maxPoints = 48000
  const check = (v, m = 'Check the model comparison.') => {
    if (!v) throw Error(m)
  }
  const id = (v) => Number.isInteger(v) && v >= 1 && v <= 100000
  const ink = (v) => {
    check(typeof v === 'string' && /^#[a-fA-F0-9]{6}$/.test(v), 'Choose a six-digit comparison color.')
    return v.toLowerCase()
  }
  const keys = (v, allowed) =>
    check(
      v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).every((k) => allowed.includes(k)),
    )
  const list = (items, model) => {
    check(
      Array.isArray(items) &&
        items.length &&
        items.length <= maxFrames &&
        items.every(id) &&
        new Set(items).size === items.length,
      'Choose 1 to 24 different model numbers.',
    )
    check(model == null || items.includes(model), 'Include the displayed model in the set.')
    return items.slice().sort((a, b) => a - b)
  }
  const ids = (d) => [d.model, ...(d.frames || []).map((t) => t.model)].sort((a, b) => a - b)
  const frames = (d) => {
    const { frames, density, ...one } = d
    return [one, ...(frames || [])].sort((a, b) => a.model - b.model)
  }
  const components = (frame) =>
    (frame.components || []).map((g) => [g.id, g.code, g.chain, g.elements, g.bonds])
  const topology = (c) => c.map((g) => [g.key, g.xyz.length])
  function validate(d) {
    if (!d.frames) return d
    list(ids(d), d.model)
    const shape = JSON.stringify(topology(d.chains))
    const marks = JSON.stringify(components(d))
    let count = 0
    for (const frame of frames(d)) {
      check(
        JSON.stringify(topology(frame.chains)) === shape,
        'Choose models with the same chain names, order and path lengths, or include fewer chains.',
      )
      check(
        JSON.stringify(components(frame)) === marks,
        'The component drawings differ. Remove the extra groups or choose matching models.',
      )
      for (const c of [...frame.chains, ...(frame.components || [])]) count += c.xyz.length / 3
      check(
        count <= maxPoints,
        'Choose fewer models, chains or markers. A model set can contain 48,000 points.',
      )
    }
    return d
  }
  function choose(d, model = d.model, selection) {
    const keep = selection == null ? ids(d) : list(selection, model)
    const selected = frames(d).filter((t) => keep.includes(t.model))
    const active = selected.find((t) => t.model === model)
    check(active && selected.length === keep.length, 'Choose one of the model numbers in this drawing.')
    const others = selected.filter((t) => t !== active)
    return {
      ...active,
      ...(others.length ? { frames: others } : {}),
      ...(d.density ? { density: d.density } : {}),
    }
  }
  const modes = { off: 'Current model', one: 'One color', palette: 'By model' }
  const strokes = { solid: 'Solid', dash: 'Dashes', dot: 'Dots' }
  function style(raw = {}, d) {
    keys(raw, ['mode', 'color', 'width', 'stroke', 'overrides','match'])
    check(raw.match==null||typeof raw.match==='boolean')
    check(!d || d.frames?.length, 'Keep at least two models for a comparison.')
    const { mode = 'off', color = '#88a0b7', width = 1.5, stroke = 'solid', overrides = [] } = raw
    check(typeof mode === 'string' && Object.hasOwn(modes, mode), 'Choose how to color the other models.')
    check(typeof stroke === 'string' && Object.hasOwn(strokes, stroke), 'Choose a model line style.')
    check(Number.isFinite(width) && width >= 0.2 && width <= 8, 'Use a model line width between 0.2 and 8.')
    check(Array.isArray(overrides) && overrides.length <= maxFrames)
    const numbers = d ? ids(d) : null
    const seen = new Set()
    const out = overrides.map((t) => {
      keys(t, ['model', 'color', 'hidden'])
      check(
        id(t.model) && !seen.has(t.model) && (!numbers || numbers.includes(t.model)),
        'Check the model color list.',
      )
      check(t.hidden == null || typeof t.hidden === 'boolean')
      seen.add(t.model)
      return {
        model: t.model,
        ...(t.color != null ? { color: ink(t.color) } : {}),
        ...(t.hidden ? { hidden: true } : {}),
      }
    })
    return { mode, color: ink(color), width, stroke, ...(raw.match?{match:true}:{}), ...(out.length ? { overrides: out } : {}) }
  }
  function tint(trace, model, values) {
    const t = trace.illustration.comparison?.rows.find((r) => r.model === model)
    check(t, 'Choose a visible comparison line behind the foreground model.')
    keys(values, ['color'])
    const color = ink(values.color)
    const compare = style(trace.view.compare, trace.drawing)
    compare.overrides = (compare.overrides || []).filter((o) => o.model !== model)
    compare.overrides.push({ model, color })
    return compare
  }
  function change(d, values, model, selection) {
    const next = choose(d, model, selection)
    const v = { ...values }
    if (!next.frames) delete v.compare
    else if (v.compare?.overrides) {
      const shown = new Set(ids(next))
      v.compare = { ...v.compare, overrides: v.compare.overrides.filter((t) => shown.has(t.model)) }
    }
    return { drawing: next, view: v }
  }
  // All retained models contribute to the bounds. Changing the foreground
  // or hiding an overlay must not shift the underlying illustration.
  function color(compare, model, all, palette) {
    const row = compare.overrides?.find((t) => t.model === model)
    return (
      row?.color ||
      (compare.mode === 'palette' ? palette[all.indexOf(model) % palette.length] : compare.color)
    )
  }
  function place(d, v, others, map, visible, palette) {
    const compare = v.compare
    if (!compare || compare.mode === 'off') return {}
    const rows = []
    for (const { model, lines } of others) {
      if (compare.overrides?.some((t) => t.model === model && t.hidden)) continue
      const paths = []
      let chain, seq
      for (const line of lines) {
        if (!visible(line)) continue
        const [p, c1, c2, q] = line.points
        if (chain !== line.index || seq !== line.site) paths.push(map(p))
        paths.at(-1).push(...map(c1), ...map(c2), ...map(q))
        chain = line.index
        seq = line.site + 1
      }
      if (paths.length) rows.push({ model, color: color(compare, model, ids(d), palette), paths })
    }
    return rows.length ? { comparison: { rows, width: compare.width, stroke: compare.stroke } } : {}
  }
  function read(o) {
    check(o && Array.isArray(o.rows) && o.rows.length >= 1 && o.rows.length < maxFrames)
    const { width, stroke } = style({ width: o.width, stroke: o.stroke })
    let count = 0
    const seen = new Set()
    const rows = o.rows.map((row) => {
      check(
        id(row?.model) &&
          !seen.has(row.model) &&
          Array.isArray(row.paths) &&
          row.paths.length &&
          row.paths.length <= 10000,
      )
      seen.add(row.model)
      let n = 0
      const paths = row.paths.map((path) => {
        check(Array.isArray(path) && path.length >= 8 && (path.length - 2) % 6 === 0)
        const edges = (path.length - 2) / 6
        check((count += edges) <= maxPoints && (n += edges) <= 10000)
        check(path.every((t) => Number.isFinite(t) && Math.abs(t) <= 512))
        return path.slice()
      })
      return { model: row.model, color: ink(row.color), paths }
    })
    return { width, stroke, rows }
  }
  function markup(o) {
    if (!o) return ''
    const step = Math.round(o.width * 300) / 100
    const dash =
      o.stroke === 'solid'
        ? ''
        : ' stroke-dasharray="' + (o.stroke === 'dash' ? step * 2 : 0.01) + ' ' + step + '"'
    return o.rows
      .map(
        (row) =>
          '<g data-name="Model ' +
          row.model +
          '">' +
          row.paths
            .map(
              (path) =>
                '<path stroke="' +
                row.color +
                '" stroke-width="' +
                o.width +
                '"' +
                dash +
                ' d="M' +
                path[0] +
                ' ' +
                path[1] +
                'C' +
                path.slice(2).join(' ') +
                '"/>',
            )
            .join('') +
          '</g>',
      )
      .join('')
  }
  function selection(text, available, model) {
    check(
      typeof text === 'string' && text.length > 0 && text.length <= 256,
      'Enter model numbers or ranges, for example 1–3, 5.',
    )
    const selected = []
    for (const entry of text.trim().split(/[,;]\s*/)) {
      const range = entry.trim().match(/^([1-9]\d{0,5})(?:\s*[-–]\s*([1-9]\d{0,5}))?$/u)
      check(range, 'Use numbers separated by commas or a range such as 2–5.')
      const lo = +range[1],
        hi = +(range[2] || range[1])
      check(lo <= hi && hi - lo < maxFrames, 'Enter a range of up to 24 models in increasing order.')
      for (let i = lo; i <= hi; i++) {
        check(available.includes(i), 'Model ' + i + ' is unavailable in this drawing.')
        selected.push(i)
      }
    }
    return list(selected, model)
  }
  function suggest(available, model) {
    return [model, ...available.filter((n) => n !== model)].slice(0, maxFrames).sort((a, b) => a - b)
  }
  function compact(numbers) {
    const labels = []
    for (let i = 0; i < numbers.length; i++) {
      const lo = numbers[i]
      while (numbers[i + 1] === numbers[i] + 1) i++
      labels.push(lo === numbers[i] ? String(lo) : lo + '–' + numbers[i])
    }
    return labels.join(', ')
  }
  function subset(parsed, model, selection) {
    const { chains, components, componentLimit, model: active, frames, count, ...shared } = parsed
    const result = choose(
      { model: active, chains, components, componentLimit, count, frames },
      model,
      selection,
    )
    return { ...shared, ...result }
  }
  const summary = (d) => (d?.frames?.length ? { models: ids(d), modelCount: d.frames.length + 1 } : {})
  return {
    list,
    selection,
    suggest,
    compact,
    subset,
    validate,
    ids,
    frames,
    choose,
    change,
    tint,
    style,
    color,
    place,
    read,
    markup,
    modes,
    strokes,
    summary,
    maxFrames,
    maxPoints,
  }
})()
