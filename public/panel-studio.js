// Assemble open artboards, saved projects and selections into an editable
// figure. Previews never mutate any source, including the current draft.
const PanelStudio = (() => {
  const P = FigurePanels
  const num = (key, label, min, max, step = 1) =>
    `<label>${label}<input type="number" id="ap${key}" min="${min}" max="${max}" step="${step}"></label>`
  const check = (key, label) =>
    `<label class="ap-check"><input id="ap${key}" type="checkbox">${label}</label>`
  const select = (key, label, options) =>
    `<label>${label}<select id="ap${key}">${options.map(([k, v]) => '<option value="' + esc(k) + '">' + esc(v) + '</option>').join('')}</select></label>`
  const action = (key, icon, label, cls = '', small = false) =>
    `<button type="button" class="${cls}" data-ap="${key}" title="${esc(label)}" aria-label="${esc(label)}">${ico(icon)}${small ? '' : esc(label)}</button>`
  const formats = [
    'cellfolio',
    'cfpack',
    'json',
    'svg',
    'psd',
    'ora',
    'png',
    'jpeg',
    'jpg',
    'webp',
    'bmp',
    'tif',
    'tiff',
    'gif',
    'nd2',
    'czi',
    'lif',
    'lsm',
    'dcm',
    'mrc',
    'mrcs',
    'map',
    'ccp4',
    'rec',
    'fits',
  ]
  async function fromFile(file) {
    const type = file.name.split('.').at(-1).toLowerCase()
    const name = file.name.replace(/\.[^.]*$/, '').slice(0, 80) || 'Imported figure'
    if (file.size > 128 * 1024 * 1024) throw Error('Choose a project under 128 MB.')
    if (ProjectPackage.supported(file)) return { doc: engine.validate(await ProjectPackage.fromFile(file)) }
    if (['cellfolio', 'json'].includes(type)) return { doc: engine.validate(JSON.parse(await file.text())) }
    if (file.size > 64 * 1024 * 1024) throw Error('Select an image up to 64 MiB.')
    if (type === 'svg') {
      const { project, notes } = await importLayeredSVG(await file.text(), file.name)
      return { doc: project, note: notes.join(' ') }
    }
    const source = { name: file.name, bytes: await LabUI.fileBytes(file) }
    if (['psd', 'ora'].includes(type)) {
      const answer = await LabUI.request('layer_document', { file: source, pixels: true })
      const { project, notes } = LayerDocuments.project(answer, file.name)
      return { doc: engine.validate(project), note: notes.join(' ') }
    }
    const sources = [source],
      recipe = { steps: [] }
    let attrs,
      w,
      h,
      note = ''
    try {
      const data = await LabUI.request('image', { sources, recipe, export: 'png', includeRegions: false })
      const im = data.images[data.image]
      w = im.shape.x
      h = im.shape.y
      attrs = {
        src: data.preview,
        iconName: name,
        ...ScaleMarks.fromLab(data, recipe),
        imageLab: ScienceData.imageLab({ sources, recipe, engine: data.engine }),
      }
      if (im.shape.z > 1 || im.shape.t > 1)
        note = 'Shows the initial view. Keep the source to change planes or frames in Image Lab.'
    } catch (error) {
      if (!['png', 'jpeg', 'jpg', 'webp', 'bmp'].includes(type) || location.protocol === 'cellfolio:')
        throw error
      const bitmap = await createImageBitmap(file)
      try {
        w = bitmap.width
        h = bitmap.height
        if (w * h > 16000000) throw Error('Choose a smaller image for this browser.')
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        canvas.getContext('2d').drawImage(bitmap, 0, 0)
        attrs = { src: canvas.toDataURL(), iconName: name }
        note = 'Browser preview only. The original file is not embedded.'
      } finally {
        bitmap.close()
      }
    }
    const k = Math.min(1, 5000 / Math.max(w, h))
    return {
      doc: engine.validate({
        name,
        w: Math.max(200, w * k),
        h: Math.max(200, h * k),
        things: [item('image', 0, 0, w * k, h * k, attrs)],
      }),
      note,
    }
  }
  function open(fresh = false) {
    if (drag || !endType()) return
    const base = doc,
      editing = !fresh && !!base.panelLayout,
      layout = editing ? P.read(base) : null
    const start = activeDraft
    const root = document.createElement('dialog')
    root.id = 'apStudio'
    root.setAttribute('aria-labelledby', 'apTitle')
    const q = (s) => root.querySelector(s),
      f = (k) => q('#ap' + k),
      cmd = (k) => q('[data-ap="' + k + '"]')
    root.innerHTML = `<div class="ap-head">
      ${ico('panels-top-left')}<h2 id="apTitle">${editing ? 'Edit panel layout' : 'Assemble figure'}</h2>
      <input id="apName" maxlength="100" aria-label="Figure name">
      <div class="spacer"></div>
      ${editing ? action('fresh', 'file-plus', 'New layout') : action('presets', 'layout-template', 'Figure presets')}
      ${action('close', 'x', 'Close', '', true)}</div>
      <div class="ap-main">
        <div class="ap-controls">
          <section id="apAdd" ${editing ? 'hidden' : ''}>
            <div class="ap-line"><h3>Add artwork</h3><div class="spacer"></div>${action('file', 'folder-open', 'Open file', '', true)}</div>
            <input id="apFile" hidden multiple type="file" accept="${formats.map((k) => '.' + k).join(',')}">
            <select id="apSource" aria-label="Figure source"></select>
            <select id="apBoard" aria-label="Choose artboard or selection"></select>
            <div class="ap-line">${action('add', 'plus', 'Add panel', 'border')}${action('replace', 'replace', 'Replace panel', 'border', true)}</div>
            <p id="apSourceNote" role="status"></p>
          </section>
          <section class="ap-order"><h3>Panels <span id="apCount"></span></h3><div id="apList"></div></section>
          <section id="apOne">
            <div class="ap-line"><h3 id="apPick">Panel</h3><div class="spacer"></div>
              ${action('up', 'arrow-up', 'Move earlier', '', true)}${action('down', 'arrow-down', 'Move later', '', true)}
              ${editing ? '' : action('remove', 'trash-2', 'Remove panel', '', true)}
            </div>
            <div class="ap-pair ap-titled"><label>Letter<input id="apLabel" maxlength="12" placeholder="Auto"></label><label>Title<input id="apCaption" maxlength="80"></label></div>
            <div id="apSlotFields" hidden><div class="ap-pair">${num('SlotX', 'X (%)', 0, 100, 0.1)}${num('SlotY', 'Y (%)', 0, 100, 0.1)}</div>
             <div class="ap-pair">${num('SlotW', 'Width (%)', 0.4, 100, 0.1)}${num('SlotH', 'Height (%)', 0.4, 100, 0.1)}</div></div>
            <div class="ap-pair" id="apSpans">${num('SpanX', 'Cols wide', 1, 8)}${num('SpanY', 'Rows tall', 1, 8)}</div>
            <div class="ap-pair">${select(
              'Align',
              'Position',
              ['center', 'left', 'right', 'top', 'bottom'].map((k) => [k, k[0].toUpperCase() + k.slice(1)]),
            )}${num('Scale', 'Size (%)', 5, 100)}</div>
          </section>
        </div>
        <div id="apStage">
          <div class="ap-line ap-preview-bar"><span id="apInfo"></span><div class="spacer"></div>${action('zoomOut', 'minus', 'Zoom out', '', true)}${action('fit', 'scan', 'Fit preview', '', true)}${action('zoomIn', 'plus', 'Zoom in', '', true)}</div>
          <div id="apView"><div id="apPaper"></div></div>
          <div id="apSummary"></div>
        </div>
        <div class="ap-controls">
          <section><h3>Page</h3>
            ${select('Page', 'Size', [
              ['double', 'Double column · 180 mm'],
              ['single', 'Single column · 89 mm'],
              ['slide', 'Widescreen · 16∶9'],
              ['square', 'Square'],
              ['custom', 'Custom'],
            ])}
            <div class="ap-pair">${num('Width', 'Width (px)', 200, 5000)}${num('Height', 'Height (px)', 200, 5000)}</div>
            ${num('PrintWidth', 'Print width (mm)', 1, 2500, 0.1)}
            ${check('FitHeight', 'Trim extra page height')}
          </section>
          <section><h3>Layout</h3>
            <div class="ap-patterns">${[
              ['grid', 'grid-2x2', 'Even grid'],
              ['wide', 'panels-top-left', 'Wide first panel'],
              ['tall', 'columns-2', 'Tall first panel'],
              ['stack', 'rows-3', 'One column'],
              ['strip', 'columns-3', 'One row'],
            ]
              .map(([k, ic, t]) => action(k, ic, t, 'border', true))
              .join('')}</div>
            ${check('Manual', 'Custom positions')}
            <p id="apManualHint">Drag or resize panels. Margin and gap set the snap guides. Alt or Option skips snapping. Shift constrains the drag. Use arrow keys to nudge.</p>
            ${num('Columns', 'Columns', 1, 8)}
            <div class="ap-pair">${num('Margin', 'Margin', 0, 1800)}${num('Gap', 'Gap', 0, 1200)}</div>
            ${check('SameScale', 'Keep a common scale')}
            ${check('Frames', 'Outline each panel')}
            ${check('Slices', 'Create export slices')}
          </section>
          <section ${editing ? 'hidden' : ''}>${check('Share', 'Share worksheets across panels')}<p>Link plots and measurements copied from the same project.</p></section>
          <section><h3>Headings</h3>
            ${select('Labels', 'Labels', [
              ['lower', 'a, b, c'],
              ['upper', 'A, B, C'],
              ['numbers', '1, 2, 3'],
              ['none', 'None'],
            ])}
            <div class="ap-pair">${num('Start', 'Start at', 1, 999)}${num('Size', 'Size (px)', 5, 320)}</div>
            <label class="ap-color">Text color<input type="color" id="apColor"></label>
            ${check('Titles', 'Show panel titles')}
            <p id="apPoints"></p>
          </section>
        </div>
      </div>
      <div class="ap-foot"><div>${editing ? '' : check('Data', 'Include source data')}<p id="apMessage" role="status"></p></div>
        <div class="spacer"></div>${action('cancel', 'x', 'Cancel')}${action('apply', 'check', editing ? 'Apply layout' : 'Create figure', 'primary')}</div>`
    document.body.append(root)
    const inputs = layout?.panels || []
    let current = 0,
      token = 0,
      frame,
      level = 1,
      result,
      source,
      dragIndex,
      sourceLoading = false
    const sources = []
    const addSource = (target, name, group, fn) => {
      const opt = new Option(name, String(sources.length))
      sources.push({ name, fn })
      let node = Array.from(target.children).find((g) => g.label === group)
      if (!node) {
        node = document.createElement('optgroup')
        node.label = group
        target.append(node)
      }
      node.append(opt)
    }
    const val = (k) => Number(f(k).value)
    const optionKeys = [
      'manual',
      'columns',
      'margin',
      'gap',
      'size',
      'start',
      'labels',
      'color',
      'titles',
      'frames',
      'slices',
      'sameScale',
    ]
    const control = (k) => f(k[0].toUpperCase() + k.slice(1))
    function gather() {
      const settings = {
        name: f('Name').value.trim(),
        width: val('Width'),
        height: val('Height'),
        printWidth: val('PrintWidth'),
        fitHeight: !manual() && f('FitHeight').checked,
        shareData: f('Share').checked,
      }
      for (const k of optionKeys) {
        const el = control(k)
        settings[k] =
          el.type === 'checkbox' ? el.checked : el.type === 'number' ? Number(el.value) : el.value
      }
      return settings
    }
    const manual = () => f('Manual').checked
    const paper = f('Paper')
    const fields = ['X', 'Y', 'W', 'H']
    let activeMove, restoreFocus
    function positionFields() {
      const b = inputs[current]?.slot
      if (!manual() || !b) return
      for (const field of fields)
        f('Slot' + field).value = Number((b[field.toLowerCase()] * 100).toFixed(4))
    }
    function slotMode() {
      const on = manual()
      root.classList.toggle('ap-custom', on)
      f('SlotFields').hidden = !on
      f('Spans').hidden = on
      for (const key of ['Columns', 'FitHeight']) f(key).disabled = on
      if (on) {
        if (inputs.some((p) => !p.slot)) {
          let grid
          if (result?.panels?.length === inputs.length) {
            const { w, h } = result.doc
            grid = result.panels.map(({ box: b }) => ({ x: b.x / w, y: b.y / h, w: b.w / w, h: b.h / h }))
          }
          inputs.forEach((v, i) => {
            v.slot ??= grid?.[i] || starter(i)
          })
        }
        positionFields()
      }
    }
    function starter(i) {
      // Keep new artwork inside the page without moving any existing panel.
      const k = i % 6
      return { x: 0.08 + k * 0.065, y: 0.08 + k * 0.065, w: 0.48, h: 0.42 }
    }
    function limits(move) {
      const pad = f('Frames').checked ? Math.min(14, val('Size') * 0.42) : 0
      const top = f('Labels').value !== 'none' || f('Titles').checked ? val('Size') * 1.52 : 0
      return { w: (20 + 2 * pad) / move.w, h: (20 + 2 * pad + top) / move.h }
    }
    function constrain(first, delta, bounds, low, high) {
      return Math.max(low, Math.min(high, first + delta / bounds))
    }
    function snapSlot(next, move, off) {
      if (off) return []
      const guides = []
      for (const [axis, len] of [
        ['x', 'w'],
        ['y', 'h'],
      ]) {
        const left = move.handle.includes(axis === 'x' ? 'w' : 'n')
        const right = move.handle.includes(axis === 'x' ? 'e' : 's')
        if (move.handle && !left && !right) continue
        const margin = val('Margin') / move[len]
        const marks = [0, 0.5, 1, margin, 1 - margin]
        for (const [i, v] of inputs.entries()) {
          if (i === move.index || !v.slot) continue
          const b = v.slot
          marks.push(
            b[axis],
            b[axis] + b[len] / 2,
            b[axis] + b[len],
            b[axis] - val('Gap') / move[len],
            b[axis] + b[len] + val('Gap') / move[len],
          )
        }
        let target,
          best = 6 / move.rect[len === 'w' ? 'width' : 'height']
        const offsets = left ? [0] : right ? [next[len]] : [0, next[len] / 2, next[len]]
        const min = limits(move)[len]
        for (const offset of offsets)
          for (const mark of marks) {
            const delta = mark - offset - next[axis]
            const value = right ? next[axis] : mark - offset,
              size = next[len] + (left ? -delta : right ? delta : 0),
              diff = Math.abs(delta)
            if (value >= 0 && size >= min && value + size <= 1.00000001 && diff < best) {
              best = diff
              target = { value, size, mark, axis }
            }
          }
        if (target) {
          next[axis] = target.value
          next[len] = target.size
          guides.push(target)
        }
      }
      return guides
    }
    function reshape(move, e) {
      const { slot, handle, rect } = move
      let dx = e.clientX - move.x,
        dy = e.clientY - move.y
      const next = { ...slot }
      if (!handle) {
        if (e.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0)
        next.x = constrain(slot.x, dx, rect.width, 0, 1 - slot.w)
        next.y = constrain(slot.y, dy, rect.height, 0, 1 - slot.h)
      } else {
        const { w, h } = limits(move)
        const left = handle.includes('w'),
          top = handle.includes('n')
        const width = left ? slot.x + slot.w : 1 - slot.x
        const height = top ? slot.y + slot.h : 1 - slot.y
        if (/[ew]/.test(handle)) next.w = constrain(slot.w, left ? -dx : dx, rect.width, w, width)
        if (/[ns]/.test(handle)) next.h = constrain(slot.h, top ? -dy : dy, rect.height, h, height)
        if (e.shiftKey && handle.length === 2) {
          const ratio = Math.max(
            w / slot.w,
            h / slot.h,
            Math.min(
              width / slot.w,
              height / slot.h,
              Math.abs(dx) > Math.abs(dy) ? next.w / slot.w : next.h / slot.h,
            ),
          )
          next.w = slot.w * ratio
          next.h = slot.h * ratio
        }
        if (left) next.x = Math.max(0, slot.x + slot.w - next.w)
        if (top) next.y = Math.max(0, slot.y + slot.h - next.h)
      }
      move.guides = snapSlot(next, move, e.altKey || e.shiftKey)
      inputs[move.index].slot = next
      positionFields()
      refresh()
    }
    paper.onpointerdown = (e) => {
      const button = e.target.closest('button[data-panel]')
      if (!manual() || !button || !result || e.button !== 0 || activeMove) return
      e.preventDefault()
      selected(+button.dataset.panel)
      button.focus({ preventScroll: true })
      const { w, h } = result.doc
      activeMove = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        index: current,
        w,
        h,
        slot: { ...inputs[current].slot },
        handle: e.target.dataset.handle || '',
        rect: paper.getBoundingClientRect(),
      }
      paper.setPointerCapture(e.pointerId)
    }
    paper.onpointermove = (e) => {
      if (activeMove?.id !== e.pointerId) return
      if (!activeMove.changed && Math.hypot(e.clientX - activeMove.x, e.clientY - activeMove.y) < 2) return
      activeMove.changed = true
      reshape(activeMove, e)
    }
    function finishMove(cancel) {
      const prev = activeMove
      activeMove = null
      if (!prev) return
      if (paper.hasPointerCapture(prev.id)) paper.releasePointerCapture(prev.id)
      if (!prev.changed) return
      if (cancel) inputs[prev.index].slot = prev.slot
      restoreFocus = prev.index
      positionFields()
      refresh()
    }
    paper.onpointerup = (e) => {
      if (activeMove?.id === e.pointerId) finishMove(false)
    }
    paper.onlostpointercapture = paper.onpointercancel = (e) => {
      if (activeMove?.id === e.pointerId) finishMove(true)
    }
    root.addEventListener('cancel', (e) => {
      if (!activeMove) return
      e.preventDefault()
      finishMove(true)
    })
    root.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && activeMove) {
        e.preventDefault()
        e.stopPropagation()
        finishMove(true)
        return
      }
      if (!manual() || !e.target.closest('#apPaper [data-panel]') || !/^Arrow/.test(e.key)) return
      e.preventDefault()
      e.stopPropagation()
      const index = +e.target.closest('[data-panel]').dataset.panel
      if (index !== current) selected(index)
      const b = inputs[current].slot
      const vertical = ['ArrowUp', 'ArrowDown'].includes(e.key)
      const axis = vertical ? 'y' : 'x',
        extent = vertical ? 'h' : 'w'
      const delta = (e.shiftKey ? 10 : 1) * (['ArrowLeft', 'ArrowUp'].includes(e.key) ? -1 : 1)
      b[axis] = constrain(b[axis], delta, val(vertical ? 'Height' : 'Width'), 0, 1 - b[extent])
      restoreFocus = index
      positionFields()
      refresh()
    })
    function showSlots() {
      if (!manual()) return
      for (const button of paper.querySelectorAll('button[data-panel]')) {
        for (const side of ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']) {
          const handle = document.createElement('span')
          handle.dataset.handle = side
          handle.style.left = side.includes('w') ? '0' : side.includes('e') ? '100%' : '50%'
          handle.style.top = side.includes('n') ? '0' : side.includes('s') ? '100%' : '50%'
          handle.style.cursor = side + '-resize'
          handle.setAttribute('aria-hidden', 'true')
          button.append(handle)
        }
      }
      for (const { mark, axis } of activeMove?.guides || []) {
        const el = document.createElement('i')
        el.className = 'ap-guide-' + axis
        el.style[axis === 'x' ? 'left' : 'top'] = mark * 100 + '%'
        paper.append(el)
      }
      const focus = activeMove?.index ?? restoreFocus
      if (focus != null) {
        paper.querySelector('[data-panel="' + focus + '"]')?.focus({ preventScroll: true })
        restoreFocus = null
      }
    }
    function selected(index) {
      current = Math.max(0, Math.min(index, inputs.length - 1))
      const p = inputs[current]
      f('One').hidden = !p
      if (!editing) cmd('replace').disabled = !p || !source || sourceLoading
      if (!p) return
      f('Pick').textContent = 'Panel ' + (current + 1)
      positionFields()
      f('Caption').value = p.name
      f('Label').value = p.label || ''
      f('Align').value = p.align || 'center'
      f('Scale').value = Math.round((p.scale ?? 1) * 100)
      f('SpanX').value = p.spanX || 1
      f('SpanY').value = p.spanY || 1
      cmd('up').disabled = current === 0
      cmd('down').disabled = current === inputs.length - 1
      for (const node of root.querySelectorAll('[data-panel]'))
        node.setAttribute('aria-pressed', String(+node.dataset.panel === current))
      f('List').children[current]?.scrollIntoView({ block: 'nearest' })
    }
    function drawList() {
      f('Count').textContent = String(inputs.length)
      f('List').innerHTML =
        inputs
          .map(
            (
              p,
              i,
            ) => `<button draggable="true" data-panel="${i}" aria-pressed="${i === current}" title="${esc(p.name || 'Panel ' + (i + 1))}">
        ${ico('grip-vertical')}<span class="ap-thumb" aria-hidden="true"></span>
        <span class="ap-list-name"><span class="clip">${esc(p.name || 'Untitled')}</span>
        <small>Panel ${i + 1} · ${manual() ? 'Custom' : (p.spanX || 1) + ' × ' + (p.spanY || 1)}</small></span></button>`,
          )
          .join('') || '<p>Add an artboard or selection to begin.</p>'
      lucide.createIcons({ root: f('List') })
    }
    function size() {
      if (!result) return
      const { w, h } = result.doc,
        view = f('View')
      const z = level * Math.min((view.clientWidth - 48) / w, (view.clientHeight - 48) / h)
      f('Paper').style.width = Math.max(1, w * z) + 'px'
      f('Paper').style.height = Math.max(1, h * z) + 'px'
      f('Info').textContent = Math.round(w) + ' × ' + Math.round(h) + ' px  ·  ' + Math.round(z * 100) + '%'
    }
    function message(error) {
      const m = f('Message')
      m.classList.toggle('ap-error', !!error)
      m.textContent =
        error ||
        (editing
          ? 'Artwork and worksheets stay editable.'
          : f('Data').checked
            ? 'Copies linked worksheets and original images into the new figure.'
            : 'Leaves out linked worksheets and original image files.')
    }
    function refresh() {
      result = null
      cmd('apply').disabled = true
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (!root.open) return
        try {
          if (!inputs.length) {
            f('Paper').hidden = true
            f('Info').textContent = 'Preview'
            f('Summary').textContent = 'Choose a figure or drop an image or project file.'
            message()
            return
          }
          const opts = gather()
          if (!opts.name) throw Error('Name the figure to continue.')
          const computed = P.build(engine, opts, inputs, editing ? base : null)
          const { w, h } = computed.doc
          const svg = miniSvg(computed.doc)
          const hits = computed.panels
            .map((p, i) => {
              const b = p.box
              return `<button data-panel="${i}" title="${esc(p.name)}" aria-label="Select panel ${i + 1}" aria-pressed="${i === current}" style="left:${(100 * b.x) / w}%;top:${(100 * b.y) / h}%;width:${(100 * b.w) / w}%;height:${(100 * b.h) / h}%"></button>`
            })
            .join('')
          f('Paper').innerHTML = svg + hits
          showSlots()
          // The thumbnails use the live SVG geometry, without a second copy
          // of any embedded images, proteins or raw data.
          const drawing = q('#apPaper > svg')
          const art = document.createElementNS('http://www.w3.org/2000/svg', 'g')
          art.id = 'apArtwork'
          art.append(...drawing.children)
          drawing.append(art)
          for (const [i, p] of computed.panels.entries()) {
            const b = p.box
            const thumb = f('List').children[i].querySelector('.ap-thumb')
            thumb.innerHTML =
              '<svg viewBox="' + [b.x, b.y, b.w, b.h].join(' ') + '"><use href="#apArtwork"></use></svg>'
          }
          f('Paper').hidden = false
          const d = computed.doc
          const count = (n, label) => n + ' ' + label + (n === 1 ? '' : 's')
          f('Summary').textContent = [
            count(inputs.length, 'panel'),
            count(d.things.length, 'layer'),
            count(d.sheets?.length || 0, 'worksheet'),
            count(d.slices?.length || 0, 'export area'),
          ].join(' · ')
          f('Points').textContent =
            opts.labels === 'none'
              ? ''
              : 'Labels at print size · ' +
                ((((opts.size * opts.printWidth) / w) * 72) / 25.4).toFixed(1) +
                ' pt'
          result = computed
          size()
          message()
          cmd('apply').disabled = false
        } catch (e) {
          message(e.message)
        }
      })
    }
    function reorder(index, dest) {
      if (index === dest || !inputs[index] || !inputs[dest]) return
      inputs.splice(dest, 0, inputs.splice(index, 1)[0])
      drawList()
      selected(dest)
      refresh()
    }
    function pageSize() {
      const dims = {
        double: [1800, 1200, 180],
        single: [890, 1260, 89],
        slide: [1920, 1080, 254],
        square: [1600, 1600, 160],
      }[f('Page').value]
      if (dims) [f('Width').value, f('Height').value, f('PrintWidth').value] = dims
    }
    function pattern(k) {
      f('Manual').checked = false
      slotMode()
      let columns =
        k === 'stack'
          ? 1
          : k === 'strip'
            ? Math.min(8, Math.max(1, inputs.length))
            : Math.max(2, Math.min(8, Math.ceil(Math.sqrt(inputs.length))))
      if (['wide', 'tall'].includes(k)) columns = 2
      f('Columns').value = columns
      inputs.forEach((v, i) => {
        v.spanX = i === 0 && k === 'wide' ? 2 : 1
        v.spanY = i === 0 && k === 'tall' ? 2 : 1
      })
      drawList()
      selected(current)
      refresh()
    }
    function panelFrom(src, target) {
      const params = target === '@selection' ? { ids: src.selection } : { board: target }
      const selected = src.doc.things.find((o) => params.ids?.length === 1 && o.id === params.ids[0])
      const board = src.doc.artboards?.find((b) => b.id === params.board)
      const name = (selected?.layerName || selected?.chart?.title || board?.name || src.doc.name).slice(
        0,
        80,
      )
      const orig = { ...params, name, src }
      return { ...P.capture(engine, src.doc, { ...params, name, includeData: f('Data').checked }), orig }
    }
    async function add(replace, src = source, target = f('Board').value) {
      if (!src || !target || (!replace && inputs.length >= 36)) return
      try {
        const p = panelFrom(src, target)
        if (replace) {
          const old = inputs[current]
          inputs[current] = { ...old, artwork: p.artwork, name: p.name, orig: p.orig }
        } else {
          if (manual()) p.slot = starter(inputs.length)
          inputs.push(p)
          if (inputs.length === 2 && val('Columns') === 1 && !root.dataset.custom) f('Columns').value = 2
        }
        drawList()
        selected(replace ? current : inputs.length - 1)
        refresh()
        await loadDoc(p.artwork)
        refresh()
      } catch (e) {
        message(e.message)
      }
    }
    async function choose(index) {
      const t = ++token
      source = null
      sourceLoading = true
      f('Board').replaceChildren()
      cmd('replace').disabled = cmd('add').disabled = true
      f('SourceNote').textContent = 'Loading…'
      try {
        const src = inputs.find((p) => p.orig?.src?.choice === index)?.orig.src || {
          ...(await sources[index].fn()),
          choice: index,
        }
        if (t !== token || !root.open) return
        const options = f('Board')
        if (src.selection?.length)
          options.add(new Option('Selection · ' + src.selection.length + ' layers', '@selection'))
        for (const b of Artboards.list(src.doc)) {
          if (!b.count) continue
          options.add(
            new Option(
              (src.doc.artboards?.length ? b.name : 'All artwork') + ' · ' + b.count + ' layers',
              b.id,
            ),
          )
        }
        if (!options.length) throw Error('This figure has no artwork yet.')
        if (
          !src.selection?.length &&
          Array.from(options.options).some((o) => o.value === Artboards.active(src.doc))
        )
          options.value = Artboards.active(src.doc)
        source = src
        f('SourceNote').textContent = src.note || ''
        cmd('add').disabled = false
        cmd('replace').disabled = !inputs.length
      } catch (e) {
        if (token === t) f('SourceNote').textContent = e.message
      } finally {
        if (token === t) sourceLoading = false
      }
    }
    async function discover() {
      const shown = new Set()
      const addRecord = (r) => {
        if (!r.count || r.trashedAt || shown.has(r.id)) return
        shown.add(r.id)
        addSource(f('Source'), r.name, isDraft(r) ? 'Local drafts' : 'Saved projects', async () => ({
          doc: await getFigure(r),
        }))
      }
      const tabs = FigureTabs.figures().sort((a, b) => Number(b.key === start) - Number(a.key === start))
      for (const row of tabs) {
        shown.add(row.key)
        if (Artboards.items(row.doc).length) addSource(f('Source'), row.doc.name, 'Open figures', () => row)
      }
      if (sources.length) {
        await choose(0)
        if (root.open && source && source.doc === base && !inputs.length) await add(false)
      }
      try {
        ;(await draftRead()).sort((a, b) => b.created - a.created).forEach(addRecord)
      } catch {}
      try {
        let cursor
        do {
          const page = await requestProject('?' + new URLSearchParams(cursor ? { cursor } : {}))
          if (!root.open) return
          page.figures.forEach(addRecord)
          cursor = page.cursor
        } while (cursor && sources.length < 2000)
      } catch {}
      if (!root.open) return
      if (!sources.length) f('SourceNote').textContent = 'Open a project, SVG or image to add artwork.'
      else if (!source && !sourceLoading) await choose(+f('Source').value)
    }
    function commit() {
      if (!result || !root.open) return
      if (doc !== base || activeDraft !== start)
        return message('The active figure changed. Reopen this layout.')
      root.close()
      if (!editing) return replaceDoc(result.doc)
      change(() => {
        doc = result.doc
        sel = []
      })
    }
    function readFiles(files) {
      let index
      for (const file of files) {
        if (!formats.includes(file.name.split('.').at(-1).toLowerCase())) continue
        const added = sources.length
        addSource(f('Source'), file.name, 'Opened files', () => fromFile(file))
        index ??= added
      }
      if (index !== undefined) {
        f('Source').value = String(index)
        choose(index)
      } else f('SourceNote').textContent = 'Use a Cellfolio file, SVG, PSD, ORA or supported image.'
    }
    f('File').onchange = (e) => {
      readFiles(e.target.files)
      e.target.value = ''
    }
    root.ondragover = (e) => {
      if (!e.dataTransfer.types.includes('Files') || editing) return
      e.preventDefault()
      e.stopPropagation()
    }
    root.ondrop = (e) => {
      if (editing || !e.dataTransfer.files.length) return
      e.preventDefault()
      e.stopPropagation()
      readFiles(e.dataTransfer.files)
    }
    f('List').ondragstart = (e) => {
      const from = e.target.closest('[data-panel]')
      if (!from) return
      dragIndex = +from.dataset.panel
      e.dataTransfer.effectAllowed = 'move'
      e.dataTransfer.setData('application/x-cellfolio-panel', String(dragIndex))
    }
    f('List').ondragover = (e) => {
      if (dragIndex != null) {
        e.preventDefault()
        e.stopPropagation()
      }
    }
    f('List').ondragend = () => {
      dragIndex = null
    }
    f('List').ondrop = (e) => {
      if (dragIndex == null) return
      e.preventDefault()
      e.stopPropagation()
      const target = e.target.closest('[data-panel]')
      if (target) reorder(dragIndex, +target.dataset.panel)
      dragIndex = null
    }
    root.onclick = (e) => {
      const row = e.target.closest('[data-panel]')
      if (row) return selected(+row.dataset.panel)
      const k = e.target.closest('[data-ap]')?.dataset.ap
      if (!k) return
      if (['grid', 'wide', 'tall', 'stack', 'strip'].includes(k)) {
        root.dataset.custom = 'yes'
        return pattern(k)
      }
      if (['close', 'cancel'].includes(k)) return root.close()
      if (k === 'file') return f('File').click()
      if (k === 'presets') {
        root.close()
        return acts.figurePresets()
      }
      if (k === 'fresh') {
        root.close()
        return open(true)
      }
      if (k === 'add' || k === 'replace') return add(k === 'replace')
      if (k === 'up' || k === 'down') return reorder(current, current + (k === 'up' ? -1 : 1))
      if (k === 'remove') {
        inputs.splice(current, 1)
        drawList()
        selected(current)
        refresh()
        return
      }
      if (k === 'apply') return commit()
      if (['zoomIn', 'zoomOut', 'fit'].includes(k)) {
        level = k === 'fit' ? 1 : Math.min(5, Math.max(0.5, level * (k === 'zoomIn' ? 1.25 : 0.8)))
        size()
      }
    }
    root.oninput = (e) => {
      const key = e.target.id.slice(2)
      if (key === 'Source') return choose(+f('Source').value)
      if (key === 'Board' || key === 'File') return
      if (key === 'Manual') {
        slotMode()
        drawList()
      }
      if (key === 'Page') pageSize()
      if (['Width', 'Height', 'PrintWidth'].includes(key)) f('Page').value = 'custom'
      if (key === 'Columns') root.dataset.custom = 'yes'
      if (key === 'Data') {
        f('Share').disabled = !f('Data').checked
        try {
          const copies = inputs.map((p) => panelFrom(p.orig.src, p.orig.ids ? '@selection' : p.orig.board))
          copies.forEach((a, i) => (inputs[i].artwork = a.artwork))
        } catch (e) {
          f('Data').checked = !f('Data').checked
          return message(e.message)
        }
      }
      if (f('One').contains(e.target)) {
        const p = inputs[current]
        if (!p) return
        Object.assign(p, {
          name: f('Caption').value,
          label: f('Label').value,
          scale: val('Scale') / 100,
          spanX: val('SpanX'),
          spanY: val('SpanY'),
          align: f('Align').value,
        })
        if (key.startsWith('Slot') && manual()) {
          const prop = key.slice(-1).toLowerCase()
          p.slot = { ...p.slot, [prop]: val(key) / 100 }
        }
        if (key === 'Caption') f('Titles').checked = true
        drawList()
      }
      refresh()
    }
    const observer = new ResizeObserver(size)
    root.onclose = () => {
      token++
      cancelAnimationFrame(frame)
      observer.disconnect()
      root.remove()
    }
    const initial = layout?.settings || P.settings({ columns: 1 })
    for (const k of optionKeys) {
      const el = control(k)
      if (el.type === 'checkbox') el.checked = initial[k]
      else el.value = initial[k]
    }
    f('Name').value = editing ? base.name : 'Assembled figure'
    if (!editing) {
      f('Data').checked = true
      f('Share').checked = true
      cmd('add').disabled = cmd('replace').disabled = true
    }
    if (editing) {
      f('Page').value = 'custom'
      f('Width').value = base.w
      f('Height').value = base.h
      f('PrintWidth').value = base.printWidth ?? 180
    } else pageSize()
    f('Paper').hidden = true
    slotMode()
    drawList()
    root.showModal()
    selected(0)
    observer.observe(f('View'))
    lucide.createIcons({ root })
    refresh()
    if (!editing) discover()
  }
  return { open, fromFile }
})()
acts.figureStudio = () => PanelStudio.open()
