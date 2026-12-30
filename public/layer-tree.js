// The flat artwork order remains authoritative. Each member carries its path,
// outermost first. The legacy group ID still selects the complete assembly.
const LayerTree = (() => {
  const check = (v, m) => {
    if (!v) throw Error(m)
  }
  const key = (v) =>
    typeof v === 'string' &&
    /^[\w-]{1,80}$/.test(v) &&
    !['constructor', 'prototype', '__proto__'].includes(v)
  const path = (o) => (o.group ? (o.folders?.[0]?.id === o.group ? o.folders : [{ id: o.group }]) : [])
  const flags = ['hidden', 'locked']
  const ownKey = (k) => (k === 'hidden' ? 'ownHidden' : 'ownLocked')
  const own = (o, k) => !!o[path(o).some((t) => t[k]) ? ownKey(k) : k]
  const set = (o, k, v) => {
    if (v) o[k] = true
    else delete o[k]
  }
  function flag(o, k, v) {
    check(flags.includes(k) && typeof v === 'boolean', 'Choose whether to hide or lock the layer.')
    const inherited = path(o).some((t) => t[k])
    set(o, ownKey(k), inherited && v)
    set(o, k, inherited || v)
  }
  function node(v) {
    check(v && key(v.id), 'Use a short group ID.')
    const g = { id: v.id }
    if (v.name != null) {
      check(
        typeof v.name === 'string' && v.name.trim() && v.name.length <= 100,
        'Name each group with up to 100 characters.',
      )
      g.name = v.name.trim()
    }
    if (v.tag != null) {
      check(Number.isInteger(v.tag) && v.tag >= 0 && v.tag <= 7, 'Choose a group color from 0 to 7.')
      if (v.tag) g.tag = v.tag
    }
    for (const k of flags)
      if (v[k] != null) {
        check(typeof v[k] === 'boolean', 'Choose true or false for group visibility or locking.')
        if (v[k]) g[k] = true
      }
    return g
  }
  function put(o, next, state = Object.fromEntries(flags.map((k) => [k, own(o, k)]))) {
    check(next.length <= 24, 'Nest groups up to 24 levels.')
    if (!next.length) delete o.group
    else o.group = next[0].id
    if (next.length > 1 || (next[0] && Object.keys(next[0]).length > 1))
      o.folders = next.map((n) => ({ ...n }))
    else delete o.folders
    for (const k of flags) flag(o, k, state[k])
  }
  function load(raw, out) {
    if (raw.folders == null || !out.group) return
    check(
      Array.isArray(raw.folders) && raw.folders.length > 0 && raw.folders.length <= 24,
      'Check the group hierarchy.',
    )
    const nodes = raw.folders.map(node)
    check(nodes[0].id === out.group, 'The outer group ID must match its hierarchy.')
    check(new Set(nodes.map((v) => v.id)).size === nodes.length, 'A group cannot be nested inside itself.')
    const state = Object.fromEntries(flags.map((k) => [k, own(raw, k)]))
    put(out, nodes, state)
  }
  function index(items) {
    const groups = new Map(),
      layers = new Map(),
      roots = []
    for (const o of items.slice().reverse()) {
      let children = roots,
        parent = null
      for (const meta of path(o)) {
        const id = meta.id
        if (!groups.has(id)) {
          const entry = { id, meta, parent, items: [], children: [] }
          groups.set(id, entry)
          children.push(entry)
        }
        const g = groups.get(id)
        check(
          g.parent === parent && ['name', 'tag', 'hidden', 'locked'].every((k) => g.meta[k] === meta[k]),
          'Each group needs one parent, name and state across all of its members.',
        )
        g.items.push(o)
        parent = g
        children = g.children
      }
      const item = { id: o.id, layer: o, parent, items: [o] }
      layers.set(o.id, item)
      children.push(item)
    }
    return { groups, layers, roots }
  }
  const members = (items, id) => items.filter((o) => path(o).some((g) => g.id === id))
  function describe(items) {
    const { roots, groups } = index(items)
    const describeNode = (n) =>
      n.layer
        ? { layer: n.id }
        : { ...n.meta, count: n.items.length, children: n.children.map(describeNode) }
    return { order: 'Top first', groups: groups.size, roots: roots.map(describeNode) }
  }
  function complete(all, selected, editable = false) {
    if (!selected.length) return null
    const chosen = new Set(selected)
    for (const g of path(selected[0])) {
      const set = members(all, g.id).filter((o) => !editable || (!o.hidden && !o.locked))
      if (set.length === chosen.size && set.every((o) => chosen.has(o))) return g
    }
    return null
  }
  function remap(items, siblings = []) {
    const ids = new Map(),
      existing = new Map(siblings.map((o) => [o.id, o]))
    const copied = new Set(items.map((o) => o.id)),
      keep = new Set()
    // Duplicating a child keeps its current ancestors. A complete copied
    // branch receives fresh IDs so it can be rearranged independently.
    for (const o of siblings) if (!copied.has(o.id)) for (const g of path(o)) keep.add(g.id)
    for (const o of items) {
      const current = existing.get(o.id)
      const p = current ? path(current) : path(o)
      if (!p.length) continue
      put(
        o,
        p.map((g) => {
          if (current && keep.has(g.id)) return g
          if (!ids.has(g.id)) ids.set(g.id, crypto.randomUUID())
          return { ...g, id: ids.get(g.id) }
        }),
      )
    }
  }
  function wrap(items, meta) {
    const g = node(meta)
    for (const o of items) put(o, [g, ...path(o)])
  }
  function ancestors(entry) {
    const chain = []
    while (entry) {
      if (entry.meta) chain.unshift(entry.meta)
      entry = entry.parent
    }
    return chain
  }
  function selectionPaths(tree, items) {
    const chosen = new Set(items),
      whole = new Set()
    for (const [id, g] of tree.groups) if (g.items.every((o) => chosen.has(o))) whole.add(id)
    const tail = (o) => {
      const nodes = path(o),
        start = nodes.findIndex((meta) => whole.has(meta.id))
      return start === -1 ? [] : nodes.slice(start)
    }
    return { whole, tail }
  }
  function make(d, items, a = {}) {
    check(items.length >= 2, 'Select two or more layers.')
    check(!items.some((o) => o.locked), 'Unlock the selected layers first.')
    const tree = index(d.things),
      meta = node({ id: a.id ?? crypto.randomUUID(), name: a.name, tag: a.tag })
    check(!tree.groups.has(meta.id), 'Choose a new group ID.')
    const { whole, tail } = selectionPaths(tree, items)
    const prefix = []
    for (const g of path(items[0])) {
      if (whole.has(g.id) || !items.every((o) => path(o)[prefix.length]?.id === g.id)) break
      prefix.push(g)
    }
    for (const o of items) put(o, [...prefix, meta, ...tail(o)])
    return items
  }
  function dissolve(d, items, a = {}) {
    const ids = new Set(a.id != null ? [a.id] : items.map((o) => o.group).filter(Boolean))
    const affected = d.things.filter((o) => path(o).some((g) => ids.has(g.id)))
    if (a.id != null) check(affected.length, 'Choose an existing group.')
    check(!affected.some((o) => o.locked), 'Unlock the group first.')
    for (const o of affected) put(o, a.all ? [] : path(o).filter((g) => !ids.has(g.id)))
    return affected
  }
  function move(d, source, a = {}) {
    const tree = index(d.things)
    const items = a.id != null ? tree.groups.get(a.id)?.items : source
    check(items?.length, 'Choose a group or the layers to move.')
    check(!items.some((o) => o.locked), 'Unlock the selected layers first.')
    const where = a.where ?? 'inside'
    check(
      ['inside', 'above', 'below'].includes(where),
      'Move inside a group, or above or below a reference.',
    )
    const target =
      a.target == null ? null : a.targetGroup ? tree.groups.get(a.target) : tree.layers.get(a.target)
    if (a.target != null) check(target, 'Select an existing destination layer or group.')
    check(
      where === 'inside' ? !target || target.meta : target,
      'Choose a destination group or an adjacent layer.',
    )
    const chosen = new Set(items),
      { whole, tail } = selectionPaths(tree, items)
    check(
      !target || (!target.layer && !whole.has(target.id)) || (target.layer && !chosen.has(target.layer)),
      'A layer or group cannot contain itself.',
    )
    const prefix = ancestors(where === 'inside' ? target : target.parent)
    const planned = items.map((o) => {
      const old = path(o)
      const part = a.id != null ? old.slice(old.findIndex((g) => g.id === a.id)) : a.leaves ? [] : tail(o)
      return [o, [...prefix, ...part]]
    })
    for (const [o, nodes] of planned) {
      check(
        !nodes.some((v, i) => nodes.slice(i + 1).some((n) => n.id === v.id)),
        'Do not nest a group in itself.',
      )
      put(o, nodes)
    }
    const moved = d.things.filter((o) => chosen.has(o)),
      rest = d.things.filter((o) => !chosen.has(o))
    let at = rest.length
    if (target) {
      const refs = new Set(target.items)
      const positions = rest.flatMap((o, i) => (refs.has(o) ? [i] : []))
      check(positions.length, 'Choose a destination outside the selection.')
      at = where === 'below' ? positions[0] : positions.at(-1) + 1
    }
    rest.splice(at, 0, ...moved)
    d.things = rest
    index(d.things)
    return moved
  }
  function edit(d, selected, a) {
    const action = a.action
    if (action === 'move') return move(d, selected, a)
    if (action === 'release') {
      check(
        selected.length && !selected.some((o) => o.locked),
        'Select unlocked objects to remove from their groups.',
      )
      for (const o of selected) put(o, [])
      return selected
    }
    const group = index(d.things).groups.get(a.id)
    check(group, 'Choose a group on the active artboard.')
    const ids = new Set(group.items),
      items = d.things.filter((o) => ids.has(o))
    if (action === 'select') return items
    if (action === 'dissolve') return dissolve(d, items, a)
    check(action === 'update', 'Choose select, update, move, release or dissolve.')
    const meta = { ...group.meta }
    for (const k of ['name', 'tag', 'hidden', 'locked'])
      if (Object.hasOwn(a, k)) {
        if (k === 'name' && a[k] === '') delete meta[k]
        else meta[k] = a[k]
      }
    const next = node(meta)
    for (const o of items)
      put(
        o,
        path(o).map((g) => (g.id === a.id ? next : g)),
      )
    return items
  }
  const guide = () => ({
    actions: ['select', 'update', 'move', 'release', 'dissolve'],
    notes: [
      'Use inspect_figure with layerTree:true for the ordered tree. Branch nodes have group IDs, leaves have layer IDs. Group names do not overwrite individual layer names.',
      'group preserves child groups. It adds a parent within the closest shared container. ungroup removes one outer level or the specified id. Set all:true to release every level.',
      'With layers select, update, dissolve or move, id identifies the source group. Update sets name, tag (0–7), locked and hidden independently of member state. release takes a layer selection out of its groups.',
      'Use layers move with no id for the selected items. Complete groups stay together, unless leaves:true. where is inside (default), above or below. For a group destination supply targetGroup:true and its target ID. Omit target to move to the top of the artboard.',
      'To export an isolated group, supply its group ID as group to export_figure. To edit only that group, start an edit_figure batch with layers select.',
    ],
    recipes: [
      { op: 'group', ids: ['a', 'b'], options: { id: 'plot', name: 'Results' } },
      { op: 'group', ids: ['a', 'b', 'c'], options: { id: 'panel', name: 'Panel A' } },
      { op: 'layers', options: { action: 'update', id: 'plot', tag: 3, locked: true } },
      { op: 'layers', ids: ['d'], options: { action: 'move', target: 'panel', targetGroup: true } },
      { op: 'layers', options: { action: 'move', id: 'plot', where: 'above', target: 'd' } },
    ],
  })
  return {
    path,
    put,
    own,
    flag,
    load,
    index,
    members,
    describe,
    complete,
    remap,
    wrap,
    make,
    dissolve,
    move,
    edit,
    guide,
  }
})()
