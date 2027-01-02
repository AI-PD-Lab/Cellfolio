// Shared by the headless renderer and MCP. Artwork is loaded only from trusted
// local packs supplied by Cellfolio. User data is never evaluated as markup.
function createGraphics(loadPack, rasterize = null) {
  const nativeMeasure = rasterize?.measure
  function measure(item) {
    if (!nativeMeasure && typeof document !== 'undefined') return ArtworkFrame.browserMeasure(item)
    if (item.key && !Object.hasOwn(art, item.key)) {
      const row = index.get(item.key)
      const raw = row && loadPack(row.pack)?.[item.key]
      if (!raw) throw Error('Load this artwork before fitting the frame.')
      art[item.key] =
        'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(framedArtwork(raw, row.frame))
    }
    if (!nativeMeasure) return VectorArtwork.boundsSVG(partMarkup(partSource(item), item.parts, true))
    const xml = partMarkup(partSource(item), item.parts)
    return { source: ArtworkFrame.sourceBox(xml), ink: nativeMeasure(xml) }
  }
  if (rasterize) {
    const native = rasterize
    rasterize = (source, ...args) => native(expandIllustrations(source, true), ...args)
  }
  const pending = new Map(),
    index = new Map([...own, ...bio].map((entry) => [entry.id, entry]))
  async function ensureArtwork(things) {
    const keys = new Set(
      Insets.artwork(things)
        .map((o) => o.key)
        .filter(Boolean),
    )
    await Promise.all(
      [...keys].map(async (k) => {
        if (Object.hasOwn(art, k)) return
        const entry = index.get(k)
        if (!entry || !Number.isInteger(entry.pack)) throw Error('Missing artwork for ' + k)
        if (!pending.has(entry.pack))
          pending.set(
            entry.pack,
            Promise.resolve(loadPack(entry.pack)).finally(() => pending.delete(entry.pack)),
          )
        const svg = (await pending.get(entry.pack))[k]
        if (!svg) throw Error('Missing icon ' + k)
        art[k] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(framedArtwork(svg, entry.frame))
      }),
    )
  }
  // The native renderer interprets a filter's feImage in device axes.
  // Composite a spatially restricted effect before the outer layer is turned
  // or flipped. Only bitmap paths need this pass. SVG stays entirely live.
  function sampleView(scale) {
    let area = 0
    function localFilter(body, o, pad) {
      const w = o.w + pad * 2,
        h = o.h + pad * 2
      const ratio = Math.min(scale, 10000 / w, 10000 / h, Math.sqrt(36000000 / (w * h)))
      const width = Math.max(1, Math.floor(w * ratio))
      area += width * Math.ceil((width * h) / w)
      if (!Number.isFinite(area) || area > 144000000)
        throw Error('Use a smaller output size or fewer layers with painted effects.')
      const source = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${-pad} ${-pad} ${w} ${h}">${body}</svg>`
      const image = rasterize(source, width)
      return `<image x="${-pad}" y="${-pad}" width="${w}" height="${h}" preserveAspectRatio="none" href="data:image/png;base64,${image.bytes}"/>`
    }
    return { localFilter }
  }
  async function svg(doc, transparent = false, outputWidth, maskView) {
    await ensureArtwork(doc.things)
    return exportSvg(
      doc,
      transparent,
      outputWidth && rasterize ? { ...sampleView(outputWidth / doc.w), ...maskView } : undefined,
    )
  }
  async function png(doc, { width, transparent = false, proof = 'normal', samples } = {}) {
    if (!rasterize) throw Error('PNG rendering needs the local desktop runtime. SVG is available here.')
    const w = width ?? Math.min(1600, Math.round(doc.w)),
      h = Math.round((w * doc.h) / doc.w)
    if (!Number.isInteger(w) || w < 32 || w > 10000 || h < 1 || h > 10000 || w * h > 36000000)
      throw Error('Choose a width of 32–10,000 px with up to 36 million total pixels.')
    const sample = samples ? (rgba, x, y) => Preflight.sample(rgba, x, y, doc, samples) : undefined
    return rasterize(Preflight.proofSvg(await svg(doc, transparent, w), proof), w, sample)
  }
  async function inspect(item, { offset = 0, limit = 40, paths = false, frame = false } = {}) {
    if (!(item.key || item.vector || item.trace) || item.duplex || item.ribbon)
      throw Error('Select a layered icon or a converted image.')
    if (!Number.isInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > 200)
      throw Error('Choose a nonnegative offset and 1–200 parts.')
    await ensureArtwork([item])
    const xml = partMarkup(partSource(item), item.parts, true)
    const slots = [],
      groups = [],
      stack = []
    let total = 0
    function fields(tag) {
      const result = {}
      for (const match of tag.matchAll(/\s([\w:.-]+)\s*=\s*(["'])(.*?)\2/gs)) {
        const [, name, , value] = match
        if (
          [
            'fill',
            'stroke',
            'stroke-width',
            'opacity',
            'transform',
            'id',
            'data-cf-name',
            'data-name',
            'data-piece',
            'visibility',
            'data-slot',
          ].includes(name) ||
          (paths &&
            [
              'x',
              'y',
              'width',
              'height',
              'r',
              'rx',
              'ry',
              'cx',
              'cy',
              'x1',
              'x2',
              'y1',
              'y2',
              'points',
              'd',
            ].includes(name))
        )
          result[name] = value
        if (name === 'style') {
          for (const entry of value.split(';')) {
            const i = entry.indexOf(':'),
              key = entry.slice(0, i).trim()
            if (i > 0 && ['fill', 'stroke', 'stroke-width', 'opacity', 'display'].includes(key))
              result[key] = entry
                .slice(i + 1)
                .replace(/!important/g, '')
                .trim()
          }
        }
      }
      return result
    }
    for (const match of xml.matchAll(/<(\/?)([\w:.-]+)\b(?:[^>"']|"[^"]*"|'[^']*')*>/g)) {
      const tag = match[0]
      if (match[2] === 'g') {
        if (match[1]) {
          const group = stack.pop()
          if (group?.name && total > group.first && groups.length < 500)
            groups.push({ ...group, last: total - 1 })
        } else if (!tag.endsWith('/>')) {
          const name =
            tag.match(/\sdata-name=(["'])(.*?)\1/i)?.[2] ||
            tag.match(/\sinkscape:label=(["'])(.*?)\1/i)?.[2]
          stack.push({ name, first: total })
        }
      }
      if (!tag.includes(' data-slot="')) continue
      const i = total++
      if (i < offset || slots.length >= limit) continue
      const attrs = fields(tag),
        slot = Number(attrs['data-slot'])
      delete attrs['data-slot']
      const override = { ...item.parts?.[slot] }
      if (!paths) delete override.d
      slots.push({
        slot,
        type: match[2],
        groups: stack.map((g) => g.name).filter(Boolean),
        ...attrs,
        ...(Object.keys(override).length ? { edits: override } : {}),
      })
    }
    const info = item.key && IconTones.structure(item.key, total)
    if (info) {
      for (const s of slots) s.label = s.edits?.name || info.names[s.slot]
      for (const g of info.groups) groups.push({ name: g.label, slots: g.members })
    }
    const entry = index.get(item.key)
    return {
      id: item.id,
      key: item.key,
      name: item.iconName || entry?.name,
      total,
      ...(frame
        ? { artwork: ArtworkFrame.describe(item, measure(item)) }
        : item.artFrame
          ? { artwork: { frame: item.artFrame } }
          : {}),
      ...(item.partSets ? { savedSets: PartSets.restrict(item.partSets, total) } : {}),
      ...(item.key
        ? { baseColors: IconTones.inspect(partSource({ ...item, inkMap: undefined }), item) }
        : {}),
      groups: groups.sort((a, b) => (a.first ?? a.slots[0]) - (b.first ?? b.slots[0])),
      slots,
      ...(total > offset + limit ? { nextOffset: offset + limit } : {}),
      ...(entry ? { credit: credit(entry) } : {}),
    }
  }
  async function inspectColors(items, options = {}) {
    if (options.icons !== false) await ensureArtwork(items)
    return ColorStyle.inspect(
      items,
      options.icons === false ? null : (key) => partSource({ key }),
      options.includeHidden,
    )
  }
  async function wrapOutline(o, options) {
    const { scene, width } = TextWrap.sampleArtwork(o)
    const { outline } = rasterize(await svg(scene, true, width), width, (pixels, w, h) => ({
      outline: TextWrap.trace(pixels, w, h, options),
    }))
    return outline
  }
  async function sampleColors(doc, count) {
    if (!rasterize) throw Error('Pixel sampling needs the local desktop runtime.')
    const w = Math.min(480, Math.max(1, Math.floor((640 * doc.w) / doc.h)))
    const { colors } = rasterize(await svg(doc, true, w), w, (rgba) => ({
      colors: ColorBook.sample(rgba, count),
    }))
    return colors
  }
  return {
    plotPalettes,
    paletteSource: Object.assign((key) => partSource({ key }), { measure }),
    ensureArtwork,
    svg,
    credits,
    inspect,
    measure,
    inspectColors,
    sampleColors,
    ...(rasterize
      ? {
          png,
          wrapOutline,
          async pixels(doc, width, transparent = true, maskView) {
            const {
              rgba,
              bytes,
              width: w,
              height: h,
            } = rasterize(await svg(doc, transparent, width, maskView), width, (pixels) => ({
              rgba: pixels,
            }))
            return { width: w, height: h, pixels: rgba, ...(maskView ? { image: bytes } : {}) }
          },
        }
      : {}),
  }
}
