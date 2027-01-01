// Build a preset, follow any existing curve, or reshape an existing brush.
// Layer coordinates always remain in the native object frame.
const BrushGallery = (() => {
  const M = BioBrush,
    rows = M.catalog()
  const lookup = Object.fromEntries(rows.map((v) => [v.id, v]))
  const cache = new Map()
  const storage = 'cellfolio.brush.recipes.1'
  const formList = Object.entries(M.forms)
  const list = (k) => k.map((v) => [v, M.alphabet[v]])
  const name = (v) => lookup[v.ribbon.preset].label
  const base = (id, from) => M.create(doc, { preset: id }, engine.author.put, from)
  const bounds = (box, pad) =>
    [box.x - pad, box.y - pad, box.width + 2 * pad, box.height + 2 * pad].join(' ')
  function mini(key) {
    if (cache.has(key)) return cache.get(key)
    const r = lookup[key]
    const path = r.path,
      round = ['circle', 'cell', 'cutaway'].includes(path)
    const o = {
      ...M.form(path),
      w: round ? 182 : 306,
      h: 171,
      spacing: 1,
      ribbon: M.preset(key),
      unit: r.unit * 0.56,
    }
    const data = M.compile(o),
      box = M.bounds(data) || { x: 0, y: 0, width: o.w, height: o.h }
    const result =
      '<svg viewBox="' +
      bounds(box, Math.max(box.width, box.height) * 0.038) +
      '" aria-hidden="true">' +
      M.svg(data) +
      '</svg>'
    cache.set(key, result)
    return result
  }
  function loadStyles() {
    try {
      const data = JSON.parse(localStorage.getItem(storage) || '[]')
      return data.slice(0, 40).map(({ name, preset, ribbon, unit, spacing, offset, flipY, follow }) => {
        const o = base(preset)
        o.ribbon = M.validate(ribbon)
        return { name: String(name).slice(0, 80), o: M.format(o, { unit, spacing, offset, flipY, follow }) }
      })
    } catch {
      return []
    }
  }
  function use(o) {
    BrushPattern.reset(brushDefaults)
    Object.assign(brushDefaults, {
      key: 'unit_bilayer',
      unit: o.unit,
      spacing: o.spacing,
      offset: o.offset,
      flipY: !!o.flipY,
      follow: o.follow !== false,
      smooth: o.smooth,
      ribbon: clone(o.ribbon),
      duplex: undefined,
      hue: 0,
      parts: undefined,
    })
    sel = []
    mode = 'strand'
    panel = 'brushes'
    brushForm = o.closed ? 'ring' : 'curve'
    toolbar()
    panelUI()
    paint()
  }
  function open(target = null, source = null, initial = 'fluid') {
    if (target && (target.locked || target.duplex || target.kind !== 'strand'))
      return toast('Select an unlocked repeating brush.')
    const { button: b, options: choices, field: f, both, section, help, toggle, show, unfold } = LabUI
    let o = target
      ? M.revise(clone(target), { action: 'set', ...(!target.ribbon ? { preset: initial } : {}) })
      : base(initial, source)
    let form = source || target ? 'free' : lookup[initial].path
    let guides = true,
      changed = false,
      active = 'shape',
      focus = 0,
      copy = -1,
      kind = 'pore',
      last = null,
      draw = null,
      pending = false,
      styles = loadStyles(),
      page = false
    const history = [],
      future = []
    const ui = show({
      name: 'Brush studio',
      cls: 'bb-studio',
      icon: 'paintbrush',
      toolbar:
        b('undo', 'undo-2', '', 'Undo') +
        b('redo', 'redo-2', '', 'Redo') +
        '<span class="lab-divider"></span>' +
        b('guides', 'spline', 'Handles', '', 'is-on') +
        b('page', 'frame', 'In figure') +
        b('saveStyle', 'bookmark-plus', 'Save brush'),
      left:
        '<div class="lab-side-head"><label class="bb-search">' +
        ico('search') +
        '<input type="search" data-bind="filter" id="bbFilter" aria-label="Find brushes" placeholder="Find brushes"></label><select data-bind="category" id="bbCategory" aria-label="Brush category">' +
        choices([['', 'All brushes'], ...Object.values(M.names), ['mine', 'My brushes']]) +
        '</select></div><div id="bbGallery" class="lab-scroll lab-pad"></div>',
      center:
        '<div class="lab-row scrolling" id="bbTop"></div><div id="bbStage"></div><div class="lab-row" id="bbColors"></div><div id="bbSub"></div>',
      right: '<div id="bbTabs"></div><div class="lab-scroll lab-pad" id="bbPanel"></div>',
      bottom: b('free', 'pencil', 'Draw with brush') + b('expand', 'ungroup', 'Separate…'),
      accept: target ? 'Apply brush' : 'Add brush',
    })
    const { query: q, all } = ui
    const stage = q('#bbStage')
    const stamp = () => ({ o: clone(o), form, active, focus, copy })
    const restore = (v) => {
      o = v.o
      form = v.form
      active = v.active
      focus = v.focus
      copy = v.copy
    }
    const commit = (old) => {
      history.push(old)
      if (history.length > 60) history.shift()
      future.length = 0
      changed = true
    }
    function edit(fn) {
      const old = stamp()
      try {
        fn()
        o.ribbon = M.validate(o.ribbon)
        M.format(o, {})
        commit(old)
      } catch (e) {
        restore(old)
        render()
        ui.check(e)
        return
      }
      render()
    }
    const hist = (redo) => {
      const from = redo ? future : history
      if (!from.length) return
      ;(redo ? history : future).push(stamp())
      restore(from.pop())
      pending = false
      render()
    }
    function gallery() {
      const cat = q('#bbCategory').value
      const filter = q('#bbFilter').value.toLowerCase().trim()
      const filtered = rows.filter((v) => (!cat || cat === v.category) && M.matches(v, filter))
      const categories = [...new Set(filtered.map((v) => v.category))]
      const tiles = categories
        .map(
          (category) =>
            '<h4>' +
            esc(category) +
            '</h4><div class="bb-grid">' +
            filtered
              .filter((v) => v.category === category)
              .map(
                (v) =>
                  '<button type="button" class="' +
                  (o.ribbon.preset === v.id ? 'is-on' : '') +
                  '" data-cmd="pick:' +
                  v.id +
                  '" title="' +
                  esc(v.label) +
                  '">' +
                  mini(v.id) +
                  '<span>' +
                  esc(v.label) +
                  '</span></button>',
              )
              .join('') +
            '</div>',
        )
        .join('')
      const mine = styles
        .map(({ name }, i) =>
          name.toLowerCase().includes(filter)
            ? '<div class="lab-row bb-local">' +
              b('mine:' + i, 'bookmark', name) +
              b('delete:' + i, 'trash-2', '', 'Delete saved brush') +
              '</div>'
            : '',
        )
        .join('')
      q('#bbGallery').innerHTML =
        ((!cat || cat === 'mine') && mine ? '<h4>My brushes</h4>' + mine : '') + tiles ||
        help(
          cat === 'mine'
            ? 'Use Save brush to reuse these settings later.'
            : 'No brushes match your search.',
        )
      icons()
    }
    function keepStyle() {
      localStorage.setItem(
        storage,
        JSON.stringify(
          styles.map(({ name, o: { ribbon, unit, spacing, offset, flipY, follow } }) => ({
            name,
            preset: ribbon.preset,
            ribbon,
            unit,
            spacing,
            offset,
            flipY,
            follow,
          })),
        ),
      )
      gallery()
    }
    function choose(v, id) {
      edit(() => {
        const plain = v || base(id, source)
        if (!target && !source && form !== 'free' && !v) {
          o = plain
          form = lookup[id].path
        } else {
          Object.assign(o, {
            ribbon: clone(plain.ribbon),
            unit: plain.unit,
            spacing: plain.spacing,
            offset: plain.offset,
            flipY: plain.flipY,
            follow: plain.follow,
          })
          o.layerName = v ? v.layerName : lookup[id].label
        }
        active = 'shape'
        focus = 0
        pending = false
      })
    }
    const range = (key, title, value, min, max, step = 0.01) =>
      f(key, title, +value.toFixed(3), 'range', { min, max, step })
    const num = (key, title, value, min, max) => f(key, title, +value.toFixed(5), 'number', { min, max })
    const check = (key, title, value) => f(key, title, value, 'check')
    const select = (key, title, value, options) => f(key, title, value, 'select', { choices: options })
    const color = (key, title, value) => f(key, title, value, 'color')
    const pair = (label, buttons) =>
      '<div class="lab-row bb-title"><h4>' +
      esc(label) +
      '</h4><div class="spacer"></div>' +
      buttons +
      '</div>'
    function top() {
      q('#bbTop').innerHTML =
        '<select data-bind="form" aria-label="Brush path" id="bbForm">' +
        choices([['free', 'Custom path'], ...formList], form) +
        '</select>' +
        '<span class="lab-divider"></span><strong>' +
        esc(name(o)) +
        '</strong><div class="spacer"></div>' +
        b('reverse', 'arrow-left-right', '', 'Reverse the path') +
        b('flip', 'flip-vertical-2', 'Flip side', 'Reverse sides', o.flipY ? 'is-on' : '')
      q('#bbTabs').innerHTML = toggle(
        'view:',
        [
          ['shape', 'Path'],
          ['tracks', 'Layers'],
          ['copies', 'Copies'],
          ['pins', 'Markers'],
        ],
        active,
      )
      q('#bbColors').innerHTML = Object.entries(M.colors)
        .map(
          ([k, l]) =>
            '<button type="button" data-cmd="palette:' +
            k +
            '" aria-label="' +
            esc(k) +
            ' palette" title="' +
            esc(k) +
            '" class="bb-palette ' +
            (k === o.ribbon.palette ? 'selected' : '') +
            '">' +
            [0, 3, 5].map((i) => '<span style="background:' + l[i] + '"></span>').join('') +
            '</button>',
        )
        .join('')
      for (const btn of all('#bbGallery [data-cmd^="pick:"]'))
        btn.classList.toggle('is-on', btn.dataset.cmd === 'pick:' + o.ribbon.preset)
      for (const [k, on] of [
        ['page', page],
        ['guides', guides],
      ])
        q('[data-cmd="' + k + '"]').classList.toggle('is-on', on)
      icons()
    }
    function shapePanel() {
      const u = o.ribbon,
        v = Math.min(1000, Math.max(150, Math.ceil(o.unit / 25) * 25))
      return (
        pair('Brush size', b('reset', 'rotate-ccw', '', 'Restore preset')) +
        range('o.unit', 'Size (px)', o.unit, 1, v, 0.5) +
        range('o.spacing', 'Spacing', o.spacing, 0.4, 4) +
        range('o.offset', 'Angle (°)', o.offset, -180, 180, 1) +
        both(check('o.smooth', 'Smooth', o.smooth), check('o.follow', 'Follow', o.follow)) +
        both(
          check('o.closed', 'Closed', o.closed),
          o.closed ? check('filled', 'Fill inside', u.fill) : '',
        ) +
        (o.closed && u.fill ? color('fill', 'Interior', u.fill) : '') +
        section(
          'Width along path',
          u.profile
            .map(
              ([at, v], i) =>
                '<div class="bb-stop">' +
                num('profile.' + i + '.0', 'Position', at, 0, 1) +
                num('profile.' + i + '.1', 'Scale', v, 0.12, 4) +
                b('unprofile:' + i, 'x', '', 'Remove stop') +
                '</div>',
            )
            .join('') +
            b('addProfile', 'plus', 'Width stop') +
            help(
              'Position runs from 0 to 1. Drag the width handles away from the path to adjust the thickness.',
            ),
          !!u.profile.length,
        ) +
        section(
          'Openings',
          u.gaps
            .map(
              ([a, z], i) =>
                '<div class="bb-stop">' +
                num('gaps.' + i + '.0', 'From', a, 0, 1) +
                num('gaps.' + i + '.1', 'To', z, 0, 1) +
                b('ungaps:' + i, 'x', '', 'Remove opening') +
                '</div>',
            )
            .join('') +
            b('addGap', 'plus', 'Add opening') +
            help('Remove a segment from every layer except layers set to span openings.'),
          !!u.gaps.length,
        ) +
        section(
          'Dimensions',
          both(num('o.w', 'Width', o.w, 1, 50000), num('o.h', 'Height', o.h, 1, 50000)) +
            both(num('o.x', 'X', o.x, -50000, 50000), num('o.y', 'Y', o.y, -50000, 50000)) +
            both(
              num('o.rot', 'Rotation (°)', o.rot || 0, -36000, 36000),
              num('seed', 'Seed', u.seed, 0, 1000000),
            ),
        )
      )
    }
    const setCopy = (values, action = 'editCopy') => M.revise(o, { action, index: focus, copy, values })
    const rowCopies = (data) => data.copies.filter((p) => p.track === focus)
    function copiesPanel(data) {
      const layers = [...new Set(data.copies.map((p) => p.track))]
      const total = o.ribbon.tracks.reduce((n, t) => n + (t.copies?.length || 0), 0)
      let html = pair(
        'Edit one copy',
        b(
          'resetAllCopies',
          'rotate-ccw',
          'Reset all',
          'Clear changes on every layer',
          '',
          total ? '' : 'disabled',
        ),
      )
      if (!layers.length) {
        html += help(
          'Choose a layer with visible repeats. Bands, continuous lines and markers have separate controls.',
        )
        unfold(q('#bbPanel'), html)
        icons()
        return
      }
      if (!layers.includes(focus)) focus = layers[0]
      const rows = rowCopies(data)
      const current = rows.find((p) => p.copy === copy) || rows.find((p) => p.edited) || rows[0]
      copy = current.copy
      const t = o.ribbon.tracks[focus]
      const style = M.copyStyle(t, current.edit)
      const amount = (key, label) => num('single.' + key, label, style[key], ...M.limits[key])
      const swatch = (key, label) => color('single.' + key, label, style[key])
      html +=
        select(
          'singleLayer',
          'Layer',
          String(focus),
          layers.map((i) => [String(i), i + 1 + ' · ' + M.alphabet[o.ribbon.tracks[i].kind]]),
        ) +
        '<div class="bb-copy-row">' +
        b('prevSingle', 'chevron-left', '', 'Previous repeat') +
        select(
          'singleIndex',
          'Copy',
          String(copy),
          rows.map((p) => [
            String(p.copy),
            String(p.copy + 1) + (p.hidden ? ' · hidden' : p.edited ? ' · edited' : ''),
          ]),
        ) +
        b('nextSingle', 'chevron-right', '', 'Next repeat') +
        '</div>' +
        '<div class="lab-row bb-copy-buttons">' +
        b('hideSingle', style.hidden ? 'eye' : 'eye-off', style.hidden ? 'Show' : 'Hide') +
        b(
          'resetSingle',
          'rotate-ccw',
          'Restore',
          'Use the layer settings',
          '',
          current.edited ? '' : 'disabled',
        ) +
        '</div>' +
        select('single.kind', 'Motif', style.kind, list(M.icons)) +
        b('reshape', 'pen-tool', 'Reshape motif', 'Edit this copy’s contours', 'bb-reshape') +
        both(swatch('color', 'Fill'), swatch('edge', 'Edge')) +
        swatch('detail', 'Detail') +
        both(amount('size', 'Scale'), amount('turn', 'Rotation')) +
        both(
          num('single.position', 'Along path (%)', current.at * 100, 0, 100),
          amount('offset', 'Distance'),
        ) +
        amount('width', 'Edge width') +
        check('single.flip', 'Flip motif', style.flip) +
        help(
          total +
            ' customized. Drag a copy in the preview to reposition it. A change in spacing keeps edits near the same point on the path.',
        ) +
        b(
          'resetTrackCopies',
          'rotate-ccw',
          'Restore layer copies',
          'Clear changes on this layer',
          '',
          t.copies?.length ? '' : 'disabled',
        )
      unfold(q('#bbPanel'), html)
      icons()
    }
    function highlight(data, z) {
      const p = data.copies.find((t) => t.track === focus && t.copy === copy)
      if (!p) return ''
      const box = M.bounds({ paths: data.paths.filter((t) => t.instance === p.instance) })
      if (!box) return '<circle class="bb-copy-rect" cx="' + p.x + '" cy="' + p.y + '" r="' + z * 8 + '"/>'
      const pad = z * 4
      return (
        '<rect class="bb-copy-rect" x="' +
        (box.x - pad) +
        '" y="' +
        (box.y - pad) +
        '" width="' +
        (box.width + 2 * pad) +
        '" height="' +
        (box.height + 2 * pad) +
        '" rx="' +
        3 * z +
        '"/>'
      )
    }
    function panels(data) {
      if (active === 'copies') return copiesPanel(data)
      if (active === 'shape') {
        unfold(q('#bbPanel'), shapePanel())
        icons()
        return
      }
      const pin = active === 'pins',
        l = o.ribbon[active]
      focus = Math.max(0, Math.min(focus, l.length - 1))
      const t = l[focus],
        label = pin ? 'Marker' : 'Layer'
      const pick = l
        .map(
          (v, i) =>
            '<div class="lab-row bb-entry ' +
            (focus === i ? 'bb-active' : '') +
            '"><button data-cmd="focus:' +
            i +
            '"><i style="background:' +
            v.color +
            ';border-color:' +
            v.edge +
            '"></i><span>' +
            esc(M.alphabet[v.kind]) +
            '</span></button><span>' +
            (pin ? Math.round(v.at * 100) + '%' : v.flip ? 'Flipped' : '') +
            '</span>' +
            b('show:' + i, v.hidden ? 'eye-off' : 'eye', '', v.hidden ? 'Show' : 'Hide') +
            '</div>',
        )
        .join('')
      let html = pair(label + 's', b('add', 'plus', 'Add')) + '<div class="bb-stack">' + pick + '</div>'
      if (pin)
        html +=
          '<div class="lab-row bb-add"><select data-bind="kind" aria-label="New marker">' +
          choices(list(M.icons), kind) +
          '</select>' +
          b('place', 'crosshair', 'Place', 'Click a point on the path', pending ? 'is-on' : '') +
          '</div>'
      if (!t)
        html += help(
          pin
            ? 'Use Place to put one marker on the curve. Drag the handle to reposition it.'
            : 'Add a repeated motif or a continuous band.',
        )
      else {
        const amount = (key, label) => num('t.' + key, label, t[key], ...M.limits[key])
        const swatch = (key, label) => color('t.' + key, label, t[key])
        const stamp = !M.lines.includes(t.kind)
        html +=
          pair(
            label + ' ' + (focus + 1),
            b('up', 'arrow-up', '', 'Move up', '', focus ? '' : 'disabled') +
              b('down', 'arrow-down', '', 'Move down', '', focus < l.length - 1 ? '' : 'disabled') +
              b('copy', 'copy-plus', '', 'Duplicate') +
              b('remove', 'trash-2', '', 'Remove'),
          ) +
          select('t.kind', 'Motif', t.kind, list(pin ? M.icons : M.repeats)) +
          (stamp
            ? b(
                'reshape',
                'pen-tool',
                'Reshape motif',
                pin ? 'Edit the marker’s contours' : 'Edit all repeats on this layer',
                'bb-reshape',
              )
            : '') +
          (pin ? range('t.at', 'Along path', t.at, 0, 1, 0.001) : '') +
          both(swatch('color', 'Fill'), swatch('edge', 'Edge')) +
          (stamp ? swatch('detail', 'Detail') : '') +
          both(amount('size', 'Scale'), amount('offset', 'Distance')) +
          (pin
            ? both(amount('turn', 'Rotation'), amount('gap', 'Cutout'))
            : both(amount('start', 'From'), amount('end', 'To'))) +
          (!pin && !['band', 'line'].includes(t.kind)
            ? both(amount('step', 'Repeat'), amount('phase', 'Phase'))
            : '') +
          (!pin && t.kind === 'wave' ? amount('amplitude', 'Amplitude') : '') +
          (stamp && !pin ? both(amount('turn', 'Rotation'), amount('jitter', 'Variation')) : '') +
          (stamp || t.kind === 'band' ? amount('width', 'Edge width') : '') +
          (stamp ? check('t.flip', 'Flip motif', t.flip) : '') +
          (!pin ? check('t.ignoreGaps', 'Span openings', t.ignoreGaps) : '') +
          help(
            pin
              ? 'Cutout leaves space around the marker. Turn off Span openings on affected layers.'
              : 'Values follow the overall brush size. Layers at the bottom of the list draw on top.',
          )
      }
      unfold(q('#bbPanel'), html)
      q('.bb-active')?.scrollIntoView({ block: 'nearest' })
      icons()
    }

    const at = (el, e, inv = el.getScreenCTM().inverse()) => {
      const v = new DOMPoint(e.clientX, e.clientY).matrixTransform(inv)
      return [v.x, v.y]
    }
    const point = (v, k, index, cls = '') =>
      '<circle data-bb="' +
      k +
      '" data-index="' +
      index +
      '" class="bb-dot ' +
      cls +
      '" cx="' +
      v[0] +
      '" cy="' +
      v[1] +
      '" r="' +
      (k === 'mid' ? 4.4 : 6) * last.z +
      '"/>'
    const compute = () => M.compile(o, active === 'copies')
    function preview(data = compute()) {
      const g = data.geometry
      if (page) {
        last = { ...last, data }
        stage.innerHTML = svgDoc(draft())
        stage.className = 'bb-page'
      } else {
        stage.className = pending ? 'bb-placing' : ''
        const svg = stage.firstElementChild || document.createElementNS('http://www.w3.org/2000/svg', 'svg')
        if (!svg.parentNode) stage.append(svg)
        const single = active === 'copies'
        svg.innerHTML = '<g>' + M.svg(data, single) + '</g>'
        if (single) {
          const ids = new Set(data.copies.map((p) => p.instance))
          for (const el of svg.querySelectorAll('[data-ink-instance]')) {
            const instance = el.dataset.inkInstance
            if (ids.has(+instance)) el.dataset.copyInstance = instance
          }
        }
        const box = svg.firstElementChild.getBBox()
        const left = Math.min(0, box.x),
          top = Math.min(0, box.y)
        const width = Math.max(o.w, box.x + box.width) - left,
          height = Math.max(o.h, box.y + box.height) - top
        const z =
          draw?.z ||
          Math.max(
            width / Math.max(150, stage.clientWidth - 70),
            height / Math.max(130, stage.clientHeight - 70),
          )
        const view = draw?.view || bounds({ x: left, y: top, width, height }, z * 22)
        last = { g, z, view, data }
        svg.setAttribute('viewBox', view)
        if (single) {
          if (guides) svg.insertAdjacentHTML('beforeend', highlight(data, z))
        } else if (guides || pending) {
          let overlay = '<path d="' + g.trace + '" class="bb-guide"/>'
          if (active === 'pins') {
            for (const [i, t] of o.ribbon.pins.entries()) {
              if (t.hidden) continue
              const h = g.at(t.at)
              overlay += point(h.shift(t.offset), 'pin', i, focus === i ? 'bb-hot' : '')
            }
          } else {
            overlay += g.mids.map((p, i) => point(p, 'mid', i, 'bb-mid')).join('')
            overlay += g.points.map((p, i) => point(p, 'pt', i)).join('')
            if (active === 'shape')
              for (const [i, [at]] of o.ribbon.profile.entries()) {
                const h = g.at(at),
                  p = h.shift(-0.62)
                overlay +=
                  '<path class="bb-arm" d="M' +
                  h.x +
                  ' ' +
                  h.y +
                  'L' +
                  p.join(' ') +
                  '"/>' +
                  point(p, 'width', i, 'bb-hot')
              }
          }
          svg.insertAdjacentHTML('beforeend', overlay)
        }
      }
      q('#bbSub').textContent = page
        ? 'Position in current artboard'
        : pending
          ? 'Click to place ' + M.alphabet[kind].toLowerCase() + ' on the curve'
          : active === 'copies'
            ? 'Click a repeated shape to edit it. Drag to move it.'
            : !guides
              ? 'Handles are hidden'
              : active === 'pins'
                ? 'Drag a dot along the curve to move a marker.'
                : 'Drag a point to reshape. Click a white dot to insert. Option-click to remove.'
      const message = [
        Math.round(g.length) + ' px',
        o.ribbon.tracks.length + ' layers',
        o.ribbon.pins.length + ' markers',
        data.total + ' motifs',
      ]
      ui.message(message.join(' · '))
      ui.acceptEl.disabled = !data.paths.length || g.length < 0.05
      q('[data-cmd=undo]').disabled = !history.length
      q('[data-cmd=redo]').disabled = !future.length
    }
    function render() {
      const data = compute()
      top()
      panels(data)
      preview(data)
    }
    function draft() {
      const d = { ...doc, things: doc.things.map((v) => (target === v ? o : v)) }
      if (!target) d.things.push(o)
      return d
    }
    function finish(expand = false, opts = {}) {
      const d = draft()
      const a = expand ? M.apply(d, [o], { ...opts, action: 'release' }) : [o]
      LabUI.accept(
        d,
        a.map((v) => v.id),
      )
    }
    const setTab = (k) => {
      if (k === 'copies') copy = -1
      if (k !== active && !['tracks', 'copies'].every((v) => [k, active].includes(v))) focus = 0
      active = k
      pending = false
      page = false
      guides = true
      render()
    }
    function insert(k, pin, at = 0.5) {
      const m = M.materials(o.ribbon.palette)
      let item = pin
        ? m.pin(k, at, 3, ['pore', 'gate', 'pump'].includes(k) ? 0.7 : 0)
        : m.row(k, 0, M.lines.includes(k) ? 0.12 : 1, k === 'lipid' ? 0.205 : 1, 0)
      const sec = pin ? 'pins' : 'tracks'
      o.ribbon[sec].push(M.unit(item, pin))
      focus = o.ribbon[sec].length - 1
      active = sec
      pending = false
      page = false
      guides = true
    }
    ui.action = (cmd, btn) => {
      const [key, v] = cmd.split(':'),
        i = +v
      if (key === 'reshape') {
        const address = {
          section: active === 'pins' ? 'pins' : 'tracks',
          index: focus,
          ...(active === 'copies' ? { copy } : {}),
        }
        return BrushContourUI.open(ui, o, address, (next) =>
          edit(() => {
            o = next
          }),
        )
      }
      if (key === 'accept') return finish()
      if (key === 'free') {
        ui.close()
        use(o)
        return
      }
      if (key === 'expand')
        return ui.overlay(
          'Separate into vector objects',
          help(
            'Each layer becomes a group of curves. Keep the brush to edit the path again later. This does not transfer layer effects.',
          ) +
            check('keep', 'Keep original brush', true) +
            check('individual', 'Separate every motif', false),
          'Separate',
          (el) =>
            finish(true, {
              keep: el.querySelector('[data-bind=keep]').checked,
              individual: el.querySelector('[data-bind=individual]').checked,
            }),
          'ungroup',
        )
      if (key === 'undo' || key === 'redo') return hist(key === 'redo')
      if (key === 'guides') {
        guides = !guides
        page = false
        pending = false
        return render()
      }
      if (key === 'page') {
        page = !page
        pending = false
        return render()
      }
      if (key === 'palette') return edit(() => M.repaint(o.ribbon, v))
      if (key === 'pick') return choose(null, v)
      if (key === 'mine') return choose(styles[i].o)
      if (key === 'delete')
        return ui.overlay(
          'Remove this saved brush?',
          help(styles[i].name),
          'Remove',
          () => {
            styles.splice(i, 1)
            keepStyle()
          },
          'trash-2',
        )
      if (key === 'saveStyle')
        return ui.overlay(
          'Save brush on this device',
          f('name', 'Name', o.layerName || name(o), 'text', { maxlength: 80 }) +
            help('Save the material and markers. Apply them to any other path.'),
          'Save',
          (el) => {
            const label = el.querySelector('input').value.trim()
            if (!label) throw Error('Enter a brush name.')
            styles = [{ name: label, o: clone(o) }, ...styles.filter((v) => v.name !== label)].slice(0, 40)
            keepStyle()
            q('#bbFilter').value = ''
            q('#bbCategory').value = 'mine'
            gallery()
          },
        )
      if (key === 'view') return setTab(v)
      if (active === 'copies') {
        if (key === 'nextSingle' || key === 'prevSingle') {
          const rows = rowCopies(last.data)
          const i = rows.findIndex((p) => p.copy === copy)
          if (!rows.length) return
          copy = rows[(i + (key === 'nextSingle' ? 1 : -1) + rows.length) % rows.length].copy
          return render()
        }
        if (key === 'hideSingle') {
          const item = last.data.copies.find((p) => p.track === focus && p.copy === copy)
          if (item) return edit(() => setCopy({ hidden: item.hidden ? null : true }))
        }
        if (key === 'resetSingle') return edit(() => setCopy({}, 'resetCopy'))
        if (key === 'resetTrackCopies') return edit(() => setCopy({}, 'resetCopies'))
        if (key === 'resetAllCopies') return edit(() => M.revise(o, { action: 'resetCopies' }))
      }
      if (key === 'reset')
        return edit(() => {
          o.ribbon = M.preset(o.ribbon.preset)
          o.spacing = 1
          o.unit = base(o.ribbon.preset).unit
          o.offset = 0
          o.flipY = false
        })
      if (key === 'flip') return edit(() => (o.flipY = !o.flipY))
      if (key === 'reverse')
        return edit(() => {
          o.points.reverse()
          if (o.tangents) o.tangents.reverse().forEach((p) => p.reverse())
        })
      if (key === 'focus') {
        focus = i
        pending = false
        return render()
      }
      if (key === 'add' && active === 'pins') return edit(() => insert(kind, true))
      if (key === 'add')
        return ui.overlay(
          'New layer',
          select('slot', 'Choose a motif', 'lipid', list(M.repeats)),
          'Add layer',
          (el) => edit(() => insert(el.querySelector('select').value, false)),
        )
      if (key === 'place') {
        pending = !pending
        page = false
        guides = true
        return render()
      }
      if (key === 'addProfile' || key === 'addGap')
        return edit(() => {
          const u = key === 'addProfile' ? 'profile' : 'gaps'
          const old = o.ribbon[u]
          let x = old.length === 0 ? 0.5 : old.length === 1 ? 0.17 : 0.83
          const used = (a) => old.some((v) => Math.abs(a - v[0]) < 0.0005)
          for (let i = 0; i < 30 && used(x); i++) x = (i + 1) / 31
          old.push(u === 'profile' ? [x, 1] : [Math.max(0, x - 0.06), Math.min(1, x + 0.06)])
        })
      if (key === 'unprofile' || key === 'ungaps') return edit(() => o.ribbon[key.slice(2)].splice(i, 1))
      const l = o.ribbon[active]
      if (key === 'show') return edit(() => (l[i].hidden = !l[i].hidden))
      if (key === 'remove') return edit(() => l.splice(focus, 1))
      if (key === 'copy')
        return edit(() => {
          const v = clone(l[focus])
          if (active === 'pins') v.at = (v.at + 0.1) % 1
          else v.offset += 0.2
          l.splice(++focus, 0, v)
        })
      if (key === 'up' || key === 'down')
        return edit(() => {
          const pos = focus + (key === 'up' ? -1 : 1)
          l.splice(pos, 0, l.splice(focus, 1)[0])
          focus = pos
        })
    }
    ui.field = (key, el, evt) => {
      if (el.closest('#labOverlay')) return
      // Replacing a button on blur can swallow the first click after a search.
      if (key === 'filter') return evt === 'input' ? gallery() : undefined
      if (key === 'category') return evt === 'change' ? gallery() : undefined
      const [part, k, j] = key.split('.')
      const v =
        el.type === 'checkbox'
          ? el.checked
          : ['range', 'number'].includes(el.type)
            ? Number(el.value)
            : el.value
      if (part === 'singleLayer' || part === 'singleIndex') {
        if (evt !== 'change') return
        if (part === 'singleLayer') {
          focus = +v
          copy = -1
        } else copy = +v
        return render()
      }
      if (part === 'kind') {
        kind = v
        return
      }
      const change = () => {
        if (part === 'single') {
          if (el.type === 'number' && (!el.value || !el.checkValidity()))
            throw Error('Enter a value in range.')
          setCopy({ [k]: k === 'position' ? v / 100 : v })
        } else if (part === 'form') {
          form = v
          if (v !== 'free') {
            if (!target && !source) {
              const { w, h, x, y } = M.create(doc, { preset: o.ribbon.preset, form: v }, engine.author.put)
              Object.assign(o, { x, y, w, h })
            }
            delete o.tangents
            Object.assign(o, M.form(v))
          }
          page = false
        } else if (part === 'filled') {
          if (v) o.ribbon.fill = M.colors[o.ribbon.palette][2]
          else delete o.ribbon.fill
        } else if (part === 'fill' || part === 'seed') o.ribbon[part] = v
        else if (part === 'o') {
          if (
            ![
              'unit',
              'spacing',
              'offset',
              'closed',
              'smooth',
              'follow',
              'x',
              'y',
              'w',
              'h',
              'rot',
            ].includes(k)
          )
            return
          if (!Number.isFinite(+v) || +v < +(el.min || -50000) || +v > +(el.max || 50000))
            throw Error('Enter a value in range.')
          o[k] = v
        } else if (part === 't') {
          const t = o.ribbon[active][focus]
          if (k === 'kind') M.changeKind(t, v)
          else t[k] = v
        } else if (part === 'profile' || part === 'gaps') o.ribbon[part][+k][+j] = v
      }
      if (el.type === 'range' || el.type === 'color') {
        if (!el.old) el.old = stamp()
        try {
          change()
          o.ribbon = M.validate(o.ribbon)
          M.format(o, {})
          preview()
          if (evt === 'change') {
            commit(el.old)
            delete el.old
            render()
          }
        } catch (e) {
          restore(el.old)
          delete el.old
          render()
          ui.check(e)
        }
      } else if (evt === 'change') edit(change)
    }
    ui.keys = (e) => {
      if ((e.metaKey || e.ctrlKey) && ['z', 'y'].includes(e.key.toLowerCase())) {
        e.preventDefault()
        hist(e.shiftKey || e.key.toLowerCase() === 'y')
      }
    }
    ui.dirty = () => changed
    const normalOffset = (h, x, y) =>
      ((y - h.y) * Math.cos(h.angle) - (x - h.x) * Math.sin(h.angle)) / (o.flipY ? -h.unit : h.unit)
    stage.addEventListener('pointerdown', (e) => {
      if (page || e.button !== 0 || !last) return
      const svg = stage.firstElementChild,
        inv = svg.getScreenCTM().inverse(),
        [x, y] = at(svg, e, inv)
      if (pending) return edit(() => insert(kind, true, last.g.closest(x, y)))
      if (active === 'copies') {
        const instance = e.target.dataset.copyInstance
        if (!instance) return
        const part = last.data.copies.find((v) => v.instance === +instance)
        if (!part) return
        e.preventDefault()
        focus = part.track
        copy = part.copy
        const t = o.ribbon.tracks[focus],
          style = M.copyStyle(t, part.edit)
        const h = last.g.at(part.at)
        const jitter = normalOffset(h, part.x, part.y) - style.offset
        draw = {
          ...last,
          inv,
          old: stamp(),
          k: 'copy',
          part,
          x,
          y,
          jitter,
          changed: false,
          ranges: last.g.ranges(t),
        }
        stage.setPointerCapture(e.pointerId)
        panels(last.data)
        preview(last.data)
        return
      }
      const { bb, index } = e.target.dataset
      if (!bb) return
      e.preventDefault()
      const i = Number(index)
      if ((e.altKey || e.ctrlKey) && bb === 'pt')
        return edit(() => {
          o.points.splice(i, 1)
          o.tangents?.splice(i, 1)
          form = 'free'
        })
      if (bb === 'mid' && o.points.length >= 64) return ui.message('Keep up to 64 points.', true)
      draw = { ...last, inv, old: stamp(), i, k: bb }
      if (bb === 'pin') focus = i
      if (bb === 'mid') {
        draw.i++
        draw.k = 'pt'
        form = 'free'
        const p = last.g.mids[i]
        if (o.tangents) Object.assign(o, BrushPath.addAnchor(o, i))
        else
          o.points.splice(i + 1, 0, [
            Math.min(1, Math.max(0, p[0] / o.w)),
            Math.min(1, Math.max(0, p[1] / o.h)),
          ])
      }
      stage.setPointerCapture(e.pointerId)
      preview()
    })
    stage.addEventListener('pointermove', (e) => {
      if (!draw) return
      const { k, i, g, inv } = draw
      const [x, y] = at(stage.firstElementChild, e, inv)
      if (k === 'copy') {
        const { part, jitter, ranges } = draw
        const dx = x - draw.x,
          dy = y - draw.y
        if (!draw.changed && Math.hypot(dx, dy) < draw.z * 2) return
        const px = part.x + dx,
          py = part.y + dy
        const nearest = g.closest(px, py)
        const position = ranges
          .map(([lo, hi]) => Math.max(lo, Math.min(hi, nearest)))
          .reduce((a, b) => (Math.abs(a - nearest) < Math.abs(b - nearest) ? a : b))
        const h = g.at(position)
        const offset = Math.min(8, Math.max(-8, normalOffset(h, px, py) - jitter))
        try {
          setCopy({ position, offset })
          draw.changed = true
          preview()
          const fields = { 'single.position': position * 100, 'single.offset': offset }
          for (const [key, value] of Object.entries(fields)) {
            const field = q('[data-bind="' + key + '"]')
            if (field) field.value = +value.toFixed(3)
          }
        } catch (error) {
          restore(draw.old)
          draw = null
          render()
          ui.check(error)
        }
        return
      }
      if (k === 'pt') {
        o.points[i] = [Math.min(1, Math.max(0, x / o.w)), Math.min(1, Math.max(0, y / o.h))]
        form = 'free'
      } else if (k === 'width') {
        const s = o.ribbon.profile[i],
          v = g.at(s[0])
        s[1] = Math.min(4, Math.max(0.12, Math.hypot(x - v.x, y - v.y) / (0.62 * o.unit)))
      } else if (k === 'pin') o.ribbon.pins[i].at = g.closest(x, y)
      preview()
    })
    stage.addEventListener('pointerup', () => {
      if (!draw) return
      if (draw.k !== 'copy' || draw.changed) {
        if (M.spine(o).length > 0.01) commit(draw.old)
        else restore(draw.old)
      }
      draw = null
      render()
    })
    stage.addEventListener('pointercancel', () => {
      if (!draw) return
      restore(draw.old)
      draw = null
      render()
    })
    gallery()
    render()
  }
  return { open, mini, use, name, lookup }
})()
acts.bioBrush = () => BrushGallery.open(activeBrush()?.duplex ? null : activeBrush())
acts.bioPath = () => {
  const shape = current().find(PathStudio.shape)
  if (!shape) return toast('Select a curve or shape first.')
  BrushGallery.open(null, shape)
}
