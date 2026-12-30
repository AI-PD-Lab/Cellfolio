import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
const A = E.author,
  B = A.Artboards,
  M = A.MasterPages
const apply = (d, ...commands) => A.edit(d, commands).doc
const page = (action, opts = {}) => ({ op: 'artboard', options: { action, ...opts }, ids: [] })
const master = (action, opts = {}, ids = []) => ({
  op: 'master',
  options: { action, id: 'header', ...opts },
  ids,
})
const label = (id, x = 52, y = 30) => ({
  id,
  kind: 'text',
  x,
  y,
  w: 245,
  h: 45,
  fs: 19,
  color: '#11466b',
  text: 'Value',
})
const square = { id: 'shape', kind: 'rect', x: 32, y: 20, w: 335, h: 65, color: '#dbe3ff' }
const doc = E.validate({ name: 'Signal study', w: 880, h: 560, things: [square, label('caption')] })
const heading = {
  op: 'dataField',
  ids: ['caption'],
  options: { field: { pattern: '{{@artboard}} · {{@page}} / {{@pages}}' } },
}
const src = 'board-1'
const switching = (board) => page('switch', { board })
const base = apply(
  doc,
  heading,
  page('new', { id: 'left', name: 'First', width: 440, height: 640 }),
  page('new', { id: 'right', name: 'Second', width: 1200, height: 800 }),
  switching(src),
)
const create = master('create', {
  boards: ['left', 'right'],
  name: 'Header',
  values: { fit: 'width', anchor: 'tc' },
})
const linked = apply(base, create)
const board = (d, k) => B.page(d, k)
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
test('Inheritance follows source layers, stable identities and page-specific fields', () => {
  const p = board(linked, 'left')
  assert.equal(p.things[0].x, 16)
  assert.equal(p.things[1].fs, 9.5)
  assert.equal(p.things[1].text, 'First · 2 / 3')
  assert.ok(p.things.every((o) => o.locked))
  const state = structuredClone(linked)
  const moved = apply(linked, { op: 'move', ids: ['shape'], options: { dx: 4, dy: 8 } })
  assert.equal(board(moved, 'left').things[0].id, p.things[0].id)
  assert.equal(board(moved, 'left').things[0].x, 18)
  assert.equal(board(moved, 'left').things[0].y, 14)
  assert.ok(Math.abs(board(moved, 'right').things[0].x - (36 * 1200) / 880) < 1e-10)
  assert.deepEqual(linked, state)
  const live = apply(moved, { op: 'text', options: { text: 'New footer', x: 10, y: 488, id: 'footer' } })
  assert.equal(board(live, 'left').things[2].text, 'New footer')
  const narrow = apply(live, master('redefine', {}, ['caption', 'footer']))
  assert.deepEqual(narrow.masters[0].ids, ['caption', 'footer'])
  assert.equal(board(narrow, 'right').things.length, 2)
  const dropped = apply(narrow, { op: 'delete', ids: ['footer'] })
  assert.equal(board(dropped, 'right').things.length, 1)
  assert.deepEqual(E.validate(dropped), dropped)
})

test('Independent anchor, stacking, visibility, copied pages and resize', () => {
  const d = apply(
    linked,
    switching('left'),
    { op: 'text', options: { text: 'Local', id: 'local' } },
    master('apply', { values: { fit: 'actual', place: 'front', anchor: 'br', dx: -20, dy: 7 } }),
  )
  assert.equal(d.things[0].id, 'local')
  assert.equal(d.things[1].x, 32 + (440 - 880) - 20)
  assert.equal(d.things[1].y, 20 + (640 - 560) + 7)
  assert.ok(!d.things[0].locked)
  const off = apply(d, master('omit', { layers: ['shape'] }))
  assert.ok(off.things[1].hidden)
  assert.ok(!off.things[2].hidden)
  assert.ok(!board(off, 'right').things[0].hidden)
  const allOff = apply(off, master('hide'))
  assert.ok(allOff.things[2].hidden)
  const visible = apply(allOff, master('show'), master('restore', { layers: ['shape'] }))
  assert.ok(!visible.things.some((o) => o.hidden))
  const copy = apply(visible, page('duplicate', { id: 'left2', name: 'Other' }))
  assert.equal(copy.masters[0].targets.length, 3)
  assert.equal(copy.things.length, 3)
  assert.equal(copy.things[2].text, 'Other · 3 / 4')
  assert.notEqual(copy.things[1].group, visible.things[1].group)
  const sized = apply(copy, page('setup', { width: 600, height: 700, scale: true }))
  assert.equal(sized.things[1].x, 32 + 600 - 880 - 20)
  assert.equal(sized.things[1].y, 20 + 700 - 560 + 7)
  const unlinked = apply(sized, master('detach'))
  assert.ok(!unlinked.things[1].locked)
  assert.equal(unlinked.masters[0].targets.length, 2)
  const removed = apply(unlinked, master('remove', { boards: ['right'] }))
  assert.equal(board(removed, 'right').things.length, 0)
  const frozen = apply(removed, master('delete'))
  assert.ok(!frozen.masters)
  assert.equal(board(frozen, 'left').things.length, 3)
  assert.ok(!board(frozen, 'left').things[1].locked)
})

test('Delete source artboards without losing the visible content of inherited pages', () => {
  const d = apply(linked, page('delete', { board: src }))
  assert.ok(!d.masters)
  assert.equal(d.things.length, 2)
  assert.equal(d.things[1].text, 'First · 1 / 2')
  assert.ok(!d.things.some((o) => o.locked))
  assert.ok(!board(d, 'right').things.some((o) => o.locked))
  const one = apply(linked, page('delete', { board: 'right' }))
  assert.equal(one.masters[0].targets.length, 1)
  assert.equal(board(one, 'left').things[1].text, 'First · 2 / 2')
})

test('Nested groups and live mask references stay internal to the placement', () => {
  const d = apply(
    base,
    { op: 'group', ids: ['shape', 'caption'], options: { id: 'g', name: 'Title' } },
    { op: 'clip', ids: ['caption'], options: { source: 'shape' } },
    create,
  )
  const [a, b] = board(d, 'left').things
  assert.equal(b.clips[0].source, a.id)
  assert.equal(a.folders.length, 2)
  assert.notEqual(a.folders[1].id, 'g')
  assert.equal(a.folders[1].id, b.folders[1].id)
  const updated = apply(d, master('rename', { name: 'Page mark' }))
  assert.equal(board(updated, 'left').things[0].folders[1].id, a.folders[1].id)
  assert.equal(board(updated, 'left').things[0].folders[0].name, 'Master · Page mark')
  const separate = apply(updated, master('detach', { boards: ['left'] }))
  assert.equal(board(separate, 'left').things[0].group, a.folders[1].id)
  assert.equal(board(separate, 'left').things[1].clips[0].source, a.id)
  assert.throws(() => apply(d, master('redefine', {}, ['caption'])), /mask/)
})

test('Data merge repeats a record block and retains only one running header per sheet', () => {
  const s = A.Worksheets.asSheet({ headers: ['ID'], rows: [['Alpha'], ['Beta'], ['Gamma']] }, 'Data', 's')
  const data = apply(
    { ...linked, sheets: [s] },
    switching('left'),
    { op: 'text', options: { text: 'Local', x: 50, y: 120, w: 200, h: 30, id: 'local' } },
    { op: 'dataField', ids: ['local'], options: { field: { sheet: 's', pattern: '{{ID}}' } } },
    { op: 'mergeRecords', options: { layout: 'grid', rows: 2, columns: 1 } },
  )
  assert.equal(data.masters[0].targets.length, 4)
  assert.equal(data.things.length, 4)
  assert.equal(data.things[1].text, 'Data · 1 · 4 / 5')
  assert.deepEqual(
    data.things.slice(-2).map((o) => o.text),
    ['Alpha', 'Beta'],
  )
  assert.equal(B.records(data).at(-1).things.length, 3)
  assert.equal(B.records(data).at(-1).things[1].text, 'Data · 3 · 5 / 5')
})

test('Malformed membership, cyclical definitions and invalid settings cannot replace local layers', () => {
  for (const bad of [
    { anchor: 'bottom' },
    { fit: 'fill' },
    { dx: 1e9 },
    { unknown: 1 },
    { hidden: 'false' },
  ])
    assert.throws(() => apply(base, master('create', { boards: ['right'], values: bad })))
  assert.throws(() => apply(linked, master('apply', { boards: ['board-1'] })))
  assert.throws(() => apply(linked, switching('left'), master('create', { id: 'circle', boards: [src] })))
  assert.throws(() => apply(linked, master('omit', { boards: ['right'], layers: ['missing'] })))
  for (const corrupt of [
    (m) => (m.targets[0].links[1][1] = 'bogus'),
    (m) => (m.targets[0].links[0][1] = m.targets[0].links[1][1]),
    (m) => (m.targets[0].group = 'missing'),
    (m) => (m.board = 'left'),
    (m) => (m.targets[0].settings.dx = Infinity),
  ]) {
    const copy = structuredClone(linked)
    corrupt(copy.masters[0])
    assert.throws(() => E.validate(copy))
  }
})

test('Discover, apply and inspect master layouts via MCP and keep a separate parent', async () => {
  const api = service(E, memory(), 'http://127.0.0.1:4173')
  const g = await api.execute('editor_guide', { command: 'master' })
  assert.ok(g.actions.includes('redefine'))
  const parent = await api.execute('import_figure', { project: base })
  const revision = await api.execute('edit_figure', { id: parent.id, commands: [create] })
  assert.equal(revision.log[0].master, 'header')
  const info = await api.execute('inspect_figure', { id: revision.id, board: 'right' })
  assert.equal(info.masters[0].targets.length, 2)
  assert.equal(info.masters[0].targets[1].settings.fit, 'width')
  assert.equal((await api.read(parent.id)).doc.masters, undefined)
})
