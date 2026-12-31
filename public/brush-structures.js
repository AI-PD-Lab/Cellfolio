// Hand-drawn cross sections. Each motif has a local origin on the guide path.
// Structures are schematic and do not imply dimensions or molecular stoichiometry.
const BrushStructures = (() => {
  const names = {
    neckSpine: 'Mushroom spine',
    fineSpine: 'Thin spine',
    stubSpine: 'Stubby spine',
    bouton: 'Synaptic bouton',
    sheath: 'Layered myelin',
    swelling: 'Axonal swelling',
    cadherin: 'Cadherin pair',
    desmosome: 'Desmosome',
    connexon: 'Gap junction channel',
    seal: 'Tight contact',
    integrin: 'Matrix anchor',
    laminin: 'Laminin',
    proteoglycan: 'Proteoglycan',
    bandedFiber: 'Banded fibril',
    tie: 'Fiber crosslink',
    osteocyte: 'Osteocyte',
    columnStack: 'Cartilage column',
    adipocyte: 'Fat cell',
  }

  function register(add) {
    const trunk = (m, width = 0.27) => [m.bar(0, width, 0), m.line(0, 0.034, 4)]
    const spines = (m, k, gap, jitter, flip = false, phase = 0.5) =>
      m.cell(k, gap, 1, flip ? 0.098 : -0.098, 0, { flip, phase, jitter })
    add('dendrite', 'vessels', 'Spiny dendrite', 63, 'bend', 'lagoon', (m) => ({
      tracks: [
        spines(m, 'neckSpine', 0.92, 0.17),
        spines(m, 'fineSpine', 0.92, 0.19, true, 0.11),
        spines(m, 'stubSpine', 0.92, 0.13, true, 0.63),
        ...trunk(m),
      ],
    }))
    for (const [id, label, kind, gap, palette] of [
      ['spineHeads', 'Mushroom spines', 'neckSpine', 0.86, 'ocean'],
      ['thinSpines', 'Thin spines', 'fineSpine', 0.55, 'lilac'],
      ['stubbySpines', 'Stubby spines', 'stubSpine', 0.61, 'earth'],
    ])
      add(id, 'vessels', label, 81, 'bend', palette, (m) => ({
        tracks: [spines(m, kind, gap, 0.08), ...trunk(m)],
      }))
    add('synapticContacts', 'vessels', 'Synaptic contacts', 78, 'line', 'lagoon', (m) => ({
      tracks: [
        spines(m, 'neckSpine', 1.22, 0),
        ...trunk(m),
        m.cell('bouton', 1.22, 1, -1.03, 1, { detail: m.bright }),
      ],
    }))
    add('boutons', 'vessels', 'Axon terminals', 80, 'bend', 'lilac', (m) => ({
      tracks: [m.bar(0, 0.17, 1), m.cell('bouton', 1, 1, 0.61, 0, { jitter: 0.04, detail: m.bright })],
    }))
    add('lamellae', 'vessels', 'Layered myelin', 77, 'bend', 'ocean', (m) => ({
      tracks: [m.bar(0, 0.21, 2), m.line(0, 0.037, 4), m.cell('sheath', 1.58, 1, 0, 0)],
    }))
    add('swellings', 'vessels', 'Axon with swellings', 78, 'wave', 'earth', (m) => ({
      tracks: [m.bar(0, 0.12, 0), m.cell('swelling', 1.31, 1, 0, 0, { detail: m.extra, jitter: 0.11 })],
    }))
    const faces = (m, w = 0.34) => [
      m.bar(-w - 0.055, 0.11, 0),
      m.bar(w + 0.055, 0.11, 1),
      m.line(-w - 0.055, 0.02, 4),
      m.line(w + 0.055, 0.02, 4),
    ]
    add('cadherins', 'contacts', 'Adherens junction', 86, 'bend', 'ocean', (m) => ({
      tracks: [
        ...faces(m),
        m.cell('cadherin', 0.49, 1, 0, 3, { detail: m.bright }),
        ...[-0.62, 0.62].map((y) => m.cell('actin', 0.36, 0.51, y, 1)),
      ],
    }))
    add('desmosomes', 'contacts', 'Desmosomes', 91, 'line', 'rose', (m) => ({
      tracks: [...faces(m), m.cell('desmosome', 1.58, 1, 0, 3, { detail: m.bright })],
    }))
    add('gapChannels', 'contacts', 'Gap junction', 105, 'bend', 'lilac', (m) => ({
      tracks: [...faces(m, 0.11), m.cell('connexon', 0.46, 1, 0, 2, { detail: m.pale })],
    }))
    add('tightContacts', 'contacts', 'Tight junction', 110, 'line', 'blue', (m) => ({
      tracks: [...faces(m, 0.035), m.cell('seal', 0.36, 1, 0, 1)],
    }))
    add('junctionStrip', 'contacts', 'Cell junctions in sequence', 91, 'line', 'lagoon', (m) => ({
      tracks: [
        ...faces(m),
        m.cell('cadherin', 0.48, 1, 0, 3, { start: 0.08, end: 0.38, detail: m.bright }),
      ],
      pins: [
        m.pin('desmosome', 0.51, 3, 0, { detail: m.bright }),
        m.pin('desmosome', 0.81, 3, 0, { detail: m.bright }),
      ],
    }))
    add('matrixAdhesion', 'contacts', 'Cell–matrix adhesion', 74, 'bend', 'lagoon', (m) => ({
      tracks: [
        m.bar(0, 0.18),
        m.cell('integrin', 0.76, 1, 0, 3, { detail: m.bright }),
        m.cell('actin', 0.32, 0.42, -0.5, 0),
        m.cell('bandedFiber', 1.04, 0.83, 0.57, 1),
      ],
    }))
    add('lamininNet', 'matrix', 'Laminin links', 72, 'wave', 'ocean', (m) => ({
      tracks: [
        m.cell('laminin', 0.78, 1, 0, 1),
        m.cell('laminin', 0.78, 1, 0, 0, { phase: 0, flip: true }),
      ],
    }))
    add('proteoglycans', 'matrix', 'Proteoglycan aggregate', 76, 'bend', 'lilac', (m) => ({
      tracks: [
        m.line(0, 0.045),
        m.cell('proteoglycan', 0.87, 1, 0, 0, { turn: -7 }),
        m.cell('proteoglycan', 0.87, 0.88, 0, 1, { phase: 0.1, flip: true, turn: 5 }),
      ],
    }))
    add('bandedCollagen', 'matrix', 'Banded collagen fibril', 104, 'bend', 'earth', (m) => ({
      tracks: [m.bar(0, 0.229), m.cell('bandedFiber', 1.18, 1, 0, 0)],
    }))
    add('linkedFibers', 'matrix', 'Crosslinked fibrils', 82, 'bend', 'blue', (m) => ({
      tracks: [
        m.cell('tie', 0.8, 0.93, 0, 2),
        ...[-0.31, 0.31].flatMap((y, i) => [m.bar(y, 0.21), m.cell('bandedFiber', 1, 0.86, y, i)]),
      ],
    }))
    add('basalLamina', 'matrix', 'Basal lamina', 65, 'bend', 'lagoon', (m) => ({
      tracks: [
        m.bar(-0.52, 0.125, 0),
        m.cell('laminin', 0.94, 0.83, 0.089, 1),
        m.cell('proteoglycan', 0.94, 0.58, 0.21, 3, { phase: 0.03 }),
        m.layer('wave', 0.36, 0.07, 0, { step: 1.55, amplitude: 0.084 }),
        m.layer('wave', 0.36, 0.07, 1, { step: 1.55, amplitude: 0.084, phase: 0.5 }),
      ],
    }))
    add('boneCells', 'cells', 'Bone cells in matrix', 84, 'bend', 'earth', (m) => ({
      tracks: [m.bar(0, 1.08, 4), m.cell('osteocyte', 1.07, 1, 0, 0, { jitter: 0.14, detail: m.extra })],
    }))
    add('cartilage', 'cells', 'Cartilage columns', 105, 'line', 'ocean', (m) => ({
      tracks: [m.bar(0, 1.39, 4), m.cell('columnStack', 0.62, 1, 0, 1, { jitter: 0.04, detail: m.extra })],
    }))
    add('adipose', 'cells', 'Adipose tissue', 62, 'line', 'earth', (m) => ({
      tracks: [
        m.cell('adipocyte', 0.92, 1, -0.38, 0, { jitter: 0.09, detail: m.extra }),
        m.cell('adipocyte', 0.92, 1, 0.38, 0, { phase: 0.04, jitter: 0.09, flip: true, detail: m.extra }),
      ],
    }))
  }
  function motif(k, { c, d, e, u, w, orb, line, organic, rect, bar, both }) {
    const stroke = (ps, ink = e, width = 0.025) => line(ps, ink, u * width, true)
    const band = (ps, ink = c, width = 0.08) => bar(ps, ink, u * width, true)
    const spot = (x, y, r = 0.035, ink = d) => orb(x, y, r, r, ink, e, w * 0.7)
    if (k === 'neckSpine' || k === 'fineSpine' || k === 'stubSpine') {
      const slim = k === 'fineSpine',
        short = k === 'stubSpine'
      const top = short ? -0.39 : slim ? -0.85 : -0.81
      const radius = slim ? 0.103 : short ? 0.19 : 0.25
      const stalk = slim ? 0.039 : short ? 0.121 : 0.069
      const fall = top + radius * 1.17
      const side = [
        [0, top],
        [radius * 0.68, top + 0.023],
        [radius, top + radius * 0.67],
        [radius * 0.85, fall],
        [stalk * 1.14, short ? -0.112 : fall + 0.093],
        [stalk, -0.11],
        [0.163, 0.044],
      ]
      organic([
        ...side,
        ...side
          .slice(1)
          .reverse()
          .map(([x, y]) => [-x, y]),
      ])
      stroke(
        [
          [-radius * 0.57, top + 0.043],
          [0, top + 0.034],
          [radius * 0.57, top + 0.043],
        ],
        e,
        0.044,
      )
      stroke(
        [
          [-radius * 0.44, top + 0.101],
          [0, top + 0.09],
          [radius * 0.41, top + 0.101],
        ],
        d,
        0.026,
      )
    } else if (k === 'bouton') {
      organic([
        [-0.074, -0.645],
        [0.074, -0.645],
        [0.084, -0.43],
        [0.207, -0.272],
        [0.302, -0.117],
        [0.244, 0.021],
        [0, 0.057],
        [-0.236, 0.015],
        [-0.304, -0.137],
        [-0.206, -0.305],
        [-0.086, -0.441],
      ])
      stroke(
        [
          [-0.17, 0.003],
          [0, 0.021],
          [0.17, 0.003],
        ],
        e,
        0.035,
      )
      for (const [x, y] of [
        [-0.168, -0.09],
        [-0.036, -0.074],
        [0.102, -0.087],
        [0.207, -0.147],
        [0.043, -0.196],
        [-0.096, -0.219],
        [0.033, -0.316],
      ])
        spot(x, y, 0.044)
    } else if (k === 'sheath') {
      both((i) => {
        organic([
          [-0.656, 0.14 * i],
          [-0.532, 0.35 * i],
          [-0.28, 0.389 * i],
          [0.452, 0.378 * i],
          [0.597, 0.294 * i],
          [0.643, 0.121 * i],
          [0.187, 0.105 * i],
          [-0.453, 0.105 * i],
        ])
        for (let j = 0; j < 3; j++) {
          const y = i * (0.17 + 0.067 * j)
          stroke(
            [
              [-0.586 + 0.043 * j, 0.132 * i],
              [-0.48 + 0.034 * j, y],
              [-0.02, y + 0.008 * i],
              [0.473 - 0.032 * j, y],
              [0.576 - 0.042 * j, 0.129 * i],
            ],
            j % 2 ? e : d,
            0.022,
          )
        }
      })
      orb(0.18, -0.376, 0.138, 0.071, d)
      orb(0.21, -0.37, 0.072, 0.036, e, e, 0)
    } else if (k === 'swelling') {
      organic([
        [-0.448, -0.055],
        [-0.209, -0.173],
        [0.018, -0.203],
        [0.238, -0.144],
        [0.398, -0.044],
        [0.237, 0.148],
        [-0.075, 0.212],
        [-0.31, 0.102],
      ])
      for (const [x, y] of [
        [-0.195, -0.046],
        [-0.069, 0.063],
        [-0.041, -0.083],
        [0.084, -0.027],
        [0.18, 0.047],
      ])
        spot(x, y, 0.043)
    } else if (k === 'cadherin') {
      both((i) => {
        const pts = [
          [-0.091 * i, i * 0.5],
          [-0.091 * i, i * 0.241],
          [-0.056 * i, i * 0.113],
          [0.053 * i, -i * 0.006],
        ]
        band(pts, i > 0 ? c : d, 0.059)
        for (const [x, y] of [
          [-0.091, 0.293],
          [-0.076, 0.195],
          [-0.042, 0.106],
          [0.029, 0.026],
        ])
          spot(x * i, y * i, 0.052, i > 0 ? c : d)
        rect(-0.09 * i, 0.496 * i, 0.107, 0.041, i > 0 ? d : c)
      })
    } else if (k === 'desmosome') {
      both((i) => {
        for (const side of [-1, 1]) {
          for (let t = 0; t < 3; t++) {
            const delta = 0.065 * t
            stroke(
              [
                [0.12 * side, 0.536 * i],
                [0.286 * side, (0.615 + delta) * i],
                [0.529 * side, (0.674 + delta) * i],
                [0.689 * side, (0.825 + delta) * i],
              ],
              e,
              0.018,
            )
          }
        }
        for (const x of [-0.24, 0, 0.24]) {
          const a = x + 0.069 * i
          band(
            [
              [a, 0.476 * i],
              [a, 0.29 * i],
              [x + 0.026 * i, 0.133 * i],
              [x - 0.071 * i, -0.023 * i],
            ],
            i > 0 ? c : d,
            0.056,
          )
          spot(x - 0.045 * i, 0.006 * i, 0.045)
        }
        rect(0, i * 0.504, 0.393, 0.07, c)
        rect(0, i * 0.572, 0.347, 0.035, d)
      })
    } else if (k === 'connexon') {
      both((i) => {
        organic([
          [-0.107, 0],
          [-0.155, i * 0.093],
          [-0.159, i * 0.239],
          [-0.115, i * 0.311],
          [-0.039, i * 0.325],
          [0.144, i * 0.279],
          [0.154, i * 0.118],
          [0.117, 0],
        ])
        rect(0, i * 0.15, 0.037, 0.149, d)
        stroke(
          [
            [-0.108, i * 0.097],
            [-0.108, i * 0.21],
          ],
          d,
          0.022,
        )
      })
    } else if (k === 'seal') {
      both((i) => {
        band(
          [
            [-0.107 * i, 0.19 * i],
            [-0.107 * i, 0.038 * i],
            [-0.04 * i, 0],
            [0.024 * i, 0.049 * i],
            [0.024 * i, 0.192 * i],
          ],
          i === 1 ? c : d,
          0.042,
        )
        spot(-0.107 * i, 0.195 * i, 0.042)
      })
    } else if (k === 'integrin') {
      both((i) => {
        const a = i * 0.091,
          b = i * 0.053
        band(
          [
            [a, -0.405],
            [b, -0.257],
            [b, 0.121],
            [a, 0.266],
            [a * 0.33, 0.379],
          ],
          i === 1 ? c : d,
          0.074,
        )
        orb(a * 0.83, 0.35, 0.092, 0.097, i === 1 ? c : d)
        spot(a, -0.399, 0.047)
      })
      rect(0, -0.409, 0.163, 0.044, d)
    } else if (k === 'laminin') {
      both((i) => {
        band(
          [
            [0, -0.079],
            [0.26 * i, -0.041],
            [0.346 * i, 0.033],
          ],
          c,
          0.046,
        )
        spot(0.326 * i, 0.023, 0.072)
      })
      band(
        [
          [0, 0.185],
          [0, -0.082],
          [0.012, -0.4],
          [0.093, -0.655],
        ],
        c,
        0.073,
      )
      spot(0, 0.179, 0.069)
      spot(0.071, -0.603, 0.079)
      spot(0.153, -0.66, 0.067)
    } else if (k === 'proteoglycan') {
      for (let j = 0; j < 6; j++) {
        const y = -0.176 - j * 0.113
        both((i) => {
          const x = (j % 2 ? 0.291 : 0.226) * i
          stroke(
            [
              [0, y],
              [0.087 * i, y - 0.014],
              [x, y - 0.077],
            ],
            c,
            0.036,
          )
          spot(x, y - 0.077, 0.032)
        })
      }
      band(
        [
          [0, 0],
          [0, -0.38],
          [0.01, -0.845],
        ],
        c,
        0.05,
      )
      spot(0, -0.038, 0.052)
    } else if (k === 'bandedFiber') {
      rect(0, 0, 0.562, 0.123, c)
      for (const x of [-0.351, 0, 0.351]) {
        rect(x - 0.048, 0, 0.054, 0.116, d, e, 0)
        rect(x + 0.053, 0, 0.018, 0.116, e, e, 0)
        rect(x + 0.115, 0, 0.016, 0.116, d, e, 0)
      }
    } else if (k === 'tie') {
      both((i) => {
        band(
          [
            [-0.193 * i, -0.318],
            [-0.108 * i, -0.21],
            [0.086 * i, 0.165],
            [0.188 * i, 0.303],
          ],
          c,
          0.047,
        )
        spot(0.138 * i, 0.228, 0.046)
        spot(-0.139 * i, -0.223, 0.046)
      })
    } else if (k === 'osteocyte') {
      for (let i = 0; i < 9; i++) {
        const phi = (i * Math.PI * 2) / 9
        const tip = (a, r) => [Math.cos(a) * r, Math.sin(a) * r * 0.9]
        const mid = tip(phi - 0.066, 0.326)
        band([[0, 0], tip(phi + 0.082, 0.185), mid, tip(phi, 0.565)], c, 0.019)
        stroke([mid, tip(phi - 0.22, 0.469), tip(phi - 0.186, 0.568)], e, 0.015)
      }
      organic([
        [-0.275, -0.047],
        [-0.159, -0.136],
        [0.172, -0.116],
        [0.286, 0.021],
        [0.163, 0.124],
        [-0.138, 0.137],
      ])
      orb(0, 0, 0.121, 0.078, d)
    } else if (k === 'columnStack') {
      organic([
        [-0.23, -0.522],
        [-0.12, -0.618],
        [0.15, -0.596],
        [0.23, -0.402],
        [0.223, 0.438],
        [0.129, 0.624],
        [-0.165, 0.59],
        [-0.226, 0.413],
      ])
      for (const j of [-1, 0, 1]) {
        orb(0, 0.352 * j, 0.181, 0.137, c)
        orb(0.031 * j, 0.352 * j, 0.077, 0.055, d)
      }
    } else if (k === 'adipocyte') {
      organic([
        [-0.452, -0.113],
        [-0.266, -0.386],
        [0.064, -0.467],
        [0.368, -0.292],
        [0.463, -0.032],
        [0.354, 0.319],
        [0.024, 0.461],
        [-0.281, 0.357],
        [-0.457, 0.113],
      ])
      orb(0.013, 0.031, 0.378, 0.359, '#FFF5D4', e, w * 0.62)
      orb(-0.057, -0.392, 0.119, 0.052, d)
      stroke(
        [
          [-0.253, -0.048],
          [-0.178, -0.148],
          [-0.092, -0.198],
        ],
        '#FFFFFF',
        0.052,
      )
    }
  }
  const keywords = {
    dendrite: 'dendritic neuron neural synapse',
    spineHeads: 'dendrite dendritic neuron neural synapse',
    thinSpines: 'dendrite dendritic neuron neural synapse',
    stubbySpines: 'dendrite dendritic neuron neural synapse',
    synapticContacts: 'synapse vesicles terminal dendrite neuronal',
    boutons: 'synapse vesicles nerve terminals',
    lamellae: 'axon myelinated nerve nodes',
    desmosomes: 'adhesion plaque intermediate filament',
    gapChannels: 'connexin junction',
    matrixAdhesion: 'integrin focal adhesion extracellular matrix ecm',
    basalLamina: 'basement membrane ecm',
    proteoglycans: 'cartilage ecm',
    bandedCollagen: 'fiber extracellular matrix ecm',
    linkedFibers: 'matrix network collagen ecm',
    lamininNet: 'basement membrane ecm',
    adipose: 'fat adipocytes tissue',
    cartilage: 'chondrocytes lacuna',
    boneCells: 'bone canaliculi osteocytes',
  }
  return { names, register, motif, keywords }
})()
