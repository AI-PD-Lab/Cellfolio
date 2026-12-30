// Paint vector regions on an isolated preview. Dragging, automatic colors and
// sampling all produce the same compact instructions as the MCP command.
function openVectorFlood() {
  const M = VectorFlood,
    origin = doc
  const items = doc.things.filter((o) => sel.includes(o.id))
  if (!items.length || items.some((o) => o.hidden || !PathStudio.shape(o)))
    return toast('Select visible curves, strokes, lines or shapes to use as boundaries.')
  const { button: b, show, field: f, both, section, help, toggle, unfold } = LabUI
  const palettes = {
    Lagoon: ['#a4ddd8', '#73aedb', '#3e827e', '#f3c06e', '#ed8c72', '#ac97cf', '#558ac8', '#df7995'],
    Orchard: ['#6a59bd', '#d0628a', '#486898', '#eda46e', '#7c9f82', '#cb6854', '#bf8cca', '#76bec2'],
    Ice: ['#d0e4fa', '#abdbd7', '#b7bde9', '#8cb4de', '#b4d7f0', '#c5b2e3', '#71c6d3', '#aac8bd'],
    Ink: ['#323c56', '#5e718d', '#859db6', '#c7d4e5', '#5f5a85', '#bac8d1', '#33384c', '#f0f3fa'],
  }
  if (doc.swatches?.length >= 2) palettes.Project = doc.swatches.map((o) => o.color).slice(0, 32)
  const tileSources = doc.things.filter(
    (o) => o.kind === 'icon' || (o.kind === 'image' && o.src) || PathStudio.shape(o),
  )
  const types = {
    solid: 'Solid',
    linear: 'Linear gradient',
    radial: 'Radial gradient',
    hatch: 'Hatching',
    dots: 'Dots',
    grid: 'Grid',
    tile: 'Tile from artwork',
    stamp: 'Motif',
  }
  const initial = {
    color: palettes.Lagoon[0],
    end: '#4d75ce',
    angle: 45,
    opacity: 100,
    type: 'solid',
    spacing: 10,
    thickness: 2,
    paper: '#f6f7fb',
    back: true,
    size: 36,
    stamp: 'cell',
    from: tileSources[0]?.id,
  }
  const outlines = items.every((o) => Routes.line(o) || o.noFill || InkStudio.shape(o))
  let brush = { ...initial },
    cfg = { gap: 0, minArea: 0.05, centerline: true, under: outlines, merge: true, group: false }
  let assignments = {},
    palette = 'Lagoon',
    mode = 'paint',
    stack = false,
    labels = false,
    showGaps = true,
    zoom = 1,
    solution,
    gesture,
    hover = -1,
    error = '',
    frame = 0
  const history = [],
    future = []
  const capture = () => JSON.stringify([cfg, assignments])
  let initialState = capture()
  const ui = show({
    name: 'Vector fill',
    cls: 'vector-flood',
    icon: 'paint-bucket',
    toolbar:
      b('undo', 'undo-2', '', 'Undo fill') +
      b('redo', 'redo-2', '', 'Redo fill') +
      '<span class="lab-divider"></span><div id="vfModes"></div>',
    left: '<div class="lab-scroll" id="vfBrush"></div>',
    center:
      '<div class="lab-row vf-head"><strong id="vfTotal"></strong><span id="vfCount"></span><div class="spacer"></div>' +
      b('labels', 'hash', '', 'Show region numbers') +
      b('out', 'minus', '', 'Zoom out') +
      b('fit', 'scan', '', 'Fit') +
      b('in', 'plus', '', 'Zoom in') +
      '</div><div id="vfSurface"><svg xmlns="http://www.w3.org/2000/svg" aria-label="Paintable regions"><g id="vfArt"></g><g id="vfHits"></g></svg></div>' +
      '<p id="vfHint">Drag across regions to paint. Hold Option or Alt to sample, or Shift to erase.</p>',
    right: '<div class="lab-scroll" id="vfOptions"></div>',
    bottom: b('clear', 'eraser', 'Clear fills'),
    accept: 'Apply fills',
  })
  const q = ui.query,
    svg = q('#vfSurface svg'),
    cmd = (k) => q('[data-cmd="' + k + '"]')
  const index = new Map(origin.things.map((o) => [o.id, o]))
  const get = (id) => index.get(id)
  const activeColors = () => palettes[palette]
  const frame0 = geo.box(items)
  const touch = (before) => {
    if (before === capture()) return
    history.push(before)
    if (history.length > 60) history.shift()
    future.length = 0
  }
  const picked = () => Object.keys(assignments).length
  const plan = () => {
    const groups = new Map()
    for (const [id, layer] of Object.entries(assignments)) {
      const paints = layer.map(paint)
      const key = JSON.stringify(paints)
      if (!groups.has(key)) groups.set(key, { regions: [], layers: paints })
      groups.get(key).regions.push(+id)
    }
    return { ...cfg, paints: [...groups.values()] }
  }
  function paint(a) {
    const { color, end, angle, opacity, type, spacing, thickness, paper, back, stamp, from, size } = a
    const base = { color, opacity: opacity / 100, type }
    if (type === 'solid') return base
    if (type === 'tile' || type === 'stamp') {
      return {
        ...base,
        type: 'tile',
        tileSize: [size, size],
        rotate: angle,
        ...(back ? { background: paper } : {}),
        ...(type === 'stamp' ? { source: { kind: 'stamp', stamp } } : { from }),
      }
    }
    if (type === 'linear' || type === 'radial') {
      const d = (angle * Math.PI) / 180
      const x = Math.cos(d) / 2,
        y = Math.sin(d) / 2
      return {
        ...base,
        stops: [
          [0, color],
          [1, end],
        ],
        ...(type === 'linear'
          ? { start: [0.5 - x, 0.5 - y], end: [0.5 + x, 0.5 + y] }
          : { start: [0.5, 0.5], end: [1, 0.5] }),
      }
    }
    return { ...base, spacing, thickness, angle, ...(back ? { background: paper } : {}) }
  }
  function brushUI() {
    const panel = q('#vfBrush'),
      top = panel.scrollTop
    const { type } = brush
    const check = (key, title) => f(key, title, brush[key], 'check')
    const num = (key, title, min, max) => f(key, title, brush[key], 'number', { min, max })
    const select = (key, title, list) => f(key, title, brush[key], 'select', { choices: list })
    let settings = select('type', 'Fill type', Object.entries(types))
    if (type === 'linear' || type === 'radial')
      settings += both(f('color', 'Start', brush.color, 'color'), f('end', 'End', brush.end, 'color'))
    else if (type !== 'tile') settings += f('color', 'Color', brush.color, 'color')
    if (['hatch', 'dots', 'grid'].includes(type))
      settings += both(num('spacing', 'Spacing', 2, 500), num('thickness', 'Width', 0.1, 100))
    if (type === 'tile')
      settings += select(
        'from',
        'Source layer',
        tileSources.map((o) => [o.id, layerCaption(o).slice(0, 50)]),
      )
    if (type === 'stamp') settings += select('stamp', 'Motif', Object.entries(TilePaint.guide().stamps))
    if (type === 'tile' || type === 'stamp') settings += num('size', 'Tile size (px)', 2, 1000)
    if (!['solid', 'radial'].includes(type)) settings += num('angle', 'Angle (°)', -360, 360)
    if (!['solid', 'radial', 'linear'].includes(type))
      settings +=
        check('back', 'Background') + (brush.back ? f('paper', 'Paper', brush.paper, 'color') : '')
    settings +=
      f('opacity', 'Opacity (%)', brush.opacity, 'range', { min: 1, max: 100, step: 1 }) +
      f('stack', 'Layer over previous fill', stack, 'check')
    panel.innerHTML =
      '<h3>Fill</h3>' +
      settings +
      '<div class="vf-rule"></div>' +
      f('palette', 'Palette', palette, 'select', { choices: Object.keys(palettes) }) +
      '<div class="vf-colors">' +
      activeColors()
        .map(
          (c, i) =>
            '<button data-cmd="color:' +
            i +
            '" title="' +
            esc(c) +
            '" aria-label="Use ' +
            esc(c) +
            '" style="--paint:' +
            esc(c) +
            '" class="' +
            (c.toLowerCase() === brush.color.toLowerCase() ? 'current' : '') +
            '"></button>',
        )
        .join('') +
      '</div>' +
      b('auto', 'wand-sparkles', 'Auto color', 'Fill unpainted areas with this palette', 'vf-wide') +
      b('all', 'paint-bucket', 'Paint remaining', 'Apply the current fill to unpainted areas', 'vf-wide')
    panel.scrollTop = top
    icons()
  }
  function right() {
    const options =
      section(
        'Boundaries',
        f('gap', 'Close gaps up to (px)', cfg.gap, 'number', { min: 0, max: 100 }) +
          f('minArea', 'Smallest region (px²)', cfg.minArea, 'number', { min: 0, max: 1e6 }) +
          (items.some(InkStudio.shape)
            ? f('centerline', 'Use ink centerlines', cfg.centerline, 'check')
            : '') +
          '<div id="vfLinks"></div>' +
          f('bridges', 'Show joined gaps', showGaps, 'check') +
          help('Gap closing joins nearby ends in the preview. It leaves the original lines in place.'),
        true,
      ) +
      section(
        'Result',
        f('under', 'Place below outlines', cfg.under, 'check') +
          f('merge', 'Merge matching fills', cfg.merge, 'check') +
          f('group', 'Group new layers', cfg.group, 'check') +
          help(
            'Merged regions share one gradient or tile. Edit them with the Appearance controls after applying.',
          ),
        true,
      ) +
      section('Under the pointer', '<div id="vfDetail"></div>', true)
    unfold(q('#vfOptions'), options)
    detail()
    icons()
  }
  function detail() {
    const r = solution?.regions[hover]
    if (q('#vfLinks'))
      q('#vfLinks').textContent =
        (solution?.links.length || 0) + (solution?.links.length === 1 ? ' gap joined' : ' gaps joined')
    if (q('#vfDetail'))
      q('#vfDetail').innerHTML = r
        ? '<strong>Region ' +
          (r.index + 1) +
          '</strong>' +
          help(
            Math.round(r.area * 100) / 100 +
              ' px² · ' +
              r.neighbors.length +
              ' adjacent · ' +
              (assignments[r.index]?.length || 0) +
              ' fills',
          )
        : help('Point to an enclosed region to see its area.')
  }
  function solve(remap = false) {
    const old = solution
    error = ''
    try {
      solution = M.solve(items, cfg)
      if (remap && old) {
        const next = {}
        for (const region of solution.regions) {
          const id = M.at(old, region.point)
          if (id >= 0 && assignments[id]) next[region.index] = assignments[id]
        }
        assignments = next
      }
    } catch (e) {
      solution = null
      error = e.message
    }
    hover = -1
    detail()
  }
  function render() {
    if (!ui.alive()) return
    const w = Math.max(frame0.w, 1),
      h = Math.max(frame0.h, 1)
    const pad = Math.max(15, Math.max(w, h) * 0.07)
    const vw = (w + 2 * pad) / zoom,
      vh = (h + 2 * pad) / zoom
    svg.setAttribute('viewBox', [frame0.x + (w - vw) / 2, frame0.y + (h - vh) / 2, vw, vh].join(' '))
    const scale = Math.max(vw / Math.max(1, svg.clientWidth), vh / Math.max(1, svg.clientHeight))
    const regions = solution?.regions || []
    let pieces = [],
      warning = error
    try {
      if (picked() && solution) pieces = M.build(solution, plan(), get)
    } catch (e) {
      warning = e.message
    }
    const shown = cfg.under ? [...pieces, ...items] : [...items, ...pieces]
    q('#vfArt').innerHTML = shown.map((o) => svgThing(o, false)).join('')
    const bridges = showGaps
      ? (solution?.links || [])
          .map(
            ([a, b]) =>
              '<path d="M' +
              a.join(' ') +
              'L' +
              b.join(' ') +
              '" stroke="#fa7643" stroke-width="' +
              3 * scale +
              '" stroke-linecap="round" pointer-events="none"/>',
          )
          .join('')
      : ''
    q('#vfHits').innerHTML =
      bridges +
      regions
        .map(
          (r) =>
            '<path data-vf="' +
            r.index +
            '" d="' +
            r.d +
            '" fill-rule="evenodd" class="' +
            (r.index === hover ? 'vf-over' : '') +
            '"/>',
        )
        .join('') +
      (labels
        ? regions
            .map(
              ({ point: [x, y], index: i }) =>
                '<g class="vf-index" transform="translate(' +
                x +
                ' ' +
                y +
                ') scale(' +
                scale +
                ')"><circle r="10"/><text text-anchor="middle" y="4">' +
                (i + 1) +
                '</text></g>',
            )
            .join('')
        : '')
    q('#vfTotal').textContent = regions.length + (regions.length === 1 ? ' region' : ' regions')
    q('#vfCount').textContent = picked() + ' painted'
    q('#vfModes').innerHTML = toggle(
      'mode:',
      [
        ['paint', 'Paint', 'paint-bucket'],
        ['erase', 'Erase', 'eraser'],
        ['pick', 'Sample', 'pipette'],
      ],
      mode,
    )
    q('#vfSurface').dataset.mode = mode
    cmd('undo').disabled = !history.length
    cmd('redo').disabled = !future.length
    cmd('clear').disabled = !picked()
    cmd('labels').classList.toggle('is-on', labels)
    for (const k of ['all', 'auto']) cmd(k).disabled = picked() >= regions.length
    const empty = 'No enclosed areas. Adjust the gap or select more boundaries.'
    ui.message(
      warning ||
        (!regions.length
          ? empty
          : pieces.length
            ? pieces.length + ' new vector ' + (pieces.length === 1 ? 'layer' : 'layers')
            : 'Click inside a region or choose Auto color.'),
      !!warning || !regions.length,
    )
    ui.wait(!!warning || !pieces.length)
    icons()
  }
  function queue() {
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0
        render()
      })
  }
  const touchAt = (i) => {
    const g = gesture
    if (!g || i < 0 || g.seen.has(i)) return
    g.seen.add(i)
    const current = assignments[i] || []
    if (g.mode === 'pick') {
      if (current.length) brush = { ...current.at(-1) }
      else {
        const r = solution.regions[i]
        const source = items.find((o) => r.sources.includes(o.id) && o.color)
        if (!source) return
        brush = { ...brush, color: source.noFill ? source.stroke || source.color : source.color }
      }
      mode = 'paint'
      brushUI()
    } else if (g.mode === 'erase') delete assignments[i]
    else assignments[i] = [...(stack ? current : []), { ...brush }].slice(-16)
    queue()
  }
  const pos = (event) => {
    const pt = svg.createSVGPoint()
    pt.x = event.clientX
    pt.y = event.clientY
    return pt.matrixTransform(svg.getScreenCTM().inverse())
  }
  function hoverAt(i) {
    if (i === hover) return
    q('#vfHits .vf-over')?.classList.remove('vf-over')
    hover = i
    if (i >= 0) q('[data-vf="' + i + '"]')?.classList.add('vf-over')
    detail()
  }
  svg.onpointerdown = (e) => {
    if (gesture || !solution || e.button !== 0) return
    const t = pos(e),
      id = M.at(solution, [t.x, t.y])
    if (id < 0) return
    e.preventDefault()
    svg.setPointerCapture(e.pointerId)
    gesture = {
      start: capture(),
      t,
      seen: new Set(),
      mode: e.altKey ? 'pick' : e.shiftKey ? 'erase' : mode,
    }
    hoverAt(id)
    touchAt(id)
  }
  svg.onpointermove = (e) => {
    if (!solution) return
    if (!gesture) {
      hoverAt(e.target.hasAttribute('data-vf') ? +e.target.dataset.vf : -1)
      return
    }
    const t = pos(e),
      u = gesture.t
    const x = t.x - u.x,
      y = t.y - u.y
    const steps = Math.max(1, Math.min(96, Math.ceil(Math.hypot(e.movementX, e.movementY) / 3)))
    let id = -1
    for (let j = 1; j <= steps; j++) {
      id = M.at(solution, [u.x + (x * j) / steps, u.y + (y * j) / steps])
      if (gesture.mode !== 'pick') touchAt(id)
    }
    gesture.t = t
    hoverAt(id)
  }
  svg.onpointerleave = () => hoverAt(-1)
  svg.onpointerup = svg.onlostpointercapture = () => {
    if (!gesture) return
    touch(gesture.start)
    gesture = null
    queue()
  }
  const move = (src, dest) => {
    if (!src.length) return
    dest.push(capture())
    ;[cfg, assignments] = JSON.parse(src.pop())
    solve()
    right()
    render()
  }
  ui.action = (code) => {
    const [key, v] = code.split(':')
    if (key === 'accept') {
      if (origin !== doc) throw Error('The active page changed. Reopen Vector fill.')
      const r = engine.author.edit(doc, [{ op: 'flood', ids: items.map((o) => o.id), options: plan() }])
      ui.close()
      return change(() => {
        doc = r.doc
        sel = r.selection
      })
    }
    if (key === 'undo') return move(history, future)
    if (key === 'redo') return move(future, history)
    const old = capture()
    if (key === 'mode') mode = v
    if (key === 'color') {
      brush.color = activeColors()[+v]
      if (brush.type === 'tile') brush.type = 'solid'
      mode = 'paint'
      brushUI()
    }
    if (key === 'all' || key === 'auto') {
      const ids = solution.regions.filter((r) => !assignments[r.index]).map((r) => r.index)
      if (key === 'all') for (const i of ids) assignments[i] = [{ ...brush }]
      else
        for (const entry of M.automatic(solution, activeColors(), ids))
          for (const i of entry.regions) assignments[i] = [{ ...initial, color: entry.color }]
    }
    if (key === 'clear') assignments = {}
    if (key === 'labels') labels = !labels
    if (key === 'out') zoom = Math.max(0.25, zoom / 1.3)
    if (key === 'in') zoom = Math.min(6, zoom * 1.3)
    if (key === 'fit') zoom = 1
    touch(old)
    render()
  }
  ui.field = (key, el, event) => {
    if (event === 'input') return
    const numeric = el.type === 'number' || el.type === 'range'
    if (numeric && (!Number.isFinite(el.valueAsNumber) || !el.validity.valid)) {
      right()
      return brushUI()
    }
    const v = numeric ? el.valueAsNumber : el.type === 'checkbox' ? el.checked : el.value
    if (key === 'palette') {
      palette = v
      return brushUI()
    }
    if (key === 'stack') {
      stack = v
      return
    }
    if (key === 'bridges') {
      showGaps = v
      return queue()
    }
    if (Object.hasOwn(cfg, key)) {
      const old = capture()
      cfg[key] = v
      if (['gap', 'minArea', 'centerline'].includes(key)) solve(true)
      touch(old)
    } else {
      brush[key] = v
      mode = 'paint'
      if (['color', 'type', 'back'].includes(key)) brushUI()
    }
    queue()
  }
  ui.dirty = () => capture() !== initialState
  ui.events.signal.addEventListener('abort', () => {
    if (frame) cancelAnimationFrame(frame)
  })
  solve()
  brushUI()
  right()
  render()
  queue()
}
acts.vectorFill = () => openVectorFlood()
