import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  await run(
    'replaceDoc(engine.validate({name:"Signal diagram",w:1000,h:650,things:[{id:"A",kind:"ellipse",x:100,y:190,w:154,h:154,color:"#A9CFEF"},{id:"B",kind:"rect",x:720,y:350,w:170,h:138,color:"#EAB2CF"},{id:"C",kind:"rect",x:415,y:208,w:150,h:244,color:"#C3BCD8"}]}))',
  )
  const point = async (x, y) => {
    const [u, v] = await run(
      '[$("#paper").getBoundingClientRect().left+' +
        x +
        '*scale,$("#paper").getBoundingClientRect().top+' +
        y +
        '*scale]',
    )
    await p.mouse.move(u, v)
  }
  const draw = async (x, y, u, v) => {
    await point(x, y)
    await p.mouse.down()
    await point(u, v)
    await p.mouse.up()
  }
  await click('[data-a=mode-arrow]')
  await draw(177, 267, 790, 380)
  assert.deepEqual(await run('[one().from,one().to]'), ['A', 'B'])

  await click('#options [data-a=route]')
  await p.locator('#rt-mode').selectOption('avoid')
  await p.locator('#rt-start').selectOption('ring')
  await p.locator('#rt-end').selectOption('bar')
  await p.locator('#rt-label').fill('Inhibits')

  await click('#dialog button.primary')

  const node = p.locator('[data-h="route:node:0"]')
  await node.hover()
  await p.mouse.down()
  await point(314, 116)
  await p.mouse.up()
  assert.equal(await run('one().route.mode'), 'nodes')

  await p.locator('[data-h="route:end"]').hover()
  await p.mouse.down()
  await point(490, 210)
  await p.mouse.up()
  assert.equal(await run('one().to'), 'C')
  await p.locator('[data-h="route:start"]').hover()
  await p.mouse.down()
  await point(195, 510)
  await p.mouse.up()
  assert.equal(await run('one().from'), undefined)
  assert.equal(await run('one().to'), 'C')

  await run('acts.undo()')
  assert.equal(await run('doc.things.at(-1).from'), 'A')
  await run('acts.redo()')
  assert.equal(await run('doc.things.at(-1).from'), undefined)
  console.log('PASS · Draw, reroute, label, drag a bend, reconnect one endpoint, undo and redo')
})
