// A proposal contains an ordered list of public tool IDs and scalar settings.
// Keep input pixels, regions and previous project recipes out of chat history.
const ImageSequence = (() => {
  const B = AssistantImage
  const limit = 12
  const check = (v, message) => {
    if (!v) throw Error(message)
  }
  function step(id, values = {}, scope, beforeMeasurements = false) {
    return {
      id,
      values: { ...values },
      ...(scope ? { scope } : {}),
      ...(beforeMeasurements ? { beforeMeasurements: true } : {}),
    }
  }
  function clean(catalog, raw) {
    check(
      raw && typeof raw.id === 'string' && /^(?:image|effect):[a-z0-9._-]+$/i.test(raw.id),
      'Choose an exact image or effect identifier.',
    )
    const tool = B.info(catalog, raw.id)
    check(
      !Object.keys(raw).some((k) => !['id', 'scope', 'beforeMeasurements', 'values'].includes(k)),
      'Use only the image tool name and its public settings.',
    )
    check(
      !raw.values || (typeof raw.values === 'object' && !Array.isArray(raw.values)),
      'Use named image settings.',
    )
    const values = B.validate(tool, raw.values)
    check(
      raw.beforeMeasurements == null || typeof raw.beforeMeasurements === 'boolean',
      'Choose whether to filter before measurements.',
    )
    check(
      raw.scope == null || (tool.scope && ['stack', 'channel', 'slice', 'plane'].includes(raw.scope)),
      'Check the processing scope for this operation.',
    )
    return step(raw.id, values, raw.scope, raw.beforeMeasurements)
  }
  function assemble(catalog, initial, steps, sample = false) {
    check(
      Array.isArray(steps) && steps.length && steps.length <= limit,
      'Use 1 to 12 steps per preview. Apply this preview to continue.',
    )
    let input = initial
    const accepted = []
    for (const [i, raw] of steps.entries()) {
      try {
        const entry = clean(catalog, raw)
        input = B.assemble(B.info(catalog, entry.id), input, { ...entry, worked: sample && i === 0 }).input
        accepted.push(entry)
      } catch (e) {
        throw Error('Step ' + (i + 1) + ' · ' + e.message)
      }
    }
    return { input, steps: accepted }
  }
  const filters = [
    ['image:filters.gaussian3d', /\b(?:3d gaussian blur|gaussian blur 3d)\b/],
    ['image:filters.gaussian', /\bgaussian blur\b|^blur(?: |$)/],
    ['image:filters.median', /\bmedian filter\b/],
    ['image:process.sharpen', /\bsharpen\b/],
    ['image:process.find_edges', /\b(?:detect|find) edges\b/],
    [
      'image:process.subtract_background',
      /\b(?:rolling ball|subtract (?:the )?background|background subtraction)\b/,
    ],
    ['image:process.clahe', /\b(?:clahe|local contrast)\b/],
    ['image:edit.invert', /^(?:invert|reverse (?:the )?(?:pixels|intensities))\b/],
    ['image:analyze.particles', /\b(?:count|detec\w*|analy[sz]e) .*(?:particles?|spots?)\b/],
    [
      'image:analyze.measure',
      /^(?:measure|measurements)(?: (?:this|the|that|my|it|result|image|selection|preview))*$/,
    ],
    [
      'image:analyze.histogram',
      /\b(?:image |pixel |intensity )?histogram\b(?! of (?!my image|this|that|it|the (?:image|preview|result)))/,
    ],
    ['image:binary.make', /\b(?:make binary|binary mask|convert (?:this |it )?to (?:a )?mask)\b/],
    ['image:threshold.apply', /\bapply (?:the |current )?threshold\b/],
    ['image:threshold.compute', /\b(?:otsu|li|triangle|huang|yen) threshold\b|^threshold\b/],
    ['image:stacks.z_project', /\bz[ -]?(?:stack )?projection\b/],
    ['effect:light', /\b(?:brightness|contrast)\b/],
  ]
  function parameters(id, q) {
    const values = B.infer(id, q)
    if (['image:binary.make', 'image:threshold.compute', 'image:threshold.apply'].includes(id)) {
      const method = q.match(/\b(otsu|triangle|huang|yen|li|default|current|maxentropy)\b/)?.[1]
      if (method)
        values.method = method === 'maxentropy' ? 'MaxEntropy' : method[0].toUpperCase() + method.slice(1)
      if (/\bdark background\b/.test(q)) values.dark_background = true
    }
    if (id === 'image:stacks.z_project') {
      if (/\b(?:mean|average)\b/.test(q)) values.method = 'Average Intensity'
      if (/\b(?:minimum|min)\b/.test(q)) values.method = 'Min Intensity'
      if (/\b(?:maximum|max)\b/.test(q)) values.method = 'Max Intensity'
      if (/\bmedian\b/.test(q)) values.method = 'Median'
      if (/\bsum\b/.test(q)) values.method = 'Sum Slices'
    }
    return values
  }
  function follow(previous, text) {
    if (!previous) return null
    const q = String(text || '')
      .trim()
      .toLowerCase()
      .replace(/ +/g, ' ')
      .replace(/[?.!]+$/, '')
      .replace(/^(?:(?:now|then|also|next|please|and|can you|could you|would you)[, ]+)+/, '')
    if (!q || /\b(?:not|don['’]t|never|avoid|should|how|why|which|what|where|explain|instead of)\b/.test(q))
      return null
    const regionAction =
      OverlayTools.request(text, previous) ||
      ImageTables.request(text, previous) ||
      RegionSeries.request(text, previous)
    if (regionAction) return regionAction
    const id = q.match(/^(?:apply |use |add )?((?:image|effect):[a-z0-9_.-]+)(?=\s|$)/)?.[1]
    if (id) return { step: step(id, parameters(id, q)) }
    if (
      /\b(?:example|sample|diagram|draft|chart|icon|worksheet|table|layers?|cells|legend|labels?|series)\b/.test(
        q,
      )
    )
      return null
    const prior = previous.id
    if (
      /^(?:change|set|use|switch|adjust|make|try|increase|reduce|decrease|lower|raise|replace|instead|sigma|radius|\d)/.test(
        q,
      ) &&
      !/\b(?:next|repeat|append|add another|again)\b/.test(q)
    ) {
      const vals = parameters(prior, q)
      if (prior === 'effect:light' && /\bcontrast\b/.test(q) && !/\bbrightness\b/.test(q))
        delete vals.brightness
      if (Object.keys(vals).length && !/\b(?:new filter|another step)\b/.test(q)) {
        const competing = filters.find(([key, pattern]) => key !== prior && pattern.test(q))
        if (!competing || (prior === 'image:binary.make' && competing[0] === 'image:threshold.compute'))
          return { replace: true, step: { ...previous, values: { ...previous.values, ...vals } } }
      }
    }
    if (
      /^(?:use |apply |move )?(?:it |the (?:last )?(?:step|filter) )?(?:before|after) (?:the )?(?:measurements|analysis)$/.test(
        q,
      )
    )
      return { replace: true, step: step(prior, previous.values, previous.scope, q.includes('before')) }
    const matched = filters.find(([, pattern]) =>
      pattern.test(q.replace(/^(?:add|apply|use|repeat) (?:another |the )?/, '')),
    )
    if (!matched) return null
    const key = matched[0]
    return { step: step(key, parameters(key, q), null, /\bbefore (?:the )?measurements\b/.test(q)) }
  }
  function label(catalog, entry) {
    const t = B.info(catalog, entry.id)
    const details = Object.entries(entry.values || {}).map(([k, v]) => {
      const f = t.fields.find((f) => f.key === k)
      const name = f?.label || k
      return name + ' ' + (v === true ? 'on' : v === false ? 'off' : String(v))
    })
    if (entry.scope) details.push(entry.scope)
    if (entry.beforeMeasurements) details.push('before measurements')
    if (t.effect) details.push('display only')
    return t.title + (details.length ? ' · ' + details.join(', ') : '')
  }
  function sequence(input) {
    const stages = input?.recipe?.steps || []
    const layers = input?.recipe?.layers || []
    return {
      processing: stages.filter((s) => s.enabled !== false).map((s) => s.op),
      display: layers.filter((s) => s.visible !== false).map((s) => s.effect || s.kind),
    }
  }
  // Match a request only to a unique result. Shared headings such as Mean
  // can describe individual objects and a summary of the entire image.
  function tableIndex(tables, assignment = {}, index, columns) {
    if (index != null) {
      check(Number.isInteger(index) && tables[index], 'Choose an available image measurement table.')
      return index
    }
    if (tables.length === 1) return 0
    const hits = []
    tables.forEach((entry, k) => {
      if (!entry) return
      const t = { headers: Worksheets.unique(entry.headers) }
      if (
        columns?.length
          ? columns.every((c) => t.headers.includes(c))
          : AssistantData.requested(t, assignment)?.length
      )
        hits.push(k)
    })
    return hits.length === 1 ? hits[0] : -1
  }
  return Object.freeze({ limit, clean, step, assemble, follow, label, sequence, parameters, tableIndex })
})()
