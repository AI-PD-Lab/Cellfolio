// The same paint data is used on the artboard, in Appearance and over MCP.
function createPaintEditor({ q, b, btn, row, pick, both, hex, num, range, help, base }) {
  const F = FieldPaint
  let selected = 0,
    part = 0,
    tool = 'point',
    drawing = false,
    hide = false
  const pct = (x) => Math.round(x * 10000) / 100
  const cap = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x))
  const cell = (title, key, v, lo = -300, hi = 400) => num('field.' + key, title, pct(v), lo, hi)
  const buttons = () =>
    row(
      b('field:display', hide ? 'eye' : 'eye-off', hide ? 'Show handles' : 'Hide handles') +
        btn('field:reset', 'rotate-ccw', 'Reset field'),
    )
  function reset() {
    selected = part = 0
    drawing = hide = false
  }
  function options(v) {
    return (
      pick('v.interpolation', 'Color blending', v.interpolation, Object.entries(F.spaces)) +
      (v.type === 'spiral' ? range('v.turns', 'Turns', v.turns, -10, 10, 0.05) : '') +
      (v.resolution
        ? pick(
            'field.resolution',
            'Shading resolution',
            String(v.resolution),
            [
              ...new Set([
                128,
                256,
                384,
                512,
                768,
                ...(v.type === 'diffusion' ? [] : [1024, 1536]),
                v.resolution,
              ]),
            ]
              .sort((a, b) => a - b)
              .map((x) => [String(x), x + ' px']),
          )
        : '')
    )
  }
  function selection(v) {
    const list = v.sources || v.nodes
    selected = cap(selected, 0, list.length - 1)
    const obj = list[selected]
    if (obj.points) part = cap(part, 0, obj.points.length - 1)
    return obj
  }
  function panel(v) {
    const list = v.sources || v.nodes
    const current = selection(v)
    const mesh = !!v.grid
    const [cols, rows] = v.grid || [Math.min(7, list.length), 1]
    const title = (i) =>
      mesh
        ? 'Row ' + (Math.floor(i / cols) + 1) + ', column ' + ((i % cols) + 1)
        : F.shapes[list[i].shape] + ' ' + (i + 1)
    const palette =
      '<div class="fp-palette" style="--fp-cols:' +
      cols +
      '">' +
      list
        .map(
          (n, i) =>
            '<button type="button" class="' +
            (selected === i ? 'fp-current' : '') +
            '" title="' +
            title(i) +
            '" aria-label="' +
            title(i) +
            '" aria-pressed="' +
            (selected === i) +
            '" style="--fp-color:' +
            n.color +
            ';" data-cmd="field:pick:' +
            i +
            '">' +
            (mesh ? '' : i + 1) +
            '</button>',
        )
        .join('') +
      '</div>'
    const paint =
      palette +
      '<div class="fp-label"><strong>' +
      title(selected) +
      '</strong>' +
      (!mesh
        ? btn('field:duplicate', 'copy', 'Duplicate source') +
          btn('field:remove', 'trash-2', 'Remove source')
        : '') +
      '</div>' +
      hex('field.color', 'Color', current.color) +
      range('field.opacity', 'Opacity (%)', pct(current.opacity))
    const edgeX = selected % cols === 0 || selected % cols === cols - 1,
      edgeY = selected < cols || selected >= cols * (rows - 1)
    const size = Array.from({ length: 7 }, (_, i) => [String(i + 2), String(i + 2)])
    const index = mesh ? null : current.points[part]
    const controls = mesh
      ? both(
          pick('field.cols', 'Columns', String(cols), size),
          pick('field.rows', 'Rows', String(rows), size),
        ) +
        paint +
        both(
          cell('X (%)', 'x', current.x, edgeX ? current.x * 100 : 0, edgeX ? current.x * 100 : 100),
          cell('Y (%)', 'y', current.y, edgeY ? current.y * 100 : 0, edgeY ? current.y * 100 : 100),
        ) +
        range('v.softness', 'Smooth corners', v.softness, 0, 1, 0.01)
      : hex('v.color', 'Base color', v.color) +
        '<div class="fp-draw">' +
        pick('field.tool', 'New source', tool, Object.entries(F.shapes)) +
        b('field:draw', drawing ? 'x' : 'pencil', drawing ? 'Cancel' : 'Draw') +
        '</div>' +
        (drawing
          ? help(
              tool === 'point' ? 'Click to place the spot.' : 'Drag over the preview to draw the source.',
            )
          : '') +
        paint +
        range('field.reach', 'Reach (%)', pct(current.reach), 0.8, Math.max(145, pct(current.reach)), 0.2) +
        (current.shape === 'arc'
          ? both(
              num('field.from', 'From (°)', current.from, -720, 720),
              num('field.to', 'To (°)', current.to, -720, 720),
            )
          : '') +
        '<details class="fp-coords"><summary>Position</summary>' +
        pick(
          'field.part',
          'Control point',
          String(part),
          current.points.map((_, j) => [String(j), 'Point ' + (j + 1)]),
        ) +
        both(cell('X (%)', 'x', index[0]), cell('Y (%)', 'y', index[1])) +
        '</details>' +
        range('v.falloff', 'Falloff', v.falloff, 1, 6, 0.05)
    return (
      controls +
      buttons() +
      options(v) +
      help(
        'The project keeps the controls. Exported shading uses an embedded image clipped to the vector outline.',
      )
    )
  }
  function action(v, k, i) {
    if (k === 'display') {
      hide = !hide
      drawing = false
      return
    }
    if (k === 'draw') {
      if (v.sources.length >= 24 && !drawing) throw Error('Remove a source before drawing another.')
      drawing = !drawing
      hide = false
      return
    }
    if (k === 'reset') {
      if (v.nodes) v.nodes = F.mesh(v.grid, v.color)
      else v.sources = F.initial()
      reset()
      return
    }
    selected = cap(selected, 0, (v.nodes || v.sources).length - 1)
    if (k === 'pick') {
      selected = +i
      part = 0
      drawing = false
    }
    if (k === 'duplicate') {
      if (v.sources.length >= 24) throw Error('A diffusion gradient can use up to 24 sources.')
      const s = clone(selection(v))
      s.points = s.points.map(([x, y]) => [cap(x + 0.05, -3, 4), cap(y + 0.05, -3, 4)])
      v.sources.splice(++selected, 0, s)
    }
    if (k === 'remove') {
      if (v.sources.length === 1) throw Error('Keep at least one source.')
      v.sources.splice(selected, 1)
      part = 0
    }
  }
  function edit(v, key, val) {
    if (key === 'resolution') {
      v.resolution = Number(val)
      return false
    }
    if (key === 'tool') {
      tool = val
      return true
    }
    if (key === 'part') {
      part = +val
      return true
    }
    if (key === 'cols' || key === 'rows') {
      const grid = v.grid.slice()
      grid[key === 'cols' ? 0 : 1] = Number(val)
      v.nodes = F.mesh(grid, v.color, v)
      v.grid = grid
      reset()
      return true
    }
    const o = selection(v)
    if (key === 'color') o.color = val
    if (key === 'reach' || key === 'opacity') o[key] = val / 100
    if (key === 'from' || key === 'to') o[key] = val
    if (key === 'x' || key === 'y') {
      if (v.nodes) {
        const old = o[key]
        o[key] = val / 100
        if (!F.validMesh(v)) o[key] = old
      } else o.points[part][key === 'x' ? 0 : 1] = val / 100
    }
    return false
  }
  function overlay(v, point, handle, guide, z) {
    const line = (list) => 'M' + list.map((q) => point(q).join(' ')).join('L')
    let paths = '',
      dots = ''
    if (hide) return { html: '', message: 'Show handles to edit points directly on the preview.' }
    selection(v)
    if (v.grid) {
      const [cols, rows] = v.grid
      const points = v.nodes.map((n) => [n.x, n.y])
      for (let j = 0; j < rows; j++) paths += guide(line(points.slice(j * cols, (j + 1) * cols)))
      for (let i = 0; i < cols; i++) paths += guide(line(points.filter((_, t) => t % cols === i)))
      dots = points
        .map(
          (p, i) =>
            (selected === i ? ring(point(p), z) : '') + handle(point(p), 'mesh-' + i, v.nodes[i].color),
        )
        .join('')
    } else {
      v.sources.forEach((s, i) => {
        const trace = F.trace(s)
        if (trace.length > 1) {
          const d = line(trace)
          paths +=
            '<g opacity="' +
            (selected === i ? 1 : 0.4) +
            '">' +
            guide(d) +
            '</g>' +
            '<path d="' +
            d +
            '" stroke="transparent" stroke-width="' +
            13 * z +
            '" data-handle="whole-' +
            i +
            '" fill="none"/>'
        }
        if (s.shape === 'curve' && selected === i)
          paths += '<g opacity=".5">' + guide(line(s.points)) + '</g>'
        s.points.forEach((p, j) => {
          const at = point(p)
          dots +=
            (selected === i && part === j ? ring(at, z) : '') + handle(at, 'source-' + i + '-' + j, s.color)
        })
      })
    }
    const message = drawing
      ? tool === 'point'
        ? 'Click to place a spot of color.'
        : 'Drag to draw. You can move the handles afterwards.'
      : v.grid
        ? 'Select any node to change its color. Drag inside the grid to shape the blend.'
        : 'Move the handles to reshape a source. Drag the line between handles to move the whole source.'
    return { html: paths + dots, message }
  }
  function ring([x, y], z) {
    return (
      '<circle cx="' +
      x +
      '" cy="' +
      y +
      '" r="' +
      11 * z +
      '" fill="none" stroke="#4832ae" stroke-width="' +
      2 * z +
      '" pointer-events="none"/>'
    )
  }
  function begin(v, key, p) {
    const [k, i, j] = key.split('-')
    if (k === 'mark') {
      const pos = [cap(p.x / base.w, -3, 4), cap(p.y / base.h, -3, 4)]
      const s = F.seed(tool, F.colors[(v.sources.length + 2) % F.colors.length])
      if (tool === 'point') s.points = [pos]
      else if (tool === 'loop') s.points = [pos, pos, pos]
      else if (tool === 'curve') s.points = [pos, pos, pos]
      else s.points = [pos, pos]
      selected = v.sources.length
      v.sources.push(s)
      part = 0
      drawing = false
    } else if (['source', 'whole', 'mesh'].includes(k)) {
      selected = +i
      part = Number(j || 0)
    }
  }
  function move(v, key, old, dx, dy) {
    const [k, i, j] = key.split('-')
    const u = dx / base.w,
      w = dy / base.h
    const add = ([x, y]) => [cap(x + u, -3, 4), cap(y + w, -3, 4)]
    if (k === 'mesh') {
      const [cols, rows] = v.grid
      const n = v.nodes[+i],
        before = old.nodes[+i]
      const cx = n.x,
        cy = n.y
      if (i % cols > 0 && i % cols < cols - 1) n.x = cap(before.x + u)
      if (i >= cols && i < cols * (rows - 1)) n.y = cap(before.y + w)
      if (!F.validMesh(v)) {
        n.x = cx
        n.y = cy
      }
    } else if (k === 'source') v.sources[i].points[j] = add(old.sources[i].points[j])
    else if (k === 'whole') v.sources[i].points = old.sources[i].points.map(add)
    else if (k === 'mark') {
      const s = v.sources[selected]
      const pt = old.sources[selected].points[0],
        end = add(pt)
      if (tool === 'point') s.points = [end]
      else if (tool === 'curve')
        s.points = [pt, add([pt[0] - u / 2 + 0.24 * w, pt[1] - w / 2 - 0.24 * u]), end]
      else if (tool === 'polyline' || tool === 'loop') {
        const prev = s.points.at(-1)
        if (Math.hypot(end[0] - prev[0], end[1] - prev[1]) > 0.015) {
          if (s.points[0][0] === s.points[1][0] && s.points[0][1] === s.points[1][1])
            s.points =
              tool === 'loop' ? [pt, [(pt[0] + end[0]) * 0.5, (pt[1] + end[1]) * 0.5], end] : [pt, end]
          else if (s.points.length < 64) s.points.push(end)
          else s.points[63] = end
        }
      } else s.points = [pt, end]
    }
  }
  return { reset, options, panel, overlay, action, edit, begin, move, drawing: () => drawing }
}
