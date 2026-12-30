// Non-destructive linked masks. Only IDs and settings are serialized.
// Bind them before reducing a page for a slice, inset or one-layer export.
const LayerClips = (() => {
  const ok = (v, m) => {
    if (!v) throw Error(m)
  }
  const modes = {
    shape: 'Vector outline',
    alpha: 'Opacity',
    luma: 'Luminance',
    red: 'Red channel',
    green: 'Green channel',
    blue: 'Blue channel',
  }
  const operations = { intersect: 'Intersect', add: 'Add', subtract: 'Subtract' }
  const defaults = {
    mode: 'shape',
    op: 'intersect',
    stencil: true,
    invert: false,
    disabled: false,
    feather: 0,
    strength: 1,
  }
  const keys = ['source', ...Object.keys(defaults)]
  const isShape = (o) => o && ['rect', 'ellipse', 'path'].includes(o.kind)
  const sourceOK = (o) => o?.kind !== 'inset' && o?.w > 0 && o?.h > 0
  function item(v) {
    ok(
      v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).every((k) => keys.includes(k)),
      'Check the live mask settings.',
    )
    const m = { ...defaults, ...v }
    ok(typeof m.source === 'string' && /^[\w-]{1,80}$/.test(m.source), 'Choose an existing mask layer.')
    ok(
      Object.hasOwn(modes, m.mode) && Object.hasOwn(operations, m.op),
      'Choose a mask type and combination.',
    )
    for (const k of ['stencil', 'invert', 'disabled'])
      ok(typeof m[k] === 'boolean', 'Choose whether to use ' + k + '.')
    ok(
      Number.isFinite(m.strength) && m.strength >= 0 && m.strength <= 1,
      'Choose a mask strength from 0 to 1.',
    )
    ok(
      Number.isFinite(m.feather) && m.feather >= 0 && m.feather <= 100,
      'Soften the mask edge by 0–100 px.',
    )
    return m
  }
  function validate(list) {
    ok(Array.isArray(list) && list.length <= 8, 'Use up to eight live masks on a layer.')
    return list.map(item)
  }
  function index(things) {
    const layers = new Map(things.map((o) => [o.id, o])),
      users = new Map(),
      silent = new Set()
    for (const layer of things)
      for (const m of layer.clips || []) {
        if (!users.has(m.source)) users.set(m.source, [])
        if (!users.get(m.source).includes(layer)) users.get(m.source).push(layer)
        if (m.stencil) silent.add(m.source)
      }
    return { layers, users, silent }
  }
  function checkPage(things) {
    if (!things.some((o) => o.clips?.length)) return
    const { layers } = index(things)
    let count = 0,
      bytes = 0
    const chain = new Set()
    function visit(o) {
      if (!o.clips?.length) return
      ok(!chain.has(o.id), 'This link would make a mask depend on itself.')
      ok(chain.size < 5, 'Nest live masks up to five levels.')
      chain.add(o.id)
      for (const m of o.clips) {
        const src = layers.get(m.source)
        ok(src, 'Select mask artwork on the same artboard.')
        ok(
          sourceOK(src),
          'Use artwork with width and height as the source. Detail insets can only receive masks.',
        )
        ok(
          m.mode !== 'shape' || isShape(src),
          'Choose a rectangle, ellipse or curve as an outline, or switch to opacity.',
        )
        visit(src)
        count++
        bytes += (m.mode === 'shape' ? 0 : src.src?.length || 0) + (src.d?.length || 0)
        ok(
          count <= 2500 && bytes <= 128 * 1024 * 1024,
          'Choose fewer or smaller mask sources on this artboard.',
        )
      }
      chain.delete(o.id)
    }
    for (const o of things) visit(o)
  }
  function assign(o, list) {
    if (list.length) o.clips = validate(list)
    else delete o.clips
  }
  function releaseMissing(things) {
    if (!things.some((o) => o.clips)) return 0
    const seen = new Set(things.map((o) => o.id))
    let released = 0
    for (const o of things) {
      if (!o.clips) continue
      const next = o.clips.filter((v) => seen.has(v.source))
      if (next.length !== o.clips.length) {
        released += o.clips.length - next.length
        assign(o, next)
      }
    }
    return released
  }
  function remap(things, ids) {
    for (const o of things)
      if (o.clips) o.clips = o.clips.map((m) => ({ ...m, source: ids.get(m.source) || m.source }))
  }
  function include(things, items) {
    if (!items.some((o) => o.clips)) return items
    const { layers } = index(things),
      ids = new Set()
    function collect(o) {
      if (!o || ids.has(o.id)) return
      ids.add(o.id)
      o.clips?.forEach((m) => collect(layers.get(m.source)))
    }
    items.forEach(collect)
    return things.filter((o) => ids.has(o.id))
  }

  // Include dependencies of a copied selection. Dependencies that were not
  // selected supply a mask only and cannot add unrelated visible artwork.
  function selection(things, items) {
    const included = include(things, items),
      selected = new Set(items.map((o) => o.id))
    return included.map((o) =>
      !o.clips
        ? o
        : { ...o, clips: o.clips.map((m) => (selected.has(m.source) ? m : { ...m, stencil: true })) },
    )
  }
  function apply(d, items, a) {
    const { action = 'add', source, values = {}, index: at = 0, to } = a
    ok(
      ['add', 'set', 'replace', 'update', 'remove', 'clear', 'reorder', 'source', 'targets'].includes(
        action,
      ),
      'Choose a live mask action.',
    )
    if (action === 'targets')
      return d.things.filter((o) => o.clips?.some((m) => items.some((v) => v.id === m.source)))
    if (action === 'source') {
      const ids = new Set(items.map((o) => o.clips?.[at]?.source))
      return d.things.filter((o) => ids.has(o.id))
    }
    const map = index(d.things).layers,
      src = map.get(source)
    if (source != null) ok(src && sourceOK(src), 'Select a mask layer with a width and height.')
    ok(
      values &&
        typeof values === 'object' &&
        !Array.isArray(values) &&
        Object.keys(values).every((k) => Object.hasOwn(defaults, k)),
      'Choose named live mask settings.',
    )
    const targets = items.filter((o) => o !== src)
    ok(targets.length && targets.every((o) => !o.locked), 'Select unlocked artwork to mask.')
    const changes = new Map()
    for (const o of targets) {
      let list = [...(o.clips || [])]
      if (action === 'clear') list = []
      else if (action === 'set') {
        list = validate(a.clips)
      } else if (action === 'add' || action === 'replace') {
        ok(src, 'Choose the live mask source.')
        if (action === 'replace') list = []
        list.push(item({ source, mode: isShape(src) ? 'shape' : 'alpha', ...values }))
      } else {
        ok(Number.isInteger(at) && list[at], 'Choose an existing live mask by index.')
        if (action === 'remove') list.splice(at, 1)
        if (action === 'update') list[at] = item({ ...list[at], ...values, ...(source ? { source } : {}) })
        if (action === 'reorder') {
          ok(Number.isInteger(to) && list[to], 'Choose a destination in the mask stack.')
          list.splice(to, 0, list.splice(at, 1)[0])
        }
      }
      const next = validate(list)
      for (const v of next)
        if (
          v.stencil &&
          map.get(v.source)?.locked &&
          !o.clips?.some((m) => m.source === v.source && m.stencil)
        )
          throw Error('Unlock the source to use it as a mask only.')
      changes.set(o, next)
    }
    checkPage(d.things.map((o) => (changes.has(o) ? { ...o, clips: changes.get(o) } : o)))
    for (const [o, list] of changes) assign(o, list)
    return targets
  }

  function bind(things) {
    if (!things.some((o) => o.clips && !o.clipDrawing)) return things
    const { layers, silent } = index(things),
      cache = new Map()
    function build(o) {
      if (!o || o.clipDrawing) return o
      if (cache.has(o.id)) return cache.get(o.id)
      if (!o.clips && !silent.has(o.id)) return o
      const out = { ...o }
      cache.set(o.id, out)
      if (silent.has(o.id)) out.maskLayer = true
      if (o.clips) {
        const links = []
        for (const m of o.clips) {
          const src = layers.get(m.source)
          if (!src || src.hidden || m.disabled || !m.strength) continue
          links.push({ m, source: m.mode === 'shape' ? src : build(src) })
        }
        out.clipDrawing = { x: o.x, y: o.y, links }
      }
      return out
    }
    return things.map(build)
  }
  function artwork(items) {
    const result = new Set()
    function add(o) {
      if (result.has(o)) return
      result.add(o)
      for (const link of o.clipDrawing?.links || []) if (link.m.mode !== 'shape') add(link.source)
    }
    items.forEach(add)
    return Array.from(result)
  }
  function guide() {
    return {
      actions: ['add', 'replace', 'update', 'reorder', 'remove', 'clear', 'set', 'source', 'targets'],
      modes,
      operations,
      defaults,
      usage: [
        'Pass source (layer ID or @alias) with add or replace. Set values.mode to shape for the outline of a rectangle, ellipse or path. Other modes read visible artwork including opacity, gradients and effects.',
        'Edit one mask with update, remove or reorder. Use zero-based index and destination to. clear removes all. set replaces the stack with clips [{source, ...settings}].',
        'Masks are applied in list order. The first reveals its shape or subtracts it from the full layer. Add, subtract and intersect combine later sources. Use invert, strength 0–1, feather 0–100 px or disabled.',
        'stencil true hides the source artwork while leaving it editable. Set it false on every use to keep the source visible. Hiding a mask in Layers bypasses it. Removing its source releases that link.',
        'Use source to select a mask from a target by index, or targets to select all layers using a mask. Stack up to eight masks and nest opacity or channel masks up to five levels.',
      ],
    }
  }

  // The target may have been translated by a layer crop, page bleed or slice
  // since bind(). Its source needs precisely the same page-space offset.
  function outline(o, dx, dy, color) {
    const w = o.w,
      h = o.h,
      x = o.x + dx,
      y = o.y + dy
    const t =
      'translate(' +
      x +
      ' ' +
      y +
      ') rotate(' +
      (o.rot || 0) +
      ' ' +
      w / 2 +
      ' ' +
      h / 2 +
      ')' +
      (o.plane ? PlaneStudio.transform(o) : '')
    const fill = ' fill="' + color + '"'
    if (o.kind === 'ellipse')
      return (
        '<ellipse' +
        fill +
        ' transform="' +
        t +
        '" cx="' +
        w / 2 +
        '" cy="' +
        h / 2 +
        '" rx="' +
        w / 2 +
        '" ry="' +
        h / 2 +
        '"/>'
      )
    if (o.kind === 'rect')
      return (
        '<rect' +
        fill +
        ' transform="' +
        t +
        '" width="' +
        w +
        '" height="' +
        h +
        '" rx="' +
        (o.radius ?? 6) +
        '"/>'
      )
    const rule = o.evenOdd ? 'evenodd' : 'nonzero'
    return (
      '<path' +
      fill +
      ' transform="' +
      t +
      ' scale(' +
      w +
      ' ' +
      h +
      ') matrix(' +
      o.matrix.join(' ') +
      ')" d="' +
      o.d +
      '" fill-rule="' +
      rule +
      '" clip-rule="' +
      rule +
      '"/>'
    )
  }

  function draw(o, body, svg, id) {
    const { x, y, links } = o.clipDrawing
    if (!links.length) return body
    const dx = o.x - x,
      dy = o.y - y
    // Pure intersections keep the source and target in vector form.
    if (
      links.every(
        ({ m }) =>
          m.mode === 'shape' && !m.invert && m.strength === 1 && !m.feather && m.op === 'intersect',
      )
    ) {
      return links.reduce((b, { source }, i) => {
        const key = id + '-' + i
        return (
          '<defs><clipPath id="' +
          key +
          '">' +
          outline(source, dx, dy, 'white') +
          '</clipPath></defs><g clip-path="url(#' +
          key +
          ')">' +
          b +
          '</g>'
        )
      }, body)
    }
    const pad = Math.max(
      24,
      (o.weight || 0) * 6,
      (o.unit || 0) * 2,
      (o.fs || 0) * 2,
      (o.appearance ? Appearance.padding(o.appearance) : 0) + 12,
      ...links.map(({ m }) => m.feather * 4),
    )
    const r = Math.hypot(o.w, o.h) / 2 + pad
    const box =
      ' x="' +
      (o.x + o.w / 2 - r) +
      '" y="' +
      (o.y + o.h / 2 - r) +
      '" width="' +
      r * 2 +
      '" height="' +
      r * 2 +
      '"'
    const cover = (fill = 'white', key, opacity = 1) =>
      '<rect' +
      box +
      ' fill="' +
      fill +
      '" opacity="' +
      opacity +
      '"' +
      (key ? ' mask="url(#' + key + ')"' : '') +
      '/>'
    const mask = (key, b) =>
      '<mask id="' +
      key +
      '" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" mask-type="luminance"' +
      box +
      '>' +
      b +
      '</mask>'
    let defs = '',
      before
    const channels = { luma: '0.2126 0.7152 0.0722', red: '1 0 0', green: '0 1 0', blue: '0 0 1' }
    for (const [i, { source, m }] of links.entries()) {
      const token = id + '-mask' + i,
        unit = token + '-unit',
        fx = token + '-fx',
        fill = m.invert ? 'black' : 'white'
      let shape
      if (m.mode === 'shape') shape = outline(source, dx, dy, fill)
      else
        shape = svg(
          {
            ...source,
            maskLayer: false,
            scaleBar: undefined,
            blend: undefined,
            x: source.x + dx,
            y: source.y + dy,
          },
          false,
        )
      if (m.mode !== 'shape' || m.feather) {
        let stages = ''
        if (m.mode !== 'shape') {
          const row = '0 0 0 0 ' + (m.invert ? 0 : 1) + ' '
          const alpha = m.mode === 'alpha' ? '0 0 0 1 0' : channels[m.mode] + ' 0 0'
          stages = '<feColorMatrix type="matrix" values="' + row.repeat(3) + alpha + '"/>'
          if (m.mode !== 'alpha') stages += '<feComposite in2="SourceAlpha" operator="in"/>'
        }
        if (m.feather) stages += '<feGaussianBlur stdDeviation="' + m.feather + '"/>'
        defs +=
          '<filter filterUnits="userSpaceOnUse" id="' +
          fx +
          '" color-interpolation-filters="sRGB"' +
          box +
          '>' +
          stages +
          '</filter>'
        shape = '<g filter="url(#' + fx + ')">' + shape + '</g>'
      }
      defs += mask(unit, (m.invert ? cover() : '') + shape)
      let mix
      if (m.op === 'subtract') mix = cover('white', before) + cover('black', unit, m.strength)
      else if (before && m.op === 'add') mix = cover('white', before) + cover('white', unit, m.strength)
      else {
        const inside = (m.strength < 1 ? cover('white', null, 1 - m.strength) : '') + cover('white', unit)
        mix = before ? '<g mask="url(#' + before + ')">' + inside + '</g>' : inside
      }
      defs += mask(token, mix)
      before = token
    }
    return '<defs>' + defs + '</defs><g mask="url(#' + before + ')">' + body + '</g>'
  }
  return {
    isShape,
    sourceOK,
    index,
    modes,
    operations,
    defaults,
    validate,
    checkPage,
    releaseMissing,
    remap,
    include,
    selection,
    apply,
    bind,
    artwork,
    draw,
    guide,
  }
})()
