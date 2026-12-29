// Project-wide linked styles, grouped symbols and instance overrides.
acts.links = () => linkEditor()
acts.swatches = () => linkEditor('colors')
function linkEditor(start = 'symbol') {
  const F = FigureLinks,
    B = Artboards,
    picker = document.createElement('dialog')
  picker.id = 'linkEditor'
  picker.setAttribute('aria-label', 'Symbols and global colors')
  document.body.appendChild(picker)
  let d = doc,
    ids = sel.slice(),
    tab = start,
    dirty = false,
    ink = 'color'
  let symbol = one()?.symbol?.id || '',
    instance = one()?.symbol?.instance || '',
    swatch = one()?.inks?.color || ''
  const q = (s) => picker.querySelector(s)
  const selected = () => d.things.filter((o) => ids.includes(o.id))
  const linkCaption = {
    paint: 'Fill & parts',
    stroke: 'Stroke',
    wording: 'Text content',
    type: 'Typography',
    geometry: 'Shape & brush',
    effects: 'Effects',
    crop: 'Crop & flip',
    size: 'Size & angle',
  }
  function button(key, icon, label, cls = '', disabled = false, extra = '') {
    return (
      '<button data-link="' +
      key +
      '" class="' +
      cls +
      '" ' +
      (disabled ? ' disabled ' : '') +
      extra +
      '>' +
      (icon ? ico(icon) : '') +
      '<span>' +
      esc(label) +
      '</span></button>'
    )
  }
  const input = (key, label, value, extra = '') =>
    '<label class="lkLabel">' +
    esc(label) +
    '<input id="' +
    key +
    '" type="text" maxlength="100" value="' +
    esc(value) +
    '" ' +
    extra +
    '></label>'
  picker.innerHTML =
    '<div class="bdHead"><strong>' +
    ico('component') +
    ' Linked artwork</strong><div class="spacer"></div><div class="lkTabs">' +
    button('symbol', 'component', 'Symbols') +
    button('colors', 'palette', 'Global colors') +
    '</div><div class="spacer"></div><button title="Close" data-link="close">' +
    ico('x') +
    '</button></div>' +
    '<div class="lkBody"><div class="lkLibrary"><div id="lkList"></div><div id="lkShelf"></div></div><div id="lkMain"></div></div>' +
    '<div class="bdFoot"><span id="lkNote" role="status"></span><div class="spacer"></div>' +
    button('close', '', 'Cancel', 'border') +
    button('done', 'check', 'Done', 'primary') +
    '</div>'
  picker.onclose = () => picker.remove()
  const note = (message = '', warn = false) => {
    q('#lkNote').textContent = message
    q('#lkNote').className = warn ? 'bdError' : ''
  }
  const link = (options, targets = ids, op = 'symbol') => {
    try {
      const result = engine.author.edit(d, [{ op, options, ids: targets }])
      d = result.doc
      ids = result.selection
      dirty = dirty || options.action !== 'select'
      note()
      return true
    } catch (error) {
      note(error.message.replace(/^Command \d+ · \w+ · /, ''), true)
      return false
    }
  }
  const color = (action, options = {}) => link({ action, ...options }, ids, 'swatch')
  const go = () => {
    picker.close()
    if (dirty || d !== doc) {
      if (dirty) snapshot()
      linkSnapshot = null
      doc = d
      sel = ids
      mode = 'select'
      toolbar()
      if (home.hidden) fit()
      finish()
    } else setSelection(ids)
  }
  const instanceItems = (entry) => {
    if (!entry) return []
    const things = B.page(d, entry.board).things,
      keys = new Set(entry.ids)
    return things.filter((o) => keys.has(o.id))
  }
  const preview = async (el, items) => {
    if (!items.length || !el) return
    const box = geo.box(items)
    const margin = Math.max(
      12,
      ...items.map((o) => Math.max(4 * (o.weight || 0), o.unit || 0, o.fs * 0.4 || 0)),
    )
    const page = {
      name: 'Preview',
      w: box.w + 2 * margin,
      h: box.h + 2 * margin,
      things: items.map((o) => ({ ...o, x: o.x - box.x + margin, y: o.y - box.y + margin, hidden: false })),
    }
    try {
      await loadDoc(page)
      if (el.isConnected) el.innerHTML = miniSvg(page)
    } catch {
      el.textContent = 'Unavailable'
    }
  }
  function card(key, id, label, detail, art, active) {
    return (
      '<button data-link="' +
      key +
      '" data-ref="' +
      id +
      '" class="lkCard ' +
      (active ? 'active' : '') +
      '">' +
      art +
      '<span class="clip">' +
      esc(label) +
      '<small>' +
      esc(detail) +
      '</small></span></button>'
    )
  }
  const blocked = () => selected().some((o) => o.locked)
  const blank = (icon, title, body) =>
    '<div class="lkBlank">' + ico(icon) + '<h2>' + esc(title) + '</h2><p>' + esc(body) + '</p></div>'
  let slot = null,
    highlight = null
  function symbolBody(symbols) {
    const choices = selected()
    highlight = symbols.find((v) => v.id === symbol)
    if (!highlight && symbol !== 'new') highlight = symbols[0]
    symbol = highlight?.id || 'new'
    slot = highlight?.instances.find((c) => c.id === instance) || highlight?.instances[0]
    instance = slot?.id
    const list = q('#lkList')
    list.innerHTML =
      symbols
        .map((s) =>
          card(
            'choose',
            s.id,
            s.name,
            s.instances.length === 1 ? '1 instance' : s.instances.length + ' instances',
            '<span class="lkIcon"></span>',
            symbol === s.id,
          ),
        )
        .join('') || '<div class="lkEmpty">Symbols you create will be available on every artboard.</div>'
    list.querySelectorAll('.lkIcon').forEach((el, i) => preview(el, instanceItems(symbols[i].instances[0])))
    q('#lkShelf').innerHTML = button(
      'new',
      'plus',
      'New from selection',
      'border',
      !ids.length || blocked() || choices.some((o) => o.symbol),
    )
    if (!highlight) {
      if (!ids.length || choices.some((o) => o.symbol) || blocked()) {
        q('#lkMain').innerHTML =
          blank(
            'component',
            'Turn artwork into a symbol',
            'Select a shape, an icon or a set of layers. Changes to a symbol can update every copy, even on another artboard.',
          ) + button('close', 'mouse-pointer-2', 'Select artwork', 'border')
        return
      }
      q('#lkMain').innerHTML =
        '<div class="lkArtwork"></div><h2>Create a symbol</h2><p>Duplicate on the canvas or place another copy from this panel. Copies can have different positions and sizes.</p>' +
        input(
          'lkName',
          'Symbol name',
          choices[0].layerName ||
            choices[0].iconName ||
            choices[0].text?.slice(0, 65) ||
            'Symbol ' + (symbols.length + 1),
        ) +
        (choices.length > 1
          ? '<label class="bdInline"><input type="checkbox" id="lkGroup" checked>Group the ' +
            choices.length +
            ' layers</label>'
          : '') +
        button('create', 'component', 'Create symbol', 'primary')
      preview(q('.lkArtwork'), choices)
      return
    }
    const items = instanceItems(slot)
    const paused = items.some((o) => o.symbol.paused)
    const applicability = {
      stroke: ['rect', 'ellipse', 'path', 'arrow', 'leader', 'line'],
      wording: ['text'],
      type: ['text'],
      geometry: ['path', 'strand', 'line', 'arrow', 'rect', 'leader', 'icon'],
      crop: ['image', 'icon', 'strand'],
    }
    const relevant = (k) => !applicability[k] || items.some((o) => applicability[k].includes(o.kind))
    const controls = F.channels
      .filter(relevant)
      .map((k) => {
        const n = items.filter((o) => o.symbol.local.includes(k)).length
        return (
          '<label title="' +
          (k === 'size' ? 'Position is always independent.' : 'Sync this property between copies.') +
          '"><input data-sync="' +
          k +
          '" type="checkbox"' +
          (!n ? ' checked' : '') +
          (n && n < items.length ? ' data-mixed' : '') +
          (paused ? ' disabled' : '') +
          '>' +
          linkCaption[k] +
          '</label>'
        )
      })
      .join('')
    const boardNames = new Map(B.list(d).map((p) => [p.id, p.name]))
    q('#lkMain').innerHTML =
      '<div class="lkRow lkIntro"><div class="lkArtwork"></div><div>' +
      input('lkName', 'Symbol name', highlight.name) +
      '<div class="lkRow">' +
      button('rename', 'pencil', 'Rename', 'border') +
      button('place', 'copy-plus', 'Place copy', 'primary') +
      '</div></div></div>' +
      '<div class="lkRow"><label class="lkLabel">Instance<select id="lkInstance">' +
      highlight.instances
        .map(
          (c, i) =>
            '<option value="' +
            i +
            '"' +
            (slot === c ? ' selected' : '') +
            '>' +
            esc(boardNames.get(c.board)) +
            ' · ' +
            (i + 1) +
            (c.paused ? ' · Paused' : '') +
            '</option>',
        )
        .join('') +
      '</select></label>' +
      button('locate', 'scan-search', 'Show on canvas', 'border') +
      '</div>' +
      '<div class="lkRow"><h3>Sync changes</h3><div class="spacer"></div>' +
      button(
        paused ? 'resume' : 'pause',
        paused ? 'play' : 'pause',
        paused ? 'Resume sync' : 'Pause sync',
      ) +
      '</div>' +
      '<div class="lkChannels">' +
      controls +
      '</div>' +
      '<p>' +
      (paused
        ? 'Edits stay local to this instance until sync resumes.'
        : 'Uncheck a setting to edit it independently. Locked layers keep their current appearance.') +
      '</p>' +
      '<div class="lkRow lkApply">' +
      button(
        'pull',
        'arrow-down-to-line',
        'Use other copy',
        'border',
        highlight.instances.length < 2 || paused,
      ) +
      button(
        'push',
        'arrow-up-from-line',
        'Apply to others',
        'border',
        highlight.instances.length < 2 || paused,
      ) +
      button('detach', 'unlink', 'Detach', 'border') +
      '<div class="spacer"></div>' +
      button('remove', '', 'Unlink all', 'lkDanger') +
      '</div>'
    for (const c of picker.querySelectorAll('input[data-mixed]')) c.indeterminate = true
    preview(q('.lkArtwork'), items)
  }
  function colorBody(colors) {
    const list = q('#lkList'),
      items = selected()
    const active = colors.find((c) => c.id === swatch) || (swatch !== 'new' ? colors[0] : null)
    swatch = active?.id || 'new'
    const sample = active?.color || items[0]?.color || '#6646DC'
    list.innerHTML =
      colors
        .map((c) =>
          card(
            'color',
            c.id,
            c.name,
            c.color + '  ·  ' + c.uses + ' linked',
            '<i style="background:' + c.color + '"></i>',
            active === c,
          ),
        )
        .join('') || '<div class="lkEmpty">Create a color here or sample the colors in your figure.</div>'
    q('#lkShelf').innerHTML =
      button('addColor', 'plus', 'New color', 'border') + button('sample', 'pipette', 'Sample project')
    const palette = F.palette(B.items(d)).slice(0, 40)
    const choices = [
      ['color', 'Fill, text or line'],
      ['stroke', 'Shape outline'],
      ['end', 'Gradient stop'],
      ['shadow', 'Shadow'],
    ]
    q('#lkMain').innerHTML =
      '<h2>' +
      (active ? 'Global color' : 'Create a global color') +
      '</h2><p>Changing a named color updates all its linked layers. Editing a layer’s color directly unlinks that paint.</p>' +
      '<div class="lkRow lkPalette">' +
      input('lkPaintName', 'Name', active?.name || 'Color ' + (colors.length + 1)) +
      '<label class="lkLabel">Color<div class="lkHex"><input type="color" id="lkValue" value="' +
      sample +
      '"><input type="text" id="lkHex" value="' +
      sample +
      '" maxlength="7" spellcheck="false"></div></label>' +
      button('saveColor', 'check', active ? 'Update' : 'Save', 'primary') +
      '</div>' +
      (palette.length
        ? '<h3>In this project</h3><div class="lkPaletteGrid">' +
          palette
            .map(
              (c) =>
                '<button data-link="choosePaint" data-ref="' +
                c.color +
                '" title="' +
                c.color +
                ' · ' +
                c.count +
                ' uses" style="background:' +
                c.color +
                '"></button>',
            )
            .join('') +
          '</div>'
        : '') +
      '<div class="lkRow"><label class="lkLabel">Selected layers<select id="lkTarget">' +
      choices
        .map(
          ([v, t]) => '<option value="' + v + '"' + (ink === v ? ' selected' : '') + '>' + t + '</option>',
        )
        .join('') +
      '</select></label>' +
      button('use', 'link', 'Link to color', 'border', !items.length || blocked()) +
      button('unlink', 'unlink', 'Unlink', 'border', !items.some((o) => o.inks?.[ink])) +
      '</div>' +
      (active
        ? '<div class="lkRow">' +
          button('select', 'scan', 'Select linked layers', 'border', !active.uses) +
          '<div class="spacer"></div>' +
          button('deleteColor', 'trash-2', 'Delete color', 'lkDanger') +
          '</div>'
        : '') +
      (palette.length
        ? '<div class="lkReplace"><h3>Replace a color once</h3><div class="lkRow"><select id="lkSource" aria-label="Color to replace">' +
          palette.map((c) => '<option>' + c.color + '</option>').join('') +
          '</select>' +
          ico('arrow-right') +
          '<span id="lkTo">' +
          sample +
          '</span><div class="spacer"></div>' +
          button('replace', 'replace', 'Replace', 'border') +
          '</div><label class="bdInline"><input type="checkbox" id="lkAll">All artboards · skip locked layers</label><p>Otherwise changes apply to the selection, or this artboard when nothing is selected.</p></div>'
        : '')
  }
  function render() {
    const body = q('#lkMain'),
      list = q('#lkList')
    const pos = list.scrollTop,
      top = body.scrollTop
    for (const b of picker.querySelectorAll('.lkTabs button'))
      b.classList.toggle('active', b.dataset.link === tab)
    const info = F.summary(d)
    if (tab === 'symbol') symbolBody(info.symbols)
    else colorBody(info.swatches)
    icons()
    list.scrollTop = pos
    body.scrollTop = top
    if (!q('#lkNote').textContent)
      note(
        ids.length
          ? ids.length + ' selected · ' + B.list(d).find((p) => p.active).name
          : 'Select layers to link on the canvas.',
      )
  }
  function focusInstance() {
    if (!slot) return
    d = B.choose(d, slot.board)
    ids = slot.ids.slice()
  }
  function updateColor(v) {
    if (!/^#[a-f\d]{6}$/i.test(v)) return
    q('#lkValue').value = v
    q('#lkHex').value = v.toUpperCase()
    if (q('#lkTo')) q('#lkTo').textContent = v.toUpperCase()
  }
  picker.oninput = (e) => {
    if (['lkValue', 'lkHex'].includes(e.target.id)) updateColor(e.target.value)
  }
  picker.onchange = (e) => {
    const f = e.target
    if (f.dataset.sync) {
      focusInstance()
      const key = f.dataset.sync
      const data = selected().map((o) => ({
        op: 'symbol',
        ids: [o.id],
        options: {
          action: 'options',
          local: [...new Set(o.symbol.local.filter((k) => k !== key).concat(f.checked ? [] : [key]))],
        },
      }))
      try {
        d = engine.author.edit(d, data).doc
        dirty = true
        note('Sync settings updated.')
      } catch (error) {
        note(error.message, true)
      }
      render()
    }
    if (f.id === 'lkInstance') {
      instance = highlight.instances[+f.value].id
      render()
    }
    if (f.id === 'lkTarget') {
      ink = f.value
      q('[data-link=unlink]').disabled = !selected().some((o) => o.inks?.[ink])
    }
  }
  picker.onclick = (e) => {
    const el = e.target.closest('button[data-link]')
    if (!el) return
    const key = el.dataset.link
    if (key === 'close') return picker.close()
    if (key === 'done') return go()
    note()
    if (key === 'symbol' || key === 'colors') {
      tab = key
      render()
      return
    }
    if (key === 'new' || key === 'choose') {
      symbol = el.dataset.ref || 'new'
      instance = ''
      render()
      if (key === 'new') q('#lkName')?.select()
      return
    }
    if (key === 'color' || key === 'addColor') {
      swatch = el.dataset.ref || 'new'
      render()
      return
    }
    if (key === 'choosePaint') {
      updateColor(el.dataset.ref)
      return
    }
    if (key === 'create') {
      const idValue = id()
      if (
        !link({
          action: 'create',
          id: idValue,
          name: q('#lkName').value,
          group: q('#lkGroup')?.checked ?? true,
        })
      )
        return
      symbol = idValue
      instance = ''
      note('Symbol created. Duplicate it here or on another artboard.')
    } else if (key === 'locate') {
      focusInstance()
      return go()
    } else if (key === 'place') {
      const items = instanceItems(slot),
        box = geo.box(items)
      const opts =
        slot.board === B.active(d)
          ? {
              x: Math.min(d.w - box.w - 8, Math.max(0, box.x + 36)),
              y: Math.min(d.h - box.h - 8, Math.max(0, box.y + 36)),
            }
          : {}
      if (!link({ action: 'place', id: symbol, instance, ...opts }, [])) return
      return go()
    } else if (key === 'rename') {
      if (!link({ action: 'rename', name: q('#lkName').value, id: symbol }, [])) return
    } else if (['pull', 'push', 'pause', 'resume', 'remove', 'detach'].includes(key)) {
      focusInstance()
      if (!link({ action: key, id: symbol })) return
      note(
        {
          pull: 'Synchronized from another copy.',
          push: 'Applied to linked copies.',
          remove: 'Links removed. Artwork kept.',
          detach: 'This copy is now independent.',
        }[key] || '',
      )
    } else if (key === 'sample') {
      if (!color('sample', { all: true })) return
      swatch = ''
    } else if (['saveColor', 'use'].includes(key)) {
      const fresh = swatch === 'new',
        keyId = fresh ? id() : swatch
      const values = { id: keyId, name: q('#lkPaintName').value, color: q('#lkHex').value }
      if (!fresh && key === 'use') {
        const saved = d.swatches.find((s) => s.id === keyId)
        if (values.color.toUpperCase() !== saved.color || values.name !== saved.name)
          return note('Update this color first or select another saved color.', true)
        if (!color('use', { id: swatch, target: ink })) return
      } else if (
        !color(fresh ? 'add' : 'update', {
          ...values,
          ...(fresh && key === 'use' ? { apply: true, target: ink } : {}),
        })
      )
        return
      swatch = keyId
      note(key === 'use' ? 'Linked to ' + values.name + '.' : 'Saved ' + values.name + '.')
    } else if (key === 'replace') {
      if (
        !color('replace', {
          from: q('#lkSource').value,
          color: q('#lkHex').value,
          all: q('#lkAll').checked,
        })
      )
        return
      note('Color replacement staged. Choose Done to apply.')
    } else if (['unlink', 'deleteColor', 'select'].includes(key)) {
      if (!color(key === 'deleteColor' ? 'delete' : key, { id: swatch, target: ink })) return
      if (key === 'select') return go()
      if (key === 'deleteColor') swatch = ''
    }
    render()
  }
  picker.onkeydown = (e) => {
    e.stopPropagation()
    if (e.key === 'Enter' && e.target.matches('input[type=text]')) {
      e.preventDefault()
      q('[data-link=' + (tab === 'colors' ? 'saveColor' : highlight ? 'rename' : 'create') + ']')?.click()
    }
  }
  picker.showModal()
  render()
}
