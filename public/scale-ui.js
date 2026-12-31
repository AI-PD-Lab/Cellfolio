// Shared bar controls are used by placed images and magnified views.
const ScaleUI = (() => {
  const html = (options, show = true) => {
    const v = { ...ScaleMarks.defaults, ...options }
    const row = (...body) => '<div class="plotRow">' + body.join('') + '</div>'
    const select = (k, text, choices) =>
      '<label>' +
      text +
      '<select id="sm-' +
      k +
      '">' +
      Object.entries(choices)
        .map(
          ([id, t]) =>
            '<option value="' + id + '" ' + (v[k] === id ? 'selected' : '') + '>' + t + '</option>',
        )
        .join('') +
      '</select></label>'
    const check = (k, text, on) =>
      '<label class="saveLook"><input type="checkbox" id="sm-' +
      k +
      '" ' +
      (on ? 'checked' : '') +
      '>' +
      text +
      '</label>'
    const ink = (k, t, defaultColor) =>
      '<label>' +
      t +
      '<input id="sm-' +
      k +
      '" type="color" value="' +
      (v[k] === 'none' ? defaultColor : v[k]) +
      '"></label>'
    return (
      '<div class="smWhere">' +
      check('on', 'Show scale bar', show) +
      '<div id="smOptions">' +
      row(
        select('axis', 'Direction', { x: 'Horizontal', y: 'Vertical' }),
        numericField('sm-length', 'Length · 0 for Auto', v.length, 0, 1e21, 'any'),
      ) +
      row(
        select('side', 'Edge', { start: 'Top', end: 'Bottom' }),
        select('align', 'Position', { start: 'Left', center: 'Center', end: 'Right' }),
      ) +
      row(
        numericField('sm-weight', 'Weight · px', v.weight, 0.25, 100, 'any'),
        numericField('sm-fs', 'Text · px', v.fs, 4, 300, 'any'),
        numericField('sm-margin', 'Inset · px', v.margin, 0, 5000, 'any'),
      ) +
      row(
        check('label', 'Label', v.label),
        check('ticks', 'Ticks', v.ticks),
        check('plate', 'Backing', v.back !== 'none'),
      ) +
      row(ink('color', 'Mark color', '#ffffff'), ink('back', 'Backing color', '#122344')) +
      '</div></div>'
    )
  }
  function read() {
    const node = (k) => $('#sm-' + k)
    const on = node('on').checked
    $('#smOptions').hidden = !on
    if (!on) return null
    const vertical = node('axis').value === 'y'
    for (const [k, labels] of [
      ['side', vertical ? ['Right', 'Left'] : ['Top', 'Bottom']],
      ['align', vertical ? ['Top', 'Center', 'Bottom'] : ['Left', 'Center', 'Right']],
    ])
      labels.forEach((v, i) => (node(k).options[i].textContent = v))
    node('back').parentElement.hidden = !node('plate').checked
    return ScaleMarks.settings({
      ...Object.fromEntries(['weight', 'length', 'fs', 'margin'].map((k) => [k, fieldNumber('sm-' + k)])),
      ...Object.fromEntries(['axis', 'side', 'align', 'color'].map((k) => [k, node(k).value])),
      back: node('plate').checked ? node('back').value : 'none',
      label: node('label').checked,
      ticks: node('ticks').checked,
    })
  }
  const short = (x) => String(+x.toPrecision(6))
  function dimensions(m) {
    return (
      short(m.width) +
      (m.unitY ? ' ' + m.unit : '') +
      ' × ' +
      short(m.height) +
      ' ' +
      ScaleMarks.axisUnit(m, 'y')
    )
  }
  function describe(o) {
    const p = ScaleMarks.plan(o),
      m = ScaleMarks.visible(o)
    if (!m && o.metric && o.picture)
      return p?.warning || 'Calibration saved. Fill the frame to measure the visible field.'
    if (!m) return 'Enter the physical size of the full image.'
    if (p?.warning) throw Error(p.warning)
    return 'Visible field ' + dimensions(m) + (p ? ' · ' + p.text + ' = ' + round(p.span) + ' page px' : '')
  }
  function dialogUI(source) {
    const m = source.metric
    modal(
      'Image scale',
      '<div class="modelStudio figureTools smEditor"><div><div id="plotPreview"></div><p class="sub" id="smResult"></p>' +
        '<p class="sub">The bar stays linked to the image. Cropping or resizing it updates the draw length. Auto chooses a new value when the field changes.</p>' +
        '<button type="button" class="border" id="smSeparate">Place a separate editable bar…</button></div>' +
        '<div class="smInput"><b>Full field before cropping</b>' +
        '<p class="sub">' +
        (m?.unitY
          ? 'This map has different units on each axis. Direction determines the unit of the bar.'
          : m?.source === 'lab'
            ? m.unit === 'px'
              ? 'Image Lab supplied pixel dimensions. Enter physical dimensions to change units.'
              : 'Using the processed Image Lab calibration.'
            : 'Use the known full field width. If height is blank it follows the source aspect ratio.') +
        '</p>' +
        '<div class="plotRow">' +
        numericField('smWidth', 'Width', m?.width ?? '', 1e-15, 1e21, 'any') +
        '<label>Height<input id="smHeight" type="number" step="any" min="1e-15" max="1e21" value="' +
        (m?.height ?? '') +
        '" placeholder="Auto"></label>' +
        '</div><div class="plotRow"><label>Horizontal unit<input id="smUnit" list="smUnits" maxlength="24" value="' +
        esc(m?.unit || 'µm') +
        '"><datalist id="smUnits">' +
        ['nm', 'µm', 'mm', 'cm', 'Å', 'pm', 'px', 'ms', 's', 'min', 'h', 'frame', '°']
          .map((v) => '<option value="' + v + '">')
          .join('') +
        '</datalist></label><label>Vertical unit<input id="smUnitY" list="smUnits" maxlength="24" placeholder="Same as horizontal" value="' +
        esc(m?.unitY || '') +
        '"></label></div>' +
        html(source.scaleBar) +
        '<p class="iconError" role="status"></p></div></div>',
      'Apply scale',
    )
    $('#dialog form').noValidate = true
    const render = () => {
      const values = read()
      const args = values ? { values } : { display: false }
      const width = $('#smWidth').valueAsNumber,
        height = $('#smHeight').valueAsNumber,
        unit = $('#smUnit').value.trim(),
        unitY = $('#smUnitY').value.trim() || unit
      if (
        !m ||
        width !== m.width ||
        height !== m.height ||
        unit !== m.unit ||
        unitY !== ScaleMarks.axisUnit(m, 'y')
      ) {
        args.field = {
          width: fieldNumber('smWidth'),
          unit,
          ...(unitY === unit ? {} : { unitY }),
          ...($('#smHeight').value ? { height: fieldNumber('smHeight') } : {}),
        }
      }
      const preview = { ...source }
      ScaleMarks.apply(preview, args)
      $('#smResult').textContent = describe(preview)
      const focus = geo.bounds(preview),
        pad = Math.max(focus.w, focus.h) * 0.04
      $('#plotPreview').innerHTML = miniSvg({
        name: 'Scale',
        w: focus.w + 2 * pad,
        h: focus.h + 2 * pad,
        things: [{ ...preview, x: preview.x - focus.x + pad, y: preview.y - focus.y + pad }],
      })
      return args
    }
    liveEditor(render, (args) => change(() => ScaleMarks.apply(source, args)))
    $('#smSeparate').onclick = () => {
      dialog.close()
      acts.separateScaleBar()
    }
    if (!m) $('#smWidth').focus()
  }
  return { html, read, dimensions, describe, dialogUI }
})()
acts.scaleBar = () => {
  const source = one()
  return sel.length === 1 && source.kind === 'image' ? ScaleUI.dialogUI(source) : acts.separateScaleBar()
}
