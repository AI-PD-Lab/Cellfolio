// Convert validated project content into editable Affinity layers. Objects
// requiring unsupported effects are rendered one at a time by Cellfolio.
import { canOverlay, placeOverlays, paintStack, fadePaint, attachFade } from './overlays.mjs'
import { partFolders } from './part-sets.mjs'
import { encodeDocument } from './drawing.mjs'
import { blend, PixelLayer, readVector, rgba, frameText, vectorMask, pressureGeometry } from './vector.mjs'
const check = (condition, why) => {
  if (!condition) throw Error(why)
}
const safe = (s, n = 140) =>
  String(s ?? '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .trim()
    .slice(0, n)
const nameOf = (o, names) =>
  safe(
    o.layerName ||
      o.iconName ||
      (o.text && (o.flow || o.typeset?.clip ? 'Text frame' : o.text)) ||
      o.table?.title ||
      o.chart?.title ||
      names.get(o.key) ||
      o.key ||
      o.kind,
  )
const mimeType = 'application/x-affinity'
const blankCounts = () => ({ shapes: 0, curves: 0, labels: 0, images: 0, groups: 0, masks: 0 })
const keys = {
  rect: 'shapes',
  ellipse: 'shapes',
  path: 'curves',
  text: 'labels',
  image: 'images',
  group: 'groups',
}
function summarize(item, c, budget) {
  if (!item) return
  c[keys[item.type]]++
  budget.layers--
  budget.points -= item.paths?.reduce((a, p) => a + p.curves.length, 0) || 0
  if (item.frame?.baseline) budget.points -= item.frame.baseline.path.curves.length * 2
  budget.runs -= (item.runs?.length || 0) + (item.frame?.paragraphs.length || 0)
  if (item.children) for (const child of item.children) summarize(child, c, budget)
  if (item.mask) {
    c.masks++
    budget.points -= item.mask.paths?.reduce((a, p) => a + p.curves.length, 0) || 0
  }
  check(
    budget.layers >= 0 && budget.points >= 0 && budget.runs >= 0,
    'There are too many vector elements. Select fewer artboards or choose a single image per page.',
  )
}
function validate(settings) {
  check(
    settings &&
      typeof settings === 'object' &&
      !Array.isArray(settings) &&
      Object.keys(settings).every((k) =>
        [
          'board',
          'boards',
          'transparent',
          'ratio',
          'flatten',
          'includeHidden',
          'bleed',
          'slices',
          'slice',
          'selection',
          'padding',
          'outlineType',
          'textMode',
          'embedImages',
        ].includes(k),
      ),
    'Choose supported Affinity export options.',
  )
  const { ratio = 2, slices, boards, board } = settings
  check(Number.isFinite(ratio) && ratio >= 0.25 && ratio <= 4, 'Choose a pixel scale between 0.25× and 4×.')
  check(!board || !boards, 'Choose a single artboard or a list of artboards.')
  check(!slices || ['none', 'only', 'also'].includes(slices), 'Choose pages, slices or both.')
  for (const k of ['bleed', 'flatten', 'transparent', 'includeHidden', 'outlineType', 'embedImages'])
    check(settings[k] == null || typeof settings[k] === 'boolean', 'Choose true or false for ' + k + '.')
  const textMode = settings.textMode ?? (settings.outlineType ? 'outlines' : 'frames')
  check(
    ['frames', 'lines', 'outlines'].includes(textMode),
    'Choose editable frames, individual lines or outlines.',
  )
  check(!settings.outlineType || textMode === 'outlines', 'Choose a single mode for advanced text.')
  check(!settings.embedImages || !settings.flatten, 'Full source pictures require editable layers.')
  check(!settings.includeHidden || !settings.flatten, 'Hidden layers need editable export.')
  check(
    !settings.includeHidden || (!settings.slice && (!slices || slices === 'none')),
    'Use full artboards to include hidden layers.',
  )
  if (settings.selection != null) {
    check(
      Array.isArray(settings.selection) &&
        settings.selection.length &&
        settings.selection.length <= 1500 &&
        new Set(settings.selection).size === settings.selection.length,
      'Choose distinct layers to export.',
    )
    check(
      !boards && !settings.slice && (!slices || slices === 'none') && !settings.bleed,
      'Choose one artboard without slices for layer export.',
    )
  }
  if (settings.padding != null)
    check(
      settings.selection &&
        Number.isFinite(settings.padding) &&
        settings.padding >= 0 &&
        settings.padding <= 5000,
      'Use a selection to set padding from 0 to 5,000.',
    )
  return { ...settings, textMode, slices: slices === 'none' ? undefined : slices, ratio }
}
async function pixels(box, ctx, transparent = true) {
  const { w, h, x, y, d } = box
  const width = Math.max(1, Math.round(w * ctx.options.ratio)),
    height = Math.max(1, Math.round((width * h) / w))
  check(
    width <= 10000 && height <= 10000 && width * height <= 16e6,
    'Reduce the image scale to keep each embedded image under 16 million pixels.',
  )
  check(
    (ctx.budget.pixels -= width * height) >= 0,
    'Reduce pixel scale or select fewer pages for this document.',
  )
  const data = await ctx.renderer.pixels(d, width, transparent)
  // The renderer samples premultiplied RGBA. The file stores straight
  // color channels and an independent coverage plane. Convert exactly
  // once, before computing the lower-resolution tiles.
  const pixels = Buffer.from(data.pixels)
  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = pixels[i + 3]
    if (alpha === 255) continue
    for (let k = i; k < i + 3; k++)
      pixels[k] = alpha ? Math.min(255, Math.round((pixels[k] * 255) / alpha)) : 0
  }
  return { type: 'image', ...data, pixels, matrix: [w / data.width, 0, x, 0, h / data.height, y] }
}
function note(ctx, s) {
  if (ctx.notes.size < 120) ctx.notes.add(s)
  else ctx.notes.add('Additional notes omitted. Check the per-page counts.')
}
function pushItem(layers, groups, folders, item, ctx) {
  if (!item) return
  let i = 0,
    container = layers
  for (const g of folders) {
    if (g.id !== groups[i]?.id) {
      groups.splice(i)
      const children = []
      const group = {
        type: 'group',
        children,
        name: safe(g.name || 'Group'),
        locked: !!g.locked,
        visible: !g.hidden,
      }
      container.push(group)
      groups.push({ id: g.id, children })
      ctx.counts.groups++
    }
    container = groups[i++].children
  }
  groups.splice(i)
  container.push(item)
}
const supportedEffects = new Set([
  'shadow',
  'innerShadow',
  'glow',
  'innerGlow',
  'outline',
  'blur',
  'color',
  'gradientOverlay',
  'bevel',
  'emboss',
])
const adjustmentKinds = new Set([
  'exposure',
  'levels',
  'curves',
  'brightnessContrast',
  'grayMix',
  'hsl',
  'recolor',
  'selective',
  'invert',
])
function encodeAdjustment(v, ctx) {
  if (v.kind !== 'curves') return v
  const T = ctx.editor.TonalAdjustments
  if (v.interpolation === 'smooth')
    note(ctx, 'Smooth curves use a natural spline with the same control points. Check the midtones.')
  const splines = T.channels.map((c) => {
    const p = v.channels[c]
    if (!p) return null
    return [
      p.length,
      [
        ...p.map((a) => a[0]),
        ...p.map((a) => a[1]),
        ...(v.interpolation === 'linear' ? p.map(() => 0) : T.secondDerivatives(p)),
      ],
    ]
  })
  return { ...v, splines }
}
function extractEffects(copy, layer, ctx) {
  if (!copy.appearance?.effects?.length) return
  const active = copy.appearance.effects.filter((v) => !v.hidden && (v.opacity > 0 || v.lightOpacity > 0))
  // An attached live filter may precede or separate color corrections.
  // Leave ordinary trailing blurs in the layer-effect stack unless the
  // document requests the live filter's transparency control.
  let split = 0
  while (
    split < active.length &&
    (adjustmentKinds.has(active[split].kind) || active[split].kind === 'blur')
  )
    split++
  while (split > 0 && active[split - 1].kind === 'blur' && active[split - 1].preserveAlpha == null) split--
  const effects = active.slice(split)
  if (
    active.some(
      (v) =>
        v.range ||
        (v.mask && !v.mask.hidden) ||
        (v.kind === 'exposure' && (v.gamma !== 1 || v.offset !== 0)),
    ) ||
    active.length + Number(!!layer.shadow) + Number(!!layer.blur) > 16 ||
    effects.some(
      (v) =>
        !supportedEffects.has(v.kind) ||
        v.preserveAlpha ||
        (v.kind === 'gradientOverlay' ? !canOverlay(v) : v.spread) ||
        (['bevel', 'emboss'].includes(v.kind) && !v.blur),
    )
  ) {
    note(ctx, 'An effect stack contains unsupported settings and keeps its rendered appearance.')
    return
  }
  const { effects: original, ...appearance } = copy.appearance
  if (Object.keys(appearance).length) copy.appearance = appearance
  else delete copy.appearance
  if (!active.length) return
  if (split) layer.adjustments = active.slice(0, split).map((v) => encodeAdjustment(v, ctx))
  layer.liveEffects = effects.map((v) => ({
    ...v,
    ...(v.color ? { color: rgba(v.color) } : {}),
    ...(v.light ? { light: rgba(v.light) } : {}),
    blend: blend(v.blend),
  }))
}
function sourceImage(copy, ctx) {
  if (
    !ctx.options.embedImages ||
    copy.kind !== 'image' ||
    copy.key ||
    copy.vector ||
    copy.trace ||
    copy.imageLab ||
    copy.chemical ||
    copy.hue ||
    copy.parts ||
    copy.plane ||
    copy.skew ||
    copy.appearance ||
    copy.scaleBar ||
    copy.clipDrawing ||
    copy.inset ||
    !/^data:image\/(?:jpeg|png);base64,/.test(copy.src)
  )
    return
  const [width, height] = ctx.editor.Preflight.header(copy.src) || []
  if (
    !width ||
    !height ||
    width > 16384 ||
    height > 16384 ||
    width * height > 16e6 ||
    copy.src.length > 16 * 1024 ** 2 ||
    width * height > ctx.budget.pixels ||
    copy.src.length > ctx.budget.images
  )
    return
  let original = ctx.imageFiles.get(copy.src)
  if (!original) {
    const payload = copy.src.slice(copy.src.indexOf(',') + 1)
    original = Buffer.from(payload, 'base64')
    if (original.toString('base64') !== payload) return
    ctx.imageFiles.set(copy.src, original)
  }
  const supplied = (copy.resource?.name || copy.iconName || '').split(/[\\/:]/).at(-1)
  const fileName =
    supplied && /^[^?#\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]{1,180}$/.test(supplied)
      ? supplied
      : undefined
  return { width, height, original, fileName }
}
async function object(page, o, ctx) {
  const { renderer, press, editor, DOMParser, options } = ctx
  const name = nameOf(o, ctx.names)
  // Preserve layer-wide effects or rotation on the object, never on a hidden
  // backing copy. Bind any insets or mask siblings before rendering each layer.
  const copy = { ...o, hidden: false, blend: undefined, opacity: 1, blur: undefined, shadow: undefined }
  const layer = {
    name,
    visible: !editor.LayerTree.own(o, 'hidden'),
    locked: editor.LayerTree.own(o, 'locked'),
    opacity: o.opacity ?? 1,
    blend: blend(o.blend),
  }
  if (o.blur) layer.blur = o.blur
  if (o.shadow) layer.shadow = { ...o.shadow, color: rgba(o.shadow.color) }
  extractEffects(copy, layer, ctx)
  let data, clip, fade, frameClip
  const masks = copy.appearance?.masks?.filter((m) => !m.hidden)
  if (
    masks?.length &&
    masks.length <= 2 &&
    masks.every((m, i) => !i || !m.combine || m.combine === 'intersect') &&
    !copy.appearance.effects?.length &&
    (!copy.src || (sourceImage({ ...copy, appearance: undefined }, ctx) && !copy.appearance.paints?.length))
  ) {
    const ramp = masks.find((m) => !!m.start)
    const path = masks.find((m) => m !== ramp)
    const outline = copy.appearance.paints
      ? copy.appearance.paints.some((p) => !p.hidden && p.kind === 'stroke' && p.side !== 'inside')
      : copy.stroke || ['line', 'arrow', 'leader', 'strand'].includes(copy.kind)
    const limited = ramp && !ramp.extend && (outline || copy.kind === 'text')
    try {
      if (path) clip = vectorMask(copy, path, editor.PathStudio.scope())
      if (limited && !ramp.invert && ramp.opacity === 1)
        frameClip = vectorMask(
          copy,
          editor.Appearance.mask({ kind: 'rect', x: 0, y: 0, w: 1, h: 1, radius: 0 }),
          editor.PathStudio.scope(),
        )
      if (ramp && (!path || clip) && (!limited || frameClip))
        fade = fadePaint(copy, ramp, (message) => note(ctx, message))
      if (limited && !frameClip)
        note(
          ctx,
          'A fade with a partial or inverted edge uses pixels. Use Extend beyond frame to keep the fade editable over a stroke.',
        )
    } catch (e) {
      if (!(e instanceof PixelLayer)) throw e
    }
    if (Number(!!clip) + Number(!!fade) !== masks.length) clip = fade = frameClip = undefined
    if (clip || fade) {
      const { masks, ...remaining } = copy.appearance
      if (Object.keys(remaining).length) copy.appearance = remaining
      else delete copy.appearance
    }
  }
  try {
    if (!fade && masks?.some((m) => m.start)) {
      note(
        ctx,
        'A fade uses rendered pixels. To keep transparency editable, try a single smooth linear, radial or conical fade without repeat or feather.',
      )
      throw new PixelLayer('fade mask')
    }
    const picture = sourceImage(copy, ctx)
    if (o.src && !o.vector && !o.trace && !picture) throw new PixelLayer('image')
    if (copy.construction?.settings?.action === 'profile') {
      try {
        data = pressureGeometry(copy, editor.PathStudio)
      } catch {
        /* Keep the expanded curve if its source cannot be rebuilt. */
      }
      if (data) {
        ctx.pressureCurves++
        ctx.pressureHandles += data.pressure.knots.length
      } else
        note(
          ctx,
          'Some variable-width lines keep their visible outlines. A slanted nib, uneven sides, stretching or a complex contour can require expansion.',
        )
    }
    if (copy.appearance?.paints) {
      data = paintStack(copy, ctx, (message) => note(ctx, message))
    }
    if (o.typeset && options.textMode !== 'outlines')
      data = frameText(copy, editor.TypeLayout, options.textMode)
    if (data?.frame) {
      ctx.textFrames++
      if (data.frame.baseline) {
        ctx.pathText++
        note(
          ctx,
          'Curved labels stay editable on a path. Check font substitution, direction and start and end positions. Size and letter spacing include the current fit.',
        )
      }
      if (data.frame.ellipse) {
        ctx.ellipseText++
        note(ctx, 'Elliptical text frames remain editable. Review the line breaks near the top and bottom.')
      }
      if (data.features)
        note(
          ctx,
          'Small capitals and scripts use font features. Verify their size and position after opening.',
        )
      if (data.substituted)
        note(ctx, 'Characters without local outlines stay editable as text. Check the receiving fonts.')
      if (!data.frame.ellipse && !data.frame.baseline)
        note(
          ctx,
          'Editable text frames keep their paragraphs and columns. Check font availability and line breaks.',
        )
      if (data.frame.inset)
        note(ctx, 'Inset and vertically aligned text uses the inner writing area as the frame.')
    } else if (data) {
      if (!data.paintStack && !data.pressure) {
        ctx.lineFrames++
        note(
          ctx,
          'Some frames use individual editable lines to preserve positioning. Check the text widths.',
        )
      }
    } else {
      if (o.typeset)
        note(
          ctx,
          'Complex text uses outlines. Check decorations, baseline shifts, glyph tilts and fitted lines.',
        )
      const s = await renderer.svg({ w: page.w, h: page.h, things: [copy] }, true)
      try {
        const svg = picture ? s.replace(copy.src, '#placed-bitmap') : s
        data = readVector(press.vectors(svg), DOMParser, editor.PathStudio.scope(), page.w, page.h, picture)
        if (picture) {
          ctx.embeddedImages++
          ctx.budget.pixels -= picture.width * picture.height
          ctx.budget.images -= copy.src.length
          note(ctx, 'Whole pictures are embedded, including pixels outside crops and any file metadata.')
        }
      } catch (e) {
        if (e instanceof PixelLayer) throw e
        throw new PixelLayer('complex drawing')
      }
    }
  } catch (e) {
    if (!(e instanceof PixelLayer)) throw e
    if (options.embedImages && o.src && !o.vector && !o.trace)
      note(ctx, 'Some edited or unsupported pictures use rendered pixels at the chosen image scale.')
    const area = press.layer(page, copy)
    if (!area) {
      note(ctx, name + ' is outside the artboard.')
      return
    }
    data = await pixels(area, ctx)
    if (
      e.message !== 'image' ||
      o.kind !== 'image' ||
      o.key ||
      o.crop ||
      o.picture ||
      copy.appearance ||
      o.vector ||
      o.trace ||
      o.inset ||
      o.clips ||
      o.scaleBar
    ) {
      ctx.counts.rendered++
      note(ctx, name + ' is a separate pixel layer (' + e.message + ').')
    }
  }
  if (!data) return
  partFolders(data, o, (message) => note(ctx, message))
  if (clip) data = { type: 'group', children: [data], mask: clip }
  if (frameClip) data = { type: 'group', children: [data], mask: frameClip }
  placeOverlays(layer.liveEffects, data, o, (message) => note(ctx, message))
  if (layer.adjustments?.length) {
    const filters = layer.adjustments.filter((v) => v.kind === 'blur').length
    ctx.liveFilters += filters
    ctx.liveAdjustments += layer.adjustments.length - filters
    if (filters) note(ctx, 'Gaussian blur uses editable live filters. Check edge softness after opening.')
    if (filters < layer.adjustments.length)
      note(
        ctx,
        'Review live color adjustments after opening. Interpolation, clipping and colors may differ.',
      )
  }
  const live = (layer.liveEffects?.length || 0) + Number(!!layer.blur) + Number(!!layer.shadow)
  if (live) {
    ctx.liveEffects += live
    note(
      ctx,
      'Check native layer effects after opening. Lighting, softness and compositing order can vary.',
    )
  }
  if (data.blend && layer.blend) data = { type: 'group', children: [data] }
  if (fade) {
    data = attachFade(data, fade)
    ctx.transparencies++
    ctx.transparencyStops += fade.stops.length
  }
  return {
    ...data,
    ...layer,
    blend: layer.blend || data.blend,
    opacity: layer.opacity * (data.opacity ?? 1),
  }
}
function tick(ctx) {
  check(!ctx.signal?.aborted, 'Export cancelled.')
  check(Date.now() < ctx.end, 'This export is taking too long. Select fewer pages or simplify the artwork.')
}
async function pageModel(p, ctx) {
  const layers = [],
    groups = [],
    { options, editor, renderer } = ctx
  const items = editor.Insets.bind(p.things).filter(
    (o) => !o.maskLayer && !o.folioHidden && (options.includeHidden || (!o.hidden && o.opacity !== 0)),
  )
  const counts = (ctx.counts = { ...blankCounts(), rendered: 0 })
  const credit = renderer.credits({ ...p, things: items })
  if (credit && credit !== 'No library icons in this figure.')
    for (const line of credit.split('\n\n')) if (line.trim()) ctx.credits.add(line.trim())
  if (options.flatten) {
    const image = await pixels({ x: 0, y: 0, w: p.w, h: p.h, d: p }, ctx, !!options.transparent)
    image.name = safe(p.name)
    layers.push(image)
    summarize(image, counts, ctx.budget)
  } else {
    if (!options.transparent && p.paper && p.paper.toLowerCase() !== '#ffffff') {
      layers.push({
        type: 'rect',
        bounds: [0, 0, p.w, p.h],
        fill: rgba(p.paper),
        locked: true,
        name: 'Paper',
      })
      counts.shapes++
    }
    let next = Date.now() + 20
    for (const o of items) {
      if (Date.now() > next) {
        await new Promise((resolve) => setImmediate(resolve))
        next = Date.now() + 20
      }
      tick(ctx)
      const item = await object(p, o, ctx)
      summarize(item, counts, ctx.budget)
      pushItem(layers, groups, editor.LayerTree.path(o), item, ctx)
    }
  }
  if (counts.masks)
    note(ctx, 'Vector clipping masks remain editable. Content outside the mask can be revealed.')
  ctx.pages.push({ name: p.name, width: p.w, height: p.h, ...counts })
  return { name: safe(p.name), width: p.w, height: p.h, transparent: !!options.transparent, layers }
}
function pickLayers(editor, doc, options) {
  const page = editor.Artboards.page(doc, options.board)
  const ids = new Set(options.selection)
  const layers = page.things.filter((layer) => ids.has(layer.id))
  check(layers.length === ids.size, 'Select layers on one artboard.')
  const box = editor.geometry.box(layers),
    pad = options.padding ?? 10
  const things = structuredClone(editor.LayerClips.selection(page.things, layers))
  editor.Insets.preserve(things, page.things)
  for (const o of things) {
    o.x += pad - box.x
    o.y += pad - box.y
  }
  const w = Math.max(1, Math.ceil(box.w + 2 * pad)),
    h = Math.max(1, Math.ceil(box.h + 2 * pad))
  return { ...page, things, w, h, printWidth: page.printWidth ? (w * page.printWidth) / page.w : undefined }
}
let active = false
export async function writeAffinity({ engine, DOMParser, names }, project, settings = {}, signal) {
  check(!active, 'Wait for the current Affinity export to finish.')
  active = true
  try {
    const options = validate(settings),
      editor = engine.author
    const doc = engine.validate(project)
    const press = engine.press(),
      renderer = engine.graphics()
    const areas = options.selection ? [pickLayers(editor, doc, options)] : press.areas(doc, options)
    check(areas.length > 0 && areas.length <= 64, 'Choose up to 64 pages for this drawing.')
    const ctx = {
      DOMParser,
      press,
      renderer,
      editor,
      options,
      names,
      signal,
      end: Date.now() + 90000,
      liveEffects: 0,
      liveAdjustments: 0,
      liveFilters: 0,
      transparencies: 0,
      transparencyStops: 0,
      pressureCurves: 0,
      pressureHandles: 0,
      paintStacks: 0,
      paintEntries: 0,
      gradientPaints: 0,
      hiddenPaints: 0,
      textFrames: 0,
      pathText: 0,
      ellipseText: 0,
      lineFrames: 0,
      imageFiles: new Map(),
      embeddedImages: 0,
      budget: { images: 23e6, pixels: 18e6, layers: 24000, points: 400000, runs: 10000 },
      notes: new Set(),
      credits: new Set(),
      pages: [],
    }
    const dpi = (p) => (p.printWidth ? (25.4 * p.w) / p.printWidth : 96)
    const first = areas[0],
      resolution = dpi(first)
    if (areas.some((p) => Math.abs(dpi(p) - resolution) > 0.05))
      note(ctx, 'All pages use the first page’s print resolution. Pixel dimensions are preserved.')
    const pages = []
    for (const p of areas) {
      tick(ctx)
      pages.push(await pageModel(p, ctx))
    }
    const preview = await renderer.png(first, {
      width: Math.max(32, Math.round(512 * Math.min(1, first.w / first.h))),
      transparent: !!options.transparent,
    })
    tick(ctx)
    if (ctx.pressureCurves)
      note(
        ctx,
        'Centered strokes retain width handles on an editable centerline. Widths greater than the base are expressed relative to the thickest point. Check stroke ends and very tight bends.',
      )
    if (ctx.transparencies)
      note(
        ctx,
        'Linear, radial and conical transparencies remain editable. Removing a fade can reveal artwork underneath.',
      )
    if (ctx.paintStacks)
      note(
        ctx,
        'Multiple fills and strokes share editable outlines. Check stroke alignment and the selected paint after opening.',
      )
    if (ctx.gradientPaints)
      note(ctx, 'Gradient paints keep their editable stops. Colors and midpoint interpolation can vary.')
    if (ctx.hiddenPaints)
      note(ctx, 'Includes hidden fills and strokes. These paints can be made visible again.')
    const credits = safe([...ctx.credits].join('\n\n'), 1e6)
    check(credits.length < 1e6, 'Choose fewer pages to include all artwork credits.')
    const data = encodeDocument({
      pages,
      dpi: resolution,
      title: safe(doc.name),
      thumbnail: Buffer.from(preview.bytes, 'base64'),
      credits,
    })
    const totals = ctx.pages.reduce(
      (v, p) => {
        for (const k of Object.keys(v)) v[k] += p[k]
        return v
      },
      { ...blankCounts(), rendered: 0 },
    )
    return {
      data,
      mimeType,
      report: {
        pages: ctx.pages,
        totals,
        liveEffects: ctx.liveEffects,
        liveAdjustments: ctx.liveAdjustments,
        liveFilters: ctx.liveFilters,
        transparencies: ctx.transparencies,
        transparencyStops: ctx.transparencyStops,
        pressureCurves: ctx.pressureCurves,
        pressureHandles: ctx.pressureHandles,
        paintStacks: ctx.paintStacks,
        paintEntries: ctx.paintEntries,
        gradientPaints: ctx.gradientPaints,
        hiddenPaints: ctx.hiddenPaints,
        textFrames: ctx.textFrames,
        pathText: ctx.pathText,
        ellipseText: ctx.ellipseText,
        embeddedImages: ctx.embeddedImages,
        lineFrames: ctx.lineFrames,
        dpi: resolution,
        credits,
        notes: [...ctx.notes],
      },
    }
  } finally {
    active = false
  }
}
