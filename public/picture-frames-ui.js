const PictureFrameUI = (() => {
  const P = PictureFrames
  const allowed = /\.(png|jpe?g|bmp|tiff?|webp|gif|nd2|czi|lif|lsm|dcm|mrc|mrcs|map|ccp4|rec|fits)$/i
  const label = (o) =>
    o.layerName ||
    o.iconName ||
    byId[o.key]?.label ||
    byId[o.key]?.name ||
    (P.empty(o) ? 'Empty frame' : 'Picture')
  const button = (key, glyph, title, plain = false) =>
    `<button type="button" class="border" data-pf="${key}" title="${esc(title)}" aria-label="${esc(title)}">${ico(glyph)}${plain ? '' : esc(title)}</button>`
  const input = (key, title, lo, hi, step = 1) =>
    `<label>${title}<input type="number" id="pf${key}" min="${lo}" max="${hi}" step="${step}"></label>`
  function open(source = null, replacement) {
    if (drag || document.querySelector('dialog[open]')) return
    if (source && (!P.supported(source) || source.locked))
      return toast('Select one unlocked image, icon, rectangle or ellipse.')
    const w = Math.min(doc.w * 0.64, 480),
      h = Math.min(doc.h * 0.6, 320)
    const target =
      source ||
      item('rect', (doc.w - w) / 2, (doc.h - h) / 2, w, h, { noFill: true, layerName: 'Picture frame' })
    const initial = clone(target.picture ?? P.initial(target))
    const project = doc,
      draft = activeDraft
    const hasData = Worksheets.dependents(doc, target.id).length > 0
    const root = document.createElement('dialog')
    root.id = 'pfStudio'
    root.setAttribute('aria-labelledby', 'pfTitle')
    const get = (k) => root.querySelector('#pf' + k),
      cmd = (k) => root.querySelector('[data-pf="' + k + '"]')
    const fits = [
      ['Cover', 'Fill'],
      ['Contain', 'Fit'],
      ['Stretch', 'Stretch'],
      ['Fixed', 'Fixed'],
    ]
    const corners = [
      ['rect', 'square', 'Rectangle'],
      ['round', 'square-round-corner', 'Rounded rectangle'],
      ['oval', 'circle', 'Ellipse'],
      ['hex', 'hexagon', 'Hexagon'],
      ['diamond', 'diamond', 'Diamond'],
    ]
    root.innerHTML = `<div class="pf-header">${ico('frame')}<h2 id="pfTitle">Picture frame</h2><span id="pfName" class="clip"></span><div class="spacer"></div>${button('close', 'x', 'Close', true)}</div>
      <div class="pf-body">
        <div id="pfSide">
          <div class="pf-title">Picture</div>
          <div class="pf-line">${button('file', 'image-plus', 'Choose image…')}${button('clear', 'eraser', 'Empty the frame', true)}
            <input id="pfFile" type="file" accept=".png,.jpg,.jpeg,.bmp,.tif,.tiff,.webp,.gif,.nd2,.czi,.lif,.lsm,.dcm,.mrc,.mrcs,.map,.ccp4,.rec,.fits" hidden></div>
          <div class="pf-line">${button('icons', 'shapes', 'Find an icon')}<span class="pf-muted">or drop a picture</span></div>
          <select id="pfLayer" aria-label="Copy from an open figure"><option value="">From an open figure…</option></select>
          <div class="pf-title">Frame shape</div><div class="pf-options">${corners.map(([id, g, t]) => button('shape-' + id, g, t, true)).join('')}</div>
          <div class="pf-pair">${input('W', 'Width', 1, 5000, 0.1)}${input('H', 'Height', 1, 5000, 0.1)}</div>
          <div class="pf-line"><label class="pf-check"><input id="pfOutline" type="checkbox">Border</label><div class="spacer"></div>
            <input id="pfStroke" aria-label="Border color" type="color"><input id="pfWeight" aria-label="Border width" type="number" min=".01" max="200" step=".25"></div>
          <div class="pf-line"><label class="pf-check"><input id="pfFill" type="checkbox">Background</label><div class="spacer"></div><input id="pfPaper" aria-label="Background color" type="color"></div>
          <div class="pf-title">Picture fit</div>
          <div class="pf-modes">${fits.map(([id, t]) => '<button type="button" data-pf="fit-' + id.toLowerCase() + '">' + t + '</button>').join('')}</div>
          <div id="pfFixed">${input('Width', 'Picture width (px)', 0.001, 50000, 0.1)}</div>
          <div class="pf-line"><div class="pf-anchor" id="pfAnchor">${Array.from({ length: 9 }, (_, i) => '<button type="button" data-pf="anchor-' + i + '" aria-label="Align ' + ['top', 'middle', 'bottom'][Math.floor(i / 3)] + ' ' + ['left', 'center', 'right'][i % 3] + '"><i></i></button>').join('')}</div>
          <div class="pf-pair">${input('X', 'Pan X (%)', -10000, 10000, 0.1)}${input('Y', 'Pan Y (%)', -10000, 10000, 0.1)}</div></div>
          <label>Zoom (%)<div class="pf-line"><input id="pfZoom" type="range" min="2" max="400" step="1"><input aria-label="Zoom percent" id="pfPercent" type="number" min="2" max="10000"></div></label>
          <label>Angle (°)<div class="pf-line">${button('turnLeft', 'rotate-ccw', 'Turn left', true)}<input id="pfAngle" type="range" min="-180" max="180" step="1">${button('turnRight', 'rotate-cw', 'Turn right', true)}<input aria-label="Rotation angle" type="number" id="pfDegrees" min="-360" max="360" step=".1"></div></label>
        </div>
        <div id="pfScene">
          <div id="pfStatus"></div>
          <div id="pfCanvas"><svg id="pfDrawing" xmlns="http://www.w3.org/2000/svg"></svg></div>
          <div id="pfHint">Drag to pan · Scroll to zoom · Double-click to center</div>
          <div id="pfBrowser" hidden><div class="pf-line"><input type="search" id="pfQuery" placeholder="Search Bio icons and ML icons" aria-label="Search icons">${button('back', 'x', 'Return to preview', true)}</div><div id="pfGrid"></div></div>
        </div>
      </div>
      <div class="pf-footer">${button('reset', 'rotate-ccw', 'Reset')}${source?.picture ? button('release', 'frame', 'Remove frame') : ''}
        <div class="pf-notice"><label class="pf-check" id="pfConsent" hidden><input id="pfDetach" type="checkbox">Detach linked measurements and keep their values</label><div role="status" id="pfError"></div></div>
        <button type="button" data-pf="apply" class="primary">${source ? 'Apply frame' : 'Add frame'}</button>
      </div>`
    document.body.append(root)
    const scenes = []
    for (const entry of FigureTabs.figures()) {
      const layers = entry.doc.things.filter(
        (v) => v !== source && P.supported(v) && !P.empty(v) && !v.hidden,
      )
      if (!layers.length) continue
      const group = document.createElement('optgroup')
      group.label = entry.doc.name
      for (const img of layers) {
        group.append(new Option(label(img), String(scenes.length)))
        scenes.push(img)
      }
      get('Layer').append(group)
    }
    get('Layer').hidden = !scenes.length
    const svg = get('Drawing'),
      stage = get('Canvas')
    let picture = clone(initial),
      changing = false,
      nextSource,
      shape,
      fit,
      current,
      busy = false,
      gesture,
      loadToken = 0,
      searchToken = 0
    const num = (k) => Number(get(k).value)
    const set = (k, n) => (get(k).value = Number(n.toFixed(5)))
    const fail = (text) => {
      get('Error').textContent = text
      cmd('apply').disabled = true
    }
    function values() {
      return P.validate({
        fit,
        shape,
        panX: num('X') / 100,
        panY: num('Y') / 100,
        zoom: num('Percent') / 100,
        angle: num('Degrees'),
        anchorX: picture.anchorX,
        anchorY: picture.anchorY,
        width: num('Width'),
        weight: num('Weight'),
        border: get('Outline').checked ? get('Stroke').value : 'none',
        background: get('Fill').checked ? get('Paper').value : 'none',
      })
    }
    function sync() {
      for (const [key, n] of Object.entries({
        W: target.w,
        H: target.h,
        X: picture.panX * 100,
        Y: picture.panY * 100,
        Weight: picture.weight,
        Width: picture.width,
        Zoom: picture.zoom * 100,
        Percent: picture.zoom * 100,
        Angle: picture.angle,
        Degrees: picture.angle,
      }))
        set(key, n)
      fit = picture.fit
      shape = picture.shape
      get('Outline').checked = picture.border !== 'none'
      get('Fill').checked = picture.background !== 'none'
      get('Paper').value = picture.background === 'none' ? '#ffffff' : picture.background
      get('Stroke').value = picture.border === 'none' ? '#303649' : picture.border
    }
    function transform(o) {
      const fw = num('W'),
        fh = num('H')
      if (fw < 0.001 || fw > 50000 || fh < 0.001 || fh > 50000)
        throw Error('Set a positive frame width and height.')
      o.x += (o.w - fw) / 2
      o.y += (o.h - fh) / 2
      o.w = fw
      o.h = fh
      return {
        values: values(),
        source: nextSource,
        action: changing ? (nextSource ? 'replace' : 'empty') : 'set',
        detach: get('Detach').checked,
      }
    }
    function render() {
      get('Consent').hidden = !(hasData && changing)
      try {
        const o = { ...target }
        const settings = transform(o)
        P.apply({ things: [] }, o, settings, byId)
        const f = o.picture
        get('Name').textContent = label(P.empty(o) ? o : nextSource || target)
        get('Fixed').hidden = fit !== 'fixed'
        get('Stroke').disabled = get('Weight').disabled = !get('Outline').checked
        get('Paper').disabled = !get('Fill').checked
        for (const [k] of fits)
          cmd('fit-' + k.toLowerCase()).setAttribute('aria-pressed', String(fit === k.toLowerCase()))
        for (const [k] of corners) cmd('shape-' + k).setAttribute('aria-pressed', String(shape === k))
        for (let i = 0; i < 9; i++)
          cmd('anchor-' + i).setAttribute(
            'aria-pressed',
            String(f.anchorX === (i % 3) / 2 && f.anchorY === Math.floor(i / 3) / 2),
          )
        const size = Math.max(o.w, o.h) * 0.07
        svg.setAttribute('viewBox', [-size, -size, o.w + 2 * size, o.h + 2 * size].join(' '))
        const view = {
          ...o,
          x: 0,
          y: 0,
          rot: 0,
          locked: false,
          hidden: false,
          opacity: 1,
          plane: undefined,
          clips: undefined,
          maskLayer: false,
        }
        svg.innerHTML =
          svgThing(view, P.empty(o)) +
          '<rect fill="none" stroke="#8878ce" stroke-width="1" stroke-dasharray="4 4" vector-effect="non-scaling-stroke" x="0" y="0" width="' +
          o.w +
          '" height="' +
          o.h +
          '"/>'
        current = o
        const rect = P.placement(o)
        const status = P.empty(o)
          ? 'Empty frame · the guide lines do not print'
          : (rect.covers
              ? 'Frame filled'
              : rect.visible
                ? 'Whole picture visible'
                : 'Picture clipped or offset') +
            ' · ' +
            Number(rect.width.toFixed(1)) +
            ' × ' +
            Number(rect.height.toFixed(1)) +
            ' px'
        get('Status').textContent = status
        const bar = o.scaleBar && ScaleMarks.plan(o)
        get('Error').textContent =
          bar?.warning || (!P.empty(o) && fit === 'stretch' ? 'Stretch can change image proportions.' : '')
        cmd('clear').disabled = P.empty(o)
        cmd('apply').disabled = busy || (hasData && changing && !get('Detach').checked)
      } catch (e) {
        current = null
        fail(e.message)
      }
    }
    function adjust(dx = 0, dy = 0) {
      set('X', Math.max(-10000, Math.min(10000, 100 * dx)))
      set('Y', Math.max(-10000, Math.min(10000, 100 * dy)))
      render()
    }
    function commit(release = false) {
      if (project !== doc || activeDraft !== draft) return fail('Reopen the frame on the same figure.')
      try {
        const final = clone(doc)
        const o = source ? final.things.find((v) => v.id === target.id) : clone(target)
        if (!source) final.things.push(o)
        const params = release ? { action: 'release' } : transform(o)
        P.apply(final, o, params, byId)
        const checked = engine.validate(final)
        root.close()
        mode = 'select'
        toolbar()
        change(() => {
          doc = checked
          sel = [o.id]
        })
      } catch (e) {
        fail(e.message)
      }
    }
    function restore(reset = false) {
      loadToken++
      busy = false
      changing = false
      nextSource = null
      get('Detach').checked = false
      if (reset) {
        picture = clone(initial)
        sync()
        get('Browser').hidden = true
      }
      render()
    }
    async function replace(data) {
      const token = ++loadToken
      get('Browser').hidden = true
      busy = true
      cmd('apply').disabled = true
      get('Error').textContent = 'Opening picture…'
      try {
        let picked
        if (data.file) {
          const file = data.file
          if (!allowed.test(file.name)) throw Error('Choose a supported image file.')
          const loaded = await PanelStudio.fromFile(file)
          picked = loaded.doc.things[0]
          if (loaded.note) toast(loaded.note)
        } else if (data.personal) {
          const entry = await personalStore('get', data.personal)
          if (!entry) throw Error('Choose an available personal icon.')
          const { src, vector, trace, pdbCode, name: iconName } = entry
          const v = entry.editable ? clone(entry.editable) : { src, vector, trace, pdbCode }
          picked = { ...v, kind: v.key ? 'icon' : 'image', iconName, w: entry.w, h: entry.h }
        } else picked = data
        if (!P.supported(picked) || P.empty(picked)) throw Error('Choose a photo or an icon.')
        if (picked.key) await loadIcon(picked.key)
        if (token !== loadToken || !root.open) return
        nextSource = picked
        changing = true
        busy = false
        get('Detach').checked = false
        render()
      } catch (e) {
        if (token !== loadToken || !root.open) return
        busy = false
        render()
        get('Error').textContent = e.message
      }
    }
    function search() {
      const token = ++searchToken,
        grid = get('Grid'),
        q = get('Query').value.trim()
      const results = q ? engine.search(q, 60) : ordered.slice(0, 60)
      grid.replaceChildren()
      grid.scrollTop = 0
      if (!results.length) grid.textContent = 'No matching icons.'
      results.forEach(async (v) => {
        const ref = byId[v.id],
          el = document.createElement('button'),
          img = document.createElement('img'),
          title = document.createElement('span')
        if (!ref) return
        el.type = 'button'
        el.dataset.pf = 'art-' + v.id
        el.title = title.textContent = nameOf(ref)
        img.alt = ''
        el.append(img, title)
        grid.append(el)
        try {
          const url = await loadIcon(v.id)
          if (token === searchToken) img.src = url
        } catch {
          el.disabled = true
        }
      })
    }
    root.onclick = (e) => {
      const key = e.target.closest('[data-pf]')?.dataset.pf
      if (!key) return
      if (key === 'close') return root.close()
      if (key === 'apply' || key === 'release') return commit(key === 'release')
      if (key === 'reset') return restore(true)
      if (key === 'file') return get('File').click()
      if (key === 'icons') {
        get('Browser').hidden = false
        search()
        get('Query').focus()
        return
      }
      if (key === 'back') {
        get('Browser').hidden = true
        return
      }
      if (key.startsWith('art-')) return replace({ kind: 'icon', key: key.slice(4) })
      if (key === 'clear') {
        loadToken++
        busy = false
        changing = true
        nextSource = null
        get('Detach').checked = false
        get('Browser').hidden = true
      }
      if (key.startsWith('shape-')) shape = key.slice(6)
      if (key.startsWith('fit-')) {
        const mode = key.slice(4)
        if (mode === 'fixed' && mode !== fit && current && !P.empty(current))
          set('Width', Math.min(50000, P.placement(current).width))
        fit = mode
        set('Percent', 100)
        set('Zoom', 100)
        return adjust()
      }
      if (key.startsWith('anchor-')) {
        const idx = Number(key.slice(7))
        picture.anchorX = (idx % 3) / 2
        picture.anchorY = Math.floor(idx / 3) / 2
        return adjust()
      }
      if (key === 'turnLeft' || key === 'turnRight') {
        const degrees = ((num('Degrees') + (key === 'turnLeft' ? -90 : 90) + 900) % 360) - 180
        set('Degrees', degrees)
        set('Angle', degrees)
      }
      render()
    }
    get('File').onchange = (e) => {
      const file = e.target.files[0]
      e.target.value = ''
      if (file) replace({ file })
    }
    get('Layer').onchange = (e) => {
      const value = e.target.value
      e.target.value = ''
      if (value !== '') replace(scenes[Number(value)])
    }
    root.oninput = (e) => {
      const key = e.target.id.slice(2)
      if (key === 'Query') return search()
      if (['File', 'Layer'].includes(key)) return
      const other = { Percent: 'Zoom', Zoom: 'Percent', Degrees: 'Angle', Angle: 'Degrees' }[key]
      if (other) set(other, num(key))
      render()
    }
    const point = (e) => new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse())
    svg.onpointerdown = (e) => {
      if (!current || P.empty(current) || e.button !== 0 || gesture) return
      svg.setPointerCapture(e.pointerId)
      gesture = {
        id: e.pointerId,
        p: point(e),
        x: num('X') / 100,
        y: num('Y') / 100,
        w: current.w,
        h: current.h,
      }
    }
    svg.onpointermove = (e) => {
      if (!gesture || gesture.id !== e.pointerId) return
      const p = point(e)
      adjust(gesture.x + (p.x - gesture.p.x) / gesture.w, gesture.y + (p.y - gesture.p.y) / gesture.h)
    }
    svg.onlostpointercapture = svg.onpointercancel = () => {
      gesture = null
    }
    svg.ondblclick = () => {
      picture.anchorX = picture.anchorY = 0.5
      adjust()
    }
    stage.addEventListener(
      'wheel',
      (e) => {
        if (!current || P.empty(current)) return
        e.preventDefault()
        const z = Math.min(10000, Math.max(2, num('Percent') * Math.exp(-e.deltaY * 0.0015)))
        set('Percent', z)
        set('Zoom', z)
        render()
      },
      { passive: false },
    )
    root.ondragover = (e) => e.preventDefault()
    root.ondrop = (e) => {
      e.preventDefault()
      const data = dropped(e)
      if (data) replace(data)
    }
    root.onclose = () => {
      loadToken++
      searchToken++
      root.remove()
    }
    root.showModal()
    sync()
    icons()
    render()
    if (replacement) replace(replacement)
  }
  function dropped(e, k = e.dataTransfer.getData('text/cellfolio')) {
    if (Object.hasOwn(byId, k)) return { kind: 'icon', key: k }
    const personal = e.dataTransfer.getData('text/cellfolio-personal')
    if (personal) return { personal }
    const files = e.dataTransfer.files
    if (files.length === 1 && allowed.test(files[0].name)) return { file: files[0] }
  }
  function drop(e, k) {
    const id = e.target.closest('[data-id]')?.dataset.id
    const target = id && doc.things.find((o) => o.id === id && o.picture && !o.locked && !o.hidden)
    if (!target) return false
    const data = dropped(e, k)
    if (!data) return false
    e.preventDefault()
    e.stopImmediatePropagation()
    setSelection([target.id])
    open(target, data)
    return true
  }
  return { open, drop }
})()
acts.newPictureFrame = () => PictureFrameUI.open()
acts.pictureFrame = () =>
  PictureFrameUI.open(sel.length === 1 && PictureFrames.supported(one()) ? one() : null)
