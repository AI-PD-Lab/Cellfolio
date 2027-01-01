// Named steps reference the original layers on one artboard. Neither playback
// nor export changes the source artwork. New and hidden layers stay out until
// the author explicitly includes them and makes them visible on the page.
const Storyboard = (() => {
  const maxSteps = 60,
    maxLayers = 1500
  const transitions = ['cut', 'fade', 'rise', 'slide', 'zoom', 'draw']
  const orders = ['smart', 'reading', 'horizontal', 'vertical', 'stack', 'selection', 'first', 'layers']
  const modes = ['reveal', 'isolate', 'focus', 'draw', 'enter', 'exit', 'path']
  const poseFields = ['dx', 'dy', 'scale', 'angle', 'opacity', 'drawTo']
  const fields = ['name', 'holdMs', 'transition', 'transitionMs', 'ease', 'direction', 'travel']
  const valid = (ok, why) => {
    if (!ok) throw Error(why)
  }
  const object = (v, keys) =>
    valid(
      v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).every((k) => keys.includes(k)),
      'Check the options for this step.',
    )
  const key = (v) => {
    valid(
      typeof v === 'string' &&
        /^[\w-]{1,80}$/.test(v) &&
        !['__proto__', 'prototype', 'constructor'].includes(v),
      'Use a short step or layer ID.',
    )
    return v
  }
  const visible = (o) => !o.hidden && !o.maskLayer && !o.folioHidden && o.opacity !== 0
  function content(d) {
    if (!d.things.some((o) => o.clips)) return d.things.filter(visible)
    const bound = LayerClips.bind(d.things)
    return d.things.filter((_, i) => visible(bound[i]))
  }
  const num = (v, min, max, field, integer = false) => {
    valid(
      Number.isFinite(v) && (!integer || Number.isInteger(v)) && v >= min && v <= max,
      field + ' must be ' + (integer ? 'a whole number ' : '') + 'between ' + min + ' and ' + max + '.',
    )
    return v
  }
  const choice = (v, options) => {
    valid(options.includes(v), 'Choose ' + options.join(', ') + '.')
    return v
  }
  const name = (v) => {
    valid(
      typeof v === 'string' && v.trim().length && v.length <= 100 && !/[\u0000-\u001f]/.test(v),
      'Name the step using 1–100 characters.',
    )
    return v.trim()
  }
  function timing(v) {
    return {
      holdMs: num(v.holdMs ?? 1200, 50, 60000, 'Hold time (ms)', true),
      transition: choice(v.transition ?? 'fade', transitions),
      transitionMs: num(v.transitionMs ?? 400, 0, 5000, 'Transition time (ms)', true),
      ease: choice(v.ease ?? 'smooth', ['smooth', 'linear', 'in', 'out', 'sine']),
      ...(v.direction == null ? {} : { direction: num(v.direction, -360, 360, 'Slide direction') }),
      ...(v.travel == null || v.travel === 0 ? {} : { travel: num(v.travel, 0, 50000, 'Slide travel') }),
    }
  }
  const neutral = { dx: 0, dy: 0, scale: 1, angle: 0, opacity: 1, drawTo: 1 }
  const trackFields = ['guide', 'start', 'end', 'facing', 'showGuide']
  const facingOptions = ['fixed', 'forward', 'reverse']
  function track(v, layer) {
    object(v, ['guide', 'at', 'facing', 'offsetX', 'offsetY'])
    valid(v.guide !== layer, 'Choose a different layer as the motion path.')
    return {
      guide: key(v.guide),
      at: num(v.at, 0, 1, 'Position along the path'),
      facing: choice(v.facing ?? 'fixed', facingOptions),
      offsetX: num(v.offsetX ?? 0, -150000, 150000, 'Horizontal spacing'),
      offsetY: num(v.offsetY ?? 0, -150000, 150000, 'Vertical spacing'),
    }
  }
  function checkPath(o) {
    valid(
      MotionPath.usable(o),
      'Choose one continuous, unlinked curve, line, shape or brush stroke as the motion path.',
    )
  }
  function follow(all, chosen, a) {
    valid(a.count == null || a.count === 2, 'Use two steps for motion along a path.')
    valid(a.showGuide == null || typeof a.showGuide === 'boolean', 'Choose whether to display the path.')
    const guide = key(a.guide)
    checkPath(all.find((o) => o.id === guide))
    const group = chosen.filter((o) => o.id !== guide)
    valid(
      group.length && !group.some(connected),
      'Select the objects that should move. Leave linked connectors unselected.',
    )
    const box = createGeometry().box(group)
    const clock = timing({ transition: 'fade', transitionMs: 2000, ease: 'linear', holdMs: 500, ...a })
    const start = a.start ?? 0,
      end = a.end ?? 1
    valid(start !== end, 'Choose different start and end positions on the path.')
    const step = (name, at) => ({
      id: crypto.randomUUID(),
      name,
      ...clock,
      layers: all.filter((o) => a.showGuide !== false || o.id !== guide).map((o) => o.id),
      poses: group.map((o) =>
        pose({
          layer: o.id,
          track: {
            guide,
            at,
            facing: a.facing,
            offsetX: midX(o) - midX(box),
            offsetY: midY(o) - midY(box),
          },
        }),
      ),
    })
    return [step('Start of motion', start), step('End of motion', end)]
  }
  function pose(a) {
    object(a, ['layer', ...poseFields, 'track'])
    const out = { layer: key(a.layer) }
    if (a.track != null) out.track = track(a.track, out.layer)
    for (const [k, start, end] of [
      ['dx', -50000, 50000],
      ['dy', -50000, 50000],
      ['scale', 0.05, 10],
      ['angle', -1080, 1080],
      ['opacity', 0, 1],
      ['drawTo', 0, 1],
    ])
      if (a[k] !== undefined && a[k] !== neutral[k]) out[k] = num(a[k], start, end, k)
    return out
  }
  const changed = (p) => Object.keys(p).length > 1
  function validate(steps, things) {
    valid(
      Array.isArray(steps) && steps.length > 0 && steps.length <= maxSteps,
      'Keep 1–60 steps on one artboard.',
    )
    const keys = new Set(),
      ids = new Set(things.map((o) => o.id))
    return steps.map((s) => {
      object(s, ['id', 'layers', 'poses', 'movie', 'turntable', ...fields])
      const id = key(s.id)
      valid(!keys.has(id), 'Each step needs a different ID.')
      keys.add(id)
      valid(
        Array.isArray(s.layers) && s.layers.length <= maxLayers,
        'Check the list of layers in this step.',
      )
      const layerIds = new Set(s.layers.map(key))
      valid(layerIds.size === s.layers.length, 'Use each layer only once in a step.')
      const layers = [...layerIds].filter((k) => ids.has(k))
      const list = s.poses ?? []
      valid(Array.isArray(list) && list.length <= maxLayers, 'Check the positions in this step.')
      const poses = list.map(pose)
      valid(
        new Set(poses.map((p) => p.layer)).size === poses.length &&
          poses.every((p) => layerIds.has(p.layer)),
        'Choose one position per included layer.',
      )
      for (const p of poses) if (p.track && !ids.has(p.track.guide)) delete p.track
      const kept = poses.filter((p) => ids.has(p.layer) && changed(p))
      const movie = s.movie == null ? null : FigureMovie.track(s.movie, things, layers)
      const clock = timing(s)
      const turntable = s.turntable == null ? null : Turntable.track(s.turntable, things, layers)
      if (turntable) {
        valid(
          clock.holdMs >= turntable.frames * 20,
          'Give these ' +
            turntable.frames +
            ' 3D frames at least ' +
            turntable.frames * 20 +
            ' ms of playback time.',
        )
        if (movie) Turntable.join(FigureMovie.info(movie, things), turntable)
      }
      if (movie) {
        const { count } = FigureMovie.details(movie, things)
        valid(
          clock.holdMs >= count * 20,
          'Give these ' + count + ' image frames at least ' + count * 20 + ' ms of playback time.',
        )
      }
      return {
        id,
        name: name(s.name),
        ...clock,
        layers,
        ...(movie ? { movie } : {}),
        ...(turntable ? { turntable } : {}),
        ...(kept.length ? { poses: kept } : {}),
      }
    })
  }
  // An artboard clone has exactly the original stacking order but fresh layer IDs.
  function remap(source, dest) {
    const map = new Map(source.things.map((o, i) => [o.id, dest.things[i].id]))
    return validate(source.storyboard, source.things).map((s) => ({
      ...s,
      id: crypto.randomUUID(),
      layers: s.layers.map((id) => map.get(id)),
      ...(s.movie ? { movie: FigureMovie.remap(s.movie, map) } : {}),
      ...(s.turntable ? { turntable: Turntable.remap(s.turntable, map) } : {}),
      ...(s.poses
        ? {
            poses: s.poses.map((p) => ({
              ...p,
              layer: map.get(p.layer),
              ...(p.track ? { track: { ...p.track, guide: map.get(p.track.guide) } } : {}),
            })),
          }
        : {}),
    }))
  }
  const describe = (items, index = 0) => {
    const label =
      items.find((o) => o.kind === 'text')?.text ||
      items.find((o) => o.layerName)?.layerName ||
      items.find((o) => o.chart)?.chart.style?.title ||
      items.find((o) => o.folders?.[0]?.name)?.folders[0].name
    return (
      String(label || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 98) || 'Step ' + (index + 1)
    )
  }

  const midX = (b) => b.x + b.w / 2,
    midY = (b) => b.y + b.h / 2
  // Use the nearest row first, then read across that row. Avoid pairwise
  // comparators with a tolerance because overlapping rows are not transitive.
  function reading(units) {
    const rows = []
    for (const unit of units.slice().sort((a, b) => a.y - b.y || a.x - b.x)) {
      let row = rows.at(-1)
      if (!row || unit.y >= row.base) {
        row = { base: unit.y + Math.max(3, unit.h * 0.6), blocks: [] }
        rows.push(row)
      }
      row.blocks.push(unit)
    }
    return rows.flatMap((r) => r.blocks.sort((a, b) => a.x - b.x))
  }
  const link = (o) => ['arrow', 'line', 'leader'].includes(o.kind)
  const artwork = (o) =>
    ['icon', 'image', 'chart', 'table', 'diagram', 'inset', 'equation'].includes(o.kind)
  function outline(o) {
    return (
      ['path', 'ellipse', 'rect'].includes(o.kind) &&
      o.noFill &&
      o.stroke &&
      !o.appearance?.paints?.length &&
      (o.kind !== 'path' || o.d.length <= 420000)
    )
  }
  // Slice the original curves, keeping the stroke width, cap, dash pattern
  // and transform. Allocate time by displayed length across subpaths.
  function traceOutline(o, fraction) {
    const s = PathStudio.scope()
    const source = o.kind === 'path'
    const shape = source
      ? PathStudio.parse(o.d)
      : PathStudio.from({ ...o, x: 0, y: 0, rot: 0, plane: undefined })
    let inverse
    if (source) {
      const [a, b, c, d] = o.matrix
      const matrix = new s.Matrix(a * o.w, b * o.h, c * o.w, d * o.h, 0, 0)
      inverse = matrix.inverted()
      if (inverse) shape.transform(matrix)
    }
    const parts = PathStudio.paths(shape),
      segments = []
    let remaining = fraction * parts.reduce((sum, path) => sum + path.length, 0)
    for (const path of parts) {
      if (remaining < 1e-7) break
      const size = path.length
      if (size < 1e-7) continue
      if (remaining < size - 1e-7) {
        if (path.closed) path.splitAt(0)
        path.splitAt(remaining)
      }
      segments.push(path.getPathData(inverse, 7))
      remaining -= size
    }
    return {
      ...o,
      kind: 'path',
      d: segments.join(''),
      matrix: source ? o.matrix : [1 / o.w, 0, 0, 1 / o.h, 0, 0],
    }
  }
  function traceStroke(o) {
    if (o.drawProgress == null) return o
    if (InkStudio.shape(o)) {
      const d = InkStudio.reveal(o, o.drawProgress)
      return d ? { ...o, d, evenOdd: false } : { ...o, hidden: true }
    }
    if (!outline(o)) return o
    const part = traceOutline(o, o.drawProgress)
    if (!part.d) part.hidden = true
    return part
  }
  // A draw position belongs to the source geometry. Chart axes and the
  // sampling of repeated artwork stay fixed for the duration of a reveal.
  function drawable(o) {
    return (
      !!o &&
      (link(o) ||
        o.kind === 'strand' ||
        InkStudio.shape(o) ||
        outline(o) ||
        (o.kind === 'chart' && ScientificDrawing.canDraw(o.chart)))
    )
  }
  function drawPair(all, chosen, a) {
    valid(a.count == null || a.count === 2, 'Use two steps to draw artwork from beginning to end.')
    const parts = chosen.filter(drawable)
    valid(parts.length, 'Select a graph with X and Y axes, a brush stroke or a line.')
    const clock = timing({ transition: 'draw', transitionMs: 1600, ease: 'linear', ...a })
    const make = (name) => ({ id: crypto.randomUUID(), name, ...clock, layers: all.map((o) => o.id) })
    return [{ ...make('Start'), poses: parts.map((o) => ({ layer: o.id, drawTo: 0 })) }, make('Complete')]
  }
  function smart(items, g) {
    const design = FigureDesign.stations(items)
    if (design) return design
    const fixed = [],
      blocks = [],
      connectors = []
    const make = (items) => ({ ...g.box(items), items })
    function breakDown(group) {
      const drawings = group.items.filter(artwork)
      if (drawings.length < 2 || drawings.length > 80 || !group.items.some(link)) return [group]
      // Split a grouped workflow into its individual stations. Only use
      // well-separated symbols as anchors. Keep dense illustrations together.
      const bins = drawings.map((o) => make([o]))
      if (
        bins.some((a, i) =>
          bins
            .slice(i + 1)
            .some(
              (b) =>
                Math.abs(midX(a) - midX(b)) < 0.55 * (a.w + b.w) &&
                Math.abs(midY(a) - midY(b)) < 0.55 * (a.h + b.h),
            ),
        )
      )
        return [group]
      const rest = []
      for (const o of group.items) {
        if (artwork(o)) continue
        if (link(o)) {
          rest.push(make([o]))
          continue
        }
        const b = g.bounds(o)
        const scores = bins.map((a) =>
          Math.hypot((midX(a) - midX(b)) / Math.max(a.w, 1), (midY(a) - midY(b)) / Math.max(a.h, 1)),
        )
        const i = scores.indexOf(Math.min(...scores))
        const near = bins[i]
        if (scores[i] <= 1.2 && b.w <= 2 * near.w && b.h <= 2.25 * near.h) near.items.push(o)
        else fixed.push(o)
      }
      return [...bins.map((a) => make(a.items)), ...rest]
    }
    const units = g.units(items).flatMap(breakDown)
    const hasArt = units.some((u) => u.items.some(artwork))
    for (const u of units) {
      if (u.items.every(link)) connectors.push(...u.items)
      else if (hasArt && u.items.every((o) => o.kind === 'text')) fixed.push(...u.items)
      else blocks.push(u)
    }
    if (!blocks.length) return { units: reading(g.units(items)), fixed: [] }
    const result = reading(blocks)
    const perId = new Map()
    for (const [i, b] of result.entries()) for (const o of b.items) perId.set(o.id, i)
    for (const o of connectors) {
      let last = Math.max(
        ...[o.from, o.to, ...(o.route?.branch?.arms || []).map((t) => t.target)].map(
          (k) => perId.get(k) ?? -1,
        ),
      )
      if (last === -1) {
        const edge = (x, y) => {
          const dist = result.map((r) =>
            Math.hypot(Math.max(0, r.x - x, x - r.x - r.w), Math.max(0, r.y - y, y - r.y - r.h)),
          )
          return dist.indexOf(Math.min(...dist))
        }
        last = Math.max(
          edge(o.x + (o.rx ? o.w : 0), o.y + (o.ry ? o.h : 0)),
          edge(o.x + (o.rx ? 0 : o.w), o.y + (o.ry ? 0 : o.h)),
        )
      }
      result[last].items.push(o)
    }
    return { units: result, fixed }
  }
  function unitsFor(items, order) {
    const g = createGeometry()
    if (order === 'smart') return smart(items, g)
    if (order === 'layers') return { units: items.map((o) => ({ ...g.bounds(o), items: [o] })), fixed: [] }
    let units = g.units(items)
    if (order === 'selection') {
      const index = new Map(items.map((o, i) => [o.id, i]))
      units.sort((a, b) => index.get(a.items[0].id) - index.get(b.items[0].id))
    } else if (order === 'reading') units = reading(units)
    else if (order === 'horizontal') units.sort((a, b) => midX(a) - midX(b) || midY(a) - midY(b))
    else if (order === 'vertical') units.sort((a, b) => midY(a) - midY(b) || midX(a) - midX(b))
    return { units, fixed: [] }
  }
  function pair(all, chosen, a) {
    valid(a.count == null || a.count === 2, 'Use two steps for a single entrance or exit.')
    const selected = new Set(chosen.map((o) => o.id))
    const defaults = chosen.some(drawable)
      ? { transition: 'draw', transitionMs: 1350, ease: 'linear' }
      : { transition: 'fade', transitionMs: 650 }
    const clock = timing({ ...defaults, ...a })
    const make = (name, keep) => ({
      id: crypto.randomUUID(),
      name,
      ...clock,
      layers: all.filter((o) => keep || !selected.has(o.id)).map((o) => o.id),
    })
    return [make('Start', a.mode === 'exit'), make('Complete', a.mode !== 'exit')]
  }
  function auto(d, items = [], a = {}) {
    valid(a.append == null || typeof a.append === 'boolean', 'Choose whether to append steps.')
    const built = sequence(d, items, a)
    if (!a.append || !d.storyboard?.length) return built
    valid(
      d.storyboard.length + built.length <= maxSteps,
      'Keep at most 60 steps. Choose fewer steps to append.',
    )
    // Jump to the new starting state between sequences. Entering it with
    // motion would run a two-step exit backwards before the intended reveal.
    built[0].transition = 'cut'
    return [...d.storyboard, ...built]
  }
  function sequence(d, items = [], a = {}) {
    const mode = choice(a.mode ?? 'reveal', modes),
      order = choice(a.order ?? 'smart', orders)
    const selected = new Set(items.map((o) => o.id))
    const all = content(d)
    const eligible = new Set(all.map((o) => o.id))
    if (order === 'first')
      valid(
        items.some((o) => eligible.has(o.id)),
        'Select the objects to show first.',
      )
    const chosen =
      items.length && (order !== 'first' || ['draw', 'enter', 'exit', 'path'].includes(mode))
        ? order === 'selection'
          ? items.filter((o) => eligible.has(o.id))
          : all.filter((o) => selected.has(o.id))
        : all
    valid(chosen.length, 'Choose visible layers on this page first.')
    if (mode === 'path') {
      valid(items.length, 'Select one or more objects to move along a path.')
      return follow(all, chosen, a)
    }
    valid(!trackFields.some((k) => a[k] !== undefined), 'Use motion path settings with mode path.')
    if (mode === 'draw') return drawPair(all, chosen, a)
    if (mode === 'enter' || mode === 'exit') return pair(all, chosen, a)
    const { units, fixed } = unitsFor(chosen, order === 'first' ? 'reading' : order)
    if (order === 'first') {
      const starts = (u) => u.items.some((o) => selected.has(o.id))
      const first = units.filter(starts),
        others = units.filter((u) => !starts(u))
      units.splice(0, units.length, { items: first.flatMap((u) => u.items) }, ...others)
    }
    const backdrop = items.length && order !== 'first' ? all.filter((o) => !selected.has(o.id)) : []
    backdrop.push(...fixed)
    valid(units.length, 'Choose some artwork to reveal.')
    const count =
      a.count == null
        ? Math.min(units.length, maxSteps)
        : num(a.count, 1, Math.min(units.length, maxSteps), 'Step count', true)
    const dim = num(a.dim ?? 0.2, 0, 1, 'Background opacity')
    const clock = timing(a)
    return Array.from({ length: count }, (_, i) => {
      const start = Math.floor((i * units.length) / count),
        end = Math.floor(((i + 1) * units.length) / count)
      const block = units.slice(start, end).flatMap((b) => b.items)
      const present =
        mode === 'focus' ? chosen : mode === 'isolate' ? block : units.slice(0, end).flatMap((b) => b.items)
      const layers = [...new Set([...backdrop, ...present].map((o) => o.id))]
      const lit = new Set([...backdrop, ...block].map((o) => o.id))
      const poses =
        mode === 'focus' && dim !== 1
          ? layers.filter((k) => !lit.has(k)).map((layer) => ({ layer, opacity: dim }))
          : []
      return {
        id: crypto.randomUUID(),
        name: describe(block, i),
        ...clock,
        layers,
        ...(poses.length ? { poses } : {}),
      }
    })
  }

  const actions = [
    'build',
    'add',
    'duplicate',
    'update',
    'include',
    'exclude',
    'only',
    'capture',
    'movie',
    'stopMovie',
    'turntable',
    'stopTurntable',
    'pose',
    'reset',
    'reorder',
    'remove',
    'clear',
    'select',
  ]
  const stepIndex = (steps, ref) => {
    if (ref == null && steps.length) return steps.length - 1
    const n = Number.isInteger(ref) ? ref - 1 : steps.findIndex((s) => s.id === ref)
    valid(n >= 0 && n < steps.length, 'Choose an existing step by ID or number, starting at 1.')
    return n
  }
  function edit(d, items, a) {
    const action = choice(a.action ?? 'build', actions)
    const options = {
      build: ['mode', 'order', 'count', 'dim', 'append', ...trackFields, ...fields.slice(1)],
      add: ['id', 'at', ...fields],
      duplicate: ['id', 'step', 'at', ...fields],
      update: ['step', ...fields, 'all'],
      reorder: ['step', 'at'],
      pose: ['step', 'all', ...poseFields, 'track'],
      clear: [],
      remove: ['step'],
      select: ['step'],
      reset: ['step', 'all'],
      include: ['step', 'all'],
      exclude: ['step', 'all'],
      only: ['step'],
      capture: ['step'],
      movie: ['step', 'movie', 'fps', ...fields],
      stopMovie: ['step'],
      turntable: ['step', 'turntable', 'fps', ...fields],
      stopTurntable: ['step'],
    }
    object(a, ['action', ...options[action]])
    const steps = d.storyboard ? validate(d.storyboard, d.things) : []
    const available = content(d)
    const eligible = new Set(available.map((o) => o.id))
    const shown = items.filter((o) => eligible.has(o.id)).map((o) => o.id)
    const insert = (v, at) => steps.splice(num(at, 0, steps.length, 'Insertion index', true), 0, v)
    if (action === 'pose' && a.track != null) checkPath(available.find((o) => o.id === a.track.guide))
    if (action === 'clear') steps.length = 0
    else if (action === 'build') steps.splice(0, steps.length, ...auto(d, items, a))
    else if (action === 'turntable') {
      valid(
        a.turntable == null || (typeof a.turntable === 'object' && !Array.isArray(a.turntable)),
        'Use a settings object for this 3D turntable.',
      )
      const chosen = { ...a.turntable }
      if (chosen.objects == null) chosen.objects = items.filter(Turntable.source).map((o) => o.id)
      if (chosen.captions == null) chosen.captions = items.filter(Turntable.caption).map((o) => o.id)
      const turn = Turntable.track(chosen, available, [...eligible], true)
      const append = a.step == null
      const step = append
        ? {
            id: crypto.randomUUID(),
            layers: [...eligible],
            name: turn.models ? 'Model sequence' : '3D turntable',
            ...timing({ transition: 'cut' }),
          }
        : steps[stepIndex(steps, a.step)]
      valid(a.fps == null || a.holdMs == null, 'Choose a frame rate or a duration in milliseconds.')
      const fps = num(a.fps ?? (turn.yaw || turn.roll || turn.pitch ? 12 : 2), 0.1, 50, 'Frames per second')
      for (const field of fields) if (a[field] !== undefined) step[field] = a[field]
      if (a.holdMs == null && ((!step.turntable && !step.movie) || a.fps != null))
        step.holdMs = Math.max(50, Math.round((turn.frames * 1000) / fps))
      step.layers = [...new Set([...step.layers, ...turn.objects, ...turn.captions])]
      step.turntable = turn
      if (append) steps.push(step)
    } else if (action === 'stopTurntable') {
      const step = steps[stepIndex(steps, a.step)]
      valid(step.turntable, 'Choose a step with a 3D turntable.')
      delete step.turntable
    } else if (action === 'movie') {
      const chosen = a.movie ?? {
        images: items.filter((o) => o.imageLab?.movie).map((o) => o.id),
        graphs: items.filter(FigureMovie.graph).map((o) => o.id),
        captions: items.filter(FigureMovie.caption).map((o) => o.id),
      }
      const movie = FigureMovie.track(chosen, available, [...eligible], true)
      const append = a.step == null
      const step = append
        ? {
            id: crypto.randomUUID(),
            layers: [...eligible],
            name: FigureMovie.axes[FigureMovie.details(movie, available).clip.config.axis] + ' sequence',
            ...timing({ transition: 'cut' }),
          }
        : steps[stepIndex(steps, a.step)]
      const { count } = FigureMovie.details(movie, available)
      valid(a.fps == null || a.holdMs == null, 'Choose a frame rate or a duration in milliseconds.')
      const fps = num(a.fps ?? 6, 0.1, 50, 'Frames per second')
      for (const field of fields) if (a[field] !== undefined) step[field] = a[field]
      if (a.holdMs == null && ((!step.movie && !step.turntable) || a.fps != null))
        step.holdMs = Math.max(50, Math.round((count * 1000) / fps))
      step.layers = [...new Set([...step.layers, ...movie.images, ...movie.graphs, ...movie.captions])]
      step.movie = movie
      if (append) steps.push(step)
    } else if (action === 'stopMovie') {
      const step = steps[stepIndex(steps, a.step)]
      valid(step.movie, 'Choose a step with image playback.')
      delete step.movie
    } else if (action === 'add') {
      valid(!items.length || shown.length, 'Choose visible layers on this page.')
      insert(
        {
          id: a.id ?? crypto.randomUUID(),
          name: a.name ?? 'Step ' + (steps.length + 1),
          ...timing(a),
          layers: items.length ? shown : available.map((o) => o.id),
        },
        a.at ?? steps.length,
      )
    } else {
      valid(a.all === undefined || typeof a.all === 'boolean', 'Choose whether to change all steps.')
      valid(!(a.all && a.step != null), 'Choose one step or all steps.')
      const index = stepIndex(steps, a.step)
      const current = steps[index]
      const replace = (s) => {
        for (const k of fields) if (a[k] !== undefined) s[k] = a[k]
      }
      if (action === 'select') return available.filter((o) => current.layers.includes(o.id))
      if (action === 'duplicate') {
        const s = {
          ...structuredClone(current),
          id: a.id ?? crypto.randomUUID(),
          name: current.name.slice(0, 95) + ' copy',
        }
        replace(s)
        insert(s, a.at ?? index + 1)
      } else if (action === 'remove') steps.splice(index, 1)
      else if (action === 'reorder') {
        const target = num(a.at, 0, steps.length - 1, 'New step index', true)
        steps.splice(index, 1)
        steps.splice(target, 0, current)
      } else {
        let hits = 0
        if (!['update', 'capture'].includes(action))
          valid(items.length, 'Select layers to change this step.')
        if (['include', 'only'].includes(action))
          valid(shown.length === items.length, 'Unhide these layers on the page first.')
        for (const s of a.all ? steps : [current]) {
          const included = new Set(s.layers)
          if (action === 'update') replace(s)
          if (action === 'include') s.layers = [...new Set([...s.layers, ...shown])]
          if (action === 'exclude') {
            const omit = new Set(items.map((o) => o.id))
            s.layers = s.layers.filter((k) => !omit.has(k))
          }
          if (action === 'only') s.layers = shown
          if (action === 'capture') s.layers = available.map((o) => o.id)
          if (action === 'reset' || action === 'pose') {
            const keep = new Map((s.poses || []).map((p) => [p.layer, p]))
            const picked = items.filter((o) => included.has(o.id))
            if (!a.all) valid(picked.length === items.length, 'Include these layers in this step first.')
            hits += picked.length
            for (const o of picked) {
              if (action === 'reset') {
                keep.delete(o.id)
                continue
              }
              if (a.drawTo != null)
                valid(drawable(o), 'Use drawn length on a line, brush or chart with X and Y axes.')
              const p = { ...keep.get(o.id), layer: o.id }
              for (const k of poseFields) if (a[k] !== undefined) p[k] = a[k]
              if (a.track !== undefined) p.track = a.track
              valid(
                !connected(o) ||
                  (!p.track &&
                    !['dx', 'dy', 'angle', 'scale'].some((k) => p[k] != null && p[k] !== neutral[k])),
                'Move the linked objects to position their connector.',
              )
              keep.set(o.id, pose(p))
            }
            s.poses = [...keep.values()]
          }
          if (s.poses) {
            const after = new Set(s.layers)
            s.poses = s.poses.filter((p) => after.has(p.layer))
          }
        }
        if (['pose', 'reset'].includes(action))
          valid(hits, 'Choose layers that are included in these steps.')
      }
    }
    if (steps.length) d.storyboard = validate(steps, d.things)
    else delete d.storyboard
    return null
  }
  function connected(o) {
    return link(o) && !!(o.from || o.to || o.route?.branch?.arms?.some((t) => t.target))
  }
  function info(d) {
    const shown = new Map(content(d).map((o) => [o.id, o])),
      used = new Set()
    let time = 0
    const steps = (d.storyboard || []).map((s, i) => {
      const start = time
      time += i === 0 || s.transition === 'cut' ? 0 : s.transitionMs
      const at = time,
        active = s.layers.filter((id) => shown.has(id))
      const empty = new Set(
        (s.poses || [])
          .filter(
            (p) =>
              p.opacity === 0 ||
              (p.drawTo === 0 && drawable(shown.get(p.layer)) && !shown.get(p.layer).chart),
          )
          .map((p) => p.layer),
      )
      for (const id of active) used.add(id)
      time += s.holdMs
      return {
        id: s.id,
        name: s.name,
        number: i + 1,
        startMs: start,
        atMs: at,
        endMs: time,
        shown: active.filter((id) => !empty.has(id)).length,
        ...(s.movie ? { movie: FigureMovie.info(s.movie, d.things) } : {}),
        ...(s.turntable ? { turntable: Turntable.info(s.turntable) } : {}),
        omitted: s.layers.length - active.length,
        transition: s.transition,
        ease: s.ease,
        ...(s.direction != null ? { direction: s.direction } : {}),
        ...(s.travel ? { travel: s.travel } : {}),
      }
    })
    return { durationMs: time, steps, unused: [...shown.keys()].filter((id) => !used.has(id)) }
  }

  function motion(s) {
    const map = new Map((s.poses || []).map((p) => [p.layer, p]))
    const layers = new Set(s.layers)
    return (id) => (layers.has(id) ? { ...neutral, ...map.get(id) } : null)
  }
  function easing(ease, t) {
    if (t === 0 || t === 1) return t
    if (ease === 'in') return t * t
    if (ease === 'out') return t * (2 - t)
    if (ease === 'sine') return (1 - Math.cos(t * Math.PI)) / 2
    return ease === 'smooth' ? t * t * (3 - 2 * t) : t
  }
  function entry(a, step, o, reverse) {
    const kind = step.transition
    if (kind === 'draw' && drawable(o)) return { ...a, drawTo: 0 }
    const v = { ...a, opacity: 0 }
    if (kind === 'slide') {
      const rad = ((step.direction ?? 180) * Math.PI) / 180
      const x = Math.cos(rad),
        y = Math.sin(rad)
      const length =
        (reverse ? 1 : -1) *
        (step.travel || Math.min(96, Math.max(14, 0.56 * Math.hypot(x * o.w, y * o.h))))
      if (Math.abs(x) > 1e-10) v.dx += length * x
      if (Math.abs(y) > 1e-10) v.dy += length * y
    }
    if (kind === 'rise') v.dy += (reverse ? -1 : 1) * Math.min(72, Math.max(12, 0.4 * o.h))
    if (kind === 'zoom') v.scale *= 0.7
    return v
  }
  function interpolate(a, b, t) {
    const p = {}
    for (const k of poseFields) p[k] = a[k] + (b[k] - a[k]) * t
    return p
  }
  // Compute every frame from the intact board. Use the same geometry transforms
  // as the editor so strokes, labels, picture frames and linked connectors agree.
  function frame(d, index, progress = 1, plane) {
    const steps = d.storyboard || []
    num(index, 0, steps.length - 1, 'Step index', true)
    num(progress, 0, 1, 'Transition progress')
    const s = steps[index],
      g = createGeometry()
    const to = motion(s)
    const from =
      index > 0 && s.transition !== 'cut' && s.transitionMs > 0 && progress < 1
        ? motion(steps[index - 1])
        : null
    const t = easing(s.ease, progress)
    const painter = (step, frame) => {
      const movie = FigureMovie.painter(step.movie, d.things, frame)
      const turn = Turntable.painter(step.turntable, d.things, frame)
      return movie && turn
        ? (o) => {
            movie(o)
            turn(o)
          }
        : movie || turn
    }
    const paint = painter(s, plane ?? (from ? 0 : undefined))
    const prior = from && painter(steps[index - 1])
    let source
    const seen = new Set()
    let moved = false
    const layers = d.things.map((o) => {
      const a = from?.(o.id),
        b = to(o.id)
      const z = { ...o }
      if (o.route) z.route = structuredClone(o.route)
      if (!visible(o) || (!a && !b)) return z
      const start = from && (a || entry(b, s, o, false)),
        end = b || entry(a, s, o, true)
      if (!source && (start?.track || end.track)) source = new Map(d.things.map((item) => [item.id, item]))
      const p = MotionPath.solve(o, start, end, t, source, interpolate)
      if (!p || p.opacity <= 0) return z
      if (p.drawTo < 1 && drawable(o)) {
        if (!p.drawTo && !o.chart) return z
        z.drawProgress = p.drawTo
      }
      // A shared image holds the prior endpoint up to the start of the new
      // recording. Entering layers are already on their first frame.
      if (a && (!b || prior || progress === 0)) prior?.(z)
      else if (b) paint?.(z)
      seen.add(o.id)
      z.opacity = (o.opacity ?? 1) * p.opacity
      if (!connected(o) && (p.scale !== 1 || p.angle || p.dx || p.dy)) {
        moved = true
        if (p.scale === 1 && !p.angle) {
          z.x += p.dx
          z.y += p.dy
        } else g.transform([z], [o], o, p.scale, p.angle, [midX(o) + p.dx, midY(o) + p.dy])
      }
      return z
    })
    if (moved) g.connect(layers)
    // Resolve live masks and inset sources before suppressing the ordinary
    // drawing of excluded layers. Mask-only shapes must never appear on screen.
    const things = Insets.bind(layers).map((o) =>
      seen.has(o.id) ? traceStroke(o) : { ...o, hidden: true },
    )
    const page = { ...d, things, name: s.name }
    for (const k of ['storyboard', 'artboards', 'board', 'slices']) delete page[k]
    return page
  }
  // Match the rounded boundaries used by the video encoder, including when
  // a hold does not divide into an exact number of milliseconds per plane.
  function planeAt(s, ms) {
    const playback = s.movie || s.turntable
    if (!playback) return undefined
    const n = playback.count,
      span = s.endMs - s.atMs
    if (ms <= s.atMs) return 0
    return Math.max(0, Math.min(n - 1, Math.ceil(((Math.floor(ms - s.atMs) + 0.5) * n) / span) - 1))
  }
  function seek(d, ms) {
    const plan = info(d)
    valid(plan.steps.length, 'Add a step to this page first.')
    num(ms, 0, plan.durationMs, 'Time in milliseconds')
    let index = plan.steps.findIndex((s) => ms < s.endMs)
    if (index < 0) index = plan.steps.length - 1
    const s = plan.steps[index]
    const t = ms < s.atMs ? (ms - s.startMs) / (s.atMs - s.startMs) : 1
    const plane = planeAt(s, ms)
    return { index, progress: t, ...(plane == null ? {} : { plane }), page: frame(d, index, t, plane) }
  }
  // Static holds use a single frame. Exact durations are preserved even at
  // low preview frame rates. Each transition interval belongs to its source.
  function samples(d, fps = 12) {
    num(fps, 1, 30, 'Frames per second', true)
    const plan = info(d)
    valid(plan.steps.length, 'Add steps before exporting.')
    const list = []
    for (const [index, s] of plan.steps.entries()) {
      const span = s.atMs - s.startMs
      if (span) {
        const n = Math.max(1, Math.min(Math.floor(span / 10) || 1, Math.round((span * fps) / 1000)))
        for (let j = 0; j < n; j++) {
          const duration = Math.round(((j + 1) * span) / n) - Math.round((j * span) / n)
          if (!j) list.at(-1).ms += duration
          else list.push({ index, progress: j / n, ms: duration })
        }
      }
      const hold = s.endMs - s.atMs
      if (s.movie || s.turntable) {
        const n = (s.movie || s.turntable).count
        for (let j = 0; j < n; j++)
          list.push({
            index,
            progress: 1,
            plane: j,
            ms: Math.round(((j + 1) * hold) / n) - Math.round((j * hold) / n),
          })
      } else list.push({ index, progress: 1, ms: hold })
    }
    return list
  }
  const formats = ['gif', 'apng', 'webp', 'mp4']
  // A video viewport encloses the same complete, clipped SVG that is used for
  // an artboard export. Changing its aspect never transforms the document.
  const videoFrames = { page: 0, wide: 16 / 9, classic: 4 / 3, square: 1, portrait: 9 / 16 }
  function videoView(d, a, width = a.width) {
    const mode = choice(a.videoFrame ?? 'page', Object.keys(videoFrames))
    const fit = choice(a.videoFit ?? 'fit', ['fit', 'crop'])
    const position = num(a.videoPosition ?? 50, 0, 100, 'Frame position') / 100
    if (mode === 'page') {
      valid(fit === 'fit' && position === 0.5, 'Choose a video frame before adjusting fit or position.')
      return null
    }
    const w = num(width, 32, 4096, 'Video width', true)
    const h = Math.round(w / videoFrames[mode])
    // The full page is rasterized before the crop. Both renderers see
    // normal page coordinates, even if a layer is fully outside the video.
    const sw =
      fit === 'crop' ? Math.max(w, Math.ceil((h * d.w) / d.h)) : Math.min(w, Math.floor((h * d.w) / d.h))
    const sh = Math.round((sw * d.h) / d.w)
    const dx = w - sw,
      dy = h - sh
    const x = Math.round(dx * position),
      y = Math.round(dy * position)
    const scale = sw / d.w
    const background = /^#[0-9a-f]{6}$/i.test(d.paper) ? d.paper : '#ffffff'
    function wrap(source) {
      // Clip at the original bounds so stray artwork in the pasteboard
      // cannot leak into letterbox margins.
      const content = source.replace(/^<svg /, '<svg overflow="hidden" ')
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" overflow="hidden"><rect width="100%" height="100%" fill="${background}"/><g transform="translate(${x} ${y}) scale(${scale})">${content}</g></svg>`
    }
    return {
      width: w,
      height: h,
      x,
      y,
      scale,
      crop: { sw, sh, x, y, background },
      axis: Math.abs(dx) < 0.1 && Math.abs(dy) < 0.1 ? '' : Math.abs(dx) > Math.abs(dy) ? 'x' : 'y',
      wrap,
    }
  }
  function limits(d, a = {}) {
    const list = samples(d, a.fps ?? 12)
    valid(
      list.length >= 2,
      'Add at least two steps, one image sequence or a 3D turntable for an animation.',
    )
    const video = a.format === 'mp4'
    const mode = video ? choice(a.videoFrame ?? 'page', Object.keys(videoFrames)) : 'page'
    const ratio = videoFrames[mode] || d.w / d.h
    const frameLimit = video ? 600 : 300
    const pixelLimit = video ? 300000000 : 90000000
    valid(
      list.length <= frameLimit,
      'Use fewer steps, shorter transitions or a lower frame rate to stay within ' +
        frameLimit +
        ' frames.',
    )
    let recommended = Math.floor(
      Math.min(
        mode === 'page' ? d.w : mode === 'portrait' ? 1080 : 1920,
        video ? 1920 : 1200,
        4096 * ratio,
        Math.sqrt((pixelLimit * ratio) / list.length),
      ),
    )
    if (mode !== 'page' && a.videoFit === 'crop') {
      const sourceFactor = Math.max(1, d.w / (d.h * ratio))
      recommended = Math.min(
        recommended,
        Math.floor(
          (Math.min(
            8192,
            (8192 * d.w) / d.h,
            Math.sqrt((Math.min(24000000, 600000000 / list.length) * d.w) / d.h),
          ) -
            3) /
            sourceFactor,
        ),
      )
    }
    if (mode !== 'page' && recommended >= 128)
      recommended -= recommended % { wide: 32, classic: 8, square: 2, portrait: 18 }[mode]
    while (recommended > 32 && recommended * Math.round(recommended / ratio) * list.length > pixelLimit)
      recommended--
    const width = num(a.width ?? recommended, 32, 4096, 'Animation width', true)
    const viewport = video ? videoView(d, a, width) : null
    const height = viewport?.height ?? Math.round((width * d.h) / d.w)
    if (viewport) {
      const { sw, sh } = viewport.crop
      valid(sw >= 32 && sh >= 1, 'Increase the video width or use a frame closer to the artboard shape.')
      valid(
        sw <= 8192 && sh <= 8192 && sw * sh <= 24000000 && sw * sh * list.length <= 600000000,
        'Use Fit all or lower the video width to about ' + Math.max(32, recommended) + ' px.',
      )
    }
    valid(
      height > 0 && height <= 4096 && width * height * list.length <= pixelLimit,
      'Choose a width near ' + Math.max(32, recommended) + ' px or lower the frame rate.',
    )
    valid(
      d.things.length * list.length <= 180000,
      'Use fewer steps or a lower frame rate for a figure with many layers.',
    )
    return {
      width,
      height,
      list,
      recommended,
      viewport,
      encodedWidth: width + (video ? width % 2 : 0),
      encodedHeight: height + (video ? height % 2 : 0),
    }
  }
  async function render(d, a, png, encode, progress = () => {}) {
    const format = choice(a.format, formats)
    const video = format === 'mp4'
    valid(video || a.videoQuality == null, 'Choose video quality only for MP4.')
    if (video) {
      valid(
        a.videoQuality == null || ['compact', 'standard', 'high'].includes(a.videoQuality),
        'Choose MP4 quality.',
      )
      valid(!a.repeat, 'Set looping in your video player.')
    }
    valid(
      !a.transparent || (!video && format !== 'gif'),
      'Choose APNG or WebP to preserve a transparent background.',
    )
    valid(
      a.repeat === undefined || typeof a.repeat === 'boolean',
      'Choose whether to repeat the animation.',
    )
    const { width, height, list, viewport } = limits(d, a)
    const frames = [],
      ms = []
    let size = 0
    for (const [i, s] of list.entries()) {
      await progress(i, list.length)
      const page = frame(d, s.index, s.progress, s.plane)
      const sw = viewport?.crop.sw ?? width,
        sh = viewport?.crop.sh ?? height
      const image = await png(page, { width: sw, transparent: !!a.transparent })
      valid(
        image.width === sw && image.height === sh && typeof image.bytes === 'string',
        'Check the rendered frame size.',
      )
      size += image.bytes.length
      valid(size <= 88 * 1024 * 1024, 'Choose a smaller animation width or fewer frames.')
      frames.push(image.bytes)
      ms.push(s.ms)
    }
    await progress(list.length, list.length)
    const result = await encode({
      format,
      width,
      height,
      repeat: video ? false : (a.repeat ?? true),
      frames,
      ms,
      ...(video ? { videoQuality: a.videoQuality ?? 'standard' } : {}),
      ...(viewport ? { crop: viewport.crop } : {}),
    })
    if (viewport)
      return {
        ...result,
        videoFrame: a.videoFrame,
        videoFit: a.videoFit ?? 'fit',
        videoPosition: a.videoPosition ?? 50,
      }
    return result
  }
  function pages(d, a) {
    valid(
      !a.selection &&
        !a.group &&
        !a.slice &&
        !a.bleed &&
        (!a.slices || a.slices === 'none') &&
        !a.interactive &&
        !a.embedProject,
      'Export whole steps without crops, hyperlinks or a project attachment.',
    )
    const steps = d.storyboard
    valid(steps?.length, 'Add presentation steps to this artboard first.')
    valid(steps.length * d.things.length <= 20000, 'Choose fewer steps or a page with fewer layers.')
    return steps.map((s, i) => frame(d, i))
  }
  function guide() {
    return {
      actions,
      orders,
      modes,
      transitions,
      fields,
      poseFields: [...poseFields, 'track'],
      facingOptions,
      maxSteps,
      instructions: [
        'Use build to replace the storyboard on the active page or set append to true to add steps after the last one. The new sequence starts with a cut. With a selection, other visible layers form a common background. The default smart order keeps workflow icons with their labels.',
        'Choose reveal, isolate or focus. Optionally request a smaller count. To specify an exact layer order, pass order selection with IDs or aliases in that order. Use first to introduce the selected groups before the rest of the page, or layers for each layer separately.',
        'Choose enter or exit to bring all selected layers in or out together. These two-step sequences use the draw transition if any selected layer supports it. Set transition to fade, rise, zoom or slide to use that movement on every selected layer.',
        'Choose mode path with the IDs of one or more moving layers and guide set to a visible unlinked line, shape, single curve or brush stroke. Use start and end between 0 and 1, facing fixed, forward or reverse relative to the original path and showGuide false to hide the path in playback. Set end lower than start to travel backwards. Set transitionMs for duration.',
        'For a waypoint, duplicate a step then pose a layer with track {guide, at, facing, offsetX, offsetY}. At is the fraction of total path length. Offsets preserve spacing between grouped objects. Use track null to leave the path. Changing the original path updates playback.',
        'Choose mode draw for two steps that trace selected lines, unfilled outlines, ink and pattern brushes and graphs with X and Y axes. The draw transition traces new strokes and plots and fades in other artwork. Set drawTo (0–1) in pose to stop partway along a curve or the X axis. This is a display effect and leaves all underlying data intact.',
        Turntable.help,
        'Prepare an editable stack with play_image. Action movie reuses the saved planes. Supply movie with images and optional graphs and captions, or select those layers. Omit step to append a step. Set fps or holdMs. Mode can be line, reveal or both. Link chooses value, index or relative. Scale and offset convert recorded positions into X values. Use reverse or trim the cached planes with one-based startFrame and endFrame.',
        'Action stopMovie stops image playback in one step and keeps its layers. Captions play the source label, or replace {label}, {index}, {value} and {unit} in a text box. Single-step movies export directly. A static export of that step shows the final plane.',
        'Add records the selected layers or the current visible artwork. Duplicate copies a step. Include, exclude and only change membership. Capture uses the page visibility again. Hidden and newly added layers stay out of playback until included and visible.',
        'Use step with an ID or a one-based step number. Omit it for the last step. Positions for insertion and reorder use a zero-based at. Set all to true on update, include, exclude, pose or reset to address every step.',
        'Set name, holdMs (50–60000), transition, transitionMs (0–5000) and ease (smooth, linear, in, out or sine). Transition into the first step is skipped.',
        'On slide transitions direction is the clockwise angle of movement in degrees (right 0, down 90, left 180, up 270). Travel is the distance in page pixels. Use travel 0 for automatic distance and direction null to restore leftward movement.',
        'Pose changes layer offsets dx and dy in page units, rotation angle in degrees around each center, scale (0.05–10) and opacity (0–1) relative to the original. Reset removes poses. Moving linked objects moves their connectors.',
        'Select returns step layers, remove deletes one step, clear deletes all steps. The source drawing is unchanged.',
      ],
    }
  }
  return {
    get turntable() {
      return Turntable
    },
    actions,
    orders,
    modes,
    transitions,
    poseFields,
    neutral,
    fields,
    describe,
    maxSteps,
    visible,
    content,
    validate,
    remap,
    connected,
    path: MotionPath,
    drawable,
    auto,
    edit,
    stepIndex,
    frame,
    seek,
    planeAt,
    info,
    samples,
    formats,
    videoView,
    limits,
    render,
    pages,
    guide,
  }
})()
