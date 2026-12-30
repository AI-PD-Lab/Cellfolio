import test from 'node:test'
import assert from 'node:assert/strict'
import { engine, library } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
import { scienceService } from '../scripts/science.mjs'
const editor = engine.author
const tools = editor.ToolIndex
const create = (science) => service(engine, {}, 'http://127.0.0.1:4173', science)
test('Tool discovery includes each library item and complete, executable editor command names', async () => {
  const rows = editor.toolRows()
  assert.equal(new Set(rows.map((v) => v.id)).size, rows.length)
  const embedded = rows.filter((v) => v.section === 'icon')
  assert.equal(embedded.length, library.length)
  for (const row of rows) {
    assert.ok(row.title?.length)
    assert.ok(tools.sections[row.section])
    if (row.need) assert.ok(tools.types[row.need])
    if (row.mcp?.command) assert.ok(editor.commands().includes(row.mcp.command))
  }
  const api = create()
  const results = await api.execute('workspace_guide', { query: 'T cell', limit: 1 })
  assert.equal(results.items[0].id, 'icon:tc')
  assert.equal(results.nextOffset, 1)
  assert.equal(results.sections.icon, library.length)
  assert.equal(results.sections.command, editor.commands().length)
  assert.equal(results.sections.analysis, undefined)
  const cmd = await api.execute('workspace_guide', { id: 'command:shape' })
  assert.deepEqual(cmd.mcp, { name: 'editor_guide', command: 'shape' })
  assert.ok(cmd.description)
  assert.equal(
    (await api.execute('workspace_guide', { query: 'lipid bilayer', section: 'brush' })).items[0].id,
    'brush:bilayer',
  )
  const shape = await api.execute('workspace_guide', { id: 'shape:organic' })
  const figure = editor.edit(
    engine.validate({ name: 'Trial', w: 900, h: 600, things: [] }),
    [shape, results.items[0]].map(({ mcp }) => ({ op: mcp.command, options: mcp.options })),
  )
  assert.equal(figure.doc.things[0].parametric.type, 'organic')
  assert.equal(figure.doc.things[1].key, 'tc')
  await assert.rejects(api.execute('workspace_guide', { limit: 105 }))
  await assert.rejects(api.execute('workspace_guide', { id: 'icon:missing' }))
  await assert.rejects(api.execute('workspace_guide', { section: 'not-a-section' }))
})
test('Search is accent-, dash- and case-insensitive, preserves exact key matches and excludes asset contents', () => {
  const rows = tools.icons([
    {
      id: 'alpha',
      name: 'T-helper β',
      category: 'Cells',
      src: 'data:image/png;base64,private',
      parts: ['secret'],
    },
  ])
  assert.equal(tools.search(rows, { query: 't hélper beta' }).total, 1)
  assert.equal(tools.search(rows, { query: 'icon:alpha' }).total, 1)
  assert.ok(!JSON.stringify(rows).includes('private'))
  assert.ok(!JSON.stringify(rows).includes('secret'))
  assert.equal(tools.search(editor.toolRows(), { query: 'bezier', section: 'draw' }).total > 0, true)
})
test('The local tool guide returns real method, operation and effect IDs without cross-area collisions', async (t) => {
  const science = scienceService()
  if (!science) return t.skip('Requires a local science environment')
  t.after(() => science.close())
  const api = create(science)
  const [data, images] = await Promise.all([science.run('catalog'), science.run('image_catalog')])
  const rows = tools.science(data, images)
  assert.equal(rows.length, data.methods.length + images.commands.length + images.layers.effects.length)
  assert.equal(new Set(rows.map((v) => v.id)).size, rows.length)
  for (const row of rows) assert.ok(row.title && tools.sections[row.section])
  for (const [section, query, area] of [
    ['image', 'Gaussian', 'images'],
    ['analysis', 'linear regression', 'analysis'],
    ['effect', 'brightness', 'layers'],
    ['graph', 'scatter', 'analysis'],
    ['prepare', 'transform', 'analysis'],
  ]) {
    const { items } = await api.execute('workspace_guide', { section, query })
    assert.ok(items[0], query)
    const { name, ...args } = items[0].mcp
    assert.equal(name, 'science_catalog')
    assert.equal(args.area, area)
    const r = await api.execute(name, args)
    assert.ok(r)
  }
})

test('Workspace layouts are portable, bounded and never set preferences implicitly', async () => {
  const W = editor.WorkspaceLayout
  const api = create()
  const entry = await api.execute('workspace_guide', { id: 'workspace' })
  assert.equal(entry.mcp.name, 'workspace_layout')
  const v = await api.execute('workspace_layout', {
    base: 'illustrate',
    name: 'Test',
    settings: { hidden: ['icons'], order: ['tools', 'text'], split: true, division: 42, right: 328 },
  })
  assert.equal(v.file.settings.start, 'tools')
  assert.equal(v.file.settings.order.length, 11)
  assert.equal(v.file.settings.dock, 'arrange')
  assert.equal(v.file.settings.right, 328)
  assert.deepEqual(W.read(JSON.parse(JSON.stringify(v.file))), v.file)
  assert.equal(W.preset().dock, 'closed')
  assert.equal(W.preset('illustrate').order[0], 'icons')
  for (const { id } of v.presets) assert.deepEqual(W.preset(id), W.guide({ base: id }).file.settings)
  for (const opts of [
    { order: ['icons', 'icons'] },
    { hidden: W.tabs },
    { dock: 'nothing' },
    { left: -1 },
    { secret: 1 },
    { division: 12 },
    { compact: 'yes' },
  ]) {
    assert.throws(() => W.options(opts))
    await assert.rejects(api.execute('workspace_layout', { settings: opts }))
  }
  assert.throws(() => W.read({ format: 'cellfolio.workspace', version: 2, name: 'X' }))
  assert.throws(() => W.preset('__proto__'))
  assert.throws(() => W.file(' ', {}))
})
