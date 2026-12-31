// Project snapshots and the interactive figure builder share the MCP engine.
const { presets } = engine
const miniSvg = (d) => svgDoc(d).replace(/width="[^"]+" height="[^"]+"/, 'width="100%"')
async function templatesUI(container) {
  const figures = [
    ...engine.templates.map((t) => engine.fromTemplate(t.id, undefined, blockSettings)),
    template(3),
  ]
  container.innerHTML =
    btn('builder', 'sparkles', 'Build a figure', '', 'border') +
    figures
      .map(
        (d, i) =>
          '<button class="preview" type="button" aria-label="Open ' +
          esc(d.name) +
          '" id="example' +
          i +
          '"></button><b>' +
          esc(d.name) +
          '</b>',
      )
      .join('')
  await Promise.all(
    figures.map(async (d, i) => {
      const el = container.querySelector('#example' + i)
      el.onclick = () => replaceDoc(clone(d))
      try {
        await loadDoc(d)
        el.innerHTML = miniSvg(d)
      } catch {
        el.textContent = 'Preview unavailable'
      }
    }),
  )
}
let draft
function builder(plan, message) {
  draft = clone(plan || presets[0])
  modal(
    plan?.fromChat ? 'Review draft' : 'Build a figure',
    '<div class="build"><div class="inputs"><label>Figure title<input id="draftTitle" required maxlength="80"></label><div class="row"><label>Layout<select id="typeLayout">' +
      ['Pathway', 'Comparison', 'Cycle', 'Grid']
        .map((n) => '<option value="' + n.toLowerCase() + '">' + n + '</option>')
        .join('') +
      '</select></label><label>Palette<select id="palette">' +
      ['Violet', 'Teal', 'Berry', 'Ocean']
        .map((n) => '<option value="' + n.toLowerCase() + '">' + n + '</option>')
        .join('') +
      '</select></label></div><h3>Objects</h3><div id="steps"></div><button id="plusStep" class="border" type="button">+ Add object</button></div><div class="buildPreview"><div id="diagram"></div><div id="finder" hidden></div></div></div>',
    'Open in new tab',
    () => {
      if (draft.steps.every((s) => s.label.trim()) && draft.name.trim()) {
        const page = engine.compose(draft)
        rememberDraft()
        replaceDoc(page)
      } else toast('Enter a title and all labels.')
    },
  )
  function rememberDraft() {
    if (!message || !messages.includes(message)) return
    const updated = draftMessage(clone(draft), message.source)
    Object.assign(message, updated, { placed: true })
    refreshChat()
  }
  const openNew = dialog.querySelector('button.primary')
  const place = document.createElement('button')
  place.type = 'button'
  place.className = 'border'
  place.id = 'placeDraft'
  place.textContent = 'Insert in this figure'
  place.onclick = () => {
    if (!place.form.reportValidity()) return
    try {
      const artwork = engine.compose(draft)
      const next = clone(doc)
      const items = ArtworkKit.place(engine, next, { artwork, fit: true, group: true })
      const verified = engine.validate(next)
      change(() => {
        doc = verified
        sel = items.map((o) => o.id)
      })
      dialog.close()
      rememberDraft()
      chatSkill = ''
      chatRevision = -1
      openPanel('assistant')
      messages.push({
        text: 'Inserted as an editable group. Ungroup it to change individual layers, or undo to remove it.',
      })
      refreshChat()
    } catch (e) {
      toast(e.message)
    }
  }
  const actions = document.createElement('div')
  actions.className = 'draftActions'
  openNew.before(actions)
  actions.append(place, openNew)
  $('#typeLayout').value = draft.layout || 'pathway'
  $('#palette').value = draft.palette || 'violet'
  $('#draftTitle').value = draft.name
  $('#draftTitle').oninput = (e) => {
    draft.name = e.target.value
    previewDraft()
  }
  $('#typeLayout').onchange = (e) => {
    draft.layout = e.target.value
    previewDraft()
  }
  $('#palette').onchange = (e) => {
    draft.palette = e.target.value
    previewDraft()
  }
  $('#plusStep').onclick = () => {
    draft.steps.push({ icon: 'tc', label: 'T cell' })
    stepUI()
    pickIcon(draft.steps.length - 1)
  }
  stepUI()
}
let previewToken = 0
async function previewDraft() {
  const token = ++previewToken,
    target = $('#diagram')
  if (!target) return
  try {
    if (draft.steps.some((s) => !s.icon)) {
      target.textContent = 'Click each question mark to choose an icon for the unmatched label.'
      return
    }
    const figure = engine.compose(draft)
    await loadDoc(figure)
    if (token !== previewToken) return
    target.innerHTML = miniSvg(figure)
    $$('#steps img').forEach((el, i) => (el.src = art[draft.steps[i].icon]))
  } catch {
    if (token === previewToken) target.textContent = 'Choose an icon and enter a label for each step.'
  }
}
const unknownIcon =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><text x="12" y="36" font-size="38" fill="#6a48dd">?</text></svg>',
  )
function stepUI() {
  $('#placeDraft').disabled = $('#dialog button.primary').disabled = draft.steps.some((s) => !s.icon)
  draft.steps.forEach((s, i) => {
    if (s.icon)
      loadIcon(s.icon)
        .then((data) => {
          if (draft.steps[i] === s && $$('#steps img')[i]) $$('#steps img')[i].src = data
        })
        .catch(() => {})
  })
  $('#finder').hidden = true
  $('#steps').innerHTML = draft.steps
    .map(
      ({ icon, label }, i) =>
        '<div class="row step"><button type="button" aria-label="Change icon" title="Change icon"><img alt="' +
        (icon ? esc(nameOf(byId[icon])) : 'Choose an icon') +
        '" src="' +
        (art[icon] || (icon ? '' : unknownIcon)) +
        '"></button><input required aria-label="Label ' +
        (i + 1) +
        '" maxlength="48" value="' +
        esc(label) +
        '"><button type="button" title="Move up" ' +
        (!i ? 'disabled' : '') +
        '>' +
        ico('chevron-up') +
        '</button><button type="button" title="Remove" ' +
        (draft.steps.length === 2 ? 'disabled' : '') +
        '>' +
        ico('x') +
        '</button></div>',
    )
    .join('')
  $$('.step').forEach((r, i) => {
    const [choose, up, remove] = r.querySelectorAll('button')
    choose.onclick = () => pickIcon(i)
    up.onclick = () => {
      draft.steps.splice(i - 1, 0, draft.steps.splice(i, 1)[0])
      stepUI()
    }
    remove.onclick = () => {
      draft.steps.splice(i, 1)
      stepUI()
    }
    r.querySelector('input').oninput = (e) => {
      draft.steps[i].label = e.target.value
      previewDraft()
    }
  })
  $('#plusStep').disabled = draft.steps.length >= 8
  icons()
  previewDraft()
}
function planLabel(i, a) {
  return draft.fromChat ? draft.steps[i].label : nameOf(a).slice(0, 48)
}
function pickIcon(i) {
  const finder = $('#finder')
  finder.hidden = false
  finder.innerHTML =
    '<div class="row"><input type="search" aria-label="Find icon" placeholder="Find an icon"><button type="button" title="Back to preview">' +
    ico('x') +
    '</button></div><div class="choices"></div>'
  const input = finder.querySelector('input'),
    grid = finder.querySelector('.choices')
  finder.querySelector('button').onclick = () => (finder.hidden = true)
  function results() {
    const list = input.value ? engine.search(input.value, 40).map((r) => byId[r.id]) : ordered.slice(0, 30)
    grid.innerHTML = ''
    if (!list.length) grid.textContent = 'No matches'
    for (const a of list) {
      const el = document.createElement('button')
      el.type = 'button'
      el.title = nameOf(a)
      el.innerHTML = '<img alt=""><span class="clip">' + esc(nameOf(a)) + '</span>'
      grid.append(el)
      loadIcon(a.id)
        .then((data) => (el.firstChild.src = data))
        .catch(() => (el.disabled = true))
      el.onclick = () => {
        draft.steps[i] = { icon: a.id, label: planLabel(i, a) }
        stepUI()
      }
    }
  }
  input.oninput = results
  input.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      grid.querySelector('button')?.click()
    }
  }
  input.focus()
  results()
  icons()
}
async function requestProject(suffix = '', options = {}) {
  const response = await fetch('/api/figures' + suffix, options)
  const payload = await response.json()
  if (!response.ok) throw Error(payload.error || 'Project unavailable')
  return payload
}
function saveCopy() {
  const parent = HistoryUI.parent()
  const draft = activeDraft
  modal(
    'Save project copy',
    '<label>Project name<input required maxlength="80" id="copyName" value="' +
      esc(doc.name) +
      '"></label>' +
      (parent
        ? '<label class="version-check"><input id="saveChild" type="checkbox" checked>Link to the previous project version</label>'
        : '') +
      (HomeLibrary.canInherit(draft) ? '<label class="version-check"><input id="saveLabels" type="checkbox">Copy this draft’s folder and labels to the saved project</label>' : '') +
      '<p class="sub">Save an editable snapshot, including placed images, in Projects. Your connected Cellfolio MCP can access saved figures. Canvas changes stay in this device until you save another copy.</p>',
    'Save copy',
    async () => {
      try {
        const copy = engine.validate({ ...doc, name: $('#copyName').value })
        const keepLabels = $('#saveLabels')?.checked
        const child = parent && $('#saveChild')?.checked
        const saved = await requestProject(child ? '?parent=' + encodeURIComponent(parent) : '', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(copy),
        })
        HistoryUI.link(saved.id, draft)
        if(keepLabels) {
          try{ await HomeLibrary.inherit(draft,saved.id) }
          catch { toast('Saved the figure. You can organize it from Home.');return }
        }
        toast(child ? 'Linked version saved in Projects' : 'Copy saved in Projects')
        if (panel === 'projects') panelUI()
      } catch (e) {
        toast(e.message || 'Could not save this project')
      }
    },
  )
}
async function projectsUI(l) {
  l.innerHTML =
    btn('saveCopy', 'cloud-upload', 'Save current copy', '', 'border') +
    '<div class="row"><h3>Saved figures</h3><span class="spacer"></span>' +
    btn('refreshProjects', 'refresh-cw', '', 'Refresh projects') +
    '</div><div id="records"></div>'
  const list = l.querySelector('#records')
  async function more(cursor) {
    const wait = document.createElement('p')
    wait.className = 'sub'
    wait.textContent = 'Loading projects…'
    list.append(wait)
    try {
      const page = await requestProject(cursor ? '?cursor=' + encodeURIComponent(cursor) : '')
      wait.remove()
      if (!page.figures.length && !cursor)
        list.innerHTML =
          '<p class="sub">Save your first copy or create a figure with Cellfolio MCP. Your saved figures will appear here.</p>'
      for (const r of page.figures) {
        const b = document.createElement('button')
        b.className = 'record'
        b.innerHTML =
          ico(r.source === 'MCP' ? 'sparkles' : 'file-image') +
          '<span><strong class="clip">' +
          esc(r.name) +
          '</strong><small>' +
          esc(r.source) +
          ' · ' +
          r.count +
          ' objects · ' +
          new Date(r.created).toLocaleDateString() +
          '</small></span>'
        b.onclick = () => openRecord(r.id)
        list.append(b)
      }
      if (page.cursor) {
        const b = document.createElement('button')
        b.textContent = 'Load more'
        list.append(b)
        b.onclick = () => {
          b.remove()
          more(page.cursor)
        }
      }
      icons()
    } catch {
      wait.textContent = 'Projects are unavailable. Use File to download a local copy.'
    }
  }
  more()
}
async function openRecord(key) {
  try {
    const record = await requestProject('/' + encodeURIComponent(key))
    const d = engine.validate(record.doc)
    await loadDoc(d)
    modal(
      d.name,
      '<div class="projectPreview">' +
        miniSvg(d) +
        '</div><p class="sub">Open a working copy on this canvas. Your current canvas will be replaced. Save it first if you need to keep it.</p>',
      'Open copy',
      () => replaceDoc(d, undefined, key),
    )
  } catch {
    toast('Unable to open the saved figure. Check your account and project link.')
  }
}
function openHash() {
  const m = location.hash.match(/^#figure=([\da-f-]+)$/)
  if (m) {
    history.replaceState(null, '', location.pathname + location.search)
    closeHome()
    openRecord(m[1])
  }
}
function friends(k) {
  const source = doc.things.find((o) => o.id === k)
  const group = source && LayerPanel.groupFor(source)
  return doc.things
    .filter((o) => LayerPanel.editable(o) && (o.id === k || (group && LayerPanel.groupFor(o) === group)))
    .map((o) => o.id)
}
function selectItem(k, shift) {
  const next = friends(k)
  setSelection(
    !shift
      ? next
      : sel.includes(k)
        ? sel.filter((i) => !next.includes(i))
        : [...new Set([...sel, ...next])],
  )
}
function toggleGroup() {
  LayerPanel.group()
}
function duplicateItems(arr) {
  return Artboards.copy(arr, doc.things).map((o) => ({ ...o, x: o.x + 24, y: o.y + 24 }))
}
function layerUI(el) {
  LayerPanel.render(el)
}
function advancedOptions(o) {
  if (sel.length > 1) {
    const same = LayerPanel.exact()
    return btn('group', same ? 'ungroup' : 'group', '', same ? 'Ungroup' : 'Group') + sep
  }
  if (o.kind === 'strand') return ''
  if (o.key || o.src || o.trace || o.chemical)
    return btn(
      'flip',
      'flip-horizontal-2',
      'Flip',
      'Flip horizontally',
      'toolCaption ' + (o.flip ? 'active' : ''),
    )
  if (o.kind === 'text') return btn('italic', 'italic', '', 'Italic', o.italic ? 'active' : '')
  if (['line', 'arrow', 'leader'].includes(o.kind))
    return (
      btn('dash', 'between-horizontal-start', '', 'Dashed line', o.dashed ? 'active' : '') +
      '<input id="weight" type="number" title="Stroke width" min="1" max="30" value="' +
      (o.weight || 3) +
      '">'
    )
  return ''
}
function printFigure() {
  const style = document.createElement('style')
  style.textContent = '@page{size:' + doc.w + 'px ' + doc.h + 'px;margin:0}'
  const preview = document.createElement('section')
  preview.id = 'printArea'
  preview.innerHTML = svgDoc(doc)
  document.head.append(style)
  document.body.append(preview)
  window.addEventListener(
    'afterprint',
    () => {
      style.remove()
      preview.remove()
    },
    { once: true },
  )
  setTimeout(() => window.print(), 100)
}
Object.assign(acts, {
  builder: () => selectChatSkill('build'),
  saveCopy,
  refreshProjects: panelUI,
  group: toggleGroup,
  align: () => openPanel('arrange'),
  print: printFigure,
  flip: () => change(() => (one().flip = !one().flip)),
  italic: () => changeEmphasis('italic'),
  dash: () => change(() => (one().dashed = !one().dashed)),
})
