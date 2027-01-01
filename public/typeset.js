// Advanced type is laid out with the same local font advances in the canvas,
// portable renderer and the assistant. Keep the original text at all times.
const TypeLayout = (() => {
  const fonts = { inter: 'Inter', sans: 'DejaVu Sans', serif: 'DejaVu Serif', mono: 'DejaVu Sans Mono' }
  const baseFont = (o) =>
    ['Georgia', 'Times New Roman'].includes(o.family)
      ? 'serif'
      : o.family === 'Courier New'
        ? 'mono'
        : 'sans'
  const modes = ['frame', 'bend', 'arc', 'wave', 'path']
  const choices = {
    mode: modes,
    font: Object.keys(fonts),
    vertical: ['top', 'middle', 'bottom'],
    list: ['none', 'bullet', 'dash', 'number', 'letter', 'roman'],
    case: ['normal', 'uppercase', 'lowercase', 'smallCaps'],
    fit: ['natural', 'shrink', 'stretch', 'spread'],
  }
  const sizes = {
    padding: [0, 2000],
    columns: [1, 12],
    gutter: [0, 2000],
    indent: [-500, 1000],
    paraGap: [0, 2000],
    first: [0, 9999],
    drop: [0, 6],
    radius: [0, 4000],
    borderWidth: [0, 500],
    outlineWidth: [0, 120],
    start: [0, 1],
    end: [0, 1],
    offset: [-5000, 5000],
    sweep: [-360, 360],
    rotation: [-3600, 3600],
    bend: [-3, 3],
    cycles: [0.25, 24],
    tilt: [-360, 360],
    baseline: [-4, 4],
  }
  const colors = ['background', 'border', 'outline', 'highlight']
  const toggles = ['justify', 'clip', 'kern', 'strike', 'reverse', 'upright']
  const markRanges = { scale: [0.1, 10], tracking: [-0.2, 1.5], baseline: [-4, 4] }
  const markKeys = ['color', 'font', 'highlight', 'strike', 'case', ...Object.keys(markRanges)]
  const defaults = {
    font: 'sans',
    mode: 'frame',
    vertical: 'middle',
    padding: 0,
    columns: 1,
    gutter: 20,
    justify: false,
    indent: 0,
    paraGap: 0,
    list: 'none',
    first: 1,
    drop: 0,
    case: 'normal',
    baseline: 0,
    kern: true,
    strike: false,
    clip: false,
    radius: 8,
    borderWidth: 1,
    outlineWidth: 1,
    start: 0,
    end: 1,
    offset: 0,
    rotation: 0,
    tilt: 0,
    bend: -0.8,
    cycles: 1.5,
    sweep: 200,
    fit: 'shrink',
    reverse: false,
    upright: false,
  }
  const keys = [
    ...Object.keys(choices),
    ...Object.keys(sizes),
    ...colors,
    ...toggles,
    'points',
    'pathNodes',
    'marks',
    'warp',
  ]
  const baseKeys = 'text fs color leading tracking glyphWidth slant w h rot align bold italic underline x y'
  const check = (v, m = 'Check the text settings.') => {
    if (!v) throw Error(m)
  }
  const one = (v, l) => {
    check(l.includes(v), 'Choose one of ' + l.join(', ') + '.')
    return v
  }
  const num = (v, a, b) => {
    check(Number.isFinite(v) && v >= a && v <= b, 'Use a value between ' + a + ' and ' + b + '.')
    return v
  }
  const int = (v, a, b) => {
    check(Number.isInteger(v), 'Choose a whole number.')
    return num(v, a, b)
  }
  const ink = (v) => {
    check(typeof v === 'string' && /^#[a-f\d]{6}$/i.test(v), 'Use a six-digit hex color.')
    return v
  }
  const flag = (v) => {
    check(typeof v === 'boolean')
    return v
  }
  const fields = (v, allowed) => {
    check(v && typeof v === 'object' && !Array.isArray(v))
    for (const k of Object.keys(v))
      check(allowed.includes(k), 'Unknown text option “' + k.slice(0, 40) + '”.')
  }
  const f = (v) => Math.round(v * 10000) / 10000
  const toRad = (v) => (v * Math.PI) / 180
  const stamp = () => crypto.randomUUID()
  const coord = (p) => {
    check(Array.isArray(p) && p.length === 2)
    return p.map((v) => num(v, -12, 12))
  }
  function markValues(v, partial = false) {
    fields(v, partial ? markKeys : [...markKeys, 'paragraph', 'character', 'overrides'])
    const result = {}
    for (const [k, value] of Object.entries(v)) {
      if (partial && value === null) {
        result[k] = null
        continue
      }
      if (k === 'paragraph' || k === 'character') result[k] = TypeStyles.binding(value, k)
      else if (k === 'overrides') result[k] = int(value, 0, 7)
      else if (Object.hasOwn(choices, k)) result[k] = one(value, choices[k])
      else if (k === 'strike') result[k] = flag(value)
      else if (k === 'color' || k === 'highlight') result[k] = ink(value)
      else result[k] = num(value, ...markRanges[k])
    }
    return result
  }
  function validate(v, length) {
    fields(v, keys)
    const t = { ...defaults }
    for (const [k, x] of Object.entries(v)) {
      if (x == null) continue
      if (Object.hasOwn(choices, k)) t[k] = one(x, choices[k])
      else if (Object.hasOwn(sizes, k))
        t[k] = (['columns', 'drop', 'first'].includes(k) ? int : num)(x, ...sizes[k])
      else if (toggles.includes(k)) t[k] = flag(x)
      else if (colors.includes(k)) t[k] = ink(x)
      else if (k === 'warp') t.warp = LetterWarp.validate(x)
      else if (k === 'pathNodes') t.pathNodes = TextBaseline.validate(x)
      else if (k === 'points') {
        check(Array.isArray(x) && x.length >= 2 && x.length <= 2048, 'Supply two to 2,048 path positions.')
        t.points = x.map(coord)
      } else if (k === 'marks') {
        check(Array.isArray(x) && x.length <= 4000, 'Use fewer character styles.')
        let last = 0
        if (x.length)
          t.marks = x.map((m) => {
            fields(m, ['start', 'end', 'style'])
            const start = int(m.start, last, length - 1)
            const end = (last = int(m.end, start + 1, length))
            return { start, end, style: markValues(m.style) }
          })
      }
    }
    if (t.pathNodes) t.points = TextBaseline.sample(t.pathNodes)
    if (t.mode === 'path') check(t.points, 'Select a curve to use for the baseline.')
    check(t.end > t.start, 'End the baseline after it starts.')
    if (t.mode === 'arc') check(Math.abs(t.sweep) >= 1, 'Set an arc of at least one degree.')
    return t
  }
  function flowData(v, length) {
    check(v && typeof v.id === 'string' && /^[\w-]{1,80}$/.test(v.id), 'Check the text frame link.')
    const from = int(v.from ?? 0, 0, length)
    return {
      id: v.id,
      order: int(v.order, 0, 1000),
      from,
      to: int(v.to ?? length, from, length),
      last: v.last === true,
    }
  }
  const base = (o) => (o.bold ? 1 : 0) | (o.italic ? 2 : 0) | (o.underline ? 4 : 0)
  function info(o) {
    const l = o.text.length,
      flags = Array(l).fill(base(o)),
      styles = Array(l).fill(null)
    for (const [a, b, f] of o.runs || []) flags.fill(f, a, b)
    for (const { start, end, style } of o.typeset?.marks || []) styles.fill(style, start, end)
    return { flags, styles }
  }
  function assign(o, { flags, styles }) {
    check(flags.length === o.text.length && styles.length === o.text.length)
    const l = [],
      m = []
    let previous
    for (let i = 0; i < flags.length; i++) {
      if (l.at(-1)?.[2] === flags[i]) l.at(-1)[1] = i + 1
      else l.push([i, i + 1, flags[i]])
      const s = styles[i]
      if (!s || !Object.keys(s).length) {
        previous = null
        continue
      }
      const json = JSON.stringify(s)
      if (json === previous) m.at(-1).end = i + 1
      else m.push({ start: i, end: i + 1, style: s })
      previous = json
    }
    for (const [k, n] of [
      ['bold', 1],
      ['italic', 2],
      ['underline', 4],
    ])
      o[k] = flags.every((v) => !!(v & n))
    if (l.length > 1 || l[0]?.[2] & 24) o.runs = l
    else delete o.runs
    if (m.length) {
      o.typeset ??= validate({}, o.text.length)
      o.typeset.marks = m
    } else if (o.typeset) delete o.typeset.marks
    delete o.wraps
  }
  const safeRange = (text, i) =>
    i === 0 || i === text.length || !(text.charCodeAt(i) >= 0xdc00 && text.charCodeAt(i) <= 0xdfff)
  function range(o, a) {
    const start = int(a.start ?? 0, 0, o.text.length - 1)
    const end = int(a.end ?? o.text.length, start + 1, o.text.length)
    check(
      safeRange(o.text, start) && safeRange(o.text, end),
      'Keep a whole Unicode character in the range.',
    )
    const style = markValues(a.style || {}, true)
    const u = info(o)
    for (let i = start; i < end; i++) {
      const s = a.clear ? {} : { ...u.styles[i] }
      for (const [k, x] of Object.entries(style))
        if (x == null) delete s[k]
        else s[k] = x
      u.styles[i] = s
      let g = a.clear ? 0 : u.flags[i]
      for (const [k, v] of [
        ['bold', 1],
        ['italic', 2],
        ['underline', 4],
      ])
        if (k in a) {
          g = flag(a[k]) ? g | v : g & ~v
          if (s.character || s.paragraph) s.overrides = (s.overrides || 0) | v
        }
      if (a.script != null) {
        one(a.script, ['normal', 'super', 'sub'])
        g = (g & 7) | (a.script === 'super' ? 8 : a.script === 'sub' ? 16 : 0)
      }
      u.flags[i] = g
    }
    assign(o, u)
  }
  function splice(o, start, end, value, book) {
    const { flags, styles } = info(o),
      s = start === end ? Math.max(0, start - 1) : start
    const text = o.text.slice(0, start) + value + o.text.slice(end)
    check(text.length <= 4000, 'Limit each text story to 4,000 characters.')
    flags.splice(start, end - start, ...Array(value.length).fill(flags[s] ?? base(o)))
    styles.splice(start, end - start, ...Array(value.length).fill(styles[s] || null))
    o.text = text
    if (book?.length && start === end) TypeStyles.afterInput(o, styles, start, value, book)
    assign(o, { flags, styles })
    if (o.flow) {
      o.flow.from = 0
      o.flow.to = text.length
    }
  }
  function changeText(o, text, book) {
    check(typeof text === 'string' && text.length <= 4000, 'Use up to 4,000 characters.')
    if (o.text === text) return
    let a = 0,
      b = o.text.length,
      c = text.length
    while (a < Math.min(b, c) && o.text[a] === text[a]) a++
    while (b > a && c > a && o.text[b - 1] === text[c - 1]) {
      b--
      c--
    }
    splice(o, a, b, text.slice(a, c), book)
  }
  function replace(o, a) {
    const key = a.find,
      content = a.replace ?? ''
    check(
      typeof key === 'string' && key && typeof content === 'string' && content.length <= 4000,
      'Enter search and replacement text.',
    )
    const re = new RegExp(key.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&'), a.caseSensitive ? 'gu' : 'giu')
    const hits = [...o.text.matchAll(re)]
    const text = o.text.replace(re, () => content)
    check(text.trim() && text.length <= 4000, 'Keep 1–4,000 characters in the text frame.')
    if (!hits.length) return
    const { flags, styles } = info(o)
    const g = [],
      m = []
    let i = 0
    for (const t of hits) {
      g.push(...flags.slice(i, t.index), ...Array(content.length).fill(flags[t.index]))
      m.push(...styles.slice(i, t.index), ...Array(content.length).fill(styles[t.index]))
      i = t.index + t[0].length
    }
    g.push(...flags.slice(i))
    m.push(...styles.slice(i))
    o.text = text
    assign(o, { flags: g, styles: m })
    if (o.flow) {
      o.flow.from = 0
      o.flow.to = text.length
    }
  }

  const face = (name, bold) => Letterforms(name + (bold ? 1 : 0))
  const lowerGuard = (t) => t.toUpperCase() !== t.toLowerCase() && t === t.toLowerCase()
  function tokens(o, t, from = 0, story = false) {
    const { flags, styles } = info(o)
    const out = []
    let prev = null
    for (let i = from; i < o.text.length;) {
      const raw = String.fromCodePoint(o.text.codePointAt(i)),
        next = i + raw.length
      if (raw === '\n' && t.mode === 'frame') {
        out.push({ linebreak: true, position: i, next })
        prev = null
        i = next
        continue
      }
      const m0 = styles[i]
      const { g, m, em } =
        m0?.paragraph || m0?.character
          ? TypeStyles.effective(o, m0, flags[i] || 0)
          : { g: flags[i] || 0, m: m0 || {}, em: o.fs }
      const size = m.scale || 1
      const mode = m.case || t.case
      const small = mode === 'smallCaps' && lowerGuard(raw)
      const normal =
        mode === 'uppercase' || small ? raw.toUpperCase() : mode === 'lowercase' ? raw.toLowerCase() : raw
      const script = g & 24 ? 0.7 : 1
      const fs = em * size * script * (small ? 0.74 : 1)
      const baseline =
        fs * ((m.baseline ?? 0) + t.baseline) + em * size * (g & 8 ? 0.4 : g & 16 ? -0.23 : 0)
      const tab = raw === '\t'
      const l = Array.from(tab || raw === '\n' ? ' ' : normal)
      for (const [j, c] of l.entries()) {
        let font = m.font || t.font
        let faceData = face(font, g & 1)
        if (!faceData.body[c]) {
          font = CharacterCatalog.faceOf(c, font, !!(g & 1)) || 'sans'
          faceData = face(font, g & 1)
        }
        const glyph = faceData.body[c]
        const scale = fs / faceData.units
        const widthFactor = (o.glyphWidth || 100) / 100
        const space = c === ' '
        const kern =
          t.kern && prev?.font === font && prev.bold === !!(g & 1) && prev.fs === fs
            ? (faceData.kern[prev.c + c] || 0) * scale * widthFactor
            : 0
        const width = (glyph?.[0] ?? faceData.units * 0.64) * scale * widthFactor * (tab ? 4 : 1)
        const extra = (m.tracking ?? o.tracking ?? 0) * fs * widthFactor
        const u = {
          c,
          position: i,
          ...(tab && t.mode === 'frame' ? { tab: true } : {}),
          next: j === l.length - 1 ? next : i,
          space,
          fs,
          baseline,
          font,
          bold: !!(g & 1),
          italic: !!(g & 2),
          underline: !!(g & 4),
          strike: m.strike ?? t.strike,
          highlight: m.highlight || t.highlight,
          color: m.color || o.color,
          kern,
          width,
          extra,
          scale,
          d: glyph?.[1] || '',
          missing: !glyph && !space,
        }
        // The visible glyph can differ from its source character. Exchange
        // text using the original spelling, size and typographic features.
        if (story)
          u.source = {
            raw,
            first: j === 0,
            mode,
            size: em * size,
            manualShift: !!((m.baseline ?? 0) + t.baseline),
            script: g & 8 ? 'sups' : g & 16 ? 'subs' : '',
          }
        out.push(u)
        prev = u
      }
      i = next
    }
    return TextPins.insert(o, t, from, out)
  }
  const lineWidth = (items) =>
    items.reduce((x, k, i) => x + k.width + (i ? k.kern : 0) + k.extra, 0) - (items.at(-1)?.extra || 0)
  function roman(n) {
    let out = ''
    if (n > 3999) return '' + n
    for (const [i, t] of [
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
      while (n >= i) {
        n -= i
        out += t
      }
    }
    return out
  }
  function bullet(t, i) {
    if (t.list === 'none') return ''
    if (t.list === 'bullet') return '• '
    if (t.list === 'dash') return '– '
    const n = i + t.first
    if (t.list === 'letter') return String.fromCharCode(97 + (Math.max(0, n - 1) % 26)) + '. '
    if (t.list === 'roman') return roman(n).toLowerCase() + '. '
    return n + '. '
  }
  function tabStop(list, i, offset, stops) {
    const g = list[i]
    if (!stops?.length) return
    let field = 0,
      decimal
    for (let j = i + 1; j < list.length && !list[j].linebreak && !list[j].tab; j++) {
      const v = list[j]
      if (v.c === '.' || v.c === ',') {
        decimal ??= {}
        decimal[v.c] ??= field
      }
      field += v.width + (j > i + 1 ? v.kern : 0) + v.extra
    }
    const before = offset + g.fs * 0.1
    let position = null,
      leader
    for (const t of stops) {
      const x =
        t.at -
        (t.align === 'right'
          ? field
          : t.align === 'center'
            ? field / 2
            : t.align === 'decimal'
              ? (decimal?.[t.separator] ?? field)
              : 0)
      if (x >= before) {
        position = x
        leader = t.leader
        break
      }
    }
    g.kern = 0
    g.extra = 0
    g.width = position == null ? g.fs * 1.25 : position - offset
    g.leader = leader && leader !== 'none' ? leader : undefined
  }
  function composer(o, t, from = 0) {
    const list = tokens(o, t, from)
    const spans = t.marks?.some((m) => m.style.paragraph) ? info(o).styles : null
    let p = t,
      seq = 0,
      prevList = null
    if (from && spans) {
      let j = 0
      while (j < from) {
        const end = o.text.indexOf('\n', j)
        if (end === -1 || end >= from) break
        const ref = spans[j]?.paragraph
        const id = ref?.id || ref?.values?.list || t.list
        seq = id === prevList ? seq + 1 : 0
        prevList = id
        j = end + 1
      }
    }

    let rowIndex = 0
    let i = 0,
      para = o.text.slice(0, from).split('\n').length - 1
    let first = from === 0 || o.text[from - 1] === '\n'
    let cap = null,
      lastPara = -1,
      prefix = []
    // A wrapped line can span several openings, or need a second pass after
    // measuring a tall style. Checkpoints preserve list and paragraph state.
    function save() {
      return { i, p, seq, prevList, para, first, cap, lastPara, prefix, rowIndex }
    }
    function restore(s) {
      ;({ i, p, seq, prevList, para, first, cap, lastPara, prefix, rowIndex } = s)
    }
    function next(width) {
      if (i >= list.length) return null
      if (lastPara !== para) {
        const ref = spans?.[list[i].position]?.paragraph
        p = ref ? TypeStyles.paragraph(o, t, ref) : t
        if (spans) {
          const id = p.ref || p.list
          seq = id === prevList ? seq + 1 : 0
          prevList = id
        }
        const marker = bullet(p, spans ? seq : para)
        const base = ref ? { ...o, ...ref.values, fs: p.fs } : o
        prefix = marker ? tokens({ ...base, text: marker, runs: null, typeset: null }, p) : []
        lastPara = para
      }
      const bulletW = prefix.length ? lineWidth(prefix) : 0
      const fs = p.fs || o.fs,
        leading = p.leading || o.leading || 1.25
      if (
        first &&
        p.drop > 1 &&
        !list[i].inlineId &&
        !list[i].linebreak &&
        !list[i].space &&
        !prefix.length
      ) {
        const glyph = list[i++]
        const scale = 1 + ((p.drop - 1) * leading) / 0.75
        cap = {
          first: rowIndex,
          end: rowIndex + p.drop,
          token: { ...glyph, width: glyph.width * scale, fs: glyph.fs * scale, scale: glyph.scale * scale },
        }
      }
      if (cap && rowIndex >= cap.end) cap = null
      const dx = (p.left || 0) + (first ? p.indent : 0) + (cap ? cap.token.width + 0.09 * fs : 0) + bulletW
      const available = Math.max(1, width - dx - (p.right || 0))
      const start = i
      let lastSpace = -1,
        total = 0
      while (i < list.length && !list[i].linebreak) {
        const g = list[i]
        if (g.tab && p.tabs) tabStop(list, i, dx + total, p.tabs)
        const advance = g.width + (i > start ? g.kern : 0)
        if (
          i > start &&
          total + advance > available + 0.0001 &&
          !g.space &&
          list[i - 1].position !== g.position
        ) {
          if (lastSpace > start) i = lastSpace
          break
        }
        total += advance + g.extra
        i++
        if (g.space || ['-', '\u2013', '/'].includes(g.c)) lastSpace = i
      }
      const chunk = list.slice(start, i)
      while (chunk.at(-1)?.space) chunk.pop()
      const newpara = !!list[i]?.linebreak
      if (newpara) i++
      const end = list[i]?.position ?? o.text.length
      const maxFs = chunk.reduce((n, v) => Math.max(n, v.fs), fs)
      const top = chunk.reduce((n, v) => Math.max(n, v.above ?? v.fs * 0.8 + v.baseline), fs * 0.8)
      const bottom = chunk.reduce((n, v) => Math.max(n, v.below ?? v.fs * 0.22 - v.baseline), fs * 0.22)
      const pitch = Math.max(top + bottom, maxFs * leading)
      const glyphs = first && prefix.length ? prefix : []
      const row = {
        chunk,
        split: !newpara && i < list.length && lastSpace <= start,
        newpara,
        last: newpara || i === list.length,
        end,
        dx,
        available,
        width: lineWidth(chunk),
        pitch,
        top,
        bottom,
        align: p.align || o.align,
        justify: p.justify && !chunk.some((g) => g.tab),
        after: p.paraGap,
        before: p.before || 0,
        keep: p.keep,
        together: p.together,
        widows: p.widows || 1,
        orphans: p.orphans || 1,
        drop: (p.drop - 1) * fs * leading,
        left: p.left || 0,
        prefix: glyphs,
        bulletW,
        initial: cap?.first === rowIndex ? cap.token : null,
      }
      rowIndex++
      if (newpara) {
        para++
        first = true
        cap = null
      } else first = false
      return row
    }
    return {
      next,
      save,
      restore,
      get done() {
        return i >= list.length
      },
      get position() {
        return list[i]?.position ?? o.text.length
      },
    }
  }
  function deliver(draw, row, dx, baseY) {
    const left = row.align === 'start' || row.justify,
      remaining = row.available - row.width
    let x = dx + row.dx + (left ? 0 : row.align === 'end' ? remaining : remaining / 2)
    const spaces = row.justify && !row.last ? row.chunk.filter((v) => v.space).length : 0
    if (row.initial) draw.push({ ...row.initial, x: dx + row.left, y: baseY + row.drop })
    const emit = (g, j) => {
      if (j) x += g.kern
      draw.push({ ...g, x, y: baseY - g.baseline })
      x += g.width + g.extra + (spaces && g.space ? Math.max(0, remaining) / spaces : 0)
    }
    if (row.prefix.length) {
      x -= row.bulletW
      row.prefix.forEach((g, j) => emit({ ...g, marker: true }, j))
    }
    row.chunk.forEach(emit)
  }
  function frame(o, t, from = 0) {
    const width = Math.max(1, (o.w - t.padding * 2 - t.gutter * (t.columns - 1)) / t.columns)
    const stream = composer(o, t, from)
    if (TextWrap.active(o)) return TextWrap.layout(o, t, from, stream, width, deliver)
    const rows = []
    while (!stream.done) rows.push(stream.next(width))
    const height = Math.max(0, o.h - t.padding * 2)
    const columns = Array.from({ length: t.columns }, () => ({ rows: [], height: 0 }))
    let end = from,
      visible = 0,
      overflow = false
    const draw = []
    let overflowX = false
    // Find the last permissible break in each column. If a paragraph alone
    // is larger than a column, keep making progress through the story.
    const gapFor = (prior, next) => (prior?.newpara ? prior.after + (next.before || 0) : 0)
    function allowed(j, start) {
      const prev = rows[j - 1]
      if (!prev || j === rows.length) return true
      if (prev.newpara) return !prev.keep
      if (prev.together) return false
      let low = j - 1,
        high = j
      while (low > start && !rows[low - 1].newpara && j - low < prev.orphans) low--
      while (high < rows.length && !rows[high - 1].newpara && high - j < prev.widows) high++
      return j - low >= prev.orphans && high - j >= prev.widows
    }
    let next = 0
    for (let index = 0; index < columns.length && next < rows.length; index++) {
      const col = columns[index],
        last = index === columns.length - 1
      const start = next
      let valid = 0
      while (next < rows.length) {
        const row = rows[next]
        const gap = gapFor(col.rows.at(-1), row)
        const fits = col.height + row.pitch + gap <= height + 0.0001
        if (!fits && ((!last && col.rows.length) || t.clip || o.flow)) break
        row.gap = gap
        row.fits = fits
        col.height += row.pitch + gap
        col.rows.push(row)
        next++
        if (allowed(next, start)) valid = next
      }
      if (next < rows.length && valid > start && valid < next && (!last || (o.flow && !o.flow.last))) {
        while (next > valid) {
          const removed = col.rows.pop()
          col.height -= removed.pitch + removed.gap
          next--
        }
      }
      for (const row of col.rows) {
        if (!row.fits) overflow = true
        if (!overflow) {
          end = row.end
          visible++
        }
        if (row.width > row.available + 0.0001) overflowX = true
      }
    }
    if (next < rows.length) overflow = true
    for (const [i, col] of columns.entries()) {
      const dx = t.padding + i * (width + t.gutter)
      const extra = height - col.height
      let y = t.padding + (t.vertical === 'bottom' ? extra : t.vertical === 'middle' ? extra / 2 : 0)
      for (const row of col.rows) {
        y += row.gap
        deliver(draw, row, dx, y + (row.pitch - row.top - row.bottom) / 2 + row.top)
        y += row.pitch
      }
    }
    return {
      glyphs: draw,
      end,
      visible,
      overflow: overflow || overflowX,
      overflowX,
      rows: rows.length,
      columns,
      required: Math.max(...columns.map((c) => c.height)) + t.padding * 2,
    }
  }
  function baseline(o, t) {
    const points = t.mode === 'path' ? t.points : TextBaseline.sample(TextBaseline.generated(o, t))
    const data = points.map(([x, y]) => [x * o.w, y * o.h])
    if (t.reverse) data.reverse()
    const lengths = [0]
    for (let i = 1; i < data.length; i++)
      lengths.push(lengths[i - 1] + Math.hypot(data[i][0] - data[i - 1][0], data[i][1] - data[i - 1][1]))
    const length = lengths.at(-1)
    const at = (v) => {
      let a = 0,
        b = data.length - 1
      while (b - a > 1) {
        const i = Math.floor((b + a) / 2)
        if (lengths[i] <= v) a = i
        else b = i
      }
      const [x, y] = data[a],
        [u, w] = data[b]
      const k = (v - lengths[a]) / Math.max(0.000001, lengths[b] - lengths[a])
      return { x: x + (u - x) * k, y: y + (w - y) * k, angle: Math.atan2(w - y, u - x) }
    }
    return { data, length, at }
  }
  function along(o, t) {
    const path = baseline(o, t)
    const l = tokens(o, t)
    const total = lineWidth(l)
    const space = path.length * (t.end - t.start)
    const scale =
      total > 0 && space > 0
        ? t.fit === 'stretch'
          ? space / total
          : t.fit === 'shrink'
            ? Math.min(1, space / total)
            : 1
        : 1
    const gaps = t.fit === 'spread' && l.length > 1 ? Math.max(0, space - total) / (l.length - 1) : 0
    const extra = t.fit === 'spread' ? 0 : space - total * scale
    let x = path.length * t.start + (o.align === 'start' ? 0 : o.align === 'end' ? extra : extra / 2)
    const draw = []
    let overflow =
      path.length <= 0 ||
      (t.fit === 'natural' && total > space + 0.0001) ||
      (t.fit === 'spread' && total > space + 0.0001)
    let end = 0
    for (const [j, g] of l.entries()) {
      if (j) x += g.kern * scale
      const u = g.width * scale,
        center = x + u / 2
      const p = path.at(center)
      const ang = t.upright ? 0 : p.angle
      const delta = t.offset - g.baseline * scale
      const a = ang + toRad(t.tilt)
      if (center < path.length * t.start || center > path.length * t.end) overflow = true
      if (!t.clip || (center >= path.length * t.start && center <= path.length * t.end)) {
        draw.push({
          ...g,
          x: p.x - (u / 2) * Math.cos(a) - delta * Math.sin(p.angle),
          y: p.y - (u / 2) * Math.sin(a) + delta * Math.cos(p.angle),
          width: u,
          scale: g.scale * scale,
          extra: g.extra * scale,
          fs: g.fs * scale,
          angle: a,
        })
        end = g.next
      }
      x += (g.width + g.extra) * scale + gaps
    }
    return { end, scale, gaps, overflow, glyphs: draw, path, visible: 1, rows: 1 }
  }
  // Resolve a story before wrapping. Keep the original spaces and paragraph
  // boundaries that a paint-only glyph list necessarily omits.
  function storyText(o) {
    const t = validate(o.typeset || {}, o.text.length)
    const { styles } = info(o)
    const paragraphs = []
    let start = 0
    for (const text of o.text.split('\n')) {
      const end = start + text.length
      const p = TypeStyles.paragraph(o, t, styles[start]?.paragraph)
      paragraphs.push({
        start,
        end,
        align: p.align || o.align,
        justify: p.justify,
        leading: (p.fs || o.fs) * (p.leading || o.leading || 1.25),
        indent: p.indent,
        left: p.left || 0,
        right: p.right || 0,
        before: p.before || 0,
        after: p.paraGap,
        complex: !!(
          p.list !== 'none' ||
          p.drop > 1 ||
          p.tabs?.length ||
          p.keep ||
          p.together ||
          p.orphans > 1 ||
          p.widows > 1
        ),
      })
      start = end + 1
    }
    return { paragraphs, letters: tokens(o, t, 0, true), wrapped: TextWrap.active(o) }
  }
  function layout(o) {
    const t = validate(o.typeset || {}, o.text.length)
    const data = t.mode === 'frame' ? frame(o, t, o.flow?.from || 0) : along(o, t)
    if (o.flow && !o.flow.last && o.flow.to >= data.end) data.overflow = data.overflowX
    if (data.glyphs.some((g) => g.inlineId)) {
      data.attachments = data.glyphs.filter((g) => g.inlineId)
      data.glyphs = data.glyphs.filter((g) => !g.inlineId)
    }
    data.missing = [...new Set(data.glyphs.filter((g) => g.missing).map((g) => g.c))]
    return data
  }

  const escape = (v) =>
    String(v).replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c],
    )
  // A label on a circle can have a frame as large as the page. Select its
  // characters and their spaces without blocking artwork inside the circle.
  function hitRegions(o, data, warp) {
    const t = o.typeset
    if (!t || t.mode === 'frame' || t.background) return
    if (!data) {
      data = layout(o)
      warp = LetterWarp.prepare(o, data.glyphs)
    }
    if (!data.glyphs.length) return
    return data.glyphs.map((g) => {
      const c = Math.cos(g.angle || 0),
        s = Math.sin(g.angle || 0)
      function map(x, y) {
        const [u, v] = warp ? warp.position(g, [x, y]) : [g.x + x * c - y * s, g.y + x * s + y * c]
        return [u, o.flipY ? o.h - v : v]
      }
      const left = -0.06 * g.fs
      const top = -0.86 * g.fs,
        bottom = 0.23 * g.fs
      const right =
        Math.max(g.width, 0.08 * g.fs) + Math.min(0.5 * g.fs, Math.max(0, g.extra || 0)) + 0.06 * g.fs
      return [map(left, top), map(right, top), map(right, bottom), map(left, bottom)]
    })
  }
  function draw(o, id, pick) {
    const t = validate(o.typeset || {}, o.text.length),
      result = layout(o)
    const distortion = LetterWarp.prepare(o, result.glyphs, t.warp)
    if (pick) {
      const regions = hitRegions(o, result, distortion)
      if (regions)
        pick.d = regions.map((ps) => 'M' + ps.map((p) => p.map(f).join(' ')).join('L') + 'Z').join('')
    }
    const stretch = (o.glyphWidth || 100) / 100
    const dimension =
      (o.slant ? ' skewX(' + -o.slant + ')' : '') + (stretch !== 1 ? ' scale(' + stretch + ' 1)' : '')
    const defs = [],
      back = [],
      body = [],
      front = [],
      known = new Map()
    if (t.background || t.border)
      back.push(
        '<rect width="' +
          o.w +
          '" height="' +
          o.h +
          '" fill="' +
          (t.background || 'none') +
          '" stroke="' +
          (t.border || 'none') +
          '" stroke-width="' +
          t.borderWidth +
          '" rx="' +
          t.radius +
          '"/>',
      )
    for (const g of result.glyphs) {
      const origin = distortion?.point(g)
      const transform =
        'translate(' +
        f(origin?.[0] ?? g.x) +
        ' ' +
        f(origin?.[1] ?? g.y) +
        ')' +
        (g.angle ? ' rotate(' + f((g.angle * 180) / Math.PI) + ')' : '')
      const stripe = (a, b, color) =>
        distortion
          ? '<path d="' +
            distortion.decorate(g, 0, a * g.fs, Math.max(g.width + g.extra, 0.01), b * g.fs) +
            '" fill="' +
            color +
            '"/>'
          : '<rect transform="' +
            transform +
            '" y="' +
            f(a * g.fs) +
            '" width="' +
            f(Math.max(g.width + g.extra, 0.01)) +
            '" height="' +
            f(b * g.fs) +
            '" fill="' +
            color +
            '"/>'
      if (g.leader && g.width > g.fs * 0.4) {
        const dotted = g.leader === 'dots'
        const dash =
          g.leader === 'line'
            ? ''
            : ' stroke-dasharray="' +
              (dotted ? f(0.04 * g.fs) + ' ' + f(0.22 * g.fs) : f(0.32 * g.fs) + ' ' + f(0.17 * g.fs)) +
              '"'
        front.push(
          (distortion
            ? '<path fill="none" d="' +
              distortion.decorate(g, 0.16 * g.fs, -0.06 * g.fs, g.width - 0.32 * g.fs, 0)
            : '<path transform="' +
              transform +
              '" d="M' +
              f(0.16 * g.fs) +
              ' -' +
              f(0.06 * g.fs) +
              'H' +
              f(g.width - 0.16 * g.fs)) +
            '" stroke="' +
            g.color +
            '" stroke-width="' +
            f(g.fs * (dotted ? 0.085 : 0.05)) +
            '" stroke-linecap="round"' +
            dash +
            '/>',
        )
      }
      if (g.highlight) back.push(stripe(-0.83, 1.08, g.highlight))
      if (g.strike) front.push(stripe(-0.33, 0.06, g.color))
      if (g.underline) front.push(stripe(0.1, 0.055, g.color))
      if (g.missing) {
        body.push(
          '<text transform="' +
            transform +
            dimension +
            '" font-size="' +
            g.fs +
            '" fill="' +
            g.color +
            '" font-family="sans-serif">' +
            escape(g.c) +
            '</text>',
        )
        continue
      }
      if (!g.d) continue
      if (distortion) {
        const outline =
          t.outline && t.outlineWidth
            ? ' stroke="' +
              t.outline +
              '" stroke-width="' +
              f(t.outlineWidth) +
              '" stroke-linejoin="round" paint-order="stroke fill"'
            : ''
        body.push('<path d="' + distortion.ink(g) + '" fill="' + g.color + '"' + outline + '/>')
        continue
      }
      const k = g.font + g.bold + g.c
      if (!known.has(k)) {
        const key = id + '-g' + known.size
        known.set(k, key)
        defs.push('<path id="' + key + '" d="' + g.d + '"/>')
      }
      const attr =
        t.outline && t.outlineWidth
          ? ' stroke="' +
            t.outline +
            '" stroke-width="' +
            f(t.outlineWidth / Math.max(0.0000001, g.scale)) +
            '" stroke-linejoin="round" paint-order="stroke fill"'
          : ''
      body.push(
        '<use href="#' +
          known.get(k) +
          '" fill="' +
          g.color +
          '" transform="' +
          transform +
          dimension +
          (g.italic ? ' skewX(-11)' : '') +
          ' scale(' +
          g.scale +
          ' ' +
          -g.scale +
          ')"' +
          attr +
          '/>',
      )
    }
    const label = o.flow ? o.text.slice(o.flow.from, o.flow.to) : o.text
    return (
      '<g aria-label="' +
      escape(label) +
      '"><defs>' +
      defs.join('') +
      '</defs>' +
      back.join('') +
      body.join('') +
      front.join('') +
      '</g>'
    )
  }
  function offsetPoints(o, layer, a = {}, capture) {
    const shape = PathStudio.from(layer)
    const ps = PathStudio.paths(shape),
      p = ps[int(a.index ?? 0, 0, ps.length - 1)]
    check(p.length > 0.001, 'The selected curve is too short.')
    const box = p.bounds,
      pad = a.padding != null ? num(a.padding, 0, 2000) : 1.4 * o.fs
    const width = Math.max(1, box.width + 2 * pad),
      height = Math.max(1, box.height + 2 * pad)
    const x = box.center.x - width / 2,
      y = box.center.y - height / 2
    const points = []
    // Sample each segment independently to preserve very short corners.
    const count = Math.max(1, Math.min(1920, Math.ceil(p.length / 2)))
    check(p.curves.length < 2000, 'Simplify the baseline before attaching text.')
    const spare = Math.max(0, Math.min(2047 - p.curves.length, count))
    points.push([(p.firstSegment.point.x - x) / width, (p.firstSegment.point.y - y) / height])
    for (const c of p.curves) {
      const n = 1 + Math.floor((c.length / p.length) * spare)
      for (let j = 1; j <= n; j++) {
        const point = c.getPointAtTime(j / n)
        points.push([(point.x - x) / width, (point.y - y) / height])
      }
    }
    if (capture && p.curves.length < TextBaseline.limit) {
      const path = {
        start: [p.firstSegment.point.x, p.firstSegment.point.y],
        closed: p.closed,
        curves: p.curves.map((c) => [
          c.point1.x + c.handle1.x,
          c.point1.y + c.handle1.y,
          c.point2.x + c.handle2.x,
          c.point2.y + c.handle2.y,
          c.point2.x,
          c.point2.y,
        ]),
      }
      capture.pathNodes = TextBaseline.fromPath(path, [x, y, width, height])
    }
    if (!a.keepBox) Object.assign(o, { x, y, w: width, h: height, rot: 0 })
    return points
  }
  function toOutlines(o, a = {}) {
    const t = o.typeset || validate({}, o.text.length)
    const result = layout({ ...o, typeset: t })
    check(
      !result.missing.length,
      'Use a font with outlines for ' + result.missing.slice(0, 10).join(' ') + '.',
    )
    check(result.glyphs.length <= 1200, 'Convert at most 1,200 characters into curves at once.')
    const chunks = []
    const distortion = LetterWarp.prepare(o, result.glyphs, t.warp)
    for (const g of result.glyphs) {
      if (!g.d) continue
      const radians = g.angle || 0,
        s = Math.sin(radians),
        c = Math.cos(radians)
      const stretch = (o.glyphWidth || 100) / 100
      const shear = (g.italic ? stretch * Math.tan(toRad(11)) : 0) + Math.tan(toRad(o.slant || 0))
      const d = distortion
        ? distortion.ink(g)
        : g.d.replace(/(-?\d+)(?:\s+|(?=-))(-?\d+)/g, (_, x, y) => {
            const u = (Number(x) * stretch + Number(y) * shear) * g.scale,
              v = -Number(y) * g.scale
            return ' ' + f(g.x + c * u - s * v) + ' ' + f(g.y + s * u + c * v) + ' '
          })
      const last = chunks.at(-1)
      if (!a.separate && last && last.color === g.color && last.d.length + d.length < 90000) last.d += d
      else chunks.push({ d, color: g.color })
    }
    check(chunks.length >= 1 && chunks.length < 1500, 'Choose visible letters for the outlines.')
    const group = chunks.length > 1 ? stamp() : o.group
    return chunks.map((v, i) => {
      const glyph = {
        kind: 'path',
        id: stamp(),
        d: v.d,
        matrix: [1 / o.w, 0, 0, 1 / o.h, 0, 0],
        x: o.x,
        y: o.y,
        w: o.w,
        h: o.h,
        rot: o.rot || 0,
        ...(o.plane ? { plane: { ...o.plane, depth: 0 } } : {}),
        color: v.color,
        opacity: o.opacity ?? 1,
        layerName: (o.layerName || o.text).slice(0, 80) + ' · ' + (i + 1),
        group,
      }
      if (o.group)
        LayerTree.put(glyph, [...LayerTree.path(o), ...(chunks.length > 1 ? [{ id: group }] : [])])
      if (t.outline) {
        glyph.stroke = t.outline
        glyph.weight = t.outlineWidth
        glyph.join = 'round'
      }
      return PathStudio.data(PathStudio.from(glyph), glyph)
    })
  }
  function measure(o) {
    const d = layout(o)
    return {
      id: o.id,
      font: o.typeset?.font || 'sans',
      mode: o.typeset?.mode || 'frame',
      rows: d.rows,
      minSize: d.glyphs.reduce((small, g) => Math.min(small, g.fs), d.glyphs.length ? Infinity : o.fs),
      visible: d.visible,
      overflow: d.overflow,
      start: o.flow?.from || 0,
      end: d.end,
      ...(d.scale == null ? {} : { scale: d.scale }),
      ...(d.path ? { length: d.path.length } : {}),
      missing: d.missing,
    }
  }
  function settings(o, a = {}, book) {
    check(o.kind === 'text', 'Choose a text layer.')
    const main = a.format || {}
    fields(main, baseKeys.split(' '))
    const { text, fs, color, leading, tracking, w, h, rot, align, x, y } = main
    if (text != null) {
      check(typeof text === 'string' && text.trim() && text.length <= 4000, 'Use 1–4,000 characters.')
      changeText(o, text, book)
    }
    if (fs != null) o.fs = num(fs, 0.1, 5000)
    if (color != null) o.color = ink(color)
    if (leading != null) o.leading = num(leading, 1, 2.5)
    if (tracking != null) o.tracking = num(tracking, -0.1, 0.5)
    if (main.glyphWidth != null) o.glyphWidth = num(main.glyphWidth, 1, 10000)
    if (main.slant != null) o.slant = num(main.slant, -89, 89)
    if (align != null) o.align = one(align, ['start', 'middle', 'end'])
    if (x != null) o.x = num(x, -50000, 50000)
    if (y != null) o.y = num(y, -50000, 50000)
    if (w != null) o.w = num(w, 1, 50000)
    if (h != null) o.h = num(h, 1, 50000)
    if (rot != null) o.rot = num(rot, -50000, 50000)
    if (['bold', 'italic', 'underline'].some((k) => k in main)) range(o, main)
    const values =
      a.values?.warp != null
        ? { ...a.values, warp: LetterWarp.edit(o.typeset?.warp, a.values.warp) }
        : a.values
    const combined = { ...(o.typeset || { font: baseFont(o) }), ...values }
    if (values && Object.hasOwn(values, 'points') && !Object.hasOwn(values, 'pathNodes'))
      delete combined.pathNodes
    o.typeset = validate(combined, o.text.length)
    if (o.flow)
      check(o.typeset.mode === 'frame', 'Unlink this text frame before placing its words along a path.')
    delete o.wraps
    if (a.action === 'range') range(o, a)
    if (a.action === 'fit') fit(o, a.fit || 'size')
    return o
  }
  function fit(o, what) {
    if (what === 'height') {
      check(o.typeset?.mode === 'frame', 'Fit height applies to text frames.')
      const t = validate({ ...o.typeset, clip: true }, o.text.length)
      const trial = (h) => frame({ ...o, flow: null, h }, t)
      let low = 1,
        high = 50000
      check(!trial(high).overflow, 'Increase the frame width or reduce the type size first.')
      for (let i = 0; i < 24; i++) {
        const mid = (low + high) / 2
        if (trial(mid).overflow) low = mid
        else high = mid
      }
      o.h = Math.ceil(high * 100) / 100
      return
    }
    one(what, ['size'])
    const trial = (fs) =>
      layout({ ...o, flow: null, fs, typeset: { ...o.typeset, clip: true, fit: 'natural' } })
    let low = 0.1,
      high = Math.min(5000, Math.max(o.h, o.w))
    for (let i = 0; i < 19; i++) {
      const fs = (low + high) / 2
      const d = trial(fs)
      if (d.overflow) high = fs
      else low = fs
    }
    o.fs = Math.floor(low * 100) / 100
  }
  function changeBaseline(o, v) {
    check(!o.flow, 'Unlink this text frame before placing its words along a path.')
    const t = validate(o.typeset || { font: baseFont(o) }, o.text.length)
    let values,
      h = o.h
    if (v?.action === 'preset') {
      const mode = one(v.mode, ['arc', 'wave', 'bend'])
      fields(v, [
        'action',
        'mode',
        ...(mode === 'arc' ? ['sweep', 'rotation'] : mode === 'wave' ? ['bend', 'cycles'] : ['bend']),
      ])
      check(!o.textArea, 'Use a rectangular frame for curved lettering.')
      check(!o.text.includes('\n'), 'Use a single line of text for curved lettering.')
      const { action, ...rest } = v
      values = rest
      if (t.mode === 'frame' && o.h < 3 * o.fs + 2 * t.padding)
        h = Math.min(50000, Math.max(o.h, o.w * 0.53, 3 * o.fs + 2 * t.padding))
      check(
        o.w > 2 * (t.padding + 1.08 * o.fs) && h > 2 * (t.padding + 1.08 * o.fs),
        'Enlarge the frame or reduce the type size first.',
      )
    } else if (v?.action === 'reverse') {
      fields(v, ['action'])
      check(t.mode !== 'frame', 'Select a curved label to reverse.')
      values = { reverse: !t.reverse }
    } else values = { mode: 'path', pathNodes: TextBaseline.revise(o, t, v) }
    return { typeset: validate({ ...t, ...values }, o.text.length), h, y: o.y - (h - o.h) / 2 }
  }
  function apply(doc, objects, a, guide) {
    const action = one(a.action || 'set', [
      'set',
      'range',
      'insert',
      'fit',
      'attach',
      'baseline',
      'plain',
      'outlines',
    ])
    const text = objects.filter((o) => o !== guide)
    check(text.length && text.every((o) => o.kind === 'text' && !o.locked), 'Select unlocked text boxes.')
    if (action === 'baseline') {
      fields(a, ['action', 'baseline'])
      const changes = text.map((o) => changeBaseline(o, a.baseline))
      for (const [i, o] of text.entries()) {
        Object.assign(o, changes[i])
        delete o.wraps
      }
      return text
    }
    if (action === 'insert') {
      const value = a.text
      check(
        Object.keys(a).every((k) => ['action', 'text', 'start', 'end'].includes(k)),
        'Pass text with optional start and end for insertion.',
      )
      check(
        typeof value === 'string' &&
          value.length > 0 &&
          value.length <= 4000 &&
          !/[\u0000-\u0008\u000b-\u001f\u007f\ud800-\udfff]/u.test(value),
        'Choose valid text up to 4,000 characters.',
      )
      check(a.end == null || a.start != null, 'Supply a start position for this range.')
      const visited = new Set()
      for (const o of text) {
        if (o.flow) {
          check(!visited.has(o.flow.id), 'Choose one frame per linked story.')
          visited.add(o.flow.id)
        }
        const start = int(a.start ?? o.text.length, 0, o.text.length)
        const end = int(a.end ?? start, start, o.text.length)
        check(
          safeRange(o.text, start) && safeRange(o.text, end),
          'Keep a whole Unicode character in the range.',
        )
        splice(o, start, end, value, doc.typeStyles)
      }
      return text
    }
    if (action === 'outlines') {
      const result = []
      for (const o of text) {
        check(!o.flow || a.keep, 'Unlink the story first or keep the source frames.')
        const shapes = toOutlines(o, a)
        if (!a.keep) shapes[0].id = o.id
        doc.things.splice(doc.things.indexOf(o) + (a.keep ? 1 : 0), a.keep ? 0 : 1, ...shapes)
        result.push(...shapes)
      }
      return result
    }
    for (const o of text) {
      if (action === 'plain') {
        check(!o.flow, 'Unlink this text story first.')
        delete o.typeset
        delete o.textArea
        delete o.wraps
        continue
      }
      if (action === 'attach') {
        check(guide, 'Choose a curve or line as the text baseline.')
        const captured = {}
        const points = offsetPoints(o, guide, a, captured)
        settings(o, { ...a, values: { ...a.values, mode: 'path', points, pathNodes: captured.pathNodes } })
      } else settings(o, a, doc.typeStyles)
    }
    if (a.hideSource) {
      check(guide && !guide.locked, 'Unlock the source path before hiding it.')
      guide.hidden = true
    }
    return text
  }

  const storyFields = (o) => [o.text, o.runs, !!o.bold, !!o.italic, !!o.underline, o.typeset?.marks]
  const fingerprint = (o) => JSON.stringify(storyFields(o))
  function capture(d) {
    const result = new Map(
      Artboards.items(d)
        .filter((o) => o.flow)
        .map((o) => [o.id, fingerprint(o)]),
    )
    result.pins = TextPins.capture(d)
    return result
  }
  function groups(doc) {
    const map = new Map()
    for (const o of Artboards.items(doc)) {
      if (!o.flow) continue
      if (!map.has(o.flow.id)) map.set(o.flow.id, [])
      map.get(o.flow.id).push(o)
    }
    for (const group of map.values()) group.sort((a, b) => a.flow.order - b.flow.order)
    return map
  }
  function refresh(doc, previous) {
    const map = groups(doc)
    const old = previous instanceof Map ? previous : previous ? capture(previous) : null
    for (const l of map.values()) {
      check(l.length <= 128, 'Link up to 128 frames in one story.')
      const source = l.find((o) => old?.has(o.id) && fingerprint(o) !== old.get(o.id)) || l[0]
      for (const o of l) {
        if (o !== source) {
          o.text = source.text
          for (const k of ['bold', 'italic', 'underline', 'runs']) {
            if (source[k] == null) delete o[k]
            else o[k] = structuredClone(source[k])
          }
          if (!source.typeset?.marks) delete o.typeset.marks
          else o.typeset.marks = structuredClone(source.typeset.marks)
        }
        check(o.typeset?.mode === 'frame', 'Only text frames may share a story.')
      }
    }
    const pins = TextPins.prepare(doc, old?.pins, map)
    function paginate() {
      for (const [id, l] of map) {
        let from = 0
        for (const [order, o] of l.entries()) {
          const to = from === o.text.length ? from : frame(o, o.typeset, from).end
          o.flow = { id, order, from, to, last: order === l.length - 1 }
          from = to
        }
      }
    }
    // Floating illustrations can themselves be obstacles. Position them all
    // using the same unwrapped reference lines to avoid feedback loops.
    if (pins.float.length) {
      TextWrap.prepare(doc, true)
      paginate()
      TextPins.place(pins.float, layout)
    }
    TextWrap.prepare(doc)
    paginate()
    if (pins.inline.length) TextPins.place(pins.inline, layout)
  }
  function remap(copies) {
    const ids = new Map()
    for (const o of copies) {
      if (!o.flow) continue
      if (!ids.has(o.flow.id)) ids.set(o.flow.id, stamp())
      o.flow = { ...o.flow, id: ids.get(o.flow.id) }
    }
  }
  function story(doc, selected, a) {
    const action = one(a.action || 'link', ['link', 'add', 'order', 'unlink'])
    const current = new Map(Artboards.items(doc).map((o) => [o.id, o]))
    let frames = selected
    if (a.frames != null) {
      check(
        Array.isArray(a.frames) && a.frames.length && a.frames.length <= 128,
        'List up to 128 frame IDs in reading order.',
      )
      frames = a.frames.map((id) => current.get(id))
    }
    check(
      frames.length && new Set(frames).size === frames.length && frames.every((o) => o?.kind === 'text'),
      'Select distinct text frames.',
    )
    const links = groups(doc)
    const group = frames.find((o) => o.flow)?.flow.id
    const members = links.get(group)
    if (action === 'link') {
      check(frames.length >= 2 && !members, 'Link at least two unlinked frames.')
    } else {
      check(
        members && frames.every((o) => o.flow?.id === group || (!o.flow && action === 'add')),
        'Choose a single text story.',
      )
      if (action === 'add') {
        const added = frames.filter((o) => !o.flow)
        check(added.length, 'Select one or more additional unlinked frames.')
        frames = [...members, ...added]
      }
      if (action === 'order') check(frames.length === members.length, 'List every frame in the story once.')
      if (action === 'unlink') frames = members
    }
    check(
      frames.length <= 128 && frames.every((o) => !o.locked && !o.symbol),
      'Unlock text frames and detach symbols before linking.',
    )
    const master = members?.[0] || frames[0]
    if (action === 'unlink') {
      for (const o of frames) {
        const { from, to, last } = o.flow
        delete o.flow
        const stop = last ? o.text.length : to
        const piece = o.text.slice(from, stop)
        if (a.full) continue
        if (piece.trim()) {
          const u = info(o)
          o.text = piece
          assign(o, { flags: u.flags.slice(from, stop), styles: u.styles.slice(from, stop) })
        } else {
          // Project labels must be nonempty. Keep empty frames as hidden
          // copies instead of deleting a layer with potentially linked arrows.
          o.hidden = true
        }
      }
    } else {
      const primary = structuredClone(master)
      settings(primary, { values: { mode: 'frame' } })
      if (a.text != null) settings(primary, { format: { text: a.text } })
      else if (action !== 'order' && a.merge !== false) {
        const merged = info(primary)
        const sep = a.separator ?? '\n'
        check(typeof sep === 'string' && sep.length <= 250, 'Use a short separator.')
        for (const o of frames) {
          if (o === master || o.flow) continue
          const u = info(o)
          check(
            primary.text.length + sep.length + o.text.length <= 4000,
            'Use up to 4,000 characters in a text story.',
          )
          primary.text += sep + o.text
          merged.flags.push(...Array(sep.length).fill(base(primary)), ...u.flags)
          merged.styles.push(...Array(sep.length).fill(null), ...u.styles)
        }
        assign(primary, merged)
      }
      const id = group || stamp()
      const all = info(primary)
      for (const [order, o] of frames.entries()) {
        o.typeset = validate({ ...o.typeset, marks: null, mode: 'frame' }, primary.text.length)
        o.text = primary.text
        assign(o, all)
        o.flow = { id, order }
      }
    }
    refresh(doc)
    return frames.filter((o) => doc.things.includes(o))
  }
  function inspect(doc, o, a = {}) {
    check(o?.kind === 'text', 'Choose a text layer.')
    const summary = measure(o)
    const l = o.flow ? groups(doc).get(o.flow.id) : [o]
    const boards = new Map(Artboards.records(doc).flatMap((p) => p.things.map((o) => [o.id, p.id])))
    const offset = int(a.offset ?? 0, 0, o.text.length)
    const limit = int(a.limit ?? 100, 1, 4000)
    const styles = (o.typeset?.marks || []).filter((v) => v.start < offset + limit && v.end > offset)
    const { marks, points, pathNodes, ...settings } = o.typeset || {}
    const baseline = TextBaseline.detail(o, validate(o.typeset || {}, o.text.length))
    const letters = a.glyphs ? layout(o).glyphs : []
    const warp = a.glyphs ? LetterWarp.prepare(o, letters) : null
    return {
      ...summary,
      advanced: !!o.typeset,
      ...TextWrap.describe(o),
      pins: TextPins.inspect(doc, { object: o.id }).items,
      settings,
      ...(baseline ? { baseline } : {}),
      runs: o.runs?.filter((v) => v[0] < offset + limit && v[1] > offset),
      styles,
      text: o.text.slice(offset, offset + limit),
      offset,
      total: o.text.length,
      frame: o.flow,
      story: l.map((k) => ({ ...measure(k), board: boards.get(k.id) })),
      ...(a.glyphs
        ? {
            glyphs: letters
              .filter((v) => v.position >= offset && v.position < offset + limit)
              .map((g) => ({
                c: g.c,
                position: g.position,
                x: f(g.x),
                y: f(g.y),
                ...(warp ? { warpedOrigin: warp.point(g).map(f) } : {}),
                fs: f(g.fs),
                rotation: f(((g.angle || 0) * 180) / Math.PI),
                color: g.color,
              })),
          }
        : {}),
    }
  }
  function guide() {
    return {
      actions: ['set', 'range', 'insert', 'fit', 'attach', 'baseline', 'outlines', 'plain'],
      lettering:
        'Set values.warp to an object with type, amount, flip or mesh to warp the actual letters without losing editable text. Use null to clear it. Types and control grids follow the curve warp guide. Glyph x/y refer to layout before warping. warpedOrigin is the transformed local baseline point.',
      warps: PathStudio.modes,
      choices,
      defaults,
      limits: sizes,
      colors,
      toggles,
      format: baseKeys.split(' '),
      style: markKeys,
      markRanges,
      units:
        'Local pixels. Tracking and baseline use em units. Rotation and rightward slant in degrees. glyphWidth is horizontal scale as a percentage (100 is normal). Baseline start/end are fractions. Range offsets are UTF-16, end exclusive.',
      notes: [
        'Find a symbol or unit with find_characters. Use action insert with text and optional start and end to replace a selection while preserving formatting. Omit both to append. Choose only one frame of a linked story.',
        'Add typeset to a new text command, or pass values on a typeset command. Null clears an optional color.',
        'The attach action uses a path, line, rectangle or ellipse in from. Curves with up to 511 spans keep their handles. Longer curves use samples. index selects a subpath. keepBox fits the curve into the text frame instead of moving the frame.',
        'Set mode path and values.pathNodes to 2–512 anchors. Each is [x,y] or [x,y,inDx,inDy,outDx,outDy], relative to the frame size. Handles are offsets from the anchor. inspect_text returns these in baseline.nodes.',
        'Choose action baseline with baseline.action preset and mode arc (sweep, rotation), wave (bend, cycles) or bend (bend) for single line labels. Short frames expand about the center. baseline.action reverse switches the reading direction.',
        'Use action baseline with baseline.action move, smooth, corner, split, delete, convert or simplify. index is zero-based in the stored path direction. split takes an optional fraction (default 0.5). For move use handle anchor, in or out and either to [x,y] in absolute frame fractions or delta [dx,dy] in local pixels. smooth false moves a handle independently. Simplify a dense sampled path with count 2–512. Editing a preset turns it into a custom curve.',
        'Use action fit with fit size or height, or set values.fit to control lettering along a curve.',
        'Outlines turn the visible letters into curves without decorations or the frame. Use keep to retain the editable source and separate for one path per glyph.',
        'Unlink before applying plain or placing a story on a path. Pass inspect_text a layer ID to check layout and missing glyphs.',
      ],
      recipes: [
        {
          action: 'set',
          values: { columns: 2, vertical: 'top', gutter: 16, paraGap: 10, justify: true },
          format: { fs: 16, leading: 1.35 },
        },
        {
          action: 'range',
          start: 0,
          end: 3,
          bold: true,
          style: { font: 'serif', color: '#006951', scale: 1.4 },
        },
        { action: 'baseline', baseline: { action: 'move', index: 1, delta: [0, -8] } },
        { action: 'attach', from: 'edge', values: { offset: -8, fit: 'spread' }, hideSource: true },
        { action: 'set', values: { warp: { type: 'rise', amount: 0.3 } } },
        { action: 'set', values: { mode: 'arc', sweep: 215 }, format: { align: 'middle' } },
      ],
    }
  }
  return {
    fonts,
    baseFont,
    modes,
    choices,
    sizes,
    colors,
    toggles,
    markKeys,
    markRanges,
    defaults,
    validate,
    flowData,
    storyText,
    info,
    assign,
    range,
    changeText,
    replace,
    frame,
    baseline,
    curves: TextBaseline,
    changeBaseline,
    hitRegions,
    layout,
    draw,
    fit,
    offsetPoints,
    toOutlines,
    measure,
    settings,
    apply,
    groups,
    story,
    capture,
    refresh,
    remap,
    inspect,
    guide,
  }
})()
