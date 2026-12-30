// Artboard edits are staged in a private copy. Apply commits a single undo step.
function boardNavigation() {
  const nav = $('#boardNav')
  const pages = Artboards.list(doc),
    i = pages.findIndex((p) => p.active)
  const jump = (n, dir) =>
    '<button data-a="board' +
    dir +
    '" title="' +
    (n < 0 ? 'Previous' : 'Next') +
    ' artboard"' +
    (pages[i + n] ? '' : ' disabled') +
    '>' +
    ico(n < 0 ? 'chevron-left' : 'chevron-right') +
    '</button>'
  const markup =
    (pages.length > 1 ? jump(-1, 'Prev') : '') +
    btn(
      'artboards',
      'panels-top-left',
      '<span class="clip">' +
        (pages.length > 1 || doc.artboards ? esc(pages[i].name) : 'Artboards') +
        '</span>' +
        (pages.length > 1 ? '<small>' + (i + 1) + ' / ' + pages.length + '</small>' : ''),
      'Manage artboards and export slices',
    ) +
    (pages.length > 1 ? jump(1, 'Next') : '') +
    sep +
    btn('addBoard', 'plus', '', 'New artboard')
  if (nav.source !== markup) {
    nav.innerHTML = markup
    nav.source = markup
  }
}
function applyBoard(next, selection = [], track = true) {
  if (track) snapshot()
  doc = next
  sel = selection
  mode = 'select'
  toolbar()
  fit()
  finish()
  if (panel === 'layers' || panel === 'arrange') panelUI()
  loadDoc(doc)
    .then(canvas)
    .catch(() => toast('Some artwork could not load. Reload to retry.'))
}
function boardJump(n) {
  const pages = Artboards.list(doc)
  const next = pages[pages.findIndex((p) => p.active) + n]
  if (next) applyBoard(Artboards.choose(doc, next.id), [], false)
}
acts.boardNext = () => boardJump(1)
acts.boardPrev = () => boardJump(-1)
acts.addBoard = () => boardManager('new')
acts.artboards = () => boardManager()
acts.pages = () => boardManager('size')
function boardManager(start) {
  const B = Artboards
  const picker = document.createElement('dialog')
  picker.id = 'boards'
  picker.setAttribute('aria-labelledby', 'boardTitle')
  document.body.appendChild(picker)
  let d = doc,
    dirty = false,
    board = B.active(d),
    sliceId = '',
    sortId = '',
    ask = false
  const selections = new Map([[board, sel.slice()]])
  const selected = () => selections.get(board) || []
  const find = (s) => picker.querySelector(s)
  const active = () => B.list(d).find((p) => p.id === board)
  const cut = () => active().slices?.find((s) => s.id === sliceId)
  const cmd = (key, icon, label = '', title = '', cls = '', disabled = false) =>
    '<button type="button" class="' +
    cls +
    '" data-board="' +
    key +
    '" title="' +
    esc(title || label) +
    '" aria-label="' +
    esc(title || label) +
    '"' +
    (disabled ? ' disabled' : '') +
    '>' +
    (icon ? ico(icon) : '') +
    (label ? '<span>' + esc(label) + '</span>' : '') +
    '</button>'
  const input = (key, title, value, type = 'number', attrs = '') =>
    '<label>' +
    title +
    '<input data-field="' +
    key +
    '" type="' +
    type +
    '" value="' +
    esc(value ?? '') +
    '" ' +
    attrs +
    '></label>'
  picker.innerHTML =
    '<div class="bdHead"><strong id="boardTitle">' +
    ico('panels-top-left') +
    ' Artboards</strong><small id="bdTotal"></small><div class="spacer"></div>' +
    cmd('close', 'x', '', 'Close') +
    '</div>' +
    '<div class="bdBody"><section class="bdSide"><div id="bdList"></div><div class="bdActions">' +
    cmd('new', 'plus', 'Add artboard', '', 'border') +
    '</div></section>' +
    '<section class="bdCanvas"><div class="bdTop" id="bdTop"></div><div class="bdView"><div id="bdStage"><div id="bdPage"></div><div id="bdOverlay"></div></div></div><div class="bdHint"></div></section>' +
    '<section class="bdSide bdProps"></section></div>' +
    '<div class="bdFoot"><span id="bdNote" role="status"></span><div class="spacer"></div>' +
    cmd('close', '', 'Cancel', '', 'border') +
    cmd('accept', 'check', 'Done', '', 'primary') +
    '</div>'
  picker.addEventListener(
    'close',
    () => {
      resize.disconnect()
      picker.remove()
    },
    { once: true },
  )
  const tell = (text = '', error = true) => {
    find('#bdNote').textContent = text
    find('#bdNote').classList.toggle('bdError', error)
  }
  function apply(action, options = {}, ids = selected(), op = 'artboard') {
    try {
      const before = board
      const result = engine.author.edit(d, [{ op, options: { action, ...options }, ids }])
      d = result.doc
      board = B.active(d)
      if (!['switch'].includes(action)) dirty = true
      if (before !== board) sliceId = ''
      if (action === 'moveSelection' || action === 'copySelection') {
        selections.set(board, result.selection)
        if (action === 'moveSelection') selections.delete(before)
      }
      if (action === 'delete' && op === 'artboard') selections.delete(before)
      if (action === 'add' && op === 'slice') sliceId = d.slices.at(-1).id
      ask = false
      tell()
      return true
    } catch (e) {
      tell(e.message.replace(/^Command \d+ · \w+ · /, ''))
      return false
    }
  }
  const changeBoard = (action, args) => apply(action, args) && render()
  const slice = (action, args) => apply(action, args, selected(), 'slice') && render()
  const drawPreview = async (el, figure) => {
    try {
      const page = B.page(figure)
      await loadDoc(page)
      if (el.isConnected && el.figure === figure) el.innerHTML = miniSvg(page)
    } catch {
      if (el.isConnected && el.figure === figure) el.textContent = 'Preview unavailable'
    }
  }
  function renderList() {
    const pages = B.list(d),
      list = find('#bdList')
    const scroll = list.scrollTop
    list.innerHTML = pages
      .map(
        (p, i) =>
          '<button class="bdItem' +
          (p.active ? ' chosen' : '') +
          '" data-board="open" data-ref="' +
          p.id +
          '" draggable="true" aria-pressed="' +
          p.active +
          '">' +
          '<span class="bdThumb"></span><span class="clip">' +
          esc(p.name) +
          '<small>' +
          (i + 1) +
          ' · ' +
          p.width +
          ' × ' +
          p.height +
          '</small></span></button>',
      )
      .join('')
    list.querySelectorAll('.bdItem').forEach((el) => {
      const thumb = el.querySelector('.bdThumb')
      thumb.figure = B.choose(d, el.dataset.ref)
      drawPreview(thumb, thumb.figure)
    })
    list.scrollTop = scroll
    list.querySelector('.chosen').scrollIntoView({ block: 'nearest' })
    find('#bdTotal').textContent =
      pages.length +
      ' ' +
      (pages.length === 1 ? 'artboard' : 'artboards') +
      ' · ' +
      B.items(d).length +
      ' layers'
    find('#bdTotal').title = 'Worksheets and linked results are shared by all artboards.'
    const index = pages.findIndex((p) => p.active)
    find('#bdTop').innerHTML =
      cmd('up', 'arrow-up', '', 'Move earlier', '', index === 0) +
      cmd('down', 'arrow-down', '', 'Move later', '', index === pages.length - 1) +
      '<span class="sep"></span>' +
      cmd('duplicate', 'copy-plus', 'Duplicate') +
      cmd('delete', 'trash-2', '', 'Delete artboard', '', pages.length === 1) +
      '<div class="spacer"></div>' +
      cmd('draw', 'scan', 'Draw slice', '', 'border' + (sliceId === 'draw' ? ' active' : ''))
  }
  const trim = (v) => Math.round(v * 100) / 100
  const numberPair = (a, b) => '<div class="bdPair">' + a + b + '</div>'
  function properties() {
    const p = active(),
      pages = B.list(d),
      s = cut()
    let content = ''
    if (ask) {
      content =
        '<h3>Delete this artboard?</h3><p>This removes ' +
        esc(p.name) +
        ' and ' +
        p.count +
        ' layers. Shared worksheets stay in this project.</p>' +
        cmd('remove', 'trash-2', 'Delete artboard', '', 'bdDanger') +
        cmd('keep', '', 'Keep artboard', '', 'border')
    } else if (s) {
      content =
        cmd('back', 'chevron-left', 'Artboard settings') +
        '<h3>Export slice</h3>' +
        input('sliceName', 'Name', s.name, 'text', 'maxlength="100"') +
        numberPair(input('x', 'Left', trim(s.x)), input('y', 'Top', trim(s.y))) +
        numberPair(input('w', 'Width', trim(s.w)), input('h', 'Height', trim(s.h))) +
        '<p>Drag a corner to resize, or drag inside to reposition the export area.</p>' +
        cmd('cutObjects', 'scan', 'Fit to selection', '', 'border', !selected().length) +
        cmd('deleteSlice', 'trash-2', 'Remove slice', '', 'bdDanger')
    } else {
      const sizes = [
        ['', 'Custom dimensions'],
        ['1200x790', 'Landscape'],
        ['900x900', 'Square'],
        ['1920x1080', 'Slide · 16∶9'],
        ['1600x1200', 'Slide · 4∶3'],
        ['1587x2245', 'A4 · portrait'],
        ['2245x1587', 'A4 · landscape'],
        ['1020x860', 'Single column · 89 mm'],
        ['1960x1340', 'Double column · 183 mm'],
      ]
      content =
        input('name', 'Artboard name', p.name, 'text', 'maxlength="100"') +
        '<label>Preset<select data-field="preset">' +
        sizes.map(([v, t]) => '<option value="' + v + '">' + t + '</option>').join('') +
        '</select></label>' +
        numberPair(
          input('width', 'Width · px', p.width, 'number', 'min="200" max="5000"'),
          input('height', 'Height · px', p.height, 'number', 'min="200" max="5000"'),
        ) +
        '<div class="bdLine">' +
        cmd('swap', 'arrow-left-right', 'Swap sides') +
        '<div class="spacer"></div><label class="bdInline"><input type="checkbox" id="bdFit"' +
        (picker.fit ? ' checked' : '') +
        '> Fit artwork</label></div>' +
        (d.things.some((o) => o.pins)
          ? '<label class="bdInline"><input type="checkbox" id="bdPins" ' +
            (picker.honor ? 'checked' : '') +
            '> Honor layout constraints</label>'
          : '') +
        numberPair(
          input(
            'printWidth',
            'Print · mm',
            p.printWidth,
            'number',
            'min="1" max="2500" placeholder="' + trim((p.width * 25.4) / 96) + '"',
          ),
          input('bleed', 'Bleed · px', p.bleed || 0, 'number', 'min="0" max="500"'),
        ) +
        '<div class="bdLine"><label class="bdInline"><input data-field="paper" type="color" value="' +
        esc(p.paper || '#ffffff') +
        '"> Paper</label><div class="spacer"></div>' +
        cmd('paper', '', 'Reset') +
        '</div>'
      if (selected().length && pages.length > 1)
        content +=
          '<h3>Send selection to</h3><select id="bdDestination" aria-label="Destination artboard">' +
          pages
            .filter((x) => x.id !== board)
            .map((x) => '<option value="' + x.id + '">' + esc(x.name) + '</option>')
            .join('') +
          '</select><div class="bdLine">' +
          cmd('moveSelection', 'move', 'Move', '', 'border') +
          cmd('copySelection', 'copy', 'Copy', '', 'border') +
          '</div>'
    }
    if (!ask)
      content +=
        '<div class="bdLine"><h3>Export slices</h3><div class="spacer"></div>' +
        cmd('addSlice', 'plus', '', 'Add export slice') +
        '</div>' +
        (p.slices || [])
          .map(
            (r) =>
              '<button class="bdSlice' +
              (sliceId === r.id ? ' active' : '') +
              '" data-board="cut" data-ref="' +
              r.id +
              '">' +
              ico('scan') +
              '<span class="clip">' +
              esc(r.name) +
              '</span></button>',
          )
          .join('') +
        (!p.slices?.length
          ? '<p>Save parts of an artboard as separate images. Draw on the preview to begin.</p>'
          : '') +
        (selected().length && !s ? cmd('fromSelection', 'scan', 'From selection', '', 'border') : '')
    const right = find('.bdProps'),
      scroll = right.scrollTop
    right.innerHTML = content
    right.scrollTop = scroll
  }
  function overlay(extra) {
    const cuts = active().slices || []
    const shape = (s) =>
      '<div class="bdRegion' +
      (s.id === sliceId || s === extra ? ' chosen' : '') +
      '" style="left:' +
      (100 * s.x) / d.w +
      '%;top:' +
      (100 * s.y) / d.h +
      '%;width:' +
      (100 * s.w) / d.w +
      '%;height:' +
      (100 * s.h) / d.h +
      '%" data-cut="' +
      esc(s.id) +
      '"><span>' +
      esc(s.name) +
      '</span>' +
      (s.id === sliceId
        ? ['nw', 'ne', 'se', 'sw'].map((dir) => '<i data-resize="' + dir + '"></i>').join('')
        : '') +
      '</div>'
    find('#bdOverlay').innerHTML =
      cuts
        .filter((s) => s.id !== sliceId)
        .map(shape)
        .join('') + (extra || cut() ? shape(extra || cut()) : '')
    find('#bdOverlay').classList.toggle('drawing', sliceId === 'draw')
  }
  function size() {
    const wrap = find('.bdView'),
      stage = find('#bdStage')
    const factor = Math.min((wrap.clientWidth - 48) / d.w, (wrap.clientHeight - 58) / d.h)
    stage.style.width = d.w * factor + 'px'
    stage.style.height = d.h * factor + 'px'
  }
  const resize = new ResizeObserver(size)
  resize.observe(find('.bdView'))
  function render() {
    renderList()
    properties()
    const preview = find('#bdPage')
    preview.figure = d
    drawPreview(preview, d)
    size()
    overlay()
    find('.bdHint').textContent =
      sliceId === 'draw'
        ? 'Drag across the artwork to define a slice.'
        : active().name + '  ·  ' + Number(d.w.toFixed(2)) + ' × ' + Number(d.h.toFixed(2)) + ' px'
    icons()
  }
  function dimensions(width, height, other = {}) {
    return changeBoard('setup', {
      width,
      height,
      ...other,
      scale: !!picker.fit,
      center: !!picker.fit,
      constraints: !!picker.honor,
    })
  }
  picker.onchange = (e) => {
    const f = e.target,
      key = f.dataset.field
    if (f.id === 'bdPins') {
      picker.honor = f.checked
      return
    }
    if (f.id === 'bdFit') {
      picker.fit = f.checked
      return
    }
    if (!key) return
    let value = f.type === 'number' ? f.valueAsNumber : f.value
    if (key === 'preset') {
      if (!value) return
      const [w, h] = value.split('x').map(Number)
      return dimensions(
        w,
        h,
        w === 1020
          ? { printWidth: 89 }
          : w === 1960
            ? { printWidth: 183 }
            : w === 1587
              ? { printWidth: 210 }
              : w === 2245
                ? { printWidth: 297 }
                : {},
      )
    }
    if (['width', 'height'].includes(key))
      return dimensions(key === 'width' ? value : d.w, key === 'height' ? value : d.h)
    if (key === 'sliceName' || ['x', 'y', 'w', 'h'].includes(key))
      return slice('set', { id: sliceId, [key === 'sliceName' ? 'name' : key]: value })
    if (key === 'printWidth' && !f.value) value = null
    if (apply('setup', { [key]: value })) {
      if (key === 'name') {
        find('.bdItem.chosen .clip').firstChild.nodeValue = active().name
        find('.bdHint').textContent = active().name + '  ·  ' + Number(d.w.toFixed(2)) + ' × ' + Number(d.h.toFixed(2)) + ' px'
      }
      if (key === 'paper') {
        const el = find('#bdPage'),
          thumb = find('.bdItem.chosen .bdThumb')
        for (const target of [el, thumb]) {
          target.figure = d
          drawPreview(target, d)
        }
      }
    }
  }
  picker.onclick = (e) => {
    const el = e.target.closest('[data-board]')
    if (!el) return
    const action = el.dataset.board
    if (action === 'close') return picker.close()
    if (action === 'accept') {
      if (find('#bdNote').textContent && find('#bdNote').classList.contains('bdError')) return
      picker.close()
      if (dirty || board !== B.active(doc)) applyBoard(d, selected(), dirty)
      return
    }
    if (action === 'open') {
      if (el.dataset.ref === board) {
        sliceId = ''
        ask = false
        render()
        return
      }
      return changeBoard('switch', { board: el.dataset.ref })
    }
    if (action === 'new' || action === 'duplicate') {
      changeBoard(action)
      find('[data-field=name]')?.select()
      return
    }
    if (action === 'up' || action === 'down')
      return changeBoard('reorder', {
        index: B.list(d).findIndex((p) => p.active) + (action === 'up' ? -1 : 1),
      })
    if (action === 'delete' || action === 'keep') {
      ask = action === 'delete'
      properties()
      icons()
      return
    }
    if (action === 'remove') return changeBoard('delete')
    if (action === 'swap') return dimensions(d.h, d.w)
    if (action === 'paper') return changeBoard('setup', { paper: null })
    if (action === 'moveSelection' || action === 'copySelection')
      return changeBoard(action, { board: find('#bdDestination').value, center: true })
    if (action === 'addSlice') return slice('add', { x: d.w / 4, y: d.h / 4, w: d.w / 2, h: d.h / 2 })
    if (action === 'fromSelection') return slice('add', { selection: true, padding: 12 })
    if (action === 'cutObjects') return slice('set', { id: sliceId, selection: true, padding: 12 })
    if (action === 'deleteSlice') {
      if (apply('delete', { id: sliceId }, [], 'slice')) {
        sliceId = ''
        render()
      }
      return
    }
    if (action === 'cut' || action === 'back' || action === 'draw') {
      sliceId = action === 'draw' && sliceId !== 'draw' ? 'draw' : el.dataset.ref || ''
      ask = false
      render()
      if (action === 'cut') find('[data-field=sliceName]')?.select()
    }
  }
  picker.onkeydown = (e) => {
    e.stopPropagation()
    if (e.key === 'Enter' && e.target.matches('input:not([type=color])')) {
      e.preventDefault()
      e.target.blur()
    }
    if (e.key === 'Escape' && (ask || sliceId)) {
      e.preventDefault()
      ask = false
      sliceId = ''
      render()
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      document.activeElement?.blur()
      find('[data-board=accept]').click()
    }
  }
  picker.ondragstart = (e) => {
    sortId = e.target.closest('.bdItem')?.dataset.ref || ''
    if (sortId) e.dataTransfer.setData('text/plain', sortId)
  }
  picker.ondragover = (e) => {
    if (sortId && e.target.closest('.bdItem')) {
      e.preventDefault()
      e.dataTransfer.dropEffect = 'move'
    }
  }
  picker.ondrop = (e) => {
    e.preventDefault()
    const target = e.target.closest('.bdItem')?.dataset.ref
    if (target && sortId && target !== sortId)
      changeBoard('reorder', { board: sortId, index: B.list(d).findIndex((p) => p.id === target) })
    sortId = ''
  }
  picker.ondragend = () => (sortId = '')
  const layer = find('#bdOverlay')
  layer.onpointerdown = (e) => {
    if (e.button !== 0) return
    const r = layer.getBoundingClientRect()
    const clip = (x, l, h) => Math.max(l, Math.min(x, h))
    const pt = (e) => [
      clip(Math.round(((e.clientX - r.left) * d.w) / r.width), 0, d.w),
      clip(Math.round(((e.clientY - r.top) * d.h) / r.height), 0, d.h),
    ]
    const [x0, y0] = pt(e),
      dir = e.target.dataset.resize
    const original =
      sliceId === 'draw'
        ? null
        : d.slices?.find((s) => s.id === e.target.closest('[data-cut]')?.dataset.cut)
    if (original) sliceId = original.id
    else sliceId = 'draw'
    let preview
    layer.setPointerCapture(e.pointerId)
    layer.onpointermove = (event) => {
      const [x, y] = pt(event)
      if (!original)
        preview = {
          x: Math.min(x0, x),
          y: Math.min(y0, y),
          w: Math.abs(x - x0),
          h: Math.abs(y - y0),
          name: 'New slice',
        }
      else if (dir) {
        const l = dir.includes('w') ? Math.min(x, original.x + original.w - 1) : original.x,
          t = dir.includes('n') ? Math.min(y, original.y + original.h - 1) : original.y
        preview = {
          ...original,
          x: l,
          y: t,
          w: dir.includes('e') ? Math.max(1, x - l) : original.x + original.w - l,
          h: dir.includes('s') ? Math.max(1, y - t) : original.y + original.h - t,
        }
      } else
        preview = {
          ...original,
          x: clip(original.x + x - x0, 0, d.w - original.w),
          y: clip(original.y + y - y0, 0, d.h - original.h),
        }
      overlay(preview)
    }
    layer.onpointerup = (event) => {
      layer.onpointermove = layer.onpointerup = layer.onpointercancel = null
      if (preview && preview.w >= 1 && preview.h >= 1) {
        if (!original) delete preview.name
        return slice(original ? 'set' : 'add', preview)
      }
      if (!original) sliceId = ''
      ask = false
      render()
    }
    layer.onpointercancel = () => {
      layer.onpointermove = layer.onpointerup = layer.onpointercancel = null
      render()
    }
  }
  picker.fit = start === 'size' && !d.things.some((o) => o.pins)
  picker.honor = true
  if (start === 'new') apply('new')
  picker.showModal()
  render()
  if (start === 'new') find('[data-field=name]')?.select()
  if (start === 'size') find('[data-field=width]')?.select()
}
