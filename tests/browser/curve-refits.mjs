import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  await p.setViewportSize({ width: 1420, height: 926 })
  let calls = 0
  p.on('request', (req) => {
    if (req.url().includes('api/science') && req.postData()?.includes('"curveBootstrap":"wild"')) calls++
  })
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
  }
  const apply = async () => {
    await click('#labOverlay button[type=submit]')
    await wait('$("#labOverlay").hidden')
    await ready()
  }
  await run('openDataLab({method:"global_fit",view:"graph",initialOptions:{shared:["Start","Plateau"]}})')
  await ready()
  await go('side:setup')
  await go('curveRefits')
  const active = async (k) =>
    assert.equal(await p.locator('#rfEditor [data-refit="' + k + '"]').getAttribute('aria-pressed'), 'true')
  const close = async () => {
    await click('#lab .lab-accept')
    await wait('!$("#lab").open')
  }
  await click('[data-scheme="replicates"]')
  await field('curveDraws').fill('200')
  await runFits()
  assert.match(await run('$("#labOverlay .lab-error").textContent'), /two observations/)
  await click('[data-scheme="wild"]')
  await field('curveUnits').check()
  await field('curveDraws').fill('400')
  await field('curveEnvelope').selectOption('simultaneous')
  await field('curveSamples').check()
  await runFits()
  assert.match(await run('$("#rfStats").textContent'), /400 of 400 usable/)
  assert.equal(await run('$("#labOverlay .lab-error").textContent'), '')
  await active('curves')
  assert.match(await run('$("#rfPreview").textContent'), /Simultaneous/)
  await act('distribution')
  assert.match(await run('$("#rfPreview").textContent'), /Bootstrap distribution/)
  await act('estimates')
  assert.equal(await p.locator('#rfPreview tbody tr').count(), 4)
  await act('joint')
  assert.match(await run('$("#rfPreview").textContent'), /400 paired estimates/)
  assert.equal(calls, 1)
  await apply()
  assert.equal(calls, 1)
  const outputs = await p.locator('#dlPlotBar select option').allTextContents()
  assert.ok(outputs.includes('Table · Individual refits'))
  await go('curveRefits')
  await active('joint')
  await p.setViewportSize({ width: 432, height: 816 })
  assert.deepEqual(
    await run(
      'Array.from(document.querySelectorAll(".rf-pop,.rf-settings,.rf-view,#rfEditor,.rf-grid")).map(n=>n.scrollWidth-n.clientWidth)',
    ),
    [0, 0, 0, 0, 0],
  )
  await p.setViewportSize({ width: 1280, height: 854 })
  await apply()
  assert.equal(calls, 1)
  await close()
  assert.deepEqual(
    await run(
      '[one().chart.link.outputName,one().chart.link.options.curveBootstrap,one().chart.link.options.curveDraws,one().chart.link.options.curveUnits]',
    ),
    ['Bootstrap joint estimates', 'wild', 400, 'rows'],
  )
  await run('acts.editChart()')
  await ready()
  await go('side:setup')
  await go('curveRefits')
  await active('joint')
  await field('curveCoefficient').selectOption('3')
  await field('curveJoint').selectOption('4')
  await runFits()
  await active('joint')
  assert.match(await run('$("#rfPreview").textContent'), / · k/)
  await apply()
  await close()
  assert.deepEqual(
    await run('[one().chart.link.options.curveCoefficient,one().chart.link.options.curveJoint]'),
    [3, 4],
  )
  await run('acts.editChart()')
  await ready()
  await go('side:setup')
  await go('curveRefits')
  await act('off')
  await ready()
  await close()
  assert.equal(await run('one().chart.plot.title'), 'Fitted curves')
  assert.equal(await run('"curveBootstrap" in one().chart.link.options'), false)
  await run('acts.undo()')
  assert.equal(await run('doc.things.find(o=>o.chart).chart.link.outputName'), 'Bootstrap joint estimates')
  await run(
    'openDataLab({method:"curve_set",view:"graph",initialExample:true,initialOptions:{curveModels:["line","quadratic"]}})',
  )
  await ready()
  await go('side:setup')
  await go('curveRefits')
  await field('reviewCurve').selectOption('2')
  await field('curveDraws').fill('200')
  await field('curveEnvelope').selectOption('none')
  await runFits()
  assert.equal(await p.locator('#rfEditor [data-refit=curves]').isDisabled(), true)
  await act('estimates')
  assert.equal(await p.locator('#rfPreview tbody tr').count(), 3)
  await apply()
  await close()
  assert.equal(await run('one().chart.link.outputName'), 'Bootstrap intervals')
  assert.equal(await run('one().chart.link.options.reviewCurve'), 2)
})
