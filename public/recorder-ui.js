// ImageJ recordings are translated to the same reviewed steps as the tool list.
// Code typed here is never forwarded to an interpreter or to Fiji.
function imageRecorder(ui, { meta, recipe, name, initial, apply, imageAt }) {
  const send = (input) => LabUI.request('image_macro', input, ui.events.signal)
  const current = recipe.steps.length > 0
  const btn = (id, icon, label, cls = '') =>
    '<button type="button" class="' +
    cls +
    '" data-ijm="' +
    id +
    '" title="' +
    esc(label) +
    '">' +
    ico(icon) +
    '<span>' +
    esc(label) +
    '</span></button>'
  const panel =
    '<div class="ijm-editor"><section class="ijm-library"><h4>Insert a command</h4>' +
    '<label class="lab-search">' +
    ico('search') +
    '<input type="search" aria-label="Find ImageJ commands" placeholder="Search commands…" data-ijm="search"></label>' +
    '<div class="lab-scroll" data-ijm="list"></div></section><section class="ijm-main">' +
    '<div class="lab-row lab-wrap">' +
    btn('open', 'folder-open', 'Open .ijm', 'border') +
    '<input type="file" accept=".ijm,.txt" data-ijm="upload" hidden>' +
    '<select data-ijm="choice" aria-label="Example recording"><option>Examples…</option></select>' +
    btn('current', 'history', 'My steps') +
    '<div class="spacer"></div>' +
    btn('copy', 'copy', 'Copy') +
    btn('save', 'download', 'Save .ijm', 'border') +
    '</div><div class="ijm-code"><div aria-hidden="true" data-ijm="lines"></div><textarea data-ijm="source" placeholder="Paste an ImageJ recording here, or choose an example." aria-label="ImageJ macro text" spellcheck="false" wrap="off" maxlength="65536" autocapitalize="off" autocomplete="off"></textarea></div>' +
    '<div class="lab-row lab-wrap ijm-summary"><strong data-ijm="status" role="status">Reading recorder commands…</strong><div class="spacer"></div>' +
    '<label class="lab-check" title="' +
    'Use built-in ImageJ-style filters when an equivalent is available. Both choices run in Cellfolio.' +
    '"><input type="checkbox" data-ijm="native">ImageJ tools</label>' +
    '<select data-ijm="mode" aria-label="Apply recording" ' +
    (current ? '' : 'hidden') +
    '><option value="append">After my steps</option><option value="replace">Replace my steps</option></select></div>' +
    '<div class="ijm-preview lab-scroll" data-ijm="preview"></div>' +
    '<div class="lab-quiet">Review the translation before applying. Scope and plugin settings can differ from ImageJ. Use Batch for multiple images.</div>' +
    '</section></div>'
  let guide,
    converted,
    timer,
    serial = 0,
    warnings = [],
    applying = false
  ui.overlay(
    'ImageJ recordings',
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
    form = root.closest('form'),
    error = form.querySelector('p.lab-error'),
    submit = form.querySelector('button[type=submit]')
  const alive = () => root.isConnected && ui.alive()
  const status = (msg, valid = false) => {
    field('status').textContent = msg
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
  const check = async (ticket) => {
    if (!alive() || ticket !== serial) return
    if (!area.value.trim()) {
      status('No steps yet')
      preview.innerHTML =
        '<div class="ijm-note">Choose an example or type a command. Cellfolio translates supported commands into editable steps without running scripts.</div>'
      return
    }
    try {
      const append = current && field('mode').value === 'append'
      const { shape, calibration, display, rgb } = imageAt(append)
      const image = {
        shape,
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
      const value = await send({ source: area.value, preferFiji: field('native').checked, image })
      if (!alive() || ticket !== serial) return
      if (value.steps.length + (current && field('mode').value === 'append' ? recipe.steps.length : 0) > 80)
        throw Error('Use up to 80 steps. Replace the current steps or shorten this recording.')
      const missing = value.steps
        .map((s) => meta.commands.find((c) => c.id === s.op)?.unavailable)
        .find(Boolean)
      if (missing) throw Error(missing)
      converted = value
      const n = value.steps.length
      status(n ? n + ' editable step' + (n === 1 ? '' : 's') : 'Image settings', true)
      preview.innerHTML =
        value.steps
          .map(
            (s, i) =>
              '<button type="button" data-line="' +
              s.line +
              '" title="Show recorded line ' +
              s.line +
              '"><b>' +
              (i + 1) +
              '</b><span>' +
              esc(s.name) +
              '</span><small>' +
              esc(s.engine) +
              (s.scope === 'plane' ? ' · Plane' : '') +
              ' · Line ' +
              s.line +
              '</small></button>',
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
    warnings = []
    update()
  }
  area.onscroll = () => (field('lines').scrollTop = area.scrollTop)
  area.onkeydown = (e) => {
    if (e.key === 'Tab' && !e.shiftKey && e.altKey) {
      e.preventDefault()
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
      else if (current) record()
      else set(guide.examples[0].text)
    })
    .catch((e) => {
      if (alive()) failure(e.message)
    })
}
