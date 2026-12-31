// Editor-only positioning. There is only one copy of each live inspector, even
// when moving panels between the two sides or narrowing a document window.
const WorkspaceUI = (() => {
  const W = WorkspaceLayout
  const root = $('main'),
    dock = $('#wsDock'),
    head = $('#wsHead'),
    content = $('#wsContent')
  const storeKey = 'cellfolio.workspace.1'
  const panes = {
    arrange: ['sliders-horizontal', 'Arrange'],
    layers: ['layers', 'Layers'],
    boards: ['panels-top-left', 'Artboards'],
    navigator: ['scan', 'Navigator'],
  }
  const names = Object.fromEntries(tabs.map(([id, , name]) => [id, name]))
  const wide = () => innerWidth >= 1160
  const side = (key) => key === 'arrange' || key === 'layers'
  const bound = (v, a, b) => Math.max(a, Math.min(b, v))
  let state = W.preset(),
    saved = [],
    folded = [
      'Pages & alignment',
      'Measure & annotate',
      'Transform selection',
      'Data & automation',
      'Publish & exchange',
    ],
    query = '',
    scroll = 0,
    last = 'icons',
    splitOpen = false
  try {
    const previous = JSON.parse(localStorage.getItem(storeKey))
    if (previous) {
      state = W.options(previous.current)
      saved = Array.isArray(previous.saved) ? previous.saved.slice(0, 20).map(W.read) : []
      if (Array.isArray(previous.folded))
        folded = previous.folded.filter((s) => typeof s === 'string').slice(0, 24)
      if (innerWidth > 900) panel = state.start === 'closed' ? '' : state.start
    }
  } catch {}
  const persist = () => {
    try {
      localStorage.setItem(storeKey, JSON.stringify({ current: state, saved, folded }))
    } catch {
      toast('Could not save your workspace settings on this device.')
    }
  }
  const enabled = () => state.dock !== 'closed' && wide()
  const split = () => state.split && side(state.dock) && innerHeight >= 700
  function resize() {
    const left = $('aside')
    const room = innerWidth - (state.compact ? 55 : 82) - 464
    const l = bound(state.left, 272, Math.max(272, room - (enabled() ? 272 : 0)))
    const r = bound(state.right, 272, Math.max(272, room - (left.hidden ? 0 : l)))
    root.style.setProperty('--wsLeft', l + 'px')
    root.style.setProperty('--wsRight', r + 'px')
    root.style.setProperty('--wsTop', state.division + '%')
    for (const [id, value] of [
      ['wsLeft', l],
      ['wsRight', r],
      ['wsSplit', state.division],
    ]) {
      const el = $('#' + id)
      if (!el) continue
      el.setAttribute('aria-valuemin', id === 'wsSplit' ? 25 : 272)
      el.setAttribute('aria-valuemax', id === 'wsSplit' ? 75 : 480)
      el.setAttribute('aria-valuenow', value)
    }
  }
  function grip(el, k, sign) {
    const division = k === 'division'
    const step = (v, save = false) => {
      state[k] = bound(Math.round(v), division ? 25 : 272, division ? 75 : 480)
      resize()
      if (!division) canvas()
      if (save) persist()
    }
    const value = () => (division ? state[k] : el.parentElement.offsetWidth)
    let frame
    el.onpointerdown = (e) => {
      if (e.button) return
      e.preventDefault()
      const origin = division ? e.clientY : e.clientX,
        start = value()
      el.setPointerCapture(e.pointerId)
      el.classList.add('wsMoving')
      let target = start
      el.onpointermove = (e) => {
        target =
          start +
          sign * (division ? ((e.clientY - origin) * 100) / content.clientHeight : e.clientX - origin)
        cancelAnimationFrame(frame)
        frame = requestAnimationFrame(() => step(target))
      }
      el.onlostpointercapture = () => {
        el.classList.remove('wsMoving')
        el.onpointermove = null
        cancelAnimationFrame(frame)
        step(target, true)
      }
    }
    el.ondblclick = () => step(W.preset()[k], true)
    el.onkeydown = (e) => {
      const dir = division ? { ArrowUp: -1, ArrowDown: 1 } : { ArrowLeft: -1, ArrowRight: 1 }
      if (!dir[e.key]) return
      e.preventDefault()
      e.stopPropagation()
      step(value() + sign * dir[e.key] * (division ? 5 : 12), true)
    }
  }
  grip($('#wsLeft'), 'left', 1)
  grip($('#wsRight'), 'right', -1)
  function route() {
    if (enabled() && side(panel)) {
      if (!(split() && side(state.dock))) state.dock = panel
      panel = last
    }
    if (!side(panel) && panel !== 'review') last = panel
    root.classList.toggle('wsCompact', state.compact)
    root.classList.toggle('wsOpen', enabled())
    dock.hidden = !enabled()
    $('#wsToggle').classList.toggle('active', enabled())
    $('#wsToggle').setAttribute('aria-pressed', String(enabled()))
    if (!enabled()) {
      content.replaceChildren()
      content.dataset.mode = ''
      head.replaceChildren()
      stopWatching()
    }
  }
  function visibleTabs() {
    return state.order
      .filter((k) => !state.hidden.includes(k) && !(enabled() && side(k)))
      .map((k) => tabs.find((t) => t[0] === k))
  }
  function show(k) {
    state.dock = k
    persist()
    panelUI()
    paint()
  }
  const tool = (id, icon, label, extra = '') =>
    '<button type="button" data-ws="' +
    id +
    '" aria-label="' +
    esc(label) +
    '" title="' +
    esc(label) +
    '" ' +
    extra +
    '>' +
    ico(icon) +
    '</button>'
  const row = (id, icon, label, extra = '') =>
    '<button type="button" data-ws="' + id + '" ' + extra + '>' + ico(icon) + esc(label) + '</button>'
  function setup() {
    resize()
    if (!enabled()) return
    const current = state.dock
    const both = split()
    const mode = both ? 'split' : current
    splitOpen = both
    if (content.dataset.mode !== mode) {
      stopWatching()
      content.dataset.mode = mode
      head.innerHTML =
        '<div class="wsTabs" role="group" aria-label="Right panel">' +
        W.pane
          .map((key) =>
            tool(
              'pane:' + key,
              ...panes[key],
              'aria-pressed="' + (current === key || (both && side(key))) + '"',
            ),
          )
          .join('') +
        '</div><div class="spacer"></div>' +
        (side(current)
          ? tool(
              'split',
              'rows-2',
              both ? 'One panel' : 'Show Arrange and Layers together',
              'aria-pressed="' + both + '"',
            )
          : '') +
        tool('close', 'panel-right-close', 'Hide right sidebar')
      const box = (key) =>
        '<div class="wsPane" data-pane="' +
        key +
        '"><h2>' +
        panes[key][1] +
        '</h2><div class="scroll ' +
        (key === 'layers' ? 'menu' : '') +
        '" id="' +
        { arrange: 'inspector', layers: 'wsLayers', boards: 'wsPages', navigator: 'wsNav' }[key] +
        '"></div></div>'
      content.innerHTML = both
        ? box('arrange') +
          '<div role="separator" aria-label="Panel split" aria-orientation="horizontal" tabindex="0" id="wsSplit" class="wsGrip"></div>' +
          box('layers')
        : box(current)
      if (both) {
        grip($('#wsSplit'), 'division', 1)
        resize()
      }
      refresh()
    }
  }
  let watch = null,
    layerExtra = false
  function stopWatching() {
    watch?.disconnect()
    watch = null
  }
  function refresh() {
    if (!enabled()) return
    if (dock.querySelector('#inspector')) inspector()
    const list = $('#wsLayers')
    if (list) {
      layerUI(list)
      const controls = list.querySelector('.layerTools')
      if (controls) {
        const search = controls.querySelector('#layerSearch')
        const line = document.createElement('div')
        line.className = 'wsLayerSearch'
        controls.prepend(line)
        line.append(search)
        line.insertAdjacentHTML('beforeend', tool('filters', 'list-filter', 'Layer filters and tags'))
        const toggle = line.querySelector('button')
        const apply = () => {
          controls.classList.toggle('wsSimple', !layerExtra)
          toggle.setAttribute('aria-expanded', String(layerExtra))
          toggle.classList.toggle(
            'active',
            layerExtra || $('#layerKind').value !== '' || $('#layerTag').value !== '',
          )
        }
        toggle.onclick = () => {
          layerExtra = !layerExtra
          apply()
        }
        apply()
        const selected = list.querySelector('.ltRow.selected')
        if (selected && selected.offsetHeight && list.dataset.current !== sel[0]) {
          const top = selected.getBoundingClientRect().top
          const box = list.getBoundingClientRect()
          if (top < box.top + controls.offsetHeight || top + selected.offsetHeight > box.bottom)
            list.scrollTop += top - box.top - controls.offsetHeight - 7
        }
        list.dataset.current = sel[0] || ''
      }
    }
    if ($('#wsPages')) pages()
    if ($('#wsNav')) navigatorView()
  }
  head.onclick = (e) => {
    const action = e.target.closest('button')?.dataset.ws
    if (action === 'close') show('closed')
    if (action === 'split') {
      state.split = !split()
      if (!wide() || innerHeight < 700) toast('Split panels need a taller window.')
      show(state.dock)
    }
    if (action?.startsWith('pane:')) {
      const key = action.slice(5)
      if (split() && side(key)) state.split = false
      show(key)
    }
  }
  function onResize() {
    if (!dock.hidden !== enabled() || (enabled() && splitOpen !== split())) {
      panelUI()
      paint()
    } else {
      resize()
      canvas()
    }
  }
  function changePage(action, board, extra = {}) {
    try {
      const result = engine.author.edit(doc, [{ op: 'artboard', options: { action, board, ...extra } }])
      applyBoard(
        result.doc,
        action === 'rename' || action === 'reorder' ? sel.slice() : result.selection,
        action !== 'switch',
      )
    } catch (e) {
      toast(e.message)
    }
  }
  function pages() {
    stopWatching()
    const items = Artboards.list(doc),
      el = $('#wsPages'),
      scroll = el.scrollTop
    const id = Artboards.active(doc),
      switched = el.dataset.board !== id
    el.dataset.board = id
    el.innerHTML =
      '<div class="wsBoardTop">' +
      btn('addBoard', 'plus', 'Add') +
      btn('artboards', 'settings-2', 'Manage') +
      btn('masters', 'panels-top-left', '', 'Master layouts') +
      '</div>' +
      items
        .map(
          (p, i) =>
            '<div class="wsPage" data-wp="' +
            i +
            '" draggable="true">' +
            '<button data-ws="visit" title="' +
            esc(p.name) +
            '" aria-pressed="' +
            p.active +
            '"><span class="wsThumb"></span><span class="clip">' +
            esc(p.name) +
            '<small>' +
            (i + 1) +
            ' · ' +
            p.width +
            ' × ' +
            p.height +
            '</small></span></button>' +
            tool('rename', 'pencil', 'Rename ' + p.name) +
            tool('copy', 'copy-plus', 'Duplicate ' + p.name) +
            '</div>',
        )
        .join('')
    const rows = [...el.querySelectorAll('.wsPage')]
    const draw = async (node) => {
      try {
        const page = Artboards.page(Artboards.choose(doc, items[+node.dataset.wp].id))
        await loadDoc(page)
        if (node.isConnected) node.querySelector('.wsThumb').innerHTML = miniSvg(page)
      } catch {
        if (node.isConnected) node.querySelector('.wsThumb').textContent = '…'
      }
    }
    watch = new IntersectionObserver(
      (entries) => {
        for (const row of entries)
          if (row.isIntersecting && row.target.isConnected) {
            watch?.unobserve(row.target)
            draw(row.target)
          }
      },
      { root: el, rootMargin: '100px' },
    )
    let src = null
    const clear = () => rows.forEach((node) => delete node.dataset.drop)
    for (const node of rows) {
      const i = +node.dataset.wp,
        p = items[i]
      watch.observe(node)
      node.onclick = (e) => {
        const cmd = e.target.closest('button')?.dataset.ws
        if (cmd === 'visit' && !p.active) applyBoard(Artboards.choose(doc, p.id), [], false)
        if (cmd === 'copy') changePage('duplicate', p.id)
        if (cmd === 'rename') {
          modal(
            'Rename artboard',
            '<label>Name<input id="wsBoardName" maxlength="96" value="' +
              esc(p.name) +
              '" required></label>',
            'Rename',
            () => changePage('rename', p.id, { name: $('#wsBoardName').value }),
          )
          $('#wsBoardName').select()
        }
      }
      node.ondragstart = (e) => {
        src = i
        e.dataTransfer.setData('text/plain', p.name)
        e.dataTransfer.effectAllowed = 'move'
      }
      node.ondragover = (e) => {
        if (src === null) return
        e.preventDefault()
        clear()
        if (src !== i) node.dataset.drop = src > i ? 'before' : 'after'
      }
      node.ondrop = (e) => {
        if (src === null) return
        e.preventDefault()
        e.stopPropagation()
        clear()
        if (src !== i) changePage('reorder', items[src].id, { index: i })
        src = null
      }
      node.ondragend = () => {
        clear()
        src = null
      }
    }
    el.scrollTop = scroll
    if (switched) el.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' })
  }

  function track() {
    const region = $('#wsViewport')
    if (!region || !scale || !enabled()) return
    const paper = $('#paper').getBoundingClientRect(),
      area = $('#stage').getBoundingClientRect()
    if (paper.width <= 0 || paper.height <= 0) return
    const px = (x) => bound((x - paper.left) / paper.width, 0, 1) * 100
    const py = (y) => bound((y - paper.top) / paper.height, 0, 1) * 100
    const x = px(area.left),
      y = py(area.top)
    Object.assign(region.style, {
      left: x + '%',
      top: y + '%',
      width: px(area.right) - x + '%',
      height: py(area.bottom) - y + '%',
    })
    $('#wsMagnify').value = Math.log2(zoom)
    $('#wsPercent').textContent = Math.round(100 * scale) + '%'
  }
  function navigatorView() {
    const el = $('#wsNav')
    if (!el) return
    if (!$('#wsMap')) {
      el.innerHTML =
        '<div class="wsMapBox"><div id="wsMap" role="group" tabindex="0" aria-label="Navigator. Drag to move the viewport or use arrow keys."><div id="wsMini"></div><div id="wsViewport"></div></div></div>' +
        '<div class="wsZoom">' +
        btn('out', 'minus', '', 'Zoom out') +
        '<input type="range" min="-3" max="3" step="0.01" value="0" id="wsMagnify" aria-label="Canvas zoom">' +
        btn('in', 'plus', '', 'Zoom in') +
        '<output id="wsPercent"></output></div>' +
        '<div class="wsNavRow">' +
        btn('fit', 'maximize', 'Fit') +
        row('actual', 'scan', '100%') +
        row('focus', 'focus', 'Selection') +
        '</div><p class="sub">Drag on the overview to pan. Double-click to fit the artboard.</p><div id="wsNavSize"></div>'
      const map = $('#wsMap')
      const shift = (x, y) => {
        dx = (0.5 - x) * doc.w * scale
        dy = (0.5 - y) * doc.h * scale
        canvas()
      }
      map.onpointerdown = (e) => {
        if (e.button) return
        e.preventDefault()
        map.setPointerCapture(e.pointerId)
        const box = map.getBoundingClientRect()
        const slide = (e) =>
          shift(
            bound((e.clientX - box.left) / box.width, 0, 1),
            bound((e.clientY - box.top) / box.height, 0, 1),
          )
        map.onpointermove = slide
        map.onlostpointercapture = () => {
          map.onpointermove = null
        }
        slide(e)
      }
      map.onkeydown = (e) => {
        const dir = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key]
        if (!dir) return
        e.preventDefault()
        e.stopPropagation()
        dx -= dir[0] * (e.shiftKey ? 160 : 40)
        dy -= dir[1] * (e.shiftKey ? 160 : 40)
        canvas()
      }
      map.ondblclick = fit
      const magnify = (target) => {
        const ratio = bound(target, 0.125, 8) / zoom
        dx *= ratio
        dy *= ratio
        zoom *= ratio
        canvas()
      }
      $('#wsMagnify').oninput = (e) => magnify(Math.pow(2, +e.target.value))
      $('[data-ws=actual]').onclick = () => magnify(zoom / scale)
      $('[data-ws=focus]').onclick = () => {
        if (!current().length) return toast('Select artwork to zoom in.')
        const b = geo.box(current()),
          area = $('#stage')
        magnify(
          (zoom / scale) *
            Math.min(
              (area.clientWidth - 80) / Math.max(1, b.w),
              (area.clientHeight - 225) / Math.max(1, b.h),
            ),
        )
        shift((b.x + b.w / 2) / doc.w, (b.y + b.h / 2) / doc.h)
      }
    }
    const map = $('#wsMap')
    map.style.aspectRatio = doc.w + '/' + doc.h
    map.style.width = 'min(100%,' + (doc.w / doc.h) * 36 + 'vh)'
    $('#wsNavSize').textContent =
      Number(doc.w.toFixed(2)) + ' × ' + Number(doc.h.toFixed(2)) + ' px · ' + doc.things.length + ' layers'
    $('[data-ws=focus]').disabled = !current().length
    const mini = $('#wsMini')
    const page = Artboards.page(doc)
    mini.value = page
    loadDoc(page)
      .then(() => {
        if (mini.isConnected && mini.value === page) mini.innerHTML = miniSvg(page)
      })
      .catch(() => {})
    track()
  }
  // Keep the entire selection toolbar reachable even between two panels.
  // Never clone controls. Range inputs still dispatch through #options.
  const bars = [$('#bar'), $('#options')]
  function collapse(bar) {
    bar.classList.remove('wsOverflowOpen')
    const toggle = bar.querySelector('.wsExpand')
    if (toggle) {
      toggle.setAttribute('aria-expanded', 'false')
      toggle.title = 'Show all controls'
      toggle.setAttribute('aria-label', toggle.title)
    }
  }
  function overflow(bar) {
    collapse(bar)
    bar.querySelector('.wsExpand')?.remove()
    if (!bar.firstElementChild || !bar.clientWidth || bar.scrollWidth <= bar.clientWidth + 1) return
    const button = document.createElement('button')
    button.className = 'wsExpand'
    button.innerHTML = ico('chevrons-down')
    button.title = 'Show all controls'
    button.setAttribute('aria-label', button.title)
    button.setAttribute('aria-expanded', 'false')
    button.onclick = () => {
      if (bar.classList.contains('wsOverflowOpen')) return collapse(bar)
      bars.forEach(collapse)
      bar.scrollLeft = 0
      bar.classList.add('wsOverflowOpen')
      button.title = 'Show fewer controls'
      button.setAttribute('aria-label', button.title)
      button.setAttribute('aria-expanded', 'true')
    }
    bar.append(button)
    icons()
  }
  const reflow = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const bar = entry.target
      if (!bar.classList.contains('wsOverflowOpen') && bar.dataset.lastWidth !== String(bar.clientWidth)) {
        bar.dataset.lastWidth = String(bar.clientWidth)
        overflow(bar)
      }
    }
  })
  bars.forEach((bar) => reflow.observe(bar))
  document.addEventListener(
    'pointerdown',
    (e) => {
      for (const bar of bars)
        if (!bar.contains(e.target) && bar.classList.contains('wsOverflowOpen')) collapse(bar)
    },
    true,
  )
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && bars.some((b) => b.classList.contains('wsOverflowOpen'))) {
        bars.forEach(collapse)
        e.stopImmediatePropagation()
        e.preventDefault()
      }
    },
    true,
  )
  function layout(el) {
    const groups = [
      [
        'Compose',
        [
          ['panels', 'panels-top-left', 'Figure panels', 'Grid, panel labels and spacing'],
          ['placeFigure', 'file-plus-2', 'Place figure', 'Combine projects and panels'],
          ['newPictureFrame', 'frame', 'Picture frame', 'Create an image placeholder or frame'],
          ['addKey', 'list', 'Add a color key', 'Legend and labels'],
          ['typography', 'baseline', 'Format text boxes', 'Size and style of labels'],
          ['colorStudio', 'palette', 'Color studio', 'Recolor artwork, match palettes and test contrast'],
          ['links', 'component', 'Symbols & colors', 'Link artwork and swatches'],
        ],
      ],
      [
        'Pages & alignment',
        [
          ['pages', 'scan', 'Canvas size', 'Dimensions and background'],
          ['artboards', 'panels-top-left', 'Artboards & slices', 'Pages, bleed and exports'],
          [
            'publication',
            'book-open',
            'Pages & references',
            'Sections, headers, footers, links, contents and index',
          ],
          [
            'pageContents',
            'list-ordered',
            'Table of contents',
            'Headings, list of figures and index terms',
          ],
          ['masters', 'copy', 'Master layouts', 'Repeat headers, artwork and page numbers'],
          ['plane', 'box', 'Drawing planes', 'Isometric views, stacks and depth'],
          ['gridSettings', 'grid-3x3', 'Rulers & grids', 'Baseline, isometric and spacing'],
          ['pageGuides', 'columns-3', 'Layout guides', 'Margins, columns and rows'],
          ...(doc.guides
            ? [
                [
                  'guideVisibility',
                  'eye',
                  doc.guides.visible ? 'Hide guides' : 'Show guides',
                  'Guide visibility',
                ],
              ]
            : []),
          ['snapSettings', 'magnet', 'Snapping', 'Alignment targets, gaps and angles'],
        ],
      ],
      [
        'Measure & annotate',
        [
          ['measure', 'ruler', 'Measure distance & area', 'Dimensions and angles'],
          ['scaleBar', 'ruler', 'Scale bar', 'Image calibration in physical units'],
          ['inset', 'zoom-in', 'Magnified view', 'Linked detail inset'],
        ],
      ],
      [
        'Transform selection',
        [
          [
            'transformSelection',
            'scaling',
            'Transform selection',
            'Scale and rotate together or individually',
          ],
          ['constraints', 'pin', 'Layout constraints', 'Pin artwork when resizing'],
          ['vectorFill', 'paint-bucket', 'Vector fill', 'Color areas enclosed by lines and curves'],
          ['sequences', 'repeat', 'Blend & repeat', 'Live transitions and linked copies along a path'],
          ['repeatCopies', 'copy-plus', 'Repeat selection', 'Step and repeat copies'],
          ['selectionExport', 'download', 'Export selection', 'Share selected layers only'],
        ],
      ],
      [
        'Data & automation',
        [
          ['dataField', 'braces', 'Data fields', 'Variable text, colors, icons and page numbers'],
          ['mergeRecords', 'layout-grid', 'Data merge', 'Build pages or label sheets from worksheet rows'],
        ],
      ],
      [
        'Publish & exchange',
        [
          ['figureSteps','clapperboard','Figure steps','Reveal layers, add motion and export slides or animation'],
          [
            'presentFigure',
            'presentation',
            'Present figure',
            'Clickable references, slides and full screen',
          ],
          [
            'resources',
            'folder-open',
            'Resource manager',
            'Placed resolution, source credits and replacement',
          ],
          [
            'packageFigure',
            'package',
            'Collect project',
            'Gather pictures, originals, worksheets and an editable project',
          ],
          ['preflight', 'scan-eye', 'Publication proof', 'Check resolution and accessibility'],
          ...(PrintProof.available()
            ? [['printProof', 'printer', 'Color profiles & plates', 'ICC, CMYK, separations and proofs']]
            : []),
          ['printSize', 'image', 'Publication PNG', 'Physical dimensions and dpi'],
          ['affinity', 'layers-3', 'Layered drawings', 'Open editable .af files or export layers'],
          ['openPdf', 'file-input', 'Import PDF', 'Choose pages, crop or edit paths and labels'],
          ['openSlides', 'presentation', 'Import PowerPoint', 'Convert slides to editable artboards'],
          ['openVector', 'file-input', 'Open SVG, PSD or ORA', 'Import vector or layered graphics'],
        ],
      ],
    ]
    const top = [
      ['figureTable', 'table-2', 'Table', 'Merge, style or link worksheet cells'],
      ['diagram', 'workflow', 'Diagrams', 'Smart flowcharts and timelines'],
      ['panel-templates', 'layout-template', 'Templates', 'Reusable scientific layouts'],
    ]
    el.classList.add('wsLayout')
    const search = document.createElement('div')
    search.className = 'field wsSearch'
    search.innerHTML =
      ico('search') +
      '<input id="wsSearchLayout" aria-label="Find a layout tool" placeholder="Find a layout tool" type="search">'
    el.before(search)
    const input = search.querySelector('input')
    input.value = query
    function filter(reset = false) {
      query = input.value
      const keys = query.toLowerCase().trim().split(/\s+/).filter(Boolean)
      const searching = !!keys.length
      const make = (arr) => arr.map((parts) => btn(...parts)).join('')
      const compose = [
        [
          'figureStudio',
          'panels-top-left',
          'Assemble figure',
          'Arrange panels and artwork in a grid',
          'primary labPanelButton',
        ],
      ]
      el.innerHTML = searching ? '' : make(compose) + '<div class="wsLayoutTop">' + make(top) + '</div>'
      let count = 0
      for (const [name, items] of [...(searching ? [['Start', [...compose, ...top]]] : []), ...groups]) {
        const rows = items.filter((v) =>
          keys.every((word) => (name + ' ' + v.slice(2, 4).join(' ')).toLowerCase().includes(word)),
        )
        if (!rows.length) continue
        count += rows.length
        const part = document.createElement('details')
        part.open = searching || !folded.includes(name)
        part.innerHTML =
          '<summary>' +
          ico('chevron-right') +
          name +
          '<small>' +
          rows.length +
          '</small></summary>' +
          make(rows)
        part.ontoggle = () => {
          if (searching || !part.isConnected) return
          if (part.open === !folded.includes(name)) return
          folded = part.open ? folded.filter((v) => v !== name) : [...folded, name]
          persist()
        }
        el.append(part)
      }
      if (!count)
        el.innerHTML =
          '<p class="sub">No layout tools found.</p>' + btn('findTool', 'search', 'Search all tools')
      el.scrollTop = reset ? 0 : scroll
      icons()
    }
    input.oninput = () => filter(true)
    input.onkeydown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        input.value = ''
        filter(true)
      }
      if (e.key === 'Enter') {
        e.preventDefault()
        el.querySelector('button')?.click()
      }
    }
    filter()
    el.onscroll = () => {
      scroll = el.scrollTop
    }
  }

  function settings() {
    const popup = document.createElement('dialog')
    popup.id = 'wsSettingsDialog'
    popup.setAttribute('aria-labelledby', 'wsTitle')
    document.body.append(popup)
    let draft = W.options(state),
      collection = saved.slice(),
      name = 'My workspace',
      active = 'current'
    const q = (s) => popup.querySelector(s)
    const all = (s) => [...popup.querySelectorAll(s)]
    const option = (id, title, selected) =>
      '<option value="' +
      esc(id) +
      '" ' +
      (id === selected ? 'selected' : '') +
      '>' +
      esc(title) +
      '</option>'
    const preview = () => {
      const v = q('#wsSample')
      v.innerHTML =
        '<div style="width:' +
        (draft.compact ? '6' : '10') +
        '%"><i></i><i></i><i></i><i></i><i></i></div>' +
        (draft.start !== 'closed' ? '<b style="width:' + Math.round(draft.left / 15) + '%"></b>' : '') +
        '<span><em></em></span>' +
        (draft.dock !== 'closed'
          ? '<b class="' +
            (draft.split && side(draft.dock) ? 'split' : '') +
            '" style="width:' +
            Math.round(draft.right / 15) +
            '%"></b>'
          : '')
    }
    function render() {
      const scroll = q('#wsOrder')?.scrollTop || 0
      const presets = Object.entries(W.presets)
        .map(([id, v]) => option(id, v.name, active))
        .join('')
      popup.innerHTML =
        '<div class="row"><h2 id="wsTitle">Customize workspace</h2>' +
        tool('exit', 'x', 'Close') +
        '</div>' +
        '<div class="wsColumns"><div><div id="wsSample" aria-hidden="true"></div>' +
        '<label>Layout<select id="wsPick">' +
        option('current', 'Current layout', active) +
        '<optgroup label="Presets">' +
        presets +
        '</optgroup>' +
        (collection.length
          ? '<optgroup label="Saved on this device">' +
            collection.map((f, i) => option('saved' + i, f.name, active)).join('') +
            '</optgroup>'
          : '') +
        '</select></label><div class="wsPair"><label>Start with<select data-pref="start">' +
        option('closed', 'Closed', draft.start) +
        draft.order
          .filter((t) => !draft.hidden.includes(t))
          .map((t) => option(t, names[t], draft.start))
          .join('') +
        '</select></label>' +
        '<label>Right panel<select data-pref="dock">' +
        option('closed', 'Closed', draft.dock) +
        W.pane.map((t) => option(t, panes[t][1], draft.dock)).join('') +
        '</select></label></div>' +
        '<div class="wsPair">' +
        ['left', 'right']
          .map(
            (k) =>
              '<label>' +
              (k === 'left' ? 'Left' : 'Right') +
              ' width (px)<input type="number" min="272" max="480" step="1" value="' +
              draft[k] +
              '" data-pref="' +
              k +
              '"></label>',
          )
          .join('') +
        '</div>' +
        '<label class="wsTick"><input type="checkbox" data-pref="compact" ' +
        (draft.compact ? 'checked' : '') +
        '> Compact toolbar</label>' +
        '<label class="wsTick"><input type="checkbox" data-pref="split" ' +
        (draft.split ? 'checked' : '') +
        '> Split Arrange and Layers</label>' +
        '<p>Drag a panel edge to resize it. Double-click to reset. Narrow windows use one sidebar.</p></div>' +
        '<div class="wsCustom"><div class="row"><strong>Sidebar tools</strong><span class="spacer"></span>' +
        row('reset', 'rotate-ccw', 'Reset') +
        '</div>' +
        '<div id="wsOrder" class="scroll">' +
        draft.order
          .map(
            (k, i) =>
              '<div class="wsItem row" draggable="true" data-item="' +
              k +
              '"><span>' +
              ico('grip-vertical') +
              '</span><label><input type="checkbox" value="' +
              k +
              '" ' +
              (draft.hidden.includes(k) ? '' : 'checked') +
              '>' +
              esc(names[k]) +
              '</label>' +
              tool('up', 'chevron-up', 'Move ' + names[k] + ' up', i ? '' : 'disabled') +
              tool(
                'down',
                'chevron-down',
                'Move ' + names[k] + ' down',
                i === draft.order.length - 1 ? 'disabled' : '',
              ) +
              '</div>',
          )
          .join('') +
        '</div>' +
        '<div class="wsSaveRow"><input id="wsProfile" maxlength="54" aria-label="Workspace name" value="' +
        esc(name) +
        '">' +
        row('save', 'plus', 'Save layout') +
        (active.startsWith('saved') ? tool('remove', 'trash-2', 'Remove saved layout') : '') +
        '</div><p>Saved layouts stay on this device. Export a copy to use it elsewhere.</p></div></div>' +
        '<div id="wsError" role="status"></div><div class="wsEnd row">' +
        row('import', 'upload', 'Import layout') +
        row('export', 'download', 'Export') +
        '<input id="wsImport" type="file" accept=".json,application/json" hidden><span class="spacer"></span>' +
        row('exit', 'x', 'Cancel') +
        row('apply', 'check', 'Apply', 'class="primary"') +
        '</div>'
      preview()
      icons()
      q('#wsOrder').scrollTop = scroll
      q('#wsProfile').oninput = (e) => {
        name = e.target.value
      }
      q('#wsPick').onchange = (e) => {
        active = e.target.value
        const src = collection[+active.slice(5)]
        if (active === 'current') {
          draft = W.options(state)
          name = 'My workspace'
        } else if (active.startsWith('saved')) {
          draft = W.options(src.settings)
          name = src.name
        } else {
          draft = W.preset(active)
          name = W.presets[active].name
        }
        render()
      }
      for (const field of all('[data-pref]')) {
        field.onchange = () => {
          draft[field.dataset.pref] =
            field.type === 'checkbox'
              ? field.checked
              : field.type === 'number'
                ? field.valueAsNumber
                : field.value
          if (field.dataset.pref === 'split' && field.checked && !side(draft.dock)) {
            draft.dock = 'arrange'
            q('[data-pref=dock]').value = 'arrange'
          }
          preview()
        }
      }
      const clear = () => all('[data-item]').forEach((node) => delete node.dataset.drop)
      let source = ''
      for (const node of all('[data-item]')) {
        const k = node.dataset.item
        node.querySelector('input').onchange = (e) => {
          if (e.target.checked) draft.hidden = draft.hidden.filter((v) => v !== k)
          else if (draft.hidden.length === tabs.length - 1) {
            e.target.checked = true
            q('#wsError').textContent = 'Keep at least one sidebar item.'
            return
          } else draft.hidden.push(k)
          if (draft.hidden.includes(draft.start))
            draft.start = draft.order.find((t) => !draft.hidden.includes(t))
          render()
          q('[data-item="' + k + '"] input').focus({ preventScroll: true })
        }
        node.ondragstart = (e) => {
          source = k
          e.dataTransfer.setData('text/plain', k)
          e.dataTransfer.effectAllowed = 'move'
        }
        node.ondragover = (e) => {
          if (!source) return
          e.preventDefault()
          clear()
          if (source !== k)
            node.dataset.drop = draft.order.indexOf(source) < draft.order.indexOf(k) ? 'after' : 'before'
        }
        node.ondrop = (e) => {
          if (!source) return
          e.preventDefault()
          e.stopPropagation()
          move(source, draft.order.indexOf(k))
          source = ''
        }
        node.ondragend = () => {
          clear()
          source = ''
        }
      }
      q('#wsImport').onchange = async (e) => {
        try {
          const f = e.target.files[0]
          if (!f) return
          if (f.size > 50000) throw Error('Choose a workspace layout file smaller than 50 KB.')
          const loaded = W.read(JSON.parse(await f.text()))
          draft = loaded.settings
          name = loaded.name
          active = 'imported'
          render()
          q('#wsPick').add(new Option('Imported layout', 'imported', true, true))
          q('#wsError').textContent = 'Imported. Apply this layout or save it under a name.'
        } catch (e) {
          q('#wsError').textContent =
            e instanceof SyntaxError ? 'Open a valid JSON workspace file.' : e.message
        }
      }
    }
    function move(k, index) {
      const order = draft.order
      order.splice(order.indexOf(k), 1)
      order.splice(index, 0, k)
      render()
    }
    popup.onclick = (e) => {
      const b = e.target.closest('[data-ws]')
      if (!b) return
      const k = b.dataset.ws
      try {
        if (k === 'exit') return popup.close()
        if (k === 'apply') {
          state = W.options(draft)
          saved = collection
          persist()
          popup.close()
          panel = innerWidth <= 900 || state.start === 'closed' ? '' : state.start
          last = ''
          panelUI()
          paint()
          return
        }
        if (k === 'import') return q('#wsImport').click()
        if (k === 'reset') {
          draft = W.preset()
          active = 'default'
          name = 'My workspace'
          return render()
        }
        if (k === 'up' || k === 'down') {
          const id = b.closest('[data-item]').dataset.item
          move(id, draft.order.indexOf(id) + (k === 'up' ? -1 : 1))
          q('[data-item="' + id + '"] [data-ws="' + k + '"]').focus()
        }
        if (k === 'export') {
          const file = W.file(name, draft)
          download(JSON.stringify(file, null, 2), 'application/json', 'json', file.name + ' workspace')
        }
        if (k === 'save') {
          const file = W.file(name, draft)
          const existing = collection.findIndex((f) => f.name.toLowerCase() === file.name.toLowerCase())
          if (existing >= 0 && active !== 'saved' + existing)
            throw Error('Choose a new layout name or select the saved layout to update it.')
          if (existing < 0 && collection.length >= 20) throw Error('Keep up to 20 saved layouts.')
          if (existing >= 0) collection[existing] = file
          else collection.push(file)
          active = 'saved' + collection.indexOf(file)
          render()
          q('#wsError').textContent = 'Choose Apply to keep the saved layout.'
        }
        if (k === 'remove' && active.startsWith('saved')) {
          collection.splice(+active.slice(5), 1)
          active = 'current'
          render()
          q('#wsError').textContent = 'Layout removed from the list. Choose Apply to keep this change.'
        }
      } catch (e) {
        q('#wsError').textContent = e.message
      }
    }
    popup.addEventListener('close', () => popup.remove(), { once: true })
    render()
    popup.showModal()
  }
  acts.workspace = settings
  acts.rightDock = () => show(enabled() ? 'closed' : side(panel) ? panel : 'arrange')
  acts.pinPanel = () => show(side(panel) ? panel : 'arrange')
  $('#wsToggle').oncontextmenu = (e) => {
    e.preventDefault()
    settings()
  }
  return { route, setup, refresh, track, visibleTabs, layout, onResize, enabled, wide, overflow }
})()
