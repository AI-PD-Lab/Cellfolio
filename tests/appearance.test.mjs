import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DOMParser } from '@xmldom/xmldom'
import { Resvg } from '@resvg/resvg-js'
import { unzipSync, strFromU8 } from 'fflate'
import { engine as E, Appearance as A } from '../scripts/common.mjs'

const source = {
  name: 'Ink',
  w: 480,
  h: 320,
  things: [
    {
      kind: 'rect',
      id: 'a',
      x: 60,
      y: 40,
      w: 360,
      h: 190,
      radius: 14,
      color: '#6e4ec4',
      stroke: '#214576',
      weight: 4,
    },
    { kind: 'ellipse', id: 'b', x: 75, y: 90, w: 180, h: 92, rot: 30, color: '#197568' },
    { kind: 'text', id: 't', text: 'Surface', color: '#254466', fs: 29, x: 34, y: 256, w: 180, h: 40 },
  ],
}
const base = E.validate(source)
const act = (action, settings = {}, ids = ['a']) => ({
  op: 'appearance',
  ids,
  options: { action, ...settings },
})
const change = (d, ...commands) => E.author.edit(d, commands).doc
const ink = (d, i = 0) => d.things[i].appearance
const stack = (...values) => ({ paints: values })
const set = (values) => act('set', { values })
const colors = async (d) => {
  const svg = await E.graphics().svg(d, true)
  const pic = new Resvg(svg).render()
  const p = pic.pixels
  return (x, y) => [...p.slice((y * pic.width + x) * 4, (y * pic.width + x) * 4 + 4)]
}
test('Ordered paints and links to the toolbar are editable without altering a duplicate', () => {
  const first = change(
    base,
    act('duplicate', { section: 'paints', index: 0 }),
    act('update', { section: 'paints', index: 0, values: { color: '#5596aa', type: 'linear' } }),
    act('update', { section: 'paints', index: 2, values: { width: 11, color: '#123456' } }),
  )
  assert.equal(first.things[0].color, '#5596aa')
  assert.equal(first.things[0].weight, 11)
  assert.equal(ink(first).paints[0].stops[0][1], '#5596aa')
  assert.equal(ink(first).paints[1].color, '#6e4ec4')
  assert.ok(!ink(first).paints[1].primary)
  assert.equal(ink(first).paints[2].width, 11)
  assert.equal(ink(first).paints[2].color, '#123456')
  const next = change(
    first,
    act('move', { section: 'paints', index: 1, to: 0 }),
    act('remove', { section: 'paints', index: 2 }),
  )
  assert.equal(ink(next).paints[0].type, 'solid')
  assert.equal(ink(next).paints[1].type, 'linear')
  assert.equal(ink(first).paints.length, 3)
  assert.deepEqual(E.validate(next), next)
  assert.deepEqual(base, E.validate(source))
  assert.equal(ink(change(next, act('clear', { section: 'paints' }))), undefined)
})
test('Stack positions, inner and outer outlines, color stops, masks and hidden paints affect rendered pixels', async () => {
  const draw = (s) => colors(change({ ...base, things: [base.things[0]] }, set(s)))
  const fill = { kind: 'fill', color: '#e63621' },
    line = { kind: 'stroke', color: '#0099cc', width: 10 }
  const outside = await draw(stack(fill, { ...line, side: 'outside' }))
  assert.deepEqual(outside(62, 150), [230, 54, 33, 255])
  assert.deepEqual(outside(53, 150), [0, 153, 204, 255])
  const inside = await draw(stack(fill, { ...line, side: 'inside' }))
  assert.deepEqual(inside(62, 150), [0, 153, 204, 255])
  assert.equal(inside(53, 150)[3], 0)
  const mask = await draw({ ...stack(fill), masks: [{ kind: 'linear', end: [1, 0.5] }] })
  assert.ok(mask(88, 146)[3] > mask(334, 146)[3])
  const off = await draw(stack({ ...fill, hidden: true }))
  assert.equal(off(150, 148)[3], 0)
  const blank = await draw(stack())
  assert.equal(blank(150, 148)[3], 0)
})
test('Masks snapshot the top shape in the coordinate system of each target and preserve hidden source geometry', async () => {
  const original = structuredClone(base)
  original.things[0].rot = -12
  const { doc, selection } = E.author.edit(original, [
    act('shapeMask', { from: 'b', hideSource: true }, ['a', 'b']),
  ])
  assert.deepEqual(selection, ['a'])
  assert.equal(doc.things[1].hidden, true)
  assert.equal(ink(doc).masks[0].kind, 'path')
  assert.deepEqual(doc.things[1], { ...base.things[1], hidden: true })
  const pixels = await colors(doc)
  assert.deepEqual(pixels(160, 134), [110, 78, 196, 255])
  assert.equal(pixels(308, 134)[3], 0)
  assert.equal(pixels(217, 107)[3], 0)
  assert.equal(pixels(216, 169)[3], 255)
  const inv = change(doc, act('update', { section: 'masks', index: 0, values: { invert: true } }))
  assert.equal((await colors(inv))(160, 134)[3], 0)
  assert.throws(() => change(original, act('shapeMask', { from: 't' }, ['a'])))
  assert.throws(() => change(original, act('shapeMask', { from: 'a' }, ['a'])))
})
test('MCP appearance guide covers every effect and paint. Rendered SVG has distinct definitions and remains editable.', async () => {
  const guide = E.author.description('appearance')
  assert.deepEqual(
    guide.effects.map((v) => v.kind),
    Object.keys(A.effects),
  )
  assert.deepEqual(guide.paintTypes, A.paints)
  let seq = 0
  const doc = E.validate({
    ...base,
    things: [
      ...guide.effects.map((e) => ({ effects: [e] })),
      ...guide.masks.map((m) => ({ masks: [m] })),
      ...A.paints.map((type) => stack({ ...guide.gradient, type }, { ...guide.pattern, type })),
    ].map((appearance) => ({ ...base.things[0], id: 'v' + seq++, appearance })),
  })
  const svg = await E.graphics().svg(doc)
  const xml = new DOMParser({
    onError: (_, s) => {
      throw Error(s)
    },
  }).parseFromString(svg, 'image/svg+xml')
  const names = Array.from(xml.getElementsByTagName('*'))
    .filter((e) => e.hasAttribute('id'))
    .map((e) => e.getAttribute('id'))
  assert.equal(names.length, new Set(names).size)
  assert.equal(guide.masks.filter((m) => m.kind === 'live').length, 1)
  assert.equal(xml.getElementsByTagName('filter').length, guide.effects.length + 1)
  assert.ok(names.length > 24)
  assert.ok((await E.graphics().png(doc, { width: 480 })).bytes.length > 100)
  assert.deepEqual(E.validate(JSON.parse(JSON.stringify(doc))), doc)
})
test('Simple gradient stacks retain vectors at press. Complex stacks use a single layer fallback in PDF and PPTX.', async () => {
  const doc = change(
    base,
    set(stack(A.guide().gradient)),
    act('add', { section: 'effects', values: { kind: 'bevel', opacity: 0.8 } }, ['b']),
  )
  const pdf = await E.press().publish(doc, { format: 'pdf' })
  assert.equal(pdf.report.rasterLayers, 1)
  assert.equal(pdf.report.rasterPages, 0)
  const slides = await E.press().publish(doc, { format: 'pptx' })
  assert.equal(slides.report.rasterLayers, 1)
  assert.equal(slides.report.editable, 1)
  const files = unzipSync(slides.data)
  const vector = Object.keys(files).find((k) => /ppt\/media\/.*\.svg$/.test(k))
  assert.match(strFromU8(files[vector]), /linearGradient/)
})
test('Invalid colors, duplicate primary links, malformed masks, bogus filters and oversized stacks abort the whole edit', () => {
  for (const bad of [
    stack({ kind: 'fill', color: 'url(bad)' }),
    stack({ kind: 'fill', primary: true }, { kind: 'fill', primary: true }),
    stack({
      ...A.guide().gradient,
      stops: [
        [1, '#ffffff'],
        [0, '#000000'],
      ],
    }),
    { effects: [{ kind: 'color', color: '#000000', source: 'outside' }] },
    { effects: [{ kind: 'blur', blur: Infinity }] },
    { effects: Array(17).fill({ kind: 'shadow' }) },
    { masks: [{ kind: 'path', d: 'M0 0" onclick="x' }] },
    { masks: [{ kind: 'path', d: 'M0 0L1 1Z', matrix: [1, 0, 0, 1, 0, '4'] }] },
  ])
    assert.throws(() =>
      change(base, act('add', { section: 'effects', values: { kind: 'outline' } }), set(bad)),
    )
  assert.throws(() => change(base, act('add', { section: 'paints', values: { kind: 'fill' } }, ['t'])))
  assert.equal(ink(base), undefined)
})

test('Image masks keep the original pixels, support luminance, alpha and inversion, and reject links', async () => {
  const layer = { ...base, things: [base.things[0]] }
  const src =
    'data:image/png;base64,' +
    new Resvg(
      '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100"><rect width="100" height="100" fill="white"/><rect x="100" width="100" height="100" fill="black"/></svg>',
    )
      .render()
      .asPng()
      .toString('base64')
  const mask = { kind: 'image', src }
  const setMask = (options) => change(layer, set({ masks: [{ ...mask, ...options }] }))
  const get = async (options) => {
    const after = setMask(options)
    assert.deepEqual(E.validate(after), after)
    assert.equal(ink(after).masks[0].src, src)
    const rgba = await colors(after)
    return [115, 240, 350].map((x) => rgba(x, 146)[3])
  }
  assert.deepEqual(await get({}), [255, 0, 0])
  assert.deepEqual(await get({ invert: true }), [0, 255, 255])
  assert.deepEqual(await get({ alpha: true }), [255, 255, 0])
  assert.deepEqual(await get({ alpha: true, invert: true }), [0, 0, 255])
  assert.deepEqual(await get({ matrix: [-1, 0, 0, 1, 1, 0] }), [0, 0, 255])
  for (const src of [
    'https://example.com/image.jpg',
    'file:///file',
    'data:image/svg+xml;base64,YQ==',
    'data:image/png;base64,YQ=="',
  ])
    assert.throws(() => setMask({ src }))
})

test('Blended overlays preserve coverage and lighting can have its own strength', async () => {
  const subject = E.validate({
    ...source,
    things: [{ ...source.things[0], color: '#80c040', opacity: 0.5 }],
  })
  const tint = (blend) => change(subject, set({ effects: [{ kind: 'color', color: '#808080', blend }] }))
  const pixel = await colors(tint('multiply'))
  const solid = await colors(tint('normal'))
  const original = await colors(subject)
  assert.deepEqual(pixel(5, 5), original(5, 5))
  assert.ok(pixel(108, 105)[0] < solid(108, 105)[0])
  assert.ok(pixel(108, 105)[1] < original(108, 105)[1])
  assert.equal(pixel(108, 105)[3], original(108, 105)[3])
  assert.throws(() => tint('nonsense'))
  assert.throws(() => A.effect({ kind: 'emboss', lightOpacity: -0.1 }))
  const light = change(subject, set({ effects: [{ kind: 'bevel', opacity: 0, lightOpacity: 0.9 }] }))
  const svg = await E.graphics().svg(light, true)
  assert.match(svg, /flood-opacity="0.9"/)
  assert.equal(ink(E.validate(light)).effects[0].opacity, 0)
})

test('Editable mask operators combine coverage in order, keep independent strength and skip hidden entries', async () => {
  const layer = { ...base, things: [base.things[0]] }
  const first = { kind: 'rect', w: 0.55 }
  const next = { kind: 'rect', x: 0.3, w: 0.5 }
  const expected = {
    intersect: [0, 1, 0, 0],
    add: [1, 1, 1, 0],
    subtract: [1, 0, 0, 0],
    xor: [1, 0, 1, 0],
    replace: [0, 1, 1, 0],
  }
  const check = async (masks, wanted) => {
    const d = change(layer, set({ masks }))
    assert.deepEqual(E.validate(d), d)
    const at = await colors(d)
    for (const [i, x] of [130, 211, 301, 399].entries())
      assert.ok(
        Math.abs(at(x, 139)[3] - 255 * wanted[i]) < 3,
        JSON.stringify({ masks, x, value: at(x, 139), wanted }),
      )
  }
  for (const [combine, values] of Object.entries(expected)) {
    await check([first, { ...next, combine }], values)
    await check(
      [first, { ...next, combine, opacity: 0.5 }],
      values.map((v, i) => (v + Number(i < 2)) / 2),
    )
    await check([first, { ...next, combine, hidden: true }], [1, 1, 0, 0])
    await check(
      [
        { ...first, hidden: true },
        { ...next, combine },
      ],
      [0, 1, 1, 0],
    )
  }
  await check(
    [
      first,
      { ...next, combine: 'xor' },
      { kind: 'rect', x: 0.1, w: 0.85, combine: 'subtract', opacity: 0.25 },
    ],
    [0.75, 0, 0.75, 0],
  )
  await check([first, { ...next, combine: 'subtract', invert: true }], [0, 1, 0, 0])
  await check([first, { ...next, combine: 'add' }, { ...first, invert: true }], [0, 0, 1, 0])
  await check([], [1, 1, 1, 1])
  assert.throws(() => change(layer, set({ masks: [{ ...first, combine: 'skip' }] })))
})
