// Make the page preview and the final insertion with the very same editor
// commands. The auto option never moves existing layers or covers artwork.
const DraftPlacement = (() => {
  const modes = Object.freeze({
    auto: 'Find empty space',
    right: 'Arrange side by side',
    below: 'Stack vertically',
    center: 'Center on page',
    custom: 'Custom position',
    board: 'New artboard',
  })
  function request(raw) {
    const s = String(raw || '')
      .trim()
      .toLowerCase()
      .replace(/^(?:(?:please|can you|could you|would you|now|and|also)\s+)+/, '')
      .replace(/[.!?]+$/, '')
    if (
      /^(?:show|preview) (?:it|this|the draft|the diagram) (?:here|on (?:this|the|my) (?:page|figure|artboard|canvas))$/.test(
        s,
      )
    )
      return { mode: 'auto' }
    const [, where] =
      s.match(
        /^(?:place|put|move|add|insert|arrange|show|position|preview|fit) (?:it|this|this draft|this diagram|the draft|the diagram|the new figure|them) (.+)$/,
      ) || []
    const rest = (where || s).replace(
      / (?:the |my |this |current |existing |selected ){0,3}(?:figure|images?|artwork|content|graphs?|plots?|charts?|histogram|panel|table|data|rest)$/,
      '',
    )
    if (/^(?:side by side|to the right of|next to|beside|alongside|on the right)$/.test(rest))
      return { mode: 'right' }
    if (/^(?:below|under|underneath|beneath|vertically|on the bottom)$/.test(rest)) return { mode: 'below' }
    if (
      /^(?:(?:on|in|as|to) )?(?:(?:a|its own|an?|another) )?(?:new |separate )?(?:artboard|page)$/.test(
        where || s,
      )
    )
      return { mode: 'board' }
    if (/^(?:in (?:the )?(?:centre|center|middle)|at (?:the )?(?:centre|center|middle))$/.test(rest))
      return { mode: 'center' }
    if (/^(?:in(?:to)? )?(?:the )?(?:empty|free|available|open) space$/.test(rest)) return { mode: 'auto' }
    return null
  }
  const check = (v, text) => {
    if (!v) throw Error(text)
  }
  const center = (b) => [b.x + b.w / 2, b.y + b.h / 2]
  const clamp = (v, l, h) => Math.max(l, Math.min(v, h))
  function overlaps(a, b, epsilon = 0.001) {
    return (
      a.x + a.w > b.x + epsilon &&
      a.y + a.h > b.y + epsilon &&
      a.x < b.x + b.w - epsilon &&
      a.y < b.y + b.h - epsilon
    )
  }
  function occupancy(doc, G) {
    return doc.things
      .filter((o) => !o.hidden)
      .map((o) => {
        const b = G.bounds(o)
        const pad = Math.min(Math.max(0, o.weight || 0) * 0.5, 50)
        const rect = { x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2 }
        const background =
          o.kind === 'rect' &&
          rect.x <= 0 &&
          rect.y <= 0 &&
          rect.x + rect.w >= doc.w &&
          rect.y + rect.h >= doc.h &&
          !o.group
        return { id: o.id, ...rect, background }
      })
      .filter((o) => !o.background && overlaps(o, { x: 0, y: 0, w: doc.w, h: doc.h }))
  }
  function free(doc, b, occupied) {
    const [x, y, w, h] = ScienceData.placement({ ...doc, things: occupied }, b.w, b.h, {
      width: 0.9,
      height: 0.88,
    })
    const rect = { x, y, w, h }
    return occupied.some((o) => overlaps(o, rect)) ? null : rect
  }
  function pair(doc, art, items, G, below) {
    check(items.length, 'Add artwork to this page first.')
    check(
      !items.some((o) => o.locked || o.master || o.panel),
      'This layout would move protected artwork. Choose empty space or a new artboard.',
    )
    check(!doc.panelLayout, 'This artboard has a panel layout. Choose a new artboard or find empty space.')
    const old = G.box(items)
    check(old.w > 0 && old.h > 0, 'Choose an arrangement with visible panel bounds.')
    const [W, H] = below ? [doc.h, doc.w] : [doc.w, doc.h]
    const pad = Math.min(W, H) * 0.05
    const ratio = (box) => (below ? box.h / box.w : box.w / box.h)
    const extent = Math.min(H - 2 * pad, (W - 3 * pad) / (ratio(old) + ratio(art)))
    const first = ratio(old) * extent,
      second = ratio(art) * extent
    const gap = (W - first - second - pad) / 2
    const [x, y] = center(old)
    const position = gap + first / 2
    const scale = extent / (below ? old.w : old.h)
    const shift = {
      scale,
      anchor: [0.5, 0.5],
      dx: (below ? H / 2 : position) - x,
      dy: (below ? position : H / 2) - y,
    }
    return {
      resize: { op: 'transform', ids: items.map((o) => o.id), options: shift },
      rect: below
        ? { x: (H - extent) / 2, y: gap + first + pad, w: extent, h: second }
        : { x: gap + first + pad, y: (H - extent) / 2, w: second, h: extent },
    }
  }
  function plan(E, doc, figure, options = {}) {
    const G = E.author.geometry
    const artwork = E.validate(E.compose(figure))
    const b = G.box(artwork.things)
    const current = options.mode || 'auto'
    check(Object.hasOwn(modes, current), 'Choose a diagram placement.')
    check(
      !Object.keys(options).some((k) => !['mode', 'x', 'y', 'width'].includes(k)),
      'Choose a recognized placement option.',
    )
    if (current !== 'custom')
      check(
        options.x == null && options.y == null && options.width == null,
        'Use Custom position to set a center and width.',
      )
    const occupied = occupancy(doc, G)
    const commands = []
    const { w, h } = doc
    const centered = (width = b.w, x = w / 2, y = h / 2) => {
      const scale = Math.min(width / b.w, (0.96 * w) / b.w, (0.96 * h) / b.h)
      const widthPx = b.w * scale,
        heightPx = b.h * scale
      return {
        x: clamp(x - widthPx / 2, 0, w - widthPx),
        y: clamp(y - heightPx / 2, 0, h - heightPx),
        w: widthPx,
        h: heightPx,
      }
    }
    const defaultSize = () => centered(Math.min(b.w, w * 0.9, (h * 0.88 * b.w) / b.h))
    let mode = current,
      rect,
      note = ''
    if (mode === 'auto') {
      rect = occupied.length ? free(doc, b, occupied) : defaultSize()
      if (!rect) {
        check(
          Artboards.records(doc).length < 64,
          'The page is full. Choose Custom position to review an overlap, or open a separate tab.',
        )
        mode = 'board'
        note = 'No clear space. This will add a new artboard.'
      }
    }
    if (mode === 'board') {
      commands.push({
        op: 'artboard',
        options: {
          action: 'new',
          name: artwork.name,
          width: artwork.w,
          height: artwork.h,
          paper: '#ffffff',
        },
      })
      rect = b
      note ||= 'Add a separate artboard to this project.'
    } else if (mode === 'right' || mode === 'below') {
      const visible = new Set(occupied.map((o) => o.id))
      const items = doc.things.filter((o) => visible.has(o.id))
      check(
        !doc.things.some((o) => o.hidden && o.group && items.some((p) => p.group === o.group)),
        'A group has hidden layers. Choose empty space or a new artboard.',
      )
      const layout = pair(doc, b, items, G, mode === 'below')
      commands.push(layout.resize)
      rect = layout.rect
      note = 'Moves and scales existing artwork to make room.'
    } else if (mode === 'center') rect = defaultSize()
    else if (mode === 'custom') {
      const { x = w / 2, y = h / 2, width = defaultSize().w } = options
      check(
        [x, y, width].every(Number.isFinite) && width > 0,
        'Choose a positive width and a valid center.',
      )
      rect = centered(width, x, y)
    }
    const [x, y] = center(rect)
    commands.push({ op: 'asset', options: { artwork, x, y, width: rect.w, group: true } })
    const result = E.author.edit(doc, commands)
    const selection = new Set(result.selection)
    const inserted = result.doc.things.filter((o) => selection.has(o.id))
    const actual = G.box(inserted)
    const others =
      mode === 'board'
        ? []
        : occupancy({ ...result.doc, things: result.doc.things.filter((o) => !selection.has(o.id)) }, G)
    const overlap = others.some((o) => overlaps(o, actual, 0.02))
    if (mode === 'auto') check(!overlap, 'No clear space. Choose a new artboard.')
    const width = Math.round(actual.w)
    if (overlap) note = 'Overlaps existing artwork. Adjust the placement or choose a new artboard.'
    else if (!note) note = others.length ? 'Keeps existing layers in place.' : 'Fit to the current page.'
    const minText = Math.min(...inserted.filter((o) => o.kind === 'text').map((o) => o.fs))
    return {
      ...result,
      artwork,
      commands,
      info: { mode, box: actual, overlap, note, width, smallText: minText < 9 },
    }
  }
  return { modes, plan, overlaps, occupancy, request }
})()
