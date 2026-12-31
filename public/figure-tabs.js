// Tabs retain editor state only for the current session. Each tab still has
// an ordinary, independently recoverable draft in Home.
const FigureTabs = (() => {
  const strip = $('#figureTabs'),
    row = $('#ftRow')
  const saved = new Map()
  let order = [],
    busy = false,
    switching = false,
    signature = '',
    moving
  const get = (key) => (key === activeDraft ? doc : saved.get(key)?.doc)
  const canAct = () => !busy && !drag && !document.querySelector('dialog[open]')
  function add(key) {
    if (!order.includes(key)) order.push(key)
  }
  function visit() {
    add(activeDraft)
    render()
  }
  function info(key) {
    const value = get(key),
      file = NativeFiles.link(key)
    const name = value?.name || 'Untitled figure'
    const title =
      name + (file ? ' · ' + file.name + (file.dirty ? ' · Changes saved to draft only' : '') : '')
    return { key, name, title, linked: !!file, dirty: !!file?.dirty }
  }
  function render() {
    const items = order.map(info)
    const stamp = JSON.stringify([activeDraft, items])
    if (signature === stamp) return
    signature = stamp
    const wasHidden = strip.hidden
    strip.hidden = items.length < 2
    if (!strip.hidden) {
      row.innerHTML = items
        .map(({ key, name, title, linked, dirty }, i) => {
          const on = key === activeDraft
          return (
            '<div class="ft-tab' +
            (on ? ' ft-active' : '') +
            '" data-tab="' +
            esc(key) +
            '" draggable="true">' +
            '<button class="ft-name" title="' +
            esc(title) +
            '" aria-current="' +
            on +
            '" tabindex="' +
            (on ? '0' : '-1') +
            '">' +
            (dirty
              ? '<i class="ft-dot" aria-label="Unsaved file changes"></i>'
              : ico(linked ? 'file' : 'panels-top-left')) +
            '<span class="clip">' +
            esc(name) +
            '</span></button>' +
            '<button class="ft-close" title="Close tab" aria-label="Close ' +
            esc(name) +
            '">' +
            ico('x') +
            '</button></div>'
          )
        })
        .join('')
      icons()
      reveal()
      $('#ftAll').title = 'All open figures (' + items.length + ')'
    } else row.replaceChildren()
    if (wasHidden !== strip.hidden) canvas()
  }
  function reveal() {
    const active = row.querySelector('.ft-active')
    if (!active) return
    const a = active.getBoundingClientRect(),
      r = row.getBoundingClientRect()
    if (a.left < r.left) row.scrollLeft += a.left - r.left
    if (a.right > r.right) row.scrollLeft += a.right - r.right
  }
  function remember() {
    if (!order.includes(activeDraft)) return
    if (chatBusy) cancelChat()
    saved.set(activeDraft, {
      doc,
      sel,
      past,
      future,
      zoom,
      dx,
      dy,
      panel,
      branches: HistoryUI.branches(),
      layers: LayerPanel.view(),
      chat: { messages, chatSkill, chatInput, chatRevision, modelId, chatAttachment },
    })
  }
  async function open(incoming, draftId, previous) {
    if (busy || drag) return false
    if (draftId === activeDraft) {
      closeHome()
      return true
    }
    busy = true
    const resume = saved.get(draftId),
      next = resume?.doc || incoming
    try {
      await loadDoc(next)
      if (!endType() || !(await archiveCurrent())) return false
      remember()
      switching = true
      add(draftId)
      saved.delete(draftId)
      linkSnapshot = null
      past = resume?.past || []
      future = resume?.future || []
      doc = next
      activeDraft = draftId
      HistoryUI.start(previous, resume?.branches)
      try {
        localStorage.cfActive = activeDraft
      } catch {}
      sel = resume?.sel || []
      mode = 'select'
      routeHover = null
      popup.hidden = true
      panel = innerWidth <= 900 ? '' : (resume?.panel ?? panel)
      zoom = resume?.zoom ?? 1
      dx = resume?.dx ?? 0
      dy = resume?.dy ?? 0
      LayerPanel.restore(resume?.layers)
      resetChat(resume?.chat)
      closeHome()
      toolbar()
      panelUI()
      finish()
      return true
    } catch (error) {
      toast('Could not open this figure. ' + (error.message || 'Please retry.'))
      return false
    } finally {
      switching = false
      busy = false
    }
  }
  async function activate(key) {
    if (!canAct() || !order.includes(key)) return false
    if (key === activeDraft) {
      if (!home.hidden) closeHome()
      return true
    }
    return open(saved.get(key)?.doc, key)
  }
  function step(n) {
    if (order.length < 2 || !canAct()) return
    return activate(order[(order.indexOf(activeDraft) + n + order.length) % order.length])
  }
  function forget(key) {
    const left = order.filter((x) => x !== key)
    if (order.length === left.length) return
    order = left
    saved.delete(key)
    NativeFiles.release(key)
    render()
  }
  function renamed(key, name) {
    const entry = saved.get(key)
    if (!entry) return
    entry.past.push(entry.doc)
    entry.future = []
    entry.doc = { ...entry.doc, name }
    NativeFiles.mark(key)
    render()
  }
  async function close(key = activeDraft) {
    if (!canAct() || !order.includes(key)) return
    if (key === activeDraft && !endType()) return
    async function remove() {
      const i = order.indexOf(key)
      if (i < 0) return
      if (key === activeDraft) {
        if (order.length === 1) {
          if (!(await archiveCurrent())) return
          forget(key)
          return showHome()
        }
        if (!(await activate(order[i + 1] || order[i - 1]))) return
      }
      forget(key)
    }
    const link = NativeFiles.link(key)
    if (!link?.dirty) return remove()
    modal(
      'Save changes to ' + link.name + '?',
      '<p class="sub">Keep the local draft in Cellfolio or also update the project file.</p>' +
        '<div class="ft-actions"><button type="button" class="border" data-a="close">Cancel</button>' +
        '<button type="button" id="ftKeep" class="border">Keep draft only</button><button type="submit" class="primary">Save file</button></div>',
    )
    $('#ftKeep').onclick = () => {
      dialog.close()
      remove()
    }
    dialog.querySelector('form').onsubmit = async (e) => {
      e.preventDefault()
      dialog.close()
      if (!(await activate(key))) return
      if ((await NativeFiles.save()) && !NativeFiles.link(key)?.dirty) await remove()
    }
  }
  function all() {
    if (!canAct()) return
    modal(
      'Open figures',
      '<label class="field">' +
        ico('search') +
        '<input type="search" id="ftFind" autocomplete="off" placeholder="Find an open figure" aria-label="Find an open figure" autofocus></label><div id="ftList"></div>',
    )
    const input = $('#ftFind'),
      list = $('#ftList')
    function refresh() {
      const q = input.value.trim().toLowerCase()
      const items = order.map(info).filter((v) => v.title.toLowerCase().includes(q))
      list.innerHTML =
        items
          .map(({ key, name, title }) => {
            const d = get(key),
              file = NativeFiles.link(key)
            const detail = [
              file?.name || 'Local draft',
              d.artboards?.length ? d.artboards.length + ' artboards' : d.things.length + ' layers',
              file?.dirty ? 'Save file to update' : '',
            ]
              .filter(Boolean)
              .join(' · ')
            return (
              '<button type="button" data-open="' +
              esc(key) +
              '" title="' +
              esc(title) +
              '">' +
              ico(key === activeDraft ? 'check' : 'file') +
              '<span><strong class="clip">' +
              esc(name) +
              '</strong><small class="clip">' +
              esc(detail) +
              '</small></span></button>'
            )
          })
          .join('') || '<p class="sub">No open figures match.</p>'
      icons()
    }
    input.oninput = refresh
    list.onclick = (e) => {
      const key = e.target.closest('[data-open]')?.dataset.open
      if (!key) return
      dialog.close()
      activate(key)
    }
    dialog.querySelector('form').onsubmit = (e) => {
      e.preventDefault()
      list.querySelector('button')?.click()
    }
    refresh()
    input.focus()
  }
  row.onclick = (e) => {
    const key = e.target.closest('[data-tab]')?.dataset.tab
    if (!key) return
    if (e.target.closest('.ft-close')) close(key)
    else activate(key)
  }
  row.ondblclick = async (e) => {
    const key = e.target.closest('[data-tab]')?.dataset.tab
    if (!e.target.closest('.ft-name') || !key) return
    if (await activate(key)) acts.rename()
  }
  row.onauxclick = (e) => {
    const key = e.target.closest('[data-tab]')?.dataset.tab
    if (e.button === 1 && key) {
      e.preventDefault()
      close(key)
    }
  }
  row.onwheel = (e) => {
    if (row.scrollWidth <= row.clientWidth || !e.deltaY || e.ctrlKey || e.metaKey) return
    e.preventDefault()
    row.scrollLeft += e.deltaY
  }
  row.ondragstart = (e) => {
    moving = e.target.closest('[data-tab]')?.dataset.tab
    if (!moving) return
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('application/x-cellfolio-tab', moving)
  }
  row.ondragover = (e) => {
    if (!moving) return
    e.preventDefault()
    e.stopPropagation()
    e.dataTransfer.dropEffect = 'move'
    const target = e.target.closest('[data-tab]')
    for (const node of row.children)
      node.classList.toggle('ft-drop', node === target && target.dataset.tab !== moving)
  }
  row.ondrop = (e) => {
    if (!moving) return
    e.preventDefault()
    e.stopPropagation()
    const to = e.target.closest('[data-tab]')?.dataset.tab
    if (!to || to === moving) return
    const i = order.indexOf(to),
      j = order.indexOf(moving)
    if (i < 0 || j < 0) return
    order.splice(j, 1)
    order.splice(i, 0, moving)
    moving = null
    render()
  }
  row.ondragend = () => {
    moving = null
    for (const node of row.children) node.classList.remove('ft-drop')
  }
  row.onkeydown = (e) => {
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      close(e.target.closest('[data-tab]')?.dataset.tab)
      return
    }
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
    e.preventDefault()
    const index = order.indexOf(activeDraft),
      offset = e.key === 'ArrowRight' ? 1 : -1
    const key =
      e.key === 'Home'
        ? order[0]
        : e.key === 'End'
          ? order.at(-1)
          : order[(index + offset + order.length) % order.length]
    activate(key).then(() => row.querySelector('.ft-active .ft-name')?.focus())
  }
  document.addEventListener(
    'keydown',
    (e) => {
      if (!home.hidden || order.length < 2 || !canAct()) return
      if (
        (e.ctrlKey && e.key === 'Tab') ||
        ((e.ctrlKey || e.metaKey) && e.altKey && ['ArrowLeft', 'ArrowRight'].includes(e.key))
      ) {
        e.preventDefault()
        e.stopImmediatePropagation()
        step(e.key === 'ArrowLeft' || (e.key === 'Tab' && e.shiftKey) ? -1 : 1)
      }
    },
    true,
  )
  Object.assign(acts, {
    closeTab: () => close(),
    nextTab: () => step(1),
    previousTab: () => step(-1),
    openTabs: all,
  })
  return {
    visit,
    open,
    render,
    activate,
    close,
    renamed,
    forget,
    step,
    switching: () => switching,
    figures: () =>
      order.map((key) => ({
        key,
        doc: get(key),
        selection: key === activeDraft ? sel : saved.get(key).sel,
      })),
  }
})()
