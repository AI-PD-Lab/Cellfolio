// Artwork stays editable in the layer stack. A frame's derived inline tokens
// only reserve space, just like spaces in a line of type. They never draw or
// duplicate the original artwork, and they do not enter the stored project.
const TextPins = (() => {
  const inline = Symbol.for('cellfolio.inline-pins')
  const placement = Symbol.for('cellfolio.pin-placement')
  const modes = ['inline', 'float']
  const alignments = ['middle', 'baseline', 'top', 'bottom']
  const horizontal = [
    'caret',
    'columnStart',
    'columnEnd',
    'columnCenter',
    'frameStart',
    'frameCenter',
    'frameEnd',
  ]
  const vertical = [
    'baseline',
    'lineTop',
    'lineMiddle',
    'lineBottom',
    'frameTop',
    'frameMiddle',
    'frameBottom',
  ]
  const edges = ['left', 'right', 'top', 'bottom']
  const check = (v, m) => {
    if (!v) throw Error(m || 'Check the pin settings.')
  }
  const num = (x, l, h) => {
    check(Number.isFinite(x) && x >= l && x <= h, 'Use a value between ' + l + ' and ' + h + '.')
    return x
  }
  const pick = (v, list) => {
    check(list.includes(v), 'Choose ' + list.join(', ') + '.')
    return v
  }
  const valid = (o) =>
    !!o &&
    o.kind !== 'text' &&
    !o.route &&
    !o.from &&
    !o.to &&
    !o.pins &&
    !o.symbol &&
    !o.sequence &&
    !o.maskLayer &&
    !o.inset &&
    !o.plane?.depth &&
    o.w > 0 &&
    o.h > 0
  const enabled = (o) => !!o && !o.hidden && o.opacity !== 0 && !o.maskLayer
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
  const tidy = (n) => Math.round(n * 1e8) / 1e8
  function rule(raw) {
    check(raw && typeof raw === 'object' && !Array.isArray(raw))
    const allowed =
      'frame at mode align rise heightEm gap left top right bottom horizontal vertical anchorX anchorY dx dy'.split(
        ' ',
      )
    for (const k of Object.keys(raw))
      check(allowed.includes(k), 'Unknown text pin setting “' + k.slice(0, 40) + '”.')
    const { frame, at = 0 } = raw
    check(typeof frame === 'string' && /^[\w-]{1,80}$/.test(frame), 'Choose the text to follow.')
    check(Number.isInteger(at) && at >= 0 && at <= 4000, 'Use a character offset from 0 to 4,000.')
    const pin = { frame, at, mode: pick(raw.mode ?? 'inline', modes) }
    if (raw.heightEm != null && raw.heightEm !== 0) pin.heightEm = num(raw.heightEm, 0.1, 50)
    if (pin.mode === 'inline') {
      pin.align = pick(raw.align ?? 'middle', alignments)
      pin.rise = num(raw.rise ?? 0, -5000, 5000)
      for (const k of edges)
        pin[k] = num(raw[k] ?? raw.gap ?? (k === 'left' || k === 'right' ? 3 : 0), 0, 5000)
    } else {
      pin.horizontal = pick(raw.horizontal ?? 'caret', horizontal)
      pin.vertical = pick(raw.vertical ?? 'lineMiddle', vertical)
      pin.anchorX = num(raw.anchorX ?? 0, 0, 1)
      pin.anchorY = num(raw.anchorY ?? 0.5, 0, 1)
      pin.dx = num(raw.dx ?? 0, -50000, 50000)
      pin.dy = num(raw.dy ?? 0, -50000, 50000)
    }
    return pin
  }
  const splitPair = (s, n) =>
    n > 0 && n < s.length && /[\ud800-\udbff]/.test(s[n - 1]) && /[\udc00-\udfff]/.test(s[n])
  function boundary(s, n) {
    const i = clamp(n, 0, s.length)
    return splitPair(s, i) ? i - 1 : i
  }
  function offset(a, b, at) {
    if (a === b) return boundary(b, at)
    let i = 0,
      end = a.length,
      stop = b.length
    while (i < end && i < stop && a[i] === b[i]) i++
    while (i < end && i < stop && a[end - 1] === b[stop - 1]) {
      end--
      stop--
    }
    if (at < i) return boundary(b, at)
    if (at >= end) return boundary(b, stop + at - end)
    // During a paste or a multi-word replacement, use the longest matching
    // nearby phrase before falling back to the start of the replacement.
    for (const size of [32, 16, 8, 4]) {
      const key = a.slice(at, at + size)
      if (key.length < Math.min(4, size)) continue
      const p = b.indexOf(key, i)
      if (p !== -1 && p <= stop && b.indexOf(key, p + 1) === -1) return boundary(b, p)
    }
    return boundary(b, i)
  }
  function capture(doc) {
    const result = new Map()
    for (const page of Artboards.records(doc)) {
      const list = page.things.filter((o) => o.textPin)
      if (!list.length) continue
      const frames = new Map(page.things.filter(TextWrap.isFrame).map((o) => [o.id, o]))
      for (const o of list) {
        const p = o.textPin
        const f = frames.get(p.frame)
        if (f) result.set(o.id, { frame: p.frame, at: p.at, text: f.text, story: f.flow?.id })
      }
    }
    return result
  }
  function remap(items, ids) {
    for (const o of items)
      if (o.textPin) {
        const id = ids.get(o.textPin.frame)
        if (id) o.textPin = { ...o.textPin, frame: id }
        else delete o.textPin
      }
  }
  function capacity(page) {
    check(page.things.filter((o) => o.textPin).length <= 128, 'Use up to 128 pinned layers per artboard.')
  }
  function prepare(doc, old, groups) {
    const work = { inline: [], float: [] }
    for (const page of Artboards.records(doc)) {
      const list = page.things.filter((o) => o.textPin)
      for (const o of page.things) {
        if (o[inline]) delete o[inline]
        if (o[placement]) delete o[placement]
      }
      if (!list.length) continue
      const frames = new Map(page.things.filter(TextWrap.isFrame).map((o) => [o.id, o]))
      for (const o of list) {
        const p = o.textPin
        const prior = old?.get(o.id)
        const f =
          frames.get(p.frame) ||
          (prior?.frame === p.frame &&
            prior.story &&
            groups.get(prior.story)?.find((t) => frames.has(t.id)))
        if (!f || !valid(o)) {
          delete o.textPin
          continue
        }
        p.at =
          prior?.frame === p.frame && prior.at === p.at
            ? offset(prior.text, f.text, p.at)
            : boundary(f.text, p.at)
        p.frame = f.id
        if (!enabled(o)) continue
        const story = f.flow ? groups.get(f.flow.id).filter((t) => frames.has(t.id)) : [f]
        work[p.mode].push({ o, p, story, page })
        if (p.mode === 'inline')
          for (const t of story) {
            if (!enabled(t)) continue
            const dims = dimensions(o, t)
            ;(t[inline] ??= []).push({ ...dims, id: o.id, p: { ...p } })
          }
      }
    }
    return work
  }
  function dimensions(o, t) {
    const box = PlaneStudio.corners(o, false).map((pt) => TextWrap.fromWorld(t, pt))
    const span = (i) => Math.max(...box.map((v) => v[i])) - Math.min(...box.map((v) => v[i]))
    return { w: o.w, h: o.h, width: span(0), height: span(1) }
  }
  function measure(v, fs) {
    const { w, h, width, height, p } = v
    const ratio = p.heightEm
      ? clamp(
          (fs * p.heightEm) / Math.max(1e-8, height),
          Math.min(1, 0.1 / Math.min(w, h)),
          50000 / Math.max(w, h),
        )
      : 1
    return { w: w * ratio, h: h * ratio, width: width * ratio, height: height * ratio }
  }
  function insert(o, t, from, letters) {
    if (t.mode !== 'frame' || !o.typeset || !o[inline]?.length || !letters.length) return letters
    const anchors = new Map()
    for (const v of o[inline]) {
      const at = v.p.at
      if (at < from) continue
      if (!anchors.has(at)) anchors.set(at, [])
      anchors.get(at).push(v)
    }
    if (!anchors.size) return letters
    const out = []
    function glyphs(at, position, fs) {
      for (const v of anchors.get(at)) {
        const { p, id } = v
        const dims = measure(v, fs)
        const y =
          {
            baseline: -dims.height,
            top: -0.8 * fs,
            bottom: 0.22 * fs - dims.height,
            middle: -0.29 * fs - dims.height / 2,
          }[p.align] - p.rise
        out.push({
          inlineId: id,
          c: '',
          position,
          next: position,
          width: dims.width + p.left + p.right,
          kern: 0,
          extra: 0,
          fs,
          baseline: 0,
          above: p.top - y,
          below: p.bottom + y + dims.height,
          pinY: y,
          dims,
        })
      }
      anchors.delete(at)
    }
    for (const g of letters) {
      if (anchors.has(g.position)) {
        glyphs(g.position, g.position, g.fs || out.at(-1)?.fs || o.fs)
        if (!g.linebreak) g.kern = 0
      }
      out.push(g)
    }
    if (anchors.has(o.text.length)) {
      const last = letters.at(-1)
      if (last.linebreak) out.pop()
      glyphs(o.text.length, last.position, last.fs || out.at(-1)?.fs || o.fs)
      if (last.linebreak) out.push(last)
    }
    return out
  }
  function caret(frame, layout, at) {
    let last
    for (const g of layout.glyphs) {
      if (g.marker) continue
      if (g.position >= at) return { x: g.x, y: g.y + g.baseline, fs: g.fs, at }
      last = g
    }
    return last ? { x: last.x + last.width, y: last.y + last.baseline, fs: last.fs, at } : null
  }
  function nearest(frame, point, layout = TypeLayout.layout(frame)) {
    const [x, y] = TextWrap.fromWorld(frame, point)
    let best = Infinity,
      at = frame.flow?.from || 0
    function consider(u, v, fs, pos) {
      const d = (x - u) ** 2 + Math.max(0, Math.abs(y - v + fs * 0.29) - 0.35 * fs) ** 2 * 4
      if (d < best) {
        at = pos
        best = d
      }
    }
    for (const g of layout.glyphs) {
      if (g.marker) continue
      consider(g.x, g.y, g.fs, g.position)
      consider(g.x + g.width, g.y, g.fs, g.next)
    }
    for (const g of layout.attachments || []) consider(g.x + g.width / 2, g.y, g.fs, g.position)
    return boundary(frame.text, at)
  }
  function floating(o, t, p, pos) {
    const { x, y, fs } = pos
    const dims = measure({ ...dimensions(o, t), p }, fs)
    const { padding, gutter, columns } = t.typeset
    const width = Math.max(1, (t.w - 2 * padding - (columns - 1) * gutter) / columns)
    const start =
      padding +
      clamp(Math.floor((x - padding + gutter / 2) / (width + gutter)), 0, columns - 1) * (width + gutter)
    const u = {
      caret: x,
      columnStart: start,
      columnEnd: start + width,
      columnCenter: start + width / 2,
      frameStart: 0,
      frameCenter: t.w / 2,
      frameEnd: t.w,
    }[p.horizontal]
    const v = {
      baseline: y,
      lineTop: y - 0.8 * fs,
      lineMiddle: y - 0.29 * fs,
      lineBottom: y + 0.22 * fs,
      frameTop: 0,
      frameMiddle: t.h / 2,
      frameBottom: t.h,
    }[p.vertical]
    return { dims, x: u + p.dx - p.anchorX * dims.width, y: v + p.dy - p.anchorY * dims.height }
  }
  function within(t, at) {
    if (!t.flow) return true
    if (at < t.flow.from || at > t.flow.to || t.flow.to <= t.flow.from) return false
    return at < t.flow.to || at === t.text.length
  }
  function place(items, layout) {
    const cache = new Map(),
      pages = new Set()
    for (const { o, p, page, story } of items) {
      let placed = false
      for (const t of story) {
        if (!enabled(t) || !within(t, p.at)) continue
        if (!cache.has(t)) cache.set(t, layout(t))
        const data = cache.get(t)
        let target, pos
        if (p.mode === 'inline') {
          const g = data.attachments?.find((v) => v.inlineId === o.id)
          if (!g) continue
          pos = { x: g.x, y: g.y, fs: g.fs }
          target = { dims: g.dims, x: g.x + p.left, y: g.y + g.pinY }
        } else {
          if (p.at >= data.end && data.end < t.text.length) continue
          pos = caret(t, data, p.at)
          if (!pos) continue
          target = floating(o, t, p, pos)
        }
        const {
          dims: { w, h, width, height },
          x,
          y,
        } = target
        const [cx, cy] = PlaneStudio.projected(t, x + width / 2, y + height / 2)
        if (![cx - w / 2, cy - h / 2].every((n) => Number.isFinite(n) && Math.abs(n) <= 50000)) continue
        Object.assign(o, { x: tidy(cx - w / 2), y: tidy(cy - h / 2), w: tidy(w), h: tidy(h) })
        o[placement] = {
          frame: t.id,
          anchor: PlaneStudio.projected(t, pos.x, pos.y).map(tidy),
          em: tidy(pos.fs),
        }
        placed = true
        pages.add(page)
        break
      }
      if (!placed)
        o[placement] = {
          issue:
            'The text anchor is outside the visible frames on this artboard. Fit the text, change its position or detach the artwork.',
        }
    }
    if (pages.size) {
      const geo = createGeometry()
      for (const page of pages)
        if (page.things.some((o) => o.from || o.to || o.route)) geo.connect(page.things)
    }
  }
  const describe = (o) => (o.textPin ? { textPin: { ...o.textPin }, placement: o[placement] || null } : {})
  const issues = (o) => o[placement]?.issue
  const location = (o) => o[placement]
  // During a drag, measure against the original layer and the line layout
  // before the gesture. Moving an illustration with its frame keeps the link.
  function move(doc, o, start, dx, dy, moving, cache = new Map()) {
    const p = start.textPin
    if (!p || moving.includes(p.frame)) return
    const t = doc.things.find((v) => v.id === (location(o)?.frame || p.frame))
    if (!t || !TextWrap.isFrame(t) || moving.includes(t.id)) return
    if (p.mode === 'float') {
      const [x, y] = PlaneStudio.centerOffset(t, [dx, dy], true)
      o.textPin = { ...p, dx: clamp(p.dx + x, -50000, 50000), dy: clamp(p.dy + y, -50000, 50000) }
    } else {
      if (!cache.has(t.id)) cache.set(t.id, TypeLayout.layout(t))
      const point = [start.x + start.w / 2 + dx, start.y + start.h / 2 + dy]
      o.textPin = { ...p, at: nearest(t, point, cache.get(t.id)) }
    }
  }
  function edit(d, items, opts = {}) {
    const { action = 'set', find, occurrence = 1, after = false, ...a } = opts
    check(
      items.length && items.every((o) => !o.locked && !o.symbol),
      'Choose unlocked artwork outside a symbol.',
    )
    if (action === 'detach') {
      for (const o of items) delete o.textPin
      return items
    }
    check(action === 'set' || action === 'update', 'Use set, update or detach.')
    for (const o of items) {
      check(
        valid(o),
        'Choose an independent layer with positive width and height. Release position constraints, linked copies or masks first.',
      )
      if (action === 'update') check(o.textPin, 'Pin the layer to text first.')
      const raw = { ...(action === 'update' ? o.textPin : {}), ...a }
      const target = d.things.find((t) => t.id === raw.frame)
      check(target && target !== o, 'Choose a separate text frame on this artboard.')
      TextWrap.frame(target)
      if (find != null) {
        check(
          typeof find === 'string' &&
            find.length &&
            Number.isInteger(occurrence) &&
            occurrence > 0 &&
            occurrence <= 4000 &&
            typeof after === 'boolean' &&
            a.at == null,
          'Use find with an optional occurrence and after, or supply at.',
        )
        let start = 0
        for (let i = 0; i < occurrence; i++) {
          const n = target.text.indexOf(find, start)
          check(n >= 0, 'The requested phrase was not found.')
          raw.at = after ? n + find.length : n
          start = n + find.length
        }
      }
      if (a.gap != null) for (const edge of edges) raw[edge] = a[edge] ?? a.gap
      o.textPin = rule(raw)
      const at = o.textPin.at
      check(
        at <= target.text.length && !splitPair(target.text, at),
        'Choose a position between characters in this text.',
      )
    }
    capacity(d)
    // Keep an opaque text background from painting over an inline icon.
    for (const o of items) {
      if (o.textPin.mode !== 'inline') continue
      const id = o.textPin.frame
      const f = d.things.find((t) => t.id === id)
      const target = d.things.findLastIndex(
        (t) => t.typeset?.background && (t.id === id || (f.flow && t.flow?.id === f.flow.id)),
      )
      const pos = d.things.indexOf(o)
      if (pos >= 0 && pos < target) {
        d.things.splice(pos, 1)
        d.things.splice(target, 0, o)
      }
    }
    return items
  }
  function inspect(doc, a = {}) {
    const target = a.object && doc.things.find((o) => o.id === a.object)
    if (a.object) check(target, 'Select a layer on this artboard.')
    const pins = doc.things.filter(
      (o) =>
        o.textPin &&
        (!target || target === o || target.id === o.textPin.frame || target.id === o[placement]?.frame),
    )
    return {
      items: pins.map((o) => ({
        id: o.id,
        ...describe(o),
        hidden: !enabled(o),
        x: o.x,
        y: o.y,
        w: o.w,
        h: o.h,
      })),
    }
  }
  const guide = () => ({
    actions: ['set', 'update', 'detach'],
    modes,
    alignments,
    horizontal,
    vertical,
    position:
      'Use frame and a zero-based UTF-16 at before a character, or find plus optional occurrence (1-based) and after. Offsets follow edits and linked frames on the same artboard. Inspect with inspect_text_pins. Detached layers keep their current size and position.',
    inline:
      'The layer takes up space in its line. Set align, rise (positive lifts) and four gaps in pixels. An inline layer suspends its wrap rule. Set heightEm to 0 for fixed size, or 0.1–50 for a multiple of the nearby letter size.',
    float:
      'A floating layer follows an anchor in the line, column or frame. Set horizontal, vertical, anchorX and anchorY (fractions of the artwork box), dx and dy in frame pixels. Position is measured before wrapping around floats. Use textWrap to flow text around the result.',
    example: {
      op: 'textPin',
      ids: ['marker'],
      options: { frame: 'caption', find: 'mean', heightEm: 0.85, mode: 'inline', right: 4 },
    },
  })
  return {
    rule,
    edit,
    inspect,
    describe,
    guide,
    location,
    issues,
    capacity,
    valid,
    enabled,
    remap,
    prepare,
    place,
    insert,
    capture,
    offset,
    boundary,
    nearest,
    move,
    caret,
    alignments,
    horizontal,
    vertical,
  }
})()
