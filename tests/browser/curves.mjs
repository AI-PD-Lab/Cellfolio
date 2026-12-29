import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'

await inStudio(async ({ page, run, click, wait }) => {
  const ready = async () => {
    await wait(
      '$("#dlPreview svg")&&!$("#lab .lab-accept").disabled && !$("#dlPreview").classList.contains("is-pending")',
    )
  }
  await run("openDataLab({method:'global_fit'})")
  await ready()
  await click('[data-cmd=fitEdit]')
  await click('[data-coeff=shared][data-index="2"]')
  await page.locator('[data-coeff=fixed][data-index="1"]').fill('2')
  await click('#labOverlay [type=submit]')
  await ready()
  assert.match(await page.locator('.dl-param').innerText(), /1 shared · 1 fixed/)
  await click('#lab .lab-accept')
  await wait('!$("#lab").open')
  const graph = await run('doc.things.at(-1).chart')
  assert.deepEqual(graph.link.options.fixed, [null, 2, null])
  assert.equal(graph.plot.series.length, 4)
  assert.ok(graph.link.notes.some((n) => n.includes('AICc')))
  await run("openDataLab({method:'formula_fit'})")
  await click('#lab [data-cmd=example]')
  await ready()
  await page.locator('[data-bind="option.formula"]').fill('baseline + scale*exp(-k*x)')
  await page.keyboard.press('Tab')
  await ready()
  await click('[data-cmd=fitEdit]')
  assert.deepEqual(await page.locator('.dl-coeff tbody th').allTextContents(), ['baseline', 'scale', 'k'])
  await click('#labOverlay [type=submit]')
  await ready()
  await click('#lab .lab-accept')
  await wait('!$("#lab").open')
  assert.equal(await run('doc.things.at(-1).chart.link.options.formula'), 'baseline + scale*exp(-k*x)')
  console.log('Shared curve, fixed parameters and custom expression passed')
})
