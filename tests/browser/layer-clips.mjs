import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run(
    'doc=engine.validate({name:"Detail mask",w:960,h:660,things:[{id:"field",kind:"rect",layerName:"Field",x:85,y:118,w:700,h:414,color:"#dcebf6",radius:26},{id:"cell",layerName:"T lymphocyte",kind:"icon",key:"tc",x:256,y:105,w:442,h:442},{id:"cut",layerName:"Cutaway",kind:"ellipse",x:382,y:177,w:149,h:144,color:"#d09545"},{id:"mask",layerName:"Field of view",kind:"ellipse",x:344,y:114,w:392,h:392,color:"#814da9"}]}); mode="select";sel=["cell","mask"];fit();toolbar();openPanel("layers");paint();loadDoc(doc)',
  )
  const layer = (k) => '[data-layer-id="' + k + '"]',
    cmd = (k) => click('[data-lc-cmd="' + k + '"]'),
    field = (k) => p.locator('[data-lc="' + k + '"]')
  await click('[data-lt=mask]')
  await wait('$("#lcCanvas svg")&&$("#lcCanvas clipPath")')

  assert.equal(await field('source').inputValue(), 'mask')
  await cmd('add')
  await field('source').selectOption('cut')
  await field('op').selectOption('subtract')
  await field('feather').focus()
  await p.keyboard.press('ArrowRight')
  await p.keyboard.press('ArrowRight')
  await wait('$("#lcCanvas mask")')

  const b = await p.locator('#lcCanvas').boundingBox()
  await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
  await p.mouse.down()
  await p.mouse.move(b.x + b.width / 2 + 15, b.y + b.height / 2 + 17, { steps: 5 })
  await p.mouse.up()
  await click('#dialog button.primary')
  await wait('!dialog.open && one()?.clips?.length===2')
  assert.ok(await run('doc.things[2].x>382'))
  assert.equal(await run('one().clips[1].feather'), 2)
  assert.equal(await run('one().clips[1].op'), 'subtract')

  await click(layer('cell') + ' .lcMark')
  await wait('$("#lcCanvas mask")')
  await cmd('toggle:1')
  await cmd('up')
  await field('mode').selectOption('alpha')
  await click('#dialog button.primary')
  await wait('!dialog.open')
  assert.equal(await run('one().clips[0].mode'), 'alpha')
  assert.ok(await run('one().clips[0].disabled'))
  await run('acts.undo()')
  assert.equal(await run('doc.things[1].clips[0].mode'), 'shape')
  await click(layer('mask') + ' .lcSource')
  await wait('$("#lcCanvas svg")')
  await click('#dialog [data-a=close]')
  await run('acts.undo()')
  assert.ok(await run('doc.things.every(o=>!o.clips)&&doc.things[2].x===382'))
  await p
    .locator(layer('mask') + ' .layerName')
    .dragTo(p.locator(layer('field') + ' .layerName > svg').first())
  await wait('doc.things[0].clips?.[0].source==="mask"')
  const titles = await run(
    '(async()=>{const v=structuredClone(doc);v.things.unshift(v.things.pop());const svg=readXML(await layeredSVG(v));return [...svg.children].filter(g=>g.localName==="g").map(g=>g.getAttribute("data-name"))})()',
  )
  assert.deepEqual(titles, ['Field', 'T lymphocyte', 'Cutaway'])
  await click(layer('field') + ' [data-branch=more]')
  await p.locator('#popup [data-lt-option]').filter({ hasText: 'Release live masks' }).click()
  await wait('!doc.things[0].clips')
})
