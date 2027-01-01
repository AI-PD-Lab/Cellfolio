// Advanced lettering. The working text stays separate until the user applies
// it. Every glyph in the preview goes through the normal SVG renderer.
function openTypeStudio(target = null, initial = 'frame', initialGuide = null, firstTab = 'layout') {
  if (target && (target.kind !== 'text' || target.locked)) return toast('Select an unlocked text frame.')
  const T = TypeLayout,
    L = LabUI
  const { button: b, field: f, both, options: list, section, help, unfold } = L
  const faces = Object.entries(T.fonts)
  const choices = {
    mode: [
      ['frame', 'Frame'],
      ['arc', 'Arc'],
      ['bend', 'Bend'],
      ['wave', 'Wave'],
      ['path', 'Curve'],
    ],
    font: faces,
    case: [
      ['normal', 'As typed'],
      ['uppercase', 'Uppercase'],
      ['lowercase', 'Lowercase'],
      ['smallCaps', 'Small caps'],
    ],
    vertical: [
      ['top', 'Top'],
      ['middle', 'Center'],
      ['bottom', 'Bottom'],
    ],
    list: [
      ['none', 'None'],
      ['bullet', '•  Bullets'],
      ['dash', '–  Dashes'],
      ['number', '1.  Numbers'],
      ['letter', 'a.  Letters'],
      ['roman', 'i.  Roman'],
    ],
    fit: [
      ['natural', 'Natural size'],
      ['shrink', 'Shrink to fit'],
      ['stretch', 'Fit to length'],
      ['spread', 'Spread letters'],
    ],
    align: [
      ['start', 'Left'],
      ['middle', 'Center'],
      ['end', 'Right'],
    ],
  }
  const presetStyles = [
    ['Figure title', { fs: 38, bold: true, align: 'start', color: '#212A43' }, { font: 'inter' }],
    ['Section heading', { fs: 26, bold: true, align: 'start', color: '#402899' }, { font: 'sans' }],
    [
      'Caption',
      { fs: 17, leading: 1.38, align: 'start', color: '#243348' },
      { font: 'serif', vertical: 'top', paraGap: 8 },
    ],
    ['Panel letter', { fs: 30, bold: true, align: 'start', color: '#101725' }, { font: 'sans' }],
    [
      'Sequence',
      { fs: 19, tracking: 0.05, align: 'start', color: '#176856' },
      { font: 'mono', case: 'uppercase' },
    ],
    [
      'Callout',
      { fs: 20, align: 'middle', color: '#3A2D80' },
      {
        font: 'inter',
        background: '#EEEAFB',
        border: '#9886DC',
        borderWidth: 1.5,
        padding: 12,
        radius: 14,
      },
    ],
    [
      'Reference list',
      { fs: 15, align: 'start', color: '#263148' },
      { font: 'sans', vertical: 'top', list: 'number', paraGap: 8 },
    ],
  ]
  const styleKey = 'cellfolio.type.styles.v1'
  let styles = []
  try {
    const source = JSON.parse(localStorage.getItem(styleKey) || '[]')
    if (Array.isArray(source))
      styles = source.filter((v) => Array.isArray(v) && typeof v[0] === 'string').slice(0, 40)
  } catch {}
  const saved = () => localStorage.setItem(styleKey, JSON.stringify(styles))
  const wide = Math.min(520, doc.w * 0.7),
    tall = Math.min(doc.h * 0.5, initial === 'frame' ? 175 : 280)
  const start = target
    ? clone(target)
    : item('text', (doc.w - wide) / 2, (doc.h - tall) / 2, wide, tall, {
        text: initial === 'frame' ? 'Figure caption' : 'Signal transduction',
        fs: Math.min(34, wide * 0.065),
        align: 'middle',
        color: '#26364F',
      })
  T.settings(start, {
    values: {
      ...(!start.typeset
        ? {
            mode: initial,
            font: target ? T.baseFont(start) : 'inter',
          }
        : {}),
    },
  })
  const guides = doc.things.filter((o) => PathStudio.shape(o) && !o.hidden)
  let state = { o: start, guide: initialGuide?.id || '', hide: false },
    page = false,
    marks = true,
    changed = false,
    drawing = null,
    tab = firstTab
  const material = () => guides.find((o) => o.id === state.guide)
  if (initialGuide && !start.flow) T.apply(doc, [start], { action: 'attach' }, initialGuide)
  const history = [],
    future = []
  const ui = L.show({
    name: 'Text studio',
    icon: 'type',
    cls: 'ty-studio',
    toolbar:
      b('undo', 'undo-2', '', 'Undo') +
      b('redo', 'redo-2', '', 'Redo') +
      '<span class="lab-divider"></span>' +
      b('page', 'frame', 'In figure') +
      b('marks', 'baseline', 'Guides', '', 'is-on') +
      b('outlines', 'pen-tool', 'To curves'),
    left:
      '<div class="lab-scroll lab-pad ty-edit"><div class="lab-row"><h3>' +
      (start.flow ? 'Story' : 'Text') +
      '</h3><div class="spacer"></div>' +
      b('all', null, 'Select all') +
      '</div><textarea id="tyText" maxlength="4000" aria-label="Text" spellcheck="true" rows="8"></textarea><div id="tyRange"></div><div id="tyStyles"></div><div id="tyInsert"></div></div>',
    center:
      '<div id="tyHead" class="lab-row scrolling"></div><div id="tyCanvas"></div><div class="lab-row" id="tyInfo"></div>',
    right: '<div id="tyTabs"></div><div id="tySettings" class="lab-scroll lab-pad"></div>',
    bottom: b('fitSize', 'scaling', 'Fit type') + b('fitHeight', 'move-vertical', 'Fit frame'),
    accept: target ? 'Apply text' : 'Add text',
  })
  const { query: q, all } = ui
  const input = q('#tyText')
  const canvas = q('#tyCanvas')
  input.value = start.text
  if (!target) input.select()
  ui.dirty = () => changed
  const select = (key, label, v, options = choices[key]) => f(key, label, v, 'select', { choices: options })
  const number = (key, label, v, min, max, step = 'any') =>
    f(key, label, Math.round(v * 10000) / 10000, 'number', { min, max, step })
  const check = (key, label, v) => f(key, label, v, 'check')
  const color = (key, label, v) => f(key, label, v, 'color')
  const choice = (k, label) => select('t.' + k, label, state.o.typeset[k], choices[k])
  const amount = (k, label, ...bounds) =>
    number('t.' + k, label, state.o.typeset[k], ...(bounds.length ? bounds : T.sizes[k]))
  const bool = (k, label) => check('t.' + k, label, state.o.typeset[k])
  const paint = (k, label, def) =>
    '<div class="lab-row ty-swatch">' +
    check('on.' + k, label, !!state.o.typeset[k]) +
    '<div class="spacer"></div>' +
    color('t.' + k, label, state.o.typeset[k] || def) +
    '</div>'
  const fieldVals = (el) =>
    el.type === 'checkbox'
      ? el.checked
      : el.type === 'number' || el.type === 'range'
        ? Number(el.value)
        : el.value
  const snap = () => ({ ...state, o: clone(state.o), range: [input.selectionStart, input.selectionEnd] })
  function put(a) {
    state = a
    input.value = state.o.text
    if (a.range) input.setSelectionRange(...a.range)
  }
  let coalesce = '',
    lastTime = 0
  function edit(fn, key = '', refresh = true) {
    const old = snap()
    try {
      fn(state.o)
      const now = performance.now()
      if (!key || key !== coalesce || now - lastTime > 650) history.push(old)
      if (history.length > 60) history.shift()
      coalesce = key
      lastTime = now
      future.length = 0
      changed = true
      if (refresh) render()
      else preview()
    } catch (error) {
      put(old)
      render()
      ui.check(error)
    }
  }
  const span = () => {
    const a = input.selectionStart,
      b = input.selectionEnd
    return a === b ? { start: 0, end: input.value.length } : { start: a, end: b }
  }
  function rangeControls() {
    const o = state.o,
      u = TypeStyles.visual(o),
      { start, end } = span(),
      n = end - start
    const style = u.styles[start] || {}
    const active = (bit) => n && u.flags.slice(start, end).every((v) => v & bit)
    const buttons = [
      ['bold', 'bold', 'Bold', 1],
      ['italic', 'italic', 'Italic', 2],
      ['underline', 'underline', 'Underline', 4],
      ['super', 'superscript', 'Superscript', 8],
      ['sub', 'subscript', 'Subscript', 16],
    ]
    const group = buttons
      .map(([k, g, title, bit]) => b('mark:' + k, g, '', title, active(bit) ? 'is-on' : ''))
      .join('')
    const family = [['', 'Frame font'], ...faces]
    q('#tyRange').innerHTML =
      '<div class="lab-row"><h4>' +
      (input.selectionStart === input.selectionEnd ? 'All text' : n + ' selected') +
      '</h4><div class="spacer"></div>' +
      b('clear', 'remove-formatting', 'Clear') +
      '</div><div class="lab-row ty-marks">' +
      group +
      b(
        'mark:strike',
        'strikethrough',
        '',
        'Strikethrough',
        (style.strike ?? o.typeset.strike) ? 'is-on' : '',
      ) +
      '</div>' +
      both(
        color('s.color', 'Ink', style.color || o.color),
        color('s.highlight', 'Highlight', style.highlight || o.typeset.highlight || '#FCE097'),
      ) +
      section(
        'Character settings',
        select('s.font', 'Typeface', style.font || '', family) +
          select('s.case', 'Case', style.case || '', [['', 'Frame case'], ...choices.case]) +
          both(
            number('s.scale', 'Scale', style.scale ?? 1, 0.1, 10),
            number('s.baseline', 'Raise (em)', style.baseline ?? 0, -4, 4),
          ) +
          number('s.tracking', 'Spacing (em)', style.tracking ?? o.tracking ?? 0, -0.2, 1.5) +
          b('clearMark', 'eraser', 'Reset character style'),
        false,
      )
    icons()
  }
  function styleControls() {
    const opts = [['', 'Choose a style'], ...styles.concat(presetStyles).map(([v], i) => [i, v])]
    q('#tyStyles').innerHTML =
      (doc.typeStyles?.length
        ? '<h4>Project styles</h4><div class="lab-row"><select data-bind="book" aria-label="Apply a project style">' +
          list(
            [
              ['', 'Apply to text…'],
              ...doc.typeStyles.map((s) => [s.id, (s.kind === 'paragraph' ? '¶ ' : 'A ') + s.name]),
            ],
            '',
          ) +
          '</select></div>'
        : '') +
      '<h4>Local presets</h4><div class="lab-row"><select id="tyPreset" data-bind="style" aria-label="Paragraph style">' +
      list(opts, '') +
      '</select>' +
      b('saveStyle', 'bookmark-plus', '', 'Save paragraph style') +
      (styles.length ? b('deleteStyle', 'trash-2', '', 'Delete saved style') : '') +
      '</div>'
    const glyphs = [
      'α',
      'β',
      'γ',
      'δ',
      'ε',
      'ζ',
      'θ',
      'λ',
      'μ',
      'π',
      'σ',
      'τ',
      'φ',
      'χ',
      'ψ',
      'ω',
      'Δ',
      'Σ',
      'Ω',
      '±',
      '×',
      '÷',
      '−',
      '≈',
      '≠',
      '≤',
      '≥',
      '∞',
      '∑',
      '∂',
      '√',
      '∇',
      '·',
      '°',
      'Å',
      '′',
      '″',
      '↑',
      '↓',
      '←',
      '→',
      '⇌',
      '↔',
      '…',
      '•',
      '†',
      '‡',
      '⊕',
    ]
    q('#tyInsert').innerHTML = section(
      'Insert symbol',
      '<div class="ty-glyphs">' +
        glyphs
          .map((v, i) => b('insert:' + i, null, v, 'Insert ' + v, '', 'data-glyph="' + v + '"'))
          .join('') +
        '</div>' +
        b(
          'symbols',
          'search',
          'All symbols & units',
          'Search characters by name or number',
          '',
          'id="tySymbol"',
        ),
      true,
    )
    icons()
  }
  const warpTools = PathStudio.warpTools
  let warpPoint = [0, 0]
  function warpPanel(v) {
    const types = [['none', 'None'], ...Object.entries(warpTools.names)]
    let out = select('warp.type', 'Warp letters', v?.type || 'none', types)
    if (!v)
      return (
        out +
        help(
          'Choose a shape for the letter outlines. Keep editing the words and character styles in this window.',
        )
      )
    if (v.mesh) {
      const m = v.mesh
      const grid = warpTools.handles(v.type, m)
      if (!grid.some(([r, c]) => r === warpPoint[0] && c === warpPoint[1])) warpPoint = [0, 0]
      const [r, c] = warpPoint
      const sizes = Array.from({ length: 8 }, (_, i) => '' + (i + 2))
      if (warpTools.canResize(v.type))
        out += both(
          select('warp.rows', 'Rows', m.length, sizes),
          select('warp.cols', 'Columns', m[0].length, sizes),
        )
      out +=
        select(
          'warp.point',
          'Control',
          r + '-' + c,
          grid.map(([i, j]) => [i + '-' + j, 'Row ' + (i + 1) + ', column ' + (j + 1)]),
        ) +
        both(
          number('warp.x', 'X (%)', 100 * m[r][c][0], -1000, 1000),
          number('warp.y', 'Y (%)', 100 * m[r][c][1], -1000, 1000),
        ) +
        both(b('warpPoint', 'undo-2', 'Reset point'), b('warpGrid', 'grid-3x3', 'Reset grid'))
      out += help(
        'Drag a control in the preview. Switch on Guides to see the grid. The same warp applies when the text changes.',
      )
    } else {
      out += f('warp.amount', 'Amount', v.amount, 'range', { min: -1.5, max: 1.5, step: 0.01 })
    }
    out += check('warp.flip', 'Transpose axes', v.flip)
    if (!warpTools.canResize(v.type))
      out += b('warpFit', 'grid-3x3', 'Refine as a smooth mesh', '', 'ty-wide')
    return out + b('warpClear', 'rotate-ccw', 'Remove warp', '', 'ty-wide')
  }
  function changeWarp(k, v, key, refresh = true) {
    if (k === 'point') {
      warpPoint = v.split('-').map(Number)
      inspect()
      return preview()
    }
    edit(
      (o) => {
        const w = o.typeset.warp
        if (k === 'type' && v === 'none') {
          delete o.typeset.warp
          return
        }
        let change = { [k]: v }
        if (k === 'rows' || k === 'cols') {
          change = {
            gridSize: [
              k === 'rows' ? Number(v) : w.mesh.length,
              k === 'cols' ? Number(v) : w.mesh[0].length,
            ],
          }
          warpPoint = [0, 0]
        }
        if (k === 'x' || k === 'y' || k === 'reset')
          change = {
            handles: [{ row: warpPoint[0], column: warpPoint[1], [k]: k === 'reset' ? true : v / 100 }],
          }
        if (k === 'type') warpPoint = [0, 0]
        o.typeset.warp = LetterWarp.edit(w, change)
      },
      key,
      refresh,
    )
  }
  function warpControls(o, warp, z) {
    const w = o.typeset.warp,
      m = w.mesh
    if (!m) return ''
    const world = warp.world
    const lines = warpTools.lines(w.type, m, warp.map)
    if (w.type === 'envelope') {
      for (const row of [m[0], m[3], m.map((r) => r[0]), m.map((r) => r[3])])
        lines.push(row.slice(0, 2), row.slice(-2))
    }
    const dots = warpTools.handles(w.type, m).map(([i, j]) => {
      const [x, y] = world(m[i][j])
      const hot = warpPoint[0] === i && warpPoint[1] === j
      return (
        '<circle class="ty-handle ty-warp' +
        (hot ? ' active' : '') +
        '" data-knob="grid-' +
        i +
        '-' +
        j +
        '" r="' +
        z * (hot ? 6.5 : 5.5) +
        '" cx="' +
        x +
        '" cy="' +
        y +
        '"/>'
      )
    })
    return (
      '<g class="ty-guides">' +
      lines
        .map((line) => '<polyline points="' + line.map((p) => world(p).join(',')).join(' ') + '"/>')
        .join('') +
      '</g>' +
      dots.join('')
    )
  }

  const B = T.curves
  let editing = false,
    selected = 'anchor',
    linked = true,
    keepNodes = 48
  const editingCurve = () => editing && tab === 'layout' && state.o.typeset.mode !== 'frame'
  const focusCurve = () => {
    if (!editingCurve()) return
    page = false
    marks = true
    canvas.focus({ preventScroll: true })
  }
  function selection(o, info = B.detail(o)) {
    const { nodes, closed } = info
    const n = nodes.length - (closed ? 1 : 0)
    state.node = Math.min(state.node ?? Math.floor((n - 1) / 2), n - 1)
    const i = state.node
    if (!closed && ((i === 0 && selected === 'in') || (i === n - 1 && selected === 'out')))
      selected = 'anchor'
    const a = nodes[i],
      left = closed && i === 0 ? nodes.at(-1) : a
    const at = selected === 'in' ? left : a,
      k = { anchor: 0, in: 2, out: 4 }[selected]
    const xy = k ? [at[0] + at[k], at[1] + at[k + 1]] : a.slice(0, 2)
    return { i, n, closed, a, left, xy }
  }
  function curvePanel(o) {
    const info = B.detail(o)
    const exit = b('curve:done', 'check', 'Done editing points', '', 'ty-wide')
    if (info.requiresSimplify) {
      const simple = B.reduce(o, o.typeset.points, keepNodes)
      return (
        exit +
        help(
          'This baseline has ' +
            info.samples +
            ' sampled positions. Simplify a copy to edit its points. You can undo this change.',
        ) +
        number('point.count', 'Maximum points', keepNodes, 2, B.limit, 1) +
        help(
          'At most ' +
            Math.ceil(simple.error * 100) / 100 +
            ' px from the original samples to the new line segments.',
        ) +
        b('curve:simplify', 'spline', 'Use ' + simple.nodes.length + ' points', '', 'ty-wide')
      )
    }
    const { nodes, closed } = info
    const { i, n, xy } = selection(o, info)
    const possible = [['anchor', 'Point']]
    if (closed || i > 0) possible.push(['in', 'In'])
    if (closed || i < n - 1) possible.push(['out', 'Out'])
    const pair = (a, b) => '<div class="lab-row ty-pair">' + a + b + '</div>'
    const disabled = (test) => (test ? 'disabled' : '')
    return (
      exit +
      '<div class="lab-row ty-index">' +
      b('curve:prev', 'chevron-left', '', 'Previous point') +
      select(
        'point.index',
        'Point',
        i,
        nodes.slice(0, n).map((_, k) => [k, k + 1 + ' of ' + n]),
      ) +
      b('curve:next', 'chevron-right', '', 'Next point') +
      '</div>' +
      pair(b('curve:smooth', 'spline', 'Smooth'), b('curve:corner', 'corner-left-up', 'Corner')) +
      pair(
        b(
          'curve:split',
          'plus',
          'Insert',
          'Insert a point halfway along the adjacent segment',
          '',
          disabled(nodes.length >= B.limit),
        ),
        b('curve:delete', 'trash-2', 'Delete', 'Delete this point', '', disabled(n <= 2)),
      ) +
      '<div class="ty-which">' +
      L.toggle('part:', possible, selected) +
      '</div>' +
      both(
        number('point.x', 'X (%)', 100 * xy[0], -1200, 1200),
        number('point.y', 'Y (%)', 100 * xy[1], -1200, 1200),
      ) +
      check('point.link', 'Link tangents', linked) +
      help(
        'Drag a point or its handle. Double-click the line to add a point. Use arrows to move by 1 px, Shift for 10 px. Hold Option or Alt to move a handle independently.',
      ) +
      (info.mode !== 'path' ? help('Your first edit turns this preset into a custom curve.') : '')
    )
  }
  function curveEdit(opts, key = '') {
    const selectedIndex = opts.index
    focusCurve()
    edit((o) => {
      T.apply(doc, [o], { action: 'baseline', baseline: opts })
      if (opts.action === 'split') state.node = selectedIndex + 1
      if (opts.action === 'delete') state.node = Math.max(0, selectedIndex - 1)
      if (opts.action !== 'move') selected = 'anchor'
    }, key)
  }
  function curveAction(k) {
    if (k === 'edit' || k === 'done') {
      editing = k === 'edit'
      selected = 'anchor'
      inspect()
      focusCurve()
      q('#tySettings').scrollTop = 0
      return preview()
    }
    if (!editingCurve()) return
    if (k === 'simplify') return curveEdit({ action: 'simplify', count: keepNodes })
    const { i, n, closed } = selection(state.o)
    if (k === 'prev' || k === 'next') {
      state.node = (i + (k === 'next' ? 1 : -1) + n) % n
      selected = 'anchor'
      focusCurve()
      return render()
    }
    const index = k === 'split' && !closed && i === n - 1 ? i - 1 : i
    curveEdit({ action: k, index })
  }
  function editCoordinates(k, value) {
    if (k === 'count') {
      if (Number.isInteger(value) && value >= 2 && value <= B.limit) keepNodes = value
      return inspect()
    }
    if (k === 'link') {
      linked = value
      return
    }
    const { i, xy } = selection(state.o)
    if (k === 'index') {
      state.node = Number(value)
      selected = 'anchor'
      focusCurve()
      return render()
    }
    xy[k === 'x' ? 0 : 1] = value / 100
    curveEdit(
      { action: 'move', index: i, handle: selected, to: xy, smooth: linked },
      'coord-' + i + selected + k,
    )
  }
  function curveOverlay(o, info, v) {
    if (!info?.nodes) return ''
    const { nodes } = info
    const { i, n, a, left, closed } = selection(o, info)
    const w = o.w,
      h = o.h,
      x = w * a[0],
      y = h * a[1]
    const path = B.svg(nodes, w, h)
    let out = `<path d="${path}" class="ty-line"/><path d="${path}" class="ty-add" data-curve="insert"/>`
    const size = Math.max(3, Math.min(5.4, 6 - 0.04 * n)) * v
    for (let j = 0; j < n; j++) {
      const p = nodes[j],
        r = j === i ? 6.2 * v : size
      out += `<rect class="ty-handle ty-anchor ${i === j ? 'active' : ''}" x="${p[0] * w - r}" y="${p[1] * h - r}" rx="${r * 0.27}" width="${2 * r}" height="${2 * r}" data-knob="pt-${j}-anchor"><title>Point ${j + 1}</title></rect>`
    }
    for (const side of ['in', 'out']) {
      const k = side === 'in' ? 2 : 4,
        pt = k === 2 ? left : a
      if (!closed && (side === 'in' ? i === 0 : i === n - 1)) continue
      const u = x + w * pt[k],
        z = y + h * pt[k + 1]
      if (Math.hypot(u - x, z - y) < v * 5) continue
      out += `<line class="ty-arm" x1="${x}" y1="${y}" x2="${u}" y2="${z}"/><circle class="ty-handle ty-tangent ${selected === side ? 'active' : ''}" cx="${u}" cy="${z}" r="${v * 4.8}" data-knob="pt-${i}-${side}"><title>${side === 'in' ? 'Incoming' : 'Outgoing'} handle</title></circle>`
    }
    return out
  }
  function curveBounds(o, info, view, bounds) {
    const [l, t, w, h] = bounds
    let x = l,
      y = t,
      u = l + w,
      z = t + h
    const grow = (a, b, r = 0) => {
      x = Math.min(x, a - r)
      u = Math.max(u, a + r)
      y = Math.min(y, b - r)
      z = Math.max(z, b + r)
    }
    for (const [a, b, c, d, e, f] of info.nodes || []) {
      grow(a * o.w, b * o.h)
      grow((a + c) * o.w, (b + d) * o.h)
      grow((a + e) * o.w, (b + f) * o.h)
    }
    for (const g of view.glyphs) grow(g.x, g.y, Math.max(g.fs, g.width) * 1.12)
    return [x, y, u - x, z - y]
  }

  function inspect() {
    const o = state.o,
      t = o.typeset,
      frame = t.mode === 'frame',
      curve = t.mode === 'path'
    if (frame) editing = false
    canvas.tabIndex = editingCurve() ? 0 : -1
    if (editingCurve())
      canvas.setAttribute(
        'aria-label',
        'Edit the text baseline. Use the arrow keys to move the selected point.',
      )
    else canvas.removeAttribute('aria-label')
    const modes = choices.mode.filter(([k]) => k !== 'path' || t.points || state.guide)

    q('#tyTabs').innerHTML = L.toggle(
      'tab:',
      [
        ['layout', 'Layout'],
        ['type', 'Type'],
        ['paint', 'Style'],
        ['warp', 'Warp'],
      ],
      tab,
    )
    const layout =
      (o.flow
        ? help('Linked frame ' + (o.flow.order + 1) + '. Unlink the story to put the letters on a curve.')
        : select('t.mode', 'Layout', t.mode, modes)) +
      (!frame ? b('curve:edit', 'pen-tool', 'Edit baseline points', '', 'ty-wide') : '') +
      both(number('f.w', 'Width', o.w, 1, 50000), number('f.h', 'Height', o.h, 1, 50000)) +
      both(
        select('f.align', 'Align', o.align || 'middle', choices.align),
        frame ? choice('vertical', 'Vertical') : choice('fit', 'Fit'),
      ) +
      (frame
        ? both(amount('padding', 'Inset'), amount('columns', 'Columns', 1, 12, 1)) +
          (t.columns > 1 ? amount('gutter', 'Column gap') : '') +
          both(bool('justify', 'Justify'), bool('clip', 'Hide overflow')) +
          section(
            'Paragraph',
            both(amount('indent', 'First line'), amount('paraGap', 'After')) +
              both(choice('list', 'List'), amount('first', 'Starts at', 0, 9999, 1)) +
              (t.list === 'none' ? amount('drop', 'Drop cap lines', 0, 6, 1) : ''),
            true,
          )
        : (t.mode === 'arc'
            ? both(amount('sweep', 'Sweep (°)'), amount('rotation', 'Start turn (°)'))
            : !curve
              ? both(
                  amount('bend', 'Bend'),
                  t.mode === 'wave' ? amount('cycles', 'Cycles') : amount('padding', 'Inset'),
                )
              : '') +
          both(amount('start', 'From'), amount('end', 'To')) +
          both(amount('offset', 'Offset'), amount('tilt', 'Tilt (°)')) +
          both(bool('reverse', 'Reverse'), bool('upright', 'Upright')) +
          bool('clip', 'Hide overflow') +
          help('Drag the round handles to change the usable part of the baseline.')) +
      (!o.flow
        ? section(
            'Follow a shape or line',
            guides.length
              ? select('guide', 'Source', state.guide, [
                  ['', 'Choose a curve'],
                  ...guides.map((g, i) => [
                    g.id,
                    i + 1 + ' · ' + (g.layerName || g.parametric?.type || g.kind),
                  ]),
                ]) +
                  (state.guide && !material()?.locked
                    ? check('hide', 'Hide source when applied', state.hide)
                    : '') +
                  b('attach', 'spline', 'Fit to curve', '', 'ty-wide') +
                  help('Uses a copy of the curve. Editing the original later leaves the letters in place.')
              : help('Add a line, curve or shape to the canvas to use it as a baseline.'),
            curve || !!state.guide,
          )
        : '')
    const type =
      choice('font', 'Frame typeface') +
      both(
        number('f.fs', 'Size', o.fs, 0.1, 5000),
        number('f.leading', 'Line height', o.leading ?? 1.25, 1, 2.5),
      ) +
      both(
        number('f.tracking', 'Spacing (em)', o.tracking ?? 0, -0.1, 0.5),
        amount('baseline', 'Raise (em)'),
      ) +
      both(
        number('f.glyphWidth', 'Width (%)', o.glyphWidth ?? 100, 1, 10000),
        number('f.slant', 'Slant (°)', o.slant ?? 0, -89, 89),
      ) +
      choice('case', 'Capitalization') +
      both(bool('kern', 'Kerning'), bool('strike', 'Strike')) +
      help(
        'Select text in the editor to change just those letters. Numbers in em units scale with the type size.',
      ) +
      (!o.flow ? b('plain', 'type', 'Use simple text…', '', 'ty-wide') : '')
    const style =
      color('f.color', 'Default text', o.color) +
      paint('highlight', 'Highlight', '#FFF0B7') +
      paint('outline', 'Letter outline', '#23669B') +
      (t.outline ? amount('outlineWidth', 'Outline width') : '') +
      section(
        'Frame',
        paint('background', 'Fill', '#EFF3FC') +
          paint('border', 'Border', '#7986A7') +
          both(amount('borderWidth', 'Border width'), amount('radius', 'Corner radius')),
        true,
      ) +
      section(
        'Position',
        both(number('f.x', 'X', o.x, -50000, 50000), number('f.y', 'Y', o.y, -50000, 50000)) +
          number('f.rot', 'Rotation (°)', o.rot || 0, -36000, 36000),
      )
    unfold(
      q('#tySettings'),
      editingCurve()
        ? curvePanel(o)
        : tab === 'layout'
          ? layout
          : tab === 'type'
            ? type
            : tab === 'warp'
              ? warpPanel(t.warp)
              : style,
    )
    q('#tyHead').innerHTML =
      '<select data-bind="t.font" aria-label="Font">' +
      list(faces, t.font) +
      '</select><input data-bind="f.fs" title="Font size" aria-label="Font size" type="number" step="any" min=".1" max="5000" value="' +
      Math.round(o.fs * 100) / 100 +
      '">' +
      '<input data-bind="f.color" title="Text color" aria-label="Text color" type="color" value="' +
      esc(o.color) +
      '">' +
      '<span class="lab-divider"></span>' +
      ['start', 'middle', 'end']
        .map((k, i) =>
          b(
            'align:' + k,
            ['align-left', 'align-center', 'align-right'][i],
            '',
            choices.align[i][1],
            (o.align || 'middle') === k ? 'is-on' : '',
          ),
        )
        .join('')
    q('[data-cmd=fitHeight]').disabled = !frame
    icons()
  }

  function draft() {
    const o = state.o
    const wrapping = Artboards.items(doc).some((v) => v.wrapRule || v.textPin)
    const edit = Artboards.items(doc).map((v) =>
      v === target
        ? clone(o)
        : o.flow && v.flow?.id === o.flow.id
          ? clone(v)
          : state.hide && v === material()
            ? { ...v, hidden: true }
            : wrapping
              ? clone(v)
              : v,
    )
    const temp = Artboards.replaceItems(doc, edit)
    if (!target) temp.things.push(clone(o))
    if (o.flow || wrapping) T.refresh(temp, doc)
    return temp
  }
  let stage
  function preview() {
    const full =
      state.o.flow || page || Artboards.items(doc).some((v) => v.wrapRule || v.textPin) ? draft() : null
    const o = full?.things.find((v) => v.id === state.o.id) || state.o
    const t = o.typeset,
      view = T.layout(o)
    const empty = !input.value.trim()
    ui.acceptEl.disabled = empty
    q('[data-cmd=undo]').disabled = !history.length
    q('[data-cmd=redo]').disabled = !future.length
    q('[data-cmd=page]').classList.toggle('is-on', page)
    q('[data-cmd=marks]').classList.toggle('is-on', marks)
    if (page) {
      canvas.innerHTML = svgDoc(full)
      canvas.classList.add('ty-all')
    } else {
      canvas.classList.remove('ty-all')
      const w = o.w,
        h = o.h
      const warp = LetterWarp.prepare(o, view.glyphs)
      const curve = editingCurve() ? B.detail(o) : null
      const extent = warp ? warp.bounds() : [0, 0, w, h]
      const [left, top, width, height] = curve ? curveBounds(o, curve, view, extent) : extent
      const v =
        drawing?.v ||
        Math.max(
          width / Math.max(180, canvas.clientWidth - 70),
          height / Math.max(180, canvas.clientHeight - 70),
        )
      const pad = Math.max(22 * v, 2)
      let glyphs = T.draw(o, 'ty-live')
      if (full?.things.some((v) => TextPins.location(v)?.frame === o.id)) {
        const [x, y] = TextWrap.fromWorld(o, [0, 0])
        const [a, b] = PlaneStudio.centerOffset(o, [1, 0], true)
        const [c, d] = PlaneStudio.centerOffset(o, [0, 1], true)
        const artwork = Insets.bind(full.things).filter((v) => TextPins.location(v)?.frame === o.id)
        glyphs +=
          '<g transform="matrix(' +
          [a, b, c, d, x, y].join(' ') +
          ')">' +
          artwork.map((v) => svgThing(v, false)).join('') +
          '</g>'
      }
      const grip = (x, y, k) =>
        '<circle class="ty-handle" data-knob="' + k + '" cx="' + x + '" cy="' + y + '" r="' + v * 7 + '"/>'
      const guide = view.path
        ? '<polyline points="' + view.path.data.map((p) => p.join(',')).join(' ') + '"/>'
        : Array.from({ length: t.columns }, (_, i) => {
            const width = Math.max(1, (w - 2 * t.padding - (t.columns - 1) * t.gutter) / t.columns)
            return (
              '<rect x="' +
              (t.padding + i * (width + t.gutter)) +
              '" y="' +
              t.padding +
              '" width="' +
              width +
              '" height="' +
              Math.max(0, h - t.padding * 2) +
              '"/>'
            )
          }).join('')
      const handles = view.path
        ? ['start', 'end']
            .map((k) => {
              const p = view.path.at(view.path.length * t[k])
              return grip(p.x, p.y, k)
            })
            .join('')
        : ''
      const box = drawing?.box || [left - pad, top - pad, width + 2 * pad, height + 2 * pad].join(' ')
      canvas.innerHTML =
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' +
        box +
        '"><rect width="' +
        w +
        '" height="' +
        h +
        '" fill="' +
        (doc.paper || '#ffffff') +
        '"/>' +
        (marks && !curve?.nodes ? '<g class="ty-guides">' + guide + '</g>' : '') +
        glyphs +
        (marks
          ? curve
            ? curveOverlay(o, curve, v)
            : tab === 'warp' && warp
              ? warpControls(o, warp, Math.max(v, width / Math.max(260, canvas.clientWidth)))
              : handles + grip(w, h, 'corner')
          : '') +
        '</svg>'
      stage = { box, view, warp, v, curve }
    }
    const n = input.value.length
    const line = view.path
      ? Math.round(view.path.length) + ' px baseline · ' + Math.round(view.scale * 100) + '% size'
      : view.visible + ' of ' + view.rows + ' lines'
    const range = o.flow
      ? ' · Frame ' + (o.flow.order + 1) + ' · ' + (o.flow.to - o.flow.from) + ' here'
      : ''
    q('#tyInfo').innerHTML =
      '<span>' +
      Math.round(o.w) +
      ' × ' +
      Math.round(o.h) +
      ' px</span><div class="spacer"></div><span>' +
      line +
      '</span>'
    const msg = empty
      ? 'Enter some text.'
      : view.missing.length
        ? 'System fallback for ' + view.missing.slice(0, 8).join(' ')
        : view.overflow
          ? t.clip || o.flow
            ? 'Text hidden. Increase the frame or fit the type.'
            : 'Text exceeds the frame. Fit the type or resize.'
          : n +
            ' characters' +
            range +
            (!page && marks && tab !== 'warp'
              ? editingCurve()
                ? ' · Editing baseline'
                : ' · Drag the corner to resize'
              : '')
    ui.message(msg, !!(empty || view.missing.length || view.overflow))
  }
  function render() {
    if (input.value !== state.o.text) input.value = state.o.text
    inspect()
    rangeControls()
    preview()
  }
  function insertCharacters(text) {
    const start = input.selectionStart,
      end = input.selectionEnd
    let ok = false
    edit((o) => {
      T.apply(doc, [o], { action: 'insert', start, end, text })
      ok = true
    })
    if (ok) {
      input.focus({ preventScroll: true })
      input.setSelectionRange(start + text.length, start + text.length)
      rangeControls()
    }
    return ok
  }
  function setRange(args) {
    if (!state.o.text) return
    edit((o) => T.range(o, { ...span(), ...args }))
    input.focus({ preventScroll: true })
  }
  function mark(k) {
    if (!state.o.text) return
    const u = TypeStyles.visual(state.o),
      { start, end } = span(),
      n = { bold: 1, italic: 2, underline: 4, super: 8, sub: 16 }[k]
    const on = n
      ? u.flags.slice(start, end).every((v) => v & n)
      : (u.styles[start]?.strike ?? state.o.typeset.strike)
    if (n === 8 || n === 16) setRange({ script: on ? 'normal' : k })
    else if (k === 'strike') setRange({ style: { strike: !on } })
    else setRange({ [k]: !on })
  }
  const hist = (next) => {
    const l = next ? future : history
    if (!l.length) return
    ;(next ? history : future).push(snap())
    coalesce = ''
    put(l.pop())
    render()
  }
  function apply(action, a = {}) {
    const d = draft()
    const o = d.things.find((v) => v.id === state.o.id)
    const layers = action ? T.apply(d, [o], { ...a, action }) : [o]
    L.accept(
      d,
      layers.map((k) => k.id),
    )
  }
  function attach() {
    const guide = material()
    if (!guide) throw Error('Choose a shape or line first.')
    edit((o) => T.apply(doc, [o], { action: 'attach' }, guide))
  }
  ui.action = (cmd, btn) => {
    const [key, v] = cmd.split(':')
    if (key === 'undo' || key === 'redo') return hist(key === 'redo')
    if (key === 'marks' || key === 'page') {
      if (key === 'page') page = !page
      else {
        page = false
        marks = !marks
      }
      return preview()
    }
    if (key === 'curve') return curveAction(v)
    if (key === 'part') {
      selected = v
      focusCurve()
      return render()
    }
    if (key === 'warpPoint') return changeWarp('reset', true)
    if (key === 'warpGrid') {
      const m = state.o.typeset.warp.mesh
      return changeWarp('mesh', PathStudio.defaultMesh(m.length, m[0].length))
    }
    if (key === 'warpClear') return changeWarp('type', 'none')
    if (key === 'warpFit') {
      warpPoint = [2, 2]
      return changeWarp('gridSize', [5, 5])
    }
    if (key === 'tab') {
      tab = v
      inspect()
      return preview()
    }
    if (key === 'all') {
      input.focus()
      input.select()
      return rangeControls()
    }
    if (key === 'mark') return mark(v)
    if (key === 'clear') return setRange({ clear: true })
    if (key === 'clearMark')
      return setRange({ style: Object.fromEntries(T.markKeys.map((k) => [k, null])) })
    if (key === 'symbols') {
      const begin = input.selectionStart,
        end = input.selectionEnd
      const value = input.value
      const origin = state.o
      const position = Math.min(begin, value.length - 1)
      const ranges = T.info(origin)
      const restore = () => {
        if (!input.isConnected || value !== input.value || state.o !== origin) return false
        input.focus({ preventScroll: true })
        input.setSelectionRange(begin, end)
        return true
      }
      return CharacterPicker.open({
        font: ranges.styles[position]?.font || origin.typeset.font,
        bold: !!(ranges.flags[position] & 1),
        remaining: 4000 - value.length + end - begin,
        onCancel: restore,
        onInsert(text) {
          if (!restore()) return false
          return insertCharacters(text)
        },
      })
    }
    if (key === 'insert') return insertCharacters(btn.dataset.glyph)
    if (key === 'align') return edit((o) => T.settings(o, { format: { align: v } }))
    if (key === 'attach') return attach()
    if (key === 'fitSize' || key === 'fitHeight')
      return edit((o) => T.fit(o, key === 'fitHeight' ? 'height' : 'size'))
    if (key === 'saveStyle')
      return ui.overlay(
        'Save a text style',
        f('name', 'Name', '', 'text', { maxlength: 60 }) +
          help(
            'Saves the frame’s type and paragraph settings on this device. Individual character changes stay with the text.',
          ),
        'Save',
        (el) => {
          const name = el.querySelector('input').value.trim()
          if (!name) throw Error('Enter a style name.')
          const o = state.o,
            {
              mode,
              marks,
              points,
              pathNodes,
              start,
              end,
              bend,
              cycles,
              offset,
              sweep,
              rotation,
              tilt,
              fit,
              reverse,
              upright,
              ...values
            } = o.typeset
          const {
            color,
            fs,
            bold = false,
            italic = false,
            underline = false,
            leading = 1.25,
            tracking = 0,
            glyphWidth = 100,
            slant = 0,
            align = 'middle',
          } = o
          styles = [
            [
              name,
              { color, fs, bold, italic, underline, leading, tracking, glyphWidth, slant, align },
              values,
            ],
            ...styles.filter((v) => v[0] !== name),
          ].slice(0, 40)
          saved()
          styleControls()
        },
      )
    if (key === 'deleteStyle')
      return ui.overlay(
        'Delete a text style',
        select(
          'drop',
          'Saved styles',
          0,
          styles.map(([v], i) => [i, v]),
        ),
        'Delete',
        (el) => {
          styles.splice(+el.querySelector('select').value, 1)
          saved()
          styleControls()
        },
        'trash-2',
      )
    if (key === 'plain')
      return ui.overlay(
        'Use simple text?',
        help(
          'This removes the advanced frame, character colors and path. Emphasis and scripts remain editable.',
        ),
        'Use simple text',
        () => apply('plain'),
      )
    if (key === 'outlines')
      return ui.overlay(
        'Convert letters to curves',
        help(
          'Creates editable vector letters. Backgrounds, highlights and decorations stay with the original text.',
        ) +
          check('keep', 'Keep the text frame', true) +
          check('separate', 'Separate individual letters', false),
        'Create curves',
        (el) =>
          apply('outlines', {
            keep: el.querySelector('[data-bind=keep]').checked,
            separate: el.querySelector('[data-bind=separate]').checked,
          }),
        'pen-tool',
      )
    if (key === 'accept') apply()
  }
  ui.field = (key, el, event) => {
    if (el.closest('#labOverlay')) return
    const [prefix, k] = key.split('.')
    const value = fieldVals(el)
    if (prefix === 'warp' && k === 'amount' && event === 'input') return changeWarp(k, value, key, false)
    if (event === 'input') return
    if (prefix === 'point') {
      if (el.type === 'number' && !Number.isFinite(el.valueAsNumber)) return inspect()
      return editCoordinates(k, value)
    }
    if (prefix === 'warp') {
      if (k === 'amount' && state.o.typeset.warp?.amount === value) return
      if (el.type === 'number' && !Number.isFinite(el.valueAsNumber)) return inspect()
      return changeWarp(k, value, key)
    }
    if (prefix === 'guide') {
      state.guide = value
      state.hide = false
      inspect()
      preview()
      return
    }
    if (prefix === 'hide') {
      state.hide = value
      preview()
      return
    }
    if (prefix === 'book') {
      const id = el.value
      el.value = ''
      if (id && state.o.text)
        edit((o) => TypeStyles.range(o, TypeStyles.definitions(doc.typeStyles), { ...span(), id }))
      return
    }
    if (prefix === 'style') {
      if (value === '') return
      const [, format, values] = styles.concat(presetStyles)[Number(value)]
      edit((o) => T.settings(o, { format, values }))
      el.value = ''
      return
    }
    if (prefix === 's') return setRange({ style: { [k]: value === '' ? null : value } })
    if (prefix === 'on') {
      const paint = q('[data-bind="t.' + k + '"]').value
      return edit((o) => T.settings(o, { values: { [k]: value ? paint : null } }))
    }
    if (prefix === 't' || prefix === 'f')
      return edit((o) => {
        if (k === 'mode' && value === 'path' && !o.typeset.points)
          T.apply(doc, [o], { action: 'attach' }, material())
        else {
          const was = o.typeset.mode
          T.settings(o, { [prefix === 't' ? 'values' : 'format']: { [k]: value } })
          if (k === 'mode' && was === 'frame' && value !== 'frame' && o.h < 3 * o.fs) {
            const h = Math.min(5000, Math.max(o.h, o.w * 0.53, 3 * o.fs))
            o.y -= (h - o.h) / 2
            o.h = h
          }
        }
      }, key)
  }
  ui.keys = (e) => {
    if (drawing) {
      if (e.key === 'Escape') {
        e.preventDefault()
        cancelDrag()
      }
      return
    }
    if (
      e.target === canvas &&
      editingCurve() &&
      !page &&
      marks &&
      stage?.curve?.nodes &&
      !e.ctrlKey &&
      !e.metaKey
    ) {
      const offset = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
      if (offset) {
        e.preventDefault()
        const index = state.node
        return curveEdit(
          {
            action: 'move',
            index,
            handle: selected,
            delta: offset.map((n) => n * (e.shiftKey ? 10 : 1)),
            smooth: linked && !e.altKey,
          },
          'nudge-' + index + selected,
        )
      }
      if (e.key === 'Backspace' || e.key === 'Delete' || e.key === 'Insert') {
        e.preventDefault()
        return curveAction(e.key === 'Insert' ? 'split' : 'delete')
      }
    }
    if (!e.ctrlKey && !e.metaKey) return
    const k = e.key.toLowerCase(),
      m = { b: 'bold', i: 'italic', u: 'underline' }[k]
    if (k === 'z' || k === 'y') {
      e.preventDefault()
      hist(k === 'y' || e.shiftKey)
    } else if (m) {
      e.preventDefault()
      mark(m)
    } else if (k === '=' || k === '+') {
      e.preventDefault()
      mark(e.shiftKey ? 'super' : 'sub')
    }
  }
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab' || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return
    if (!state.o.typeset?.marks?.some((m) => m.style.paragraph?.values.tabs?.length)) return
    event.preventDefault()
    if (input.value.length - (input.selectionEnd - input.selectionStart) >= 4000) return
    input.setRangeText('\t', input.selectionStart, input.selectionEnd, 'end')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  input.addEventListener('input', () => {
    edit((o) => T.changeText(o, input.value, doc.typeStyles), 'text', false)
    if (!drawing) rangeControls()
  })
  let rangeUpdated = ''
  const update = () => {
    if (!ui.alive()) return
    const data = input.selectionStart + ':' + input.selectionEnd
    if (rangeUpdated !== data) {
      rangeUpdated = data
      rangeControls()
    }
  }
  for (const name of ['select', 'keyup', 'click']) input.addEventListener(name, update)
  function point(e, inv) {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(inv)
    return [p.x, p.y]
  }
  canvas.addEventListener('dblclick', (e) => {
    if (!editingCurve() || page || !marks || !stage?.curve?.nodes || !e.target.dataset.curve) return
    e.preventDefault()
    const where = point(e, canvas.querySelector('svg').getScreenCTM().inverse())
    curveEdit({ action: 'split', ...B.nearest(stage.curve.nodes, state.o, where) })
  })
  canvas.addEventListener('pointerdown', (e) => {
    if (drawing || !e.target.dataset.knob || page || e.button !== 0) return
    e.preventDefault()
    const inv = canvas.querySelector('svg').getScreenCTM().inverse()
    const key = e.target.dataset.knob
    if (key.startsWith('pt-')) {
      const [, index, part] = key.split('-')
      state.node = Number(index)
      selected = part
      focusCurve()
    }
    drawing = { ...stage, inv, key, start: point(e, inv), old: snap(), id: e.pointerId }
    if (drawing.key.startsWith('grid-')) warpPoint = drawing.key.split('-').slice(1).map(Number)
    canvas.setPointerCapture(e.pointerId)
    if (key.startsWith('pt-')) render()
  })
  canvas.addEventListener('pointermove', (e) => {
    if (!drawing || e.pointerId !== drawing.id) return
    const { old, key, inv, start, view } = drawing
    const o = state.o,
      t = o.typeset
    const [x, y] = point(e, inv)
    if (key.startsWith('pt-')) {
      let dx = x - start[0],
        dy = y - start[1]
      if (!drawing.moved && Math.hypot(dx, dy) < 0.6 * drawing.v) return
      if (e.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0)
      try {
        const nodes = B.revise(old.o, old.o.typeset, {
          action: 'move',
          index: state.node,
          handle: selected,
          delta: [dx, dy],
          smooth: linked && !e.altKey,
        })
        T.settings(o, { values: { mode: 'path', pathNodes: nodes } })
        drawing.moved = true
        const { xy } = selection(o)
        for (const [j, k] of ['x', 'y'].entries())
          q('[data-bind="point.' + k + '"]').value = Math.round(xy[j] * 1e6) / 1e4
      } catch (error) {
        return ui.message(error.message, true)
      }
    } else if (key.startsWith('grid-')) {
      const original = old.o.typeset.warp
      const [i, j] = warpPoint
      const [u, v] = drawing.warp.world(original.mesh[i][j])
      let dx = x - start[0],
        dy = y - start[1]
      if (e.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0)
      const xy = drawing.warp.frame.unit([u + dx, v + dy]).map((k) => Math.min(10, Math.max(-10, k)))
      try {
        t.warp = LetterWarp.edit(original, {
          mesh: warpTools.setPoint(original.type, original.mesh, i, j, original.flip ? xy.reverse() : xy),
        })
      } catch (e) {
        return ui.message(e.message, true)
      }
    } else if (key === 'corner') {
      o.w = Math.min(50000, Math.max(10, old.o.w + x - start[0]))
      o.h = Math.min(50000, Math.max(10, old.o.h + y - start[1]))
    } else {
      let best = Infinity,
        at = 0
      for (let j = 0; j <= 800; j++) {
        const s = j / 800,
          p = view.path.at(s * view.path.length),
          d = (p.x - x) ** 2 + (p.y - y) ** 2
        if (d < best) {
          best = d
          at = s
        }
      }
      t[key] =
        key === 'start'
          ? Math.max(0, Math.min(t.end - 0.005, at))
          : Math.min(1, Math.max(t.start + 0.005, at))
    }
    preview()
  })
  canvas.addEventListener('pointerup', (e) => {
    if (!drawing || e.pointerId !== drawing.id) return
    if (drawing.key.startsWith('pt-') && !drawing.moved) {
      drawing = null
      return render()
    }
    history.push(drawing.old)
    if (history.length > 60) history.shift()
    future.length = 0
    changed = true
    coalesce = ''
    drawing = null
    render()
  })
  function cancelDrag(e) {
    if (!drawing || (e && e.pointerId !== drawing.id)) return
    const id = drawing.id
    put(drawing.old)
    drawing = null
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id)
    render()
  }
  canvas.addEventListener('pointercancel', cancelDrag)
  canvas.addEventListener('lostpointercapture', cancelDrag)
  styleControls()
  render()
}

// Across artboards, frame order is independent of page order and layer depth.
function openStoryStudio() {
  const T = TypeLayout,
    L = LabUI
  const { button: b, options: list, field: f, help } = L
  const text = current().filter((o) => o.kind === 'text')
  const groups = T.groups(doc)
  const pages = Artboards.records(doc),
    sources = new Map()
  for (const p of pages)
    for (const o of p.things)
      if (o.kind === 'text' && !o.locked && !o.symbol && !o.hidden)
        sources.set(o.id, { name: p.name, layer: o })
  if (!sources.size) return toast('Draw a text box first. Link independent, unlocked frames.')
  let group = text.find((o) => o.flow)?.flow.id || ''
  const initial = () =>
    group
      ? groups.get(group).map((o) => o.id)
      : text.filter((o) => !o.flow && sources.has(o.id)).map((o) => o.id)
  let frames = initial(),
    merge = true,
    full = false,
    query = '',
    dirty = false,
    next = null,
    selected = []
  const ui = L.show({
    name: 'Text flow',
    icon: 'link',
    cls: 'ty-flow',
    left: '<div class="lab-side-head"><h3>Available frames</h3><input type="search" data-bind="filter" placeholder="Find text or artboard" aria-label="Filter available frames"></div><div class="lab-scroll lab-pad" id="tfList"></div>',
    center: '<div id="tfPreview" class="lab-scroll"></div>',
    right: '<div class="lab-scroll lab-pad" id="tfOrder"></div>',
    toolbar:
      '<select data-bind="group" id="tfGroup" aria-label="Story">' +
      list(
        [
          ['', 'New story'],
          ...[...groups].map(([k, l], i) => [k, 'Story ' + (i + 1) + ' · ' + l[0].text.slice(0, 30)]),
        ],
        group,
      ) +
      '</select>',
    bottom: b('unlink', 'unlink', 'Unlink…'),
    accept: 'Apply flow',
  })
  const q = ui.query
  const label = (k) => {
    const o = sources.get(k)?.layer
    return o ? (o.layerName || o.text).slice(0, 58) : 'Hidden or locked frame'
  }
  function available() {
    const choices = [...sources].filter(
      ([k, { layer, name }]) =>
        !layer.flow &&
        !frames.includes(k) &&
        (layer.text + ' ' + name + ' ' + layer.layerName).toLowerCase().includes(query.toLowerCase()),
    )
    q('#tfList').innerHTML =
      choices
        .map(
          ([k, o]) =>
            b('add:' + k, 'plus', label(k), o.name + ' · ' + label(k), 'ty-wide') +
            '<p>' +
            esc(o.name) +
            '</p>',
        )
        .join('') || help('No other matching frames. Draw more text boxes on the canvas if needed.')
    icons()
  }
  function calculate(unlink = false) {
    const l = Artboards.items(doc)
    const temp = Artboards.replaceItems(
      doc,
      l.map((o) => (o.kind === 'text' ? clone(o) : o)),
    )
    const added = frames.filter((k) => !sources.get(k)?.layer.flow)
    if (unlink) T.story(temp, [], { action: 'unlink', frames: [groups.get(group)[0].id], full })
    else if (!group) T.story(temp, [], { action: 'link', frames, merge })
    else {
      if (added.length)
        T.story(temp, [], { action: 'add', frames: [groups.get(group)[0].id, ...added], merge })
      T.story(temp, [], { action: 'order', frames })
    }
    selected = temp.things.filter((o) => frames.includes(o.id) && !o.hidden).map((o) => o.id)
    return temp
  }
  function draw() {
    available()
    const l = frames
      .map(
        (k, i) =>
          '<div class="tf-frame"><span>' +
          (i + 1) +
          '</span><div><strong>' +
          esc(label(k)) +
          '</strong><p>' +
          esc(sources.get(k)?.name || 'Unavailable') +
          '</p></div>' +
          b('up:' + i, 'chevron-up', '', 'Move earlier', '', i ? '' : 'disabled') +
          b('down:' + i, 'chevron-down', '', 'Move later', '', i === frames.length - 1 ? 'disabled' : '') +
          (!sources.get(k)?.layer.flow ? b('remove:' + i, 'x', '', 'Remove frame') : '') +
          '</div>',
      )
      .join('')
    q('#tfOrder').innerHTML =
      '<h3>Reading order</h3>' +
      help('Add frames from the left. Resize any frame later and the story will reflow.') +
      l +
      (frames.some((k) => !sources.get(k)?.layer.flow)
        ? f('merge', 'Include text from added frames', merge, 'check') +
          (!merge ? help('Added frames will lose their text. Use Undo to restore it.') : '')
        : '')
    q('[data-cmd=unlink]').disabled = !group
    let records = frames.map((id) => sources.get(id)?.layer).filter(Boolean)
    next = null
    ui.wait(true)
    try {
      if (!group && frames.length < 2) throw Error('Choose at least two text frames.')
      next = calculate()
      ui.wait(false)
      const map = new Map(Artboards.items(next).map((o) => [o.id, o]))
      records = frames.map((k) => map.get(k))
      const remaining = records.at(-1).text.length - records.at(-1).flow.to
      ui.message(
        remaining
          ? remaining + ' characters overflow the last frame.'
          : frames.length + ' frames · ' + records[0].text.length + ' characters',
        !!remaining,
      )
    } catch (error) {
      ui.check(error)
    }
    q('#tfPreview').innerHTML = records.length
      ? records
          .map((o, i) => {
            const v = o.typeset ? o : { ...o, typeset: T.validate({}, o.text.length) }
            return (
              '<div><div class="lab-row"><strong>' +
              (i + 1) +
              ' · ' +
              esc(sources.get(o.id)?.name || 'Artboard') +
              '</strong><div class="spacer"></div><span>' +
              (o.flow ? o.flow.to - o.flow.from : o.text.length) +
              ' characters</span></div><svg viewBox="0 0 ' +
              o.w +
              ' ' +
              o.h +
              '">' +
              T.draw(v, 'ty-flow-' + i) +
              '</svg></div>'
            )
          })
          .join('')
      : '<div class="tf-empty"><h3>Flow one text through several frames</h3>' +
        help('Choose text boxes in reading order. Their sizes and positions stay the same.') +
        '</div>'
    icons()
  }
  ui.field = (key, el, evt) => {
    if (key === 'filter') {
      query = el.value
      available()
      return
    }
    if (evt !== 'change') return
    if (key === 'group') {
      group = el.value
      frames = initial()
      merge = true
      dirty = false
    } else if (key === 'merge') {
      merge = el.checked
      dirty = true
    } else return
    draw()
  }
  ui.action = (k) => {
    if (k === 'accept') return next && L.accept(next, selected)
    if (k === 'unlink')
      return ui.overlay(
        'Unlink the story',
        help(
          'Keep the words that fit each frame, with any overflow in the last one. Empty frames become hidden copies. Alternatively, keep the full story in every frame.',
        ) + f('full', 'Keep a full copy in each frame', false, 'check'),
        'Unlink',
        (el) => {
          full = el.querySelector('input').checked
          const d = calculate(true)
          L.accept(d, selected)
        },
      )
    const [cmd, key] = k.split(':'),
      i = Number(key)
    if (cmd === 'add') frames.push(key)
    if (cmd === 'up' || cmd === 'down') {
      const j = i + (cmd === 'up' ? -1 : 1)
      if (frames[j]) [frames[i], frames[j]] = [frames[j], frames[i]]
    }
    if (cmd === 'remove') frames.splice(i, 1)
    dirty = true
    draw()
  }
  ui.dirty = () => dirty
  draw()
}

acts.typeWarp = () =>
  openTypeStudio(
    current().find((o) => o.kind === 'text'),
    'frame',
    null,
    'warp',
  )
acts.typeStudio = () => openTypeStudio(current().find((o) => o.kind === 'text'))
acts.typeArc = () => openTypeStudio(null, 'arc')
acts.typePath = () => {
  const text = current().find((o) => o.kind === 'text')
  const curve = current().find(PathStudio.shape)
  if (!curve) return toast('Select a shape or line. Include a text box to use an existing label.')
  if (text?.flow) return toast('Unlink this story before fitting text to a curve.')
  openTypeStudio(text, 'frame', curve)
}
acts.typeFlow = openStoryStudio
