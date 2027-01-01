// Camera and display edits for a selected illustration. Never put source
// paths, extra groups, map samples or a hidden model into the chat prompt.
const AssistantProtein = (() => {
  const M = ProteinArt.models
  const allowed =
    'style mode palette framing base helix loop sheet ink yaw pitch roll twist depth light edge fit perspective smooth size helixWidth sheetWidth ribbonWidth coilWidth cutaway cutAngle softness lamp core coreSize envelopeMode far near compare density'.split(
      ' ',
    )
  const check = (v, m = 'Choose a display setting for the selected protein drawing.') => {
    if (!v) throw Error(m)
  }
  const keys = (o, list) =>
    check(
      o &&
        typeof o === 'object' &&
        !Array.isArray(o) &&
        Object.keys(o).length &&
        Object.keys(o).every((k) => list.includes(k)),
    )
  const shown = (o) => o.trace.illustration.comparison?.rows.map((r) => r.model) || []
  const canEdit = (o) => o && !o.hidden && !o.locked && !o.parts && !o.partSets && !!o.trace?.drawing
  function summary(o) {
    const t = o.trace,
      v = t.view
    const models = shown(o)
    return {
      style: v.style,
      model: t.drawing.model,
      ...(t.illustration.labels?.length
        ? { labelNumbers: t.illustration.labels.map((z) => z.index + 1) }
        : {}),
      mode: v.mode,
      yaw: v.yaw,
      pitch: v.pitch,
      roll: v.roll,
      ...(models.length ? { lines: models, comparison: v.compare?.mode } : {}),
      ...(v.density && !v.density.hidden ? { map: v.density.mode } : {}),
      ...(v.style === 'envelope' ? { cutaway: v.cutaway || 0 } : {}),
    }
  }
  function validate(options) {
    const { action, model, values } = options
    if (['addLabel', 'updateLabel', 'arrangeLabels'].includes(action)) {
      check(model == null)
      if (action === 'arrangeLabels') {
        check(options.index == null && values == null)
        return
      }
      if (action === 'addLabel') {
        check(options.index == null)
        ProteinLabels.read([values])
      } else {
        check(Number.isInteger(options.index) && options.index >= 0 && options.index < ProteinLabels.max)
        keys(values, ['text', 'size', 'color', 'x', 'y', 'auto', 'leader', 'marker', 'paper'])
        ProteinLabels.change({ labels: [{ key: 'A', position: 1, text: 'A', x: 0.5, y: 0.5 }] }, null, {
          ...options,
          index: 0,
        })
      }
      return
    }
    check(options.index == null)
    check(['update', 'modelInk'].includes(action), 'Use a camera or style edit for a protein drawing.')
    if (model != null) M.list([model])
    if (action === 'modelInk') {
      check(model != null)
      keys(values, ['color'])
      M.style({ color: values.color })
      return
    }
    check(model != null || values)
    if (values == null) return
    keys(values, allowed)
    if (values.compare != null) keys(values.compare, ['mode', 'color', 'width', 'stroke', 'match'])
    if (values.density != null)
      keys(values.density, [
        'mode',
        'level',
        'axis',
        'from',
        'to',
        'slice',
        'spacing',
        'position',
        'color',
        'width',
        'opacity',
      ])
    for (const [k, v] of Object.entries(values))
      if (k !== 'compare' && k !== 'density') check(typeof v === 'number' || typeof v === 'string')
  }
  function onLayer(o, options) {
    check(canEdit(o), 'Select one editable protein drawing without individual path overrides.')
    const { model, values, action } = options
    if (ProteinLabels.actions.includes(action)) {
      const rows = ProteinLabels.change(o.trace.view, o.trace.drawing, options)
      const list = o.trace.illustration.labels || []
      if (action === 'updateLabel')
        check(
          list.some((t) => t.index === options.index),
          'Choose a visible label on this drawing.',
        )
      if (action === 'arrangeLabels') check(list.length, 'Choose a drawing with visible labels.')
      return rows
    }
    if (model != null) {
      const ids = M.ids(o.trace.drawing)
      check(
        ids.includes(model) && !o.trace.view.compare?.overrides?.some((t) => t.model === model && t.hidden),
        'Choose a model included in the drawing and enabled in Models.',
      )
      if (action === 'modelInk')
        check(shown(o).includes(model), 'Choose a visible comparison line behind the foreground model.')
    }
    if (values?.density)
      check(
        o.trace.view.density && !o.trace.view.density.hidden,
        'Select a protein drawing with a visible map.',
      )
  }
  const clean = (q) =>
    String(q)
      .toLowerCase()
      .trim()
      .replace(/[.!]+$/, '')
      .replace(/\s+/g, ' ')
      .replace(/^(?:(?:can|could|would) you )?(?:please )?/, '')
      .replace(/^(?:now |then |and )/, '')
  const labelIntent = (s) =>
    s.length < 225 &&
    /^(?:label (?:protein )?(?:chain|component|ligand)|(?:rename|set|move|hide|show|arrange|space|colou?r|make|place) (?:all )?protein labels?\b)/.test(
      s,
    ) &&
    !/[?;→]|->|\b(?:except|don['’]t|not|save|remove|delete|without)\b/.test(s)
  function labelCommand(raw, ink, colors) {
    const s = raw
      .trim()
      .replace(/^(?:(?:can|could|would) you )?(?:please )?/i, '')
      .replace(/^(?:now |then |and )/i, '')
      .replace(/[.!]+$/, '')
    const m =
      /^label (?:protein )?(?:chain ([a-z0-9._:+-]{1,24}) (?:at )?(?:position )?(\d+)|(?:ligand|component) #?(\d+)) (?:as |with )?["“'‘]([^"”“]{1,70})["”'’]$/i.exec(
        s,
      )
    if (m)
      return {
        action: 'addLabel',
        values: { ...(m[3] ? { component: +m[3] } : { key: m[1], position: +m[2] }), text: m[4] },
      }
    if (/^(?:arrange|space) (?:all )?protein labels(?: automatically)?$/i.test(s))
      return { action: 'arrangeLabels' }
    const update = (n, values) => ({ action: 'updateLabel', index: +n - 1, values })
    let match
    if ((match = /^rename protein label (\d+) (?:to )?["“'‘]([^"”“]{1,70})["”'’]$/i.exec(s)))
      return update(match[1], { text: match[2] })
    if ((match = /^place protein label (\d+) automatically$/i.exec(s)))
      return update(match[1], { auto: true })
    if ((match = /^set protein label (\d+) size to (\d+(?:\.\d+)?)$/i.exec(s)))
      return update(match[1], { size: +match[2] })
    if (
      (match = /^(?:place|move) protein label (\d+) (?:at|to) (\d+(?:\.\d+)?)%,?\s*(\d+(?:\.\d+)?)%$/i.exec(
        s,
      ))
    )
      return update(match[1], { x: +match[2] / 100, y: +match[3] / 100 })
    if (
      (match = /^(?:make|colou?r|set) protein label (\d+) (?:to |in )?([a-z0-9# ]+)$/i.exec(
        s.toLowerCase(),
      )) &&
      (colors.includes(match[2]) || /^#(?:[a-f0-9]{6}|[a-f0-9]{3})$/.test(match[2]))
    )
      return update(match[1], { color: ink(match[2]) })
  }
  function intent(q) {
    const s = clean(q)
    if (labelIntent(s)) return true
    return (
      s.length < 260 &&
      /^(?:switch|turn|rotate|show|view|display|highlight|use|make|change|set|colou?r|compare|overlay|draw|bring|put|hide|move|turn off)\b/.test(
        s,
      ) &&
      /\b(?:protein|3d (?:view|drawing|camera)|(?:model|state) (?:#?\d+|comparison|lines?)|model[s]? (?:together|by colou?r)|comparison lines?|other models?|all models?|(?:foreground|current) model|foreground by model|map (?:level|slice|threshold|as)|density map|envelope cutaway)\b/.test(
        s,
      ) &&
      !/[?;→]|->|\b(?:except|don['’]t|not|save|remove|delete|without)\b/.test(s)
    )
  }
  const degrees = '(-?\\d+(?:\\.\\d+)?)\\s*(?:°|degrees?)?'
  function command(s, v, ink, colors) {
    const update = (values) => ({ action: 'update', values })
    const compare = (values) => update({ compare: values })
    const density = (values) => update({ density: values })
    let m
    if (/^(?:colou?r|set|shade) (?:the )?foreground by model$/.test(s)) return compare({ match: true })
    if (
      (m = s.match(
        /^(?:show|display|use) (?:only (?:the )?(?:model|state) #?(\d+)|(?:the )?(?:model|state) #?(\d+) only)$/,
      ))
    ) {
      return {
        action: 'update',
        model: +(m[1] || m[2]),
        ...(v.compare ? { values: { compare: { mode: 'off' } } } : {}),
      }
    }
    if (
      (m = s.match(
        /^(?:(?:switch|change|move|set)(?: the (?:foreground|protein))? to|(?:show|view|display|use|bring|put)) (?:the )?(?:model|state) #?(\d+)(?: in (?:the )?(?:front|foreground)| to the front)?$/,
      ))
    )
      return { action: 'update', model: +m[1] }
    if (
      /^(?:show|display|use) (?:only )?(?:the )?(?:foreground|current) model(?: only)?$|^(?:hide|turn off) (?:the )?(?:comparison lines|other models|model comparison)$/.test(
        s,
      )
    )
      return compare({ mode: 'off' })
    if (
      /^(?:overlay|compare|show|display) (?:the |all |other )?models(?: together| by colou?r| in (?:different )?colou?rs)?$|^(?:use|show) (?:a )?(?:colou?rful|colou?red) comparison lines$/.test(
        s,
      )
    )
      return compare({ mode: 'palette' })
    if (
      (m = s.match(
        /^(?:use|show|draw) (dashed|solid|dotted) (?:model|comparison) lines$|^(?:make|set) (?:the )?(?:model|comparison) lines (?:to )?(dashed|solid|dotted)$/,
      ))
    )
      return compare({
        stroke: { dashed: 'dash', dotted: 'dot', solid: 'solid' }[m[1] || m[2]],
        ...(v.compare?.mode && v.compare.mode !== 'off' ? {} : { mode: 'one' }),
      })
    if ((m = s.match(/^(?:set|change) (?:the )?(?:model|comparison) line width to (\d+(?:\.\d+)?)$/)))
      return compare({ width: +m[1] })
    if (
      (m = s.match(
        /^(?:make|colou?r|set|paint) (?:the )?(comparison lines|other models|protein|model #?\d+|state #?\d+|density map) (?:to |in )?([a-z0-9# ]+)$/,
      )) &&
      (colors.includes(m[2]) || /^#(?:[a-f0-9]{6}|[a-f0-9]{3})$/.test(m[2]))
    ) {
      const color = ink(m[2])
      if (m[1] === 'protein')
        return update({
          mode: 'one',
          base: color,
          ...(v.compare?.match ? { compare: { match: false } } : {}),
        })
      if (m[1] === 'density map') return density({ color })
      if (/\d/.test(m[1])) return { action: 'modelInk', model: +m[1].match(/\d+/)[0], values: { color } }
      return compare({ mode: 'one', color })
    }
    if (
      (m = s.match(
        /^(?:use|show|draw|set|display|change|make) (?:this |the |a )?(?:(?:protein|protein style) (?:as |to |into )?(?:a )?([a-z]+)|([a-z]+) (?:for (?:the )?)?protein)(?: style)?$/,
      ))
    ) {
      const style =
        { line: 'trace', lines: 'trace', ribbons: 'ribbon', tubes: 'tube', cartoons: 'cartoon' }[
          m[1] || m[2]
        ] ||
        m[1] ||
        m[2]
      if (Object.hasOwn(ProteinArt.styles, style)) return update({ style })
    }
    if (
      (m = s.match(
        new RegExp(
          '^(?:set|change) (?:the )?(?:protein|3d (?:camera|view)) (yaw|pitch|roll|twist) to ' +
            degrees +
            '$',
        ),
      ))
    )
      return update({ [m[1]]: +m[2] })
    if (
      (m = s.match(
        new RegExp(
          '^(?:turn|rotate) (?:the |this )?(?:protein|3d (?:drawing|view)) (left|right|up|down) (?:by )?' +
            degrees +
            '$',
        ),
      ))
    ) {
      const key = ['left', 'right'].includes(m[1]) ? 'yaw' : 'pitch'
      const sign = ['right', 'down'].includes(m[1]) ? 1 : -1
      const angle = v[key] + +m[2] * sign
      return update({ [key]: (((angle % 360) + 540) % 360) - 180 })
    }
    if (
      (m = s.match(
        /^(?:set|change|make) (?:the )?(?:protein|envelope) cutaway (?:to )?(\d+(?:\.\d+)?)\s*%$/,
      ))
    )
      return update({ style: 'envelope', cutaway: +m[1] / 100 })
    if (
      (m = s.match(
        /^(?:show|set|draw|display|change) (?:the )?(?:density )?map (?:as |to )(?:a )?(mesh|wire mesh|contours|slice|solid|outline|surface|solid surface)$/,
      ))
    )
      return density({ mode: m[1].split(' ').at(m[1] === 'solid surface' ? 0 : -1) })
    if (
      (m = s.match(
        /^(?:set|change|move) (?:the )?(?:density )?map (level|threshold|slice|opacity) to (\d+(?:\.\d+)?)\s*%$/,
      ))
    )
      return density({
        [m[1] === 'threshold' ? 'level' : m[1]]: +m[2] / 100,
        ...(m[1] === 'slice' ? { mode: 'slice' } : {}),
      })
  }
  function suggest(c, q, env, ink, colors) {
    const question = /\?/.test(q)
    if (!intent(question ? q.replace(/\?/g, '') : q)) return
    const ref = c.layers?.[0]?.ref
    const o = env.doc?.things.find((t) => t.id === env.refs?.get(ref))
    if (c.scope !== 'selected' || c.omitted || c.layers.length !== 1 || !o?.trace?.drawing) return
    const note = (text) => ({ text, used: true })
    if (question)
      return note(
        'Use 3D view to adjust this illustration. Name a model or a camera angle for a proposed change.',
      )
    if (!canEdit(o)) return note('Select one unlocked protein drawing without individual path overrides.')
    const label = labelIntent(clean(q))
    const options = label ? labelCommand(q, ink, colors) : command(clean(q), o.trace.view, ink, colors)
    if (label && !options && /^(show|hide) protein label/.test(clean(q)))
      return note('Open the Labels tab in 3D view, choose the label and use Show label or Hide label.')
    if (label && !options)
      return note(
        'Try “Label chain A position 27 as "Loop"” or “Arrange protein labels”. Positions count from 1 on each chain.',
      )
    if (!options)
      return note('Try “Show the protein as a ribbon”, “Switch to model 2” or “Show the map as a mesh”.')
    try {
      validate(options)
      const rows = onLayer(o, options)
      if (label) {
        const next = ProteinArt.project(o.trace.drawing, { ...o.trace.view, labels: rows })
        if (
          options.action === 'addLabel' &&
          !next.illustration.labels?.some((t) => t.index === rows.length - 1)
        )
          return note(
            'That target is outside the visible drawing. Pick another position or change the view first.',
          )
        if (
          JSON.stringify(ProteinLabels.read(next.illustration.labels || [], null, true)) ===
          JSON.stringify(o.trace.illustration.labels || [])
        )
          return note('The visible labels already match this request.')
      }
      const w = options.values
      if (w && options.action === 'update') {
        const v = o.trace.view
        ProteinArt.style(
          {
            ...v,
            ...w,
            ...(w.compare ? { compare: { ...v.compare, ...w.compare } } : {}),
            ...(w.density ? { density: { ...v.density, ...w.density } } : {}),
          },
          o.trace.drawing,
        )
      }
    } catch (e) {
      return note(e.message)
    }
    const summary = label
      ? options.action === 'arrangeLabels'
        ? 'the position of each protein label'
        : options.action === 'addLabel'
          ? 'the new protein label'
          : 'protein label ' + (options.index + 1)
      : options.action === 'modelInk'
        ? 'the new line color for model ' + options.model
        : options.model
          ? 'model ' + options.model + ' in the foreground'
          : options.values.compare
            ? 'the model comparison'
            : options.values.density
              ? 'the map view'
              : 'the protein illustration'
    return {
      text: 'Review ' + summary + '.',
      used: true,
      commands: [{ op: 'protein', ids: [ref], options }],
    }
  }
  return { suggest, summary, validate, onLayer, intent, canEdit, allowed }
})()
