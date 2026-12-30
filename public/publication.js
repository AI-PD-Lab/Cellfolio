// Document-only destinations. A URL may be copied or emitted in a PDF with the
// user's consent. Opening a document never fetches it or launches another app.
const Publication = (() => {
  const check = (v, m) => {
    if (!v) throw Error(m)
  }
  const record = (v) => v && typeof v === 'object' && !Array.isArray(v)
  const string = (v, n = 180, optional = false) => {
    check(
      typeof v === 'string' &&
        (optional || v.trim()) &&
        v.length <= n &&
        !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v),
      'Enter a valid label of up to ' + n + ' characters.',
    )
    return v.trim().replace(/\s+/g, ' ')
  }
  const number = (x, min, max, whole = false) => {
    check(
      Number.isFinite(x) && x >= min && x <= max && (!whole || Number.isInteger(x)),
      'Enter a number from ' + min + ' to ' + max + '.',
    )
    return x
  }
  const id = (v) => {
    check(
      typeof v === 'string' &&
        /^[\w-]{1,80}$/.test(v) &&
        !['__proto__', 'constructor', 'prototype'].includes(v),
      'Use a valid artboard or layer ID.',
    )
    return v
  }
  const color = (v) => {
    check(typeof v === 'string' && /^#[a-f0-9]{6}$/i.test(v), 'Choose a six-digit color.')
    return v
  }
  const toggle = (v) => {
    check(typeof v === 'boolean', 'Choose whether to enable this option.')
    return v
  }
  const choice = (v, all) => {
    check(
      typeof v === 'string' && Object.hasOwn(all, v),
      'Choose one of ' + Object.keys(all).join(', ') + '.',
    )
    return v
  }
  const formats = {
    arabic: '1, 2, 3',
    roman: 'i, ii, iii',
    Roman: 'I, II, III',
    letter: 'a, b, c',
    Letter: 'A, B, C',
    none: 'Unnumbered',
  }
  const roles = {
    title: 'Heading',
    figure: 'Figure',
    table: 'Table',
    equation: 'Equation',
    note: 'Note',
    term: 'Index term',
    anchor: 'Bookmark',
  }
  const destinations = {
    board: 'Artboard',
    layer: 'Layer',
    web: 'Web address',
    email: 'Email address',
    doi: 'DOI',
  }
  const collections = {
    titles: 'Headings',
    pages: 'Artboards',
    sections: 'Sections',
    figures: 'Figures',
    tables: 'Tables',
    equations: 'Equations',
    notes: 'Notes',
    index: 'Index terms',
  }
  const actions = ['section', 'mark', 'link', 'reference', 'contents', 'running']
  const pageFields = {
    '@section': 'Section name',
    '@folio': 'Printed page number',
    '@sectionPage': 'Page in section',
    '@sectionPages': 'Section length',
    '@heading': 'Running heading',
  }
  const blank = { name: '', format: 'arabic', prefix: '' }
  const visible = (o) => !o.hidden && !o.folioHidden && !o.maskLayer && o.opacity !== 0
  const text = (v) =>
    String(v || '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 180)
  function section(v) {
    check(record(v), 'Choose section options.')
    return {
      name: string(v.name ?? '', 100, true),
      format: choice(v.format ?? 'arabic', formats),
      prefix: string(v.prefix ?? '', 20, true),
      ...(v.start == null ? {} : { start: number(v.start, 1, 9999, true) }),
    }
  }
  function mark(v) {
    check(record(v), 'Choose a heading, reference label or index term.')
    return {
      role: choice(v.role ?? 'title', roles),
      level: number(v.level ?? 1, 1, 4, true),
      ...(v.label ? { label: string(v.label) } : {}),
      ...(v.order == null ? {} : { order: number(v.order, 0, 50000, true) }),
    }
  }
  function link(v) {
    check(record(v), 'Choose a link destination.')
    const kind = choice(v.kind, destinations)
    let target = string(v.target, 2000)
    check(!/[\s\\\u0000-\u001f\u007f]/.test(target), 'Check the link and remove any spaces.')
    if (kind === 'layer' || kind === 'board') target = id(target)
    else if (kind === 'web') {
      let url
      try {
        url = new URL(target)
      } catch {}
      check(
        url &&
          /^https?:\/\//i.test(target) &&
          ['http:', 'https:'].includes(url.protocol) &&
          url.hostname &&
          !url.username &&
          !url.password,
        'Use a complete https:// or http:// address without credentials.',
      )
      target = url.href
    } else if (kind === 'email') {
      check(
        target.length <= 254 && /^[a-z0-9._+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(target),
        'Enter an email address without a subject or message.',
      )
    } else {
      target = target.replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:)/i, '')
      check(/^10\.[0-9]{4,9}\/[-._;()/:a-z0-9%+]+$/i.test(target), 'Enter a DOI such as 10.1000/xyz.')
    }
    check(target.length <= 2000, 'Use a shorter link.')
    return { kind, target }
  }
  const external = (v) => v && !['layer', 'board'].includes(v.kind)
  function url(v) {
    const dest = link(v)
    return dest.kind === 'web'
      ? dest.target
      : dest.kind === 'email'
        ? 'mailto:' + dest.target
        : dest.kind === 'doi'
          ? 'https://doi.org/' + dest.target
          : null
  }
  function numeral(n, fmt) {
    if (fmt === 'none') return ''
    if (fmt === 'arabic') return String(n)
    let value = ''
    if (fmt.toLowerCase() === 'roman') {
      for (const [d, part] of [
        [1000, 'M'],
        [900, 'CM'],
        [500, 'D'],
        [400, 'CD'],
        [100, 'C'],
        [90, 'XC'],
        [50, 'L'],
        [40, 'XL'],
        [10, 'X'],
        [9, 'IX'],
        [5, 'V'],
        [4, 'IV'],
        [1, 'I'],
      ]) {
        while (n >= d) {
          value += part
          n -= d
        }
      }
    } else
      while (n > 0) {
        n--
        value = String.fromCharCode(65 + (n % 26)) + value
        n = Math.floor(n / 26)
      }
    return fmt[0] === fmt[0].toLowerCase() ? value.toLowerCase() : value
  }
  function caption(o) {
    const h = o.heading
    return (
      h?.label ||
      (!o.field && text(o.text)) ||
      text(
        o.layerName ||
          o.iconName ||
          o.chart?.title ||
          o.table?.title ||
          o.diagram?.title ||
          o.equation?.alt ||
          o.equation?.tex,
      ) ||
      (h ? roles[h.role] : o.kind)
    )
  }
  function index(doc) {
    const pages = Artboards.records(doc)
    const boards = new Map(),
      layers = new Map(),
      headings = [],
      sections = [],
      tallies = new Map()
    let group,
      at = 0,
      running = ''
    for (const [i, page] of pages.entries()) {
      if (!group || page.section) {
        const cfg = page.section || blank
        if (cfg.start != null) at = cfg.start - 1
        group = {
          id: page.id,
          start: i + 1,
          name: cfg.name,
          format: cfg.format,
          prefix: cfg.prefix,
          count: 0,
          explicit: !!page.section,
        }
        sections.push(group)
        running = ''
      }
      const number = ++at,
        folio = group.format === 'none' ? '' : group.prefix + numeral(number, group.format)
      const record = {
        id: page.id,
        name: doc.artboards ? page.name : doc.name,
        ordinal: i + 1,
        number,
        folio,
        section: group.name,
        group: group.id,
        position: ++group.count,
      }
      boards.set(page.id, record)
      const list = LayerClips.bind(page.things).filter((o) => visible(o) && (!o.running || folio))
      for (const o of list)
        layers.set(o.id, {
          id: o.id,
          board: page.id,
          kind: o.kind,
          title: caption(o),
          folio,
          label: caption(o),
        })
      const marked = list
        .filter((o) => o.heading)
        .sort((a, b) => (a.heading.order ?? 50001) - (b.heading.order ?? 50001) || a.y - b.y || a.x - b.x)
      for (const o of marked) {
        const { role, level } = o.heading
        const info = layers.get(o.id)
        const counter = ['title', 'term', 'anchor'].includes(role) ? null : (tallies.get(role) || 0) + 1
        if (counter != null) tallies.set(role, counter)
        if (role === 'title' && level === 1) running = info.title
        Object.assign(info, {
          role,
          level,
          ...(counter == null ? {} : { number: counter, label: roles[role] + ' ' + counter }),
        })
        headings.push(info)
      }
      record.running = running
    }
    const lengths = new Map(sections.map((s) => [s.id, s.count]))
    for (const p of boards.values()) p.length = lengths.get(p.group)
    return { boards, layers, headings, sections }
  }
  function values(book, page) {
    const b = book.boards.get(page.id)
    return {
      '@section': b.section || b.name,
      '@folio': b.folio,
      '@sectionPage': b.position,
      '@sectionPages': b.length,
      '@heading': b.running || b.name,
    }
  }
  function ref(book, token) {
    const [, type, key] = /^@(caption|ref|folio|number|artboard|page):([\w-]{1,80})$/.exec(token) || []
    if (!type) return
    const destination = ['artboard', 'page'].includes(type) ? book.boards.get(key) : book.layers.get(key)
    check(destination, 'The cross-reference destination is missing or hidden.')
    const value =
      destination[
        {
          caption: 'title',
          ref: 'label',
          folio: 'folio',
          number: 'number',
          artboard: 'name',
          page: 'folio',
        }[type]
      ]
    check(value != null, 'Choose a numbered heading for this field.')
    return value
  }
  function target(book, v) {
    if (v.kind === 'board') return book.boards.get(v.target)
    if (v.kind === 'layer') return book.layers.get(v.target)
    return null
  }
  function issue(book, v) {
    return !external(v) && !target(book, v)
      ? 'This destination is missing or hidden. Select a different artboard or layer.'
      : ''
  }
  function remap(items, ids, boards = new Map()) {
    for (const o of items) {
      const v = o.hyperlink
      const map = v?.kind === 'board' ? boards : v?.kind === 'layer' ? ids : null
      if (map?.has(v.target)) v.target = map.get(v.target)
      if (o.field?.pattern)
        o.field.pattern = o.field.pattern.replace(
          /(@(caption|ref|folio|number|artboard|page):)([\w-]{1,80})(?=[ }|])/g,
          (full, base, type, key) => {
            const map = type === 'artboard' || type === 'page' ? boards : ids
            return base + (map.get(key) || key)
          },
        )
    }
  }
  function contents(v = {}) {
    check(record(v), 'Choose a contents layout.')
    return {
      list: choice(v.list ?? 'titles', collections),
      title: string(v.title ?? 'Contents', 120, true),
      size: number(v.size ?? 21, 1, 400),
      leading: number(v.leading ?? 1.8, 1.1, 4),
      columns: number(v.columns ?? 1, 1, 4, true),
      level: number(v.level ?? 4, 1, 4, true),
      offset: number(v.offset ?? 0, 0, 12000, true),
      limit: number(v.limit ?? 120, 1, 300, true),
      color: color(v.color ?? '#27324c'),
      accent: color(v.accent ?? '#5340ad'),
      leaders: toggle(v.leaders ?? true),
      sectionOnly: toggle(v.sectionOnly ?? false),
      numbers: toggle(v.numbers ?? true),
      self: toggle(v.self ?? false),
    }
  }
  function entries(book, board, style) {
    const local = book.boards.get(board)?.group
    const allowed = (k) =>
      (style.self || k !== board) && (!style.sectionOnly || book.boards.get(k)?.group === local)
    const items = []
    const kind = style.list
    if (kind === 'sections' || kind === 'pages') {
      const pages = [...book.boards.values()]
      for (const p of pages) {
        if (!allowed(p.id) || (kind === 'sections' && (!p.section || p.position !== 1))) continue
        items.push({
          title: kind === 'sections' ? p.section : p.name,
          folio: p.folio,
          level: 1,
          jump: { kind: 'board', target: p.id },
        })
      }
      return items
    }
    const role = kind === 'index' ? 'term' : kind.slice(0, -1)
    for (const entry of book.headings) {
      if (entry.role !== role || entry.level > style.level || !allowed(entry.board)) continue
      const title =
        entry.number != null && style.numbers && entry.label !== entry.title
          ? entry.label + '   ' + entry.title
          : entry.title
      items.push({
        title,
        level: entry.level,
        folio: entry.folio,
        jump: { kind: 'layer', target: entry.id },
      })
    }
    if (kind === 'index')
      items.sort((a, b) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base', numeric: true }))
    return items
  }

  const esc = (s) =>
    String(s)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
  function width(label, fs, bold = false) {
    const face = Letterforms(bold ? 'sans1' : 'sans0')
    let sum = 0
    for (const s of label) sum += face.body[s]?.[0] ?? face.units * 0.9
    return (sum * fs) / face.units
  }
  function fit(label, fs, room, bold = false) {
    if (!label || room <= 0) return { value: '', span: 0, short: !!label }
    const px = width(label, fs, bold)
    if (px <= room) return { value: label, span: px, short: false }
    const chars = Array.from(label)
    let a = 0,
      b = chars.length
    while (a + 1 < b) {
      const i = Math.floor((a + b) / 2)
      if (width(chars.slice(0, i).join('') + '…', fs, bold) <= room) a = i
      else b = i
    }
    const value = a ? chars.slice(0, a).join('') + '…' : ''
    return { value, span: width(value, fs, bold), short: true }
  }
  function capacity(o) {
    const v = o.contents,
      { size: fs, columns } = v
    const gap = fs * 1.6,
      line = fs * v.leading,
      start = v.title ? fs * 2.35 : 0
    const per = Math.max(0, Math.floor((o.h - start) / line))
    const column = (o.w - gap * (columns - 1)) / columns
    return { gap, line, start, per, column, count: column < fs * 3 ? 0 : Math.min(per * columns, v.limit) }
  }
  function layout(o) {
    const v = o.contents,
      { size: fs } = v
    const { gap, line, start, per, column, count } = capacity(o)
    const title = fit(v.title, fs * 1.4, o.h >= fs * 1.6 ? o.w : 0, true)
    const rows = []
    let short = title.short ? 1 : 0
    for (const [i, row] of (o.listRows || []).slice(0, count).entries()) {
      const indent = fs * 1.05 * (row.level - 1)
      const x = (column + gap) * Math.floor(i / per),
        y = start + line * (i % per)
      const baseline = y + line * 0.5 + fs * 0.35,
        folio = fit(row.folio, fs, column * 0.46, true)
      const bold = v.list === 'titles' && row.level === 1
      const label = fit(row.title, fs, column - indent - (folio.span ? folio.span + fs : 0), bold)
      if (label.short || folio.short) short++
      const a = x + indent + label.span + fs * 0.42,
        b = x + column - folio.span - fs * 0.45
      rows.push({
        ...row,
        x,
        y,
        w: column,
        h: line,
        indent,
        baseline,
        bold,
        label: label.value,
        folio: folio.value,
        ...(b - a >= fs * 0.8 && v.leaders && folio.value ? { leader: [a, b] } : {}),
      })
    }
    return {
      rows,
      capacity: count,
      short,
      title: title.value,
      total: o.listTotal || 0,
      shown: rows.length,
      start: v.offset,
    }
  }
  function draw(o, edit = false) {
    const v = o.contents,
      a = layout(o),
      fs = v.size
    const label = (title, x, y, size, color, bold = false, end = false) =>
      '<text x="' +
      x +
      '" y="' +
      y +
      '" font-family="DejaVu Sans, Arial, sans-serif" font-size="' +
      size +
      '" fill="' +
      color +
      '"' +
      (bold ? ' font-weight="700"' : '') +
      (end ? ' text-anchor="end"' : '') +
      '>' +
      esc(title) +
      '</text>'
    const parts = []
    if (a.title && o.h >= fs * 1.6) parts.push(label(a.title, 0, fs * 1.35, fs * 1.4, v.accent, true))
    for (const row of a.rows) {
      const { x, baseline, indent } = row
      parts.push(label(row.label, x + indent, baseline, fs, v.color, row.bold))
      if (row.leader) {
        const [l, r] = row.leader
        parts.push(
          '<path d="M' +
            l +
            ' ' +
            (baseline - fs * 0.16) +
            'H' +
            r +
            '" fill="none" stroke="' +
            v.color +
            '" stroke-width="' +
            fs * 0.065 +
            '" stroke-dasharray="' +
            fs * 0.066 +
            ' ' +
            fs * 0.2 +
            '" stroke-linecap="round"/>',
        )
      }
      if (row.folio) parts.push(label(row.folio, x + row.w, baseline, fs, v.accent, true, true))
    }
    if (!a.rows.length && edit && o.h > fs * 4) {
      const note = fit(
        a.total ? 'Resize to reveal entries' : 'Mark headings or choose another list',
        fs,
        o.w,
      )
      parts.push(label(note.value, 0, fs * 3.5, fs, '#737991'))
    }
    return parts.join('')
  }
  function refresh(doc, book) {
    const all = Artboards.items(doc)
    if (!all.some((o) => o.hyperlink || o.contents || o.running || o.linkIssue || o.folioHidden)) return
    for (const o of all) delete o.folioHidden
    const data = book || index(doc)
    let rows = 0,
      lists = 0
    const frames = []
    const signature = (v, page, excluded) =>
      [v.list, v.level, excluded ? page.id : '*', v.sectionOnly ? page.group : '*'].join('|')
    for (const p of Artboards.records(doc)) {
      const page = data.boards.get(p.id)
      for (const o of p.things) {
        delete o.linkIssue
        delete o.folioHidden
        if (o.running && !page.folio) o.folioHidden = true
        if (o.running && ['outer', 'inner'].includes(o.runningAlign)) {
          const recto = page.ordinal % 2 === 1
          o.align = recto === (o.runningAlign === 'outer') ? 'end' : 'start'
        }
        if (o.hyperlink) {
          const warning = issue(data, o.hyperlink)
          if (warning) o.linkIssue = warning
        }
        if (!o.contents) continue
        check(++lists <= 128, 'Use up to 128 automatic contents frames in one project.')
        const v = o.contents,
          { count } = capacity(o)
        const complete = entries(data, p.id, { ...v, self: true })
        const source = v.self
          ? complete
          : complete.filter(
              (row) =>
                (row.jump.kind === 'board' ? row.jump.target : data.layers.get(row.jump.target)?.board) !==
                p.id,
            )
        const used = source.slice(v.offset, v.offset + count)
        rows += used.length
        check(rows <= 12000, 'Use up to 12,000 visible contents entries.')
        o.listRows = used
        o.listTotal = source.length
        delete o.listContinues
        frames.push({ o, signature: signature(v, page, source.length !== complete.length) })
      }
    }
    for (const entry of frames) {
      const { o } = entry
      const end = o.contents.offset + o.listRows.length
      if (
        end < o.listTotal &&
        frames.some(
          (t) =>
            t !== entry &&
            t.signature === entry.signature &&
            t.o.contents.offset === end &&
            visible(t.o) &&
            t.o.listRows.length,
        )
      )
        o.listContinues = true
    }
    return data
  }
  function working(doc, key) {
    const page = key === Artboards.active(doc) ? doc : doc.artboards?.find((v) => v.id === key)
    check(page, 'Choose an existing artboard.')
    return page
  }
  function reference(book, linkTo, format) {
    check(
      linkTo && !external(linkTo) && target(book, linkTo),
      'Select a visible reference layer or an artboard.',
    )
    const board = linkTo.kind === 'board',
      key = linkTo.target
    const name = board ? 'artboard' : 'caption',
      page = board ? 'page' : 'folio'
    const wrap = (k) => '{{@' + k + ':' + key + '}}'
    const mode = format || 'labelPage'
    const templates = {
      title: wrap(name),
      label: wrap(board ? 'artboard' : 'ref'),
      page: wrap(page),
      labelPage: wrap(board ? 'artboard' : 'ref') + ' · p. ' + wrap(page),
      titlePage: wrap(name) + ' · p. ' + wrap(page),
      ...(board ? {} : { labelTitle: wrap('ref') + '   ' + wrap('caption') }),
    }
    check(Object.hasOwn(templates, mode), 'Choose a valid cross-reference format.')
    return templates[mode]
  }
  const lineOptions = (pattern, fs, ink, align) => ({
    text: '…',
    fs,
    color: ink,
    align,
    field: { mode: 'text', pattern, fixed: true },
  })
  function running(doc, a, engine) {
    const v = a.values || {}
    const position = choice(v.position ?? 'footer', { header: true, footer: true })
    const pages = Artboards.records(doc)
    const targets = a.boards ?? pages.map((p) => p.id)
    check(
      Array.isArray(targets) &&
        targets.length &&
        new Set(targets).size === targets.length &&
        targets.length <= 64,
      'Choose distinct pages for a header or footer.',
    )
    const pattern = string(v.pattern ?? (position === 'header' ? '{{@section}}' : '{{@folio}}'), 500)
    const align = choice(v.align ?? 'outer', {
      start: true,
      middle: true,
      end: true,
      outer: true,
      inner: true,
    })
    const fs = number(v.size ?? 16, 1, 400),
      ink = color(v.color ?? '#45536b')
    const margin = number(v.margin ?? 24, 0, 2500)
    const result = []
    for (const key of targets) {
      const page = working(doc, key),
        prior = page.things.filter((o) => o.running === position)
      check(
        prior.length <= 1 || a.clear,
        'There are several ' +
          position +
          's on ' +
          (page.name || 'the page') +
          '. Remove the duplicates first.',
      )
      check(
        !prior.some((o) => o.locked),
        'Unlock the running text on ' + (page.name || 'the page') + ' first.',
      )
      if (a.clear) {
        page.things = page.things.filter((o) => o.running !== position)
        continue
      }
      const w = page.w - 2 * margin,
        h = fs * 1.46
      check(w >= fs * 2 && h + 2 * margin <= page.h, 'Choose a smaller margin or text size.')
      const o = prior[0] || engine.item('text', 0, 0, w, h, {})
      Object.assign(o, lineOptions(pattern, fs, ink, ['outer', 'inner'].includes(align) ? 'end' : align), {
        x: margin,
        y: position === 'header' ? margin : page.h - h - margin,
        w,
        h,
        running: position,
        runningAlign: align,
        layerName: position === 'header' ? 'Running header' : 'Running footer',
      })
      o.field = DataFields.validate(o.field, o)
      if (!prior.length) page.things.push(o)
      if (key === Artboards.active(doc)) result.push(o)
    }
    return result
  }
  function edit(doc, a, items, engine, put) {
    const action = choice(a.action ?? 'mark', Object.fromEntries(actions.map((k) => [k, true])))
    const unlocked = () =>
      check(items.length && items.every((o) => !o.locked), 'Select unlocked artwork first.')
    const book = index(doc)
    const keys = {
      section: ['name', 'format', 'start', 'prefix'],
      mark: ['label', 'level', 'order', 'role'],
      link: ['kind', 'target'],
      reference: ['kind', 'target'],
      running: ['position', 'pattern', 'size', 'margin', 'align', 'color'],
      contents: Object.keys(contents()),
    }
    check(
      a.values == null ||
        (record(a.values) && Object.keys(a.values).every((k) => keys[action].includes(k))),
      'Check the settings for ' + action + '.',
    )
    if (a.clear != null) toggle(a.clear)
    if (a.replace != null) toggle(a.replace)
    if (action === 'section') {
      const page = working(doc, a.board ?? Artboards.active(doc))
      if (a.clear) delete page.section
      else page.section = section(a.values || {})
      return []
    }
    if (action === 'running') return running(doc, a, engine)
    if (action === 'mark' || action === 'link') {
      unlocked()
      const property = action === 'mark' ? 'heading' : 'hyperlink'
      const value = a.clear ? null : action === 'mark' ? mark(a.values || {}) : link(a.values)
      if (action === 'link' && value)
        check(!issue(book, value), 'Choose a visible layer or artboard as a destination.')
      for (const o of items) {
        if (value) {
          check(!o.contents && !o.running, 'Use a separate layer for this destination.')
          check(!(value.kind === 'layer' && value.target === o.id), 'Select a different destination layer.')
          o[property] = { ...value }
        } else delete o[property]
      }
      return items
    }
    if (action === 'reference') {
      const v = link(a.values)
      const format = reference(book, v, a.format)
      const pattern =
        (a.prefix ? string(a.prefix, 100) + ' ' : '') +
        format +
        (a.suffix ? ' ' + string(a.suffix, 100) : '')
      const fs = number(a.size ?? 22, 1, 400)
      if (a.replace) {
        unlocked()
        check(
          items.length === 1 &&
            items[0].kind === 'text' &&
            items[0].field?.mode === 'text' &&
            !items[0].running,
          'Select a linked text field to change the reference.',
        )
        const o = items[0]
        check(o.id !== v.target || v.kind !== 'layer', 'Choose a different layer.')
        Object.assign(o, lineOptions(pattern, fs, color(a.color ?? o.color ?? '#5745b3'), 'start'), {
          hyperlink: v,
        })
        o.field = DataFields.validate(o.field, o)
        return [o]
      }
      const target = put(
        doc,
        'text',
        a,
        Math.min(390, doc.w * 0.8),
        fs * 1.5,
        {
          ...lineOptions(pattern, fs, color(a.color ?? '#5745b3'), 'start'),
          hyperlink: v,
          layerName: 'Cross-reference',
        },
        false,
      )
      target.field = DataFields.validate(target.field, target)
      doc.things.push(target)
      return [target]
    }
    if (action === 'contents') {
      const make = !items.length || !items[0].contents
      if (!make) {
        unlocked()
        check(items.length === 1, 'Select one contents frame.')
      }
      const o = make
        ? put(
            doc,
            'contents',
            a,
            doc.w * 0.72,
            doc.h * 0.78,
            { layerName: a.layerName || 'Contents' },
            false,
          )
        : items[0]
      o.contents = contents({ ...o.contents, ...a.values })
      if (!make)
        for (const k of ['x', 'y', 'w', 'h'])
          if (a[k] != null) o[k] = number(a[k], k === 'w' || k === 'h' ? 1 : -50000, 50000)
      if (make) doc.things.push(o)
      return [o]
    }
  }
  // Build all destinations before the first page is written. Use generated
  // names in the PDF, so an arbitrary layer ID can never become PDF syntax.
  function navigation(pages, ids, geo = createGeometry()) {
    check(pages.length === ids.length && new Set(ids).size === ids.length, 'Choose one entry per page.')
    const destinations = new Map(),
      layers = new Map(),
      sources = []
    let serial = 0,
      skipped = 0,
      total = 0
    function clip(b, p) {
      const sw = Math.max(0, 5 - b.w) / 2,
        sh = Math.max(0, 5 - b.h) / 2
      const x = Math.max(0, b.x - sw),
        y = Math.max(0, b.y - sh)
      const w = Math.min(p.w, b.x + b.w + sw) - x,
        h = Math.min(p.h, b.y + b.h + sh) - y
      return w > 0 && h > 0 ? { x, y, w, h } : null
    }
    function rowBox(o, r) {
      const [u, v] = geo.rotate(r.x + (r.w - o.w) * 0.5, r.y + (r.h - o.h) * 0.5, o.rot || 0)
      return geo.bounds({
        x: o.x + (o.w - r.w) * 0.5 + u,
        y: o.y + (o.h - r.h) * 0.5 + v,
        w: r.w,
        h: r.h,
        rot: o.rot,
      })
    }
    const sheets = pages.map((p, i) => {
      const dest = { name: 'Page' + (i + 1), page: i, board: ids[i], title: p.name }
      destinations.set(ids[i], dest)
      const info = { ...dest, anchors: [], links: [], bookmarks: [] }
      for (const o of LayerClips.bind(p.things).filter(visible)) {
        const bounds = clip(geo.bounds(o), p)
        if (!bounds) continue
        const item = {
          name: 'Layer' + ++serial,
          page: i,
          board: ids[i],
          layer: o.id,
          title: caption(o),
          ...bounds,
        }
        layers.set(o.id, item)
        if (o.heading && o.heading.role !== 'term') {
          const { level, order } = o.heading
          info.bookmarks.push({ ...item, level, order })
        }
        if (o.hyperlink) sources.push({ page: i, layer: o.id, bounds, jump: o.hyperlink })
        if (o.contents)
          for (const r of layout(o).rows) {
            const box = clip(rowBox(o, r), p)
            if (box && (r.label || r.folio))
              sources.push({ page: i, layer: o.id, bounds: box, jump: r.jump, row: true, title: r.title })
          }
      }
      info.bookmarks.sort((a, b) => (a.order ?? 50001) - (b.order ?? 50001) || a.y - b.y || a.x - b.x)
      return info
    })
    const used = new Set()
    for (const source of sources) {
      const v = source.jump,
        dest =
          v.kind === 'board' ? destinations.get(v.target) : v.kind === 'layer' ? layers.get(v.target) : null
      if (!dest && !external(v)) {
        skipped++
        continue
      }
      if (dest?.layer && !used.has(dest.layer)) {
        used.add(dest.layer)
        sheets[dest.page].anchors.push(dest)
      }
      const label = source.title || dest?.title || v.target
      sheets[source.page].links.push({ ...source, title: label, ...(dest ? { dest } : { url: url(v) }) })
      total++
    }
    return { sheets, skipped, total, bookmarks: sheets.reduce((count, s) => count + s.bookmarks.length, 0) }
  }
  function listIssues(o) {
    const stats = layout(o),
      issues = []
    if (!stats.total)
      issues.push([
        'emptyList',
        'No entries in this list',
        'Mark headings on another artboard or include this page.',
      ])
    else if (!stats.shown)
      issues.push(['emptyFrame', 'No entries fit', 'Check the first entry, frame size and type size.'])
    else if (stats.start + stats.shown < stats.total && !o.listContinues)
      issues.push([
        'contentsOverflow',
        'Contents continue outside the frame',
        stats.total -
          stats.start -
          stats.shown +
          ' more entries. Enlarge the frame or start a second list at entry ' +
          (stats.start + stats.shown + 1) +
          '.',
      ])
    if (stats.short)
      issues.push([
        'shortTitles',
        'Shortened titles or page numbers',
        stats.short + ' entries are cut short. Widen the frame, shorten a label or use smaller text.',
      ])
    return issues
  }
  function inspect(doc) {
    const book = index(doc),
      pages = Artboards.records(doc)
    const links = [],
      lists = []
    for (const p of pages)
      for (const o of p.things) {
        if (o.hyperlink)
          links.push({
            id: o.id,
            board: p.id,
            ...o.hyperlink,
            ...(o.linkIssue ? { warning: o.linkIssue } : {}),
          })
        if (o.contents) {
          const { shown, total, short, capacity } = layout(o)
          lists.push({
            id: o.id,
            board: p.id,
            shown,
            total,
            short,
            capacity,
            list: o.contents.list,
            issues: listIssues(o).map(([code, title, detail]) => ({ code, title, detail })),
          })
        }
      }
    return {
      pages: [...book.boards.values()],
      sections: book.sections,
      headings: book.headings,
      links,
      lists,
    }
  }
  function guide() {
    return {
      actions,
      formats,
      roles,
      destinations,
      collections,
      pageFields,
      contents: contents(),
      notes: [
        'Set action section on the first board of a section. values includes name, format, prefix and optional start. Use clear to continue the previous section.',
        'Use mark on selected layers with values.role, label, level and order. The title follows the layer if label is blank. Visible figure, equation, note and table labels are numbered in reading order.',
        'Use link on selected layers with values.kind and target. Use reference for a linked text layer, with optional format label, title, page, labelPage, titlePage or labelTitle. Use replace:true to revise the selected linked text. Only references to layers and boards are supported.',
        'Use running with optional boards and values.position header or footer, pattern, size, margin, color and align (start, middle, end, outer, inner). Unnumbered pages hide running text. Clear removes the specified running line.',
        'Use contents to add or edit a contents layer. For overflow, add another list with offset set to the number already shown.',
        'Use inspect_figure with publication:true for numbering, visible headings, cross-references and issues. PDF links and custom bookmarks require interactive:true. No links are opened automatically.',
      ],
      example: {
        op: 'publication',
        options: {
          action: 'section',
          values: { name: 'Supplement', format: 'arabic', prefix: 'S', start: 1 },
        },
      },
    }
  }
  return {
    actions,
    formats,
    roles,
    destinations,
    collections,
    pageFields,
    section,
    mark,
    link,
    contents,
    external,
    url,
    visible,
    numeral,
    index,
    values,
    ref,
    remap,
    target,
    issue,
    entries,
    layout,
    navigation,
    listIssues,
    draw,
    refresh,
    reference,
    edit,
    inspect,
    guide,
    caption,
  }
})()
