// An isolated draft inside Brush studio. Apply commits one studio undo step.
const BrushContourUI = (() => {
  const M = BioBrush,
    C = M.contours
  const fmt = (v) => Math.round(v * 100000) / 100000
  const pct = (v) => Math.round(v * 10000) / 100
  const safe = (n, a, b) => Math.max(a, Math.min(n, b))
  const button = (key, title, icon, text = '', attrs = '') =>
    `<button type="button" data-bm="${key}" title="${title}" aria-label="${title}" ${attrs}>${icon ? ico(icon) : ''}${text ? '<span>' + text + '</span>' : ''}</button>`
  const numeric = (key, title, min = -500, max = 500) =>
    `<label>${title}<input type="number" step="any" min="${min}" max="${max}" data-f="${key}" required></label>`
  const style = (key, title) =>
    `<label class="bm-ink"><span>${title}</span><select data-f="${key}"><option value="color">Main</option><option value="detail">Detail</option><option value="edge">Edge</option><option value="none">None</option><option value="custom">Custom</option></select><input type="color" aria-label="Custom ${title.toLowerCase()}" data-f="${key}Ink"></label>`
  const roles = (t, p) => ['fill', 'stroke'].map((k) => k + '="' + C.resolve(t, p[k]) + '"').join(' ')
  function open(ui, source, address, commit) {
    let draft = structuredClone(source)
    const scope =
      (address.section === 'pins' ? 'Marker ' : 'Layer ') +
      (address.index + 1) +
      (address.copy == null ? '' : ' · Copy ' + (address.copy + 1))
    let model = M.inspectMotif(draft, address)
    let part = Math.max(
        0,
        model.parts.findIndex((p) => p.closed && p.fill !== 'none' && !p.hidden),
      ),
      index = 0
    const history = [],
      future = []
    let drag = null,
      transform = false,
      all = false,
      view,
      previewId
    const body = `<div id="bmShape">
    <div class="bm-work">
      <div class="lab-row bm-tools">
        <div class="lab-switch">${button('points', 'Edit points', 'pen-tool', 'Points')}${button('transform', 'Move, scale and rotate', 'move', 'Transform')}</div>
        <div class="spacer"></div>
        ${button('undo', 'Undo motif edit', 'undo-2')}${button('redo', 'Redo motif edit', 'redo-2')}
        ${button('out', 'Zoom out', 'zoom-out')}${button('in', 'Zoom in', 'zoom-in')}${button('fit', 'Fit motif', 'maximize')}
      </div>
      <svg id="bmCanvas" role="application" aria-label="Editable motif. Use arrow keys to nudge the selected point." tabindex="0"></svg>
      <div id="bmHint"></div>
      <div id="bmContext"><span>On the brush</span><svg aria-label="Current brush with edited shapes"></svg></div>
    </div>
    <div class="bm-side">
      <div class="bm-target"><strong>${scope}</strong><span>${address.copy != null ? 'This copy only' : address.section === 'pins' ? 'This marker only' : 'All repeats on this layer'}</span></div>
      <div class="bm-row"><label>Part<select data-f="part"></select></label>${button('hide', 'Hide part', 'eye')}${button('reset', 'Restore part', 'rotate-ccw')}</div>
      <div id="bmPointFields">
       <div class="bm-row">${button('prev', 'Previous point', 'chevron-left')}<strong id="bmCount"></strong>${button('next', 'Next point', 'chevron-right')}${button('insert', 'Add a point after this one', 'plus')}${button('remove', 'Delete point', 'trash-2')}</div>
       <div class="bm-row">${numeric('x', 'X (%)')}${numeric('y', 'Y (%)')}</div>
       <div class="bm-row">${button('corner', 'Remove direction handles', 'triangle', 'Corner')}${button('smooth', 'Give point two direction handles', 'spline', 'Smooth')}</div>
       <label class="bm-check"><input type="checkbox" data-f="closed">Closed contour</label>
      </div>
      <div id="bmTransformFields" hidden>
       <label class="bm-check"><input type="checkbox" data-f="all">Transform all parts</label>
       <div class="bm-row">${numeric('w', 'Width (%)', 0.001, 1000)}${numeric('h', 'Height (%)', 0.001, 1000)}</div>
       <label class="bm-check"><input type="checkbox" data-f="lock">Keep aspect ratio</label>
       <div class="bm-row">${button('flipX', 'Flip horizontally', 'flip-horizontal-2', 'Flip X')}${button('flipY', 'Flip vertically', 'flip-vertical-2', 'Flip Y')}${button('rotate', 'Rotate 90 degrees', 'rotate-cw')}</div>
       <small>Sizes are percentages of the brush size.</small>
      </div>
      <div class="bm-paints">
       ${style('fill', 'Fill')}
       ${style('stroke', 'Stroke')}
       ${numeric('width', 'Stroke width (%)', 0, 50)}
      </div>
      <div class="bm-row">${button('resetAll', 'Restore the motif', 'rotate-ccw', 'Restore motif')}</div>
    </div>
    </div>`
    ui.overlay('Reshape ' + model.name.toLowerCase(), body, 'Apply shape', () => {
      if (history.length) commit(draft)
    })
    const root = document.getElementById('bmShape')
    const q = (s) => root.querySelector(s),
      field = (k) => q('[data-f="' + k + '"]'),
      btn = (k) => q('[data-bm="' + k + '"]')
    const svg = q('#bmCanvas')
    const current = () => model.parts[part]
    const selected = () => (all && transform ? model.parts : [current()])
    const sub = () => selected().map((r) => r.part)
    const size = () => C.bounds(selected(), false)
    const error = (v) =>
      (root.closest('form').querySelector('.lab-error').textContent = v?.message || v || '')
    const state = () => ({ draft, part, index })
    function restore(s) {
      draft = s.draft
      part = s.part
      index = s.index
      model = M.inspectMotif(draft, address)
    }
    function remember(s) {
      history.push(s)
      if (history.length > 60) history.shift()
      future.length = 0
    }
    function change(req, from = state(), direct = true) {
      try {
        const value = M.revise(structuredClone(from.draft), { ...address, ...req })
        const next = M.inspectMotif(value, address)
        error('')
        draft = value
        model = next
        index = safe(index, 0, current().nodes.length - 1)
        if (direct) remember(from)
        return true
      } catch (e) {
        error(e)
        return false
      }
    }
    const edit = (values, options = {}) => change({ action: 'reshape', part, values, ...options })
    const point = (values) => edit({ point: { index, ...values } })
    const move = (value) => change({ action: 'reshape', parts: sub(), values: { transform: value } })
    function fields() {
      const p = current(),
        v = p.nodes[index]
      const text = (k, s) => (field(k).value = s)
      field('part').innerHTML = LabUI.options(
        model.parts.map((r) => [
          String(r.part),
          r.part + 1 + ' · ' + r.name + (r.hidden ? ' (hidden)' : ''),
        ]),
        part,
      )
      btn('undo').disabled = !history.length
      btn('redo').disabled = !future.length
      btn('hide').innerHTML = ico(p.hidden ? 'eye-off' : 'eye')
      btn('hide').title = p.hidden ? 'Show part' : 'Hide part'
      btn('hide').setAttribute('aria-label', btn('hide').title)
      btn('reset').disabled = !model.edits.some((t) => t.part === part)
      btn('resetAll').disabled = !model.edits.length
      for (const [key, value] of [
        ['points', !transform],
        ['transform', transform],
      ]) {
        btn(key).classList.toggle('is-on', value)
        btn(key).setAttribute('aria-pressed', String(value))
      }
      q('#bmPointFields').hidden = transform
      q('#bmTransformFields').hidden = !transform
      field('all').checked = all
      q('#bmCount').textContent = 'Point ' + (index + 1) + ' of ' + p.nodes.length
      btn('insert').disabled = p.nodes.length >= 80 || (!p.closed && index === p.nodes.length - 1)
      btn('remove').disabled = p.nodes.length <= (p.closed ? 3 : 2)
      const curved = v.slice(2).some(Boolean)
      btn('smooth').classList.toggle('is-on', curved)
      btn('corner').classList.toggle('is-on', !curved)
      text('x', pct(v[0]))
      text('y', pct(v[1]))
      field('closed').checked = p.closed
      const box = size()
      for (const k of ['w', 'h']) {
        field(k).disabled = box[k] < 0.00001
        text(k, pct(box[k]))
      }
      for (const k of C.paints) {
        const c = C.resolve(model, p[k])
        text(k, p[k].startsWith('#') ? 'custom' : p[k])
        text(k + 'Ink', c === 'none' ? model.color : c)
        field(k + 'Ink').classList.toggle('bm-none', c === 'none')
      }
      text('width', pct(p.width))
      q('#bmHint').textContent = transform
        ? 'Drag a shape or its handles. Hold Shift to keep proportions.'
        : 'Drag a point to reshape. Hold Option or Alt to turn one handle independently.'
      icons()
    }
    function context() {
      if (!root.isConnected) return
      const output = M.compile(draft)
      const stage = q('#bmContext svg')
      const pos = output.positions.filter((p) =>
        address.section === 'pins'
          ? p.pin === address.index
          : p.track === address.index && (address.copy == null || p.copy === address.copy),
      )
      const focus = pos[Math.floor(pos.length / 2)]
      let turn = 0
      if (focus) {
        const h = output.geometry.at(focus.at)
        turn = (-h.angle * 180) / Math.PI
        const scale = draft.ribbon[address.section][address.index].size
        const unit = Math.max(1, h.unit * scale)
        const box = model.bounds
        const reach = Math.max(
          0.56,
          Math.abs(box.x),
          Math.abs(box.x + box.w),
          Math.abs(box.y),
          Math.abs(box.y + box.h),
        )
        const size = Math.max(1.45, reach * 2.15) * unit
        const width = (size * stage.clientWidth) / Math.max(1, stage.clientHeight)
        stage.setAttribute('viewBox', [focus.x - width / 2, focus.y - size / 2, width, size].join(' '))
      } else {
        const b = M.bounds(output) || { x: 0, y: 0, width: draft.w, height: draft.h }
        stage.setAttribute('viewBox', [b.x, b.y, Math.max(1, b.width), Math.max(1, b.height)].join(' '))
      }
      stage.innerHTML = focus
        ? '<g transform="rotate(' + turn + ' ' + focus.x + ' ' + focus.y + ')">' + M.svg(output) + '</g>'
        : M.svg(output)
    }
    function fit() {
      const box = model.bounds
      const pad = Math.max(0.025, Math.max(box.w, box.h) * 0.17, ...model.parts.map((p) => p.width * 0.75))
      view = { x: box.x - pad, y: box.y - pad, w: box.w + 2 * pad, h: box.h + 2 * pad }
    }
    function zoom(factor, center) {
      const x = center?.[0] ?? view.x + view.w / 2,
        y = center?.[1] ?? view.y + view.h / 2
      if (Math.max(view.w, view.h) * factor < 0.02 || Math.max(view.w, view.h) * factor > 25) return
      view = {
        x: x + (view.x - x) * factor,
        y: y + (view.y - y) * factor,
        w: view.w * factor,
        h: view.h * factor,
      }
      draw()
    }
    const coords = (e) => {
      const v = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse())
      return [v.x, v.y]
    }
    function draw() {
      svg.setAttribute('viewBox', [view.x, view.y, view.w, view.h].join(' '))
      const z = 1 / (svg.getScreenCTM()?.a || 400),
        p = current()
      const xy = ([x, y]) => 'cx="' + x + '" cy="' + y + '"'
      const line = ([x, y], [a, b]) => `<line class="bm-link" x1="${x}" y1="${y}" x2="${a}" y2="${b}"/>`
      let code = '<g stroke-linecap="round" stroke-linejoin="round">'
      for (const v of model.parts) {
        if (v.hidden) continue
        const d = C.path(v.nodes, v.closed)
        code += `<path data-piece="${v.part}" d="${d}" ${roles(model, v)} stroke-width="${v.width}"/>`
        if (v.fill === 'none')
          code += `<path data-piece="${v.part}" d="${d}" fill="none" stroke="transparent" stroke-width="${Math.max(v.width, 10 * z)}"/>`
      }
      code += '</g>'
      for (const v of selected())
        code += `<path class="bm-outline" d="${C.path(v.nodes, v.closed)}" ${v.hidden ? 'stroke-dasharray="4 3"' : ''}/>`
      if (transform) {
        const { x, y, w, h, center } = size(),
          [mx, my] = center,
          dx = Math.max(w / 2, 12 * z),
          dy = Math.max(h / 2, 12 * z)
        code += `<rect class="bm-outline" x="${mx - dx}" y="${my - dy}" width="${dx * 2}" height="${dy * 2}"/>`
        for (const [sx, sy] of [
          [-1, -1],
          [0, -1],
          [1, -1],
          [1, 0],
          [1, 1],
          [0, 1],
          [-1, 1],
          [-1, 0],
        ]) {
          if ((!w && sx) || (!h && sy)) continue
          const a = mx + dx * sx,
            b = my + dy * sy
          code += `<rect data-scale="${sx},${sy}" class="bm-knob" style="cursor:${!sx ? 'ns' : !sy ? 'ew' : sx === sy ? 'nwse' : 'nesw'}-resize" x="${a - 5 * z}" y="${b - 5 * z}" width="${10 * z}" height="${10 * z}" rx="${z}"/>`
        }
        code +=
          line([mx, my - dy], [mx, my - dy - 24 * z]) +
          `<circle class="bm-rotate" data-rotate="1" cx="${mx}" cy="${my - dy - 24 * z}" r="${5.5 * z}"/>`
      } else {
        const a = p.nodes[index]
        for (const i of [2, 4]) {
          if (a[i] === 0 && a[i + 1] === 0) continue
          const h = C.handle(a, i)
          code += line(a, h) + `<circle data-arm="${i}" class="bm-arm" ${xy(h)} r="${5 * z}"/>`
        }
        for (const [i, t] of p.nodes.entries())
          code += `<circle class="bm-node${index === i ? ' bm-selected' : ''}" data-node="${i}" ${xy(t)} r="${z * (index === i ? 6 : 5)}"/>`
      }
      svg.innerHTML = code
    }
    function refresh() {
      fields()
      draw()
      context()
    }
    function historyStep(redo) {
      const a = redo ? future : history
      if (a.length) {
        ;(redo ? history : future).push(state())
        restore(a.pop())
      }
    }
    function action(k) {
      error('')
      if (k === 'fit') {
        fit()
        draw()
        return
      }
      if (k === 'in' || k === 'out') return zoom(k === 'in' ? 0.75 : 1 / 0.75)
      const p = current()
      if (k === 'undo' || k === 'redo') historyStep(k === 'redo')
      else if (k === 'points' || k === 'transform') transform = k === 'transform'
      else if (k === 'prev' || k === 'next')
        index = (index + p.nodes.length + (k === 'prev' ? -1 : 1)) % p.nodes.length
      else if (k === 'insert') {
        if (point({ split: 0.5 })) index++
      } else if (k === 'remove') point({ remove: true })
      else if (k === 'smooth' || k === 'corner') point({ [k]: true })
      else if (k === 'flipX' || k === 'flipY') move({ scale: k === 'flipX' ? [-1, 1] : [1, -1] })
      else if (k === 'rotate') move({ rotate: 90 })
      else if (k === 'hide') edit({ hidden: !p.hidden })
      else if (k === 'reset' || k === 'resetAll')
        change({ action: 'resetShape', ...(k === 'reset' ? { part } : {}) })
      refresh()
    }
    root.onclick = (e) => {
      const b = e.target.closest('[data-bm]')
      if (b && !b.disabled) action(b.dataset.bm)
    }
    root.onchange = (e) => {
      const el = e.target,
        k = el.dataset.f,
        value = el.value
      if (!k) return
      if (!el.checkValidity()) {
        el.reportValidity()
        return
      }
      if (k === 'part') {
        part = +value
        index = 0
      } else if (k === 'all') all = el.checked
      else if (k === 'closed') edit({ closed: el.checked })
      else if (k === 'width') edit({ width: +value / 100 })
      else if (k === 'x' || k === 'y') {
        const v = current().nodes[index].slice(0, 2)
        v[k === 'x' ? 0 : 1] = +value / 100
        point({ to: v })
      } else if (k === 'w' || k === 'h') {
        const factor = +value / 100 / size()[k]
        move({
          scale: [
            k === 'w' || field('lock').checked ? factor : 1,
            k === 'h' || field('lock').checked ? factor : 1,
          ],
        })
      } else if (k === 'fill' || k === 'stroke')
        edit({ [k]: value === 'custom' ? field(k + 'Ink').value : value })
      else if (k.endsWith('Ink')) edit({ [k.slice(0, -3)]: value })
      refresh()
    }
    svg.onwheel = (e) => {
      e.preventDefault()
      if (!drag) zoom(e.deltaY < 0 ? 0.85 : 1 / 0.85, coords(e))
    }
    svg.onpointerdown = (e) => {
      if (drag || (e.button !== 0 && e.button !== 1)) return
      svg.focus({ preventScroll: true })
      const { piece, node, arm, scale, rotate } = e.target.dataset
      const pan = e.button === 1 || [piece, node, arm, scale, rotate].every((v) => v == null)
      if (!pan && piece != null && part !== +piece) {
        part = +piece
        index = 0
      }
      if (!pan && node != null) index = +node
      const start = coords(e)
      drag = {
        id: e.pointerId,
        start,
        xy: [e.clientX, e.clientY],
        pan,
        view,
        zoom: svg.getScreenCTM().a,
        from: state(),
        model,
        part,
        index,
        box: size(),
        node,
        arm,
        scale,
        rotate,
        changed: false,
      }
      svg.setPointerCapture(e.pointerId)
      e.preventDefault()
      fields()
      draw()
    }
    svg.onpointermove = (e) => {
      if (!drag || drag.id !== e.pointerId) return
      const { start, from, pan, node, arm, scale, rotate, box } = drag
      const dx = (e.clientX - drag.xy[0]) / drag.zoom,
        dy = (e.clientY - drag.xy[1]) / drag.zoom
      if (pan) {
        view = { ...drag.view, x: drag.view.x - dx, y: drag.view.y - dy }
        draw()
        return
      }
      const original = drag.model.parts[drag.part],
        p = original.nodes[drag.index]
      const a = start[0] + dx,
        b = start[1] + dy
      let values
      if (node != null) {
        const horizontal = e.shiftKey && Math.abs(dx) > Math.abs(dy),
          vertical = e.shiftKey && !horizontal
        values = {
          point: { index: +node, to: [fmt(p[0] + (vertical ? 0 : dx)), fmt(p[1] + (horizontal ? 0 : dy))] },
        }
      } else if (arm != null) {
        const i = +arm,
          j = 6 - i
        const v = [fmt(p[i] + dx), fmt(p[i + 1] + dy)]
        const target = { index: drag.index, [i === 2 ? 'in' : 'out']: v }
        if (!e.altKey) {
          const dist = Math.hypot(...v),
            opposite = Math.hypot(p[j], p[j + 1])
          if (dist && opposite) target[j === 2 ? 'in' : 'out'] = v.map((u) => fmt((-u * opposite) / dist))
        }
        values = { point: target }
      } else if (scale != null) {
        const [sx, sy] = scale.split(',').map(Number)
        const [cx, cy] = box.center
        const multiplier = e.altKey ? 2 : 1
        let u = sx ? safe(1 + (dx * sx * multiplier) / box.w, 0.025, 25) : 1
        let v = sy ? safe(1 + (dy * sy * multiplier) / box.h, 0.025, 25) : 1
        if (e.shiftKey || field('lock').checked) u = v = Math.abs(u - 1) > Math.abs(v - 1) ? u : v
        values = {
          transform: {
            scale: [u, v],
            pivot: e.altKey ? box.center : [cx - (sx * box.w) / 2, cy - (sy * box.h) / 2],
          },
        }
      } else if (rotate != null) {
        const angle = (x, y) => Math.atan2(y - box.center[1], x - box.center[0])
        const deg = ((angle(a, b) - angle(...start)) * 180) / Math.PI
        values = { transform: { rotate: e.shiftKey ? Math.round(deg / 15) * 15 : deg } }
      } else values = { transform: { translate: [fmt(dx), fmt(dy)] } }
      if (change({ action: 'reshape', parts: sub(), values }, from, false)) {
        drag.changed = true
        draw()
        if (!previewId)
          previewId = requestAnimationFrame(() => {
            previewId = null
            if (drag) context()
          })
      }
    }
    function stop(e, cancel = false) {
      if (!drag || (e?.pointerId != null && drag.id !== e.pointerId)) return
      const { from, changed, id } = drag
      drag = null
      if (svg.hasPointerCapture(id)) svg.releasePointerCapture(id)
      if (cancel) restore(from)
      else if (changed) remember(from)
      refresh()
    }
    svg.onpointerup = (e) => stop(e)
    svg.onpointercancel = (e) => stop(e, true)
    svg.onlostpointercapture = (e) => stop(e)
    root.onkeydown = (e) => {
      const k = e.key.toLowerCase()
      if (drag) {
        if (k === 'escape') {
          e.preventDefault()
          stop(null, true)
        }
        return
      }
      if (e.target.matches('input,select,textarea')) {
        if (k === 'enter') {
          e.preventDefault()
          e.target.blur()
          svg.focus()
        }
        return
      }
      if ((e.metaKey || e.ctrlKey) && k === 'z') {
        action(e.shiftKey ? 'redo' : 'undo')
        e.preventDefault()
        return
      }
      if (e.target !== svg) return
      const delta = { arrowleft: [-1, 0], arrowright: [1, 0], arrowdown: [0, 1], arrowup: [0, -1] }[k]
      if (delta) {
        const [x, y] = delta.map((v) => v * (e.shiftKey ? 0.05 : e.altKey ? 0.001 : 0.01))
        if (transform) move({ translate: [x, y] })
        else {
          const p = current().nodes[index]
          point({ to: [fmt(p[0] + x), fmt(p[1] + y)] })
        }
        e.preventDefault()
        refresh()
      } else if ((k === 'delete' || k === 'backspace') && !btn('remove').disabled && !transform) {
        e.preventDefault()
        action('remove')
      } else if (k === '+' || k === '-' || k === '0') {
        e.preventDefault()
        action(k === '0' ? 'fit' : k === '+' ? 'in' : 'out')
      }
    }
    const observer = new ResizeObserver(() => {
      if (!root.isConnected) return observer.disconnect()
      if (!drag) {
        draw()
        context()
      }
    })
    observer.observe(svg)
    fit()
    refresh()
    svg.focus({ preventScroll: true })
  }
  return { open }
})()
