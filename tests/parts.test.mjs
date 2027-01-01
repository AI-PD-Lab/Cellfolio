import { test } from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { engine, catalog, read, sourceSvg } from '../scripts/common.mjs'
const byId = Object.fromEntries(catalog.map((o) => [o.id, o]))
const r = vm.runInNewContext(
  ['data', 'art', 'ml-art', 'brush-structures', 'brush-contours', 'biobrush', 'brush-pattern', 'render'].map((n) => read('public/' + n + '.js')).join('\n') +
    '\n;({art,partSource,partMarkup,partURI,exportSvg,credits})',
  { byId },
)
const project = (...things) => engine.validate({ name: 'Test', w: 640, h: 480, things })
const icon = (key, parts) => engine.item('icon', 10, 20, 180, 180, { key, parts })
test('library artwork keeps stable shape indices and does not expose definitions as editable layers', () => {
  let multi = 0,
    single = 0
  for (const o of catalog) {
    const svg = r.art[o.id] ? r.partSource({ key: o.id }) : sourceSvg(o)
    const expanded = r.partMarkup(svg, null, true)
    const count = (expanded.match(/ data-slot="/g) || []).length
    assert.ok(count > 0, o.id)
    if (count === 1) single++
    else multi++
    assert.equal(expanded.replace(/ data-slot="\d+"/g, ''), svg, o.id)
  }
  assert.equal(multi, 6154)
  assert.equal(single, 432)
  const svg = '<svg><defs><mask id="a"><path/></mask></defs><path/><g><rect/></g></svg>'
  assert.equal(
    r.partMarkup(svg, null, true),
    '<svg><defs><mask id="a"><path/></mask></defs><path data-slot="0"/><g><rect data-slot="1"/></g></svg>',
  )
})
test('an instance can retain both an original and an edited antibody and preserve artwork credits', () => {
  const edit = {
    0: { hidden: true },
    1: {
      fill: '#3355aa',
      end: '#12113c',
      ramp: 'linear',
      opacity: 0.8,
      shade: -5,
      stroke: '#111111',
      weight: 2,
      dash: 'dash',
      matrix: [1, 0, 0, 1, 7, 3],
      name: 'Heavy <test>',
    },
    2: { tint: '#a83266', strength: 47, locked: true },
  }
  const doc = project(icon('ab_igg', edit), icon('ab_igg'))
  const [a, b] = project(...JSON.parse(JSON.stringify(doc.things))).things
  assert.equal(r.partURI(b), r.art.ab_igg)
  assert.equal(a.parts[2].locked, true)
  assert.equal(a.parts[1].dash, 'dash')
  assert.equal(a.parts[0].hidden, true)
  const markup = r.partMarkup(r.partSource(a), a.parts)
  for (const fragment of [
    'linearGradient',
    'cf-paint-1',
    'feColorMatrix',
    'brightness(95%)',
    'stroke-dasharray:7 4',
    'display:none',
    'matrix(1 0 0 1 7 3)',
    'Heavy &lt;test&gt;',
  ])
    assert.ok(markup.includes(fragment), fragment)
  assert.ok(r.exportSvg(doc).includes('cf-paint-1'))
  assert.match(r.credits(doc), /Cellfolio/)
  assert.equal(engine.search('editable antibody', 25).filter((o) => o.id.startsWith('ab_')).length, 8)
})
test('edited curves, traced icons and repeating motifs render with their local overrides', () => {
  const curve = { 0: { d: 'M0 0L24 25Z', fill: '#229977' } }
  const strand = engine.item('strand', 20, 50, 360, 170, {
    key: 'unit_bilayer',
    unit: 24,
    spacing: 1,
    offset: 0,
    points: [
      [0, 0.5],
      [1, 0.5],
    ],
    parts: curve,
  })
  const image = engine.item('image', 10, 10, 75, 60, {
    src: 'data:image/png;base64,AAAA',
    trace: { width: 3, segments: [['#245577', 0, 0, 1, 1, 2, 2, 3, 3]] },
    parts: curve,
  })
  const d = project(icon('mito', curve), image, strand)
  assert.match(r.partMarkup(r.partSource(d.things[0]), curve), /d="M0 0L24 25Z"/)
  assert.equal((r.exportSvg(d).match(/229977/g) || []).length, 3)
})
test('reject markup, invalid transforms and unsafe paint values, including project reloads', () => {
  const check = (p) => project(icon('tc', { 0: p })).things[0]
  assert.throws(() => check({ matrix: [1, 2, 3, 4, 0, Infinity] }), /part transform/)
  assert.throws(() => check({ d: 'M0 0" onload="bad' }), /part curve/)
  assert.throws(
    () => check({ ramp: 'linear', fill: '#777777', end: 'url(https://example.com)' }),
    /gradient/,
  )
  assert.throws(() => project(icon('tc', { constructor: { hidden: true } })), /icon part/)
  assert.equal(
    check({ fill: 'url(bad)', stroke: 'var(--bad)', tint: ';opacity:0', weight: -4 }).parts,
    undefined,
  )
})
test('shadows, gradient fills, blend modes and blur survive project saves and vector export', () => {
  const shape = engine.item('rect', 50, 50, 100, 75, {
    color: '#555555',
    gradient: { ramp: 'radial', fill: '#999999', end: '#333333' },
    blur: 2,
    shadow: { x: 1, y: 5, blur: 4, color: '#223344', opacity: 0.5 },
    blend: 'multiply',
  })
  const svg = r.exportSvg(project(shape))
  assert.match(svg, /mix-blend-mode:multiply/)
  assert.match(svg, /drop-shadow\(1px 5px 4px #22334480\)/)
  assert.match(svg, /radialGradient/)
  assert.throws(() => project({ ...shape, shadow: { ...shape.shadow, x: 1e12 } }), /shadow/)
})
