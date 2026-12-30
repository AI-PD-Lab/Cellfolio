// Separate from project history and scoped by the same storage provider and user.
// The client and the MCP tools share this service, including exchange validation.
export function createAssetService(engine, store, limit) {
  const AK = engine.author?.ArtworkKit
  if (!AK || !store) return null
  const check = (v, m) => {
    if (!v) throw Error(m)
  }
  const size = (v) => new TextEncoder().encode(JSON.stringify(v)).length
  function limited(v) {
    check(
      size(v) <= limit,
      'Artwork exceeds the workspace size limit. Choose fewer items or exclude source data.',
    )
    return v
  }
  function info({ doc, ...entry }) {
    return { ...entry, name: doc.name, count: doc.things.length, sheetCount: doc.sheets?.length || 0 }
  }
  function prepare(v) {
    check(v?.doc && !v.doc.artboards, 'Choose a saved artwork document.')
    const meta = AK.metadata(v)
    // Rebuild every entry, even on import. Do not retain extraneous project
    // resources, identifiers, private workspace settings or review metadata.
    const doc = AK.capture(engine, v.doc, undefined, meta)
    const created = new Date().toISOString()
    return limited({
      ...meta,
      created,
      updated: created,
      id: String(9999999999999 - Date.now()).padStart(13, '0') + '-' + crypto.randomUUID(),
      sheetCount: doc.sheets?.length || 0,
      doc,
    })
  }
  async function write(entry, update = false) {
    const summary = info(entry)
    limited(entry)
    if (update) await store.update(entry, summary)
    else await store.write(entry, summary)
    return summary
  }
  async function get(id, includeTrash = false) {
    check(typeof id === 'string' && /^[0-9]{13}-[a-f0-9-]{36}$/.test(id), 'Invalid artwork ID.')
    const r = await store.read(id)
    check(r && (includeTrash || !r.trashedAt), 'Could not find that artwork in this workspace.')
    return r
  }
  async function list(a) {
    const query = (a.query || '').toLowerCase().split(/\s+/).filter(Boolean)
    let cursor = a.cursor,
      page,
      items = []
    check(!cursor || typeof cursor === 'string', 'Invalid library cursor.')
    do {
      page = await store.list(cursor)
      items = page.figures.filter(
        (r) =>
          !!r.trashedAt === !!a.trash &&
          (!a.favorite || r.favorite) &&
          (a.folder == null || r.folder === a.folder) &&
          query.every((q) => [r.name, r.folder, ...(r.tags || [])].join(' ').toLowerCase().includes(q)),
      )
      check(!page.cursor || page.cursor !== cursor, 'Invalid library cursor.')
      cursor = page.cursor
    } while (!items.length && cursor)
    return { assets: items, cursor: cursor || null }
  }
  async function manage(a) {
    const r = await get(a.assetId, true)
    const { action } = a
    check(['update', 'duplicate', 'trash', 'restore'].includes(action), 'Choose an artwork action.')
    if (action === 'restore') delete r.trashedAt
    else {
      check(!r.trashedAt, 'Restore this artwork before editing it.')
      if (action === 'trash') r.trashedAt = new Date().toISOString()
      else {
        const { name, folder, tags, favorite } = a
        Object.assign(
          r,
          AK.metadata({
            name: name ?? (action === 'duplicate' ? r.doc.name.slice(0, 75) + ' copy' : r.doc.name),
            tags: tags ?? r.tags,
            folder: folder ?? r.folder,
            favorite: favorite ?? r.favorite,
            includeData: r.includeData,
          }),
        )
        r.doc.name = r.name
        if (action === 'duplicate') return write(prepare(r))
      }
    }
    r.updated = new Date().toISOString()
    return write(r, true)
  }
  async function run(a) {
    limited(a)
    switch (a.op) {
      case 'list':
        return list(a)
      case 'get':
        return get(a.assetId)
      case 'manage':
        return manage(a)
      case 'save':
        return write(prepare(a))
      case 'import': {
        const pack = a.kit
        check(
          pack?.format === AK.format &&
            Array.isArray(pack.entries) &&
            pack.entries.length &&
            pack.entries.length <= 100,
          'Choose a Cellfolio artwork kit with 1–100 items.',
        )
        const next = limited(pack.entries.map(prepare))
        const assets = []
        for (const entry of next) assets.push(await write(entry))
        return { assets }
      }
      case 'export': {
        check(
          Array.isArray(a.assetIds) &&
            a.assetIds.length &&
            a.assetIds.length <= 100 &&
            new Set(a.assetIds).size === a.assetIds.length,
          'Choose 1–100 distinct items to export.',
        )
        const entries = []
        let bytes = 0
        for (const id of a.assetIds) {
          const r = await get(id)
          const entry = { ...AK.metadata({ ...r, name: r.doc.name }), doc: r.doc }
          bytes += size(entry)
          check(bytes <= limit, 'Choose fewer items per artwork file.')
          entries.push(entry)
        }
        return limited({ format: AK.format, entries })
      }
      default:
        throw Error('Choose a library operation.')
    }
  }
  return { run, list, manage, get, info }
}
