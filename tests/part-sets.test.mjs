import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
const A = E.author,
  P = A.PartSets
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
const cell = { kind: 'icon', key: 'b357', id: 'cell', x: 10, y: 15, w: 240, h: 230 }
const page = (o = cell) => E.validate({ name: 'Part selections', w: 620, h: 360, things: o ? [o] : [] })
const cmd = (options) => ({ op: 'partSet', ids: ['cell'], options })
const edit = (o, ...args) => A.edit(page(o), args.map(cmd)).doc.things
const save = { action: 'save', name: 'Core', group: 'Nucleus' }
const set = { name: 'Core', slots: [1, 4, 5, 6, 9, 10] }
const body = { action: 'save', name: 'Body', slots: [2, 0, 1] }
test('Selections stay with the icon, can overlap and have distinct case-insensitive names', () => {
  const [o] = edit(cell, save, body)
  assert.deepEqual(o.partSets, [set, { name: 'Body', slots: [0, 1, 2] }])
  assert.deepEqual(page(JSON.parse(JSON.stringify(o))).things[0], o)
  assert.throws(() => edit(o, { ...body, name: 'core' }), /already/)
  const [next] = edit(
    o,
    { action: 'replace', name: 'cORE', slots: [4, 5] },
    { action: 'rename', name: 'Core', newName: 'Finish' },
    { action: 'remove', name: 'body' },
  )
  assert.deepEqual(next.partSets, [{ name: 'Finish', slots: [4, 5] }])
  assert.equal(next.parts, undefined)
  assert.deepEqual(o.partSets[0], set)
  assert.equal(edit(next, { action: 'remove', name: 'finish' })[0].partSets, undefined)
})
test('Part values, including locks, are applied to all members in one transaction', () => {
  const [o] = edit(cell, save, {
    action: 'edit',
    name: 'Core',
    values: { shade: -30, locked: true, opacity: 0.5 },
  })
  assert.equal(Object.keys(o.parts).length, 6)
  assert.equal(o.parts[6].locked, true)
  assert.throws(() => edit(o, { action: 'edit', slots: [0, 1], values: { tint: '#C27396' } }), /Unlock/)
  assert.equal(o.parts[0], undefined)
  const [unlocked] = edit(
    o,
    { action: 'edit', group: 'Nucleus', values: { locked: false } },
    { action: 'edit', name: 'Core', values: { clear: ['shade'] } },
  )
  assert.deepEqual(unlocked.parts[5], { opacity: 0.5 })
})
test('Copy and separate keep editable source coordinates, hidden overrides and named sets', async () => {
  for (const action of ['copy', 'separate']) {
    const [o, c] = edit(
      { ...cell, group: 'outside', parts: { 5: { fill: '#ABCDEF' }, 1: { hidden: true } } },
      save,
      { action, name: 'Core', dx: 20, dy: 25 },
    )
    assert.deepEqual(c.partSets, [set])
    assert.equal(c.parts[5].fill, '#ABCDEF')
    assert.ok(c.parts[1].hidden)
    assert.ok(!c.parts[5].hidden)
    assert.ok(c.parts[0].hidden)
    assert.equal(!!o.parts[5].hidden, action === 'separate')
    assert.equal(c.group, undefined)
    assert.equal(c.layerName, 'Core')
    assert.equal(c.x, 30)
    assert.equal(c.y, 40)
    assert.notEqual(c.id, o.id)
    assert.ok((await E.graphics().svg(page(c))).includes('svg'))
  }
  assert.throws(
    () => edit(cell, { action: 'separate', slots: Array.from({ length: 11 }, (_, i) => i) }),
    /visible/,
  )
})
test('Part sets follow stable IDs as an adjustable drawing gains or loses elements', () => {
  const source = A.edit(page(null), [{ op: 'illustration', options: { preset: 'bio_animal', id: 'cell' } }])
    .doc.things[0]
  const part = (t) => A.BioDesign.inspect(t).parts.find((q) => q.key === 'nucleus.nuclear-envelope.0')
  const [o] = edit(source, { action: 'save', name: 'Core', slots: [part(source).slot] })
  const change = (opts) =>
    A.edit(page(o), [{ op: 'illustration', ids: ['cell'], options: opts }]).doc.things[0]
  const next = change({ action: 'update', values: { granules: 1 } })
  assert.notEqual(part(o).slot, part(next).slot)
  assert.deepEqual(next.partSets[0].slots, [part(next).slot])
  assert.equal(change({ action: 'reset' }).partSets, undefined)
  assert.equal(change({ action: 'change', preset: 'bio_antibody' }).partSets, undefined)
})
test('Malformed selections and nonexistent indices cannot be applied', () => {
  for (const arg of [
    { slots: [] },
    { slots: [0, 0] },
    { slots: [-1] },
    { slots: [11] },
    { slots: [0.5] },
    { slots: [1], name: '' },
    { group: 'No group' },
    { group: 'Nucleus', slots: [5] },
    { action: 'remove' },
  ])
    assert.throws(() => edit(cell, { name: 'X', ...arg }))
  assert.throws(
    () => P.validate(Array.from({ length: 129 }, (_, j) => ({ name: 'x' + j, slots: [0] }))),
    /128/,
  )
  assert.throws(() => page({ ...cell, partSets: [{ name: 'x', slots: ['1'] }] }))
  assert.throws(() => edit({ ...cell, locked: true }, body), /lock/i)
  assert.throws(
    () => edit(cell, { action: 'edit', slots: [1, 2], values: { d: 'M0 0L10 10' } }),
    /one part/,
  )
})
test('MCP can create, inspect and extract named selections directly from a library drawing', async () => {
  const { execute } = service(E, memory(), 'http://127.0.0.1:4173')
  const guide = await execute('editor_guide', { command: 'partSet' })
  assert.ok(guide.actions.includes('separate'))
  const first = await execute('edit_figure', {
    name: 'Set test',
    commands: [
      { op: 'icon', options: { key: 'b357', id: 'cell', x: 40, y: 40, w: 280 } },
      cmd(save),
      cmd({ action: 'edit', name: 'Core', values: { shade: 16 } }),
      { ...cmd({ action: 'copy', name: 'Core', dx: 300, dy: 0 }), as: 'extended' },
    ],
  })
  const next = await execute('inspect_artwork', { id: first.id, object: first.named.extended[0] })
  assert.deepEqual(next.savedSets, [set])
  assert.equal(next.slots[0].edits.hidden, true)
  assert.equal(next.slots[5].edits.shade, 16)
})
