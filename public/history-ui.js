// Named snapshots belong to this device and this draft. Saving a project
// copy explicitly makes it available to MCP. Local history never uploads.
const HistoryUI = (() => {
  const key = (draft) => 'cf.versions.parent.' + draft
  const branches = []
  const pendingBranch = new WeakMap()
  const revisionLink = new WeakMap()
  function switchLink(next) {
    const target = revisionLink.get(next)
    if (target) link(target)
  }
  function track(previous) {
    if (revisionLink.has(doc)) revisionLink.set(previous, revisionLink.get(doc))
  }
  const cache = new Map()
  let dbPromise
  function parent(draft = activeDraft) {
    try {
      return cache.get(draft) || localStorage.getItem(key(draft))
    } catch {
      return cache.get(draft)
    }
  }
  function link(project, draft = activeDraft) {
    if (!project) return
    cache.set(draft, project)
    if (draft === activeDraft) revisionLink.set(doc, project)
    try {
      localStorage.setItem(key(draft), project)
    } catch {}
  }
  function start(project, previous = []) {
    branches.splice(0, branches.length, ...previous)
    if (project) link(project)
  }
  function captureBranch(previous, redo) {
    track(previous)
    if (redo.length) pendingBranch.set(previous, redo[0])
  }
  function recordBranch(previous) {
    const value = pendingBranch.get(previous)
    if (!value) return
    pendingBranch.delete(previous)
    if (branches[0]?.value === value) return
    branches.unshift({
      id: id(),
      value,
      created: Date.now(),
      title: Versions.title(Versions.compare(previous, value)),
    })
    branches.splice(largeDraft(value) ? 2 : 8)
  }
  function database() {
    if (!dbPromise)
      dbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open('CellfolioSnapshots', 1)
        req.onupgradeneeded = () => {
          req.result.createObjectStore('metadata', { keyPath: 'id' }).createIndex('draft', 'draft')
          req.result.createObjectStore('content')
        }
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(Error('Local snapshot storage is unavailable.'))
      }).catch((e) => {
        dbPromise = null
        throw e
      })
    return dbPromise
  }
  async function stored(action, draft, entry, value) {
    const store = await database()
    return new Promise((resolve, reject) => {
      const tx = store.transaction(
        ['metadata', 'content'],
        action === 'list' || action === 'get' ? 'readonly' : 'readwrite',
      )
      const meta = tx.objectStore('metadata'),
        content = tx.objectStore('content')
      let req
      if (action === 'list') req = meta.index('draft').getAll(draft)
      if (action === 'get') req = content.get(entry.id)
      if (action === 'put') {
        meta.put(entry)
        if (value) content.put(value, entry.id)
      }
      if (action === 'remove') {
        meta.delete(entry.id)
        content.delete(entry.id)
      }
      tx.oncomplete = () => resolve(req?.result)
      tx.onabort = () =>
        reject(Error('Could not update snapshots. Check free disk space or download the figure.'))
    })
  }
  const button = (cmd, glyph, label, style = '') =>
    '<button type="button" class="' +
    style +
    '" data-hist="' +
    cmd +
    '" title="' +
    esc(label) +
    '">' +
    (glyph ? ico(glyph) : '') +
    esc(label) +
    '</button>'
  function open(initial) {
    if (!home.hidden || drag || typeSession || $('dialog[open]')) return
    const draft = activeDraft,
      serial = saveIteration,
      head = parent()
    if (head) revisionLink.set(doc, head)
    const timeline = [...past, doc, ...future.slice().reverse()],
      now = past.length
    const dialog = document.createElement('dialog')
    dialog.id = 'figureHistory'
    dialog.setAttribute('aria-labelledby', 'fhTitle')
    const q = (s) => dialog.querySelector(s)
    const panes = { recent: 'This session', local: 'Snapshots', projects: 'Projects' }
    const textDate = (stamp) =>
      new Date(stamp).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    const frame = (label) => '<figure><figcaption>' + label + '</figcaption><div></div></figure>'
    dialog.innerHTML =
      '<div class="fh-head">' +
      ico('history') +
      '<h2 id="fhTitle">History & snapshots</h2>' +
      button('checkpoint', 'camera', 'New snapshot', 'border') +
      '<button type="button" aria-label="Close" data-hist="close">' +
      ico('x') +
      '</button></div>' +
      '<div class="fh-main"><section class="fh-side"><div class="fh-tabs">' +
      Object.entries(panes)
        .map(([v, n]) => button(v, null, n))
        .join('') +
      '</div><div class="fh-description"></div><div class="fh-entries"></div></section>' +
      '<section class="fh-detail"><div class="fh-bar"><strong></strong><select aria-label="Compare artboard"></select>' +
      button('view', 'columns-2', 'Compare', 'border') +
      '</div><div class="fh-pair">' +
      frame('Current figure') +
      frame('Selected version') +
      '</div>' +
      '<div class="fh-report"></div><div class="fh-events"></div></section></div>' +
      '<div class="fh-footer"><span role="status"></span>' +
      button('options', 'ellipsis', 'Manage', 'border') +
      button('fork', 'copy', 'Open copy', 'border') +
      button('restore', 'history', 'Restore', 'primary') +
      '</div>' +
      '<form class="fh-question" hidden><label><strong></strong><input maxlength="90" autocomplete="off"></label><p></p><div>' +
      button('cancel', null, 'Cancel', 'border') +
      '<button type="submit" class="primary">Save</button></div></form>'
    document.body.append(dialog)
    dialog.showModal()
    const entries = q('.fh-entries'),
      status = q('[role=status]'),
      question = q('.fh-question'),
      selector = q('.fh-bar select')
    let pane = '',
      rows = [],
      selected,
      version,
      compare = false,
      ticket = 0,
      focus = null,
      questionAction,
      working = false
    const help = (text) => (status.textContent = text)
    const stale = () => draft !== activeDraft || serial !== saveIteration || !home.hidden
    const controls = () => {
      const on = !!version && selected && selected.value !== doc
      for (const key of ['restore', 'fork']) q('[data-hist=' + key + ']').disabled = !on || working
      const restoring = q('[data-hist=restore]')
      restoring.lastChild.textContent = selected?.step != null ? 'Go to step' : 'Restore'
      q('[data-hist=options]').hidden = pane !== 'local' || !selected
      q('[data-hist=checkpoint]').disabled = working
    }
    function list() {
      entries.innerHTML =
        (pane === 'projects'
          ? '<div class="fh-row">' +
            button('save', 'folder-plus', 'Save copy to Projects', 'border') +
            button('refresh', 'refresh-cw', 'Refresh', 'border') +
            '</div>'
          : '') +
        rows
          .map((entry, i) => {
            const icon = entry.branch
              ? 'git-branch'
              : entry.value === doc
                ? 'circle-dot'
                : entry.step != null
                  ? 'history'
                  : pane === 'local'
                    ? 'camera'
                    : entry.id === head
                      ? 'bookmark'
                      : 'layers'
            return (
              '<button class="fh-item" data-fh-i="' +
              i +
              '" aria-pressed="' +
              (entry === selected) +
              '">' +
              ico(icon) +
              '<span><strong>' +
              esc(entry.title) +
              '</strong><small>' +
              esc(entry.info) +
              '</small></span></button>'
            )
          })
          .join('') +
        (rows.length
          ? ''
          : pane === 'local'
            ? '<div class="fh-empty">Keep a named version on this device. Snapshots include all artboards, data sheets and editable images.</div>'
            : '<div class="fh-empty">Save a copy first to see related versions and edits from connected tools.</div>')
      if (pane === 'local' && selected)
        entries.insertAdjacentHTML(
          'beforeend',
          '<div class="fh-manage" hidden>' +
            button('rename', 'pencil', 'Rename') +
            button('download', 'download', 'Download') +
            button('remove', 'trash-2', 'Delete snapshot') +
            '</div>',
        )
      lucide.createIcons({ root: dialog })
    }
    function showChanges() {
      const report = Versions.compare(doc, version)
      q('.fh-report').textContent = report.total
        ? 'Changes from current · ' + Versions.title(report)
        : 'Same artwork and data as the current figure'
      q('.fh-events').innerHTML =
        report.changes
          .map(
            (v) =>
              '<div><strong>' +
              esc(v.title || v.kind) +
              '</strong><span>' +
              esc(
                [v.page, v.kind, v.change, v.fields?.slice(0, 7).join(', ')].filter(Boolean).join(' · '),
              ) +
              '</span></div>',
          )
          .join('') +
        (report.nextOffset ? '<p>Showing the first ' + report.nextOffset + ' changes</p>' : '')
    }
    async function preview() {
      const token = ++ticket
      const pages = Array.from(dialog.querySelectorAll('.fh-pair figure>div'))
      q('.fh-pair').classList.toggle('fh-compare', compare)
      q('[data-hist=view]').setAttribute('aria-pressed', String(compare))
      const render = async (d, slot) => {
        const el = pages[slot]
        el.textContent = 'Loading…'
        const page = Artboards.records(d).find((v) => v.id === selector.value)
        if (!page) {
          el.textContent = 'Artboard absent'
          return
        }
        await loadDoc(page)
        if (!dialog.open || token !== ticket) return
        const img = new Image()
        img.alt = page.name
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgDoc(page))
        el.replaceChildren(img)
      }
      try {
        await Promise.all([render(version, 1), ...(compare ? [render(doc, 0)] : [])])
      } catch (e) {
        if (token === ticket) help('Preview failed. ' + e.message)
      }
    }
    function blank() {
      version = null
      selected = null
      ++ticket
      controls()
      selector.innerHTML = ''
      selector.hidden = true
      q('.fh-detail').classList.add('fh-blank')
      q('.fh-bar strong').textContent = doc.name
      q('.fh-events').innerHTML = ''
      q('.fh-report').textContent = ''
      q('.fh-pair figure:last-child>div').innerHTML = miniSvg(doc)
    }
    async function select(entry) {
      if (!entry) return
      const token = ++ticket
      version = null
      selected = entry
      controls()
      list()
      q('.fh-item[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' })
      try {
        const d =
          entry.value ||
          (pane === 'local'
            ? await stored('get', draft, entry)
            : (await requestProject('/' + encodeURIComponent(entry.id))).doc)
        if (!dialog.open || token !== ticket) return
        if (!d) throw Error('This snapshot has been removed.')
        version = entry.value || engine.validate(d)
        q('.fh-detail').classList.remove('fh-blank')
        q('.fh-bar strong').textContent = entry.title
        const boards = new Map(
          [...Artboards.records(doc), ...Artboards.records(version)].map((v) => [v.id, v.name]),
        )
        selector.innerHTML = [...boards]
          .map(([k, v]) => '<option value="' + esc(k) + '">' + esc(v) + '</option>')
          .join('')
        selector.hidden = boards.size === 1
        selector.value = Artboards.active(version)
        controls()
        showChanges()
        help(
          entry.value === doc
            ? 'This is your current version.'
            : entry.step != null
              ? 'Move in undo history. Use Redo to move forward.'
              : 'Restore is undoable. Open copy keeps this draft separate.',
        )
        await preview()
      } catch (e) {
        if (token === ticket) {
          blank()
          help(e.message)
        }
      }
    }
    async function switchTo(which, choice) {
      blank()
      const token = ++ticket
      pane = which
      rows = []
      for (const b of dialog.querySelectorAll('.fh-tabs button'))
        b.setAttribute('aria-pressed', String(b.dataset.hist === pane))
      entries.innerHTML = '<p class="fh-empty">Loading…</p>'
      q('.fh-description').textContent = {
        recent: 'Undo history and earlier branches in this session.',
        local: 'Private on this device. Only project copies are available to MCP.',
        projects: 'Copies linked to this draft, including assistant revisions.',
      }[pane]
      help('')
      try {
        if (which === 'recent') {
          rows = timeline
            .map((value, i) => ({
              step: i,
              value,
              title:
                i === now
                  ? 'Current figure'
                  : i === 0
                    ? 'First available state'
                    : Versions.title(Versions.compare(timeline[i - 1], value)),
              info:
                i === now
                  ? 'Current · ' + value.name
                  : (i < now ? 'Undo' : 'Redo') + ' ' + Math.abs(i - now) + ' · ' + value.name,
            }))
            .reverse()
          rows.push(
            ...branches.map((v) => ({
              ...v,
              branch: true,
              info: 'Earlier branch · ' + textDate(v.created),
            })),
          )
        } else if (which === 'local') {
          const data = await stored('list', draft)
          if (token !== ticket || !dialog.open) return
          rows = data
            .sort((a, b) => b.created - a.created)
            .map((s) => ({ ...s, info: textDate(s.created) + ' · ' + s.count + ' layers' }))
        } else if (head) {
          const all = []
          let cursor = null
          do {
            const data = await requestProject(cursor ? '?cursor=' + encodeURIComponent(cursor) : '')
            if (token !== ticket || !dialog.open) return
            all.push(...data.figures)
            cursor = data.cursor
          } while (cursor)
          const family = Versions.related(all, head)
          rows = family.map((record) => ({
            ...record,
            title: record.name,
            info:
              (record.id === head
                ? 'Linked'
                : record.parent === head
                  ? 'Child · ' + record.source
                  : record.id === family.find((r) => r.id === head)?.parent
                    ? 'Parent'
                    : record.source) +
              ' · ' +
              textDate(record.created),
          }))
        }
        list()
        const match = choice && rows.find((v) => v.id === choice)
        await select(match || rows.find((v) => v.value === doc) || rows[0])
      } catch (e) {
        if (token === ticket) {
          entries.textContent = ''
          help(e.message)
        }
      }
    }

    function ask(action) {
      if (working) return
      questionAction = action
      focus = document.activeElement
      const input = question.querySelector('input'),
        deleting = action === 'remove'
      question.querySelector('strong').textContent = deleting
        ? 'Delete this snapshot?'
        : action === 'rename'
          ? 'Rename snapshot'
          : 'New local snapshot'
      question.querySelector('p').textContent = deleting
        ? '“' +
          selected.title +
          '” will be permanently removed from this device. Your current figure will stay open.'
        : 'Local snapshots keep all editable data. Use Save copy to share a version with MCP.'
      input.hidden = deleting
      input.value = action === 'checkpoint' ? doc.name.slice(0, 90) : selected.title
      question.querySelector('button[type=submit]').textContent = deleting
        ? 'Delete snapshot'
        : 'Save snapshot'
      for (const child of dialog.children) child.inert = child !== question
      question.hidden = false
      if (deleting) q('[data-hist=cancel]').focus()
      else {
        input.focus()
        input.select()
      }
    }
    function cancel() {
      question.hidden = true
      for (const child of dialog.children) child.inert = false
      focus?.focus()
      questionAction = null
    }
    function close() {
      dialog.close()
    }
    async function restore(fork) {
      if (!version || stale() || working) throw Error('The active draft changed. Reopen history.')
      working = true
      controls()
      try {
        const next = clone(version)
        await loadDoc(next)
        if (!dialog.open || stale()) return
        close()
        if (fork) {
          next.name = (next.name.slice(0, 95) + ' copy').slice(0, 100)
          return replaceDoc(next, undefined, pane === 'projects' ? selected.id : null)
        }
        // Each stored version is a complete project. Do not replay symbol
        // changes or constraints from the document it is replacing.
        if (selected.step != null) {
          past = timeline.slice(0, selected.step)
          future = timeline.slice(selected.step + 1).reverse()
        } else {
          snapshot()
          recordBranch(linkSnapshot)
        }
        linkSnapshot = null
        const nextParent = pane === 'projects' ? selected.id : revisionLink.get(version)
        resetChat()
        applyBoard(next, [], false)
        if (nextParent) link(nextParent)
        toast(selected.step != null ? 'Moved in history' : 'Version restored')
      } finally {
        working = false
        controls()
      }
    }
    selector.onchange = () => {
      if (version) preview()
    }
    question.onsubmit = async (e) => {
      e.preventDefault()
      if (working || stale()) return
      const title = question.querySelector('input').value.trim()
      if (!title && questionAction !== 'remove') {
        question.querySelector('input').focus()
        return
      }
      const action = questionAction
      const entry =
        action === 'checkpoint'
          ? { id: id(), draft, title, created: Date.now(), count: Artboards.items(doc).length }
          : { ...selected, title }
      delete entry.info
      working = true
      try {
        await stored(
          action === 'remove' ? 'remove' : 'put',
          draft,
          entry,
          action === 'checkpoint' ? doc : undefined,
        )
        if (!dialog.open) return
        cancel()
        await switchTo('local', entry.id)
        help(action === 'remove' ? 'Snapshot deleted' : 'Saved on this device')
      } catch (e) {
        cancel()
        help(e.message)
      } finally {
        working = false
        controls()
      }
    }
    dialog.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !question.hidden) {
        e.preventDefault()
        cancel()
      }
      e.stopPropagation()
    })
    dialog.addEventListener('click', async (e) => {
      const b = e.target.closest('button')
      if (!b || working) return
      if (b.dataset.fhI != null) return select(rows[+b.dataset.fhI])
      const cmd = b.dataset.hist
      if (Object.hasOwn(panes, cmd)) return switchTo(cmd)
      try {
        if (cmd === 'refresh') return switchTo(pane)
        if (cmd === 'close') return close()
        if (cmd === 'save') {
          close()
          return acts.saveCopy()
        }
        if (cmd === 'cancel') return cancel()
        if (cmd === 'view' && version) {
          compare = !compare
          return preview()
        }
        if (cmd === 'checkpoint' || cmd === 'remove' || cmd === 'rename') return ask(cmd)
        if (cmd === 'options') {
          const bar = q('.fh-manage')
          bar.hidden = !bar.hidden
          if (!bar.hidden) bar.scrollIntoView({ block: 'nearest' })
          return
        }
        if (cmd === 'download' && version)
          return download(JSON.stringify(version), 'application/json', 'cellfolio', version.name)
        if (cmd === 'restore' || cmd === 'fork') await restore(cmd === 'fork')
      } catch (e) {
        help(e.message)
      }
    })
    dialog.addEventListener(
      'close',
      () => {
        ticket++
        dialog.remove()
      },
      { once: true },
    )
    switchTo(initial || 'recent')
  }
  $('#save').setAttribute('role', 'button')
  $('#save').setAttribute('aria-label', 'Open history and snapshots')
  $('#save').tabIndex = 0
  $('#save').onclick = () => open()
  $('#save').onkeydown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      e.stopPropagation()
      open()
    }
  }
  return { open, parent, link, start, captureBranch, recordBranch, switchLink, branches: () => branches.slice() }
})()
acts.history = () => HistoryUI.open()
