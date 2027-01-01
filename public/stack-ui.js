// The original file is held only while the picker is open. The figure
// receives a self-contained subset with its ranges and calibration.
const StackWindow = (() => {
  const S = StackReader
  const label = { x: 'X · width', y: 'Y · height', z: 'Z · slice', t: 'Time', c: 'Channel' }
  const compact = (n) => String(+Number(n).toPrecision(5))
  const size = (n) =>
    n >= 1024 ** 3
      ? (n / 1024 ** 3).toFixed(2) + ' GiB'
      : n >= 1024 ** 2
        ? (n / 1024 ** 2).toFixed(1) + ' MiB'
        : n >= 1024
          ? (n / 1024).toFixed(1) + ' KiB'
          : n + ' bytes'
  const dims = (s) =>
    s.x.toLocaleString() +
    ' × ' +
    s.y.toLocaleString() +
    ' px' +
    ['z', 'c', 't']
      .map((k) => (s[k] > 1 ? ' · ' + s[k].toLocaleString() + ' ' + k.toUpperCase() : ''))
      .join('')
  const detail = ({ format, shape, ranges, series, level, fullSize }) => {
    const loc = S.axes
      .filter((k) => shape[k] > 1)
      .map((k) => {
        const [a, b, d] = ranges[k]
        return k.toUpperCase() + ' ' + (a + 1) + (a < b ? '–' + (b + 1) : '') + (d > 1 ? ' every ' + d : '')
      })
      .join(' · ')
    const resolution = level && fullSize ? ' · level ' + level + ' of ' + dims(fullSize) : ''
    return (
      LabUI.help(format + ' · series ' + (series + 1) + resolution + ' · ' + dims(shape)) + LabUI.help(loc)
    )
  }
  function review(ui, src) {
    ui.overlay(
      'Stored image range',
      LabUI.help(src.name) +
        detail(src.window) +
        LabUI.help(
          'Only these samples are embedded. To change the original bounds, open another range from the source file.',
        ),
      'Done',
    )
  }
  const action = (key, title, icon, tooltip = title) =>
    `<button type="button" class="border" data-sw-action="${key}" title="${esc(tooltip)}">${ico(icon)}${esc(title)}</button>`
  function input(k, i, n) {
    const name = label[k] + ' ' + ['first', 'last', 'step'][i]
    return `<input type="number" min="1" step="1" max="${n}" required data-sw-axis="${k}" data-sw-index="${i}" aria-label="${name}">`
  }
  function rows(stack) {
    return `<div class="sw-grid"><span>Axis</span><span>First</span><span>Last</span><span>Step</span>
      ${S.axes
        .filter((k) => k === 'x' || k === 'y' || stack.shape[k] > 1)
        .map(
          (k) =>
            `<strong title="${stack.shape[k]} positions">${label[k]}</strong>${[0, 1, 2].map((i) => input(k, i, stack.shape[k])).join('')}`,
        )
        .join('')}</div>`
  }
  function playback(stack) {
    return ['z', 't', 'c']
      .filter((k) => stack.shape[k] > 1 && !(k === 'c' && stack.rgb))
      .map(
        (k) =>
          `<div class="sw-plane"><label for="sw-${k}">${label[k]}</label><input id="sw-${k}" type="range" min="1" max="${stack.shape[k]}" step="1" value="1" data-sw-plane="${k}">
       <input type="number" min="1" max="${stack.shape[k]}" value="1" step="1" data-sw-position="${k}" aria-label="Preview ${label[k]}"></div>`,
      )
      .join('')
  }
  function layout(s) {
    const { format, name, type, shape, notes } = s
    const title = [
      format,
      s.big && format !== 'BigTIFF' ? '64-bit offsets' : '',
      s.compression,
      type,
      dims(shape),
    ]
      .filter(Boolean)
      .join(' · ')
    return `<div class="sw-mast">
      <div><h4 title="${esc(name)}">${esc(name)} <span>${size(s.size)}</span></h4>
      <div>${esc(title)}</div></div>
      ${
        s.seriesCount > 1
          ? `<label>Series <select id="swSeries">${LabUI.options(
              s.seriesNames.map((name, i) => [i, i + 1 + ' · ' + name]),
              s.series,
            )}</select></label>`
          : ''
      }
      ${
        s.levels
          ? `<label>Import size <select id="swLevel" title="X and Y use pixels at the selected resolution. The preview may use a smaller stored image.">${LabUI.options(
              s.levels.map((l) => [l.index, (l.index ? 'Level ' + l.index : 'Original') + ' · ' + dims(l)]),
              s.level,
            )}</select></label>`
          : ''
      }
      </div>
      <div class="sw-work">
        <div class="sw-left">
          <div class="sw-commands"><b>Preview</b>${action('one', 'This plane', 'scan', 'Use the displayed slice, channel and time')}${action('zoom', 'Zoom to crop', 'zoom-in')}</div>
          <div class="sw-stage" id="swStage">
            <div id="swPlane" hidden><canvas aria-label="Plane preview. Drag across the image to set the X and Y range."></canvas><div id="swRect"></div></div>
            <span id="swViewMessage" role="status">Reading preview…</span>
          </div>
          <div id="swValues"></div>
          <div class="sw-planes">${playback(s)}</div>
          <div id="swChannelName"></div>
        </div>
        <div class="sw-right">
          <div class="sw-commands"><b>Range</b>${action('clear', 'Full area', 'maximize', 'Reset the X and Y bounds')}${action('all', 'All', 'rotate-ccw', 'Reset all five axes')}</div>
          ${rows(s)}
          <div class="sw-guide">Drag to crop or enter a range. Step 2 keeps every other sample up to the last position.</div>
          <div class="sw-commands sw-fit">${action('first', 'Full detail', 'focus', 'Keep the finest sampling and trim the end of the range')}${action('sample', 'Fit by sampling', 'grid-3x3', 'Increase the steps until the range fits')}</div>
          <div class="sw-summary" aria-live="polite">
            <div class="sw-size"><b id="swFootprint"></b><span id="swCapacity"></span></div>
            <progress id="swBar" max="100"></progress>
            <div id="swOutput"></div>
            <div id="swSpacing"></div>
            <div id="swWarning"></div>
          </div>
          ${notes.length ? `<details class="sw-notes"><summary>About this file · ${notes.length}</summary>${notes.map((v) => LabUI.help(v)).join('')}</details>` : ''}
        </div>
      </div>`
  }

  function paint(canvas, stack, p, bytes) {
    const { x, y, c } = p.shape,
      n = x * y
    canvas.width = x
    canvas.height = y
    const ctx = canvas.getContext('2d')
    const pic = ctx.createImageData(x, y)
    let low = Infinity,
      high = -Infinity
    if (p.rgb && c === 3) {
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < 3; j++) pic.data[i * 4 + j] = bytes[i + j * n]
        pic.data[i * 4 + 3] = 255
      }
      ctx.putImageData(pic, 0, 0)
      return 'RGB · 8-bit'
    }
    const size = S.types[stack.type],
      le = stack.endian === 'little',
      data = S.view(bytes)
    const read = data['get' + stack.type[0].toUpperCase() + stack.type.slice(1)].bind(data)
    for (let i = 0; i < n; i++) {
      const v = read(i * size, le)
      if (Number.isFinite(v)) {
        low = Math.min(low, v)
        high = Math.max(high, v)
      }
    }
    for (let i = 0; i < n; i++) {
      const v = read(i * size, le)
      let color = low === high ? 127 : ((v - low) / (high - low)) * 255
      if (stack.inverted) color = 255 - color
      if (!Number.isFinite(v)) {
        pic.data[4 * i] = 236
        pic.data[4 * i + 2] = 149
      } else pic.data[4 * i] = pic.data[4 * i + 1] = pic.data[4 * i + 2] = color
      pic.data[4 * i + 3] = 255
    }
    ctx.putImageData(pic, 0, 0)
    return Number.isFinite(low)
      ? 'Preview range ' + compact(low) + ' to ' + compact(high)
      : 'No finite values in this preview'
  }

  function open(ui, file, { limit = S.max, append = false, replace = false, accept }) {
    if (limit <= 0) throw Error('This image has reached its source limit. Open a new range.')
    let source,
      choice,
      position,
      zoom = false,
      loading = false,
      saving = false,
      committing = false
    let preview, previewTimer, resize, scanning, drag, visible, anchor
    const session = new AbortController()
    const previous = ui.dismiss
    ui.dismiss = () => {
      if (committing) return
      dispose()
      previous()
    }
    function dispose() {
      preview?.abort()
      scanning?.abort()
      resize?.disconnect()
      clearTimeout(previewTimer)
      session.abort()
      ui.events.signal.removeEventListener('abort', dispose)
      ui.dismiss = previous
    }
    ui.events.signal.addEventListener('abort', dispose, { once: true })
    ui.overlay(
      append ? 'Add a stack range' : 'Open a stack range',
      `<div class="sw-picker">
        <div class="sw-content"></div>
        <div id="swStatus" role="status" aria-live="polite"></div>
        <div class="sw-bottom">${append ? 'The selection will be added to this recipe.' : replace ? 'Opening replaces this Image Lab recipe. The figure stays unchanged until you place the image.' : 'Only the chosen pixels and their settings will be embedded with Keep source.'}</div>
      </div>`,
      append ? 'Add range' : 'Open range',
      submit,
      'folder-open',
    )
    const root = ui.query('.sw-picker'),
      el = (s) => root.querySelector(s),
      all = (s) => [...root.querySelectorAll(s)]
    const form = root.closest('form'),
      ok = form.querySelector('button[type=submit]')
    const valid = () => !session.signal.aborted && root.isConnected && ui.alive()
    const content = el('.sw-content')
    const status = (msg, err = false) => {
      el('#swStatus').textContent = msg
      el('#swStatus').classList.toggle('is-error', err)
    }
    function fail(e) {
      if (valid() && e?.name !== 'AbortError') status(e.message || String(e), true)
    }
    function busy(on) {
      content.inert = on
      ok.disabled = on
      form.querySelectorAll('[data-cmd="dismiss"]').forEach((b) => (b.disabled = committing))
    }
    async function inspect(series) {
      scanning?.abort()
      preview?.abort()
      clearTimeout(previewTimer)
      const task = new AbortController()
      scanning = task
      loading = true
      busy(true)
      status('Reading stack index…')
      try {
        const stack = await S.open(file, {
          series,
          signal: task.signal,
          onProgress: ({ current }) => status('Indexed ' + current.toLocaleString() + ' planes…'),
        })
        if (!valid() || task.signal.aborted) return
        const plan = S.plan(stack, {}, limit)
        const ranges = plan.fits ? plan.ranges : S.fit(stack, {}, limit)
        position = { z: Math.floor((stack.shape.z - 1) / 2), c: 0, t: 0 }
        anchor = null
        display(stack, ranges)
        status(
          plan.fits
            ? ''
            : 'A sampled range is selected to fit. Choose Full detail for a smaller area at the original resolution.',
        )
      } catch (e) {
        if (!valid() || task.signal.aborted) return
        busy(false)
        ok.disabled = !source
        if (el('#swSeries')) el('#swSeries').value = String(source.series)
        loading = false
        fail(e)
      }
    }
    function display(stack, ranges, zoomed = false) {
      preview?.abort()
      clearTimeout(previewTimer)
      source = stack
      zoom = false
      drag = null
      visible = null
      content.innerHTML = layout(source)
      resize?.disconnect()
      resize = new ResizeObserver(resizePlane)
      resize.observe(el('#swStage'))
      setupDrag()
      busy(false)
      loading = false
      set(ranges, true)
      setPosition(position)
      if (zoomed) choose('zoom')
      else {
        icons()
        schedule()
      }
    }
    function changeLevel(level) {
      if (!choice || loading || saving) {
        el('#swLevel').value = String(source.level)
        status('Check the current range before switching resolution.', true)
        return
      }
      // Anchor the crop to the last edited plane to avoid rounding drift
      // when toggling repeatedly between odd-sized levels.
      anchor ??= { source, ranges: choice.ranges }
      const next = level === anchor.source.level ? anchor.source : S.atLevel(source, level)
      const xy = S.remap(anchor.source, anchor.ranges, next)
      display(next, { ...choice.ranges, x: xy.x, y: xy.y }, zoom)
      status(
        level
          ? 'The range uses level ' + level + ' pixels. X and Y spacing follows the original field of view.'
          : 'Original resolution selected. Check the range and steps before opening.',
      )
      el('#swLevel').focus({ preventScroll: true })
    }
    function ranges() {
      const selected = {}
      for (const field of all('[data-sw-axis]')) {
        const k = field.dataset.swAxis,
          i = +field.dataset.swIndex
        if (!field.validity.valid || !Number.isInteger(field.valueAsNumber))
          throw Error(
            'Enter whole numbers between 1 and ' +
              source.shape[k].toLocaleString() +
              ' for ' +
              label[k] +
              '.',
          )
        ;(selected[k] ??= [])[i] = field.valueAsNumber - (i === 2 ? 0 : 1)
      }
      for (const [k, [a, b]] of Object.entries(selected))
        if (b < a) throw Error('Last must be at least First for ' + label[k] + '.')
      return selected
    }
    function set(selection, keep = false) {
      if (!keep) anchor = null
      const p = S.plan(source, selection, limit)
      for (const field of all('[data-sw-axis]')) {
        const k = field.dataset.swAxis,
          i = +field.dataset.swIndex
        field.value = p.ranges[k][i] + (i === 2 ? 0 : 1)
      }
      update()
    }
    function update() {
      let issue = ''
      choice = null
      try {
        choice = S.plan(source, ranges(), limit)
        issue = choice.issues.join(' ')
      } catch (e) {
        issue = e.message
      }
      const cal = choice?.calibration || {}
      const available = !!choice?.fits
      const summary = el('.sw-summary')
      summary.classList.toggle('is-over', !available)
      el('#swFootprint').textContent = choice ? size(choice.bytes) : 'Check range'
      el('#swCapacity').textContent = 'of ' + size(limit)
      el('#swBar').value = choice ? Math.min(100, (choice.bytes / limit) * 100) : 0
      const levelText = source.levels ? (source.level ? 'Level ' + source.level : 'Original') + ' · ' : ''
      el('#swOutput').textContent = choice ? levelText + dims(choice.shape) : ''
      el('#swWarning').textContent = issue
      const spaced = choice && Object.values(choice.ranges).some((v) => v[2] > 1)
      el('#swSpacing').textContent = [
        cal.pixel_width
          ? [
              cal.pixel_width,
              cal.pixel_height,
              ...(choice.shape.z > 1 && cal.pixel_depth ? [cal.pixel_depth] : []),
            ]
              .map(compact)
              .join(' × ') +
            ' ' +
            cal.unit
          : '',
        choice?.shape.t > 1 && cal.frame_interval
          ? compact(cal.frame_interval) + ' ' + cal.time_unit + '/frame'
          : '',
        spaced ? 'Samples only, no averaging' : '',
      ]
        .filter(Boolean)
        .join(' · ')
      ok.disabled = !available || loading || saving
      el('[data-sw-action="zoom"]').disabled = !choice
      renderRect()
    }
    function setPosition(p) {
      Object.assign(position, p)
      for (const field of all('[data-sw-position],[data-sw-plane]')) {
        const k = field.dataset.swPosition || field.dataset.swPlane
        field.value = position[k] + 1
      }
      el('#swChannelName').textContent = (!source.rgb && source.names?.[position.c]) || ''
    }
    function renderRect() {
      const rect = el('#swRect')
      const r = choice?.ranges
      if (!rect) return
      rect.hidden = !r || zoom
      if (rect.hidden) return
      const shape = source.shape
      const percent = (n, k) => (100 * n) / shape[k] + '%'
      Object.assign(rect.style, {
        left: percent(r.x[0], 'x'),
        top: percent(r.y[0], 'y'),
        width: percent(r.x[1] - r.x[0] + 1, 'x'),
        height: percent(r.y[1] - r.y[0] + 1, 'y'),
      })
    }
    function resizePlane() {
      if (!valid() || !visible) return
      const stage = el('#swStage'),
        frame = el('#swPlane')
      const scale = Math.min((stage.clientWidth - 16) / visible.x, (stage.clientHeight - 16) / visible.y)
      frame.style.width = Math.max(2, Math.round(visible.x * scale)) + 'px'
      frame.style.height = Math.max(2, Math.round(visible.y * scale)) + 'px'
    }
    function schedule(delay = 0) {
      clearTimeout(previewTimer)
      preview?.abort()
      if (!valid() || loading || saving) return
      const task = new AbortController()
      preview = task
      el('#swViewMessage').textContent = 'Reading preview…'
      previewTimer = setTimeout(() => show(task), delay)
    }
    async function show(task) {
      if (!valid() || task.signal.aborted) return
      const area = zoom && choice ? choice.ranges : S.plan(source).ranges
      const x = area.x[1] - area.x[0] + 1,
        y = area.y[1] - area.y[0] + 1
      try {
        const {
          source: current,
          plan: p,
          step,
          bytes,
        } = await S.preview(source, area, position, { signal: task.signal })
        if (!valid() || task.signal.aborted) return
        visible = { x, y }
        el('#swValues').textContent =
          (current.level
            ? (current === source ? 'Level ' : 'Overview · level ') + current.level + ' · '
            : '') +
          paint(el('canvas'), current, p, bytes) +
          (step > 1 ? ' · every ' + step + ' px' : '')
        el('#swViewMessage').textContent = ''
        el('#swPlane').hidden = false
        resizePlane()
        renderRect()
      } catch (e) {
        if (!valid() || task.signal.aborted) return
        el('#swViewMessage').textContent = 'Preview unavailable. ' + e.message
        el('#swValues').textContent = ''
        el('#swPlane').hidden = true
      }
    }

    function setupDrag() {
      const frame = el('#swPlane')
      const point = (e) => {
        const bounds = frame.getBoundingClientRect()
        const px = (s, k) => Math.max(0, Math.min(source.shape[k] - 1, Math.floor(s * source.shape[k])))
        return [
          px((e.clientX - bounds.left) / bounds.width, 'x'),
          px((e.clientY - bounds.top) / bounds.height, 'y'),
        ]
      }
      frame.onpointerdown = (e) => {
        if (e.button !== 0 || zoom || loading || saving || !choice) return
        e.preventDefault()
        drag = { origin: point(e), id: e.pointerId, previous: choice.ranges }
        frame.setPointerCapture(e.pointerId)
      }
      frame.onpointermove = (e) => {
        if (!drag || drag.id !== e.pointerId || zoom) return
        const current = point(e),
          next = { ...drag.previous }
        ;['x', 'y'].forEach(
          (k, i) =>
            (next[k] = [
              Math.min(drag.origin[i], current[i]),
              Math.max(drag.origin[i], current[i]),
              next[k][2],
            ]),
        )
        status('')
        set(next)
      }
      frame.onpointerup = frame.onlostpointercapture = () => {
        drag = null
      }
      frame.onpointercancel = () => {
        if (drag) set(drag.previous)
        drag = null
      }
    }

    function choose(action) {
      if (!source || loading || saving) return
      status('')
      if (action === 'zoom') {
        zoom = !zoom
        const button = el('[data-sw-action="zoom"]')
        button.innerHTML = ico(zoom ? 'zoom-out' : 'zoom-in') + (zoom ? 'Full view' : 'Zoom to crop')
        button.title = zoom ? 'View the entire plane' : 'Zoom to crop'
        button.classList.toggle('is-on', zoom)
        el('#swPlane').classList.toggle('is-zoom', zoom)
        icons()
        renderRect()
        schedule()
        return
      }
      const r = choice?.ranges || {}
      if (action === 'all') set({})
      if (action === 'clear') set({ ...r, x: undefined, y: undefined })
      if (action === 'one') {
        const next = { ...r, ...position }
        if (source.rgb) delete next.c
        set(next, true)
      }
      if (action === 'first' || action === 'sample') {
        const next = Object.fromEntries(Object.entries(r).map(([k, [a, b]]) => [k, [a, b, 1]]))
        set(S.fit(source, next, limit, action))
      }
      if (zoom) schedule()
      else sync()
    }
    function sync() {
      if (!choice) return
      const next = { ...position }
      for (const k of ['c', 'z', 't']) {
        const [a, b, step] = choice.ranges[k]
        const i = Math.round((position[k] - a) / step)
        next[k] = Math.max(a, Math.min(a + step * i, a + step * Math.floor((b - a) / step)))
      }
      const moved = Object.keys(next).some((k) => next[k] !== position[k])
      if (moved) {
        setPosition(next)
        schedule(80)
      }
    }
    root.onclick = (e) => {
      const btn = e.target.closest('[data-sw-action]')
      if (btn)
        try {
          choose(btn.dataset.swAction)
        } catch (error) {
          fail(error)
        }
    }
    root.oninput = (e) => {
      if (loading || saving) return
      const { swAxis, swPlane, swPosition } = e.target.dataset
      const axis = swPlane || swPosition
      if (swAxis) {
        if (swAxis === 'x' || swAxis === 'y') anchor = null
        status('')
        update()
        if (zoom && choice) schedule(160)
      } else if (axis && e.target.validity.valid && Number.isInteger(e.target.valueAsNumber)) {
        setPosition({ [axis]: e.target.valueAsNumber - 1 })
        schedule(85)
      }
    }
    root.onchange = (e) => {
      if (e.target.id === 'swSeries') inspect(+e.target.value)
      if (e.target.id === 'swLevel') changeLevel(+e.target.value)
      if (e.target.dataset.swAxis) sync()
      if (e.target.dataset.swPosition) setPosition(position)
    }
    async function submit() {
      if (!choice?.fits || loading || saving) return false
      saving = true
      preview?.abort()
      clearTimeout(previewTimer)
      busy(true)
      status('Reading selected pixels…')
      let previous = 0
      try {
        const entry = await S.read(source, choice.ranges, {
          limit,
          signal: session.signal,
          onProgress: ({ current, count }) => {
            if (!valid() || Date.now() - previous < 45) return
            previous = Date.now()
            status('Reading selected pixels · ' + Math.floor((current / count) * 100) + '%')
          },
        })
        if (!valid()) return false
        committing = true
        busy(true)
        status('Opening in Image Lab…')
        await accept(entry)
      } catch (e) {
        if (!valid()) return false
        throw e
      } finally {
        if (valid()) {
          committing = false
          saving = false
          busy(false)
          status('')
        }
      }
    }
    return inspect(0)
  }
  return { open, review, detail }
})()
