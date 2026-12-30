// Review one page at a time. Only the final import changes the project.
async function importPdfFile(file, place = false) {
  if (!file) return
  if (file.size > 64 * 1024 ** 2) return toast('Use a PDF up to 64 MiB.')
  const base = doc,
    existing = home.hidden,
    session = new AbortController()
  const tool = (id, text, icon = '', title = '') =>
    '<button type="button" class="border" id="pdf-' +
    id +
    '"' +
    (title ? ' title="' + esc(title) + '" aria-label="' + esc(title) + '"' : '') +
    '>' +
    (icon ? ico(icon) : '') +
    text +
    '</button>'
  const row = (id, label, hint, icon) =>
    '<button type="button" data-pdf-kind="' +
    id +
    '" aria-pressed="false">' +
    ico(icon) +
    '<span><b>' +
    label +
    '</b><small>' +
    hint +
    '</small></span></button>'
  const check = (id, label) =>
    '<label class="pd-check"><input type="checkbox" checked id="pdf-' + id + '">' + label + '</label>'
  if (dialog.open) dialog.close()
  modal(
    'Import PDF',
    '<div class="pd-import">' +
      '<div class="pd-pages"><div class="pd-line"><b id="pdf-total">Pages</b><div class="pd-switch">' +
      tool('all', 'All') +
      tool('none', 'Clear') +
      '</div></div>' +
      '<input aria-label="Page numbers and ranges in import order" id="pdf-range" placeholder="1, 3–5" spellcheck="false">' +
      '<div id="pdf-list" role="group" aria-label="PDF pages"></div>' +
      '<div class="pd-line" id="pdf-nav">' +
      tool('prev', '', 'chevron-left', 'Previous pages') +
      '<span id="pdf-window"></span>' +
      tool('next', '', 'chevron-right', 'Next pages') +
      '</div></div>' +
      '<section class="pd-center"><div class="pd-line"><strong id="pdf-page">Reading file…</strong>' +
      '<div class="pd-switch">' +
      tool('original', 'Original') +
      tool('result', 'Result') +
      '</div></div>' +
      '<div class="pd-stage" id="pdf-stage"><div id="pdf-art" hidden><img alt="Page preview" draggable="false" id="pdf-image"><div id="pdf-bounds" hidden></div></div><div id="pdf-wait">Reading PDF…</div></div>' +
      '<div class="pd-line pd-count"><span id="pdf-count"></span><span id="pdf-dimensions"></span></div>' +
      '<div id="pdf-notes" aria-live="polite"></div></section>' +
      '<div class="pd-settings"><div id="pdf-attachment" hidden><span>Includes an editable project</span>' +
      tool('inspect', 'Review attachment', 'paperclip') +
      '</div><strong>Import as</strong><div id="pdf-kinds">' +
      row('image', 'One image', 'Keep the page appearance', 'image') +
      row('editable', 'Editable artwork', 'Separate paths and text', 'shapes') +
      row('labels', 'Editable text', 'Keep drawings as images', 'type') +
      row('vectors', 'Editable paths', 'Keep text as images', 'pen-tool') +
      '</div><div class="pd-controls">' +
      '<label>Images <select id="pdf-dpi" aria-label="Image resolution">' +
      [72, 96, 150, 180, 300, 450, 600]
        .map(
          (n) => '<option value="' + n + '"' + (n === 180 ? ' selected' : '') + '>' + n + ' dpi</option>',
        )
        .join('') +
      '</select></label>' +
      check('clear', 'Transparent paper') +
      check('join', 'Join adjacent text') +
      '</div><div class="pd-controls">' +
      '<strong>Page area</strong><div class="pd-switch pd-wide">' +
      tool('full', 'Full page') +
      tool('trim', 'Trim') +
      tool('crop', 'Crop', 'crop') +
      '</div>' +
      '<div class="pd-amounts" id="pdf-box" hidden>' +
      ['X', 'Y', 'W', 'H']
        .map(
          (a, i) =>
            '<label>' +
            a +
            '<input type="number" step="any" min="0" max="100" aria-label="' +
            ['Left', 'Top', 'Width', 'Height'][i] +
            ' (%)" data-pdf-measure="' +
            a.toLowerCase() +
            '">%</label>',
        )
        .join('') +
      '</div>' +
      '<span id="pdf-hint">Keep the full page size.</span></div></div></div>' +
      '<div class="pd-bottom"><select id="pdf-target" aria-label="Import destination"><option value="new">New figure</option>' +
      (existing
        ? '<option value="add">Add as artboards</option><option value="group">Place on this artboard</option>'
        : '') +
      '</select><span id="pdf-status" role="status"></span></div>',
    'Import page',
  )
  const root = dialog.querySelector('form'),
    submit = root.querySelector('button.primary')
  const field = (id) => root.querySelector('#pdf-' + id)
  const isLive = () => root.isConnected && dialog.open && !session.signal.aborted
  const hint = (value, error = false) => {
    field('status').textContent = value
    field('status').classList.toggle('pd-error', error)
  }
  const action = (id, fn) => (field(id).onclick = fn)
  const measures = Array.from(root.querySelectorAll('[data-pdf-measure]'))
  const buttons = Array.from(root.querySelectorAll('[data-pdf-kind]'))
  const request = (input, signal = session.signal) =>
    LabUI.request('pdf_document', { file: source, ...input }, signal)
  const blank = () => ({ x: 0, y: 0, w: 1, h: 1 })
  const blockSize = 24
  let source,
    count = 0,
    selected = [1],
    active = 1,
    start = 1,
    block,
    previews = new Map(),
    large,
    largeTask,
    timer,
    ticket = 0,
    running,
    cached,
    imgUrl,
    kind = 'image',
    area = 'full',
    box = blank(),
    view = 'result',
    reading = false,
    writing = false,
    changed = false,
    origin,
    drag
  const options = () => ({
    mode: kind,
    dpi: +field('dpi').value,
    transparent: field('clear').checked,
    joinText: field('join').checked,
    ...(area === 'trim' ? { trim: true } : area === 'crop' ? { crop: { ...box } } : {}),
  })
  const stateKey = () => JSON.stringify([active, options()])
  const ready = () => cached && cached.key === stateKey()
  if (existing && place) field('target').value = 'group'
  const chosen = (id, on) => field(id).setAttribute('aria-pressed', String(on))
  function update() {
    for (const el of root.querySelectorAll('.pd-import button,input,select'))
      el.disabled = writing || !count
    for (const btn of buttons) btn.setAttribute('aria-pressed', String(btn.dataset.pdfKind === kind))
    for (const id of ['original', 'result']) chosen(id, view === id)
    for (const id of ['full', 'trim', 'crop']) chosen(id, area === id)
    field('prev').disabled = writing || reading || start <= 1
    field('next').disabled = writing || reading || start + blockSize > count
    field('all').textContent = count > 64 ? 'This set' : 'All'
    field('join').closest('label').hidden = kind !== 'editable' && kind !== 'labels'
    field('nav').hidden = count <= blockSize
    field('box').hidden = area !== 'crop'
    field('hint').textContent =
      area === 'trim'
        ? 'Trim white edges on each page.'
        : area === 'crop'
          ? view === 'original'
            ? 'Drag on the original. The crop applies to all selected pages.'
            : 'Choose Original to adjust the crop by dragging.'
          : 'Keep the full page size.'
    const group = field('target').querySelector('[value="group"]')
    if (group) group.disabled = selected.length !== 1
    if (group?.disabled && field('target').value === 'group') field('target').value = 'add'
    submit.disabled =
      writing || !count || !selected.length || changed || (!ready() && selected.includes(active))
    submit.textContent = writing
      ? 'Importing…'
      : selected.length > 1
        ? 'Import ' + selected.length + ' pages'
        : 'Import page'
    field('page').textContent = count ? 'Page ' + active + ' of ' + count : 'Reading file…'
    field('stage').classList.toggle('pd-drag', area === 'crop' && view === 'original' && !writing)
    for (const el of root.querySelectorAll('[data-pdf-page]')) {
      const n = +el.dataset.pdfPage
      el.classList.toggle('pd-selected', selected.includes(n))
      el.classList.toggle('pd-focus', n === active)
      el.querySelector('input').checked = selected.includes(n)
      el.querySelector('button').setAttribute('aria-current', n === active ? 'page' : 'false')
    }
  }
  const setBusy = (text) => {
    field('wait').textContent = text
    field('wait').hidden = !text
    field('art').hidden = !!text
  }
  function fitPreview() {
    if (!origin || !isLive()) return
    const stage = field('stage'),
      art = field('art')
    const scale = Math.min((stage.clientWidth - 26) / origin.w, (stage.clientHeight - 26) / origin.h)
    art.style.width = Math.max(1, origin.w * scale) + 'px'
    art.style.height = Math.max(1, origin.h * scale) + 'px'
  }
  const observer = new ResizeObserver(fitPreview)
  observer.observe(field('stage'))
  function release() {
    if (imgUrl) URL.revokeObjectURL(imgUrl)
    imgUrl = null
  }
  const close = () => {
    if (isLive()) return
    clearTimeout(timer)
    observer.disconnect()
    session.abort()
    running?.abort()
    largeTask?.abort()
    release()
    dialog.removeEventListener('close', close)
  }
  dialog.addEventListener('close', close)
  const status = () => {
    if (!ready() || changed || writing) return
    if (!selected.length) return hint('Select one or more pages.')
    if (!selected.includes(active)) return hint('Page ' + active + ' is outside your selection.')
    hint(
      selected.length === 1 ? 'Ready to import.' : selected.length + ' pages · Previewing page ' + active,
    )
  }
  function paintBox(sync = true) {
    const bounds = field('bounds')
    const b = area === 'trim' && ready() ? cached.page.crop : box
    bounds.hidden = area === 'full' || view !== 'original' || (area === 'trim' && !ready())
    if (!bounds.hidden)
      Object.assign(bounds.style, {
        left: b.x * 100 + '%',
        top: b.y * 100 + '%',
        width: b.w * 100 + '%',
        height: b.h * 100 + '%',
      })
    if (sync) for (const m of measures) m.value = +(100 * box[m.dataset.pdfMeasure]).toFixed(3)
  }
  function show() {
    const current = previews.get(active)
    let src
    if (view === 'result') {
      if (!ready()) return setBusy('Preparing preview…')
      const d = cached.project
      origin = { w: d.w, h: d.h }
      if (!imgUrl) imgUrl = URL.createObjectURL(new Blob([svgDoc(d)], { type: 'image/svg+xml' }))
      src = imgUrl
    } else {
      const meta = large?.number === active ? large : current
      if (!meta?.thumbnail) return setBusy('Opening page…')
      origin = { w: meta.width, h: meta.height }
      src = meta.thumbnail
    }
    field('image').src = src
    fitPreview()
    setBusy('')
    paintBox()
  }
  function describe() {
    const counts = cached.page.counts
    field('count').textContent =
      [
        ['path', 'path'],
        ['text', 'label'],
        ['image', 'image'],
        ['rect', 'background'],
      ]
        .flatMap(([k, name]) => (counts[k] ? [counts[k] + ' ' + name + (counts[k] !== 1 ? 's' : '')] : []))
        .join(' · ') || 'Blank page'
    const mm = (v) => +((v * 25.4) / 72).toFixed(1)
    field('dimensions').textContent =
      mm(cached.page.sourceWidth) + ' × ' + mm(cached.page.sourceHeight) + ' mm'
    field('notes').textContent =
      cached.notes.join(' ') ||
      (kind === 'image'
        ? 'One image per page. To edit labels or paths, choose another import mode.'
        : 'Check the converted artwork against the original before publishing.')
  }
  async function original() {
    if (view !== 'original' || active === large?.number || !count) return
    const number = active
    largeTask?.abort()
    const task = (largeTask = new AbortController())
    try {
      const result = await request({ inspect: true, pages: [number], thumbnail: 1152 }, task.signal)
      if (!isLive() || task.signal.aborted || number !== active) return
      large = result.pages[0]
      if (view === 'original') show()
    } catch (error) {
      if (isLive() && !task.signal.aborted && view === 'original') hint(error.message, true)
    }
  }
  function display(next) {
    view = next
    update()
    show()
    original()
  }
  function schedule(delay = 160) {
    if (!isLive() || !count || writing) return
    clearTimeout(timer)
    running?.abort()
    const stamp = ++ticket
    update()
    if (ready()) {
      show()
      describe()
      status()
      return
    }
    cached = null
    release()
    field('notes').textContent = ''
    field('count').textContent = ''
    field('dimensions').textContent = ''
    show()
    if (!changed) hint('Preparing page ' + active + '…')
    timer = setTimeout(async () => {
      if (!isLive() || stamp !== ticket) return
      const task = (running = new AbortController()),
        key = stateKey()
      try {
        const answer = await request({ ...options(), pages: [active] }, task.signal)
        if (!isLive() || stamp !== ticket || key !== stateKey()) return
        const packet = PdfDocuments.convert(answer, file.name)
        const project = engine.validate(packet.project)
        const { things, ...page } = answer.pages[0]
        cached = { project, page, key, notes: packet.notes.map((s) => s.replace(/^Page \d+ · /, '')) }
        update()
        show()
        describe()
        status()
      } catch (error) {
        if (!isLive() || stamp !== ticket) return
        if (view === 'result') setBusy('Preview unavailable')
        if (!changed) hint(error.message, true)
        field('notes').textContent = 'Try a different resolution, page area or import mode.'
      }
    }, delay)
  }
  const windowPages = (first) =>
    Array.from({ length: Math.min(count - first + 1, blockSize) }, (_, i) => i + first)
  async function loadWindow(first = 1) {
    const stamp = (block = Symbol())
    reading = true
    update()
    try {
      const data = await request({
        inspect: true,
        thumbnail: 196,
        ...(count ? { pages: windowPages(first) } : {}),
      })
      if (!isLive() || stamp !== block) return
      count = data.count
      start = first
      field('attachment').hidden = !data.embeddedProject
      previews = new Map(data.pages.map((page) => [page.number, page]))
      field('total').textContent = count + (count === 1 ? ' page' : ' pages')
      field('window').textContent = start + '–' + data.pages.at(-1).number
      field('list').innerHTML = data.pages
        .map(
          (p) =>
            '<div data-pdf-page="' +
            p.number +
            '"><input type="checkbox" value="' +
            p.number +
            '" aria-label="Include page ' +
            p.number +
            '">' +
            '<button type="button" aria-label="Preview page ' +
            p.number +
            '" title="' +
            esc(p.name) +
            '"><img draggable="false" alt="" src="' +
            p.thumbnail +
            '"><b>' +
            p.number +
            '</b></button></div>',
        )
        .join('')
      field('list').scrollTop = 0
      field('list')
        .querySelector('[data-pdf-page="' + active + '"]')
        ?.scrollIntoView({ block: 'nearest' })
      if (view === 'original') show()
    } catch (error) {
      if (!isLive() || stamp !== block) return
      if (!count) setBusy('Could not read the PDF')
      hint(error.message, true)
    } finally {
      if (isLive() && stamp === block) {
        reading = false
        update()
      }
    }
  }
  function focusPage(n) {
    if (n === active) return
    active = n
    if (!previews.has(n)) loadWindow(1 + blockSize * Math.floor((n - 1) / blockSize))
    else
      field('list')
        .querySelector('[data-pdf-page="' + active + '"]')
        ?.scrollIntoView({ block: 'nearest' })
    schedule()
    original()
  }
  function select(numbers, focus) {
    if (numbers.length > 64) {
      hint('Choose up to 64 pages.', true)
      update()
      return
    }
    selected = numbers
    changed = false
    field('range').value = SlideDocuments.label(numbers)
    if (focus && numbers.length) focusPage(numbers[0])
    update()
    status()
  }
  function parse() {
    if (!changed) return true
    try {
      const raw = field('range').value.trim()
      select(raw ? SlideDocuments.selection(raw, count) : [], true)
      return true
    } catch (error) {
      hint(error.message.replaceAll('slides', 'pages'), true)
      return false
    }
  }
  field('range').oninput = () => {
    changed = true
    update()
    hint('Enter pages in order, for example 3, 5–7.')
  }
  field('range').onchange = parse
  field('range').onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      parse()
    }
  }
  action('all', () =>
    select(count > 64 ? windowPages(start) : Array.from({ length: count }, (_, i) => i + 1), true),
  )
  action('none', () => select([]))
  action('prev', () => loadWindow(Math.max(1, start - blockSize)))
  action('next', () => loadWindow(start + blockSize))
  field('list').onchange = (e) => {
    const n = +e.target.value
    select(e.target.checked ? [...selected, n] : selected.filter((i) => i !== n))
    if (e.target.checked) focusPage(n)
    else if (active === n && selected.length) focusPage(selected[0])
  }
  field('list').onclick = (e) => {
    const card = e.target.closest('button')?.closest('[data-pdf-page]')
    if (!card) return
    const n = +card.dataset.pdfPage
    if (selected.length <= 1) select([n])
    focusPage(n)
    status()
  }
  for (const id of ['original', 'result']) action(id, () => display(id))
  for (const btn of buttons)
    btn.onclick = () => {
      kind = btn.dataset.pdfKind
      view = 'result'
      schedule()
    }
  for (const k of ['dpi', 'clear', 'join']) field(k).onchange = () => schedule()
  for (const k of ['full', 'trim', 'crop'])
    action(k, () => {
      area = k
      if (k === 'crop') display('original')
      else {
        box = blank()
        view = 'result'
      }
      schedule()
    })
  const within = (v, a, b) => Math.max(a, Math.min(v, b))
  for (const el of measures)
    el.onchange = () => {
      const k = el.dataset.pdfMeasure
      const val = el.valueAsNumber / 100
      if (Number.isFinite(val)) {
        if (k === 'x' || k === 'y') {
          box[k] = within(val, 0, 0.999)
          const size = k === 'x' ? 'w' : 'h'
          box[size] = Math.min(1 - box[k], box[size])
        } else box[k] = within(val, 0.001, 1 - box[k === 'w' ? 'x' : 'y'])
      }
      paintBox()
      schedule()
    }
  const art = field('art')
  const point = (e) => {
    const r = art.getBoundingClientRect()
    return {
      x: within((e.clientX - r.left) / r.width, 0, 1),
      y: within((e.clientY - r.top) / r.height, 0, 1),
    }
  }
  art.onpointerdown = (e) => {
    if (area !== 'crop' || view !== 'original' || writing || e.button !== 0 || drag) return
    e.preventDefault()
    const p = point(e)
    drag = {
      id: e.pointerId,
      p,
      b: box,
      move: e.target === field('bounds') && box.w * box.h < 0.999 && !e.shiftKey,
    }
    art.setPointerCapture(e.pointerId)
  }
  art.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return
    const { p, b, move } = drag,
      q = point(e)
    box = move
      ? { ...b, x: within(b.x + q.x - p.x, 0, 1 - b.w), y: within(b.y + q.y - p.y, 0, 1 - b.h) }
      : { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), w: Math.abs(p.x - q.x), h: Math.abs(p.y - q.y) }
    paintBox()
  }
  art.onlostpointercapture =
    art.onpointercancel =
    art.onpointerup =
      (e) => {
        if (drag?.id !== e.pointerId) return
        if (e.type === 'pointercancel' || box.w < 0.004 || box.h < 0.004) box = drag.b
        drag = null
        paintBox()
        schedule()
      }
  // A PDF and its attached source can be different. Show the actual validated
  // project, including its scope, before opening it as a new draft.
  action('inspect', () => inspectAttachedPdf(request, isLive, base, session.signal))
  root.onsubmit = async (e) => {
    e.preventDefault()
    if (!parse() || submit.disabled || writing || drag) return
    try {
      const target = field('target').value
      writing = true
      clearTimeout(timer)
      ticket++
      running?.abort()
      largeTask?.abort()
      update()
      hint('Importing ' + selected.length + (selected.length > 1 ? ' pages…' : ' page…'))
      let project
      if (ready() && selected.length === 1 && active === selected[0]) project = cached.project
      else {
        const data = await request({ pages: selected, ...options() })
        if (!isLive()) return
        project = PdfDocuments.convert(data, file.name).project
      }
      if (base !== doc) throw Error('The active figure changed. Reopen this PDF.')
      const result = PdfDocuments.place(engine, doc, project, { target })
      dialog.close()
      if (target === 'new') return await replaceDoc(result.doc)
      snapshot()
      doc = result.doc
      sel = result.selection
      mode = 'select'
      toolbar()
      panelUI()
      if (target === 'add') fit()
      finish()
    } catch (error) {
      if (isLive()) {
        writing = false
        update()
        hint(error.message, true)
      }
    }
  }
  try {
    field('page').title = file.name
    update()
    hint('Reading ' + file.name + '…')
    source = { name: file.name, bytes: await LabUI.fileBytes(file) }
    if (!isLive()) return
    await loadWindow()
    if (!isLive() || !count) return
    select([1])
    schedule(0)
  } catch (error) {
    if (isLive()) hint(error.message, true)
  }
}
acts.openPdf = () => pickVector('.pdf', importPdfFile)

async function inspectAttachedPdf(request, parentLive, base, parentSignal) {
  const panel = document.createElement('dialog')
  panel.id = 'attached-figure'
  panel.setAttribute('aria-labelledby', 'attached-title')
  panel.innerHTML =
    '<div class="pd-review"><section><div class="pd-line"><span>Attached project</span><select id="attached-page" aria-label="Preview artboard" hidden></select></div><div id="attached-preview">Reading project…</div></section>' +
    '<div class="pd-detail"><div class="pd-paper">' +
    ico('paperclip') +
    '</div><h2 id="attached-title">Editable project</h2><p id="attached-stats" role="status"></p><p>The attachment can differ from the visible PDF. Opening a copy brings in every artboard, including hidden layers, image sources, worksheets and comments.</p>' +
    '<p class="pd-alert">Only open a project if you trust the sender.</p></div></div><footer><button type="button" class="border" id="attached-back">Back to pages</button>' +
    '<button type="button" class="primary" id="attached-open" disabled>Open a copy</button></footer>'
  document.body.appendChild(panel)
  const ctl = new AbortController()
  const $a = (k) => panel.querySelector('#attached-' + k)
  const page = $a('page'),
    open = $a('open'),
    stats = $a('stats'),
    art = $a('preview')
  let pending = 0
  panel.onkeydown = (e) => e.stopPropagation()
  panel.onclose = () => {
    ctl.abort()
    panel.remove()
  }
  $a('back').onclick = () => panel.close()
  parentSignal.addEventListener('abort', () => panel.close(), { signal: ctl.signal, once: true })
  const alive = () => parentLive() && panel.open
  const error = (e) => {
    if (!alive()) return
    open.disabled = true
    art.textContent = 'Preview unavailable'
    stats.textContent = e.message || 'This attachment is unreadable. You can still import the PDF pages.'
  }
  icons()
  panel.showModal()
  try {
    const response = await request({ restoreProject: true }, ctl.signal)
    if (!alive()) return
    const project = PdfDocuments.restore(engine, response)
    const boards = Artboards.records(project),
      things = Artboards.items(project)
    const count = (n, label) => n + ' ' + label + (n === 1 ? '' : 's')
    $a('title').textContent = project.name
    stats.textContent = [
      count(boards.length, 'artboard'),
      count(things.length, 'layer'),
      count(things.filter((o) => o.hidden).length, 'hidden layer'),
      count(project.sheets?.length || 0, 'worksheet'),
    ].join(' · ')
    page.innerHTML = boards
      .map((b, i) => '<option value="' + esc(b.id) + '">' + (i + 1) + ' · ' + esc(b.name) + '</option>')
      .join('')
    page.value = Artboards.active(project)
    page.hidden = boards.length < 2
    open.onclick = async () => {
      if (!alive()) return
      if (doc !== base) return error(Error('Your figure changed. Reopen this PDF.'))
      panel.close()
      dialog.close()
      await replaceDoc(project)
    }
    const preview = async () => {
      const i = ++pending
      open.disabled = true
      art.textContent = 'Loading artwork…'
      try {
        const selected = Artboards.choose(project, page.value)
        await loadDoc(selected)
        if (!alive() || i !== pending) return
        art.innerHTML = miniSvg(selected)
        open.disabled = false
      } catch (e) {
        if (i === pending) error(e)
      }
    }
    page.onchange = preview
    await preview()
  } catch (e) {
    error(e)
  }
}
