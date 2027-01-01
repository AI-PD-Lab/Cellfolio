// Dialog for non-destructive constructions, region picking and precise page-space
// path edits. The preview never writes back into the selection.
function openPathStudio(requested) {
  const P = PathStudio,
    W = P.warpTools
  const os = doc.things.filter((o) => sel.includes(o.id))
  if (!os.length || os.some((o) => o.locked || o.hidden || !P.shape(o)))
    return toast('Select unlocked shapes, curves or ordinary lines first.')
  const base = os[0],
    n = os.length
  const current = (n === 1 || W.same(os)) && base.construction?.settings
  const activeStroke = os.find(P.profileSource)
  const sharedProfile = n > 1 && n <= 64 && activeStroke && os.every(P.canPressure)
  const boxes = geo.box(os)
  const { button: b, show, field: f, both, help, toggle } = LabUI
  const pair = (a, b) => [a, b],
    upper = (v) => v.charAt(0).toUpperCase() + v.slice(1)
  const opts = (l) => l.map((v) => [v, upper(v)])
  const labels = {
    compound: [
      'combine',
      'Live compound',
      'Combine overlapping shapes and adjust individual sources at any time.',
    ],
    build: [
      'shapes',
      'Shape builder',
      'Click regions to include or remove them. Drag across several regions to select them together.',
    ],
    divide: ['grid-2x2', 'Divide', 'Split every overlap into separate shapes.'],
    combine: ['group', 'Make one path', 'Combine paths, including holes, without removing overlaps.'],
    separate: ['ungroup', 'Separate paths', 'Turn disconnected islands into independent layers.'],
    knife: ['scissors', 'Knife', 'Drag across the artwork to cut it into independent paths.'],
    corners: [
      'spline',
      'Corners',
      'Drag a corner to shape it. Shift-click to select several, or draw a box around them.',
    ],
    contour: ['copy', 'Contour', 'A positive distance grows the outline. Negative values shrink it.'],
    expand: ['scan', 'Expand stroke', 'Convert a continuous stroke into a closed filled path.'],
    profile: [
      'pen-tool',
      'Stroke pressure',
      'Drag the side handles to adjust width. Shift-drag one side. Click the centerline to add a handle.',
    ],
    warp: ['grid-3x3', 'Warp', 'Bend the selection, edit a mesh or move four perspective corners.'],
    blend: [
      'blend',
      'Blend shapes',
      'Create separate intermediate curves with interpolated shape and color. The two originals remain editable.',
    ],
    nodes: [
      'mouse-pointer-2',
      'Select nodes',
      'Click a point or drag a selection. Shift adds points. Drag the selection to translate.',
    ],
    convert: [
      'spline',
      'Convert to curves',
      'Bake each outline as an editable Bézier path. Lines convert to their centerline.',
    ],
    join: ['merge', 'Join paths', 'Join open curves from back to front using the nearest available ends.'],
    close: ['circle', 'Close paths', 'Draw a closing segment between the last and first points.'],
    open: ['circle-dashed', 'Open paths', 'Remove the closing segment of each path.'],
    reverse: ['arrow-right-left', 'Reverse', 'Reverse the drawing direction of each curve.'],
    smooth: ['waves', 'Smooth', 'Interpolate smooth handles through the existing points.'],
    simplify: [
      'wand-sparkles',
      'Simplify',
      'Fit the path to fewer nodes. Increase tolerance to simplify further.',
    ],
    flatten: [
      'triangle',
      'Flatten',
      'Replace curves with short straight segments using the given error tolerance.',
    ],
    release: ['ungroup', 'Recover sources', 'Restore the individual source paths of this live object.'],
    bake: [
      'check-check',
      'Bake geometry',
      'Keep the visible curve and discard stored construction inputs.',
    ],
  }
  const groups = [
    ['Shape tools', 'compound build divide knife corners contour warp blend'],
    ['Strokes', 'profile expand'],
    ['Paths', 'nodes convert join open close reverse combine separate smooth simplify flatten'],
  ]
  if (current) groups.unshift(['Live construction', 'release bake'])
  const multi = new Set(['compound', 'build', 'divide', 'combine', 'blend'])
  const disabled = (k) =>
    k === 'profile' && n > 1 && activeStroke && !sharedProfile
      ? 'Select up to 64 pressure strokes, ordinary lines and unfilled curves.'
      : current?.action === k
        ? ''
        : multi.has(k) && n < 2
          ? 'Select at least two shapes.'
          : k === 'blend' && n !== 2
            ? 'Select exactly two shapes.'
            : k === 'nodes' && n !== 1
              ? 'Select a single path.'
              : ''
  const first =
    (requested && !disabled(requested) ? requested : '') ||
    (sharedProfile ? 'profile' : '') ||
    current?.action ||
    (n > 1
      ? os.some(Routes.line)
        ? 'join'
        : 'compound'
      : Routes.line(base) || base.noFill
        ? 'profile'
        : base.kind === 'rect'
          ? 'corners'
          : 'contour')
  const goButtons = groups
    .map(
      ([name, group]) =>
        '<div class="pt-group"><h4>' +
        name +
        '</h4>' +
        group
          .split(' ')
          .map((k) =>
            b(
              'mode:' + k,
              labels[k][0],
              labels[k][1],
              disabled(k) || labels[k][2],
              '',
              disabled(k) ? 'disabled' : '',
            ),
          )
          .join('') +
        '</div>',
    )
    .join('')
  let mode = first,
    settings,
    frame,
    source,
    sourceShapes,
    sourceBox,
    revise,
    regionList,
    anchors,
    cornerTool,
    compIndex = 0,
    pressure = 0,
    meshIndex = [0, 0],
    meshDrag = 'point',
    nodeAction = 'transformNodes',
    knifeKind = 'line'
  let keep = false,
    live = true,
    original = false,
    context = 'detail',
    scale = 1,
    drag,
    changed = false,
    valid = false,
    activeKey = ''
  let undo = [],
    redo = [],
    last = ''
  const ui = show({
    name: 'Curve studio',
    icon: 'spline',
    cls: 'path-studio',
    toolbar:
      b('undo', 'undo-2', '', 'Undo setting') +
      b('redo', 'redo-2', '', 'Redo setting') +
      '<span class="lab-divider"></span>' +
      b('original', 'columns-2', 'Original', 'Toggle original paths') +
      '<label class="lab-check pt-copy"><input type="checkbox" data-bind="keep"><span>Keep originals</span></label>',
    left:
      '<div class="lab-side-head"><h3>Curve tools</h3><span id="ptTarget"></span></div><div class="lab-scroll" id="ptTools">' +
      goButtons +
      '</div>',
    center:
      '<div class="lab-row pt-bar"><div id="ptScope"></div><div class="spacer"></div><span id="ptStatus"></span>' +
      b('out', 'minus', '', 'Zoom out') +
      b('fit', 'scan', 'Fit') +
      b('in', 'plus', '', 'Zoom in') +
      '</div>' +
      '<div id="ptSurface"><svg xmlns="http://www.w3.org/2000/svg" aria-label="Path preview"></svg></div>' +
      '<div class="lab-help" id="ptHint"></div>',
    right:
      '<div class="lab-side-head"><h3 id="ptTitle"></h3></div><div class="lab-scroll" id="ptInspector"></div>',
    bottom: b('reset', 'rotate-ccw', 'Reset tool'),
    accept: 'Apply to figure',
  })
  const { query: q, all } = ui
  const svg = q('#ptSurface svg'),
    panel = q('#ptInspector')
  const cmd = (k) => q('[data-cmd="' + k + '"]')
  const range = (k, t, v, lo, hi, step = 1) => f(k, t, v, 'range', { min: lo, max: hi, step })
  const number = (k, t, v, min, max, step = 0.1) =>
    f(k, t, Math.round(v * 10000) / 10000, 'number', { step, min, max })
  const select = (k, t, v, choices) => f(k, t, v, 'select', { choices })
  const check = (k, t, v) => f(k, t, v, 'check')
  const small = (k, i, t) => b(k, i, '', t)
  const row = (body) => '<div class="lab-row pt-row">' + body + '</div>'
  const clamp = (a, b, v) => Math.max(a, Math.min(b, v))
  const round = (v) => Math.round(v * 10) / 10
  const model = () => JSON.stringify({ settings, live, nodeAction, keep, knifeKind })
  const activeInputs = () => [...new Set(settings.nodes ?? anchors.map((_, i) => i))]
  const screen = (e) => new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse())
  const selectMode = (k) => {
    mode = k
    scale = 1
    original = false
    live = true
    compIndex = 0
    meshIndex = [0, 0]
    meshDrag = 'point'
    pressure = 0
    nodeAction = 'transformNodes'
    knifeKind = 'line'
    const sharing = k === 'profile' && sharedProfile
    revise = sharing || (current && current.action === k)
    source = sharing
      ? [activeStroke, ...os.filter((o) => o !== activeStroke)].map((o) =>
          P.profileSource(o) ? P.inputs(o)[0] : o,
        )
      : revise
        ? os.flatMap((o) => P.inputs(o))
        : os
    sourceShapes = source.map((o) => P.from(k === 'corners' && o.kind === 'rect' ? { ...o, radius: 0 } : o))
    sourceBox = geo.box(
      sourceShapes.map((p) => ({ x: p.bounds.x, y: p.bounds.y, w: p.bounds.width, h: p.bounds.height })),
    )
    const { x, y, w, h } = sourceBox
    const weight = (base.weight || 6) * Appearance.strokeFactor(base)
    const v = revise
      ? k === 'profile'
        ? StrokeProfile.current(sharing ? activeStroke : base)
        : clone(current)
      : { action: k }
    if (sharing) v.sameWidth = false
    regionList = null
    if (k === 'build') regionList = P.regions(sourceShapes)
    anchors = []
    for (const p of P.paths(sourceShapes[0]))
      for (const s of p.segments) anchors.push([s.point.x, s.point.y])
    if (k === 'nodes' && anchors.length > 4000) throw Error('Simplify to 4,000 nodes or fewer first.')
    if (k === 'compound')
      v.components = source.map((o, index) => ({
        index,
        operator: o.operator || 'unite',
        enabled: !o.hidden,
        angle: 0,
        dx: 0,
        dy: 0,
        scale: 1,
      }))
    if (!revise) {
      if (k === 'profile')
        Object.assign(v, {
          width: Math.min(150, Math.max(weight, 12)),
          profile: clone(P.profiles.brush),
          smooth: true,
        })
      if (k === 'contour')
        Object.assign(v, { amount: Math.max(3, round(Math.min(w, h) * 0.07)), join: 'round', miter: 4 })
      if (k === 'corners')
        Object.assign(v, { corner: 'round', radius: Math.max(4, round(Math.min(w, h) * 0.14)) })
      if (k === 'expand')
        Object.assign(v, {
          width: Math.min(1000, Math.max(1, round(weight))),
          join: 'round',
          cap: 'round',
          side: 'center',
          miter: 4,
        })
      if (k === 'warp') Object.assign(v, { warp: 'bend', amount: 0.23, samples: 90, together: n > 1 })
      if (k === 'blend') Object.assign(v, { steps: 5, ease: 'linear', samples: 100, match: true })
      if (k === 'knife')
        Object.assign(v, {
          cuts: [
            [x - w * 0.1, y + h * 0.68],
            [x + w * 1.1, y + h * 0.32],
          ],
          smooth: false,
        })
      if (k === 'build') Object.assign(v, { regions: [], separate: true, base: 0 })
      if (k === 'combine') v.winding = 'evenodd'
      if (k === 'join') v.match = true
      if (k === 'smooth') Object.assign(v, { type: 'catmull-rom', amount: 0.5 })
      if (k === 'flatten' || k === 'simplify') v.tolerance = k === 'flatten' ? 0.25 : 1.5
      if (k === 'nodes')
        Object.assign(v, { nodes: [], dx: 0, dy: 0, angle: 0, scale: 1, axis: 'x', edge: 'center', t: 0.5 })
    }
    settings = v
    cornerTool = k === 'corners' && n === 1 ? pathCornerControls(sourceShapes[0], v, q) : null
    q('#ptTitle').textContent = labels[k][1] + (revise ? ' · edit' : '')
    q('#ptTarget').textContent = n === 1 ? layerCaption(base) : n + ' selected layers'
    q('#ptHint').textContent = labels[k][2]
    all('#ptTools button').forEach((el) => el.classList.toggle('is-on', el.dataset.cmd === 'mode:' + k))
    cmd('mode:' + k)?.scrollIntoView({ block: 'nearest' })
    const pad = Math.max(24, Math.max(w, h, boxes.w, boxes.h) * 0.23)
    const gridBox =
      k === 'warp'
        ? geo.box(
            [
              [0, 0],
              [1, 0],
              [0, 1],
              [1, 1],
            ].map((pair) => {
              const [x, y] = warpFrame().page(pair)
              return { x, y, w: 0, h: 0 }
            }),
          )
        : null
    const box = geo.box([sourceBox, boxes, ...(gridBox ? [gridBox] : [])])
    frame = { x: box.x - pad, y: box.y - pad, w: box.w + pad * 2, h: box.h + pad * 2 }
    last = model()
    undo = []
    redo = []
    update(true)
  }
  const args = () => {
    if (mode === 'nodes') {
      const a = { ...settings, action: nodeAction, keep }
      if (nodeAction === 'node') a.type = settings.type || 'smooth'
      return a
    }
    if (mode === 'profile' && sharedProfile) {
      const { profile, reverse, smooth, sameWidth, width } = settings
      return { action: 'pressure', profile, reverse, smooth, ...(sameWidth ? { width } : {}), keep }
    }
    if (revise) return { ...settings, action: 'revise', keep }
    return { ...settings, keep, live }
  }
  function record(key = '', group = false) {
    const value = model()
    if (value !== last) {
      if (!group || !key || activeKey !== key) undo.push(last)
      if (undo.length > 60) undo.shift()
      changed = true
      original = false
      redo = []
    }
    last = value
    activeKey = key
    cmd('undo').disabled = !undo.length
    cmd('redo').disabled = !redo.length
  }
  function history(forward) {
    const a = forward ? redo : undo,
      d = forward ? undo : redo
    if (!a.length) return
    d.push(model())
    last = a.pop()
    ;({ settings, keep, live, knifeKind, nodeAction } = JSON.parse(last))
    pressure = Math.min(pressure, (settings.profile?.length || 1) - 1)
    meshIndex = [0, 0]
    original = false
    update()
  }
  function profileHandles(v, z, guide) {
    const path = P.paths(sourceShapes[0])[0]
    if (!(path.length > 0)) return ''
    let html =
      guide(path.pathData, '#5741bb', 'pointer-events="none"') +
      `<path data-point="width-path" d="${path.pathData}" stroke="transparent" stroke-width="${13 * z}" fill="none" pointer-events="stroke"/>`
    const dots = []
    let handles
    try {
      handles = StrokeProfile.handles(path, v)
    } catch {
      return html
    }
    for (const a of handles) {
      const {
        index,
        point: [x, y],
        normal: [nx, ny],
      } = a
      const color = pressure === index ? '#c32969' : '#654aca'
      const l = a.left + 9 * z,
        r = a.right + 9 * z
      const u = x + l * nx,
        t = y + l * ny,
        m = x - r * nx,
        n = y - r * ny
      html += `<path d="M${u} ${t}L${m} ${n}" stroke="white" stroke-width="${3 * z}" pointer-events="none"/><path d="M${u} ${t}L${m} ${n}" stroke="${color}" stroke-width="${1.35 * z}" pointer-events="none"/>`
      const dot = (k, x, y, label) =>
        `<circle data-point="width-${k}-${index}" cx="${x}" cy="${y}" r="${4.4 * z}" stroke="${k === 'at' ? '#fff' : color}" stroke-width="${1.8 * z}" fill="${k === 'at' ? color : '#fff'}"><title>${label}</title></circle>`
      dots.push(
        dot('left', u, t, 'Left · ' + round(a.left) + ' px'),
        dot('right', m, n, 'Right · ' + round(a.right) + ' px'),
        dot('at', x, y, 'Handle ' + (index + 1) + ' · ' + round(a.at * 100) + '%'),
      )
      if (drag?.kind === 'edge' && pressure === index)
        html += `<g pointer-events="none" transform="translate(${x + 12 * z} ${y - 32 * z}) scale(${z})"><rect rx="5" width="93" height="23" fill="#38266e"/><text x="46.5" y="16" text-anchor="middle" fill="#fff" font-size="12">${round(a.left + a.right)} px</text></g>`
    }
    return html + dots.join('')
  }
  function pressureDown(v, p, key, event) {
    const path = P.paths(sourceShapes[0])[0]
    const [, side, i] = key.split('-')
    const at = () => StrokeProfile.nearest(path, v, [p.x, p.y])
    if (side === 'path') {
      const t = at()
      if (v.profile.some((a) => Math.abs(a[0] - t) < 0.004)) return
      try {
        StrokeProfile.edit(v, { at: t })
        pressure = v.profile.findIndex((a) => a[0] === t)
      } catch (error) {
        ui.message(error.message, true)
        return
      }
    } else {
      pressure = +i
      if (event.altKey) {
        if (!pressure || pressure === v.profile.length - 1)
          return ui.message('Keep the start and end handles.')
        v.profile.splice(pressure, 1)
        pressure--
        return update()
      }
    }
    const a = StrokeProfile.handles(path, v)[pressure]
    const transform = svg.getScreenCTM()
    const z = 1 / Math.hypot(transform.a, transform.b)
    const separate = event.shiftKey
    drag = {
      kind: 'edge',
      path,
      handle: a,
      side: side === 'path' ? 'at' : side,
      offset: 9 * z,
      separate,
      from: p,
    }
    inspector()
  }
  function pressureMove(v, p, drag, e) {
    const { path, side, handle } = drag
    if (side === 'at') {
      if (!pressure || pressure >= v.profile.length - 1) return
      const at = StrokeProfile.nearest(path, v, [p.x, p.y])
      const a = v.profile[pressure - 1][0],
        b = v.profile[pressure + 1][0]
      if (b - a > 0.0002) StrokeProfile.edit(v, { index: pressure, at: clamp(a + 0.0001, b - 0.0001, at) })
    } else {
      const data = StrokeProfile.drag(v, handle, side, [p.x, p.y], drag.offset, drag.separate || e.shiftKey)
      StrokeProfile.edit(v, { index: pressure, ...data })
    }
    const row = v.profile[pressure]
    const { left, right } = StrokeProfile.edges(v, row)
    for (const [key, value] of Object.entries({
      edgeLeft: left,
      edgeRight: right,
      pressureX: row[0] * 100,
      pressureY: row[1] * 100,
    })) {
      const field = q('[data-bind="' + key + '"]')
      if (field) field.value = round(value)
    }
    pressureGraph()
  }
  function profileChoices(v) {
    const same = JSON.stringify(v.profile)
    const buttons = Object.entries(P.profiles).map(([id, profile]) => {
      const shape = { width: 1, profile, smooth: !P.linearProfile(id) }
      const points = StrokeProfile.positions(68, shape)
      const upper = [],
        lower = []
      for (const x of points) {
        const { width, balance } = StrokeProfile.at(shape, x)
        const a = round(2 + 48 * x) + ' '
        upper.push(a + round(12 - 7.5 * width * (1 + balance)))
        lower.push(a + round(12 + 7.5 * width * (1 - balance)))
      }
      const label = P.profileName(id),
        active = same === JSON.stringify(profile)
      return (
        '<button type="button" title="' +
        label +
        '" aria-label="' +
        label +
        ' width" aria-pressed="' +
        active +
        '" data-cmd="widthShape:' +
        id +
        '"><svg viewBox="0 -5 52 34" aria-hidden="true"><path fill="currentColor" d="M' +
        upper.concat(lower.reverse()).join('L') +
        'Z"/></svg></button>'
      )
    })
    return (
      '<div class="pt-width-shapes" role="group" aria-label="Width presets">' + buttons.join('') + '</div>'
    )
  }
  function choosePressure(v, id) {
    v.profile = clone(P.profiles[id])
    v.smooth = !P.linearProfile(id)
    pressure = 0
  }
  function profilePanel(v) {
    const l = v.profile
    pressure = clamp(0, l.length - 1, pressure)
    const p = l[pressure]
    return (
      select(
        'profilePreset',
        'Width preset',
        Object.keys(P.profiles).find((k) => JSON.stringify(P.profiles[k]) === JSON.stringify(l)) ||
          'custom',
        [['custom', 'Custom'], ...Object.keys(P.profiles).map((k) => [k, P.profileName(k)])],
      ) +
      profileChoices(v) +
      (sharedProfile
        ? help(
            'Editing all ' +
              n +
              ' strokes from the centerline of “' +
              layerCaption(activeStroke) +
              '”. Each stroke keeps its own path and color.',
          ) + check('sameWidth', 'Use the same base width', v.sameWidth)
        : '') +
      (sharedProfile && !v.sameWidth
        ? help('Widths are relative to each stroke. Edge distances below refer to the highlighted line.')
        : number('width', 'Base width (px)', v.width, 0.1, 1000)) +
      '<svg id="ptPressure" viewBox="0 0 236 146" aria-label="Edit stroke pressure"></svg>' +
      row(
        small('pressurePrev', 'chevron-left', 'Previous handle') +
          '<span>Handle ' +
          (pressure + 1) +
          ' of ' +
          l.length +
          '</span>' +
          small('pressureNext', 'chevron-right', 'Next handle') +
          '<div class="spacer"></div>' +
          small('pressureRemove', 'trash-2', 'Remove handle'),
      ) +
      both(
        number('pressureX', 'Position (%)', p[0] * 100, 0, 100),
        number('pressureY', 'Width (%)', p[1] * 100, 0, 800),
      ) +
      both(
        number('edgeLeft', 'Left edge (px)', StrokeProfile.edges(v, p).left, 0, v.width * 8),
        number('edgeRight', 'Right edge (px)', StrokeProfile.edges(v, p).right, 0, v.width * 8),
      ) +
      row(
        b('pressureCenter', 'align-center-vertical', 'Center') +
          b('pressureSwap', 'arrow-right-left', 'Swap sides'),
      ) +
      help(
        'The width graph shows the full stroke. Teal shows the left distance when an edge is adjusted separately.',
      ) +
      check('smooth', 'Smooth transitions', v.smooth !== false) +
      check('reverse', 'Reverse profile', v.reverse) +
      row(
        b('mirrorProfile', 'arrow-right-left', 'Mirror all') +
          b('centerProfile', 'align-center-vertical', 'Center all'),
      )
    )
  }
  function pressureGraph() {
    const area = q('#ptPressure')
    if (!area) return
    const l = settings.profile
    const height =
      drag?.kind === 'pressure' ? drag.height : Math.max(2, Math.ceil(Math.max(...l.map((p) => p[1]))))
    const pt = ([x, y]) => [10 + x * 216, 132 - (y / height) * 118]
    const line = (values) => {
      const pts = values.map(pt)
      return pts
        .map(([x, y], i) => {
          if (!i) return x + ' ' + y
          if (settings.smooth === false) return 'L' + x + ' ' + y
          const [u, v] = pts[i - 1]
          return 'C' + (u + (x - u) / 3) + ' ' + v + ' ' + (x - (x - u) / 3) + ' ' + y + ' ' + x + ' ' + y
        })
        .join('')
    }
    const path = line(l)
    const separate = l.some((row) => row[2] != null || settings.nib?.offset)
    const side = separate
      ? line(l.map((row) => [row[0], StrokeProfile.edges(settings, row).left / settings.width]))
      : ''
    area.innerHTML =
      '<path d="M10 132H226M10 14H226M10 73H226M118 14V132" stroke="#d7dbe9" stroke-dasharray="3 3" fill="none"/>' +
      '<path d="M10 132L' +
      path +
      'L226 132Z" fill="#e1dcfa"/>' +
      (side
        ? '<path d="M10 132L' +
          side +
          'L226 132Z" fill="#bce3de" /><path d="M' +
          side +
          '" stroke="#177d79" stroke-width="1.5" fill="none"/>'
        : '') +
      '<path d="M' +
      path +
      '" stroke="#6445de" fill="none" stroke-width="2"/>' +
      l
        .map(
          (p, i) =>
            '<circle data-pressure="' +
            i +
            '" cx="' +
            pt(p)[0] +
            '" cy="' +
            pt(p)[1] +
            '" r="5.6" fill="' +
            (i === pressure ? '#6140da' : 'white') +
            '" stroke="#6140da" stroke-width="2"/>',
        )
        .join('')
    const pos = (e) => new DOMPoint(e.clientX, e.clientY).matrixTransform(area.getScreenCTM().inverse())
    area.onpointerdown = (e) => {
      if (e.button !== 0) return
      e.preventDefault()
      const i = e.target.dataset.pressure
      if (i != null) pressure = Number(i)
      else {
        const p = pos(e),
          x = clamp(0, 1, (p.x - 10) / 216)
        if (l.length >= 64 || l.some((v) => Math.abs(v[0] - x) < 0.004)) return
        pressure = l.findIndex((v) => v[0] > x)
        StrokeProfile.edit(settings, { at: x, value: clamp(0, height, ((132 - p.y) * height) / 118) })
      }
      drag = { kind: 'pressure', height }
      area.setPointerCapture(e.pointerId)
      pressureGraph()
    }
    area.onpointermove = (e) => {
      if (drag?.kind !== 'pressure') return
      const p = pos(e)
      if (pressure > 0 && pressure < l.length - 1)
        l[pressure][0] = clamp(l[pressure - 1][0] + 0.001, l[pressure + 1][0] - 0.001, (p.x - 10) / 216)
      l[pressure][1] = clamp(0, height, ((132 - p.y) * height) / 118)
      pressureGraph()
      queue()
    }
    area.onpointerup = area.onpointercancel = () => {
      if (drag?.kind === 'pressure') {
        drag = null
        update()
      }
    }
  }
  function compoundPanel(v) {
    const list = v.components,
      c = list[compIndex]
    return (
      '<div class="pt-parts">' +
      source
        .map((o, i) =>
          b(
            'part:' + i,
            list[i].enabled ? 'layers' : 'eye-off',
            o.layerName || o.name || 'Source ' + (i + 1),
            'Select this source',
            i === compIndex ? 'is-on' : '',
          ),
        )
        .join('') +
      '</div>' +
      help('Drag the highlighted outline to reposition this source.') +
      check('part.enabled', 'Include this source', c.enabled) +
      (compIndex
        ? select('part.operator', 'Operation', c.operator, [
            ['unite', 'Union'],
            ['subtract', 'Subtract'],
            ['intersect', 'Intersect'],
            ['exclude', 'Exclude overlap'],
          ])
        : '') +
      both(
        number('part.dx', 'Offset X (px)', c.dx, -50000, 50000),
        number('part.dy', 'Offset Y (px)', c.dy, -50000, 50000),
      ) +
      range('part.angle', 'Rotation (°)', c.angle, -180, 180) +
      range('part.scale', 'Scale', c.scale, 0.05, 4, 0.01)
    )
  }
  function buildPanel(v) {
    return (
      row(
        b('regionsAll', 'check-check', 'All') +
          b('regionsNone', 'x', 'None') +
          b('invert', 'repeat', 'Invert'),
      ) +
      select(
        'base',
        'Use colors from',
        v.base,
        source.map((o, i) => [i, o.layerName || 'Shape ' + (i + 1)]),
      ) +
      check('separate', 'Keep other regions', v.separate) +
      check('discard', 'Cut selected regions away', v.discard) +
      '<h4>Regions</h4><div class="pt-parts">' +
      regionList
        .map((r) =>
          b(
            'region:' + r.index,
            v.regions.includes(r.index) ? 'check-square' : 'square',
            'Region ' + (r.index + 1) + ' · ' + Math.round(r.area) + ' px²',
            'Toggle region',
            v.regions.includes(r.index) ? 'is-on' : '',
          ),
        )
        .join('') +
      '</div>'
    )
  }
  function warpPanel(v) {
    let out = select('warp', 'Distortion', v.warp, Object.entries(W.names))
    if (n > 1)
      out += revise
        ? help('All ' + n + ' layers share one frame. Their colors stay separate.')
        : check('together', 'Warp the selection together', v.together)
    if (v.mesh) {
      const [r, c] = meshIndex
      const l = v.mesh
      if (W.canResize(v.warp)) {
        const sizes = Array.from({ length: 8 }, (_, i) => '' + (i + 2))
        out += both(select('rows', 'Rows', l.length, sizes), select('cols', 'Columns', l[0].length, sizes))
      }
      const handles = W.handles(v.warp, l)
      const kind = (i, j) => (v.warp === 'envelope' ? (i % 3 || j % 3 ? 'Handle' : 'Corner') : 'Point')
      out +=
        select(
          'meshIndex',
          'Selected control',
          r + '-' + c,
          handles.map(([i, j]) => [i + '-' + j, kind(i, j) + ' · row ' + (i + 1) + ', column ' + (j + 1)]),
        ) +
        both(
          number('meshX', 'X (%)', 100 * l[r][c][0], -1000, 1000),
          number('meshY', 'Y (%)', 100 * l[r][c][1], -1000, 1000),
        )
      if (W.canResize(v.warp))
        out += select('meshDrag', 'Move', meshDrag, [
          ['point', 'One point'],
          ['row', 'Whole row'],
          ['column', 'Whole column'],
          ['grid', 'Whole grid'],
        ])
      out += row(b('restorePoint', 'undo-2', 'Reset point') + b('restoreGrid', 'grid-3x3', 'Reset grid'))
      out += help(
        v.warp === 'envelope'
          ? 'Drag the round handles to curve each edge. Moving a corner carries its two handles with it.'
          : W.canResize(v.warp)
            ? 'Drag a point or nudge it with the arrow keys. Grid changes sample the current warp. Add points to refine it.'
            : 'Drag the four corners. Hold Shift to move along a single axis.',
      )
    } else {
      out += range('amount', 'Amount', v.amount, -1.5, 1.5, 0.01)
    }
    if (!W.canResize(v.warp))
      out += row(b('refine', 'grid-3x3', 'Refine as a smooth mesh', 'Fit a 5 by 5 grid to this warp'))
    return (
      out +
      check('flip', 'Transpose axes', v.flip) +
      range('samples', 'Resolution', v.samples || 90, 12, 240)
    )
  }
  function warpFrame() {
    return (
      (revise && W.recover(base)) || W.frame(settings.together ? sourceShapes : sourceShapes.slice(0, 1))
    )
  }
  function movePoint(xy, original = settings.mesh, which = meshDrag) {
    const v = settings
    v.mesh = W.setPoint(v.warp, original, ...meshIndex, xy, W.canResize(v.warp) ? which : 'point')
  }
  function nodesPanel(v) {
    let out =
      row(
        b('nodeAll', 'check-check', 'All') +
          b('nodeNone', 'x', 'None') +
          b('nodeInvert', 'repeat', 'Invert'),
      ) +
      select('nodeAction', 'Node operation', nodeAction, [
        ['transformNodes', 'Move, scale, rotate'],
        ['alignNodes', 'Align'],
        ['distributeNodes', 'Distribute'],
        ['node', 'Convert handles'],
        ['split', 'Insert after each'],
        ['break', 'Break at selection'],
        ['removeNodes', 'Delete'],
      ])
    if (nodeAction === 'transformNodes')
      out +=
        both(
          number('dx', 'Move X (px)', v.dx, -50000, 50000),
          number('dy', 'Move Y (px)', v.dy, -50000, 50000),
        ) +
        range('angle', 'Rotate (°)', v.angle, -180, 180) +
        range('scale', 'Scale', v.scale, 0.01, 4, 0.01)
    if (nodeAction === 'node')
      out += select('type', 'Handles', v.type || 'smooth', [
        ['smooth', 'Smooth'],
        ['corner', 'Sharp'],
        ['symmetric', 'Symmetric'],
      ])
    if (nodeAction === 'alignNodes' || nodeAction === 'distributeNodes')
      out += select('axis', 'Axis', v.axis, [
        ['x', 'Horizontal'],
        ['y', 'Vertical'],
      ])
    if (nodeAction === 'alignNodes')
      out += select('edge', 'Position', v.edge, [
        ['min', 'Start'],
        ['center', 'Center'],
        ['max', 'End'],
      ])
    if (nodeAction === 'split') out += range('t', 'Segment fraction', v.t, 0.01, 0.99, 0.01)
    return out + help(v.nodes.length + ' of ' + anchors.length + ' nodes selected.')
  }
  function inspector(reset = false) {
    const v = settings,
      top = panel.scrollTop
    let out = ''
    if (mode === 'compound') out = compoundPanel(v)
    if (mode === 'profile') out = profilePanel(v)
    if (mode === 'nodes') out = nodesPanel(v)
    if (mode === 'build') out = buildPanel(v)
    if (mode === 'warp') out = warpPanel(v)
    if (mode === 'corners')
      out = cornerTool
        ? cornerTool.panel(v)
        : select('corner', 'Corner style', v.corner, opts(P.corners.kinds)) +
          number('radius', 'Size (px)', v.radius, 0, 5000) +
          help('Select a single path to edit its corners separately.')
    if (mode === 'contour')
      out =
        number('amount', 'Distance (px)', v.amount, -5000, 5000) +
        range('offsetRange', 'Fine adjustment (px)', clamp(-100, 100, v.amount), -100, 100, 0.25)
    if (mode === 'expand')
      out =
        number('width', 'Stroke width (px)', v.width, 0.1, 1000) +
        select('side', 'Side', v.side, opts(['center', 'inside', 'outside'])) +
        select('cap', 'Open ends', v.cap, opts(['round', 'square', 'butt'])) +
        help(
          'Expands the centerline as a continuous stroke. Dashes and additional appearance paints are not expanded.',
        )
    if (['contour', 'expand'].includes(mode))
      out +=
        select('join', 'Join', v.join, opts(['round', 'miter', 'bevel'])) +
        (v.join === 'miter' ? number('miter', 'Miter limit', v.miter, 1, 100) : '')
    if (mode === 'combine')
      out = select('winding', 'Fill rule', v.winding, [
        ['evenodd', 'Even–odd'],
        ['nonzero', 'Nonzero'],
      ])
    if (mode === 'separate') out = check('separate', 'Release holes as new shapes', v.separate)
    if (mode === 'join')
      out = check('match', 'Join nearest ends', v.match) + check('closed', 'Close final curve', v.closed)
    if (mode === 'knife')
      out =
        select('knifeKind', 'Cut style', knifeKind, [
          ['line', 'Straight'],
          ['free', 'Freehand'],
        ]) +
        check('smooth', 'Smooth drawn cuts', v.smooth) +
        help('The cutter extends through the shape from both endpoints.')
    if (mode === 'smooth')
      out =
        select(
          'type',
          'Interpolation',
          v.type,
          opts(['catmull-rom', 'geometric', 'continuous', 'asymmetric']),
        ) + range('amount', 'Factor', v.amount, 0, 1, 0.01)
    if (['simplify', 'flatten', 'expand', 'profile', 'warp', 'contour'].includes(mode))
      out += number('tolerance', 'Tolerance (px)', v.tolerance ?? 0.15, 0.01, 8, 0.01)
    if (mode === 'blend')
      out =
        number('steps', 'Intermediate shapes', v.steps, 1, 200, 1) +
        select('ease', 'Spacing', v.ease, [
          ['linear', 'Even'],
          ['smooth', 'Ease in and out'],
          ['in', 'Ease in'],
          ['out', 'Ease out'],
        ]) +
        range('samples', 'Points per step', v.samples, 8, 400) +
        check('match', 'Match outlines', v.match) +
        check('reverse', 'Reverse second path', v.reverse) +
        check('smooth', 'Smooth result', v.smooth)
    if (!out) out = help(labels[mode][2])
    if (!revise && P.live.includes(mode) && mode !== 'compound')
      out += '<div class="pt-rule"></div>' + check('live', 'Keep sources for later editing', live)
    if (os.some(Routes.line))
      out += help(
        'Converting a line keeps the centerline. Connected endpoints, arrows and labels are detached.',
      )
    panel.innerHTML = out
    panel.scrollTop = reset ? 0 : top
    pressureGraph()
    icons()
  }

  const keyPt = (p) => p[0] + ' ' + p[1]
  function paint() {
    if (!ui.alive()) return
    const a = args(),
      page = context === 'page'
    const box = page ? { x: -doc.w * 0.03, y: -doc.h * 0.03, w: doc.w * 1.06, h: doc.h * 1.06 } : frame
    const w = box.w / scale,
      h = box.h / scale
    const z = Math.max(w / Math.max(1, svg.clientWidth), h / Math.max(1, svg.clientHeight))
    svg.setAttribute('viewBox', [box.x + (box.w - w) / 2, box.y + (box.h - h) / 2, w, h].join(' '))
    const guide = (d, c = '#6644dc', attrs = '') =>
      '<path d="' +
      d +
      '" stroke="white" fill="none" stroke-width="' +
      3 * z +
      '" pointer-events="none"/><path d="' +
      d +
      '" stroke="' +
      c +
      '" stroke-width="' +
      1.25 * z +
      '" fill="none" stroke-dasharray="' +
      4 * z +
      ' ' +
      3 * z +
      '" ' +
      attrs +
      '/>'
    const dot = (k, x, y, selected = true) =>
      '<circle data-point="' +
      k +
      '" cx="' +
      x +
      '" cy="' +
      y +
      '" r="' +
      (selected ? 5.4 : 4.7) * z +
      '" fill="' +
      (selected ? '#6848db' : '#fff') +
      '" stroke="' +
      (selected ? '#fff' : '#6441ca') +
      '" stroke-width="' +
      1.7 * z +
      '"/>'
    const start = page
      ? '<rect width="' + doc.w + '" height="' + doc.h + '" fill="' + (doc.paper || '#fff') + '"/>'
      : ''
    let result = null,
      overlay = '',
      sub = ''
    let warn = ''
    const v = settings
    try {
      if (mode === 'build' && !v.regions.length) throw Error('Pick at least one region to apply.')
      if (mode === 'nodes' && !v.nodes.length) throw Error('Select one or more points in the preview.')
      if (mode === 'corners' && v.nodes && !v.nodes.length) throw Error('Select one or more corners.')
      result = P.create(os, a)
      valid = true
      const st = result.reduce((k, v) => k + (v.d?.match(/[mlcqstavh]/gi)?.length || 0), 0)
      sub =
        result.length +
        (result.length === 1 ? ' path' : ' paths') +
        ' · ' +
        st.toLocaleString() +
        ' segments'
      if (mode === 'build') sub = v.regions.length + ' of ' + regionList.length + ' regions'
      if (mode === 'nodes') sub = v.nodes.length + ' of ' + anchors.length + ' nodes'
    } catch (e) {
      warn = e.message
      valid = false
    }
    const preview = original || !result ? os : result
    const allLayers = page ? doc.things.filter((o) => !os.includes(o)) : []
    const before = allLayers.filter((o) => doc.things.indexOf(o) < doc.things.indexOf(os[0]))
    const other = allLayers.slice(before.length)
    let body = before.map((o) => svgThing(o, false)).join('')
    if (!original && result && (keep || mode === 'blend'))
      body += os.map((o) => svgThing(o, false)).join('')
    const selecting = mode === 'build' && !original
    if (!selecting) body += preview.map((o) => svgThing(o, false)).join('')
    if (!original) {
      if (mode === 'compound') {
        const ps = sourceShapes.map((p) => p.clone({ insert: false }))
        P.adjust(
          source.map((o) => ({ ...o })),
          ps,
          v,
        )
        overlay += ps
          .map((p, i) => {
            const active = compIndex === i
            return (
              guide(p.pathData, active ? '#583fd5' : '#8291aa') +
              (active
                ? ''
                : '<path data-part="' +
                  i +
                  '" d="' +
                  p.pathData +
                  '" fill="transparent" stroke="transparent" stroke-width="' +
                  8 * z +
                  '"/>')
            )
          })
          .join('')
        const current = ps[compIndex]
        overlay +=
          '<path data-part="' +
          compIndex +
          '" d="' +
          current.pathData +
          '" fill="transparent" stroke="transparent" stroke-width="' +
          8 * z +
          '"/>' +
          dot('part', current.bounds.center.x, current.bounds.center.y)
      } else if (mode === 'build') {
        overlay += regionList
          .map((r) => {
            const on = v.regions.includes(r.index)
            return (
              '<path data-region="' +
              r.index +
              '" fill="' +
              (on ? (v.discard ? '#DB796F' : '#7156dc') : '#e9e9f4') +
              '" fill-rule="evenodd" stroke="#fff" stroke-width="' +
              2 * z +
              '" d="' +
              r.path.pathData +
              '"><title>Region ' +
              (r.index + 1) +
              '</title></path>'
            )
          })
          .join('')
      } else if (mode === 'knife') {
        if (result)
          body =
            before.map((o) => svgThing(o, false)).join('') +
            result
              .map((o, i) => svgThing({ ...o, opacity: (o.opacity ?? 1) * (0.72 + (i % 2) * 0.28) }, false))
              .join('')
        if (v.cuts?.length)
          overlay +=
            guide('M' + v.cuts.map(keyPt).join('L'), '#d7516d') +
            dot('cut', ...v.cuts[0]) +
            dot('cut', ...v.cuts.at(-1))
      } else if (mode === 'warp' && v.mesh) {
        const box = warpFrame()
        const world = ([u, t]) => box.page(v.flip ? [t, u] : [u, t])
        const l = v.mesh
        if (v.warp === 'envelope') {
          for (const row of [l[0], l[3], l.map((r) => r[0]), l.map((r) => r[3])]) {
            for (const ends of [row.slice(0, 2), row.slice(-2)])
              overlay += guide('M' + ends.map((p) => keyPt(world(p))).join('L'), '#b36728')
          }
        }
        const lines = W.lines(v.warp, l, ['smoothMesh', 'envelope'].includes(v.warp) ? P.mapped(v) : null)
        for (const row of lines) overlay += guide('M' + row.map((p) => keyPt(world(p))).join('L'))
        for (const [i, j] of W.handles(v.warp, l)) {
          const [x, y] = world(l[i][j])
          const hot = i === meshIndex[0] && j === meshIndex[1]
          const key = 'mesh-' + i + '-' + j
          if (v.warp === 'envelope' && !(i % 3) && !(j % 3)) {
            overlay +=
              '<rect data-point="' +
              key +
              '" x="' +
              (x - 5.5 * z) +
              '" y="' +
              (y - 5.5 * z) +
              '" width="' +
              11 * z +
              '" height="' +
              11 * z +
              '" rx="' +
              1.3 * z +
              '" fill="' +
              (hot ? '#5940c5' : '#fff') +
              '" stroke="' +
              (hot ? '#fff' : '#5940c5') +
              '" stroke-width="' +
              2 * z +
              '"/>'
          } else overlay += dot(key, x, y, hot)
        }
      } else if (cornerTool) {
        overlay += guide(sourceShapes[0].pathData) + cornerTool.draw(v, drag, z, dot)
      } else if (mode === 'nodes') {
        const ids = new Set(activeInputs())
        overlay += guide(sourceShapes[0].pathData)
        const points =
          mode === 'nodes' && nodeAction === 'transformNodes' && result
            ? P.paths(P.from(result[0])).flatMap((p) => p.segments.map((s) => [s.point.x, s.point.y]))
            : anchors
        overlay += points.map((p, i) => dot('node-' + i, ...p, ids.has(i))).join('')
        if (drag?.kind === 'marquee') {
          const { from: p, to: t } = drag
          overlay +=
            '<rect stroke="#6041d3" stroke-width="' +
            z +
            '" fill="#694ddb" fill-opacity=".09" x="' +
            Math.min(p.x, t.x) +
            '" y="' +
            Math.min(p.y, t.y) +
            '" width="' +
            Math.abs(p.x - t.x) +
            '" height="' +
            Math.abs(p.y - t.y) +
            '"/>'
        }
      } else if (mode === 'profile') {
        overlay += profileHandles(v, z, guide)
      } else if (['contour', 'expand', 'warp'].includes(mode))
        overlay += sourceShapes.map((p) => guide(p.pathData)).join('')
    }
    q('#ptStatus').textContent = original ? 'Original' : sub
    ui.message(
      warn ||
        (original
          ? 'Original artwork'
          : revise || (live && P.live.includes(mode))
            ? 'You can reopen the source paths after applying.'
            : 'Apply commits one undo step.'),
      !!warn && mode !== 'nodes' && mode !== 'build',
    )
    ui.wait(!valid)
    cmd('original').classList.toggle('is-on', original)
    svg.dataset.mode = original ? 'original' : mode
    svg.innerHTML = start + body + other.map((o) => svgThing(o, false)).join('') + overlay
  }
  let raf = 0
  function queue() {
    if (!raf)
      raf = requestAnimationFrame(() => {
        raf = 0
        paint()
      })
  }
  function update(reset = false) {
    record()
    q('#ptScope').innerHTML = toggle(
      'scope:',
      [
        ['detail', 'Selection'],
        ['page', 'Figure'],
      ],
      context,
    )
    q('[data-bind="keep"]').checked = mode === 'blend' || keep
    q('[data-bind="keep"]').disabled = mode === 'blend'
    inspector(reset)
    paint()
  }
  function commit() {
    if (!valid || drag) return
    const edited = engine.author.edit(
      doc,
      [{ op: 'curve', ids: os.map((o) => o.id), options: args() }],
      sel,
    )
    ui.close()
    if (revise && !keep) {
      const byId = new Map(edited.doc.things.map((o) => [o.id, o]))
      if (os.every((o) => JSON.stringify(o) === JSON.stringify(byId.get(o.id)))) return
    }
    change(() => {
      doc = edited.doc
      sel = edited.selection
    })
  }
  const overrideRegion = (index, value) => {
    const l = new Set(settings.regions)
    if (value) l.add(index)
    else l.delete(index)
    settings.regions = [...l]
  }
  ui.dirty = () => changed
  ui.action = (k) => {
    const [key, val] = k.split(':'),
      v = settings
    if (k === 'accept') return commit()
    if (k === 'undo' || k === 'redo') return history(k === 'redo')
    if (k === 'original') {
      original = !original
      paint()
      return
    }
    if (key === 'mode' || k === 'reset') {
      const old = mode
      try {
        selectMode(val || old)
      } catch (e) {
        if (!ui.alive()) return
        selectMode(old)
        ui.check(e)
      }
      return
    }
    if (['in', 'out', 'fit'].includes(k)) {
      scale = clamp(0.05, 32, k === 'fit' ? 1 : scale * (k === 'in' ? 1.3 : 1 / 1.3))
      paint()
      return
    }
    if (key === 'scope') {
      context = val
      scale = 1
    } else if (key === 'part') compIndex = Number(val)
    else if (key === 'region') overrideRegion(Number(val), !v.regions.includes(Number(val)))
    else if (k === 'regionsAll') v.regions = regionList.map((r) => r.index)
    else if (k === 'regionsNone') v.regions = []
    else if (k === 'invert')
      v.regions = regionList.map((r) => r.index).filter((t) => !v.regions.includes(t))
    else if (cornerTool?.action(v, key, val)) return update()
    else if (k === 'nodeAll') v.nodes = anchors.map((_, i) => i)
    else if (k === 'nodeNone') v.nodes = []
    else if (k === 'nodeInvert') v.nodes = anchors.map((_, i) => i).filter((i) => !v.nodes.includes(i))
    else if (k === 'refine') {
      try {
        v.mesh = P.resample(v, 5, 5)
        v.warp = 'smoothMesh'
        meshDrag = 'point'
        meshIndex = [2, 2]
      } catch (e) {
        return ui.message(e.message, true)
      }
    } else if (k === 'restoreGrid') {
      v.mesh = P.defaultMesh(v.mesh.length, v.mesh[0].length)
    } else if (k === 'restorePoint') {
      const [r, c] = meshIndex
      movePoint([c / (v.mesh[0].length - 1), r / (v.mesh.length - 1)], v.mesh, 'point')
    } else if (key === 'widthShape' && Object.hasOwn(P.profiles, val)) {
      choosePressure(v, val)
    } else if (k === 'mirrorProfile' || k === 'centerProfile') {
      StrokeProfile.sides(v, k === 'mirrorProfile' ? 'mirror' : 'center')
    } else if (k === 'pressureCenter') {
      StrokeProfile.edit(v, { index: pressure, balance: 0 })
    } else if (k === 'pressureSwap') {
      StrokeProfile.edit(v, {
        index: pressure,
        balance: -StrokeProfile.edges(v, v.profile[pressure]).balance,
      })
    } else if (k === 'pressureRemove') {
      if (!pressure || pressure >= v.profile.length - 1)
        return ui.message('Keep the start and end handles.')
      v.profile.splice(pressure, 1)
      pressure--
    } else if (k === 'pressurePrev' || k === 'pressureNext')
      pressure = clamp(0, v.profile.length - 1, pressure + (k === 'pressurePrev' ? -1 : 1))
    update()
  }
  ui.field = (key, field, event) => {
    const num = ['number', 'range'].includes(field.type)
    if (event === 'input' && ['checkbox', 'select-one'].includes(field.type)) return
    if (
      num &&
      (!Number.isFinite(field.valueAsNumber) ||
        field.validity.rangeUnderflow ||
        field.validity.rangeOverflow)
    ) {
      if (event === 'change') inspector()
      return
    }
    const value = num ? field.valueAsNumber : field.type === 'checkbox' ? field.checked : field.value
    const v = settings
    let controls = field.type === 'select-one'
    if (key === 'keep') keep = value
    else if (key === 'live') live = value
    else if (cornerTool && ['radius', 'cornerRange'].includes(key)) {
      cornerTool.set(v, value, key)
      controls = event === 'change'
    } else if (key === 'nodeAction') nodeAction = value
    else if (key === 'knifeKind') knifeKind = value
    else if (key === 'base') v.base = Number(value)
    else if (key.startsWith('part.')) {
      v.components[compIndex][key.slice(5)] = value
      if (key === 'part.enabled') controls = true
    } else if (key === 'warp') {
      const keepGrid =
        (W.canResize(v.warp) && W.canResize(value)) || (W.grid(v.warp) === 2 && W.grid(value) === 2)
      v.warp = value
      if (!keepGrid) {
        meshIndex = [0, 0]
        meshDrag = 'point'
        if (W.grid(value)) v.mesh = P.defaultMesh(W.grid(value))
        else delete v.mesh
      }
    } else if (key === 'rows' || key === 'cols') {
      const rows = key === 'rows' ? Number(value) : v.mesh.length
      const cols = key === 'cols' ? Number(value) : v.mesh[0].length
      try {
        const next = P.resample(v, rows, cols)
        meshIndex = [
          Math.round((meshIndex[0] * (rows - 1)) / (v.mesh.length - 1)),
          Math.round((meshIndex[1] * (cols - 1)) / (v.mesh[0].length - 1)),
        ]
        v.mesh = next
      } catch (e) {
        inspector()
        return ui.message(e.message, true)
      }
    } else if (key === 'meshIndex') meshIndex = value.split('-').map(Number)
    else if (key === 'meshDrag') meshDrag = value
    else if (key === 'meshX' || key === 'meshY') {
      const xy = v.mesh[meshIndex[0]][meshIndex[1]].slice()
      xy[key === 'meshX' ? 0 : 1] = value / 100
      movePoint(xy)
    } else if (key === 'offsetRange') {
      v.amount = value
      q('[data-bind="amount"]').value = value
    } else if (key === 'sameWidth') {
      v.sameWidth = value
      if (!value) v.width = StrokeProfile.current(activeStroke).width
      controls = true
    } else if (key === 'profilePreset') {
      if (value !== 'custom') choosePressure(v, value)
    } else if (key === 'edgeLeft' || key === 'edgeRight') {
      const side = key === 'edgeLeft' ? 'left' : 'right'
      const e = StrokeProfile.edges(v, v.profile[pressure])
      const limit = Math.max(0, 8 * v.width - e[side === 'left' ? 'right' : 'left'])
      StrokeProfile.edit(v, { index: pressure, [side]: Math.min(limit, value) })
      q('[data-bind="pressureY"]').value = round(v.profile[pressure][1] * 100)
      if (event === 'change') controls = true
      else pressureGraph()
    } else if (key === 'pressureX' || key === 'pressureY') {
      const l = v.profile
      if (key === 'pressureY') l[pressure][1] = value / 100
      else if (pressure && pressure < l.length - 1)
        l[pressure][0] = clamp(l[pressure - 1][0] + 0.001, l[pressure + 1][0] - 0.001, value / 100)
      if (event === 'change') controls = true
      else pressureGraph()
    } else {
      v[key] = value
      if (mode === 'profile' && ['width', 'smooth'].includes(key) && event === 'change') controls = true
      if (key === 'amount' && mode === 'contour') {
        const slider = q('[data-bind="offsetRange"]')
        slider.value = value
        slider.nextElementSibling.value = slider.value
      }
    }
    record(key, true)
    if (event === 'change') activeKey = ''
    if (controls) inspector()
    queue()
  }
  svg.onpointerdown = (e) => {
    if (e.button !== 0 || original) return
    const v = settings,
      p = screen(e),
      data = e.target.dataset
    const key = data.point
    e.preventDefault()
    if (mode === 'compound') {
      if (data.part == null && key !== 'part') return
      if (data.part != null) compIndex = Number(data.part)
      drag = { kind: 'part', from: p, initial: { ...v.components[compIndex] } }
    } else if (mode === 'build') {
      if (data.region == null) return
      const i = Number(data.region),
        on = !v.regions.includes(i)
      overrideRegion(i, on)
      drag = { kind: 'regions', on }
    } else if (mode === 'knife') {
      v.cuts = [[p.x, p.y]]
      drag = { kind: 'cut' }
    } else if (mode === 'profile' && key?.startsWith('width-')) {
      pressureDown(v, p, key, e)
      if (!drag) return
    } else if (cornerTool) {
      drag = cornerTool.begin(v, e, p, key)
      if (!drag) return update()
    } else if (key?.startsWith('mesh-')) {
      meshIndex = key.split('-').slice(1).map(Number)
      drag = { kind: 'mesh', initial: v.mesh, space: warpFrame(), from: p }
    } else if (key?.startsWith('node-')) {
      const i = Number(key.split('-')[1])
      if (e.shiftKey || e.altKey || e.metaKey || e.ctrlKey)
        v.nodes = v.nodes.includes(i) ? v.nodes.filter((j) => j !== i) : [...v.nodes, i]
      else if (!v.nodes.includes(i)) v.nodes = [i]
      drag = { kind: 'nodes', from: p, x: v.dx, y: v.dy }
    } else if (mode === 'nodes')
      drag = { kind: 'marquee', from: p, to: p, initial: e.shiftKey ? v.nodes : [] }
    else return
    svg.setPointerCapture(e.pointerId)
    queue()
  }
  svg.onpointermove = (e) => {
    if (!drag || drag.kind === 'pressure') return
    const p = screen(e),
      v = settings
    if (drag.kind === 'edge') pressureMove(v, p, drag, e)
    else if (cornerTool) cornerTool.move(v, e, p, drag)
    else if (drag.kind === 'cut') {
      const t = v.cuts.at(-1)
      if (knifeKind === 'line') v.cuts[1] = [p.x, p.y]
      else if (v.cuts.length < 1500 && Math.hypot(p.x - t[0], p.y - t[1]) > 1) v.cuts.push([p.x, p.y])
    } else if (drag.kind === 'mesh') {
      const point = drag.initial[meshIndex[0]][meshIndex[1]]
      const original = drag.space.page(v.flip ? point.slice().reverse() : point)
      let dx = p.x - drag.from.x,
        dy = p.y - drag.from.y
      if (e.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0)
      const a = drag.space.unit([original[0] + dx, original[1] + dy]).map((t) => clamp(-10, 10, t))
      movePoint(v.flip ? a.reverse() : a, drag.initial)
    } else if (drag.kind === 'regions') {
      const hit = document.elementFromPoint(e.clientX, e.clientY)
      if (hit?.dataset.region != null) overrideRegion(Number(hit.dataset.region), drag.on)
    } else if (drag.kind === 'part') {
      const target = v.components[compIndex]
      target.dx = round(drag.initial.dx + p.x - drag.from.x)
      target.dy = round(drag.initial.dy + p.y - drag.from.y)
    } else if (drag.kind === 'marquee') {
      drag.to = p
      const a = drag.from
      v.nodes = [
        ...new Set([
          ...drag.initial,
          ...anchors
            .map(([x, y], i) =>
              x >= Math.min(a.x, p.x) &&
              x <= Math.max(a.x, p.x) &&
              y >= Math.min(a.y, p.y) &&
              y <= Math.max(a.y, p.y)
                ? i
                : -1,
            )
            .filter((i) => i >= 0),
        ]),
      ]
    } else if (drag.kind === 'nodes' && nodeAction === 'transformNodes') {
      v.dx = round(drag.x + p.x - drag.from.x)
      v.dy = round(drag.y + p.y - drag.from.y)
    }
    queue()
  }
  svg.onpointerup = svg.onpointercancel = () => {
    if (!drag) return
    cornerTool?.end(drag)
    drag = null
    update()
  }
  ui.keys = (e) => {
    if ((e.metaKey || e.ctrlKey) && ['z', 'y'].includes(e.key.toLowerCase())) {
      e.preventDefault()
      history(e.shiftKey || e.key.toLowerCase() === 'y')
      return
    }
    if (/input|textarea|select/i.test(e.target.tagName)) return
    if (
      mode === 'warp' &&
      settings.mesh &&
      !original &&
      ['ArrowLeft', 'ArrowUp', 'ArrowDown', 'ArrowRight'].includes(e.key)
    ) {
      e.preventDefault()
      const v = settings,
        frame = warpFrame()
      const point = v.mesh[meshIndex[0]][meshIndex[1]]
      const [x, y] = frame.page(v.flip ? point.slice().reverse() : point)
      const step = e.shiftKey ? 10 : 1
      const a = frame
        .unit([
          x + step * ((e.key === 'ArrowRight') - (e.key === 'ArrowLeft')),
          y + step * ((e.key === 'ArrowDown') - (e.key === 'ArrowUp')),
        ])
        .map((t) => clamp(-10, 10, t))
      movePoint(v.flip ? a.reverse() : a)
      update()
      return
    }
    if (cornerTool && !original && cornerTool.key(settings, e)) {
      e.preventDefault()
      return update()
    }
    if (mode === 'profile' && ['Delete', 'Backspace'].includes(e.key)) {
      e.preventDefault()
      ui.action('pressureRemove')
      return
    }
    if (mode !== 'nodes') return
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a') {
      e.preventDefault()
      ui.action('nodeAll')
      return
    }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault()
      nodeAction = 'transformNodes'
      settings.dx += (e.shiftKey ? 10 : 1) * ((e.key === 'ArrowRight') - (e.key === 'ArrowLeft'))
      settings.dy += (e.shiftKey ? 10 : 1) * ((e.key === 'ArrowDown') - (e.key === 'ArrowUp'))
      update()
    }
  }
  const observer = new ResizeObserver(() => {
    if (ui.alive() && !drag && settings) queue()
  })
  observer.observe(svg)
  ui.events.signal.addEventListener('abort', () => {
    observer.disconnect()
    cancelAnimationFrame(raf)
  })
  try {
    selectMode(first)
  } catch (e) {
    try {
      selectMode('convert')
      ui.check(e)
    } catch {
      ui.close()
      toast(e.message)
    }
  }
}
acts.pathStudio = () => openPathStudio()
acts.pathCorners = () => openPathStudio('corners')
acts.vectorWarp = () => openPathStudio('warp')
acts.shapeBuilder = () => openPathStudio('build')
acts.knife = () => openPathStudio('knife')
acts.pressure = () => openPathStudio('profile')
acts.castNodes = () => openPathStudio('nodes')
