// One index per account. The same operations work with the local project
// directory and with private hosted storage. No figure contents here.
export function shelfService(editor, store, keyPattern) {
  const S = editor?.ProjectShelf
  if (!S || !store?.readShelf || !store?.writeShelf) return null
  const check = (v, m) => {
    if (!v) throw Error(m)
  }
  async function load() {
    const { data, token } = await store.readShelf()
    return { state: S.normalize(data ?? S.empty()), token }
  }
  async function view() {
    return (await load()).state
  }
  async function apply(input) {
    const { state, token } = await load()
    const next = S.apply(state, input)
    if (input.action === 'organize') {
      for (const k of input.ids) {
        check(keyPattern.test(k), 'Select saved project IDs from list_figures.')
        check(await store.hasFigure(k), 'One of the selected figures is unavailable. Refresh and retry.')
      }
    }
    check(
      new TextEncoder().encode(JSON.stringify(next)).length <= 4 * 1024 * 1024,
      'Workspace labels exceed 4 MiB. Remove some labels before continuing.',
    )
    check(await store.writeShelf(next, token), 'The workspace changed. Refresh and retry.')
    return next
  }
  async function organize(input) {
    const s = await apply({ ...input, action: 'organize' })
    return {
      revision: s.revision,
      figures: S.annotate(
        s,
        input.ids.map((id) => ({ id })),
      ),
    }
  }
  async function manage(input) {
    if (input.action === 'organize') throw Error('Use organize_figures for project selections.')
    const s = await apply(input)
    return { ...S.overview(s), ...(input.action === 'create' ? { created: s.folders.at(-1) } : {}) }
  }
  const overview = async () => S.overview(await view())
  return { apply, view, manage, organize, overview }
}
