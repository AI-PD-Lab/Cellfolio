// Shared by the editor, local server and the hosted MCP worker.
function createEngine(library) {
  const index = new Map(library.map((entry) => [entry.id, entry]))
  function requireValue(ok, message) {
    if (!ok) throw new Error(message)
  }
  const clean = (s) =>
    String(s || '')
      .trim()
      .toLowerCase()
      .replace(/[-_ ]+/g, ' ')
  const uuid = () => crypto.randomUUID()
  const object = (kind, x, y, w, h, extra) => ({
    id: uuid(),
    kind,
    x,
    y,
    w,
    h,
    rot: 0,
    opacity: 1,
    ...extra,
  })
  const box = (kind, x, y, w, h, extra) => object(kind, x - w / 2, y - h / 2, w, h, extra)
  const label = (text, x, y, fs, bold = false, color = '#27324c') =>
    box('text', x, y, text.length * fs * 0.62, fs * 1.36, { text, fs, bold, color })
  const edge = (x, y, u, v, color = '#7156c9', kind = 'arrow', weight = 3) =>
    object(kind, Math.min(x, u), Math.min(y, v), Math.abs(u - x), Math.abs(v - y), {
      rx: x > u,
      ry: y > v,
      color,
      weight,
    })
  for (const [i, l] of Object.entries({
    b357: 'B cell',
    b366: 'Dendritic cell',
    b380: 'Red blood cell',
    b468: 'Neutrophil',
    b922: 'Heart',
    b838: 'Brain',
    b940: 'Kidney',
    b583: 'Flask',
    b305: 'Mouse',
  }))
    if (index.has(i)) index.get(i).label = l
  // Preserve the publisher's classification for attribution and search. Browsing
  // uses exactly one subject per item, independent of which pack supplied it.
  const subjects = {
    Cells: ['Cells', 'Cell_types', 'Cell_lines', 'Reactome · cell type'],
    Proteins: [
      'Proteins',
      'Receptors_channels',
      'Peptides',
      'Reactome · protein',
      'Reactome · receptor',
      'Reactome · transporter',
    ],
    'Cell structures': ['Intracellular_components', 'Reactome · cell element', 'Extracellular_matrix'],
    Membranes: ['Cell_membrane'],
    'DNA & RNA': ['Genetics', 'Genomics', 'Nucleic_acids'],
    'Molecules & chemistry': ['Reactome · compound', 'Chemistry', 'Amino-Acids', 'Nanotechnology'],
    'Anatomy & tissues': [
      'Human_physiology',
      'Tissues',
      'Reactome · human tissue',
      'Health · body',
      'Neuroscience',
    ],
    'Blood & immunity': ['Blood_Immunology', 'Health · blood'],
    'Lab equipment': [
      'Lab_apparatus',
      'Imaging',
      'Cell_culture',
      'Health · devices',
      'Health · diagnostics',
    ],
    'Health & medicine': [
      'Health · specialties',
      'Health · conditions',
      'Oncology',
      'Procedures',
      'Health · contraceptives',
      'Health · zoonoses',
    ],
    'Drugs & treatments': ['Reactome · therapeutic', 'Health · medications'],
    'People & activities': [
      'People-Other',
      'Health · people',
      'Health · exercise',
      'Health · emotions',
      'Health · nutrition',
    ],
    'Microbes & parasites': ['Microbiology', 'Parasites'],
    Animals: ['Animals'],
    Viruses: ['Viruses'],
    'Plants & algae': ['Plants_Algae'],
    'Safety & protection': ['Safety_symbols', 'Health · ppe'],
    'Machine learning': ['Machine_Learning', 'Machine learning'],
    'Computing & data': [
      'Molecular_modelling',
      'Computer_hardware',

      'Chemo-_and_Bioinformatics',
      'Scientific_graphs',
      'Health · graphs',
    ],
    'Symbols & arrows': ['Reactome · arrow', 'Health · symbols', 'Health · shapes'],
    'Objects & scenes': [
      'Reactome · background',
      'General_items',
      'Health · places',
      'Health · objects',
      'Health · vehicles',
    ],
  }
  const lookup = new Map(Object.entries(subjects).flatMap(([key, values]) => values.map((v) => [v, key])))
  function subject(source, name) {
    const base = lookup.get(source) || source
    if (base === 'Machine learning') return base
    if (base === 'Cells' || base === 'Proteins') return base
    const n = clean(name)
    if (/cell (nucle[iu]|actine|intermediate|microtubule)|platelet dense tubular/.test(n))
      return 'Cell structures'
    if (/cell (scraper|sorter|cultu|cultiv)|cytometer/.test(n)) return 'Lab equipment'
    if (
      /\b(antibod(?:y|ies)|immunoglobulin|receptors?|proteins?|enzymes?|granzymes?|integrin|collagen|channel|histone|kinase|polymerase|tubulin|hemoglobin|insulin|antigen|fibrin|cytokine|igg|iga|igm|ige|igd)\b/.test(
        n,
      )
    )
      return 'Proteins'
    if (/^(?:emptycell|emtpycell) (?:\d|oval|squarerounded|vacuole)/.test(n)) return 'Cells'
    if (
      /\b(cells?|[a-z]*cytes?|[a-z]*blasts?|macrophages?|neutrophils?|platelets?|platetelets?|microglia|neurons?|eosinophils?|basophils?|sperm|glia|ipscs?)\b/.test(
        n,
      ) &&
      !/embryo|cell (growth|division|cycle|membrane|signaling|wall)|neuron development/.test(n)
    )
      return 'Cells'
    if (
      /\b(dna|rna|mrna|trna|rrna|chromosome|centromere|nucleotide|nucleic acid)\b/.test(n) &&
      base === 'Cell structures'
    )
      return 'DNA & RNA'
    if (/\b(membrane|phospholipid|bilayer)\b/.test(n) && base === 'Cell structures') return 'Membranes'
    return base
  }
  for (const a of library) {
    a.sourceCategory ??= a.category
    if (a.sourceCategory === 'Proteins' || a.sourceCategory === 'Cells') a.label = a.name
    a.category = subject(a.sourceCategory, a.name)
    a.collections = [a.category]
  }
  const terms = library.map((a) => ({
    a,
    title: clean(a.label || a.name),
    detail: clean([a.name, a.category, a.sourceCategory, a.tags].join(' ')),
  }))
  function search(query, limit = 12) {
    const q = clean(query),
      words = q.split(' ')
    const results = []
    for (const { a, title, detail } of terms) {
      const phrase = title + ' ' + detail + ' ' + clean(a.id)
      if (!words.every((w) => phrase.includes(w))) continue
      const score =
        title === q || clean(a.id) === q ? 0 : title.startsWith(q) ? 1 : title.includes(q) ? 2 : 3
      results.push({
        score,
        value: {
          id: a.id,
          name: a.label || a.name,
          category: a.category,
          license: a.license,
          author: a.author,
        },
      })
    }
    return results
      .sort((a, b) => a.score - b.score)
      .slice(0, Math.min(50, Math.max(1, limit)))
      .map((r) => r.value)
  }
  function text(s, max = 80) {
    requireValue(
      typeof s === 'string' && s.trim() && s.trim().length <= max,
      'Use a nonempty label up to ' + max + ' characters.',
    )
    return s.trim()
  }
  function icon(key, x, y, size) {
    const entry = index.get(key)
    requireValue(entry, 'Unknown icon. Use search_icons for valid keys.')
    const ratio = entry.w / entry.h || 1
    return box('icon', x, y, size * Math.min(1, ratio), size * Math.min(1, 1 / ratio), { key })
  }
  const palettes = {
    violet: ['#6646dc', '#f1eefd', '#453886'],
    teal: ['#167e82', '#e3f6f3', '#17656c'],
    berry: ['#be4469', '#fff0f3', '#943658'],
    ocean: ['#2866b1', '#e6f3ff', '#1e4d88'],
  }
  function cycleFigure(name, steps, accent, tint, ink) {
    // All geometry remains native. Only the initial placement is computed.
    const n = steps.length
    const radius = [0, 0, 180, 211, 235, 268, 298, 334, 372][n]
    const node = [0, 0, 97, 96, 88, 84, 78, 73, 71][n]
    const step = (2 * Math.PI) / n
    const point = (theta) => ({ x: Math.cos(theta) * radius, y: Math.sin(theta) * radius })
    const angles = steps.map((_, i) => -Math.PI / 2 + i * step)
    const margin = 52
    // A native bent arrow is a quadratic. Match its sagitta to the circle and
    // trim both ends by chord length so the arrow tips clear every node.
    const trim = 2 * Math.asin((node + 14) / (2 * radius))
    const arrows = angles.map((theta) => {
      const a = point(theta + trim),
        b = point(theta + step - trim)
      const curve = edge(a.x, a.y, b.x, b.y, accent, 'arrow', n <= 4 ? 5.5 : 5)
      curve.bend = -Math.tan((step - 2 * trim) / 4)
      return curve
    })
    const things = [...arrows]
    const titleSize = n <= 4 ? 34 : 38
    const inner = radius - node - 15
    const titleWidth = n === 2 ? 246 : Math.min(inner * 2, 560)
    const titleHeight = Math.min(inner * 2, 200)
    const heading = cycleText(
      name,
      titleSize,
      titleWidth,
      titleHeight,
      '#27324c',
      n === 2 ? Infinity : inner,
    )
    heading.x = -heading.w / 2
    heading.y = -heading.h / 2
    things.unshift(heading)
    let extentX = radius + 8,
      top = -radius - 8,
      bottom = radius + 8
    for (const [i, s] of steps.entries()) {
      const caption = text(s.label, 48)
      const key = s.icon || search(caption, 1)[0]?.id
      requireValue(
        index.has(key),
        'No matching icon for “' + caption + '”. Choose an icon using search_icons.',
      )
      const { x, y } = point(angles[i])
      const side = Math.abs(x) > radius * 0.71
      const mark = cycleText(caption, n <= 5 ? 26 : 23, side ? 238 : 260, 99, ink)
      if (side) {
        mark.x = x + Math.sign(x) * (node + 18) - (x < 0 ? mark.w : 0)
        mark.y = y - mark.h / 2
        mark.align = x < 0 ? 'end' : 'start'
      } else {
        // On the diagonals, keep the inner end of long lines outside the arc.
        const inset = n === 8 && Math.abs(x) > radius * 0.5 ? Math.max(0, mark.w / 2 - 78) : 0
        mark.x = x - mark.w / 2 + Math.sign(x) * inset
        mark.y = y + Math.sign(y) * (node + 12) - (y < 0 ? mark.h : 0)
      }
      things.push(
        box('ellipse', x, y, node * 2, node * 2, { color: tint }),
        icon(key, x, y, node * 1.6),
        mark,
      )
      extentX = Math.max(extentX, Math.abs(x) + node, Math.abs(mark.x), Math.abs(mark.x + mark.w))
      top = Math.min(top, y - node, mark.y)
      bottom = Math.max(bottom, y + node, mark.y + mark.h)
    }
    const w = 2 * Math.ceil(extentX + margin),
      h = Math.ceil(bottom - top + 2 * margin)
    for (const o of things) {
      o.x += w / 2
      o.y += margin - top
    }
    return { name, w, h, things }
  }
  // Wrap at a word boundary, retaining a single editable label and its exact text.
  function cycleText(value, maxSize, width, height, color, clearance = Infinity) {
    // When the bundled glyphs are available, use their advances. Use a
    // conservative estimate for unsupported characters and the small editor.
    const face = typeof Letterforms === 'function' ? Letterforms('sans1') : null
    const glyphs = []
    let cursor = 0
    for (const c of value) {
      const size = face?.body[c]?.[0]
      const em = size
        ? size / face.units
        : /\s/.test(c)
          ? 0.36
          : /[MW@%→\u2e80-\u9fff]/u.test(c)
            ? 1.05
            : /[Iil.:,'|!]/.test(c)
              ? 0.34
              : /[A-Z]/.test(c)
                ? 0.8
                : 0.65
      glyphs.push({ index: cursor, gap: /\s/.test(c), em })
      cursor += c.length
    }
    for (let fs = maxSize; fs >= 3; fs -= 0.5) {
      const wraps = []
      let line = 0,
        used = 0,
        broken = false
      while (line < glyphs.length) {
        let size = 0,
          end = line,
          space = -1,
          untilSpace = 0
        while (end < glyphs.length) {
          const next = glyphs[end]
          if (next.gap && end > line) {
            space = end
            untilSpace = size
          }
          if (end > line && (size + next.em) * fs > width) break
          size += next.em
          end++
        }
        if (end < glyphs.length && space > line) {
          end = space + 1
          size = untilSpace
        } else if (end < glyphs.length) broken = true
        used = Math.max(used, size)
        while (end < glyphs.length && glyphs[end].gap) end++
        if (end < glyphs.length) wraps.push(glyphs[end].index)
        line = end
      }
      const w = used * fs + 2,
        h = (1.34 + wraps.length * 1.21) * fs
      if (
        fs > 3 &&
        ((broken && fs > maxSize * 0.68) ||
          w > width + 2 ||
          h > height ||
          Math.hypot(w / 2, h / 2) > clearance)
      )
        continue
      return box('text', 0, 0, w, h, {
        text: value,
        fs,
        color,
        bold: true,
        leading: 1.21,
        ...(wraps.length ? { wraps } : {}),
      })
    }
  }
  function compose({ name, steps, layout = 'pathway', palette = 'violet' }) {
    name = text(name)
    requireValue(
      Array.isArray(steps) && steps.length >= 2 && steps.length <= 8,
      'Choose two to eight steps.',
    )
    requireValue(['pathway', 'cycle', 'comparison', 'grid'].includes(layout), 'Unknown layout')
    requireValue(Object.hasOwn(palettes, palette), 'Unknown palette')
    const [accent, tint, ink] = palettes[palette]
    if (layout === 'cycle') return cycleFigure(name, steps, accent, tint, ink)
    const n = steps.length,
      grid = layout === 'grid'
    const cols = grid ? Math.ceil(n / 2) : n,
      w = Math.max(1120, cols * 320)
    const h = grid ? 910 : 650,
      span = (w - 100) / cols
    const things = [label(name, w / 2, 80, Math.min(42, (w - 120) / (0.62 * name.length)), true)]
    const centers = steps.map((s, i) => {
      const occupied = grid && i >= cols ? n - cols : cols
      const x = (w - occupied * span) / 2 + span * (0.5 + (i % cols))
      const y = grid ? 270 + 374 * Math.floor(i / cols) : 315
      return { x, y }
    })
    const size = Math.min(grid || layout === 'comparison' ? 174 : 200, span * 0.54)
    if (layout === 'pathway')
      centers.forEach(({ x, y }, i) => {
        if (i === n - 1) return
        const next = centers[i + 1],
          dx = next.x - x,
          dy = next.y - y
        const dist = Math.hypot(dx, dy),
          delta = (size * 0.55 + 17) / dist
        things.push(edge(x + dx * delta, y, next.x - dx * delta, next.y, accent, 'arrow', 4))
      })
    steps.forEach((s, i) => {
      const { x, y } = centers[i],
        caption = text(s.label, 48)
      const key = s.icon || search(caption, 1)[0]?.id
      requireValue(
        index.has(key),
        'No matching icon for “' + caption + '”. Choose an icon using search_icons.',
      )
      const radius = size * 0.55
      const panelWidth = span - 18
      if (layout === 'comparison' || grid)
        things.push(box('rect', x, y + 46, panelWidth, 352, { color: tint }))
      else things.push(box('ellipse', x, y, radius * 2, radius * 2, { color: tint }))
      things.push(icon(key, x, y, size * 0.89))
      const max = 26
      const wrap = (value, maxChars) => {
        const lines = []
        for (const word of value.split(/\s+/)) {
          if (lines.length && (lines.at(-1) + ' ' + word).length <= maxChars)
            lines[lines.length - 1] += ' ' + word
          else lines.push(word)
        }
        return lines
      }
      const lines = wrap(caption, Math.ceil(panelWidth / (max * 0.57)))
      const fs = Math.min(
        max,
        panelWidth / (Math.max(...lines.map((l) => l.length)) * 0.62),
        66 / lines.length,
      )
      lines.forEach((t, j) => things.push(label(t, x, y + radius + 26 + j * fs * 1.12, fs, true, ink)))
      if (s.detail) {
        const note = text(s.detail, 64)
        const parts = wrap(note, Math.floor(panelWidth / 10.6))
        const f = Math.min(
          17,
          panelWidth / (Math.max(...parts.map((p) => p.length)) * 0.62),
          48 / parts.length,
        )
        parts.forEach((t, j) =>
          things.push(
            label(t, x, y + radius + 33 + lines.length * fs * 1.12 + j * f * 1.1, f, false, '#51617b'),
          ),
        )
      }
    })
    return { name, w, h, things }
  }
  function guideData(settings) {
    requireValue(settings && typeof settings === 'object', 'Invalid guide settings.')
    const { cols = 1, rows = 1, gutter = 0, margin = 0, x = [], y = [], visible = true } = settings
    requireValue(
      [cols, rows].every((n) => Number.isInteger(n) && n >= 1 && n <= 24),
      'Choose between 1 and 24 rows and columns.',
    )
    requireValue(
      [gutter, margin].every((n) => Number.isFinite(n) && n >= 0 && n <= 2500),
      'Choose a valid margin and gutter.',
    )
    requireValue(
      [x, y].every(
        (list) =>
          Array.isArray(list) &&
          list.length <= 64 &&
          list.every((v) => Number.isFinite(v) && v >= 0 && v <= 5000),
      ),
      'Use up to 64 guide positions per axis.',
    )
    const { insets, rowGap, locked } = settings
    const result = { cols, rows, gutter, margin, x: [...x], y: [...y], visible: !!visible }
    if (locked != null) {
      requireValue(typeof locked === 'boolean', 'Choose whether to lock guides.')
      result.locked = locked
    }
    if (insets != null) {
      requireValue(Array.isArray(insets) && insets.length===4 && insets.every(v=>Number.isFinite(v)&&v>=0&&v<=5000), 'Set the top, right, bottom and left margins in pixels.')
      result.insets = [...insets]
    }
    if (rowGap != null) {
      requireValue(Number.isFinite(rowGap)&&rowGap>=0&&rowGap<=2500,'Use a row gutter of 0–2500 pixels.')
      result.rowGap=rowGap
    }
    return result
  }
  function validate(d) {
    const doc = validatePage(d)
    if (typeof Artboards === 'undefined') return doc
    const checked = Artboards.validate(d, doc, validatePage)
    if(typeof DataFields!=='undefined') DataFields.refresh(checked,index)
    if(typeof FigureTables!=='undefined') FigureTables.refresh(checked)
    if(typeof SeriesGraph!=='undefined') SeriesGraph.refresh(checked)
    if(typeof PlotGroups!=='undefined') PlotGroups.refresh(checked)
    return checked
  }
  function validatePage(d) {
    const number = (n, min = -50000, max = 50000) => Number.isFinite(n) && n >= min && n <= max
    const color = (s) => typeof s === 'string' && /^#[a-fA-F0-9]{6}$/.test(s)
    requireValue(
      d &&
        number(d.w, 200, 5000) &&
        number(d.h, 200, 5000) &&
        Array.isArray(d.things) &&
        d.things.length <= 1500,
      'Invalid figure dimensions or object count',
    )
    const pathOK = (d) =>
      typeof d === 'string' && d.length < 1000000 && /^[Mm][MmZzLlHhVvCcSsQqTtAa0-9eE+.,\s-]+$/.test(d)
    const ids = new Set()
    const things = d.things.map((o) => {
      requireValue(
        o &&
          [
            'path',
            'chart',
            'strand',
            'icon',
            'image',
            'inset',
            'diagram',
            'table',
            'equation',
            'contents',
            'text',
            'ellipse',
            'rect',
            'line',
            'leader',
            'arrow',
          ].includes(o.kind),
        'Unsupported object',
      )
      const a = object(o.kind, o.x, o.y, o.w, o.h, {})
      requireValue(number(a.x) && number(a.y) && number(a.w, 0) && number(a.h, 0), 'Invalid coordinates')
      const key = (v) => typeof v === 'string' && /^[\w-]{1,80}$/.test(v)
      if (key(o.id)) a.id = o.id
      requireValue(!ids.has(a.id), 'Duplicate object ID')
      ids.add(a.id)
      if (key(o.group)) a.group = o.group
      if (o.pins != null) a.pins = Constraints.settings(o.pins)
      if (o.textPin != null) a.textPin = TextPins.rule(o.textPin)
      if (o.wrapRule != null) a.wrapRule = TextWrap.rule(o.wrapRule)
      if (o.sequence != null) a.sequence = Sequences.validate(o.sequence)
      if(typeof FigureLinks!=='undefined')FigureLinks.validateLayer(o,a)
      if (Number.isInteger(o.tag) && o.tag > 0 && o.tag <= 7) a.tag = o.tag
      if (typeof o.layerName === 'string' && o.layerName.trim())
        a.layerName = o.layerName.trim().slice(0, 100)
      if (o.kind === 'text' && color(o.originalInk)) a.originalInk = o.originalInk
      if (o.kind === 'path') {
        requireValue(pathOK(o.d), 'Invalid vector path')
        requireValue(
          Array.isArray(o.matrix) && o.matrix.length === 6 && o.matrix.every((v) => number(v, -1e8, 1e8)),
          'Invalid path transform',
        )
        a.d = o.d
        if(o.construction)a.construction=PathStudio.validate(o.construction)
        if(o.parametric){
          requireValue(!o.construction,'Choose one shape construction')
          a.parametric=Parametric.validate(o.parametric)
        }
        a.matrix = o.matrix.slice()
        if (o.evenOdd) a.evenOdd = true
        if (
          Array.isArray(o.dashes) &&
          o.dashes.length > 0 &&
          o.dashes.length <= 32 &&
          o.dashes.every((n) => number(n, 0, 50000))
        )
          a.dashes = [...o.dashes]
        if (o.cap === 'round' || o.cap === 'square') a.cap = o.cap
        if (o.join === 'round' || o.join === 'bevel') a.join = o.join
      }
      if (['line', 'arrow', 'leader'].includes(o.kind)) {
        if (key(o.from) && key(o.to) && o.from !== o.to) {
          a.from = o.from
          a.to = o.to
        }
        if (o.kind === 'line' && ['membrane', 'helix'].includes(o.brush)) a.brush = o.brush
        if(o.route && !a.brush && typeof Routes!=='undefined'){
          a.route=Routes.validate(o.route)
          if(key(o.from)&&o.from!==o.id)a.from=o.from
          if(key(o.to)&&o.to!==o.id&&o.to!==o.from)a.to=o.to
        }
        if (
          a.brush &&
          Array.isArray(o.controls) &&
          o.controls.length === 4 &&
          o.controls.every((n) => number(n, -3, 3))
        )
          a.controls = [...o.controls]
        if (a.brush && number(o.spacing, 0.5, 2.5)) a.spacing = o.spacing
        if (number(o.bend, -1, 1)) a.bend = o.bend
        if (['bar', 'double', 'open'].includes(o.tip)) a.tip = o.tip
      }
      if (['rect', 'ellipse', 'path'].includes(o.kind)) {
        if (o.kind === 'rect' && Number.isInteger(o.mlTone) && number(o.mlTone, 0, 5)) {
          a.mlTone = o.mlTone
          if (o.mlPanel === true) a.mlPanel = true
        }
        if (color(o.stroke)) a.stroke = o.stroke
        if (number(o.radius, 0, 5000)) a.radius = o.radius
        if (o.noFill === true) a.noFill = true
      }
      if (o.kind === 'text' && ['start', 'middle', 'end'].includes(o.align)) a.align = o.align
      if (o.flipY === true) a.flipY = true
      if (number(o.rot)) a.rot = o.rot
      if (number(o.opacity, 0, 1)) a.opacity = o.opacity
      if (number(o.hue, 0, 360)) a.hue = o.hue
      for (const field of ['rx', 'ry', 'bold', 'locked', 'hidden', 'dashed', 'italic', 'flip'])
        if (o[field] === true) a[field] = true
      if (o.clips != null && (!Array.isArray(o.clips) || o.clips.length)) a.clips = LayerClips.validate(o.clips)
      if (o.folders != null) LayerTree.load(o,a)
      const pointsOK = (points, min, max) =>
        Array.isArray(points) &&
        points.length >= min &&
        points.length <= max &&
        points.every((p) => Array.isArray(p) && p.length === 2 && p.every((v) => number(v, 0, 1)))
      if (['icon', 'image'].includes(o.kind)) {
        if (number(o.skew, -55, 55)) a.skew = o.skew
        if (o.crop) {
          const { x, y, w, h, shape, points } = o.crop
          requireValue(
            ['rect', 'oval', 'round', 'hex', 'diamond', 'polygon'].includes(shape) &&
              number(x, 0, 1) &&
              number(y, 0, 1) &&
              number(w, 0.00001, 1) &&
              number(h, 0.00001, 1) &&
              x + w <= 1.00001 &&
              y + h <= 1.00001,
            'Invalid crop',
          )
          a.crop = { x, y, w, h, shape }
          if (shape === 'polygon') {
            requireValue(pointsOK(points, 3, 48), 'Invalid crop polygon')
            a.crop.points = points
          }
        }
      }
      if (o.kind === 'strand') {
        if(o.motif!=null){
          requireValue(!o.duplex&&!o.ribbon&&o.key==null,'Use one source for this brush.')
          a.motif=BrushPattern.validate(o.motif,validatePage)
        }
        if(o.repeats!=null){
          requireValue(!o.duplex&&!o.ribbon,'Use repeat settings with pattern brushes.')
          a.repeats=BrushPattern.settings(o.repeats)
          if(o.reflectedAngles===true)a.reflectedAngles=true
        }
        if(o.placements!=null){
          requireValue(!o.duplex&&!o.ribbon,'Use fixed repeats only with a pattern brush.')
          a.placements=BrushPattern.placements(o.placements)
          requireValue(a.placements.every(m=>m.variant<(a.motif&&a.repeats&&a.repeats.order!=='together'?a.motif.things.length:1)),'Choose a source variant in this pattern.')
        }
        if(o.ribbon!=null){
          requireValue(!o.duplex && o.key==='unit_bilayer','Choose one biological brush.')
          a.ribbon=BioBrush.validate(o.ribbon)
        }
        if (o.duplex != null) {
          requireValue(o.key === 'unit_dna', 'Choose the DNA motif for paired strands.')
          a.duplex = duplexData(o.duplex)
        }
        const { points, unit, spacing, offset, closed, follow, smooth } = o
        requireValue(
          pointsOK(points, closed ? 3 : 2, 64) &&
            number(unit, 1, 1000) &&
            number(spacing, 0.4, 4) &&
            number(offset, -360, 360),
          'Invalid brush',
        )
        Object.assign(a, {
          points,
          unit,
          spacing,
          offset,
          closed: !!closed,
          follow: follow !== false,
          smooth: smooth !== false,
        })
        if(o.tangents!=null)a.tangents=BrushPath.validate({...a,tangents:o.tangents})
      }
      if(o.kind==='contents'){
        requireValue(a.w>0 && a.h>0 && !o.heading && !o.hyperlink,'Choose a valid contents frame.')
        a.contents=Publication.contents(o.contents)
      }
      else if (o.kind === 'table') a.table = FigureTables.validate(o.table,index)
      else if (o.kind === 'diagram') a.diagram = Diagrams.validate(o.diagram,index)
      else if (o.kind === 'inset') a.inset = Insets.validate(o.inset, validatePage)
      else if (o.kind === 'chart') {
        a.chart = chartData(o.chart)
        if (o.plotGroup && a.chart.type === 'scientific') a.plotGroup = PlotGroups.validate(o.plotGroup)
      }
      else if (o.kind === 'icon' || (o.kind === 'strand'&&!a.motif)) {
        requireValue(index.has(o.key), 'Missing library icon')
        a.key = o.key
        if(o.illustration!=null) {
          requireValue(o.kind==='icon'&&BioDesign.has(o.key),'Choose an adjustable illustration first.')
          a.illustration=BioDesign.normal(o.key,o.illustration)
        }
        if (o.inkMap != null && !a.ribbon && !a.duplex) {
          const replacements = ColorStyle.validate(o.inkMap)
          if (Object.keys(replacements).length) a.inkMap = replacements
        }
      } else if (o.kind === 'image') {
        if (o.chemical != null) {
          requireValue(o.src == null && !o.trace && !o.imageLab && !o.vector && !o.parts && !o.pdbCode, 'A chemical drawing uses a single atom and bond graph.')
          a.chemical = Chemistry.normalize(o.chemical)
        }
        requireValue(
          a.chemical ||
          (o.src == null && o.trace?.illustration && !o.imageLab && !o.vector) ||
            (typeof o.src === 'string' && /^data:image\/(?:png|webp|jpeg);base64,[A-Za-z0-9+/=]+$/.test(o.src)),
          'Invalid image',
        )
        if (o.src) a.src = o.src
        if (o.imageLab) a.imageLab = ScienceData.imageLab(o.imageLab)
        if (o.metric) a.metric = ScaleMarks.metric(o.metric)
        if (o.scaleBar) {
          requireValue(a.metric, 'Calibrate this image first.')
          a.scaleBar = ScaleMarks.settings(o.scaleBar)
        }
        if (typeof o.pdbCode === 'string' && /^(?:[0-9][A-Z0-9]{3}|PDB_[A-Z0-9]{8})$/i.test(o.pdbCode)) a.pdbCode = o.pdbCode.toUpperCase()
        if (o.vector) {
          const { w, h, ink, layers, outline } = o.vector
          requireValue(
            number(w, 1, 4096) &&
              number(h, 1, 4096) &&
              color(ink) &&
              number(outline, 0, 10) &&
              Array.isArray(layers) &&
              layers.length > 0 &&
              layers.length <= 16 &&
              layers.every(
                (row) =>
                  Array.isArray(row) &&
                  row.length === 2 &&
                  (row[0] === 'none' || color(row[0])) &&
                  typeof row[1] === 'string' &&
                  row[1].length < 1500000 &&
                  /^[MLQZ0-9. ,+-]+$/i.test(row[1]),
              ),
            'Invalid icon vector',
          )
          a.vector = { w, h, ink, layers, outline }
          if (o.vector.regions != null) a.vector.regions = IconTrace.regions(o.vector)
          const boundary = o.vector.boundary
          if (boundary) {
            requireValue(
              typeof boundary === 'string' &&
                boundary.length < 1500000 &&
                /^[MLQZ0-9. ,+-]+$/i.test(boundary),
              'Invalid icon contour',
            )
            a.vector.boundary = boundary
          }
        }
        if (o.trace) {
          const { width, segments } = o.trace
          requireValue(
            number(width, 0.1, 15) &&
              Array.isArray(segments) &&
              segments.length > 0 &&
              segments.length <= ProteinArt.maxSites &&
              segments.every(
                (s) =>
                  Array.isArray(s) &&
                  s.length === 9 &&
                  color(s[0]) &&
                  s.slice(1).every((v) => number(v, -256, 512)),
              ),
            'Invalid structure trace',
          )
          a.trace = { width, segments, ...(o.trace.illustration ? ProteinArt.extras(o.trace) : {}) }
        }
        if (typeof o.iconName === 'string') a.iconName = o.iconName.slice(0, 100)
      } else {
        a.color = color(o.color) ? o.color : '#27324c'
        if(o.kind==='equation'){
          requireValue(a.w>0 && a.h>0, 'Use positive dimensions for an equation.')
          a.equation = EquationArt.validate(o.equation)
        }
        if (o.kind === 'text') {
          text(o.text, 4000)
          requireValue(o.text.length <= 4000, 'Use up to 4,000 characters per text box.')
          a.text = o.text
          if (
            ['Arial', 'Helvetica', 'Georgia', 'Times New Roman', 'Verdana', 'Courier New'].includes(
              o.family,
            )
          )
            a.family = o.family
          if (number(o.leading, 1, 2.5)) a.leading = o.leading
          if (o.underline === true) a.underline = true
          const length = a.text.length
          if(o.typeset!=null) a.typeset=TypeLayout.validate(o.typeset,length)
          if(o.textArea!=null&&a.typeset) a.textArea=TextWrap.area(o.textArea)
          if(o.flow!=null){
            requireValue(a.typeset?.mode==='frame'&&!o.symbol,'A text story needs independent text frames.')
            a.flow=TypeLayout.flowData(o.flow,length)
          }
          if (
            Array.isArray(o.wraps) &&
            o.wraps.length < length &&
            o.wraps.every(
              (v, i) => Number.isInteger(v) && v > 0 && v < length && (!i || v > o.wraps[i - 1]),
            )
          )
            a.wraps = o.wraps
          if (
            Array.isArray(o.runs) &&
            o.runs.length &&
            o.runs.length <= length &&
            o.runs.every(
              (r, i) =>
                Array.isArray(r) &&
                r.length === 3 &&
                r.every(Number.isInteger) &&
                r[0] === (i ? o.runs[i - 1][1] : 0) &&
                r[1] > r[0] &&
                r[2] >= 0 &&
                r[2] < 24,
            ) &&
            o.runs.at(-1)[1] === length
          )
            a.runs = o.runs
          if (number(o.tracking, -0.1, 0.5)) a.tracking = o.tracking
          if (number(o.glyphWidth, 1, 10000)) a.glyphWidth = o.glyphWidth
          if (number(o.slant, -89, 89)) a.slant = o.slant
          a.fs = number(o.fs, 0.01, 5000) ? o.fs : 24
        } else if (number(o.weight, 0.1, 100)) a.weight = o.weight
      }
      const ramp = (v) => {
        requireValue(
          ['linear', 'radial'].includes(v.ramp) &&
            color(v.fill) &&
            color(v.end) &&
            number(v.angle ?? 0, -360, 360),
          'Invalid gradient',
        )
        return { ramp: v.ramp, fill: v.fill, end: v.end, angle: v.angle ?? 0 }
      }
      if (o.gradient && ['path', 'rect', 'ellipse'].includes(o.kind)) a.gradient = ramp(o.gradient)
      if (
        [
          'multiply',
          'screen',
          'overlay',
          'darken',
          'lighten',
          'color-dodge',
          'color-burn',
          'hard-light',
          'soft-light',
          'difference',
          'exclusion',
          'hue',
          'saturation',
          'color',
          'luminosity',
        ].includes(o.blend)
      )
        a.blend = o.blend
      if (number(o.blur, 0, 100)) a.blur = o.blur
      if (o.shadow) {
        const { x, y, blur, opacity, color: ink } = o.shadow
        requireValue(
          number(x, -500, 500) &&
            number(y, -500, 500) &&
            number(blur, 0, 100) &&
            number(opacity, 0, 1) &&
            color(ink),
          'Invalid layer shadow',
        )
        a.shadow = { x, y, blur, opacity, color: ink }
      }
      if (o.appearance) {
        const look=Appearance.validate(o.appearance,a)
        for(const paint of look.paints||[])if(paint.source?.kind==='icon')
          requireValue(index.has(paint.source.key),'Missing tile icon')
        if(Object.keys(look).length)a.appearance=look
      }
      if (o.partSets != null && (a.key || a.trace || a.vector) && !a.duplex && !a.ribbon) {
        PartSets.assign(a, PartSets.validate(o.partSets))
      }
      if (o.parts && (a.key || a.trace || a.vector)) {
        const entries = Object.entries(o.parts)
        requireValue(entries.length <= 12000, 'Too many icon parts')
        const parts = {}
        for (const [key, p] of entries) {
          requireValue(/^(0|[1-9]\d{0,4})$/.test(key) && p && typeof p === 'object', 'Invalid icon part')
          const q = {}
          if (p.d != null) {
            requireValue(pathOK(p.d), 'Invalid part curve')
            q.d = p.d
          }
          for (const k of ['hidden', 'locked']) if (p[k] === true) q[k] = true
          if (typeof p.name === 'string' && p.name.trim()) q.name = p.name.trim().slice(0, 70)
          for (const k of ['stroke', 'fill']) if (p[k] === 'none' || color(p[k])) q[k] = p[k]
          if (p.ramp) Object.assign(q, ramp(p))
          if (color(p.tint)) q.tint = p.tint
          if (number(p.strength, 0, 100)) q.strength = p.strength
          if (['solid', 'dots', 'dash'].includes(p.dash)) q.dash = p.dash
          for (const [k, min, max] of [
            ['weight', 0, 500],
            ['shade', -100, 200],
            ['opacity', 0, 1],
            ['saturation', 0, 300],
          ])
            if (number(p[k], min, max)) q[k] = p[k]
          if (p.matrix) {
            requireValue(
              Array.isArray(p.matrix) &&
                p.matrix.length === 6 &&
                p.matrix.every((n) => number(n, -1e9, 1e9)),
              'Invalid part transform',
            )
            q.matrix = p.matrix.slice()
          }
          if (Object.keys(q).length) parts[key] = q
        }
        if (Object.keys(parts).length) a.parts = parts
      }
      if (o.picture != null) {
        requireValue(PictureFrames.supported(a), 'Use a photo, image, icon or empty shape for a picture frame.')
        a.picture = PictureFrames.validate(o.picture)
      }
      if (o.plane != null) {
        requireValue(PlaneStudio.valid(a), 'Choose artwork for a projected plane.')
        a.plane = PlaneStudio.settings(o.plane, true)
        if (a.plane.depth) PlaneStudio.sides(a)
      }
      if (o.resource != null && FigureResources.kind(a)) a.resource = FigureResources.metadata(o.resource)
      if (o.field != null) a.field = DataFields.validate(o.field,a)
      if (o.heading != null) a.heading=Publication.mark(o.heading)
      if (o.hyperlink != null) a.hyperlink=Publication.link(o.hyperlink)
      if (o.running != null && a.kind==='text' && a.field?.mode==='text') {
        requireValue(['header','footer'].includes(o.running)&&['start','middle','end','outer','inner'].includes(o.runningAlign),'Check the running text position.')
        a.running=o.running
        a.runningAlign=o.runningAlign
      }
      return a
    })
    if (things.some((o) => o.sequence)) Sequences.checkPage(things)
    if (things.some((o) => o.inset)) Insets.checkPage(things)
    if (things.some((o) => o.clips)) LayerClips.checkPage(things)
    const sheets=d.sheets?.length?ScienceData.sheets(d.sheets):[]
    return {
      name: text(d.name, 100),
      w: d.w,
      h: d.h,
      things,
      ...(sheets.length ? { sheets } : {}),
      ...(d.guides ? { guides: guideData(d.guides) } : {}),
      ...(typeof d.importCredit === 'string' ? { importCredit: d.importCredit.slice(0, 32000) } : {}),
    }
  }

  const id = uuid
  const item = (kind, x, y, w, h, attrs = {}) => ({
    id: id(),
    kind,
    x,
    y,
    w,
    h,
    rot: 0,
    opacity: 1,
    ...attrs,
  })
  const pic = (key, x, y, w, h = w, rot = 0) => item('icon', x - w / 2, y - h / 2, w, h, { key, rot })
  const txt = (text, x, y, fs = 26, bold = false, color = '#222b42') =>
    item('text', x - text.length * fs * 0.31, y - fs * 0.68, text.length * fs * 0.62, fs * 1.36, {
      text,
      fs,
      bold,
      color,
    })
  const line = (x, y, x2, y2, kind = 'line', color = '#35435c', weight = 2.3) =>
    item(kind, Math.min(x, x2), Math.min(y, y2), Math.abs(x2 - x), Math.abs(y2 - y), {
      rx: x > x2,
      ry: y > y2,
      color,
      weight,
    })
  function template(t) {
    const things = [],
      put = (...o) => things.push(...o)
    if (t === 0) {
      put(pic('tc', 337, 394, 424), pic('tum', 860, 394, 446))
      function ring(cx, r, angles, key, w, h) {
        for (const deg of angles) {
          let a = (deg * Math.PI) / 180
          put(pic(key, cx + Math.cos(a) * r, 394 + Math.sin(a) * r, w, h, deg + 90))
        }
      }
      ring(337, 208, [-176, -149, -126, -99, -73, -48, 23, 42, 65, 112, 131, 154], 'car', 38, 56)
      ring(860, 212, [-145, -118, -91, -67, -46, -21, 4, 26, 47, 70, 94, 119, 142, 163], 'ag', 33, 44)
      for (const y of [327]) {
        put(pic('car', 552, y, 47, 105, 90), pic('ag', 633, y, 45, 91, -90))
      }
      for (const [x, y, d] of [
        [414, 336, 35],
        [463, 371, 39],
        [415, 410, 28],
        [471, 425, 32],
        [432, 461, 39],
        [489, 395, 22],
        [455, 317, 22],
      ])
        put(pic('gran', x, y, d))
      put(pic('cargo', 573, 394, 89, 61), line(616, 393, 700, 393, 'arrow', '#4a4678', 3.3))
      const lead = (x, y, u, v) => put(line(x, y, u, v, 'leader'))
      lead(527, 178, 563, 317)
      lead(670, 178, 620, 318)
      lead(316, 660, 433, 468)
      lead(610, 660, 593, 411)
      lead(896, 660, 884, 448)
      put(
        txt('CAR-T cell', 313, 92, 36, true, '#177e8b'),
        txt('Tumor cell', 886, 92, 36, true, '#b84465'),
        txt('CAR', 525, 153, 25),
        txt('Tumor antigen', 674, 153, 25),
        txt('Cytotoxic granules', 292, 692, 25),
        txt('Perforin & granzymes', 610, 692, 25),
        txt('Nucleus', 896, 692, 25),
      )
    } else if (t === 1 || t === 2) {
      const data =
        t === 1
          ? [
              ['dna', 'DNA'],
              ['b162', 'Ribosome'],
              ['igg', 'Antibody'],
            ]
          : [
              ['b305', 'Mouse'],
              ['b838', 'Brain'],
              ['b1604', 'Neuron'],
            ]
      put(txt(t === 1 ? 'Antibody expression' : 'From organism to cell', 600, 135, 42, true))
      data.forEach(([key, label], i) => {
        let x = 235 + i * 365
        put(pic(key, x, 389, 225), txt(label, x, 590, 30, true))
        if (i < 2) put(line(x + 129, 390, x + 232, 390, 'arrow', '#6256b1', 4))
      })
    }
    return {
      name: ['CAR-T cell recognition', 'Antibody expression', 'From organism to cell', 'Untitled figure'][
        t
      ],
      w: 1200,
      h: 790,
      things,
    }
  }

  const presets = [
    [
      'Gene expression',
      'pathway',
      'violet',
      [
        ['dna', 'DNA'],
        ['b1318', 'RNA'],
        ['b1155', 'Protein'],
      ],
    ],
    [
      'Immune cells',
      'grid',
      'teal',
      [
        ['tc', 'T cell'],
        ['b357', 'B cell'],
        ['b434', 'Macrophage'],
        ['b366', 'Dendritic cell'],
      ],
    ],
    [
      'Cell culture and imaging',
      'pathway',
      'ocean',
      [
        ['b1242', 'Cell culture'],
        ['b1260', 'Sample preparation'],
        ['b1211', 'Microscopy'],
      ],
    ],
    [
      'Healthy and malignant cells',
      'comparison',
      'berry',
      [
        ['b357', 'B lymphocyte'],
        ['b1330', 'Malignant cell'],
      ],
    ],
    [
      'Organ systems',
      'grid',
      'berry',
      [
        ['b838', 'Brain'],
        ['b922', 'Heart'],
        ['b940', 'Kidney'],
        ['b951', 'Liver'],
      ],
    ],
    [
      'Study cycle',
      'cycle',
      'violet',
      [
        ['b1260', 'Prepare'],
        ['b1211', 'Observe'],
        ['b838', 'Interpret'],
        ['b1284', 'Refine'],
      ],
    ],
  ].map(([name, layout, palette, pairs]) => ({
    name,
    layout,
    palette,
    steps: pairs.map(([icon, label]) => ({ icon, label })),
  }))

  function duplexData(input = {}) {
    requireValue(input && typeof input === 'object' && !Array.isArray(input), 'Invalid DNA settings.')
    const d = {
      bases: ['#008477', '#cc6051', '#3b69bf', '#a36a14'],
      look: 'letters',
      sites: 18,
      ends: [0, 0, 0, 0],
      first: '#264988',
      second: '#087868',
      weight: 3,
      labels: true,
      colors: true,
      single: false,
      ...input,
    }
    const { look, sites, ends, first, second, weight, labels, colors, single } = d
    if(d.sequence!=null)requireValue(typeof d.sequence==='string' && /^[ATCG]+$/.test(d.sequence) && d.sequence.length===sites,'Use one A, T, C or G for each position.')
    if(d.turns!=null)requireValue(Number.isFinite(d.turns)&&d.turns>0&&d.turns<=40,'Use up to 40 helix turns.')
    if(d.phase!=null)requireValue(Number.isFinite(d.phase)&&d.phase>=0&&d.phase<=1,'Choose a twist origin from 0 to 1.')
    requireValue(['letters', 'tiles', 'beads', 'twist', 'rungs'].includes(look), 'Unknown DNA style')
    requireValue(Number.isInteger(sites) && sites >= 3 && sites <= 180, 'Choose 3 to 180 positions.')
    requireValue(
      Array.isArray(ends) &&
        ends.length === 4 &&
        ends.every((n) => Number.isInteger(n) && n >= 0) &&
        ends[0] + ends[1] < sites &&
        ends[2] + ends[3] < sites,
      'Leave at least one base on each visible strand.',
    )
    requireValue(
      Array.isArray(d.bases) &&
        d.bases.length === 4 &&
        [first, second, ...d.bases].every((v) => typeof v === 'string' && /^#[a-f0-9]{6}$/i.test(v)) &&
        Number.isFinite(weight) &&
        weight >= 1 &&
        weight <= 6,
      'Invalid DNA paint',
    )
    return {
      look,
      sites,
      bases: [...d.bases],
      ...(d.sequence!=null?{sequence:d.sequence}:{}),
      ...(d.phase!=null?{phase:d.phase}:{}),
      ...(d.turns!=null?{turns:d.turns}:{}),
      ends: [...ends],
      first,
      second,
      weight,
      labels: !!labels,
      colors: !!colors,
      single: !!single,
    }
  }

  function plotDomain({ type, rows }) {
    const values = rows.flatMap(([, a, ...rest]) => {
      if (type === 'error') return [a - rest[0], a + rest[0]]
      if (type === 'stacked') return [0, rest.reduce((v, n) => v + n, a)]
      return [a, ...rest]
    })
    if (type === 'bar') values.push(0)
    return [Math.min(...values), Math.max(...values)]
  }
  function chartData(c) {
    if (c?.type === 'scientific') {
      const chart = ScienceData.chart(c)
      // Reject combinations that cannot render (for example log scales with zeros).
      ScientificDrawing.render(chart)
      return chart
    }
    const str = (s, max) => typeof s === 'string' && s.length <= max && !/[\r\n\t]/.test(s)
    requireValue(
      c &&
        ['line', 'scatter', 'bar', 'matrix', 'box', 'strip', 'paired', 'error', 'stacked', 'band'].includes(
          c.type,
        ) &&
        str(c.title, 48) &&
        str(c.y, 32) &&
        ['ocean', 'forest', 'violet', 'ember'].includes(c.palette),
      'Invalid chart settings',
    )
    const { type, title, y, palette, headers, rows } = c
    const matrix = type === 'matrix',
      numeric = ['line', 'scatter', 'band'].includes(type),
      dist = ['box', 'strip'].includes(type)
    requireValue(
      Array.isArray(headers) &&
        headers.length >= 2 &&
        headers.length <= (matrix ? 13 : 5) &&
        headers.every((s) => str(s, 32) && s.trim()),
      'Supply a header for each column.',
    )
    requireValue(
      Array.isArray(rows) &&
        rows.length >= (numeric ? 2 : 1) &&
        rows.length <= (matrix ? 12 : numeric || dist || type === 'paired' ? 500 : 20),
      'Use 2–500 rows for curves, 1–500 for observations, 1–20 for bars or up to 12 for a matrix.',
    )
    requireValue(
      rows.every(
        (r) =>
          Array.isArray(r) &&
          r.length === headers.length &&
          r.every((v, i) =>
            !i && !numeric
              ? str(v, 32) && v.trim()
              : Number.isFinite(v) && Math.abs(v) <= 1e12 && (v === 0 || Math.abs(v) >= 1e-300),
          ),
      ),
      'Check the number of columns and numeric values in every row.',
    )
    if (numeric) {
      for (const values of [rows.map((r) => r[0]), rows.flatMap((r) => r.slice(1))]) {
        const lo = Math.min(...values),
          hi = Math.max(...values)
        requireValue(
          hi === lo || hi - lo >= Math.max(1e-300, Math.max(Math.abs(lo), Math.abs(hi)) * 1e-12),
          'Rescale the data to show a wider numeric range.',
        )
      }
    }
    if (dist)
      requireValue(
        headers.length === 2 && new Set(rows.map((r) => r[0])).size <= 20,
        'Use group and value columns, with up to 20 groups.',
      )
    if (type === 'paired')
      requireValue(headers.length >= 3, 'Use an ID and two to four measurements per row.')
    if (type === 'stacked')
      requireValue(
        rows.every((r) => r.slice(1).every((n) => n >= 0)),
        'Stacked bars need nonnegative values.',
      )
    if (type === 'error')
      requireValue(
        headers.length === 3 && rows.every((r) => r[2] >= 0),
        'Use a name, estimate and nonnegative error per row.',
      )
    if (type === 'band')
      requireValue(
        headers.length === 4 &&
          rows.every(([x, v, l, h], i) => l <= v && v <= h && (!i || x > rows[i - 1][0])),
        'Use increasing x, estimate, lower and upper limits in order. Limits must contain the estimate.',
      )
    const result = { type, title, y, palette, headers: [...headers], rows: rows.map((r) => [...r]) }
    for (const k of ['grid', 'legend', 'dots', 'values']) if (typeof c[k] === 'boolean') result[k] = c[k]
    if (c.colors != null) {
      requireValue(
        Array.isArray(c.colors) &&
          c.colors.length === 4 &&
          c.colors.every((v) => typeof v === 'string' && /^#[a-f0-9]{6}$/i.test(v)),
        'Supply four plot colors.',
      )
      result.colors = [...c.colors]
    }
    for (const [k, l, h] of [
      ['fontSize', 10, 20],
      ['thickness', 1, 6],
    ])
      if (c[k] != null) {
        requireValue(
          Number.isFinite(c[k]) && c[k] >= l && c[k] <= h,
          'Check the chart type size and line weight.',
        )
        result[k] = c[k]
      }
    if (!matrix) {
      const [low, high] = plotDomain(c)
      const min = c.yMin ?? low,
        max = c.yMax ?? high
      requireValue(
        Number.isFinite(min) && Number.isFinite(max) && min <= low && max >= high,
        'Axis limits must include all data and the baseline for bars.',
      )
      requireValue(
        (min === max && c.yMin == null && c.yMax == null) ||
          (max - min >= Math.max(1e-300, Math.max(Math.abs(min), Math.abs(max)) * 1e-12) &&
            Math.max(Math.abs(min), Math.abs(max)) <= 1e13),
        'Choose a wider axis range.',
      )
      if (c.yMin != null) result.yMin = min
      if (c.yMax != null) result.yMax = max
    }
    return result
  }
  function neuralDiagram(widths, colour = '#637fd1') {
    requireValue(
      Array.isArray(widths) &&
        widths.length >= 2 &&
        widths.length <= 8 &&
        widths.every((v) => Number.isInteger(v) && v >= 1 && v <= 12),
      'Use 2–8 layers with 1–12 nodes each.',
    )
    requireValue(/^#[a-f0-9]{6}$/i.test(colour), 'Choose a network color.')
    const nodes = [],
      links = [],
      step = Math.min(83, 448 / Math.max(1, Math.max(...widths) - 1)),
      size = Math.min(40, step * 0.65)
    let prev = []
    widths.forEach((n, i) => {
      const col = []
      for (let j = 0; j < n; j++) {
        const x = 75 + (i * 810) / (widths.length - 1),
          y = 255 + (j - (n - 1) / 2) * step
        const e = box('ellipse', x, y, size, size, {
          color: i === 0 ? '#bcebe7' : i === widths.length - 1 ? '#ffc9ac' : '#f1f3fc',
          stroke: i === 0 ? '#218a88' : i === widths.length - 1 ? '#c16b4b' : colour,
          weight: 2.8,
        })
        for (const a of prev)
          links.push({
            ...edge(a.x + size / 2, a.y + size / 2, x, y, '#93a6c4', 'line', 1.8),
            from: a.id,
            to: e.id,
          })
        nodes.push(e)
        col.push(e)
      }
      prev = col
    })
    return { name: 'Neural network', w: 960, h: 510, things: [...links, ...nodes] }
  }
  // Components use native shapes and text so labels, dimensions and colors
  // remain editable after ungrouping or opening a saved project.
  const moduleColors = [
    ['#e4f0ff', '#457cc3'],
    ['#dcf6ef', '#1a897e'],
    ['#eee8fd', '#7858be'],
    ['#ffede3', '#c5673d'],
    ['#f5f7fb', '#60738d'],
    ['#fce5ef', '#b74e7f'],
  ]
  const solidColors = ['#aacef5', '#93dac9', '#c7b5ee', '#f5bd96', '#c4cedc', '#efb3cd']
  const darkColors = ['#22518c', '#11605a', '#543684', '#863e1d', '#33465d', '#7c2950']
  function styleOptions(p) {
    return {
      ...(typeof p?.custom === 'string' && /^#[a-f0-9]{6}$/i.test(p.custom) ? { custom: p.custom } : {}),
      mode: ['paper', 'bold', 'solid', 'soft', 'bare'].includes(p?.mode) ? p.mode : 'paper',
      radius: [0, 6, 14, 24].includes(p?.radius) ? p.radius : 0,
      weight: [0, 1.5, 2.5, 4].includes(p?.weight) ? p.weight : 2.5,
    }
  }
  // Old projects have native rectangles without a tone index. Recognize the
  // original block palette on demand and leave saved files alone on load.
  function blockTone(o) {
    if (o.kind !== 'rect') return -1
    if (Number.isInteger(o.mlTone) && moduleColors[o.mlTone]) return o.mlTone
    if (o.group && o.radius === 21 && ['#eaf8f6', '#fff3eb', '#f1f4fc'].includes(o.color))
      return { '#eaf8f6': 1, '#fff3eb': 3, '#f1f4fc': 0 }[o.color]
    return moduleColors.findIndex(([fill, stroke]) => o.color === fill && o.stroke === stroke)
  }
  function styleBlock(o, settings) {
    const { mode, radius, weight, custom } = styleOptions(settings)
    const index = blockTone(o),
      tone = index < 0 ? 4 : index
    const [soft, accent] = moduleColors[tone]
    if (index >= 0 && o.mlTone === undefined) {
      o.mlTone = index
      if (o.radius === 21 && !o.stroke) o.mlPanel = true
    }
    const bare = mode === 'bare' || (mode === 'paper' && o.mlPanel)
    o.radius = Math.min(radius, o.w / 2, o.h / 2)
    o.color =
      mode === 'bold'
        ? custom || ['#1853ad', '#007363', '#6932a8', '#ae4212', '#34475e', '#a42159'][tone]
        : mode === 'solid'
          ? solidColors[tone]
          : mode === 'soft'
            ? soft
            : '#ffffff'
    o.opacity = 1
    if (bare) o.noFill = true
    else delete o.noFill
    if (bare || !weight) delete o.stroke
    else o.stroke = mode === 'bold' ? o.color : mode === 'soft' ? accent : darkColors[tone]
    o.weight = weight || 2.5
    return o
  }
  function styleBlocks(boxes, items, settings) {
    const tones = new Map()
    for (const box of boxes) {
      styleBlock(box, settings)
      if (box.group) tones.set(box.group, box.color)
    }
    for (const label of items) {
      if (label.kind !== 'text' || !tones.has(label.group) || label.locked || label.hidden) continue
      if (settings?.mode === 'bold') {
        label.originalInk ??= label.color
        const rgb = tones
          .get(label.group)
          .slice(1)
          .match(/../g)
          .map((h) => parseInt(h, 16) / 255)
          .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
        label.color = rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722 > 0.179 ? '#000000' : '#ffffff'
      } else if (label.originalInk) {
        label.color = label.originalInk
        delete label.originalInk
      }
    }
  }
  function moduleParts(
    label,
    subtitle = '',
    style = 0,
    depth = 1,
    width = 230,
    height = 92,
    x = 0,
    y = 0,
    settings,
  ) {
    const stroke = darkColors[style],
      g = uuid(),
      pieces = []
    for (let i = depth - 1; i >= 0; i--)
      pieces.push(styleBlock(box('rect', x + i * 8, y - i * 8, width, height, { mlTone: style }), settings))
    const caption = (s, yp, fs, bold, color) => {
      if (!s) return
      const a = txt(s, x, yp, Math.min(fs, (width - 24) / (0.62 * s.length)), bold, color)
      a.w = width - 12
      a.x = x - a.w / 2
      pieces.push(a)
    }
    caption(label, y - (subtitle ? height * 0.14 : 0), Math.min(24, height * 0.29), true, '#263858')
    caption(subtitle, y + height * 0.19, Math.min(18, height * 0.22), false, stroke)
    const result = pieces.map((o) => ({ ...o, group: g }))
    if (settings?.mode === 'bold')
      styleBlocks(
        result.filter((o) => o.kind === 'rect'),
        result,
        settings,
      )
    return result
  }
  const detailed = [
    ['unet', 'U-Net segmentation'],
    ['dot-attention', 'Scaled dot-product attention'],
    ['lora', 'Low-rank adaptation'],
    ['clip', 'Image–text contrastive learning'],
    ['vit', 'Vision Transformer'],
    ['moe', 'Mixture of experts'],
    ['diffusion', 'Diffusion and denoising'],
    ['residual', 'Residual block'],
    ['model-metrics', 'Model evaluation · example data'],
  ]
  function architecture([id, name]) {
    const things = [],
      w = 1440,
      h = 800
    const add = (...items) => things.push(...items)
    const ink = '#294061',
      muted = '#5e7492',
      accent = '#197f7b'
    const cap = (s, x, y, fs = 22, bold = false, c = muted) => add(txt(s, x, y, fs, bold, c))
    const mark = (k, x, y, size = 130) => add(pic('ml_' + k, x, y, size, (size * 100) / 112))
    const block = (s, x, y, i = 0, t = '', width = 225, height = 92, d = 1) =>
      add(...moduleParts(s, t, i, d, width, height, x, y))
    const link = (x, y, u, v, col = muted, dashed = false) =>
      add({ ...edge(x, y, u, v, col, 'arrow', 3.3), dashed })
    const segment = (x, y, u, v, col = muted) => add(edge(x, y, u, v, col, 'line', 3.2))
    const dot = (x, y, sign = '+') => {
      add(box('ellipse', x, y, 62, 62, { color: '#ffffff', stroke: accent, weight: 3 }))
      cap(sign, x, y, 34, true, accent)
    }
    cap(name, w / 2, 69, 40, true, ink)
    if (id === 'unet') {
      const levels = [
        ['64', '256 × 256'],
        ['128', '128 × 128'],
        ['256', '64 × 64'],
        ['512', '32 × 32'],
      ]
      for (let i = 0; i < 3; i++) {
        const x = 215 + i * 163,
          u = w - x,
          y = 193 + i * 144,
          dim = levels[i]
        block(dim[0] + ' channels', x, y, 0, dim[1], 186, 86, 3)
        block(dim[0] + ' channels', u, y, 1, dim[1], 186, 86, 3)
        link(x + 120, y, u - 104, y, accent, true)
        cap('Skip', w / 2, y - 22, 18, true, accent)
        if (i < 2) {
          link(x + 50, y + 50, x + 126, y + 80)
          link(u - 128, y + 80, u - 65, y + 52)
        } else {
          link(x + 32, y + 51, 651, 616)
          link(801, 609, u - 42, y + 51)
          block('512 channels', 720, 671, 2, '32 × 32', 225, 86, 3)
          cap('Encoder', 218, 312, 21, true)
          cap('Decoder', 1222, 312, 21, true, accent)
          cap('Bottleneck', 720, 755, 19, true)
          link(42, 193, 112, 193)
          link(1344, 193, 1402, 193)
        }
      }
    } else if (id === 'dot-attention') {
      block('Queries', 160, 218, 0, 'Q')
      block('Keys', 160, 395, 0, 'K')
      block('Values', 160, 650, 0, 'V')
      block('Matrix product', 455, 305, 2, 'QKᵀ', 228)
      link(281, 218, 336, 283)
      link(281, 395, 336, 327)
      link(576, 305, 638, 305)
      block('Scale', 746, 305, 1, 'Divide by √dₖ', 200)
      link(854, 305, 919, 305)
      block('Add mask', 1030, 305, 4, 'Optional', 206)
      link(1140, 305, 1198, 305)
      block('Softmax', 1294, 305, 2, 'Per row', 180)
      link(1294, 360, 1294, 420)
      mark('attnmap', 1294, 489, 125)
      cap('Weights', 1154, 489, 21, true)
      link(1294, 553, 1294, 594)
      block('Output', 1294, 650, 1, 'Weights × V', 200)
      link(282, 650, 1185, 650)
      cap('Value path', 699, 621, 20)
    } else if (id === 'lora' || id === 'residual') {
      const lora = id === 'lora'
      block('Input', 150, 399, 4, 'x', 186)
      segment(249, 399, 319, 399)
      segment(319, 243, 319, 568)
      link(319, 243, 453, 243)
      link(319, 568, 453, 568)
      block(lora ? 'Frozen weights' : 'Identity path', 732, 243, 0, lora ? 'W₀ x' : 'x', 528, 105)
      mark(lora ? 'frozenmark' : 'bypass', 731, 153, 64)
      block(lora ? 'Down projection' : 'Convolution', 581, 568, 2, lora ? 'A · rank r' : '3 × 3 + ReLU')
      block(lora ? 'Up projection' : 'Convolution', 888, 568, 1, lora ? 'B · scale α / r' : '3 × 3')
      link(703, 568, 764, 568)
      link(1004, 243, 1092, 372)
      link(1004, 568, 1092, 426)
      dot(1113, 399)
      link(1152, 399, 1206, 399)
      block('Output', 1306, 399, 3, lora ? 'h' : 'x + F(x)', 178)
      cap(lora ? 'Trainable branch' : 'Residual branch', 731, 672, 25, true, accent)
    } else if (id === 'clip') {
      for (let i = 0; i < 2; i++) {
        const y = 262 + i * 297
        mark(i ? 'prompt' : 'image', 146, y, 147)
        cap(i ? 'Caption batch' : 'Image batch', 146, y + 105, 22, true)
        link(233, y, 316, y)
        block(i ? 'Text encoder' : 'Image encoder', 457, y, i, 'Feature extraction', 255, 105)
        link(595, y, 674, y)
        block('Projection', 805, y, 2, 'L2 normalization', 236, 105)
        link(936, y, 1055, 390 + 40 * i)
      }
      mark('similarity', 1178, 410, 262)
      cap('Pairwise similarity', 1178, 585, 25, true, ink)
      cap('Contrastive loss over image–text pairs', 721, 723, 24, true, accent)
    } else if (id === 'vit') {
      mark('image', 134, 329, 162)
      cap('Image', 134, 437, 23, true)
      link(226, 329, 282, 329)
      mark('vit', 389, 329, 180)
      cap('Patches', 389, 437, 23, true)
      link(492, 329, 536, 329)
      block('Linear projection', 665, 329, 0, 'Patch embeddings', 238)
      block('Class token', 665, 160, 1, 'Learned', 205, 78)
      link(775, 160, 872, 294)
      link(791, 329, 856, 329)
      dot(893, 329, 'C')
      cap('Concatenate', 893, 401, 18)
      link(929, 329, 986, 329)
      dot(1024, 329)
      block('Position embeddings', 1024, 177, 1, '', 264, 70)
      link(1024, 217, 1024, 292)
      link(1062, 329, 1136, 329)
      block('Transformer', 1252, 329, 2, 'Encoder × N', 213, 96, 3)
      link(1252, 389, 1252, 533)
      block('Class state', 1252, 592, 2, 'First token', 216)
      link(1136, 592, 963, 592)
      block('MLP head', 846, 592, 3)
      link(725, 592, 547, 592)
      mark('probability', 459, 592, 145)
      cap('Prediction', 459, 693, 21, true)
    } else if (id === 'moe') {
      block('Tokens', 151, 393, 0, 'Input', 185)
      link(251, 393, 350, 393)
      block('Router', 468, 393, 2, 'Top 2', 215)
      for (let i = 0; i < 4; i++) {
        const y = 182 + 143 * i,
          mutedExpert = i === 0 || i === 2
        const color = mutedExpert ? '#aab4ca' : accent
        link(589, 393, 714, y, color, mutedExpert)
        block('Expert ' + (i + 1), 837, y, mutedExpert ? 4 : 1, mutedExpert ? 'Inactive' : 'Selected')
        if (!mutedExpert) link(960, y, 1110, 393, accent)
      }
      dot(1144, 393, 'Σ')
      link(1181, 393, 1231, 393)
      block('Output', 1327, 393, 3, 'Weighted sum', 172)
    } else if (id === 'diffusion') {
      const marks = ['image', 'lightnoise', 'latentnoise', 'noise']
      for (let i = 0; i < 4; i++) {
        const x = 180 + i * 360
        mark(marks[i], x, 400, 210)
        cap(['Clean input', 'Low noise', 'High noise', 'Noise'][i], x, 546, 25, true)
        if (i < 3) {
          link(x + 118, 359, x + 241, 359)
          link(x + 241, 441, x + 118, 441, accent)
        }
      }
      cap('Forward process · add noise', 720, 200, 28, true, muted)
      cap('Reverse process · learned denoising', 720, 669, 28, true, accent)
    } else if (id === 'model-metrics') {
      things.length = 0
      const plots = [
        [
          'line',
          'Training curves',
          'Loss',
          ['Epoch', 'Training', 'Validation'],
          [
            [1, 0.94, 1.02],
            [2, 0.65, 0.74],
            [3, 0.43, 0.58],
            [4, 0.32, 0.49],
            [5, 0.24, 0.46],
            [6, 0.21, 0.48],
            [7, 0.18, 0.52],
            [8, 0.15, 0.57],
          ],
        ],
        [
          'bar',
          'Model comparison',
          'Score',
          ['Model', 'Precision', 'Recall'],
          [
            ['Baseline', 0.68, 0.59],
            ['CNN', 0.78, 0.74],
            ['Transformer', 0.86, 0.79],
          ],
        ],
        [
          'matrix',
          'Confusion matrix',
          'Actual rows · predicted columns',
          ['Class', 'A', 'B', 'C'],
          [
            ['A', 83, 4, 3],
            ['B', 6, 79, 7],
            ['C', 1, 6, 91],
          ],
        ],
        [
          'scatter',
          'Predicted and observed',
          'Prediction',
          ['Observed', 'Model A', 'Model B'],
          [
            [0.1, 0.14, 0.23],
            [0.2, 0.22, 0.13],
            [0.3, 0.28, 0.4],
            [0.4, 0.51, 0.49],
            [0.6, 0.55, 0.71],
            [0.7, 0.68, 0.57],
            [0.8, 0.88, 0.73],
            [0.95, 0.92, 0.89],
          ],
        ],
      ]
      plots.forEach(([type, title, y, headers, rows], i) =>
        add(
          item('chart', 50 + (i % 2) * 690, 15 + 385 * Math.floor(i / 2), 603, 377, {
            chart: { type, title, y, headers, rows, palette: 'ocean' },
          }),
        ),
      )
    }
    return { name, w, h, things }
  }

  const workflows = [
    [
      'transformer',
      'Transformer encoder',
      [
        ['tokens', 'Tokens', 'Input sequence'],
        ['embedding', 'Embeddings', 'Token + position'],
        ['heads', 'Self-attention', 'Multiple heads'],
        ['norm', 'Add & norm', 'Residual path'],
        ['mlp', 'Feed-forward', 'Per token'],
        ['norm', 'Add & norm', 'Encoder output'],
      ],
    ],
    [
      'cnn',
      'Image classification',
      [
        ['image', 'Input image', 'RGB pixels'],
        ['conv', 'Convolution', 'Local features'],
        ['relu', 'ReLU', 'Activation'],
        ['maxpool', 'Max pooling', 'Downsample'],
        ['dense', 'Dense layer', 'Class logits'],
        ['probability', 'Softmax', 'Probabilities'],
      ],
    ],
    [
      'gnn',
      'Graph classification',
      [
        ['graphdata', 'Input graph', 'Nodes and edges'],
        ['embedding', 'Node features', 'Embeddings'],
        ['gnn', 'Message passing', 'Update nodes'],
        ['mean', 'Global pooling', 'Graph vector'],
        ['mlp', 'Prediction head', 'Class logits'],
      ],
    ],
    [
      'autoencoder',
      'Autoencoder',
      [
        ['image', 'Input', 'Original image'],
        ['encoder', 'Encoder', 'Compress'],
        ['vector', 'Latent space', 'Bottleneck'],
        ['decoder', 'Decoder', 'Reconstruct'],
        ['image', 'Output', 'Reconstruction'],
      ],
    ],
    [
      'rag',
      'Retrieval-augmented generation',
      [
        ['prompt', 'Question', 'Input text'],
        ['embedding', 'Embed query', 'Query vector'],
        ['retrieval', 'Retrieve', 'Relevant passages'],
        ['context', 'Build prompt', 'Query + context'],
        ['transformer', 'Generate', 'Language model'],
        ['prompt', 'Answer', 'Response'],
      ],
    ],
    [
      'ml-training',
      'Model development',
      [
        ['database', 'Dataset', 'Labeled examples'],
        ['split', 'Partition', 'Train, validate, test'],
        ['training', 'Fit model', 'Training set'],
        ['finetune', 'Tune', 'Validation set'],
        ['checkpoint', 'Freeze model', 'Chosen parameters'],
        ['roc', 'Evaluate', 'Held-out test'],
      ],
    ],
    [
      'protein-ml',
      'Protein representation learning',
      [
        ['sequence', 'Amino acids', 'Protein sequence'],
        ['tokens', 'Tokenize', 'Residue tokens'],
        ['transformer', 'Protein encoder', 'Self-attention'],
        ['embedding', 'Embeddings', 'Per residue'],
        ['mean', 'Pool', 'Protein vector'],
        ['regression', 'Predict', 'Property estimate'],
      ],
    ],
  ]
  function workflow([, name, steps]) {
    const things = [],
      w = 1440,
      h = 560,
      step = (w - 96) / steps.length
    const heading = txt(name, w / 2, 80, 40, true, '#203855')
    things.push(heading)
    steps.forEach(([key, title, caption], i) => {
      const x = 48 + step * (i + 0.5),
        c = i === 0 ? '#157f7c' : i === steps.length - 1 ? '#a95338' : '#4b5caa'
      const g = uuid(),
        node = pic('ml_' + key, x, 259, 155, 138.39)
      const panel = styleBlock(
        box('rect', x, 306, step - 43, 312, {
          mlTone: i === 0 ? 1 : i === steps.length - 1 ? 3 : 0,
          mlPanel: true,
        }),
      )
      const label = txt(title, x, 378, Math.min(23, (step - 54) / (0.6 * title.length)), true, c)
      const detail = txt(
        caption,
        x,
        414,
        Math.min(18, (step - 55) / (0.56 * caption.length)),
        false,
        '#546582',
      )
      for (const o of [panel, node, label, detail]) things.push({ ...o, group: g })
      if (i) things.push(edge(x - step / 2 - 16, 260, x - step / 2 + 16, 260, '#637493', 'arrow', 2.7))
    })
    return { name, w, h, things }
  }

  const templates = [
    'car-t',
    'gene-expression',
    'immune-cells',
    'imaging',
    'cell-comparison',
    'organs',
    'study-cycle',
    'organism-to-cell',
    'antibody-expression',
  ].map((id, i) => ({
    id,
    name:
      i === 0
        ? 'CAR-T cell recognition'
        : i === 7
          ? 'From organism to cell'
          : i === 8
            ? 'Antibody expression'
            : presets[i - 1].name,
  }))
  templates.push(...workflows.map(([id, name]) => ({ id, name, ml: true })))
  templates.push(...detailed.map(([id, name]) => ({ id, name, ml: true })))
  function fromTemplate(key, name, settings) {
    const i = templates.findIndex((t) => t.id === key)
    requireValue(i >= 0, 'Unknown template. Use list_templates to see available IDs.')
    const custom = detailed.find(([id]) => id === key)
    const d = custom
      ? architecture(custom)
      : templates[i].ml
        ? workflow(workflows.find(([id]) => id === key))
        : i === 0
          ? template(0)
          : i === 7
            ? template(2)
            : i === 8
              ? template(1)
              : compose({ ...presets[i - 1], name: name || presets[i - 1].name })
    if (settings && templates[i].ml)
      styleBlocks(
        d.things.filter((o) => blockTone(o) >= 0),
        d.things,
        settings,
      )
    if (name) d.name = text(name)
    return d
  }
  return {
    neuralDiagram,
    chartData,
    duplexData,
    guideData,
    plotDomain,
    moduleParts,
    styleBlock,
    styleBlocks,
    styleOptions,
    blockTone,
    categoryForSource: (category) => lookup.get(category),
    compose,
    search,
    validate,
    refreshFields: (d,strict,before) => DataFields.refresh(d,index,strict,before),
    mergeRecords: (d,items,options,preview) => DataFields.generate(d,items,options,index,preview),
    templates,
    fromTemplate,
    presets,
    item,
    pic,
    txt,
    line,
    template,
  }
}
