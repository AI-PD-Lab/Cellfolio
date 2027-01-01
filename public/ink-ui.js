// The Brushes panel switches between biological repeats and freehand ink.
// Pointer capture keeps strokes continuous when the hand leaves the page.
const InkUI = (() => {
  const I = InkStudio
  const store = 'cellfolio.ink.presets.v1'
  const f = (v) => Math.round(v * 100) / 100
  const lim = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
  const get = () => (sel.length === 1 && I.shape(one()) && !one().locked ? one() : null)
  let active = 'draw',
    gesture = null,
    drawFrame = 0,
    local = [],
    pendingPreview = 0
  let controls = {
    stabilizer: 'window',
    radius: 2,
    controller: 'auto',
    minimum: 0.36,
    simplify: 1.3,
    speed: 0.7,
  }
  let closed = false,
    eraserRadius = 13,
    selected = 'fineliner',
    prefs = I.spec({ preset: 'fineliner' }),
    color = '#315475',
    opacity = 1
  const cache = new Map()
  try {
    const rows = JSON.parse(localStorage.getItem(store) || '[]')
    if (Array.isArray(rows))
      for (const row of rows.slice(0, 40)) {
        try {
          const spec = I.spec(row)
          if (
            typeof row.name === 'string' &&
            /^#[a-fA-F0-9]{6}$/.test(row.color) &&
            row.opacity >= 0 &&
            row.opacity <= 1
          )
            local.push({ ...spec, name: row.name.slice(0, 48), color: row.color, opacity: +row.opacity })
        } catch {}
      }
  } catch {}
  const visible = () => mode === 'ink' && panel === 'brushes'
  const tabs = (ink) =>
    '<div class="ik-tabs">' +
    btn('brushTool', 'dna', 'Patterns', 'Biological brushes and repeated icons', ink ? '' : 'ik-on') +
    btn('ink', 'pencil', 'Ink', 'Draw editable vector strokes', ink ? 'ik-on' : '') +
    '</div>'
  const glyph = (key, label, icon = '', on = false, title = label) =>
    '<button type="button" class="' +
    (on ? 'ik-on' : '') +
    '" title="' +
    esc(title) +
    '" aria-label="' +
    esc(title) +
    '" data-ik="' +
    key +
    '">' +
    (icon ? ico(icon) : '') +
    esc(label) +
    '</button>'
  const pick = (key, label, options, v) =>
    '<label class="ik-select"><span>' +
    label +
    '</span><select data-ik-prop="' +
    key +
    '" aria-label="' +
    label +
    '">' +
    Object.entries(options)
      .map(
        ([k, l]) =>
          '<option value="' + esc(k) + '" ' + (k === v ? 'selected' : '') + '>' + esc(l) + '</option>',
      )
      .join('') +
    '</select></label>'
  const range = (key, label, value, lo, hi, step = 1) =>
    '<label class="ik-range"><span>' +
    label +
    '</span><input type="range" min="' +
    lo +
    '" max="' +
    hi +
    '" step="' +
    step +
    '" value="' +
    f(value) +
    '" data-ik-prop="' +
    key +
    '" aria-label="' +
    label +
    '"><input type="number" step="' +
    step +
    '" min="' +
    lo +
    '" max="' +
    hi +
    '" data-ik-number="' +
    key +
    '" value="' +
    f(value) +
    '" aria-label="' +
    label +
    ' value"></label>'
  const detail = (name, body, open) =>
    '<details data-ik-section="' +
    name +
    '" ' +
    (open ? 'open' : '') +
    '><summary>' +
    ico('chevron-right') +
    name +
    '</summary>' +
    body +
    '</details>'
  const sample = (p, wide = false) => {
    const key = JSON.stringify([p.nib, p.width, p.profile, p.reverse, p.smooth, wide])
    if (cache.has(key)) return cache.get(key)
    const w = wide ? 240 : 149
    const width = lim((wide ? 1.1 : 0.7) * p.width, 3, wide ? 26 : 18)
    const wave = Array.from({ length: 31 }, (_, i) => [
      14 + (i * (w - 28)) / 30,
      24 + Math.cos(i * 0.26) * 10,
    ])
    let html = ''
    try {
      const o = I.draw({ ...p, width, points: wave, simplify: 0.35, id: 'thumb' })
      const v = [Math.min(-1, o.x - 3), Math.min(0, o.y - 3), Math.max(w, o.w + 9), Math.max(48, o.h + 7)]
      html =
        '<svg aria-hidden="true" viewBox="' +
        v.join(' ') +
        '"><path fill="currentColor" fill-rule="evenodd" d="' +
        o.d +
        '"/></svg>'
    } catch {
      html = '<span class="ik-alt">Preview unavailable</span>'
    }
    if (cache.size > 240) cache.clear()
    cache.set(key, html)
    return html
  }
  function showPreset(id, p, label) {
    return (
      '<button type="button" data-ik="preset:' +
      id +
      '" class="ik-swatch ' +
      (id === selected ? 'ik-on' : '') +
      '" aria-pressed="' +
      (id === selected) +
      '" title="' +
      esc(label) +
      '">' +
      sample(p) +
      '<span>' +
      esc(label) +
      '</span></button>'
    )
  }
  function panelBody(el) {
    const from = get(),
      editing = active === 'width' && from
    if (editing) {
      prefs = I.current(from)
      color = from.color || color
      opacity = from.opacity ?? 1
    }
    const open = Object.fromEntries(
      [...el.querySelectorAll('details[data-ik-section]')].map((e) => [e.dataset.ikSection, e.open]),
    )
    const top = el.classList.contains('ik-panel') ? el.scrollTop : 0
    const v = prefs.nib
    const saved = local.map((p, i) => showPreset('local' + i, p, p.name)).join('')
    const family = (title, body) =>
      '<div class="ik-family">' + title + '</div><div class="ik-tiles">' + body + '</div>'
    const gallery = Object.keys(I.presets)
      .map((k) => showPreset(k, I.preset(k), I.presets[k][0]))
      .join('')
    const target =
      active === 'width'
        ? editing
          ? '<div class="ik-target">' +
            ico('spline') +
            '<b>' +
            esc(from.layerName || 'Vector stroke') +
            '</b>' +
            prefs.profile.length +
            ' handles</div>' +
            '<div class="ik-buttons">' +
            glyph('nodes', 'Spine', 'spline') +
            glyph('graph', 'Pressure', 'chart-spline') +
            '</div>'
          : '<p class="sub">Click an ink stroke to edit its width. Or apply a brush to a selected curve.</p>'
        : ''
    const help =
      active === 'width'
        ? 'Drag a side handle to adjust width. Shift-drag for one side only. Click the centerline to add a handle, drag the center to move it or Option-click to remove it.'
        : active === 'erase'
          ? 'Drag across the centerline of an unlocked ink stroke. The remaining pieces stay editable.'
          : 'Drag on the figure. Hold Shift for a straight line. Start with Option near an endpoint to continue the selected stroke.'
    const tune = detail(
      'Brush settings',
      pick('kind', 'Tip', I.tips, v.kind) +
        (['rake', 'dry', 'sketch'].includes(v.kind) ? range('count', 'Strands', v.count, 2, 16) : '') +
        (['italic', 'hatch', 'thread'].includes(v.kind)
          ? range('angle', 'Angle', v.angle, -180, 180)
          : '') +
        (!['round', 'flat', 'dots'].includes(v.kind)
          ? range('aspect', 'Thickness', v.aspect, 0.02, 1, 0.01)
          : '') +
        (['dots', 'beads', 'broken', 'wave', 'ribbon', 'zigzag', 'thread', 'hatch', 'teeth'].includes(
          v.kind,
        )
          ? range('spacing', 'Interval', v.spacing, 0.1, 10, 0.05)
          : '') +
        range('offset', 'Offset', v.offset, -1, 1, 0.01) +
        (!['dots', 'teeth', 'hatch', 'thread'].includes(v.kind)
          ? range('jitter', 'Texture', v.jitter, 0, 1, 0.01)
          : '') +
        pick(
          'profile',
          'Profile',
          {
            custom: 'Custom',
            ...Object.fromEntries(
              Object.keys(PathStudio.profiles).map((k) => [k, PathStudio.profileName(k)]),
            ),
          },
          Object.keys(PathStudio.profiles).find(
            (k) => JSON.stringify(PathStudio.profiles[k]) === JSON.stringify(prefs.profile),
          ) || 'custom',
        ) +
        '<label class="ik-check"><input type="checkbox" data-ik-prop="reverse" ' +
        (prefs.reverse ? 'checked' : '') +
        '>Reverse width profile</label>',
      open['Brush settings'],
    )
    const pencil = detail(
      'Pencil controls',
      pick('controller', 'Width', I.inputNames, controls.controller) +
        (controls.controller !== 'uniform'
          ? range('minimum', 'Minimum', controls.minimum, 0, 1, 0.01)
          : '') +
        (['auto', 'velocity'].includes(controls.controller)
          ? range('speed', 'Response', controls.speed, 0.05, 4, 0.05)
          : '') +
        pick('stabilizer', 'Stabilizer', I.stabilizers, controls.stabilizer) +
        (controls.stabilizer === 'none'
          ? ''
          : range(
              'radius',
              controls.stabilizer === 'window' ? 'Window' : 'Rope px',
              controls.radius,
              0,
              controls.stabilizer === 'window' ? 24 : 100,
            )) +
        range('simplify', 'Smooth', controls.simplify, 0, 14, 0.1) +
        '<label class="ik-check"><input type="checkbox" data-ik-prop="closed" ' +
        (closed ? 'checked' : '') +
        '>Close each stroke</label>',
      open['Pencil controls'],
    )
    const tools =
      '<div class="ik-buttons ik-mode">' +
      glyph('draw', 'Draw', 'pencil', active === 'draw') +
      glyph('width', 'Width', 'move-vertical', active === 'width') +
      glyph('erase', 'Erase', 'eraser', active === 'erase') +
      '</div>'
    const apply =
      current().length && current().every((o) => !o.locked && PathStudio.shape(o)) && !editing
        ? '<div class="ik-buttons">' +
          glyph('apply', get() ? 'Apply to stroke' : 'Apply to selection', 'paintbrush') +
          '</div>'
        : ''
    el.className = 'scroll ik-panel'
    el.innerHTML =
      tabs(true) +
      tools +
      target +
      (active === 'width' ? '' : SymmetryUI.controls()) +
      (active === 'erase'
        ? range('erase', 'Radius px', eraserRadius, 1, 160)
        : '<div class="ik-sample"><input type="color" aria-label="Ink color" data-ik-prop="color" value="' +
          color +
          '"><div id="ikSample" style="color:' +
          color +
          ';opacity:' +
          opacity +
          '">' +
          sample(prefs, true) +
          '</div>' +
          glyph('save', '', 'bookmark-plus', false, 'Save brush preset') +
          '</div>' +
          '<div id="ikSave" hidden><input id="ikName" maxlength="48" placeholder="Brush name" aria-label="Brush name">' +
          glyph('saveNow', 'Save') +
          '</div>' +
          range('width', 'Width', prefs.width, 0.1, Math.max(120, Math.ceil(prefs.width)), 0.1) +
          range('opacity', 'Opacity', opacity * 100, 0, 100) +
          apply +
          tune +
          (active === 'draw' ? pencil : '')) +
      '<p class="ik-help">' +
      help +
      '</p>' +
      (active === 'erase'
        ? ''
        : (saved
            ? family('Saved' + (selected.startsWith('local') ? glyph('forget', 'Remove') : ''), saved)
            : '') + family('Brushes', gallery)) +
      '<div class="ik-buttons ik-done">' +
      glyph('exit', 'Done', 'check') +
      '</div>'
    icons()
    el.scrollTop = top
    el.onclick = click
    el.oninput = (e) => update(e, false)
    el.onchange = (e) => update(e, true)
    const name = el.querySelector('#ikName')
    if (name)
      name.onkeydown = (e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          saveNow()
        }
      }
  }
  function saveNow() {
    const name = $('#ikName').value.trim()
    if (!name) return $('#ikName').focus()
    const next = local.filter((v) => v.name !== name)
    if (next.length >= 40) return toast('Remove a saved preset before adding another.')
    next.unshift({ ...clone(prefs), name, color, opacity })
    if (saveLocal(next)) {
      selected = 'local0'
      brushPanel()
    }
  }
  function saveLocal(list) {
    try {
      localStorage.setItem(store, JSON.stringify(list))
      local = list
      return true
    } catch {
      toast('Unable to save this brush on this device.')
      return false
    }
  }
  function open(which = 'draw') {
    active = which
    mode = 'ink'
    gesture = null
    if (active === 'width' && get() && !selected.startsWith('local')) selected = ''
    openPanel('brushes')
    toolbar()
  }
  function run(a, ids = sel, selectResult = true) {
    try {
      cancelAnimationFrame(pendingPreview)
      const result = engine.author.edit(doc, [{ op: 'ink', ids, options: a }])
      if (a.action === 'erase' && JSON.stringify(doc.things) === JSON.stringify(result.doc.things)) {
        canvas()
        return false
      }
      change(() => {
        doc = result.doc
        sel = selectResult ? result.selection : []
      })
      return true
    } catch (e) {
      toast(e.message)
      canvas()
      return false
    }
  }
  function applyStyle() {
    const ok = run({ ...prefs, color, opacity, action: 'apply' })
    if (ok && sel.length === 1) open('width')
    return ok
  }
  function click(e) {
    const key = e.target.closest('[data-ik]')?.dataset.ik
    if (!key) return
    if (key === 'exit') return exit()
    if (key === 'draw' || key === 'width' || key === 'erase') return open(key)
    if (key === 'save') {
      $('#ikSave').hidden = !$('#ikSave').hidden
      $('#ikName').focus()
      return
    }
    if (key === 'saveNow') return saveNow()
    if (key === 'forget') {
      if (saveLocal(local.filter((_, i) => selected !== 'local' + i))) {
        selected = ''
        brushPanel()
      }
      return
    }
    if (key === 'apply') return applyStyle()
    if (key === 'nodes') return acts.nodes()
    if (key === 'graph') return acts.pressure()
    if (key.startsWith('preset:')) {
      selected = key.slice(7)
      const saved = selected.startsWith('local'),
        p = saved ? local[+selected.slice(5)] : I.preset(selected)
      prefs = I.spec(p)
      if (saved) color = p.color
      opacity = p.opacity ?? 1
      if (active === 'width' && get()) return applyStyle()
      brushPanel()
    }
  }
  function update(e, commit) {
    const el = e.target,
      k = el.dataset.ikProp || el.dataset.ikNumber
    if (!k || (el.type === 'number' && (!el.value || !el.validity.valid))) return
    const u =
      el.type === 'checkbox'
        ? el.checked
        : el.type === 'range' || el.type === 'number'
          ? +el.value
          : el.value
    if (k === 'erase') eraserRadius = u
    else if (k === 'color') color = u
    else if (k === 'opacity') opacity = u / 100
    else if (k === 'width' || k === 'reverse') prefs[k] = u
    else if (k === 'closed') closed = u
    else if (k === 'profile') {
      if (u !== 'custom') {
        prefs.profile = clone(PathStudio.profiles[u])
        prefs.smooth = !PathStudio.linearProfile(u)
      }
    } else if (Object.hasOwn(controls, k)) {
      controls[k] = u
      if (k === 'stabilizer') controls.radius = u === 'rope' ? 12 : 2
    } else prefs.nib[k] = u
    selected = ''
    for (const partner of document.querySelectorAll(
      '#list [data-ik-number="' + k + '"],#list input[type=range][data-ik-prop="' + k + '"]',
    ))
      if (partner !== el) partner.value = u
    if (commit) {
      cancelAnimationFrame(pendingPreview)
      if (active === 'width' && get()) applyStyle()
      else brushPanel()
      return
    }
    cancelAnimationFrame(pendingPreview)
    pendingPreview = requestAnimationFrame(() => {
      const svg = $('#ikSample')
      if (svg) {
        svg.style.color = color
        svg.style.opacity = opacity
        svg.innerHTML = sample(prefs, true)
      }
      if (visible() && active === 'width' && get()) previewStyle(get(), prefs)
    })
  }
  function exit() {
    gesture = null
    mode = 'select'
    paint()
    toolbar()
  }

  function handles(o) {
    const p = I.spine(o),
      info = I.inspect(o)
    const shape = PathStudio.paths(p)[0]
    const k = 1 / scale
    let html =
      '<path d="' +
      esc(p.pathData) +
      '" stroke="white" opacity=".8" stroke-width="' +
      2.5 * k +
      '" fill="none" pointer-events="none"/>' +
      '<path d="' +
      esc(shape.pathData) +
      '" data-ik-path="1" stroke="transparent" stroke-width="' +
      14 * k +
      '" fill="none" style="cursor:copy"/>' +
      '<path d="' +
      esc(p.pathData) +
      '" stroke="#5737cd" stroke-width="' +
      1.25 * k +
      '" stroke-dasharray="' +
      4 * k +
      ' ' +
      3 * k +
      '" fill="none" pointer-events="none"/>'
    for (const {
      index,
      left,
      right,
      point: [x, y],
      normal: [nx, ny],
    } of info.handles) {
      const margin = 6 * k
      const ax = x + nx * (margin + left),
        ay = y + ny * (margin + left),
        bx = x - nx * (margin + right),
        by = y - ny * (margin + right)
      const dot = (u, v, c, r, kind, side = '') =>
        '<circle cx="' +
        u +
        '" cy="' +
        v +
        '" r="' +
        r * k +
        '" fill="' +
        c +
        '" stroke="' +
        (kind === 'dot' ? 'white' : '#6846dc') +
        '" stroke-width="' +
        k * 1.35 +
        '" data-ik-side="' +
        side +
        '" data-ik-' +
        kind +
        '="' +
        index +
        '" style="cursor:' +
        (kind === 'dot' ? 'move' : 'crosshair') +
        '"/>'
      html +=
        '<path d="M' +
        ax +
        ' ' +
        ay +
        'L' +
        bx +
        ' ' +
        by +
        '" pointer-events="none" stroke="#6846dc" stroke-width="' +
        k * 1.4 +
        '"/>' +
        dot(ax, ay, 'white', 4.2, 'width', 'left') +
        dot(bx, by, 'white', 4.2, 'width', 'right') +
        dot(x, y, '#6846dc', 3.4, 'dot')
    }
    return html
  }
  function overlay() {
    if (active !== 'width' || !get()) return ''
    try {
      return '<g id="ikHandles">' + handles(get()) + '</g>'
    } catch {
      return ''
    }
  }
  function preview(html, o = null) {
    $('#ikLive')?.remove()
    if (o) {
      const el = $('#paper').querySelector('[data-id="' + CSS.escape(o.id) + '"]')
      if (el) el.style.visibility = 'hidden'
      if ($('#ikHandles')) $('#ikHandles').style.visibility = 'hidden'
    }
    $('#paper>svg')?.insertAdjacentHTML(
      'beforeend',
      '<g id="ikLive" pointer-events="none">' + (o ? html : SymmetryUI.preview(html)) + '</g>',
    )
  }
  function previewStyle(o, v) {
    try {
      const changed = I.modify(o, { ...v, action: 'apply', color, opacity })
      preview(svgThing(changed, false) + handles(changed), o)
    } catch {}
  }
  function tAt(o, [x, y]) {
    const p = PathStudio.paths(I.spine(o))[0],
      s = PathStudio.scope()
    const offset = p.getNearestLocation(new s.Point(x, y)).offset / p.length
    return I.current(o).reverse ? 1 - offset : offset
  }
  function beginWidth(e, point) {
    const o = get(),
      data = e.target.dataset
    const index = data.ikDot ?? data.ikWidth
    if (index != null && o) {
      const settings = I.current(o)
      if (e.altKey) return run({ action: 'width', index: +index, value: null })
      if (data.ikDot != null && (+index === 0 || +index === settings.profile.length - 1)) return
      gesture = {
        kind: data.ikDot != null ? 'slide' : 'resize',
        index: +index,
        target: o,
        settings,
        at: I.inspect(o).handles[+index],
        side: data.ikSide,
        separate: e.shiftKey,
        start: point,
      }
    } else if (data.ikPath && o) {
      const t = tAt(o, point)
      if (t > 0 && t < 1) return run({ action: 'width', at: t })
    } else {
      const id = e.target.closest('[data-id]')?.dataset.id
      const next = doc.things.find((v) => v.id === id)
      if (next && !I.shape(next) && !PathStudio.shape(next)) return toast('Select a curve or ink stroke.')
      setSelection(next ? [id] : [])
    }
  }
  function nearEnd(o, [x, y]) {
    if (!o) return null
    const path = I.spine(o)
    if (path.closed || PathStudio.paths(path).length !== 1) return null
    const d = (p) => Math.hypot(p.x - x, p.y - y) * scale
    const a = d(path.firstSegment.point),
      b = d(path.lastSegment.point)
    return Math.min(a, b) < 18 ? a < b : null
  }
  function begin(e) {
    if (
      !visible() ||
      e.button !== 0 ||
      spaceDown ||
      drag ||
      typeSession ||
      gesture ||
      !e.target.closest('#paper')
    )
      return
    e.preventDefault()
    e.stopImmediatePropagation()
    const point = pos(e)
    cancelAnimationFrame(pendingPreview)
    if (active === 'width') beginWidth(e, point)
    else {
      const start = e.altKey && active === 'draw' ? nearEnd(get(), point) : null
      gesture = {
        kind: start == null ? active : 'extend',
        points: [],
        time: e.timeStamp,
        start,
        origin: point,
        target: start == null ? null : get(),
      }
      collect(gesture, e)
    }
    if (gesture) {
      gesture.pointerId = e.pointerId
      stage.setPointerCapture(e.pointerId)
    }
  }
  function collect(g, e) {
    const [x, y] = pos(e),
      l = g.points,
      prev = l.at(-1),
      d = prev && Math.hypot(prev[0] - x, prev[1] - y) * scale
    if (prev && d < (g.kind === 'erase' ? 1.5 : 0.65)) return
    const next = [
      x,
      y,
      e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : null,
      Math.max(prev?.[3] || 0, e.timeStamp - g.time),
    ]
    const limit = g.kind === 'erase' ? 2048 : 8192
    if (l.length >= limit) g.points = l.filter((_, i) => !(i % 2))
    g.points.push(next)
  }
  function drawOptions(g) {
    let points = g.points
    if (g.straight && points.length > 1) points = [points[0], points.at(-1)]
    if (g.kind === 'extend')
      return {
        action: 'extend',
        points,
        start: g.start,
        stabilizer: controls.stabilizer,
        radius: controls.radius,
        simplify: controls.simplify,
      }
    const label = selected.startsWith('local') ? local[+selected.slice(5)]?.name : I.presets[selected]?.[0]
    return {
      ...prefs,
      ...controls,
      action: 'draw',
      ...SymmetryUI.parameters(),
      points,
      color,
      opacity,
      layerName: label || I.tips[prefs.nib.kind] + ' stroke',
      closed,
    }
  }
  function motion(g, e) {
    if (g.points) {
      for (const sample of e.getCoalescedEvents?.() || []) collect(g, sample)
      collect(g, e)
      g.straight = e.shiftKey
    } else {
      const [x, y] = pos(e)
      const { index, settings } = g
      if (!g.change && Math.hypot(x - g.start[0], y - g.start[1]) * scale < 1) return
      const a = { action: 'width', index }
      if (g.kind === 'resize') {
        Object.assign(
          a,
          StrokeProfile.drag(settings, g.at, g.side, [x, y], 6 / scale, g.separate || e.shiftKey),
        )
      } else {
        const lo = settings.profile[index - 1][0],
          hi = settings.profile[index + 1][0]
        if (hi - lo < 0.00002) return
        a.at = lim(tAt(g.target, [x, y]), lo + 0.00001, hi - 0.00001)
      }
      g.change = a
    }
  }
  function live(g) {
    if (!visible() || g !== gesture) return
    if (!g.points) {
      if (g.change) previewStyle(g.target, I.widthEdit(clone(g.settings), g.change))
      return
    }
    const erase = g.kind === 'erase'
    if (!erase && g.points.length > 1) {
      try {
        const a = drawOptions(g)
        const stroke = g.target ? I.modify(g.target, a) : I.draw({ ...a, id: 'ikGesture' })
        return preview(svgThing(stroke, false), g.target)
      } catch {}
    }
    const d = g.points.map(([x, y]) => x + ' ' + y).join('L')
    preview(
      '<path fill="none" stroke="' +
        (erase ? '#ed607d' : color) +
        '" stroke-width="' +
        (erase ? 2 * eraserRadius : prefs.width) +
        '" stroke-linecap="round" stroke-linejoin="round" opacity="' +
        (erase ? 0.37 : opacity) +
        '" d="M' +
        d +
        '"/>',
    )
  }
  function move(e) {
    const g = gesture
    if (!g || g.pointerId !== e.pointerId) return
    e.preventDefault()
    e.stopImmediatePropagation()
    motion(g, e)
    if (!drawFrame)
      drawFrame = requestAnimationFrame(() => {
        drawFrame = 0
        live(g)
      })
  }
  function erase(g) {
    const a = {
      action: 'erase',
      ...SymmetryUI.parameters(),
      points: g.points.map((p) => p.slice(0, 2)),
      radius: eraserRadius,
    }
    const strokes = LayerPanel.contents(doc.things).filter((o) => I.shape(o) && !o.hidden && !o.locked)
    if (!strokes.length) return canvas()
    try {
      const ids = strokes.filter((o) => PathStudio.paths(I.spine(o)).length === 1).map((o) => o.id)
      if (!ids.length) return canvas()
      run(a, ids, false)
    } catch (e) {
      toast(e.message)
      canvas()
    }
  }
  function finishGesture(e) {
    const g = gesture
    if (!g || g.pointerId !== e.pointerId) return
    gesture = null
    e.stopImmediatePropagation()
    if (e.type === 'pointercancel' || !visible() || (g.target && get() !== g.target)) return canvas()
    motion(g, e)
    if (g.kind === 'erase') return erase(g)
    if (g.points) return g.points.length < 2 ? canvas() : run(drawOptions(g), g.target ? sel : [])
    return g.change ? run(g.change) : canvas()
  }
  stage.addEventListener('pointerdown', begin, true)
  stage.addEventListener('pointermove', move, true)
  stage.addEventListener('pointerup', finishGesture, true)
  stage.addEventListener('pointercancel', finishGesture, true)
  document.addEventListener(
    'keydown',
    (e) => {
      if (!visible() || dialog.open || e.target.closest?.('input,textarea,select,[contenteditable=true]'))
        return
      if (e.key === 'Escape') {
        e.stopImmediatePropagation()
        if (gesture) {
          gesture = null
          canvas()
        } else exit()
      } else if (['[', ']'].includes(e.key) && !gesture && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault()
        e.stopImmediatePropagation()
        const delta = e.key === '[' ? -1 : 1
        if (active === 'erase') eraserRadius = lim(eraserRadius + delta, 1, 160)
        else prefs.width = lim(f(prefs.width + delta), 0.1, 1000)
        if (active === 'width' && get()) applyStyle()
        else brushPanel()
      }
    },
    true,
  )
  return { visible, open, tabs, panelBody, overlay, drawing: () => active !== 'width' }
})()
acts.ink = () => InkUI.open()
acts.inkWidth = () => InkUI.open('width')
acts.inkErase = () => InkUI.open('erase')
