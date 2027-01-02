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
  const detail = ({
    format,
    shape,
    ranges,
    series,
    level,
    fullSize,
    codecs,
    sampleBits,
    paletteSize,
    store,
  }) => {
    const loc = S.axes
      .filter((k) => shape[k] > 1)
      .map((k) => {
        const [a, b, d] = ranges[k]
        return k.toUpperCase() + ' ' + (a + 1) + (a < b ? '–' + (b + 1) : '') + (d > 1 ? ' every ' + d : '')
      })
      .join(' · ')
    const resolution = level && fullSize ? ' · level ' + level + ' of ' + dims(fullSize) : ''
    return (
      LabUI.help(
        format +
          (paletteSize ? ' · ' + paletteSize + ' colors' : '') +
          (sampleBits ? ' · ' + sampleBits + '-bit' : '') +
          (codecs?.length ? ' · ' + codecs.join(', ') : '') +
          ' · series ' +
          (series + 1) +
          resolution +
          ' · ' +
          dims(shape),
      ) +
      LabUI.help(loc) +
      (store
        ? LabUI.help(
            'Zarr v' +
              store.version +
              ' · ' +
              store.axes.toUpperCase() +
              ' · ' +
              store.chunks.join(' × ') +
              ' per chunk' +
              (store.shard ? ' · ' + store.shard.join(' × ') + ' per shard' : '') +
              (store.read != null ? ' · ' + store.read + ' read · ' + store.filled + ' filled' : '') +
              (Object.values(store.origin || {}).some((v) => v !== 0)
                ? ' · Original offsets ' +
                  Object.entries(store.origin)
                    .map(([k, v]) => k.toUpperCase() + ' ' + compact(v))
                    .join(', ')
                : ''),
          )
        : '') +
      (codecs?.some((k) => ['JPEG', 'JPEG 2000', 'WebP'].includes(k))
        ? LabUI.help(
            'Check the compression settings on the source before using pixel values for measurements.',
          )
        : '')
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
      s.store
        ? 'v' + s.store.version + ' · ' + s.store.axes.toUpperCase() + (s.store.shard ? ' · Sharded' : '')
        : '',
      s.paletteSize ? s.paletteSize + ' colors' : '',
      s.sampleBits ? s.sampleBits + '-bit → ' + type : type,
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
          <div class="sw-commands"><b>Preview</b>${s.channelStyles ? `<select id="swTint" aria-label="Channel display"><option value="color">Channel color</option><option value="gray">Grayscale</option>${shape.c > 1 ? '<option value="mix">Combine selected</option>' : ''}</select>` : ''}${action('one', 'This plane', 'scan', 'Use the displayed slice, channel and time')}${action('zoom', 'Zoom to crop', 'zoom-in')}</div>
          ${StackViewport.layout()}
          <div id="swValues"></div>
          <div class="sw-planes">${playback(s)}</div>
          <div id="swChannelName"></div>
        </div>
        <div class="sw-right">
          <div class="sw-commands"><b>Range</b>${action('clear', 'Full area', 'maximize', 'Reset the X and Y bounds')}${action('all', 'All', 'rotate-ccw', 'Reset all five axes')}</div>
          ${rows(s)}
          <div class="sw-guide">Drag to crop or move the box. Scroll to zoom. Step 2 keeps every other sample.</div>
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

  function paint(canvas, stack, p, bytes, palette16, tint) {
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
    if (p.display && tint !== 'gray') {
      if (p.display.length > 1 && !p.display.some((v) => v.visible !== false))
        return 'All selected channels are hidden'
      let shown = 0
      for (const [index, display] of p.display.entries()) {
        if (c > 1 && display.visible === false) continue
        const color = (display.color || 'ffffff').match(/../g).map((s) => parseInt(s, 16))
        const sample = (i) => read((index * n + i) * size, le)
        let a = display.low ?? Infinity,
          b = display.high ?? -Infinity
        if (display.low == null) {
          for (let i = 0; i < n; i++) {
            const v = sample(i)
            if (Number.isFinite(v)) {
              a = Math.min(a, v)
              b = Math.max(b, v)
            }
          }
        }
        if (!Number.isFinite(a)) continue
        low = Math.min(low, a)
        high = Math.max(high, b)
        shown++
        for (let i = 0; i < n; i++) {
          const v = sample(i)
          if (!Number.isFinite(v)) continue
          let intensity = a === b ? 0.5 : Math.max(0, Math.min(1, (v - a) / (b - a)))
          if (display.inverted) intensity = 1 - intensity
          for (let k = 0; k < 3; k++) pic.data[4 * i + k] += color[k] * intensity
          pic.data[4 * i + 3] = 255
        }
      }
      ctx.putImageData(pic, 0, 0)
      if (!shown) return 'No finite values in this preview'
      return c > 1
        ? shown + ' of ' + c + ' channels · additive preview'
        : 'Display range ' + compact(low) + ' to ' + compact(high)
    }
    for (let i = 0; i < n; i++) {
      const v = read(i * size, le)
      if (Number.isFinite(v)) {
        low = Math.min(low, v)
        high = Math.max(high, v)
      }
    }
    if (palette16) {
      const colors = palette16.match(/.{4}/g).map((v) => Math.round(parseInt(v, 16) / 257))
      for (let i = 0; i < n; i++) {
        const first = bytes[i] * 3
        for (let j = 0; j < 3; j++) pic.data[4 * i + j] = colors[first + j]
        pic.data[4 * i + 3] = 255
      }
      ctx.putImageData(pic, 0, 0)
      return stack.paletteSize + ' colors · indices ' + low + ' to ' + high
    }
    if (stack.sampleBits < 8) {
      const signed = stack.type === 'int8'
      low = signed ? -(2 ** (stack.sampleBits - 1)) : 0
      high = low + 2 ** stack.sampleBits - 1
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
      viewport,
      loading = false,
      saving = false,
      committing = false
    let tint = 'color'
    let preview, previewTimer, resize, scanning, visible, anchor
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
          decodeTiles: (query, signal) => LabUI.request('stack_tiles', query, signal),
          signal: task.signal,
          onProgress: ({ current }) => status('Indexed ' + current.toLocaleString() + ' planes…'),
        })
        if (!valid() || task.signal.aborted) return
        const plan = S.plan(stack, {}, limit)
        const ranges = plan.fits ? plan.ranges : S.fit(stack, {}, limit)
        tint = 'color'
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
    function display(stack, ranges, zoomed = false, initial = null) {
      preview?.abort()
      clearTimeout(previewTimer)
      source = stack
      visible = null
      content.innerHTML = layout(source)
      resize?.disconnect()
      resize = new ResizeObserver(resizePlane)
      resize.observe(el('#swStage'))
      viewport = StackViewport.attach({
        shape: source.shape,
        el,
        selected: () => choice?.ranges,
        change: (selection) => {
          status('')
          set(selection)
        },
        request: schedule,
        busy: () => !valid() || loading || saving,
        initial: zoomed ? ranges : initial,
        follow: zoomed,
      })
      busy(false)
      loading = false
      set(ranges, true)
      setPosition(position)
      icons()
      schedule()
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
      if (source.shape.z !== next.shape.z)
        position.z = Math.min(
          next.shape.z - 1,
          Math.floor(((position.z + 0.5) * next.shape.z) / source.shape.z),
        )
      display(
        next,
        {
          ...choice.ranges,
          x: xy.x,
          y: xy.y,
          z:
            anchor.source.shape.z !== next.shape.z || source.shape.z !== next.shape.z
              ? xy.z
              : choice.ranges.z,
        },
        viewport.follow,
        S.remap(source, viewport.view, next),
      )
      status(
        level
          ? 'The range uses level ' +
              level +
              ' pixels. ' +
              (next.store
                ? 'Check the stored sampling and selection.'
                : 'X and Y spacing follows the original field of view.')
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
      previewOptions()
      viewport.render()
    }
    function previewOptions() {
      const picker = el('#swTint')
      if (!picker) return
      const canMix = choice?.shape.c >= 2 && choice.shape.c <= 8
      const entry = picker.querySelector('[value=mix]')
      if (entry) {
        entry.disabled = !canMix
        entry.textContent = canMix ? 'Combine selected' : 'Combine 2–8 channels'
      }
      if (!canMix && tint === 'mix') tint = 'color'
      picker.value = tint
      const mixing = tint === 'mix'
      for (const field of all('[data-sw-plane="c"],[data-sw-position="c"]')) field.disabled = mixing
      const label = el('#swChannelName')
      if (!mixing) {
        label.textContent = source.names?.[position.c] || ''
        return
      }
      label.replaceChildren()
      for (let j = 0; j < choice.shape.c; j++) {
        const i = S.at(choice.ranges.c, j),
          style = source.channelStyles[i]
        const span = document.createElement('span')
        span.className = 'sw-channel'
        const chip = document.createElement('i')
        chip.style.backgroundColor = '#' + (style.color || 'ffffff')
        span.textContent =
          (source.names?.[i] || 'Channel ' + (i + 1)) + (style.visible === false ? ' (off)' : '')
        span.prepend(chip)
        label.append(span)
      }
    }
    function setPosition(p) {
      Object.assign(position, p)
      for (const field of all('[data-sw-position],[data-sw-plane]')) {
        const k = field.dataset.swPosition || field.dataset.swPlane
        field.value = position[k] + 1
      }
      el('#swChannelName').textContent = (!source.rgb && source.names?.[position.c]) || ''
      previewOptions()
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
      const area = viewport.view
      const x = area.x[1] - area.x[0] + 1,
        y = area.y[1] - area.y[0] + 1
      try {
        const {
          source: current,
          plan: p,
          step,
          bytes,
          palette16,
        } = await S.preview(
          source,
          area,
          tint === 'mix' && choice ? { ...position, c: choice.ranges.c } : position,
          { signal: task.signal },
        )
        if (!valid() || task.signal.aborted) return
        visible = { x, y }
        el('#swValues').textContent =
          (current.level
            ? (current === source ? 'Level ' : 'Overview · level ') + current.level + ' · '
            : '') +
          paint(el('#swPlane canvas'), current, p, bytes, palette16, tint) +
          (step > 1 ? ' · every ' + step + ' px' : '')
        el('#swViewMessage').textContent = ''
        el('#swPlane').hidden = false
        resizePlane()
        viewport.paint(position)
      } catch (e) {
        if (!valid() || task.signal.aborted) return
        el('#swViewMessage').textContent = 'Preview unavailable. ' + e.message
        el('#swValues').textContent = ''
        el('#swPlane').hidden = true
      }
    }

    function choose(action) {
      if (!source || loading || saving) return
      status('')
      if (viewport.handle(action)) return
      const r = choice?.ranges || {}
      if (action === 'all') set({})
      if (action === 'clear') set({ ...r, x: undefined, y: undefined })
      if (action === 'one') {
        const next = { ...r, ...position }
        if (source.rgb) delete next.c
        if (tint === 'mix') next.c = r.c
        set(next, true)
      }
      if (action === 'first' || action === 'sample') {
        const next = Object.fromEntries(Object.entries(r).map(([k, [a, b]]) => [k, [a, b, 1]]))
        set(S.fit(source, next, limit, action))
      }
      viewport.magnet()
      sync()
      if (source.channelStyles) schedule(70)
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
        if (swAxis === 'x' || swAxis === 'y' || swAxis === 'z') anchor = null
        if (swAxis === 'c' && tint === 'mix') schedule(150)
        status('')
        update()
        viewport.magnet(160)
      } else if (axis && e.target.validity.valid && Number.isInteger(e.target.valueAsNumber)) {
        setPosition({ [axis]: e.target.valueAsNumber - 1 })
        schedule(85)
      }
    }
    root.onchange = (e) => {
      if (e.target.id === 'swSeries') inspect(+e.target.value)
      if (e.target.id === 'swTint') {
        tint = e.target.value
        previewOptions()
        schedule(0)
      }
      if (e.target.id === 'swLevel') changeLevel(+e.target.value)
      if (e.target.dataset.swAxis) sync()
      if (e.target.dataset.swAxis === 'c' && source.channelStyles) schedule(60)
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
