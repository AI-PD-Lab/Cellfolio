// The range editor and the effect share one entry and one undo record. Its
// preview and eyedropper state are local to the dialog.
function createEffectRangeEditor({ q, b, pick, both, help, range, check, round, tones, curves }) {
  const R = EffectRange
  let open = false,
    preview = false,
    sampling = false
  const active = (v) => Boolean((open || v?.kind === 'live') && v?.range)
  const showing = (v) => v?.kind !== 'live' && active(v) && preview
  const picking = (v) => active(v) && sampling
  const clip = (x) => Math.min(1, Math.max(0, x))
  const snap = (x) => Math.round(x * 1e5) / 1e5
  const choices = [
    ['all', 'Whole layer'],
    ['shadows', 'Shadows'],
    ['midtones', 'Midtones'],
    ['highlights', 'Highlights'],
    ...Object.entries(R.names),
    ['band', 'Band-pass detail'],
  ]
  function preset(v) {
    if (!v) return 'all'
    if (v.channel === 'detail' && v.innerBlur > 0) return 'band'
    if (v.curve) return v.channel
    for (const [k, p] of Object.entries(R.presets))
      if (Object.entries(p).every(([key, x]) => v[key] === x)) return k
    return v.channel
  }
  function command(k, icon, label, pressed) {
    return b(
      'range:' + k,
      icon,
      label,
      '',
      '',
      pressed === undefined ? '' : 'aria-pressed="' + pressed + '"',
    )
  }
  function panel(v, normal, local = false) {
    const live = v.kind === 'live'
    const m = v.range
    if (!m) leave()
    let html = pick(
      'reach.channel',
      live ? 'Select by' : 'Apply to',
      preset(m),
      live ? choices.slice(1) : choices,
    )
    if (!m) return html + normal(v)
    if (!live)
      html +=
        '<div class="range-tabs">' +
        command('fx', 'sliders-horizontal', 'Effect', !open) +
        command('edit', 'scan', 'Edit range', open) +
        '</div>'
    if (!live && !open) return html + normal(v)
    const hue = m.channel === 'hue',
      detail = m.channel === 'detail'
    const choose = !detail && (!m.curve || hue)
    if (!live || choose)
      html +=
        '<div class="range-actions">' +
        (live
          ? ''
          : command(
              'view',
              preview ? 'image' : 'contrast',
              preview ? 'Show artwork' : 'Show range',
              preview,
            )) +
        (choose ? command('pick', 'pipette', hue ? 'Sample hue' : 'Sample', sampling) : '') +
        '</div>'
    html += curves.view(v)
    const slider = (k, label, max = 255, units = 255, step = 1, min = 0) =>
      range('reach.' + k, label, round(m[k] * units), min, max, step)
    if (hue) {
      html +=
        slider('center', 'Center (°)', 360, 1) +
        (m.curve
          ? ''
          : slider('radius', 'Width on each side (°)', 180, 1) + slider('soft', 'Falloff (°)', 180, 1)) +
        slider('minimum', 'Minimum chroma (%)', 100, 100)
    } else {
      if (!m.curve)
        html += slider('low', 'Lower limit') + slider('high', 'Upper limit') + slider('soft', 'Falloff')
      if (detail) {
        html += range('reach.innerBlur', 'Inner radius (px)', m.innerBlur || 0, 0, 119.9, 0.1)
        html += slider('blur', 'Outer radius (px)', 120, 1, 0.1, 0.1)
      }
    }
    if (!live) html += check('reach.invert', 'Invert range', m.invert)
    if (!live || local)
      html += pick('reach.source', 'Measure on', m.source, [
        ['input', 'Before this effect'],
        ['original', 'Before all effects'],
      ])
    if (detail)
      html += help(
        'Compares brightness at two blur radii. Raise the inner radius to ignore fine texture. Raise the outer radius to include broader edges.',
      )
    return html
  }
  function update(v) {
    if (v?.range?.curve) curves.update(v)
    const root = q('#reachPlot')
    if (!v.range) return
    const eyedropper = q('[data-cmd="range:pick"]')
    if (eyedropper) eyedropper.disabled = !tones.data(v)
    const chooser = q('[data-bind="reach.channel"]')
    if (chooser) chooser.value = preset(v.range)
    if (!root) return
    const m = v.range
    const hue = m.channel === 'hue'
    const gradients = { red: '#ed334b', green: '#26b876', blue: '#3c89ff', chroma: '#e5587f' }
    const gradient = hue
      ? '#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00'
      : '#121222,' + (gradients[m.channel] || '#fff')
    let d = ''
    const read = R.evaluator(m)
    for (let i = 0; i <= 200; i++) {
      const delta = Math.abs((i / 200) * 360 - m.center)
      const x = hue ? Math.min(delta, 360 - delta) / 180 : i / 200
      const strength = read(x)
      const y = v.kind === 'live' && v.invert ? 1 - strength : strength
      d += ' ' + i + ',' + round(29 - y * 24)
    }
    let bars = ''
    const hist = tones.data(v)?.counts[m.channel === 'luminance' ? 'rgb' : m.channel]
    if (hist) {
      const top = Math.max(...hist)
      if (top)
        for (let i = 0; i < 256; i++) {
          if (hist[i])
            bars +=
              'M' + round((i * 200) / 255) + ' 29v-' + round((26 * Math.log1p(hist[i])) / Math.log1p(top))
        }
    }
    root.innerHTML = `<svg viewBox="0 0 200 30" preserveAspectRatio="none"><path d="${bars}" stroke="#c3bddc" stroke-width=".85"/><polygon points="0,30${d} 200,30" fill="#6041c8" opacity=".14"/><polyline points="${d}" fill="none" stroke="#6747ca" stroke-width="1.6"/></svg><div style="background:linear-gradient(to right,${gradient})"></div>`
  }
  function edit(v, key, val) {
    if (key === 'channel') {
      if (val === 'all') {
        delete v.range
        leave()
      } else {
        const preset =
          val === 'band'
            ? { channel: 'detail', low: 0.04, high: 1, soft: 0.04, innerBlur: 1.5, blur: 6 }
            : R.defaults(val)
        v.range = Appearance.effect({ kind: 'invert', range: preset }).range
        open = v.kind !== 'live'
      }
      sampling = false
      tones.invalidate()
      return true
    }
    const m = v.range
    if (key === 'source') {
      m.source = val
      tones.invalidate()
      return true
    }
    if (key === 'minimum') val /= 100
    else if (['low', 'high', 'soft'].includes(key) && m.channel !== 'hue') val /= 255
    m[key] = val
    if (m.channel === 'detail' && (m.innerBlur || 0) >= m.blur) {
      const other = key === 'innerBlur' ? 'blur' : 'innerBlur'
      m[other] = snap(key === 'innerBlur' ? val + 0.1 : val - 0.1)
      const el = q('[data-bind="reach.' + other + '"]')
      if (el) {
        el.value = m[other]
        el.nextElementSibling.value = el.value
      }
    }
    if (m.low > m.high) {
      const other = key === 'low' ? 'high' : 'low'
      m[other] = val
      const el = q('[data-bind="reach.' + other + '"]')
      el.value = round(val * 255)
      el.nextElementSibling.value = el.value
    }
    update(v)
    return false
  }
  function leave() {
    open = false
    preview = false
    sampling = false
  }
  function action(k) {
    if (k === 'edit' || k === 'fx') {
      leave()
      open = k === 'edit'
      tones.invalidate()
    }
    if (k === 'view') preview = !preview
    if (k === 'pick') sampling = !sampling
    if (k === 'stop') sampling = false
  }
  function sample(v, p) {
    const data = tones.data(v)
    if (!data) return
    const { x, y, w, h, width, height, pixels } = data
    const i = Math.floor(((p.x - x) * width) / w),
      j = Math.floor(((p.y - y) * height) / h)
    if (i < 0 || i >= width || j < 0 || j >= height) return
    const offset = (j * width + i) * 4
    if (!pixels[offset + 3]) return
    const c = R.fromRGB(...Array.from(pixels.subarray(offset, offset + 4), (x) => x / 255))
    const m = v.range
    if (m.channel === 'hue') {
      if (c.chroma < 0.004) return 'Choose a colored area to sample its hue.'
      m.center = round(c.hue)
      if (m.minimum >= c.chroma) m.minimum = snap(clip(c.chroma - 0.05))
    } else {
      const t = c[m.channel],
        width = Math.min(0.12, (m.high - m.low) / 2)
      m.low = snap(clip(t - Math.max(0.01, width)))
      m.high = snap(clip(t + Math.max(0.01, width)))
    }
    sampling = false
    return true
  }
  const message = (v) =>
    picking(v)
      ? 'Click the first layer to select a range around that color.'
      : showing(v)
        ? 'White receives the effect. Black stays unchanged. Gray gets part of the effect.'
        : v?.kind === 'live'
          ? 'The mask updates from the artwork. Use Sample to pick a color or Curve to select several ranges.'
          : active(v)
            ? 'Adjust the range or select Effect to change the effect itself.'
            : ''
  return { panel, update, edit, action, active, showing, picking, sample, message, leave }
}
