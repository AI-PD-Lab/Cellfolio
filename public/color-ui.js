// Color studio works from a fixed copy. All edits, including saving global colors,
// commit together, so even a multi-artboard recolor takes one Undo.
acts.colorStudio = () => colorStudio()
acts.colorPalettes = () => colorStudio(true)
function colorStudio(startInBook = false) {
  const B = Artboards,
    C = ColorBook,
    P = ColorStyle,
    original = doc,
    selection = sel.slice()
  const boards = B.list(original)
  const here = B.active(original)
  const picks = original.things.filter((o) => selection.includes(o.id))
  const el = document.createElement('dialog')
  el.id = 'colorStudio'
  el.setAttribute('aria-label', 'Color studio')
  const q = (key) => el.querySelector('#cs-' + key),
    val = (key) => q(key).value
  const opts = (obj) =>
    Object.entries(obj)
      .map(([v, label]) => '<option value="' + esc(v) + '">' + esc(label) + '</option>')
      .join('')
  const choice = (k, labels, title) =>
    '<select id="cs-' +
    k +
    '" aria-label="' +
    title +
    '" title="' +
    title +
    '">' +
    opts(labels) +
    '</select>'
  const btn = (k, label, icon = '', title = label, cls = 'border') =>
    '<button class="' +
    cls +
    '" data-cs="' +
    k +
    '" title="' +
    title +
    '" aria-label="' +
    title +
    '">' +
    (icon ? ico(icon) : '') +
    label +
    '</button>'
  const check = (k, l, on = false) =>
    '<label class="cs-check"><input id="cs-' +
    k +
    '" type="checkbox" ' +
    (on ? 'checked' : '') +
    '>' +
    l +
    '</label>'
  const well = (k, color, l) =>
    '<input id="cs-' + k + '" type="color" title="' + l + '" aria-label="' + l + '" value="' + color + '">'
  const knob = (k, l, min, max, v, step = 1) =>
    '<label class="cs-knob"><span>' +
    l +
    '</span><input type="range" min="' +
    min +
    '" max="' +
    max +
    '" step="' +
    step +
    '" value="' +
    v +
    '" id="cs-' +
    k +
    '"><output id="cs-' +
    k +
    '-n">' +
    v +
    '</output></label>'
  const names = { ...C.methods, cycle: 'Apply in palette order', restore: 'Restore icon colors' }
  const override = new Map(),
    muted = new Set()
  let selected = '',
    current = '#5944B5',
    base = current,
    index = 0,
    compare = false,
    eyedrop = false
  let palette = C.palette(ScienceData.paints.orchard),
    saved = [],
    staging = false,
    stage = [],
    generation = 0,
    revision = 0,
    timer
  let info = { colors: [] },
    selectedRow,
    changes = new Map(),
    first = 0,
    shown = [],
    result,
    pageDoc,
    fail = '',
    note = ''
  const storeKey = 'cellfolio.image.palettes.v1'
  try {
    const list = JSON.parse(localStorage.getItem(storeKey))
    if (Array.isArray(list))
      saved = list
        .filter(
          (x) =>
            x &&
            typeof x.name === 'string' &&
            Array.isArray(x.colors) &&
            x.colors.length >= 2 &&
            x.colors.length <= 256 &&
            x.colors.every(C.valid),
        )
        .slice(0, 100)
  } catch {}
  el.innerHTML =
    '<div class="bdHead"><strong>' +
    ico('palette') +
    ' Color studio</strong><div class="spacer"></div><span class="cs-quick">' +
    btn('saveColors', 'Global colors', 'plus', 'Add this palette to the project’s Global colors on Apply') +
    btn('global', 'Open linked colors', 'link', 'Edit linked colors in a separate window') +
    '</span>' +
    btn('close', '', 'x', 'Close', '') +
    '</div>' +
    '<div class="cs-body"><div class="cs-left">' +
    '<div class="cs-row"><h2>Artwork</h2>' +
    choice(
      'scope',
      { ...(picks.length ? { selection: 'Selection' } : {}), board: 'Artboard', project: 'All artboards' },
      'Find and replace in',
    ) +
    '</div>' +
    '<div class="cs-row">' +
    check('icons', 'Icon paints', true) +
    check('hidden', 'Hidden layers') +
    '</div>' +
    '<input type="search" placeholder="Find hex, icon, text…" id="cs-search" aria-label="Find a source color">' +
    '<div class="cs-list-head"><span id="cs-found"></span><span class="spacer"></span>' +
    btn('all', 'All', '', 'Include all filtered colors', '') +
    btn('none', 'None', '', 'Exclude all filtered colors', '') +
    '</div>' +
    '<div id="cs-list"></div><div class="cs-row cs-paging" id="cs-paging">' +
    btn('back', '', 'chevron-left', 'Previous colors') +
    '<span id="cs-pos"></span>' +
    btn('more', '', 'chevron-right', 'Next colors') +
    '</div>' +
    '<div class="cs-hint" id="cs-hint"></div></div>' +
    '<div class="cs-center">' +
    '<div class="cs-previewbar"><div class="cs-pair">' +
    btn('before', 'Original', '', 'Show original', '') +
    btn('after', 'Preview', '', 'Show proposed colors', 'on') +
    '</div><div class="spacer"></div>' +
    choice(
      'view',
      {
        ...(picks.length ? { focus: 'Selection' } : {}),
        ...Object.fromEntries(boards.map((b) => ['board:' + b.id, b.name])),
      },
      'Preview area',
    ) +
    choice('proof', { ...Preflight.modes, normal: 'Full color' }, 'Simulate color vision') +
    '</div>' +
    '<div id="cs-stage"><div id="cs-sheet"></div></div>' +
    '<div class="cs-control"><div class="cs-row"><h2>Recolor</h2>' +
    choice('method', names, 'Method') +
    btn('reset', 'Reset', 'rotate-ccw', 'Clear artwork color changes', '') +
    '</div>' +
    '<div id="cs-auto" hidden><div id="cs-tune">' +
    knob('hue', 'Hue °', -180, 180, 25) +
    knob('chroma', 'Chroma %', 0, 300, 100) +
    knob('light', 'Lightness', -100, 100, 0) +
    '</div>' +
    '<div class="cs-row">' +
    knob('strength', 'Amount %', 0, 100, 100) +
    check('neutrals', 'Keep grays', true) +
    '</div></div>' +
    '<div id="cs-cycle" class="cs-row" hidden>Apply to ' +
    choice(
      'target',
      {
        color: 'Layer fills',
        stroke: 'Shape outlines',
        end: 'Gradient ends',
        graph: 'Graph series',
        diagram: 'Diagram steps',
      },
      'Paint target',
    ) +
    '</div>' +
    '<div class="cs-tip" id="cs-tip"></div>' +
    '<div id="cs-manual"><div class="cs-row"><span id="cs-origin"></span>' +
    ico('arrow-right') +
    well('color', current, 'Replacement color') +
    '<input aria-label="Hex color" id="cs-hex" maxlength="7" spellcheck="false">' +
    btn('pick', '', 'pipette', 'Sample a color from the preview') +
    btn('revert', '', 'undo-2', 'Restore this paint') +
    '<div class="spacer"></div><span id="cs-ratio"></span>' +
    well('bg', original.paper || '#ffffff', 'Contrast reference') +
    '</div>' +
    '<details id="cs-more"><summary>Color channels</summary><div class="cs-row">' +
    choice('space', { lch: 'OKLCh', rgb: 'RGB' }, 'Color model') +
    '<div id="cs-sliders"></div></div></details></div>' +
    '</div></div>' +
    '<div class="cs-right">' +
    '<div class="cs-row"><h2>Palette</h2><span class="spacer"></span>' +
    btn('reverse', '', 'arrow-left-right', 'Reverse swatch order', '') +
    btn('plus', '', 'plus', 'Append the chosen color', '') +
    btn('minus', '', 'minus', 'Remove this swatch', '') +
    '</div>' +
    '<select aria-label="Load palette" id="cs-library"></select>' +
    '<div id="cs-swatches"></div>' +
    '<div class="cs-row">' +
    well('swatch', '#2469B5', 'Edit swatch color') +
    '<input type="text" id="cs-label" maxlength="64" aria-label="Swatch name">' +
    btn('set', '', 'pipette', 'Update this swatch from the chosen color') +
    '</div>' +
    '<div class="cs-hint">Click a swatch to use it. Drag to reorder.</div>' +
    '<div class="cs-divider"></div><h2>Build a palette</h2>' +
    '<div class="cs-row">' +
    well('base', base, 'Start color') +
    choice('mode', C.modes, 'Harmony') +
    well('end', '#D56F33', 'End color') +
    '</div>' +
    '<div class="cs-row"><label>Colors <input id="cs-count" aria-label="Color count" type="number" min="2" max="64" value="8"></label><label id="cs-angle-row">Step ° <input id="cs-angle" type="number" min="1" max="180" value="28"></label></div>' +
    '<div class="cs-row cs-equal">' +
    btn('generate', 'Generate', 'sparkles') +
    btn('extract', 'Sample', 'scan', 'Sample visible colors from the preview') +
    '</div>' +
    '<div class="cs-divider"></div><h2>Keep &amp; share</h2>' +
    '<input id="cs-title" type="text" maxlength="64" aria-label="Palette name" value="Orchard">' +
    '<div class="cs-row cs-equal">' +
    btn('shelf', 'Save locally', 'bookmark-plus', 'Save a reusable palette on this device') +
    btn('file', 'Import', 'upload', 'Load a palette or sample colors from an image') +
    '</div>' +
    '<div class="cs-row">' +
    choice('format', C.formats, 'Palette format') +
    btn('export', 'Export', 'download') +
    '</div>' +
    '<input hidden type="file" id="cs-file" accept=".json,.ase,.aco,.gpl,.txt,.css,.jpg,.jpeg,.png,.webp,.gif,.avif">' +
    '<div class="cs-hint">Drop palette files or images here. Saved palettes also appear in Image Lab.</div>' +
    '</div></div>' +
    '<div class="bdFoot"><span id="cs-status" role="status"></span><div class="spacer"></div>' +
    btn('close', 'Cancel') +
    btn('apply', 'Apply', 'check', 'Apply changes to the figure', 'primary') +
    '</div>'
  document.body.append(el)
  const button = (k) => el.querySelector('[data-cs="' + k + '"]')
  const errorText = (err) => String(err?.message || err).replace(/^Command \d+ · \w+ · /, '')
  function status(msg, warn = false) {
    q('status').textContent = msg
    q('status').classList.toggle('bdError', warn)
  }
  const problem = (err) => status(errorText(err), true)
  const scope = () => val('scope')
  const method = () => val('method')
  const activeColors = () => palette.map((s) => s.color)
  const currentName = () => val('title').trim() || 'My colors'
  const proof = () => val('proof')
  const setBase = (c) => {
    base = c
    q('base').value = c
  }
  const actions = () => ({ scope: scope(), includeHidden: q('hidden').checked, icons: q('icons').checked })
  const manual = () => method() === 'exact'
  const limit = 128
  function selectColor(c, keep = true) {
    selected = c
    selectedRow = info.colors.find((row) => row.color === selected)
    if (manual()) {
      current = override.get(selected) || selected || current
      setBase(current)
    }
    channels()
    drawRows(keep)
  }
  async function inventory() {
    const token = ++generation
    staging = true

    button('apply').disabled = true
    status('Reading artwork…')
    const rows = P.scope(original, picks, actions())
    try {
      if (q('icons').checked) await loadDoc({ things: rows })
      if (token !== generation || !el.isConnected) return
      info = P.inspect(rows, q('icons').checked ? (key) => partSource({ key }) : null, q('hidden').checked)
      const notes = [
        info.locked ? info.locked + ' locked' : '',
        info.hidden && !q('hidden').checked ? info.hidden + ' hidden' : '',
      ].filter(Boolean)
      q('hint').textContent =
        (notes.length ? 'Skipped ' + notes.join(', ') + '. ' : '') +
        (info.linked
          ? 'Linked artwork can update other layers. Direct edits may break color links.'
          : 'Source paints include gradients and colors beneath overrides.')
      if (!info.colors.some((r) => r.color === selected)) selected = info.colors[0]?.color || ''
      filter()
      selectColor(selected)
      staging = false
      refresh()
    } catch (err) {
      if (token === generation) problem(err)
    }
  }
  function filter() {
    const s = val('search').trim().toLowerCase()
    const rows = info.colors.filter(
      (r) => !s || [r.color, ...r.kinds, ...r.keys.slice(0, 20)].join(' ').toLowerCase().includes(s),
    )
    shown = rows
    first = 0
    q('found').textContent = rows.length + ' color' + (rows.length === 1 ? '' : 's')
    q('paging').hidden = rows.length <= limit
    drawRows()
  }
  function drawRows(keep = false) {
    const end = Math.min(first + limit, shown.length)
    const list = q('list')
    if (!keep) list.scrollTop = 0
    list.innerHTML =
      shown
        .slice(first, end)
        .map((r, i) => {
          const v = r.color,
            dest = changes.get(v) || v
          return (
            '<div class="cs-entry' +
            (v === selected ? ' selected' : '') +
            '"><input data-cs-inc="' +
            v +
            '" type="checkbox" aria-label="Include ' +
            v +
            '" ' +
            (!muted.has(v) ? 'checked' : '') +
            '><button data-source="' +
            v +
            '" title="' +
            esc(r.kinds.join(', ') + ' · ' + r.count + ' uses') +
            '">' +
            '<i style="background:' +
            v +
            '"></i><span>' +
            v +
            '<small>' +
            r.layers +
            ' layer' +
            (r.layers > 1 ? 's' : '') +
            '</small></span><b>' +
            (v === dest ? '' : '→') +
            '</b><i style="background:' +
            dest +
            '" title="' +
            dest +
            '"></i></button></div>'
          )
        })
        .join('') ||
      '<div class="cs-empty">' +
        (info.total
          ? 'No matching colors.'
          : 'No editable paints.<br>Choose a wider scope or import a palette.') +
        '</div>'
    q('pos').textContent = first + 1 + '–' + end
    button('back').disabled = first === 0
    button('more').disabled = end >= shown.length
  }
  function channels(keep = false) {
    const c = C.describe(current, val('bg'))
    q('origin').style.background = selected || current
    q('origin').title = selected || current
    q('hex').value = current
    q('color').value = current
    q('ratio').textContent = c.contrast.toFixed(2) + ':1'
    q('ratio').style.background = c.contrast >= 4.5 ? '#e5f6ef' : c.contrast >= 3 ? '#fff1db' : '#fce8e7'
    q('ratio').style.color = c.contrast >= 4.5 ? '#126647' : c.contrast >= 3 ? '#864900' : '#982c32'
    q('ratio').title =
      'Contrast ratio against reference color ' +
      val('bg') +
      ' · ' +
      (c.contrast >= 4.5 ? 'At least 4.5:1' : c.contrast >= 3 ? 'Below 4.5:1' : 'Below 3:1')
    q('more').querySelector('summary').textContent = 'Color channels · ' + c.rgb.join('  /  ')
    if (!keep)
      q('sliders').innerHTML =
        val('space') === 'rgb'
          ? ['Red', 'Green', 'Blue'].map((l, i) => knob('c' + i, l, 0, 255, c.rgb[i])).join('')
          : knob('c0', 'Light %', 0, 100, +(c.oklch[0] * 100).toFixed(1), 0.1) +
            knob('c1', 'Chroma', 0, 0.4, +c.oklch[1].toFixed(3), 0.001) +
            knob('c2', 'Hue °', 0, 360, Math.round(c.oklch[2]))
    button('revert').disabled = !manual() || !override.has(selected)
  }
  function change(c, fromChannel = false) {
    c = C.hex(c)
    if (manual() && selected) {
      if (c === selected) override.delete(selected)
      else override.set(selected, c)
      muted.delete(selected)
    }
    current = c
    setBase(c)
    channels(fromChannel)
    schedule()
  }
  function options() {
    const m = method()
    changes = new Map()
    if (m === 'cycle')
      return { action: 'apply', ...actions(), target: val('target'), colors: activeColors() }
    if (m === 'restore') return { action: 'resetIcons', ...actions() }
    const params = {
      method: m,
      colors: activeColors(),
      base,
      hue: +val('hue'),
      chroma: +val('chroma'),
      light: +val('light'),
      strength: +val('strength'),
      keepNeutrals: q('neutrals').checked,
    }
    const mappings = []
    for (const { color: from, keys } of info.colors) {
      if (muted.has(from)) continue
      const to = manual() ? override.get(from) : C.recolor(from, params)
      if (!to || to === from) continue
      changes.set(from, to)
      mappings.push({ from, to, keys })
      if (mappings.length > 512)
        throw Error('Include at most 512 changed colors. Filter the list or narrow the scope.')
    }
    return mappings.length ? { action: 'map', ...actions(), mappings } : null
  }
  function setMethod() {
    const m = method(),
      auto = !['exact', 'cycle', 'restore'].includes(m)
    q('auto').hidden = !auto
    q('tune').hidden = m !== 'tune'
    q('cycle').hidden = m !== 'cycle'
    q('manual').hidden = !['exact', 'tint'].includes(m)
    q('tip').textContent = {
      exact: selected
        ? 'Choose a paint on the left, then pick its replacement.'
        : 'Choose an artwork color or build a palette.',
      tune: 'Adjust checked paints in OKLCh. Out-of-gamut chroma is reduced.',
      gray: 'Keep the original OKLab lightness of each checked color.',
      match: 'Match each checked paint to the closest swatch in OKLab.',
      ramp: 'Dark paints map to the first swatch, light paints to the last.',
      tint: 'Choose one hue and chroma for all checked paints. Lightness is preserved.',
      restore: 'Remove recoloring from library icons. Part edits are preserved.',
      cycle: 'Cycle through swatches in layer order. Applies to every eligible layer in scope.',
    }[m]
    el.classList.toggle('cs-direct', ['cycle', 'restore'].includes(m))
    if (manual()) current = override.get(selected) || selected || current
    if (m === 'tint') current = base
    channels()
    refresh()
  }
  function schedule() {
    clearTimeout(timer)
    button('apply').disabled = true
    timer = setTimeout(refresh, 70)
  }
  function setStatus() {
    status(
      fail ||
        note ||
        [
          changes.size
            ? changes.size + ' color' + (changes.size === 1 ? '' : 's') + ' to replace'
            : method() === 'cycle'
              ? 'Apply in palette order'
              : method() === 'restore'
                ? 'Restore source artwork'
                : '',
          stage.length ? stage.length + ' swatch' + (stage.length === 1 ? '' : 'es') + ' to add' : '',
        ]
          .filter(Boolean)
          .join(' · ') ||
        'Edits are previewed until you apply.',
      !!fail,
    )
    note = ''
  }
  function refresh() {
    clearTimeout(timer)
    if (staging || !el.isConnected) return
    fail = ''
    result = null
    try {
      const opt = options()
      const commands = []
      if (opt) commands.push({ op: 'palette', options: opt, ids: scope() === 'selection' ? selection : [] })
      if (stage.length)
        commands.push({ op: 'palette', options: { action: 'save', colors: stage }, ids: [] })
      if (commands.length) result = engine.author.edit(original, commands).doc
    } catch (err) {
      fail = errorText(err)
    }
    drawRows(true)
    button('apply').disabled = !result
    button('saveColors').textContent = stage.length ? 'Undo add (' + stage.length + ')' : 'Add to globals'
    button('global').disabled = !!result
    setStatus()
    preview()
  }
  function previewDoc(d) {
    const v = val('view')
    if (v !== 'focus') return B.page(d, v.slice(6))
    const items = d.things.filter((o) => selection.includes(o.id))
    const box = geo.box(items)
    const gap = Math.max(6, Math.max(box.w, box.h) * 0.07)
    return {
      ...B.page(d),
      w: box.w + 2 * gap,
      h: box.h + 2 * gap,
      things: items.map((o) => ({ ...o, x: o.x + gap - box.x, y: o.y + gap - box.y, hidden: false })),
    }
  }
  async function preview() {
    const token = ++revision
    const box = q('sheet')
    try {
      const d = previewDoc(compare || !result ? original : result)
      await loadDoc(d)
      if (token !== revision || !el.isConnected) return
      pageDoc = d
      box.style.aspectRatio = d.w + '/' + d.h
      box.innerHTML = Preflight.proofSvg(miniSvg(d), proof())
      fitBox()
    } catch (err) {
      if (token === revision) problem(err)
    }
  }
  function fitBox() {
    if (!pageDoc) return
    const div = q('stage')
    q('sheet').style.width =
      Math.max(1, Math.min(div.clientWidth - 34, ((div.clientHeight - 34) * pageDoc.w) / pageDoc.h)) + 'px'
  }
  const observer = new ResizeObserver(fitBox)
  observer.observe(q('stage'))
  async function bitmap(file, full = false) {
    if (file?.size > 32000000) throw Error('Use an image below 32 MB.')
    const img = new Image()
    const src = file
      ? URL.createObjectURL(file)
      : 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(exportSvg(pageDoc, !full))
    try {
      img.src = src
      await img.decode()
      const max = full ? 1950 : 560
      const ratio = Math.min(file ? 1 : Infinity, max / Math.max(img.naturalWidth, img.naturalHeight))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio))
      canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio))
      const g = canvas.getContext('2d', { willReadFrequently: true })
      g.drawImage(img, 0, 0, canvas.width, canvas.height)
      return g
    } finally {
      if (file) URL.revokeObjectURL(src)
    }
  }
  function pickMode(on) {
    eyedrop = on
    el.classList.toggle('cs-eyedrop', on)
    button('pick').classList.toggle('on', on)
    if (on) status('Click the preview to sample a rendered color before vision simulation. Escape cancels.')
    else setStatus()
  }
  q('sheet').onclick = async (e) => {
    if (!eyedrop) return
    const r = q('sheet').getBoundingClientRect()
    const u = (e.clientX - r.left) / r.width,
      v = (e.clientY - r.top) / r.height
    pickMode(false)
    try {
      const g = await bitmap(null, true)
      const { width: w, height: h } = g.canvas
      const rgb = g.getImageData(
        Math.min(w - 1, Math.max(0, Math.floor(w * u))),
        Math.min(h - 1, Math.max(0, Math.floor(h * v))),
        1,
        1,
      ).data
      change(C.encode([...rgb].slice(0, 3).map((v) => v / 255)))
    } catch (err) {
      problem(err)
    }
  }
  function swatches() {
    index = Math.max(0, Math.min(index, palette.length - 1))
    q('swatches').innerHTML = palette
      .map(
        ({ color, name }, i) =>
          '<button data-cs-item="' +
          i +
          '" draggable="true" style="background:' +
          color +
          ';color:' +
          C.describe(color).onColor +
          '" aria-label="' +
          esc(name + ' ' + color) +
          '" aria-pressed="' +
          (i === index) +
          '" title="' +
          esc(name + ' · ' + color) +
          '">' +
          (i === index ? '✓' : '') +
          '</button>',
      )
      .join('')
    q('swatch').value = palette[index].color
    q('label').value = palette[index].name
    button('minus').disabled = palette.length <= 1
    button('plus').disabled = palette.length >= 256
  }
  function library() {
    const own = Object.fromEntries(saved.map((o, i) => ['user:' + i, o.name]))
    const palettes = Object.fromEntries(
      Object.keys(ScienceData.paints).map((k) => [
        'kit:' + k,
        k === 'colorblind' ? 'Colorblind friendly' : k[0].toUpperCase() + k.slice(1),
      ]),
    )
    q('library').innerHTML =
      '<option value="">Choose palette…</option>' +
      opts({
        art: 'Artwork colors',
        ...(original.swatches?.length ? { globals: 'Project global colors' } : {}),
      }) +
      '<optgroup label="Graph palettes">' +
      opts(palettes) +
      '</optgroup>' +
      (saved.length ? '<optgroup label="Saved on this device">' + opts(own) + '</optgroup>' : '')
  }
  function setPalette(rows, title, message = '') {
    palette = C.palette(rows)
    q('title').value = title.slice(0, 64)
    q('library').value = ''
    index = 0
    q('swatches').scrollTop = 0
    swatches()
    note = message
    refresh()
  }
  function load() {
    const key = val('library')
    if (!key) return
    const title = q('library').selectedOptions[0].text
    if (key === 'globals') return setPalette(original.swatches, title)
    if (key === 'art')
      return setPalette(
        info.colors.slice(0, 256),
        title,
        info.colors.length > 256 ? 'Loaded the 256 most used colors.' : '',
      )
    const [kind, k] = key.split(':')
    if (kind === 'kit') return setPalette(ScienceData.paints[k], title)
    const rec = saved[+k]
    setPalette(
      rec.colors.map((color, i) => ({ color, name: rec.names?.[i] })),
      rec.name,
    )
  }
  function save() {
    const title = currentName()
    if (saved.length >= 100) throw Error('Remove an existing map in Image Lab first.')
    if (palette.length < 2) throw Error('Keep at least two swatches for Image Lab.')
    if (saved.some((r) => r.name === title)) throw Error('Choose a different palette name.')
    const list = [
      { name: title, colors: activeColors(), names: palette.map((v) => v.name), mode: 'oklab' },
      ...saved,
    ]
    localStorage.setItem(storeKey, JSON.stringify(list))
    saved = list
    library()
    status('Saved “' + title + '” in Color studio and Image Lab on this device.')
  }
  async function sample(file) {
    const g = await bitmap(file)
    const rgba = g.getImageData(0, 0, g.canvas.width, g.canvas.height).data
    const rows = C.sample(rgba, +val('count'))
    if (!rows.length) throw Error('No visible colors to sample.')
    setPalette(
      rows,
      file ? file.name.replace(/\.[^.]+$/, '') : pageDoc.name,
      'Sampled ' + rows.length + ' colors before vision simulation.',
    )
  }
  async function read(file) {
    if (!file) return
    const ext = file.name.split('.').pop().toLowerCase()
    if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif'].includes(ext)) return sample(file)
    if (!Object.hasOwn(C.formats, ext)) throw Error('Choose a JSON, ASE, ACO, GPL, CSS, TXT or image file.')
    if (file.size > 512000) throw Error('Use a palette file below 500 KB.')
    const data = C.importFile(new Uint8Array(await file.arrayBuffer()), ext)
    setPalette(
      data.colors,
      data.name || file.name.replace(/\.[^.]+$/, ''),
      data.warnings.join(' ') || 'Loaded ' + data.colors.length + ' swatches.',
    )
    q('format').value = ext
  }
  function modeControls() {
    const mode = val('mode')
    q('angle-row').hidden = !['analogous', 'split', 'tetrad'].includes(mode)
    q('end').hidden = !['ramp', 'diverge'].includes(mode)
    q('count').disabled = ['complement', 'split', 'triad', 'tetrad', 'square'].includes(mode)
  }
  function revert() {
    override.clear()
    muted.clear()
    q('method').value = 'exact'
    q('hue').value = 25
    q('light').value = 0
    q('chroma').value = q('strength').value = 100
    q('neutrals').checked = true
    for (const k of ['hue', 'chroma', 'light', 'strength']) q(k + '-n').textContent = val(k)
    setMethod()
  }
  async function handle(key) {
    if (key === 'close') return el.close()
    if (key === 'global') {
      el.close()
      return acts.swatches()
    }
    if (key === 'apply') {
      refresh()
      if (!result || staging) return
      if (doc !== original) throw Error('The active figure changed. Close and reopen Color studio.')
      snapshot()
      linkSnapshot = null
      doc = result
      sel = selection
      el.close()
      mode = 'select'
      toolbar()
      finish()
      return
    }
    if (['before', 'after'].includes(key)) {
      compare = key === 'before'
      for (const k of ['before', 'after']) button(k).classList.toggle('on', key === k)
      return preview()
    }
    if (key === 'reset') return revert()
    if (key === 'pick') return pickMode(!eyedrop)
    if (key === 'revert') return change(selected)
    if (key === 'back' || key === 'more') {
      first += key === 'back' ? -limit : limit
      return drawRows()
    }
    if (key === 'none' || key === 'all') {
      for (const r of shown)
        if (key === 'all') muted.delete(r.color)
        else muted.add(r.color)
      return refresh()
    }
    if (key === 'plus') {
      palette.push({ name: 'Color ' + (palette.length + 1), color: current })
      index = palette.length - 1
    }
    if (key === 'minus') palette.splice(index, 1)
    if (key === 'set') palette[index].color = current
    if (key === 'reverse') {
      palette.reverse()
      index = palette.length - 1 - index
    }
    if (key === 'generate') {
      const mode = val('mode')
      return setPalette(
        C.generate({
          base: val('base'),
          end: val('end'),
          mode,
          count: +val('count'),
          angle: +val('angle'),
        }),
        C.modes[mode],
      )
    }
    if (key === 'saveColors') {
      if (stage.length) stage = []
      else {
        const unique = new Set((original.swatches || []).map((r) => C.hex(r.color)))
        stage = palette
          .filter(({ color }) => !unique.has(color) && unique.add(color))
          .map((v) => ({ ...v }))
        if (!stage.length) throw Error('These colors are already in the project.')
      }
      return refresh()
    }
    if (key === 'extract') return sample()
    if (key === 'shelf') return save()
    if (key === 'file') return q('file').click()
    if (key === 'export') {
      const fmt = val('format')
      download(C.exportFile(palette, fmt, currentName()), 'application/octet-stream', fmt, currentName())
      return status('Exported ' + palette.length + ' colors in ' + C.formats[fmt] + ' format.')
    }
    swatches()
    q('swatches').querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' })
    refresh()
  }
  el.onclick = (e) => {
    const source = e.target.closest('[data-source]')?.dataset.source
    if (source) {
      if (!manual()) {
        q('method').value = 'exact'
        setMethod()
      }
      selectColor(source)
      return
    }
    const sw = e.target.closest('[data-cs-item]')
    if (sw) {
      index = +sw.dataset.csItem
      swatches()
      change(palette[index].color)
      return
    }
    const key = e.target.closest('[data-cs]')?.dataset.cs
    if (key) handle(key).catch(problem)
  }
  el.oninput = (e) => {
    const k = e.target.id.slice(3)
    const inc = e.target.dataset.csInc
    if (inc) {
      if (e.target.checked) muted.delete(inc)
      else muted.add(inc)
      return schedule()
    }
    if (k === 'search') return filter()
    if (k === 'color') return change(val(k))
    if (k === 'base') {
      setBase(val('base'))
      if (method() === 'tint') return change(base)
    }
    if (k === 'bg') return channels()
    if (k === 'swatch' || k === 'label') {
      const swatch = palette[index]
      if (k === 'label') {
        swatch.name = val('label')
        q('swatches').children[index].title = swatch.name + ' · ' + swatch.color
      } else {
        swatch.color = C.hex(val('swatch'))
        swatches()
        schedule()
      }
    }
    if (e.target.type === 'range') {
      q(k + '-n').textContent = val(k)
      if (/^c\d$/.test(k)) {
        const [l, c, h] = [0, 1, 2].map((i) => +val('c' + i))
        return change(
          val('space') === 'rgb' ? C.encode([l, c, h].map((v) => v / 255)) : C.fromLch(l / 100, c, h),
          true,
        )
      }
      schedule()
    }
  }
  el.onchange = async (e) => {
    const k = e.target.id.slice(3)
    try {
      if (['icons', 'hidden', 'scope'].includes(k)) {
        if (k === 'scope') q('view').value = scope() === 'selection' ? 'focus' : 'board:' + here
        await inventory()
      }
      if (k === 'library') load()
      if (k === 'mode') modeControls()
      if (k === 'method') setMethod()
      if (['neutrals', 'target'].includes(k)) refresh()
      if (k === 'space') channels()
      if (['view', 'proof'].includes(k)) await preview()
      if (k === 'hex') change('#' + val('hex').trim().replace(/^#/, ''))
      if (k === 'file') {
        const [file] = q('file').files
        q('file').value = ''
        await read(file)
      }
    } catch (err) {
      if (k === 'hex') q('hex').value = current
      problem(err)
    }
  }
  let drag = -1
  el.ondragstart = (e) => {
    const tile = e.target.closest('[data-cs-item]')
    if (!tile) return
    drag = +tile.dataset.csItem
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', palette[drag].color)
  }
  el.ondragover = (e) => {
    if (drag >= 0 || e.dataTransfer.types.includes('Files')) e.preventDefault()
  }
  el.ondragend = () => {
    drag = -1
  }
  el.ondrop = (e) => {
    e.preventDefault()
    if (e.dataTransfer.files.length) return read(e.dataTransfer.files[0]).catch(problem)
    const to = e.target.closest('[data-cs-item]')
    if (drag < 0 || !to) return
    index = +to.dataset.csItem
    palette.splice(index, 0, ...palette.splice(drag, 1))
    drag = -1
    swatches()
    refresh()
  }
  el.onkeydown = (e) => {
    if (e.key === 'Escape' && eyedrop) {
      e.preventDefault()
      pickMode(false)
    }
    if (e.key === 'Enter' && e.target === q('hex')) q('hex').blur()
  }
  el.onclose = () => {
    observer.disconnect()
    generation++
    revision++
    clearTimeout(timer)
    el.remove()
  }
  q('view').value = picks.length ? 'focus' : 'board:' + here
  if (startInBook) el.classList.add('cs-palette-first')
  library()
  modeControls()
  swatches()
  setMethod()
  icons()
  el.showModal()
  inventory().then(() => {
    if (startInBook) q('library').focus()
    q('tip').textContent = selected
      ? 'Choose a paint on the left, then pick its replacement.'
      : 'Choose an artwork color or build a palette.'
  })
}
