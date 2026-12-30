import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run(
    'window.resetBrush34=async(op,options)=>{await replaceDoc(engine.author.edit({name:"Brush study",w:900,h:590,things:[]},[{op,options}]).doc);sel=[doc.things[0].id];mode="select";openPanel("brushes")};void 0',
  )
  await run('resetBrush34("bioBrush",{preset:"fluid",form:"bend",rot:11,x:90,y:100,w:660,h:310,unit:56})')
  const moveDot = async (selector, x, y) => {
    const pt = await p.locator(selector).first().boundingBox()
    assert.ok(pt)
    const a = pt.x + pt.width / 2,
      b = pt.y + pt.height / 2
    await p.mouse.move(a, b)
    await p.mouse.down()
    await p.mouse.move(a + x, b + y, { steps: 10 })
    await p.mouse.up()
  }
  await click('[data-brush-action=handles]')
  await wait('one().tangents')
  const orig = await run('one().tangents[0][1].slice()')
  await moveDot('[data-anchor=handle][data-index="0"][data-side="1"]', -10, 52)
  assert.notDeepEqual(await run('one().tangents[0][1]'), orig)
  const count = await run('one().points.length')
  await click('[data-anchor=mid]')
  assert.equal(await run('one().points.length'), count + 1)

  await click('[data-brush-action=scissors]')
  await click('[data-bp=gap]')
  await moveDot('[data-bp-mark=at]', 22, -8)
  assert.notEqual(await p.locator('[data-bp-slider=at]').inputValue(), '300')

  await click('[data-bp=apply]')
  await wait('doc.things.length===2')
  assert.ok(await run('doc.things.every(x=>x.tangents&&x.ribbon)&&sel.length===2'))
  await run('acts.undo()')
  assert.equal(await run('doc.things.length'), 1)
  await run('resetBrush34("dna",{x:100,y:170,w:680,h:100,duplex:{sites:24}})')
  const bases = p.locator('[data-dna=sequence]')
  await bases.fill('ATTCGG ATTCGG ATTCGG ATTCGG')
  await bases.blur()
  await wait('one().duplex.sequence?.length===24')
  await run('acts.cutBrush()')

  await click('[data-bp=apply]')
  assert.deepEqual(await run('doc.things.map(o=>o.duplex.sequence)'), ['ATTCGGATTCGG', 'ATTCGGATTCGG'])
  await run('resetBrush34("bioBrush",{preset:"vesicle"})')
  await run('acts.cutBrush()')
  await click('[data-bp=apply]')
  assert.equal(await run('one().closed'), false)
})
