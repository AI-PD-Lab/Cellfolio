// Blend and repeat share one model and one preview. Only Apply writes to the
// document. Endpoint moves and the new links belong to the same undo step.
const SequenceUI = (() => {
  const M = Sequences
  let active = false
  function transact(commands) {
    const next = engine.author.edit(doc, commands, sel)
    active = true
    try {
      change(() => {
        doc = next.doc
        sel = next.selection
      })
    } finally {
      active = false
    }
  }
  function related(o) {
    return !!o && (!!o.sequence || doc.things.some((v) => v.sequence?.plan.stops.includes(o.id)))
  }
  function command(action) {
    try {
      if (action === 'sources' || action === 'select') {
        sel = M.apply(doc, current(), { action }).map((o) => o.id)
        paint()
        if (panel === 'layers') panelUI()
      } else transact([{ op: 'sequence', ids: sel, options: { action } }])
    } catch (e) {
      toast(e.message)
    }
  }
  function thumb(k) {
    const fill = ['#5f48cb', '#7560da', '#547fce', '#3196bc', '#169d9f']
    let s = ''
    const dot = (x, y, r, i) => {
      s += '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + fill[i % 5] + '"/>'
    }
    for (let i = 0; i < 5; i++) {
      if (k === 'line') dot(7 + i * 14, 18, 4.7, i)
      if (k === 'grid') for (let j = 0; j < 3; j++) dot(10 + i * 12, 7 + j * 11, 3.8, i)
      if (k === 'blend') {
        const w = 10 + i * 2
        s +=
          '<rect x="' +
          (1 + i * 14) +
          '" y="' +
          (18 - w / 2) +
          '" width="' +
          w +
          '" height="' +
          w +
          '" rx="' +
          i * 2.2 +
          '" fill="' +
          fill[i] +
          '"/>'
      }
      if (k === 'path') dot(7 + i * 14, 19 - 10 * Math.sin((i * Math.PI) / 2), 5, i)
      if (k === 'field') {
        dot([9, 19, 33, 45, 62][i], [13, 26, 10, 26, 18][i], 4 + (i % 3), i)
        dot([11, 20, 32, 49, 60][i], [28, 6, 23, 9, 30][i], 2.5, i)
      }
    }
    if (k === 'symmetry') {
      for (let j = 0; j < 6; j++) {
        const a = (j * Math.PI) / 3
        dot(38 + Math.cos(a) * 14, 19 + Math.sin(a) * 14, 3.8, j % 5)
        dot(38 + Math.cos(a) * 7, 19 + Math.sin(a) * 7, 2, j % 5)
      }
    }
    if (k === 'ring' || k === 'spiral')
      for (let i = 0; i < (k === 'ring' ? 10 : 15); i++) {
        const a = (i * Math.PI) / 5,
          r = k === 'ring' ? 15 : 4 + i * 0.93
        dot(36 + Math.cos(a) * r * 1.35, 18 + Math.sin(a) * r * 0.94, k === 'ring' ? 3.7 : 2.5, i)
      }
    return '<svg viewBox="0 0 76 38" aria-hidden="true">' + s + '</svg>'
  }
  function open(fresh = false) {
    const origin = doc,
      all = doc.things,
      index = new Map(all.map((o) => [o.id, o]))
    const selected = sel.map((id) => index.get(id)).filter(Boolean)
    let old = []
    if (!fresh && selected.some(related)) {
      try {
        old = M.find(all, selected)
      } catch (e) {
        if (selected.some((o) => o.sequence)) return toast(e.message)
      }
    }
    const editing = old.length > 0,
      existing = old[0]?.sequence
    if (!editing && !selected.length)
      return toast('Select a shape or icon to repeat, or two or more shapes to blend.')
    const ordered = editing ? existing.plan.stops.map((k) => index.get(k)) : selected
    const vector = ordered.filter(M.blendable)
    const source = ordered.find((o) => M.repeatable(o) && !M.blendable(o)) || ordered.find(M.repeatable)
    if (!editing && (!source || selected.some((v) => !M.repeatable(v))))
      return toast('Choose independent artwork or detach generated copies first.')
    const curves = all.filter(M.blendable)
    const list = all.filter(M.repeatable)
    const others = all.filter((o) => !old.includes(o))
    const hints = {
      symmetry:
        'Drag the center or the violet dot in the preview. Hold Shift to snap the mirror axis to 15°.',
      line: 'Set the distance between neighbors. Drag the original on the preview to move the row.',
      grid: 'Count includes the first object. A stagger offsets alternate rows by a percentage of the column spacing.',
      ring: 'The original sits at the start angle. A full ring skips the duplicate endpoint.',
      spiral: 'Choose the start and end radii. A sweep of 720° makes two turns.',
      path: 'A translated copy of the guide starts at the original. You can hide the guide on the canvas.',
      blend:
        'Drag numbered originals. Change their order on the left. To follow a path, choose a guide on the right.',
      field:
        'The original anchors a rectangular area. Change the seed for another reproducible distribution.',
    }
    const ids = ordered.map((o) => o.id)
    const guideOf = (id) =>
      curves.find((o) => ids.includes(o.id) && o.id !== id)?.id || curves.find((o) => o.id !== id)?.id
    const choice =
      vector.length === ordered.length && vector.length >= 2
        ? 'blend'
        : ordered.length > 1 && vector.length
          ? 'path'
          : 'line'
    const first = source || ordered[0]
    function settings(mode, stops = ids) {
      const x = index.get(stops[0]) || first
      const w = Math.min(3000, Math.max(12, Math.ceil(x.w + 18))),
        h = Math.min(3000, Math.max(12, Math.ceil(x.h + 18)))
      return {
        ...M.initial,
        mode,
        stops: mode === 'blend' ? stops : [x.id],
        dx: w,
        dy: mode === 'line' ? 0 : h,
        radius: Math.min(1500, Math.max(70, w * 1.9)),
        outer: Math.min(2800, Math.max(150, w * 3)),
        angle: mode === 'ring' ? -90 : 0,
        count: mode === 'grid' ? 12 : mode === 'ring' ? 10 : mode === 'spiral' ? 18 : 6,
        cycle: mode !== 'spiral',
        ...(mode === 'symmetry'
          ? { spokes: 1, mirror: true, centerX: doc.w / 2, centerY: doc.h / 2, angle: 90 }
          : {}),
        ...(mode === 'path' ? { guide: guideOf(x.id) } : {}),
        ...(mode === 'spiral' ? { sweep: 720 } : {}),
        ...(mode === 'field'
          ? { count: 24, dx: Math.min(w * 5, 5000), dy: Math.min(h * 4, 5000), spin: 18, vary: 20 }
          : {}),
      }
    }
    let p = editing
      ? structuredClone(existing.plan)
      : settings(choice, choice === 'blend' ? ids : [first.id])
    let moves = {},
      which = -1,
      scope = 'fit',
      zoom = 1,
      boxes = true,
      drag = null,
      valid = false,
      raf = 0,
      live = true,
      frame = null
    const before = [],
      after = []
    const state = () => JSON.stringify([p, moves, live])
    const initial = state()
    let last = initial
    const { show, button: b, field: f, both, section, help, unfold, toggle } = LabUI
    const ui = show({
      name: 'Blend & repeat',
      icon: 'repeat',
      cls: 'arrange-studio',
      toolbar:
        b('undo', 'undo-2', '', 'Undo setting') +
        b('redo', 'redo-2', '', 'Redo setting') +
        '<span class="lab-divider"></span>' +
        f('live', 'Keep linked', true, 'check'),
      left: '<div class="lab-scroll" id="sqSources"></div>',
      center:
        '<div class="lab-row sq-header"><div id="sqScope"></div><div class="spacer"></div><span id="sqCount"></span>' +
        b('handles', 'move', '', 'Show source handles') +
        b('out', 'minus', '', 'Zoom out') +
        b('fit', 'scan', '', 'Fit artwork') +
        b('in', 'plus', '', 'Zoom in') +
        '</div>' +
        '<div id="sqSurface"><svg xmlns="http://www.w3.org/2000/svg" aria-label="Arrangement preview"></svg></div>' +
        '<p id="sqHint"></p>',
      right: '<div class="lab-scroll" id="sqSettings"></div>',
      bottom: b('reset', 'rotate-ccw', 'Reset'),
      accept: editing ? 'Apply changes' : 'Apply to figure',
    })
    const q = ui.query,
      button = (key) => q('[data-cmd="' + key + '"]'),
      svg = q('#sqSurface svg')
    const caption = (o) => {
      const t =
        o.layerName ||
        { rect: 'Rectangle', ellipse: 'Ellipse', line: 'Line', path: 'Curve' }[o.kind] ||
        layerCaption(o) ||
        o.kind
      return (t[0].toUpperCase() + t.slice(1)).slice(0, 55)
    }
    function left() {
      const el = q('#sqSources'),
        y = el.scrollTop
      const modes = Object.entries(M.modes)
        .map(
          ([k, v]) =>
            '<button type="button" class="sq-mode' +
            (k === p.mode ? ' is-on' : '') +
            '" data-cmd="mode:' +
            k +
            '" aria-pressed="' +
            (k === p.mode) +
            '">' +
            thumb(k) +
            '<span>' +
            esc(k === 'path' ? 'Curve' : v) +
            '</span></button>',
        )
        .join('')
      const blend = p.mode === 'blend',
        sources = blend ? curves : list
      const items = p.stops
        .map((id, i) => {
          const choices = sources
            .filter((o) => o.id === id || !p.stops.includes(o.id))
            .map((o) => [o.id, caption(o)])
          return (
            '<div class="sq-item"><span class="sq-index">' +
            (i + 1) +
            '</span>' +
            f('stop:' + i, 'Original ' + (i + 1), id, 'select', { choices }) +
            (blend
              ? '<div>' +
                b('up:' + i, 'chevron-up', '', 'Move earlier', '', i ? '' : 'disabled') +
                b(
                  'down:' + i,
                  'chevron-down',
                  '',
                  'Move later',
                  '',
                  i < p.stops.length - 1 ? '' : 'disabled',
                ) +
                '</div>' +
                b('remove:' + i, 'x', '', 'Remove from blend', '', p.stops.length > 2 ? '' : 'disabled')
              : '') +
            '</div>'
          )
        })
        .join('')
      const more = curves.filter((o) => !p.stops.includes(o.id))
      el.innerHTML =
        '<h3>Layout</h3><div class="sq-modes">' +
        modes +
        '</div><h3>' +
        (blend ? 'Blend order' : 'Original') +
        '</h3>' +
        items +
        (blend && more.length && p.stops.length < 12
          ? f('append', 'Add an original', '', 'select', {
              choices: [['', 'Select a shape…'], ...more.map((o) => [o.id, caption(o)])],
            })
          : '') +
        (editing
          ? '<div class="sq-rule"></div>' +
            help(
              'Uncheck Keep linked to make independent layers. This restores missing steps and preserves the originals.',
            )
          : '')
      el.scrollTop = y
    }
    const effective = () => (which < 0 ? p : { ...p, ...p.stages?.[which] })
    const control = (k, title, type = 'number', choices) => {
      const v = effective(),
        r = M.limits[k] || []
      return f(
        k,
        title,
        v[k] ?? '',
        type,
        type === 'select'
          ? { choices: Array.isArray(choices) ? choices : Object.entries(choices) }
          : { min: r[0], max: r[1], step: r[2] || type === 'range' ? 1 : 'any' },
      )
    }
    const pick = (k, t, l) => control(k, t, 'select', l)
    const check = (k, t) => control(k, t, 'check')
    const range = (k, t) => control(k, t, 'range')
    function right(reset = false) {
      const k = p.mode,
        v = effective(),
        blend = k === 'blend',
        circle = k === 'ring' || k === 'spiral'
      let body = '',
        order = '',
        path = '',
        color = '',
        effects = ''
      const choices = curves.filter((o) => !p.stops.includes(o.id)).map((o) => [o.id, caption(o)])
      if (k === 'symmetry') {
        body = section(
          'Symmetry',
          both(control('centerX', 'Center X'), control('centerY', 'Center Y')) +
            both(control('spokes', 'Rotations'), control('angle', 'Axis (°)')) +
            check('mirror', 'Mirror each copy') +
            b('center', 'locate', 'Center on page') +
            help(
              'Use one rotation with Mirror for a single reflection. Turn Mirror off for radial copies.',
            ),
          true,
        )
        if (reset) q('#sqSettings').innerHTML = body
        else unfold(q('#sqSettings'), body)
        return
      }
      if (blend && p.stops.length > 2) {
        const stages = [
          ['-1', 'Entire blend'],
          ...p.stops
            .slice(1)
            .map((_, i) => [
              String(i),
              'Stage ' +
                (i + 1) +
                ' → ' +
                (i + 2) +
                (Object.keys(p.stages?.[i] || {}).length ? ' · custom' : ''),
            ]),
        ]
        body +=
          '<div class="sq-which">' +
          f('stage', 'Edit settings for', which, 'select', { choices: stages }) +
          (which >= 0 ? b('clear', 'rotate-ccw', 'Use shared settings') : '') +
          '</div>'
      }
      if (blend || k === 'path') {
        path += pick('guide', 'Guide curve', [
          ['', blend ? 'Connect centers' : 'Select a curve…'],
          ...choices,
        ])
        if (v.guide)
          path +=
            both(control('start', 'Start (%)'), control('end', 'End (%)')) +
            check('reverse', 'Reverse curve')
        if (blend && !v.guide) path += control('bend', 'Bend (px)')
        if (k === 'path' && v.guide) path += b('snap', 'locate', 'Move to guide start')
        if (k === 'path' && !choices.length) path += help('Draw a separate curve with the Pen tool first.')
        path += check('follow', 'Follow tangent')
        if (k === 'path') path += check('cycle', 'Skip duplicate on a closed path')
      }
      if (blend || k === 'path' || k === 'ring') {
        order += f('distance', 'Set by', v.spacing ? 'distance' : 'count', 'select', {
          choices: [
            ['count', 'Number of steps'],
            ['distance', 'Distance in pixels'],
          ],
        })
      }
      order += v.spacing
        ? control('spacing', 'Target distance (px)')
        : blend
          ? control('steps', 'Intermediate shapes')
          : control('count', 'Total objects')
      if (k === 'field') {
        order += pick('guide', 'Scatter within', [
          ['', 'Rectangular area'],
          ...choices.filter(([id]) => !Routes.line(index.get(id))),
        ])
        order += check('avoid', 'Avoid overlap') + control('gap', 'Minimum gap (px)')
        if (v.guide) order += help('Copies stay inside the outline. The original keeps its position.')
      }
      if (k === 'line' || k === 'grid' || (k === 'field' && !v.guide)) {
        order += both(
          control('dx', k === 'field' ? 'Width (px)' : 'Step X (px)'),
          control('dy', k === 'field' ? 'Height (px)' : 'Step Y (px)'),
        )
        if (k === 'grid') order += both(control('columns', 'Columns'), control('stagger', 'Stagger (%)'))
        order += control('angle', 'Layout angle (°)')
      }
      if (circle) {
        order +=
          k === 'spiral'
            ? both(control('radius', 'Start radius'), control('outer', 'End radius'))
            : control('radius', 'Radius (px)')
        order +=
          both(control('angle', 'Start (°)'), control('sweep', 'Sweep (°)')) +
          check('follow', 'Rotate along arc')
        if (k === 'ring') order += check('cycle', 'Skip duplicate endpoint')
      }
      body += section('Placement', order, true)
      if (path) body += section('Spine', path, true)
      if (blend) {
        color +=
          control('turns', 'Extra full turns') +
          pick('styleEase', 'Shape & paint', M.easing) +
          pick('turnEase', 'Rotation', M.easing)
      } else {
        color +=
          both(control('scale', 'Final size (%)'), control('fade', 'Final opacity (%)')) +
          control('twist', 'Total turn (°)')
        const src = index.get(p.stops[0])
        if (src?.color || src?.illustration) {
          color += f('useColor', 'Change color', !!p.endColor, 'check')
          if (p.endColor) color += control('endColor', 'Final color', 'color')
        }
        color += pick('styleEase', 'Appearance', M.easing) + pick('turnEase', 'Rotation', M.easing)
      }
      if (which < 0 && (blend || p.endColor)) color += pick('space', 'Color interpolation', M.spaces)
      body += section(blend ? 'Transition' : 'Appearance', color, true)
      if (!['grid', 'field'].includes(k))
        body += section(
          'Spacing',
          pick('ease', 'Position', M.easing) + range('bias', 'Favor start / end'),
          false,
        )
      if (blend) {
        effects += range('phase', 'Contour start (%)') + check('match', 'Match outlines')
        if (!v.guide) effects += check('reverse', 'Reverse destination')
        if (which < 0)
          effects += check('smooth', 'Smooth corners') + control('samples', 'Points per contour')
        body += section('Outlines', effects)
      } else
        body += section(
          'Variation',
          both(control('jitter', 'Jitter (px)'), control('spin', 'Rotation (°)')) +
            range('vary', 'Size variation (%)') +
            control('seed', 'Seed') +
            b('shuffle', 'shuffle', 'Shuffle'),
          k === 'field',
        )
      if (which < 0) body += section('Layers', check('reverseOrder', 'Reverse stacking order'), false)
      if (reset) q('#sqSettings').innerHTML = body
      else unfold(q('#sqSettings'), body)
    }
    const moved = () =>
      all.map((o) => (moves[o.id] ? { ...o, x: o.x + moves[o.id][0], y: o.y + moves[o.id][1] } : o))
    function paint() {
      if (!ui.alive()) return
      const objects = moved(),
        byId = new Map(objects.map((o) => [o.id, o]))
      const originals = p.stops.map((id) => byId.get(id)).filter(Boolean)
      let result = [],
        error = ''
      try {
        const r = M.compute(objects, p, old)
        result = r.made
        if (p.reverseOrder) result.reverse()
      } catch (e) {
        error = e.message
      }
      valid = !error
      button('undo').disabled = !before.length
      button('redo').disabled = !after.length
      button('handles').classList.toggle('is-on', boxes)
      q('#sqCount').textContent = valid ? result.length + ' generated' : ''
      q('#sqHint').textContent = hints[p.mode]
      q('#sqScope').innerHTML = toggle(
        'scope:',
        [
          ['fit', 'Selection'],
          ['page', 'Figure'],
        ],
        scope,
      )
      ui.message(
        error ||
          (live
            ? 'The originals control the generated steps. Edit one step to detach it.'
            : 'All copies will be independent.'),
        !!error,
      )
      ui.wait(!!error)
      const showAll = scope === 'page'
      const boundary = p.mode === 'field' && p.guide ? byId.get(p.guide) : null
      const visible = showAll ? others.map((o) => byId.get(o.id)) : [...originals]
      const indexAt = editing
        ? all.findIndex((o) => o.sequence?.run === existing.run)
        : all.indexOf(index.get(p.stops[0])) + 1
      const z = showAll ? indexAt : 1
      visible.splice(z, 0, ...result)
      if (!drag || !frame) {
        const pivot = p.mode === 'symmetry' ? [{ x: p.centerX, y: p.centerY, w: 0, h: 0, rot: 0 }] : []
        const bounds = geo.box([...originals, ...result, ...pivot, ...(boundary ? [boundary] : [])])
        const pad = Math.max(18, Math.max(bounds.w, bounds.h) * 0.09)
        const area = showAll
          ? { x: -doc.w * 0.035, y: -doc.h * 0.035, w: doc.w * 1.07, h: doc.h * 1.07 }
          : { x: bounds.x - pad, y: bounds.y - pad, w: bounds.w + 2 * pad, h: bounds.h + 2 * pad }
        const w = area.w / zoom,
          h = area.h / zoom
        frame = [area.x + (area.w - w) / 2, area.y + (area.h - h) / 2, w, h]
      }
      svg.setAttribute('viewBox', frame.join(' '))
      const scale = Math.max(
        frame[2] / Math.max(svg.clientWidth, 1),
        frame[3] / Math.max(svg.clientHeight, 1),
      )
      const page = showAll
        ? '<rect width="' + doc.w + '" height="' + doc.h + '" fill="white" stroke="#d7dbe9"/>'
        : ''
      if (boundary && !showAll)
        visible.unshift({ ...boundary, hidden: false, noFill: true, stroke: '#8e90af', weight: 1.6 })
      let body = page + (showAll ? Insets.bind(visible) : visible).map((o) => svgThing(o, false)).join('')
      if (boxes)
        body += originals
          .map((o, i) => {
            const b = geo.box([o]),
              size = scale * 10
            return (
              '<g data-seq-source="' +
              esc(o.id) +
              '" class="' +
              (o.locked ? 'sq-static' : '') +
              '"><rect x="' +
              b.x +
              '" y="' +
              b.y +
              '" width="' +
              Math.max(2, b.w) +
              '" height="' +
              Math.max(2, b.h) +
              '" fill="transparent" stroke="#6b4bdd" stroke-width="' +
              scale * 1.3 +
              '" stroke-dasharray="' +
              [4 * scale, 3 * scale].join(' ') +
              '"/><circle cx="' +
              b.x +
              '" cy="' +
              b.y +
              '" r="' +
              size +
              '" fill="#6646d5" stroke="white" stroke-width="' +
              scale * 1.5 +
              '"/><text text-anchor="middle" x="' +
              b.x +
              '" y="' +
              (b.y + 3.7 * scale) +
              '" font-size="' +
              scale * 11 +
              '" font-weight="650" fill="white">' +
              (i + 1) +
              '</text></g>'
            )
          })
          .join('')
      if (boxes && p.mode === 'symmetry' && !error)
        body += SymmetryUI.axis(p, scale, Math.hypot(frame[2], frame[3]))
      svg.innerHTML = body
    }
    function queue() {
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0
          paint()
        })
    }
    function save() {
      const now = state()
      if (last === now) return
      before.push(last)
      if (before.length > 70) before.shift()
      after.length = 0
      last = now
    }
    function render(reset = false) {
      if (which >= p.stops.length - 1) which = -1
      left()
      right(reset)
      q('[data-bind="live"]').checked = live
      icons()
      paint()
    }
    function restore(from, to) {
      if (!from.length) return
      to.push(state())
      last = from.pop()
      ;[p, moves, live] = JSON.parse(last)
      which = -1
      render(true)
    }
    function commit() {
      paint()
      if (!valid || drag) return
      if (doc !== origin) throw Error('The active page changed. Reopen this arrangement.')
      const cmds = Object.entries(moves)
        .filter(([id]) => p.stops.includes(id))
        .map(([id, [dx, dy]]) => ({ op: 'move', ids: [id], options: { dx, dy } }))
      cmds.push({
        op: 'sequence',
        ids: p.stops,
        options: {
          ...p,
          action: editing ? 'replace' : 'create',
          ...(editing ? { run: existing.run } : {}),
        },
      })
      if (!live) cmds.push({ op: 'sequence', options: { action: 'expand' } })
      transact(cmds)
      ui.close()
    }
    function set(k, v) {
      if (which >= 0 && (Object.hasOwn(M.defaults, k) || k === 'guide')) {
        p.stages ??= []
        while (p.stages.length <= which) p.stages.push({})
        p.stages[which][k] = v
      } else p[k] = v
    }
    ui.dirty = () => state() !== initial
    ui.action = (code) => {
      const [action, value] = code.split(':'),
        i = +value
      if (action === 'accept') return commit()
      if (action === 'undo') return restore(before, after)
      if (action === 'redo') return restore(after, before)
      if (action === 'scope') {
        scope = value
        zoom = 1
        return paint()
      }
      if (action === 'handles') {
        boxes = !boxes
        return paint()
      }
      if (['out', 'fit', 'in'].includes(action)) {
        zoom = action === 'fit' ? 1 : Math.max(0.25, Math.min(5, zoom * (action === 'in' ? 1.25 : 0.8)))
        return paint()
      }
      if (action === 'center') {
        p.centerX = doc.w / 2
        p.centerY = doc.h / 2
        save()
        return render()
      }
      if (action === 'reset') {
        ;[p, moves, live] = JSON.parse(initial)
        which = -1
      } else if (action === 'mode') {
        if (p.mode === value) return
        let stops = p.stops
        if (value === 'blend') {
          stops = [...new Set([...stops, ...ids])].filter((id) => M.blendable(index.get(id))).slice(0, 12)
          if (stops.length < 2)
            stops.push(
              ...curves
                .filter((o) => !stops.includes(o.id))
                .slice(0, 2 - stops.length)
                .map((o) => o.id),
            )
          if (stops.length < 2) return ui.message('Draw a second vector shape or line to blend.', true)
        }
        p = settings(value, stops)
        which = -1
      } else if (action === 'snap') {
        const src = index.get(p.stops[0])
        if (src.locked) return ui.message('Unlock the original before moving it.', true)
        const point = M.guideStart(index.get(p.guide), p)
        moves[src.id] = [point[0] - src.x - src.w / 2, point[1] - src.y - src.h / 2]
      } else if (action === 'shuffle') p.seed = 1 + Math.floor(Math.random() * 9999999)
      else if (action === 'clear') {
        if (p.stages) p.stages[which] = {}
      } else if (action === 'remove') {
        p.stops.splice(i, 1)
        delete p.stages
        which = -1
      } else if (action === 'up' || action === 'down') {
        const j = action === 'up' ? i - 1 : i + 1
        ;[p.stops[i], p.stops[j]] = [p.stops[j], p.stops[i]]
      }
      save()
      render(action === 'mode')
    }
    ui.field = (key, el, event) => {
      if (event === 'input' && ['checkbox', 'select-one'].includes(el.type)) return
      const numeric = el.type === 'range' || el.type === 'number'
      if (numeric && (!Number.isFinite(el.valueAsNumber) || !el.validity.valid)) {
        if (event === 'change') right()
        return
      }
      const v = el.type === 'checkbox' ? el.checked : numeric ? el.valueAsNumber : el.value
      if (key === 'stage') {
        which = +v
        return render()
      }
      if (key === 'live') live = v
      else if (key === 'distance') set('spacing', v === 'distance' ? 50 : 0)
      else if (key === 'guide') set('guide', v || undefined)
      else if (key === 'useColor') {
        if (v) p.endColor = '#4ca2a8'
        else delete p.endColor
      } else if (key.startsWith('stop:')) p.stops[+key.split(':')[1]] = v
      else if (key === 'append') {
        if (v) p.stops.push(v)
      } else set(key, v)
      if (event === 'change') save()
      if (key === 'live') paint()
      else if (['append', 'guide', 'distance', 'useColor'].includes(key) || key.startsWith('stop:'))
        render()
      else queue()
    }
    const pos = (e) => {
      const pt = svg.createSVGPoint()
      pt.x = e.clientX
      pt.y = e.clientY
      return pt.matrixTransform(svg.getScreenCTM().inverse())
    }
    svg.onpointerdown = (e) => {
      const marker = e.target.closest('[data-axis]')
      if (marker && e.button === 0 && !drag) {
        e.preventDefault()
        drag = { axis: marker.dataset.axis }
        svg.setPointerCapture(e.pointerId)
        return
      }
      const id = e.target.closest('[data-seq-source]')?.dataset.seqSource
      if (!id || drag || index.get(id)?.locked || e.button !== 0) return
      e.preventDefault()
      drag = { id, p: pos(e), start: moves[id] || [0, 0] }
      svg.setPointerCapture(e.pointerId)
    }
    svg.onpointermove = (e) => {
      if (!drag) return
      if (drag.axis) {
        const { x, y } = pos(e)
        SymmetryUI.move(p, drag.axis, x, y, e.shiftKey)
        right()
        queue()
        return
      }
      const t = pos(e),
        { id, start, p: origin } = drag
      const dx = t.x - origin.x,
        dy = t.y - origin.y
      moves[id] = [
        start[0] + (e.shiftKey && Math.abs(dy) > Math.abs(dx) ? 0 : dx),
        start[1] + (e.shiftKey && Math.abs(dx) >= Math.abs(dy) ? 0 : dy),
      ].map((v) => Math.round(v * 10) / 10)
      queue()
    }
    svg.onpointerup = svg.onlostpointercapture = () => {
      if (drag) {
        drag = null
        save()
        queue()
      }
    }
    ui.events.signal.addEventListener('abort', () => {
      if (raf) cancelAnimationFrame(raf)
    })
    new Promise((resolve) => requestAnimationFrame(resolve)).then(() => {
      if (ui.alive()) paint()
    })
    render()
  }
  return { open, applying: () => active, command, related }
})()
acts.sequences = () => SequenceUI.open()
acts.newSequence = () => SequenceUI.open(true)
acts.expandSequence = () => SequenceUI.command('expand')
acts.detachSequence = () => SequenceUI.command('detach')
acts.sequenceSources = () => SequenceUI.command('sources')
acts.sequenceSteps = () => SequenceUI.command('select')
