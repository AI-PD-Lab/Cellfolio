// A frame is a display transform. The full image, calibration and source
// layers remain unchanged. Rotation here moves the picture inside its border.
const PictureFrames = (() => {
  const check = (b, m) => {
    if (!b) throw Error(m)
  }
  const shapes = ['rect', 'round', 'oval', 'hex', 'diamond']
  const fits = ['cover', 'contain', 'stretch', 'fixed']
  const fields = [
    'shape',
    'fit',
    'angle',
    'zoom',
    'anchorX',
    'anchorY',
    'panX',
    'panY',
    'width',
    'border',
    'weight',
    'background',
  ]
  const payload = [
    'key',
    'src',
    'iconName',
    'resource',
    'pdbCode',
    'vector',
    'trace',
    'chemical',
    'imageLab',
    'metric',
    'scaleBar',
    'illustration',
    'hue',
    'parts',
    'partSets',
    'inkMap',
    'crop',
    'skew',
    'flip',
    'flipY',
  ]
  const empty = (o) => o.kind === 'rect' || o.kind === 'ellipse'
  const supported = (o) => !!o && (empty(o) || (['image', 'icon'].includes(o.kind) && !o.chemical))
  function validate(v = {}) {
    check(
      v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).every((k) => fields.includes(k)),
      'Check the picture frame settings.',
    )
    const result = { fit: v.fit ?? 'cover', shape: v.shape ?? 'rect' }
    check(shapes.includes(result.shape) && fits.includes(result.fit), 'Choose a frame shape and fit mode.')
    for (const [k, d, min, max] of [
      ['angle', 0, -360, 360],
      ['zoom', 1, 0.02, 100],
      ['anchorX', 0.5, 0, 1],
      ['anchorY', 0.5, 0, 1],
      ['panX', 0, -100, 100],
      ['panY', 0, -100, 100],
      ['width', 320, 0.001, 50000],
      ['weight', 2, 0.01, 200],
    ]) {
      result[k] = v[k] ?? d
      check(
        Number.isFinite(result[k]) && result[k] >= min && result[k] <= max,
        'Set ' + k + ' between ' + min + ' and ' + max + '.',
      )
    }
    for (const k of ['border', 'background']) {
      const color = v[k] ?? 'none'
      check(
        typeof color === 'string' && (color === 'none' || /^#[0-9a-f]{6}$/i.test(color)),
        'Choose a solid frame color or none.',
      )
      result[k] = color
    }
    return result
  }
  function aspect(o, library) {
    const ref = library?.get?.(o.key) ?? library?.[o.key] ?? (typeof byId !== 'undefined' && byId[o.key])
    const bitmap =
      !ref && !o.vector && !o.trace && typeof Preflight !== 'undefined' ? Preflight.header(o.src) : null
    const width =
      ref?.w || o.vector?.w || (o.trace || o.key ? 256 : 0) || bitmap?.[0] || o.metric?.columns || o.w
    const height =
      ref?.h || o.vector?.h || (o.trace || o.key ? 256 : 0) || bitmap?.[1] || o.metric?.rows || o.h
    return Math.max(0.00001, Math.min(1e5, (width * (o.crop?.w ?? 1)) / (height * (o.crop?.h ?? 1))))
  }
  function placement(o, opts = o.picture, library) {
    const f = validate(opts),
      { w, h } = o
    const rad = (f.angle * Math.PI) / 180,
      cos = Math.cos(rad),
      sin = Math.sin(rad)
    const c = Math.abs(cos),
      s = Math.abs(sin),
      ratio = aspect(o, library)
    const projectW = w * c + h * s,
      projectH = w * s + h * c
    let width, height
    if (f.fit === 'stretch') {
      width = w
      height = h
    } else {
      const k =
        f.fit === 'cover'
          ? Math.max(projectW / ratio, projectH)
          : f.fit === 'contain'
            ? Math.min(w / (c * ratio + s), h / (s * ratio + c))
            : f.width / ratio
      width = k * ratio
      height = k
    }
    width *= f.zoom
    height *= f.zoom
    let x, y
    if (f.fit === 'cover') {
      const u = (projectW - width) * (f.anchorX - 0.5),
        v = (projectH - height) * (f.anchorY - 0.5)
      x = u * cos - v * sin
      y = u * sin + v * cos
    } else {
      x = (w - width * c - height * s) * (f.anchorX - 0.5)
      y = (h - height * c - width * s) * (f.anchorY - 0.5)
    }
    x += f.panX * w
    y += f.panY * h
    const covers =
      width + 1e-6 >= projectW + 2 * Math.abs(x * cos + y * sin) &&
      height + 1e-6 >= projectH + 2 * Math.abs(-x * sin + y * cos)
    const visible =
      w + 1e-6 >= width * c + height * s + 2 * Math.abs(x) &&
      h + 1e-6 >= height * c + width * s + 2 * Math.abs(y)
    return { cx: x + w / 2, cy: y + h / 2, width, height, cos, sin, angle: f.angle, covers, visible }
  }
  function field(o, m, extraAngle = 0) {
    const t = placement(o)
    // An overview with margins is not a calibrated image across the full
    // drawing. Keep the calibration but withhold its bar until it is covered.
    if (!t.covers || (o.crop && o.crop.shape !== 'rect')) return null
    const widthPerUnit = m.width / t.width,
      heightPerUnit = m.height / t.height
    const rad = ((t.angle + extraAngle) * Math.PI) / 180
    const c = Math.cos(rad),
      s = Math.sin(rad)
    const units = ScaleMarks.orientedUnits(m, c, s)
    if (!units) return null
    const edge = (x, y) => [o.w * Math.hypot(x * c, y * s), o.h * Math.hypot(x * s, y * c)]
    const [width, height] = edge(widthPerUnit, heightPerUnit)
    const [columns, rows] = m.columns ? edge(m.columns / t.width, m.rows / t.height) : []
    return { ...m, ...units, width, height, ...(columns ? { columns, rows } : {}) }
  }
  function initial(o) {
    const rect = empty(o)
    return validate({
      width: o.w,
      shape: o.kind === 'ellipse' ? 'oval' : o.radius > 0 ? 'round' : 'rect',
      ...(rect
        ? {
            border: o.stroke || 'none',
            weight: o.weight || 2,
            background: o.noFill ? 'none' : o.color || 'none',
          }
        : {}),
    })
  }
  function draw(o, body, edit, contour, token) {
    const f = validate(o.picture),
      outline = contour(f, o.w, o.h)
    let art = ''
    if (empty(o)) {
      if (edit) {
        art =
          '<rect width="' +
          o.w +
          '" height="' +
          o.h +
          '" fill="#f1effa"/>' +
          '<path d="M0 0L' +
          o.w +
          ' ' +
          o.h +
          'M0 ' +
          o.h +
          'L' +
          o.w +
          ' 0" fill="none" stroke="#b3a5db" stroke-width="1.5"/>'
      }
    } else {
      const t = placement(o, f)
      art =
        '<g transform="translate(' +
        t.cx +
        ' ' +
        t.cy +
        ') rotate(' +
        t.angle +
        ') scale(' +
        t.width / o.w +
        ' ' +
        t.height / o.h +
        ') translate(' +
        -o.w / 2 +
        ' ' +
        -o.h / 2 +
        ')">' +
        body +
        '</g>'
    }
    return (
      '<defs><clipPath id="' +
      token +
      '">' +
      outline +
      '</clipPath></defs>' +
      (f.background === 'none' ? '' : '<g fill="' + f.background + '">' + outline + '</g>') +
      '<g clip-path="url(#' +
      token +
      ')">' +
      art +
      '</g>' +
      (f.border === 'none'
        ? ''
        : '<g fill="none" stroke="' + f.border + '" stroke-width="' + f.weight + '">' + outline + '</g>')
    )
  }
  function release(o, library) {
    if (!empty(o)) {
      const t = placement(o, o.picture, library),
        a = ((o.rot || 0) * Math.PI) / 180
      const x = t.cx - o.w / 2,
        y = t.cy - o.h / 2
      o.x += o.w / 2 + x * Math.cos(a) - y * Math.sin(a) - t.width / 2
      o.y += o.h / 2 + x * Math.sin(a) + y * Math.cos(a) - t.height / 2
      o.w = t.width
      o.h = t.height
      o.rot = ((o.rot || 0) + t.angle) % 360
    } else {
      const f = o.picture
      o.kind = f.shape === 'oval' ? 'ellipse' : 'rect'
      o.noFill = f.background === 'none'
      if (!o.noFill) o.color = f.background
      if (f.border === 'none') delete o.stroke
      else {
        o.stroke = f.border
        o.weight = f.weight
      }
    }
    delete o.picture
  }
  function changeSource(doc, o, source, detach = false, dependents) {
    check(!o.field, 'Detach the data field before replacing its artwork.')
    check(!o.symbol, 'Detach this symbol before replacing its artwork.')
    check(!source || (supported(source) && !empty(source)), 'Choose a picture or library icon.')
    const links =
      dependents ??
      [
        ...(doc.sheets || []),
        ...Artboards.items(doc)
          .map((v) => v.chart)
          .filter(Boolean),
      ].filter((v) => v.imageResult?.image === o.id)
    check(
      !links.length || detach === true,
      'Measurements depend on this image. Detach their results explicitly to replace it.',
    )
    for (const value of links) delete value.imageResult
    for (const k of payload) delete o[k]
    if (source) {
      o.kind = source.kind
      for (const k of payload) if (source[k] != null) o[k] = structuredClone(source[k])
      for (const k of ['noFill', 'color', 'stroke', 'weight', 'gradient', 'radius']) delete o[k]
    } else {
      o.kind = 'rect'
      o.noFill = true
    }
  }
  function apply(doc, o, options, library) {
    check(supported(o) && !o.locked, 'Choose an unlocked photo, icon, rectangle or ellipse.')
    const action = options.action || 'set'
    check(
      ['set', 'new', 'replace', 'empty', 'release', 'reset'].includes(action),
      'Choose a picture frame action.',
    )
    if (action === 'release') {
      check(o.picture, 'Choose a picture frame first.')
      release(o, library)
      return
    }
    const base = action === 'reset' || !o.picture ? initial(o) : o.picture
    if (action === 'replace' || action === 'empty') {
      check(action === 'empty' || options.source, 'Choose a replacement picture.')
      changeSource(doc, o, action === 'empty' ? null : options.source, options.detach)
    }
    o.picture = validate({ ...base, ...options.values })
    if (empty(o)) o.noFill = true
  }
  function guide() {
    return {
      shapes,
      fits,
      fields,
      usage:
        'Use new to add an empty frame. Use set on an image, icon, rectangle or ellipse. Use replace with a library key or a source layer ID to copy that picture. Use empty to remove content, release to remove the frame, or reset to center it. Replacing a measured image requires detach:true, keeping the previous readings as independent data.',
      placement:
        'cover fills the shape. contain fits the whole image. stretch changes proportions. fixed uses width in page pixels. zoom is a multiplier. angle rotates the picture in degrees. anchorX/Y are 0 to 1. panX/Y are signed fractions of the frame. border and background take #rrggbb or none.',
      example: {
        op: 'pictureFrame',
        ids: ['micrograph'],
        options: {
          action: 'set',
          values: { fit: 'cover', shape: 'round', zoom: 1.15, anchorX: 0.5, anchorY: 0.25 },
        },
      },
    }
  }
  return {
    fields,
    shapes,
    fits,
    empty,
    supported,
    validate,
    initial,
    aspect,
    placement,
    field,
    draw,
    apply,
    changeSource,
    guide,
  }
})()
