import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await p.setViewportSize({ width: 1410, height: 871 })
  await run('openDataLab({method:"regression_models",view:"graph"})')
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
  const edit = (k) => p.locator('[data-rg-edit="' + k + '"]')
  const btn = (k) => click('[data-rg="' + k + '"]')
  const builder = async () => {
    await click('#dlTabs [data-cmd="side:setup"]')
    await click('[data-cmd=termBuilder]')
    await wait('!!$("#rgSetup")')
  }
  const apply = async () => {
    await click('#labOverlay button[type=submit]')
    await wait('$("#labOverlay").hidden')
    await ready()
  }
  await builder()
  await btn('copy-0')
  await edit('pick-B').check()
  await btn('interaction')
  await edit('pick-B').uncheck()
  await btn('power')
  await edit('ref-B').selectOption('L1')
  assert.equal(await p.locator('[data-rg-expr="1"]').inputValue(), 'all + A:B + A^2')

  await apply()
  await opt('option.termBy', 'B')
  await ready()
  await wait('$("#dlPreview svg").textContent.includes("North")')

  await commit()
  assert.equal(await run('one().chart.link.method'), 'regression_models')
  assert.ok(await run('one().chart.link.options.termModels.includes("A:B")'))
  assert.equal(await run('one().chart.link.options.termBy'), 'B')
  await run('acts.editChart()')
  await ready()
  await builder()
  assert.equal(await edit('ref-B').inputValue(), 'L1')
  await click('#labOverlay [data-cmd=dismiss]')
  await click('#lab [data-cmd=close]')
  await wait('!$("#lab").open')
  await run('openDataLab({method:"best_subsets",view:"graph"})')
  await ready()
  await builder()
  await edit('pick-A').check()
  assert.equal(await p.locator('#rgCount b').textContent(), '4')
  await apply()
  await commit()
  assert.equal(await run('one().chart.link.options.termMandatory'), 'A')
})
