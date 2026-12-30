// The preview and the final canvas use the same editable objects.
function numericField(key, label, v, min, max, step = 1) {
  return (
    '<label>' +
    label +
    '<input required type="number" id="' +
    key +
    '" min="' +
    min +
    '" max="' +
    max +
    '" step="' +
    step +
    '" value="' +
    v +
    '"></label>'
  )
}
function fieldNumber(key) {
  const el = $('#' + key)
  if (!el.checkValidity() || !Number.isFinite(el.valueAsNumber))
    throw Error(
      'Check ' + el.parentElement.textContent.toLowerCase() + ' (' + el.min + ' to ' + el.max + ').',
    )
  return el.valueAsNumber
}
function editPreview(title, fields, action, build, commit) {
  modal(
    title,
    '<div class="modelStudio figureTools"><div><div id="plotPreview"></div><p id="panelHint" class="sub"></p></div><div>' +
      fields +
      '<p class="iconError" role="status"></p></div></div>',
    action,
  )
  liveEditor(
    () => {
      const { things, hint, selection } = build()
      if (things.length > 1500) throw Error('Use fewer objects to stay within the 1,500-object limit.')
      const next = engine.validate({ ...doc, things })
      $('#plotPreview').innerHTML = miniSvg(next)
      $('#panelHint').textContent = hint
      return { things, selection }
    },
    ({ things, selection }) => {
      change(() => {
        doc.things = things
        sel = selection
      })
      if (commit) commit()
    },
  )
}
function makePanels({ rows, cols, gap, margin, size, labels, border, fitItems }) {
  const w = (doc.w - 2 * margin - (cols - 1) * gap) / cols,
    h = (doc.h - 2 * margin - (rows - 1) * gap) / rows
  const inset = labels === 'none' ? 0 : size * 1.6
  if (Math.min(w, h - inset) < 36 || w < size * 1.8)
    throw Error('Use fewer panels, a smaller margin or shorter labels.')
  const groups = new Map()
  if (fitItems)
    for (const o of current()) {
      if (o.locked || o.hidden) throw Error('Unlock and show all selected objects before arranging them.')
      const key = o.group || o.id
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(o)
    }
  if (groups.size > rows * cols) throw Error('Add panels to fit the ' + groups.size + ' selected items.')
  if (!border && labels === 'none' && !groups.size)
    throw Error('Choose labels, frames or a selection to arrange.')
  const cells = [...groups.values()],
    frames = [],
    captions = [],
    placed = new Map()
  for (let i = 0; i < rows * cols; i++) {
    const x = margin + (i % cols) * (w + gap),
      y = margin + Math.floor(i / cols) * (h + gap)
    const name =
      labels === 'numbers' ? String(i + 1) : (i >= 26 ? 'a' : '') + String.fromCharCode(97 + (i % 26))
    const label = labels === 'upper' ? name.toUpperCase() : name
    if (border)
      frames.push(
        item('rect', x, y, w, h, {
          radius: 0,
          noFill: true,
          stroke: $('#panelInk').value,
          color: '#ffffff',
          weight: 1.75,
          layerName: 'Panel ' + (i + 1) + ' frame',
        }),
      )
    if (labels !== 'none')
      captions.push(
        item('text', x + 8, y + 3, size * 1.75, size * 1.36, {
          align: 'start',
          bold: true,
          text: label,
          fs: size,
          color: $('#panelInk').value,
          layerName: 'Panel ' + label,
        }),
      )
    if (cells[i]) {
      const src = cells[i],
        dest = clone(src),
        box = geo.box(src)
      const s = Math.min((w - 18) / Math.max(1, box.w), (h - inset - 18) / Math.max(1, box.h))
      geo.transform(dest, src, box, s, 0, [x + w / 2, y + (h + inset) / 2])
      dest.forEach((o) => placed.set(o.id, o))
    }
  }
  return {
    things: [...frames, ...doc.things.map((o) => placed.get(o.id) || o), ...captions],
    selection: [...frames, ...captions].map((o) => o.id),
    hint:
      cols * rows +
      ' panels · ' +
      Math.round(w) +
      ' × ' +
      Math.round(h) +
      ' px each. Frames, labels and contents remain editable.',
  }
}
acts.panels = () => {
  const count = new Set(current().map((o) => o.group || o.id)).size
  const cols = Math.min(6, Math.max(2, Math.ceil(Math.sqrt(count))))
  const rows = Math.min(6, Math.max(2, Math.ceil(count / cols)))
  editPreview(
    'Figure panels',
    '<div class="plotRow">' +
      numericField('panelRows', 'Rows', rows, 1, 6) +
      numericField('panelCols', 'Columns', cols, 1, 6) +
      '</div><div class="plotRow">' +
      numericField('panelGap', 'Gap (px)', 20, 0, 500) +
      numericField('panelMargin', 'Margin (px)', 30, 0, 1000) +
      '</div><div class="plotRow"><label>Labels<select id="panelLabels"><option value="lower">a, b, c</option><option value="upper">A, B, C</option><option value="numbers">1, 2, 3</option><option value="none">None</option></select></label>' +
      numericField('panelSize', 'Label size', 28, 8, 144) +
      '</div><label>Frame and label color<input type="color" value="#213553" id="panelInk"></label><label class="saveLook"><input type="checkbox" checked id="panelFrame">Show frames</label>' +
      (count
        ? '<label class="saveLook"><input id="panelFit" type="checkbox" checked>Fit ' +
          count +
          ' selected items to panels</label>'
        : '<p class="sub">Select images, charts or groups first to fit them into panels in layer order.</p>'),
    'Apply layout',
    () =>
      makePanels({
        cols: fieldNumber('panelCols'),
        rows: fieldNumber('panelRows'),
        gap: fieldNumber('panelGap'),
        margin: fieldNumber('panelMargin'),
        size: fieldNumber('panelSize'),
        labels: $('#panelLabels').value,
        border: $('#panelFrame').checked,
        fitItems: $('#panelFit')?.checked,
      }),
  )
}
acts.repeatCopies = () => {
  const src = current()
  if (!src.length) return toast('Select artwork to repeat.')
  const box = geo.box(src)
  editPreview(
    'Repeat selection',
    '<div class="plotRow">' +
      numericField('repeatN', 'New copies', 3, 1, 100) +
      numericField('repeatAngle', 'Turn per copy (°)', 0, -360, 360, 0.5) +
      '</div><div class="plotRow">' +
      numericField('repeatX', 'Move X (px)', Math.min(5000, Math.round(box.w + 18)), -5000, 5000) +
      numericField('repeatY', 'Move Y (px)', 0, -5000, 5000) +
      '</div>' +
      numericField('repeatScale', 'Scale per copy (%)', 100, 10, 300) +
      '<p class="sub">Positive offsets move right or down. Each copy builds on the last.</p>',
    'Add copies',
    () => {
      const n = fieldNumber('repeatN'),
        angle = fieldNumber('repeatAngle'),
        x = fieldNumber('repeatX'),
        y = fieldNumber('repeatY'),
        factor = fieldNumber('repeatScale') / 100
      if (doc.things.length + n * src.length > 1500) throw Error('Use fewer copies.')
      if (!angle && !x && !y && factor === 1) throw Error('Choose an offset, rotation or scale change.')
      const copies = []
      for (let i = 1; i <= n; i++) {
        const k = factor ** i
        if (k < 0.005 || k > 100) throw Error('Reduce the scale change or number of copies.')
        const d = duplicateItems(src)
        geo.transform(d, src, box, k, i * angle, [box.x + box.w / 2 + i * x, box.y + box.h / 2 + i * y])
        copies.push(...d)
      }
      const b = geo.box(copies)
      return {
        things: [...doc.things, ...copies],
        selection: copies.map((o) => o.id),
        hint:
          b.x < 0 || b.y < 0 || b.x + b.w > doc.w || b.y + b.h > doc.h
            ? 'Some copies extend beyond the canvas. Adjust the offsets or copy count.'
            : n + ' copies · ' + copies.length + ' new objects',
      }
    },
  )
}
acts.separateScaleBar = () => {
  const source = one()
  const region =
    sel.length === 1 && source.kind === 'image' ? geo.bounds(source) : { x: 0, y: 0, w: doc.w, h: doc.h }
  editPreview(
    'Scale bar',
    '<p class="sub">Enter the measured physical width of ' +
      (region.w === doc.w ? 'the canvas' : 'the selected image') +
      '. Use a straight, unrotated image. Calibration is manual.</p><div class="plotRow">' +
      numericField('fieldWidth', 'Field width', '', 0.000001, 1e9, 'any') +
      '<label>Unit<select id="scaleUnit"><option>µm</option><option>nm</option><option>mm</option><option>cm</option><option>Å</option></select></label></div><div class="plotRow">' +
      numericField('barLength', 'Bar length', 10, 0.000001, 1e9, 'any') +
      numericField('barWeight', 'Thickness (px)', 5, 1, 80) +
      '</div><div class="plotRow"><label>Position<select id="barCorner"><option value="right">Lower right</option><option value="left">Lower left</option></select></label><label>Color<input type="color" id="barColor" value="#162c45"></label></div>',
    'Add scale bar',
    () => {
      const value = fieldNumber('barLength'),
        w = (region.w * value) / fieldNumber('fieldWidth'),
        h = fieldNumber('barWeight')
      if (w > region.w * 0.92 || w < 1) throw Error('Choose a bar that fits the calibrated width.')
      const group = id(),
        color = $('#barColor').value,
        label = value + ' ' + $('#scaleUnit').value
      const size = Math.max(9, Math.min(28, region.w / 20)),
        width = Math.max(w, size * (label.length * 0.65)),
        inset = 0.04 * region.w
      const x =
          region.x + ($('#barCorner').value === 'right' ? region.w - inset - width / 2 : inset + width / 2),
        y = region.y + region.h * 0.94 - h
      const parts = [
        item('rect', x - w / 2, y, w, h, { group, color, radius: 0, layerName: 'Scale bar' }),
        { ...txt(label, x, y - size * 0.9, size, true, color), group },
      ]
      return {
        things: [...doc.things, ...parts],
        selection: parts.map((o) => o.id),
        hint: w.toFixed(2) + ' px · Scale the bar and image together to keep the calibration.',
      }
    },
  )
  $('#dialog .iconError').textContent = ''
}
acts.renameLayer = () => {
  const o = one()
  if (o) renameLayer(o)
}
function renameLayer(o) {
  modal(
    'Rename layer',
    '<label>Layer name<input id="layerTitle" maxlength="100" value="' +
      esc(o.layerName || o.text || o.iconName || (o.key ? nameOf(byId[o.key]) : o.kind)) +
      '"></label><p class="sub">The layer name does not change the text in the figure.</p>',
    'Rename',
    () =>
      change(() => {
        const name = $('#layerTitle').value.trim()
        if (name) o.layerName = name
        else delete o.layerName
      }),
  )
  $('#layerTitle').select()
}
function figureTools(el) {
  el.innerHTML =
    btn('figureStudio', 'panels-top-left', 'Assemble figure', '', 'border wide') +
    btn('diagram', 'workflow', 'Smart diagrams') +
    btn('panel-templates', 'layout-template', 'Templates') +
    btn('placeFigure', 'file-plus-2', 'Place figure') +
    btn('typography', 'baseline', 'Format text boxes') +
    btn('addKey', 'list', 'Add a color key') +
    '<h3>Compose</h3>' +
    btn('panels', 'panels-top-left', 'Figure panels') +
    btn('gridSettings', 'grid-3x3', 'Rulers & grids') +
    btn('pageGuides', 'columns-3', 'Layout guides') +
    btn('measure', 'ruler', 'Measure distance & area', 'Measure (M)') +
    (doc.guides ? btn('guideVisibility', 'eye', doc.guides.visible ? 'Hide guides' : 'Show guides') : '') +
    btn('scaleBar', 'ruler', 'Scale bar') +
    btn('inset', 'zoom-in', 'Magnified view') +
    btn('preflight','scan-eye','Publication proof') +
    btn('links','component','Symbols & colors') +
    btn('artboards','panels-top-left','Artboards & slices') +
    btn('masters','panels-top-left','Master layouts') +
    btn('dataField','braces','Data fields') +
    btn('mergeRecords','layout-grid','Data merge') +
    btn('pages', 'scan', 'Canvas size') +
    '<h3>Selection</h3>' +
    btn('transformSelection', 'scaling', 'Transform selection') +
    btn('constraints','pin','Layout constraints') +
    btn('repeatCopies', 'copy-plus', 'Repeat selection') +
    btn('selectionExport', 'download', 'Export selection') +
    '<h3>Exchange</h3>' +
    btn('printSize', 'printer', 'Publication PNG') +
    btn('affinity', 'layers-3', 'Affinity projects') +
    btn('openVector', 'file-input', 'Open SVG, PSD or ORA') +
    '<p class="sub">Select artwork to repeat it, export it separately or fit it into a grid.</p>'
}
acts.transformSelection = () => {
  const src = current().filter((o) => !o.locked)
  if (!src.length) return toast('Select artwork to transform.')
  editPreview(
    'Transform selection',
    '<label>Transform<select id="transformScope"><option value="all">As one group</option><option value="each">Each object independently</option><option value="groups">Each group independently</option></select></label>' +
      '<div class="plotRow">' +
      numericField('tsScale', 'Scale (%)', 100, 1, 1000, 0.1) +
      numericField('tsAngle', 'Rotate (°)', 0, -360, 360, 0.1) +
      '</div><div class="plotRow">' +
      numericField('tsX', 'Move X (px)', 0, -5000, 5000, 0.1) +
      numericField('tsY', 'Move Y (px)', 0, -5000, 5000, 0.1) +
      '</div>' +
      '<p class="sub">Independent transforms keep each center in place before applying the offset.</p>',
    'Apply transform',
    () => {
      const ratio = fieldNumber('tsScale') / 100,
        turn = fieldNumber('tsAngle'),
        dx = fieldNumber('tsX'),
        dy = fieldNumber('tsY')
      const scope = $('#transformScope').value,
        units =
          scope === 'all'
            ? [src]
            : scope === 'each'
              ? src.map((o) => [o])
              : geo.units(src).map((g) => g.items)
      const updated = new Map()
      for (const list of units) {
        const b = geo.box(list),
          copy = clone(list)
        geo.transform(copy, list, b, ratio, turn, [b.x + b.w / 2 + dx, b.y + b.h / 2 + dy])
        for (const o of copy) updated.set(o.id, o)
      }
      return {
        things: doc.things.map((o) => updated.get(o.id) || o),
        selection: [...updated.keys()],
        hint:
          src.length +
          ' objects · ' +
          units.length +
          ' rotation and scale center' +
          (units.length === 1 ? '' : 's'),
      }
    },
  )
}
