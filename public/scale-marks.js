// An image's physical field is independent of page pixels, print DPI and
// display resampling. Store the full field, then apply the live crop at draw time.
const ScaleMarks = (() => {
  const ok = (b, m) => {
    if (!b) throw Error(m)
  }
  const unit = (v) => {
    ok(
      typeof v === 'string' && v.trim() && v.length <= 24 && !/[<>\"'&\0-\x1f]/.test(v),
      'Choose a short measurement unit.',
    )
    return v.trim() === 'pixel' ? 'px' : v.trim()
  }
  const n = (v, lo, hi, label) => {
    ok(Number.isFinite(v) && v >= lo && v <= hi, 'Check ' + label + ' (' + lo + ' to ' + hi + ').')
    return v
  }
  const ink = (v) => {
    ok(typeof v === 'string' && /^#[a-f\d]{6}$/i.test(v), 'Use a six-digit scale bar color.')
    return v
  }
  const metric = (v) => {
    ok(v && typeof v === 'object', 'Calibrate this image first.')
    const m = {
      width: n(v.width, 1e-15, 1e21, 'field width'),
      height: n(v.height, 1e-15, 1e21, 'field height'),
      unit: unit(v.unit),
      source: v.source === 'lab' ? 'lab' : 'manual',
    }
    if (v.unitY != null && unit(v.unitY) !== m.unit) m.unitY = unit(v.unitY)
    if (v.columns != null || v.rows != null) {
      m.columns = n(v.columns, 1, 1e8, 'source columns')
      m.rows = n(v.rows, 1, 1e8, 'source rows')
      ok(Number.isInteger(m.columns) && Number.isInteger(m.rows), 'Use whole numbers for source pixels.')
    }
    return m
  }
  const axisUnit = (m, axis = 'x') => (axis === 'y' && m?.unitY) || m?.unit
  // A tilted line cannot combine distance with duration or angle. At a
  // quarter turn each edge lies on the other axis, so swap the units.
  function orientedUnits(m, c, s) {
    if (!m?.unitY) return { unit: m?.unit }
    if (Math.abs(s) < 1e-8) return { unit: m.unit, unitY: m.unitY }
    if (Math.abs(c) < 1e-8) return { unit: m.unitY, unitY: m.unit }
    return null
  }
  function fromLab(answer, recipe = {}) {
    const im = answer.images?.[answer.image],
      c = im?.calibration
    // A montage, projected volume or arbitrarily warped display has no
    // single planar physical scale. Let the author calibrate it explicitly.
    if (
      !c ||
      answer.volume ||
      answer.sequence ||
      recipe.presentation ||
      recipe.hideBase ||
      recipe.layers?.some((l) => l.kind === 'warp')
    )
      return {}
    const { x: columns, y: rows } = im.shape
    const a = im.scanAxes
    if (a && (a.x?.count !== columns || a.y?.count !== rows)) return {}
    try {
      return {
        metric: metric({
          columns,
          rows,
          width: columns * (a ? Math.abs(a.x.step) : c.pixel_width),
          height: rows * (a ? Math.abs(a.y.step) : c.pixel_height),
          unit: a?.x.unit ?? c.unit,
          unitY: a?.y.unit,
          source: 'lab',
        }),
      }
    } catch {
      return {}
    }
  }
  const defaults = {
    axis: 'x',
    length: 0,
    side: 'end',
    align: 'end',
    weight: 4,
    fs: 14,
    margin: 12,
    color: '#ffffff',
    back: '#172336',
    label: true,
    ticks: false,
  }
  const settings = (v) => {
    ok(v && typeof v === 'object' && !Array.isArray(v), 'Choose scale bar settings.')
    const a = { ...defaults, ...v }
    for (const k of Object.keys(a)) ok(Object.hasOwn(defaults, k), 'Unknown scale bar setting.')
    ok(
      ['x', 'y'].includes(a.axis) &&
        ['start', 'end'].includes(a.side) &&
        ['start', 'center', 'end'].includes(a.align),
      'Choose a scale bar position.',
    )
    ok(
      typeof a.label === 'boolean' && typeof a.ticks === 'boolean',
      'Choose whether to draw ticks and units.',
    )
    ink(a.color)
    if (a.back !== 'none') ink(a.back)
    n(a.length, 0, 1e21, 'bar length')
    n(a.fs, 4, 300, 'font size')
    n(a.weight, 0.25, 100, 'thickness')
    n(a.margin, 0, 5000, 'inset')
    return a
  }
  const choose = (total) => {
    const power = 10 ** Math.floor(Math.log10(total * 0.24))
    return +([5, 2, 1].find((v) => v * power <= total * 0.2400001) * power).toPrecision(8)
  }
  const human = (x) => String(+x.toPrecision(8))
  function visible(o, extraAngle = 0) {
    const m = o.metric
    if (!m) return null
    const fx = o.crop?.w ?? 1,
      fy = o.crop?.h ?? 1
    const base = {
      ...m,
      width: m.width * fx,
      height: m.height * fy,
      ...(m.columns ? { columns: m.columns * fx, rows: m.rows * fy } : {}),
    }
    return o.picture ? PictureFrames.field(o, base, extraAngle) : base
  }
  function plan(o, v = o.scaleBar, shape = o.picture?.shape ?? o.crop?.shape) {
    if (!v) return null
    const m = visible(o)
    if (!m && o.metric && o.picture)
      return {
        warning: o.metric.unitY
          ? 'Align the map with the frame axes and fill the frame to show a scale bar.'
          : 'Fill the picture frame with the calibrated image and remove any inner shape mask to show a scale bar.',
      }
    if (!m) return { warning: 'Calibrate the image before showing its scale.' }
    if (o.plane) return { warning: 'Return the image to a flat view to use a calibrated scale.' }
    if (o.skew) return { warning: 'Remove the image skew to show a calibrated scale.' }
    const vertical = v.axis === 'y',
      total = vertical ? m.height : m.width
    const w = vertical ? o.h : o.w,
      h = vertical ? o.w : o.h
    const usable =
      shape === 'oval'
        ? 0.695
        : shape === 'diamond'
          ? 0.49
          : shape === 'hex'
            ? 0.65
            : shape === 'round'
              ? 0.87
              : 1
    const length = v.length || choose(total * usable)
    const span = (length / total) * w,
      labelUnit = axisUnit(m, v.axis),
      text = human(length) + (labelUnit === '°' ? '' : ' ') + labelUnit
    if (!o.w || !o.h || span > usable * w * 0.97)
      return { warning: 'The bar exceeds the visible field. Use a shorter length or Auto.' }
    const pad = Math.min(v.margin, Math.max(0, (usable * w - span) / 2), h * 0.06)
    const fs = Math.min(v.fs, usable * h * 0.24, Math.max(0, (w * usable - 2 * pad) / (0.72 * text.length)))
    const thickness = Math.min(v.weight, h * 0.12)
    const textWidth = v.label ? text.length * fs * 0.7 : 0
    const outer = Math.max(span, textWidth)
    const edge = (1 - usable) / 2
    const x =
      v.align === 'center'
        ? w / 2
        : v.align === 'end'
          ? w * (1 - edge) - outer / 2 - pad
          : w * edge + outer / 2 + pad
    const y = v.side === 'end' ? h * (1 - edge) - pad - thickness / 2 : h * edge + pad + thickness / 2
    const dir = v.side === 'end' ? -1 : 1
    const labelY = y + dir * (thickness / 2 + fs * 0.85)
    return {
      text,
      length,
      unit: labelUnit,
      span,
      field: total,
      x,
      y,
      labelY,
      fs,
      weight: thickness,
      vertical,
      outer,
      dir,
    }
  }
  function draw(o, v = o.scaleBar, shape = o.picture?.shape ?? o.crop?.shape) {
    const p = plan(o, v, shape)
    if (!p || p.warning) return ''
    const { text, x, y, fs, span, labelY, vertical, weight, outer, dir } = p
    const shift = vertical ? ' transform="translate(' + o.w + ' 0) rotate(90)"' : ''
    const t = v.label ? fs * 1.52 : 0,
      pad = Math.min(5, v.margin, (vertical ? o.w : o.h) * 0.06, (vertical ? o.h : o.w) * 0.014)
    const start = x - span / 2,
      end = x + span / 2
    // Tick marks touch the bar endpoints without extending the measured
    // horizontal or vertical span. The label is always a separate SVG text.
    const rect = (x, y, w, h, fill, r = 0) =>
      '<rect x="' +
      x +
      '" y="' +
      y +
      '" width="' +
      w +
      '" height="' +
      h +
      '" rx="' +
      r +
      '" fill="' +
      fill +
      '"/>'
    const tick = Math.min(weight / 2, span / 4)
    return (
      '<g data-scale-unit="' +
      p.unit +
      '"' +
      shift +
      '>' +
      (v.back === 'none'
        ? ''
        : rect(
            x - outer / 2 - pad,
            y - weight / 2 - pad - (dir < 0 ? t : 0),
            outer + pad * 2,
            weight + t + 2 * pad,
            v.back,
            pad * 0.75,
          )) +
      rect(start, y - weight / 2, span, weight, v.color) +
      (v.ticks
        ? [start, end - tick].map((a) => rect(a, y - weight * 1.1, tick, 2.2 * weight, v.color)).join('')
        : '') +
      (v.label
        ? '<text x="' +
          x +
          '" y="' +
          (labelY + 0.35 * fs) +
          '" font-size="' +
          fs +
          '" font-family="Arial, sans-serif" font-weight="600" text-anchor="middle" fill="' +
          v.color +
          '">' +
          text +
          '</text>'
        : '') +
      '</g>'
    )
  }
  function apply(o, a) {
    ok(o.kind === 'image', 'Select a placed image for calibration.')
    if (a.clear) {
      delete o.scaleBar
      if (a.forget) delete o.metric
      return
    }
    if (a.field) {
      const f = a.field
      ok(f && typeof f === 'object', 'Choose the physical dimensions of the complete image.')
      const width = f.width,
        unit = f.unit
      if (f.unitY != null && f.unitY !== unit)
        ok(f.height != null, 'Enter the height for independently calibrated axes.')
      const ratio =
        o.metric && !o.metric.unitY
          ? o.metric.height / o.metric.width
          : o.picture
            ? 1 / PictureFrames.aspect({ ...o, crop: undefined })
            : (o.h * (o.crop?.w || 1)) / (o.w * (o.crop?.h || 1))
      o.metric = metric({
        width,
        height: f.height ?? width * ratio,
        unit,
        unitY: f.unitY,
        columns: f.columns,
        rows: f.rows,
        source: 'manual',
      })
    }
    ok(o.metric, 'Enter the physical size of the full image first.')
    if (a.display === false) {
      delete o.scaleBar
      return
    }
    o.scaleBar = settings({ ...o.scaleBar, ...a.values })
    const p = plan(o)
    if (p.warning) throw Error(p.warning)
  }
  const guide = () => ({
    defaults,
    instructions:
      'Set field:{width,height,unit} for the complete uncropped image. For axes with different units, also supply unitY and height. Otherwise height defaults to the current field aspect. Placing an Image Lab plane supplies the processed image calibration automatically. Use values for display. length:0 selects a 1, 2 or 5 × power of ten length. The mark follows the scale of the cropped view. No implicit unit conversions. display:false keeps calibration only. clear:true hides the mark. Add forget:true to remove calibration.',
    positions:
      'axis x is horizontal with side start (top) or end (bottom). For axis y, start is the right side and end is the left. align start, center or end positions the mark along the edge. weight, fs and margin are in page px. Use #rrggbb for color and back, or back none.',
    example: {
      op: 'scaleBar',
      ids: ['micrograph'],
      options: {
        field: { width: 91.2, height: 73, unit: 'µm' },
        values: { length: 20, align: 'start', ticks: true },
      },
    },
  })
  return { defaults, settings, fromLab, metric, axisUnit, orientedUnits, plan, draw, visible, apply, guide }
})()
