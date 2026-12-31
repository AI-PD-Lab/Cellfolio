import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
import { handle, service } from '../server/api.mjs'
import { laboratoryTools } from '../scripts/laboratory.mjs'
import { scienceService } from '../scripts/science.mjs'
import release from '../package.json' with { type: 'json' }
const { GuideBook: G } = E.author
const base = 'http://127.0.0.1:4173'
const request = new Request(base + '/api/info')
const advertised = async (api) =>
  (await api.rpc({ id: 1, method: 'tools/list' })).result.tools.map((t) => t.name)

test('The guide is searchable and groups its core tasks with unique links', () => {
  assert.equal(new Set(G.topics.map((t) => t.id)).size, G.topics.length)
  assert.ok(G.topics.length >= 28)
  assert.equal(G.filter().length, G.topics.length)
  for (const key of Object.keys(G.groups)) assert.ok(G.filter('', key).length >= 1)
  for (const t of G.topics) {
    assert.ok(t.title && t.summary && t.steps.length >= 2)
    assert.ok(G.filter(t.title.toUpperCase(), t.group).includes(t))
    assert.ok(t.steps.every((s) => s.name && s.detail))
  }
  assert.ok(G.filter('cUrve compare', 'graphs').some((t) => t.id === 'fit'))
  assert.deepEqual(G.filter('impossibleTerm'), [])
})

test('Reading instructions requires no saved project, local files or computation', async () => {
  const api = service(E, null, base, {
    tools: laboratoryTools,
    run: () => {
      throw Error('should not load scientific tools')
    },
  })
  const learn = (args) => api.execute('learn_cellfolio', args)
  assert.ok((await learn({ group: 'work' })).topics.every((t) => t.group === 'work'))
  const sequence = await learn({ topic: 'steps' })
  assert.ok(sequence.steps.some((s) => s.tool === 'followPath' && s.open?.mcp?.command === 'storyboard'))
  const basic = await learn({ topic: 'first' })
  assert.deepEqual(basic.steps[0].open.mcp, { name: 'example_gallery' })
  assert.ok(basic.steps.every((s) => !s.open || s.open.name !== s.tool))
  assert.ok((await learn({ shortcuts: true })).shortcuts.some((s) => s.key === 'Mod+K'))
  await assert.rejects(learn({ topic: 'missing' }), /topic/)
  await assert.rejects(learn({ group: 'missing' }))
  const web = service(E, null, base)
  assert.ok(
    !(await web.execute('learn_cellfolio', { topic: 'fit' })).steps.some(
      (s) => s.open?.mcp?.name === 'analyze_figure',
    ),
  )
})
test('App information only reports capabilities for this installation', async () => {
  const response = await handle(request, E, null, base)
  assert.equal(response.status, 200)
  const info = await response.json()
  assert.deepEqual(info, {
    version: release.version,
    science: false,
    projects: false,
    tools: await advertised(service(E, null, base)),
    commands: E.author.commands(),
  })
  assert.ok(!info.tools.includes('desktop_exchange') && !info.tools.includes('process_image'))
  assert.ok(info.tools.includes('learn_cellfolio'))
  const desktop = await (
    await handle(request, E, {}, 'cellfolio://studio', { tools: laboratoryTools })
  ).json()
  assert.ok(desktop.tools.includes('desktop_exchange'))
})
test('Each desktop tutorial points to a real tool and advertises only connected MCP tools', async (t) => {
  const science = scienceService()
  if (!science) return t.skip('Requires a local science environment')
  t.after(() => science.close())
  const api = service(E, { assets: () => ({}) }, base, science)
  const installed = new Set(await advertised(api))
  const guide = await api.execute('editor_guide', {})
  assert.deepEqual(new Set(guide.installed), installed)
  const rows = new Map(
    [
      ...E.author.toolRows(),
      ...E.author.ToolIndex.science(await science.run('catalog'), await science.run('image_catalog')),
    ].map((r) => [r.id, r]),
  )
  const ids = new Set()
  for (const t of G.topics) {
    const tutorial = await api.execute('learn_cellfolio', { topic: t.id })
    for (const r of tutorial.more.concat(tutorial.steps.map((s) => s.open).filter(Boolean))) {
      assert.ok(rows.has(r.tool), 'Missing tool ' + r.tool)
      ids.add(r.tool)
      const row = rows.get(r.tool)
      assert.equal(r.name, row.title)
      if (row.mcp && installed.has(row.mcp.name)) assert.deepEqual(r.mcp, row.mcp)
      if (r.mcp) assert.ok(installed.has(r.mcp.name), r.mcp.name)
    }
  }
  assert.ok(ids.size >= 109)
})
