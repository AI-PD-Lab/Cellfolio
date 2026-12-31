import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'

await inStudio(async ({ page: p, run, click, wait }) => {
  const things = ['a', 'b', 'c'].map((id, i) => ({
    id,
    kind: 'rect',
    x: 84 + i * 320,
    y: 202 + i * 88,
    w: 102,
    h: 94,
    color: '#54aa9d',
    layerName: i === 0 ? 'Receptor <A>' : 'Cell ' + id,
  }))
  await run(
    'replaceDoc(engine.validate(' + JSON.stringify({ name: 'Menu test', w: 1060, h: 650, things }) + '))',
  )
  await run('setSelection([])')
  const original = await run('JSON.stringify(doc)')
  const shape = (k) => p.locator('#paper [data-id="' + k + '"]').first()
  const menu = async (ids, edge = 'left') => {
    if (ids) await run('setSelection(' + JSON.stringify(ids) + ')')
    const r = await p.locator('#stage').boundingBox()
    await p.locator('#stage').click({
      button: 'right',
      position: { x: edge === 'left' ? 16 : r.width - 13, y: Math.min(177, r.height - 12) },
    })
    await wait('!popup.hidden&&!!$("#popup .smHead")')
    assert.equal(await run('popup.clientWidth===popup.scrollWidth'), true)
  }
  const inView = async (selector) => {
    const r = await p.locator(selector).first().boundingBox()
    const { width, height } = p.viewportSize()
    assert.ok(
      r && r.x >= 0 && r.y >= 0 && r.x + r.width <= width && r.y + r.height <= height,
      JSON.stringify(r),
    )
  }
  const group = (label) => p.locator('#popup [data-sm]').filter({ hasText: label }).first()
  const fly = '.smSub:visible'
  const esc = () => p.keyboard.press('Escape')
  await shape('a').click({ button: 'right' })
  assert.deepEqual(await run('sel'), ['a'])
  assert.equal(await p.innerText('.smHead strong'), 'Receptor <A>')
  assert.equal(await p.locator('.smHead strong a').count(), 0)
  await esc()
  await shape('b').click({ modifiers: ['Alt'] })
  await shape('c').click({ modifiers: ['Control'] })
  assert.deepEqual((await run('sel')).sort(), ['a', 'b', 'c'])
  await menu()
  assert.equal(await p.innerText('.smHead strong'), '3 selected')
  assert.equal(await p.locator('#popup .quickArrange .shortRow button').count(), 8)
  assert.equal(await p.locator('#popup [data-a=animateSelection]').count(), 1)
  const commands = await run('Array.from(popup.querySelectorAll("[data-a]"),b=>b.dataset.a)')
  assert.equal(new Set(commands).size, commands.length)
  for (const k of [
    'front',
    'back',
    'unite',
    'group',
    'intersect',
    'colorStudio',
    'delete',
    'spaceY',
    'align',
    'selectionExport',
  ])
    assert.ok(commands.includes(k), k)
  await group('Curves').hover()
  await p.locator(fly).waitFor()
  await inView(fly)
  await p.locator(fly + ' [data-a=unite]').hover()
  await esc()
  await p.keyboard.press('ArrowRight')
  assert.ok(await p.locator(fly).isVisible())
  await p.keyboard.press('ArrowDown')
  await p.keyboard.press('ArrowLeft')
  assert.equal(await p.locator(fly).count(), 0)
  assert.equal(await run('document.activeElement.textContent'), 'Curves & brushes')
  await p.keyboard.press('/')
  const top = (await p.locator('.smFind').boundingBox()).y
  await p.keyboard.type('trim')
  await p.keyboard.type('missing')
  assert.match(await p.locator('.smResults').innerText(), /No matching commands/)
  await p.locator('.smFind input').fill('scale')
  assert.equal(await p.locator('.smResults [data-a=transformSelection]').count(), 1)
  assert.ok(Math.abs((await p.locator('.smFind').boundingBox()).y - top) < 2)
  await esc()
  assert.ok(await p.locator('#quickTarget').isVisible())
  await p.selectOption('#quickTarget', 'selection')
  await click('#popup .shortRow [data-a=topEdge]')
  await wait('popup.hidden')
  assert.deepEqual(await run('doc.things.map(o=>o.y)'), [202, 202, 202])
  await run('historyStep(false)')
  assert.equal(await run('JSON.stringify(doc)'), original)
  await run('setSelection(["b"])')
  await p.keyboard.press('Shift+F10')
  await wait('!popup.hidden')
  assert.equal(await p.innerText('.smHead strong'), 'Cell b')
  await p.keyboard.type('duplicate')
  await p.keyboard.press('Enter')
  await wait('doc.things.length===4&&popup.hidden')
  await run('historyStep(false)')
  assert.equal(await run('JSON.stringify(doc)'), original)
  for (const [width, height] of [
    [1024, 690],
    [760, 560],
  ]) {
    await p.setViewportSize({ width, height })
    await menu(['a', 'b', 'c'], 'right')
    await inView('#popup')
    assert.equal(await run('popup.scrollHeight===popup.clientHeight'), true)
    await group('Layers').click()
    await inView(fly)
    await inView(fly + ' [data-a=back]')
    await p.locator(fly + ' [data-a=back]').hover()
    await esc()
    await esc()
    await wait('popup.hidden')
  }
  await p.setViewportSize({ width: 1400, height: 940 })
  await menu(['a', 'c'])
  await group('Layers').click()
  await click(fly + ' [data-a=front]')
  assert.deepEqual(await run('doc.things.map(o=>o.id)'), ['b', 'a', 'c'])
  await run('historyStep(false)')
  assert.equal(await run('JSON.stringify(doc)'), original)
  await click('#file')
  assert.ok(await p.locator('#popup .fileMenu').isVisible())
  assert.equal(await p.locator('.smBody').count(), 0)
  await esc()
})
