// Master artwork is materialized as ordinary locked groups. A stored mapping
// keeps child IDs stable across edits, so a comment or connector can refer to
// a placed copy. The source remains an ordinary editable artboard.
const MasterPages = (() => {
  const B = Artboards,
    G = createGeometry(),
    T = LayerTree
  const uid = () => crypto.randomUUID()
  const ok = (v, m) => {
    if (!v) throw Error(m)
  }
  const title = (s) => {
    ok(
      typeof s === 'string' && s.trim() && s.trim().length <= 80,
      'Name each master with up to 80 characters.',
    )
    return s.trim()
  }
  const key = (id) => {
    ok(
      typeof id === 'string' &&
        /^[\w-]{1,80}$/.test(id) &&
        !['constructor', 'prototype', '__proto__'].includes(id),
      'Choose an existing master, board or layer ID.',
    )
    return id
  }
  const list = (a, n) => {
    ok(
      Array.isArray(a) && a.length <= n && new Set(a).size === a.length,
      'Choose distinct items within the page limit.',
    )
    return a.map(key)
  }
  const pairs = (a, n) => {
    ok(
      Array.isArray(a) && a.length <= n && a.every((v) => Array.isArray(v) && v.length === 2),
      'Check the master layer map.',
    )
    list(
      a.map((p) => p[0]),
      n,
    )
    list(
      a.map((p) => p[1]),
      n,
    )
    return a.map((p) => p.map(key))
  }
  const anchors = {
    tl: 'Top left',
    tc: 'Top center',
    tr: 'Top right',
    cl: 'Center left',
    cc: 'Center',
    cr: 'Center right',
    bl: 'Bottom left',
    bc: 'Bottom center',
    br: 'Bottom right',
  }
  const fits = {
    actual: 'Original size',
    contain: 'Fit artboard',
    cover: 'Fill artboard',
    width: 'Fit width',
    height: 'Fit height',
  }
  const defaults = { fit: 'actual', anchor: 'tl', place: 'back', dx: 0, dy: 0, hidden: false }
  const fields = Object.keys(defaults)
  function settings(raw) {
    ok(
      !raw ||
        (typeof raw === 'object' &&
          !Array.isArray(raw) &&
          Object.keys(raw).every((k) => fields.includes(k))),
      'Choose named master settings.',
    )
    const v = { ...defaults, ...raw }
    ok(
      typeof v.fit === 'string' &&
        Object.hasOwn(fits, v.fit) &&
        typeof v.anchor === 'string' &&
        Object.hasOwn(anchors, v.anchor) &&
        ['front', 'back'].includes(v.place),
      'Choose a fit, anchor and layer position.',
    )
    ok(
      typeof v.hidden === 'boolean' &&
        [v.dx, v.dy].every((x) => Number.isFinite(x) && Math.abs(x) <= 10000),
      'Enter horizontal and vertical offsets within ±10,000 px.',
    )
    return v
  }
  function lookup(d) {
    return new Map(B.records(d).map((p) => [p.id, p]))
  }
  function sources(p, m) {
    if (!m.ids) return p.things
    const wanted = new Set(m.ids)
    return p.things.filter((o) => wanted.has(o.id))
  }
  function checkSources(items) {
    const ids = new Set(items.map((o) => o.id))
    for (const o of items) {
      ok(!o.flow, 'Unlink text stories before using those text frames in a master.')
      ok(T.path(o).length < 24, 'Leave one level available for the master group.')
      ok(
        [o.from, o.to, ...(o.inset?.ids || []), ...(o.clips || []).map((v) => v.source)].every(
          (k) => !k || ids.has(k),
        ),
        'Include connected layers, live mask sources and inset originals in the master selection.',
      )
    }
  }
  function load(raw, d) {
    if (raw.masters == null) return
    ok(Array.isArray(raw.masters) && raw.masters.length <= 32, 'Keep up to 32 master layouts in a project.')
    const pages = lookup(d),
      ids = new Set(),
      origins = new Set(),
      used = new Set(),
      folders = new Set()
    const out = raw.masters.map((m) => {
      ok(m && typeof m === 'object' && pages.has(m.board), 'Choose the source artboard for each master.')
      const id = key(m.id)
      ok(!ids.has(id), 'Master IDs must be unique.')
      ids.add(id)
      origins.add(m.board)
      const def = { id, name: title(m.name), board: m.board, ...(m.ids ? { ids: list(m.ids, 1500) } : {}) }
      const items = sources(pages.get(m.board), def),
        members = new Set(items.map((o) => o.id))
      ok(!def.ids || def.ids.length === items.length, 'A layer in the master artwork is missing.')
      checkSources(items)
      ok(Array.isArray(m.targets) && m.targets.length <= 63, 'Choose up to 63 destination artboards.')
      const seen = new Set()
      def.targets = m.targets.map((t) => {
        ok(
          t && pages.has(t.board) && !seen.has(t.board) && !folders.has(t.group),
          'Choose separate destination pages and groups.',
        )
        seen.add(t.board)
        folders.add(t.group)
        const target = {
          board: t.board,
          group: key(t.group),
          settings: settings(t.settings),
          muted: list(t.muted || [], 1500),
          links: pairs(t.links, 1500),
          folders: pairs(t.folders || [], 36000),
        }
        const children = pages.get(t.board).things.filter((o) => o.group === t.group)
        const received = new Set(children.map((o) => o.id))
        ok(
          children.length === target.links.length &&
            children.length === items.length &&
            children.every((o) => T.path(o)[0].locked),
          'Keep master instances as locked groups, or detach them before editing.',
        )
        for (const [a, b] of target.links) {
          ok(
            members.has(a) && received.has(b) && !used.has(b),
            'A master link points outside its own group.',
          )
          used.add(b)
        }
        ok(
          target.muted.every((id) => members.has(id)),
          'Choose master layers to hide.',
        )
        return target
      })
      return def
    })
    for (const m of out)
      for (const t of m.targets)
        ok(!origins.has(t.board), 'A source artboard cannot inherit another master.')
    if (out.length) d.masters = out
  }
  function summary(d) {
    const pages = lookup(d)
    return (d.masters || []).map((m) => ({
      id: m.id,
      name: m.name,
      board: m.board,
      whole: !m.ids,
      ...(m.ids ? { ids: m.ids } : {}),
      count: sources(pages.get(m.board), m).length,
      targets: m.targets.map(({ board, group, settings, muted, links }) => ({
        board,
        group,
        settings,
        muted,
        count: links.length,
      })),
    }))
  }
  function locate(d, id = B.active(d)) {
    const map = new Map()
    for (const m of d.masters || [])
      for (const t of m.targets)
        if (t.board === id) {
          map.set(t.group, { m, t })
          for (const [a, b] of t.links) map.set(b, { m, t, source: a })
        }
    return map
  }
  function release(page, instance, remove = false) {
    const members = new Set(instance.links.map((v) => v[1]))
    const prior = page.things
    if (remove) {
      page.things = prior.filter((o) => !members.has(o.id) || o.group !== instance.group)
      Insets.preserve(page.things, prior)
      LayerClips.releaseMissing(page.things)
      G.connect(page.things)
    } else {
      for (const o of page.things)
        if (members.has(o.id) && o.group === instance.group) T.put(o, T.path(o).slice(1))
    }
  }
  function position(source, page, a) {
    const w = page.w / source.w,
      h = page.h / source.h
    const ratio = { actual: 1, contain: Math.min(w, h), cover: Math.max(w, h), width: w, height: h }[a.fit]
    const x = (page.w - source.w * ratio) * { l: 0, c: 0.5, r: 1 }[a.anchor[1]] + a.dx
    const y = (page.h - source.h * ratio) * { t: 0, c: 0.5, b: 1 }[a.anchor[0]] + a.dy
    return { ratio, x, y }
  }
  function build(m, t, page, src, items) {
    const a = t.settings,
      prior = new Map(t.links),
      folders = new Map(t.folders),
      known = new Map()
    const ids = new Map(items.map((o) => [o.id, prior.get(o.id) || uid()]))
    const muted = new Set(t.muted.filter((id) => ids.has(id)))
    const copies = items.map((o) => {
      // Surfaces remain as displayed pixels. The editable image stack lives
      // on the source board only. Styles and worksheet fields stay live.
      const { imageLab, pins, symbol, ...plain } = o
      const v = structuredClone(plain)
      v.id = ids.get(o.id)
      if (v.route?.branch) BranchArrows.remap(v, ids)
      for (const k of ['from', 'to']) if (o[k]) v[k] = ids.get(o[k])
      const nodes = T.path(o).map((g) => {
        if (!known.has(g.id)) known.set(g.id, folders.get(g.id) || uid())
        return { ...g, id: known.get(g.id) }
      })
      T.put(v, [
        { id: t.group, name: 'Master · ' + m.name, locked: true, ...(a.hidden ? { hidden: true } : {}) },
        ...nodes,
      ])
      if (muted.has(o.id)) T.flag(v, 'hidden', true)
      return v
    })
    t.links = [...ids]
    t.folders = [...known]
    t.muted = [...muted]
    Insets.remap(copies, ids)
    LayerClips.remap(copies, ids)
    TextWrap.remap(copies, ids)
    TextPins.remap(copies, ids)
    // Master layers are already live projections of the source artboard.
    for (const o of copies) delete o.sequence
    const { ratio, x, y } = position(src, page, a)
    if (ratio !== 1 || x || y)
      G.transform(copies, items, { x: 0, y: 0, w: src.w, h: src.h }, ratio, 0, [
        (src.w * ratio) / 2 + x,
        (src.h * ratio) / 2 + y,
      ])
    for (const v of copies)
      ok(
        v.w <= 50000 && v.h <= 50000 && Math.max(Math.abs(v.x), Math.abs(v.y)) <= 50000,
        'Reduce the scale or offsets on the master.',
      )
    return copies
  }
  function commit(d, pages, masters) {
    const next = B.combine(d, [...pages.values()], B.active(d))
    if (!d.artboards) {
      d.things = next.things
    } else {
      d.things = next.things
      d.artboards = next.artboards
    }
    if (masters.length) d.masters = masters
    else delete d.masters
  }
  function prepare(d) {
    return new Map(B.records(d).map((p) => [p.id, { ...p, things: p.things.slice() }]))
  }
  function sync(d, force = false) {
    if (!d.masters?.length) return
    const pages = prepare(d),
      defs = structuredClone(d.masters),
      masters = []
    const origins = new Set(defs.map((m) => m.board))
    const result = new Map(),
      layers = new Map(),
      count = { size: 0 }
    for (const m of defs) {
      const src = pages.get(m.board)
      if (!src) {
        for (const target of m.targets)
          if (pages.has(target.board)) release(pages.get(target.board), target)
        continue
      }
      const items = sources(src, m)
      checkSources(items)
      if (m.ids) m.ids = items.map((o) => o.id)
      masters.push(m)
      const targets = []
      const size = items.reduce((b, o) => b + (o.src?.length || 0) + (o.d?.length || 0), 0)
      for (const t of m.targets) {
        const p = pages.get(t.board)
        if (!p) continue
        ok(!origins.has(t.board), 'A source artboard cannot also inherit a master.')
        const existing = p.things.find((o) => o.group === t.group)
        if (existing && !force && !T.path(existing)[0].locked) {
          release(p, t)
          continue
        }
        if (existing && !force) t.settings.hidden = !!T.path(existing)[0].hidden
        count.size += size
        ok(count.size <= 160 * 1024 * 1024, 'Choose fewer pages or smaller images for master artwork.')
        const old = layers.get(t.board) || new Set()
        for (const [, id] of t.links) old.add(id)
        layers.set(t.board, old)
        const r = result.get(t.board) || { front: [], back: [] }
        r[t.settings.place].push(...build(m, t, p, src, items))
        result.set(t.board, r)
        targets.push(t)
      }
      m.targets = targets
    }
    let total = 0
    for (const p of pages.values()) {
      const r = result.get(p.id)
      if (r) {
        const old = layers.get(p.id),
          prior = p.things
        p.things = [...r.back, ...p.things.filter((o) => !old.has(o.id)), ...r.front]
        Insets.preserve(p.things, prior)
        LayerClips.releaseMissing(p.things)
        G.connect(p.things)
      }
      ok(p.things.length <= 1500, 'The master would exceed 1,500 layers on ' + p.name + '.')
      total += p.things.length
    }
    ok(total <= 12000, 'Use up to 12,000 layers across master layouts and artboards.')
    commit(d, pages, masters)
  }

  // When a board is duplicated the layer tree has already allocated fresh
  // IDs. Link those new copies instead of stacking another set over them.
  function duplicated(d, source, next) {
    if (!d.masters?.length) return
    const map = new Map(),
      groups = new Map()
    source.things.forEach((v, i) => {
      const other = next.things[i]
      map.set(v.id, other.id)
      T.path(v).forEach((g, j) => groups.set(g.id, T.path(other)[j].id))
    })
    d.masters = structuredClone(d.masters)
    for (const m of d.masters) {
      const t = m.targets.find((v) => v.board === source.id)
      if (!t) continue
      m.targets.push({
        ...structuredClone(t),
        board: next.id,
        group: groups.get(t.group) || uid(),
        links: t.links.map(([from, to]) => [from, map.get(to)]),
        folders: t.folders.filter(([, to]) => groups.has(to)).map(([from, to]) => [from, groups.get(to)]),
      })
    }
  }
  const actions = [
    'create',
    'rename',
    'redefine',
    'apply',
    'hide',
    'show',
    'omit',
    'restore',
    'detach',
    'remove',
    'delete',
    'refresh',
  ]
  function act(d, a, items = []) {
    const { action, id } = a
    if (a.whole != null) ok(typeof a.whole === 'boolean', 'Choose whether to use the whole board.')
    ok(actions.includes(action), 'Choose a master layout action.')
    const pages = prepare(d),
      defs = structuredClone(d.masters || [])
    const current = B.active(d)
    let m = defs.find((v) => v.id === id)
    if (action === 'create') {
      ok(!m && defs.length < 32, 'Use a unique master ID and keep up to 32 layouts.')
      ok(
        !defs.some((s) => s.targets.some((t) => t.board === current)),
        'Detach the masters from this page before making it a source.',
      )
      m = {
        id: key(id || uid()),
        board: current,
        name: title(a.name || 'Layout ' + (defs.length + 1)),
        targets: [],
      }
      defs.push(m)
    }
    ok(m, 'Choose an existing master ID.')
    if (action === 'create' || action === 'redefine') {
      ok(m.board === current, 'Switch to the source board to change its artwork.')
      if (a.whole || (!items.length && a.whole == null)) delete m.ids
      else {
        ok(items.length > 0, 'Choose one or more template layers.')
        m.ids = items.map((o) => o.id)
      }
      const selected = sources(pages.get(current), m)
      ok(selected.length, 'Add artwork on the source page first.')
      checkSources(selected)
    }
    if (action === 'delete') {
      for (const t of m.targets) release(pages.get(t.board), t)
      defs.splice(defs.indexOf(m), 1)
    } else if (action === 'rename') m.name = title(a.name)
    else if (!['redefine', 'refresh'].includes(action)) {
      const selected = list(a.boards ?? (action === 'create' ? [] : [current]), 63)
      ok(action === 'create' || selected.length, 'Choose one or more destination artboards.')
      for (const board of selected) {
        const page = pages.get(board)
        ok(
          page && !defs.some((v) => v.board === board),
          'Choose a destination that is not a master source.',
        )
        let slot = m.targets.find((t) => t.board === board)
        if (action === 'apply' || action === 'create') {
          if (!slot) {
            slot = { board, group: uid(), links: [], folders: [], settings: {}, muted: [] }
            m.targets.push(slot)
          }
          slot.settings = settings({ ...slot.settings, ...a.values })
        } else {
          ok(slot, 'Apply this master to ' + page.name + ' first.')
          if (action === 'hide' || action === 'show') slot.settings.hidden = action === 'hide'
          if (action === 'omit' || action === 'restore') {
            const keys = list(a.layers || [], 1500)
            ok(
              keys.length && keys.every((k) => slot.links.some((p) => p[0] === k)),
              'Choose source layer IDs from this master.',
            )
            slot.muted =
              action === 'omit'
                ? [...new Set([...slot.muted, ...keys])]
                : slot.muted.filter((k) => !keys.includes(k))
          }
          if (action === 'remove' || action === 'detach') {
            release(page, slot, action === 'remove')
            m.targets.splice(m.targets.indexOf(slot), 1)
          }
        }
      }
    }
    commit(d, pages, defs)
    sync(d, true)
    return m.id
  }
  function guide() {
    return {
      actions,
      defaults,
      anchors,
      fits,
      notes: [
        'One-way layout inheritance. Use create on an ordinary source board. Supply selected layer ids, or whole:true for the complete board including later additions. Pass optional destination boards. Source boards cannot inherit another layout.',
        'Use apply with a master id, boards and values. Native positions are relative to the source artboard. Choose fit, anchor, place (front or back), dx, dy and hidden. Applied layers are locked together. Edit the source normally. Page fields resolve on each destination.',
        'Use hide and show for whole placements or omit and restore with layers (source layer IDs) to control individual layers. Use redefine on the original artboard to change its member set.',
        'detach keeps independent copies. remove removes the placed artwork on the specified boards. delete removes the master definition but keeps independent copies on every board. refresh rebuilds its placements. inspect_figure lists available masters.',
      ],
    }
  }
  return {
    settings,
    fields,
    fits,
    anchors,
    defaults,
    actions,
    sources,
    load,
    summary,
    locate,
    act,
    sync,
    duplicated,
    guide,
  }
})()
