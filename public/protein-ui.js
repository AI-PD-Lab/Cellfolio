// Local style editor shared by file import, accession lookup, the desktop
// bridges and drawings already placed on the current artboard.
const ProteinUI = (() => {
  const P = ProteinArt
  const button = (k, label, active = false, art = '') =>
    '<button type="button" data-pr="' +
    k +
    '" class="' +
    (active ? 'is-pr' : '') +
    '" aria-pressed="' +
    active +
    '">' +
    art +
    esc(label) +
    '</button>'
  const options = (list, v) =>
    Object.entries(list)
      .map(
        ([k, label]) =>
          '<option value="' + esc(k) + '"' + (v === k ? ' selected' : '') + '>' + esc(label) + '</option>',
      )
      .join('')
  const toggle = (k, label, on) =>
    '<label class="prToggle"><input type="checkbox" id="pr-' +
    k +
    '"' +
    (on ? ' checked' : '') +
    '>' +
    esc(label) +
    '</label>'
  const select = (k, label, list, v) =>
    '<label>' + label + '<select data-pr-field="' + k + '">' + options(list, v) + '</select></label>'
  const color = (k, label, v) =>
    '<label>' + label + '<input type="color" data-pr-field="' + k + '" value="' + esc(v) + '"></label>'
  const range = (k, label, v, a, b, step = 0.01, unit = '%') =>
    '<label class="prRange"><span>' +
    label +
    '</span><output id="prOut-' +
    k +
    '">' +
    valueText(v, unit) +
    '</output><input type="range" min="' +
    a +
    '" max="' +
    b +
    '" step="' +
    step +
    '" value="' +
    v +
    '" data-pr-field="' +
    k +
    '" data-unit="' +
    unit +
    '"></label>'
  const valueText = (v, u) => Math.round(v * (u === '%' ? 100 : 1)) + u
  const wrap = (a) => Math.round(((((a + 180) % 360) + 360) % 360) - 180)
  const svg = (trace) =>
    '<svg width="512" height="512" viewBox="0 0 256 256" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
    P.markup(trace) +
    '</svg>'
  const iconKey = (k) => P.styles[k]
  async function thumbnail(trace) {
    const img = new Image()
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg(trace))
    await img.decode()
    const c = emptyCanvas(512, 512)
    c.getContext('2d').drawImage(img, 0, 0, 512, 512)
    return c.toDataURL()
  }
  function open({ data, name, pdbCode, layer }) {
    if (layer && ((!layer.trace?.drawing && !P.fromIcon(layer)) || layer.locked))
      throw Error('Choose an unlocked protein with an editable 3D view.')
    const load = (model) => (data == null ? P.bundled(pdbCode, model) : P.parse(data, model))
    let parsed = layer?.trace?.drawing ? null : load()
    const original = layer?.trace
    function starting() {
      if (original) return clone(original.drawing)
      const included = []
      let n = 0
      for (const c of parsed.chains) {
        if (n + c.points.length > P.maxSites || included.length >= P.maxChains) continue
        n += c.points.length
        included.push(c.key)
      }
      if (!included.length) throw Error('Choose a smaller drawing from the source viewer.')
      return P.sketch(parsed, included)
    }
    let drawing = starting(),
      view = P.style(original?.view || {}, drawing)
    if (!original && drawing.chains.length === 1) view.mode = 'length'
    const originalView = clone(view)
    if (dialog.open) dialog.close()
    const q = (k) => $('#pr-' + k)
    modal(
      layer ? 'Edit 3D view' : 'Style protein',
      '<div class="pr"><div class="prMain"><div class="prTop"><strong id="prSummary"></strong><button type="button" data-pr="reset">' +
        ico('rotate-ccw') +
        'Reset</button></div>' +
        '<div id="prScene" tabindex="0" role="img" aria-label="Protein illustration. Drag or use arrow keys to rotate. Shift with an arrow key rolls the drawing."></div>' +
        '<div class="prHint"><span>Drag to turn · Shift-drag to roll · Scroll to zoom</span>' +
        button('paper', 'Paper') +
        '</div>' +
        '<div id="pr-looks"></div></div>' +
        '<div class="prSettings"><label>Icon name<input id="pr-name" maxlength="96" required type="text"></label><div id="pr-tabs"></div><div id="pr-fields"></div></div></div>' +
        '<div class="prEnd"><div>' +
        toggle('retain', 'Keep editable 3D view', true) +
        toggle('save', 'Save ' + (layer ? 'a copy ' : '') + 'to My icons', !layer) +
        (!layer ? toggle('insert', 'Add to figure', true) : '') +
        '</div>' +
        '<span id="pr-note"></span><span id="pr-error" role="alert"></span><button type="submit" class="primary">' +
        (layer ? 'Apply changes' : 'Save icon') +
        '</button></div>',
    )
    const scene = $('#prScene'),
      form = dialog.querySelector('form'),
      submit = form.querySelector('button.primary')
    q('name').value = (name || 'Protein illustration').slice(0, 96)
    let tab = 'look',
      current = null,
      frame = null,
      busy = false,
      gesture = null
    const setting = (k) => dialog.querySelector('[data-pr-field="' + k + '"]')
    const over = (k) => (view.chains || []).find((c) => c.key === k) || {}
    function changeOverride(key, values) {
      const record = { key, ...over(key), ...values }
      for (const k of Object.keys(record)) if (record[k] == null || record[k] === false) delete record[k]
      view.chains = (view.chains || []).filter((v) => v.key !== key)
      if (Object.keys(record).length > 1) view.chains.push(record)
    }
    const visible = () => drawing.chains.filter((c) => !over(c.key).hidden)
    function info() {
      q('note').textContent = q('retain').checked
        ? 'The editable icon includes a simplified 3D drawing of included chains, even if hidden. The original file is discarded.'
        : 'Only the current 2D projection will be saved. You can still recolor individual paths.'
      if (layer?.parts || layer?.partSets)
        q('note').textContent += ' Changing the view resets individual path edits.'
      submit.disabled = busy || !current || (!layer && !q('save').checked && !q('insert').checked)
      if (!layer) submit.textContent = q('save').checked ? 'Save icon' : 'Add to figure'
    }
    function guide() {
      const list = visible()
      const count = list.reduce((n, c) => n + c.xyz.length / 3, 0)
      $('#prSummary').textContent =
        'Model ' +
        drawing.model +
        ' · ' +
        list.length +
        (list.length === 1 ? ' chain' : ' chains') +
        ' · ' +
        count.toLocaleString() +
        ' positions'
    }
    function render() {
      if (frame) cancelAnimationFrame(frame)
      frame = null
      if (!form.isConnected) return
      try {
        const t = P.project(drawing, view)
        current = t
        scene.innerHTML = svg(t)
        q('error').textContent = ''
      } catch (e) {
        scene.replaceChildren()
        current = null
        q('error').textContent = e.message
      }
      guide()
      info()
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(render)
    }
    function populate() {
      q('looks').innerHTML = Object.entries(P.styles)
        .map(([k, label]) => {
          // Use the active drawing for small previews, sampling only visible
          // strokes on particularly long paths.
          const trace = current || original
          let mark = ''
          if (trace) {
            const stride = Math.max(1, Math.floor(trace.segments.length / 500))
            const w =
              k === 'cloud' || k === 'silhouette'
                ? 15
                : k === 'beads'
                  ? 10
                  : k === 'band'
                    ? 12
                    : k === 'tube'
                      ? 8
                      : 4
            const segments = trace.segments.filter((_, i) => i % stride === 0)
            const t = {
              segments,
              illustration: { ...trace.illustration, style: k, widths: segments.map(() => w) },
            }
            mark = svg(t)
          }
          return button('style:' + k, iconKey(k), k === view.style, mark)
        })
        .join('')
      q('tabs').innerHTML =
        button('tab:look', 'Style', tab === 'look') +
        button('tab:turn', 'Camera', tab === 'turn') +
        button('tab:chains', 'Chains', tab === 'chains')
      let html = ''
      if (tab === 'look') {
        const swatches = Object.entries(P.palettes)
          .map(([k, v]) =>
            button(
              'palette:' + k,
              k[0].toUpperCase() + k.slice(1),
              k === view.palette,
              '<span class="prColors">' +
                v.map((c) => '<i style="background:' + c + '"></i>').join('') +
                '</span>',
            ),
          )
          .join('')
        html =
          select('mode', 'Color', P.modes, view.mode) +
          (view.mode === 'one'
            ? color('base', 'Main color', view.base)
            : '<div class="prPalettes">' + swatches + '</div>') +
          range('size', 'Width', view.size, 0.2, 3) +
          (view.style !== 'silhouette' ? range('depth', 'Depth shading', view.depth, 0, 1) : '') +
          (['cloud', 'tube', 'band', 'beads'].includes(view.style)
            ? range('light', 'Highlight', view.light, 0, 1)
            : '') +
          '<div class="prEdge">' +
          range('edge', 'Outline', view.edge, 0, 1) +
          color('ink', 'Ink', view.ink) +
          '</div>'
      } else if (tab === 'turn') {
        html =
          '<div class="prAngles">' +
          ['Front', 'Left', 'Right', 'Top', 'Back', 'Bottom'].map((s) => button('angle:' + s, s)).join('') +
          '</div>' +
          range('yaw', 'Turn', view.yaw, -180, 180, 1, '°') +
          range('pitch', 'Tilt', view.pitch, -180, 180, 1, '°') +
          range('roll', 'Roll', view.roll, -180, 180, 1, '°') +
          range('perspective', 'Perspective', view.perspective, 0, 1) +
          range('fit', 'Fit in frame', view.fit, 0.25, 1) +
          range('smooth', 'Curve smoothing', view.smooth, 0, 1) +
          '<p>Illustration only. Width and shading describe the drawing. They do not measure molecular volume or surface area.</p>'
      } else {
        const kset = new Set(drawing.chains.map((c) => c.key))
        if (parsed?.models.length > 1)
          html += select(
            'model',
            'Model',
            Object.fromEntries(parsed.models.map((m) => [m, 'Model ' + m])),
            String(drawing.model),
          )
        if (parsed && parsed.chains.length !== kset.size)
          html +=
            '<p>Included ' +
            kset.size +
            ' of ' +
            parsed.chains.length +
            ' chains. Choose up to 10,000 positions. Excluded chains are removed when saving.</p>'
        html +=
          '<div class="prActions">' +
          button('all', 'Show included') +
          button('clear', 'Clear colors') +
          '</div>'
        const list = parsed?.chains || drawing.chains
        html +=
          '<div class="prChains">' +
          list
            .map((c, i) => {
              const enabled = kset.has(c.key)
              const v = over(c.key)
              const pos = drawing.chains.findIndex((t) => t.key === c.key)
              const size = c.points?.length || c.xyz.length / 3
              const base =
                v.color ||
                (view.mode === 'one'
                  ? view.base
                  : P.palettes[view.palette][pos % P.palettes[view.palette].length])
              return (
                '<div class="prChain' +
                (v.hidden ? ' prMuted' : '') +
                '"><div class="prChainTitle"><span><strong>Chain ' +
                esc(c.key) +
                '</strong><small>' +
                size +
                ' positions</small></span>' +
                (enabled
                  ? button('vis:' + i, v.hidden ? 'Show' : 'Hide') + button('only:' + i, 'Solo')
                  : '') +
                (parsed ? button('use:' + i, enabled ? 'Exclude' : 'Include') : '') +
                '</div>' +
                (enabled
                  ? '<div class="prChainInk">' +
                    color('color:' + i, 'Color', base) +
                    range('width:' + i, 'Width', v.size || 1, 0.2, 3) +
                    '</div>'
                  : '') +
                '</div>'
              )
            })
            .join('') +
          '</div>'
      }
      const last = q('fields').scrollTop
      q('fields').innerHTML = html
      q('fields').scrollTop = last
      info()
    }
    function redraw() {
      render()
      populate()
    }
    function updateNumber(k, v) {
      view[k] = v
      const el = setting(k)
      if (!el) return
      el.value = v
      $('#prOut-' + k).value = valueText(v, el.dataset.unit)
    }
    const at = (i) => (parsed?.chains || drawing.chains)[i]
    function setIncluded(keys) {
      drawing = P.sketch(parsed, keys)
      view.chains = (view.chains || []).filter((t) => keys.includes(t.key))
    }
    function changeModel(m) {
      const old = parsed
      try {
        parsed = load(m)
        drawing = starting()
        view.chains = []
      } catch (e) {
        parsed = old
        throw e
      }
    }
    form.oninput = (e) => {
      const el = e.target,
        k = el.dataset.prField
      if (!k) {
        info()
        return
      }
      try {
        const [key, i] = k.split(':')
        if (key === 'model') {
          changeModel(+el.value)
          redraw()
          return
        }
        if (key === 'mode') {
          view.mode = el.value
          redraw()
          return
        }
        if (key === 'color') changeOverride(at(i).key, { color: el.value })
        else if (key === 'width') {
          changeOverride(at(i).key, { size: +el.value })
          document.getElementById('prOut-' + k).value = valueText(+el.value, '%')
        } else if (el.type === 'range') updateNumber(k, +el.value)
        else view[k] = el.value
        schedule()
      } catch (err) {
        populate()
        q('error').textContent = err.message
      }
    }
    form.onclick = (e) => {
      const v = e.target.closest('[data-pr]')?.dataset.pr
      if (!v) return
      const [cmd, arg] = v.split(':')
      try {
        if (cmd === 'reset') {
          view = clone(originalView)
          if (parsed && parsed.model !== (original?.drawing?.model || firstModel)) parsed = load(firstModel)
          drawing = starting()
        } else if (cmd === 'tab') {
          tab = arg
          q('fields').scrollTop = 0
          populate()
          return
        } else if (cmd === 'style') view.style = arg
        else if (cmd === 'palette') view.palette = arg
        else if (cmd === 'angle') {
          const [a, b] = {
            Front: [0, 0],
            Left: [-90, 0],
            Right: [90, 0],
            Top: [0, 90],
            Bottom: [0, -90],
            Back: [180, 0],
          }[arg]
          Object.assign(view, { yaw: a, pitch: b, roll: 0 })
        } else if (cmd === 'paper') {
          const isPaper = scene.classList.toggle('prWhite')
          const t = e.target.closest('[data-pr]')
          t.textContent = isPaper ? 'Grid' : 'Paper'
          return
        } else if (cmd === 'vis' || cmd === 'only') {
          const key = at(arg).key
          if (cmd === 'only')
            for (const c of drawing.chains) changeOverride(c.key, { hidden: c.key !== key })
          else changeOverride(key, { hidden: !over(key).hidden })
        } else if (cmd === 'use') {
          const key = at(arg).key,
            keys = drawing.chains.map((c) => c.key)
          setIncluded(keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key])
        } else if (cmd === 'all') for (const c of drawing.chains) changeOverride(c.key, { hidden: false })
        else if (cmd === 'clear') for (const c of drawing.chains) changeOverride(c.key, { color: null })
        redraw()
      } catch (e) {
        q('error').textContent = e.message
      }
    }
    const firstModel = drawing.model
    scene.onpointerdown = (e) => {
      if (e.button !== 0) return
      gesture = {
        x: e.clientX,
        y: e.clientY,
        yaw: view.yaw,
        pitch: view.pitch,
        roll: view.roll,
        rolling: e.shiftKey,
      }
      scene.setPointerCapture(e.pointerId)
      scene.classList.add('spin')
    }
    scene.onpointermove = (e) => {
      if (!gesture) return
      const p = gesture
      if (p.rolling) updateNumber('roll', wrap(p.roll + (e.clientX - p.x) * 0.6))
      else {
        updateNumber('yaw', wrap(p.yaw + (e.clientX - p.x) * 0.6))
        updateNumber('pitch', wrap(p.pitch + (e.clientY - p.y) * 0.6))
      }
      schedule()
    }
    scene.onpointercancel =
      scene.onlostpointercapture =
      scene.onpointerup =
        () => {
          if (!gesture) return
          gesture = null
          scene.classList.remove('spin')
          redraw()
        }
    scene.onkeydown = (e) => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp'].includes(e.key)) return
      e.preventDefault()
      const k = e.shiftKey ? 'roll' : ['ArrowLeft', 'ArrowRight'].includes(e.key) ? 'yaw' : 'pitch'
      updateNumber(k, wrap(view[k] + (['ArrowLeft', 'ArrowUp'].includes(e.key) ? -5 : 5)))
      schedule()
    }
    scene.onwheel = (e) => {
      e.preventDefault()
      updateNumber(
        'fit',
        Math.max(0.25, Math.min(1, Math.round((view.fit - 0.0015 * e.deltaY) * 100) / 100)),
      )
      schedule()
    }
    form.onsubmit = async (e) => {
      e.preventDefault()
      if (busy) return
      render()
      if (!current || submit.disabled) return
      const iconName = q('name').value.trim()
      if (!iconName) {
        q('error').textContent = 'Give the illustration a name.'
        return
      }
      const retain = q('retain').checked
      const save = q('save').checked,
        insert = layer || q('insert').checked
      const trace = retain ? current : P.fixed(current)
      busy = true
      info()
      try {
        const attrs = { trace, iconName, ...(pdbCode ? { pdbCode } : {}) }
        const itemId = layer?.id || id()
        const src = await thumbnail(trace)
        if (!form.isConnected || !dialog.open) return
        attrs.src = src
        let next
        if (insert) {
          if (!layer && doc.things.length >= 1500)
            throw Error('The page is full. Save to My icons or choose another page.')
          const side = Math.min(300, Math.min(doc.w, doc.h) * 0.42)
          const [x, y, w, h] = ScienceData.placement(doc, side, side)
          const placed = layer
            ? { ...layer, ...attrs }
            : item('image', x, y, w, h, { ...attrs, id: itemId })
          if (layer) {
            placed.kind = 'image'
            delete placed.key
            delete placed.illustration
            delete placed.parts
            delete placed.partSets
            delete placed.inkMap
          }
          if (layer?.layerName === layer?.iconName) placed.layerName = iconName
          next = engine.validate({
            ...doc,
            things: layer ? doc.things.map((o) => (o === layer ? placed : o)) : doc.things.concat(placed),
          })
        }
        if (save) {
          if (!form.isConnected || !dialog.open) return
          await personalStore('put', {
            id: id(),
            name: iconName,
            created: Date.now(),
            w: 512,
            h: 512,
            src,
            editable: attrs,
            pdbCode,
          })
        }
        if (!form.isConnected || !dialog.open) return
        dialog.close()
        if (save) openPanel('personal')
        if (next) {
          mode = 'select'
          toolbar()
          change(() => {
            doc = next
            sel = [itemId]
          })
        }
        if (save) toast('Saved to My icons')
      } catch (e) {
        if (!form.isConnected) return
        q('error').textContent = e.message
        busy = false
        info()
      }
    }
    redraw()
    if (parsed && parsed.chains.length !== drawing.chains.length)
      q('error').textContent = 'Only some chains fit. Review the Chains tab before placing.'
  }
  async function readFile(file) {
    const limit = P.limit
    if (file.size > limit) throw Error('Choose a file up to 24 MB.')
    if (!/\.gz$/i.test(file.name)) return file.text()
    const reader = file.stream().pipeThrough(new DecompressionStream('gzip')).getReader()
    const decoder = new TextDecoder()
    let text = '',
      size = 0
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        size += value.byteLength
        if (size > limit) throw Error('Choose a file up to 24 MB after decompression.')
        text += decoder.decode(value, { stream: true })
      }
      return text + decoder.decode()
    } finally {
      await reader.cancel().catch(() => {})
    }
  }
  async function file(file) {
    try {
      open({ data: await readFile(file), name: file.name.replace(/(?:\.[^.]+)?\.gz$|\.[^.]+$/i, '') })
    } catch (e) {
      toast(e.message)
    }
  }
  return { open, file, readFile }
})()
function proteinPreview(data, name, pdbCode) {
  ProteinUI.open({ data, name, pdbCode })
}
acts.editProtein = () => {
  const layer = one()
  const entry = ProteinArt.fromIcon(layer)
  if (sel.length !== 1 || (!layer?.trace?.drawing && !entry))
    return toast('Select a protein icon with an editable 3D view.')
  try {
    ProteinUI.open({
      layer,
      name: layer.iconName || byId[layer.key]?.name,
      pdbCode: layer.pdbCode || entry,
    })
  } catch (e) {
    toast(e.message)
  }
}
acts.fixProtein = () => {
  try {
    const result = engine.author.edit(doc, [{ op: 'protein', ids: sel, options: { action: 'fix' } }])
    change(() => {
      doc = result.doc
      sel = result.selection
    })
    toast('Kept the current projection. Undo to restore the editable view.')
  } catch (e) {
    toast(e.message)
  }
}
