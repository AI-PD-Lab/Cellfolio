// Parameterized biological illustrations. Geometry is an artistic schematic,
// never a molecular model or a source of measurements.
const BioDesign = (() => {
  const roles = {
    edge: 'Outline',
    body: 'Body',
    core: 'Core',
    feature: 'Detail',
    accent: 'Accent',
    light: 'Highlight',
  }
  const families = {
    cell: 'Cells',
    antibody: 'Antibodies',
    particle: 'Particles',
    microbe: 'Microbes',
    organelle: 'Cell structures',
    vessel: 'Tubes and glassware',
    array: 'Plates and grids',
  }
  const palettes = {
    lagoon: ['#224d70', '#94deda', '#477cba', '#32a89f', '#f3ac52', '#e5f8ee'],
    violet: ['#423b76', '#c5b3f2', '#8462bd', '#6c95ca', '#e791a3', '#f4eefe'],
    lichen: ['#345d51', '#badd9f', '#56a378', '#87ad52', '#e69850', '#fbf9c5'],
    salmon: ['#853c52', '#faac9d', '#cf5e73', '#ee8370', '#8c69b6', '#fff0d9'],
    arctic: ['#244877', '#a7d6f4', '#4e85d2', '#488fab', '#ffae4e', '#eff8ff'],
    iris: ['#483968', '#ebb2d6', '#8658a7', '#b97fb2', '#f5b358', '#fff0f8'],
    amber: ['#744331', '#ffd697', '#d67c45', '#e4a241', '#5179b6', '#fffae7'],
    jade: ['#175965', '#8ed8ac', '#368e87', '#42a5a8', '#8e79d6', '#e8f9cf'],
    stone: ['#364356', '#ccd8de', '#73869e', '#8b9fad', '#e88866', '#fbf9f0'],
    dusk: ['#373467', '#99b9ed', '#7759b3', '#886acc', '#e96678', '#e6eeff'],
    coral: ['#874442', '#f9b083', '#df6c55', '#e88b88', '#f4ce51', '#fff0cf'],
    cobalt: ['#233d76', '#569cec', '#4561bc', '#49b7b0', '#f17c5c', '#d9f1fb'],
    sky: ['#184975', '#6cbfea', '#386fba', '#219f9d', '#6537b0', '#e9faff'],
    orchid: ['#4a3273', '#c293e6', '#8866c9', '#a25fbb', '#528cda', '#f7f0ff'],
    clay: ['#873538', '#ea7979', '#c94856', '#d76a30', '#6b7cd5', '#ffe6bf'],
    slate: ['#303849', '#bdc6d3', '#606c82', '#8e9baf', '#495167', '#f9fbfe'],
  }
  const themes = {
    flat: 'Flat color',
    solid: 'One solid color',
    shaded: 'Shaded',
    outline: 'Line drawing',
    mono: 'Grayscale',
  }
  const field = (title, value, min, max, step = 1) => ({ title, value, min, max, step })
  const choice = (title, value, choices) => ({ title, value, choices })
  const flag = (title, value = false) => ({ title, value })
  const nucleus = {
    round: 'Round',
    oval: 'Oval',
    kidney: 'Kidney',
    horseshoe: 'Horseshoe',
    lobed: 'Segmented',
    pair: 'Two lobes',
    multiple: 'Several nuclei',
    none: 'None',
  }
  const options = {
    cell: {
      shape: choice('Cell shape', 'round', {
        round: 'Round',
        oval: 'Oval',
        ripple: 'Undulating',
        star: 'Branched',
        amoeba: 'Irregular',
        spindle: 'Spindle',
        tile: 'Polygonal',
        block: 'Columnar',
        bud: 'Budding',
        disc: 'Biconcave',
        fragment: 'Platelet',
      }),
      aspect: field('Body width', 100, 44, 185),
      depth: field('Shape variation', 14, 0, 45),
      lobes: field('Projections', 8, 3, 22),
      shell: choice('Membrane', 'simple', {
        simple: 'Single',
        double: 'Double',
        wall: 'Cell wall',
        rim: 'Thick rim',
      }),
      nucleus: choice('Nucleus', 'round', nucleus),
      size: field('Nucleus size', 48, 10, 78),
      x: field('Nucleus X', 0, -70, 70),
      y: field('Nucleus Y', 0, -70, 70),
      angle: field('Nucleus rotation', 0, -180, 180),
      nucleoli: field('Nucleoli', 1, 0, 5),
      foci: field('Nuclear speckles', 0, 0, 18),
      sites: choice('Surface features', 'none', {
        none: 'None',
        twig: 'Receptors',
        fork: 'Antibodies',
        dot: 'Knobs',
        fringe: 'Brush border',
        ruffle: 'Protrusions',
        bead: 'Surface dots',
        cap: 'Cup shapes',
      }),
      count: field('Surface count', 14, 1, 44),
      reach: field('Feature length', 18, 7, 30),
      granules: field('Granules', 3, 0, 60),
      diameter: field('Granule size', 6, 2, 13),
      detail: choice('Interior', 'plain', {
        plain: 'Plain',
        simple: 'Organelles',
        complex: 'Cytoplasm',
        fat: 'Vacuole',
        reticulum: 'Membrane folds',
        leaf: 'Chloroplasts',
        droplets: 'Droplets',
      }),
      seed: field('Variation', 17, 1, 999),
    },
    antibody: {
      form: choice('Assembly', 'whole', {
        whole: 'Y form',
        pair: 'Paired arms',
        arm: 'One arm',
        foot: 'Stem',
        single: 'Single domain',
        twin: 'Linked pair',
        strand: 'Single chain',
        cluster: 'Ring of units',
        tandem: 'Tandem domains',
        compact: 'Compact Y',
      }),
      caps: choice('Domain style', 'pill', {
        pill: 'Capsules',
        round: 'Soft domains',
        facet: 'Faceted',
        bridge: 'Continuous',
        rod: 'Straight rods',
      }),
      left: field('Left angle', 43, 6, 100),
      right: field('Right angle', 43, 6, 100),
      length: field('Left length', 100, 53, 135),
      span: field('Right length', 100, 53, 135),
      stem: field('Stem length', 100, 55, 132),
      width: field('Domain width', 100, 62, 136),
      lean: field('Stem rotation', 0, -60, 60),
      divide: choice('Color scheme', 'tips', {
        tips: 'Tips',
        chains: 'Chains',
        side: 'Left and right',
        uniform: 'One family',
        bands: 'Segments',
      }),
      light: flag('Short chains', true),
      cross: flag('Hinge links', true),
      sugars: flag('Side branches'),
      mount: flag('Membrane anchor'),
      tip: choice('End detail', 'none', {
        none: 'None',
        dot: 'Dot',
        loop: 'Loop',
        bar: 'Cap',
        notch: 'Groove',
      }),
      tag: choice('Visible tag', 'none', {
        none: 'None',
        star: 'Star',
        bead: 'Bead',
        pair: 'Two tags',
        ring: 'Ring',
        flag: 'Flag',
      }),
      copies: field('Units in ring', 5, 3, 8),
    },
    particle: {
      body: choice('Outline', 'round', {
        round: 'Round',
        faceted: 'Faceted',
        ripple: 'Irregular',
        hexagon: 'Hexagon',
        drop: 'Droplet',
      }),
      aspect: field('Width', 100, 58, 150),
      sides: field('Sides or waves', 12, 5, 24),
      shell: choice('Envelope', 'double', {
        none: 'No edge',
        simple: 'Thin line',
        double: 'Double membrane',
        lipids: 'Lipid heads',
        rim: 'Thick rim',
        loops: 'Polymer shell',
      }),
      width: field('Envelope width', 12, 5, 22),
      count: field('Outer markers', 14, 0, 42),
      spikes: choice('Marker shape', 'knob', {
        none: 'None',
        knob: 'Knobs',
        fork: 'Forks',
        cap: 'Cups',
        dot: 'Dots',
        cone: 'Wedges',
        twig: 'Receptors',
        ruffle: 'Flaps',
      }),
      reach: field('Marker size', 22, 7, 38),
      angle: field('Marker rotation', 0, -180, 180),
      core: choice('Interior shell', 'none', {
        none: 'None',
        circle: 'Circular',
        wide: 'Oval',
        poly: 'Polygon',
        capsid: 'Faceted shell',
        inner: 'Nested rings',
      }),
      size: field('Interior size', 57, 15, 73),
      cargo: choice('Contents', 'dots', {
        none: 'Empty',
        dots: 'Dots',
        thread: 'Single curve',
        strands: 'Short curves',
        coils: 'Coil',
        rings: 'Vesicles',
        cube: 'Crystal',
        bands: 'Stripes',
        beads: 'Bead chain',
      }),
      number: field('Content count', 12, 1, 42),
      radius: field('Dot size', 7, 2, 17),
      seed: field('Variation', 21, 1, 999),
    },
    microbe: {
      form: choice('Body', 'rod', {
        rod: 'Rod',
        oval: 'Ellipsoid',
        sphere: 'Sphere',
        bend: 'Curved',
        coil: 'Spiral',
        spindle: 'Tapered',
        chain: 'Chain',
        pair: 'Pair',
      }),
      width: field('Thickness', 74, 42, 110),
      aspect: field('Body length', 102, 60, 145),
      shell: choice('Edges', 'double', {
        simple: 'Single',
        double: 'Double',
        capsule: 'Outer capsule',
        stripe: 'Banding',
      }),
      pili: field('Short fibers', 22, 0, 55),
      length: field('Fiber length', 10, 3, 19),
      tails: field('Long fibers', 1, 0, 9),
      reach: field('Tail length', 75, 25, 125),
      wave: field('Wave height', 12, 0, 25),
      curl: field('Wavelength', 50, 21, 80),
      tailSide: choice('Attachment', 'right', {
        right: 'One end',
        both: 'Both ends',
        radial: 'Around the body',
      }),
      sites: choice('Internal detail', 'strand', {
        none: 'None',
        strand: 'Coiled strand',
        dots: 'Inclusions',
        band: 'Inner bands',
        eye: 'Inner ellipse',
      }),
      count: field('Speckles', 12, 0, 44),
      seed: field('Variation', 7, 1, 999),
    },
    array: {
      form: choice('Support', 'plate', {
        plate: 'Plate',
        rack: 'Tube rack',
        array: 'Grid',
        strip: 'Connected strip',
      }),
      labels: flag('Row and column labels'),
      rows: field('Rows', 8, 1, 16),
      cols: field('Columns', 12, 1, 24),
      depth: field('Base height', 12, 0, 45),
      tilt: field('Row spacing (%)', 82, 32, 115),
      skew: field('Side offset', 0, -93, 93),
      shape: choice('Mark shape', 'round', {
        round: 'Round',
        square: 'Square',
        cut: 'Rounded square',
        diamond: 'Diamond',
      }),
      size: field('Diameter (%)', 78, 24, 96),
      inset: flag('Inner ring', true),
      shine: flag('Highlight', false),
      pattern: choice('Pattern', 'empty', {
        empty: 'Empty',
        filled: 'One color',
        row: 'Alternating rows',
        col: 'Alternating columns',
        checks: 'Checkerboard',
        edge: 'Border',
        cross: 'Diagonals',
        step: 'Steps',
        ramp: 'Light to dark',
        center: 'Center',
        spots: 'Scattered',
      }),
      tones: field('Repeating colors', 3, 2, 5),
      seed: field('Variation', 27, 1, 999),
    },
    vessel: {
      form: choice('Vessel', 'tube', {
        tube: 'Round bottom tube',
        micro: 'Tapered tube',
        cone: 'Conical tube',
        vial: 'Straight vial',
        cuvette: 'Cuvette',
        beaker: 'Beaker',
        cylinder: 'Graduated cylinder',
        flask: 'Conical flask',
        round: 'Round flask',
        bottle: 'Reagent bottle',
        dish: 'Dish',
      }),
      width: field('Width', 64, 32, 215),
      height: field('Height', 174, 28, 220),
      neck: field('Neck width (%)', 38, 20, 85),
      wall: field('Glass thickness', 4, 2, 8),
      closure: choice('Top', 'none', {
        none: 'Open',
        screw: 'Threaded cap',
        lid: 'Cover',
        flip: 'Hinged cap',
        plug: 'Stopper',
      }),
      opening: field('Opening angle', 0, 0, 164),
      lift: field('Lift cap', 0, 0, 72),
      level: field('Liquid level (%)', 55, 0, 100),
      pattern: choice('Contents', 'plain', {
        plain: 'Uniform',
        layer: 'Two phases',
        bands: 'Separated bands',
        pellet: 'Sediment',
        bubbles: 'Bubbles',
        dots: 'Particles',
        speckles: 'Colonies',
      }),
      lower: field('Lower portion (%)', 27, 4, 91),
      count: field('Count', 11, 1, 42),
      seed: field('Variation', 9, 1, 999),
      graduations: field('Scale divisions', 0, 0, 24),
      label: choice('Label', 'none', {
        none: 'None',
        white: 'Blank',
        stripe: 'Colored stripe',
        barcode: 'Bar code',
      }),
    },
    organelle: {
      form: choice('Structure', 'mito', {
        mito: 'Folded organelle',
        plastid: 'Stacked discs',
        nucleus: 'Nucleus',
        golgi: 'Membrane stack',
        reticulum: 'Reticulum',
        pool: 'Vesicle',
        ribosome: 'Two subunits',
        centriole: 'Tubule bundle',
        droplet: 'Lipid droplet',
        pore: 'Ring of subunits',
      }),
      aspect: field('Width', 114, 65, 161),
      width: field('Rim width', 9, 3, 19),
      count: field('Repeated features', 6, 2, 16),
      depth: field('Detail size', 78, 30, 110),
      curve: field('Curvature', 15, -35, 35),
      detail: field('Small particles', 7, 0, 35),
      seed: field('Variation', 12, 1, 999),
    },
  }
  const sections = {
    cell: {
      Shape: 'shape aspect depth lobes shell',
      Nucleus: 'nucleus size x y angle nucleoli foci',
      Surface: 'sites count reach',
      Contents: 'detail granules diameter seed',
    },
    antibody: {
      Structure: 'form caps divide width light',
      Arms: 'left right length span',
      Hinge: 'stem lean cross sugars mount',
      Details: 'tip tag copies',
    },
    particle: {
      Outline: 'body aspect sides shell width',
      Projections: 'spikes count reach angle',
      Contents: 'core size cargo number radius seed',
    },
    microbe: {
      Outline: 'form width aspect shell',
      Fibers: 'pili length tails reach wave curl tailSide',
      Contents: 'sites count seed',
    },
    array: {
      Layout: 'form rows cols labels depth tilt skew',
      Marks: 'shape size inset shine',
      Colors: 'pattern tones seed',
    },
    vessel: {
      Shape: 'form width height neck wall',
      Contents: 'level pattern lower count seed',
      Cap: 'closure opening lift',
      Markings: 'graduations label',
    },
    organelle: { Structure: 'form aspect width count depth curve', Details: 'detail seed' },
  }
  const presetMap = new Map()
  const add = (family, key, title, palette, values = {}, tags = '', look = 'flat') => {
    const id = 'bio_' + key
    if (presetMap.has(id)) throw Error('Duplicate drawing key ' + id)
    const cat = {
      cell: 'Cells',
      antibody: 'Proteins',
      particle: 'Nanotechnology',
      organelle: 'Intracellular_components',
      vessel: 'Lab_apparatus',
      array: 'Lab_apparatus',
      microbe: 'Microbes & parasites',
    }[family]
    presetMap.set(id, { key: id, title, family, palette, look, values, tags, category: cat })
  }
  const register = (fn) => fn(add)
  const assert = (cond, msg) => {
    if (!cond) throw Error(msg)
  }
  const literal = (value) => value && typeof value === 'object' && !Array.isArray(value)
  const keys = (v, allowed) => {
    assert(literal(v), 'Enter an illustration settings object.')
    for (const k of Object.keys(v)) assert(allowed.includes(k), 'Unknown illustration setting “' + k + '”.')
  }
  const dec = (v) => Math.round(v * 1000) / 1000
  const num = (v, a, b) => {
    assert(
      typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b,
      'Use a number from ' + a + ' to ' + b + '.',
    )
    return dec(v)
  }
  const color = (v) => {
    assert(typeof v === 'string' && /^#[a-fA-F0-9]{6}$/.test(v), 'Choose a six-digit hex color.')
    return v.toLowerCase()
  }
  const which = (v, opts) => {
    assert(typeof v === 'string' && Object.hasOwn(opts, v), 'Choose ' + Object.keys(opts).join(', ') + '.')
    return v
  }
  const definition = (id) => {
    assert(presetMap.has(id), 'Choose an adjustable illustration.')
    return presetMap.get(id)
  }
  const fields = ['look', 'palette', 'weight', 'colors', 'values', 'groups', 'wells']
  const normal = (id, a = {}) => {
    const preset = definition(id),
      schema = options[preset.family]
    keys(a, fields)
    const look = which(a.look ?? preset.look, themes),
      palette = which(a.palette ?? preset.palette, palettes)
    const weight = num(a.weight ?? 2.3, 0.25, 7)
    const values = {},
      groups = {},
      colors = {}
    keys(a.values ?? {}, Object.keys(schema))
    keys(a.colors ?? {}, Object.keys(roles))
    for (const [k, v] of Object.entries(a.colors || {})) colors[k] = color(v)
    for (const [k, s] of Object.entries(schema)) {
      const v = a.values?.[k] ?? preset.values[k] ?? s.value
      if (s.choices) values[k] = which(v, s.choices)
      else if (typeof s.value === 'boolean') {
        assert(typeof v === 'boolean', 'Choose whether to use ' + s.title + '.')
        values[k] = v
      } else {
        values[k] = num(v, s.min, s.max)
        if (s.step === 1) assert(Number.isInteger(v), 'Choose a whole number for ' + s.title + '.')
      }
    }
    assert(literal(a.groups ?? {}) && Object.keys(a.groups || {}).length <= 64, 'Use up to 64 part groups.')
    for (const [k, v] of Object.entries(a.groups || {})) {
      assert(
        /^[a-z][a-zA-Z0-9_-]{0,40}$/.test(k) && !['constructor', 'prototype'].includes(k),
        'Choose a group by its ID.',
      )
      keys(v, ['dx', 'dy', 'rotation', 'scale', 'hidden', 'color'])
      const q = {}
      for (const field of ['dx', 'dy', 'rotation', 'scale'])
        if (v[field] != null)
          q[field] =
            field === 'scale'
              ? num(v[field], 0.1, 3)
              : field === 'rotation'
                ? num(v[field], -360, 360)
                : num(v[field], -160, 160)
      if (v.hidden != null) {
        assert(typeof v.hidden === 'boolean', 'Choose whether to hide a group.')
        q.hidden = v.hidden
      }
      if (v.color != null) q.color = color(v.color)
      if (Object.keys(q).length) groups[k] = q
    }
    const wells = {}
    if (a.wells != null) {
      assert(preset.family === 'array' && literal(a.wells), 'Only plates and grids have well colors.')
      for (const [k, v] of Object.entries(a.wells)) {
        assert(/^[A-P](?:[1-9]|1[0-9]|2[0-4])$/.test(k), 'Use a position from A1 through P24.')
        wells[k] = typeof v === 'string' && Object.hasOwn(roles, v) ? v : color(v)
      }
    }
    return {
      look,
      palette,
      weight,
      values,
      ...(Object.keys(wells).length ? { wells } : {}),
      ...(Object.keys(colors).length ? { colors } : {}),
      ...(Object.keys(groups).length ? { groups } : {}),
    }
  }
  const mix = (a, b, t) =>
    '#' +
    [1, 3, 5]
      .map((i) =>
        Math.max(
          0,
          Math.min(
            255,
            Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t),
          ),
        )
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  const colors = (a) => {
    const col = Object.fromEntries(Object.keys(roles).map((k, i) => [k, palettes[a.palette][i]]))
    return { ...col, ...a.colors }
  }
  const p = (x, y) => [x, y],
    rad = (d) => (d * Math.PI) / 180
  const circle = (r, deg, ry = r) => [Math.cos(rad(deg)) * r, Math.sin(rad(deg)) * ry]
  const seq = (n, fn) => Array.from({ length: n }, (_, i) => fn(i))
  const move = (fn, x, y, deg = 0, sx = 1, sy = sx) => {
    const c = Math.cos(rad(deg)),
      s = Math.sin(rad(deg))
    return ([a, b]) => fn([x + sx * c * a - sy * s * b, y + sx * s * a + sy * c * b])
  }
  function paint(id, settings) {
    const a = normal(id, settings),
      preset = definition(id),
      palette = colors(a)
    const groups = [],
      parts = [],
      handles = []
    const lineWeight = a.weight
    let frame = (v) => v,
      group = null
    let seed = a.values.seed || 31
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0
      return seed / 4294967296
    }
    const transform = (x, y, angle, sx, sy, fn) => {
      const current = frame
      frame = move(current, x, y, angle, sx, sy)
      fn()
      frame = current
    }
    const local = (x, y, angle, fn) => transform(x, y, angle, 1, 1, fn)
    function area(key, title, x, y, fn) {
      const g = a.groups?.[key] || {}
      const old = group,
        outer = frame
      const pivot = frame([x, y])
      group = {
        key,
        title,
        pivot: [pivot[0] + (g.dx || 0), pivot[1] + (g.dy || 0)],
        base: pivot,
        parts: [],
        ...g,
      }
      groups.push(group)
      const f = move((v) => v, ...group.pivot, g.rotation || 0, g.scale ?? 1)
      frame = (point) => {
        const [u, v] = outer(point)
        return f([u - pivot[0], v - pivot[1]])
      }
      fn()
      frame = outer
      group = old
    }
    function tint(ink, fill = true) {
      if (!ink || ink === 'none') return 'none'
      const [role, shade] = ink.split(':')
      const c = Object.hasOwn(palette, role) ? palette[role] : role
      if (a.look === 'solid') return fill && role !== 'edge' ? group?.color || palette.body : palette.edge
      if (a.look === 'outline' && fill && role !== 'edge') return '#ffffff'
      let v = group?.color && role !== 'edge' ? group.color : c
      if (shade) v = mix(v, +shade > 0 ? '#ffffff' : palette.edge, Math.abs(+shade) / 100)
      if (a.look === 'mono') {
        const g = Math.round(
          [1, 3, 5].reduce(
            (n, j, i) => n + [0.2126, 0.7152, 0.0722][i] * parseInt(v.slice(j, j + 2), 16),
            0,
          ),
        )
        v = '#' + g.toString(16).padStart(2, '0').repeat(3)
      }
      return v
    }
    function part(name, ops, fill = 'body', stroke = 'edge', width = 1) {
      if (!group) throw Error('Illustrations require named part groups.')
      const pts = ops.map((op) => (typeof op === 'string' ? op : frame(op)))
      const code = name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
      const at = group.parts.filter((i) => parts[i].base === code).length
      const slot = parts.length
      const key = group.key + '.' + code + '.' + at
      group.parts.push(slot)
      const outline =
        a.look === 'outline' && fill && fill !== 'none' && (!stroke || stroke === 'none') ? 'edge' : stroke
      const pen = tint(outline, false)
      const weight = (pen === 'none' ? 0 : width * lineWeight) * (group.scale || 1)
      parts.push({
        name,
        slot,
        key,
        base: code,
        group: group.key,
        pts,
        fill: tint(fill),
        stroke: pen,
        weight,
        hidden: group.hidden || false,
        role: fill && fill !== 'none' ? fill.split(':')[0] : stroke?.split(':')[0],
      })
    }
    const line = (name, pts, stroke = 'edge', width = 1) => part(name, ['M', ...pts], 'none', stroke, width)
    const poly = (name, pts, ...v) => part(name, ['M', ...pts, 'Z'], ...v)
    function oval(name, x, y, w, h = w, ...v) {
      const a = w * 0.55228475,
        b = h * 0.55228475
      part(
        name,
        [
          'M',
          p(x + w, y),
          'C',
          p(x + w, y + b),
          p(x + a, y + h),
          p(x, y + h),
          p(x - a, y + h),
          p(x - w, y + b),
          p(x - w, y),
          p(x - w, y - b),
          p(x - a, y - h),
          p(x, y - h),
          p(x + a, y - h),
          p(x + w, y - b),
          p(x + w, y),
          'Z',
        ],
        ...v,
      )
    }
    function box(name, x, y, w, h, r, ...v) {
      r = Math.min(w / 2, h / 2, r)
      part(
        name,
        [
          'M',
          p(x + r, y),
          p(x + w - r, y),
          'Q',
          p(x + w, y),
          p(x + w, y + r),
          'L',
          p(x + w, y + h - r),
          'Q',
          p(x + w, y + h),
          p(x + w - r, y + h),
          'L',
          p(x + r, y + h),
          'Q',
          p(x, y + h),
          p(x, y + h - r),
          'L',
          p(x, y + r),
          'Q',
          p(x, y),
          p(x + r, y),
          'Z',
        ],
        ...v,
      )
    }
    const smooth = (name, list, fill = 'body', stroke = 'edge', width = 1, closed = true) => {
      const n = list.length,
        get = (j) => list[closed ? (j + n) % n : Math.min(n - 1, Math.max(0, j))]
      const points = ['M', list[0], 'C']
      const side = (a, b, c) => [a[0] + (b[0] - c[0]) / 6, a[1] + (b[1] - c[1]) / 6]
      for (let i = 0; i < n - (closed ? 0 : 1); i++) {
        const a = get(i),
          b = get(i + 1)
        points.push(side(a, b, get(i - 1)), side(b, a, get(i + 2)), b)
      }
      if (closed) points.push('Z')
      part(name, points, fill, stroke, width)
    }
    const curve = (name, pts, stroke = 'edge', weight = 1) =>
      smooth(name, pts, 'none', stroke, weight, false)
    function handle(key, title, x, y, axes) {
      // Direct controls follow a part even after a group-level transform. The
      // center translates the pivot itself, so its drag stays in drawing axes.
      const owner =
        axes.group ||
        (preset.family === 'antibody'
          ? key
          : preset.family === 'particle'
            ? { width: 'envelope', reach: 'markers', size: 'core' }[key]
            : preset.family === 'cell' && key !== 'width'
              ? 'nucleus'
              : 'body')
      const g = groups.find((v) => v.key === owner)
      if (g?.hidden) return
      const angle = (g?.rotation || 0) + (owner === 'nucleus' && key === 'size' ? a.values.angle : 0)
      const scale = g?.scale || 1
      const place = g ? move((v) => v, ...g.pivot, angle, scale) : frame
      const map = ([u, v]) => (g ? place([u - g.base[0], v - g.base[1]]) : place([u, v]))
      if (axes.angle) {
        axes.initial = (axes.initial || 0) + angle
        axes.anchor = map(axes.anchor)
      } else if (key !== 'center') {
        axes.rotation = angle
        axes.scale = scale
      }
      handles.push({ key, title, point: map([x, y]), axes, ...(g ? { group: g.key } : {}) })
    }
    const tool = {
      a,
      v: a.values,
      palette,
      shaded: a.look === 'shaded',
      simple: ['solid', 'outline'].includes(a.look),
      random,
      area,
      local,
      transform,
      part,
      line,
      poly,
      oval,
      box,
      smooth,
      curve,
      handle,
      rad,
      seq,
      circle,
    }
    BioMotifs[preset.family](tool)
    const pts = parts.flatMap((q) => q.pts.filter(Array.isArray))
    const limits = [0, 1].map((i) => [Math.min(...pts.map((q) => q[i])), Math.max(...pts.map((q) => q[i]))])
    const [ox, oy] = limits.map(([lo, hi]) => (hi + lo) / 2)
    const span = Math.max(...limits.map(([lo, hi]) => hi - lo))
    const stroke = Math.max(0, ...parts.map((q) => q.weight))
    const fit = Math.min(1.65, 226 / span, 250 / (span + stroke))
    const xy = ([x, y]) => [dec(128 + (x - ox) * fit), dec(128 + (y - oy) * fit)]
    for (const entry of parts) {
      entry.d = entry.pts.map((op) => (Array.isArray(op) ? xy(op).join(' ') : op)).join(' ')
      entry.weight = dec(entry.weight * fit)
      delete entry.pts
      delete entry.base
    }
    for (const h of handles) {
      h.point = xy(h.point)
      if (h.axes.anchor) h.axes.anchor = xy(h.axes.anchor)
    }
    for (const g of groups) {
      g.pivot = xy(g.pivot)
      delete g.base
    }
    const html = (q) =>
      '<path data-name="' +
      q.name +
      '" data-piece="' +
      q.key +
      '" d="' +
      q.d +
      '" fill="' +
      q.fill +
      '" stroke="' +
      q.stroke +
      '" stroke-linejoin="round" stroke-linecap="round" stroke-width="' +
      q.weight +
      '"' +
      (q.hidden ? ' visibility="hidden"' : '') +
      '/>'
    const body = groups
      .map(
        (g) =>
          '<g data-name="' +
          g.title +
          '" data-section="' +
          g.key +
          '">' +
          g.parts.map((i) => html(parts[i])).join('') +
          '</g>',
      )
      .join('')
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256" preserveAspectRatio="none">' +
      body +
      '</svg>'
    return { svg, body, groups, parts, handles, fit, settings: a }
  }

  // A repeated icon can appear hundreds of times in a layout. Cache only
  // its immutable source string and bound the combined size of all entries.
  const cache = new Map()
  let cached = 0
  function source(id, settings) {
    const key = id + ':' + JSON.stringify(settings)
    if (cache.has(key)) return cache.get(key)
    const result = paint(id, settings).svg
    cache.set(key, result)
    cached += result.length + key.length
    while (cached > 2400000 && cache.size) {
      const first = cache.keys().next().value
      cached -= first.length + cache.get(first).length
      cache.delete(first)
    }
    return result
  }
  const has = (id) => presetMap.has(id)
  const list = () =>
    Array.from(presetMap.values(), ({ key, title, family, category, tags }) => ({
      key,
      title,
      family,
      category,
      tags,
    }))
  function guide(id) {
    if (id == null)
      return {
        use: 'Insert or edit a library illustration with edit_figure op illustration. Set preset to an icon key from this list. Include values for the structure, colors by role and groups by ID for an independent move, size, rotation or color. Use illustration_guide with one preset for fields and inspect_illustration for live IDs and locations. Existing individual part edits follow their named pieces.',
        actions: ['insert', 'update', 'reset', 'clearGroup', 'change', 'handle', 'release'],
        group:
          'Set dx and dy in drawing units (±160), rotation in degrees, scale 0.1–3, hidden or color. Use clearGroup with group to undo the overrides. Individual paths can be edited with parts. Release converts solid parts to independent groups of editable curves, removing the original illustration. Coordinates for handle positions use the original 256 × 256 icon. Setting a handle uses x and y in that coordinate system.',
        families,
        presets: list(),
        themes,
        roles,
        palettes: Object.keys(palettes),
        examples: [
          {
            op: 'illustration',
            options: {
              preset: 'bio_lymphocyte',
              values: { size: 62, x: 12, sites: 'twig', count: 10 },
              look: 'shaded',
            },
          },
          {
            op: 'illustration',
            options: {
              preset: 'bio_antibody',
              values: { left: 31, right: 58 },
              colors: { core: '#7951c0' },
            },
          },
        ],
      }
    const p = definition(id),
      art = paint(id)
    return {
      preset: p,
      defaults: art.settings,
      fields: options[p.family],
      ...(p.family === 'array'
        ? {
            wells:
              'Set wells to a map from A1, B2:C4, rows B:D, columns 2:6 or * to a color role or hex color. Set null to clear a position. Rows A to P, columns 1 to 24. Hidden positions reappear when the grid expands.',
            example: {
              op: 'illustration',
              options: { preset: 'bio_plate96', wells: { A1: 'accent', B4: '#009d92' } },
            },
          }
        : {}),
      sections: sections[p.family],
      groups: art.groups,
      handles: art.handles,
      colors: roles,
      palettes,
      themes,
    }
  }
  const inspect = (o) => {
    assert(o?.kind === 'icon' && has(o.key), 'Select an adjustable illustration.')
    const { parts, groups, handles, settings, fit } = paint(o.key, o.illustration)
    return {
      key: o.key,
      family: definition(o.key).family,
      settings,
      colors: colors(settings),
      groups,
      handles,
      unitsPerPixel: dec(1 / fit),
      parts: parts.map(({ slot, key, group, name, role, hidden }) => ({
        slot,
        key,
        group,
        name,
        role,
        hidden: !!(hidden || o.parts?.[slot]?.hidden),
        edited: !!o.parts?.[slot],
      })),
    }
  }
  function moveHandle(id, settings, handle, x, y, art = paint(id, settings)) {
    num(x, -512, 768)
    num(y, -512, 768)
    const result = normal(id, settings),
      h = art.handles.find((q) => q.key === handle)
    assert(h, 'Choose a handle on this illustration.')
    const set = (key, v) => {
      const f = options[definition(id).family][key]
      result.values[key] = Math.max(f.min, Math.min(f.max, Math.round(v) || 0))
    }
    if (h.axes.angle) {
      const { anchor, angle, sign = 1, initial = 0 } = h.axes
      const value = (Math.atan2(x - anchor[0], anchor[1] - y) * 180) / Math.PI
      set(angle, sign * (((value - initial + 900) % 360) - 180))
      if (h.axes.length) {
        const d = Math.hypot(x - anchor[0], y - anchor[1]),
          r = Math.hypot(h.point[0] - anchor[0], h.point[1] - anchor[1])
        set(h.axes.length, (result.values[h.axes.length] * d) / Math.max(0.01, r))
      }
    } else {
      const delta = move(
        (v) => v,
        0,
        0,
        -(h.axes.rotation || 0),
        1 / (h.axes.scale || 1),
      )([x - h.point[0], y - h.point[1]])
      for (const [axis, i] of [
        ['x', 0],
        ['y', 1],
      ]) {
        const item = h.axes[axis]
        if (!item) continue
        const [k, unit] = item
        set(k, result.values[k] + delta[i] / (unit * art.fit))
      }
    }
    return result
  }
  const param = (v) => Object.fromEntries(fields.filter((k) => v[k] != null).map((k) => [k, v[k]]))
  function merge(id, previous, a) {
    const base = normal(id, previous)
    const out = { ...base, ...param(a) }
    for (const k of ['values', 'groups', 'colors', 'wells'])
      if (a[k] != null) {
        assert(literal(a[k]), 'Check ' + k + '.')
        out[k] = { ...base[k] }
        for (const [j, value] of Object.entries(a[k])) {
          if (value === null) delete out[k][j]
          else if (k === 'groups') {
            assert(literal(value), 'Use a named group to adjust a region.')
            out[k][j] = { ...base[k]?.[j], ...value }
          } else out[k][j] = value
        }
      }
    return normal(id, out)
  }
  function wellTargets(values, expression) {
    const { rows, cols } = values
    assert(
      typeof expression === 'string' && expression.trim() && expression.length <= 2048,
      'Choose positions such as A1 or B2:D6.',
    )
    const list = expression
      .toUpperCase()
      .trim()
      .replace(/\s*:\s*/g, ':')
      .split(/[\s,;]+/)
    assert(list.length <= 384, 'Choose up to 384 position ranges.')
    const result = new Set()
    const parse = (token) => {
      if (token === '*') return [-1, -1]
      const match = /^([A-P])?([1-9]|1\d|2[0-4])?$/.exec(token)
      assert(match && token, 'Use A1, A1:C4, a row letter, a column number or * for all positions.')
      const r = match[1] ? match[1].charCodeAt(0) - 65 : -1,
        c = match[2] ? +match[2] - 1 : -1
      assert(r < rows && c < cols, 'Position ' + token + ' falls outside this grid.')
      return [r, c]
    }
    for (const token of list) {
      const pair = token.split(':')
      assert(pair.length <= 2, 'Choose a first and last position.')
      const [y, x] = parse(pair[0]),
        [b, a] = parse(pair.at(-1))
      assert(x < 0 === a < 0 && y < 0 === b < 0, 'Use two cells, two rows or two columns per range.')
      for (let r = y < 0 ? 0 : Math.min(y, b); r <= (y < 0 ? rows - 1 : Math.max(y, b)); r++)
        for (let c = x < 0 ? 0 : Math.min(x, a); c <= (x < 0 ? cols - 1 : Math.max(x, a)); c++)
          result.add(String.fromCharCode(65 + r) + (c + 1))
    }
    return [...result]
  }
  function expandWells(key, input, previous) {
    if (input.wells == null) return input
    assert(
      definition(key).family === 'array' && literal(input.wells) && Object.keys(input.wells).length <= 384,
      'Choose up to 384 position colors on a plate or grid.',
    )
    const values = normal(key, { values: { ...previous?.values, ...input.values } }).values
    const wells = {}
    for (const [range, tone] of Object.entries(input.wells)) {
      // A settings snapshot may contain painted positions temporarily
      // outside a smaller grid. New requests are always checked in bounds.
      const addresses =
        input.action === 'change' && /^[A-P](?:[1-9]|1[0-9]|2[0-4])$/.test(range)
          ? [range]
          : wellTargets(values, range)
      for (const where of addresses) wells[where] = tone
    }
    return { ...input, wells }
  }
  function update(o, a = {}) {
    assert(o?.kind === 'icon' && has(o.key) && !o.locked, 'Choose an unlocked adjustable illustration.')
    const key = a.preset || o.key
    const action = a.action ?? 'update'
    assert(
      ['update', 'reset', 'clearGroup', 'change', 'handle'].includes(action),
      'Choose a supported illustration action.',
    )
    assert(key === o.key || action === 'change', 'Use change to replace the illustration preset.')
    const prev = paint(o.key, o.illustration)
    a = expandWells(key, a, action === 'change' ? null : prev.settings)
    let settings
    if (action === 'handle') settings = moveHandle(key, o.illustration, a.handle, a.x, a.y, prev)
    else if (action === 'reset' || action === 'change') {
      settings = normal(key, param(a))
    } else {
      settings = merge(key, o.illustration, a)
      if (action === 'clearGroup') {
        assert(
          prev.groups.some((g) => g.key === a.group),
          'Choose one of the drawing groups.',
        )
        if (settings.groups) delete settings.groups[a.group]
      }
    }
    const next = paint(key, settings)
    assert(
      next.groups.some((g) => !g.hidden && g.parts.length),
      'Keep a visible group in this illustration.',
    )
    if (a.groups) {
      for (const key of Object.keys(a.groups))
        assert(
          next.groups.some((g) => g.key === key) || !a.groups[key],
          'Unknown drawing group “' + key + '”. Inspect the illustration first.',
        )
    }
    if (o.parts) {
      const edits = new Map(prev.parts.map((p) => [p.key, o.parts[p.slot]]))
      const kept = {}
      if (action !== 'reset' && definition(o.key).family === definition(key).family)
        for (const p of next.parts) if (edits.get(p.key)) kept[p.slot] = edits.get(p.key)
      if (Object.keys(kept).length) o.parts = kept
      else delete o.parts
    }
    if (o.partSets)
      PartSets.assign(
        o,
        action !== 'reset' && definition(o.key).family === definition(key).family
          ? PartSets.remap(o.partSets, prev.parts, next.parts)
          : [],
      )
    if (action === 'reset' || o.key !== key) delete o.inkMap
    o.key = key
    o.illustration = settings
    return o
  }
  function release(d, o) {
    assert(
      o.kind === 'icon' &&
        has(o.key) &&
        !o.locked &&
        !o.plane &&
        !o.clips &&
        !o.blend &&
        !o.symbol &&
        !o.master &&
        !o.appearance &&
        !o.hue &&
        !o.shadow &&
        !o.blur &&
        !o.crop &&
        !o.skew &&
        !o.field,
      'Detach links and effects and remove any crop or skew before separating the illustration.',
    )
    assert(
      !d.things.some(
        (v) =>
          v.from === o.id ||
          v.to === o.id ||
          v.inset?.ids?.includes(o.id) ||
          v.clips?.some((m) => m.source === o.id),
      ),
      'Detach references to the illustration before separating it.',
    )
    const { parts, groups } = paint(o.key, o.illustration)
    const result = []
    const uid = () => crypto.randomUUID()
    for (const g of groups) {
      const items = []
      for (const i of g.parts) {
        const p = parts[i],
          q = o.parts?.[i] || {}
        if (p.hidden || q.hidden || q.opacity === 0) continue
        assert(
          !q.shade && !q.tint && !q.ramp && q.saturation == null,
          'Use solid colors on the icon parts before converting them to curves.',
        )
        const stroke = q.stroke || o.inkMap?.[p.stroke] || p.stroke
        const fill = q.fill || o.inkMap?.[p.fill] || p.fill
        const [a, b, c, e, x, y] = q.matrix || [1, 0, 0, 1, 0, 0]
        const fx = o.flip ? -1 : 1,
          fy = o.flipY ? -1 : 1
        const matrix = [
          (a * fx) / 256,
          (b * fy) / 256,
          (c * fx) / 256,
          (e * fy) / 256,
          (fx * x) / 256 + (o.flip ? 1 : 0),
          (fy * y) / 256 + (o.flipY ? 1 : 0),
        ]
        const weight = ((q.weight ?? p.weight) * Math.sqrt(Math.abs((a * e - b * c) * o.w * o.h))) / 256
        if (fill === 'none' && (stroke === 'none' || weight === 0)) continue
        const path = PathStudio.from({
          kind: 'path',
          d: q.d || p.d,
          matrix,
          x: o.x,
          y: o.y,
          w: o.w,
          h: o.h,
          rot: o.rot,
        })
        const item = PathStudio.data(path, {
          kind: 'path',
          w: 1,
          h: 1,
          matrix: [1, 0, 0, 1, 0, 0],
          id: uid(),
          color: fill === 'none' ? stroke : fill,
          layerName: q.name || p.name,
          cap: 'round',
          join: 'round',
        })
        if (fill === 'none') item.noFill = true
        if (stroke !== 'none' && weight > 0) {
          item.stroke = stroke
          item.weight = Math.max(0.1, Math.min(100, weight))
          if (q.dash && q.dash !== 'solid')
            item.dashes = (q.dash === 'dots' ? [1, 4] : [7, 4]).map((z) =>
              Math.max(0.1, (z * weight) / Math.max(0.1, q.weight ?? p.weight)),
            )
        }
        if (q.locked) item.locked = true
        if (o.hidden) item.hidden = true
        item.opacity = (q.opacity ?? 1) * (o.opacity ?? 1)
        items.push(item)
      }
      if (items.length > 1) LayerTree.wrap(items, { name: g.title, id: uid() })
      result.push(...items)
    }
    assert(
      result.length && result.length + d.things.length <= 1501,
      'Keep at least one visible path and up to 1,500 layers on this page.',
    )
    if (result.length > 1)
      LayerTree.wrap(result, { id: uid(), name: o.layerName || definition(o.key).title })
    for (const g of [...LayerTree.path(o)].reverse()) LayerTree.wrap(result, g)
    d.things.splice(d.things.indexOf(o), 1, ...result)
    return result
  }
  const argumentsList =
    'action preset look palette weight colors values groups group wells handle x y w h rot layerName id'
  function create(d, a, put) {
    const key = definition(a.preset).key
    const target = put(d, 'icon', a, 182, 182, { key, rot: num(a.rot ?? 0, -36000, 36000) })
    return update(target, { ...a, action: 'update' })
  }
  return {
    normal,
    has,
    definition,
    register,
    list,
    roles,
    palettes,
    themes,
    colors,
    families,
    options,
    sections,
    moveHandle,
    merge,
    paint,
    source,
    guide,
    inspect,
    update,
    create,
    argumentsList,
    wellTargets,
    release,
  }
})()
