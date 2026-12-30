import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { engine as E } from '../scripts/common.mjs'
import { diskStore } from '../scripts/store.mjs'
import { service, bucketStore, handle } from '../server/api.mjs'

const S = E.author.ProjectShelf
const base = 'https://studio.example'
const folder = (s, id, name, parent = null) => S.apply(s, { action: 'create', name, id, parent })
const parents = () => folder(folder(S.empty(), 'main', 'Main text'), 'part', 'Curves', 'main')
const project = {
  name: 'Analysis',
  w: 500,
  h: 375,
  things: [{ kind: 'rect', id: 'block', x: 10, y: 15, w: 200, h: 300, color: '#6677ee' }],
}
const disk = async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'cf-gallery-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const store = diskStore(dir)
  const api = service(E, store, base)
  return { api, store, dir }
}
const organize = (s, ids, props) => S.apply(s, { action: 'organize', ids, ...props })
test('Folders, search and labels stay outside the figure, including nested lookups', () => {
  const state = organize(parents(), ['draft-1', 'draft-2'], {
    folder: 'part',
    favorite: true,
    tags: ['Data', 'DATA', '  Plot  '],
  })
  const changed = organize(state, ['draft-2'], {
    removeTags: ['plot'],
    addTags: ['Supplement'],
    favorite: false,
  })
  assert.deepEqual(S.from(state, 'draft-2'), { favorite: true, folder: 'part', tags: ['Data', 'Plot'] })
  assert.deepEqual(S.from(changed, 'draft-2'), { folder: 'part', tags: ['Data', 'Supplement'] })
  const docs = [
    { id: 'draft-1', name: 'Shape' },
    { id: 'draft-2', name: 'Report' },
    { id: 'draft-3', name: 'Notes' },
  ]
  assert.equal(docs.filter(S.matcher(changed, { folder: 'main' })).length, 0)
  assert.equal(docs.filter(S.matcher(changed, { folder: 'main', recursive: true })).length, 2)
  assert.equal(docs.find(S.matcher(changed, { folder: null })).id, 'draft-3')
  assert.equal(docs.find(S.matcher(changed, { tag: 'PLOT', favorite: true })).id, 'draft-1')
  assert.equal(docs.find(S.matcher(changed, { search: 'curves Main Data supp REP' })).id, 'draft-2')
  assert.deepEqual(S.annotate(changed, docs)[1].folderPath, ['Main text', 'Curves'])
  assert.deepEqual(
    S.overview(changed).folders.map((f) => f.count),
    [2, 2],
  )
  assert.ok(docs.every((o) => !o.folder))
})
test('A folder removal promotes direct children and cannot remove a figure', () => {
  const s = organize(folder(parents(), 'child', 'Figures', 'part'), ['A', 'B'], {
    folder: 'part',
    tags: ['Final'],
  })
  const next = S.apply(organize(s, ['A'], { folder: 'child' }), { action: 'remove', id: 'part' })
  assert.deepEqual(next.items, {
    A: { folder: 'child', tags: ['Final'] },
    B: { folder: 'main', tags: ['Final'] },
  })
  assert.equal(next.folders[1].parent, 'main')
  const top = S.apply(next, { action: 'remove', id: 'main' })
  assert.deepEqual(top.items.B, { tags: ['Final'] })
  assert.equal(top.folders[0].parent, null)
  assert.equal(s.folders.length, 3)
})
test('Validation prevents duplicate names, folder loops, missing files and accidental clearing of labels', () => {
  const s = parents()
  assert.throws(() => folder(s, 'duplicate', '  MAIN Text '), /exists/)
  assert.throws(() => folder(s, 'x', 'Loop', 'x'), /itself/)
  assert.throws(() => S.apply(s, { action: 'update', id: 'main', parent: 'part' }), /itself/)
  assert.throws(() => S.apply(s, { action: 'update', id: 'main', color: 'not a color' }), /color/)
  assert.throws(() => S.apply(s, { action: 'remove', id: 'main', revision: 0 }), /changed/)
  assert.throws(() => organize(s, ['a', 'a'], { tags: [] }), /once/)
  assert.throws(() => organize(s, ['__proto__'], { tags: [] }), /ID/)
  assert.throws(() => organize(s, ['a'], { folder: 'missing' }), /folder/)
  assert.throws(() => organize(s, ['a'], { tags: 'title' }), /labels/)
  assert.throws(() => organize(s, ['a'], { favorite: 1 }), /true/)
  assert.throws(() => organize(s, ['a'], { private: 'value' }), /Unknown/)
  assert.throws(() => organize(s, ['a'], {}), /label/)
  let deep = S.empty()
  for (let n = 0; n < 12; n++) deep = folder(deep, 'd' + n, 'Study', n ? 'd' + (n - 1) : null)
  assert.throws(() => folder(deep, 'd12', 'Study', 'd11'), /12/)
})
test('JSON-RPC organizes a batch without touching project bytes, including revisions, trash and restore', async (t) => {
  const { api, dir } = await disk(t)
  const old = await api.save(project, 'Studio'),
    next = await api.save({ ...project, name: 'Figure 2' }, 'MCP', old.id)
  const snapshot = await readFile(path.join(dir, old.id + '.json'), 'utf8')
  const call = async (name, args) => {
    const r = await api.rpc({ id: 42, method: 'tools/call', params: { name, arguments: args } })
    assert.ok(!r.result.isError, r.result.content[0].text)
    return JSON.parse(r.result.content[0].text)
  }
  const f = await call('manage_project_folder', { action: 'create', name: 'Paper', color: '#114499' })
  const folder = f.created.id
  const result = await call('organize_figures', {
    ids: [old.id, next.id],
    folder,
    tags: ['Editorial'],
    favorite: true,
    revision: f.revision,
  })
  assert.equal(result.figures.length, 2)
  const projects = await call('list_figures', { folder, favorite: true, tag: 'editorial' })
  assert.equal(projects.figures.length, 2)
  assert.equal(projects.figures.find((o) => o.id === next.id).parent, old.id)
  assert.equal((await call('list_project_folders', {})).folders[0].count, 2)
  assert.equal((await call('list_figures', { favorite: false })).figures.length, 0)
  assert.equal(await readFile(path.join(dir, old.id + '.json'), 'utf8'), snapshot)
  await call('manage_figure', { id: old.id, action: 'trash' })
  assert.equal((await call('list_figures', { favorite: true })).figures.length, 1)
  assert.equal((await call('list_figures', { favorite: true, trash: true })).figures[0].id, old.id)
  await call('manage_figure', { id: old.id, action: 'restore' })
  const again = service(E, diskStore(dir), base)
  assert.equal((await again.list()).figures.filter((r) => r.folder === folder).length, 2)
  assert.deepEqual((await again.read(old.id)).doc, JSON.parse(snapshot).doc)
  await assert.rejects(
    again.execute('organize_figures', {
      ids: [old.id, '0000000000000-' + crypto.randomUUID()],
      folder: null,
    }),
    /unavailable/,
  )
  assert.equal((await again.list()).figures.filter((r) => r.folder === folder).length, 2)
})
test('Two clients editing a shared library cannot silently replace each other’s changes', async (t) => {
  const { api, dir } = await disk(t)
  const other = service(E, diskStore(dir), base)
  const submit = (client, name) =>
    client.execute('manage_project_folder', { action: 'create', name, revision: 0 })
  const res = await Promise.allSettled([submit(api, 'A'), submit(other, 'B')])
  assert.equal(res.filter((e) => e.status === 'fulfilled').length, 1)
  assert.match(res.find((e) => e.status === 'rejected').reason.message, /changed/)
  await assert.rejects(submit(api, 'C'), /changed/)
  const start = await other.execute('list_project_folders')
  await api.execute('manage_project_folder', { action: 'create', name: 'C', revision: start.revision })
  assert.equal((await other.execute('list_project_folders')).folders.length, 2)
  assert.deepEqual(await readdir(dir), ['workspace.json'])
})
test('Workspace actions are isolated between users of a hosted store', async () => {
  const data = new Map()
  const bucket = {
    async put(key, value, meta) {
      const o = data.get(key),
        cond = meta.onlyIf
      if (cond?.etagMatches && cond.etagMatches !== o?.etag) return null
      if (cond instanceof Headers && cond.get('if-none-match') === '*' && o) return null
      const next = { etag: crypto.randomUUID(), json: async () => JSON.parse(value), ...meta }
      data.set(key, next)
      return next
    },
    get: async (k) => data.get(k),
    async list({ prefix }) {
      return { objects: [...data].filter(([k]) => k.startsWith(prefix)).map(([, v]) => v) }
    },
  }
  const a = bucketStore(bucket, 'a'),
    b = bucketStore(bucket, 'a/b')
  const address = base + '/api/figures?library=1'
  const request = (store, body, origin = base) =>
    handle(
      new Request(
        address,
        body
          ? {
              method: 'POST',
              headers: { origin, 'Content-Type': 'application/json' },
              body: JSON.stringify(body),
            }
          : {},
      ),
      E,
      store,
    )
  assert.equal((await request(null)).status, 401)
  const f = { action: 'create', name: 'Private' }
  assert.equal((await request(a, f, 'https://different.example')).status, 403)
  const state = await (await request(a, f)).json()
  assert.equal(state.folders.length, 1)
  assert.equal((await (await request(b)).json()).folders.length, 0)
  const saved = await service(E, a, base).save(project, 'Studio')
  const update = { action: 'organize', ids: [saved.id], tags: ['Source'] }
  assert.equal((await request(b, update)).status, 400)
  assert.equal((await request(a, update)).status, 200)
  assert.equal((await a.list()).figures.length, 1)
  assert.equal((await b.list()).figures.length, 0)
  assert.equal(await a.writeShelf(S.empty(), null), false)
  assert.equal(await a.writeShelf(S.empty(), 'outdated'), false)
  assert.deepEqual((await a.readShelf()).data.items[saved.id], { tags: ['Source'] })
})
