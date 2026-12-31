// An isolated draft preserves the original and the editor's undo history.
const BioDesignUI = (() => {
  const M = BioDesign
  const b = (key, icon, name = '', title = name, selected = false) =>
    '<button type="button" data-bis="' +
    key +
    '" title="' +
    esc(title) +
    '" aria-label="' +
    esc(title) +
    '"' +
    (selected ? ' class="chosen"' : '') +
    '>' +
    (icon ? ico(icon) : '') +
    (name ? '<span>' + esc(name) + '</span>' : '') +
    '</button>'
  const opts = (values, key) =>
    Object.entries(values)
      .map(
        ([v, s]) =>
          '<option value="' + esc(v) + '"' + (v === key ? ' selected' : '') + '>' + esc(s) + '</option>',
      )
      .join('')
  const check = (key, name, value) =>
    '<label class="bis-check"><input type="checkbox" data-biv="' +
    key +
    '"' +
    (value ? ' checked' : '') +
    '>' +
    esc(name) +
    '</label>'
  const select = (key, name, value, items) =>
    '<label>' + esc(name) + '<select data-biv="' + key + '">' + opts(items, value) + '</select></label>'
  const color = (key, title, c) =>
    '<label class="bis-color"><input type="color" data-biv="' +
    key +
    '" value="' +
    esc(c) +
    '">' +
    esc(title) +
    '</label>'
  const range = (key, title, value, min, max, step = 1) =>
    '<label class="bis-range"><span>' +
    esc(title) +
    '</span><input aria-label="' +
    esc(title) +
    '" data-biv="' +
    key +
    '" type="range" min="' +
    min +
    '" max="' +
    max +
    '" step="' +
    step +
    '" value="' +
    value +
    '"><input aria-label="' +
    esc(title) +
    ' value" data-biv="' +
    key +
    '" type="number" min="' +
    min +
    '" max="' +
    max +
    '" step="' +
    step +
    '" value="' +
    value +
    '"></label>'
  const row = (...values) => '<div class="bis-row">' + values.join('') + '</div>'
  const hint = (text) => '<p class="bis-tip">' + esc(text) + '</p>'
  const card = (key, label, body, expanded = false) =>
    '<details data-bisbox="' +
    key +
    '"' +
    (expanded ? ' open' : '') +
    '><summary>' +
    esc(label) +
    '</summary>' +
    body +
    '</details>'
  const all = M.list()
  const clean = (s) => s.toLowerCase().replace(/[-_]/g, ' ')
  const isSymbol = (o) => o?.kind === 'icon' && M.has(o.key)
  const hideFields = (family, v) => {
    const hide = []
    const drop = (q) => hide.push(...q.split(' '))
    if (family === 'cell') {
      if (v.nucleus === 'none') drop('size x y angle nucleoli foci')
      if (['round', 'oval', 'disc'].includes(v.shape)) drop('depth lobes')
      if (['tile', 'spindle', 'block', 'bud'].includes(v.shape))
        drop(v.shape === 'tile' ? 'depth' : 'lobes')
      if (v.sites === 'none') drop('count reach')
      if (!v.granules) drop('diameter')
    } else if (family === 'antibody') {
      if (v.form !== 'cluster') drop('copies')
      if (['single', 'arm', 'foot', 'strand', 'tandem'].includes(v.form)) drop('left right length')
      if (['foot', 'strand', 'tandem'].includes(v.form)) drop('span light')
      if (['single', 'arm', 'strand', 'tandem'].includes(v.form)) drop('sugars mount cross stem lean')
      if (v.form === 'single') drop('light')
      if (v.form === 'pair') drop('sugars mount stem lean')
      if (v.form === 'foot') drop('tip')
      if (v.form === 'compact') drop('light sugars mount cross')
    } else if (family === 'particle') {
      if (v.spikes === 'none') drop('count reach angle')
      if (['simple', 'none'].includes(v.shell)) drop('width')
      if (v.core === 'none') drop('size')
      if (!['ripple', 'faceted'].includes(v.body) && v.core !== 'poly') drop('sides')
      if (!['dots', 'beads', 'rings'].includes(v.cargo)) drop('radius')
      if (!['dots', 'beads', 'rings', 'thread', 'strands'].includes(v.cargo)) drop('number')
    } else if (family === 'microbe') {
      if (!v.pili) drop('length')
      if (!v.tails) drop('tailSide reach wave curl')
      if (v.form === 'sphere') drop('aspect')
      if (['pair', 'chain'].includes(v.form)) drop('count')
    } else if (family === 'array') {
      if (['array', 'strip'].includes(v.form)) drop('depth')
      if (v.form === 'array') drop('skew')
      if (v.pattern !== 'spots') drop('seed')
      if (!['spots', 'checks', 'row', 'col'].includes(v.pattern)) drop('tones')
    } else if (family === 'vessel') {
      if (!['round', 'bottle', 'flask'].includes(v.form)) drop('neck')
      if (v.closure !== 'flip') drop('opening')
      if (['flip', 'none'].includes(v.closure)) drop('lift')
      if (!v.level) drop('pattern lower count seed')
      if (!['layer', 'pellet'].includes(v.pattern)) drop('lower')
      if (!['dots', 'bubbles', 'speckles'].includes(v.pattern)) drop('count seed')
    } else if (family === 'organelle') {
      if (!['mito', 'plastid', 'golgi', 'reticulum', 'ribosome'].includes(v.form)) drop('curve')
      if (['ribosome', 'pool', 'droplet'].includes(v.form)) drop('count')
      if (['golgi', 'reticulum', 'pore', 'centriole', 'ribosome'].includes(v.form)) drop('width')
      if (['pool', 'droplet'].includes(v.form)) drop('depth')
    }
    return new Set(hide)
  }
  function open(source = null, preset = 'bio_lymphocyte') {
    if (source && (!isSymbol(source) || source.locked))
      return toast('Select an unlocked adjustable illustration.')
    const origin = doc
    let key = source?.key || preset,
      settings = M.normal(key, source?.illustration)
    let name = source?.layerName || M.definition(key).title,
      section = M.definition(key).family,
      view = 'form'
    let group = '',
      query = '',
      past = [],
      future = [],
      zoom = 1,
      showHandles = true,
      rendered,
      gest,
      fieldEdit = null,
      working = false
    let keep = true
    const base = source && M.paint(source.key, source.illustration)
    const previous = base
      ? new Map(base.parts.filter((q) => source.parts?.[q.slot]).map((q) => [q.key, source.parts[q.slot]]))
      : null
    modal(
      'Illustration studio',
      '<div class="bis-editor"><div class="bis-library">' +
        '<input type="search" id="bis-search" placeholder="Search illustrations" aria-label="Search illustrations">' +
        '<select aria-label="Illustration category" id="bis-family">' +
        opts({ all: 'All illustrations', ...M.families }, section) +
        '</select>' +
        '<div id="bis-library"></div><small id="bis-count"></small></div>' +
        '<div class="bis-stage"><div class="bis-row bis-tools">' +
        b('undo', 'undo-2', '', 'Undo edit') +
        b('redo', 'redo-2', '', 'Redo edit') +
        '<span class="bis-spacer"></span>' +
        b('handles', 'move', 'Handles', 'Show or hide direct controls', true) +
        b('zoomOut', 'zoom-out', '', 'Zoom out') +
        b('fit', null, '100%', 'Show entire illustration') +
        b('zoomIn', 'zoom-in', '', 'Zoom in') +
        '</div>' +
        '<div id="bis-canvas"><svg id="bis-svg" xmlns="http://www.w3.org/2000/svg" viewBox="-12 -12 280 280" role="img"></svg></div>' +
        '<div id="bis-tip"></div><div class="bis-row bis-info"><input id="bis-name" aria-label="Illustration name" value="' +
        esc(name) +
        '" maxlength="94">' +
        b('reset', 'rotate-ccw', 'Reset', 'Restore this preset') +
        '</div></div>' +
        '<div class="bis-inspector"><div class="bis-tabs">' +
        b('tab:form', null, 'Structure') +
        b('tab:paint', null, 'Colors') +
        b('tab:groups', null, 'Groups') +
        b('tab:wells', null, 'Wells') +
        '</div><div id="bis-props"></div></div></div>' +
        '<div class="bis-bottom">' +
        b('save', 'bookmark-plus', 'Save to My icons') +
        '<span id="bis-feedback" role="status"></span>' +
        b('parts', 'layers', 'Edit parts', 'Apply, then edit individual paths') +
        '</div>',
      source ? 'Apply changes' : 'Insert icon',
    )
    const root = dialog.querySelector('form'),
      submit = root.querySelector('button.primary')
    const e = (k) => root.querySelector('#bis-' + k),
      action = (k) => root.querySelector('[data-bis="' + k + '"]')
    root.querySelector('.bis-bottom').append(submit)
    const stage = e('svg'),
      panelBox = e('props'),
      library = e('library'),
      tip = e('tip')
    const selected = () => rendered.groups.find((g) => g.key === group)
    const family = () => M.definition(key).family
    const snapshotDraft = () => structuredClone({ key, name, settings, group, keep })
    const record = () => {
      past.push(snapshotDraft())
      if (past.length > 64) past.shift()
      future = []
    }
    const status = (s, bad = false) => {
      e('feedback').textContent = s
      e('feedback').classList.toggle('bis-invalid', bad)
    }
    const error = (v) => status(v.message || String(v), true)
    const restore = (from, to) => {
      if (!from.length) return
      to.push(snapshotDraft())
      ;({ key, name, settings, group, keep } = from.pop())
      section = family()
      query = ''
      e('search').value = ''
      e('family').value = section
      e('name').value = name
      renderList()
      render()
    }
    const remap = () => {
      const slots = {}
      if (keep && previous?.size && family() === M.definition(source.key).family) {
        for (const q of rendered.parts) if (previous.has(q.key)) slots[q.slot] = previous.get(q.key)
      }
      return Object.keys(slots).length ? slots : null
    }
    const mapping = () => (keep && source?.key === key ? source?.inkMap : null)
    function renderList() {
      const words = clean(query).trim().split(/\s+/)
      const matches = all.filter(
        (p) =>
          (section === 'all' || section === p.family) &&
          words.every((w) => clean([p.key, p.title, M.families[p.family], p.tags].join(' ')).includes(w)),
      )
      e('count').textContent = matches.length + ' of ' + all.length + ' adjustable icons'
      library.innerHTML =
        matches
          .map(
            (p) =>
              '<button type="button" title="' +
              esc(p.title) +
              '" data-bis="select:' +
              p.key +
              '" aria-pressed="' +
              (key === p.key) +
              '"><img draggable="false" alt="" src="' +
              art[p.key] +
              '"><span>' +
              esc(p.title) +
              '</span></button>',
          )
          .join('') || hint('No matches. Try searching all illustrations.')
      library.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' })
    }
    function draw() {
      if (view === 'wells' && family() !== 'array') view = 'form'
      action('tab:wells').hidden = family() !== 'array'
      stage.classList.toggle('bis-well-brush', view === 'wells')
      rendered = M.paint(key, settings)
      if (!selected()) group = rendered.groups.find((g) => !g.hidden)?.key || rendered.groups[0].key
      const ink = mapping(),
        patch = remap()
      const draw = ink ? ColorStyle.sourcePaints(rendered.svg, ink) : rendered.svg
      const svg = partMarkup(draw, patch)
      stage.innerHTML = svg.slice(svg.indexOf('>') + 1, svg.lastIndexOf('</svg>'))
      stage.setAttribute('aria-label', name)
      action('undo').disabled = !past.length
      action('redo').disabled = !future.length
      action('fit').querySelector('span').textContent = Math.round(zoom * 100) + '%'
      stage.style.width = stage.style.height = zoom * 100 + '%'
      action('zoomIn').disabled = zoom >= 3
      action('zoomOut').disabled = zoom <= 1
      action('handles').classList.toggle('chosen', showHandles && !['groups', 'wells'].includes(view))
      const g = selected()
      if (view === 'groups') {
        const element = stage.querySelector('[data-section="' + group + '"]')
        if (element && !g.hidden) {
          const q = element.getBBox()
          const box =
            '<rect class="bis-bound" x="' +
            (q.x - 4) +
            '" y="' +
            (q.y - 4) +
            '" width="' +
            (q.width + 8) +
            '" height="' +
            (q.height + 8) +
            '" rx="4"/>'
          stage.insertAdjacentHTML('beforeend', box)
        }
      } else if (showHandles && view !== 'wells') {
        const handles = rendered.handles
          .map(
            (h) =>
              '<g data-bih="' +
              h.key +
              '" transform="translate(' +
              h.point.join(' ') +
              ')" aria-label="' +
              esc(h.title) +
              '"><title>' +
              esc(h.title) +
              '</title><circle r="9" fill="transparent"/><circle class="bis-knob" r="4.25"/><circle r="1.9" fill="#6044d0"/></g>',
          )
          .join('')
        stage.insertAdjacentHTML('beforeend', handles)
      }
      tip.textContent =
        view === 'wells'
          ? 'Click or drag to paint. Hold Option or Alt to restore the pattern.'
          : view === 'groups'
            ? 'Drag a group to position it. Adjust its size and rotation on the right.'
            : showHandles
              ? 'Drag the purple handles, or click a part to edit its group.'
              : 'Click a part to edit the whole group.'
      if (!gest) status(rendered.groups.length + ' groups · ' + rendered.parts.length + ' paths')
      const ok = rendered.groups.some((g) => !g.hidden && g.parts.length)
      if (!ok) error('Keep a visible group.')
      submit.disabled = action('parts').disabled = action('save').disabled = !ok || working
    }
    function controls() {
      const defs = M.options[family()],
        ignored = hideFields(family(), settings.values)
      const input = (k) => {
        const f = defs[k],
          v = settings.values[k],
          key = 'value:' + k
        if (f.choices) return select(key, f.title, v, f.choices)
        if (typeof f.value === 'boolean') return check(key, f.title, v)
        return range(key, f.title, v, f.min, f.max, f.step)
      }
      return Object.entries(M.sections[family()])
        .map(([title, fields], i) => {
          const allowed = fields.split(' ').filter((k) => !ignored.has(k))
          return allowed.length ? card(family() + title, title, allowed.map(input).join(''), i < 2) : ''
        })
        .join('')
    }
    function paintFields() {
      const col = M.colors(settings)
      const palettes = Object.entries(M.palettes)
        .map(
          ([name, v]) =>
            '<button type="button" data-bis="palette:' +
            name +
            '" title="' +
            esc(name) +
            '" aria-label="Use ' +
            esc(name) +
            ' palette" class="' +
            (settings.palette === name ? 'chosen' : '') +
            '">' +
            [v[1], v[2], v[3], v[4]].map((c) => '<i style="background:' + c + '"></i>').join('') +
            '</button>',
        )
        .join('')
      return (
        select('look', 'Appearance', settings.look, M.themes) +
        range('weight', 'Outline', settings.weight, 0.25, 7, 0.05) +
        '<h4>Palette</h4><div class="bis-palettes">' +
        palettes +
        '</div><h4>Individual colors</h4><div class="bis-colors">' +
        Object.entries(M.roles)
          .map(([k, name]) => color('color:' + k, name, col[k]))
          .join('') +
        '</div>' +
        b('clearColors', 'rotate-ccw', 'Restore palette') +
        hint(
          settings.look === 'solid'
            ? 'Uses the body and outline colors. Groups can have their own colors.'
            : settings.look === 'outline'
              ? 'Uses the outline color on a white fill.'
              : 'Individual color and path settings take priority over the palette.',
        )
      )
    }
    function groupFields() {
      const g = selected()
      return (
        '<div class="bis-groups">' +
        rendered.groups
          .map((q) =>
            row(
              '<button type="button" data-bis="group:' +
                q.key +
                '" class="bis-layer' +
                (q === g ? ' chosen' : '') +
                '"><span>' +
                esc(q.title) +
                '</span><small>' +
                q.parts.length +
                '</small></button>',
              b(
                'eye:' + q.key,
                q.hidden ? 'eye-off' : 'eye',
                '',
                q.hidden ? 'Show ' + q.title : 'Hide ' + q.title,
              ),
            ),
          )
          .join('') +
        '</div>' +
        '<h4>' +
        esc(g.title) +
        '</h4>' +
        range('group:dx', 'Move X', g.dx ?? 0, -160, 160, 0.5) +
        range('group:dy', 'Move Y', g.dy ?? 0, -160, 160, 0.5) +
        range('group:scale', 'Scale', g.scale ?? 1, 0.1, 3, 0.01) +
        range('group:rotation', 'Rotation', g.rotation ?? 0, -360, 360, 1) +
        row(
          color('group:color', 'Recolor', g.color || M.colors(settings).body),
          b('noColor', 'eraser', '', 'Use the palette colors', !g.color),
        ) +
        b('restoreGroup', 'rotate-ccw', 'Reset group')
      )
    }
    const folds = new Map()
    let markInk = 'feature',
      customInk = '#ff7747',
      brushMode = 'one',
      addresses = '',
      lastAddress = ''
    function wellFields() {
      const palette = M.colors(settings)
      const n = Object.keys(settings.wells || {}).length
      const override = Object.values(settings.groups || {}).some((g) => g.color)
      const ink = markInk === 'custom' ? customInk : palette[markInk]
      return `<div class="bis-well-panel">
        <h4>Paint positions</h4>
        <div class="bis-well-colors">
          ${Object.entries(palette)
            .map(
              ([k, tone]) =>
                `<button data-bis="wellInk:${k}" title="${esc(M.roles[k])}" aria-label="Paint with ${esc(M.roles[k])}" type="button" class="${markInk === k ? 'chosen' : ''}"><i style="background:${tone}"></i></button>`,
            )
            .join('')}
        </div>
        <div class="bis-row">
          ${b('wellInk:custom', 'pipette', 'Custom', 'Paint with custom color', markInk === 'custom')}
          <input type="color" id="bis-wellColor" aria-label="Custom position color" value="${customInk}">
          ${b('wellInk:erase', 'eraser', 'Erase', 'Return to pattern', markInk === 'erase')}
        </div>
        <div class="bis-row bis-well-mode">
          ${[
            ['one', 'One'],
            ['row', 'Row'],
            ['col', 'Column'],
            ['block', 'Block'],
          ]
            .map(([k, title]) => b('wellMode:' + k, null, title, title, brushMode === k))
            .join('')}
        </div>
        <p id="bis-coord" role="status">${esc(lastAddress || 'Move over a position to see its address.')}</p>
        <h4>By address</h4>
        <input id="bis-address" type="text" maxlength="2048" placeholder="A1:C3, D5, H8" aria-label="Well addresses" value="${esc(addresses)}">
        <div class="bis-row bis-well-apply">
          ${b('wellRange', markInk === 'erase' ? 'eraser' : 'paint-bucket', markInk === 'erase' ? 'Erase range' : 'Paint range')}
          ${ink ? `<span id="bis-activeInk"><i style="background:${ink}"></i>${esc(ink)}</span>` : ''}
        </div>
        ${hint('Use A1 for one position, B2:C4 for a block, A for a row, 3 for a column, or * for all. Separate ranges with commas.')}
        ${['outline', 'solid', 'mono'].includes(settings.look) ? hint('Choose Flat color or Shaded to see the individual colors in full.') : ''}
        ${override ? hint('Groups with their own color take precedence. Clear that color in Groups to see the individual marks.') : ''}
        <h4>${n} custom ${n === 1 ? 'position' : 'positions'}</h4>
        ${b('wellClear', 'rotate-ccw', 'Clear custom colors', 'Restore the pattern at all positions')}
      </div>`
    }
    function hitAddress(event) {
      const piece = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-piece]')
      if (piece && stage.contains(piece))
        return /^(?:Well|Rim|Shine) ([A-P]\d{1,2})$/.exec(piece.getAttribute('data-name'))?.[1]
    }
    function markPositions(expression, paint, original = null) {
      const list = M.wellTargets(settings.values, expression)
      if (!gest) record()
      const wells = { ...(original || settings.wells) }
      for (const location of list) {
        if (paint === null) delete wells[location]
        else wells[location] = paint
      }
      settings.wells = wells
    }
    function wellBrush(event, start) {
      const address = hitAddress(event)
      if (!address) return
      const row = address[0],
        col = address.slice(1)
      lastAddress = address + ' · row ' + row + ' · column ' + col
      if (e('coord')) e('coord').textContent = lastAddress
      if (start) {
        event.preventDefault()
        record()
        const brush =
          event.altKey || markInk === 'erase' ? null : markInk === 'custom' ? customInk : markInk
        gest = {
          id: event.pointerId,
          well: true,
          brush,
          changed: true,
          origin: address,
          initial: { ...settings.wells },
        }
        stage.setPointerCapture(event.pointerId)
      }
      if (!gest?.well || event.pointerId !== gest.id || gest.last === address) return
      gest.last = address
      const expr =
        brushMode === 'row'
          ? row
          : brushMode === 'col'
            ? col
            : brushMode === 'block'
              ? gest.origin + ':' + address
              : address
      markPositions(expr, gest.brush, brushMode === 'block' ? gest.initial : null)
      draw()
      status(expr + ' · ' + (gest.brush ? M.roles[gest.brush] || gest.brush : 'Restored'))
    }
    function inspect() {
      const last = panelBox.dataset.mode,
        y = panelBox.scrollTop,
        scroll = panelBox.querySelector('.bis-groups')?.scrollTop
      for (const el of panelBox.querySelectorAll('details')) folds.set(el.dataset.bisbox, el.open)
      panelBox.innerHTML = { form: controls, paint: paintFields, groups: groupFields, wells: wellFields }[
        view
      ]()
      panelBox.dataset.mode = view
      panelBox.scrollTop = view === last ? y : 0
      for (const el of panelBox.querySelectorAll('details'))
        if (folds.has(el.dataset.bisbox)) el.open = folds.get(el.dataset.bisbox)
      if (scroll && view === 'groups') panelBox.querySelector('.bis-groups').scrollTop = scroll
      if (view === 'groups') action('group:' + group)?.scrollIntoView({ block: 'nearest' })
      for (const name of ['form', 'paint', 'groups', 'wells'])
        action('tab:' + name).classList.toggle('chosen', name === view)
      icons()
    }
    function render() {
      draw()
      inspect()
    }
    function groupChange(k, v) {
      const g = (settings.groups ??= {})
      const q = (g[group] ??= {})
      if (v == null) delete q[k]
      else q[k] = v
    }

    const focus = (id) => {
      if (group !== id || view !== 'groups') {
        group = id
        view = 'groups'
        render()
      }
    }
    const coords = (event) => {
      const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(stage.getScreenCTM().inverse())
      return [p.x, p.y]
    }
    stage.onpointerdown = (event) => {
      if (working || gest || event.button !== 0) return
      if (view === 'wells') return wellBrush(event, true)
      const handle = event.target.closest('[data-bih]')?.dataset.bih
      const target = event.target.closest('[data-section]')?.dataset.section
      if (!handle && !target) return
      event.preventDefault()
      if (!handle) focus(target)
      const start = coords(event)
      gest = {
        id: event.pointerId,
        start,
        handle,
        changed: false,
        settings: structuredClone(settings),
        rendered,
        client: [event.clientX, event.clientY],
      }
      stage.setPointerCapture(event.pointerId)
    }
    stage.onpointermove = (event) => {
      if (view === 'wells') return wellBrush(event, false)
      if (!gest || event.pointerId !== gest.id) return
      if (!gest.changed && Math.hypot(event.clientX - gest.client[0], event.clientY - gest.client[1]) < 2)
        return
      const pt = coords(event)
      if (!gest.changed) {
        record()
        gest.changed = true
      }
      try {
        if (gest.handle) {
          const h = gest.rendered.handles.find((q) => q.key === gest.handle)
          const xy = pt.map((v, i) => Math.min(740, Math.max(-480, h.point[i] + v - gest.start[i])))
          settings = M.moveHandle(key, gest.settings, gest.handle, ...xy, gest.rendered)
          status(h.title)
        } else {
          for (let i = 0; i < 2; i++) {
            const k = i === 0 ? 'dx' : 'dy',
              v = gest.settings.groups?.[group]?.[k] || 0
            const offset = v + (pt[i] - gest.start[i]) / gest.rendered.fit
            groupChange(k, Math.max(-160, Math.min(160, Math.round(offset * 2) / 2)))
          }
          status(selected().title)
        }
        draw()
        for (const el of panelBox.querySelectorAll('[data-biv][type=number],[data-biv][type=range]')) {
          const [type, k] = el.dataset.biv.split(':')
          const v =
            type === 'value'
              ? settings.values[k]
              : type === 'group'
                ? settings.groups?.[group]?.[k]
                : settings[type]
          if (v != null) el.value = v
        }
      } catch (e) {
        error(e)
      }
    }
    const done = (event) => {
      if (!gest || event.pointerId !== gest.id) return
      const changed = gest.changed
      gest = null
      if (changed) render()
    }
    stage.onpointerup = stage.onpointercancel = stage.onlostpointercapture = done
    e('family').onchange = (event) => {
      section = event.target.value
      query = e('search').value = ''
      renderList()
    }
    e('search').oninput = (event) => {
      query = event.target.value
      if (query && section !== 'all') {
        section = e('family').value = 'all'
      }
      renderList()
    }
    e('name').onchange = (event) => {
      record()
      name = event.target.value.trim() || M.definition(key).title
      event.target.value = name
      draw()
    }
    const adjust = (el) => {
      if (!el.matches('[data-biv]') || working) return
      const code = el.dataset.biv,
        [type, k] = code.split(':')
      const numeric = ['range', 'number'].includes(el.type)
      if (numeric && (!el.value || !el.checkValidity())) return
      const v = el.type === 'checkbox' ? el.checked : numeric ? el.valueAsNumber : el.value
      if (fieldEdit !== code) {
        record()
        fieldEdit = code
      }
      if (type === 'value') settings.values[k] = v
      else if (type === 'color') (settings.colors ??= {})[k] = v
      else if (type === 'group') groupChange(k, v)
      else settings[type] = v
      if (numeric)
        for (const peer of panelBox.querySelectorAll('[data-biv="' + code + '"]'))
          if (peer !== el) peer.value = v
      draw()
    }
    panelBox.oninput = (event) => {
      try {
        if (event.target.id === 'bis-address') {
          addresses = event.target.value
          return
        }
        if (event.target.id === 'bis-wellColor') {
          customInk = event.target.value
          markInk = 'custom'
          for (const btn of panelBox.querySelectorAll('[data-bis^="wellInk:"]'))
            btn.classList.toggle('chosen', btn.dataset.bis === 'wellInk:custom')
          if (e('activeInk'))
            e('activeInk').innerHTML = '<i style="background:' + customInk + '"></i>' + esc(customInk)
          return
        }
        adjust(event.target)
      } catch (e) {
        error(e)
      }
    }
    panelBox.onchange = (event) => {
      try {
        const el = event.target
        if (el.id === 'bis-wellColor') return inspect()
        if (!el.matches('[data-biv]')) return
        if (el.type === 'number' && !el.value) {
          inspect()
          return
        }
        if (!el.checkValidity()) {
          el.reportValidity()
          return
        }
        if (!fieldEdit) adjust(el)
        fieldEdit = null
        if (el.tagName === 'SELECT' || el.type === 'checkbox') inspect()
        else if (el.dataset.biv === 'group:color') action('noColor').classList.remove('chosen')
      } catch (e) {
        error(e)
      }
    }
    root.addEventListener('keydown', (event) => {
      const el = event.target
      if (event.isComposing) return
      if (el.id === 'bis-address' && event.key === 'Enter') {
        event.preventDefault()
        return action('wellRange').click()
      }
      if (el.tagName === 'INPUT' && event.key === 'Enter') {
        event.preventDefault()
        el.blur()
      }
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === 'z' &&
        !el.matches('input[type=text],input[type=number],input[type=search]')
      ) {
        event.preventDefault()
        event.shiftKey ? restore(future, past) : restore(past, future)
      }
    })
    function values() {
      const resolved = M.normal(key, settings)
      if (resolved.groups) {
        for (const k of Object.keys(resolved.groups))
          if (!rendered.groups.some((g) => g.key === k)) delete resolved.groups[k]
      }
      return resolved
    }
    async function save() {
      const editable = { key, illustration: values() }
      const slots = remap(),
        ink = mapping()
      if (slots) editable.parts = slots
      if (keep && source?.partSets && family() === M.definition(source.key).family)
        PartSets.assign(editable, PartSets.remap(source.partSets, base.parts, rendered.parts))
      if (ink) editable.inkMap = ink
      const entry = {
        id: id(),
        name,
        created: Date.now(),
        w: 256,
        h: 256,
        src: partURI(editable),
        editable,
      }
      await personalStore('put', entry)
      status('Saved “' + name + '” in My icons.')
    }
    async function apply(parts = false) {
      if (working || submit.disabled || !root.reportValidity()) return
      working = true
      submit.disabled = true
      try {
        const options = { action: source ? 'change' : 'insert', preset: key, layerName: name, ...values() }
        const ids = source ? [source.id] : []
        const ops = source && !keep ? [{ op: 'illustration', ids, options: { action: 'reset' } }] : []
        // Preserve painted positions outside the current view of a newly resized plate.
        if (!source && options.wells) {
          ops.push(
            { op: 'illustration', as: 'plate', options: { preset: key, layerName: name } },
            { op: 'illustration', ids: ['@plate'], options: { ...options, action: 'change' } },
          )
        } else ops.push({ op: 'illustration', ids, options })
        const result = engine.author.edit(origin, ops)
        if (source) result.doc.things.find((o) => o.id === source.id).layerName = name
        await loadDoc(result.doc)
        if (!root.isConnected || !dialog.open) return
        if (origin !== doc) throw Error('The active page changed. Reopen this illustration.')
        dialog.close()
        snapshot()
        doc = result.doc
        sel = result.selection
        mode = 'select'
        toolbar()
        finish()
        if (panel === 'layers' || panel === 'arrange') panelUI()
        if (parts) await acts.parts()
      } catch (e) {
        if (root.isConnected && dialog.open) error(e)
        else toast(e.message)
      } finally {
        working = false
        submit.disabled = false
      }
    }
    root.addEventListener('click', async (event) => {
      const el = event.target.closest('[data-bis]')
      if (!el || working || el.disabled) return
      const [op, k] = el.dataset.bis.split(':')
      fieldEdit = null
      try {
        switch (op) {
          case 'zoomIn':
            zoom = Math.min(3, zoom + 0.5)
            break
          case 'zoomOut':
            zoom = Math.max(1, zoom - 0.5)
            break
          case 'fit':
            zoom = 1
            break
          case 'handles':
            showHandles = ['groups', 'wells'].includes(view) || !showHandles
            if (showHandles && ['groups', 'wells'].includes(view)) view = 'form'
            break
          case 'undo':
            return restore(past, future)
          case 'redo':
            return restore(future, past)
          case 'tab':
            view = k
            break
          case 'group':
            group = k
            break
          case 'eye':
            record()
            group = k
            groupChange('hidden', !selected()?.hidden)
            break
          case 'noColor':
            record()
            groupChange('color', null)
            break
          case 'restoreGroup':
            record()
            if (settings.groups) delete settings.groups[group]
            break
          case 'select':
            if (k === key) return
            record()
            key = k
            settings = M.normal(key)
            e('name').value = name = M.definition(key).title
            view = 'form'
            group = ''
            zoom = 1
            renderList()
            break
          case 'reset':
            record()
            settings = M.normal(key)
            keep = false
            group = ''
            zoom = 1
            break
          case 'wellInk':
            markInk = k
            break
          case 'wellMode':
            brushMode = k
            break
          case 'wellRange':
            markPositions(
              addresses,
              markInk === 'erase' ? null : markInk === 'custom' ? customInk : markInk,
            )
            break
          case 'wellClear':
            record()
            delete settings.wells
            break
          case 'palette':
            record()
            settings.palette = k
            delete settings.colors
            break
          case 'clearColors':
            record()
            delete settings.colors
            break
          case 'save':
            return await save()
          case 'parts':
            return await apply(true)
          default:
            return
        }
        render()
        if (['zoomIn', 'zoomOut', 'fit'].includes(op)) {
          const pane = e('canvas')
          pane.scrollLeft = (pane.scrollWidth - pane.clientWidth) / 2
          pane.scrollTop = (pane.scrollHeight - pane.clientHeight) / 2
        }
      } catch (e) {
        error(e)
      }
    })
    root.onsubmit = (event) => {
      event.preventDefault()
      apply()
    }
    renderList()
    render()
  }
  function release() {
    const obj = one()
    if (!isSymbol(obj)) return
    try {
      const r = engine.author.edit(doc, [
        { op: 'illustration', ids: [obj.id], options: { action: 'release' } },
      ])
      snapshot()
      doc = r.doc
      sel = r.selection
      toolbar()
      finish()
      panelUI()
    } catch (e) {
      toast(e.message)
    }
  }
  return { open, isSymbol, release }
})()
acts.illustration = () => BioDesignUI.open()
acts.editIllustration = () => BioDesignUI.open(one())
acts.releaseIllustration = BioDesignUI.release
