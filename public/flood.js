// Planar subdivision for the vector paint bucket. Split Béziers at junctions,
// walk directed half-edges and retain the original curved arcs in each fill.
const VectorFlood = (() => {
  const P = PathStudio
  const eps = 0.00001
  const near = (a, b) => a.getDistance(b) <= eps
  const check = (v, m = 'Check the fill settings.') => {
    if (!v) throw Error(m)
  }
  const integer = (n, max, min = 0) => {
    check(
      Number.isInteger(n) && n >= min && n <= max,
      'Choose a whole number from ' + min + ' to ' + max + '.',
    )
    return n
  }
  const range = (n, min, max) => {
    check(Number.isFinite(n) && n >= min && n <= max, 'Choose a value from ' + min + ' to ' + max + '.')
    return n
  }
  const point = (p) => [p.x, p.y]
  const names = 'regions points fill layers paints color colors gap minArea centerline merge under group'
  function settings(a = {}) {
    for (const k of ['centerline', 'merge', 'under', 'group'])
      if (a[k] != null) check(typeof a[k] === 'boolean', 'Choose true or false for ' + k + '.')
    return {
      gap: range(a.gap ?? 0, 0, 100),
      minArea: range(a.minArea ?? 0.05, 0, 1e6),
      centerline: a.centerline !== false,
      merge: a.merge !== false,
      under: !!a.under,
      group: !!a.group,
    }
  }
  function source(o, options) {
    check(P.shape(o), 'Choose shapes, curves, ink or ordinary lines first.')
    return options.centerline && InkStudio.shape(o) ? InkStudio.spine(o) : P.from(o)
  }
  function input(items, options) {
    check(items.length > 0 && items.length <= 200, 'Choose between 1 and 200 boundary layers.')
    const l = []
    let n = 0
    for (const o of items) {
      for (const path of P.paths(source(o, options))) {
        if (path.length > eps && path.curves.length) l.push({ path, id: o.id })
        n += path.curves.length
        check(
          n <= 3000 && l.length <= 400,
          'Simplify the boundaries to at most 3,000 curves and 400 contours.',
        )
      }
    }
    check(l.length, 'Choose a non-empty outline.')
    return l
  }
  // Join a free end to its closest boundary. No source path is actually changed.
  // Project onto the real curves rather than linking to the nearest sampled node.
  function bridges(paths, gap) {
    if (!gap) return []
    const C = P.scope(),
      out = []
    const endpoints = paths
      .filter((o) => !o.path.closed)
      .flatMap(({ path }) => [
        { path, p: path.firstSegment.point, at: 0 },
        { path, p: path.lastSegment.point, at: path.length },
      ])
    check(
      endpoints.length * paths.reduce((sum, o) => sum + o.path.curves.length, 0) <= 1200000,
      'Reduce the number of open boundaries or switch off gap closing.',
    )
    for (const { path, p, at } of endpoints) {
      let best = gap + eps,
        target = null
      const accept = (v) => {
        const d = p.getDistance(v)
        if (d < best) {
          best = d
          target = v
        }
      }
      if (path.length > 2 * gap) accept(at === 0 ? path.lastSegment.point : path.firstSegment.point)
      for (const candidate of paths) {
        const b = candidate.path.bounds
        if (p.x < b.left - best || p.y < b.top - best || p.x > b.right + best || p.y > b.bottom + best)
          continue
        if (candidate.path !== path) accept(candidate.path.getNearestPoint(p))
        else
          for (const c of path.curves) {
            const q = c.getNearestLocation(p)
            if (q && Math.abs(q.offset - at) > Math.max(gap * 1.1, eps)) accept(q.point)
          }
        if (best <= eps) break
      }
      if (!target || best <= eps) continue
      if (out.some((o) => near(o.path.firstSegment.point, target) && near(o.path.lastSegment.point, p)))
        continue
      out.push({ path: new C.Path.Line({ from: p, to: target, insert: false }), id: null })
    }
    return out
  }
  function split(paths) {
    const times = new Map()
    for (const { path } of paths) for (const c of path.curves) times.set(c, [0, 1])
    let hits = 0
    const add = (location) => {
      const list = times.get(location?.curve)
      if (list && Number.isFinite(location.time)) list.push(location.time)
    }
    for (const [i, { path }] of paths.entries()) {
      for (let j = i; j < paths.length; j++) {
        const q = paths[j].path
        if (i !== j && !path.bounds.expand(eps).intersects(q.bounds)) continue
        if (i === j && path.curves.length === 1 && path.curves[0].isStraight()) continue
        const intersections = path.getIntersections(q)
        hits += intersections.length
        check(hits <= 12000, 'Too many crossings. Select a smaller area.')
        for (const hit of intersections) {
          add(hit)
          add(hit.intersection)
        }
      }
    }
    return times
  }
  function graph(paths, times) {
    const C = P.scope(),
      grid = new Map(),
      vertices = [],
      edges = [],
      seen = new Set()
    const key = (x, y) => x + ':' + y
    function vertex(p) {
      const x = Math.round(p.x / eps),
        y = Math.round(p.y / eps)
      for (let i = x - 1; i <= x + 1; i++)
        for (let j = y - 1; j <= y + 1; j++) {
          const v = grid.get(key(i, j))
          if (v && near(v.point, p)) return v
        }
      const v = { point: p.clone(), id: vertices.length, out: [], number: -1 }
      grid.set(key(x, y), v)
      vertices.push(v)
      return v
    }
    function connect(u, v, a, b, straight, id) {
      const tangent = (start, end, p, q) => {
        const d = end.point.subtract(start.point)
        const t = 0.00001
        const r = straight
          ? d
          : p
              .multiply(3 * (1 - t) * (1 - t))
              .add(q.add(d).multiply(3 * t * (1 - t)))
              .add(d.multiply(t * t))
        const value = Math.atan2(r.y, r.x)
        return value < 0 ? value + 2 * Math.PI : value
      }
      const forward = { from: u, to: v, a, b, source: id, angle: tangent(u, v, a, b) }
      const backward = { from: v, to: u, a: b, b: a, source: id, angle: tangent(v, u, b, a), twin: forward }
      forward.twin = backward
      u.out.push(forward)
      v.out.push(backward)
      edges.push(forward, backward)
    }
    const snap = (n) => Math.round(n / eps)
    for (const { path, id } of paths)
      for (const curve of path.curves) {
        const list = times.get(curve).sort((a, b) => a - b)
        for (let i = 1; i < list.length; i++) {
          if (list[i] - list[i - 1] < 1e-10) continue
          const c = curve.getPart(list[i - 1], list[i])
          if (c.length <= eps) continue
          const u = vertex(c.point1),
            v = vertex(c.point2)
          const straight = c.isStraight()
          if (straight && u === v) continue
          const m = c.getPointAtTime(0.5)
          const id0 =
            (u.id < v.id ? u.id + ':' + v.id : v.id + ':' + u.id) +
            (straight ? '' : ':' + snap(m.x) + ':' + snap(m.y) + ':' + snap(c.length))
          if (seen.has(id0)) continue
          seen.add(id0)
          const zero = new C.Point(0, 0)
          connect(
            u,
            v,
            straight ? zero : c.handle1.clone(),
            straight ? zero : c.handle2.clone(),
            straight,
            id,
          )
          check(edges.length <= 32000, 'Simplify this drawing before filling it.')
        }
      }
    // Ignore bridges, including strokes which join two unrelated loops.
    // Iterative low-link search avoids recursion on long pencil strokes.
    let tick = 0
    for (const root of vertices) {
      if (root.number >= 0) continue
      root.number = root.low = tick++
      const stack = [{ v: root, i: 0 }]
      while (stack.length) {
        const entry = stack.at(-1),
          v = entry.v
        if (entry.i < v.out.length) {
          const e = v.out[entry.i++]
          if (e === entry.arrive?.twin) continue
          if (e.to.number < 0) {
            e.to.low = e.to.number = tick++
            stack.push({ v: e.to, i: 0, arrive: e })
          } else v.low = Math.min(v.low, e.to.number)
        } else {
          stack.pop()
          const e = entry.arrive
          if (!e) continue
          if (v.low > e.from.number) e.skip = e.twin.skip = true
          e.from.low = Math.min(e.from.low, v.low)
        }
      }
    }
    for (const v of vertices) {
      v.out = v.out.filter((e) => !e.skip).sort((a, b) => a.angle - b.angle)
      for (const [i, e] of v.out.entries()) e.index = i
    }
    let component = 0
    for (const v of vertices)
      if (v.component == null && v.out.length) {
        const queue = [v]
        v.component = component++
        for (const u of queue)
          for (const e of u.out)
            if (e.to.component == null) {
              e.to.component = v.component
              queue.push(e.to)
            }
      }
    return edges.filter((e) => !e.skip)
  }
  function trace(edges) {
    const C = P.scope(),
      available = new Set(edges),
      seen = new Set(),
      rings = []
    for (const first of edges) {
      if (seen.has(first)) continue
      let e = first
      const list = []
      do {
        check(!seen.has(e), 'These boundaries are ambiguous. Try a smaller gap.')
        seen.add(e)
        list.push(e)
        const v = e.to,
          n = v.out.length,
          i = e.twin.index
        let j = 1
        while (j <= n && !available.has(v.out[(i - j + n) % n])) j++
        check(j <= n, 'An open edge could not be followed.')
        e = v.out[(i - j + n) % n]
      } while (e !== first)
      const segments = list.map(
        (e, i) => new C.Segment(e.from.point, list[(i + list.length - 1) % list.length].b, e.a),
      )
      const path = new C.Path({ segments, closed: true, insert: false })
      if (Math.abs(path.area) > 1e-7) rings.push({ path, edges: list, component: first.from.component })
      check(rings.length <= 2400, 'Simplify the selection to fewer closed regions.')
    }
    return rings
  }
  function join(paths) {
    const C = P.scope()
    check(paths.length, 'Choose at least one fillable region.')
    const p =
      paths.length === 1
        ? paths[0].clone({ insert: false })
        : new C.CompoundPath({ children: paths.map((o) => o.clone({ insert: false })), insert: false })
    p.fillRule = 'evenodd'
    return p
  }
  function inside(path) {
    const b = path.bounds
    const contains = (v) => v && path.contains(v) && path.getNearestPoint(v).getDistance(v) > eps * 2
    if (contains(b.center)) return point(b.center)
    const v = path.interiorPoint
    if (contains(v)) return point(v)
    // Paper may return a point exactly on a hole. Prefer the longest
    // unambiguous horizontal interval for picking and label placement.
    const C = P.scope()
    for (const f of [0.5, 0.3, 0.7]) {
      const y = b.top + b.height * f
      const line = new C.Path.Line({ from: [b.left - 1, y], to: [b.right + 1, y], insert: false })
      const cuts = path
        .getIntersections(line)
        .map((x) => x.point.x)
        .sort((a, b) => a - b)
      const pairs = cuts
        .slice(1)
        .map((right, i) => [cuts[i], right])
        .sort((a, b) => b[1] - b[0] - (a[1] - a[0]))
      for (const [x0, x1] of pairs.slice(0, 20)) {
        const q = new C.Point((x0 + x1) / 2, y)
        if (contains(q)) return point(q)
      }
    }
    for (const c of P.paths(path)[0].curves) {
      const q = c.getPointAtTime(0.5),
        n = c.getNormalAtTime(0.5)
      if (!q || !n) continue
      for (const step of [0.05, 0.001, 0.0001]) {
        for (const sign of [-1, 1]) {
          const x = q.add(n.multiply(step * sign))
          if (contains(x)) return point(x)
        }
      }
    }
    return null
  }
  function solve(items, a = {}) {
    const options = settings(a)
    const l = input(items, options),
      gaps = bridges(l, options.gap)
    const all = [...l, ...gaps]
    const edges = graph(all, split(all)),
      rings = trace(edges)
    const faces = rings.filter((r) => r.path.area > 0).map((r) => ({ ...r, holes: [] }))
    check(faces.length <= 1000, 'Choose up to 1,000 fillable regions at once.')
    for (const outer of rings.filter((r) => r.path.area < 0)) {
      // Disconnected loops wholly within another face are its holes. Use a
      // point on the child boundary, never its center (which may be nested).
      const point = outer.edges[0].from.point
      let parent = null
      for (const f of faces) {
        if (
          f.component === outer.component ||
          f.path.area <= -outer.path.area ||
          !f.path.bounds.contains(point)
        )
          continue
        if ((!parent || f.path.area < parent.path.area) && f.path.contains(point)) parent = f
      }
      if (parent) {
        parent.holes.push(outer.path)
        parent.edges.push(...outer.edges)
      }
    }
    const regions = []
    for (const face of faces) {
      const path = join([face.path, ...face.holes]),
        area = Math.abs(path.area)
      if (area < options.minArea) continue
      const { x, y, width: w, height: h } = path.bounds
      const pick = inside(path)
      if (!pick) continue
      regions.push({ path, area, x, y, w, h, point: pick, edges: face.edges, holes: face.holes.length })
    }
    regions.sort((a, b) => a.y - b.y || a.x - b.x || b.area - a.area)
    for (const [i, r] of regions.entries()) {
      r.index = i
      for (const e of r.edges) e.face = i
      r.d = r.path.getPathData(null, 6)
      r.sources = [...new Set(r.edges.map((e) => e.source).filter(Boolean))]
    }
    for (const r of regions)
      r.neighbors = [
        ...new Set(r.edges.map((e) => e.twin.face).filter((i) => i != null && i !== r.index)),
      ].sort((a, b) => a - b)
    const links = gaps.map(({ path: p }) => [point(p.firstSegment.point), point(p.lastSegment.point)])
    return { options, regions, links }
  }
  function at(result, xy) {
    check(Array.isArray(xy) && xy.length === 2, 'Use a coordinate pair in page pixels.')
    const [x, y] = xy.map((n) => range(n, -50000, 50000))
    const C = P.scope()
    for (const r of result.regions) {
      if (x < r.x - eps || y < r.y - eps || x > r.x + r.w + eps || y > r.y + r.h + eps) continue
      if (r.path.contains(new C.Point(x, y))) return r.index
    }
    return -1
  }
  function combined(result, ids) {
    const set = new Set(ids)
    const edges = ids.flatMap((id) => result.regions[id].edges).filter((e) => !set.has(e.twin.face))
    return join(trace(edges).map((r) => r.path))
  }
  function inspect(items, a = {}) {
    const { regions, links } = solve(items, a)
    const offset = integer(a.offset ?? 0, 1000),
      limit = integer(a.limit ?? 80, 200, 1)
    return {
      total: regions.length,
      links,
      regions: regions
        .slice(offset, offset + limit)
        .map(({ index, x, y, w, h, point, holes, area, neighbors, sources, d }) => ({
          index,
          x,
          y,
          w,
          h,
          point,
          area,
          holes,
          neighbors,
          sources,
          ...(a.paths ? { d } : {}),
        })),
      ...(regions.length > offset + limit ? { nextOffset: offset + limit } : {}),
    }
  }

  function rawPaint(v, resolve) {
    if (typeof v === 'string') v = { color: v }
    check(
      v && typeof v === 'object' && !Array.isArray(v) && (!v.kind || v.kind === 'fill'),
      'Choose a fill color, gradient, pattern or tile.',
    )
    const { from, ...fill } = v
    if (from != null) {
      check(resolve && typeof from === 'string', 'Choose a layer as the tile source.')
      fill.source = TilePaint.snapshot(resolve(from))
      fill.type = 'tile'
    }
    delete fill.primary
    return Appearance.paint({ ...fill, kind: 'fill' })
  }
  function automatic(result, colors, regions = null) {
    check(
      Array.isArray(colors) && colors.length >= 2 && colors.length <= 64,
      'Choose 2–64 colors for automatic painting.',
    )
    const list = [...new Set(colors.map((v) => ColorBook.hex(v)))]
    check(list.length >= 2, 'Choose at least two different colors.')
    const order = (regions || result.regions.map((r) => r.index)).map(
      (id) => result.regions[integer(id, result.regions.length - 1)],
    )
    const pending = new Set(order),
      assigned = new Map(),
      loads = list.map(() => 0)
    const masks = new Map(order.map((r) => [r, new Set()]))
    while (pending.size) {
      let best,
        score = -1
      for (const r of pending) {
        const rank = masks.get(r).size * 1001 + r.neighbors.length
        if (rank > score) {
          best = r
          score = rank
        }
      }
      pending.delete(best)
      let k = -1,
        value = Infinity
      for (const i of list.keys()) {
        const n = loads[i] + (masks.get(best).has(i) ? 1001 : 0)
        if (n < value) {
          k = i
          value = n
        }
      }
      loads[k]++
      assigned.set(best.index, k)
      for (const id of best.neighbors) masks.get(result.regions[id])?.add(k)
    }
    return list
      .map((color, i) => ({ color, regions: [...assigned.keys()].filter((id) => assigned.get(id) === i) }))
      .filter((a) => a.regions.length)
  }
  function normalizePaints(result, a, resolve) {
    check(
      !a.colors || (!a.paints && !a.fill && !a.layers && !a.color && !a.points),
      'Choose automatic colors or individual fill instructions.',
    )
    const instructions = a.colors
      ? automatic(result, a.colors, a.regions)
      : (a.paints ?? [
          { regions: a.regions, points: a.points, color: a.color, fill: a.fill, layers: a.layers },
        ])
    check(
      Array.isArray(instructions) && instructions.length && instructions.length <= 1000,
      'Choose at least one region to fill.',
    )
    const records = [],
      assigned = new Set()
    let bytes = 0
    for (const v of instructions) {
      check(
        v &&
          typeof v === 'object' &&
          Object.keys(v).every((k) => ['regions', 'points', 'color', 'fill', 'layers'].includes(k)),
        'Check the region and fill fields.',
      )
      const list = v.regions ?? [],
        points = v.points ?? []
      check(
        Array.isArray(list) &&
          Array.isArray(points) &&
          list.length + points.length > 0 &&
          list.length + points.length <= 1000,
        'Choose a region number or a point inside it.',
      )
      const ids = [
        ...new Set([
          ...list.map((n) => integer(n, result.regions.length - 1)),
          ...points.map((p) => {
            const i = at(result, p)
            check(i >= 0, 'A fill point lies outside the closed regions.')
            return i
          }),
        ]),
      ]
      for (const id of ids) {
        check(!assigned.has(id), 'Paint each region once. For overlays, use multiple fill layers.')
        assigned.add(id)
      }
      const raw = v.layers ?? [v.fill ?? v.color ?? '#63bdb0']
      check(Array.isArray(raw) && raw.length > 0 && raw.length <= 16, 'Use 1–16 fills on a region.')
      const layers = raw.map((p) => rawPaint(p, resolve))
      bytes += JSON.stringify(layers).length * (a.merge === false ? ids.length : 1)
      check(bytes <= 12e6, 'Reduce the number or size of the sampled tiles.')
      records.push({ ids, layers })
    }
    return records
  }
  function piece(result, ids, layers) {
    const path = ids.length === 1 ? result.regions[ids[0]].path : combined(result, ids)
    const first = layers[0],
      name = ids.length === 1 ? 'Region ' + (ids[0] + 1) : 'Fill · ' + ids.length + ' regions'
    const o = P.data(path, {
      kind: 'path',
      color: first.color,
      w: 1,
      h: 1,
      matrix: [1, 0, 0, 1, 0, 0],
      layerName: name,
      opacity: 1,
    })
    o.id = crypto.randomUUID()
    o.evenOdd = true
    if (layers.length === 1 && first.type === 'solid' && first.blend === 'normal' && !first.hidden) {
      o.opacity = first.opacity ?? 1
    } else {
      const list = structuredClone(layers)
      if (first.type === 'solid') list[0].primary = true
      o.appearance = Appearance.validate({ paints: list }, o)
    }
    return o
  }
  function build(result, a, resolve) {
    check(result.regions.length, 'No enclosed regions found. Increase the gap or select more boundaries.')
    const records = normalizePaints(result, a, resolve)
    const made = []
    for (const { ids, layers } of records) {
      if (a.merge === false) for (const id of ids) made.push(piece(result, [id], layers))
      else made.push(piece(result, ids, layers))
    }
    if (a.group && made.length > 1) LayerTree.wrap(made, { id: crypto.randomUUID(), name: 'Region fills' })
    return made
  }
  function apply(d, items, a, resolve) {
    const result = solve(items, a)
    const made = build(result, a, resolve)
    check(
      d.things.length + made.length <= 1500,
      'Keep up to 1,500 layers on this page. Merge regions with the same paint.',
    )
    const positions = items.map((o) => d.things.indexOf(o))
    const pos = a.under ? Math.min(...positions) : Math.max(...positions) + 1
    d.things.splice(pos, 0, ...made)
    return made
  }
  function guide() {
    return {
      tool: 'Use inspect_regions on 1–200 vector boundaries. Use edit_figure op flood with the same ids and gap. Original shapes remain editable. Fills are independent curves, so later changes to boundaries do not change them.',
      settings:
        'gap connects open ends to the closest boundary within 0–100 px. centerline uses the spine of pen strokes. minArea suppresses tiny areas (square pixels). under places fills beneath boundaries. group adds a folder. merge combines touching and disjoint regions in each paint entry into a single path with shared paint coordinates.',
      automatic:
        'Set colors to 2–64 hex colors to distribute them across regions. The palette favors different colors in neighboring areas. Optionally select a subset with regions.',
      paint:
        'Supply regions by zero-based index or points by [x,y] in artboard pixels. Set color or fill, or stack 1–16 layers per area. Each fill follows the Appearance paint model. For tiles pass from with an icon, bitmap or shape ID. Separate sets of regions and colors go in paints.',
      fills: Appearance.paints,
      defaults: settings(),
      example: {
        op: 'flood',
        ids: ['shape', 'divider'],
        options: {
          under: true,
          gap: 2,
          paints: [
            { regions: [0], color: '#BDE7F5' },
            {
              regions: [1],
              layers: ['#DFF2D7', { type: 'hatch', color: '#397E56', spacing: 10, opacity: 0.6 }],
            },
          ],
        },
      },
    }
  }
  return { settings, names, source, solve, at, inspect, combined, build, apply, guide, rawPaint, automatic }
})()
