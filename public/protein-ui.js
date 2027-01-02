// Local style editor shared by file import, accession lookup, the desktop
// bridges and drawings already placed on the current artboard.
const ProteinUI = (() => {
  const P = ProteinArt
  const button = (k, label, active = false, art = '') =>
    '<button type="button" data-pr="' +
    k +
    '" class="' +
    (active ? 'is-pr' : '') +
    '" aria-pressed="' +
    active +
    '">' +
    art +
    esc(label) +
    '</button>'
  const options = (list, v) =>
    Object.entries(list)
      .map(
        ([k, label]) =>
          '<option value="' + esc(k) + '"' + (v === k ? ' selected' : '') + '>' + esc(label) + '</option>',
      )
      .join('')
  const toggle = (k, label, on) =>
    '<label class="prToggle"><input type="checkbox" id="pr-' +
    k +
    '"' +
    (on ? ' checked' : '') +
    '>' +
    esc(label) +
    '</label>'
  const select = (k, label, list, v) =>
    '<label>' + label + '<select data-pr-field="' + k + '">' + options(list, v) + '</select></label>'
  const color = (k, label, v) =>
    '<label>' + label + '<input type="color" data-pr-field="' + k + '" value="' + esc(v) + '"></label>'
  const range = (k, label, v, a, b, step = 0.01, unit = '%') =>
    '<label class="prRange"><span>' +
    label +
    '</span><output id="prOut-' +
    k +
    '">' +
    valueText(v, unit) +
    '</output><input type="range" min="' +
    a +
    '" max="' +
    b +
    '" step="' +
    step +
    '" value="' +
    v +
    '" data-pr-field="' +
    k +
    '" data-unit="' +
    unit +
    '"></label>'
  const valueText = (v, u) => Math.round(v * (u === '%' ? 100 : 1)) + u
  const wrap = (a) => Math.round(((((a + 180) % 360) + 360) % 360) - 180)
  const svg = (trace) =>
    '<svg width="512" height="512" viewBox="0 0 256 256" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
    P.markup(trace) +
    '</svg>'
  const iconKey = (k) => P.styles[k]
  async function thumbnail(trace) {
    const img = new Image()
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg(trace))
    await img.decode()
    const c = emptyCanvas(512, 512)
    c.getContext('2d').drawImage(img, 0, 0, 512, 512)
    return c.toDataURL()
  }
  // During a drag, large assemblies get a fresh projection on a single canvas.
  // The idle preview and SVG exports use the full, editable vector drawing.
  function fastProjection(scene, t) {
    const c = scene.querySelector('canvas') || document.createElement('canvas')
    if (!c.isConnected) scene.replaceChildren(c)
    const extent = Math.max(1, Math.min(scene.clientWidth, scene.clientHeight))
    const n = Math.min(1024, Math.round(extent * (devicePixelRatio || 1)))
    if (c.width !== n || c.height !== n) c.width = c.height = n
    c.style.width = extent + 'px'
    const context = c.getContext('2d')
    context.setTransform(n / 256, 0, 0, n / 256, 0, 0)
    context.clearRect(0, 0, 256, 256)
    context.lineCap = context.lineJoin = 'round'
    const { rails, style, widths } = t.illustration
    const beads = style === 'beads'
    for (let i = 0; i < t.segments.length; i++) {
      const seg = t.segments[i],
        w = widths[i]
      const [color, x, y, a, b, p, q, u, v] = seg
      const d = rails?.[i]
      context.strokeStyle = context.fillStyle = color
      context.lineWidth = d ? Math.max(0.5, w * 0.12) : beads ? w * 0.38 : w
      context.beginPath()
      context.moveTo(x, y)
      context.bezierCurveTo(a, b, p, q, u, v)
      context.stroke()
      if (d) {
        const [X, Y, U, V] = d
        context.beginPath()
        context.moveTo(x + X, y + Y)
        context.bezierCurveTo(a + X, b + Y, p + U, q + V, u + U, v + V)
        context.lineTo(u - U, v - V)
        context.bezierCurveTo(p - U, q - V, a - X, b - Y, x - X, y - Y)
        context.closePath()
        context.fill()
      } else if (beads) {
        context.beginPath()
        context.arc(x, y, w * 0.84, 0, Math.PI * 2)
        context.fill()
      }
    }
  }
  function open({ data, name, pdbCode, layer, session, keepColors = false }) {
    if (layer && ((!layer.trace?.drawing && !P.fromIcon(layer)) || layer.locked))
      throw Error('Choose an unlocked protein with an editable 3D view.')
    const load = (model) => session || (data == null ? P.bundled(pdbCode, model) : P.parse(data, model))
    let parsed = layer?.trace?.drawing ? null : load()
    const original = layer?.trace
    let volume = null
    function starting() {
      if (original) return clone(original.drawing)
      const included = []
      let n = 0
      for (const c of parsed.chains) {
        if (n + c.points.length > P.maxSites || included.length >= P.maxChains) continue
        n += c.points.length
        included.push(c.key)
      }
      if (!included.length) throw Error('Choose a smaller drawing from the source viewer.')
      return P.sketch(parsed, included, [], volume)
    }
    let drawing = starting(),
      view = P.style(original?.view || {}, drawing)
    if (!original && drawing.chains.length === 1) view.mode = 'length'
    if (!original && drawing.chains.some((c) => c.secondary)) {
      view.style = 'cartoon'
      view.mode = drawing.chains.length === 1 ? 'secondary' : 'chain'
      view.light = 0.63
    }
    if (session && !original) view = P.style(P.sessionStyle(session, drawing, keepColors), drawing)
    if (!original && drawing.frames) view.compare = P.models.style({ mode: 'one' }, drawing)
    const originalView = clone(view)
    if (dialog.open) dialog.close()
    const q = (k) => $('#pr-' + k)
    modal(
      layer ? 'Edit 3D view' : 'Style protein',
      '<div class="pr"><div class="prMain"><div class="prTop"><strong id="prSummary"></strong><button type="button" class="prSvg" data-pr="svg" title="Save this view as SVG">' +
        ico('download') +
        'SVG</button><button type="button" data-pr="reset">' +
        ico('rotate-ccw') +
        'Reset</button></div>' +
        '<div id="prScene" tabindex="0" role="img" aria-label="Protein illustration. Drag or use arrow keys to rotate. Shift with an arrow key rolls the drawing."></div>' +
        '<div class="prHint"><span id="pr-point">Drag to turn · Shift-drag to roll · Scroll to zoom</span>' +
        button('paper', 'Paper') +
        '</div>' +
        '<div id="pr-looks"></div></div>' +
        '<div class="prSettings"><label>Icon name<input id="pr-name" maxlength="96" required type="text"></label><div id="pr-tabs"></div><div id="pr-fields"></div></div></div>' +
        '<div class="prEnd"><div>' +
        toggle('retain', 'Keep editable 3D view', true) +
        toggle('save', 'Save ' + (layer ? 'a copy ' : '') + 'to My icons', !layer) +
        (!layer ? toggle('insert', 'Add to figure', true) : '') +
        '</div>' +
        '<span id="pr-note"></span><span id="pr-error" role="alert"></span><button type="submit" class="primary">' +
        (layer ? 'Apply changes' : 'Save icon') +
        '</button></div>',
    )
    const scene = $('#prScene'),
      form = dialog.querySelector('form'),
      submit = form.querySelector('button.primary')
    q('name').value = (name || 'Protein illustration').slice(0, 96)
    let tab = 'look',
      current = null,
      frame = null,
      busy = false,
      gesture = null
    const labels = ProteinLabelUI.create({
      scene,
      q,
      read: () => ({ drawing, view, current }),
      button,
      select,
      range,
      color,
      redraw,
      populate,
      schedule,
    })
    const maps = ProteinMapsUI.create({
      form,
      q,
      button,
      range,
      select,
      color,
      redraw,
      schedule,
      read: () => ({ drawing, view, volume, parsed }),
      accept: (art, map, style) => {
        drawing = art
        volume = map
        if (style) view.density = style
        else delete view.density
      },
    })
    const source = parsed || drawing
    const models = ProteinModelUI.create({
      source,
      read: () => ({ drawing, view }),
      redraw,
      select,
      button,
      color,
      range,
      q,
      form,
      schedule,
      accept(model, requested) {
        const M = P.models
        if (!requested && !drawing.frames && !source.frames && data != null) {
          changeModel(model)
          return
        }
        const wanted = requested || M.ids(drawing)
        let art, raw
        if (parsed) {
          // Reuse already decoded records while stepping between models.
          const keep = M.ids(parsed)
          if (wanted.every((n) => keep.includes(n))) raw = M.subset(parsed, model, wanted)
          else if (session) raw = M.subset(source, model, wanted)
          else raw = P.parse(data, model, wanted)
          if (!requested && drawing.frames) art = M.choose(drawing, model)
          else
            art = P.sketch(
              raw,
              drawing.chains.map((t) => t.key),
              Array.from(chosenGroups()),
              volume,
            )
        } else {
          art = M.choose(source, model, wanted)
          if (drawing.density) art.density = drawing.density
          else delete art.density
        }
        const values = { ...view }
        if (art.frames) {
          values.compare = view.compare ? { ...view.compare } : { mode: 'one' }
          if (values.compare.overrides)
            values.compare.overrides = values.compare.overrides.filter((t) => wanted.includes(t.model))
        } else delete values.compare
        const safe = P.style(values, art)
        if (raw) parsed = raw
        view = safe
        drawing = art
        previewing = false
        startBand()
      },
    })
    form.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.dataset?.prField === 'models:list') {
        e.preventDefault()
        form.querySelector('[data-pr="models:apply"]')?.click()
      }
    })
    const setting = (k) => dialog.querySelector('[data-pr-field="' + k + '"]')
    const over = (k) => (view.chains || []).find((c) => c.key === k) || {}
    function changeOverride(key, values) {
      const record = { key, ...over(key), ...values }
      for (const k of Object.keys(record)) if (record[k] == null || record[k] === false) delete record[k]
      view.chains = (view.chains || []).filter((v) => v.key !== key)
      if (Object.keys(record).length > 1) view.chains.push(record)
    }
    const C = P.components
    let componentId,
      componentFilter = 'all'
    const sourceGroups = () => (parsed || drawing).components || []
    const chosenGroups = () => new Set((drawing.components || []).map((g) => g.id))
    const record = (id) => (view.components || []).find((g) => g.id === id) || {}
    function updateGroup(id, changes) {
      const t = { id, ...record(id), ...changes }
      for (const k of Object.keys(t)) if (t[k] == null || t[k] === false) delete t[k]
      view.components = (view.components || []).filter((o) => o.id !== id)
      if (Object.keys(t).length > 1) view.components.push(t)
      if (!view.components.length) delete view.components
    }
    function filteredGroups(filter = componentFilter) {
      const ids = chosenGroups()
      return sourceGroups().filter(
        (c) => filter === 'all' || (filter === 'included' ? ids.has(c.id) : C.kind(c) === filter),
      )
    }
    function components() {
      const selected = chosenGroups()
      const categories = {
        all: 'All components',
        group: 'Ligands and groups',
        single: 'Single atoms and ions',
        water: 'Water',
        included: 'Included',
      }
      const filters = Object.fromEntries(
        Object.entries(categories).flatMap(([k, title]) => {
          const count = filteredGroups(k).length
          return count ? [[k, title + ' (' + count + ')']] : []
        }),
      )
      if (!filters[componentFilter]) componentFilter = 'all'
      const groups = filteredGroups()
      const active = groups.find((c) => c.id === componentId) || groups[0]
      if (!active) return '<p>This drawing has no extra components.</p>'
      componentId = active.id
      const included = selected.has(componentId)
      const current = record(componentId)
      const style = { ...C.defaults(active), ...current }
      const count = active.elements.length
      const labels = Object.fromEntries(
        groups.map((c) => [
          c.id,
          (selected.has(c.id) ? '✓  ' : '') + c.code + '  ·  ' + c.chain + '  ·  #' + c.id,
        ]),
      )
      const modes = { ...C.looks }
      if (!active.bonds.length && !['ball', 'sticks'].includes(style.style)) {
        delete modes.ball
        delete modes.sticks
      }
      return `<div class="prComponents">
        ${select('filterGroups', 'Show', filters, componentFilter)}
        <div class="prComponentPick">${select('pickGroup', 'Component · chain · number', labels, String(componentId))}
        ${button('cycleGroup:back', '‹')}${button('cycleGroup:next', '›')}</div>
        <div class="prComponentStats"><span>${count} ${count === 1 ? 'point' : 'points'} · ${active.bonds.length} ${active.bonds.length === 1 ? 'link' : 'links'}</span>
        ${parsed ? button('toggleGroup', included ? 'Remove' : 'Include', included) : ''}
        ${included ? button('showGroup', current.hidden ? 'Show' : 'Hide') : ''}</div>
        ${
          included
            ? `<div class="prMarkStyle">
           ${select('groupStyle', 'Draw as', modes, style.style)}
           <div class="prChainInk">
             ${color('groupColor', 'Color', style.color)}
             ${range('groupSize', 'Size', style.size, 0.2, 3)}
           </div>
           <div class="prActions">${button('resetGroup', 'Reset appearance')}${button('clearGroup', 'Restore colors')}</div>
        </div>`
            : '<p>Include this component to see it on the drawing and adjust its appearance.</p>'
        }
        ${selected.size ? select('componentLayer', 'Place all included components', { front: 'In front of the backbone', depth: 'At their relative depth' }, view.componentLayer || 'front') : ''}
        ${parsed && groups.length > 1 ? `<div class="prActions">${button('allGroups', 'Include listed')}${button('removeGroups', 'Remove listed')}<span>${selected.size} included</span></div>` : ''}
        <p>Numbers refer to this list. Only links recorded in the source are drawn. ${parsed ? 'Include the groups you want to keep with the icon.' : ''}</p>
        ${parsed?.componentLimit ? '<p class="prComponentLimit">Some groups exceeded the drawing limits. Use a smaller file to see them.</p>' : ''}
      </div>`
    }
    function componentAction(cmd, arg) {
      if (cmd === 'cycleGroup') {
        const groups = filteredGroups()
        const i = groups.findIndex((g) => g.id === componentId)
        componentId = groups[(i + (arg === 'next' ? 1 : -1) + groups.length) % groups.length].id
      } else if (['toggleGroup', 'allGroups', 'removeGroups'].includes(cmd) && parsed) {
        const ids = chosenGroups()
        if (cmd === 'toggleGroup') {
          if (ids.has(componentId)) ids.delete(componentId)
          else ids.add(componentId)
        } else
          for (const g of filteredGroups()) {
            if (cmd === 'allGroups') ids.add(g.id)
            else ids.delete(g.id)
          }
        drawing = P.sketch(
          parsed,
          drawing.chains.map((c) => c.key),
          Array.from(ids),
          volume,
        )
        labels.clean()
        if (view.components) view.components = view.components.filter((c) => ids.has(c.id))
        if (!view.components?.length) delete view.components
      } else if (cmd === 'showGroup') updateGroup(componentId, { hidden: !record(componentId).hidden })
      else if (cmd === 'resetGroup')
        updateGroup(componentId, { style: null, color: null, size: null, hidden: null })
      else if (cmd === 'clearGroup') updateGroup(componentId, { color: null })
      else return false
      redraw()
      return true
    }
    function groupInput(key, el) {
      if (key === 'filterGroups') {
        componentFilter = el.value
        componentId = undefined
        populate()
      } else if (key === 'pickGroup') {
        componentId = Number(el.value)
        populate()
      } else if (['groupSize', 'groupStyle', 'groupColor'].includes(key)) {
        const prop = { groupSize: 'size', groupStyle: 'style', groupColor: 'color' }[key]
        updateGroup(componentId, { [prop]: key === 'groupSize' ? +el.value : el.value })
        if (key === 'groupSize') $('#prOut-groupSize').value = valueText(+el.value, '%')
        schedule()
      } else return false
      return true
    }
    const visible = () => drawing.chains.filter((c) => !over(c.key).hidden)
    let previewing = false
    let draftBand = null,
      bandIndex = -1,
      firstPoint = null
    const hits = [],
      groupHits = []
    const highlighted = (c) =>
      Array.from((c.secondary || '').matchAll(/H{2,}|E{2,}/g), (m) => ({
        start: m.index + 1,
        end: m.index + m[0].length,
        label:
          (m[0][0] === 'H' ? 'Helix' : 'Sheet') + ' · ' + (m.index + 1) + '–' + (m.index + m[0].length),
      }))
    function startBand(chain) {
      chain =
        chain || visible().find((c) => c.xyz.length >= 6) || drawing.chains.find((c) => c.xyz.length >= 6)
      const part = chain && highlighted(chain)[0]
      draftBand = chain
        ? {
            key: chain.key,
            start: part?.start || 1,
            end: part?.end || Math.min(10, chain.xyz.length / 3),
            color: '#e84d69',
            size: 1.15,
          }
        : null
      bandIndex = -1
      firstPoint = null
    }
    function details() {
      if (!draftBand || !drawing.chains.some((c) => c.key === draftBand.key)) startBand()
      const band = draftBand
      if (!band) return '<p>Choose an included chain with a connected path.</p>'
      const chain = drawing.chains.find((c) => c.key === band.key),
        n = chain.xyz.length / 3
      const marks = highlighted(chain)
      const list = (view.bands || [])
        .map(
          (b, i) =>
            '<div class="prBandRow">' +
            button(
              'findBand:' + i,
              b.key + ' · ' + b.start + '–' + b.end + (b.hidden ? ' · hidden' : ''),
              i === bandIndex,
              '<i style="background:' + esc(b.color || view.base) + '"></i>',
            ) +
            button('removeBand:' + i, 'Remove') +
            '</div>',
        )
        .join('')
      const segment = marks.findIndex((m) => band.start === m.start && band.end === m.end)
      const rangeInput = (k, v, min, max, label) =>
        '<label>' +
        label +
        '<input type="number" step="1" min="' +
        min +
        '" max="' +
        max +
        '" value="' +
        v +
        '" data-pr-field="band:' +
        k +
        '"></label>'
      return (
        '<div class="prBandHead"><strong>' +
        (bandIndex < 0 ? 'Mark a range' : 'Edit range') +
        '</strong>' +
        button('newBand', 'New range') +
        '</div>' +
        '<div class="prBandInputs">' +
        select(
          'band:key',
          'Chain',
          Object.fromEntries(drawing.chains.filter((c) => c.xyz.length >= 6).map((c) => [c.key, c.key])),
          band.key,
        ) +
        rangeInput('start', band.start, 1, n - 1, 'From') +
        rangeInput('end', band.end, 2, n, 'To') +
        '</div>' +
        (marks.length
          ? select(
              'band:feature',
              'From file',
              Object.fromEntries([['', 'Custom positions'], ...marks.map((m, i) => ['row' + i, m.label])]),
              segment === -1 ? '' : 'row' + segment,
            )
          : '') +
        '<div class="prEdge">' +
        range('band:size', 'Width', band.size || 1, 0.2, 3) +
        color('band:color', 'Color', band.color || view.base) +
        '</div>' +
        toggle('hideBand', 'Hide this section', !!band.hidden) +
        '<div class="prBandButtons">' +
        button('storeBand', bandIndex < 0 ? 'Add range' : 'Update range', true) +
        button('cancelBand', 'Clear selection') +
        '</div>' +
        '<p>Click a start and end point on the drawing. Positions count from 1 to ' +
        n +
        ' within chain ' +
        esc(chain.key) +
        '. They can differ from PDB residue numbers.</p>' +
        (list ? '<div class="prBandList"><strong>Saved ranges</strong>' + list + '</div>' : '')
      )
    }
    function previewBand() {
      const src = view.bands || []
      if (!draftBand || !previewing) return view
      const bands = [...src]
      if (bandIndex < 0) bands.push(draftBand)
      else bands[bandIndex] = draftBand
      return { ...view, bands }
    }
    function commitBand() {
      if (!draftBand) return
      const bands = [...(view.bands || [])]
      if (bandIndex < 0) bands.push(clone(draftBand))
      else bands[bandIndex] = clone(draftBand)
      const next = P.style({ ...view, bands }, drawing)
      P.project(drawing, next, false)
      view = next
      previewing = false
      startBand()
    }
    function bandAction(cmd, arg) {
      if (cmd === 'newBand' || cmd === 'cancelBand') {
        startBand()
        previewing = false
      } else if (cmd === 'findBand') {
        draftBand = clone(view.bands[+arg])
        bandIndex = +arg
        firstPoint = null
        previewing = false
      } else if (cmd === 'removeBand') {
        view.bands.splice(+arg, 1)
        startBand()
        previewing = false
      } else if (cmd === 'storeBand') commitBand()
      else return false
      redraw()
      return true
    }
    function bandInput(field, el) {
      const b = draftBand
      const c = drawing.chains.find((o) => o.key === b.key)
      const n = c.xyz.length / 3
      if (field === 'key') {
        startBand(drawing.chains.find((o) => o.key === el.value))
        previewing = false
        return redraw()
      }
      if (field === 'feature') {
        if (!el.value) return
        const part = highlighted(c)[Number(el.value.slice(3))]
        b.start = part.start
        b.end = part.end
        firstPoint = null
      }
      if (field === 'start' || field === 'end') {
        if (!el.value || !el.checkValidity()) return
        b[field] = +el.value
        if (b.start >= b.end) {
          if (field === 'start') {
            b.end = Math.min(n, b.start + 1)
            setting('band:end').value = b.end
          } else {
            b.start = Math.max(1, b.end - 1)
            setting('band:start').value = b.start
          }
        }
        firstPoint = null
        if (setting('band:feature')) setting('band:feature').value = ''
      }
      if (field === 'size') {
        b.size = +el.value
        document.getElementById('prOut-band:size').value = valueText(b.size, '%')
      }
      if (field === 'color') b.color = el.value
      if (field === 'hidden') b.hidden = el.checked
      previewing = true
      if (field === 'feature') redraw()
      else schedule()
    }
    function closestPosition(e) {
      if (!['details', 'components', 'labels'].includes(tab) || (!hits.length && !groupHits.length))
        return null
      const box = scene.getBoundingClientRect()
      const extent = Math.min(box.width, box.height)
      const x = ((e.clientX - box.x - box.width / 2) * 256) / extent + 128,
        y = ((e.clientY - box.y - box.height / 2) * 256) / extent + 128
      let nearest = null,
        best = Math.max(7, 3800 / extent)
      for (const point of tab === 'labels' ? [...hits, ...groupHits] : hits) {
        const dist = Math.max(0, Math.hypot(point.x - x, point.y - y) - (point.radius || 0))
        if (dist <= best) {
          nearest = point
          best = dist
        }
      }
      return nearest
    }
    function focusGroup() {
      const svg = scene.querySelector('svg')
      if (!svg) return
      svg.querySelector('[data-component-focus]')?.remove()
      if (tab !== 'components') return
      const points = hits.filter((p) => p.component === componentId)
      if (!points.length) return
      const outline = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
      const a = Math.min(...points.map((p) => p.x - p.radius)) - 3,
        b = Math.min(...points.map((p) => p.y - p.radius)) - 3
      const w = Math.max(...points.map((p) => p.x + p.radius)) - a + 3,
        h = Math.max(...points.map((p) => p.y + p.radius)) - b + 3
      for (const [k, v] of Object.entries({
        x: a,
        y: b,
        width: w,
        height: h,
        rx: Math.min(5, w / 2, h / 2),
        fill: 'none',
        stroke: '#6749c7',
        'stroke-width': 1.5,
        'stroke-dasharray': '4 3',
        'vector-effect': 'non-scaling-stroke',
        'data-component-focus': componentId,
      }))
        outline.setAttribute(k, v)
      svg.appendChild(outline)
    }
    function mark(point) {
      const tag = scene.querySelector('.prPicked')
      if (tag) tag.remove()
      if (!point) return
      const pin = document.createElement('span')
      pin.className = 'prPicked'
      const factor = Math.min(scene.clientWidth, scene.clientHeight) / 256
      pin.style.left = scene.clientWidth / 2 + (point.x - 128) * factor + 'px'
      pin.style.top = scene.clientHeight / 2 + (point.y - 128) * factor + 'px'
      scene.append(pin)
    }
    function pick(e) {
      const pt = closestPosition(e)
      if (!pt) return
      if (tab === 'labels') {
        try {
          labels.pick(pt)
        } catch (err) {
          q('error').textContent = err.message
        }
        return
      }
      if (pt.component) {
        if (!filteredGroups().some((c) => c.id === pt.component)) componentFilter = 'included'
        componentId = pt.component
        populate()
        return
      }
      if (!firstPoint || firstPoint.key !== pt.key) {
        if (!draftBand || pt.key !== draftBand.key) startBand(drawing.chains.find((c) => c.key === pt.key))
        firstPoint = pt
        mark(pt)
        q('point').textContent = 'Chain ' + pt.key + ' · from ' + pt.position + ' · click the end point'
        return
      }
      if (pt.position === firstPoint.position) return
      Object.assign(draftBand, {
        start: Math.min(pt.position, firstPoint.position),
        end: Math.max(pt.position, firstPoint.position),
        hidden: false,
      })
      firstPoint = null
      previewing = true
      redraw()
    }

    function info() {
      q('note').textContent = q('retain').checked
        ? 'The editable icon keeps simplified shapes for included chains' +
          (drawing.frames ? ' in ' + (drawing.frames.length + 1) + ' models' : '') +
          (drawing.components?.length ? ' and components' : '') +
          (drawing.density ? ' and the sampled map' : '') +
          ', even if hidden. The source file is discarded.'
        : 'Only the current 2D projection will be saved. You can still recolor individual paths.'
      if (layer?.parts || layer?.partSets)
        q('note').textContent += ' Changing the view resets individual path edits.'
      if (previewing)
        q('note').textContent = 'The active range is included. Choose Clear selection to drop its preview.'
      submit.disabled =
        busy || maps.loading() || !current || (!layer && !q('save').checked && !q('insert').checked)
      if (!layer) submit.textContent = q('save').checked ? 'Save icon' : 'Add to figure'
    }
    function guide() {
      const list = visible()
      const count = list.reduce((n, c) => n + c.xyz.length / 3, 0)
      $('#prSummary').textContent =
        'Model ' +
        drawing.model +
        (drawing.frames ? ' · ' + (drawing.frames.length + 1) + ' kept' : '') +
        ' · ' +
        list.length +
        (list.length === 1 ? ' chain' : ' chains') +
        ' · ' +
        count.toLocaleString() +
        ' positions' +
        (drawing.components?.length
          ? ' · ' +
            drawing.components.length +
            (drawing.components.length === 1 ? ' component' : ' components')
          : '')
    }
    let divider = null
    function envelopeSettings() {
      const mode = view.envelopeMode || 'shade'
      return `<div class="prEnvelope">
        <div class="prEnvelopePair">
          ${select('envelopeMode', 'Envelope', ProteinEnvelope.modes, mode)}
          ${select('core', 'Inside', ProteinEnvelope.cores, view.core || 'cartoon')}
        </div>
        <div class="prEnvelopeBar">
          ${button('reveal:0', 'Cover')}
          ${button('reveal:0.5', 'Half')}
          ${button('reveal:1', 'Reveal')}
        </div>
        <div class="prEnvelopePair">
          ${range('cutaway', 'Reveal inside', view.cutaway ?? 0, 0, 1)}
          ${range('cutAngle', 'Cut angle', view.cutAngle ?? 0, -180, 180, 1, '°')}
        </div>
        <div class="prEnvelopePair">
          ${range('size', 'Radius', view.size, 0.2, 3)}
          ${range('coreSize', 'Inside width', view.coreSize ?? 0.72, 0.2, 2.4)}
        </div>
        ${
          mode === 'shade'
            ? `<div class="prEnvelopePair">
          ${range('lamp', 'Light angle', view.lamp ?? -128, -180, 180, 1, '°')}
          ${range('light', 'Light', view.light, 0, 1)}
        </div>`
            : ''
        }
        ${['shade', 'levels'].includes(mode) ? range('softness', 'Softness', view.softness ?? 0.5, 0, 1) : ''}
        <p>This schematic follows the backbone. Use 3D stack for surfaces from image data.</p>
      </div>`
    }
    function drawDivider() {
      const parent = scene.querySelector('svg')
      if (!parent || !divider || tab !== 'look') return
      const x = divider[0] + (1 - (view.cutaway || 0)) * (divider[1] - divider[0])
      const group = document.createElementNS('http://www.w3.org/2000/svg', 'g')
      const [, , nx, ny] = divider
      const cx = 128 + nx * x,
        cy = 128 + ny * x
      let lo = -200,
        hi = 200
      for (const [a, d] of [
        [cx, -ny],
        [cy, nx],
      ])
        if (Math.abs(d) > 1e-8) {
          const start = (5 - a) / d,
            end = (251 - a) / d
          lo = Math.max(lo, Math.min(start, end))
          hi = Math.min(hi, Math.max(start, end))
        }
      const top = Math.max(lo, Math.min(lo + 6, (hi + lo) / 2 - 11))
      group.setAttribute(
        'transform',
        'translate(' + cx + ' ' + cy + ') rotate(' + (view.cutAngle || 0) + ')',
      )
      group.setAttribute('data-envelope-drag', '')
      group.innerHTML =
        '<path d="M0 ' +
        lo +
        'V' +
        hi +
        '" stroke="#6747c7" stroke-width="1.25" vector-effect="non-scaling-stroke" stroke-dasharray="4 4"/><path d="M0 ' +
        lo +
        'V' +
        hi +
        '" stroke="transparent" stroke-width="8"/><g transform="translate(0 ' +
        (top - 12) +
        ')"><rect x="-7" y="12" width="14" height="21" rx="6" fill="#6248c5" stroke="white" stroke-width="1"/><path d="M-1.6 18v9M1.6 18v9" fill="none" stroke="#fff" stroke-width="1.2" stroke-linecap="round"/></g>'
      parent.appendChild(group)
    }
    function render() {
      if (frame) cancelAnimationFrame(frame)
      frame = null
      if (!form.isConnected) return
      try {
        hits.length = 0
        groupHits.length = 0
        const draft = { quick: !!gesture?.moved }
        const t = P.project(
          drawing,
          previewBand(),
          true,
          tab === 'details' || tab === 'labels' ? hits : undefined,
          tab === 'components' ? hits : tab === 'labels' ? groupHits : undefined,
          draft,
        )
        divider = draft.span
        current = t
        labels.sync(t)
        if (
          gesture?.moved &&
          t.segments.length > 400 &&
          !t.illustration.marks &&
          !t.illustration.labels &&
          !t.illustration.skin &&
          !t.illustration.density &&
          !t.illustration.comparison
        )
          fastProjection(scene, t)
        else scene.innerHTML = svg(t)
        q('point').textContent =
          tab === 'details'
            ? 'Click the start and end of a range · Drag to turn'
            : 'Drag to turn · Shift-drag to roll · Scroll to zoom'
        if (tab === 'map' && t.illustration.density && !t.illustration.density.path && !draft.quick)
          q('point').textContent = 'No visible contours here. Try a different level or section.'
        if (tab === 'components' && hits.length)
          q('point').textContent = 'Click a component to edit it · Drag to turn'
        if (divider && tab === 'look') {
          drawDivider()
          q('point').textContent = 'Drag the divider to reveal the inside · Drag elsewhere to turn'
        }
        focusGroup()
        if (tab === 'labels') {
          labels.handles()
          q('point').textContent = labels.hint()
        }
        scene.classList.toggle('prSelect', tab === 'details' || tab === 'components' || tab === 'labels')
        q('error').textContent = ''
      } catch (e) {
        scene.replaceChildren()
        current = null
        q('error').textContent = e.message
      }
      guide()
      info()
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(render)
    }
    function populate() {
      const miniDrawing = drawing.frames
        ? P.models.choose(drawing, drawing.model, [drawing.model])
        : drawing
      const miniView = () => {
        const v = { ...previewBand() }
        delete v.compare
        if (v.density) v.density = { ...v.density, hidden: true }
        return v
      }
      q('looks').innerHTML = Object.entries(P.styles)
        .map(([k, label]) => {
          // Use the active drawing for small previews, sampling only visible
          // strokes on particularly long paths.
          let trace = current || original
          if (k === 'envelope') {
            let art = ''
            try {
              const t = trace?.illustration?.skin
                ? trace
                : P.project(
                    miniDrawing,
                    { ...miniView(), style: k, core: 'trace', mode: 'one', cutaway: 0, light: 0.65 },
                    false,
                    undefined,
                    undefined,
                    { quick: true },
                  )
              art = svg(t)
            } catch {}
            return button('style:' + k, iconKey(k), k === view.style, art)
          }
          if (
            trace &&
            ['ribbon', 'cartoon'].includes(k) &&
            trace.illustration?.style !== k &&
            trace.segments.length < 1100
          ) {
            try {
              trace = P.project(miniDrawing, { ...miniView(), style: k }, false)
            } catch {}
          }
          let mark = ''
          if (trace) {
            const stride = Math.max(1, Math.floor(trace.segments.length / 500))
            const w =
              k === 'cloud' || k === 'silhouette'
                ? 15
                : k === 'beads'
                  ? 10
                  : k === 'band'
                    ? 12
                    : k === 'tube'
                      ? 8
                      : 4
            const segments = trace.segments.filter((_, i) => i % stride === 0)
            const t = {
              segments,
              illustration: {
                ...trace.illustration,
                comparison: undefined,
                labels: undefined,
                density: undefined,
                style: k,
                marks: stride === 1 ? trace.illustration?.marks : undefined,
                widths: segments.map(() => w),
                rails:
                  trace.illustration?.style === k
                    ? trace.illustration.rails?.filter((_, i) => i % stride === 0)
                    : null,
              },
            }
            mark = svg(t)
          }
          return button('style:' + k, iconKey(k), k === view.style, mark)
        })
        .join('')
      if (tab === 'components' && !sourceGroups().length) tab = 'look'
      q('tabs').innerHTML =
        button('tab:look', 'Style', tab === 'look') +
        button('tab:turn', 'Camera', tab === 'turn') +
        button('tab:chains', 'Chains', tab === 'chains') +
        button('tab:details', 'Ranges', tab === 'details') +
        button('tab:labels', 'Labels', tab === 'labels') +
        (sourceGroups().length ? button('tab:components', 'Ligands', tab === 'components') : '') +
        button('tab:map', 'Map', tab === 'map') +
        (models.many ? button('tab:models', 'Models', tab === 'models') : '')
      let html = ''
      if (tab === 'look') {
        const swatches = Object.entries(P.palettes)
          .map(([k, v]) =>
            button(
              'palette:' + k,
              k[0].toUpperCase() + k.slice(1),
              k === view.palette,
              '<span class="prColors">' +
                v.map((c) => '<i style="background:' + c + '"></i>').join('') +
                '</span>',
            ),
          )
          .join('')
        html =
          (view.style === 'envelope' ? envelopeSettings() : '') +
          select('mode', 'Color', P.modes, view.mode) +
          (view.mode === 'secondary'
            ? '<div class="prSecondary">' +
              color('helix', 'Helices', view.helix) +
              color('sheet', 'Sheets', view.sheet) +
              color('loop', 'Other', view.loop) +
              '</div>'
            : view.mode === 'one'
              ? color('base', 'Main color', view.base)
              : '<div class="prPalettes">' + swatches + '</div>') +
          (view.style === 'cartoon' || view.mode === 'secondary'
            ? '<p class="prMarks">' +
              (drawing.chains.some((c) => c.secondary)
                ? 'Helices and sheets follow the file annotations. Use Ranges to highlight individual sections.'
                : 'No helix or sheet marks in this file. The cartoon shows coils only.') +
              '</p>'
            : '') +
          (view.style === 'envelope' ? '' : range('size', 'Width', view.size, 0.2, 3)) +
          (view.style === 'cartoon'
            ? '<div class="prSecondary">' +
              range('helixWidth', 'Helix', view.helixWidth, 0.2, 2.4) +
              range('sheetWidth', 'Sheet', view.sheetWidth, 0.2, 2.4) +
              range('coilWidth', 'Coil', view.coilWidth, 0.2, 2.4) +
              '</div>'
            : '') +
          (view.style === 'ribbon'
            ? range('ribbonWidth', 'Ribbon width', view.ribbonWidth, 0.2, 2.4)
            : '') +
          (ProteinRibbon.look(view) ? range('twist', 'Ribbon roll', view.twist, -180, 180, 1, '°') : '') +
          (view.style !== 'silhouette' ? range('depth', 'Depth shading', view.depth, 0, 1) : '') +
          (['cartoon', 'ribbon', 'cloud', 'tube', 'band', 'beads'].includes(view.style)
            ? range('light', 'Highlight', view.light, 0, 1)
            : '') +
          '<div class="prEdge">' +
          range('edge', 'Outline', view.edge, 0, 1) +
          color('ink', 'Ink', view.ink) +
          '</div>'
      } else if (tab === 'turn') {
        html =
          '<div class="prAngles">' +
          ['Front', 'Left', 'Right', 'Top', 'Back', 'Bottom'].map((s) => button('angle:' + s, s)).join('') +
          '</div>' +
          range('yaw', 'Turn', view.yaw, -180, 180, 1, '°') +
          range('pitch', 'Tilt', view.pitch, -180, 180, 1, '°') +
          range('roll', 'Roll', view.roll, -180, 180, 1, '°') +
          select('framing', 'Framing', P.framing, view.framing || 'fit') +
          range('perspective', 'Perspective', view.perspective, 0, 1) +
          range('fit', 'Fit in frame', view.fit, 0.25, 1) +
          range('smooth', 'Curve smoothing', view.smooth, 0, 1) +
          '<div class="prBandHead"><strong>Depth window</strong>' +
          button('fullDepth', 'Show all') +
          '</div>' +
          '<div class="prDepth">' +
          range('far', 'Back', view.far, 0, 0.99) +
          range('near', 'Front', view.near, 0.01, 1) +
          '</div>' +
          '<p>Illustration only. Width and shading describe the drawing. They do not measure molecular volume or surface area.</p>'
      } else if (tab === 'models') {
        html = models.fields()
      } else if (tab === 'map') {
        html = maps.fields()
      } else if (tab === 'components') {
        html = components()
      } else if (tab === 'labels') {
        html = labels.fields()
      } else if (tab === 'details') {
        html = details()
      } else {
        const kset = new Set(drawing.chains.map((c) => c.key))
        if (parsed?.models.length > 1 && !drawing.frames && !session)
          html += select(
            'model',
            'Model',
            Object.fromEntries(parsed.models.map((m) => [m, 'Model ' + m])),
            String(drawing.model),
          )
        if (parsed && parsed.chains.length !== kset.size)
          html +=
            '<p>Included ' +
            kset.size +
            ' of ' +
            parsed.chains.length +
            ' chains. Choose up to 10,000 positions. Excluded chains are removed when saving.</p>'
        html +=
          '<div class="prActions">' +
          button('all', 'Show included') +
          button('clear', 'Clear colors') +
          '</div>'
        const list = parsed?.chains || drawing.chains
        html +=
          '<div class="prChains">' +
          list
            .map((c, i) => {
              const enabled = kset.has(c.key)
              const v = over(c.key)
              const pos = drawing.chains.findIndex((t) => t.key === c.key)
              const size = c.points?.length || c.xyz.length / 3
              const base =
                v.color ||
                (view.mode === 'one'
                  ? view.base
                  : P.palettes[view.palette][pos % P.palettes[view.palette].length])
              return (
                '<div class="prChain' +
                (v.hidden ? ' prMuted' : '') +
                '"><div class="prChainTitle"><span><strong>Chain ' +
                esc(c.key) +
                '</strong><small>' +
                size +
                ' positions</small></span>' +
                (enabled
                  ? button('vis:' + i, v.hidden ? 'Show' : 'Hide') + button('only:' + i, 'Solo')
                  : '') +
                (parsed ? button('use:' + i, enabled ? 'Exclude' : 'Include') : '') +
                '</div>' +
                (enabled
                  ? '<div class="prChainInk">' +
                    color('color:' + i, 'Color', base) +
                    range('width:' + i, 'Width', v.size || 1, 0.2, 3) +
                    '</div>'
                  : '') +
                '</div>'
              )
            })
            .join('') +
          '</div>'
      }
      const last = q('fields').scrollTop
      q('fields').innerHTML = html
      if (tab === 'models') models.update()
      if (tab === 'labels') labels.status()
      if (tab === 'map') {
        maps.update()
        if (!drawing.density) icons()
      }
      for (const [k, v] of [
        ['back', 'Previous component'],
        ['next', 'Next component'],
      ]) {
        q('fields')
          .querySelector('[data-pr="cycleGroup:' + k + '"]')
          ?.setAttribute('aria-label', v)
      }
      q('fields').scrollTop = last
      focusGroup()
      info()
    }
    function redraw() {
      render()
      populate()
    }
    function updateNumber(k, v) {
      view[k] = v
      const el = setting(k)
      if (!el) return
      el.value = v
      $('#prOut-' + k).value = valueText(v, el.dataset.unit)
    }
    const at = (i) => (parsed?.chains || drawing.chains)[i]
    function setIncluded(keys) {
      drawing = P.sketch(parsed, keys, Array.from(chosenGroups()), volume)
      view.chains = (view.chains || []).filter((t) => keys.includes(t.key))
      labels.clean()
      if (view.bands) view.bands = view.bands.filter((b) => keys.includes(b.key))
      previewing = false
      startBand()
    }
    function changeModel(m) {
      const old = parsed
      try {
        parsed = load(m)
        drawing = starting()
        view.chains = []
        delete view.components
        delete view.labels
        labels.clear()
        componentId = undefined
        componentFilter = 'all'
        delete view.bands
        previewing = false
        startBand()
      } catch (e) {
        parsed = old
        throw e
      }
    }
    form.oninput = (e) => {
      const el = e.target,
        k = el.dataset.prField
      if (!k) {
        if (el.id === 'pr-mapFile') return maps.inputField('file', el)
        if (el.id === 'pr-hideBand') return bandInput('hidden', el)
        info()
        return
      }
      try {
        const [key, i] = k.split(':')
        if (key === 'label') return labels.input(i, el)
        if (key === 'models') return models.input(el)
        if (key === 'map') return i === 'frame' ? undefined : maps.inputField(i, el)
        if (groupInput(key, el)) return
        if (key === 'band') return bandInput(i, el)
        if (key === 'model') {
          changeModel(+el.value)
          redraw()
          return
        }
        if (key === 'mode' || key === 'envelopeMode' || key === 'core') {
          view[key] = el.value
          redraw()
          return
        }
        if (key === 'color') changeOverride(at(i).key, { color: el.value })
        else if (key === 'width') {
          changeOverride(at(i).key, { size: +el.value })
          document.getElementById('prOut-' + k).value = valueText(+el.value, '%')
        } else if (el.type === 'range') {
          if (k === 'near' && +el.value <= view.far) updateNumber('far', Math.max(0, +el.value - 0.01))
          if (k === 'far' && +el.value >= view.near) updateNumber('near', Math.min(1, +el.value + 0.01))
          updateNumber(k, +el.value)
        } else view[k] = el.value
        schedule()
      } catch (err) {
        populate()
        q('error').textContent = err.message
      }
    }
    form.onclick = (e) => {
      const v = e.target.closest('[data-pr]')?.dataset.pr
      if (!v) return
      const [cmd, arg] = v.split(':')
      try {
        if (cmd === 'label') return labels.action(arg)
        if (cmd === 'models') return models.action(v)
        if (cmd === 'map') return maps.action(arg)
        if (cmd === 'svg') {
          if (frame) render()
          if (!current) return
          const label =
            pdbCode && P.validCode(pdbCode)
              ? 'Cellfolio schematic of PDB ' + pdbCode + ' · https://www.rcsb.org/structure/' + pdbCode
              : 'Cellfolio schematic illustration'
          download(
            svg(current).replace('</svg>', '<desc>' + label + '</desc></svg>'),
            'image/svg+xml',
            'svg',
            q('name').value || 'Protein',
          )
          return
        }
        if (bandAction(cmd, arg) || componentAction(cmd, arg)) return
        if (cmd === 'reveal') view.cutaway = Number(arg)
        if (cmd === 'fullDepth') {
          view.far = 0
          view.near = 1
        }
        if (cmd === 'reset') {
          labels.clear()
          maps.reset()
          volume = null
          previewing = false
          firstPoint = null
          draftBand = null
          view = clone(originalView)
          componentId = undefined
          componentFilter = 'all'
          models.reset()
          if (parsed) parsed = source
          drawing = starting()
        } else if (cmd === 'tab') {
          tab = arg
          firstPoint = null
          q('fields').scrollTop = 0
          redraw()
          return
        } else if (cmd === 'style') view.style = arg
        else if (cmd === 'palette') view.palette = arg
        else if (cmd === 'angle') {
          const [a, b] = {
            Front: [0, 0],
            Left: [-90, 0],
            Right: [90, 0],
            Top: [0, 90],
            Bottom: [0, -90],
            Back: [180, 0],
          }[arg]
          Object.assign(view, { yaw: a, pitch: b, roll: 0 })
        } else if (cmd === 'paper') {
          const isPaper = scene.classList.toggle('prWhite')
          const t = e.target.closest('[data-pr]')
          t.textContent = isPaper ? 'Grid' : 'Paper'
          return
        } else if (cmd === 'vis' || cmd === 'only') {
          const key = at(arg).key
          if (cmd === 'only')
            for (const c of drawing.chains) changeOverride(c.key, { hidden: c.key !== key })
          else changeOverride(key, { hidden: !over(key).hidden })
        } else if (cmd === 'use') {
          const key = at(arg).key,
            keys = drawing.chains.map((c) => c.key)
          setIncluded(keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key])
        } else if (cmd === 'all') for (const c of drawing.chains) changeOverride(c.key, { hidden: false })
        else if (cmd === 'clear') for (const c of drawing.chains) changeOverride(c.key, { color: null })
        redraw()
      } catch (e) {
        q('error').textContent = e.message
      }
    }
    scene.onpointerdown = (e) => {
      if (e.button !== 0) return
      gesture = {
        x: e.clientX,
        y: e.clientY,
        yaw: view.yaw,
        pitch: view.pitch,
        roll: view.roll,
        caption: tab === 'labels' ? labels.begin(e) : null,
        startCut: view.cutaway || 0,
        cut: e.target.closest?.('[data-envelope-drag]') ? divider : null,
        rolling: e.shiftKey,
      }
      scene.setPointerCapture(e.pointerId)
      scene.classList.add('spin')
    }
    scene.onpointermove = (e) => {
      if (!gesture) {
        const h = closestPosition(e)
        if (tab === 'labels') {
          q('point').textContent = labels.hint(h)
          return
        }
        if (tab === 'components') {
          const g = h && sourceGroups().find((c) => c.id === h.component)
          q('point').textContent = g
            ? g.code + ' · ' + g.chain + ' · #' + g.id + ' · Click to edit'
            : 'Click a component to edit it · Drag to turn'
        } else if (h && !firstPoint)
          q('point').textContent =
            'Chain ' +
            h.key +
            ' · position ' +
            h.position +
            (h.type === 'H' ? ' · Helix' : h.type === 'E' ? ' · Sheet' : '')
        return
      }
      const p = gesture
      if (!p.moved && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 3) return
      p.moved = true
      firstPoint = null
      if (p.caption) labels.drag(p.caption, e.clientX - p.x, e.clientY - p.y)
      else if (p.cut) {
        const r = scene.getBoundingClientRect()
        const shift =
          (256 * ((e.clientX - p.x) * p.cut[2] + (e.clientY - p.y) * p.cut[3])) /
          Math.min(r.width, r.height)
        let v = Math.max(0, Math.min(1, p.startCut - shift / (p.cut[1] - p.cut[0])))
        if (Math.abs(v - 0.5) < 0.018) v = 0.5
        updateNumber('cutaway', Math.round(v * 100) / 100)
      } else if (p.rolling) updateNumber('roll', wrap(p.roll + (e.clientX - p.x) * 0.6))
      else {
        updateNumber('yaw', wrap(p.yaw + (e.clientX - p.x) * 0.6))
        updateNumber('pitch', wrap(p.pitch + (e.clientY - p.y) * 0.6))
      }
      schedule()
    }
    scene.onpointercancel =
      scene.onlostpointercapture =
      scene.onpointerup =
        (e) => {
          if (!gesture) return
          const selecting =
            ['details', 'components', 'labels'].includes(tab) &&
            !gesture.caption &&
            !gesture.moved &&
            e.type === 'pointerup'
          if (gesture.caption && e.type === 'pointercancel') labels.drag(gesture.caption, 0, 0)
          gesture = null
          scene.classList.remove('spin')
          if (selecting) return pick(e)
          redraw()
        }
    scene.onkeydown = (e) => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp'].includes(e.key)) return
      e.preventDefault()
      const k = e.shiftKey ? 'roll' : ['ArrowLeft', 'ArrowRight'].includes(e.key) ? 'yaw' : 'pitch'
      updateNumber(k, wrap(view[k] + (['ArrowLeft', 'ArrowUp'].includes(e.key) ? -5 : 5)))
      schedule()
    }
    scene.onwheel = (e) => {
      e.preventDefault()
      updateNumber(
        'fit',
        Math.max(0.25, Math.min(1, Math.round((view.fit - 0.0015 * e.deltaY) * 100) / 100)),
      )
      schedule()
    }
    form.onsubmit = async (e) => {
      e.preventDefault()
      if (busy) return
      try {
        models.applyDraft()
      } catch (e) {
        tab = 'models'
        populate()
        q('error').textContent = e.message
        setting('models:list')?.focus()
        return
      }
      render()
      if (!current || submit.disabled) return
      const iconName = q('name').value.trim()
      if (!iconName) {
        q('error').textContent = 'Give the illustration a name.'
        return
      }
      const retain = q('retain').checked
      const save = q('save').checked,
        insert = layer || q('insert').checked
      const trace = retain ? current : P.fixed(current)
      busy = true
      info()
      try {
        const attrs = { trace, iconName, ...(pdbCode ? { pdbCode } : {}) }
        const itemId = layer?.id || id()
        const src = await thumbnail(trace)
        if (!form.isConnected || !dialog.open) return
        attrs.src = src
        let next
        if (insert) {
          if (!layer && doc.things.length >= 1500)
            throw Error('The page is full. Save to My icons or choose another page.')
          const side = Math.min(300, Math.min(doc.w, doc.h) * 0.42)
          const [x, y, w, h] = ScienceData.placement(doc, side, side)
          const placed = layer
            ? { ...layer, ...attrs }
            : item('image', x, y, w, h, { ...attrs, id: itemId })
          if (layer) {
            placed.kind = 'image'
            delete placed.key
            delete placed.illustration
            delete placed.parts
            delete placed.partSets
            delete placed.artFrame
            delete placed.inkMap
          }
          if (layer?.layerName === layer?.iconName) placed.layerName = iconName
          next = engine.validate({
            ...doc,
            things: layer ? doc.things.map((o) => (o === layer ? placed : o)) : doc.things.concat(placed),
          })
        }
        if (save) {
          if (!form.isConnected || !dialog.open) return
          await personalStore('put', {
            id: id(),
            name: iconName,
            created: Date.now(),
            w: 512,
            h: 512,
            src,
            editable: attrs,
            pdbCode,
          })
        }
        if (!form.isConnected || !dialog.open) return
        dialog.close()
        if (save) openPanel('personal')
        if (next) {
          mode = 'select'
          toolbar()
          change(() => {
            doc = next
            sel = [itemId]
          })
        }
        if (save) toast('Saved to My icons')
      } catch (e) {
        if (!form.isConnected) return
        q('error').textContent = e.message
        busy = false
        info()
      }
    }
    redraw()
    if (parsed && parsed.chains.length !== drawing.chains.length)
      q('error').textContent = 'Only some chains fit. Review the Chains tab before placing.'
  }
  async function readFile(file) {
    const limit = P.limit
    if (file.size > limit) throw Error('Choose a file up to 24 MB.')
    if (!/\.gz$/i.test(file.name)) return file.text()
    const reader = file.stream().pipeThrough(new DecompressionStream('gzip')).getReader()
    const decoder = new TextDecoder()
    let text = '',
      size = 0
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        size += value.byteLength
        if (size > limit) throw Error('Choose a file up to 24 MB after decompression.')
        text += decoder.decode(value, { stream: true })
      }
      return text + decoder.decode()
    } finally {
      await reader.cancel().catch(() => {})
    }
  }
  async function file(file) {
    if (SessionUI.supports(file)) return SessionUI.open(file)
    try {
      open({ data: await readFile(file), name: file.name.replace(/(?:\.[^.]+)?\.gz$|\.[^.]+$/i, '') })
    } catch (e) {
      toast(e.message)
    }
  }
  return { open, file, readFile, svg }
})()
function proteinPreview(data, name, pdbCode) {
  ProteinUI.open({ data, name, pdbCode })
}
acts.editProtein = () => {
  const layer = one()
  const entry = ProteinArt.fromIcon(layer)
  if (sel.length !== 1 || (!layer?.trace?.drawing && !entry))
    return toast('Select a protein icon with an editable 3D view.')
  try {
    ProteinUI.open({
      layer,
      name: layer.iconName || byId[layer.key]?.name,
      pdbCode: layer.pdbCode || entry,
    })
  } catch (e) {
    toast(e.message)
  }
}
acts.fixProtein = () => {
  try {
    const result = engine.author.edit(doc, [{ op: 'protein', ids: sel, options: { action: 'fix' } }])
    change(() => {
      doc = result.doc
      sel = result.selection
    })
    toast('Kept the current projection. Undo to restore the editable view.')
  } catch (e) {
    toast(e.message)
  }
}
