// Warp controls for the Image Lab layer editor. Pin coordinates use the frame,
// independent of zoom, while strokes follow the other pixel brushes.
function pixelWarpEditor({
  w,
  h,
  catalog,
  choice,
  controls,
  check,
  group,
  row,
  slider,
  num,
  cmds,
  both,
  help,
  clip,
  value,
}) {
  const names = { perspective: 'Perspective', mesh: 'Mesh warp', pins: 'Pin warp', liquify: 'Liquify' }
  const symbols = { perspective: 'frame', mesh: 'grid-3x3', pins: 'pin', liquify: 'waves' }
  const tools = [
    ['push', 'move', 'Push'],
    ['left', 'corner-up-left', 'Left'],
    ['right', 'corner-up-right', 'Right'],
    ['pinch', 'minimize-2', 'Pinch'],
    ['expand', 'maximize-2', 'Expand'],
    ['turbulence', 'wind', 'Ripple'],
    ['clockwise', 'rotate-cw', 'Twirl right'],
    ['counterclockwise', 'rotate-ccw', 'Twirl left'],
    ['smooth', 'waves', 'Smooth'],
    ['freeze', 'snowflake', 'Freeze'],
    ['thaw', 'flame', 'Thaw'],
    ['restore', 'rotate-ccw', 'Restore'],
  ]
  const corners = () => [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ]
  const round = (v) => Math.round(v * 1e6) / 1e6
  const pixel = (v) => Math.round(v * 100) / 100
  const layout = (cols, rows) =>
    Array.from({ length: cols * rows }, (_, i) => [
      (i % cols) / (cols - 1),
      Math.floor(i / cols) / (rows - 1),
    ])
  const brush = {
    mode: 'push',
    radius: Math.max(1, Math.min(180, Math.round(0.1 * Math.min(w, h)))),
    strength: 0.65,
    hardness: 0.3,
    flow: 1,
  }
  let index = 0,
    grid = true,
    freeze = false
  const method = (l) => l?.params?.method || 'perspective'
  const title = (l) => names[method(l)]
  const points = (p) =>
    p?.points ||
    (p?.method === 'mesh' ? layout(p.columns ?? 4, p.rows ?? 4) : p?.method === 'pins' ? [] : corners())
  const handle = (p, v) => (p.method === 'pins' && !p.inverse ? v.slice(2, 4) : v.slice(0, 2))
  const anchor = (p, v) => (p.inverse ? v.slice(2, 4) : v.slice(0, 2))
  const xy = ([x, y]) => [x * w, y * h]
  const unit = ([x, y]) => [round(clip(x / w, -1, 2)), round(clip(y / h, -1, 2))]
  const locked = (l) => l?.kind === 'warp' && method(l) === 'liquify' && freeze
  const hint = (l) =>
    ({
      perspective: 'Drag the corners. Straighten uses the pins to define the source area.',
      mesh: 'Drag a pin. Shift constrains motion to one axis. Double-click to reset a pin.',
      pins: 'Click to add a fixed pin, then drag it to move. Option or Alt + click removes a pin.',
      liquify:
        'Drag on the image to sculpt. Freeze protects an area from later strokes. Resize with [ and ].',
    })[method(l)]
  function init(l, kind) {
    index = 0
    freeze = false
    grid = true
    l.params = {
      method: kind,
      ...(kind === 'mesh' ? { columns: 4, rows: 4 } : {}),
      ...(kind === 'liquify' ? { edges: 'extend' } : {}),
    }
    if (kind === 'liquify') l.strokes = []
    else l.params.points = points(l.params)
  }
  const addMenu = () =>
    Object.entries(names)
      .map(([k, v]) => cmds('warpAdd:' + k, symbols[k], v))
      .join('')
  function panel(l, active) {
    const p = l.params || {},
      kind = method(l),
      pts = points(p)
    const extra = group(
      'Sampling',
      slider('wa.amount', 'Deformation (%)', pixel((p.amount ?? 1) * 100), 0, 200) +
        both(
          choice(
            'wa.interpolation',
            'Sampling',
            p.interpolation || 'linear',
            controls(catalog.interpolation),
          ),
          choice('wa.edges', 'Edges', p.edges || 'transparent', controls(catalog.edges)),
        ) +
        help(
          'This changes the display only. Measurements and scale bars still use the original coordinates.',
        ),
    )
    const intro = active
      ? ''
      : row(
          cmds(
            'warp',
            symbols[kind],
            'Edit on image',
            'Show the handles for this layer',
            'border lab-link',
          ),
        )
    if (kind === 'liquify') {
      return (
        group(
          'Liquify · ' + (l.strokes?.length || 0) + (l.strokes?.length === 1 ? ' stroke' : ' strokes'),
          intro +
            '<div class="px-warp-brushes">' +
            tools
              .map(([key, symbol, label]) =>
                cmds('warpMode:' + key, symbol, label, label + ' brush', key === brush.mode ? 'is-on' : ''),
              )
              .join('') +
            '</div>' +
            slider('wb.radius', 'Radius (px)', brush.radius, 1, Math.min(2000, Math.max(256, w, h))) +
            slider('wb.strength', 'Strength (%)', pixel(brush.strength * 100), 0, 100) +
            slider('wb.hardness', 'Hardness (%)', pixel(brush.hardness * 100), 0, 100) +
            slider('wb.flow', 'Flow (%)', pixel(brush.flow * 100), 0, 100) +
            check('wb.preview', 'Show frozen areas', freeze) +
            row(
              (l.strokes?.length ? cmds('warpLast', 'undo-2', 'Last stroke') : '') +
                cmds('warpReset', 'rotate-ccw', 'Reset'),
            ),
        ) + extra
      )
    }
    index = clip(index, 0, Math.max(0, pts.length - 1))
    let body = intro
    if (kind === 'mesh')
      body += both(
        ...['columns', 'rows'].map((k) =>
          choice(
            'wa.' + k,
            k === 'rows' ? 'Rows' : 'Columns',
            p[k] || 4,
            Array.from({ length: 9 }, (_, i) => [i + 2, i + 2]),
          ),
        ),
      )
    if (kind === 'pins' && !pts.length)
      body += help(
        'Click the image to place pins. Drag a pin to reposition that part of the image. Corners stay fixed.',
      )
    if (pts.length) {
      const pos = xy(handle(p, pts[index]))
      const labels = ['Top left', 'Top right', 'Bottom right', 'Bottom left']
      const title = kind === 'perspective' ? 'Corner' : 'Pin'
      body += choice(
        'wp.active',
        title,
        index,
        pts.map((_, i) => [i, kind === 'perspective' ? labels[i] : 'Pin ' + (i + 1)]),
      )
      body += both(
        num('wp.x', 'X (px)', pixel(pos[0]), -w, 2 * w, 0.01),
        num('wp.y', 'Y (px)', pixel(pos[1]), -h, 2 * h, 0.01),
      )
    }
    body += check(
      'wa.inverse',
      kind === 'perspective' ? 'Straighten source area' : 'Reverse mapping',
      !!p.inverse,
    )
    if (kind !== 'perspective') body += check('wa.smooth', 'Smooth surface', p.smooth !== false)
    if (kind === 'pins') body += check('wa.lockEdges', 'Protect edges', p.lockEdges !== false)
    if (kind !== 'pins') body += check('wp.grid', 'Show guide grid', grid)
    body += row(
      (pts.length ? cmds('warpPin', 'corner-up-left', 'Reset pin') : '') +
        (kind === 'pins' && pts.length ? cmds('warpDelete', 'minus', 'Remove') : '') +
        cmds('warpReset', 'rotate-ccw', 'Reset all'),
    )
    return group(title(l), body) + extra
  }
  function move(l, v) {
    const p = (l.params ||= {})
    p.points ||= points(p)
    const point = p.points[index]
    if (!point) return
    const dest = unit(v)
    if (p.method === 'pins') point.splice(p.inverse ? 0 : 2, 2, ...dest)
    else p.points[index] = dest
    if (value('wp.active')) value('wp.active').value = index
    if (value('wp.x')) value('wp.x').value = pixel(dest[0] * w)
    if (value('wp.y')) value('wp.y').value = pixel(dest[1] * h)
  }
  function resetPoint(p, n) {
    p.points ||= points(p)
    if (!p.points[n]) return
    if (p.method === 'pins') p.points[n].splice(p.inverse ? 0 : 2, 2, ...anchor(p, p.points[n]))
    else p.points[n] = (p.method === 'mesh' ? layout(p.columns ?? 4, p.rows ?? 4) : corners())[n]
  }
  function resizeGrid(p, k, v) {
    const nx = p.columns ?? 4,
      ny = p.rows ?? 4,
      prior = points(p)
    p[k] = +v
    p.points = layout(p.columns ?? 4, p.rows ?? 4).map(([u, v]) => {
      const x = u * (nx - 1),
        y = v * (ny - 1),
        i = Math.min(nx - 2, Math.floor(x)),
        j = Math.min(ny - 2, Math.floor(y))
      const at = (a, b) => prior[(j + b) * nx + i + a]
      return [0, 1].map((m) =>
        round(
          [0, 1].reduce(
            (sum, b) => sum + (at(0, b)[m] * (1 - x + i) + at(1, b)[m] * (x - i)) * (b ? y - j : 1 - y + j),
            0,
          ),
        ),
      )
    })
    index = 0
  }
  function update(l, scope, k, v) {
    const p = (l.params ||= {})
    if (scope === 'wb') {
      if (k === 'preview') freeze = v
      else brush[k] = k === 'radius' ? v : v / 100
    } else if (scope === 'wp') {
      if (k === 'active') index = +v
      else if (k === 'grid') grid = v
      else {
        const dest = xy(handle(p, points(p)[index]))
        dest[k === 'x' ? 0 : 1] = v
        move(l, dest)
      }
    } else if (k === 'columns' || k === 'rows') resizeGrid(p, k, v)
    else p[k] = k === 'amount' ? v / 100 : v
    return {
      rebuild: ['columns', 'rows', 'active', 'inverse'].includes(k),
      save: scope === 'wa' || (scope === 'wp' && ['x', 'y'].includes(k)),
      preview: k === 'preview',
    }
  }
  function click(l, cmd, arg) {
    const p = (l.params ||= {})
    if (cmd === 'warpMode') {
      brush.mode = arg
      freeze = ['freeze', 'thaw'].includes(arg)
    } else if (cmd === 'warpLast') l.strokes?.pop()
    else if (cmd === 'warpPin') resetPoint(p, index)
    else if (cmd === 'warpDelete') p.points.splice(index, 1)
    else if (cmd === 'warpReset') {
      if (p.method === 'liquify') l.strokes = []
      else delete p.points
      index = 0
    }
  }
  function start(l, e, pos, scale) {
    const p = (l.params ||= {})
    const saved = structuredClone(l)
    if (method(l) === 'liquify') {
      if (l.strokes?.length >= 600) throw Error('Use up to 600 strokes in each layer.')
      const stroke = { ...brush, points: [pos] }
      ;(l.strokes ||= []).push(stroke)
      return { warp: true, stroke, saved }
    }
    p.points ||= points(p)
    let closest = Number(e.target.dataset.pin ?? -1),
      dist = 12 * scale
    if (closest < 0)
      p.points.forEach((v, i) => {
        const [x, y] = xy(handle(p, v)),
          d = Math.hypot(pos[0] - x, pos[1] - y)
        if (d < dist) {
          dist = d
          closest = i
        }
      })
    if (closest < 0) {
      if (p.method !== 'pins') return null
      if (p.points.length >= 96) throw Error('Add another pin layer for more than 96 pins.')
      const pt = unit(pos)
      if (corners().some((v) => Math.hypot(v[0] - pt[0], v[1] - pt[1]) < 0.00002))
        throw Error('The corners are already fixed.')
      p.points.push([...pt, ...pt])
      closest = p.points.length - 1
    }
    index = closest
    if (e.altKey && p.method === 'pins') {
      p.points.splice(index, 1)
      return { warp: true, done: true, saved }
    }
    return { warp: true, saved, pos, from: xy(handle(p, p.points[index])) }
  }
  function drag(l, e, d, pos) {
    if (d.done) return
    if (d.stroke) {
      const pts = d.stroke.points,
        prev = pts.at(-1)
      if (pts.length < 12000 && Math.hypot(pos[0] - prev[0], pos[1] - prev[1]) > 0.35) pts.push(pos)
    } else {
      let dx = pos[0] - d.pos[0],
        dy = pos[1] - d.pos[1]
      if (e.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0)
      move(l, [d.from[0] + dx, d.from[1] + dy])
    }
  }
  function key(l, e) {
    if (method(l) === 'liquify') {
      if (e.key === '[' || e.key === ']') {
        brush.radius = clip(
          Math.round(brush.radius * (e.key === '[' ? 0.8 : 1.25)) +
            (brush.radius < 3 && e.key === ']' ? 1 : 0),
          1,
          Math.min(2000, Math.max(256, w, h)),
        )
        return true
      }
      return false
    }
    const p = l.params || {},
      v = points(p)[index]
    if (!v) return false
    const [x, y] = xy(handle(p, v)),
      d = e.shiftKey ? 10 : e.altKey ? 0.1 : 1
    const shift = { ArrowLeft: [-d, 0], ArrowUp: [0, -d], ArrowDown: [0, d], ArrowRight: [d, 0] }[e.key]
    if (shift) move(l, [x + shift[0], y + shift[1]])
    else if (e.key === 'Backspace' || e.key === 'Delete') {
      if (p.method === 'pins') p.points.splice(index, 1)
      else resetPoint(p, index)
    } else return false
    return true
  }
  function marks(l, scale, pos) {
    const p = l.params || {},
      kind = method(l),
      pts = points(p)
    const line = (nodes, width, color, dash = '') =>
      '<polyline points="' +
      nodes.map((v) => xy(v).join(',')).join(' ') +
      '" fill="none" stroke="' +
      color +
      '" stroke-width="' +
      width * scale +
      '" stroke-dasharray="' +
      dash +
      '"/>'
    const draw = (nodes, dash = '') => line(nodes, 2.4, '#fff', dash) + line(nodes, 1, '#674bdb', dash)
    const circle = ([x, y], r, fill, edge, i) =>
      '<circle cx="' +
      x +
      '" cy="' +
      y +
      '" r="' +
      r +
      '" fill="' +
      fill +
      '" stroke="' +
      edge +
      '" stroke-width="' +
      2 * scale +
      '"' +
      (i == null ? '' : ' data-pin="' + i + '"') +
      '/>'
    if (kind === 'liquify') {
      if (!pos) return ''
      return (
        circle(pos, brush.radius + scale, 'none', '#252144') +
        circle(pos, brush.radius, 'none', '#fff') +
        circle(pos, brush.radius * brush.hardness, 'none', '#ffffff80')
      )
    }
    let html = ''
    if (kind === 'mesh') {
      const rows = p.rows || 4,
        cols = p.columns || 4
      if (grid) {
        for (let j = 0; j < rows; j++) html += draw(pts.slice(j * cols, (j + 1) * cols))
        for (let i = 0; i < cols; i++) html += draw(pts.filter((_, k) => k % cols === i))
      }
    }
    if (kind === 'perspective') {
      html += draw([...pts, pts[0]])
      const between = ([x, y], [a, b], t) => [x + (a - x) * t, y + (b - y) * t]
      if (grid)
        for (const d of [0.25, 0.5, 0.75]) {
          html += draw(
            [between(pts[0], pts[1], d), between(pts[3], pts[2], d)],
            4 * scale + ' ' + 4 * scale,
          )
          html += draw(
            [between(pts[0], pts[3], d), between(pts[1], pts[2], d)],
            4 * scale + ' ' + 4 * scale,
          )
        }
    }
    if (kind === 'pins')
      for (const v of pts)
        html +=
          draw([anchor(p, v), handle(p, v)]) + circle(xy(anchor(p, v)), 3.5 * scale, '#5947b5', '#fff')
    pts.forEach((v, i) => {
      const a = xy(handle(p, v))
      html +=
        circle(a, 6.6 * scale, '#fff', '#5540bf', i) +
        circle(a, 3.8 * scale, i === index ? '#ed724b' : '#fff', '#fff', i)
    })
    return html
  }
  return {
    title,
    init,
    panel,
    marks,
    key,
    start,
    drag,
    update,
    click,
    addMenu,
    hint,
    locked,
    reset: () => {
      index = 0
      freeze = false
    },
    clear: () => {
      freeze = false
    },
    frozen: () => freeze,
  }
}
