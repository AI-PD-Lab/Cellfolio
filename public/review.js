// Threads live in the editable project, outside the artwork. Page positions
// are retained when the layer a comment followed is removed.
const Review = (() => {
  const actions = ['add', 'reply', 'edit', 'resolve', 'reopen', 'move', 'assign', 'remove', 'deleteReply']
  const need = (valid, message) => {
    if (!valid) throw Error(message)
  }
  const validId = (k) =>
    typeof k === 'string' &&
    /^[\w-]{1,80}$/.test(k) &&
    !['constructor', 'prototype', '__proto__'].includes(k)
  const id = (v) => {
    need(validId(v), 'Choose a valid comment ID.')
    return v
  }
  const when = (stamp) => {
    need(
      typeof stamp === 'string' && stamp.length <= 32 && Number.isFinite(Date.parse(stamp)),
      'Check the comment date.',
    )
    return new Date(stamp).toISOString()
  }
  const text = (v, max = 2000) => {
    need(
      typeof v === 'string' &&
        v.trim() &&
        v.length <= max &&
        !/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(v),
      'Enter 1–' + max + ' characters.',
    )
    return v.trim()
  }
  const point = (v, lo, hi) => {
    need(
      Number.isFinite(v) && v >= lo - 0.000001 && v <= hi + 0.000001,
      'Place the pin inside the artboard.',
    )
    return Math.min(hi, Math.max(lo, v))
  }
  const round = (n) => Math.round(n * 100) / 100
  const position = (d, x, y) => ({ x: round(point(x, 0, d.w)), y: round(point(y, 0, d.h)) })
  function attach(thread, d, options, geo) {
    delete thread.anchor
    if (options.layer != null) {
      const o = d.things.find((o) => o.id === id(options.layer))
      need(o && !o.hidden, 'Select a visible layer on this artboard.')
      const box = geo.bounds(o)
      const x = options.x ?? Math.min(d.w, Math.max(0, box.x + box.w / 2))
      const y = options.y ?? Math.min(d.h, Math.max(0, box.y + box.h / 2))
      const p = position(d, x, y)
      thread.anchor = {
        layer: o.id,
        u: (p.x - box.x) / Math.max(1, box.w),
        v: (p.y - box.y) / Math.max(1, box.h),
      }
      Object.assign(thread, p)
    } else Object.assign(thread, position(d, options.x ?? d.w / 2, options.y ?? d.h / 2))
    thread.board = Artboards.active(d)
  }
  function locate(thread, page, geo) {
    const a = thread.anchor
    const o = a && page.things.find((v) => v.id === a.layer)
    if (!o) return { x: Math.min(page.w, thread.x), y: Math.min(page.h, thread.y) }
    const box = geo.bounds(o)
    const limit = (v, m) => Math.max(0, Math.min(m, round(v)))
    return {
      x: limit(box.x + a.u * Math.max(1, box.w), page.w),
      y: limit(box.y + a.v * Math.max(1, box.h), page.h),
    }
  }
  function sync(d, geo) {
    if (!d.threads?.length) return
    const pages = Artboards.records(d)
    const boardById = new Map(pages.map((v) => [v.id, v]))
    const layerBoard = new Map(pages.flatMap((p) => p.things.map((o) => [o.id, p])))
    for (const t of d.threads) {
      let page = boardById.get(t.board)
      if (t.anchor) {
        const moved = layerBoard.get(t.anchor.layer)
        if (moved) {
          page = moved
          t.board = moved.id
        } else delete t.anchor
      }
      if (!page) {
        page = boardById.get(Artboards.active(d))
        t.board = page.id
        t.detached = true
      }
      Object.assign(t, locate(t, page, geo))
    }
  }
  function validate(raw, doc) {
    if (raw.threads == null) return
    need(
      Array.isArray(raw.threads) && raw.threads.length <= 300,
      'Use up to 300 review threads per figure.',
    )
    const seen = new Set()
    const fresh = (k) => {
      need(!seen.has(k), 'Each comment needs a unique ID.')
      seen.add(k)
      return id(k)
    }
    let chars = 0
    const threads = raw.threads.map((t) => {
      need(
        t && Array.isArray(t.messages) && t.messages.length && t.messages.length <= 60,
        'Use 1–60 messages in a review thread.',
      )
      const entry = {
        id: fresh(t.id),
        board: id(t.board),
        x: point(t.x, 0, 5000),
        y: point(t.y, 0, 5000),
        messages: t.messages.map((m) => {
          const item = { id: fresh(m.id), by: text(m.by, 64), text: text(m.text), created: when(m.created) }
          if (m.edited) item.edited = when(m.edited)
          chars += item.text.length
          need(chars <= 500000, 'Keep project comments under 500,000 characters in total.')
          return item
        }),
      }
      if (t.resolved) entry.resolved = when(t.resolved)
      if (t.assignee) entry.assignee = text(t.assignee, 64)
      if (t.detached === true) entry.detached = true
      if (t.anchor)
        entry.anchor = {
          layer: id(t.anchor.layer),
          u: point(t.anchor.u, -100000, 100000),
          v: point(t.anchor.v, -100000, 100000),
        }
      return entry
    })
    if (threads.length) {
      doc.threads = threads
      sync(doc, createGeometry())
    }
  }
  function edit(d, a, geo) {
    need(actions.includes(a.action), 'Choose a supported review action.')
    const date = new Date().toISOString()
    const body = () => ({
      id: crypto.randomUUID(),
      by: text(a.by ?? 'Reviewer', 64),
      text: text(a.text),
      created: date,
    })
    if (a.action === 'add') {
      const item = { id: a.thread == null ? crypto.randomUUID() : id(a.thread), messages: [body()] }
      if (a.assignee) item.assignee = text(a.assignee, 64)
      attach(item, d, a, geo)
      ;(d.threads ||= []).push(item)
      return item.id
    }
    const thread = (d.threads || []).find((t) => t.id === a.thread)
    need(thread, 'Choose an existing thread. Use review_threads to find IDs.')
    if (a.action === 'move') {
      need(a.layer != null || (a.x != null && a.y != null), 'Supply a layer or a new pin position.')
      attach(thread, d, a, geo)
      delete thread.detached
    }
    if (a.action === 'assign') {
      if (a.assignee) thread.assignee = text(a.assignee, 64)
      else delete thread.assignee
    }
    if (a.action === 'resolve') thread.resolved = date
    if (a.action === 'reopen') delete thread.resolved
    if (a.action === 'reply') {
      thread.messages.push(body())
      delete thread.resolved
    }
    if (a.action === 'edit' || a.action === 'deleteReply') {
      const index = a.message == null ? 0 : thread.messages.findIndex((m) => m.id === a.message)
      need(index >= 0, 'Choose a message from this thread.')
      if (a.action === 'deleteReply') {
        need(index > 0, 'Choose a reply to delete.')
        thread.messages.splice(index, 1)
      } else Object.assign(thread.messages[index], { text: text(a.text), edited: date })
    }
    if (a.action === 'remove') {
      d.threads = d.threads.filter((t) => t !== thread)
      if (!d.threads.length) delete d.threads
    }
    return thread.id
  }
  function stats(d) {
    const all = d.threads || [],
      resolved = all.filter((t) => t.resolved).length
    return {
      threads: all.length,
      open: all.length - resolved,
      resolved,
      messages: all.reduce((n, t) => n + t.messages.length, 0),
    }
  }
  function list(d, { thread, status = 'all', board, query = '', offset = 0, limit = 20 } = {}) {
    need(
      Number.isInteger(limit) && limit >= 1 && limit <= 100 && Number.isInteger(offset) && offset >= 0,
      'Use a positive limit up to 100 and a nonnegative offset.',
    )
    need(typeof query === 'string' && query.length <= 200, 'Search for up to 200 characters.')
    need(['open', 'resolved', 'all'].includes(status), 'Choose open, resolved or all.')
    const pages = new Map(Artboards.records(d).map((p) => [p.id, p]))
    if (board) need(pages.has(board), 'Unknown artboard.')
    const words = query.toLowerCase().trim().split(/\s+/)
    const rows = (d.threads || []).filter((t) => {
      if (
        (thread && t.id !== thread) ||
        (board && t.board !== board) ||
        (status === 'open' && t.resolved) ||
        (status === 'resolved' && !t.resolved)
      )
        return false
      const values = [t.assignee, ...t.messages.flatMap((m) => [m.text, m.by])].join(' ').toLowerCase()
      return words.every((w) => values.includes(w))
    })
    return {
      summary: stats(d),
      total: rows.length,
      items: rows.slice(offset, offset + limit).map((t) => ({ ...t, page: pages.get(t.board)?.name })),
      ...(offset + limit < rows.length ? { nextOffset: offset + limit } : {}),
    }
  }
  function report(d) {
    const pages = new Map(Artboards.records(d).map((p) => [p.id, p.name]))
    return [
      d.name,
      ...(d.threads || []).map((t, i) =>
        [
          i +
            1 +
            '. ' +
            (t.resolved ? 'Resolved' : 'Open') +
            ' · ' +
            pages.get(t.board) +
            ' · ' +
            t.x +
            ', ' +
            t.y +
            ' px' +
            (t.assignee ? ' · ' + t.assignee : ''),
          ...t.messages.map(
            (m) => m.by + ' · ' + m.created + (m.edited ? ' · edited' : '') + '\n' + m.text,
          ),
        ].join('\n\n'),
      ),
    ].join('\n\n\n')
  }
  return { actions, validate, sync, locate, edit, stats, list, report }
})()
