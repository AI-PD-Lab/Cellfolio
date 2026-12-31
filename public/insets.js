// An inset stores a relative window, plus layer IDs in the current artboard.
// The transient drawing is bound before cropping for export, never saved.
// Detaching records only visible drawing state, not stack data or worksheets.
const Insets = (() => {
  const G = createGeometry(),
    ok = (v, text) => {
      if (!v) throw Error(text)
    }
  const shapes = ['rect', 'round', 'oval', 'diamond', 'hex'],
    modes = ['single', 'pair', 'elbow', 'none']
  const defaults = {
    region: [0.28, 0.28, 0.44, 0.44],
    shape: 'round',
    fit: 'cover',
    back: '#ffffff',
    stroke: '#342870',
    weight: 2,
    locator: true,
    connector: 'pair',
    dashed: false,
    caption: '',
    position: 'auto',
    fs: 16,
    ratio: false,
  }
  const fields = Object.keys(defaults).concat('bar', 'barUnit')
  const value = (n, min, max, text) => {
    ok(Number.isFinite(n) && n >= min && n <= max, 'Choose ' + text + ' from ' + min + ' to ' + max + '.')
    return n
  }
  const color = (x) => typeof x === 'string' && /^#[a-f\d]{6}$/i.test(x)
  const key = (x) => typeof x === 'string' && /^[\w-]{1,80}$/.test(x)
  function settings(v = {}) {
    ok(v && typeof v === 'object' && !Array.isArray(v), 'Choose inset appearance and focus.')
    const a = { ...defaults, ...v }
    ok(
      shapes.includes(a.shape) && modes.includes(a.connector) && ['cover', 'stretch'].includes(a.fit),
      'Choose an inset frame, fit and connector.',
    )
    ok(color(a.stroke) && (color(a.back) || a.back === 'none'), 'Use six-digit inset colors.')
    ok(Array.isArray(a.region) && a.region.length === 4, 'Set region [left, top, width, height].')
    const [x, y, w, h] = a.region.map((n) => value(n, 0, 1, 'a focus fraction'))
    ok(
      w >= 0.001 && h >= 0.001 && x + w <= 1.000001 && y + h <= 1.000001,
      'Draw a window within the source area.',
    )
    value(a.weight, 0, 80, 'line weight')
    value(a.fs, 4, 300, 'text size')
    ok(['auto', 'tl', 'tc', 'tr', 'bl', 'bc', 'br'].includes(a.position), 'Choose a caption position.')
    for (const k of ['locator', 'dashed', 'ratio'])
      ok(typeof a[k] === 'boolean', 'Choose whether to draw ' + k + '.')
    ok(
      typeof a.caption === 'string' && a.caption.length <= 120 && !/[\x00-\x1f]/.test(a.caption),
      'Use a one-line inset caption up to 120 characters.',
    )
    if (a.bar) {
      a.bar = ScaleMarks.settings(a.bar)
      if (a.barUnit != null) a.barUnit = ScaleMarks.metric({ width: 1, height: 1, unit: a.barUnit }).unit
    } else {
      delete a.bar
      delete a.barUnit
    }
    return Object.fromEntries(
      fields.filter((k) => a[k] != null).map((k) => [k, k === 'region' ? [...a[k]] : a[k]]),
    )
  }
  function checkSources(ids) {
    ok(
      Array.isArray(ids) &&
        ids.length &&
        ids.length <= 128 &&
        ids.every(key) &&
        new Set(ids).size === ids.length,
      'Choose 1–128 distinct source layers.',
    )
    return [...ids]
  }
  const nonprinting = [
    'inset',
    'insetDrawing',
    'maskLayer',
    'clipDrawing',
    'imageLab',
    'scaleBar',
    'symbol',
    'flow',
    'pins',
    'folders',
    'group',
    'swatches',
    'inks',
    'from',
    'to',
    'locked',
    'tag',
    'layerName',
  ]
  function snapshot(o) {
    const keep = { ...o }
    for (const k of nonprinting) delete keep[k]
    if (o.chart) {
      keep.chart = { ...o.chart }
      for (const k of ['link', 'imageResult', 'results']) delete keep.chart[k]
    }
    return keep
  }
  function validate(v, validatePage) {
    ok(v && typeof v === 'object', 'Choose the detail source and appearance.')
    const s = settings(v)
    if (v.frozen != null) {
      const rows = v.frozen
      ok(
        v.ids == null &&
          Array.isArray(rows) &&
          rows.length <= 128 &&
          rows.every((o) => o && o.kind !== 'inset' && !o.inset && !o.hidden && o.opacity !== 0),
        'Keep only visible source layers in the detached inset.',
      )
      ok(Array.isArray(v.origin) && v.origin.length === 4, 'Missing detached source bounds.')
      const origin = v.origin.map((x, i) => value(x, i < 2 ? -200000 : 0, 300000, 'source bounds'))
      const frozen = validatePage({ name: 'Detail', w: 1000, h: 1000, things: rows.map(snapshot) }).things
      return { ...s, origin, frozen }
    }
    return { ...s, ids: checkSources(v.ids) }
  }
  function checkPage(things) {
    const list = things.filter((o) => o.kind === 'inset')
    if (!list.length) return
    const layers = new Map(things.map((o) => [o.id, o]))
    let total = 0,
      size = 0
    ok(list.length <= 64, 'Use up to 64 magnified views on one page.')
    for (const o of list) {
      const a = o.inset
      ok(a && o.w > 0 && o.h > 0, 'Choose an inset with a positive width and height.')
      const rows = a.frozen || a.ids.map((k) => layers.get(k))
      total += rows.length
      for (const l of rows) {
        ok(
          l && l.kind !== 'inset',
          'Choose original artwork from the current page. An inset cannot contain another inset.',
        )
        size += (l.src?.length || 0) + (l.d?.length || 0)
        for (const p of l.appearance?.paints || [])
          size += (p.source?.src?.length || 0) + (p.source?.d?.length || 0)
      }
    }
    ok(total <= 2500 && size <= 160 * 1024 * 1024, 'Choose fewer or smaller inset sources on this page.')
  }
  function layers(v, things) {
    if (v.frozen) return LayerClips.bind(v.frozen)
    const set = new Set(v.ids)
    return LayerClips.bind(things).filter((o) => o.kind !== 'inset' && set.has(o.id))
  }
  function bind(things) {
    things = LayerClips.bind(things)
    if (!things.some((o) => o.inset && !o.insetDrawing)) return things
    return things.map((o) =>
      o.inset && !o.insetDrawing
        ? { ...o, insetDrawing: { layers: layers(o.inset, things), x: o.x, y: o.y } }
        : o,
    )
  }
  const artwork = (things) =>
    TilePaint.artwork(
      FigureTables.artwork(
        Diagrams.artwork(
          LayerClips.artwork(
            things.flatMap((o) => o.insetDrawing?.layers || o.inset?.frozen || [o]),
          ).flatMap((o) => o.motif?.things || [o]),
        ),
      ),
    )
  function frame(rows) {
    if (!rows.length) return { x: 0, y: 0, w: 1, h: 1 }
    const b = G.box(rows)
    for (const [a, s] of [
      ['x', 'w'],
      ['y', 'h'],
    ])
      if (b[s] < 0.01) {
        b[a] -= 0.5
        b[s] = 1
      }
    return b
  }
  function detach(o, things) {
    const v = o.inset
    if (!v || v.frozen) return
    const sources = layers(v, things),
      b = frame(sources)
    const frozen = LayerClips.selection(
      things,
      sources.filter((l) => !l.hidden && l.opacity !== 0 && !l.maskLayer),
    )
      .filter((l) => !l.hidden && l.opacity !== 0)
      .map(snapshot)
    LayerClips.releaseMissing(frozen)
    o.inset = {
      ...settings(v),
      origin: [b.x, b.y, b.w, b.h],
      frozen: structuredClone(frozen),
    }
    delete o.insetDrawing
  }
  // Preserve the last visible view when deleting a source or taking only
  // the detail to another page. Unrelated source edits remain live.
  function preserve(things, prior) {
    if (!things.some((o) => o.inset?.ids)) return 0
    const ids = new Set(things.filter((o) => o.kind !== 'inset').map((o) => o.id))
    let changed = 0
    for (const o of things)
      if (o.inset?.ids?.some((id) => !ids.has(id))) {
        if (!prior || layers(o.inset, prior).length !== o.inset.ids.length) continue
        detach(o, prior)
        changed++
      }
    return changed
  }
  function remap(things, ids) {
    for (const o of things) if (o.inset?.ids) o.inset.ids = o.inset.ids.map((k) => ids.get(k) || k)
  }
  const readable = (v) => {
    const { frozen, origin, ...s } = v
    return { ...s, linked: !!v.ids, layers: frozen?.length ?? v.ids.length }
  }
  function focus(v, b, w, h) {
    const [u, t, a, c] = v.region
    const area = { x: b.x + b.w * u, y: b.y + b.h * t, w: b.w * a, h: b.h * c }
    if (v.fit === 'cover' && w > 0 && h > 0) {
      const scale = Math.max(w / area.w, h / area.h)
      area.x += (area.w - w / scale) / 2
      area.y += (area.h - h / scale) / 2
      area.w = w / scale
      area.h = h / scale
    }
    return area
  }
  function calibration(rows, f) {
    const img = rows.filter((l) => l.kind === 'image' && !l.hidden && l.opacity !== 0)
    if (img.length !== 1) return
    const o = img[0],
      m = ScaleMarks.visible(o, o.rot || 0)
    if (!m || o.skew || o.plane || !o.w || !o.h) return
    const x = m.width / o.w,
      y = m.height / o.h
    const [c, s] = G.rotate(1, 0, o.picture ? 0 : o.rot || 0)
    const units = ScaleMarks.orientedUnits(m, c, s)
    if (!units) return
    return {
      width: f.w * Math.hypot(x * c, y * s),
      height: f.h * Math.hypot(y * c, x * s),
      ...units,
      source: 'inset',
    }
  }
  function plan(o, things = []) {
    const v = o.inset,
      p = o.insetDrawing
    const all = p?.layers || layers(v, things),
      items = all.filter((l) => !l.hidden && !l.maskLayer && l.opacity !== 0)
    const [x, y, w, h] = v.origin || []
    const b = v.frozen ? { x, y, w: Math.max(0.01, w), h: Math.max(0.01, h) } : frame(all)
    const f = focus(v, b, o.w, o.h),
      sx = o.w / f.w,
      sy = o.h / f.h
    const m = calibration(items, f)
    const scale = { w: o.w, h: o.h, metric: m, scaleBar: v.bar }
    const bar =
      v.barUnit && m && ScaleMarks.axisUnit(m, v.bar?.axis) !== v.barUnit
        ? { warning: 'Image units changed. Check the inset bar length.' }
        : ScaleMarks.plan(scale, v.bar, v.shape)
    const warning = !items.length ? 'All inset sources are hidden or missing.' : bar?.warning
    const caption = [
      v.caption,
      v.ratio
        ? +sx.toPrecision(3) +
          '×' +
          (Math.abs(sx / sy - 1) > 0.0001 ? ' / ' + +sy.toPrecision(3) + '×' : '')
        : '',
    ]
      .filter(Boolean)
      .join(' · ')
    return { b, f, sx, sy, items, bar, scale, caption, warning, x: p?.x ?? o.x, y: p?.y ?? o.y }
  }
  function report(o, things) {
    const { b, f, sx, sy, bar, scale, caption, warning } = plan(o, things)
    return {
      id: o.id,
      ...readable(o.inset),
      bounds: b,
      focus: f,
      magnification: [sx, sy],
      calibration: scale.metric,
      mark: bar,
      display: caption,
      warning,
    }
  }
  function create(d, sources, a = {}, id = crypto.randomUUID()) {
    const v = { ...settings(a.values), ids: checkSources(sources.map((o) => o.id)) }
    ok(
      !sources.some((o) => o.kind === 'inset') && sources.some((o) => !o.hidden && o.opacity !== 0),
      'Select visible original artwork to magnify.',
    )
    const b = frame(sources),
      ratio = (b.w * v.region[2]) / (b.h * v.region[3])
    const width = Math.min(d.w * 0.32, d.h * 0.45 * ratio)
    const w = value(a.w ?? (a.h ? a.h * ratio : Math.max(32, width)), 0.01, 50000, 'inset width')
    const h = value(
      a.h ?? Math.max(32, Math.min(a.w ? 50000 : d.h * 0.5, w / ratio)),
      0.01,
      50000,
      'inset height',
    )
    const fit = (x, n, size) => Math.max(0, Math.min(n - size, x))
    const gap = Math.min(d.w, d.h) * 0.04
    const x = b.x + b.w / 2 < d.w / 2 ? b.x + b.w + gap : b.x - w - gap
    const o = {
      kind: 'inset',
      id,
      x: a.x ?? fit(x, d.w, w),
      y: a.y ?? fit(b.y + (b.h - h) / 2, d.h, h),
      w,
      h,
      rot: a.rot ?? 0,
      opacity: 1,
      layerName: a.layerName || 'Magnified detail',
      inset: v,
    }
    if (v.bar && !v.barUnit) v.barUnit = ScaleMarks.axisUnit(plan(o, d.things).scale.metric, v.bar.axis)
    return o
  }
  function update(o, things, values = {}, ids) {
    ok(o.inset, 'Choose a magnified view.')
    const prior = o.inset
    const source = ids
      ? { ids: checkSources(ids) }
      : prior.frozen
        ? { origin: prior.origin, frozen: prior.frozen }
        : { ids: prior.ids }
    const v = settings({
      ...prior,
      ...values,
      ...(values.bar ? { bar: { ...prior.bar, ...values.bar } } : {}),
    })
    o.inset = { ...v, ...source }
    if (values.bar && values.barUnit == null)
      o.inset.barUnit = ScaleMarks.axisUnit(plan(o, things).scale.metric, o.inset.bar.axis)
    delete o.insetDrawing
    return o
  }
  // End each leader at the outline, even if the inset has been rotated.
  // Two leaders sample parallel rays from opposite sides, so they cannot cross.
  function edge(r, shape, dx, dy, side = 0) {
    const { w, h, rot = 0 } = r
    const gap = 0.32 * side * Math.min(w, h)
    const [u, v] = G.rotate(dx, dy, -rot)
    const inside = (t) => {
      const x = Math.abs(u * t - v * gap),
        y = Math.abs(v * t + u * gap),
        a = (2 * x) / w,
        b = (2 * y) / h
      if (a > 1 || b > 1) return false
      if (shape === 'oval') return a * a + b * b <= 1
      if (shape === 'diamond') return a + b <= 1
      if (shape === 'hex') return 2 * a + b <= 2
      if (shape === 'round') {
        const k = Math.min(w, h) * 0.18
        return Math.hypot(Math.max(0, x - w / 2 + k), Math.max(0, y - h / 2 + k)) <= k
      }
      return true
    }
    let lo = 0,
      hi = Math.hypot(w, h)
    for (let j = 0; j < 28; j++) {
      const t = (lo + hi) / 2
      if (inside(t)) lo = t
      else hi = t
    }
    return [r.x + w / 2 + dx * lo - dy * gap, r.y + h / 2 + dy * lo + dx * gap]
  }
  function connectors(f, t, v) {
    if (v.connector === 'none' || !v.weight || !v.locator || !v.ids) return []
    const x = f.x + f.w / 2,
      y = f.y + f.h / 2,
      u = t.x + t.w / 2,
      w = t.y + t.h / 2
    const d = Math.hypot(u - x, w - y)
    if (d < 1e-8) return []
    const dx = (u - x) / d,
      dy = (w - y) / d
    const radial = (side = 0, a = dx, b = dy) => [
      edge(f, v.shape, a, b, side),
      edge(t, v.shape, -a, -b, -side),
    ]
    const separate = ([a, b]) => (b[0] - a[0]) * dx + (b[1] - a[1]) * dy > 0.01
    if (!separate(radial())) return []
    if (v.connector === 'elbow') {
      const h = Math.abs(dx) > Math.abs(dy)
      const [a, b] = radial(0, h ? Math.sign(dx) : 0, h ? 0 : Math.sign(dy))
      const i = h ? 0 : 1,
        mid = (a[i] + b[i]) / 2
      if ((b[i] - a[i]) * (h ? dx : dy) > 0)
        return [[a, h ? [mid, y] : [x, mid], h ? [mid, w] : [u, mid], b]]
    }
    return (v.connector === 'pair' ? [radial(-1), radial(1)] : [radial()]).filter(separate)
  }
  function draw(o, svgThing, contour, token) {
    const v = o.inset,
      { w, h } = o,
      { f, items, sx, sy, scale, caption, warning, x, y } = plan(o)
    if (!items.length || !w || !h) return ''
    const group = (t, b) => '<g transform="' + t + '">' + b + '</g>'
    const box = contour(v, w, h)
    const pen =
      'fill="none" stroke="' + v.stroke + '" stroke-linejoin="round" stroke-width="' + v.weight + '"'
    const dash = v.dashed ? ' stroke-dasharray="' + v.weight * 3 + ' ' + v.weight * 2 + '"' : ''
    const t = { x, y, w, h, rot: o.rot || 0 }
    const paths = connectors(f, t, v)
      .map((p) => '<polyline points="' + p.map((a) => a.join(',')).join(' ') + '"/>')
      .join('')
    const locator =
      v.locator && v.ids && v.weight
        ? group(
            'rotate(' + -t.rot + ' ' + w / 2 + ' ' + h / 2 + ') translate(' + -x + ' ' + -y + ')',
            '<g pointer-events="none" ' +
              pen +
              dash +
              '>' +
              paths +
              group('translate(' + f.x + ' ' + f.y + ')', contour(v, f.w, f.h)) +
              '</g>',
          )
        : ''
    // The original scale bar is excluded. It belongs to the source view.
    const content = items.map((l) => svgThing({ ...l, scaleBar: undefined }, false)).join('')
    const flip =
      'translate(' +
      (o.flip ? w : 0) +
      ' ' +
      (o.flipY ? h : 0) +
      ') scale(' +
      (o.flip ? -sx : sx) +
      ' ' +
      (o.flipY ? -sy : sy) +
      ') translate(' +
      -f.x +
      ' ' +
      -f.y +
      ')'
    const title = captionDrawing(caption, v, w, h)
    const mark = warning ? '' : ScaleMarks.draw(scale, v.bar, v.shape)
    return (
      locator +
      '<defs><clipPath id="' +
      token +
      '">' +
      box +
      '</clipPath></defs>' +
      '<g clip-path="url(#' +
      token +
      ')" style="isolation:isolate">' +
      '<rect width="' +
      w +
      '" height="' +
      h +
      '" fill="' +
      v.back +
      '"/>' +
      group(flip, content) +
      mark +
      title +
      '</g>' +
      (v.weight ? '<g ' + pen + '>' + box + '</g>' : '')
    )
  }
  function captionDrawing(text, v, w, h) {
    if (!text) return ''
    const label = text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    const ratio = v.shape === 'diamond' ? 0.46 : ['hex', 'oval'].includes(v.shape) ? 0.62 : 0.83
    const fs = Math.min(v.fs, h * 0.16, (w * ratio) / (text.length * 0.68 + 1.6))
    const pos =
      v.position === 'auto' ? (v.bar?.axis === 'x' && v.bar?.side === 'start' ? 'bc' : 'tc') : v.position
    const y = h * ((1 - ratio) / 2) + (pos[0] === 'b' ? h * ratio - 1.6 * fs : 0)
    const span = fs * (text.length * 0.67 + 1.5)
    const shift = (ratio * w - span) / 2
    const x = w / 2 + (pos[1] === 'l' ? -shift : pos[1] === 'r' ? shift : 0)
    const rgb = v.stroke
      .slice(1)
      .match(/../g)
      .map((s) => parseInt(s, 16))
    const color = (rgb[0] * 299 + rgb[1] * 587 + rgb[2] * 114) / 1000 > 156 ? '#101b31' : '#ffffff'
    return (
      '<rect x="' +
      (x - span / 2) +
      '" y="' +
      y +
      '" width="' +
      span +
      '" height="' +
      fs * 1.6 +
      '" rx="' +
      fs * 0.3 +
      '" fill="' +
      v.stroke +
      '"/><text x="' +
      x +
      '" y="' +
      (y + 1.14 * fs) +
      '" font-size="' +
      fs +
      '" font-family="Arial, sans-serif" font-weight="600" text-anchor="middle" fill="' +
      color +
      '">' +
      label +
      '</text>'
    )
  }
  const guide = () => ({
    actions: ['create', 'update', 'detach', 'source', 'link', 'fit'],
    fields,
    defaults,
    shapes,
    connectors: modes,
    instructions:
      'Select 1–128 original source layers and create a linked magnified view. Choose the top-left corner and size in page px. Set values.region [left,top,width,height] as fractions of the source bounds. cover keeps proportions, cropping the longest side around the center. stretch fills both dimensions independently. ratio displays magnification relative to the source on the page. position controls the caption (auto, tl, tc, tr, bl, bc or br for top/bottom and left/center/right). values.bar uses scaleBar settings, or null to remove. Requires one visible calibrated image. The original source bar is never duplicated.',
    editing:
      'Use update with values, fit to match the source window aspect, source to select the originals, detach to capture a visible snapshot, link with sources to reconnect a new selection. Missing originals detach the affected inset. inspect_figure reports focus in page pixels, magnification, current calibration and warnings.',
    example: {
      op: 'inset',
      ids: ['panel'],
      as: 'zoom',
      options: {
        x: 650,
        y: 40,
        w: 260,
        h: 260,
        values: {
          region: [0.1, 0.2, 0.3, 0.3],
          shape: 'oval',
          stroke: '#273052',
          connector: 'pair',
          ratio: true,
        },
      },
    },
  })
  return {
    defaults,
    shapes,
    modes,
    fields,
    settings,
    validate,
    checkPage,
    layers,
    frame,
    bind,
    artwork,
    detach,
    preserve,
    remap,
    readable,
    focus,
    plan,
    report,
    create,
    update,
    connectors,
    draw,
    guide,
  }
})()
