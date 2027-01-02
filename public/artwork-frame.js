// An icon frame is stored in fractions of the original SVG viewBox. Shape
// coordinates, slot numbers and local transforms remain in the source space.
const ArtworkFrame = (() => {
  const initial = Object.freeze({ x: 0, y: 0, w: 1, h: 1 })
  const x2 = (b) => b.x + b.w,
    y2 = (b) => b.y + b.h
  const check = (v, m) => {
    if (!v) throw Error(m)
  }
  const good = (b) => !!b && [b.x, b.y, b.w, b.h].every(Number.isFinite) && b.w > 0 && b.h > 0
  const eligible = (o) =>
    !!o &&
    ['icon', 'image'].includes(o.kind) &&
    !!(o.key || o.trace || o.vector) &&
    !o.picture &&
    !o.chemical &&
    !o.duplex &&
    !o.ribbon
  function validate(b) {
    check(
      good(b) && b.x >= -32 && b.y >= -32 && x2(b) <= 33 && y2(b) <= 33 && Math.min(b.w, b.h) >= 0.0001,
      'Use a positive artwork frame within 32 original widths and heights of the icon.',
    )
    const { x, y, w, h } = b
    return { x, y, w, h }
  }
  function absolute(box, f = initial) {
    return { x: box.x + f.x * box.w, y: box.y + f.y * box.h, w: f.w * box.w, h: f.h * box.h }
  }
  function fractions(box, b) {
    return { x: (b.x - box.x) / box.w, y: (b.y - box.y) / box.h, w: b.w / box.w, h: b.h / box.h }
  }
  function sourceBox(source) {
    const head = source.match(/<svg\b[^>]*>/i)?.[0] || ''
    const view = head.match(/\sviewBox\s*=\s*["']([^"']+)/i)?.[1]
    const [x, y, w, h] = view
      ? view
          .trim()
          .split(/[ ,\s]+/)
          .map(Number)
      : [
          0,
          0,
          ...['width', 'height'].map((key) =>
            parseFloat(head.match(new RegExp('\\s' + key + '\\s*=\\s*["\\x27]([^"\\x27]+)'))?.[1]),
          ),
        ]
    const box = { x, y, w, h }
    check(good(box), 'Missing source dimensions for the icon.')
    return box
  }
  function markup(source, f) {
    if (!f) return source
    const { x, y, w, h } = absolute(sourceBox(source), f)
    return source.replace(
      /<svg\b[^>]*>/i,
      (tag) =>
        tag
          .replace(/\s(?:viewBox|width|height|preserveAspectRatio)\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
          .slice(0, -1) +
        ' width="' +
        w +
        '" height="' +
        h +
        '" viewBox="' +
        [x, y, w, h].join(' ') +
        '" preserveAspectRatio="none">',
    )
  }
  function inside(f, b, t = 0) {
    return !!b && b.x >= f.x - t && b.y >= f.y - t && x2(b) <= x2(f) + t && y2(b) <= y2(f) + t
  }
  function fit(previous, mode, padding, measurement) {
    if (mode === 'original') return { ...initial }
    if (mode && typeof mode === 'object') return validate(mode)
    check(
      mode === 'fit' || mode === 'expand',
      'Choose fit, expand, original or a frame with x, y, w and h.',
    )
    check(
      Number.isFinite(padding) && padding >= 0 && padding <= 50,
      'Use 0–50% padding around the artwork.',
    )
    const { source, ink } = measurement
    check(good(source) && good(ink), 'Choose artwork with visible parts to fit.')
    const pad = (Math.max(ink.w, ink.h) * padding) / 100
    const b = fractions(source, { x: ink.x - pad, y: ink.y - pad, w: ink.w + 2 * pad, h: ink.h + 2 * pad })
    if (mode === 'fit') return validate(b)
    const f = previous || initial,
      x = Math.min(f.x, b.x),
      y = Math.min(f.y, b.y)
    return validate({ x, y, w: Math.max(x2(f), x2(b)) - x, h: Math.max(y2(f), y2(b)) - y })
  }
  function describe(o, { source, ink, estimated, preservedSource }) {
    const frame = o.artFrame || initial
    const visible = good(ink)
    return {
      frame,
      source,
      ...(estimated ? { estimated: true } : {}),
      ...(preservedSource ? { preservedSource: true } : {}),
      ink: visible ? ink : null,
      overflow: visible && !inside(frame, fractions(source, ink), 0.00001),
    }
  }
  function state(o, f, keepSize = false) {
    check(eligible(o), 'Select a single icon or a converted vector image to adjust its frame.')
    f = validate(f)
    const full = f.x === 0 && f.y === 0 && f.w === 1 && f.h === 1
    const result = { artFrame: full ? undefined : f }
    check(typeof keepSize === 'boolean', 'Choose whether to keep the size on the page.')
    if (keepSize) return result
    check(!o.crop, 'Clear the crop or use keepSize to preserve its outline.')
    const old = o.artFrame || initial
    const u = o.w / old.w,
      v = o.h / old.h
    const w = f.w * u,
      h = f.h * v
    const tx = (f.x - old.x + (f.w - old.w) / 2) * u * (o.flip ? -1 : 1)
    const ty = (f.y - old.y + (f.h - old.h) / 2) * v * (o.flipY ? -1 : 1)
    // Skew operates around the vertical midpoint, before plane and rotation.
    const [dx, dy] = PlaneStudio.centerOffset(o, [tx + Math.tan(((o.skew || 0) * Math.PI) / 180) * ty, ty])
    const x = o.x + (o.w - w) / 2 + dx,
      y = o.y + (o.h - h) / 2 + dy
    check(
      [x, y, w, h].every((z) => Number.isFinite(z) && Math.abs(z) <= 50000) && Math.min(w, h) >= 0.01,
      'The frame would exceed page limits. Try less padding or keep the current size.',
    )
    return { ...result, x, y, w, h }
  }
  function apply(o, f, keepSize) {
    Object.assign(o, state(o, f, keepSize))
    if (!o.artFrame) delete o.artFrame
  }
  function edit(o, a, getMeasurement) {
    if (a.frame == null) {
      check(a.padding == null && a.keepSize == null, 'Choose a frame first.')
      return
    }
    check(eligible(o), 'Choose an icon or a vector image for the frame.')
    const auto = ['fit', 'expand'].includes(a.frame)
    check(auto || a.padding == null, 'Padding is available for fit and expand.')
    const f = fit(o.artFrame, a.frame, a.padding ?? 2, auto ? getMeasurement() : null)
    apply(o, f, a.keepSize ?? false)
  }
  // Shared measurement for the parts editor and browser transactions. Include
  // the transformed stroke width even where getBBox ignores the stroke option.
  function bounds(svg, nodes) {
    const matrix = svg.getScreenCTM()
    if (!matrix) return null
    const inv = DOMMatrix.fromMatrix(matrix).inverse()
    let x = Infinity,
      y = Infinity,
      r = -Infinity,
      b = -Infinity
    for (const n of nodes) {
      const m = n.getScreenCTM()
      if (!m) continue
      const style = getComputedStyle(n)
      if (style.display === 'none' || style.visibility === 'hidden' || +style.opacity === 0) continue
      let hidden = false
      for (let g = n.parentElement; g && g !== svg; g = g.parentElement) {
        const cs = getComputedStyle(g)
        if (cs.display === 'none' || +cs.opacity === 0) {
          hidden = true
          break
        }
      }
      if (hidden) continue
      const t = inv.multiply(m),
        box = n.getBBox()
      const s =
        style.stroke !== 'none' && +style.strokeOpacity !== 0 ? (parseFloat(style.strokeWidth) || 0) / 2 : 0
      if (
        !s &&
        (style.fill === 'none' || +style.fillOpacity === 0 || !(box.width && box.height)) &&
        !['image', 'use'].includes(n.localName)
      )
        continue
      const dx = s * Math.hypot(t.a, t.c),
        dy = s * Math.hypot(t.b, t.d)
      for (const u of [box.x, box.x + box.width])
        for (const v of [box.y, box.y + box.height]) {
          const p = t.transformPoint({ x: u, y: v })
          x = Math.min(x, p.x - dx)
          y = Math.min(y, p.y - dy)
          r = Math.max(r, p.x + dx)
          b = Math.max(b, p.y + dy)
        }
    }
    return isFinite(x + y + r + b) ? { x, y, w: r - x, h: b - y } : null
  }
  function sanitize(svg) {
    svg.querySelectorAll('script,foreignObject,animate,animateTransform,set').forEach((n) => n.remove())
    for (const n of [svg, ...svg.querySelectorAll('*')]) {
      for (const a of [...n.attributes]) {
        if (
          /^on/i.test(a.localName) ||
          (a.localName === 'href' && !/^(#|data:image\/(png|jpeg|webp);base64,)/i.test(a.value))
        )
          n.removeAttributeNode(a)
      }
    }
    return svg
  }
  function browserMeasure(o) {
    check(
      typeof document !== 'undefined' && typeof partSource === 'function',
      'Open the icon editor to fit this drawing.',
    )
    const raw = partMarkup(partSource(o), o.parts, true)
    const source = sourceBox(raw)
    const host = document.createElement('div')
    host.style.cssText =
      'position:fixed;top:0;left:0;opacity:0;width:256px;height:256px;pointer-events:none;overflow:hidden'
    const svg = sanitize(
      document.importNode(new DOMParser().parseFromString(raw, 'image/svg+xml').documentElement, true),
    )
    host.attachShadow({ mode: 'closed' }).append(svg)
    document.body.append(host)
    try {
      return { source, ink: bounds(svg, svg.querySelectorAll('[data-slot]')) }
    } finally {
      host.remove()
    }
  }
  return {
    initial,
    eligible,
    validate,
    absolute,
    fractions,
    sourceBox,
    markup,
    inside,
    describe,
    fit,
    state,
    apply,
    edit,
    bounds,
    sanitize,
    browserMeasure,
  }
})()
