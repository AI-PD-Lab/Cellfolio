function recordedStepInfo({ roi: r, position, params, display, calibration, regionIndex }) {
  const f = (n) => (Number.isFinite(n) ? Number(n.toPrecision(6)) : n)
  const values = []
  if (position)
    values.push(
      Object.entries(position)
        .map(([k, v]) => k.toUpperCase() + ' ' + (v + 1))
        .join('  '),
    )
  if (r?.w && r?.h)
    values.push(
      (r.type === 'oval' ? 'Oval' : 'Rectangle') +
        ' · ' +
        f(r.w) +
        ' × ' +
        f(r.h) +
        ' px at ' +
        f(r.x) +
        ', ' +
        f(r.y),
    )
  else if (r?.type) values.push(r.type)
  if (regionIndex != null) values.push('Region ' + (regionIndex + 1))
  for (const [i, c] of (display?.channels || []).entries())
    if (c.max != null && c.min != null) values.push('C ' + (i + 1) + ' · ' + f(c.min) + '–' + f(c.max))
  if (calibration?.pixel_width) values.push(f(calibration.pixel_width) + ' ' + calibration.unit + '/px')
  for (const [k, v] of Object.entries(params || {})) {
    if (values.length >= 3) break
    if (typeof v === 'number' || (typeof v === 'string' && v.length && v.length <= 40))
      values.push(k.replaceAll('_', ' ') + ' ' + f(v))
  }
  return values.length ? '<em>' + esc(values.join(' · ')) + '</em>' : ''
}
function recordedReading(r, jump = false) {
  const { line, call, after, c, z, t, row, column, x, y, value, areaUnit, ...stats } = r
  const label =
    {
      getStatistics: 'Statistics',
      getRawStatistics: 'Raw pixels',
      getHistogram: 'Histogram',
      getValue: 'Value',
      getResult: 'Result',
      getResultString: 'Text',
      getPixel: 'Pixel',
      getThreshold: 'Threshold',
      getProfile: 'Profile',
      nResults: 'Rows',
      bitDepth: 'Bit depth',
      'Overlay.getBounds': 'Annotation bounds',
      'Overlay.getType': 'Annotation type',
      'Overlay.indexAt': 'Top annotation index',
      'Overlay.hidden': 'Annotations hidden',
      'Overlay.size': 'Annotation count',
      'Overlay.getSize': 'Annotation count',
      'Overlay.removeRois': 'Matching annotations',
    }[call] || call
  const format = (n) => (Number.isFinite(n) ? Number(n.toPrecision(6)).toString() : String(n))
  const detail = []
  if (x != null) detail.push('(' + format(x) + ', ' + format(y) + ')')
  if (column) detail.push(column + ' · Row ' + (row + 1))
  if (value != null) detail.push(format(value))
  for (const [key, n] of Object.entries(stats))
    detail.push(
      ({ sd: 'SD', min: 'Min', max: 'Max', mean: 'Mean', pixels: 'Pixels', peak: 'Peak bin' }[key] ||
        (key === 'item' && call.startsWith('Overlay.') ? 'Index' : key[0].toUpperCase() + key.slice(1))) +
        ' ' +
        format(n) +
        (key === 'area' && areaUnit ? ' ' + areaUnit : ''),
    )
  const position = 'C ' + c + ' · Z ' + z + ' · T ' + t
  const title = position + (after ? ' · After step ' + after : ' · Input')
  const tag = jump ? 'button' : 'div'
  return (
    '<' +
    tag +
    ' class="ijm-reading" title="' +
    esc(title) +
    '"' +
    (jump ? ' type="button" data-line="' + line + '"' : '') +
    '><b>ƒ</b><span>' +
    esc(label) +
    (c + z + t > 3 ? ' · ' + esc(position) : '') +
    '<em>' +
    esc(detail.join(' · ')) +
    '</em></span><small>Line ' +
    line +
    '</small></' +
    tag +
    '>'
  )
}
// Compare resolved vector selections against the plane used by this preview.
// This map never evaluates a recording or guesses a contour from a raster mask.
function recorderRegions(container, preview, state, plan) {
  const shape = state.shape
  const w = shape.x,
    h = shape.y
  const groups = []
  const steps = plan.recipe.steps
  let active,
    points = 0
  for (const [index, entry] of [...steps, plan.recipe].entries()) {
    if (entry.op && /^(?:image\.|stacks\.|type\.|color\.)/.test(entry.op)) break
    if (entry.roi) {
      if (entry.roi.type === 'mask') break
      active = groups.length
      groups.push({ roi: entry.roi, index })
      points += entry.roi.points?.length || 1
    } else if ('regionIndex' in entry || entry.roi === null) active = undefined
    const row = preview.querySelector('[data-step="' + index + '"]')
    if (row?.hasAttribute('data-line') && active != null) row.dataset.map = active
    if (entry.op?.startsWith('selection.') && entry.op !== 'selection.add_to_manager') active = undefined
  }
  if (!groups.length || points > 15000 || !w || !h || !state.thumbnail?.startsWith('data:image/')) return
  const fmt = (n) => String(Number(n) || 0)
  const d = Math.min(w, h)
  const path = (r) => {
    if (r.type === 'rect')
      return `<rect x="${fmt(r.x)}" y="${fmt(r.y)}" width="${fmt(r.w)}" height="${fmt(r.h)}"/>`
    if (r.type === 'oval')
      return `<ellipse cx="${fmt(r.x + r.w / 2)}" cy="${fmt(r.y + r.h / 2)}" rx="${fmt(r.w / 2)}" ry="${fmt(r.h / 2)}"/>`
    if (r.type === 'line') return `<path d="M${fmt(r.x1)},${fmt(r.y1)} L${fmt(r.x2)},${fmt(r.y2)}"/>`
    if (!r.points) return ''
    if (r.type === 'point')
      return r.points.map(([x, y]) => `<circle cx="${fmt(x)}" cy="${fmt(y)}" r="${d * 0.014}"/>`).join('')
    return (
      '<path d="M' +
      r.points.map(([x, y]) => fmt(x) + ',' + fmt(y)).join(' L') +
      (r.type === 'polyline' ? '' : ' Z') +
      '"/>'
    )
  }
  const title = groups.length + ' region' + (groups.length === 1 ? '' : 's') + ' · preview'
  container.innerHTML = `<svg role="img" aria-label="${esc(title)}" viewBox="0 0 ${fmt(w)} ${fmt(h)}">
   <image width="${fmt(w)}" height="${fmt(h)}" preserveAspectRatio="none"/>
   ${groups
     .map(({ roi, index }, i) => {
       const name = roi.name || 'Region ' + (i + 1)
       const line = plan.steps[index]?.regionLine || plan.steps[index]?.line || plan.regionLine
       return `<g data-map="${i}" ${line ? 'data-line="' + line + '"' : ''}><title>${esc(name)}${line ? ' · Line ' + line : ''}</title>${path(roi)}</g>`
     })
     .join('')}</svg><figcaption>${esc(title)}</figcaption>`
  container.querySelector('image').setAttribute('href', state.thumbnail)
  container.hidden = false
  const caption = container.querySelector('figcaption')
  const highlight = (id) => {
    if (!caption.isConnected) return
    for (const node of container.parentNode.querySelectorAll('[data-map]'))
      node.classList.toggle('is-spot', node.dataset.map === id)
    const group = groups[id]
    caption.textContent = group
      ? (group.roi.name || 'Region ' + (Number(id) + 1)) +
        ' · ' +
        (group.index < steps.length ? 'Step ' + (group.index + 1) : 'Final selection')
      : title
  }
  const follow = (e) => highlight(e.target.closest('[data-map]')?.dataset.map)
  const review = container.parentNode
  const clear = () => highlight(document.activeElement?.closest?.('.ijm-preview [data-map]')?.dataset.map)
  review.onpointerover = follow
  review.onpointerleave = clear
  for (const node of preview.querySelectorAll('button[data-map]')) {
    node.onfocus = follow
    node.onblur = () => highlight()
  }
}

// ImageJ recordings are translated to the same reviewed steps as the tool list.
// Code typed here is never forwarded to an interpreter or to Fiji.
function imageRecorder(ui, { meta, sources, recipe, name, initial, apply, imageAt, batch }) {
  const send = (input) => LabUI.request('image_macro', input, ui.events.signal)
  const hasCommands =
    recipe.steps.length > 0 || recipe.roi != null || recipe.regionIndex != null || !!recipe.rois?.length
  const current =
    hasCommands || !!recipe.calibration || !!recipe.position || !!recipe.display || recipe.image != null
  const btn = (id, icon, label, cls = '') =>
    '<button type="button" class="' +
    cls +
    '" data-ijm="' +
    id +
    '" aria-label="' +
    esc(label) +
    '" title="' +
    esc(label) +
    '">' +
    ico(icon) +
    '<span>' +
    esc(label) +
    '</span></button>'
  const panel =
    '<div class="ijm-editor"><div class="ijm-reference"><div class="ijm-tabs" data-ijm="tabs" hidden><button type="button" data-ijm="showInputs">Inputs</button><button type="button" data-ijm="showLibrary">Commands</button></div><section class="lab-scroll ijm-inputs" data-ijm="inputBox" hidden><label class="lab-field" data-ijm="variants" hidden><span>Recording</span><select data-ijm="entry" aria-label="Choose a recording"></select></label><div data-ijm="controls"></div><button type="button" data-ijm="defaults">Restore defaults</button><div class="lab-quiet">These settings come from the recording. Only the displayed steps will be applied.</div><button type="button" data-ijm="resolved" class="border">Save chosen steps</button></section><section class="ijm-library" data-ijm="library"><h4>Insert a command</h4>' +
    '<label class="lab-search">' +
    ico('search') +
    '<input type="search" aria-label="Find recorded commands" placeholder="Search commands…" data-ijm="search"></label>' +
    '<div class="lab-scroll" data-ijm="list"></div></section></div><section class="ijm-main">' +
    '<div class="lab-row lab-wrap">' +
    btn('open', 'folder-open', 'Open .ijm', 'border') +
    '<input type="file" accept=".ijm,.txt" data-ijm="upload" hidden>' +
    '<select data-ijm="choice" aria-label="Example recording"><option>Examples…</option></select>' +
    btn('current', 'history', 'My steps') +
    '<div class="spacer"></div>' +
    btn('copy', 'copy', 'Copy') +
    btn('save', 'download', 'Save .ijm', 'border') +
    '</div><div class="ijm-code"><div aria-hidden="true" data-ijm="lines"></div><textarea data-ijm="source" placeholder="Paste a recording here, or choose an example." aria-label=".ijm macro text" spellcheck="false" wrap="off" maxlength="65536" autocapitalize="off" autocomplete="off"></textarea></div>' +
    '<div class="lab-row lab-wrap ijm-summary"><strong data-ijm="status" role="status">Reading recorder commands…</strong><div class="spacer"></div>' +
    '<label class="lab-check" title="' +
    'Use built-in ImageJ-style filters when an equivalent is available. Both choices run in Cellfolio.' +
    '"><input type="checkbox" data-ijm="native">ImageJ tools</label>' +
    '<select data-ijm="mode" aria-label="Apply recording" ' +
    (current ? '' : 'hidden') +
    '><option value="append">After my steps</option><option value="replace">Replace my steps</option></select></div>' +
    '<div class="ijm-review"><figure hidden data-ijm="geometry"></figure><div class="ijm-preview lab-scroll" data-ijm="preview"></div></div>' +
    '<div class="lab-quiet">Check the translated steps and their scope before applying. Use Batch to fit a recording to multiple images.</div>' +
    '</section></div>'
  let guide,
    converted,
    timer,
    serial = 0,
    warnings = [],
    applying = false
  ui.overlay(
    'Recordings',
    panel,
    'Apply steps',
    async () => {
      if (!converted || applying) return false
      applying = true
      try {
        const plan = converted.recipe
        const ok = await apply(plan, field('mode').value === 'append' && current)
        if (!ok) throw Error(ui.query('#labStatus').textContent || 'Could not apply these steps.')
        return true
      } finally {
        applying = false
      }
    },
    'list-checks',
  )
  const root = ui.query('.ijm-editor')
  const field = (k) => root.querySelector('[data-ijm="' + k + '"]')
  const area = field('source'),
    preview = field('preview'),
    geometry = field('geometry'),
    form = root.closest('form'),
    error = form.querySelector('p.lab-error'),
    submit = form.querySelector('button[type=submit]')
  let entry = 0,
    inputs = Object.create(null),
    descriptors = [],
    signature = '',
    isLibrary = true
  function navigate(show) {
    isLibrary = show
    field('inputBox').hidden = show
    field('library').hidden = !show
    field('showInputs').setAttribute('aria-pressed', String(!show))
    field('showLibrary').setAttribute('aria-pressed', String(show))
  }
  function forget() {
    entry = 0
    inputs = Object.create(null)
    descriptors = []
    signature = ''
    field('tabs').hidden = true
    field('controls').replaceChildren()
    navigate(true)
  }
  function control(d, i) {
    const attrs = `data-parameter="${i}" aria-label="${esc(d.label)}" autocomplete="off"`
    const name = esc(d.label) + (d.unit ? ' (' + esc(d.unit) + ')' : '')
    const value = esc(String(d.value))
    if (d.type === 'boolean')
      return `<label class="lab-check"><input type="checkbox" ${attrs} ${d.value ? 'checked' : ''}><span>${name}</span></label>`
    let content
    if (d.options) {
      content =
        `<select ${attrs}>` +
        d.options
          .map((x) => `<option value="${esc(x)}" ${x === d.value ? 'selected' : ''}>${esc(x)}</option>`)
          .join('') +
        '</select>'
    } else if (d.type === 'number' && d.min != null) {
      content = `<div class="ijm-control"><input type="range" min="${d.min}" max="${d.max}" step="${[d.min, d.max, d.default].every(Number.isInteger) ? 1 : 'any'}" value="${value}" ${attrs}><output>${value}</output></div>`
    } else
      content = `<input type="${d.type === 'number' ? 'number' : 'text'}" ${d.type === 'number' ? 'step="any"' : 'maxlength="512"'} value="${value}" ${attrs}>`
    return `<label class="lab-field"><span>${name}</span>${content}</label>`
  }
  function configure(value) {
    const { entries = [], fields = [], issue } = value
    const focused = field('tabs').hidden
    field('tabs').hidden = entries.length <= 1 && !fields.length
    field('variants').hidden = entries.length <= 1
    field('defaults').hidden = !fields.length
    field('entry').innerHTML = entries
      .map((u, i) => `<option value="${i}">${esc(u.name)}</option>`)
      .join('')
    field('entry').value = String(entry)
    const key = JSON.stringify(fields.map(({ value, ...s }) => s))
    if (key !== signature) {
      const old = field('inputBox').scrollTop
      let previous
      field('controls').innerHTML = fields
        .map((d, i) => {
          const title = d.group && d.group !== previous ? `<h4>${esc(d.group)}</h4>` : ''
          previous = d.group
          return title + control(d, i)
        })
        .join('')
      field('inputBox').scrollTop = old
      signature = key
    }
    descriptors = fields
    navigate(field('tabs').hidden || (!focused && isLibrary))
    const known = new Set(fields.map((d) => d.key))
    const extra = Object.keys(inputs).filter((key) => !known.has(key))
    if (issue?.includes('missing from this recording') && extra.length) {
      for (const key of extra) delete inputs[key]
      update(0)
      return false
    }
    return true
  }
  field('showInputs').onclick = () => navigate(false)
  field('showLibrary').onclick = () => navigate(true)
  field('defaults').onclick = () => {
    inputs = Object.create(null)
    signature = ''
    update(0)
  }
  field('controls').oninput = (e) => {
    const d = descriptors[e.target.dataset.parameter]
    if (!d) return
    const input = e.target
    const v = d.type === 'boolean' ? input.checked : d.type === 'number' ? input.valueAsNumber : input.value
    if (input.type === 'range') input.nextElementSibling.value = String(v)
    inputs[d.key] = v
    update(d.type === 'boolean' || d.options ? 0 : 170)
  }
  field('entry').onchange = (e) => {
    entry = Number(e.target.value)
    inputs = Object.create(null)
    signature = ''
    update(0)
  }
  field('resolved').onclick = async () => {
    if (!converted) return
    const target = converted
    const data = await send({ recipe: target.recipe }).catch((e) => ({ issues: [{ message: e.message }] }))
    if (!alive() || target !== converted) return
    if (!data.complete) {
      error.textContent =
        data.issues?.[0]?.message || 'Save the editable recipe from Image Lab to keep all settings.'
      return
    }
    download(data.text, 'text/plain;charset=utf-8', 'ijm', name + ' chosen steps')
  }
  const batchAction = document.createElement('button')
  batchAction.type = 'button'
  batchAction.className = 'border'
  batchAction.style.marginRight = 'auto'
  batchAction.dataset.ijm = 'batch'
  batchAction.innerHTML = ico('files') + 'Fit to batch'
  batchAction.title = 'Resolve the recording separately for each original input'
  batchAction.onclick = () => {
    if (!converted) return
    batch({
      recording: { source: area.value, entry, inputs: { ...inputs }, preferFiji: field('native').checked },
      sample: converted.recipe,
      readings: !!converted.reads?.length,
      title: converted.name || 'Recorded steps',
    })
  }
  submit.parentElement.prepend(batchAction)
  const alive = () => root.isConnected && ui.alive()
  const status = (msg, valid = false) => {
    if (!valid) {
      geometry.hidden = true
      geometry.replaceChildren()
      const review = geometry.parentNode
      review.onpointerover = review.onpointerleave = null
    }
    field('status').textContent = msg
    batchAction.disabled = !valid
    field('resolved').disabled = !valid
    submit.disabled = !valid
    field('copy').disabled = field('save').disabled = !valid
  }
  const failure = (msg) => {
    converted = null
    status('Check the recording')
    const line = msg.match(/^Line (\d+)/)
    preview.innerHTML =
      '<div class="ijm-issue">' +
      ico('circle-alert') +
      '<span>' +
      esc(msg) +
      '</span>' +
      (line ? '<button type="button" class="border" data-line="' + line[1] + '">Show line</button>' : '') +
      '</div>'
    icons()
  }
  const notes = (messages) => messages.map((v) => '<div class="ijm-note">' + esc(v) + '</div>').join('')
  const lineCount = () => {
    const lines = area.value.split('\n').length
    field('lines').textContent = Array.from({ length: lines }, (_, i) => i + 1).join('\n')
    field('lines').scrollTop = area.scrollTop
  }
  const check = async (ticket, permitLarge = false) => {
    if (!alive() || ticket !== serial) return
    if (!area.value.trim()) {
      status('No steps yet')
      preview.innerHTML =
        '<div class="ijm-note">Choose an example or type a command. Cellfolio translates supported commands into editable steps without running scripts.</div>'
      return
    }
    try {
      const append = current && field('mode').value === 'append'
      const state = imageAt(append)
      const { shape, calibration, display, rgb, region, regions, regionCount } = state
      const vector = (v) => {
        if (!v) return null
        const { id, outline, outlines, rle, ...geom } = v
        return geom
      }
      const image = {
        shape,
        region: vector(region),
        regions: regions?.map(vector),
        regionCount,
        calibration,
        rgb,
        display: {
          c: display.c,
          t: display.t,
          z: display.z,
          mode: display.mode,
          channels: display.channels.slice(0, 96).map(({ min, max, visible }) => ({ min, max, visible })),
        },
      }
      const spec = { source: area.value, preferFiji: field('native').checked, inputs, entry, review: true }
      let value = await send({ ...spec, image })
      if (!alive() || ticket !== serial) return
      if (value.needsPixels && sources?.length) {
        const size = sources.reduce((sum, s) => sum + (s.bytes?.length || 0), 0)
        if (
          !permitLarge &&
          (size > 12000000 ||
            (append && recipe.steps.length > 5) ||
            shape.x * shape.y * shape.z * shape.t * shape.c > 10000000)
        ) {
          if (!configure(value)) return
          status('Ready to read pixels')
          preview.innerHTML =
            '<div class="ijm-note"><span>Review this recording on a local copy. Large images or long recipes may take a moment.</span><button type="button" class="border" data-read-pixels>Read pixels</button></div>'
          preview.querySelector('[data-read-pixels]').onclick = () => check(ticket, true)
          return
        }
        status('Reading pixels…')
        preview.replaceChildren()
        value = await send({ ...spec, sources, ...(append ? { baseRecipe: recipe } : {}) })
      }
      if (!alive() || ticket !== serial || !configure(value)) return
      if (value.issue) return failure(value.issue)
      if (value.steps.length + (current && field('mode').value === 'append' ? recipe.steps.length : 0) > 80)
        throw Error('Use up to 80 steps. Replace the current steps or shorten this recording.')
      const missing = value.steps
        .map((s) => meta.commands.find((c) => c.id === s.op)?.unavailable)
        .find(Boolean)
      if (missing) throw Error(missing)
      converted = value
      const n = value.steps.length
      status(n ? n + ' editable step' + (n === 1 ? '' : 's') : 'Image settings', true)
      const readings = (index) =>
        (value.reads || [])
          .filter((r) => r.after === index)
          .map((r) => recordedReading(r, true))
          .join('')
      preview.innerHTML =
        readings(0) +
        value.steps
          .map(
            (s, i) =>
              '<button type="button" data-step="' +
              i +
              '" data-line="' +
              s.line +
              '" title="Show recorded line ' +
              s.line +
              '"><b>' +
              (i + 1) +
              '</b><span>' +
              esc(s.name) +
              recordedStepInfo(value.recipe.steps[i]) +
              '</span><small>' +
              esc(s.engine) +
              (s.scope === 'plane' ? ' · Plane' : '') +
              ' · Line ' +
              s.line +
              '</small></button>' +
              readings(i + 1),
          )
          .join('') +
        notes([
          ...warnings,
          ...(value.bindings?.length
            ? [
                (append ? 'Current image' : 'First source') +
                  ' · ' +
                  shape.x +
                  ' × ' +
                  shape.y +
                  ' px · ' +
                  shape.c +
                  ' C × ' +
                  shape.z +
                  ' Z × ' +
                  shape.t +
                  ' T',
              ]
            : []),
          ...value.notes,
          ...(n ? [] : ['The recording changes the region, display, stack position or calibration.']),
        ])
      recorderRegions(geometry, preview, state, value)
    } catch (e) {
      if (alive() && ticket === serial) failure(e.message)
    }
  }
  const update = (delay = 210) => {
    error.textContent = ''
    converted = null
    const ticket = ++serial
    clearTimeout(timer)
    status('Checking…')
    preview.replaceChildren()
    lineCount()
    timer = setTimeout(() => check(ticket), delay)
  }
  const set = (text, replace = false, notes = []) => {
    forget()
    warnings = notes
    field('mode').value = replace ? 'replace' : 'append'
    area.value = text
    area.setSelectionRange(text.length, text.length)
    area.scrollTop = area.scrollLeft = 0
    update(0)
  }
  const record = async () => {
    const ticket = ++serial
    converted = null
    status('Recording your steps…')
    try {
      const data = await send({ recipe })
      if (!alive() || ticket !== serial) return
      if (!data.complete) {
        status('Some steps need a Cellfolio recipe')
        preview.innerHTML =
          notes(['Use Save steps to retain every setting.']) +
          data.issues
            .map(
              (it) =>
                '<div class="ijm-issue">' +
                (it.step ? '<b>Step ' + it.step + '</b>' : '') +
                '<span>' +
                esc(it.message) +
                '</span></div>',
            )
            .join('')
        return
      }
      field('native').checked = recipe.steps.some((s) => s.op.startsWith('fiji.'))
      set(data.text, true, data.notes)
    } catch (e) {
      if (alive() && ticket === serial) failure(e.message)
    }
  }
  const list = () => {
    if (!guide) return
    const needle = field('search').value.toLowerCase().trim()
    const items = guide.commands.filter((v) =>
      [v.command, v.op, v.category, ...Object.keys(v.options)].join(' ').toLowerCase().includes(needle),
    )
    const snips = [...guide.snippets, ...guide.metadata].filter((s) => s.toLowerCase().includes(needle))
    field('list').innerHTML =
      (snips.length ? '<div class="lab-group">Selections & settings</div>' : '') +
      snips
        .map(
          (s) =>
            '<button type="button" data-add="' +
            esc(s) +
            '" title="' +
            esc(s) +
            '">' +
            esc(s.split('(')[0] + (s.startsWith('roiManager') ? ' · ' + s.split('"')[1] : '')) +
            '</button>',
        )
        .join('') +
      '<div class="lab-group">Operations · ' +
      items.length +
      '</div>' +
      items
        .map(
          (v) =>
            '<button type="button" data-add="' +
            esc(v.example) +
            '" title="' +
            esc(v.example) +
            '">' +
            esc(v.command) +
            '</button>',
        )
        .join('')
    field('list').scrollTop = 0
  }
  const load = async (file) => {
    if (!file) return
    try {
      if (file.size > 65536) throw Error('Choose a recording up to 64 KiB.')
      set(await file.text())
    } catch (e) {
      error.textContent = e.message
    }
  }
  area.oninput = () => {
    forget()
    warnings = []
    update()
  }
  area.onscroll = () => (field('lines').scrollTop = area.scrollTop)
  area.onkeydown = (e) => {
    if (e.key === 'Tab' && !e.shiftKey && e.altKey) {
      e.preventDefault()
      forget()
      area.setRangeText('    ', area.selectionStart, area.selectionEnd, 'end')
      update()
    }
  }
  field('search').oninput = list
  field('search').onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      field('list').querySelector('[data-add]')?.click()
    }
  }
  field('native').onchange = field('mode').onchange = () => update(0)
  field('upload').onchange = (e) => {
    load(e.target.files[0])
    e.target.value = ''
  }
  field('choice').onchange = (e) => {
    if (guide && e.target.value !== '') set(guide.examples[+e.target.value].text)
    e.target.value = ''
  }
  field('current').disabled = !current
  field('open').onclick = () => field('upload').click()
  field('current').onclick = record
  field('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(area.value)
      field('status').textContent = 'Copied recording'
    } catch {
      area.select()
      field('status').textContent = 'Selected for copying'
    }
  }
  field('save').onclick = () => {
    if (converted) download(area.value, 'text/plain;charset=utf-8', 'ijm', name + ' steps')
  }
  root.onclick = (e) => {
    const button = e.target.closest('[data-add],[data-line]')
    if (!button) return
    area.focus()
    if (button.dataset.add) {
      forget()
      const before = area.value.slice(0, area.selectionStart),
        after = area.value.slice(area.selectionEnd)
      area.setRangeText(
        (before && !before.endsWith('\n') ? '\n' : '') +
          button.dataset.add +
          (after.startsWith('\n') ? '' : '\n'),
        area.selectionStart,
        area.selectionEnd,
        'end',
      )
      if (!after) area.scrollTop = area.scrollHeight
      warnings = []
      update(0)
    } else {
      const lines = area.value.split('\n'),
        n = Math.max(0, +button.dataset.line - 1)
      const start = lines.slice(0, n).reduce((a, s) => a + s.length + 1, 0)
      area.setSelectionRange(start, start + (lines[n]?.length || 0))
      area.scrollTop = Math.max(0, n * 20 - area.clientHeight / 2)
    }
  }
  status('Loading commands…')
  send({})
    .then((data) => {
      if (!alive()) return
      guide = data
      field('choice').innerHTML =
        '<option value="">Examples…</option>' +
        guide.examples.map((e, i) => '<option value="' + i + '">' + esc(e.name) + '</option>').join('')
      list()
      if (serial) return
      if (initial != null) set(initial)
      else if (hasCommands) record()
      else set(guide.examples[0].text)
    })
    .catch((e) => {
      if (alive()) failure(e.message)
    })
}
