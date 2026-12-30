import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E, Artboards } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
const T = E.author.LayerTree,
  editor = E.author
const cmd = (op, options, ...ids) => ({ op, options, ...(ids.length ? { ids } : {}) })
const create = (id, ...ids) => cmd('group', { id, name: id.toUpperCase() }, ...ids)
const act = (action, id, other = {}, ...ids) =>
  cmd('layers', { action, ...(id ? { id } : {}), ...other }, ...ids)
const base = {
  name: 'Grouping',
  w: 1000,
  h: 700,
  things: ['a', 'b', 'c', 'd', 'e'].map((id, i) => ({
    id,
    x: 90 + 130 * i,
    y: 100,
    w: 80,
    h: 80,
    kind: 'rect',
    layerName: 'Layer ' + id,
    color: '#7754ED',
  })),
}
const edit = (d, ...commands) => editor.edit(d, commands).doc
const nest = edit(
  base,
  create('left', 'a', 'b'),
  create('right', 'c', 'd'),
  create('all', 'a', 'b', 'c', 'd'),
)
const item = (d, id) => d.things.find((o) => o.id === id)
const group = (d, id) => T.path(item(d, id)).map((g) => g.id)
test('Groups nest, rename and dissolve without replacing the original object names or stacking order', () => {
  assert.deepEqual(group(nest, 'a'), ['all', 'left'])
  assert.deepEqual(group(nest, 'd'), ['all', 'right'])
  assert.equal(T.describe(nest.things).groups, 3)
  assert.equal(T.describe(nest.things).roots[1].children[0].name, 'RIGHT')
  assert.deepEqual(
    nest.things.map((o) => o.id),
    ['a', 'b', 'c', 'd', 'e'],
  )
  const named = edit(nest, act('update', 'left', { name: 'Panel a', tag: 3 }))
  assert.equal(named.things[0].layerName, 'Layer a')
  assert.equal(named.things[1].folders[1].name, 'Panel a')
  const flat = edit(named, cmd('ungroup', { id: 'all' }))
  assert.deepEqual(group(flat, 'a'), ['left'])
  assert.equal(item(flat, 'b').folders[0].tag, 3)
  assert.deepEqual(group(flat, 'c'), ['right'])
  assert.deepEqual(group(edit(named, cmd('ungroup', { id: 'left' })), 'a'), ['all'])
  const none = edit(named, cmd('ungroup', { all: true }, 'a'))
  assert.deepEqual(none, E.validate(base))
  assert.deepEqual(E.validate(JSON.parse(JSON.stringify(named))), named)
})
test('Hidden and locked properties survive nesting, temporary parent visibility and ungrouping', () => {
  const d = edit(
    nest,
    cmd('hide', { value: true }, 'b'),
    cmd('lock', { value: true }, 'c'),
    act('update', 'left', { hidden: true }),
    act('update', 'all', { locked: true, hidden: true }),
  )
  assert.ok(d.things.slice(0, 4).every((o) => o.hidden && o.locked))
  const open = edit(
    E.validate(JSON.parse(JSON.stringify(d))),
    act('update', 'all', { locked: false, hidden: false }),
  )
  assert.ok(item(open, 'a').hidden && !item(open, 'a').locked)
  assert.equal(item(open, 'b').hidden, true)
  assert.equal(item(open, 'c').locked, true)
  assert.ok(!item(open, 'c').hidden && !item(open, 'd').locked)
  const clear = edit(open, act('update', 'left', { hidden: false }))
  assert.ok(!item(clear, 'a').hidden && item(clear, 'b').hidden)
  const removed = edit(open, cmd('ungroup', { id: 'left' }))
  assert.ok(!item(removed, 'a').hidden && item(removed, 'b').hidden)
  assert.throws(() => edit(d, act('dissolve', 'left')), /Unlock/)
  assert.throws(() => edit(d, cmd('move', { dx: 1 }, 'a')), /Unlock/)
})
test('Reorder, nest and release individual layers and complete branches atomically', () => {
  const next = edit(nest, act('move', 'left', { target: 'right', targetGroup: true }))
  assert.deepEqual(group(next, 'a'), ['all', 'right', 'left'])
  assert.deepEqual(
    next.things.map((o) => o.id),
    ['c', 'd', 'a', 'b', 'e'],
  )
  const leaf = edit(next, act('move', null, { target: 'left', targetGroup: true }, 'e'))
  assert.deepEqual(group(leaf, 'e'), ['all', 'right', 'left'])
  const above = edit(leaf, act('move', 'left', { target: 'd', where: 'below' }))
  assert.deepEqual(
    above.things.map((o) => o.id),
    ['c', 'a', 'b', 'e', 'd'],
  )
  const out = edit(above, act('move', 'left'))
  assert.deepEqual(group(out, 'a'), ['left'])
  assert.deepEqual(
    out.things.map((o) => o.id),
    ['c', 'd', 'a', 'b', 'e'],
  )
  const lonely = edit(out, act('release', null, {}, 'b'))
  assert.deepEqual(group(lonely, 'b'), [])
  assert.deepEqual(group(lonely, 'a'), ['left'])
  assert.deepEqual(editor.edit(leaf, [cmd('select', { group: 'left' })]).selection, ['a', 'b', 'e'])
  assert.deepEqual(editor.edit(leaf, [cmd('select', { match: 'Left' })]).selection, ['a', 'b', 'e'])
})
test('Duplication remaps all nested branch IDs, colors and individual hidden state', () => {
  const named = edit(nest, act('update', 'left', { tag: 4 }), cmd('hide', {}, 'b'))
  for (const copied of [
    Artboards.copy(named.things),
    edit(named, cmd('duplicate', {}, 'a', 'b', 'c', 'd', 'e')).things.slice(5),
  ]) {
    assert.equal(T.describe(copied).groups, 3)
    assert.notEqual(copied[0].group, 'all')
    assert.notEqual(copied[0].folders[1].id, 'left')
    assert.equal(copied[0].folders[1].id, copied[1].folders[1].id)
    assert.equal(copied[0].folders[1].tag, 4)
    assert.equal(copied[1].hidden, true)
  }
})
test('Moving across branches detaches partial ancestors without destroying a complete subgroup', () => {
  const next = edit(nest, create('other', 'a', 'b', 'c', 'e'))
  assert.deepEqual(group(next, 'a'), ['other', 'left'])
  assert.deepEqual(group(next, 'c'), ['other'])
  assert.deepEqual(group(next, 'd'), ['all', 'right'])
  const renamed = edit(next, act('update', 'left', { name: 'Cells' }))
  assert.equal(item(renamed, 'a').folders[1].name, 'Cells')
})
test('Invalid branches, inconsistent flags and hierarchy cycles do not mutate a source project', () => {
  const before = structuredClone(nest)
  for (const op of [
    act('move', 'all', { target: 'left', targetGroup: true }),
    act('move', 'left', { target: 'a', where: 'above' }),
    create('all', 'c', 'd'),
    act('update', 'right', { locked: 'no' }),
    act('move', 'wrong'),
  ])
    assert.throws(() => edit(nest, op))
  const bad = structuredClone(nest)
  bad.things[0].folders[0].name = 'Different'
  assert.throws(() => E.validate(bad), /one parent/)
  bad.things[0].folders[1].id = 'all'
  assert.throws(() => E.validate(bad), /nested/)
  assert.deepEqual(nest, before)
})
test('MCP returns nested groups and exports one branch without exporting siblings or modifying the source', async () => {
  const entries = new Map()
  const { execute } = service(
    E,
    {
      write: async (r) => entries.set(r.id, structuredClone(r)),
      read: async (k) => structuredClone(entries.get(k)),
    },
    'https://example.test',
  )
  const help = await execute('editor_guide', { command: 'layers' })
  assert.ok(help.actions.includes('move'))
  const r = await execute('edit_figure', {
    commands: [
      cmd('add', { objects: base.things }),
      create('left', 'a', 'b'),
      create('outer', 'a', 'b', 'c'),
    ],
  })
  const meta = await execute('inspect_figure', { id: r.id, layerTree: true })
  assert.equal(meta.layerTree.groups, 2)
  const g = await execute('export_figure', { id: r.id, group: 'left', format: 'svg', padding: 0 })
  assert.match(g.resource.text, /width="210"/)
  assert.equal((await execute('inspect_figure', { id: r.id })).count, 5)
})
test('Duplicating a leaf retains its parent, while duplicating a complete subgroup creates a new sibling', () => {
  const single = edit(nest, cmd('duplicate', {}, 'a')).things.at(-1)
  assert.deepEqual(T.path(single), T.path(nest.things[0]))
  const branch = edit(nest, cmd('duplicate', {}, 'a', 'b')).things.slice(-2)
  assert.equal(branch[0].group, 'all')
  assert.notEqual(branch[0].folders[1].id, 'left')
  assert.equal(branch[0].folders[1].id, branch[1].folders[1].id)
})
