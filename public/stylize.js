// Convert only decoded pixels to geometry. Imported markup never enters the document.
function vectorPreview(v) {
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    v.w +
    '" height="' +
    v.h +
    '" viewBox="0 0 ' +
    v.w +
    ' ' +
    v.h +
    '">' +
    vectorDrawing(v) +
    '</svg>'
  )
}
function iconStudio(source, name, initial) {
  const api = IconTrace
  const preset = api.settings(initial)
  const { width: w, height: h } = source
  const original = source.getContext('2d').getImageData(0, 0, w, h)
  const opts = [
    ['science', 'Scientific'],
    ['flat', 'Flat color'],
    ['duo', 'Two tones'],
    ['outline', 'Line art'],
    ['solid', 'Silhouette'],
    ['photo', 'Original'],
  ]
  modal(
    'Image to icon',
    '<div class="iconStudio"><div class="styleViews"><div class="iconPreview" id="stylePreview"></div><div class="beforeAfter"><button type="button" id="compareImage">Original</button><button type="button" id="compareStyle" class="active">Styled</button></div><p id="styleStatus" class="sub"></p></div><div class="styleControls"><h3>Illustration style</h3><div class="styleChoice">' +
      opts
        .map(([key, label]) => '<button type="button" data-look="' + key + '">' + label + '</button>')
        .join('') +
      '</div><div id="traceOptions"><div class="row"><label for="artParts">Parts</label><select id="artParts"><option value="auto">Automatic</option><option value="regions">Separate regions</option><option value="colors">By color</option></select></div><div class="row"><label for="artPalette">Palette</label><select id="artPalette"><option value="science">Lagoon</option><option value="orchid">Orchid</option><option value="coral">Coral</option><option value="moss">Sage</option><option value="marine">Marine</option><option value="indigo">Indigo</option><option value="ochre">Ochre</option><option value="graphite">Graphite</option><option value="sample">From image</option></select></div><div id="artSwatches"></div><label>Colors<input id="artColors" type="range" min="2" max="12" value="6"><output>6</output></label><label>Detail<input id="artDetail" type="range" min="0" max="3" value="1"><output>Medium</output></label><label>Outline<input type="range" id="artStroke" min="0" max="4" step=".25" value="1"><output>1</output></label><label>Ink<input id="artInk" type="color" value="#314365"></label></div><div class="edgeTools"><label><input id="removeBG" type="checkbox">Remove edge background</label><label>Tolerance<input type="range" min="0" max="170" value="35" id="tolerance"><output>35</output></label><label><input id="trim" type="checkbox" checked>Trim transparent margins</label><label><input id="tintArt" type="checkbox">Single color<input type="color" value="#6450c3" id="tintColor"></label></div></div></div>' +
      iconFields,
    'Save icon',
  )
  $('#iconTitle').value = name.slice(0, 90)
  const preview = $('#stylePreview'),
    settings = $('.styleControls')
  // Generate each small preview once from the same decoded image.
  try {
    const model = api.process(original, { detail: 0, colors: 5 })
    const { w, h } = model
    const looks = Object.fromEntries(
      Object.keys(api.styles).map((style) => [style, vectorPreview(api.paint(model, { style }))]),
    )
    for (const button of $$('.styleChoice button')) {
      const look = button.dataset.look
      if (look === 'photo') {
        const canvas = emptyCanvas(w, h)
        canvas.getContext('2d').drawImage(source, 6, 6, w - 12, h - 12)
        button.prepend(canvas)
      } else button.insertAdjacentHTML('afterbegin', looks[look])
    }
  } catch {}
  for (const [key, value] of Object.entries({
    artParts: preset.parts,
    artPalette: preset.palette,
    artDetail: preset.detail,
    artColors: preset.colors,
    artInk: preset.ink,
    artStroke: preset.outline,
    tolerance: preset.tolerance,
  })) {
    const field = $('#' + key)
    field.value = value
    if (field.type === 'range')
      field.nextElementSibling.textContent = key === 'artDetail' ? api.details[value] : value
  }
  $('#removeBG').checked =
    preset.background === 'remove' ||
    (preset.background === 'auto' && api.autoRemove(original.data, w, h, preset.tolerance))
  $('#trim').checked = preset.trim
  let style = preset.style,
    out,
    model,
    vector,
    swatches = [],
    first = true,
    before = false,
    pending,
    dirty = true
  function display() {
    $('#compareImage').classList.toggle('active', before)
    $('#compareStyle').classList.toggle('active', !before)
    if (before) preview.replaceChildren(source)
    else if (vector) preview.innerHTML = vectorPreview(vector)
    else if (out) preview.replaceChildren(out)
  }
  $('#compareImage').onclick = () => {
    before = true
    display()
  }
  $('#compareStyle').onclick = () => {
    before = false
    display()
  }
  function prepare() {
    if (style !== 'photo') {
      model = api.process(original, {
        detail: +$('#artDetail').value,
        colors: +$('#artColors').value,
        background: $('#removeBG').checked ? 'remove' : 'keep',
        trim: $('#trim').checked,
        tolerance: +$('#tolerance').value,
      })
      return
    }
    const data = new Uint8ClampedArray(original.data)
    if ($('#removeBG').checked) IconTrace.cutBackground(data, w, h, +$('#tolerance').value)
    let x = w,
      y = h,
      X = -1,
      Y = -1
    const tint = $('#tintArt').checked,
      hex = $('#tintColor').value
    const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
    for (let i = 0; i < w * h; i++)
      if (data[i * 4 + 3] > 5) {
        const u = i % w,
          v = Math.floor(i / w)
        x = Math.min(x, u)
        y = Math.min(y, v)
        X = Math.max(X, u)
        Y = Math.max(Y, v)
        if (tint) data.set(rgb, 4 * i)
      }
    if (X < 0) throw Error('No visible pixels. Reduce background removal.')
    if (!$('#trim').checked) {
      x = 0
      y = 0
      X = w - 1
      Y = h - 1
    }
    out = emptyCanvas(X - x + 1, Y - y + 1)
    out.getContext('2d').putImageData(new ImageData(data, w, h), -x, -y)
    model = null
  }
  function update() {
    clearTimeout(pending)
    if (!settings.isConnected) return
    const submit = $('#dialog button.primary')
    try {
      if (dirty) {
        prepare()
        dirty = false
        swatches = first ? preset.swatches.slice() : []
        first = false
      }
      vector = null
      if (model) {
        const single = $('#tintArt').checked
        const outline = style === 'outline',
          solid = style === 'solid' || single
        vector = api.paint(model, {
          parts: $('#artParts').value,
          palette: $('#artPalette').value,
          style: single ? 'solid' : style,
          ink: single ? $('#tintColor').value : $('#artInk').value,
          outline: +$('#artStroke').value,
          swatches,
        })
        if (single) vector.ink = $('#artInk').value
        swatches = outline || solid ? [] : vector.layers.map((row) => row[0])
        const colors = $('#artSwatches')
        colors.hidden = outline || solid
        if (colors.children.length !== swatches.length)
          colors.innerHTML = swatches
            .map(
              (c, i) =>
                '<input type="color" data-swatch="' +
                i +
                '" aria-label="Region color ' +
                (i + 1) +
                '" value="' +
                c +
                '">',
            )
            .join('')
        Array.from(colors.children).forEach((el, i) => (el.value = swatches[i]))
      }
      $('#styleStatus').textContent = vector
        ? 'Scalable SVG · ' +
          api.inventory(vector).count +
          ' editable ' +
          (api.inventory(vector).count === 1 ? 'part' : 'parts')
        : 'Original pixels · PNG'
      $('.iconError').textContent = ''
      submit.disabled = false
      display()
    } catch (e) {
      submit.disabled = true
      $('#styleStatus').textContent = ''
      preview.replaceChildren()
      $('.iconError').textContent = e.message
    }
  }
  function refresh(e) {
    const el = e?.target
    if (el?.dataset.swatch != null) swatches[+el.dataset.swatch] = el.value
    else if (el?.id === 'artPalette') swatches = []
    else if (!['artInk', 'artStroke', 'artParts'].includes(el?.id)) dirty = true
    if (el?.type === 'range')
      el.nextElementSibling.textContent = el.id === 'artDetail' ? api.details[el.value] : el.value
    before = false
    $('#tolerance').disabled = !$('#removeBG').checked
    $('#traceOptions').hidden = style === 'photo'
    $('#artPalette').parentElement.hidden = ['outline', 'solid'].includes(style)
    $('#artColors').parentElement.hidden = style === 'solid'
    $('#artStroke').min = style === 'outline' ? 0.5 : 0
    $('#tintArt').parentElement.hidden = style === 'outline' || style === 'solid'
    $('#tintColor').disabled = !$('#tintArt').checked
    for (const b of $$('[data-look]')) b.classList.toggle('active', b.dataset.look === style)
    clearTimeout(pending)
    if (dirty && el?.type === 'range') {
      $('#dialog button.primary').disabled = true
      pending = setTimeout(update, 95)
    } else update()
  }
  settings.oninput = refresh
  for (const b of $$('[data-look]'))
    b.onclick = () => {
      style = b.dataset.look
      $('#artPalette').value = style === 'flat' ? 'sample' : 'science'
      $('#tintArt').checked = false
      $('#artStroke').value = style === 'flat' || style === 'solid' ? 0 : style === 'outline' ? 1.5 : 1
      $('#artStroke').nextElementSibling.textContent = $('#artStroke').value
      refresh()
    }
  refresh()
  saveIconForm(async () => {
    const originalImage = source.toDataURL()
    if (!vector) return { originalImage, src: out.toDataURL(), w: out.width, h: out.height }
    const im = new Image()
    im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(vectorPreview(vector))
    await im.decode()
    const f = 720 / Math.max(vector.w, vector.h),
      thumb = emptyCanvas(Math.round(vector.w * f), Math.round(vector.h * f))
    thumb.getContext('2d').drawImage(im, 0, 0, thumb.width, thumb.height)
    return { originalImage, src: thumb.toDataURL(), w: vector.w, h: vector.h, vector }
  })
}
