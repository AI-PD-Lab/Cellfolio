// Planar artwork is edited in its own coordinates. These controls reuse the
// projection, grid and paths used by the document renderer and MCP.
const PlaneUI = (() => {
  const P = PlaneStudio
  const choice = (k, label, options, selected) =>
    '<label>' +
    label +
    '<select id="pl-' +
    k +
    '">' +
    Object.entries(options)
      .map(
        ([v, t]) =>
          '<option value="' +
          esc(v) +
          '"' +
          (selected === v ? ' selected' : '') +
          '>' +
          esc(t) +
          '</option>',
      )
      .join('') +
    '</select></label>'
  const check = (k, t, b) =>
    '<label class="pl-check"><input id="pl-' +
    k +
    '" type="checkbox"' +
    (b ? ' checked' : '') +
    '>' +
    t +
    '</label>'
  const row = (...body) => '<div class="pl-row">' + body.join('') + '</div>'
  const field = (k, t, v, lo, hi) =>
    '<label>' +
    t +
    '<input id="pl-' +
    k +
    '" type="number" step="any" min="' +
    lo +
    '" max="' +
    hi +
    '" value="' +
    v +
    '"></label>'
  const slider = (k, t, v, lo, hi, max = hi) =>
    '<label class="pl-slider"><span>' +
    t +
    '</span><input id="pl-range-' +
    k +
    '" aria-label="' +
    t +
    '" type="range" min="' +
    lo +
    '" max="' +
    hi +
    '" step="1" value="' +
    v +
    '"><input id="pl-' +
    k +
    '" aria-label="' +
    t +
    ' value" type="number" min="' +
    lo +
    '" max="' +
    max +
    '" step="any" value="' +
    v +
    '"></label>'
  const button = (k, icon, t) =>
    '<button type="button" class="border" data-pl="' +
    k +
    '">' +
    ico(icon) +
    '<span>' +
    t +
    '</span></button>'
  const badge = document.createElement('div')
  badge.id = 'plBadge'
  badge.hidden = true
  badge.className = 'float'
  badge.innerHTML =
    '<button data-a="planeGrid" title="Change the drawing plane">' +
    ico('box') +
    '<span></span></button><button data-a="planeNext" title="Switch to the next face" aria-label="Switch to the next face">' +
    ico('rotate-3d') +
    '</button><button data-a="planeStop">Done</button>'
  $('#space').append(badge)
  function refresh() {
    const s = P.drawing(doc)
    badge.hidden = !s
    if (s) badge.querySelector('span').textContent = P.systems[s.system] + ' · ' + P.faces[s.face]
  }
  function apply(options, ids = []) {
    const proposal = engine.author.edit(doc, [{ op: 'plane', options, ids }])
    change(() => {
      doc = proposal.doc
    })
  }
  function cycle() {
    const s = P.drawing(doc)
    if (!s) return
    const faces = Object.keys(P.faces),
      draft = doc.drafting
    apply({
      action: 'grid',
      values: { ...s, face: faces[(faces.indexOf(s.face) + 1) % 3] },
      draw: true,
      visible: draft.visible,
      snap: draft.gridSnap,
    })
  }
  const faceIcon = (key) =>
    '<button type="button" data-pl-face="' +
    key +
    '"><svg viewBox="0 0 64 66" aria-hidden="true"><path class="top" d="M32 2L60 18 32 34 4 18Z"/><path class="left" d="M4 18L32 34V64L4 48Z"/><path class="right" d="M32 34L60 18V48L32 64Z"/></svg>' +
    P.faces[key] +
    '</button>'
  function open(gridOnly = false) {
    const candidates = gridOnly ? [] : current()
    const targets = candidates.filter((o) => !o.locked && P.valid(o))
    const ids = targets.map((o) => o.id)
    const first = targets.find((o) => o.plane),
      drafting = Drafting.get(doc),
      active = P.drawing(doc)
    const start = P.settings(
      first
        ? P.properties(first)
        : drafting.grid === 'plane'
          ? active || drafting.activePlane
          : { system: drafting.grid === 'dimetric' ? 'dimetric' : 'iso', turn: drafting.angle },
    )
    let face = start.face
    const actions = {}
    if (ids.length) actions.project = 'Fit selection to plane'
    if (ids.length > 1) actions.stack = 'Stack selected layers'
    if (first) {
      actions.shift = 'Move along axes'
      actions.flat = 'Return to flat view'
    }
    actions.grid = 'Set drawing plane only'
    const firstAction = Object.keys(actions)[0]
    const glides = !!active
    const solids = targets.some(P.solid)
    const sample = solids ? targets.find(P.solid) : null
    const before = doc
    const targetSet = new Set(ids)
    const el = (k) => $('#pl-' + k)
    const pick = (k) => el(k).value
    const take = (k) => el(k).valueAsNumber
    const checked = (k) => el(k).checked
    const actionTitle = {
      project: 'Apply projection',
      stack: 'Stack layers',
      flat: 'Return to flat',
      grid: 'Set plane',
      shift: 'Move layers',
    }
    const skip = candidates.length - targets.length
    modal(
      'Drawing planes',
      '<div class="modelStudio figureTools pl-editor"><div class="pl-view">' +
        '<div class="pl-head"><b>' +
        (ids.length ? ids.length + ' selected layer' + (ids.length === 1 ? '' : 's') : 'Artboard') +
        '</b>' +
        (ids.length ? check('focus', 'Fit selection', true) : '') +
        '</div>' +
        '<div id="pl-preview"></div>' +
        '<div class="pl-caption"><span id="pl-readout"></span><span id="pl-size"></span></div>' +
        '<div class="pl-tabs" aria-label="Plane">' +
        Object.keys(P.faces).map(faceIcon).join('') +
        '</div>' +
        '<p id="pl-description" class="sub"></p>' +
        (skip
          ? '<p class="sub">' +
            skip +
            ' locked or unsupported layer' +
            (skip === 1 ? ' stays' : 's stay') +
            ' on the page. Links follow their targets.</p>'
          : '') +
        (targets.some((o) => o.scaleBar)
          ? '<p class="sub">Scale bars are hidden on projected images. Return to flat view for measurements.</p>'
          : '') +
        '<p class="iconError" role="status"></p></div>' +
        '<div class="pl-controls">' +
        choice('action', 'Action', actions, firstAction) +
        (ids.length > 1
          ? '<div id="pl-placement">' +
            choice(
              'layout',
              'Placement',
              { together: 'Keep layout together', each: 'Keep individual centers' },
              'together',
            ) +
            '</div>'
          : '') +
        '<div id="pl-stacking">' +
        row(field('gap', 'Depth step (px)', 38, -5000, 5000), check('align', 'Center layers', true)) +
        '</div>' +
        '<div id="pl-shift">' +
        row(
          field('dx', 'Across (px)', 0, -50000, 50000),
          field('dy', 'Down (px)', 0, -50000, 50000),
          field('dz', 'Depth (px)', 16, -50000, 50000),
        ) +
        '</div>' +
        '<div id="pl-projection">' +
        choice('system', 'Projection', P.systems, start.system) +
        '<div id="pl-custom">' +
        row(
          field('left', 'Left slope (°)', start.left, 0, 78),
          field('right', 'Right slope (°)', start.right, 0, 78),
        ) +
        row(
          ...['X', 'Y', 'Z'].map((k) => field('length' + k, k + ' axis (%)', start['length' + k], 20, 300)),
        ) +
        '</div>' +
        slider('spin', 'In-plane (°)', start.spin, -360, 360) +
        slider('turn', 'View (°)', start.turn, -360, 360) +
        slider('scale', 'Scale (%)', start.scale, 5, 220, 500) +
        row(
          button('minus', 'rotate-ccw', '90°'),
          button('plus', 'rotate-cw', '90°'),
          button('reset', 'refresh-cw', 'Reset'),
        ) +
        row(check('mirrorX', 'Flip across', start.mirrorX), check('mirrorY', 'Flip down', start.mirrorY)) +
        '<div id="pl-solid">' +
        slider('depth', 'Depth (px)', start.depth, 0, 180, 5000) +
        '<details><summary>Side shading</summary><div>' +
        slider('light', 'Light (°)', start.light, -360, 360) +
        slider('contrast', 'Shading (%)', start.contrast, 0, 100) +
        row(
          check('automatic', 'Use face color', start.side === 'auto'),
          '<input type="color" aria-label="Side color" id="pl-side" value="' +
            (start.side === 'auto' ? sample?.color || '#546BC0' : start.side) +
            '">',
        ) +
        '<p class="sub">Depth adds sides to closed shapes with a fill. Icons and photos stay on a single surface.</p></div></details></div>' +
        '<div class="pl-guide"><div id="pl-grid-option">' +
        check('applyGrid', 'Match drawing grid', glides || !ids.length) +
        '</div><div id="pl-grid">' +
        row(
          field('spacing', 'Interval (px)', drafting.spacing, 1, 5000),
          check('snap', 'Snap', glides ? drafting.gridSnap : true),
          check('visible', 'Show', glides ? drafting.visible : true),
        ) +
        check('draw', 'Draw new objects on this plane', glides || !ids.length) +
        '</div></div></div></div></div>',
      actionTitle[firstAction],
    )
    const host = $('.pl-editor'),
      form = host.closest('form')
    const update = () => form.oninput()
    const hidden = (k, flag) => {
      if (el(k)) el(k).hidden = flag
    }
    function refreshPreview() {
      const action = pick('action'),
        stack = action === 'stack',
        setup = action === 'grid',
        shift = action === 'shift',
        flat = action === 'flat',
        project = !flat && !shift
      const applyGrid = setup || checked('applyGrid')
      form.querySelector('button.primary').textContent = actionTitle[action]
      hidden('placement', setup || shift || (stack && checked('align')))
      hidden('stacking', !stack)
      hidden('shift', !shift)
      hidden('projection', !project)
      hidden('custom', pick('system') !== 'custom')
      hidden('grid-option', setup)
      hidden('grid', !applyGrid)
      hidden('solid', !solids && !setup)
      el('side').disabled = checked('automatic')
      for (const node of host.querySelectorAll('[data-pl-face]')) {
        node.disabled = !project
        node.setAttribute('aria-pressed', String(node.dataset.plFace === face))
      }
      for (const r of host.querySelectorAll('[type=range]')) r.value = pick(r.id.slice('pl-range-'.length))
      for (const input of host.querySelectorAll('input[type=number]'))
        input.disabled = !!input.closest('[hidden]')
      const opts = { action }
      if (el('layout')) opts.layout = pick('layout')
      if (stack) Object.assign(opts, { gap: take('gap'), align: checked('align') })
      if (shift) Object.assign(opts, { dx: take('dx'), dy: take('dy'), dz: take('dz') })
      if (project) {
        const values = {
          system: pick('system'),
          face,
          mirrorX: checked('mirrorX'),
          mirrorY: checked('mirrorY'),
          side: checked('automatic') ? 'auto' : pick('side'),
        }
        for (const k of [
          'spin',
          'turn',
          'scale',
          'depth',
          'light',
          'contrast',
          'left',
          'right',
          'lengthX',
          'lengthY',
          'lengthZ',
        ])
          values[k] = take(k)
        opts.values = values
        if (applyGrid)
          Object.assign(opts, {
            applyGrid,
            spacing: take('spacing'),
            draw: checked('draw'),
            visible: checked('visible'),
            snap: checked('snap'),
          })
      }
      const demo = {
        ...before,
        things: before.things.map((o) => ({
          ...o,
          ...(o.route ? { route: structuredClone(o.route) } : {}),
        })),
      }
      const edited = demo.things.filter((o) => targetSet.has(o.id))
      P.edit(demo, edited, opts)
      geo.connect(demo.things)
      const bounds = edited.length ? geo.box(edited) : { x: 0, y: 0, w: demo.w, h: demo.h }
      const focus = !setup && el('focus') && checked('focus')
      const area = focus ? bounds : { x: 0, y: 0, w: demo.w, h: demo.h }
      const margin = Math.max(2, Math.max(area.w, area.h) * (focus ? 0.18 : 0.025))
      const [x, y, w, h] = [area.x - margin, area.y - margin, area.w + margin * 2, area.h + margin * 2]
      const svg = miniSvg(demo).replace(/viewBox="[^"]*"/, 'viewBox="' + [x, y, w, h].join(' ') + '"')
      el('preview').innerHTML = svg.replace(
        /<rect width="100%" height="100%" fill="[^"]*"\/>/,
        '<rect width="' +
          demo.w +
          '" height="' +
          demo.h +
          '" fill="' +
          (demo.paper || '#ffffff') +
          '"/>' +
          DrawingAids.gridOverlay(demo, 430 / Math.max(w, h)),
      )
      el('readout').textContent = project
        ? P.systems[opts.values.system] + ' · ' + P.faces[face]
        : actionTitle[action]
      el('size').textContent = Math.round(bounds.w) + ' × ' + Math.round(bounds.h) + ' px'
      el('description').textContent = flat
        ? 'Keep the artwork and remove its projection. For a joint layout, select the same layers you projected together.'
        : shift
          ? 'Move across or down the current face. Positive depth moves away from that face.'
          : stack
            ? 'The first layer sits at the back. The depth step sets the distance between neighboring layers.'
            : setup
              ? 'Choose the face to use as your grid. Draw rectangles and ellipses along its axes, or place a label or icon.'
              : 'Choose a face to project your selection. In-plane rotation turns the artwork on its surface. View rotates the entire projection.'
      return opts
    }
    host.addEventListener('input', (e) => {
      if (e.target.type === 'range') el(e.target.id.slice('pl-range-'.length)).value = e.target.value
    })
    host.onclick = (e) => {
      const node = e.target.closest('[data-pl-face],[data-pl]')
      if (!node) return
      if (node.dataset.plFace) face = node.dataset.plFace
      if (node.dataset.pl === 'reset') {
        for (const k of [
          'spin',
          'turn',
          'scale',
          'left',
          'right',
          'lengthX',
          'lengthY',
          'lengthZ',
          'depth',
          'contrast',
          'light',
        ])
          el(k).value = P.defaults[k]
        el('mirrorX').checked = el('mirrorY').checked = false
        el('automatic').checked = true
      } else if (node.dataset.pl)
        el('spin').value = ((take('spin') + (node.dataset.pl === 'plus' ? 90 : -90) + 540) % 360) - 180
      update()
    }
    liveEditor(refreshPreview, (opts) => apply(opts, ids))
  }
  acts.plane = () => open()
  acts.planeGrid = () => open(true)
  acts.planeNext = cycle
  acts.planeStop = () => apply({ action: 'stop' })
  return { refresh, open }
})()
