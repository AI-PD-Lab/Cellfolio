import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  const table = {
    headers: [
      'Minute',
      'Control · 1',
      'Control · 2',
      'Control · 3',
      'Treatment · 1',
      'Treatment · 2',
      'Treatment · 3',
    ],
    rows: Array.from({ length: 10 }, (_, i) => [
      i,
      1.7 + 0.3 * Math.cos(0.6 * i) + 0.1 * i,
      2 + 0.4 * Math.sin(i) + 0.12 * i,
      1.9 + 0.3 * Math.sin(0.6 * i) + 0.16 * i,
      1.8 + 0.28 * Math.sin(i) + 0.48 * i,
      2 + 0.5 * i + 0.4 * Math.cos(i),
      2.2 + 0.49 * i,
    ]),
  }
  const ready = () =>
    wait(
      '!!$("#dlPreview svg")&&!$("#lab .lab-accept").disabled && !$("#dlPreview").classList.contains("is-pending")',
    )
  const field = (k) => p.locator('[data-bind="option.' + k + '"]').first()
  await run(
    'openDataLab({method:"replicates",table:' +
      JSON.stringify(table) +
      ',initialOptions:{seriesData:"raw",seriesWidth:3,error:"sd",seriesPoints:true}})',
  )
  await ready()
  await click('#lab [data-cmd="side:setup"]:visible')
  assert.equal(await field('seriesWidth').inputValue(), '3')
  assert.equal(await field('confidence').count(), 0)
  assert.equal(await field('seriesPoints').isChecked(), true)
  await field('seriesData').scrollIntoViewIfNeeded()

  await field('seriesData').selectOption('distances')
  assert.equal(await field('seriesWidth').count(), 0)
  assert.equal(await field('error').count(), 0)
  await field('seriesData').selectOption('raw')
  await field('error').selectOption('ci')
  await field('confidence').waitFor()
  await ready()
  await click('#lab .lab-accept')
  await wait('!$("#lab").open')
  const chart = await run('doc.things.at(-1).chart')
  assert.equal(chart.plot.series.length, 4)
  assert.equal(chart.link.options.seriesWidth, 3)
  assert.equal(chart.plot.series[3].shape, 'lineerror')
  await run("openDataLab({target:doc.things.at(-1),view:'split'})")
  await ready()
  await click('#lab [data-cmd="side:setup"]:visible')
  assert.equal(await field('seriesWidth').inputValue(), '3')
  await field('seriesData').selectOption('sd')
  await ready()
  await click('#lab .lab-accept')
  await wait('!$("#lab").open')
  assert.equal(await run('doc.things.at(-1).chart.plot.series.length'), 3)
})
