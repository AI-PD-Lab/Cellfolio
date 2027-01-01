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
    'Layered drawings',
    '<div class="af-launch">' +
      item(
        'read',
        'file-input',
        'Open a layered drawing',
        'Choose pages and editable layers from .af, .afdesign, .afphoto or .afpub files.',
      ) +
      item(
        'write',
        'file-output',
        'Save a layered drawing',
        'Write an .af file with editable layers, shapes, text and pages.',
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
  $('#af-write').onclick = () => affinitySaveDialog(figure)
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
    'Open a layered drawing',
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
      '<label>Curves<select id="af-curves"><option value="auto">Automatic</option><option value="parts">Group as editable parts</option><option value="layers">Separate layers</option></select></label>' +
      '<label>Master content<select id="af-masters"><option value="locked">Locked groups</option><option value="editable">Editable groups</option><option value="omit">Omit</option></select></label>' +
      tick('masterPages', 'Add separate masters') +
      button('links', 'Relink images', 'link') +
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
    replacements = {},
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
    ...(kind === 'editable' ? replacements : {}),
    pages: selected,
    includeHidden: $a('hidden').checked,
    splitSpreads: $a('split').checked,
    splitBoards: $a('boards').checked,
    masters: $a('masters').value,
    curves: $a('curves').value,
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
    const assets = answer?.assets || []
    const changed = assets.reduce((s, o) => s + o.relinked, 0)
    const missing = assets.reduce((s, o) => s + o.missing, 0)
    $a('links').hidden = flat || !assets.length
    $a('links').disabled = writing || !assets.length
    $a('links').textContent =
      'Relink images' +
      (missing
        ? ' · ' + missing + ' missing'
        : changed
          ? ' · ' + changed + ' replaced'
          : assets.length
            ? ' (' + assets.length + ')'
            : '')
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
      const {
        path = 0,
        parts = 0,
        artwork = 0,
        image = 0,
        missing = 0,
        text = 0,
        table = 0,
        adjustment = 0,
        filter = 0,
      } = current.counts
      $a('count').textContent =
        [
          [path, 'curve'],
          [artwork, 'vector layer'],
          [parts, 'part'],
          [text, 'text frame'],
          [image, 'image'],
          [missing, 'empty frame'],
          [table, 'table'],
          [adjustment, 'adjustment'],
          [filter, 'live filter'],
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
    const writer = info.savedBy?.replace(/^Cellfolio (\d+\.\d+\.\d+)$/, 'Cellfolio · file version $1')
    $a('about').textContent = [writer, info.dpi ? Math.round(info.dpi) + ' dpi' : null]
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
  click('links', () => {
    if (!answer?.assets?.length) return
    const base = Object.hasOwn(replacements, 'resources')
      ? AffinityDocuments.convert(data, file.name, { ...opts(), resources: [] }).assets
      : answer.assets
    relinkDrawingImages(base, replacements, (next) => {
      const check = AffinityDocuments.convert(data, file.name, { ...opts(), ...next })
      engine.validate(check.project)
      replacements = next
      original = false
      build()
    })
  })
  click('replace', () => pickVector('.af,.afdesign,.afphoto,.afpub', (next) => importAffinityFile(next)))
  for (const key of ['split', 'boards', 'masterPages']) $a(key).onchange = pages
  for (const key of ['masters', 'hidden', 'curves']) $a(key).onchange = schedule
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

// Build a local copy for review. A settings change invalidates the bytes and
// queues one fresh preview, even while a multi-board file is being prepared.
function affinitySaveDialog(figure, initial = {}) {
  if (dialog.open) dialog.close()
  const B = Artboards,
    pages = B.list(figure)
  const selected = new Set(initial.boards || pages.map((p) => p.id))
  const name = (p) => (pages.length === 1 ? figure.name : p.name)
  const choice = (value, icon, title, note) =>
    '<button type="button" id="aw-' +
    value +
    '" aria-pressed="' +
    (value === 'editable') +
    '">' +
    ico(icon) +
    '<span><b>' +
    title +
    '</b><small>' +
    note +
    '</small></span></button>'
  const tick = (id, label) =>
    '<label class="af-check"><input id="aw-' + id + '" type="checkbox">' + label + '</label>'
  const arrow = (action, dir, label) =>
    '<button class="border" id="aw-' +
    action +
    '" type="button" title="' +
    label +
    '" aria-label="' +
    label +
    '">' +
    ico('chevron-' + dir) +
    '</button>'
  modal(
    'Save a layered drawing',
    '<div class="aw-body"><section class="aw-left">' +
      '<div class="aw-nav"><b id="aw-title"></b><span id="aw-step"></span>' +
      arrow('prev', 'left', 'Previous page') +
      arrow('next', 'right', 'Next page') +
      '</div>' +
      '<div id="aw-stage"><img alt="Figure preview" id="aw-art"></div>' +
      '<div class="aw-nav"><b id="aw-count"></b><span id="aw-size"></span></div>' +
      '<div class="aw-report"><div class="aw-nav"><b id="aw-layers">Layer report</b><button type="button" id="aw-credits" class="border" disabled>Credits</button></div><div id="aw-notes" role="status"></div></div>' +
      '</section><section class="aw-settings">' +
      (pages.length > 1
        ? '<div class="aw-nav"><b>Artboards</b><button type="button" class="border" id="aw-active">Current</button><button type="button" class="border" id="aw-all">All</button></div>' +
          '<div class="aw-pages" role="group" aria-label="Export artboards">' +
          pages
            .map(
              (p, i) =>
                '<label class="af-check"><input type="checkbox" data-aw-board="' +
                i +
                '"' +
                (selected.has(p.id) ? ' checked' : '') +
                '><span>' +
                esc(name(p)) +
                '</span></label>',
            )
            .join('') +
          '</div>'
        : '') +
      '<b>Artwork</b><div class="af-kinds">' +
      choice('editable', 'layers-3', 'Editable layers', 'Text, curves, icons and images') +
      choice('flat', 'image', 'One image per page', 'Keep the rendered appearance') +
      '</div>' +
      '<label class="aw-res">Image scale<select id="aw-ratio"><option value=".5">0.5×</option><option value="1">1×</option><option value="2" selected>2×</option><option value="3">3×</option><option value="4">4×</option></select></label>' +
      tick('transparent', 'Transparent paper') +
      tick('hidden', 'Include hidden layers and paints') +
      (B.items(figure).some((o) => o.kind === 'image' && o.src && !o.imageLab && !o.vector && !o.trace)
        ? tick('embed', 'Embed full pictures') +
          '<small id="aw-source-note" hidden>Includes cropped areas, source filenames and file metadata for supported PNG and JPEG pictures.</small>'
        : '') +
      (B.items(figure).some((o) => o.typeset)
        ? '<label class="aw-res">Advanced text<select id="aw-text"><option value="frames">Keep frames</option><option value="lines">Separate lines</option><option value="outlines">Outlines</option></select></label>'
        : '') +
      (pages.some((p) => p.bleed) ? tick('bleed', 'Include bleed') : '') +
      '<small id="aw-help"></small></section></div>' +
      '<div class="aw-foot"><small id="aw-status" role="status"></small><button type="button" class="primary" id="aw-save" disabled>' +
      ico('download') +
      ' Save .af</button></div>',
  )
  const el = (x) => dialog.querySelector('#aw-' + x)
  const save = el('save'),
    controller = new AbortController()
  const alive = () => dialog.open && save.isConnected && !controller.signal.aborted
  const status = (s, error = false) => {
    el('status').textContent = s
    el('status').classList.toggle('aw-error', error)
  }
  let token = 0,
    page = 0,
    display = 0,
    flat = false,
    waiting = false,
    timer,
    ready = null,
    url
  const release = () => {
    if (url) URL.revokeObjectURL(url)
    url = undefined
  }
  const clean = () => {
    if (dialog.open && save.isConnected) return
    clearTimeout(timer)
    dialog.removeEventListener('close', clean)
    controller.abort()
    release()
    ready = null
  }
  dialog.addEventListener('close', clean)
  dialog.querySelector('form').onsubmit = (e) => e.preventDefault()
  const chosen = () => pages.filter((p) => selected.has(p.id))
  const showPreview = async () => {
    const all = chosen(),
      seq = ++display
    page = Math.max(0, Math.min(page, all.length - 1))
    const p = all[page]
    el('prev').disabled = !page
    el('next').disabled = !p || page >= all.length - 1
    el('prev').hidden = el('next').hidden = all.length < 2
    el('step').textContent = all.length > 1 ? page + 1 + ' / ' + all.length : ''
    el('title').textContent = p ? name(p) : 'Select an artboard'
    el('count').textContent = all.length + (all.length === 1 ? ' page' : ' pages')
    el('art').hidden = true
    release()
    if (!p) {
      el('size').textContent = ''
      return
    }
    const doc = B.cropped(B.page(figure, p.id), null, !!el('bleed')?.checked)
    el('size').textContent = Math.round(doc.w) + ' × ' + Math.round(doc.h) + ' px'
    const clear = el('transparent').checked
    el('stage').classList.toggle('aw-clear', clear)
    try {
      await loadDoc(doc)
      if (!alive() || seq !== display) return
      url = URL.createObjectURL(new Blob([exportSvg(doc, clear)], { type: 'image/svg+xml' }))
      el('art').src = url
      el('art').hidden = false
    } catch {
      if (alive() && seq === display) el('size').textContent = 'Preview unavailable'
    }
  }
  const options = () => ({
    boards: chosen().map((p) => p.id),
    ratio: +el('ratio').value,
    flatten: flat,
    transparent: el('transparent').checked,
    includeHidden: el('hidden').checked,
    embedImages: !!el('embed')?.checked && !flat,
    textMode: flat ? undefined : el('text')?.value,
    bleed: !!el('bleed')?.checked,
  })
  const prepare = async () => {
    if (!alive() || waiting || !selected.size) return
    const stamp = token
    waiting = true
    try {
      if (
        location.protocol !== 'cellfolio:' &&
        !['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)
      )
        throw Error('Use the Cellfolio desktop app to save a layered drawing on this device.')
      const response = await fetch('/api/affinity-document', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ op: 'export', project: figure, options: options() }),
        signal: controller.signal,
      })
      const data = await response
        .json()
        .catch(() => ({ error: 'Open Cellfolio desktop to save a local document.' }))
      if (!alive() || token !== stamp) return
      if (!response.ok || !data.bytes || data.error)
        throw Error(data.error || 'Unable to prepare this file.')
      const bytes =
        typeof Uint8Array.fromBase64 === 'function'
          ? Uint8Array.fromBase64(data.bytes)
          : Uint8Array.from(atob(data.bytes), (c) => c.charCodeAt(0))
      const { totals: t, notes, credits } = data.report
      ready = { blob: new Blob([bytes], { type: data.mimeType }), credits }
      const count = (n, label) => n + ' ' + label + (n === 1 ? '' : 's')
      el('layers').textContent = flat
        ? 'Flattened pages'
        : count(t.shapes + t.curves, 'vector') +
          ' · ' +
          count(t.labels, 'label') +
          (data.report.textFrames ? ' (' + count(data.report.textFrames, 'text frame') + ')' : '') +
          (data.report.pathText ? ' · ' + count(data.report.pathText, 'curved label') : '') +
          (data.report.ellipseText ? ' · ' + count(data.report.ellipseText, 'ellipse frame') : '') +
          ' · ' +
          count(t.images, 'image') +
          (data.report.embeddedImages ? ' (' + count(data.report.embeddedImages, 'original') + ')' : '') +
          (data.report.pressureCurves ? ' · ' + count(data.report.pressureCurves, 'pressure stroke') : '') +
          (data.report.paintStacks ? ' · ' + count(data.report.paintStacks, 'layered shape') : '') +
          (data.report.gradientPaints ? ' · ' + count(data.report.gradientPaints, 'gradient') : '') +
          (data.report.transparencies ? ' · ' + count(data.report.transparencies, 'editable fade') : '') +
          (data.report.liveEffects ? ' · ' + count(data.report.liveEffects, 'live effect') : '') +
          (data.report.liveAdjustments ? ' · ' + count(data.report.liveAdjustments, 'adjustment') : '') +
          (data.report.liveFilters ? ' · ' + count(data.report.liveFilters, 'live filter') : '')
      el('credits').disabled = !credits
      el('notes').textContent = notes.length
        ? notes.join('\n')
        : flat
          ? 'Each page has one pixel layer.'
          : 'No extra pixel layers needed. Check fonts and spacing after opening.'
      status(
        (bytes.length >= 1024 ** 2
          ? (bytes.length / 1024 ** 2).toFixed(1) + ' MB'
          : Math.max(1, Math.round(bytes.length / 1024)) + ' KB') + ' · .af version 3',
      )
      save.disabled = false
    } catch (e) {
      if (alive() && token === stamp) {
        status(e.message, true)
        el('notes').textContent = 'Change settings to try again.'
      }
    } finally {
      waiting = false
      if (alive() && token !== stamp) {
        clearTimeout(timer)
        timer = setTimeout(prepare, 120)
      }
    }
  }
  const refresh = () => {
    token++
    clearTimeout(timer)
    ready = null
    save.disabled = true
    el('credits').disabled = true
    el('editable').setAttribute('aria-pressed', String(!flat))
    el('flat').setAttribute('aria-pressed', String(flat))
    if (el('text')) el('text').disabled = flat
    if (el('embed')) {
      el('embed').disabled = flat
      if (flat) el('embed').checked = false
      el('source-note').hidden = !el('embed').checked
    }
    el('hidden').disabled = flat
    if (flat) el('hidden').checked = false
    el('help').textContent = flat
      ? 'The image scale applies to every page. Use a smaller scale for large artboards.'
      : el('text')?.value === 'outlines'
        ? 'Convert advanced text to curves for exact glyph shapes. Simple labels stay editable.'
        : el('text')?.value === 'lines'
          ? 'Keep each line in place as you edit its words. Lines will no longer flow into one another.'
          : el('text')
            ? 'Keep paragraphs and columns together. Some layouts require separate lines or outlines. Check the report for details.'
            : 'Image scale applies to pixels only. Charts and brushes become artwork. Keep your Cellfolio project for the data and settings.'
    el('layers').textContent = 'Layer report'
    el('notes').textContent = selected.size ? 'Checking layers…' : ''
    status(selected.size ? 'Preparing on this device…' : 'Choose at least one artboard.', !selected.size)
    showPreview()
    if (selected.size) timer = setTimeout(prepare, 160)
  }
  for (const key of ['ratio', 'hidden', 'transparent', 'bleed', 'text', 'embed'])
    if (el(key)) el(key).onchange = refresh
  el('flat').onclick = () => {
    flat = true
    refresh()
  }
  el('editable').onclick = () => {
    flat = false
    refresh()
  }
  el('prev').onclick = () => {
    page--
    showPreview()
  }
  el('next').onclick = () => {
    page++
    showPreview()
  }
  const boxes = [...dialog.querySelectorAll('[data-aw-board]')]
  if (boxes.length) {
    const check = (all) => {
      boxes.forEach((box, i) => (box.checked = all || pages[i].active))
      sync()
    }
    const sync = () => {
      page = 0
      selected.clear()
      boxes.forEach((box, i) => {
        if (box.checked) selected.add(pages[i].id)
      })
      refresh()
    }
    el('all').onclick = () => check(true)
    el('active').onclick = () => check(false)
    for (const box of boxes) box.onchange = sync
  }
  el('credits').onclick = () => {
    if (ready) download(ready.credits, 'text/plain', 'txt', figure.name + ' credits')
  }
  save.onclick = () => {
    if (!ready || save.disabled) return
    download(ready.blob, ready.blob.type, 'af', figure.name)
    status('Layered drawing prepared.')
  }
  refresh()
}
// Relinking is opt-in. Work from files picked in this dialog, discard the
// local path and stage any replacements until the import preview is accepted.
function relinkDrawingImages(assets, current, apply) {
  const panel = document.createElement('dialog')
  panel.className = 'af-notes-dialog af-links'
  panel.setAttribute('aria-label', 'Relink images')
  const key = AffinityDocuments.assetKey
  const refs = new Map(assets.map((o) => [key(o.name), o]))
  let draft = new Map(
    (current.resources || []).filter((o) => refs.has(key(o.name))).map((o) => [key(o.name), o]),
  )
  let busy = false,
    only = null,
    limit = 60
  const initial =
    current.relink ||
    (assets.some((a) => a.missing) ? 'missing' : assets.some((a) => a.cached) ? 'linked' : 'all')
  panel.innerHTML = `<header><h2>Relink images</h2><button aria-label="Close" type="button" data-af-close>${ico('x')}</button></header>
   <p>Choose pictures to embed in this copy. A matching name can update several placements. The original drawing stays unchanged.</p>
   <div class="af-link-row">
     <label>Replace<select id="af-scope">
       <option value="missing">Missing only</option><option value="linked">Missing or linked</option>
       <option value="all">All matching placements</option>
     </select></label>
     <button id="af-match" class="border" type="button">${ico('files')} Match filenames</button>
     <input id="af-match-files" type="file" accept=".jpg,.jpeg,.png,.webp" multiple hidden>
   </div>
   <input type="search" id="af-asset-search" aria-label="Find an image" placeholder="Find an image by name" hidden>
   <div id="af-asset-list"></div>
   <div id="af-asset-status" role="status"></div>
   <footer><button class="border" type="button" data-af-close>Cancel</button>
     <button type="button" id="af-apply-files" class="primary">Update preview</button></footer>`
  const el = (id) => panel.querySelector('#af-' + id)
  const list = el('asset-list'),
    status = el('asset-status'),
    files = el('match-files'),
    scope = el('scope'),
    search = el('asset-search')
  scope.value = initial
  search.hidden = assets.length < 7
  const count = (o) =>
    scope.value === 'all' ? o.uses : scope.value === 'linked' ? o.missing + o.cached : o.missing
  const message = (s, err = false) => {
    status.textContent = s
    status.classList.toggle('error', err)
  }
  function render() {
    const filter = key(search.value.trim())
    const matches = assets.map((o, i) => [o, i]).filter(([o]) => key(o.name).includes(filter))
    list.innerHTML =
      matches
        .slice(0, limit)
        .map(([o, i]) => {
          const picked = draft.get(key(o.name)),
            enabled = count(o)
          const details = [
            o.missing && o.missing + ' missing',
            o.cached && o.cached + ' cached',
            o.embedded && o.embedded + ' embedded',
            o.relinked && o.relinked + ' replaced',
          ]
            .filter(Boolean)
            .join(' · ')
          return `<article class="${picked && enabled ? 'active' : ''}">${picked ? '<img alt="" src="' + picked.src + '">' : '<span>' + ico(o.missing ? 'image-off' : 'image') + '</span>'}
       <div><b title="${esc(o.name)}">${esc(o.name)}</b><small>${esc(details)}</small>
        ${picked ? '<small>' + esc(picked.local || 'Chosen file') + (enabled ? '' : ' · Outside scope') + '</small>' : ''}</div>
       <button type="button" class="border" data-af-pick="${i}" aria-label="Choose a file for ${esc(o.name)}" ${!enabled ? 'disabled' : ''}>${picked ? 'Change' : 'Choose'}</button>
       ${picked ? '<button type="button" data-af-remove="' + i + '" aria-label="Remove replacement for ' + esc(o.name) + '">' + ico('x') + '</button>' : ''}</article>`
        })
        .join('') || '<p>No matching images</p>'
    if (matches.length > limit)
      list.innerHTML += '<button type="button" class="border" data-af-more>Show more</button>'
    const uses = assets.reduce((sum, o) => sum + (draft.has(key(o.name)) ? count(o) : 0), 0)
    el('match').disabled = !assets.some(count)
    el('apply-files').disabled = !uses && !current.resources?.length
    message(
      uses
        ? 'Update ' + uses + (uses === 1 ? ' placement' : ' placements') + ' on the selected pages.'
        : 'Choose PNG, JPEG or WebP files. Each name must be unique.',
    )
    icons()
  }
  const pickedFiles = (map) =>
    [...map.values()].filter((o) => count(refs.get(key(o.name)))).map(({ name, src }) => ({ name, src }))
  function choose(i) {
    if (busy) return
    only = i
    files.multiple = i == null
    files.value = ''
    files.click()
  }
  el('match').onclick = () => choose(null)
  files.onchange = async () => {
    const chosen = [...files.files]
    if (!chosen.length || busy) return
    busy = true
    const saved = only
    try {
      if (chosen.length > 48) throw Error('Choose up to 48 files at once.')
      const next = new Map(draft)
      const seen = new Set()
      scope.disabled = true
      search.disabled = true
      el('match').disabled = true
      let total = 0
      message('Checking pictures…')
      el('apply-files').disabled = true
      for (const file of chosen) {
        const id = key(saved == null ? file.name : assets[saved].name)
        const entry = refs.get(id)
        if (!entry || !count(entry)) continue
        if (seen.has(id)) throw Error('Choose only one replacement for ' + entry.name + '.')
        seen.add(id)
        const mime = /\.png$/i.test(file.name)
          ? 'png'
          : /\.jpe?g$/i.test(file.name)
            ? 'jpeg'
            : /\.webp$/i.test(file.name)
              ? 'webp'
              : ''
        if (!mime || file.size > 12 * 1024 ** 2)
          throw Error('Choose a PNG, JPEG or WebP file up to 12 MiB.')
        if ((total += file.size) > 24 * 1024 ** 2)
          throw Error('Choose at most 24 MiB of pictures at a time.')
        const src = 'data:image/' + mime + ';base64,' + (await LabUI.fileBytes(file))
        if (!panel.open) return
        next.set(id, { name: entry.name, src, local: file.name })
      }
      AffinityDocuments.prepareImages([...next.values()].map(({ name, src }) => ({ name, src })))
      if (!seen.size)
        throw Error('No matching names. Choose an individual replacement or change the scope.')
      draft = next
      render()
      if (seen.size !== chosen.length)
        message('Matched ' + seen.size + ' of ' + chosen.length + ' files. Check the names and scope.')
    } catch (e) {
      render()
      message(e.message, true)
    } finally {
      busy = false
      scope.disabled = false
      search.disabled = false
    }
  }
  list.onclick = (e) => {
    if (busy) return
    const b = e.target.closest('button')
    if (!b) return
    if (b.hasAttribute('data-af-more')) {
      limit += 60
      render()
    }
    if (b.dataset.afPick != null) choose(+b.dataset.afPick)
    if (b.dataset.afRemove != null) {
      draft.delete(key(assets[+b.dataset.afRemove].name))
      render()
    }
  }
  el('apply-files').onclick = () => {
    if (busy) return
    try {
      apply({ resources: pickedFiles(draft), relink: scope.value })
      panel.close()
    } catch (e) {
      message(e.message, true)
    }
  }
  panel.onkeydown = (e) => e.stopPropagation()
  panel.onclose = () => panel.remove()
  for (const b of panel.querySelectorAll('[data-af-close]')) b.onclick = () => panel.close()
  scope.onchange = render
  search.oninput = () => {
    limit = 60
    render()
  }
  document.body.append(panel)
  render()
  panel.showModal()
}
