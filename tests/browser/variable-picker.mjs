import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  const rows = Array.from({ length: 36 }, (_, j) => [
    ['Day 14', 'Day 3', 'Baseline'][j % 3],
    (27 - 4 * (j % 3) + Math.sin(j) * 4).toFixed(2),
    ['North', 'South'][j % 2],
    'Sample ' + (101 + j),
    j % 3 ? 2.4 + j : null,
    j + 1,
    j % 2 ? 'check' : 0,
  ])
  const table = { headers: ['Visit', 'Response', 'Center', 'Sample ID', 'Mass', 'Position', 'Flag'], rows }
  const ready = () =>
    wait(
      '!!$("#dlPreview svg")&&!$("#lab .lab-accept").disabled && !$("#dlPreview").classList.contains("is-pending")',
    )
  const act = (k) => click('#lab [data-cmd="' + k + '"]:visible')
  const x = (k) => click('#vpPicker [data-vp="' + k + '"]')
  const confirm = async () => {
    await click('#labOverlay [type=submit]')
    await wait('$("#labOverlay").hidden')
    await ready()
  }
  const root = p.locator('#vpPicker')
  const names = () => root.locator('[data-rank] b').allTextContents()
  await run(
    'openDataLab({method:"anova_long",table:' + JSON.stringify(table) + ',initialOptions:{columns:[0,1]}})',
  )
  await wait('!!$("#lab .dl-variable")')
  await ready()
  await act('pickVariables')

  await root.locator('select').selectOption('numbers')
  assert.equal(await root.locator('.vp-col').count(), 3)
  await root.locator('select').selectOption('labels')
  await root.locator('input').fill('south')
  assert.equal(await root.locator('.vp-col').count(), 1)
  await x('choose:2')
  await x('slot:0')
  await x('choose:0')
  await x('levels')
  assert.deepEqual(await names(), ['Day 14', 'Day 3', 'Baseline'])
  await x('sort:az')
  assert.deepEqual(await names(), ['Baseline', 'Day 3', 'Day 14'])
  await x('sort:reverse')
  await root.locator('[data-rank="2"]').dragTo(root.locator('[data-rank="0"]'))
  assert.deepEqual(await names(), ['Baseline', 'Day 14', 'Day 3'])
  await x('up:2')

  await confirm()

  await click('#lab .lab-accept')
  await wait('!$("#lab").open')
  const opts = () => run('doc.things.at(-1).chart.link.options')
  assert.deepEqual((await opts()).levelOrder, { 0: ['Baseline', 'Day 3', 'Day 14'] })
  assert.deepEqual(await run('doc.things.at(-1).chart.plot.categories'), ['Baseline', 'Day 3', 'Day 14'])
  assert.equal(
    await run('doc.sheets.find(v=>v.id===doc.things.at(-1).chart.link.sheet).rows[0][0]'),
    'Day 14',
  )
  await run("openDataLab({target:doc.things.at(-1),view:'split'})")
  await ready()
  await act('side:setup')
  await act('orderLevels')
  assert.deepEqual(await names(), ['Baseline', 'Day 3', 'Day 14'])
  await x('sort:first')
  await confirm()
  await click('#lab .lab-accept')
  await wait('!$("#lab").open')
  assert.equal((await opts()).levelOrder, undefined)
  assert.deepEqual(await run('doc.things.at(-1).chart.plot.categories'), ['Day 14', 'Day 3', 'Baseline'])
})
