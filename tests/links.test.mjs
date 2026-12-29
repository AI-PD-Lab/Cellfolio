import { test } from 'node:test'
import assert from 'node:assert/strict'
import { engine as E, Artboards as B } from '../scripts/common.mjs'
const F = E.author.FigureLinks
const op = (op, options, ids) => ({ op, options, ids })
const symbol = (action, options, ids) => op('symbol', { action, ...options }, ids)
const ink = (action, options, ids) => op('swatch', { action, ...options }, ids)
const run = (d, ...cmd) => E.author.edit(d, cmd).doc
const d = E.validate({
  name: 'Series',
  w: 1000,
  h: 700,
  things: [
    { id: 'a', kind: 'rect', x: 10, y: 15, w: 230, h: 190, color: '#006688' },
    {
      id: 'title',
      kind: 'text',
      x: 60,
      y: 260,
      w: 380,
      h: 52,
      color: '#1a2636',
      text: 'Value 2',
      bold: true,
      fs: 29,
    },
  ],
})
const pair = run(
  d,
  symbol('create', { id: 'symbol', name: 'Card' }, ['a', 'title']),
  op('duplicate', { dx: 300, dy: 0 }),
)
const full = run(
  pair,
  op('artboard', { action: 'duplicate', id: 'later' }),
  op('artboard', { action: 'switch', board: 'board-1' }),
)

test('Edit any copy of a multi-layer symbol and keep all four instances synchronized across pages', () => {
  const updated = run(
    full,
    op('replaceText', { find: '2', replace: '12' }, [full.things[3].id]),
    op('style', { values: { color: '#037742', weight: 5 } }, ['a']),
  )
  const [card] = F.summary(updated).symbols
  assert.equal(card.instances.length, 4)
  assert.equal(new Set(card.instances.map((v) => v.id)).size, 4)
  assert.ok(card.instances.every((v) => v.ids.length === 2))
  for (const o of B.items(updated)) {
    if (o.kind === 'text') assert.equal(o.text, 'Value 12')
    else assert.equal(o.color, '#037742')
  }
  assert.equal(full.things[1].text, 'Value 2')
  assert.equal(updated.things[3].x, 360)
  const removed = run(updated, symbol('remove', { id: 'symbol' }))
  assert.ok(!B.items(removed).some((o) => o.symbol))
  assert.equal(B.items(removed).length, 8)
})

test('Pausing, locking and overriding individual channels prevents unwanted propagation', () => {
  const copy = pair.things[2].id
  const style = op('style', { values: { color: '#987213', opacity: 0.8 } }, ['a'])
  const overridden = run(pair, symbol('options', { local: ['paint', 'size'] }, [copy]), style)
  assert.equal(overridden.things[2].color, '#006688')
  assert.equal(overridden.things[2].opacity, 0.8)
  const paused = run(pair, symbol('pause', {}, [copy]), style)
  assert.equal(paused.things[2].color, '#006688')
  assert.equal(paused.things[2].opacity, 1)
  const restored = run(paused, symbol('resume', {}, [copy]), symbol('pull'))
  assert.equal(restored.things[2].color, '#987213')
  const lock = run(pair, op('lock', { value: true }, [copy]), style)
  assert.equal(lock.things[2].opacity, 1)
  const detached = run(pair, symbol('detach', {}, [copy]), style)
  assert.equal(detached.things[2].symbol, undefined)
  assert.equal(detached.things[2].opacity, 1)
  const placed = run(full, symbol('place', { id: 'symbol', x: 23, y: 65, scale: 0.5 }))
  assert.equal(placed.things.length, 6)
  assert.equal(placed.things[4].x, 23)
  assert.equal(placed.things[4].w, 115)
})

test('A global color links unrelated layers and overrides stay local after unlinking', () => {
  const linked = run(
    full,
    ink('add', { id: 'tone', name: 'Condition', color: '#bc1111', apply: true }, ['title', 'a']),
  )
  assert.equal(F.summary(linked).swatches[0].uses, 8)
  const apart = run(linked, ink('unlink', {}, ['title']), ink('update', { id: 'tone', color: '#a80072' }))
  assert.equal(apart.things[0].color, '#A80072')
  assert.equal(apart.things[1].color, '#BC1111')
  assert.equal(F.summary(apart).swatches[0].uses, 4)
  const x = run(apart, ink('replace', { from: '#a80072', color: '#00FFFF', all: true }))
  assert.equal(F.summary(x).swatches[0].uses, 0)
  const colors = F.palette(B.items(x))
  assert.ok(colors.some((c) => c.color === '#00FFFF' && c.count === 4))
  assert.equal(run(x, ink('delete', { id: 'tone' })).swatches, undefined)
  assert.throws(() => run(x, ink('add', { color: 'orange' })), /six-digit/)
  const locked = run(linked, op('lock', { value: true }, ['title']))
  assert.throws(() => run(locked, ink('update', { id: 'tone', color: '#123456' })), /Unlock/)
  assert.equal(locked.things[0].color, '#BC1111')
})

test('Linked IDs and channels are validated. Splitting a link across artboards creates a distinct copy.', () => {
  const invalid = structuredClone(pair)
  invalid.things[2].symbol = structuredClone(invalid.things[0].symbol)
  assert.throws(() => E.validate(invalid), /same linked item/)
  assert.throws(() => run(pair, symbol('options', { local: ['position'] }, ['a'])), /properties/)
  const draft = run(full, op('artboard', { action: 'moveSelection', board: 'later' }, ['a']))
  const ids = F.summary(draft).symbols[0].instances.map((v) => v.id)
  assert.equal(new Set(ids).size, 5)
  assert.equal(B.items(draft).length, 8)
})
