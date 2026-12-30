import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run(
    'doc=engine.validate({name:"Diagram test",w:1150,h:650,things:[]});sel=[];mode="select";fit();toolbar();openPanel("tools");paint()',
  )
  const field = (k) => p.locator('[data-dg-key="' + k + '"]'),
    cmd = (k) => click('[data-dg="' + k + '"]'),
    apply = () => click('#dialog button.primary'),
    ready = () => wait('!!$("#dgCanvas .dgDiagram")')
  await click('[data-a=diagram]:visible')
  await ready()

  await field('preset').selectOption('vision')
  await p.locator('#dgStrip [data-dg-step="s3"]').dragTo(p.locator('#dgStrip [data-dg-step="s1"]'))
  await wait('$("#dgStrip .dgChip").dataset.dgStep==="s3"')
  await cmd('undo')
  await field('v.title').fill('Training image')
  await cmd('find')
  await field('search').fill('lymphocyte')
  await wait('!!$("#dgIcons [data-dg-set]")')
  await p.locator('#dgIcons [data-dg-set]').first().click()
  await cmd('tabStyle')
  await field('s.style').selectOption('solid')
  await field('s.columns').fill('3')
  await field('h').fill('440')
  await click('[data-dg-palette="meadow"]')
  await wait('$("#dgCanvas svg").getAttribute("viewBox").endsWith("440")')

  await apply()
  await wait('!dialog.open&&one()?.diagram?.steps.length===6')
  assert.equal(await run('one().diagram.steps[0].title'), 'Training image')
  assert.ok(await run('one().diagram.steps[0].icon!=="ml_image"'))
  await click('[data-a=editDiagram]:visible')
  await cmd('add')
  await field('v.title').fill('Temp step')
  await cmd('delete')
  await cmd('paste')
  await field('sample').selectOption('Flowchart')
  await cmd('build')
  await cmd('tabLinks')
  await field('from').selectOption('B')
  await field('to').selectOption('D')
  await field('e.label').fill('Incomplete')
  await field('e.dashed').check()
  await field('h').fill('365')

  await apply()
  await wait('!dialog.open&&one()?.diagram?.layout==="flow"')
  assert.ok(await run('one().diagram.links.some(o=>o.label==="Incomplete"&&o.dashed)'))
  await run('acts.releaseDiagram()')
  await wait('doc.things.length>4&&!doc.things.some(o=>o.diagram)')
  assert.equal(await run('doc.things.filter(o=>o.route&&o.from&&o.to).length'), 3)
  await run('acts.undo()')
  await wait('doc.things[0]?.diagram?.layout==="flow"')
  await run(
    'doc=engine.validate(JSON.parse(JSON.stringify(doc)));sel=[doc.things[0].id];acts.editDiagram()',
  )
  await ready()
  assert.equal(await field('v.title').inputValue(), 'Data')
  await click('#dialog [data-a=close]')
})
