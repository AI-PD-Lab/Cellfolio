// An asset is a small, single-board Cellfolio project. It has no reference to the
// source project, so importing a kit cannot update an existing project or asset.
const ArtworkKit = (() => {
  const format = 'cellfolio.artwork.v1'
  const uuid = () => crypto.randomUUID()
  const check = (v, m) => {
    if (!v) throw Error(m)
  }
  const clean = (s, max = 80) => {
    check(
      typeof s === 'string' && s.trim() && s.trim().length <= max && !/[\u0000-\u001f]/.test(s.trim()),
      'Use a name of 1–' + max + ' characters.',
    )
    return s.trim()
  }
  function metadata(v) {
    const name = clean(v.name)
    const folder = v.folder?.trim() ? clean(v.folder, 64) : ''
    let tags = v.tags ?? []
    if (typeof tags === 'string')
      tags = tags
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    check(Array.isArray(tags) && tags.length <= 12, 'Use up to 12 tags separated by commas.')
    tags = [...new Set(tags.map((t) => clean(t, 36)))]
    for (const k of ['favorite', 'includeData'])
      check(v[k] == null || typeof v[k] === 'boolean', 'Choose whether to use that setting.')
    return { name, folder, tags, favorite: v.favorite ?? false, includeData: v.includeData ?? false }
  }
  function detach(o) {
    delete o.field
    delete o.fieldError
    delete o.imageLab
    if (o.chart) for (const key of ['link', 'composition', 'imageResult', 'results']) delete o.chart[key]
    if (o.table) delete o.table.link
    if (o.trace?.drawing) o.trace = ProteinArt.fixed(o.trace)
    o.inset?.frozen?.forEach(detach)
  }
  // An incomplete linked story should only carry the text from these frames.
  function separateStories(doc, things) {
    const selected = new Set(things.map((o) => o.id))
    const groups = TypeLayout.groups(doc)
    for (const o of things) {
      if (!o.flow || groups.get(o.flow.id)?.every((t) => selected.has(t.id))) continue
      const { from, to } = o.flow
      const u = TypeLayout.info(o)
      delete o.flow
      const part = o.text.slice(from, to)
      o.text = part.trim() ? part : '∅'
      if (!part.trim()) {
        o.hidden = true
        delete o.runs
        delete o.typeset.marks
      } else TypeLayout.assign(o, { flags: u.flags.slice(from, to), styles: u.styles.slice(from, to) })
    }
  }
  function references(o) {
    return [o.field, o.chart?.link, o.table?.link, ...(o.chart?.composition?.series || [])].filter(
      (r) => r?.sheet,
    )
  }
  function linkedSheets(doc, things) {
    const index = new Map((doc.sheets || []).map((t) => [t.id, t]))
    const used = new Set()
    function add(id) {
      if (used.has(id)) return
      used.add(id)
      const t = index.get(id)
      check(t, 'A linked worksheet is missing. Restore the sheet or save without source data.')
      if (t.source) add(t.source.sheet)
    }
    for (const o of things) for (const r of references(o)) add(r.sheet)
    return structuredClone((doc.sheets || []).filter((t) => used.has(t.id)))
  }
  function duplicate(things, sheets) {
    const copies = Artboards.copy(things, things)
    const ids = new Map(things.map((o, i) => [o.id, copies[i].id]))
    for (const t of sheets)
      if (t.imageResult) {
        const next = ids.get(t.imageResult.image)
        if (next) t.imageResult.image = next
        else delete t.imageResult
      }
    return copies
  }
  function capture(engine, source, ids, options = {}) {
    const { name, includeData } = metadata({ ...options, name: options.name ?? source.name })
    const doc = Artboards.choose(engine.validate(source), options.board)
    if (ids === undefined) ids = doc.things.map((o) => o.id)
    check(Array.isArray(ids) && ids.length, 'Select artwork to save.')
    const selected = new Set(ids)
    const items = doc.things.filter((o) => selected.has(o.id))
    check(items.length === ids.length, 'Choose distinct layers on one artboard.')
    const raw = structuredClone(LayerClips.selection(doc.things, items))
    separateStories(doc, raw)
    Insets.preserve(raw, doc.things)
    if (!includeData) raw.forEach(detach)
    else for (const o of raw) o.inset?.frozen?.forEach(detach)
    const sheets = includeData ? linkedSheets(doc, raw) : []
    const things = duplicate(raw, sheets)
    const used = new Set(things.flatMap((o) => Object.values(o.inks || {})))
    const swatches = doc.swatches?.filter((s) => used.has(s.id))
    const unused = new Set(TypeStyles.unused({ things, typeStyles: doc.typeStyles }))
    const typeStyles = doc.typeStyles?.filter((s) => !unused.has(s.id))
    const G = createGeometry(),
      b = G.box(things)
    const size = (v) => Math.max(200, Math.min(5000, Math.ceil(v + 24)))
    const w = size(b.w),
      h = size(b.h)
    G.transform(things, structuredClone(things), b, 1, 0, [w / 2, h / 2])
    G.connect(things)
    return engine.validate({
      name,
      w,
      h,
      things,
      sheets,
      swatches,
      typeStyles,
      importCredit: doc.importCredit,
    })
  }
  function rekey(items, prior, limit) {
    const names = new Set((prior || []).map((v) => v.name.toLowerCase()))
    const map = new Map()
    for (const t of items || []) {
      const base = t.name.slice(0, limit)
      let name = base
      for (let i = 2; names.has(name.toLowerCase()); i++) {
        const suffix = ' ' + i
        name = base.slice(0, limit - suffix.length) + suffix
      }
      names.add(name.toLowerCase())
      t.name = name
      const priorId = t.id
      t.id = uuid()
      map.set(priorId, t.id)
    }
    return map
  }
  function transplant(doc, src, items) {
    // All resources stay local. Matching names in a different project need
    // not mean matching definitions, units, formulas, or color values.
    const styles = rekey(src.typeStyles, doc.typeStyles, 80)
    const sheets = rekey(src.sheets, doc.sheets, 100)
    const inks = rekey(src.swatches, doc.swatches, 100)
    const symbols = new Map(),
      designs = new Map()
    for (const t of src.typeStyles || [])
      for (const k of ['base', 'next']) if (t[k]) t[k] = styles.get(t[k])
    for (const t of src.sheets || []) if (t.source) t.source.sheet = sheets.get(t.source.sheet)
    for (const o of items) {
      if (o.figStage) {
        const id = o.figStage.id
        if (!designs.has(id)) designs.set(id, uuid())
        o.figStage.id = designs.get(id)
      }
      if (o.symbol) {
        const id = o.symbol.id
        if (!symbols.has(id)) symbols.set(id, uuid())
        o.symbol.id = symbols.get(id)
      }
      if (o.inks) for (const k of Object.keys(o.inks)) o.inks[k] = inks.get(o.inks[k])
      for (const m of o.typeset?.marks || [])
        for (const k of TypeStyles.kinds) {
          const t = m.style[k]
          if (t?.id) t.id = styles.get(t.id)
        }
      for (const r of references(o)) {
        check(sheets.has(r.sheet), 'Missing a source worksheet in this asset.')
        r.sheet = sheets.get(r.sheet)
      }
    }
    for (const key of ['sheets', 'swatches', 'typeStyles'])
      if (src[key]?.length) doc[key] = [...(doc[key] || []), ...src[key]]
    if (src.importCredit && !doc.importCredit?.includes(src.importCredit)) {
      const credits = [doc.importCredit, src.importCredit].filter(Boolean).join('\n')
      check(credits.length <= 32000, 'Adding this artwork would exceed the project credit limit.')
      doc.importCredit = credits
    }
  }
  function place(engine, doc, a) {
    const { x = doc.w / 2, y = doc.h / 2, angle = 0, group = true, symbol = false, fit = false } = a
    check(
      [x, y, angle].every(Number.isFinite) && [group, fit, symbol].every((v) => typeof v === 'boolean'),
      'Check artwork placement.',
    )
    const src = structuredClone(engine.validate(a.artwork))
    check(!src.artboards && src.things.length, 'Place a saved selection or a single artwork page.')
    const G = createGeometry(),
      items = duplicate(src.things, src.sheets || [])
    const b = G.box(items)
    check(a.width == null || a.scale == null, 'Set either width or scale.')
    let scale = a.width != null ? a.width / b.w : (a.scale ?? 1)
    check(Number.isFinite(scale) && scale > 0 && scale <= 1000, 'Choose a positive artwork size.')
    if (fit) {
      const t = (angle * Math.PI) / 180,
        c = Math.abs(Math.cos(t)),
        s = Math.abs(Math.sin(t))
      scale = Math.min(scale, (0.9 * doc.w) / (b.w * c + b.h * s), (0.9 * doc.h) / (b.w * s + b.h * c))
    }
    transplant(doc, src, items)
    G.transform(items, structuredClone(items), b, scale, angle, [x, y])
    if (group && items.length > 1) LayerTree.wrap(items, { id: uuid(), name: src.name })
    doc.things.push(...items)
    if (symbol) FigureLinks.symbol(doc, { action: 'create', name: src.name, group: false }, items, G)
    G.connect(doc.things)
    return items
  }
  function guide() {
    return {
      format,
      save: 'Use save_asset with a saved figure ID and layer ids on one artboard. Omit ids for the entire artboard. Mask sources are included. External references become independent. Note that hidden layers, cropped image pixels, visible graph and table values, imported credits and text can still be present.',
      source:
        'By default no worksheets, layered image originals or editable 3D drawings are included. includeData adds editable sources and all rows in linked and upstream worksheets. It never includes other artboards or project review threads.',
      use: 'Use list_assets, inspect_asset and place_asset. Each insertion is independent and can be ungrouped. Put the center at x,y or omit both to center on page. Scale or set artworkWidth. Fit only shrinks. Angle is clockwise degrees. Use symbol to start a new project symbol, then op symbol to make linked instances.',
      exchange:
        'Export a kit with export_assets. Pass the kit to import_assets. New IDs are assigned. manage_asset can edit name, folder, tags or favorite, duplicate, move to trash or restore.',
      edit: 'Within edit_figure use op asset and options.artwork with a single saved artwork document from inspect_asset with includeProject true. Set width there for the width of the artwork.',
    }
  }
  return { format, metadata, capture, place, references, guide }
})()
