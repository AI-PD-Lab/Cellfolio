import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run(
    'replaceDoc(engine.validate({name:"Synapse",w:1060,h:650,things:[pic("tc",308,343,545),pic("ab_igg",453,259,161,140)]}))',
  )
  await wait('doc.name==="Synapse"')
  await run('setSelection(doc.things.map(o=>o.id));acts.inset()')
  const choose = (k) => click('[data-iz="' + k + '"]'),
    submit = () => click('#dialog button.primary')
  const why = () => run('$("#dialog .iconError").textContent')
  const drag = async (selector, dx, dy) => {
    const b = await p.locator(selector).boundingBox(),
      x = b.x + b.width * 0.5,
      y = b.y + b.height * 0.5
    await p.mouse.move(x, y)
    await p.mouse.down()
    await p.mouse.move(x + dx, y + dy, { steps: 5 })
    await p.mouse.up()
  }
  assert.equal(await why(), '')
  await p.locator('#iz-shape').selectOption('oval')
  await p.locator('#iz-w').fill('326')
  await p.locator('#iz-h').fill('326')
  await choose('m2')
  await drag('[data-iz-move=source]', 63, -28)
  await drag('[data-iz-move=frame]', 5, 18)
  await click('#iz-labels summary')
  await p.locator('#iz-caption').fill('A')
  await click('#iz-ratio')
  await p.locator('#iz-position').selectOption('br')
  assert.equal(await why(), '')

  await choose('source')
  await drag('[data-iz-grip="0"]', -12, -15)

  await choose('detail')

  await submit()
  await wait('!dialog.open&&one().inset?.shape==="oval"')
  assert.equal(await run('one().inset.ids.length'), 2)
  assert.ok((await run('one().inset.region[0]')) > 0.38)

  const id = await run('one().id')
  await p.locator('#paper .obj[data-id="' + id + '"] > .hit').dblclick()
  await wait('dialog.open&&$("#iz-connector")')
  await p.locator('#iz-connector').selectOption('elbow')
  await submit()
  await wait('!dialog.open&&one().inset.connector==="elbow"')
  await run('acts.insetSource()')
  assert.equal(await run('sel.length'), 2)
  await run('acts.delete()')
  assert.ok(await run('doc.things.length===1 &&doc.things[0].inset.frozen.length===2'))
  await run('historyStep(false)')
  assert.equal(await run('doc.things.at(-1).inset.ids.length'), 2)
  await run('setSelection([doc.things.at(-1).id]);acts.insetDetach();acts.inset()')
  assert.equal(await why(), '')
  await click('#iz-link summary')
  await click('#iz-live')
  await click('#iz-choices input')
  assert.equal(await why(), '')
  await submit()
  await wait('!dialog.open&&one().inset.ids.length===1')

  await run(
    '(()=>{ const c=document.createElement("canvas");c.width=400;c.height=200;const x=c.getContext("2d");x.fillStyle="#22495F";x.fillRect(0,0,400,200);x.fillStyle="#65DE99";x.beginPath();x.arc(216,104,27,0,2*Math.PI);x.fill();return replaceDoc(engine.validate({name:"Microscope",w:1150,h:550,things:[{id:"im",kind:"image",src:c.toDataURL(),x:40,y:116,w:600,h:300,metric:{width:200,height:100,unit:"µm"},scaleBar:{length:50}}]}))})()',
  )
  await wait('doc.name==="Microscope"')
  await run('setSelection(["im"]);acts.inset()')
  await click('#iz-scale summary')
  await click('#sm-on')
  await p.locator('#sm-length').fill('20')
  await choose('m2')
  assert.equal(await why(), '')

  await submit()
  await wait('!dialog.open&&one().inset?.bar.length===20')
  assert.equal(await p.locator('#paper [data-scale-unit]').count(), 2)
  assert.ok(Math.abs((await run('Insets.plan(one(),doc.things).bar.span')) - 120) < 0.01)
})
