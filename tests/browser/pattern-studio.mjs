import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run(
    'const input34={name:"Cells in flow",w:920,h:610,things:[]};replaceDoc(engine.author.edit(input34,[{op:"icon",options:{key:"flat_t",x:45,y:40,w:100,h:100,id:"T"}},{op:"icon",options:{key:"flat_ery",x:96,y:35,w:66,h:58,id:"R"}}]).doc)',
  )
  await run('sel=["T","R"];paint()')
  await click('[data-a=repeatIcon]')
  await wait('!!$("#ptPreview svg")')
  const go = (k) => click('#lab [data-cmd="' + k + '"]'),
    field = (k) => p.locator('#lab [data-bind="' + k + '"]').first()
  const slide = async (k, v) => {
    await field(k).evaluate((el, val) => {
      el.value = val
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }, String(v))
  }
  await field('name').fill('Circulating cells')
  await field('name').blur()
  await field('form').selectOption('wave')
  await go('tab.vary')
  await go('profile.swell')
  await slide('turn', 20)
  await slide('scatter', 0.15)

  await field('order').selectOption('cycle')
  await go('tab.repeat')
  await field('automatic').uncheck()
  await field('count').fill('11')
  await field('count').blur()
  await wait('document.querySelectorAll("[data-pt-index]").length===11')

  const box = await p.locator('[data-pt-index="5"]').boundingBox()
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2
  await p.mouse.move(x, y)
  await p.mouse.down()
  await p.mouse.move(x + 18, y + 6, { steps: 10 })
  await p.mouse.up()
  await wait('!!$("#lab [data-bind=index]")')
  assert.equal(await field('index').inputValue(), '6')
  await slide('mark.scale', 1.45)
  await slide('mark.side', 0.45)
  await go('add')

  await go('remove')
  await go('view.figure')

  await go('accept')
  await wait('!!one()?.motif')
  assert.equal(await run('one().motif.name'), 'Circulating cells')
  assert.equal(await run('one().repeats.order'), 'cycle')
  assert.equal(await run('one().placements.length'), 11)
  assert.equal(await run('one().placements[5].scale'), 1.45)
  await run('acts.editBrush()')

  await click('[data-brush-action=patternStudio]')
  await wait('!!$("#ptPreview svg")')
  await go('extract')
  await wait('doc.things.length===5')
  await run('sel=[doc.things.find(o=>o.motif).id];paint()')
  await click('[data-brush-action=split]')
  await wait('doc.things.length===15')
  assert.equal(await run('doc.things.filter(o=>o.motif).length'), 0)
  await run('acts.undo()')
  assert.equal(await run('doc.things.filter(o=>o.motif).length'), 1)
  await run('sel=[doc.things.find(o=>o.motif).id];paint();acts.patternStudio()')
  await go('draw')
  await wait('mode==="strand"&&brushDefaults.motif')
  const paper = await p.locator('#paper').boundingBox()
  await p.mouse.move(paper.x + paper.width * 0.26, paper.y + paper.height * 0.85)
  await p.mouse.down()
  await p.mouse.move(paper.x + paper.width * 0.8, paper.y + paper.height * 0.8, { steps: 10 })
  await p.mouse.up()
  await wait('doc.things.filter(o=>o.motif).length===2')
})
