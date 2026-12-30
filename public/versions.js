// Compare stable board, layer and sheet IDs. Never copy pixel payloads,
// worksheet cell values or hidden labels into a history report.
const Versions = (() => {
  function equal(a, b) {
    if (a === b) return true
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b))
      return false
    if (Array.isArray(a)) return a.length === b.length && a.every((v, i) => equal(v, b[i]))
    const keys = Object.keys(a)
    return (
      keys.length === Object.keys(b).length && keys.every((k) => Object.hasOwn(b, k) && equal(a[k], b[k]))
    )
  }
  const flags = new Set([
    'rx',
    'ry',
    'bold',
    'italic',
    'underline',
    'locked',
    'hidden',
    'dashed',
    'flip',
    'flipY',
    'noFill',
    'mlPanel',
  ])
  function delta(a, b, skip = []) {
    return Array.from(new Set([...Object.keys(a), ...Object.keys(b)])).filter(
      (k) => !skip.includes(k) && !equal(a[k], b[k]) && !(flags.has(k) && !a[k] && !b[k]),
    )
  }
  function compare(before, after, { offset = 0, limit = 60, board } = {}) {
    if (!Number.isInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > 200)
      throw Error('Use a nonnegative offset and a limit of 1–200.')
    const events = [],
      counts = { added: 0, changed: 0, removed: 0, reordered: 0 }
    function add(item) {
      events.push(item)
      counts[item.change]++
    }
    const group = (a, b, kind, scope, each) => {
      const prev = new Map(a.map((v) => [v.id, v])),
        next = new Map(b.map((v) => [v.id, v]))
      const oldOrder = a.filter((v) => next.has(v.id)).map((v) => v.id)
      const newOrder = b.filter((v) => prev.has(v.id)).map((v) => v.id)
      if (!equal(oldOrder, newOrder)) add({ kind, change: 'reordered', ...scope })
      for (const id of new Set([...oldOrder, ...a.map((v) => v.id), ...b.map((v) => v.id)])) {
        const old = prev.get(id),
          value = next.get(id),
          item = value || old
        const title =
          kind === 'layer'
            ? old?.hidden || value?.hidden
              ? 'Hidden layer'
              : item.layerName || item.text || item.key || item.kind
            : item.name
        const record = {
          kind,
          id,
          title: String(title || kind).slice(0, 100),
          ...(kind === 'layer' ? { type: item.kind } : {}),
          ...scope,
        }
        if (!old || !value) add({ ...record, change: old ? 'removed' : 'added' })
        else {
          const fields = delta(old, value, kind === 'artboard' ? ['things'] : [])
          if (fields.length) add({ ...record, change: 'changed', fields })
        }
        each?.(old, value)
      }
    }
    const left = Artboards.records(before),
      right = Artboards.records(after)
    if (board && ![...left, ...right].some((p) => p.id === board))
      throw Error('Choose an artboard in either version.')
    if (!board) {
      const skip = [
        'board',
        'artboards',
        'sheets',
        'threads',
        ...Object.keys(left.find((p) => p.id === Artboards.active(before)) || {}),
        ...Object.keys(right.find((p) => p.id === Artboards.active(after)) || {}),
      ]
      const fields = delta(
        before,
        after,
        skip.filter((k) => k !== 'name'),
      )
      if (fields.length) add({ kind: 'figure', title: after.name, change: 'changed', fields })
      group(before.sheets || [], after.sheets || [], 'worksheet', {})
      group(before.threads || [], after.threads || [], 'comment', {})
    }
    const include = (page) => !board || page.id === board
    group(left.filter(include), right.filter(include), 'artboard', {}, (a, b) => {
      const page = b || a
      group(a?.things || [], b?.things || [], 'layer', { board: page.id, page: page.name })
    })
    return {
      total: events.length,
      counts,
      changes: events.slice(offset, offset + limit),
      ...(offset + limit < events.length ? { nextOffset: offset + limit } : {}),
    }
  }
  function related(metadata, focus) {
    const map = new Map(metadata.map((v) => [v.id, v]))
    if (!map.has(focus)) return []
    const connected = new Set([focus]),
      q = [focus],
      children = new Map()
    for (const v of map.values()) {
      if (!v.parent) continue
      if (!children.has(v.parent)) children.set(v.parent, [])
      children.get(v.parent).push(v.id)
    }
    for (let i = 0; i < q.length; i++) {
      const v = q[i]
      for (const id of [map.get(v)?.parent, ...(children.get(v) || [])]) {
        if (!id || !map.has(id) || connected.has(id)) continue
        connected.add(id)
        q.push(id)
      }
    }
    return [...connected]
      .map((id) => map.get(id))
      .sort((a, b) => Date.parse(b.created) - Date.parse(a.created))
  }
  function title(diff) {
    const first = diff.changes[0]
    if (!first) return 'No changes'
    const { added, removed, changed, reordered } = diff.counts
    if (diff.total > 1) {
      return [
        [added, 'added'],
        [removed, 'removed'],
        [changed, 'changed'],
        [reordered, 'reordered'],
      ]
        .filter((v) => v[0])
        .map((v) => v.join(' '))
        .join(' · ')
    }
    const fields = first.fields || []
    let action = { added: 'Added', removed: 'Removed', reordered: 'Reordered', changed: 'Edited' }[
      first.change
    ]
    if (first.change === 'changed') {
      if (fields.every((k) => ['x', 'y'].includes(k))) action = 'Moved'
      else if (fields.includes('w') || fields.includes('h')) action = 'Resized'
      else if (fields.includes('text')) action = 'Retitled'
      else if (fields.includes('rot')) action = 'Rotated'
      else if (fields.includes('hidden')) action = 'Changed visibility of'
      else if (fields.includes('color') || fields.includes('stroke')) action = 'Recolored'
      else if (fields.includes('name')) action = 'Renamed'
    }
    return action + ' ' + (first.title || first.kind + 's')
  }
  return { compare, title, related, equal }
})()
