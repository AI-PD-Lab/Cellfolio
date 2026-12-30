import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
const A = E.author,
  R = A.Review
const fig = () =>
  E.validate({
    name: 'Trial',
    w: 800,
    h: 650,
    things: [{ kind: 'ellipse', id: 'cell', x: 180, y: 170, w: 155, h: 155, color: '#BAA9FF' }],
  })
const execute = (d, ...commands) => A.edit(d, commands).doc
const review = (action, data = {}) => ({ op: 'review', options: { thread: 'q1', action, ...data } })
const annotated = () =>
  execute(fig(), review('add', { text: 'Please review this label.', by: 'Reviewer', layer: 'cell' }))
test('A layer pin follows its layer, falls back to the last page position and stays out of artwork', () => {
  const d = annotated(),
    f = execute(d, { op: 'move', ids: ['cell'], options: { dx: 30, dy: 50 } })
  assert.equal(d.threads[0].x, 257.5)
  assert.equal(f.threads[0].x, 287.5)
  assert.equal(f.threads[0].y, 297.5)
  const g = execute(f, { op: 'delete', ids: ['cell'] })
  assert.equal(g.threads[0].x, 287.5)
  assert.equal(g.threads[0].anchor, undefined)
  assert.equal(A.Artboards.page(g).threads, undefined)
  assert.ok(!JSON.stringify(A.Artboards.items(f)).includes('Please review'))
  assert.doesNotMatch(JSON.stringify(A.Versions.compare(fig(), d)), /Please review/)
  assert.equal(A.Versions.compare(fig(), d).changes[0].kind, 'comment')
})
test('Personal labels, replies, corrections, resolving, filtering, migrations and deletion', () => {
  const d = execute(
    annotated(),
    review('assign', { assignee: 'Editor' }),
    review('reply', { by: 'Author', text: 'Good.' }),
    review('resolve'),
  )
  assert.deepEqual(R.stats(d), { threads: 1, open: 0, resolved: 1, messages: 2 })
  assert.equal(R.list(d, { status: 'open' }).total, 0)
  assert.equal(R.list(d, { status: 'resolved', query: 'Editor label' }).total, 1)
  const message = d.threads[0].messages[1].id
  const updated = execute(d, review('edit', { message, text: 'Checked.' }), review('reopen'))
  assert.match(R.report(updated), /Checked\./)
  assert.ok(updated.threads[0].messages[1].edited)
  const moved = execute(
    updated,
    { op: 'artboard', options: { action: 'new', id: 'other' } },
    review('move', { x: 30, y: 20 }),
    review('deleteReply', { message }),
  )
  assert.equal(R.list(moved, { board: 'other' }).total, 1)
  assert.equal(moved.threads[0].messages.length, 1)
  const reduced = execute(moved, { op: 'artboard', options: { action: 'delete', board: 'other' } })
  assert.equal(reduced.threads[0].board, 'board-1')
  assert.equal(reduced.threads[0].detached, true)
  assert.equal(execute(reduced, review('remove')).threads, undefined)
})
test('Invalid edits, malformed messages and duplicate IDs cannot mutate a thread', () => {
  const d = annotated()
  for (const step of [
    review('edit', { text: ' ' }),
    review('reply', { text: 'a'.repeat(2001) }),
    review('move', { x: -10, y: 15 }),
    review('move', { layer: 'missing' }),
    review('add', { text: 'duplicate' }),
    review('deleteReply', { message: d.threads[0].messages[0].id }),
  ])
    assert.throws(() => execute(d, step))
  assert.equal(d.threads[0].messages.length, 1)
  assert.throws(() => E.validate({ ...d, threads: d.threads.map((t) => ({ ...t, messages: [] })) }))
  assert.throws(() =>
    E.validate({ ...d, threads: d.threads.map((t) => ({ ...t, anchor: { ...t.anchor, u: Infinity } })) }),
  )
})
test('MCP returns comment IDs and explicitly queried messages while ordinary inspections stay succinct', async () => {
  const entries = new Map()
  const api = service(
    E,
    {
      write: async (r) => entries.set(r.id, structuredClone(r)),
      read: async (k) => structuredClone(entries.get(k)),
    },
    'http://127.0.0.1:4173',
  )
  const initial = await api.save(fig(), 'Studio')
  const edited = await api.execute('edit_figure', {
    id: initial.id,
    commands: [
      { op: 'icon', as: 'emoji', options: { key: 'tc', x: 22, y: 130, w: 120 } },
      {
        op: 'review',
        options: { action: 'add', layer: '@emoji', text: 'Check wording <strong>please</strong>' },
      },
    ],
  })
  assert.ok(edited.log[1].thread)
  const info = await api.execute('inspect_figure', { id: edited.id })
  assert.equal(info.review.open, 1)
  assert.doesNotMatch(JSON.stringify(info), /Check wording/)
  const review = await api.execute('review_threads', { id: edited.id, thread: edited.log[1].thread })
  assert.equal(review.items[0].anchor.layer, edited.named.emoji[0])
  assert.match(review.items[0].messages[0].text, /Check wording/)
  assert.equal((await api.execute('review_threads', { id: initial.id })).total, 0)
})
