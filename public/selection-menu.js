// Route every selection command through the editor, including clipboard actions.
// Keep alignment at the point of use and offer every command in local search.
const SelectionMenu = (() => {
  const groups = [
    [
      'layers',
      'Layers & order',
      'renameLayer same isolateLayers raise lower front back lockSelection group',
    ],
    [
      'scaling',
      'Transform & repeat',
      'transformSelection sequences repeatCopies newSequence sequenceSources sequenceSteps detachSequence expandSequence plane constraints',
    ],
    [
      'palette',
      'Color & appearance',
      'appearance colorAdjustments colorStudio blockStyle links copyStyle pasteStyle parts liveMask paintMask shapeMask',
    ],
    [
      'spline',
      'Curves & brushes',
      'editShape nodes pathStudio pathCorners vectorWarp vectorFill shapeBuilder unite subtract intersect exclude bioPath repeatIcon cutBrush bioBrush patternStudio strandStudio editBrush inkWidth branches connect route releaseBranches',
    ],
    [
      'type',
      'Text & references',
      'typeStudio typeWarp typePath textStyles typeFlow textWrap textPin headings hyperlink runningText pageContents dataField',
    ],
    [
      'scan',
      'Images & frames',
      'editImageLab crop pictureFrame scaleBar inset insetSource insetDetach editChemical editProtein fixProtein',
    ],
    ['download', 'Save & export', 'saveArtwork selectionExport resources'],
  ]
  const primary =
    'editIllustration editProtein editChemical editTable editChart editDiagram editEquation editShape inkWidth editBrush route typeStudio editImageLab parts group matchGraphs crop connect nodes'.split(
      ' ',
    )
  const symbols = {
    chart: 'chart-line',
    image: 'image',
    rect: 'square',
    ellipse: 'circle',
    arrow: 'move-up-right',
    text: 'type',
    path: 'spline',
    strand: 'paintbrush',
    table: 'table-2',
    line: 'minus',
    icon: 'shapes',
  }
  const synonyms = {
    group: 'group ungroup separate',
    raise: 'above order z',
    lower: 'below order z',
    front: 'top z',
    back: 'bottom z',
    align: 'arrange position size alignment distribute space',
    duplicate: 'clone copy',
    parts: 'colors layers palette recolor recolour shade',
    colorAdjustments:'curves levels gamma contrast channel mixer histogram exposure color corrections invert gradient map',
    appearance: 'color colour shadows effects strokes transparency opacity',
    followPath: 'motion path move along curve track travel animate',
    turntable:'spin rotate play angles protein model animation',
    animateSelection: 'steps move motion presentation reveal animation slides',
    crop: 'trim clipping clip',
    inkWidth: 'edit brush stroke pressure',
    same: 'select similar',
    liveMask: 'mask cutout clipping',
    paintMask: 'brush hide reveal pressure feather erase local adjustments',
    transformSelection: 'scale resize rotate mirror flip shear angle stretch',
    selectionExport: 'svg image png pdf',
    repeatIcon: 'stamp brushes',
    typeStudio: 'font lettering typography',
    typeWarp: 'text distortion bend lettering mesh curve arch',
    cutBrush: 'trim split',
    pathCorners: 'round corner radius fillet smooth chamfer cut notch concave',
    vectorWarp: 'bend arch pinch fish eye perspective distort grid mesh envelope',
    pathStudio: 'outline edit nodes points',
    matchGraphs: 'axes charts',
    editChart: 'plot graph worksheet',
    editImageLab: 'pixels filter edit photo adjust measurements',
    links: 'symbols reuse swatches',
    saveArtwork: 'library icons favorite favourite',
    colorStudio: 'colour palette',
    unite: 'merge combine add shapes',
    exclude: 'exclude',
    subtract: 'difference',
    intersect: 'overlap',
  }
  const normalize = (s) =>
    s
      .toLowerCase()
      .replace(/[\W_]+/g, ' ')
      .trim()
  function open(menu, x, y) {
    const unique = new Map(menu.map((v) => [v[0], v]))
    const take = (names) =>
      names
        .filter((k) => unique.has(k))
        .map((k) => {
          const row = unique.get(k)
          unique.delete(k)
          return row
        })
    const clip = take(['copy', 'cut', 'paste', 'duplicate', 'delete'])
    const main = take(primary.filter((k) => unique.has(k)).slice(0, 2))
    main.push(...take(['align', 'playImage','turntable', 'animateSelection', 'followPath']))
    const panels = groups
      .map(([icon, name, keys]) => ({ icon, name, rows: take(keys.split(' ')) }))
      .filter((p) => p.rows.length)
    if (unique.size)
      panels.unshift({
        icon: 'settings-2',
        name:
          one().kind === 'chart'
            ? 'Graph options'
            : one().kind === 'strand'
              ? 'Brush options'
              : 'Edit content',
        rows: [...unique.values()],
      })
    const asButton = ([k, icon, name, title]) => btn(k, icon, esc(name), title)
    const name = selectionName(one())
    const symbol = sel.length > 1 ? 'layers' : symbols[one().kind] || 'box'
    const tools = clip
      .map(([k, icon, label]) => btn(k, icon, k === 'paste' ? 'Paste' : label, label))
      .join('')
    const index = [
      ...main,
      ...clip,
      ...panels.flatMap((p) => p.rows),
      ...alignmentButtons.map(([id, icon, , title]) => [id, icon, title]),
      ...(geo.units(current()).length > 1
        ? [
            ['spaceX', 'move-horizontal', 'Distribute horizontally'],
            ['spaceY', 'move-vertical', 'Distribute vertically'],
          ]
        : []),
    ].map((row) => ({ row, match: normalize(row[2] + ' ' + (synonyms[row[0]] || '')) }))
    popup.innerHTML = `<div class="smBody" role="group" aria-label="Selection actions">
      <div class="smHead">${ico(symbol)}<strong class="clip" title="${esc(name)}">${esc(name)}</strong>
        <button type="button" class="smSearch" aria-label="Search selection commands" title="Search commands (/)">${ico('search')}</button>
      </div>
      <div class="smFind" hidden>${ico('search')}<input type="search" autocomplete="off" placeholder="Find a command…" aria-label="Find a selection command">
        <button type="button" class="smClose" title="Close search" aria-label="Close search">${ico('x')}</button>
      </div>
      <div class="smResults" hidden></div>
      <div class="smDefault">
        <div class="smClip">${tools}</div>
        ${quickArrange()}
        <div class="smPrimary">${main.map(asButton).join('')}</div>
        <div class="smFolders">${panels.map(({ icon, name, rows }, i) => (rows.length === 1 ? asButton(rows[0]) : `<button type="button" data-sm="${i}" aria-expanded="false" aria-controls="smSub${i}">${ico(icon)}<span>${esc(name)}</span>${ico('chevron-right')}</button>`)).join('')}</div>
      </div>
      ${panels.map(({ name, rows }, i) => (rows.length === 1 ? '' : `<div class="smSub" role="group" id="smSub${i}" aria-label="${esc(name)}" hidden><button type="button" class="smBack">${ico('chevron-left')}${esc(name)}</button>${rows.map(asButton).join('')}</div>`)).join('')}
    </div>`
    const root = popup.firstElementChild
    const q = (s) => root.querySelector(s)
    const search = q('.smFind'),
      input = q('input'),
      face = q('.smDefault'),
      hits = q('.smResults'),
      head = q('.smHead')
    const align = q('#quickTarget')
    align.onchange = () => {
      relative = align.value
      if ($('#relative')) $('#relative').value = relative
    }
    const show = (v) => {
      v.focus({ preventScroll: true })
      v.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
    let currentGroup = null,
      fly = null,
      timer
    function position(keep = false) {
      const clamp = (n, max) => Math.max(6, Math.min(Number.isFinite(n) ? n : 6, max - 6))
      popup.style.left = clamp(x, innerWidth - popup.offsetWidth) + 'px'
      popup.style.top =
        clamp(keep ? popup.getBoundingClientRect().top : y, innerHeight - popup.offsetHeight) + 'px'
    }
    function closeGroup(focus = false) {
      clearTimeout(timer)
      if (!fly) return
      const old = currentGroup
      old.setAttribute('aria-expanded', 'false')
      fly.hidden = true
      fly = null
      currentGroup = null
      if (focus) show(old)
    }
    function showGroup(key, focus) {
      clearTimeout(timer)
      if (key !== currentGroup) {
        closeGroup()
        currentGroup = key
        key.setAttribute('aria-expanded', 'true')
        fly = q('#' + key.getAttribute('aria-controls'))
        fly.hidden = false
        fly.scrollTop = 0
        const base = popup.getBoundingClientRect(),
          r = key.getBoundingClientRect()
        const width = fly.offsetWidth
        const right = base.right + width < innerWidth - 6
        const left = base.left > width + 6
        const overlap = !left && !right
        fly.classList.toggle('smOver', overlap)
        fly.style.left =
          (right
            ? base.right - 3
            : left
              ? base.left - width + 3
              : Math.min(innerWidth - width - 6, base.left)) + 'px'
        fly.style.top =
          Math.max(6, Math.min(innerHeight - fly.offsetHeight - 6, overlap ? base.top : r.top - 6)) + 'px'
      }
      if (focus) show(fly.querySelector('[data-a]'))
    }
    function startSearch(term = '') {
      closeGroup()
      head.hidden = true
      search.hidden = false
      input.value = term
      filter()
      input.focus()
    }
    function filter() {
      const words = normalize(input.value).split(' ').filter(Boolean)
      hits.hidden = !words.length
      face.hidden = !!words.length
      hits.innerHTML = ''
      if (words.length) {
        const matched = index.filter(({ match }) => words.every((w) => match.includes(w)))
        hits.innerHTML =
          matched.map(({ row }) => asButton(row)).join('') || '<p role="status">No matching commands.</p>'
        lucide.createIcons({ root: hits })
      }
      popup.scrollTop = 0
      position(true)
    }
    function endSearch() {
      search.hidden = true
      head.hidden = false
      input.value = ''
      filter()
      q('.smSearch').focus()
    }
    function dismiss() {
      closeGroup()
      popup.hidden = true
      stage.focus({ preventScroll: true })
    }
    input.oninput = filter
    root.onclick = (e) => {
      const button = e.target.closest('button')
      if (!button) return
      if (button.matches('.smSearch')) startSearch()
      else if (button.matches('.smClose')) endSearch()
      else if (button.hasAttribute('data-sm')) showGroup(button, true)
      else if (button.matches('.smBack')) closeGroup(true)
    }
    root.onpointerover = (e) => {
      if (e.pointerType === 'touch' || e.target.closest('.smSub')) return clearTimeout(timer)
      const parent = e.target.closest('[data-sm]')
      if (parent === currentGroup) return clearTimeout(timer)
      clearTimeout(timer)
      timer = setTimeout(
        () => {
          if (!root.isConnected || popup.hidden || !search.hidden) return
          if (parent) showGroup(parent, false)
          else closeGroup()
        },
        currentGroup ? 170 : 105,
      )
    }
    root.onpointerleave = () => clearTimeout(timer)
    root.oncontextmenu = (e) => e.preventDefault()
    root.onkeydown = (e) => {
      const k = e.key,
        target = e.target
      if (e.isComposing) return
      if (k === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        if (fly) return closeGroup(true)
        if (!search.hidden) return endSearch()
        return dismiss()
      }
      if (target === align && k !== 'Tab') return
      if (e.ctrlKey || e.metaKey || e.altKey) return
      e.stopPropagation()
      const inside = fly?.contains(target)
      if (k === 'ArrowRight' && target.hasAttribute('data-sm')) {
        e.preventDefault()
        return showGroup(target, true)
      }
      if (k === 'ArrowLeft' && fly) {
        e.preventDefault()
        return closeGroup(true)
      }
      if (target === input && k === 'Enter') {
        e.preventDefault()
        if (!hits.hidden) hits.querySelector('[data-a]')?.click()
        return
      }
      if (target !== input && target !== align && k.length === 1 && k !== ' ') {
        e.preventDefault()
        if (search.hidden) startSearch(k === '/' ? '' : k)
        else startSearch(input.value + k)
        return
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End', 'Tab'].includes(k)) return
      if (target === input && ['Home', 'End'].includes(k)) return
      e.preventDefault()
      const zone = inside ? fly : root
      const rows = [...zone.querySelectorAll('button, input, select')].filter(
        (el) => !el.disabled && el.getClientRects().length && (inside || !el.closest('.smSub')),
      )
      const at = rows.indexOf(target)
      if (!inside) closeGroup()
      const step = k === 'ArrowUp' || (k === 'Tab' && e.shiftKey) ? -1 : 1
      const i =
        k === 'End'
          ? rows.length - 1
          : k === 'Home'
            ? 0
            : target === input && !hits.hidden && k === 'ArrowDown'
              ? rows.indexOf(hits.querySelector('button'))
              : at === -1 && step < 0
                ? rows.length - 1
                : (at + step + rows.length) % rows.length
      if (rows[i]) show(rows[i])
    }
    popup.hidden = false
    icons()
    position()
    popup.scrollTop = 0
    root.tabIndex = -1
    root.focus({ preventScroll: true })
  }
  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || ((!event.shiftKey || event.key !== 'F10') && event.key !== 'ContextMenu'))
      return
    if (!sel.length || !home.hidden || drag || typeSession || !popup.hidden || $('dialog[open]')) return
    if (event.target.isContentEditable || event.target.closest('input, textarea, select')) return
    event.preventDefault()
    const area = stage.getBoundingClientRect()
    stage.dispatchEvent(
      new MouseEvent('contextmenu', {
        cancelable: true,
        bubbles: true,
        button: 2,
        clientX: area.x + area.width / 2,
        clientY: area.y + area.height / 3,
      }),
    )
  })
  return { open }
})()
