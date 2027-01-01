// Stored selections use original drawing slots. A part can be in several sets.
// Sets do not flatten, reorder or otherwise modify the underlying SVG.
const PartSets = (() => {
  const ok = (v, message) => {
    if (!v) throw Error(message)
  }
  function title(value) {
    ok(
      typeof value === 'string' &&
        value.trim() &&
        value.trim().length <= 70 &&
        !/[\u0000-\u001f]/.test(value),
      'Enter a set name up to 70 characters.',
    )
    return value.trim()
  }
  const key = (name) => title(name).toLowerCase()
  function slots(values, count = 100000) {
    ok(Array.isArray(values) && values.length > 0 && values.length <= 12000, 'Choose 1–12,000 parts.')
    ok(
      values.every((i) => Number.isInteger(i) && i >= 0 && i < count),
      'Choose existing part numbers from inspect_artwork.',
    )
    ok(new Set(values).size === values.length, 'Use each part once in a set.')
    return values.slice().sort((a, b) => a - b)
  }
  function validate(sets, count) {
    ok(Array.isArray(sets) && sets.length <= 128, 'Save up to 128 sets per icon.')
    const used = new Set()
    let n = 0
    return sets.map((row) => {
      const name = title(row?.name)
      const k = key(name)
      ok(!used.has(k), 'That set name is already in use.')
      used.add(k)
      const ss = slots(row.slots, count)
      ok((n += ss.length) <= 24000, 'Keep the total size of saved sets within 24,000 parts.')
      return { name, slots: ss }
    })
  }
  function remap(sets, before, after) {
    if (!sets?.length) return []
    const to = new Map(after.map((p) => [p.key, p.slot]))
    const lookup = new Map(before.map((p) => [p.slot, to.get(p.key)]))
    return sets
      .map((s) => ({
        name: s.name,
        slots: s.slots
          .map((i) => lookup.get(i))
          .filter(Number.isInteger)
          .sort((a, b) => a - b),
      }))
      .filter((s) => s.slots.length)
  }
  function restrict(sets, count) {
    return (sets || [])
      .map((s) => ({ name: s.name, slots: s.slots.filter((i) => i < count) }))
      .filter((s) => s.slots.length)
  }
  // Match partMarkup's drawing order. Ignore every definition subtree, even
  // if it repeats a tag name used by one of the visible shapes.
  function scan(svg, key) {
    const stack = [],
      groups = []
    let count = 0,
      skip = 0
    for (const result of svg.matchAll(
      /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<(\/?)([\w:.-]+)\b(?:[^>"']|"[^"]*"|'[^']*')*>/g,
    )) {
      const [tag, end, name] = result
      if (!name) continue
      if (/^(defs|mask|pattern|clipPath|marker|symbol|metadata|style|filter)$/i.test(name)) {
        if (end) skip--
        else if (!tag.endsWith('/>')) skip++
        continue
      }
      if (skip) continue
      if (name === 'g') {
        if (end) {
          const g = stack.pop()
          if (g?.name && count > g.first) groups.push({ ...g, last: count - 1 })
        } else if (!tag.endsWith('/>')) {
          const label = tag.match(/\s(?:data-name|inkscape:label)\s*=\s*(["'])(.*?)\1/i)?.[2]
          stack.push({ name: label, first: count })
        }
      } else if (!end && /^(circle|ellipse|path|rect|line|polygon|polyline|text|image|use)$/.test(name))
        count++
    }
    const meta = IconTones.structure(key, count)
    for (const g of meta?.groups || []) groups.push({ name: g.label, slots: g.members })
    return { count, groups }
  }
  function inventory(o, source) {
    ok(
      (o.key || o.trace || o.vector) && !o.ribbon && !o.duplex,
      'Choose an editable library icon or vector drawing.',
    )
    if (o.vector?.paths) return { count: o.vector.paths.length, groups: [] }
    if (o.vector) return IconTrace.inventory(o.vector)
    if (o.trace && !o.trace.illustration) return { count: o.trace.segments.length, groups: [] }
    const svg = o.trace
      ? ProteinArt.markup(o.trace)
      : o.illustration
        ? BioDesign.source(o.key, o.illustration)
        : source?.(o.key)
    ok(svg, 'Load this icon before editing its parts.')
    return scan(svg, o.key)
  }
  function choose(info, sets, a) {
    const supplied = [a.slots, a.group, a.name].filter((v) => v != null)
    ok(supplied.length === 1, 'Choose a saved name, an original group, or an array of slots.')
    if (a.slots) return slots(a.slots, info.count)
    if (a.group != null) {
      const matches = info.groups.filter((g) => g.name.toLowerCase() === key(a.group))
      ok(matches.length === 1, 'Select one unambiguous original group or provide its slots.')
      const g = matches[0]
      return slots(
        g.slots || Array.from({ length: g.last - g.first + 1 }, (_, i) => g.first + i),
        info.count,
      )
    }
    const s = sets.find((v) => key(v.name) === key(a.name))
    ok(s, 'Choose an existing saved part set.')
    return slots(s.slots, info.count)
  }
  function modify(sets, { action = 'save', name, newName, slots: indices }, count) {
    const result = validate(sets || [], count)
    const index = result.findIndex((v) => key(v.name) === key(name))
    if (action === 'save') {
      ok(index < 0, 'That set already exists. Choose a new name or replace its selection.')
      result.push({ name, slots: indices })
    } else {
      ok(index >= 0, 'Choose an existing part set.')
      if (action === 'replace') result[index].slots = indices
      else if (action === 'remove') result.splice(index, 1)
      else if (action === 'rename') result[index].name = newName
      else throw Error('Choose save, replace, rename or remove.')
    }
    return validate(result, count)
  }
  function assign(o, sets) {
    if (sets?.length) o.partSets = structuredClone(sets)
    else delete o.partSets
    return o
  }
  function extract(o, indices, count, keep, id, name) {
    ok(o.kind !== 'strand', 'Only whole icon layers can be separated.')
    ok(!o.locked && count >= 2 && count <= 12000, 'Choose an unlocked icon with 2–12,000 parts.')
    const active = new Set(slots(indices, count).filter((i) => !o.parts?.[i]?.hidden))
    ok(active.size > 0, 'Choose visible parts to separate.')
    ok(
      keep || ![...active].some((i) => o.parts?.[i]?.locked),
      'Unlock all parts to separate them from this icon.',
    )
    const copy = structuredClone(o)
    for (const k of [
      'group',
      'folders',
      'symbol',
      'field',
      'fieldError',
      'sequence',
      'pins',
      'ownLocked',
      'ownHidden',
    ])
      delete copy[k]
    copy.id = id
    copy.layerName = name
    copy.parts ??= {}
    const rest = keep ? null : structuredClone(o.parts || {})
    let remain = 0
    for (let i = 0; i < count; i++) {
      if (!active.has(i)) {
        if (!copy.parts[i]?.hidden) remain++
        copy.parts[i] = { ...copy.parts[i], hidden: true }
      } else if (!keep) rest[i] = { ...rest[i], hidden: true }
    }
    ok(keep || remain > 0, 'Keep at least one visible part on the original layer.')
    if (!Object.keys(copy.parts).length) delete copy.parts
    return { copy, rest }
  }
  function edit(o, a, source, changeParts, id) {
    ok(!o.locked, 'Unlock this layer first.')
    const info = inventory(o, source)
    const sets = restrict(o.partSets, info.count)
    const action = a.action || 'save'
    if (['save', 'replace', 'rename', 'remove'].includes(action)) {
      const selection = ['save', 'replace'].includes(action)
        ? choose(info, sets, { slots: a.slots, group: a.group })
        : null
      assign(o, modify(sets, { ...a, slots: selection }, info.count))
      return
    }
    const members = choose(info, sets, a)
    if (action === 'edit') {
      ok(
        a.values &&
          typeof a.values === 'object' &&
          !Array.isArray(a.values) &&
          Object.keys(a.values).length,
        'List the part values to edit.',
      )
      ok(
        members.length === 1 || (!a.values.d && !a.values.name),
        'Edit path data or rename one part at a time.',
      )
      changeParts(o, { edits: Object.fromEntries(members.map((i) => [i, a.values])) })
      return
    }
    ok(action === 'copy' || action === 'separate', 'Choose a part set action.')
    const keep = action === 'copy'
    const { copy, rest } = extract(
      o,
      members,
      info.count,
      keep,
      id,
      title(a.newName || a.name || a.group || 'Icon detail'),
    )
    if (rest) o.parts = rest
    const { dx = keep ? 20 : 0, dy = keep ? 20 : 0 } = a
    ok(Number.isFinite(dx) && Number.isFinite(dy), 'Supply pixel offsets.')
    copy.x += dx
    copy.y += dy
    return copy
  }
  const guide = () => ({
    actions: ['save', 'replace', 'rename', 'remove', 'edit', 'separate', 'copy', 'combine', 'expand'],
    selector:
      'Use name for a saved set, group for an original named group, or slots for zero-based drawing indices from inspect_artwork. Sets may overlap.',
    guide:
      'Combine turns adjacent curves or simple shapes into a single editable vector layer. Expand releases its parts or the paths of a converted image to native curves. Use slots, a named set or a group to expand only specific paths. Set keep true to add a copy. Save or replace stores slots or a group under name. Rename uses newName. Remove forgets a set without changing its parts. Edit applies values as for parts. Separate moves visible parts to a new layer. Copy leaves the original intact. Both retain the original coordinate frame. Optional dx and dy are page pixels.',
    example: { action: 'save', name: 'Nuclear shading', slots: [4, 5, 6] },
  })
  return { validate, restrict, modify, assign, remap, inventory, scan, extract, edit, guide, choose }
})()
