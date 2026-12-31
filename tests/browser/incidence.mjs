import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  const ready = () =>
    wait(
      '!!$("#dlPreview svg")&&!$("#lab .lab-accept").disabled && !$("#dlPreview").classList.contains("is-pending")',
    )
  const act = (k) => click('#lab [data-cmd="' + k + '"]:visible')
  const set = async (k, v) => {
    const node = p.locator('#lab [data-bind="option.' + k + '"]').first()
    if (typeof v === 'boolean') await node.setChecked(v)
    else await node.selectOption(v)
    await ready()
  }
  const newGraph = async (method, opts = {}) => {
    await run(
      'openDataLab({method:' +
        JSON.stringify(method) +
        ',initialOptions:' +
        JSON.stringify(opts) +
        ',view:"graph"})',
    )
    await wait('$("#lab").open&&!!$("#dlMethods")')
    await ready()
  }
  const place = async () => {
    await ready()
    await click('#lab .lab-accept')
    await wait('!$("#lab").open')
    return run('doc.things.at(-1).chart')
  }
  await newGraph('competing')
  await set('grayTest', 'global')
  await set('cifCause', '1')
  await set('stateCharts', true)
  await set('curveCI', true)
  const at = p.locator('[data-bind="option.incidenceTimes"]')
  await at.fill('5, 10, 15')
  await at.blur()
  await set('cifCompare', 'all')
  await wait('!!$("[data-bind=output] option[value=\\"plot:3\\"]")')

  await p.selectOption('[data-bind="output"]', 'plot:1')
  await ready()

  const installed = await place()
  assert.equal(installed.link.options.cifCause, 1)
  assert.equal(installed.link.options.grayTest, 'global')
  assert.deepEqual(
    installed.plot.series.map((v) => v.name),
    ['Event 1', 'Other events', 'Event-free'],
  )
  for (const [i, row] of installed.plot.series[0].points.entries()) {
    const mass = installed.plot.series.reduce((s, v) => s + v.points[i][3], 0)
    assert.ok(Math.abs(mass - 1) < 1e-8)
  }
  await run('openDataLab({target:doc.things.at(-1),view:"graph"})')
  await ready()
  await p.selectOption('[data-bind="output"]', 'plot:3')
  await ready()

  const comparison = await place()
  assert.equal(comparison.plot.title, 'Incidence differences')
  assert.equal(comparison.plot.categories.length, 3)
  assert.equal(comparison.plot.series[1].name, 'Estimate only')
  assert.equal(comparison.plot.series[1].points[0][0], 0)
})
