// An icon is an independent illustration. The project keeps its new paths
// and preview. The temporary source pixels stay in this document's chat.
const ChatIcon = (() => {
  const A = IconTrace,
    roots = new WeakMap()
  function el(tag, css, label) {
    const n = document.createElement(tag)
    n.className = css
    if (label != null) n.textContent = label
    return n
  }
  function button(css, label, fn, title = '') {
    const n = el('button', css, label)
    n.type = 'button'
    n.onclick = fn
    if (title) {
      n.title = title
      n.setAttribute('aria-label', title)
    }
    return n
  }
  function image(src, alt) {
    const node = el('img', '')
    node.src = src
    node.alt = alt
    return node
  }
  const url = (v) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(vectorPreview(v))
  async function decode(src, w, h) {
    const im = new Image()
    im.src = src
    await im.decode()
    const canvas = emptyCanvas(w, h)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(im, 0, 0, w, h)
    return canvas
  }
  function pick(label, items, current, run) {
    const n = el('label', 'ct-option')
    const select = el('select', '')
    for (const [k, v] of Object.entries(items)) select.add(new Option(v, k))
    select.value = current
    select.setAttribute('aria-label', label)
    select.onchange = () => run(select.value)
    n.append(el('span', '', label), select)
    return n
  }
  const key = (s) => JSON.stringify([s.background, s.trim, s.tolerance, s.detail, s.colors])
  function request(question, attachment, last, layer) {
    const earlier = !attachment && last?.iconDraft
    const patch = A.intent(question, !!earlier)
    if (!patch) return
    if (attachment?.type === 'image') return { attachment, patch }
    if (earlier && !(layer?.kind === 'image' && !layer.vector && layer.id !== earlier.input.target))
      return { earlier, patch }
    if (!attachment && last?.image?.after && !last.image.receipt)
      return { preview: last.image.after, patch }
    if (layer?.kind === 'image' && !layer.trace && !layer.vector && !layer.chemical && layer.src)
      return { layer, patch }
  }
  function preview(d) {
    if (key(d.settings) !== d.traced) {
      d.model = A.process(d.input.pixels, d.settings)
      d.traced = key(d.settings)
    }
    d.vector = A.paint(d.model, d.settings)
  }
  async function prepare(req, signal) {
    const { earlier, patch, attachment, layer } = req
    const settings = earlier ? A.change(earlier.settings, patch) : A.settings(patch)
    let input = earlier?.input
    if (!input) {
      let src = req.preview || attachment?.preview
      if (attachment) {
        const original = attachment.input.sources[0]
        const ext = original.name.split('.').at(-1).toLowerCase()
        if (original.bytes && /^(?:jpeg|jpg|webp|png)$/.test(ext)) {
          const full = 'data:image/' + (ext === 'jpg' ? 'jpeg' : ext) + ';base64,' + original.bytes
          // Keep the original alpha channel for cutouts when available.
          try {
            A.source(full)
            src = full
          } catch {}
        }
      }
      const target = layer || A.source(src)
      const { scene, width, height } = A.scene(target)
      const drawing = layer
        ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgDoc(scene, false, true))
        : target.src
      const canvas = await decode(drawing, width, height)
      if (signal.aborted) return
      const pixels = canvas.getContext('2d').getImageData(0, 0, width, height)
      const label =
        attachment?.name ||
        layer?.layerName ||
        layer?.iconName ||
        (req.preview ? 'Processed image' : 'Selected image')
      input = { label, pixels, before: canvas.toDataURL(), target: layer?.id }
    }
    const name =
      earlier?.name && !earlier.placed && !earlier.saved
        ? earlier.name
        : input.label.replace(/\.[a-z\d]{2,6}$/i, '').slice(0, 65) + ' · ' + A.styles[settings.style]
    const d = { settings, input, name, model: earlier?.model, traced: earlier?.traced }
    try {
      preview(d)
    } catch (error) {
      d.error = error.message
    }
    return {
      skill: 'image',
      localOnly: true,
      source: 'Image to icon · On this device',
      text: 'Choose a style or ask for another version.',
      iconDraft: d,
    }
  }
  function tweak(m, patch) {
    const d = m.iconDraft
    if (d.pending) return
    d.error = null
    try {
      d.settings = A.change(d.settings, patch)
      d.placed = d.saved = null
      d.vector = null
      preview(d)
    } catch (error) {
      d.error = error.message
    }
    paint(m)
  }
  function comparison(d) {
    modal('Image to icon', '<div class="ct-large"></div>')
    const root = $('.ct-large')
    for (const [src, title] of [
      [d.input.before, 'Original'],
      [url(d.vector), A.styles[d.settings.style]],
    ]) {
      const group = el('figure', '')
      group.append(image(src, title), el('figcaption', '', title))
      root.append(group)
    }
  }
  function control(label, kind, value, min, max, step, set) {
    const group = el('label', 'ct-option')
    const field = el('input', '')
    field.type = kind
    field.setAttribute('aria-label', label)
    if (kind === 'range') {
      field.min = min
      field.max = max
      field.step = step
      const name = el('span', '', label + ' · ' + value)
      field.oninput = () => {
        name.textContent = label + ' · ' + field.value
      }
      field.onchange = () => set(+field.value)
      group.append(name, field)
    } else {
      if (kind === 'checkbox') field.checked = value
      field.onchange = () => set(kind === 'checkbox' ? field.checked : field.value)
      group.append(el('span', '', label), field)
    }
    field.value = value
    return group
  }
  function options(m, root) {
    const d = m.iconDraft,
      s = d.settings
    const details = el('details', 'cd-settings ct-settings')
    details.open = !!d.more || !d.vector
    details.ontoggle = () => {
      if (details.isConnected) d.more = details.open
    }
    const box = el('div', 'cd-fields')
    const patch = (k, v) => {
      d.more = true
      tweak(m, { [k]: v })
    }
    box.append(pick('Parts', A.modes, s.parts, (v) => patch('parts', v)))
    box.append(pick('Background', A.backgrounds, s.background, (v) => patch('background', v)))
    if (s.background !== 'keep')
      box.append(control('Tolerance', 'range', s.tolerance, 0, 170, 1, (v) => patch('tolerance', v)))
    box.append(pick('Detail', A.details, s.detail, (v) => patch('detail', Number(v))))
    if (s.style !== 'solid')
      box.append(control('Colors', 'range', s.colors, 2, 12, 1, (v) => patch('colors', v)))
    box.append(
      control('Outline', 'range', s.outline, s.style === 'outline' ? 0.5 : 0, 4, 0.25, (v) =>
        patch('outline', v),
      ),
    )
    box.append(control('Trim margins', 'checkbox', s.trim, null, null, null, (v) => patch('trim', v)))
    details.append(el('summary', '', 'Parts, detail and background'), box)
    root.append(details)
  }
  function swatches(m, root) {
    const d = m.iconDraft,
      v = d.vector
    const strip = el('div', 'ct-chips')
    const add = (name, value, set) => {
      const item = el('input', '')
      item.type = 'color'
      item.value = value
      item.title = name
      item.setAttribute('aria-label', name)
      item.onchange = () => set(item.value)
      strip.append(item)
    }
    if (v.outline || d.settings.style === 'solid')
      add(d.settings.style === 'solid' ? 'Silhouette color' : 'Outline color', v.ink, (color) =>
        tweak(m, { ink: color }),
      )
    if (!['outline', 'solid'].includes(d.settings.style)) {
      for (const [i, [fill]] of v.layers.entries())
        add('Icon color ' + (i + 1), fill, (color) => {
          const values = Array.from({ length: v.layers.length }, (_, k) => d.settings.swatches[k] || null)
          values[i] = color
          tweak(m, { swatches: values })
        })
    }
    if (d.settings.swatches.length)
      strip.append(button('cd-link', 'Reset', () => tweak(m, { swatches: [] })))
    root.append(strip)
  }
  async function accept(m, save) {
    const d = m.iconDraft
    if (!messages.includes(m) || d.pending || !d.vector || drag || dialog.open || !home.hidden) return
    const current = activeDraft,
      board = Artboards.active(doc)
    const same = () => current === activeDraft && board === Artboards.active(doc) && messages.includes(m)
    const name = d.name.trim().slice(0, 90)
    if (!name) {
      d.error = 'Name your icon.'
      paint(m)
      return
    }
    const v = d.vector
    d.pending = true
    d.error = null
    paint(m)
    try {
      const k = 720 / Math.max(v.w, v.h)
      const c = await decode(url(v), Math.max(1, Math.round(v.w * k)), Math.max(1, Math.round(v.h * k)))
      if (!same() || drag || dialog.open || !home.hidden) return
      const src = c.toDataURL()
      if (save) {
        const entry = { id: id(), name, created: Date.now(), src, vector: v, w: v.w, h: v.h }
        await personalStore('put', entry)
        d.saved = entry.id
        if (same()) toast('Saved to My icons')
      } else {
        const o = A.layer(engine, doc, v, src, name)
        const next = engine.validate({ ...doc, things: [...doc.things, o] })
        d.placed = o.id
        try {
          LabUI.accept(next, [o.id])
        } catch (error) {
          d.placed = null
          throw error
        }
        toast('Icon added · Select Parts to edit individual regions')
      }
    } catch (error) {
      d.error = error.message
    } finally {
      d.pending = false
      if (same()) paint(m)
    }
  }
  function paint(m) {
    const root = roots.get(m),
      d = m.iconDraft
    if (!root) return
    root.replaceChildren()
    const v = d.vector,
      s = d.settings
    if (v) {
      const large = button('ct-compare', '', () => comparison(d), 'Compare original and icon')
      large.append(
        image(d.input.before, 'Source image'),
        el('span', '', '→'),
        image(url(v), 'Icon preview'),
      )
      root.append(large)
      const caption = el(
        'small',
        'cd-order',
        A.inventory(v).count +
          ' editable ' +
          (A.inventory(v).count === 1 ? 'part' : 'parts') +
          ' · ' +
          (d.model.removed ? 'Background removed' : 'Background kept'),
      )
      root.append(caption)
    }
    const styles = el('div', 'ct-styles')
    for (const [id, title] of Object.entries(A.styles)) {
      const b = button('border', '', () => tweak(m, { style: id }), title)
      if (v) {
        try {
          const preview = A.paint(d.model, A.change(s, { style: id }))
          b.append(image(url(preview), ''))
        } catch {}
      }
      b.append(
        el(
          'span',
          '',
          { flat: 'Flat', duo: 'Duo', solid: 'Solid', outline: 'Line', science: 'Shaded' }[id],
        ),
      )
      b.setAttribute('aria-pressed', String(id === s.style))
      styles.append(b)
    }
    root.append(styles)
    if (!['outline', 'solid'].includes(s.style))
      root.append(pick('Palette', A.themes, s.palette, (value) => tweak(m, { palette: value })))
    if (v) swatches(m, root)
    options(m, root)
    if (d.error) root.append(el('small', 'cd-warn', d.error))
    if (!v) return
    const name = el('input', 'ct-name')
    name.type = 'text'
    name.maxLength = 90
    name.value = d.name
    name.placeholder = 'Icon name'
    name.setAttribute('aria-label', 'Icon name')
    name.oninput = () => {
      d.name = name.value
    }
    const inserted = d.placed && doc.things.some((o) => o.id === d.placed)
    name.disabled = !!(d.saved || inserted)
    const row = el('div', 'cd-buttons')
    const insert = button('primary ct-insert', inserted ? 'Inserted' : 'Insert icon', () =>
      accept(m, false),
    )
    const save = button('border ct-save', d.saved ? 'Saved' : 'Save to My icons', () => accept(m, true))
    insert.disabled = !!inserted
    save.disabled = !!d.saved
    row.append(insert, save)
    root.append(name, row)
    root.append(
      button('cd-link ct-full', 'Open Image to icon…', () => {
        const { pixels } = d.input
        const canvas = emptyCanvas(pixels.width, pixels.height)
        canvas.getContext('2d').putImageData(pixels, 0, 0)
        iconStudio(canvas, d.name, d.settings)
      }),
    )
    root.append(
      el(
        'small',
        'cd-order',
        inserted
          ? 'Edit individual regions with Parts.'
          : 'The new icon contains vector paths and a preview. The source file stays separate.',
      ),
    )
    if (d.pending) for (const item of root.querySelectorAll('button,select,input')) item.disabled = true
  }
  function show(bubble, m) {
    const root = el('div', 'cd-analysis ct-icon')
    root.setAttribute('aria-label', 'Editable icon preview')
    roots.set(m, root)
    bubble.append(root)
    paint(m)
  }
  function sync() {
    for (const m of messages) {
      const d = m.iconDraft
      if (d?.placed && !d.pending && !doc.things.some((o) => o.id === d.placed)) {
        d.placed = null
        paint(m)
      }
    }
  }
  return { request, prepare, show, sync }
})()
