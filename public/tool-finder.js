// Local shortcuts and recent choices never travel with a figure.
const ToolFinder = (() => {
  const T = ToolIndex
  const defaults = [
    'panel:icons',
    'dataLab',
    'imageLab',
    'lab:imageLayers',
    'bioBrush',
    'figureStudio',
    'shapeLibrary',
    'typeStudio',
    'pageGuides',
    'preflight',
    'artboards',
    'panel:layers',
    'panel:assistant',
    'help',
  ]
  const bySection = {
    figure: 'file',
    layout: 'panels-top-left',
    style: 'palette',
    draw: 'pencil',
    library: 'book-open',
    text: 'type',
    graph: 'chart-column',
    analysis: 'chart-spline',
    image: 'image',
    effect: 'sliders-horizontal',
    prepare: 'table',
    brush: 'paintbrush',
    icon: 'shapes',
    shape: 'pentagon',
  }
  const builtins = {
    project: 'Mod+S',
    open: 'Mod+O',
    saveCopy: 'Mod+Shift+S',
    export: 'Mod+E',
    fit: 'Mod+0',
    duplicate: 'Mod+D',
    group: 'Mod+G',
    ungroup: 'Mod+Shift+G',
    front: 'Mod+Shift+]',
    back: 'Mod+Shift+[',
    raise: 'Mod+]',
    lower: 'Mod+[',
    measure: 'M',
    copyStyle: 'Mod+Alt+C',
    pasteStyle: 'Mod+Alt+V',
    'mode:select': 'V',
    'mode:hand': 'H',
    'mode:rect': 'R',
    'mode:ellipse': 'O',
    'mode:text': 'T',
    'mode:line': 'L',
    'mode:arrow': 'A',
  }
  const mac = /mac|iphone|ipad/i.test(navigator.platform)
  const fmt = (k) =>
    mac ? k.replace('Mod+', '⌘').replace('Alt+', '⌥').replace('Shift+', '⇧') : k.replace('Mod+', 'Ctrl+')
  $('#findTool kbd').textContent = fmt('Mod+K')
  const key = 'cellfolio.tool-finder.1'
  const options = { pins: [], recent: [], keys: new Map() }
  function canBind(combo) {
    return /^(Shift\+)?([A-Z]|[0-9])$/.test(combo) && !/^[VHARLOTMB]$/.test(combo)
  }
  try {
    const stored = JSON.parse(localStorage.getItem(key))
    for (const name of ['pins', 'recent'])
      if (Array.isArray(stored?.[name]))
        options[name] = stored[name].filter((v) => typeof v === 'string').slice(0, 200)
    for (const [id, combo] of Object.entries(stored?.keys || {}))
      if (typeof combo === 'string' && canBind(combo)) options.keys.set(id, combo)
  } catch {}
  function savePrefs() {
    try {
      localStorage.setItem(key, JSON.stringify({ ...options, keys: Object.fromEntries(options.keys) }))
    } catch {}
  }
  const inEditor = () => home.hidden && !drag && !typeSession && !$('dialog[open]')
  const special = () => new Map([...options.keys].map(([id, k]) => [k, id]))
  const shortcut = (e) =>
    (e.shiftKey ? 'Shift+' : '') + (/^Digit[0-9]$/.test(e.code) ? e.code.slice(-1) : e.key.toUpperCase())
  let list = [],
    map = new Map(),
    catalogs
  const staticList = () => {
    if (!list.length) {
      list = engine.author
        .toolRows()
        .filter(
          (v) =>
            PrintProof.available() ||
            (!['image', 'effect'].includes(v.section) &&
              !['printProof', 'dataLab', 'sheetLab', 'facetLab'].includes(v.id)),
        )
      map = new Map(list.map((row) => [row.id, row]))
    }
    return list
  }
  async function load() {
    staticList()
    if (!catalogs)
      catalogs = (async () => {
        const personal = (await personalStore('getAll').catch(() => [])).map((v) => ({
          id: 'mine:' + v.id,
          title: v.name,
          group: 'My icons',
          section: 'icon',
          tags: 'custom personal',
        }))
        const [data, images] = PrintProof.available()
          ? await Promise.all(['catalog', 'image_catalog'].map((k) => LabUI.catalog(k).catch(() => null)))
          : []
        const saved = (await ArtworkUI.all().catch(() => [])).map((v) => ({
          id: 'artwork:' + v.id,
          title: v.name,
          group: v.folder || 'Saved artwork',
          section: 'icon',
          tags: ['custom saved artwork', v.folder, ...v.tags].join(' '),
        }))
        const extra = [...personal, ...saved, ...T.science(data, images)]
        list = [
          ...list.filter((r) => !/^(mine|artwork):/.test(r.id) && !/^(data|image|effect):/.test(r.id)),
          ...extra,
        ]
        map = new Map(list.map((row) => [row.id, row]))
        return PrintProof.available() && (!data || !images) ? 'Some local tools are unavailable.' : ''
      })().finally(() => (catalogs = null))
    return catalogs
  }
  function blocked(row) {
    if (row.unavailable) return String(row.unavailable)
    if (row.id === 'editImageLab' && !LabUI.selectedImage())
      return 'Select an unlocked image with a pixel source'
    if (row.id === 'group' && LayerPanel.exact()) return 'Already grouped'
    if (!row.need) return ''
    const group = current(),
      item = group.length === 1 && group[0],
      length = group.length
    const want = () => {
      switch (row.need) {
        case 'one':
          return item
        case 'any':
          return length
        case 'two':
          return length === 2
        case 'three':
          return length >= 3
        case 'multiple':
          return length >= 2
        case 'group':
          return LayerPanel.exact()
        case 'shape':
          return item?.parametric
        case 'curve':
          return item && isCurveShape(item)
        case 'path':
        case 'pathText':
          return group.some(PathStudio.shape)
        case 'paths':
          return length && group.every(PathStudio.shape)
        case 'combineArtwork':
          return length >= 2 && group.every(Appearance.shape)
        case 'expandArtwork':
          return item?.vector
        case 'manyPaths':
          return length >= 2 && group.every(PathStudio.shape)
        case 'parts':
          return partTargets().length
        case 'style':
          return length && styleClip
        case 'line':
          return item && isLine(item)
        case 'icon':
          return item && item.key
        case 'picture':
          return item && (item.src || item.key)
        case 'duplex':
          return activeBrush()?.duplex
        case 'brush':
          return activeBrush()
        case 'block':
          return group.some((o) => o.kind === 'rect') || doc.things.some((o) => engine.blockTone(o) >= 0)
        case 'texts':
          return group.some((o) => o.kind === 'text')
        default:
          return item?.kind === row.need
      }
    }
    if (!want()) return T.types[row.need]
    if (group.some((o) => o.locked) && !['selectionExport', 'same', 'copyStyle'].includes(row.id))
      return 'Unlock the selection to edit'
    return ''
  }
  async function run(row, source) {
    if (!row) return toast('This tool is unavailable.')
    const warning = blocked(row)
    if (warning) return toast(warning)
    options.recent = [row.id, ...options.recent.filter((id) => id !== row.id)].slice(0, 12)
    savePrefs()
    const id = row.id
    const prefix = id.split(':')[0],
      value = id.slice(prefix.length + 1)
    try {
      if (prefix === 'panel') return openPanel(value)
      if (prefix === 'mode') return tool(value)
      if (prefix === 'diagram') return DiagramUI.open(null, value)
      if (prefix === 'shape') return ShapeGallery.open(null, value)
      if (prefix === 'brush') return BrushGallery.open(null, null, value)
      if (prefix === 'icon') return await addIcon(value)
      if (prefix === 'artwork') return await ArtworkUI.place(value)
      if (prefix === 'mine') {
        const record = await personalStore('get', value)
        if (!record) throw Error('This icon has been removed.')
        return await placePersonal(record)
      }
      if (prefix === 'data') {
        if (source?.sheetId && !doc.sheets?.some((s) => s.id === source.sheetId))
          return toast('This worksheet is no longer available. Choose a different sheet.')
        return await openDataLab({
          method: value,
          sheetId: source?.sheetId,
          initialOptions: source?.options,
        })
      }
      if (source?.example && ['image', 'effect'].includes(prefix))
        return await openImageLab({ example: id })
      if (['image', 'effect', 'lab'].includes(prefix)) {
        const target = ['examples', 'newImage', 'bracket'].includes(value) ? null : LabUI.selectedImage()
        return await openImageLab({
          target,
          command: prefix === 'effect' ? 'imageLayers' : prefix === 'image' ? 'op:' + value : value,
          effect: prefix === 'effect' ? value : null,
        })
      }
      if (typeof acts[id] === 'function') return await acts[id]()
      throw Error('This tool is unavailable.')
    } catch (e) {
      toast(e.message)
    }
  }
  document.addEventListener(
    'keydown',
    async (e) => {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.altKey ||
        !inEditor() ||
        e.target.closest('input,textarea,select,[contenteditable=true]')
      )
        return
      if (e.ctrlKey || e.metaKey) {
        if (!e.shiftKey && e.key.toLowerCase() === 'k') {
          e.preventDefault()
          e.stopImmediatePropagation()
          open()
        }
        return
      }
      if (!options.keys.size) return
      const id = special().get(shortcut(e))
      if (!id) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (e.repeat) return
      staticList()
      if (!map.has(id)) await load()
      if (inEditor()) return run(map.get(id))
    },
    true,
  )
  function open() {
    if (!inEditor()) return
    popup.hidden = true
    staticList()
    const dialog = document.createElement('dialog')
    dialog.id = 'toolFinder'
    dialog.setAttribute('aria-label', 'Find a tool')
    const q = (s) => dialog.querySelector(s)
    const local = PrintProof.available()
    const scopes = { all: 'All tools', pins: 'Pinned', shortcuts: 'Shortcuts', ...T.sections }
    delete scopes.command
    if (!local) for (const k of ['analysis', 'prepare', 'image', 'effect']) delete scopes[k]
    dialog.innerHTML =
      '<div class="tf-head">' +
      ico('search') +
      '<input autocomplete="off" spellcheck="false" maxlength="160" type="search" placeholder="Find a tool, graph, brush or icon" aria-label="Find a tool, graph, brush or icon" aria-controls="tf-results" aria-autocomplete="list" aria-expanded="true" role="combobox"><button title="Close" aria-label="Close" data-tf="close">' +
      ico('x') +
      '</button></div>' +
      '<div class="tf-body"><div class="tf-nav" aria-label="Tool areas">' +
      Object.entries(scopes)
        .map(
          ([v, n]) =>
            '<button data-tf-scope="' +
            v +
            '">' +
            ico(bySection[v] || { all: 'layout-grid', pins: 'star', shortcuts: 'keyboard' }[v]) +
            esc(n) +
            '</button>',
        )
        .join('') +
      '</div><div class="tf-center"><div class="tf-info"><strong aria-live="polite"></strong><small></small></div><div id="tf-results" role="listbox" aria-label="Matching tools"></div></div></div>' +
      '<div class="tf-foot"><span></span><button data-tf="remove">Clear shortcut</button><button data-tf="key">' +
      ico('keyboard') +
      'Shortcut</button><button data-tf="launch" class="primary">Open ' +
      ico('corner-down-left') +
      '</button></div>'
    document.body.append(dialog)
    const input = q('input'),
      body = q('#tf-results'),
      launch = q('[data-tf=launch]'),
      foot = q('.tf-foot span'),
      keyBtn = q('[data-tf=key]'),
      remove = q('[data-tf=remove]')
    let scope = 'all',
      items = [],
      at = 0,
      record = false,
      limit = 45,
      more = false
    const chosen = () => items[at]
    const detail = (s) => {
      foot.textContent = s
      foot.title = s
    }
    const hints = (row) => {
      if (!row) return ''
      if (record) return 'Press a letter or number, optionally with Shift. Esc cancels.'
      if (blocked(row)) return blocked(row)
      const [kind] = row.id.split(':')
      if (['effect', 'image'].includes(kind))
        return LabUI.selectedImage()
          ? 'Open with the selected image'
          : 'Open on a sample image. Select a placed image to work on it.'
      if (['icon', 'mine'].includes(kind)) return 'Insert ' + row.title + ' at the page center'
      return row.help || '↑ ↓ Navigate     ↵ Open     Esc Close'
    }
    function choose(n, scroll = true) {
      record = false
      body.children[at]?.setAttribute('aria-selected', 'false')
      at = Math.max(0, Math.min(n, items.length - 1))
      const node = body.children[at]
      if (chosen() && node) {
        node.setAttribute('aria-selected', 'true')
        input.setAttribute('aria-activedescendant', node.id)
        if (scroll) node.scrollIntoView({ block: 'nearest' })
      } else input.removeAttribute('aria-activedescendant')
      detail(hints(chosen()))
      keyBtn.disabled = !chosen()
      remove.hidden = !options.keys.has(chosen()?.id)
      launch.disabled = !chosen() || !!blocked(chosen())
    }
    function render(next = 0) {
      const query = input.value.trim()
      let pool = staticList(),
        section,
        heading
      if (scope === 'pins') pool = options.pins.map((k) => map.get(k)).filter(Boolean)
      else if (scope === 'shortcuts')
        pool = pool.filter((x) => options.keys.has(x.id) || Object.hasOwn(builtins, x.id))
      else if (scope !== 'all') section = scope
      if (!query && scope === 'all') {
        pool = Array.from(new Set([...options.pins, ...options.recent, ...defaults]))
          .map((id) => map.get(id))
          .filter(Boolean)
        heading =
          options.pins.length || options.recent.length ? 'Pinned, recent & suggested' : 'Suggested tools'
      }
      const found = T.search(pool, { query, section, limit })
      items = found.items
      more = !!found.nextOffset
      q('.tf-info strong').textContent = heading || found.total + ' result' + (found.total === 1 ? '' : 's')
      for (const btn of dialog.querySelectorAll('[data-tf-scope]'))
        btn.setAttribute('aria-pressed', String(scope === btn.dataset.tfScope))
      body.innerHTML =
        items
          .map((v, i) => {
            const pin = options.pins.includes(v.id),
              note = blocked(v),
              key = options.keys.get(v.id) || builtins[v.id]
            const preview = v.id.startsWith('icon:')
            return (
              '<div class="tf-result" id="tf-choice-' +
              i +
              '" role="option" aria-selected="false" data-tf-i="' +
              i +
              '" data-tf-id="' +
              esc(v.id) +
              '" aria-disabled="' +
              !!note +
              '" title="' +
              esc(note || v.help || v.title) +
              '">' +
              '<span class="tf-glyph">' +
              (preview ? '<img alt="">' : ico(bySection[v.section])) +
              '</span><span class="tf-copy"><strong>' +
              esc(v.title) +
              '</strong><span>' +
              esc(note || [T.sections[v.section], v.group].filter(Boolean).join(' · ')) +
              '</span></span>' +
              (key ? '<kbd>' + esc(fmt(key)) + '</kbd>' : '') +
              '<button data-tf="pin" aria-pressed="' +
              pin +
              '" aria-label="Pin ' +
              esc(v.title) +
              '" title="' +
              (pin ? 'Unpin' : 'Pin') +
              '">' +
              ico('star') +
              '</button></div>'
            )
          })
          .join('') + (more ? '<button data-tf="more">Show more matches</button>' : '')
      if (!items.length)
        body.innerHTML =
          '<div class="tf-empty">' +
          ico(scope === 'pins' ? 'star' : 'search') +
          (scope === 'pins' && !query
            ? 'Choose the star beside a tool to keep it here.'
            : 'Try another word or choose All tools.') +
          '</div>'
      lucide.createIcons({ root: dialog })
      const loader = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue
            const img = entry.target
            const value = img.closest('[data-tf-id]')?.dataset.tfId
            if (value)
              loadIcon(value.slice(5))
                .then((src) => (img.src = src))
                .catch(() => {})
            loader.unobserve(img)
          }
        },
        { root: body, rootMargin: '150px' },
      )
      body.loader?.disconnect()
      body.loader = loader
      body.querySelectorAll('img').forEach((img) => loader.observe(img))
      choose(next)
    }

    function start() {
      if (!chosen() || blocked(chosen())) return
      dialog.close()
      run(chosen())
    }
    function refresh() {
      limit = 45
      body.scrollTop = 0
      render()
    }
    function changeShortcut(combo) {
      const id = chosen().id
      if (combo) options.keys.set(id, combo)
      else options.keys.delete(id)
      savePrefs()
      render(at)
      input.focus()
    }
    input.oninput = refresh
    dialog.addEventListener('keydown', (e) => {
      e.stopPropagation()
      if (record) {
        e.preventDefault()
        if (e.key === 'Escape') return choose(at)
        if (['Shift', 'Alt', 'Meta', 'Control'].includes(e.key)) return
        const combo = shortcut(e)
        if (e.metaKey || e.ctrlKey || e.altKey || !canBind(combo))
          return detail('Use a free letter or number. Try adding Shift.')
        const prior = special().get(combo)
        if (prior && prior !== chosen().id)
          return detail(
            combo + ' is already assigned to ' + (map.get(prior)?.title || prior) + '. Clear it first.',
          )
        changeShortcut(combo)
        return
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        if (e.key === 'ArrowDown' && at + 1 === items.length && more) {
          limit += 45
          render(at + 1)
        } else choose(at + (e.key === 'ArrowDown' ? 1 : -1))
      }
      if (e.key === 'Enter' && e.target === input && !e.isComposing) {
        e.preventDefault()
        start()
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        dialog.close()
      }
    })
    dialog.addEventListener('click', (e) => {
      e.stopPropagation()
      const section = e.target.closest('[data-tf-scope]')?.dataset.tfScope
      const cmd = e.target.closest('[data-tf]')?.dataset.tf
      const row = e.target.closest('[data-tf-i]')
      if (cmd === 'close' || e.target === dialog) return dialog.close()
      if (row) choose(+row.dataset.tfI, false)
      if (section) {
        scope = section
        refresh()
      } else if (cmd === 'pin') {
        const id = chosen().id
        options.pins = options.pins.includes(id)
          ? options.pins.filter((v) => v !== id)
          : [id, ...options.pins]
        savePrefs()
        render(at)
      } else if (cmd === 'more') {
        limit += 45
        render(items.length)
      } else if (cmd === 'key') {
        record = true
        detail(hints(chosen()))
      } else if (cmd === 'remove') changeShortcut(null)
      else if (cmd === 'launch' || row) return start()
      input.focus()
    })
    dialog.addEventListener(
      'close',
      () => {
        body.loader?.disconnect()
        dialog.remove()
      },
      { once: true },
    )
    dialog.showModal()
    input.focus()
    render()
    if (local) q('.tf-info small').textContent = 'Loading local tools…'
    load().then((warning) => {
      if (!dialog.open) return
      q('.tf-info small').textContent = warning
      if (record) return
      const id = at > 0 && chosen()?.id
      render()
      if (id && items.some((v) => v.id === id)) choose(items.findIndex((v) => v.id === id))
    })
  }
  function inspect(id) {
    staticList()
    const row = map.get(id)
    return row ? { ...row, blocked: blocked(row) } : null
  }
  async function launch(id, source) {
    staticList()
    if (!map.has(id)) await load()
    return run(map.get(id), source)
  }
  // The guide only needs public tool names. Do not fetch a person's
  // artwork and icon drawers until they open Find or have custom bindings.
  async function guideTools() {
    staticList()
    if ([...options.keys.keys()].some((k) => /^(mine|artwork):/.test(k))) return load()
    if (!PrintProof.available()) return
    const [data, images] = await Promise.all(
      ['catalog', 'image_catalog'].map((k) => LabUI.catalog(k).catch(() => null)),
    )
    for (const row of T.science(data, images)) map.set(row.id, row)
  }
  const assigned = () => [...options.keys].map(([id, k]) => [id, k])
  // Match requests only to Cellfolio's public tools, even when custom keyboard
  // shortcuts refer to a person's private artwork or imported files.
  async function assistantTools() {
    staticList()
    if (PrintProof.available()) {
      const [data, images] = await Promise.all(
        ['catalog', 'image_catalog'].map((k) => LabUI.catalog(k).catch(() => null)),
      )
      for (const row of T.science(data, images)) map.set(row.id, row)
    }
    return [...map.values()].filter((row) => StudioAssistant.canOpen(row.id))
  }
  return { open, inspect, launch, guideTools, assigned, assistantTools }
})()
acts.findTool = ToolFinder.open
