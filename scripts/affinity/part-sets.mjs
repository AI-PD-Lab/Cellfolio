// Represent contiguous saved part sets as ordinary folders. Never duplicate
// paths or reorder siblings to make a set fit the tree.
export function partFolders(item, o, note) {
  if (!o.vector?.paths || !o.partSets?.length) return
  const children = item.children
  if (!children || children.length !== o.vector.paths.length || children.some((c) => c.type !== 'path')) {
    note('Some part sets could not become folders. The original selections remain in the project.')
    return
  }
  const sets = o.partSets.map(({ name, slots }) => ({
    name,
    start: slots[0],
    end: slots.at(-1) + 1,
    length: slots.length,
    groups: [],
  }))
  sets.sort((a, b) => a.start - b.start || b.end - a.end)
  const root = { groups: [], start: 0, end: children.length },
    stack = [root]
  for (const set of sets) {
    while (stack.length > 1 && stack.at(-1).end <= set.start) stack.pop()
    if (set.end - set.start !== set.length || set.end > stack.at(-1).end || stack.length > 24) {
      note('Only contiguous, nested part selections become folders. Other sets remain in the project.')
      continue
    }
    stack.at(-1).groups.push(set)
    stack.push(set)
  }
  function contents({ start, end, groups }) {
    const layers = []
    for (const group of groups) {
      layers.push(...children.slice(start, group.start))
      layers.push({ type: 'group', name: group.name, children: contents(group) })
      start = group.end
    }
    layers.push(...children.slice(start, end))
    return layers
  }
  item.children = contents(root)
}
