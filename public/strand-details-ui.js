// Edit visual ranges in a working copy. A pick on the diagram and a pick on
// the strip use the same positions, even on a ring or a reversed layout.
function openStrandStudio(target = activeBrush()) {
  if (!target?.duplex || target.locked) return toast('Select an unlocked DNA drawing.')
  const D = StrandDetails,
    L = LabUI
  const { button: b, field: f, both, section, help, unfold, toggle } = L
  let o = clone(target),
    pick = { strand: o.duplex.single ? 'A' : 'both', first: 1, last: o.duplex.sites }
  const undo = [],
    redo = []
  let height = 100,
    drag = null,
    mode = 'brush',
    guides = true,
    box,
    items,
    coalesce = '',
    stamp = 0
  const ui = L.show({
    name: 'Strand studio',
    icon: 'dna',
    cls: 'ds-studio',
    left: '<div class="lab-scroll lab-pad" id="dsDrawing"></div>',
    center: `<div id="dsTop" class="lab-row"><strong id="dsName"></strong><div class="spacer"></div>${b('all', null, 'Select all')}${b('guides', 'scan', 'Guides', '', 'is-on')}</div>
    <div id="dsCanvas" tabindex="0" aria-label="Strand drawing. Drag to select. Shift and an arrow key extend the range."></div>
    <section id="dsBottom">
     <div class="lab-row"><strong id="dsCount"></strong><div class="spacer"></div><span id="dsSource"></span></div>
     <div id="dsGrid" tabindex="0" role="group" aria-label="Drawing positions"></div>
     ${help('Drag across positions here or on the drawing. Shift-click to extend. Numbers follow the path from its start.')}
    </section>`,
    right: '<div class="lab-scroll lab-pad" id="dsDetail"></div>',
    toolbar:
      b('undo', 'undo-2', '', 'Undo') +
      b('redo', 'redo-2', '', 'Redo') +
      '<span class="lab-divider"></span>' +
      toggle(
        'view:',
        [
          ['brush', 'Drawing'],
          ['focus', 'Selection'],
          ['page', 'In figure'],
        ],
        mode,
      ),
    bottom: b('fit', 'frame', 'Fit box', 'Expand the selection box to include the visible drawing'),
    accept: 'Apply drawing',
  })
  const { query: q, all } = ui
  const preview = q('#dsCanvas'),
    grid = q('#dsGrid')
  const num = (key, label, value, min, max, step = 1) => f(key, label, value, 'number', { min, max, step })
  const select = (key, label, value, choices) => f(key, label, value, 'select', { choices })
  const range = () => ({
    strand: pick.strand,
    from: Math.min(pick.first, pick.last),
    to: Math.max(pick.first, pick.last),
  })
  const draft = () => ({ ...doc, things: doc.things.map((v) => (v === target ? o : v)) })
  const snap = () => ({ o, pick: { ...pick } })
  const restore = (state) => {
    o = state.o
    pick = state.pick
    coalesce = ''
  }
  const history = (back) => {
    const from = back ? undo : redo,
      to = back ? redo : undo
    if (!from.length) return
    to.push(snap())
    restore(from.pop())
    render()
  }
  ui.dirty = () => undo.length > 0
  function constrain() {
    const n = o.duplex.sites
    if (o.duplex.single) pick.strand = 'A'
    for (const k of ['first', 'last']) pick[k] = Math.max(1, Math.min(n, pick[k]))
  }
  function edit(fn, key = '', live = false) {
    const old = snap()
    try {
      const next = fn()
      if (JSON.stringify(o) !== JSON.stringify(next)) {
        const now = performance.now()
        if (!key || key !== coalesce || now - stamp > 700) undo.push(old)
        if (undo.length > 80) undo.shift()
        stamp = now
        coalesce = key
        redo.length = 0
        o = next
        constrain()
      }
      if (live) {
        scene()
        strip()
        status()
      } else render()
    } catch (error) {
      restore(old)
      render()
      ui.check(error)
    }
  }
  function whole(values, key = '', live = false) {
    edit(
      () => ({
        ...o,
        duplex: engine.duplexData({ ...D.resize(o.duplex, values.sites ?? o.duplex.sites), ...values }),
      }),
      key,
      live,
    )
  }
  function detail(op, key = '', live = false) {
    const r = range()
    edit(
      () => ({ ...o, duplex: engine.duplexData(D.revise(o.duplex, { ...op, ...r })) }),
      key && key + JSON.stringify(r),
      live,
    )
  }
  function selectAll() {
    pick.first = 1
    pick.last = o.duplex.sites
    selectRange()
  }
  function drawing() {
    const d = o.duplex,
      n = d.sites
    const check = (key, label) => f('main.' + key, label, d[key], 'check')
    const c = (k, name) => f('main.' + k, name, d[k], 'color')
    const row = (s) =>
      '<div class="ds-ends"><strong>' +
      ['A', 'B'][s] +
      '</strong>' +
      [0, 1]
        .map((j) => {
          const k = s * 2 + j
          return num('end.' + k, j ? 'End' : 'Start', d.ends[k], 0, n - 1 - d.ends[k ^ 1])
        })
        .join('') +
      '</div>'
    unfold(
      q('#dsDrawing'),
      '<h3>Whole drawing</h3>' +
        select(
          'main.look',
          'Brush',
          d.look,
          duplexLooks.filter((v) => v[0] !== 'single'),
        ) +
        both(
          d.sequence
            ? f('main.sites', 'Positions', d.sites, 'number', { disabled: true })
            : num('main.sites', 'Positions', d.sites, 3, 180),
          num('unit', 'Size (px)', +o.unit.toFixed(2), 1, 1000, 'any'),
        ) +
        (d.look === 'twist'
          ? both(
              num(
                'main.turns',
                'Turns',
                +(d.turns ?? Math.max(1, Math.round(n / 10))).toFixed(4),
                0.0001,
                40,
                'any',
              ),
              num('phase', 'Phase (°)', +((d.phase || 0) * 360).toFixed(2), 0, 360, 'any'),
            )
          : '') +
        f('main.weight', 'Stroke weight', d.weight, 'range', { min: 1, max: 6, step: 0.25 }) +
        check('single', 'Single strand') +
        (!o.closed ? check('labels', 'Label the ends') : '') +
        section(
          'Strand lengths',
          o.closed
            ? help('Open the ring in Edit brush to trim the ends.')
            : row(0) +
                (d.single ? '' : row(1)) +
                b('flush', 'align-horizontal-justify-center', 'Restore full lengths', '', 'ds-wide'),
          true,
        ) +
        section(
          'Drawing colors',
          c('first', 'Strand A') +
            (d.single ? '' : c('second', 'Strand B')) +
            check('colors', 'Color by base') +
            (d.colors
              ? '<div class="ds-palette">' +
                Array.from('ATCG', (v, i) => f('palette.' + i, v, d.bases[i], 'color')).join('') +
                '</div>'
              : ''),
          true,
        ) +
        help(
          'The brush and colors apply wherever the selected positions have no local style. Use Edit brush on the canvas to change the path or letters.',
        ),
    )
  }
  function chosen() {
    const d = o.duplex,
      rows = D.expand(d),
      addr = D.selection(d.sites, range())
    return addr.rows.flatMap((s) => rows[s].slice(addr.start, addr.end))
  }
  function detailPanel() {
    const d = o.duplex,
      { from, to, strand } = range(),
      values = chosen()
    const mixed = (k) => values.some((v) => v[k] !== values[0][k])
    const single = (k) => (mixed(k) ? undefined : values[0][k])
    const badge = (k) => (mixed(k) ? ' · mixed' : '')
    const disabled = (k) => (values.some((v) => v[k] != null) ? '' : 'disabled')
    const label = (k) =>
      ({
        color: 'Symbol',
        rail: 'Backbone',
        ink: 'Letter',
        width: 'Symbol width',
        span: 'Symbol length',
        weight: 'Line weight',
        lift: 'Distance added',
      })[k]
    const reset = (k) =>
      b(
        'inherit:' + k,
        'rotate-ccw',
        '',
        'Use default ' + label(k).toLowerCase(),
        'ds-default',
        disabled(k),
      )
    const paint = (k) => {
      const fallback = k === 'ink' ? '#ffffff' : strand === 'B' ? d.second : d.first
      return (
        '<div class="ds-paint">' +
        f('style.' + k, label(k) + badge(k), single(k) || fallback, 'color', {
          className: single(k) ? '' : 'ds-auto',
        }) +
        reset(k) +
        '</div>'
      )
    }
    const amount = (k) => {
      const [lo, hi] = D.ranges[k]
      return (
        '<div class="ds-percent">' +
        f(
          'factor.' + k,
          label(k) + ' (%)' + badge(k),
          Math.round((single(k) ?? (k === 'lift' ? 0 : 1)) * 100),
          'range',
          { min: lo * 100, max: hi * 100, step: 1 },
        ) +
        reset(k) +
        '</div>'
      )
    }
    const svg = (mark) => {
      if (mark === 'letter')
        return '<text x="12" y="18" font-size="17" font-weight="700" fill="currentColor" text-anchor="middle">A</text>'
      if (mark === 'none')
        return '<path d="M3 9H21" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>'
      return (
        D.symbol(mark, 12, 3, -1, 13, 18, 'currentColor', (v) => +v.toFixed(3)) ||
        '<rect x="' +
          (mark === 'rung' ? 10 : 5) +
          '" width="' +
          (mark === 'rung' ? 4 : 14) +
          '" y="3" height="18" rx="1" fill="currentColor"/>'
      )
    }
    const shape = (key, title) =>
      `<button type="button" aria-label="${title}" title="${title}" data-cmd="mark:${key}" aria-pressed="${single('mark') === key}" class="${single('mark') === key ? 'is-on' : ''}"><svg width="26" height="26" viewBox="0 0 24 24">${svg(key)}</svg><span>${key === 'none' ? 'Line' : title}</span></button>`
    const visible = single('showRail')
    const summary = values.some((v) => Object.keys(v).length)
    unfold(
      q('#dsDetail'),
      '<div class="lab-row"><h3>Selected positions</h3><div class="spacer"></div>' +
        b('reset', 'rotate-ccw', 'Reset', 'Reset this range', '', '' + (summary ? '' : 'disabled')) +
        '</div>' +
        (d.single
          ? ''
          : toggle(
              'row:',
              [
                ['A', 'A'],
                ['B', 'B'],
                ['both', 'Both strands'],
              ],
              strand,
            )) +
        both(num('range.first', 'From', from, 1, d.sites), num('range.last', 'To', to, 1, d.sites)) +
        '<div class="lab-row ds-symbols"><h4>Symbol' +
        badge('mark') +
        '</h4><div class="spacer"></div>' +
        b(
          'inherit:mark',
          null,
          'From brush',
          'Restore the symbol used on this drawing',
          disabled('mark') ? 'is-on' : '',
        ) +
        '</div>' +
        '<div class="ds-marks">' +
        Object.entries(D.marks)
          .map(([k, v]) => shape(k, v))
          .join('') +
        '</div>' +
        section('Color', paint('color') + paint('rail') + paint('ink'), true) +
        section(
          'Separation',
          amount('lift') +
            f('height', 'Arch height (%)', height, 'range', { min: 5, max: 200, step: 5 }) +
            b('arch', 'spline', 'Shape an arch', '', 'ds-wide') +
            help(
              'An arch raises the middle of the range. Distance added moves the whole range outward. Both use the original distance from the centerline.',
            ),
          true,
        ) +
        section(
          'Size and visibility',
          amount('width') +
            amount('span') +
            amount('weight') +
            select(
              'style.showRail',
              'Backbone' + badge('showRail'),
              mixed('showRail') ? 'mixed' : visible == null ? 'auto' : String(visible),
              [
                ...(mixed('showRail') ? [['mixed', 'Mixed']] : []),
                ['auto', 'From brush'],
                ['true', 'Show'],
                ['false', 'Hide'],
              ],
            ),
          true,
        ),
    )
  }

  function tone(i, s) {
    return i >= items.spans[s][0] && i < items.spans[s][1]
  }
  const picked = (s, i) =>
    i >= Math.min(pick.first, pick.last) - 1 &&
    i < Math.max(pick.first, pick.last) &&
    (pick.strand === 'both' || pick.strand === (s ? 'B' : 'A'))
  function strip() {
    const d = o.duplex,
      n = d.sites,
      scroll = grid.scrollLeft
    const c = Math.max(26, Math.min(42, Math.floor((grid.clientWidth - 46) / n)))
    let html = ''
    for (let s = 0; s < (d.single ? 1 : 2); s++) {
      const strand = s ? 'B' : 'A'
      html += `<span class="ds-sign" data-head="${strand}" style="color:${s ? d.second : d.first}">${strand}</span>`
      for (let i = 0; i < n; i++) {
        const item = items.details?.[s][i] || {}
        const custom = Object.keys(item).length > 0
        const color = item.color || item.rail || (s ? d.second : d.first)
        const view = tone(i, s)
        const title =
          'Strand ' +
          strand +
          ' · ' +
          (i + 1) +
          (view ? '' : ' · trimmed') +
          (custom ? ' · local style' : '')
        html += `<span role="button" class="ds-position${view ? '' : ' ds-trim'}" aria-pressed="${picked(s, i)}" data-side="${strand}" data-pos="${i + 1}" title="${title}" aria-label="${title}" style="--ink:${color}">${i + 1}${custom ? '<i></i>' : ''}</span>`
      }
    }
    grid.style.gridTemplateColumns = '34px repeat(' + n + ',' + c + 'px)'
    grid.innerHTML = html
    grid.scrollLeft = scroll
  }
  function highlight() {
    for (const el of grid.querySelectorAll('[data-pos]'))
      el.setAttribute(
        'aria-pressed',
        String(picked(el.dataset.side === 'B' ? 1 : 0, Number(el.dataset.pos) - 1)),
      )
    const node = grid.querySelector('[data-pos="' + pick.last + '"]')
    if (node) {
      const x = node.offsetLeft - grid.scrollLeft
      if (x < 40) grid.scrollLeft += x - 40
      else if (x + node.offsetWidth > grid.clientWidth - 5)
        grid.scrollLeft += x + node.offsetWidth + 5 - grid.clientWidth
    }
  }
  function scene() {
    const d = o.duplex
    items = duplexGeometry(o)
    if (mode === 'page') {
      preview.innerHTML = svgDoc(draft())
      preview.classList.add('ds-page')
      return
    }
    preview.classList.remove('ds-page')
    const fmt = (p) => p.map((v) => +v.toFixed(3)).join(' ')
    const g = items
    const slots = []
    const { from, to } = range()
    const corners = []
    const pad = o.unit * 0.29 + 1
    const traces = []
    for (let s = 0; s < (d.single ? 1 : 2); s++) {
      const [l, r] = g.spans[s],
        start = Math.max(from - 1, l),
        end = Math.min(to, r)
      if (start >= end || !picked(s, start)) continue
      const points = []
      const steps = Math.max(14, Math.ceil((end - start) * 8))
      for (let j = 0; j <= steps; j++) {
        const t = (start + ((end - start) * j) / steps) / g.n
        const p = g.side(s, t),
          a = g.axis(t)
        points.push(p)
        corners.push(p, [a.x, a.y])
      }
      traces.push(points)
    }
    let [x, y, w, h] = D.bounds(o, items)
    if (mode === 'focus' && corners.length) {
      const u = corners.map((p) => p[0]),
        v = corners.map((p) => p[1])
      x = Math.min(...u)
      y = Math.min(...v)
      w = Math.max(...u) - x
      h = Math.max(...v) - y
    }
    let bx = [x - pad, y - pad, w + 2 * pad, h + 2 * pad]
    if (drag?.box) bx = drag.box
    box = bx
    const scale = Math.max(
      bx[2] / Math.max(150, preview.clientWidth - 50),
      bx[3] / Math.max(150, preview.clientHeight - 50),
    )
    if (guides)
      for (const trace of traces) {
        const path = 'M' + trace.map(fmt).join('L')
        slots.push(`<path d="${path}" class="ds-ring"/>`)
        for (const p of [trace[0], trace.at(-1)])
          slots.push(`<circle cx="${p[0]}" cy="${p[1]}" r="${5.6 * scale}" class="ds-handle"/>`)
      }
    const drawing = drawDuplex(o, false)
    preview.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${bx.join(' ')}" aria-label="Strand preview"><g>${drawing}</g><g class="ds-guides">${slots.join('')}</g></svg>`
  }
  function status() {
    const { strand, from, to } = range()
    const active = strand === 'both' ? 'Both strands' : 'Strand ' + strand
    const label = active + ' · ' + from + (from === to ? '' : '–' + to)
    q('#dsName').textContent = label
    q('#dsCount').textContent = o.duplex.sites + ' positions'
    q('#dsSource').textContent =
      (o.duplex.sequence && !o.duplex.schematic ? 'Entered letters' : 'Schematic') +
      (o.closed ? ' · ring' : '')
    q('[data-cmd=undo]').disabled = !undo.length
    q('[data-cmd=redo]').disabled = !redo.length
    q('[data-cmd=guides]').classList.toggle('is-on', guides)
    q('[data-cmd=guides]').disabled = mode === 'page'
    for (const v of all('[data-cmd^="view:"]')) {
      const active = v.dataset.cmd === 'view:' + mode
      v.classList.toggle('is-on', active)
      v.setAttribute('aria-pressed', String(active))
    }
    const changes = chosen().filter((v) => Object.keys(v).length).length
    const count = D.selection(o.duplex.sites, range()).rows.reduce((sum, s) => {
      const [l, r] = items.spans[s]
      return sum + Math.max(0, Math.min(to, r) - Math.max(l, from - 1))
    }, 0)
    const fit = q('[data-cmd=fit]')
    try {
      fit.disabled = D.fit(o) === o
    } catch (error) {
      fit.disabled = true
      ui.message(error.message, true)
      return
    }
    ui.message(
      !count
        ? 'These positions are trimmed. Styles return when the strand is extended.'
        : changes
          ? label + ' · ' + changes + ' local ' + (changes === 1 ? 'style' : 'styles')
          : label + ' · Using the brush style',
      !count,
    )
  }
  function render() {
    scene()
    drawing()
    detailPanel()
    strip()
    status()
    icons()
  }
  function selectRange() {
    coalesce = ''
    constrain()
    scene()
    highlight()
    status()
    if (!drag) {
      detailPanel()
      icons()
    }
  }
  function pointer(e, which) {
    if (which === grid) {
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-pos]')
      if (el && grid.contains(el)) return { strand: el.dataset.side, point: +el.dataset.pos }
      return
    }
    if (mode === 'page') return
    const screen = which.querySelector('svg').getScreenCTM()
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(screen.inverse())
    let result,
      best = Infinity
    for (let s = 0; s < (o.duplex.single ? 1 : 2); s++) {
      const row = s ? 'B' : 'A'
      if (drag && drag.strand !== 'both' && drag.strand !== row) continue
      const [l, r] = items.spans[s]
      for (let i = l; i < r; i++) {
        const t = (i + 0.5) / items.n,
          [x, y] = items.side(s, t),
          a = items.axis(t)
        const f = 0.84 / (1 + (items.details?.[s][i]?.lift || 0))
        const dx = (a.x - x) * f,
          dy = (a.y - y) * f
        const k = Math.max(0, Math.min(1, ((p.x - x) * dx + (p.y - y) * dy) / (dx * dx + dy * dy || 1)))
        const distance = Math.hypot(p.x - x - k * dx, p.y - y - k * dy)
        if (distance < best) {
          best = distance
          result = { strand: row, point: i + 1 }
        }
      }
    }
    if (
      drag ||
      best <
        Math.max(
          16 / Math.hypot(screen.a, screen.b),
          Math.min((items.length / items.n) * 0.68, o.unit * 0.46),
        )
    )
      return result
  }
  for (const source of [grid, preview]) {
    source.addEventListener('pointerdown', (e) => {
      if (e.button || drag) return
      if (e.target.dataset.head) {
        pick.strand = e.target.dataset.head
        selectAll()
        return
      }
      const v = pointer(e, source)
      if (!v) return
      e.preventDefault()
      source.focus({ preventScroll: true })
      const strand = e.altKey && !o.duplex.single ? 'both' : e.shiftKey ? pick.strand : v.strand
      drag = { id: e.pointerId, box, source, old: { ...pick }, strand }
      source.setPointerCapture(e.pointerId)
      pick = { first: e.shiftKey ? pick.first : v.point, last: v.point, strand }
      selectRange()
    })
    source.addEventListener('pointermove', (e) => {
      if (drag?.id !== e.pointerId || drag.source !== source) return
      const v = pointer(e, source)
      if (!v || v.point === pick.last) return
      pick.last = v.point
      selectRange()
    })
    const stop = (e) => {
      if (drag?.id !== e.pointerId || drag.source !== source) return
      if (e.type === 'pointercancel') pick = drag.old
      drag = null
      selectRange()
    }
    for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) source.addEventListener(k, stop)
  }

  ui.action = (cmd) => {
    const [key, k] = cmd.split(':')
    if (key === 'accept') return L.accept(draft(), [o.id])
    if (key === 'undo' || key === 'redo') return history(key === 'undo')
    if (key === 'flush') return whole({ ends: [0, 0, 0, 0] })
    if (key === 'fit') return edit(() => D.fit(o))
    if (key === 'view') {
      mode = k
      scene()
      return status()
    }
    if (key === 'guides') {
      guides = !guides
      scene()
      return status()
    }
    if (key === 'all') return selectAll()
    if (key === 'row') {
      pick.strand = k
      return selectRange()
    }
    if (key === 'mark') return detail({ action: 'paint', values: { mark: k } })
    if (key === 'inherit') return detail({ action: 'paint', values: { [k]: null } })
    if (key === 'arch') return detail({ action: 'arch', amount: height / 100 })
    if (key === 'reset') return detail({ action: 'reset' })
  }
  ui.field = (key, el, event) => {
    const [type, k] = key.split('.')
    const live = event === 'input'
    if (live && !['color', 'range'].includes(el.type)) return
    if (el.type === 'number' && !el.checkValidity()) {
      el.reportValidity()
      return
    }
    const value =
      el.type === 'checkbox'
        ? el.checked
        : ['number', 'range'].includes(el.type)
          ? el.valueAsNumber
          : el.value
    if (typeof value === 'number' && !Number.isFinite(value)) return render()
    if (type === 'range') {
      const { from, to } = range()
      pick.first = k === 'first' ? value : Math.min(from, value)
      pick.last = k === 'last' ? value : Math.max(to, value)
      return selectRange()
    }
    if (type === 'height') {
      height = value
      return
    }
    if (type === 'main') return whole({ [k]: value }, key, live)
    if (type === 'phase') return whole({ phase: value / 360 }, key)
    if (type === 'end') {
      const ends = [...o.duplex.ends]
      ends[Number(k)] = value
      return whole({ ends }, key)
    }
    if (type === 'unit') return edit(() => ({ ...o, unit: value }), key)
    if (type === 'palette') {
      const bases = [...o.duplex.bases]
      bases[Number(k)] = value
      return whole({ bases }, key, live)
    }
    if (type === 'factor' || type === 'style') {
      if (value === 'mixed') return
      const change =
        type === 'factor'
          ? value / 100
          : k === 'showRail'
            ? value === 'auto'
              ? null
              : value === 'true'
            : value
      return detail({ action: 'paint', values: { [k]: change } }, key, live)
    }
  }
  ui.keys = (e) => {
    if (drag) {
      if (e.key === 'Escape') {
        e.preventDefault()
        const { id, source, old } = drag
        pick = old
        drag = null
        if (source.hasPointerCapture(id)) source.releasePointerCapture(id)
        selectRange()
      }
      return
    }
    const cmd = e.ctrlKey || e.metaKey,
      k = e.key.toLowerCase()
    if (cmd && (k === 'z' || k === 'y')) {
      e.preventDefault()
      return history(k === 'z' && !e.shiftKey)
    }
    if (e.target !== grid && e.target !== preview) return
    if (cmd && k === 'a') {
      e.preventDefault()
      return selectAll()
    }
    if (!['Home', 'End', 'ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp'].includes(e.key)) return
    e.preventDefault()
    if (['ArrowDown', 'ArrowUp'].includes(e.key))
      pick.strand = e.key === 'ArrowDown' && !o.duplex.single ? 'B' : 'A'
    else {
      const delta = e.key === 'ArrowLeft' ? -1 : 1
      pick.last = e.key === 'Home' ? 1 : e.key === 'End' ? o.duplex.sites : pick.last + delta
      if (!e.shiftKey) pick.first = pick.last
    }
    selectRange()
  }
  render()
}
acts.strandStudio = () => openStrandStudio()
