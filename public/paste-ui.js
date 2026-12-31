// The OS clipboard carries an opaque selection key, never the project or the
// input data behind a plot. Only explicit paste events consume external data.
const CanvasClipboard = (() => {
  const mime = 'application/x-cellfolio-selection'
  let token = null,
    writing = false,
    portable
  const active = (e) =>
    !e.defaultPrevented &&
    home.hidden &&
    !drag &&
    !typeSession &&
    !$('dialog[open]') &&
    !e.target?.isContentEditable &&
    !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName)
  function capture() {
    if (!sel.length) return false
    clip = clone(LayerClips.selection(doc.things, current()))
    Insets.preserve(clip, doc.things)
    // Keep an independent selection inside Cellfolio. Only the opaque key
    // goes onto the system clipboard, never a data sheet or image source.
    const box = geo.box(clip)
    portable = { source: activeDraft, x: box.x + box.w / 2, y: box.y + box.h / 2 }
    try {
      portable.artwork = ArtworkKit.capture(engine, doc, sel, {
        name: (doc.name || 'Figure').slice(0, 76),
        includeData: true,
      })
    } catch (error) {
      portable.error = error.message
    }
    token = crypto.randomUUID()
    return true
  }
  function copy(cut = false, system = false) {
    if (!capture()) return
    // Context menu and direct shortcuts may initiate a browser copy event.
    if (system) {
      writing = true
      try {
        document.execCommand('copy')
      } catch {
      } finally {
        writing = false
      }
    }
    if (cut) acts.delete()
  }
  function write(e) {
    if (!e.clipboardData || (!writing && (!active(e) || !capture()))) return
    const visible = clip.filter((v) => !v.hidden)
    let text = 'Cellfolio · ' + visible.length + (visible.length === 1 ? ' layer' : ' layers')
    if (visible.length === 1) {
      const o = visible[0]
      if (o.kind === 'text') text = o.text
      else if (o.table && !o.table.merges.length) text = Worksheets.delimited(o.table.rows, '\t', true)
    }
    e.preventDefault()
    e.clipboardData.setData('text/plain', text)
    e.clipboardData.setData('text/html', '<pre data-cellfolio="' + token + '">' + esc(text) + '</pre>')
    try {
      e.clipboardData.setData(mime, token)
    } catch {}
    if (e.type === 'cut') acts.delete()
  }
  function apply(options) {
    const r = engine.author.edit(doc, [{ op: 'paste', options }], sel)
    if (dialog.open) dialog.close()
    mode = 'select'
    toolbar()
    change(() => {
      doc = r.doc
      sel = r.selection
    })
    toast(
      options.mode === 'table' ? 'Table linked to ' + options.name : 'Saved worksheet · ' + options.name,
    )
  }
  function addText(source) {
    const text = source.replace(/\r\n?/g, '\n').replace(/\n+$/g, '')
    if (!text.trim()) return
    if (text.length > 4000) throw Error('Use up to 4,000 characters for a text layer.')
    const fs = 24,
      w = Math.min(doc.w * 0.82, Math.max(70, ...text.split('\n').map((l) => l.length * fs * 0.62)))
    const lines = text
      .split('\n')
      .reduce((n, s) => n + Math.max(1, Math.ceil((s.length * fs * 0.62) / w)), 0)
    const h = Math.min(doc.h * 0.9, (lines * 1.3 + 0.35) * fs)
    const [x, y] = ScienceData.placement(doc, w, h)
    const r = engine.author.edit(doc, [{ op: 'text', options: { text, fs, w, h, x, y } }])
    const layer = r.doc.things.find((o) => o.id === r.selection[0])
    reflowText(layer, true)
    if (layer.y + layer.h > doc.h) layer.y = Math.max(0, doc.h - layer.h)
    if (dialog.open) dialog.close()
    mode = 'select'
    toolbar()
    change(() => {
      doc = r.doc
      sel = r.selection
    })
  }
  async function paste(e) {
    const c = e.clipboardData
    if (!active(e) || !c) return
    try {
      e.preventDefault()
      if (
        token &&
        clip.length &&
        (c.getData(mime) === token || c.getData('text/html').includes('data-cellfolio="' + token + '"'))
      )
        return acts.paste()
      const text = c.getData('text/plain')
      const svg =
        c.getData('image/svg+xml') || (/^(?:<\?xml[^>]*>\s*)?<svg[\s>]/i.test(text.trimStart()) ? text : '')
      if (svg) return await previewVector(svg, 'Clipboard.svg')
      if (text.trim() && (text.length > 4000 || PasteData.likely(text))) return show(text)
      const files = Array.from(c.files || []).filter((file) => file.type.startsWith('image/'))
      const vector = files.find((file) => file.type === 'image/svg+xml')
      if (vector) return await importSVGFile(vector)
      if (files.length) return await upload(files)
      if (text.trim()) return addText(text)
      if (!c.types.length && clip.length) return acts.paste()
      toast('Paste copied objects, text, an image or spreadsheet cells.')
    } catch (err) {
      toast(err.message)
    }
  }
  document.addEventListener('copy', write)
  document.addEventListener('cut', write)
  document.addEventListener('paste', paste)
  const symbols = {
    dotplot: 'chart-no-axes-column',
    bars: 'chart-column',
    hist: 'chart-column',
    xy: 'chart-spline',
    plate_map: 'grid-3x3',
    plate_grid: 'grid-3x3',
    long_groups: 'chart-scatter',
    replicates_long: 'chart-spline',
    describe: 'sigma',
    heatmap: 'grid-2x2',
    factor_map: 'grid-2x2',
  }
  const select = (key, label, values) =>
    '<label>' +
    label +
    '<select id="pd-' +
    key +
    '">' +
    Object.entries(values)
      .map(([v, name]) => '<option value="' + v + '">' + name + '</option>')
      .join('') +
    '</select></label>'
  function show(source = '', attachment) {
    const name = Worksheets.unique([
      ...(doc.sheets || []).map((t) => t.name),
      attachment?.name || 'Pasted data',
    ]).at(-1)
    modal(
      attachment ? 'Review data for chat' : 'Paste data',
      '<div class="pd"><div class="pd-source"><label>Worksheet name<input id="pd-name" maxlength="120" type="text"></label>' +
        select('delimiter', 'Separator', {
          auto: 'Auto',
          tab: 'Tab',
          comma: 'Comma',
          semicolon: 'Semicolon',
          pipe: 'Pipe',
          column: 'Single column',
        }) +
        select('decimal', 'Decimal mark', { auto: 'Auto', point: 'Point', comma: 'Comma' }) +
        select('header', 'First row', { auto: 'Auto', yes: 'Column names', no: 'Values' }) +
        '</div><div class="pd-body"><div class="pd-left"><details id="pd-details" ' +
        (source ? '' : 'open') +
        '><summary>Source text</summary><textarea id="pd-input" maxlength="16000000" aria-label="Paste data here" placeholder="Paste cells from a spreadsheet, CSV or text file"></textarea></details>' +
        '<div class="pd-status" id="pd-status" role="status"></div><div id="pd-preview" tabindex="0" aria-label="Preview"></div><div id="pd-notes"></div></div>' +
        '<section class="pd-next"><h3>Open in Data & graphs</h3><div id="pd-choices"></div></section></div>' +
        '<div class="pd-foot"><button type="button" id="pd-text">Paste as text</button><span></span><button type="button" id="pd-sheet">' +
        ico('sheet') +
        'Save worksheet</button><button type="button" id="pd-table" class="primary">' +
        ico('table') +
        'Place linked table</button></div>' +
        '<div id="pd-error" role="alert"></div></div>',
    )
    const q = (key) => $('#pd-' + key)
    const input = q('input')
    input.value = source
    q('name').value = name
    if (attachment) {
      q('name').value = attachment.name || name
      if (attachment.options) {
        const { delimiter, decimal, header } = attachment.options
        q('delimiter').value = delimiter
        q('decimal').value = decimal
        q('header').value = header === 'auto' ? 'auto' : header ? 'yes' : 'no'
      }
      $('.pd-next h3').textContent = 'Start with a suggestion'
      q('text').hidden = true
      q('sheet').innerHTML = 'Cancel'
      q('table').innerHTML = ico('paperclip') + 'Attach to chat'
      $('.pd-foot span').textContent = 'Values stay on this device.'
    }
    let chosen = null,
      timer
    const options = () => ({
      text: input.value,
      delimiter: q('delimiter').value,
      decimal: q('decimal').value,
      header: { auto: 'auto', yes: true, no: false }[q('header').value],
      name: q('name').value.trim() || name,
    })
    const error = (e) => {
      q('error').textContent = e?.message || ''
    }
    function render() {
      clearTimeout(timer)
      chosen = null
      q('sheet').disabled = !attachment
      q('table').disabled = true
      q('text').disabled = !input.value.trim() || input.value.length > 4000
      q('choices').innerHTML = ''
      q('preview').innerHTML = ''
      q('status').textContent = ''
      q('notes').textContent = ''
      error()
      if (!input.value.trim()) {
        q('preview').innerHTML =
          '<div class="pd-empty">' +
          ico('clipboard-paste') +
          '<strong>Paste cells above</strong><span>Review column names, data types and graph suggestions here.</span></div>'
        q('choices').textContent = 'Choose a graph or analysis after pasting values.'
        icons()
        return
      }
      try {
        const v = PasteData.read(options())
        chosen = v
        const { table: t, profile: p, delimiter, decimal, header, notes, suggestions } = v
        const n = p.rows,
          w = p.columns
        const marks = { point: 'decimal point', comma: 'decimal comma' }
        const separator = delimiter === 'column' ? 'single column' : delimiter + ' separated'
        q('status').textContent =
          n.toLocaleString() +
          (n === 1 ? ' row' : ' rows') +
          ' × ' +
          w +
          (w === 1 ? ' column' : ' columns') +
          ' · ' +
          separator +
          ' · ' +
          marks[decimal] +
          ' · ' +
          (header ? 'first row as names' : 'first row as data')
        const cell = (value) => esc(String(value ?? '').slice(0, 200))
        q('preview').innerHTML =
          '<table><thead><tr><th></th>' +
          t.headers
            .map(
              (v, j) =>
                '<th title="' +
                cell(v) +
                '"><strong>' +
                cell(v) +
                '</strong><span>' +
                p.fields[j].kind +
                (p.fields[j].missing ? ' · ' + p.fields[j].missing + ' blank' : '') +
                '</span></th>',
            )
            .join('') +
          '</tr></thead><tbody>' +
          t.rows
            .slice(0, Math.max(5, Math.min(80, Math.floor(2400 / w))))
            .map(
              (row, i) =>
                '<tr><th>' +
                (i + 1) +
                '</th>' +
                row
                  .map(
                    (v, j) =>
                      '<td class="' + p.fields[j].kind + '" title="' + cell(v) + '">' + cell(v) + '</td>',
                  )
                  .join('') +
                '</tr>',
            )
            .join('') +
          '</tbody></table>'
        const visible = q('preview').querySelectorAll('tbody tr').length
        q('notes').textContent = [
          ...notes,
          ...(n > visible
            ? ['Preview shows the first ' + visible + ' rows. All rows will be included.']
            : []),
          ...(!v.canPlace && !attachment ? ['Save as a worksheet to place a smaller range.'] : []),
        ].join(' ')
        q('sheet').disabled = false
        q('table').disabled = !attachment && !v.canPlace
        q('choices').innerHTML =
          suggestions
            .map(
              ({ method, title, why, options }) =>
                '<button type="button" data-pd="' +
                method +
                '" title="' +
                esc(
                  options.columns
                    .map((j) => t.headers[j])
                    .join(', ')
                    .slice(0, 400),
                ) +
                '">' +
                ico(symbols[method] || 'chart-column') +
                '<span><strong>' +
                esc(title) +
                '</strong><small>' +
                esc(why) +
                '</small></span>' +
                ico('chevron-right') +
                '</button>',
            )
            .join('') +
          '<button type="button" data-pd="choose">' +
          ico('sheet') +
          (attachment
            ? '<span><strong>Ask a question</strong><small>Choose the method in chat</small></span>'
            : '<span><strong>Choose another</strong><small>Explore all graphs and analyses</small></span>') +
          ico('chevron-right') +
          '</button>'
        icons()
      } catch (e) {
        error(e)
      }
    }
    function attach(choice) {
      if (!chosen || !attachment) return
      try {
        const input = options()
        const t = Worksheets.asSheet(chosen.table, input.name, id(), {
          origin: attachment.origin || 'Pasted data',
        })
        attachment.ready(t, input, choice)
        dialog.close()
        $('#prompt')?.focus()
      } catch (e) {
        error(e)
      }
    }
    function place(mode) {
      try {
        if (mode === 'text') return addText(input.value)
        if (chosen) apply({ ...options(), mode })
      } catch (e) {
        error(e)
      }
    }
    q('choices').onclick = (e) => {
      const b = e.target.closest('[data-pd]')
      if (!b || !chosen) return
      const key = b.dataset.pd,
        choice = chosen.suggestions.find((s) => s.method === key)
      if (attachment) return attach(choice)
      const t = chosen.table
      t.name = options().name
      dialog.close()
      openDataLab({
        method: choice?.method || 'describe',
        view: choice ? 'split' : 'data',
        table: t,
        origin: 'Pasted data',
        initialOptions: choice?.options || {},
      })
    }
    q('sheet').onclick = () => (attachment ? dialog.close() : place('worksheet'))
    q('table').onclick = () => (attachment ? attach() : place('table'))
    q('text').onclick = () => place('text')
    input.oninput = () => {
      clearTimeout(timer)
      chosen = null
      q('choices').innerHTML = ''
      q('sheet').disabled = !attachment
      q('table').disabled = true
      timer = setTimeout(render, 120)
    }
    for (const key of ['delimiter', 'decimal', 'header']) q(key).onchange = render
    dialog.querySelector('form').onsubmit = (e) => {
      e.preventDefault()
      render()
      if (attachment) attach()
    }
    dialog.addEventListener('close', () => clearTimeout(timer), { once: true })
    render()
    if (!source) input.focus()
  }
  function place() {
    if (!clip.length) return
    if (!portable || activeDraft === portable.source) return pasteItems(clip)
    if (!portable.artwork) return toast(portable.error || 'Select the artwork again and retry.')
    try {
      const { artwork, x, y } = portable
      const box = geo.box(artwork.things)
      const centered = x < box.w / 2 || y < box.h / 2 || x + box.w / 2 > doc.w || y + box.h / 2 > doc.h
      const result = engine.author.edit(doc, [
        {
          op: 'asset',
          options: { artwork, group: false, ...(centered ? { fit: true } : { x, y }) },
        },
      ])
      change(() => {
        doc = result.doc
        sel = result.selection
      })
      const n = artwork.sheets?.length
      if (n) toast('Pasted an independent copy with ' + n + (n === 1 ? ' worksheet.' : ' worksheets.'))
    } catch (error) {
      toast(error.message)
    }
  }
  return { show, copy, place }
})()
acts.pasteData = () => CanvasClipboard.show()
