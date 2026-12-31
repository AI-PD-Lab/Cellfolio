import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Resvg } from '@resvg/resvg-js'
import { engine as E, Appearance as A } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'

const T = A.adjustments
const subject = (effects = [], extra = {}) =>
  E.validate({
    name: 'Tone',
    w: 320,
    h: 300,
    things: [
      {
        id: 'a',
        kind: 'rect',
        x: 10,
        y: 15,
        w: 260,
        h: 234,
        color: '#4080c0',
        ...(effects.length ? { appearance: { effects } } : {}),
        ...extra,
      },
    ],
  })
const render = async (e, extra = {}) => {
  const svg = await E.graphics().svg(subject(Array.isArray(e) ? e : [e], extra), true)
  const { pixels, width } = new Resvg(svg).render()
  const at = (x, y) => Array.from(pixels.slice((y * width + x) * 4, (y * width + x) * 4 + 4))
  assert.deepEqual(at(1, 1), [0, 0, 0, 0])
  return at(130, 100)
}
const close = (v, target, tol = 2) => {
  assert.equal(v.length, target.length)
  v.forEach((n, i) => assert.ok(Math.abs(n - target[i]) <= tol, String(v) + ' vs ' + target))
}
test('Curves interpolate irregular knots without ringing, including flats, turns and endpoints', () => {
  const data = [
    [0.02, 0.08],
    [0.077, 0.4],
    [0.078, 0.4],
    [0.28, 0.8],
    [0.8, 0.6],
    [0.98, 0.93],
  ]
  for (const mode of ['smooth', 'linear']) {
    const f = T.curve(data, mode)
    for (const [x, y] of data) assert.ok(Math.abs(f(x) - y) < 1e-10)
    assert.equal(f(0), 0.08)
    assert.equal(f(1), 0.93)
    for (let i = 1; i < data.length; i++) {
      const [x0, y0] = data[i - 1],
        [x1, y1] = data[i]
      for (let j = 0; j <= 100; j++) {
        const value = f(x0 + ((x1 - x0) * j) / 100)
        assert.ok(value >= Math.min(y0, y1) - 1e-9 && value <= Math.max(y0, y1) + 1e-9)
      }
    }
  }
  assert.equal(
    T.curve(
      [
        [0, 1],
        [1, 0],
      ],
      'linear',
    )(0.75),
    0.25,
  )
  assert.equal(T.levels([0.1, 0.9, 2, 1, 0])(0.3), 0.5)
})
test('Display corrections transform native SVG color channels in order without changing coverage', async () => {
  for (const kind of ['brightnessContrast', 'curves', 'levels', 'exposure', 'balance', 'mixer']) {
    close(await render({ kind }), [64, 128, 192, 255])
  }
  close(await render({ kind: 'exposure', gamma: 2 }), [128, 181, 221, 255])
  close(await render({ kind: 'brightnessContrast', contrast: 0, brightness: 0.25 }), [191, 191, 191, 255])
  close(
    await render({
      kind: 'mixer',
      matrix: [
        [0, 0, 1, 0],
        [1, 0, 0, 0],
        [0, 1, 0, 0],
      ],
    }),
    [192, 64, 128, 255],
  )
  close(await render({ kind: 'monochrome', weights: [1, 0, 0] }), [64, 64, 64, 255])
  close(await render({ kind: 'invert', opacity: 0.5 }), [128, 128, 128, 255])
  close(await render({ kind: 'posterize', steps: 2 }), [0, 255, 255, 255])
  close(await render({ kind: 'threshold', cutoff: 0.42 }), [255, 255, 255, 255])
  close(await render({ kind: 'threshold', cutoff: 0.5 }), [0, 0, 0, 255])
  close(await render({ kind: 'recolor', saturation: 0 }), [128, 128, 128, 255])
  close(
    await render({
      kind: 'gradientMap',
      map: [
        [0, '#000000'],
        [1, '#ff0000'],
      ],
    }),
    [119, 0, 0, 255],
  )
  close(
    await render({
      kind: 'balance',
      tones: [
        [0, 0, 0],
        [0, 0.1, 0],
        [0, 0, 0],
      ],
    }),
    [64, 153, 192, 255],
  )
  close(
    await render({ kind: 'levels', channels: { rgb: [0, 1, 1, 1, 0], red: [0, 1, 1, 0, 0.5] } }),
    [96, 127, 63, 255],
  )
  close(
    await render({
      kind: 'curves',
      channels: {
        rgb: [
          [0, 1],
          [1, 0],
        ],
        red: [
          [0, 0],
          [1, 0.5],
        ],
      },
    }),
    [96, 127, 63, 255],
  )
  close(await render([{ kind: 'invert' }, { kind: 'exposure', stopsEV: -1 }]), [95, 63, 31, 255])
  close(await render({ kind: 'invert' }, { opacity: 0.4 }), [76, 51, 25, 102])
})
test('Allow only finite correction values and strictly ordered curve inputs', () => {
  const invalid = [
    { kind: 'levels', channels: { alpha: [0, 1, 1, 0, 1] } },
    { kind: 'levels', channels: { rgb: [0.7, 0.1, 2, 0, 1] } },
    { kind: 'levels', channels: { rgb: [0, 1, 0, 0, 1] } },
    {
      kind: 'curves',
      channels: {
        green: [
          [0, 0],
          [0, 0.5],
        ],
      },
    },
    {
      kind: 'curves',
      channels: {
        red: [
          [0, 0],
          [1, 1.1],
        ],
      },
    },
    { kind: 'curves', channels: { blue: Array(34).fill([0, 1]) } },
    { kind: 'posterize', steps: 2.1 },
    { kind: 'threshold', cutoff: NaN },
    { kind: 'exposure', offset: -3 },
    { kind: 'recolor', hue: Infinity },
    { kind: 'mixer', matrix: [[1, 0, 0]] },
    {
      kind: 'balance',
      tones: [
        [0, 0, 0],
        [1, 1, 2],
        [0, 0, 0],
      ],
    },
    { kind: 'monochrome', weights: [0, 0, '1'] },
    { kind: 'invert', href: 'x' },
    {
      kind: 'gradientMap',
      map: [
        [0.9, '#001122'],
        [0.2, '#113355'],
      ],
    },
    { kind: 'gradientMap', space: 'oops' },
    {
      kind: 'gradientMap',
      map: [
        [0, '#112233'],
        [1, 'url(x)'],
      ],
    },
  ]
  for (const e of invalid) assert.throws(() => A.effect(e), e.kind)
})
test('Alpha-weighted histograms unpremultiply values and handle empty, constant and clipped channels', () => {
  const pixels = Uint8Array.of(0, 0, 0, 0, 32, 64, 96, 128, 255, 255, 255, 255)
  const c = T.distribution(pixels, true)
  assert.ok(c.red[64] > 0.5 && c.blue[191] > 0.5)
  assert.equal(c.green[0], 0)
  assert.equal(T.extent(c.red).white, 255)
  assert.equal(T.extent(new Uint32Array(256)), null)
  const a = new Uint32Array(256)
  a[72] = 2000
  assert.equal(T.extent(a).levels, null)
  a[1] = 1
  a[220] = 2000
  a[255] = 1
  assert.deepEqual(T.extent(a, 0.005).levels, [72 / 255, 220 / 255, 1, 0, 1])
  assert.throws(() => T.extent(a, 0.9))
  const f = T.sampleFrame(subject().things[0], { x: 0, y: 0, w: 1, h: 600000 })
  assert.equal(f.height, 480)
  assert.ok(f.h / f.w <= 480)
})
test('MCP can inspect intermediate colors, use a levels suggestion and leave embedded masks private', async () => {
  const store = new Map()
  const run = service(
    E,
    {
      write(r) {
        store.set(r.id, structuredClone(r))
      },
      read(k) {
        return structuredClone(store.get(k))
      },
    },
    'cellfolio://studio',
  ).execute
  const src =
    'data:image/png;base64,' +
    new Resvg(
      '<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180"><rect width="180" height="180" fill="white"/></svg>',
    )
      .render()
      .asPng()
      .toString('base64')
  const project = subject([], {
    appearance: {
      effects: [{ kind: 'invert' }],
      masks: [{ kind: 'image', src }],
      paints: [
        {
          kind: 'fill',
          type: 'linear',
          stops: [
            [0, '#402040'],
            [1, '#4090f0'],
          ],
        },
      ],
    },
  })
  const { id } = await run('import_figure', { project })
  const inspect = (extra = {}) =>
    run('inspect_figure', { id, detail: 'objects', histogram: { layer: 'a', trim: 0.01, ...extra } })
  const input = await inspect({ before: 0, bins: true })
  const after = await inspect()
  assert.ok(!JSON.stringify(input).includes('base64'))
  assert.deepEqual(input.objects[0].appearance.masks[0].pixels, [180, 180])
  assert.equal(input.histogram.channels.rgb.bins.length, 256)
  assert.equal(input.histogram.channels.red.median, 64)
  assert.ok(Math.abs(after.histogram.channels.red.median - 191) <= 2)
  assert.equal(after.histogram.channels.rgb.bins, undefined)
  const levels = after.histogram.channels.green.levels
  assert.ok(levels[0] > 0.3 && levels[1] < 0.95)
  const revised = await run('edit_figure', {
    id,
    commands: [
      {
        op: 'appearance',
        ids: ['a'],
        options: {
          action: 'add',
          section: 'effects',
          values: { kind: 'levels', channels: { green: levels } },
        },
      },
    ],
  })
  assert.deepEqual(store.get(revised.id).doc.things[0].appearance.effects[1].channels.green, levels)
  assert.equal(store.get(id).doc.things[0].appearance.masks[0].src, src)
  await assert.rejects(inspect({ before: 2 }))
  await assert.rejects(inspect({ trim: 0.25 }))
})

test('Natural interpolation follows the solved cubic and agrees at the end knots', () => {
  const points = [
    [0, 0],
    [0.25, 0.15],
    [0.75, 0.85],
    [1, 1],
  ]
  close(T.secondDerivatives(points), [0, 4.8, -4.8, 0], 1e-9)
  const f = T.curve(points, 'natural')
  assert.ok(Math.abs(f(0.5) - 0.5) < 1e-6)
  assert.deepEqual([f(0), f(1)], [0, 1])
})
test('Six hue ranges preserve neutrals and isolate changes to a chosen color', async () => {
  const selective = A.effect({ kind: 'selective' })
  selective.ranges[0] = [0, -0.8, 0, 0]
  close(await render(selective, { color: '#ff0000' }), [255, 204, 0, 255])
  close(await render(selective, { color: '#00ff00' }), [0, 255, 0, 255])
  close(await render({ kind: 'hsl', hue: 90 }, { color: '#ff0000' }), [128, 255, 0, 255])
  close(await render({ kind: 'hsl', hue: -40 }, { color: '#ff0000' }), [255, 0, 170, 255])
  close(
    await render({ kind: 'grayMix', grays: [1, 0, 0, 0, 0, 0] }, { color: '#ff0000' }),
    [255, 255, 255, 255],
  )
  close(
    await render({ kind: 'grayMix', grays: [1, 0, 0, 0, 0, 0] }, { color: '#808080' }),
    [128, 128, 128, 255],
  )
  assert.throws(() => A.effect({ kind: 'selective', ranges: [[0, 1, 1, 0]] }))
  assert.throws(() => A.effect({ kind: 'grayMix', grays: [1, 2, 1, -1, 1, 12] }))
})

test('An effect can target a color, tonal band, alpha or fine edges and keep unselected pixels unchanged', async () => {
  const gate = (range, extra = {}, opacity = 1) => render({ kind: 'invert', range, opacity }, extra)
  const normal = [64, 128, 192, 255],
    reversed = [191, 127, 63, 255]
  for (const channel of ['luminance', 'green', 'chroma'])
    close(await gate({ channel, low: 0.44, high: 0.56 }), reversed)
  for (const channel of ['blue', 'red', 'alpha'])
    close(await gate({ channel, low: 0.44, high: 0.56 }), normal)
  close(await gate({ channel: 'luminance', low: 0.7, invert: true }), reversed)
  close(await gate({ channel: 'red', low: 0.5, soft: 0.5 }), [128, 128, 128, 255], 3)
  close(await gate({ channel: 'red', low: 0.5, soft: 0.5 }, {}, 0.5), [96, 128, 160, 255], 3)
  const half = {
    appearance: {
      paints: [{ kind: 'fill', opacity: 0.5, color: '#4080c0' }],
      effects: [{ kind: 'invert', range: { channel: 'alpha', low: 0.4, high: 0.6 } }],
    },
  }
  close(await render([], half), [96, 64, 32, 128], 3)
  const earlier = { kind: 'invert' }
  const filter = { kind: 'invert', range: { channel: 'red', low: 0.6 } }
  close(await render([earlier, filter]), normal)
  close(await render([earlier, { ...filter, range: { ...filter.range, source: 'original' } }]), reversed)
  close(await gate({ channel: 'detail', low: 0.1, blur: 6 }), normal)
  const bar = {
    kind: 'fill',
    type: 'linear',
    end: [1, 0.5],
    stops: [
      [0, '#000000'],
      [0.46, '#000000'],
      [0.461, '#ffffff'],
      [1, '#ffffff'],
    ],
  }
  const area = await render([], {
    appearance: {
      paints: [bar],
      effects: [{ kind: 'invert', range: { channel: 'detail', blur: 10, low: 0.12 } }],
    },
  })
  assert.ok(area[0] < 10, area.join())
  for (const range of [
    { low: 0.8, high: 0.3 },
    { channel: 'hue', center: 370 },
    { source: 'page' },
    { channel: 'detail', blur: 500 },
    { channel: 'red', soft: -1 },
    { channel: 'hue', radius: 181 },
    { channel: 'hue', minimum: 2 },
    { channel: 'blue', center: 5 },
    'all',
    [],
  ])
    assert.throws(() => A.effect({ kind: 'invert', range }))
  const first = subject([{ kind: 'curves', range: A.range.presets.shadows }])
  const next = E.author.edit(first, [
    {
      op: 'appearance',
      ids: ['a'],
      options: { action: 'update', section: 'effects', index: 0, values: { range: null } },
    },
  ]).doc
  assert.deepEqual(next, subject([{ kind: 'curves' }]))
  assert.deepEqual(first, E.validate(first))
})
test('Hue selection follows both directions around red, ignores neutral colors and supports inversion', async () => {
  const colors = [
    '#ff0000',
    '#ff8800',
    '#ffff00',
    '#88ff00',
    '#00ff00',
    '#00ff88',
    '#00ffff',
    '#0088ff',
    '#0000ff',
    '#8800ff',
    '#ff00ff',
    '#ff0088',
    '#efefef',
    '#808080',
    '#000000',
    '#4080c0',
    '#ca86ae',
  ]
  const layer = subject().things[0]
  for (const center of [0, 74, 150, 210, 302, 355]) {
    const range = { channel: 'hue', center, radius: 36, soft: 14, minimum: 0.05, invert: center === 150 }
    const doc = E.validate({
      ...subject(),
      w: 400,
      things: colors.map((color, i) => ({
        ...layer,
        id: 's' + i,
        x: 10 + i * 20,
        w: 20,
        color,
        weight: 0,
        appearance: { effects: [{ kind: 'invert', range }] },
      })),
    })
    const p = new Resvg(await E.graphics().svg(doc, true)).render()
    const pixels = p.pixels
    for (const [i, c] of colors.entries()) {
      const src = c
        .slice(1)
        .match(/../g)
        .map((x) => parseInt(x, 16))
      const { hue, chroma } = A.range.fromRGB(...src.map((x) => x / 255), 1)
      const delta = Math.abs(center - hue)
      const a = A.range.value(range, Math.min(delta, 360 - delta) / 180, chroma)
      const offset = (p.width * 100 + i * 20 + 20) * 4
      close(
        [...pixels.slice(offset, offset + 3)],
        src.map((x) => x + (255 - 2 * x) * a),
        12,
      )
    }
  }
})

test('Exposure can use an input transfer gamma and edge-preserving blur keeps alpha unchanged', async () => {
  close(await render({ kind: 'exposure', workingGamma: 2, stopsEV: 2 }), [128, 255, 255, 255])
  const graphic = E.graphics()
  const frame = async (effects) => graphic.pixels(subject(effects, { opacity: 0.65 }), 320, true)
  const base = await frame([])
  const sharp = await frame([{ kind: 'blur', blur: 11, preserveAlpha: true }])
  const soft = await frame([{ kind: 'blur', blur: 11 }])
  let count = 0
  for (let i = 3; i < base.pixels.length; i += 4) {
    assert.equal(base.pixels[i], sharp.pixels[i])
    if (soft.pixels[i] !== base.pixels[i]) count++
  }
  assert.ok(count > 1000)
  assert.throws(() => A.effect({ kind: 'exposure', workingGamma: 0 }))
  assert.throws(() => A.effect({ kind: 'shadow', preserveAlpha: true }))
  assert.throws(() => A.effect({ kind: 'blur', preserveAlpha: 'yes' }))
})
