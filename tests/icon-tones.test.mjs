import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E, catalog, sourceSvg } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
const A = E.author,
  I = A.IconTones,
  C = A.ColorBook,
  P = A.ColorStyle
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
const cell = { kind: 'icon', key: 'b357', id: 'cell', x: 10, y: 15, w: 240, h: 230 }
const page = (o = cell) => E.validate({ name: 'Color series', w: 620, h: 360, things: [o] })
const base = E.paletteSource(cell.key)
const m = I.model(base, cell.key)
const run = (options, o = cell) =>
  A.edit(page(o), [{ op: 'iconColors', ids: ['cell'], options }]).doc.things[0]
const family = { action: 'family', anchor: '#CCA6BD', to: '#7673D8' }
test('The cell combines related highlights, ink and shadow without inferring anatomy for unfamiliar drawings', () => {
  assert.equal(m.total, 10)
  assert.deepEqual(
    m.families.map((f) => [f.title, f.colors.length]),
    [
      ['Cytoplasm', 4],
      ['Nucleus', 4],
      ['Outlines', 1],
      ['Glint', 1],
    ],
  )
  assert.equal(I.structure('b357', 12), null)
  assert.equal(I.structure('no', 11), null)
  const combined = I.model(
    '<svg><rect fill="maroon"/><path style="fill:aqua;stroke:navy"/><rect fill="olive"/><path fill="silver"/></svg>',
  )
  assert.equal(combined.total, 5)
  assert.ok(combined.families.every((f) => !['Cytoplasm', 'Nucleus'].includes(f.title)))
})
test('Base colors retain shade order and can be flattened, changed singly and reset', () => {
  const edited = run(family)
  const f = m.families[1]
  assert.equal(Object.keys(edited.inkMap).length, 4)
  assert.equal(edited.inkMap[f.anchor], family.to)
  const light = f.colors.map((c) => C.lch(edited.inkMap[c])[0])
  assert.ok(light.every((v, i) => !i || v < light[i - 1]))
  assert.equal(new Set(Object.values(run({ ...family, depth: 0 }).inkMap)).size, 1)
  assert.equal(run({ ...family, strength: 0 }, edited).inkMap, undefined)
  const custom = run({ action: 'swatch', anchor: '#E3D5DE', to: '#ffd' }, edited)
  assert.equal(custom.inkMap[f.anchor], family.to)
  assert.equal(custom.inkMap['#E3D5DE'], '#FFFFDD')
  const theme = run({ preset: 'lagoon' }, custom)
  assert.equal(theme.inkMap['#FFFFFF'], undefined)
  const cleared = run({ action: 'reset', anchor: '#BA94AA' }, theme)
  assert.equal(cleared.inkMap[f.anchor], undefined)
  assert.equal(cleared.inkMap['#ABD4EB'], theme.inkMap['#ABD4EB'])
  assert.equal(run({ action: 'reset' }, theme).inkMap, undefined)
})
test('Palettes can cycle with an offset or include neutral colors. All changes remain on the instance.', () => {
  const o = { ...cell, parts: { 0: { fill: '#ABCDEF', opacity: 0.8 }, 1: { hidden: true } } }
  for (const p of I.presets) {
    const changed = run({ preset: p.id, offset: -1, includeNeutrals: true }, o)
    assert.equal(changed.inkMap['#ABD4EB'], p.colors.at(-1))
    assert.equal(changed.inkMap['#CCA6BD'], p.colors[0])
    assert.equal(changed.inkMap['#585759'], p.colors[1])
    assert.deepEqual(changed.parts, o.parts)
    assert.deepEqual(E.validate(page(changed)).things[0], changed)
  }
  assert.equal(E.paletteSource(cell.key), base)
  assert.equal(o.inkMap, undefined)
  const transformed = run({ colors: ['#AA0112', '#E7DDAC'], offset: 1 })
  assert.equal(transformed.inkMap['#ABD4EB'], '#E7DDAC')
})
test('Original alpha and gradients survive replacements without touching reference IDs and text', () => {
  const svg =
    '<svg><defs><linearGradient id="aabbcc"><stop stop-color="#abc7"/><stop stop-color="rgba(170,187,204,0.5)"/></linearGradient></defs><path fill="url(#aabbcc)"/><text>#abc</text></svg>'
  const plan = I.model(svg)
  const result = P.sourcePaints(svg, I.change(plan, {}, { action: 'swatch', anchor: '#abc', to: '#baa' }))
  assert.ok(result.includes('stop-color="#BBAAAA77"'))
  assert.ok(result.includes('stop-color="#BBAAAA80"'))
  assert.ok(result.includes('fill="url(#aabbcc)"'))
  assert.ok(result.includes('<text>#abc</text>'))
})
test('Detailed drawings can reuse more than 512 colors, with bounded inspection samples', () => {
  const svg = sourceSvg(catalog.find((o) => o.id === 'lib6adabea0bc3a780d'))
  const detail = I.model(svg)
  assert.ok(detail.total > 3000)
  assert.ok(Object.keys(I.change(detail, {}, { preset: 'contrast' })).length > 512)
  const report = I.inspect(svg, {})
  assert.ok(report.families.some((f) => f.sampled))
  assert.equal(
    report.families.reduce((n, f) => n + f.count, 0),
    detail.total,
  )
  assert.ok(report.families.every((f) => f.colors.length <= 96 && f.colors.includes(f.anchor)))
})
test('Invalid values and locked artwork reject the transaction', () => {
  for (const options of [
    { ...family, anchor: '#fff000' },
    { ...family, to: 'red' },
    { ...family, strength: -1 },
    { ...family, depth: 999 },
    { preset: 'fake' },
    { colors: [] },
    { preset: 'lagoon', colors: ['#ABC'] },
    { action: 'fake' },
  ])
    assert.throws(() => run(options))
  for (const value of [{ locked: true }, { parts: { 2: { locked: true } } }])
    assert.throws(() => run(family, { ...cell, ...value }), /lock/i)
  const items = [{ ...cell }, { ...cell, id: 'second', parts: { 0: { locked: true } } }]
  assert.throws(() => I.edit(items, family, E.paletteSource), /lock/i)
  assert.ok(items.every((o) => !o.inkMap))
})
test('MCP returns anatomy and shade families and accepts both theme and slot edits', async () => {
  const { execute } = service(E, memory(), 'http://127.0.0.1:4173')
  const guide = await execute('editor_guide', { command: 'iconColors' })
  assert.equal(guide.presets.length, I.presets.length)
  const info = await execute('inspect_artwork', { key: 'b357' })
  assert.deepEqual(info.groups[1].slots, [1, 4, 5, 6, 9, 10])
  assert.equal(info.slots[9].label, 'Nuclear outline')
  assert.equal(info.baseColors.families[1].anchor, family.anchor)
  const first = await execute('edit_figure', {
    name: 'Shaded illustration',
    commands: [
      { op: 'icon', options: { key: 'b357', x: 40, y: 40, w: 280 }, as: 'b' },
      { op: 'iconColors', options: family },
      { op: 'parts', options: { edits: { 10: { fill: '#DDDDEE' } } } },
    ],
  })
  const next = await execute('inspect_artwork', { id: first.id, object: first.named.b[0] })
  assert.equal(next.slots[1].fill, family.to)
  assert.equal(next.slots[10].edits.fill, '#DDDDEE')
  assert.equal(next.baseColors.families[1].current[1], family.to)
  const original = await execute('inspect_artwork', { key: 'b357' })
  assert.deepEqual(original, info)
})
