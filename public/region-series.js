// Recipe steps number saved regions from one. The underlying recording can
// address zero-based indices, but only the translator needs that convention.
const RegionSeries = (() => {
  const applies = (op) => op === 'regions.manage' || op === 'regions.readout'
  const allOnly = new Set(['Clear', 'Sort by name', 'Hide outlines'])
  const base = (op) => (op === 'regions.manage' ? 'Show outlines' : 'Saved positions')
  const fields = {
    Rename: ['label'],
    Move: ['dx', 'dy'],
    Scale: ['sx', 'sy', 'pivot'],
    Rotate: ['angle', 'pivot'],
    'Set position': ['c', 'z', 't'],
    'Set group': ['group'],
  }
  function show(step, key) {
    if (!applies(step.op)) return true
    if (step.op === 'regions.readout')
      return key !== 'layout' || (step.params.planes || base(step.op)) !== 'Saved positions'
    const a = step.params.action || base(step.op)
    if (key === 'action') return true
    if (key === 'indices') return !allOnly.has(a)
    if (a.startsWith('Show ')) return ['color', 'width'].includes(key)
    if ((a === 'Rotate' || a === 'Scale') && step.params.pivot === 'Custom' && ['cx', 'cy'].includes(key))
      return true
    return fields[a]?.includes(key) ?? false
  }
  function normalize(step, op) {
    if (!applies(step.op)) return
    for (const k of Object.keys(step.params)) {
      if (!show(step, k)) delete step.params[k]
    }
    for (const f of op.params)
      if (show(step, f.name) && step.params[f.name] == null) step.params[f.name] = f.default
  }
  function parse(text, count) {
    if (!String(text || '').trim()) return []
    const result = new Set()
    for (const word of text.split(',')) {
      const range = word.match(/^\s*(\d{1,5})\s*(?:-\s*(\d{1,5}))?\s*$/)
      if (!range) return null
      const first = +range[1],
        last = +(range[2] || first)
      if (first < 1 || last > count || last < first || result.size + last - first >= 1000) return null
      for (let i = first; i <= last; i++) {
        if (result.has(i)) return null
        result.add(i)
      }
    }
    return [...result]
  }
  function pack(values) {
    const labels = []
    for (let i = 0; i < values.length; i++) {
      const n = values[i]
      while (values[i + 1] === values[i] + 1) i++
      labels.push(n === values[i] ? String(n) : n + '-' + values[i])
    }
    return labels.join(',')
  }
  function toggle(step, data, value) {
    const current = parse(step.params.indices, data.regionCount || 0) || []
    const rows = data.regions || []
    let ids = []
    if (value.startsWith('g')) {
      if (rows.length !== data.regionCount) throw Error('Use region numbers for groups beyond the preview.')
      ids = rows.map((r, i) => ((r.group || 0) === +value.slice(1) ? i + 1 : null)).filter(Boolean)
    } else if (value !== 'all') {
      const id = +value
      if (!Number.isInteger(id) || !rows[id - 1]) throw Error('Choose a saved region.')
      ids =
        step.params.action === 'Update'
          ? [id]
          : current.includes(id)
            ? current.filter((n) => n !== id)
            : [...current, id]
    }
    step.params.indices = pack(ids)
  }
  function list(step, data) {
    if (!applies(step.op)) return ''
    const rows = data.regions || [],
      n = data.regionCount || 0
    const a = step.params.action || base(step.op),
      selected = parse(step.params.indices, n)
    const hide = allOnly.has(a)
    const choices =
      n === rows.length ? [...new Set(rows.map((r) => r.group).filter(Boolean))].sort((a, b) => a - b) : []
    const b = (value, title, on, label = title) =>
      '<button data-cmd="seriesPick:' +
      value +
      '" type="button" aria-pressed="' +
      !!on +
      '" title="' +
      esc(label) +
      '">' +
      esc(title) +
      '</button>'
    const line = (msg, warn = false) =>
      '<p class="lab-help' + (warn ? ' lab-warning' : '') + '">' + esc(msg) + '</p>'
    if (!n) return line('Save a shape under Regions or use a step that adds regions.', true)
    if (hide)
      return line(
        a === 'Clear'
          ? 'This step clears all ' +
              n +
              ' saved regions in the working copy. Disable the step to recover the list.'
          : a === 'Hide outlines'
            ? 'Hides these outlines without removing other annotations.'
            : 'Sorts the entire saved list. Check the region numbers in later steps.',
      )
    const all = selected?.length === 0
    const summary = !selected
      ? 'Check the list numbers.'
      : a === 'Update' && selected.length !== 1
        ? 'Pick one entry to replace with the current selection.'
        : a === 'Delete' && all
          ? 'Pick the entries to delete. Use Clear to remove every entry.'
          : all
            ? 'All ' + n + ' saved regions'
            : selected.length + ' of ' + n + ' regions · In pick order'
    const overview = rows
      .slice(0, 100)
      .map((r, i) => {
        const name = i + 1 + ' · ' + (r.name || r.type)
        const plane = 'czt'
          .split('')
          .filter((k) => (r.axes ?? 'czt').includes(k) && r.position?.[k] != null)
          .map((k) => k.toUpperCase() + ' ' + (1 + r.position[k]))
          .join(' ')
        return b(
          i + 1,
          name,
          selected?.includes(i + 1),
          [name, r.type, r.group ? 'Group ' + r.group : '', plane].filter(Boolean).join(' · '),
        )
      })
      .join('')
    const caution = !selected || (a === 'Update' && selected.length !== 1) || (a === 'Delete' && all)
    return (
      '<div class="il-series-pick">' +
      line(summary, caution) +
      '<div>' +
      b('all', a === 'Delete' || a === 'Update' ? 'Clear picks' : 'All', all && !caution) +
      choices.map((g) => b('g' + g, 'Group ' + g, false)).join('') +
      '</div><div class="il-series-rows">' +
      overview +
      '</div>' +
      (n > 100 ? line('First 100 shown. Use list numbers for the rest.') : '') +
      (a === 'Update'
        ? line(
            data.region
              ? 'Use the active ' + data.region.type + ' and keep the saved name and plane.'
              : 'Draw the replacement under Regions before applying.',
            !data.region,
          )
        : '') +
      (step.op === 'regions.readout' && step.params.layout === 'One row per plane'
        ? line('Columns follow pick order. Mean1 is the first chosen region.')
        : '') +
      '</div>'
    )
  }
  function request(raw, previous = null) {
    const q = String(raw || '')
      .trim()
      .replace(/[.!?]+$/, '')
      .replace(/^(?:(?:now|then|also|next|please|and|can you|could you|would you)[, ]+)+/i, '')
      .replace(/ +/g, ' ')
    if (
      !q ||
      q.length > 720 ||
      !/\b(?:regions?|rois?|planes?|slices?|frames?|channels?|points?)\b/i.test(q) ||
      /[\n\r]|\b(?:not|don['’]t|never|unless|except|avoid|should|how|why|which|what|where|explain|instead of|delete|remove)\b/i.test(
        q,
      )
    )
      return null
    const mk = (id, values, replace = false) => ({
      ...(replace ? { replace: true } : {}),
      step: { id: 'image:regions.' + id, values },
    })
    const manage = (action, indices = '', settings = {}) =>
      mk('manage', { action, ...(!allOnly.has(action) ? { indices } : {}), ...settings })
    const numbers = (s = '') => {
      const clean = s
        .replace(/#|(?:rois?|regions?)\b/gi, '')
        .replace(/(?:,\s*)?(?:\band\b|&)/gi, ',')
        .replace(/\b(?:to|through)\b|–/gi, '-')
        .trim()
      const chosen = parse(clean, 5000)
      return chosen && pack(chosen)
    }
    const match = q.match(
      /^(measure|rotate|turn|scale|move|group|rename|keep only|show|label|number) (?:all (?:of )?)?(?:(?:the|my|saved|these) )*(?:regions?|rois?)\b(.*)$/i,
    )
    const plane = {
      'all planes': 'All planes',
      'every plane': 'All planes',
      'the stack': 'All planes',
      'the whole stack': 'All planes',
      'all slices': 'Z slices',
      'all z slices': 'Z slices',
      'every slice': 'Z slices',
      'every z slice': 'Z slices',
      'all frames': 'Time points',
      'every frame': 'Time points',
      'all time points': 'Time points',
      'all timepoints': 'Time points',
      'all channels': 'Channels',
      'each channel': 'Channels',
      'every channel': 'Channels',
      'the current plane': 'Displayed plane',
      'this plane': 'Displayed plane',
      'the displayed plane': 'Displayed plane',
      'saved positions': 'Saved positions',
      'their saved positions': 'Saved positions',
    }
    const reading = previous?.id === 'image:regions.readout'
    if (
      match?.[1].toLowerCase() === 'measure' ||
      (reading &&
        !match &&
        (!/\b(?:regions?|rois?)\b/i.test(q) || /\brow (?:per|for each) (?:region|roi)$/i.test(q)))
    ) {
      let rest = (match ? match[2] : q)
        .toLowerCase()
        .trim()
        .replace(/^(?:switch to |use |make it |show |measure (?:them |it )?)/, '')
      const edit = !match,
        vals = edit ? { ...previous.values } : { append: false }
      let changed = false
      if (/(?:^| )(?:and )?append(?: (?:the )?results| to (?:the )?measurements)?$/.test(rest)) {
        vals.append = true
        rest = rest.replace(
          /(?:^|[, ]+)(?:and )?append(?: (?:the )?results| to (?:the )?measurements)?$/,
          '',
        )
        changed = true
      }
      const layout = rest.match(
        /(?:^|[, ]+)(?:(?:with|as|in|using|and) )?(?:(?:one|1|a) row per|one row for each) (region|roi|plane)$/,
      )
      if (layout) {
        vals.layout = layout[1] === 'plane' ? 'One row per plane' : 'One row per region'
        rest = rest.slice(0, layout.index).trim()
        changed = true
      }
      const axis = rest.match(/(?:^|\s+)(?:(?:over|on|across|through|at|for|in) )?([a-z ]+)$/)
      if (axis && Object.hasOwn(plane, axis[1])) {
        vals.planes = plane[axis[1]]
        rest = rest.slice(0, axis.index).trim()
        changed = true
        if (vals.planes === 'Saved positions' && !layout) delete vals.layout
      }
      if (vals.layout === 'One row per plane' && !vals.planes) vals.planes = 'All planes'
      if (edit) {
        if (!changed || rest) return null
      } else {
        const indices = numbers(rest)
        if (indices == null) return null
        vals.indices = indices
      }
      return mk('readout', vals, edit)
    }
    const show = q.match(
      /^show (?:the )?(?:saved )?(?:regions? |rois? )?(names|numbers|outlines)(?: (?:of|for|on) (?:the )?(?:saved )?(?:regions?|rois?)\b(.*))?$/i,
    )
    if (show) {
      const ids = numbers(show[2])
      return ids == null ? null : manage('Show ' + show[1].toLowerCase(), ids)
    }
    if (/^hide (?:the )?(?:saved )?(?:region|roi) outlines$/i.test(q)) return manage('Hide outlines')
    if (/^sort (?:the )?(?:saved )?(?:regions|rois) by name$/i.test(q)) return manage('Sort by name')
    if (!match) return null
    const verb = match[1].toLowerCase(),
      rest = match[2].trim()
    const label = rest.match(/^#?([1-9]\d{0,3}) to (.{1,112})$/i)
    if (verb === 'rename' && label) {
      const name = label[2].replace(/^(?:["“])(.+)(?:["”])$/, '$1').trim()
      if (
        !name ||
        name.length > 110 ||
        /\b(?:and|then) (?:add|show|set|measure|rename|turn|edit|rotate|move|update|change|plot)\b/i.test(
          name,
        )
      )
        return null
      return manage('Rename', label[1], { label: name })
    }
    const pick = (pat, action, settings) => {
      const hit = rest.match(pat)
      if (!hit) return null
      const ids = numbers(hit[1].trim())
      return ids == null ? null : manage(action, ids, settings(hit))
    }
    if (verb === 'turn' || verb === 'rotate')
      return pick(
        /^(.*?)(?:\s+|^)by (-?(?:\d+(?:\.\d+)?|\.\d+))\s*(?:°|degrees?)?(?:\s*(clockwise|anticlockwise|counterclockwise|cw|ccw))?$/i,
        'Rotate',
        (m) => ({ angle: +m[2] * (/^(?:anti|counter|ccw)/i.test(m[3]) ? -1 : 1) }),
      )
    if (verb === 'move')
      return pick(
        /^(.*?)(?:\s+|^)(up|down|left|right) (?:by )?(\d+(?:\.\d+)?)\s*(?:px|pixels?)?$/i,
        'Move',
        (m) => ({ [/up|down/i.test(m[2]) ? 'dy' : 'dx']: +m[3] * (/left|up/i.test(m[2]) ? -1 : 1) }),
      )
    if (verb === 'scale')
      return pick(/^(.*?)(?:\s+|^)to (\d+(?:\.\d+)?)\s*%$/i, 'Scale', (m) => ({
        sx: +m[2] / 100,
        sy: +m[2] / 100,
      }))
    if (verb === 'group')
      return pick(/^(.*?)(?:\s+|^)(?:in|as|into) (?:group )?(\d{1,3})$/i, 'Set group', (m) => ({
        group: +m[2],
      }))
    const ids = numbers(rest)
    if (ids == null) return null
    if (verb === 'keep only' && ids) return manage('Keep only', ids)
    if (verb === 'show') return manage('Show outlines', ids)
    if (verb === 'label') return manage('Show names', ids)
    if (verb === 'number') return manage('Show numbers', ids)
    return null
  }
  return { request, applies, show, normalize, toggle, list, parse, pack }
})()
