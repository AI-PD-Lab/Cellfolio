// Chemical exchange is limited to explicit atoms and bonds. Text, embedded
// objects and commands from source documents are never imported or executed.
// The binary and XML readers use the published ChemDraw CDX SDK tag tables.
const ChemicalFiles = (() => {
  const maxBytes = 3 * 1024 * 1024
  const types = ['smiles', 'mol', 'mol3', 'sdf', 'cdxml', 'cdx']
  const displays = [
    'Solid',
    'Dash',
    'Hash',
    'WedgedHashBegin',
    'WedgedHashEnd',
    'Bold',
    'WedgeBegin',
    'WedgeEnd',
    'Wavy',
    'HollowWedgeBegin',
    'HollowWedgeEnd',
    'WavyWedgeBegin',
    'WavyWedgeEnd',
    'Dot',
    'DashDot',
  ]
  const radicals = ['None', 'Singlet', 'Doublet', 'Triplet']
  const fail = (ok, message) => {
    if (!ok) throw Error(message)
  }
  function fragments(data) {
    const rows = data.replace(/\r\n?/g, '\n').split(/^\$\$\$\$[ \t]*\n?/m)
    if (!rows.at(-1).trim()) rows.pop()
    fail(rows.length <= 1000, 'Choose an SDF with at most 1,000 records.')
    return rows
  }
  function selectRecord(list, record) {
    const i = record ?? 1
    fail(
      Number.isInteger(i) && i >= 1 && i <= list.length,
      'Choose a record from 1 to ' + list.length + '.',
    )
    return list[i - 1]
  }
  function parseText(input) {
    const { type, text, record } = input
    fail(
      typeof text === 'string' && text.length > 0 && text.length <= maxBytes && !text.includes('\0'),
      'Choose a structure file up to 3 MB.',
    )
    const data = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
    let rows
    if (type === 'smiles') {
      rows = data
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('#'))
      fail(rows.length <= 1000, 'Choose up to 1,000 SMILES records.')
      const line = selectRecord(rows, record)
      return {
        type: 'smiles',
        text: line.split(/\s+/)[0],
        records: rows.length,
        title: line
          .replace(/^\S+\s*/, '')
          .trim()
          .slice(0, 100),
      }
    }
    fail(['mol', 'mol3', 'sdf'].includes(type), 'Choose a known structure format.')
    rows = fragments(data)
    const source = selectRecord(rows, record)
    const end = /^M  END[ \t]*$/m.exec(source)
    fail(end, 'The structure block has no M  END line.')
    const block = source.slice(0, end.index + end[0].length) + '\n',
      lines = block.split('\n')
    const ix = lines.slice(0, 6).findIndex((l) => /V[23]000\s*$/.test(l))
    fail(ix >= 0 && block.length <= 1000000, 'Choose a valid V2000 or V3000 structure block up to 1 MB.')
    const counts = lines[ix].includes('V3000')
      ? /^M  V30 COUNTS +(\d+) +(\d+) /m.exec(block)
      : ['', lines[ix].slice(0, 3).trim(), lines[ix].slice(3, 6).trim()]
    fail(
      counts &&
        /^\d+$/.test(counts[1]) &&
        /^\d+$/.test(counts[2]) &&
        +counts[1] > 0 &&
        +counts[1] <= Chemistry.MAX_ATOMS &&
        +counts[2] <= Chemistry.MAX_BONDS,
      'Check the atom and bond counts. Use up to ' + Chemistry.MAX_ATOMS + ' atoms.',
    )
    fail(
      !/^(?:A  |M  (?:ALS|STY|RGP|LIN)|M  V30 BEGIN SGROUP)/m.test(block),
      'Use explicit atoms in place of aliases, polymer or query groups.',
    )
    return {
      type: 'mol',
      text: '\n'.repeat(Math.max(0, 3 - ix)) + lines.slice(Math.max(0, ix - 3)).join('\n'),
      records: rows.length,
      title: ix >= 3 ? lines[ix - 3].trim().slice(0, 100) : '',
      notes:
        type === 'sdf'
          ? ['Only the selected structure is retained. SDF property fields stay in the source file.']
          : [],
    }
  }
  function page() {
    return { nodes: [], links: [], other: false }
  }
  function xml(source, Parser) {
    fail(
      typeof source === 'string' && source.length <= maxBytes && typeof Parser === 'function',
      'Choose a CDXML file up to 3 MB.',
    )
    const text = source.replace(/<!DOCTYPE\s+CDXML\s+SYSTEM\s+["'][^"'<>[\]]{0,240}["']\s*>/i, '')
    fail(
      !/<!\s*(?:DOCTYPE|ENTITY)|<\?xml-stylesheet/i.test(text),
      'Do not include XML entities or stylesheets.',
    )
    let dom
    try {
      dom = new Parser({
        onError: () => {
          throw Error('XML')
        },
      }).parseFromString(text, 'application/xml')
    } catch {
      throw Error('Check the CDXML document syntax.')
    }
    const root = dom.documentElement
    fail(
      root?.localName === 'CDXML' && !dom.getElementsByTagName('parsererror').length,
      'Choose a CDXML drawing.',
    )
    const pages = []
    let visited = 0
    function walk(node, pg, depth = 0) {
      fail(depth < 64 && ++visited < 40000, 'This document has too many nested groups.')
      const get = (k, fallback = '') => (node.hasAttribute(k) ? node.getAttribute(k) : fallback)
      switch (node.localName) {
        case 'page':
          pg = page()
          pages.push(pg)
          break
        case 'n': {
          fail(pg, 'The atom is outside the drawing page.')
          const kind = get('NodeType', 'Element')
          fail(
            kind === 'Element' &&
              !node.getElementsByTagName('fragment').length &&
              !node.hasAttribute('GenericNickname'),
            'This file contains an alias, connection point or query atom. Use explicit elements for the sketch.',
          )
          const p = get('p').trim().split(/\s+/)
          fail(p.length === 2, 'A node is missing its two-dimensional position.')
          const rad = get('Radical', 'None')
          pg.nodes.push({
            id: get('id'),
            x: Number(p[0]),
            y: Number(p[1]),
            element: Number(get('Element', 6)),
            charge: Number(get('Charge', 0)),
            isotope: Number(get('Isotope', 0)),
            radical: radicals.indexOf(rad),
            h: get('NumHydrogens', null),
          })
          return
        }
        case 'b':
          fail(pg, 'The bond is outside the drawing page.')
          pg.links.push({
            from: get('B'),
            to: get('E'),
            order: get('Order', '1'),
            display: get('Display', 'Solid'),
          })
          return
        case 'CDXML':
        case 'group':
        case 'fragment':
          break
        default:
          if (pg) pg.other = true
          return
      }
      for (let child = node.firstChild; child; child = child.nextSibling)
        if (child.nodeType === 1) walk(child, pg, depth + 1)
    }
    walk(root, null)
    return pages
  }
  function binary(bytes) {
    fail(
      bytes instanceof Uint8Array &&
        bytes.length <= maxBytes &&
        bytes.length > 33 &&
        String.fromCharCode(...bytes.slice(0, 8)) === 'VjCD0100',
      'Choose a ChemDraw CDX drawing up to 3 MB.',
    )
    const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    let off = 28,
      tags = 0,
      ended = false
    const read = (size, signed = false) => {
      fail(off + size <= bytes.length, 'A CDX property is truncated.')
      const v = data['get' + (signed ? 'Int' : 'Uint') + 8 * size](off, true)
      off += size
      return v
    }
    const pages = [],
      stack = []
    while (off < bytes.length) {
      fail(++tags <= 100000 && stack.length <= 64, 'The CDX object tree is too large.')
      const tag = read(2),
        top = stack.at(-1)
      if (!tag) {
        if (!top) {
          ended = true
          break
        }
        stack.pop()
        continue
      }
      if (tag >= 0x8000) {
        const id = String(read(4)),
          ctx = { tag, pg: top?.pg }
        if (!top) fail(tag === 0x8000, 'This is not a CDX document.')
        if (tag === 0x8001) {
          ctx.pg = page()
          pages.push(ctx.pg)
        }
        if (tag === 0x8004) {
          fail(ctx.pg && top?.tag === 0x8003, 'Choose a CDX file with explicit atom fragments.')
          ctx.node = { id, element: 6, charge: 0, isotope: 0, radical: 0 }
          ctx.pg.nodes.push(ctx.node)
        } else if (tag === 0x8005) {
          fail(ctx.pg && top?.tag === 0x8003, 'A bond is outside its fragment.')
          ctx.bond = { order: '1', display: 'Solid' }
          ctx.pg.links.push(ctx.bond)
        } else if (tag === 0x8003 && top?.node)
          throw Error('Expand abbreviated groups before importing this drawing.')
        else if (ctx.pg && tag > 0x8005 && !top?.node) ctx.pg.other = true
        stack.push(ctx)
        continue
      }
      fail(top, 'Unexpected CDX property.')
      let size = read(2)
      if (size === 65535) size = read(4)
      const stop = off + size
      fail(stop <= bytes.length, 'A CDX property extends beyond the file.')
      const val = (signed = false) => {
        fail([1, 2, 4].includes(size), 'Invalid CDX number.')
        return read(size, signed)
      }
      const a = top.node,
        b = top.bond
      if (a) {
        if (tag === 0x0200 && size === 8) {
          a.y = read(4, true) / 65536
          a.x = read(4, true) / 65536
        }
        if (tag === 0x0400) fail(val() === 1, 'Only explicit elements are supported in CDX files.')
        if (tag === 0x0402) a.element = val()
        if (tag === 0x0420) a.isotope = val()
        if (tag === 0x0421) a.charge = val(true)
        if (tag === 0x0422) a.radical = val()
        if (tag === 0x042b) a.h = val()
      }
      if (b) {
        if (tag === 0x0604) b.from = String(val())
        if (tag === 0x0605) b.to = String(val())
        if (tag === 0x0600) b.order = { 1: '1', 2: '2', 4: '3', 128: '1.5', 4096: 'dative' }[val()]
        if (tag === 0x0601) b.display = displays[val()]
      }
      off = stop
    }
    fail(!stack.length && (!ended || !bytes.slice(off).some(Boolean)), 'The CDX drawing is incomplete.')
    return pages
  }
  function readPage(pages, record, style) {
    const page = selectRecord(pages, record),
      notes = []
    fail(
      page.nodes.length &&
        page.nodes.length <= Chemistry.MAX_ATOMS &&
        page.links.length <= Chemistry.MAX_BONDS,
      'Choose a page with 1 to ' + Chemistry.MAX_ATOMS + ' atoms.',
    )
    const ids = new Map()
    const atoms = page.nodes.map((a, i) => {
      fail(/^\d{1,10}$/.test(a.id) && !ids.has(a.id), 'Each atom needs a unique numeric ID.')
      fail(
        Number.isFinite(a.x) && Number.isFinite(a.y) && Number.isInteger(a.element),
        'Check the atom position and element.',
      )
      ids.set(a.id, i)
      return {
        element: Chemistry.elements[a.element - 1],
        charge: a.charge,
        isotope: a.isotope,
        radical: a.radical,
        x: a.x,
        y: a.y,
        ...(a.h == null ? {} : { h: Number(a.h) }),
      }
    })
    const bonds = page.links.map((b) => {
      let from = ids.get(b.from),
        to = ids.get(b.to)
      fail(from != null && to != null, 'A bond refers to a missing atom.')
      let type = new Map([
        ['1', 'single'],
        ['2', 'double'],
        ['3', 'triple'],
        ['dative', 'dative'],
        ['1.5', 'aromatic'],
      ]).get(b.order)
      fail(type && displays.includes(b.display), 'This file contains an unsupported bond type or display.')
      if (/^(?:Hollow)?Wedge(?:dHash)?(?:Begin|End)$/.test(b.display)) {
        fail(type === 'single', 'A wedge must be a single bond.')
        if (b.display.endsWith('End')) [from, to] = [to, from]
        type = b.display.includes('Hash') ? 'down' : 'up'
      } else if (b.display === 'Wavy' && type === 'double') type = 'cross'
      else if (b.display !== 'Solid')
        notes.push('Converted decorative or unspecified bond marks to the indicated bond order.')
      return { from, to, type }
    })
    if (page.other)
      notes.push(
        'Only atoms and bonds were imported. Page graphics and annotations stay in the original file.',
      )
    return {
      type: 'graph',
      chemical: Chemistry.normalize(Chemistry.standardize({ atoms, bonds, style })),
      records: pages.length,
      notes: [...new Set(notes)],
    }
  }
  function prepare(input, Parser) {
    fail(input && typeof input === 'object' && !Array.isArray(input), 'Choose a structure.')
    const { type, style, chemical, record, action, format, name } = input
    fail(!format || types.includes(format), 'Choose a supported structure format.')
    let job
    if (type === 'graph') {
      const c = Chemistry.normalize(chemical)
      if (style) c.style = Chemistry.settings(style)
      job = { type, chemical: c }
    } else if (type === 'cdxml' || type === 'cdx')
      job = readPage(type === 'cdxml' ? xml(input.text, Parser) : binary(input.bytes), record, style)
    else job = { ...parseText(input), style: Chemistry.settings(style) }
    return { ...job, action, format, name: typeof name === 'string' ? name.slice(0, 100) : job.title }
  }
  function dataset(g) {
    const box = Chemistry.extent(g.atoms),
      f = 0.5
    fail(box.w * f < 32000 && box.h * f < 32000, 'Scale down this structure to exchange it.')
    fail(
      !g.atoms.some((a) => a.stereo || a.map || a.valence != null),
      'Use MOL V3000 for mapped atoms, custom valence or stereo groups.',
    )
    const nodes = g.atoms.map((a, i) => ({
      id: i + 10,
      x: 36 + (a.x - box.x) * f,
      y: 36 + (a.y - box.y) * f,
      element: Chemistry.elements.indexOf(a.element) + 1,
      charge: a.charge,
      isotope: a.isotope,
      radical: a.radical,
      h: a.h,
    }))
    const links = g.bonds.map(({ from, to, type }, i) => ({
      id: i + nodes.length + 10,
      from: from + 10,
      to: to + 10,
      order: { double: '2', cross: '2', triple: '3', dative: 'dative', aromatic: '1.5' }[type] || '1',
      display: { up: 'WedgeBegin', down: 'WedgedHashBegin', cross: 'Wavy' }[type] || 'Solid',
    }))
    return { nodes, links, w: Math.ceil(box.w * f) + 72, h: Math.ceil(box.h * f) + 72 }
  }
  function writeText(g) {
    const { nodes, links, w, h } = dataset(g)
    const lines = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<CDXML BondLength="20" LineWidth="1" BoldWidth="3" LabelSize="9" LabelFont="3">',
      '<fonttable><font id="3" charset="iso-8859-1" name="Arial"/></fonttable>',
      '<page id="1" BoundingBox="0 0 ' + w + ' ' + h + '"><fragment id="2">',
    ]
    for (const a of nodes) {
      lines.push(
        '<n id="' +
          a.id +
          '" p="' +
          a.x.toFixed(4) +
          ' ' +
          a.y.toFixed(4) +
          '" Element="' +
          a.element +
          '"' +
          (a.charge ? ' Charge="' + a.charge + '"' : '') +
          (a.isotope ? ' Isotope="' + a.isotope + '"' : '') +
          (a.radical ? ' Radical="' + radicals[a.radical] + '"' : '') +
          (a.h != null ? ' NumHydrogens="' + a.h + '"' : '') +
          '/>',
      )
    }
    for (const b of links)
      lines.push(
        '<b id="' +
          b.id +
          '" B="' +
          b.from +
          '" E="' +
          b.to +
          '" Order="' +
          b.order +
          '" Display="' +
          b.display +
          '"/>',
      )
    lines.push('</fragment></page></CDXML>', '')
    return lines.join('\n')
  }
  function writeBytes(g) {
    const { nodes, links } = dataset(g),
      out = []
    function put(v, n = 2) {
      for (let i = 0; i < n; i++) out.push((v >>> (i * 8)) & 255)
    }
    function obj(k, id) {
      put(k)
      put(id, 4)
    }
    function prop(k, v, len = 2) {
      put(k)
      put(len)
      put(v, len)
    }
    for (const l of 'VjCD0100') put(l.charCodeAt(0), 1)
    put(0x01020304, 4)
    for (let i = 0; i < 4; i++) put(0, 4)
    obj(0x8000, 0)
    obj(0x8001, 1)
    obj(0x8003, 2)
    for (const a of nodes) {
      obj(0x8004, a.id)
      put(0x0200)
      put(8)
      put(Math.round(a.y * 65536), 4)
      put(Math.round(a.x * 65536), 4)
      prop(0x0402, a.element)
      if (a.isotope) prop(0x0420, a.isotope)
      if (a.charge) prop(0x0421, a.charge, 1)
      if (a.radical) prop(0x0422, a.radical, 1)
      if (a.h != null) prop(0x042b, a.h)
      put(0)
    }
    for (const b of links) {
      obj(0x8005, b.id)
      prop(0x0604, b.from, 4)
      prop(0x0605, b.to, 4)
      prop(0x0600, { 1: 1, 2: 2, 3: 4, 1.5: 128, dative: 4096 }[b.order])
      if (b.display !== 'Solid') prop(0x0601, displays.indexOf(b.display))
      put(0)
    }
    put(0)
    put(0)
    put(0)
    put(0)
    return new Uint8Array(out)
  }
  function finish(data, job) {
    const result = { ...data, records: job.records || 1, title: job.title || job.name || '' }
    if (job.format === 'cdxml') result.text = writeText(data.chemical)
    if (job.format === 'cdx') result.bytes = writeBytes(data.chemical)
    return result
  }
  function fileType(name) {
    const ext = String(name).toLowerCase().split('.').pop()
    return ext === 'smi' ? 'smiles' : ext === 'sd' ? 'sdf' : types.includes(ext) ? ext : ''
  }
  const extension = (format) => (format === 'smiles' ? 'smi' : format === 'mol3' ? 'mol' : format)
  const mime = (format) =>
    ({
      smiles: 'chemical/x-daylight-smiles',
      mol: 'chemical/x-mdl-molfile',
      mol3: 'chemical/x-mdl-molfile',
      sdf: 'chemical/x-mdl-sdfile',
      cdxml: 'chemical/x-cdxml',
      cdx: 'chemical/x-cdx',
    })[format]
  return { prepare, finish, maxBytes, types, fileType, extension, mime }
})()
