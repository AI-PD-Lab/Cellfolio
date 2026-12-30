// Display layers use the same local compositor for previews, PNG output and MCP.
function photoDialog(
  ui,
  { catalog, recipe, result, run, apply, initialEffect = null, selectionOnly: only = false },
) {
  if (only)
    recipe = {
      ...recipe,
      hideBase: false,
      cutout: undefined,
      layers: [{ kind: 'opacity', mask: { kind: 'guided', refine: 2 } }],
    }
  const { help, options, both, field } = LabUI
  const info = result.images[result.image],
    w = info.shape.x,
    h = info.shape.y
  const fx = new Map(catalog.effects.map((item) => [item.id, item]))
  const clone = (v) => structuredClone(v)
  const cap = (v) => v.charAt(0).toUpperCase() + v.slice(1)
  const controls = (items) => items.map((v) => [v, cap(v)])
  const cmds = (id, icon, label = '', title = label, cls = '') =>
    '<button type="button" class="' +
    cls +
    '" data-px="' +
    esc(id) +
    '" aria-label="' +
    esc(title) +
    '" title="' +
    esc(title) +
    '">' +
    ico(icon) +
    (label ? '<span>' + esc(label) + '</span>' : '') +
    '</button>'
  const row = (body) => '<div class="lab-row px-row">' + body + '</div>'
  const f = (...args) => field(...args).replaceAll('data-bind=', 'data-pval=')
  const choice = (k, title, val, choices) => f(k, title, val, 'select', { choices })
  const check = (k, title, val = false) => f(k, title, val, 'check')
  const num = (k, title, val, min, max, step = 0.1) => f(k, title, val, 'number', { min, max, step })
  const swatch = (k, title, val) => f(k, title, val, 'color')
  const slider = (k, title, val, min = 0, max = 100, step = 1) =>
    '<div class="px-slider"><div class="lab-row"><label for="ps-' +
    esc(k) +
    '">' +
    esc(title) +
    '</label><input id="ps-' +
    esc(k) +
    '" aria-label="' +
    esc(title) +
    '" data-pval="' +
    esc(k) +
    '" type="number" step="' +
    step +
    '" min="' +
    min +
    '" max="' +
    max +
    '" value="' +
    esc(val) +
    '"></div><input aria-label="' +
    esc(title) +
    ' slider" type="range" min="' +
    min +
    '" max="' +
    max +
    '" step="' +
    step +
    '" data-pval="' +
    esc(k) +
    '" value="' +
    esc(val) +
    '"></div>'
  const group = (title, body) => '<div class="px-section"><h4>' + esc(title) + '</h4>' + body + '</div>'
  const clip = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
  const round = (v) => Math.round(v * 100) / 100
  const warp = pixelWarpEditor({
    w,
    h,
    catalog: catalog.warp,
    choice,
    controls,
    check,
    group,
    row,
    slider,
    num,
    cmds,
    both,
    help,
    clip,
    value: (k) => value(k),
  })
  const effectsBySection = [...new Set(catalog.effects.map((v) => v.section))]
  const effectOptions =
    '<option value="">Add an adjustment…</option>' +
    effectsBySection
      .map(
        (group) =>
          '<optgroup label="' +
          esc(group) +
          '">' +
          options(catalog.effects.filter((f) => f.section === group).map((v) => [v.id, v.name])) +
          '</optgroup>',
      )
      .join('')
  const area = (v) => ['rect', 'oval', 'polygon', 'freehand', 'mask'].includes(v?.type)
  const named = (l) =>
    l?.name ||
    (l?.kind === 'warp'
      ? warp.title(l)
      : l?.kind === 'adjust'
        ? fx.get(l.effect)?.name
        : l?.kind === 'image'
          ? result.images[l.source || 0]?.name
          : {
              paint: 'Retouch',
              fill: 'Color fill',
              opacity: l?.retain ? 'Cutout' : 'Erase area',
              repair: 'Inpainting',
              transform: 'Transform',
            }[l?.kind]) ||
    'Layer'
  const symbols = {
    adjust: 'sliders-horizontal',
    image: 'image',
    paint: 'brush',
    warp: 'grid-3x3',
    fill: 'paint-bucket',
    transform: 'scale',
    opacity: 'eraser',
    repair: 'bandage',
  }
  const brush = {
    mode: 'paint',
    color: '#F8714B',
    radius: Math.max(1, Math.min(36, Math.round(Math.min(w, h) * 0.034))),
    flow: 1,
    strength: 0.5,
    hardness: 0.8,
  }
  let hideBase = !!recipe.hideBase,
    layers = clone(recipe.layers || []),
    at = layers.length - 1,
    tab = 'edit',
    tool = 'hand',
    zoom = 0,
    ratio = 1
  let before = null,
    preview = null,
    compare = false,
    showMask = false,
    picking = null,
    sample = null
  let timer = 0,
    rev = 0,
    grading = 0,
    processing = false,
    pending = false,
    drag = null,
    valid = true,
    moving = null
  const history = [],
    future = []
  const selected = () => layers[at]
  const labels = [
    ['paint', 'Paint'],
    ['erase', 'Erase'],
    ['clone', 'Clone'],
    ['heal', 'Heal'],
  ]
  const captions = {
    hand: 'Pan the preview. Use ⌘ or Ctrl + scroll to zoom.',
    move: 'Drag to move. Drag the white handle to resize and the purple handle to rotate.',
    picker: 'Click a color to sample it.',
    brush: 'Draw on the preview. Change brush size with [ or ].',
    hide: 'Brush to hide the effect. Use [ and ] to resize.',
    reveal: 'Brush to reveal the effect. Use [ and ] to resize.',
  }
  ui.overlay(
    only ? 'Select pixels' : 'Image layers',
    '<div class="px-editor"><div class="px-work"><div id="pxToolbar" class="lab-row scrolling">' +
      cmds('undo', 'undo-2', '', 'Undo layer edit') +
      cmds('redo', 'redo-2', '', 'Redo layer edit') +
      '<span class="lab-divider"></span>' +
      cmds('hand', 'hand', '', 'Pan') +
      cmds('move', 'move', '', 'Move and transform') +
      cmds('brush', 'brush', '', 'Paint or retouch') +
      cmds('warp', 'grid-3x3', '', 'Warp or add a mesh layer') +
      cmds('picker', 'pipette', '', 'Sample color') +
      cmds('reveal', 'circle-plus', '', 'Paint mask · reveal') +
      cmds('hide', 'circle-minus', '', 'Paint mask · hide') +
      '<div class="spacer"></div>' +
      cmds('gallery', 'layout-grid', 'Gallery', 'Browse adjustments on this image', 'border') +
      cmds('compare', 'columns-2', 'Compare', 'Split view before and after') +
      '<span class="lab-divider"></span>' +
      cmds('out', 'minus', '', 'Zoom out') +
      cmds('fit', 'scan', 'Fit', 'Fit to window') +
      cmds('in', 'plus', '', 'Zoom in') +
      '</div><div class="px-screen" tabindex="0" aria-label="Image preview"><div id="pxFrame"><img id="pxImage" alt="Layer preview" draggable="false"><img id="pxBefore" alt="Before" draggable="false" hidden><div id="pxSplit" hidden></div><svg id="pxCanvas" viewBox="0 0 ' +
      w +
      ' ' +
      h +
      '"></svg></div></div>' +
      '<div id="pxCompare" hidden><span>Before</span><input type="range" aria-label="Split position" min="0" value="50" max="100"><span>After</span></div>' +
      '<div class="lab-row px-meta"><span id="pxState" role="status"></span><span class="spacer"></span><span>' +
      w +
      ' × ' +
      h +
      ' px</span><button type="button" data-px="native" title="Actual size" id="pxZoom"></button></div>' +
      '</div><aside class="px-inspector"><div class="px-stack">' +
      '<div class="lab-row"><select id="pxAdd" aria-label="Add adjustment">' +
      effectOptions +
      '</select>' +
      cmds('add-paint', 'brush', '', 'Add a retouch layer') +
      cmds('add-image', 'image-plus', '', 'Add an image source') +
      '<details id="pxMore"><summary aria-label="More layers" title="More layers">' +
      ico('plus') +
      '</summary><div>' +
      cmds('add-fill', 'paint-bucket', 'Color or gradient') +
      cmds('add-repair', 'bandage', 'Inpaint or patch') +
      cmds('add-transform', 'scale', 'Transform') +
      warp.addMenu() +
      cmds('add-opacity', 'eraser', 'Remove background') +
      cmds('add-selection', 'scan', 'Keep selection') +
      '</div></details></div>' +
      '<div id="pxStack" class="lab-scroll"></div><div class="lab-row px-layer-actions">' +
      cmds('up', 'arrow-up', '', 'Move forward') +
      cmds('down', 'arrow-down', '', 'Move backward') +
      cmds('duplicate', 'copy-plus', '', 'Duplicate layer') +
      cmds('delete', 'trash-2', '', 'Remove layer') +
      '<div class="spacer"></div><div class="lab-switch">' +
      cmds('edit', 'sliders-horizontal', 'Edit') +
      cmds('mask', 'scan', 'Mask') +
      '</div></div></div>' +
      '<div id="pxPanel" class="lab-scroll"></div></aside></div>',
    only ? 'Apply selection' : 'Apply layers',
    async (layer) => {
      if (!valid || processing || pending || grading || drag) return false
      if (only) {
        const { maskRegion } = await run(
          { ...recipe, layers: clone(layers) },
          {
            showMask: at,
            maskRegion: true,
            maskLevel: selection.level(),
            returnPreview: false,
            thresholdPreview: false,
          },
        )
        if (!open()) return false
        return apply(maskRegion, selection.result(), clone(layers[at]))
      }
      return await apply(clone(layers), hideBase)
    },
    'check',
  )
  const root = ui.query('.px-editor'),
    q = (sel) => root.querySelector(sel),
    all = (sel) => [...root.querySelectorAll(sel)]
  const open = () => ui.alive() && root.isConnected
  const panel = q('#pxPanel'),
    stack = q('#pxStack'),
    screen = q('.px-screen'),
    frame = q('#pxFrame'),
    svg = q('#pxCanvas')
  const form = root.closest('form'),
    submit = form.querySelector('button[type=submit]'),
    err = form.querySelector('.lab-error')
  if (only) {
    root.classList.add('px-selection-only')
    q('.px-stack').hidden = true
    for (const k of ['move', 'brush', 'warp', 'gallery', 'compare', 'picker'])
      q('[data-px="' + k + '"]').hidden = true
  }
  const note = document.createElement('span')
  note.className = 'px-footnote'
  note.textContent = only
    ? 'Mark pixels on the original display. Measurements use the underlying channels.'
    : 'Display edits apply to PNGs, panels and movies. Measurements and raw TIFFs stay unchanged.'
  form.lastElementChild.prepend(note)
  const command = (id) => q('[data-px="' + id + '"]')
  const value = (k) => q('[data-pval="' + k + '"]')
  const infoText = (message) => {
    q('#pxState').textContent = message
  }
  function hint() {
    if (tool === 'patch')
      return 'Drag from the repair area to its sample point. Offset values are in pixels.'
    if (tool === 'prompts')
      return masks.current(selected())?.kind === 'lasso'
        ? 'Click to add points. Shift-click to insert. Drag points to adjust.'
        : 'Draw inside the object. Option or Alt marks the background.'
    if (tool === 'axes') return 'Drag the purple center or the white handles. Hold Shift to snap to 15°.'
    if (tool === 'picker' && picking) return 'Click to sample from below this layer. H to cancel.'
    if (tool === 'warp') return warp.hint(selected())
    const sampling = tool === 'brush' && ['clone', 'heal'].includes(brush.mode)
    return sampling
      ? sample
        ? 'Drag to retouch. Option or Alt + click to sample again.'
        : 'Click to set the source point, then paint.'
      : captions[tool]
  }
  function status() {
    if (!open()) return
    const busy = processing || pending || grading > 0
    submit.disabled = !valid || busy || !!drag
    q('#pxState').classList.toggle('lab-busy', busy)
    infoText(busy ? 'Rendering…' : !valid ? 'Check the layer settings' : hint())
    command('undo').disabled = !history.length
    command('redo').disabled = !future.length
  }
  function resize() {
    if (!open()) return
    const old = ratio
    ratio = zoom || Math.min((screen.clientWidth - 48) / w, (screen.clientHeight - 48) / h, 8)
    ratio = Math.max(0.001, ratio)
    const xy = [screen.scrollLeft + screen.clientWidth / 2, screen.scrollTop + screen.clientHeight / 2]
    frame.style.width = w * ratio + 'px'
    frame.style.height = h * ratio + 'px'
    q('#pxZoom').textContent = round(ratio * 100) + '%'
    if (old !== ratio) {
      screen.scrollLeft = (xy[0] * ratio) / old - screen.clientWidth / 2
      screen.scrollTop = (xy[1] * ratio) / old - screen.clientHeight / 2
    }
    marks()
  }
  const obs = new ResizeObserver(() => {
    if (open()) resize()
    else obs.disconnect()
  })
  obs.observe(screen)
  function changeZoom(factor) {
    zoom = clip(ratio * factor, Math.min(1, 48 / Math.max(w, h)), Math.min(80, 60000 / Math.max(w, h)))
    resize()
  }
  function showSplit() {
    const enabled = compare && !!before && !showMask && !picking
    q('#pxCompare').hidden = !enabled
    q('#pxBefore').hidden = !enabled
    q('#pxSplit').hidden = !enabled
    command('compare').classList.toggle('is-on', compare)
    const x = q('#pxCompare input').value
    q('#pxBefore').style.clipPath = 'inset(0 ' + (100 - x) + '% 0 0)'
    q('#pxSplit').style.left = x + '%'
  }
  q('#pxCompare input').oninput = showSplit
  // Only the latest preview can reach the canvas. At most one heavy stack is
  // processed at a time even when sliders or masks are edited continuously.
  async function render() {
    if (!open() || processing || !pending) return
    const current = rev
    pending = false
    processing = true
    status()
    try {
      const answer = await run(
        { ...recipe, hideBase, layers: clone(picking ? layers.slice(0, at) : layers) },
        {
          maxSide: 2200,
          thresholdPreview: false,
          ...(picking
            ? {}
            : showMask
              ? { showMask: at, maskView: selection.view() }
              : warp.locked(selected()) && tool === 'warp'
                ? { showFreeze: at }
                : {}),
        },
      )
      if (!open() || current !== rev) return
      preview = answer.preview
      q('#pxImage').src = preview
      if (!layers.length && !hideBase && !picking) {
        before = preview
        q('#pxBefore').src = before
      }
      valid = true
      err.textContent = ''
    } catch (e) {
      if (open() && current === rev) {
        valid = false
        err.textContent = e.message
      }
    } finally {
      processing = false
      if (open()) {
        status()
        if (pending && !timer) render()
      }
    }
  }
  function refresh(delay = 70) {
    rev++
    pending = true
    clearTimeout(timer)
    status()
    timer = setTimeout(() => {
      timer = 0
      render()
    }, delay)
  }
  const save = () => JSON.stringify([layers, at, hideBase])
  let last = save(),
    editing = null
  function saveChange(skip) {
    const now = save()
    if (now === last) return
    if (!skip) {
      history.push(last)
      if (history.length > 55) history.shift()
    }
    future.length = 0
    last = now
    status()
  }
  function undo(redo = false) {
    const from = redo ? future : history,
      to = redo ? history : future
    if (drag || !from.length) return
    to.push(save())
    ;[layers, at, hideBase] = JSON.parse(from.pop())
    last = save()
    editing = null
    select(at)
    refresh()
  }
  function chooseTool(next) {
    if (only && ['move', 'brush', 'warp'].includes(next)) return
    const old = tool
    const l = selected()
    if (next === 'warp' && l?.kind !== 'warp') return add('warp', 'mesh')
    if (next !== 'warp' && warp.frozen()) {
      warp.clear()
      refresh()
    }
    if (next === 'warp') {
      tab = 'edit'
      if (showMask) {
        showMask = false
        showSplit()
        refresh()
      }
    }
    if (next === 'brush' && l?.kind !== 'paint') return add('paint')
    if (next === 'move' && !['image', 'transform'].includes(l?.kind)) return add('transform')
    if ((next === 'hide' || next === 'reveal') && !l) return
    if (next === 'hide' || next === 'reveal') {
      tab = 'mask'
      if (!l.mask) {
        l.mask = { kind: next === 'reveal' ? 'empty' : 'all', strokes: [] }
        saveChange()
        refresh()
      }
    }
    if (next === 'brush' || next === 'move') tab = 'edit'
    if (old === 'picker' && next !== 'picker' && picking) {
      picking = null
      showSplit()
      refresh(0)
    }
    tool = next
    panelUI()
    tools()
    marks()
  }
  function select(index, part = 'edit') {
    if (only) part = 'mask'
    at = layers.length ? clip(index, 0, layers.length - 1) : -1
    tab = part
    const l = selected()
    const priorMask = showMask || warp.frozen() || picking
    picking = null
    warp.reset()
    masks.reset()
    fills.reset()
    selection.reset()
    showMask = only
    if (priorMask || only) {
      showSplit()
      refresh()
    }
    tool =
      part === 'mask'
        ? selection.supported(masks.current(l))
          ? 'prompts'
          : 'hand'
        : l?.kind === 'warp'
          ? 'warp'
          : l?.kind === 'paint'
            ? 'brush'
            : ['image', 'transform'].includes(l?.kind)
              ? 'move'
              : 'hand'
    picking = null
    last = save()
    stackUI()
    panelUI(true)
    tools()
    marks()
  }
  function add(kind, effect) {
    if (layers.length >= catalog.maxLayers) {
      err.textContent = 'Use up to ' + catalog.maxLayers + ' layers.'
      return
    }
    const l = { kind }
    if (kind === 'warp') warp.init(l, effect)
    else if (effect) {
      l.effect = effect
      l.params = {}
    }
    if (kind === 'fill') Object.assign(l, { color: '#7657DF', opacity: 1, gradient: 'solid' })
    if (kind === 'repair') {
      l.params = { method: 'Texture' }
      l.mask = area(result.region) ? { kind: 'region', region: clone(result.region) } : { kind: 'empty' }
    }
    if (kind === 'paint') l.strokes = []
    if (kind === 'image') {
      l.source = result.images.findIndex((v, i) => i !== result.image)
      if (l.source < 0) l.source = result.image
      l.transform = fitImage(l.source, 'contain')
      if (l.source === result.image) {
        l.transform.width = round(w * 0.38)
        l.transform.height = round(h * 0.38)
        l.transform.x = round(w * 0.57)
        l.transform.y = round(h * 0.05)
      }
    }
    if (kind === 'opacity') l.mask = { kind: 'color', color: '#FFFFFF', tolerance: 5, soft: 12 }
    if (kind === 'selection') {
      l.kind = 'opacity'
      l.mask = { kind: 'region', region: clone(result.region), invert: true }
    }
    if (kind === 'transform') l.transform = { x: 0, y: 0, width: w, height: h }
    layers.splice(++at, 0, l)
    saveChange()
    select(at, ['opacity', 'selection'].includes(kind) ? 'mask' : 'edit')
    if (kind === 'repair' && l.mask.kind === 'empty') chooseTool('reveal')
    refresh(0)
  }
  function move(src, dest) {
    if (src === dest || dest < 0 || dest >= layers.length) return
    layers.splice(dest, 0, layers.splice(src, 1)[0])
    at = dest
    saveChange()
    select(at)
    refresh()
  }
  function tools() {
    for (const cmd of ['hand', 'brush', 'picker', 'hide', 'reveal', 'move', 'warp']) {
      const el = command(cmd)
      el.classList.toggle('is-on', cmd === tool)
      el.setAttribute('aria-pressed', String(cmd === tool))
      el.disabled = ['hide', 'reveal'].includes(cmd) && !selected()
    }
    command('add-selection').disabled = !area(result.region)
    command('mask').disabled = !selected()
    command('edit').classList.toggle('is-on', tab === 'edit')
    command('mask').classList.toggle('is-on', tab === 'mask')
    screen.dataset.tool = tool
    status()
  }
  function stackUI() {
    const prev = stack.scrollTop
    stack.innerHTML =
      layers
        .map(
          (l, i) =>
            '<div class="px-item' +
            (at === i ? ' current' : '') +
            '" draggable="true" data-index="' +
            i +
            '">' +
            cmds(
              'eye:' + i,
              l.visible === false ? 'eye-off' : 'eye',
              '',
              l.visible === false ? 'Show layer' : 'Hide layer',
            ) +
            '<button class="px-pick" type="button" data-px="sel:' +
            i +
            '">' +
            ico(symbols[l.kind] || 'layers') +
            '<span title="' +
            esc(named(l)) +
            '">' +
            esc(named(l)) +
            '</span></button>' +
            (l.mask ? cmds('msk:' + i, 'scan', '', 'Edit mask') : '') +
            '<small>' +
            Math.round((l.opacity ?? 1) * 100) +
            '%</small></div>',
        )
        .reverse()
        .join('') +
      '<div class="px-base">' +
      cmds(
        'baseVisible',
        hideBase ? 'eye-off' : 'eye',
        '',
        hideBase ? 'Show source behind layers' : 'Hide source behind layers',
      ) +
      '<span>Source · ' +
      esc(info.name) +
      '</span></div>'
    stack.scrollTop = prev
    const selectedItem = q('.px-item.current')
    if (selectedItem) {
      if (selectedItem.offsetTop < stack.scrollTop) stack.scrollTop = selectedItem.offsetTop
      if (selectedItem.offsetTop + selectedItem.offsetHeight > stack.scrollTop + stack.clientHeight)
        stack.scrollTop = selectedItem.offsetTop + selectedItem.offsetHeight - stack.clientHeight
    }
    for (const k of ['up', 'down', 'delete', 'duplicate']) command(k).disabled = at === -1
    command('up').disabled = at === -1 || at === layers.length - 1
    command('down').disabled = at < 1
    icons()
  }
  function fitImage(source, type, part) {
    const item = result.sources?.[source]?.parts?.[part]
    const s = item ? { x: item.width, y: item.height } : result.images[source]?.shape || info.shape
    const z =
      type === 'cover' ? Math.max(w / s.x, h / s.y) : type === 'contain' ? Math.min(w / s.x, h / s.y) : 1
    const width = type === 'stretch' ? w : round(s.x * z),
      height = type === 'stretch' ? h : round(s.y * z)
    return { width, height, x: round((w - width) * 0.5), y: round((h - height) * 0.5) }
  }

  const inputColor = (key, title, val) =>
    '<div class="px-picker">' +
    swatch(key, title, val) +
    cmds('color:' + key, 'pipette', '', 'Sample from image') +
    '</div>'
  const fills = pixelFillEditor({
    w,
    h,
    catalog: catalog.fill,
    choice,
    controls,
    group,
    slider,
    both,
    num,
    row,
    cmds,
    inputColor,
    help,
    clip,
    fx,
    refresh,
    saveChange,
    panelUI,
    q,
    all,
    editing: () => tool === 'axes',
  })
  const axesFor = (l) =>
    tab === 'mask' && !masks.current(l) ? null : fills.geometry(l, tab === 'mask' ? masks.current(l) : null)
  function brushFields(mask) {
    const type = brush.mode
    let strokes = mask ? masks.current(selected())?.strokes : selected().strokes
    return group(
      mask ? 'Mask brush' : 'Brush',
      (mask
        ? row(
            cmds('reveal', 'circle-plus', 'Reveal', '', 'border ' + (tool === 'reveal' ? 'is-on' : '')) +
              cmds('hide', 'circle-minus', 'Hide', '', 'border ' + (tool === 'hide' ? 'is-on' : '')),
          )
        : choice('brush.mode', 'Brush tool', type, [...labels, ...controls(catalog.brushes.slice(4))]) +
          (type === 'paint' ? inputColor('brush.color', 'Color', brush.color) : '') +
          (['clone', 'heal'].includes(type)
            ? row(
                cmds('sample', 'crosshair', 'Set sample', 'Set a source point', 'border') +
                  '<span class="px-dim">' +
                  (sample ? sample.map(Math.round).join(', ') : 'Click the image') +
                  '</span>',
              )
            : '')) +
        slider(
          'brush.radius',
          'Radius (px)',
          brush.radius,
          0.5,
          Math.max(5, Math.min(2000, Math.ceil(Math.max(w, h) / 2))),
          0.5,
        ) +
        slider('brush.hardness', 'Hardness (%)', round(brush.hardness * 100)) +
        slider('brush.flow', 'Flow (%)', round(brush.flow * 100)) +
        (!mask && !['clone', 'heal', 'paint', 'restore', 'erase', 'smudge'].includes(type)
          ? slider('brush.strength', 'Strength (%)', round(brush.strength * 100))
          : '') +
        (strokes?.length
          ? row(
              cmds('last', 'undo-2', 'Remove stroke', 'Remove the last stroke', 'border') +
                '<span class="px-dim">' +
                strokes.length +
                ' stroke' +
                (strokes.length === 1 ? '' : 's') +
                '</span>',
            )
          : '') +
        (!mask && ['clone', 'heal', 'smudge', 'restore'].includes(type)
          ? help(
              'These edits alter the appearance of the sample. Keep the original data and disclose any retouching when sharing a figure.',
            )
          : ''),
    )
  }
  function curveGraphic() {
    return (
      '<div class="px-curve"><svg viewBox="-8 -8 271 271" tabindex="0" aria-label="Tone curve editor"></svg><div class="lab-row"><span class="px-dim" id="pxPoint"></span><span class="spacer"></span>' +
      cmds('linear', 'line-chart', 'Linear') +
      '</div></div>' +
      help('Click to add a point. Drag to move it. Right-click a point to remove it.')
    )
  }
  const selection = pixelSelectionEditor({
    w,
    h,
    catalog: catalog.mask.selection,
    choice,
    controls,
    check,
    slider,
    num,
    row,
    both,
    cmds,
    help,
    mode: () => tool,
    only,
    clip,
  })
  const masks = pixelMaskEditor({
    selection,
    only,
    catalog: catalog.mask,
    result,
    area,
    group,
    row,
    slider,
    cmds,
    choice,
    both,
    check,
    controls,
    inputColor,
    gradientFields: fills.gradientFields,
    shapes: catalog.fill.gradient.slice(1),
    help,
    brushFields,
    curveGraphic,
  })
  function repairPanel(l) {
    const p = l.params || {},
      method = p.method || 'Texture',
      patch = ['Clone patch', 'Heal patch'].includes(method)
    return group(
      'Inpainting',
      help('Display edits only. Keep original data and disclose any retouching.') +
        choice('params.method', 'Method', method, controls(catalog.repair.methods)) +
        row(
          cmds('reveal', 'brush', 'Paint area', 'Paint the repair mask', 'border') +
            cmds('mask', 'scan', 'Mask', 'Adjust the repair area', 'border'),
        ) +
        (method === 'Texture'
          ? slider('params.search', 'Search radius (px)', p.search ?? 160, 8, 1024) +
            slider('params.variant', 'Alternative patch', p.variant ?? 0, 0, 12) +
            help('If no clear patch fits, the repair uses Smooth.')
          : '') +
        (patch
          ? cmds(
              'patchTool',
              'move',
              'Set sample on image',
              'Drag from the target onto the source patch',
              'border px-axes-btn ' + (tool === 'patch' ? 'is-on' : ''),
            ) +
            both(
              num('params.dx', 'Offset X (px)', p.dx ?? 40, -w, w, 1),
              num('params.dy', 'Offset Y (px)', p.dy ?? 0, -h, h, 1),
            )
          : '') +
        (['Texture', 'Heal patch'].includes(method)
          ? slider('params.match', 'Match color (%)', p.match ?? 100)
          : '') +
        slider('params.guard', 'Exclude border (px)', p.guard ?? 1, 0, 32) +
        slider('params.threshold', 'Mask threshold', p.threshold ?? 64, 1, 255) +
        check('params.preserveAlpha', 'Preserve transparency', p.preserveAlpha ?? true),
    )
  }
  const lut = lookupStudio({
    ui,
    guide: catalog.colorTable,
    current: selected,
    stack: () => layers,
    busy(on) {
      grading += on ? 1 : -1
      status()
    },
    update(l, look, inferred) {
      l.params ||= {}
      l.params.look = look
      if (inferred) {
        l.params.space = 'Display RGB'
        l.params.interpolation = 'Tetrahedral'
      }
      editing = null
      saveChange()
      panelUI()
      refresh()
    },
  })
  function adjustmentUI(l) {
    const effect = fx.get(l.effect)
    return group(
      effect?.name || 'Adjustment',
      (effect?.description ? help(effect.description) : '') +
        (fills.geometry(l) ? fills.axesButton() : '') +
        effect?.controls
          .map((c) => {
            const v = l.params?.[c.key] ?? c.default,
              key = 'params.' + c.key
            if (c.type === 'lookup') return lut.panel(l)
            if (c.type === 'curve') return curveGraphic()
            if (c.type === 'choice') return choice(key, c.title, v, c.choices)
            if (c.type === 'color') return inputColor(key, c.title, v)
            if (c.key === 'seed') return num(key, c.title, v, c.lo, c.hi, 1)
            return slider(key, c.title, v, c.lo, c.hi, c.step)
          })
          .join('') || '',
    )
  }
  let linked = true
  function transformOf(l) {
    const t = l.transform || {}
    const base = fitImage(l.kind === 'image' ? l.source : result.image, t.fit || 'actual', l.part)
    return {
      ...base,
      ...t,
      x: t.x ?? round((w - (t.width ?? base.width)) * 0.5),
      y: t.y ?? round((h - (t.height ?? base.height)) * 0.5),
    }
  }
  function transformPanel(l) {
    const t = transformOf(l)
    const source = result.images[l.source || 0],
      file = result.sources?.[l.source || 0],
      part = file?.parts?.[l.part]
    return (
      (l.kind === 'image'
        ? group(
            'Source',
            choice(
              'source',
              'Image',
              l.source || 0,
              result.images.map((image, i) => [i, i + 1 + ' · ' + image.name]),
            ) +
              (file?.parts
                ? choice('part', 'File layer', l.part ?? 'base', [
                    ['base', file.part != null ? 'Source layer' : 'Merged image'],
                    ...file.parts.map((p, i) => [i, i + 1 + ' · ' + p.name]),
                  ]) +
                  (part?.hasMask
                    ? check('usePartMask', 'Apply saved pixel mask', l.usePartMask ?? part.usePartMask)
                    : '')
                : result.images.length < 2
                  ? help(
                      'This layer uses the same image as an inset. Add another source in Image Lab to combine two files.',
                    )
                  : '') +
              ['t', 'z']
                .filter((k) => source?.shape[k] > 1)
                .map((k) =>
                  slider(
                    'position.' + k,
                    k === 't' ? 'Time point' : 'Z slice',
                    (l.position?.[k] ?? source.display[k]) + 1,
                    1,
                    source.shape[k],
                  ),
                )
                .join(''),
          )
        : '') +
      group(
        'Transform',
        row(
          cmds('actual', 'scan', 'Original') +
            cmds('contain', 'minimize-2', 'Fit') +
            cmds('cover', 'maximize-2', 'Fill') +
            cmds('stretch', 'expand', '', 'Stretch to canvas'),
        ) +
          both(
            num('transform.x', 'X', t.x, -100000, 100000, 0.01),
            num('transform.y', 'Y', t.y, -100000, 100000, 0.01),
          ) +
          both(
            num('transform.width', 'Width', t.width, 0.01, 100000, 0.01),
            num('transform.height', 'Height', t.height, 0.01, 100000, 0.01),
          ) +
          check('linked', 'Lock proportions', linked) +
          slider('transform.angle', 'Rotation (°)', t.angle || 0, -360, 360, 0.1) +
          slider('transform.skew', 'Shear (°)', t.skew || 0, -85, 85, 0.1) +
          both(check('transform.flipX', 'Flip X', t.flipX), check('transform.flipY', 'Flip Y', t.flipY)) +
          choice('transform.interpolation', 'Resampling', t.interpolation || 'Cubic', [
            'Cubic',
            'Linear',
            'Nearest',
          ]),
      )
    )
  }
  function panelUI(reset = false) {
    const prior = reset ? 0 : panel.scrollTop
    const l = selected()
    if (!l) {
      panel.innerHTML =
        '<div class="px-start">' +
        ico('layers') +
        '<h4>Edit a display copy</h4>' +
        help('Add a layer to adjust color, paint, combine images or hide the background.') +
        cmds(
          'gallery',
          'layout-grid',
          'Browse adjustments',
          'Preview adjustments on this image',
          'border lab-link',
        ) +
        ['levels', 'curves', 'hsl', 'sharp'].map((e) => cmds('fx:' + e, 'plus', fx.get(e).name)).join('') +
        cmds('add-opacity', 'eraser', 'Remove background') +
        cmds('add-repair', 'bandage', 'Inpaint or patch') +
        warp.addMenu() +
        '</div>'
    } else if (tab === 'mask') panel.innerHTML = masks.panel(l, showMask)
    else
      panel.innerHTML =
        (l.kind === 'warp' ? warp.panel(l, tool === 'warp') : '') +
        group(
          'Layer',
          f('name', 'Name', named(l), 'text', { maxlength: 100 }) +
            (l.kind === 'opacity'
              ? ''
              : choice('blend', 'Blend', l.blend || 'normal', controls(catalog.modes))) +
            slider('opacity', 'Opacity (%)', round((l.opacity ?? 1) * 100)) +
            (['image', 'fill'].includes(l.kind) ? check('behind', 'Behind image', l.behind) : '') +
            (!l.behind && l.kind !== 'opacity' ? check('clip', 'Protect transparency', l.clip) : ''),
        ) +
        (l.kind === 'warp'
          ? ''
          : l.kind === 'repair'
            ? repairPanel(l)
            : l.kind === 'adjust'
              ? adjustmentUI(l)
              : l.kind === 'paint'
                ? brushFields(false)
                : l.kind === 'fill'
                  ? fills.fillPanel(l)
                  : l.kind === 'opacity'
                    ? help('Use Mask to choose the areas to erase.') +
                      cmds('mask', 'scan', 'Edit mask', 'Edit the erased area', 'border')
                    : transformPanel(l))
    if (l?.kind === 'fill' && tab === 'edit') fills.bind(l)
    if (tool === 'prompts' && !selection.supported(masks.current(l))) {
      tool = 'hand'
      tools()
      marks()
    }
    if (tool === 'patch' && !value('params.dx')) {
      tool = 'hand'
      tools()
      marks()
    }
    if (tool === 'axes' && !axesFor(l)) {
      tool = 'hand'
      tools()
      marks()
    }
    if (l?.effect === 'color_lut' && tab === 'edit') lut.bind(panel, l)
    if (l?.effect === 'curves' && tab === 'edit') curveEditor(l)
    if (tab === 'mask' && masks.current(l)?.kind === 'curve')
      curveEditor({ params: masks.current(l) }, true)
    panel.scrollTop = prior
    icons()
  }
  function curveEditor(l, mask = false) {
    const s = q('.px-curve svg')
    const get = () =>
      l.params?.knots ??
      (mask
        ? [
            [0, 0],
            [255, 255],
          ]
        : fx.get('curves').controls.find((c) => c.type === 'curve').default)
    let id = -1
    function draw() {
      const pts = get()
      const ticks = [0, 64, 128, 192, 255]
      // Hermite interpolation matches the monotone PCHIP tone curve used in export.
      const widths = pts.slice(1).map(([v], i) => v - pts[i][0])
      const slopes = pts.slice(1).map(([, v], i) => (v - pts[i][1]) / widths[i])
      const edge = (a, b, h, k) => {
        const m = ((2 * h + k) * a - h * b) / (h + k)
        return Math.sign(m) !== Math.sign(a)
          ? 0
          : Math.sign(a) !== Math.sign(b) && Math.abs(m) > Math.abs(3 * a)
            ? 3 * a
            : m
      }
      const d = pts.map((v, i) => {
        if (slopes.length === 1) return slopes[0]
        if (!i) return edge(slopes[0], slopes[1], widths[0], widths[1])
        if (i === pts.length - 1) return edge(slopes.at(-1), slopes.at(-2), widths.at(-1), widths.at(-2))
        const a = slopes[i - 1],
          b = slopes[i],
          u = 2 * widths[i] + widths[i - 1],
          v2 = widths[i] + 2 * widths[i - 1]
        return a * b <= 0 ? 0 : (u + v2) / (u / a + v2 / b)
      })
      let path = 'M0 ' + (255 - pts[0][1]) + ' H' + pts[0][0]
      pts.slice(1).forEach(([x, y], i) => {
        const [u, v] = pts[i],
          t = widths[i] / 3
        path += 'C ' + [u + t, 255 - v - d[i] * t, x - t, 255 - y + d[i + 1] * t, x, 255 - y].join(' ')
      })
      s.innerHTML =
        ticks.map((n) => '<path d="M' + n + ' 0V255 M0 ' + n + 'H255" stroke="#dedfee"/>').join('') +
        '<path d="M0 255L255 0" stroke="#a8abbe" stroke-dasharray="4 4"/><path d="' +
        path +
        'H255" fill="none" stroke="#7050DE" stroke-width="2.75"/>' +
        pts
          .map(
            ([x, y], i) =>
              '<circle cx="' +
              x +
              '" cy="' +
              (255 - y) +
              '" r="5" stroke="#6548d5" stroke-width="2" fill="' +
              (i === id ? '#6246ce' : 'white') +
              '"/>',
          )
          .join('')
      q('#pxPoint').textContent = id < 0 ? 'Input → Output' : pts[id][0] + ' → ' + pts[id][1]
    }
    const coords = (e) => {
      const r = s.getBoundingClientRect()
      return [
        clip(Math.round(((e.clientX - r.left) / r.width) * 271) - 8, 0, 255),
        clip(263 - Math.round(((e.clientY - r.top) / r.height) * 271), 0, 255),
      ]
    }
    const closest = ([x, y]) => get().findIndex(([u, v]) => Math.hypot(u - x, v - y) < 10)
    s.oncontextmenu = (e) => {
      e.preventDefault()
      const i = closest(coords(e))
      if (i < 0 || get().length <= 2) return
      ;(l.params ||= {}).knots = get().filter((v, j) => j !== i)
      id = -1
      draw()
      saveChange()
      refresh()
    }
    s.onpointerdown = (e) => {
      if (e.button) return
      e.preventDefault()
      let v = coords(e)
      const points = clone(get())
      id = closest(v)
      if (id < 0) {
        if (points.length >= 40 || points.some((pt) => pt[0] === v[0])) return
        points.push(v)
        points.sort((a, b) => a[0] - b[0])
        id = points.indexOf(v)
      }
      ;(l.params ||= {}).knots = points
      s.setPointerCapture(e.pointerId)
      draw()
    }
    s.onpointermove = (e) => {
      if (id < 0) return
      const [x, y] = coords(e),
        points = get()
      points[id] = [
        clip(x, id ? points[id - 1][0] + 1 : 0, id < points.length - 1 ? points[id + 1][0] - 1 : 255),
        y,
      ]
      draw()
      refresh(85)
    }
    s.onpointerup = s.onpointercancel = () => {
      if (id >= 0) {
        id = -1
        draw()
        saveChange()
        refresh()
      }
    }
    draw()
  }

  function update(key, v, final = false) {
    const l = selected()
    if (!l) return
    if (key === 'linked') {
      linked = v
      return
    }
    if (key === 'showMask') {
      showMask = v
      panelUI()
      showSplit()
      refresh()
      return
    }
    if (key === 'opacity' || ['brush.hardness', 'brush.flow', 'brush.strength'].includes(key)) v /= 100
    const [scope, name] = key.split('.')
    if (scope === 'prompt') {
      selection.settings(name, v)
      if (name === 'view' || name === 'level') refresh()
      marks()
      return
    }
    if (l.kind === 'warp' && ['wa', 'wp', 'wb'].includes(scope)) {
      const change = warp.update(l, scope, name, v)
      if (change.save) {
        saveChange(editing === key)
        editing = final ? null : key
      }
      if (change.rebuild) panelUI()
      if (change.preview && tool !== 'warp') chooseTool('warp')
      if (change.save || change.preview) refresh(final ? 20 : 80)
      marks()
      return
    }
    if (scope === 'brush') {
      brush[name] = v
      if (name === 'mode') {
        sample = null
        tool = 'brush'
        panelUI()
      }
      tools()
      marks()
      return
    }
    if (key === 'stop.preset') return fills.choose(l, 'grPreset', v)
    const rebuild = [
      'mask.kind',
      'mask.combine',
      'retain',
      'mask.method',
      'params.method',
      'behind',
      'source',
      'part',
      'gradient',
      'pattern',
    ].includes(key)
    if (key === 'mask.kind') {
      masks.source(l, v)
      selection.reset()
      if (selection.supported(masks.current(l))) {
        tool = 'prompts'
        tools()
      }
    } else if (scope === 'stop') {
      fills.update(l, name, v, final)
    } else if (key === 'source') {
      l.source = +v
      delete l.part
      delete l.usePartMask
      delete l.position
      l.transform = fitImage(l.source, 'contain')
    } else if (key === 'part') {
      if (v === 'base') {
        delete l.part
        delete l.usePartMask
        l.transform = fitImage(l.source, 'contain')
      } else {
        l.part = +v
        const part = result.sources[l.source || 0].parts[l.part]
        l.usePartMask = part.usePartMask
        l.name = part.name
        const { x, y, width, height } = part
        l.transform = { x, y, width, height }
      }
    } else if (scope === 'transform') {
      const prev = transformOf(l)
      l.transform = { ...prev, [name]: v }
      if (linked && ['width', 'height'].includes(name)) {
        const other = name === 'width' ? 'height' : 'width'
        l.transform[other] = Math.max(0.01, round((v * prev[other]) / prev[name]))
        const e = value('transform.' + other)
        if (e) e.value = l.transform[other]
      }
    } else if (name) {
      if (scope === 'mask') masks.active(l)[name] = ['index', 'image'].includes(name) ? +v : v
      else (l[scope] ||= {})[name] = scope === 'position' ? v - 1 : v
    } else l[key] = v
    const together = editing === key
    saveChange(together)
    editing = final ? null : key
    if (key === 'mask.snap') {
      if (final) panelUI()
    } else if (rebuild) panelUI()
    if (key === 'mode') fills.repaint(l)
    if (['name', 'opacity', 'source', 'part'].includes(key) || scope === 'mask') stackUI()
    marks()
    if (key !== 'name') refresh(final ? 20 : 95)
  }
  function change(e) {
    e.stopPropagation()
    const t = e.target,
      key = t.dataset.pval
    if (!key) return
    const final = e.type === 'change'
    const type = t.type
    if (!final && ['checkbox', 'select-one'].includes(type)) return
    const numeric = ['range', 'number'].includes(type)
    if (numeric && (t.value === '' || !Number.isFinite(t.valueAsNumber) || !t.checkValidity())) return
    const v = numeric ? t.valueAsNumber : type === 'checkbox' ? t.checked : t.value
    if (numeric) for (const other of all('[data-pval="' + key + '"]')) if (other !== t) other.value = v
    update(key, v, final)
  }
  root.addEventListener('change', change)
  root.addEventListener('input', change)
  q('#pxAdd').onchange = (e) => {
    if (e.target.value) add('adjust', e.target.value)
    e.target.value = ''
  }
  stack.ondragstart = (e) => {
    const item = e.target.closest('[data-index]')
    if (!item) return
    moving = +item.dataset.index
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', String(moving))
  }
  stack.ondragover = (e) => {
    if (moving === null) return
    e.preventDefault()
    const item = e.target.closest('[data-index]')
    for (const node of all('.px-item')) node.classList.toggle('px-target', node === item)
  }
  stack.ondrop = (e) => {
    if (moving === null) return
    e.preventDefault()
    const item = e.target.closest('[data-index]')
    if (item) move(moving, +item.dataset.index)
    moving = null
  }
  stack.ondragend = () => {
    moving = null
    all('.px-target').forEach((el) => el.classList.remove('px-target'))
  }
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-px]')
    if (!e.target.closest('summary')) q('#pxMore').open = false
    if (!b || b.disabled) return
    e.preventDefault()
    editing = null
    const [cmd, arg] = b.dataset.px.split(':')
    const l = selected()
    if (cmd === 'patchTool') return chooseTool(tool === 'patch' ? 'hand' : 'patch')
    if (cmd === 'pickTool') {
      selection.tool(arg)
      chooseTool('prompts')
      return
    }
    if (cmd === 'pickLast' || cmd === 'pickReset') {
      selection.clear(masks.active(l), cmd === 'pickReset')
      saveChange()
      panelUI()
      marks()
      refresh(0)
      return
    }
    if (cmd === 'axes') return chooseTool(tool === 'axes' ? 'hand' : 'axes')
    if (l?.kind === 'fill' && cmd.startsWith('gr')) return fills.choose(l, cmd, arg)
    if (cmd === 'warpAdd') return add('warp', arg)
    if (cmd.startsWith('warp') && cmd !== 'warp' && l?.kind === 'warp') {
      warp.click(l, cmd, arg)
      saveChange()
      chooseTool('warp')
      refresh(0)
      return
    }
    if (cmd === 'fx') return add('adjust', arg)
    if (cmd.startsWith('add-')) return add(cmd.slice(4))
    if (cmd === 'baseVisible') {
      hideBase = !hideBase
      saveChange()
      stackUI()
      refresh()
      return
    }
    if (cmd === 'eye') {
      layers[+arg].visible = layers[+arg].visible === false
      saveChange()
      stackUI()
      refresh()
      return
    }
    if (cmd === 'sel' || cmd === 'msk') return select(+arg, cmd === 'sel' ? 'edit' : 'mask')
    if (cmd === 'edit' || cmd === 'mask') return select(at, cmd)
    if (cmd === 'up' || cmd === 'down') return move(at, at + (cmd === 'up' ? 1 : -1))
    if (cmd === 'undo' || cmd === 'redo') return undo(cmd === 'redo')
    if (cmd === 'gallery') {
      return imageEffectGallery(ui, {
        form,
        fx,
        request: () =>
          run(
            { ...recipe, hideBase, layers: clone(layers.slice(0, at + 1)) },
            {
              returnPreview: false,
              thresholdPreview: false,
              effectSheet: { width: 180, labels: false, columns: 8 },
            },
          ),
        select: (id) => add('adjust', id),
      })
    }
    if (cmd === 'compare') {
      if (!before) {
        try {
          const res = await run(
            { ...recipe, hideBase: false, layers: [] },
            { maxSide: 2200, thresholdPreview: false },
          )
          if (!open()) return
          before = res.preview
          q('#pxBefore').src = before
        } catch (e) {
          err.textContent = e.message
          return
        }
      }
      if (showMask) {
        showMask = false
        panelUI()
        refresh()
      }
      compare = !compare
      showSplit()
      return
    }
    if (cmd === 'in' || cmd === 'out') return changeZoom(cmd === 'in' ? 1.25 : 0.8)
    if (cmd === 'fit' || cmd === 'native') {
      zoom = cmd === 'native' ? 1 : 0
      resize()
      return
    }
    if (cmd === 'sample') {
      sample = null
      chooseTool('brush')
      return
    }
    if (cmd === 'color') {
      picking = arg
      showSplit()
      refresh(0)
      chooseTool('picker')
      return
    }
    if (['brush', 'move', 'hand', 'picker', 'hide', 'reveal', 'warp'].includes(cmd)) return chooseTool(cmd)
    if (!l) return
    if (cmd.startsWith('mask') || cmd === 'clearMask') {
      const changed = masks.act(l, cmd, arg)
      if (!l.mask && l.kind === 'repair') l.mask = { kind: 'empty' }
      if (selection.supported(masks.current(l))) {
        tool = 'prompts'
        tools()
      }
      if (!l.mask && showMask) {
        showMask = false
        showSplit()
      }
      panelUI(true)
      stackUI()
      if (changed) {
        saveChange()
        refresh(0)
      }
      return
    }
    if (cmd === 'duplicate') {
      if (layers.length >= catalog.maxLayers) {
        err.textContent = 'Use up to ' + catalog.maxLayers + ' layers.'
        return
      }
      const item = clone(l)
      item.name = named(l).slice(0, 93) + ' copy'
      layers.splice(++at, 0, item)
    } else if (cmd === 'delete') {
      layers.splice(at, 1)
      at = Math.min(at, layers.length - 1)
    } else if (cmd === 'last') {
      ;(tab === 'mask' ? masks.current(l) : l).strokes.pop()
    } else if (cmd === 'linear') {
      ;(tab === 'mask' ? masks.active(l) : (l.params ||= {})).knots = [
        [0, 0],
        [255, 255],
      ]
    } else if (['actual', 'contain', 'cover', 'stretch'].includes(cmd))
      l.transform = fitImage(l.kind === 'image' ? l.source : result.image, cmd, l.part)
    else return
    saveChange()
    if (['last', 'linear'].includes(cmd)) {
      panelUI()
      stackUI()
      marks()
    } else select(at)
    refresh()
  })
  const xy = (e) => {
    const r = frame.getBoundingClientRect()
    if (tool === 'axes' || (tool === 'warp' && selected()?.params?.method !== 'liquify'))
      return [round(((e.clientX - r.left) * w) / r.width), round(((e.clientY - r.top) * h) / r.height)]
    return [
      round(clip(((e.clientX - r.left) * w) / r.width, 0, w)),
      round(clip(((e.clientY - r.top) * h) / r.height, 0, h)),
    ]
  }
  function rotation(l = selected()) {
    const t = transformOf(l),
      r = t.angle || 0
    return { ...t, cx: t.x + t.width / 2, cy: t.y + t.height / 2, r }
  }
  function marks(pos) {
    if (!open()) return
    const scale = 1 / ratio
    const l = selected()
    let html = ''
    if (l && tool === 'patch' && (drag?.patch || pos)) {
      const [x, y] = drag?.patch || pos,
        u = x + Number(l.params?.dx ?? 40),
        v = y + Number(l.params?.dy ?? 0)
      html =
        '<g fill="none" stroke="#fff" stroke-width="' +
        2 * scale +
        '"><path d="M' +
        x +
        ' ' +
        y +
        'L' +
        u +
        ' ' +
        v +
        '" stroke-dasharray="' +
        scale * 5 +
        ' ' +
        scale * 4 +
        '"/><circle cx="' +
        x +
        '" cy="' +
        y +
        '" r="' +
        scale * 7 +
        '" fill="#694ed7"/><circle cx="' +
        u +
        '" cy="' +
        v +
        '" r="' +
        scale * 7 +
        '" fill="#12af94"/></g>'
    }
    if (l && tool === 'prompts') html = selection.marks(masks.current(l), scale, pos, drag)
    if (l && tool === 'axes') html = fills.handles(axesFor(l), scale)
    if (l && tool === 'warp') html = warp.marks(l, scale, pos)
    if (l && tool === 'move') {
      const { x, y, width, height, r, cx, cy, skew } = rotation()
      const a = 5 * scale
      html +=
        '<g transform="rotate(' +
        r +
        ' ' +
        cx +
        ' ' +
        cy +
        ')" stroke="#6751DF" stroke-width="' +
        1.5 * scale +
        '">' +
        '<rect x="' +
        x +
        '" y="' +
        y +
        '" width="' +
        width +
        '" height="' +
        height +
        '" fill="none" stroke="#fff" stroke-width="' +
        3 * scale +
        '"/>' +
        '<rect x="' +
        x +
        '" y="' +
        y +
        '" width="' +
        width +
        '" height="' +
        height +
        '" fill="transparent" stroke-dasharray="' +
        6 * scale +
        ' ' +
        3 * scale +
        '"/>' +
        '<rect data-handle="resize" x="' +
        (x + width - a) +
        '" y="' +
        (y + height - a) +
        '" width="' +
        2 * a +
        '" height="' +
        2 * a +
        '" fill="white"/>' +
        '<line x1="' +
        cx +
        '" x2="' +
        cx +
        '" y1="' +
        y +
        '" y2="' +
        (y - 22 * scale) +
        '"/>' +
        '<circle data-handle="rotate" cx="' +
        cx +
        '" cy="' +
        (y - 22 * scale) +
        '" r="' +
        a * 1.25 +
        '" stroke="white" fill="#6851da"/></g>'
    }
    if (tool === 'brush' && sample && ['clone', 'heal'].includes(brush.mode)) {
      const [x, y] = sample,
        a = 8 * scale
      html +=
        '<path d="M' +
        (x - a) +
        ' ' +
        y +
        'h' +
        a * 2 +
        ' M' +
        x +
        ' ' +
        (y - a) +
        'v' +
        a * 2 +
        '" stroke="black" stroke-width="' +
        3 * scale +
        '"/><circle cx="' +
        x +
        '" cy="' +
        y +
        '" r="' +
        a +
        '" stroke="white" stroke-width="' +
        1.5 * scale +
        '" fill="none"/>'
    }
    if (drag?.points?.length) {
      const color =
        tool === 'hide'
          ? '#ff4776'
          : tool === 'reveal'
            ? '#57eac7'
            : brush.mode === 'paint'
              ? brush.color
              : '#9ba1ff'
      const pts = drag.points
      html +=
        '<polyline points="' +
        pts.map((v) => v.join(',')).join(' ') +
        ' ' +
        pts.at(-1).join(',') +
        '" stroke="' +
        color +
        '" stroke-opacity="' +
        Math.max(0.2, brush.flow * 0.75) +
        '" stroke-linecap="round" stroke-linejoin="round" stroke-width="' +
        brush.radius * 2 +
        '" fill="none"/>'
    }
    if (pos && ['brush', 'reveal', 'hide'].includes(tool)) {
      const attrs = ' cx="' + pos[0] + '" cy="' + pos[1] + '" r="' + brush.radius + '" fill="none" '
      html +=
        '<circle' +
        attrs +
        'stroke="#000" stroke-width="' +
        2.5 * scale +
        '"/><circle' +
        attrs +
        'stroke="#fff" stroke-width="' +
        1.3 * scale +
        '"/>'
    }
    svg.innerHTML = html
  }
  function pipette(pos) {
    const img = q('#pxImage')
    if (pending || processing || !img.complete || !img.naturalWidth) return
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const ctx = canvas.getContext('2d')
    const x = Math.min(img.naturalWidth - 1, Math.floor((pos[0] * img.naturalWidth) / w))
    const y = Math.min(img.naturalHeight - 1, Math.floor((pos[1] * img.naturalHeight) / h))
    ctx.drawImage(img, x, y, 1, 1, 0, 0, 1, 1)
    const v =
      '#' +
      Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3))
        .map((n) => n.toString(16).padStart(2, '0'))
        .join('')
    const key = picking || panel.querySelector('input[type=color]')?.dataset.pval
    if (key) update(key, v, true)
    else brush.color = v
    chooseTool(key && key !== 'brush.color' ? 'hand' : 'brush')
  }
  screen.onpointerdown = (e) => {
    if (e.button > 1 || drag) return
    const l = selected(),
      p = xy(e)
    e.preventDefault()
    screen.focus()
    if (tool === 'hand' || e.button === 1 || (e.shiftKey && tool === 'picker')) {
      drag = { pan: true, x: e.clientX, y: e.clientY, left: screen.scrollLeft, top: screen.scrollTop }
    } else if (tool === 'picker') return pipette(p)
    else if (!l) return
    else if (tool === 'patch') {
      if (!e.target.closest('#pxFrame')) return
      drag = { patch: p, saved: clone(l) }
    } else if (tool === 'prompts') {
      if (!e.target.closest('#pxFrame')) return
      try {
        drag = selection.start(masks.current(l), e, p)
      } catch (ex) {
        err.textContent = ex.message
        return
      }
    } else if (tool === 'axes') {
      const g = axesFor(l)
      if (!g || !e.target.closest('#pxFrame')) return
      drag = { axis: e.target.dataset.axis || 'center', g, saved: clone(l) }
      if (!e.target.dataset.axis) {
        fills.dragAxis(l, drag, p, e.shiftKey)
        refresh(50)
      }
    } else if (tool === 'warp') {
      if (!e.target.closest('#pxFrame')) return
      try {
        drag = warp.start(l, e, p, 1 / ratio)
        if (!drag) return
        panelUI()
      } catch (ex) {
        err.textContent = ex.message
        return
      }
    } else if (tool === 'move') {
      const t = rotation()
      drag = {
        handle: e.target.dataset.handle || 'move',
        p,
        t,
        rotation: (Math.atan2(p[1] - t.cy, p[0] - t.cx) * 180) / Math.PI,
      }
    } else if (tool === 'brush' && ['clone', 'heal'].includes(brush.mode) && (!sample || e.altKey)) {
      sample = p
      panelUI()
      marks()
      status()
      return
    } else {
      if (!e.target.closest('#pxFrame')) return
      drag = { points: [p] }
    }
    screen.setPointerCapture(e.pointerId)
    marks(p)
    status()
  }
  function moveLayer(e, p) {
    const l = selected(),
      { t, handle } = drag
    const dx = p[0] - drag.p[0],
      dy = p[1] - drag.p[1]
    const patch = {}
    if (handle === 'rotate') {
      const angle = (Math.atan2(p[1] - t.cy, p[0] - t.cx) * 180) / Math.PI - drag.rotation + t.r
      patch.angle = e.shiftKey ? Math.round(angle / 15) * 15 : round((((angle % 360) + 540) % 360) - 180)
    } else if (handle === 'resize') {
      // Keep the opposite corner fixed in document coordinates.
      const a = (t.r * Math.PI) / 180,
        c = Math.cos(a),
        s = Math.sin(a)
      let width = Math.max(1, t.width + dx * c + dy * s)
      let height = Math.max(1, t.height + dy * c - dx * s)
      if (linked !== e.shiftKey) {
        if (Math.abs(width / t.width - 1) > Math.abs(height / t.height - 1))
          height = (width * t.height) / t.width
        else width = (height * t.width) / t.height
      }
      const dw = width - t.width,
        dh = height - t.height
      Object.assign(patch, {
        width: round(width),
        height: round(height),
        x: round(t.x + ((c - 1) * dw - s * dh) / 2),
        y: round(t.y + (s * dw + (c - 1) * dh) / 2),
      })
    } else {
      patch.x = round(t.x + dx)
      patch.y = round(t.y + dy)
    }
    Object.assign((l.transform ||= {}), patch)
    for (const k of Object.keys(patch))
      for (const el of all('[data-pval="transform.' + k + '"]')) el.value = patch[k]
    refresh(60)
  }
  screen.onpointermove = (e) => {
    const p = xy(e)
    if (drag?.pan) {
      screen.scrollLeft = drag.left - e.clientX + drag.x
      screen.scrollTop = drag.top - e.clientY + drag.y
      return
    }
    if (drag?.warp) {
      warp.drag(selected(), e, drag, p)
      if (!timer) refresh(30)
    }
    if (drag?.patch) {
      const params = (selected().params ||= {})
      for (const [j, key] of ['dx', 'dy'].entries()) {
        params[key] = Math.round(p[j] - drag.patch[j])
        value('params.' + key).value = params[key]
      }
      if (!timer) refresh(80)
    }
    if (drag?.prompts) selection.drag(masks.current(selected()), drag, p)
    if (drag?.axis) {
      fills.dragAxis(selected(), drag, p, e.shiftKey)
      if (!timer) refresh(30)
    }
    if (drag?.handle) moveLayer(e, p)
    if (drag?.points) {
      const last = drag.points.at(-1)
      if (drag.points.length < 12000 && Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.35)
        drag.points.push(p)
    }
    marks(p)
  }
  screen.ondblclick = (e) => {
    if (tool === 'warp' && e.target.dataset.pin != null && selected()?.kind === 'warp') {
      warp.click(selected(), 'warpPin')
      saveChange()
      panelUI()
      marks()
      refresh()
    }
  }
  screen.onpointerleave = () => {
    if (!drag) marks()
  }
  screen.onpointerup = screen.onpointercancel = (e) => {
    if (!drag) return
    const d = drag
    drag = null
    const l = selected()
    if (d.prompts && l) {
      if (e.type === 'pointercancel') Object.assign(masks.current(l), d.saved)
      else saveChange()
      refresh(0)
      panelUI()
      stackUI()
    }
    if ((d.warp || d.axis || d.patch) && l) {
      if (e.type === 'pointercancel') layers[at] = d.saved
      else saveChange()
      refresh(0)
      panelUI()
      stackUI()
    }
    if (d.points && l && e.type !== 'pointercancel') {
      const stroke = { ...brush, points: d.points }
      let dest = l
      if (tool === 'hide' || tool === 'reveal') {
        dest = masks.active(l)
        stroke.mode = tool
      } else if (['clone', 'heal'].includes(brush.mode) && sample) stroke.sample = clone(sample)
      if (stroke.mode !== 'smudge' || d.points.length > 1) {
        ;(dest.strokes ||= []).push(stroke)
        saveChange()
        refresh(0)
        panelUI()
        stackUI()
      }
    }
    if (d.handle) {
      saveChange()
      refresh(0)
    }
    marks()
    status()
  }
  screen.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey || e.metaKey || !zoom) {
        e.preventDefault()
        changeZoom(e.deltaY < 0 ? 1.12 : 1 / 1.12)
      }
    },
    { passive: false },
  )
  form.addEventListener('keydown', (e) => {
    const field = e.target.closest('input,select,textarea')
    if (e.key === 'Enter' && field) {
      e.preventDefault()
      field.blur()
      return
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !field) {
      e.preventDefault()
      undo(e.shiftKey)
      return
    }
    if (field) return
    if (tool === 'prompts' && !drag) {
      if (['Backspace', 'Delete'].includes(e.key)) {
        e.preventDefault()
        command('pickLast')?.click()
        return
      }
      if (e.key === '[' || e.key === ']') {
        const t = value('prompt.radius')
        if (t) {
          selection.settings(
            'radius',
            clip(+t.value + (e.key === '[' ? -1 : 1) * Math.max(1, Math.round(t.value * 0.1)), 1, +t.max),
          )
          panelUI()
          marks()
        }
        return
      }
    }
    if (tool === 'axes' && e.key.startsWith('Arrow') && !drag && axesFor(selected())) {
      const g = axesFor(selected()),
        delta = e.shiftKey ? 10 : 1
      const x = g.cx + (e.key === 'ArrowRight' ? delta : e.key === 'ArrowLeft' ? -delta : 0)
      const y = g.cy + (e.key === 'ArrowDown' ? delta : e.key === 'ArrowUp' ? -delta : 0)
      e.preventDefault()
      fills.dragAxis(selected(), { axis: 'center', g }, [x, y], false)
      saveChange()
      marks()
      refresh(45)
      return
    }
    if (!drag && tool === 'warp' && selected()?.kind === 'warp' && warp.key(selected(), e)) {
      e.preventDefault()
      saveChange()
      panelUI()
      marks()
      refresh()
      return
    }
    if ((e.key === '[' || e.key === ']') && value('brush.radius')) {
      brush.radius = clip(
        brush.radius + (e.key === '[' ? -1 : 1) * Math.max(1, Math.round(brush.radius * 0.1)),
        0.5,
        +value('brush.radius').max,
      )
      panelUI()
      marks()
    }
    if (!only && ['Backspace', 'Delete'].includes(e.key) && at >= 0) {
      e.preventDefault()
      command('delete').click()
    }
    if (e.key.toLowerCase() === 'b') chooseTool('brush')
    if (e.key.toLowerCase() === 'h') chooseTool('hand')
    if (e.key.toLowerCase() === 'v') chooseTool('move')
  })
  preview = result.preview
  q('#pxImage').src = preview
  if (!layers.length && !hideBase && !result.thresholdPreview) {
    before = preview
    q('#pxBefore').src = before
  }
  select(at)
  resize()
  if (initialEffect && fx.has(initialEffect)) add('adjust', initialEffect)
  else if (result.thresholdPreview) refresh(0)
}
