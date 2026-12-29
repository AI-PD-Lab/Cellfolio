// Paper.js provides Bezier and Boolean geometry. Store results as ordinary
// project paths so the renderer and assistant never need to load Paper.js.
const isCurveShape = (o) => o && ['rect', 'ellipse', 'path'].includes(o.kind)
const canCombine = () => sel.length >= 2 && current().every((o) => isCurveShape(o) && !o.locked)
let penScope
function curveScope() {
  if (!penScope) {
    penScope = new paper.PaperScope()
    penScope.setup(new penScope.Size(1, 1))
    penScope.settings.insertItems = false
  }
  penScope.activate()
  return penScope
}
function pageCurve(o) {
  const s = curveScope()
  let shape
  if (o.kind === 'path') {
    shape = s.PathItem.create(o.d)
    const [a, b, c, d, e, f] = o.matrix
    shape.transform(new s.Matrix(a * o.w, b * o.h, c * o.w, d * o.h, e * o.w + o.x, f * o.h + o.y))
  } else {
    const rect = new s.Rectangle(o.x, o.y, o.w, o.h)
    shape =
      o.kind === 'rect'
        ? new s.Path.Rectangle(rect, new s.Size(o.radius ?? 6, o.radius ?? 6))
        : new s.Path.Ellipse(rect)
  }
  if (o.rot) shape.rotate(o.rot, new s.Point(o.x + o.w / 2, o.y + o.h / 2))
  if (o.evenOdd) shape.fillRule = 'evenodd'
  return shape
}
function pathObject(shape, base) {
  const { x, y, width, height } = shape.bounds,
    w = Math.max(width, 0.01),
    h = Math.max(height, 0.01)
  if (!shape.pathData || !Number.isFinite(w + h)) throw Error('The operation returned an empty shape.')
  const matrix = [1 / w, 0, 0, 1 / h, -x / w, -y / h]
  const o = { ...base, x, y, w, h, kind: 'path', rot: 0, d: shape.pathData, matrix }
  if (base.kind === 'path' && base.matrix) {
    const [a, b, c, d] = base.matrix
    const scale = Math.sqrt(Math.abs((a * d - b * c) * base.w * base.h))
    o.weight = Math.min(100, Math.max(0.1, (base.weight ?? 3) * scale))
    if (base.dashes) o.dashes = base.dashes.map((n) => n * scale)
  }
  return engine.validate({ name: 'Curve', w: doc.w, h: doc.h, things: [o] }).things[0]
}
function replaceShapes(items, result) {
  const ids = items.map((o) => o.id)
  change(() => {
    const base = items[0]
    doc.things = doc.things.filter((o) => !ids.includes(o.id) || o === base)
    doc.things[doc.things.indexOf(base)] = result
    for (const o of doc.things)
      if (o.from) {
        for (const k of ['from', 'to']) if (ids.includes(o[k])) o[k] = result.id
        if (o.from === o.to) {
          delete o.from
          delete o.to
        }
      }
    sel = [result.id]
  })
}
const booleanOps = { unite: 'Union', subtract: 'Subtract', intersect: 'Intersect', exclude: 'XOR' }
for (const [op, title] of Object.entries(booleanOps))
  acts[op] = () => {
    if (!canCombine()) return toast('Select at least two unlocked rectangles, ellipses or closed curves.')
    try {
      const items = current(),
        shapes = items.map(pageCurve)
      if (shapes.some((shape) => (shape.children || [shape]).some((p) => !p.closed)))
        return toast('Close open paths before combining.')
      const shape = shapes.reduce((a, b) => a[op](b, { insert: false }))
      const result = pathObject(shape, { ...items[0], layerName: title })
      replaceShapes(items, result)
    } catch (e) {
      toast(e.message)
    }
  }
function curveCommands() {
  return (
    '<h3>Vector tools</h3>' +
    btn('pen', 'pen-tool', 'Pen tool') +
    btn('nodes', 'spline', 'Edit nodes') +
    btn('effects', 'blend', 'Layer effects') +
    '<h3>Combine shapes</h3>' +
    Object.entries(booleanOps)
      .map(([op, title], i) => btn(op, ['combine', 'minus-square', 'combine', 'ungroup'][i], title))
      .join('') +
    '<p class="sub">Select overlapping shapes first. Subtract cuts the front shapes from the back one.</p>'
  )
}
acts.nodes = () => {
  if (sel.length !== 1 || !isCurveShape(one()) || one().locked)
    return toast('Select one unlocked rectangle, ellipse or curve.')
  nodeEditor(one())
}
acts.pen = () => nodeEditor(null)
function nodeEditor(o, part) {
  const s = curveScope(),
    B = artButton
  let shape = o ? pageCurve(o) : new s.Path()
  let active = shape.children?.[0] || shape,
    selected = active.firstSegment,
    gesture,
    back = [],
    ahead = []
  const paths = () => shape.children || [shape]
  const count = () => paths().reduce((n, p) => n + p.segments.length, 0)
  if (count() > 4000) return toast('Choose a curve with fewer than 4,000 nodes.')
  const bg = part?.background || svgDoc({ ...doc, things: doc.things.filter((v) => v !== o) }, false, true)
  modal(
    o ? 'Edit nodes' : 'Pen tool',
    '<div class="curveEditor"><section class="peMiddle"><div class="peRow"><div>' +
      B('undo', 'undo-2', 'Undo') +
      B('redo', 'redo-2', 'Redo') +
      '</div><strong id="nodeCount"></strong><div>' +
      B('out', 'minus', 'Zoom out') +
      B('fit', 'scan', 'Fit to view') +
      B('in', 'plus', 'Zoom in') +
      '</div></div><div id="curveView"></div><div class="peHint" id="curveHint"></div></section>' +
      '<section class="peRight"><h4>Selected node</h4><div class="peRow"><label>X<input type="number" step="any" id="nodeX"></label><label>Y<input type="number" step="any" id="nodeY"></label></div><div class="peRow">' +
      B('smooth', 'spline', 'Smooth', 'Smooth') +
      B('corner', 'triangle', 'Corner', 'Corner') +
      B('remove', 'trash-2', 'Delete node') +
      '</div>' +
      '<h4>Path</h4><label class="fxToggle"><input type="checkbox" id="nodeClose"> Close path</label><div class="peRow">' +
      B('reverse', 'repeat', 'Reverse path', 'Reverse') +
      B('simplify', 'wand-sparkles', 'Simplify path', 'Simplify') +
      '</div>' +
      '<div id="nodeLook"><h4>Appearance</h4><div class="peRow"><label class="fxToggle"><input id="nodeFilled" type="checkbox">Fill</label><input id="nodeFill" type="color" aria-label="Fill color"></div><div class="peRow"><label class="fxToggle"><input id="nodeBorder" type="checkbox">Stroke</label><input id="nodeStroke" type="color" aria-label="Stroke color"></div><label>Stroke width<input type="number" id="nodeWeight" min=".1" max="100" step="any"></label></div><p class="sub">Click to add points. Drag while placing a point to bend the line. Click a segment to split it. Drag a node or its handles to reshape the curve.</p></section></div>' +
      '<div class="peBottom"><button type="button" data-a="close">Cancel</button><button type="button" id="curveDone" class="primary">' +
      (o ? 'Apply changes' : 'Add curve') +
      '</button></div>',
  )
  const el = $('.curveEditor'),
    host = $('#curveView'),
    base =
      o ||
      item('path', 0, 0, 1, 1, {
        color: '#acddd8',
        noFill: true,
        stroke: '#225884',
        weight: 3,
        cap: 'round',
        join: 'round',
        layerName: 'Pen curve',
      })
  $('#nodeLook').hidden = !!part
  $('#nodeFilled').checked = !base.noFill
  $('#nodeBorder').checked = !!base.stroke
  $('#nodeFill').value = base.gradient?.fill || base.color
  $('#nodeStroke').value = base.stroke || '#344764'
  $('#nodeWeight').value = o ? pathObject(shape, o).weight || 3 : 3
  const svg = readXML(bg)
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet')
  svg.setAttribute('width', '100%')
  svg.setAttribute('height', '100%')
  svg.style.cssText = 'touch-action:none;cursor:crosshair;display:block'
  host.append(svg)
  const overlay = document.createElementNS(svgNS, 'g')
  svg.append(overlay)
  let frame
  function fit() {
    if (o) {
      const b = shape.bounds,
        w = Math.max(part ? 1 : 60, b.width * 1.35),
        h = Math.max(part ? 1 : 60, b.height * 1.35)
      frame = { x: b.center.x - w / 2, y: b.center.y - h / 2, w, h }
    } else frame = { x: 0, y: 0, w: doc.w, h: doc.h }
  }
  function zoom(v, at) {
    const c = at || { x: frame.x + frame.w / 2, y: frame.y + frame.h / 2 }
    if (Math.max(frame.w, frame.h) * v > 20000 || Math.max(frame.w, frame.h) * v < 5) return
    frame = { x: c.x + (frame.x - c.x) * v, y: c.y + (frame.y - c.y) * v, w: frame.w * v, h: frame.h * v }
    draw()
  }
  function remember() {
    back.push(shape.clone({ insert: false }))
    if (back.length > 45) back.shift()
    ahead = []
  }
  function undo(redo = false) {
    const stack = redo ? ahead : back
    if (!stack.length) return
    ;(redo ? back : ahead).push(shape)
    shape = stack.pop()
    active = paths()[0]
    selected = active.firstSegment
    draw()
  }
  const getWeight = () => Math.min(100, Math.max(0.1, +$('#nodeWeight').value || 1))
  function draw() {
    svg.setAttribute('viewBox', [frame.x, frame.y, frame.w, frame.h].join(' '))
    const k = 1 / svg.getScreenCTM().a
    const valid =
      paths().every((p) => p.segments.length > 1) &&
      ($('#nodeFilled').checked || $('#nodeBorder').checked) &&
      $('#nodeWeight').checkValidity()
    const data = shape.pathData || ''
    const { color, stroke, noFill } = appearance()
    let html =
      '<path opacity="' +
      (part ? 0.48 : 1) +
      '" d="' +
      esc(data) +
      '" pointer-events="none" fill="' +
      (noFill ? 'none' : color) +
      '" stroke="' +
      (stroke || 'none') +
      '" stroke-width="' +
      getWeight() +
      '"/><path d="' +
      esc(data) +
      '" fill="none" stroke="#7554df" stroke-width="' +
      k +
      '" pointer-events="none"/>'
    const dot = (p, r, fill, attr) =>
      '<circle cx="' +
      p.x +
      '" cy="' +
      p.y +
      '" r="' +
      k * r +
      '" fill="' +
      fill +
      '" stroke="#6444ce" stroke-width="' +
      k * 1.6 +
      '" style="cursor:move" ' +
      attr +
      '/>'
    paths().forEach((path, j) =>
      path.segments.forEach((v, i) => {
        const a = v.point
        if (v === selected)
          for (const h of ['handleIn', 'handleOut']) {
            if (v[h].isZero()) continue
            const b = a.add(v[h])
            html +=
              '<path d="M' +
              a.x +
              ' ' +
              a.y +
              'L' +
              b.x +
              ' ' +
              b.y +
              '" stroke="#8667d8" stroke-width="' +
              k +
              '"/>' +
              dot(b, 4, '#e1d7ff', 'data-handle="' + h + '"')
          }
        html += dot(
          a,
          5,
          v === selected ? '#643be6' : '#fff',
          'data-node="' + i + '" data-path="' + j + '"',
        )
      }),
    )
    overlay.innerHTML = html
    $('#nodeClose').checked = active.closed
    $('#nodeCount').textContent = count() + ' nodes'
    for (const [id, k] of [
      ['nodeX', 'x'],
      ['nodeY', 'y'],
    ]) {
      $('#' + id).disabled = !selected
      $('#' + id).value = selected ? +selected.point[k].toFixed(2) : ''
    }
    $('#curveDone').disabled = !valid
    $('#curveHint').textContent = valid
      ? 'Scroll to zoom. Option-drag a handle to move it independently.'
      : 'Use at least two nodes and a visible fill or stroke.'
    for (const [k, b] of Object.entries({
      undo: back.length,
      redo: ahead.length,
      remove: selected,
      smooth: selected,
      corner: selected,
    }))
      el.querySelector('[data-do=' + k + ']').disabled = !b
  }
  function appearance() {
    return {
      color: $('#nodeFill').value,
      noFill: !$('#nodeFilled').checked,
      stroke: $('#nodeBorder').checked ? $('#nodeStroke').value : undefined,
      weight: getWeight(),
    }
  }
  const point = (e) => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse())
    return new s.Point(p.x, p.y)
  }
  svg.onwheel = (e) => {
    e.preventDefault()
    zoom(Math.exp(0.002 * e.deltaY), point(e))
  }
  svg.onpointerdown = (e) => {
    const { node, handle, path } = e.target.dataset,
      p = point(e)
    svg.setPointerCapture(e.pointerId)
    e.preventDefault()
    if (handle) {
      remember()
      gesture = handle
      return
    }
    if (node != null) {
      active = paths()[+path]
      selected = active.segments[+node]
      remember()
      gesture = 'point'
    } else {
      const hit = count() > 1 && shape.getNearestLocation(p)
      if (hit && hit.distance < 7 / svg.getScreenCTM().a) {
        remember()
        active = hit.path
        selected = hit.divide() || hit.segment
        gesture = 'point'
      } else if (!active.closed) {
        remember()
        selected = active.add(p)
        gesture = 'new'
      } else {
        gesture = null
        return
      }
    }
    draw()
  }
  svg.onpointermove = (e) => {
    if (!gesture || !selected) return
    const p = point(e)
    if (gesture === 'point') selected.point = p
    else {
      const handle = gesture === 'new' ? 'handleOut' : gesture,
        other = handle === 'handleOut' ? 'handleIn' : 'handleOut'
      selected[handle] = p.subtract(selected.point)
      if (!e.altKey) selected[other] = selected[handle].multiply(-1)
    }
    draw()
  }
  svg.onpointercancel = svg.onpointerup = () => (gesture = null)
  const actions = {
    undo: () => undo(),
    redo: () => undo(true),
    fit,
    in: () => zoom(0.75),
    out: () => zoom(1.33),
    smooth: () => selected.smooth({ type: 'catmull-rom' }),
    corner: () => {
      selected.handleIn = [0, 0]
      selected.handleOut = [0, 0]
    },
    remove: () => {
      if (paths().length > 1 && active.segments.length <= 2) return
      selected.remove()
      selected = active.lastSegment
    },
    reverse: () => active.reverse(),
    simplify: () => {
      if (active.segments.length > 2) {
        active.simplify(1.5 / svg.getScreenCTM().a)
        selected = active.firstSegment
      }
    },
  }
  el.onclick = (e) => {
    const k = e.target.closest('button')?.dataset.do
    if (!k) return
    if (!['undo', 'redo', 'fit', 'in', 'out'].includes(k)) remember()
    actions[k]()
    draw()
  }
  el.oninput = (e) => {
    if (!['nodeX', 'nodeY', 'nodeClose'].includes(e.target.id)) draw()
  }
  el.onchange = (e) => {
    const k = e.target.id
    if (k === 'nodeClose') {
      remember()
      active.closed = e.target.checked
    } else if (['nodeX', 'nodeY'].includes(k) && selected && Number.isFinite(e.target.valueAsNumber)) {
      remember()
      selected.point[k === 'nodeX' ? 'x' : 'y'] = e.target.valueAsNumber
    }
    draw()
  }
  el.parentElement.onsubmit = (e) => e.preventDefault()
  el.parentElement.onkeydown = (e) => {
    if (e.target.matches('input')) return
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      undo(e.shiftKey)
    }
    if (['Backspace', 'Delete'].includes(e.key) && selected) {
      e.preventDefault()
      remember()
      actions.remove()
      draw()
    }
  }
  $('#curveDone').onclick = () => {
    try {
      const result = pathObject(shape, base)
      Object.assign(result, appearance())
      if (result.gradient) result.gradient = { ...result.gradient, fill: result.color }
      if (part) part.commit(shape)
      else if (o) replaceShapes([o], result)
      else inserted(result)
      dialog.close()
    } catch (e) {
      $('#curveHint').textContent = e.message
    }
  }
  fit()
  draw()
  return true
}
acts.effects = () => {
  const items = current().filter((o) => !o.locked),
    base = items[0]
  if (!base) return toast('Select unlocked layers first.')
  const shapes = items.every(isCurveShape),
    r = base.gradient,
    shadow = base.shadow
  modal(
    'Layer effects',
    '<div class="fxForm"><div id="fxPreview"></div><div><label>Blend mode<select id="fxBlend">' +
      layerBlends
        .map(
          (v) =>
            '<option value="' +
            v +
            '">' +
            v[0].toUpperCase() +
            v.slice(1).replaceAll('-', ' ') +
            '</option>',
        )
        .join('') +
      '</select></label>' +
      artRange('fxBlur', 'Blur', 0, 50, base.blur || 0, ' px') +
      (shapes
        ? '<h4>Fill</h4><div class="peRow"><input type="color" aria-label="First color" id="fxFill" value="' +
          (r?.fill || base.color) +
          '"><select id="fxRamp" aria-label="Gradient"><option value="">Solid</option><option value="linear">Linear</option><option value="radial">Radial</option></select><input id="fxEnd" type="color" aria-label="Second color" value="' +
          (r?.end || '#e4edff') +
          '"></div>' +
          artRange('fxAngle', 'Angle', -180, 180, r?.angle || 0, '°')
        : '') +
      '<h4><label><input id="fxShadow" type="checkbox" ' +
      (shadow ? 'checked' : '') +
      '> Drop shadow</label></h4><div id="fxSettings"><div class="peRow"><input id="fxColor" type="color" aria-label="Shadow color" value="' +
      (shadow?.color || '#163358') +
      '">' +
      artRange('fxOpacity', 'Opacity', 0, 100, Math.round((shadow?.opacity ?? 0.35) * 100)) +
      '</div>' +
      artRange('fxSoft', 'Softness', 0, 65, shadow?.blur ?? 8, ' px') +
      '<div class="peRow">' +
      numericField('fxX', 'Offset X', shadow?.x ?? 4, -500, 500, 0.1) +
      numericField('fxY', 'Offset Y', shadow?.y ?? 7, -500, 500, 0.1) +
      '</div></div><button id="fxRemove" type="button" class="border">Clear effects</button></div></div>',
    'Apply effects',
  )
  const form = dialog.querySelector('form'),
    preview = $('#fxPreview')
  $('#fxBlend').value = base.blend || 'normal'
  if (shapes) $('#fxRamp').value = r?.ramp || ''
  let applyFill = false
  function read() {
    const v = {
      blend: $('#fxBlend').value === 'normal' ? undefined : $('#fxBlend').value,
      blur: +$('#fxBlur').value || undefined,
      shadow: undefined,
    }
    if ($('#fxShadow').checked)
      v.shadow = {
        color: $('#fxColor').value,
        x: +$('#fxX').value,
        y: +$('#fxY').value,
        opacity: +$('#fxOpacity').value / 100,
        blur: +$('#fxSoft').value,
      }
    if (shapes && applyFill) {
      const ramp = $('#fxRamp').value
      v.color = $('#fxFill').value
      v.noFill = false
      v.gradient = ramp
        ? { ramp, fill: v.color, end: $('#fxEnd').value, angle: +$('#fxAngle').value }
        : undefined
    }
    return v
  }
  function show(e) {
    if (e && ['fxFill', 'fxEnd', 'fxAngle', 'fxRamp'].includes(e.target.id)) applyFill = true
    $('#fxSettings').hidden = !$('#fxShadow').checked
    if (shapes) {
      $('#fxAngle').parentElement.hidden = $('#fxRamp').value !== 'linear'
      $('#fxEnd').hidden = !$('#fxRamp').value
    }
    for (const a of form.querySelectorAll('input[type=range]'))
      a.previousElementSibling.value =
        a.value + (a.id === 'fxAngle' ? '°' : a.id === 'fxOpacity' ? '%' : ' px')
    const v = read()
    preview.innerHTML = svgDoc({
      ...doc,
      things: doc.things.map((o) => (items.includes(o) ? { ...o, ...v } : o)),
    })
  }
  $('#fxRemove').onclick = () => {
    $('#fxShadow').checked = false
    $('#fxBlur').value = 0
    $('#fxBlend').value = 'normal'
    if (shapes) {
      $('#fxRamp').value = ''
      applyFill = true
    }
    show()
  }
  form.oninput = show
  form.onsubmit = (e) => {
    e.preventDefault()
    const v = read()
    change(() => items.forEach((o) => Object.assign(o, clone(v))))
    dialog.close()
  }
  show()
}
