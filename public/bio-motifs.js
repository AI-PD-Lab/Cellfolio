// Original vector primitives for Illustration Studio. Every visible path has
// a stable semantic name and belongs to an independently adjustable group.
const BioMotifs = (() => {
  const tau = 2 * Math.PI
  const rad = (x) => (x * Math.PI) / 180
  const { sin, cos, abs, sqrt } = Math
  const seq = (n, fn) => Array.from({ length: n }, (_, i) => fn(i))
  const loop = (n, fn) => seq(n, (i) => fn((i * tau) / n, i))
  const at = (x, y, n, r) => loop(n, (t) => [x + sin(t) * r, y - cos(t) * r])
  const star = (x, y, n, r, q) =>
    loop(n * 2, (t, i) => [x + sin(t) * (i % 2 ? r : q), y - cos(t) * (i % 2 ? r : q)])
  function speck(d, i, x, y, r, tone) {
    d.oval('Particle', x, y, r, r * 0.94, tone, i % 4 === 0 ? 'edge' : null, 0.56)
    if (d.shaded && r >= 4)
      d.oval('Particle highlight', x - r * 0.28, y - r * 0.29, r * 0.34, r * 0.23, 'light', null)
  }
  function highlight(d, x, y, rx, ry, c = 'light') {
    d.curve(
      'Highlight',
      seq(7, (i) => {
        const t = 3.56 + i * 0.128
        return [x + rx * cos(t), y + ry * sin(t)]
      }),
      c,
      1.35,
    )
  }
  function projection(d, type, h, i) {
    const { part, oval, line, box, poly } = d
    const c = i % 4 === 0 ? 'accent' : 'feature'
    if (type === 'ruffle') {
      part(
        'Protrusion',
        [
          'M',
          [-h * 0.36, 2],
          'Q',
          [-h * 0.48, -h * 0.67],
          [1, -h],
          'Q',
          [h * 0.34, -h * 0.91],
          [h * 0.39, 2],
          'Z',
        ],
        c,
        'edge',
        0.8,
      )
    } else if (type === 'cone')
      poly(
        'Wedge',
        [
          [-h * 0.21, 3],
          [0, -h],
          [h * 0.21, 3],
        ],
        c,
        'edge',
        0.8,
      )
    else if (type === 'bead') oval('Surface bead', 0, -2, h * 0.23, h * 0.23, c, 'edge', 0.7)
    else {
      line(
        'Stalk',
        [
          [0, 3],
          [0, -h * 0.8],
        ],
        'edge',
        type === 'fringe' ? 0.86 : 1.55,
      )
      if (type === 'fringe') return
      if (type === 'knob') {
        line(
          'Inner stalk',
          [
            [0, 3],
            [0, -h * 0.8],
          ],
          c,
          0.73,
        )
        box('Tip', -h * 0.26, -h, h * 0.52, h * 0.34, h * 0.14, c, 'edge', 0.8)
      } else if (type === 'dot') oval('Head', 0, -h * 0.79, h * 0.2, h * 0.2, c, 'edge', 0.8)
      else if (type === 'fork') {
        line(
          'Fork',
          [
            [-h * 0.31, -h],
            [0, -h * 0.64],
            [h * 0.31, -h],
          ],
          'edge',
          1.72,
        )
        line(
          'Fork color',
          [
            [-h * 0.31, -h],
            [0, -h * 0.64],
            [h * 0.31, -h],
          ],
          c,
          0.8,
        )
      } else if (type === 'cap')
        part(
          'Cup',
          [
            'M',
            [-h * 0.31, -h],
            'Q',
            [0, -h * 0.58],
            [h * 0.31, -h],
            'L',
            [h * 0.31, -h * 0.71],
            'Q',
            [0, -h * 0.35],
            [-h * 0.31, -h * 0.71],
            'Z',
          ],
          c,
          'edge',
          0.68,
        )
      else {
        line(
          'Crossbar',
          [
            [-h * 0.29, -h * 0.8],
            [h * 0.29, -h * 0.8],
          ],
          'edge',
          1.52,
        )
        for (let s of [-1, 1])
          oval('Binding tip', s * h * 0.24, -h * 0.85, h * 0.12, h * 0.2, c, 'edge', 0.63)
      }
    }
  }
  function mito(d, x, y, w, h, ang) {
    d.local(x, y, ang, () => {
      d.oval('Organelle', 0, 0, w, h, 'accent', 'edge', 0.63)
      d.curve(
        'Inner folds',
        seq(11, (i) => [((i - 5) * w) / 6, h * sin(i * 1.8) * 0.55]),
        'edge',
        0.5,
      )
    })
  }
  function cell(d) {
    const { v, area, local, oval, part, curve, poly, smooth, box, transform, random, handle } = d
    const a = (92 * v.aspect) / 100,
      b = 92
    const outline = (t, scale = 1) => {
      let x = cos(t),
        y = sin(t),
        r = 1
      const l = v.lobes,
        u = v.depth / 100
      switch (v.shape) {
        case 'oval':
          y *= 0.81
          break
        case 'ripple':
          r -= u * (0.5 + 0.5 * cos(l * t + 0.37))
          break
        case 'fragment':
          r -= u * (0.27 * cos(3 * t) + sin(5 * t) * 0.46 + cos(8 * t) * 0.25)
          break
        case 'star':
          r -= u * (1 - Math.pow((1 + cos(l * t + 0.19)) / 2, 4)) * 1.36
          break
        case 'amoeba':
          r -= u * (sin(3 * t) * 0.45 + cos(5 * t) * 0.34 + sin(l * t) * 0.31 + sin(2 * t + 0.45) * 0.52)
          break
        case 'spindle':
          y *= 0.75 * Math.pow(Math.max(0, 1 - x * x), 0.64)
          y += u * sin(x * 3) * 0.51
          break
        case 'tile':
          r = cos(Math.PI / l) / cos(((t + tau * 2 + Math.PI / l) % (tau / l)) - Math.PI / l)
          break
        case 'block':
          x = Math.sign(x) * Math.pow(abs(x), 0.31)
          y = Math.sign(y) * Math.pow(abs(y), 0.31)
          x *= 1 + u * y * 0.45
          break
        case 'bud':
          r = (1 - u * (1 - cos(t * 2)) * 0.75) * (1 - u * 0.8 * x)
          break
      }
      return [a * scale * x * r, b * scale * y * r]
    }
    const contour = (s) =>
      loop(v.shape === 'tile' ? v.lobes : Math.max(52, v.lobes * 6), (t) => outline(t, s))
    if (v.sites !== 'none')
      area('markers', 'Surface markers', 0, 0, () => {
        const fringe = v.sites === 'fringe'
        for (let j = 0; j < v.count; j++) {
          const t = (tau * j) / v.count - 0.5 * Math.PI
          const [x, y] = fringe
            ? [(j / Math.max(1, v.count - 1) - 0.5) * a * 1.86, -b + 5]
            : outline(t, 0.99)
          local(x, y, fringe ? 0 : (t * 180) / Math.PI + 90, () => projection(d, v.sites, v.reach, j))
        }
      })
    area('body', 'Cell envelope', 0, 0, () => {
      const rim = v.shell !== 'simple'
      smooth(
        'Cell outline',
        contour(1),
        rim ? (v.shell === 'wall' ? 'feature' : 'body:-20') : 'body',
        'edge',
        1.18,
      )
      if (rim)
        smooth(
          'Inner membrane',
          contour(v.shell === 'double' ? 0.935 : v.shell === 'wall' ? 0.84 : 0.88),
          'body',
          'edge',
          0.72,
        )
      if (d.shaded) {
        const arc = seq(19, (i) => outline(0.04 + i * 0.154, rim ? 0.82 : 0.97))
        smooth(
          'Lower shading',
          [...arc, ...seq(19, (i) => outline(2.82 - i * 0.154, 0.75))],
          'body:-14',
          null,
        )
        curve(
          'Membrane reflection',
          seq(13, (i) => outline(3.54 + i * 0.09, rim ? 0.78 : 0.89)),
          'light',
          1.7,
        )
      }
      if (v.shape === 'disc') {
        oval('Central hollow', 0, 1, a * 0.59, b * 0.53, 'body:-24', null)
        oval('Central pallor', 0, 5, a * 0.52, b * 0.46, 'body:45', null)
        curve(
          'Rim',
          [
            [-0.5 * a, 1],
            [-0.37 * a, -0.27 * b],
            [0, -0.39 * b],
            [0.37 * a, -0.27 * b],
            [0.5 * a, 1],
          ],
          'feature',
          1.15,
        )
      }
      if (v.shape === 'bud') {
        oval('Daughter cell', a * 0.8, -b * 0.02, a * 0.32, b * 0.48, 'body', 'edge', 1)
        oval('Daughter nucleus', a * 0.86, b * 0.05, a * 0.145, b * 0.23, 'core', 'edge', 0.76)
      }
    })
    handle('width', 'Cell width', a, 0, { x: ['aspect', 0.92] })
    const cx = v.x * 0.01 * a,
      cy = v.y * 0.01 * b
    const size = v.size * 0.92,
      rx = size * Math.min(1, v.aspect / 83),
      ry = size * (v.nucleus === 'oval' ? 0.69 : 1)
    if (v.detail !== 'plain')
      area('interior', 'Organelles', 0, 0, () => {
        if (v.detail === 'fat') {
          oval('Central vacuole', -a * 0.06, b * 0.08, a * 0.78, b * 0.76, 'light', 'feature', 1)
          if (d.shaded) highlight(d, -a * 0.06, b * 0.08, a * 0.66, b * 0.68, 'body')
        } else if (v.detail === 'droplets') {
          for (const [x, y, z] of [
            [-0.35, -0.18, 0.32],
            [0.36, 0.18, 0.26],
            [0.14, -0.42, 0.19],
            [-0.34, 0.4, 0.14],
            [0.24, 0.57, 0.11],
          ]) {
            oval('Droplet', a * x, b * y, a * z, b * z, 'light', 'feature', 0.8)
          }
        } else if (v.detail === 'leaf') {
          for (let i = 0; i < 10; i++) {
            const t = (tau * i) / 10
            local(a * 0.67 * cos(t), b * 0.68 * sin(t), (t * 180) / Math.PI + 90, () => {
              oval('Plastid', 0, 0, 12, 6, 'feature', 'edge', 0.58)
              for (let j = -1; j < 2; j++) box('Lamella', j * 5 - 1.6, -2.8, 3.2, 5.6, 1.1, 'edge', null)
            })
          }
          oval('Vacuole', -a * 0.11, 0, a * 0.48, b * 0.49, 'light', 'feature', 0.58)
        } else {
          const coils = v.detail === 'reticulum' ? 6 : 4
          for (let i = 0; i < coils; i++) {
            const r = 0.48 + i * 0.063
            curve(
              'Membrane fold',
              seq(12, (j) => {
                const t = 0.87 + j * 0.133
                return [a * cos(t) * r, b * sin(t) * r + 2 * cos(j * 2.7)]
              }),
              'feature:-16',
              1.6,
            )
          }
          for (const [x, y, t] of [
            [-0.51, -0.29, 38],
            [0.53, 0.28, -58],
            [0.28, -0.48, 24],
          ]) {
            mito(d, x * a, y * b, 14, 6.65, t)
          }
          if (v.detail !== 'simple') {
            for (let i = 0; i < 5; i++) {
              const r = 0.51 + 0.055 * i
              curve(
                'Endoplasmic membrane',
                seq(16, (j) => {
                  const t = 4.03 + j * 0.063
                  return [a * cos(t) * r, b * sin(t) * r + 2 * sin(j * 1.7 + i)]
                }),
                'core:5',
                0.89,
              )
            }
            for (let i = 0; i < 7; i++)
              speck(
                d,
                i,
                a * (-0.6 + random() * 0.23),
                b * (0.1 + random() * 0.26),
                1.9 + random() * 3,
                'feature',
              )
          }
        }
      })
    if (v.granules)
      area('granules', 'Cytoplasmic granules', 0, 0, () => {
        const dots = []
        for (let i = 0; i < v.granules; i++) {
          let q
          for (let j = 0; j < 20; j++) {
            const t = random() * tau,
              r = sqrt(random()) * 0.78
            const [x, y] = outline(t, r),
              size = v.diameter * (0.48 + random() * 0.6)
            q = [x, y, size]
            const block =
              v.nucleus !== 'none' && ((x - cx) / (rx + size)) ** 2 + ((y - cy) / (ry + size)) ** 2 < 1
            if (!block && dots.every(([u, z, a]) => Math.hypot(u - x, z - y) > a + size + 2)) break
          }
          dots.push(q)
          speck(d, i, ...q, i % 3 === 0 ? 'accent' : i % 3 === 1 ? 'feature' : 'feature:22')
        }
      })
    if (v.nucleus !== 'none') {
      area('nucleus', 'Nucleus', cx, cy, () =>
        local(cx, cy, v.angle, () => {
          const draw = (name, cx, cy, w, h) => {
            oval(name, cx, cy, w, h, 'core', 'edge', 1.03)
            if (d.shaded) highlight(d, cx, cy, 0.84 * w, 0.84 * h, 'core:42')
          }
          if (v.nucleus === 'pair' || v.nucleus === 'lobed') {
            const n = v.nucleus === 'pair' ? 2 : 3
            const centers =
              n === 2
                ? [
                    [-0.63, 0],
                    [0.63, 0],
                  ]
                : [
                    [-0.67, 0.2],
                    [0, -0.48],
                    [0.67, 0.25],
                  ]
            curve(
              'Nuclear bridge',
              centers.map(([x, y]) => [x * rx, y * ry]),
              'edge',
              5.1,
            )
            curve(
              'Bridge fill',
              centers.map(([x, y]) => [x * rx, y * ry]),
              'core',
              3.4,
            )
            for (const [x, y] of centers) draw('Lobe', x * rx, y * ry, rx * 0.47, ry * 0.68)
          } else if (['kidney', 'horseshoe'].includes(v.nucleus)) {
            const deep = v.nucleus === 'horseshoe'
            const path = [
              [-1, 0.32],
              [-0.97, -0.4],
              [-0.63, -0.88],
              [-0.04, -1],
              [0.6, -0.87],
              [0.99, -0.35],
              [1, 0.34],
              [0.71, 0.76],
              [0.41, 0.7],
              [0.37, deep ? 0 : 0.37],
              [0.24, deep ? -0.26 : 0.18],
              [0, deep ? -0.34 : 0.1],
              [-0.26, deep ? -0.24 : 0.15],
              [-0.4, deep ? 0.04 : 0.36],
              [-0.5, 0.72],
              [-0.8, 0.72],
            ]
            smooth(
              'Curved nucleus',
              path.map(([x, y]) => [x * rx, y * ry]),
              'core',
              'edge',
              1.11,
            )
            if (d.shaded) highlight(d, 0, 0, 0.81 * rx, 0.84 * ry, 'core:46')
          } else if (v.nucleus === 'multiple') {
            for (const [x, y, s] of [
              [-0.65, 0.04, 0.45],
              [0.46, -0.48, 0.5],
              [0.47, 0.62, 0.34],
            ])
              draw('Nucleus', x * rx, y * ry, rx * s, ry * s)
          } else draw('Nuclear envelope', 0, 0, rx, ry)
          const shape = v.nucleus,
            off = ['kidney', 'horseshoe'].includes(shape)
              ? [0, -0.56]
              : ['lobed', 'pair', 'multiple'].includes(shape)
                ? [-0.62, 0.12]
                : [0, 0]
          for (let i = 0; i < v.foci; i++) {
            const t = tau * random(),
              r = 0.68 * sqrt(random()) * (off[0] || off[1] ? 0.35 : 1)
            oval(
              'Chromatin',
              (off[0] + r * cos(t)) * rx,
              (off[1] + r * sin(t)) * ry,
              1.4 + random() * 1.75,
              1.1 + random() * 1.65,
              'core:-35',
              null,
            )
          }
          for (let i = 0; i < v.nucleoli; i++) {
            const t = (tau * i) / v.nucleoli + 0.7,
              r = v.nucleoli === 1 ? 0.18 : 0.44
            oval(
              'Nucleolus',
              (off[0] + r * cos(t)) * rx,
              (off[1] + r * sin(t)) * ry,
              rx * 0.19,
              ry * 0.19,
              'core:-45',
              d.simple ? 'edge' : null,
              0.84,
            )
          }
        }),
      )
      handle('center', 'Nucleus position', cx, cy, { x: ['x', a * 0.01], y: ['y', 0.92] })
      handle('size', 'Nucleus size', cx + rx, cy, { x: ['size', 0.92 * Math.min(1, v.aspect / 83)] })
    }
  }

  function antibody(d) {
    const { v, area, local, oval, part, curve, poly, line, box, transform, handle } = d
    const hinge = -1
    const weight = v.width * 0.01
    const radius = 7.6 * weight
    function domain(label, x, y, w, h, tone) {
      if (v.caps === 'facet') {
        const s = Math.min(w * 0.68, h * 0.25)
        poly(
          label,
          [
            [x - w, y + s],
            [x - s, y],
            [x + s, y],
            [x + w, y + s],
            [x + w, y + h - s],
            [x + s, y + h],
            [x - s, y + h],
            [x - w, y + h - s],
          ],
          tone,
          'edge',
          0.84,
        )
      } else if (v.caps === 'round') {
        part(
          label,
          [
            'M',
            [x, y],
            'C',
            [x + w * 0.85, y],
            [x + w, y + h * 0.17],
            [x + w, y + h * 0.43],
            [x + w * 0.95, y + h * 0.83],
            [x + w * 0.77, y + h],
            [x, y + h],
            [x - w * 0.88, y + h],
            [x - w, y + h * 0.78],
            [x - w, y + h * 0.6],
            [x - w, y + h * 0.35],
            [x - w * 0.74, y],
            [x, y],
            'Z',
          ],
          tone,
          'edge',
          0.94,
        )
      } else box(label, x - w, y, w * 2, h, v.caps === 'rod' ? 2 : w, tone, 'edge', 0.89)
      if (d.shaded) {
        line(
          'Domain highlight',
          [
            [x - w * 0.55, y + h * 0.26],
            [x - w * 0.55, y + h * 0.62],
          ],
          tone + ':56',
          0.84,
        )
      }
    }
    const link = (x, y, u, z, stroke = 'edge', width = 1.5) =>
      line(
        'Link',
        [
          [x, y],
          [u, z],
        ],
        stroke,
        width,
      )
    function tip(x, y, w, tone) {
      if (v.tip === 'dot') oval('Tip marker', x, y - 2, w * 0.51, w * 0.51, 'accent', 'edge', 0.77)
      if (v.tip === 'bar') box('Tip cap', x - w, y - 1.6, w * 2, 4.7, 2.1, 'accent', 'edge', 0.65)
      if (v.tip === 'loop')
        curve(
          'Tip loop',
          [
            [x - w * 0.68, y + 3],
            [x - w * 0.62, y - w * 0.61],
            [x, y - w * 0.95],
            [x + w * 0.62, y - w * 0.61],
            [x + w * 0.68, y + 3],
          ],
          tone,
          1.3,
        )
      if (v.tip === 'notch')
        curve(
          'Tip groove',
          [
            [x - w * 0.53, y + 3],
            [x, y + w * 0.79],
            [x + w * 0.53, y + 3],
          ],
          'edge',
          0.9,
        )
    }
    function color(side, isOuter, top) {
      switch (v.divide) {
        case 'uniform':
          return 'body'
        case 'side':
          return side === -1 ? (top ? 'feature' : 'body') : top ? 'accent' : 'core'
        case 'chains':
          return isOuter ? 'feature' : 'core'
        case 'bands':
          return top ? 'core' : 'body'
        default:
          return top ? (isOuter ? 'accent' : 'feature') : isOuter ? 'light' : 'body'
      }
    }
    function arm(side, angle, l, solo = false) {
      const offset = solo ? 0 : side * (v.form === 'compact' ? 2 : 5.4)
      const w = radius * (v.form === 'compact' ? 1.19 : 1)
      const twin = v.light && v.form !== 'compact' && v.form !== 'single'
      const x0 = solo && twin ? -side * (w + 1.6) : 0,
        x1 = x0 + side * (2 * w + 3.2)
      local(offset, hinge, side * angle, () => {
        const h = (l - 16) * 0.5
        if (!solo) {
          line(
            'Arm link',
            [
              [0, 2],
              [x0, -l * 0.66],
            ],
            'edge',
            1.72,
          )
          if (twin && v.cross) link(x0, -l * 0.35, x1, -l * 0.35, 'edge', 1.12)
        }
        if (v.form === 'single') {
          domain('Single domain', x0, -l, w * 1.25, l - 7, color(side, false, true))
          tip(x0, -l, w, 'feature')
          return
        }
        for (const outer of twin ? [false, true] : [false]) {
          const x = outer ? x1 : x0
          if (v.caps === 'bridge' || v.form === 'compact') {
            const end = outer ? -11 : solo ? -6 : -5
            domain(outer ? 'Short chain' : 'Arm', x, -l, w, l + end, color(side, outer, false))
            if (v.divide !== 'uniform')
              box(
                'Arm tip',
                x - w,
                -l,
                w * 2,
                (l + end) * 0.33,
                w * 0.82,
                color(side, outer, true),
                'edge',
                0.8,
              )
          } else {
            link(x, -l * 0.79, x, -l * 0.36, 'edge', 1.34)
            domain(
              outer ? 'Outer lower domain' : 'Inner lower domain',
              x,
              -h - 12,
              w,
              h,
              color(side, outer, false),
            )
            domain(
              outer ? 'Outer upper domain' : 'Inner upper domain',
              x,
              -l,
              w,
              h,
              color(side, outer, true),
            )
          }
          tip(x, -l, w, color(side, outer, true))
        }
      })
    }
    function branch(side, x, y) {
      const a = x + side * 7,
        b = x + side * 14,
        c = x + side * 20
      line(
        'Branch',
        [
          [x, y],
          [a, y],
          [b, y - 4],
          [c, y - 4],
        ],
        'edge',
        0.92,
      )
      link(a, y, b, y + 6, 'edge', 0.84)
      for (const [u, z] of [
        [a, y],
        [b, y - 4],
        [b, y + 6],
        [c, y - 4],
      ])
        oval('Sugar', u, z, 2.5, 2.5, 'accent', 'edge', 0.52)
    }
    const tail = v.stem * 0.86
    function stem() {
      local(0, hinge, v.lean, () => {
        const x = radius + 1.95
        if (v.form === 'compact') {
          domain('Stem', 0, 3, radius * 1.34, tail - 3, 'body')
          return
        }
        for (let side of [-1, 1]) {
          const u = side * x
          curve(
            'Hinge',
            [
              [side * 5, 0],
              [side * 6, 10],
              [u, 16],
              [u, tail * 0.72],
            ],
            'edge',
            1.53,
          )
          const c = side === 1 && v.divide === 'side' ? 'core' : v.divide === 'chains' ? 'core' : 'body'
          if (v.caps === 'bridge') domain('Stem strand', u, 15, radius, tail - 15, c)
          else {
            domain('Upper stem domain', u, 15, radius, (tail - 19) / 2, c)
            domain(
              'Lower stem domain',
              u,
              (tail + 19) / 2,
              radius,
              (tail - 19) / 2,
              v.divide === 'bands' ? 'core' : c,
            )
          }
          if (v.sugars) branch(side, side * (2 * radius + 1.6), 9 + tail * 0.34)
        }
        if (v.cross) {
          for (const z of [6, 11]) link(-6, z, 6, z, 'edge', 1.02)
        }
        if (v.mount) {
          link(-6, tail, -6, tail + 13, 'edge', 1.5)
          link(6, tail, 6, tail + 13, 'edge', 1.5)
          box('Anchor', -18, tail + 8, 36, 9, 3.8, 'feature', 'edge', 0.9)
        }
      })
    }
    function tag(x, y, kind) {
      local(x, y, 0, () => {
        curve(
          'Tag link',
          [
            [0, 0],
            [8, -6],
            [13, -3],
            [17, -7],
          ],
          'edge',
          0.93,
        )
        if (kind === 'star') poly('Star tag', star(23, -12, 6, 6.6, 13), 'accent', 'edge', 0.8)
        else if (kind === 'flag')
          poly(
            'Flag tag',
            [
              [17, -7],
              [17, -25],
              [35, -20],
              [17, -16],
            ],
            'accent',
            'edge',
            0.72,
          )
        else {
          oval('Tag', 22, -12, 9.1, 9.1, 'accent', 'edge', 0.91)
          if (kind === 'ring') oval('Center', 22, -12, 4, 4, 'light', 'edge', 0.77)
        }
      })
    }
    const len = v.length * 0.92,
      span = v.span * 0.92
    const tagArm = (side, angle, l) => {
      local(side * 5.4, hinge, side * angle, () =>
        transform(0, -l * 0.45, 0, side, 1, () => tag(radius, -1, v.tag)),
      )
    }
    if (v.form === 'cluster' || v.form === 'twin') {
      const n = v.form === 'twin' ? 2 : v.copies
      const ring = v.form === 'twin' ? tail + 7 : tail + Math.max(28, n * 7)
      area('join', 'Central links', 0, 0, () => {
        if (v.form === 'twin')
          line(
            'Joining chain',
            [
              [-7, -18],
              [-7, 18],
              [7, 18],
              [7, -18],
            ],
            'edge',
            2.2,
          )
        else poly('Joining ring', at(0, 0, n, ring - tail + 19), 'none', 'edge', 2.7)
        oval('Connector', 0, 0, 11, 8, 'accent', 'edge', 1.42)
      })
      for (let j = 0; j < n; j++) {
        const angle = (j * 360) / n
        local(0, 0, angle, () =>
          local(0, -ring, 0, () => {
            area('unit' + (j + 1), 'Unit ' + (j + 1), 0, hinge, () => {
              stem()
              arm(-1, v.left * 0.72, len * 0.95)
              arm(1, v.right * 0.72, span * 0.95)
              if (v.tag !== 'none') tagArm(1, v.right * 0.72, span * 0.95)
            })
          }),
        )
      }
      return
    }
    if (['strand', 'tandem'].includes(v.form)) {
      const n = v.form === 'strand' ? 2 : 4
      const sep = 28 * weight
      area('linker', 'Curved links', 0, 0, () => {
        for (let i = 1; i < n; i++) {
          const u = sep * (i - (n + 1) / 2),
            s = i % 2 ? 1 : -1
          curve(
            'Flexible link',
            [
              [u, s * 15],
              [u, s * 28],
              [u + sep * 0.49, s * 35],
              [u + sep, s * 28],
              [u + sep, s * 15],
            ],
            'edge',
            1.38,
          )
        }
      })
      for (let i = 0; i < n; i++) {
        const x = sep * (i - (n - 1) / 2)
        area('domain' + (i + 1), 'Domain ' + (i + 1), x, 0, () => {
          domain('Domain', x, -22, 10 * weight, 44, color(i < n / 2 ? -1 : 1, i % 2, i % 2))
          tip(x, -22, 10 * weight, 'feature')
        })
      }
      if (v.tag !== 'none')
        area('tag', 'Tag', (sep * (n - 1)) / 2, 0, () => tag((sep * (n - 1)) / 2 + 10 * weight, 0, v.tag))
      return
    }
    const solo = ['arm', 'single'].includes(v.form)
    if (['whole', 'foot', 'compact'].includes(v.form)) {
      area('stem', 'Stem', 0, hinge, stem)
      if (v.tag !== 'none' && v.form === 'foot')
        area('tag', 'Tag', 12, tail * 0.62, () => tag(12, tail * 0.62, v.tag))
      handle(
        'stem',
        'Stem length and rotation',
        -sin(rad(v.lean)) * tail,
        hinge + cos(rad(v.lean)) * tail,
        { angle: 'lean', initial: 180, length: 'stem', anchor: [0, hinge] },
      )
    } else if (v.form === 'pair')
      area('hinge', 'Central link', 0, 0, () => {
        link(-6, 0, 6, 0)
        link(-6, 5, 6, 5)
      })
    if (v.form !== 'foot') {
      for (const side of solo ? [1] : [-1, 1]) {
        const angle = solo ? 0 : side < 0 ? v.left : v.right
        const l = side < 0 ? len : span
        const key = side < 0 ? 'left' : 'right',
          name = solo ? 'Arm' : side < 0 ? 'Left arm' : 'Right arm'
        const x = solo ? 0 : side * 5.4
        area(key, name, x, hinge, () => arm(side, angle, l, solo))
        if (v.tag !== 'none' && (side === 1 || v.tag === 'pair'))
          area('tag' + key, name + ' tag', x, hinge, () => tagArm(side, angle, l))
        if (!solo)
          handle(
            key,
            name + ' angle and length',
            x + side * sin(rad(angle)) * l,
            hinge - cos(rad(angle)) * l,
            { angle: key, sign: side, length: side < 0 ? 'length' : 'span', anchor: [x, hinge] },
          )
      }
    }
  }

  function particle(d) {
    const { v, area, local, oval, curve, poly, smooth, line, handle, random } = d
    const rx = v.aspect * 0.87,
      ry = 87
    const size = v.size / 100
    const position = (t, scale = 1) => {
      let x = cos(t),
        y = sin(t),
        r = 1
      if (v.body === 'drop') {
        x *= 0.99 + 0.48 * y - 0.41 * y * y
        y *= 1.18
      }
      if (v.body === 'ripple') r = 1 + 0.042 * cos(t * v.sides) + 0.023 * sin(3 * t)
      return [rx * x * r * scale, ry * y * r * scale]
    }
    const edge = (name, s, fill, c = 'edge', weight = 1) => {
      if (v.body === 'hexagon' || v.body === 'faceted')
        poly(
          name,
          loop(v.body === 'hexagon' ? 6 : v.sides, (t) => position(t, s)),
          fill,
          c,
          weight,
        )
      else if (v.body === 'round') oval(name, 0, 0, s * rx, s * ry, fill, c, weight)
      else
        smooth(
          name,
          loop(110, (t) => position(t, s)),
          fill,
          c,
          weight,
        )
    }
    if (v.spikes !== 'none' && v.count)
      area('markers', 'Surface projections', 0, 0, () => {
        for (let i = 0; i < v.count; i++) {
          const angle = (i * 360) / v.count + v.angle - 90
          const sides = v.body === 'hexagon' ? 6 : v.body === 'faceted' ? v.sides : 0
          const inset = sides
            ? cos(Math.PI / sides) / cos(((rad(angle) + 4 * tau) % (tau / sides)) - Math.PI / sides)
            : 1
          const [x, y] = position(rad(angle), inset * 0.987)
          local(x, y, angle + 90, () => projection(d, v.spikes, v.reach, i))
        }
      })
    const inner = 1 - v.width / 94
    area('envelope', 'Envelope', 0, 0, () => {
      const wall = !['simple', 'none'].includes(v.shell)
      edge('Outer surface', 1, wall ? 'feature' : 'body', v.shell === 'none' ? null : 'edge', 1.18)
      if (wall) edge('Lumen', inner, 'body', 'edge', 0.8)
      if (d.shaded) {
        edge('Light plane', wall ? inner * 0.97 : 0.97, 'body:12', null)
        const n = 19
        smooth(
          'Shade',
          [
            ...seq(n, (i) => position(0.12 + i * 0.146, 0.981 * (wall ? inner : 1))),
            ...seq(n - 2, (i) =>
              position(
                0.12 + (n - 2 - i) * 0.146,
                (0.96 - 0.23 * sin(((i + 1) * Math.PI) / (n - 1))) * (wall ? inner : 1),
              ),
            ),
          ],
          'body:-14',
          null,
        )
        curve(
          'Highlight',
          seq(11, (i) => position(3.47 + i * 0.071, 0.87 * (wall ? inner : 1))),
          'light',
          1.45,
        )
      }
    })
    if (v.shell === 'lipids' || v.shell === 'loops')
      area('beads', v.shell === 'lipids' ? 'Envelope details' : 'Outer loops', 0, 0, () => {
        const n = Math.round(58 * (v.aspect / 110) ** 0.4)
        for (let j = 0; j < n; j++) {
          const t = (tau * j) / n
          const a = position(t, 0.99),
            b = position(t, inner)
          if (v.shell === 'lipids') {
            line('Tail', [a, b], 'edge', 0.64)
            oval('Head', ...a, 3.7, 3.7, 'feature:34', 'edge', 0.62)
            oval('Inner head', ...b, 2.65, 2.65, 'feature:23', 'edge', 0.4)
          } else {
            curve(
              'Loop',
              [
                a,
                position(t + 1 / n, 1.08 + random() * 0.04),
                position(t + 3 / n, 1.1),
                position(t + 5 / n, 1.07),
                position(t + 6 / n, 1),
              ],
              'core',
              0.83,
            )
          }
        }
      })
    if (v.core !== 'none')
      area('core', 'Core', 0, 0, () => {
        if (v.core === 'circle' || v.core === 'inner' || v.core === 'wide') {
          oval(
            'Core surface',
            0,
            0,
            rx * size,
            ry * size * (v.core === 'wide' ? 0.7 : 1),
            'core:52',
            'edge',
            1,
          )
          if (v.core === 'inner')
            oval('Inner core', 0, 0, rx * size * 0.77, ry * size * 0.77, 'light', 'edge', 0.82)
        } else {
          const pts = loop(v.core === 'poly' ? v.sides : 6, (t) => position(t, size))
          poly('Outer faces', pts, 'core:42', 'edge', 1.14)
          if (v.core === 'capsid') {
            const inner = loop(3, (t) => position(t, size * 0.72))
            for (let i = 0; i < 3; i++) {
              const j = i * 2
              poly(
                'Face',
                [inner[i], pts[j], pts[j + 1], inner[(i + 1) % 3]],
                i % 2 ? 'feature' : 'core:18',
                'edge',
                0.68,
              )
              poly('Facet', [inner[(i + 1) % 3], pts[j + 1], pts[(j + 2) % 6]], 'body', 'edge', 0.68)
            }
            poly('Center face', inner, 'light', 'edge', 0.93)
          }
        }
      })
    const scale = (v.core !== 'none' ? size : inner) * 0.76
    if (v.cargo !== 'none')
      area('cargo', 'Contents', 0, 0, () => {
        const w = rx * scale,
          h = ry * scale * (v.core === 'wide' ? 0.7 : 1)
        if (['rings', 'dots'].includes(v.cargo)) {
          const n = v.number
          for (let i = 0; i < n; i++) {
            const t = 2.39996 * i + random() * 0.3,
              r = Math.sqrt(i / n)
            const x = cos(t) * w * r,
              y = sin(t) * h * r,
              q = v.radius * (0.75 + random() * 0.34)
            if (v.cargo === 'rings') {
              oval('Vesicle', x, y, q, q, 'feature', 'edge', 0.7)
              oval('Vesicle core', x, y, q * 0.53, q * 0.53, 'light', null)
            } else speck(d, i, x, y, q, ['accent', 'core', 'feature'][i % 3])
          }
        } else if (v.cargo === 'thread' || v.cargo === 'beads') {
          const pts = seq(Math.max(8, v.number), (j) => {
            const t = (6 * Math.PI * j) / Math.max(8, v.number)
            return [w * (cos(t) * 0.67 + sin(t * 3) * 0.25), h * sin(t * 0.71) * 0.81]
          })
          curve('Curved strand', pts, 'core', 1.7)
          if (v.cargo === 'beads')
            for (let [x, y] of pts)
              oval('Bead', x, y, v.radius * 0.65, v.radius * 0.65, 'accent', 'edge', 0.68)
        } else if (v.cargo === 'strands') {
          for (let i = 0; i < Math.min(v.number, 12); i++) {
            const t = i * 2.39,
              r = Math.sqrt(i / Math.min(v.number, 12))
            local(w * cos(t) * r * 0.9, h * sin(t) * r * 0.95, random() * 135, () =>
              curve(
                'Short segment',
                [
                  [-11, 0],
                  [-5, 4],
                  [4, -3],
                  [11, 1],
                ],
                i % 3 === 0 ? 'accent' : 'core',
                1.4,
              ),
            )
          }
        } else if (v.cargo === 'coils') {
          curve(
            'Coil',
            seq(62, (j) => [w * cos(j * 0.63) * 0.74, h * (j / 34 - 0.92) + 0.14 * h * sin(j * 0.64)]),
            'core',
            1.55,
          )
        } else if (v.cargo === 'bands') {
          for (let i = 0; i < 5; i++) {
            const y = (i - 2) * h * 0.38
            const span = w * sqrt(1 - (y / h) ** 2)
            curve(
              'Band',
              [
                [-span, y],
                [0, y + 3],
                [span, y],
              ],
              i % 2 ? 'accent' : 'core',
              2.45,
            )
          }
        } else {
          const pts = at(0, 0, 6, Math.min(w, h) * 0.98)
          poly('Crystal', pts, 'core:33', 'edge', 0.94)
          for (let i = 0; i < 3; i++)
            poly(
              'Face',
              [[0, 0], pts[i * 2], pts[i * 2 + 1], pts[(i * 2 + 2) % 6]],
              ['feature', 'light', 'accent'][i],
              'edge',
              0.87,
            )
        }
      })
    handle('width', 'Particle width', rx, 0, { x: ['aspect', 0.87] })
    if (v.core !== 'none') handle('size', 'Core size', rx * size, 0, { x: ['size', rx / 100] })
    if (v.spikes !== 'none') handle('reach', 'Marker length', 0, -ry - v.reach, { y: ['reach', -1] })
  }
  function microbe(d) {
    const { v, area, transform, local, oval, part, curve, poly, line, smooth, handle, random } = d
    const a = v.aspect * 0.91,
      b = v.width * 0.56
    const bend = (x) =>
      v.form === 'bend' ? x * x * 54 - 23 : v.form === 'coil' ? sin(x * Math.PI * 1.65) * 36 : 0
    const shape = (t, scale = 1) => {
      let x = cos(t),
        y = sin(t)
      if (['rod', 'bend'].includes(v.form))
        ((x = Math.sign(x) * Math.pow(abs(x), 0.72)), (y = Math.sign(y) * Math.pow(abs(y), 0.61)))
      if (v.form === 'spindle') y *= 1 - abs(x) * 0.68
      if (v.form === 'coil') y *= 0.48
      return [
        (v.form === 'sphere' ? b * 1.36 : a) * x * scale,
        (v.form === 'sphere' ? b * 1.36 : b) * y * scale + bend(x * scale),
      ]
    }
    const cells = v.form === 'pair' ? 2 : v.form === 'chain' ? 5 : 1
    const position = (t, s) => {
      if (cells === 1) return shape(t, s)
      const x = cos(t),
        y = sin(t)
      return [a * x * s, b * 0.68 * y * s + bend(x)]
    }
    if (v.tails)
      area('tails', 'Long fibers', 0, 0, () => {
        const n = v.tails
        for (let i = 0; i < n; i++) {
          const step = n === 1 ? 0 : i / (n - 1) - 0.5
          const t =
            v.tailSide === 'radial'
              ? (i * tau) / n
              : v.tailSide === 'both' && i % 2
                ? Math.PI + step * 0.9
                : step * 1.2
          const [x, y] = position(t, 0.91)
          local(x, y, (t * 180) / Math.PI, () => {
            const length = v.reach * (0.84 + 0.32 * random())
            const pts = seq(36, (j) => {
              const f = j / 35
              return [
                f * length + 3 * sin(f * tau),
                sin((f * tau * v.reach) / v.curl) * v.wave * Math.min(1, f * 3) + v.reach * step * f * 0.3,
              ]
            })
            curve('Waving tail', pts, 'edge', 1.8)
            curve('Tail center', pts, 'feature', 0.76)
          })
        }
      })
    if (v.pili)
      area('fibers', 'Short fibers', 0, 0, () => {
        for (let i = 0; i < v.pili; i++) {
          const t = (tau * i) / v.pili,
            f = v.length * (0.71 + 0.57 * random())
          const q = position(t, 0.94),
            p = position(t, 1)
          const x = cos(t) * f,
            y = sin(t) * f
          curve(
            'Hair',
            [q, [p[0] + x * 0.54 - y * 0.28, p[1] + y * 0.54 + x * 0.28], [p[0] + x, p[1] + y]],
            'edge',
            0.74,
          )
        }
      })
    if (cells > 1) {
      for (let i = 0; i < cells; i++) {
        const r = a / cells
        const x = (i - (cells - 1) / 2) * r * 1.92
        const y = cells > 2 ? sin(i * 1.7) * 11 : 0
        area('cell' + i, 'Cell ' + (i + 1), x, y, () => {
          oval('Cell surface', x, y, r * 1.02, b * 0.76, 'body', 'edge', 1.17)
          if (v.shell !== 'simple') oval('Interior', x, y, r * 0.84, b * 0.63, 'body:23', 'feature', 1.08)
          if (v.sites !== 'none') oval('Internal detail', x, y, r * 0.5, b * 0.35, 'core', 'edge', 0.86)
          if (d.shaded) highlight(d, x, y, r * 0.72, b * 0.55)
        })
      }
    } else {
      area('body', 'Body', 0, 0, () => {
        if (v.shell === 'capsule')
          smooth(
            'Capsule',
            loop(50, (t) => shape(t, 1.13)),
            'light',
            'feature',
            0.95,
          )
        smooth(
          'Outline',
          loop(50, (t) => shape(t)),
          'body',
          'edge',
          1.2,
        )
        if (v.shell !== 'simple')
          smooth(
            'Interior',
            loop(50, (t) => shape(t, 0.86)),
            'body:23',
            'feature',
            1.11,
          )
        if (d.shaded)
          curve(
            'Highlight',
            seq(25, (j) => shape(3.43 + j * 0.095, 0.77)),
            'light',
            1.4,
          )
        if (v.shell === 'stripe')
          for (let i = 0; i < 8; i++) {
            const t = ((i + 1) * Math.PI) / 9
            const top = shape(t, 0.93),
              bottom = shape(-t, 0.93)
            curve('Band', [top, [top[0] + 3, bend(cos(t))], bottom], 'feature', 1.09)
          }
      })
      if (v.sites !== 'none')
        area('details', 'Internal structure', 0, 0, () => {
          const r = v.form === 'sphere' ? b * 1.35 : a
          if (v.sites === 'strand') {
            const pts = seq(64, (i) => {
              const t = (5 * tau * i) / 64,
                x = 0.52 * cos(t / 5) + 0.095 * sin(t * 1.44)
              return [r * x, bend(x) + sin(t) * b * (v.form === 'coil' ? 0.21 : 0.44)]
            })
            curve('Coiled line', pts, 'core', 1.32)
          } else if (v.sites === 'dots') {
            for (let j = 0; j < 4; j++) {
              const x = j * 0.37 - 0.54
              speck(d, j, x * r, bend(x), Math.min(r * 0.16, b * 0.24), 'accent')
            }
          } else if (v.sites === 'band') {
            for (let i = 0; i < 3; i++)
              curve(
                'Interior stripe',
                seq(17, (j) => {
                  const x = j * 0.078 - 0.63
                  return [r * x, bend(x) + (i - 1) * 7]
                }),
                'core',
                1.31,
              )
          } else oval('Central inclusion', 0, bend(0), r * 0.54, b * 0.44, 'core', 'edge', 0.7)
        })
      if (v.count)
        area('dots', 'Speckles', 0, 0, () => {
          for (let j = 0; j < v.count; j++) {
            const [x, y] = shape(random() * tau, 0.46 + 0.32 * random())
            oval(
              'Fine dot',
              x,
              y,
              1.05 + random() * 1.7,
              1.4 + random(),
              j % 3 ? 'feature' : 'accent',
              null,
            )
          }
        })
    }
    if (v.form !== 'sphere') handle('body', 'Length', a, bend(1), { x: ['aspect', 0.91] })
    handle('width', 'Thickness', 0, b + bend(0), { y: ['width', 0.56] })
  }

  function organelle(d) {
    const { v, area, local, oval, curve, poly, line, smooth, box, part, random, handle } = d
    const a = v.aspect * 0.87,
      dep = v.depth / 100,
      n = v.count,
      c = v.curve,
      w = v.width
    const h = ['mito', 'plastid', 'centriole'].includes(v.form) ? 54 : 81
    const y = (x) => c * ((x / a) ** 2 - 0.48)
    if (v.form === 'mito' || v.form === 'plastid') {
      const shape = (rx, ry) => loop(32, (t) => [rx * cos(t), ry * sin(t) + y(rx * cos(t))])
      area('body', 'Outer membranes', 0, 0, () => {
        smooth('Outer surface', shape(a, h), 'body', 'edge', 1.18)
        smooth('Inner region', shape(a - w, h - w), 'body:36', 'edge', 0.84)
        if (d.shaded)
          curve(
            'Highlight',
            seq(15, (j) => {
              const t = 3.56 + j * 0.096
              return [(a - w * 0.45) * cos(t), (h - w * 0.45) * sin(t) + y(a * cos(t))]
            }),
            'light',
            1.22,
          )
      })
      if (v.form === 'mito') {
        area('folds', 'Cristae', 0, 0, () => {
          for (let i = 0; i < n; i++) {
            const x = (a - w) * 1.76 * ((i + 0.5) / n - 0.5)
            const side = i % 2 ? -1 : 1
            const m = (h - w) * sqrt(1 - (x / (a - w)) ** 2)
            const depth = m * 1.72 * dep,
              width = Math.min(8, ((a - w) * 0.72) / n)
            local(x, y(x) + side * m, side === 1 ? 0 : 180, () => {
              const l = width,
                z = depth * (0.83 + 0.24 * random())
              part(
                'Membrane fold',
                [
                  'M',
                  [-l * 1.3, 1],
                  'C',
                  [-l * 0.4, -z * 0.24],
                  [-l * 1.42, -z * 0.56],
                  [-l * 0.89, -z * 0.91],
                  [-l * 0.45, -z * 1.1],
                  [l * 0.67, -z * 1.08],
                  [l * 0.87, -z * 0.87],
                  [l * 1.33, -z * 0.45],
                  [l * 0.59, -z * 0.28],
                  [l * 1.37, 0.7],
                ],
                'body',
                'edge',
                0.73,
              )
            })
          }
        })
      } else {
        area('stacks', 'Grana and lamellae', 0, 0, () => {
          curve(
            'Lamella',
            seq(26, (i) => {
              const x = (i / 25 - 0.5) * (a - w) * 1.91
              return [x, y(x) + 7 * sin(i * 0.79)]
            }),
            'feature',
            1.75,
          )
          for (let j = 0; j < n; j++) {
            const x = (a - w) * 1.6 * ((j + 0.5) / n - 0.5),
              r = Math.min(((a - w) * 0.72) / n, 16)
            const steps = Math.max(2, Math.round(dep * 6 * (1 - abs(x / a) * 0.65)))
            for (let i = 0; i < steps; i++)
              box(
                'Disc',
                x - r,
                y(x) + (i - steps / 2) * 6.7 + sin(j * 3.6) * 8,
                r * 2,
                5.9,
                3,
                'feature',
                'edge',
                0.67,
              )
          }
        })
      }
    } else if (v.form === 'golgi' || v.form === 'reticulum') {
      const golgi = v.form === 'golgi'
      const step = 151 / (n + 1)
      for (let j = 0; j < n; j++) {
        const r = a * (golgi ? 0.7 + 0.3 * sin((j / n) * Math.PI) : 0.82 + 0.17 * random())
        const mid = (j - (n - 1) / 2) * step
        const off = golgi ? 0 : j % 2 ? 7 : -8
        const shape = (x) => c * ((x / r) ** 2 - 0.4) + (golgi ? 0 : 5 * sin(x * 0.11 + j))
        const t = Math.min(13, step * 0.356) * dep
        area('sheet' + j, 'Membrane ' + (j + 1), off, mid, () =>
          local(off, mid, 0, () => {
            const points = seq(15, (i) => {
              const x = r * (i / 7 - 1)
              return [x, shape(x) + t * (0.8 + 0.55 * (x / r) ** 4)]
            })
            const back = seq(15, (i) => {
              const x = r * (1 - i / 7)
              return [x, shape(x) - t * (0.8 + 0.55 * (x / r) ** 4)]
            })
            smooth('Cisterna', [...points, ...back], j % 2 ? 'feature:30' : 'body', 'edge', 0.88)
            if (d.shaded)
              curve(
                'Highlight',
                seq(9, (i) => {
                  const x = r * (i / 5 - 0.8)
                  return [x, shape(x) - t * 0.41]
                }),
                'light',
                0.86,
              )
            if (!golgi)
              for (let i = 0; i < 6; i++) {
                const x = r * (i / 3 - 0.91)
                oval('Attached ribosome', x, shape(x) - t - 2.55, 2.77, 2.77, 'core', 'edge', 0.46)
              }
          }),
        )
      }
    } else if (v.form === 'ribosome') {
      area('lower', 'Small subunit', 0, 48, () => {
        smooth(
          'Lower face',
          [
            [-a * 0.88, 31],
            [-a * 0.42, 18],
            [0, 29],
            [a * 0.34, 14],
            [a * 0.81, 21],
            [a * 0.74, 61],
            [0, 82],
            [-a * 0.72, 70],
          ],
          'feature',
          'edge',
          1.1,
        )
        if (d.shaded)
          curve(
            'Highlight',
            [
              [-0.7 * a, 51],
              [0, 65],
              [a * 0.59, 52],
            ],
            'feature:48',
            1.35,
          )
      })
      area('upper', 'Large subunit', 0, -32, () => {
        smooth(
          'Upper face',
          [
            [-a, 1],
            [-0.85 * a, -43],
            [-0.59 * a, -48 - c * 0.52],
            [-0.48 * a, -72],
            [0, -87],
            [a * 0.46, -68],
            [a * 0.78, -26],
            [a, -16],
            [a * 0.85, 14],
            [a * 0.35, 5],
            [0, 20],
            [-a * 0.46, 9],
          ],
          'body',
          'edge',
          1.16,
        )
        oval('Pocket', a * 0.25, -24, 18 * dep, 23 * dep, 'core', 'edge', 0.8)
        if (d.shaded)
          curve(
            'Highlight',
            [
              [-a * 0.42, -49],
              [-a * 0.14, -70],
              [a * 0.23, -60],
            ],
            'light',
            1.41,
          )
      })
    } else if (v.form === 'centriole') {
      for (let i = 0; i < n; i++) {
        const t = 2.4 + (i * 3.8) / n
        const x = 22 * cos(t),
          z = 48 * sin(t)
        area('bundle' + i, 'Tubule bundle ' + (i + 1), x, z, () => {
          for (let k = 0; k < 3; k++) {
            const cy = z + (k - 1) * Math.min(5, 35 / n),
              cx = x - 1.6 * k,
              r = 4.5 * dep
            box('Tubule', cx - 0.7 * a, cy - r, a * 1.48, r * 2, r, 'body', 'edge', 0.65)
            oval('Opening', cx + a * 0.78, cy, r * 0.55, r, 'core', 'edge', 0.64)
          }
        })
      }
    } else if (v.form === 'pore') {
      area('ring', 'Inner ring', 0, 0, () => {
        oval('Outer rim', 0, 0, a * 0.87, h * 0.87, 'body', 'edge', 1.25)
        oval('Open center', 0, 0, a * dep * 0.6, h * dep * 0.6, 'light', 'edge', 1.05)
      })
      for (let i = 0; i < v.count; i++) {
        const t = (tau * i) / n
        const x = a * 0.85 * cos(t),
          z = h * 0.85 * sin(t)
        area('segment' + i, 'Subunit ' + (i + 1), x, z, () =>
          local(x, z, (t * 180) / Math.PI, () => {
            box(
              'Subunit',
              -a * 0.21,
              -148 / n,
              a * 0.42,
              296 / n,
              11,
              i % 2 ? 'core' : 'feature',
              'edge',
              1,
            )
          }),
        )
      }
    } else {
      area('shell', 'Outer layer', 0, 0, () => {
        oval('Outer boundary', 0, 0, a, h, 'body', 'edge', 1.2)
        oval(
          'Lumen',
          0,
          0,
          a - w,
          h - w,
          v.form === 'droplet' ? 'accent' : v.form === 'nucleus' ? 'core:38' : 'body:40',
          'edge',
          0.79,
        )
        if (d.shaded) highlight(d, 0, 0, a - w - 7, h - w - 7)
      })
      if (v.form === 'nucleus') {
        area('nucleolus', 'Nucleolus', a * 0.13, -8, () => {
          oval('Nucleolus', a * 0.13, -8, a * 0.32 * dep, h * 0.36 * dep, 'core', 'edge', 0.92)
          if (d.shaded) highlight(d, a * 0.13, -8, a * 0.223 * dep, h * 0.27 * dep, 'core:42')
        })
        area('pores', 'Nuclear pores', 0, 0, () => {
          for (let t of seq(n, (i) => (i * tau) / n)) {
            local((a - w * 0.5) * cos(t), (h - w * 0.5) * sin(t), (t * 180) / Math.PI, () =>
              box('Pore', -w * 0.74, -4.75, w * 1.48, 9.5, 2.65, 'feature', 'edge', 0.71),
            )
          }
        })
      }
    }
    if (v.detail)
      area('details', 'Small particles', 0, 0, () => {
        const outside = ['golgi', 'reticulum', 'ribosome', 'centriole', 'pore'].includes(v.form)
        for (let j = 0; j < v.detail; j++) {
          const t = random() * tau
          const x = outside
            ? (a + random() * 17) * (j % 2 ? -1 : 1)
            : a * 0.69 * cos(t) * (0.75 + 0.25 * random())
          const z = outside ? (0.5 - random()) * 132 : h * 0.63 * sin(t) + y(x)
          speck(
            d,
            j,
            x,
            z,
            outside ? 3 + random() * 4.6 : 1.75 + random() * 2.75,
            j % 3 ? 'feature' : 'core',
          )
        }
      })
    handle('width', 'Width', a, 0, { x: ['aspect', 0.87] })
  }
  return { cell, antibody, particle, microbe, organelle }
})()
