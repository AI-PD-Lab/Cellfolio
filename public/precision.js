acts.guideVisibility = () => {
  if (!doc.guides) return acts.pageGuides()
  change(() => {
    doc.guides.visible = !doc.guides.visible
  })
}

let anchorIndex = -1
function anchorPosition(b, index = anchorIndex) {
  if (index < 0) return [b.x, b.y]
  if (b.plane) return PlaneStudio.projected(b, (index % 3) * b.w / 2, Math.floor(index / 3) * b.h / 2)
  const dx = (((index % 3) - 1) * b.w) / 2,
    dy = ((Math.floor(index / 3) - 1) * b.h) / 2,
    a = ((b.rot || 0) * Math.PI) / 180
  return [
    b.x + b.w / 2 + dx * Math.cos(a) - dy * Math.sin(a),
    b.y + b.h / 2 + dx * Math.sin(a) + dy * Math.cos(a),
  ]
}
function anchorButtons() {
  const names = [
    'Top left',
    'Top center',
    'Top right',
    'Middle left',
    'Center',
    'Middle right',
    'Bottom left',
    'Bottom center',
    'Bottom right',
  ]
  return (
    '<div class="pivotRow"><div class="pivotGrid" role="group" aria-label="Transform origin">' +
    names
      .map(
        (name, i) =>
          '<button data-pivot="' +
          i +
          '" title="' +
          name +
          '" aria-label="' +
          name +
          '" aria-pressed="' +
          (anchorIndex === i) +
          '"></button>',
      )
      .join('') +
    '</div><div><b>' +
    (names[anchorIndex] || 'Transform origin') +
    '</b><br>' +
    (anchorIndex === -1 ? 'Pin a point for numeric edits.' : 'Fixed during resize and rotation.') +
    '</div><button data-pivot="-1" title="Reset origin" aria-label="Reset origin">' +
    ico('rotate-ccw') +
    '</button></div>'
  )
}
function alignmentTargets(count, target) {
  if (count <= 1) return ''
  return [
    ['first', 'First selected'],
    ['last', 'Last selected'],
  ]
    .map(
      ([k, name]) =>
        '<option value="' + k + '" ' + (target === k ? 'selected' : '') + '>' + name + '</option>',
    )
    .join('')
}
function alignmentBox(type) {
  const groups = geo.units(current())
  if (groups.length === 1 || relative === 'page') return pageBox()
  if ((relative === 'first' || relative === 'last') && typeof type === 'number') {
    const key = relative === 'first' ? sel[0] : sel.at(-1)
    return groups.find((g) => g.items.some((o) => o.id === key))
  }
  return null
}

const tagColors = ['', '#ca4653', '#dd7629', '#c69811', '#22935a', '#2382d1', '#7554d6', '#cc539a']
const tagNames = ['No tag', 'Red', 'Orange', 'Gold', 'Green', 'Blue', 'Violet', 'Pink']
let layerView = { project: null, text: '', kind: '', tag: '' }
function layerCaption(o) {
  return (
    o.layerName ||
    o.text ||
    o.iconName ||
    o.chart?.title ||
    o.table?.title ||
    (o.duplex
      ? o.duplex.single
        ? 'Single strand'
        : 'DNA · ' + o.duplex.sites + ' sites'
      : o.key
        ? nameOf(byId[o.key])
        : o.kind)
  )
}
function layerFilters(el) {
  if (layerView.project !== activeDraft) layerView = { project: activeDraft, text: '', kind: '', tag: '' }
  const picks = current().filter((o) => !o.locked && !o.hidden)
  const kinds = [...new Set(doc.things.map((o) => o.kind))].sort()
  if (!kinds.includes(layerView.kind)) layerView.kind = ''
  const tagOptions = tagNames.map((name, i) => '<option value="' + i + '">' + name + '</option>').join('')
  el.innerHTML =
    '<div class="layerTools">' +
    btn('links', 'component', 'Symbols & colors', '', 'border wide') +
    '<input id="layerSearch" type="search" aria-label="Find layers" placeholder="Find layers"><div class="plotRow"><select id="layerKind" aria-label="Filter by object type"><option value="">All types</option>' +
    kinds
      .map((k) => '<option value="' + esc(k) + '">' + esc(k[0].toUpperCase() + k.slice(1)) + '</option>')
      .join('') +
    '</select><select id="layerTag" aria-label="Filter by color tag"><option value="">All tags</option>' +
    tagOptions +
    '</select></div><div class="tagChoices">' +
    tagNames
      .map(
        (n, i) =>
          '<button title="' +
          (i ? 'Tag ' + n : 'Remove tag') +
          '" aria-label="' +
          (i ? 'Tag ' + n : 'Remove tag') +
          '" data-tag="' +
          i +
          '" ' +
          (!picks.length ? 'disabled' : '') +
          ' aria-pressed="' +
          (picks.length > 0 && picks.every((o) => (o.tag || 0) === i)) +
          '"><span style="background:' +
          (tagColors[i] || 'white') +
          '">' +
          (i ? '' : '×') +
          '</span></button>',
      )
      .join('') +
    '</div><div class="plotRow"><button id="pickLayers">Select matches</button><button id="clearLayers">Reset</button></div><small id="layerCount"></small></div>'
  const input = $('#layerSearch'),
    kind = $('#layerKind'),
    tag = $('#layerTag')
  input.value = layerView.text
  kind.value = layerView.kind
  tag.value = layerView.tag
  const objects = new Map(doc.things.map((o) => [o.id, o]))
  let shown = []
  function filter() {
    layerView.text = input.value
    layerView.kind = kind.value
    layerView.tag = tag.value
    shown = []
    for (const row of el.querySelectorAll('[data-layer-id]')) {
      const o = objects.get(row.dataset.layerId)
      const match =
        (!kind.value || kind.value === o.kind) &&
        (!tag.value ||
          Number(tag.value) === (o.tag || 0) ||
          LayerTree.path(o).some((g) => g.tag === Number(tag.value))) &&
        (
          layerCaption(o) +
          ' ' +
          (o.symbol?.name || '') +
          ' ' +
          LayerTree.path(o)
            .map((g) => g.name || '')
            .join(' ')
        )
          .toLowerCase()
          .includes(input.value.toLowerCase().trim())
      row.hidden = !match
      if (match) shown.push(o)
    }
    LayerPanel.filterBranches(el, input.value.trim() || kind.value || tag.value)
    $('#layerCount').textContent =
      shown.length + ' of ' + doc.things.length + ' layers · ' + picks.length + ' selected'
    $('#pickLayers').disabled = !shown.some((o) => !o.hidden && !o.locked)
  }
  input.oninput = kind.onchange = tag.onchange = filter
  $('#clearLayers').onclick = () => {
    input.value = kind.value = tag.value = ''
    filter()
  }
  $('#pickLayers').onclick = () => setSelection(shown.filter(LayerPanel.editable).map((o) => o.id))
  for (const b of el.querySelectorAll('[data-tag]'))
    b.onclick = () => {
      const value = +b.dataset.tag
      const scroll = el.scrollTop
      change(() =>
        picks.forEach((o) => {
          if (value) o.tag = value
          else delete o.tag
        }),
      )
      $('#list').scrollTop = scroll
    }
  return filter
}

// Preserve measurements, labels, axes and strand geometry when sharing paint.
function copyDiagramStyle(target, source) {
  function transfer(dest, origin, keys) {
    for (const k of keys) {
      if (k in origin) dest[k] = structuredClone(origin[k])
      else delete dest[k]
    }
  }
  if (source.chart && target.chart)
    transfer(target.chart, source.chart, [
      'palette',
      'colors',
      'fontSize',
      'thickness',
      'grid',
      'legend',
      'dots',
      'values',
    ])
  if (source.ribbon && target.ribbon) {
    BioBrush.repaint(target.ribbon, source.ribbon.palette)
    for (const key of ['tracks', 'pins'])
      for (const [i, t] of target.ribbon[key].entries()) {
        const s = source.ribbon[key][i]
        if (t.kind === s?.kind) transfer(t, s, ['color', 'detail', 'edge', 'width'])
      }
  }
  if (source.typeset && target.typeset)
    transfer(target.typeset, source.typeset, [
      'font',
      'case',
      'kern',
      'highlight',
      'baseline',
      'strike',
      'outline',
      'outlineWidth',
      'background',
      'border',
      'borderWidth',
      'radius',
    ])
  if (source.duplex && target.duplex)
    transfer(target.duplex, source.duplex, [
      'look',
      'bases',
      'first',
      'second',
      'colors',
      'labels',
      'weight',
    ])
}
function styleKeys(o) {
  const keys = { type: o.kind, opacity: o.opacity ?? 1 }
  if (o.tag) keys.tag = o.tag
  if (o.key) keys.artwork = o.key
  if (o.chart) keys.graph = o.chart.type
  if (o.duplex) keys.brush = o.duplex.look
  if (o.ribbon) keys.brush = o.ribbon.preset
  if (o.color && !o.noFill && !o.gradient) keys.ink = o.color.toLowerCase()
  if (o.stroke) keys.outline = o.stroke.toLowerCase()
  if (o.weight != null) keys.weight = o.weight
  if (o.kind === 'text') {
    keys.family = o.family || 'Arial'
    keys.size = round(o.fs)
  }
  return keys
}
function matchOptions(o) {
  const names = {
    type: 'Object type',
    artwork: 'Artwork',
    graph: 'Graph type',
    brush: 'DNA style',
    ink: 'Fill or text color',
    outline: 'Stroke color',
    weight: 'Stroke width',
    opacity: 'Opacity',
    family: 'Font',
    size: 'Type size',
    tag: 'Layer tag',
  }
  return (
    '<h3>Select matching</h3><select id="styleMatch" aria-label="Select matching objects"><option value="">Choose an attribute…</option>' +
    Object.entries(styleKeys(o))
      .map(
        ([key, v]) =>
          '<option value="' +
          key +
          '">' +
          names[key] +
          ' · ' +
          esc(key === 'tag' ? tagNames[v] : v) +
          '</option>',
      )
      .join('') +
    '</select>'
  )
}
function selectMatching(o, attribute) {
  const value = styleKeys(o)[attribute]
  const selected = doc.things.filter((v) => !v.hidden && !v.locked && styleKeys(v)[attribute] === value)
  setSelection([...new Set(selected.flatMap((v) => friends(v.id)))])
}
