// Drag the focus window on the original or position the finished view on
// the figure. Fractions stay in source space during both gestures.
const InsetUI = (() => {
  const I = Insets,
    row = (...body) => '<div class="plotRow">' + body.join('') + '</div>'
  const names = { rect: 'Rectangle', round: 'Rounded', oval: 'Oval', diamond: 'Diamond', hex: 'Hexagon' }
  const button = (k, title, icon = '') =>
    '<button type="button" data-iz="' + k + '">' + (icon ? ico(icon) : '') + esc(title) + '</button>'
  const q = (key) => $('#iz-' + key)
  const num = (key, title, v, low = 0, high = 50000) =>
    numericField('iz-' + key, title, +v.toFixed(7), low, high, 'any')
  const input = (key, title, on) =>
    '<label class="saveLook"><input type="checkbox" id="iz-' +
    key +
    '" ' +
    (on ? 'checked' : '') +
    '>' +
    title +
    '</label>'
  const select = (key, title, value, options) =>
    '<label>' +
    title +
    '<select id="iz-' +
    key +
    '">' +
    Object.entries(options)
      .map(
        ([k, l]) => '<option value="' + k + '" ' + (value === k ? 'selected' : '') + '>' + l + '</option>',
      )
      .join('') +
    '</select></label>'
  const ink = (key, title, c) =>
    '<label>' + title + '<input type="color" id="iz-' + key + '" value="' + c + '"></label>'
  const pair = (a, b) => a + ' × ' + b
  const pretty = (x) => +x.toFixed(3)
  const short = (x) => +x.toPrecision(4)
  const sourceList = (available, v) =>
    available
      .map(
        (o) =>
          '<label class="saveLook"><input type="checkbox" data-iz-source="' +
          esc(o.id) +
          '" ' +
          (v.ids?.includes(o.id) ? 'checked' : '') +
          '><span>' +
          esc(layerTitle(o)) +
          '</span></label>',
      )
      .join('')
  const boxProps = ['x', 'y', 'w', 'h']
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
  function actions(list = current()) {
    if (!list.length || list.length > 128) return []
    if (list.length === 1 && list[0].inset)
      return [
        ['inset', 'zoom-in', 'Edit magnified view…'],
        ...(list[0].inset.ids
          ? [
              ['insetSource', 'scan', 'Select source layers'],
              ['insetDetach', 'unlink', 'Detach view'],
            ]
          : []),
      ]
    if (list.some((o) => o.inset)) return []
    return [['inset', 'zoom-in', 'Magnify selection…']]
  }
  function edit() {
    const items = current()
    if (!actions(items).length) return toast('Select original artwork, or a single inset to edit.')
    const orig = items.length === 1 && items[0].inset ? items[0] : null
    if (orig?.locked) return toast('Unlock this inset before editing it.')
    const candidates = doc.things.filter((o) => !o.inset)
    const source = orig || I.create(doc, items)
    const v = source.inset
    const cover = source.inset.fit === 'cover'
    let view = 'figure',
      gesture,
      now,
      plan
    const defaults = ['Left', 'Top', 'Width', 'Height']
    const marks = v.bar || { length: 0, weight: 3, fs: 13, margin: 10 }
    modal(
      orig ? 'Edit magnified view' : 'Magnify selection',
      '<div class="modelStudio figureTools izBody"><div class="izVisual">' +
        '<div class="izViews">' +
        button('figure', 'Figure', 'layout-template') +
        button('source', 'Focus', 'scan') +
        button('detail', 'Detail', 'zoom-in') +
        '</div>' +
        '<div class="izPaper"><svg id="iz-preview" xmlns="http://www.w3.org/2000/svg" aria-label="Move the magnified view or adjust the source window"></svg></div>' +
        '<div id="iz-result" role="status"></div><p class="sub" id="iz-tip"></p>' +
        '<div class="izQuick">' +
        button('center', 'Center focus') +
        button('aspect', 'Fit frame') +
        button('m2', '2×') +
        button('m3', '3×') +
        button('m5', '5×') +
        '</div>' +
        '<p class="iconError" role="alert"></p></div>' +
        '<div class="izTools"><div class="izControls">' +
        row(
          select('shape', 'Frame', v.shape, names),
          select('connector', 'Connector', v.connector, {
            pair: 'Two lines',
            single: 'Single line',
            elbow: 'Elbow',
            none: 'None',
          }),
        ) +
        row(
          num('w', 'Width · px', source.w, 0.01),
          num('h', 'Height · px', source.h, 0.01),
          num('weight', 'Line · px', v.weight, 0, 80),
        ) +
        row(
          ink('stroke', 'Outline', v.stroke),
          ink('back', 'Background', v.back === 'none' ? '#ffffff' : v.back),
        ) +
        row(input('locator', 'Mark source', v.locator), input('dashed', 'Dashed lines', v.dashed)) +
        row(
          input('paper', 'Use background', v.back !== 'none'),
          input('aspect', 'Keep proportions', cover),
        ) +
        '</div><details id="iz-area"><summary>Position & focus</summary>' +
        row(
          num('x', 'Left · px', source.x, -50000),
          num('y', 'Top · px', source.y, -50000),
          num('rot', 'Angle · °', source.rot || 0, -50000),
        ) +
        '<p class="sub">Focus window in percent of the source</p>' +
        row(...[0, 1].map((i) => num('p' + i, defaults[i] + ' · %', v.region[i] * 100, 0, 100))) +
        row(...[2, 3].map((i) => num('p' + i, defaults[i] + ' · %', v.region[i] * 100, 0.1, 100))) +
        '</details><details id="iz-labels" ' +
        (v.caption || v.ratio ? 'open' : '') +
        '><summary>Caption & magnification</summary>' +
        '<label>Caption<input maxlength="120" type="text" id="iz-caption" placeholder="Detail A" value="' +
        esc(v.caption) +
        '"></label>' +
        row(
          num('fs', 'Text · px', v.fs, 4, 300),
          select('position', 'Position', v.position, {
            auto: 'Automatic',
            tl: 'Top left',
            tc: 'Top center',
            tr: 'Top right',
            bl: 'Bottom left',
            bc: 'Bottom center',
            br: 'Bottom right',
          }),
          input('ratio', 'Show ratio', v.ratio),
        ) +
        '<p class="sub">The ratio compares the view with its source on this figure.</p></details>' +
        '<details id="iz-scale" ' +
        (v.bar ? 'open' : '') +
        '><summary>Scale bar</summary><p class="sub" id="iz-calibration"></p><div id="iz-marks">' +
        ScaleUI.html(marks, !!v.bar) +
        '</div></details>' +
        '<details id="iz-link"><summary>Sources <span id="iz-count"></span></summary>' +
        input('live', 'Keep linked to originals', !!v.ids) +
        '<p class="sub">Linked views follow edits and layer visibility. Detaching keeps a copy of the visible artwork.</p>' +
        '<div id="iz-choices">' +
        sourceList(candidates, v) +
        '</div></details></div></div>',
      orig ? 'Update view' : 'Add to figure',
    )
    const form = $('#dialog form'),
      submit = $('#dialog button.primary'),
      error = $('#dialog .iconError')
    const svg = q('preview')
    form.noValidate = true
    const n = (k) => fieldNumber('iz-' + k)
    const val = (k) => q(k).value
    const check = (k) => q(k).checked
    const set = (k, n) => (q(k).value = +n.toFixed(7))
    const region = () => [0, 1, 2, 3].map((i) => n('p' + i) / 100)
    const windowTo = (arr) => arr.forEach((v, i) => set('p' + i, 100 * v))
    function read() {
      const ids = $$('#iz-choices input:checked').map((el) => el.dataset.izSource)
      const live = check('live')
      q('choices').hidden = !live
      q('count').textContent = live ? '· ' + ids.length : '· detached'
      q('connector').disabled = q('locator').disabled = !live
      q('back').disabled = !check('paper')
      const a = { ...source }
      for (const field of [...boxProps, 'rot']) a[field] = n(field)
      const values = {
        shape: val('shape'),
        connector: val('connector'),
        region: region(),
        fit: check('aspect') ? 'cover' : 'stretch',
        weight: n('weight'),
        stroke: val('stroke'),
        back: check('paper') ? val('back') : 'none',
        locator: check('locator'),
        dashed: check('dashed'),
        caption: val('caption'),
        position: val('position'),
        ratio: check('ratio'),
        fs: n('fs'),
        bar: null,
      }
      I.update(a, doc.things, values, live || ids.length ? ids : undefined)
      const p = I.plan(a, doc.things),
        m = p.scale.metric
      q('marks').hidden = !m
      q('calibration').textContent = m
        ? 'Field ' + ScaleUI.dimensions(m)
        : 'Use one visible, calibrated image as a source to add a scale bar.'
      if (m) {
        const bar = ScaleUI.read()
        if (
          bar &&
          bar.length &&
          v.barUnit &&
          ScaleMarks.axisUnit(m, bar.axis) !== v.barUnit &&
          bar.length === v.bar?.length
        )
          throw Error('Image units changed. Choose a new scale bar length or Auto.')
        if (bar) I.update(a, doc.things, { bar })
      }
      if (!live && !a.inset.frozen) I.detach(a, doc.things)
      I.checkPage([...doc.things.filter((o) => o !== orig), a])
      return a
    }
    function update() {
      try {
        now = read()
        plan = I.plan(now, doc.things)
        render()
        if (plan.warning) throw Error(plan.warning)
        submit.disabled = false
        error.textContent = ''
      } catch (e) {
        submit.disabled = true
        error.textContent = e.message
      }
    }
    function render() {
      const { b, f, sx, sy, items, bar } = plan
      const detail = view === 'detail',
        original = view === 'source'
      const box = detail ? geo.bounds(now) : original ? b : { x: 0, y: 0, w: doc.w, h: doc.h }
      const pad = Math.max(box.w, box.h) * (original ? 0.075 : 0.03)
      svg.setAttribute('viewBox', [box.x - pad, box.y - pad, box.w + 2 * pad, box.h + 2 * pad].join(' '))
      const size = Math.max(
        (box.w + 2 * pad) / (svg.clientWidth || 480),
        (box.h + 2 * pad) / (svg.clientHeight || 340),
      )
      const outline = (k, r, ink, resize = false) => {
        const { x, y, w, h, rot = 0 } = r
        const scale = 7 * size
        const grips = resize
          ? [
              [0, 0],
              [1, 0],
              [0, 1],
              [1, 1],
            ]
              .map(
                ([u, v], i) =>
                  '<rect data-iz-grip="' +
                  i +
                  '" x="' +
                  (x + u * w - scale / 2) +
                  '" y="' +
                  (y + v * h - scale / 2) +
                  '" width="' +
                  scale +
                  '" height="' +
                  scale +
                  '" rx="' +
                  size +
                  '" fill="#fff" stroke="' +
                  ink +
                  '" stroke-width="' +
                  1.5 * size +
                  '" style="cursor:' +
                  (i === 0 || i === 3 ? 'nwse' : 'nesw') +
                  '-resize"/>',
              )
              .join('')
          : ''
        return (
          '<g transform="rotate(' +
          rot +
          ' ' +
          (x + w / 2) +
          ' ' +
          (y + h / 2) +
          ')"><rect data-iz-move="' +
          k +
          '" x="' +
          x +
          '" y="' +
          y +
          '" width="' +
          w +
          '" height="' +
          h +
          '" stroke="' +
          ink +
          '" stroke-width="' +
          size * 1.6 +
          '" stroke-dasharray="' +
          size * 5 +
          ' ' +
          size * 3 +
          '" fill="transparent" style="cursor:move"/>' +
          grips +
          '</g>'
        )
      }
      const rect = (b, fill) =>
        '<rect x="' +
        b.x +
        '" y="' +
        b.y +
        '" width="' +
        b.w +
        '" height="' +
        b.h +
        '" fill="' +
        fill +
        '"/>'
      const bound = I.bind(orig ? doc.things.map((o) => (o === orig ? now : o)) : [...doc.things, now])
      const viewObject = bound.find((o) => o.id === now.id)
      const body = original
        ? items.map((l) => svgThing({ ...l, scaleBar: undefined }, false)).join('')
        : detail
          ? svgThing({ ...viewObject, inset: { ...now.inset, locator: false } }, false)
          : bound.map((o) => svgThing(o, false)).join('')
      const r = I.focus({ ...now.inset, fit: 'stretch' }, b, now.w, now.h)
      const handles =
        (detail
          ? ''
          : original || now.inset.ids
            ? '<rect data-iz-move="draw" x="' +
              b.x +
              '" y="' +
              b.y +
              '" width="' +
              b.w +
              '" height="' +
              b.h +
              '" fill="transparent" style="cursor:crosshair"/>' +
              outline('source', r, '#7047eb', true)
            : '') + (view === 'figure' ? outline('frame', now, '#008986') : '')
      const hint = original
        ? 'Drag inside the box to move it. Drag a corner to resize it, or draw a new box.'
        : detail
          ? 'Preview of the finished view. Choose Focus to change the crop.'
          : now.inset.ids
            ? 'Drag the purple focus box or move the teal frame. Choose Focus to draw a new window.'
            : 'Drag the frame to reposition. Use Focus to edit the detached crop.'
      q('tip').textContent = hint
      q('result').textContent =
        pair(pretty(f.w), pretty(f.h)) +
        ' px  ·  ' +
        short(sx) +
        '×' +
        (Math.abs(sx / sy - 1) > 0.0001 ? ' / ' + short(sy) + '×' : '') +
        (bar?.text ? '  ·  ' + bar.text : '')
      svg.innerHTML =
        rect(box, doc.paper || '#ffffff') + '<g pointer-events="none">' + body + '</g>' + handles
      for (const el of $$('.izViews button')) el.classList.toggle('active', el.dataset.iz === view)
    }
    const pt = (e) => new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse())
    svg.onpointerdown = (e) => {
      const { izMove: mode, izGrip: grip } = e.target.dataset
      if ((!mode && grip == null) || !now) return
      e.preventDefault()
      try {
        gesture = {
          point: pt(e),
          mode,
          grip,
          focus: region(),
          frame: { x: now.x, y: now.y },
          bounds: plan.b,
        }
        svg.setPointerCapture(e.pointerId)
      } catch {}
    }
    svg.onpointermove = (e) => {
      if (!gesture) return
      const {
        point,
        mode,
        grip,
        focus: [x, y, w, h],
        frame,
        bounds: b,
      } = gesture
      const p = pt(e)
      const dx = p.x - point.x,
        dy = p.y - point.y
      if (mode === 'frame') {
        set('x', frame.x + dx)
        set('y', frame.y + dy)
      } else if (mode === 'source') {
        windowTo([clamp(x + dx / b.w, 0, 1 - w), clamp(y + dy / b.h, 0, 1 - h), w, h])
      } else {
        const start =
          mode === 'draw'
            ? [(point.x - b.x) / b.w, (point.y - b.y) / b.h]
            : [+grip % 2 ? x : x + w, +grip >= 2 ? y : y + h]
        const end = [clamp((p.x - b.x) / b.w, 0, 1), clamp((p.y - b.y) / b.h, 0, 1)]
        const low = start.map((v, i) => Math.min(v, end[i]))
        const extent = start.map((v, i) => Math.abs(v - end[i]))
        if (extent.some((n) => n < 0.001)) return
        windowTo([...low, ...extent])
      }
      update()
    }
    svg.onpointerup =
      svg.onlostpointercapture =
      svg.onpointercancel =
        () => {
          gesture = null
        }
    for (const el of $$('[data-iz]'))
      el.onclick = () => {
        const k = el.dataset.iz
        if (['figure', 'source', 'detail'].includes(k)) view = k
        else if (k === 'center') {
          const [, , w, h] = region()
          windowTo([(1 - w) / 2, (1 - h) / 2, w, h])
        } else if (k === 'aspect' && plan) {
          const [, , w, h] = region()
          set('h', clamp((n('w') * plan.b.h * h) / (plan.b.w * w), 0.01, 50000))
          q('aspect').checked = true
        } else if (k[0] === 'm' && plan) {
          const zoom = Number(k[1]),
            [x, y, w, h] = region()
          const a = n('w') / (zoom * plan.b.w),
            b = n('h') / (zoom * plan.b.h)
          if (a > 1 || b > 1 || Math.min(a, b) < 0.001) {
            error.textContent = 'Choose a different magnification or resize the frame.'
            return
          }
          windowTo([clamp(x + (w - a) / 2, 0, 1 - a), clamp(y + (h - b) / 2, 0, 1 - b), a, b])
        }
        update()
      }
    form.oninput = update
    form.onsubmit = (e) => {
      e.preventDefault()
      update()
      if (submit.disabled) return
      if (orig) change(() => Object.assign(orig, now))
      else inserted(now)
      dialog.close()
    }
    update()
  }
  return { actions, edit }
})()
acts.inset = () => InsetUI.edit()
acts.insetSource = () => {
  const ids = one()?.inset?.ids
  if (!ids) return
  const layers = doc.things.filter((o) => ids.includes(o.id) && LayerPanel.editable(o))
  if (layers.length) setSelection(layers.map((o) => o.id))
  else toast('Show and unlock the source artwork first.')
}
acts.insetDetach = () => {
  const o = one()
  if (o?.inset?.ids && !o.locked) change(() => Insets.detach(o, doc.things))
}
