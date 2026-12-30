// Native documents are linked only for this editing session. Local autosave
// continues to work independently and never writes to the original file.
const NativeFiles = (() => {
  const links = new Map()
  const file = () => links.get(activeDraft)
  let started = false,
    busy = false,
    pending = false,
    draining = false
  const enabled = () => api.enabled
  const label = () => (navigator.platform?.startsWith('Mac') ? 'Show in Finder' : 'Show in folder')
  function render() {
    if (!enabled()) return
    FigureTabs.render()
    const link = file(),
      button = $('#diskFile')
    button.hidden = !link
    $('header [data-a=saveCopy]').hidden = !!link
    document.title = link ? (link.dirty ? '• ' : '') + link.name + ' · Cellfolio' : 'Cellfolio'
    $('#name').title = link ? link.name : 'Figure name'
    if (!link) return
    const text = link.dirty ? 'Save file' : 'File saved'
    button.classList.toggle('needsSave', link.dirty)
    button.title = link.dirty ? 'Save changes to ' + link.name : 'Saved to ' + link.name
    button.setAttribute('aria-label', button.title)
    button.innerHTML = ico(link.dirty ? 'save' : 'file-check-2') + text
    if (['Saved', 'Draft'].includes($('#save').textContent)) {
      $('#save').title = 'Draft saved locally. ' + button.title + '. Click for history.'
      $('#save').innerHTML = ico('cloud') + (link.dirty ? 'Draft' : 'Saved')
    }
    icons()
  }
  function mark(key = activeDraft) {
    const link = links.get(key)
    if (link) {
      link.edits++
      link.dirty = true
    }
  }
  async function send(action, key, body) {
    const headers = { 'X-Cellfolio-Document': action }
    if (key) headers['X-Cellfolio-Key'] = key
    if (body) headers['Content-Type'] = 'application/json'
    const response = await fetch('/api/documents', { method: 'POST', headers, body, cache: 'no-store' })
    if (!response.ok) {
      const { error, more } = await response.json().catch(() => ({}))
      if (more) pending = true
      throw Object.assign(Error(error || 'Could not open this file.'), { status: response.status })
    }
    return response
  }
  function release(draft) {
    const old = links.get(draft)
    links.delete(draft)
    if (old) send('release', old.key).catch(() => {})
  }
  function safely(fn) {
    if (busy || drag || document.querySelector('dialog[open]')) return false
    if (!endType()) return false
    busy = true
    return Promise.resolve()
      .then(fn)
      .catch((e) => {
        toast(e.message)
        return false
      })
      .finally(() => {
        busy = false
        if (pending && !draining) wake()
      })
  }
  function open(queued = false) {
    return safely(async () => {
      const res = await send(queued ? 'pending' : 'open')
      if (res.status === 204) return false
      const key = res.headers.get('x-cellfolio-key'),
        name = decodeURIComponent(res.headers.get('x-cellfolio-name'))
      const source = new File([await res.blob()], name)
      const ok = await openProjectFile(source)
      if (key) {
        if (ok) {
          links.set(activeDraft, { key, name, dirty: false, edits: 0 })
          render()
        } else await send('release', key)
      }
      return true
    })
  }
  function save(as = false) {
    return safely(async () => {
      const draft = activeDraft,
        prior = file(),
        count = prior?.edits,
        iteration = saveIteration
      try {
        const response = await send('save', as ? null : prior?.key, JSON.stringify(doc))
        if (response.status === 204) return false
        const { key, name } = await response.json()
        const dirty = prior ? count !== prior.edits : iteration !== saveIteration
        if (as && prior) release(draft)
        links.set(draft, { name, key, dirty, edits: 0 })
        if (draft === activeDraft) {
          render()
          toast(dirty ? 'File saved. Newer edits are in the draft.' : 'Saved ' + name)
        }
        return true
      } catch (error) {
        if (error.status !== 409 || draft !== activeDraft || document.querySelector('dialog[open]'))
          throw error
        modal(
          'Keep both versions?',
          '<p class="sub">' +
            esc(error.message) +
            '</p><p class="sub">Your edits are still open in Cellfolio.</p>',
          'Save As…',
          () => setTimeout(() => save(true), 0),
        )
        return false
      }
    })
  }
  function show() {
    return safely(async () => {
      const link = file()
      if (!link) return toast('Save this figure as a project file first.')
      await send('show', link.key)
    })
  }
  function menu() {
    if (!enabled()) return btn('project', 'save', 'Save project file')
    return (
      btn(
        'project',
        'save',
        file() ? 'Save project' : 'Save project…',
        file()?.name || 'Choose where to save this project',
      ) +
      btn('projectAs', 'save-all', 'Save project as…') +
      (file() ? btn('showFile', 'folder-search', label(), file().name) : '')
    )
  }
  async function wake() {
    if (!enabled()) return
    pending = true
    if (!started || busy || draining) return
    if (drag || document.querySelector('dialog[open]')) {
      if (drag) setTimeout(wake, 250)
      return
    }
    draining = true
    try {
      do {
        pending = false
        if (!(await open(true)) && !pending) break
        pending = true
      } while (!drag && !document.querySelector('dialog[open]'))
    } finally {
      draining = false
      if (pending && drag) setTimeout(wake, 250)
    }
  }
  function start() {
    if (!enabled() || started) return
    started = true
    const observer = new MutationObserver(() => {
      if (pending && !document.querySelector('dialog[open]')) wake()
    })
    observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] })
    window.addEventListener('beforeunload', (event) => {
      if ([...links.values()].some((entry) => entry.dirty) || (file() && typeSession)) {
        event.preventDefault()
        event.returnValue = false
      }
    })
    wake()
  }
  const api = {
    enabled: location.protocol === 'cellfolio:',
    start,
    mark,
    wake,
    save,
    open,
    show,
    menu,
    render,
    release,
    link: (id = activeDraft) => links.get(id),
  }
  return api
})()
