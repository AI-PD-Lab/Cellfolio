// Figure layouts produce standard objects and can be reopened in all other editors.
function graphPanel(el) {
  el.innerHTML =
    btn('dataLab','chart-spline','Data & graphs','Analyze data, edit worksheets and create graphs','primary wide labPanelButton')+
    btn('exploreData','panels-top-left','Compare graphs','Preview a worksheet and arrange linked graphs on one page','border wide')+
    (doc.things.filter(PlotGroups.eligible).length>1 ? btn('matchGraphs','align-end-horizontal','Match graphs','Align plot areas and share axis ranges','border wide') : '')+
    btn('seriesGraph','chart-no-axes-combined','Combine series','Draw one graph from columns in one or more worksheets','border wide')+
    btn('sheetLab','table-2','Worksheets'+(doc.sheets?.length?' · '+doc.sheets.length:''),'Open saved data and results','border wide')+
    btn('figureTable', 'table-2', 'Insert table', 'Edit a publication table or link a worksheet range', 'border wide') +
    btn('figureStudio', 'panels-top-left', 'Assemble figure', '', 'border wide') +
    '<p class="sub">Choose a graph and paste your own data. Double-click a graph on the canvas to edit it.</p><div class="modelGallery graphGallery">' +
    Object.entries(chartNames)
      .map(([type, name]) =>
        btn(
          'plot' + type,
          null,
          '<svg viewBox="0 0 640 400">' + chartDrawing(samplePlot(type)) + '</svg>' + name,
        ),
      )
      .join('') +
    '</div>' +
    btn('addKey', 'list', 'Add a color key') +
    btn('printSize', 'printer', 'Publication PNG')
}
for (const type of Object.keys(chartNames)) acts['plot' + type] = () => openChart(null, type)

function figureText(text, x, y, w, fs, bold = false, color = '#1c304a') {
  const o = item('text', x, y, w, fs * 1.25, { text, fs, bold, color, align: 'start', family: 'Arial' })
  reflowText(o, true)
  return o
}
function diagramDNA(points, look, sites, ends, unit = 84) {
  return makeStrand(points, {
    key: 'unit_dna',
    unit,
    spacing: 1,
    offset: 0,
    follow: true,
    smooth: true,
    closed: false,
    duplex: engine.duplexData({
      look: look === 'single' ? 'letters' : look,
      single: look === 'single',
      sites,
      ends,
    }),
  })
}
function fitArtwork(target, source, params, x, y, w, h) {
  const { artwork } = FigurePanels.capture(engine, source, params)
  const bounds = geo.box(artwork.things)
  const scale = Math.min(w / Math.max(1, bounds.w), h / Math.max(1, bounds.h))
  return ArtworkKit.place(engine, target, { artwork, x: x + w / 2, y: y + h / 2, scale, group: false })
}
function composedFigure(layout, title, caption, palette, left, right, src = []) {
  const draft = { name: title, w: 1440, h: 1200, things: [] }
  const things = draft.things,
    accent = plotPalettes[palette][0],
    add = (...args) => things.push(...args)
  const heading = figureText(title, 52, 30, 1336, 39, true)
  if (heading.h > 55) throw Error('Shorten the title to fit on one line.')
  add(heading, line(52, 104, 1388, 104, 'line', accent, 4))
  const panel = (name, x, y) => add(figureText(name, x, y, 43, 33, true, accent))
  const plot = (type, x, y, w = 595) =>
    add(item('chart', x, y, w, w * 0.625, { chart: { ...samplePlot(type, palette), fontSize: 18 } }))
  let base = 0
  if (layout === 'brushes') {
    duplexLooks.forEach(([style, name], i) => {
      const y = 178 + 126 * i
      add(
        figureText(name, 52, y - 16, 235, 25, true),
        diagramDNA(
          [
            [330, y],
            [1320, y],
          ],
          style,
          style === 'twist' ? 42 : 26,
          [0, i === 5 ? 0 : 4, i === 5 ? 0 : 2, 0],
          94,
        ),
      )
    })
    base = 888
  } else {
    if (layout === 'quad') {
      panel('a', 50, 140)
      panel('b', 741, 140)
      plot('paired', 100, 141)
      plot('stacked', 790, 141)
      base = 553
    } else if (layout === 'selection') {
      if (!src.length) throw Error('Select a diagram on the canvas first.')
      panel('a', 50, 140)
      fitArtwork(draft, doc, { ids: src.map(o => o.id), includeData: true }, 114, 144, 1220, 395)
      base = 580
    } else {
      panel('a', 50, 140)
      add(
        figureText('Paired strands', 112, 144, 550, 26, true),
        figureText('Staggered ends', 797, 144, 542, 26, true),
        diagramDNA(
          [
            [134, 255],
            [660, 255],
          ],
          'letters',
          16,
          [0, 0, 0, 0],
          98,
        ),
        diagramDNA(
          [
            [815, 255],
            [1341, 255],
          ],
          'letters',
          16,
          [0, 3, 2, 0],
          98,
        ),
      )
      base = 348
    }
    add(line(52, base - 15, 1388, base - 15, 'line', '#d8e1eb', 2))
    panel(layout === 'quad' ? 'c' : 'b', 50, base + 13)
    panel(layout === 'quad' ? 'd' : 'c', 741, base + 13)
    plot(left, 100, base + 14)
    plot(right, 790, base + 14)
    base += 426
  }
  add(line(52, base, 1388, base, 'line', '#d8e1eb', 2))
  const note = figureText(caption, 52, base + 24, 1336, 23, false, '#425672')
  if (caption.trim()) add(note)
  draft.h = Math.ceil(base + 60 + (caption.trim() ? note.h : 0))
  return engine.validate(draft)
}
const layoutPresets = {
  dna: [
    'DNA and graphs',
    'DNA strand geometry and signal measurements',
    'a, DNA schematics with blunt and staggered ends. b and c, Illustrative measurements. Base letters and chart data are synthetic.',
  ],
  quad: [
    'Four graphs',
    'Measurements across conditions',
    'a, Paired observations. b, Composition by group. c and d, Additional measurements. All data are synthetic.',
  ],
  selection: [
    'My selection and graphs',
    'Overview and measurements',
    'a, Selected artwork. b and c, Illustrative measurements. Replace the synthetic chart data with your own.',
  ],
  brushes: [
    'DNA style sheet',
    'DNA brush styles',
    'Illustrative base patterns. Double-click a strand to change the style, strand lengths and colors.',
  ],
}
acts.figurePresets = () => {
  const src = current().filter((o) => !o.hidden)
  const options = (list) =>
    Object.entries(list)
      .map(([k, v]) => '<option value="' + k + '">' + (Array.isArray(v) ? v[0] : v) + '</option>')
      .join('')
  const plots = options(chartNames)
  modal(
    'Figure presets',
    '<div class="modelStudio figureTools"><div><div id="plotPreview"></div><p class="sub">Creates a new figure. Your current figure stays in Projects. All text, diagrams and graphs remain editable.</p></div><div><label>Layout<select id="figLayout">' +
      options({
        ...layoutPresets,
        ...(!src.length ? { selection: ['My selection · select artwork first'] } : {}),
      }) +
      '</select></label><label>Figure title<input id="figTitle" required maxlength="76"></label><label>Caption<textarea rows="4" id="figCaption" maxlength="700"></textarea></label><label>Palette<select id="figPalette">' +
      options({ ocean: 'Ocean', forest: 'Forest', violet: 'Violet', ember: 'Ember' }) +
      '</select></label><div class="plotRow" id="figPlots"><label>Bottom left<select id="figLeft">' +
      plots +
      '</select></label><label>Bottom right<select id="figRight">' +
      plots +
      '</select></label></div><p class="sub">Graphs start with synthetic data. Double-click to paste your table and set axes, colors and labels.</p><p class="iconError" role="status"></p></div></div>',
    'Create figure',
  )
  const layout = $('#figLayout')
  $('#figLeft').value = 'band'
  $('#figRight').value = 'box'
  let prev
  function preset() {
    const [, title, caption] = layoutPresets[layout.value]
    if (!prev || $('#figTitle').value === prev[1]) $('#figTitle').value = title
    if (!prev || $('#figCaption').value === prev[2]) $('#figCaption').value = caption
    prev = layoutPresets[layout.value]
    $('#figPlots').hidden = layout.value === 'brushes'
  }
  layout.oninput = preset
  preset()
  liveEditor(
    () => {
      if (!$('#figTitle').value.trim()) throw Error('Give the figure a title.')
      const d = composedFigure(
        layout.value,
        $('#figTitle').value.trim(),
        $('#figCaption').value,
        $('#figPalette').value,
        $('#figLeft').value,
        $('#figRight').value,
        src,
      )
      $('#plotPreview').innerHTML = miniSvg(d)
      return d
    },
    (d) => replaceDoc(d),
  )
}
acts.typography = () => {
  const texts = doc.things.filter((o) => o.kind === 'text' && !o.locked && !o.hidden)
  if (!texts.length) return toast('Add or unlock a text box first.')
  const selected = texts.filter((o) => sel.includes(o.id))
  editPreview(
    'Format text boxes',
    '<label>Apply to<select id="tyScope">' +
      (selected.length ? '<option value="selected">Selected text (' + selected.length + ')</option>' : '') +
      '<option value="all">All unlocked, visible text (' +
      texts.length +
      ')</option></select></label><label>Typeface<select id="tyFont"><option value="">Keep each font</option>' +
      typefaces.map((f) => '<option>' + f + '</option>').join('') +
      '</select></label><div class="plotRow"><label>Size<select id="tyMode"><option value="ratio">Scale (%)</option><option value="fixed">Exact (px)</option></select></label>' +
      numericField('tySize', 'Value', 100, 1, 500, 0.1) +
      '</div><div class="plotRow"><label>Tracking (em)<input type="number" step=".01" min="-.1" max=".5" placeholder="Keep" id="tracking"></label><label>Line spacing<select id="tyLeading"><option value="">Keep</option>' +
      [1, 1.15, 1.25, 1.5, 2].map((n) => '<option>' + n + '</option>').join('') +
      '</select></label></div><div class="plotRow"><label>Ink<select id="tyRecolor"><option value="">Keep colors</option><option value="change">Use color</option></select></label><label>Color<input type="color" value="#213652" id="tyColor"></label></div>',
    'Apply',
    () => {
      const ids = ($('#tyScope').value === 'all' ? texts : selected).map((o) => o.id)
      const size = fieldNumber('tySize')
      const things = doc.things.map((o) => {
        if (!ids.includes(o.id)) return o
        const t = clone(o)
        t.fs = $('#tyMode').value === 'ratio' ? (o.fs * size) / 100 : size
        if (t.fs < 0.01 || t.fs > 5000) throw Error('Choose a different font size.')
        if ($('#tyFont').value) t.family = $('#tyFont').value
        if ($('#tyLeading').value) t.leading = +$('#tyLeading').value
        if ($('#tracking').value) t.tracking = fieldNumber('tracking')
        if ($('#tyRecolor').value) t.color = $('#tyColor').value
        reflowText(t, true)
        return t
      })
      return {
        things,
        selection: ids,
        hint: ids.length + ' text boxes · preserves emphasis and reflows each box from its top edge.',
      }
    },
  )
  $('#tyColor').oninput = () => ($('#tyRecolor').value = 'change')
  $('#tyMode').oninput = () => ($('#tySize').value = $('#tyMode').value === 'ratio' ? 100 : 24)
}
acts.addKey = () => {
  const chart = one()?.chart
  const modern = chart?.type === 'scientific' && chart?.plot
  const lines = modern
    ? modern.series
        .filter((v) => !v.continueSeries && v.shape !== 'link' && v.shape !== 'censor')
        .filter((s, i, a) => a.findIndex((z) => z.name === s.name) === i)
        .slice(0, 12)
    : []
  const palette = ScienceData.paints[chart?.style?.palette || 'orchard']
  const colors = modern
    ? lines.map((s) => chart.style.tones?.[s.paint]?.color || palette[s.paint % palette.length])
    : chart?.colors || plotPalettes[chart?.palette || 'ocean']
  const names = modern
    ? lines.map((s) => chart.style.tones?.[s.paint]?.name || s.name)
    : !chart || chart.type === 'scientific'
      ? ['Group A', 'Group B']
      : ['box', 'strip'].includes(chart.type)
        ? [...new Set(chart.rows.map((r) => r[0]))].slice(0, 4)
        : ['error', 'band'].includes(chart.type)
          ? [chart.headers[1]]
          : chart.headers.slice(1, 5)
  modal(
    'Add a color key',
    '<div class="modelStudio figureTools"><div id="plotPreview"></div><div>' +
      colors
        .map(
          (c, i) =>
            '<div class="keyItem"><input type="color" aria-label="Color ' +
            (i + 1) +
            '" value="' +
            c +
            '"><input aria-label="Entry ' +
            (i + 1) +
            '" placeholder="Optional label" maxlength="42" value="' +
            esc(names[i] || '') +
            '"></div>',
        )
        .join('') +
      numericField('keySize', 'Type size', 22, 8, 90) +
      '<p class="iconError"></p></div></div>',
    'Insert key',
  )
  liveEditor(
    () => {
      const fs = fieldNumber('keySize'),
        things = []
      let y = 10
      for (const row of $$('.keyItem')) {
        const [paint, label] = row.children
        if (!label.value.trim()) continue
        const o = figureText(label.value.trim(), 10 + fs * 1.6, y, Math.min(doc.w * 0.64, fs * 15), fs)
        things.push(
          item('rect', 10, y + fs * 0.125, fs, fs, { color: paint.value, radius: fs * 0.12, weight: 0 }),
          o,
        )
        y += o.h + fs * 0.4
      }
      if (!things.length) throw Error('Enter a label.')
      const w = Math.min(doc.w * 0.64, fs * 15) + fs * 1.6 + 20
      $('#plotPreview').innerHTML = miniSvg({ name: 'Key', things, w, h: y + 10 })
      const group = id()
      return things.map((o) => ({ ...o, x: o.x + (doc.w - w) / 2, y: o.y + (doc.h - y) / 2, group }))
    },
    (things) => inserted(...things),
  )
}

// Placed objects get fresh IDs and preserve internal links and editable groups.
acts.placeFigure = async () => {
  modal(
    'Place a figure',
    '<div class="modelStudio figureTools"><div id="plotPreview">Choose a figure</div><div><label>From Projects<select id="placeList"><option value="">Select a figure…</option></select></label><label>Or open a project file<input id="placeFile" type="file" accept=".cellfolio,.json"></label><label id="placeWhich" hidden>Artboard<select id="placeBoard"></select></label><label>Position<select id="placePosition"><option value="center">Center</option><option value="left">Left half</option><option value="right">Right half</option><option value="top">Top half</option><option value="bottom">Bottom half</option></select></label>' +
      numericField('placeFill', 'Fit within area (%)', 90, 1, 100) +
      '<label class="row"><input type="checkbox" id="placeSources" checked> Include linked worksheets and image sources</label><p class="sub">Places an independent, editable copy of the artwork.</p><p id="placeHint" class="sub"></p><p class="iconError" role="status"></p></div></div>',
    'Place',
  )
  const form = $('#dialog form'),
    list = $('#placeList'),
    file = $('#placeFile'),
    hint = $('#placeHint')
  let project,
    token = 0,
    message = 'Choose a project or a file.'
  const records = []
  function add(r) {
    if (r.trashedAt || r.id === activeDraft || r.count === 0) return
    list.append(new Option(r.name + ' · ' + (isDraft(r) ? 'Draft' : 'Saved'), String(records.length)))
    records.push(r)
  }
  liveEditor(
    () => {
      if (!project) throw Error(message)
      const position = $('#placePosition').value,
        scale = fieldNumber('placeFill') / 100
      const x = position === 'left' ? -0.25 : position === 'right' ? 0.25 : 0
      const y = position === 'top' ? -0.25 : position === 'bottom' ? 0.25 : 0
      const w = doc.w * (x ? 0.5 : 1) * scale,
        h = doc.h * (y ? 0.5 : 1) * scale
      const next = structuredClone(doc)
      const board = $('#placeBoard').value
      const copies = fitArtwork(next, project, { board, includeData: $('#placeSources').checked },
        doc.w * (0.5 + x) - w / 2, doc.h * (0.5 + y) - h / 2, w, h)
      const placed = engine.validate(next)
      $('#plotPreview').innerHTML = miniSvg(placed)
      return { placed, ids: copies.map(o => o.id) }
    },
    ({ placed, ids }) => {
      change(() => {
        doc = placed
        sel = ids
      })
    },
  )
  async function load(fetch) {
    const t = ++token
    project = null
    message = 'Loading artwork…'
    $('#plotPreview').replaceChildren()
    form.oninput()
    try {
      const d = engine.validate(await fetch())
      const pages = Artboards.list(d).filter(b => b.count)
      if (!pages.length) throw Error('Choose a nonempty figure.')
      await Promise.all(pages.map(b => loadDoc(Artboards.choose(d, b.id))))
      if (t === token && form.isConnected) {
        const board = $('#placeBoard')
        board.replaceChildren(...pages.map(b => new Option(b.name, b.id)))
        board.value = (pages.find(b => b.active) || pages[0]).id
        $('#placeWhich').hidden = pages.length === 1
        project = d
      }
    } catch (e) {
      if (t === token) message = e.message
    }
    if (t === token && form.isConnected) form.oninput()
  }
  list.onchange = () => {
    file.value = ''
    load(() => {
      if (!list.value) throw Error('Choose a figure.')
      return getFigure(records[+list.value])
    })
  }
  file.onchange = () => {
    const f = file.files[0]
    if (!f) return
    list.value = ''
    load(async () => {
      if (f.size > 80000000) throw Error('Choose a project under 80 MB.')
      return JSON.parse(await f.text())
    })
  }
  try {
    ;(await draftRead()).sort((a, b) => b.created - a.created).forEach(add)
  } catch {
    hint.textContent = 'Local drafts unavailable.'
  }
  try {
    let cursor
    do {
      const page = await requestProject('?' + new URLSearchParams(cursor ? { cursor } : {}))
      if (!form.isConnected) return
      page.figures.forEach(add)
      cursor = page.cursor
    } while (cursor)
  } catch {
    hint.textContent += ' Saved projects unavailable. You can still open a file.'
  }
}
// Replace the browser's nominal PNG resolution with the requested physical size.
async function pngResolution(blob, dpi) {
  const data = new Uint8Array(await blob.arrayBuffer()),
    view = new DataView(data.buffer)
  const chunk = new Uint8Array(21),
    fields = new DataView(chunk.buffer)
  fields.setUint32(0, 9)
  chunk.set([112, 72, 89, 115], 4)
  const ppm = Math.round(dpi / 0.0254)
  fields.setUint32(8, ppm)
  fields.setUint32(12, ppm)
  chunk[16] = 1
  let crc = 0xffffffff
  for (const value of chunk.slice(4, 17)) {
    crc ^= value
    for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  }
  fields.setUint32(17, crc ^ 0xffffffff)
  const parts = [data.subarray(0, 33), chunk]
  for (let i = 33; i < data.length;) {
    const end = i + 12 + view.getUint32(i)
    if (view.getUint32(i + 4) !== 0x70485973) parts.push(data.subarray(i, end))
    i = end
  }
  return new Blob(parts, { type: 'image/png' })
}
function printDialog(figure) {
  modal(
    'Publication PNG',
    '<div class="modelStudio figureTools"><div id="plotPreview">' +
      miniSvg(figure) +
      '</div><div><label>Width preset<select id="printPreset"><option value="180">Double column · 180 mm</option><option value="85">Single column · 85 mm</option><option value="">Custom</option></select></label><div class="plotRow">' +
      numericField('printWidth', 'Width (mm)', figure.printWidth ? Math.max(1,Math.round(figure.printWidth*100)/100) : 180, 1, 2500, 0.01) +
      numericField('printDpi', 'DPI', 300, 72, 2400) +
      '</div><label>Background<select id="printBg"><option>White</option><option>Transparent</option></select></label><p class="sub" id="printHint"></p><p class="iconError"></p></div></div>',
    'Download PNG',
  )
  if(figure.printWidth)$('#printPreset').value = [85,180].includes(figure.printWidth)?String(figure.printWidth):''
  if(figure.paper)$('#printBg').options[0].text='Artboard paper'
  $('#printPreset').oninput = (e) => {
    if (e.target.value) $('#printWidth').value = e.target.value
  }
  $('#printWidth').oninput = () => ($('#printPreset').value = '')
  liveEditor(
    () => {
      const mm = fieldNumber('printWidth'),
        dpi = fieldNumber('printDpi'),
        w = Math.round((mm * dpi) / 25.4),
        h = Math.round((w * figure.h) / figure.w)
      $('#printHint').textContent =
        w +
        ' × ' +
        h +
        ' px · ' +
        mm +
        ' × ' +
        ((mm * figure.h) / figure.w).toFixed(1) +
        ' mm at ' +
        dpi +
        ' dpi. PNG includes print resolution. Save required artwork credits separately.'
      if (Math.max(w, h) > 15000 || w * h > 64000000)
        throw Error(
          'Reduce the width or resolution to stay within 15,000 pixels per side and 64 megapixels.',
        )
      return { dpi, ratio: w / figure.w, transparent: $('#printBg').selectedIndex === 1 }
    },
    ({ dpi, ratio, transparent }) => output('png', ratio, transparent, figure, dpi),
  )
}
acts.printSize = () => printDialog(doc)

// Preserve the source as a hidden layer so data and brush paths can be recovered.
function canExpand(o) {
  return o && !o.locked && !o.hidden && (o.kind === 'chart' || o.duplex)
}
acts.expandDiagram = async () => {
  const source = one()
  if (!canExpand(source)) return toast('Select a graph or a DNA brush.')
  try {
    const { project } = await importLayeredSVG(
      svgDoc({ ...doc, things: [source] }, false, true),
      'Expanded artwork',
    )
    if (one() !== source) return
    const layers = project.things
    if (layers.some((o) => o.kind === 'image')) throw Error('Remove effects before expanding this object.')
    for (const o of layers) LayerTree.put(o,LayerTree.path(source))
    const index = doc.things.indexOf(source)
    const hidden = {
      ...source,
      hidden: true,
      layerName: ('Source · ' + selectionName(source)).slice(0, 100),
    }
    const things = doc.things.slice()
    things.splice(index, 1, hidden, ...layers)
    const next = engine.validate({ ...doc, things })
    modal(
      'Expand to editable layers',
      '<div class="modelStudio figureTools"><div id="plotPreview">' +
        miniSvg(next) +
        '</div><div><h3>' +
        layers.length +
        ' editable layers</h3><p class="sub">Edit individual shapes, curves and labels. The original stays hidden in Layers with its data and settings. Edits to the new layers are independent.</p><p class="sub">Check the preview for changes to text or effects.</p></div></div>',
      'Expand',
      () =>
        change(() => {
          doc.things = things
          sel = layers.map((o) => o.id)
        }),
    )
  } catch (e) {
    toast(e.message)
  }
}
// A replacement inherits the formatting of its first matched character.
function replaceLabel(o, needle, value) {
  if(o.typeset&&needle){
    const count=o.text.split(needle).length-1
    if(!count)return {o,count}
    const result=structuredClone(o)
    TypeLayout.replace(result,{find:needle,replace:value,caseSensitive:true})
    return {o:result,count}
  }
  const pieces = textPieces(o),
    styles = new Uint8Array(o.text.length)
  for (const [a, b, bits] of pieces) styles.fill(bits, a, b)
  const runs = []
  let result = '',
    count = 0,
    pos = 0
  function append(s, bits) {
    if (!s) return
    const start = result.length
    result += s
    if (result.length > 4000) throw Error('Replacement exceeds 4,000 characters in a text box.')
    if (runs.at(-1)?.[2] === bits) runs.at(-1)[1] = result.length
    else runs.push([start, result.length, bits])
  }
  while (pos < o.text.length) {
    if (needle && o.text.startsWith(needle, pos)) {
      append(value, styles[pos])
      count++
      pos += needle.length
    } else {
      append(o.text[pos], styles[pos])
      pos++
    }
  }
  if (!count) return { o, count }
  if (!result.trim()) throw Error('This change would empty a text box. Enter a replacement.')
  const updated = { ...o, text: result }
  if (o.runs) updated.runs = runs
  reflowText(updated, true)
  return { o: updated, count }
}
acts.findText = () => {
  const targets = doc.things.filter((o) => o.kind === 'text' && !o.locked && !o.hidden)
  if (!targets.length) return toast('No visible unlocked text boxes.')
  const hasSelected = targets.some((o) => sel.includes(o.id))
  editPreview(
    'Find and replace',
    '<label>Look in<select id="findScope">' +
      (hasSelected ? '<option value="sel">Selected text</option>' : '') +
      '<option value="all">All unlocked, visible text</option></select></label><label>Find<input id="findNeedle" maxlength="4000" required></label><label>Replace with<input id="findReplacement" maxlength="4000"></label><p class="sub">Matches case exactly in text boxes. Graph labels stay connected to their data.</p>',
    'Replace all',
    () => {
      const selection = []
      let count = 0
      const things = doc.things.map((o) => {
        if (!targets.includes(o) || ($('#findScope').value === 'sel' && !sel.includes(o.id))) return o
        const change = replaceLabel(o, $('#findNeedle').value, $('#findReplacement').value)
        if (change.count) {
          count += change.count
          selection.push(o.id)
        }
        return change.o
      })
      if (!count && $('#findNeedle').value) {
        $('#plotPreview').innerHTML = miniSvg(doc)
        $('#panelHint').textContent = ''
        throw Error('No matching text.')
      }
      return { things, selection, hint: count + ' matches in ' + selection.length + ' text boxes' }
    },
  )
  $('#findNeedle').focus()
}
