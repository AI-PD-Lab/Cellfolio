const patterns = [
  ['unit_bilayer', 'Lipid bilayer'],
  ['unit_mono', 'Monolayer'],
  ['unit_dna', 'DNA'],
  ['unit_rna', 'RNA'],
  ['unit_actin', 'Actin'],
  ['unit_tubule', 'Microtubule'],
  ['unit_vessel', 'Vessel wall'],
  ['unit_matrix', 'Collagen'],
  ['flat_epithelial', 'Epithelium'],
  ['flat_ery', 'Red cells'],
  ['igg', 'Antibodies'],
  ['flat_t', 'T cells'],
]
const brushDefaults = {
  key: 'unit_bilayer',
  parts: undefined,
  duplex: undefined,
  ribbon: undefined,
  unit: 36,
  spacing: 1,
  offset: 0,
  follow: true,
  flipY: false,
  smooth: true,
  hue: 0,
}
let brushForm = 'curve',
  strokeGesture
const activeBrush = () => (sel.length === 1 && one()?.kind === 'strand' ? one() : null)
function brushPanel() {
  const el = $('#list')
  if (!el || panel !== 'brushes') return
  if (InkUI.visible()) return InkUI.panelBody(el)
  const target = activeBrush(),
    prefs = target || brushDefaults
  const old = el.scrollTop
  const list = patterns.some((a) => a[0] === prefs.key)
    ? patterns
    : [[prefs.key, nameOf(byId[prefs.key])], ...patterns]
  const range = (key, name, min, max, step, unit = '') =>
    '<label class="brushRange">' +
    name +
    '<output>' +
    round(prefs[key]) +
    unit +
    '</output><input type="range" min="' +
    min +
    '" max="' +
    max +
    '" step="' +
    step +
    '" value="' +
    prefs[key] +
    '" data-tune="' +
    key +
    '" aria-label="' +
    name +
    '"></label>'
  const button = (k, label, icon, on = false) =>
    '<button data-brush-action="' +
    k +
    '" class="' +
    (on ? 'active' : '') +
    '">' +
    ico(icon) +
    label +
    '</button>'
  el.className = 'scroll brushPanel'
  el.innerHTML =
    InkUI.tabs(false) +
    btn(
      'bioBrush',
      'paintbrush',
      prefs.ribbon ? 'Edit brush layers' : 'Brush studio',
      'Materials, layers and individual markers',
      'primary labPanelButton',
    ) +
    (!prefs.ribbon && !prefs.duplex
      ? '<div class="bb-quick">' +
        ['fluid', 'vesicle', 'vessel', 'cilia', 'motor', 'actin']
          .map(
            (k) =>
              '<button title="' +
              esc(BrushGallery.lookup[k].label) +
              '" data-bb-quick="' +
              k +
              '">' +
              BrushGallery.mini(k) +
              '</button>',
          )
          .join('') +
        '</div>'
      : '') +
    (prefs.ribbon
      ? '<p class="sub">' +
        esc(BrushGallery.name(prefs)) +
        ' · ' +
        prefs.ribbon.tracks.length +
        ' layers · ' +
        prefs.ribbon.pins.length +
        ' markers</p>'
      : '') +
    BrushPathUI.prefix(target, button) +
    '<div class="brushModes">' +
    [
      ['line', 'Line', 'minus'],
      ['curve', 'Arc', 'spline'],
      ['ring', 'Ring', 'circle'],
      ['pen', 'Draw', 'pencil'],
    ]
      .map(([k, label, i]) => button(k, label, i, !target && brushForm === k))
      .join('') +
    '</div><p class="sub">' +
    (target
      ? BrushPathUI.active(target)
        ? 'Click the centerline to move the nearest marker. Escape cancels the preview.'
        : target.tangents && target.smooth
          ? 'Drag violet handles to adjust bends. Option-drag for a corner. White points add anchors.'
          : 'Drag blue points to reshape. Click a white dot to add a point. Option-click a blue point to remove it.'
      : 'Drag on the canvas to draw. Select any library icon and choose Brush to repeat it along a path.') +
    '</p>' +
    (prefs.ribbon ? '' : dnaTiles(prefs)) +
    dnaControls(prefs) +
    (prefs.duplex || prefs.ribbon
      ? ''
      : '<h3>Pattern</h3><div class="patternList">' +
        list
          .map(
            ([k, label]) =>
              '<button data-pattern="' +
              k +
              '" class="' +
              (prefs.key === k ? 'active' : '') +
              '" title="' +
              esc(label) +
              '"><svg viewBox="0 0 84 34">' +
              drawStrand(
                {
                  key: k,
                  parts: k === prefs.key ? prefs.parts : undefined,
                  w: 84,
                  h: 34,
                  points: [
                    [0.16, 0.5],
                    [0.84, 0.5],
                  ],
                  unit: 24,
                  spacing: 1,
                },
                false,
              ) +
              '</svg><span>' +
              esc(label) +
              '</span></button>',
          )
          .join('') +
        '</div>') +
    '<h3>Pattern settings</h3>' +
    range('unit', 'Size', 8, 128, 1, ' px') +
    (prefs.duplex
      ? ''
      : range('spacing', 'Spacing', 0.5, 3, 0.05, '×') + range('offset', 'Angle', -180, 180, 1, '°')) +
    '<div class="brushSwitches">' +
    button('smooth', prefs.smooth ? 'Smooth' : 'Straight', 'spline', prefs.smooth) +
    (prefs.duplex ? '' : button('follow', 'Follow path', 'route', prefs.follow)) +
    button('flipY', 'Flip side', 'flip-vertical-2', prefs.flipY) +
    (target
      ? button('closed', target.closed ? 'Open ring' : 'Close path', 'circle-dashed', target.closed)
      : '') +
    '</div>' +
    (target
      ? (prefs.duplex || prefs.ribbon ? '' : button('split', 'Separate into icons', 'ungroup')) +
        button('new', 'Draw another', 'plus')
      : '') +
    (prefs.duplex || prefs.ribbon ? button('regular', 'Other brushes', 'paintbrush') : '')
  const modify = (fn) => {
    if (target) change(() => fn(target))
    else {
      fn(brushDefaults)
      mode = 'strand'
      brushPanel()
      toolbar()
      canvas()
    }
  }
  el.onclick = (e) => {
    const b = e.target.closest('button')
    if (!b) return
    if (BrushPathUI.command(target, b)) return
    if (b.dataset.bbQuick) return BrushGallery.open(target, null, b.dataset.bbQuick)
    const k = b.dataset.brushAction
    if (b.dataset.duplex)
      return modify((o) => {
        const style = dnaStyle(b.dataset.duplex)
        if (!o.duplex) o.unit = 60
        else Object.assign(style, { ...o.duplex, look: style.look, single: style.single })
        if (o.layerName?.startsWith('DNA ·')) delete o.layerName
        delete o.placements
        o.key = 'unit_dna'
        o.duplex = style
        o.parts = undefined
        delete o.partSets
        delete o.inkMap
        o.hue = 0
      })
    if (k === 'regular')
      return modify((o) => {
        o.duplex = undefined
        o.ribbon = undefined
        o.key = 'unit_bilayer'
        delete o.parts
        delete o.partSets
        delete o.inkMap
        o.unit = 36
      })
    if (k === 'flush' || k === 'stagger')
      return modify((o) => {
        const n = Math.min(3, Math.floor(o.duplex.sites / 3))
        o.duplex = { ...o.duplex, ends: k === 'flush' ? [0, 0, 0, 0] : [0, n, n, 0] }
      })
    if (b.dataset.pattern) {
      modify((o) => {
        o.duplex = undefined
        delete o.placements
        o.key = b.dataset.pattern
        o.parts = undefined
        delete o.partSets
        delete o.inkMap
        o.hue = 0
      })
      return
    }
    if (k === 'split') return splitBrush(target)
    if (['new', 'line', 'curve', 'ring', 'pen'].includes(k)) {
      if (target)
        for (const key of Object.keys(brushDefaults))
          brushDefaults[key] =
            target[key] != null
              ? clone(target[key])
              : key === 'parts' || key === 'duplex' || key === 'ribbon'
                ? undefined
                : key === 'flipY'
                  ? false
                  : 0
      if (k !== 'new') brushForm = k
      tool('strand')
      return
    }
    if (k === 'closed' && target.points.length < 3)
      return toast('Add a third point before closing this path.')
    if (['smooth', 'follow', 'flipY', 'closed'].includes(k)) modify((o) => (o[k] = !o[k]))
  }
  el.oninput = (e) => {
    if (BrushPathUI.input(e.target)) return
    const k = e.target.dataset.tune
    if (!k) return
    if (target && !e.target.dataset.started) {
      snapshot()
      e.target.dataset.started = '1'
    }
    if (k === 'spacing') delete prefs.placements
    prefs[k] = +e.target.value
    e.target.previousElementSibling.textContent =
      round(prefs[k]) + { unit: ' px', spacing: '×', offset: '°' }[k]
    canvas()
  }
  el.onchange = (e) => {
    if (e.target.matches('[data-dna],[data-end],[data-base]')) return changeDuplex(e.target, prefs, modify)
    if (e.target.dataset.tune && target) finish()
  }
  icons()
  el.scrollTop = old
}
function startBrush(key) {
  if (key) {
    brushDefaults.ribbon = undefined
    brushDefaults.duplex = undefined
    brushDefaults.key = key
    brushDefaults.parts = one()?.parts ? clone(one().parts) : undefined
    brushDefaults.hue = one()?.hue || 0
  }
  panel = 'brushes'
  panelUI()
  tool('strand')
}
acts.brushTool = () => startBrush()
acts.repeatIcon = () => startBrush(one().key)
acts.editBrush = () => openPanel('brushes')
function worldPoint(o, x, y) {
  const a = (o.rot * Math.PI) / 180,
    u = x - o.w / 2,
    v = y - o.h / 2
  return [
    o.x + o.w / 2 + u * Math.cos(a) - v * Math.sin(a),
    o.y + o.h / 2 + u * Math.sin(a) + v * Math.cos(a),
  ]
}
function makeStrand(points, style) {
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]),
    pad = style.unit * (style.ribbon ? 1.12 : 0.5)
  const x = Math.min(...xs) - pad,
    y = Math.min(...ys) - pad,
    w = Math.max(...xs) + pad - x,
    h = Math.max(...ys) + pad - y
  return {
    ...item('strand', x, y, w, h),
    ...style,
    x,
    y,
    w,
    h,
    rot: 0,
    points: points.map((p) => [(p[0] - x) / w, (p[1] - y) / h]),
  }
}
function splitBrush(o) {
  const { w, h, stamps } = strandGeometry(o)
  if (doc.things.length + stamps.length - 1 > 1500)
    return toast('Too many icons. Increase spacing or shorten the brush.')
  const items = stamps.map((s) => ({
    ...pic(o.key, ...worldPoint(o, s.x, s.y), w, h, o.rot + s.angle),
    hue: o.hue,
    parts: o.parts ? clone(o.parts) : undefined,
    flipY: o.flipY,
    opacity: o.opacity,
  }))
  change(() => {
    doc.things.splice(doc.things.indexOf(o), 1, ...items)
    sel = items.map((o) => o.id)
  })
  toast('Separated into ' + items.length + ' editable icons. Undo restores the brush.')
}
function brushHandles(o) {
  const geometry = strandGeometry(o),
    { points, mids, trace } = geometry
  const dot = ([x, y], i, mid) =>
    '<circle cx="' +
    x +
    '" cy="' +
    y +
    '" data-anchor="' +
    (mid ? 'mid' : 'node') +
    '" data-index="' +
    i +
    '" r="' +
    (mid ? 4.7 : 6) / scale +
    '" fill="' +
    (mid ? 'white' : '#297ee5') +
    '" stroke="' +
    (mid ? '#297ee5' : 'white') +
    '" stroke-width="' +
    1.7 / scale +
    '" style="cursor:' +
    (mid ? 'copy' : 'move') +
    '"><title>' +
    (mid ? 'Add a point' : 'Drag to reshape · Option-click to remove') +
    '</title></circle>'
  return group(
    'translate(' + o.x + ' ' + o.y + ') rotate(' + o.rot + ' ' + o.w / 2 + ' ' + o.h / 2 + ')',
    path(trace, 'none', '#236bc280', 1.25 / scale) +
      (BrushPathUI.active(o)
        ? BrushPathUI.overlay(o, geometry)
        : BrushPathUI.controls(o, geometry) +
          mids.map((p, i) => dot(p, i, true)).join('') +
          points.map((p, i) => dot(p, i, false)).join('') +
          dnaPins(o, geometry)),
  )
}
function beginStroke(e) {
  if (e.button !== 0 || spaceDown || drag || typeSession) return
  const target = activeBrush(),
    anchor = e.target.dataset.anchor
  if (!anchor && mode !== 'strand') return
  if (!anchor && panel !== 'brushes') return
  if (!anchor && !e.target.closest('#paper')) return
  e.preventDefault()
  e.stopImmediatePropagation()
  const start = pos(e)
  if (anchor && target) {
    if (target.locked) return toast('Unlock this brush first.')
    let i = +e.target.dataset.index
    if (anchor === 'end') {
      strokeGesture = { target, end: i, start }
      stage.setPointerCapture(e.pointerId)
      return
    }
    if (anchor === 'node' && e.altKey) {
      BrushPathUI.commit({ action: 'remove', index: i })
      return
    }
    let style = clone(target)
    if (anchor === 'mid') {
      if (target.points.length >= 64) return toast('This brush has reached 64 points.')
      style = BrushPath.addAnchor(target, i)
      i++
    }
    strokeGesture = {
      target,
      i,
      start,
      style,
      side: anchor === 'handle' ? Number(e.target.dataset.side) : null,
      added: anchor === 'mid',
    }
  } else {
    strokeGesture = { start, points: [start], style: { ...brushDefaults, closed: brushForm === 'ring' } }
  }
  stage.setPointerCapture(e.pointerId)
}
function updateStroke(e) {
  const s = strokeGesture
  if (!s) return
  e.preventDefault()
  e.stopImmediatePropagation()
  const [x, y] = pos(e),
    [a, b] = s.start,
    dx = x - a,
    dy = y - b
  if (s.end != null) return moveDnaEnd(s, x, y)
  if (!s.target && Math.hypot(dx, dy) * scale < 3 && brushForm !== 'pen') return
  if (s.target) {
    try {
      s.preview =
        s.side != null
          ? BrushPath.dragHandle(s.style, s.i, s.side, x, y, !e.altKey)
          : BrushPath.moveAnchor(s.style, s.i, x, y)
      canvas()
    } catch {
      s.preview = null
    }
    return
  }
  if (brushForm === 'ring') {
    const r = e.shiftKey ? Math.sign(dy || 1) * Math.abs(dx) : dy
    s.points = Array.from({ length: 8 }, (_, i) => [
      a + dx / 2 + (Math.cos((i * Math.PI) / 4) * dx) / 2,
      b + r / 2 + (Math.sin((i * Math.PI) / 4) * r) / 2,
    ])
  } else if (brushForm === 'pen') {
    const p = s.points.at(-1)
    if (s.points.length < 64 && Math.hypot(x - p[0], y - p[1]) * scale >= 22) s.points.push([x, y])
    if (s.points.length < 2) return
  } else if (brushForm === 'curve')
    s.points = [
      [a, b],
      [a + dx * 0.5 + dy * 0.2, b + dy * 0.5 - dx * 0.2],
      [x, y],
    ]
  else
    s.points = [
      [a, b],
      [x, y],
    ]
  s.preview = makeStrand(s.points, s.style)
  canvas()
}
function finishStroke(e) {
  const s = strokeGesture
  if (!s) return
  e.stopImmediatePropagation()
  strokeGesture = null
  if (e.type === 'pointercancel') return canvas()
  if (s.end != null) {
    if (s.preview) change(() => (s.target.duplex = s.preview.duplex))
    else canvas()
    return
  }
  if (!s.preview && s.target && !s.added) return canvas()
  if (!s.preview && !s.target) {
    const [x, y] = s.start
    s.points =
      brushForm === 'ring'
        ? Array.from({ length: 8 }, (_, i) => [
            x + 92 * Math.cos((i * Math.PI) / 4),
            y + 92 * Math.sin((i * Math.PI) / 4),
          ])
        : [
            [x - 120, y],
            [x, y - (brushForm === 'curve' ? 50 : 0)],
            [x + 120, y],
          ]
  }
  if (s.target) {
    const value = s.preview || s.style
    try {
      if (value.tangents) BrushPath.validate(value)
      change(() => Object.assign(s.target, value))
    } catch (error) {
      canvas()
      toast(error.message)
    }
  } else inserted(makeStrand(s.points, s.style))
}
stage.addEventListener('pointerdown', beginStroke, true)
stage.addEventListener('pointermove', updateStroke, true)
stage.addEventListener('pointerup', finishStroke, true)
stage.addEventListener('pointercancel', finishStroke, true)
document.addEventListener(
  'keydown',
  (e) => {
    if (e.key === 'Escape' && strokeGesture) {
      e.stopImmediatePropagation()
      strokeGesture = null
      canvas()
    }
  },
  true,
)
