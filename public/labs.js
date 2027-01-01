// Shared controls for Data & graphs and Image Lab. The figure is only changed
// after an edit passes validation. A closed lab cannot commit a late response.
const LabUI = (() => {
  let current = null
  const root = $('#lab')
  const query = (selector) => root.querySelector(selector)
  const all = (selector) => Array.from(root.querySelectorAll(selector))
  const catalogs = new Map()
  async function request(action, input = {}, signal) {
    const res = await fetch('/api/science', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, input }),
      signal,
    })
    const data = await res
      .json()
      .catch(() => ({ error: 'Open the desktop science edition to use this tool.' }))
    if (!res.ok || data.error) throw Error(data.error || 'This calculation could not be completed.')
    return data
  }
  function catalog(action) {
    if (!catalogs.has(action))
      catalogs.set(
        action,
        request(action).catch((e) => {
          catalogs.delete(action)
          throw e
        }),
      )
    return catalogs.get(action)
  }
  function button(action, icon, name = '', title = '', cls = '', attrs = '') {
    const description = esc(title || name)
    return (
      '<button type="button" data-cmd="' +
      esc(action) +
      '" class="' +
      cls +
      '" ' +
      (description ? 'title="' + description + '" aria-label="' + description + '"' : '') +
      ' ' +
      attrs +
      '>' +
      (icon ? ico(icon) : '') +
      (name ? '<span>' + esc(name) + '</span>' : '') +
      '</button>'
    )
  }
  function options(values, selected) {
    return values
      .map((item) => {
        const [key, title] = Array.isArray(item) ? item : [item, item]
        return (
          '<option value="' +
          esc(key) +
          '"' +
          (String(key) === String(selected) ? ' selected' : '') +
          '>' +
          esc(title) +
          '</option>'
        )
      })
      .join('')
  }
  function field(bind, title, value, type = 'text', settings = {}) {
    const attr =
      ' data-bind="' +
      esc(bind) +
      '" aria-label="' +
      esc(title) +
      '"' +
      (settings.id ? ' id="' + esc(settings.id) + '"' : '') +
      (settings.disabled ? ' disabled' : '')
    const attrs = ['min', 'max', 'step', 'maxlength', 'placeholder', 'title']
      .map((k) => (settings[k] == null ? '' : ' ' + k + '="' + esc(settings[k]) + '"'))
      .join('')
    const label =
      '<span>' +
      esc(title) +
      (settings.unit ? '<span class="lab-unit"> ' + esc(settings.unit) + '</span>' : '') +
      '</span>'
    if (type === 'check')
      return (
        '<label class="lab-check"><input type="checkbox"' +
        attr +
        (value ? ' checked' : '') +
        '>' +
        label +
        '</label>'
      )
    if (type === 'chips')
      return (
        '<div class="lab-chips"><span>' +
        esc(title) +
        '</span><div>' +
        settings.choices
          .map(
            ([v, k]) =>
              '<label class="lab-check"><input type="checkbox"' +
              attr +
              ' value="' +
              esc(v) +
              '"' +
              (value?.includes(v) ? ' checked' : '') +
              '><span>' +
              esc(k) +
              '</span></label>',
          )
          .join('') +
        '</div></div>'
      )
    let el
    if (type === 'select') el = '<select' + attr + '>' + options(settings.choices, value) + '</select>'
    else if (type === 'textarea') el = '<textarea' + attr + attrs + '>' + esc(value) + '</textarea>'
    else if (type === 'range')
      el =
        '<div class="lab-range"><input type="range"' +
        attr +
        attrs +
        ' value="' +
        esc(value) +
        '"><output>' +
        esc(value) +
        '</output></div>'
    else
      el =
        '<input type="' +
        type +
        '"' +
        attr +
        attrs +
        ' value="' +
        esc(value) +
        '"' +
        (type === 'number' && !settings.step ? ' step="any"' : '') +
        '>'
    return (
      '<label class="lab-field ' +
      (type === 'color' ? 'lab-color ' : '') +
      (settings.className || '') +
      '">' +
      label +
      el +
      '</label>'
    )
  }
  const both = (...items) => '<div class="lab-pair">' + items.join('') + '</div>'
  const help = (text) => '<p class="lab-help">' + esc(text) + '</p>'
  const section = (title, body, open = false, key = title) =>
    '<details class="lab-box" data-fold="' +
    esc(key) +
    '"' +
    (open ? ' open' : '') +
    '><summary>' +
    ico('chevron-right') +
    esc(title) +
    '</summary><div>' +
    body +
    '</div></details>'
  const toggle = (prefix, items, value) =>
    '<div class="lab-switch">' +
    items
      .map(([v, k, icon]) =>
        button(prefix + v, icon, k, '', v === value ? 'is-on' : '', 'aria-pressed="' + (v === value) + '"'),
      )
      .join('') +
    '</div>'
  function unfold(node, html) {
    const folds = Object.fromEntries(
      Array.from(node.querySelectorAll('details')).map((el) => [el.dataset.fold, el.open]),
    )
    const y = node.scrollTop
    node.innerHTML = html
    for (const el of node.querySelectorAll('details'))
      if (el.dataset.fold in folds) el.open = folds[el.dataset.fold]
    node.scrollTop = y
  }
  // This small shelf is local to this installation. Never persist search terms or worksheet values.
  function shelf(key, ui, search, list, prefix) {
    const store = 'cellfolio.lab.tools.1.' + key
    const read = () => {
      try {
        return JSON.parse(localStorage.getItem(store)) || {}
      } catch {
        return {}
      }
    }
    const initial = read()
    const clean = (v) =>
      Array.isArray(v)
        ? [...new Set(v.filter((x) => typeof x === 'string' && /^[a-z0-9._-]{1,120}$/i.test(x)))]
        : []
    let pinned = new Set(clean(initial.pinned)),
      recent = clean(initial.recent).slice(0, 14)
    const save = () => {
      try {
        localStorage.setItem(store, JSON.stringify({ pinned: [...pinned], recent }))
      } catch {}
    }
    function note(id) {
      recent = [id, ...recent.filter((x) => x !== id)].slice(0, 14)
      save()
    }
    function flip(id, refresh) {
      if (pinned.has(id)) pinned.delete(id)
      else pinned.add(id)
      save()
      const current = document.activeElement,
        focus = current?.dataset?.cmd === 'star:' + id
      const position = [...list.querySelectorAll('.lab-star')].indexOf(current)
      refresh()
      if (focus) {
        const controls = [...list.querySelectorAll('.lab-star')]
        ;(
          controls.find((b) => b.dataset.cmd === 'star:' + id) ||
          controls[Math.min(controls.length - 1, position)] ||
          search
        ).focus({ preventScroll: true })
      }
    }
    function row(id, label, html) {
      const active = pinned.has(id)
      const title = active ? 'Remove ' + label + ' from favorites' : 'Add ' + label + ' to favorites'
      return (
        '<div class="lab-choice">' +
        html +
        button('star:' + id, 'star', '', title, 'lab-star', 'aria-pressed="' + active + '"') +
        '</div>'
      )
    }
    function items(entries, kind) {
      if (kind === 'favorites') return entries.filter((m) => pinned.has(m.id))
      if (kind === 'recent')
        return entries
          .filter((m) => recent.includes(m.id))
          .sort((a, b) => recent.indexOf(a.id) - recent.indexOf(b.id))
      return entries
    }
    const presets = [
      ['favorites', 'Favorites'],
      ['recent', 'Recent tools'],
    ]
    function empty(kind, fallback) {
      return (
        '<div class="lab-pad">' +
        help(
          kind === 'favorites'
            ? 'Select the star beside a tool to keep it here.'
            : kind === 'recent'
              ? 'Tools you use will appear here.'
              : fallback,
        ) +
        '</div>'
      )
    }
    function keys(e, open = () => {}) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        if (!search.isConnected || !search.closest('#labLeft')) return false
        e.preventDefault()
        open()
        ui.root.classList.remove('hide-left')
        if (innerWidth < 890) {
          ui.root.classList.remove('show-right')
          ui.root.classList.add('show-left')
        }
        search.focus()
        search.select()
        return true
      }
      if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return false
      if (e.target !== search && !list.contains(e.target)) return false
      if (!['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key)) return false
      const actions = [...list.querySelectorAll('[data-cmd^="' + prefix + ':"]:not(:disabled)')]
      if (!actions.length) return false
      if (e.key === 'Enter') {
        if (e.target !== search) return false
        e.preventDefault()
        actions[0].click()
        return true
      }
      const i = actions.indexOf(e.target.closest('.lab-choice')?.firstElementChild)
      e.preventDefault()
      if (e.key === 'ArrowUp' && i <= 0) search.focus()
      else actions[Math.min(actions.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1))].focus()
      return true
    }
    return { note, flip, row, items, presets, empty, keys }
  }
  function show({
    name,
    icon,
    cls,
    toolbar = '',
    left = '',
    center = '',
    right = '',
    bottom = '',
    accept = 'Add to figure',
    extras = '',
  }) {
    if (current) current.close()
    if (dialog.open) dialog.close()
    popup.hidden = true
    const events = new AbortController()
    root.className = cls
    root.innerHTML =
      '<div class="lab-main"><div class="lab-heading">' +
      button('left', 'panel-left', '', 'Show or hide tools', 'lab-nav-btn') +
      '<span class="lab-badge">' +
      ico(icon) +
      '</span><h2 id="labTitle">' +
      esc(name) +
      '</h2>' +
      '<div id="labToolbar" class="lab-row">' +
      toolbar +
      '</div><div class="spacer"></div>' +
      button('right', 'panel-right', '', 'Show or hide settings', 'lab-nav-btn') +
      button('close', 'x', '', 'Close', 'lab-close') +
      '</div>' +
      '<div class="lab-columns"><div id="labLeft" class="lab-side">' +
      left +
      '</div><div id="labCenter">' +
      center +
      '</div><div id="labRight" class="lab-side">' +
      right +
      '</div></div>' +
      '<div class="lab-footer"><div id="labStatus" role="status" aria-live="polite"></div><div class="spacer"></div><div id="labBottom" class="lab-row">' +
      bottom +
      '</div>' +
      button('close', null, 'Cancel', '', 'lab-cancel') +
      button('accept', 'plus', accept, '', 'primary lab-accept') +
      '</div>' +
      '<div id="labOverlay" hidden></div></div>' +
      extras
    root.showModal()
    const status = query('#labStatus'),
      acceptEl = query('.lab-accept')
    const api = {
      root,
      query,
      all,
      events,
      acceptEl,
      alive: () => current === api,
      message(text, error = false, loading = false) {
        if (!api.alive()) return
        status.className = (error ? 'lab-error' : '') + (loading ? ' lab-busy' : '')
        status.textContent = text
        status.title = text
      },
      check(e) {
        if (e && e.name !== 'AbortError' && api.alive()) api.message(e.message || String(e), true)
      },
      wait(on) {
        if (api.alive()) acceptEl.disabled = on
      },
      close() {
        if (!api.alive()) return
        events.abort()
        current = null
        root.close()
        root.innerHTML = ''
        root.className = ''
      },
      overlay(title, body, ok = 'Done', submit = () => {}, icon = 'check') {
        const layer = query('#labOverlay')
        layer.hidden = false
        layer.innerHTML =
          '<form class="lab-pop"><div class="lab-row"><h3>' +
          esc(title) +
          '</h3><div class="spacer"></div>' +
          button('dismiss', 'x', '', 'Close') +
          '</div><div class="lab-pop-body">' +
          body +
          '</div><p class="lab-error" role="alert"></p><div class="lab-row"><div class="spacer"></div>' +
          button('dismiss', null, 'Cancel') +
          '<button class="primary" type="submit">' +
          ico(icon) +
          esc(ok) +
          '</button></div></form>'
        layer.querySelector('form').onsubmit = async (e) => {
          e.preventDefault()
          const button = layer.querySelector('button[type=submit]')
          button.disabled = true
          try {
            const value = await submit(layer)
            if (value !== false && api.alive() && layer.contains(button)) api.dismiss()
          } catch (err) {
            if (layer.querySelector('.lab-error'))
              layer.querySelector('.lab-error').textContent = err.message
          } finally {
            button.disabled = false
          }
        }
        query('.lab-pop input:not([type=checkbox]),.lab-pop textarea')?.focus()
        icons()
      },
      dismiss() {
        const layer = query('#labOverlay')
        layer.hidden = true
        layer.innerHTML = ''
      },
      async event(fn, ...args) {
        try {
          await fn?.(...args)
        } catch (e) {
          api.check(e)
        }
      },
    }
    current = api
    const on = (name, fn) => root.addEventListener(name, fn, { signal: events.signal })
    api.on = on
    on('cancel', (e) => {
      // Cancelling the system file picker bubbles a separate cancel event.
      if (e.target !== root) return
      e.preventDefault()
      api.event(attemptClose)
    })
    function attemptClose() {
      if (!query('#labOverlay').hidden) return api.dismiss()
      if (api.beforeClose) return api.beforeClose()
      if (api.dirty?.())
        return api.overlay(
          'Discard changes?',
          help('Your figure will stay as it was when you opened this window.'),
          'Discard changes',
          () => api.close(),
          'trash-2',
        )
      api.close()
    }
    on('click', (e) => {
      e.stopPropagation()
      const btn = e.target.closest('[data-cmd]')
      if (!btn || btn.disabled) return
      const cmd = btn.dataset.cmd
      if (cmd === 'dismiss') api.dismiss()
      else if (cmd === 'close') api.event(attemptClose)
      else if (cmd === 'left' || cmd === 'right') {
        if (innerWidth < 890) {
          root.classList.remove('show-' + (cmd === 'right' ? 'left' : 'right'))
          root.classList.toggle('show-' + cmd)
        } else root.classList.toggle('hide-' + cmd)
      } else api.event(api.action, cmd, btn, e)
    })
    for (const name of ['change', 'input'])
      on(name, (e) => {
        e.stopPropagation()
        const field = e.target
        if (field.type === 'range' && field.nextElementSibling?.tagName === 'OUTPUT')
          field.nextElementSibling.value = field.value
        if (field.dataset.bind) api.event(api.field, field.dataset.bind, field, name)
      })
    // Rebuilding a results list may remove the focused button. Preserve dialog
    // shortcuts until the next focus target is chosen.
    document.addEventListener(
      'keydown',
      (e) => {
        if (e.target === document.body && api.alive() && root.open) handleKeys(e)
      },
      { signal: events.signal },
    )
    on('keydown', handleKeys)
    function handleKeys(e) {
      e.stopPropagation()
      if (!query('#labOverlay').hidden) return
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault()
        if (!acceptEl.disabled) acceptEl.click()
        return
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') e.preventDefault()
      api.keys?.(e)
    }
    on('paste', (e) => {
      e.stopPropagation()
      if (query('#labOverlay').hidden) api.paste?.(e)
    })
    on('copy', (e) => {
      e.stopPropagation()
      if (query('#labOverlay').hidden) api.copy?.(e)
    })
    on('dragover', (e) => {
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault()
    })
    on('drop', (e) => {
      if (!e.dataTransfer.files.length) return
      e.preventDefault()
      e.stopPropagation()
      if (query('#labOverlay').hidden) api.event(api.files, Array.from(e.dataTransfer.files))
    })
    icons()
    return api
  }
  function fileBytes(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader()
      r.onerror = () => reject(Error('Could not read the file.'))
      r.onload = () => resolve(r.result.split(',')[1])
      r.readAsDataURL(file)
    })
  }
  function csv(t) {
    download(
      '\uFEFF' + Worksheets.delimited([t.headers, ...t.rows], ',', true),
      'text/csv;charset=utf-8',
      'csv',
      t.name,
    )
  }
  function binary(bytes, mime, ext, name) {
    const str = atob(bytes)
    const data = new Uint8Array(str.length)
    for (let i = 0; i < str.length; i++) data[i] = str.charCodeAt(i)
    download(data, mime, ext, name)
  }
  function resultTable(t, offset = 0, length = 200) {
    return (
      '<table class="lab-results"><thead><tr>' +
      t.headers.map((h) => '<th scope="col">' + esc(h) + '</th>').join('') +
      '</tr></thead><tbody>' +
      t.rows
        .slice(offset, offset + length)
        .map(
          (row) =>
            '<tr>' +
            row
              .map((v, i) => {
                const isP = /\bp(?:\s*value)?\b/i.test(t.headers[i])
                return (
                  '<td class="' +
                  (typeof v === 'number' ? 'is-number' : '') +
                  '" title="' +
                  esc(v) +
                  '">' +
                  esc(ScientificDrawing.format(v, { digits: isP ? 4 : 6 })) +
                  '</td>'
                )
              })
              .join('') +
            '</tr>',
        )
        .join('') +
      '</tbody></table>'
    )
  }
  function fitItem(w, h, k = 0.61) {
    return ScienceData.placement(doc, w, h, { width: k })
  }
  // The full lab and chat use the same source, calibration and replacement rules.
  function placeImage(next, data, { sources, recipe, target, keep = true, iconName }) {
    const active = data.images[data.image]
    const [w, h] = data.volume?.size || data.sequence?.size || [active.shape.x, active.shape.y]
    const attrs = {
      src: data.preview,
      iconName,
      ...ScaleMarks.fromLab(data, recipe),
      ...(keep ? { imageLab: ScienceData.imageLab({ sources, recipe, engine: data.engine }) } : {}),
    }
    let object
    if (target) {
      object = { ...target }
      if (!attrs.metric) {
        delete object.metric
        delete object.scaleBar
      } else if (
        ScaleMarks.axisUnit(attrs.metric, object.scaleBar?.axis) !==
        ScaleMarks.axisUnit(object.metric, object.scaleBar?.axis)
      )
        delete object.scaleBar
      for (const k of ['imageLab', 'trace', 'vector', 'parts', 'pdbCode']) delete object[k]
      // Compare with the last placed plane. A prior crop or projection can
      // have a different aspect ratio from the original file.
      const m = target.metric
      const shape =
        m?.source === 'lab' && m.columns && m.rows
          ? { x: m.columns, y: m.rows }
          : (data.sources[0] || active).shape
      if (w / h !== shape.x / shape.y || target?.imageLab?.recipe?.presentation) {
        if (!target.picture) {
          const fit = Math.min(object.w / w, object.h / h)
          object.x += (object.w - w * fit) / 2
          object.y += (object.h - h * fit) / 2
          object.w = w * fit
          object.h = h * fit
        }
        delete object.crop
      }
      Object.assign(object, attrs)
      next.things = next.things.map((o) => (o.id === target.id ? object : o))
    } else {
      object = item('image', ...LabUI.fitItem(w, h), attrs)
      next.things = [...next.things, object]
    }
    return object
  }
  function accept(next, ids) {
    const validated = engine.validate(next)
    current?.close()
    mode = 'select'
    if (innerWidth < 900) panel = ''
    change(() => {
      doc = validated
      sel = ids
    })
    toolbar()
    panelUI()
  }
  // A drawing can also have kind 'image'. Only offer its pixels to Image Lab
  // when a source actually exists, never substitute a sample under that drawing.
  const imageSource = (o) => !!(o?.kind === 'image' && !o.chemical && (o.imageLab || o.src))
  const selectedImage = () => {
    const item = sel.length === 1 && one()
    return imageSource(item) && !item.locked ? item : null
  }
  const api = {
    imageSource,
    selectedImage,
    show,
    shelf,
    request,
    catalog,
    button,
    field,
    options,
    both,
    section,
    toggle,
    help,
    unfold,
    fileBytes,
    csv,
    binary,
    resultTable,
    fitItem,
    placeImage,
    accept,
  }
  return api
})()
acts.dataLab = () => openDataLab()
acts.facetLab = () => openDataLab({ method: 'xy', view: 'graph', panels: true })
acts.sheetLab = () => openDataLab({ view: 'data' })
acts.imageLab = () => openImageLab()
acts.developCamera = () => openImageLab({ command: 'camera' })
acts.editImageLab = () => openImageLab({ target: one() })
