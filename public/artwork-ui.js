// Saved artwork uses the user's figure store, separate from the browser-only icon database.
const ArtworkUI = (() => {
  const kit = ArtworkKit
  const root = document.createElement('dialog')
  root.id = 'artworkLibrary'
  root.setAttribute('aria-labelledby', 'akHeading')
  document.body.append(root)
  const $a = (s) => root.querySelector(s)
  const mime = 'application/x-cellfolio-artwork'
  let entries = [],
    view = 'all',
    folder = '',
    query = '',
    sort = 'new',
    ticket = 0
  let chosen = new Set()
  const iconButton = (key, icon, label, extra = '', hide = false) =>
    '<button type="button" data-ak="' +
    key +
    '" title="' +
    esc(label) +
    '" aria-label="' +
    esc(label) +
    '" ' +
    extra +
    '>' +
    ico(icon) +
    (hide ? '' : esc(label)) +
    '</button>'
  const renderIcons = (el = root) => lucide.createIcons({ root: el })
  async function api(op, args = {}) {
    const res = await fetch('/api/assets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ op, ...args }),
    })
    const data = await res
      .json()
      .catch(() => ({ error: 'This workspace does not have a saved artwork library.' }))
    if (!res.ok || data.error) throw Error(data.error || 'Could not open the library.')
    return data
  }
  async function all(trash = false) {
    const rows = []
    let cursor
    do {
      const data = await api('list', { cursor, trash })
      rows.push(...data.assets)
      cursor = data.cursor
    } while (cursor)
    return rows
  }
  function notice(msg = '') {
    const el = $a('.akNotice')
    if (!el || !root.open) {
      if (msg) toast(msg)
      return
    }
    el.textContent = msg
    el.hidden = !msg
  }
  function error(e) {
    notice(e.message || 'Could not complete the action.')
  }
  root.addEventListener('keydown', (e) => e.stopPropagation())
  root.addEventListener('close', () => {
    if (root.open) return
    ticket++
    clear(root)
    root.replaceChildren()
    const el = document.querySelector('#assetStrip')
    if (el) panel(el)
  })
  async function preview(el, d) {
    if (!el?.isConnected) return
    try {
      await loadDoc(d)
      if (!el.isConnected) return
      const b = geo.box(d.things),
        m = Math.max(2, 0.09 * Math.max(b.w, b.h))
      const svg = svgDoc(d, false, true).replace(
        /viewBox="[^"]+"/,
        'viewBox="' + [b.x - m, b.y - m, b.w + 2 * m, b.h + 2 * m].join(' ') + '"',
      )
      // Isolated image documents keep gradients and clipping IDs local to the preview.
      const img = new Image()
      const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
      img.onload = img.onerror = () => URL.revokeObjectURL(url)
      img.src = url
      img.alt = ''
      img.draggable = false
      el.replaceChildren(img)
    } catch {
      el.textContent = 'No preview'
    }
  }
  const lazy = new IntersectionObserver(
    (records) => {
      for (const ev of records)
        if (ev.isIntersecting) {
          lazy.unobserve(ev.target)
          queue.push(ev.target)
        }
      start()
    },
    { rootMargin: '140px' },
  )
  const queue = []
  let loading = 0
  function start() {
    while (loading < 3 && queue.length) {
      const el = queue.shift()
      if (!el.isConnected) continue
      loading++
      api('get', { assetId: el.dataset.art })
        .then((r) => preview(el, r.doc))
        .catch(() => {
          el.textContent = 'No preview'
        })
        .finally(() => {
          loading--
          start()
        })
    }
  }
  function observe(scope) {
    for (const el of scope.querySelectorAll('[data-art]')) lazy.observe(el)
  }
  function clear(scope) {
    for (const el of scope.querySelectorAll('[data-art]')) lazy.unobserve(el)
  }
  async function place(assetId, settings = {}) {
    const key = activeDraft,
      board = Artboards.active(doc)
    const { doc: artwork } = await api('get', { assetId })
    await loadDoc(artwork)
    if (key !== activeDraft || board !== Artboards.active(doc) || !home.hidden)
      throw Error('Return to the same artboard to place this artwork.')
    const result = engine.author.edit(doc, [{ op: 'asset', options: { artwork, fit: true, ...settings } }])
    if (root.open) root.close()
    mode = 'select'
    toolbar()
    change(() => {
      doc = result.doc
      sel = result.selection
    })
    toast(artwork.name + ' · ' + sel.length + ' layer' + (sel.length === 1 ? '' : 's') + ' placed')
  }
  async function panel(el) {
    clear(el)
    el.innerHTML =
      '<div class="akRow">' +
      btn('artworkLibrary', 'library-big', 'Saved artwork', 'Browse saved artwork', 'akBrowse') +
      btn('saveArtwork', 'plus', '', 'Save artwork from this selection', 'border') +
      '</div><div class="akRecents"></div>'
    renderIcons(el)
    const list = el.querySelector('.akRecents')
    try {
      const data = await api('list')
      if (!list.isConnected) return
      list.innerHTML = data.assets
        .sort((a, b) => Number(b.favorite) - Number(a.favorite))
        .slice(0, 6)
        .map(
          (r) =>
            '<button draggable="true" data-art="' +
            r.id +
            '" title="' +
            esc(r.name) +
            '" aria-label="Place ' +
            esc(r.name) +
            '"></button>',
        )
        .join('')
      list.ondragstart = (e) => {
        const item = e.target.closest('[data-art]')
        if (!item) return
        e.dataTransfer.setData(mime, item.dataset.art)
        e.dataTransfer.effectAllowed = 'copy'
      }
      list.onclick = (e) => {
        const item = e.target.closest('[data-art]')
        if (item) place(item.dataset.art).catch(error)
      }
      observe(list)
    } catch {
      el.hidden = true
    }
  }
  stage.addEventListener('drop', (e) => {
    const id = e.dataTransfer.getData(mime)
    if (!id) return
    e.preventDefault()
    const [x, y] = pos(e)
    place(id, { x, y }).catch(error)
  })
  function shell(body, compact = false) {
    clear(root)
    root.classList.toggle('akCompact', compact)
    root.onclick = null
    root.onsubmit = null
    root.innerHTML = body + '<div role="status" hidden class="akNotice"></div>'
    renderIcons()
    if (!root.open) root.showModal()
  }
  const head = (title, extra = '') =>
    '<div class="akHeading"><h2 id="akHeading">' +
    esc(title) +
    '</h2>' +
    extra +
    iconButton('close', 'x', 'Close', '', true) +
    '</div>'
  const empty = (text, detail) =>
    '<div class="akEmpty">' +
    ico('library-big') +
    '<b>' +
    esc(text) +
    '</b><span>' +
    esc(detail) +
    '</span></div>'
  const thumb = (r) => '<span class="akThumb" data-art="' + r.id + '"></span>'
  const folders = () =>
    [...new Set(entries.map((r) => r.folder).filter(Boolean))].sort((a, b) => a.localeCompare(b))
  const countText = (r) =>
    r.count + ' layer' + (r.count === 1 ? '' : 's') + (r.includeData ? ' · Sources' : '')
  function card(r) {
    const trash = !!r.trashedAt
    const saved = chosen.has(r.id)
    return (
      '<div class="akCard' +
      (saved ? ' akChosen' : '') +
      '" data-key="' +
      r.id +
      '">' +
      '<button class="akTile" type="button" data-ak="' +
      (trash ? 'restore' : 'place') +
      '" title="' +
      (trash ? 'Restore ' : 'Place ') +
      esc(r.name) +
      '">' +
      thumb(r) +
      '<b class="clip">' +
      esc(r.name) +
      '</b><small class="clip">' +
      esc((r.folder ? r.folder + ' · ' : '') + countText(r)) +
      '</small></button>' +
      (trash
        ? iconButton('restore', 'undo-2', 'Restore', 'class="akEdit"')
        : iconButton(
            'fav',
            'star',
            r.favorite ? 'Remove favorite' : 'Favorite',
            'class="akFav" aria-pressed="' + r.favorite + '"',
            true,
          ) +
          iconButton('details', 'ellipsis', 'Manage ' + r.name, 'class="akEdit"', true) +
          '<input type="checkbox" class="akCheck" title="Select for export" aria-label="Select ' +
          esc(r.name) +
          ' for export" ' +
          (saved ? 'checked' : '') +
          '>') +
      '</div>'
    )
  }
  function nav() {
    const row = (id, icon, label, count, i = null) =>
      '<button type="button" data-ak="' +
      id +
      '" ' +
      (i !== null ? 'data-index="' + i + '"' : '') +
      ' class="' +
      (view === id && (id !== 'folder' || label === folder) ? 'active' : '') +
      '">' +
      ico(icon) +
      '<span class="clip">' +
      esc(label) +
      '</span><small>' +
      count +
      '</small></button>'
    const library = entries.filter((r) => !r.trashedAt)
    $a('.akNav').innerHTML =
      row('all', 'layers', 'All artwork', library.length) +
      row('stars', 'star', 'Favorites', library.filter((r) => r.favorite).length) +
      row('trash', 'trash-2', 'Trash', entries.length - library.length) +
      '<strong>Collections</strong>' +
      row('loose', 'folder-open', 'Unfiled', library.filter((r) => !r.folder).length) +
      folders()
        .map((v, i) => row('folder', 'folder', v, library.filter((r) => r.folder === v).length, i))
        .join('')
    renderIcons($a('.akNav'))
  }
  function visible() {
    const words = query.toLowerCase().split(/\s+/)
    const items = entries.filter(
      (r) =>
        !!r.trashedAt === (view === 'trash') &&
        (view !== 'stars' || r.favorite) &&
        (view !== 'folder' || folder === r.folder) &&
        (view !== 'loose' || !r.folder) &&
        words.every((w) => [r.name, r.folder, ...r.tags].join(' ').toLowerCase().includes(w)),
    )
    return items.sort((a, b) =>
      sort === 'title'
        ? a.name.localeCompare(b.name)
        : sort === 'edited'
          ? b.updated.localeCompare(a.updated)
          : b.created.localeCompare(a.created),
    )
  }
  function foot() {
    const el = $a('.akFoot')
    el.innerHTML = chosen.size
      ? '<b>' +
        chosen.size +
        ' selected</b>' +
        iconButton('clear', 'x', 'Clear') +
        '<span></span>' +
        iconButton('export', 'download', 'Export kit', 'class="primary"')
      : view === 'trash'
        ? 'Restoring an item keeps the original connections inside the artwork.'
        : '<span>Click to place a copy. Use the checkbox to build an export kit.</span>' +
          iconButton('select', 'list-checks', 'Select all', visible().length ? '' : 'disabled')
    renderIcons(el)
  }
  function grid() {
    const list = visible()
    const el = $a('.akGrid')
    clear(el)
    el.innerHTML = list.length
      ? list.map(card).join('')
      : entries.length
        ? empty('No artwork here', 'Try another collection or change your search.')
        : empty('Build your library', 'Save a selection or an entire artboard to use again in any figure.')
    renderIcons(el)
    observe(el)
    foot()
  }
  async function refresh() {
    const token = ++ticket
    const lists = await Promise.all([all(), all(true)])
    if (token !== ticket) return false
    entries = lists.flat()
    const ids = new Set(lists[0].map((r) => r.id))
    chosen = new Set([...chosen].filter((id) => ids.has(id)))
    if (view === 'folder' && !folders().includes(folder)) view = 'all'
    return true
  }
  function library() {
    ticket++
    shell(
      head(
        'Saved artwork',
        iconButton('import', 'upload', 'Import kit') +
          iconButton(
            'save',
            'plus',
            'Save artwork',
            'class="primary" ' + (doc.things.length ? '' : 'disabled'),
          ),
      ) +
        '<div class="akLayout"><section class="akNav"></section><div class="akMain"><div class="akFilters"><input id="akSearch" type="search" aria-label="Find artwork" placeholder="Search artwork, collections and tags"><select id="akSort" aria-label="Sort by"><option value="new">Newest first</option><option value="title">Name</option><option value="edited">Recently edited</option></select></div><div class="akGrid"></div><div class="akFoot"></div></div></div><input hidden type="file" id="akFile" accept=".cfkit,.json">',
    )
    $a('#akSearch').value = query
    $a('#akSearch').oninput = (e) => {
      query = e.target.value
      grid()
    }
    $a('#akSort').value = sort
    $a('#akSort').onchange = (e) => {
      sort = e.target.value
      grid()
    }
    $a('#akFile').onchange = async (e) => {
      const file = e.target.files[0]
      e.target.value = ''
      if (!file) return
      try {
        if (file.size > 128 * 1024 * 1024) throw Error('Choose a smaller kit.')
        const kit = JSON.parse(await file.text())
        const { assets } = await api('import', { kit })
        if (!(await refresh())) return
        view = 'all'
        query = ''
        library()
        notice('Imported ' + assets.length + ' artwork items.')
      } catch (e) {
        error(e)
      }
    }
    nav()
    grid()
    root.onclick = (e) => dispatch(e).catch(error)
  }
  async function dispatch(e) {
    const row = e.target.closest('[data-key]')
    const item = entries.find((r) => r.id === row?.dataset.key)
    if (e.target.matches('.akCheck')) {
      if (e.target.checked) chosen.add(item.id)
      else chosen.delete(item.id)
      row.classList.toggle('akChosen', e.target.checked)
      return foot()
    }
    const b = e.target.closest('[data-ak]')
    if (!b) return
    const action = b.dataset.ak
    notice()
    if (action === 'close') return root.close()
    if (action === 'save') return details()
    if (action === 'details') return details(item)
    if (action === 'import') return $a('#akFile').click()
    if (['all', 'stars', 'trash', 'loose', 'folder'].includes(action)) {
      view = action
      folder = action === 'folder' ? folders()[Number(b.dataset.index)] : ''
      if (view === 'trash') chosen.clear()
      nav()
      return grid()
    }
    if (action === 'select' || action === 'clear') {
      chosen = action === 'select' ? new Set(visible().map((v) => v.id)) : new Set()
      return grid()
    }
    b.disabled = true
    try {
      if (action === 'place') return await place(item.id)
      if (action === 'export') {
        const data = await api('export', { assetIds: [...chosen] })
        download(JSON.stringify(data), 'application/json', 'cfkit', folder || 'Cellfolio artwork')
        return
      }
      if (action === 'fav' || action === 'restore') {
        const q = await api('manage', {
          assetId: item.id,
          action: action === 'fav' ? 'update' : 'restore',
          ...(action === 'fav' ? { favorite: !item.favorite } : {}),
        })
        entries[entries.indexOf(item)] = q
        nav()
        grid()
        if (action === 'restore') notice('Restored “' + item.name + '”.')
      }
    } finally {
      b.disabled = false
    }
  }
  async function details(item = null, direct = false) {
    const create = !item
    if (create && !doc.things.length) throw Error('Draw or select some artwork first.')
    const selected = sel.length > 0
    const source = item ?? {
      name: (sel.length === 1
        ? selectionName(one())
        : selected
          ? 'Selection from ' + doc.name
          : doc.name
      ).slice(0, 80),
      folder: view === 'folder' ? folder : '',
      tags: [],
      favorite: false,
      includeData: false,
    }
    shell(
      head(create ? 'Save artwork' : 'Artwork details') +
        '<form class="akDetails"><div class="akInfo"><div id="akPreview"></div><p id="akCount"></p>' +
        (create
          ? '<label>Artwork<select id="akScope"><option value="selection" ' +
            (selected ? '' : 'disabled') +
            '>Selected layers</option><option value="all" ' +
            (!selected ? 'selected' : '') +
            '>Entire artboard</option></select></label>'
          : '<div class="akRow">' +
            iconButton('duplicate', 'copy-plus', 'Duplicate') +
            iconButton('trash', 'trash-2', 'Move to trash') +
            '</div>') +
        '</div><div class="akFields"><label>Name<input id="akName" maxlength="80" required></label>' +
        '<label>Collection<input id="akFolder" maxlength="64" list="akFolders" placeholder="Unfiled"></label><datalist id="akFolders">' +
        folders()
          .map((s) => '<option value="' + esc(s) + '"></option>')
          .join('') +
        '</datalist>' +
        '<label>Tags<input id="akTags" placeholder="Cells, icons, overview"></label>' +
        '<label class="akTick"><input type="checkbox" id="akStar">Favorite</label>' +
        (create
          ? '<label class="akTick"><input type="checkbox" id="akData">Include editable sources</label><p>Includes all rows in linked sheets, original image stacks and editable protein views. Saved artwork always includes hidden layers, cropped pixels and chart values.</p>'
          : '<p>' +
            (item.includeData
              ? 'Includes editable sources and ' +
                item.sheetCount +
                ' linked worksheet' +
                (item.sheetCount === 1 ? '' : 's') +
                '.'
              : 'Independent copy without source worksheets.') +
            '</p>' +
            '<div class="akRow"><label>Scale (%)<input type="number" id="akScale" min="1" max="2000" step="any" value="100"></label><label>Angle (°)<input type="number" id="akTurn" min="-360" max="360" step="any" value="0"></label></div>' +
            '<div class="akRow"><label class="akTick"><input type="checkbox" id="akGroup" checked>Group</label><label class="akTick"><input type="checkbox" id="akSymbol">As symbol</label></div>') +
        '</div><div class="akDetailFoot">' +
        iconButton('back', direct ? 'x' : 'chevron-left', direct ? 'Cancel' : 'Library') +
        '<span></span>' +
        (!create ? iconButton('insert', 'plus', 'Place copy', 'class="border"') : '') +
        '<button class="primary" type="submit">' +
        (create ? 'Save artwork' : 'Save changes') +
        '</button></div></form>',
      true,
    )
    const form = $a('form')
    $a('#akName').value = source.name
    $a('#akFolder').value = source.folder
    $a('#akTags').value = source.tags.join(', ')
    $a('#akStar').checked = source.favorite
    let snapshot
    function update() {
      try {
        const ids = $a('#akScope').value === 'selection' ? sel : undefined
        snapshot = kit.capture(engine, doc, ids, { name: 'Artwork', includeData: $a('#akData').checked })
        $a('#akCount').textContent =
          countText({ count: snapshot.things.length }) +
          (snapshot.sheets?.length ? ' · ' + snapshot.sheets.length + ' worksheets' : '')
        preview($a('#akPreview'), snapshot)
        notice()
        form.querySelector('[type=submit]').disabled = false
      } catch (e) {
        snapshot = null
        form.querySelector('[type=submit]').disabled = true
        error(e)
      }
    }
    if (create) {
      $a('#akScope').onchange = update
      $a('#akData').onchange = update
      update()
    } else {
      $a('#akCount').textContent = countText(item)
      $a('#akPreview').dataset.art = item.id
      observe(root)
    }
    const fields = () =>
      kit.metadata({
        name: $a('#akName').value,
        folder: $a('#akFolder').value,
        tags: $a('#akTags').value,
        favorite: $a('#akStar').checked,
        includeData: create ? $a('#akData').checked : item.includeData,
      })
    let busy = false
    async function commit(action) {
      if (busy) return
      try {
        if (action === 'insert') {
          const scale = $a('#akScale').valueAsNumber / 100,
            angle = $a('#akTurn').valueAsNumber
          if (!form.reportValidity()) return
          busy = true
          await place(item.id, {
            scale,
            angle,
            fit: false,
            group: $a('#akGroup').checked,
            symbol: $a('#akSymbol').checked,
          })
          return
        }
        busy = true
        const info = action === 'update' ? fields() : {}
        if (create && !snapshot) return
        const record = create
          ? await api('save', { ...info, doc: snapshot })
          : await api('manage', { assetId: item.id, action, ...info })
        if (!form.isConnected) return
        if (direct) {
          root.close()
          toast('Saved “' + record.name + '” to My icons')
          return
        }
        if (!(await refresh())) return
        if (action !== 'trash') {
          view = 'all'
          query = ''
          sort = 'edited'
        }
        library()
        if (action === 'trash') notice('Moved “' + record.name + '” to Trash.')
      } catch (e) {
        error(e)
      } finally {
        busy = false
      }
    }
    root.onclick = (e) => {
      const action = e.target.closest('[data-ak]')?.dataset.ak
      if (action === 'close' || (action === 'back' && direct)) root.close()
      else if (action === 'back') library()
      else if (['trash', 'insert', 'duplicate'].includes(action)) commit(action)
    }
    form.onsubmit = (e) => {
      e.preventDefault()
      commit('update')
    }
    $a('#akName').select()
  }
  async function open(save = false) {
    try {
      view = 'all'
      query = ''
      folder = ''
      chosen.clear()
      if (!(await refresh())) return
      if (save) await details(null, true)
      else library()
    } catch (e) {
      error(e)
    }
  }
  return { all, place, panel, open }
})()
acts.artworkLibrary = () => ArtworkUI.open()
acts.saveArtwork = () => ArtworkUI.open(true)
