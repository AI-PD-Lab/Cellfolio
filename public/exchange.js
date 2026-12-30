// SVG exchange never inserts untrusted markup in the editor. Rebuild a limited
// set of geometry and presentation attributes inside an isolated shadow root.
const svgNS = 'http://www.w3.org/2000/svg',
  linkNS = 'http://www.w3.org/1999/xlink'
const readXML = (source) => {
  if (source.length > 24000000 || /<!ENTITY/i.test(source))
    throw Error('Use an SVG under 24 MB without entities.')
  const root = new DOMParser().parseFromString(source, 'image/svg+xml').documentElement
  if (root.localName !== 'svg' || root.querySelector('parsererror'))
    throw Error('This is not a valid SVG drawing.')
  return root
}
const serializeXML = (el) => new XMLSerializer().serializeToString(el)
function selectionFigure() {
  const objects = current().filter((o) => !o.hidden)
  if (!objects.length) throw Error('Select visible artwork first.')
  const b = geo.box(objects)
  const pad = Math.max(16, ...objects.map((o) => (isLine(o) ? (o.weight || 3) * 6 : o.weight || 0)))
  const w = Math.max(200, Math.ceil(b.w + 2 * pad)),
    h = Math.max(200, Math.ceil(b.h + 2 * pad))
  const things = clone(LayerClips.selection(doc.things,objects))
  Insets.preserve(things, doc.things)
  for (const o of things) {
    o.x += (w - b.w) / 2 - b.x
    o.y += (h - b.h) / 2 - b.y
    if (o.from && (!sel.includes(o.from) || !sel.includes(o.to))) {
      delete o.from
      delete o.to
    }
  }
  const sheets = doc.sheets || [],
    needed = new Set(things.flatMap((o) => [o.chart?.link?.sheet, o.field?.sheet, o.table?.link?.sheet,...SeriesGraph.sources(o.chart)]).filter(Boolean))
  for (const key of needed) {
    const upstream = sheets.find((t) => t.id === key)?.source?.sheet
    if (upstream) needed.add(upstream)
  }
  return engine.validate({
    w,
    h,
    paper: doc.paper,
    swatches: doc.swatches,
    importCredit: doc.importCredit,
    sheets: sheets.filter((t) => needed.has(t.id)),
    name: doc.name.slice(0, 86) + ' selection',
    things,
  })
}
acts.selectionExport = () => {
  try {
    exportBox(selectionFigure())
  } catch (e) {
    toast(e.message)
  }
}
function layerTitle(o) {
  return o.layerName || o.text || o.iconName || (o.key ? nameOf(byId[o.key]) : o.chart?.title || o.diagram?.title || (o.diagram && Diagrams.layouts[o.diagram.layout]) || o.kind)
}
// Make edited paint portable to vector programs that skip CSS filters.
// Duplicate a shared gradient before tinting it so siblings keep their colors.
function expandPaint(source) {
  const probe = document.createElement('canvas').getContext('2d')
  let serial = 0
  function paint(n, k, value) {
    n.style.removeProperty(k)
    n.setAttribute(k, value)
  }
  function lookup(n, k) {
    for (; n?.getAttribute; n = n.parentNode) {
      const value = n.style?.getPropertyValue(k) || n.getAttribute(k)
      if (value) return value
    }
    return k === 'stroke' ? 'none' : '#000000'
  }
  const ref = (v) => v.match(/url\(["']?#([\w.:-]+)/)?.[1]
  for (const n of source.querySelectorAll('[style]')) {
    for (const key of ['stroke', 'fill', 'stroke-width', 'stroke-dasharray', 'opacity', 'display']) {
      if (n.style.getPropertyPriority(key) === 'important') paint(n, key, n.style.getPropertyValue(key))
    }
    const filter = n.style.filter || ''
    if (!filter.includes('brightness(') || !filter.includes('saturate(')) continue
    const factor = (k) => {
      const unit = filter.split(k + '(')[1]?.split(')')[0] || '1'
      return parseFloat(unit) / (unit.includes('%') ? 100 : 1)
    }
    const bright = factor('brightness'),
      sat = factor('saturate')
    const matrix = source.ownerDocument
      .getElementById(ref(filter))
      ?.querySelector('feColorMatrix')
      ?.getAttribute('values')
      ?.split(/\s+/)
      .map(Number)
    function tone(value) {
      if (value === 'none') return value
      probe.fillStyle = '#000000'
      probe.fillStyle = value
      const c = probe.fillStyle
      const rgb = c.startsWith('#')
        ? c
            .slice(1)
            .match(/../g)
            .map((h) => parseInt(h, 16))
        : c.match(/[0-9.]+/g)?.map(Number)
      if (!rgb || rgb.length < 3) return value
      const clip = (x) => Math.max(0, Math.min(255, x))
      const v = [0, 1, 2].map((j) => {
        const k = j * 5
        return clip(
          bright *
            clip(
              matrix
                ? rgb[0] * matrix[k] + rgb[1] * matrix[k + 1] + rgb[2] * matrix[k + 2] + 255 * matrix[k + 4]
                : rgb[j],
            ),
        )
      })
      const l = v[0] * 0.2126 + v[1] * 0.7152 + v[2] * 0.0722
      return (
        '#' +
        v
          .map((x) =>
            Math.round(clip(l + (x - l) * sat))
              .toString(16)
              .padStart(2, '0'),
          )
          .join('') +
        (rgb.length === 4
          ? Math.round(rgb[3] * 255)
              .toString(16)
              .padStart(2, '0')
          : '')
      )
    }
    for (const k of ['fill', 'stroke']) {
      const value = lookup(n, k),
        id = ref(value)
      if (!id) {
        paint(n, k, tone(value))
        continue
      }
      const gradient = source.ownerDocument.getElementById(id)
      if (!gradient?.querySelector('stop')) continue
      const g = gradient.cloneNode(true)
      g.id = 'cf-shaded-' + ++serial
      for (const stop of g.querySelectorAll('stop'))
        paint(stop, 'stop-color', tone(lookup(stop, 'stop-color')))
      gradient.after(g)
      paint(n, k, 'url(#' + g.id + ')')
    }
    n.style.removeProperty('filter')
  }
}

async function layeredSVG(figure, transparent = true) {
  await loadDoc(figure)
  const root = readXML(exportSvg(figure, transparent))
  root.setAttributeNS('http://www.w3.org/2000/xmlns/', 'xmlns:xlink', linkNS)
  const parts = LayerClips.bind(figure.things).filter((o) => !o.hidden && !o.maskLayer)
  let serial = 0
  // Keep the drawing order if old projects interleave unrelated groups.
  // Noncontiguous runs share a key so they can be reunited on import.
  const stack = []
  let folder = 0
  root.setAttribute('data-cf-tree', '1')
  for (const [i, g] of [...root.children].filter((n) => n.localName === 'g').entries()) {
    const o = parts[i],
      title = layerTitle(o).slice(0, 80)
    g.id = 'CF-' + (i + 1) + '-' + title.replace(/[^\w.-]+/g, '-')
    g.setAttribute('data-name', title)
    const nodes = LayerTree.path(o)
    let common = 0
    while (common < nodes.length && stack[common]?.key === nodes[common].id) common++
    stack.length = common
    for (const n of nodes.slice(common)) {
      const wrap = root.ownerDocument.createElementNS(svgNS, 'g')
      const title = n.name || 'Group'
      wrap.id = 'CF-Group-' + ++folder + '-' + title.replace(/[^\w.-]+/g, '-')
      wrap.setAttribute('data-name', title)
      wrap.setAttribute('data-cf-folder', n.id)
      if (n.tag) wrap.setAttribute('data-cf-tag', String(n.tag))
      if (stack.length) stack.at(-1).wrap.append(wrap)
      else root.insertBefore(wrap, g)
      stack.push({ key: n.id, wrap })
    }
    if (stack.length) stack.at(-1).wrap.append(g)
  }
  // Affinity can edit real curves when icons are expanded from the library's
  // SVG images. Namespace each clone's paint servers, masks and local references.
  for (const image of [...root.querySelectorAll('image')]) {
    const href = image.getAttribute('href') || ''
    if (!href.startsWith('data:image/svg+xml')) continue
    const payload = href.slice(href.indexOf(',') + 1)
    const source = readXML(
      href.slice(0, href.indexOf(',')).includes('base64') ? atob(payload) : decodeURIComponent(payload),
    )
    expandPaint(source)
    const vb = source.viewBox.baseVal
    const width = parseFloat(image.getAttribute('width')),
      height = parseFloat(image.getAttribute('height'))
    const prefix = 'asset' + ++serial + '-'
    const g = root.ownerDocument.createElementNS(svgNS, 'g')
    for (const a of ['id', 'style', 'opacity'])
      if (image.hasAttribute(a)) g.setAttribute(a, image.getAttribute(a))
    const sx = width / (vb.width || parseFloat(source.getAttribute('width')) || width)
    const sy = height / (vb.height || parseFloat(source.getAttribute('height')) || height)
    g.setAttribute(
      'transform',
      'translate(' +
        (+image.getAttribute('x') || 0) +
        ' ' +
        (+image.getAttribute('y') || 0) +
        ') scale(' +
        sx +
        ' ' +
        sy +
        ') translate(' +
        -vb.x +
        ' ' +
        -vb.y +
        ')',
    )
    for (const attr of ['fill', 'stroke', 'stroke-width', 'fill-rule', 'stroke-linejoin', 'stroke-linecap'])
      if (source.hasAttribute(attr)) g.setAttribute(attr, source.getAttribute(attr))
    for (const n of source.querySelectorAll('*')) {
      if (n.hasAttribute('data-cf-name')) n.setAttribute('data-name', n.getAttribute('data-cf-name'))
      if (n.id) n.id = prefix + n.id
      for (const a of n.attributes) {
        if (a.localName === 'href' && a.value.startsWith('#')) a.value = '#' + prefix + a.value.slice(1)
        else if (a.value.includes('url('))
          a.value = a.value.replace(/url\(\s*['"]?#([^)'"]+)['"]?\s*\)/g, 'url(#' + prefix + '$1)')
      }
    }
    g.append(...source.childNodes)
    image.replaceWith(g)
  }
  for (const n of root.querySelectorAll('use[href],image[href]')) {
    n.setAttributeNS(linkNS, 'xlink:href', n.getAttribute('href'))
    n.removeAttribute('href')
  }
  const out = serializeXML(root)
  if (out.length > 24000000) throw Error('Export a smaller selection to keep the drawing under 24 MB.')
  return out
}
function cleanSVG(raw) {
  const root = readXML(raw),
    safe = document.createElementNS(svgNS, 'svg')
  const shapes = new Set(
    'svg g path rect ellipse circle polygon polyline line text tspan image defs linearGradient radialGradient stop clipPath mask use symbol title desc'.split(
      ' ',
    ),
  )
  const attrs = new Set(
    'x y x1 y1 x2 y2 dx dy width height viewBox preserveAspectRatio r rx ry cx cy fx fy points d transform gradientTransform gradientUnits offset clipPathUnits id data-name data-group data-cf-tree data-cf-folder data-cf-tag'.split(
      ' ',
    ),
  )
  const style = new Set(
    'fill fill-rule fill-opacity stroke stroke-width stroke-linecap stroke-linejoin stroke-opacity stroke-dasharray font-size font-weight font-style font-family text-anchor opacity display visibility clip-path mask stop-color stop-opacity'.split(
      ' ',
    ),
  )
  let count = 0
  function attr(dest, key, value) {
    if (key === 'href') {
      if (
        /^#[a-zA-Z0-9._:-]+$/.test(value) ||
        (dest.localName === 'image' && /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=\s]+$/i.test(value))
      )
        dest.setAttribute('href', value.replace(/\s/g, ''))
      else throw Error('Embed raster images and remove external links before importing.')
    } else if (attrs.has(key)) dest.setAttribute(key, value)
    else if (style.has(key)) {
      if (
        !/^url\(\s*["']?#[\w.:-]+["']?\s*\)$/i.test(value) &&
        (/url|var\(|[\\{}@;]|\/\*/i.test(value) || value.length > 240)
      )
        throw Error('Unsupported SVG paint. Export using local colors.')
      dest.setAttribute(key, value)
    }
  }
  function copy(src, dest, depth) {
    if (depth > 60 || ++count > 18000) throw Error('Simplify this drawing or export individual panels.')
    for (const a of [...src.attributes].sort(
      (a, b) => Number(a.localName === 'style') - Number(b.localName === 'style'),
    )) {
      if (a.localName === 'style') {
        for (const rule of a.value.split(';')) {
          const k = rule.indexOf(':')
          if (k > 0)
            attr(
              dest,
              rule.slice(0, k).trim(),
              rule
                .slice(k + 1)
                .trim()
                .replace(/!important$/i, ''),
            )
        }
      } else attr(dest, a.localName, a.value)
    }
    for (const n of src.childNodes) {
      if (n.nodeType === 3) {
        dest.append(document.createTextNode(n.nodeValue))
        continue
      }
      if (n.nodeType !== 1) continue
      if (['script', 'foreignObject', 'animate', 'set', 'iframe', 'style'].includes(n.localName))
        throw Error('Export SVG with inline attributes and without scripts or style sheets.')
      if (!shapes.has(n.localName)) continue
      const el = document.createElementNS(svgNS, n.localName)
      copy(n, el, depth + 1)
      dest.append(el)
    }
  }
  copy(root, safe, 0)
  if (safe.querySelectorAll('use').length > 1600)
    throw Error('Expand symbols before importing this drawing.')
  return safe
}
async function importLayeredSVG(raw, name) {
  const root = cleanSVG(raw)
  const vb = root.viewBox.baseVal
  const w0 = vb.width || parseFloat(root.getAttribute('width')),
    h0 = vb.height || parseFloat(root.getAttribute('height'))
  if (!(w0 > 0 && h0 > 0 && Number.isFinite(w0 + h0)))
    throw Error('This SVG needs a viewBox or dimensions.')
  const factor = Math.min(5000 / Math.max(w0, h0), Math.max(1, 200 / Math.min(w0, h0)))
  const w = Math.max(200, Math.ceil(factor * w0)),
    h = Math.max(200, Math.ceil(factor * h0))
  if (!vb.width) root.setAttribute('viewBox', '0 0 ' + w0 + ' ' + h0)
  root.setAttribute('width', w)
  root.setAttribute('height', h)
  const holder = document.createElement('div')
  holder.style.cssText =
    'position:fixed;left:-6000px;top:0;pointer-events:none;opacity:0;contain:strict;width:5000px;height:5000px;'
  const shadow = holder.attachShadow({ mode: 'closed' })
  shadow.append(root)
  document.body.append(holder)
  const things = [],
    notes = new Set(),
    groups = new Map()
  const probe = document.createElement('canvas').getContext('2d')
  function hex(v) {
    if (v === 'none') return null
    probe.fillStyle = '#000000'
    probe.fillStyle = v
    if (probe.fillStyle[0] === '#') return probe.fillStyle
    const rgb = probe.fillStyle.match(/[0-9.]+/g)
    return (
      '#' +
      rgb
        .slice(0, 3)
        .map((n) => Math.round(+n).toString(16).padStart(2, '0'))
        .join('')
    )
  }
  const ignored = new Set([
    'title',
    'desc',
    'defs',
    'symbol',
    'linearGradient',
    'radialGradient',
    'mask',
    'clipPath',
  ])
  const added = (o, g, title) => {
    if (g.length) LayerTree.put(o, g)
    if (title) o.layerName = title.slice(0, 100)
    things.push(o)
    if (things.length > 1500) throw Error('This SVG exceeds 1,500 layers. Export one panel at a time.')
  }
  try {
    const fallback = async (el, title, g) => {
      // Render only the unsupported subtree, retaining sibling objects as vectors.
      const wrap = root.cloneNode(false)
      for (const defs of root.querySelectorAll('defs')) wrap.append(defs.cloneNode(true))
      let copy = el.cloneNode(true)
      for (let n = el.parentElement; n && n !== root; n = n.parentElement) {
        const up = n.cloneNode(false)
        up.append(copy)
        copy = up
      }
      wrap.append(copy)
      const img = new Image()
      const url = URL.createObjectURL(new Blob([serializeXML(wrap)], { type: 'image/svg+xml' }))
      img.src = url
      try {
        await img.decode()
      } finally {
        URL.revokeObjectURL(url)
      }
      const m = el.getScreenCTM(),
        b = el.getBBox(),
        ref = root.getBoundingClientRect()
      const bounds = new DOMRect(b.x, b.y, b.width, b.height)
      const corners = [
        [bounds.left, bounds.top],
        [bounds.right, bounds.top],
        [bounds.left, bounds.bottom],
        [bounds.right, bounds.bottom],
      ].map(([x, y]) => new DOMPoint(x, y).matrixTransform(m))
      const x = Math.floor(Math.min(...corners.map((p) => p.x)) - ref.left) - 4,
        y = Math.floor(Math.min(...corners.map((p) => p.y)) - ref.top) - 4
      const width = Math.ceil(Math.max(...corners.map((p) => p.x)) - ref.left) - x + 4,
        height = Math.ceil(Math.max(...corners.map((p) => p.y)) - ref.top) - y + 4
      if (width > 6000 || height > 6000) throw Error('Simplify oversized effects.')
      const canvas = document.createElement('canvas'),
        s = Math.min(2, 2400 / Math.max(width, height))
      canvas.width = Math.ceil(width * s)
      canvas.height = Math.ceil(height * s)
      canvas.getContext('2d').drawImage(img, -x * s, -y * s, w * s, h * s)
      added(item('image', x, y, width, height, { src: canvas.toDataURL() }), g, title)
      notes.add('Complex effects, symbols or masks were rendered as image layers.')
    }
    async function walk(el, alpha = 1, g = [], title = '') {
      const tag = el.localName
      if (ignored.has(tag)) return
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden') return
      alpha *= Number(cs.opacity)
      if (!alpha) return
      title = el.getAttribute('data-name') || el.id || title
      const key = el.getAttribute('data-cf-folder'),
        legacy = el.getAttribute('data-group')
      const marked = el.getAttribute('data-name') || el.id
      const external =
        !root.hasAttribute('data-cf-tree') &&
        tag === 'g' &&
        el !== root &&
        (marked || (el.children.length > 1 && el.children.length < 150))
      if ((key || legacy || external) && g.length < 24) {
        const parent = g.at(-1)?.id || 'root'
        const ref = parent + '/' + (key || legacy || id())
        if (!groups.has(ref)) {
          const tag = Number(el.getAttribute('data-cf-tag'))
          const name = marked?.trim().slice(0, 100)
          groups.set(ref, {
            id: id(),
            ...(name && !legacy ? { name } : {}),
            ...(Number.isInteger(tag) && tag > 0 && tag <= 7 ? { tag } : {}),
          })
        }
        g = [...g, groups.get(ref)]
      }
      if (
        el.hasAttribute('clip-path') ||
        el.hasAttribute('mask') ||
        tag === 'use' ||
        /^url/.test(cs.fill) ||
        /^url/.test(cs.stroke)
      )
        return fallback(el, title, g)
      if (tag === 'g' || tag === 'svg') {
        for (const child of el.children) await walk(child, alpha, g, title)
        return
      }
      const b = el.getBBox(),
        ref = root.getBoundingClientRect(),
        m = el.getScreenCTM()
      if (!m) return
      m.e -= ref.left
      m.f -= ref.top
      const sx = Math.hypot(m.a, m.b),
        sy = Math.hypot(m.c, m.d)
      if (!(sx && sy)) return
      const rot = (Math.atan2(m.b, m.a) * 180) / Math.PI
      const center = new DOMPoint(b.x + b.width / 2, b.y + b.height / 2).matrixTransform(m)
      const width = b.width * sx,
        height = b.height * sy
      const fill = hex(cs.fill),
        stroke = hex(cs.stroke)
      const v = {
        rot,
        opacity: Math.min(1, alpha * Number(fill ? cs.fillOpacity : cs.strokeOpacity)),
        color: fill || '#000000',
      }
      if (!fill) v.noFill = true
      if (stroke) {
        v.stroke = stroke
        v.weight = Math.max(0.1, Math.min(100, parseFloat(cs.strokeWidth) * sx))
      }
      const shape = (kind, props) =>
        added(
          item(kind, center.x - width / 2, center.y - height / 2, width, height, { ...v, ...props }),
          g,
          title,
        )
      if (tag === 'text') {
        if (!el.textContent.trim()) return
        if (el.querySelector('tspan[x],tspan[y]')) return fallback(el, title, g)
        const st = getComputedStyle(el.querySelector('tspan') || el)
        const fs = parseFloat(st.fontSize) * sy
        if (!fs) return
        const family =
          st.fontFamily
            .split(',')
            .map((s) => s.replace(/['"]/g, '').trim())
            .find((f) =>
              ['Helvetica', 'Arial', 'Georgia', 'Times New Roman', 'Verdana', 'Courier New'].includes(f),
            ) || 'Arial'
        return shape('text', {
          text: el.textContent,
          fs,
          bold: +st.fontWeight >= 600,
          italic: st.fontStyle === 'italic',
          family,
          color: hex(st.fill) || v.color,
          align: 'middle',
        })
      }
      if (tag === 'image') {
        const src = el.getAttribute('href')
        if (!src) return
        if (!src.startsWith('data:')) return fallback(el, title, g)
        return shape('image', { src })
      }
      if (cs.strokeDasharray !== 'none' && stroke) {
        if (tag === 'rect' || tag === 'ellipse' || tag === 'circle') return fallback(el, title, g)
        v.dashes = cs.strokeDasharray
          .split(/[,\s]+/)
          .filter(Boolean)
          .map(parseFloat)
      }
      if (tag === 'rect' || tag === 'circle' || tag === 'ellipse') {
        if (Math.abs(m.a * m.c + m.b * m.d) > sx * sy * 0.001) return fallback(el, title, g)
        return shape(tag === 'rect' ? 'rect' : 'ellipse', {
          radius: Math.max(0, (parseFloat(el.getAttribute('rx')) || 0) * sx),
        })
      }
      let d = el.getAttribute('d')?.trim()
      if (tag === 'line')
        d = 'M' + ['x1', 'y1', 'x2', 'y2'].map((k) => parseFloat(el.getAttribute(k)) || 0).join(' ')
      if (tag === 'polygon' || tag === 'polyline')
        d = 'M' + el.getAttribute('points') + (tag === 'polygon' ? 'Z' : '')
      if (!d) return
      const x = Math.min(
        ...[b.x, b.x + b.width].flatMap((a) => [b.y, b.y + b.height].map((c) => a * m.a + c * m.c + m.e)),
      )
      const y = Math.min(
        ...[b.x, b.x + b.width].flatMap((a) => [b.y, b.y + b.height].map((c) => a * m.b + c * m.d + m.f)),
      )
      const dw = Math.max(0.1, Math.abs(b.width * m.a) + Math.abs(b.height * m.c)),
        dh = Math.max(0.1, Math.abs(b.width * m.b) + Math.abs(b.height * m.d))
      if (stroke) v.weight = parseFloat(cs.strokeWidth)
      added(
        item('path', x, y, dw, dh, {
          ...v,
          rot: 0,
          d,
          matrix: [m.a / dw, m.b / dh, m.c / dw, m.d / dh, (m.e - x) / dw, (m.f - y) / dh],
          cap: cs.strokeLinecap,
          join: cs.strokeLinejoin,
          evenOdd: cs.fillRule === 'evenodd',
        }),
        g,
        title,
      )
    }
    await walk(root)
    if (!things.length) throw Error('No visible artwork was found.')
    const project = engine.validate({
      name: name.replace(/\.[^.]+$/, '').slice(0, 100) || 'Imported figure',
      w,
      h,
      things,
      importCredit: root.querySelector('desc')?.textContent,
    })
    return { project, notes: [...notes] }
  } finally {
    holder.remove()
  }
}
async function previewVector(raw, name) {
  return previewArtwork(await importLayeredSVG(raw, name))
}
async function importLayerFile(file) {
  try {
    if (file.size > 64 * 1024 * 1024) throw Error('Use a layered file up to 64 MiB.')
    const answer = await LabUI.request('layer_document', {
      file: { name: file.name, bytes: await LabUI.fileBytes(file) },
      pixels: true,
    })
    const { project, notes } = LayerDocuments.project(answer, file.name)
    return previewArtwork({ project: engine.validate(project), notes })
  } catch (e) {
    toast(e.message || 'This document could not be opened.')
  }
}
function previewArtwork({ project, notes }) {
  const counts = new Map()
  for (const o of project.things) counts.set(o.kind, (counts.get(o.kind) || 0) + 1)
  const summary = [...counts]
    .map(([key, n]) => n + ' ' + key + (n === 1 || key === 'text' ? '' : 's'))
    .join(' · ')
  if (dialog.open) dialog.close()
  modal(
    'Import artwork',
    '<div class="exchange"><div id="plotPreview">' +
      miniSvg(project) +
      '</div><p>' +
      esc(summary) +
      '</p><p>' +
      esc(notes.join(' ')) +
      ' Check text, colors, effects and positions before use.</p><label>Destination<select id="vectorTarget"><option value="new">New editable figure</option>' +
      (home.hidden && project.things.length + doc.things.length <= 1500
        ? '<option value="add">Add as a group to this figure</option>'
        : '') +
      '</select></label></div>',
    'Import',
    () => {
      if ($('#vectorTarget').value === 'new') replaceDoc(project)
      else {
        const group = id(),
          things = project.things
        const scale = Math.min((0.85 * doc.w) / project.w, (0.85 * doc.h) / project.h)
        geo.transform(things, clone(things), { x: 0, y: 0, w: project.w, h: project.h }, scale, 0, [
          doc.w / 2,
          doc.h / 2,
        ])
        LayerTree.wrap(things, { id: group, name: project.name || 'Placed figure' })
        inserted(...things)
        if (project.importCredit) {
          doc.importCredit = [doc.importCredit, project.importCredit]
            .filter(Boolean)
            .join('\n')
            .slice(0, 32000)
          finish()
        }
      }
    },
  )
}
async function importSVGFile(file) {
  try {
    if (file.size > 24000000) throw Error('Use an SVG under 24 MB.')
    await previewVector(await file.text(), file.name)
  } catch (e) {
    toast(e.message || 'Could not read the SVG.')
  }
}
function pickVector(accept, callback) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = accept
  input.onchange = () => {
    if (input.files[0]) callback(input.files[0])
  }
  input.click()
}
acts.openVector = () =>
  pickVector('.svg,.psd,.ora', (file) =>
    /\.svg$/i.test(file.name) ? importSVGFile(file) : importLayerFile(file),
  )
acts.affinity = () => affinityDialog(doc)
async function exchangeRequest(action, body, ext = '') {
  const r = await fetch('/api/affinity?action=' + action + '&ext=' + encodeURIComponent(ext), {
    method: 'POST',
    headers: { 'X-Cellfolio-Exchange': '1', 'Content-Type': 'application/octet-stream' },
    body,
  })
  if (!r.ok) throw Error((await r.json()).error || 'Could not complete the transfer.')
  return action === 'collect' ? r.blob() : r.json()
}
function affinityTransferDialog(figure, nativeFile) {
  const desktop = location.protocol === 'cellfolio:'
  modal(
    'Affinity projects',
    '<div class="exchange"><p>Move artwork between editors with live text, vector shapes and named layers. Save a Cellfolio copy to preserve chart data and brush controls.</p><div class="exchangeActions"><button type="button" class="primary" id="sendAffinity" hidden>Open in Affinity</button><button type="button" id="saveLayered">Save layered SVG</button><button type="button" id="openLayered">Import SVG, PSD or ORA</button></div><p>In Affinity, use File → Save As for a native project. To bring edits back, export as SVG with text preserved and import it here.</p>' +
      (desktop
        ? '<h3>Native files via Affinity</h3><div id="nativeControls"><button type="button" id="saveNative">Export .af</button><button type="button" id="loadNative">Import Affinity file</button></div><details id="setupAffinity"><summary>Set up Cellfolio Exchange in Affinity</summary><ol><li>Use desktop Affinity with scripting enabled. Allow file access to this folder in Settings → Scripting.<br><code id="exchangePath"></code></li><li>Copy the script below. In Affinity’s Script Editor, paste it into a new CommonJS script with file access. Save it as <b>Cellfolio Exchange</b>. It needs no network access.</li><li>Prepare an export or import here. Run the saved script once, then return to Cellfolio and collect the result.</li></ol><textarea readonly aria-label="Cellfolio Exchange script" id="exchangeScript"></textarea><button type="button" id="copyExchange">Copy script</button></details><button type="button" id="showFolder">Show exchange folder</button><div id="queued" hidden><button type="button" class="primary" id="collectExchange">Collect result</button><button type="button" id="cancelExchange">Cancel transfer</button></div>'
        : '<p>Use the Cellfolio desktop app with Affinity installed for native .af transfers.</p>') +
      '<p id="exchangeStatus" role="status"></p></div>',
  )
  const el = $('.exchange'),
    status = $('#exchangeStatus'),
    queue = $('#queued'),
    controls = $('#nativeControls')
  const here = () => dialog.open && el.isConnected
  let pending = false,
    loading = false
  const stop = async () => {
    if (pending) {
      pending = false
      await exchangeRequest('cancel')
    }
  }
  // An earlier export dialog may still have a queued close event.
  const closed = () => {
    if (here()) return
    dialog.removeEventListener('close', closed)
    stop().catch(() => {})
  }
  dialog.addEventListener('close', closed)
  const run = async (fn) => {
    if (loading) return
    loading = true
    for (const b of el.querySelectorAll('button')) b.disabled = true
    status.textContent = 'Preparing artwork…'
    try {
      await fn()
    } catch (e) {
      status.textContent = e.message
    } finally {
      loading = false
      for (const b of el.querySelectorAll('button')) b.disabled = false
    }
  }
  $('#saveLayered').onclick = () =>
    run(async () => {
      download(await layeredSVG(figure), 'image/svg+xml', 'svg', figure.name)
      status.textContent = 'Layered SVG ready. Open it in Affinity to edit.'
    })
  $('#openLayered').onclick = acts.openVector
  if (!desktop) return
  const stage = (file) =>
    run(async () => {
      if (file?.size > 128 * 1024 * 1024) throw Error('Choose a project under 128 MB.')
      const ext = file ? file.name.split('.').pop().toLowerCase() : 'svg'
      const body = file || (await layeredSVG(figure))
      if (!here()) return
      await exchangeRequest('stage', body, ext)
      pending = true
      if (!here()) return stop()
      queue.hidden = false
      controls.hidden = true
      status.textContent =
        'Run Cellfolio Exchange in Affinity, then click Collect result. Keep this window open.'
      $('#collectExchange').onclick = () =>
        run(async () => {
          const result = await exchangeRequest('collect')
          if (!here()) return
          if (file) await previewVector(await result.text(), file.name)
          else {
            download(result, 'application/octet-stream', 'af', figure.name)
            status.textContent = 'Affinity project downloaded.'
          }
          await stop()
          queue.hidden = true
          controls.hidden = false
        })
    })
  $('#cancelExchange').onclick = () =>
    run(async () => {
      await stop()
      queue.hidden = true
      controls.hidden = false
      status.textContent = 'Transfer canceled.'
    })
  $('#loadNative').onclick = () => pickVector('.af,.afdesign,.afphoto,.afpub', stage)
  $('#saveNative').onclick = () => stage()
  $('#showFolder').onclick = async () => {
    try {
      await exchangeRequest('folder')
    } catch (e) {
      status.textContent = e.message
    }
  }
  $('#copyExchange').onclick = () => {
    $('#exchangeScript').select()
    status.textContent = document.execCommand('copy')
      ? 'Script copied.'
      : 'Copy the selected script with Ctrl+C or ⌘C.'
  }
  exchangeRequest('info')
    .then(({ script, folder, mac }) => {
      if (!here()) return
      $('#exchangeScript').value = script
      $('#exchangePath').textContent = folder
      $('#sendAffinity').hidden = !mac
      $('#sendAffinity').onclick = () =>
        run(async () => {
          await exchangeRequest('send', await layeredSVG(figure), 'svg')
          status.textContent =
            'SVG saved in the exchange folder. Choose File → Save As in Affinity to create a native .af file.'
        })
      if (nativeFile) stage(nativeFile)
    })
    .catch((e) => {
      status.textContent = e.message
    })
}
