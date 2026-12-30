// Load only after a local file has been chosen. Users review substitutions
// on each slide before opening a new figure or adding artboards to this one.
async function importSlideFile(file) {
  if (!file) return
  if (file.size > 64 * 1024 ** 2) return toast('Use a PowerPoint presentation up to 64 MiB.')
  const base = doc,
    existing = home.hidden,
    controller = new AbortController()
  let busy = false,
    source,
    meta,
    selection = [],
    active = 0,
    converted,
    project,
    cacheKey = '',
    changed = false
  if (dialog.open) dialog.close()
  modal(
    'Import PowerPoint',
    '<div class="deck-import"><div class="deck-source">' +
      '<div class="deck-top"><strong id="deck-name">' +
      esc(file.name) +
      '</strong><span id="deck-size"></span></div>' +
      '<label class="deck-range">Slides<input id="deck-range" spellcheck="false" disabled placeholder="1, 3–5"></label>' +
      '<div class="deck-row"><button type="button" class="border" id="deck-all">Select visible</button><button type="button" class="border" id="deck-none">Clear</button></div>' +
      '<div id="deck-list" role="group" aria-label="Slides to import"></div>' +
      '<label class="deck-check"><input id="deck-master" type="checkbox" checked>Include master and layout artwork</label></div>' +
      '<section><div class="deck-row"><strong id="deck-title">Preparing slides…</strong><span id="deck-index"></span></div>' +
      '<div id="deck-preview"></div><div class="deck-row" id="deck-buttons">' +
      '<button type="button" class="border" id="deck-prev" aria-label="Previous selected slide">' +
      ico('chevron-left') +
      '</button>' +
      '<button type="button" class="border" id="deck-next" aria-label="Next selected slide">' +
      ico('chevron-right') +
      '</button>' +
      '<span id="deck-count"></span><button type="button" class="border" id="deck-refresh">' +
      ico('refresh-cw') +
      'Preview</button></div>' +
      '<div class="deck-notes" id="deck-notes"></div></section></div>' +
      '<div class="deck-bottom"><select id="deck-target" aria-label="Import destination"><option value="new">New figure</option>' +
      (existing
        ? '<option value="add">Add as artboards</option><option value="group">Place as one group</option>'
        : '') +
      '</select><span id="deck-status" role="status"></span></div>',
    'Import slides',
  )
  const root = dialog.querySelector('form'),
    submit = root.querySelector('button.primary')
  const $d = (k) => root.querySelector('#deck-' + k)
  const alive = () => dialog.open && root.isConnected && !controller.signal.aborted
  const master = () => $d('master').checked
  const key = () => master() + '-' + selection.join('-')
  const ready = () => !!project && key() === cacheKey && !changed
  const message = (s, error = false) => {
    $d('status').textContent = s
    $d('status').classList.toggle('deck-error', error)
  }
  dialog.addEventListener('close', () => controller.abort(), { once: true })
  const renderButtons = () => {
    for (const el of root.querySelectorAll('input,select,.deck-import button')) el.disabled = busy || !meta
    const slot = $d('target').querySelector('[value="group"]')
    if (slot) slot.disabled = selection.length !== 1
    if (slot?.disabled && $d('target').value === 'group') $d('target').value = 'add'
    $d('refresh').disabled = busy || !selection.length || ready()
    $d('prev').disabled = $d('next').disabled = !ready() || busy || selection.length < 2
    submit.disabled = busy || !ready() || !selection.length
    submit.textContent =
      selection.length === 1 ? 'Import slide' : 'Import ' + (selection.length || '') + ' slides'
    for (const el of root.querySelectorAll('[data-deck-number]')) {
      const n = +el.dataset.deckNumber
      el.classList.toggle('chosen', ready() && selection[active] === n)
      el.querySelector('input').checked = selection.includes(n)
    }
  }
  function preview() {
    renderButtons()
    $d('index').textContent = ''
    $d('count').textContent = ''
    $d('notes').textContent = ''
    if (!ready()) {
      $d('title').textContent = selection.length + ' selected'
      $d('preview').textContent = selection.length
        ? 'Preview this selection before importing.'
        : 'Choose one or more slides.'
      $d('notes').textContent =
        'Each slide becomes a separate artboard. Text, shapes, tables and supported charts are editable. Images use embedded copies. External links, notes and animations stay in PowerPoint.'
      return
    }
    const slide = converted.slides[active]
    const page = Artboards.choose(project, slide.id)
    $d('index').textContent = active + 1 + ' of ' + selection.length
    $d('title').textContent = slide.number + ' · ' + slide.name
    $d('preview').innerHTML = miniSvg(page)
    $d('count').textContent =
      page.things.length + ' layers · ' + Math.round(page.w) + ' × ' + Math.round(page.h)
    const list = converted.notes.filter(
      (v) => !v.startsWith('Slide ') || v.startsWith('Slide ' + slide.number + ' · '),
    )
    $d('notes').innerHTML = list.length
      ? list.map((v) => '<p>' + esc(v.replace(/^Slide \d+ · /, '')) + '</p>').join('')
      : '<p>Check text, colors and placement before use.</p>'
  }
  function setSlides(next) {
    if (next.length > 64) throw Error('Choose up to 64 slides at a time.')
    selection = next
    active = 0
    changed = false
    $d('range').value = SlideDocuments.label(next)
    message('')
    preview()
  }
  const parse = () => {
    try {
      const input = $d('range').value.trim()
      setSlides(input ? SlideDocuments.selection(input, meta.count) : [])
      return true
    } catch (error) {
      changed = true
      message(error.message, true)
      renderButtons()
      return false
    }
  }
  async function load() {
    if (busy || !meta || (changed && !parse()) || !selection.length) return
    try {
      busy = true
      renderButtons()
      message('Converting ' + selection.length + (selection.length === 1 ? ' slide…' : ' slides…'))
      const data = await LabUI.request(
        'slide_document',
        { file: source, master: master(), slides: selection, includeHidden: true },
        controller.signal,
      )
      if (!alive()) return
      const packet = SlideDocuments.project(data, file.name)
      project = engine.validate(packet.project)
      converted = packet
      cacheKey = key()
      active = 0
      changed = false
      preview()
      message(packet.notes.length ? 'Review conversion notes below the preview.' : 'Ready to import.')
    } catch (error) {
      if (alive()) message(error.message, true)
    } finally {
      busy = false
      if (alive()) renderButtons()
    }
  }
  const visible = () => meta.slides.filter((v) => !v.hidden).map((v) => v.number)
  $d('range').oninput = () => {
    changed = true
    renderButtons()
    $d('refresh').disabled = false
  }
  $d('range').onchange = parse
  $d('range').onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (parse()) load()
    }
  }
  $d('none').onclick = () => setSlides([])
  $d('all').onclick = () => {
    const numbers = visible()
    setSlides(numbers.slice(0, 64))
    if (numbers.length > 64) message('Selected the first 64 visible slides.')
  }
  $d('list').onchange = (e) => {
    const n = +e.target.value
    try {
      if (e.target.checked) setSlides([...selection, n].sort((a, b) => a - b))
      else setSlides(selection.filter((i) => i !== n))
    } catch (error) {
      e.target.checked = false
      message(error.message, true)
    }
  }
  $d('list').onclick = (e) => {
    const button = e.target.closest('button')
    if (!button) return
    const n = +button.dataset.jump
    if (!selection.includes(n)) setSlides([n])
    const jump = () => {
      if (ready()) {
        active = selection.indexOf(n)
        preview()
      }
    }
    if (ready()) jump()
    else load().then(jump)
  }
  $d('master').onchange = () => {
    message('')
    preview()
  }
  $d('refresh').onclick = load
  for (const [k, d] of [
    ['prev', -1],
    ['next', 1],
  ])
    $d(k).onclick = () => {
      active = (active + d + selection.length) % selection.length
      preview()
      $d('list').querySelector('.chosen')?.scrollIntoView({ block: 'nearest' })
    }
  root.onsubmit = async (e) => {
    e.preventDefault()
    if (!ready() || busy) return
    try {
      if (base !== doc) throw Error('The active figure changed. Reopen this presentation.')
      const target = $d('target').value
      if (target === 'new') {
        dialog.close()
        await replaceDoc(project)
        return
      }
      if (target === 'add') {
        const pages = [...Artboards.records(doc), ...Artboards.records(project)]
        const next = engine.validate(
          Artboards.combine(
            { ...doc, sheets: [...(doc.sheets || []), ...(project.sheets || [])] },
            pages,
            project.board,
          ),
        )
        dialog.close()
        snapshot()
        doc = next
        sel = []
        mode = 'select'
        toolbar()
        panelUI()
        fit()
        finish()
        return
      }
      if (target === 'group') {
        if (selection.length !== 1) throw Error('Choose one slide to place as a group.')
        if (!project.things.length) throw Error('Choose a slide with visible content.')
        if (project.things.length + doc.things.length > 1500)
          throw Error('Choose a smaller slide or a new artboard.')
        const things = clone(project.things),
          size = Math.min(doc.w / project.w, doc.h / project.h) * 0.9
        geo.transform(things, project.things, { x: 0, y: 0, w: project.w, h: project.h }, size, 0, [
          doc.w / 2,
          doc.h / 2,
        ])
        LayerTree.wrap(things, { id: id(), name: converted.slides[0].name })
        const next = engine.validate({
          ...doc,
          sheets: [...(doc.sheets || []), ...(project.sheets || [])],
          things: [...doc.things, ...things],
        })
        dialog.close()
        snapshot()
        doc = next
        sel = things.map((o) => o.id)
        mode = 'select'
        toolbar()
        finish()
      }
    } catch (error) {
      message(error.message, true)
    }
  }
  try {
    busy = true
    renderButtons()
    message('Reading the slide list…')
    source = { name: file.name, bytes: await LabUI.fileBytes(file) }
    if (!alive()) return
    meta = await LabUI.request('slide_document', { file: source, inspect: true }, controller.signal)
    if (!alive()) return
    $d('size').textContent = meta.count + (meta.count === 1 ? ' slide' : ' slides')
    $d('list').innerHTML = meta.slides
      .map(
        (slide) =>
          '<div data-deck-number="' +
          slide.number +
          '"><input type="checkbox" value="' +
          slide.number +
          '" aria-label="Include slide ' +
          slide.number +
          '"><button type="button" data-jump="' +
          slide.number +
          '" title="' +
          esc(slide.name) +
          '"><b>' +
          slide.number +
          '</b>' +
          esc(slide.name) +
          (slide.hidden ? ' · hidden' : '') +
          '</button></div>',
      )
      .join('')
    busy = false
    const numbers = visible()
    setSlides(numbers.slice(0, 64))
    if (numbers.length > 64) message('Selected the first 64 visible slides.')
    else if (numbers.length && numbers.length <= 12 && file.size < 16 * 1024 ** 2) await load()
  } catch (error) {
    if (alive()) {
      $d('title').textContent = 'Could not load presentation'
      message(error.message, true)
    }
  }
}
acts.openSlides = () => pickVector('.pptx', importSlideFile)
