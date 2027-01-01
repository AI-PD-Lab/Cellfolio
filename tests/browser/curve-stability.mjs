import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  await p.setViewportSize({ width: 1420, height: 926 })
  const go = (k) => click('[data-cmd="' + k + '"]')
  const act = (k) => click('#rfEditor [data-refit="' + k + '"]')
  const field = (k) => p.locator('#rfEditor [data-rf="' + k + '"]')
  const ready = () =>
    wait(
      '$("#dlPreview svg")&&!$("#lab .lab-accept").disabled && !$("#dlPreview").classList.contains("is-pending")',
    )
  const runFits = async () => {
    await act('try')
    await wait('$("#rfStats strong")||$("#labOverlay .lab-error")?.textContent')
    assert.equal(await run('$("#labOverlay .lab-error").textContent'), '')
  }
  const apply = async () => {
    await click('#labOverlay button[type=submit]')
    await wait('$("#labOverlay").hidden')
    await ready()
    await click('#lab .lab-accept')
    await wait('!$("#lab").open')
  }
  await run('openDataLab({method:"curve_set",view:"graph",initialExample:true})')
  await ready()
  await go('side:setup')
  await go('curveRefits')
  await field('curveRefitScope').selectOption('stability')
  assert.equal(await field('curveBootstrap').count(), 0)
  assert.equal(await field('reviewCurve').count(), 0)
  assert.equal(await field('curveCoefficient').isVisible(), false)
  await field('curveDraws').fill('240')
  await field('curveEnvelope').selectOption('simultaneous')
  await field('curveSamples').check()
  await runFits()
  assert.match(await run('$("#rfStats").textContent'), /240 of 240 complete/)
  assert.match(await run('$("#rfPreview").textContent'), /First-place/)
  await act('weights')
  assert.match(await run('$("#rfPreview").textContent'), /Model weights/)
  await act('stability')
  assert.equal(await p.locator('#rfPreview tbody tr').count(), 3)
  await act('errors')
  assert.match(await run('$("#rfPreview").textContent'), /Out-of-bag/)
  await p.setViewportSize({ width: 390, height: 808 })
  assert.deepEqual(
    await run(
      'Array.from(document.querySelectorAll(".rf-pop,.rf-settings,.rf-view,#rfEditor,.rf-grid")).map(n=>n.scrollWidth-n.clientWidth)',
    ),
    [0, 0, 0, 0, 0],
  )
  await p.setViewportSize({ width: 1300, height: 908 })
  await act('weighted')
  assert.match(await run('$("#rfPreview").textContent'), /Simultaneous/)
  await apply()
  assert.deepEqual(
    await run(
      '[one().chart.link.outputName,one().chart.link.options.curveRefitScope,one().chart.link.options.curveDraws]',
    ),
    ['Reweighted curve', 'stability', 240],
  )
  await run('acts.editChart()')
  await ready()
  await go('side:setup')
  await go('curveRefits')
  assert.equal(await field('curveRefitScope').inputValue(), 'stability')
  assert.match(await run('$("#rfPreview").textContent'), /Simultaneous/)
  await click('[data-scheme="wild"]')
  await field('reviewCurve').selectOption('3')
  await runFits()
  assert.equal(await p.locator('[data-refit=errors]').isDisabled(), true)
  await act('first')
  assert.match(await run('$("#rfExplain").textContent'), /Simulated from Exponential decay/)
  await field('curveRefitScope').selectOption('model')
  await runFits()
  assert.equal(await field('curveCoefficient').isVisible(), true)
  await act('distribution')
  await apply()
  assert.equal(await run('one().chart.link.outputName'), 'Bootstrap distribution')
  await run('acts.undo()')
  assert.equal(await run('doc.things.find(o=>o.chart).chart.link.outputName'), 'Reweighted curve')
})
