import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { engine as E } from '../scripts/common.mjs'
import { service, handle, bucketStore } from '../server/api.mjs'
import { diskStore } from '../scripts/store.mjs'
const A = E.author,
  M = A.ArtworkKit
const run = (d, ...cmds) => A.edit(d, cmds).doc
const asset = (artwork, values = {}) => ({ op: 'asset', options: { artwork, ...values } })
const origin = 'http://127.0.0.1:4173'
const start = async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cellfolio-art-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const store = diskStore(dir)
  return { store, ...service(E, store, origin) }
}
const rect = (id, x, color = '#4455ee') => ({ kind: 'rect', id, x, y: 60, w: 160, h: 130, color })
const label = (id, x, text = 'First heading') => ({
  kind: 'text',
  x,
  y: 200,
  w: 270,
  h: 50,
  text,
  id,
  fs: 19,
  color: '#223344',
  align: 'start',
})
const base = E.validate({
  name: 'Illustration',
  w: 730,
  h: 460,
  things: [rect('r', 45), label('l', 60), rect('m', 230, '#e09930')],
})
const keys = ['r', 'l']
test('Copies of a complete labeled drawing place with fresh IDs, groups and size controls', () => {
  const d = E.fromTemplate('car-t', 'CAR T')
  const s = M.capture(E, d, undefined, { name: 'Detail' })
  assert.equal(s.things.length, d.things.length)
  const { doc, selection } = A.edit(d, [asset(s, { width: 380, x: 370, y: 200 })])
  const placed = doc.things.filter((o) => selection.includes(o.id))
  assert.equal(placed.length, d.things.length)
  const b = A.geometry.box(placed)
  assert.ok(Math.abs(b.x + b.w / 2 - 370) < 1 && Math.abs(b.w - 380) < 1)
  assert.equal(new Set(placed.map((o) => o.group)).size, 1)
  assert.equal(placed[0].folders[0].name, 'Detail')
  const c = run(base, asset(M.capture(E, base, keys), { symbol: true, group: false, angle: 13, fit: true }))
  assert.equal(c.things[3].symbol.id, c.things[4].symbol.id)
  assert.equal(c.things[3].rot, 13)
  assert.equal(c.things[3].group, undefined)
  assert.throws(() => M.capture(E, base, ['r', 'missing']))
  assert.throws(() => run(base, asset(s, { scale: 0 })), /positive/)
  assert.throws(() => run(base, asset(s, { width: 200, scale: 1 })), /width/)
})
test('Keep mask sources, internal symbols and named paints private to each placed copy', () => {
  const cut = run(base, { op: 'clip', ids: ['r'], options: { source: 'm' } })
  const snippet = M.capture(E, cut, ['r'])
  assert.equal(snippet.things.length, 2)
  const [r, m] = snippet.things
  assert.ok(r.clips[0].stencil)
  assert.equal(r.clips[0].source, m.id)
  const c = run(cut, asset(snippet))
  assert.equal(c.things[3].clips[0].source, c.things[4].id)
  const d = run(
    base,
    {
      op: 'swatch',
      ids: ['r'],
      options: { action: 'add', name: 'Treatment', id: 'primary', apply: true, color: '#aa0000' },
    },
    { op: 'symbol', ids: keys, options: { action: 'create', id: 'unit', name: 'Unit' } },
    { op: 'duplicate', ids: keys, options: { dx: 280, dy: 35 } },
  )
  const s = M.capture(E, d)
  const u = run(d, asset(s))
  assert.equal(u.swatches.length, 2)
  const added = u.things.slice(d.things.length)
  assert.equal(added[0].symbol.id, added[3].symbol.id)
  assert.notEqual(added[0].symbol.id, 'unit')
  assert.notEqual(added[0].symbol.instance, added[3].symbol.instance)
  assert.equal(added[0].inks.color, u.swatches[1].id)
  assert.notEqual(added[0].inks.color, 'primary')
  const v = run(u, { op: 'swatch', options: { action: 'update', id: 'primary', color: '#aabcde' } })
  assert.equal(v.things[d.things.length].color.toLowerCase(), '#aa0000')
})
test('Type books preserve local overrides, next styles and inherited character styles without name collisions', () => {
  const style = (action, options = {}) => ({ op: 'textStyle', ids: ['l'], options: { action, ...options } })
  const d = run(
    base,
    style('install'),
    style('apply', { id: 'style-journal-title', thenNext: true }),
    style('apply', { id: 'style-journal-accent', start: 2, end: 6 }),
  )
  const s = M.capture(E, d, ['l'])
  const v = run(d, asset(s), asset(s))
  assert.equal(v.typeStyles.length, d.typeStyles.length + 2 * s.typeStyles.length)
  assert.equal(new Set(v.typeStyles.map((t) => t.name)).size, v.typeStyles.length)
  assert.equal(A.TypeStyles.unused(s).length, 0)
  const ids = new Set(d.typeStyles.map((t) => t.id))
  assert.ok(A.TypeStyles.refs(v.things[3]).every((r) => !ids.has(r.id)))
  const after = run(v, style('update', { id: 'style-journal-title', values: { fs: 45 } }))
  assert.deepEqual(after.things[3].typeset, v.things[3].typeset)
  assert.notDeepEqual(after.things[1].typeset, v.things[1].typeset)
})
test('A partial story keeps the selected frame contents only. Whole stories continue to flow.', () => {
  const d = run(
    { ...base, things: [label('a', 20, 'Sentence. '.repeat(21) + 'Last line.'), label('b', 320)] },
    { op: 'story', ids: ['a', 'b'], options: { action: 'link' } },
  )
  const { from, to } = d.things[1].flow
  assert.ok(from > 0 && to > from)
  const one = M.capture(E, d, ['b'])
  assert.equal(one.things[0].flow, undefined)
  assert.equal(one.things[0].text, d.things[1].text.slice(from, to))
  const v = run(d, asset(M.capture(E, d)))
  assert.equal(v.things[2].flow.id, v.things[3].flow.id)
  assert.notEqual(v.things[2].flow.id, d.things[0].flow.id)
})
const datapage = () => {
  const sheet = (id, name) =>
    A.Worksheets.asSheet(
      {
        headers: ['Visit', 'N'],
        rows: [
          [1, 3],
          [2, 4],
          [3, 7],
        ],
      },
      name,
      id,
    )
  const d = { ...base, sheets: [sheet('a', 'Counts'), sheet('b', 'Private')] }
  const v = { series: [{ shape: 'linepoints', x: 0, y: 1, sheet: 'a' }] }
  return run(
    d,
    { op: 'seriesGraph', options: { id: 'g', values: v } },
    { op: 'table', options: { id: 't', sheet: 'a' } },
  )
}
test('Worksheet-linked plots and tables become independent snapshots by default, or keep just their sources', () => {
  const d = datapage()
  const s = M.capture(E, d, ['g', 't'])
  assert.ok(!s.sheets && !s.things[0].chart.composition && !s.things[1].table.link)
  assert.ok(s.things[0].chart.plot)
  assert.equal(JSON.stringify(s).includes('Private'), false)
  const live = M.capture(E, d, ['g', 't'], { includeData: true })
  assert.equal(live.sheets.length, 1)
  const v = run(d, asset(live), asset(live))
  assert.equal(v.sheets.length, 4)
  for (const [i, t] of v.sheets.slice(2).entries()) {
    assert.equal(t.name, 'Counts ' + (i + 2))
    assert.equal(v.things[5 + i * 2].chart.composition.series[0].sheet, t.id)
    assert.equal(v.things[6 + i * 2].table.link.sheet, t.id)
  }
  assert.equal(d.sheets.length, 2)
})
test('Storage is separate from project history and shared between desktop, HTTP and MCP', async (t) => {
  const { store, save, execute, list, read } = await start(t)
  const { id } = await save(datapage(), 'Studio')
  const s = await execute('save_asset', {
    id,
    ids: ['g', 't'],
    name: 'Values',
    folder: 'Results',
    tags: ['control', 'dose'],
    includeData: true,
  })
  assert.equal(s.sheetCount, 1)
  assert.equal((await list()).figures.length, 1)
  await assert.rejects(read(s.id))
  const api = (req) =>
    handle(
      new Request(origin + '/api/assets', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(req),
      }),
      E,
      store,
      origin,
    )
  const response = await api({ op: 'manage', assetId: s.id, action: 'update', favorite: true })
  assert.equal(response.status, 200)
  const q = await execute('list_assets', { favorite: true, query: 'DOse value' })
  assert.equal(q.assets.length, 1)
  const assetId = q.assets[0].id
  const inspect = await execute('inspect_asset', { assetId })
  assert.equal(inspect.artwork, undefined)
  assert.equal(inspect.layers.length, 2)
  const preview = await execute('place_asset', { assetId, id, artworkWidth: 240, dryRun: true })
  assert.ok(preview.dryRun)
  assert.equal((await list()).figures.length, 1)
  const copy = await execute('place_asset', { assetId, id, artworkWidth: 210 })
  assert.notEqual(copy.id, id)
  assert.equal((await read(copy.id)).doc.sheets.length, 3)
  assert.equal((await read(id)).doc.sheets.length, 2)
  await execute('manage_asset', { assetId, action: 'trash' })
  await assert.rejects(execute('place_asset', { assetId }), /find/)
  assert.equal((await execute('list_assets', { trash: true })).assets.length, 1)
  await execute('manage_asset', { assetId, action: 'restore' })
  const f = await execute('manage_asset', { assetId, action: 'duplicate' })
  assert.notEqual(f.id, assetId)
  assert.equal(f.name, 'Values copy')
  const { kit } = await execute('export_assets', { assetIds: [assetId, f.id] })
  const imported = await execute('import_assets', { kit })
  assert.equal(imported.assets.length, 2)
  assert.equal((await execute('list_assets', {})).assets.length, 4)
})
test('Invalid kit data cannot partially import or reach outside the current workspace', async (t) => {
  const { execute, artwork } = await start(t)
  const pack = {
    format: M.format,
    entries: [
      { name: 'Chart', doc: datapage() },
      { name: 'Bad', doc: {} },
    ],
  }
  await assert.rejects(execute('import_assets', { kit: pack }))
  assert.equal((await artwork.list({})).assets.length, 0)
  await assert.rejects(artwork.get('../../unsafe'))
  await assert.rejects(execute('import_assets', { kit: { format: 'unknown' } }))
  pack.entries.pop()
  const { assets } = await execute('import_assets', { kit: pack })
  const entry = await artwork.get(assets[0].id)
  assert.ok(!entry.doc.sheets && !entry.doc.things.at(-1).table.link)
  await assert.rejects(execute('manage_asset', { assetId: entry.id, action: 'update', includeData: true }))
})
test('The hosted library is scoped to the signed-in user and uses independent metadata', async () => {
  const objects = new Map()
  const bucket = {
    put: async (k, v, m) => objects.set(k, { ...m, json: () => JSON.parse(v) }),
    get: async (k) => objects.get(k),
    list: async ({ prefix }) => ({
      objects: [...objects].filter(([k]) => k.startsWith(prefix)).map(([, v]) => v),
    }),
  }
  const user = (name) => service(E, bucketStore(bucket, name), origin)
  const a = user('A'),
    b = user('B')
  const r = await a.artwork.run({ op: 'save', doc: base, name: 'Label' })
  assert.equal((await a.artwork.list({})).assets.length, 1)
  assert.equal((await a.list()).figures.length, 0)
  assert.equal((await b.artwork.list({})).assets.length, 0)
  await assert.rejects(b.artwork.get(r.id))
})
