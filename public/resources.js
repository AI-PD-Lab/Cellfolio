// Placed resources are embedded. This inventory never opens filenames or URLs.
// Source numbers group equal underlying artwork only within the current draft.
const FigureResources = (() => {
  const check = (v, m) => {
    if (!v) throw Error(m)
  }
  const kinds = {
    image: 'Bitmap',
    lab: 'Image Lab',
    icon: 'Library icon',
    brush: 'Brush',
    drawing: 'Vector artwork',
    trace: 'Protein',
    chemical: 'Chemical drawing',
    empty: 'Empty frame',
  }
  const conditions = {
    all: 'All placements',
    review: 'Needs review',
    low: 'Low resolution',
    stretch: 'Distorted',
    repeat: 'Repeated',
    protected: 'Linked or locked',
    hidden: 'Hidden',
    custom: 'User-supplied',
  }
  const sorts = {
    page: 'Artboard order',
    name: 'Name',
    size: 'Largest first',
    ppi: 'Lowest resolution',
    uses: 'Most used',
  }
  const settings = { name: 180, author: 140, license: 120, source: 480, description: 500 }
  const G = createGeometry(),
    F = PictureFrames
  const object = (x) => x && typeof x === 'object' && !Array.isArray(x)
  const leaf = (v) => v.split(/[\\/]/).at(-1)
  function metadata(v) {
    check(
      object(v) && Object.keys(v).every((k) => Object.hasOwn(settings, k)),
      'Use a name, author, license, source or description.',
    )
    const result = {}
    for (let [k, s] of Object.entries(v)) {
      check(
        typeof s === 'string' && s.length <= settings[k] && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(s),
        'Shorten the resource ' + k + ' to ' + settings[k] + ' characters.',
      )
      s = s.trim().replace(/\s+/g, ' ')
      if (s) result[k] = k === 'name' ? leaf(s) : s
    }
    return result
  }
  function attribution(o) {
    const v = o.resource
    return v && (v.author || v.license || v.source)
      ? [
          v.name || o.layerName || o.iconName || o.key || 'Placed artwork',
          v.author && 'by ' + v.author,
          v.license,
          v.source,
        ]
          .filter(Boolean)
          .join(' · ')
      : ''
  }
  function kind(o) {
    if (o.kind === 'icon') return 'icon'
    if (o.kind === 'strand') return 'brush'
    if (o.kind === 'image')
      return o.chemical
        ? 'chemical'
        : o.trace
          ? 'trace'
          : o.vector
            ? 'drawing'
            : o.imageLab
              ? 'lab'
              : 'image'
    if (o.picture && F.empty(o)) return 'empty'
  }
  const countBytes = (v) => {
    if (!v) return 0
    const first = v.startsWith('data:') ? v.indexOf(',') + 1 : 0
    return Math.max(
      0,
      Math.floor(((v.length - first) * 3) / 4) - (v.endsWith('==') ? 2 : v.endsWith('=') ? 1 : 0),
    )
  }
  const formatBytes = (n) =>
    n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : n >= 1024 ? Math.round(n / 1024) + ' KB' : n + ' B'
  function bytes(o) {
    return (
      (o.motif?.things || []).reduce((n, t) => n + countBytes(t.src), 0) +
      countBytes(o.src) +
      (o.imageLab?.sources || []).reduce((n, s) => n + countBytes(s.bytes), 0)
    )
  }
  function displayName(o, lib) {
    const src = o.imageLab?.sources?.[0]
    return (
      o.resource?.name ||
      o.iconName ||
      o.motif?.name ||
      src?.name ||
      src?.sample ||
      lib?.label ||
      lib?.name ||
      o.layerName ||
      kinds[kind(o)] ||
      o.kind
    )
  }
  function sources(o) {
    return (o.imageLab?.sources || []).map((s) => ({
      name: s.name || s.sample || 'Image',
      type: s.sample ? 'sample' : s.canvas ? 'canvas' : 'embedded',
      bytes: countBytes(s.bytes),
      ...(Number.isInteger(s.series) ? { series: s.series } : {}),
      ...(Number.isInteger(s.level) ? { level: s.level } : {}),
    }))
  }
  function measurements(d, raw = false) {
    const map = new Map()
    const add = (o, type, label) => {
      const id = o.imageResult?.image
      if (!id) return
      if (!map.has(id)) map.set(id, [])
      map.get(id).push(raw ? o : { type, name: label })
    }
    for (const s of d.sheets || []) add(s, 'worksheet', s.name)
    for (const o of Artboards.items(d))
      if (o.chart) add(o.chart, 'chart', o.chart.title || o.layerName || 'Chart')
    return map
  }
  function indexer() {
    const ids = new Map()
    const index = (v) => {
      if (!ids.has(v)) ids.set(v, ids.size + 1)
      return ids.get(v)
    }
    // Compare the entire embedded value, including original data and processing
    // instructions. A common filename alone never groups two measurements.
    return (o, type) => {
      if (type === 'empty') return 'empty-' + o.id
      if (o.motif) return type + '-motif-' + index(JSON.stringify(o.motif.things))
      if (o.key) return type + '-' + o.key
      if (o.chemical || o.trace || o.vector)
        return type + '-' + index(JSON.stringify(o.chemical || o.trace || o.vector))
      if (!o.imageLab) return 'bitmap-' + index(o.src)
      const raw = o.imageLab.sources.map((s) =>
        s.bytes ? [index(s.bytes), s.level, s.series, s.part, s.develop] : s,
      )
      return 'lab-' + index(o.src) + '-' + index(JSON.stringify([raw, o.imageLab.recipe]))
    }
  }
  function permission(o, links) {
    if (o.locked) return 'Unlock this layer to make changes.'
    if (o.symbol) return 'Detach this linked symbol before replacing its artwork.'
    if (o.field) return 'Detach the data field before replacing its artwork.'
    if (o.sequence) return 'Release the sequence before changing this copy.'
    if (o.master) return 'Edit the master before changing this layer.'
    if (!F.supported(o)) return 'Use the dedicated editor to change this artwork.'
    if (links.length) return 'Linked measurements would keep their old readings.'
    return ''
  }
  function scan(d, library, options = {}) {
    const ppi = options.minPpi ?? 300
    check(
      Number.isFinite(ppi) && ppi >= 1 && ppi <= 9600,
      'Enter a minimum resolution between 1 and 9,600 ppi.',
    )
    const index = indexer(),
      groups = new Map(),
      placed = [],
      references = measurements(d)
    const result = {
      total: 0,
      unique: 0,
      hidden: 0,
      review: 0,
      empty: 0,
      low: 0,
      stretch: 0,
      measurements: 0,
      embeddedBytes: 0,
      counts: {},
    }
    for (const [i, p] of Artboards.records(d).entries()) {
      const page = d.artboards ? p.name : d.name
      const { widthMM, pxPerInch } = Preflight.paper(p, Preflight.defaults)
      for (const o of LayerClips.bind(p.things)) {
        const type = kind(o)
        if (!type) continue
        const lib = o.key && library?.get(o.key),
          links = references.get(o.id) || []
        const key = index(o, type)
        if (!groups.has(key)) groups.set(key, { number: groups.size + 1, rows: [] })
        const g = groups.get(key)
        const image = type === 'lab' || type === 'image'
        const measure = image ? Preflight.imagePlacement(o, pxPerInch) : null
        const row = measure?.row,
          hidden = !Publication.visible(o)
        const warning = permission(o, links)
        const issues = []
        const low = !!row && row.ppi < ppi
        const stretch = !!measure && Math.abs(1 - measure.factor) > 0.020001
        const original = sources(o),
          size = bytes(o)
        if (type === 'empty') issues.push('Empty frame')
        if (image && !row) issues.push('Unknown resolution')
        if (low) issues.push('Below ' + ppi + ' ppi')
        if (stretch) issues.push('Check proportions')
        if (o.fieldError) issues.push('Missing data')
        if (o.linkIssue) issues.push('Missing link')
        const data = {
          id: o.id,
          board: p.id,
          page,
          ordinal: i + 1,
          name: displayName(o, lib),
          layer: o.layerName || '',
          type,
          label: kinds[type],
          placement: type === 'empty' ? 'placeholder' : lib ? 'library' : 'embedded',
          source: g.number,
          bytes: size,
          hidden,
          locked: !!o.locked,
          canReplace: !warning,
          warning,
          measured: links.length > 0,
          dependencies: links,
          widthMM: +((o.w * widthMM) / p.w).toFixed(2),
          heightMM: +((o.h * widthMM) / p.w).toFixed(2),
          issues,
          ...(row
            ? {
                ppi: row.ppi,
                horizontal: row.horizontal,
                vertical: row.vertical,
                pixels: row.pixels,
                stretch,
                low,
              }
            : {}),
          ...(lib
            ? {
                key: o.key,
                library: { name: lib.label || lib.name, author: lib.author, license: lib.license },
              }
            : {}),
          ...(o.resource ? { metadata: o.resource } : {}),
          ...(o.pdbCode ? { pdbCode: o.pdbCode } : {}),
          ...(o.picture ? { frame: o.picture.fit } : {}),
          ...(o.crop ? { cropped: true } : {}),
          ...(o.imageLab ? { original, steps: o.imageLab.recipe?.steps?.length || 0 } : {}),
          ...(o.metric ? { calibrated: true } : {}),
        }
        if (hidden) result.hidden++
        if (issues.length) result.review++
        if (links.length) result.measurements++
        if (low) result.low++
        if (stretch) result.stretch++
        if (type === 'empty') result.empty++
        result.embeddedBytes += size
        result.counts[type] = (result.counts[type] || 0) + 1
        g.rows.push(data)
        placed.push(data)
      }
    }
    result.total = placed.length
    for (const g of groups.values()) {
      if (g.rows[0].type !== 'empty') result.unique++
      for (const row of g.rows) row.uses = g.rows.length
    }
    return { summary: result, rows: placed }
  }
  function filter(rows, a = {}) {
    const condition = a.condition ?? 'all',
      sort = a.sort ?? 'page'
    check(
      typeof condition === 'string' && Object.hasOwn(conditions, condition),
      'Choose a valid resource filter.',
    )
    check(typeof sort === 'string' && Object.hasOwn(sorts, sort), 'Choose a valid resource order.')
    check(
      !a.type || (typeof a.type === 'string' && Object.hasOwn(kinds, a.type)),
      'Choose a valid asset type.',
    )
    check(
      a.query == null || (typeof a.query === 'string' && a.query.length <= 300),
      'Use a shorter filter.',
    )
    const terms = (a.query || '').trim().toLowerCase().split(/\s+/).filter(Boolean)
    const matches = {
      all: () => true,
      review: (r) => r.issues.length,
      low: (r) => r.low,
      stretch: (r) => r.stretch,
      repeat: (r) => r.uses > 1,
      protected: (r) =>
        r.locked ||
        r.measured ||
        (r.warning && ['image', 'lab', 'icon', 'trace', 'drawing'].includes(r.type)),
      hidden: (r) => r.hidden,
      custom: (r) => r.placement === 'embedded',
    }[condition]
    const list = rows.filter((r) => {
      if (
        (a.board && r.board !== a.board) ||
        (a.type && r.type !== a.type) ||
        (a.source != null && a.source !== r.source) ||
        !matches(r)
      )
        return false
      if (!terms.length) return true
      const text = [
        r.name,
        r.layer,
        r.id,
        r.type,
        r.page,
        r.label,
        r.key,
        r.pdbCode,
        ...Object.values(r.metadata || {}),
        ...Object.values(r.library || {}),
        ...(r.original || []).map((v) => v.name),
      ]
        .join(' ')
        .toLowerCase()
      return terms.every((k) => text.includes(k))
    })
    if (sort !== 'page')
      list.sort(
        {
          name: (a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }),
          size: (a, b) => b.bytes - a.bytes,
          ppi: (a, b) => (a.ppi ?? Infinity) - (b.ppi ?? Infinity),
          uses: (a, b) => b.uses - a.uses,
        }[sort],
      )
    return list
  }
  function inspect(d, library, a = {}) {
    const { summary, rows } = scan(d, library, a)
    check(!a.board || Artboards.records(d).some((p) => p.id === a.board), 'Choose an existing artboard.')
    const hits = filter(rows, a),
      offset = a.offset ?? 0,
      limit = a.limit ?? 120
    check(
      Number.isInteger(offset) && offset >= 0 && Number.isInteger(limit) && limit >= 1 && limit <= 500,
      'Use a nonnegative offset and 1–500 placements.',
    )
    return {
      summary,
      matches: hits.length,
      offset,
      placements: hits.slice(offset, offset + limit),
      ...(offset + limit < hits.length ? { nextOffset: offset + limit } : {}),
    }
  }
  function cleanSource(engine, source) {
    check(
      object(source) && F.supported(source) && !F.empty(source),
      'Choose a bitmap, editable illustration or library icon.',
    )
    const clean = engine.validate({
      name: 'Replacement',
      w: 1000,
      h: 1000,
      things: [{ ...structuredClone(source), x: 0, y: 0, w: source.w || 200, h: source.h || 200 }],
    }).things[0]
    check(['image', 'icon'].includes(clean.kind) && !clean.chemical, 'Choose a picture or icon.')
    return clean
  }
  function change(doc, targets, options, library) {
    const { action } = options
    check(
      ['describe', 'replace', 'fit', 'resolution'].includes(action),
      'Choose describe, replace, fit or resolution.',
    )
    check(targets.length && targets.length <= 12000, 'Choose at least one resource.')
    check(
      new Set(targets.map((o) => o.id)).size === targets.length && targets.every((o) => kind(o)),
      'Choose distinct resource layers.',
    )
    check(!targets.some((o) => o.locked), 'Unlock the selected resource layers first.')
    if (action === 'describe') {
      const entries = options.values || {}
      metadata(entries)
      for (const o of targets) {
        const value = metadata({ ...o.resource, ...entries })
        if (Object.keys(value).length) o.resource = value
        else delete o.resource
      }
      return
    }
    const source = options.asset
    if (action === 'replace') {
      check(
        source && ['icon', 'image'].includes(source.kind) && F.supported(source) && !F.empty(source),
        'Select a photo or illustration.',
      )
      check(!targets.some((o) => o.id === source.id), 'Choose a source outside the replacement set.')
    }
    if (options.fit != null)
      check(F.fits.includes(options.fit) || options.fit === 'keep', 'Choose an image fitting mode.')
    const measured = measurements(doc, true)
    const scales = new Map()
    const affected = new Set(targets)
    for (const p of Artboards.records(doc)) {
      const px = Preflight.paper(p, Preflight.defaults).pxPerInch
      for (const o of p.things)
        if (affected.has(o)) {
          const message = permission(o, [])
          check(!message, message)
          if (action === 'replace') {
            check(
              !measured.has(o.id) || options.detach === true,
              'Measurements depend on this image. Detach their results explicitly to replace it.',
            )
            if (source.kind === 'icon') check(library.has(source.key), 'Use a library icon.')
          }
          if (action === 'resolution') {
            check(
              Number.isFinite(options.ppi) && options.ppi >= 1 && options.ppi <= 9600,
              'Choose 1–9,600 pixels per inch.',
            )
            check(
              !o.textPin && !o.plane && !o.pins,
              'Release pins and projection before resizing to print resolution.',
            )
            const measure = Preflight.imagePlacement(o, px)
            check(measure, 'Choose a bitmap with a known resolution.')
            const factor = measure.ppi / options.ppi
            check(
              Math.min(o.w, o.h) * factor >= 0.5 && Math.max(o.w, o.h) * factor <= 50000,
              'Choose a resolution within the size limits.',
            )
            scales.set(o, factor)
          }
        }
    }
    check(
      action !== 'resolution' || scales.size === targets.length,
      'Choose placed bitmaps to set a resolution.',
    )
    let bytesAdded = 0
    for (const o of targets) {
      if (action === 'resolution') {
        G.transform([o], [structuredClone(o)], G.bounds(o), scales.get(o), 0, [
          o.x + o.w / 2,
          o.y + o.h / 2,
        ])
        continue
      }
      if (action === 'replace') {
        const crop = o.crop
        bytesAdded += bytes(source) - bytes(o)
        check(bytesAdded < 112 * 1024 * 1024, 'Choose a smaller replacement or fewer copies.')
        F.changeSource(doc, o, source, options.detach === true, measured.get(o.id) || [])
        if (options.keepCrop !== false && crop && !o.chemical) o.crop = crop
      }
      if (action === 'fit' || (options.fit && options.fit !== 'keep')) {
        const values = { ...options.values }
        if (options.fit && options.fit !== 'keep') values.fit = options.fit
        F.apply(doc, o, { action: 'set', values }, library)
      }
    }
  }
  const actions = ['describe', 'replace', 'fit', 'resolution']
  function edit(engine, d, a, layerIds, library) {
    const all = Artboards.items(d),
      lookup = new Map(all.map((o) => [o.id, o]))
    const selected = a.placements ?? layerIds
    check(
      Array.isArray(selected) &&
        selected.length &&
        selected.length <= 12000 &&
        new Set(selected).size === selected.length,
      'Choose distinct placements.',
    )
    const items = selected.map((id) => lookup.get(id))
    check(
      items.every((o) => o && kind(o)),
      'Choose resource layers in this project.',
    )
    check(a.detach == null || typeof a.detach === 'boolean', 'Choose whether to detach results.')
    check(a.keepCrop == null || typeof a.keepCrop === 'boolean', 'Choose whether to retain crops.')
    const targets = items.slice()
    if (a.allCopies != null)
      check(typeof a.allCopies === 'boolean', 'Choose whether to edit matching resources.')
    if (a.allCopies) {
      const { rows } = scan(d, library)
      const requested = new Set(selected)
      const keys = new Set(rows.filter((r) => requested.has(r.id)).map((r) => r.source))
      for (const row of rows)
        if (keys.has(row.source) && !requested.has(row.id)) targets.push(lookup.get(row.id))
    }
    let asset
    if (a.action === 'replace') {
      check(
        [a.source, a.key, a.image].filter((x) => x != null).length === 1,
        'Choose a single source layer, icon key or embedded image.',
      )
      if (a.key != null) {
        check(typeof a.key === 'string' && library.has(a.key), 'Select a library icon.')
        asset = { kind: 'icon', key: a.key }
      } else if (a.image != null) {
        check(
          object(a.image) && Object.keys(a.image).every((k) => ['src', 'iconName', 'resource'].includes(k)),
          'Use an embedded image with src, iconName and optional resource details.',
        )
        asset = cleanSource(engine, { kind: 'image', ...a.image })
        check(Preflight.header(asset.src), 'Use a PNG, JPEG or WebP bitmap with a readable pixel size.')
      } else asset = lookup.get(a.source)
    }
    change(d, targets, { ...a, asset }, library)
    const chosen = new Set(targets)
    return d.things.filter((o) => chosen.has(o))
  }
  function guide() {
    return {
      actions,
      kinds,
      conditions,
      sorts,
      metadata: settings,
      fits: F.fits,
      fields: F.fields,
      notes: [
        'Use inspect_resources first. Sizes are placed millimeters on the current print settings. Ppi is computed from the displayed bitmap and includes crops and frame zoom.',
        'Choose ids on the active artboard, or supply placements across any pages. allCopies includes matching embedded data or the same library key, including hidden layers.',
        'Use describe with values for source credits, a display name or alt description. Submit an empty field to clear it. Library attribution is always retained.',
        'Use replace with a source layer ID, key or image containing a data URI. The placement stays put. Existing frames and crops remain unless keepCrop is false. Use fit to change the frame.',
        'Replacing an image with linked results requires detach:true. Existing readings become independent. Use resolution with ppi to resize the placed rectangle around its center. This never resamples pixels.',
      ],
      example: {
        op: 'resource',
        options: {
          action: 'describe',
          placements: ['micrograph'],
          values: { author: 'Imaging facility', description: 'Reconstructed field, channel one' },
        },
      },
    }
  }
  return {
    metadata,
    attribution,
    permission,
    kind,
    kinds,
    conditions,
    sorts,
    settings,
    countBytes,
    bytes,
    formatBytes,
    displayName,
    sources,
    measurements,
    scan,
    filter,
    inspect,
    change,
    edit,
    guide,
  }
})()
