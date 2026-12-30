// A tile stores either a small vector, a local asset reference, a bitmap
// snapshot or a built-in motif. No external images or untrusted SVG enter it.
const TilePaint = (() => {
  const names = 'source tiling tileSize shift rotate gap scaleWith tileFit'
  const layouts = {
    grid: 'Grid',
    brick: 'Brick',
    drop: 'Half drop',
    mirror: 'Mirror',
    quarter: 'Quarter turns',
    alternating: 'Alternate',
    hex: 'Honeycomb',
    quilt: 'Pinwheel',
  }
  const repeat = { contain: 'Fit', stretch: 'Stretch', cover: 'Fill and crop' }
  const stamps = {
    cell: [
      'Cell',
      'M50 4C79 3 98 28 96 53S70 97 48 96S3 73 4 50S23 5 50 4ZM62 29A21 21 0 1 0 62 71A21 21 0 1 0 62 29Z',
    ],
    plus: ['Plus', 'M40 8H60V40H92V60H60V92H40V60H8V40H40Z'],
    cross: ['Cross', 'M10 24L24 10L50 36L76 10L90 24L64 50L90 76L76 90L50 64L24 90L10 76L36 50Z'],
    triangle: ['Triangle', 'M50 6L97 91H3Z'],
    diamond: ['Diamond', 'M50 2L98 50L50 98L2 50Z'],
    square: ['Square', 'M12 12H88V88H12Z'],
    circle: ['Dot', 'M50 6A44 44 0 0 0 50 94A44 44 0 0 0 50 6Z'],
    ring: ['Ring', 'M50 2A48 48 0 1 0 50 98A48 48 0 1 0 50 2ZM50 16A34 34 0 1 0 50 84A34 34 0 1 0 50 16Z'],
    hexagon: ['Hexagon', 'M25 7H75L100 50L75 93H25L0 50ZM31 17H69L88 50L69 83H31L12 50Z'],
    star: ['Star', 'M50 2L62 35L98 36L70 57L79 93L50 72L20 93L30 57L2 36L38 35Z'],
    wave: ['Wave', 'M0 43Q25 6 50 43T100 43V57Q75 94 50 57T0 57Z'],
    chevron: ['Chevron', 'M0 66L50 21L100 66V83L50 38L0 83Z'],
    arrow: ['Arrow', 'M7 43H61L40 22L51 11L93 50L51 89L40 78L61 57H7Z'],
    slash: ['Slash', 'M0 86L86 0H100L0 100ZM86 100L100 86V100ZM0 0H14L0 14Z'],
    weave: [
      'Weave',
      'M0 8H42V22H0ZM58 8H100V22H58ZM0 78H42V92H0ZM58 78H100V92H58ZM44 0H56V42H44ZM44 58H56V100H44ZM0 44H100V56H0Z',
    ],
    hatch: ['Double hatch', 'M0 12H100V18H0ZM0 28H100V42H0Z'],
  }
  const check = (v, m = 'Check the tile settings.') => {
    if (!v) throw Error(m)
  }
  const num = (v, min, max) => {
    check(
      typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max,
      'Choose a value from ' + min + ' to ' + max + '.',
    )
    return v
  }
  const pick = (v, m) => {
    check(typeof v === 'string' && Object.hasOwn(m, v), 'Choose a listed pattern.')
    return v
  }
  const pair = (v, min, max) => {
    check(Array.isArray(v) && v.length === 2, 'Supply a pair of numbers.')
    return v.map((t) => num(t, min, max))
  }
  const color = (c) => ColorBook.hex(c)
  const svgPath = (s) =>
    typeof s === 'string' && s.length < 200000 && /^[Mm][MmZzLlHhVvCcSsQqTtAa0-9eE+.,\s-]+$/.test(s)
  function snapshot(o) {
    if (o.kind === 'icon') return source({ kind: 'icon', key: o.key, map: o.inkMap })
    if (o.kind === 'image' && o.src) return source({ kind: 'bitmap', src: o.src })
    check(PathStudio.shape(o), 'Choose an icon, bitmap or curve to tile.')
    const v = PathStudio.data(PathStudio.from(o), o)
    return source({
      kind: 'vector',
      d: v.d,
      matrix: v.matrix,
      evenOdd: v.evenOdd,
      stroke: v.stroke,
      noFill: v.noFill,
      weight: v.stroke ? (v.weight ?? 1) / Math.max(v.w, v.h) : 0,
    })
  }
  function source(s) {
    check(s && typeof s === 'object' && !Array.isArray(s), 'Choose a tile source.')
    const kind = s.kind
    if (kind === 'stamp') return { kind, stamp: pick(s.stamp ?? 'ring', stamps) }
    if (kind === 'icon') {
      check(
        typeof s.key === 'string' && s.key.length <= 128 && s.key.length,
        'Choose an icon in the library.',
      )
      return { kind, key: s.key, ...(s.map ? { map: ColorStyle.validate(s.map) } : {}) }
    }
    if (kind === 'bitmap') {
      check(
        typeof s.src === 'string' &&
          s.src.length <= 8000000 &&
          /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s.src),
        'Choose an embedded PNG, JPEG or WebP under 6 MB.',
      )
      const dim = Preflight.header(s.src)
      check(
        dim && dim[0] * dim[1] <= 32000000,
        'Choose a bitmap with a valid header and up to 32 million pixels.',
      )
      return { kind, src: s.src }
    }
    check(
      kind === 'vector' && svgPath(s.d) && Array.isArray(s.matrix) && s.matrix.length === 6,
      'Use an SVG path and a six-number fitting transform.',
    )
    return {
      kind,
      d: s.d,
      matrix: s.matrix.map((x) => num(x, -1e9, 1e9)),
      evenOdd: !!s.evenOdd,
      noFill: !!s.noFill,
      ...(s.stroke ? { stroke: color(s.stroke), weight: num(s.weight ?? 0.025, 0, 20) } : {}),
    }
  }
  function read(v, p) {
    p.source = source(v.source ?? { kind: 'stamp', stamp: 'cell' })
    p.tiling = pick(v.tiling ?? 'grid', layouts)
    p.tileSize = pair(v.tileSize ?? [52, 52], v.scaleWith ? 0.1 : 1, 40000)
    p.shift = pair(v.shift ?? [0, 0], -40000, 40000)
    p.rotate = num(v.rotate ?? 0, -360, 360)
    p.angle = num(v.angle ?? 0, -360, 360)
    p.gap = num(v.gap ?? 0.12, 0, 0.98)
    p.scaleWith = !!v.scaleWith
    p.tileFit = pick(v.tileFit ?? 'contain', repeat)
    if (v.background) p.background = color(v.background)
    return p
  }
  function shape(s, c, uri, iw, ih) {
    if (s.kind === 'stamp')
      return (
        '<path d="' + stamps[s.stamp][1] + '" fill="' + c + '" fill-rule="evenodd" transform="scale(.01)"/>'
      )
    if (s.kind === 'vector') {
      const [a, b, e, f] = s.matrix
      const sf = Math.sqrt(Math.abs(a * f - b * e))
      return (
        '<path d="' +
        s.d +
        '" fill="' +
        (s.noFill ? 'none' : c) +
        '" fill-rule="' +
        (s.evenOdd ? 'evenodd' : 'nonzero') +
        '" transform="matrix(' +
        s.matrix.join(' ') +
        ')"' +
        (s.stroke
          ? ' stroke="' +
            s.stroke +
            '" stroke-linejoin="round" stroke-linecap="round" stroke-width="' +
            s.weight / Math.max(1e-10, sf) +
            '"'
          : '') +
        '/>'
      )
    }
    const src = s.kind === 'icon' ? uri?.({ key: s.key, inkMap: s.map, kind: 'icon' }) : s.src
    if (!src) return ''
    // WebKit and Chromium resolve intrinsic SVG dimensions before the
    // use transform. A unit image viewport can erase thin icon details.
    return (
      '<image href="' +
      src.replaceAll('&', '&amp;').replaceAll('"', '&quot;') +
      '" width="' +
      iw +
      '" height="' +
      ih +
      '" preserveAspectRatio="none" transform="scale(' +
      1 / iw +
      ' ' +
      1 / ih +
      ')"/>'
    )
  }
  function positions(layout) {
    if (layout === 'grid') return [1, 1, [[0, 0]]]
    if (layout === 'brick' || layout === 'hex')
      return [
        1,
        2,
        [
          [0, 0],
          [-0.5, 1],
          [0.5, 1],
        ],
      ]
    if (layout === 'drop')
      return [
        2,
        1,
        [
          [0, 0],
          [1, -0.5],
          [1, 0.5],
        ],
      ]
    if (layout === 'mirror')
      return [
        2,
        2,
        [
          [0, 0],
          [1, 0, 0, -1],
          [0, 1, 0, 1, -1],
          [1, 1, 0, -1, -1],
        ],
      ]
    if (layout === 'alternating')
      return [
        2,
        2,
        [
          [0, 0],
          [1, 0, 180],
          [0, 1, 180],
          [1, 1],
        ],
      ]
    if (layout === 'quarter')
      return [
        2,
        2,
        [
          [0, 0],
          [1, 0, 90],
          [0, 1, 270],
          [1, 1, 180],
        ],
      ]
    return [
      2,
      2,
      [
        [0, 0, 45],
        [1, 0, 135],
        [0, 1, 315],
        [1, 1, 225],
      ],
    ]
  }
  function size(p, o) {
    return p.tileSize.map((x, j) => (p.scaleWith ? (x * (j ? o.h : o.w)) / 100 : x))
  }
  function sourceSize(s) {
    const image = s.kind === 'bitmap' ? Preflight.header(s.src) : null
    if (image) return image
    if (s.kind === 'vector') {
      const [a, b, c, d] = s.matrix
      return [1 / Math.max(0.000001, Math.hypot(a, b)), 1 / Math.max(0.000001, Math.hypot(c, d))]
    }
    return [1, 1]
  }
  function pattern(p, id, c, ratio, o, uri, intrinsic) {
    const s = p.source
    const box = size(p, o)
    const w = box[0] / ratio,
      h = (box[1] / ratio) * (p.tiling === 'hex' ? Math.sqrt(0.75) : 1)
    const [cols, rows, points] = positions(p.tiling)
    const token = id + '-tile'
    const [iw, ih] = s.kind === 'icon' ? (intrinsic?.(s.key) ?? [1, 1]) : sourceSize(s)
    let tw = w,
      th = h
    if (p.tileFit !== 'stretch') {
      const k = p.tileFit === 'cover' ? Math.max(w / iw, h / ih) : Math.min(w / iw, h / ih)
      tw = k * iw
      th = k * ih
    }
    tw *= 1 - p.gap
    th *= 1 - p.gap
    const motif = '<defs><g id="' + token + '">' + shape(s, c, uri, iw, ih) + '</g></defs>'
    const clips =
      p.tileFit === 'cover'
        ? '<clipPath id="' +
          token +
          '-clip"><rect x="' +
          -w / 2 +
          '" y="' +
          -h / 2 +
          '" width="' +
          w +
          '" height="' +
          h +
          '"/></clipPath>'
        : ''
    const pieces = points
      .map(
        ([x, y, a = 0, fx = 1, fy = 1]) =>
          '<g transform="translate(' +
          (x + 0.5) * w +
          ' ' +
          (y + 0.5) * h +
          ')"' +
          (clips ? ' clip-path="url(#' + token + '-clip)"' : '') +
          '>' +
          '<use href="#' +
          token +
          '" transform="rotate(' +
          (a + p.rotate) +
          ') scale(' +
          fx * tw +
          ' ' +
          fy * th +
          ') translate(-.5 -.5)"/></g>',
      )
      .join('')
    const bg = p.background
      ? '<rect width="' + w * cols + '" height="' + h * rows + '" fill="' + p.background + '"/>'
      : ''
    return (
      motif +
      '<pattern id="' +
      id +
      '" width="' +
      w * cols +
      '" height="' +
      h * rows +
      '" patternUnits="userSpaceOnUse" patternTransform="translate(' +
      p.shift.map((t) => t / ratio).join(' ') +
      ') rotate(' +
      p.angle +
      ')">' +
      clips +
      bg +
      pieces +
      '</pattern>'
    )
  }
  function artwork(list) {
    return list.flatMap((o) => [
      o,
      ...(o.appearance?.paints || [])
        .filter((p) => p.source?.kind === 'icon')
        .map((p) => ({ kind: 'icon', key: p.source.key })),
    ])
  }
  function guide() {
    return {
      stamps: Object.fromEntries(Object.entries(stamps).map(([k, v]) => [k, v[0]])),
      layouts,
      fit: repeat,
      usage:
        'Use an appearance fill or stroke of type tile. Set source to {kind:stamp,stamp}, {kind:icon,key} or {kind:bitmap,src} with an embedded image. The sample action uses from to snapshot an existing icon, bitmap or vector. Tile size is [width, height] in pixels or object percentages with scaleWith:true. Shift in pixels, angle for the pattern, rotate for each copy, gap 0–0.98.',
      example: {
        action: 'add',
        section: 'paints',
        values: {
          kind: 'fill',
          type: 'tile',
          tileSize: [48, 48],
          tiling: 'brick',
          source: { kind: 'icon', key: 'tc' },
          gap: 0.2,
        },
      },
    }
  }
  return {
    names,
    layouts,
    repeat,
    stamps,
    source,
    snapshot,
    pattern,
    read,
    artwork,
    guide,
    size,
    positions,
  }
})()
