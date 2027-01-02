// Visible labels and positions cross the chat boundary. The mapping to actual
// IDs, the saved project, image pixels and worksheet values stay in the editor.
const AssistantEdits = (() => {
  const insert = [
    'add',
    'text',
    'icon',
    'shape',
    'path',
    'bioBrush',
    'illustration',
    'dna',
    'module',
    'connect',
    'diagram',
  ]
  const revise = [
    'move',
    'resize',
    'transform',
    'flip',
    'align',
    'distribute',
    'arrangeGrid',
    'matchSize',
    'set',
    'style',
    'group',
    'textRange',
    'typeset',
    'dnaStyle',
    'protein',
    'replaceText',
    'blockStyle',
    'chartStyle',
    'matchGraphs',
    'curve',
    'parts',
    'appearance',
  ]
  const available = [...insert, ...revise]
  const sketch = 'x y w h rot layerName color stroke weight radius noFill dashed tip'
  const properties =
    'x y w h rot color stroke weight radius noFill layerName text fs family align leading tracking bold italic underline dashed tip hue'
  const extra = {
    diagram: 'action preset values outline x y w h rot layerName step from to at',
    add: 'objects',
    text: 'text x y w h fs color family align leading tracking bold italic underline layerName',
    icon: 'key x y w h layerName hue',
    connect: 'from to kind color weight tip bend dashed layerName',
    shape: 'type values x y w h rot layerName color stroke noFill width',
    bioBrush:
      'action preset palette form smooth follow closed points unit spacing flipY rot x y w h layerName index copy section part values',
    illustration: 'action preset x y w h rot layerName look palette colors weight values wells',
    dna: 'x y w h layerName points unit spacing closed smooth follow duplex',
    path: 'd x y w h color stroke weight noFill cap join layerName',
    protein: 'action model values index',
    parts: 'frame padding keepSize',
    group: 'name tag',
    set: 'values',
    typeset: 'action start end text style baseline',
    style: 'values',
    curve: 'action width profile reverse smooth widthEdits side match',
    appearance: 'action section index values stroke toSection to',
    chartStyle: 'values preset keepBox',
    matchGraphs: 'action x y align layout area columns gap margin',
  }
  const chartProps =
    'palette ratio grid font title titleSize subtitle size legend lineColor background barWidth valueColor valueSize'
  const check = (ok, message) => {
    if (!ok) throw Error(message)
  }
  const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
  const equal = (a, b) => {
    if (a === b) return true
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b))
      return false
    const keys = Object.keys(a)
    return (
      keys.length === Object.keys(b).length && keys.every((k) => Object.hasOwn(b, k) && equal(a[k], b[k]))
    )
  }
  const only = (o, keys) =>
    check(
      isObject(o) && Object.keys(o).every((k) => keys.split(' ').includes(k)),
      'The proposed edit needs settings outside the review tools.',
    )
  const take = (s, n) => String(s ?? '').slice(0, n)
  const num = (n) => Math.round(Number(n) * 10) / 10
  function display(o, lookup) {
    const label =
      o.kind === 'text'
        ? o.text
        : o.layerName ||
          lookup?.(o.key)?.name ||
          (o.chemical && 'Chemical structure') ||
          (o.trace?.illustration && 'Protein structure') ||
          o.parametric?.type ||
          o.ribbon?.preset ||
          o.chart?.title ||
          o.chart?.method ||
          o.kind
    return take(label || o.kind, 100)
  }
  function context(doc, selection = [], contents = doc.things, lookup) {
    const picked = new Set(selection)
    const visible = contents.filter((o) => !o.hidden && (!picked.size || picked.has(o.id)))
    const header = {
      page: take(doc.name, 100),
      width: doc.w,
      height: doc.h,
      units: 'px',
      scope: picked.size ? 'selected' : 'visible',
      total: visible.length,
    }
    const layers = [],
      refs = new Map()
    let budget = 14400
    for (const o of visible) {
      const layer = {
        ref: 'L' + (layers.length + 1),
        kind: o.kind,
        x: num(o.x),
        y: num(o.y),
        w: num(o.w),
        h: num(o.h),
      }
      if (o.locked) layer.locked = true
      if (o.kind === 'text') {
        layer.text = take(o.text, 220)
        if (picked.size === 1 && o.typeset && o.typeset.mode !== 'frame') {
          const { nodes, mode, closed } = TypeLayout.curves.detail(o)
          layer.baseline = { mode, closed, count: nodes?.length, reverse: o.typeset.reverse }
        }
        if (o.text?.length > layer.text.length) layer.truncated = true
      } else if (o.layerName || o.key || o.parametric || o.ribbon || o.chemical || o.trace?.illustration)
        layer.name = display(o, lookup)
      if (picked.size === 1 && AssistantProtein.canEdit(o)) layer.protein = AssistantProtein.summary(o)
      if (o.duplex && picked.size === 1) {
        const { look, sites, ends, single } = o.duplex
        layer.strands = {
          look,
          sites,
          ends: o.closed ? [0, 0, 0, 0] : ends,
          single,
          positions: 'One-based from the beginning of the drawing',
        }
      }
      if (o.ribbon && picked.size === 1) {
        const entry = (t, index) =>
          t.hidden
            ? null
            : {
                index,
                kind: t.kind,
                ...(BioBrush.lines.includes(t.kind)
                  ? {}
                  : {
                      details: BioBrush.outlines(t.kind)
                        .slice(0, 12)
                        .map((p) => p.name),
                    }),
              }
        layer.brush = {
          tracks: o.ribbon.tracks.slice(0, 12).map(entry).filter(Boolean),
          pins: o.ribbon.pins.slice(0, 12).map(entry).filter(Boolean),
        }
      }
      if (o.diagram) {
        const d = o.diagram
        layer.diagram = {
          layout: d.layout,
          style: d.style,
          count: d.steps.length,
          steps: d.steps.slice(0, 20).map((u) => ({ step: u.id, title: take(u.title, 80) })),
        }
      }
      if (picked.size && ArtworkFrame.eligible(o))
        layer.artworkFrame = { custom: !!o.artFrame, cropped: !!o.crop }
      if (picked.size && PathStudio.canPressure(o)) layer.pressure = AssistantStrokes.describe(o)
      const gradients = AssistantGradients.summary(o)
      if (gradients.length) layer.gradients = gradients
      if (o.appearance?.masks?.some((m) => !m.hidden))
        layer.masks = o.appearance.masks.flatMap((m, index) =>
          m.hidden ? [] : [{ index, ...AssistantMasks.summary(m) }],
        )
      if (o.appearance?.effects?.length)
        layer.effects = o.appearance.effects.flatMap((e, index) =>
          e.hidden
            ? []
            : [
                {
                  index,
                  kind: e.kind,
                  opacity: e.opacity,
                  ...(e.kind === 'gradientOverlay'
                    ? { type: e.type, blend: e.blend, stopCount: e.stops.length }
                    : {}),
                  ...(e.range ? { range: e.range } : {}),
                  ...(e.mask && !e.mask.hidden ? { mask: AssistantMasks.summary(e.mask) } : {}),
                },
              ],
        )
      if (o.kind === 'icon') layer.key = take(o.key, 100)
      if (o.kind === 'chart' && o.chart?.method) layer.method = take(o.chart.method, 90)
      for (const k of ['color', 'stroke', 'fs', 'bold', 'align', 'rot', 'weight']) {
        const value = o[k]
        if (value && (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'string'))
          layer[k] = typeof value === 'string' ? take(value, 35) : value
      }
      budget -= JSON.stringify(layer).length + 2
      if (budget < 0 || layers.length === 80) break
      layers.push(layer)
      if (!o.locked) refs.set(layer.ref, o.id)
    }
    const context = JSON.stringify({ ...header, layers, omitted: visible.length - layers.length })
    return { context, refs }
  }
  function guide(editor) {
    const result = {}
    for (const op of available) {
      const desc = editor.description(op)
      const schema = extra[op]?.split(' ') || desc.options
      const item = {
        details: desc.description,
        options: schema,
        targets: insert.includes(op) ? 'Creates new layers' : 'Requires ids with L references or @aliases',
      }
      if (desc.example?.options) {
        item.example = Object.fromEntries(
          Object.entries(desc.example.options).filter(([k]) => schema.includes(k)),
        )
      }
      if (op === 'set' || op === 'style') {
        item.fields = properties.split(' ')
        item.example = { values: op === 'set' ? { layerName: 'Panel A' } : { color: '#196D75', fs: 20 } }
      }
      if (op === 'diagram') {
        item.targets =
          'Insert without ids. To edit, pass one L reference in ids and action step, move, add, update, link, unlink or automatic.'
        item.example = { preset: 'vision', values: { style: 'solid' } }
        item.layouts = desc.layouts
        item.presets = desc.presets.map((p) => p.id)
        item.format =
          'values.steps accepts strings or objects with title, note, time, lane and icon. Use auto IDs s1, s2, … and optional values.links as [from,to,label]. Or pass outline as arrow text.'
      }
      if (op === 'connect') item.example = { from: 'L1', to: '@label', kind: 'arrow' }
      if (op === 'chartStyle') {
        const { schema, presets } = editor.ScienceData.styleGuide({ schema: true })
        item.fields = Object.fromEntries(chartProps.split(' ').map((k) => [k, schema.properties[k]]))
        item.presets = presets
      }
      if (op === 'matchGraphs')
        item.details =
          'Align plotting areas of 2–24 individual scientific graphs. Use none or union for x and y. Choose keep, row, column or grid for layout. Share axes only in comparable units. Use action detach to restore independent limits.'
      if (op === 'group') item.example = { name: 'Panel A' }
      if (op === 'add') {
        item.objectFields = sketch.split(' ')
        item.details =
          'Insert one to twelve rect, ellipse, arrow or line objects with kind, x, y, w, h. For lines, w and h are differences between endpoints.'
        item.example = {
          objects: [{ kind: 'rect', x: 30, y: 20, w: 120, h: 46, color: '#674CD8', radius: 8 }],
        }
      }
      if (op === 'parts') {
        item.details =
          'Adjust the frame of selected icons. Use frame expand, fit or original. Padding is 0–50% with expand or fit. For a page crop, keepSize must be true.'
        item.example = { frame: 'expand', padding: 2 }
      }
      if (op === 'illustration') {
        item.targets = 'Insert without ids. Use action update with one selected item.'
        item.details =
          'Adjust a biological illustration. On plates, wells maps A1 or B2:C4 to a hex color. On a tube, values.level is height in percent and values.opening is the lid angle.'
        item.example = { preset: 'bio_plate96', wells: { 'A1:B2': '#007778' } }
      }
      if (op === 'protein') {
        item.targets = 'One selected protein illustration with editable display settings.'
        item.details =
          'Use action update with model to switch the foreground to an included number. Use values for camera, style and colors. values.compare accepts mode off/one/palette, width, color, match flag to color the foreground by model and stroke solid/dash/dot. action modelInk requires a visible model line number and values {color}. For an existing visible volume use values.density for mode, level, axis, slice, color or opacity. For protein labels use addLabel with text plus key and position (one-based within a chain) or component, updateLabel with a zero-based index and changed values (text, size, color, x/y fractions, paper, marker, leader, auto), or arrangeLabels. Use explicit targets supplied by the user.'
        item.fields = AssistantProtein.allowed
        item.example = { action: 'update', values: { style: 'ribbon', yaw: 25 } }
      }
      if (op === 'bioBrush') {
        item.targets =
          'Insert without ids. Edit a single repeat using action editCopy or resetCopy and one selected layer.'
        item.details =
          'Find brushes by preset. Use zero-based index (track) and copy to override one motif with values such as color, size or turn. For contour changes, use action reshape with section tracks or pins, index, zero-based part from details, optional copy, and values {fill, stroke, width, transform:{scale:[sx,sy],rotate,pivot}}. Use pivot first for tails, center for heads. Use resetShape on a part to restore defaults.'
      }
      if (op === 'dnaStyle') {
        item.details =
          'Use paint, arch or reset for local display settings on one selected DNA drawing. Set strand to A, B or both and from, to to one-based inclusive path positions. Use values with paint, amount with arch. Do not change letters or request a new drawing.'
        const { marks, ranges, paint, arch, examples } = StrandDetails.guide()
        Object.assign(item, { marks, ranges, paint, arch, example: examples[0] })
      }
      if (op === 'typeset') {
        item.details =
          'Insert letters or units with action insert and text. Omit start to append, or replace [start,end). To format existing characters use action range, start, end and style. Indices count UTF-16 code units. Use textRange for bold, italic, underline or script. Never guess offsets in omitted text.'
        item.baseline =
          'For a selected label use action baseline with baseline {action:preset,mode:arc|wave|bend} plus optional sweep (arc degrees) or cycles (wave). On a curved label use baseline.action reverse or move, smooth, corner, split, delete with zero-based index. Move with delta [dx,dy] in pixels and handle anchor, in or out. Do not guess missing points.'
        item.fields = [...TypeLayout.markKeys]
        item.example = { action: 'insert', text: 'µm²', start: 8, end: 12 }
      }
      if (op === 'curve') Object.assign(item, AssistantStrokes.guide())
      if (op === 'appearance') {
        item.details =
          'Add or update one live effect. Use section effects and an exact kind in values. For update supply a zero-based index. Values only affect display. Set values.range to limit this effect to one range or null to remove the restriction.'
        item.overlay =
          'Use kind gradientOverlay with type linear, radial, conical, diamond, square, mirror or spiral. Use start and end as [x,y] fractions. Stops are ordered [position, hex, opacity, optional midpoint] from 0 to 1. Omit stops for revisions that should keep the existing colors.'
        item.gradient = GradientEdit.guide
        item.range = EffectRange.guide
        item.masks = AssistantMasks.guide
        item.kinds = Object.keys(Appearance.effects)
        item.example = {
          action: 'add',
          section: 'effects',
          values: { kind: 'levels', channels: { rgb: [0.02, 0.96, 1.1, 0, 1] } },
        }
      }
      if (op === 'shape')
        item.details = 'Insert a parametric shape. Use find with section shape to choose type.'
      result[op] = item
    }
    return result
  }
  function catalog(editor) {
    return editor
      .toolRows()
      .filter((v) => ['icon', 'brush', 'shape'].includes(v.section))
      .map((v) => ({
        id: v.id,
        title: v.title,
        section: v.section,
        group: v.group,
        tags: take(v.tags, 220),
        options: v.mcp.options,
      }))
  }
  // Convert ephemeral references only at the last possible moment. Reject
  // nested file, canvas and source fields even if a model supplies valid JSON.
  function validate(editor, commands, refs) {
    check(
      Array.isArray(commands) && commands.length > 0 && commands.length <= 48,
      'Ask for between one and 48 edits at a time.',
    )
    check(JSON.stringify(commands).length <= 30000, 'Try a smaller set of changes.')
    editor.safeOptions(commands)
    const reserved = new Set()
    const resolve = (ref) => {
      if (refs.has(ref)) return refs.get(ref)
      if (typeof ref === 'string' && ref.startsWith('@') && reserved.has(ref.slice(1))) return ref
      throw Error('A proposal references a missing or locked layer. Select the objects and ask again.')
    }
    function checkValues(value, depth = 0) {
      check(depth <= 6, 'The proposed settings are too deeply nested.')
      if (typeof value === 'string')
        check(
          value.length <= 1200 && !/^(?:data|blob|file|https?|javascript):/i.test(value.trim()),
          'Long text, files and web addresses cannot be supplied as settings.',
        )
      if (Array.isArray(value)) check(value.length <= 160, 'Use a smaller selection or simpler drawing.')
      if (value && typeof value === 'object')
        for (const [k, v] of Object.entries(value)) {
          check(
            ![
              'src',
              'bytes',
              'id',
              'hidden',
              'locked',
              'imageLab',
              'vector',
              'trace',
              'scriptSrc',
              'sheets',
              'chart',
              'parts',
              'group',
              'url',
              'file',
              'image',
            ].includes(k),
            'The proposed edit contains a protected property.',
          )
          checkValues(v, depth + 1)
        }
    }
    return commands.map((cmd) => {
      only(cmd, 'op options ids as')
      const { op, ids, as } = cmd
      check(available.includes(op), 'Only layout, labeling, style and drawing changes are supported here.')
      const options = structuredClone(cmd.options ?? {})
      only(options, extra[op] || editor.description(op).options.join(' '))
      checkValues(options)
      const item = { op, options }
      if (op === 'diagram') {
        check(
          ['insert', 'step', 'move', 'add', 'update', 'link', 'unlink', 'automatic'].includes(
            options.action ?? 'insert',
          ),
          'Use the diagram editor to replace or separate this diagram.',
        )
        if (options.action && options.action !== 'insert')
          check(Array.isArray(ids) && ids.length === 1, 'Select one diagram to edit.')
      }
      if (op === 'typeset') {
        check(
          ['insert', 'range', 'baseline'].includes(options.action),
          'Insert text, format a range or edit the baseline in a review.',
        )
        if (options.action === 'baseline') {
          only(options, 'action baseline')
          const v = options.baseline
          check(
            isObject(v) &&
              ['preset', 'reverse', 'move', 'smooth', 'corner', 'split', 'delete'].includes(v.action),
            'Choose a preset or edit an existing point.',
          )
          if (v.action === 'move')
            check(
              Array.isArray(v.delta) &&
                v.delta.length === 2 &&
                v.delta.every((n) => Number.isFinite(n) && Math.abs(n) <= 5000),
              'Use a pixel delta up to 5,000 px for a baseline move.',
            )
        } else if (options.action === 'insert') {
          only(options, 'action start end text')
          check(
            typeof options.text === 'string' &&
              options.text.length &&
              options.text.length <= 120 &&
              !/[\r\n\t]/.test(options.text),
            'Insert up to 120 characters on one line.',
          )
        } else {
          only(options, 'action start end style')
          only(options.style, TypeLayout.markKeys.join(' '))
          check(
            Object.keys(options.style).length &&
              Number.isInteger(options.start) &&
              Number.isInteger(options.end),
            'Supply the style and the exact range of letters.',
          )
        }
      }
      if (op === 'curve') {
        check(Array.isArray(ids) && ids.length > 0 && ids.length <= 48, 'Select up to 48 strokes.')
        PathStudio.validatePressure(options, true)
      }
      if (op === 'appearance' && options.action === 'gradient') GradientEdit.validate(options)
      else if (op === 'appearance' && AssistantMasks.accepts(options)) AssistantMasks.validate(options)
      else if (op === 'appearance') {
        only(options, 'action section index values')
        check(
          options.section === 'effects' &&
            ['add', 'update'].includes(options.action) &&
            isObject(options.values),
          'Only add or revise a display effect through review.',
        )
        if (options.action === 'update')
          check(
            Number.isInteger(options.index) && options.index >= 0 && options.index < 16,
            'Choose an effect to revise.',
          )
        if (options.action === 'add')
          check(options.index == null, 'New effects are placed at the top of the stack.')
        check(
          typeof options.values.kind === 'string' && Object.hasOwn(Appearance.effects, options.values.kind),
          'Choose an effect kind.',
        )
        check(!Object.hasOwn(options.values, 'mask'), 'Specify the mask change separately.')
        Appearance.effect(options.values)
      }
      if (op === 'dnaStyle') {
        check(Array.isArray(ids) && ids.length === 1, 'Select one DNA drawing to edit.')
        check(
          ['paint', 'arch', 'reset'].includes(options.action),
          'Use Strand studio for whole-brush changes.',
        )
        check(['A', 'B', 'both'].includes(options.strand), 'Name the strand to edit.')
        StrandDetails.revise({ sites: 180 }, options)
      }
      if (op === 'parts') {
        check(Array.isArray(ids) && ids.length > 0 && ids.length <= 24, 'Select 1–24 unlocked icons.')
        check(
          ['expand', 'fit', 'original'].includes(options.frame),
          'Choose expand, fit or original for the icon frame.',
        )
        check(
          options.padding == null ||
            (options.frame !== 'original' &&
              Number.isFinite(options.padding) &&
              options.padding >= 0 &&
              options.padding <= 50),
          'Use 0–50% padding for expand or fit.',
        )
        check(
          options.keepSize == null || typeof options.keepSize === 'boolean',
          'Choose whether to keep the size on the page.',
        )
      }
      if (op === 'protein') {
        check(Array.isArray(ids) && ids.length === 1, 'Select one protein illustration.')
        AssistantProtein.validate(options)
      }
      const artwork = op === 'illustration' || op === 'bioBrush'
      if (artwork) {
        const actions =
          op === 'illustration'
            ? ['insert', 'update']
            : ['insert', 'editCopy', 'resetCopy', 'reshape', 'resetShape']
        check(actions.includes(options.action ?? 'insert'), 'Use the artwork editor for this change.')
        if (options.action && options.action !== 'insert') {
          check(Array.isArray(ids) && ids.length === 1, 'Select one drawing to edit.')
          if (op === 'illustration') only(options, 'action look palette colors weight values wells')
          else if (['reshape', 'resetShape'].includes(options.action)) {
            only(options, 'action index copy section part values')
            check(Number.isInteger(options.part) && options.part >= 0, 'Choose one motif detail.')
            if (options.action === 'reshape')
              only(options.values, 'point transform nodes closed fill stroke width')
          } else only(options, 'action index copy values')
        } else if (op === 'bioBrush')
          only(
            options,
            'action preset palette form smooth follow closed points unit spacing flipY rot x y w h layerName',
          )
      }
      if (
        !insert.includes(op) ||
        ((op === 'diagram' || artwork) && options.action && options.action !== 'insert')
      ) {
        check(
          Array.isArray(ids) && ids.length && ids.length <= 100,
          'The proposal needs explicit layer references.',
        )
        item.ids = ids.map(resolve)
      } else
        check(
          ids == null || (Array.isArray(ids) && !ids.length),
          'New artwork does not accept existing layer IDs.',
        )
      if (op === 'add') {
        check(
          Array.isArray(options.objects) && options.objects.length > 0 && options.objects.length <= 12,
          'Draw up to twelve simple objects per step.',
        )
        for (const o of options.objects) {
          only(o, 'kind ' + sketch)
          check(
            ['rect', 'ellipse', 'arrow', 'line'].includes(o.kind) &&
              ['x', 'y', 'w', 'h'].every((k) => Number.isFinite(o[k])),
            'Use simple shapes with x, y, w and h.',
          )
        }
      }
      if (op === 'set' || op === 'style') only(options.values, properties)
      if (op === 'chartStyle' && options.values) only(options.values, chartProps)
      if (op === 'matchGraphs')
        check(
          ['x', 'y'].every((k) => ['none', 'union'].includes(options[k] ?? 'none')),
          'Use the graph editor to narrow axis limits.',
        )
      if ((op === 'align' && options.key != null) || op === 'matchSize') options.key = resolve(options.key)
      if (op === 'connect') {
        options.from = resolve(options.from)
        options.to = resolve(options.to)
      }
      if (as != null) {
        check(editor.validId(as) && !reserved.has(as), 'Use distinct, short names for new objects.')
        reserved.add(as)
        item.as = as
      }
      return item
    })
  }
  function changes(before, after, refs, lookup) {
    const existing = new Map(before.things.map((o) => [o.id, o]))
    const exposed = new Set(refs.values())
    const changes = []
    const { things: old, ...prior } = before,
      { things: latest, ...next } = after
    check(
      equal(prior, next),
      'A linked change affects another page or the underlying data. Edit those items directly.',
    )
    let added = 0
    for (const o of latest) {
      const prior = existing.get(o.id)
      if (!prior) {
        check(++added <= 80 && !o.hidden && !o.locked, 'Try adding fewer objects.')
        changes.push({ id: o.id, name: display(o, lookup), added: true, kind: o.kind })
        continue
      }
      existing.delete(o.id)
      if (equal(prior, o)) continue
      const fields = Array.from(new Set([...Object.keys(prior), ...Object.keys(o)])).filter(
        (k) => !equal(o[k], prior[k]),
      )
      const link =
        Routes.line(o) &&
        [o.from, o.to].some((k) => exposed.has(k)) &&
        fields.every((k) => ['x', 'y', 'w', 'h', 'rx', 'ry', 'route'].includes(k))
      check(
        !prior.hidden && !prior.locked && (exposed.has(o.id) || link),
        'The change would also affect a linked, hidden or unselected layer. Include linked objects or edit them separately.',
      )
      changes.push({
        id: o.id,
        name: display(o, lookup),
        kind: o.kind,
        fields,
        linked: !!link && !exposed.has(o.id),
        ...(fields.includes('text') ? { previous: take(prior.text, 120) } : {}),
      })
    }
    check(existing.size === 0, 'Review proposals cannot remove artwork.')
    check(changes.length, 'The figure already matches this proposal.')
    return changes
  }
  function plan(engine, doc, commands, refs, lookup) {
    const editor = engine.author
    const steps = validate(editor, commands, refs)
    const source = engine.validate(doc)
    const preview = new Map()
    for (const step of steps)
      if (step.op === 'protein') {
        check(refs.size === 1, 'Select one protein illustration.')
        AssistantProtein.onLayer(
          source.things.find((o) => o.id === step.ids[0]),
          step.options,
        )
      } else if (
        step.op === 'appearance' &&
        (step.options.action === 'gradient' || AssistantMasks.accepts(step.options))
      ) {
        for (const id of step.ids) {
          const o = preview.get(id) || source.things.find((o) => o.id === id)
          if (step.options.action !== 'gradient') AssistantMasks.onLayer(o, step.options)
          const next = { ...o }
          Appearance.edit(next, step.options)
          preview.set(id, next)
        }
      } else if (step.op === 'appearance' && step.options.action === 'update') {
        for (const id of step.ids) {
          const e = source.things.find((o) => o.id === id)?.appearance?.effects?.[step.options.index]
          check(
            e && !e.hidden && e.kind === step.options.values.kind,
            'Choose a visible effect of the same kind to revise.',
          )
        }
      }
    const fit = steps.some((s) => s.op === 'parts' && ['fit', 'expand'].includes(s.options.frame))
    const palette = fit && !engine.paletteSource ? engine.graphics?.().paletteSource : undefined
    const result = editor.edit(source, steps, [], palette)
    const before = engine.validate(source)
    return { ...result, changes: changes(before, result.doc, refs, lookup) }
  }
  return { context, guide, catalog, validate, plan, available }
})()
