// Read and preview a local drawing before creating an editable figure.
// Nothing leaves the app, and the original file is never written to.
function affinityDialog(figure, nativeFile) {
  if (nativeFile) return importAffinityFile(nativeFile)
  if (dialog.open) dialog.close()
  const item = (id, icon, label, note) =>
    '<button type="button" class="af-choice" id="af-' +
    id +
    '">' +
    ico(icon) +
    '<span><b>' +
    label +
    '</b><small>' +
    note +
    '</small></span>' +
    ico('chevron-right') +
    '</button>'
  modal(
    'Affinity projects',
    '<div class="af-launch">' +
      item(
        'read',
        'file-input',
        'Open an Affinity document',
        'Choose pages and editable layers from .af, .afdesign, .afphoto or .afpub files.',
      ) +
      item(
        'svg',
        'layers-3',
        'Save layered SVG',
        'Keep named layers, editable text and vector shapes for other editors.',
      ) +
      item('psd', 'image', 'Save a layered image', 'Export artwork in PSD or OpenRaster format.') +
      '<p role="status" id="af-message">Documents are processed on this device. Your original stays unchanged.</p></div>',
  )
  const read = (file) => {
    if (file) importAffinityFile(file)
  }
  $('#af-read').onclick = () => pickVector('.af,.afdesign,.afphoto,.afpub', read)
  $('#af-svg').onclick = async () => {
    const hint = $('#af-message')
    try {
      await loadDoc(figure)
      const content = await layeredSVG(figure)
      if (!hint.isConnected || !dialog.open) return
      download(content, 'image/svg+xml', 'svg', figure.name)
      hint.textContent = 'Layered SVG saved.'
    } catch (e) {
      hint.textContent = e.message
    }
  }
  $('#af-psd').onclick = () => {
    dialog.close()
    exportBox(figure, 'psd')
  }
}

async function importAffinityFile(file) {
  if (!file) return
  if (file.size > 48 * 1024 ** 2) return toast('Choose a document up to 48 MiB.')
  const base = doc,
    existing = home.hidden,
    session = new AbortController()
  const button = (key, label, icon = '') =>
    '<button class="border" id="af-' +
    key +
    '" type="button">' +
    (icon ? ico(icon) : '') +
    label +
    '</button>'
  const choice = (key, label, detail, icon) =>
    '<button id="af-' +
    key +
    '" type="button" aria-pressed="false">' +
    ico(icon) +
    '<span><b>' +
    label +
    '</b><small>' +
    detail +
    '</small></span></button>'
  const tick = (key, label, checked = false) =>
    '<label class="af-check"><input id="af-' +
    key +
    '" type="checkbox"' +
    (checked ? ' checked' : '') +
    '>' +
    label +
    '</label>'
  if (dialog.open) dialog.close()
  modal(
    'Open Affinity document',
    '<div class="pd-import af-import">' +
      '<section class="pd-pages"><div class="pd-line"><b id="af-pages">Pages</b><div class="pd-switch">' +
      button('all', 'All') +
      button('clear', 'Clear') +
      '</div></div>' +
      '<input id="af-range" placeholder="1, 3–5" aria-label="Page numbers and ranges in import order" spellcheck="false">' +
      '<div id="af-list" role="group" aria-label="Choose pages"></div><small id="af-summary"></small></section>' +
      '<section class="pd-center"><div class="pd-line"><strong id="af-current">Reading file…</strong><div class="pd-switch">' +
      button('result', 'Result') +
      button('original', 'Original') +
      '</div></div>' +
      '<div id="af-stage"><div id="af-art" aria-live="polite">Reading document…</div></div>' +
      '<div class="pd-line pd-count"><span id="af-count"></span><span id="af-size"></span></div>' +
      '<div id="af-report"><div class="pd-line"><b id="af-check">Import report</b>' +
      button('report', 'Details', 'info') +
      '</div><div id="af-notes" role="status"></div></div></section>' +
      '<section class="pd-settings"><strong>Import as</strong><div class="af-kinds">' +
      choice('layers', 'Editable layers', 'Curves, text and pixels', 'layers-3') +
      choice('preview', 'Preview image', 'Saved thumbnail only', 'image') +
      '</div><div id="af-edit">' +
      '<strong>Layers and pages</strong>' +
      tick('hidden', 'Include hidden layers') +
      tick('split', 'Split facing pages') +
      tick('boards', 'Separate artboards', true) +
      '<label>Master content<select id="af-masters"><option value="locked">Locked groups</option><option value="editable">Editable groups</option><option value="omit">Omit</option></select></label>' +
      tick('masterPages', 'Add separate masters') +
      '</div><div id="af-source"><b id="af-file"></b><small id="af-about"></small></div>' +
      button('replace', 'Choose another file', 'folder-open') +
      '</section></div>' +
      '<div class="pd-bottom"><select id="af-target" aria-label="Import destination"><option value="new">New figure</option>' +
      (existing
        ? '<option value="add">Add as artboards</option><option value="group">Place on this artboard</option>'
        : '') +
      '</select><span id="af-status" role="status"></span></div>',
    'Open figure',
  )
  const root = dialog.querySelector('form'),
    submit = root.querySelector('button.primary')
  const $a = (k) => root.querySelector('#af-' + k)
  const click = (key, fn) => {
    $a(key).onclick = fn
  }
  const alive = () => root.isConnected && dialog.open && !session.signal.aborted
  let data,
    info,
    answer,
    selected = [],
    active = 1,
    kind = 'editable',
    original = false,
    seq = 0,
    writing = false,
    timer,
    rangeError = false
  const hint = (v, error = false) => {
    $a('status').textContent = v
    $a('status').classList.toggle('pd-error', error)
  }
  const opts = () => ({
    mode: kind,
    pages: selected,
    includeHidden: $a('hidden').checked,
    splitSpreads: $a('split').checked,
    splitBoards: $a('boards').checked,
    masters: $a('masters').value,
    masterPages: $a('masterPages').checked,
  })
  const close = () => {
    if (alive()) return
    clearTimeout(timer)
    seq++
    session.abort()
    data = null
    answer = null
    dialog.removeEventListener('close', close)
  }
  dialog.addEventListener('close', close)
  const update = () => {
    const flat = kind === 'preview',
      pages = flat ? 1 : selected.length
    const place = $a('target').querySelector('[value=group]')
    if (place) place.disabled = pages !== 1
    if (pages !== 1 && $a('target').value === 'group') $a('target').value = 'add'
    submit.disabled = writing || !answer || rangeError || !pages || !answer.pages.some((p) => p.layers)
    submit.textContent =
      $a('target').value === 'group'
        ? 'Place on artboard'
        : flat
          ? 'Use preview'
          : pages > 1
            ? 'Import ' + pages + ' pages'
            : 'Import page'
    $a('layers').disabled = writing || !info?.pages.length
    $a('preview').disabled = writing || !info?.preview
    $a('layers').setAttribute('aria-pressed', String(!flat))
    $a('preview').setAttribute('aria-pressed', String(flat))
    $a('edit').hidden = flat || !info
    $a('original').disabled = !info?.preview || flat
    $a('result').disabled = !info || flat
    $a('original').setAttribute('aria-pressed', String(original))
    $a('result').setAttribute('aria-pressed', String(!original))
    for (const node of root.querySelectorAll('.pd-pages button,.pd-pages input'))
      node.disabled = flat || !info || writing
    for (const el of $a('list').querySelectorAll('[data-af-page]')) {
      const number = Number(el.dataset.afPage)
      el.classList.toggle('af-selected', selected.includes(number))
      el.classList.toggle('af-current', active === number)
      el.querySelector('input').checked = selected.includes(number)
      el.querySelector('button').setAttribute('aria-current', String(active === number))
    }
    $a('summary').textContent = flat
      ? 'One preview image'
      : pages + ' of ' + (info?.pages.length || 0) + ' selected'
    $a('report').disabled = !answer?.notes.length
  }
  const report = () => {
    const notes = answer?.notes || []
    $a('check').textContent = notes.length
      ? notes.length + ' import ' + (notes.length === 1 ? 'note' : 'notes')
      : 'Import report'
    $a('notes').textContent = notes[0] || 'No substitutions were reported.'
    $a('report').disabled = !notes.length
  }
  click('report', () => {
    if (!answer?.notes.length) return
    const modal = document.createElement('dialog')
    modal.className = 'af-notes-dialog'
    modal.innerHTML =
      '<header><h2>Import notes</h2><button type="button" aria-label="Close">' +
      ico('x') +
      '</button></header>' +
      '<p>Review these details before sharing your figure.</p><ul>' +
      answer.notes.map((t) => '<li>' + esc(t) + '</li>').join('') +
      '</ul>' +
      '<button class="primary" type="button">Back to preview</button>'
    modal.onclose = () => modal.remove()
    for (const b of modal.querySelectorAll('button')) b.onclick = () => modal.close()
    modal.onkeydown = (e) => e.stopPropagation()
    document.body.append(modal)
    icons()
    modal.showModal()
  })
  const showArt = async () => {
    const ticket = ++seq
    const stage = $a('art')
    stage.replaceChildren()
    const preview = original || kind === 'preview'
    if (preview && data.preview) {
      const img = new Image()
      img.alt = 'Original saved thumbnail'
      img.src = 'data:image/png;base64,' + data.preview.data
      stage.append(img)
      $a('current').textContent = 'Saved thumbnail'
      $a('count').textContent = 'Document preview'
      $a('size').textContent = data.preview.width + ' × ' + data.preview.height + ' px'
      return
    }
    const page = info.pages[active - 1]
    if (!page) return
    $a('current').textContent = page.name
    $a('count').textContent = ''
    $a('size').textContent = page.bounds.slice(2).map(Math.round).join(' × ') + ' px'
    stage.textContent = 'Preparing artwork…'
    try {
      let current = answer?.pages.find((p) => p.number === active)
      let project = answer?.project
      if (!current) {
        const separate = AffinityDocuments.convert(data, file.name, { ...opts(), pages: [active] })
        current = separate.pages[0]
        project = engine.validate(separate.project)
      }
      const art = Artboards.choose(project, current.id)
      await loadDoc(art)
      if (!alive() || ticket !== seq) return
      const { path = 0, image = 0, text = 0, table = 0 } = current.counts
      $a('count').textContent =
        [
          [path, 'curve'],
          [text, 'text frame'],
          [image, 'image'],
          [table, 'table'],
        ]
          .filter(([n]) => n)
          .map(([n, k]) => n + ' ' + k + (n === 1 ? '' : 's'))
          .join(' · ') || 'No visible layers'
      stage.innerHTML = miniSvg(art)
    } catch (e) {
      if (alive() && ticket === seq) stage.textContent = e.message
    }
  }
  const build = () => {
    clearTimeout(timer)
    if (!alive() || !info || rangeError) return
    try {
      if (!selected.length && kind !== 'preview') {
        answer = null
        hint('Choose at least one page.')
      } else {
        const imported = AffinityDocuments.convert(data, file.name, opts())
        imported.project = engine.validate(imported.project)
        answer = imported
        const count = answer.pages.reduce((s, p) => s + p.layers, 0)
        if (!count) hint('No editable content. Try the preview image.', true)
        else if (kind === 'preview') hint('One image without source layers.')
        else
          hint(
            count +
              ' editable ' +
              (count === 1 ? 'object' : 'objects') +
              ' on ' +
              selected.length +
              (selected.length === 1 ? ' page.' : ' pages.'),
          )
      }
      report()
      update()
      showArt()
    } catch (e) {
      answer = null
      hint(e.message, true)
      update()
      showArt()
    }
  }
  const schedule = () => {
    answer = null
    seq++
    clearTimeout(timer)
    update()
    if (rangeError) return
    hint('Preparing selection…')
    timer = setTimeout(build, 65)
  }
  function select(numbers, focus = true) {
    if (numbers.length > 64) return badRange('Choose up to 64 pages.')
    rangeError = false
    $a('range').removeAttribute('aria-invalid')
    selected = numbers
    if (focus && selected.length && !selected.includes(active)) active = selected[0]
    $a('range').value = selected.join(', ')
    schedule()
  }
  function badRange(message) {
    clearTimeout(timer)
    rangeError = true
    answer = null
    $a('range').setAttribute('aria-invalid', 'true')
    update()
    hint(message, true)
  }
  function parse() {
    if (!info) return
    const str = $a('range').value.trim()
    const unique = new Set()
    if (!str) return select([])
    for (const piece of str.split(',')) {
      const range = piece.trim().match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/)
      if (!range) return badRange('Enter page numbers or a range such as 1–3.')
      const from = +range[1],
        to = +(range[2] || range[1])
      if (from < 1 || from > info.pages.length || to > info.pages.length || to < from)
        return badRange('Check the page range.')
      if (to - from > 63) return badRange('Choose up to 64 pages.')
      for (let i = from; i <= to; i++) unique.add(i)
    }
    select([...unique])
  }

  function pages() {
    info = AffinityDocuments.overview(data, opts())
    $a('pages').textContent = info.pages.length === 1 ? '1 page' : info.pages.length + ' pages'
    $a('about').textContent = [info.savedBy, info.dpi ? Math.round(info.dpi) + ' dpi' : null]
      .filter(Boolean)
      .join(' · ')
    $a('list').innerHTML = info.pages
      .map((p) => {
        const size = p.bounds
          .slice(2)
          .map((v) => Math.round(v))
          .join(' × ')
        return (
          '<div data-af-page="' +
          p.number +
          '"><input type="checkbox" aria-label="Include ' +
          esc(p.name) +
          '">' +
          '<button type="button" aria-label="Preview ' +
          esc(p.name) +
          '"><span>' +
          p.number +
          '</span><span><b>' +
          esc(p.name) +
          '</b><small>' +
          size +
          ' px</small></span></button></div>'
        )
      })
      .join('')
    $a('split').parentElement.hidden = !info.facing
    $a('boards').parentElement.hidden = !data.spreads.some((s) =>
      s.nodes.some((n) => n.kind === 'artboard'),
    )
    $a('masters').parentElement.hidden = !info.masters
    $a('masterPages').parentElement.hidden = !info.masters
    if (!info.pages.length && info.preview) kind = 'preview'
    active = 1
    original = false
    select(info.pages.length <= 64 ? info.pages.map((p) => p.number) : [1])
  }
  $a('list').onclick = (e) => {
    const row = e.target.closest('[data-af-page]')
    if (!row || kind === 'preview') return
    const n = +row.dataset.afPage
    if (e.target.closest('button')) {
      active = n
      original = false
      update()
      showArt()
      return
    }
    if (e.target.matches('input')) {
      const on = e.target.checked
      if (on) active = n
      select(on ? [...selected, n] : selected.filter((t) => t !== n))
    }
  }
  $a('range').onchange = parse
  $a('range').oninput = () => {
    clearTimeout(timer)
    rangeError = true
    update()
    hint('Press Enter to update the page list.')
  }
  $a('range').onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      parse()
    }
  }
  click('all', () => select(info.pages.map((p) => p.number)))
  click('clear', () => select([]))
  click('result', () => {
    original = false
    update()
    showArt()
  })
  click('original', () => {
    original = true
    update()
    showArt()
  })
  click('layers', () => {
    kind = 'editable'
    original = false
    select(selected.length ? selected : [1])
  })
  click('preview', () => {
    kind = 'preview'
    original = true
    select(selected)
  })
  click('replace', () => pickVector('.af,.afdesign,.afphoto,.afpub', (next) => importAffinityFile(next)))
  for (const key of ['split', 'boards', 'masterPages']) $a(key).onchange = pages
  for (const key of ['masters', 'hidden']) $a(key).onchange = schedule
  $a('target').onchange = update
  root.onsubmit = async (e) => {
    e.preventDefault()
    if (submit.disabled || writing || !answer || rangeError) return
    writing = true
    update()
    const target = $a('target').value
    try {
      if (doc !== base) throw Error('The active figure changed. Reopen this document.')
      const result = AffinityDocuments.place(engine, doc, answer.project, { target })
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
    } catch (e) {
      if (alive()) {
        writing = false
        update()
        hint(e.message, true)
      } else toast(e.message)
    }
  }
  try {
    $a('file').textContent = file.name
    $a('file').title = file.name
    update()
    hint('Reading ' + file.name + '…')
    const bytes = await LabUI.fileBytes(file)
    if (!alive()) return
    const read = async (preview) => {
      const res = await fetch('/api/affinity-document', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: session.signal,
        body: JSON.stringify({ file: { name: file.name, bytes }, preview }),
      })
      const raw = await res.json().catch(() => ({ error: 'Open this file in the Cellfolio desktop app.' }))
      if (raw.error || !res.ok) throw Error(raw.error || 'Unable to open this document.')
      return raw
    }
    try {
      data = await read(false)
    } catch (err) {
      if (!alive()) return
      try {
        data = await read(true)
        data.warnings = [err.message, ...(data.warnings || [])]
      } catch {
        throw err
      }
    }
    if (alive()) pages()
  } catch (e) {
    if (alive()) {
      hint(e.message, true)
      $a('art').textContent = 'No preview available.'
      $a('current').textContent = 'Could not open document'
    }
  }
}
