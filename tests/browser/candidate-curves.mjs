import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await p.setViewportSize({ width: 1410, height: 871 })
  await run('openDataLab({method:"curve_set",view:"graph"})')
  const ready = () =>
    wait(
      '$("#dlPreview svg")&&!$("#lab .lab-accept").disabled && !$("#dlPreview").classList.contains("is-pending")',
    )
  const opt = (k, v) =>
    p
      .locator('[data-bind="option.' + k + '"]')
      .first()
      .selectOption(v)
  const begin = async (k) => {
    await click('#dlTabs [data-cmd="side:setup"]')
    await click('[data-cmd="equations:' + k + '"]')
    await wait('!!$("#eqStage")')
  }
  const apply = async () => {
    await click('#labOverlay button[type=submit]')
    await wait('$("#labOverlay").hidden')
    await ready()
  }
  const close = async () => {
    await click('#lab .lab-accept')
    await wait('!$("#lab").open')
  }
  await ready()
  await begin('curveModels')

  assert.equal(await p.locator('.eqModel').count(), 40)
  await p.locator('#eqSearch').fill('line')
  await click('.eqModel[data-model="proportional"]')
  await click('[data-eq=custom]')
  await p.locator('#eqName').fill('Straight with intercept')
  await p.locator('#eqFormula').fill('b + slope*x')
  await p.locator('[data-limit="fixed"][data-j="0"]').fill('1.2')

  await apply()
  await opt('curveScore', 'rmse')
  await ready()
  await wait('document.querySelector("[data-bind=\\"option.curveSplit\\"]").value==="randomX"')
  await opt('curveSplit', 'interleaved')
  await ready()
  await opt('curvePairs', 'all')
  await ready()
  await opt('fitChecks', 'all')
  await ready()
  await opt('reviewCurve', '3')
  await ready()
  const show = async (label) => {
    await p.locator('#dlPlotBar select').selectOption({ label })
    await ready()
  }
  await show('Table · Nested curve tests')
  assert.match(await p.locator('#dlPreview svg').textContent(), /Holm p/)
  await show('Scale–location')
  assert.match(await p.locator('#dlPreview svg').textContent(), /Fitted/)
  await show('Normal Q–Q')

  await close()
  const options = await run('one().chart.link.options')
  assert.equal(options.curveModels.length, 5)
  assert.equal(options.reviewCurve, 3)
  assert.equal(options.curvePairs, 'all')
  assert.equal(options.fitChecks, 'all')
  assert.equal(options.curveModels[4].fixed[0], 1.2)
  assert.equal(options.curveScore, 'rmse')
  assert.equal(options.curveSplit, 'interleaved')
  await run('openDataLab({method:"constrained",view:"graph"})')
  await ready()
  await begin('equation')
  await p.locator('#eqFamily').selectOption('Saturation')
  await click('.eqModel[data-model="hill_drop"]')

  await p.setViewportSize({ width: 850, height: 620 })
  assert.equal(await run('$("#eqStage").scrollWidth<=$("#eqStage").clientWidth+1'), true)
  await apply()
  await p.setViewportSize({ width: 1400, height: 910 })
  await click('#dlTabs [data-cmd="side:setup"]')
  assert.equal(await run('!!$(".eqBrowse .eqSpark")'), true)
  await opt('equation', 'line')
  await ready()
  await close()
  assert.equal(await run('one().chart.link.options.equation'), 'line')
})
