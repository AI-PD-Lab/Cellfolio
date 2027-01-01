import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
import { componentCif } from '../component-fixture.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  await p.setViewportSize({ width: 1390, height: 910 })
  await run('acts.proteinIcon()')
  await click('[data-pr-code="1UBQ"]')
  await wait('$("#prScene svg")&&$("#prSummary").textContent.includes("76 positions")')
  const go = (s) => click('[data-pr="' + s + '"]'),
    field = (k) => p.locator('[data-pr-field="label:' + k + '"]')
  const caption = (i) => p.locator('[data-pr-caption="' + i + '"]')
  const box = async (i) => {
    await caption(i).waitFor()
    return caption(i).boundingBox()
  }
  const hit = async (n) => {
    const coords = await run(
      '(()=>{const h=[];ProteinArt.project(ProteinArt.sketch(ProteinArt.bundled("1UBQ")),{style:"cartoon",mode:"secondary",light:.63},true,h);const pt=h.find(v=>v.position===' +
        n +
        ');const el=$("#prScene").getBoundingClientRect(),size=Math.min(el.width,el.height);return [el.x+el.width/2+(pt.x-128)*size/256,el.y+el.height/2+(pt.y-128)*size/256]})()',
    )
    await p.mouse.click(...coords)
  }
  const fit = async () =>
    assert.ok(
      await run('["#pr-tabs","#pr-fields","#dialog"].every(s=>$(s).scrollWidth<=$(s).clientWidth+1)'),
    )
  const save = async () => {
    await click('.prEnd button.primary')
    await wait('!dialog.open&&one()?.trace?.view?.labels?.length')
  }
  await go('tab:labels')
  await field('position').fill('26')
  await go('label:add')
  await field('text').fill('α helix')
  await field('paper').selectOption('ink')
  await go('label:new')
  await field('position').fill('68')
  await field('text').fill('β strand')
  await go('label:new')
  await field('position').fill('1')
  await field('text').fill('Start')
  await go('label:arrange')
  await fit()
  const b = await box(0)
  await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
  await p.mouse.down()
  await p.mouse.move(b.x + b.width / 2 + 35, b.y + b.height / 2 + 75, { steps: 10 })
  await p.mouse.up()
  assert.equal(await field('text').inputValue(), 'α helix')
  assert.ok((await box(0)).y > b.y + 50)
  await go('label:show')
  await caption(0).waitFor({ state: 'detached' })
  assert.match(await p.locator('#prLbStatus').textContent(), /Hidden/)
  await go('label:show')
  await go('label:move')
  await hit(30)
  assert.equal(await field('position').inputValue(), '30')
  await hit(44)
  assert.equal(await field('current').inputValue(), '3')
  await field('text').fill('Fourth')
  await go('label:remove')
  await field('current').selectOption('0')
  assert.equal(await field('position').inputValue(), '30')
  await field('color').fill('#126f7a')
  await field('size').fill('12')
  await field('marker').selectOption('dot')
  await field('leader').selectOption('straight')
  await click('#pr-save')
  await save()
  const old = await run('one().trace')
  assert.equal(old.view.labels.length, 3)
  assert.equal(old.view.labels[0].color.toLowerCase(), '#126f7a')
  assert.equal(old.view.labels[0].size, 12)
  assert.equal(old.view.labels[0].marker, 'dot')
  assert.equal(old.view.labels[0].leader, 'straight')
  await run('acts.editProtein()')
  await go('tab:labels')
  assert.equal(await field('text').inputValue(), 'α helix')
  await p.setViewportSize({ width: 920, height: 710 })
  await fit()
  await go('tab:turn')
  await go('angle:Top')
  await save()
  const next = await run('one().trace')
  assert.deepEqual(next.view.labels, old.view.labels)
  assert.notDeepEqual(next.illustration.labels[0].at, old.illustration.labels[0].at)
  await run('acts.undo();setSelection([doc.things.at(-1).id])')
  assert.deepEqual(await run('one().trace.view.labels'), old.view.labels)
  await p.setViewportSize({ width: 1200, height: 900 })
  await run('acts.proteinIcon()')
  await p
    .locator('#pdbFile')
    .setInputFiles({
      name: 'Twin loops.cif',
      mimeType: 'chemical/x-cif',
      buffer: Buffer.from(componentCif()),
    })
  await wait('!!$("#prScene svg")')
  await go('tab:components')
  await go('allGroups')
  await go('tab:labels')
  await field('target').selectOption('g1')
  assert.equal(await field('position').count(), 0)
  await go('label:add')
  assert.equal(await field('text').inputValue(), 'DOT')
  await box(0)
  await fit()
  await field('text').fill('Group')
  await click('#pr-save')
  await save()
  assert.equal(await run('one().trace.view.labels[0].component'), 1)
})
