// Library organization is independent of the figure. Saving a figure to a file
// never exports a workspace's folder names, favorite flags or private tags.
const ProjectShelf = (() => {
  const key = /^(?:[0-9]{13}-)?[a-zA-Z0-9-]{1,80}$/
  const ok = (v, m = 'Check the project organizer settings.') => {
    if (!v) throw Error(m)
  }
  const own = (obj, name) => Object.hasOwn(obj, name)
  const id = (v) => {
    ok(
      typeof v === 'string' && key.test(v) && !['constructor', 'prototype'].includes(v),
      'Use a valid project or folder ID.',
    )
    return v
  }
  const string = (v, n = 60) => {
    ok(
      typeof v === 'string' && v.trim() && v.trim().length <= n && !/[\x00-\x1f\x7f]/.test(v),
      'Enter a name with 1 to ' + n + ' characters.',
    )
    return v.trim().normalize('NFC')
  }
  const lower = (v) => v.trim().normalize('NFC').toLowerCase()
  const hue = (v) => {
    ok(typeof v === 'string' && /^#[a-f0-9]{6}$/i.test(v), 'Choose a six-digit folder color.')
    return v.toLowerCase()
  }
  const empty = () => ({ version: 1, revision: 0, folders: [], items: {} })
  function tags(v) {
    ok(Array.isArray(v) && v.length <= 24, 'Use up to 24 labels per project.')
    const seen = new Set(),
      result = []
    for (const t of v) {
      const n = string(t, 36)
      ok(!/[,;]/.test(n), 'Separate labels with commas.')
      if (seen.has(lower(n))) continue
      seen.add(lower(n))
      result.push(n)
    }
    return result
  }
  function folderMap(s) {
    return new Map(s.folders.map((f) => [f.id, f]))
  }
  function ancestry(map, k) {
    const path = []
    while (k) {
      ok(map.has(k), 'That folder is unavailable. Refresh the workspace.')
      ok(!path.some((f) => f.id === k), 'A folder cannot be placed inside itself.')
      ok(path.length < 12, 'Use up to 12 nested folders.')
      const node = map.get(k)
      path.unshift(node)
      k = node.parent
    }
    return path
  }
  function normalize(s) {
    ok(
      s && s.version === 1 && Number.isSafeInteger(s.revision) && s.revision >= 0,
      'Unsupported workspace file.',
    )
    ok(Array.isArray(s.folders) && s.folders.length <= 1000, 'The workspace supports 1,000 folders.')
    const result = { ...empty(), revision: s.revision }
    const names = new Set()
    for (const raw of s.folders) {
      const k = id(raw.id)
      ok(!['star', 'root'].includes(k), 'Use a unique folder ID.')
      const parent = raw.parent == null ? null : id(raw.parent)
      const name = string(raw.name)
      const token = (parent || '') + '/' + lower(name)
      ok(!names.has(token), 'A folder with that name already exists here.')
      names.add(token)
      result.folders.push({ id: k, parent, name, color: hue(raw.color ?? '#7354d9') })
    }
    const map = folderMap(result)
    ok(map.size === result.folders.length, 'Each folder needs a unique ID.')
    for (const f of map.values()) ancestry(map, f.id)
    ok(s.items && typeof s.items === 'object' && !Array.isArray(s.items))
    const entries = Object.entries(s.items)
    ok(entries.length <= 30000, 'Use up to 30,000 organized projects per workspace.')
    for (const [k, v] of entries) {
      id(k)
      const o = {}
      if (v.folder != null) {
        ok(map.has(id(v.folder)), 'Choose an existing folder.')
        o.folder = v.folder
      }
      if (v.favorite != null) {
        ok(typeof v.favorite === 'boolean', 'Set favorite to true or false.')
        if (v.favorite) o.favorite = true
      }
      if (v.tags != null) {
        const list = tags(v.tags)
        if (list.length) o.tags = list
      }
      if (Object.keys(o).length) result.items[k] = o
    }
    return result
  }
  function from(s, k) {
    return own(s.items, k) ? s.items[k] : {}
  }
  function paths(s) {
    const map = folderMap(s)
    const result = new Map()
    for (const k of map.keys()) result.set(k, ancestry(map, k))
    return result
  }
  function fieldNames(a, names) {
    const allowed = names.split(' ').concat(['action', 'revision'])
    for (const key of Object.keys(a))
      ok(allowed.includes(key), 'Unknown organizer option “' + key.slice(0, 40) + '”.')
  }
  function apply(s, a) {
    const state = normalize(s || empty())
    ok(a && typeof a === 'object' && !Array.isArray(a))
    if (a.revision != null) ok(a.revision === state.revision, 'The workspace changed. Refresh and retry.')
    const { action } = a
    if (action === 'organize') {
      fieldNames(a, 'ids folder favorite tags addTags removeTags')
      ok(Array.isArray(a.ids) && a.ids.length && a.ids.length <= 500, 'Select 1–500 figures.')
      ok(new Set(a.ids).size === a.ids.length, 'Select each project once.')
      if (own(a, 'favorite')) ok(typeof a.favorite === 'boolean', 'Set favorite to true or false.')
      if (own(a, 'folder') && a.folder !== null) id(a.folder)
      ok(
        ['tags', 'addTags', 'removeTags', 'favorite', 'folder'].some((k) => own(a, k)),
        'Choose a folder, a label or a favorite setting.',
      )
      const add = tags(a.addTags ?? []),
        remove = tags(a.removeTags ?? []).map(lower)
      if (own(a, 'tags')) tags(a.tags)
      for (const k of a.ids) {
        const v = from(state, id(k))
        if (own(a, 'folder')) v.folder = a.folder
        if (own(a, 'favorite')) v.favorite = a.favorite
        const existing = a.tags ?? v.tags ?? []
        v.tags = tags([
          ...existing.filter((k) => !remove.includes(lower(k))),
          ...add.filter((t) => !existing.some((k) => lower(t) === lower(k))),
        ])
        state.items[k] = v
      }
    } else if (action === 'create') {
      fieldNames(a, 'id name parent color')
      state.folders.push({
        id: a.id ?? crypto.randomUUID(),
        parent: a.parent ?? null,
        name: a.name,
        color: a.color,
      })
    } else {
      const f = state.folders.find((v) => v.id === a.id)
      ok(f, 'Choose an existing folder.')
      if (action === 'update') {
        fieldNames(a, 'id name parent color')
        for (const k of ['name', 'parent', 'color']) if (own(a, k)) f[k] = a[k]
      } else if (action === 'remove') {
        fieldNames(a, 'id')
        // Removing one folder cannot remove figures or their descendants.
        for (const x of state.folders) if (x.parent === f.id) x.parent = f.parent
        for (const x of Object.values(state.items)) if (x.folder === f.id) x.folder = f.parent
        state.folders = state.folders.filter((v) => v !== f)
      } else throw Error('Use create, update, remove or organize.')
    }
    state.revision++
    return normalize(state)
  }
  function annotate(s, list) {
    const tree = paths(s)
    return list.map((r) => {
      const item = from(s, r.id)
      return {
        ...r,
        ...item,
        ...(item.folder ? { folderPath: tree.get(item.folder).map((f) => f.name) } : {}),
      }
    })
  }
  function matcher(s, a = {}) {
    const tree = paths(s)
    const dir = own(a, 'folder')
    if (dir && a.folder !== null) ok(tree.has(a.folder), 'Choose an existing folder.')
    if (a.recursive != null) ok(typeof a.recursive === 'boolean')
    if (own(a, 'favorite')) ok(typeof a.favorite === 'boolean')
    const tag = a.tag == null ? '' : lower(string(a.tag, 36))
    const tokens = a.search == null || a.search === '' ? [] : lower(string(a.search, 300)).split(/\s+/)
    return (r) => {
      const v = from(s, r.id)
      const chain = tree.get(v.folder) || []
      if (
        dir &&
        (v.folder || null) !== a.folder &&
        !(a.recursive && (!a.folder || chain.some((f) => f.id === a.folder)))
      )
        return false
      if (own(a, 'favorite') && a.favorite !== !!v.favorite) return false
      if (tag && !v.tags?.some((k) => lower(k) === tag)) return false
      if (!tokens.length) return true
      const haystack = lower([r.name, r.source, ...chain.map((f) => f.name), ...(v.tags || [])].join(' '))
      return tokens.every((t) => haystack.includes(t))
    }
  }
  function overview(s) {
    const tree = paths(s)
    const counts = new Map(),
      labels = new Map()
    for (const row of Object.values(s.items)) {
      for (const f of tree.get(row.folder) || []) counts.set(f.id, (counts.get(f.id) || 0) + 1)
      for (const t of row.tags || []) {
        const key = lower(t)
        if (!labels.has(key)) labels.set(key, { name: t, count: 0 })
        labels.get(key).count++
      }
    }
    const folders = s.folders.map((f) => ({
      ...f,
      path: tree.get(f.id).map((n) => n.name),
      count: counts.get(f.id) || 0,
    }))
    return {
      revision: s.revision,
      folders,
      tags: [...labels.values()].sort((a, b) => a.name.localeCompare(b.name)),
    }
  }
  return { empty, normalize, apply, paths, ancestry, folderMap, from, annotate, matcher, overview, tags }
})()
