import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run('replaceDoc(engine.validate({name:"Shape library",w:840,h:530,things:[]}))')
  await click('[data-a=panel-shapes]')

  await click('[data-a=shape-receptor]')
  assert.equal(await run('one().parametric.type'), 'receptor')
  await click('#options [data-a=editShape]')
  const go = (k) => click('#lab [data-cmd="' + k + '"]'),
    field = (k) => p.locator('#lab [data-bind="' + k + '"]')
  const drag = async (n, x, y) => {
    const dot = await p.locator('#shView [data-handle="' + n + '"]').boundingBox()
    assert.ok(dot)
    await p.mouse.move(dot.x + dot.width / 2, dot.y + dot.height / 2)
    await p.mouse.down()
    await p.mouse.move(dot.x + dot.width / 2 + x, dot.y + dot.height / 2 + y, { steps: 10 })
    await p.mouse.up()
  }
  await drag(0, 32, 0)
  await go('palette:3')

  await go('accept')
  assert.ok(await run('one().parametric.values.mouth>45'))
  await click('[data-a=shapeLibrary]')
  await p.locator('#shCategory').selectOption('Arrows')
  await go('pick:circularArrow')
  await field('v.sweep').press('ArrowRight')
  await field('w').fill('186')

  await go('accept')
  assert.ok(await run('Math.abs(one().w-186)<.01 && one().parametric.values.sweep===271'))
  await click('#options [data-a=editShape]')
  await go('convert')
  assert.equal(await run('one().parametric'), undefined)
  await run('acts.undo()')
  assert.equal(await run('doc.things.at(-1).parametric.values.sweep'), 271)
  await click('[data-a=shapeLibrary]')
  await p.locator('#shSearch').fill('organic')
  await p.locator('#shSearch').press('Enter')
  await go('dice')
  await go('view:page')

  await go('accept')
  assert.equal(await run('one().parametric.type'), 'organic')
  console.log('PASS · Gallery, quick-add, drag parameter, palette, edit shape, conversion, search and undo')
})
