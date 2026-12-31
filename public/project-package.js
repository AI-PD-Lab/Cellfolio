// A Cellfolio package is a ZIP with one authoritative project as its first
// entry. Import reads only that stream into memory, never extracts paths,
// and never follows modified files or links in the other entries.
const ProjectPackage = (() => {
  const Z = CellfolioZip,
    unit = 1024 * 1024,
    limit = 128 * unit
  const name = 'project.cellfolio'
  const supported = (file) => /\.cfpack$/i.test(file?.name || '')
  const check = (v, m) => {
    if (!v) throw Error(m)
  }
  const originalExtensions = new Set(
    'png jpg jpeg tif tiff bmp webp gif nd2 lif czi dcm dicom lsm mrc mrcs map ccp4 rec raw fits fit tga hdr rgbe dng nef arw cr2 cr3 orf raf pef rw2 psd ora exr npy'.split(
      ' ',
    ),
  )
  const extension = (title) => {
    const suffix = String(title || '')
      .split('.')
      .pop()
      .toLowerCase()
    return originalExtensions.has(suffix) ? suffix : 'bin'
  }
  const safe = (n, title) => {
    const words = String(title || '')
      .normalize('NFC')
      .replace(/\.[A-Za-z0-9]{1,6}$/, '')
      .replace(/[^\p{L}\p{N} _()-]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    return String(n).padStart(3, '0') + '-' + (Array.from(words).slice(0, 55).join('').trim() || 'Artwork')
  }
  function bytes(base64) {
    check(
      typeof base64 === 'string' && base64.length < 180 * unit,
      'Choose embedded data within the 128 MB size limit.',
    )
    const raw = atob(base64.startsWith('data:') ? base64.slice(base64.indexOf(',') + 1) : base64)
    const result = new Uint8Array(raw.length)
    for (let i = 0; i < raw.length; i++) result[i] = raw.charCodeAt(i)
    return result
  }
  function suffix(src) {
    return /^data:image\/(jpeg|png|webp);/.exec(src || '')?.[1] || 'bin'
  }
  const isVector = (o) =>
    ['icon', 'brush', 'drawing', 'trace', 'chemical'].includes(FigureResources.kind(o))
  // This is an editable placement preview. Keep its strokes, layers, crop
  // and frame intact but omit rotation and page-specific clipping references.
  function artwork(o, title) {
    check(isVector(o), 'Choose an icon, illustration or biological brush.')
    const pad = Math.max(2, o.kind === 'strand' ? o.unit || 0 : 0, o.picture?.weight || 0)
    const part = { ...o, x: pad, y: pad, rot: 0, hidden: false, opacity: 1, maskLayer: false }
    for (const k of ['clips', 'clipDrawing', 'plane', 'textPin', 'symbol', 'pins', 'hyperlink'])
      delete part[k]
    return {
      name: title || FigureResources.displayName(o),
      w: o.w + pad * 2,
      h: o.h + pad * 2,
      things: [part],
    }
  }
  function summarize(doc, author) {
    const { summary, rows } = author.resourceList(doc)
    return {
      ...summary,
      originals: rows.reduce(
        (n, r) => n + (r.original || []).filter((s) => s.type === 'embedded').length,
        0,
      ),
      pages: Artboards.records(doc).length,
      tables: doc.sheets?.length || 0,
      threads: doc.threads?.length || 0,
    }
  }
  async function collect(d, author, renderer, a = {}) {
    check(
      a.includeSources === true,
      'A complete package includes all worksheets, original images, hidden artwork and comments. Choose includeSources explicitly.',
    )
    const doc = structuredClone(d)
    const files = Object.create(null),
      entry = new Map(),
      assets = new Map()
    let total = 0,
      fileCount = 0
    function put(path, data, level = 3) {
      const array = typeof data === 'string' ? Z.strToU8(data) : data
      total += array.byteLength
      check(
        total <= 320 * unit,
        'Reduce the project size or omit the previews to keep unpacked files below 320 MB.',
      )
      check(++fileCount <= 12000, 'Use fewer than 12,000 files for one package.')
      files[path] = [array, { level }]
    }
    const saved = Z.strToU8(JSON.stringify(doc))
    check(saved.byteLength <= limit, 'Keep the editable project under 128 MB.')
    put(name, saved)
    const pages = Artboards.records(doc),
      items = Artboards.items(doc),
      lookup = new Map(items.map((o) => [o.id, o]))
    const { summary, rows } = author.resourceList(doc)
    const manifest = {
      format: 'Cellfolio package',
      version: 1,
      project: name,
      title: d.name,
      summary,
      artboards: [],
      placements: rows,
      sheets: [],
      assets: [],
    }
    function addFile(folder, title, raw, ext) {
      if (entry.has(raw)) return entry.get(raw)
      const path = folder + '/' + safe(entry.size + 1, title) + '.' + ext
      entry.set(raw, path)
      put(path, bytes(raw), ['jpeg', 'jpg', 'png', 'webp'].includes(ext) ? 0 : 3)
      return path
    }
    for (const row of rows) {
      if (assets.has(row.source)) continue
      const o = lookup.get(row.id)
      const resource = { source: row.source, name: row.name, files: [] }
      assets.set(row.source, resource)
      manifest.assets.push(resource)
      if (o.src && !o.trace && !o.vector)
        resource.files.push({
          usage: 'Placed bitmap',
          path: addFile('Pictures', row.name, o.src, suffix(o.src)),
        })
      if (o.imageLab) {
        for (const s of o.imageLab.sources)
          if (s.bytes) {
            const file = addFile('Originals', s.name, s.bytes, extension(s.name))
            resource.files.push({ usage: 'Image Lab source', path: file })
          }
      }
    }
    let illustrations = 0
    if (a.artwork !== false) {
      for (const [i, row] of rows.entries()) {
        const layer = lookup.get(row.id)
        if (!isVector(layer)) continue
        const file = 'Artwork/' + safe(i + 1, row.name) + '.svg'
        const svg = await renderer.svg(artwork(layer, row.name), true)
        put(file, svg)
        row.artwork = file
        illustrations++
        if (illustrations % 12 === 0) await new Promise((r) => setTimeout(r, 0))
      }
    }
    const credits = new Set()
    for (const [i, p] of pages.entries()) {
      const page = Artboards.page(doc, p.id)
      const fields = { id: p.id, name: page.name, width: p.w, height: p.h }
      a.progress?.(i, pages.length, page.name)
      if (a.previews !== false) {
        const width = Math.max(32, Math.min(1440, Math.round(page.w), Math.round((1600 * page.w) / page.h)))
        const img = await renderer.png(page, { width, transparent: false })
        fields.preview = 'Previews/' + safe(i + 1, page.name) + '.png'
        put(fields.preview, bytes(img.bytes), 0)
      }
      manifest.artboards.push(fields)
      for (const credit of renderer.credits(page).split('\n\n'))
        if (credit.trim()) credits.add(credit.trim())
    }
    for (const [i, s] of (doc.sheets || []).entries()) {
      const path = 'Worksheets/' + safe(i + 1, s.name) + '.csv'
      put(path, '\uFEFF' + Worksheets.delimited([s.headers, ...s.rows], ',', true))
      manifest.sheets.push({ id: s.id, name: s.name, rows: s.rows.length, path })
    }
    put('Credits.txt', [...credits].join('\n\n') + '\n')
    put('Manifest.json', JSON.stringify(manifest, null, 2))
    put(
      'Read me.txt',
      [
        'Open this .cfpack directly in Cellfolio. Save a new .cellfolio copy to edit it.',
        'This package includes every page, hidden layers, comments, worksheets, embedded originals and placed images. Share it only with people who should have the complete project.',
        'project.cellfolio contains the editable document. Artwork drawn in Cellfolio, library references and retained editing recipes live there.',
        'Artwork contains optional SVG previews of individual icons, drawings and brushes. Page rotation, projections, page masks and blending with other layers are not represented in those files.',
        'The other files are reference copies. Changing them does not change the document. Use the resource manager to replace a picture.',
        'Image Lab originals are only present when stored in the project. Compiled views, synthetic sources and measurements can have different resolutions.',
        'Review Credits.txt and the original source licenses before publishing. See Manifest.json for placements, asset IDs and paths.',
      ].join('\n\n') + '\n',
    )
    a.progress?.(pages.length, pages.length, 'Compressing project')
    const data = Z.zipSync(files)
    check(
      data.byteLength <= limit,
      'Use fewer pages or smaller originals to keep the package below 128 MB.',
    )
    return {
      data,
      mimeType: 'application/zip',
      report: {
        pages: pages.length,
        placements: rows.length,
        assets: manifest.assets.length,
        worksheets: manifest.sheets.length,
        illustrations,
        files: fileCount,
        uncompressedBytes: total,
        includesOriginals: true,
      },
    }
  }
  const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
    for (let j = 0; j < 8; j++) i = i & 1 ? 0xedb88320 ^ (i >>> 1) : i >>> 1
    return i >>> 0
  })
  function verify(data, expected) {
    let crc = 0xffffffff
    for (const byte of data) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8)
    return (crc ^ 0xffffffff) >>> 0 === expected
  }
  function read(input) {
    const data = typeof input === 'string' ? bytes(input) : input
    const bad = 'Choose a complete .cfpack made with Cellfolio.'
    check(data instanceof Uint8Array && data.length >= 66 && data.length <= limit, bad)
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
    const u16 = (i) => view.getUint16(i, true),
      u32 = (i) => view.getUint32(i, true)
    const end = data.length - 22
    check(
      u32(0) === 0x04034b50 &&
        u32(end) === 0x06054b50 &&
        u16(end + 8) >= 3 &&
        u16(end + 8) === u16(end + 10) &&
        u16(end + 8) <= 12000,
      bad,
    )
    const directory = u32(end + 16),
      size = u32(end + 12)
    check(
      directory >= 30 &&
        size >= 46 &&
        directory + size === end &&
        u32(directory) === 0x02014b50 &&
        u32(directory + 42) === 0,
      bad,
    )
    const flags = u16(6),
      method = u16(8),
      stored = u32(18),
      raw = u32(22)
    const n = u16(26),
      start = 30 + n + u16(28)
    check(
      !(flags & 9) &&
        (method === 0 || method === 8) &&
        raw >= 2 &&
        raw <= limit &&
        stored > 0 &&
        start + stored <= directory,
      bad,
    )
    check(
      raw === u32(directory + 24) && stored === u32(directory + 20) && u32(14) === u32(directory + 16),
      bad,
    )
    check(
      n === name.length &&
        Z.strFromU8(data.subarray(30, 30 + n)) === name &&
        u16(directory + 28) === n &&
        Z.strFromU8(data.subarray(directory + 46, directory + 46 + n)) === name,
      bad,
    )
    const stream = data.subarray(start, start + stored)
    let text
    try {
      const body = method === 0 ? stream : Z.inflateSync(stream, { out: new Uint8Array(raw + 1) })
      check(body.byteLength === raw && verify(body, u32(14)), bad)
      text = new TextDecoder('utf-8', { fatal: true }).decode(body)
    } catch {
      throw Error('The saved project is damaged or incomplete.')
    }
    let d
    try {
      d = JSON.parse(text)
    } catch {
      throw Error(bad)
    }
    check(d && typeof d.name === 'string' && Array.isArray(d.things), bad)
    return d
  }
  async function fromFile(file) {
    check(supported(file) && file.size <= limit, 'Choose a .cfpack under 128 MB.')
    return read(new Uint8Array(await file.arrayBuffer()))
  }
  return { collect, artwork, isVector, summarize, supported, fromFile, bytes, suffix, extension, read }
})()
