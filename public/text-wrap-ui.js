// An isolated draft lets the user move artwork, edit the wrap outline and
// check the complete story before committing one undoable change.
const WrapUI = (() => {
  const W = TextWrap,
    T = TypeLayout
  const title = (o) => layerCaption(o).replace(/\s+/g, ' ').slice(0, 51)
  const names = {
    square: 'Rectangle',
    tight: 'Tight',
    through: 'Through',
    jump: 'Above & below',
    ellipse: 'Ellipse',
    custom: 'Drawn outline',
  }
  const glyph = {
    square: 'square',
    tight: 'spline',
    through: 'shapes',
    jump: 'between-horizontal-start',
    ellipse: 'circle',
    custom: 'pen-tool',
  }
  const frameNames = {
    box: 'Rectangle',
    ellipse: 'Ellipse',
    diamond: 'Diamond',
    hexagon: 'Hexagon',
    custom: 'Drawn outline',
  }
  const sides = { both: 'Both sides', larger: 'Wider side', left: 'Left only', right: 'Right only' }
  const distance = (x, y, p) => Math.hypot(x - p[0], y - p[1])
  const limit = (v, min, max) => Math.min(max, Math.max(min, v))
  const round = (v) => Math.round(v * 100) / 100
  const eligible = (o) =>
    o.textPin?.mode !== 'inline' && !o.locked && !o.hidden && !o.symbol && !o.maskLayer
  const canFrame = (o) => eligible(o) && o.kind === 'text' && (!o.typeset || W.isFrame(o))
  const edges = ['top', 'right', 'bottom', 'left']
  const traceable = (o) =>
    !!o &&
    ['image', 'icon', 'ellipse', 'rect', 'chart', 'table', 'diagram', 'path'].includes(o.kind) &&
    !o.clips
  function open() {
    const base = doc,
      working = clone(doc),
      L = LabUI,
      b = L.button,
      f = L.field,
      help = L.help
    const layers = () => working.things
    const pageById = (id) => layers().find((o) => o.id === id)
    const picks = sel.map(pageById).filter((o) => o && eligible(o))
    const oldFrames = layers().filter(canFrame)
    const selected = picks.find(canFrame)
    const focus = picks.find((o) => o !== selected && o.kind !== 'text')
    const overlap = (f, other) => {
      if (!f || !other) return false
      const a = geo.bounds(f),
        r = geo.bounds(other)
      return a.x + a.w > r.x && r.x + r.w > a.x && a.y + a.h > r.y && r.y + r.h > a.y
    }
    const first =
      selected ||
      oldFrames.find((o) => focus && W.affects(focus, o)) ||
      oldFrames.filter((o) => overlap(o, focus)).sort((a, b) => b.w * b.h - a.w * a.h)[0] ||
      oldFrames.slice().sort((a, b) => b.text.length - a.text.length)[0]
    const fresh = () =>
      item('text', working.w * 0.09, working.h * 0.1, working.w * 0.82, working.h * 0.8, {
        color: '#2b3853',
        fs: round(Math.max(8, Math.min(28, working.w / 46))),
        align: 'start',
        text: 'Figure legend',
      })
    const frame = first || fresh()
    if (!first) layers().push(frame)
    W.frame(frame)
    let frameId = frame.id
    const target = () => pageById(frameId)
    const available = () =>
      layers()
        .filter((o) => o.id !== frameId && eligible(o))
        .reverse()
    const start =
      focus ||
      available().find((o) => W.affects(o, frame)) ||
      available().find((o) => overlap(o, frame)) ||
      available()[0]
    let artId = start?.id,
      clean = false,
      zoom = 'page',
      editShape = '',
      currentPoint = -1,
      search = '',
      linked = true,
      pointer = null,
      busy = false,
      dirty = !first,
      view,
      raf = 0,
      threshold = 24,
      precision = 24,
      ignoreWhite = false,
      empty = false,
      lastField = '',
      warning = ''
    const source = () => pageById(artId)
    const edits = () => (editShape === 'frame' ? target() : source())
    const outlinePoints = () =>
      editShape === 'frame'
        ? target().textArea?.points
        : editShape === 'art'
          ? source()?.wrapRule?.points
          : null
    const related = (o) => !!o && W.affects(o, target())
    const layerName = (o) => title(o) + ' · ' + (layers().indexOf(o) + 1)
    const history = [],
      future = []
    const originalLayers = new Map(base.things.map((o) => [o.id, o]))
    function snapshotDraft() {
      return {
        frameId,
        artId,
        added: layers()
          .filter((o) => o.kind === 'text' && !originalLayers.has(o.id))
          .map((o) => o.id),
        changes: Artboards.items(working).flatMap((o) => {
          if (o.kind === 'text') return [{ ...o }]
          if (o.textPin)
            return [{ id: o.id, x: o.x, y: o.y, w: o.w, h: o.h, textPin: o.textPin, wrapRule: o.wrapRule }]
          const original = originalLayers.get(o.id)
          return original && (o.wrapRule || original.wrapRule || o.x !== original.x || o.y !== original.y)
            ? [{ id: o.id, x: o.x, y: o.y, wrapRule: o.wrapRule }]
            : []
        }),
      }
    }
    const snap = () => clone(snapshotDraft())
    function restore(s) {
      working.things = base.things.map((o) =>
        o.kind === 'text' || o.textPin
          ? clone(o)
          : { ...o, ...(o.wrapRule ? { wrapRule: clone(o.wrapRule) } : {}) },
      )
      const all = new Map(Artboards.items(working).map((o) => [o.id, o]))
      for (const saved of s.changes) {
        const o = all.get(saved.id)
        if (!o) {
          if (s.added.includes(saved.id)) working.things.push(saved)
          continue
        }
        if (o.kind === 'text') for (const k of Object.keys(o)) delete o[k]
        Object.assign(o, saved)
        if (!o.wrapRule) delete o.wrapRule
      }
      frameId = s.frameId
      artId = s.artId
      editShape = ''
      currentPoint = -1
      lastField = ''
      empty = false
      syncSource()
    }
    function remember(previous = snap(), field = '') {
      if (!field || field !== lastField) {
        history.push(previous)
        if (history.length > 35) history.shift()
      }
      lastField = field
      future.length = 0
      dirty = true
      warning = ''
    }
    function back(redo = false) {
      const q = redo ? future : history
      if (!q.length || busy || pointer) return
      ;(redo ? history : future).push(snap())
      restore(q.pop())
      render()
    }
    function patch(fn, { field = '', full = true } = {}) {
      if (busy || pointer) return
      const backup = snap(),
        before = T.capture(working)
      try {
        fn()
        T.refresh(working, before)
        W.capacity(working)
        remember(backup, field)
        if (full) render()
        else previewSoon()
      } catch (e) {
        restore(backup)
        render()
        ui.check(e)
      }
    }
    function enable(o, yes) {
      const targetId = target().id
      if (yes) {
        if (!o.wrapRule)
          o.wrapRule = W.rule({
            mode:
              o.kind === 'icon'
                ? 'ellipse'
                : o.kind === 'path' || o.kind === 'rect' || o.kind === 'ellipse'
                  ? 'tight'
                  : 'square',
            targets: [targetId],
            gap: round(Math.min(target().fs * 0.6, 18)),
          })
        else if (o.wrapRule.targets && !o.wrapRule.targets.includes(targetId))
          o.wrapRule.targets.push(targetId)
        return
      }
      if (!o.wrapRule) return
      const members =
        o.wrapRule.targets ||
        layers()
          .filter((v) => W.isFrame(v) && v !== o)
          .map((v) => v.id)
      const ids = members.filter((k) => k !== targetId)
      if (!ids.length) delete o.wrapRule
      else o.wrapRule.targets = ids
    }
    if ((selected || !first) && focus) {
      for (const o of picks.filter((o) => o.kind !== 'text' && !related(o))) {
        enable(o, true)
        dirty = true
      }
    }
    function syncSource() {
      const p = source()?.wrapRule
      linked = !p || edges.every((k) => p[k] === p.top)
      editShape = ''
      currentPoint = -1
    }
    syncSource()
    const ui = L.show({
      name: 'Text wrap',
      cls: 'tw-studio',
      icon: 'wrap-text',
      toolbar:
        b('undo', 'undo-2', '', 'Undo') +
        b('redo', 'redo-2', '', 'Redo') +
        '<span class="lab-divider"></span>' +
        b('focus', 'focus', 'Fit frame') +
        b('page', 'scan', 'Artboard') +
        b('clean', 'eye', 'Preview'),
      left: '<div class="lab-scroll lab-pad" id="tw-frame"></div>',
      center:
        '<div id="tw-header"><strong id="tw-title"></strong><span id="tw-count"></span></div>' +
        '<div id="tw-stage" tabindex="0" aria-label="Figure and wrap outlines"></div><div id="tw-guide"></div>',
      right:
        '<div class="lab-scroll lab-pad"><div class="tw-heading"><h3>Artwork</h3><span id="tw-total"></span></div>' +
        '<input type="search" data-bind="filter" id="tw-filter" placeholder="Find a layer" aria-label="Find a layer">' +
        '<div id="tw-items"></div><div id="tw-properties"></div></div>',
      bottom: b('new', 'plus', 'Add text frame'),
      accept: 'Apply wrap',
    })
    const { query: q, all } = ui
    const stage = q('#tw-stage')
    const toggle = (k, on) => q('[data-cmd="' + k + '"]')?.classList.toggle('is-on', on)
    const check = (key, name, value) => f(key, name, value, 'check')
    const number = (key, name, value, min = 0, max = 5000, step = 'any') =>
      f(key, name, round(value), 'number', { min, max, step })
    const select = (key, name, value, items) =>
      f(key, name, value, 'select', { choices: Array.isArray(items) ? items : Object.entries(items) })
    const pair = (a, b) => '<div class="tw-pair">' + a + b + '</div>'
    const smallButton = (key, icon, name, active = false) =>
      b(key, icon, name, '', 'tw-tool' + (active ? ' is-on' : ''))
    const drawOutline = (which) =>
      smallButton(
        'points:' + which,
        'pen-tool',
        editShape === which ? 'Finish outline' : 'Edit outline',
        editShape === which,
      )
    const currentFrame = () => target().textArea || W.area({})
    const frameHeader = () =>
      '<div class="tw-heading"><h3>Text frame</h3>' + b('new', 'plus', '', 'Add text frame') + '</div>'
    function renderFrame() {
      const o = target(),
        t = o.typeset,
        a = currentFrame()
      q('#tw-frame').innerHTML =
        frameHeader() +
        select(
          'frameId',
          'Layer',
          frameId,
          layers()
            .filter(canFrame)
            .map((v) => [v.id, layerName(v)]),
        ) +
        f('content', o.flow ? 'Full linked story' : 'Text', o.text, 'textarea', { maxlength: 4000 }) +
        (o.flow
          ? help(
              'Frame ' + (o.flow.order + 1) + ' in a linked story. Edits reflow across all linked frames.',
            )
          : '') +
        pair(number('size', 'Type size', o.fs, 0.1), number('columns', 'Columns', t.columns, 1, 12, 1)) +
        pair(
          number('padding', 'Inset', t.padding, 0, 2000),
          number('leading', 'Line spacing', o.leading || 1.25, 1, 2.5),
        ) +
        pair(
          select('align', 'Alignment', t.justify ? 'justify' : o.align || 'start', {
            start: 'Left',
            middle: 'Center',
            end: 'Right',
            justify: 'Justify',
          }),
          select('vertical', 'Position', t.vertical, { top: 'Top', middle: 'Middle', bottom: 'Bottom' }),
        ) +
        '<div class="tw-section"><h3>Frame boundary</h3>' +
        select('shape', 'Inside', a.shape, frameNames) +
        (a.shape === 'custom' ? '<div class="lab-row">' + drawOutline('frame') + '</div>' : '') +
        pair(number('w', 'Width', o.w, 1, 50000), number('h', 'Height', o.h, 1, 50000)) +
        number('minWidth', 'Minimum line width · 0 for auto', a.minWidth) +
        check('ignore', 'Ignore wrapping artwork', a.ignore) +
        '</div>'
    }
    function renderList() {
      const items = available(),
        filter = search.trim().toLowerCase()
      const list = items.filter(
        (o) => !filter || layerName(o).toLowerCase().includes(filter) || o.kind.includes(filter),
      )
      const pane = q('#tw-items')
      const scroll = pane.scrollTop
      q('#tw-total').textContent = items.filter(related).length + ' wrapping'
      const icon = (o) =>
        o.kind === 'text'
          ? 'type'
          : o.kind === 'chart'
            ? 'chart-column'
            : o.kind === 'ellipse'
              ? 'circle'
              : o.kind === 'path'
                ? 'spline'
                : o.kind === 'icon' || o.kind === 'image'
                  ? 'image'
                  : 'square'
      pane.innerHTML =
        list
          .map(
            (o) =>
              '<div class="tw-layer' +
              (o === source() ? ' picked' : '') +
              '">' +
              '<input type="checkbox" data-bind="use:' +
              o.id +
              '" aria-label="Wrap around ' +
              esc(title(o)) +
              '" ' +
              (related(o) ? 'checked' : '') +
              '>' +
              b('pick:' + o.id, icon(o), title(o), layerName(o), 'tw-pick') +
              '</div>',
          )
          .join('') ||
        help(filter ? 'No matching layers.' : 'Add artwork to this artboard to wrap around it.')
      pane.scrollTop = scroll
    }
    function renderProps() {
      const o = source()
      if (!o) {
        q('#tw-properties').innerHTML = ''
        return
      }
      const v = o.wrapRule || W.rule({})
      q('#tw-properties').innerHTML =
        '<div class="tw-section"><div class="tw-heading"><strong>' +
        esc(title(o)) +
        '</strong>' +
        b('reset', 'rotate-ccw', '', 'Reset artwork position') +
        '</div>' +
        '<div id="tw-modes">' +
        Object.entries(names)
          .map(([k, name]) =>
            b('mode:' + k, glyph[k], name, '', 'tw-mode' + (related(o) && v.mode === k ? ' is-on' : '')),
          )
          .join('') +
        '</div>' +
        (!related(o) ? help('Choose a style or check this layer to wrap around it.') : '') +
        (related(o) && v.mode !== 'jump' ? select('side', 'Flow text on', v.side, sides) : '') +
        '<div class="lab-row tw-tools">' +
        drawOutline('art') +
        (traceable(o) ? smallButton('trace', 'scan-line', 'Trace edge') : '') +
        '</div>' +
        (v.mode === 'custom' || ['rect', 'path', 'ellipse'].includes(o.kind)
          ? '<div class="lab-row tw-tools">' +
            smallButton('boundary', 'frame', 'Copy outline to text frame') +
            '</div>'
          : '') +
        (related(o) && v.mode === 'custom'
          ? help('This outline follows the artwork. Trace it again after changing the illustration.')
          : '') +
        '</div>' +
        (related(o)
          ? '<div class="tw-section"><div class="tw-heading"><h3>Spacing · px</h3>' +
            b(
              'link',
              linked ? 'link' : 'unlink',
              linked ? 'Linked' : 'Separate',
              'Link all sides',
              linked ? 'is-on' : '',
            ) +
            '</div>' +
            pair(number('top', 'Above', v.top), number('bottom', 'Below', v.bottom)) +
            (v.mode === 'jump'
              ? ''
              : pair(number('left', 'Left', v.left), number('right', 'Right', v.right))) +
            check('all', 'Apply to all text frames', !v.targets) +
            (v.targets?.length > 1
              ? help('Changes to this outline affect ' + v.targets.length + ' frames.')
              : '') +
            '</div>'
          : '')
    }
    function render() {
      if (!ui.alive()) return
      empty = !target().text?.trim()
      lastField = ''
      renderFrame()
      renderList()
      renderProps()
      icons()
      preview()
    }

    const dPath = (points) => 'M' + points.map((p) => p.map(round).join(' ')).join('L') + 'Z'
    const drawPath = (points, cls, attrs = '') =>
      '<path class="' + cls + '" ' + attrs + ' d="' + dPath(points) + '"/>'
    const border = (o, cls, attrs = '') => drawPath(PlaneStudio.corners(o, false), cls, attrs)
    function preview() {
      if (!ui.alive()) return
      try {
        T.refresh(working)
        const f = target(),
          o = source(),
          m = T.layout(f)
        const bound = geo.bounds(f),
          pad = Math.max(9, Math.min(bound.w, bound.h) * 0.055)
        const frameBox = [bound.x - pad, bound.y - pad, bound.w + pad * 2, bound.h + pad * 2]
        view = pointer?.box || (zoom === 'page' ? [0, 0, working.w, working.h] : frameBox)
        const units = Math.max(
          view[2] / Math.max(1, stage.clientWidth - 48),
          view[3] / Math.max(1, stage.clientHeight - 48),
        )
        let hints = ''
        if (!clean) {
          hints += border(f, 'tw-frame-edge')
          if (f.textArea?.shape && f.textArea.shape !== 'box')
            hints += drawPath(
              W.framePolygon(f).map((p) => W.project(f, p)),
              'tw-inside',
            )
          for (const v of available()) {
            if (!related(v) || v === o) continue
            for (const ring of W.outline(v)) hints += drawPath(ring, 'tw-other')
          }
          if (o && editShape !== 'frame') {
            const paths = W.outline(o, related(o) ? o.wrapRule.mode : 'square')
            for (const ring of paths) hints += drawPath(ring, 'tw-art-edge', 'data-wrap-move="true"')
          }
          if (editShape && outlinePoints()) {
            const item = edits()
            const points = outlinePoints().map((p) => W.project(item, p))
            hints += drawPath(points, 'tw-contour', 'data-wrap-add="true"')
            const size = units * (points.length > 62 ? 3 : 4.7)
            hints += points
              .map(
                ([x, y], i) =>
                  '<circle cx="' +
                  x +
                  '" cy="' +
                  y +
                  '" r="' +
                  size +
                  '" data-wrap-point="' +
                  i +
                  '" class="tw-node' +
                  (i === currentPoint ? ' active' : '') +
                  '"/>',
              )
              .join('')
          }
        }
        stage.innerHTML =
          '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' +
          view.join(' ') +
          '" aria-label="Wrap preview">' +
          '<rect x="' +
          view[0] +
          '" y="' +
          view[1] +
          '" width="' +
          view[2] +
          '" height="' +
          view[3] +
          '" fill="' +
          (working.paper || '#ffffff') +
          '"/>' +
          '<defs><clipPath id="tp-paper-crop"><rect x="' +
          view[0] +
          '" y="' +
          view[1] +
          '" width="' +
          view[2] +
          '" height="' +
          view[3] +
          '"/></clipPath></defs><g clip-path="url(#tp-paper-crop)">' +
          svgDoc(working, false, true) +
          '</g>' +
          hints +
          '</svg>'
        q('#tw-title').textContent = title(f)
        const count = q('#tw-count')
        count.classList.toggle('warn', m.overflow)
        const extra = m.overflow ? Math.max(0, f.text.length - m.end) : 0
        const span = f.flow ? ' · ' + (f.flow.to - f.flow.from) + ' characters here' : ''
        count.textContent =
          m.visible +
          (m.visible === 1 ? ' line' : ' lines') +
          span +
          (extra ? ' · ' + extra + ' characters overflow' : m.overflow ? ' · Overflow' : '')
        q('#tw-guide').textContent = clean
          ? 'Preview without guides'
          : editShape
            ? 'Drag a point to reshape. Double-click an edge to add a point. Use Delete to remove a point.'
            : o
              ? 'Drag the outlined artwork to move it. Adjust the spacing on the right.'
              : 'Use the left panel to shape the frame.'
        for (const k of ['page', 'focus']) toggle(k, zoom === k)
        toggle('clean', clean)
        q('[data-cmd=undo]').disabled = !history.length || busy
        q('[data-cmd=redo]').disabled = !future.length || busy
        ui.acceptEl.disabled = empty || busy
        const intro = W.related(f).length
        warning = W.describe(f).boundingBoxes?.length
          ? 'Some complex artwork uses its rectangular bounds.'
          : ''
        ui.message(
          empty
            ? 'Enter the text for this frame.'
            : busy
              ? 'Tracing visible pixels…'
              : warning ||
                (f.textArea?.ignore
                  ? 'This frame ignores wrapping artwork.'
                  : extra
                    ? 'Enlarge the frame, reduce the type size or link another frame.'
                    : intro
                      ? 'Wrapping around ' + intro + (intro === 1 ? ' layer' : ' layers') + '.'
                      : 'Choose overlapping artwork to wrap around.'),
          empty || !!warning || !!extra,
          busy,
        )
      } catch (e) {
        ui.acceptEl.disabled = true
        ui.check(e)
      }
    }
    function previewSoon() {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(preview)
    }
    function chooseLayer(id) {
      if (id === frameId || !pageById(id)) return
      artId = id
      syncSource()
      clean = false
      renderList()
      renderProps()
      icons()
      preview()
    }
    function chooseFrame(id) {
      frameId = id
      W.frame(target())
      if (!source() || source() === target()) artId = available().find(related)?.id || available()[0]?.id
      empty = false
      clean = false
      syncSource()
    }
    function startOutline(which, turn = true) {
      if (editShape === which && turn) {
        editShape = ''
        currentPoint = -1
        render()
        return
      }
      clean = false
      const o = which === 'art' ? source() : target()
      if (!o) return
      if (which === 'art') {
        enable(o, true)
        if (o.wrapRule.mode !== 'custom') {
          const pts = W.outline(o).sort((a, b) => b.length - a.length)[0]
          const points = pts
            .filter((p, i) => !(i % Math.ceil(pts.length / 80)))
            .map((p) => {
              const [x, y] = W.fromWorld(o, p)
              return [x / o.w, y / o.h]
            })
          o.wrapRule = W.rule({ ...o.wrapRule, mode: 'custom', points })
        }
      } else if (o.textArea?.shape !== 'custom')
        o.textArea = W.area({ ...currentFrame(), shape: 'custom', points: clone(W.framePolygon(o)) })
      editShape = which
      currentPoint = -1
    }
    async function traceArtwork() {
      const o = source(),
        id = o.id
      if (!traceable(o) || busy) return
      const { scene, width } = W.sampleArtwork(o)
      busy = true
      preview()
      try {
        const canvas = await artBitmap(scene, width, true)
        if (!ui.alive() || id !== artId) return
        const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
        const points = W.trace(data.data, canvas.width, canvas.height, {
          threshold,
          detail: precision,
          ignoreWhite,
        })
        busy = false
        patch(() => {
          enable(o, true)
          o.wrapRule = W.rule({ ...o.wrapRule, mode: 'custom', points })
          editShape = 'art'
          clean = false
          currentPoint = -1
        })
      } finally {
        busy = false
        preview()
      }
    }
    ui.field = (key, el, ev) => {
      if (busy || pointer) return
      const v =
        el.type === 'checkbox'
          ? el.checked
          : el.type === 'number' || el.type === 'range'
            ? el.valueAsNumber
            : el.value
      if (key === 'filter') {
        search = v
        renderList()
        icons()
        return
      }
      if (key === 'content') {
        empty = !v.trim()
        if (empty) return preview()
        if (target().text === v) return preview()
        return patch(() => T.changeText(target(), v, working.typeStyles), { field: key, full: false })
      }
      if (ev !== 'change') return
      const f = target(),
        o = source()
      if (key === 'frameId') {
        if (canFrame(pageById(v))) patch(() => chooseFrame(v))
        return
      }
      if (key.startsWith('use:')) {
        const actor = pageById(key.slice(4))
        return patch(() => {
          enable(actor, v)
          artId = actor.id
          syncSource()
          clean = false
        })
      }
      patch(() => {
        if (key === 'all') {
          if (v) delete o.wrapRule.targets
          else o.wrapRule.targets = [frameId]
        } else if (edges.includes(key) || key === 'side') {
          const changes =
            linked && key !== 'side' ? Object.fromEntries(edges.map((k) => [k, v])) : { [key]: v }
          o.wrapRule = W.rule({ ...o.wrapRule, ...changes })
        } else if (key === 'shape' || key === 'ignore' || key === 'minWidth') {
          if (key === 'shape') editShape = ''
          if (key === 'shape' && v === 'custom') return startOutline('frame', false)
          f.textArea = W.area({ ...currentFrame(), [key]: v })
        } else if (key === 'align') {
          T.settings(f, {
            format: { align: v === 'justify' ? 'start' : v },
            values: { justify: v === 'justify' },
          })
        } else if (['vertical', 'padding', 'columns'].includes(key)) {
          T.settings(f, { values: { [key]: v } })
        } else if (['size', 'w', 'h', 'leading'].includes(key)) {
          T.settings(f, { format: { [key === 'size' ? 'fs' : key]: v } })
        }
      })
    }
    ui.action = (key) => {
      if (busy || pointer) return
      const [cmd, arg] = key.split(':')
      const o = source()
      if (cmd === 'accept') {
        if (base !== doc) throw Error('The active figure changed. Open text wrap again.')
        if (empty) return
        T.refresh(working)
        return L.accept(working, [frameId])
      }
      if (cmd === 'undo' || cmd === 'redo') return back(cmd === 'redo')
      if (cmd === 'clean') {
        clean = !clean
        return preview()
      }
      if (cmd === 'page' || cmd === 'focus') {
        zoom = cmd
        return preview()
      }
      if (cmd === 'boundary')
        return patch(() => {
          W.edit(working, [target()], { action: 'boundary', from: artId })
          editShape = 'frame'
          clean = false
          currentPoint = -1
        })
      if (cmd === 'pick') return chooseLayer(arg)
      if (cmd === 'new') {
        return ui.overlay(
          'Add a text frame',
          f('', 'Text', '', 'textarea', {
            maxlength: 4000,
            placeholder: 'Enter a paragraph or figure legend',
          }),
          'Add frame',
          (form) => {
            const text = form.querySelector('textarea').value
            if (!text.trim()) throw Error('Enter some text.')
            patch(() => {
              const n = fresh()
              n.text = text
              working.things.push(n)
              chooseFrame(n.id)
              if (o) enable(o, true)
            })
          },
        )
      }
      if (cmd === 'trace') {
        return ui.overlay(
          'Trace image edge',
          help(
            'Build a wrap outline from the visible edge of this layer. Adjust the points after tracing.',
          ) +
            number('', 'Detail · 4–60 bands', precision, 4, 60, 1) +
            number('', 'Minimum opacity · 1–255', threshold, 1, 255, 1) +
            check('', 'Ignore white backgrounds', ignoreWhite),
          'Trace edge',
          async (pop) => {
            const values = pop.querySelectorAll('input')
            precision = values[0].valueAsNumber
            threshold = values[1].valueAsNumber
            ignoreWhite = values[2].checked
            await traceArtwork()
          },
          'scan-line',
        )
      }
      if (cmd === 'link') {
        linked = !linked
        if (!linked) return renderPropsWithIcons()
        return patch(() => {
          for (const k of edges) o.wrapRule[k] = o.wrapRule.top
        })
      }
      if (cmd === 'points') return editShape === arg ? startOutline(arg) : patch(() => startOutline(arg))
      if (cmd === 'mode')
        return patch(() => {
          enable(o, true)
          clean = false
          if (arg === 'custom') return startOutline('art', false)
          o.wrapRule = W.rule({ ...o.wrapRule, mode: arg })
          editShape = ''
          currentPoint = -1
        })
      if (cmd === 'reset') {
        const original = originalLayers.get(o.id)
        if (original)
          return patch(() => {
            o.x = original.x
            o.y = original.y
          })
      }
    }
    function renderPropsWithIcons() {
      renderProps()
      icons()
    }

    function location(e) {
      const root = stage.firstElementChild
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(root.getScreenCTM().inverse())
      return [p.x, p.y]
    }
    function local(pt, o) {
      const [x, y] = W.fromWorld(o, pt)
      return [limit(x / Math.max(0.001, o.w), -2, 3), limit(y / Math.max(0.001, o.h), -2, 3)]
    }
    function deletePoint(index) {
      const ps = outlinePoints()
      if (!ps || index < 0 || ps.length < 4) return
      patch(() => {
        ps.splice(index, 1)
        if (editShape === 'art') W.rule(source().wrapRule)
        else W.area(target().textArea)
        currentPoint = -1
      })
    }
    stage.onpointerdown = (e) => {
      if (busy || pointer || e.button !== 0 || clean) return
      const knot = e.target.dataset.wrapPoint
      const move = e.target.dataset.wrapMove
      if (knot == null && !move) return
      e.preventDefault()
      stage.focus()
      const o = knot == null ? source() : edits()
      if (knot != null && e.altKey) return deletePoint(+knot)
      currentPoint = knot == null ? -1 : +knot
      pointer = {
        id: e.pointerId,
        kind: knot == null ? 'move' : 'edit',
        box: view,
        p: location(e),
        o,
        x: o.x,
        y: o.y,
        before: snap(),
      }
      stage.setPointerCapture(e.pointerId)
    }
    stage.onpointermove = (e) => {
      if (pointer?.id !== e.pointerId) return
      const point = location(e)
      const { o, p, x, y, kind } = pointer
      if (!pointer.moved && distance(...point, p) < 0.01) return
      pointer.moved = true
      if (kind === 'edit') outlinePoints()[currentPoint] = local(point, o)
      else {
        if (o.textPin)
          TextPins.move(
            working,
            o,
            pointer.before.changes.find((v) => v.id === o.id),
            point[0] - p[0],
            point[1] - p[1],
            [],
          )
        o.x = limit(x + point[0] - p[0], -50000, 50000)
        o.y = limit(y + point[1] - p[1], -50000, 50000)
      }
      previewSoon()
    }
    stage.onpointerup =
      stage.onpointercancel =
      stage.onlostpointercapture =
        (e) => {
          if (pointer?.id !== e.pointerId) return
          const before = pointer.before,
            moved = pointer.moved
          pointer = null
          try {
            if (e.type === 'pointercancel') restore(before)
            else if (moved) {
              if (editShape === 'frame') W.area(currentFrame())
              if (editShape === 'art') W.rule(source().wrapRule)
              remember(before)
            }
            preview()
          } catch (err) {
            restore(before)
            render()
            ui.check(err)
          }
        }
    stage.ondblclick = (e) => {
      if (busy || !editShape || pointer || !e.target.dataset.wrapAdd) return
      const ps = outlinePoints()
      if (ps.length >= 256) return ui.message('Use up to 256 points.', true)
      const o = edits(),
        p = location(e)
      let best = Infinity,
        at = -1
      for (let i = 0; i < ps.length; i++) {
        const [x, y] = W.project(o, ps[i]),
          [u, v] = W.project(o, ps[(i + 1) % ps.length])
        const f = limit(
          ((p[0] - x) * (u - x) + (p[1] - y) * (v - y)) / ((u - x) ** 2 + (v - y) ** 2 || 1),
          0,
          1,
        )
        const d = distance(x + (u - x) * f, y + (v - y) * f, p)
        if (d < best) {
          best = d
          at = i + 1
        }
      }
      patch(() => {
        ps.splice(at, 0, local(p, o))
        currentPoint = at
      })
      stage.focus()
    }
    ui.keys = (e) => {
      if (e.target.closest?.('input,textarea,select') || busy || pointer) return
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        return back(e.shiftKey)
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        return deletePoint(currentPoint)
      }
      const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
      if (!delta || clean || (!source() && currentPoint < 0)) return
      e.preventDefault()
      const [dx, dy] = delta.map((n) => n * (e.shiftKey ? 10 : 1))
      patch(
        () => {
          if (currentPoint >= 0 && outlinePoints()) {
            const p = outlinePoints(),
              o = edits(),
              [x, y] = W.project(o, p[currentPoint])
            p[currentPoint] = local([x + dx, y + dy], o)
          } else if (source()) {
            source().x = limit(source().x + dx, -50000, 50000)
            source().y = limit(source().y + dy, -50000, 50000)
          }
        },
        { field: 'nudge', full: false },
      )
    }
    ui.dirty = () => dirty
    const resize = new ResizeObserver(previewSoon)
    resize.observe(stage)
    ui.events.signal.addEventListener(
      'abort',
      () => {
        resize.disconnect()
        cancelAnimationFrame(raf)
      },
      { once: true },
    )
    render()
    if (!first) {
      const input = q('#tw-frame textarea')
      input.select()
    }
    loadDoc(working).then(preview).catch(ui.check)
  }
  return { open }
})()
acts.textWrap = () => WrapUI.open()
