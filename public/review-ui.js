// Visible only while reviewing, unless the user chooses to keep pins on.
const ReviewPanel = (() => {
  const pins = $('#reviewPins'),
    badge = $('#reviewStatus b')
  let active = '',
    selected = '',
    filter = 'open',
    query = '',
    placing = false,
    writing = null,
    move = null,
    keep = false,
    by = 'Reviewer'
  try {
    by = localStorage.cfReviewAuthor?.trim().slice(0, 64) || by
  } catch {}
  const page = () => Artboards.active(doc)
  const all = () => doc.threads || []
  const activeThread = () => all().find((t) => t.id === selected)
  const index = (t) => all().indexOf(t) + 1
  const clip = (v, max = 55) => String(v || '').slice(0, max)
  const button = (cmd, glyph, label, style = '', iconOnly = false) =>
    '<button type="button" class="' +
    style +
    '" data-rv="' +
    cmd +
    '" title="' +
    esc(label) +
    '" aria-label="' +
    esc(label) +
    '">' +
    (glyph ? ico(glyph) : '') +
    (iconOnly ? '' : esc(label)) +
    '</button>'
  function reset() {
    if (active === activeDraft) return
    active = activeDraft
    filter = 'open'
    selected = ''
    query = ''
    placing = false
    writing = null
    move = null
  }
  function pin(point, k, number, current, closed, desc) {
    return (
      '<button class="rv-pin' +
      (current ? ' current' : '') +
      (closed ? ' resolved' : '') +
      '" data-pin="' +
      esc(k) +
      '" aria-label="' +
      esc('Comment ' + number + ' · ' + desc) +
      '" title="' +
      esc(desc) +
      '" style="left:' +
      point.x * scale +
      'px;top:' +
      point.y * scale +
      'px">' +
      number +
      '</button>'
    )
  }
  function draw() {
    reset()
    const count = Review.stats(doc).open
    badge.hidden = !count
    badge.textContent = count
    const focused = panel === 'review'
    $('#reviewStatus').classList.toggle('active', focused)
    if (!focused) placing = false
    stage.classList.toggle('rv-placing', placing && focused)
    pins.hidden = !keep && !focused
    if (pins.hidden || move) return
    const sheet = $('#paper')
    Object.assign(pins.style, { left: sheet.style.left, top: sheet.style.top })
    const list = all().filter(
      (t) => t.board === page() && (!t.resolved || (focused && (t.id === selected || filter !== 'open'))),
    )
    pins.innerHTML =
      list
        .map((t) =>
          pin(
            Review.locate(t, doc, geo),
            t.id,
            index(t),
            t.id === selected,
            t.resolved,
            clip(t.messages[0].text, 160),
          ),
        )
        .join('') +
      (focused && writing?.action === 'add' && writing.board === page()
        ? pin(writing, '', '+', true, false, 'New comment')
        : '')
  }
  function focusWrite() {
    const input = $('#rvText')
    if (input) {
      input.focus()
      input.setSelectionRange(input.value.length, input.value.length)
    }
  }
  function show(t) {
    if (!t) return
    if (t.id !== selected && writing?.text.trim()) return toast('Post or cancel your draft comment first.')
    placing = false
    selected = t.id
    query = ''
    if (t.board !== page()) applyBoard(Artboards.choose(doc, t.board), [], false)
    if ((t.resolved && filter === 'open') || (!t.resolved && filter === 'resolved')) filter = 'all'
    if (panel !== 'review') openPanel('review')
    else {
      panelUI()
      draw()
    }
    $('#rvThread')?.scrollIntoView({ block: 'nearest' })
  }
  function save(command) {
    const value = engine.author.edit(doc, [{ op: 'review', options: command }])
    const thread = value.log.at(-1).thread
    selected = command.action === 'remove' ? '' : thread
    placing = false
    if (command.action === 'resolve' && filter === 'open') selected = ''
    if (['add', 'reply', 'reopen'].includes(command.action) && filter === 'resolved') filter = 'open'
    writing = null
    query = ''
    change(() => {
      if (value.doc.threads) doc.threads = value.doc.threads
      else delete doc.threads
    })
    $('#rvThread')?.scrollIntoView({ block: 'nearest' })
  }
  function startNote({ x, y, layer } = {}) {
    if (writing?.text.trim()) return toast('Post or cancel your draft first.')
    selected = ''
    placing = false
    const o = layer && doc.things.find((o) => o.id === layer)
    const b = o ? geo.bounds(o) : { x: 0, y: 0, w: doc.w, h: doc.h }
    writing = {
      action: 'add',
      board: page(),
      layer,
      x: Math.min(doc.w, Math.max(0, x ?? b.x + b.w / 2)),
      y: Math.min(doc.h, Math.max(0, y ?? b.y + b.h / 2)),
      text: '',
    }
    panelUI()
    draw()
    focusWrite()
  }
  function composer() {
    if (!writing) return ''
    const title =
      writing.action === 'reply'
        ? 'Reply'
        : writing.action === 'edit'
          ? 'Edit message'
          : writing.layer
            ? 'New layer comment'
            : 'New page comment'
    return (
      '<form id="rvCompose"><div><strong>' +
      title +
      '</strong>' +
      button('cancel', 'x', 'Cancel', '', true) +
      '</div><textarea id="rvText" maxlength="2000" placeholder="Leave a note…" aria-label="Comment text" required>' +
      esc(writing.text) +
      '</textarea><div><input maxlength="64" id="rvBy" value="' +
      esc(by) +
      '" placeholder="Your name" aria-label="Reviewer display name" ' +
      (writing.action === 'edit' ? 'hidden' : '') +
      '><button type="submit" class="primary">' +
      (writing.action === 'edit' ? 'Save' : 'Post') +
      '</button></div></form>'
    )
  }
  function threadBlock(t) {
    const v = t.messages[0]
    const date = (m) =>
      new Date(m.edited || m.created).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    const open = t.id === selected
    const pageTitle = Artboards.records(doc).find((p) => p.id === t.board)?.name
    const pinInfo = [
      t.resolved ? 'Resolved' : t.anchor ? 'Layer pin' : t.detached ? 'Artboard removed' : 'Page pin',
      doc.artboards ? pageTitle : null,
    ]
      .filter(Boolean)
      .join(' · ')
    const heading =
      '<button class="rv-head" type="button" data-thread="' +
      t.id +
      '"><b>' +
      index(t) +
      '</b><span>' +
      esc(pinInfo) +
      '</span>' +
      ico(open ? 'chevron-up' : 'chevron-down') +
      '</button>'
    const assign = t.assignee ? '<span class="rv-assign">For ' + esc(t.assignee) + '</span>' : ''
    const message = (m, i) =>
      '<div class="rv-message"><div><strong>' +
      esc(m.by) +
      '</strong><time>' +
      esc(date(m)) +
      (m.edited ? ' · edited' : '') +
      '</time></div><p>' +
      esc(m.text) +
      '</p>' +
      (open
        ? '<div class="rv-msg-actions">' +
          button('edit:' + m.id, 'pencil', 'Edit', '', true) +
          (i ? button('deleteReply:' + m.id, 'trash-2', 'Delete reply', '', true) : '') +
          '</div>'
        : '') +
      '</div>'
    const body = open
      ? t.messages.map(message).join('')
      : message(v, 0) +
        (t.messages.length > 1
          ? '<small>' +
            (t.messages.length - 1) +
            (t.messages.length === 2 ? ' reply' : ' replies') +
            '</small>'
          : '')
    const tools = open
      ? '<div class="rv-thread-actions">' +
        button('reply', 'reply', 'Reply') +
        button(
          t.resolved ? 'reopen' : 'resolve',
          t.resolved ? 'rotate-ccw' : 'check',
          t.resolved ? 'Reopen' : 'Resolve',
        ) +
        button('more', 'ellipsis', 'More actions', '', true) +
        '</div><div class="rv-more" hidden>' +
        button('assign', 'user-round', 'Assign a reviewer') +
        button('move', 'map-pin', 'Move pin') +
        (t.anchor ? button('detach', 'unlink', 'Detach from layer') : '') +
        button('remove', 'trash-2', 'Delete thread') +
        '</div>'
      : ''
    return (
      '<article ' +
      (open ? 'id="rvThread"' : '') +
      ' data-review="' +
      t.id +
      '" class="rv-note' +
      (t.resolved ? ' rv-closed' : '') +
      '">' +
      heading +
      assign +
      body +
      tools +
      (open && writing?.thread === t.id ? composer() : '') +
      '</article>'
    )
  }
  function checkTarget() {
    const n = $('[data-rv=selection]')
    if (n) n.disabled = sel.length !== 1 || !one() || !!one().hidden
  }
  function render(el) {
    reset()
    if (writing?.thread && !all().some((t) => t.id === writing.thread)) writing = null
    if (writing?.action === 'add' && writing.board !== page()) writing = null
    const stats = Review.stats(doc)
    const wrapper = document.createElement('div')
    wrapper.id = 'reviews'
    const drawList = () => {
      const source = Review.list(doc, { status: filter, query, limit: 100 })
      const ids = new Set(source.items.map((t) => t.id))
      for (let i = 100; i < source.total; i += 100)
        for (const t of Review.list(doc, { status: filter, query, offset: i, limit: 100 }).items)
          ids.add(t.id)
      const matches = all()
        .filter((t) => ids.has(t.id))
        .reverse()
      const area = wrapper.querySelector('.rv-list')
      area.innerHTML =
        (writing?.action === 'add' ? composer() : '') +
        (matches.length
          ? matches.map(threadBlock).join('')
          : !writing
            ? '<div class="rv-empty">' +
              ico('messages-square') +
              '<strong>' +
              (query ? 'No matches' : filter === 'resolved' ? 'No resolved comments' : 'No open comments') +
              '</strong><p>Pin a note to the page or a selected layer. Drag a pin to reposition it.</p></div>'
            : '')
      lucide.createIcons({ root: wrapper })
      const input = wrapper.querySelector('#rvText')
      if (input) {
        input.oninput = () => (writing.text = input.value)
        input.onkeydown = (e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault()
            wrapper.querySelector('form').requestSubmit()
          }
        }
        wrapper.querySelector('form').onsubmit = (e) => {
          e.preventDefault()
          try {
            const { board, ...values } = writing
            if (board && board !== page()) throw Error('Return to the pin’s artboard first.')
            by = wrapper.querySelector('#rvBy').value.trim() || 'Reviewer'
            try {
              localStorage.cfReviewAuthor = by
            } catch {}
            save({ ...values, by, text: input.value })
          } catch (e) {
            toast(e.message)
          }
        }
      }
    }
    const hint = placing
      ? 'Pick a position on the artboard. Esc cancels.'
      : 'Review notes are included in editable project copies. They stay out of artwork exports.'
    wrapper.innerHTML =
      '<div class="rv-create">' +
      button('pin', 'map-pin-plus', placing ? 'Cancel pin' : 'Pin a note', placing ? 'border' : 'primary') +
      button('selection', 'scan', 'On layer', 'border') +
      '</div><div class="rv-search">' +
      ico('search') +
      '<input type="search" value="' +
      esc(query) +
      '" aria-label="Search comments" maxlength="200" placeholder="Find comments"></div><div class="rv-filter"><select aria-label="Show comments"><option value="open">Open · ' +
      stats.open +
      '</option><option value="resolved">Resolved · ' +
      stats.resolved +
      '</option><option value="all">All · ' +
      stats.threads +
      '</option></select>' +
      button('pins', keep ? 'eye' : 'eye-off', 'Keep pins on canvas', keep ? 'active' : '', true) +
      button('report', 'download', 'Download review notes', '', true) +
      '</div><small class="rv-hint">' +
      hint +
      '</small><div class="rv-list"></div>'
    el.append(wrapper)
    checkTarget()
    drawList()
    const search = wrapper.querySelector('.rv-search input'),
      scope = wrapper.querySelector('select')
    scope.value = filter
    scope.onchange = () => {
      filter = scope.value
      drawList()
      draw()
    }
    search.oninput = () => {
      query = search.value
      drawList()
    }
    wrapper.onclick = (e) => {
      const action = e.target.closest('[data-rv]')?.dataset.rv
      if (!action) {
        const article = e.target.closest('article')
        if (article && !e.target.closest('form')) {
          const chosen = all().find((t) => t.id === article.dataset.review)
          if (chosen.id !== selected) {
            query = ''
            return show(chosen)
          }
          if (e.target.closest('.rv-head') && !writing) {
            selected = ''
            panelUI()
            draw()
          }
        }
        return
      }
      try {
        const [cmd, arg] = action.split(':')
        const t = activeThread()
        if (cmd === 'cancel') {
          writing = null
          placing = false
          panelUI()
          draw()
          return
        }
        if (cmd === 'report') return download(Review.report(doc), 'text/plain', 'txt', doc.name + ' review')
        if (cmd === 'pins') {
          keep = !keep
          panelUI()
          draw()
          return
        }
        if (cmd === 'more') {
          const extra = wrapper.querySelector('.rv-more')
          extra.hidden = !extra.hidden
          return
        }
        if (writing?.text.trim()) return toast('Post or cancel your draft first.')
        if (cmd === 'pin' || cmd === 'move') {
          placing = placing ? false : cmd === 'pin' ? true : t.id
          writing = null
          panelUI()
          draw()
          return
        }
        if (cmd === 'selection') return startNote({ layer: one().id })
        if (cmd === 'reply' || cmd === 'edit') {
          writing = {
            action: cmd,
            thread: t.id,
            text: cmd === 'edit' ? t.messages.find((m) => m.id === arg).text : '',
          }
          if (arg) writing.message = arg
          panelUI()
          focusWrite()
          return
        }
        if (cmd === 'detach') return save({ action: 'move', thread: t.id, x: t.x, y: t.y })
        if (cmd === 'assign')
          return modal(
            'Assign a reviewer',
            '<label>Display name<input id="rvAssignee" maxlength="64" value="' +
              esc(t.assignee || '') +
              '"></label><p class="sub">This label stays in the project. No notification is sent. Leave blank to clear it.</p>',
            'Save',
            () => save({ action: 'assign', thread: t.id, assignee: $('#rvAssignee').value.trim() }),
          )
        if (cmd === 'remove' || cmd === 'deleteReply')
          return modal(
            cmd === 'remove' ? 'Delete this thread?' : 'Delete this reply?',
            '<p class="sub">You can restore this change with Undo.</p>',
            'Delete',
            () => save({ action: cmd, thread: t.id, ...(arg ? { message: arg } : {}) }),
          )
        save({ action: cmd, thread: t.id })
      } catch (e) {
        toast(e.message)
      }
    }
    draw()
  }

  const under = (e) => {
    const [x, y] = pos(e)
    return { x: Math.min(doc.w, Math.max(0, x)), y: Math.min(doc.h, Math.max(0, y)) }
  }
  stage.addEventListener(
    'pointerdown',
    (e) => {
      const pin = e.target.closest('[data-pin]')
      if ((!pin && !placing) || e.button !== 0 || typeSession || drag) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (writing?.text.trim()) return toast('Post or cancel your draft first.')
      if (placing) {
        const layer = e.target.closest('[data-id]')?.dataset.id
        const options = { ...under(e), ...(layer && !e.altKey ? { layer } : {}) }
        if (placing === true) return startNote(options)
        const thread = placing
        placing = false
        try {
          save({ action: 'move', thread, ...options })
        } catch (err) {
          toast(err.message)
        }
        return
      }
      const t = all().find((t) => t.id === pin.dataset.pin)
      if (!t) return
      move = { pin, t, x: e.clientX, y: e.clientY, id: e.pointerId, dragged: false }
      pin.setPointerCapture(e.pointerId)
    },
    true,
  )
  stage.addEventListener(
    'pointermove',
    (e) => {
      if (!move || move.id !== e.pointerId) return
      e.stopImmediatePropagation()
      if (Math.hypot(e.clientX - move.x, e.clientY - move.y) < 4 && !move.dragged) return
      const { x, y } = under(e)
      move.dragged = true
      move.pin.style.left = x * scale + 'px'
      move.pin.style.top = y * scale + 'px'
    },
    true,
  )
  function finishPin(e) {
    if (!move || move.id !== e.pointerId) return
    e.stopImmediatePropagation()
    const { t, dragged } = move
    move = null
    if (e.type === 'pointercancel') return draw()
    if (!dragged) return show(t)
    try {
      save({
        action: 'move',
        thread: t.id,
        ...under(e),
        ...(t.anchor && !e.altKey ? { layer: t.anchor.layer } : {}),
      })
    } catch (err) {
      toast(err.message)
      draw()
    }
  }
  for (const evt of ['pointerup', 'pointercancel']) stage.addEventListener(evt, finishPin, true)
  pins.addEventListener('keydown', (e) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault()
      e.stopImmediatePropagation()
      show(all().find((t) => t.id === e.target.dataset.pin))
    }
  })
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && (placing || move) && !$('dialog[open]')) {
        e.preventDefault()
        e.stopImmediatePropagation()
        move = null
        placing = false
        panelUI()
        draw()
      }
    },
    true,
  )
  acts.review = () => openPanel('review')
  return { draw, render, checkTarget }
})()
