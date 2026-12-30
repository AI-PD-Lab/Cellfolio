import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
import { service, handle } from '../server/api.mjs'
const V = E.author.Versions
const page = () =>
  E.validate({
    name: 'Trial',
    w: 800,
    h: 650,
    things: [
      {
        kind: 'text',
        x: 10,
        y: 15,
        w: 170,
        h: 44,
        fs: 19,
        text: 'Unchanged',
        id: 'caption',
        color: '#AACCFF',
      },
      { kind: 'ellipse', id: 'cell', x: 180, y: 170, w: 155, h: 155, color: '#BAA9FF' },
      {
        kind: 'text',
        x: 15,
        y: 16,
        w: 90,
        h: 42,
        fs: 24,
        text: 'hidden label',
        id: 'private',
        hidden: true,
      },
    ],
  })
const origin = 'https://studio.example'
function projectStore() {
  const contents = new Map()
  return {
    read: async (id) => structuredClone(contents.get(id)?.r),
    write: async (r, meta) => contents.set(r.id, { r: structuredClone(r), meta }),
    list: async () => ({ figures: [...contents.values()].map((v) => v.meta) }),
  }
}
test('Version comparison reports layer fields and order without image or sheet payloads', () => {
  const a = page(),
    b = page()
  a.sheets = [{ id: 'one', name: 'Sheet', rows: [['private row']] }]
  b.sheets = [{ id: 'one', name: 'Sheet', rows: [['other cell']] }]
  a.things[1].imageLab = { bytes: 'private pixels' }
  b.things[1].imageLab = { bytes: 'other image' }
  b.things[0].x += 80
  b.things.reverse()
  b.things[0].text = 'confidential'
  const r = V.compare(a, b)
  assert.equal(r.counts.changed, 4)
  assert.equal(r.counts.reordered, 1)
  assert.equal(r.total, 5)
  assert.ok(r.changes.find((v) => v.id === 'cell').fields.includes('imageLab'))
  assert.doesNotMatch(
    JSON.stringify(r),
    /private pixels|private row|hidden label|confidential|other image|other cell/,
  )
  assert.equal(V.compare(a, b, { offset: 1, limit: 2 }).nextOffset, 3)
  assert.throws(() => V.compare(a, b, { limit: 0 }))
  assert.throws(() => V.compare(a, b, { board: 'unknown' }))
  const f = page(),
    copy = page()
  copy.things[1].flip = false
  assert.equal(V.compare(f, copy).total, 0)
  copy.things[1].y = 30
  assert.match(V.title(V.compare(f, copy)), /^Moved/)
})
test('Switching active artboards does not change content and board filters limit the result', () => {
  const current = E.author.edit(page(), [
    { op: 'artboard', options: { action: 'new', name: 'Page 2', id: 'other' } },
  ]).doc
  const alt = E.author.Artboards.choose(current, 'board-1')
  assert.equal(V.compare(current, alt).total, 0)
  const next = E.author.edit(current, [{ op: 'text', options: { text: 'New caption' } }]).doc
  assert.equal(V.compare(alt, next, { board: 'board-1' }).total, 0)
  assert.equal(V.compare(alt, next).counts.added, 1)
})
test('A saved version becomes the parent of independent Studio and MCP branches', async () => {
  const store = projectStore()
  const api = service(E, store, origin)
  const d = page()
  const a = await api.save(d, 'Studio')
  const b = await api.execute('edit_figure', {
    id: a.id,
    name: 'Edited',
    commands: [{ op: 'move', ids: ['cell'], options: { dx: 10 } }],
  })
  const post = (parent) =>
    handle(
      new Request(origin + '/api/figures?parent=' + encodeURIComponent(parent), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(d),
      }),
      E,
      store,
    )
  assert.equal((await post('bad id')).status, 400)
  const c = await (await post(a.id)).json()
  assert.equal(c.parent, a.id)
  const z = await api.save(d, 'Studio')
  const inherited = await api.execute('figure_history', { id: b.id })
  assert.equal(inherited.ancestors[0].id, a.id)
  const history = await api.execute('figure_history', { id: a.id })
  assert.deepEqual(
    history.children.map((v) => v.id),
    [b.id, c.id],
  )
  const related = V.related((await store.list()).figures, b.id)
  assert.equal(related.length, 3)
  assert.ok(related.every((v) => v.id !== z.id))
  const result = await api.execute('compare_figures', { id: b.id })
  assert.equal(result.before.id, a.id)
  assert.equal(result.after.id, b.id)
  assert.ok(result.changes.some((v) => v.id === 'cell' && v.fields.includes('x')))
  await assert.rejects(api.execute('compare_figures', { id: z.id }))
  await assert.rejects(api.execute('figure_history', { id: z.id, depth: 100 }))
  const same = await api.execute('compare_figures', { id: c.id, before: a.id })
  assert.equal(same.total, 0)
})
