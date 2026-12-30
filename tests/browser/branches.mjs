import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await p.setViewportSize({ width: 1400, height: 910 })
  await run(
    'replaceDoc(engine.validate({name:"Branching signals",w:1000,h:650,things:[{id:"A",kind:"ellipse",x:105,y:245,w:160,h:160,color:"#94C6E2",layerName:"Input"},{id:"B",kind:"rect",radius:33,x:710,y:82,w:151,h:122,color:"#E7AB84",layerName:"Output 1"},{id:"C",kind:"rect",radius:33,x:710,y:264,w:151,h:122,color:"#90C6AC",layerName:"Output 2"},{id:"D",kind:"rect",radius:33,x:710,y:446,w:151,h:122,color:"#919ACA",layerName:"Output 3"}]}))',
  )
  await run('setSelection(["A","B","C","D"])')
  const act = (k) => click('[data-br-action="' + k + '"]')
  const field = (k) => p.locator('#br-' + k)
  const apply = async () => {
    await click('.br-foot button.primary')
    await wait('!$("#dialog").open')
  }
  const dragTo = async (k, x, y) => {
    await p.locator('[data-h="route:' + k + '"]').hover()
    await p.mouse.down()
    const [u, v] = await run(
      '[$("#paper").getBoundingClientRect().left+' +
        x +
        '*scale,$("#paper").getBoundingClientRect().top+' +
        y +
        '*scale]',
    )
    await p.mouse.move(u, v, { steps: 6 })
    await p.mouse.up()
  }
  await click('#options [data-a=branches]')
  await wait('!!$("#br-scene svg")')
  await field('label').fill('Receptor')
  await field('split').fill('43')

  await act('style:tree')
  await field('round').fill('33')
  await act('tab:ends')
  await field('armLabel').fill('Signal A')
  await field('tip').selectOption('bar')
  await act('slot:1')
  await field('armLabel').fill('Signal B')
  await act('slot:2')
  await field('armLabel').fill('Signal C')
  await field('armColor').fill('#608751')

  await act('tab:stroke')
  await field('weight').fill('4')
  await act('reverse')
  await act('reverse')
  await apply()
  assert.equal(await run('one().route.branch.arms[2].color'), '#608751')
  assert.equal(await run('one().route.branch.arms[1].target'), 'C')

  await dragTo('split', 395, 325)
  assert.ok((await run('one().route.branch.split')) < 0.34)
  await dragTo('arm:2', 595, 581)
  assert.equal(await run('!!one().route.branch.arms[2].target'), false)
  await dragTo('arm:2', 747, 458)
  assert.equal(await run('one().route.branch.arms[2].target'), 'D')
  await click('#options [data-a=route]')
  await act('style:curve')
  await act('tab:ends')
  await act('add')
  await apply()
  assert.equal(await run('one().route.branch.arms.length'), 4)
  await run('acts.undo();setSelection([doc.things.at(-1).id]);acts.releaseBranches()')
  assert.equal(await run('sel.length'), 4)
  assert.equal(await run('current().filter(v=>v.route?.branch).length'), 0)
  await run('acts.undo();setSelection([]);acts.branches()')
  await field('count').fill('5')
  await apply()
  assert.equal(await run('one().route.branch.arms.length'), 5)
  await run('acts.releaseBranches()')
  assert.equal(await run('one().kind'), 'arrow')
  await run('setSelection([current()[1].id])')
  assert.equal(await run('one().route.mode'), 'bezier')
  await dragTo('control:0', 526, 176)
  assert.equal(await run('one().route.mode'), 'bezier')
})
