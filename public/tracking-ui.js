// Correct positions and lineage links on a local copy. Only the small edit
// list goes into the recipe. Pixel features are measured by the worker.
const ImageTracks = (() => {
  const { button: b, options } = LabUI
  const menu = (recipe) =>
    recipe.steps.some((s) => s.enabled !== false && s.op.startsWith('tracking.'))
      ? [
          ['trackmate', 'TrackMate · model XML for image.tif'],
          ['track_features', 'Spot, edge and trajectory tables · ZIP'],
          ['tracks_csv', 'Calibrated spot table · CSV'],
        ]
      : []
  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi)
  const rounded = (v) => Math.round(v * 1000) / 1000
  const defaultColors = ['#45d6bd', '#fa7365', '#79adff', '#ffe078', '#bd87ff', '#f286ce']
  const read = (data) => (Array.isArray(data) ? data : JSON.parse(data || '[]'))
  function controls(step, key) {
    if (step.op === 'tracking.load_model' && key === 'xml')
      return (
        '<div class="it-action">' +
        b(
          'trackXML',
          'upload',
          step.params.xml ? 'Replace XML' : 'Open TrackMate XML',
          'Choose the local TrackMate model',
          'border',
        ) +
        '<p class="lab-quiet">' +
        (step.params.xml
          ? Math.ceil(step.params.xml.length / 1024) + ' KB · model loaded'
          : 'Choose the model for this time series.') +
        '</p></div>'
      )
    if (step.op === 'tracking.edit_model' && key === 'changes') {
      let n
      try {
        n = read(step.params.changes).length
      } catch {
        n = 0
      }
      return (
        '<div class="it-action">' +
        b('tracks', 'route', 'Edit trajectories', 'Place, link or correct spots in a movie', 'border') +
        '<p class="lab-quiet">' +
        (n
          ? n + ' changes. Apply to measure the edited spots.'
          : 'Detect spots first or start a new trajectory by hand.') +
        '</p></div>'
      )
    }
    return ''
  }
  function openXML(update) {
    const file = document.createElement('input')
    file.type = 'file'
    file.accept = '.xml,application/xml,text/xml'
    file.onchange = async () => {
      try {
        const first = file.files[0]
        if (!first) return
        if (first.size > 12 * 1024 * 1024) throw Error('Choose a model up to 12 MB.')
        const text = await first.text()
        if (!/<(?:TrackMate|Model)[\s>]/.test(text) || /<!DOCTYPE|<!ENTITY/i.test(text))
          throw Error('Choose TrackMate model XML without external references.')
        // Logs and paths from another computer are not needed to re-open a model.
        const parsed = new DOMParser().parseFromString(text, 'application/xml')
        if (parsed.querySelector('parsererror')) throw Error('Check the model XML format.')
        const model = parsed.querySelector('Model')
        if (!model) throw Error('This file does not include a Model.')
        const info = parsed.querySelector('Settings > ImageData')
        if (info) {
          for (const name of info.getAttributeNames())
            if (!['pixelwidth', 'pixelheight', 'voxeldepth', 'timeinterval'].includes(name))
              info.removeAttribute(name)
        }
        const toText = (obj) => new XMLSerializer().serializeToString(obj)
        update({
          xml:
            '<TrackMate>' +
            toText(model) +
            (info ? '<Settings>' + toText(info) + '</Settings>' : '') +
            '</TrackMate>',
        })
      } catch (error) {
        toast(error.message)
      }
    }
    file.click()
  }
  const btn = (id, icon, label, desc) =>
    '<button type="button" class="border" data-it="' +
    id +
    '" title="' +
    esc(desc || label) +
    '" aria-label="' +
    esc(desc || label) +
    '">' +
    (icon ? ico(icon) : '') +
    esc(label) +
    '</button>'
  const input = (id, label, min, max) =>
    '<label class="lab-row"><span>' +
    label +
    '</span><input aria-label="' +
    label +
    '" type="number" step="any" min="' +
    min +
    '" max="' +
    max +
    '" data-it="' +
    id +
    '"></label>'
  const check = (id, label, checked = true) =>
    '<label class="lab-check"><input type="checkbox" data-it="' +
    id +
    '" ' +
    (checked ? 'checked' : '') +
    '>' +
    label +
    '</label>'
  function layout(img) {
    return (
      '<div class="it-editor"><div class="lab-row it-bar lab-wrap">' +
      btn('move', 'mouse-pointer-2', 'Select', 'Select or reposition a spot') +
      btn('add', 'circle-plus', 'Mark', 'Add spots to this or a new track') +
      btn('link', 'link', 'Link', 'Connect spots in different frames') +
      btn('start', 'route', 'New track', 'Begin a separate trajectory') +
      btn('remove', 'trash-2', '', 'Remove spot') +
      '<div class="spacer"></div>' +
      btn('minus', 'minus', '', 'Zoom out') +
      btn('fit', 'maximize', 'Fit') +
      btn('plus', 'plus', '', 'Zoom in') +
      btn('undo', 'undo-2', 'Undo') +
      btn('redo', 'redo-2', '', 'Redo') +
      '</div><div class="it-main"><div class="it-left"><div class="it-view"><canvas tabindex="0" role="application" aria-label="Trajectory editor. Arrow keys move between frames. Select and drag a spot or choose Mark to add one."></canvas><div class="it-callout">Loading frames…</div></div>' +
      '<div class="it-play lab-row">' +
      btn('prev', 'chevron-left', '', 'Previous frame') +
      btn('play', 'play', '', 'Play or pause') +
      btn('next', 'chevron-right', '', 'Next frame') +
      '<input aria-label="Frame" type="range" min="0" max="' +
      (img.shape.t - 1) +
      '" step="1" data-it="time"><span data-it="frame"></span>' +
      '</div><div class="lab-quiet it-guide" aria-live="polite"></div></div>' +
      '<div class="it-side lab-scroll"><h4>Trajectories</h4><div class="lab-quiet" data-it="summary"></div>' +
      '<select data-it="path" aria-label="Select a trajectory"></select>' +
      '<div class="lab-row it-style"><input aria-label="Trajectory color" type="color" data-it="color"><input data-it="name" aria-label="Trajectory name" maxlength="120" type="text"></div>' +
      '<div class="it-spots lab-row"><h4 data-it="id">Spot</h4><div class="spacer"></div>' +
      btn('focus', 'locate-fixed', '', 'Go to selected spot') +
      '</div>' +
      '<div class="it-pos lab-row">' +
      input('x', 'X', 0, img.shape.x) +
      input('y', 'Y', 0, img.shape.y) +
      '</div>' +
      input('r', 'Radius · px', 0.125, 256) +
      '<div data-it="edges" class="it-edges"></div>' +
      '<h4>Drawing</h4>' +
      check('join', 'Link to previous spot') +
      check('step', 'Advance after marking') +
      '<h4>View</h4><select aria-label="Show paths" data-it="visibility">' +
      options(
        [
          ['full', 'All paths'],
          ['selected', 'Selected path'],
          ['recent', 'Recent history'],
          ['points', 'Current spots only'],
        ],
        'full',
      ) +
      '</select>' +
      check('labels', 'Spot IDs', false) +
      '<p class="lab-quiet">Wheel to zoom. Shift-drag to pan. Left and right arrows change frames.</p></div></div></div>'
    )
  }
  function build(initial, changes) {
    const points = new Map(initial.spots.map((p) => [p.id, { ...p }]))
    const edges = new Map()
    const tag = (a, b) => (a < b ? a + ',' + b : b + ',' + a)
    const put = (a, b) => edges.set(tag(a, b), points.get(a).t < points.get(b).t ? [a, b] : [b, a])
    const presets = new Map()
    const styles = []
    let nextId = 0
    for (const p of points.values()) nextId = Math.max(nextId, p.id + 1)
    for (const track of initial.tracks) {
      for (const [a, b] of track.edges) put(a, b)
      for (const id of track.spots) presets.set(id, track)
    }
    const touched = new Set()
    for (const edit of changes) {
      const { action, id, a, b, ...pos } = edit
      if (action === 'add' || action === 'move') {
        points.set(id, { ...points.get(id), id, ...pos })
        nextId = Math.max(nextId, id + 1)
        touched.add(id)
      }
      if (action === 'style') {
        styles.push(edit)
        touched.add(id)
      }
      if (action === 'link') {
        put(a, b)
        touched.add(a)
        touched.add(b)
      }
      if (action === 'unlink') edges.delete(tag(a, b))
      if (action === 'delete') {
        points.delete(id)
        for (const [k, pair] of edges) if (pair.includes(id)) edges.delete(k)
      }
    }
    const groups = [],
      byId = new Map(),
      claimed = new Set()
    const neighbors = new Map()
    for (const [a, b] of edges.values()) {
      if (!neighbors.has(a)) neighbors.set(a, [])
      if (!neighbors.has(b)) neighbors.set(b, [])
      neighbors.get(a).push(b)
      neighbors.get(b).push(a)
    }
    for (const id of points.keys()) {
      if (byId.has(id) || (!presets.has(id) && !neighbors.has(id) && !touched.has(id))) continue
      const queue = [id]
      const g = { key: id, points: [] }
      byId.set(id, g)
      const freq = new Map()
      for (let i = 0; i < queue.length; i++) {
        const n = queue[i]
        g.points.push(points.get(n))
        const owner = presets.get(n)
        if (owner && !claimed.has(owner)) freq.set(owner, (freq.get(owner) || 0) + 1)
        for (const m of neighbors.get(n) || [])
          if (!byId.has(m)) {
            byId.set(m, g)
            queue.push(m)
          }
      }
      const origin = [...freq].sort((a, b) => b[1] - a[1])[0]?.[0]
      if (origin) claimed.add(origin)
      g.points.sort((a, b) => a.t - b.t || a.id - b.id)
      const i = groups.length
      g.name = origin?.name || 'Track ' + i
      g.color =
        origin?.color || (initial.palette || defaultColors)[i % (initial.palette || defaultColors).length]
      groups.push(g)
    }
    for (const { id, name, color } of styles) {
      const g = byId.get(id)
      if (g) {
        if (name) g.name = name
        if (color) g.color = color
      }
    }
    return { points, edges, tag, neighbors, groups, byId, nextId }
  }

  async function edit(ui, { image, step, run, update }) {
    const { x: w, y: h, t: frames, z: depth, c: channels } = image.shape
    const plane = image.display.z || 0
    let time = clamp(image.display.t || 0, 0, frames - 1),
      zoom = 1,
      center = [w / 2, h / 2],
      radius = 3,
      mode = 'move',
      chosen = null,
      drag = null,
      model,
      origin,
      version = 0,
      clock,
      loading = false
    const edits = read(step.params.changes).slice(),
      undo = [],
      redo = []
    // Each entry in the history is an atomic change, including the optional
    // link from the previously selected spot to a new one.
    for (const a of edits) undo.push([a])
    const chunks = new Map()
    const chunk = Math.max(1, Math.min(48, Math.floor(64000000 / (w * h * channels))))
    ui.overlay('Edit trajectories', layout(image), 'Use edits', () => {
      if (!edits.length) throw Error('Mark a spot or adjust a trajectory first.')
      if (!model || loading || !picture) throw Error('Wait for the frame to load.')
      stop()
      return update({ changes: JSON.stringify(edits) })
    })
    const root = ui.query('.it-editor'),
      q = (k) => root.querySelector('[data-it="' + k + '"]'),
      canvas = root.querySelector('canvas'),
      layer = canvas.parentElement,
      notice = root.querySelector('.it-callout')
    const guide = root.querySelector('.it-guide'),
      error = root.closest('form').querySelector('.lab-error')
    const accept = root.closest('form').querySelector('button[type=submit]')
    const on = () => ui.alive() && root.isConnected
    const report = (text) => (error.textContent = text)
    const point = () => model?.points.get(chosen)
    const active = () => model?.byId.get(chosen)
    const playing = () => !!clock
    function stop() {
      clearInterval(clock)
      clock = null
      q('play').classList.remove('is-on')
    }
    function rebuild() {
      model = build(origin, edits)
      if (!point()) chosen = null
      q('path').innerHTML = options(
        [['', 'Select a path…'], ...model.groups.map((g) => [g.key, g.name + ' · ' + g.points.length])],
        active()?.key ?? '',
      )
      q('summary').textContent = [
        [model.groups.length, 'path'],
        [model.points.size, 'spot'],
        [model.edges.size, 'link'],
      ]
        .map(([n, k]) => n + ' ' + k + (n === 1 ? '' : 's'))
        .join(' · ')
    }
    function sync() {
      if (!model) return
      const p = point(),
        g = active()
      for (const k of ['move', 'add', 'link']) q(k).classList.toggle('is-on', k === mode)
      for (const k of ['name', 'color']) q(k).disabled = !g
      for (const k of ['x', 'y', 'focus', 'remove']) q(k).disabled = !p
      for (const k of ['join', 'step']) q(k).disabled = mode !== 'add'
      q('name').value = g?.name || ''
      q('color').value = g?.color || defaultColors[0]
      q('path').value = g?.key ?? ''
      q('id').textContent = p ? 'Spot ' + chosen + ' · frame ' + (p.t + 1) : 'Spot'
      q('r').value = p ? rounded(p.r) : radius
      q('x').value = p ? rounded(p.x) : ''
      q('y').value = p ? rounded(p.y) : ''
      q('edges').innerHTML = (model.neighbors.get(chosen) || [])
        .map((id) => {
          const target = model.points.get(id)
          return (
            '<div class="lab-row"><button type="button" class="lab-link" data-neighbor="' +
            id +
            '" title="Select spot ' +
            id +
            '">' +
            (target.t < p.t ? '← ' : '→ ') +
            '#' +
            id +
            ' · frame ' +
            (target.t + 1) +
            '</button><button type="button" data-unlink="' +
            id +
            '" aria-label="Remove link to spot ' +
            id +
            '" title="Remove link">×</button></div>'
          )
        })
        .join('')
      q('undo').disabled = !undo.length
      q('redo').disabled = !redo.length
      q('time').value = time
      q('frame').textContent = time + 1 + ' / ' + frames
      q('prev').disabled = time === 0
      q('next').disabled = time === frames - 1
      q('play').disabled = frames < 2
      accept.disabled = !edits.length || loading
      const txt =
        mode === 'add'
          ? q('join').checked && p
            ? 'Mark the next spot in another frame to continue this track.'
            : 'Click the image to mark a spot. Select New track to begin a separate path.'
          : mode === 'link'
            ? p
              ? 'Select another spot in a different frame. Select a linked spot to remove the link.'
              : 'Select the first spot to link.'
            : 'Select a spot and drag to adjust it. Choose a neighboring spot in the sidebar to follow a path.'
      guide.textContent =
        txt +
        (depth > 1 ? ' Showing slice ' + (plane + 1) + '. Change slices before editing.' : '') +
        (edits.length ? '  ' + edits.length + ' edits.' : '')
      paint()
    }
    let picture = null,
      view = {}
    function paint() {
      if (!model) return
      const ctx = canvas.getContext('2d')
      const ratio = clamp(window.devicePixelRatio || 1, 1, 2.5)
      const width = layer.clientWidth,
        height = layer.clientHeight
      const scale = zoom * Math.min(width / w, height / h) * 0.96
      view = { scale, x: width / 2 - center[0] * scale, y: height / 2 - center[1] * scale }
      if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
        canvas.width = Math.round(width * ratio)
        canvas.height = Math.round(height * ratio)
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      ctx.clearRect(0, 0, width, height)
      if (!picture?.naturalWidth) return
      ctx.imageSmoothingEnabled = scale < 5
      ctx.drawImage(picture, view.x, view.y, w * scale, h * scale)
      const show = q('visibility').value,
        hot = active()
      const pos = (p) => [view.x + p.x * scale, view.y + p.y * scale]
      const hide = (id) => hot && show === 'selected' && model.byId.get(id) !== hot
      function line(a, b, g) {
        const P = pos(a),
          Q = pos(b)
        ctx.beginPath()
        ctx.moveTo(...P)
        ctx.lineTo(...Q)
        ctx.strokeStyle = g?.color || '#eee'
        ctx.globalAlpha = g === hot ? 1 : 0.76
        ctx.lineWidth = g === hot ? 2.75 : 1.55
        ctx.setLineDash(Math.abs(b.t - a.t) > 1 ? [4, 4] : [])
        ctx.stroke()
      }
      if (show !== 'points')
        for (const [a, b] of model.edges.values()) {
          const p = model.points.get(a),
            t = model.points.get(b)
          if (hide(a) || p.z !== plane || t.z !== plane) continue
          if (show === 'recent' && (t.t > time || t.t < time - 6)) continue
          line(p, t, model.byId.get(a))
        }
      ctx.globalAlpha = 1
      ctx.setLineDash([])
      const labels = q('labels').checked
      ctx.font = '600 11px system-ui'
      ctx.lineJoin = 'round'
      for (const p of model.points.values()) {
        if (p.t !== time || p.z !== plane || hide(p.id)) continue
        const [x, y] = pos(p),
          r = clamp(p.r * scale, 4, 150),
          selected = p.id === chosen
        const color = model.byId.get(p.id)?.color || '#e4e6ed'
        ctx.beginPath()
        ctx.arc(x, y, r, 0, Math.PI * 2)
        ctx.strokeStyle = '#10131ab3'
        ctx.lineWidth = 4
        ctx.stroke()
        ctx.strokeStyle = color
        ctx.lineWidth = 2
        ctx.stroke()
        if (selected) {
          ctx.beginPath()
          ctx.arc(x, y, r + 3.5, 0, Math.PI * 2)
          ctx.lineWidth = 2
          ctx.strokeStyle = 'white'
          ctx.stroke()
          ctx.fillStyle = 'white'
          ctx.fillRect(x - 1.5, y - 1.5, 3, 3)
        }
        if (labels || selected) {
          ctx.lineWidth = 3
          ctx.strokeStyle = '#121729'
          ctx.strokeText(p.id, x + r + 5, y - 3)
          ctx.fillStyle = 'white'
          ctx.fillText(p.id, x + r + 5, y - 3)
        }
      }
    }
    function hit(e) {
      const b = canvas.getBoundingClientRect()
      const x = (e.clientX - b.left - view.x) / view.scale,
        y = (e.clientY - b.top - view.y) / view.scale
      let near = Infinity,
        id
      for (const p of model.points.values()) {
        if (p.t !== time || p.z !== plane) continue
        if (q('visibility').value === 'selected' && active() && active() !== model.byId.get(p.id)) continue
        const d = Math.hypot(p.x - x, p.y - y) * view.scale
        if (d < near && d < clamp(p.r * view.scale + 3, 8, 90)) {
          near = d
          id = p.id
        }
      }
      return {
        id,
        x: rounded(clamp(x, 0.5, w - 0.5)),
        y: rounded(clamp(y, 0.5, h - 0.5)),
        inside: x >= 0 && y >= 0 && x < w && y < h,
      }
    }
    async function loadFrame() {
      const n = ++version
      const first = Math.floor(time / chunk) * chunk
      const current = time
      loading = true
      accept.disabled = true
      try {
        if (!chunks.has(first)) {
          notice.textContent = 'Loading frames…'
          notice.hidden = false
          const last = Math.min(frames - 1, first + chunk - 1)
          const res = await run({
            export: 'player',
            sequence: { axis: 't', first, last },
            maxSide: 1000,
            includeRegions: false,
            includeTracks: !origin,
          })
          if (!on() || version !== n) return
          if (!origin) {
            origin = res.tracking
            rebuild()
            if (!model.points.size) mode = 'add'
          }
          if (chunks.size >= 3) chunks.delete(chunks.keys().next().value)
          chunks.set(first, res.sequence.frames)
        }
        const img = new Image()
        img.src = chunks.get(first)[current - first]
        await img.decode()
        if (!on() || version !== n) return
        picture = img
        notice.hidden = true
        loading = false
        sync()
      } catch (error) {
        if (!on() || version !== n) return
        stop()
        loading = false
        picture = null
        notice.hidden = false
        notice.textContent = 'Frame unavailable'
        report(error.message)
        paint()
      }
    }
    function seek(t) {
      if (!model) return
      time = clamp(t, 0, frames - 1)
      q('time').value = time
      q('frame').textContent = time + 1 + ' / ' + frames
      return loadFrame()
    }
    function toggle() {
      if (playing()) {
        stop()
        return
      }
      if (!model || frames < 2) return
      q('play').classList.add('is-on')
      clock = setInterval(() => {
        if (!on()) {
          stop()
          return
        }
        if (!loading) seek((time + 1) % frames)
      }, 145)
    }
    function push(...events) {
      if (edits.length + events.length > 3000) {
        rebuild()
        sync()
        report('Apply this step first. Continue editing in a new step.')
        return false
      }
      report('')
      edits.push(...events)
      undo.push(events)
      redo.length = 0
      rebuild()
      sync()
      return true
    }
    function history(back) {
      const stack = back ? undo : redo
      if (!stack.length) return
      const batch = stack.pop()
      if (back) edits.splice(-batch.length)
      else edits.push(...batch)
      ;(back ? redo : undo).push(batch)
      const id = batch.find((edit) => edit.action === 'add')?.id
      const link = batch.find((edit) => edit.action === 'link')
      if (id != null) chosen = back ? (link ? (link.a === id ? link.b : link.a) : null) : id
      else if (batch[0].action === 'delete' && back) chosen = batch[0].id
      report('')
      rebuild()
      sync()
    }
    function focus(id) {
      if (!model.points.has(id)) return
      chosen = id
      const p = point()
      if (zoom > 1) center = [p.x, p.y]
      sync()
      seek(p.t)
    }
    function link(a, b) {
      if (a === b) return
      if (!model.points.has(a) || !model.points.has(b)) return
      if (model.points.get(a).t === model.points.get(b).t) {
        report('Pick a point on a different frame to make a link.')
        return
      }
      const action = model.edges.has(model.tag(a, b)) ? 'unlink' : 'link'
      chosen = b
      push({ action, a, b })
    }
    function scale(n, x = w / 2, y = h / 2) {
      const z = clamp(n, 1, 35)
      center =
        z === 1
          ? [w / 2, h / 2]
          : [x, y].map((v, i) => clamp(center[i] + (v - center[i]) * (1 - zoom / z), 0, i ? h : w))
      zoom = z
      paint()
    }

    canvas.onpointerdown = (e) => {
      if (!model || !picture || loading || drag) return
      e.preventDefault()
      report('')
      canvas.focus({ preventScroll: true })
      stop()
      const { id, x, y, inside } = hit(e)
      if (e.shiftKey || e.button === 1) {
        drag = { pan: true, x: e.clientX, y: e.clientY, center: [...center] }
        canvas.setPointerCapture(e.pointerId)
        return
      }
      if (!inside || e.button !== 0) return
      if (mode === 'link') {
        if (id == null) return report('Click an existing spot to create a link.')
        if (chosen == null) {
          chosen = id
          sync()
        } else link(chosen, id)
        return
      }
      if (mode === 'add' && id == null) {
        const other = q('join').checked ? point() : null
        if (other?.t === time) return report('Advance to a different frame, or start a new track.')
        const i = model.nextId
        const changes = [{ action: 'add', id: i, t: time, z: plane, x, y, r: radius }]
        if (other) changes.push({ action: 'link', a: other.id, b: i })
        chosen = i
        if (push(...changes) && q('step').checked && time + 1 < frames) seek(time + 1)
        return
      }
      chosen = id ?? null
      if (id != null && mode === 'move') {
        drag = { x, y, px: point().x, py: point().y, id }
        canvas.setPointerCapture(e.pointerId)
      }
      sync()
    }
    canvas.onpointermove = (e) => {
      if (!drag || loading || !model) return
      if (drag.pan) {
        center = [
          clamp(drag.center[0] - (e.clientX - drag.x) / view.scale, 0, w),
          clamp(drag.center[1] - (e.clientY - drag.y) / view.scale, 0, h),
        ]
      } else if (point()) {
        const { x, y } = hit(e)
        point().x = rounded(clamp(drag.px + x - drag.x, 0.5, w - 0.5))
        point().y = rounded(clamp(drag.py + y - drag.y, 0.5, h - 0.5))
        q('x').value = point().x
        q('y').value = point().y
      }
      paint()
    }
    canvas.onpointerup =
      canvas.onlostpointercapture =
      canvas.onpointercancel =
        (e) => {
          if (!drag) return
          const d = drag
          drag = null
          if (d.pan || !point()) return
          if (e.type === 'pointercancel') {
            rebuild()
            sync()
            return
          }
          const { x, y } = point()
          if (d.id === chosen && (d.px !== x || d.py !== y)) push({ action: 'move', id: chosen, x, y })
        }
    canvas.onwheel = (e) => {
      if (!model) return
      e.preventDefault()
      const { x, y } = hit(e)
      scale(zoom * Math.exp(-e.deltaY * 0.004), x, y)
    }
    function action(k) {
      if (!model) return
      report('')
      if (k === 'play') return toggle()
      stop()
      if (k === 'minus' || k === 'plus' || k === 'fit')
        return scale(k === 'fit' ? 1 : zoom * (k === 'plus' ? 1.5 : 1 / 1.5), ...center)
      if (k === 'prev' || k === 'next') return seek(time + (k === 'prev' ? -1 : 1))
      if (k === 'undo' || k === 'redo') return history(k === 'undo')
      if (k === 'remove' && point()) return push({ action: 'delete', id: chosen })
      if (k === 'focus') return focus(chosen)
      if (k === 'start') {
        chosen = null
        mode = 'add'
        q('join').checked = true
      }
      if (['move', 'add', 'link'].includes(k)) mode = k
      if (mode === 'add' && point()) radius = clamp(point().r, 0.125, 256)
      canvas.style.cursor = mode === 'add' ? 'crosshair' : mode === 'link' ? 'pointer' : 'default'
      sync()
    }
    root.onclick = (e) => {
      const button = e.target.closest('button')
      if (!button || !model) return
      const { neighbor, unlink, it } = button.dataset
      if (neighbor != null) {
        stop()
        return focus(+neighbor)
      }
      if (unlink != null) {
        stop()
        return push({ action: 'unlink', a: chosen, b: +unlink })
      }
      action(it)
    }
    q('time').oninput = (e) => {
      stop()
      seek(+e.target.value)
    }
    root.onchange = (e) => {
      if (!model) return
      const input = e.target,
        k = input.dataset.it
      if (k === 'time') return
      stop()
      if (k === 'path') {
        if (input.value === '') {
          chosen = null
          sync()
          return
        }
        const item = model.byId.get(+input.value)
        if (item) focus((item.points.find((p) => p.t === time) || item.points[0]).id)
        return
      }
      if (k === 'x' || k === 'y' || k === 'r') {
        if (!input.checkValidity() || input.value === '') {
          report('Check the range for this value.')
          sync()
          return
        }
        if (k === 'r') radius = +input.value
        if (point()) push({ action: 'move', id: chosen, [k]: +input.value })
        return
      }
      if (k === 'name' || k === 'color') {
        if (!input.value.trim()) {
          report('Enter a trajectory name.')
          sync()
          return
        }
        if (point()) push({ action: 'style', id: chosen, [k]: input.value.trim() })
        return
      }
      sync()
    }
    root.onkeydown = (e) => {
      if (e.target.matches('input:not([type=checkbox]),select,textarea') || !model) return
      const k = e.key.toLowerCase()
      const text =
        e.metaKey || e.ctrlKey
          ? k === 'z'
            ? e.shiftKey
              ? 'redo'
              : 'undo'
            : ''
          : {
              arrowleft: 'prev',
              arrowright: 'next',
              ' ': 'play',
              delete: 'remove',
              backspace: 'remove',
              l: 'link',
              m: 'add',
              v: 'move',
              n: 'start',
            }[k]
      if (!text || (e.target.matches('button') && k === ' ')) return
      e.preventDefault()
      action(text)
    }
    const observer = new ResizeObserver(() => {
      if (!on()) {
        observer.disconnect()
        stop()
      } else paint()
    })
    observer.observe(layer)
    canvas.focus({ preventScroll: true })
    await loadFrame()
  }
  return { edit, openXML, controls, menu }
})()
