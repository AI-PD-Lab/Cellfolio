// Document model for .af drawings. Objects passed here are reconstructed from
// visible artwork, never copied from a foreign document.
import { randomUUID } from 'node:crypto'
import { archive, encodeDrawing } from './encode.mjs'

const shared = (tag, fields = [], bases = [], version = 1, meta = []) => ({
  classes: [[tag, version, meta], ...bases],
  fields,
})
const ref = (tag, obj) => [tag, 0x31, obj],
  refs = (tag, objs = []) => [tag, 0xb1, objs]
const str = (tag, s = '') => [tag, 0x2b, s],
  num = (tag, n = 0) => [tag, 0x0a, n],
  bool = (tag, b) => [tag, 0x29, b]
const int = (tag, n = 0) => [tag, 7, n],
  en = (tag, n = 0) => [tag, 0x2a, n],
  uint = (tag, n = 0) => [tag, 3, n]
const inline = (tag, type, fields, version = 1) => [tag, 0x32, type ? { tag: type, fields, version } : null]
const rows = (tag, type, entries = [], version = 1) => [tag, 0xb2, [type, version, entries]]
const zero = [0, 0, 0, 0],
  ident = [1, 0, 0, 0, 1, 0],
  node = [['Node', 0]],
  logic = [['LogN', 0], ...node],
  vector = [['VNod', 0], ...node]
const black = [0, 0, 0, 1],
  white = [1, 1, 1, 1]
const color = ([r, g, b, a = 1]) => {
  const bytes = Buffer.alloc(16)
  for (const [i, n] of [r, g, b, a].entries()) {
    if (!Number.isFinite(n)) throw Error('Invalid layer color.')
    bytes.writeFloatLE(Math.max(0, Math.min(n, 1)), 4 * i)
  }
  return shared('RGBA', [['_col', 0x44, bytes]])
}
function fill(value, scaled = true) {
  if (value?.stops) {
    const stops = shared('Grad', [
      ['Posn', 0xa4, value.stops.map((s) => [s.at, s.bias ?? 0.5])],
      refs(
        'Cols',
        value.stops.map((s) => color(s.color)),
      ),
    ])
    const grad = shared('FilG', [en('Type', value.kind), ref('Grad', stops)], [['Fill', 0]], 2)
    return shared('FDsc', [
      ref('FDeF', grad),
      ['FDeX', 0x28, value.matrix],
      bool('FDSc', scaled),
      bool('FDAb', false),
    ])
  }
  return shared('FDsc', [
    ref(
      'FDeF',
      value
        ? shared('FilS', [ref('Colr', color(value))], [['Fill', 0]])
        : shared('FilN', [], [['Fill', 0]]),
    ),
  ])
}
// CrvD holds a single, open cubic graph. Space the x controls evenly so
// that x is linear in t. Horizontal tangents produce a smoothstep in y.
function pressureData({ knots, smooth }) {
  const curves = knots.slice(1).map(([x, y], i) => {
    const [a, b] = knots[i]
    const dx = (x - a) / 3,
      dy = smooth ? 0 : (y - b) / 3
    return [a + dx, b + dy, x - dx, y - dy, x, y]
  })
  return inline('LDeP', 'CrvD', [['Data', 0x30, curveData([{ start: knots[0], curves }], true)]])
}
function line({
  pressure,
  weight = 0,
  stroke,
  cap = 0,
  join = 0,
  miter = 4,
  dash,
  offset = 0,
  align = 0,
  nonScaling = false,
  behind = false,
}) {
  const style = Buffer.alloc(12)
  style.writeDoubleLE(miter)
  const dashed = dash?.length && weight > 0
  style[8] = cap
  style[9] = join
  style[10] = stroke && weight > 0 ? (dashed ? 2 : 1) : 0
  const pen = shared('LSty', [
    ['Data', 0x2c, style],
    num('Wght', weight),
    dashed && ['Patn', 0x8a, dash.map((v) => v / weight)],
    dashed && num('Phse', offset / weight),
    ref('Brus', null),
    bool('DBal', true),
  ])
  return shared(
    'LDsc',
    [
      ref('LDeL', pen),
      bool('LDBe', behind),
      bool('LDSc', !nonScaling),
      pressure ? pressureData(pressure) : inline('LDeP'),
      int('LDSa', align),
      bool('LIAh', true),
    ],
    [],
    2,
  )
}
function paint(layer = {}) {
  const stack = layer.paintStack
  const fade = layer.transparency && ref('Trns', fill(layer.transparency))
  if (stack)
    return [
      uint('BFCr', stack.fill),
      refs(
        'BFFl',
        stack.fills.map((p) => fill(p)),
      ),
      fade,
      uint('LICr', stack.line),
      refs(
        'LILn',
        stack.lines.map((p) => line(p)),
      ),
      refs(
        'LIFl',
        stack.lines.map((p) => fill(p.stroke || black)),
      ),
    ]
  return [
    uint('BFCr'),
    refs('BFFl', [fill(layer.fill)]),
    fade,
    uint('LICr'),
    refs('LILn', [line(layer)]),
    refs('LIFl', [fill(layer.stroke || black)]),
  ]
}
// Keep a contiguous stack on the native layer. Partial conversion of two
// interleaved stacks would change the order in which the user applied them.
function effects({ blur, shadow, liveEffects = [] }) {
  const values = [...liveEffects]
  if (blur) values.push({ kind: 'blur', blur, opacity: 1 })
  if (shadow) values.push({ kind: 'shadow', ...shadow })
  return values.map((v) => {
    const f = (type, extra, lighting = false) =>
      shared(
        type,
        [
          bool('Enab', true),
          en('BlnM', v.blend ?? 0),
          num('Opac', v.lightOpacity ?? v.opacity),
          bool('SclO', false),
          ...extra,
        ],
        lighting
          ? [
              ['LigE', 0],
              ['FilE', 0],
            ]
          : [['FilE', 0]],
      )
    const radius = num('Radi', 2 * (v.blur || 0))
    switch (v.kind) {
      case 'blur':
        return f('Gaus', [radius, bool('PrAl', false)])
      case 'gradientOverlay':
        return f('GrdO', [ref('GrFl', fill(v.paint, false))])
      case 'color':
        return f('ColO', [ref('Colr', color(v.color))])
      case 'innerShadow':
      case 'shadow':
        return f(v.kind === 'shadow' ? 'Shad' : 'InnS', [
          radius,
          num('Offs', Math.hypot(v.x, v.y)),
          num('Angl', Math.atan2(v.y, -v.x)),
          num('Comp', 1),
          v.kind === 'shadow' && bool('Knck', true),
          ref('Colr', color(v.color)),
        ])
      case 'glow':
      case 'innerGlow':
        return f(v.kind === 'glow' ? 'OutG' : 'InnG', [
          radius,
          v.kind === 'innerGlow' && bool('Cntr', false),
          num('Comp', 0.5),
          ref('Colr', color(v.color)),
        ])
      case 'outline':
        return f('Strk', [
          num('Radi', v.width),
          en('Alig', ['outside', 'inside', 'center'].indexOf(v.side)),
          en('Ftyp', 0),
          ref('Colr', color(v.color)),
          ref('GrFl', null),
        ])
      case 'bevel':
      case 'emboss':
        return f(
          'BevE',
          [
            num('Dept', v.depth),
            radius,
            bool('Disr', true),
            num('Sftn'),
            ref('Prof', null),
            en('Beve', v.kind === 'bevel' ? 0 : 3),
            num('Azim', (v.angle * Math.PI) / 180),
            num('Elev', Math.PI / 4),
            bool('Invt', false),
            en('ShBM', 0),
            num('ShOp', v.opacity),
            ref('ShCl', color(v.color)),
            ref('HiCl', color(v.light)),
          ],
          true,
        )
      default:
        throw Error('Unsupported layer effect.')
    }
  })
}
// Parameter records for supported live corrections. Construct each mask from
// constant white tiles so the exported layer carries no source raster bytes.
// A live Gaussian filter includes the control-layer bitmap and empty
// per-channel records. Only a numeric radius and preservation flag are live.
function liveGaussian(v, fields) {
  const indices = [
    3, 4, 6, 7, 1, 10, 12, 11, 8, 9, 5, 14, 16, 25, 17, 18, 19, 13, 21, 22, 23, 24, 26, 27, 28, 2, 29, 15,
  ]
  const filter = shared(
    'RGBC',
    [
      num('Radi', v.blur * 3),
      refs('OlCm'),
      ref('NwCm', null),
      bool('Live', true),
      bool('AbrP', false),
      inline('IRec', 'SpRV', [rows('Rcts', 'SpRe')]),
      refs('RedT'),
      ['PMin', 9, 0],
      ['PMax', 9, 1],
      ...indices.flatMap((i) => [
        refs((i < 10 ? 'Fir' : 'Fr') + i),
        rows((i < 10 ? 'Sec' : 'Sc') + i, 'PSRe'),
      ]),
      refs('lnkd'),
      refs('ulkd'),
      ref('Sele', null),
      ref('Layr', null),
      refs('CCms'),
      en('Dire'),
      bool('Prev', false),
      bool('ArtC', false),
      bool('AAtC', false),
      bool('CArC', false),
    ],
    [
      ['RDPF', 0],
      ['RasC', 0],
      ['SCBa', 0],
      ['DcCm', 0],
    ],
  )
  return shared(
    'FlRN',
    [ref('Filt', filter), bool('ProA', !!v.preserveAlpha), ['CdXf', 0x28, ident], ...fields],
    [['EncR', 0], 'Rstr', ...node],
  )
}
function adjustment(v, w, h) {
  let cls, parameter
  const f = (tag, value) => [tag, 0x09, value]
  const floats = (tag, values) => [tag, 0x89, values]
  const params = (tag, fields) => inline('AdjP', tag, fields)
  switch (v.kind) {
    case 'blur':
      break
    case 'exposure':
      cls = 'ExRA'
      parameter = params('ExpP', [
        f('Expo', v.stopsEV),
        bool('Lega', false),
        f('Gamm', v.workingGamma ?? 1),
      ])
      break
    case 'levels': {
      cls = 'LeRA'
      const levels = (name) => {
        const [black, white, gamma, low, high] = v.channels[name] || [0, 1, 1, 0, 1]
        return [black, white, 1 / gamma, low, high]
      }
      const master = levels('rgb')
      parameter = params('LevP', [
        ...['Blac', 'Whit', 'Gamm', 'OutB', 'OutW'].map((tag, i) => f(tag, master[i])),
        ...['BlkC', 'WhtC', 'GamC', 'OBlC', 'OWhC'].map((tag, i) =>
          floats(
            tag,
            ['red', 'green', 'blue', 'alpha', 'extra'].map((n) => levels(n)[i]),
          ),
        ),
      ])
      break
    }
    case 'curves': {
      cls = 'CrRA'
      const splines = ['Mast', 'C1Sp', 'C2Sp', 'C3Sp', 'C4Sp', 'C5Sp'].map((key, i) => {
        const [count, values] = v.splines[i] || [2, [0, 1, 0, 1, 0, 0]]
        return ref(
          key,
          shared('Spln', [
            int('Cnt ', count),
            ['Vals', 0x8a, values],
            bool('Linr', v.interpolation === 'linear'),
            num('Bnd1', 1e300),
            num('BndN', 1e300),
          ]),
        )
      })
      parameter = params('CrvP', [...splines, f('Min_', 0), f('Max_', 1)])
      break
    }
    case 'brightnessContrast':
      cls = 'BCRA'
      parameter = params('B&CP', [
        f('Brig', v.brightness),
        f('Ctrs', v.contrast),
        bool('Linr', !v.preserveEnds),
      ])
      break
    case 'hsl': {
      cls = 'HsRA'
      const zeros = Array(6).fill(0)
      const ranges = [0, 60, 120, 180, 240, 300].flatMap((h) =>
        [-45, -15, 15, 45].map((d) => (h + d + 360) % 360),
      )
      parameter = params('HSSP', [
        ['Vers', 2, 2],
        bool('HSV ', false),
        f('HueA', v.hue / 360),
        f('SatA', v.saturation),
        f('LumA', v.lightness),
        floats('HueC', zeros),
        floats('SatC', zeros),
        floats('LumC', zeros),
        floats('RngC', ranges),
      ])
      break
    }
    case 'grayMix':
      cls = 'BWRA'
      parameter = params(
        'B&WP',
        ['RedC', 'Gree', 'Blue', 'Cyan', 'Mage', 'Yell'].map((tag, i) =>
          f(tag, v.grays[[0, 2, 4, 3, 5, 1][i]]),
        ),
      )
      break
    case 'invert':
      cls = 'InRA'
      break
    case 'recolor':
      cls = 'RcRA'
      parameter = params('RecP', [f('RecH', v.hue / 360), f('RecS', v.saturation), f('RecL', v.lightness)])
      break
    case 'selective':
      cls = 'SCRA'
      parameter = params('SCoP', [
        ['Vers', 2, 2],
        floats('Weig', v.ranges.flat()),
        bool('Rela', v.relative),
      ])
      break
    default:
      throw Error('Unsupported adjustment.')
  }
  const bitmap = shared('DyBm', [
    en('Frmt', 6),
    int('BmpW', w),
    int('BmpH', h),
    bool('DelA', true),
    en('MipM', 4),
    int('LInf'),
    int('TInf'),
    int('TWi1', Math.ceil(w / 256)),
    int('THi1', Math.ceil(h / 256)),
    refs('Idx1'),
    ['Sta1', 0x81, Buffer.alloc(Math.ceil(w / 256) * Math.ceil(h / 256), 2)],
  ])
  const fields = raster({ name: v.name || '', opacity: v.opacity }, w, h, bitmap, false, true).fields
  if (v.kind === 'blur') return liveGaussian(v, fields)
  return shared(
    cls,
    [parameter, ['LeRA', 'CrRA'].includes(cls) && en('Spac', 2), ...fields],
    [['AdjR', 0], ['EncR', 0], 'Rstr', ...node],
  )
}
function base(layer = {}, children) {
  return [
    int('TrCn', 18),
    en('TrAn'),
    ['TrFP', 0x24, [0, 0]],
    bool('TrFV', false),
    layer.matrix && layer.matrix.some((n, i) => n !== ident[i]) && ['Xfrm', 0x28, layer.matrix],
    ['SrBx', 0x26, zero],
    ['SrPB', 0x26, zero],
    str('Desc', layer.name),
    layer.fileName && str('IRFN', layer.fileName),
    ref('TagC', null),
    bool('Visi', layer.visible !== false),
    ['Opac', 9, layer.opacity ?? 1],
    ['FOpc', 9, 1],
    layer.blend && en('Blnd', layer.blend),
    layer.blend && bool('PasT', false),
    refs('FiEf', effects(layer)),
    bool('Edtb', !layer.locked),
    bool('MEtb', true),
    ref('Data', null),
    ref('AncD', null),
    bool('deco', false),
    ['Frst', 0xab, []],
    ['Scnd', 0xab, []],
    en('TWSt'),
    ['TWBo', 0x26, zero],
    en('CLiT'),
    uint('avin', 1073741823),
    children && refs('Chld', children),
    layer.attached?.length && refs('AdCh', layer.attached),
  ]
}
function appearance(layer, curves) {
  return [
    ...base(layer),
    ...paint(layer),
    bool('IsVF', false),
    uint('Ctrl', 146),
    en('Anch', 5),
    bool('ClrF', true),
    ['OCRc', 0x26, zero],
    str('DfId'),
    ['DrwO', 0xaa, layer.paintStack?.order || (layer.behind ? [1, 0] : [0, 1])],
    num('CnOf'),
    num('CnML', 4),
    int('CnJn', 2),
    int('CnCp'),
    int('CnFm'),
    bool('CnCl', false),
    en('ComO'),
    ...(curves || []),
    ref('Opts', null),
    ref('phrp', null),
  ]
}
function curveData(paths, pressure = false) {
  const data = [[null, 1, 0]]
  if (!pressure) data.push([null, 3, paths.length])
  for (const path of paths) {
    const records = []
    const point = (x, y, role = 0) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) throw Error('A curve contains an invalid point.')
      const p = Buffer.alloc(18)
      p.writeDoubleLE(x)
      p.writeDoubleLE(y, 8)
      p[16] = role ? 0 : pressure ? 4 : 1
      p[17] = role
      records.push(p)
    }
    const [x, y] = path.start
    point(x, y)
    let px = x,
      py = y
    for (const [a, b, c, d, tx, ty] of path.curves) {
      point(a, b, 1)
      point(c, d, 2)
      point(tx, ty)
      px = tx
      py = ty
    }
    if (path.closed && (px !== x || py !== y)) {
      point(px, py, 1)
      point(x, y, 2)
      point(x, y)
    }
    data.push([null, 0x29, !!path.closed], [null, 0xac, [18, records]])
  }
  return data
}
function makeLayer(layer, ctx) {
  if (layer.adjustments?.length || layer.mask) {
    const attached = []
    if (layer.mask) attached.push(makeLayer(layer.mask, ctx))
    for (const a of layer.adjustments || []) {
      ctx.controlTiles += Math.ceil(ctx.w / 256) * Math.ceil(ctx.h / 256)
      if (ctx.controlTiles > 750000) throw Error('Use fewer layered adjustments on these large artboards.')
      attached.push(adjustment(a, ctx.w, ctx.h))
    }
    layer = { ...layer, attached }
  }
  if (layer.type === 'text') return lettering(layer, ctx)
  if (layer.type === 'image')
    return raster(
      layer,
      layer.width,
      layer.height,
      layer.original ? sourceBitmap(layer, ctx) : tileImage(layer, ctx),
    )
  if (layer.type === 'path') {
    const data = curveData(layer.paths)
    const crv = [
      inline('Crvs', 'PCvD', [['Data', 0x30, data]]),
      ['CvsB', 0x26, layer.bounds],
      en('CvWi', layer.evenOdd ? 0 : 1),
    ]
    return shared('PCrv', appearance(layer, crv), vector)
  }
  if (layer.type === 'group')
    return shared(
      'Grup',
      [
        ...base(
          layer,
          layer.children.map((child) => makeLayer(child, ctx)),
        ),
        ...paint({ transparency: layer.transparency }),
        en('ComO'),
      ],
      logic,
    )
  if (layer.type === 'ellipse' || layer.type === 'rect') {
    const shapeBase = [['Shpe', 0]]
    const shape =
      layer.type === 'ellipse'
        ? shared('ShpE', [], shapeBase)
        : shared(
            'ShNR',
            [layer.round && ['CTyp', 0xaa, [0, 0, 0, 0]], ['ShCR', 0x21, Array(4).fill(layer.round || 0)]],
            shapeBase,
            3,
            [bool('AbSz', false), bool('Lock', true)],
          )
    return shared(
      'ShpN',
      [ref('Shpe', shape), ['ShpB', 0x26, layer.bounds], ...appearance(layer)],
      vector,
      2,
    )
  }
  throw Error('This drawing layer is not supported.')
}
function bitmap(w, h) {
  const grid = (width, height, level) => {
    const suffix = String.fromCharCode(level) + '1'
    return [
      int(level ? 'MW' + suffix : 'TWi1', width),
      int(level ? 'MH' + suffix : 'THi1', height),
      refs(level ? 'MI' + suffix : 'Idx1'),
      [level ? 'MT' + suffix : 'Sta1', 0x81, Buffer.alloc(width * height)],
    ]
  }
  const tiles = []
  for (let i = 0; i < 8; i++) tiles.push(...grid(Math.ceil(w / (256 << i)), Math.ceil(h / (256 << i)), i))
  return shared('DyBm', [
    en('Frmt', 6),
    int('BmpW', w),
    int('BmpH', h),
    bool('DelA', true),
    en('MipM', 4),
    int('LInf'),
    int('TInf'),
    ...tiles,
  ])
}
function raster(layer, w, h, bitm, selection = false, adjustment = false) {
  const quad = [0, 1, 1, 0, 0, 0, 1, 1].map((x, i) => num((i > 3 ? 'Y' : 'X') + (i % 4) + '  ', x))
  const ras = [
    selection && en('ComO'),
    ...base(layer),
    ref('Bitm', bitm),
    ['BitR', 0x17, selection ? Array(4).fill(-2147483647) : [0, 0, w, h]],
    ['BitI', 0x17, adjustment || layer.original ? Array(4).fill(-2147483647) : [0, 0, w, h]],
    int('CMsk', 31),
    en('ProT'),
    ref('Unpr', null),
    inline('WRot', 'Matx', [int('Rows', 3), int('Cols', 3), ['Data', 0x8a, [1, 0, 0, 0, 1, 0, 0, 0, 1]]]),
    num('Lati', 90),
    num('Long', 90),
    num('Roll'),
    num('FOV ', 75),
    inline('Psp*', 'Per*', [rows('Pers', 'Quad', [quad]), int('Curr')]),
    bool('ExtE', !adjustment),
    !selection && !adjustment && en('ComO'),
  ]
  return selection ? shared('SRst', ras, ['MRst', ['EncR', 0], 'Rstr', ...node]) : shared('Rstr', ras, node)
}
function layout(w, h) {
  const pg = shared('PgIn', [
    bool('usmg', true),
    ['mrgn', 0x26, zero],
    bool('usmf', true),
    ref('mrgf', null),
    bool('uscg', true),
    ['clgd', 0x2c, Buffer.from('00000000000059400100000001000000', 'hex')],
    ['rctp', 0x26, [0, 0, w, h]],
  ])
  return shared('SpMd', [
    int('splc', 1),
    bool('isfp', false),
    bool('isvs', false),
    bool('isdp', false),
    refs('PagR', [pg]),
  ])
}
function exportSettings() {
  return shared(
    'EOPn',
    [
      ref('ICCP', null),
      bool('EmIP', true),
      bool('EmMt', true),
      ref('Matt', null),
      en('Rsmp', 1),
      bool('Bled', false),
      en('PxFm', 8),
      en('PlTy', 6),
      ['PlSz', 2, 256],
      ref('UPlt', null),
      bool('Plts', false),
      uint('HDRP', 16779536),
    ],
    [
      ['EOP_', 0],
      ['EOR_', 0],
      ['EO__', 0],
    ],
  )
}
function page({ width, height, layers, name, transparent }, ctx) {
  if (!(width > 0 && height > 0 && width <= 1e5 && height <= 1e5))
    throw Error('Use an artboard between 1 and 100,000 pixels per side.')
  const w = Math.ceil(width),
    h = Math.ceil(height)
  ctx.w = w
  ctx.h = h
  const scale = shared('ExSc', [en('SzTy'), num('Mult', 1)], [], 2)
  const format = shared('ExCm', [
    ref('ExOp', ctx.png),
    rows('Scls', 'Scal', [[ref('ExSc', scale), str('Path', 'ǂSLICENAMEǂǂSCALESUFFIXǂ')]]),
  ])
  const slice = shared('SlcP', [
    ref('XCfg', shared('XCfg', [refs('Fmts', [format])])),
    bool('ExIn', false),
    ['SRct', 0x17, [0, 0, w, h]],
    refs('Slcs'),
  ])
  return shared(
    'Sprd',
    [
      ref('Opts', null),
      bool('usDs', false),
      str('MiID', randomUUID().toUpperCase()),
      ...base(
        { name },
        layers.map((layer) => makeLayer(layer, ctx)),
      ),
      bool('SprT', !!transparent),
      ref('RasS', raster({}, w, h, bitmap(w, h), true)),
      ref('Ras2', raster({}, w, h, bitmap(w, h), true)),
      ['bled', 0x26, zero],
      ref('BlFl', null),
      ref('SlcP', slice),
      ref('BgrC', color(white)),
      rows(
        'smps',
        'Smps',
        [0, 3].map((n) => [en('smTy', n), ['smPt', 0x24, [0, 0]], bool('smVi', false)]),
      ),
      bool('RfPg', true),
      ref('SpMd', layout(width, height)),
      int('fspo'),
      int('npct', 1),
    ],
    node,
  )
}
function defaults() {
  const root = shared('PTNd', [uint('_UID', 1), str('Name'), refs('Levs'), refs('Chld')], [], 2, [
    ['CUID', 0x34, 0],
    uint('Fflg'),
    ['Usge', 0x2f, 0],
  ])
  return shared('PTRt', [uint('NUID', 2), ref('Root', root)])
}
function drawing(pages, ctx, dpi) {
  const version = () =>
    shared('ApVs', [
      int('Majr', 3),
      int('Minr', 1),
      int('Bild'),
      int('Revn', 4231),
      str('Prod', 'Cellfolio'),
      str('Plat', 'Mac'),
      str('Date'),
    ])
  const time = Math.floor(Date.now() / 1000),
    { width, height } = pages[0]
  const metadata = shared('DcMD', [
    str('XMPD', ctx.xmp),
    ['AFRS', 0xa6, []],
    ['AFIF', 0x87, []],
    ['AFSl', 0x87, []],
    ['CrDt', 8, time],
    ['SvDt', 8, time],
    int('SvCt', 1),
    str('FlNm'),
    str('Path'),
  ])
  const sp = pages.map((p) => page(p, ctx))
  const section = shared('DocS', [
    uint('StId'),
    int('NbFr', 1),
    str('Name'),
    bool('InEx', true),
    en('Frmt'),
  ])
  const doc = shared(
    'DocN',
    [
      ...base({}, sp),
      ...paint(),
      en('ComO'),
      ref('Opts', null),
      ref('GFil', fill([0, 0.5, 0.9, 0.8])),
      ['DORT', 9, 0],
      ['DfSz', 0x24, [width, height]],
      ref('spmd', layout(0, 0)),
      ref('DCMD', metadata),
      refs('DSec', [section]),
      rows('VPts', 'VwPD'),
      ref(
        'FTxR',
        shared('FTXR', [
          ['lngs', 0xab, []],
          ['txts', 0xab, []],
        ]),
      ),
      ref(
        'Indx',
        shared('Indx', [
          refs('Tpcs'),
          refs('OrTp'),
          str('Sort', 'en-US'),
          str('Lang', 'zxx'),
          bool('InSH', true),
          bool('GpPR', true),
          bool('ExpX', false),
        ]),
      ),
      refs('DmSt'),
      ref(
        'CFSc',
        shared('csfs', [
          ['guds', 0xab, []],
          ['nams', 0xab, []],
          ['vals', 0xab, []],
        ]),
      ),
      rows('exar', 'MapV'),
      ref('ecvr', null),
      refs('cssf'),
    ],
    logic,
  )
  const selection = shared('Sele', [refs('Itms'), ref('Layr', sp[0]), bool('InRi', false)])
  const loader = shared('LoDO', [
    ['Pags', 0x87, []],
    bool('IFET', false),
    bool('TxGr', true),
    ref('FoMp', null),
    num('dpi ', -1),
    num('hdpi', -1),
    en('ClSp'),
    en('LoMo', 1),
    bool('IsPk', false),
    inline(
      'PckI',
      'PkMI',
      ['IncF', 'IncI', 'IncT', 'IncC'].map((tag) => bool(tag, true)),
    ),
    ['aids', 0xab, []],
    bool('ligh', false),
    bool('feat', false),
  ])
  return [
    ref('OVer', version()),
    ref('NVer', version()),
    ref('DocR', doc),
    ref('EdRt', sp[0]),
    ref('CSel', selection),
    ref('SlBQ', null),
    ref('CLyr', sp[0]),
    refs('Symb'),
    refs('RFll'),
    ref('DFll', defaults()),
    rows('PrPr', 'CrvD'),
    bool('32Un', false),
    str('OCIO'),
    str('OCIV'),
    ref('DFEO', ctx.png),
    refs('EXFT'),
    ref('UVCn', shared('UVCn', [num('UPPI', dpi), num('VDPI', -1)])),
    ['UntT', 1, 7],
    en('DDRF'),
    bool('EdAL', true),
    bool('ScpG', true),
    bool('CCFm', true),
    bool('PrCC', false),
    bool('PrFC', true),
    en('Intn', 1),
    bool('BPCm', true),
    bool('LGui', false),
    bool('VAll', true),
    bool('VGui', true),
    bool('VMar', true),
    bool('VBld', true),
    bool('VGrd', false),
    bool('VTxF', true),
    bool('DmC2', true),
    bool('VBlG', false),
    int('BlGT', 70),
    ['TxVO', 4, 0],
    ['TxVK', 4, 31],
    bool('ClSp', true),
    bool('VCGu', true),
    bool('FScn', false),
    bool('VPxG', true),
    bool('shpp', true),
    bool('shsp', true),
    bool('VExS', false),
    en('LMod', 1),
    en('RMod', 2),
    refs('HdOt'),
    ref('PrpC', defaults()),
    rows('SpIg', 'GStr'),
    ref('TSty', shared('TStS', [refs('Styl')], [], 2)),
    ref('LoOp', loader),
    refs('Snap'),
    ref('CurS', null),
    int('Indx', -1),
    refs('SprC'),
    int('PrfS', 15),
    bool('PrSE', false),
    bool('Rest', false),
    bool('DcSH', false),
    refs('Stat'),
    en('IRPC', 1),
    ['IRNL', 4, 26214400],
    bool('LTxF', false),
    bool('PTxS', false),
    en('PfTg'),
    ref('PfPl', null),
    ref('PDFB', null),
    ref('PgMo', shared('pmop', [bool('rfpg', true), en('mmst', 1), bool('shas', true)])),
    ref('AcMt', null),
    bool('McDm', false),
  ]
}
export function encodeDocument({ pages, dpi = 96, title = '', thumbnail, credits = '' }) {
  const escaped = String(credits).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])
  const xmp = escaped
    ? '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:description><rdf:Alt><rdf:li xml:lang="x-default">Cellfolio artwork credits\n' +
      escaped +
      '</rdf:li></rdf:Alt></dc:description></rdf:Description></rdf:RDF></x:xmpmeta>'
    : ''
  const ctx = { entries: [], originals: new Map(), png: exportSettings(), xmp, controlTiles: 0 }
  const data = encodeDrawing(drawing(pages, ctx, dpi))
  return archive({ data, entries: ctx.entries, title, thumbnail, pages: pages.length })
}

// Affinity's RGB8 pixel layers consist of independent channels tiled in 256²
// blocks. Keep straight-alpha color and build the display pyramid locally.
function reduce(width, height, pixels) {
  const w = Math.ceil(width / 2),
    h = Math.ceil(height / 2),
    out = Buffer.alloc(4 * w * h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = 4 * (w * y + x)
      let a = 0,
        r = 0,
        g = 0,
        b = 0
      for (let dy = 0; dy < 2; dy++)
        for (let dx = 0; dx < 2; dx++) {
          const k = 4 * (width * Math.min(height - 1, 2 * y + dy) + Math.min(width - 1, 2 * x + dx))
          const t = pixels[k + 3]
          a += t
          r += pixels[k] * t
          g += pixels[k + 1] * t
          b += pixels[k + 2] * t
        }
      if (a) {
        out[p] = Math.round(r / a)
        out[p + 1] = Math.round(g / a)
        out[p + 2] = Math.round(b / a)
        out[p + 3] = Math.round(a / 4)
      }
    }
  return [w, h, out]
}
// A source-backed RGB bitmap holds a whole image. Only the user's explicit
// export choice supplies original bytes. No external URL, path or bookmark.
function sourceBitmap({ width, height, original }, ctx) {
  let key = ctx.originals.get(original)
  if (!key) {
    key =
      'c/' +
      String(ctx.originals.size + 1)
        .split('')
        .reverse()
        .join('')
    const data = encodeDrawing(
      [
        bool('Link', false),
        ['Size', 4, original.length],
        ['Data', 0x2d, original],
        ref('DSrc', shared('00DS', [], [['DSrc', 0]])),
        int('TifO', 1),
      ],
      'Blck',
    )
    ctx.entries.push([key, data])
    ctx.originals.set(original, key)
  }
  return shared('DyBm', [
    en('Frmt', 0),
    int('BmpW', width),
    int('BmpH', height),
    ['Bckg', 0x33, [0x44617461, key]],
    bool('DelA', true),
    en('MipM', 4),
    int('LInf'),
    int('TInf'),
  ])
}
function tileImage({ width: w, height: h, pixels }, ctx) {
  if (
    !Number.isInteger(w) ||
    !Number.isInteger(h) ||
    w < 1 ||
    h < 1 ||
    pixels?.length !== 4 * w * h ||
    w * h > 16000000
  )
    throw Error('An image exceeds the size allowed for an Affinity layer.')
  const fields = [
    en('Frmt', 0),
    int('BmpW', w),
    int('BmpH', h),
    bool('DelA', true),
    en('MipM', 4),
    int('LInf'),
    int('TInf'),
  ]
  for (let level = 0; level < 8; level++) {
    const tw = Math.ceil(w / 256),
      th = Math.ceil(h / 256)
    for (let c = 0; c < 4; c++) {
      const state = Buffer.alloc(tw * th),
        tiles = [],
        tail = String(c + 1),
        s = String.fromCharCode(level) + tail
      for (let ty = 0; ty < th; ty++)
        for (let tx = 0; tx < tw; tx++) {
          const width = Math.min(w - tx * 256, 256),
            height = Math.min(h - ty * 256, 256),
            t = ty * tw + tx
          const block = Buffer.alloc(65536)
          let any = false,
            opaque = true
          for (let i = 0; i < height; i++) {
            let k = ((ty * 256 + i) * w + tx * 256) * 4 + c
            for (let j = 0; j < width; j++, k += 4) {
              const v = pixels[k]
              block[i * 256 + j] = v
              if (v) any = true
              if (v !== 255) opaque = false
            }
          }
          if (!any) {
            state[t] = 1
            continue
          }
          if (opaque && width === 256 && height === 256) {
            state[t] = 2
            continue
          }
          if (ctx.entries.length >= 1550)
            throw Error('Reduce the pixel resolution or export fewer image layers.')
          const name =
            'd/' +
            String(ctx.entries.length + 1)
              .split('')
              .reverse()
              .join('')
          ctx.entries.push([name, block])
          state[t] = 4
          tiles.push(
            shared('Blck', [
              !level && ['Rect', 0x17, [0, 0, width, height]],
              !level && c === 3 && ['IRct', 0x17, [0, 0, 256, 256]],
              ['Data', 0x33, [0x44617449, name]],
            ]),
          )
        }
      fields.push(
        int(level ? 'MW' + s : 'TWi' + tail, tw),
        int(level ? 'MH' + s : 'THi' + tail, th),
        refs(level ? 'MI' + s : 'Idx' + tail, tiles),
        [level ? 'MT' + s : 'Sta' + tail, 0x81, state],
      )
    }
    if (w <= 256 && h <= 256) break
    ;[w, h, pixels] = reduce(w, h, pixels)
  }
  return shared('DyBm', fields)
}

// Artistic text uses one story per baseline. A frame has a single story
// spanning paragraphs and columns. Count the terminal null in both run lists.
function typeDefaults() {
  const blank = fill(null),
    pen = line({}),
    glyph = (tag, text) => inline(tag, 'GStr', [str('Utf8', text)])
  const ep = shared('EPBt', [int('mask'), bool('ECSS', true), bool('ICls', true), str('ClsN'), str('ElmN')])
  const glyphObjects = [
    blank,
    blank,
    blank,
    blank,
    shared('OtAt', [rows('Setn', 'OTFS')]),
    shared('OpAA', [rows('Vals', 'OpAV')]),
    shared('HlkA', [ref('Data', null)]),
    ep,
  ]
  const list = shared('LisA', [
    en('Type'),
    int('Levl'),
    num('ITab'),
    glyph('BulS', '•\t'),
    inline('NumS', 'GStr', [
      rows('Mixd', 'GSSP', [
        [refs('Glys', [shared('LLGl', [int('Levl')], [['Glyp', 0]])]), str('Utf8', '.\t')],
      ]),
    ]),
    en('ResT', 3),
    int('ResL', 2147483647),
  ])
  const decor = shared('Deco', [
    rows('Deco', 'DecP', [
      [
        int('Mask'),
        ref('LinS', pen),
        ref('BruS', fill([0.93, 0.93, 0.93, 1])),
        ref('PenS', null),
        ref('Tran', blank),
        ['Indt', 0x26, zero],
        int('RLft', 2),
        int('RTop', 3),
        int('RRgt', 2),
        int('RBot'),
        bool('CmBx', true),
      ],
    ]),
  ])
  const attachments = shared('LFiA', [
    ref('IRDS', shared('00DS', [], [['DSrc', 0]])),
    str('IRFN'),
    ['Flsz', 4, 0],
    ['MfTm', 8, 0],
    str('FTyN'),
    inline('RPth', 'PthT', [str('Path')]),
    en('mdif'),
  ])
  const paragraphObjects = [
    shared('TabS', [rows('Stop', 'Stop')]),
    list,
    shared('DrCp', [bool('Enbl', false), int('Heit', 3)]),
    shared('AFAt', [
      bool('Enbl', false),
      int('MxWC', 3),
      glyph('Left', '.?!:'),
      str('SNam'),
      ref('SDlt', null),
    ]),
    decor,
    shared('TocA', [bool('Enbl', false)]),
    ep,
    attachments,
  ]
  const paragraph = ({ align, leading = 0, left = 0, right = 0, first = 0, before = 0, after = 0 }) =>
    shared(
      'PAtt',
      [
        [
          'Ints',
          0x87,
          [align, leading ? 2 : 0, 0, 0, 0, 0, 0, 0, 1, 0, 5, 2, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1],
        ],
        [
          'Doub',
          0x8a,
          [1, leading, left, right, first, before, after, 0, 0.8, 1, 1.33, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        ],
        ['Stri', 0xab, ['']],
        refs('Objs', paragraphObjects),
      ],
      [],
      3,
    )
  const paragraphs = [0, 1, 2].map((align) => paragraph({ align }))
  return { blank, pen, glyphObjects, paragraphs, paragraph }
}
function letterStyle(layer, t) {
  const settings = []
  const feature = (code, on = true) => settings.push([uint('Feat', code), int('Valu', on ? 1 : 0)])
  if (layer.capitals) feature(0x43415001)
  if (layer.smallCaps) feature(0x736d6370) // smcp
  if (layer.script === 'sups') feature(0x73757073)
  if (layer.script === 'subs') feature(0x73756273)
  if (layer.kern === false) feature(0x6b65726e, false)
  let objects = t.glyphObjects
  if (settings.length) {
    objects = objects.slice()
    objects[4] = shared('OtAt', [rows('Setn', 'OTFS', settings)])
  }
  const font = (tag, { family = '', post = '', bold = false, italic = false }) =>
    inline(tag, 'Font', [
      str('Post', post),
      str('Famy', family),
      str('Ribi', family),
      str('Wwsf'),
      int('Wegt', bold ? 700 : 400),
      bool('Ital', italic),
      int('Widh', 5),
      inline('VarP', 'Parm', [rows('Parm', 'Axis')]),
      inline('Pano', 'Pano', [['byte', 0x81, Buffer.alloc(10)]]),
    ])
  return shared(
    'GAtt',
    [
      ['Ints', 0x87, [layer.underline ? 1 : 0, layer.strike ? 1 : 0, 0, 0, 0, -1, -1, 0, 0, 0]],
      [
        'Doub',
        0x8a,
        [layer.size, 0, 0, 0, layer.tracking || 0, 0, 0, 0, 0, 0, layer.horizontal || 1, 1, 0, 0],
      ],
      ['Stri', 0xab, ['', 'zxx', '', '']],
      refs('Objs', [
        fill(layer.fill || black),
        layer.stroke ? fill(layer.stroke) : t.blank,
        layer.stroke ? line(layer) : t.pen,
        ...objects,
      ]),
      font('DFnt', layer),
      font('RFnt', {}),
    ],
    [],
    2,
  )
}
function lettering(layer, ctx) {
  const t = (ctx.text ||= typeDefaults())
  const { text, align = 0, size, width } = layer
  const n = Array.from(text).length,
    start = (-align * width) / 2,
    ascent = size * 0.75
  const layout = layer.frame
  const bounds = layout?.bounds || [start, -ascent, start + width, 0]
  const run = (i, item) => [int('Indx', i), ref('Item', item)]
  let end = 0
  const runs = (layer.runs || [layer]).map((r) =>
    run((end += Array.from(r.text).length), letterStyle(r, t)),
  )
  const finalStyle = layout ? layer.runs.at(-1) : { ...layer, stroke: null, fill: black, size: 1 }
  runs.push(run(n + 1, letterStyle(finalStyle, t)))
  const paraRuns = layout
    ? layout.paragraphs.map((p) => run(p.end, t.paragraph(p)))
    : [run(n + 1, t.paragraphs[align])]
  if (end !== n || (layout && layout.paragraphs.at(-1).end !== n + 1))
    throw Error('A text run does not match its story.')
  const block = shared(
    'StBl',
    [
      inline('Glyp', 'GStr', [str('Utf8', text + '\0')]),
      inline('GAtt', 'GlAS', [rows('Runs', 'GlAR', runs)]),
      inline('PAtt', 'PaAS', [rows('Runs', 'PaAR', paraRuns)]),
    ],
    [],
    2,
  )
  const baseline = layout?.baseline
  const pathData = baseline ? curveData([baseline.path]) : null
  const pathRecord = (tag) => inline(tag, 'PCvD', [['Data', 0x30, pathData]])
  const frame = baseline
    ? shared(
        'PaFr',
        [
          ['FrmB', 0x26, bounds],
          pathRecord('PCrv'),
          ['Revr', 0xa9, [!!baseline.reverse, !baseline.reverse]],
          ['Strt', 0x8a, [baseline.start, 0]],
          ['Ends', 0x8a, [baseline.end, 1]],
          ['Advc', 0x8a, [0, 0]],
          int('Frst', 0),
        ],
        ['Fram'],
      )
    : layout
      ? shared(
          'CoFr',
          [
            ['FrmB', 0x26, bounds],
            ['ColW', 0x8a, layout.widths],
            ['GutW', 0x8a, layout.gutters],
            bool('BalC', false),
          ],
          ['Fram'],
        )
      : shared('ArFr', [['FrmB', 0x26, bounds], en('ArtA', align), num('ArtV', ascent)], ['Fram'])
  const item = layout
    ? shared(baseline ? 'CPTx' : layout.ellipse ? 'TxtS' : 'TxtF', [], node, 2)
    : shared('TxtA', [], node)
  item.fields = [
    ref('StSt', shared('Stry', [refs('Blok', [block])], [], 3)),
    ref('TxtH', frame),
    bool('IgTW', !layout),
    bool('IgBG', false),
    ...base(layer),
    ref('Opts', null),
    ref('phrp', null),
    uint('BFCr'),
    refs('BFFl', [t.blank]),
    uint('LICr'),
    refs('LILn', [t.pen]),
    refs('LIFl', [t.blank]),
    num('CnOf'),
    num('CnML', 4),
    int('CnJn', 2),
    int('CnCp'),
    int('CnFm'),
    bool('CnCl', false),
    en('ComO'),
    ref('Flow', shared('TxFl', [refs('Nods', [item]), bool('HOvr', false)])),
    !layout && ['bbox', 0x26, bounds],
    ...(baseline ? [pathRecord('Crvs'), ['CvsB', 0x26, bounds], en('CvWi')] : []),
    ...(layout?.ellipse ? [ref('Shpe', shared('ShpE', [], [['Shpe', 0]])), ['ShpB', 0x26, bounds]] : []),
  ]
  return item
}
