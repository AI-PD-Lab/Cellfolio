// Plan a raster layer stack from the current figure. Used by the editor and
// the local MCP server. All input art is rendered by the normal SVG renderer.
const LayerDocuments = (() => {
  const special = {
    'color-dodge': 'dodge',
    'color-burn': 'burn',
    'hard-light': 'hard light',
    'soft-light': 'soft light',
  }
  const css = new Map(Object.entries(special).map(([k, v]) => [v, k]))
  const modes = [
    'normal',
    'multiply',
    'screen',
    'overlay',
    'darken',
    'lighten',
    'dodge',
    'burn',
    'soft light',
    'hard light',
    'difference',
    'exclusion',
    'hue',
    'saturation',
    'color',
    'luminosity',
  ]
  function project(answer, filename) {
    const { width: w, height: h } = answer
    const ratio = Math.min(5000 / Math.max(w, h), Math.max(1, 200 / Math.min(w, h)))
    const width = Math.max(200, Math.round(ratio * w)),
      height = Math.max(200, Math.round(ratio * h))
    const ox = (width - w * ratio) * 0.5,
      oy = (height - h * ratio) * 0.5
    const notes = new Set(answer.notes)
    const things = answer.layers.map((l) => {
      const mode = modes.includes(l.blend) ? l.blend : 'normal'
      if (mode !== l.blend)
        notes.add('Blend modes unavailable in the figure editor use Normal. Image Lab offers more modes.')
      if (l.hasMask)
        notes.add(
          'File masks are applied to each layer’s transparency. Open the file in Image Lab to toggle masks.',
        )
      return {
        id: crypto.randomUUID(),
        kind: 'image',
        src: 'data:image/png;base64,' + l.bytes,
        x: ox + ratio * l.x,
        y: oy + ratio * l.y,
        w: ratio * l.width,
        h: ratio * l.height,
        rot: 0,
        layerName: l.name,
        opacity: l.opacity,
        ...(!l.visible ? { hidden: true } : {}),
        ...(mode !== 'normal' ? { blend: css.get(mode) || mode } : {}),
      }
    })
    if (ratio !== 1) notes.add('The canvas has been scaled to fit. Each image keeps its original pixels.')
    return {
      project: {
        name:
          String(filename || 'Layered image')
            .replace(/\.(ora|psd)$/i, '')
            .trim()
            .slice(0, 100) || 'Layered image',
        w: width,
        h: height,
        things,
        ...(answer.credits ? { importCredit: answer.credits } : {}),
      },
      notes: [...notes],
    }
  }
  function groups(things, strategy, budget) {
    const stack = []
    for (const o of things) {
      const last = stack.at(-1)
      if (strategy !== 'objects' && o.group && last?.[0].group === o.group && !o.blend && !last[0].blend)
        last.push(o)
      else stack.push([o])
    }
    const source = strategy === 'auto' && things.length <= budget ? things.map((o) => [o]) : stack
    if (source.length <= budget) return source
    if (strategy === 'objects' || strategy === 'groups')
      throw Error(
        'Choose Automatic layers or a smaller output scale. This export supports up to ' +
          budget +
          ' layers at this resolution.',
      )
    const result = []
    const span = Math.ceil(source.length / budget)
    for (let i = 0; i < source.length; i += span) result.push(source.slice(i, i + span).flat())
    return result
  }
  function plan(d, { width, transparent = false, layerMode = 'auto', label = () => null } = {}) {
    if (!['auto', 'objects', 'groups'].includes(layerMode))
      throw Error('Choose automatic, individual or grouped layers.')
    const w = width ?? Math.round(d.w),
      h = Math.round((w * d.h) / d.w)
    if (!Number.isInteger(w) || w < 32 || w > 10000 || h < 1 || h > 10000 || w * h > 17000000)
      throw Error('Choose a smaller export scale, up to 17 megapixels.')
    const budget = Math.min(96, Math.floor(360000000 / (w * h))) - (transparent ? 0 : 1)
    const visible = Insets.bind(d.things).filter((o) => !o.hidden && !o.maskLayer && o.opacity !== 0)
    if (!visible.length && transparent)
      throw Error('Show at least one layer before exporting a transparent file.')
    const layers = []
    if (!transparent) layers.push({ name: 'Background', objects: [], transparent: false })
    let complex = false
    const title = (o) =>
      String(o.layerName || o.text || o.iconName || o.chart?.title || label(o) || o.kind)
        .replace(/\s+/g, ' ')
        .slice(0, 100)
    for (const batch of groups(visible, layerMode, budget)) {
      const o = batch[0]
      if (batch.length === 1) {
        const { opacity = 1, blend = 'normal', ...item } = o
        layers.push({
          name: title(o),
          opacity,
          blend: special[blend] || blend,
          objects: [{ ...item, opacity: 1 }],
          transparent: true,
        })
      } else {
        complex = complex || batch.some((o) => o.blend)
        layers.push({
          name: (o.folders?.[0]?.name || title(o)) + ' · ' + batch.length + ' objects',
          objects: batch,
          transparent: true,
        })
      }
    }
    return { layers, width: w, height: h, objects: visible.length, complex }
  }
  async function encode(d, options, rasterize, send, report = () => {}) {
    const { width, height, layers, complex, objects } = plan(d, options)
    const format = options.format
    report(0, layers.length)
    const full = await rasterize(d, width, !!options.transparent)
    let bytes = full.length
    const payload = []
    for (const row of layers) {
      const image = await rasterize({ ...d, things: row.objects }, width, row.transparent)
      bytes += image.length
      if (bytes > 91 * 1024 * 1024)
        throw Error('Reduce the scale or export a smaller selection to fit 64 MiB.')
      payload.push({ name: row.name, opacity: row.opacity, blend: row.blend, bytes: image })
      report(payload.length, layers.length)
    }
    const result = await send({ format, merged: full, layers: payload, credits: options.credits })
    if (complex)
      result.notes.push(
        'Some blend modes are inside combined layers. Check them against the merged preview.',
      )
    if (objects > layers.length - (options.transparent ? 0 : 1))
      result.notes.push('Adjacent objects were combined into pixel layers.')
    result.notes.push(
      'Text, paths, plots and artwork are rasterized. Keep a Cellfolio copy for vector editing.',
    )
    return { ...result, objects, width, height }
  }
  return { project, plan, encode }
})()
