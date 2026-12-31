// Optional visual groups in a structure illustration. This is a drawing reader.
// Only explicit links are drawn. No proximity-based chemistry or source units.
const ProteinComponents = (() => {
  const maxGroups = 512,
    maxPoints = 2048,
    maxLines = 4096
  const looks = {
    ball: 'Ball and stick',
    beads: 'Spheres',
    sticks: 'Sticks',
    dot: 'One marker',
    ring: 'Ring',
  }
  const elementColors = {
    C: '#4b536b',
    N: '#386ecb',
    O: '#e65d50',
    S: '#ecb32d',
    P: '#db8830',
    CL: '#45a45d',
    BR: '#9a5240',
    I: '#9051bf',
    F: '#69ab69',
    B: '#ce7386',
  }
  const name = /^[A-Z0-9][A-Z0-9_+-]{0,11}$/
  const element = /^[A-Z]{1,2}$/
  const water = new Set(['HOH', 'DOD', 'WAT', 'H2O'])
  const kind = (c) => (water.has(c.code) ? 'water' : c.elements.length === 1 ? 'single' : 'group')
  const check = (v, msg = 'Check the component drawing.') => {
    if (!v) throw Error(msg)
  }
  const bound = (x, lo, hi) => {
    check(Number.isFinite(x) && x >= lo && x <= hi)
    return x
  }
  const int = (x, lo, hi) => {
    check(Number.isInteger(x))
    return bound(x, lo, hi)
  }
  const hex = (x) => {
    check(typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x), 'Choose a six-digit component color.')
    return x.toLowerCase()
  }
  const round = (n) => Math.round(n * 100) / 100
  const clean = (s, n = 32) => (typeof s === 'string' && s.length <= n ? s.trim() : '')
  // A bounded work list isolates very large solvent tables. Give non-solvent
  // groups first choice of space in the picker, regardless of record order.
  function collect() {
    const groups = new Map(),
      serials = new Map(),
      links = new Map()
    let ignored = false,
      n = 0,
      nw = 0,
      nl = 0,
      ng = 0,
      work = 0
    const atom = ({ code, chain, id, scope = '', label, serial, symbol, point }) => {
      code = clean(code, 12).toUpperCase()
      symbol = clean(symbol, 2).toUpperCase()
      label = clean(label)
      if (!name.test(code) || !element.test(symbol) || ['H', 'D', 'T'].includes(symbol) || !label) return
      chain = clean(chain, 24).replace(/[^a-zA-Z0-9._:+-]/g, '_') || '_'
      const key = JSON.stringify([scope, code, chain, clean(id)])
      let group = groups.get(key)
      if (!group) {
        if (water.has(code) ? nw >= maxGroups : ng >= maxGroups) {
          ignored = true
          return
        }
        if (water.has(code)) nw++
        else ng++
        group = { code, chain, points: [], elements: [], bonds: [], names: new Map(), pairs: new Set() }
        groups.set(key, group)
      }
      if (group.names.has(label) || group.skip) return
      const i = group.points.length
      if (i >= 512 || n >= 32768) {
        group.skip = true
        ignored = true
        return
      }
      n++
      group.names.set(label, i)
      group.points.push(point)
      group.elements.push(symbol)
      if (serial) serials.set(serial, { group, i })
    }
    function pair(group, i, j) {
      if (!Number.isInteger(i) || !Number.isInteger(j) || i === j) return
      if (j < i) [i, j] = [j, i]
      if (group.pairs.has(i * 512 + j)) return
      if (group.bonds.length >= 1024 || ++nl > 65536) {
        ignored = true
        group.skip = true
        return
      }
      group.pairs.add(i * 512 + j)
      group.bonds.push([i, j])
    }
    function link(a, b) {
      const first = serials.get(a),
        second = serials.get(b)
      if (first && second && first.group === second.group) pair(first.group, first.i, second.i)
    }
    function template(code, left, right) {
      code = clean(code, 12).toUpperCase()
      if (!name.test(code) || !clean(left) || !clean(right)) return
      if (links.size >= 4096 && !links.has(code)) {
        ignored = true
        return
      }
      if (!links.has(code)) links.set(code, [])
      if (links.get(code).length < 1024 && ++work <= 65536) links.get(code).push([left, right])
      else ignored = true
    }
    function finish() {
      const components = []
      for (const group of [...groups.values()].sort(
        (a, b) => Number(water.has(a.code)) - Number(water.has(b.code)),
      )) {
        if (components.length >= maxGroups) {
          ignored = true
          break
        }
        if (group.skip) continue
        const { code, chain, elements, points, names, bonds } = group
        for (const [a, b] of links.get(code) || []) pair(group, names.get(a), names.get(b))
        if (!group.skip && elements.length)
          components.push({ id: components.length + 1, code, chain, elements, points, bonds })
      }
      return { ...(components.length ? { components } : {}), ...(ignored ? { componentLimit: true } : {}) }
    }
    return { atom, link, template, finish }
  }
  function summary(input) {
    return {
      ...(input.components?.length
        ? {
            components: input.components.map((c) => ({
              id: c.id,
              code: c.code,
              chain: c.chain,
              kind: kind(c),
              points: c.elements.length,
              links: c.bonds.length,
            })),
          }
        : {}),
      ...(input.componentLimit ? { componentLimit: true } : {}),
    }
  }
  function select(parsed, ids = []) {
    check(
      Array.isArray(ids) && ids.length <= maxGroups && new Set(ids).size === ids.length,
      'Choose individual component numbers once, up to 512.',
    )
    const selected = new Set(ids)
    const groups = (parsed.components || []).filter((g) => selected.has(g.id))
    check(groups.length === ids.length, 'Choose components listed for this model.')
    check(
      groups.reduce((a, g) => a + g.points.length, 0) <= maxPoints &&
        groups.reduce((a, g) => a + g.bonds.length, 0) <= maxLines,
      'Include fewer components. One drawing can have up to 2,048 extra points and 4,096 links.',
    )
    return groups
  }
  function normalize(groups, pack) {
    return groups.length
      ? {
          components: groups.map(({ id, code, chain, elements, points, bonds }) => ({
            id,
            code,
            chain,
            elements: elements.slice(),
            xyz: points.flatMap(pack),
            bonds: bonds.map((b) => b.slice()),
          })),
        }
      : {}
  }
  function validate(groups) {
    if (groups == null) return {}
    check(Array.isArray(groups) && groups.length <= maxGroups)
    let count = 0,
      lineCount = 0
    const seen = new Set()
    return {
      components: groups.map((g) => {
        const id = int(g?.id, 1, maxGroups)
        check(!seen.has(id))
        seen.add(id)
        const { code, chain, elements, xyz, bonds } = g
        check(
          typeof code === 'string' &&
            name.test(code) &&
            typeof chain === 'string' &&
            /^[a-zA-Z0-9._:+-]{1,24}$/.test(chain),
        )
        check(
          Array.isArray(elements) &&
            elements.length >= 1 &&
            elements.length <= 512 &&
            (count += elements.length) <= maxPoints,
        )
        check(
          Array.isArray(xyz) &&
            xyz.length === 3 * elements.length &&
            Array.isArray(bonds) &&
            (lineCount += bonds.length) <= maxLines,
        )
        check(elements.every((e) => typeof e === 'string' && element.test(e)))
        return {
          id,
          code,
          chain,
          elements: elements.slice(),
          xyz: xyz.map((n) => int(n, -1023, 1023)),
          bonds: bonds.map((b) => {
            check(Array.isArray(b) && b.length === 2 && b[0] !== b[1])
            return b.map((n) => int(n, 0, elements.length - 1))
          }),
        }
      }),
    }
  }
  function overrides(v, d) {
    check(Array.isArray(v) && v.length <= maxGroups)
    const ids = d ? new Set(d.components?.map((g) => g.id)) : null,
      seen = new Set()
    return v.map((t) => {
      const id = int(t?.id, 1, maxGroups)
      check(!seen.has(id) && (!ids || ids.has(id)), 'Choose an included component once.')
      seen.add(id)
      check(
        Object.keys(t).every((k) => ['id', 'style', 'size', 'color', 'hidden'].includes(k)),
        'Check the component style settings.',
      )
      const result = { id }
      if (t.style != null) {
        check(typeof t.style === 'string' && Object.hasOwn(looks, t.style))
        result.style = t.style
      }
      if (t.size != null) result.size = bound(t.size, 0.2, 3)
      if (t.color != null) result.color = hex(t.color)
      if (t.hidden != null) {
        check(typeof t.hidden === 'boolean')
        if (t.hidden) result.hidden = true
      }
      return result
    })
  }
  function defaults(c) {
    const type = kind(c)
    return {
      style: type === 'water' ? 'dot' : type === 'single' ? 'beads' : c.bonds.length ? 'ball' : 'beads',
      size: 1,
      color: type === 'water' ? '#3fa8ce' : type === 'single' ? '#d5882b' : '#df7b30',
    }
  }
  function scene(d, v, rotate, grow) {
    const settings = new Map((v.components || []).map((t) => [t.id, t]))
    const items = []
    let extent = 0
    for (const c of d.components || []) {
      const ink = settings.get(c.id) || {}
      if (ink.hidden) continue
      const { style, size, color } = { ...defaults(c), ...ink }
      const points = c.elements.map((e, i) => rotate(...c.xyz.slice(i * 3, i * 3 + 3)))
      const single = kind(c) === 'single',
        solvent = kind(c) === 'water'
      const radius =
        (solvent
          ? 2.3
          : single
            ? 5.4
            : style === 'dot' || style === 'ring'
              ? 6
              : style === 'beads'
                ? 4.4
                : style === 'sticks'
                  ? 1.25
                  : 2.4) * size
      extent = Math.max(extent, radius * 1.35 + 2)
      if (style === 'dot' || style === 'ring') {
        const center = [0, 1, 2].map((j) => points.reduce((s, p) => s + p[j], 0) / points.length)
        grow(center)
        items.push({ component: c.id, shape: style, color, radius, p: center, depth: center[2] })
        continue
      }
      const colors = c.elements.map(
        (e) => ink.color || (single || solvent ? color : elementColors[e]) || color,
      )
      if (style === 'ball' || style === 'sticks')
        for (const [i, j] of c.bonds) {
          const p = points[i],
            q = points[j]
          const mid = p.map((t, i) => (t + q[i]) / 2)
          const r = style === 'ball' ? radius * 0.41 : radius
          for (const k of [i, j])
            items.push({
              shape: 'link',
              color: colors[k],
              radius: r,
              p: points[k],
              q: mid,
              depth: (points[k][2] + mid[2]) / 2,
            })
        }
      points.forEach((p, i) => {
        grow(p)
        items.push({
          component: c.id,
          shape: style === 'sticks' ? 'dot' : 'ball',
          color: colors[i],
          radius,
          p,
          depth: p[2],
        })
      })
    }
    function place(map, depths, lo, hi, hits, behind) {
      if (!items.length) return {}
      const marks = []
      let i = 0
      for (const { component, shape, color, radius, p, q, depth } of items.sort(
        (a, b) => a.depth - b.depth,
      )) {
        const f = (depth - lo) / Math.max(1, hi - lo)
        if (f < v.far || f > v.near) continue
        if (v.componentLayer === 'depth') while (i < depths.length && depths[i] <= depth) i++
        else i = depths.length
        const [x, y] = map(p)
        const hidden = behind && v.componentLayer === 'depth' && behind(x, y, depth)
        if (hits && component && !hidden) hits.push({ component, x, y, radius })
        marks.push([
          hidden ? Math.min(depths.length - 1, i) : i,
          shape,
          color,
          round(radius),
          x,
          y,
          ...(q ? map(q) : []),
        ])
      }
      return marks.length ? { marks } : {}
    }
    return { extent, place }
  }
  function validateMarks(rows, count) {
    if (rows == null) return {}
    check(Array.isArray(rows) && rows.length <= maxLines * 2 + maxPoints)
    return {
      marks: rows.map((row) => {
        check(Array.isArray(row) && row.length === (row[1] === 'link' ? 8 : 6))
        const [i, shape, col, r, ...coords] = row
        check(['link', 'ball', 'dot', 'ring'].includes(shape))
        return [
          int(i, 0, count),
          shape,
          hex(col),
          bound(r, 0.1, 18),
          ...coords.map((x) => bound(x, 0, 256)),
        ]
      }),
    }
  }
  function paint({ marks, edge, ink, light }, shade) {
    const inserts = []
    for (const [i, shape, color, r, x, y, u, v] of marks || []) {
      const ring = shape === 'ring',
        border = round(Math.min(r * 0.42, edge * 2.7))
      const circle = (cx, cy, radius, fill, stroke = '', w = 0) =>
        '<circle cx="' +
        round(cx) +
        '" cy="' +
        round(cy) +
        '" r="' +
        round(radius) +
        '" fill="' +
        fill +
        '"' +
        (w > 0 ? ' stroke="' + stroke + '" stroke-width="' + round(w) + '"' : '') +
        '/>'
      let body = ''
      if (shape === 'link') {
        const path = (c, w) =>
          '<path d="M' +
          x +
          ' ' +
          y +
          'L' +
          u +
          ' ' +
          v +
          '" stroke="' +
          c +
          '" stroke-width="' +
          round(w) +
          '"/>'
        if (border) body += path(ink, r * 2 + border)
        body += path(color, r * 2)
      } else {
        body += circle(
          x,
          y,
          r,
          ring ? 'none' : color,
          ring ? color : ink,
          ring ? Math.max(0.5, r * 0.31) : border,
        )
        if (shape === 'ball' && light > 0)
          body += circle(x - 0.3 * r, y - 0.33 * r, 0.35 * r, shade(color, light * 0.95))
      }
      inserts[i] = (inserts[i] || '') + body
    }
    return inserts
  }
  return {
    collect,
    summary,
    select,
    normalize,
    validate,
    overrides,
    scene,
    validateMarks,
    paint,
    looks,
    defaults,
    kind,
    maxGroups,
    maxPoints,
    maxLines,
  }
})()
