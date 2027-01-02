// Linked artwork is stored as ordinary layers. SVG export, undo and older
// project readers always have a complete snapshot of what each instance shows.
const FigureLinks = (() => {
  const B = Artboards
  const uid = () => crypto.randomUUID()
  const check = (v, m) => {
    if (!v) throw Error(m)
  }
  const token = (v) =>
    typeof v === 'string' &&
    /^[\w-]{1,80}$/.test(v) &&
    !['constructor', 'prototype', '__proto__'].includes(v)
  const id = (v) => {
    check(token(v), 'Choose a short ID with letters, numbers, - or _.')
    return v
  }
  const name = (v) => {
    check(
      typeof v === 'string' && v.trim() && v.length <= 100,
      'Give this item a name of 1–100 characters.',
    )
    return v.trim()
  }
  const paint = (v) => {
    check(typeof v === 'string' && /^#[a-f\d]{6}$/i.test(v), 'Choose a six-digit color.')
    return v.toUpperCase()
  }
  const number = (v, min = -50000, max = 50000) => {
    check(Number.isFinite(v) && v >= min && v <= max, 'Choose a value from ' + min + ' to ' + max + '.')
    return v
  }
  const sections = {
    paint: ['color', 'noFill', 'gradient', 'parts', 'inkMap', 'hue', 'originalInk', 'mlTone'],
    stroke: ['stroke', 'weight', 'tip', 'dashed', 'dashes', 'cap', 'join'],
    wording: ['text', 'equation', 'wraps', 'runs', 'bold', 'italic', 'underline'],
    type: ['family', 'fs', 'align', 'tracking', 'leading', 'glyphWidth', 'slant', 'typeset'],
    geometry: [
      'key',
      'illustration',
      'partSets',
      'artFrame',
      'd',
      'matrix',
      'construction',
      'parametric',
      'table',
      'diagram',
      'evenOdd',
      'points',
      'spacing',
      'offset',
      'closed',
      'follow',
      'smooth',
      'unit',
      'duplex',
      'ribbon',
      'brush',
      'controls',
      'bend',
      'radius',
      'route',
    ],
    effects: ['blur', 'shadow', 'blend', 'opacity', 'appearance'],
    crop: ['crop', 'picture', 'flip', 'flipY', 'skew'],
    size: ['w', 'h', 'rot', 'plane'],
  }
  const channels = Object.keys(sections)
  const uses = (o, channel) => !o.symbol?.paused && !o.symbol?.local?.includes(channel)
  const scopes = (s, def = []) => {
    if (s == null) return def.slice()
    check(
      Array.isArray(s) && s.length <= channels.length && s.every((k) => channels.includes(k)),
      'Choose valid symbol properties.',
    )
    return [...new Set(s)]
  }
  const fields = ['color', 'stroke', 'end', 'shadow']
  const binding = (o, k) => (k === 'end' ? o.gradient?.end : k === 'shadow' ? o.shadow?.color : o[k])
  const assign = (o, k, v) => {
    if (k === 'end') o.gradient.end = v
    else if (k === 'shadow') o.shadow.color = v
    else {
      o[k] = v
      if (k === 'color' && o.gradient) o.gradient.fill = v
      if (k === 'color') delete o.noFill
    }
  }
  function attach(o, k, s) {
    if (!s) {
      if (o.inks) {
        delete o.inks[k]
        if (!Object.keys(o.inks).length) delete o.inks
      }
      return
    }
    const ok =
      k === 'stroke'
        ? ['rect', 'ellipse', 'path'].includes(o.kind)
        : k === 'color'
          ? Object.hasOwn(o, 'color')
          : !!binding(o, k)
    check(ok, 'Select artwork that uses this paint.')
    assign(o, k, s.color)
    o.inks = { ...o.inks, [k]: s.id }
  }
  function validateLayer(o, a) {
    if (o.symbol != null) {
      const s = o.symbol
      check(s && typeof s === 'object', 'Invalid symbol link.')
      a.symbol = {
        id: id(s.id),
        name: name(s.name),
        part: id(s.part),
        instance: id(s.instance),
        local: scopes(s.local, ['size']),
      }
      if (s.paused === true) a.symbol.paused = true
    }
    if (o.inks != null) {
      const entries = Object.entries(o.inks)
      check(
        entries.length <= fields.length && entries.every(([k, v]) => fields.includes(k) && token(v)),
        'Invalid color link.',
      )
      if (entries.length) a.inks = Object.fromEntries(entries)
    }
  }
  function validate(raw, doc, all) {
    const swatches = new Map()
    if (raw.swatches != null) {
      check(Array.isArray(raw.swatches) && raw.swatches.length <= 256, 'Use up to 256 named colors.')
      for (const s of raw.swatches) {
        const k = id(s.id)
        check(!swatches.has(k), 'Each global color needs a unique identifier.')
        swatches.set(k, { id: k, name: name(s.name), color: paint(s.color) })
      }
      if (swatches.size) doc.swatches = [...swatches.values()]
    }
    const keys = new Map(),
      types = new Map(),
      names = new Map()
    for (const o of all) {
      if (o.inks)
        for (const [k, v] of Object.entries(o.inks)) {
          const c = swatches.get(v)
          if (!c || binding(o, k)?.toUpperCase() !== c.color) attach(o, k, null)
        }
      const s = o.symbol
      if (!s) continue
      const slot = s.id + ':' + s.part
      const key = slot + ':' + s.instance
      check(!keys.has(key), 'An instance contains the same linked item twice.')
      keys.set(key, true)
      check(!types.has(slot) || types.get(slot) === o.kind, 'Linked items must be of the same kind.')
      types.set(slot, o.kind)
      if (!names.has(s.id)) names.set(s.id, s.name)
      s.name = names.get(s.id)
    }
  }
  function remap(copies) {
    if (typeof TypeLayout !== 'undefined') TypeLayout.remap(copies)
    if (typeof PlotGroups !== 'undefined') PlotGroups.remap(copies)
    const instances = new Map()
    for (const o of copies) {
      if (!o.symbol) continue
      const key = o.symbol.id + ':' + o.symbol.instance
      if (!instances.has(key)) instances.set(key, uid())
      o.symbol = { ...o.symbol, instance: instances.get(key) }
    }
    return copies
  }
  function summary(d) {
    const result = new Map(),
      counts = new Map()
    for (const p of B.records(d))
      for (const o of p.things) {
        for (const v of Object.values(o.inks || {})) counts.set(v, (counts.get(v) || 0) + 1)
        const s = o.symbol
        if (!s) continue
        let record = result.get(s.id)
        if (!record) {
          record = { id: s.id, name: s.name, instances: new Map() }
          result.set(s.id, record)
        }
        const k = s.instance + ':' + p.id
        if (!record.instances.has(k))
          record.instances.set(k, { id: s.instance, board: p.id, ids: [], paused: false })
        const item = record.instances.get(k)
        item.ids.push(o.id)
        if (s.paused) item.paused = true
      }
    return {
      symbols: [...result.values()].map(({ instances, ...s }) => ({
        ...s,
        instances: [...instances.values()],
      })),
      swatches: (d.swatches || []).map((s) => ({ ...s, uses: counts.get(s.id) || 0 })),
    }
  }
  function targets(d, source) {
    const s = source.symbol
    return B.items(d).filter(
      (o) =>
        o.id !== source.id && o.symbol?.id === s.id && o.symbol.part === s.part && o.kind === source.kind,
    )
  }
  const changed = (a, b) => a !== b && JSON.stringify(a) !== JSON.stringify(b)
  const copyField = (a, b, k) => {
    if (a[k] === undefined) delete b[k]
    else b[k] = structuredClone(a[k])
  }
  function transfer(a, b, channel) {
    if (channel === 'size') {
      const cx = b.x + b.w / 2,
        cy = b.y + b.h / 2
      b.w = a.w
      b.h = a.h
      b.rot = a.rot || 0
      copyField(a, b, 'plane')
      b.x = cx - b.w / 2
      b.y = cy - b.h / 2
    } else {
      const ownArms = b.route?.branch?.arms
      for (const k of sections[channel]) copyField(a, b, k)
      if (channel === 'geometry' && b.route?.branch) {
        for (const [i, v] of b.route.branch.arms.entries()) {
          const t = ownArms?.[i]
          if (t?.target) {
            v.target = t.target
            v.at = t.at
          } else delete v.target
        }
      }
      if (channel === 'paint' && a.chart?.type === 'scientific' && b.chart?.type === 'scientific')
        copyField(a.chart, b.chart, 'style')
      const affected =
        channel === 'paint'
          ? ['color', 'end']
          : channel === 'stroke'
            ? ['stroke']
            : channel === 'effects'
              ? ['shadow']
              : []
      for (const k of affected) {
        if (a.inks?.[k]) b.inks = { ...b.inks, [k]: a.inks[k] }
        else attach(b, k, null)
      }
    }
  }
  function diff(old, o, channel) {
    if (sections[channel].some((k) => changed(old[k], o[k]))) return true
    if (channel === 'paint')
      return (
        changed(old.chart?.style, o.chart?.style) ||
        old.inks?.color !== o.inks?.color ||
        old.inks?.end !== o.inks?.end
      )
    if (channel === 'stroke') return old.inks?.stroke !== o.inks?.stroke
    if (channel === 'effects') return old.inks?.shadow !== o.inks?.shadow
    return false
  }
  // Inspect only the active page for edits. Never propagate coordinates,
  // connection targets, measurement tables or original image sources.
  function sync(previous, d) {
    if (!previous || B.active(previous) !== B.active(d)) return
    const list = d.things.filter((o) => o.inks || o.symbol)
    if (!list.length) return
    const before = new Map(previous.things.map((o) => [o.id, o]))
    const swatches = new Map((d.swatches || []).map((s) => [s.id, s]))
    const pending = new Map()
    for (const o of list) {
      const old = before.get(o.id)
      if (!old) continue
      if (o.inks)
        for (const [k, v] of Object.entries(o.inks)) {
          if (swatches.get(v)?.color !== binding(o, k)?.toUpperCase()) attach(o, k, null)
        }
      if (!o.symbol || o.symbol.paused || o.symbol.id !== old.symbol?.id || o.kind !== old.kind) continue
      for (const channel of channels) {
        if (!uses(o, channel) || !diff(old, o, channel)) continue
        if (
          uses(o, 'size') === false &&
          ['stroke', 'type', 'geometry'].includes(channel) &&
          (o.w !== old.w || o.h !== old.h) &&
          sections[channel]
            .filter((k) => !['weight', 'fs', 'unit'].includes(k))
            .every((k) => !changed(o[k], old[k]))
        )
          continue
        pending.set(o.symbol.id + ':' + o.symbol.part + ':' + channel, [o, channel])
      }
    }
    if (!pending.size) return
    const slots = new Map()
    for (const o of B.items(d)) {
      const s = o.symbol
      if (!s || o.locked) continue
      const k = s.id + ':' + s.part
      if (!slots.has(k)) slots.set(k, [])
      slots.get(k).push(o)
    }
    for (const [a, channel] of pending.values())
      for (const b of slots.get(a.symbol.id + ':' + a.symbol.part) || [])
        if (a.id !== b.id && a.kind === b.kind && uses(b, channel)) transfer(a, b, channel)
    const geometry = createGeometry()
    for (const p of B.records(d)) geometry.connect(p.things)
  }
  function capture(d) {
    if (!d.things.some((o) => o.symbol || o.inks)) return null
    return {
      board: d.board,
      things: structuredClone(
        d.things
          .filter((o) => o.symbol || o.inks)
          .map(({ src, imageLab, trace, vector, chart, ...o }) =>
            chart ? { ...o, chart: { style: chart.style } } : o,
          ),
      ),
    }
  }
  function symbol(d, a, selected, G) {
    const all = B.items(d),
      action = a.action,
      key = a.id || selected[0]?.symbol?.id
    const members = key ? all.filter((o) => o.symbol?.id === key) : []
    const unlocked = (items) => {
      check(!items.some((o) => o.locked), 'Unlock the linked layers first.')
    }
    if (action === 'create') {
      check(selected.length, 'Select the layers to link first.')
      unlocked(selected)
      check(!selected.some((o) => o.symbol || o.flow), 'Detach existing links first.')
      check(!selected.some((o) => o.inset?.ids), 'Detach an inset before including it in a symbol.')
      const symbol = id(a.id ?? uid()),
        instance = uid()
      check(!all.some((o) => o.symbol?.id === symbol), 'A symbol with this ID already exists.')
      const label = name(a.name || 'Symbol ' + (summary(d).symbols.length + 1))
      for (const o of selected) {
        o.symbol = { id: symbol, instance, part: uid(), name: label, local: scopes(a.local, ['size']) }
      }
      if (selected.length > 1 && a.group !== false)
        LayerTree.make(d, selected, { id: instance, name: label })
      return selected
    }
    check(members.length, 'Choose an existing symbol.')
    if (action === 'place' || action === 'select') {
      if (action === 'select') {
        return d.things.filter(
          (o) => o.symbol?.id === key && (!a.instance || o.symbol.instance === a.instance),
        )
      }
      const source =
        a.instance || members.find((o) => !o.symbol.paused)?.symbol.instance || members[0].symbol.instance
      const originals = members.filter((o) => o.symbol.instance === source)
      check(originals.length, 'Choose an existing symbol instance.')
      check(d.things.length + originals.length <= 1500, 'The active artboard is full.')
      const items = B.copy(originals)
      const box = G.box(items),
        scale = number(a.scale ?? 1, 0.001, 100)
      const x = number(a.x ?? (d.w - box.w * scale) / 2),
        y = number(a.y ?? (d.h - box.h * scale) / 2)
      G.transform(items, structuredClone(items), box, scale, 0, [
        x + (box.w * scale) / 2,
        y + (box.h * scale) / 2,
      ])
      for (const o of items) {
        delete o.symbol.paused
        delete o.hidden
        delete o.locked
        if (a.local) o.symbol.local = scopes(a.local)
      }
      d.things.push(...items)
      return items
    }
    if (action === 'remove' || action === 'rename') {
      unlocked(members)
      for (const o of members)
        if (action === 'remove') delete o.symbol
        else o.symbol.name = name(a.name)
      return selected
    }
    check(
      selected.length && selected.every((o) => o.symbol && (!a.id || o.symbol.id === a.id)),
      'Select one or more linked objects.',
    )
    unlocked(selected)
    for (const o of selected) {
      if (action === 'detach') delete o.symbol
      else if (action === 'pause') o.symbol.paused = true
      else if (action === 'resume') delete o.symbol.paused
      else if (action === 'options') o.symbol.local = scopes(a.local)
      else if (action === 'pull' || action === 'push') {
        const peers = targets(d, o)
        check(peers.length, 'Create a second instance first.')
        for (const channel of scopes(
          a.channels,
          channels.filter((k) => uses(o, k)),
        )) {
          if (action === 'pull') {
            const source = peers.find(
              (v) => uses(v, channel) && (!a.instance || a.instance === v.symbol.instance),
            )
            if (source) transfer(source, o, channel)
          } else for (const v of peers) if (!v.locked && uses(v, channel)) transfer(o, v, channel)
        }
      } else throw Error('Choose a symbol action.')
    }
    return selected
  }
  function swatch(d, a, selected) {
    const list = d.swatches || [],
      all = B.items(d)
    const k = a.target ?? 'color'
    check(fields.includes(k), 'Choose color, stroke, end or shadow.')
    let source = list.find((s) => s.id === a.id)
    const action = a.action
    if (action === 'add') {
      check(list.length < 256 && !source, 'Choose a new ID and keep up to 256 named colors.')
      const value = paint(a.color || binding(selected[0] || {}, k))
      source = { id: id(a.id ?? uid()), name: name(a.name || 'Color ' + (list.length + 1)), color: value }
      d.swatches = [...list, source]
      if (!a.apply) return selected
    } else if (!['unlink', 'replace', 'sample'].includes(action))
      check(source, 'Choose an existing global color.')
    if (action === 'use' || action === 'unlink' || action === 'add') {
      check(selected.length, 'Select at least one layer first.')
      check(!selected.some((o) => o.locked), 'Unlock the selected layers first.')
      for (const o of selected) attach(o, k, action === 'unlink' ? null : source)
    } else if (action === 'update' || action === 'delete') {
      if (a.name != null) source.name = name(a.name)
      if (a.color != null) source.color = paint(a.color)
      for (const o of all)
        if (o.inks)
          for (const [key, v] of Object.entries(o.inks))
            if (v === source.id) {
              check(!o.locked, 'Unlock linked artwork before changing its global color.')
              attach(o, key, action === 'delete' ? null : source)
            }
      if (action === 'delete') {
        d.swatches = list.filter((s) => s.id !== source.id)
        if (!d.swatches.length) delete d.swatches
      }
    } else if (action === 'select')
      return d.things.filter((o) => Object.values(o.inks || {}).includes(source.id))
    else if (action === 'sample') {
      const used = new Set(list.map((s) => s.color))
      const inks = palette(a.all ? all : selected.length ? selected : d.things)
      for (const { color } of inks)
        if (list.length < 256 && !used.has(color)) {
          list.push({ id: uid(), name: 'Color ' + (list.length + 1), color })
          used.add(color)
        }
      check(list.length, 'No visible colors to sample.')
      d.swatches = list
    } else if (action === 'replace') {
      const old = paint(a.from),
        value = paint(a.color)
      const objects = a.all ? all : selected.length ? selected : d.things
      for (const o of objects) {
        if (o.locked) continue
        for (const [target, key] of paints(o)) if (target[key]?.toUpperCase() === old) target[key] = value
        if (o.inks)
          for (const [key, uid] of Object.entries(o.inks))
            if (binding(o, key)?.toUpperCase() !== list.find((s) => s.id === uid)?.color)
              attach(o, key, null)
      }
    } else throw Error('Choose a color action.')
    return selected
  }
  function paints(o) {
    const entries = []
    function record(target, keys) {
      if (!target) return
      for (const k of keys)
        if (typeof target[k] === 'string' && /^#[0-9a-f]{6}$/i.test(target[k])) entries.push([target, k])
    }
    record(o, ['color', 'stroke'])
    record(o.gradient, ['fill', 'end'])
    record(o.shadow, ['color'])
    for (const entry of [...(o.appearance?.paints || []), ...(o.appearance?.effects || [])]) {
      record(entry, ['color', 'background', 'light'])
      for (const stop of entry.stops || []) record(stop, [1])
      for (const node of entry.nodes || entry.sources || []) record(node, ['color'])
      record(entry.source, ['stroke'])
    }
    record(o.duplex, ['first', 'second'])
    for (const region of o.duplex?.details || []) record(region.values, ['color', 'rail', 'ink'])
    record(o.typeset, ['background', 'highlight', 'border', 'outline'])
    for (const entry of o.typeset?.marks || []) record(entry.style, ['color', 'highlight'])
    record(o.ribbon, ['fill'])
    for (const entry of [...(o.ribbon?.pins || []), ...(o.ribbon?.tracks || [])])
      record(entry, ['color', 'edge', 'detail'])
    for (const p of Object.values(o.parts || {})) record(p, ['fill', 'stroke', 'end', 'tint'])
    for (const p of o.vector?.paths || []) record(p, ['fill', 'stroke'])
    for (const p of o.vector?.layers || []) record(p, ['fill', 'stroke', 'color'])
    for (const s of o.trace?.segments || []) record(s, [0])
    if (o.table) {
      record(o.table, ['ink', 'paper', 'heading', 'headingInk', 'stripe', 'line', 'accent'])
      for (const v of Object.values(o.table.styles)) {
        record(v, ['fill', 'ink'])
        for (const k of ['top', 'right', 'bottom', 'left']) record(v[k], ['color'])
      }
      for (const rule of o.table.rules) record(rule, ['low', 'mid', 'high', 'color', 'ink'])
    }
    record(o.plane, ['side'])
    record(o.chart?.style, ['ink', 'paper', 'background', 'accent', 'gridColor'])
    for (const s of o.chart?.plot?.series || []) record(s, ['color'])
    return entries
  }
  function palette(items) {
    const result = new Map()
    for (const o of items)
      for (const [target, k] of paints(o)) {
        const value = target[k].toUpperCase()
        result.set(value, (result.get(value) || 0) + 1)
      }
    return [...result]
      .map(([color, count]) => ({ color, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 256)
  }
  return {
    validateLayer,
    validate,
    capture,
    sync,
    remap,
    summary,
    symbol,
    swatch,
    paints,
    palette,
    channels,
    uses,
    fields,
  }
})()
