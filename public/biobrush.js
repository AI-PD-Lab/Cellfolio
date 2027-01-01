// An editable curved material. All shapes are original, diagrammatic vectors.
// Positions follow arc length, with offsets measured in local brush widths.
const BioBrush = (() => {
  const alphabet = {
    band: 'Solid band',
    line: 'Filament',
    wave: 'Wave',
    zip: 'Dashed strand',
    lipid: 'Phospholipid',
    kink: 'Bent tails',
    sphingo: 'Long tails',
    dot: 'Head group',
    sterol: 'Sterol',
    sugar: 'Sugar chain',
    glycan: 'Branched chain',
    pore: 'Channel',
    gate: 'Gated pore',
    pump: 'Transporter',
    receptor: 'Receptor',
    fork: 'Antibody',
    anchor: 'Membrane anchor',
    helix: 'Helical segment',
    bead: 'Bead',
    pair: 'Dimer',
    spool: 'Nucleosome',
    hook: 'Side group',
    actin: 'Actin pair',
    tubulin: 'Tubulin',
    subunit: 'Subunit',
    myosin: 'Motor',
    column: 'Columnar cell',
    tile: 'Squamous cell',
    cube: 'Cuboidal cell',
    goblet: 'Goblet cell',
    cilia: 'Cilia',
    villi: 'Microvilli',
    cell: 'Round cell',
    red: 'Red cell',
    endothelium: 'Endothelial cell',
    muscle: 'Spindle cell',
    axon: 'Myelin segment',
    branch: 'Nerve ending',
    ...BrushStructures.names,
    hair: 'Bristle',
    fiber: 'Fiber bundle',
    globule: 'Granule',
    triangle: 'Triangle',
    diamond: 'Diamond',
    cross: 'Cross',
    bar: 'Tick',
    arrow: 'Arrowhead',
    chevron: 'Chevron',
  }
  const lines = ['band', 'line', 'wave', 'zip']
  const repeats = Object.keys(alphabet)
  const icons = repeats.filter((k) => !lines.includes(k))
  const names = {
    membrane: 'Membranes',
    cells: 'Cells & tissue',
    vessels: 'Vessels & nerves',
    contacts: 'Cell junctions',
    matrix: 'Extracellular matrix',
    fibers: 'Filaments',
    pattern: 'Design',
  }
  const colors = {
    ocean: ['#5EAED2', '#225776', '#BCE6F2', '#88CDBF', '#285F5D', '#F3BB68', '#8659B7'],
    lilac: ['#A994E6', '#4A407C', '#E1D9FC', '#E2A3BF', '#87496B', '#F2B35B', '#5AA0C2'],
    lagoon: ['#63B9AC', '#165751', '#DAF3E9', '#88B9DF', '#28496A', '#E89773', '#946EB9'],
    earth: ['#DF965B', '#814933', '#FFE8C4', '#81AF90', '#375C46', '#E2B853', '#916D95'],
    rose: ['#E995A2', '#8E4058', '#FDE1E1', '#EAB47F', '#8B5540', '#E4BC4D', '#6C72B1'],
    blue: ['#559DE5', '#304780', '#E0EDFF', '#7B89D7', '#39416E', '#E99554', '#308B86'],
    graphite: ['#B9C1D0', '#34445A', '#EDF0F4', '#8C97AC', '#363F55', '#E2DFD7', '#6B7582'],
    ink: ['#FFFFFF', '#1B2131', '#FFFFFF', '#DBDEE4', '#161F2B', '#FFFFFF', '#313953'],
  }
  const uid = () => crypto.randomUUID()
  const check = (v, m = 'Check the brush settings.') => {
    if (!v) throw Error(m)
  }
  const one = (v, l) => {
    check(l.includes(v), 'Choose one of ' + l.join(', ') + '.')
    return v
  }
  const n = (v, a, b) => {
    check(Number.isFinite(v) && v >= a && v <= b, 'Use values from ' + a + ' to ' + b + '.')
    return v
  }
  const index = (v, l) => {
    check(Number.isInteger(v) && v >= 0 && v < l.length, 'Choose an existing entry.')
    return v
  }
  const bit = (v) => {
    check(typeof v === 'boolean')
    return v
  }
  const fields = (v, ks) => {
    check(v && typeof v === 'object' && !Array.isArray(v))
    for (const k of Object.keys(v)) check(ks.includes(k), 'Unknown brush setting “' + k.slice(0, 32) + '”.')
  }
  const ink = (v) => {
    check(typeof v === 'string' && /^#[a-f\d]{6}$/i.test(v), 'Choose a six-digit hex color.')
    return v
  }
  const list = (l, limit) => {
    check(Array.isArray(l) && l.length <= limit, 'Choose up to ' + limit + ' items.')
    return l
  }
  const round = (v) => Math.round(1000 * v) / 1000
  const clamp = (a, b, v) => Math.min(b, Math.max(a, v))
  const rad = (v) => (Math.PI * v) / 180
  const limits = {
    size: [0.02, 6],
    offset: [-8, 8],
    step: [0.03, 20],
    phase: [-2, 2],
    turn: [-720, 720],
    start: [0, 1],
    end: [0, 1],
    at: [0, 1],
    width: [0, 0.16],
    jitter: [0, 0.6],
    amplitude: [-3, 3],
    gap: [0, 5],
  }
  const layerKeys = [
    'kind',
    'color',
    'edge',
    'detail',
    'size',
    'offset',
    'turn',
    'flip',
    'width',
    'hidden',
    'contours',
  ]
  const options = {
    tracks: [...layerKeys, 'step', 'phase', 'start', 'end', 'jitter', 'amplitude', 'ignoreGaps', 'copies'],
    pins: [...layerKeys, 'at', 'gap'],
  }
  const copyKeys = [...layerKeys, 'position']
  const swatches = ['color', 'edge', 'detail']
  function overrides(value, kind) {
    const used = new Set()
    return list(value, 461).map((item) => {
      fields(item, ['at', ...copyKeys])
      const at = n(item.at, 0, 1)
      check(!used.has(at), 'A repeat can only be customized once.')
      used.add(at)
      const out = { at }
      for (const [key, v] of Object.entries(item)) {
        if (key === 'at') continue
        if (key === 'kind') out.kind = one(v, icons)
        else if (key === 'contours') out.contours = validateContours(v, item.kind ?? kind)
        else if (swatches.includes(key)) out[key] = ink(v)
        else if (key === 'hidden' || key === 'flip') out[key] = bit(v)
        else if (key === 'position') out[key] = n(v, 0, 1)
        else out[key] = n(v, ...limits[key])
      }
      check(Object.keys(out).length > 1, 'Choose a setting to override on this copy.')
      return out
    })
  }
  function unit(raw, pin = false) {
    fields(raw, pin ? options.pins : options.tracks)
    const v = {
      kind: one(raw.kind, pin ? icons : repeats),
      color: ink(raw.color ?? '#68B7D3'),
      detail: ink(raw.detail ?? '#ABE1EA'),
      edge: ink(raw.edge ?? '#235979'),
    }
    const def = {
      size: 1,
      width: 0.018,
      offset: 0,
      turn: 0,
      flip: false,
      hidden: false,
      ...(pin
        ? { at: 0.5, gap: 0 }
        : { step: 1, phase: 0, start: 0, end: 1, jitter: 0, amplitude: 0.2, ignoreGaps: false }),
    }
    for (const [k, d] of Object.entries(def)) {
      const value = raw[k] ?? d
      v[k] = typeof d === 'boolean' ? bit(value) : n(value, ...limits[k])
    }
    if (raw.contours != null) {
      const shape = validateContours(raw.contours, v.kind)
      if (shape.length) v.contours = shape
    }
    if (!pin) {
      check(v.start < v.end, 'End a track after its start.')
      if (raw.copies != null) {
        const value = overrides(raw.copies, v.kind)
        if (value.length) v.copies = value
      }
    }
    return v
  }
  const fieldsTop = ['preset', 'palette', 'tracks', 'pins', 'fill', 'profile', 'gaps', 'seed']
  function validate(r) {
    fields(r, fieldsTop)
    const preset = one(r.preset ?? 'bilayer', Object.keys(recipes))
    const palette = one(r.palette ?? 'ocean', Object.keys(colors))
    const tracks = list(r.tracks, 18).map((v) => unit(v))
    check(
      tracks.reduce((n, t) => n + (t.copies?.length || 0), 0) <= 2400,
      'Keep up to 2,400 customized copies.',
    )
    const pins = list(r.pins || [], 96).map((v) => unit(v, true))
    const cost = (row) => BrushContours.costs(row.contours)
    const points = [...tracks, ...pins].reduce(
      (n, t) => n + cost(t) + (t.copies || []).reduce((a, b) => a + cost(b), 0),
      0,
    )
    check(points <= 12000, 'Keep the total number of edited motif points within 12,000.')
    check(tracks.length || pins.length, 'Keep a track or an individual marker.')
    const profile = list(r.profile || [], 24)
      .map((v) => {
        check(Array.isArray(v) && v.length === 2, 'Use [position, scale] pairs.')
        return [n(v[0], 0, 1), n(v[1], 0.12, 4)]
      })
      .sort((a, b) => a[0] - b[0])
    check(
      profile.every((p, i) => !i || profile[i - 1][0] < p[0]),
      'Each width stop needs a different position.',
    )
    const gaps = list(r.gaps || [], 64).map((v) => {
      check(Array.isArray(v) && v.length === 2 && v[1] > v[0], 'Use [start, end] gap ranges.')
      return [n(v[0], 0, 1), n(v[1], 0, 1)]
    })
    const seed = n(r.seed ?? 1, 0, 1000000)
    return { preset, palette, tracks, pins, profile, gaps, seed, ...(r.fill ? { fill: ink(r.fill) } : {}) }
  }
  function materials(palette) {
    const [main, edge, pale, second, dark, bright, extra] = colors[palette]
    const tones = [
      [main, edge, pale],
      [second, dark, pale],
      [bright, edge, pale],
      [extra, edge, pale],
      [pale, edge, main],
      [pale, dark, second],
      [edge, dark, pale],
    ]
    const layer = (kind, offset, size, tone = 0, more = {}) => {
      const [color, edge, detail] = tones[tone]
      return { kind, color, edge, detail, offset, size, ...more }
    }
    const row = (kind, offset, size, step, tone, more) => layer(kind, offset, size, tone, { step, ...more })
    const bar = (offset, size, tone = 4, more) => layer('band', offset, size, tone, more)
    const line = (offset, size, tone = 6, more) => layer('line', offset, size, tone, more)
    const pin = (kind, at, tone = 3, gap = 0.58, more) => layer(kind, 0, 1, tone, { at, gap, ...more })
    const leaf = (flip = false, kind = 'lipid', tone = flip ? 1 : 0, more) =>
      row(kind, 0, 1, 0.203, tone, { flip, ...more })
    const twin = (outer = 'lipid', inner = outer) => [leaf(false, outer), leaf(true, inner)]
    const band = (width = 1) => [bar(0, width), line(-width / 2, 0.024), line(width / 2, 0.024)]
    const sugar = (offset = -0.46) => row('glycan', offset, 0.64, 1.52, 2, { phase: 0.22 })
    const intro = [pin('receptor', 0.24, 3, 0.44), pin('pore', 0.51, 2, 0.73), pin('pump', 0.8, 3, 0.75)]
    const cell = (key, step, size = 1, off = 0, tone = 0, more) =>
      row(key, off, size, step, tone, { phase: 0.5, ...more })
    const wall = [
      bar(0, 1.28),
      cell('endothelium', 1.14, 1, -0.64, 0),
      cell('endothelium', 1.14, 1, 0.64, 0, { flip: true }),
    ]
    const blood = cell('red', 1.2, 0.72, 0, 1, {
      color: '#E57078',
      edge: '#8F3345',
      detail: '#F7AC9E',
      jitter: 0.28,
    })
    return {
      layer,
      row,
      bar,
      line,
      pin,
      leaf,
      twin,
      band,
      sugar,
      intro,
      cell,
      wall,
      blood,
      main,
      edge,
      pale,
      second,
      dark,
      bright,
      extra,
    }
  }
  const recipes = {}
  function add(id, category, label, unit, path, palette, create) {
    recipes[id] = { id, category: names[category], label, unit, path, palette, create }
  }
  add('bilayer', 'membrane', 'Lipid bilayer', 48, 'bend', 'ocean', (m) => ({ tracks: m.twin() }))
  add('mixed', 'membrane', 'Mixed leaflets', 54, 'line', 'lagoon', (m) => ({
    tracks: m.twin('lipid', 'kink'),
    pins: [m.pin('sterol', 0.25, 2, 0), m.pin('sterol', 0.71, 2, 0, { flip: true })],
  }))
  add('mono', 'membrane', 'Monolayer', 58, 'bend', 'earth', (m) => ({ tracks: [m.leaf(false)] }))
  add('fluid', 'membrane', 'Fluid mosaic', 52, 'wave', 'lagoon', (m) => ({
    tracks: [...m.twin('kink', 'lipid'), m.sugar()],
    pins: m.intro,
  }))
  add('channel', 'membrane', 'Membrane channels', 58, 'line', 'blue', (m) => ({
    tracks: m.twin(),
    pins: [m.pin('pore', 0.24, 3, 0.72), m.pin('gate', 0.52, 2, 0.79), m.pin('pump', 0.8, 3, 0.72)],
  }))
  add('surface', 'membrane', 'Cell surface', 48, 'bend', 'lilac', (m) => ({
    tracks: [m.bar(0, 0.66), ...m.twin(), m.sugar()],
    pins: [m.pin('anchor', 0.18, 1, 0.25), m.pin('receptor', 0.66, 2, 0.5)],
  }))
  add('glycocalyx', 'membrane', 'Glycocalyx', 48, 'bend', 'ocean', (m) => ({
    tracks: [
      ...m.twin('sphingo', 'lipid'),
      m.sugar(),
      m.row('sugar', -0.47, 0.65, 1.55, 3, { phase: 0.7 }),
    ],
  }))
  add('dense', 'membrane', 'Sterol-rich layer', 51, 'line', 'earth', (m) => ({
    tracks: [
      ...m.twin(),
      m.row('sterol', 0, 0.78, 1.15, 3, { phase: 0.24 }),
      m.row('sterol', 0, 0.78, 1.15, 3, { phase: 0.72, flip: true }),
    ],
  }))
  add('cartoon', 'membrane', 'Simple bilayer', 39, 'bend', 'ocean', (m) => ({
    tracks: [m.bar(0, 0.7), m.row('dot', -0.33, 0.92, 0.19, 0), m.row('dot', 0.33, 0.92, 0.19, 1)],
  }))
  add('double', 'membrane', 'Double membrane', 35, 'bend', 'blue', (m) => ({
    tracks: [
      m.bar(0, 0.62),
      ...m.twin().map((t) => ({ ...t, offset: -0.75 })),
      ...m.twin().map((t) => ({ ...t, offset: 0.75 })),
    ],
  }))
  add('vesicle', 'membrane', 'Vesicle', 32, 'circle', 'ocean', (m) => ({ tracks: m.twin(), fill: m.pale }))
  add('pocket', 'membrane', 'Coated bud', 32, 'bud', 'lilac', (m) => ({
    tracks: [...m.twin(), m.row('subunit', -0.7, 0.45, 0.52, 3, { start: 0.23, end: 0.77 })],
  }))
  add('droplet', 'membrane', 'Lipid droplet', 34, 'circle', 'earth', (m) => ({
    tracks: [m.leaf()],
    fill: '#FFF1C8',
  }))
  add('poreRing', 'membrane', 'Porous envelope', 22, 'ellipse', 'lagoon', (m) => ({
    tracks: [
      m.bar(0, 1.6),
      ...m.twin().map((t) => ({ ...t, offset: -0.68 })),
      ...m.twin().map((t) => ({ ...t, offset: 0.68 })),
    ],
    pins: Array.from({ length: 7 }, (_, i) => m.pin('pore', i / 7, 3, 1.3, { size: 1.9 })),
    fill: '#E6F3EE',
  }))
  add('organelle', 'membrane', 'Curved compartment', 27, 'bean', 'rose', (m) => ({
    tracks: m.twin(),
    fill: m.pale,
  }))
  add('cellEdge', 'membrane', 'Simple cell outline', 42, 'cell', 'blue', (m) => ({
    tracks: [m.bar(0, 0.13, 0), m.line(-0.08, 0.025)],
    fill: m.pale,
  }))

  add('squamous', 'cells', 'Squamous epithelium', 63, 'bend', 'lilac', (m) => ({
    tracks: [m.bar(0.155, 0.075, 1), m.cell('tile', 1)],
  }))
  add('cuboidal', 'cells', 'Cuboidal epithelium', 68, 'bend', 'rose', (m) => ({
    tracks: [m.bar(0.42, 0.075, 1), m.cell('cube', 0.8)],
  }))
  add('columnar', 'cells', 'Columnar epithelium', 85, 'line', 'ocean', (m) => ({
    tracks: [m.bar(0.54, 0.075, 1), m.cell('column', 0.5)],
  }))
  add('goblet', 'cells', 'Secretory epithelium', 85, 'line', 'lagoon', (m) => ({
    tracks: [m.bar(0.54, 0.075, 1, { ignoreGaps: true }), m.cell('column', 0.5)],
    pins: [m.pin('goblet', 0.35, 3, 0.64), m.pin('goblet', 0.72, 3, 0.64)],
  }))
  add('cilia', 'cells', 'Ciliated epithelium', 84, 'bend', 'blue', (m) => ({
    tracks: [m.bar(0.54, 0.07, 1), m.cell('column', 0.5), m.cell('cilia', 0.48, 0.9, -0.47, 1)],
  }))
  add('brushBorder', 'cells', 'Brush border', 90, 'line', 'earth', (m) => ({
    tracks: [m.bar(0.54, 0.05, 1), m.cell('column', 0.5), m.cell('villi', 0.52, 1, -0.48)],
  }))
  add('duct', 'cells', 'Tubular epithelium', 57, 'ellipse', 'rose', (m) => ({
    tracks: [m.bar(0.42, 0.12, 1), m.cell('cube', 0.76, 1, 0, 0, { flip: true })],
    fill: '#FDF4EF',
  }))
  add('tissue', 'cells', 'Stratified layers', 64, 'bend', 'lilac', (m) => ({
    tracks: [
      m.bar(0.6, 0.11, 1),
      m.cell('cube', 0.69, 0.89, 0.23),
      m.cell('tile', 0.93, 1, -0.26, 1),
      m.cell('tile', 0.99, 1, -0.55, 4, { phase: 0 }),
    ],
  }))
  add('follicle', 'cells', 'Cell rosette', 58, 'circle', 'blue', (m) => ({
    tracks: [m.cell('cell', 0.92, 1)],
    fill: m.pale,
  }))
  add('leukocytes', 'cells', 'Immune cells', 62, 'wave', 'lagoon', (m) => ({
    tracks: [m.cell('cell', 1.22, 1, 0, 0, { jitter: 0.17 })],
  }))
  add('redCells', 'cells', 'Red blood cells', 58, 'wave', 'rose', (m) => ({
    tracks: [{ ...m.blood, size: 1 }],
  }))
  add('vessel', 'vessels', 'Blood vessel', 84, 'bend', 'rose', (m) => ({ tracks: [...m.wall, m.blood] }))
  add('capillary', 'vessels', 'Capillary', 55, 'wave', 'rose', (m) => ({ tracks: [...m.band(1), m.blood] }))
  add('artery', 'vessels', 'Muscular vessel', 76, 'line', 'rose', (m) => ({
    tracks: [
      m.bar(0, 2.1, 1),
      m.cell('muscle', 0.94, 0.99, -0.92, 1),
      m.cell('muscle', 0.94, 0.99, 0.92, 1),
      ...m.wall,
      m.blood,
    ],
  }))
  add('venule', 'vessels', 'Vessel wall', 78, 'line', 'blue', (m) => ({ tracks: m.wall }))
  add('lining', 'vessels', 'Endothelium', 82, 'bend', 'lilac', (m) => ({
    tracks: [m.bar(0.15, 0.06, 1), m.cell('endothelium', 1.12)],
  }))
  add('smoothMuscle', 'vessels', 'Smooth muscle', 93, 'wave', 'rose', (m) => ({
    tracks: [m.cell('muscle', 0.97, 1)],
  }))
  add('axon', 'vessels', 'Myelinated axon', 62, 'bend', 'earth', (m) => ({
    tracks: [...m.band(0.24), m.cell('axon', 1.46, 1)],
    pins: [m.pin('branch', 0.985, 0, 0.7, { size: 0.78 })],
  }))
  add('bundle', 'vessels', 'Nerve bundle', 74, 'bend', 'earth', (m) => ({
    tracks: [
      m.bar(0, 1.15),
      ...[-0.45, -0.15, 0.15, 0.45].map((x, i) => m.bar(x, 0.22, i % 2 ? 2 : 0)),
      m.line(-0.57, 0.026),
      m.line(0.57, 0.026),
    ],
  }))
  add('varicose', 'vessels', 'Variable-width tube', 72, 'wave', 'lagoon', (m) => ({
    tracks: m.band(1),
    profile: [
      [0, 0.55],
      [0.29, 1.2],
      [0.53, 0.61],
      [0.78, 1.5],
      [1, 0.8],
    ],
  }))
  BrushStructures.register(add)
  add('collagen', 'fibers', 'Collagen fiber', 44, 'bend', 'lagoon', (m) => ({
    tracks: [0, 1, 2].map((tone, i) =>
      m.layer('wave', 0, 0.113, tone, { step: 1.75, phase: i / 3, amplitude: 0.23 }),
    ),
  }))
  add('fibrils', 'fibers', 'Fibril bundle', 52, 'wave', 'lilac', (m) => ({
    tracks: [m.row('fiber', 0, 1, 1, 0, { phase: 0.5 })],
  }))
  add('actin', 'fibers', 'Actin filament', 52, 'wave', 'rose', (m) => ({
    tracks: [m.row('actin', 0, 1, 0.61, 0, { detail: m.second })],
  }))
  add('tubule', 'fibers', 'Microtubule', 70, 'line', 'blue', (m) => ({
    tracks: [-0.285, 0, 0.285].map((x, i) =>
      m.row('tubulin', x, 1, 0.64, 0, { detail: m.second, phase: i % 2 ? 0.13 : 0.5 }),
    ),
  }))
  add('motor', 'fibers', 'Motor on a filament', 61, 'bend', 'ocean', (m) => ({
    tracks: [
      m.row('tubulin', 0.15, 1, 0.64, 0, { detail: m.second }),
      m.row('tubulin', -0.15, 1, 0.64, 0, { detail: m.second, phase: 0.16 }),
    ],
    pins: [m.pin('myosin', 0.38, 3, 0, { offset: -0.31 }), m.pin('myosin', 0.73, 2, 0, { offset: -0.31 })],
  }))
  add('intermediate', 'fibers', 'Twisted cable', 57, 'wave', 'earth', (m) => ({
    tracks: [0, 1, 2, 3].map((tone, i) =>
      m.layer('wave', 0, 0.125, tone, { step: 1.35, phase: 0.25 * i, amplitude: 0.25 }),
    ),
  }))
  add('chromatin', 'fibers', 'Beads on a string', 50, 'wave', 'lilac', (m) => ({
    tracks: [m.line(0, 0.058, 0), m.cell('spool', 1.36, 1, 0, 1)],
  }))
  add('antibodies', 'fibers', 'Antibody row', 55, 'bend', 'lagoon', (m) => ({
    tracks: [m.row('fork', 0.39, 1, 0.96, 0)],
  }))
  add('peptide', 'fibers', 'Residue chain', 38, 'wave', 'ocean', (m) => ({
    tracks: [
      m.line(0, 0.066),
      m.row('bead', 0, 0.78, 0.51, 0),
      m.row('hook', 0, 0.58, 1.02, 1),
      m.row('hook', 0, 0.58, 1.02, 2, { flip: true, phase: 0.5 }),
    ],
  }))
  add('polymer', 'fibers', 'Alternating beads', 44, 'bend', 'blue', (m) => ({
    tracks: [m.line(0, 0.08), m.row('pair', 0, 1, 1, 0, { detail: m.second })],
  }))
  add('chain', 'fibers', 'Branched polymer', 48, 'bend', 'lagoon', (m) => ({
    tracks: [
      m.line(0, 0.065),
      m.row('bead', 0, 0.7, 0.54, 0),
      m.row('glycan', 0, 1, 1.08, 2),
      m.row('sugar', 0, 0.86, 1.08, 3, { phase: 0.5, flip: true }),
    ],
  }))
  add('track', 'pattern', 'Track with ticks', 37, 'line', 'graphite', (m) => ({
    tracks: [m.line(0, 0.054), m.row('bar', 0, 0.45, 0.28, 6), m.row('bar', 0, 1, 1.4, 6)],
  }))
  add('flow', 'pattern', 'Flow chevrons', 32, 'bend', 'blue', (m) => ({
    tracks: [m.bar(0, 0.88), m.row('chevron', 0, 0.78, 0.64, 0)],
  }))
  add('arrow', 'pattern', 'Direction markers', 38, 'arc', 'lagoon', (m) => ({
    tracks: [m.line(0, 0.075, 0), m.row('arrow', 0, 0.82, 1.41, 0)],
  }))
  add('lace', 'pattern', 'Diamond chain', 30, 'bend', 'earth', (m) => ({
    tracks: [m.line(0, 0.1), m.row('diamond', 0, 1, 0.88, 0), m.row('dot', 0, 1.18, 0.88, 1)],
  }))
  const forms = {
    line: 'Straight',
    bend: 'Bend',
    arc: 'Arc',
    wave: 'Wave',
    zigzag: 'Zigzag',
    bud: 'Bud',
    corner: 'Elbow',
    circle: 'Ring',
    ellipse: 'Oval',
    bean: 'Bean',
    cell: 'Cell',
    box: 'Box',
    cutaway: 'Open ring',
  }
  const closedForms = ['circle', 'ellipse', 'bean', 'cell', 'box']
  function form(key) {
    one(key, Object.keys(forms))
    const path = {
      line: [
        [0.06, 0.5],
        [0.94, 0.5],
      ],
      bend: [
        [0.08, 0.7],
        [0.27, 0.49],
        [0.5, 0.4],
        [0.73, 0.49],
        [0.92, 0.7],
      ],
      wave: [
        [0.07, 0.5],
        [0.26, 0.28],
        [0.5, 0.5],
        [0.74, 0.72],
        [0.93, 0.5],
      ],
      zigzag: [
        [0.07, 0.5],
        [0.21, 0.23],
        [0.36, 0.74],
        [0.51, 0.23],
        [0.66, 0.74],
        [0.81, 0.23],
        [0.93, 0.5],
      ],
      bud: [
        [0.055, 0.74],
        [0.27, 0.74],
        [0.38, 0.67],
        [0.34, 0.4],
        [0.4, 0.22],
        [0.5, 0.16],
        [0.6, 0.22],
        [0.66, 0.4],
        [0.62, 0.67],
        [0.73, 0.74],
        [0.945, 0.74],
      ],
      corner: [
        [0.1, 0.75],
        [0.56, 0.75],
        [0.68, 0.7],
        [0.75, 0.56],
        [0.75, 0.14],
      ],
      box: [
        [0.13, 0.19],
        [0.87, 0.19],
        [0.87, 0.81],
        [0.13, 0.81],
      ],
      bean: [
        [0.1, 0.53],
        [0.16, 0.22],
        [0.4, 0.29],
        [0.67, 0.17],
        [0.87, 0.24],
        [0.86, 0.6],
        [0.69, 0.81],
        [0.39, 0.83],
        [0.23, 0.73],
      ],
    }
    const count = key === 'cell' ? 18 : key === 'arc' ? 9 : key === 'cutaway' ? 15 : 16
    const points =
      path[key] ||
      Array.from({ length: count }, (_, i) => {
        const s = i / (count - 1),
          a =
            key === 'arc'
              ? Math.PI + Math.PI * s
              : key === 'cutaway'
                ? rad(-58 + 296 * s)
                : (2 * Math.PI * i) / count
        const w =
          key === 'cell'
            ? 0.352 + 0.038 * Math.cos(5 * a) + 0.026 * Math.sin(3 * a)
            : key === 'arc'
              ? 0.416
              : 0.38
        return [
          0.5 + w * Math.cos(a),
          (key === 'arc' ? 0.75 : 0.5) + w * (key === 'arc' ? 1.25 : 1) * Math.sin(a),
        ]
      })
    return { points, closed: closedForms.includes(key), smooth: key !== 'zigzag' && key !== 'box' }
  }
  function preset(id, palette) {
    const r = recipes[one(id, Object.keys(recipes))]
    palette = one(palette || r.palette, Object.keys(colors))
    return validate({ preset: id, palette, ...r.create(materials(palette)) })
  }
  function repaint(v, key) {
    const old = colors[v.palette]
    const tones = colors[one(key, Object.keys(colors))]
    const convert = (c) => (old.includes(c) ? tones[old.indexOf(c)] : c)
    for (const t of [...v.tracks, ...v.pins]) {
      for (const q of [t, ...(t.copies || [])])
        for (const p of q.contours || [])
          for (const k of BrushContours.paints) if (p[k]) p[k] = convert(p[k])
      for (const k of swatches) {
        t[k] = convert(t[k])
        for (const v of t.copies || []) if (v[k]) v[k] = convert(v[k])
      }
    }
    if (v.fill) v.fill = convert(v.fill)
    v.palette = key
    return v
  }
  const catalog = () =>
    Object.values(recipes).map(({ create, ...r }) => ({
      ...r,
      tracks: preset(r.id).tracks.length,
      pins: preset(r.id).pins.length,
    }))

  function spine(o) {
    const points = o.points.map(([x, y]) => [x * o.w, y * o.h]),
      n = points.length,
      closed = o.closed
    const at = (i) => points[closed ? (i + n) % n : Math.min(n - 1, Math.max(0, i))]
    const samples = [{ x: points[0][0], y: points[0][1], d: 0 }],
      mids = []
    let length = 0
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = at(i - 1),
        b = at(i),
        c = at(i + 1),
        d = at(i + 2)
      const steps =
        o.smooth === false ? 2 : o.ribbon ? Math.max(20, Math.min(96, 2 * Math.ceil(380 / n))) : 24
      for (let j = 1; j <= steps; j++) {
        const t = j / steps,
          q = t * t,
          r = q * t
        const [x, y] = [0, 1].map((k) =>
          o.smooth === false
            ? b[k] + (c[k] - b[k]) * t
            : o.tangents
              ? b[k] * (1 - t) ** 3 +
                3 * (1 - t) ** 2 * t * (b[k] + o.tangents[i][1][k] * (k ? o.h : o.w)) +
                3 * (1 - t) * q * (c[k] + o.tangents[(i + 1) % n][0][k] * (k ? o.h : o.w)) +
                r * c[k]
              : 0.5 *
                (2 * b[k] +
                  (c[k] - a[k]) * t +
                  (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * q +
                  (3 * b[k] - a[k] - 3 * c[k] + d[k]) * r),
        )
        const prev = samples.at(-1)
        length += Math.hypot(x - prev.x, y - prev.y)
        samples.push({ x, y, d: length })
        if (j === steps / 2) mids.push([x, y])
      }
    }
    const trace = 'M' + samples.map((p) => p.x.toFixed(2) + ' ' + p.y.toFixed(2)).join('L')
    return { points, n, closed, samples, mids, length, trace }
  }

  function geometry(o) {
    const g = spine(o),
      l = g.length,
      pts = g.samples,
      stops = o.ribbon.profile
    const scale = (s) => {
      if (!stops.length) return 1
      if (s <= stops[0][0]) return stops[0][1]
      for (let i = 1; i < stops.length; i++) {
        const [x0, y0] = stops[i - 1],
          [x1, y1] = stops[i]
        if (s <= x1) {
          const u = (s - x0) / (x1 - x0)
          return y0 + (y1 - y0) * u * u * (3 - 2 * u)
        }
      }
      return stops.at(-1)[1]
    }
    function center(s) {
      const d = (o.closed ? ((s % 1) + 1) % 1 : clamp(0, 1, s)) * l
      let left = 0,
        right = pts.length - 1
      while (right - left > 1) {
        const i = (right + left) >> 1
        if (pts[i].d <= d) left = i
        else right = i
      }
      const a = pts[left],
        b = pts[right],
        k = (d - a.d) / (b.d - a.d || 1)
      return [a.x + k * (b.x - a.x), a.y + k * (b.y - a.y)]
    }
    function at(s) {
      const ds = o.smooth === false ? 0.00001 : Math.min(0.011, Math.max(0.002, 4.2 / (l || 1))),
        [x, y] = center(s),
        a = center(s - ds),
        b = center(s + ds)
      const angle = Math.atan2(b[1] - a[1], b[0] - a[0])
      const unit = scale(s) * o.unit
      const factor = o.flipY ? -unit : unit
      const shift = (offset) => [
        x - Math.sin(angle) * offset * factor,
        y + Math.cos(angle) * offset * factor,
      ]
      return { x, y, angle, unit, shift }
    }
    const gaps = o.ribbon.gaps.map((v) => v.slice())
    for (const k of o.ribbon.pins) {
      if (k.hidden || !k.gap) continue
      const dx = (at(k.at).unit * k.gap) / (2 * (l || 1))
      gaps.push([k.at - dx, k.at + dx])
      if (o.closed && k.at - dx < 0) gaps.push([1 + k.at - dx, 1])
      if (o.closed && k.at + dx > 1) gaps.push([0, k.at + dx - 1])
    }
    function ranges(t) {
      let segments = [[t.start, Math.min(t.end, o.drawProgress ?? 1)]]
      if (!t.ignoreGaps)
        for (const [a, b] of gaps) {
          const result = []
          for (const [x, y] of segments) {
            if (a >= y || b <= x) result.push([x, y])
            else {
              if (a > x) result.push([x, a])
              if (b < y) result.push([b, y])
            }
          }
          segments = result
        }
      return segments.filter(([a, b]) => b - a > 0.00001)
    }
    function closest(x, y) {
      let hit = 0,
        distance = Infinity
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1],
          b = pts[i],
          dx = b.x - a.x,
          dy = b.y - a.y
        const k = clamp(0, 1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1))
        const dist = (x - a.x - k * dx) ** 2 + (y - a.y - k * dy) ** 2
        if (dist < distance) {
          distance = dist
          hit = (a.d + k * (b.d - a.d)) / (l || 1)
        }
      }
      return hit
    }
    return { ...g, at, scale, center, closest, ranges }
  }
  const pt = ([x, y]) => round(x) + ' ' + round(y)
  const chain = (ps, closed = false) => 'M' + ps.map(pt).join('L') + (closed ? 'Z' : '')
  function smooth(ps, closed = true) {
    const size = ps.length,
      get = (i) => ps[closed ? (i + size) % size : clamp(0, size - 1, i)]
    let d = 'M' + pt(ps[0])
    for (let i = 0; i < size - (closed ? 0 : 1); i++) {
      const a = get(i - 1),
        b = ps[i],
        c = get(i + 1),
        f = get(i + 2)
      const u = [b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6],
        v = [c[0] - (f[0] - b[0]) / 6, c[1] - (f[1] - b[1]) / 6]
      d += 'C' + pt(u) + ' ' + pt(v) + ' ' + pt(c)
    }
    return d + (closed ? 'Z' : '')
  }
  function stripes(o, t, g, add) {
    const freq = Math.max(1, Math.min(300, Math.round(g.length / Math.max(1, t.step * o.unit * o.spacing))))
    const count = Math.max(
      48,
      Math.min(1900, Math.ceil(Math.max(g.length / 3, t.kind === 'wave' ? freq * 18 : 0))),
    )
    const wave = (s) => (t.kind === 'wave' ? t.amplitude * Math.sin(Math.PI * 2 * (s * freq + t.phase)) : 0)
    const single = (a, b) => {
      const closed = o.closed && a === 0 && b === 1
      const steps = Math.max(1, Math.ceil(count * (b - a)))
      const hi = [],
        lo = []
      for (let j = 0; j <= steps; j++) {
        const s = a + ((b - a) * j) / steps
        const h = g.at(s),
          offset = t.offset + wave(s)
        hi.push(h.shift(offset - t.size / 2))
        lo.push(h.shift(offset + t.size / 2))
      }
      const d = closed ? chain(hi, true) + chain(lo.reverse(), true) : chain(hi.concat(lo.reverse()), true)
      const border = t.kind === 'band' && t.width ? o.unit * t.width : 0
      add(d, t.color, border ? t.edge : 'none', border, 0)
    }
    for (const [a, b] of g.ranges(t)) {
      if (t.kind === 'zip') {
        for (let i = -1; i <= freq; i++) {
          const left = (i + t.phase) / freq,
            right = left + 0.55 / freq
          if (left < b && right > a) single(Math.max(a, left), Math.min(b, right))
        }
      } else single(a, b)
    }
  }
  // Evaluate the library shape in an unrotated frame with tagged paint
  // channels. The same point order is used by the inspector and renderer.
  const numbered = (count, ...names) =>
    Array.from({ length: count }, (_, i) => names.map((name) => name + ' ' + (i + 1))).flat()
  const paired = (a, b, ...names) => [a, b].flatMap((side) => names.map((name) => side + ' ' + name))
  const halves = (...names) => paired('Upper', 'Lower', ...names)
  const sides = (...names) => paired('Left', 'Right', ...names)
  const cellParts = ['Cell body', 'Nucleus', 'Nucleolus']
  const spineParts = ['Spine', 'Contact', 'Highlight']
  const poreParts = ['Left wall', 'Right wall', 'Left inset', 'Right inset']
  const contourNames = {
    lipid: ['Left tail', 'Right tail', 'Head'],
    kink: ['Left tail', 'Bent tail', 'Head'],
    sphingo: ['Left tail', 'Right tail', 'Head', 'Head group'],
    dot: ['Head group'],
    sterol: ['Tail', 'Core', 'Head'],
    sugar: ['Chain', ...numbered(4, 'Sugar')],
    glycan: ['Chain', 'Branch', ...numbered(4, 'Sugar'), ...numbered(2, 'Branch sugar')],
    pore: poreParts,
    gate: [...poreParts, 'Gate', 'Gate tail'],
    pump: ['Outer body', 'Inner fold', 'Inset'],
    receptor: ['Stem outline', 'Stem', 'Tail', 'Head', 'Highlight'],
    anchor: ['Stem outline', 'Stem', 'Head', 'Highlight'],
    fork: [...sides('chain outline', 'chain'), ...sides('arm outline', 'arm'), 'Bridge'],
    helix: numbered(5, 'Helix outline', 'Helix', 'Turn').slice(0, -1),
    bead: ['Bead'],
    pair: ['Left bead', 'Right bead'],
    spool: ['Core', ...numbered(3, 'Strand outline', 'Strand')],
    hook: ['Stem', 'Head'],
    actin: ['First subunit', 'Second subunit'],
    tubulin: ['First subunit', 'Second subunit'],
    subunit: ['Subunit'],
    myosin: [...numbered(2, 'Stem outline', 'Stem'), 'Left foot', 'Right foot', 'Head'],
    column: cellParts,
    cube: cellParts,
    tile: cellParts.slice(0, 2),
    goblet: [...cellParts, ...numbered(6, 'Granule')],
    cilia: numbered(6, 'Cilium'),
    villi: numbered(6, 'Microvillus outline', 'Microvillus'),
    cell: [...cellParts, ...numbered(2, 'Granule')],
    red: ['Cell body', 'Pale center'],
    endothelium: cellParts.slice(0, 2),
    muscle: cellParts.slice(0, 2),
    axon: ['Sheath', ...halves('stripe', 'edge'), 'Nucleus'],
    branch: numbered(3, 'Branch outline', 'Branch', 'Tip'),
    neckSpine: spineParts,
    fineSpine: spineParts,
    stubSpine: spineParts,
    bouton: ['Terminal', 'Contact', ...numbered(7, 'Vesicle')],
    sheath: [...halves('wrap', ...numbered(3, 'stripe')), 'Nucleus', 'Nuclear detail'],
    swelling: ['Swelling', ...numbered(5, 'Granule')],
    cadherin: halves('arm outline', 'arm', ...numbered(4, 'domain'), 'anchor'),
    desmosome: halves(
      ...numbered(6, 'fiber'),
      ...numbered(3, 'link outline', 'link', 'tip'),
      'plaque',
      'plaque edge',
    ),
    connexon: halves('wall', 'channel', 'highlight'),
    seal: halves('loop outline', 'loop', 'tip'),
    integrin: [...sides('chain outline', 'chain', 'head', 'tip'), 'Anchor'],
    laminin: [...sides('arm outline', 'arm', 'tip'), 'Stem outline', 'Stem', ...numbered(3, 'Terminal')],
    proteoglycan: [
      ...numbered(6, 'Left branch', 'Left tip', 'Right branch', 'Right tip'),
      'Core outline',
      'Core',
      'Base',
    ],
    bandedFiber: ['Fibril', ...numbered(3, 'Wide stripe', 'Dark stripe', 'Light stripe')],
    tie: numbered(2, 'Link outline', 'Link', 'Top end', 'Bottom end'),
    osteocyte: [...numbered(9, 'Process outline', 'Process', 'Branch'), 'Cell body', 'Nucleus'],
    columnStack: ['Outer wall', ...numbered(3, 'Cell', 'Nucleus')],
    adipocyte: ['Cell body', 'Lipid droplet', 'Nucleus', 'Highlight'],
    hair: ['Bristle'],
    fiber: numbered(5, 'Fiber outline', 'Fiber'),
    globule: ['Granule', 'Highlight'],
    triangle: ['Triangle'],
    diamond: ['Diamond'],
    cross: ['Cross'],
    bar: ['Tick'],
    arrow: ['Arrowhead'],
    chevron: ['Chevron'],
  }
  const originals = new Map()
  function original(kind) {
    if (!originals.has(kind)) originals.set(kind, outlines(kind))
    return originals.get(kind)
  }
  function outlines(kind, width = 0.018) {
    one(kind, icons)
    const result = [],
      unit = 1000
    const style = {
      kind,
      width: n(width, 0, 0.16),
      size: 1,
      turn: 0,
      offset: 0,
      color: 'color',
      edge: 'edge',
      detail: 'detail',
    }
    motif(
      {},
      style,
      { unit, angle: 0, shift: () => [0, 0] },
      0,
      (d, fill, stroke, w, part) => {
        const contour = BrushContours.capture(d, unit)
        result.push({
          part,
          name: contourNames[kind]?.[part] || (contour.closed ? 'Shape ' : 'Line ') + (part + 1),
          ...contour,
          fill,
          stroke,
          width: w / unit,
          hidden: false,
        })
      },
      true,
    )
    return result
  }
  function validateContours(value, kind) {
    check(!lines.includes(kind), 'Choose a repeated shape or a marker to change its contours.')
    return BrushContours.validate(value, original(kind).length)
  }
  function target(o, a) {
    const section = one(a.section || 'tracks', ['tracks', 'pins'])
    const rows = o.ribbon[section]
    const t = rows[index(a.index, rows)]
    check(!lines.includes(t.kind), 'Choose a repeated shape or marker. Bands and lines follow the stroke.')
    if (a.copy == null) return { style: t, row: t }
    check(section === 'tracks', 'Choose a layer to edit one repeat.')
    const n = frequencies(o, spine(o))[a.index]
    check(n, 'Choose a visible layer with repeated motifs.')
    const { last, changes } = slots(t, n, o.closed)
    check(Number.isInteger(a.copy) && a.copy >= 0 && a.copy <= last, 'Choose an existing repeat.')
    const edit = changes.get(a.copy)?.edit
    return { style: copyStyle(t, edit), row: edit }
  }
  function inspectMotif(o, a) {
    const { style: t, row } = target(o, a)
    const parts = BrushContours.joined(outlines(t.kind, t.width), t.contours)
    const edits = structuredClone(row?.contours || [])
    return {
      kind: t.kind,
      name: alphabet[t.kind],
      color: t.color,
      edge: t.edge,
      detail: t.detail,
      parts: structuredClone(parts),
      edits,
      bounds: BrushContours.bounds(parts),
      units:
        'Local brush units before placement and rotation. Points are [x,y,inX,inY,outX,outY]. Handles are offsets from each point. Positive y goes down.',
    }
  }
  function reshape(o, a) {
    const model = inspectMotif(o, a)
    const list = BrushContours.change(model.edits, model.parts, a)
    if (a.copy != null)
      return changeCopy(o, {
        action: 'editCopy',
        index: a.index,
        copy: a.copy,
        values: { contours: list.length ? list : null },
      })
    const { row } = target(o, a)
    if (list.length) row.contours = list
    else delete row.contours
  }
  // Kind-specific geometry must never be attached to a different motif.
  function changeKind(t, kind) {
    if (t.kind !== kind) {
      delete t.contours
      for (const row of t.copies || []) if (!row.kind) delete row.contours
      if (t.copies) {
        t.copies = t.copies.filter((row) => Object.keys(row).length > 1)
        if (!t.copies.length) delete t.copies
      }
      t.kind = kind
    }
  }
  function motif(o, t, h, jitter, add, inspect = false) {
    const { color: c, detail: d, edge: e } = t
    const u = h.unit * t.size * (1 + jitter * 0.5),
      rot = (o.follow === false ? 0 : h.angle) + rad((o.offset || 0) + t.turn + 18 * jitter)
    const cos = Math.cos(rot),
      sin = Math.sin(rot),
      [x, y] = h.shift(t.offset + jitter * 0.23)
    const sign = (t.flip ? -1 : 1) * (o.flipY ? -1 : 1)
    const project = ([a, b]) => [x + u * (cos * a - sin * b * sign), y + u * (sin * a + cos * b * sign)]
    const w = t.width * u
    let level = 0
    const draw = (path, color, stroke, width = w) => {
      const index = level++
      if (inspect) return add(path, color, stroke, width, index)
      const part = t.contours?.find((v) => v.part === index)
      if (part?.hidden) return
      if (part) {
        if (part.nodes || part.closed != null)
          path = BrushContours.path(
            part.nodes ?? original(t.kind)[index].nodes,
            part.closed ?? path.endsWith('Z'),
            (q) => pt(project(q)),
          )
        if (part.width != null) width = part.width * u
        if (part.fill) color = BrushContours.resolve(t, part.fill)
        if (part.stroke) stroke = BrushContours.resolve(t, part.stroke)
      }
      if (color === 'none' && (!width || stroke === 'none')) return
      add(path, color, width > 0 ? stroke : 'none', width, index)
    }
    const poly = (ps, color = c, edge = e, width = w) =>
      draw(chain(ps.map(project), true), color, edge, width)
    const organic = (ps, color = c, edge = e, width = w) =>
      draw(smooth(ps.map(project)), color, edge, width)
    const line = (ps, color = e, width = w, curved = false) => {
      draw(curved ? smooth(ps.map(project), false) : chain(ps.map(project)), 'none', color, width)
    }
    const orb = (x, y, rx, ry = rx, color = c, edge = e, width = w) => {
      const k = 0.55228475
      const xy = (a, b) => pt(project([x + a * rx, y + b * ry]))
      let s = 'M' + xy(1, 0)
      for (const [a, b, i, j, p, q] of [
        [1, k, k, 1, 0, 1],
        [-k, 1, -1, k, -1, 0],
        [-1, -k, -k, -1, 0, -1],
        [k, -1, 1, -k, 1, 0],
      ]) {
        s += 'C' + xy(a, b) + ' ' + xy(i, j) + ' ' + xy(p, q)
      }
      draw(s + 'Z', color, edge, width)
    }
    const rect = (x, y, r, s, color = c, edge = e, width = w) =>
      poly(
        [
          [x - r, y - s],
          [x + r, y - s],
          [x + r, y + s],
          [x - r, y + s],
        ],
        color,
        edge,
        width,
      )
    const both = (fn) => {
      fn(-1)
      fn(1)
    }
    const bar = (ps, color, width, curved = false) => {
      line(ps, e, width + 2 * w, curved)
      line(ps, color, width, curved)
    }
    const nucleus = (r = 0.14, x = 0, y = 0) => {
      orb(x, y, r, r * 0.91, d, e, w * 0.8)
      orb(x + r * 0.16, y - r * 0.13, 0.26 * r, 0.26 * r, e, e, 0)
    }
    const k = t.kind
    if (['lipid', 'kink', 'sphingo'].includes(k)) {
      const bent = k === 'kink'
      both((i) => {
        const sx = 0.041 * i
        const stem =
          bent && i > 0
            ? [
                [sx, -0.34],
                [sx, -0.2],
                [sx + 0.049, -0.14],
                [sx + 0.043, -0.037],
              ]
            : k === 'sphingo'
              ? [
                  [sx, -0.34],
                  [sx + 0.008, -0.15],
                  [sx - 0.014, -0.015],
                ]
              : [
                  [sx, -0.34],
                  [sx, -0.034],
                ]
        line(stem, e, Math.max(w * 1.52, u * 0.021), k === 'sphingo')
      })
      orb(0, -0.415, 0.093, 0.092)
      if (k === 'sphingo') orb(0, -0.547, 0.05, 0.05, d)
    } else if (k === 'dot') orb(0, 0, 0.097)
    else if (k === 'sterol') {
      line(
        [
          [0, -0.394],
          [0, -0.04],
          [0.053, 0.06],
        ],
        e,
        Math.max(w * 1.5, u * 0.024),
      )
      organic([
        [-0.063, -0.32],
        [0.062, -0.32],
        [0.08, -0.14],
        [0.023, -0.082],
        [-0.078, -0.135],
      ])
      orb(0, -0.382, 0.041, 0.046, d)
    } else if (k === 'sugar' || k === 'glycan') {
      const ps = [
        [0, 0],
        [0.03, -0.21],
        [-0.067, -0.4],
        [0.012, -0.586],
        [-0.036, -0.777],
      ]
      line(ps, e, 0.036 * u)
      if (k === 'glycan') line([ps[2], [-0.25, -0.53], [-0.33, -0.74]], e, 0.034 * u)
      ps.slice(1).forEach(([x, y], i) => (i % 2 ? orb(x, y, 0.083) : rect(x, y, 0.067, 0.067, d)))
      if (k === 'glycan') {
        orb(-0.25, -0.53, 0.08, 0.08, c)
        rect(-0.33, -0.74, 0.073, 0.073, d)
      }
    } else if (k === 'pore' || k === 'gate') {
      both((i) =>
        organic(
          [
            [0.045, -0.06],
            [0.093, -0.47],
            [0.23, -0.594],
            [0.357, -0.51],
            [0.293, -0.155],
            [0.34, 0.423],
            [0.225, 0.579],
            [0.09, 0.43],
          ].map(([x, y]) => [i * x, y]),
        ),
      )
      both((i) =>
        line(
          [
            [i * 0.182, -0.46],
            [i * 0.135, -0.12],
            [i * 0.171, 0.31],
            [i * 0.18, 0.41],
          ],
          d,
          0.047 * u,
          true,
        ),
      )
      if (k === 'gate') {
        orb(0, 0.32, 0.184, 0.128, d)
        line(
          [
            [0.19, 0.46],
            [0.274, 0.62],
            [0.02, 0.52],
            [0, 0.44],
          ],
          e,
          w,
          true,
        )
      }
    } else if (k === 'pump') {
      organic([
        [-0.335, -0.388],
        [-0.27, -0.564],
        [-0.04, -0.48],
        [0.069, -0.32],
        [0.225, -0.477],
        [0.36, -0.117],
        [0.2, 0.426],
        [-0.046, 0.628],
        [-0.324, 0.46],
        [-0.2, 0.08],
      ])
      organic(
        [
          [-0.049, -0.417],
          [0.159, -0.24],
          [0.085, 0.024],
          [-0.1, 0.187],
          [-0.083, 0.381],
          [-0.23, 0.281],
          [-0.17, 0.032],
          [0.002, -0.16],
        ],
        d,
      )
      orb(0.078, 0.411, 0.08, 0.08, d)
    } else if (k === 'receptor' || k === 'anchor') {
      if (k === 'receptor') {
        bar(
          [
            [0, 0.62],
            [0, -0.66],
          ],
          c,
          0.122 * u,
        )
        line(
          [
            [0, 0.54],
            [-0.16, 0.71],
            [0.052, 0.83],
            [-0.08, 0.96],
          ],
          e,
          w * 1.56,
          true,
        )
        organic(
          [
            [-0.06, -0.55],
            [-0.285, -0.742],
            [-0.24, -1.022],
            [-0.145, -1.01],
            [0, -0.854],
            [0.153, -1.022],
            [0.28, -0.96],
            [0.22, -0.69],
            [0.054, -0.51],
          ],
          c,
        )
        orb(0.018, -0.647, 0.081, 0.074, d, e, 0)
      } else {
        bar(
          [
            [0, 0.045],
            [0, -0.56],
          ],
          c,
          0.098 * u,
        )
        organic([
          [-0.24, -0.64],
          [-0.179, -0.94],
          [0.03, -0.982],
          [0.303, -0.83],
          [0.242, -0.587],
          [0.032, -0.528],
        ])
        orb(0.047, -0.793, 0.089, 0.092, d, e, 0)
      }
    } else if (k === 'fork') {
      both((i) =>
        bar(
          [
            [i * 0.058, 0],
            [i * 0.058, -0.323],
            [i * 0.258, -0.677],
          ],
          c,
          0.083 * u,
        ),
      )
      both((i) =>
        bar(
          [
            [i * 0.238, -0.335],
            [i * 0.391, -0.605],
          ],
          d,
          0.074 * u,
        ),
      )
      line(
        [
          [-0.116, -0.21],
          [0.116, -0.21],
        ],
        e,
        w,
      )
    } else if (k === 'helix') {
      for (let i = 0; i < 5; i++) {
        const x = -0.24 + i * 0.12
        bar(
          [
            [x - 0.04, -0.38],
            [x + 0.045, 0.38],
          ],
          i % 2 ? c : d,
          0.085 * u,
        )
        if (i !== 4)
          line(
            [
              [x + 0.03, i % 2 ? -0.4 : 0.4],
              [x + 0.06, i % 2 ? -0.53 : 0.53],
              [x + 0.096, i % 2 ? -0.4 : 0.4],
            ],
            e,
            w,
            true,
          )
      }
    } else if (k === 'bead') orb(0, 0, 0.3)
    else if (k === 'pair') {
      orb(-0.24, 0, 0.249)
      orb(0.24, 0, 0.249, 0.249, d)
    } else if (k === 'spool') {
      orb(0, 0, 0.425, 0.365)
      for (let i = 0; i < 3; i++) {
        const y = -0.19 + i * 0.19
        bar(
          [
            [-0.38, y + 0.075],
            [-0.08, y + 0.084],
            [0.28, y - 0.022],
            [0.38, y - 0.08],
          ],
          d,
          u * 0.06,
          true,
        )
      }
    } else if (k === 'hook') {
      line(
        [
          [0, 0],
          [0.033, -0.33],
          [0.269, -0.43],
        ],
        e,
        u * 0.053,
      )
      orb(0.27, -0.46, 0.136)
    } else if (k === 'actin') {
      orb(-0.145, -0.113, 0.202, 0.191)
      orb(0.145, 0.116, 0.202, 0.19, d)
    } else if (k === 'tubulin') {
      orb(-0.162, 0, 0.174, 0.149)
      orb(0.16, 0, 0.174, 0.149, d)
    } else if (k === 'subunit')
      poly([
        [-0.29, 0.19],
        [-0.44, -0.051],
        [-0.251, -0.382],
        [0.21, -0.37],
        [0.435, -0.055],
        [0.29, 0.19],
      ])
    else if (k === 'myosin') {
      bar(
        [
          [-0.2, -0.08],
          [-0.115, -0.32],
          [0.102, -0.54],
          [0.06, -0.98],
        ],
        c,
        0.057 * u,
        true,
      )
      bar(
        [
          [0.22, -0.074],
          [0.164, -0.26],
          [-0.008, -0.49],
          [0.19, -0.98],
        ],
        c,
        0.057 * u,
        true,
      )
      both((i) => orb(i * 0.186, -0.094, 0.14, 0.088))
      orb(0.14, -1.113, 0.31, 0.29, d)
    } else if (k === 'column' || k === 'cube') {
      const r = k === 'cube' ? 0.397 : 0.252,
        y = k === 'cube' ? 0.39 : 0.51
      organic([
        [-r, -y * 0.9],
        [-r * 0.67, -y],
        [r * 0.67, -y],
        [r, -y * 0.9],
        [r * 0.94, 0.016],
        [r, 0.87 * y],
        [0.67 * r, y],
        [-0.7 * r, y],
        [-r, 0.87 * y],
        [-r * 0.94, 0.006],
      ])
      nucleus(r * 0.57, 0.017, y * 0.21)
    } else if (k === 'tile' || k === 'endothelium') {
      const r = k === 'tile' ? 0.51 : 0.58
      organic([
        [-r, -0.048],
        [-0.23, -0.123],
        [0.002, -0.155],
        [0.29, -0.108],
        [r, -0.026],
        [r * 0.94, 0.093],
        [0.25, 0.134],
        [-0.21, 0.122],
        [-r * 0.91, 0.091],
      ])
      orb(0, 0, 0.174, 0.084, d)
    } else if (k === 'goblet') {
      organic([
        [-0.17, -0.54],
        [-0.284, -0.338],
        [-0.255, -0.026],
        [-0.082, 0.175],
        [-0.165, 0.46],
        [0.13, 0.495],
        [0.09, 0.135],
        [0.287, -0.165],
        [0.174, -0.546],
      ])
      nucleus(0.083, 0, 0.326)
      for (const [x, y] of [
        [-0.105, -0.39],
        [0.086, -0.36],
        [0, -0.214],
        [-0.126, -0.18],
        [0.125, -0.155],
        [-0.022, -0.048],
      ])
        orb(x, y, 0.063, 0.071, d, e, w * 0.55)
    } else if (k === 'cilia' || k === 'villi') {
      for (let j = 0; j < 6; j++) {
        const a = (j - 2.5) * 0.084,
          b = j % 2 ? 0.02 : -0.02
        if (k === 'villi')
          bar(
            [
              [a, 0],
              [a, -0.158 - b],
            ],
            c,
            u * 0.043,
          )
        else
          line(
            [
              [a, 0],
              [a - 0.02, -0.16],
              [a + 0.09 + b, -0.32],
              [a + 0.06, -0.426 + b],
            ],
            e,
            u * 0.022,
            true,
          )
      }
    } else if (k === 'cell') {
      orb(0, 0, 0.466, 0.458)
      nucleus(0.275, -0.018, 0.025)
      orb(0.245, -0.205, 0.038, 0.038, d, e, 0)
      orb(0.309, -0.078, 0.04, 0.04, d, e, 0)
    } else if (k === 'red') {
      orb(0, 0, 0.474, 0.342)
      orb(0, 0, 0.259, 0.161, d, e, 0)
    } else if (k === 'muscle') {
      organic([
        [-0.56, 0],
        [-0.23, -0.109],
        [0.046, -0.139],
        [0.336, -0.078],
        [0.55, 0.007],
        [0.183, 0.119],
        [-0.15, 0.095],
      ])
      orb(0.008, 0.002, 0.171, 0.047, d)
    } else if (k === 'axon') {
      organic([
        [-0.61, -0.22],
        [-0.435, -0.346],
        [0.46, -0.347],
        [0.613, -0.17],
        [0.57, 0.246],
        [0.31, 0.332],
        [-0.41, 0.331],
        [-0.617, 0.187],
      ])
      both((i) => {
        line(
          [
            [-0.438, i * 0.237],
            [0.447, i * 0.237],
          ],
          d,
          u * 0.04,
        )
        line(
          [
            [-0.485, i * 0.145],
            [0.49, i * 0.145],
          ],
          e,
          u * 0.02,
        )
      })
      orb(0.11, -0.292, 0.124, 0.076, d)
    } else if (k === 'branch') {
      for (const i of [-1, 0, 1]) {
        bar(
          [
            [-0.38, 0],
            [0, i * 0.063],
            [0.154, i * 0.291],
            [0.4, i * 0.429],
          ],
          c,
          u * 0.048,
          true,
        )
        orb(0.43, i * 0.434, 0.127, 0.073, d)
      }
    } else if (Object.hasOwn(BrushStructures.names, k)) {
      BrushStructures.motif(k, { c, d, e, u, w, orb, line, organic, rect, bar, both })
    } else if (k === 'hair') {
      line(
        [
          [0, 0.01],
          [-0.1, -0.28],
          [0.142, -0.7],
          [0.06, -0.968],
        ],
        e,
        Math.max(w, u * 0.043),
        true,
      )
    } else if (k === 'fiber') {
      for (let i = 0; i < 5; i++) {
        const b = (i - 2) * 0.105
        const a = [
          [-0.5, b],
          [-0.24, b - 0.12],
          [0, b],
          [0.24, b + 0.12],
          [0.5, b],
        ]
        bar(a, i % 2 ? d : c, 0.068 * u, true)
      }
    } else if (k === 'globule') {
      organic([
        [-0.46, -0.054],
        [-0.36, -0.37],
        [-0.17, -0.267],
        [0.08, -0.415],
        [0.323, -0.286],
        [0.369, 0.035],
        [0.46, 0.234],
        [0.225, 0.345],
        [0.025, 0.239],
        [-0.248, 0.36],
        [-0.36, 0.137],
      ])
      orb(0.132, -0.104, 0.13, 0.115, d, e, 0)
    } else if (k === 'triangle')
      poly([
        [0, -0.45],
        [0.42, 0.335],
        [-0.42, 0.335],
      ])
    else if (k === 'diamond')
      poly([
        [0, -0.46],
        [0.38, 0],
        [0, 0.46],
        [-0.38, 0],
      ])
    else if (k === 'cross')
      poly([
        [-0.133, -0.46],
        [0.133, -0.46],
        [0.133, -0.135],
        [0.46, -0.135],
        [0.46, 0.135],
        [0.133, 0.135],
        [0.133, 0.46],
        [-0.133, 0.46],
        [-0.133, 0.135],
        [-0.46, 0.135],
        [-0.46, -0.135],
        [-0.133, -0.135],
      ])
    else if (k === 'bar') rect(0, 0, 0.028, 0.417)
    else if (k === 'arrow')
      poly([
        [-0.373, -0.332],
        [0.371, 0],
        [-0.373, 0.332],
        [-0.226, 0],
      ])
    else if (k === 'chevron')
      poly([
        [-0.312, -0.368],
        [-0.042, -0.368],
        [0.292, 0],
        [-0.042, 0.368],
        [-0.312, 0.368],
        [0.022, 0],
      ])
  }
  function frequencies(o, g) {
    const units = o.ribbon.tracks.map((t) =>
      lines.includes(t.kind) || t.hidden
        ? 0
        : Math.max(1, Math.min(460, Math.round(g.length / Math.max(0.5, t.step * o.unit * o.spacing)))),
    )
    const rate = Math.min(1, 2400 / (units.reduce((a, b) => a + b, 0) || 1))
    return units.map((n) => (n ? Math.max(o.closed ? 3 : 1, Math.floor(n * rate)) : 0))
  }
  // An override follows the closest original repeat in arc length as spacing,
  // path length or count changes. Keep displaced edits for later expansion.
  function slots(t, n, closed) {
    const phase = ((t.phase % 1) + 1) % 1
    const last = closed || phase > 1e-8 * n ? n - 1 : n
    const anchor = (i) => clamp(0, 1, (i + phase) / n)
    const changes = new Map()
    for (const [index, edit] of (t.copies || []).entries()) {
      const candidate = Math.round(edit.at * n - phase)
      const i = closed ? ((candidate % n) + n) % n : clamp(0, last, candidate)
      const delta = Math.abs(edit.at - anchor(i))
      const distance = closed ? Math.min(delta, 1 - delta) : delta
      const previous = changes.get(i)
      if (!previous || distance < previous.distance) changes.set(i, { index, distance, edit })
    }
    return { anchor, changes, last }
  }
  function changeCopy(o, options) {
    const { index: layer, copy, action, values } = options
    const layers = o.ribbon.tracks
    if (action === 'resetCopies' && layer == null) {
      for (const t of layers) delete t.copies
      return
    }
    const t = layers[index(layer, layers)]
    if (action === 'resetCopies') {
      delete t.copies
      return
    }
    const n = frequencies(o, spine(o))[layer]
    check(n, 'Choose a visible layer with repeated motifs.')
    const { last, anchor, changes } = slots(t, n, o.closed)
    check(
      Number.isInteger(copy) && copy >= 0 && copy <= last,
      'Choose a repeat on this layer. Inspect the brush to see copy numbers.',
    )
    const current = changes.get(copy)
    const item = { ...(current?.edit || { at: anchor(copy) }) }
    if (action === 'editCopy') {
      fields(values, copyKeys)
      if (values.position != null)
        check(
          geometry(o)
            .ranges(t)
            .some(([a, b]) => values.position >= a && values.position <= b),
          'Choose a position on the visible part of this layer.',
        )
      if (Object.hasOwn(values, 'kind') && (values.kind ?? t.kind) !== (item.kind ?? t.kind))
        delete item.contours
      for (const [key, v] of Object.entries(values)) {
        if (v === null) delete item[key]
        else item[key] = v
      }
    }
    const next = [...(t.copies || [])]
    if (current) next.splice(current.index, 1)
    if (action === 'editCopy' && Object.keys(item).length > 1) next.push(item)
    if (next.length) t.copies = overrides(next, t.kind)
    else delete t.copies
  }
  function copyStyle(track, edit) {
    const { copies, ...base } = track
    if (!edit) return base
    const { at, position, ...style } = edit
    const combined = { ...base, ...style }
    if (combined.kind !== base.kind) {
      if (!style.contours) delete combined.contours
    } else if (style.contours && base.contours)
      combined.contours = BrushContours.joined(base.contours, style.contours)
    return combined
  }
  function compile(o, individual = false) {
    const r = o.ribbon,
      g = geometry(o)
    const paths = [],
      positions = [],
      copies = [],
      counts = []
    let cursor = 0,
      total = 0
    const begin = (category, index, label) => {
      const batches = new Map(),
        instance = cursor
      const add = (d, fill, stroke, width, order) => {
        if (!d) return
        const weight = stroke === 'none' ? 0 : clamp(0.1, 100, round(width))
        const key = [order, fill, stroke, weight].join('.')
        let a = batches.get(key)
        if (!a || a.d.length + d.length > 90000) {
          a = { d: '', fill, stroke, weight, category, index, label, order, instance }
          batches.set(key, a)
          paths.push(a)
        }
        a.d += d
      }
      return add
    }
    const start = begin('fill', 0, 'Interior')
    if (o.closed && r.fill && (o.drawProgress ?? 1) > 0.72) {
      start(g.trace + 'Z', r.fill, 'none', 0, 0)
      if (o.drawProgress != null) paths.at(-1).alpha = Math.min(1, (o.drawProgress - 0.72) / 0.28)
    }
    const rates = frequencies(o, g)
    let state = (r.seed * 37 + 233) >>> 0
    const random = () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      return state / 2147483648 - 1
    }
    for (const [index, t] of r.tracks.entries()) {
      cursor++
      counts.push(0)
      if (t.hidden) continue
      const label = alphabet[t.kind]
      const layer = begin('tracks', index, label)
      if (lines.includes(t.kind)) {
        stripes(o, t, g, layer)
        counts[index] = 1
        continue
      }
      const n = rates[index]
      const { anchor, changes, last } = slots(t, n, o.closed)
      const pieces = g.ranges(t)
      for (let i = 0; i <= n; i++) {
        const z = random()
        if (i > last) continue
        const base = anchor(i)
        const edit = changes.get(i)?.edit
        const s = edit?.position ?? base
        if (!pieces.some(([a, b]) => s >= a && s <= b)) continue
        const stamp = edit ? copyStyle(t, edit) : t
        const h = g.at(s)
        const separate = individual || !!edit
        if (separate) cursor++
        const [x, y] = h.shift(stamp.offset + z * t.jitter * 0.23)
        const position = {
          track: index,
          copy: i,
          at: s,
          x,
          y,
          ...(edit ? { edited: true, anchor: base } : {}),
        }
        if (individual)
          copies.push({
            ...position,
            instance: cursor,
            anchor: base,
            hidden: stamp.hidden,
            edit,
            kind: stamp.kind,
          })
        if (stamp.hidden) continue
        motif(o, stamp, h, z * t.jitter, separate ? begin('tracks', index, alphabet[stamp.kind]) : layer)
        counts[index]++
        positions.push(position)
        total++
      }
    }
    for (const [i, t] of r.pins.entries()) {
      cursor++
      if (t.hidden || (o.drawProgress != null && t.at > o.drawProgress)) continue
      const h = g.at(t.at)
      motif(o, t, h, 0, begin('pins', i, alphabet[t.kind]))
      const [x, y] = h.shift(t.offset)
      positions.push({ pin: i, at: t.at, x, y })
      total++
    }
    paths.sort((a, b) => a.instance - b.instance || a.order - b.order)
    return {
      paths,
      positions,
      counts,
      total,
      length: g.length,
      geometry: g,
      ...(individual ? { copies } : {}),
    }
  }
  function svg(output, editable = false) {
    return (
      '<g stroke-linejoin="round" stroke-linecap="round">' +
      output.paths
        .map(
          (p) =>
            '<path' +
            (editable && p.category === 'tracks' ? ' data-ink-instance="' + p.instance + '"' : '') +
            ' d="' +
            p.d +
            '" fill="' +
            p.fill +
            '"' +
            (p.alpha == null ? '' : ' fill-opacity="' + p.alpha + '"') +
            (p.stroke === 'none' ? '' : ' stroke="' + p.stroke + '" stroke-width="' + p.weight + '"') +
            '/>',
        )
        .join('') +
      '</g>'
    )
  }
  // The drawing code only emits absolute M, L, C and Z commands.
  // Include control points and stroke radii so even curved tips fit the swatch.
  function bounds({ paths }) {
    let left = Infinity,
      top = Infinity,
      right = -Infinity,
      bottom = -Infinity
    for (const { d, weight } of paths) {
      const half = weight / 2
      for (const pair of d.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)) {
        const x = Number(pair[1]),
          y = Number(pair[2])
        left = Math.min(left, x - half)
        top = Math.min(top, y - half)
        right = Math.max(right, x + half)
        bottom = Math.max(bottom, y + half)
      }
    }
    return Number.isFinite(left) ? { x: left, y: top, width: right - left, height: bottom - top } : null
  }
  function matches(v, query = '') {
    if (!query) return true
    const art = preset(v.id)
    const tags = [
      v.id,
      v.label,
      v.category,
      BrushStructures.keywords[v.id] || '',
      ...[...art.tracks, ...art.pins].map((t) => alphabet[t.kind]),
    ]
    const label = tags.join(' ').toLowerCase().replace(/[–-]/g, ' ')
    return String(query)
      .toLowerCase()
      .split(/[\s–-]+/)
      .every((s) => label.includes(s))
  }
  function draw(o, edit) {
    const data = compile(o)
    return (
      svg(data) +
      (edit
        ? '<path d="' +
          data.geometry.trace +
          '" fill="none" stroke="transparent" stroke-width="' +
          Math.max(o.unit, 14) +
          '"/>'
        : '')
    )
  }
  function release(o, a = {}) {
    const l = compile(o, a.individual)
    check(l.paths.length && l.paths.length <= 1500, 'Choose fewer elements or release by layer.')
    const groups = new Map()
    return l.paths.map((p) => {
      const group = a.individual ? p.instance : p.category + '.' + p.index
      if (!groups.has(group)) groups.set(group, uid())
      const shape = {
        kind: 'path',
        id: uid(),
        color: p.fill === 'none' ? p.stroke : p.fill,
        x: o.x,
        y: o.y,
        w: o.w,
        h: o.h,
        rot: o.rot || 0,
        opacity: o.opacity ?? 1,
        layerName: p.label + ' · ' + (p.index + 1),
        d: p.d,
        matrix: [1 / o.w, 0, 0, 1 / o.h, 0, 0],
        group: groups.get(group),
        join: 'round',
        cap: 'round',
      }
      if (o.group) LayerTree.put(shape, [...LayerTree.path(o), { id: shape.group }])
      if (p.fill === 'none') shape.noFill = true
      if (p.stroke !== 'none') {
        shape.stroke = p.stroke
        shape.weight = p.weight
      }
      return PathStudio.data(PathStudio.from(shape), shape)
    })
  }

  function guidePath(source, a) {
    const paths = PathStudio.paths(PathStudio.from(source))
    const path = paths[index(a.index ?? 0, paths)]
    const pad = n(a.pad ?? 1.25 * a.unit, 0, 5000)
    const b = path.bounds,
      width = Math.max(1, b.width + 2 * pad),
      height = Math.max(1, b.height + 2 * pad)
    const count = Math.floor(
      n(a.samples ?? Math.max(10, Math.min(64, Math.ceil(path.length / 16))), path.closed ? 3 : 2, 64),
    )
    check(path.length > 0.001, 'Select a longer curve.')
    const x = b.center.x - width / 2,
      y = b.center.y - height / 2
    const points = Array.from({ length: count }, (_, i) => {
      const p =
        path.getPointAt((path.length * i) / (path.closed ? count : count - 1)) || path.lastSegment.point
      return [clamp(0, 1, (p.x - x) / width), clamp(0, 1, (p.y - y) / height)]
    })
    return { x, y, w: width, h: height, points, smooth: true, closed: path.closed, rot: 0 }
  }
  const formatKeys = ['points', 'closed', 'smooth', 'unit', 'spacing', 'offset', 'follow', 'flipY', 'rot']
  function format(o, a) {
    if (a.points && !a.tangents) delete o.tangents
    for (const k of formatKeys) if (a[k] != null) o[k] = structuredClone(a[k])
    check(
      Array.isArray(o.points) && o.points.length >= (o.closed ? 3 : 2) && o.points.length <= 64,
      'Use two to 64 points or at least three for a closed brush.',
    )
    o.points.forEach((v) => {
      check(Array.isArray(v) && v.length === 2)
      n(v[0], 0, 1)
      n(v[1], 0, 1)
    })
    for (const k of ['closed', 'smooth', 'follow', 'flipY']) if (o[k] != null) bit(o[k])
    n(o.unit, 1, 1000)
    n(o.spacing, 0.4, 4)
    n(o.offset, -360, 360)
    n(o.rot ?? 0, -36000, 36000)
    check(spine(o).length > 0.01, 'Choose distinct positions for the path.')
    return o
  }
  function create(d, a, put, from) {
    const key = one(a.preset || a.ribbon?.preset || 'bilayer', Object.keys(recipes)),
      r = recipes[key]
    const path = a.form || r.path,
      tall = closedForms.includes(path) || ['bud', 'cutaway'].includes(path)
    const dims =
      path === 'circle' || path === 'cell' || path === 'cutaway'
        ? [440, 440]
        : tall
          ? [540, 355]
          : [630, 287]
    const o = put(d, 'strand', a, ...dims, {
      layerName: r.label,
      key: 'unit_bilayer',
      ...form(path),
      spacing: 1,
      offset: 0,
      follow: true,
      unit: r.unit,
      ribbon: a.ribbon ? validate(a.ribbon) : preset(key, a.palette),
    })
    if (a.unit == null) o.unit = clamp(1, 1000, r.unit * Math.min(o.w / dims[0], o.h / dims[1]))
    if (from) Object.assign(o, guidePath(from, { ...a, unit: a.unit ?? o.unit }))
    return format(o, a)
  }
  function revise(o, a) {
    check(o.kind === 'strand' && !o.locked && !o.duplex, 'Select an unlocked repeating brush.')
    const action = a.action || 'set'
    const original = o.ribbon
    let r = structuredClone(o.ribbon || preset(a.preset || 'bilayer', a.palette))
    if (['reshape', 'resetShape'].includes(action)) {
      check(original, 'Choose a biological brush with repeated motifs.')
      reshape({ ...o, ribbon: r }, a)
    } else if (['editCopy', 'resetCopy', 'resetCopies'].includes(action)) {
      check(original, 'Choose a biological brush with repeated motifs.')
      changeCopy({ ...o, ribbon: r }, a)
    } else if (action === 'set') {
      if (a.preset) {
        r = preset(a.preset, a.palette)
        if (!o.layerName || o.layerName === recipes[o.ribbon?.preset]?.label)
          o.layerName = recipes[a.preset].label
      }
      if (a.palette) repaint(r, a.palette)
      if (a.ribbon) r = validate(a.ribbon)
      if (a.values) {
        fields(a.values, ['tracks', 'pins', 'profile', 'gaps', 'fill', 'seed'])
        r = { ...r, ...a.values }
      }
    } else {
      const k = one(a.section, ['tracks', 'pins']),
        l = r[k]
      if (action === 'add') {
        const v = unit(a.values, k === 'pins')
        if (a.index == null || a.index === l.length) l.push(v)
        else l.splice(index(a.index, l), 0, v)
      } else {
        const i = index(a.index, l)
        if (action === 'update') {
          if (a.values?.kind != null) changeKind(l[i], a.values.kind)
          l[i] = unit({ ...l[i], ...a.values }, k === 'pins')
        } else if (action === 'remove') l.splice(i, 1)
        else if (action === 'move') {
          const to = index(a.to, l)
          l.splice(to, 0, l.splice(i, 1)[0])
        } else throw Error('Choose a brush action.')
      }
    }
    o.ribbon = validate(r)
    if (!original) {
      o.key = 'unit_bilayer'
      delete o.placements
      delete o.repeats
      delete o.motif
      delete o.parts
      delete o.partSets
      delete o.inkMap
      delete o.hue
    }
    if (a.form) {
      delete o.tangents
      Object.assign(o, form(a.form))
    }
    return format(o, a)
  }
  function apply(d, items, a) {
    if (a.action === 'release') {
      const created = []
      for (const o of items) {
        check(o.ribbon && !o.locked, 'Select an editable biological brush.')
        const results = release(o, a)
        if (!a.keep) results[0].id = o.id
        check(
          d.things.length + results.length - (a.keep ? 0 : 1) <= 1500,
          'Choose fewer elements or release by layer.',
        )
        d.things.splice(d.things.indexOf(o) + (a.keep ? 1 : 0), a.keep ? 0 : 1, ...results)
        created.push(...results)
      }
      return created
    }
    return items.map((o) => revise(o, a))
  }
  function inspect(o, a = {}) {
    check(o?.ribbon, 'Choose a biological brush.')
    const info = compile(o, true)
    const skip = Math.floor(n(a.offset ?? 0, 0, 2600)),
      max = Math.floor(n(a.limit ?? 80, 1, 2600))
    return {
      id: o.id,
      settings: o.ribbon,
      ...(a.motif != null ? { motif: inspectMotif(o, a.motif) } : {}),
      hiddenCopies: info.copies.filter((p) => p.hidden).map(({ track, copy, at }) => ({ track, copy, at })),
      counts: info.counts,
      length: info.length,
      total: info.total,
      positions: info.positions.slice(skip, skip + max),
    }
  }
  const guide = () => ({
    actions: [
      'insert',
      'set',
      'add',
      'update',
      'remove',
      'move',
      'editCopy',
      'resetCopy',
      'resetCopies',
      'reshape',
      'resetShape',
      'release',
    ],
    motifContours: {
      inspect:
        'inspect_brush with motif {section: tracks or pins, index, optional copy} returns the local paths, colors and edits. Indices start at 0.',
      edit: 'Use reshape with section, index, optional copy and part or parts. resetShape removes the selected overrides, or all shape edits on the target if no parts are specified.',
      fields:
        'values can set hidden, closed, width 0–0.5, fill or stroke (color, detail, edge, none or hex). Null restores the default. Change geometry with nodes, point, or transform.',
      nodes:
        'Use [x,y] or [x,y,inX,inY,outX,outY]. Handles are relative. Coordinates are fractions of the unscaled brush size, before placement. Use 2–80 points per contour, 256 edited points per motif.',
      point:
        'Give index and one of to, in, out, corner:true, smooth:true, split:0.5 or remove:true. Split inserts a point on the following segment.',
      transform:
        'Give scale:[sx,sy], rotate in degrees, translate:[dx,dy] and optional pivot center, first, last, origin or [x,y].',
    },
    copyFields: copyKeys,
    forms,
    palettes: colors,
    tracks: repeats,
    pins: icons,
    ranges: limits,
    sections: options,
    units:
      'Track and pin offsets, sizes, gaps, spacings and line widths are fractions of the brush unit in pixels. Pin at, start and end are fractions of length. turn is degrees. Profile pairs [fraction, size] adjust thickness, gaps are [from,to] pairs.',
    notes: [
      'Use editCopy with zero-based index (track) and copy from inspect_brush. Set values to change color, detail, edge, kind, size, offset, width, turn, flip, hidden or position (0 to 1). A null value inherits the track again. ResetCopy restores one. Use resetCopies with index for one track or without for all.',
      'Browse presets with browse_brushes. Request one preset to obtain all settings. Use from to sample the chosen path, ellipse, line or rectangle at insert. Path coordinates are snapshots.',
      'Set can replace the preset, palette or values containing tracks, pins, fill, profile, gaps and seed. Use section tracks or pins with index and values for a single change. Release creates native vector layers. keep leaves a copy of the source. individual groups by motif.',
    ],
    recipes: [
      { action: 'insert', preset: 'fluid', form: 'wave', unit: 44 },
      {
        action: 'reshape',
        section: 'tracks',
        index: 0,
        part: 2,
        values: { transform: { scale: [1.15, 0.85] } },
      },
      {
        action: 'set',
        values: {
          profile: [
            [0, 0.55],
            [0.52, 1.3],
            [1, 0.8],
          ],
          gaps: [[0.32, 0.42]],
        },
      },
      { action: 'add', section: 'pins', values: { kind: 'pore', gap: 0.74, at: 0.35, color: '#C4A5E4' } },
      { action: 'update', section: 'tracks', index: 0, values: { color: '#896CBD', step: 0.23 } },
    ],
  })
  return {
    alphabet,
    icons,
    repeats,
    lines,
    colors,
    names,
    forms,
    closedForms,
    catalog,
    preset,
    materials,
    repaint,
    limits,
    options,
    validate,
    unit,
    form,
    spine,
    geometry,
    compile,
    frequencies,
    copyStyle,
    inspectMotif,
    outlines,
    contours: BrushContours,
    changeKind,
    bounds,
    matches,
    draw,
    svg,
    release,
    guidePath,
    format,
    create,
    revise,
    apply,
    inspect,
    guide,
  }
})()
