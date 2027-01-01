// File references and physical values live only while this panel is open.
const ProteinMapsUI = (() => {
  const P = ProteinArt,
    G = P.maps,
    D = P.mapDrawing
  const dimensions = (size) => size.join(' × ')
  const physical = (n) => Number(n.toPrecision(4)).toString()
  const colors = ['#397da2', '#1b9482', '#6753c4', '#d46640', '#344262', '#a6b0bd']
  const toneLabel = (v, unit) =>
    unit === 'px'
      ? Number(v.toFixed(2)) + ' px'
      : (unit === '%' ? Number((v * 100).toFixed(1)) : Math.round(v)) + unit
  const offsets = { x: 0, y: 0, z: 0, scale: 1, flip: 'off', turnX: 0, turnY: 0, turnZ: 0 }
  const moved = (v) => Object.keys(offsets).some((k) => v[k] !== offsets[k])
  function create({ form, q, button, range, select, color, read, accept, redraw, schedule }) {
    let file = null,
      section = 'view',
      pending = null,
      warning = ''
    const active = () => form.isConnected && dialog.open && !!q('mapPanel')
    const header = (grid, v) => {
      const position = G.policies[grid.placement]
      return `<strong id="pr-mapAnchor" class="${grid.placement === 'center' ? 'prMapManual' : ''}">${position}${moved(v) ? ' · adjusted' : ''}</strong>`
    }
    function hist(grid, v) {
      const data = G.decode(grid),
        bins = new Array(56).fill(0)
      for (const n of data) bins[Math.min(55, Math.floor((n / 256) * 56))]++
      const max = Math.sqrt(Math.max(...bins))
      return `<div class="prMapHist" aria-hidden="true">${bins.map((n) => `<i style="height:${(Math.sqrt(n) * 100) / max}%"></i>`).join('')}<b id="pr-mapLimit" style="left:${v.level * 100}%"></b></div>`
    }
    const input = `<input type="file" id="pr-mapFile" hidden accept=".map,.mrc,.mrcs,.ccp4,.rec">`
    function fields() {
      const { drawing, view, volume, parsed } = read(),
        grid = drawing.density,
        v = view.density
      const intro = G.hasSource(parsed)
        ? 'Use a map in the same XYZ coordinates as the open model. Check placement before saving.'
        : 'This illustration has no source coordinates. Center the map by eye, or open a coordinate file first to use its position.'
      let body
      if (pending)
        body = `<div class="prMapOpen"><strong>Sampling volume…</strong><progress id="pr-mapProgress" max="1"></progress>${button('map:cancel', 'Cancel')}</div>`
      else if (!grid)
        body = `<div class="prMapOpen">${ico('layers')}<strong>Show a volume with this model</strong><span>Drop a local MRC or CCP4 map here</span>${button('map:pick', 'Choose a map')}</div>
        <p>${intro}</p>
        <div class="prMapTypes"><b>Mesh &amp; sections</b><span>Trace contours in one or more directions. Move a slice through the model.</span><b>Surface &amp; outline</b><span>Show the level you choose in solid color, with shading or as an outline.</span></div>
        <p>The map is sampled for illustration. Use Image Lab for measurements.</p>`
      else {
        const record = volume?.info
        const slider = (k, label, step = 0.01, unit = '%', lo = D.ranges[k][0], hi = D.ranges[k][1]) =>
          range('map:' + k, label, v[k], lo, hi, step, unit)
        const option = (k, label, list) => select('map:' + k, label, list, v[k])
        const description =
          grid.placement === 'center'
            ? 'Manual placement. Check scale and orientation.'
            : 'The drawing and volume must already share the same coordinates.'
        const volumeTitle = file?.name || 'Saved display grid'
        body = `<div class="prMapHeading"><div><b title="${esc(volumeTitle)}">${esc(volumeTitle)}</b><span>${dimensions(grid.size)} · ${header(grid, v)}</span></div>${button('map:toggle', v.hidden ? 'Show' : 'Hide', v.hidden)}</div>
       ${warning ? `<span class="prMapWarning">${esc(warning)}</span>` : ''}
       <div class="prMapTabs">${[
         ['view', 'View'],
         ['position', 'Position'],
         ['source', 'Source'],
       ]
         .map(([key, title]) => button('map:' + key, title, section === key))
         .join('')}</div>`
        if (section === 'view') {
          const wires = ['mesh', 'contours', 'slice', 'outline'].includes(v.mode),
            slice = v.mode === 'slice'
          body += `<div class="prMapPair">
           ${option('mode', 'Style', D.modes)}
           ${option('position', 'Draw', { back: 'Behind model', front: 'In front' })}</div>
           <div class="prMapLevel">${hist(grid, v)}${slider('level', 'Contour level', 0.005)}
           <span id="pr-mapValue"></span></div>
           <div class="prMapColor">${color('map:color', 'Map color', v.color)}
             <div>${colors.map((c) => `<button type="button" data-pr="map:${c}" style="--map-ink:${c}" title="${c}" aria-label="Set map color to ${c}"></button>`).join('')}</div>
           </div>
           <div class="prMapPair">${wires ? slider('width', 'Line width', 0.05, 'px') : ''}${slider('opacity', 'Opacity')}</div>
           <div class="prMapPair">${option('axis', slice ? 'Slice axis' : 'Cut axis', { x: 'X · side', y: 'Y · top', z: 'Z · front' })}
           ${slice ? slider('slice', 'Section') : ['mesh', 'contours'].includes(v.mode) ? slider('spacing', 'Plane step', 1, '') : ''}</div>
           ${slice ? '' : `<div class="prMapPair">${slider('from', 'Start', 0.01, '%', 0, 0.99)}${slider('to', 'End', 0.01, '%', 0.01, 1)}</div>`}
           <div class="prMapFoot">${button('map:resetStyle', 'Reset style')}${button('map:remove', 'Remove map')}</div>`
        } else if (section === 'position') {
          const policies =
            G.hasSource(parsed) && record?.spacing
              ? {
                  auto: G.policies.auto,
                  ...(record.origin ? { origin: G.policies.origin } : {}),
                  start: G.policies.start,
                  center: G.policies.center,
                }
              : { center: G.policies.center }
          body += `${volume ? select('map:placement', 'Place relative to the model', policies, volume.placement in policies ? volume.placement : 'center') : ''}<p>${description}${record?.conflict ? ' Origin and starts disagree. Auto uses the origin.' : ''}</p>
           <div class="prMapPair">${slider('scale', 'Map size')}${option('flip', 'Mirror grid', { off: 'None', x: 'X', y: 'Y', z: 'Z' })}</div>
           ${slider('x', 'Move X')}${slider('y', 'Move Y')}${slider('z', 'Move Z')}
           <div class="prMapTurns">${slider('turnX', 'Turn X', 1, '°')}${slider('turnY', 'Turn Y', 1, '°')}${slider('turnZ', 'Turn Z', 1, '°')}</div>
           <div class="prMapFoot">${button('map:resetPosition', 'Reset position')}</div>
           <p>Offsets use the longest side of the original model. Drag the illustration to rotate both together.</p>`
        } else {
          body += `<div class="prMapFoot">${button('map:pick', 'Replace map')}${button('map:remove', 'Remove map')}</div>`
          if (record) {
            const row = (name, value) => `<dt>${esc(name)}</dt><dd>${esc(String(value))}</dd>`
            body += `<div class="prMapPair">${select('map:limit', 'Samples per axis', { 24: '24 · Fast', 48: '48 · Standard', 64: '64 · Fine' }, String(record.limit))}
           ${record.frames > 1 ? `<label>Volume of ${record.frames}<input data-pr-field="map:frame" type="number" value="${record.frame}" min="1" max="${record.frames}"></label>` : ''}</div>
           <dl>${row('Original grid', dimensions(record.shape))}${row('File axes', record.storageOrder)}${row('Grid steps', record.stride.join(', '))}
           ${row('Sample range', physical(record.low) + ' to ' + physical(record.high))}
           ${row('Spacing', record.spacing ? dimensions(record.spacing.map(physical)) + ' Å' : 'Unknown')}
           ${row('Origin', record.origin ? record.origin.map(physical).join(', ') + ' Å' : 'Unknown')}${row('Grid starts', record.start.join(', '))}</dl>
           ${record.notes.map((n) => `<p>${esc(n)}</p>`).join('')}`
          }
          body += `<p>${intro}</p><p>Only a sampled 8-bit grid and its position are saved with the editable icon. File names, header values and physical units are discarded. Turn off Keep editable 3D view to save just the visible paths.</p>`
        }
      }
      return `<div id="pr-mapPanel">${input}${body}</div>`
    }
    function update() {
      if (!active() || pending) return
      const { drawing, view, volume } = read(),
        v = view.density
      if (!drawing.density || !v) return
      if (q('mapAnchor'))
        q('mapAnchor').textContent = G.policies[drawing.density.placement] + (moved(v) ? ' · adjusted' : '')
      if (q('mapLimit')) q('mapLimit').style.left = v.level * 100 + '%'
      if (q('mapValue')) {
        const rec = volume?.info
        q('mapValue').textContent = rec
          ? 'Sample value ≈ ' + physical(rec.low + (rec.high - rec.low) * v.level)
          : 'Fraction of the stored range'
      }
      for (const el of q('mapPanel').querySelectorAll('input[type="range"]')) {
        const k = el.dataset.prField.split(':')[1]
        el.value = v[k]
        document.getElementById('prOut-map:' + k).value = toneLabel(v[k], el.dataset.unit)
      }
    }
    function rebuild(map) {
      const { drawing, parsed } = read()
      if (!map) {
        const { density, ...rest } = drawing
        return rest
      }
      if (!parsed) return { ...drawing, density: G.attach(map) }
      return P.sketch(
        parsed,
        drawing.chains.map((c) => c.key),
        (drawing.components || []).map((g) => g.id),
        map,
      )
    }
    function cancel() {
      pending?.abort()
      pending = null
    }
    function reset() {
      cancel()
      warning = ''
      file = null
      section = 'view'
    }
    async function load(source, settings = {}) {
      if (!source) return
      cancel()
      const controller = (pending = new AbortController())
      const onProgress = ({ current, count }) => {
        if (pending === controller && active() && count && q('mapProgress'))
          q('mapProgress').value = current / count
      }
      redraw()
      let message = ''
      try {
        const next = await G.open(source, { ...settings, signal: controller.signal, onProgress })
        if (!form.isConnected || !dialog.open || pending !== controller) return
        let drawn
        let notice = ''
        try {
          drawn = rebuild(next)
        } catch (e) {
          if (next.placement !== 'auto') throw e
          next.placement = 'center'
          drawn = rebuild(next)
          notice = 'The header position is outside the drawing. Centered by eye.'
        }
        if (drawn.density.placement !== 'center' && Math.hypot(...drawn.density.center) > 6400)
          notice = 'The map and model are far apart. Check the header or choose Center by eye.'
        else if (next.info.conflict && drawn.density.placement !== 'center')
          notice = 'Origin and starts disagree. Check Position.'
        const keep = source === file
        const v = keep ? read().view.density : D.style()
        accept(drawn, next, v)
        file = source
        warning = notice
        if (!keep) section = 'view'
      } catch (e) {
        if (!controller.signal.aborted) message = e.message
      } finally {
        if (pending === controller) {
          pending = null
          if (form.isConnected && dialog.open) {
            redraw()
            if (message) q('error').textContent = message
          }
        }
      }
    }
    function inputField(k, el) {
      if (k === 'file') return load(el.files?.[0])
      const { volume, view } = read()
      const v = view.density
      if (!v || pending) return
      if (k === 'frame' || k === 'limit') {
        if (!file || !volume || !el.value) return
        return load(file, {
          placement: volume.placement,
          limit: volume.info.limit,
          frame: volume.info.frame,
          [k]: +el.value,
        })
      }
      if (k === 'placement') {
        const next = { ...volume, placement: el.value },
          art = rebuild(next)
        accept(art, next, { ...v, ...offsets })
        warning = ''
        return redraw()
      }
      if (el.type === 'range') {
        v[k] = +el.value
        if (k === 'from' && v.from >= v.to) v.to = Math.min(1, v.from + 0.01)
        if (k === 'to' && v.to <= v.from) v.from = Math.max(0, v.to - 0.01)
        update()
        schedule()
      } else {
        v[k] = el.value
        if (el.type === 'color') schedule()
        else redraw()
      }
    }
    function action(k) {
      if (k === 'pick') {
        q('mapFile').click()
        return
      }
      if (k === 'cancel') {
        cancel()
        redraw()
        return
      }
      const { view } = read(),
        v = view.density
      if (!v || pending) return
      if (['view', 'position', 'source'].includes(k)) {
        section = k
        q('fields').scrollTop = 0
      } else if (k === 'toggle') v.hidden = !v.hidden
      else if (k === 'remove') {
        reset()
        accept(rebuild(), null, null)
      } else if (k === 'resetStyle')
        view.density = D.style(Object.fromEntries(Object.keys(offsets).map((key) => [key, v[key]])))
      else if (k === 'resetPosition') Object.assign(v, offsets)
      else if (colors.includes(k)) v.color = k
      redraw()
    }
    form.addEventListener('change', (e) => {
      if (e.target.dataset.prField === 'map:frame') inputField('frame', e.target)
    })
    for (const event of ['dragover', 'dragleave', 'drop'])
      form.addEventListener(event, (e) => {
        const panel = e.target.closest('#pr-mapPanel')
        if (!panel || !e.dataTransfer?.types.includes('Files')) return
        e.preventDefault()
        e.stopPropagation()
        panel.classList.toggle('prMapOver', event === 'dragover')
        if (event === 'drop' && !pending) load(e.dataTransfer.files[0])
      })
    dialog.addEventListener('close', cancel, { once: true })
    return { fields, inputField, action, update, reset, loading: () => !!pending }
  }
  return { create }
})()
