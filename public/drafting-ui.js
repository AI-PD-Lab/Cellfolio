// Rulers and grid paths are editor overlays. Leave artwork, thumbnails and
// publication files unchanged, even when the aid crosses an empty board.
const DrawingAids = (() => {
  const D = Drafting
  const get = () => D.get(doc)
  const number = (x, n = 4) => String(+x.toFixed(n))
  const coords = (v, u = D.perUnit(doc)) => number(v / u, 4)
  const label = (v, u = D.perUnit(doc)) => number(v / u, get().unit === 'in' ? 4 : 2) + ' ' + get().unit
  function gridOverlay(d, z) {
    const s = D.get(d)
    if (!s.visible && !s.baseline) return ''
    const { major, minor, baseline } = D.paths(d, z)
    const path = (p, c, a, w) =>
      p
        ? '<path fill="none" stroke="' +
          c +
          '" stroke-width="' +
          w / z +
          '" opacity="' +
          a +
          '" d="' +
          p +
          '"/>'
        : ''
    return (
      '<svg data-grid="' +
      s.grid +
      '" width="' +
      d.w +
      '" height="' +
      d.h +
      '" overflow="hidden" style="overflow:hidden;pointer-events:none">' +
      path(minor, s.gridColor, s.strength / 190, 0.8) +
      path(major, s.gridColor, s.strength / 100, 1) +
      path(baseline, s.guideColor, 0.39, 0.85) +
      '</svg>'
    )
  }
  function guideOverlay(d, stroke, interactive = false) {
    const s = D.get(d)
    return (
      gridOverlay(d, 1 / stroke) +
      D.guides(d)
        .map(({ axis, pos, custom }) => {
          const line = axis === 'x' ? 'M' + pos + ' 0V' + d.h : 'M0 ' + pos + 'H' + d.w
          const hit = interactive && custom && s.rulers && !d.guides.locked && !drag && mode === 'select'
          return (
            '<path data-guide="' +
            axis +
            '" d="' +
            line +
            '" pointer-events="none" fill="none" stroke="' +
            (custom ? s.rulerColor : s.guideColor) +
            '" stroke-width="' +
            stroke +
            '" stroke-dasharray="' +
            (custom ? 'none' : stroke * 5 + ' ' + stroke * 3) +
            '"/>' +
            (hit
              ? '<path data-rule="' +
                axis +
                '" data-mark="' +
                pos +
                '" class="daMove" d="' +
                line +
                '" stroke="transparent" fill="none" stroke-width="' +
                stroke * 6 +
                '" pointer-events="stroke"><title>Move guide · Option-drag to copy · Drag off the page to remove</title></path>'
              : '')
          )
        })
        .join('')
    )
  }
  function dimension(axis, a, b, level, title) {
    const horiz = axis === 'x',
      s = 1 / scale
    const point = (v, k) => (horiz ? [v, k] : [k, v])
    const path = (p, q) => 'M' + p.join(' ') + 'L' + q.join(' ')
    const line =
      path(point(a, level), point(b, level)) +
      [a, b].map((n) => path(point(n, level - 4 * s), point(n, level + 4 * s))).join('')
    const center = point((a + b) / 2, level - 13 * s)
    return (
      '<g pointer-events="none"><path fill="none" stroke="#be2d79" stroke-width="' +
      s * 1.35 +
      '" d="' +
      line +
      '"/>' +
      tag(center, title, '#a22269', horiz ? 0 : -90) +
      '</g>'
    )
  }
  function tag([x, y], title, color = '#49309f', angle = 0) {
    const w = title.length * 6.6 + 14
    return (
      '<g pointer-events="none" transform="translate(' +
      x +
      ' ' +
      y +
      ') scale(' +
      1 / scale +
      ') rotate(' +
      angle +
      ')"><rect x="' +
      -w / 2 +
      '" y="-10" width="' +
      w +
      '" height="20" rx="5" fill="' +
      color +
      '"/><text fill="white" text-anchor="middle" y="4" style="font:600 11px system-ui">' +
      esc(title) +
      '</text></g>'
    )
  }
  function gaps(g) {
    return g.spans.map(([a, b, level]) => dimension(g.axis, a, b, level, label(g.gap))).join('')
  }
  function commit(value) {
    const next = D.settings({ ...get(), ...value })
    change(() => {
      doc.drafting = next
    })
  }
  function toggleGrid() {
    const s = get(),
      on = !s.visible && !s.gridSnap
    commit({ visible: on, gridSnap: on })
    toast(on ? 'Snapping to ' + D.grids[s.grid].toLowerCase() + ' grid' : 'Grid off')
  }
  function toggleRulers() {
    commit({ rulers: !get().rulers })
    if (get().rulers) toast('Drag from a ruler for a guide. Drag the corner to set zero.')
  }
  function dialogUI(tab) {
    const s = get(),
      base =
        doc.guides ||
        engine.guideData(
          tab === 'guides'
            ? { cols: 2, rows: 2, margin: Math.min(48, Math.round(doc.w / 12)), gutter: 24 }
            : {},
        )
    const inset = base.insets || Array(4).fill(base.margin)
    let factor = D.perUnit(doc),
      unit = s.unit
    const toggle = (k, text, v = s[k]) =>
      '<label class="saveLook"><input type="checkbox" id="da-' +
      k +
      '"' +
      (v ? ' checked' : '') +
      '>' +
      text +
      '</label>'
    const row = (...values) => '<div class="plotRow">' + values.join('') + '</div>'
    const field = (k, name, min, max, step = 'any') => numericField('da-' + k, name, s[k], min, max, step)
    const color = (k, name) =>
      '<label>' + name + '<input type="color" id="da-' + k + '" value="' + s[k] + '"></label>'
    const option = (k, name, entries) =>
      '<label>' +
      name +
      '<select id="da-' +
      k +
      '">' +
      Object.entries(entries)
        .map(
          ([v, label]) =>
            '<option value="' +
            v +
            '"' +
            (String(s[k]) === v ? ' selected' : '') +
            '>' +
            label +
            '</option>',
        )
        .join('') +
      '</select></label>'
    const dist = (id, name, v) =>
      '<label>' +
      name +
      '<input data-length required type="number" step="any" id="' +
      id +
      '" value="' +
      coords(v, factor) +
      '"></label>'
    const metric = (k, name) => dist('da-' + k, name, s[k])
    const button = (id, name) =>
      '<button type="button" class="border" id="' + id + '">' + name + '</button>'
    const tabs = [
      ['grid', 'Grid'],
      ['guides', 'Guides'],
      ['snap', 'Snapping'],
    ]
    const choices = [
      'Top left',
      'Top',
      'Top right',
      'Left',
      'Center',
      'Right',
      'Bottom left',
      'Bottom',
      'Bottom right',
    ]
    modal(
      'Rulers, grids & guides',
      '<div class="modelStudio figureTools daEditor"><div class="daView"><div id="plotPreview"></div><p class="sub" id="guideSize"></p>' +
        '<div class="daNote">' +
        row(
          toggle('rulers', 'Show rulers'),
          option('unit', 'Units', Object.fromEntries(D.units.map((k) => [k, k]))),
        ) +
        '<p class="sub" id="daPhysical"></p><p class="sub">Drag from a ruler to add a guide. Drag the corner to set zero for the rulers and grid. Double-click it to reset.</p></div></div>' +
        '<div class="daSettings"><div class="daTabs">' +
        tabs.map(([k, t]) => '<button type="button" data-da-tab="' + k + '">' + t + '</button>').join('') +
        '</div>' +
        '<div data-da-page="grid">' +
        row(toggle('visible', 'Show grid'), toggle('gridSnap', 'Snap to grid')) +
        row(option('grid', 'Grid style', D.grids), field('angle', 'Rotation (°)', -360, 360)) +
        row(
          metric('spacing', 'Spacing'),
          metric('height', 'Second axis'),
          field('divisions', 'Divisions', 1, 16, 1),
        ) +
        row(field('skew', 'Included angle (°)', 10, 170), field('spokes', 'Rays', 3, 360, 1)) +
        row(metric('ox', 'Origin X'), metric('oy', 'Origin Y')) +
        row(button('daZero', 'Top left'), button('daMid', 'Center origin')) +
        row(color('gridColor', 'Grid color'), field('strength', 'Opacity (%)', 5, 100)) +
        '<p class="sub">Divisions add smaller snap intervals. Zoom in to see finer grid lines.</p></div>' +
        '<div data-da-page="guides">' +
        row(toggle('showLines', 'Show guides', base.visible), toggle('fixed', 'Lock guides', base.locked)) +
        row(
          numericField('gdCols', 'Columns', base.cols, 1, 24),
          numericField('gdRows', 'Rows', base.rows, 1, 24),
        ) +
        row(dist('gdMargin', 'Margin', base.margin), dist('gdGap', 'Gutter', base.gutter)) +
        toggle('custom', 'Set each margin and row gutter', base.insets != null || base.rowGap != null) +
        '<div id="daInsets">' +
        row(...['Top', 'Right', 'Bottom', 'Left'].map((name, i) => dist('gdEdge' + i, name, inset[i]))) +
        dist('gdRowGap', 'Row gutter', base.rowGap ?? base.gutter) +
        '</div>' +
        '<label>Vertical guides · X<input id="gdX" placeholder="120, 450" value="' +
        base.x.map((v) => coords(v, factor)).join(', ') +
        '"></label>' +
        '<label>Horizontal guides · Y<input id="gdY" placeholder="180, 480" value="' +
        base.y.map((v) => coords(v, factor)).join(', ') +
        '"></label>' +
        row(button('gdClear', 'Clear guides'), button('gdCenter', 'Add center lines')) +
        row(metric('baseline', 'Baseline step · 0 off'), metric('start', 'First baseline Y')) +
        row(color('guideColor', 'Panel guides'), color('rulerColor', 'Ruler guides')) +
        '<p class="sub">Positions are measured from the page edge, even if the ruler origin moves.</p></div>' +
        '<div data-da-page="snap"><p class="sub">Smart guides use these targets when the magnet is active.</p>' +
        row(toggle('artboard', 'Artboard'), toggle('lines', 'Visible guides')) +
        row(toggle('edge', 'Edges'), toggle('center', 'Centers')) +
        row(toggle('objects', 'Objects'), toggle('locked', 'Locked items')) +
        row(toggle('distances', 'Equal gaps'), toggle('sizes', 'Match sizes')) +
        row(toggle('pixels', 'Whole pixels'), field('tolerance', 'Range (screen px)', 1, 28, 1)) +
        option('anchor', 'Moving anchor on grid', choices) +
        '<p class="sub">Grid snapping takes priority. Hold Ctrl or ⌘ to bypass snapping, or Shift to constrain direction. These aids stay out of exports.</p>' +
        button('daReset', 'Default snapping') +
        '</div>' +
        '<p class="iconError" role="status"></p></div></div>',
      'Apply settings',
    )
    function activate(target) {
      for (const b of $$('[data-da-tab]'))
        b.setAttribute('aria-pressed', String(b.dataset.daTab === target))
      for (const p of $$('[data-da-page]')) p.hidden = p.dataset.daPage !== target
      $('.daSettings').scrollTop = 0
    }
    for (const b of $$('[data-da-tab]')) b.onclick = () => activate(b.dataset.daTab)
    activate(tab)
    const el = (k) => $('#da-' + k)
    $('#dialog form').noValidate = true
    const parse = (v) => Math.round(v * factor * 1e8) / 1e8
    const orig = new Map($$('[data-length],#gdX,#gdY').map((input) => [input.id, input.value]))
    const was = (id) => $('#' + id).value === orig.get(id)
    const native = new Map([
      ['gdX', base.x],
      ['gdY', base.y],
      ['gdMargin', base.margin],
      ['gdGap', base.gutter],
      ['gdRowGap', base.rowGap ?? base.gutter],
      ...inset.map((v, i) => ['gdEdge' + i, v]),
      ...Object.entries(s).map(([k, v]) => ['da-' + k, v]),
    ])
    function distance(id, initial) {
      const input = $('#' + id)
      if (!input.value.trim() || !Number.isFinite(input.valueAsNumber))
        throw Error('Set ' + input.parentElement.textContent.toLowerCase() + '.')
      return was(id) ? (native.get(id) ?? initial) : parse(input.valueAsNumber)
    }
    const list = (k) =>
      $('#gd' + k)
        .value.split(/[,\s]+/)
        .filter(Boolean)
        .map(Number)
    const axis = (k, max) => {
      const values = was('gd' + k) ? native.get('gd' + k) : list(k).map(parse)
      if (values.some((v) => !Number.isFinite(v) || v < 0 || v > max + factor * 0.00006))
        throw Error('Use ' + k + ' positions between 0 and ' + coords(max, factor) + ' ' + unit + '.')
      return [...new Set(values.map((v) => Math.min(max, v)))]
    }
    function refresh() {
      if (el('unit').value !== unit) {
        const next = D.perUnit(doc, el('unit').value)
        // Keep the exact document distances while showing human-readable units.
        for (const node of $$('[data-length],#gdX,#gdY')) {
          const k = node.id
          if (!node.value) continue
          if (!was(k))
            native.set(
              k,
              k === 'gdX' || k === 'gdY' ? list(k.at(-1)).map(parse) : parse(node.valueAsNumber),
            )
          const source = native.get(k)
          const shown = (v) => number(v / next, 7)
          node.value = Array.isArray(source) ? source.map(shown).join(', ') : shown(source)
          orig.set(k, node.value)
        }
        factor = next
        unit = el('unit').value
      }
      const custom = el('custom').checked
      $('#daInsets').hidden = !custom
      $('#gdMargin').parentElement.hidden = custom
      const grid = el('grid').value
      el('height').parentElement.hidden = !['rect', 'oblique', 'axon'].includes(grid)
      el('skew').parentElement.hidden = grid !== 'oblique'
      el('spokes').parentElement.hidden = grid !== 'polar'
      const next = { ...s }
      for (const [k, v] of Object.entries(s)) {
        const node = el(k)
        if (!node) continue
        next[k] =
          typeof v === 'boolean'
            ? node.checked
            : typeof v === 'number'
              ? node.hasAttribute('data-length')
                ? distance(node.id, v)
                : node.tagName === 'SELECT'
                  ? Number(node.value)
                  : fieldNumber(node.id)
              : node.value
      }
      const drafting = D.settings(next)
      const guides = engine.guideData({
        visible: el('showLines').checked,
        locked: el('fixed').checked,
        cols: fieldNumber('gdCols'),
        rows: fieldNumber('gdRows'),
        margin: custom ? 0 : distance('gdMargin', base.margin),
        gutter: distance('gdGap', base.gutter),
        ...(custom
          ? {
              insets: inset.map((v, i) => distance('gdEdge' + i, v)),
              rowGap: distance('gdRowGap', base.rowGap ?? base.gutter),
            }
          : {}),
        x: axis('X', doc.w),
        y: axis('Y', doc.h),
      })
      const board = { ...doc, guides, drafting }
      const [x, y] = D.panels(board)
      if (Math.min(x.step, y.step) < 1) throw Error('Reduce the margins, gutter or number of panels.')
      const fmt = (n) => number(n / factor, 3)
      $('#guideSize').textContent =
        fmt(doc.w) +
        ' × ' +
        fmt(doc.h) +
        ' ' +
        unit +
        ' artboard' +
        (x.count * y.count > 1 ? '   ·   ' + fmt(x.step) + ' × ' + fmt(y.step) + ' per panel' : '')
      $('#daPhysical').textContent =
        (doc.printWidth
          ? 'Print width ' + number(doc.printWidth, 3) + ' mm'
          : 'Default print scale 96 px/in') +
        ' · All lengths in ' +
        unit +
        '.'
      $('#plotPreview').innerHTML = miniSvg(doc).replace(
        /<\/svg>$/,
        guideOverlay(board, Math.max(doc.w, doc.h) / 410) + '</svg>',
      )
      return { drafting, guides }
    }
    liveEditor(refresh, ({ drafting, guides }) =>
      change(() => {
        doc.drafting = drafting
        if (D.guides({ ...doc, guides: { ...guides, visible: true } }).length || guides.locked)
          doc.guides = guides
        else delete doc.guides
      }),
    )
    const redraw = () => $('#dialog form').oninput()
    el('custom').onchange = () => {
      if (el('custom').checked && !base.insets)
        for (let i = 0; i < 4; i++) $('#gdEdge' + i).value = $('#gdMargin').value
      if (el('custom').checked && base.rowGap == null) $('#gdRowGap').value = $('#gdGap').value
      redraw()
    }
    $('#gdClear').onclick = () => {
      $('#gdX').value = $('#gdY').value = ''
      $('#gdCols').value = $('#gdRows').value = 1
      $('#gdMargin').value = $('#gdGap').value = el('baseline').value = 0
      el('custom').checked = el('fixed').checked = false
      redraw()
    }
    $('#gdCenter').onclick = () => {
      for (const [k, n] of [
        ['X', doc.w],
        ['Y', doc.h],
      ])
        $('#gd' + k).value = [...new Set([...list(k), +coords(n / 2, factor)])].join(', ')
      el('showLines').checked = true
      redraw()
    }
    for (const [id, fraction] of [
      ['daMid', 0.5],
      ['daZero', 0],
    ])
      $('#' + id).onclick = () => {
        el('ox').value = number((fraction * doc.w) / factor, 7)
        el('oy').value = number((fraction * doc.h) / factor, 7)
        redraw()
      }
    $('#daReset').onclick = () => {
      for (const k of [
        'edge',
        'center',
        'objects',
        'artboard',
        'lines',
        'locked',
        'sizes',
        'distances',
        'pixels',
      ])
        el(k).checked = D.defaults[k]
      for (const k of ['anchor', 'tolerance']) el(k).value = D.defaults[k]
      redraw()
    }
  }

  const rulers = $('#daRulers'),
    corner = $('#daCorner'),
    workspace = $('#space')
  let lastView = '',
    lastDoc = null,
    pull = null
  function rulerContents(axis, length, offset) {
    const s = get(),
      horizontal = axis === 'x',
      size = horizontal ? doc.w : doc.h,
      origin = horizontal ? s.ox : s.oy
    const px = scale * D.perUnit(doc),
      zero = offset + origin * scale
    const desired = 65 / px,
      base = 10 ** Math.floor(Math.log10(desired))
    const step = [1, 2, 2.5, 5, 10].find((v) => v * base >= desired) * base
    const stride = step / 10,
      delta = stride * px
    const ticks = []
    for (let i = Math.ceil(-zero / delta); i * delta + zero <= length; i++) {
      const n = number(i * stride, 5),
        x = number(zero + i * delta, 2)
      const mark = i % 10 === 0,
        mid = i % 5 === 0
      ticks.push(
        '<path d="M' +
          x +
          ' 21v-' +
          (mark ? 12 : mid ? 8 : 4) +
          '" stroke="' +
          (i ? '#959bb2' : '#6543cb') +
          '" stroke-width="' +
          (i ? 1 : 2) +
          '"/>',
      )
      if (mark)
        ticks.push(
          '<text x="' + (+x + 3) + '" y="11.5" fill="' + (i ? '#535971' : '#5f3cd3') + '">' + n + '</text>',
        )
    }
    const marks = []
    if (doc.guides?.visible)
      for (const v of new Set(doc.guides[axis])) {
        const x = offset + v * scale
        if (v < 0 || v > size || x < 19 || x > length + 5) continue
        marks.push(
          '<button type="button" class="daMove" data-rule="' +
            axis +
            '" data-mark="' +
            v +
            '" style="' +
            (horizontal ? 'left' : 'top') +
            ':' +
            x +
            'px;color:' +
            s.rulerColor +
            '" title="' +
            (horizontal ? 'X' : 'Y') +
            ' ' +
            label(v - origin) +
            ' · ' +
            (doc.guides.locked ? 'Locked' : 'Drag or use arrows to move · Delete to remove') +
            '" ' +
            (doc.guides.locked ? 'disabled' : '') +
            '></button>',
        )
      }
    return (
      '<svg aria-hidden="true" width="' +
      (horizontal ? length : 22) +
      '" height="' +
      (horizontal ? 22 : length) +
      '"><g transform="' +
      (horizontal ? '' : 'translate(22 0) rotate(90)') +
      '">' +
      '<rect x="' +
      offset +
      '" y="0" width="' +
      size * scale +
      '" height="22" fill="white"/>' +
      ticks.join('') +
      '</g></svg>' +
      marks.join('') +
      '<i hidden class="daCursor"></i>'
    )
  }
  function frame() {
    const s = get(),
      paper = $('#paper'),
      show = s.rulers
    rulers.hidden = !show
    workspace.classList.toggle('daOn', show)
    for (const [key, value] of [
      ['grid', s.visible || s.gridSnap],
      ['rulers', show],
    ]) {
      const b = $('#bar [data-a="' + key + '"]')
      if (b) {
        b.classList.toggle('active', value)
        b.setAttribute('aria-pressed', String(value))
      }
    }
    if (!show) {
      lastView = ''
      return
    }
    const x = parseFloat(paper.style.left),
      y = parseFloat(paper.style.top)
    const w = stage.clientWidth,
      h = stage.clientHeight
    const key = [
      w,
      h,
      x,
      y,
      scale,
      doc.w,
      doc.h,
      doc.printWidth,
      s.unit,
      s.ox,
      s.oy,
      s.rulerColor,
      JSON.stringify(doc.guides),
    ].join('|')
    if (lastView === key) return
    lastView = key
    $('#daHorizontal').innerHTML = rulerContents('x', w, x)
    $('#daVertical').innerHTML = rulerContents('y', h, y)
    corner.textContent = s.unit
  }
  function cursor(e) {
    if (!get().rulers) return
    const b = stage.getBoundingClientRect()
    for (const [id, val, which] of [
      ['daHorizontal', e.clientX - b.left, 'left'],
      ['daVertical', e.clientY - b.top, 'top'],
    ]) {
      const mark = $('#' + id + ' .daCursor')
      if (!mark) continue
      mark.hidden = val < 22 || val > (which === 'left' ? b.width : b.height)
      mark.style[which] = val + 'px'
    }
  }
  function updateGuide(axis, from, to, copy) {
    const g = doc.guides || engine.guideData({})
    try {
      const positions = new Set(g[axis])
      if (!copy && from != null) positions.delete(from)
      if (to != null) positions.add(to)
      const updated = engine.guideData({
        ...g,
        visible: true,
        [axis]: [...positions].sort((a, b) => a - b),
      })
      change(() => {
        if (D.guides({ ...doc, guides: updated }).length) doc.guides = updated
        else delete doc.guides
      })
    } catch (error) {
      toast(error.message)
    }
  }
  function startPull(e) {
    if (e.button !== 0 || typeSession || spaceDown || drag || pull || strokeGesture) return
    const target = e.target.closest('[data-rule],#daCorner')
    if (!target) return
    e.preventDefault()
    e.stopImmediatePropagation()
    const axis = target.dataset.rule
    if (axis && doc.guides?.locked) return toast('Unlock guides in Layout to move them')
    const from = target.hasAttribute('data-mark') ? +target.dataset.mark : null
    pull = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      axis,
      from,
      copy: e.altKey,
      targets: D.targets(doc, geo, []),
      capture: axis ? rulers : corner,
    }
    pull.capture.setPointerCapture(e.pointerId)
  }
  function movePull(e) {
    if (!pull || pull.id !== e.pointerId) return
    const d = pull,
      s = get(),
      i = d.axis === 'y' ? 1 : 0,
      [x, y] = pos(e)
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 2) return
    d.moved = true
    const max = i ? doc.h : doc.w
    const raw = [x, y],
      bypass = e.metaKey || e.ctrlKey
    const snapped = bypass ? raw : D.magnet(doc, raw, d.targets, scale, smart)
    if (e.shiftKey)
      for (let k = 0; k < 2; k++) snapped[k] = Math.round(raw[k] / D.perUnit(doc)) * D.perUnit(doc)
    d.values = snapped.map((v) => +number(v, 5))
    d.remove = d.axis && (raw[i] < 0 || raw[i] > max)
    d.copy = d.copy || e.altKey
    if (d.axis) d.values[i] = Math.max(0, Math.min(max, d.values[i]))
    const offset = stage.getBoundingClientRect()
    const paper = $('#paper').getBoundingClientRect()
    const a = paper.x - offset.x + d.values[0] * scale,
      b = paper.y - offset.y + d.values[1] * scale
    const title = d.axis
      ? d.remove
        ? d.from == null || d.copy
          ? 'Cancel'
          : 'Remove guide'
        : (d.copy && d.from != null ? 'Copy · ' : '') +
          d.axis.toUpperCase() +
          ' ' +
          label(d.values[i] - (i ? s.oy : s.ox))
      : 'Origin  ' + label(d.values[0]) + ' × ' + label(d.values[1])
    $('#daPull').innerHTML =
      (!d.remove
        ? '<svg width="100%" height="100%"><path d="' +
          (d.axis !== 'y' ? 'M' + a + ' 0V' + offset.height : '') +
          (d.axis !== 'x' ? 'M0 ' + b + 'H' + offset.width : '') +
          '" stroke="' +
          s.rulerColor +
          '" fill="none" stroke-width="1"/></svg>'
        : '') +
      '<output style="left:' +
      Math.max(5, Math.min(offset.width - 165, e.clientX - offset.x + 14)) +
      'px;top:' +
      Math.max(28, Math.min(offset.height - 35, e.clientY - offset.y + 16)) +
      'px">' +
      esc(title) +
      '</output>'
  }
  function endPull(e) {
    const d = pull
    if (!d || d.id !== e.pointerId) return
    pull = null
    if (d.capture.hasPointerCapture(d.id)) d.capture.releasePointerCapture(d.id)
    $('#daPull').innerHTML = ''
    if (e.type !== 'pointerup') return
    if (!d.moved) {
      if (d.from != null)
        rulers.querySelector('[data-rule="' + d.axis + '"][data-mark="' + d.from + '"]')?.focus()
      return
    }
    if (d.axis) {
      if (!d.remove || (d.from != null && !d.copy))
        updateGuide(d.axis, d.from, d.remove ? null : d.values[d.axis === 'x' ? 0 : 1], d.copy)
    } else {
      const [ox, oy] = d.values
      if (Math.max(Math.abs(ox), Math.abs(oy)) > 5000)
        return toast('Place the ruler origin within 5,000 px')
      commit({ ox, oy })
    }
  }
  for (const node of [rulers, stage]) node.addEventListener('pointerdown', startPull, true)
  workspace.addEventListener('pointermove', cursor, true)
  workspace.addEventListener('pointerleave', () => $$('.daCursor').forEach((el) => (el.hidden = true)))
  rulers.addEventListener('pointermove', movePull)
  for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) rulers.addEventListener(k, endPull)
  corner.ondblclick = () => commit({ ox: 0, oy: 0 })
  corner.onkeydown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      e.stopPropagation()
      dialogUI('grid')
    }
  }
  rulers.oncontextmenu = (e) => {
    e.preventDefault()
    if (!pull && !e.ctrlKey) dialogUI('guides')
  }
  rulers.addEventListener('keydown', (e) => {
    const b = e.target.closest('[data-mark]')
    if (!b || e.metaKey || e.ctrlKey || doc.guides?.locked) return
    const axis = b.dataset.rule,
      from = +b.dataset.mark
    const step = e.shiftKey ? 10 : e.altKey ? 0.1 : 1
    let to
    if (['Delete', 'Backspace'].includes(e.key)) to = null
    else if (['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key))
      to = Math.max(
        0,
        Math.min(
          axis === 'x' ? doc.w : doc.h,
          from + step * (['ArrowLeft', 'ArrowUp'].includes(e.key) ? -1 : 1),
        ),
      )
    else if (e.key === 'Enter') {
      dialogUI('guides')
      return
    } else return
    e.preventDefault()
    e.stopPropagation()
    updateGuide(axis, from, to, false)
    if (to != null) rulers.querySelector('[data-rule="' + axis + '"][data-mark="' + to + '"]')?.focus()
  })
  document.addEventListener(
    'keydown',
    (e) => {
      if (!pull) return
      if (e.key === 'Escape') endPull({ type: 'pointercancel', pointerId: pull.id })
      e.preventDefault()
      e.stopImmediatePropagation()
    },
    true,
  )

  let measure = { points: [], closed: false },
    gesture = null
  function reset() {
    measure = { points: [], closed: false }
    gesture = null
    lastDoc = doc
  }
  function summary() {
    return measure.points.length < 2 ? null : D.measure(doc, measure, geo)
  }
  function readout() {
    const m = summary()
    if (!m)
      return measure.points.length
        ? 'Click to add the next point'
        : 'Drag a length or click a series of points'
    const seg = m.segments.at(-1),
      angle = m.angles.at(-1)?.degrees
    return (
      (m.area != null
        ? 'Area ' + number(m.area, 4) + ' ' + m.areaUnit + '   ·   Perimeter '
        : m.segments.length > 1
          ? 'Length '
          : '') +
      label(m.length, 1) +
      (m.area != null ? '' : seg.bearing != null ? '   ·   ' + number(seg.bearing, 1) + '°' : '') +
      (angle != null && !measure.closed ? '   ·   Bend ' + number(angle, 1) + '°' : '')
    )
  }
  function showMeasure() {
    if (mode !== 'measure' || lastDoc !== doc) {
      if (lastDoc !== doc || measure.points.length) reset()
      return ''
    }
    const { points, closed } = measure
    const m = summary(),
      k = 1 / scale
    const status = $('#daReadout')
    if (status) status.textContent = readout()
    const close = $('[data-a=daClose]')
    if (close) {
      close.disabled = points.length < 3
      close.textContent = closed ? 'Open path' : 'Area'
    }
    const add = $('[data-a=daDim]')
    if (add) add.disabled = !m
    if (!points.length) return ''
    return (
      '<g id="daTrace"><path d="M' +
      points.map((p) => p.join(' ')).join('L') +
      (closed ? 'Z' : '') +
      '" stroke="#613fd0" stroke-width="' +
      1.8 * k +
      '" pointer-events="none" fill="' +
      (closed ? '#6644cc' : 'none') +
      '" fill-opacity=".08"/>' +
      (m
        ? m.segments
            .map((seg) => {
              const [x, y] = points[seg.from],
                [x2, y2] = points[seg.to]
              const angle = Math.atan2(y2 - y, x2 - x)
              if (seg.length * m.pxPerUnit * scale < 46 && m.segments.length > 1) return ''
              return tag(
                [(x + x2) / 2 + Math.sin(angle) * k * 16, (y + y2) / 2 - Math.cos(angle) * k * 16],
                label(seg.length, 1),
              )
            })
            .join('')
        : '') +
      points
        .map(
          ([x, y], i) =>
            '<circle cx="' +
            x +
            '" cy="' +
            y +
            '" r="' +
            k * 5 +
            '" fill="white" stroke="#633fd1" stroke-width="' +
            k * 1.6 +
            '" pointer-events="all" style="cursor:move" data-da-point="' +
            i +
            '"><title>Drag to adjust · Option-click to remove' +
            (!i ? ' · Click to close' : '') +
            '</title></circle>',
        )
        .join('') +
      '</g>'
    )
  }
  function measureBar() {
    if (mode !== 'measure') return
    $('#options').innerHTML =
      '<span id="daReadout" title="Shift constrains angles. Option-click a point to remove it.">' +
      esc(readout()) +
      '</span>' +
      btn('daClose', '', measure.closed ? 'Open path' : 'Area', 'Toggle closed area') +
      btn('daDim', 'ruler', 'Add marks', 'Add grouped dimension marks to artwork') +
      btn('daCopy', 'copy', '', 'Copy measurements') +
      btn('daClear', 'rotate-ccw', '', 'Clear measurement') +
      btn('mode-select', 'x', '', 'Done')
    $('#options [data-a=daClose]').disabled = measure.points.length < 3
    $('#options [data-a=daDim]').disabled = measure.points.length < 2
  }
  function pointFor(e, d) {
    const p = pos(e),
      raw = e.ctrlKey || e.metaKey ? p : D.magnet(doc, p, d.targets, scale, smart)
    if (e.shiftKey && d.index > 0) {
      const [x, y] = measure.points[d.index - 1],
        len = Math.hypot(raw[0] - x, raw[1] - y)
      const theta = (Math.round((Math.atan2(raw[1] - y, raw[0] - x) * 12) / Math.PI) * Math.PI) / 12
      return [x + Math.cos(theta) * len, y + Math.sin(theta) * len]
    }
    return raw
  }
  stage.addEventListener(
    'pointerdown',
    (e) => {
      if (mode !== 'measure' || e.button !== 0 || spaceDown || drag || pull || typeSession || gesture)
        return
      e.stopImmediatePropagation()
      e.preventDefault()
      if (!e.target.closest('#paper')) return
      const i = e.target.dataset.daPoint
      if (i != null && e.altKey) {
        measure.points.splice(+i, 1)
        if (measure.points.length < 3) measure.closed = false
        canvas()
        return
      }
      const before = clone(measure)
      if (i == null && measure.closed) reset()
      if (i == null && measure.points.length >= 256) return toast('Measure up to 256 points')
      const index = i == null ? measure.points.length : +i
      gesture = {
        id: e.pointerId,
        before,
        targets: D.targets(doc, geo),
        index,
        isNew: i == null,
        x: e.clientX,
        y: e.clientY,
      }
      if (i == null) measure.points.push(pointFor(e, gesture))
      stage.setPointerCapture(e.pointerId)
      canvas()
    },
    true,
  )
  stage.addEventListener(
    'pointermove',
    (e) => {
      const d = gesture
      if (!d || e.pointerId !== d.id) return
      e.stopImmediatePropagation()
      if (!d.moved && Math.hypot(d.x - e.clientX, d.y - e.clientY) < 3) return
      if (d.isNew && !d.index) d.index = 1
      d.moved = true
      measure.points[d.index] = pointFor(e, d)
      canvas()
    },
    true,
  )
  function endMeasure(e) {
    const d = gesture
    if (!d || d.id !== e.pointerId) return
    gesture = null
    if (stage.hasPointerCapture(e.pointerId)) stage.releasePointerCapture(e.pointerId)
    if (e.type !== 'pointerup') measure = d.before
    else if (!d.isNew && !d.moved && d.index === 0 && measure.points.length >= 3)
      measure.closed = !measure.closed
    canvas()
  }
  for (const k of ['pointerup', 'pointercancel', 'lostpointercapture'])
    stage.addEventListener(k, endMeasure, true)
  document.addEventListener(
    'keydown',
    (e) => {
      if (
        mode !== 'measure' ||
        $('dialog[open]') ||
        !home.hidden ||
        typeSession ||
        e.metaKey ||
        e.ctrlKey ||
        /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)
      )
        return
      if (gesture && e.key === 'Escape') endMeasure({ type: 'pointercancel', pointerId: gesture.id })
      else if (!gesture && (e.key === 'Delete' || e.key === 'Backspace')) {
        measure.points.pop()
        measure.closed = false
        canvas()
      } else if (!gesture && e.key === 'Enter' && measure.points.length >= 3) acts.daClose()
      else return
      e.preventDefault()
      e.stopImmediatePropagation()
    },
    true,
  )
  Object.assign(acts, {
    grid: toggleGrid,
    rulers: toggleRulers,
    pageGuides: () => dialogUI('guides'),
    gridSettings: () => dialogUI('grid'),
    snapSettings: () => dialogUI('snap'),
    measure: () => {
      reset()
      tool('measure')
      toast('Click points or drag. Shift locks the angle. Enter shows area.')
    },
    daClose: () => {
      if (measure.points.length >= 3) {
        measure.closed = !measure.closed
        canvas()
      }
    },
    daClear: () => {
      reset()
      canvas()
    },
    daCopy: async () => {
      const m = summary()
      if (!m) return toast('Place two or more points first')
      const table = [
        'From\tTo\tLength (' + m.unit + ')\tΔx\tΔy\tBearing (°)',
        ...m.segments.map((v) => [v.from + 1, v.to + 1, v.length, v.dx, v.dy, v.bearing].join('\t')),
        readout(),
      ].join('\n')
      try {
        await navigator.clipboard.writeText(table)
        toast('Copied measurements')
      } catch {
        toast('Clipboard access is unavailable')
      }
    },
    daDim: () => {
      if (measure.points.length < 2) return
      try {
        const items = D.dimensions(doc, measure, geo, engine)
        inserted(...items)
        toast('Added editable marks with the current measurements')
      } catch (e) {
        toast(e.message)
      }
    },
  })
  $('#bar').addEventListener('contextmenu', (e) => {
    const action = e.target.closest('button')?.dataset.a
    if (!['rulers', 'grid', 'guides'].includes(action)) return
    e.preventDefault()
    dialogUI(action === 'guides' ? 'snap' : action === 'rulers' ? 'guides' : 'grid')
  })
  return { frame, gridOverlay, guideOverlay, gaps, measureBar, showMeasure }
})()
