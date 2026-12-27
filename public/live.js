// The renderer only chooses an open document, object or session. All filesystem
// operations stay in the local desktop process.
async function liveImport(app) {
  const py = app === 'pymol',
    title = py ? 'PyMOL' : 'ChemDraw'
  modal(
    'Import from ' + title,
    '<div class="liveImport"><div id="appSource"></div><p class="sub" id="appStatus" role="status"></p><div id="appPreview"></div><div class="liveRow" id="appActions"></div><button type="button" class="border" id="refreshLive">' +
      ico('refresh-cw') +
      'Refresh</button></div>',
  )
  const el = $('.liveImport'),
    source = $('#appSource'),
    status = $('#appStatus'),
    preview = $('#appPreview'),
    actions = $('#appActions')
  const current = () => el.isConnected && dialog.open
  const button = (area, label, fn, primary = false) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = primary ? 'primary' : 'border'
    b.textContent = label
    b.onclick = fn
    area.append(b)
    return b
  }
  function select(label, entries, value) {
    const field = document.createElement('label'),
      s = document.createElement('select')
    field.textContent = label
    s.setAttribute('aria-label', label)
    for (const [key, text] of entries) s.add(new Option(text, key))
    if (value != null) s.value = value
    field.append(s)
    source.append(field)
    return s
  }
  let processing = false
  async function request(args) {
    if (processing) return
    processing = true
    status.textContent =
      args.action === 'list'
        ? 'Looking for open documents…'
        : args.action === 'render' && py
          ? 'Rendering the current view in PyMOL…'
          : 'Connecting to ' + title + '…'
    preview.replaceChildren()
    for (const b of el.querySelectorAll('button,select')) b.disabled = true
    try {
      const res = await fetch('/api/live', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Cellfolio-Import': '1' },
        body: JSON.stringify({ app, ...args }),
      })
      const result = await res.json()
      if (!current()) return
      if (result.error) throw Error(result.error)
      return result
    } catch (e) {
      if (current()) status.textContent = e.message
    } finally {
      processing = false
      for (const b of el.querySelectorAll('button,select')) b.disabled = false
    }
  }
  async function load(pid) {
    source.replaceChildren()
    actions.replaceChildren()
    const res = await request({ action: 'list', pid })
    if (!res) return
    if (py) {
      const session = select(
        'Session',
        res.windows.map((o) => [o.pid, o.name + (o.gui ? '' : ' · headless')]),
        res.pid,
      )
      session.onchange = () => load(+session.value)
      const obj = select(
        'Object or selection for a protein icon',
        res.objects.map((o) => [
          o.name,
          o.name + (o.selection ? ' · selection' : ' · ' + o.atoms + ' atoms'),
        ]),
      )
      status.textContent =
        'Current view captures the full scene. A protein icon uses the selected coordinates and opens the styling controls.'
      button(actions, 'Current view', () => capture({ action: 'render', pid: res.pid }), true)
      if (res.objects.length)
        button(actions, 'Protein icon', () => capture({ action: 'trace', pid: res.pid, object: obj.value }))
    } else if (!res.running) {
      status.textContent = 'Open ChemDraw and choose a drawing to import.'
      button(
        actions,
        'Launch ChemDraw',
        async () => {
          if (await request({ action: 'launch' })) load()
        },
        true,
      )
    } else if (!res.documents.length) status.textContent = 'Open a ChemDraw drawing, then refresh.'
    else {
      const doc = select(
        'Open drawing',
        res.documents.map((o) => [o.id, o.name]),
      )
      status.textContent =
        'Capture the whole drawing, or select a structure in ChemDraw and choose Selection.'
      button(actions, 'Entire drawing', () => capture({ action: 'render', document: doc.value }), true)
      button(actions, 'Selection', () => capture({ action: 'selection', document: doc.value }))
    }
  }
  async function capture(args) {
    const result = await request(args)
    if (!result) return
    if (result.pdb) {
      try {
        parseChains(result.pdb)
        dialog.close()
        proteinPreview(result.pdb, result.name)
      } catch (e) {
        status.textContent = e.message + ' Try Current view for non-protein objects.'
      }
      return
    }
    const img = new Image()
    img.src = result.src
    try {
      await img.decode()
    } catch {
      status.textContent = 'Cannot read the exported image.'
      return
    }
    if (!current()) return
    const name = result.name.replace(/\.cdxml?$/i, '').slice(0, 90)
    source.replaceChildren()
    actions.replaceChildren()
    preview.replaceChildren(img)
    status.textContent = title + ' · ' + img.naturalWidth + ' × ' + img.naturalHeight + ' px · PNG snapshot'
    button(
      actions,
      'Add to figure',
      () => {
        dialog.close()
        placePersonal({ name, src: result.src, w: img.naturalWidth, h: img.naturalHeight })
      },
      true,
    )
    button(actions, 'Save to My icons', async (e) => {
      e.target.disabled = true
      try {
        await personalStore('put', {
          id: id(),
          name,
          created: Date.now(),
          src: result.src,
          w: img.naturalWidth,
          h: img.naturalHeight,
        })
        if (current()) {
          dialog.close()
          openPanel('personal')
          toast('Saved to My icons')
        }
      } catch {
        status.textContent = 'Could not save this icon.'
        e.target.disabled = false
      }
    })
    button(actions, 'Restyle', () => {
      dialog.close()
      imageIcon(result.src, name)
    })
  }
  $('#refreshLive').onclick = () => load()
  load()
}
acts.liveChem = () => liveImport('chemdraw')
acts.livePy = () => liveImport('pymol')
