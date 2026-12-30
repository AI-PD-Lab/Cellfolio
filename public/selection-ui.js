// Selection prompts remain editable separately from reveal / hide brush strokes.
// The worker returns a mask on the image's own pixel grid, regardless of zoom.
function pixelSelectionEditor({
  w,
  h,
  catalog,
  choice,
  controls,
  check,
  slider,
  num,
  row,
  both,
  cmds,
  help,
  mode,
  only,
  clip,
}) {
  let seed = 'keep',
    radius = Math.round(Math.max(1, Math.min(14, Math.min(w, h) * 0.02))),
    show = true
  let view = only ? 'overlay' : 'mask',
    level = 128,
    result = 'region'
  const supported = (m) => m && ['guided', 'lasso'].includes(m.kind)
  const reset = () => {
    seed = 'keep'
    show = true
  }
  const prompts = { keep: 'Keep', remove: 'Exclude', clear: 'Clear' }
  const colors = { keep: '#21d4bc', remove: '#ff586b', clear: '#eceefa' }
  const views = {
    mask: 'Black & white',
    overlay: 'Red overlay',
    outline: 'Boundary',
    cutout: 'Transparent',
    white: 'On white',
    black: 'On black',
  }
  const active = (type) => 'border ' + (mode() === 'prompts' && type === seed ? 'is-on' : '')
  function preview(visible) {
    return (
      (visible ? choice('prompt.view', 'Preview', view, Object.entries(views)) : '') +
      (only
        ? both(
            choice('prompt.result', 'Create', result, [
              ['region', 'Selection'],
              ['saved', 'Saved region'],
              ['keep', 'Cutout layer'],
              ['hide', 'Erase layer'],
              ['repair', 'Inpaint display'],
            ]),
            num('prompt.level', 'Threshold', level, 1, 255, 1),
          )
        : '')
    )
  }
  function panel(m) {
    if (!supported(m)) return ''
    const brush = m.kind === 'guided'
    const n = (brush ? m.seeds : m.vertices)?.length || 0
    const method = m.method || catalog.methods[0]
    const methodUI = brush
      ? choice('mask.method', 'Selection method', method, controls(catalog.methods)) +
        row(
          Object.keys(prompts)
            .map((k) =>
              cmds(
                'pickTool:' + k,
                k === 'keep' ? 'plus' : k === 'remove' ? 'minus' : 'eraser',
                prompts[k],
                k === 'clear' ? 'Erase brush marks' : prompts[k],
                active(k),
              ),
            )
            .join(''),
        ) +
        slider(
          'prompt.radius',
          'Brush radius (px)',
          radius,
          1,
          Math.max(120, Math.round(Math.min(w, h) * 0.4)),
        ) +
        (method === 'Graph cut' || method === 'Watershed'
          ? slider('mask.edge', 'Edge strength', m.edge ?? 60)
          : '') +
        (method === 'Graph cut' ? slider('mask.balance', 'Balance', m.balance ?? 0, -100, 100) : '') +
        (method.includes('color') ? slider('mask.tolerance', 'Color tolerance', m.tolerance ?? 18) : '')
      : cmds(
          'pickTool:keep',
          'lasso',
          'Edit lasso',
          'Place or drag lasso points',
          active('keep') + ' px-axes-btn',
        ) +
        slider('mask.snap', 'Magnetic pull', m.snap ?? 0) +
        ((m.snap || 0) > 0
          ? slider('mask.reach', 'Edge search (px)', m.reach ?? 16, 1, 256)
          : slider('mask.roundness', 'Rounding', m.roundness ?? 0))
    return (
      '<div class="px-prompt">' +
      methodUI +
      (n
        ? row(
            '<span>' +
              n +
              (brush ? (n === 1 ? ' stroke' : ' strokes') : n === 1 ? ' point' : ' points') +
              '</span><span class="spacer"></span>' +
              cmds('pickLast', 'undo-2', '', 'Remove last') +
              cmds('pickReset', 'trash-2', '', 'Clear all marks'),
          )
        : '') +
      (brush ? check('prompt.show', 'Show brush marks', show) : '') +
      help(
        brush
          ? 'Mark the inside with Keep and the background with Exclude. Hold Option or Alt to switch.'
          : 'Click around the edge. Drag points to adjust, Shift-click to insert and Option-click to remove.',
      ) +
      '</div><details class="px-refinements"' +
      (m.smooth || m.refine || m.clean || m.holes ? ' open' : '') +
      '><summary>Refine edges</summary>' +
      slider('mask.refine', 'Edge-aware width (px)', m.refine ?? 0, 0, 64) +
      slider('mask.smooth', 'Smooth (px)', m.smooth ?? 0, 0, 80, 0.5) +
      num('mask.clean', 'Remove islands smaller than (px²)', m.clean ?? 0, 0, 1000000, 1) +
      check('mask.holes', 'Fill enclosed gaps', m.holes) +
      '</details>'
    )
  }
  function settings(name, value) {
    if (name === 'level') level = value
    if (name === 'radius') radius = value
    if (name === 'result') result = value
    if (name === 'view') view = value
    if (name === 'show') show = value
  }
  function tool(mode) {
    seed = mode
  }
  function clear(m, all) {
    const key = m.kind === 'lasso' ? 'vertices' : 'seeds'
    if (all) m[key] = []
    else m[key]?.pop()
  }
  const swatch = (e) => (e.altKey && seed !== 'clear' ? (seed === 'keep' ? 'remove' : 'keep') : seed)
  function insert(a, p) {
    if (a.length < 3) return a.length
    let best = Infinity,
      at = 0
    for (let i = 0; i < a.length; i++) {
      const [x, y] = a[i],
        [u, v] = a[(i + 1) % a.length],
        dx = u - x,
        dy = v - y
      const t = clip(((p[0] - x) * dx + (p[1] - y) * dy) / Math.max(1e-8, dx ** 2 + dy ** 2), 0, 1)
      const d = Math.hypot(p[0] - x - t * dx, p[1] - y - t * dy)
      if (d < best) {
        best = d
        at = i + 1
      }
    }
    return at
  }
  function start(m, e, p) {
    const saved = structuredClone(m)
    if (m.kind === 'lasso') {
      const id = e.target.dataset.corner,
        a = (m.vertices ||= [])
      if (id != null && (e.altKey || e.ctrlKey || e.metaKey)) {
        a.splice(+id, 1)
        return { prompts: true, saved }
      }
      const i = id != null ? +id : e.shiftKey ? insert(a, p) : a.length
      if (id == null) {
        if (a.length >= 256) throw Error('Use up to 256 lasso points.')
        a.splice(i, 0, p)
      }
      return { prompts: true, saved, i }
    }
    const seeds = (m.seeds ||= [])
    if (seeds.length >= 600) throw Error('Use up to 600 brush strokes.')
    const entry = { mode: swatch(e), radius, points: [p] }
    seeds.push(entry)
    return { prompts: true, saved, entry }
  }
  function drag(m, d, p) {
    if (d.i != null) m.vertices[d.i] = p
    if (d.entry) {
      const a = d.entry.points,
        x = a.at(-1)
      if (a.length < 12000 && Math.hypot(x[0] - p[0], x[1] - p[1]) > 0.5) a.push(p)
    }
  }
  function marks(m, s, p, d) {
    if (!supported(m)) return ''
    if (m.kind === 'lasso') {
      const vertices = m.vertices || []
      if (
        !Array.isArray(vertices) ||
        vertices.some((p) => !Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite))
      )
        return ''
      const path = vertices.map((v) => v.join(',')).join(' ')
      return (
        (vertices.length
          ? '<polygon points="' +
            path +
            '" stroke="#2a2068" stroke-width="' +
            s * 2.7 +
            '" fill="none" pointer-events="none"/><polygon points="' +
            path +
            '" stroke="#ffffff" stroke-dasharray="' +
            s * 5 +
            ' ' +
            s * 4 +
            '" stroke-width="' +
            s * 1.6 +
            '" pointer-events="none" fill="none"/>'
          : '') +
        vertices
          .map(
            ([x, y], i) =>
              '<circle class="px-grip" data-corner="' +
              i +
              '" cx="' +
              x +
              '" cy="' +
              y +
              '" r="' +
              s * 5.5 +
              '" fill="' +
              (d?.i === i ? '#573ad1' : '#fff') +
              '" stroke="#5d42ca" stroke-width="' +
              s * 2 +
              '"/>',
          )
          .join('')
      )
    }
    let html = ''
    let id = 0
    for (const entry of Array.isArray(m.seeds) ? m.seeds : []) {
      if (!show && entry !== d?.entry) continue
      const a = entry?.points
      if (
        !Array.isArray(a) ||
        !a.length ||
        a.some((p) => !Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite))
      )
        continue
      const xy = a.map((v) => v.join(',')).join(' ')
      const width = Number(entry.radius ?? 5) * 2
      if (entry.mode === 'clear' && entry !== d?.entry) {
        const key = 'pxEraseMark' + id++
        html =
          '<defs><mask id="' +
          key +
          '" maskUnits="userSpaceOnUse" x="0" y="0" width="' +
          w +
          '" height="' +
          h +
          '"><rect width="' +
          w +
          '" height="' +
          h +
          '" fill="white"/><polyline points="' +
          xy +
          ' ' +
          a.at(-1).join(',') +
          '" stroke="black" fill="none" stroke-width="' +
          width +
          '" stroke-linecap="round" stroke-linejoin="round"/></mask></defs><g mask="url(#' +
          key +
          ')">' +
          html +
          '</g>'
        continue
      }
      html +=
        '<polyline points="' +
        xy +
        ' ' +
        a.at(-1).join(',') +
        '" opacity="0.62" pointer-events="none" stroke="' +
        (entry.mode === 'remove' ? colors.remove : entry.mode === 'clear' ? colors.clear : colors.keep) +
        '" fill="none" stroke-width="' +
        width +
        '" stroke-linecap="round" stroke-linejoin="round"/>'
    }
    if (p) {
      const data =
        ' cx="' + p[0] + '" cy="' + p[1] + '" r="' + radius + '" fill="none" pointer-events="none"'
      html +=
        '<circle' +
        data +
        ' stroke="#202040" stroke-width="' +
        4 * s +
        '"/><circle' +
        data +
        ' stroke="' +
        colors[d?.entry?.mode || seed] +
        '" stroke-width="' +
        2 * s +
        '"/>'
    }
    return html
  }
  return {
    settings,
    preview,
    tool,
    supported,
    clear,
    panel,
    marks,
    start,
    drag,
    reset,
    view: () => view,
    level: () => level,
    result: () => result,
  }
}
