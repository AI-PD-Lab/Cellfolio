// Saved projects are organized in the shared project store. Device drafts and
// their labels stay in IndexedDB. A local timestamp drives Last opened.
const HomeLibrary = (() => {
  const S = ProjectShelf
  const localKey = 'internal:project-shelf:1'
  const none = () => ({ items: {}, opened: {} })
  const colors = ['#7354d9', '#326dcc', '#168881', '#547d37', '#c57c26', '#c45951', '#af4887', '#636b82']
  const state = { scope: 'all', folder: null, tag: '', source: 'all', recursive: true }
  const selected = new Set()
  let style = localStorage.cfProjectView === 'list' ? 'list' : 'grid'
  let treeById = new Map()
  let opened = {},
    index = S.empty(),
    online = false,
    records = [],
    shown = [],
    render = null,
    mode = false,
    last = '',
    payload = null,
    mobileOpen = false,
    busy = false
  const node = (k) => document.getElementById(k)
  const button = (act, icon, label, attr = '', cls = '') =>
    '<button type="button" class="' +
    cls +
    '" data-lib="' +
    act +
    '" ' +
    attr +
    '>' +
    (icon ? ico(icon) : '') +
    esc(label) +
    '</button>'
  const iconButton = (act, icon, name, attr = '', cls = '') =>
    button(act, icon, '', 'aria-label="' + esc(name) + '" title="' + esc(name) + '" ' + attr, cls)
  const get = (id) => records.find((r) => r.id === id)
  const favorite = (r) => !!S.from(index, r.id).favorite
  const plus = (n, label) => n + ' ' + label + (n === 1 ? '' : 's')
  const names = (a) => a.map((v) => v.name).join(' / ')
  const sort = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
  const options = (chosen, exclude, root = 'Unfiled') => {
    const tree = S.paths(index)
    const opts = [...tree]
      .filter(([, path]) => !exclude || !path.some((f) => f.id === exclude))
      .map(([id, path]) => ({ id, name: names(path) }))
      .sort(sort)
    return [{ id: '', name: root }, ...opts]
      .map(
        (o) =>
          '<option value="' +
          o.id +
          '"' +
          (o.id === chosen ? ' selected' : '') +
          '>' +
          esc(o.name) +
          '</option>',
      )
      .join('')
  }
  const request = (body) =>
    requestProject(
      '?library=1',
      body
        ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
        : {},
    )
  async function local(fn) {
    const store = await db()
    return new Promise((resolve, reject) => {
      const tx = store.transaction('docs', fn ? 'readwrite' : 'readonly')
      const table = tx.objectStore('docs'),
        q = table.get(localKey)
      let next
      q.onsuccess = () => {
        next = q.result || none()
        if (fn) {
          try {
            fn(next)
            table.put(next, localKey)
          } catch (e) {
            reject(e)
            tx.abort()
          }
        }
      }
      tx.oncomplete = () => resolve(next)
      tx.onabort = tx.onerror = () =>
        reject(Error('Could not update draft organization. Check device storage.'))
    })
  }
  function reset() {
    selected.clear()
    mode = false
    last = ''
    payload = null
  }
  function leave() {
    reset()
    render = null
    shown = []
    records = []
    mobileOpen = false
    home.onclick = home.ondragover = home.ondragleave = home.ondrop = home.ondragend = null
  }
  async function start(list, repaint, token) {
    reset()
    const [user, personal] = await Promise.all([request().catch(() => null), local().catch(() => none())])
    if (token !== homeRun) return
    records = list
    render = repaint
    online = !!user
    const saved = S.normalize(user || S.empty())
    const folders = S.folderMap(saved)
    opened = personal.opened || {}
    const items = { ...saved.items }
    for (const r of list) {
      if (!isDraft(r)) continue
      const value = personal.items[r.id]
      if (value) items[r.id] = { ...value, folder: folders.has(value.folder) ? value.folder : null }
    }
    index = S.normalize({ ...saved, items })
    if (state.folder && !folders.has(state.folder)) Object.assign(state, { scope: 'all', folder: null })
    home.onclick = (e) => {
      const b = e.target.closest('[data-lib]')
      if (b && !b.disabled) {
        e.stopPropagation()
        action(b.dataset.lib, b)
      }
    }
    home.ondragover = dragover
    home.ondragleave = (e) => {
      const t = e.target.closest('[data-drop]')
      if (t && !t.contains(e.relatedTarget)) t.classList.remove('lib-hover')
    }
    home.ondrop = drop
    home.ondragend = stopDrag
    node('libSource').onchange = (e) => {
      state.source = e.target.value
      reset()
      render()
    }
    node('libSource').value = state.source
  }
  function init() {
    return '<div id="libArea"><div id="libNav"></div><div id="libContent"><div id="libTop"></div><div id="libActions"></div><div id="cards"></div><div id="starterRow"></div></div></div>'
  }
  const controls = () =>
    '<select id="libSource" aria-label="Filter by storage"><option value="all">All locations</option><option value="local">Drafts</option><option value="saved">Saved projects</option></select><div id="libStyle">' +
    iconButton('grid', 'layout-grid', 'Thumbnail view') +
    iconButton('list', 'list', 'List view') +
    '</div>'
  function bind() {
    node('libNew').onclick = () => folderDialog()
  }
  function filter(list, query, templates, trash) {
    if (templates) return list.filter((r) => r.name.toLowerCase().includes(query.toLowerCase().trim()))
    const search = query
      .trim()
      .replace(/[\x00-\x1f\x7f]/g, ' ')
      .slice(0, 300)
      .trim()
    const a = { search }
    if (!trash) {
      if (state.scope === 'unfiled') a.folder = null
      else if (state.scope === 'favorites') a.favorite = true
      else if (state.scope === 'folder') {
        a.folder = state.folder
        a.recursive = state.recursive
      }
      if (state.tag) a.tag = state.tag
    }
    const matches = S.matcher(index, a)
    return list.filter(
      (r) => (state.source === 'all' || isDraft(r) === (state.source === 'local')) && matches(r),
    )
  }
  function navigation() {
    const available = records.filter((r) => !r.trashedAt)
    const tree = S.paths(index),
      folders = new Map(),
      counts = new Map(),
      labels = new Map()
    let favorites = 0,
      loose = 0
    for (const f of index.folders) {
      if (!folders.has(f.parent)) folders.set(f.parent, [])
      folders.get(f.parent).push(f)
    }
    for (const r of available) {
      const meta = S.from(index, r.id)
      if (meta.favorite) favorites++
      if (!meta.folder) loose++
      for (const f of tree.get(meta.folder) || []) counts.set(f.id, (counts.get(f.id) || 0) + 1)
      for (const word of meta.tags || []) {
        const key = word.toLowerCase()
        if (!labels.has(key)) labels.set(key, { name: word, count: 0 })
        labels.get(key).count++
      }
    }
    const group = (key, label, icon, num, props = '') =>
      '<button data-lib="' +
      key +
      '" class="lib-link' +
      (state.scope === key ? ' selected' : '') +
      '" ' +
      props +
      '>' +
      ico(icon) +
      '<span>' +
      esc(label) +
      '</span><small>' +
      num +
      '</small></button>'
    const branch = (parent, depth = 0) =>
      (folders.get(parent) || [])
        .sort(sort)
        .map((f) => {
          const active = state.folder === f.id
          const url = 'data-dir="' + f.id + '"'
          return (
            '<div class="lib-folder-row' +
            (active ? ' selected' : '') +
            '" data-drop="' +
            f.id +
            '" draggable="true" data-dir="' +
            f.id +
            '" style="--level:' +
            Math.min(5, depth) +
            ';--folder:' +
            f.color +
            '">' +
            '<button class="lib-link" data-lib="folder" ' +
            url +
            ' title="' +
            esc(names(tree.get(f.id))) +
            '">' +
            ico(active ? 'folder-open' : 'folder') +
            '<span>' +
            esc(f.name) +
            '</span><small>' +
            (counts.get(f.id) || 0) +
            '</small></button>' +
            iconButton('edit-folder', 'ellipsis', 'Edit ' + f.name, url) +
            '</div>' +
            branch(f.id, depth + 1)
          )
        })
        .join('')
    const favoriteTabs =
      group('all', 'All figures', 'layers', available.length) +
      group('favorites', 'Favorites', 'star', favorites, 'data-drop="star"') +
      group('unfiled', 'Unfiled', 'inbox', loose, 'data-drop="root"')
    const groupTitle = (t, extra = '') =>
      '<div class="lib-nav-title"><strong>' + t + '</strong>' + extra + '</div>'
    const keys = [...labels.values()].sort(sort)
    const nav = node('libNav'),
      y = nav.scrollTop
    nav.innerHTML =
      favoriteTabs +
      groupTitle('Folders', online ? iconButton('new-folder', 'folder-plus', 'Create a folder') : '') +
      (index.folders.length
        ? branch(null)
        : '<p>' +
          (online
            ? 'Drag figures into folders or use the menu on a figure.'
            : 'Saved folders are unavailable.') +
          '</p>') +
      (keys.length
        ? groupTitle('Labels', state.tag ? iconButton('clear-tag', 'x', 'Clear label filter') : '') +
          '<div class="lib-tags">' +
          keys
            .map((t) =>
              button(
                'tag',
                null,
                t.name,
                'data-tag="' + esc(t.name) + '" title="' + esc(plus(t.count, 'figure')) + '"',
                state.tag === t.name ? 'selected' : '',
              ),
            )
            .join('') +
          '</div>'
        : '')
    nav.scrollTop = y
    for (const el of nav.querySelectorAll('.lib-folder-row'))
      el.ondragstart = (e) => beginDrag(e, { folder: el.dataset.dir })
  }
  function paint(list, templates, trash) {
    treeById = S.paths(index)
    shown = list
    for (const id of selected) if (!list.some((r) => r.id === id)) selected.delete(id)
    const none = trash || templates
    node('libArea').classList.toggle('no-nav', none)
    node('libArea').classList.toggle('show-nav', mobileOpen)
    node('libSource').hidden = templates
    node('libNew').hidden = none || !online
    node('libStyle').hidden = templates
    for (const b of node('libStyle').children) b.classList.toggle('selected', b.dataset.lib === style)
    node('cards').classList.toggle('lib-list', !templates && style === 'list')
    if (!none) navigation()
    else node('libNav').replaceChildren()
    const crumb = () => {
      if (trash) return '<strong>Trash</strong>'
      const tree = S.paths(index)
      const active = tree.get(state.folder) || []
      const label = {
        all: 'All figures',
        favorites: 'Favorites',
        unfiled: 'Unfiled',
        folder: 'All figures',
      }[state.scope]
      return (
        iconButton('nav', 'panel-left', 'Show folders', '', 'lib-nav-toggle') +
        button('all', null, label, '', 'lib-root') +
        active
          .map(
            (f) =>
              ico('chevron-right') +
              button('folder', null, f.name, 'data-dir="' + f.id + '" data-drop="' + f.id + '"'),
          )
          .join('') +
        (state.tag ? button('clear-tag', 'x', state.tag, '', 'lib-label-active') : '')
      )
    }
    const top = node('libTop')
    top.hidden = templates
    if (!templates)
      top.innerHTML =
        '<div class="lib-crumb">' +
        crumb() +
        '</div><span class="lib-total">' +
        plus(list.length, 'figure') +
        '</span><div class="spacer"></div>' +
        (state.folder && !trash
          ? button(
              'recursive',
              state.recursive ? 'check-square' : 'square',
              'Subfolders',
              'title="Include subfolders"',
              'lib-sub',
            ) + iconButton('new-folder', 'folder-plus', 'New subfolder')
          : '') +
        button('select', mode ? 'x' : 'list-checks', mode ? 'Done' : 'Select', '', 'lib-start')
    selectionBar()
  }
  function selectionBar() {
    node('libArea').classList.toggle('selecting', mode)
    const list = shown.filter((r) => selected.has(r.id))
    const all = list.length === shown.length && list.length > 0
    const trash = homeMode === 'trash'
    const favoriteAll = list.every(favorite)
    const bar = node('libActions')
    bar.hidden = !mode || homeMode === 'templates'
    if (!bar.hidden) {
      bar.innerHTML =
        '<strong>' +
        selected.size +
        ' selected</strong>' +
        button('check-all', all ? 'square' : 'list-checks', all ? 'Clear' : 'Select all') +
        (selected.size
          ? '<div class="spacer"></div>' +
            (trash
              ? button('restore', 'rotate-ccw', 'Restore')
              : button('organize', 'folder', 'Organize') +
                iconButton(
                  'favorite',
                  'star',
                  favoriteAll ? 'Remove favorites' : 'Add favorites',
                  '',
                  favoriteAll ? 'lib-starred' : '',
                ) +
                iconButton('duplicate', 'copy', 'Duplicate')) +
            iconButton('archive', 'download', 'Download projects') +
            (!trash ? iconButton('trash', 'trash-2', 'Move to Trash') : '')
          : '') +
        iconButton('end', 'x', 'End selection')
    }
    for (const el of node('cards').querySelectorAll('[data-figure-id]')) {
      const on = selected.has(el.dataset.figureId)
      el.classList.toggle('lib-checked', on)
      el.querySelector('.lib-check')?.setAttribute('aria-pressed', String(on))
    }
    const start = node('libTop').querySelector('[data-lib="select"]')
    if (start) start.innerHTML = ico(mode ? 'x' : 'list-checks') + (mode ? 'Done' : 'Select')
    icons()
  }
  function select(r, range = false) {
    mode = true
    const a = shown.findIndex((o) => o.id === last),
      b = shown.indexOf(r)
    if (range && a >= 0 && b >= 0) {
      for (const t of shown.slice(Math.min(a, b), Math.max(a, b) + 1)) selected.add(t.id)
    } else if (selected.has(r.id)) selected.delete(r.id)
    else selected.add(r.id)
    if (selected.size > 500) {
      for (const id of [...selected].slice(500)) selected.delete(id)
      toast('Select up to 500 projects at a time.')
    }
    last = r.id
    selectionBar()
  }
  function decorate(wrap, card, r) {
    const meta = S.from(index, r.id)
    const id = r.id
    if (!r.trashedAt) {
      wrap.draggable = true
      wrap.ondragstart = (e) =>
        beginDrag(e, { records: selected.has(id) ? shown.filter((t) => selected.has(t.id)) : [r] })
    }
    const original = card.onclick
    card.onclick = async (e) => {
      if (mode || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) {
        e.preventDefault()
        return select(r, e.shiftKey)
      }
      if (!r.trashedAt) mark(r.id)
      return original(e)
    }
    const check = document.createElement('button')
    check.className = 'lib-check'
    check.innerHTML = ico('check')
    check.title = 'Select ' + r.name
    check.setAttribute('aria-label', check.title)
    check.setAttribute('aria-pressed', String(selected.has(id)))
    check.onclick = (e) => select(r, e.shiftKey)
    wrap.classList.toggle('lib-checked', selected.has(id))
    wrap.append(check)
    if (r.trashedAt) return
    const star = document.createElement('button')
    star.className = 'lib-star' + (meta.favorite ? ' lib-starred' : '')
    star.setAttribute('aria-pressed', String(!!meta.favorite))
    star.title = meta.favorite ? 'Remove favorite' : 'Add to favorites'
    star.setAttribute('aria-label', star.title + ' · ' + r.name)
    star.innerHTML = ico('star')
    star.onclick = () => update([r], { favorite: !meta.favorite })
    wrap.append(star)
    const path = treeById.get(meta.folder)
    const trail = path ? names(path) : ''
    const summary = [...(path ? [path.at(-1).name] : []), ...(meta.tags || [])].join(' · ')
    if (summary) {
      const label = document.createElement('span')
      label.className = 'lib-meta'
      label.textContent = summary
      label.title = [trail, ...(meta.tags || [])].filter(Boolean).join(' · ')
      card.querySelector('.cardLabel').append(label)
      wrap.classList.add('lib-labeled')
    }
  }
  function beginDrag(e, source) {
    if (busy || !e.dataTransfer) return e.preventDefault()
    payload = source
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('application/x-cellfolio-selection', 'selection')
    node('libArea').classList.add('lib-dragging')
  }
  function stopDrag() {
    payload = null
    node('libArea')?.classList.remove('lib-dragging')
    for (const v of home.querySelectorAll('.lib-hover')) v.classList.remove('lib-hover')
  }
  function dragover(e) {
    const t = e.target.closest('[data-drop]')
    if (!payload || !t || (payload.folder && ['star', payload.folder].includes(t.dataset.drop))) return
    e.preventDefault()
    e.stopPropagation()
    e.dataTransfer.dropEffect = 'move'
    t.classList.add('lib-hover')
  }
  function drop(e) {
    if (!payload) return
    e.preventDefault()
    e.stopPropagation()
    const dest = e.target.closest('[data-drop]')?.dataset.drop
    const pending = payload
    stopDrag()
    if (!dest) return
    const folder = dest === 'root' ? null : dest
    if (pending.records) update(pending.records, dest === 'star' ? { favorite: true } : { folder })
    else if (dest !== 'star' && dest !== pending.folder)
      applyFolder({ action: 'update', id: pending.folder, parent: folder })
  }
  async function withBusy(fn) {
    if (busy || workingOnFigure) return
    busy = true
    home.inert = true
    try {
      await fn()
    } catch (e) {
      toast(e.message || 'Unable to update the workspace. Try refreshing the gallery.')
    } finally {
      home.inert = false
      busy = false
    }
  }
  function setState(next) {
    const folders = S.folderMap(next)
    if (!folders.has(state.folder) && state.folder) Object.assign(state, { scope: 'all', folder: null })
    index = next
  }
  async function changeLibrary(list, changes) {
    const draft = list.filter(isDraft).map((r) => r.id)
    const ids = list.filter((r) => !isDraft(r)).map((r) => r.id)
    const input = { action: 'organize', revision: index.revision, ...changes }
    const planned = S.apply(index, { ...input, ids: [...ids, ...draft] })
    let shared
    if (ids.length) shared = await request({ ...input, ids })
    if (draft.length) {
      try {
        await local((s) => {
          for (const key of draft) {
            if (planned.items[key]) s.items[key] = planned.items[key]
            else delete s.items[key]
          }
        })
      } catch (e) {
        if (shared)
          throw Error('Saved projects were updated. Draft labels could not be saved. Refresh and retry.')
        throw e
      }
    }
    planned.revision = shared?.revision ?? index.revision
    setState(planned)
    if (
      state.tag &&
      !records.some(
        (r) =>
          !r.trashedAt &&
          S.from(index, r.id).tags?.some((t) => t.toLowerCase() === state.tag.toLowerCase()),
      )
    )
      state.tag = ''
  }
  async function update(list, changes) {
    return withBusy(async () => {
      await changeLibrary(list, changes)
      reset()
      render?.()
      if (list.length > 1) toast(plus(list.length, 'figure') + ' updated')
    })
  }
  function arrange(list) {
    if (!list.length) return
    const one = list.length === 1
    const values = list.map((r) => S.from(index, r.id))
    const common = values.every((v) => v.folder === values[0].folder)
    const picked = common ? values[0].folder || '' : '*'
    const sameLabels = values.every(
      (v) => JSON.stringify(v.tags || []) === JSON.stringify(values[0].tags || []),
    )
    const labels = one || sameLabels ? (values[0].tags || []).join(', ') : ''
    const choices = options(picked)
    modal(
      one ? 'Organize figure' : 'Organize ' + plus(list.length, 'figure'),
      '<p class="lib-note">' +
        esc(one ? list[0].name : 'Changes apply to every selected figure.') +
        '</p>' +
        '<label>Folder<select id="libTarget">' +
        (!common ? '<option value="*">Keep current folders</option>' : '') +
        choices +
        '</select></label>' +
        (!one
          ? '<label>Labels<select id="libTagMode"><option value="addTags">Add to existing labels</option><option value="removeTags">Remove these labels</option><option value="tags">Replace all labels</option></select></label>'
          : '') +
        '<label>' +
        (one ? 'Labels' : 'Label names') +
        '<input autocomplete="off" id="libTags" placeholder="Separate with commas" value="' +
        esc(one ? labels : '') +
        '" maxlength="880"></label>' +
        '<div class="lib-tag-choices"></div>' +
        (one
          ? '<label class="lib-star-check"><input id="libFavorite" type="checkbox" ' +
            (values[0].favorite ? 'checked' : '') +
            '>Favorite</label>'
          : '') +
        '<p class="lib-error" role="alert"></p>',
      'Apply changes',
      () => {},
    )
    const tags = node('libTags')
    const read = () =>
      tags.value
        .split(/[,;]/)
        .map((v) => v.trim())
        .filter(Boolean)
    const box = dialog.querySelector('.lib-tag-choices')
    for (const t of S.overview(index).tags.slice(0, 25)) {
      const token = document.createElement('button')
      token.textContent = t.name
      token.type = 'button'
      token.onclick = () => {
        const l = read()
        tags.value = (l.includes(t.name) ? l.filter((k) => k !== t.name) : l.concat(t.name)).join(', ')
      }
      box.append(token)
    }
    dialog.querySelector('form').onsubmit = (e) => {
      e.preventDefault()
      try {
        const chosen = node('libTarget').value
        const input = {}
        if (chosen !== '*') input.folder = chosen || null
        if (one) input.favorite = node('libFavorite').checked
        const op = one ? 'tags' : node('libTagMode').value
        if (read().length || op === 'tags') input[op] = S.tags(read())
        dialog.close()
        if (Object.keys(input).length) update(list, input)
      } catch (e) {
        dialog.querySelector('.lib-error').textContent = e.message
      }
    }
  }
  async function applyFolder(input) {
    return withBusy(async () => {
      const before = index
      const next = S.apply(index, input)
      const saved = await request({ ...input, revision: index.revision })
      next.revision = saved.revision
      setState(next)
      if (input.action === 'remove') {
        const f = before.folders.find((f) => f.id === input.id)
        await local((data) => {
          for (const meta of Object.values(data.items)) if (meta.folder === f.id) meta.folder = f.parent
        })
      }
      if (input.action === 'create') {
        Object.assign(state, { scope: 'folder', folder: input.id, tag: '', source: 'all' })
        node('libSource').value = 'all'
        searchFigures = node('findFigure').value = ''
      }
      reset()
      render?.()
    })
  }
  function removeFolder(f) {
    const parent = index.folders.find((t) => t.id === f.parent)
    modal(
      'Remove folder?',
      '<p class="lib-note">Figures and subfolders in <b>' +
        esc(f.name) +
        '</b> will move to ' +
        (parent ? '“' + esc(parent.name) + '”' : 'the top level') +
        '. All figures will be kept.</p>',
      'Remove folder',
      () => applyFolder({ action: 'remove', id: f.id }),
    )
  }
  function folderDialog(k, parent = null) {
    if (!online) return toast('Refresh to reconnect to saved projects.')
    const f = k && index.folders.find((t) => t.id === k)
    const color = f?.color || colors[0]
    modal(
      f ? 'Edit folder' : 'New folder',
      '<label>Folder name<input id="libName" required maxlength="60" autocomplete="off" autofocus value="' +
        esc(f?.name || '') +
        '"></label>' +
        '<label>Inside<select id="libParent">' +
        options(f?.parent || parent, k, 'Top level') +
        '</select></label>' +
        '<fieldset id="libColors"><legend>Color</legend>' +
        [...new Set([...colors, color])]
          .map(
            (c) =>
              '<label title="' +
              c +
              '"><input type="radio" name="color" value="' +
              c +
              '" aria-label="' +
              c +
              '" ' +
              (color === c ? 'checked' : '') +
              '><span style="background:' +
              c +
              '"></span></label>',
          )
          .join('') +
        '</fieldset>' +
        (f
          ? '<div class="lib-footer">' +
            button('sub', 'folder-plus', 'New subfolder') +
            button('remove', 'trash-2', 'Remove') +
            '</div>'
          : '') +
        '<p class="lib-error" role="alert"></p>',
      f ? 'Save changes' : 'Create folder',
      () => {},
    )
    const name = node('libName')
    name.select()
    if (f) {
      dialog.querySelector('[data-lib="sub"]').onclick = () => {
        dialog.close()
        folderDialog(null, f.id)
      }
      dialog.querySelector('[data-lib="remove"]').onclick = () => {
        dialog.close()
        removeFolder(f)
      }
    }
    dialog.querySelector('form').onsubmit = (e) => {
      e.preventDefault()
      try {
        const a = {
          action: f ? 'update' : 'create',
          id: k || id(),
          name: name.value,
          parent: node('libParent').value || null,
          color: dialog.querySelector('input[name=color]:checked').value,
        }
        S.apply(index, a)
        dialog.close()
        applyFolder(a)
      } catch (e) {
        dialog.querySelector('.lib-error').textContent = e.message
      }
    }
  }
  async function archive(list) {
    const entries = Object.create(null)
    let total = 0
    const encoder = new TextEncoder()
    for (const [i, r] of list.entries()) {
      const figure = await getFigure(r)
      const key =
        String(i + 1).padStart(3, '0') +
        ' ' +
        r.name
          .normalize()
          .replace(/[\\/:?*"<>|\x00-\x1f\x7f]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 55)
      const bytes = encoder.encode(JSON.stringify(figure))
      total += bytes.length
      if (total > 140 * 1024 * 1024)
        throw Error('Choose a smaller set. Each download supports 140 MiB before compression.')
      entries[key + '.cellfolio'] = bytes
    }
    download(CellfolioZip.zipSync(entries, { level: 3 }), 'application/zip', 'zip', 'Cellfolio projects')
  }
  async function batch(list, op) {
    return withBusy(async () => {
      if (op === 'archive') return archive(list)
      let done = 0
      const names = records.slice()
      let message = ''
      try {
        for (const r of list) {
          const name = op === 'duplicate' ? nextCopyName(r.name, names) : undefined
          if (name) names.push({ name })
          await manageFigure(r, op, name)
          done++
        }
      } catch (e) {
        message = e.message
      }
      reset()
      if (!home.hidden) await showHome()
      toast(
        message
          ? done + ' of ' + list.length + ' completed. ' + message
          : plus(done, 'figure') +
              { trash: ' moved to Trash', restore: ' restored', duplicate: ' duplicated' }[op],
      )
    })
  }
  function action(k, b) {
    if (busy) return
    const list = shown.filter((r) => selected.has(r.id))
    const resetFilter = () => {
      searchFigures = node('findFigure').value = ''
      reset()
    }
    if (k === 'grid' || k === 'list') {
      style = k
      try {
        localStorage.cfProjectView = style
      } catch {}
    } else if (k === 'nav') mobileOpen = !mobileOpen
    else if (k === 'select' || k === 'end') {
      if (mode) reset()
      else mode = true
      return selectionBar()
    } else if (k === 'check-all') {
      if (selected.size === shown.length) selected.clear()
      else for (const r of shown.slice(0, 500)) selected.add(r.id)
      if (shown.length > 500) toast('Select up to 500 projects at a time.')
      return selectionBar()
    } else if (k === 'favorite') return update(list, { favorite: !list.every(favorite) })
    else if (k === 'organize') return arrange(list)
    else if (k === 'new-folder') return folderDialog(null, state.folder)
    else if (k === 'edit-folder') return folderDialog(b.dataset.dir)
    else if (k === 'recursive') state.recursive = !state.recursive
    else if (k === 'tag') state.tag = state.tag === b.dataset.tag ? '' : b.dataset.tag
    else if (k === 'clear-tag') state.tag = ''
    else if (k === 'trash')
      return modal(
        'Move ' + plus(list.length, 'figure') + ' to Trash?',
        '<p class="lib-note">You can restore these figures from Trash at any time.</p>',
        'Move to Trash',
        () => batch(list, k),
      )
    else if (['archive', 'duplicate', 'restore'].includes(k)) return batch(list, k)
    else if (['all', 'favorites', 'unfiled', 'folder'].includes(k)) {
      resetFilter()
      state.scope = k
      state.folder = k === 'folder' ? b.dataset.dir : null
      state.tag = ''
      state.source = 'all'
      node('libSource').value = 'all'
      mobileOpen = false
    }
    render?.()
  }
  function escape() {
    if (mode) {
      reset()
      selectionBar()
      return true
    }
    if (mobileOpen) {
      mobileOpen = false
      render?.()
      return true
    }
    return false
  }
  function mark(k) {
    opened[k] = Date.now()
    local((s) => {
      s.opened[k] = opened[k]
    }).catch(() => {})
  }
  async function inherit(source, dest) {
    const info = S.from(index, source)
    if (!info.folder && !info.tags?.length) return
    const metadata = {
      ...(info.folder ? { folder: info.folder } : {}),
      ...(info.tags ? { tags: info.tags } : {}),
    }
    if (/^\d{13}-/.test(dest)) await request({ action: 'organize', ids: [dest], ...metadata })
    else
      await local((s) => {
        s.items[dest] = metadata
      })
    index.items[dest] = metadata
  }
  return {
    start,
    leave,
    paint,
    filter,
    init,
    controls,
    bind,
    decorate,
    arrange,
    reset,
    escape,
    inherit,
    canInherit: (k) => {
      const meta = S.from(index, k)
      return !!(meta.folder || meta.tags?.length)
    },
    mark,
    lastOpened: (r) => opened[r.id] || 0,
    focused: () => state.scope !== 'all' || state.tag || state.source !== 'all',
  }
})()
