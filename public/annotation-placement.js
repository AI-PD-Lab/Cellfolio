// Choose which visible image annotations become standalone figure objects.
function placeAnnotationLayers(ui, data, target, keep, submit, initial = {}) {
  const im = data.images[data.image]
  const items = data.overlayItems || []
  const choices = items.filter((o) => o.canSeparate && o.onPlane)
  if (!choices.length) throw Error('Draw or show an annotation on the displayed plane first.')
  const { group, indices } = AnnotationLayers.options({ group: initial.group, indices: initial.indices })
  const numbers =
    indices === 'last' ? [im.overlays] : indices ? RegionSeries.parse(indices, im.overlays) : []
  const chosen = new Set(numbers)
  if (!numbers || numbers.some((n) => !choices.some((o) => o.number === n)))
    throw Error('Choose a visible annotation from the list on this plane.')
  const tags = {
    rect: 'Rectangle',
    oval: 'Ellipse',
    text: 'Caption',
    line: 'Line',
    point: 'Points',
    polygon: 'Polygon',
    mask: 'Mask',
    polyline: 'Path',
    strokes: 'Strokes',
    freehand: 'Freehand',
    arrow: 'Arrow',
    time_stamp: 'Time stamp',
    scalebar: 'Scale bar',
    calibration_bar: 'Color scale',
    'cellfolio.markers.v1': 'Measurement marks',
  }
  const position = ['c', 'z', 't'].map((k) => k.toUpperCase() + ' ' + (im.display[k] + 1)).join('  ·  ')
  let reason = ''
  if (target) {
    try {
      AnnotationLayers.eligible(target)
    } catch (e) {
      reason = e.message
    }
  }
  const row = (o) => {
    const selected = o.canSeparate && o.onPlane,
      type = tags[o.type] || 'Pixels'
    const title = o.name || o.text || type,
      detail = o.hidden ? 'Hidden' : !o.onPlane ? 'Other plane' : !o.canSeparate ? 'Stays in image' : type
    const color = /^#[0-9a-f]{6}$/i.test(o.color) ? o.color : '#777d97'
    return (
      '<label title="' +
      esc(title) +
      '" data-annotation-row="' +
      o.number +
      '"><input type="checkbox" value="' +
      o.number +
      '" ' +
      (selected ? (chosen.size && !chosen.has(o.number) ? '' : 'checked') : 'disabled') +
      '><span>' +
      o.number +
      '</span><i style="background:' +
      color +
      '"></i><b>' +
      esc(title) +
      '</b><small>' +
      esc(detail) +
      '</small></label>'
    )
  }
  const multiple = im.overlays > items.length
  const shape = im.shape
  const html =
    '<div id="ilSeparate"><div class="il-art-content"><div class="il-art-frame">' +
    '<div><img alt="Current plane with annotations"><span hidden aria-hidden="true" data-art-box></span></div></div>' +
    '<div class="il-art-caption"><span>' +
    esc(position) +
    '</span><span>' +
    shape.x +
    ' × ' +
    shape.y +
    ' px</span></div></div>' +
    '<div class="il-art-choices"><div class="lab-row"><strong data-art-count></strong><div class="spacer"></div><button type="button" data-art-all>All visible</button>' +
    '<button type="button" data-art-none>None</button></div><div class="il-art-rows lab-scroll">' +
    items.map(row).join('') +
    '</div>' +
    (multiple
      ? '<p class="lab-help">First ' +
        items.length +
        ' shown. All visible includes the rest of the plane.</p>'
      : '') +
    '<label class="il-art-group">Grouping<select aria-label="Grouping" data-art-group>' +
    Object.entries(AnnotationLayers.groups)
      .map(
        ([v, t]) =>
          '<option value="' + v + '" ' + (v === group ? 'selected' : '') + '>' + esc(t) + '</option>',
      )
      .join('') +
    '</select></label><p class="lab-help" data-art-description></p>' +
    (target
      ? '<label class="lab-check"><input type="checkbox" data-art-copy ' +
        (reason ? 'checked disabled' : initial.copy ? 'checked' : '') +
        '>Place a new copy</label>'
      : '') +
    '</div></div><p class="lab-help il-art-help">' +
    esc(reason ? reason + ' ' : '') +
    'The selected drawings become editable layers for this plane. Moving them won’t change measurements. ' +
    (keep
      ? 'In Image Lab, disable the final Hide step to bring back the originals.'
      : 'Keep source is off. Only the displayed image and the new layers will be saved.') +
    '</p>'
  let pending = false
  ui.overlay(
    'Place annotations as layers',
    html,
    'Place layers',
    async (layer) => {
      const ids = selected()
      if (!ids.length) throw Error('Pick at least one visible annotation.')
      const grouped = layer.querySelector('[data-art-group]').value
      pending = true
      try {
        await submit(
          !!layer.querySelector('[data-art-copy]')?.checked,
          {
            indices: ids.length === choices.length && !chosen.size ? '' : RegionSeries.pack(ids),
            group: grouped,
          },
          () => layer.contains(root),
        )
      } finally {
        pending = false
      }
    },
    'layers',
  )
  const root = ui.query('#ilSeparate'),
    q = (s) => root.querySelector(s)
  const checkboxes = [...root.querySelectorAll('.il-art-rows input:enabled')]
  const selected = () => checkboxes.filter((el) => el.checked).map((el) => +el.value)
  const focus = (item) => {
    const box = q('[data-art-box]')
    if (!item?.bounds || !item.onPlane) {
      box.hidden = true
      return
    }
    const [x, y, w, h] = item.bounds,
      pad = 2 + Math.min(shape.x, shape.y) * 0.012
    box.hidden = false
    Object.assign(box.style, {
      left: ((x - pad) * 100) / shape.x + '%',
      top: ((y - pad) * 100) / shape.y + '%',
      width: ((w + 2 * pad) * 100) / shape.x + '%',
      height: ((h + 2 * pad) * 100) / shape.y + '%',
    })
  }
  const show = (event) => {
    const el = event.target.closest('[data-annotation-row]')
    focus(el && items[+el.dataset.annotationRow - 1])
  }
  const list = q('.il-art-rows')
  list.onmouseover = list.onfocusin = show
  list.onmouseleave = list.onfocusout = () => focus()
  const describe = () => {
    q('[data-art-description]').textContent = {
      items: 'Move a label and its outline together. Choose a part in Layers to edit it separately.',
      image: 'Move and scale the image and its annotations together.',
      none: 'Move each label, outline and background separately.',
    }[q('[data-art-group]').value]
  }
  q('[data-art-group]').onchange = describe
  describe()
  const update = () => {
    const ids = selected()
    q('[data-art-count]').textContent =
      multiple && choices.length === ids.length && !chosen.size ? 'All visible' : ids.length + ' selected'
    if (!pending) root.closest('form').querySelector('[type=submit]').disabled = !ids.length
  }
  list.onchange = update
  for (const k of ['all', 'none'])
    q('[data-art-' + k + ']').onclick = () => {
      chosen.clear()
      for (const e of checkboxes) e.checked = k === 'all'
      update()
    }
  q('img').src = data.preview
  update()
}
