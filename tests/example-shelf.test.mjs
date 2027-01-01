import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E, Artboards } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'

const shelf = E.author.ExampleShelf
const all = () => shelf.search(E, { limit: 100 })
const project = (id) => shelf.search(E, { id }).items[0]
const open = (params) => shelf.open(E, params, E.readExample)

test('Gallery coverage includes each project and template exactly once, with a working method index', async () => {
  const results = all()
  assert.equal(results.total, 59)
  assert.equal(new Set(results.items.map((i) => i.id)).size, 59)
  assert.equal(shelf.files().length, 100)
  const ids = new Set(results.items.map((i) => i.id.replace(/^ml\//, '')))
  for (const t of E.templates) assert.ok(ids.has(t.id), t.id)
  const seen = new Set()
  for (const item of results.items) {
    assert.ok(Object.hasOwn(shelf.groups, item.group))
    const { doc, source } = await open({ example: item.id })
    assert.equal(Artboards.active(doc), source.board)
    const pages = Artboards.records(doc)
    assert.equal(pages.length, item.pages)
    const detail = project(item.id)
    assert.equal(detail.boards.length, item.pages)
    assert.equal(detail.entries.length, item.methods)
    for (const { method, object, board, page, title } of detail.entries) {
      assert.ok(!seen.has(method), method)
      seen.add(method)
      const match = shelf.search(E, { query: method })
      assert.equal(match.total, 1, method)
      assert.equal(match.items[0].matches[0].title, title)
      const resolved = shelf.resolve(E, { example: item.id, method })
      assert.equal(resolved.board, board)
      assert.equal(resolved.object, object)
      assert.equal(pages[page - 1].id, board)
      const target = pages[page - 1].things.find((o) => o.id === object)
      assert.ok(target && !target.locked && !target.hidden, method)
      const recipe = target.imageLab?.recipe
      const linked = target.chart?.link?.method
        ? 'data:' + target.chart.link.method
        : recipe?.layers?.length
          ? 'effect:' + recipe.layers[0].effect
          : 'image:' + recipe?.steps?.at(-1).op
      assert.equal(linked, method)
      const assistant = E.author.StudioAssistant.suggest(E, {
        question: '/example ' + method,
        context: { layers: [] },
      })
      assert.equal(assistant.examples?.[0]?.matches?.[0]?.method, method)
    }
  }
  assert.equal(seen.size, 832)
})

test('Common names, ambiguous terms, collections, pagination and independently opened copies', async () => {
  for (const [q, method] of [
    ['paired t-test', 'data:paired'],
    ['Violin plot', 'data:violin'],
    ['scatter plot', 'data:xy'],
    ['raincloud', 'data:raincloud'],
    ['analyze particles', 'image:analyze.particles'],
  ]) {
    const result = shelf.search(E, { query: q })
    assert.equal(result.items[0]?.matches?.[0]?.method, method, q)
    if (method === 'data:paired') assert.equal(result.items[0].matchCount, 1)
  }
  const first = shelf.search(E, { group: 'models', limit: 12 })
  assert.equal(first.nextOffset, 12)
  const rest = shelf.search(E, { group: 'models', offset: first.nextOffset })
  assert.equal(first.items.length + rest.items.length, 20)
  assert.ok(!rest.nextOffset)
  assert.equal(shelf.search(E, { query: 'U-Net', group: 'biology' }).total, 0)
  assert.equal(shelf.search(E, { query: 'dna brushes' }).items[0].id, 'dna-brushes')
  const args = { example: 'workbooks/choosing-a-graph', method: 'data:raincloud' }
  const original = await open(args)
  const independent = await open(args)
  original.doc.things.length = 0
  original.doc.name = 'My new figure'
  assert.ok(independent.doc.things.length)
  assert.notEqual(independent.doc.name, original.doc.name)
  assert.equal(independent.source.page, 18)
  assert.equal(
    independent.doc.things.find((o) => o.id === independent.source.object)?.chart?.link?.method,
    'raincloud',
  )
  assert.equal((await open({ example: args.example, page: 2 })).source.page, 2)
  await assert.rejects(open({ ...args, page: 1 }), /different page/)
  await assert.rejects(open({ ...args, page: 999 }), /available example/)
  await assert.rejects(open({ ...args, method: 'data:paired' }), /not contain/)
  assert.throws(() => shelf.search(E, { group: '__proto__' }), /collection/)
  assert.throws(() => shelf.search(E, { limit: 0 }), /range/)
  assert.throws(() => shelf.search(E, { query: 'x'.repeat(301) }), /300/)
  for (const bad of [
    '../package',
    '../../server/api.mjs',
    '%2e%2e/ml/unet',
    '__proto__',
    'workbooks/../dna-brushes',
    'constructor',
    'ml/unet?x',
  ]) {
    assert.equal(shelf.file('/examples/' + bad + '.cellfolio'), undefined)
    await assert.rejects(open({ example: bad }), /gallery/)
    await assert.rejects(E.readExample(bad), /Unknown/)
  }
})

test('The example skill stays separate from edits, plotting and guide requests', () => {
  const assistant = E.author.StudioAssistant
  for (const [q, id] of [
    ['Show me an example of a paired t-test', 'workbooks/group-comparisons'],
    ['Could you please find me a worked example of a raincloud plot?', 'workbooks/choosing-a-graph'],
    ['Examples for a DNA brush', 'dna-brushes'],
    ['Open the U-Net template', 'ml/unet'],
    ['I want an example of a violin plot', 'workbooks/choosing-a-graph'],
    ['/example image:analyze.particles', 'workbooks/geometry-and-measurements'],
    ['Find the CAR-T template', 'car-t'],
    ['Show me a sample project', 'measuring-simulated-spots'],
  ]) {
    assert.equal(assistant.route({ question: q }).skill, 'example', q)
    const result = assistant.suggest(E, { question: q, context: { layers: [] } })
    assert.equal(result.examples[0].id, id, q)
    assert.ok(!result.commands && !result.generate)
  }
  for (const q of [
    'Rename the layer “U-Net example”',
    'Change the title to “Show me examples”',
    'Run a paired t test',
    'How do I change a template?',
    'Build Image → Mask → Chart',
    'Find a layer named example',
    'Show me how to build a project from a template',
  ]) {
    assert.notEqual(assistant.route({ question: q }).skill, 'example', q)
  }
})

test('MCP returns a read-only preview and only saves a named, independent example when requested', async () => {
  const records = new Map()
  const api = service(
    E,
    {
      write: (r) => records.set(r.id, structuredClone(r)),
      read: (key) => structuredClone(records.get(key)),
    },
    'http://127.0.0.1:4173',
  )
  const search = await api.execute('example_gallery', { query: 'Raincloud' })
  assert.equal(search.items[0].id, 'workbooks/choosing-a-graph')
  const reply = await api.execute('assist_figure', {
    question: 'Show me an example of a raincloud plot',
    preview: true,
    useModel: false,
  })
  assert.equal(reply.skill, 'example')
  assert.equal(reply.saved, false)
  assert.equal(reply.previewExample.page, 18)
  assert.match(reply.preview, /^data:image\/png;base64,/)
  const { name, arguments: args } = reply.examples[0].open
  assert.equal(name, 'open_example')
  assert.equal(args.dryRun, true)
  const { dryRun, ...request } = args
  const tested = await api.execute(name, { ...request, preview: true })
  assert.equal(tested.preview, reply.preview)
  assert.equal(tested.dryRun, true)
  assert.equal(records.size, 0)
  await assert.rejects(api.execute(name, { ...args, name: '  ', dryRun: false }), /Name/)
  await assert.rejects(api.execute(name, { ...request, id: 'somewhere' }))
  assert.equal(records.size, 0)
  const saved = await api.execute(name, { ...args, name: 'My plot', dryRun: false })
  assert.equal(records.size, 1)
  assert.equal(records.get(saved.id).doc.name, 'My plot')
  assert.equal(records.get(saved.id).parent, undefined)
  assert.equal(saved.selection[0], tested.example.object)
  const other = await api.execute(name, { example: 'workbooks/labels-and-trajectories', dryRun: false })
  assert.equal(other.boards.length, 18)
})

test('The presentation examples keep their six steps, layer links and data in editable copies', async () => {
  const S = E.author.Storyboard
  const examples = ['cell-detail', 'ml/learning-curves', 'ml/gradient-descent']
  const result = shelf.search(E, { query: 'animation' })
  for (const example of examples) {
    assert.ok(
      result.items.some((o) => o.id === example),
      example,
    )
    const { doc } = await open({ example })
    const frames = doc.storyboard.map((s, i) => S.frame(doc, i))
    assert.equal(frames.length, 6)
    assert.equal(S.info(doc).unused.length, 0)
    assert.ok(S.content(frames[0]).length < S.content(frames.at(-1)).length)
    assert.deepEqual(
      S.content(frames.at(-1)).map((o) => o.id),
      S.content(doc).map((o) => o.id),
    )
    const sample = S.frame(doc, 4, 0.5)
    if (example === 'cell-detail') {
      const d = sample.things.find((o) => o.id === 'detailDNA')
      assert.equal(d.drawProgress, 0.5)
      assert.deepEqual(d.duplex.ends, [0, 2, 2, 0])
      assert.deepEqual(
        E.author.AssistantStory.prepare(doc, [], 'Animate the DNA strands').commands[0].ids,
        ['helix', 'detailDNA'],
      )
      assert.deepEqual(E.author.AssistantStory.prepare(doc, [], 'Animate the membrane').commands[0].ids, [
        'outer',
        'nucleus',
        'detail',
      ])
    } else if (example === 'ml/gradient-descent') {
      for (const [i, f] of frames.entries()) {
        const marker = f.things.find((o) => o.id === 'iterate')
        const weight = -4 * Math.pow(0.6, i)
        assert.ok(Math.abs((marker.x + marker.w / 2 - 113) / 115 - 4.4 - weight) < 1e-5)
        assert.ok(Math.abs((617 - marker.y - marker.h / 2) / 51 - (weight * weight) / 2) < 1e-5)
        assert.equal(S.content(f).filter((o) => o.id.startsWith('cell')).length, 3 * (i + 1))
      }
    } else {
      const data = doc.things.filter((o) => o.chart)
      assert.equal(data.length, 2)
      assert.equal(data[0].chart.link.sheet, data[1].chart.link.sheet)
      assert.equal(doc.sheets[0].id, data[0].chart.link.sheet)
      assert.equal(S.content(sample).filter((o) => o.chart).length, 1)
      assert.equal(S.content(sample).find((o) => o.chart).drawProgress, 0.5)
    }
  }
})
