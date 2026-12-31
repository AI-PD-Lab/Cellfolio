// The root holds the active canvas, exactly as in single-figure projects.
// Its slot in artboards contains only a name and ID. Other slots carry their
// own canvas. Worksheets and linked resources belong to the whole project.
const Artboards = (() => {
  const fields = [
    'w',
    'h',
    'things',
    'guides',
    'drafting',
    'paper',
    'bleed',
    'slices',
    'printWidth',
    'panelLayout',
    'storyboard',
    'section',
  ]
  const pageKeys = ['id', 'name', ...fields]
  const defaults = { id: 'board-1', name: 'Artboard 1' }
  const id = () => crypto.randomUUID()
  const ok = (b, msg) => {
    if (!b) throw Error(msg)
  }
  const name = (v) => {
    ok(
      typeof v === 'string' && v.trim().length && v.length <= 100,
      'Name each artboard or export area with up to 100 characters.',
    )
    return v.trim()
  }
  const key = (v) => {
    ok(
      typeof v === 'string' &&
        /^[\w-]{1,80}$/.test(v) &&
        !['constructor', 'prototype', '__proto__'].includes(v),
      'Use a short artboard or slice ID.',
    )
    return v
  }
  const number = (x, min = 0, max = 5000) => {
    ok(Number.isFinite(x) && x >= min && x <= max, 'Choose a value between ' + min + ' and ' + max + '.')
    return x
  }
  const getPage = (o) => Object.fromEntries(fields.filter((k) => o[k] != null).map((k) => [k, o[k]]))
  const active = (d) => d.board || defaults.id
  function records(d) {
    if (!d.artboards?.length) return [{ ...defaults, ...getPage(d) }]
    return d.artboards.map((slot) =>
      slot.id === d.board ? { id: slot.id, name: slot.name, ...getPage(d) } : slot,
    )
  }
  function items(d) {
    if (!d.artboards?.length) return d.things
    return records(d).flatMap((p) => p.things)
  }
  function replaceItems(d, list) {
    if (!d.artboards?.length) return { ...d, things: list }
    let start = 0
    const pages = records(d).map((p) => ({ ...p, things: list.slice(start, (start += p.things.length)) }))
    ok(list.length === start, 'The set of layers changed while updating the project.')
    return combine(d, pages, d.board)
  }
  function combine(d, entries, current) {
    const selected = entries.find((p) => p.id === current)
    ok(selected, 'Select an existing artboard.')
    const next = { ...d }
    for (const k of fields) delete next[k]
    Object.assign(next, getPage(selected))
    next.board = current
    next.artboards = entries.map((p) => (p.id === current ? { id: p.id, name: p.name } : p))
    return next
  }
  function properties(source) {
    const styles = {}
    if (source.paper != null) {
      ok(
        typeof source.paper === 'string' && /^#[a-fA-F0-9]{6}$/.test(source.paper),
        'Use a six-digit background color.',
      )
      styles.paper = source.paper
    }
    if (source.bleed != null) styles.bleed = number(source.bleed, 0, 500)
    if (source.drafting != null) styles.drafting = Drafting.settings(source.drafting)
    if (source.printWidth != null) styles.printWidth = number(source.printWidth, 1, 2500)
    if (source.section != null) styles.section = Publication.section(source.section)
    if (source.storyboard != null) styles.storyboard = Storyboard.validate(source.storyboard,source.things)
    if (source.panelLayout != null) styles.panelLayout = FigurePanels.validate(source.panelLayout)
    if (source.slices != null) {
      ok(
        Array.isArray(source.slices) && source.slices.length <= 128,
        'Use up to 128 export slices on one artboard.',
      )
      const ids = new Set()
      styles.slices = source.slices.map((s) => {
        const k = key(s.id)
        ok(!ids.has(k), 'Use a unique ID for each export area.')
        ids.add(k)
        const x = number(s.x, 0, source.w),
          y = number(s.y, 0, source.h)
        return {
          id: k,
          name: name(s.name),
          x,
          y,
          w: number(s.w, 1, source.w - x + 1e-6),
          h: number(s.h, 1, source.h - y + 1e-6),
        }
      })
    }
    return styles
  }
  function validate(raw, doc, page) {
    Object.assign(doc, properties(raw))
    if (raw.artboards != null) {
      const entries = raw.artboards
      ok(
        Array.isArray(entries) && entries.length >= 1 && entries.length <= 64,
        'A project can contain 1–64 artboards.',
      )
      const ids = new Set()
      const board = key(raw.board)
      let count = doc.things.length
      const pages = entries.map((p) => {
        ok(
          p && typeof p === 'object' && Object.keys(p).every((k) => pageKeys.includes(k)),
          'Check the artboard settings.',
        )
        const id = key(p.id)
        ok(!ids.has(id), 'Duplicate artboard ID.')
        ids.add(id)
        const title = name(p.name)
        if (id === board) {
          ok(!p.things, 'The active artboard uses the main page.')
          return { id, name: title }
        }
        count += p.things?.length || 0
        ok(count <= 12000, 'Use up to 12,000 objects per project.')
        const checked = page({ name: title, ...getPage(p) })
        return { id, name: title, ...getPage(checked), ...properties(p) }
      })
      ok(ids.has(board), 'Select a valid artboard.')
      doc.board = board
      doc.artboards = pages
    } else ok(!raw.board, 'The list of artboards is missing.')
    for (const p of records(doc)) {
      if (p.things.some((o) => o.folders)) LayerTree.index(p.things)
      if (p.things.some((o) => o.pins)) Constraints.batches(p)
      if (p.things.some((o) => o.textPin)) TextPins.capacity(p)
      if (p.things.some((o) => o.wrapRule)) TextWrap.capacity(p)
    }
    if (typeof Routes !== 'undefined') {
      const geo = createGeometry()
      for (const page of records(doc)) if (page.things.some((o) => o.route)) geo.connect(page.things)
    }
    const all = items(doc)
    if (typeof FigureMovie !== 'undefined') FigureMovie.capacity(all)
    const ids = new Set(all.map((o) => o.id))
    ok(ids.size === all.length, 'Each layer needs a unique ID across all artboards.')
    if (typeof TypeStyles !== 'undefined') TypeStyles.load(raw, doc)
    if (raw.masters) MasterPages.load(raw, doc)
    if (typeof FigureLinks !== 'undefined') FigureLinks.validate(raw, doc, all)
    if (typeof TypeLayout !== 'undefined') TypeLayout.refresh(doc)
    if (typeof Review !== 'undefined') Review.validate(raw, doc)
    const sources = new Set(all.filter((o) => o.imageLab).map((o) => o.id))
    for (const entry of [...(doc.sheets || []), ...all.map((o) => o.chart).filter(Boolean)])
      if (entry.imageResult && !sources.has(entry.imageResult.image)) delete entry.imageResult
    return doc
  }
  function page(d, board) {
    const slot = records(d).find((p) => p.id === (board || active(d)))
    ok(slot, 'Unknown artboard.')
    return {
      ...getPage(slot),
      name: d.artboards ? slot.name : d.name,
      ...(d.importCredit ? { importCredit: d.importCredit } : {}),
      ...(d.sheets ? { sheets: d.sheets } : {}),
      ...(d.swatches ? { swatches: d.swatches } : {}),
      ...(d.typeStyles ? { typeStyles: d.typeStyles } : {}),
    }
  }
  function choose(d, board) {
    if (!board || active(d) === board) return d
    return combine(d, records(d), board)
  }
  function list(d) {
    return records(d).map((p) => ({
      id: p.id,
      name: p.name,
      width: p.w,
      height: p.h,
      count: p.things.length,
      active: p.id === active(d),
      paper: p.paper,
      bleed: p.bleed,
      printWidth: p.printWidth,
      ...(p.storyboard ? { steps: p.storyboard.length } : {}),
      slices: p.slices,
    }))
  }
  function unique(pages, v) {
    const names = new Set(pages.map((p) => p.name.toLowerCase()))
    let label = name(v)
    for (let i = 2; names.has(label.toLowerCase()); i++) label = v.slice(0, 93) + ' ' + i
    return label
  }
  function copy(objects, siblings) {
    const out = structuredClone(objects)
    const ids = new Map(out.map((o) => [o.id, id()]))
    LayerTree.remap(out, siblings)
    for (const o of out) {
      o.id = ids.get(o.id)
      if (o.route) {
        if (o.route.branch) BranchArrows.remap(o, ids)
        for (const k of ['from', 'to'])
          if (o[k]) {
            if (ids.has(o[k])) o[k] = ids.get(o[k])
            else delete o[k]
          }
      } else if (o.from) {
        if (ids.has(o.from) && ids.has(o.to)) {
          o.from = ids.get(o.from)
          o.to = ids.get(o.to)
        } else {
          delete o.from
          delete o.to
        }
      }
      const image = o.chart?.imageResult
      if (image && ids.has(image.image)) image.image = ids.get(image.image)
    }
    if (out.some((o) => o.pins)) Constraints.remap(out, ids)
    if (out.some((o) => o.inset)) Insets.remap(out, ids)
    if (out.some((o) => o.clips)) LayerClips.remap(out, ids)
    if (out.some((o) => o.textPin)) TextPins.remap(out, ids)
    if (out.some((o) => o.wrapRule)) TextWrap.remap(out, ids, !!siblings)
    if (out.some((o) => o.sequence)) Sequences.remap(out, ids)
    if (out.some((o) => o.hyperlink || o.field?.pattern)) Publication.remap(out, ids)
    return typeof FigureLinks === 'undefined' ? out : FigureLinks.remap(out)
  }
  function edit(d, settings, selection = [], geometry = createGeometry()) {
    const { action, board = active(d) } = settings
    let current = active(d),
      pages = records(d)
    const pos = pages.findIndex((p) => p.id === board)
    ok(pos >= 0, 'Unknown artboard.')
    let target = { ...pages[pos] },
      selected = [],
      index = pos
    const first = pages.find((p) => p.id === current)
    const original = target
    if (['new', 'duplicate'].includes(action)) {
      const uid = key(settings.id ?? id())
      ok(
        pages.length < 64 && !pages.some((p) => p.id === uid),
        'Choose a unique artboard ID and keep up to 64 boards.',
      )
      const duplicate = action === 'duplicate'
      target = {
        ...getPage(target),
        id: uid,
        name: unique(
          pages,
          settings.name ??
            (duplicate ? target.name.slice(0, 92) + ' copy' : 'Artboard ' + (pages.length + 1)),
        ),
        things: duplicate ? copy(target.things) : [],
      }
      delete target.section
      if (duplicate) Publication.remap(target.things, new Map(), new Map([[original.id, uid]]))
      if (duplicate && target.slices) target.slices = target.slices.map((s) => ({ ...s, id: id() }))
      if (duplicate && target.storyboard) target.storyboard=Storyboard.remap(original, target)
      if (duplicate && target.panelLayout) target.panelLayout = FigurePanels.duplicate(original, target)
      if (!duplicate) {
        delete target.panelLayout
        delete target.storyboard
        delete target.slices
        if (!settings.keepGuides) delete target.guides
      }
      index = pos + 1
      pages.splice(index, 0, target)
      current = uid
    } else if (action === 'delete') {
      ok(pages.length > 1, 'Keep at least one artboard.')
      pages.splice(pos, 1)
      if (board === current) current = pages[Math.min(pos, pages.length - 1)].id
      return { doc: combine(d, pages, current), selection: [] }
    } else if (action === 'switch') {
      return { doc: choose(d, board), selection: [] }
    } else if (action === 'moveSelection' || action === 'copySelection') {
      ok(target.id !== current, 'Choose another artboard.')
      const chosen = new Set(selection)
      const objects = first.things.filter((o) => chosen.has(o.id))
      ok(objects.length && objects.length === chosen.size, 'Select layers on the active artboard first.')
      const move = action === 'moveSelection'
      const beforeTarget = Constraints.capture(target)
      const beforeFirst = move ? Constraints.capture(first) : null
      const previousLayers = first.things
      if (move) {
        ok(!objects.some((o) => o.locked), 'Unlock the selected layers first.')
        first.things = first.things.filter((o) => !chosen.has(o.id))
        if(first.storyboard) first.storyboard=Storyboard.validate(first.storyboard,first.things)
        Insets.preserve(first.things, previousLayers)
        LayerClips.releaseMissing(first.things)
        Constraints.sync(beforeFirst, first)
        geometry.connect(first.things)
      }
      const sources = move ? objects : objects.map((o) => ({ ...o }))
      Insets.preserve(sources, previousLayers)
      LayerClips.releaseMissing(sources)
      const pasted = move ? sources : copy(sources)
      if (move && typeof FigureLinks !== 'undefined') {
        const remain = new Set(first.things.map((o) => o.symbol?.instance).filter(Boolean))
        FigureLinks.remap(pasted.filter((o) => remain.has(o.symbol?.instance)))
      }
      if (settings.center) {
        const box = geometry.box(pasted),
          dx = (target.w - box.w) / 2 - box.x,
          dy = (target.h - box.h) / 2 - box.y
        for (const o of pasted) {
          o.x += dx
          o.y += dy
        }
      }
      target.things = target.things.concat(pasted)
      Constraints.sync(beforeTarget, target)
      geometry.connect(target.things)
      selected = pasted.map((o) => o.id)
      current = target.id
    } else ok(['setup', 'rename', 'reorder'].includes(action), 'Choose an artboard action.')
    if (action === 'rename' || (action === 'setup' && settings.name != null))
      target.name = name(settings.name)
    if (['new', 'duplicate', 'setup'].includes(action)) {
      const old = { x: 0, y: 0, w: target.w, h: target.h }
      const before = Constraints.capture(target)
      if (settings.width != null) target.w = number(settings.width, 200, 5000)
      if (settings.height != null) target.h = number(settings.height, 200, 5000)
      for (const k of ['paper', 'printWidth', 'bleed'])
        if (Object.hasOwn(settings, k)) {
          if (settings[k] == null) delete target[k]
          else target[k] = settings[k]
        }
      if (old.w !== target.w || old.h !== target.h) {
        const scale = settings.scale ? Math.min(target.w / old.w, target.h / old.h) : 1
        const dx = settings.scale || settings.center ? (target.w - old.w * scale) / 2 : 0
        const dy = settings.scale || settings.center ? (target.h - old.h * scale) / 2 : 0
        if (settings.scale || settings.center) {
          const inherited = d.masters ? MasterPages.locate(d, board) : new Map()
          ok(
            !target.things.some((o) => o.locked && !inherited.has(o.id)),
            'Unlock the layers before scaling artwork.',
          )
          const things = structuredClone(target.things)
          geometry.transform(things, target.things, old, scale, 0, [target.w / 2, target.h / 2])
          target.things = things
        }
        if (before) {
          if (!settings.scale && !settings.center) target.things = structuredClone(target.things)
          Constraints.page(before, target, settings)
          geometry.connect(target.things)
        }
        if (target.slices) {
          target.slices = target.slices.map((s) => {
            const x = Math.min(target.w - 1, Math.max(0, s.x * scale + dx)),
              y = Math.min(target.h - 1, Math.max(0, s.y * scale + dy))
            return {
              ...s,
              x,
              y,
              w: Math.max(1, Math.min(target.w - x, s.w * scale)),
              h: Math.max(1, Math.min(target.h - y, s.h * scale)),
            }
          })
        }
      }
    }
    pages[index] = target
    if (settings.index != null || action === 'reorder') {
      const at = number(settings.index, 0, pages.length - 1)
      ok(Number.isInteger(at), 'Use a whole artboard index.')
      pages.splice(index, 1)
      pages.splice(at, 0, target)
    }
    const result = combine(d, pages, current)
    if (action === 'duplicate' && d.masters) MasterPages.duplicated(result, original, target)
    return { doc: result, selection: selected }
  }
  function slice(d, a, objects = [], geometry = createGeometry()) {
    const slices = (d.slices || []).slice()
    if (a.action === 'clear') {
      delete d.slices
      return
    }
    const item = a.id ? slices.findIndex((s) => s.id === a.id) : -1
    if (a.action === 'delete') {
      ok(item >= 0, 'Unknown export slice.')
      slices.splice(item, 1)
    } else {
      ok(['add', 'set'].includes(a.action), 'Choose a slice action.')
      if (a.action === 'set') ok(item >= 0, 'Select an existing export slice.')
      else ok(item === -1, 'Choose a new slice ID.')
      const existing = slices[item] || {}
      const selection = a.selection
      if (selection) ok(objects.length, 'Select the objects in this export area.')
      const b = selection
        ? geometry.box(objects)
        : {
            x: a.x ?? existing.x ?? 0,
            y: a.y ?? existing.y ?? 0,
            w: a.w ?? existing.w ?? d.w,
            h: a.h ?? existing.h ?? d.h,
          }
      const pad = number(a.padding ?? 0, 0, 1000),
        x = Math.max(0, b.x - pad),
        y = Math.max(0, b.y - pad)
      const r = {
        id: a.id ?? id(),
        name: a.name ?? existing.name ?? 'Slice ' + (slices.length + 1),
        x,
        y,
        w: Math.min(d.w, b.x + b.w + pad) - x,
        h: Math.min(d.h, b.y + b.h + pad) - y,
      }
      if (item === -1) slices.push(r)
      else slices[item] = r
    }
    d.slices = properties({ ...d, slices }).slices
  }
  function cropped(d, slice, bleed = false) {
    const cut = slice ? (d.slices || []).find((s) => s.id === slice) : null
    if (slice) ok(cut, 'Unknown export slice.')
    const pad = !slice && bleed ? d.bleed || 0 : 0
    if (!slice && !pad) return d
    const x = cut?.x ?? -pad,
      y = cut?.y ?? -pad,
      w = cut?.w ?? d.w + 2 * pad,
      h = cut?.h ?? d.h + 2 * pad
    const geometry = createGeometry()
    const things = Insets.bind(d.things)
      .filter((o) => {
        const b = geometry.bounds(o),
          pad = Math.max(12, (o.unit || 0) * 2, (o.weight || 0) * 6)
        return (
          o.kind === 'strand' ||
          o.inset ||
          o.bend ||
          o.controls ||
          (b.x + b.w + pad >= x && b.y + b.h + pad >= y && b.x - pad <= x + w && b.y - pad <= y + h)
        )
      })
      .map((o) => ({ ...o, x: o.x - x, y: o.y - y }))
    return {
      ...d,
      w,
      h,
      things,
      name: cut?.name || d.name,
      ...(d.printWidth ? { printWidth: (d.printWidth * w) / d.w } : {}),
    }
  }
  return {
    items,
    replaceItems,
    active,
    records,
    combine,
    page,
    choose,
    list,
    validate,
    copy,
    edit,
    slice,
    cropped,
  }
})()
