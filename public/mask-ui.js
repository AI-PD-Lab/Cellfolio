// An ordered stack of independently editable live masks. The base mask keeps
// the original single-mask shape so existing projects remain directly editable.
function pixelMaskEditor({
  catalog,
  result,
  area,
  group,
  row,
  slider,
  cmds,
  choice,
  both,
  check,
  controls,
  inputColor,
  selection,
  only,
  gradientFields,
  shapes,
  help,
  brushFields,
  curveGraphic,
}) {
  let at = 0
  const names = {
    guided: 'Selection brush',
    lasso: 'Magnetic or curved lasso',
    all: 'Reveal all',
    empty: 'Hide all',
    selection: 'Current selection',
    region: 'Fixed selection',
    saved: 'Saved region',
    luminance: 'Luminosity range',
    curve: 'Tone curve',
    hue: 'Hue range',
    saturation: 'Saturation range',
    channel: 'Channel range',
    color: 'Color range',
    frequency: 'Frequency range',
    edges: 'Edges',
    alpha: 'Transparency',
    image: 'Another image',
    ...Object.fromEntries(shapes.map((k) => [k, k[0].toUpperCase() + k.slice(1) + ' gradient'])),
  }
  const operations = {
    intersect: 'Intersect',
    add: 'Add',
    subtract: 'Subtract',
    xor: 'Exclude overlap',
    darken: 'Minimum',
    lighten: 'Maximum',
    replace: 'Replace',
  }
  const current = (l) => (at ? l?.masks?.[at - 1] : l?.mask)
  const active = (l) => current(l) || (l.mask = { kind: 'all' })
  const items = (l) => [l.mask, ...(l.masks || [])].filter(Boolean)
  const reset = () => {
    at = 0
  }
  const set = (l, m) => {
    if (at) l.masks[at - 1] = m
    else l.mask = m
  }
  function source(l, v) {
    const old = current(l) || {}
    const m = { kind: v }
    if (shapes.includes(v) && shapes.includes(old.kind)) Object.assign(m, { ...old, kind: v })
    for (const k of ['combine', 'use', 'density', 'visible', 'invert', 'expand', 'feather', 'strokes'])
      if (old[k] !== undefined) m[k] = old[k]
    if (v === 'region') m.region = structuredClone(result.region)
    if (v === 'saved') m.index = result.regions.findIndex(area)
    if (v === 'image')
      m.image = Math.max(
        0,
        result.images.findIndex((_, i) => i !== result.image),
      )
    if (v === 'curve')
      m.knots = [
        [0, 0],
        [255, 255],
      ]
    set(l, m)
  }
  function act(l, cmd, arg) {
    let masks = items(l)
    if (cmd === 'maskChoose') {
      at = +arg
      return false
    }
    if (cmd === 'maskAdd') {
      if (masks.length >= 8) return false
      if (!masks.length) masks.push({ kind: 'all' })
      at = masks.length
      masks.push({ kind: 'luminance', combine: 'intersect' })
    } else if (cmd === 'maskCopy') {
      if (masks.length >= 8) return false
      const m = structuredClone(current(l))
      masks.splice(at + 1, 0, m)
      at++
    } else if (cmd === 'maskToggle') {
      masks[+arg].visible = masks[+arg].visible === false
    } else if (cmd === 'clearMask') {
      masks.splice(at, 1)
      at = Math.max(0, at - 1)
    } else if (cmd === 'maskMove') {
      const dest = at + Number(arg)
      if (dest < 0 || dest >= masks.length) return false
      const prev = masks.map((m) => m.combine || 'intersect')
      masks.splice(dest, 0, masks.splice(at, 1)[0])
      masks.forEach((m, i) => (m.combine = prev[i]))
      at = dest
    } else return false
    if (masks.length) l.mask = masks[0]
    else delete l.mask
    if (masks.length > 1) l.masks = masks.slice(1)
    else delete l.masks
    return true
  }
  function list(l) {
    const a = items(l)
    if (!a.length) return ''
    return (
      '<div class="px-masks">' +
      a
        .map(
          (m, i) =>
            '<div class="lab-row' +
            (at === i ? ' current' : '') +
            '">' +
            cmds(
              'maskChoose:' + i,
              at === i ? 'circle-dot' : 'circle',
              (i ? operations[m.combine || 'intersect'] + ' · ' : '') + names[m.kind || 'all'],
              'Edit mask ' + (i + 1),
              'px-mselect',
            ) +
            cmds(
              'maskToggle:' + i,
              m.visible === false ? 'eye-off' : 'eye',
              '',
              m.visible === false ? 'Enable mask' : 'Disable mask',
            ) +
            '</div>',
        )
        .join('') +
      '</div>' +
      row(
        (a.length < 8
          ? cmds('maskAdd', 'plus', 'Mask', 'Intersect with another live mask', 'border') +
            cmds('maskCopy', 'copy-plus', '', 'Duplicate mask')
          : '') +
          (at ? cmds('maskMove:-1', 'arrow-up', '', 'Move mask earlier') : '') +
          (at < a.length - 1 ? cmds('maskMove:1', 'arrow-down', '', 'Move mask later') : '') +
          '<span class="spacer"></span>' +
          (only && a.length === 1 ? '' : cmds('clearMask', 'trash-2', '', 'Remove this mask', 'negative')),
      )
    )
  }
  function panel(l, show) {
    if (at && !current(l)) at = 0
    const m = current(l) || {},
      k = m.kind || 'all'
    const areas = (result.regions || []).map((v, i) => [i, v]).filter(([, v]) => area(v))
    const derived = [
      'luminance',
      'curve',
      'channel',
      'alpha',
      'hue',
      'saturation',
      'edges',
      'frequency',
      'color',
      'guided',
      'lasso',
    ].includes(k)
    const maskTypes = Object.entries(names).filter(
      ([id]) =>
        id === k ||
        (id === 'selection' || id === 'region'
          ? area(result.region)
          : id === 'saved'
            ? areas.length
            : true),
    )
    const threshold = ['luminance', 'channel', 'saturation', 'frequency', 'edges'].includes(k)
    return (
      group(
        only
          ? 'Smart selection'
          : l.kind === 'opacity'
            ? l.retain
              ? 'Keep under mask'
              : 'Erase under mask'
            : 'Layer mask',
        (l.kind === 'repair'
          ? help(
              'Reveal paints over the damage. Hide protects original pixels. Switch to Edit to choose a patch method.',
            )
          : '') +
          list(l) +
          (!only && l.kind === 'opacity' ? check('retain', 'Keep selected area', l.retain) : '') +
          both(check('mask.invert', 'Invert', m.invert), only ? '' : check('showMask', 'Show mask', show)) +
          selection.preview(show) +
          (at
            ? choice('mask.combine', 'Combine', m.combine || 'intersect', Object.entries(operations))
            : '') +
          choice('mask.kind', 'Mask from', k, maskTypes) +
          selection.panel(m) +
          (derived && !only
            ? choice('mask.use', 'Sample', m.use || 'composite', [
                ['composite', 'Layers below'],
                ['source', 'Original display'],
              ])
            : '') +
          (k === 'saved'
            ? choice(
                'mask.index',
                'Area',
                m.index ?? areas[0]?.[0],
                areas.map(([i, v]) => [i, i + 1 + ' · ' + (v.name || v.type)]),
              )
            : '') +
          (k === 'region' ? help('This mask keeps its outline when you draw a new selection.') : '') +
          (k === 'image'
            ? choice(
                'mask.image',
                'Source',
                m.image ?? 0,
                result.images.map((it, i) => [i, i + 1 + ' · ' + it.name]),
              ) + help('The chosen display channel scales to fit this image.')
            : '') +
          (['channel', 'curve', 'image', 'frequency', 'edges'].includes(k)
            ? choice('mask.channel', 'Channel', m.channel || 'Luminance', controls(catalog.channels))
            : '') +
          (k === 'hue'
            ? '<div class="px-hues"></div>' +
              slider('mask.hue', 'Hue (°)', m.hue ?? 0, 0, 360) +
              slider('mask.width', 'Range (±°)', m.width ?? 25, 0, 180) +
              slider('mask.saturation', 'Minimum saturation (%)', m.saturation ?? 5)
            : '') +
          (k === 'frequency'
            ? slider('mask.fine', 'Fine radius (px)', m.fine ?? 0, 0, 249.9, 0.1) +
              slider('mask.coarse', 'Coarse radius (px)', m.coarse ?? 3, 0.1, 250, 0.1)
            : '') +
          (threshold
            ? slider(
                'mask.low',
                'Low',
                m.low ?? (k === 'frequency' ? 10 : k === 'edges' ? 20 : 64),
                0,
                255,
              ) + slider('mask.high', 'High', m.high ?? 255, 0, 255)
            : '') +
          (k === 'color'
            ? inputColor('mask.color', 'Sample', m.color || '#FFFFFF') +
              slider('mask.tolerance', 'Tolerance (%)', m.tolerance ?? 10)
            : '') +
          (threshold || ['color', 'hue'].includes(k)
            ? slider('mask.soft', 'Softness (%)', m.soft ?? 10)
            : '') +
          (shapes.includes(k) ? gradientFields('mask.', m, k) : '') +
          (k === 'curve' ? curveGraphic() : '') +
          slider('mask.density', 'Density (%)', m.density ?? 100) +
          slider('mask.feather', 'Feather (px)', m.feather ?? 0, 0, 250, 0.5) +
          slider('mask.expand', 'Grow / shrink (px)', m.expand ?? 0, -120, 120),
      ) + brushFields(true)
    )
  }
  return { reset, panel, act, source, current, active }
}
