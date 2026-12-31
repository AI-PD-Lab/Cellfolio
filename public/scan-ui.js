// Standalone line scan editor. Keep the image, sampling geometry and guided
// traces together in the Image Lab recipe, so every measurement can be revisited.
const LineScan = (() => {
  const { num, bound } = ScanCanvas,
    { options } = LabUI
  const colors = ['#ffc25a', '#89f4de', '#ff8eb6', '#a5baff', '#d9f783', '#ffa58a']
  const demo = () => ({
    type: 'polyline',
    points: Array.from({ length: 33 }, (_, i) => {
      const x = 16.5 + 8 * i
      return [x, 68 + 14 * Math.sin((x - 30) * 0.022)]
    }),
    width: 5,
  })
  const ops = ['scan.profile', 'scan.kinetics', 'scan.map', 'scan.straighten']
  const supports = (op) => ops.includes(op)
  function readTraces(spec) {
    let values = spec
    if (typeof values === 'string') {
      try {
        values = JSON.parse(values || '[]')
      } catch {
        return []
      }
    }
    return Array.isArray(values)
      ? values.map((v, i) => ({
          name: 'Trace ' + (i + 1),
          color: colors[i % colors.length],
          mode: 'Manual',
          ...structuredClone(v),
        }))
      : []
  }
  function line(roi, shape) {
    if (roi?.type === 'line')
      return [
        [roi.x1, roi.y1],
        [roi.x2, roi.y2],
      ]
    if (roi?.type === 'polyline') return structuredClone(roi.points)
    return [
      [shape.x * 0.1, shape.y / 2],
      [shape.x * 0.9, shape.y / 2],
    ]
  }
  const action = (key, icon, name, title = name) =>
    `<button type="button" data-sl="${key}" title="${esc(title)}" aria-label="${esc(title)}">${icon ? ico(icon) : ''}${esc(name)}</button>`
  const select = (key, label, values) =>
    `<label class="sl-label"><span>${esc(label)}</span><select data-slval="${key}">${options(values)}</select></label>`
  const number = (key, label, min, max, step = 1) =>
    `<label class="sl-label"><span>${esc(label)}</span><input type="number" data-slval="${key}" min="${min}" max="${max}" step="${step}"></label>`
  const toggle = (key, label) =>
    `<label class="sl-toggle"><input type="checkbox" data-slval="${key}">${esc(label)}</label>`
  function layout({ shape, display }) {
    const axes = ['Profile', ...(shape.t > 1 ? ['Time'] : []), ...(shape.z > 1 ? ['Z slices'] : [])]
    return `<section id="slRoot" aria-label="Scan editor">
      <div class="sl-main">
        <div class="lab-row sl-bar">
          <div class="sl-tabs">${axes.map((v) => action(v, null, v)).join('')}</div>
          <div class="spacer"></div>
          ${action('undo', 'undo-2', '', 'Undo ⌘Z')}${action('redo', 'redo-2', '', 'Redo ⇧⌘Z')}
          <span class="sl-divider"></span>
          ${action('swap', 'arrow-right-left', 'Reverse', 'Reverse A and B while keeping trace locations fixed')}
          ${action('fit', 'maximize-2', '', 'Fit source in view')}
        </div>
        <div class="sl-panels">
          <div class="sl-field">
            <div class="lab-row sl-line"><h4>Source</h4><span id="slGeometry"></span><div class="spacer"></div>${action('start', 'pencil', 'Redraw', 'Draw a new line or curve by dragging on the source')}</div>
            <div class="sl-surface"><canvas id="slSource" aria-label="Image and editable sampling line" tabindex="0"></canvas></div>
          </div>
          <div class="sl-field">
            <div class="lab-row sl-line"><h4>Intensity</h4><div class="spacer"></div><span id="slSeries"></span></div>
            <div class="sl-graph"><canvas id="slPlot" aria-label="Intensity by distance" tabindex="0"></canvas></div>
          </div>
          <div class="sl-row sl-seek">
            <label id="slSeekLabel" for="slSlider"></label>
            ${action('prev', 'chevron-left', '', 'Previous plane')}
            <input id="slSlider" type="range" min="0" step="1" value="0" aria-label="Frame or slice">
            ${action('next', 'chevron-right', '', 'Next plane')}
            <output id="slWhen"></output>
          </div>
          <div class="sl-field sl-map" data-slkind="series">
            <div class="lab-row sl-line"><h4 id="slHeading">Kymograph</h4><span id="slScale"></span><div class="spacer"></div>
              <select data-slval="ramp" aria-label="Map color scale">${options(Object.keys(ScanCanvas.ramps))}</select>
              ${action('hide', 'eye', '', 'Show or hide traces')}
            </div>
            <div class="sl-graph"><canvas id="slMap" tabindex="0" aria-label="Kymograph. Drag to trace a feature or click to add an anchor."></canvas></div>
          </div>
        </div>
        <div class="sl-readout" id="slRead"></div>
        <p id="slHint"></p>
      </div>
      <div class="sl-controls" role="group" aria-label="Scan settings">
        <section>
          <h4>Sampling</h4>
          <div class="sl-group">
            ${select(
              'c',
              'Active channel',
              display.channels.map((d, i) => [i, i + 1 + ' · ' + (d.name || 'Channel ' + (i + 1))]),
            )}
            ${select('reduce', 'Across width', ['Mean', 'Maximum', 'Minimum', 'Median', 'Sum', 'Standard deviation'])}
          </div>
          <div class="sl-group">
            ${number('width', 'Width · samples', 1, 400)}
            ${number('spacing', 'Max. step · ' + (display.unit || 'auto'), 0, 1e12, 'any')}
          </div>
          <details id="slGeometryTools"><summary>Edit path points</summary>
            ${select('saved', 'Load path', [])}
            <div class="sl-row sl-point-nav">${action('backNode', 'chevron-left', '', 'Previous point')}<span id="slNode"></span>${action('nextNode', 'chevron-right', '', 'Next point')}<div class="spacer"></div>
            ${action('addNode', 'plus', '', 'Split the next segment')}${action('dropNode', 'minus', '', 'Remove this point')}</div>
            <div class="sl-group">${number('nodeX', 'X · px', 0, shape.x, 'any')}${number('nodeY', 'Y · px', 0, shape.y, 'any')}</div>
            <p>Click a segment to add a handle. Use the wheel to zoom, then Shift-drag to pan. A new path keeps trace positions as fractions of its length.</p>
          </details>
          <details id="slOptions"><summary>Sampling options</summary>
            <div class="sl-group">
              ${select('interpolation', 'Interpolation', ['Linear', 'Nearest'])}
              ${select('channels', 'Output channels', ['Current', 'All', 'Visible'])}
            </div>
            <div class="sl-group">
              ${shape.t > 1 ? number('t', 'Time frame', 1, shape.t) : ''}
              ${shape.z > 1 ? number('z', 'Z slice', 1, shape.z) : ''}
            </div>
            <div data-slkind="series" class="sl-group sl-three">
              ${number('first', 'First', 1, 4096)}${number('last', 'Last', 1, 4096)}${number('every', 'Every', 1, 4096)}
            </div>
            <div data-slkind="series">${toggle('stretch', 'Stretch map contrast')}</div>
            <p id="slInfo"></p>
          </details>
        </section>
        <section data-slkind="series" id="slTraceTools">
          <div class="lab-row"><h4>Traces</h4><div class="spacer"></div>
            ${action('plus', 'plus', 'Add', 'Create another trace on the map')}${action('remove', 'trash-2', '', 'Delete selected trace')}
          </div>
          <div class="sl-row">
            <select data-slval="selected" aria-label="Selected trace"></select>
            <input data-slval="color" type="color" aria-label="Trace color">
          </div>
          <div id="slTraceData">
            <div class="sl-group">
              <label class="sl-label"><span>Trace name</span><input type="text" data-slval="name" maxlength="60" required></label>
              ${select('mode', 'Follow', ['Bright', 'Dark', 'Manual'])}
            </div>
            <div class="sl-metrics" id="slMetrics"></div>
            <details><summary>Anchors &amp; tracking</summary>
              <div id="slAnchorNav" class="sl-row">${action('prevAnchor', 'chevron-left', '', 'Previous anchor')}<span id="slPoint"></span>${action('nextAnchor', 'chevron-right', '', 'Next anchor')}<div class="spacer"></div>
                ${action('insert', 'plus', '', 'Add an anchor at the cursor')}${action('drop', 'minus', '', 'Remove anchor')}</div>
              <div class="sl-group">
                ${number('plane', 'Plane', 1, 4096)}
                ${number('at', 'Distance', 0, 1e15, 'any')}
              </div>
              <div class="sl-group">
                ${number('search', 'Radius · samples', 1, 64)}
                ${number('regularity', 'Continuity', 0, 20, 'any')}
              </div>
              <p>Bright and Dark search near the guide. Higher continuity follows it more closely. Manual connects anchors with straight lines.</p>
            </details>
          </div>
          <p id="slEmpty">Drag along a streak from one row to another to track it. A click adds an anchor.</p>
        </section>
        <section>
          <h4>Output</h4>
          ${select('output', 'Apply as', [])}
          <div data-slkind="series">${select('view', 'Graph', ['Distance', 'Displacement', 'Signed rate', 'Intensity', 'Kymograph'])}
           ${toggle('matrix', 'Include intensity table')}${toggle('transpose', 'Time or depth on horizontal axis')}</div>
          ${toggle('allPlanes', 'Straighten the whole stack')}
          <p id="slResult"></p>
        </section>
      </div>
    </section>`
  }
  function open(ui, { image, roi, regions = [], step, example, run, apply }) {
    const { shape, display, calibration } = image
    const a = step?.params || {}
    const axis =
      a.axis === 'Z slices' && shape.z > 1
        ? 'Z slices'
        : shape.t > 1
          ? 'Time'
          : shape.z > 1
            ? 'Z slices'
            : 'Profile'
    const initial = step?.op === 'scan.profile' || step?.op === 'scan.straighten' ? 'Profile' : axis
    const tp = (label) => (label === 'Time' ? 't' : 'z')
    const N = (key) => shape[tp(key)]
    const modeDefault = initial === 'Profile' ? 'scan.profile' : 'scan.kinetics'
    const fromExample =
      example &&
      !step &&
      initial === 'Time' &&
      JSON.stringify(line(roi, shape)) === JSON.stringify(demo().points)
    const points = line(roi, shape)
    const saved = [
      { points, name: 'Original path', width: roi?.width },
      ...regions
        .filter((v) => ['line', 'polyline'].includes(v.type))
        .map((v) => ({ ...v, points: line(v, shape) })),
    ]
    const defaults = (ref) => ({ first: 1, last: N(ref), every: 1, items: [], selected: 0, active: 0 })
    const tzt = { Time: defaults('Time'), 'Z slices': defaults('Z slices') }
    if (initial !== 'Profile')
      Object.assign(tzt[initial], {
        first: a.first || 1,
        last: a.last || N(initial),
        every: a.every || 1,
        items: readTraces(a.traces),
      })
    let s = {
      series: tzt,
      axis: initial,
      points,
      position: { t: display.t, z: display.z, c: display.c },
      width: a.width || bound(Math.round(roi?.width || 1), 1, 400),
      spacing: a.spacing || 0,
      interpolation: a.interpolation || 'Linear',
      reduce: a.reduce || 'Mean',
      reverse: !!a.reverse,
      channels: a.channels || (shape.c <= 8 ? 'All' : 'Current'),
      output: step?.op || modeDefault,
      matrix: !!a.matrix,
      view: a.view || 'Distance',
      search: a.search || 8,
      regularity: a.regularity ?? 1,
      transpose: !!a.transpose,
      allPlanes: a.planes === 'Whole stack',
    }
    const series = () => s.axis !== 'Profile'
    const axisKey = () => (series() ? tp(s.axis) : shape.t > 1 ? 't' : 'z')
    const key = () => s.series[s.axis] || null
    const items = () => key()?.items || []
    const current = () => items()[key()?.selected]
    const active = () => current()?.anchors[key().active]
    const opt = { ramp: a.ramp || 'Night', stretch: a.stretch ?? true }
    let root, submit, fail, scan, texture, sourceImage, sourceView, chartView, mapView
    let row = 0,
      col = null,
      hoverRow = null,
      hover = false,
      focus = -1,
      pan = [0, 0],
      zoom = 1
    let activeDrag,
      live,
      redraw = false,
      visible = true,
      startExample = fromExample
    let request,
      reading,
      frame,
      frameTimer,
      drawing = false,
      saving = false,
      blocked = false
    const undo = [],
      redo = []
    const history = () => structuredClone(s)
    const q = (name) => root.querySelector('#sl' + name)
    const field = (k) => root.querySelector('[data-slval="' + k + '"]')
    const button = (k) => root.querySelector('[data-sl="' + k + '"]')
    const show = (el, yes) => {
      if (el) el.hidden = !yes
    }
    const allow = (k, enabled) => {
      if (button(k)) button(k).disabled = !enabled
    }
    const available = () => root?.isConnected && ui.alive()
    const fieldShow = (name, yes) => {
      const v = field(name)
      if (!v) return
      const label = v.closest('label')
      show(label || v, yes)
      v.disabled = !yes
    }
    const error = (v) => {
      if (available()) fail.textContent = v || ''
    }
    function spec(preview = false) {
      const {
        width,
        spacing,
        interpolation,
        reduce,
        reverse,
        channels,
        position,
        axis,
        search,
        regularity,
        view,
        matrix,
        transpose,
      } = s
      const op = preview ? (series() ? 'scan.kinetics' : 'scan.profile') : s.output
      const params = { width, spacing, interpolation, reverse }
      if (op !== 'scan.straighten') params.reduce = reduce
      if (op !== 'scan.kinetics') params.channels = channels
      if (op === 'scan.straighten') params.planes = s.allPlanes ? 'Whole stack' : 'Current'
      if (op === 'scan.kinetics' || op === 'scan.map') {
        const { first, last, every, items } = key()
        Object.assign(params, { first, last: last === N(axis) ? 0 : last, every, axis })
        if (op === 'scan.map') params.transpose = transpose
        else
          Object.assign(params, {
            search,
            regularity,
            view: preview && view === 'Kymograph' ? 'Distance' : view,
            ramp: opt.ramp,
            stretch: opt.stretch,
            matrix: !preview && matrix,
            traces: structuredClone(items),
          })
      }
      const region = { type: 'polyline', points: structuredClone(s.points), width }
      if (s.points.length === 2) {
        const [[x1, y1], [x2, y2]] = s.points
        delete region.points
        Object.assign(region, { type: 'line', x1, y1, x2, y2 })
      }
      return { op, roi: region, position: { ...position }, params }
    }
    function validated() {
      if (activeDrag || drawing || saving || blocked || !scan) return false
      if (items().some((t) => t.anchors.length < 2)) return false
      return true
    }
    ui.overlay(
      'Line profiles & motion',
      layout({ shape, display: { ...display, unit: calibration.unit || 'px' } }),
      'Apply scan',
      async () => {
        if (!validated()) return false
        saving = true
        root.inert = true
        try {
          return await apply(spec())
        } finally {
          saving = false
          root.inert = false
        }
      },
    )
    root = ui.query('#slRoot')
    const form = root.closest('form')
    fail = form.querySelector('.lab-error')
    submit = form.querySelector('button[type=submit]')
    const source = q('Source'),
      plot = q('Plot'),
      map = q('Map'),
      slider = q('Slider')
    function setField(k, value) {
      const el = field(k)
      if (!el) return
      if (el.type === 'checkbox') el.checked = !!value
      else if (value != null) el.value = String(value)
    }
    function choices(k, values, selected) {
      const f = field(k)
      f.innerHTML = options(values, selected)
    }
    function pathFields() {
      const i = bound(focus, 0, s.points.length - 1)
      if (!s.points[i]) return
      q('Node').textContent = 'Point ' + (i + 1) + ' / ' + s.points.length
      setField('nodeX', +s.points[i][0].toPrecision(9))
      setField('nodeY', +s.points[i][1].toPrecision(9))
      allow('backNode', i > 0)
      allow('nextNode', i < s.points.length - 1)
      allow('dropNode', s.points.length > 2)
      allow('addNode', s.points.length < 12000)
    }
    choices('saved', [['', 'Choose a line…'], ...saved.map((v, i) => [i, v.name || 'Line ' + i])], '')
    q('GeometryTools').ontoggle = () => {
      focus = q('GeometryTools').open ? Math.max(focus, 0) : -1
      pathFields()
      paint()
    }
    function tick() {
      const p = axisKey(),
        n = shape[p],
        idx = s.position[p],
        total = series() ? scan?.rows || 0 : n
      show(slider.parentElement, n > 1)
      root.classList.toggle('sl-still', n < 2)
      q('SeekLabel').textContent = (p === 't' ? 'Frame ' : 'Slice ') + (idx + 1) + ' / ' + n
      slider.max = Math.max(0, total - 1)
      slider.value = series() ? row : idx
      allow('prev', +slider.value > 0)
      allow('next', +slider.value < total - 1)
      q('When').textContent =
        series() && scan?.positions ? num(scan.positions[row], 5) + ' ' + scan.axisUnit : ''
      if (field(p)) setField(p, idx + 1)
    }
    function sync() {
      const group = key(),
        tr = current(),
        isSeries = series(),
        isMap = s.output === 'scan.map',
        strip = s.output === 'scan.straighten'
      root.classList.toggle('sl-profile', !isSeries)
      root.querySelectorAll('[data-slkind=series]').forEach((n) => show(n, isSeries))
      for (const v of ['Time', 'Z slices', 'Profile'])
        button(v)?.setAttribute('aria-pressed', String(s.axis === v))
      button('swap').setAttribute('aria-pressed', String(s.reverse))
      button('hide').setAttribute('aria-pressed', String(!visible))
      button('start').setAttribute('aria-pressed', String(redraw))
      allow('undo', undo.length)
      allow('redo', redo.length)
      for (const k of [
        'width',
        'spacing',
        'reduce',
        'interpolation',
        'channels',
        'view',
        'matrix',
        'allPlanes',
        'transpose',
        'search',
        'regularity',
      ])
        setField(k, s[k])
      for (const k of ['ramp', 'stretch']) setField(k, opt[k])
      for (const k of ['t', 'z', 'c']) setField(k, s.position[k] + (k === 'c' ? 0 : 1))
      field('c').disabled = shape.c === 1
      for (const k of ['first', 'last', 'every']) {
        if (group) {
          setField(k, group[k])
          field(k).max = N(s.axis)
        }
        field(k).disabled = !group
      }
      for (const k of ['t', 'z']) fieldShow(k, !isSeries || axisKey() !== k)
      const list = isSeries
        ? [
            ['scan.kinetics', 'Measurements & graph'],
            ['scan.map', 'Kymograph image'],
          ]
        : [['scan.profile', 'Measurements & graph']]
      choices('output', [...list, ['scan.straighten', 'Straightened image']], s.output)
      fieldShow('channels', !isSeries || strip || isMap)
      choices(
        'view',
        items().length
          ? ['Distance', 'Displacement', 'Signed rate', 'Intensity', 'Kymograph']
          : [
              ['Distance', 'Mean intensity'],
              ['Kymograph', 'Kymograph'],
            ],
        s.view,
      )
      fieldShow('view', s.output === 'scan.kinetics')
      fieldShow('matrix', s.output === 'scan.kinetics')
      fieldShow('transpose', isMap)
      fieldShow('allPlanes', strip && (shape.t > 1 || shape.z > 1))
      q('Heading').textContent = s.axis === 'Time' ? 'Kymograph' : 'Distance by depth'
      q('Result').textContent =
        strip || isMap
          ? (strip
              ? 'Unroll the width of the band into parallel rows.'
              : 'Create a float image with calibrated coordinates.') +
            (items().length ? ' Select measurements to save traces.' : '')
          : isSeries
            ? s.view === 'Kymograph'
              ? 'Keep trace paths, editable axes and a color scale with the intensity map.'
              : items().length
                ? 'Keep the plot, summary and per-plane measurements.'
                : 'Plot the mean along the path for every row.'
            : 'Plot each channel against distance along the path.'
      if (isSeries) {
        choices(
          'selected',
          items().length ? items().map((t, i) => [i, i + 1 + ' · ' + t.name]) : [['', 'No traces']],
          group.selected,
        )
        field('selected').disabled = items().length < 2
        field('color').disabled = !tr
        allow('plus', items().length < 24 && (!tr || tr.anchors.length >= 2))
        allow('remove', !!tr)
        show(q('TraceData'), !!tr)
        show(q('Empty'), !tr)
        for (const v of ['name', 'mode', 'at', 'plane']) field(v).disabled = !tr
        if (tr) {
          for (const k of ['name', 'mode', 'color']) setField(k, tr[k])
          for (const k of ['search', 'regularity']) field(k).disabled = tr.mode === 'Manual'
          anchorFields()
          metrics()
        }
      } else for (const v of ['name', 'mode', 'at', 'plane']) field(v).disabled = true
      pathFields()
      submit.disabled = !validated()
      tick()
    }
    function anchorFields() {
      if (!current()) return
      const j = key().active,
        n = current().anchors.length
      allow('prevAnchor', !!j)
      allow('nextAnchor', j < n - 1)
      allow('drop', n > 0)
      allow('insert', !!scan && n < scan.rows)
      q('Point').textContent = n ? 'Anchor ' + (j + 1) + ' / ' + n : 'No anchors'
      const pt = active()
      field('plane').max = N(s.axis)
      field('plane').disabled = field('at').disabled = !pt
      field('at').max = scan?.length || 1e15
      field('at').closest('label').querySelector('span').textContent =
        'Distance · ' + (scan?.unit || calibration.unit || 'px')
      field('plane').closest('label').querySelector('span').textContent =
        s.axis === 'Time' ? 'Frame' : 'Slice'
      setField('plane', pt ? pt[0] + 1 : '')
      setField('at', pt && scan ? Math.min(scan.length, +Number(pt[1] * scan.length).toPrecision(8)) : '')
    }
    function metrics() {
      const info = current(),
        t = scan?.tracks?.[key().selected]?.summary
      const box = q('Metrics')
      if (!info || !t || info.anchors.length < 2 || drawing || blocked) {
        box.innerHTML =
          info?.anchors.length < 2 ? '<p>Set two anchors in different rows to measure this trace.</p>' : ''
        return
      }
      const rate = scan.unit + '/' + scan.axisUnit
      const metric = (k, id, u, tip) =>
        `<div title="${esc(tip)}"><span>${esc(k)}</span><b>${esc(num(t[id]))} <small>${esc(u)}</small></b></div>`
      box.innerHTML =
        metric(
          s.axis === 'Time' ? 'Net velocity' : 'Net slope',
          8,
          rate,
          'Displacement divided by the full interval',
        ) +
        metric(
          s.axis === 'Time' ? 'Mean speed' : 'Mean |slope|',
          9,
          rate,
          'Total distance divided by the full interval',
        ) +
        metric('Displacement', 6, scan.unit, 'Signed change in distance from A') +
        metric('Line fit R²', 11, '', 'Proportion of variation explained by a straight line')
    }
    function readout() {
      const read = q('Read')
      if (!scan || blocked) {
        read.textContent = drawing ? 'Measuring the source pixels…' : 'Check the scan settings.'
        return
      }
      const body = []
      if (col != null) {
        const [x, y] = scan.centers[col]
        body.push(
          'A + ' + num(col * scan.step) + ' ' + scan.unit,
          'X ' + num(x, 5) + ' · Y ' + num(y, 5) + ' px',
        )
        if (series()) {
          const i = hoverRow ?? row
          body.push(
            num(scan.positions[i], 5) + ' ' + scan.axisUnit,
            scan.channelName + ' ' + num(scan.data[i * scan.samples + col], 5),
          )
        } else
          for (let i = 0; i < scan.rows; i++)
            body.push(scan.labels[i] + ' ' + num(scan.data[i * scan.samples + col], 5))
      } else {
        body.push(
          scan.samples + ' samples',
          num(scan.step) + ' ' + scan.unit + ' apart',
          num(scan.width * scan.pitch) + ' ' + scan.unit + ' wide',
        )
        if (scan.clipped) body.push(scan.clipped + ' outside image')
      }
      read.innerHTML = body.map((v) => '<span>' + esc(v) + '</span>').join('')
    }
    function paint() {
      if (!available()) return
      sourceView = ScanCanvas.source(source, {
        image: sourceImage,
        shape,
        zoom,
        pan,
        points: s.points,
        reverse: s.reverse,
        scan,
        col,
        dragging: activeDrag?.mode === 'path' || blocked,
        hover,
        focus,
      })
      if (scan && !blocked) {
        chartView = ScanCanvas.chart(plot, scan, col, hoverRow ?? row)
        if (series())
          mapView = ScanCanvas.map(map, scan, texture, {
            selected: key().selected,
            traces: items(),
            live,
            active: key().active,
            row,
            col,
            visible,
            hoverRow,
          })
      } else {
        plot.getContext('2d').clearRect(0, 0, plot.width, plot.height)
        map.getContext('2d').clearRect(0, 0, map.width, map.height)
      }
      readout()
      q('Hint').textContent = redraw
        ? 'Draw a fresh path on the image. Hold Shift to draw a straight line.'
        : hover || !series()
          ? 'Drag a handle to move it. Click a segment to add a handle. Right-click a handle to remove it. Scroll to zoom.'
          : !visible
            ? 'Traces are hidden. Click the eye to show or edit them.'
            : 'Drag along a streak. Click to add anchors, drag to move them or right-click to remove them.'
    }
    function refreshTexture() {
      texture =
        series() && scan?.kind === 'kinetics' ? ScanCanvas.raster(scan, opt.ramp, opt.stretch) : null
      if (texture) {
        const { lo, hi } = texture
        q('Scale').innerHTML =
          `<span>${esc(num(lo, 3))}</span><i style="background:linear-gradient(to right,${ScanCanvas.ramps[opt.ramp].join(',')})"></i><span>${esc(num(hi, 3))}</span>`
      }
    }
    const nearestRow = (idx) =>
      bound(
        Math.round((idx - key().first + 1) / key().every),
        0,
        Math.max(0, Math.floor((key().last - key().first) / key().every)),
      )
    const atPlane = (r) => key().first - 1 + key().every * r
    function seed() {
      const x = s.position.c ? 239.5 : 28.5,
        speed = s.position.c ? -3 : 5
      const d = [0]
      for (let j = 1; j < s.points.length; j++) {
        const [u, v] = s.points[j - 1]
        d.push(d[j - 1] + Math.hypot(s.points[j][0] - u, s.points[j][1] - v))
      }
      const anchors = [0, 44].map((i) => {
        const goal = x + i * speed
        const j = s.points.findIndex(([v]) => v >= goal)
        const f = (goal - s.points[j - 1][0]) / (s.points[j][0] - s.points[j - 1][0])
        return [i, (d[j - 1] + f * (d[j] - d[j - 1])) / d.at(-1)]
      })
      key().items = [
        { anchors, mode: 'Bright', color: colors[0], name: s.position.c ? 'Reverse' : 'Forward' },
      ]
      s.position.t = 22
      startExample = false
    }
    async function readImage(src, signal) {
      const im = new Image()
      im.src = src
      await im.decode()
      if (!signal.aborted && available()) sourceImage = im
    }
    function cancelFrame() {
      clearTimeout(frameTimer)
      frame?.abort()
      source.removeAttribute('aria-busy')
    }
    function updateFrame() {
      if (!series()) return
      cancelFrame()
      const controller = (frame = new AbortController()),
        signal = controller.signal
      source.setAttribute('aria-busy', 'true')
      frameTimer = setTimeout(async () => {
        if (signal.aborted || !available()) return
        try {
          const data = await run({ position: { ...s.position } }, signal)
          if (signal.aborted || !available()) return
          await readImage(data.preview, signal)
          if (signal.aborted || !available()) return
          source.removeAttribute('aria-busy')
          paint()
        } catch (e) {
          if (!signal.aborted) {
            source.removeAttribute('aria-busy')
            error(e.message)
          }
        }
      }, 65)
    }
    async function refresh() {
      if (!available()) return
      cancelFrame()
      clearTimeout(reading)
      request?.abort()
      const controller = (request = new AbortController()),
        signal = controller.signal
      const ok = () => !signal.aborted && available()
      if (startExample) seed()
      row = series() ? nearestRow(s.position[axisKey()]) : 0
      if (series()) s.position[axisKey()] = atPlane(row)
      col = hoverRow = null
      live = null
      drawing = true
      blocked = false
      mapView = chartView = null
      scan = null
      q('Geometry').textContent = 'Measuring…'
      q('Series').textContent = q('Scale').textContent = ''
      root.setAttribute('aria-busy', 'true')
      error('')
      sync()
      paint()
      try {
        const plan = spec(true)
        if (plan.params.traces) plan.params.traces = plan.params.traces.filter((t) => t.anchors.length >= 2)
        const data = await run(plan, signal)
        if (!ok()) return
        if (!data.scan) throw Error('No scan was returned. Check the image and the line.')
        const next = ScanCanvas.decode(data.scan)
        await readImage(data.preview, signal)
        if (!ok()) return
        scan = next
        if (series()) scan.tracks = items().map((t) => next.tracks.find((track) => track.name === t.name))
        q('Geometry').textContent = num(scan.length) + ' ' + scan.unit
        q('Info').textContent =
          '0 uses the smaller pixel dimension. Samples across the band are ' +
          num(scan.pitch) +
          ' ' +
          scan.unit +
          ' apart. The source preview and plot use the original pixel data before layer edits.'
        refreshTexture()
        const names = series() ? [scan.channelName] : scan.labels
        q('Series').innerHTML = names
          .map(
            (v, i) =>
              `<span><i style="background:${ScanCanvas.palette[i % ScanCanvas.palette.length]}"></i>${esc(v)}</span>`,
          )
          .join('')
        q('Series').title = names.join(' · ')
      } catch (e) {
        if (!ok()) return
        blocked = true
        q('Geometry').textContent = 'Check settings'
        error(e.message)
      } finally {
        if (ok()) {
          drawing = false
          root.setAttribute('aria-busy', 'false')
          sync()
          paint()
        }
      }
    }
    function record(before, update = true) {
      if (JSON.stringify(before) !== JSON.stringify(s)) {
        undo.push(before)
        if (undo.length > 48) undo.shift()
        redo.length = 0
      }
      if (update) return refresh()
      error('')
      sync()
      paint()
    }
    function change(fn, update = true) {
      const before = history()
      try {
        fn()
        record(before, update)
      } catch (e) {
        s = before
        sync()
        paint()
        error(e.message)
      }
    }
    function reverse() {
      s.reverse = !s.reverse
      for (const group of Object.values(s.series))
        for (const tr of group.items) for (const p of tr.anchors) p[1] = 1 - p[1]
    }
    function seek(i) {
      if (drawing || blocked || activeDrag || saving) return
      const p = axisKey()
      const next = bound(i, 0, series() ? scan.rows - 1 : shape[p] - 1)
      if (!series()) {
        s.position[p] = next
        clearTimeout(reading)
        tick()
        submit.disabled = true
        reading = setTimeout(refresh, 70)
        return
      }
      row = next
      s.position[p] = scan.planes[next]
      hoverRow = null
      tick()
      paint()
      updateFrame()
    }
    function jumpAnchor(i) {
      if (!current()?.anchors.length || drawing || !scan) return
      key().active = bound(i, 0, current().anchors.length - 1)
      col = Math.round(active()[1] * (scan.samples - 1))
      seek(nearestRow(active()[0]))
      anchorFields()
    }
    function addTrace() {
      if (items().length >= 24) throw Error('Limit this scan to 24 traces.')
      if (current()?.anchors.length < 2) return
      let i = 1
      while (items().some((t) => t.name === 'Trace ' + i)) i++
      key().selected = items().length
      key().active = 0
      items().push({
        color: colors[items().length % colors.length],
        name: 'Trace ' + i,
        mode: 'Bright',
        anchors: [],
      })
      visible = true
    }
    function put(anchors, point) {
      const list = anchors.filter((p) => p[0] !== point[0])
      list.push(point)
      list.sort((a, b) => a[0] - b[0])
      return { anchors: list, index: list.indexOf(point) }
    }
    function replaceAnchor(point) {
      if (!current()) addTrace()
      const pair = put(current().anchors, point)
      current().anchors = pair.anchors
      key().active = pair.index
      s.position[axisKey()] = point[0]
    }
    function drop(i) {
      const t = current()
      if (!t?.anchors.length) return
      t.anchors.splice(i, 1)
      key().active = bound(i - 1, 0, Math.max(t.anchors.length - 1, 0))
    }
    function act(k) {
      if (saving || activeDrag) return
      if (k === 'undo' || k === 'redo') {
        const src = k === 'undo' ? undo : redo,
          dst = k === 'undo' ? redo : undo
        if (!src.length) return
        dst.push(history())
        s = src.pop()
        focus = -1
        redraw = false
        return refresh()
      }
      if (k === 'backNode' || k === 'nextNode') {
        focus = bound(Math.max(0, focus) + (k === 'nextNode' ? 1 : -1), 0, s.points.length - 1)
        pathFields()
        return paint()
      }
      if (k === 'addNode')
        return change(() => {
          const i = bound(focus, 0, s.points.length - 2)
          s.points.splice(
            i + 1,
            0,
            s.points[i].map((x, j) => (x + s.points[i + 1][j]) / 2),
          )
          focus = i + 1
        })
      if (k === 'dropNode') return cutNode(Math.max(focus, 0))
      if (k === 'start') {
        redraw = !redraw
        sync()
        return paint()
      }
      if (k === 'fit') {
        zoom = 1
        pan = [0, 0]
        return paint()
      }
      if (k === 'prev' || k === 'next') return seek(+slider.value + (k === 'prev' ? -1 : 1))
      if (k === 'hide') {
        visible = !visible
        sync()
        return paint()
      }
      if (k === 'prevAnchor' || k === 'nextAnchor')
        return jumpAnchor(key().active + (k === 'prevAnchor' ? -1 : 1))
      if (k === 'insert' && scan) {
        const p = scan.planes[row]
        const i = current().anchors.findIndex((v) => v[0] === p)
        if (i !== -1) return jumpAnchor(i)
        const f = scan.tracks?.[key().selected],
          x = f?.columns[f.rows.indexOf(row)]
        return change(() => replaceAnchor([p, (col ?? x ?? (scan.samples - 1) / 2) / (scan.samples - 1)]))
      }
      if (k === 'drop') return change(() => drop(key().active))
      if (k === 'plus') return change(addTrace, false)
      if (k === 'remove')
        return change(() => {
          items().splice(key().selected, 1)
          if (!items().length && s.view !== 'Kymograph') s.view = 'Distance'
          key().selected = Math.max(0, key().selected - 1)
          key().active = 0
        })
      if (k === 'swap') return change(reverse)
      if (['Time', 'Z slices', 'Profile'].includes(k) && s.axis !== k)
        return change(() => {
          s.axis = k
          s.output = series() ? 'scan.kinetics' : 'scan.profile'
        })
    }
    root.onclick = (e) => {
      const v = e.target.closest('[data-sl]')
      if (v && !v.disabled) act(v.dataset.sl)
    }
    slider.oninput = () => seek(+slider.value)
    root.onchange = (e) => {
      const el = e.target,
        k = el.dataset.slval
      if (!k || saving || activeDrag) return
      if (!el.checkValidity()) {
        submit.disabled = true
        el.reportValidity()
        return
      }
      const v = el.type === 'checkbox' ? el.checked : el.type === 'number' ? el.valueAsNumber : el.value
      if (k === 'selected') {
        key().selected = +v
        key().active = 0
        sync()
        paint()
        return
      }
      if (k === 'ramp' || k === 'stretch') {
        opt[k] = v
        refreshTexture()
        paint()
        return
      }
      change(() => {
        const tr = current()
        if (k === 'nodeX' || k === 'nodeY') {
          focus = bound(focus, 0, s.points.length - 1)
          s.points[focus][k === 'nodeX' ? 0 : 1] = v
        } else if (k === 'saved') {
          if (v === '') return
          s.points = structuredClone(saved[+v].points)
          s.width = bound(Math.round(saved[+v].width || s.width), 1, 400)
          focus = 0
          setField('saved', '')
        } else if (k === 't' || k === 'z') s.position[k] = v - 1
        else if (k === 'c') s.position.c = +v
        else if (['first', 'last', 'every'].includes(k)) {
          const g = key()
          g[k] = v
          if (g.first + g.every > g.last) throw Error('Include at least two sampled planes in the range.')
          for (const t of items())
            for (const [p] of t.anchors)
              if (p < g.first - 1 || p > g.last - 1 || (p + 1 - g.first) % g.every)
                throw Error('This range excludes an anchor. Move or remove that anchor first.')
        } else if (['name', 'color', 'mode'].includes(k)) {
          if (k === 'name' && (!v.trim() || items().some((t) => t !== tr && t.name === v.trim())))
            throw Error('Give every trace a unique name.')
          tr[k] = v.trim()
        } else if (k === 'at' || k === 'plane') {
          const i = key().active,
            point = active()
          if (k === 'at') point[1] = bound(v / scan.length, 0, 1)
          else {
            if (atPlane(nearestRow(v - 1)) !== v - 1) throw Error('Choose a plane in the scan range.')
            if (tr.anchors.some((val, j) => j !== i && val[0] === v - 1))
              throw Error('Choose a different plane for each anchor.')
            point[0] = v - 1
            tr.anchors.sort((a, b) => a[0] - b[0])
            key().active = tr.anchors.indexOf(point)
          }
          s.position[axisKey()] = point[0]
        } else s[k] = v
      }, !['output', 'matrix', 'allPlanes', 'transpose', 'view'].includes(k))
    }

    const pt = (el, e) => {
      const b = el.getBoundingClientRect()
      return [e.clientX - b.left, e.clientY - b.top]
    }
    const distance = ([x, y], [u, v]) => Math.hypot(u - x, v - y)
    function closest(points, p, limit = Infinity) {
      let j = -1
      for (let i = 0; i < points.length; i++) {
        const d = distance(points[i], p)
        if (d < limit) {
          limit = d
          j = i
        }
      }
      return j
    }
    function edge(path, [x, y]) {
      let hit = null
      for (let j = 1; j < path.length; j++) {
        const [u, v] = path[j - 1],
          dx = path[j][0] - u,
          dy = path[j][1] - v
        const f = bound(((x - u) * dx + (y - v) * dy) / (dx * dx + dy * dy || 1), 0, 1)
        const q = [u + f * dx, v + f * dy]
        const d = distance(q, [x, y])
        if (d < (hit?.d ?? 8)) hit = { j, q, d }
      }
      return hit
    }
    function grab(el, e, opts) {
      el.focus({ preventScroll: true })
      el.setPointerCapture(e.pointerId)
      activeDrag = { el, id: e.pointerId, from: pt(el, e), before: history(), ...opts }
      submit.disabled = true
    }
    function release(cancel = false) {
      const g = activeDrag
      if (!g) return
      activeDrag = null
      live = null
      if (g.el.hasPointerCapture(g.id)) g.el.releasePointerCapture(g.id)
      if (cancel) {
        s = g.before
        focus = -1
        sync()
        paint()
        return
      }
      if (g.mode === 'pan') {
        sync()
        paint()
        return
      }
      if (g.mode === 'path' && g.newPath) {
        if (!g.points || g.points.length < 2 || distance(g.points[0], g.points.at(-1)) < 0.2) {
          s = g.before
          focus = -1
          sync()
          paint()
          return
        }
        redraw = false
      }
      if (g.mode === 'trace') {
        const t = current(),
          p = g.point || g.first
        if (g.handle) {
          t.anchors.splice(g.handle.j, 1)
          replaceAnchor(p)
        } else {
          if (g.first[0] !== p[0]) replaceAnchor(g.first)
          replaceAnchor(p)
        }
      }
      record(g.before)
    }
    function cutNode(index) {
      if (index < 0 || s.points.length <= 2) return
      change(() => {
        s.points.splice(index, 1)
        focus = -1
      })
    }
    function panTo(x, y) {
      if (!sourceView) return
      const { w, h, s: scale } = sourceView
      const px = Math.max(0, (shape.x * scale - w) / 2),
        py = Math.max(0, (shape.y * scale - h) / 2)
      pan = [bound(x, -px, px), bound(y, -py, py)]
    }
    source.onwheel = (e) => {
      if (!sourceView || activeDrag) return
      e.preventDefault()
      const a = sourceView,
        [x, y] = pt(source, e),
        prev = zoom
      zoom = bound(zoom * Math.exp(-e.deltaY * 0.002), 1, 32)
      const t = zoom / prev
      const px = (x - a.w / 2) * (1 - t) + pan[0] * t,
        py = (y - a.h / 2) * (1 - t) + pan[1] * t
      paint()
      panTo(px, py)
      paint()
    }
    source.onpointerenter = () => {
      hover = true
      paint()
    }
    source.onpointerleave = () => {
      hover = false
      if (!activeDrag) {
        col = null
        paint()
      }
    }
    source.oncontextmenu = (e) => {
      e.preventDefault()
      if (sourceView && !activeDrag) cutNode(closest(sourceView.screen, pt(source, e), 10))
    }
    source.onpointerdown = (e) => {
      if (!sourceView || activeDrag || e.button === 2 || saving) return
      const p = pt(source, e)
      if (e.button === 1 || (e.shiftKey && zoom > 1 && !redraw)) {
        grab(source, e, { mode: 'pan', pan })
        return
      }
      const j = redraw ? -1 : closest(sourceView.screen, p, 8)
      const hit = j === -1 && !redraw ? edge(sourceView.screen, p) : null
      const start = sourceView.pos(p)
      grab(source, e, { mode: 'path', newPath: j < 0 && !hit, points: [start] })
      col = null
      focus = j
      if (hit) {
        focus = hit.j
        s.points.splice(focus, 0, sourceView.pos(hit.q))
      }
      paint()
    }
    source.onpointermove = (e) => {
      if (!sourceView) return
      const g = activeDrag,
        p = pt(source, e)
      if (!g) {
        source.style.cursor = !redraw && closest(sourceView.screen, p, 9) >= 0 ? 'grab' : 'crosshair'
        if (scan && !blocked) col = closest(scan.centers, sourceView.pos(p))
        if (col === -1) col = null
        hoverRow = null
      } else if (g.id === e.pointerId) {
        if (g.mode === 'pan') panTo(g.pan[0] + p[0] - g.from[0], g.pan[1] + p[1] - g.from[1])
        if (g.mode === 'path') {
          const v = sourceView.pos(p)
          if (!g.newPath) s.points[focus] = v
          else {
            if (e.shiftKey) g.points = [g.points[0], v]
            else if (g.points.length === 1 || distance(g.points.at(-1), v) * sourceView.s > 7)
              g.points.push(v)
            else if (g.points.length > 1) {
              const d = distance(g.points.at(-2), v) * sourceView.s
              if (d > 10) g.points.push(v)
              else g.points[g.points.length - 1] = v
            }
            s.points = g.points
          }
        }
      }
      paint()
    }
    const mapPoint = (p) => [scan.planes[mapView.index(p[1])], mapView.fraction(p[0])]
    const handleAt = (p) =>
      mapView.hit[
        closest(
          mapView.hit.map((h) => h.v),
          p,
          9,
        )
      ]
    map.oncontextmenu = (e) => {
      e.preventDefault()
      if (!mapView || activeDrag) return
      const hit = handleAt(pt(map, e))
      if (hit)
        change(() => {
          key().selected = hit.i
          drop(hit.j)
        })
    }
    map.onpointerdown = (e) => {
      if (!mapView || !scan || blocked || activeDrag || saving || e.button !== 0) return
      const p = pt(map, e),
        hit = handleAt(p)
      if (
        !hit &&
        (p[0] < mapView.L - 3 || p[0] > mapView.R + 3 || p[1] < mapView.T - 5 || p[1] > mapView.B + 5)
      )
        return
      if (!visible) {
        seek(mapView.index(p[1]))
        return
      }
      if (!hit && e.shiftKey && items().length >= 24) return
      const first = hit ? items()[hit.i].anchors[hit.j] : mapPoint(p)
      grab(map, e, { mode: 'trace', handle: hit, first })
      if (hit) {
        key().selected = hit.i
        key().active = hit.j
      } else if (!current() || e.shiftKey) addTrace()
      if (!hit) live = { index: key().selected, anchors: put(current().anchors, first).anchors }
      sync()
      paint()
    }
    map.onpointermove = (e) => {
      if (!mapView || !scan || blocked) return
      const p = pt(map, e),
        g = activeDrag
      if (!g) map.style.cursor = handleAt(p) ? 'grab' : 'crosshair'
      hoverRow = mapView.index(p[1])
      col = Math.round(mapView.fraction(p[0]) * (scan.samples - 1))
      if (g?.mode === 'trace' && g.id === e.pointerId) {
        const anchors = current().anchors.slice()
        g.point = mapPoint(p)
        if (g.handle) {
          anchors.splice(g.handle.j, 1)
          if (anchors.some((v) => v[0] === g.point[0])) g.point[0] = g.first[0]
        } else if (g.first[0] !== g.point[0]) {
          const old = anchors.findIndex((v) => v[0] === g.first[0])
          if (old >= 0) anchors.splice(old, 1)
          anchors.push(g.first)
        }
        live = { index: key().selected, anchors: put(anchors, g.point).anchors }
      }
      paint()
    }
    map.onpointerleave = plot.onpointerleave = () => {
      if (!activeDrag) {
        hoverRow = col = null
        paint()
      }
    }
    plot.onpointermove = (e) => {
      if (!chartView || !scan) return
      hoverRow = null
      col = Math.round(chartView.fraction(pt(plot, e)[0]) * (scan.samples - 1))
      paint()
    }
    for (const canvas of [map, source]) {
      canvas.onpointerup = (e) => {
        if (activeDrag?.id === e.pointerId) release()
      }
      canvas.onpointercancel = canvas.onlostpointercapture = (e) => {
        if (activeDrag?.id === e.pointerId) release(true)
      }
    }
    root.onkeydown = (e) => {
      const k = e.key.toLowerCase(),
        mod = e.ctrlKey || e.metaKey
      if (e.target.matches('input:not([type=range]),select,textarea')) {
        if (k === 'enter') {
          e.preventDefault()
          e.target.blur()
        }
        return
      }
      if (k === 'escape' && activeDrag) {
        e.preventDefault()
        release(true)
        return
      }
      if (mod && k === 'z') {
        e.preventDefault()
        act(e.shiftKey ? 'redo' : 'undo')
      } else if ((k === 'delete' || k === 'backspace') && e.target === source) {
        e.preventDefault()
        cutNode(focus)
      } else if ((k === 'delete' || k === 'backspace') && e.target === map && current()) {
        e.preventDefault()
        act('drop')
      } else if (['arrowleft', 'arrowright'].includes(k) && e.target !== slider) {
        e.preventDefault()
        act(k === 'arrowleft' ? 'prev' : 'next')
      }
    }
    const observer = new ResizeObserver(() => {
      if (!available()) {
        observer.disconnect()
        request?.abort()
        cancelFrame()
        clearTimeout(reading)
      } else paint()
    })
    observer.observe(root)
    observer.observe(source)
    observer.observe(map)
    source.focus({ preventScroll: true })
    return refresh()
  }
  return { open, demo, supports, readTraces }
})()
