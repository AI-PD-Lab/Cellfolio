// Document styles live in a shared library. Every linked run carries a small
// resolved copy for standalone artboards, pasted fragments and vector export.
const TypeStyles = (() => {
  const T = TypeLayout
  const kinds = ['paragraph', 'character']
  const bits = { bold: 1, italic: 2, underline: 4 }
  const flags = ['bold', 'italic', 'underline', 'strike', 'justify', 'keep', 'together']
  const choices = {
    font: Object.keys(T.fonts),
    case: T.choices.case,
    align: ['start', 'middle', 'end'],
    list: T.choices.list,
  }
  const ranges = {
    fs: [0.1, 5000],
    tracking: [-0.2, 1.5],
    scale: [0.1, 10],
    baseline: [-4, 4],
    leading: [1, 3],
    indent: [-500, 500],
    left: [0, 2000],
    right: [0, 2000],
    before: [0, 2000],
    paraGap: [0, 2000],
    first: [0, 9999],
    drop: [0, 6],
    widows: [1, 12],
    orphans: [1, 12],
  }
  const colors = ['color', 'highlight']
  const inline = [
    'font',
    'case',
    'color',
    'highlight',
    'strike',
    'baseline',
    'scale',
    'fs',
    'tracking',
    ...Object.keys(bits),
  ]
  const block = [
    'align',
    'list',
    'leading',
    'first',
    'drop',
    'indent',
    'justify',
    'left',
    'right',
    'before',
    'paraGap',
    'keep',
    'together',
    'widows',
    'orphans',
    'tabs',
  ]
  const checks = (ok, msg = 'Check the text style settings.') => {
    if (!ok) throw Error(msg)
  }
  const fields = (v, allowed) => {
    checks(v && typeof v === 'object' && !Array.isArray(v))
    for (const key of Object.keys(v))
      checks(allowed.includes(key), 'Unknown text style setting “' + key.slice(0, 40) + '”.')
  }
  const pick = (v, a) => {
    checks(a.includes(v), 'Choose ' + a.join(', ') + '.')
    return v
  }
  const key = (v) => {
    checks(
      typeof v === 'string' &&
        /^[\w-]{1,80}$/.test(v) &&
        !['__proto__', 'prototype', 'constructor'].includes(v),
      'Use a unique text style ID.',
    )
    return v
  }
  const name = (v) => {
    checks(typeof v === 'string' && v.trim() && v.length <= 80, 'Name this style in up to 80 characters.')
    return v.trim()
  }
  const uid = () => crypto.randomUUID()
  const num = (v, lo, hi, whole = false) => {
    checks(
      Number.isFinite(v) && v >= lo && v <= hi && (!whole || Number.isInteger(v)),
      'Use ' + (whole ? 'an integer' : 'a number') + ' between ' + lo + ' and ' + hi + '.',
    )
    return v
  }
  function tabs(data) {
    checks(Array.isArray(data) && data.length <= 32, 'Use up to 32 tab stops.')
    let last = 0
    return data.map((t) => {
      const v = typeof t === 'number' ? { at: t } : t
      fields(v, ['at', 'align', 'leader', 'separator'])
      const at = num(v.at, 0.01, 50000)
      checks(at > last, 'List tab stops in increasing order.')
      last = at
      return {
        at,
        align: pick(v.align || 'left', ['left', 'right', 'center', 'decimal']),
        leader: pick(v.leader || 'none', ['none', 'dots', 'dash', 'line']),
        separator: pick(v.separator || '.', ['.', ',']),
      }
    })
  }
  function values(source, kind) {
    const v = {}
    fields(source, kind === 'paragraph' ? inline.concat(block) : inline)
    for (const [k, q] of Object.entries(source)) {
      if (q == null) continue
      if (choices[k]) v[k] = pick(q, choices[k])
      else if (flags.includes(k)) {
        checks(typeof q === 'boolean', 'Choose whether to use ' + k + '.')
        v[k] = q
      } else if (colors.includes(k)) {
        checks(typeof q === 'string' && /^#[a-fA-F0-9]{6}$/.test(q), 'Choose a six-digit hex color.')
        v[k] = q
      } else if (k === 'tabs') v.tabs = tabs(q)
      else v[k] = num(q, ...ranges[k], ['first', 'drop', 'widows', 'orphans'].includes(k))
    }
    return v
  }
  function binding(q, kind) {
    fields(q, ['id', 'em', 'values'])
    return {
      ...(q.id != null ? { id: key(q.id) } : {}),
      em: num(q.em, 0.01, 5000),
      values: values(q.values, kind),
    }
  }
  function definitions(styles) {
    checks(Array.isArray(styles) && styles.length <= 128, 'Keep up to 128 type styles per project.')
    const list = [],
      byId = new Map(),
      seen = new Set(),
      cache = new Map()
    for (const r of styles) {
      fields(r, ['id', 'name', 'kind', 'values', 'base', 'next'])
      const id = key(r.id),
        kind = pick(r.kind, kinds),
        label = name(r.name)
      const sig = kind + ':' + label.toLowerCase()
      checks(!byId.has(id) && !seen.has(sig), 'Choose unique text style names and IDs.')
      seen.add(sig)
      const entry = { id, name: label, kind, values: values(r.values || {}, kind) }
      if (r.base) entry.base = key(r.base)
      if (r.next) {
        checks(kind === 'paragraph', 'Only paragraph styles can have a next style.')
        entry.next = key(r.next)
      }
      list.push(entry)
      byId.set(id, entry)
    }
    const visiting = new Set()
    function resolve(id) {
      if (cache.has(id)) return cache.get(id)
      const v = byId.get(id)
      checks(v, 'A text style is missing.')
      checks(!visiting.has(id), 'Text styles cannot inherit from themselves.')
      visiting.add(id)
      if (v.base) checks(byId.get(v.base)?.kind === v.kind, 'Inherit from a style of the same kind.')
      if (v.next)
        checks(byId.get(v.next)?.kind === 'paragraph', 'Choose another paragraph style to follow this one.')
      const result = { ...v, ...(v.base ? { values: { ...resolve(v.base).values, ...v.values } } : {}) }
      visiting.delete(id)
      cache.set(id, result)
      return result
    }
    for (const { id } of list) resolve(id)
    return { list, byId, resolve, cache }
  }
  // Font sizes, paragraph indents and tabs follow a proportional scale of
  // their host frame. The style itself remains reusable at publication size.
  function effective(o, m, g) {
    const p = m?.paragraph,
      c = m?.character
    if (!p && !c) return { m: m || {}, g, em: o.fs }
    const look = { ...p?.values, ...c?.values, ...m }
    let flags = g
    for (const [k, b] of Object.entries(bits)) {
      if ((m.overrides || 0) & b) continue
      if (look[k] != null) flags = look[k] ? flags | b : flags & ~b
    }
    const fs = c?.values.fs != null ? c : p
    const em = fs?.values.fs != null ? (fs.values.fs * o.fs) / fs.em : o.fs
    return { m: look, g: flags, em }
  }
  function visual(o) {
    const u = T.info(o)
    for (const [i, s] of u.styles.entries())
      if (s?.paragraph || s?.character) {
        const { g, m } = effective(o, s, u.flags[i])
        u.flags[i] = g
        u.styles[i] = m
      }
    return u
  }
  function afterInput(o, styles, from, added, book) {
    if (!book?.length || !added || !styles[from]?.paragraph?.id) return
    const p = styles[from].paragraph
    if (!added.includes('\n') && (!from || o.text[from - 1] !== '\n')) return
    const lib = definitions(book)
    let current = lib.cache.get(p.id)
    if (!current?.next) return
    const text = o.text
    let follow = false
    for (let i = from; i < text.length; i++) {
      if (i > from && i >= from + added.length && text[i - 1] !== '\n' && !follow) break
      if (i > 0 && text[i - 1] === '\n') {
        if (
          i > from + added.length ||
          (i === from && i + added.length < text.length && styles[i + added.length]?.paragraph?.id)
        )
          break
        if (current.next) current = lib.resolve(current.next)
        follow = true
      }
      if (follow)
        styles[i] = { ...styles[i], paragraph: { id: current.id, em: p.em, values: current.values } }
      if (text[i] === '\n' && i >= from + added.length) break
    }
  }
  function paragraph(o, t, ref) {
    if (!ref) return t
    const result = { ...t, ...ref.values }
    const scale = o.fs / ref.em
    for (const k of ['indent', 'left', 'right', 'before', 'paraGap'])
      if (ref.values[k] != null) result[k] *= scale
    if (ref.values.tabs) result.tabs = ref.values.tabs.map((v) => ({ ...v, at: v.at * scale }))
    result.fs = (ref.values.fs ?? ref.em) * scale
    result.ref = ref.id
    return result
  }
  function sync(doc) {
    const styles = definitions(doc.typeStyles || [])
    for (const o of Artboards.items(doc)) {
      for (const run of o.typeset?.marks || []) {
        for (const k of kinds) {
          const ref = run.style[k]
          if (!ref?.id) continue
          const entry = styles.cache.get(ref.id)
          if (!entry || entry.kind !== k) delete ref.id
          else ref.values = entry.values
        }
      }
    }
    return styles
  }
  function load(raw, d) {
    if (raw.typeStyles != null) d.typeStyles = definitions(raw.typeStyles).list
    if (!d.typeStyles?.length) delete d.typeStyles
    sync(d)
  }
  function limits(o, start, end, kind) {
    const a = num(start ?? 0, 0, o.text.length, true),
      b = num(end ?? o.text.length, a, o.text.length, true)
    const safe = (i) => !/[\uDC00-\uDFFF]/.test(o.text[i] || '')
    checks(safe(a) && safe(b), 'Select complete characters.')
    if (kind === 'character') {
      checks(b > a, 'Select at least one character.')
      return [a, b]
    }
    const i = a ? o.text.lastIndexOf('\n', a - 1) + 1 : 0
    const j = o.text.indexOf('\n', Math.max(a, b - 1))
    return [i, j < 0 ? o.text.length : j + 1]
  }
  function sample(o, kind, pos = 0) {
    checks(o?.kind === 'text', 'Choose a text layer to sample.')
    const t = o.typeset || T.defaults,
      u = T.info(o),
      i = num(pos, 0, o.text.length - 1, true)
    const { m, g, em } = effective(o, u.styles[i], u.flags[i])
    const p = paragraph(o, t, u.styles[i]?.paragraph)
    const v = {
      font: m.font || t.font || 'sans',
      fs: em,
      color: m.color || o.color || '#27324c',
      tracking: m.tracking ?? o.tracking ?? 0,
      case: m.case || t.case || 'normal',
      bold: !!(g & 1),
      italic: !!(g & 2),
      underline: !!(g & 4),
      strike: m.strike ?? t.strike ?? false,
    }
    if (m.highlight || t.highlight) v.highlight = m.highlight || t.highlight
    if (m.scale) v.scale = m.scale
    if (m.baseline) v.baseline = m.baseline
    if (kind === 'paragraph') {
      Object.assign(v, { align: p.align || o.align || 'middle', leading: p.leading ?? o.leading ?? 1.25 })
      for (const k of block) if (p[k] != null) v[k] = p[k]
    }
    return values(v, kind)
  }
  const onlyText = (items) =>
    checks(
      items.length && items.every((o) => o.kind === 'text' && !o.locked),
      'Select unlocked text boxes.',
    )
  function range(o, library, a) {
    const op = a.action || 'apply'
    const item = a.id ? library.resolve(a.id) : null
    const kind = item?.kind || pick(a.kind || 'paragraph', kinds)
    if (op === 'apply') checks(item, 'Choose a text style.')
    if (kind === 'paragraph' && o.typeset && o.typeset.mode !== 'frame' && op === 'apply')
      throw Error('Use a character style on curved text.')
    const [start, end] = limits(o, a.start, a.end, kind)
    const u = T.info(o)
    let v = item
    for (let i = start; i < end; i++) {
      const m = { ...u.styles[i] }
      const match = !item || m[kind]?.id === item.id
      if (op === 'apply' || (op === 'reset' && match)) {
        if (!a.keepLocal) {
          for (const k of T.markKeys) delete m[k]
          delete m.overrides
          u.flags[i] &= 24
        } else if (u.flags[i] & 7) m.overrides = (m.overrides || 0) | (u.flags[i] & 7)
        if (op === 'apply') {
          m[kind] = { id: v.id, em: o.fs, values: v.values }
          if (a.thenNext && v.next && o.text[i] === '\n') v = library.resolve(v.next)
        }
      } else if (op === 'clear' && match) delete m[kind]
      else if (op === 'detach' && match && m[kind]) m[kind] = { em: m[kind].em, values: m[kind].values }
      if (!m.paragraph && !m.character) delete m.overrides
      u.styles[i] = m
    }
    T.assign(o, u)
  }
  const packs = { journal: 'Journal figure', slides: 'Presentation', poster: 'Research poster' }
  function kit(label) {
    const k = pick(label, Object.keys(packs))
    const size = k === 'poster' ? 32 : k === 'slides' ? 24 : 16
    const theme = k === 'poster' ? '#0c6a69' : k === 'slides' ? '#5943a5' : '#21486d'
    const root = 'style-' + k + '-'
    const entries = [
      [
        'body',
        'Body',
        'paragraph',
        {
          font: 'inter',
          fs: size,
          align: 'start',
          color: '#26364b',
          leading: 1.32,
          paraGap: size * 0.45,
          widows: 2,
          orphans: 2,
        },
      ],
      [
        'title',
        'Heading',
        'paragraph',
        { fs: size * 1.5, bold: true, leading: 1.14, paraGap: size * 0.46, keep: true },
        'body',
        'body',
      ],
      ['caption', 'Caption', 'paragraph', { fs: size * 0.9, paraGap: size * 0.34 }, 'body'],
      [
        'panel',
        'Panel letter',
        'paragraph',
        { fs: size * 1.46, bold: true, align: 'start', paraGap: 0 },
        'body',
      ],
      ['list', 'Numbered list', 'paragraph', { list: 'number', left: size * 0.3, first: 1 }, 'body'],
      ['accent', 'Emphasis', 'character', { color: theme, bold: true }],
      ['species', 'Scientific name', 'character', { italic: true }],
      ['stat', 'Statistic', 'character', { italic: true, color: theme }],
    ]
    return entries.map(([id, n, kind, values, base, next]) => ({
      id: root + id,
      name: n + (k === 'journal' ? '' : ' · ' + (k === 'slides' ? 'Slide' : 'Poster')),
      kind,
      values,
      ...(base ? { base: root + base } : {}),
      ...(next ? { next: root + next } : {}),
    }))
  }
  const actions = [
    'install',
    'create',
    'duplicate',
    'update',
    'sample',
    'apply',
    'reset',
    'clear',
    'detach',
    'delete',
    'select',
    'prune',
    'import',
  ]

  function refs(o) {
    return (o.typeset?.marks || []).flatMap(({ start, end, style }) =>
      kinds.flatMap((k) => (style[k]?.id ? [{ start, end, kind: k, id: style[k].id }] : [])),
    )
  }
  function inspect(d) {
    const lib = definitions(d.typeStyles || [])
    const counts = new Map()
    for (const p of Artboards.records(d))
      for (const o of p.things) {
        for (const id of new Set(refs(o).map((v) => v.id))) {
          if (!counts.has(id)) counts.set(id, [])
          counts.get(id).push({ board: p.id, object: o.id })
        }
      }
    return lib.list.map((row) => ({
      ...row,
      computed: lib.resolve(row.id).values,
      usage: counts.get(row.id) || [],
    }))
  }
  function unused(d) {
    const lib = definitions(d.typeStyles || [])
    const used = new Set()
    const visit = (id) => {
      if (used.has(id)) return
      used.add(id)
      const obj = lib.byId.get(id)
      if (obj?.base) visit(obj.base)
      if (obj?.next) visit(obj.next)
    }
    for (const o of Artboards.items(d)) for (const v of refs(o)) visit(v.id)
    return lib.list.filter((v) => !used.has(v.id)).map((o) => o.id)
  }
  function edit(d, items, a) {
    const action = pick(a.action || 'apply', actions)
    const lib = definitions(d.typeStyles || []),
      list = lib.list
    const source = a.id ? lib.byId.get(key(a.id)) : null
    for (const k of ['keepLocal', 'thenNext', 'apply', 'inherit', 'capture', 'replace'])
      if (a[k] != null) checks(typeof a[k] === 'boolean')
    const target = () => {
      checks(source, 'Choose a known text style ID.')
      return source
    }
    const assignment = (ref, op = 'apply') => {
      onlyText(items)
      checks(items.length === 1 || (a.start == null && a.end == null), 'Select one layer for a text range.')
      const selected = new Set()
      const next = definitions(list)
      for (const o of items) {
        if (o.flow && selected.has(o.flow.id)) continue
        if (o.flow) selected.add(o.flow.id)
        range(o, next, { ...a, id: ref, action: op })
      }
    }
    if (action === 'select') {
      target()
      return d.things.filter((o) => !o.locked && !o.hidden && refs(o).some((r) => r.id === a.id))
    }
    if (action === 'apply' || ['clear', 'reset', 'detach'].includes(action)) assignment(a.id, action)
    else if (action === 'create') {
      const kind = pick(a.kind || 'paragraph', kinds)
      const r = {
        id: a.id ?? uid(),
        kind,
        name: a.name,
        base: a.base,
        next: a.next,
        values: { ...(a.capture ? sample(items[0], kind, a.start) : {}), ...a.values },
      }
      list.push(r)
      if (a.apply) assignment(r.id)
    } else if (action === 'duplicate') {
      const p = target()
      const r = {
        id: a.newId ?? uid(),
        name: a.name ?? ('Copy of ' + p.name).slice(0, 80),
        kind: p.kind,
        values: { ...(a.inherit ? {} : lib.resolve(p.id).values), ...a.values },
        base: a.inherit ? p.id : undefined,
        next: p.next,
      }
      list.push(r)
      if (a.apply) assignment(r.id)
    } else if (['update', 'sample'].includes(action)) {
      const r = target()
      for (const k of ['name', 'base', 'next']) if (k in a) r[k] = a[k]
      r.values = {
        ...(a.replace ? {} : r.values),
        ...(action === 'sample' ? sample(items[0], r.kind, a.start) : {}),
        ...a.values,
      }
      if (a.apply) assignment(r.id)
    } else if (action === 'delete') {
      target()
      for (const v of list) {
        if (v.base === a.id) {
          v.values = lib.resolve(v.id).values
          delete v.base
        }
        if (v.next === a.id) delete v.next
      }
      list.splice(list.indexOf(source), 1)
    } else if (action === 'prune') {
      const ids = new Set(unused(d))
      for (let j = list.length - 1; j >= 0; j--) if (ids.has(list[j].id)) list.splice(j, 1)
    } else if (action === 'install') {
      for (const v of kit(a.pack || 'journal')) if (!lib.byId.has(v.id)) list.push(v)
    } else if (action === 'import') {
      const origin = definitions(a.styles)
      const existing = new Set(list.map((s) => s.kind + '-' + s.name.toLowerCase()))
      const remap = new Map(origin.list.map((v) => [v.id, lib.byId.has(v.id) ? uid() : v.id]))
      for (const v of origin.list) {
        const find = (key) => existing.has(v.kind + '-' + key.toLowerCase())
        let label = v.name,
          i = 1
        while (find(label)) label = v.name.slice(0, 70) + ' ' + ++i
        existing.add(v.kind + '-' + label.toLowerCase())
        list.push({
          ...v,
          id: remap.get(v.id),
          name: label,
          base: remap.get(v.base),
          next: remap.get(v.next),
        })
      }
    }
    if (list.length) d.typeStyles = definitions(list).list
    else delete d.typeStyles
    sync(d)
    return items
  }
  function guide() {
    return {
      actions,
      kinds,
      packs,
      inline,
      paragraph: block,
      ranges,
      flags,
      colors,
      choices,
      tabs: 'Use ascending tab stops in pixels or {at, align: left|right|center|decimal, separator: . or , and leader: none|dots|dash|line}.',
      rules:
        'Apply on selected text layers. start and end are zero-based UTF-16 offsets, end exclusive. Paragraph ranges include full paragraphs. Pass thenNext true to follow next styles across paragraph breaks. keepLocal preserves direct formatting. Values may inherit from base. Set a value to null to restore inheritance. Deleting a style retains local appearance.',
      examples: [
        { op: 'textStyle', options: { action: 'install', pack: 'journal' } },
        { op: 'textStyle', options: { id: 'style-journal-title', thenNext: true } },
        {
          op: 'textStyle',
          options: {
            action: 'create',
            kind: 'character',
            name: 'Gene symbol',
            id: 'gene',
            values: { italic: true, color: '#245694' },
          },
        },
        { op: 'textStyle', options: { id: 'gene', start: 0, end: 3 } },
        { op: 'textStyle', options: { action: 'update', id: 'style-journal-body', values: { fs: 18 } } },
      ],
    }
  }
  return {
    checks,
    guide,
    edit,
    sync,
    visual,
    afterInput,
    range,
    load,
    limits,
    definitions,
    binding,
    values,
    tabs,
    effective,
    paragraph,
    kinds,
    flags,
    inline,
    block,
    ranges,
    colors,
    choices,
    refs,
    sample,
    packs,
    kit,
    inspect,
    unused,
  }
})()
