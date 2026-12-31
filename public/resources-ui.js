// Resource management always changes the embedded copy. A local file is
// read only when the user explicitly selects it, and its path is discarded.
const ResourceUI = (() => {
  const B = Artboards,
    R = FigureResources,
    Pack = ProjectPackage,
    A = engine.author,
    G = createGeometry()
  const iconify = (root) => lucide.createIcons({ root })
  const button = (key, icon, title, cls = '', small = false) =>
    `<button type="button" class="${cls}" data-rm="${key}" title="${esc(title)}" aria-label="${esc(title)}">${icon ? ico(icon) : ''}${small ? '' : esc(title)}</button>`
  const dropdown = (key, options, title, selected) =>
    `<select aria-label="${esc(title)}" id="rm${key}">${(Array.isArray(options) ? options : Object.entries(options)).map(([k, v]) => `<option value="${esc(k)}"${selected === k ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select>`
  const check = (key, title, start = false) =>
    `<label class="rmCheck"><input id="rm${key}" type="checkbox" ${start ? 'checked' : ''}>${esc(title)}</label>`
  const note = (s) => '<p class="rmNote">' + esc(s) + '</p>'
  const field = (id, label, name = '', placeholder = '') =>
    `<label>${esc(label)}<input id="rmData-${id}" value="${esc(name)}" maxlength="${R.settings[id]}" placeholder="${esc(placeholder)}"></label>`
  const pair = (key, val) => `<dt>${esc(key)}</dt><dd>${esc(String(val))}</dd>`
  const size = R.formatBytes
  const details = {
    name: 'Resource name',
    author: 'Creator',
    source: 'Source or citation',
    license: 'Usage or license',
    description: 'Alternative text',
  }
  const accept = '.jpg,.jpeg,.png,.tif,.tiff,.bmp,.gif,.webp,.nd2,.lif,.lsm,.dcm,.czi,.mrc,.mrcs,.map,.ccp4,.rec,.fits'
  function create(key, title, html) {
    const root = document.createElement('dialog')
    root.id = key
    root.setAttribute('aria-label', title)
    root.innerHTML = html
    document.body.appendChild(root)
    root.onkeydown = (e) => e.stopPropagation()
    root.onclose = () => root.remove()
    return root
  }
  function collect(d = doc) {
    const stats = Pack.summarize(d, A)
    const root = create(
      'rmPackage',
      'Collect project',
      `
    <div class="rmTop">${ico('package')}<h2>Collect project</h2><div class="spacer"></div>${button('cancel', 'x', 'Close', '', true)}</div>
    <div class="rmPackInfo">
      <strong>${esc(d.name)}</strong>
      <dl>
       ${pair('Artboards', stats.pages)}${pair('Placed artwork', stats.total)}
       ${pair('Worksheets', stats.tables)}${pair('Original image files', stats.originals)}${pair('Embedded images', size(stats.embeddedBytes))}
      </dl>
      ${check('Previews', 'Add page previews', true)}
      ${check('Artwork', 'Include individual artwork as SVG', true)}
      ${note('Open this .cfpack directly in Cellfolio. It contains the editable project, an inventory, artwork credits and copies of retained images and worksheets.')}
      <p class="rmWarning">This includes all original image data stored in the project, hidden layers, comments and external addresses. Only share it with people who should have the complete project.</p>
      <p id="rmExportMessage" role="status"></p>
    </div>
    <div class="rmFoot"><div class="spacer"></div>${button('cancel', '', 'Cancel', 'border')}${button('save', 'download', 'Save package', 'primary')}</div>`,
    )
    let busy = false
    const q = (s) => root.querySelector(s),
      message = (s) => (q('#rmExportMessage').textContent = s)
    root.oncancel = (e) => {
      if (busy) e.preventDefault()
    }
    root.onclick = async (e) => {
      const action = e.target.closest('button')?.dataset.rm
      if (busy || !action) return
      if (action === 'cancel') return root.close()
      busy = true
      for (const el of root.querySelectorAll('button,input')) el.disabled = true
      try {
        message('Collecting the project…')
        const renderer = {
          credits,
          svg: async (p, t) => {
            await loadDoc(p)
            return exportSvg(p, t)
          },
          png: async (p, { width }) => {
            const canvas = await artBitmap(p, width, false)
            try {
              return { bytes: canvas.toDataURL('image/png').split(',')[1] }
            } finally {
              canvas.width = canvas.height = 1
            }
          },
        }
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        const result = await Pack.collect(d, A, renderer, {
          includeSources: true,
          previews: q('#rmPreviews').checked,
          artwork: q('#rmArtwork').checked,
          progress: (i, n, name) => message(i === n ? name : i + 1 + ' / ' + n + ' · ' + name),
        })
        download(result.data, result.mimeType, 'cfpack', d.name)
        root.close()
        toast('Project package · ' + size(result.data.byteLength))
      } catch (e) {
        message(e.message)
      } finally {
        busy = false
        for (const el of root.querySelectorAll('button,input')) el.disabled = false
      }
    }
    root.showModal()
    iconify(root)
  }
  function open() {
    const base = doc,
      start = activeDraft
    const boards = B.records(base),
      suite = boards.map((p) => [p.id, base.artboards ? p.name : base.name])
    const listSize = 80,
      history = []
    let draft = base,
      current = sel[0],
      checked = new Set(sel),
      offset = 0,
      all,
      filtered = [],
      summary,
      layers,
      previewStamp = 0,
      view = 'details',
      location = false,
      busy = false,
      picked = null,
      matching = [],
      changes = 0
    const root = create(
      'resourceManager',
      'Resource manager',
      `
    <div class="rmTop">${ico('folder-open')}<h2>Resource manager</h2><span id="rmTotals"></span><div class="spacer"></div>
      ${button('pack', 'package', 'Collect project', 'border')}${button('cancel', 'x', 'Close', '', true)}</div>
    <div class="rmBody">
     <div class="rmMain">
      <div class="rmFilters">
       <div class="rmSearch">${ico('search')}<input type="search" id="rmSearch" placeholder="Find artwork, file or credit" aria-label="Find a resource" maxlength="300"></div>
       ${dropdown('Board', [['', 'All pages'], ...suite], 'Artboard')}
       ${dropdown('Type', { '': 'All types', ...R.kinds }, 'Resource type')}
       ${dropdown('Condition', R.conditions, 'Condition')}
       ${dropdown('Sort', R.sorts, 'Sort by')}
      </div>
      <div class="rmRow rmCommands">
       ${button('uses', 'copy', 'Select copies', 'border')}
       ${button('selectPage', 'list-checks', 'Select matches', 'border')}
       ${button('deselect', 'x', 'Clear')}
       <div class="spacer"></div>
       <label class="rmThreshold">Check below <input id="rmThreshold" type="number" value="300" min="1" max="9600" step="1" aria-label="Minimum print resolution"> ppi</label>
      </div>
      <div class="rmList" id="rmList" tabindex="0">
        <table>
         <thead><tr><th><input type="checkbox" id="rmAll" aria-label="Select this page of results"></th>
          <th>Resource</th><th>Page</th><th>Placed ppi</th><th>Size</th><th>Uses</th></tr></thead>
         <tbody id="rmRows"></tbody>
        </table>
        <div id="rmEmpty" hidden></div>
      </div>
      <div class="rmRow rmMatches"><span id="rmCount"></span><div class="spacer"></div>
        ${button('prev', 'chevron-left', 'Previous results', '', true)}
        ${button('next', 'chevron-right', 'Next results', '', true)}</div>
     </div>
     <div class="rmInfo">
       <div class="rmRow rmTabs">${button('details', '', 'Details')}${button('replace', '', 'Replace')}${button('sizing', '', 'Size & fit')}</div>
       <div id="rmPanel">
         <div id="rmPreview" class="rmPreview"></div>
         <div class="rmRow rmTitle"><strong id="rmName"></strong>${button('locate', 'scan', 'Show on page', '', true)}</div>
         <div class="rmRow rmSelection"><span id="rmSelection"></span><div class="spacer"></div>${button('find', 'crosshair', 'Go to layer')}</div>
         <div id="rmDetails"></div>
       </div>
     </div>
    </div>
    <div class="rmFoot">${button('undo', 'undo-2', 'Undo change')}<p role="status" id="rmStatus"></p><div class="spacer"></div>
      ${button('cancel', '', 'Cancel', 'border')}${button('apply', '', 'Apply to figure', 'primary')}</div>
    <input type="file" id="rmFile" hidden accept="${accept}">
    <input type="file" id="rmFiles" hidden multiple accept="${accept}">
   `,
    )
    const q = (s) => root.querySelector(s),
      f = (k) => q('#rm' + k),
      btn = (k) => q('[data-rm="' + k + '"]')
    const rows = () => all.filter((r) => checked.has(r.id)),
      row = () => all.find((r) => r.id === current)
    const targets = () => (rows().length ? rows() : row() ? [row()] : [])
    const queue = (v, msg = '') => {
      busy = v
      root.classList.toggle('rmBusy', v)
      status(msg)
    }
    function status(msg = '', error = false) {
      f('Status').textContent =
        msg ||
        (changes
          ? changes + ' ' + (changes === 1 ? 'change' : 'changes') + ' ready to apply'
          : 'Original files stay on your device.')
      f('Status').classList.toggle('rmError', error)
      btn('apply').disabled = !changes || busy
      btn('undo').disabled = !history.length || busy
    }
    function refresh(reset = false) {
      const idx = A.resourceList(draft, { minPpi: f('Threshold').valueAsNumber })
      summary = idx.summary
      all = idx.rows
      f('Totals').textContent =
        summary.total +
        ' placements  ·  ' +
        summary.unique +
        ' sources  ·  ' +
        summary.review +
        ' to review'
      layers = new Map(B.items(draft).map((o) => [o.id, o]))
      const valid = new Set(all.map((v) => v.id))
      checked = new Set([...checked].filter((id) => valid.has(id)))
      if (!valid.has(current)) current = checked.values().next().value || all[0]?.id
      redraw(reset)
      status()
    }
    const visible = () => filtered.slice(offset, offset + listSize)
    function redraw(reset = false, filter = false) {
      filtered = R.filter(all, {
        board: f('Board').value,
        query: f('Search').value,
        condition: f('Condition').value,
        type: f('Type').value,
        sort: f('Sort').value,
      })
      if (reset || offset >= filtered.length) offset = 0
      if (filter || !filtered.some((v) => v.id === current)) current = filtered[offset]?.id
      if (filter) {
        checked.clear()
        picked = null
        matching = []
      }
      const items = visible()
      f('Rows').innerHTML = items
        .map(
          (v) => `<tr data-row="${v.id}">
       <td><input type="checkbox" data-select="${v.id}" aria-label="${esc('Select ' + v.name)}"></td>
       <td><button class="rmName" data-selectrow="${v.id}" title="${esc(v.name)}">
         <span data-thumb="${v.id}"></span>
         <span><b>${esc(v.name)}</b><small>${esc([v.hidden ? 'Hidden' : '', v.locked ? 'Locked' : '', v.measured ? 'Measured' : '', v.label].filter(Boolean).join(' · '))}</small></span></button></td>
       <td><span class="rmPage" title="${esc(v.page)}">${esc(v.page)}</span></td>
       <td class="${v.issues.length ? 'rmAlert' : ''}" title="${esc(v.issues.join(' · '))}">${v.ppi != null ? Math.floor(v.ppi) : v.type === 'empty' ? 'Empty' : ['image', 'lab'].includes(v.type) ? 'Unknown' : 'Vector'}${v.issues.length ? ' !' : ''}</td>
       <td>${v.bytes ? size(v.bytes) : '–'}</td><td>${v.uses}</td></tr>`,
        )
        .join('')
      f('Empty').hidden = !!items.length
      f('Empty').innerHTML = all.length
        ? 'No matches. Change the filters to see more.'
        : '<strong>No placed artwork yet</strong>' +
          note('Place an icon, image, brush or picture frame to see it here.')
      f('Count').textContent =
        (filtered.length > listSize ? offset + 1 + '–' + (offset + items.length) + ' of ' : '') +
        filtered.length +
        ' results · ' +
        size(summary.embeddedBytes) +
        ' in stored images'
      btn('prev').disabled = !offset
      btn('next').disabled = offset + listSize >= filtered.length
      f('List').scrollTop = 0
      for (const slot of f('Rows').querySelectorAll('[data-thumb]'))
        thumb(slot, layers.get(slot.dataset.thumb))
      selection()
    }
    async function thumb(slot, o) {
      const stamp = slot === f('Preview') ? previewStamp : null
      try {
        if (o.key) await loadIcon(o.key)
        if (!slot.isConnected || (stamp != null && stamp !== previewStamp)) return
        const v = {
          ...o,
          x: 0,
          y: 0,
          rot: 0,
          opacity: 1,
          hidden: false,
          blend: undefined,
          clips: undefined,
          maskLayer: false,
        }
        if (!v.w || !v.h) return
        if (v.picture && PictureFrames.empty(v)) {
          slot.innerHTML = ico('frame')
          iconify(slot)
          return
        }
        slot.innerHTML = miniSvg({ name: 'Item', things: [v], w: v.w, h: v.h })
      } catch {
        slot.textContent = '–'
      }
    }
    function selection() {
      const selected = targets(),
        count = selected.length,
        r = row()
      for (const node of f('Rows').querySelectorAll('[data-row]')) {
        const id = node.dataset.row,
          mark = checked.has(id)
        node.setAttribute('aria-selected', String(id === current))
        node.classList.toggle('rmMarked', mark)
        node.querySelector('input').checked = mark
      }
      const countOnPage = visible().filter((v) => checked.has(v.id)).length
      f('All').checked = !!countOnPage && countOnPage === visible().length
      f('All').indeterminate = !!countOnPage && !f('All').checked
      f('All').disabled = !filtered.length
      btn('uses').disabled = !(r?.uses > 1)
      btn('selectPage').disabled = !filtered.length
      btn('deselect').disabled = !checked.size
      f('Panel').hidden = !r
      for (const k of ['details', 'replace', 'sizing']) btn(k).disabled = !r
      if (!r) return
      f('Name').textContent = r.name
      f('Name').title = r.name
      const pageCount = new Set(selected.map((v) => v.board)).size
      f('Selection').textContent =
        count === 1
          ? '1 placement'
          : count + ' placements · ' + pageCount + (pageCount === 1 ? ' page' : ' pages')
      picked = null
      matching = []
      panel()
    }
    async function renderPreview(art, where = false) {
      const n = ++previewStamp
      const source = row()
      if (!source) return
      const o = art || layers.get(current)
      f('Preview').replaceChildren()
      btn('locate').setAttribute('aria-pressed', String(where))
      if (!where) return thumb(f('Preview'), o)
      const p = B.page(draft, source.board)
      try {
        await loadDoc(p)
        if (n !== previewStamp || !root.open) return
        const box = G.bounds(layers.get(current))
        const outline = `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" fill="none" stroke="#6747dc" stroke-width="2.5" vector-effect="non-scaling-stroke"/>`
        f('Preview').innerHTML = miniSvg(p).replace(/<\/svg>$/, outline + '</svg>')
      } catch {
        f('Preview').textContent = 'Page unavailable'
      }
    }

    function detailsForm(r, list) {
      const meta = r.metadata || {}
      const multi = list.length > 1
      const o = layers.get(r.id)
      const form = Object.entries(details)
        .map(([k, t]) => {
          const values = new Set(list.map((v) => v.metadata?.[k] || ''))
          return field(
            k,
            t,
            values.size === 1 ? [...values][0] : '',
            values.size > 1 ? 'Various · unchanged' : k === 'name' ? r.name : '',
          )
        })
        .join('')
      return (
        (r.issues.length ? '<p class="rmWarning">' + esc(r.issues.join(' · ')) + '</p>' : '') +
        '<dl>' +
        pair('Type', r.label) +
        pair(
          'Stored',
          r.placement === 'library'
            ? 'Built-in library'
            : r.placement === 'placeholder'
              ? 'Empty'
              : 'Embedded in project',
        ) +
        pair('Page', r.page) +
        pair('Placed size', r.widthMM + ' × ' + r.heightMM + ' mm') +
        (r.pixels
          ? pair('Displayed image', r.pixels.join(' × ') + ' px') +
            pair('Print resolution', r.horizontal + ' × ' + r.vertical + ' ppi')
          : '') +
        (r.frame ? pair('Frame', r.frame) : '') +
        (r.original
          ? pair('Retained sources', r.original.length) + pair('Processing steps', r.steps)
          : '') +
        (r.library
          ? pair(
              'Library credit',
              [r.library.author, r.library.license].filter(Boolean).join(' · ') || 'See credits',
            )
          : '') +
        (r.pdbCode ? pair('PDB', r.pdbCode) : '') +
        (r.measured ? pair('Measurements', r.dependencies.map((v) => v.name).join(', ')) : '') +
        '</dl>' +
        (Pack.isVector(o) ? button('art', 'download', 'Save artwork as SVG', 'border') : '') +
        (o.src && !o.vector && !o.trace
          ? '<div class="rmRow">' +
            button('extract', 'download', 'Save bitmap', 'border') +
            (!r.locked ? button('lab', 'scan-line', 'Image Lab', 'border') : '') +
            '</div>'
          : '') +
        (r.original || [])
          .map((s, i) =>
            s.type === 'embedded'
              ? button('original-' + i, 'file-down', s.name + ' · ' + size(s.bytes), 'rmOriginal')
              : '',
          )
          .join('') +
        '<details class="rmMeta"><summary>Credits &amp; alternative text</summary>' +
        (multi
          ? note(
              'Edited fields apply to every selected placement. Leave mixed fields untouched to keep their values.',
            )
          : '') +
        form +
        button('describe', 'check', 'Use details', 'rmAction') +
        note(
          'These credits supplement the library attribution. Alternative text travels with the artwork in SVG and PowerPoint pictures.',
        ) +
        '</details>'
      )
    }
    function fitOptions(replace = false) {
      const modes = {
        contain: 'Fit whole image',
        cover: 'Fill and crop',
        stretch: 'Stretch to frame',
        fixed: 'Fixed width',
      }
      return dropdown('Fit', replace ? { keep: 'Keep current placement', ...modes } : modes, 'Fit mode')
    }
    function replaceForm(r, list) {
      const bad = list.find(
        (v) => !PictureFrames.supported(layers.get(v.id)) || R.permission(layers.get(v.id), []),
      )
      if (bad) return note(bad.name + ' · ' + (bad.warning || 'Select a replaceable picture.'))
      const measured = list.filter((v) => v.measured)
      const selectedIds = new Set(list.map((v) => v.id))
      const sourceList = all.filter(
        (v) => !selectedIds.has(v.id) && PictureFrames.supported(layers.get(v.id)) && v.type !== 'empty',
      )
      return (
        button('file', 'folder-open', 'Choose a picture', 'border rmWide') +
        '<p id="rmPicked" class="rmNote">Drop an image here or choose a replacement below.</p>' +
        (sourceList.length
          ? dropdown(
              'FromLayer',
              [['', 'From this project…'], ...sourceList.map((v) => [v.id, v.page + ' · ' + v.name])],
              'Source in project',
            )
          : '') +
        '<input type="search" id="rmIcon" placeholder="Search Bio and ML icons" aria-label="Search library replacements" maxlength="180"><div id="rmIconResults"></div>' +
        fitOptions(true) +
        check('KeepCrop', 'Keep existing crops', true) +
        (measured.length
          ? '<p class="rmWarning">This selection contains ' +
            measured.length +
            (measured.length === 1 ? ' measured image.' : ' measured images.') +
            ' Existing readings apply to the prior image.</p>' +
            check('Detach', 'Keep old readings as independent data')
          : '') +
        button(
          'doReplace',
          'replace',
          'Replace ' + list.length + (list.length === 1 ? ' placement' : ' placements'),
          'rmAction',
        ) +
        '<details><summary>Replace several files</summary>' +
        note(
          'Match each new filename to the selected placed images. Only unique names match. Existing measurements stay protected.',
        ) +
        button('files', 'files', 'Choose files to match', 'border rmWide') +
        '<p class="rmNote" id="rmMatches"></p>' +
        button('batch', 'check', 'Apply matches', 'rmAction') +
        '</details>'
      )
    }
    function sizeForm(r, list) {
      const image = list.every((v) => v.ppi != null)
      const ok = list.every((v) => PictureFrames.supported(layers.get(v.id)) && !v.locked)
      if (!ok)
        return note(
          'Choose unlocked pictures or icons for fitting. Brush and chemical layers have their own editors.',
        )
      return (
        '<dl>' +
        pair('Frame', r.frame || 'None') +
        pair('Current size', r.widthMM + ' × ' + r.heightMM + ' mm') +
        (image ? pair('Lowest resolution', Math.min(...list.map((v) => v.ppi)) + ' ppi') : '') +
        '</dl>' +
        '<h4>Picture frame</h4>' +
        fitOptions() +
        check('Center', 'Center and reset zoom', true) +
        button('fit', 'frame', 'Apply fit', 'rmAction') +
        (image
          ? '<h4>Set print resolution</h4><label>Pixels per inch<input type="number" id="rmPpi" value="' +
            f('Threshold').value +
            '" min="1" max="9600"></label>' +
            note(
              'Resize each placement about its center to reach the target resolution. This changes print size and keeps the original pixels.',
            ) +
            button('resolution', 'scaling', 'Resize placements', 'rmAction')
          : '')
      )
    }
    function panel() {
      const r = row()
      if (!r) return
      const list = targets()
      for (const k of ['details', 'replace', 'sizing'])
        btn(k).setAttribute('aria-pressed', String(k === view))
      const pane = f('Details')
      pane.innerHTML =
        view === 'details'
          ? detailsForm(r, list)
          : view === 'replace'
            ? replaceForm(r, list)
            : sizeForm(r, list)
      iconify(pane)
      if (btn('doReplace')) {
        btn('doReplace').disabled = !picked
        if (!list.some((o) => o.frame)) f('Fit').value = 'contain'
      }
      if (btn('batch')) btn('batch').hidden = !matching.length
      f('Panel').scrollTop = 0
      renderPreview(null, location)
      status()
    }
    function pickAsset(v, name) {
      if (!v || !PictureFrames.supported(v) || PictureFrames.empty(v))
        throw Error('Choose a picture or a library icon.')
      picked = v
      f('Picked').textContent = name || v.resource?.name || v.iconName || v.key
      btn('doReplace').disabled = false
      const o = layers.get(current)
      if (o) {
        try {
          const next = structuredClone(o)
          PictureFrames.changeSource({ things: [next] }, next, v)
          if (f('Fit')?.value !== 'keep')
            PictureFrames.apply({ things: [next] }, next, {
              action: 'set',
              values: { fit: f('Fit').value },
            })
          renderPreview(next)
        } catch {
          renderPreview(v)
        }
      }
    }
    async function load(file) {
      if (!accept.split(',').some((ext) => file.name.toLowerCase().endsWith(ext)))
        throw Error('Choose a bitmap or supported scientific image.')
      const { doc: result } = await PanelStudio.fromFile(file)
      const img = result.things[0]
      if (!img || img.kind !== 'image') throw Error('Choose an image.')
      img.resource = { name: file.name.slice(0, 180) }
      return img
    }
    async function choose(files, multiple) {
      if (!files?.length || busy) return
      if (view !== 'replace') {
        view = 'replace'
        panel()
      }
      if (!btn('doReplace')) return status('Choose a replaceable picture or icon first.', true)
      queue(true, 'Reading selected images…')
      let message = '',
        error = false
      try {
        if (!multiple) {
          const o = await load(files[0])
          if (!root.open) return
          f('Icon').value = ''
          f('IconResults').replaceChildren()
          if (f('FromLayer')) f('FromLayer').value = ''
          pickAsset(o, files[0].name)
        } else {
          const list = targets(),
            bucket = new Map()
          matching = []
          btn('batch').hidden = true
          if (files.length > 64 || files.reduce((sum, file) => sum + file.size, 0) > 64 * 1024 * 1024)
            throw Error('Choose up to 64 files totaling at most 64 MB.')
          for (const file of files) {
            const key = file.name.normalize('NFC').toLowerCase()
            if (bucket.has(key)) throw Error('Use distinct replacement filenames.')
            bucket.set(key, file)
          }
          const matches = new Map()
          for (const row of list) {
            const keys = [row.name, ...(row.original || []).map((v) => v.name)].map((n) =>
              n.normalize('NFC').toLowerCase(),
            )
            const options = [...new Set(keys.map((k) => bucket.get(k)).filter(Boolean))]
            if (options.length !== 1 || row.measured || !row.canReplace) continue
            const file = options[0]
            if (!matches.has(file)) matches.set(file, [])
            matches.get(file).push(row.id)
          }
          if (!matches.size) throw Error('No unique filename matches in your selection.')
          for (const [file, ids] of matches) matching.push({ file, ids, asset: await load(file) })
          if (!root.open) return
          const n = matching.reduce((sum, v) => sum + v.ids.length, 0)
          f('Matches').textContent =
            n +
            ' of ' +
            list.length +
            ' placements · ' +
            matching.map((e) => e.file.name + ' (' + e.ids.length + ')').join(', ')
          btn('batch').hidden = false
          btn('batch').closest('details').open = true
        }
      } catch (e) {
        message = e.message
        error = true
      } finally {
        queue(false)
        status(message, error)
      }
    }
    function stage(commands) {
      try {
        const next = structuredClone(draft)
        const objects = new Map(B.items(next).map((o) => [o.id, o]))
        for (const entry of commands) {
          const dest = entry.ids.map((k) => objects.get(k))
          A.changeResource(next, dest, entry.options)
        }
        const clean = engine.validate(next)
        history.push(draft)
        if (history.length > (summary.embeddedBytes > 16 * 1024 * 1024 ? 2 : 6)) history.shift()
        draft = clean
        changes++
        matching = []
        picked = null
        refresh()
      } catch (e) {
        status(e.message, true)
      }
    }
    function changeAll(action, options = {}) {
      return stage([{ ids: targets().map((v) => v.id), options: { action, ...options } }])
    }
    function finish(go = false, lab = false) {
      if (doc !== base || start !== activeDraft)
        return status('The active document changed. Reopen the resource manager.', true)
      const r = row()
      const target = go && r ? B.choose(draft, r.board) : draft
      const ids = go && r ? [r.id] : target.things.filter((o) => checked.has(o.id)).map((o) => o.id)
      root.close()
      if (changes || go) applyBoard(target, ids, !!changes)
      if (lab && one()) openImageLab({ target: one() })
    }
    function searchIcons() {
      const query = f('Icon').value.trim(),
        target = f('IconResults')
      target.replaceChildren()
      if (!query) return
      const result = A.browse({ query, limit: 12 })
      target.innerHTML = result.icons
        .map(
          (v) =>
            `<button data-icon-key="${esc(v.id)}" title="${esc(v.name)}" aria-label="${esc(v.name)}"></button>`,
        )
        .join('')
      if (!result.total) target.textContent = 'No matching icons'
      for (const el of target.querySelectorAll('button')) {
        const ref = byId[el.dataset.iconKey]
        thumb(el, {
          kind: 'icon',
          key: el.dataset.iconKey,
          opacity: 1,
          rot: 0,
          w: ref?.w || 256,
          h: ref?.h || 256,
        })
      }
    }

    function mark(v, on) {
      if (on) {
        checked.add(v)
        current = v
      } else {
        checked.delete(v)
        if (checked.size && !checked.has(current)) current = checked.values().next().value
      }
    }
    function pickRow(id, event) {
      if (event.metaKey || event.ctrlKey || event.altKey) mark(id, !checked.has(id))
      else if (event.shiftKey && current) {
        const lo = filtered.findIndex((v) => v.id === current),
          hi = filtered.findIndex((v) => v.id === id)
        if (lo < 0 || hi < 0) return
        for (const v of filtered.slice(Math.min(lo, hi), Math.max(lo, hi) + 1)) checked.add(v.id)
        current = id
      } else {
        current = id
        checked = new Set([id])
      }
      selection()
    }
    async function extractArt() {
      const chosen = row(),
        d = Pack.artwork(layers.get(current), chosen.name)
      try {
        await loadDoc(d)
        download(exportSvg(d, true), 'image/svg+xml', 'svg', chosen.name)
      } catch (e) {
        status(e.message, true)
      }
    }
    function extract(index) {
      const layer = layers.get(current)
      if (index == null) {
        if (!layer?.src) return
        const type = Pack.suffix(layer.src)
        download(Pack.bytes(layer.src), 'image/' + type, type, row().name.replace(/\.\w+$/, ''))
      } else {
        const file = layer?.imageLab?.sources[index]
        if (!file?.bytes) return
        download(
          Pack.bytes(file.bytes),
          'application/octet-stream',
          Pack.extension(file.name),
          file.name.replace(/\.\w+$/, ''),
        )
      }
    }
    root.oncancel = (e) => {
      if (busy) e.preventDefault()
    }
    root.oninput = (e) => {
      if (busy) return
      const node = e.target
      try {
        if (node.id === 'rmSearch' || ['rmBoard', 'rmType', 'rmCondition', 'rmSort'].includes(node.id))
          redraw(true, true)
        else if (node.dataset.select) {
          mark(node.dataset.select, node.checked)
          selection()
        } else if (node.id === 'rmAll') {
          for (const row of visible()) mark(row.id, node.checked)
          selection()
        } else if (node.id === 'rmIcon') searchIcons()
        else if (node.id === 'rmFromLayer') {
          if (node.value) pickAsset(layers.get(node.value), all.find((v) => v.id === node.value)?.name)
          else {
            picked = null
            btn('doReplace').disabled = true
            renderPreview()
          }
        } else if (node.id === 'rmFit' && picked && view === 'replace')
          pickAsset(picked, f('Picked').textContent)
        else if (node.id?.startsWith('rmData-')) node.dataset.modified = 'true'
      } catch (e) {
        status(e.message, true)
      }
    }
    root.onchange = (e) => {
      if (busy) return
      if (e.target.id === 'rmThreshold') {
        try {
          refresh(true)
        } catch (e) {
          status(e.message, true)
        }
      } else if (['rmFile', 'rmFiles'].includes(e.target.id)) {
        const files = Array.from(e.target.files)
        e.target.value = ''
        choose(files, e.target.id === 'rmFiles')
      }
    }
    root.ondragover = (e) => {
      e.preventDefault()
      e.stopPropagation()
    }
    root.ondrop = (e) => {
      e.preventDefault()
      e.stopPropagation()
      const files = Array.from(e.dataTransfer?.files || [])
      choose(files, files.length > 1)
    }
    root.onclick = (e) => {
      if (busy) return
      const node = e.target.closest('button'),
        action = node?.dataset.rm
      const tr = e.target.closest('[data-row]')
      if (tr && !e.target.matches('input')) return pickRow(tr.dataset.row, e)
      try {
        if (node?.dataset.iconKey) {
          const key = node.dataset.iconKey
          const input = f('FromLayer')
          if (input) input.value = ''
          pickAsset({ kind: 'icon', key }, node.title)
          f('IconResults').replaceChildren()
          return
        }
        if (!action) return
        if (action === 'cancel') return root.close()
        if (action === 'pack') return collect(draft)
        if (action === 'apply') return finish()
        if (action === 'undo' && history.length) {
          draft = history.pop()
          changes--
          refresh()
          return
        }
        if (action === 'find' || action === 'lab') return finish(true, action === 'lab')
        if (action === 'art') return extractArt()
        if (action === 'extract') return extract()
        if (action.startsWith('original-')) return extract(+action.slice(9))
        if (action === 'prev' || action === 'next') {
          offset += action === 'prev' ? -listSize : listSize
          current = filtered[offset]?.id
          checked.clear()
          redraw()
          return
        }
        if (action === 'locate') {
          location = !location
          renderPreview(null, location)
          return
        }
        if (['details', 'sizing', 'replace'].includes(action)) {
          view = action
          location = false
          picked = null
          matching = []
          panel()
          return
        }
        if (action === 'file' || action === 'files') return f(action === 'file' ? 'File' : 'Files').click()
        if (action === 'uses' || action === 'selectPage' || action === 'deselect') {
          if (action === 'uses')
            checked = new Set(all.filter((r) => r.source === row().source).map((r) => r.id))
          if (action === 'selectPage') checked = new Set(filtered.map((r) => r.id))
          if (action === 'deselect') checked.clear()
          selection()
          if (action === 'uses')
            status('Selected every copy in the project, including copies on other pages.')
          return
        }
        if (action === 'describe') {
          const values = {}
          for (const k of Object.keys(details)) {
            const input = f('Data-' + k)
            if (input.dataset.modified) values[k] = input.value
          }
          if (!Object.keys(values).length) return status('Edit a credit or a description first.')
          return changeAll('describe', { values })
        }
        if (action === 'doReplace' && picked)
          return changeAll('replace', {
            asset: picked,
            fit: f('Fit').value,
            keepCrop: f('KeepCrop').checked,
            detach: !!f('Detach')?.checked,
          })
        if (action === 'batch' && matching.length)
          return stage(
            matching.map(({ ids, asset }) => ({
              ids,
              options: { action: 'replace', asset, fit: f('Fit').value, keepCrop: f('KeepCrop').checked },
            })),
          )
        if (action === 'fit')
          return changeAll('fit', {
            fit: f('Fit').value,
            values: f('Center').checked ? { zoom: 1, anchorX: 0.5, anchorY: 0.5, panX: 0, panY: 0 } : {},
          })
        if (action === 'resolution') return changeAll('resolution', { ppi: f('Ppi').valueAsNumber })
      } catch (e) {
        status(e.message, true)
      }
    }
    root.showModal()
    iconify(root)
    refresh()
    if (current) {
      const i = filtered.findIndex((o) => o.id === current)
      if (i >= listSize) {
        offset = listSize * Math.floor(i / listSize)
        redraw()
      }
      q('tr[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
    }
  }
  return { open, collect }
})()
acts.resources = () => ResourceUI.open()
acts.packageFigure = () => ResourceUI.collect()
