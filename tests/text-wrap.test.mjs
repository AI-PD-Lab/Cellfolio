import { test } from 'node:test'
import assert from 'node:assert/strict'
import { engine as E, TypeLayout as T, Artboards as B } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'

const W = E.author.TextWrap
const caption =
  'Each column uses the same scale. Vertical bars show the mean and points indicate individual observations. '
const paragraph = {
  id: 'body',
  kind: 'text',
  x: 52,
  y: 66,
  w: 700,
  h: 422,
  fs: 19,
  color: '#283652',
  align: 'start',
  text: caption.repeat(9),
  typeset: { vertical: 'top', font: 'inter', justify: true },
}
const circle = { id: 'circle', kind: 'ellipse', x: 286, y: 139, w: 207, h: 180, color: '#7253cd' }
const sample = { name: 'Preview', w: 805, h: 555, things: [paragraph, circle] }
const change = (d, ...commands) => E.author.edit(d, commands).doc
const wrap = (id, options) => ({ op: 'textWrap', ids: [id], options })
const make = (opts = {}, changes = {}, other = {}) =>
  change(
    {
      ...sample,
      things: [
        { ...paragraph, ...changes },
        { ...circle, ...other },
      ],
    },
    wrap('circle', { targets: ['body'], mode: 'tight', gap: 13, ...opts }),
  )
const letters = (text) => text.replace(/\s+/g, '')
const read = (v) => letters(v.glyphs.map((g) => g.c).join(''))
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-5, x + ' ≠ ' + y)
const segments = (d) => T.layout(d.things[0]).ranges
const command = (id, op, options) => ({ op, ids: [id], options })
test('A line band uses the complete vertical span and can pass through a hole', () => {
  const slopes = [
    [
      [0, 0],
      [90, 30],
      [120, 90],
      [10, 100],
    ],
  ]
  const band = W.projectBand(slopes, 2, 20)
  near(band[0][0], 0.2)
  near(band[0][1], 60)
  const inside = W.projectBand(slopes, 2, 20, true)
  near(inside[0][0], 2)
  near(inside[0][1], 6)
  const donut = [
    [
      [0, 0],
      [100, 0],
      [100, 100],
      [0, 100],
    ],
    [
      [20, 20],
      [80, 20],
      [80, 80],
      [20, 80],
    ],
  ]
  assert.deepEqual(W.projectBand(donut, 30, 50, false, true), [
    [0, 20],
    [80, 100],
  ])
  assert.deepEqual(W.projectBand(donut, 30, 50), [[0, 100]])
  assert.deepEqual(W.projectBand(donut, 13, 35, false, true), [[0, 100]])
  donut[1].reverse()
  assert.deepEqual(W.projectBand(donut, 30, 50), [
    [0, 20],
    [80, 100],
  ])
})
test('Two fragments share a baseline without losing any letters. Gaps follow each side.', () => {
  const d = make({ mode: 'square', left: 20, right: 9, top: 25, bottom: 3 })
  const m = T.layout(d.things[0])
  assert.equal(m.end, paragraph.text.length)
  assert.equal(read(m), letters(paragraph.text))
  assert.ok(m.ranges.length > m.rows)
  const above = circle.y - paragraph.y - 25,
    below = circle.y - paragraph.y + circle.h + 3
  for (const band of m.ranges) {
    if (band.top >= below || band.top + band.height <= above)
      assert.equal(band.right - band.left, paragraph.w)
    else if (!band.left) near(band.right, 214)
    else near(band.left, 450)
  }
  assert.ok(segments(make()).some((q) => q.left > 300 && q.left < 440))
  const jump = segments(make({ mode: 'jump' }))
  assert.ok(jump.every((q) => q.left === 0 && q.right === 700))
  for (const side of ['left', 'right', 'larger']) {
    const lines = segments(make({ mode: 'square', side }))
    assert.equal(new Set(lines.map((q) => q.top)).size, lines.length)
    assert.ok(lines.every((q) => (side === 'left' ? !q.left : q.right === 700)))
  }
})
test('Inside outlines, text columns and shaped frames constrain the whole line', () => {
  for (const shape of ['ellipse', 'diamond', 'hexagon', 'custom']) {
    const textArea = {
      shape,
      ignore: true,
      ...(shape === 'custom'
        ? {
            points: [
              [0.2, 0],
              [0.8, 0],
              [0.9, 1],
              [0.1, 1],
            ],
          }
        : {}),
    }
    const doc = make({}, { textArea, typeset: { columns: 2, gutter: 20, padding: 12, vertical: 'middle' } })
    const result = T.layout(doc.things[0])
    assert.equal(result.overflow, true)
    assert.ok(result.ranges.some((q) => q.column === 1))
    for (const { left, right, column, top, height } of result.ranges) {
      assert.ok(left >= 12 && right <= 688)
      assert.ok(column === 0 ? right <= 340 : left >= 360)
      if (shape === 'ellipse')
        for (const y of [top, top + height])
          for (const x of [left, right]) {
            assert.ok(((x - 350) / 338) ** 2 + ((y - 211) / 199) ** 2 <= 1 + 1e-6)
          }
    }
  }
})
test('Copy an independent outline to the text box without moving its source', () => {
  const doc = change(sample, wrap('body', { action: 'boundary', from: 'circle' }))
  const t = doc.things[0]
  assert.equal(t.textArea.shape, 'custom')
  assert.equal(t.x, paragraph.x)
  assert.ok(t.textArea.points.length > 16)
  assert.ok(doc.things[1].wrapRule == null)
  assert.ok(segments(doc).length)
  const other = change(doc, command('circle', 'move', { dx: 130, dy: 80 }))
  assert.deepEqual(segments(other), segments(doc))
})
test('Movement, hidden layers, deleted sources and reset never leave ghost exclusions', () => {
  const d = make()
  const old = d.things[0]
  assert.deepEqual(W.related(old), ['circle'])
  for (const cmd of [
    command('circle', 'move', { dx: 900, dy: 0 }),
    command('circle', 'set', { values: { hidden: true } }),
    command('circle', 'delete', {}),
    wrap('circle', { action: 'clear' }),
    wrap('body', { action: 'frame', ignore: true }),
  ]) {
    const next = change(d, cmd)
    assert.equal(segments(next), undefined)
  }
  assert.deepEqual(W.related(old), ['circle'])
  const removed = change(d, command('body', 'delete', {}))
  assert.ok(!removed.things[0].wrapRule)
  const clone = B.copy(d.things)
  assert.deepEqual(clone[1].wrapRule.targets, [clone[0].id])
  const restored = E.validate(JSON.parse(JSON.stringify(d)))
  assert.deepEqual(segments(restored), segments(d))
  assert.ok(!JSON.stringify(d).includes('exclusions'))
})
test('A linked story flows into the next frame and moves back when an obstacle is cleared', () => {
  const follow = { ...paragraph, id: 'next', text: 'End of legend.', y: 310, h: 230 }
  const d = change(
    { ...sample, things: [{ ...paragraph, h: 215 }, circle, follow] },
    { op: 'story', options: { frames: ['body', 'next'] } },
    wrap('circle', { mode: 'tight', targets: ['body'], gap: 10 }),
  )
  const [a, , b] = d.things
  assert.equal(a.flow.to, b.flow.from)
  assert.equal(T.layout(a).overflow, false)
  assert.ok(a.flow.to > 0 && a.flow.to < paragraph.text.length)
  const visible = read(T.layout(a)) + read(T.layout(b))
  assert.equal(visible, letters(a.text.slice(0, b.flow.to)))
  const plain = change(d, wrap('circle', { action: 'clear' }))
  assert.ok(plain.things[0].flow.to > a.flow.to)
  assert.equal(plain.things[0].flow.to, plain.things[2].flow.from)
  const fully = make({ mode: 'square' }, { h: 66 }, { x: 0, y: 0, w: 803, h: 550 })
  const covered = T.layout(fully.things[0])
  assert.equal(covered.end, 0)
  assert.equal(covered.glyphs.length, 0)
  assert.ok(covered.overflow)
})
test('A vector hole can hold lines and rotated objects stay in frame coordinates', () => {
  const ring = {
    kind: 'path',
    d: 'M0 0H300V280H0Z M38 45H262V235H38Z',
    x: 246,
    y: 105,
    w: 300,
    h: 280,
    evenOdd: true,
    matrix: [1 / 300, 0, 0, 1 / 280, 0, 0],
  }
  const through = make({ mode: 'through', gap: 6 }, {}, ring)
  const hole = segments(through).filter((v) => v.left > 0 && v.right < 700)
  assert.ok(hole.length > 4)
  assert.ok(hole.every((v) => v.left >= 238 && v.right <= 450))
  assert.ok(!segments(make({ mode: 'tight', gap: 6 }, {}, ring)).some((v) => v.left > 0 && v.right < 700))
  const unrotated = make({}, { rot: 0 }, { x: 298.5, y: 187 })
  const rotated = make({}, { rot: 43 }, { x: 298.5, y: 187, rot: 43 })
  const normal = segments(unrotated),
    turned = segments(rotated)
  assert.equal(normal.length, turned.length)
  normal.forEach((v, i) => {
    near(v.left, turned[i].left)
    near(v.right, turned[i].right)
  })
})
test('Tracing ignores empty margins and can exclude a white background', () => {
  const raw = new Uint8Array(4 * 20 * 25).fill(255)
  for (let y = 5; y < 21; y++) for (let x = 3; x < 18; x++) raw[(y * 20 + x) * 4] = 30
  const points = W.trace(raw, 20, 25, { ignoreWhite: true, detail: 25 })
  assert.equal(points.length, 4)
  assert.deepEqual(points, [
    [0.15, 0.2],
    [0.15, 0.84],
    [0.9, 0.84],
    [0.9, 0.2],
  ])
  assert.throws(() => W.trace(raw.fill(0), 20, 25), /visible edge/)
  assert.throws(
    () =>
      W.rule({
        mode: 'custom',
        points: [
          [0, 0],
          [0, 1],
          [0, 0.5],
        ],
      }),
    /some area/,
  )
  assert.throws(() => W.rule({ left: -2 }))
  assert.throws(() => W.rule({ points: [1, 2], mode: 'unknown' }))
  assert.throws(() => W.area({ shape: 'custom', points: [] }))
  assert.throws(() => make({ targets: ['circle'] }), /separate/)
})
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
test('The same outline, composition and inspection are available through the desktop API', async () => {
  const store = memory(),
    api = service(E, store, 'http://127.0.0.1:4173')
  const art = { ...circle, kind: 'icon', key: 'tc' }
  const source = await api.execute('import_figure', { project: { ...sample, things: [paragraph, art] } })
  const guide = await api.execute('editor_guide', { command: 'textWrap' })
  assert.ok(guide.modes.includes('through'))
  const outline = await api.execute('trace_text_wrap', { id: source.id, object: 'circle', detail: 24 })
  assert.ok(outline.points.length > 4 && outline.points.length <= 50)
  const edited = await api.execute('edit_figure', {
    id: source.id,
    commands: [wrap('circle', { ...outline, targets: ['body'] })],
  })
  const q = { id: edited.id, object: 'body', lines: true, limit: 5 }
  const result = (await api.execute('inspect_text_wrap', q)).items[0]
  assert.deepEqual(result.around, ['circle'])
  assert.equal(result.nextOffset, 5)
  const text = await api.execute('inspect_text', { id: edited.id, object: 'body', glyphs: true })
  assert.deepEqual(text.around, ['circle'])
  const ordinary = await api.execute('inspect_text', { id: source.id, object: 'body' })
  assert.equal(ordinary.around, undefined)
  const rendered = await api.execute('export_figure', { id: edited.id, format: 'pdf' })
  assert.ok(rendered.resource.blob)
})
