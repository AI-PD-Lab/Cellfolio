// An image placed in a figure contains its display PNG. Keeping the original
// also retains a small replayable processing history, independent of Lumen windows.
async function openImageLab({
  target = null,
  files = null,
  input = null,
  command: initialCommand = null,
  annotationOptions = undefined,
  effect = null,
  example: initialExample = null,
} = {}) {
  if (target && (target.locked || !LabUI.imageSource(target)))
    return toast('Select an unlocked image with a pixel source.')
  const linkedResults = target ? Worksheets.dependents(doc, target.id) : []
  let retainLinks = true
  const {
    show,
    button: b,
    options,
    field: f,
    both,
    section,
    help,
    toggle,
    unfold,
    request,
    catalog,
    binary,
    csv,
  } = LabUI
  const ui = show({
    name: 'Image Lab',
    icon: 'scan-line',
    cls: 'il',
    toolbar:
      b('newImage', 'file-plus', 'New', 'Create a blank image or stack') +
      b('file', 'folder-open', 'Open', 'Open one or more images') +
      b('openRange', 'scan', 'Open range', 'Choose part of a TIFF, MRC or zipped OME-Zarr image before loading') +
      b('openStore', 'folder-open', 'Zarr folder', 'Read a local OME-Zarr folder one region at a time') +
      b('append', 'image-plus', 'Add source', 'Add another image for merging or comparison') +
      b('examples', 'flask-conical', 'Examples', 'Explore synthetic images') +
      b('batch', 'files', 'Batch', 'Apply this recipe to independent images') +
      '<span class="lab-divider"></span>' +
      b('undo', 'undo-2', '', 'Undo edit') +
      b('redo', 'redo-2', '', 'Redo edit'),
    left:
      '<div class="lab-side-head" id="ilLeftNav"></div><div class="lab-methods" id="ilTools"><div class="il-search-area"><label class="lab-search">' +
      ico('search') +
      '<input type="search" aria-label="Find an image tool" placeholder="Search image tools…" id="ilSearch"></label><select data-bind="category" aria-label="Tools category"></select></div><div id="ilCommands" class="lab-list lab-scroll"></div></div>' +
      '<div id="ilHistory" class="lab-scroll" hidden></div>',
    center:
      '<div class="il-top lab-row"><div id="ilViews"></div><div class="spacer"></div><div id="ilOutputs" class="lab-row"></div></div>' +
      '<div id="ilArea"><div class="lab-card il-card"><div class="lab-card-head" id="ilToolBar"></div>' +
      '<div id="ilViewport" tabindex="0" aria-label="Image preview. Draw a region, use the hand to pan or click with Inspect for raw pixel values.">' +
      '<div id="ilFrame"><img id="ilBitmap" alt="Image preview" draggable="false"><svg id="ilMarks" xmlns="http://www.w3.org/2000/svg"></svg></div>' +
      '<div id="ilHint"></div></div><div id="ilInfo" class="lab-row"></div><div id="ilPlanes"></div></div></div>' +
      '<div id="ilTables" class="lab-card" hidden></div>',
    right: '<div class="lab-side-head" id="ilTabs"></div><div id="ilSettings" class="lab-scroll"></div>',
    bottom:
      b('downloads', 'download', 'Export', 'Save pixels, a PNG view, results or a recipe') +
      b('placeAnnotations','layers','As layers…','Place image annotations as editable figure layers','border','hidden') +
      (linkedResults.length
        ? b(
            'linkedResults',
            'link',
            'Linked · ' + linkedResults.length,
            'Review linked graphs and measurements',
            'border',
          )
        : '') +
      (target
        ? b('copy', 'copy-plus', 'Place copy', 'Place a new image and keep the original object', 'border')
        : '') +
      '<label class="lab-check il-embed" title="Include original files and steps inside the editable project. Source metadata may contain private information."><input type="checkbox" data-bind="keep" checked>Keep source</label>',
    accept: target ? 'Update image' : 'Add image',
    extras:
      '<input type="file" id="ilFile" multiple hidden><input type="file" id="ilRangeFile" hidden><input type="file" id="ilStore" webkitdirectory multiple hidden><input type="file" id="ilRecipeFile" accept=".json,.cfrecipe" hidden>',
  })
  const { query: q, all } = ui
  const overlay = q('#ilMarks'),
    bitmap = q('#ilBitmap'),
    frame = q('#ilFrame'),
    viewport = q('#ilViewport')
  const history = [],
    future = []
  let meta,
    commands = new Map(),
    index = 0,
    requesting = null,
    timer,
    changed = false,
    adding = false,
    busy = false
  const shelf = LabUI.shelf('image', ui, q('#ilSearch'), q('#ilCommands'), 'op')
  let category = 'featured',
    search = '',
    side = 'display',
    view = 'image',
    left = 'tools',
    tool = 'inspect'
  let annotationActive = false
  let sources = [],
    recipe = { steps: [] },
    result = null,
    baseResult = null,
    trial = null,
    editing = -1,
    trialApplied = false
  let stepResult = null
  let keep = true,
    showRegions = true,
    showNames = false,
    zoom = 1,
    dx = 0,
    dy = 0,
    scale = 1,
    stroke = null,
    hover = null,
    drawing = null,
    points = [],
    brush = 8
  let original = null,
    showOriginal = false,
    tablePage = 0,
    tableIndex = 0,
    graphIndex = 0,
    readout = '',
    listLimit = 80
  let lastMessage = '',
    lastError = false,
    autoPreview = true,
    lastResponseKey = null
  const active = (data = result) => data?.images?.[data.image]
  const command = () => commands.get(trial?.op)
  const stored = () => active(baseResult)
  const selection = () => drawing || result?.region
  const images = () => baseResult?.images || []
  const lookup = (key) =>
    (commands.get(key)?.family === 'ImageJ' ? 'ImageJ · ' : '') + (commands.get(key)?.name || key)
  const firstDoc = doc
  const ready = () => ui.alive() && doc === firstDoc
  const dirty = () => changed || !!trial
  const name = () => String(active()?.name || 'Image').replace(/\.[^.]+$/, '')
  const stateKey = () => JSON.stringify([recipe, trial, editing])
  const sec = (s, k) => s?.[k] ?? null
  const colorData = ['#83f0d7', '#ffd475', '#78c5ff', '#ff9d9a', '#b7a3ff', '#f4e3a9']
  const unitTitle = (im) => (im.calibration.unit === 'pixel' ? 'px' : im.calibration.unit)
  const cleanTitle = (v) =>
    String(v || '')
      .replaceAll('…', '')
      .replace(/\.\.\.$/, '')
  const inputOptions = () => [...commands.values()]
  const metaFor = (op) => op.params.map((p) => [p.name, p.default]).filter(([k, v]) => v !== undefined)
  const defaultArgs = (op) => Object.fromEntries(metaFor(op))
  ui.dirty = dirty
  ui.message('Opening the image engine…', false, true)
  ui.wait(true)
  function message(text, error = false, loading = false) {
    lastMessage = text
    lastError = error
    ui.message(text, error, loading)
  }
  function disable(id, yes = true) {
    const node = q('[data-cmd="' + id + '"]')
    if (node) node.disabled = yes
  }
  function historyButtons() {
    disable('undo', !history.length && !trial)
    disable('redo', !future.length || !!trial)
    disable('copy', busy || !result || !!trial)
    const release=q('#lab [data-cmd=placeAnnotations]')
    if(release) {
      release.hidden=!result?.overlayItems?.some(v=>v.onPlane&&v.canSeparate)||recipe.overlays===false||!!recipe.presentation||!!recipe.cutout
      release.disabled=busy||!result||!!trial||!!lastError
    }
    const apply = q('[data-cmd=apply]')
    if (apply) apply.disabled = busy || !trial
    ui.wait(!ready() || busy || !result || !!trial || !!lastError)
  }
  // Source bytes are immutable. Reuse the same references across snapshots.
  function capture(input = recipe, originals = sources) {
    return { recipe: clone(input), sources: originals }
  }
  function snapshot(input = recipe, originals = sources) {
    history.push(capture(input, originals))
    while (history.length > 60) history.shift()
    future.length = 0
    changed = true
  }
  function closeTrial() {
    trial = null
    trialApplied = false
    editing = -1
    stepResult = null
    readout = ''
    result = baseResult
    side = 'display'
    lastError = false
  }
  function clearDrawing() {
    stroke = hover = drawing = null
    points = []
  }
  function draft() {
    if (!trial) return clone(recipe)
    if (editing >= 0) {
      const next = clone(recipe)
      next.steps[editing] = clone(trial)
      return next
    }
    const { steps, overlays, cutout, presentation, layers, hideBase, tone, ...before } = recipe
    const next = { steps: [...steps, { ...before, ...clone(trial) }] }
    if (trial.rois && trial.roi === null) delete next.steps.at(-1).regionIndex
    if (overlays != null) next.overlays = overlays
    if (presentation) next.presentation = presentation
    if (layers) next.layers = layers
    if (hideBase) next.hideBase = true
    if (tone && trial.op !== 'light.tonemap') next.tone = tone
    if (cutout && trial.op !== 'image.crop') next.cutout = cutout
    return next
  }
  function runtimeImage(data, extra = {}, signal) {
    return request(
      'image',
      { sources, recipe: data, thresholdPreview: true, maxSide: 1600, includeOverlays: extra.includeRegions !== false, ...extra },
      signal || ui.events.signal,
    )
  }
  function bounds() {
    if (!result) return
    const info = active(showOriginal && original ? original : result)
    const { x, y } = info.shape
    const margin = 20
    const maxW = Math.max(40, viewport.clientWidth - margin * 2),
      maxH = Math.max(40, viewport.clientHeight - margin * 2)
    scale = Math.min(maxW / x, maxH / y) * zoom
    dx = Math.max(
      (-x * scale) / 2 - viewport.clientWidth / 2 + 40,
      Math.min((x * scale) / 2 + viewport.clientWidth / 2 - 40, dx),
    )
    dy = Math.max(
      (-y * scale) / 2 - viewport.clientHeight / 2 + 40,
      Math.min((y * scale) / 2 + viewport.clientHeight / 2 - 40, dy),
    )
    frame.style.width = x * scale + 'px'
    frame.style.height = y * scale + 'px'
    frame.style.transform = 'translate(calc(-50% + ' + dx + 'px),calc(-50% + ' + dy + 'px))'
    bitmap.style.imageRendering = scale > 2 ? 'pixelated' : 'auto'
    overlay.setAttribute('viewBox', '0 0 ' + x + ' ' + y)
    overlay.setAttribute('preserveAspectRatio', 'none')
    const txt = q('[data-cmd=fit] span')
    if (txt) txt.textContent = Math.round(scale * 100) + '%'
    marks()
  }
  function center() {
    zoom = 1
    dx = dy = 0
    bounds()
  }
  function magnify(ratio, pivot) {
    const value = Math.max(0.15, Math.min(50, zoom * ratio))
    const { width: w, height: h, left: x, top: y } = viewport.getBoundingClientRect()
    const factor = value / zoom
    const u = pivot ? pivot.clientX - x - w / 2 : 0,
      v = pivot ? pivot.clientY - y - h / 2 : 0
    dx = u + (dx - u) * factor
    dy = v + (dy - v) * factor
    zoom = value
    bounds()
  }
  const compact = (s) => String(+Number(s).toPrecision(6))
  const axisLabel = (axis) => (axis.unit === 'pixel' ? 'px' : axis.unit)
  function describeRoi(r) {
    if (!r) return ''
    if (r.type === 'line') {
      const c = stored().calibration
      const axes = stored().scanAxes
      if (axes && axes.x.unit !== axes.y.unit) {
        return (
          'Δx ' +
          compact((r.x2 - r.x1) * axes.x.step) +
          ' ' +
          axisLabel(axes.x) +
          ' · Δy ' +
          compact((r.y2 - r.y1) * axes.y.step) +
          ' ' +
          axisLabel(axes.y)
        )
      }
      const length = Math.hypot((r.x2 - r.x1) * c.pixel_width, (r.y2 - r.y1) * c.pixel_height)
      return compact(length) + ' ' + unitTitle(stored())
    }
    if (r.w) return compact(r.w) + ' × ' + compact(r.h) + ' px'
    return r.points?.length + ' points'
  }
  function markShape(r, color, width = 1.6) {
    if (!r || !result) return ''
    const numeric = (v) => (Number.isFinite(v) ? v : 0)
    const n = (v) => String(numeric(v))
    const attrs =
      ' fill="none" stroke="' + color + '" stroke-width="' + n(width / scale) + '" stroke-linejoin="round"'
    if (r.type === 'rect')
      return (
        '<rect x="' +
        n(r.x) +
        '" y="' +
        n(r.y) +
        '" width="' +
        n(r.w) +
        '" height="' +
        n(r.h) +
        '"' +
        attrs +
        '/>'
      )
    if (r.type === 'oval')
      return (
        '<ellipse cx="' +
        n(r.x + r.w / 2) +
        '" cy="' +
        n(r.y + r.h / 2) +
        '" rx="' +
        n(r.w / 2) +
        '" ry="' +
        n(r.h / 2) +
        '"' +
        attrs +
        '/>'
      )
    if (r.type === 'line')
      return (
        '<line x1="' +
        n(r.x1) +
        '" y1="' +
        n(r.y1) +
        '" x2="' +
        n(r.x2) +
        '" y2="' +
        n(r.y2) +
        '"' +
        attrs +
        '/>'
      )
    if (r.type === 'mask')
      return (r.outlines || [])
        .map((pts) => markShape({ type: 'polygon', points: pts }, color, width))
        .join('')
    if (r.type === 'point')
      return (r.points || [])
        .map(
          ([x, y]) =>
            '<circle cx="' + n(x) + '" cy="' + n(y) + '" r="' + n(4.5 / scale) + '"' + attrs + '/>',
        )
        .join('')
    if (['polygon', 'polyline', 'freehand', 'stroke'].includes(r.type)) {
      const closed = ['polygon', 'freehand'].includes(r.type)
      return (
        '<' +
        (closed ? 'polygon' : 'polyline') +
        ' points="' +
        (r.points || []).map((pt) => pt.map(n).join(',')).join(' ') +
        '"' +
        attrs +
        '/>'
      )
    }
    return ''
  }
  function regionPlane(r) {
    const plane = {},
      im = active()
    for (const k of ['t', 'z', 'c'])
      if ((r.axes ?? 'czt').includes(k) && r?.position?.[k] != null)
        plane[k] = Math.min(r.position[k], im.shape[k] - 1)
    return plane
  }
  function nameLabels(regions) {
    if (!showNames || !regions.length) return ''
    const used = []
    const { x: width, y: height } = active().shape
    const size = 12 / scale,
      gap = 1.36 * size
    if (width < 4 * size || height < gap) return ''
    const max = Math.min(32, Math.floor(width / (size * 0.68)))
    return regions
      .map((r, i) => {
        if (!r.name) return ''
        const edgeX = r.x ?? r.x1 ?? r.points?.[0]?.[0],
          edgeY = r.y ?? r.y1 ?? r.points?.[0]?.[1]
        if (!Number.isFinite(edgeX) || !Number.isFinite(edgeY)) return ''
        const label = r.name.length > max ? r.name.slice(0, max - 1) + '…' : r.name
        const w = (0.6 + label.length * 0.65) * size
        let x = Math.max(2 / scale, Math.min(edgeX, width - w))
        const anchorY = Math.max(size, Math.min(edgeY - 4 / scale, height - 3 / scale))
        const ink = /^#[a-fA-F0-9]{6}$/.test(r.color) ? r.color : colorData[i % colorData.length]
        for (let j = 0; j <= 16; j++) {
          const y = anchorY + (j % 2 ? 1 : -1) * Math.ceil(j / 2) * gap
          if (
            y < size ||
            y >= height - 2 / scale ||
            used.some((p) => Math.abs(p.y - y) < 0.98 * gap && x + w > p.x && x < p.x + p.w)
          )
            continue
          used.push({ x, y, w })
          const callout =
            j || x !== edgeX
              ? '<path d="M' +
                edgeX +
                ' ' +
                edgeY +
                'L' +
                x +
                ' ' +
                (y - 0.4 * size) +
                '" fill="none" stroke="' +
                ink +
                '" stroke-width="' +
                1 / scale +
                '"/>'
              : ''
          return (
            callout +
            '<text x="' +
            x +
            '" y="' +
            y +
            '" font-size="' +
            size +
            '" fill="#fff" stroke="#151529" stroke-width="' +
            2 / scale +
            '" stroke-linejoin="round" paint-order="stroke">' +
            esc(label) +
            '</text>'
          )
        }
        return ''
      })
      .join('')
  }
  function visibleROI(r) {
    return (
      !r.position ||
      (active().display.mode === 'composite' ? ['t', 'z'] : ['t', 'z', 'c']).every(
        (k) => regionPlane(r)[k] == null || regionPlane(r)[k] === active().display[k],
      )
    )
  }
  function changeRegion(r) {
    clearDrawing()
    if (!r) return
    if (r.type === 'mask' && !r.rle) {
      marks()
      throw Error('Use a smaller mask to move this region.')
    }
    const { outlines, ...geometry } = r
    return adjust(
      (s) => {
        if (s.regionIndex != null) {
          const index = s.regionIndex
          s.rois = cleanRegions()
          if (!s.rois[index]) throw Error('Select the saved area again.')
          s.rois[index] = geometry
        } else s.roi = geometry
      },
      trial ? 'adjust' : 'region',
    )
  }
  function startMove(e, x, y) {
    if (busy) return
    const r = baseResult.region
    const grip = RegionEdit.nearest(r, x, y, scale)
    if (r?.points && (e.shiftKey || e.ctrlKey || e.metaKey)) {
      const next = RegionEdit.vertex(r, x, y, scale, e.ctrlKey || e.metaKey)
      if (next) return ui.event(changeRegion, next)
      message('Shift-click an edge to add a point. ⌘/Ctrl-click a handle to remove it.')
      return
    }
    if (!r || (grip == null && !RegionEdit.hit(r, x, y, scale))) {
      const i = showRegions
        ? (baseResult.regions || []).findLastIndex((o) => visibleROI(o) && RegionEdit.hit(o, x, y, scale))
        : -1
      if (i >= 0) return ui.event(ui.action, 'selectRegion:' + i)
      return message('Choose a saved area in Regions or draw a selection.')
    }
    if (r.type === 'mask' && !r.rle) return message('Use a smaller mask to edit this region.', true)
    viewport.setPointerCapture(e.pointerId)
    stroke = { type: 'move', x, y, region: r, grip: grip ?? -1 }
  }
  function marks() {
    if (!result || showOriginal) {
      overlay.innerHTML = ''
      return
    }
    const regions = showRegions
      ? (result.regions || []).filter(
          (r, i) => visibleROI(r) && !(stroke?.type === 'move' && recipe.regionIndex === i),
        )
      : []
    const roi = selection()
    const trialRoi = points.length ? { type: 'polyline', points: points.concat(hover ? [hover] : []) } : roi
    overlay.innerHTML =
      regions
        .map((r, i) =>
          markShape(r, /^#[a-fA-F0-9]{6}$/.test(r.color) ? r.color : colorData[i % colorData.length], 1.3),
        )
        .join('') +
      (trialRoi?.type === 'stroke'
        ? markShape(trialRoi, '#ffc946', brush * scale)
        : markShape(trialRoi, '#251637', 3.3) + markShape(trialRoi, '#ffde5d', 1.8)) +
      (points.length ? markShape({ type: 'point', points }, '#ffde5d', 1.5) : '') +
      nameLabels(regions) +
      (tool === 'move' ? RegionEdit.draw(roi, scale) : '')
    const desc = q('#ilSelection')
    if (desc)
      desc.textContent = points.length
        ? points.length + ' vertices · double-click to finish'
        : describeRoi(roi)
  }
  function toolBar() {
    const drawingTool = side === 'adjust' ? OverlayTools.dragMode(trial) : ''
    const drawMode = annotationActive && !showOriginal ? drawingTool : ''
    viewport.dataset.annotation = drawMode
    const tools = [
      ['inspect', 'scan-search', 'Inspect a pixel'],
      ['hand', 'hand', 'Pan'],
      ['move', 'move', 'Edit region · A'],
      ['rect', 'square-dashed', 'Rectangle'],
      ['oval', 'circle-dashed', 'Ellipse'],
      ['polygon', 'pentagon', 'Polygon · double-click to finish'],
      ['freehand', 'lasso', 'Freehand region'],
      ['line', 'minus', 'Line'],
      ['polyline', 'spline', 'Polyline · double-click to finish'],
      ['point', 'map-pin', 'Point · Shift adds points'],
      ['paint', 'brush', 'Paint pixels'],
      ['erase', 'eraser', 'Erase pixels'],
    ]
    const labels = {
      inspect: 'Inspect',
      hand: 'Pan',
      move: 'Edit region',
      rect: 'Rectangle',
      oval: 'Ellipse',
      line: 'Line',
      point: 'Point',
      polygon: 'Polygon',
      polyline: 'Polyline',
      freehand: 'Lasso',
      paint: 'Brush',
      erase: 'Erase',
    }
    q('#ilToolBar').innerHTML =
      (drawingTool ? b('annotationDraw','pen-line','','Draw or position this annotation',drawMode ? 'is-on' : '') : '') +
      tools
        .map(([id, icon, label]) => b('tool:' + id, icon, '', label, !drawMode && tool === id ? 'is-on' : ''))
        .join('') +
      b('smartSelect', 'wand-sparkles', '', 'Selection brush and magnetic lasso') +
      b('clear', 'x', '', 'Clear selection') +
      '<div class="spacer"></div>' +
      b('zoomOut', 'minus', '', 'Zoom out') +
      b('fit', null, Math.round(scale * 100) + '%', 'Fit image') +
      b('zoomIn', 'plus', '', 'Zoom in') +
      b('original', 'columns-2', '', 'Compare with unprocessed source', showOriginal ? 'is-on' : '')
    viewport.dataset.tool = tool
    const hints = {
      polygon: 'Click vertices · Double-click or Enter to finish',
      polyline: 'Click vertices · Double-click or Enter to finish',
      hand: 'Drag to pan',
      move: selection()?.points
        ? 'Drag vertices · Shift-click to add · ⌘/Ctrl-click to remove'
        : 'Drag a region or handle · Arrow keys to nudge',
      inspect: 'Click for pixel values',
      paint: 'Paint a stroke',
      erase: 'Erase a stroke',
      line: 'Drag a line for profiles or calibration',
      point: 'Shift-click to add points',
    }
    q('#ilHint').innerHTML = showOriginal
      ? '<strong>Original</strong> · ' + b('original', 'arrow-left', 'Back to preview')
      : drawMode
        ? (drawMode === 'Move' ? 'Drag to move annotations' :
            drawMode === 'Text' ? 'Click to place the caption' :
            drawMode === 'Path' ? 'Draw a path · Shift to add a stroke' :
            'Draw ' + esc(drawMode.toLowerCase())) + ' · Alt to pan'
      : ['paint', 'erase'].includes(tool)
        ? '<span>' +
          esc(labels[tool]) +
          '</span><input aria-label="Brush size" type="range" min="1" max="200" value="' +
          brush +
          '" data-bind="brush"><output>' +
          brush +
          ' px</output>'
        : esc(hints[tool] || 'Drag to draw · ' + labels[tool])
    icons()
  }
  function info() {
    if (!result) return
    const im = active(showOriginal && original ? original : result)
    const { x, y, c, z, t } = im.shape
    q('#ilInfo').innerHTML =
      '<span class="lab-quiet">' +
      x +
      ' × ' +
      y +
      ' px · ' +
      (im.rgb ? 'RGB' : esc(im.dtype)) +
      (c > 1 && !im.rgb ? ' · ' + c + ' channels' : '') +
      (z > 1 ? ' · ' + z + ' slices' : '') +
      (t > 1 ? ' · ' + t + ' frames' : '') +
      '</span>' +
      '<span id="ilSelection"></span><div class="spacer"></div><span id="ilPixel">' +
      esc(readout) +
      '</span>'
    const sliders = [
      ['z', 'Z'],
      ['t', 'Time'],
    ].filter(([i]) => im.shape[i] > 1)
    if (!sliders.length || showOriginal) {
      q('#ilPlanes').innerHTML = ''
      return
    }
    q('#ilPlanes').innerHTML = sliders
      .map(
        ([i, title]) =>
          '<div class="lab-row"><strong>' +
          title +
          '</strong>' +
          b('play:' + i, 'play', '', 'Play ' + title) +
          b('prev:' + i, 'chevron-left', '', 'Previous ' + title) +
          '<input type="range" min="1" max="' +
          im.shape[i] +
          '" data-bind="plane.' +
          i +
          '" aria-label="' +
          title +
          ' position" value="' +
          (im.display[i] + 1) +
          '"><output>' +
          (im.display[i] + 1) +
          ' / ' +
          im.shape[i] +
          '</output>' +
          b('next:' + i, 'chevron-right', '', 'Next ' + title) +
          '</div>',
      )
      .join('')
    icons()
  }
  function drawImage(reset = false) {
    if (!result) return
    const im = active(result)
    const image = showOriginal && original ? original.preview : result.preview
    if (bitmap.getAttribute('src') !== image) bitmap.src = image
    bitmap.alt = 'Preview of ' + im.name
    toolBar()
    info()
    bounds()
    if (reset) center()
  }
  const favorites = [
    'analyze.measure',
    'analyze.particles',
    'analyze.plot_profile',
    'analyze.histogram',
    'threshold.compute',
    'threshold.set',
    'threshold.apply',
    'process.subtract_background',
    'process.enhance_contrast',
    'filters.gaussian',
    'filters.median',
    'filters.unsharp',
    'process.clahe',
    'binary.watershed',
    'image.crop',
    'image.rotate',
    'image.scale',
    'image.flip_h',
    'stacks.z_project',
    'stacks.montage',
    'stacks.orthogonal_views',
    'color.split',
    'color.merge',
    'overlay.scale_bar',
    'image.set_scale_from_line',
    'image.properties',
    'process.calculator',
    'type.8bit',
    'type.32bit',
    'type.rgb',
    'measure.mark',
    'tracking.track',
    'tracking.edit_model',
    'tracking.motion',
    'segment.train_classifier',
    'segment.restore_training',
    'segment.label_filter',
    'registration.align_stack',
    'light.merge',
    'light.stack',
    'light.tonemap',
    'spectra.unmix',
    'scan.profile',
    'scan.kinetics',
    'restore.detail',
  ]
  const groups = {
    view: ['adjust', 'color', 'type', 'light', 'spectra'],
    filter: ['filters', 'process', 'noise', 'math', 'pixels', 'restore'],
    measure: ['analyze', 'measure', 'morpho', 'mesh', 'volume', 'scan'],
    regions: ['measure', 'selection', 'overlay', 'edit', 'regions'],
    mask: ['threshold', 'binary', 'segment', 'segment3d'],
    series: ['stacks', 'tracking', 'timelapse', 'registration', 'light', 'scan'],
    geometry: ['image'],
    fiji: ['fiji'],
  }
  const iconsByType = {
    restore: 'focus',
    spectra: 'chart-spline',
    scan: 'chart-spline',
    light: 'sun-medium',
    filters: 'sliders-horizontal',
    measure: 'ruler',
    fiji: 'microscope',
    math: 'calculator',
    pixels: 'square-function',
    volume: 'box',
    adjust: 'sun-medium',
    binary: 'contrast',
    noise: 'grid-3x3',
    process: 'sparkles',
    color: 'palette',
    type: 'image',
    image: 'scaling',
    analyze: 'ruler',
    overlay: 'layers-2',
    stacks: 'layers',
    registration: 'align-center',
    tracking: 'route',
    morpho: 'shapes',
    selection: 'scan',
    regions: 'scan-line',
    edit: 'pen-tool',
    segment: 'scan-line',
    segment3d: 'box',
    threshold: 'blend',
    timelapse: 'timer',
  }
  function leftTabs() {
    q('#ilLeftNav').innerHTML = toggle(
      'leftView:',
      [
        ['tools', 'Tools', 'sliders-horizontal'],
        ['history', 'Steps · ' + recipe.steps.length, 'layers'],
      ],
      left,
    )
    q('#ilTools').hidden = left !== 'tools'
    q('#ilHistory').hidden = left !== 'history'
    icons()
  }
  function commandList() {
    const filter = (op) => {
      if (search) return true
      if (category === 'featured') return favorites.includes(op.id)
      return !groups[category] || groups[category].includes(op.id.split('.')[0])
    }
    const items = shelf
      .items(ScienceData.findTools(inputOptions(), search), search ? '' : category)
      .filter(filter)
    if (category === 'featured' && !search)
      items.sort((a, b) => favorites.indexOf(a.id) - favorites.indexOf(b.id))
    else if (!search && category !== 'recent')
      items.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name))
    const list = q('#ilCommands')
    const quick = ['analyze.measure', 'analyze.particles', 'analyze.plot_profile', 'analyze.histogram']
    const native = category === 'fiji' && !search
    const engine = native
      ? '<div class="il-fiji-note"><strong>Built into Image Lab</strong><span>Apply ImageJ-style filters to a copy. Each step stays editable.</span></div>'
      : ''
    let prior = ''
    list.innerHTML =
      engine +
      (native || /macro|record|ijm|imagej/i.test(search)
        ? b(
            'imageRecorder',
            'file-code-2',
            'Recordings',
            'Import or save .ijm recordings',
            'border lab-link',
          )
        : '') +
      items
        .slice(0, listLimit)
        .map((op) => {
          const group =
            search || category !== 'featured'
              ? op.category.split('/').at(-1)
              : quick.includes(op.id)
                ? 'Measure'
                : ['threshold', 'binary', 'process', 'filters'].includes(op.id.split('.')[0])
                  ? 'Adjust and segment'
                  : 'Arrange and process'
          const label =
            !search && category !== 'recent' && group !== prior
              ? '<div class="lab-group">' + esc(group) + '</div>'
              : ''
          prior = group
          return (
            label +
            shelf.row(
              op.id,
              cleanTitle(op.name),
              b(
                'op:' + op.id,
                iconsByType[op.id.split('.')[0]] || 'sliders-horizontal',
                cleanTitle(op.name) + (op.family === 'ImageJ' && !native ? ' · ImageJ' : ''),
                op.unavailable || op.description || op.name,
                trial?.op === op.id ? 'is-on' : '',
                op.unavailable ? 'aria-disabled="true"' : '',
              ),
            )
          )
        })
        .join('') +
      (items.length > listLimit
        ? b('more', 'chevrons-down', 'Show more · ' + (items.length - listLimit), '', 'lab-link')
        : '') +
      (items.length
        ? ''
        : shelf.empty(search ? '' : category, 'No matches. Try “measure”, “threshold” or “Z project”.'))
    icons()
  }

  function drawHistory() {
    leftTabs()
    if (left !== 'history') return
    const list = q('#ilHistory')
    list.innerHTML =
      '<div class="lab-pad"><h4>Originals</h4>' +
      sources
        .map(
          (s, i) =>
            '<div class="il-source">' +
            ico('image') +
            '<span>' +
            esc(s.name || meta.examples[s.sample] || 'Image') +
            '</span>' +
            (baseResult.sources[i]?.camera
              ? b('sourceOptions:' + i, 'aperture', 'RAW', 'Revisit development settings', 'lab-link')
              : s.raw || baseResult.sources[i]?.series > 1 || baseResult.sources[i]?.levels > 1
                ? b(
                    'sourceOptions:' + i,
                    'settings-2',
                    '',
                    s.raw?.window ? 'Review stored range' : s.raw ? 'Raw pixel settings' : 'Choose series or level',
                  )
                : '') +
            '</div>',
        )
        .join('') +
      '<div class="lab-row lab-wrap">' +
      b('recipeSave', 'download', 'Save steps', '', 'lab-link') +
      b('recipeOpen', 'folder-open', 'Load steps') +
      b(
        'imageRecorder',
        'file-code-2',
        'Recordings',
        'Convert ImageJ macros or export recorded steps',
        'lab-link',
      ) +
      b('batch', 'files', 'Run batch') +
      '</div>' +
      (recipe.steps.length
        ? ''
        : '<div class="lab-hint">Apply a tool to start a recipe. Reorder or edit steps here.</div>') +
      '</div>' +
      recipe.steps
        .map(
          (step, i) =>
            '<div class="il-step' +
            (step.enabled === false ? ' disabled' : '') +
            (editing === i ? ' current' : '') +
            '">' +
            '<div class="lab-row">' +
            b('enabled:' + i, step.enabled === false ? 'eye-off' : 'eye', '', 'Toggle operation') +
            '<button class="il-step-title" data-cmd="editStep:' +
            i +
            '">' +
            (i + 1) +
            ' · ' +
            esc(ImageTables.description(step) || cleanTitle(lookup(step.op))) +
            '</button></div>' +
            '<div class="lab-row">' +
            b('editStep:' + i, 'pencil', 'Edit') +
            '<div class="spacer"></div>' +
            b('stepUp:' + i, 'chevron-up', '', 'Move up', '', i ? '' : 'disabled') +
            b(
              'stepDown:' + i,
              'chevron-down',
              '',
              'Move down',
              '',
              i < recipe.steps.length - 1 ? '' : 'disabled',
            ) +
            b('removeStep:' + i, 'trash-2', '', 'Remove step') +
            '</div></div>',
        )
        .join('') +
      (recipe.steps.length
        ? '<div class="lab-pad">' +
          b('restoreOriginal', 'rotate-ccw', 'Reset image', '', 'border') +
          '</div>'
        : '')
    icons()
  }
  function scanEditor() {
    if (!baseResult || busy || showOriginal || (trial && !LineScan.supports(trial.op)))
      throw Error('Finish the current tool and return to the processed view first.')
    const before = editing >= 0 ? inputOnly(trial) : recipe
    const { steps, overlays, cutout, presentation, layers, hideBase, tone, regionIndex, roi, ...settings } =
      before
    const stepFor = (spec) => ({ ...settings, ...spec })
    return LineScan.open(ui, {
      image: stored(),
      roi: baseResult.region,
      regions: baseResult.regions || [],
      step: trial,
      example: sources[0]?.sample === 'motion' && stored().shape.t === 45 && stored().shape.x === 288,
      run: (spec, signal) => {
        const display = spec.op === 'scan.profile' ? {} : { display: { mode: 'grayscale' } }
        const preview = spec.op
          ? { steps: [...steps, stepFor(spec)], overlays: false, ...display }
          : { steps, ...settings, position: spec.position, overlays: false, ...display }
        return runtimeImage(
          preview,
          { thresholdPreview: false, includeRegions: false, includeScan: !!spec.op, maxSide: 1152 },
          signal,
        )
      },
      apply: async (spec) => {
        const next = clone(recipe),
          op = stepFor(spec)
        if (editing >= 0) next.steps[editing] = op
        else {
          next.steps.push(op)
          for (const k of ['display', 'image', 'roi', 'rois', 'regionIndex', 'position', 'calibration'])
            delete next[k]
        }
        const output = ['scan.map', 'scan.straighten'].includes(op.op)
        const ok = await process(next, {
          reveal: output ? 'image' : 'plot',
          reset: output,
          activeStep: editing >= 0 ? editing : next.steps.length - 1,
        })
        if (!ok) throw Error(lastMessage || 'Could not apply the scan.')
        shelf.note(spec.op)
        commandList()
        return true
      },
    })
  }
  function view3D() {
    if (!baseResult || busy || trial || showOriginal)
      throw Error('Apply tools and return to the processed view first.')
    return volumeDialog(ui, {
      image: stored(),
      meta,
      initial: recipe.presentation,
      name: name(),
      run: (volume, options) =>
        runtimeImage(recipe, { volume, thresholdPreview: false, includeRegions: false, ...options }),
      apply: async (layout, measurement) => {
        const next = clone(recipe)
        if (layout) next.presentation = layout
        else delete next.presentation
        if (measurement) {
          const { position, display, calibration, image } = recipe
          next.steps.push({
            ...measurement,
            image,
            display,
            calibration,
            position: { ...position, ...measurement.position },
          })
          next.position = { ...position, c: stored().display.c }
        }
        const ok = await process(next, { reveal: measurement ? 'table' : 'image' })
        if (!ok) throw Error(lastMessage || 'Could not apply the 3D settings.')
        if (layout)
          message(
            '3D view ready for placement. Open 3D to adjust it or keep working on individual planes here.',
          )
        return ok
      },
    })
  }
  function seriesPreview(axis) {
    if (!baseResult || busy || trial || showOriginal)
      throw Error('Apply tools and return to the processed view first.')
    sequenceDialog(ui, {
      image: stored(),
      recipe: recipe.presentation?.view === '3d' ? { ...recipe, presentation: undefined } : recipe,
      axis,
      player: !!axis,
      name: name(),
      run: (options, signal) => runtimeImage(recipe, { thresholdPreview: false, ...options }, signal),
      place:async (sequence,fps,reverse)=>{
        if(!keep)throw Error('Keep the original image with this figure to enable playback.')
        const next={...doc}
        const placed=await figureImage(next,false,true)
        if(!ui.alive())return
        MovieUI.open({page:next,selection:[placed],sequence,fps,reverse,fromLab:true,alive:ui.alive})
      },
      apply: async (settings, frame) => {
        const ok = await adjust((s) => {
          if (settings && frame === undefined) s.presentation = settings
          else {
            delete s.presentation
            if (settings) {
              s.position = { ...s.position, [settings.axis]: frame }
              if (settings.axis === 'c')
                s.display = { ...s.display, mode: settings.mono ? 'grayscale' : 'single' }
            }
          }
        }, side)
        if (ok && settings && frame === undefined)
          message('Panel grid ready. Edit single planes here or open Panels to see the layout.')
        return ok
      },
    })
  }
  function views() {
    const canPlay = stored()?.shape && ['t', 'c', 'z'].some((k) => stored().shape[k] > 1)

    const volume = recipe.presentation?.view === '3d'
    const grid = recipe.presentation && !volume
    ui.acceptEl.querySelector('span').textContent =
      (target ? 'Update ' : 'Add ') + (volume ? '3D view' : grid ? 'grid' : 'image')
    q('#ilOutputs').innerHTML =
      (!showOriginal && !trial
        ? b(
            'imageLayers',
            'layers',
            'Layers' + (recipe.layers?.length ? ' · ' + recipe.layers.length : ''),
            'Adjust color, retouch, combine images and edit masks',
            recipe.layers?.length ? 'is-on' : 'border',
          )
        : '') +
      (!showOriginal && !trial
        ? b(
            'lineScan',
            'chart-spline',
            'Line scan',
            'Measure line profiles, kymographs and motion',
            'border',
          )
        : '') +
      (stored()?.shape.t > 1 && !showOriginal && !trial
        ? b('tracks', 'route', 'Tracks', 'View and correct trajectories or mark spots by hand', 'border')
        : '') +
      (stored()?.shape.z > 1 && !showOriginal && !trial
        ? b(
            'volume',
            'box',
            '3D',
            'Explore slices, render a volume or export a calibrated surface',
            volume ? 'is-on' : 'border',
          )
        : '') +
      (canPlay && !showOriginal && !trial
        ? b(
            'panels',
            'layout-grid',
            grid ? 'Edit grid' : 'Panels',
            'Create channel panels or play image sequences',
            grid ? 'is-on' : 'border',
          )
        : '') +
      (sources.some((s) => s.sample)
        ? '<span class="lab-tag il-example" title="Synthetic example. Choose Open to use your own files.">Example</span>'
        : '') +
      '<select aria-label="Active image" data-bind="image">' +
      options(
        result.images.map((image, i) => [i, image.name]),
        result.image,
      ) +
      '</select>' +
      (result.thresholdPreview
        ? '<span class="lab-tag" title="Red overlay is for preview only">Threshold</span>'
        : '') +
      (trialApplied
        ? '<span class="lab-tag">Preview</span>'
        : editing >= 0
          ? '<span class="lab-tag">Step ' + (editing + 1) + ' input</span>'
          : '')
    q('#ilOutputs select').disabled = !!trial || showOriginal

    q('#ilViews').innerHTML = toggle(
      'view:',
      [
        ['image', 'Image', 'image'],
        ['table', 'Results' + (result?.tables.length ? ' · ' + result.tables.length : ''), 'table-2'],
        ...(result?.plots.length ? [['plot', 'Plots', 'chart-line']] : []),
      ],
      view,
    )
    q('#ilArea').hidden = view !== 'image'
    q('#ilTables').hidden = view === 'image'
    if (view === 'image') {
      drawImage()
      return
    }
    const wrap = q('#ilTables')
    const selected = selectedScan()
    const editScan =
      !trial && selected && LineScan.supports(recipe.steps[selected.step]?.op)
        ? b(
            'editLastScan',
            'chart-spline',
            'Edit scan',
            'Remeasure scan ' + selected.number + ' in step ' + (selected.step + 1),
          )
        : ''
    if (view === 'plot' && result?.plots.length) {
      graphIndex = Math.min(graphIndex, result.plots.length - 1)
      const chart = ScienceData.chart({ plot: result.plots[graphIndex] })
      wrap.innerHTML =
        '<div class="lab-card-head"><select aria-label="Profile or plot" data-bind="plot">' +
        options(
          result.plots.map((v, i) => [i, v.title]),
          graphIndex,
        ) +
        '</select><div class="spacer"></div>' +
        editScan +
        b('chartSvg', 'download', 'SVG') +
        b('placeGraph', 'plus', 'Add graph', '', 'lab-link') +
        '</div><div class="il-graph">' +
        ScientificDrawing.svg(chart) +
        '</div>'
      if (chart.plot?.raster) ScanCanvas.monitor(wrap.querySelector('.il-graph'), chart)
    } else if (result?.tables.length) {
      tableIndex = Math.min(result.tables.length - 1, tableIndex)
      const t = result.tables[tableIndex],
        start = tablePage * 200
      wrap.innerHTML =
        '<div class="lab-card-head"><select data-bind="table" aria-label="Measurements">' +
        options(
          result.tables.map((v, i) => [i, v.name]),
          tableIndex,
        ) +
        '</select><div class="spacer"></div>' +
        editScan +
        (!trial && tableIndex < (result.plotTables || 0)
          ? b('op:results.edit', 'copy', 'Copy to edit', 'Copy plot values to a new results table')
          : !trial
            ? b('op:results.edit', 'pencil', 'Edit', 'Edit the results or double-click a cell') +
              b('op:results.calculate', 'calculator', 'Add column', 'Calculate a new column on every replay')
            : '') +
        b('csv', 'download', 'CSV') +
        b('copyResults', 'clipboard-copy', '', 'Copy results') +
        b('data', 'chart-spline', 'Data & graphs', 'Save and analyze this table', 'lab-link') +
        '</div>' +
        '<div class="lab-scroll">' +
        LabUI.resultTable(t, start) +
        '</div><div class="lab-row dl-pages"><span class="lab-quiet">' +
        (t.rows.length ? start + 1 : 0) +
        '–' +
        Math.min(start + 200, t.rows.length) +
        ' of ' +
        t.rows.length +
        ' rows</span><div class="spacer"></div>' +
        b('prevRows', 'chevron-left', '', 'Previous results', '', tablePage === 0 ? 'disabled' : '') +
        b(
          'nextRows',
          'chevron-right',
          '',
          'Next results',
          '',
          start + 200 >= t.rows.length ? 'disabled' : '',
        ) +
        '</div>'
      const grid = wrap.querySelector('.lab-results')
      if (!trial && tableIndex >= (result.plotTables || 0)) {
        grid.classList.add('it-editable')
        grid.ondblclick = (event) => {
          const td = event.target.closest('tbody td')
          if (td) choose('results.edit', -1, [start + td.parentElement.sectionRowIndex, td.cellIndex])
        }
      }
      if (ImageTables.applies(trial?.op) && tableIndex === ImageTables.index(trial, result, trialApplied)) {
        const col = t.headers.indexOf(trial.params.column)
        const row = trial.params.row === 0 ? t.rows.length : trial.params.row
        if (col >= 0) {
          const head = grid.tHead.rows[0].cells[col]
          const target = /^Set (number|text)$/.test(trial.params.action)
            ? grid.tBodies[0].rows[row - start - 1]?.cells[col]
            : null
          head.classList.add('it-focus')
          target?.classList.add('it-focus')
          ;(target || head).scrollIntoView({ block: 'nearest', inline: 'nearest' })
        }
      } else if (!trial && recipe.steps.at(-1)?.op === 'results.calculate') {
        wrap.querySelector('.lab-scroll').scrollLeft = grid.scrollWidth
      }
    } else
      wrap.innerHTML =
        '<div class="lab-placeholder">' +
        ico('ruler') +
        '<h3>Measure pixels or a region</h3>' +
        help(
          'Choose a tool in the left panel. Measurements appear here and can be sent to a graph or worksheet.',
        ) +
        '<div class="lab-row lab-wrap">' +
        b('op:analyze.measure', 'ruler', 'Measure', '', 'border') +
        b('op:analyze.histogram', 'chart-column', 'Histogram', '', 'border') +
        '</div></div>'
    icons()
  }
  function mapDetails(src) {
    if (src.window)
      return '<div class="il-range-detail"><h4>' + esc(src.name) + '</h4>' + StackWindow.detail(src.window) + '</div>'
    if (!src.map) return ''
    const m = src.map
    const xyz = (values) => values.map((n) => (n == null ? '?' : compact(n))).join(' × ')
    return (
      '<div class="il-map-detail"><h4>' +
      esc(src.name) +
      '</h4>' +
      help(
        'MRC · mode ' +
          m.mode +
          ' · ' +
          m.endian +
          ' endian · ' +
          m.storageOrder +
          ' columns, rows, sections' +
          (m.storageOrder === 'XYZ' ? '' : ' → XYZ'),
      ) +
      help('Source grid · ' + xyz(m.grid) + ' samples · ' + xyz(m.spacing) + ' Å per sample') +
      help('Cell angles · ' + xyz(m.angles) + '° · space group field ' + m.spaceGroup) +
      help('Grid start · ' + xyz(m.start) + ' · header origin · ' + xyz(m.origin)) +
      '</div>'
    )
  }
  function displayPanel() {
    const im = stored()
    if (!im) return ''
    const d = im.display,
      c = d.c,
      ch = d.channels[c],
      hist = baseResult.histogram,
      cal = im.calibration
    const lookup = meta.luts
    const selected = ch.lut
    const swatch = (v) => colorRamp(v.palette?.colors || meta.swatches[v.lut])
    const sorted = lookup.includes(selected) ? lookup : [selected, ...lookup]
    const max = Math.log1p(Math.max(0, ...(hist.counts || []))) || 1
    const selectChannel =
      im.shape.c > 1
        ? f('position.c', 'Current channel', c, 'select', {
            choices: d.channels.map((v, j) => [
              j,
              j + 1 + ' · ' + (im.rgb ? ['Red', 'Green', 'Blue'][j] : v.name),
            ]),
          })
        : ''
    const channelList =
      im.shape.c > 1
        ? '<div class="il-channel-list">' +
          d.channels
            .map(
              (v, j) =>
                '<div class="lab-row">' +
                b(
                  'channel:' + j,
                  v.visible ? 'eye' : 'eye-off',
                  '',
                  'Toggle channel ' + (j + 1),
                  '',
                  d.mode !== 'composite' ? 'disabled' : '',
                ) +
                '<button data-cmd="selectChannel:' +
                j +
                '" class="' +
                (c === j ? 'is-on' : '') +
                '"><i style="background:' +
                (im.rgb ? lutSwatch(['Red', 'Green', 'Blue'][j]) : swatch(v)) +
                '"></i><span>' +
                esc(im.rgb ? ['Red', 'Green', 'Blue'][j] : v.name || 'Channel ' + (j + 1)) +
                '</span></button></div>',
            )
            .join('') +
          '</div>'
        : ''
    let report = hist.counts
      ? '<div class="il-hist"><svg viewBox="0 0 256 73" aria-label="Current channel intensity histogram, log count">' +
        hist.counts
          .map((v, i) => {
            const h = (65 * Math.log1p(v)) / max
            return (
              '<rect fill="#7B6ADA" width="1.85" height="' +
              h +
              '" x="' +
              2 * i +
              '" y="' +
              (69 - h) +
              '"/>'
            )
          })
          .join('') +
        '</svg><div class="lab-row lab-quiet"><span>' +
        compact(hist.min) +
        '</span><div class="spacer"></div><span>Mean ' +
        compact(hist.mean) +
        '</span><div class="spacer"></div><span>' +
        compact(hist.max) +
        '</span></div></div>'
      : ''
    const step = im.dtype.startsWith('float') ? Math.max(1e-10, (hist.max - hist.min) / 500) : 1
    report += both(
      f('channel.min', 'Minimum', ch.min, 'number'),
      f('channel.max', 'Maximum', ch.max, 'number'),
    )
    if (hist.max > hist.min)
      report +=
        '<div class="il-window"><input type="range" min="' +
        hist.min +
        '" max="' +
        hist.max +
        '" step="' +
        step +
        '" value="' +
        ch.min +
        '" aria-label="Display black point" data-bind="window.min">' +
        '<input type="range" min="' +
        hist.min +
        '" max="' +
        hist.max +
        '" step="' +
        step +
        '" value="' +
        ch.max +
        '" aria-label="Display white point" data-bind="window.max"></div>'
    report +=
      '<div class="lab-row">' +
      b('auto', 'wand-sparkles', 'Auto range', '', 'border') +
      b('range', 'rotate-ccw', 'Full range') +
      '</div>' +
      f('channel.gamma', 'Gamma', ch.gamma, 'range', { min: 0.1, max: 4, step: 0.05 }) +
      (im.rgb && d.mode === 'composite'
        ? ''
        : f('channel.lut', 'Color map', ch.lut, 'select', { choices: sorted }) +
          '<button type="button" class="il-pal-btn border" data-cmd="palette" title="Browse, import or edit the channel color map"><i style="background:' +
          swatch(ch) +
          '"></i>' +
          ico('palette') +
          'Edit map</button>') +
      f('channel.inverted', 'Invert display', ch.inverted, 'check')
    const channels =
      (im.nc === 1 ? '' : channelList) +
      selectChannel +
      (im.shape.c > 1
        ? f('display.mode', 'Show', d.mode, 'select', {
            choices: [
              ['composite', 'Composite'],
              ['single', 'Current channel'],
              ['grayscale', 'Grayscale'],
            ],
          })
        : '')
    const axisInfo = im.scanAxes
    const independent = axisInfo && axisInfo.x.unit !== axisInfo.y.unit
    const axisNote = (a) => compact(Math.abs(a.step)) + ' ' + axisLabel(a) + '/px'
    const calibration = independent
      ? help('Horizontal · ' + axisInfo.x.label + ' · ' + axisNote(axisInfo.x)) +
        help('Vertical · ' + axisInfo.y.label + ' · ' + axisNote(axisInfo.y)) +
        help(
          'Area and diagonal length use pixels. Place the map on your figure and choose Image scale to add a horizontal or vertical bar.',
        )
      : both(
          f('cal.pixel_width', 'Pixel width', cal.pixel_width, 'number', { min: 1e-15 }),
          f('cal.pixel_height', 'Pixel height', cal.pixel_height, 'number', { min: 1e-15 }),
        ) +
        both(
          f('cal.pixel_depth', 'Slice spacing', cal.pixel_depth, 'number', { min: 1e-15 }),
          f('cal.unit', 'Unit', cal.unit, 'text', { maxlength: 20 }),
        ) +
        both(
          f('cal.frame_interval', 'Frame interval', cal.frame_interval, 'number', { min: 0 }),
          f('cal.time_unit', 'Time unit', cal.time_unit, 'text', { maxlength: 20 }),
        ) +
        b('op:image.set_scale_from_line', 'ruler', 'Set scale from line', '', 'lab-link') +
        b('op:overlay.scale_bar', 'scaling', 'Add scale bar', '', 'lab-link')
    return (
      '<div class="lab-calculation"><h3>Display</h3>' +
      help('Adjust how values look. Raw pixels stay unchanged.') +
      '</div>' +
      (baseResult?.sources || [])
        .map((src, i) =>
          src.camera
            ? '<div class="lab-row il-camera">' +
              b(
                'sourceOptions:' + i,
                'aperture',
                'Develop RAW' + (sources.length > 1 ? ' ' + (i + 1) : ''),
                'Edit camera settings and replay the image history',
                'border',
              ) +
              '<span>' +
              esc(meta.camera.choices.output[src.camera.settings.output]) +
              '</span></div>'
            : '',
        )
        .join('') +
      (([1, 3].includes(im.shape.c) && /^(uint|float)/.test(im.dtype)) || recipe.tone
        ? '<div class="lab-row il-camera">' +
          b(
            'tone',
            'sun-medium',
            recipe.tone ? 'Tone · ' + (recipe.tone.curve || 'Photographic') : 'Tone mapping',
            'Map linear, HDR or sRGB data to a display',
            recipe.tone ? 'is-on' : 'border',
          ) +
          (recipe.tone ? b('clearTone', 'x', 'Reset', 'Restore channel display', 'lab-link') : '') +
          '</div>'
        : '') +
      (recipe.tone
        ? help('Tone mapping replaces channel levels before layers. Reset to restore them.')
        : (channels ? section('Channels', channels, true, 'channels') : '') +
          section('Levels and color', report, true, 'levels')) +
      section(
        independent
          ? 'Map axes · ' + axisLabel(axisInfo.x) + ' × ' + axisLabel(axisInfo.y)
          : 'Calibration · ' + compact(cal.pixel_width) + ' ' + unitTitle(im) + '/px',
        calibration,
        false,
        'cal',
      ) +
      section(
        'Overlays',
        f('overlays', 'Show artwork overlays', recipe.overlays !== false, 'check') +
          '<div class="lab-row lab-wrap">' +
          b('op:overlay.annotate', 'pen-line', 'Draw', 'Add a drawing or caption') +
          (im.overlays ? b('op:overlay.edit', 'layers-2', 'Edit · ' + im.overlays, 'Select, move or style annotations') : '') +
          '</div>' +
          b('op:overlay.text', 'type', 'Text') +
          b('op:overlay.arrow', 'move-up-right', 'Arrow') +
          b('op:overlay.scale_bar', 'ruler', 'Scale bar') + annotationLayerButton(),
        !!im.overlays,
        'overlays',
      ) +
      section(
        'Source and processing',
        (baseResult?.sources || []).map(mapDetails).join('') +
          help(result.engine) +
          help(
            'The project can retain the original bytes and editable steps. Remove private metadata before sharing source files.',
          ) +
          result.notes.map(help).join('') +
          help(keep ? (sources.some(s => s.raw?.window) ? 'Only selected samples and settings are kept for ranges.' : 'Original data will be embedded.') : 'Only the displayed PNG will be placed.'),
      )
    )
  }
  function lutSwatch(name) {
    const lower = [
      'Red',
      'Green',
      'Blue',
      'Magenta',
      'Cyan',
      'Yellow',
      'Grays',
      'Orange',
      'Fire',
      'Viridis',
      'Magma',
      'Ice',
    ].indexOf(name)
    return (
      [
        '#ee5363',
        '#2aba83',
        '#4073e0',
        '#de50d3',
        '#2bbbd1',
        '#e6b527',
        '#818693',
        '#e57a37',
        '#ec4b19',
        '#2c9f96',
        '#a32f61',
        '#50afd6',
      ][lower] || '#7c6ec7'
    )
  }
  function regionPanel() {
    if (!result) return ''
    const r = selection()
    const fields =
      r?.type === 'line'
        ? [
            ['x1', 'X start'],
            ['y1', 'Y start'],
            ['x2', 'X end'],
            ['y2', 'Y end'],
            ['width', 'Line width'],
          ]
        : ['rect', 'oval'].includes(r?.type)
          ? [
              ['x', 'X'],
              ['y', 'Y'],
              ['w', 'Width'],
              ['h', 'Height'],
            ]
          : []
    let body =
      '<div class="lab-calculation"><h3>Regions</h3>' +
      help('Measure a selection or save several regions. Coordinates are in image pixels.') +
      b('smartSelect', 'wand-sparkles', 'Smart selection', 'Selection brush and magnetic lasso', 'border') +
      '</div>'
    const controls = fields
      .map(([k, label]) => f('roi.' + k, label, r[k] ?? 1, 'number', { min: 0 }))
      .reduce((str, v, i, a) => (i % 2 ? str : str + both(v, a[i + 1] || '')), '')
    body += section(
      r ? 'Selection · ' + r.type : 'New selection',
      r
        ? controls +
            '<div class="lab-row lab-wrap">' +
            b('op:analyze.measure', 'ruler', 'Measure', '', 'border') +
            b('tool:move', 'move', 'Edit', 'Move or reshape · A', tool === 'move' ? 'is-on' : '') +
            b(
              'saveRegion',
              'plus',
              (editing >= 0 ? trial : recipe).regionIndex != null ? 'Save copy' : 'Save region',
              '',
              'lab-link',
            ) +
            b('clear', 'x', 'Clear') +
            '</div>' +
            (!['point', 'line', 'polyline'].includes(r.type)
              ? f('cutout', 'PNG cutout', recipe.cutout || '', 'select', {
                  choices: [
                    ['', 'Full image'],
                    ['inside', 'Keep inside'],
                    ['outside', 'Keep outside'],
                  ],
                }) + b('op:image.crop', 'crop', 'Crop to selection')
              : '')
        : '<div class="lab-row lab-wrap">' +
            b('tool:rect', 'square-dashed', 'Rectangle') +
            b('tool:line', 'minus', 'Line') +
            b('op:selection.all', 'scan', 'Select all') +
            '</div>',
      true,
      'regionEditor',
    )
    const rois = result.regions || []
    const manager =
      (!trial
        ? b('markObjects', 'map-pin', 'Count & measure', 'Draw and edit point counts and rulers', 'border')
        : '') +
      f('showRegions', 'Show region outlines', showRegions, 'check') +
      f('showNames', 'Show names in preview', showNames, 'check') +
      (result.regionCount > 500 ? help('Showing first 500 regions. Measurements include all.') : '') +
      '<div class="il-rois">' +
      rois
        .map(
          (r, i) =>
            '<div class="lab-row">' +
            b(
              'selectRegion:' + i,
              'scan',
              i + 1 + ' · ' + (r.name || 'Region') + (r.group ? ' · G' + r.group : ''),
              (r.name || 'Region') + ' · ' + describeRoi(r) + (r.group ? ' · Group ' + r.group : ''),
              (editing >= 0 ? trial : recipe).regionIndex === i ? 'is-on' : '',
            ) +
            b('renameRegion:' + i, 'pencil', '', 'Edit region, group or color') +
            b('removeRegion:' + i, 'trash-2', '', 'Remove region') +
            '</div>',
        )
        .join('') +
      '</div>' +
      (rois.length
        ? '<div class="lab-row lab-wrap">' +
          b('op:regions.manage', 'list-checks', 'Manage', 'Edit the list or label saved regions') +
          b('op:regions.readout', 'table-2', 'Measure series', 'Measure chosen regions across a stack') +
          b('op:regions.stats', 'ruler', 'Measure all') +
          b('op:regions.trace', 'chart-spline', 'Trace') +
          (rois.length > 1
            ? b('op:regions.combine', 'combine', 'Combine') + b('op:regions.overlap', 'blend', 'Overlap')
            : '') +
          b('clearRegions', 'list-x', 'Clear all') +
          '</div>'
        : help('No saved regions yet.')) +
      '<div class="lab-row lab-wrap">' +
      b('roiSave', 'download', 'Export') +
      b('roiOpen', 'folder-open', 'Import', 'Import Fiji ROI, ZIP or Cellfolio JSON') +
      '</div>'
    body += section('Image annotations', '<div class="lab-row lab-wrap">' +
      b('op:overlay.annotate','pen-line','Draw','Outline a selection, label the image or draw a shape') +
      (result.overlayItems?.length ? b('op:overlay.edit','layers-2','Edit · ' + active().overlays,'Choose annotations to edit') : '') +
      '</div>' + annotationLayerButton(), true, 'drawOverlays')
    return body + section('Saved regions · ' + result.regionCount, manager, true, 'regionManager')
  }
  function pixelFormulaTools(op) {
    const guide = op.formulaGuide
    return (
      '<label class="lab-field"><span>Start with a formula</span><select data-bind="pixelExample" aria-label="Pixel formula preset">' +
      options(
        [['', 'Choose a preset…'], ...Object.entries(guide.examples).map(([name, value]) => [value, name])],
        trial.params.formula || '',
      ) +
      '</select></label>'
    )
  }
  function formulaGuide() {
    const guide = command().formulaGuide
    const entries = (list) =>
      Object.entries(list)
        .map(
          ([name, detail]) =>
            '<tr><th><code>' + esc(name) + '</code></th><td>' + esc(detail) + '</td></tr>',
        )
        .join('')
    const html =
      '<div class="il-pixel-guide">' +
      help(guide.help) +
      '<h4>Variables</h4><table>' +
      entries(guide.variables) +
      '</table><h4>Functions</h4><table>' +
      entries(guide.functions) +
      '</table>' +
      help(guide.math.join(' · ')) +
      '</div>'
    ui.overlay('Pixel formulas', html, 'Done')
  }
  function paramsPanel() {
    const op = command()
    if (!op)
      return (
        '<div class="lab-calculation"><h3>Choose a tool</h3>' +
        help('Search on the left to filter, measure, segment or transform an image.') +
        b('op:analyze.measure', 'ruler', 'Measure') +
        b('op:filters.gaussian', 'blend', 'Gaussian blur') +
        b('op:stacks.z_project', 'layers', 'Z projection') +
        '</div>'
      )
    function control(p) {
      if (!OverlayTools.show(trial, p.name) || !RegionSeries.show(trial, p.name) || !ImageTables.show(trial, p.name)) return ''
      const tableControl = ImageTables.control(trial, p, baseResult)
      if (tableControl) return tableControl
      if (op.id === 'scan.kinetics' && p.name === 'traces') {
        const count = LineScan.readTraces(trial.params.traces).length
        return help(
          count
            ? count + ' saved ' + (count === 1 ? 'trace' : 'traces') + ' · Edit in Line scan.'
            : 'Open Line scan to draw motion traces.',
        )
      }
      const trackControl =
        ImageTracks.controls(trial, p.name) ||
        ImageLearning.controls(trial, p.name) ||
        ImageMarks.controls(trial, p.name)
      if (trackControl) return trackControl
      const k = 'arg.' + p.name
      const val = trial.params[p.name] ?? p.default
      let type = 'text',
        extra = { title: p.help, unit: p.unit }
      if (p.type === 'choice' || p.type === 'image') {
        type = 'select'
        extra.choices =
          p.type === 'image'
            ? [
                ['', 'Not set'],
                ['active', 'Active image'],
                ...images().map((v, i) => [i, i + 1 + ' · ' + v.name]),
              ]
            : p.choices || []
      } else if (p.type === 'bool') type = 'check'
      else if (p.type === 'float' || p.type === 'int') {
        type = 'number'
        Object.assign(extra, { min: p.min, max: p.max, step: p.type === 'int' ? 1 : 'any' })
      } else if (p.type === 'multichoice') {
        type = 'chips'
        extra.choices = p.choices.map((name) => [name, name.replaceAll('_', ' ')])
      } else if (p.type === 'text') type = 'textarea'
      else if (p.type === 'color' || (!ImageTables.applies(trial.op) && !OverlayTools.applies(trial.op) && p.type === 'string' && /^#[a-fA-F0-9]{6}$/.test(val))) type = 'color'
      const el = f(k, p.label, val ?? '', type, extra)
      if (op.formulaGuide && p.name === 'formula')
        return (
          pixelFormulaTools(op) +
          el +
          '<div class="lab-row il-pixel-help"><span class="lab-quiet">v · intensity &nbsp; x, y · pixel</span><div class="spacer"></div>' +
          b('pixelGuide', 'book-open', 'Guide', 'Pixel variables and functions', 'lab-link') +
          '</div>'
        )
      return (
        el +
        (p.help && p.help.length < 124 && type !== 'check'
          ? '<p class="lab-help il-param-note">' + esc(p.help) + '</p>'
          : '')
      )
    }
    const advanced = op.params.filter((p) => p.advanced)
    const normal = op.params.filter((p) => !p.advanced)
    const im = stored()
    const scope =
      op.scope_param && im.shape.t * im.shape.c * im.shape.z > 1
        ? f('scope', 'Apply to', trial.scope || 'stack', 'select', {
            choices: [
              ['stack', 'Whole stack'],
              ['plane', im.rgb ? 'Current RGB plane' : 'Current plane'],
              ['slice', 'Current slice · all channels'],
              ['channel', 'Current channel · all planes'],
            ],
          })
        : ''
    const editStep =
      editing >= 0
        ? '<div class="lab-hint">Step ' +
          (editing + 1) +
          ' of ' +
          recipe.steps.length +
          ' · ' +
          (trialApplied ? 'Final preview' : 'Input image') +
          '<div>' +
          b('stepInput', 'scan', 'Edit input region', 'Return to this step before processing', 'lab-link') +
          '</div></div>'
        : ''
    const roi = baseResult?.region
    const hint =
      op.requires_roi && !roi
        ? '<div class="lab-hint lab-warning">Draw ' +
          esc(
            {
              area: 'an area',
              line: 'a line',
              line_or_rect: 'a line or rectangle',
              point: 'a point',
              any: 'a region',
            }[op.requires_roi] || 'a region',
          ) +
          ' in the preview.</div>'
        : ''
    return (
      '<div class="lab-calculation"><h3>' +
      esc(cleanTitle(op.name)) +
      '</h3>' +
      editStep +
      (op.family === 'ImageJ'
        ? '<div class="il-fiji-tag">Built in · ' + esc(op.component) + '</div>'
        : '') +
      help(op.description || op.category) +
      hint +
      scope +
      LightMix.controls(op.id) +
      (op.restorationGuide
        ? b(
            'restoreEditor',
            'columns-2',
            'Compare restoration',
            'Inspect the model, settings, images and convergence',
            'spe-open',
          )
        : '') +
      (LineScan.supports(op.id)
        ? b(
            'lineScan',
            'chart-spline',
            'Open line scan',
            'Draw a path and inspect calibrated profiles and motion',
            'spe-open',
          )
        : '') +
      (op.spectralGuide
        ? b(
            'spectralEditor',
            'chart-spline',
            'Spectral channels',
            'Edit references, inspect curves and compare the fitted images',
            'spe-open',
          )
        : '') +
      ImageAlignment.controls(op.id) +
      ImageLearning.widget(trial, baseResult.classifiers) +
      (op.seeded
        ? f('seed', 'Random seed', trial.seed ?? 42, 'number', { step: 1, min: 0, max: 2147483647 }) +
          help('Use the same seed to reproduce this step.')
        : '') +
      OverlayTools.help(trial) +
      normal.map((p) => control(p) + (p.name === 'indices' ? RegionSeries.list(trial, baseResult) + OverlayTools.list(trial, baseResult) : '')).join('') +
      ImageTables.widget(trial, baseResult) +
      '</div>' +
      (advanced.length ? section('Advanced', advanced.map(control).join(''), false, 'advanced') : '') +
      '<div class="lab-pad il-run">' +
      f('autoPreview', 'Live preview', autoPreview, 'check') +
      '<div class="lab-row">' +
      b('preview', 'eye', 'Preview', '', 'border') +
      b('apply', 'check', editing >= 0 ? 'Update step' : 'Apply', '', 'primary') +
      '</div>' +
      '<div class="lab-row">' +
      b('discard', 'x', 'Cancel tool') +
      b('params', 'rotate-ccw', 'Reset') +
      '</div></div>' +
      (trialApplied
        ? '<div class="lab-pad"><div class="lab-hint">Preview only. Apply this tool to keep it in your recipe.</div></div>'
        : '')
    )
  }
  function rightPanel() {
    if (!ready() || !result) return
    if (viewport.dataset.annotation || OverlayTools.applies(trial?.op)) toolBar()
    q('#ilTabs').innerHTML = toggle(
      'side:',
      [
        ['display', 'Display'],
        ['adjust', 'Tool'],
        ['region', 'Regions'],
      ],
      side,
    )
    unfold(
      q('#ilSettings'),
      side === 'adjust' ? paramsPanel() : side === 'region' ? regionPanel() : displayPanel(),
    )
    icons()
    historyButtons()
  }

  function resetGridIfNeeded() {
    const layout = recipe.presentation
    if (!layout) return
    const dims = stored().shape,
      n = dims[layout.axis]
    if (layout.view === '3d') {
      if (dims.z < 2) {
        delete recipe.presentation
        baseResult.volumeReset = true
      } else {
        for (const k of ['x', 'y', 'z']) if (layout[k] >= dims[k]) layout[k] = dims[k] - 1
        if (layout.channel >= dims.c) layout.channel = 'display'
      }
      return
    }
    if (!n || n < 2 || (layout.first || 0) >= n || layout.last >= n || (layout.width || 0) > dims.x) {
      delete recipe.presentation
      baseResult.gridReset = true
    }
  }
  function summary(data) {
    if (data.volumeReset) return 'The result has a single Z plane. The 3D view was removed.'
    if (data.gridReset)
      return 'The new image size or plane range no longer fits the grid. Open Panels to rebuild it.'
    const im = active(data)
    if (data.displayLayers && !data.threshold)
      return 'Display layers affect rendered images only. Measurements and raw TIFFs use the underlying data.'
    if (data.threshold)
      return (
        'Threshold ' +
        compact(data.threshold.lower) +
        ' to ' +
        compact(data.threshold.upper) +
        ' · Red overlay is for preview only.'
      )
    const last = data.history.at(-1)
    if (last?.message) return last.message
    if (last) return cleanTitle(last.name) + ' · ' + data.history.length + ' applied steps'
    return im.name + ' · ' + data.engine
  }
  function showState(reset = false) {
    if (!ready() || !result) return
    if (view === 'plot' && !result.plots.length) view = 'image'
    if (view === 'table' && !result.tables.length) view = 'image'
    drawHistory()
    views()
    if (reset) center()
    rightPanel()
  }
  function selectedScan() {
    return result?.scans?.find((s) =>
      view === 'plot'
        ? s.plots.includes(Math.min(graphIndex, result.plots.length - 1))
        : s.tables.includes(result.tables[Math.min(tableIndex, result.tables.length - 1)]?.name),
    )
  }
  function selectResults(data, step, steps = []) {
    const scan = data.scans?.find((s) => s.step === step)
    const match = scan ? data.tables.findIndex((t) => scan.tables.includes(t.name)) : -1
    tableIndex = match >= 0 ? match : primaryTable(data)
    graphIndex = scan?.plots[0] ?? Math.max(0, data.plots.length - 1)
    tablePage = 0
    const edit = steps[step]
    const chosen = ImageTables.index(edit, data, true)
    if (chosen >= 0) {
      tableIndex = chosen
      if (/^Set (number|text)$/.test(edit.params?.action)) {
        const rows = data.tables[chosen].rows.length
        tablePage = Math.max(0, Math.floor((Math.min(edit.params.row || rows, rows) - 1) / 200))
      }
    }
  }
  function primaryTable(data) {
    const i = data.tables.findIndex((t) => t.name === 'Measurements')
    if (['analyze.particles', 'regions.readout'].includes(data.history.at(-1)?.op) && i >= 0) return i
    return Math.max(0, data.tables.length - 1)
  }
  async function process(next, opts = {}) {
    const task = ++index
    clearTimeout(timer)
    busy = true
    lastError = false
    message(
      opts.preview ? 'Previewing ' + cleanTitle(command()?.name) + '…' : 'Updating image…',
      false,
      true,
    )
    historyButtons()
    try {
      const answer = await runtimeImage(next)
      if (!ready() || task !== index) return false
      if (opts.preview) {
        trialApplied = true
        lastResponseKey = stateKey()
      } else {
        if (opts.memorize !== false) snapshot()
        baseResult = answer
        recipe = next
        resetGridIfNeeded()
        if (!opts.preserveTool) closeTrial()
        else trialApplied = false
        if (opts.side) side = opts.side
      }
      result = answer
      clearDrawing()
      readout = ''
      showOriginal = false
      if (opts.reveal && answer.tables.length) {
        selectResults(answer, opts.activeStep ?? next.steps.length - 1, next.steps)
        view = opts.reveal === 'plot' && answer.plots.length ? 'plot' : 'table'
      }
      if (opts.reveal === 'image') view = 'image'
      busy = false
      message(opts.preview ? 'Preview · ' + summary(answer) : summary(answer))
      showState(opts.reset)
      return true
    } catch (error) {
      if (!ui.alive() || task !== index) return false
      busy = false
      if (opts.preview) {
        result = baseResult
        trialApplied = false
      }
      if (!opts.preview && result) {
        showState()
        ui.message(error.message, true)
      } else {
        message(error.message, true)
        showState()
      }
      historyButtons()
      return false
    }
  }
  function discard() {
    ++index
    clearTimeout(timer)
    busy = false
    showOriginal = false
    if (stepResult) baseResult = stepResult
    const tables = ImageTables.applies(trial?.op)
    const source = ImageTables.index(trial, baseResult)
    closeTrial()
    clearDrawing()
    if (result) {
      view = tables && result.tables.length ? 'table' : 'image'
      if (source >= 0) tableIndex = source
      if (tables) tablePage = 0
      message(summary(result))
      showState()
    }
    commandList()
  }
  function preview(delay = 240) {
    clearTimeout(timer)
    if (!trial || (!autoPreview && delay)) return
    const options = ImageTables.applies(trial.op)
      ? { preview: true, reveal: 'table', activeStep: editing >= 0 ? editing : recipe.steps.length }
      : { preview: true }
    if (!delay) return process(draft(), options)
    ++index
    timer = setTimeout(() => {
      if (trial && ready()) process(draft(), options)
    }, delay)
  }
  async function apply() {
    if (!trial) return
    const op = command(),
      next = draft()
    const reveal = [
      'analyze.plot_profile',
      'stacks.z_profile',
      'regions.trace',
      'spectra.profile',
      'scan.profile',
      'scan.kinetics',
      'scan.compare',
      'analyze.histogram',
      'analyze.stack_histogram',
      'tracking.motion',
      'tracking.profiles',
      'measure.neighbors',
    ].includes(op.id)
      ? 'plot'
      : [
            'analyze.measure',
            'analyze.measure_stack',
            'fiji.particles',
            'fiji.measure',
            'analyze.multi_measure',
            'analyze.particles',
            'analyze.summarize',
            'analyze.colocalization',
            'analyze.coloc_costes',
            'morpho.analyze_regions',
            'tracking.track',
            'segment.assess',
            'analyze.skeleton',
            'analyze.directionality',
            'regions.stats',
            'regions.readout',
            'results.edit',
            'results.calculate',
            'volume.measure',
            'regions.bands',
            'regions.overlap',
          ].includes(op.id)
        ? 'table'
        : 'image'
    const activeStep = editing >= 0 ? editing : next.steps.length - 1
    if (trialApplied && lastResponseKey === stateKey() && result) {
      snapshot()
      baseResult = result
      recipe = next
      resetGridIfNeeded()
      closeTrial()
      if (reveal !== 'image' && result.tables.length) {
        selectResults(result, activeStep, next.steps)
        view = reveal === 'plot' && result.plots.length ? 'plot' : 'table'
      } else view = 'image'
      message(summary(result))
      showState()
    } else {
      const ok = await process(next, { reveal, activeStep })
      if (!ok) return
    }
    shelf.note(op.id)
    commandList()
    if (innerWidth < 890) ui.root.classList.remove('show-right')
  }
  function choose(key, at = -1, cell = null) {
    if (!baseResult) return
    const op = commands.get(key) || meta.commands.find((v) => v.shortId && v.shortId === key)
    if (!op) throw Error('Choose a supported image command.')
    key = op.id
    if (op.unavailable) throw Error(op.unavailable)
    if (trial) discard()
    editing = at
    trial =
      at >= 0
        ? { ...clone(recipe.steps[at]), enabled: true }
        : { op: key, scope: 'stack', params: defaultArgs(op) }
    trial.params ||= {}
    if (key === 'light.tonemap' && at < 0 && recipe.tone) Object.assign(trial.params, recipe.tone)
    if (
      at < 0 &&
      key.startsWith('scan.') &&
      trial.params.axis &&
      stored().shape.t < 2 &&
      stored().shape.z > 1
    )
      trial.params.axis = 'Z slices'
    if (at < 0 && key === 'spectra.unmix' && sources[0]?.sample === 'spectra' && stored()?.shape.c === 5)
      trial.params.matrix = op.spectralGuide.presets[0].matrix
    if (at < 0 && LightMix.applies(key)) {
      const mode =
        images().length > 1
          ? 'Open images'
          : stored().shape.z > 1
            ? 'Z slices'
            : stored().shape.t > 1
              ? 'Time frames'
              : 'Open images'
      trial.params.axis = mode
      if (mode === 'Open images' && images().length > 1)
        trial.params.images = images()
          .map((_, i) => i + 1)
          .join(', ')
    }
    if (at < 0 && ImageAlignment.tileOps.includes(key) && images().length > 1) {
      trial.params.images = images()
        .map((_, i) => i + 1)
        .join(', ')
      if (trial.params.across && images().length % trial.params.across !== 0)
        trial.params.across = images().length
    }
    if (
      at < 0 &&
      ImageAlignment.pairOps.includes(key) &&
      op.params.some((p) => p.name === 'target') &&
      images().length > 1
    )
      trial.params.target = images().findIndex((_, i) => i !== baseResult.image)
    if (at < 0 && ImageLearning.training.includes(key)) {
      trial.params.output = 'Overlay'
      trial.params.overlay_opacity = 0.5
    }
    if (
      at < 0 &&
      ['segment.assess', 'segment.uncertainty'].includes(key) &&
      baseResult.classifiers?.length === 1
    )
      trial.params.model = baseResult.classifiers[0].dimensions === 3 ? 'Voxel (3D)' : 'Pixel (2D)'
    if (OverlayTools.applies(key)) {
      annotationActive = true
      clearDrawing()
      if (at < 0) OverlayTools.attach(trial,op,baseResult,'start')
    }
    if (ImageTables.applies(key) && at < 0) ImageTables.start(trial, op, baseResult, tableIndex, cell)
    if (RegionSeries.applies(key) && at < 0) {
      if (recipe.regionIndex != null) trial.params.indices = String(recipe.regionIndex + 1)
      if (key === 'regions.readout' && stored().shape.t * stored().shape.c * stored().shape.z > 1)
        trial.params.planes = 'All planes'
      RegionSeries.normalize(trial, op)
    }
    if (key === 'regions.trace' && at < 0)
      trial.params.axis = stored().shape.t > 1 ? 'Time' : stored().shape.z > 1 ? 'Z slices' : 'Channels'
    if (key === 'image.canvas_size' && at < 0)
      Object.assign(trial.params, { width: stored().shape.x, height: stored().shape.y })
    if (key === 'threshold.set' && at < 0)
      Object.assign(trial.params, {
        lower: baseResult.threshold?.lower ?? Math.round(baseResult.histogram.mean),
        upper: baseResult.threshold?.upper ?? baseResult.histogram.max,
      })
    if (key === 'edit.paint_stroke' && at < 0) {
      tool = 'paint'
      trial.params.width = brush
    }
    autoPreview =
      !key.startsWith('scan.') &&
      !key.startsWith('fiji.') &&
      !key.startsWith('registration.') &&
      !LightMix.applies(key) &&
      !SpectralUI.applies(key) &&
      !key.startsWith('restore.') &&
      !key.startsWith('segment') &&
      !key.startsWith('tracking.') &&
      !key.startsWith('measure.') &&
      !key.startsWith('morpho.') &&
      !ImageTables.applies(key) &&
      key !== 'regions.readout' &&
      !['stacks.to_images', 'filters.nlmeans', 'edit.paint_stroke', 'analyze.particles'].includes(key)
    side = 'adjust'
    view = ImageTables.applies(key) && baseResult.tables.length ? 'table' : 'image'
    if (innerWidth < 890) {
      ui.root.classList.remove('show-left')
      ui.root.classList.add('show-right')
    }
    message('Choose settings, then apply ' + cleanTitle(op.name) + '.')
    commandList()
    showState()
    q('#ilSettings').scrollTop = 0
    if (cell) q('[data-bind="arg.' + (trial.params.action === 'Set number' ? 'value' : 'label') + '"]')?.select()
    if (editing >= 0) {
      stepResult = baseResult
      return loadStepInput(trial)
    }
    if (
      autoPreview &&
      (!op.requires_roi || baseResult.region) &&
      (!op.params.some((p) => p.type === 'image' && p.name !== 'intensity_image') || at >= 0)
    )
      preview(80)
  }
  function inputOnly(step = trial) {
    const settings = Object.fromEntries(
      ['roi', 'rois', 'regionIndex', 'display', 'position', 'calibration', 'image']
        .filter((k) => Object.hasOwn(step, k))
        .map((k) => [k, step[k]]),
    )
    return { ...settings, steps: recipe.steps.slice(0, editing) }
  }
  async function loadStepInput(step, desiredSide = 'adjust') {
    if (editing < 0 || !trial) return
    const task = ++index
    clearTimeout(timer)
    message('Reading step ' + (editing + 1) + '…', false, true)
    busy = true
    historyButtons()
    try {
      const answer = await runtimeImage(inputOnly(step))
      if (task !== index || !ready()) return
      trial = step
      trialApplied = false
      lastResponseKey = null
      showOriginal = false
      view = ImageTables.applies(step.op) && answer.tables.length ? 'table' : 'image'
      if (view === 'table') {
        tableIndex = Math.max(0, ImageTables.index(step, answer))
        tablePage = 0
      }
      side = desiredSide
      result = baseResult = answer
      clearDrawing()
      message(
        'Step ' + (editing + 1) + ' input · Change the region or settings, then Preview or Update step.',
      )
      showState(true)
      return true
    } catch (error) {
      if (task === index && ready()) message(error.message, true)
      return false
    } finally {
      if (task === index && ready()) {
        busy = false
        historyButtons()
      }
    }
  }
  async function adjust(set, desiredSide = side, reset = false) {
    if (!baseResult) return
    if (editing >= 0 && trial) {
      const step = clone(trial)
      set(step)
      if ('overlays' in step || 'cutout' in step)
        throw Error('Apply the step before changing the final PNG settings.')
      return loadStepInput(step, desiredSide)
    }
    const next = clone(recipe)
    set(next)
    const holding = !!trial
    const ok = await process(next, { preserveTool: holding, side: desiredSide, reset, reveal: 'image' })
    if (ok && holding && autoPreview) preview(70)
    return ok
  }
  async function resetSteps(steps) {
    if (trial) discard()
    return process({ steps }, { reveal: 'image', reset: true })
  }
  async function open(incoming, plan = { steps: [] }, append = false) {
    if (plan.steps?.some((step) => step.op?.startsWith('classic.'))) {
      plan = clone(plan)
      for (const step of plan.steps)
        if (step.op?.startsWith('classic.'))
          step.op = meta.commands.find((op) => op.shortId === step.op)?.id || step.op
    }
    if (incoming.length > 12) throw Error('Choose up to 12 sources.')
    if (trial) discard()
    let originals = sources
    const oldRecipe = recipe
    if (append && originals.length) {
      if (originals.length + incoming.length > 12) throw Error('A recipe can use up to 12 images.')
      const offset = originals.length
      plan = clone(recipe)
      const reindex = (i) => (typeof i === 'number' && i >= offset ? i + incoming.length : i)
      for (const layer of plan.layers || []) {
        if (layer.kind === 'image') layer.source = reindex(layer.source)
        for (const m of [layer.mask, ...(layer.masks || [])])
          if (m?.kind === 'image') m.image = reindex(m.image)
      }
      if ('image' in plan) plan.image = reindex(plan.image)
      for (const step of plan.steps) {
        if ('image' in step) step.image = reindex(step.image)
        LightMix.reindex(step, baseResult?.images?.length || originals.length, reindex)
        if (ImageAlignment.tileOps.includes(step.op) && step.params?.images)
          step.params.images = step.params.images.replace(/\d+/g, (k) => reindex(Number(k) - 1) + 1)
        if (step.op.startsWith('pixels.') && step.params?.formula)
          step.params.formula = step.params.formula.replace(
            /(\bsource\s*\(\s*)(\d+)\b/g,
            (_, open, k) => open + (reindex(Number(k) - 1) + 1),
          )
        for (const p of commands.get(step.op).params)
          if (p.type === 'image' && step.params?.[p.name] != null)
            step.params[p.name] = reindex(step.params[p.name])
      }
      sources = [...originals, ...incoming]
    } else sources = incoming
    const ok = await process(plan, { memorize: false, reset: true, reveal: 'image' })
    if (!ok) {
      sources = originals
      recipe = oldRecipe
      if (result) views()
      return
    }
    original = null
    if (!plan.steps.length) original = result
    changed = !!target || !!files
    history.length = future.length = 0
    historyButtons()
    return true
  }
  async function replaceSources(entries, plan = { steps: [] }, append = false) {
    if (!(await open(entries, plan, append))) throw Error(lastMessage || 'Check the image settings.')
    changed = true
  }
  function editCamera(i) {
    return developCamera(
      ui,
      meta,
      [sources[i]],
      async ([updated]) => {
        if (trial) discard()
        const before = sources,
          oldPlan = recipe,
          plan = clone(recipe)
        const current = baseResult.sources[i].camera.settings
        if (updated.develop.output !== current.output) {
          delete plan.display
          delete plan.position
        }
        sources = before.map((s, k) => (k === i ? updated : s))
        if (!(await process(plan, { memorize: false, reset: true, reveal: 'image' }))) {
          sources = before
          recipe = oldPlan
          showState()
          throw Error(lastMessage || 'Check the settings and any later steps.')
        }
        original = null
        snapshot(oldPlan, before)
        historyButtons()
      },
      true,
    )
  }
  async function openRange(file, append = false) {
    if (!file) return
    const used = append
      ? sources.reduce((n, s) => n + Math.ceil((s.bytes?.length || 0) * 0.75), 0)
      : 0
    return StackWindow.open(ui, file, {
      append,
      replace: !append && !!(changed || trial),
      limit: meta.maxBytes - used,
      accept: (source) => replaceSources([source], { steps: [] }, append),
    })
  }
  async function openFiles(chosen, append = false) {
    if (!chosen.length) return
    if (chosen.length === 1 && StackReader.supports(chosen[0].name) &&
        (StackReader.storeName(chosen[0].name) || chosen[0].size > meta.maxBytes ||
          (/\.zip$/i.test(chosen[0].name) && !meta.formats.includes('zip'))))
      return openRange(chosen[0], append)
    if (chosen.reduce((a, f) => a + f.size, 0) > meta.maxBytes || chosen.length > 12)
      throw Error('Choose up to 12 images, 64 MiB total.')
    const list = []
    for (const file of chosen) {
      const ext = file.name.split('.').at(-1).toLowerCase()
      if (![...meta.formats, ...ImageSources.formats].includes(ext))
        throw Error('Choose a supported image. Use PNG, JPEG, TIFF, ND2, CZI or another listed format.')
      list.push({
        name: file.name,
        bytes: await LabUI.fileBytes(file),
        ...(ImageSources.matrix.includes(ext) ? { matrix: true } : {}),
      })
    }
    if (!ui.alive()) return
    const camera = list.filter((s) =>
      meta.camera?.formats?.includes(s.name.split('.').at(-1).toLowerCase()),
    )
    if (camera.length) {
      if (camera.length !== list.length)
        throw Error('Open the camera files together, then add other sources.')
      return developCamera(ui, meta, camera, (s) => replaceSources(s, { steps: [] }, append))
    }
    const raw = list.filter((s) => /\.(?:raw|dat|bin)$/i.test(s.name))
    if (raw.length) {
      if (raw.length !== list.length)
        throw Error('Open the raw arrays by themselves, then add other sources.')
      return ImageSources.raw(ui, raw, (list) => replaceSources(list, { steps: [] }, append))
    }
    if (list.length === 1 && /\.(?:ora|psd)$/i.test(list[0].name)) {
      const data = await request('layer_document', { file: list[0] }, ui.events.signal)
      if (!ui.alive()) return
      const choices = [
        ...(!append && data.recipe ? [['layers', 'Edit all layers']] : []),
        ['merged', 'Merged image'],
        ...data.layers.map((l, i) => [String(i), i + 1 + ' · ' + l.name]),
      ]
      return ui.overlay(
        'Open ' + data.format.toUpperCase(),
        help(data.width + ' × ' + data.height + ' px · ' + data.layers.length + ' layers') +
          f('importLayer', 'Open as', choices[0][0], 'select', { choices }) +
          help(
            'Editing all layers keeps the stored composite as the measurement source. Choose one layer to measure its own pixels. Values are 8-bit RGB.',
          ) +
          (data.notes || []).map((t) => help(t)).join('') +
          (!append && (changed || trial)
            ? help(
                'This will replace the open image recipe. The figure stays unchanged until you place the image.',
              )
            : ''),
        'Open',
        async (layer) => {
          const mode = layer.querySelector('select').value
          const next = ['layers', 'merged'].includes(mode) ? list : [{ ...list[0], part: Number(mode) }]
          await open(next, mode === 'layers' ? data.recipe : { steps: [] }, append)
        },
        'folder-open',
      )
    }
    if (!append && (changed || trial) && (recipe.steps.length || recipe.layers?.length))
      return ui.overlay(
        'Open new images?',
        help(
          'Opening new images replaces the current recipe in Image Lab. Your figure will stay unchanged until you place the image.',
        ),
        'Open',
        () => open(list),
      )
    await open(list, { steps: [] }, append)
  }
  function cleanRegions() {
    if (result?.regionCount > 500)
      throw Error('Export the measurements or reduce the number of regions before editing this list.')
    const configured = editing >= 0 || trial?.rois ? trial : recipe
    if (configured.rois) return clone(configured.rois)
    return (baseResult.regions || []).map((r, i) => ({ regionIndex: i, name: r.name }))
  }
  function addRegion(i = null) {
    if (!baseResult.region && i == null) throw Error('Draw or choose a selection first.')
    const selected = i == null ? baseResult.region : baseResult.regions[i]
    const img = stored()
    const c = i ?? baseResult.regionCount
    const bindings = [
      ['z', 'Slice'],
      ['t', 'Time'],
      ['c', 'Channel'],
    ].filter(([key]) => img.shape[key] > 1)
    const pinned = selected.axes ?? 'czt'
    ui.overlay(
      i == null ? 'Save region' : 'Edit region',
      f(
        'regionName',
        'Name',
        i == null ? 'Region ' + (c + 1) : selected.name || 'Region ' + (c + 1),
        'text',
        { maxlength: 100 },
      ) +
        both(
          f('roiGroup', 'Group · 0 for none', selected.group || 0, 'number', { min: 0, max: 255, step: 1 }),
          f('roiColor', 'Outline', selected.color || colorData[c % colorData.length], 'color'),
        ) +
        (bindings.length
          ? f('axes', 'Pin to', pinned.split(''), 'chips', { choices: bindings }) +
            help(
              'Uncheck an axis to see the region on every plane along that axis. In Fiji, a group can override the outline color.',
            )
          : help('A group can override the outline color in Fiji.')),
      'Save',
      async (layer) => {
        const get = (k) => layer.querySelector('[data-bind="' + k + '"]').value
        const title = get('regionName').trim()
        if (!title) throw Error('Name the region.')
        const group = Number(get('roiGroup'))
        if (!Number.isInteger(group) || group < 0 || group > 255) throw Error('Use a group from 0 to 255.')
        const axes = [...'czt']
          .filter((k) =>
            bindings.some(([a]) => k === a)
              ? layer.querySelector('[data-bind="axes"][value="' + k + '"]').checked
              : pinned.includes(k),
          )
          .join('')
        const changes = { name: title, group, color: get('roiColor'), axes }
        return adjust((s) => {
          s.rois = cleanRegions()
          if (i == null) {
            if (selected.type === 'mask' && !selected.rle)
              throw Error('This mask is too detailed to save. Export the pixels or simplify the selection.')
            const { t, z, c } = img.display
            const { outlines, ...geometry } = selected
            s.rois.push({ ...geometry, ...changes, position: { t, z, c } })
          } else Object.assign(s.rois[i], changes)
        }, 'region')
      },
    )
  }
  function shiftPlane(k, value) {
    const img = stored()
    const n = Math.max(0, Math.min(img.shape[k] - 1, value))
    if (n === img.display[k]) return
    return adjust((s) => {
      s.position = { ...(s.position || {}), [k]: n }
    })
  }
  function setChannel(s, updates) {
    const { c, mode } = stored().display
    const display = (s.display ||= {})
    const chan = (display.channels ||= [])
    while (chan.length <= c) chan.push({})
    if (updates.auto) for (const key of ['min', 'max']) delete chan[c][key]
    else if ('min' in updates || 'max' in updates) delete chan[c].auto
    if (updates.palette || updates.lut) {
      if (mode === 'grayscale') display.mode = 'single'
      if (updates.palette) delete chan[c].lut
      if (updates.lut) delete chan[c].palette
    }
    Object.assign(chan[c], updates)
  }
  function displayChange(updates) {
    return adjust((s) => setChannel(s, updates))
  }
  function undo(redo = false) {
    if (trial) return discard()
    const from = redo ? future : history,
      to = redo ? history : future
    if (!from.length) return
    const next = from.pop(),
      previous = capture()
    sources = next.sources
    return process(next.recipe, {
      memorize: false,
      reset: previous.sources !== next.sources,
      reveal: 'image',
    }).then((ok) => {
      if (ok) {
        to.push(previous)
        original = null
      } else {
        sources = previous.sources
        from.push(next)
        showState()
      }
      historyButtons()
    })
  }
  function toolsInput(e) {
    search = e.target.value.trim()
    if (search) q('[data-bind=category]').value = category = 'all'
    listLimit = 80
    commandList()
    q('#ilCommands').scrollTop = 0
  }
  ui.field = (bind, el, event) => {
    const [where, key] = bind.split('.')
    if (where === 'formulaColumn') return
    if (where === 'brush') {
      brush = +el.value
      el.nextElementSibling.textContent = brush + ' px'
      return
    }
    if (event === 'input') {
      if (where === 'window') {
        const number = q('[data-bind="channel.' + key + '"]')
        if (number) number.value = el.value
      }
      if (where === 'plane') el.nextElementSibling.textContent = el.value + ' / ' + el.max
      return
    }
    if (!baseResult && where !== 'category') return
    if ((el.type === 'number' && !el.value) || !el.validity.valid) {
      el.reportValidity()
      return
    }
    const value =
      el.type === 'checkbox' ? el.checked : ['range', 'number'].includes(el.type) ? +el.value : el.value
    if (where === 'keep') {
      keep = value
      return
    }
    if (where === 'category') {
      category = value
      q('#ilSearch').value = search = ''
      listLimit = 80
      commandList()
      q('#ilCommands').scrollTop = 0
      return
    }
    if (where === 'pixelExample' && value && trial) {
      const input = q('[data-bind="arg.formula"]')
      input.value = value
      trial.params.formula = value
      trialApplied = false
      if (autoPreview) preview()
      else message('Preview the formula before applying.')
      return
    }
    if (where === 'autoPreview') {
      autoPreview = value
      if (value) preview(40)
      return
    }
    if (where === 'arg') {
      if (!trial) return
      const p = command().params.find((p) => p.name === key)
      if (p.type === 'image') {
        if (!value) delete trial.params[key]
        else trial.params[key] = value === 'active' ? value : +value
      } else if (p.type === 'multichoice') {
        trial.params[key] = all('[data-bind="' + bind + '"]:checked').map((node) => node.value)
      } else trial.params[key] = value
      if (ImageTables.applies(trial.op) && el.tagName === 'SELECT' && ['action','table','row'].includes(key)) {
        if (key === 'row' && trial.params.action === 'Copy plot data') {
          trial.params.row = +value
          trial.params.table = baseResult.tables[+value - 1].name
        }
        ImageTables.normalize(trial, command(), baseResult, key === 'action' ? 'change' : 'table')
        trialApplied = false
        result = baseResult
        const source = ImageTables.index(trial, baseResult)
        if (source >= 0) {
          tableIndex = source
          view = 'table'
        }
        tablePage = 0
        views()
        rightPanel()
      }
      if (OverlayTools.applies(trial.op) && ['kind','action','pivot','indices'].includes(key)) {
        if (key === 'kind' || key === 'action') annotationActive = true
        OverlayTools.attach(trial,command(),baseResult,key)
        rightPanel()
      }
      if (RegionSeries.applies(trial.op) && ['action','planes','layout','pivot','indices'].includes(key)) {
        RegionSeries.normalize(trial, command())
        rightPanel()
      }
      trialApplied = false
      if (autoPreview) preview()
      else message('Preview to see the changed settings.')
      return
    }
    if (where === 'seed') {
      trial.seed = value
      trialApplied = false
      preview()
      return
    }
    if (where === 'scope') {
      trial.scope = value
      trialApplied = false
      preview()
      return
    }
    if (where === 'table') {
      tablePage = 0
      tableIndex = +value
      views()
      return
    }
    if (where === 'plot') {
      graphIndex = +value
      views()
      return
    }
    if (where === 'image')
      return adjust(
        (s) => {
          for (const k of [
            'display',
            'calibration',
            'position',
            'regionIndex',
            'cutout',
            'presentation',
            'tone',
          ])
            delete s[k]
          s.image = +value
          s.roi = null
        },
        'display',
        true,
      )
    if (where === 'channel' || where === 'window') return displayChange({ [key]: value })
    if (where === 'position' || where === 'plane')
      return shiftPlane(key, +value - (where === 'plane' ? 1 : 0))
    if (where === 'display')
      return adjust((s) => {
        s.display = { ...(s.display || {}), [key]: value }
      })
    if (where === 'cal')
      return adjust((s) => {
        s.calibration = { ...(s.calibration || {}), [key]: value }
      })
    if (where === 'overlays')
      return adjust((s) => {
        s.overlays = value
      })
    if (where === 'showNames') {
      showNames = value
      marks()
      return
    }
    if (where === 'showRegions') {
      showRegions = value
      marks()
      return
    }
    if (where === 'roi' && baseResult.region) return changeRegion({ ...baseResult.region, [key]: value })
    if (where === 'cutout')
      return adjust((s) => {
        if (value) s.cutout = value
        else delete s.cutout
      })
  }
  async function compare() {
    if (!showOriginal && !original) {
      const before = baseResult.sources[0]
      message('Reading original…', false, true)
      const position = Object.fromEntries(
        ['c', 't', 'z'].map((k) => [k, Math.min(before.shape[k] - 1, stored().display[k])]),
      )
      original = await request(
        'image',
        { sources: [sources[0]], recipe: { position }, maxSide: 1600 },
        ui.events.signal,
      )
    }
    showOriginal = !showOriginal
    if (!showOriginal) original = null
    view = 'image'
    message(showOriginal ? 'Original input · Select Back to preview to continue editing.' : summary(result))
    views()
  }
  function imagePosition(e) {
    const bb = frame.getBoundingClientRect()
    const im = active()
    return [
      Math.max(0, Math.min(im.shape.x, (e.clientX - bb.left) / scale)),
      Math.max(0, Math.min(im.shape.y, (e.clientY - bb.top) / scale)),
    ].map((x) => +x.toFixed(3))
  }
  async function probe(x, y) {
    const current = index
    const out = await runtimeImage(trialApplied ? draft() : editing >= 0 ? inputOnly() : recipe, {
      probe: [[x, y]],
      returnPreview: false,
      includeRegions: false,
    })
    if (!ui.alive() || current !== index) return
    readout = '(' + x + ', ' + y + ') · ' + out.pixels[0].slice(2).map(compact).join(', ')
    q('#ilPixel').textContent = readout
    message('Raw intensity at ' + readout)
  }
  function commitSelection(r) {
    clearDrawing()
    return adjust(
      (s) => {
        delete s.regionIndex
        s.roi = r
        if (!r || ['line', 'polyline', 'point'].includes(r.type)) delete s.cutout
      },
      trial ? 'adjust' : 'region',
    )
  }
  function finishPoints() {
    const coords = points.filter((p, i, all) => !i || p.join() !== all[i - 1].join())
    if (coords.length < (tool === 'polygon' ? 3 : 2))
      return message('Add more vertices to the selection.', true)
    return commitSelection({ type: tool, points: coords })
  }
  viewport.onwheel = (e) => {
    if (!result) return
    e.preventDefault()
    magnify(Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * 0.0026), e)
  }
  viewport.onpointerdown = (e) => {
    if (!result || e.button > 1 || e.target.closest('button,input,output,#ilHint')) return
    viewport.focus({ preventScroll: true })
    const annotate = annotationActive && side === 'adjust' && OverlayTools.dragMode(trial)
    if ((!annotate && tool === 'hand') || e.button === 1 || e.altKey || showOriginal) {
      viewport.setPointerCapture(e.pointerId)
      stroke = { type: 'hand', x: e.clientX, y: e.clientY, dx, dy }
      return
    }
    const bb = frame.getBoundingClientRect()
    if (e.clientX < bb.left || e.clientY < bb.top || e.clientX > bb.right || e.clientY > bb.bottom) return
    if (trialApplied && JSON.stringify(active().shape) !== JSON.stringify(stored().shape))
      return message('Apply the geometry change before making another selection.')
    const [x, y] = imagePosition(e)
    if (annotate) {
      if (busy) return message('Wait for the preview before drawing.', false, true)
      clearTimeout(timer)
      clearDrawing()
      viewport.setPointerCapture(e.pointerId)
      stroke = OverlayTools.gesture(trial,x,y,e.shiftKey)
      return
    }
    if (tool === 'move') return startMove(e, x, y)
    if (tool === 'inspect') {
      ui.event(
        probe,
        Math.min(active().shape.x - 1, Math.floor(x)),
        Math.min(active().shape.y - 1, Math.floor(y)),
      )
      return
    }
    if (tool === 'point') {
      const prev = e.shiftKey && baseResult.region?.type === 'point' ? baseResult.region.points : []
      ui.event(commitSelection, { type: 'point', points: [...prev, [x, y]] })
      return
    }
    if (['polygon', 'polyline'].includes(tool)) {
      if (e.detail >= 2) return
      points.push([x, y])
      marks()
      return
    }
    viewport.setPointerCapture(e.pointerId)
    stroke = { type: tool, x, y, points: [[x, y]] }
  }
  viewport.ondblclick = (e) => {
    if (annotationActive && side === 'adjust' && OverlayTools.dragMode(trial)) return
    if (['polygon', 'polyline'].includes(tool)) {
      e.preventDefault()
      ui.event(finishPoints)
    } else if (tool === 'hand') center()
  }
  viewport.onpointermove = (e) => {
    if (!result) return
    if (stroke?.type === 'hand') {
      dx = stroke.dx + e.clientX - stroke.x
      dy = stroke.dy + e.clientY - stroke.y
      bounds()
      return
    }
    let [x, y] = imagePosition(e)
    if (points.length) {
      hover = [x, y]
      marks()
      return
    }
    if (!stroke) {
      if (!readout) q('#ilPixel').textContent = Math.floor(x) + ', ' + Math.floor(y) + ' px'
      return
    }
    if (stroke.type === 'annotation') {
      drawing = OverlayTools.drag(stroke,x,y,e.shiftKey,scale)
      marks()
      return
    }
    const { x: x0, y: y0, type } = stroke
    if (type === 'move') {
      drawing = RegionEdit.drag(stroke, x, y, active().shape, e.shiftKey)
      marks()
      return
    }
    if (e.shiftKey && ['oval', 'rect'].includes(type)) {
      const d = Math.min(Math.abs(x - x0), Math.abs(y - y0))
      x = x0 + Math.sign(x - x0) * d
      y = y0 + Math.sign(y - y0) * d
    }
    if (type === 'rect' || type === 'oval') {
      const [x1, y1, x2, y2] = [x0, y0, x, y].map(Math.round)
      drawing = {
        type,
        x: Math.min(x1, x2),
        y: Math.min(y1, y2),
        w: Math.abs(x1 - x2),
        h: Math.abs(y1 - y2),
      }
    } else if (type === 'line') drawing = { type, x1: x0, y1: y0, x2: x, y2: y, width: 1 }
    else {
      const [u, v] = stroke.points.at(-1)
      if (Math.hypot(u - x, v - y) * scale > 1.3 && stroke.points.length < 4500) stroke.points.push([x, y])
      drawing = { type: type === 'freehand' ? 'freehand' : 'stroke', points: stroke.points }
    }
    marks()
  }
  viewport.onpointercancel = () => {
    clearDrawing()
    marks()
  }
  viewport.onpointerup = (e) => {
    if (!stroke) return
    const prev = stroke
    stroke = null
    if (viewport.hasPointerCapture(e.pointerId)) viewport.releasePointerCapture(e.pointerId)
    if (prev.type === 'hand') return
    if (prev.type === 'annotation') {
      clearDrawing()
      marks()
      if (side !== 'adjust' || prev.kind !== OverlayTools.dragMode(trial)) return
      try {
        const changed = OverlayTools.finish(prev,...imagePosition(e),e.shiftKey,scale)
        if (!changed) return message('Drag across the image to draw an annotation.')
        Object.assign(trial.params,changed)
        trialApplied = false
        rightPanel()
        ui.event(preview,0)
      } catch (error) {
        message(error.message,true)
      }
      return
    }
    if (prev.type === 'move') {
      if (drawing && JSON.stringify(drawing) !== JSON.stringify(prev.region))
        ui.event(changeRegion, drawing)
      else {
        clearDrawing()
        marks()
      }
      return
    }
    if (['paint', 'erase'].includes(prev.type)) {
      clearDrawing()
      const op = {
        op: 'edit.paint_stroke',
        params: {
          points: JSON.stringify(prev.points),
          width: brush,
          erase: prev.type === 'erase',
          all_channels: !!stored()?.rgb,
        },
      }
      if (trial?.op === op.op) {
        trial.params = { ...trial.params, ...op.params }
        ui.event(preview, 0)
      } else {
        if (trial) discard()
        trial = op
        ui.event(apply)
      }
      return
    }
    if (
      !drawing ||
      (drawing.type === 'freehand' && drawing.points.length < 3) ||
      drawing.w === 0 ||
      drawing.h === 0
    ) {
      clearDrawing()
      marks()
      return
    }
    ui.event(commitSelection, drawing)
  }
  const observer = new ResizeObserver(() => {
    if (ui.alive() && view === 'image') bounds()
  })
  observer.observe(viewport)
  ui.events.signal.addEventListener('abort', () => {
    observer.disconnect()
    index++
    clearTimeout(timer)
    requesting?.abort()
  })

  function annotationLayerButton() {
    if (
      !result?.overlayItems?.some((v) => v.onPlane && v.canSeparate) ||
      recipe.overlays === false ||
      recipe.presentation ||
      recipe.cutout
    )
      return ''
    return b(
      'separateArt',
      'layers',
      'Place as layers…',
      'Keep captions and shapes editable on the figure',
      'border',
    )
  }
  async function figureImage(next, asCopy, asStack = false, split = null) {
    if (!ready() || !result || busy || trial)
      throw Error('Apply or cancel the current tool before placing the image.')
    busy = true
    historyButtons()
    message('Rendering the full-resolution image…', false, true)
    const expected = index,
      source = sources
    try {
      let placedRecipe = asStack ? { ...recipe } : recipe
      if (asStack) delete placedRecipe.presentation
      const data = await runtimeImage(placedRecipe, {
        ...(split ? { separateAnnotations: split.indices } : {}),
        export: 'png',
        thresholdPreview: false,
        includeRegions: false,
      })
      if (!ready() || index !== expected || sources !== source)
        throw Error('The image changed. Check the preview and try again.')
      if (split) placedRecipe = AnnotationLayers.recipe(placedRecipe, data.annotationLayers)
      const object = LabUI.placeImage(next, data, {
        sources,
        recipe: placedRecipe,
        target: asCopy ? null : target,
        keep,
        iconName: name(),
      })
      if (!asCopy && !asStack)
        await FigureMovie.refresh(target, object.imageLab, (payload) =>
          request('image', payload, ui.events.signal),
        )
      if (!ready() || index !== expected || sources !== source)
        throw Error('The image changed. Check the preview and try again.')
      if (target && !asCopy && linkedResults.length) {
        message('Refreshing linked measurements and graphs…', false, true)
        const refreshed = await Worksheets.imageUpdate(
          next,
          target.id,
          data,
          (payload) => request('analyze', payload, ui.events.signal),
          { detach: !keep || !retainLinks },
        )
        if (!ready() || index !== expected || sources !== source)
          throw Error('The image changed. Check the preview and try again.')
        Object.assign(next, refreshed.doc)
      }
      if (split) {
        const art = AnnotationLayers.apply(next, object.id, data.annotationLayers, split)
        return [object.id, ...art.ids]
      }
      return object.id
    } finally {
      if (ui.alive()) {
        busy = false
        historyButtons()
      }
    }
  }
  async function commit(asCopy = false) {
    const next = { ...doc }
    const inserted = await figureImage(next, asCopy)
    LabUI.accept(next, [inserted])
  }
  function placeAnnotations() {
    if (busy || !result || trial || showOriginal)
      throw Error('Apply the current tool and return to the processed view first.')
    placeAnnotationLayers(
      ui,
      result,
      target,
      keep,
      async (asCopy, split, open) => {
        const next = { ...doc }
        const selected = await figureImage(next, asCopy, false, split)
        if (!open() || !ready()) return
        LabUI.accept(next, selected)
      },
      annotationOptions,
    )
    annotationOptions = undefined
  }
  function imageRecorderPanel(initial) {
    if (!baseResult || busy || trial || showOriginal)
      throw Error('Apply tools and return to the processed view first.')
    imageRecorder(ui, {
      meta,
      sources,
      recipe,
      batch,
      imageAt: (append) => ({
        ...(append ? stored() : baseResult.sources[0]),
        ...((append || !recipe.steps.length && !recipe.rois?.length) ? {
          thumbnail: baseResult.preview,
          region: append ? baseResult.region : null,
          regions: baseResult.regions,
          regionCount: baseResult.regionCount,
        } : {})
      }),
      name: name(),
      initial,
      apply: async (plan, append) => {
        const { steps, layers, hideBase, tone, overlays, cutout, presentation, ...state } = recipe
        const next = { ...clone(plan) }
        if (append) {
          const first = next.steps[0] || next
          const inherited = clone(state)
          if ('roi' in first) delete inherited.regionIndex
          if ('regionIndex' in first) delete inherited.roi
          for (const k of ['calibration', 'position'])
            if (inherited[k] && first[k]) first[k] = { ...inherited[k], ...first[k] }
          if (inherited.display && first.display) {
            const before = inherited.display.channels || []
            const edits = first.display.channels || []
            const display = { ...inherited.display, ...first.display }
            if (before.length || edits.length)
              display.channels = Array.from({ length: Math.max(before.length, edits.length) }, (_, i) => {
                const c = { ...before[i], ...edits[i] }
                if (edits[i]?.auto) {
                  delete c.min
                  delete c.max
                } else if (edits[i]?.min != null || edits[i]?.max != null) delete c.auto
                return c
              })
            first.display = display
          }
          const target = { ...inherited, ...first }
          if (first === next) Object.assign(next, target)
          else next.steps[0] = target
          next.steps = [...steps, ...next.steps]
        }
        // Display-only edits travel independently of processing steps.
        for (const [k, v] of Object.entries({ layers, hideBase, tone, overlays, presentation, cutout }))
          if (v != null) next[k] = v
        const checked = ScienceData.imageLab({ recipe: next, sources })
        const ok = await process(checked.recipe, { reveal: 'image' })
        if (ok) {
          left = 'history'
          drawHistory()
        }
        return ok
      },
    })
  }
  function batch(adaptive) {
    if (!baseResult || busy || trial || showOriginal)
      throw Error('Apply tools and return to the processed view first.')
    batchDialog(ui, {
      adaptive,
      recipe,
      sources,
      meta,
      canPlace: true,
      needsPlacement: dirty(),
      send: async (data, place) => {
        if (!ready()) throw Error('Reopen Image Lab to work with the current figure.')
        const next = { ...doc }
        const sheets = data.tables.map((t) =>
          Worksheets.asSheet(t, t.name, id(), {
            origin: 'Image Lab batch · ' + data.completed + ' inputs',
            example: data.example,
          }),
        )
        const selected = place ? [await figureImage(next, false)] : []
        if (!ready() || !q('.il-batch')) return
        next.sheets = [...(next.sheets || []), ...sheets]
        LabUI.accept(next, selected)
        await openDataLab({ view: 'data', sheetId: sheets[0].id, method: 'describe' })
      },
    })
  }
  function sendResults(graph = false) {
    if (trial) throw Error('Apply the current tool to use its results.')
    const entry = graph ? result.plots[graphIndex] : result.tables[tableIndex]
    if (!entry) throw Error('Select a result.')
    const title = graph ? 'Place profile or graph' : 'Open in Data & graphs'
    ui.overlay(
      title,
      help(
        graph
          ? 'Place the current result as an editable graph.'
          : 'Send all rows to a new worksheet. The image and table are saved together when you choose both.',
      ) +
        f(
          'saveImage',
          target ? 'Update image in the figure too' : 'Place image in the figure too',
          true,
          'check',
        ) +
        (keep
          ? f(
              'liveResult',
              'Update this ' + (graph ? 'graph' : 'worksheet') + ' when the image changes',
              true,
              'check',
            ) +
            help(
              'Live updates require an image placed with its source. Otherwise the result is a snapshot.',
            )
          : help('A snapshot keeps these values when the image changes.')),
      'Continue',
      async (layer) => {
        const next = { ...doc }
        const selected = []
        if (layer.querySelector('[data-bind=saveImage]').checked)
          selected.push(await figureImage(next, false))
        const live = selected.length && keep && layer.querySelector('[data-bind=liveResult]')?.checked
        const binding = live
          ? {
              imageResult: Worksheets.imageLink(
                selected[0],
                result,
                graph ? graphIndex : tableIndex,
                graph,
              ),
            }
          : {}
        if (graph) {
          const chart = ScienceData.chart({ plot: entry, ...binding })
          const obj = item('chart', ...LabUI.fitItem(...ScienceData.sizes(chart)), { chart })
          next.things = [...next.things, obj]
          selected.push(obj.id)
        } else {
          const sheet = Worksheets.asSheet(entry, entry.name, id(), {
            ...binding,
            origin: 'Image Lab · ' + name(),
            example: sources.some((s) => s.sample),
          })
          next.sheets = [...(next.sheets || []), sheet]
          LabUI.accept(next, selected)
          await openDataLab({
            view: 'data',
            sheetId: sheet.id,
            method: 'describe',
            pairImage: !target && selected[0],
          })
          return
        }
        LabUI.accept(
          !target && selected.length === 2 ? ScienceData.pairedPanels(next, ...selected) : next,
          selected,
        )
      },
      'arrow-right',
    )
  }
  function saveRecipe() {
    const body = { format: 'cellfolio.image.v1', engine: result.engine, recipe }
    download(JSON.stringify(body, null, 2), 'application/json', 'cfrecipe', name())
  }
  function regionFormats() {
    const choices = []
    if (result.region || result.regionCount === 1) choices.push(['roi', 'ImageJ ROI · selection'])
    if (result.regionCount || result.region)
      choices.push(['rois', 'Fiji ROI Manager · ZIP'], ['regions', 'Cellfolio regions · JSON'])
    return choices
  }
  function saveRegions() {
    const choices = regionFormats()
    if (!choices.length) throw Error('Save or select a region first.')
    if (trial) throw Error('Apply or cancel the current tool before exporting.')
    ui.overlay(
      'Export regions',
      f('exportFormat', 'File type', result.regionCount ? 'rois' : 'roi', 'select', { choices }) +
        help(
          'An ROI file saves the current selection. ZIP and JSON export all saved regions, including masks with holes and separate pieces.',
        ) +
        help(
          'PSD and OpenRaster save visible layers from the current plane. PSD supports pixel masks. OpenRaster applies them to transparency. Effects become pixels. Layers can reveal covered content. For a flattened copy choose PNG.',
        ) +
        DesktopExchange.option(false),
      'Export',
      (layer) => saveFile(layer.querySelector('select').value),
      'download',
    )
  }
  async function saveFile(format) {
    if (trial) throw Error('Apply the current tool before exporting.')
    if (format === 'recipe') return saveRecipe()
    if (format === 'csv') return csv(result.tables[tableIndex])
    message('Preparing ' + format.toUpperCase() + '…', false, true)
    const data = await runtimeImage(recipe, {
      export: format,
      returnPreview: format === 'png',
      includeRegions: false,
      thresholdPreview: false,
    })
    if (!ready()) return
    if (format === 'png') binary(data.preview.split(',')[1], 'image/png', 'png', name())
    else
      binary(
        data.file.bytes,
        data.file.type,
        data.file.ext || 'ome.tif',
        (format.startsWith('zarr')?name().replace(/ · range$/,' range'):name()) +
          (data.file.basename
            ? ' ' + data.file.basename
            : data.file.ext && format !== 'imagej'
              ? ' regions'
              : ''),
      )
    message(
      ['psd', 'ora'].includes(format)
        ? data.exportLayers.length +
            ' layers exported.' +
            (data.notes.some((v) => v.includes('Earlier stages'))
              ? ' Earlier stages are hidden for transparency.'
              : '')
        : format.startsWith('zarr')
          ? 'OME-Zarr prepared with processed pixels and channel settings. Keep the project for layers and regions.'
        : format === 'mrc' || format === 'mrc_stack'
          ? data.notes.filter((v) => v.startsWith('Saved channel') || v.includes('angstroms')).join(' ')
          : 'Export prepared.',
    )
  }
  function downloads() {
    if (trial) throw Error('Apply or cancel the current tool before exporting.')
    ui.overlay(
      'Export image',
      f('exportFormat', 'File type', 'png', 'select', {
        choices: [
          [
            'png',
            recipe.presentation?.view === '3d'
              ? 'PNG · 3D view'
              : recipe.presentation
                ? 'PNG · panel grid'
                : 'PNG · current view',
          ],
          ...(recipe.presentation?.mode === 'surface'
            ? [
                ['stl', '3D surface · STL'],
                ['obj', '3D surface · OBJ'],
                ['ply', '3D surface · PLY'],
              ]
            : []),
          ['psd', 'PSD · editable layers for Affinity or Photoshop'],
          ['ora', 'OpenRaster · editable layers'],
          ['tiff', 'OME-TIFF · complete image'],
          ['zarr', 'OME-Zarr 0.5 · complete image (ZIP)'],
          ['zarr_pyramid', 'OME-Zarr 0.5 · image and smaller previews (ZIP)'],
          ['zarr2', 'OME-Zarr 0.4 · complete image (ZIP)'],
          ['mrc', 'MRC map · current channel and time'],
          ...(active(result).shape.t > 1 && active(result).shape.z > 1
            ? [['mrc_stack', 'MRC volumes · current channel, all frames']]
            : []),
          ...([1, 3].includes(active(result).shape.c)
            ? [
                ['exr', 'OpenEXR · 32-bit linear light'],
                ['hdr', 'Radiance HDR · RGBE'],
              ]
            : []),
          ['imagej', 'Fiji / ImageJ TIFF · stack and regions'],
          ['lut', 'Color map · ImageJ LUT for current channel'],
          ['raw', 'Raw pixels and settings · ZIP'],
          ['matrix', 'Pixel values · current plane as TSV'],
          ...regionFormats(),
          ...ImageAlignment.exports(recipe),
          ...ImageTracks.menu(recipe),
          ...ImageLearning.menu(result),
          ...ImageMarks.menu(result),
          ['recipe', 'Recipe · processing steps'],
          ...(result.tables.length ? [['csv', 'CSV · selected result table']] : []),
        ],
      }) +
        help(
          'OME-Zarr keeps the processed samples. Smaller previews average adjacent pixels. PNG includes your display settings and artwork overlays. OpenEXR and Radiance save the current linear plane before display edits. Radiance reduces color precision. MRC saves the processed channel on a new XYZ grid at zero origin, with distances in Å when calibrated. Both TIFF formats keep the processed stack and calibration. ImageJ TIFF also includes region overlays. Recipes do not include source files.',
        ) +
        help(
          'PSD and OpenRaster save visible layers from the current plane. PSD supports pixel masks. OpenRaster applies them to transparency. Effects become pixels. Layers can reveal covered content. For a flattened copy choose PNG.',
        ) +
        DesktopExchange.option(false),
      'Export',
      (layer) => saveFile(layer.querySelector('select').value),
      'download',
    )
  }
  // A demonstration is never written back to a selected image or its results.
  function separateExample() {
    if (target) {
      target = null
      linkedResults.length = 0
      q('[data-cmd="copy"]')?.remove()
      q('[data-cmd="linkedResults"]')?.remove()
    }
    changed = false
    keep = true
    if (q('[data-bind="keep"]')) q('[data-bind="keep"]').checked = true
  }
  async function loadToolExample(id, from) {
    const row = await request('image_example', { id })
    if (!ready() || (from && !from.isConnected)) return
    const sample = ScienceData.imageLab(row)
    if (!sample.sources.every((s) => s.sample && !s.bytes))
      throw Error('This example needs a simulated source.')
    if (!(await open(sample.sources, sample.recipe)))
      throw Error(lastMessage || 'Could not open this example.')
    if (!ready()) return
    separateExample()
    const adjustment = sample.recipe.layers?.[0]
    left = adjustment ? 'tools' : 'history'
    view = 'image'
    drawHistory()
    views()
    if (adjustment) {
      message('Simulated image · Change the adjustment, then add a separate image to the figure.')
      effect = null
      if (from) ui.dismiss()
      await ui.event(ui.action, 'imageLayers')
    } else {
      const current = q('#ilHistory .il-step:last-child')
      current?.scrollIntoView({ block: 'nearest' })
      message('Simulated image · Choose Edit on the last step to change its settings.')
    }
    return true
  }
  async function pickExample() {
    const rows = [
      ...Object.entries(meta.examples).map(([id, name]) => ({ id, name, group: 'Images' })),
      ...meta.commands
        .filter((v) => !v.unavailable)
        .map((v) => ({
          id: 'image:' + v.id,
          name: cleanTitle(v.name),
          section: v.category,
          tags: v.keywords,
          group: 'Tools',
        })),
      ...meta.layers.effects.map((v) => ({
        id: 'effect:' + v.id,
        name: v.name,
        section: v.section,
        group: 'Layer effects',
      })),
    ]
    ui.overlay(
      'Open example',
      '<label class="lab-search"><input type="search" autocomplete="off" id="ilExampleQuery" placeholder="Search images, tools and layer effects" aria-label="Search examples"></label>' +
        '<label class="lab-field">Simulated data<select size="8" id="ilExampleList"></select></label>' +
        '<p class="lab-help" id="ilExampleNote" aria-live="polite"></p>' +
        help(
          (changed || trial ? 'Opening an example replaces unsaved changes in Image Lab. ' : '') +
            'Your figure stays unchanged until you add the result.',
        ),
      'Open',
      async (layer) => {
        const input = layer.querySelector('#ilExampleList')
        const sample = input.value
        if (!sample) return false
        if (sample.includes(':')) return loadToolExample(sample, input)
        const ok = await open(
          [{ sample }],
          sample === 'stack'
            ? { steps: [], position: { z: 4 } }
            : sample === 'motion'
              ? { steps: [], roi: LineScan.demo() }
              : { steps: [] },
        )
        if (!ok || !ready()) return false
        separateExample()
        view = 'image'
        views()
      },
      'flask-conical',
    )
    const lookup = q('#ilExampleQuery'),
      picker = q('#ilExampleList'),
      note = q('#ilExampleNote')
    const submit = picker.form.querySelector('[type=submit]')
    const describe = () => {
      const sel = rows.find((v) => v.id === picker.value)
      submit.disabled = !sel
      note.textContent = !sel
        ? 'No matches. Try a shorter search.'
        : sel.group === 'Images'
          ? 'Start with a simulated image and an empty recipe.'
          : sel.group === 'Tools'
            ? 'Open the result and all its editable steps as a separate sample.'
            : 'Open a separate sample with the adjustment ready to edit in Layers.'
    }
    const normalize = (s) =>
      String(s || '')
        .toLowerCase()
        .replace(/[\W_]+/g, ' ')
        .trim()
    const active = sources[0]?.sample || 'spots'
    const groupRank = { Images: 0, Tools: 1, 'Layer effects': 2 }
    function fill() {
      const text = normalize(lookup.value),
        words = text.split(' ')
      const rank = (v) =>
        normalize(v.name) === text
          ? 0
          : normalize(v.name).startsWith(text)
            ? 1
            : normalize(v.name).includes(text)
              ? 2
              : 3
      const matches = rows.filter((v) => {
        const label = normalize([v.name, v.id, v.section, v.tags].join(' '))
        return words.every((w) => label.includes(w))
      })
      const parts = new Map()
      for (const row of matches.sort((a, b) =>
        text
          ? rank(a) - rank(b) || a.name.localeCompare(b.name)
          : groupRank[a.group] - groupRank[b.group] ||
            (a.group === 'Images' ? 0 : a.name.localeCompare(b.name)),
      )) {
        let group = parts.get(row.group)
        if (!group) {
          group = document.createElement('optgroup')
          group.label = row.group
          parts.set(row.group, group)
        }
        group.append(new Option(row.name, row.id))
      }
      picker.replaceChildren(...parts.values())
      picker.value = text ? matches[0]?.id || '' : active
      if (!picker.value && picker.options.length) picker.selectedIndex = 0
      describe()
    }
    picker.onchange = describe
    lookup.onkeydown = (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        picker.focus()
      }
    }
    lookup.oninput = fill
    fill()
    lookup.focus()
  }
  function pickFile(append = false) {
    adding = append
    q('#ilFile').click()
  }
  function readPlan(regions) {
    const file = q('#ilRecipeFile')
    file.accept = regions ? '.roi,.zip,.json' : '.json,.cfrecipe,.ijm,.txt'
    file.onchange = async (e) => {
      const upload = e.target.files[0]
      file.value = ''
      if (!upload) return
      try {
        if (upload.size > (regions ? 4_100_000 : 20 * 1024 ** 2))
          throw Error('Choose a smaller recipe or set of regions.')
        if (regions) {
          const data = /\.(zip|roi)$/i.test(upload.name)
            ? await request(
                'read_regions',
                { name: upload.name, bytes: await LabUI.fileBytes(upload), shape: stored().shape },
                ui.events.signal,
              )
            : JSON.parse(await upload.text())
          if (
            !Array.isArray(data.regions) ||
            !data.regions.length ||
            (!/\.(zip|roi)$/i.test(upload.name) && data.format !== 'cellfolio.regions.v1')
          )
            throw Error('Choose a Fiji ROI, ROI Manager ZIP or Cellfolio region set.')
          const count = data.regions.length
          ui.overlay(
            'Import ' + count + ' region' + (count === 1 ? '' : 's') + '?',
            help(upload.name) +
              (result.regionCount
                ? f('roiMerge', 'Existing regions', 'append', 'select', {
                    choices: [
                      ['append', 'Keep and add to the list'],
                      ['replace', 'Replace saved regions'],
                    ],
                  })
                : '') +
              (data.notes || []).map(help).join('') +
              help(
                'Coordinates are in image pixels. Check the outlines and plane assignments before measuring.',
              ),
            'Import',
            async (layer) => {
              const keep = layer.querySelector('select')?.value === 'append'
              const ok = await adjust((s) => {
                const next = keep ? cleanRegions() : []
                if (next.length + count > 1000) throw Error('Save up to 1,000 regions in a set.')
                delete s.regionIndex
                s.roi = null
                s.rois = next.concat(data.regions)
              }, 'region')
              if (!ok) throw Error(lastMessage || 'Check image and region dimensions.')
              showRegions = true
              marks()
              rightPanel()
              message('Imported ' + count + ' region' + (count === 1 ? '' : 's') + '.')
            },
            'folder-open',
          )
          return
        }
        if (/\.(ijm|txt)$/i.test(upload.name)) {
          if (upload.size > 65536) throw Error('Choose a recording up to 64 KiB.')
          return imageRecorderPanel(await upload.text())
        }
        const data = JSON.parse(await upload.text())
        if (data.format !== 'cellfolio.image.v1') throw Error('Choose a Cellfolio recipe.')
        const checked = ScienceData.imageLab({ recipe: data.recipe, sources })
        if (!checked.recipe.steps.every((s) => commands.has(s.op)))
          throw Error('The recipe uses an unavailable operation.')
        ui.overlay(
          'Load recipe?',
          help(
            'Apply ' + checked.recipe.steps.length + ' steps to these sources. You can undo this change.',
          ),
          'Apply',
          async () => {
            await process(checked.recipe, { reveal: 'image' })
            left = 'history'
            drawHistory()
          },
        )
      } catch (error) {
        ui.check(error)
      }
    }
    file.click()
  }
  function selectTool(next) {
    if (!baseResult) return
    if (trial && trial.op !== 'edit.paint_stroke' && ['paint', 'erase'].includes(next)) discard()
    if (editing >= 0 && trialApplied && !['inspect', 'hand'].includes(next)) {
      trialApplied = false
      result = baseResult
      lastResponseKey = null
      showState(true)
    }
    showOriginal = false
    annotationActive = false
    tool = next
    if (next === 'move' && !trial) {
      side = 'region'
      rightPanel()
    }
    view = 'image'
    clearDrawing()
    views()
    viewport.focus({ preventScroll: true })
  }
  ui.keys = (e) => {
    if (
      shelf.keys(e, () => {
        left = 'tools'
        leftTabs()
      })
    )
      return
    if (e.target.matches('button') && (e.key === 'Enter' || e.key === ' ')) return
    if (e.target.matches('input,textarea,select')) return
    if (e.key === 'Escape' && (stroke || points.length || trial || showOriginal)) {
      e.preventDefault()
      if (stroke || points.length) {
        clearDrawing()
        marks()
      } else if (showOriginal) ui.event(compare)
      else discard()
      return
    }
    if (!result) return
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      ui.event(undo, e.shiftKey)
      return
    }
    if (e.ctrlKey || e.metaKey) return
    if (e.key.startsWith('Arrow') && tool === 'move' && baseResult.region && e.target === viewport) {
      e.preventDefault()
      const step = e.shiftKey ? 10 : 1
      const dir = {
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
      }[e.key]
      if (dir && !busy) ui.event(changeRegion, RegionEdit.shift(baseResult.region, ...dir, stored().shape))
      return
    }
    if (e.key === 'Enter' && points.length) {
      e.preventDefault()
      ui.event(finishPoints)
      return
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      ui.event(commitSelection, null)
      return
    }
    if (e.key === '+' || e.key === '=') magnify(1.25)
    if (e.key === '-') magnify(0.8)
    if (e.key === '0') center()
    const direct = {
      v: 'inspect',
      a: 'move',
      h: 'hand',
      r: 'rect',
      o: 'oval',
      l: 'line',
      p: 'polygon',
      b: 'paint',
      e: 'erase',
    }[e.key.toLowerCase()]
    if (direct) selectTool(direct)
    if (e.key.toLowerCase() === 'm') choose('analyze.measure')
  }
  ui.action = async (cmd) => {
    const [action, arg] = cmd.split(':')
    if (!meta) return
    if (action === 'newImage') return ImageSources.blank(ui, replaceSources)
    if (action === 'camera') {
      const i = baseResult?.sources?.findIndex((src) => src.camera)
      if (i >= 0) return editCamera(i)
      return ui.overlay(
        'Develop camera RAW',
        help(
          'Open a camera file to adjust light, color and detail before processing. You can also try a synthetic Bayer chart.',
        ) +
          b('cameraFile', 'folder-open', 'Choose camera files', '', 'border') +
          help(
            'Supported extensions include ' +
              meta.camera.formats.map((k) => k.toUpperCase()).join(', ') +
              '. Camera support depends on LibRaw.',
          ),
        'Try example',
        () => developCamera(ui, meta, [{ sample: 'camera' }], (s) => replaceSources(s)),
        'aperture',
      )
    }
    if (action === 'cameraFile') {
      ui.dismiss()
      return pickFile(false)
    }
    if (action === 'sourceOptions') {
      const i = +arg
      if (baseResult.sources[i]?.camera) return editCamera(i)
      if (baseResult.sources[i]?.window) return StackWindow.review(ui, baseResult.sources[i])
      return ImageSources.series(ui, baseResult.sources[i], sources[i], (s) =>
        replaceSources(
          sources.map((v, k) => (k === i ? s : v)),
          clone(recipe),
        ),
      )
    }
    if (action === 'openStore') return q('#ilStore').click()
    if (action === 'openRange') return q('#ilRangeFile').click()
    if (action === 'file' || action === 'append') return pickFile(action === 'append')
    if (action === 'examples') return pickExample()
    if (action === 'leftView') {
      left = arg
      drawHistory()
      return
    }
    if (action === 'star') return shelf.flip(arg, commandList)
    if (action === 'more') {
      listLimit += 100
      commandList()
      return
    }
    if (!baseResult) return
    if (action === 'tool') return selectTool(arg)
    if (action === 'clear') return commitSelection(null)
    if (action === 'fit') return center()
    if (action === 'zoomIn' || action === 'zoomOut') return magnify(action === 'zoomIn' ? 1.25 : 0.8)
    if (action === 'original') return compare()
    if (action === 'view') {
      view = arg
      views()
      return
    }
    if (action === 'side') {
      if (editing >= 0 && trialApplied && arg !== 'adjust') return loadStepInput(trial, arg)
      side = arg
      rightPanel()
      return
    }
    if (action === 'annotationDraw' && OverlayTools.dragMode(trial)) {
      annotationActive = true
      showOriginal = false
      clearDrawing()
      views()
      return
    }
    if (action === 'op') return choose(arg)
    if (action === 'params') {
      trial.params = defaultArgs(command())
      if (OverlayTools.applies(trial.op)) {
        annotationActive = true
        OverlayTools.attach(trial,command(),baseResult,'start')
      }
      rightPanel()
      preview()
      return
    }
    if (action === 'preview') return preview(0)
    if (action === 'apply') return apply()
    if (action === 'discard') return discard()
    if (action === 'undo' || action === 'redo') return undo(action === 'redo')
    if(action==='separateArt'||action==='placeAnnotations')return placeAnnotations()
    if (action === 'accept' || action === 'copy') return commit(action === 'copy')
    if (action === 'imageRecorder') return imageRecorderPanel()
    if (action === 'recipeSave') return saveRecipe()
    if (action === 'roiSave') return saveRegions()
    if (action === 'recipeOpen' || action === 'roiOpen') return readPlan(action === 'roiOpen')
    if (action === 'linkedResults')
      return ui.overlay(
        'Linked results',
        help('Updating this image recalculates the following results and graphs that depend on them.') +
          '<ul>' +
          linkedResults.map((v) => '<li>' + esc(v) + '</li>').join('') +
          '</ul>' +
          f('retainLinks', 'Keep results linked', retainLinks, 'check') +
          help(
            'Turning off links or Keep source saves the last successful values as independent snapshots when you update the image.',
          ),
        'Done',
        (layer) => {
          retainLinks = layer.querySelector('[data-bind=retainLinks]').checked
          const button = q('[data-cmd=linkedResults] span')
          if (button)
            button.textContent = retainLinks
              ? 'Linked · ' + linkedResults.length
              : 'Unlink · ' + linkedResults.length
        },
      )
    if (action === 'lightExample' || action === 'bracket') {
      const show = async () => {
        if (action === 'lightExample') {
          if (trial) discard()
          if (!(await open(commands.get('light.merge').stackGuide.example.sources)))
            throw Error(lastMessage)
        }
        choose('light.merge')
        return ui.action('lightEditor')
      }
      if (action === 'lightExample' && (changed || sources.some((s) => !s.sample)))
        return ui.overlay(
          'Try a bracketed scene',
          help(
            'Replace the open Image Lab session with three synthetic exposures. Unapplied changes in this window will be lost. Your figure stays unchanged.',
          ),
          'Open example',
          show,
        )
      return show()
    }
    if (action === 'markObjects' && !trial && !busy) choose('measure.mark')
    if (action === 'tracks' && !trial && !busy) choose('tracking.edit_model')
    if (
      [
        'lightEditor',
        'spectralEditor',
        'restoreEditor',
        'markPairs',
        'arrangeTiles',
        'mappingText',
        'tracks',
        'trackXML',
        'loadTraining',
        'learn',
        'markObjects',
      ].includes(action)
    ) {
      if (!trial || busy) throw Error('Choose a tool and wait for the input images to finish loading.')
      const step = trial
      const update = (values, op = step.op) => {
        if (!ready() || trial !== step) return false
        const options = { ...step.params, ...values }
        step.op = op
        step.params = Object.fromEntries(
          commands
            .get(op)
            .params.filter((p) => Object.hasOwn(options, p.name))
            .map((p) => [p.name, options[p.name]]),
        )
        trialApplied = false
        lastResponseKey = null
        result = baseResult
        showState()
        message(
          op === 'measure.mark'
            ? 'Marks ready. Apply to update counts and measurements.'
            : op.startsWith('segment')
              ? 'Settings ready. Preview or apply to use these marks and training data.'
              : op.startsWith('tracking.')
                ? 'Tracking settings ready. Apply to update paths and measurements.'
                : 'Coordinates loaded. Preview the alignment before applying it.',
        )
        return true
      }
      if (action === 'markObjects') {
        const input = editing >= 0 ? inputOnly(step) : recipe
        const base = { ...input, overlays: false }
        const params = { ...step.params }
        if (baseResult.markCount && (!params.marks || params.marks === '[]')) {
          const saved = await runtimeImage(base, {
            includeRegions: false,
            includeMarks: true,
            returnPreview: false,
          })
          if (trial !== step || !ready()) return
          params.marks = saved.marks
        }
        return ImageMarks.editor(ui, {
          image: stored(),
          params,
          run: (position) =>
            runtimeImage(
              { ...base, position },
              { maxSide: 1400, includeRegions: false, thresholdPreview: false },
            ),
          read: (marks) => {
            const { steps, layers, hideBase, tone, overlays, presentation, cutout, ...current } = base
            return runtimeImage(
              { steps: [...steps, { ...current, op: 'measure.mark', params: { marks, overlay: false } }] },
              { includeRegions: false, includeMarks: true, returnPreview: false },
            )
          },
          update,
        })
      }
      if (action === 'mappingText') return ImageAlignment.textFile(step, update)
      if (action === 'trackXML') return ImageTracks.openXML(update)
      if (action === 'loadTraining') return ImageLearning.pick(update)
      if (action === 'learn') {
        const input = editing >= 0 ? inputOnly(step) : recipe
        const base = baseResult
        const regions = step.rois ? clone(step.rois) : cleanRegions()
        return ImageLearning.editor(ui, {
          step,
          image: stored(),
          models: base.classifiers,
          regions,
          shown: base.regions || [],
          run: (data, view) => {
            const {
              steps,
              layers,
              hideBase,
              tone,
              presentation,
              overlays,
              cutout,
              regionIndex,
              ...settings
            } = input
            const current = { ...settings, position: data.position, rois: data.rois }
            const next = { steps: [...steps], overlays: true }
            if (view === 'image') Object.assign(next, current)
            else {
              const checking = view === 'compare'
              const score = {
                op: checking ? 'segment.assess' : 'segment.uncertainty',
                params: { model: ImageLearning.dims(step) === 3 ? 'Voxel (3D)' : 'Pixel (2D)' },
              }
              if (step.op === ImageLearning.grade) {
                if (view === 'overlay') {
                  const id =
                    ImageLearning.dims(step) === 3
                      ? 'segment3d.apply_classifier'
                      : 'segment.apply_classifier'
                  next.steps.push({
                    ...current,
                    op: id,
                    params: { output: 'Overlay', overlay_opacity: 0.55 },
                  })
                } else next.steps.push({ ...current, ...score })
              } else {
                next.steps.push({
                  ...current,
                  op: step.op,
                  params: {
                    ...step.params,
                    ...data.params,
                    apply_now: view === 'overlay',
                    output: 'Overlay',
                    overlay_opacity: step.params.overlay_opacity || 0.5,
                  },
                })
                if (view !== 'overlay') next.steps.push(score)
              }
            }
            return runtimeImage(next, { maxSide: 1330, includeRegions: false, thresholdPreview: false })
          },
          update: ({ rois, position, params }) => {
            if (!ready() || trial !== step) return false
            step.rois = rois
            step.position = position
            // Clear any index made invalid by edits to the region list.
            step.roi = null
            delete step.regionIndex
            return update(params)
          },
        })
      }
      if (action === 'tracks') {
        if (step.op !== 'tracking.edit_model')
          throw Error('Apply or cancel the current tool before editing trajectories.')
        const input = { ...(editing >= 0 ? inputOnly(step) : recipe), overlays: false }
        return ImageTracks.edit(ui, {
          image: stored(),
          step,
          run: (options) => runtimeImage(input, options),
          update,
        })
      }
      const thumbnails = async (ids, maxSide) => {
        const input = editing >= 0 ? inputOnly(step) : recipe
        const data = await runtimeImage(input, {
          thumbnails: ids,
          maxSide,
          returnPreview: false,
          includeRegions: false,
        })
        return data.thumbnails
      }
      if (action === 'restoreEditor') {
        const input = editing >= 0 ? inputOnly(step) : recipe
        const { steps, layers, hideBase, presentation, overlays, cutout, tone, ...settings } = input
        return RestoreUI.open(ui, {
          step,
          meta: inputOptions(),
          image: stored(),
          images: images(),
          read: (op, params) =>
            runtimeImage(
              op
                ? { steps: [...steps, { ...settings, op, params }], overlays: false }
                : { steps, ...settings, overlays: false },
              { maxSide: 1400, includeRegions: false, thresholdPreview: false },
            ),
          save: async (op, params) => {
            if (!update(params, op)) return false
            await apply()
            return !trial
          },
        })
      }
      if (action === 'spectralEditor') {
        const input = editing >= 0 ? inputOnly(step) : recipe
        const { steps, layers, hideBase, presentation, overlays, cutout, tone, ...settings } = input
        return SpectralUI.open(ui, {
          step,
          meta: inputOptions(),
          image: stored(),
          example: sources[0]?.sample === 'spectra' && stored()?.shape.c === 5,
          areas: baseResult.regions || [],
          run: (op, params, channel) =>
            runtimeImage(
              {
                steps: [...steps, { ...settings, op, params }],
                overlays: false,
                ...(channel !== '' ? { position: { c: +channel }, display: { mode: 'grayscale' } } : {}),
              },
              { maxSide: 1000, includeRegions: false, thresholdPreview: false },
            ),
          save: async (op, params) => {
            if (!update(params, op)) return false
            await apply()
            return !trial
          },
        })
      }
      if (action === 'lightEditor') {
        const input = editing >= 0 ? inputOnly(step) : recipe
        const { steps, layers, hideBase, presentation, overlays, cutout, tone, ...settings } = input
        return LightMix.editor(ui, {
          step,
          images: images(),
          active: stored(),
          op: command(),
          read: thumbnails,
          render: (params) =>
            runtimeImage(
              { steps: [...steps, { ...settings, op: step.op, params }], overlays: false },
              { maxSide: 1400, includeRegions: false, thresholdPreview: false },
            ),
          save: async (params) => {
            if (!update(params)) return false
            await apply()
            return !trial
          },
        })
      }
      return ImageAlignment[action === 'markPairs' ? 'match' : 'arrange'](ui, {
        trial,
        source: baseResult.image,
        images: images(),
        thumbnails,
        update,
      })
    }
    if (action === 'pixelGuide') return formulaGuide()
    if (action === 'volume') return view3D()
    if (action === 'editLastScan') {
      const current = selectedScan()?.step
      if (
        !busy &&
        !trial &&
        LineScan.supports(recipe.steps[current]?.op) &&
        (await choose(recipe.steps[current].op, current))
      )
        return scanEditor()
      return
    }
    if (action === 'lineScan') return scanEditor()
    if (action === 'play' || action === 'panels') return seriesPreview(arg)
    if (action === 'exchange') {
      if (busy || trial) throw Error('Apply or cancel the current tool before exchanging images.')
      return DesktopExchange.images(ui, {
        label: name(),
        send: () => ({ sources, recipe }),
        receive: async ({ name, bytes }, append) => {
          if (!(await open([{ name, bytes }], { steps: [] }, append)))
            throw Error(lastMessage || 'Could not open this copy.')
          changed = true
        },
      })
    }
    if (action === 'palette') {
      if (busy || trial) throw Error('Apply or cancel the current tool before editing the color map.')
      const display = stored().display
      return paletteDialog(ui, {
        meta,
        channel: display.channels[display.c],
        original: baseResult.preview,
        preview: (updates) => {
          const s = clone(recipe)
          setChannel(s, updates)
          return runtimeImage(s, { maxSide: 700, thresholdPreview: false, includeRegions: false })
        },
        apply: displayChange,
      })
    }
    if (action === 'smartSelect') {
      if (busy || trial || showOriginal)
        throw Error('Apply the current tool and return to the processed view first.')
      return photoDialog(ui, {
        catalog: meta.layers,
        recipe,
        result: baseResult,
        run: runtimeImage,
        selectionOnly: true,
        apply: async (region, mode, layer) => {
          const place = ['hide', 'keep', 'repair'].includes(mode)
          const ok = await adjust(
            (s) => {
              if (place) {
                layer.name = mode === 'keep' ? 'Cutout' : 'Erase selection'
                layer.retain = mode === 'keep'
                if (mode === 'repair') {
                  layer.kind = 'repair'
                  layer.name = 'Inpainting'
                  layer.params = { method: 'Texture' }
                }
                layer.mask.use = 'source'
                for (const m of layer.masks || []) m.use = 'source'
                ;(s.layers ||= []).push(layer)
              } else {
                delete s.regionIndex
                s.roi = region
                if (mode === 'saved')
                  s.rois = [
                    ...cleanRegions(),
                    { ...region, name: 'Selection ' + (cleanRegions().length + 1) },
                  ]
              }
            },
            place ? 'display' : 'region',
          )
          if (!ok) throw Error(lastMessage || 'Could not apply the selection.')
          return ok
        },
      })
    }
    if (action === 'tone' || action === 'clearTone') {
      if (!baseResult || busy || trial || showOriginal)
        throw Error('Apply your tool and return to the processed view first.')
      if (action === 'clearTone') return adjust((s) => delete s.tone, 'display')
      if (![1, 3].includes(stored().shape.c) || !/^(uint|float)/.test(stored().dtype))
        throw Error('Choose a grayscale or RGB source. Try the HDR example.')
      return toneControls(ui, meta, {
        run: runtimeImage,
        recipe,
        result: baseResult,
        size: sources.reduce((sum, s) => sum + (s.bytes?.length || 0), 0),
        apply: async (tone) => {
          if (!(await adjust((s) => (s.tone = tone), 'display')))
            throw Error(lastMessage || 'Review your tone settings.')
        },
      })
    }
    if (action === 'imageLayers') {
      if (busy || trial) throw Error('Apply or cancel the current tool before editing display layers.')
      const initialEffect = effect
      effect = null
      return photoDialog(ui, {
        initialEffect,
        catalog: meta.layers,
        recipe,
        result: baseResult,
        run: runtimeImage,
        apply: async (layers, hideBase) => {
          const ok = await adjust((s) => {
            if (layers.length) s.layers = layers
            else delete s.layers
            if (hideBase) s.hideBase = true
            else delete s.hideBase
          }, 'display')
          if (!ok) throw Error(lastMessage || 'Could not apply the layer edits.')
          return ok
        },
      })
    }
    if (action === 'batch') return batch()
    if (action === 'downloads') return downloads()
    if (action === 'stepInput') return loadStepInput(trial)
    if (action === 'editStep') return choose(recipe.steps[+arg].op, +arg)
    if (action === 'restoreOriginal') return resetSteps([])
    if (['enabled', 'stepUp', 'stepDown', 'removeStep'].includes(action)) {
      const steps = clone(recipe.steps),
        k = +arg
      if (action === 'enabled') steps[k].enabled = steps[k].enabled === false
      else if (action === 'removeStep') steps.splice(k, 1)
      else steps.splice(k + (action === 'stepUp' ? -1 : 1), 0, steps.splice(k, 1)[0])
      if (trial) discard()
      const next = { ...recipe, steps }
      if (!steps.length || next.image >= sources.length) delete next.image
      return process(next, { reveal: 'image' })
    }
    if (action === 'channel') {
      const d = stored().display
      return adjust((s) => {
        if (!s.display) s.display = {}
        const chans = (s.display.channels ||= [])
        while (chans.length <= +arg) chans.push({})
        chans[+arg].visible = !d.channels[+arg].visible
      })
    }
    if (action === 'prev' || action === 'next')
      return shiftPlane(arg, stored().display[arg] + (action === 'next' ? 1 : -1))
    if (action === 'selectChannel') return shiftPlane('c', +arg)
    if (action === 'auto') return displayChange({ auto: true })
    if (action === 'range') {
      const hist = baseResult.histogram
      return displayChange({
        min: hist.min,
        max: hist.max === hist.min ? hist.min + 1 : hist.max,
        gamma: 1,
        inverted: false,
      })
    }
    if (action === 'saveRegion' || action === 'renameRegion')
      return addRegion(action === 'saveRegion' ? null : +arg)
    if (action === 'resultColumn' && ImageTables.applies(trial?.op)) {
      const field = trial.op === 'results.calculate' ? 'formula' : 'column'
      return ImageTables.insert(q('[data-bind="arg.' + field + '"]'), trial, baseResult, +arg)
    }
    if (action === 'resultPreset' && trial?.op === 'results.calculate') {
      const source = q('[data-bind="formulaColumn"]')?.value
      ImageTables.preset(trial, baseResult, arg, source)
      trialApplied = false
      rightPanel()
      const column = q('[data-bind="formulaColumn"]')
      if (column && source) column.value = source
      if (autoPreview) preview()
      else message('Preview the calculated column before applying.')
      return
    }
    if (action === 'annotationPick' && trial && OverlayTools.applies(trial.op)) {
      const area = q('.il-series-rows')?.scrollTop || 0
      OverlayTools.pick(trial,command(),baseResult,arg)
      trialApplied = false
      rightPanel()
      const list = q('.il-series-rows')
      if (list) list.scrollTop = area
      preview()
      return
    }
    if (action === 'seriesPick' && trial && RegionSeries.applies(trial.op)) {
      const area = q('.il-series-rows')?.scrollTop || 0
      RegionSeries.toggle(trial,baseResult,arg)
      trialApplied = false
      rightPanel()
      const list = q('.il-series-rows')
      if (list) list.scrollTop = area
      if (autoPreview) preview()
      else message('Preview to see the changed settings.')
      return
    }
    if (action === 'selectRegion')
      return adjust((s) => {
        delete s.roi
        s.regionIndex = +arg
        s.position = { ...s.position, ...regionPlane(baseResult.regions[+arg]) }
      }, 'region')
    if (action === 'removeRegion' || action === 'clearRegions') {
      return adjust((s) => {
        s.rois = action === 'clearRegions' ? [] : cleanRegions()
        if (action === 'removeRegion') s.rois.splice(+arg, 1)
        delete s.regionIndex
        s.roi = null
      }, 'region')
    }
    if (action === 'csv') return csv(result.tables[tableIndex])
    if (action === 'prevRows' || action === 'nextRows') {
      tablePage += action === 'nextRows' ? 1 : -1
      views()
      return
    }
    if (action === 'copyResults') {
      const t = result.tables[tableIndex]
      await navigator.clipboard.writeText(Worksheets.delimited([t.headers, ...t.rows], '\t', true))
      message('Measurements copied.')
      return
    }
    if (action === 'data' || action === 'placeGraph') return sendResults(action === 'placeGraph')
    if (action === 'chartSvg') {
      const c = ScienceData.chart({ plot: result.plots[graphIndex] })
      return download(ScientificDrawing.svg(c), 'image/svg+xml', 'svg', c.title)
    }
  }
  ui.files = (files) => openFiles(files)
  ui.paste = (e) => {
    const images = Array.from(e.clipboardData?.files || []).filter((f) => f.type.startsWith('image/'))
    if (images.length) {
      e.preventDefault()
      ui.event(openFiles, images)
    }
  }
  q('#ilStore').onchange = (e) => {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    if (files.length) ui.event(() => openRange(StackReader.directory(files)))
  }
  q('#ilRangeFile').accept = StackReader.extensions.map((k) => '.' + k).join(',')
  q('#ilRangeFile').onchange = (e) => {
    const file = e.target.files[0]
    e.target.value = ''
    ui.event(openRange, file)
  }
  q('#ilFile').onchange = (e) => {
    const selected = Array.from(e.target.files)
    e.target.value = ''
    ui.event(openFiles, selected, adding)
  }
  q('#ilSearch').oninput = toolsInput
  try {
    meta = await catalog('image_catalog')
    if (!ready()) return
    commands = new Map(meta.commands.map((op) => [op.id, op]))
    q('#ilFile').accept = [...meta.formats, ...ImageSources.formats, 'zarr', 'zip'].map((k) => '.' + k).join(',')
    q('[data-bind=category]').innerHTML = options(
      [
        ['featured', 'Common tools'],
        ...shelf.presets,
        ['all', 'All ' + meta.commands.length + ' tools'],
        ['view', 'Color and adjustment'],
        ['geometry', 'Transform and crop'],
        ['filter', 'Process and filter'],
        ['mask', 'Segment and threshold'],
        ['measure', 'Measure and analyze'],
        ['series', 'Stacks and tracking'],
        ['regions', 'Regions and overlays'],
        ['fiji', 'ImageJ tools'],
      ],
      category,
    )
    leftTabs()
    commandList()
    if (initialExample) {
      await loadToolExample(initialExample)
      return
    }
    if (input) {
      const current = ScienceData.imageLab(input)
      if (!(await open(current.sources, current.recipe))) throw Error(lastMessage || 'Could not open this image.')
    } else if (target?.imageLab) {
      const lab = target.imageLab
      await open(lab.sources, lab.recipe)
    } else if (target?.src) {
      const type = target.src.match(/^data:image\/(jpeg|png|webp);/i)?.[1] || 'png'
      await open([{ name: (target.iconName || 'Placed image') + '.' + type, bytes: target.src }])
    } else if (files) {
      // If an import needs options, cancelling it should return to the figure.
      // No source has been loaded yet, so the lab has no prior view to restore.
      const closePopup = ui.dismiss
      ui.dismiss = () => {
        closePopup()
        if (!result) ui.close()
      }
      await openFiles(files)
    } else if (initialCommand === 'bracket')
      await open(commands.get('light.merge').stackGuide.example.sources)
    else if (initialCommand === 'tone') await open([{ sample: 'hdr' }])
    else if (initialCommand === 'lineScan' || initialCommand?.startsWith('op:scan.'))
      await open([{ sample: 'motion' }], { steps: [], roi: LineScan.demo() })
    else await open([{ sample: 'stack' }], { steps: [], position: { z: 4 } })
    changed = !!input?.review
    if (ready()) {
      if (input?.review && recipe.steps.length && !initialCommand) {
        left = 'history'
        drawHistory()
        q('#ilHistory .il-step:last-child')?.scrollIntoView({ block: 'nearest' })
        message('Preview from chat · Select Edit on a step to change its settings.')
      }
      historyButtons()
      if (initialCommand) await ui.event(ui.action, initialCommand)
    }
  } catch (error) {
    if (!ui.alive()) return
    ui.check(error)
    q('#labCenter').innerHTML =
      '<div class="lab-placeholder">' +
      ico('monitor') +
      '<h3>Image Lab</h3>' +
      help(error.message) +
      b('close', 'arrow-left', 'Back to figure', '', 'border') +
      '</div>'
    q('#labToolbar').innerHTML = ''
    q('#labBottom').innerHTML = ''
    q('#labLeft').innerHTML = ''
    q('#labRight').innerHTML = ''
  }
}
