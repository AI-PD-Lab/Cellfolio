function expandIllustrations(source, textOnly = false) {
  function attributes(s) {
    const attrs = Object.create(null)
    for (const match of s.matchAll(/\s([\w:.-]+)\s*=\s*(["'])(.*?)\2/gs)) attrs[match[1]] = match[3]
    return attrs
  }
  let count = 0
  // Nested SVGs are created by partURI from trusted geometry. Never parse an
  // uploaded SVG or follow a reference to a file, browser URL or document.
  return source.replace(/<image\b([^>]*?)\/>/g, (raw, tag) => {
    if (!tag.includes('data:image/svg+xml')) return raw
    if (textOnly && !/%3ctext(?:%20|%0a|%09|%3e)/i.test(tag)) return raw
    const attrs = attributes(tag),
      uri = attrs.href || ''
    if (!uri.startsWith('data:image/svg+xml')) return raw
    const i = uri.indexOf(','),
      data = uri.slice(i + 1)
    const inner = uri.slice(0, i).includes('base64')
      ? new TextDecoder().decode(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)))
      : decodeURIComponent(data)
    const parts = inner.match(/<svg\b([^>]*)>([\s\S]*)<\/svg\s*>/i)
    if (!parts) throw Error('An icon could not be expanded for vector export.')
    const outer = attributes(parts[1])
    const [x, y, w, h] = (outer.viewBox || '')
      .trim()
      .split(/[\s,]+/)
      .map(Number)
    const width = parseFloat(attrs.width),
      height = parseFloat(attrs.height)
    const sx = width / (w || parseFloat(outer.width) || width),
      sy = height / (h || parseFloat(outer.height) || height)
    const transform =
      'translate(' +
      (parseFloat(attrs.x) || 0) +
      ' ' +
      (parseFloat(attrs.y) || 0) +
      ') scale(' +
      sx +
      ' ' +
      sy +
      ') translate(' +
      -(x || 0) +
      ' ' +
      -(y || 0) +
      ')'
    const id = 'cf-pub-' + ++count + '-'
    const body = parts[2].replace(
      /(\sid=["']|(?:xlink:)?href=["']#|url\(\s*["']?#)([\w:.-]+)/g,
      (_, p, k) => p + id + k,
    )
    // A nested viewport preserves an icon's clipping and local coordinates.
    // Keep plain SVG text visible in raster previews, even when the renderer
    // does not resolve fonts in standalone data-URI subdocuments.
    if (textOnly) {
      const keep = (fields) =>
        fields
          .filter((k) => attrs[k])
          .map((k) => ' ' + k + '="' + attrs[k].replaceAll('"', '&quot;') + '"')
          .join('')
      const pos = keep(['x', 'y', 'width', 'height'])
      const applied = keep(['id', 'style', 'opacity', 'transform'])
      const root = parts[1].replace(/\s(?:x|y|width|height|preserveAspectRatio)\s*=\s*(["']).*?\1/gs, '')
      return '<g' + applied + '><svg' + root + pos + ' preserveAspectRatio="none">' + body + '</svg></g>'
    }
    const styles = [
      'fill',
      'stroke',
      'stroke-width',
      'fill-rule',
      'stroke-linejoin',
      'stroke-linecap',
      'style',
      'opacity',
    ]
      .filter((k) => outer[k])
      .map((k) => ' ' + k + '="' + outer[k].replaceAll('"', '&quot;') + '"')
      .join('')
    return (
      '<g' +
      (attrs.id ? ' id="' + attrs.id + '"' : '') +
      ' transform="' +
      transform +
      '"' +
      styles +
      '>' +
      body +
      '</g>'
    )
  })
}

// Press uses the very same, validated drawing as the editor. Only locally packed
// icon SVGs can be expanded. Uploaded bitmaps remain images at every stage.
function createPress(lib, renderer, readFont) {
  const B = Artboards,
    G = createGeometry()
  const { PDFDocument, SVGtoPDF, zip } = lib
  const types = {
    pdf: 'application/pdf',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    zip: 'application/zip',
  }
  const xml = (s) =>
    String(s ?? '')
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
      .replace(
        /[&<>"']/g,
        (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c],
      )
  const safeName = (str) =>
    String(str)
      .normalize('NFC')
      .replace(/[^\p{L}\p{N} ()+_.-]/gu, ' ')
      .replace(/^[. ]+|[. ]+$/g, '')
      .replace(/\s+/g, ' ')
      .slice(0, 100) || 'Artboard'
  const check = (v, why) => {
    if (!v) throw Error(why)
  }
  const base64 = (arr) => {
    let text = ''
    for (let i = 0; i < arr.length; i += 32000) text += String.fromCharCode(...arr.subarray(i, i + 32000))
    return btoa(text)
  }
  const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
  const concat = (parts) => {
    const out = new Uint8Array(parts.reduce((n, b) => n + b.byteLength, 0))
    let i = 0
    for (const a of parts) {
      out.set(a, i)
      i += a.byteLength
    }
    return out
  }
  const archive = () => {
    const entries = Object.create(null)
    let size = 0
    const put = (name, data, level = 6) => {
      const buffer = typeof data === 'string' ? zip.strToU8(data) : data
      size += buffer.length
      check(size <= 320 * 1024 * 1024, 'Choose fewer pages or a smaller image size for this export.')
      entries[name] = [buffer, { level }]
    }
    const finish = () => zip.zipSync(entries)
    return { put, finish }
  }
  function areas(project, a) {
    if (a.storyboard) {
      check(a.storyboard === true && !a.boards, 'Choose one artboard to export its steps.')
      return Storyboard.pages(B.page(project, a.board), a)
    }
    const ids = a.boards ?? (a.board ? [a.board] : B.records(project).map((b) => b.id))
    check(
      Array.isArray(ids) && ids.length && ids.length <= 64 && new Set(ids).size === ids.length,
      'Choose one or more distinct artboards.',
    )
    check(!a.slice || ids.length === 1, 'Select one board to export a named region.')
    check(
      !(a.slice && a.bleed) && !(a.slice && a.slices),
      'Choose a named region, bleed or a collection of slices.',
    )
    const list = []
    const add = (p, k, prefix = '') => {
      const crop = B.cropped(p, k, !k && a.bleed)
      if (prefix) crop.name = prefix + ' · ' + crop.name
      list.push(crop)
    }
    for (const board of ids) {
      const p = B.page(project, board)
      if (a.slice) add(p, a.slice)
      else {
        if (a.slices !== 'only') add(p)
        if (a.slices === 'only' || a.slices === 'also') for (const s of p.slices || []) add(p, s.id, p.name)
      }
    }
    check(
      list.length > 0 && list.length <= 256,
      'Choose 1–256 export areas. Create a slice first to export only slices.',
    )
    check(
      list.reduce((n, p) => n + p.things.length, 0) <= 20000,
      'Choose a smaller collection of export areas.',
    )
    return list
  }
  function visible(p) {
    return Insets.bind(p.things).filter(Publication.visible)
  }
  function vectors(source) {
    return expandIllustrations(source)
      .replace(
        /(fill|stroke|stop-color)(=["']|:\s*)#([A-Fa-f0-9]{8}|[A-Fa-f0-9]{4})(?![A-Fa-f0-9])/g,
        (_, key, sep, hex) => {
          if (hex.length === 4) hex = Array.from(hex, (s) => s + s).join('')
          const [r, g, b, a] = hex.match(/../g).map((s) => parseInt(s, 16))
          return key + sep + 'rgba(' + [r, g, b, a / 255].join(',') + ')'
        },
      )
      .replace(/\s*!important/g, '')
      .replace(/font-weight="([6789]00)"/g, 'font-weight="bold"')
  }
  const special = (o) =>
    o.insetDrawing?.layers.some((s) => !s.hidden && special(s)) ||
    o.clipDrawing?.links.length ||
    o.appearance?.masks?.length ||
    o.appearance?.effects?.length ||
    o.appearance?.paints?.some(
      (v) =>
        v.side === 'outside' || v.blend !== 'normal' || !['solid', 'linear', 'radial'].includes(v.type),
    ) ||
    o.blur ||
    o.shadow ||
    o.hue ||
    o.blend ||
    o.src?.startsWith('data:image/webp') ||
    Object.values(o.parts || {}).some((p) => p.tint || p.shade || p.saturation != null)
  function extent(p, o) {
    if (o.inset || o.kind === 'strand' || o.bend || o.controls) return { x: 0, y: 0, w: p.w, h: p.h }
    const bounds = G.bounds(o)
    const pad = Math.ceil(
      Math.max(4, (o.weight || 0) * 6, (o.unit || 0) * 2, (o.fs || 0) * 0.5) +
        (o.appearance ? Appearance.padding(o.appearance) : 0) +
        (o.blur || 0) * 4 +
        (o.shadow ? (o.shadow.blur || 0) * 4 + Math.max(Math.abs(o.shadow.x), Math.abs(o.shadow.y)) : 0),
    )
    const x = Math.max(0, Math.floor(bounds.x - pad)),
      y = Math.max(0, Math.floor(bounds.y - pad))
    return {
      x,
      y,
      w: Math.min(p.w - x, Math.ceil(bounds.x + bounds.w + pad) - x),
      h: Math.min(p.h - y, Math.ceil(bounds.y + bounds.h + pad) - y),
    }
  }
  function layer(p, o) {
    const box = extent(p, o)
    if (box.w <= 0 || box.h <= 0) return null
    return {
      ...box,
      d: { name: p.name, w: box.w, h: box.h, things: [{ ...o, x: o.x - box.x, y: o.y - box.y }] },
    }
  }
  function sampleWidth(d, ratio) {
    const w = Math.min(d.w * ratio, 6000, (6000 * d.w) / d.h, Math.sqrt((15000000 * d.w) / d.h))
    return Math.max(32, Math.round(w))
  }
  async function raster(d, ratio = 2, transparent = true) {
    check(renderer.png, 'This output needs the desktop renderer.')
    return renderer.png(d, { width: sampleWidth(d, ratio), transparent })
  }
  const credits = (pages) =>
    pages.map((page, i) => i + 1 + '. ' + page.name + '\n' + renderer.credits(page)).join('\n\n')
  const requiredImage = (link) => {
    check(
      /^data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/]+=*$/.test(link),
      'This image needs to be embedded as a PNG or JPEG.',
    )
    return link
  }
  const size = (p) => (p.printWidth ? (p.printWidth * 72) / (p.w * 25.4) : 0.75)
  // The attachment is intentionally opt-in. Never add documents to a
  // selected region or to a subset of the artboards.
  function embeddedSource(project, pages, a) {
    if (a.embedProject == null || a.embedProject === false) return null
    const boards = B.records(project)
    check(a.embedProject === true && a.format === 'pdf', 'Only PDF can include the editable project.')
    check(
      !a.slice &&
        (!a.slices || a.slices === 'none') &&
        pages.length === boards.length &&
        (!a.boards || boards.every((p) => a.boards.includes(p.id))),
      'Select all artboards to include the full editable project.',
    )
    const attachment = new TextEncoder().encode(JSON.stringify(project))
    check(
      attachment.byteLength <= 24 * 1024 * 1024,
      'The editable project exceeds 24 MiB. Save the project separately.',
    )
    return attachment
  }
  function pageNavigation(project, pages, a, report) {
    if (!a.interactive) return null
    const keys = a.boards ?? (a.board ? [a.board] : B.records(project).map((b) => b.id))
    const { sheets, total, skipped, bookmarks } = Publication.navigation(pages, keys, G)
    const book = Publication.index(project)
    for (const sheet of sheets) sheet.folio = book.boards.get(sheet.board)?.folio || ''
    report.links = total
    report.skippedLinks = skipped
    if (a.format === 'pdf') report.bookmarks = bookmarks
    if (skipped)
      report.notes.push(skipped + ' link destinations were hidden or outside the exported pages.')
    return sheets
  }
  function pageLinks(pdf, p, nav, index, scale) {
    const root = pdf.outline.addItem(p.name, { fit: true })
    if (!nav) return
    const page = nav[index]
    pdf.addNamedDestination(page.name, 'Fit')
    // Exact folios also handle non-contiguous exports, section restarts
    // and the change from Z to AA in alphabetic numbering.
    pdf.addPageLabel(index, { prefix: page.folio })
    for (const o of page.anchors) pdf.addNamedDestination(o.name, 'XYZ', o.x * scale, o.y * scale, null)
    const tree = [root]
    for (const o of page.bookmarks) {
      const level = Math.min(tree.length, o.level)
      tree.length = level
      tree.push(tree[level - 1].addItem(o.title, { top: o.y * scale, left: (p.w - o.x) * scale }))
    }
    for (const { bounds: b, dest, url } of page.links) {
      const box = [b.x * scale, b.y * scale, b.w * scale, b.h * scale]
      if (dest) pdf.goTo(...box, dest.name)
      else pdf.link(...box, url)
    }
  }
  async function pdf(project, pages, a, report, nav) {
    const source = embeddedSource(project, pages, a)
    const fontFiles = await Promise.all(['DejaVuSans.ttf', 'DejaVuSans-Bold.ttf'].map(readFont))
    const pdf = new PDFDocument({
      autoFirstPage: false,
      margin: 0,
      compress: true,
      info: { Creator: 'Cellfolio', Title: project.name, Subject: credits(pages).slice(0, 30000) },
    })
    const parts = []
    const done = new Promise((resolve, reject) => {
      pdf.on('data', (data) => parts.push(data))
      pdf.on('error', reject)
      pdf.on('end', () => resolve(concat(parts)))
    })
    pdf.registerFont('Sans', fontFiles[0]).registerFont('SansBold', fontFiles[1])
    const fontCallback = (_family, bold, italic, settings) => {
      if (italic) settings.fauxItalic = true
      return bold ? 'SansBold' : 'Sans'
    }
    for (const [index, p] of pages.entries()) {
      a.progress?.(index, pages.length, p.name)
      const scale = size(p),
        width = p.w * scale,
        height = p.h * scale
      check(
        Math.max(width, height) <= 14400 && Math.min(width, height) > 0,
        'Reduce print width for this page size.',
      )
      pdf.addPage({ size: [width, height], margin: 0 })
      pageLinks(pdf, p, nav, index, scale)
      if (!a.transparent) pdf.rect(0, 0, width, height).fill(p.paper || '#ffffff')
      const elements = visible(p)
      if (a.flatten || elements.some((o) => o.blend)) {
        report.rasterPages++
        const preview = await raster(p, a.ratio || 3, !!a.transparent)
        pdf.image('data:image/png;base64,' + preview.bytes, 0, 0, { width, height })
        continue
      }
      const draw = (s) => {
        const doc = vectors(s).replace(/<desc>[^]*?<\/desc>/g, '')
        const opts = {
          width,
          height,
          preserveAspectRatio: 'none',
          assumePt: true,
          fontCallback,
          imageCallback: requiredImage,
          precision: 5,
          warningCallback: (m) => {
            if (/failed|error|invalid/i.test(m))
              throw Error('One element could not be drawn in this PDF. Try the exact appearance option.')
            const note = String(m).split('data:image')[0].slice(0, 120)
            if (report.notes.length < 5 && !report.notes.includes(note)) report.notes.push(note)
          },
        }
        SVGtoPDF(pdf, doc, 0, 0, opts)
      }
      let batch = []
      const flush = async () => {
        if (batch.length) {
          draw(await renderer.svg({ ...p, things: batch }, true))
          batch = []
        }
      }
      for (const o of elements) {
        if (!special(o)) {
          batch.push(o)
          continue
        }
        await flush()
        const frame = layer(p, o)
        if (!frame) continue
        const pic = await raster(frame.d, a.ratio || 3)
        pdf.image('data:image/png;base64,' + pic.bytes, frame.x * scale, frame.y * scale, {
          width: frame.w * scale,
          height: frame.h * scale,
        })
        report.rasterLayers++
      }
      await flush()
    }
    if (source) {
      pdf.file(source, {
        name: 'Cellfolio.cellfolio',
        type: 'application/json',
        relationship: 'Source',
        description:
          'Cellfolio editable project, including hidden layers, worksheets, image sources and review comments.',
      })
      report.embeddedProject = { bytes: source.byteLength, name: 'Cellfolio.cellfolio' }
      report.notes.push(
        'The PDF contains a complete copy of the project, including data, hidden layers and comments.',
      )
    }
    pdf.end()
    return done
  }
  async function collection(project, pages, a, report) {
    const out = archive()
    const files = []
    for (const [i, p] of pages.entries()) {
      a.progress?.(i, pages.length, p.name)
      const base = String(i + 1).padStart(2, '0') + ' ' + safeName(p.name)
      const entry = { name: p.name, width: p.w, height: p.h, files: [] }
      if (a.assets !== 'png') {
        const data = await renderer.svg(p, !!a.transparent)
        out.put(base + '.svg', data)
        entry.files.push(base + '.svg')
      }
      if (a.assets !== 'svg') {
        const {
          bytes: data,
          width,
          height,
        } = await renderer.png(p, {
          width: a.width || Math.max(32, Math.round(p.w * (a.ratio || 1))),
          transparent: !!a.transparent,
        })
        out.put(base + '.png', bytes(data), 0)
        entry.files.push(base + '.png')
        entry.png = { width, height }
      }
      files.push(entry)
    }
    out.put('Artwork credits.txt', credits(pages) + '\n')
    out.put('Contents.json', JSON.stringify({ name: project.name, files }, null, 2))
    report.assets = files.length
    return out.finish()
  }
  async function publish(project, a) {
    const { format } = a
    check(
      a.embedProject == null || a.embedProject === false || (format === 'pdf' && a.embedProject === true),
      'Use embedProject only with PDF exports.',
    )
    check(
      !a.editableCharts || (format === 'pptx' && !a.flatten),
      'Use editable charts with non-flattened PowerPoint slides.',
    )
    check(Object.hasOwn(types, format), 'Select PDF, PPTX or ZIP.')
    if (a.ratio != null)
      check(
        Number.isFinite(a.ratio) && a.ratio >= 0.1 && a.ratio <= 6,
        'Use an export ratio from 0.1 to 6.',
      )
    const pages = areas(project, a),
      report = { pages: pages.length, rasterPages: 0, rasterLayers: 0, editable: 0, notes: [] }
    check(
      a.interactive == null ||
        a.interactive === false ||
        (a.interactive === true &&
          ['pdf', 'pptx'].includes(format) &&
          !a.slice &&
          (!a.slices || a.slices === 'none') &&
          !a.selection &&
          !a.group),
      'Use interactive links with whole PDF pages or PowerPoint slides.',
    )
    const nav = pageNavigation(project, pages, a, report)
    const method = { pdf, zip: collection, pptx: slides }[format]
    const data = await method(project, pages, a, report, nav)
    check(
      data.length <= 128 * 1024 * 1024,
      'Export fewer artboards at a time to keep the file under 128 MiB.',
    )
    if (a.embedProject)
      check(
        data.length <= 64 * 1024 * 1024,
        'Use a smaller PDF to include an editable project. The import limit is 64 MiB.',
      )
    return { data, mimeType: types[format], report }
  }
  function slides(project, pages, a, report, nav) {
    return createSlides(
      { archive, xml, visible, special, layer, raster, bytes, vectors, credits, renderer, check },
      project,
      pages,
      a,
      report,
      nav,
    )
  }
  return { publish, areas, base64, bytes, vectors, archive, layer }
}
