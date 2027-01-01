import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { engine as E, Artboards } from '../scripts/common.mjs'
import { readAffinity } from '../scripts/affinity/index.mjs'

const A = E.author.AffinityDocuments
const here = new URL('./fixtures/affinity/', import.meta.url)
export function affinitySource(key) {
  const name = readdirSync(here).find((s) => s.startsWith(key) && s.endsWith('.af'))
  return { name, bytes: readFileSync(new URL(name, here)).toString('base64') }
}
const fetchDoc = async (key, options = {}) => {
  const file = affinitySource(key)
  const data = await readAffinity(file)
  const converted = A.convert(data, file.name, options)
  const doc = E.validate(converted.project)
  return { ...converted, doc, things: doc.things, data }
}
test('Real drawings round trip through Cellfolio artwork, storage and vector output without source programs', async () => {
  for (const name of readdirSync(here).filter((s) => s.endsWith('.af'))) {
    const { doc, data } = await fetchDoc(name)
    assert.equal(doc.name, name.slice(0, -3))
    assert.ok(doc.things.length > 0)
    assert.deepEqual(E.validate(JSON.parse(JSON.stringify(doc))), doc)
    const svg = await E.graphics().svg(doc)
    assert.doesNotMatch(svg.replace(/;base64,[A-Za-z0-9+\/=]+/g, ''), /NaN|undefined|Infinity/)
    assert.doesNotMatch(svg, /<script|<foreignObject|(?:href|src)="(file|https?):/i)
    const png = await E.graphics().png(doc, { width: 480 })
    assert.ok(png.bytes.length > 100)
    assert.equal(A.overview(data).pages.length, data.spreads.length)
    assert.equal(JSON.stringify(A.overview(data)).includes(data.preview.data), false)
  }
})
test('Bottom-first fills keep visibility, interleaved outlines, gradient geometry and stroke side', async () => {
  const { things, notes } = await fetchDoc('10')
  const shapes = things.filter((o) => o.kind === 'path')
  assert.equal(shapes.length, 7)
  const paints = shapes.at(-1).appearance.paints
  assert.deepEqual(
    paints.map((t) => t.type),
    ['solid', 'solid', 'linear'],
  )
  assert.deepEqual(
    paints.map((t) => !!t.hidden),
    [false, true, false],
  )
  assert.deepEqual(
    shapes[2].appearance.paints.filter((p) => p.kind === 'stroke').map((p) => p.width),
    [12, 4],
  )
  assert.deepEqual(
    shapes[5].appearance.paints
      .filter((p) => p.kind === 'stroke')
      .map((p) => p.side)
      .sort(),
    ['inside', 'outside'],
  )
  assert.ok(!notes.some((t) => t.includes('only the active')))
  const { things: gradient } = await fetchDoc('08')
  assert.deepEqual(
    gradient.filter((o) => o.appearance?.paints).map((o) => o.appearance.paints[0].type),
    ['linear', 'radial', 'radial', 'conical', 'conical', 'conical'],
  )
  assert.equal(
    gradient.find((o) => o.appearance?.paints[0].type === 'linear').appearance.paints[0].stops.length,
    2,
  )
})
test('Reconstructed pressure, masked patterns, ramps and effects remain native controls', async () => {
  const { things } = await fetchDoc('03')
  const stroke = things.find((o) => o.construction)
  assert.equal(stroke.construction.settings.action, 'profile')
  assert.ok(stroke.construction.settings.profile.length > 2)
  assert.equal(stroke.construction.settings.profile[0][1], 0)
  assert.equal(things.filter((v) => v.src?.startsWith('data:image/png;base64,')).length, 2)
  const { things: t } = await fetchDoc('07')
  const masks = t.flatMap((v) => v.appearance?.masks || [])
  assert.equal(masks.length, 2)
  assert.deepEqual(masks[1].levels, [
    [0, 1, 0.5],
    [1, 0, 0.5],
  ])
  assert.equal(
    t.flatMap((v) => v.appearance?.paints || []).find((p) => p.type === 'tile').source.kind,
    'bitmap',
  )
  const fx = await fetchDoc('01')
  const effects = fx.things.flatMap((v) => v.appearance?.effects?.map((e) => e.kind) || [])
  for (const key of ['shadow', 'innerShadow', 'glow', 'innerGlow', 'outline', 'blur', 'color'])
    assert.ok(effects.includes(key), key)
  assert.ok(
    fx.things.some((v) =>
      v.appearance?.effects?.some((p) => p.kind === 'gradientOverlay' && p.stops.length >= 2),
    ),
  )
})
test('Special shapes convert to adjustable curves with their own named properties', async () => {
  const { things } = await fetchDoc('06')
  const ring = things.find((o) => o.parametric?.type === 'ring')
  assert.ok(ring.parametric.values.hole > 30 && ring.parametric.values.hole < 31)
  assert.equal(things.find((o) => o.parametric?.type === 'gear').parametric.values.teeth, 12)
  assert.ok(things.filter((o) => o.parametric).length >= 12)
})
test('Artistic and frame text keep their strings, baseline, width and columns', async () => {
  const { things, notes } = await fetchDoc('11')
  const labels = things.filter((v) => v.kind === 'text')
  assert.equal(labels.find((t) => t.text.startsWith('PhotoCraft')).typeset.columns, 2)
  const curve = labels.find((t) => t.typeset?.mode === 'path')
  assert.ok(curve.typeset.points.length >= 25)
  assert.equal(curve.typeset.start, 0.25)
  assert.match(curve.text, /on a curved/)
  assert.equal(labels.find((t) => t.text.startsWith('Scaled text')).glyphWidth, 60)
  assert.ok(labels.some((t) => t.textArea?.shape === 'ellipse'))
  assert.match(notes.join(' '), /fonts/)
})
test('Page choice, masters, previews, placement and import limits are explicit', async () => {
  const { data, doc } = await fetchDoc('04', { pages: [3, 1] })
  assert.deepEqual(
    Artboards.records(doc).map((v) => v.name),
    ['Page 3', 'Page 1'],
  )
  assert.ok(Math.abs(doc.printWidth - 210) < 0.001)
  assert.equal(doc.things.filter((t) => t.locked).length, 3)
  assert.equal(A.convert(data, 'Report', { masters: 'omit', pages: [1] }).project.things.length, 1)
  const one = A.convert(data, 'Report', { masters: 'editable', pages: [1] })
  assert.ok(!one.project.things.some((v) => v.locked))
  const plus = A.place(E, doc, one.project, { target: 'add' })
  assert.equal(Artboards.records(plus.doc).length, 3)
  const grouped = A.place(E, doc, one.project, { target: 'group', x: 10, y: 15, width: 220 })
  assert.equal(grouped.selection.length, 4)
  assert.equal(doc.things.length, 4)
  const img = A.convert(data, 'Report', { mode: 'preview' })
  const result = E.validate(img.project)
  assert.equal(result.things.length, 1)
  assert.equal(result.things[0].kind, 'image')
  assert.throws(() => A.convert({ ...data, preview: null }, 'Report', { mode: 'preview' }))
  for (const pages of [[2, 2], [0], [4], [], [1.1], 'all'])
    assert.throws(() => A.convert(data, 'Report', { pages }))
  assert.throws(() => A.place(E, doc, doc, { target: 'group' }))
})
test('Vector masks and cubic extrema get their own local coordinates and locked hidden folders', () => {
  const path = [{ start: [10, 30], curves: [[10, 130, 110, 130, 110, 30]], closed: true }]
  const item = { kind: 'path', path, mask: path, fills: [['rgb', 1, 0, 0, 1]], strokes: [] }
  const tree = {
    spreads: [
      {
        bounds: [10, 10, 500, 300],
        nodes: [{ name: 'Samples', kind: 'layer', visible: false, locked: true, children: [item] }],
      },
    ],
  }
  assert.equal(A.convert(tree, 'A').project.things.length, 0)
  const [o] = E.validate(A.convert(tree, 'A', { includeHidden: true }).project).things
  assert.equal(o.w, 100)
  assert.equal(o.h, 75)
  assert.equal(o.y, 20)
  assert.ok(o.locked && o.hidden)
  assert.equal(o.folders[0].name, 'Samples')
  assert.equal(o.appearance.masks[0].kind, 'path')
  assert.equal(o.color.toUpperCase(), '#FF0000')
  const bigger = { spreads: [{ ...tree.spreads[0], nodes: Array(1501).fill(item) }] }
  assert.throws(() => A.convert(bigger, 'Large'), /1,500/)
})
test('Embedded table rows, cell styles and merged cells are editable', () => {
  const matrix = [1, 0, 0, 1, 20, 45]
  const row = (s) => ({
    runs: [{ text: s, font: 'Inter', size: 15, fill: ['rgb', 0, 0, 1, 1], weight: 700 }],
  })
  const table = {
    kind: 'table',
    matrix,
    columns: [0, 80, 220],
    rows: [0, 40, 80],
    cells: [row('Treatment'), { runs: [], merged: true }, row('A'), row('B')],
  }
  const raw = { spreads: [{ bounds: [0, 0, 300, 300], nodes: [table] }] }
  const [o] = E.validate(A.convert(raw, 'Table').project).things
  assert.equal(o.table.rows[1][1], 'B')
  assert.equal(o.table.styles.A1.bold, true)
  assert.deepEqual(o.table.merges[0], [0, 0, 0, 1])
  assert.deepEqual(o.table.widths, [80, 140])
})

test('Eight correction scopes import independently and remain editable through native export', async () => {
  const { doc, data, things, pages } = await fetchDoc('02')
  assert.equal(A.overview(data).pages[0].counts.adjustment, 8)
  assert.equal(pages[0].counts.adjustment, 8)
  const fx = (d) => d.things.flatMap((t) => t.appearance?.effects || [])
  const list = fx(doc)
  const expected = [
    'levels',
    'curves',
    'hsl',
    'brightnessContrast',
    'grayMix',
    'invert',
    'recolor',
    'selective',
  ]
  assert.deepEqual(
    list.map((t) => t.kind),
    expected.flatMap((k) => [k, k]),
  )
  assert.equal(things.filter((t) => t.kind === 'text' && t.appearance?.effects?.length).length, 0)
  assert.ok(Math.abs(list[0].channels.rgb[2] - 2 / 3) < 1e-6)
  assert.equal(list[2].channels.rgb.length, 4)
  assert.equal(list[2].interpolation, 'natural')
  assert.equal(list[4].hue, -90)
  assert.equal(list[15].ranges.length, 9)
  assert.ok(Math.abs(list[15].ranges[7][3] - 0.2) < 1e-6)
  const renderer = E.graphics()
  const raw = await renderer.pixels(doc, 512)
  const target = await renderer.pixels(
    {
      w: 512,
      h: 341,
      things: [
        {
          id: 'p',
          kind: 'image',
          src: 'data:image/png;base64,' + data.preview.data,
          x: 0,
          y: 0,
          w: 512,
          h: 341,
          rot: 0,
        },
      ],
    },
    512,
  )
  assert.equal(target.width, raw.width)
  for (let i = 0; i < 8; i++) {
    let total = 0,
      diff = 0
    for (const dy of [0, 84])
      for (let x = 3; x < 108; x++) {
        const at = 4 * ((i % 4) * 128 + 9 + x + (31 + dy + Math.floor(i / 4) * 162) * 512)
        for (let c = 0; c < 3; c++) {
          diff += Math.abs(raw.pixels[at + c] - target.pixels[at + c])
          total++
        }
      }
    assert.ok(diff / total < 6, expected[i] + ' mean channel difference ' + diff / total)
  }
  const exported = await E.writeAffinity(doc)
  assert.equal(exported.report.liveAdjustments, 16)
  assert.equal(exported.report.totals.images, 0)
  assert.equal(exported.report.totals.labels, 9)
  const next = await E.readAffinity({ name: 'second.af', bytes: exported.data.toString('base64') })
  const reloaded = E.validate(A.convert(next, 'second.af').project)
  assert.deepEqual(
    fx(reloaded).map((v) => v.kind),
    list.map((v) => v.kind),
  )
  const again = await renderer.pixels(reloaded, 512)
  for (const y of [65, 124, 206, 293])
    for (let x = 5; x < 509; x++) {
      const index = 4 * (y * 512 + x)
      for (let c = 0; c < 3; c++) assert.ok(Math.abs(raw.pixels[index + c] - again.pixels[index + c]) < 4)
    }
})
test('Stack corrections respect sibling order, hidden settings, masks and nested scopes', async () => {
  const { data } = await fetchDoc('02')
  const group = data.spreads[0].nodes.find((o) => o.name === 'curves')
  const [a, b, curves] = group.children
  const invert = { ...curves, adjustments: [{ tag: 'InRA', visible: true, opacity: 0.35, values: {} }] }
  const masked = { ...curves, adjustments: [{ ...invert.adjustments[0], masked: true }] }
  const hidden = { ...curves, visible: false, adjustments: [{ ...invert.adjustments[0], visible: false }] }
  data.spreads[0].nodes = [a, { ...group, children: [a, curves, b, invert, masked, hidden] }, b]
  const get = (includeHidden) => A.convert(data, 'trial.af', { includeHidden })
  const result = get(false)
  const stacks = (d) => d.project.things.map((o) => o.appearance?.effects?.map((v) => v.kind) || [])
  assert.deepEqual(stacks(result), [[], ['curves', 'invert'], ['invert'], []])
  assert.ok(result.notes.some((t) => t.includes('Masked or blended')))
  const withHidden = get(true)
  assert.deepEqual(stacks(withHidden), [[], ['curves', 'invert', 'invert'], ['invert', 'invert'], []])
  assert.equal(withHidden.project.things[1].appearance.effects[2].hidden, true)
})
