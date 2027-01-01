import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
import { workbookCurves } from '../workbook-artwork.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  await p.setViewportSize({ width: 1472, height: 914 })
  await run("replaceDoc(engine.validate({name:'Recovery',w:1280,h:850,things:[]}))")
  const submit = '#labOverlay [type=submit]'
  await p.setInputFiles('#open', {
    name: 'Study results.prism',
    mimeType: 'application/zip',
    buffer: workbookCurves(),
  })
  await p.waitForSelector('#wbRecover')
  await click('#wbRecover')
  const ready = async () => {
    await wait('!$("#labOverlay [type=submit]").disabled&&$("#wpPaper")&&$("#wpPaper img")?.complete')
  }
  const setting = (k) => p.locator('[data-wp-field="' + k + '"]')
  await ready()

  const refit = p.locator('[data-wp-refit="0"]')
  assert(!(await refit.isChecked()))
  await refit.check()
  await setting('sourceRanges').selectOption('safe')
  await setting('frames').check()
  await setting('slices').check()
  await ready()
  await wait('$("#wpNotice").textContent.includes("16 values")')

  await click('[data-wp-view=compare]')
  assert.equal(await p.locator('#wpPaper td').filter({ hasText: 'Agrees' }).count(), 16)

  await click('[data-wp-view=page]')
  await ready()
  await click(submit)
  await wait('!$("#lab").open')
  await run('sel=[doc.things.find(o=>o.chart?.link?.method==="fit_series").id];paint();inspector()')
  assert.equal(await run('one().chart.link.options.curveWidth'), 3)
  await run('acts.editChart()')
  const go = (k) => click('[data-cmd="' + k + '"]')
  const field = (k) => p.locator('#lab [data-bind="option.' + k + '"]').first()
  const update = () =>
    wait(
      '$("#dlPreview svg")&&!$("#lab .lab-accept").disabled && !$("#dlPreview").classList.contains("is-pending")',
    )
  await update()
  await go('side:setup')

  assert.equal(await field('curveWidth').inputValue(), '3')
  await field('curveDisplay').selectOption('summary')
  await field('curveObservations').selectOption('row')
  await field('band').selectOption('confidence')
  await update()
  await field('curveWidth').scrollIntoViewIfNeeded()

  await field('fitChecks').selectOption('all')
  await field('seriesReview').selectOption('2')
  await update()
  await click('#lab .lab-accept')
  await wait('!$("#lab").open')

  assert.deepEqual(
    await run(
      '[one().chart.link.options.seriesReview,one().chart.link.options.curveObservations,one().chart.plot.series.map(o=>o.shape)]',
    ),
    [2, 'row', ['error', 'error', 'band', 'band']],
  )
})
