// Geometric editing shared by the sketcher and structured figure edits.
// All operations return new graph values, so rejected edits are reversible.
const ChemSketch = (() => {
  const C = Chemistry,
    U = C.unit,
    tau = 2 * Math.PI
  const indices = (g) => g.atoms.map((_, i) => i)
  const point = (a, t, d = U) => ({ x: a.x + d * Math.cos(t), y: a.y + d * Math.sin(t) })
  const angle = (a, b) => Math.atan2(b.y - a.y, b.x - a.x)
  const angleStep = (t) => (Math.round(t / (Math.PI / 6)) * Math.PI) / 6
  function nearest(atoms, p, limit, except = -1) {
    let best = -1
    for (const [i, a] of atoms.entries())
      if (i !== except) {
        const d = C.distance(p, a)
        if (d < limit) {
          best = i
          limit = d
        }
      }
    return best
  }
  function hit(g, p, r = 10) {
    const atom = nearest(g.atoms, p, r)
    if (atom >= 0) return { atom }
    let choice = null,
      d = r * 0.78
    for (const [i, b] of g.bonds.entries()) {
      const a = g.atoms[b.from],
        z = g.atoms[b.to],
        x = z.x - a.x,
        y = z.y - a.y
      const t = ((p.x - a.x) * x + (p.y - a.y) * y) / (x * x + y * y)
      if (t < 0 || t > 1) continue
      const v = C.distance(p, { x: a.x + t * x, y: a.y + t * y })
      if (v < d) {
        choice = { bond: i }
        d = v
      }
    }
    return choice
  }
  function openAngle(g, i) {
    const a = g.atoms[i],
      dirs = C.adjacent(g)
        [i].map(({ v }) => angle(a, g.atoms[v]))
        .sort((x, y) => x - y)
    if (!dirs.length) return -Math.PI / 6
    if (dirs.length === 1) {
      // Equally long alternatives are scored against the rest of the sketch.
      const options = [dirs[0] + (2 * Math.PI) / 3, dirs[0] - (2 * Math.PI) / 3]
      const score = (t) => {
        const target = point(a, t)
        return (
          Math.abs(Math.cos(t)) * 0.42 +
          Math.cos(t) * 0.05 -
          Math.sin(t) * 0.02 -
          g.atoms.reduce((v, b) => v + U / Math.max(1, C.distance(target, b)), 0)
        )
      }
      return score(options[0]) >= score(options[1]) ? options[0] : options[1]
    }
    let delta = -1,
      result = 0
    for (const [i, t] of dirs.entries()) {
      const gap = (dirs[i + 1] ?? dirs[0] + tau) - t
      if (gap > delta) {
        delta = gap
        result = t + gap / 2
      }
    }
    return result
  }
  function segment(g, start, p, anchor, free, horizontal = false) {
    const a = anchor != null ? g.atoms[anchor] : start
    const click = C.distance(a, p) < 8
    if (!click) {
      const i = nearest(g.atoms, p, U * 0.29, anchor)
      if (i >= 0) return { a, b: g.atoms[i], to: i }
    }
    const t = click ? (anchor != null ? openAngle(g, anchor) : horizontal ? 0 : -Math.PI / 6) : angle(a, p)
    const b = !click && free ? p : point(a, click ? t : angleStep(t))
    return { a, b, to: nearest(g.atoms, b, U * 0.22, anchor) }
  }
  function uncache(g, ids = indices(g)) {
    const set = new Set(ids)
    return {
      ...g,
      atoms: g.atoms.map((a, i) => {
        if (!set.has(i)) return a
        const { h, ...b } = a
        return b
      }),
    }
  }
  function insertBond(g, from, to, type, cycle = false) {
    const i = g.bonds.findIndex((b) => (b.from === from && b.to === to) || (b.to === from && b.from === to))
    let bonds = [...g.bonds]
    if (i === -1) bonds.push({ from, to, type })
    else {
      const b = g.bonds[i]
      if (cycle && type === 'single')
        type = b.type === 'single' ? 'double' : b.type === 'double' ? 'triple' : 'single'
      if (cycle && type === b.type && ['up', 'down', 'dative'].includes(type)) [from, to] = [to, from]
      bonds[i] = { ...b, from, to, type }
    }
    return uncache({ ...g, bonds }, [from, to])
  }
  function extend(g, s, type) {
    const atoms = [...g.atoms]
    let from = nearest(atoms, s.a, 0.05),
      to = s.to
    if (from < 0) from = atoms.push({ ...s.a, element: 'C' }) - 1
    if (to < 0) to = atoms.push({ ...s.b, element: 'C' }) - 1
    if (from === to) throw Error('Drag to a different atom.')
    return insertBond({ ...g, atoms }, from, to, type)
  }
  function erase(g, ids, bond = -1) {
    const q = { ...g, bonds: g.bonds.filter((_, i) => i !== bond) }
    const remove = new Set(ids)
    return uncache(
      C.subset(
        q,
        indices(q).filter((i) => !remove.has(i)),
      ),
    )
  }
  function append(g, extra, merge = false) {
    const atoms = g.atoms.map((a) => ({ ...a })),
      bonds = g.bonds.map((b) => ({ ...b })),
      added = []
    for (const a of extra.atoms) {
      const near = merge ? nearest(atoms, a, 6) : -1
      added.push(near >= 0 ? near : atoms.push({ ...a }) - 1)
    }
    if (new Set(added).size !== added.length) throw Error('Move the ring away from overlapping atoms.')
    for (const b of extra.bonds) {
      const from = added[b.from],
        to = added[b.to]
      if (!bonds.some((e) => (e.from === from && e.to === to) || (e.to === from && e.from === to)))
        bonds.push({ ...b, from, to })
    }
    return { graph: uncache({ ...g, atoms, bonds }, added), added }
  }
  function stamp(g, target, p, size, alternate = false, move = null) {
    if (target?.bond != null) {
      const bond = g.bonds[target.bond],
        a = g.atoms[bond.from],
        b = g.atoms[bond.to]
      const norm = C.distance(a, b) / U,
        t = angle(a, b),
        ring = C.ring(size, alternate)
      const ref = ring.atoms[0]
      if (
        alternate &&
        bond.type === 'single' &&
        !g.bonds.some(
          (v) => v.type === 'double' && [v.from, v.to].some((id) => id === bond.from || id === bond.to),
        )
      ) {
        for (const v of ring.bonds) v.type = v.type === 'double' ? 'single' : 'double'
      }
      const variant = (sign) => {
        const atoms = ring.atoms.map((v) => {
          const x = (v.x - ref.x) * norm,
            y = (v.y - ref.y) * norm * sign
          return {
            x: a.x + Math.cos(t) * x - Math.sin(t) * y,
            y: a.y + Math.sin(t) * x + Math.cos(t) * y,
            element: 'C',
          }
        })
        const score = atoms
          .slice(2)
          .reduce(
            (sum, v) => sum + g.atoms.reduce((s, q) => s + (U / Math.max(1, C.distance(v, q))) ** 2, 0),
            0,
          )
        return { atoms, score }
      }
      const one = variant(1),
        two = variant(-1)
      const cross = move ? (b.x - a.x) * (move.y - a.y) - (b.y - a.y) * (move.x - a.x) : 0
      ring.atoms = (Math.abs(cross) > C.distance(a, b) * 7 ? cross > 0 : one.score <= two.score)
        ? one.atoms
        : two.atoms
      return append(g, ring, true)
    }
    if (target?.atom != null) {
      const a = g.atoms[target.atom],
        t = move && C.distance(move, a) > 7 ? angleStep(angle(a, move)) : openAngle(g, target.atom)
      const r = U / (2 * Math.sin(Math.PI / size)),
        center = point(a, t, r)
      return append(g, C.ring(size, alternate, center, t - Math.PI / 2 + Math.PI / size), true)
    }
    return append(g, C.ring(size, alternate, p), true)
  }
  function move(g, ids, dx, dy) {
    const set = new Set(ids)
    return { ...g, atoms: g.atoms.map((a, i) => (set.has(i) ? { ...a, x: a.x + dx, y: a.y + dy } : a)) }
  }
  function paint(g, ids, bond, key, value) {
    const selected = new Set(ids),
      edit = (v) => {
        const out = { ...v }
        if (value) out[key] = value
        else delete out[key]
        return out
      }
    return {
      ...g,
      atoms: g.atoms.map((a, i) => (selected.has(i) ? edit(a) : a)),
      bonds: g.bonds.map((b, i) =>
        bond === i || (selected.has(b.from) && selected.has(b.to)) ? edit(b) : b,
      ),
    }
  }
  const presets = [
    ['Ethanol', 'CCO'],
    ['Glycine', 'NCC(=O)O'],
    ['Acetic acid', 'CC(=O)O'],
    ['Glycerol', 'OCC(O)CO'],
    ['Caffeine', 'Cn1cnc2c1c(=O)n(C)c(=O)n2C'],
    ['Alanine', 'C[C@@H](C(=O)O)N'],
    ['Phenol', 'Oc1ccccc1'],
    ['Acetone', 'CC(=O)C'],
    ['Cyclohexane', 'C1CCCCC1'],
    ['Lactic acid', 'CC(O)C(O)=O'],
    ['Pyridine', 'n1ccccc1'],
    ['Benzene', 'c1ccccc1'],
  ]
  return {
    indices,
    point,
    angle,
    angleStep,
    nearest,
    hit,
    openAngle,
    segment,
    insertBond,
    extend,
    uncache,
    erase,
    append,
    stamp,
    move,
    paint,
    presets,
  }
})()
