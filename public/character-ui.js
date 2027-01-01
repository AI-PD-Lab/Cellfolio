// Shared by on-canvas editing and Text studio. Keep the target selection in
// the caller so searching, preview and cancel never rewrite the live story.
const CharacterPicker = (() => {
  const C = CharacterCatalog
  const storeKey = 'cellfolio.characterPicker.v1'
  const faces = TypeLayout.fonts
  const memory = { saved: [], recent: [] }
  function load() {
    try {
      const v = JSON.parse(localStorage.getItem(storeKey) || '{}')
      for (const k of ['saved', 'recent'])
        if (Array.isArray(v[k]))
          memory[k] = [...new Set(v[k].filter((x) => typeof x === 'string' && C.get(x)))].slice(0, 120)
    } catch {}
  }
  function persist() {
    try {
      localStorage.setItem(storeKey, JSON.stringify(memory))
    } catch {}
  }
  function drawing(item, font, bold) {
    if (!item.text.trim()) return '<span class="cp-space" aria-hidden="true">␣</span>'
    const parts = []
    let x = 0
    for (const ch of item.text) {
      const preferred = font === 'any' ? 'sans' : font
      const name = C.faceOf(ch, preferred, bold)
      const key = (name || C.faceOf(ch, preferred, false) || 'sans') + (name && bold ? 1 : 0)
      const data = Letterforms(key),
        g = data.body[ch]
      if (!g) return esc(item.text)
      if (g[1])
        parts.push(
          `<path d="${g[1]}" transform="translate(${x} 0) scale(${1 / data.units} ${-1 / data.units})"/>`,
        )
      x += g[0] / data.units
    }
    const w = Math.max(x + 0.32, 1.35)
    return `<svg aria-hidden="true" focusable="false" viewBox="${-(w - x) / 2} -1.12 ${w} 1.53">${parts.join('')}</svg>`
  }
  function open({ font = 'sans', bold = false, remaining = 4000, onInsert, onCancel }) {
    if (document.getElementById('charPicker')) return
    load()
    const dialog = document.createElement('dialog')
    dialog.id = 'charPicker'
    dialog.setAttribute('aria-labelledby', 'cpTitle')
    dialog.innerHTML = `<div class="cp-body">
    <div class="cp-top"><h2 id="cpTitle">Insert symbol</h2><button type="button" class="cp-icon" data-cp="cancel" aria-label="Close">${ico('x')}</button></div>
    <div class="cp-tools">
      <label class="cp-search">${ico('search')}<input type="search" placeholder="Search alpha, ±, micrometre, U+03B1…" id="cpQuery" aria-label="Find a character or unit" autocomplete="off" spellcheck="false" autofocus></label>
      <select aria-label="Category" id="cpCategory">${['all', ...Object.keys(C.groups).filter((k) => k !== 'all')].map((k) => '<option value="' + k + '">' + esc(C.groups[k]) + '</option>').join('')}</select>
    </div>
    <div class="cp-filters">
      <div role="group" aria-label="Character collection" class="cp-set">
        <button type="button" data-collection="all">Browse</button><button type="button" data-collection="saved">${ico('star')}Favorites</button><button type="button" data-collection="recent">Recent</button>
      </div>
      <div class="cp-face">
        <select id="cpFont" aria-label="Show supported typeface">
         <option value="any">All typefaces</option>
         ${C.fonts.map((k) => '<option value="' + k + '">' + esc(faces[k]) + '</option>').join('')}
        </select>
        <button type="button" data-cp="bold" class="cp-icon" aria-label="Preview bold" title="Preview bold">${ico('bold')}</button>
      </div>
    </div>
    <div class="cp-main">
      <div class="cp-result">
        <div id="cpGrid" role="listbox" aria-label="Characters and units"></div>
        <div class="cp-pages">
          <span id="cpCount" role="status"></span>
          <button type="button" class="cp-icon" data-cp="previous" title="Previous page" aria-label="Previous page">${ico('chevron-left')}</button>
          <button type="button" class="cp-icon" data-cp="next" title="Next page" aria-label="Next page">${ico('chevron-right')}</button>
        </div>
      </div>
      <div class="cp-details">
        <div id="cpGlyph" aria-hidden="true"></div>
        <div class="cp-name">
          <b id="cpName"></b><span id="cpCode"></span>
          <span id="cpFace"></span>
        </div>
        <button type="button" id="cpStar" data-cp="star" aria-label="Favorite symbol" title="Favorite symbol">${ico('star')}<span>Favorite</span></button>
      </div>
    </div>
    <div class="cp-actions"><span role="status" id="cpHint"></span>
      <button type="button" data-cp="cancel" class="border">Cancel</button>
      <button type="button" id="cpInsert" data-cp="insert" class="primary">Insert</button>
    </div>
   </div>`
    const el = (id) => dialog.querySelector('#cp' + id)
    const cmd = (k) => dialog.querySelector('[data-cp="' + k + '"]')
    const query = el('Query'),
      category = el('Category'),
      filter = el('Font'),
      grid = el('Grid'),
      hint = el('Hint')
    const perPage = 56
    let collection = 'all',
      start = 0,
      at = 0,
      items = [],
      total = 0,
      inserted = null
    const choose = () => items[at]
    const defaultFont = C.fonts.includes(font) ? font : 'sans'
    const draw = (row) => drawing(row, filter.value === 'any' ? defaultFont : filter.value, bold)
    const message = (v, error = false) => {
      hint.textContent = v
      hint.classList.toggle('cp-warning', error)
    }
    function show(focus = false) {
      const item = choose()
      const starred = !!item && memory.saved.includes(item.text)
      for (const [i, tile] of Array.from(grid.querySelectorAll('[data-cp-index]')).entries()) {
        tile.setAttribute('aria-selected', String(i === at))
        tile.tabIndex = i === at ? 0 : -1
        if (i === at && focus) tile.focus()
      }
      el('Glyph').innerHTML = item ? draw(item) : ''
      el('Name').textContent = item?.name || 'No selection'
      el('Code').textContent = item?.code || ''
      const fallback = item && (bold ? item.bold : item.regular)
      const actual = filter.value === 'any' ? defaultFont : filter.value
      const matched = fallback?.includes(actual)
      el('Face').textContent = !item
        ? ''
        : matched
          ? faces[actual] + (bold ? ' Bold' : '')
          : fallback.length
            ? faces[fallback[0]] + (bold ? ' Bold' : '') + ' · substitute'
            : 'Regular preview'
      el('Star').disabled = !item
      el('Star').setAttribute('aria-pressed', String(starred))
      el('Star').querySelector('span').textContent = starred ? 'Favorited' : 'Favorite'
      const tooLong = item && item.text.length > remaining
      el('Insert').disabled = !item || !!tooLong
      message(
        tooLong
          ? 'This would exceed the 4,000 character limit.'
          : item
            ? 'Double-click or press Enter to insert.'
            : '',
        !!tooLong,
      )
    }
    function update(focus = false) {
      const opts = { category: category.value, query: query.value, font: filter.value, bold }
      for (const btn of dialog.querySelectorAll('[data-collection]'))
        btn.setAttribute('aria-pressed', String(collection === btn.dataset.collection))
      cmd('bold').setAttribute('aria-pressed', String(bold))
      const within = collection === 'all' ? undefined : memory[collection]
      const pageData = C.find({ ...opts, offset: start, limit: perPage }, within)
      total = pageData.total
      if (!pageData.results.length && total && start > 0) {
        start = 0
        return update(focus)
      }
      items = pageData.results
      at = Math.max(0, Math.min(items.length - 1, at))
      grid.classList.toggle('cp-units', !!items.length && items.every((i) => i.category === 'units'))
      grid.innerHTML =
        items
          .map(
            (item, i) =>
              `<button type="button" role="option" aria-label="${esc(item.name)}" title="${esc(item.text)} · ${esc(item.name)}" data-cp-index="${i}">${draw(item)}</button>`,
          )
          .join('') ||
        '<div class="cp-empty">' +
          (collection === 'saved' && !memory.saved.length
            ? 'Select a character in Browse and choose Favorite.'
            : collection === 'recent' && !memory.recent.length
              ? 'Inserted symbols will appear here.'
              : 'No matches. Try another name, category or typeface.') +
          '</div>'
      el('Count').textContent = total
        ? start + 1 + '–' + (start + items.length) + ' of ' + total.toLocaleString('en-US')
        : 'No matches'
      cmd('previous').disabled = start === 0
      cmd('next').disabled = start + items.length >= total
      grid.scrollTop = 0
      show(focus)
    }
    function reset() {
      start = at = 0
      update()
    }
    function page(dir, focus = false) {
      if (dir === 1 ? start + items.length >= total : start === 0) return
      start += dir * perPage
      at = 0
      update(focus)
    }
    function insert() {
      if (!choose() || el('Insert').disabled) return
      inserted = choose().text
      dialog.close()
    }
    dialog.onclose = () => {
      dialog.remove()
      if (inserted == null) {
        onCancel?.()
        return
      }
      const ok = onInsert(inserted)
      if (ok !== false) {
        memory.recent = [inserted, ...memory.recent.filter((x) => x !== inserted)].slice(0, 48)
        persist()
      }
    }
    dialog.onkeydown = (e) => {
      e.stopPropagation()
      if (e.isComposing) return
      if (e.key === 'Escape') {
        e.preventDefault()
        return dialog.close()
      }
      const tile = e.target.closest('[data-cp-index]')
      if (e.key === 'Enter' && (tile || e.target === query)) {
        e.preventDefault()
        return insert()
      }
      if (e.key === 'ArrowDown' && e.target === query && items.length) {
        e.preventDefault()
        return show(true)
      }
      if (!tile) return
      const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').length
      const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: cols, ArrowUp: -cols }
      if (Object.hasOwn(delta, e.key)) {
        e.preventDefault()
        const index = start + at + delta[e.key]
        if (index < 0 || index >= total) return
        const next = Math.floor(index / perPage) * perPage
        at = index - next
        if (next !== start) {
          start = next
          update(true)
        } else show(true)
      } else if (e.key === 'PageUp' || e.key === 'PageDown') {
        e.preventDefault()
        page(e.key === 'PageUp' ? -1 : 1, true)
      } else if (e.key === 'Home' || e.key === 'End') {
        e.preventDefault()
        at = e.key === 'Home' ? 0 : items.length - 1
        show(true)
      }
    }
    grid.ondblclick = (e) => {
      if (e.target.closest('[data-cp-index]')) insert()
    }
    dialog.onclick = (e) => {
      const button = e.target.closest('button')
      if (!button || button.disabled) return
      const d = button.dataset
      if (d.cpIndex != null) {
        at = +d.cpIndex
        return show()
      }
      if (d.collection) {
        collection = d.collection
        if (collection !== 'all') {
          query.value = ''
          category.value = 'all'
          filter.value = 'any'
        }
        return reset()
      }
      switch (d.cp) {
        case 'bold':
          bold = !bold
          return reset()
        case 'previous':
          return page(-1)
        case 'next':
          return page(1)
        case 'cancel':
          return dialog.close()
        case 'insert':
          return insert()
        case 'star': {
          const item = choose()
          if (!item) return
          const has = memory.saved.includes(item.text)
          if (!has && memory.saved.length >= 120)
            return message('Keep up to 120 favorites. Remove one to add another.', true)
          memory.saved = has ? memory.saved.filter((x) => x !== item.text) : [item.text, ...memory.saved]
          persist()
          return collection === 'saved' ? update() : show()
        }
      }
    }
    query.oninput = reset
    query.maxLength = 160
    category.onchange = reset
    filter.onchange = reset
    document.body.append(dialog)
    update()
    icons()
    dialog.showModal()
    query.focus()
  }
  return { open }
})()
