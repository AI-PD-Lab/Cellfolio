// Original editable drawings for the illustration library. Dimensions
// and fill levels are graphic controls. Scales do not represent volumes.
BioDesign.register((add) => {
  function vessel(d) {
    const { v, area, local, oval, box, poly, line, curve, random, handle, rad, seq, shaded } = d
    const { form, pattern, closure } = v
    const w = v.width / 2,
      h = v.height,
      top = -h / 2,
      bottom = h / 2
    const wall = Math.min(v.wall, w * 0.4, h * 0.19)
    const dish = form === 'dish',
      square = form === 'cuvette'
    const necked = ['round', 'flask', 'bottle'].includes(form)
    const neck = necked ? v.neck / 100 : 1
    const cap = w * neck
    const ease = (t) => t * t * (3 - 2 * t)
    const clamp = (n) => Math.min(1, Math.max(0, n))
    const corner = Math.min(0.14, (w * 0.21) / h)
    const toe = (t, amount = 0.13) => {
      const x = clamp((t - 1 + corner) / corner)
      return 1 - amount * (1 - Math.sqrt(Math.max(0, 1 - x * x)))
    }
    function radius(t) {
      t = clamp(t)
      if (form === 'micro' || form === 'cone') {
        const k = form === 'micro' ? 0.5 : 0.73
        return t < k ? 1 : (1 - (form === 'micro' ? 0.78 : 0.87) * clamp((t - k) / (1 - k))) * toe(t, 0.3)
      }
      if (form === 'tube') {
        const end = Math.min(0.48, w / h)
        if (t <= 1 - end) return 1
        const u = (t - 1 + end) / end
        return Math.sqrt(Math.max(0, 1 - u * u))
      }
      if (form === 'flask') {
        const a = clamp((t - 0.3) / 0.61)
        return (neck + (1 - neck) * a) * toe(t, 0.092)
      }
      if (form === 'bottle') return (neck + (1 - neck) * ease(clamp((t - 0.155) / 0.208))) * toe(t)
      if (form === 'round') {
        if (t <= 0.27) return neck
        const t0 = -Math.sqrt(1 - neck * neck)
        const z = t0 + ((1 - t0) * (t - 0.27)) / 0.73
        return Math.sqrt(Math.max(0, 1 - z * z))
      }
      return square ? 1 : toe(t, dish ? 0.044 : 0.1)
    }
    // A shared profile drives both walls and the liquid cut at every level.
    const inset = (margin) => (margin === 0 ? 0 : (margin + (margin > wall ? 0.52 : 0)) / h)
    const rounded = form === 'tube' || form === 'round'
    const width = (t, margin = 0) => {
      if (rounded) {
        const adjusted = (t - inset(margin)) / (1 - 2 * inset(margin))
        return Math.max(0.04, (w - margin) * radius(adjusted))
      }
      return Math.max(0.04, w * radius(t) - margin)
    }
    const ypos = (t) => top + h * t
    const edge = (start, end, margin, side) => {
      const n = Math.max(5, Math.round(52 * (end - start)))
      const ts = seq(n + 1, (i) => start + ((end - start) * i) / n)
      for (const q of [0.155, 0.27, 0.3, 0.363, 0.5, 0.73, 0.91, 1 - corner])
        if (q > start && q < end) ts.push(q)
      if (rounded)
        for (const distance of [0.00006, 0.0003, 0.0009, 0.0018, 0.003, 0.005, 0.009, 0.014]) {
          const t = 1 - inset(margin) - distance
          if (t > start && t < end) ts.push(t)
        }
      // Straight sides remain simple to edit after releasing to paths.
      const points = [...new Set(ts)].sort((a, b) => a - b).map((t) => [side * width(t, margin), ypos(t)])
      return points.filter(([x, y], i) => {
        if (!i || i === points.length - 1) return true
        const [a, b] = points[i - 1],
          [c, d] = points[i + 1]
        return Math.abs((x - a) * (d - y) - (y - b) * (c - x)) > 1e-8
      })
    }
    const cut = (start, end, margin = 0) => [
      ...edge(start, end, margin, 1),
      ...edge(start, end, margin, -1).reverse(),
    ]
    if (form === 'cylinder')
      area('foot', 'Base', 0, bottom, () => {
        box('Support', -w * 0.67, bottom - 10, w * 1.34, 17, 5, 'body:25')
        poly(
          'Foot',
          [
            [-w * 1.4, bottom + 1],
            [w * 1.4, bottom + 1],
            [w * 1.82, bottom + 10],
            [w * 1.4, bottom + 16],
            [-w * 1.4, bottom + 16],
            [-w * 1.82, bottom + 10],
          ],
          'body',
        )
        line(
          'Foot edge',
          [
            [-w * 1.68, bottom + 10],
            [w * 1.68, bottom + 10],
          ],
          'edge',
          0.58,
        )
      })
    area('body', 'Vessel', 0, 0, () => {
      poly('Outer wall', cut(0, 1), 'body:57', 'edge', 1.14)
      poly('Inner wall', cut(wall / h, 1 - wall / h, wall), 'light:36', 'body:-20', 0.43)
      if (form === 'beaker') {
        poly(
          'Pouring lip',
          [
            [-w, top + 14],
            [-w - 14, top - 3],
            [-w + 7, top - 3],
            [-w + 7, top + 12],
          ],
          'body:54',
          null,
        )
        line(
          'Lip edge',
          [
            [-w, top + 14],
            [-w - 14, top - 3],
            [-w, top - 3],
          ],
          'edge',
          1.16,
        )
      }
      if (form === 'micro' || form === 'cone')
        box('Collar', -w - 3, top + 2, 2 * w + 6, 10, 2.4, 'body:24', 'edge', 0.82)
      if (form === 'bottle')
        for (let j = 1; j <= 3; j++)
          box(
            'Neck rib',
            -cap - 1,
            top + h * 0.035 * j,
            cap * 2 + 2,
            Math.min(3, h * 0.03),
            1,
            'body:34',
            'edge',
            0.46,
          )
    })
    const room = h - 2 * wall - 2,
      base = 1 - (wall + 1) / h
    const fluid = (room * v.level) / 100
    const start = base - fluid / h
    const inner = wall + 0.48
    const meniscus = Math.min(w * 0.08, h * 0.08, fluid * 0.26)
    const surface = ypos(start)
    if (v.level) {
      area('liquid', 'Liquid', 0, surface + fluid / 2, () => {
        poly('Liquid body', cut(start, base, inner), 'feature:15', 'feature:-34', 0.51)
        if (!square && fluid > 2)
          oval('Meniscus', 0, surface, width(start, inner), meniscus, 'feature:41', 'feature:-35', 0.53)
        else
          line(
            'Liquid surface',
            [
              [-width(start, inner), surface],
              [width(start, inner), surface],
            ],
            'feature:-45',
            0.64,
          )
      })
      if (pattern === 'layer' || pattern === 'pellet') {
        const split = base - (fluid * v.lower) / (100 * h)
        area('lower', 'Lower phase', 0, ypos(split), () => {
          poly(
            pattern === 'layer' ? 'Lower liquid' : 'Sediment',
            cut(split, base, inner),
            'accent',
            'edge',
            0.58,
          )
          oval(
            'Interface',
            0,
            ypos(split),
            width(split, inner),
            Math.min(meniscus * 0.72, (base - split) * h * 0.27),
            'accent:28',
            'edge',
            0.52,
          )
        })
        handle('interface', 'Move boundary', 0, ypos(split), { y: ['lower', -fluid / 100], group: 'lower' })
      } else if (pattern === 'bands')
        area('bands', 'Bands', 0, surface + fluid * 0.55, () => {
          for (const [a, b, tone] of [
            [0.23, 0.31, 'core'],
            [0.46, 0.51, 'accent'],
            [0.74, 0.88, 'core:-8'],
          ])
            poly('Band', cut(start + (fluid * a) / h, start + (fluid * b) / h, inner), tone, 'edge', 0.43)
        })
      else if (pattern !== 'plain')
        area('particles', 'Suspension', 0, surface + fluid * 0.5, () => {
          for (let i = 0; i < v.count; i++) {
            const t = start + ((0.12 + random() * 0.74) * fluid) / h
            const r = Math.max(0.08, Math.min(1.7 + random() * 3.7, fluid * 0.098, width(t, inner) * 0.25))
            const x = (random() * 2 - 1) * Math.max(0, width(t, inner) - r - 2)
            const b = pattern === 'bubbles'
            const y = ypos(t)
            oval(
              b ? 'Bubble' : pattern === 'dots' ? 'Particle' : 'Colony',
              x,
              y,
              r,
              r * (dish ? 0.66 : 1),
              b ? 'light' : i % 3 ? 'core' : 'accent',
              'edge',
              0.4,
            )
            if (b && shaded)
              oval('Reflection', x - r * 0.29, y - r * 0.29, r * 0.3, r * 0.26, '#ffffff', null)
          }
        })
    }
    if (shaded)
      area('reflections', 'Reflections', -w * 0.7, 0, () => {
        const a = necked ? 0.38 : 0.13,
          b = form === 'micro' ? 0.76 : 0.85
        const strip = (label, low, high, tint) => {
          const list = seq(20, (i) => a + ((b - a) * i) / 19)
          const points = (f) => list.map((t) => [width(t) * f, ypos(t)])
          poly(label, [...points(low), ...points(high).reverse()], tint, null)
        }
        strip('Window reflection', -0.86, -0.76, 'light:30')
        strip('Refraction', 0.89, 0.94, 'body:-12')
      })
    area('rim', 'Opening', 0, top, () => {
      if (dish) oval('Top rim', 0, top, w, Math.min(9, h * 0.16), 'light', 'edge', 0.94)
      else if (!square) box('Lip', -cap - 2, top - 4, 2 * cap + 4, 7, 3, 'body:22', 'edge', 0.92)
      else
        line(
          'Opening',
          [
            [-w, top],
            [w, top],
          ],
          'edge',
          1.2,
        )
      if (closure === 'flip') box('Hinge', -cap - 9, top - 4, 12, 10, 3, 'core', 'edge', 0.88)
    })
    if (v.graduations)
      area('marks', 'Scale marks', w * 0.45, 0, () => {
        const from = necked ? 0.42 : 0.155,
          to = form === 'micro' ? 0.77 : 0.86
        const count = v.graduations
        for (let j = 0; j < count; j++) {
          const t = from + (to - from) * (count === 1 ? 0.5 : j / (count - 1)),
            r = width(t) * 0.85
          const n = Math.min(r * 0.76, j % 5 === 0 ? 18 : 9)
          line(
            j % 5 === 0 ? 'Major tick' : 'Tick',
            [
              [r - n, ypos(t)],
              [r, ypos(t)],
            ],
            'edge',
            j % 5 === 0 ? 0.89 : 0.55,
          )
        }
      })
    if (v.label !== 'none') {
      const y = ypos(necked ? 0.635 : 0.376),
        r = 0.62 * width((y - top) / h),
        l = Math.min(36, h * 0.215)
      const x = v.graduations ? -r * 0.22 : 0
      area('label', 'Label', x, y, () => {
        box('Label paper', x - r, y - l * 0.5, r * 2, l, Math.min(3, l * 0.15), '#ffffff', 'edge', 0.55)
        if (v.label === 'stripe')
          box('Color band', x - r + 1.5, y - l * 0.46, 2 * r - 3, l * 0.31, 1.3, 'accent', null)
        if (v.label === 'barcode')
          for (let j = 0; j < 12; j++) {
            const pos = x + r * (((j + 0.5) / 12) * 1.71 - 0.855)
            box('Bar', pos, y - l * 0.3, r * (j % 3 === 0 ? 0.09 : 0.048), l * 0.6, 0, 'edge', null)
          }
      })
    }
    handle('width', 'Body width', w, ypos(form === 'flask' ? 0.91 : form === 'round' ? 0.63 : 0.45), {
      x: ['width', 0.5],
    })
    handle('height', 'Height', 0, bottom, { y: ['height', 0.5] })
    handle('level', 'Liquid level', -Math.max(12, width(start, inner) * 0.51), surface, {
      group: v.level ? 'liquid' : 'body',
      y: ['level', -room / 100],
    })
    if (necked) handle('neck', 'Neck width', cap, top + 5, { x: ['neck', w / 100] })
    if (closure === 'none') return
    const flip = closure === 'flip',
      lift = flip ? 0 : v.lift
    const r = cap + Math.min(7, w * 0.16),
      y = top - 5 - lift
    const thickness = Math.min(25, Math.max(8, h * (closure === 'lid' ? 0.13 : 0.16)))
    const phi = flip ? -v.opening : 0
    area('cap', flip ? 'Hinged cap' : 'Cap', flip ? -r : 0, y, () => {
      local(-r, y, phi, () => {
        if (closure === 'plug' || flip)
          poly(
            'Stopper',
            [
              [r * 0.31, -3],
              [r * 1.69, -3],
              [r * 1.54, 10],
              [r * 0.46, 10],
            ],
            'core:-19',
            'edge',
            0.73,
          )
        box('Cap body', 0, -thickness, r * 2, thickness + 3, Math.min(5, r * 0.3), 'core', 'edge', 1.04)
        if (closure === 'screw') {
          const n = Math.min(21, Math.round(r * 0.36))
          for (let j = 0; j < n; j++) {
            const x = r * (0.13 + (1.74 * j) / Math.max(1, n - 1))
            line(
              'Grip',
              [
                [x, 3 - thickness],
                [x, -1],
              ],
              j === 0 || j === n - 1 ? 'core:42' : 'core:-37',
              0.63,
            )
          }
        }
        if (flip)
          box('Lift tab', r * 2 - 2, -thickness + 2, 8, Math.min(thickness, 8), 2.6, 'core', 'edge', 0.75)
        if (shaded)
          line(
            'Cap glint',
            [
              [4, 2.8 - thickness],
              [r * 1.7, 2.8 - thickness],
            ],
            'core:43',
            0.92,
          )
      })
    })
    if (flip)
      handle('open', 'Open the lid', 2 * r * Math.cos(rad(phi)) - r, y + 2 * r * Math.sin(rad(phi)), {
        group: 'cap',
        angle: 'opening',
        sign: -1,
        anchor: [-r, y],
        initial: 90,
      })
    else handle('lift', 'Lift cap', 0, y - thickness, { group: 'cap', y: ['lift', -1] })
  }
  BioMotifs.vessel = vessel

  const glass = [
    ['test_tube', 'Test tube', 'tube', 'lagoon', { level: 62 }, 'sample glass round'],
    [
      'culture_tube',
      'Capped tube',
      'tube',
      'lichen',
      { width: 57, height: 190, pattern: 'dots', label: 'stripe', closure: 'screw' },
      'test culture',
    ],
    [
      'two_layers',
      'Two liquid phases',
      'tube',
      'arctic',
      { level: 77, lower: 39, pattern: 'layer', width: 69, height: 166 },
      'separation layer',
    ],
    [
      'banded_tube',
      'Banded tube',
      'tube',
      'violet',
      { width: 61, height: 182, level: 81, pattern: 'bands' },
      'bands separation',
    ],
    [
      'stopper_tube',
      'Tube with stopper',
      'tube',
      'iris',
      { closure: 'plug', width: 70, height: 165, level: 42, lift: 37 },
      'stopper open',
    ],
    [
      'microtube',
      'Hinged microtube',
      'micro',
      'arctic',
      { width: 84, height: 156, level: 51, closure: 'flip', opening: 117, graduations: 5 },
      'microcentrifuge open',
    ],
    [
      'closed_microtube',
      'Closed microtube',
      'micro',
      'jade',
      { width: 91, height: 156, closure: 'flip', pattern: 'pellet', lower: 23, level: 45 },
      'microcentrifuge sediment',
    ],
    [
      'micro_suspension',
      'Tube with particles',
      'micro',
      'violet',
      { width: 91, height: 156, closure: 'flip', opening: 71, pattern: 'dots', count: 14, level: 65 },
      'suspension sample',
    ],
    [
      'graduated_conical',
      'Graduated conical tube',
      'cone',
      'sky',
      { width: 74, height: 185, graduations: 13, closure: 'screw', level: 52 },
      'conical centrifuge',
    ],
    [
      'spin_tube',
      'Tube with sediment',
      'cone',
      'orchid',
      {
        width: 103,
        height: 185,
        closure: 'screw',
        pattern: 'pellet',
        lower: 23,
        graduations: 9,
        label: 'white',
        level: 69,
      },
      'centrifuge pellet sediment',
    ],
    [
      'sample_vial',
      'Sample vial',
      'vial',
      'amber',
      { width: 89, height: 135, closure: 'screw', label: 'barcode' },
      'bar code',
    ],
    [
      'cryo_vial',
      'Marked vial',
      'vial',
      'sky',
      { width: 67, height: 165, closure: 'screw', label: 'stripe', graduations: 6, level: 60 },
      'sample screw cap',
    ],
    [
      'cuvette',
      'Optical cuvette',
      'cuvette',
      'arctic',
      { width: 86, height: 178, wall: 7, level: 65 },
      'spectroscopy quartz square',
    ],
    [
      'empty_beaker',
      'Empty beaker',
      'beaker',
      'stone',
      { width: 146, height: 166, level: 0, graduations: 11 },
      'glassware pour',
    ],
    [
      'full_beaker',
      'Beaker with liquid',
      'beaker',
      'lagoon',
      { width: 149, height: 166, level: 61, graduations: 11 },
      'glassware solution',
    ],
    [
      'foam_beaker',
      'Beaker with bubbles',
      'beaker',
      'amber',
      { width: 150, height: 145, level: 74, pattern: 'bubbles', count: 22 },
      'bubbles',
    ],
    [
      'measuring_cylinder',
      'Graduated cylinder',
      'cylinder',
      'arctic',
      { width: 57, height: 215, level: 57, graduations: 21 },
      'measurement glassware',
    ],
    [
      'erlenmeyer',
      'Conical flask',
      'flask',
      'lagoon',
      { width: 171, height: 172, neck: 36, level: 42, graduations: 5 },
      'erlenmeyer solution',
    ],
    [
      'shaker_flask',
      'Stoppered flask',
      'flask',
      'amber',
      { width: 174, height: 168, neck: 40, level: 44, pattern: 'bubbles', count: 19, closure: 'plug' },
      'erlenmeyer',
    ],
    [
      'round_flask',
      'Round bottom flask',
      'round',
      'orchid',
      { width: 136, height: 190, neck: 34, level: 34 },
      'glassware bulb',
    ],
    [
      'phase_flask',
      'Flask with two phases',
      'round',
      'arctic',
      { width: 140, height: 180, neck: 32, level: 53, pattern: 'layer', lower: 43 },
      'phase separation',
    ],
    [
      'stock_bottle',
      'Reagent bottle',
      'bottle',
      'sky',
      { width: 124, height: 175, closure: 'screw', neck: 60, label: 'stripe', level: 55 },
      'bottle stock',
    ],
    [
      'amber_bottle',
      'Glass bottle',
      'bottle',
      'amber',
      { width: 120, height: 160, closure: 'screw', neck: 54, level: 77, label: 'white', lift: 21 },
      'storage amber',
    ],
    [
      'dish_cover',
      'Covered dish',
      'dish',
      'coral',
      { width: 197, height: 48, level: 37, closure: 'lid', lift: 14 },
      'petri dish culture side view',
    ],
  ]
  for (const [key, title, form, palette, values, tags] of glass)
    add('vessel', key, title, palette, { ...values, form }, 'lab glassware ' + tags, 'shaded')
})

BioDesign.register((add) => {
  // A small single-line alphabet keeps addresses editable as paths at every size.
  const letters = {
    A: [
      [
        [0, 10],
        [3, 0],
        [6, 10],
      ],
      [
        [1, 7],
        [5, 7],
      ],
    ],
    B: [
      [
        [0, 10],
        [0, 0],
        [4, 0],
        [5.5, 1.3],
        [5.5, 3.8],
        [4, 5],
        [0, 5],
      ],
      [
        [4, 5],
        [6, 6.6],
        [6, 8.5],
        [4.5, 10],
        [0, 10],
      ],
    ],
    C: [
      [
        [6, 1.4],
        [4.5, 0],
        [2, 0],
        [0, 2],
        [0, 8],
        [2, 10],
        [4.5, 10],
        [6, 8.6],
      ],
    ],
    D: [
      [
        [0, 10],
        [0, 0],
        [3.5, 0],
        [6, 2.4],
        [6, 7.6],
        [3.5, 10],
        [0, 10],
      ],
    ],
    E: [
      [
        [6, 0],
        [0, 0],
        [0, 10],
        [6, 10],
      ],
      [
        [0, 5],
        [5, 5],
      ],
    ],
    F: [
      [
        [6, 0],
        [0, 0],
        [0, 10],
      ],
      [
        [0, 5],
        [5, 5],
      ],
    ],
    G: [
      [
        [6, 1.5],
        [4.5, 0],
        [2, 0],
        [0, 2],
        [0, 8],
        [2, 10],
        [4.5, 10],
        [6, 8.5],
        [6, 5.5],
        [3.5, 5.5],
      ],
    ],
    H: [
      [
        [0, 0],
        [0, 10],
      ],
      [
        [0, 5],
        [6, 5],
      ],
      [
        [6, 0],
        [6, 10],
      ],
    ],
    I: [
      [
        [1, 0],
        [5, 0],
      ],
      [
        [3, 0],
        [3, 10],
      ],
      [
        [1, 10],
        [5, 10],
      ],
    ],
    J: [
      [
        [1, 0],
        [6, 0],
      ],
      [
        [5, 0],
        [5, 8],
        [3.5, 10],
        [1.5, 10],
        [0, 8.5],
      ],
    ],
    K: [
      [
        [0, 0],
        [0, 10],
      ],
      [
        [6, 0],
        [0, 6],
      ],
      [
        [2.5, 3.5],
        [6, 10],
      ],
    ],
    L: [
      [
        [0, 0],
        [0, 10],
        [6, 10],
      ],
    ],
    M: [
      [
        [0, 10],
        [0, 0],
        [3, 5.5],
        [6, 0],
        [6, 10],
      ],
    ],
    N: [
      [
        [0, 10],
        [0, 0],
        [6, 10],
        [6, 0],
      ],
    ],
    O: [
      [
        [2, 0],
        [4, 0],
        [6, 2],
        [6, 8],
        [4, 10],
        [2, 10],
        [0, 8],
        [0, 2],
        [2, 0],
      ],
    ],
    P: [
      [
        [0, 10],
        [0, 0],
        [4.2, 0],
        [6, 1.5],
        [6, 4],
        [4.2, 5.5],
        [0, 5.5],
      ],
    ],
    1: [
      [
        [1, 2],
        [3, 0],
        [3, 10],
      ],
      [
        [1, 10],
        [5, 10],
      ],
    ],
    2: [
      [
        [0, 2],
        [1.5, 0],
        [4.5, 0],
        [6, 1.5],
        [6, 3.6],
        [0, 10],
        [6, 10],
      ],
    ],
    3: [
      [
        [0, 1.5],
        [1.5, 0],
        [4.5, 0],
        [6, 1.5],
        [6, 3.4],
        [4, 5],
        [2, 5],
      ],
      [
        [4, 5],
        [6, 6.5],
        [6, 8.5],
        [4.5, 10],
        [1.5, 10],
        [0, 8.5],
      ],
    ],
    4: [
      [
        [4.7, 10],
        [4.7, 0],
        [0, 6.8],
        [6, 6.8],
      ],
    ],
    5: [
      [
        [6, 0],
        [0.6, 0],
        [0.4, 4.6],
        [4.3, 4.6],
        [6, 6],
        [6, 8.4],
        [4.4, 10],
        [1.5, 10],
        [0, 8.5],
      ],
    ],
    6: [
      [
        [5.6, 0.9],
        [4.2, 0],
        [2, 0],
        [0, 2.4],
        [0, 8],
        [1.7, 10],
        [4.4, 10],
        [6, 8.4],
        [6, 6],
        [4.5, 4.5],
        [2, 4.5],
        [0, 6],
      ],
    ],
    7: [
      [
        [0, 0],
        [6, 0],
        [2, 10],
      ],
    ],
    8: [
      [
        [1.6, 5],
        [0, 3.5],
        [0, 1.5],
        [1.6, 0],
        [4.4, 0],
        [6, 1.5],
        [6, 3.5],
        [4.4, 5],
        [1.6, 5],
        [0, 6.5],
        [0, 8.5],
        [1.6, 10],
        [4.4, 10],
        [6, 8.5],
        [6, 6.5],
        [4.4, 5],
      ],
    ],
    9: [
      [
        [0.4, 9.1],
        [1.8, 10],
        [4, 10],
        [6, 7.6],
        [6, 2],
        [4.3, 0],
        [1.6, 0],
        [0, 1.6],
        [0, 4],
        [1.5, 5.5],
        [4, 5.5],
        [6, 4],
      ],
    ],
  }
  letters[0] = letters.O
  function address(d, name, text, x, y, height) {
    const ops = []
    const scale = height / 10
    for (let i = 0; i < text.length; i++) {
      const dx = 9 * (i - (text.length - 1) / 2) - 3
      for (const path of letters[text[i]])
        ops.push('M', ...path.map(([px, py]) => [x + (dx + px) * scale, y + (py - 5) * scale]))
    }
    d.part(name + ' ' + text, ops, 'none', 'edge', height * 0.053)
  }
  function grid(d) {
    const { v, area, box, poly, line, oval, random, handle } = d
    const { rows, cols, form, pattern, shape } = v
    const pitch = Math.min(196 / cols, 181 / ((rows * v.tilt) / 100))
    const rowHeight = (pitch * v.tilt) / 100
    const w = cols * pitch,
      h = rows * rowHeight,
      pad = form === 'array' ? 0 : Math.min(11, pitch * 0.45)
    const depth = ['array', 'strip'].includes(form) ? 0 : v.depth
    const skew = form === 'array' ? 0 : v.skew
    const offset = (y) => (skew * y) / (h + pad * 2)
    const top = -h / 2 - pad,
      left = -w / 2 - pad
    const width = -2 * left
    const sw = Math.min(1.09, pitch * 0.032)
    const rr = (pitch * v.size) / 200,
      ry = (Math.min(rowHeight, pitch) * v.size) / 200
    function rect(name, x, y, width, height, ink, outline = 'edge', weight = sw) {
      poly(
        name,
        [
          [x + offset(y), y],
          [x + width + offset(y), y],
          [x + width + offset(y + height), y + height],
          [x + offset(y + height), y + height],
        ],
        ink,
        outline,
        weight,
      )
    }
    const colors = ['feature', 'accent', 'core', 'body:-20', 'light']
    function color(r, c) {
      const shade = colors[(r + c) % v.tones]
      const x = cols === 1 ? 0.5 : c / (cols - 1),
        y = rows === 1 ? 0.5 : r / (rows - 1)
      switch (pattern) {
        case 'row':
          return colors[r % v.tones]
        case 'col':
          return colors[c % v.tones]
        case 'checks':
          return shade
        case 'ramp':
          return 'core:' + Math.round(77 - 98 * x)
        case 'step':
          return x <= y ? 'core' : 'light'
        case 'edge':
          return !r || !c || r === rows - 1 || c === cols - 1 ? 'feature' : 'light'
        case 'cross':
          return Math.abs(x - y) < 0.54 / Math.max(1, rows - 1) ||
            Math.abs(1 - x - y) < 0.54 / Math.max(1, rows - 1)
            ? 'accent'
            : 'light'
        case 'center':
          return Math.hypot((x - 0.5) * 1.48, y - 0.5) < 0.46 ? 'feature' : 'body:34'
        case 'spots':
          return random() < 0.48 ? shade : 'light'
        case 'filled':
          return 'feature'
        default:
          return 'light:25'
      }
    }
    if (form !== 'array') {
      if (depth)
        area('base', 'Base thickness', 0, -top + depth / 2, () => {
          rect('Bottom', left - offset(depth), top + depth, width, -top * 2, 'body:-15')
          const end = -top
          const side = skew >= 0 ? left : -left
          poly(
            'Side',
            [
              [side + offset(top), top],
              [side + offset(end), end],
              [side + offset(end), end + depth],
              [side + offset(top), top + depth],
            ],
            'body:-27',
            'edge',
            sw,
          )
          box(
            'Front',
            left + offset(end),
            end,
            width,
            depth,
            Math.min(2, depth * 0.23),
            'body:-11',
            'edge',
            sw,
          )
          if (depth > 6)
            line(
              'Foot',
              [
                [left + offset(end) + 1, end + depth - 2.8],
                [-left + offset(end) - 1, end + depth - 2.8],
              ],
              'edge',
              sw * 0.59,
            )
        })
      area('body', form === 'strip' ? 'Bridge' : 'Top panel', 0, 0, () => {
        if (form === 'strip') {
          for (let r = 0; r < rows; r++) {
            const mid = rowHeight * (r + 0.5 - rows / 2)
            rect(
              'Bridge',
              left + pad * 0.65,
              mid - rowHeight * 0.175,
              width - pad * 1.3,
              rowHeight * 0.35,
              'body:25',
            )
          }
        } else {
          const a = Math.min(11, pad * 0.88)
          if (skew === 0) box('Top panel', left, top, width, -top * 2, a, 'body:32', 'edge', sw * 1.2)
          else rect('Top panel', left, top, width, -top * 2, 'body:32', 'edge', sw * 1.2)
          if (form === 'plate') {
            const q = pad * 0.56
            rect(
              'Inner border',
              left + q,
              top + q,
              width - 2 * q,
              -top * 2 - 2 * q,
              'body:52',
              'edge',
              sw * 0.54,
            )
            poly(
              'Corner mark',
              [
                [left + q / 2 + offset(top + q / 2), top + q / 2],
                [left + q * 2 + offset(top + q / 2), top + q / 2],
                [left + q / 2 + offset(top + 2 * q), top + 2 * q],
              ],
              'edge',
              null,
            )
          }
        }
      })
    }
    if (v.labels) {
      const size = Math.min(11, pitch * 0.442, rowHeight * 0.6)
      const gap = Math.min(4, Math.max(sw * 2.2, size * 0.5))
      area('addresses', 'Position labels', left, top, () => {
        for (let r = 0; r < rows; r++) {
          const y = rowHeight * (r + 0.5 - rows / 2)
          address(
            d,
            'Row',
            String.fromCharCode(65 + r),
            left + offset(y) - gap - size * 0.38 - Math.abs(offset(size * 0.6)),
            y,
            size,
          )
        }
        for (let c = 0; c < cols; c++) {
          address(
            d,
            'Column',
            String(c + 1),
            pitch * (c + 0.5 - cols / 2) + offset(top),
            top - size * 0.5 - gap,
            size,
          )
        }
      })
    }
    function mark(name, x, y, w, h, tone, stroke, pen) {
      if (shape === 'round') oval(name, x, y, w, h, tone, stroke, pen)
      else if (shape === 'diamond')
        poly(
          name,
          [
            [x - w, y],
            [x, y - h],
            [x + w, y],
            [x, y + h],
          ],
          tone,
          stroke,
          pen,
        )
      else
        box(
          name,
          x - w,
          y - h,
          w * 2,
          h * 2,
          shape === 'square' ? 0 : Math.min(w, h) * 0.43,
          tone,
          stroke,
          pen,
        )
    }
    for (let r = 0; r < rows; r++) {
      const label = String.fromCharCode(65 + r),
        y = rowHeight * (r + 0.5 - rows / 2)
      area('row' + label, 'Row ' + label, offset(y), y, () => {
        for (let c = 0; c < cols; c++) {
          const x = pitch * (c + 0.5 - cols / 2) + offset(y)
          const address = label + (c + 1)
          const defaultTone = color(r, c)
          const tone = d.a.wells?.[address] || defaultTone
          const pen = Math.min(sw, ry * 0.12)
          const pos = form === 'rack' ? y - ry * 0.25 : y
          if (v.inset) {
            mark('Rim ' + address, x, y, rr, ry, form === 'rack' ? 'body:-12' : 'body:12', 'edge', pen)
            mark('Well ' + address, x, pos, rr * 0.78, ry * 0.78, tone, 'edge', pen * 0.67)
          } else mark('Well ' + address, x, pos, rr, ry, tone, 'edge', pen * 0.83)
          if (v.shine)
            oval(
              'Shine ' + address,
              x - rr * 0.25,
              pos - ry * 0.33,
              rr * 0.22,
              ry * 0.115,
              'light:40',
              null,
            )
        }
      })
    }
    if (form !== 'array') {
      handle('tilt', 'Spread rows', 0, -top, { y: ['tilt', (pitch * rows) / 200] })
      if (depth)
        handle('depth', 'Base height', offset(-top), -top + depth, { y: ['depth', 1], group: 'base' })
      handle('skew', 'Slant base', left + offset(top), top, { x: ['skew', -0.5] })
    }
    const y = rowHeight * (0.5 - rows / 2)
    handle('size', 'Mark size', pitch * (0.5 - cols / 2) + rr + offset(y), y, {
      group: 'rowA',
      x: ['size', pitch / 200],
    })
  }
  BioMotifs.array = grid
  const examples = [
    [
      'plate6',
      '6-well plate',
      'sky',
      { rows: 2, cols: 3, pattern: 'row', shine: true, tilt: 70, skew: -35 },
    ],
    [
      'plate12',
      '12-well plate',
      'jade',
      { rows: 3, cols: 4, pattern: 'col', shine: true, tilt: 86, skew: -24 },
    ],
    [
      'plate24',
      '24-well plate',
      'lagoon',
      { labels: true, rows: 4, cols: 6, pattern: 'checks', shine: true, tilt: 87 },
    ],
    ['plate48', '48-well plate', 'orchid', { rows: 6, cols: 8, pattern: 'row', depth: 0, tilt: 100 }],
    ['plate96', '96-well plate', 'arctic', { labels: true, depth: 0, tilt: 100 }],
    [
      'plate384',
      '384-well plate',
      'stone',
      { labels: true, rows: 16, cols: 24, depth: 0, tilt: 100, inset: false },
    ],
    ['plate_shades', 'Plate with color ramp', 'violet', { tilt: 68, skew: -44, pattern: 'ramp' }],
    ['plate_groups', 'Plate with marked border', 'jade', { pattern: 'edge', tilt: 72, skew: 45 }],
    [
      'tube_strip',
      '8-tube strip',
      'sky',
      { form: 'strip', rows: 1, cols: 8, pattern: 'filled', depth: 0, tilt: 100, shine: true },
    ],
    [
      'tube_rack',
      'Tube rack',
      'cobalt',
      { form: 'rack', rows: 3, cols: 6, depth: 29, skew: -62, tilt: 70, pattern: 'spots', shine: true },
    ],
    [
      'vial_block',
      'Sample rack',
      'amber',
      { form: 'rack', rows: 4, cols: 5, depth: 19, skew: 54, tilt: 72, pattern: 'col', shape: 'cut' },
    ],
    [
      'square_wells',
      'Square-well plate',
      'lagoon',
      { rows: 6, cols: 8, shape: 'cut', pattern: 'ramp', skew: -31 },
    ],
    [
      'dot_array',
      'Spot array',
      'iris',
      { form: 'array', rows: 12, cols: 12, pattern: 'spots', inset: false, tilt: 100 },
    ],
    [
      'square_array',
      'Tile array',
      'jade',
      {
        form: 'array',
        rows: 8,
        cols: 8,
        shape: 'square',
        pattern: 'checks',
        inset: false,
        tilt: 100,
        size: 91,
      },
    ],
    [
      'diamond_grid',
      'Diamond grid',
      'violet',
      { form: 'array', rows: 7, cols: 7, shape: 'diamond', pattern: 'cross', inset: false, tilt: 100 },
    ],
    [
      'strip_grid',
      'Rows of strips',
      'amber',
      { form: 'strip', rows: 4, cols: 8, depth: 0, tilt: 98, pattern: 'row', tones: 4 },
    ],
  ]
  for (const [key, name, palette, values] of examples)
    add(
      'array',
      key,
      name,
      palette,
      values,
      'editable array grid ' + (values.form || 'multiwell microplate') + ' diagram',
    )
})
