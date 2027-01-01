// Shared by the editor and project server. An example already has a complete
// recipe. A real source only gets the requested operation, never example steps.
const AssistantImage = (() => {
  function info(catalog, id) {
    const [kind, code] = id.split(':')
    const effect = kind === 'effect'
    const tool = (effect ? catalog.layers.effects : catalog.commands).find((t) => t.id === code)
    if (!tool || !['image', 'effect'].includes(kind) || tool.unavailable)
      throw Error('Choose an installed image tool.')
    const preferred =
      {
        'analyze.particles': [
          'auto_threshold',
          'min_size',
          'max_size',
          'exclude_on_edges',
          'all_planes',
          'show',
        ],
        'analyze.histogram': ['bins', 'all_planes'],
        'analyze.measure': ['channel'],
        'threshold.compute': ['method', 'dark_background'],
      }[code] || []
    const fields = []
    for (const p of effect ? tool.controls : tool.params) {
      const key = effect ? p.key : p.name
      const type = p.type
      const field = {
        key,
        type,
        label: effect ? p.title : p.label || key,
        default: p.default,
        advanced: !!p.advanced && !preferred.includes(key),
      }
      if (['float', 'int', 'number'].includes(type)) {
        field.min = p.min ?? p.lo
        field.max = p.max ?? p.hi
        field.step = p.step ?? (type === 'int' ? 1 : 'any')
      } else if (type === 'choice' && p.choices?.every((c) => typeof c === 'string'))
        field.choices = p.choices
      else if (['string', 'text'].includes(type) && ImageTables.applies(code)) {
        field.type = 'string'
        field.maxLength = key === 'formula' ? 600 : key === 'values' ? 16384 : key === 'label' ? 2048 : 120
      } else if (['string', 'text'].includes(type) && OverlayTools.applies(code)) {
        field.type = 'string'
        field.maxLength = key === 'points' ? 16384 : key === 'indices' ? 720 : key === 'text' ? 512 : 120
      } else if (type === 'string' && RegionSeries.applies(code) && ['indices', 'label'].includes(key))
        field.maxLength = key === 'indices' ? 720 : 110
      else if (!['bool', 'color'].includes(type)) continue
      fields.push(field)
    }
    const rank = (v) => (preferred.includes(v.key) ? preferred.indexOf(v.key) : v.advanced ? 1000 : 100)
    fields.sort((a, b) => rank(a) - rank(b))
    return {
      id,
      effect,
      code,
      title: tool.name,
      fields,
      scope: !!tool.scope_param,
      roi: tool.requires_roi,
      more: fields.length !== (effect ? tool.controls : tool.params).length,
    }
  }
  function infer(id, text) {
    const q = String(text || '')
      .slice(0, 1600)
      .toLowerCase()
      .replace(/−/g, '-')
    if (id.startsWith('image:overlay.')) {
      const action = OverlayTools.request(text)
      if (action?.step.id === id) return action.step.values
    }
    if (id.startsWith('image:results.')) {
      const action = ImageTables.request(text)
      if (action?.step.id === id) return action.step.values
    }
    if (id.startsWith('image:regions.')) {
      const action = RegionSeries.request(text)
      if (action?.step.id === id) return action.step.values
    }
    const values = {}
    const number = (field, word, suffix = '') => {
      const hit = new RegExp(
        '(?:^|\\b)(?:' +
          word +
          ')\\s*(?:(?:of|to|is|=|:|by|at)\\s*)?([+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+))' +
          suffix +
          '(?![\\d.\\w])',
        'i',
      ).exec(q)
      if (hit && Number.isFinite(Number(hit[1]))) values[field] = Number(hit[1])
    }
    if (id === 'image:filters.gaussian') {
      number('sigma', 'sigma|σ|gaussian blur(?: (?:with|of))?', '(?:\\s*(?:px|pixels?))?')
      if ('sigma' in values && /\b(?:micrometers?|microns?|μm|µm|millimeters?|mm|nm)\b/.test(q))
        values.scaled_units = true
    }
    if (id === 'image:filters.gaussian3d') {
      number('sigma_xy', 'sigma[ _-]?xy|xy sigma')
      number('sigma_z', 'sigma[ _-]?z|z sigma')
    }
    if (id === 'image:filters.median' || id === 'image:process.subtract_background')
      number('radius', 'radius', '(?:\\s*(?:px|pixels?))?')
    if (id === 'image:analyze.histogram') {
      number('bins', 'bins?')
      if (/\b\d+ bins?\b/.test(q)) values.bins = Number(q.match(/\b(\d+) bins?\b/)[1])
    }
    if (id === 'image:analyze.particles') {
      number('min_size', 'min(?:imum)? (?:size|area)')
      number('max_size', 'max(?:imum)? (?:size|area)')
      if (/\b(?:using|with|enable|apply) auto[ -]?threshold(?:ing)?\b/.test(q)) values.auto_threshold = true
    }
    if (id === 'effect:light') {
      number('brightness', 'brightness')
      number('contrast', 'contrast')
      if (
        'brightness' in values &&
        /\b(?:decrease|lower|reduce|turn down) (?:the )?brightness by\b/.test(q)
      )
        values.brightness = -Math.abs(values.brightness)
      if ('contrast' in values && /\b(?:decrease|lower|reduce|turn down) (?:the )?contrast by\b/.test(q))
        values.contrast = -Math.abs(values.contrast)
      if ('contrast' in values && !('brightness' in values)) values.brightness = 0
    }
    if (['image:threshold.compute', 'image:threshold.apply', 'image:binary.make'].includes(id)) {
      if (/\botsu\b/.test(q)) values.method = 'Otsu'
      if (/\b(?:on|for|with) (?:a )?(?:white|light|bright) background\b/.test(q))
        values.dark_background = false
    }
    return values
  }
  function validate(tool, values) {
    const clean = {}
    for (const [key, value] of Object.entries(values || {})) {
      const f = tool.fields.find((x) => x.key === key)
      if (!f) throw Error('Set “' + key.slice(0, 50) + '” in Image Lab or use the full image recipe.')
      let issue = ''
      if (f.type === 'choice') {
        if (!f.choices.includes(value)) issue = 'Choose an available option.'
      } else if (f.type === 'bool') {
        if (typeof value !== 'boolean') issue = 'Use true or false.'
      } else if (f.type === 'string') {
        if (typeof value !== 'string' || value.length > f.maxLength || /[\u0000-\u001f]/.test(value))
          issue = 'Enter short plain text.'
        else if (
          key === 'indices' &&
          !(tool.code === 'overlay.edit' && value === 'last') &&
          RegionSeries.parse(value, 5000) == null
        )
          issue = 'Choose region numbers such as 1,3-5.'
      } else if (f.type === 'color') {
        if (typeof value !== 'string' || !/^#[a-f0-9]{6}$/i.test(value))
          issue = 'Use a six-digit hex color.'
      } else if (!Number.isFinite(value) || (f.type === 'int' && !Number.isSafeInteger(value)))
        issue = f.type === 'int' ? 'Use a whole number.' : 'Use a number.'
      else if (value < f.min) issue = 'Use at least ' + f.min + '.'
      else if (value > f.max) issue = 'Use at most ' + f.max + '.'
      if (issue) throw Error(f.label + ' · ' + issue)
      clean[key] = value
    }
    return clean
  }
  function source(target) {
    if (!target || target.kind !== 'image' || target.chemical || !(target.imageLab || target.src))
      throw Error('Choose a layer with image pixels.')
    if (target.imageLab) return target.imageLab
    const type = target.src.match(/^data:image\/(jpeg|png|webp);/i)?.[1] || 'png'
    return {
      sources: [
        { name: (target.iconName || 'Placed image').slice(0, 140) + '.' + type, bytes: target.src },
      ],
      recipe: { steps: [] },
    }
  }
  function last(tool, recipe) {
    return tool.effect ? recipe.layers?.at(-1) : recipe.steps?.at(-1)
  }
  // A filter can be replayed before the final measurement block. Only move
  // past known measurement and threshold steps. Never reorder arbitrary edits.
  function measurementIndex(tool, recipe) {
    if (
      tool.effect ||
      !/^(?:filters\.(?:gaussian3d|gaussian|median|mean|maximum|minimum|unsharp|variance)|edit\.invert|process\.(?:sharpen|subtract_background|clahe|enhance_contrast))$/.test(
        tool.code,
      )
    )
      return -1
    const list = recipe?.steps || []
    let i = list.length
    const lastMeasurement =
      /^(?:analyze\.(?:particles|histogram|stack_histogram|measure|plot_profile)|stacks\.z_profile|regions\.(?:stats|trace|readout)|scan\.(?:profile|compare|kinetics))$/
    while (i && lastMeasurement.test(list[i - 1].op) && list[i - 1].enabled !== false) i--
    if (i === list.length) return -1
    if (list[i].op === 'analyze.particles')
      while (
        i &&
        /^(?:binary\.make|threshold\.(?:set|apply|compute))$/.test(list[i - 1].op) &&
        list[i - 1].enabled !== false
      )
        i--
    // A measurement may switch the active source, selection or calibration.
    // These recipes need explicit history editing in the full lab.
    if (
      list
        .slice(i)
        .some(
          (s) =>
            s.image != null ||
            s.roi != null ||
            s.rois != null ||
            s.position ||
            s.calibration ||
            s.regionIndex != null,
        )
    )
      return -1
    if (
      recipe.image != null ||
      recipe.roi != null ||
      recipe.rois != null ||
      recipe.position ||
      recipe.calibration ||
      recipe.regionIndex != null
    )
      return -1
    return i
  }
  function assemble(tool, base, { worked = false, values = {}, scope, beforeMeasurements = false } = {}) {
    const parameters = validate(tool, values)
    if (scope != null && (!tool.scope || !['stack', 'channel', 'slice', 'plane'].includes(scope)))
      throw Error('Check the processing scope for this operation.')
    const recipe = structuredClone(base.recipe || { steps: [] })
    recipe.steps ||= []
    let patch
    if (beforeMeasurements) {
      const index = measurementIndex(tool, recipe)
      if (worked || index < 0)
        throw Error('Use an existing, compatible image with measurements to change the filter order.')
      recipe.steps.splice(index, 0, { op: tool.code, params: parameters, ...(scope ? { scope } : {}) })
      patch = { recipe }
    } else if (worked) {
      if (!base.sources?.length || base.sources.some((s) => !s.sample || s.bytes))
        throw Error('Use a simulated source for an example.')
      const step = last(tool, recipe)
      if (tool.code !== (tool.effect ? step?.effect : step?.op))
        throw Error('This sample belongs to another operation.')
      if (Object.keys(parameters).length) step.params = { ...step.params, ...parameters }
      if (OverlayTools.applies(tool.code) && step.params) {
        for (const k of Object.keys(step.params)) if (!OverlayTools.show(step, k)) delete step.params[k]
      }
      if (tool.code === 'results.edit' && step.params) {
        for (const k of Object.keys(step.params)) if (!ImageTables.show(step, k)) delete step.params[k]
      }
      if (scope != null) step.scope = scope
      patch = { sources: base.sources, recipe }
    } else if (tool.effect) {
      const layer = { kind: 'adjust', effect: tool.code, params: parameters }
      recipe.layers = [...(recipe.layers || []), layer]
      patch = { layers: recipe.layers }
    } else {
      const op = { op: tool.code, params: parameters, ...(scope ? { scope } : {}) }
      // A step inherits the current selection, plane, display and calibration.
      // Keep overlays, masks, display layers and presentation on the recipe.
      const { steps, overlays, cutout, presentation, layers, hideBase, tone, ...before } = recipe
      for (const k of Object.keys(before)) delete recipe[k]
      recipe.steps.push({ ...before, ...op })
      if (tool.code === 'light.tonemap') delete recipe.tone
      if (tool.code === 'image.crop') delete recipe.cutout
      patch = { append: [op] }
      if (tool.code === 'image.crop' && cutout) patch = { recipe }
    }
    const input = ScienceData.imageLab({ sources: base.sources, recipe })
    return { input, patch }
  }
  function summary(result) {
    const active = result.images[result.image]
    const tables = result.tables.map((t, index) => ({
      index,
      name: t.name,
      rows: t.rows.length,
      headers: t.headers.slice(0, 24),
    }))
    const plots = result.plots.map((p, index) => ({ index, title: p.title }))
    return {
      name: active.name,
      shape: active.shape,
      dtype: active.dtype,
      unit: active.calibration?.unit,
      step: result.history?.at(-1)?.message?.slice(0, 180),
      threshold: result.threshold,
      tables,
      plots,
      notes: result.notes?.slice(0, 10).map((note) => String(note).slice(0, 250)),
    }
  }
  return { info, infer, validate, source, assemble, last, summary, measurementIndex }
})()
