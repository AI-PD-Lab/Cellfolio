const hasParts = (o) => !!(o && !o.duplex && !o.ribbon && (o.key || o.trace || o.vector))
function artButton(action, icon, title, label = '') {
  return (
    '<button type="button" data-do="' +
    action +
    '" aria-label="' +
    title +
    '" title="' +
    title +
    '">' +
    ico(icon) +
    label +
    '</button>'
  )
}
function artRange(key, title, min, max, value, unit = '%') {
  return (
    '<label class="artRange">' +
    title +
    '<output>' +
    value +
    unit +
    '</output><input type="range" min="' +
    min +
    '" max="' +
    max +
    '" id="' +
    key +
    '" value="' +
    value +
    '"></label>'
  )
}
const matrixArray = (m) => [m.a, m.b, m.c, m.d, m.e, m.f].map((v) => +v.toFixed(9))
const insetColor = (v) => (/^#[0-9a-f]{6}$/i.test(v) ? v : '#64748b')
const partPalette = [
  '#213757',
  '#286bb4',
  '#30a6aa',
  '#78c2aa',
  '#eeb254',
  '#df7655',
  '#c95881',
  '#876ac6',
  '#ffffff',
]
function sameParts(o, other) {
  if (!o.key || o.key !== other.key) return false
  if (!o.illustration && !other.illustration) return true
  const slots = (v) =>
    BioDesign.paint(v.key, v.illustration)
      .parts.map((p) => p.key)
      .join('|')
  return slots(o) === slots(other)
}
function partTargets() {
  const a = current()
  return a.length &&
    hasParts(a[0]) &&
    a.every((o) => !o.locked && !o.ribbon && (o === a[0] || sameParts(o, a[0])))
    ? a
    : []
}
acts.parts = async () => {
  const targets = partTargets(),
    object = targets[0]
  if (!object) return toast('Select an unlocked icon or matching copies.')
  try {
    if (object.key) await loadIcon(object.key)
    if (!doc.things.includes(object)) return
    const raw = partSource({ ...object, inkMap: undefined })
    const colors = object.key ? IconTones.model(raw, object.key) : null
    const parsed = readXML(partMarkup(colors?.families.length ? raw : partSource(object), null, true))
    const title = object.layerName || object.iconName || (object.key ? nameOf(byId[object.key]) : 'My icon')
    const matches = object.key
      ? doc.things.filter((o) => !o.locked && !o.ribbon && sameParts(o, object))
      : targets
    if (!parsed.querySelector('[data-slot]')) return toast('This artwork has no separate shapes.')
    const B = artButton
    modal(
      'Edit icon · ' + title,
      '<div class="partEditor"><section class="peLeft"><div class="peRow"><strong>Layers</strong><span id="peCount"></span></div><input id="peSearch" type="search" placeholder="Find layers" aria-label="Find layers"><div id="peList"></div><div class="peRow">' +
        B('all', 'layers', 'Select all parts', 'Select all') +
        B('same', 'pipette', 'Select matching colors', 'Same color') +
        '</div></section>' +
        '<section class="peMiddle"><div class="peRow"><div>' +
        B('undo', 'undo-2', 'Undo') +
        B('redo', 'redo-2', 'Redo') +
        '</div><div>' +
        B('out', 'minus', 'Zoom out') +
        B('fit', 'scan', 'Fit icon', 'Fit') +
        B('in', 'plus', 'Zoom in') +
        '</div></div><div id="peView"></div><div class="peHint" id="peHint"></div></section>' +
        '<section class="peRight"><div class="peRow"><strong id="peTitle">Selection</strong>' +
        B('reset', 'rotate-ccw', 'Restore selected parts') +
        '</div>' +
        '<div class="peRow peTools">' +
        B('flipx', 'flip-horizontal-2', 'Flip horizontally') +
        B('flipy', 'flip-vertical-2', 'Flip vertically') +
        B('turn', 'rotate-cw', 'Rotate 15 degrees') +
        B('hide', 'eye-off', 'Hide or show') +
        B('lock', 'lock', 'Lock or unlock') +
        '</div>' +
        '<div id="peModify"><div class="peRow"><label>Width<input id="peWidth" type="number" step="any" min=".001"></label>' +
        B('ratio', 'link', 'Lock proportions') +
        '<label>Height<input id="peHeight" type="number" min=".001" step="any"></label></div>' +
        '<button type="button" class="border wide" id="peNodes">' +
        ico('spline') +
        'Edit curve nodes</button><h4>Color overlay</h4><div class="peRow peSwatches">' +
        partPalette
          .map(
            (c) =>
              '<button type="button" data-swatch="' +
              c +
              '" title="' +
              c +
              '" style="background:' +
              c +
              '"></button>',
          )
          .join('') +
        '</div><div class="peRow"><input type="color" id="peTint" aria-label="Overlay" value="#286bb4">' +
        artRange('peStrength', 'Strength', 0, 100, 75) +
        B('untint', 'x', 'Clear overlay') +
        '</div>' +
        artRange('peShade', 'Shade', -100, 150, 0) +
        artRange('peSaturation', 'Saturation', 0, 250, 100) +
        artRange('peOpacity', 'Opacity', 0, 100, 100) +
        '<h4>Fill and border</h4><div class="peRow"><input type="color" id="peFill" aria-label="Fill color"><select id="peMode" aria-label="Fill type"><option value="original">Original fill</option><option value="solid">Solid fill</option><option value="linear">Linear gradient</option><option value="radial">Radial gradient</option><option value="none">No fill</option></select><input id="peEnd" value="#f2f6ff" aria-label="Gradient end" type="color" hidden></div>' +
        '<div class="peRow"><input type="color" id="peStroke" aria-label="Border color"><input id="peWeight" aria-label="Border width" type="number" title="Border width" step="any" min="0" max="500"><select id="peDash" aria-label="Border style"><option value="solid">Solid</option><option value="dash">Dash</option><option value="dots">Dots</option><option value="none">None</option></select></div><label id="peRename">Layer name<input id="peName" maxlength="70"></label></div></section></div>' +
        '<div class="peBottom"><button type="button" class="border" id="peSeparate" title="Move the selected parts onto a separate canvas layer">Separate to canvas</button><button type="button" class="border" id="peCopy" title="Copy the selection to its own editable layer">Copy to canvas</button><button id="peReset" type="button">Reset icon</button><button type="button" id="peSave">' +
        ico('bookmark-plus') +
        'Save to My icons</button><label ' +
        (matches.length === targets.length ? 'hidden' : '') +
        '><input type="checkbox" id="peBatch"> All matching icons (' +
        matches.length +
        ')</label><button type="button" data-a="close">Cancel</button><button class="primary" type="button" id="peApply">Apply changes</button></div>',
    )
    const el = $('.partEditor'),
      view = $('#peView'),
      list = $('#peList'),
      root = view.attachShadow({ mode: 'open' })
    const svg = document.importNode(parsed, true)
    svg.querySelectorAll('script,foreignObject,animate,animateTransform,set').forEach((n) => n.remove())
    for (const n of [svg, ...svg.querySelectorAll('*')]) {
      for (const a of [...n.attributes]) {
        if (
          /^on/i.test(a.localName) ||
          (a.localName === 'href' && !/^(#|data:image\/(png|jpeg|webp);base64,)/i.test(a.value))
        )
          n.removeAttributeNode(a)
      }
    }
    const original = svg.viewBox.baseVal
    const box = {
      x: original.x,
      y: original.y,
      w: original.width || parseFloat(svg.getAttribute('width')),
      h: original.height || parseFloat(svg.getAttribute('height')),
    }
    if (!box.w || !box.h) throw Error('Missing icon dimensions')
    svg.style.cssText += ';display:block;width:100%;height:100%;cursor:default;touch-action:none'
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet')
    root.append(svg)
    const overlay = document.createElementNS(svgNS, 'g'),
      defs = document.createElementNS(svgNS, 'defs')
    svg.append(defs, overlay)
    const hex = (css) => {
      const rgb = css.match(/^rgba?\((\d+), (\d+), (\d+)/)
      return rgb
        ? '#' +
            rgb
              .slice(1)
              .map((v) => (+v).toString(16).padStart(2, '0'))
              .join('')
        : '#8c99bb'
    }
    const parts = [...svg.querySelectorAll('[data-slot]')].map((n, i) => {
      const cs = getComputedStyle(n),
        fill = cs.fill,
        stroke = cs.stroke
      const color = (fill === 'none' ? stroke : fill) || 'none'
      const label =
        n.getAttribute('data-name') ||
        n.getAttribute('inkscape:label') ||
        ({
          path: 'Curve',
          rect: 'Rectangle',
          circle: 'Circle',
          ellipse: 'Ellipse',
          use: 'Symbol',
          image: 'Image',
          text: 'Label',
        }[n.localName] || 'Shape') +
          ' ' +
          (i + 1)
      return {
        i,
        n,
        d: n.localName === 'path' ? n.getAttribute('d') : null,
        label,
        fill,
        stroke,
        ink: hex(color),
        border: hex(stroke).toUpperCase(),
        weight: parseFloat(cs.strokeWidth),
        color,
        style: n.getAttribute('style') || '',
        transform: n.getAttribute('transform') || '',
      }
    })
    const ids = parts.map((p) => p.i)
    let inkMap = clone(object.inkMap || {}),
      tones,
      picker,
      sets = PartSets.restrict(object.partSets, ids.length),
      edits = clone(object.parts || {}),
      selected = [],
      past = [],
      future = [],
      zoom = 1,
      center = [box.x + box.w / 2, box.y + box.h / 2],
      gesture,
      ratio = true,
      selBox,
      live
    const patch = (i) => edits[i] || {},
      editable = (i) => !patch(i).locked
    const name = (i) => patch(i).name || parts[i].label
    const groups = [],
      seen = new Set()
    for (const g of svg.querySelectorAll('g[data-name]')) {
      const members = [...g.querySelectorAll('[data-slot]')].map((n) => +n.dataset.slot)
      if (!members.length) continue
      const row = {
        label: g.getAttribute('data-name'),
        members,
        depth: g.parentNode.closest('g[data-name]') ? 1 : 0,
      }
      if (!row.depth)
        for (const i of members) {
          parts[i].group = row
          seen.add(i)
        }
      groups.push(row)
    }
    const structure = object.key && IconTones.structure(object.key, ids.length)
    if (structure) {
      for (const row of structure.groups) {
        groups.push(row)
        for (const i of row.members) {
          parts[i].label = structure.names[i]
          parts[i].group = row
          seen.add(i)
        }
      }
    }
    const loose = ids.filter((i) => !seen.has(i))
    if (loose.length > 18) {
      const colors = new Map()
      for (const i of loose) {
        const key = parts[i].color
        if (!colors.has(key)) colors.set(key, [])
        colors.get(key).push(i)
      }
      for (const members of colors.values())
        if (members.length > 1) {
          groups.push({
            members,
            label: (object.trace || byId[object.key]?.pdb ? 'Segments ' : 'Color ') + (groups.length + 1),
            depth: 0,
          })
          members.forEach((i) => seen.add(i))
        }
    }
    const baseRows = [...groups, ...ids.map((i) => ({ i, members: [i] }))]
    let rows = baseRows
    const btn = (k) => el.querySelector('[data-do="' + k + '"]')
    const chosen = () => selected.filter(editable)
    const groupFor = () => {
      const set = new Set(selected)
      return [...(picker?.saved() || []), ...groups].find(
        (g) => g.members.length === set.size && g.members.every((i) => set.has(i)),
      )
    }
    let page = 0,
      expanded = false
    function renderList(reveal = false) {
      rows = [...(picker?.saved() || []), ...baseRows]
      const q = $('#peSearch').value.toLowerCase(),
        selectedSet = new Set(selected)
      let lines = rows.filter((r) =>
        q ? (r.label || name(r.i)).toLowerCase().includes(q) : r.label || expanded || !seen.has(r.i),
      )
      const picked = lines.findIndex(
        (r) => r.members.length === selected.length && r.members.every((i) => selectedSet.has(i)),
      )
      if (reveal && picked >= 0) page = Math.floor(picked / 80)
      page = Math.min(page, Math.max(0, Math.ceil(lines.length / 80) - 1))
      const old = list.scrollTop
      list.innerHTML =
        (groups.length && !q
          ? '<button type="button" id="peExpand">' +
            (expanded ? '− Hide individual shapes' : '+ Show individual shapes') +
            '</button>'
          : '') +
        lines
          .slice(page * 80, page * 80 + 80)
          .map((r) => {
            const i = r.members[0],
              p = patch(i),
              c = p.tint || p.fill || parts[i].ink
            const active = r.members.every((k) => selectedSet.has(k)),
              hidden = r.members.every((k) => patch(k).hidden),
              locked = r.members.every((k) => patch(k).locked)
            return (
              '<div class="peLayer' +
              (r.saved ? ' peSaved' : '') +
              (active ? ' chosen' : '') +
              '" data-row="' +
              rows.indexOf(r) +
              '" style="padding-left:' +
              (6 + 10 * (r.depth || 0)) +
              'px"><button type="button" class="pePick" title="' +
              esc(r.label || name(i)) +
              '">' +
              (r.saved ? ico('bookmark') : '') +
              '<i style="background:' +
              insetColor(c) +
              '"></i><span>' +
              esc(r.label || name(i)) +
              '</span>' +
              (r.members.length > 1 ? '<small>' + r.members.length + '</small>' : '') +
              '</button><button type="button" data-op="hidden" title="' +
              (hidden ? 'Show' : 'Hide') +
              '">' +
              ico(hidden ? 'eye-off' : 'eye') +
              '</button><button type="button" data-op="locked" title="' +
              (locked ? 'Unlock' : 'Lock') +
              '">' +
              ico(locked ? 'lock' : 'lock-open') +
              '</button></div>'
            )
          })
          .join('') +
        (lines.length > 80
          ? '<div class="peRow"><button type="button" data-page="-1">‹</button>' +
            (page + 1) +
            ' / ' +
            Math.ceil(lines.length / 80) +
            '<button type="button" data-page="1">›</button></div>'
          : '')
      icons()
      list.scrollTop = old
      if (reveal) list.querySelector('.chosen')?.scrollIntoView({ block: 'nearest' })
    }
    function draw(indices = ids) {
      for (const i of indices) {
        const a = parts[i],
          p = patch(i),
          token = 'cf-paint-' + i
        if (a.d) a.n.setAttribute('d', p.d || a.d)
        a.n.setAttribute('style', a.style + ';' + partStyle(p, token))
        if (p.matrix || a.transform)
          a.n.setAttribute(
            'transform',
            (p.matrix ? 'matrix(' + p.matrix.join(' ') + ') ' : '') + a.transform,
          )
        else a.n.removeAttribute('transform')
      }
      defs.innerHTML = Object.entries(edits)
        .map(
          ([id, p]) =>
            (p.ramp ? paintRamp(p, 'cf-paint-' + id) : '') +
            (p.tint ? tintFilter(p, 'cf-paint-' + id) : ''),
        )
        .join('')
    }
    function bounds(indices) {
      let x = Infinity,
        y = Infinity,
        x2 = -Infinity,
        y2 = -Infinity
      const inv = DOMMatrix.fromMatrix(svg.getScreenCTM()).inverse()
      for (const i of indices) {
        if (patch(i).hidden) continue
        const n = parts[i].n,
          b = n.getBBox(),
          m = inv.multiply(n.getScreenCTM())
        for (const u of [b.x, b.x + b.width])
          for (const v of [b.y, b.y + b.height]) {
            const p = m.transformPoint({ x: u, y: v })
            x = Math.min(x, p.x)
            y = Math.min(y, p.y)
            x2 = Math.max(x2, p.x)
            y2 = Math.max(y2, p.y)
          }
      }
      return isFinite(x + y + x2 + y2) ? { x, y, w: x2 - x, h: y2 - y } : null
    }
    function handles() {
      const b = (selBox = bounds(chosen()))
      overlay.replaceChildren()
      if (!b || tones?.enabled) return
      const k = 1 / svg.getScreenCTM().a,
        cx = b.x + b.w / 2
      overlay.innerHTML =
        '<g fill="none" stroke="#6747df" stroke-width="' +
        1.6 * k +
        '" pointer-events="none"><rect x="' +
        b.x +
        '" y="' +
        b.y +
        '" width="' +
        b.w +
        '" height="' +
        b.h +
        '"/><path d="M' +
        cx +
        ' ' +
        b.y +
        'v' +
        -22 * k +
        '"/>' +
        [
          [b.x, b.y],
          [b.x + b.w, b.y],
          [b.x + b.w, b.y + b.h],
          [b.x, b.y + b.h],
          [cx, b.y - 22 * k],
        ]
          .map(
            ([x, y], j) =>
              '<circle data-grip="' +
              j +
              '" pointer-events="all" cx="' +
              x +
              '" cy="' +
              y +
              '" r="' +
              5.2 * k +
              '" fill="white" style="cursor:' +
              (j === 4 ? 'grab' : j % 2 ? 'nesw-resize' : 'nwse-resize') +
              '"/>',
          )
          .join('') +
        '</g>'
    }
    function update(reveal = false) {
      handles()
      const i = chosen()[0] ?? selected[0],
        a = parts[i],
        p = patch(i)
      $('#peTitle').textContent =
        groupFor()?.label || (selected.length === 1 ? name(i) : selected.length + ' parts')
      $('#peCount').textContent = parts.length + ' shapes'
      $('#peHint').textContent = !selected.length
        ? 'Click a part to edit it. Shift-click to select more.'
        : !chosen().length
          ? 'Unlock this selection to edit it.'
          : 'Drag to move or resize. Double-click for an individual shape.'
      $('#peSeparate').hidden =
        tones?.enabled || object.kind === 'strand' || targets.length > 1 || ids.length < 2
      const marked = new Set(selected)
      $('#peCopy').hidden = $('#peSeparate').hidden
      $('#peCopy').disabled = !selBox || doc.things.length >= 1500
      $('#peSeparate').disabled =
        !selBox || !ids.some((i) => !marked.has(i) && !patch(i).hidden) || doc.things.length >= 1500
      if (
        selBox &&
        (selBox.x < box.x ||
          selBox.y < box.y ||
          selBox.x + selBox.w > box.x + box.w ||
          selBox.y + selBox.h > box.y + box.h)
      )
        $('#peHint').textContent =
          'Parts outside the original icon bounds may be clipped. Move them in or separate them first.'
      $('#peModify').hidden = !chosen().length
      btn('undo').disabled = !past.length
      btn('redo').disabled = !future.length
      btn('ratio').classList.toggle('on', ratio)
      for (const k of ['flipx', 'flipy', 'turn']) btn(k).disabled = !selBox
      if (a) {
        $('#peNodes').hidden = selected.length !== 1 || !a.d || p.hidden
        $('#peRename').hidden = selected.length !== 1
        $('#peName').value = name(i)
        $('#peWidth').value = selBox ? +selBox.w.toFixed(3) : ''
        $('#peHeight').value = selBox ? +selBox.h.toFixed(3) : ''
        $('#peWidth').disabled = !selBox?.w
        $('#peHeight').disabled = !selBox?.h
        $('#peFill').value = insetColor(p.fill || a.ink)
        $('#peMode').value = p.ramp || (!p.fill ? 'original' : p.fill === 'none' ? 'none' : 'solid')
        $('#peEnd').value = p.end || '#f1f5ff'
        $('#peEnd').hidden = !p.ramp
        $('#peTint').value = p.tint || '#286bb4'
        $('#peStroke').value = insetColor(p.stroke || a.border)
        $('#peWeight').value = p.weight ?? ((p.stroke || a.stroke) === 'none' ? 0 : a.weight)
        $('#peDash').value = (p.stroke || a.stroke) === 'none' ? 'none' : p.dash || 'solid'
        for (const [key, value] of Object.entries({
          peStrength: p.strength ?? 75,
          peOpacity: Math.round((p.opacity ?? 1) * 100),
          peShade: p.shade ?? 0,
          peSaturation: p.saturation ?? 100,
        })) {
          const input = $('#' + key)
          input.value = value
          input.previousElementSibling.value = value + '%'
        }
      }
      picker?.update()
      if (tones?.enabled) tones.refresh()
      else renderList(reveal)
    }
    function remember() {
      past.push(clone({ edits, inkMap, sets, tones: tones?.snapshot() }))
      if (past.length > 32) past.shift()
      future = []
    }
    function undo(redo = false) {
      const from = redo ? future : past
      if (!from.length) return
      ;(redo ? past : future).push({ edits, inkMap, sets, tones: tones?.snapshot() })
      const state = from.pop()
      ;({ edits, inkMap, sets } = state)
      picker?.close()
      live = false
      tones?.restore(state.tones)
      tones?.base(inkMap)
      draw()
      update()
    }
    function select(indices, add = false, reveal = false) {
      const set = new Set(selected),
        subtract = indices.every((i) => set.has(i))
      if (add) for (const i of indices) subtract ? set.delete(i) : set.add(i)
      selected = add ? [...set] : indices.slice()
      update(reveal)
    }
    function modify(indices, fn, stream = false) {
      if (!indices.length) return
      if (!stream || !live) remember()
      live = stream
      for (const i of indices) {
        const p = { ...patch(i) }
        fn(p, i)
        for (const k in p) if (p[k] == null) delete p[k]
        if (Object.keys(p).length) edits[i] = p
        else delete edits[i]
      }
      draw(indices)
      if (!stream) update()
    }
    function toggle(indices, key) {
      if (key !== 'locked') indices = indices.filter(editable)
      const value = !indices.every((i) => patch(i)[key])
      modify(indices, (p) => (p[key] = value || undefined))
    }
    function pose(indices) {
      const root = DOMMatrix.fromMatrix(svg.getScreenCTM()).inverse()
      return new Map(
        indices.map((i) => {
          const n = parts[i].n
          const frame = root.multiply(n.parentNode.getScreenCTM())
          return [i, { frame, m: new DOMMatrix(patch(i).matrix) }]
        }),
      )
    }
    function move(map, t) {
      for (const [i, { frame, m }] of map) {
        const matrix = matrixArray(frame.inverse().multiply(t).multiply(frame).multiply(m))
        if (!matrix.every((n) => isFinite(n) && Math.abs(n) < 1e9)) continue
        edits[i] = { ...patch(i), matrix }
        parts[i].n.setAttribute('transform', 'matrix(' + matrix.join(' ') + ') ' + parts[i].transform)
      }
      handles()
    }
    function transform(x, y, turn = 0, dx = 0, dy = 0) {
      if (!selBox) return
      const { x: a, y: b, w, h } = selBox,
        c = a + w / 2,
        d = b + h / 2
      remember()
      move(
        pose(chosen()),
        new DOMMatrix()
          .translate(c + dx, d + dy)
          .rotate(turn)
          .scale(x, y)
          .translate(-c, -d),
      )
      update()
    }
    function fitPart() {
      const w = (box.w * 1.16) / zoom,
        h = (box.h * 1.16) / zoom
      svg.setAttribute('viewBox', [center[0] - w / 2, center[1] - h / 2, w, h].join(' '))
      handles()
    }
    const loc = (e) =>
      DOMMatrix.fromMatrix(svg.getScreenCTM()).inverse().transformPoint({ x: e.clientX, y: e.clientY })
    function magnify(r, p) {
      const next = Math.max(0.5, Math.min(16, zoom * r))
      if (p) center = [p.x + ((center[0] - p.x) * zoom) / next, p.y + ((center[1] - p.y) * zoom) / next]
      zoom = next
      fitPart()
    }
    const multi = (e) => e.shiftKey || e.ctrlKey || e.metaKey || e.altKey
    svg.onwheel = (e) => {
      e.preventDefault()
      magnify(Math.exp(-e.deltaY * 0.002), loc(e))
    }
    let last
    svg.onpointerdown = (e) => {
      const n = e.target.closest('[data-slot]'),
        grip = e.target.dataset.grip
      if (e.button !== 0 && e.button !== 1) return
      const p = loc(e)
      let collapse
      if (grip == null && n && e.button === 0) {
        const i = +n.dataset.slot,
          detail = !multi(e) && last?.i === i && performance.now() - last.time < 420
        last = { i, time: performance.now() }
        if (tones?.enabled) {
          e.preventDefault()
          tones.pick(i, detail)
          return
        }
        const individual = detail || picker.single
        if (picker.single && !multi(e) && selected.length > 1 && selected.includes(i) && editable(i))
          collapse = i
        else if (individual || multi(e) || !selected.includes(i)) {
          if (individual) expanded = true
          select(
            individual ? [i] : picker.direct(i)?.members || parts[i].group?.members || [i],
            multi(e),
            true,
          )
        }
        if (multi(e) || !editable(i)) return
      }
      const pan = e.button === 1 || (!n && grip == null)
      if ((!selBox || tones?.enabled) && !pan) return
      gesture = {
        p,
        pan,
        grip,
        collapse,
        selBox,
        active: pose(chosen()),
        start: [e.clientX, e.clientY],
        center,
      }
      svg.setPointerCapture(e.pointerId)
      e.preventDefault()
    }
    svg.onpointermove = (e) => {
      const g = gesture
      if (!g) return
      const dx = e.clientX - g.start[0],
        dy = e.clientY - g.start[1]
      if (g.pan) {
        const s = svg.getScreenCTM().a
        center = [g.center[0] - dx / s, g.center[1] - dy / s]
        fitPart()
        return
      }
      if (!g.changed) {
        if (Math.hypot(dx, dy) < 2) return
        remember()
        g.changed = true
        last = null
      }
      const { x, y, w, h } = g.selBox,
        u = x + w / 2,
        v = y + h / 2,
        p = loc(e),
        a = g.p
      let t = new DOMMatrix()
      if (g.grip === '4') {
        const angle = ((Math.atan2(p.y - v, p.x - u) - Math.atan2(a.y - v, a.x - u)) * 180) / Math.PI
        t = t
          .translate(u, v)
          .rotate(e.shiftKey ? Math.round(angle / 15) * 15 : angle)
          .translate(-u, -v)
      } else if (g.grip != null) {
        const left = [0, 3].includes(+g.grip),
          top = +g.grip < 2
        const ox = left ? x + w : x,
          oy = top ? y + h : y
        let sx = w ? Math.max(0.01, 1 + ((p.x - a.x) * (left ? -1 : 1)) / w) : 1,
          sy = h ? Math.max(0.01, 1 + ((p.y - a.y) * (top ? -1 : 1)) / h) : 1
        if (ratio !== e.shiftKey) sx = sy = Math.abs(sx - 1) > Math.abs(sy - 1) ? sx : sy
        t = t.translate(ox, oy).scale(sx, sy).translate(-ox, -oy)
      } else t = t.translate(p.x - a.x, p.y - a.y)
      move(g.active, t)
    }
    svg.onpointerup = svg.onpointercancel = (e) => {
      if (!gesture) return
      const { changed, collapse } = gesture
      gesture = null
      if (e.type === 'pointerup' && !changed && collapse != null) select([collapse], false, true)
      else update()
    }
    $('#peSearch').oninput = () => {
      page = 0
      renderList()
    }
    list.onclick = (e) => {
      const b = e.target.closest('button')
      if (!b) return
      if (b.id === 'peExpand') {
        expanded = !expanded
        page = 0
        return renderList()
      }
      if (b.dataset.page) {
        page += +b.dataset.page
        list.scrollTop = 0
        return renderList()
      }
      const r = rows[+b.closest('.peLayer').dataset.row]
      if (b.dataset.op) toggle(r.members, b.dataset.op)
      else select(r.members, multi(e))
    }
    const commands = {
      undo: () => undo(),
      redo: () => undo(true),
      all: () => select(ids),
      same: () => {
        const i = selected[0]
        if (i != null) {
          const tone = (j) =>
            (
              patch(j).fill || (parts[j].color.startsWith('url(') ? parts[j].color : parts[j].ink)
            ).toUpperCase()
          select(ids.filter((j) => tone(j) === tone(i)))
        }
      },
      fit: () => {
        zoom = 1
        center = [box.x + box.w / 2, box.y + box.h / 2]
        fitPart()
      },
      in: () => magnify(1.35, selBox && { x: selBox.x + selBox.w / 2, y: selBox.y + selBox.h / 2 }),
      out: () => magnify(1 / 1.35),
      flipx: () => transform(-1, 1),
      flipy: () => transform(1, -1),
      turn: () => transform(1, 1, 15),
      ratio: () => {
        ratio = !ratio
        update()
      },
      hide: () => toggle(chosen(), 'hidden'),
      lock: () => toggle(selected, 'locked'),
      reset: () => {
        remember()
        for (const i of chosen()) delete edits[i]
        draw()
        update()
      },
      untint: () =>
        modify(chosen(), (p) => {
          delete p.tint
          delete p.strength
        }),
    }
    el.onclick = (e) => {
      const b = e.target.closest('button')
      if (b?.dataset.do) commands[b.dataset.do]()
      if (b?.dataset.swatch)
        modify(chosen(), (p) => {
          p.tint = b.dataset.swatch
          p.strength = +$('#peStrength').value
        })
    }
    function settings(input, stream) {
      const s = input.value,
        num = Number(s),
        k = input.id
      if (!input.checkValidity() || (s === '' && k !== 'peName')) return
      if (k === 'peWidth' || k === 'peHeight') {
        if (!selBox) return
        const width = k === 'peWidth',
          r = num / (width ? selBox.w : selBox.h)
        if (isFinite(r) && r > 0) transform(width || ratio ? r : 1, !width || ratio ? r : 1)
        return
      }
      if (input.type === 'range') input.previousElementSibling.value = s + '%'
      modify(
        chosen(),
        (p) => {
          if (k === 'peTint' || k === 'peStrength') {
            p.tint = $('#peTint').value
            p.strength = +$('#peStrength').value
          }
          if (k === 'peShade') p.shade = num
          if (k === 'peSaturation') p.saturation = num
          if (k === 'peOpacity') p.opacity = num / 100
          if (k === 'peName') p.name = s
          if (['peFill', 'peMode', 'peEnd'].includes(k)) {
            let mode = $('#peMode').value
            if (k === 'peFill' && ['none', 'original'].includes(mode)) mode = $('#peMode').value = 'solid'
            delete p.fill
            delete p.ramp
            delete p.end
            if (mode !== 'original') p.fill = mode === 'none' ? 'none' : $('#peFill').value
            if (mode === 'radial' || mode === 'linear') {
              p.ramp = mode
              p.end = $('#peEnd').value
            }
          }
          if (['peStroke', 'peWeight', 'peDash'].includes(k)) {
            if ((k === 'peDash' && s === 'none') || (k === 'peWeight' && !num)) {
              p.stroke = 'none'
              delete p.weight
              delete p.dash
            } else {
              p.stroke = $('#peStroke').value
              p.weight = +$('#peWeight').value || 1
              p.dash = $('#peDash').value === 'none' ? 'solid' : $('#peDash').value
            }
          }
        },
        stream,
      )
    }
    $('#peModify').oninput = (e) => {
      if (['range', 'color'].includes(e.target.type)) settings(e.target, true)
    }
    $('#peModify').onchange = (e) => {
      if (!live) settings(e.target, false)
      live = false
      update()
    }
    $('#peNodes').onclick = () => {
      const i = selected[0],
        a = parts[i],
        n = a.n
      const transform = DOMMatrix.fromMatrix(svg.getScreenCTM()).inverse().multiply(n.getScreenCTM())
      const inverse = transform.inverse()
      if (!Number.isFinite(inverse.a)) return
      const form = el.parentElement
      const v = clone(edits)
      v[i] = { ...v[i], hidden: true }
      const background =
        '<svg xmlns="http://www.w3.org/2000/svg"><image preserveAspectRatio="none" x="' +
        box.x +
        '" y="' +
        box.y +
        '" width="' +
        box.w +
        '" height="' +
        box.h +
        '" href="' +
        esc(partURI({ ...object, inkMap, parts: v })) +
        '"/></svg>'
      const base = item('path', 0, 0, 1, 1, {
        d: n.getAttribute('d'),
        matrix: matrixArray(transform),
        color: a.ink,
        noFill: a.fill === 'none',
        stroke: a.stroke === 'none' ? undefined : a.border,
        weight: a.weight || 1,
      })
      const restore = () => {
        dialog.replaceChildren(form)
        if (!dialog.open) dialog.showModal()
        draw()
        update()
      }
      try {
        const opened = nodeEditor(base, {
          background,
          commit: (shape) => {
            const s = curveScope()
            shape.transform(new s.Matrix(...matrixArray(inverse)))
            remember()
            edits[i] = { ...patch(i), d: shape.pathData }
          },
        })
        if (opened) dialog.addEventListener('close', restore, { once: true })
      } catch (e) {
        restore()
        $('#peHint').textContent = e.message
      }
    }
    $('#peReset').onclick = () => {
      remember()
      edits = {}
      inkMap = {}
      sets = []
      picker.close()
      tones?.reset()
      tones?.base(inkMap)
      draw()
      update()
    }
    el.parentElement.onsubmit = (e) => e.preventDefault()
    el.parentElement.onkeydown = (e) => {
      if (e.target.matches('input:not([type=range]),select')) return
      const key = e.key.toLowerCase(),
        step = (e.shiftKey ? 10 : 1) / svg.getScreenCTM().a
      if ((e.metaKey || e.ctrlKey) && key === 'z') undo(e.shiftKey)
      else if (tones?.enabled || e.target.matches('input[type=range]')) return
      else if ((e.metaKey || e.ctrlKey) && key === 'a') select(ids)
      else if (['delete', 'backspace'].includes(key)) modify(chosen(), (p) => (p.hidden = true))
      else if (key.startsWith('arrow'))
        transform(
          1,
          1,
          0,
          (key === 'arrowright' ? 1 : key === 'arrowleft' ? -1 : 0) * step,
          (key === 'arrowdown' ? 1 : key === 'arrowup' ? -1 : 0) * step,
        )
      else return
      e.preventDefault()
    }
    const checked = () =>
      engine.validate({ ...doc, things: [{ ...object, inkMap, partSets: sets, parts: edits }] }).things[0]
        .parts
    const initialColors = clone(object.inkMap || {})
    function applyColors(o) {
      if (!object.key) return
      const before = initialColors
      const next = { ...o.inkMap }
      for (const c of new Set([...Object.keys(before), ...Object.keys(inkMap)])) {
        if (inkMap[c] === before[c]) continue
        if (inkMap[c]) next[c] = inkMap[c]
        else delete next[c]
      }
      if (Object.keys(next).length) o.inkMap = next
      else delete o.inkMap
    }
    const setChanges = (o) => {
      if (o === object) return sets
      const prior = new Map((object.partSets || []).map((t) => [t.name.toLowerCase(), t]))
      const next = new Map((o.partSets || []).map((t) => [t.name.toLowerCase(), t]))
      const after = new Map(sets.map((t) => [t.name.toLowerCase(), t]))
      for (const [k, v] of prior)
        if (!after.has(k) && JSON.stringify(next.get(k)) === JSON.stringify(v)) next.delete(k)
      for (const [k, v] of after) if (JSON.stringify(prior.get(k)) !== JSON.stringify(v)) next.set(k, v)
      return PartSets.validate([...next.values()], ids.length)
    }
    function separate(keep) {
      const marked = chosen().filter((i) => !patch(i).hidden)
      if (!selBox || !marked.length || doc.things.length >= 1500) return
      const instance = { ...object, parts: checked() }
      PartSets.assign(instance, sets)
      const { copy: split, rest } = PartSets.extract(
        instance,
        marked,
        ids.length,
        keep,
        id(),
        groupFor()?.label || name(marked[0]).slice(0, 70),
      )
      // A tight, reversible crop keeps the detached part easy to pick and avoids
      // covering the original with a transparent hit area.
      if (!object.crop && !object.skew) {
        const margin = Math.max(box.w, box.h) * 0.025
        const x = Math.max(0, (selBox.x - box.x - margin) / box.w),
          y = Math.max(0, (selBox.y - box.y - margin) / box.h)
        const w = Math.min(1, (selBox.x + selBox.w - box.x + margin) / box.w) - x,
          h = Math.min(1, (selBox.y + selBox.h - box.y + margin) / box.h) - y
        if (w > 0.0001 && h > 0.0001)
          Object.assign(
            split,
            cropResult(object, {
              shape: 'rect',
              x: object.flip ? Math.max(0, 1 - w - x) : x,
              y: object.flipY ? Math.max(0, 1 - h - y) : y,
              w,
              h,
            }),
          )
      }
      change(() => {
        applyColors(split)
        applyColors(object)
        PartSets.assign(object, sets)
        object.parts = keep ? instance.parts : rest
        if (keep) {
          split.x += 18
          split.y += 18
        }
        doc.things.splice(doc.things.indexOf(object) + 1, 0, split)
        sel = [split.id]
      })
      dialog.close()
    }

    $('#peCopy').onclick = () => separate(true)
    $('#peSeparate').onclick = () => separate(false)
    $('#peApply').onclick = () => {
      const batch = $('#peBatch').checked ? matches : targets
      const result = checked()
      let perObject
      try {
        perObject = new Map(batch.map((o) => [o, setChanges(o)]))
      } catch (e) {
        $('#peHint').textContent = e.message
        return
      }
      change(() => {
        for (const o of batch) {
          PartSets.assign(o, perObject.get(o))
          if (o === object || !IconTones.locked(o.parts)) applyColors(o)
          if (o === object) {
            o.parts = result
            continue
          }
          const copy = clone(o.parts || {})
          for (const i of ids)
            if (JSON.stringify(patch(i)) !== JSON.stringify(objectBefore[i] || {})) {
              const before = objectBefore[i] || {},
                next = result?.[i] || {}
              if (copy[i]?.locked) continue
              const part = { ...copy[i] }
              for (const field of new Set([...Object.keys(before), ...Object.keys(next)])) {
                if (JSON.stringify(before[field]) === JSON.stringify(next[field])) continue
                if (next[field] === undefined) delete part[field]
                else part[field] = clone(next[field])
              }
              if (next.fill && !next.ramp && before.fill !== next.fill) {
                delete part.ramp
                delete part.end
              }
              if (Object.keys(part).length) copy[i] = part
              else delete copy[i]
            }
          o.parts = Object.keys(copy).length ? copy : undefined
        }
      })
      dialog.close()
    }
    const objectBefore = clone(object.parts || {})
    $('#peSave').onclick = async () => {
      try {
        const instance = { ...object, inkMap, parts: checked() }
        const entry = {
          id: id(),
          name: title + ' copy',
          created: Date.now(),
          w: box.w,
          h: box.h,
          src: partURI(instance),
          editable: {
            key: object.key,
            illustration: object.illustration,
            inkMap: Object.keys(inkMap).length ? inkMap : undefined,
            trace: object.trace,
            vector: object.vector,
            pdbCode: object.pdbCode,
            src: object.src,
            parts: instance.parts,
            partSets: sets.length ? clone(sets) : undefined,
          },
        }
        await personalStore('put', entry)
        if (panel === 'personal') panelUI()
        $('#peHint').textContent = 'Saved an editable copy in My icons.'
      } catch {
        toast('Could not save this icon. Check available storage.')
      }
    }
    picker = PartSetsUI.create({
      el,
      svg,
      overlay,
      parts,
      list,
      loc,
      fit: fitPart,
      select,
      bounds,
      refresh: update,
      sets: () => sets,
      selection: () => selected,
      setSets: (next) => {
        remember()
        sets = next
      },
      colors: () => tones?.enabled,
      visible: () => !!selBox,
      expand: () => {
        expanded = true
      },
      row: (i) => rows[i],
      center: () => center,
      setCenter: (v) => {
        center = v
      },
      hidden: (i) => !!patch(i).hidden,
    })
    tones = IconTonesUI.create({
      el,
      svg,
      parts,
      model: colors,
      edits: () => edits,
      map: () => inkMap,
      update,
      preview: (map) => {
        tones.base(map)
        draw()
      },
      set(next, stream) {
        if (!stream || !live) remember()
        live = stream
        inkMap = next
        tones.base(inkMap)
        draw()
        btn('undo').disabled = !past.length
        btn('redo').disabled = !future.length
      },
      end() {
        live = false
      },
    })
    if (Object.keys(inkMap).length) tones?.base(inkMap)
    draw()
    fitPart()
    select(groups.find((g) => g.label === 'Nucleus')?.members || groups[0]?.members || [ids.at(-1)])
  } catch (e) {
    if ($('#peView')) dialog.close()
    toast('Cannot separate this drawing. ' + e.message)
    console.warn(e)
  }
}
