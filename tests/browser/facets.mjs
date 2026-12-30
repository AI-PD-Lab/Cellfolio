import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await p.setViewportSize({ width: 1410, height: 871 })
  await run('openDataLab({method:"xy",view:"graph"})')
  const ready = () =>
    wait(
      '$("#dlPreview svg")&&!$("#lab .lab-accept").disabled && !$("#dlPreview").classList.contains("is-pending")',
    )
  const fld = (k) => p.locator('[data-bind="' + k + '"]').first()
  const opt = (k, v) => fld(k).selectOption(v)
  const commit = async () => {
    await ready()
    await click('#lab .lab-accept')
    await wait('!$("#lab").open')
  }
  await ready()
  await click('[data-fold="facet"] summary')
  await click('[data-cmd=facetExample]')
  await ready()
  await wait('$("#dlPreview svg").textContent.includes("North")')

  assert.equal(await fld('facet.second').inputValue(), '1')
  await opt('facet.order', 'descending')
  await ready()
  await click('#lab [data-cmd=style]')
  await opt('style.facetHeader', 'band')
  await opt('style.facetScales', 'grid')
  await fld('style.facetCount').check()
  await fld('style.facetOuter').check()
  await ready()

  const center = async (sel) => {
    const b = await sel.boundingBox()
    return [b.x + b.width / 2, b.y + b.height / 2]
  }
  const [x, y] = await center(p.locator('#dlPreview svg circle').nth(58))
  await p.mouse.move(x, y)
  await wait('!$(".dl-sample-tip").hidden')
  await p.mouse.dblclick(x, y)
  await wait('$("[data-callout]")')
  await opt('label.0.content', 'text')
  await fld('label.0.label').fill('Test point')
  await p.keyboard.press('Tab')
  await ready()
  assert.equal(await p.locator('#dlPreview svg text').filter({ hasText: 'Test point' }).count(), 1)
  await commit()
  assert.equal(await run('doc.things.at(-1).chart.plot.facets.cells.length'), 6)
  assert.equal(await run('doc.things.at(-1).chart.style.facetScales'), 'grid')
  const anchor = await run('doc.things.at(-1).chart.style.annotations[0]')
  assert.ok(anchor.panel && anchor.series > 1)
  await run(
    'openDataLab({method:"welch",view:"graph",table:{name:"Experiment",headers:["Condition","A","B"],rows:[["One",2,3],["Two",7,8],["One",4,7],["One",2,5],["Two",4,5],["Two",6,4]]}})',
  )
  await wait('$("[data-fold=facet]")')
  await click('[data-fold=facet] summary')
  await opt('facet.first', '0')
  await ready()
  await opt('facet.adjust', 'holm')
  await ready()
  await click('#lab [data-cmd=style]')
  await opt('style.testMode', 'all')
  await ready()

  await commit()
  assert.equal(await run('doc.things.at(-1).chart.plot.facets.cells[1].plot.tests[0].adjusted'), true)
  await run('acts.facetLab()')
  await ready()
  await wait('$("#dlPreview svg").textContent.includes("North")')
  await opt('facet.second', '')
  await opt('facet.first', 'series')
  await ready()
  await commit()
  assert.equal(await run('doc.things.at(-1).chart.plot.facets.cells.length'), 2)
})
