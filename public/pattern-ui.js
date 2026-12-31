// A motif is embedded once in its brush, independent of the source layers.
const PatternUI = (() => {
  const M = BrushPattern
  const isPattern = (o) => o?.kind === 'strand' && !o.ribbon && !o.duplex
  const index = { get: (key) => byId[key], has: (key) => Object.hasOwn(byId, key) }
  const title = (o) =>
    o.motif?.name ||
    o.layerName ||
    o.iconName ||
    (o.key ? nameOf(byId[o.key]) : o.text?.slice(0, 42) || o.kind)
  function style(v) {
    const k = [
      'key',
      'motif',
      'parts',
      'partSets',
      'inkMap',
      'unit',
      'spacing',
      'offset',
      'follow',
      'smooth',
      'flipY',
      'hue',
      'duplex',
      'ribbon',
      'repeats',
    ]
    for (const name of k) brushDefaults[name] = v[name] == null ? undefined : clone(v[name])
    brushDefaults.flipY = !!v.flipY
    brushDefaults.hue = v.hue || 0
    brushDefaults.smooth = v.smooth !== false
    brushDefaults.follow = v.follow !== false
    delete brushDefaults.placements
  }
  function draw(v) {
    style(v)
    panel = 'brushes'
    brushForm = v.closed ? 'ring' : 'curve'
    tool('strand')
    panelUI()
    paint()
  }
  function command(action) {
    const ok = BrushPathUI.commit({ action }, 'patternBrush')
    if (ok && action === 'release') toast('Separated into editable layers. Undo restores the brush.')
  }
  function panelBlock(o, button) {
    if (o.duplex || o.ribbon) return ''
    if (!activeBrush() && M.canRepeat(current()))
      return button('repeat', 'Use selection as brush', 'paintbrush')
    const label = o.motif ? o.motif.name : 'Pattern studio'
    return `<div class="pt-summary">
    <button data-brush-action="patternStudio" title="Edit placement and variation">
    <span>${ico('sliders-horizontal')}<strong>${esc(label)}</strong></span>${ico('chevron-right')}</button>
    ${o.placements ? '<small>' + o.placements.length + ' fixed repeats · adjust spacing to redistribute</small>' : ''}
    ${o.motif ? '<small>' + o.motif.things.length + ' embedded layer' + (o.motif.things.length > 1 ? 's' : '') + ' · ' + esc(o.repeats?.order === 'cycle' ? 'In sequence' : o.repeats?.order === 'random' ? 'Mixed' : 'Together') + '</small>' : ''}</div>`
  }
  function editFromSelection() {
    const sources = current()
    if (!M.canRepeat(sources)) return toast('Select visible shapes, drawings, images, icons or text.')
    open(null, sources)
  }
  function open(target = null, sources = null) {
    try {
      start(target, sources)
    } catch (err) {
      toast(err.message)
    }
  }
  function start(target, sources) {
    if (target && (!isPattern(target) || target.locked)) throw Error('Choose an unlocked pattern brush.')
    const { show, button: b, field: f, both, section, help, unfold, toggle } = LabUI
    const init = () => {
      if (target) return clone(target)
      if (sources)
        return M.create(
          doc,
          {
            name: sources.length === 1 ? title(sources[0]).slice(0, 80) : 'Custom motif',
            unit: 62,
            spacing: 1.28,
          },
          index,
          engine.author.put,
          sources,
        )
      const source = brushDefaults.ribbon || brushDefaults.duplex ? { key: 'flat_ery' } : brushDefaults
      const o = engine.author.put(doc, 'strand', {}, 630, 255, {
        ...BioBrush.form('bend'),
        unit: 48,
        spacing: 1.15,
        follow: true,
        offset: 0,
        ...clone(source),
      })
      return o
    }
    let o = init(),
      view = 'pattern',
      tab = 'repeat',
      focus = 0,
      form = target ? 'current' : 'bend',
      drag = null,
      ghost = null
    const history = [],
      future = []
    const original = o
    const ui = show({
      name: 'Pattern studio',
      cls: 'pt-studio',
      icon: 'paintbrush',
      toolbar:
        b('undo', 'undo-2', '', 'Undo') +
        b('redo', 'redo-2', '', 'Redo') +
        '<span class="lab-divider"></span>' +
        b('shuffle', 'shuffle', 'Shuffle', 'Change the variation seed') +
        b('pin', 'pin', 'Fix positions') +
        b('reset', 'rotate-ccw', 'Reset'),
      left: '<div class="lab-scroll lab-pad" id="ptSources"></div>',
      center:
        '<div class="lab-row scrolling" id="ptTop"></div><div id="ptPreview"></div><div id="ptFoot"></div>',
      right: '<div id="ptTabs"></div><div class="lab-scroll lab-pad" id="ptSettings"></div>',
      bottom:
        b('draw', 'pencil', 'Draw with brush') +
        b('save', 'bookmark-plus', 'Save artwork') +
        b('release', 'ungroup', 'Separate…'),
      accept: target ? 'Apply pattern' : 'Add pattern',
    })
    const q = ui.query,
      stage = q('#ptPreview')
    const plan = () => M.plan(o, byId[o.key])
    const preset = () => o.repeats || M.defaults
    const checkpoint = () => ({ o, form, focus })
    const restore = (state) => {
      o = state.o
      form = state.form
      focus = state.focus
    }
    function push(state) {
      history.push(state)
      if (history.length > 60) history.shift()
      future.length = 0
    }
    function step(redo) {
      const left = redo ? future : history,
        right = redo ? history : future
      if (!left.length) return
      right.push(checkpoint())
      restore(left.pop())
      render()
    }
    function revise(options, save = true, refresh = true, items) {
      const before = checkpoint(),
        next = { ...o }
      M.apply({ things: [next] }, [next], options, index, items)
      if (save) push(before)
      o = next
      if (options.form) form = options.form
      if (refresh) render()
      else preview()
    }
    function draft() {
      const d = { ...doc, things: doc.things.map((v) => (v === target ? o : v)) }
      if (!target) d.things.push(o)
      return d
    }
    function apply(mode, opts = {}) {
      const d = draft()
      const result =
        mode === 'release' || mode === 'extract' ? M.apply(d, [o], { action: mode, ...opts }, index) : [o]
      LabUI.accept(
        d,
        result.map((v) => v.id),
      )
      if (mode === 'save' && !ui.alive()) acts.saveArtwork()
    }
    const artists = doc.things
      .filter((v) => M.supported(v) && v !== target)
      .map((v, i) => [v.id, i + 1 + ' · ' + title(v).slice(0, 50)])
    const paths = doc.things
      .filter((v) => !v.hidden && PathStudio.shape(v) && v !== target)
      .map((v, i) => [v.id, i + 1 + ' · ' + title(v).slice(0, 50)])
    function sourceList() {
      const m = o.motif
      const list = m?.things || [
        {
          ...o,
          kind: 'icon',
          x: 0,
          y: 0,
          w: byId[o.key].w || 54,
          h: byId[o.key].h || 54,
          rot: 0,
          opacity: 1,
        },
      ]
      const html = list
        .map((v, i) => {
          const box = geo.bounds(v),
            pad = Math.max(2, Math.max(box.w, box.h) * 0.12)
          const mini = `<svg viewBox="${box.x - pad} ${box.y - pad} ${box.w + pad * 2} ${box.h + pad * 2}">${svgThing(v, false)}</svg>`
          return `<div class="pt-source">${mini}<span>${esc(title(v))}</span>${list.length < 2 ? '' : b('up.' + i, 'chevron-up', '', 'Move ' + title(v) + ' earlier', '', i === 0 ? 'disabled' : '') + b('removeSource.' + i, 'x', '', 'Remove ' + title(v))}</div>`
        })
        .join('')
      const add = artists.length
        ? f('artist', 'Artwork on this page', '', 'select', {
            choices: [['', 'Choose a layer…'], ...artists],
          }) +
          both(
            b('replace', 'replace', 'Replace'),
            b('append', 'plus', 'Add layer', '', '', m ? '' : 'disabled'),
          )
        : ''
      const guide = f('form', 'Path', form, 'select', {
        choices: [
          ...(target || form === 'current' ? [['current', 'Original path']] : []),
          ...(form === 'guide' ? [['guide', 'Curve on page']] : []),
          ...Object.entries(BioBrush.forms),
        ],
      })
      const link = paths.length
        ? f('guide', 'Fit to a curve', '', 'select', { choices: [['', 'Pick a path…'], ...paths] })
        : ''
      unfold(
        q('#ptSources'),
        '<h4>Artwork</h4>' +
          f('name', 'Brush name', o.layerName || title(o), 'text', { maxlength: 100 }) +
          '<div class="pt-sources">' +
          html +
          '</div>' +
          (m && list.length > 1
            ? f('order', 'Use layers', preset().order, 'select', {
                choices: [
                  ['together', 'As one motif'],
                  ['cycle', 'In sequence'],
                  ['random', 'Mix randomly'],
                ],
              })
            : '') +
          (m
            ? b(
                'extract',
                'copy',
                'Place source layers',
                'Place an editable copy of the motif in the figure',
              )
            : '') +
          (add ? section('Change artwork', add, false) : '') +
          '<h4>Brush path</h4>' +
          guide +
          link +
          both(
            f('smooth', 'Smooth', o.smooth !== false, 'check'),
            f('follow', 'Follow', o.follow !== false, 'check'),
          ) +
          f('flipY', 'Flip to other side', !!o.flipY, 'check') +
          help('Shape the brush with its anchors after placing. You can draw with the same pattern again.'),
      )
    }
    function settings() {
      const p = plan()
      focus = Math.min(focus, p.stamps.length - 1)
      q('#ptTop').innerHTML =
        toggle(
          'view.',
          [
            ['pattern', 'Pattern', 'spline'],
            ['figure', 'In figure', 'frame'],
          ],
          view,
        ) + '<div class="spacer"></div><span id="ptCount"></span>'
      q('#ptTabs').innerHTML = toggle(
        'tab.',
        [
          ['repeat', 'Repeat'],
          ['vary', 'Variation'],
          ['one', 'Individual'],
        ],
        tab,
      )
      const area = q('#ptSettings'),
        r = preset(),
        m = p.placements[focus]
      const range = (k, label, v, min, max, step = 1, unit = '') =>
        f(k, label, v, 'range', { min, max, step, unit })
      const num = (k, label, v, min, max, step) => f(k, label, v, 'number', { min, max, step })
      const common = o.placements
        ? '<div class="pt-warn">Positions are fixed. Distribution or variation changes will space repeats again.</div>'
        : ''
      let html = ''
      if (tab === 'repeat') {
        html =
          '<h4>Motif</h4>' +
          range('unit', 'Size', o.unit, 4, Math.max(180, o.unit), 1, 'px') +
          range('offset', 'Angle', o.offset, -180, 180, 1, '°') +
          '<h4>Spacing</h4>' +
          common +
          f('automatic', 'Fit to path length', !r.count, 'check') +
          (r.count
            ? num('count', 'Number of repeats', r.count, 1, 240, 1)
            : range('spacing', 'Distance', o.spacing, 0.4, 4, 0.02, '×')) +
          range('phase', 'Phase', r.phase, -1, 1, 0.01) +
          range('shift', 'Side offset', r.shift, -2, 2, 0.02, '×') +
          f('inside', 'Inset end repeats', r.inside, 'check') +
          f('alternate', 'Flip every other repeat', r.alternate, 'check')
      } else if (tab === 'vary') {
        html =
          common +
          '<h4>Size along the path</h4>' +
          '<div class="pt-profiles">' +
          [
            ['even', 'Even'],
            ['swell', 'Swell'],
            ['grow', 'Grow'],
            ['fade', 'Taper'],
          ]
            .map(([key, label]) => b('profile.' + key, null, label))
            .join('') +
          '</div>' +
          range('start', 'Start', r.start, 0.1, 3, 0.02, '×') +
          range('mid', 'Middle', r.mid, 0.1, 3, 0.02, '×') +
          range('end', 'End', r.end, 0.1, 3, 0.02, '×') +
          '<h4>Variation</h4>' +
          range('scatter', 'Scatter', r.scatter, 0, 2.5, 0.01, '×') +
          range('jitter', 'Size variation', r.jitter, 0, 0.9, 0.01) +
          range('turn', 'Angle variation', r.turn, 0, 180, 1, '°') +
          num('seed', 'Seed', r.seed, 0, 1000000, 1) +
          help('The same seed keeps the layout consistent across saves and exports.')
      } else {
        html =
          '<div class="lab-row pt-step">' +
          b('previous', 'chevron-left', '', 'Previous repeat') +
          f('index', 'Repeat', focus + 1, 'number', { min: 1, max: p.stamps.length, step: 1 }) +
          '<span>of ' +
          p.stamps.length +
          '</span>' +
          b('next', 'chevron-right', '', 'Next repeat') +
          '</div>' +
          (p.choices.length > 1
            ? f('mark.variant', 'Artwork', m.variant, 'select', {
                choices: o.motif.things.map((v, i) => [i, title(v)]),
              })
            : '') +
          range('mark.at', 'Position', Math.round(m.at * 1000) / 10, 0, 100, 0.1, '%') +
          range('mark.side', 'Side offset', Math.round(m.side * 100) / 100, -5, 5, 0.01, '×') +
          range('mark.scale', 'Size', Math.round(m.scale * 100) / 100, 0.01, 6, 0.01, '×') +
          range('mark.turn', 'Angle', Math.round(m.turn), -360, 360, 1, '°') +
          f('mark.flip', 'Flip this repeat', m.flip, 'check') +
          both(
            b('add', 'copy-plus', 'Duplicate'),
            b('remove', 'trash-2', 'Remove', '', '', p.stamps.length === 1 ? 'disabled' : ''),
          ) +
          help(
            'Click a repeat to edit it. Drag along the path to move it. Shift-drag to move away from the path.',
          )
      }
      unfold(area, html)
    }

    function preview() {
      const p = plan()
      focus = Math.min(focus, p.stamps.length - 1)
      const page = view === 'figure'
      const pad = Math.max(18, Math.min(96, o.unit * 0.7))
      let l = Infinity,
        r = -Infinity,
        t = Infinity,
        b = -Infinity
      for (const v of [...p.stamps, ...p.samples]) {
        const z = v.w != null ? Math.hypot(v.w, v.h) / 2 : 0
        l = Math.min(l, v.x - z)
        r = Math.max(r, v.x + z)
        t = Math.min(t, v.y - z)
        b = Math.max(b, v.y + z)
      }
      const box = [l - pad, t - pad, Math.max(1, r - l + 2 * pad), Math.max(1, b - t + 2 * pad)]
      const camera = page ? [0, 0, doc.w, doc.h] : drag?.box || box
      const px = Math.max(
        camera[2] / Math.max(stage.clientWidth - 48, 100),
        camera[3] / Math.max(stage.clientHeight - 48, 100),
      )
      const marks = p.stamps
        .map((v, i) => {
          const w = Math.max(px * 20, v.w),
            h = Math.max(px * 20, v.h)
          return `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="${3 * px}" transform="translate(${v.x} ${v.y}) rotate(${v.angle})" class="${tab === 'one' && i === focus ? 'active' : ''}" data-pt-index="${i}"><title>Repeat ${i + 1}</title></rect>`
        })
        .join('')
      const handle =
        tab === 'one'
          ? `<path d="${p.trace}" stroke="#6b4ad7" opacity=".6" stroke-dasharray="${5 * px} ${5 * px}" fill="none" stroke-width="${1.4 * px}"/>`
          : ''
      const body = page ? svgDoc(draft()) : drawStrand(o, false) + handle + marks
      stage.classList.toggle('pt-page', page)
      stage.innerHTML = page
        ? body
        : `<svg viewBox="${camera.join(' ')}" aria-label="Pattern preview">${body}</svg>`
      q('#ptCount').textContent = p.stamps.length + ' repeat' + (p.stamps.length === 1 ? '' : 's')
      q('#ptFoot').textContent = page
        ? 'Check the pattern in the figure before applying.'
        : 'Click a repeat to edit it. Drag to move it along the path.'
      const pin = q('[data-cmd=pin]')
      pin.classList.toggle('is-on', !!o.placements)
      pin.querySelector('span').textContent = pin.title = o.placements ? 'Redistribute' : 'Fix positions'
      pin.setAttribute('aria-label', pin.title)
      q('[data-cmd=undo]').disabled = !history.length
      q('[data-cmd=redo]').disabled = !future.length
      ui.message(
        [
          o.motif ? o.motif.name : title(o),
          Math.round(p.length) + ' px',
          o.placements ? 'Fixed positions' : preset().count ? 'Fixed count' : 'Fit to length',
        ].join(' · '),
      )
    }
    function render() {
      sourceList()
      settings()
      preview()
      lucide.createIcons({ root: ui.root })
    }
    function choose(t) {
      tab = t
      if (t === 'one') view = 'pattern'
      focus = Math.min(focus, plan().stamps.length - 1)
      render()
    }
    function sourceSet(list) {
      const value = { order: list.length === 1 ? 'together' : preset().order }
      revise({ action: 'set', values: value, name: o.layerName || title(o) }, true, true, list)
    }
    function select(i) {
      const n = plan().stamps.length
      focus = (i + n) % n
      choose('one')
    }
    ui.dirty = () => history.length > 0
    ui.keys = (e) => {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === 'z' &&
        !['INPUT', 'TEXTAREA'].includes(e.target.tagName)
      ) {
        e.preventDefault()
        step(e.shiftKey)
      }
    }
    ui.action = (cmd) => {
      const [k, v] = cmd.split('.')
      if (k === 'accept' || k === 'save' || k === 'extract') return apply(k)
      if (k === 'draw') {
        const use = engine.validate({ name: 'Brush', w: 900, h: 600, things: [o] }).things[0]
        ui.close()
        draw(use)
        return
      }
      if (k === 'release')
        return ui.overlay(
          'Separate repeats',
          help('Each repeat becomes editable artwork. This can add many layers to the page.') +
            f('keep', 'Keep the brush as well', false, 'check') +
            f('grouped', 'Group each motif', true, 'check'),
          'Separate',
          (el) =>
            apply('release', {
              keep: el.querySelector('[data-bind=keep]').checked,
              grouped: el.querySelector('[data-bind=grouped]').checked,
            }),
          'ungroup',
        )
      if (k === 'view') {
        view = v
        render()
        return
      }
      if (k === 'tab') return choose(v)
      if (k === 'undo' || k === 'redo') return step(k === 'redo')
      if (k === 'reset') {
        push(checkpoint())
        o = original
        focus = 0
        form = target ? 'current' : 'bend'
        render()
        return
      }
      if (k === 'pin') return revise({ action: o.placements ? 'unpin' : 'pin' })
      if (k === 'shuffle') {
        const values = { seed: (preset().seed + 73) % 1000000 }
        if (preset().order !== 'random' && !preset().scatter && !preset().turn && !preset().jitter)
          Object.assign(values, { turn: 20, jitter: 0.16, scatter: 0.15 })
        return revise({ action: 'set', values })
      }
      if (k === 'profile') {
        const [start, mid, end] = {
          even: [1, 1, 1],
          swell: [0.45, 1.35, 0.45],
          grow: [0.35, 0.9, 1.45],
          fade: [1.35, 0.86, 0.27],
        }[v]
        return revise({ action: 'set', values: { start, mid, end } })
      }
      if (k === 'previous' || k === 'next') return select(focus + (k === 'previous' ? -1 : 1))
      if (k === 'remove') return revise({ action: 'remove', index: focus })
      if (k === 'add') {
        const p = plan(),
          m = p.placements[focus]
        revise({ action: 'add', mark: { ...m, at: (m.at + 0.54 / p.stamps.length) % 1 } })
        return select(-1)
      }
      if (k === 'replace' || k === 'append') {
        const item = doc.things.find((o) => o.id === q('[data-bind=artist]').value)
        if (!item) throw Error('Choose artwork on this page first.')
        if (k === 'replace') return sourceSet([item])
        const id = crypto.randomUUID()
        const box = geo.bounds(item)
        const row = {
          ...item,
          id,
          x: item.x - box.x + (o.motif.w - box.w) / 2,
          y: item.y - box.y + (o.motif.h - box.h) / 2,
        }
        const separate = preset().order === 'together' && o.motif.things.length === 1
        const list = [...o.motif.things, row]
        if (separate)
          return revise(
            { action: 'set', values: { order: 'cycle' }, name: o.layerName || title(o) },
            true,
            true,
            list,
          )
        return sourceSet(list)
      }
      if (k === 'up' || k === 'removeSource') {
        const rows = o.motif.things.slice()
        const [item] = rows.splice(+v, 1)
        if (k === 'up') rows.splice(+v - 1, 0, item)
        return sourceSet(rows)
      }
    }
    ui.field = (key, el, evt) => {
      if (el.closest('#labOverlay') || key === 'artist') return
      const sliding = el.type === 'range'
      if (evt === 'input' && !sliding) return
      if (!el.checkValidity() || (el.type === 'number' && !Number.isFinite(el.valueAsNumber))) {
        el.reportValidity()
        return
      }
      const value =
        el.type === 'checkbox'
          ? el.checked
          : ['range', 'number'].includes(el.type)
            ? el.valueAsNumber
            : el.value
      if (key === 'index') return select(value - 1)
      if (key === 'form' && value === 'current') {
        push(checkpoint())
        const next = { ...o }
        for (const field of ['x', 'y', 'w', 'h', 'rot', 'points', 'smooth', 'closed', 'tangents'])
          next[field] = original[field]
        o = next
        form = value
        render()
        return
      }
      if (key === 'guide') {
        if (!value) return
        const curve = doc.things.find((v) => v.id === value)
        const fit = BioBrush.guidePath(curve, { unit: o.unit })
        push(checkpoint())
        o = { ...o, ...fit, tangents: undefined }
        form = 'guide'
        render()
        return
      }
      let a = { action: 'set' }
      if (key === 'automatic') a.values = { count: value ? 0 : Math.min(240, plan().stamps.length) }
      else if (key.startsWith('mark.')) {
        const prop = key.slice(5)
        a = {
          action: 'adjust',
          index: focus,
          mark: { [prop]: prop === 'at' ? value / 100 : prop === 'variant' ? +value : value },
        }
      } else if (Object.hasOwn(M.defaults, key)) a.values = { [key]: value }
      else a[key] = value
      if (sliding) {
        if (!ghost) ghost = checkpoint()
        revise(a, false, false)
        if (evt === 'change') {
          push(ghost)
          ghost = null
          render()
        }
      } else revise(a)
    }
    stage.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || view === 'figure' || drag) return
      const hit = e.target.closest('[data-pt-index]')
      if (!hit) return
      e.preventDefault()
      const svg = stage.firstElementChild,
        box = svg.viewBox.baseVal
      focus = +hit.dataset.ptIndex
      drag = {
        box: [box.x, box.y, box.width, box.height],
        inv: svg.getScreenCTM().inverse(),
        before: checkpoint(),
        x: e.clientX,
        y: e.clientY,
        id: e.pointerId,
      }
      stage.setPointerCapture(e.pointerId)
      choose('one')
    })
    stage.addEventListener('pointermove', (e) => {
      if (!drag || drag.id !== e.pointerId) return
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 3) return
      drag.moved = true
      const { x, y } = new DOMPoint(e.clientX, e.clientY).matrixTransform(drag.inv)
      const pos = BrushPath.closest(o, x, y)
      const mark = { at: pos.at }
      if (e.shiftKey) {
        const samples = BioBrush.spine(o),
          i = Math.max(
            1,
            samples.samples.findIndex((p) => p.d >= pos.at * samples.length),
          )
        const a = samples.samples[i - 1],
          b = samples.samples[i]
        const cross = (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x)
        mark.side = Math.max(
          -5,
          Math.min(5, (Math.sign(cross) * (o.flipY ? -1 : 1) * pos.distance) / o.unit),
        )
      }
      revise({ action: 'adjust', index: focus, mark }, false, false)
    })
    for (const name of ['pointerup', 'pointercancel'])
      stage.addEventListener(name, (e) => {
        if (!drag || drag.id !== e.pointerId) return
        if (e.type === 'pointercancel') restore(drag.before)
        else if (drag.moved) push(drag.before)
        drag = null
        render()
      })
    render()
  }
  return { open, style, editFromSelection, isPattern, command, panelBlock }
})()
acts.repeatIcon = () => PatternUI.editFromSelection()
acts.patternStudio = () => PatternUI.open(activeBrush())
