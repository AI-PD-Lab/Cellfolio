// A chemical illustration retains its graph. It renders and prints without
// a parser, a connection, a raster preview or an installed chemistry editor.
const Chemistry = (() => {
  const elements =
    'H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og'.split(
      ' ',
    )
  const types = {
    single: 'Single bond',
    double: 'Double bond',
    triple: 'Triple bond',
    up: 'Solid wedge',
    down: 'Hashed wedge',
    cross: 'Unspecified double',
    dative: 'Coordinate bond',
    aromatic: 'Aromatic bond',
  }
  const looks = {
    element: { name: 'Element', ink: '#26354b', colors: true, line: 2.4, font: 16 },
    journal: { name: 'Journal', ink: '#10131b', colors: false, line: 1.75, font: 15 },
    poster: { name: 'Bold', ink: '#12243d', colors: true, line: 3.9, font: 18, bold: true },
    indigo: { name: 'Indigo', ink: '#5141ad', colors: false, line: 2.6, font: 16, vertices: true },
    atoms: {
      name: 'Atom labels',
      ink: '#283658',
      colors: true,
      line: 2.05,
      font: 15,
      labels: 'all',
      hydrogens: false,
    },
    spheres: { name: 'Ball and stick', ink: '#64748b', colors: true, line: 4.5, font: 14, balls: true },
  }
  const palette = {
    H: '#748499',
    B: '#b23d72',
    N: '#2456ce',
    O: '#d42c42',
    F: '#148758',
    P: '#bd5304',
    S: '#9a6502',
    Cl: '#058248',
    Br: '#9e341d',
    I: '#8837ad',
    Si: '#98683a',
    Fe: '#b9512b',
    Na: '#6451be',
    K: '#7652a9',
    Mg: '#38844b',
    Ca: '#138247',
    Zn: '#45698b',
    Cu: '#ae4a23',
  }
  const MAX_ATOMS = 512,
    MAX_BONDS = 768,
    unit = 40
  const n = (v) => Math.round(v * 1000) / 1000
  function need(ok, message) {
    if (!ok) throw Error(message)
  }
  function number(v, min, max, title, integer = false) {
    need(
      typeof v === 'number' &&
        Number.isFinite(v) &&
        (!integer || Number.isInteger(v)) &&
        v >= min &&
        v <= max,
      title + ' must be ' + (integer ? 'a whole number ' : '') + 'between ' + min + ' and ' + max + '.',
    )
    return n(v)
  }
  function ink(value) {
    need(
      typeof value === 'string' && /^#[a-f\d]{6}$/i.test(value),
      'Use a six-digit hex color for a chemical drawing.',
    )
    return value.toLowerCase()
  }
  function choice(v, allowed, title) {
    need(allowed.includes(v), 'Choose ' + title + ' from ' + allowed.join(', ') + '.')
    return v
  }
  function settings(value = {}) {
    need(value && typeof value === 'object' && !Array.isArray(value), 'Supply chemical drawing settings.')
    const look = choice(value.look ?? 'element', Object.keys(looks), 'a drawing style')
    const s = {
      colors: false,
      bold: false,
      labels: 'skeletal',
      hydrogens: true,
      numbers: 'off',
      balls: false,
      vertices: false,
      gap: 6,
      ...looks[look],
      ...value,
    }
    const result = {
      look,
      ink: ink(s.ink),
      line: number(s.line, 0.6, 6, 'Line width'),
      font: number(s.font, 9, 24, 'Label size'),
      gap: number(s.gap, 3, 10, 'Multiple bond spacing'),
      labels: choice(s.labels, ['skeletal', 'terminal', 'all'], 'carbon labels'),
      numbers: choice(s.numbers, ['off', 'index', 'map'], 'atom numbering'),
    }
    for (const k of ['colors', 'hydrogens', 'bold', 'vertices', 'balls']) {
      need(typeof s[k] === 'boolean', 'Choose whether to use ' + k + '.')
      result[k] = s[k]
    }
    return result
  }
  function normalize(value, allowEmpty = false) {
    need(value && Array.isArray(value.atoms) && Array.isArray(value.bonds), 'Supply atoms and bonds.')
    need(value.atoms.length || allowEmpty, 'Add an atom or open a structure first.')
    need(
      value.atoms.length <= MAX_ATOMS && value.bonds.length <= MAX_BONDS,
      'Use up to ' + MAX_ATOMS + ' atoms and ' + MAX_BONDS + ' bonds per chemical drawing.',
    )
    const atoms = value.atoms.map((a, i) => {
      need(a && elements.includes(a.element), 'Choose an element for atom ' + (i + 1) + '.')
      const v = {
        element: a.element,
        x: number(a.x, -50000, 50000, 'Atom x'),
        y: number(a.y, -50000, 50000, 'Atom y'),
      }
      for (const [key, min, max] of [
        ['charge', -8, 8],
        ['isotope', 0, 400],
        ['radical', 0, 3],
        ['map', 0, 9999],
        ['valence', 0, 16],
        ['h', 0, 16],
      ]) {
        if (a[key] != null && (a[key] !== 0 || key === 'h' || key === 'valence'))
          v[key] = number(a[key], min, max, 'Atom ' + (i + 1) + ' ' + key, true)
      }
      if (a.stereo != null) {
        v.stereo = choice(a.stereo, ['and', 'or'], 'a stereo group')
        v.group = number(a.group ?? 1, 1, 32, 'Stereo group', true)
      }
      if (a.color != null) v.color = ink(a.color)
      if (a.highlight != null) v.highlight = ink(a.highlight)
      if (a.hSide != null) v.hSide = choice(a.hSide, ['left', 'right', 'up', 'down'], 'hydrogen position')
      return v
    })
    const seen = new Set(),
      degree = atoms.map(() => 0)
    const bonds = value.bonds.map((b, i) => {
      need(b && typeof b === 'object', 'Check bond ' + (i + 1) + '.')
      const from = number(b.from, 0, atoms.length - 1, 'First atom index', true)
      const to = number(b.to, 0, atoms.length - 1, 'Second atom index', true)
      const key = Math.min(from, to) + '-' + Math.max(from, to)
      need(from !== to && !seen.has(key), 'Draw only one bond between two different atoms.')
      need(++degree[from] <= 12 && ++degree[to] <= 12, 'An atom has too many neighbors.')
      need(distance(atoms[from], atoms[to]) > 0.01, 'Move bonded atoms apart.')
      seen.add(key)
      const v = { from, to, type: choice(b.type ?? 'single', Object.keys(types), 'a bond type') }
      if (b.color != null) v.color = ink(b.color)
      if (b.highlight != null) v.highlight = ink(b.highlight)
      if (b.side != null) v.side = choice(b.side, ['center', 'left', 'right'], 'a double bond position')
      return v
    })
    return { atoms, bonds, style: settings(value.style) }
  }
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
  function extent(points) {
    if (!points.length) return { x: 0, y: 0, w: 0, h: 0 }
    const xx = points.map((a) => a.x),
      yy = points.map((a) => a.y),
      x = Math.min(...xx),
      y = Math.min(...yy)
    return { x, y, w: Math.max(...xx) - x, h: Math.max(...yy) - y }
  }
  function standardize(graph) {
    const { atoms, bonds } = graph
    const lengths = bonds
      .map((b) => distance(atoms[b.from], atoms[b.to]))
      .filter((v) => v > 0)
      .sort((a, b) => a - b)
    const factor = unit / (lengths[Math.floor(lengths.length / 2)] || unit)
    const b = extent(atoms)
    return {
      ...graph,
      atoms: atoms.map((a) => ({
        ...a,
        x: n((a.x - b.x - b.w / 2) * factor),
        y: n((a.y - b.y - b.h / 2) * factor),
      })),
    }
  }
  function adjacent({ atoms, bonds }) {
    const edges = atoms.map(() => [])
    bonds.forEach(({ from, to }, i) => {
      edges[from].push({ i, v: to })
      edges[to].push({ i, v: from })
    })
    return edges
  }
  function fragments(graph) {
    const seen = new Set(),
      edges = adjacent(graph),
      result = []
    for (let i = 0; i < graph.atoms.length; i++)
      if (!seen.has(i)) {
        const members = [i]
        seen.add(i)
        for (const v of members)
          for (const edge of edges[v])
            if (!seen.has(edge.v)) {
              members.push(edge.v)
              seen.add(edge.v)
            }
        result.push(members)
      }
    return result
  }
  function subset(graph, ids) {
    const map = new Map(ids.map((id, i) => [id, i]))
    return {
      ...graph,
      atoms: ids.map((i) => ({ ...graph.atoms[i] })),
      bonds: graph.bonds
        .filter((b) => map.has(b.from) && map.has(b.to))
        .map((b) => ({ ...b, from: map.get(b.from), to: map.get(b.to) })),
    }
  }
  function transform(graph, degrees, mirror = false, ids) {
    const set = new Set(ids || graph.atoms.map((a, i) => i))
    const b = extent(graph.atoms.filter((a, i) => set.has(i))),
      x = b.x + b.w / 2,
      y = b.y + b.h / 2
    const cos = Math.cos((Math.PI * degrees) / 180),
      sin = Math.sin((Math.PI * degrees) / 180)
    return {
      ...graph,
      atoms: graph.atoms.map((a, i) => {
        if (!set.has(i)) return { ...a }
        const u = (mirror ? -1 : 1) * (a.x - x),
          v = a.y - y
        return { ...a, x: n(x + u * cos - v * sin), y: n(y + u * sin + v * cos) }
      }),
      bonds: graph.bonds.map((b) => ({
        ...b,
        type:
          mirror && set.has(b.from) && set.has(b.to)
            ? { up: 'down', down: 'up' }[b.type] || b.type
            : b.type,
      })),
    }
  }
  function ring(size = 6, alternate = false, origin = { x: 0, y: 0 }, angle = 0) {
    number(size, 3, 12, 'Ring size', true)
    const r = unit / (2 * Math.sin(Math.PI / size)),
      atoms = [],
      bonds = []
    for (let i = 0; i < size; i++) {
      const t = angle + (Math.PI * (2 * i - 1)) / size
      atoms.push({ x: n(origin.x + r * Math.sin(t)), y: n(origin.y - r * Math.cos(t)), element: 'C' })
      bonds.push({
        from: i,
        to: (i + 1) % size,
        type: alternate && i % 2 === 0 && i < size - 1 ? 'double' : 'single',
      })
    }
    return { atoms, bonds }
  }
  // Prefer an inner line on a short ring. The shortest alternate path also
  // distinguishes ring from acyclic bonds when there are fused fragments.
  function inside(graph, edges, num) {
    const { from, to, side } = graph.bonds[num]
    if (side) return { center: 0, left: -1, right: 1 }[side]
    if (edges[from].length < 2 || edges[to].length < 2) return 0
    const seen = new Set([from]),
      queue = [[from]],
      a = graph.atoms[from],
      b = graph.atoms[to]
    for (const path of queue) {
      if (path.length > 14) break
      for (const e of edges[path.at(-1)]) {
        if (e.i === num || seen.has(e.v)) continue
        if (e.v === to) {
          const cross = path.reduce((sum, id) => {
            const v = graph.atoms[id]
            return sum + (b.x - a.x) * (v.y - a.y) - (b.y - a.y) * (v.x - a.x)
          }, 0)
          return Math.sign(cross)
        }
        seen.add(e.v)
        queue.push(path.concat([e.v]))
      }
    }
    return 0
  }
  // In-progress sketches have a provisional hydrogen count. The chemistry
  // engine recalculates it on every edit and before insertion or file export.
  function provisional(g, i, edges) {
    const a = g.atoms[i],
      used = edges[i].reduce(
        (s, e) =>
          s + ({ double: 2, triple: 3, cross: 2, aromatic: 1.5, dative: 0 }[g.bonds[e.i].type] ?? 1),
        0,
      )
    const z = { B: 3, C: 4, N: 3, O: 2, F: 1, Si: 4, P: 3, S: 2, Cl: 1, Br: 1, I: 1 }[a.element] || 0
    const c = a.charge || 0
    return Math.max(
      0,
      Math.floor(
        (a.valence ?? z + (a.element === 'C' ? -Math.abs(c) : a.element === 'B' ? -c : c)) -
          used -
          (a.radical ? (a.radical === 2 ? 1 : 2) : 0),
      ),
    )
  }
  const xy = (x, y) => n(x) + ' ' + n(y)
  const circle = (x, y, r, fill) =>
    '<circle cx="' + n(x) + '" cy="' + n(y) + '" r="' + n(r) + '" fill="' + fill + '"/>'
  const path = (p, c, w) =>
    '<path d="' +
    p +
    '" ' +
    (w
      ? 'fill="none" stroke="' +
        c +
        '" stroke-width="' +
        n(w) +
        '" stroke-linecap="round" stroke-linejoin="round"'
      : 'fill="' + c + '"') +
    '/>'
  function label(g, i, edges) {
    const a = g.atoms[i],
      s = g.style,
      f = s.font,
      c = a.color || (s.colors && palette[a.element]) || s.ink
    const h = s.hydrogens ? (a.h ?? provisional(g, i, edges)) : 0
    const show =
      a.element !== 'C' ||
      s.labels === 'all' ||
      (s.labels === 'terminal' && edges[i].length < 2) ||
      !edges[i].length ||
      a.isotope ||
      a.radical ||
      a.charge
    const parts = [],
      bounds = []
    const width = (txt, size) =>
      [...txt].reduce(
        (w, char) =>
          w +
          (/[Il]/.test(char) ? 0.319 : /[1-9a-z0]/.test(char) ? 0.56 : char === '•' ? 0.39 : 0.748) * size,
        0,
      )
    function add(txt, x, y, size, fill = c, bold = s.bold) {
      const half = width(txt, size) / 2
      bounds.push({ l: x - half, r: x + half, t: y - size * 0.41, b: y + size * 0.41 })
      parts.push(
        '<text x="' +
          n(x) +
          '" y="' +
          n(y + size * 0.354) +
          '" text-anchor="middle" fill="' +
          fill +
          '" font-family="Arial" font-weight="' +
          (bold ? 700 : 400) +
          '" font-size="' +
          n(size) +
          '">' +
          txt.replace('&', '&amp;') +
          '</text>',
      )
    }
    if (s.balls) {
      const r = f * (a.element === 'H' ? 0.52 : a.element === 'C' ? 0.66 : 0.79)
      parts.push(circle(0, 0, r, c))
      bounds.push({ l: -r, t: -r, r, b: r })
      if (show) add(a.element, 0, 0, Math.min(f * 0.87, (1.58 * r) / width(a.element, 1)), '#ffffff', true)
      if (a.charge || a.isotope || a.radical) {
        if (a.isotope) add(String(a.isotope), -r - f * 0.43, -r * 0.95, f * 0.64)
        if (a.charge || a.radical) add(mark(a), r + f * 0.42, -r * 0.95, f * 0.64)
      }
    } else if (show) {
      let side = a.hSide
      if (!side) {
        const dirs = edges[i].map((e) => {
          const p = g.atoms[e.v],
            len = distance(p, a)
          return { x: (p.x - a.x) / len, y: (p.y - a.y) / len }
        })
        const score = (x, y) => dirs.reduce((v, p) => Math.max(v, x * p.x + y * p.y), -1)
        const left = score(-1, 0),
          right = score(1, 0)
        side =
          left < right || (!dirs.length && ['O', 'S', 'F', 'Cl', 'Br', 'I'].includes(a.element) && h === 1)
            ? 'left'
            : 'right'
        if (Math.min(left, right) > 0.48) side = score(0, -1) < score(0, 1) ? 'up' : 'down'
      }
      add(a.element, 0, 0, f)
      const half = width(a.element, f) / 2,
        small = f * 0.635
      let l = -half,
        r = half
      if (a.isotope) {
        const isotope = String(a.isotope),
          w = width(isotope, small)
        add(isotope, l - w / 2 - f * 0.046, -f * 0.48, small)
        l -= w + f * 0.046
      }
      if (h) {
        const sub = h > 1 ? String(h) : '',
          hw = width('H', f),
          sw = width(sub, small)
        const x =
          side === 'right' ? r + hw / 2 + f * 0.04 : side === 'left' ? l - hw / 2 - sw - f * 0.04 : -sw / 2
        const y = side === 'up' ? -f * 0.94 : side === 'down' ? f * 0.94 : 0
        add('H', x, y, f)
        if (sub) add(sub, x + hw / 2 + sw / 2, y + f * 0.265, small)
        if (side === 'right') r += hw + sw + f * 0.04
        if (side === 'up') r = Math.max(r, (hw + sw) / 2)
      }
      if (a.charge || a.radical) {
        const v = mark(a)
        add(v, r + f * 0.06 + width(v, small) / 2, -f * 0.48, small)
      }
    } else if (s.vertices) parts.push(circle(0, 0, s.line * 1.1, c))
    if (a.stereo)
      add(
        (a.stereo === 'or' ? 'or' : '&') + a.group,
        0,
        Math.max(3, ...bounds.map((b) => b.b)) + f * 0.45,
        f * 0.61,
        '#575670',
        false,
      )
    const num = s.numbers === 'index' ? i + 1 : s.numbers === 'map' ? a.map : 0
    if (num) {
      const top = Math.min(-2, ...bounds.map((b) => b.t))
      add(String(num), 0, top - f * 0.42, f * 0.59, '#686d85', false)
    }
    return {
      bounds,
      markup: parts.length
        ? '<g transform="translate(' + xy(a.x, a.y) + ')">' + parts.join('') + '</g>'
        : '',
    }
  }
  function mark(a) {
    return (
      (a.charge ? (Math.abs(a.charge) > 1 ? Math.abs(a.charge) : '') + (a.charge > 0 ? '+' : '−') : '') +
      (a.radical ? ['', '••', '•', '••'][a.radical] : '')
    )
  }
  // Trim the stroke against the actual boxes of the label and subscripts.
  // This keeps the negative space transparent on colored figure panels.
  function trim(boxes, ux, uy, pad) {
    let t = 0
    function span(u, a, b) {
      if (Math.abs(u) < 0.00001) return a <= 0 && b >= 0 ? [-Infinity, Infinity] : [Infinity, -Infinity]
      return u > 0 ? [a / u, b / u] : [b / u, a / u]
    }
    for (const box of boxes) {
      const [x0, x1] = span(ux, box.l - pad, box.r + pad),
        [y0, y1] = span(uy, box.t - pad, box.b + pad)
      if (Math.max(0, x0, y0) <= Math.min(x1, y1)) t = Math.max(t, Math.min(x1, y1))
    }
    return t
  }
  function stroke(g, i, edges, labels) {
    const b = g.bonds[i],
      a = g.atoms[b.from],
      z = g.atoms[b.to],
      s = g.style,
      c = b.color || s.ink
    const len = distance(a, z),
      ux = (z.x - a.x) / len,
      uy = (z.y - a.y) / len,
      w = s.line,
      pad = s.balls ? -1 : w * 0.6 + 1.1
    const start = trim(labels[b.from].bounds, ux, uy, pad),
      end = trim(labels[b.to].bounds, -ux, -uy, pad)
    if (len - start - end < 0.5) return ''
    const step = Math.min(len * 0.24, Math.max(w * 1.42, s.gap)),
      wide = Math.max(4, w * 1.96)
    const u = start,
      v = len - end
    const p = (t, d = 0) => xy(a.x + ux * t - uy * d, a.y + uy * t + ux * d)
    const line = (d, e = d, x = u, y = v) => 'M' + p(x, d) + 'L' + p(y, e)
    if (b.type === 'up')
      return path(
        'M' + p(u, -w * 0.23) + 'L' + p(v, -wide) + 'L' + p(v, wide) + 'L' + p(u, w * 0.23) + 'Z',
        c,
      )
    if (b.type === 'down') {
      const count = Math.max(3, Math.floor((v - u) / Math.max(3.75, w * 1.76)))
      let shape = ''
      for (let j = 0; j <= count; j++) {
        const f = j / count,
          x = u + (v - u) * f,
          d = w * 0.2 + (wide - w * 0.2) * f
        shape += line(-d, d, x, x)
      }
      return path(shape, c, Math.min(w * 0.8, ((v - u) / count) * 0.59))
    }
    if (b.type === 'dative')
      return (
        path(line(0, 0, u, v - 1), c, w) +
        path('M' + p(v) + 'L' + p(Math.max(u, v - 9), 4.4) + 'L' + p(Math.max(u, v - 9), -4.4) + 'Z', c)
      )
    if (b.type === 'triple') return path(line(0) + line(step) + line(-step), c, w)
    if (b.type === 'cross') return path(line(step / 2, -step / 2) + line(-step / 2, step / 2), c, w)
    if (b.type === 'double' || b.type === 'aromatic') {
      const side = inside(g, edges, i)
      const offset = side ? 0 : -step / 2,
        inner = side ? side * step : step / 2
      const inset = side ? Math.min((v - u) * 0.3, step * 0.82) : 0
      if (b.type === 'double') return path(line(offset) + line(inner, inner, u + inset, v - inset), c, w)
      let dotted = ''
      for (let t = u + inset; t < v - inset; t += Math.max(w * 3.2, (v - u) / 24))
        dotted += line(inner, inner, t, Math.min(v - inset, t + w))
      return path(line(offset) + dotted, c, w)
    }
    return path(line(0), c, w)
  }
  function draw(graph) {
    const g = normalize(graph, true),
      s = g.style,
      edges = adjacent(g)
    const labels = g.atoms.map((a, i) => label(g, i, edges)),
      marks = [],
      points = []
    for (const b of g.bonds) {
      const a = g.atoms[b.from],
        d = g.atoms[b.to],
        highlight = b.highlight || (a.highlight === d.highlight ? a.highlight : null)
      if (highlight) marks.push(path('M' + xy(a.x, a.y) + 'L' + xy(d.x, d.y), highlight, s.font * 1.36))
    }
    for (const [i, a] of g.atoms.entries()) {
      const pad = a.highlight ? s.font * 0.82 : Math.max(5, s.line * 1.7)
      if (a.highlight) marks.push(circle(a.x, a.y, pad, a.highlight))
      points.push({ x: a.x - pad, y: a.y - pad }, { x: a.x + pad, y: a.y + pad })
      for (const v of labels[i].bounds)
        points.push({ x: a.x + v.l, y: a.y + v.t }, { x: a.x + v.r, y: a.y + v.b })
    }
    const b = extent(points),
      m = 5,
      x = n(b.x - m),
      y = n(b.y - m),
      w = Math.ceil(b.w + 2 * m),
      h = Math.ceil(b.h + 2 * m)
    const body =
      marks.join('') +
      g.bonds.map((b, i) => stroke(g, i, edges, labels)).join('') +
      labels.map((v) => v.markup).join('')
    const markup = '<g transform="translate(' + xy(-x, -y) + ')">' + body + '</g>'
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="' +
      w +
      '" height="' +
      h +
      '" viewBox="0 0 ' +
      w +
      ' ' +
      h +
      '">' +
      markup +
      '</svg>'
    return { x, y, w, h, body, markup, svg }
  }
  function resize(o, chemical) {
    const old = draw(o.chemical),
      next = draw(chemical)
    const w = (next.w * o.w) / old.w,
      h = (next.h * o.h) / old.h
    const scale = Math.min(1, (Math.max(o.w, o.h) * 1.5) / Math.max(w, h))
    return { x: o.x + (o.w - w * scale) / 2, y: o.y + (o.h - h * scale) / 2, w: w * scale, h: h * scale }
  }
  function guide() {
    return {
      structure:
        'chemical contains atoms, bonds and style. Atom coordinates are in drawing units, y down, typically 40 per bond. Bond endpoints are zero-based atom indices. Dimensions and position of the placed layer are page pixels.',
      limits: { atoms: MAX_ATOMS, bonds: MAX_BONDS },
      atom: {
        required: ['element', 'x', 'y'],
        optional: [
          'charge',
          'isotope',
          'radical',
          'map',
          'valence',
          'color',
          'highlight',
          'hSide',
          'stereo',
          'group',
        ],
        hydrogens:
          'h is recalculated by inspect_chemical and draw_chemical. Set hSide to left, right, up or down for placement.',
        radical: '1 singlet, 2 doublet, 3 triplet. Use an atomic symbol from H to Og.',
      },
      bond: {
        required: ['from', 'to', 'type'],
        types,
        optional: ['color', 'highlight', 'side'],
        direction:
          'Narrow end of a wedge at from. Use side left, center or right to position a double bond.',
      },
      style: {
        looks: Object.keys(looks),
        defaults: settings(),
        colors:
          'Use hex #rrggbb. Set colors to false for a single ink. Individual atom and bond paint overrides the palette.',
        labels: ['skeletal', 'terminal', 'all'],
        numbers: ['off', 'index', 'map'],
      },
      formats: ['smiles', 'mol', 'mol3', 'sdf', 'cdxml', 'cdx', 'graph'],
      actions: ['inspect', 'clean', 'expand', 'condense'],
      conversion:
        'Use text for SMILES, MDL V2000 or V3000, SDF and CDXML. Supply bytes in base64 for CDX. Select a 1-based record or drawing page. Only the current molecular drawing is saved. Review stereo marks and conversion notes.',
      example: { type: 'smiles', text: 'CC(=O)O', style: { look: 'journal' } },
    }
  }
  return {
    normalize,
    settings,
    looks,
    types,
    elements,
    palette,
    MAX_ATOMS,
    MAX_BONDS,
    unit,
    draw,
    extent,
    adjacent,
    subset,
    fragments,
    standardize,
    transform,
    ring,
    distance,
    resize,
    guide,
  }
})()
