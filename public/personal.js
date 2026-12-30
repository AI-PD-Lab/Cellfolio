let personalDB
function iconsDB() {
  if (!personalDB)
    personalDB = new Promise((resolve, reject) => {
      const req = indexedDB.open('CellfolioPersonalIcons', 1)
      req.onupgradeneeded = () => req.result.createObjectStore('icons', { keyPath: 'id' })
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  return personalDB
}
async function personalStore(action, entry) {
  const db = await iconsDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('icons', action === 'getAll' ? 'readonly' : 'readwrite')
    const store = tx.objectStore('icons')
    const req = action === 'getAll' ? store.getAll() : store[action](entry)
    tx.oncomplete = () => resolve(req.result)
    tx.onerror = tx.onabort = () => reject(tx.error)
  })
}
async function placePersonal(o, x = doc.w / 2, y = doc.h / 2) {
  const f = (Math.min(doc.w, doc.h) * 0.28) / Math.max(o.w, o.h)
  if (o.editable) {
    const v = clone(o.editable)
    if (v.key) await loadIcon(v.key)
    const w = o.w * f,
      h = o.h * f
    return inserted(
      engine.validate({
        ...doc,
        things: [
          item(v.key ? 'icon' : 'image', x - w / 2, y - h / 2, w, h, {
            ...v,
            layerName: o.name,
            iconName: o.name,
          }),
        ],
      }).things[0],
    )
  }
  const { src, trace, vector, pdbCode, name: iconName } = o
  inserted(
    item('image', x - (o.w * f) / 2, y - (o.h * f) / 2, o.w * f, o.h * f, {
      src,
      vector,
      trace,
      pdbCode,
      iconName,
    }),
  )
}
async function personalPanel(el) {
  el.classList.add('personal')
  el.innerHTML =
    '<div id="assetStrip"></div>' +
    btn('createIcon', 'image-plus', 'Image to icon', '', 'border') +
    btn('chemistry', 'flask-conical', 'Chemical structure', '', 'border') +
    btn('proteinIcon', 'waypoints', 'Protein structure', '', 'border') +
    (location.protocol === 'cellfolio:'
      ? '<details class="extraSources"><summary>Import an open session</summary><div class="sourceButtons">' +
        btn('liveChem', 'flask-conical', 'ChemDraw', '', 'border') +
        btn('livePy', 'orbit', 'PyMOL', '', 'border') +
        '</div></details>'
      : '') +
    '<div class="field">' +
    ico('search') +
    '<input type="search" aria-label="Search my icons" placeholder="Search my icons"></div><div class="personalGrid"></div>'
  ArtworkUI.panel(el.querySelector('#assetStrip'))
  const input = el.querySelector('input'),
    grid = el.querySelector('.personalGrid')
  try {
    const list = (await personalStore('getAll')).sort((a, b) => b.created - a.created)
    function show() {
      grid.replaceChildren()
      for (const entry of list.filter((o) =>
        (o.name + ' ' + (o.pdbCode || '')).toLowerCase().includes(input.value.toLowerCase().trim()),
      )) {
        const block = document.createElement('div')
        block.innerHTML =
          '<button class="myArt" title="' +
          esc(entry.name) +
          '"><img alt="" draggable="true" src="' +
          esc(entry.src) +
          '"><span class="clip">' +
          esc(entry.name) +
          '</span></button><button class="personalEdit" title="Manage icon">' +
          ico('ellipsis') +
          '</button>'
        block.querySelector('.myArt').onclick = () => placePersonal(entry)
        block.querySelector('img').ondragstart = (e) =>
          e.dataTransfer.setData('text/cellfolio-personal', entry.id)
        block.querySelector('.personalEdit').onclick = () => {
          modal(
            'Edit icon',
            '<label>Icon name<input id="myName" required maxlength="90" value="' +
              esc(entry.name) +
              '"></label><div class="row"><button id="pngCopy" type="button" class="border">Download PNG</button><button id="removeArt" type="button">Remove from library</button></div>',
            'Save',
            async () => {
              const name = $('#myName').value.trim()
              if (!name) return
              await personalStore('put', { ...entry, name })
              panelUI()
            },
          )
          if (!entry.trace && !entry.editable) {
            $('#myName').parentElement.insertAdjacentHTML(
              'afterend',
              '<button id="restyleCopy" class="border" type="button">Restyle as new icon</button>',
            )
            $('#restyleCopy').onclick = () => {
              dialog.close()
              imageIcon(entry.originalImage || entry.src, entry.name + ' copy')
            }
          }
          if (entry.vector) {
            $('#pngCopy').insertAdjacentHTML(
              'afterend',
              '<button type="button" class="border" id="svgCopy">SVG</button>',
            )
            $('#svgCopy').onclick = () =>
              download(vectorPreview(entry.vector), 'image/svg+xml', 'svg', entry.name)
          }
          $('#pngCopy').onclick = () =>
            download(
              Uint8Array.from(atob(entry.src.split(',')[1]), (c) => c.charCodeAt(0)),
              'image/png',
              'png',
              entry.name,
            )
          if (entry.editable?.trace?.illustration && entry.src.startsWith('data:image/png')) {
            $('#pngCopy').insertAdjacentHTML(
              'afterend',
              '<button type="button" class="border" id="svgCopy">SVG</button>',
            )
            $('#svgCopy').onclick = () =>
              download(partSource({ kind: 'image', ...entry.editable }), 'image/svg+xml', 'svg', entry.name)
          } else if (entry.editable) {
            $('#pngCopy').textContent = 'Download SVG'
            $('#pngCopy').onclick = () =>
              download(
                decodeURIComponent(entry.src.slice(entry.src.indexOf(',') + 1)),
                'image/svg+xml',
                'svg',
                entry.name,
              )
          }
          $('#removeArt').onclick = () => {
            dialog.close()
            modal(
              'Remove icon?',
              '<p>Existing figures will retain their own copy of this image.</p>',
              'Remove from My icons',
              async () => {
                await personalStore('delete', entry.id)
                panelUI()
              },
            )
          }
        }
        grid.append(block)
      }
      if (!grid.children.length)
        grid.innerHTML =
          '<p class="sub">' +
          (list.length
            ? 'No matching icons.'
            : 'Create a reusable icon from an image, chemical drawing, structure file or PDB code. Your icons stay on this device.') +
          '</p>'
      icons()
    }
    input.oninput = show
    show()
  } catch {
    grid.textContent = 'Local icon storage is unavailable.'
  }
}
stage.addEventListener('drop', async (e) => {
  const key = e.dataTransfer.getData('text/cellfolio-personal')
  if (key) {
    const point = pos(e),
      record = await personalStore('get', key)
    if (record) placePersonal(record, ...point)
  }
})
function saveIconForm(build) {
  const form = dialog.querySelector('form')
  form.onsubmit = async (e) => {
    e.preventDefault()
    const name = $('#iconTitle').value.trim()
    if (!name) {
      $('#iconTitle').focus()
      return
    }
    const submit = form.querySelector('button.primary')
    submit.disabled = true
    try {
      const data = await build()
      const entry = { id: id(), name, created: Date.now(), ...data }
      await personalStore('put', entry)
      if (!form.isConnected || !dialog.open) return
      const add = $('#alsoInsert').checked
      dialog.close()
      openPanel('personal')
      if (add) placePersonal(entry)
      toast('Saved to My icons')
    } catch (error) {
      form.querySelector('.iconError').textContent = error.message
      submit.disabled = false
    }
  }
}
const iconFields =
  '<label>Icon name<input required maxlength="90" id="iconTitle" placeholder="Name your icon"></label><label class="row"><input type="checkbox" checked id="alsoInsert"> Add to this figure</label><p class="iconError" role="status"></p>'
function emptyCanvas(w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}
function cutBackground(data, w, h, threshold) {
  // Only remove matching pixels connected to the outside edge.
  const seen = new Uint8Array(w * h),
    queue = new Int32Array(w * h)
  let tail = 0,
    head = 0
  const base = [0, w - 1, w * (h - 1), w * h - 1].map((i) => data.slice(4 * i, 4 * i + 4))
  const distance = (a, b) => Math.max(...[0, 1, 2].map((k) => Math.abs(a[k] - b[k])))
  const score = (c) => base.filter((q) => distance(c, q) <= threshold).length
  const bg = base.sort((a, b) => score(b) - score(a))[0]
  if (bg[3] < 12) return
  function push(i) {
    if (seen[i]) return
    seen[i] = 1
    const j = 4 * i
    if (
      data[j + 3] &&
      Math.max(Math.abs(data[j] - bg[0]), Math.abs(data[j + 1] - bg[1]), Math.abs(data[j + 2] - bg[2])) >
        threshold
    )
      return
    data[j + 3] = 0
    queue[tail++] = i
  }
  for (let x = 0; x < w; x++) {
    push(x)
    push(w * (h - 1) + x)
  }
  for (let y = 0; y < h; y++) {
    push(w * y)
    push(w * y + w - 1)
  }
  while (head < tail) {
    const i = queue[head++]
    if (i % w) push(i - 1)
    if (i % w < w - 1) push(i + 1)
    if (i >= w) push(i - w)
    if (i < w * (h - 1)) push(i + w)
  }
}
async function imageIcon(src, name) {
  const img = new Image()
  img.src = src
  try {
    await img.decode()
  } catch {
    return toast('Could not decode the image.')
  } finally {
    if (src.startsWith('blob:')) URL.revokeObjectURL(src)
  }
  const ratio = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight))
  const w = Math.max(1, Math.round(img.naturalWidth * ratio)),
    h = Math.max(1, Math.round(img.naturalHeight * ratio))
  const source = emptyCanvas(w, h),
    ctx = source.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(img, 0, 0, w, h)
  iconStudio(source, name)
}
acts.createIcon = () => {
  const file = document.createElement('input')
  file.type = 'file'
  file.accept = 'image/png,image/jpeg,image/webp,image/svg+xml'
  file.onchange = () => {
    const f = file.files[0]
    if (!f) return
    if (f.size > 15000000) return toast('Choose an image under 15 MB.')
    imageIcon(URL.createObjectURL(f), f.name.replace(/\.[^.]+$/, ''))
  }
  file.click()
}
acts.reuseImage = () => imageIcon(one().src, one().iconName || 'My icon')
let transferNumber = 0
acts.proteinIcon = () => {
  const desktop = location.protocol === 'cellfolio:'
  const ticket = ++transferNumber
  modal(
    'Protein structures',
    '<div class="importBox prImport">' +
      '<div class="prImportFile"><div><strong>Open your structure</strong><p>Open a PDB, mmCIF, PyMOL or ChimeraX file on this device.</p></div>' +
      '<input id="pdbFile" accept=".pdb,.ent,.cif,.mmcif,.cif.gz,.pdb.gz,.mmcif.gz,.pse,.pze,.psw,.pzw,.cxs" type="file" hidden><button type="button" id="browsePdb" class="border">' +
      ico('folder-open') +
      ' Open file</button></div>' +
      '<div class="prLibraryTitle"><strong>Included drawings</strong><span id="prCount" role="status"></span></div>' +
      '<div class="prSearch">' +
      ico('search') +
      '<input type="search" maxlength="96" autocomplete="off" placeholder="Search by name or PDB code" aria-label="Search by name or PDB code" id="prFind"></div>' +
      '<div id="prLibrary" role="group" aria-label="Included protein structures"></div>' +
      '<details id="prArchive"><summary>Look up another PDB code</summary><div class="row"><input aria-label="RCSB PDB code" maxlength="12" placeholder="1UBQ" id="pdbEntry"><button class="primary" type="submit">Load</button></div>' +
      '<label class="prToggle"><input type="checkbox" id="prDownload">Get the latest archive file even if the drawing is included</label><p class="sub">Archive lookup sends only the code to RCSB. The included drawings use the first model and work offline.</p></details>' +
      (desktop
        ? '<details><summary>Import an open session</summary><div class="row"><button type="button" class="border" data-a="livePy">PyMOL live</button><button type="button" class="border" id="fromPy">Manual</button><button type="button" class="border" id="fromCx">ChimeraX</button></div><div id="handoff"></div></details>'
        : '') +
      '<p class="iconError" role="status"></p></div>',
  )
  const error = $('.iconError'),
    form = $('#dialog form')
  const active = () => ticket === transferNumber && dialog.open && form.isConnected
  function accept(data, label, code) {
    if (!active()) return
    try {
      proteinPreview(data, label, code)
    } catch (e) {
      error.textContent = e.message
    }
  }
  const included = ProteinArt.index().map((code) => ({
    code,
    name: byId['p' + code]?.name || 'PDB ' + code,
  }))
  const library = $('#prLibrary'),
    filter = $('#prFind')
  let shown = []
  const lazy = new IntersectionObserver(
    (events) => {
      for (const entry of events) {
        if (!entry.isIntersecting) continue
        const img = entry.target
        lazy.unobserve(img)
        loadIcon(img.dataset.source)
          .then((src) => (img.src = src))
          .catch(() => (img.hidden = true))
      }
    },
    { root: library, rootMargin: '90px' },
  )
  dialog.addEventListener('close', () => lazy.disconnect(), { once: true })
  function refresh() {
    error.textContent = ''
    lazy.disconnect()
    const terms = filter.value
      .trim()
      .toUpperCase()
      .replace(/^PDB_0000/, '')
      .split(/\s+/)
    shown = included.filter(({ code, name }) =>
      terms.every((t) => (code + ' ' + name.toUpperCase()).includes(t)),
    )
    $('#prCount').textContent =
      (shown.length === included.length ? shown.length : shown.length + ' of ' + included.length) +
      ' · offline'
    library.innerHTML = shown.length
      ? shown
          .map(
            ({ code, name }) =>
              '<button type="button" data-pr-code="' +
              code +
              '" title="' +
              esc(name + ' · ' + code) +
              '"><img alt="" data-source="p' +
              code +
              '"><strong>' +
              esc(name) +
              '</strong><span>' +
              code +
              '</span></button>',
          )
          .join('')
      : '<div class="prEmpty"><strong>No matching drawing</strong><p>Open a file or look up a PDB code in the archive.</p><button class="border" type="button" data-pr-open>Look up a code</button></div>'
    library.scrollTop = 0
    for (const img of library.querySelectorAll('img')) lazy.observe(img)
  }
  filter.oninput = refresh
  filter.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (shown.length) accept(null, shown[0].name, shown[0].code)
      else library.querySelector('[data-pr-open]')?.click()
    }
  }
  library.onclick = (e) => {
    const code = e.target.closest('button')?.dataset.prCode
    if (code) return accept(null, byId['p' + code]?.name || code, code)
    if (e.target.closest('[data-pr-open]')) {
      $('#prArchive').open = true
      if (ProteinArt.validCode(filter.value.trim()))
        $('#pdbEntry').value = filter.value.trim().toUpperCase()
      $('#pdbEntry').focus()
    }
  }
  refresh()
  form.onsubmit = async (e) => {
    e.preventDefault()
    const code = $('#pdbEntry').value.trim().toUpperCase()
    if (!ProteinArt.validCode(code)) {
      error.textContent = 'Enter a PDB code such as 1UBQ or an extended ID.'
      return
    }
    if (!$('#prDownload').checked && ProteinArt.inLibrary(code))
      return accept(null, byId['p' + code.replace(/^PDB_0000/, '')]?.name || 'PDB ' + code, code)
    error.textContent = 'Retrieving structure…'
    try {
      const result = desktop
        ? await (
            await fetch('/api/structure?format=cif&pdb=' + code, { signal: AbortSignal.timeout(24000) })
          ).json()
        : { data: await ProteinArt.download(code) }
      if (result.error) throw Error(result.error)
      accept(result.data, 'PDB ' + code, code)
    } catch (e) {
      if (active()) error.textContent = e.message + ' You can also open a local PDB or mmCIF file.'
    }
  }
  async function importFile(f) {
    if (!f) return
    if (SessionUI.supports(f)) return SessionUI.open(f)
    try {
      const data = await ProteinUI.readFile(f)
      accept(data, f.name.replace(/(?:\.gz)?$/i, '').replace(/\.[^.]+$/, ''))
    } catch (e) {
      if (active()) error.textContent = e.message
    }
  }
  $('#browsePdb').onclick = () => $('#pdbFile').click()
  $('#pdbFile').onchange = (e) => importFile(e.target.files[0])
  for (const name of ['dragenter', 'dragover', 'dragleave', 'drop'])
    form.addEventListener(name, (e) => {
      e.stopPropagation()
      e.preventDefault()
      const zone = form.querySelector('.prImportFile')
      zone.classList.toggle('prOver', name === 'dragover' || name === 'dragenter')
      if (name === 'drop') importFile(e.dataTransfer?.files[0])
    })
  if (!desktop) return
  let key, interval
  function cancel() {
    clearInterval(interval)
    if (key) fetch('/api/structure?key=' + key + '&cancel=1').catch(() => {})
    key = null
  }
  dialog.addEventListener('close', cancel, { once: true })
  async function transfer(py) {
    cancel()
    const name = py ? 'PyMOL' : 'ChimeraX'
    try {
      const r = await (await fetch('/api/structure', { method: 'POST' })).json()
      if (!active() || !r.key) return
      key = r.key
      const file = r.file.includes(' ') ? '"' + r.file + '"' : r.file
      const command = py ? 'save ' + file + ', sele, state=1' : 'save ' + file + ' selectedOnly true'
      $('#handoff').innerHTML =
        '<p class="sub">Select protein residues in ' +
        name +
        ', then run this command there. Cellfolio will open the exported selection automatically.</p><input readonly id="transferCommand"><button type="button" class="border" id="copyCmd">Copy command</button>'
      $('#transferCommand').value = command
      $('#copyCmd').onclick = () => {
        $('#transferCommand').select()
        if (document.execCommand('copy')) $('#copyCmd').textContent = 'Copied'
      }
      error.textContent = 'Waiting for ' + name + '…'
      const thisKey = key
      interval = setInterval(async () => {
        try {
          const result = await (await fetch('/api/structure?key=' + thisKey)).json()
          if (!active() || key !== thisKey || result.waiting) return
          cancel()
          if (result.error) throw Error(result.error)
          accept(result.data, name + ' selection')
        } catch (e) {
          error.textContent = e.message
          cancel()
        }
      }, 1100)
    } catch {
      error.textContent = 'Could not start transfer. Use Choose PDB or mmCIF file instead.'
    }
  }
  $('#fromPy').onclick = () => transfer(true)
  $('#fromCx').onclick = () => transfer(false)
}
