import assert from 'node:assert/strict'
import test from 'node:test'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'

const api = E.author.IconTrace
function sample() {
  const width = 180,
    height = 90
  const pixels = new Uint8ClampedArray(width * height * 4)
  pixels.fill(255)
  for (const [x, y, w, h, fill] of [
    [10, 10, 60, 55, [53, 89, 99]],
    [27, 27, 17, 17, [255, 255, 255]],
    [100, 15, 27, 40, [53, 89, 99]],
    [136, 22, 22, 58, [182, 88, 73]],
  ])
    for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) pixels.set(fill, 4 * ((y + i) * width + x + j))
  return { pixels, width, height }
}
test('Tracing preserves original pixels and enclosed holes. Borders can be automatic or explicit.', () => {
  const data = sample(),
    copy = new Uint8ClampedArray(data.pixels)
  for (let detail = 0; detail <= 3; detail++) {
    const model = api.process(data, { detail, colors: 3 })
    assert.deepEqual(model.bounds, [10, 10, 148, 70])
    assert.equal(model.removed, 180 * 90 - 60 * 55 - 27 * 40 - 22 * 58)
    assert.equal(model.contours.length, 3)
    const single = api.paint(model, { style: 'solid', parts: 'regions' })
    assert.equal(api.inventory(single).count, 3)
    assert.equal(api.paths(single, 0).join(' '), model.boundary)
    const byColor = api.paint(model, { style: 'solid', parts: 'colors' })
    assert.equal(api.inventory(byColor).count, 1)
    assert.equal(byColor.regions, undefined)
    assert.deepEqual(single.layers, byColor.layers)
    const color = api.paint(model, {
      style: 'science',
      palette: 'coral',
      parts: 'regions',
      swatches: [null, '#009988'],
    })
    assert.equal(color.layers[1][0], '#009988')
    for (const [i, [, d]] of color.layers.entries()) assert.equal(api.paths(color, i).join(' '), d)
    assert.deepEqual(api.process(data, { detail, colors: 3 }), model)
  }
  assert.equal(api.process(data, { background: 'keep' }).removed, 0)
  assert.deepEqual(api.process(data, { trim: false }).bounds, [0, 0, 180, 90])
  assert.deepEqual(data.pixels, copy)
  const plain = sample()
  plain.pixels.fill(255)
  assert.equal(api.process(plain, {}).removed, 0)
  assert.throws(() => api.process(plain, { background: 'remove' }), /foreground/)
  const clear = sample()
  clear.pixels.fill(0)
  assert.throws(() => api.process(clear, {}), /foreground/)
})
test('Icon follow-ups and options are local, bounded and do not infer tools from questions', () => {
  const ask = (q) => api.intent(q, true)
  assert.deepEqual(
    api.intent('Turn this image into a high detail icon with 6 colors and separate regions'),
    { detail: 2, colors: 6, parts: 'regions' },
  )
  assert.deepEqual(ask('Make it a teal silhouette'), { style: 'solid', ink: '#16847c' })
  assert.deepEqual(ask('Use a flat version with the original colors'), { style: 'flat', palette: 'sample' })
  assert.equal(ask('Use the sage palette').palette, 'moss')
  assert.equal(ask('Remove the background').background, 'remove')
  assert.equal(ask('Keep the original background').background, 'keep')
  assert.equal(ask('Separate the regions').parts, 'regions')
  assert.equal(ask('Group by color').parts, 'colors')
  for (const q of [
    'How can I make an icon?',
    'Find an icon of a cell',
    'Do not make an icon',
    'Create a simple diagram',
    'Never convert a file to an icon',
    'Use an example',
    'Hide the legend',
    'change the first step to an icon',
  ])
    assert.equal(ask(q), null, q)
  for (const s of [
    { colors: 1 },
    { parts: 'object' },
    { swatches: ['bad'] },
    { trim: 0 },
    { ink: 'red' },
    { background: 'all' },
    { outline: 5 },
    { tolerance: -1 },
    { palette: '__proto__' },
    { style: 'toString' },
    { detail: 4 },
    { property: 'unknown' },
  ])
    assert.throws(() => api.settings(s))
  for (const source of [
    'http://example.invalid',
    'file:///tmp/image.png',
    'data:image/svg+xml;base64,YQ==',
    'data:image/png;base64,QQ==',
  ])
    assert.throws(() => api.source(source))
  const layers = [['#aaaaaa', 'M0 0 L1 0 Z M5 1 L4 1 Z']]
  for (const regions of [[], [[0]], [[1, 1]], [[123]], [[12, 12]], [['12']], [null]])
    assert.throws(() => api.regions({ layers, regions }))
})
test('MCP traces previews, applies actual region edits and saves only when requested', async () => {
  const store = new Map()
  const run = service(
    E,
    { write: (r) => store.set(r.id, structuredClone(r)), read: (key) => structuredClone(store.get(key)) },
    'cellfolio://studio',
  ).execute
  const source = {
    w: 300,
    h: 212,
    things: [
      E.item('ellipse', 8, 5, 280, 190, { color: '#96cbc0', stroke: '#324367', weight: 4 }),
      E.item('ellipse', 45, 43, 64, 76, { color: '#625188' }),
      E.item('ellipse', 166, 93, 64, 61, { color: '#625188' }),
    ],
  }
  const src = 'data:image/png;base64,' + (await E.graphics().png(source, { width: 300 })).bytes
  const draft = await run('trace_icon', {
    src,
    settings: { style: 'duo', parts: 'regions' },
    preview: true,
  })
  assert.equal(draft.dryRun, true)
  assert.ok(draft.icon.parts >= 3)
  assert.match(draft.icon.preview, /^data:image\/png;base64,/)
  assert.equal(store.size, 0)
  const { id } = await run('import_figure', {
    project: {
      name: 'A drawing',
      w: 1000,
      h: 650,
      things: [
        { kind: 'image', id: 'image1', w: 300, h: 212, x: 60, y: 70, src, iconName: 'Original drawing' },
      ],
    },
  })
  const first = store.get(id).doc.things[0]
  for (const [text, style] of [
    ['Turn this into an orchid icon with separate regions', 'science'],
    ['Make a simple teal silhouette', 'solid'],
    ['Trace it as line art', 'outline'],
    ['Convert to a two-tone icon', 'duo'],
    ['Make a flat icon from this image', 'flat'],
  ]) {
    const before = store.size
    const response = await run('assist_figure', {
      id,
      ids: ['image1'],
      question: text,
      useModel: false,
      preview: true,
    })
    assert.equal(response.edit?.name, 'trace_icon', text)
    assert.equal(response.edit.arguments.dryRun, true)
    assert.equal(response.icon.style, style)
    assert.equal(store.size, before)
    const call = response.edit
    const answer = await run(call.name, { ...call.arguments, dryRun: false, preview: true })
    assert.equal(response.preview === answer.preview, true)
    assert.equal(store.size, before + 1)
    const page = store.get(answer.id).doc
    assert.deepEqual(page.things[0], first)
    const item = page.things[1]
    assert.notEqual(item.src, src)
    assert.equal(item.imageLab, undefined)
    assert.equal(item.id, answer.object)
    const info = await run('inspect_artwork', { id: answer.id, object: answer.object, paths: true })
    assert.equal(info.total, answer.icon.parts)
    if (style === 'science') {
      assert.ok(info.groups.length)
      assert.deepEqual(info.groups, api.inventory(item.vector).groups)
      const group = info.groups.find((g) => g.last > g.first)
      assert.ok(group)
      const changed = await run('edit_figure', {
        id: answer.id,
        commands: [
          {
            op: 'partSet',
            ids: [answer.object],
            options: { action: 'save', name: 'Spots', group: group.name },
          },
          { op: 'parts', ids: [answer.object], options: { edits: { [group.first]: { fill: '#267de1' } } } },
        ],
      })
      const o = store.get(changed.id).doc.things[1]
      assert.equal(o.parts[group.first].fill, '#267de1')
      assert.equal(o.parts[group.last], undefined)
      assert.equal(o.partSets[0].slots.length, group.last - group.first + 1)
      assert.deepEqual(E.validate(JSON.parse(JSON.stringify(page))).things[1], item)
    }
  }
  const n = store.size
  await assert.rejects(run('trace_icon', { id, object: 'image1', src }), /either/)
  await assert.rejects(run('trace_icon', { id, object: 'image1', settings: { colors: 55 }, dryRun: false }))
  assert.equal(store.size, n)
})
