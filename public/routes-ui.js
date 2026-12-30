let routeHover = null,
  routeTap = null
function routeTarget(x, y, except, skip = false) {
  if (skip) return null
  const tolerance = 12 / scale
  let best
  for (let i = doc.things.length - 1; i >= 0; i--) {
    const o = doc.things[i]
    if (o.hidden || o.locked || Routes.line(o) || o.id === except) continue
    const [dx, dy] = geo.rotate(x - o.x - o.w / 2, y - o.y - o.h / 2, -(o.rot || 0))
    const [u, v] = [dx + o.w / 2, dy + o.h / 2]
    const edge = Math.hypot(Math.max(-u, 0, u - o.w), Math.max(-v, 0, v - o.h))
    if (edge > tolerance) continue
    let anchor = 'auto',
      dist = Infinity
    for (const [p, l, t] of [
      ['left', 0, o.h / 2],
      ['right', o.w, o.h / 2],
      ['top', o.w / 2, 0],
      ['bottom', o.w / 2, o.h],
    ]) {
      const offset = Math.hypot(u - l, v - t)
      if (offset < tolerance && offset < dist) {
        anchor = p
        dist = offset
      }
    }
    const distance = dist < Infinity ? dist - tolerance : edge
    if (distance === 0 && o.w * o.h >= doc.w * doc.h * 0.65) continue
    if (!best || distance < best.distance) best = { id: o.id, anchor, distance }
  }
  return best
}
function routeFocus() {
  if (!routeHover || (!drag && !['line', 'arrow', 'leader'].includes(mode))) return ''
  const o = doc.things.find((o) => o.id === routeHover.id)
  if (!o) return ''
  const circle = (name, x, y) =>
    '<circle cx="' +
    x +
    '" cy="' +
    y +
    '" r="' +
    (name === routeHover.anchor ? 6 : 4) / scale +
    '" stroke="#6747dc" stroke-width="' +
    1.8 / scale +
    '" fill="' +
    (name === routeHover.anchor ? '#6747dc' : 'white') +
    '"/>'
  return (
    '<g pointer-events="none" transform="translate(' +
    o.x +
    ' ' +
    o.y +
    ') rotate(' +
    (o.rot || 0) +
    ' ' +
    o.w / 2 +
    ' ' +
    o.h / 2 +
    ')"><rect x="0" y="0" width="' +
    o.w +
    '" height="' +
    o.h +
    '" rx="' +
    5 / scale +
    '" stroke="#6747dc" stroke-width="' +
    1.8 / scale +
    '" fill="none" stroke-dasharray="' +
    5 / scale +
    ' ' +
    3 / scale +
    '"/>' +
    circle('left', 0, o.h / 2) +
    circle('right', o.w, o.h / 2) +
    circle('top', o.w / 2, 0) +
    circle('bottom', o.w / 2, o.h) +
    '</g>'
  )
}
function routeHandleOverlay(o) {
  const g = Routes.trace(o),
    result = []
  function knob(type, p, color, help, radius = 5, filled = false) {
    const [x, y] = Routes.world(o, p)
    const s = radius / scale
    result.push(
      '<circle cx="' +
        x +
        '" cy="' +
        y +
        '" data-h="route:' +
        type +
        '" r="' +
        s +
        '" fill="' +
        (filled ? color : 'white') +
        '" stroke="' +
        color +
        '" stroke-width="' +
        1.8 / scale +
        '" style="cursor:' +
        (type.startsWith('insert') ? 'copy' : 'move') +
        '"><title>' +
        help +
        '</title></circle>',
    )
  }
  if (o.route?.branch) return BranchUI.handles(o, g, knob, result)
  if (g.r.mode === 'bezier') {
    const [c, d] = g.middle
    for (const [p, q] of [
      [g.a, c],
      [g.b, d],
    ]) {
      result.push(
        '<path d="M' +
          Routes.world(o, p).join(' ') +
          'L' +
          Routes.world(o, q).join(' ') +
          '" stroke="#b28540" stroke-width="' +
          1.2 / scale +
          '" stroke-dasharray="' +
          4 / scale +
          ' ' +
          3 / scale +
          '" pointer-events="none"/>',
      )
    }
  }
  for (const handle of g.handles) {
    if (handle.type === 'control') {
      knob('control:' + handle.index, handle.p, '#bd7216', 'Drag to adjust the Bézier handle', 4.6, true)
      continue
    }
    if (handle.type === 'insert') {
      if (g.r.label && Math.hypot(handle.p[0] - g.label.p[0], handle.p[1] - g.label.p[1]) < g.label.h * 0.8)
        continue
      knob('insert:' + handle.index, handle.p, '#9784e5', 'Click or drag to add a node', 3.8)
    } else if (handle.type === 'node')
      knob(
        'node:' + handle.index,
        handle.p,
        '#7351d4',
        'Drag to move. Double-click or Option-click to remove.',
      )
    else knob('arc', handle.p, '#bd7216', 'Drag to bend the line', 5, true)
  }
  knob(
    'start',
    g.a,
    o.from ? '#118c86' : '#6747dc',
    'Drag the start to a layer. Hold Option to leave it free.',
    5.8,
    !!o.from,
  )
  knob(
    'end',
    g.b,
    o.to ? '#118c86' : '#6747dc',
    'Drag the end to a layer. Hold Option to leave it free.',
    5.8,
    !!o.to,
  )
  return result.join('')
}
function attachDrawnLine(tmp, d, x, y, event) {
  const free = event.altKey || event.metaKey || event.ctrlKey
  const start = routeTarget(d.x, d.y, null, free)
  const end = routeTarget(x, y, start?.id, free)
  routeHover = end
  if (!start && !end) return
  tmp.route = {}
  if (start) {
    tmp.from = start.id
    tmp.route.startAnchor = start.anchor
  }
  if (end) {
    tmp.to = end.id
    tmp.route.endAnchor = end.anchor
  }
}
function moveRoute(d, x, y, event) {
  const o = one(),
    orig = d.orig[0],
    pt = [x, y]
  if (!o || !orig) return
  const [type, idx] = d.route.split(':')
  if (orig.route?.branch) return BranchUI.move(o, orig, type, +idx, pt, event)
  const [start, end] = Routes.ends(orig)
  const base = Routes.defaults(orig)
  const r = { ...orig.route }
  if (type === 'start' || type === 'end') {
    const first = type === 'start',
      field = first ? 'from' : 'to'
    const other = first ? end : start
    const target = routeTarget(x, y, first ? o.to : o.from, event.altKey || event.ctrlKey || event.metaKey)
    if (target) o[field] = target.id
    else delete o[field]
    r[type + 'Anchor'] = target?.anchor || 'auto'
    routeHover = target
    if (event.shiftKey && !target) {
      const t = (Math.round((Math.atan2(y - other[1], x - other[0]) * 4) / Math.PI) * Math.PI) / 4
      const length = Math.hypot(x - other[0], y - other[1])
      pt[0] = other[0] + Math.cos(t) * length
      pt[1] = other[1] + Math.sin(t) * length
    }
    Routes.endpoints(o, first ? pt : start, first ? end : pt)
  } else if (type === 'label') {
    const { labelAt, labelOffset } = Routes.project(orig, pt)
    r.labelAt = labelAt
    r.labelOffset = event.shiftKey ? 0 : labelOffset
  } else if (type === 'control') {
    r.nodes = Routes.trace(orig).middle.map((p) => Routes.along(start, end, Routes.world(orig, p)))
    r.nodes[+idx] = Routes.along(start, end, pt)
  } else if (type === 'arc') {
    r.mode = 'arc'
    r.bend = Math.max(-3, Math.min(3, Routes.along(start, end, pt)[1] * 2))
  } else {
    const trace = Routes.trace(orig)
    const nodes = trace.middle.map((p) => Routes.along(start, end, Routes.world(orig, p)))
    if (type === 'insert' && nodes.length >= 64) return
    if (type === 'insert') nodes.splice(+idx, 0, Routes.along(start, end, pt))
    if (type === 'node') nodes[+idx] = Routes.along(start, end, pt)
    if (type === 'remove') nodes.splice(+idx, 1)
    r.mode = nodes.length ? (base.mode === 'smooth' ? 'smooth' : 'nodes') : 'straight'
    r.nodes = nodes
  }
  o.route = r
}
function tapRoute(d, event) {
  const [type, idx] = d.route.split(':')
  const twice = routeTap?.id === one()?.id && routeTap?.type === d.route && Date.now() - routeTap.time < 380
  routeTap = { id: one()?.id, type: d.route, time: Date.now() }
  if (type === 'insert') change(() => moveRoute(d, d.x, d.y, event))
  else if (type === 'node' && (event.altKey || twice))
    change(() => moveRoute({ ...d, route: 'remove:' + idx }, d.x, d.y, event))
  else if (twice) acts.route()
}
stage.addEventListener('pointermove', (e) => {
  if (drag || !['line', 'arrow', 'leader'].includes(mode)) return
  const pt = pos(e),
    hit = routeTarget(pt[0], pt[1], null, e.altKey || e.ctrlKey || e.metaKey)
  if (hit?.id !== routeHover?.id || hit?.anchor !== routeHover?.anchor) {
    routeHover = hit
    canvas()
  }
})
stage.addEventListener('pointerleave', () => {
  if (!drag && routeHover) {
    routeHover = null
    canvas()
  }
})
function routeControls(o) {
  const r = Routes.defaults(o)
  const titles = {
    step: 'Stepped',
    arc: 'Curved',
    straight: 'Straight',
    nodes: 'Polyline',
    smooth: 'Smooth nodes',
    bezier: 'Cubic Bézier',
    elbow: 'Right angle',
    avoid: 'Avoid objects',
    auto: 'Automatic',
    x: 'Horizontal',
    y: 'Vertical',
    point: 'Custom point',
    along: 'Along line',
    horizontal: 'Horizontal',
  }
  const select = (key, label, values) =>
    '<label>' +
    label +
    '<select id="rt-' +
    key +
    '">' +
    values
      .map(
        (v) =>
          '<option value="' +
          v +
          '"' +
          (v === r[key] ? ' selected' : '') +
          '>' +
          esc(titles[v] || v[0].toUpperCase() + v.slice(1)) +
          '</option>',
      )
      .join('') +
    '</select></label>'
  const field = (k, label, low, high) => numericField('rt-' + k, label, round(r[k]), low, high, 'any')
  const row = (s, key = '') =>
    '<div class="plotRow"' + (key ? ' id="rtRow-' + key + '"' : '') + '>' + s + '</div>'
  const colors = (key, label) =>
    '<label>' +
    label +
    '<input type="color" id="rt-' +
    key +
    '" value="' +
    esc(r[key] === 'none' ? '#ffffff' : r[key]) +
    '"></label>'
  const side = (key, title, id) => {
    const choice = Routes.anchors.filter((v) => v !== 'point' || r[key + 'Point'])
    return select(key + 'Anchor', title + (id ? ' · linked' : ' · free'), choice)
  }
  const fields =
    '<div class="rtInputs">' +
    row(
      select('mode', 'Path', Routes.modes) +
        select('dash', 'Line pattern', ['solid', 'dash', 'dots', 'dash-dot', 'long']),
    ) +
    row(select('axis', 'First leg', ['auto', 'x', 'y']) + field('round', 'Corner radius', 0, 500), 'step') +
    row(field('via', 'Bend position', -2, 3) + field('clearance', 'Clearance · px', 0, 500), 'via') +
    row(field('bend', 'Curvature', -3, 3), 'arc') +
    row(select('start', 'Start', Routes.tips) + select('end', 'End', Routes.tips)) +
    row(side('start', 'Start anchor', o.from) + side('end', 'End anchor', o.to)) +
    row(field('startPad', 'Start gap · px', 0, 1000) + field('endPad', 'End gap · px', 0, 1000)) +
    row(
      field('tipScale', 'Tip scale', 0.2, 6) +
        numericField('rt-weight', 'Stroke width', round(o.weight || 3), 0.1, 100, 'any'),
    ) +
    '<label>Label<input id="rt-label" maxlength="200" value="' +
    esc(r.label) +
    '" placeholder="Optional line label"></label>' +
    '<div id="rtLabelControls">' +
    row(
      select('placement', 'Orientation', ['horizontal', 'along']) + field('labelSize', 'Font size', 4, 300),
    ) +
    row(field('labelAt', 'Position · 0 to 1', 0, 1) + field('labelOffset', 'Offset · px', -2000, 2000)) +
    row(field('labelRotation', 'Rotate label · °', -360, 360)) +
    row(colors('labelColor', 'Label ink') + colors('labelPaper', 'Background')) +
    '<label class="saveLook"><input id="rt-clear" type="checkbox"' +
    (r.labelPaper === 'none' ? ' checked' : '') +
    '>Transparent label</label>' +
    '<label class="saveLook"><input id="rt-outline" type="checkbox"' +
    (r.outline ? ' checked' : '') +
    '>Label outline</label></div>' +
    '<div class="rtUtility"><button type="button" class="border" id="rtReverse">' +
    ico('arrow-left-right') +
    'Swap tips</button><button type="button" class="border" id="rtReset">' +
    ico('rotate-ccw') +
    'Clear nodes</button></div></div>'
  let reset = false
  editPreview('Line & connector', fields, 'Apply changes', () => {
    const result = { ...r }
    for (const k of Routes.names) {
      const el = $('#rt-' + k)
      if (!el) continue
      result[k] =
        el.type === 'number' ? fieldNumber('rt-' + k) : el.type === 'checkbox' ? el.checked : el.value
    }
    if ($('#rt-clear').checked) result.labelPaper = 'none'
    if (reset) result.nodes = []
    const mode = result.mode
    $('#rtRow-step').hidden = !['step', 'elbow', 'avoid', 'nodes'].includes(mode)
    $('#rtRow-via').hidden = !['step', 'avoid'].includes(mode)
    $('#rt-via').disabled = mode !== 'step'
    $('#rt-clearance').disabled = mode !== 'avoid'
    $('#rt-axis').disabled = mode === 'nodes'
    $('#rtRow-arc').hidden = mode !== 'arc'
    $('#rtLabelControls').hidden = !result.label
    $('#rt-startAnchor').disabled = $('#rt-startPad').disabled = !o.from
    $('#rt-endAnchor').disabled = $('#rt-endPad').disabled = !o.to
    const item = { ...o, weight: fieldNumber('rt-weight'), route: Routes.validate(result) }
    const things = doc.things.map((v) =>
      v.id === o.id ? item : v.route ? { ...v, route: { ...v.route } } : v.from ? { ...v } : v,
    )
    geo.connect(things)
    return {
      things,
      selection: [o.id],
      hint: 'Drag either endpoint to connect it. Click a white dot to add a bend. Double-click a node to remove it. Drag the label along the line.',
    }
  })
  $('#rtReverse').onclick = () => {
    const a = $('#rt-start'),
      b = $('#rt-end'),
      v = a.value
    a.value = b.value
    b.value = v
    $('#dialog form').oninput()
  }
  $('#rtReset').onclick = () => {
    reset = true
    $('#rt-mode').value = 'straight'
    $('#dialog form').oninput()
  }
}
acts.route = () => {
  const o = one()
  if (!o || !isLine(o) || o.brush || o.locked) return toast('Select an unlocked line or arrow.')
  if (o.route?.branch) return BranchUI.open()
  routeControls(o)
}
