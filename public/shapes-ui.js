// Small, self-contained gallery. Quick shapes are added in one click and can
// then be adjusted with the same inspector as the rest of the library.
const ShapeGallery = (() => {
  const M = Parametric
  const colors = {
    Geometry: ['#B2CEF4', '#38639A'],
    Radial: ['#BEB3F7', '#554491'],
    Flowchart: ['#96DCCE', '#247369'],
    Arrows: ['#A6BDF1', '#395BAC'],
    Annotations: ['#F6CB99', '#AC592D'],
    Science: ['#97D9DF', '#256F82'],
  }
  const quick = [
    'rounded',
    'polygon',
    'triangle',
    'diamond',
    'arrow',
    'circularArrow',
    'arc',
    'star',
    'callout',
    'brace',
    'organic',
    'receptor',
    'gene',
    'membrane',
    'channel',
  ]
  const recentKey = 'cellfolio.shapes.recent'
  const recent = () => {
    try {
      return JSON.parse(localStorage.getItem(recentKey) || '[]')
        .filter((k) => M.guide().types.includes(k))
        .slice(0, 10)
    } catch {
      return []
    }
  }
  function remember(type) {
    try {
      localStorage.setItem(recentKey, JSON.stringify([...new Set([type, ...recent()])].slice(0, 10)))
    } catch {}
  }
  const defaults = (type) => {
    const d = M.info(type)
    const [color, stroke] = colors[d.category]
    const w = Math.min(doc.w * 0.34, doc.h * 0.26 * d.ratio),
      h = w / d.ratio
    const width = Math.min(3, Math.max(1, Math.min(w, h) * 0.022))
    return { ...M.defaults(type), color, stroke, w, h, width, rot: 0, outline: true, noFill: false }
  }
  const options = (v) => ({
    type: v.type,
    values: v.values,
    w: v.w,
    h: v.h,
    color: v.color,
    stroke: v.outline ? v.stroke : null,
    noFill: v.noFill,
    rot: v.rot,
    width: v.width,
  })
  const cache = new Map()
  function mini(type) {
    if (cache.has(type)) return cache.get(type)
    const { ratio, category } = M.info(type)
    const [color, stroke] = colors[category]
    const a = ratio >= 1 ? 96 : ratio * 96,
      b = a / ratio
    const w = 100,
      h = 100
    const node =
      '<svg viewBox="0 0 100 100" aria-hidden="true"><path fill="' +
      color +
      '" stroke="' +
      stroke +
      '" stroke-width="1.45" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" fill-rule="evenodd" transform="translate(' +
      (w - a) / 2 +
      ' ' +
      (h - b) / 2 +
      ') scale(' +
      a / w +
      ' ' +
      b / h +
      ')" d="' +
      M.geometry({ type }).d +
      '"/></svg>'
    cache.set(type, node)
    return node
  }
  function quickAdd(type) {
    const o = M.insert(doc, options(defaults(type)), engine.author.put)
    remember(type)
    inserted(o)
  }
  function shortcuts() {
    const items = [...new Set([...recent().slice(0, 5), ...quick])].slice(0, 15)
    return (
      btn(
        'shapeLibrary',
        'shapes',
        'Shape library',
        'Browse ' + M.list().length + ' adjustable shapes',
        'primary labPanelButton',
      ) +
      '<div class="shapeQuick">' +
      items.map((k) => btn('shape-' + k, null, mini(k), M.info(k).label)).join('') +
      '</div>' +
      '<p class="sub">Click to add. Double-click the shape on the canvas to adjust it.</p><h3>Basic tools</h3>'+btn('branches','git-fork','Branching arrow')
    )
  }
  function open(target = null, initial = 'polygon') {
    if (target && (!target.parametric || target.locked))
      return toast('Select an unlocked adjustable shape first.')
    const { button: b, options: list, field: f, show, toggle, both, help } = LabUI
    let model = target
      ? {
          ...clone(target.parametric),
          w: target.w,
          h: target.h,
          color: target.color,
          stroke: target.stroke || '#365480',
          rot: target.rot || 0,
          outline: !!target.stroke,
          noFill: !!target.noFill,
          width: Math.max(0.1, Math.min(100, (target.weight ?? 2) * Appearance.strokeFactor(target))),
        }
      : defaults(initial)
    const ui = show({
      name: 'Shape library',
      icon: 'shapes',
      cls: 'shape-studio',
      toolbar:
        b('undo', 'undo-2', '', 'Undo shape change') +
        b('redo', 'redo-2', '', 'Redo shape change') +
        '<span class="lab-divider"></span>' +
        b('reset', 'rotate-ccw', 'Reset shape') +
        b('dice', 'shuffle', 'Variation', 'Change the seeded pattern'),
      left:
        '<div class="lab-side-head"><label class="sh-search">' +
        ico('search') +
        '<input id="shSearch" type="search" placeholder="Find shapes" aria-label="Find shapes"></label><select id="shCategory" aria-label="Shape category">' +
        list([['', 'All shapes'], ...M.categories, ['recent', 'Recent shapes']]) +
        '</select></div><div class="lab-scroll" id="shGallery"></div>',
      center:
        '<div class="lab-row sh-bar"><div id="shScope"></div><div class="spacer"></div><span id="shSize"></span>' +
        b('handles', 'sliders-horizontal', 'Handles', 'Show or hide adjustment points') +
        '</div>' +
        '<div id="shView"><svg xmlns="http://www.w3.org/2000/svg" aria-label="Shape preview"></svg></div>' +
        '<div class="lab-help" id="shHint"></div>',
      right:
        '<div class="lab-side-head"><h3 id="shHeading"></h3></div><div id="shControls" class="lab-scroll"></div>',
      bottom: target
        ? b('convert', 'spline', 'Convert to path', 'Keep this outline without the shape parameters')
        : '',
      accept: target ? 'Update shape' : 'Add shape',
    })
    const { query: q, all } = ui
    const svg = q('#shView svg')
    const get = (k) => q('[data-cmd="' + k + '"]')
    const search = q('#shSearch'),
      category = q('#shCategory'),
      gallery = q('#shGallery')
    let context = 'detail',
      handles = true,
      locked = true,
      drag = null,
      valid = true,
      last = JSON.stringify(model),
      active = '',
      seen = last
    const undo = [],
      redo = []
    const round = (n) => Math.round(n * 100) / 100
    const num = (k, t, v, lo, hi, step = 0.1) => f(k, t, round(v), 'number', { min: lo, max: hi, step })
    const repaint = (snap = false) => {
      const scroll = gallery.scrollTop
      const l = category.value === 'recent' ? recent() : null
      const choices = M.list({ category: l ? '' : category.value, query: search.value }).filter(
        (v) => !l || l.includes(v.type),
      )
      const list = l ? ['Recent shapes'] : M.categories
      gallery.innerHTML =
        list
          .map((name) => {
            const group = choices.filter((v) => l || name === v.category)
            if (!group.length) return ''
            return (
              '<h4>' +
              esc(name) +
              '</h4><div class="sh-grid">' +
              group
                .map(
                  (v) =>
                    '<button type="button" class="' +
                    (model.type === v.type ? 'is-on' : '') +
                    '" data-cmd="pick:' +
                    v.type +
                    '" title="' +
                    esc(v.label) +
                    '">' +
                    mini(v.type) +
                    '<span>' +
                    esc(v.label) +
                    '</span></button>',
                )
                .join('') +
              '</div>'
            )
          })
          .join('') ||
        (l ? help('Shapes you add will appear here.') : help('No matching shapes. Try another category.'))
      gallery.scrollTop = scroll
      if (snap) get('pick:' + model.type)?.scrollIntoView({ block: 'nearest' })
    }
    function inspector(reset = false) {
      const area = q('#shControls'),
        top = area.scrollTop
      const d = M.describe(model.type)
      const inputs = Object.entries(d.settings)
        .map(([k, v]) =>
          f('v.' + k, v.label, model.values[k], 'range', { min: v.min, max: v.max, step: v.step }),
        )
        .join('')
      q('#shHeading').textContent = d.label
      get('dice').hidden = !Object.hasOwn(d.settings, 'seed')
      get('handles').classList.toggle('is-on', handles)
      q('#shScope').innerHTML = toggle(
        'view:',
        [
          ['detail', 'Shape'],
          ['page', 'Figure'],
        ],
        context,
      )
      area.innerHTML =
        inputs +
        '<div class="sh-section"><div class="lab-row"><h4>Dimensions</h4><div class="spacer"></div>' +
        b('lock', locked ? 'link' : 'unlink', locked ? 'Keep ratio' : 'Free size') +
        '</div>' +
        both(num('w', 'Width (px)', model.w, 0.1, 50000), num('h', 'Height (px)', model.h, 0.1, 50000)) +
        num('rot', 'Angle (°)', model.rot, -3600, 3600) +
        '</div><div class="sh-section"><h4>Appearance</h4>' +
        '<div class="sh-palette">' +
        Object.values(colors)
          .map(
            ([fill, ink], i) =>
              '<button type="button" title="Palette ' +
              (i + 1) +
              '" style="--fill:' +
              fill +
              ';--stroke:' +
              ink +
              '" data-cmd="palette:' +
              i +
              '"></button>',
          )
          .join('') +
        '</div>' +
        f('color', 'Fill', model.color, 'color') +
        f('noFill', 'No fill', model.noFill, 'check') +
        f('outline', 'Outline', model.outline, 'check') +
        (model.outline
          ? f('stroke', 'Stroke', model.stroke, 'color') + num('width', 'Width (px)', model.width, 0.1, 100)
          : '') +
        '</div>' +
        (target?.appearance?.paints
          ? help('The appearance stack controls additional paints. Edit them with Appearance.')
          : '')
      area.scrollTop = reset ? 0 : top
      icons()
    }
    function preview() {
      if (!ui.alive()) return
      try {
        const args = options(model)
        const o = target ? M.revise({ ...target }, args) : M.insert(doc, args, engine.author.put)
        const page = context === 'page',
          box = page ? { x: 0, y: 0, w: doc.w, h: doc.h } : geo.bounds(o)
        const pad = page
          ? Math.min(doc.w, doc.h) * 0.04
          : Math.max(4 + model.width, Math.max(box.w, box.h) * 0.13)
        const w = box.w + pad * 2,
          h = box.h + pad * 2
        svg.setAttribute('viewBox', [box.x - pad, box.y - pad, w, h].join(' '))
        const z = Math.max(w / Math.max(1, svg.clientWidth), h / Math.max(1, svg.clientHeight))
        let out = page
          ? '<rect width="' +
            doc.w +
            '" height="' +
            doc.h +
            '" fill="' +
            (doc.paper || '#fff') +
            '"/>' +
            doc.things.map((v) => svgThing(v === target ? o : v, false)).join('')
          : ''
        if (!target || !page) out += svgThing(o, false)
        const points = M.handles(model)
        if (handles && points.length) {
          out +=
            '<g id="shPoints" transform="translate(' +
            o.x +
            ' ' +
            o.y +
            ') rotate(' +
            o.rot +
            ' ' +
            o.w / 2 +
            ' ' +
            o.h / 2 +
            ')">' +
            points
              .map((p, i) => {
                const label = M.info(model.type).fields[p.field][0]
                const x = (p.x * o.w) / 100,
                  y = (p.y * o.h) / 100,
                  c = drag?.index === i ? '#dd7541' : '#6841d1'
                return (
                  '<rect data-handle="' +
                  i +
                  '" x="' +
                  (x - 5.8 * z) +
                  '" y="' +
                  (y - 5.8 * z) +
                  '" width="' +
                  11.6 * z +
                  '" height="' +
                  11.6 * z +
                  '" stroke="#fff" stroke-width="' +
                  2 * z +
                  '" rx="' +
                  2 * z +
                  '" transform="rotate(45 ' +
                  x +
                  ' ' +
                  y +
                  ')" fill="' +
                  c +
                  '"><title>' +
                  esc(label) +
                  '</title></rect>'
                )
              })
              .join('') +
            '</g>'
        }
        svg.innerHTML = out
        q('#shSize').textContent = round(o.w) + ' × ' + round(o.h) + ' px'
        q('#shHint').textContent = drag
          ? M.info(model.type).fields[points[drag.index].field][0] +
            ' · ' +
            model.values[points[drag.index].field]
          : handles && points.length
            ? 'Drag a purple diamond to adjust the shape.'
            : 'Adjust the shape with the controls on the right.'
        ui.message(
          ['gel', 'alignment'].includes(model.type)
            ? 'Schematic illustration with synthetic marks. Do not present as measured data.'
            : 'Double-click a shape on the canvas to edit its parameters.',
        )
        valid = true
        ui.wait(false)
      } catch (e) {
        valid = false
        ui.wait(true)
        ui.check(e)
      }
    }
    function record(key = '') {
      const data = JSON.stringify(model)
      if (data !== last) {
        if (!key || key !== active) undo.push(last)
        if (undo.length > 90) undo.shift()
        redo.length = 0
        last = data
      }
      active = key
      get('undo').disabled = !undo.length
      get('redo').disabled = !redo.length
    }
    function redraw(snap = false) {
      record()
      repaint(snap)
      inspector(snap)
      preview()
    }
    function history(forward) {
      const a = forward ? redo : undo,
        b = forward ? undo : redo
      if (!a.length) return
      b.push(last)
      last = a.pop()
      model = JSON.parse(last)
      redraw(true)
    }
    function apply(convert = false) {
      if (!valid || drag) return
      const a = options(model)
      if (target) {
        const result = M.revise({ ...target }, a)
        if (convert) delete result.parametric
        const safe = engine
          .validate({ ...doc, things: doc.things.map((o) => (o === target ? result : o)) })
          .things.find((o) => o.id === target.id)
        ui.close()
        change(() => {
          doc.things[doc.things.indexOf(target)] = safe
        })
      } else {
        const layer = M.insert(doc, a, engine.author.put)
        ui.close()
        inserted(layer)
      }
      remember(model.type)
    }
    ui.action = (command) => {
      const [k, v] = command.split(':')
      if (k === 'accept' || k === 'convert') return apply(k === 'convert')
      if (k === 'undo' || k === 'redo') return history(k === 'redo')
      if (k === 'view') {
        context = v
        inspector()
        preview()
        return
      }
      if (k === 'handles') {
        handles = !handles
        inspector()
        preview()
        return
      }
      if (k === 'lock') {
        locked = !locked
        inspector()
        return
      }
      if (k === 'pick') {
        if (v === model.type) return
        const shape = defaults(v)
        const geometry = { type: v, values: shape.values }
        if (target) model = { ...model, ...geometry }
        else model = { ...model, ...geometry, w: shape.w, h: shape.h }
        return redraw(true)
      }
      if (k === 'palette') {
        ;[model.color, model.stroke] = Object.values(colors)[Number(v)]
        model.outline = true
        model.noFill = false
      } else if (k === 'dice') model.values.seed = 1 + Math.floor(Math.random() * 1000)
      else if (k === 'reset') model.values = M.defaults(model.type).values
      redraw()
    }
    ui.field = (key, field, eventName) => {
      if (field.type === 'checkbox' && eventName === 'input') return
      const numeric = field.type === 'range' || field.type === 'number'
      if (
        numeric &&
        (!Number.isFinite(field.valueAsNumber) ||
          field.validity.rangeOverflow ||
          field.validity.rangeUnderflow)
      ) {
        if (eventName === 'change') inspector()
        return
      }
      const value = field.type === 'checkbox' ? field.checked : numeric ? field.valueAsNumber : field.value
      if (key.startsWith('v.')) model.values[key.slice(2)] = value
      else {
        if (locked && (key === 'w' || key === 'h')) {
          const other = key === 'w' ? 'h' : 'w'
          model[other] = Math.max(0.1, Math.min(50000, (model[other] * value) / model[key]))
          q('[data-bind="' + other + '"]').value = round(model[other])
        }
        model[key] = value
      }
      record(key)
      preview()
      if (eventName === 'change') active = ''
      if (key === 'outline') inspector()
    }
    ui.keys = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        search.focus()
        search.select()
      } else if (
        (e.metaKey || e.ctrlKey) &&
        ['z', 'y'].includes(e.key.toLowerCase()) &&
        e.target !== search
      ) {
        e.preventDefault()
        history(e.shiftKey || e.key.toLowerCase() === 'y')
      } else if (e.key === 'Enter' && e.target === search) gallery.querySelector('button')?.click()
    }
    svg.onpointerdown = (e) => {
      if (e.button !== 0 || e.target.dataset.handle == null) return
      e.preventDefault()
      drag = { index: Number(e.target.dataset.handle), inv: q('#shPoints').getScreenCTM().inverse() }
      svg.setPointerCapture(e.pointerId)
      preview()
    }
    svg.onpointermove = (e) => {
      if (!drag) return
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(drag.inv)
      const next = M.drag(model, drag.index, (p.x / model.w) * 100, (p.y / model.h) * 100)
      model.values = next.values
      for (const field of all('input[data-bind^="v."]')) {
        field.value = model.values[field.dataset.bind.slice(2)]
        field.nextElementSibling.value = field.value
      }
      preview()
    }
    svg.onpointerup = svg.onpointercancel = () => {
      if (drag) {
        drag = null
        record()
        preview()
      }
    }
    search.oninput = category.onchange = () => {
      gallery.scrollTop = 0
      repaint()
    }
    ui.dirty = () => JSON.stringify(model) !== seen
    const observer = new ResizeObserver(preview)
    observer.observe(svg)
    ui.events.signal.addEventListener('abort', () => observer.disconnect())
    redraw(true)
  }
  return { shortcuts, open, quickAdd }
})()
const shapeShortcuts = () => ShapeGallery.shortcuts()
acts.shapeLibrary = () => ShapeGallery.open()
acts.editShape = () => ShapeGallery.open(one())
for (const { type } of Parametric.list()) acts['shape-' + type] = () => ShapeGallery.quickAdd(type)
