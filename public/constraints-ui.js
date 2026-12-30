// Pin existing layers without converting them into a new type of object.
acts.constraints = () => {
  const C = Constraints,
    items = current()
  if (!items.length) return toast('Select the layers to anchor first')
  if (items.some((o) => o.locked)) return toast('Unlock the selected layers first')
  if (items.some((o) => o.from || o.to)) return toast('Pin the objects at the ends of the connector')
  const ids = new Set(items.map((o) => o.id)),
    src = items[0].pins || C.defaults
  const frames = doc.things.filter((o) => !ids.has(o.id) && !o.from && !o.to && o.w > 0 && o.h > 0)
  const shared = items.length > 1 && !!src.bundle && items.every((o) => o.pins?.bundle === src.bundle)
  const pinned = items.filter((o) => o.pins).length
  const row = (...body) => '<div class="plotRow">' + body.join('') + '</div>'
  const field = (k, name, entries) =>
    '<label>' +
    name +
    '<select id="pc-' +
    k +
    '">' +
    Object.entries(entries)
      .map(
        ([v, t]) =>
          '<option value="' +
          esc(v) +
          '"' +
          ((src[k] || '') === v ? ' selected' : '') +
          '>' +
          esc(t) +
          '</option>',
      )
      .join('') +
    '</select></label>'
  const toggle = (k, t, v) =>
    '<label class="saveLook"><input type="checkbox" id="pc-' +
    k +
    '"' +
    (v ? ' checked' : '') +
    '>' +
    t +
    '</label>'
  const limits = ['minWidth', 'maxWidth', 'minHeight', 'maxHeight']
  const choices = { fixed: 'Keep size', scale: 'Scale proportionally', stretch: 'Keep both margins' }
  const axis = ['start', 'center', 'end']
  const anchor = (k, i) =>
    '<button type="button" class="pcAnchor" data-pc-anchor="' +
    i +
    '" title="' +
    k +
    '" aria-label="' +
    k +
    '"><span></span></button>'
  const preset = (k, t, icon) => '<button type="button" data-pc="' + k + '">' + ico(icon) + t + '</button>'
  const stub = structuredClone(doc.things.map(({ src, trace, imageLab, vector, ...o }) => o))
  const cloneLayers = () =>
    stub.map((o, i) => ({
      ...doc.things[i],
      ...o,
      ...(o.route ? { route: structuredClone(o.route) } : {}),
    }))
  const initial = items.map((o) => doc.things.indexOf(o))
  modal(
    'Layout constraints',
    '<div class="modelStudio figureTools pcEditor"><div class="pcLeft"><div id="plotPreview"></div><div class="pcCaption"><b id="pc-where"></b><span id="pc-result"></span></div>' +
      '<div class="pcPreview">' +
      '<div class="pcCaption"><b>Preview a resize</b><button type="button" id="pcReset">Reset</button></div>' +
      ['w', 'h']
        .map(
          (k, i) =>
            '<label><span>' +
            (i ? 'Height' : 'Width') +
            '</span><input id="pc-' +
            k +
            '" type="range" min="20" max="220" value="' +
            (i ? 100 : 140) +
            '"><output id="pc-' +
            k +
            '-value"></output></label>',
        )
        .join('') +
      '<p class="sub">The dashed line marks the frame. The purple outline shows your selection. Preview sizes do not change the figure.</p></div></div>' +
      '<div class="pcRight">' +
      field(
        'frame',
        'Pin to',
        Object.fromEntries([
          ['', 'This artboard'],
          ...frames.map((o) => [
            o.id,
            layerCaption(o).slice(0, 44) +
              ' · ' +
              Math.round(o.w) +
              ' × ' +
              Math.round(o.h) +
              '  #' +
              (doc.things.indexOf(o) + 1),
          ]),
        ]),
      ) +
      (items.length > 1 ? toggle('together', 'Keep selection together', !pinned || shared) : '') +
      '<div class="pcPresets">' +
      preset('label', 'Corner label', 'type') +
      preset('bar', 'Stretch bar', 'move-horizontal') +
      preset('fit', 'Scale to fit', 'scaling') +
      '</div>' +
      '<div class="pcAlign"><div class="pcMatrix">' +
      [
        'Top left',
        'Top center',
        'Top right',
        'Left',
        'Center',
        'Right',
        'Bottom left',
        'Bottom center',
        'Bottom right',
      ]
        .map(anchor)
        .join('') +
      '</div><div>' +
      field('x', 'Horizontal position', {
        start: 'Left edge',
        center: 'Center',
        end: 'Right edge',
        relative: 'Relative position',
      }) +
      field('y', 'Vertical position', {
        start: 'Top edge',
        center: 'Middle',
        end: 'Bottom edge',
        relative: 'Relative position',
      }) +
      '</div></div>' +
      row(field('width', 'Width', choices), field('height', 'Height', choices)) +
      field('fit', 'Aspect ratio', {
        free: 'Independent width and height',
        contain: 'Fit inside · keep proportions',
        cover: 'Fill area · keep proportions',
        width: 'Follow width',
        height: 'Follow height',
      }) +
      toggle('styles', 'Scale text, strokes and brushes', src.styles) +
      '<details' +
      (limits.some((k) => src[k]) ? ' open' : '') +
      '><summary>Size limits</summary>' +
      row(
        ...limits
          .slice(0, 2)
          .map((k, i) => numericField('pc-' + k, i ? 'Max width' : 'Min width', src[k], 0, 50000, 'any')),
      ) +
      row(
        ...limits
          .slice(2)
          .map((k, i) => numericField('pc-' + k, i ? 'Max height' : 'Min height', src[k], 0, 50000, 'any')),
      ) +
      '<p class="sub">Use page pixels. Zero leaves a limit unset.</p></details>' +
      (pinned
        ? '<button type="button" id="pcRemove">' + ico('unlink') + 'Remove constraints</button>'
        : '') +
      '<p class="iconError" role="status"></p></div></div>',
    'Apply constraints',
  )
  const el = (k) => $('#pc-' + k)
  const read = () => ({
    ...(el('frame').value ? { frame: el('frame').value } : {}),
    ...Object.fromEntries(['x', 'y', 'width', 'height', 'fit'].map((k) => [k, el(k).value])),
    ...Object.fromEntries(limits.map((k) => [k, fieldNumber('pc-' + k)])),
    together: !!el('together')?.checked,
    styles: el('styles').checked,
  })
  function render() {
    const a = read()
    for (const node of $$('.pcAnchor')) {
      const index = Number(node.dataset.pcAnchor)
      node.setAttribute(
        'aria-pressed',
        String(axis[index % 3] === a.x && axis[Math.floor(index / 3)] === a.y),
      )
    }
    const test = { ...doc, things: cloneLayers() },
      selection = initial.map((i) => test.things[i])
    C.assign(test, selection, a)
    const previous = C.capture(test)
    const target = a.frame ? test.things.find((o) => o.id === a.frame) : test
    for (const k of ['w', 'h']) {
      const value = +el(k).value
      target[k] = Math.max(
        a.frame?.length ? 1 : 200,
        Math.min(a.frame?.length ? 50000 : 5000, Math.round((target[k] * value) / 100)),
      )
      el(k + '-value').textContent = target[k] + ' px'
    }
    C.sync(previous, test, { resize: !a.frame })
    geo.connect(test.things)
    const result = C.box(selection),
      frame = a.frame ? target : { x: 0, y: 0, w: test.w, h: test.h }
    const left = Math.min(0, result.x, frame.x),
      right = Math.max(test.w, result.x + result.w, frame.x + frame.w)
    const top = Math.min(0, result.y, frame.y),
      bottom = Math.max(test.h, result.y + result.h, frame.y + frame.h)
    const z = Math.max(right - left, bottom - top) / 448
    const box = (r, attr) =>
      '<rect x="' +
      r.x +
      '" y="' +
      r.y +
      '" width="' +
      r.w +
      '" height="' +
      r.h +
      '" stroke-width="' +
      2 * z +
      '" fill="none" ' +
      attr +
      '/>'
    const view = [left - z * 7, top - z * 7, right - left + z * 14, bottom - top + z * 14].join(' ')
    const outline =
      box({ x: 0, y: 0, w: test.w, h: test.h }, 'stroke="#cfd2e0"') +
      box(frame, 'stroke="#14959f" stroke-dasharray="' + [6 * z, 4 * z].join(' ') + '"') +
      box(result, 'stroke="#6642d6"') +
      '</svg>'
    $('#plotPreview').innerHTML = miniSvg(test)
      .replace(/viewBox="[^"]*"/, 'viewBox="' + view + '"')
      .replace(/<\/svg>$/, outline)
    $('#pc-where').textContent = a.frame ? 'Layer frame' : 'Artboard'
    $('#pc-result').textContent =
      round(result.w) + ' × ' + round(result.h) + ' px at ' + round(result.x) + ', ' + round(result.y)
    return a
  }
  function apply(options) {
    const proposal = engine.author.edit(doc, [{ op: 'constraints', ids: [...ids], options }])
    change(() => {
      doc = proposal.doc
    })
  }
  liveEditor(render, apply)
  const refresh = () => $('#dialog form').oninput()
  for (const node of $$('.pcAnchor'))
    node.onclick = () => {
      const i = +node.dataset.pcAnchor
      el('x').value = axis[i % 3]
      el('y').value = axis[Math.floor(i / 3)]
      refresh()
    }
  for (const b of $$('[data-pc]'))
    b.onclick = () => {
      const values = {
        label: ['end', 'start', 'fixed', 'fixed', 'free', false],
        bar: ['start', 'end', 'stretch', 'fixed', 'free', false],
        fit: ['relative', 'relative', 'scale', 'scale', 'contain', true],
      }[b.dataset.pc]
      for (const [i, key] of ['x', 'y', 'width', 'height', 'fit', 'styles'].entries()) {
        if (key === 'styles') el(key).checked = values[i]
        else el(key).value = values[i]
      }
      refresh()
    }
  $('#pcReset').onclick = () => {
    el('w').value = el('h').value = 100
    refresh()
  }
  if ($('#pcRemove'))
    $('#pcRemove').onclick = () => {
      apply({ clear: true })
      dialog.close()
    }
}
