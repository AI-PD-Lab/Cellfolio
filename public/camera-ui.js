// Camera controls are part of the input, before measurements or display layers.
// The preview reuses the same local decoder as the committed image and MCP.
function developCamera(ui, meta, entries, apply, edit = false) {
  const cat = meta.camera
  if (!cat?.version) throw Error('This edition needs the local camera RAW component.')
  const source = entries[0]
  const presets = [
    ['As shot', {}],
    ['Daylight', { balance: 'daylight' }],
    ['Soft highlights', { highlights: 'Blend', lights: -44, shadows: 25 }],
    ['Open shadows', { shadows: 56, highlights: 'Blend', lights: -17 }],
    ['Monochrome', { saturation: -100, contrast: 28 }],
    ['High ISO', { noise: 'Light', denoise: 128, median: 1, highlights: 'Blend' }],
    ['Linear data', { output: 'linear' }],
    ['Sensor mosaic', { output: 'sensor' }],
  ]
  return lightProof(ui, {
    title: 'Develop camera RAW',
    icon: 'aperture',
    ok: edit ? 'Apply development' : 'Develop',
    cat,
    values: source.develop,
    presets,
    prefs: 'cellfolio.camera.presets.1',
    file: source.name || 'Bayer chart.dng',
    size: source.bytes?.length || 0,
    notes:
      (entries.length > 1
        ? 'The preview uses the first of ' + entries.length + ' files. Settings apply to all. '
        : '') +
      (edit
        ? 'Changing resolution or orientation also changes the coordinates used by later edits. '
        : '') +
      'Measurements use the developed pixels. The editable original may contain location or camera metadata.',
    controls: ({ select, slider, section, flag }) =>
      select('output', 'Output') +
      '<div id="camSensor" class="cam-info" hidden>Shows each visible sensor sample in its original orientation. No interpolation or adjustments are applied.</div>' +
      '<div id="camRaw">' +
      select('scale', 'Resolution') +
      section(
        'Light',
        slider('exposure', 'Exposure EV', 0.05) +
          slider('preserve', 'Protect', 0.01) +
          select('highlights', 'Highlights') +
          flag('bright', 'Auto brightness'),
        true,
      ) +
      section(
        'White balance',
        select('balance', 'Source') +
          '<div id="camCustom">' +
          slider('red', 'Red gain', 0.01) +
          slider('blue', 'Blue gain', 0.01) +
          '</div><div id="camWB">' +
          slider('temperature', 'Warmth') +
          slider('tint', 'Tint') +
          '</div>',
        true,
      ) +
      '<div id="camTone">' +
      section(
        'Tone and color',
        slider('lights', 'Highlights') +
          slider('shadows', 'Shadows') +
          slider('contrast', 'Contrast') +
          slider('saturation', 'Saturation'),
        true,
      ) +
      '</div>' +
      '<div id="camLinear" class="cam-info" hidden>Normalized linear RGB after LibRaw processing. The preview uses gamma 2.2. Tone and color sliders are bypassed.</div>' +
      section(
        'Detail and interpolation',
        select('demosaic', 'Demosaic') +
          '<div id="camEnhance">' +
          flag('enhance', 'Enhanced DCB') +
          '</div>' +
          select('noise', 'Raw noise') +
          slider('denoise', 'Wavelet') +
          slider('median', 'Median passes') +
          flag('rotate', 'Use camera orientation') +
          '<div class="cam-info">Half resolution uses sensor blocks instead of full interpolation.</div>',
      ) +
      '</div>',
    display(proposed, q, input) {
      const sensor = proposed.output === 'sensor',
        linear = proposed.output === 'linear'
      q('#camRaw').hidden = sensor
      q('#camSensor').hidden = !sensor
      q('#camCustom').hidden = proposed.balance !== 'custom'
      q('#camTone').hidden = q('#camWB').hidden = linear
      q('#camLinear').hidden = !linear
      q('#camEnhance').hidden = proposed.demosaic !== 'DCB'
      input('demosaic').disabled = proposed.scale === 'half'
      q('[data-scope=preserve]').classList.toggle('inactive', proposed.exposure <= 0)
    },
    describe(cam) {
      const ex = cam.exposure
      const metadata = [
        cam.sensorSize.join(' × ') + ' sensor · ' + (cam.pattern.join(' / ') || 'RAW'),
        [
          ex.iso_speed ? 'ISO ' + Math.round(ex.iso_speed) : '',
          ex.shutter_speed ? +ex.shutter_speed.toPrecision(3) + ' s' : '',
          ex.aperture ? 'ƒ/' + +ex.aperture.toFixed(1) : '',
          ex.focal_length ? +ex.focal_length.toFixed(1) + ' mm' : '',
        ]
          .filter(Boolean)
          .join(' · '),
        'Black ' + cam.black.join(', ') + ' · White ' + cam.white,
        'LibRaw ' + cam.libraw,
      ]
      return {
        metadata,
        status:
          (cam.scale === 'half' ? 'Half resolution · ' : '') + cat.choices.output[cam.settings.output],
      }
    },
    async preview(settings) {
      const answer = await LabUI.request(
        'image',
        { sources: [{ ...source, develop: settings }], recipe: { steps: [] }, maxSide: 1400 },
        ui.events.signal,
      )
      return { preview: answer.preview, source: answer.sources[0], info: answer.sources[0].camera }
    },
    apply: (settings) => apply(entries.map((entry) => ({ ...entry, develop: { ...settings } }))),
  })
}

// Shared before/after view, clipping mask, full-frame histograms and named presets.
function lightProof(ui, config) {
  const { cat, file, prefs, presets } = config
  const defaults = cat.defaults,
    names = cat.choices
  const initial = { ...defaults, ...config.values }
  let local = []
  try {
    const saved = JSON.parse(localStorage.getItem(prefs) || '[]')
    if (Array.isArray(saved))
      local = saved
        .filter((v) => typeof v?.name === 'string' && v.params && typeof v.params === 'object')
        .slice(0, 30)
  } catch {}
  const options = (obj) =>
    Object.entries(obj)
      .map(([v, name]) => '<option value="' + esc(v) + '">' + esc(name) + '</option>')
      .join('')
  const action = (k, l, icon, title = l) =>
    '<button type="button" class="border" data-camera-action="' +
    k +
    '" title="' +
    esc(title) +
    '" aria-label="' +
    esc(title) +
    '">' +
    (icon ? ico(icon) : '') +
    esc(l) +
    '</button>'
  const row = (content) => '<div class="cam-row">' + content + '</div>'
  const section = (title, body, open = false) =>
    '<details ' +
    (open ? 'open' : '') +
    '><summary>' +
    ico('chevron-right') +
    title +
    '</summary>' +
    body +
    '</details>'
  const select = (k, l) =>
    '<label class="cam-select"><span>' +
    l +
    '</span><select data-camera="' +
    k +
    '">' +
    options(names[k]) +
    '</select></label>'
  const flag = (k, l) =>
    '<label class="cam-check"><input type="checkbox" data-camera="' + k + '">' + l + '</label>'
  const slider = (k, l, step = 1) => {
    const [min, max] = cat.ranges[k]
    const range = ' min="' + min + '" max="' + max + '" step="' + step + '"'
    return (
      '<div class="cam-slider" data-scope="' +
      k +
      '"><label for="cam-' +
      k +
      '" title="Double-click to reset">' +
      l +
      '</label><input id="cam-' +
      k +
      '" data-camera="' +
      k +
      '" aria-label="' +
      l +
      '" type="range"' +
      range +
      '><input class="cam-value" type="number" aria-label="' +
      l +
      ' value" data-number="' +
      k +
      '"' +
      range +
      '></div>'
    )
  }
  const html =
    '<div id="camStudio"><div class="cam-main"><div class="cam-tools"><strong>' +
    esc(file) +
    '</strong><span class="spacer"></span>' +
    action('split', 'Compare', 'columns-2', 'Wipe between the previous and proposed settings') +
    action('clip', 'Clipping', 'triangle-alert', 'Show clipped preview pixels in red or blue') +
    action('zoom', '1:1', 'zoom-in', 'Inspect the preview at one display pixel per preview pixel') +
    '</div>' +
    '<div id="camFrame"><div id="camSheet"><canvas id="camPreview" aria-label="Proposed preview"></canvas><div id="camPrev"><canvas></canvas></div></div></div>' +
    '<input type="range" hidden id="camWipe" min="0" max="100" value="50" aria-label="Before and after divider">' +
    '<div id="camLine" aria-live="polite"></div>' +
    '<div class="cam-foot"><div class="cam-chart"><div id="camHistogram"></div><div id="camRange"></div></div><div id="camMeta"></div></div>' +
    '<div class="cam-notes">' +
    esc(config.notes) +
    '</div></div>' +
    '<div class="cam-ctrl">' +
    row(
      '<select id="camPreset" aria-label="Light preset"></select>' +
        action('save', '', 'bookmark-plus', 'Save settings locally') +
        action('reset', '', 'rotate-ccw', 'Restore previous settings'),
    ) +
    '<div id="camSave" hidden>' +
    row(
      '<input id="camName" aria-label="Preset name" maxlength="60" placeholder="Preset name">' +
        action('confirm', 'Save', 'check'),
    ) +
    '</div>' +
    config.controls({ select, slider, section, flag }) +
    '</div></div>'
  let proposed = { ...initial },
    ticket = 0,
    running = false,
    queued = false,
    timeout,
    compared = false,
    clipping = false,
    zoom = false,
    shown,
    previous,
    completed = false
  ui.overlay(
    config.title,
    html,
    config.ok,
    async () => {
      if (!completed) throw Error('Wait for a valid preview first.')
      return config.apply({ ...proposed })
    },
    config.icon,
  )
  const el = document.querySelector('#camStudio'),
    q = (s) => el.querySelector(s)
  const submit = el.closest('form').querySelector('[type=submit]')
  const tool = (k) => q('[data-camera-action="' + k + '"]')
  const input = (k) => q('[data-camera="' + k + '"]')
  const active = () => el.isConnected && ui.alive()
  const msg = (s, bad = false) => {
    q('#camLine').textContent = s
    q('#camLine').classList.toggle('cam-error', bad)
  }
  const auto = document.createElement('label')
  auto.className = 'cam-check cam-auto'
  auto.innerHTML = '<input type="checkbox" id="camLive" checked> Live preview'
  const refresh = document.createElement('div')
  refresh.innerHTML = action('refresh', 'Preview', 'refresh-cw')
  const footer = submit.parentNode
  footer.prepend(auto, refresh)
  const live = auto.querySelector('input')
  live.checked = (config.size || 0) < 12 * 1024 * 1024
  refresh.querySelector('button').onclick = () => requestDraw(true)
  live.onchange = () => {
    if (live.checked) requestDraw(true)
  }
  function showPresets() {
    q('#camPreset').innerHTML =
      '<option value="">Choose preset…</option>' +
      options(Object.fromEntries(presets.map(([k], i) => [String(i), k]))) +
      (local.length
        ? '<optgroup label="Saved">' +
          options(Object.fromEntries(local.map(({ name }, i) => ['local' + i, name]))) +
          '</optgroup>'
        : '')
  }
  function display() {
    config.display?.(proposed, q, input)
    for (const node of el.querySelectorAll('[data-camera]')) {
      const k = node.dataset.camera
      if (node.type === 'checkbox') node.checked = proposed[k]
      else if (node !== document.activeElement) node.value = proposed[k]
      if (node.type === 'range') {
        const number = q('[data-number=' + k + ']')
        if (number !== document.activeElement) number.value = proposed[k]
      }
    }
  }
  function draw(canvas, img, alert = false) {
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const g = canvas.getContext('2d', { willReadFrequently: true })
    g.drawImage(img, 0, 0)
    if (alert) {
      const samples = g.getImageData(0, 0, canvas.width, canvas.height),
        bytes = samples.data
      for (let j = 0; j < bytes.length; j += 4) {
        if (Math.max(bytes[j], bytes[j + 1], bytes[j + 2]) >= 255) {
          bytes[j] = 249
          bytes[j + 1] = 42
          bytes[j + 2] = 72
        } else if (Math.max(bytes[j], bytes[j + 1], bytes[j + 2]) === 0) {
          bytes[j] = 23
          bytes[j + 1] = 112
          bytes[j + 2] = 241
        }
      }
      g.putImageData(samples, 0, 0)
    }
  }
  function fit() {
    if (!shown || !active()) return
    const frame = q('#camFrame'),
      sheet = q('#camSheet')
    const { naturalWidth: w, naturalHeight: h } = shown.img
    const scale = zoom ? 1 : Math.min((frame.clientWidth - 24) / w, (frame.clientHeight - 24) / h)
    sheet.style.width = Math.max(1, w * scale) + 'px'
    sheet.style.height = Math.max(1, h * scale) + 'px'
    q('#camPrev').hidden = q('#camWipe').hidden = !compared
    q('#camPrev').style.width = q('#camWipe').value + '%'
    const cv = q('#camPrev canvas')
    cv.style.width = sheet.style.width
    cv.style.height = sheet.style.height
  }
  const observer = new ResizeObserver(() => (active() ? fit() : observer.disconnect()))
  observer.observe(q('#camFrame'))
  function present() {
    if (!shown) return
    draw(q('#camPreview'), shown.img, clipping)
    if (compared && previous) draw(q('#camPrev canvas'), previous.img, clipping)
    fit()
    const { shape, dtype } = shown.source
    const cam = shown.info
    const h = cam.histograms
    const colors = h.length === 3 ? ['#D64459', '#168A67', '#3665CD'] : ['#6251bf']
    const high = Math.max(1, ...h.flatMap((v) => v.values).map((v) => Math.log1p(v)))
    q('#camHistogram').innerHTML =
      '<svg viewBox="0 0 256 78" role="img" aria-label="Log histogram of output channels before display layers">' +
      h
        .map(
          (v, i) =>
            '<polyline points="' +
            v.values.map((n, j) => 1 + 2 * j + ',' + (76 - (74 * Math.log1p(n)) / high)).join(' ') +
            '" fill="none" stroke="' +
            colors[i] +
            '" stroke-width="1.45"/>',
        )
        .join('') +
      '</svg>'
    const pct = (k) =>
      ((100 * h.reduce((n, v) => n + v[k], 0)) / (shape.x * shape.y * h.length)).toFixed(2) + '%'
    q('#camRange').textContent = 'At zero ' + pct('black') + '  ·  At maximum ' + pct('white')
    const { metadata, status } = config.describe(cam)
    q('#camMeta').innerHTML =
      '<strong>' +
      shape.x +
      ' × ' +
      shape.y +
      ' · ' +
      esc(dtype) +
      '</strong>' +
      metadata
        .filter(Boolean)
        .map((v) => '<span>' + esc(v) + '</span>')
        .join('')
    msg(
      clipping
        ? 'Red shows clipped highlights. Blue shows black in the preview.'
        : compared
          ? 'Left shows the previous settings. Drag to compare.'
          : status + (live.checked ? '' : ' · Live preview off'),
    )
  }
  function requestDraw(now = false) {
    clearTimeout(timeout)
    queued = completed = false
    submit.disabled = true
    const n = ++ticket
    if (!live.checked && !now) return msg('Click Preview to check these settings.')
    msg('Rendering preview…')
    if (now) refreshView(n)
    else timeout = setTimeout(() => refreshView(n), 320)
  }
  async function refreshView(n) {
    if (!active() || n !== ticket) return
    if (running) {
      queued = true
      return
    }
    const settings = { ...proposed }
    running = true
    try {
      const answer = await config.preview(settings)
      if (!active()) return
      const img = new Image()
      img.src = answer.preview
      await img.decode()
      if (!active()) return
      const view = { img, source: answer.source, info: answer.info }
      if (!previous && config.before) {
        const original = new Image()
        original.src = config.before
        await original.decode()
        if (!active()) return
        previous = { img: original }
      }
      if (!previous && JSON.stringify(settings) === JSON.stringify(initial)) previous = view
      if (n !== ticket) return
      shown = view
      tool('split').disabled = !previous
      present()
      completed = true
      submit.disabled = false
    } catch (error) {
      if (n === ticket && active()) msg(error.message || 'Cannot display this preview.', true)
    } finally {
      running = false
      if (queued) {
        queued = false
        refreshView(ticket)
      }
    }
  }
  const pick = q('#camPreset')
  const forget = document.createElement('button')
  forget.type = 'button'
  forget.className = 'border'
  forget.setAttribute('aria-label', 'Delete saved preset')
  forget.title = 'Delete saved preset'
  forget.innerHTML = ico('trash-2')
  tool('save').after(forget)
  icons()
  function updatePreset(value = '') {
    pick.value = value
    forget.hidden = !value.startsWith('local')
  }
  function storeLocal(items) {
    try {
      localStorage.setItem(prefs, JSON.stringify(items))
      local = items
      showPresets()
      return true
    } catch {
      msg('Could not save your presets. Check available local storage.', true)
      return false
    }
  }
  forget.onclick = () => {
    if (storeLocal(local.filter((_, i) => pick.value !== 'local' + i))) {
      updatePreset()
      msg('Preset deleted. The current settings are still active.')
    }
  }
  pick.onchange = () => {
    const k = pick.value
    if (!k) return updatePreset()
    const saved = k.startsWith('local')
    const values = saved ? local[+k.slice(5)].params : presets[+k][1]
    proposed = { ...defaults, ...values }
    updatePreset(k)
    display()
    requestDraw()
  }
  q('#camWipe').oninput = fit
  function adjust(k, value) {
    if (proposed[k] === value) return
    proposed[k] = value
    updatePreset()
    display()
    requestDraw()
  }
  el.addEventListener('input', (event) => {
    const node = event.target
    const k = node.dataset.camera || node.dataset.number
    if (!k) return
    if (node.type === 'checkbox') return adjust(k, node.checked)
    if (node.tagName === 'SELECT') return adjust(k, node.value)
    if (node.value === '' || !node.validity.valid) return
    adjust(k, Number(node.value))
  })
  el.addEventListener('focusout', (event) => {
    const k = event.target.dataset.number
    if (k) event.target.value = proposed[k]
  })
  el.addEventListener('dblclick', (event) => {
    const k = event.target.closest('[data-scope]')?.dataset.scope
    if (k) adjust(k, defaults[k])
  })
  const toggle = (k, on) => {
    tool(k).classList.toggle('is-on', on)
    tool(k).setAttribute('aria-pressed', String(on))
  }
  const name = q('#camName')
  name.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      tool('confirm').click()
    }
  }
  el.addEventListener('click', (e) => {
    const k = e.target.closest('[data-camera-action]')?.dataset.cameraAction
    if (!k) return
    if (k === 'reset') {
      proposed = { ...initial }
      updatePreset()
      display()
      requestDraw(true)
    } else if (k === 'save') {
      q('#camSave').hidden = !q('#camSave').hidden
      if (!q('#camSave').hidden) {
        name.value = ''
        name.focus()
      }
    } else if (k === 'confirm') {
      const label = name.value.trim()
      if (!label) {
        name.focus()
        return
      }
      const rest = local.filter((p) => p.name !== label)
      if (rest.length >= 30) return msg('To save another preset, delete one of the 30 saved here.', true)
      if (storeLocal([{ name: label, params: { ...proposed } }, ...rest])) {
        q('#camSave').hidden = true
        updatePreset('local0')
        msg('Saved ' + label + ' on this device.')
      }
    } else {
      if (k === 'split') toggle(k, (compared = !compared))
      if (k === 'clip') toggle(k, (clipping = !clipping))
      if (k === 'zoom') toggle(k, (zoom = !zoom))
      if (completed) present()
      else fit()
    }
  })
  showPresets()
  updatePreset()
  display()
  tool('split').disabled = true
  requestDraw(true)
}

// Display-only. The separate light.tonemap operation creates a measured copy.
function toneControls(ui, meta, { run, recipe, apply, result, size }) {
  const cat = meta.tone
  const image = result.images[result.image]
  const auto = image.dtype === 'float32' || image.shape.c === 1 ? 'Linear' : 'sRGB'
  const controls = ({ select, slider, section }) =>
    select('curve', 'Tone curve') +
    section(
      'Range',
      slider('exposure', 'Exposure EV', 0.05) +
        slider('white', 'White EV', 0.05) +
        slider('compression', 'Compress'),
      true,
    ) +
    section(
      'Local contrast',
      slider('local', 'Even light') +
        slider('detail', 'Detail') +
        slider('radius', 'Radius px') +
        slider('edge', 'Protect edges'),
      true,
    ) +
    section(
      'Tone',
      slider('shadows', 'Shadows') +
        slider('lights', 'Highlights') +
        slider('contrast', 'Contrast') +
        slider('gamma', 'Gamma', 0.05),
      true,
    ) +
    (image.shape.c === 3
      ? section(
          'Color',
          slider('color', 'Saturation') +
            slider('vibrance', 'Vibrance') +
            slider('warmth', 'Warmth') +
            slider('tint', 'Tint'),
        )
      : '') +
    section(
      'Input',
      select('transfer', 'Transfer') +
        '<div class="cam-info">Auto uses ' +
        auto +
        ' for this image. Integer values are normalized. Floating point values use 1 as the reference white. The White EV control sets the clipping point in stops from this reference.</div>',
    )
  return lightProof(ui, {
    title: 'Tone mapping',
    icon: 'sun-medium',
    ok: 'Apply to display',
    cat,
    values: recipe.tone,
    file: image.name,
    prefs: 'cellfolio.display.tone.1',
    before: result.preview,
    size,
    presets: cat.examples.map((v) => [v.name, v.params]),
    controls,
    notes:
      'Replaces channel levels and color maps before display layers. Measurements and raw exports keep the original values. Local contrast can exaggerate structure.',
    display(p, q) {
      q('[data-scope=compression]').hidden = p.curve === 'Linear'
      for (const k of ['edge', 'radius']) {
        const inactive = !p.local && !p.detail
        q('[data-scope=' + k + ']').classList.toggle('inactive', inactive)
        q('[data-camera=' + k + ']').disabled = q('[data-number=' + k + ']').disabled = inactive
      }
    },
    describe(info) {
      const format = (v) => Number(v.toPrecision(4))
      const p = info.settings
      const transfer = p.transfer === 'Auto' ? auto : p.transfer
      const range = format(info.minimum) + ' – ' + format(info.peak)
      return {
        metadata: [
          transfer + ' input · ' + p.curve,
          'Luminance after exposure ' + range,
          'White point ' + format(2 ** p.white),
          'Histogram before layers',
        ],
        status: 'Display only · ' + (p.exposure > 0 ? '+' : '') + p.exposure + ' EV',
      }
    },
    async preview(settings) {
      const data = await run(
        { ...recipe, tone: settings },
        { maxSide: 1400, thresholdPreview: false, includeRegions: false },
      )
      return { preview: data.preview, source: data.images[data.image], info: data.tone }
    },
    apply,
  })
}
