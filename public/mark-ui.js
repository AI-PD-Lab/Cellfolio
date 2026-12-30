// Manual marks use image coordinates. The displayed zoom is only a view
// transform. Spatial calculations are repeated by the measurement worker.
const ImageMarks = (() => {
  const b = LabUI.button
  const palette = ['#27d6b3', '#ff695f', '#ffdb5b', '#689cff', '#ce82fa', '#ff97ce', '#99de52', '#ff9451']
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(n, hi))
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
  const dec = (v) => Math.round(v * 1000) / 1000
  const toolNames = [
    ['point', 'circle-dot', 'Count'],
    ['line', 'ruler', 'Length'],
    ['angle', 'triangle-right', 'Angle'],
    ['path', 'spline', 'Path'],
    ['area', 'pentagon', 'Area'],
    ['circle', 'circle', 'Circle'],
    ['move', 'mouse-pointer-2', 'Select'],
  ]
  const tools = Object.fromEntries(toolNames.map(([id, , name]) => [id, name]))
  const decode = (raw) => (Array.isArray(raw) ? raw : JSON.parse(raw || '[]'))
  function controls(step, key) {
    if (step.op !== 'measure.mark' || key !== 'marks') return ''
    let n
    try {
      n = decode(step.params.marks).length
    } catch {}
    return (
      '<div class="it-action">' +
      b('markObjects', 'map-pin', 'Count & measure', 'Draw and move manual marks', 'border') +
      '<p class="lab-quiet">' +
      (n
        ? n + ' marks · apply to update measurements.'
        : 'Count by group or draw calibrated rulers. Load Cell Counter XML or a set of marks in the editor.') +
      '</p></div>'
    )
  }
  const menu = (result) =>
    result.markCount
      ? [
          ['marks_json', 'Measurement marks · JSON'],
          ['counter_xml', 'Fiji Cell Counter · points only (XML)'],
        ]
      : []
  const btn = (id, icon, label, desc, cls = 'border') =>
    '<button type="button" class="' +
    cls +
    '" data-mark="' +
    id +
    '" aria-label="' +
    esc(desc || label) +
    '" title="' +
    esc(desc || label) +
    '">' +
    (icon ? ico(icon) : '') +
    esc(label) +
    '</button>'
  function layout(image) {
    const planes = [
      ['c', 'Channel'],
      ['z', 'Slice'],
      ['t', 'Frame'],
    ]
      .filter(([a]) => image.shape[a] > 1 && !(a === 'c' && image.rgb))
      .map(
        ([a, label]) =>
          '<label class="lab-row"><span>' +
          label +
          '</span><input type="number" step="1" min="1" max="' +
          image.shape[a] +
          '" aria-label="' +
          label +
          '" data-mark="' +
          a +
          '"></label>',
      )
      .join('')
    return (
      '<div class="learn-editor mark-editor"><div class="lab-row learn-bar lab-wrap">' +
      toolNames.map(([k, icon, name]) => btn(k, icon, name)).join('') +
      '<div class="spacer"></div>' +
      btn('undo', 'undo-2', '', 'Undo') +
      btn('redo', 'redo-2', '', 'Redo') +
      btn('delete', 'trash-2', '', 'Delete selected mark') +
      '</div>' +
      '<div class="learn-main"><div class="learn-left"><div class="learn-view"><canvas tabindex="0" role="application" aria-label="Annotate the current plane. Click to count, drag a length or a circle, or click the vertices of a path."></canvas><div class="learn-progress">Loading…</div></div>' +
      '<div class="lab-row lab-wrap learn-controls mark-planes">' +
      planes +
      '<div class="spacer"></div>' +
      btn('minus', 'minus', '', 'Zoom out') +
      btn('fit', 'maximize', 'Fit') +
      btn('plus', 'plus', '', 'Zoom in') +
      btn('finish', 'check', 'Finish') +
      '</div>' +
      '<div class="lab-quiet learn-instructions" data-mark="hint" aria-live="polite"></div></div>' +
      '<div class="learn-side lab-scroll"><div class="lab-row"><h4>Groups</h4><div class="spacer"></div>' +
      btn('create', 'plus', 'Add', 'Add group') +
      '</div>' +
      '<div class="learn-classes"></div><div class="lab-row learn-title"><input type="color" aria-label="Group color" data-mark="color"><input type="text" aria-label="Group name" maxlength="90" data-mark="name">' +
      btn('remove', 'trash-2', '', 'Remove empty group') +
      '</div>' +
      '<div class="lab-quiet" data-mark="total"></div><div class="lab-row"><h4>Measurements</h4><div class="spacer"></div>' +
      btn('import', 'upload', 'Load', 'Replace from a JSON or Cell Counter XML file', 'lab-link') +
      '</div>' +
      '<select data-mark="selected" aria-label="Selected mark"></select><div class="mark-summary" data-mark="value"></div>' +
      '<div class="lab-row mark-pos">' +
      ['x', 'y']
        .map(
          (k) =>
            '<label class="lab-row"><span>' +
            k.toUpperCase() +
            '</span><input data-mark="' +
            k +
            '" type="number" aria-label="' +
            k.toUpperCase() +
            '" min="0" max="' +
            image.shape[k] +
            '" step="any"></label>',
        )
        .join('') +
      '</div>' +
      '<div class="lab-row">' +
      btn('back', 'chevron-left', '', 'Previous vertex') +
      '<span class="lab-quiet" data-mark="vertex"></span>' +
      btn('forward', 'chevron-right', '', 'Next vertex') +
      '</div>' +
      '<p class="lab-quiet">Drag handles with Select. Use number keys to change groups, Alt-click to remove a mark, and Shift-drag to pan.</p></div></div></div>'
    )
  }
  function metric(m, cal, digits) {
    if (m.type === 'point') return 'Point · ' + m.points[0].map(dec).join(', ') + ' px'
    const { pixel_width: pw, pixel_height: ph } = cal,
      unit = cal.unit === 'pixel' ? 'px' : cal.unit || 'px'
    const pts = m.points.map(([x, y]) => [x * pw, y * ph])
    if (pts.length < 2) return ''
    let length = 0
    for (let i = 1; i < pts.length; i++) length += dist(pts[i], pts[i - 1])
    if (m.type === 'angle' && pts.length >= 3) {
      const [a, b, c] = pts
      const f = (dist(a, b) ** 2 + dist(c, b) ** 2 - dist(a, c) ** 2) / (2 * dist(a, b) * dist(c, b))
      if (!Number.isFinite(f)) return ''
      return ((Math.acos(clamp(f, -1, 1)) * 180) / Math.PI).toFixed(digits) + '°'
    }
    if ((m.type === 'area' && pts.length >= 3) || m.type === 'circle') {
      let area = m.type === 'circle' ? Math.PI * dist(...m.points) ** 2 * pw * ph : 0
      if (m.type === 'area') {
        for (let i = 0; i < pts.length; i++) {
          const [a, b] = pts[i],
            [x, y] = pts[(i + 1) % pts.length]
          area += (a * y - b * x) / 2
        }
      }
      return Math.abs(area).toFixed(digits) + ' ' + unit + '²'
    }
    return length.toFixed(digits) + ' ' + unit
  }
  async function editor(ui, { image, params, run, read, update }) {
    const { x: w, y: h } = image.shape
    const pos = { c: image.display.c, z: image.display.z, t: image.display.t }
    let items = [],
      groups = [],
      selected = -1,
      vertex = 0,
      group = 0,
      tool = 'point',
      draft = [],
      cursor,
      drag,
      zoom = 1,
      center = [w / 2, h / 2],
      version = 0,
      view = {},
      picture,
      busy
    const history = [],
      redo = []
    const active = () => items[selected]
    const groupOf = (m) => groups.findIndex((g) => g.name === m.name)
    const visible = (m) =>
      params.all_planes ||
      (m.t === pos.t && m.z === pos.z && (image.rgb || image.display.mode === 'composite' || m.c === pos.c))
    const result = (m) => metric(m, image.calibration, params.digits ?? 2)
    ui.overlay('Count & measure', layout(image), 'Use marks', () => {
      if (busy) throw Error('Wait for the image to load.')
      if (draft.length) throw Error('Finish this measurement first.')
      if (!items.length) throw Error('Add a point or measurement first.')
      return update({ marks: JSON.stringify(items) })
    })
    const root = ui.query('.mark-editor'),
      q = (k) => root.querySelector('[data-mark="' + k + '"]'),
      canvas = root.querySelector('canvas'),
      layer = canvas.parentElement,
      notice = root.querySelector('.learn-progress')
    const on = () => ui.alive() && root.isConnected
    const error = root.closest('form').querySelector('.lab-error')
    const accept = root.closest('form').querySelector('[type=submit]')
    const report = (text) => (error.textContent = text)
    function initialize(list) {
      items = structuredClone(list)
      const map = new Map()
      for (const item of items) {
        item.type ||= 'point'
        item.name ||= 'Type 1'
        for (const k of ['c', 'z', 't']) item[k] ??= pos[k]
        item.color ||= map.get(item.name)?.color || palette[map.size % palette.length]
        if (
          !/^#[a-f0-9]{6}$/i.test(item.color) ||
          typeof item.name !== 'string' ||
          !Object.hasOwn(tools, item.type)
        )
          throw Error('Choose a valid mark type, color and name.')
        map.set(item.name, { name: item.name, color: item.color })
      }
      groups = map.size
        ? [...map.values()]
        : ['Type 1', 'Type 2'].map((name, i) => ({ name, color: palette[i] }))
      selected = -1
      vertex = 0
      group = 0
      draft = []
    }
    const snap = () => ({ items: items.slice(), groups: groups.slice(), selected, vertex, group })
    function save() {
      history.push(snap())
      if (history.length > 60) history.shift()
      redo.length = 0
      report('')
    }
    function undo(from, to) {
      if (draft.length) {
        draft.pop()
        sync()
        return
      }
      if (!from.length) return
      to.push(snap())
      ;({ items, groups, selected, vertex, group } = from.pop())
      report('')
      sync()
    }
    function pick(i, k = 0) {
      selected = i
      if (active()) group = groupOf(active())
      vertex = k
    }
    function replace(x, y) {
      if (!active()) return
      const points = active().points.slice()
      points[vertex] = [x, y]
      items[selected] = { ...active(), points }
    }
    function fail(text) {
      report(text)
      sync()
    }
    function remove(i) {
      if (i == null || i < 0) return
      save()
      items.splice(i, 1)
      pick(-1)
      sync()
    }
    function push(type, points) {
      if (items.length >= 5000) return fail('Use up to 5,000 marks.')
      if (type !== 'point' && points.some((p, i) => i > 0 && dist(points[i - 1], p) < 0.001))
        return fail('Separate the points of the measurement.')
      save()
      items.push({ ...groups[group], type, points, ...pos })
      pick(items.length - 1, points.length - 1)
      draft = []
      sync()
    }
    function finish() {
      const n = tool === 'path' ? 2 : 3
      if (draft.length < n) return fail('Use at least ' + n + ' points.')
      push(tool, draft)
    }
    function sync() {
      if (!on()) return
      const m = active(),
        point = m?.points[vertex],
        counts = new Map(),
        num = items.filter((m) => m.type === 'point').length
      for (const item of items)
        if (item.type === 'point') counts.set(item.name, 1 + (counts.get(item.name) || 0))
      q('total').textContent = num + ' counted · ' + (items.length - num) + ' measured'
      root.querySelector('.learn-classes').innerHTML = groups
        .map(
          (g, i) =>
            '<button type="button" data-group="' +
            i +
            '" class="' +
            (group === i ? 'is-on' : '') +
            '"><i style="background:' +
            g.color +
            '"></i><span>' +
            esc(g.name) +
            '</span><b>' +
            (counts.get(g.name) || 0) +
            '</b></button>',
        )
        .join('')
      q('color').value = groups[group].color
      q('name').value = groups[group].name
      q('create').disabled = groups.length >= 64
      q('remove').disabled = groups.length <= 1 || items.some((m) => m.name === groups[group].name)
      for (const k of Object.keys(tools)) q(k).classList.toggle('is-on', k === tool)
      q('undo').disabled = !history.length && !draft.length
      q('redo').disabled = !redo.length || draft.length > 0
      q('delete').disabled = !m
      q('finish').hidden = !draft.length
      for (const a of ['c', 'z', 't']) if (q(a)) q(a).value = pos[a] + 1
      q('hint').textContent = {
        move: 'Drag a handle to move it. Arrow keys nudge the selected vertex.',
        point: 'Click to count in the selected group. Drag a marker to reposition it.',
        line: 'Drag between the two endpoints. Shift-drag anywhere to pan.',
        circle: 'Drag from the center to the circumference.',
        area: 'Click the outline, then double-click or press Enter to close the polygon.',
        path: 'Click each point, then double-click or press Enter to finish.',
        angle: 'Click the start, the vertex and the end of the angle.',
      }[tool]
      q('value').textContent = m ? result(m) : 'No mark selected'
      q('selected').innerHTML = LabUI.options(
        [
          ['-1', 'Select a mark…'],
          ...items.map((v, i) => [i, i + 1 + ' · ' + tools[v.type] + ' · ' + v.name]),
        ],
        selected,
      )
      q('vertex').textContent = m ? 'Vertex ' + (vertex + 1) + ' / ' + m.points.length : 'Vertex'
      q('back').disabled = !m || vertex === 0
      q('forward').disabled = !m || vertex + 1 >= m.points.length
      for (const [i, k] of ['x', 'y'].entries()) {
        q(k).disabled = !point
        q(k).value = point ? dec(point[i]) : ''
      }
      canvas.style.cursor = tool === 'move' ? 'default' : 'crosshair'
      accept.disabled = busy || !items.length
      paint()
    }

    function paint() {
      if (!picture) return
      const ctx = canvas.getContext('2d')
      const width = layer.clientWidth,
        height = layer.clientHeight,
        ratio = clamp(devicePixelRatio || 1, 1, 2.5)
      if (!width || !height) return
      if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
        canvas.width = Math.round(width * ratio)
        canvas.height = Math.round(height * ratio)
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      ctx.clearRect(0, 0, width, height)
      const scale = zoom * Math.min(width / w, height / h) * 0.96
      view = { scale, x: width / 2 - center[0] * scale, y: height / 2 - center[1] * scale }
      ctx.imageSmoothingEnabled = scale < 5
      ctx.drawImage(picture, view.x, view.y, w * scale, h * scale)
      const p = ([x, y]) => [view.x + x * scale, view.y + y * scale]
      const tally = new Map()
      const draw = (m, i) => {
        const type = m.type
        let label = ''
        if (type === 'point') {
          const n = (tally.get(m.name) || 0) + 1
          tally.set(m.name, n)
          const kind = params.labels || 'Number in group'
          label =
            kind === 'None'
              ? ''
              : kind === 'Group name'
                ? m.name
                : kind === 'Group and number'
                  ? m.name + ' ' + n
                  : '' + n
        } else if (params.measurements !== false) label = result(m)
        if (!visible(m)) return
        ctx.save()
        const pts = m.points.map(p)
        const [x, y] = pts[0]
        let tx = x,
          ty = y
        ctx.beginPath()
        ctx.strokeStyle = m.color
        ctx.fillStyle = m.color
        ctx.lineWidth = clamp((params.stroke || 1.5) * scale, 1.3, 5)
        ctx.lineJoin = 'round'
        if (type === 'point') {
          const r = clamp((params.radius || 4) * scale, 3, 80)
          if (params.symbol === 'Cross') {
            ctx.moveTo(x - r, y)
            ctx.lineTo(x + r, y)
            ctx.moveTo(x, y - r)
            ctx.lineTo(x, y + r)
          } else if (params.symbol === 'Box') ctx.rect(x - r, y - r, r * 2, r * 2)
          else ctx.arc(x, y, r, 0, Math.PI * 2)
          if (params.symbol === 'Dot') ctx.fill()
          ctx.stroke()
          tx += r + 3
          ty -= r
        } else if (type === 'circle' && pts.length >= 2) {
          const r = dist(...pts)
          ctx.arc(x, y, r, 0, Math.PI * 2)
          ctx.stroke()
          ty += r + 9
        } else {
          ctx.moveTo(...pts[0])
          for (const pt of pts.slice(1)) ctx.lineTo(...pt)
          if (type === 'area') ctx.closePath()
          ctx.stroke()
          if (type === 'angle' && pts[1]) [tx, ty] = pts[1]
          else [tx, ty] = [0, 1].map((k) => pts.reduce((a, p) => a + p[k], 0) / pts.length)
          ty += 12
        }
        if (label) {
          ctx.font = '600 ' + clamp((params.text_size || 11) * scale, 10, 26) + 'px system-ui'
          ctx.strokeStyle = '#14192e'
          ctx.lineWidth = 2.6
          tx = clamp(tx, 3, Math.max(3, width - ctx.measureText(label).width - 4))
          ty = clamp(ty, 16, height - 4)
          ctx.strokeText(label, tx, ty)
          ctx.fillText(label, tx, ty)
        }
        if (i === selected || tool === 'move' || i === -2) {
          for (const [j, pt] of pts.entries()) {
            const hot = i === selected && j === vertex
            ctx.beginPath()
            ctx.arc(...pt, hot ? 4.8 : 3.1, 0, Math.PI * 2)
            ctx.fillStyle = hot ? '#7850e2' : m.color
            ctx.fill()
            ctx.strokeStyle = '#fff'
            ctx.lineWidth = hot ? 2 : 1.2
            ctx.stroke()
          }
        }
        ctx.restore()
      }
      items.forEach(draw)
      if (draft.length)
        draw({ type: tool, ...groups[group], points: cursor ? [...draft, cursor] : draft, ...pos }, -2)
      if (drag?.start && cursor)
        draw({ type: tool, ...groups[group], points: [drag.start, cursor], ...pos }, -2)
    }
    function coords(e) {
      const box = canvas.getBoundingClientRect()
      const x = (e.clientX - box.left - view.x) / view.scale,
        y = (e.clientY - box.top - view.y) / view.scale
      return { inside: x >= 0 && x < w && y >= 0 && y < h, pt: [dec(clamp(x, 0, w)), dec(clamp(y, 0, h))] }
    }
    function nearest(pt) {
      let best = 10,
        id = -1,
        k = -1
      for (let i = items.length - 1; i >= 0; i--) {
        if (!visible(items[i])) continue
        items[i].points.forEach((v, j) => {
          const d = dist(v, pt) * view.scale
          if (d < best) {
            best = d
            id = i
            k = j
          }
        })
      }
      return { id, k }
    }
    function magnify(ratio, p = center) {
      const next = clamp(zoom * ratio, 1, 48)
      center =
        next === 1
          ? [w / 2, h / 2]
          : [0, 1].map((i) => clamp(center[i] + (p[i] - center[i]) * (1 - zoom / next), 0, i ? h : w))
      zoom = next
      paint()
    }
    async function load() {
      const id = ++version
      busy = true
      notice.hidden = false
      notice.textContent = 'Reading plane…'
      accept.disabled = true
      try {
        const r = await run({ ...pos })
        const image = new Image()
        image.src = r.preview
        await image.decode()
        if (!on() || id !== version) return
        picture = image
        notice.hidden = true
        busy = false
        report('')
        sync()
      } catch (err) {
        if (!on() || id !== version) return
        report(err.message)
        notice.textContent = 'Plane unavailable'
      }
    }
    function bring(i) {
      pick(i)
      const m = active()
      if (!m) {
        sync()
        return
      }
      if (zoom > 1) center = [...m.points[0]]
      for (const a of ['c', 'z', 't']) pos[a] = m[a]
      draft = []
      sync()
      load()
    }
    canvas.onpointerdown = (e) => {
      if (busy || !picture || drag) return
      e.preventDefault()
      canvas.focus({ preventScroll: true })
      const { pt, inside } = coords(e)
      report('')
      cursor = pt
      if (e.shiftKey || e.button === 1) drag = { center: [...center], x: e.clientX, y: e.clientY }
      else {
        if (!inside || e.button !== 0) return
        const { id, k } = nearest(pt)
        if (e.altKey) {
          remove(id)
          return
        }
        if (tool === 'move' || (tool === 'point' && id >= 0 && items[id].type === 'point')) {
          pick(id, k)
          sync()
          if (id < 0) return
          drag = { move: true }
        } else if (tool === 'point') {
          push(tool, [[Math.min(w - 1, Math.floor(pt[0])) + 0.5, Math.min(h - 1, Math.floor(pt[1])) + 0.5]])
          return
        } else if (tool === 'line' || tool === 'circle') drag = { start: pt }
        else {
          if (draft.length >= 3000) return fail('Finish this path first.')
          if (!draft.length || dist(draft.at(-1), pt) > 0.001) draft.push(pt)
          if (tool === 'angle' && draft.length === 3) return finish()
          sync()
          return
        }
      }
      canvas.setPointerCapture(e.pointerId)
    }
    canvas.onpointermove = (e) => {
      if (!picture || busy) return
      cursor = coords(e).pt
      if (drag?.center)
        center = [
          clamp(drag.center[0] - (e.clientX - drag.x) / view.scale, 0, w),
          clamp(drag.center[1] - (e.clientY - drag.y) / view.scale, 0, h),
        ]
      if (drag?.move) {
        if (!drag.saved) {
          save()
          drag.saved = true
        }
        replace(...cursor)
        q('x').value = cursor[0]
        q('y').value = cursor[1]
        q('value').textContent = result(active())
      }
      if (draft.length || drag) paint()
    }
    canvas.onpointerup =
      canvas.onlostpointercapture =
      canvas.onpointercancel =
        (e) => {
          if (!drag) return
          const d = drag
          drag = null
          if (d.start && cursor && e.type !== 'pointercancel') push(tool, [d.start, cursor])
          else sync()
        }
    canvas.onwheel = (e) => {
      if (!picture || busy) return
      e.preventDefault()
      magnify(Math.exp(-e.deltaY * 0.004), coords(e).pt)
    }
    canvas.ondblclick = () => {
      if (draft.length && ['area', 'path'].includes(tool)) finish()
    }
    function groupSelect(k) {
      group = k
      pick(-1)
      sync()
    }
    function rename(key, val) {
      if (
        !val ||
        groups.some((g, i) => key === 'name' && i !== group && g.name.toLowerCase() === val.toLowerCase())
      )
        return fail('Choose a unique, nonempty group name.')
      save()
      const name = groups[group].name
      groups[group] = { ...groups[group], [key]: val }
      items = items.map((m) => (m.name === name ? { ...m, [key]: val } : m))
      sync()
    }
    async function openMarks(file) {
      if (file.size > 2500000) throw Error('Use up to 2.5 MB of marker data.')
      const raw = await file.text()
      const out = await read(raw)
      if (!on()) return
      if (!out.marks?.length) throw Error('Choose a marker file with points.')
      save()
      initialize(out.marks)
      bring(0)
    }
    root.onclick = (e) => {
      const btn = e.target.closest('button')
      if (!btn) return
      const k = btn.dataset.mark
      if (btn.dataset.group != null) return groupSelect(+btn.dataset.group)
      if (Object.hasOwn(tools, k)) {
        tool = k
        draft = []
        report('')
        return sync()
      }
      if (k === 'undo') return undo(history, redo)
      if (k === 'redo') return undo(redo, history)
      if (k === 'delete') return remove(selected)
      if (k === 'fit' || k === 'plus' || k === 'minus')
        return magnify(k === 'fit' ? 1 / zoom : k === 'plus' ? 1.5 : 1 / 1.5)
      if (k === 'finish') return finish()
      if (k === 'create') {
        let n = groups.length + 1
        while (groups.some((g) => g.name === 'Type ' + n)) n++
        save()
        groups.push({ name: 'Type ' + n, color: palette[groups.length % palette.length] })
        groupSelect(groups.length - 1)
        q('name').focus()
        q('name').select()
        return
      }
      if (k === 'remove') {
        save()
        groups.splice(group, 1)
        groupSelect(0)
      }
      if (k === 'forward' || k === 'back') vertex += k === 'forward' ? 1 : -1
      if (k === 'import') {
        const f = document.createElement('input')
        f.type = 'file'
        f.accept = '.json,.xml'
        f.onchange = () => {
          if (f.files[0]) openMarks(f.files[0]).catch((e) => report(e.message))
        }
        f.click()
      }
      sync()
    }
    root.onchange = (e) => {
      const field = e.target,
        k = field.dataset.mark
      if (!field.checkValidity()) return sync()
      if (k === 'color' || k === 'name') return rename(k, field.value.trim())
      if (k === 'selected') return bring(+field.value)
      if (field.value === '') return sync()
      if (['z', 't', 'c'].includes(k)) {
        pos[k] = +field.value - 1
        pick(-1)
        draft = []
        return load()
      }
      if (k === 'x' || k === 'y') {
        save()
        replace(+q('x').value, +q('y').value)
        sync()
      }
    }
    root.onkeydown = (e) => {
      if (e.target.matches('input,select') || drag) return
      const key = e.key.toLowerCase()
      if (key === 'enter' && draft.length) {
        e.preventDefault()
        finish()
        return
      }
      if (key === 'escape' && draft.length) {
        e.preventDefault()
        draft = []
        sync()
        return
      }
      if (key === 'z' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault()
        if (e.shiftKey) undo(redo, history)
        else undo(history, redo)
        return
      }
      if (key === 'delete' || key === 'backspace') {
        e.preventDefault()
        return remove(selected)
      }
      if (/^[1-9]$/.test(key) && +key <= groups.length) return groupSelect(+key - 1)
      const dx = key === 'arrowleft' ? -1 : key === 'arrowright' ? 1 : 0,
        dy = key === 'arrowup' ? -1 : key === 'arrowdown' ? 1 : 0
      if ((dx || dy) && active()) {
        e.preventDefault()
        const [x, y] = active().points[vertex],
          step = e.shiftKey ? 10 : 1
        save()
        replace(clamp(x + step * dx, 0, w), clamp(y + step * dy, 0, h))
        sync()
      }
    }
    const listener = new ResizeObserver(() => {
      if (on()) paint()
      else listener.disconnect()
    })
    listener.observe(layer)
    const raw = params.marks
    try {
      if (typeof raw === 'string' && raw.trim().startsWith('<')) {
        const result = await read(raw)
        initialize(result.marks)
      } else initialize(decode(raw))
      sync()
      canvas.focus({ preventScroll: true })
      await load()
    } catch (err) {
      report(err.message)
    }
  }
  return { menu, controls, editor }
})()
