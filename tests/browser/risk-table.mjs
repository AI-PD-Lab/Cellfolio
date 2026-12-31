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
  await newGraph('survival')
  await set('weighting', 'fh')
  await set('curveCI', true)
  await set('reverseKM', true)
  await set('hazardRatio', 'cox')
  await set('ties', 'breslow')
  const times = p.locator('[data-bind="option.survivalTimes"]')
  await times.fill('0, 5, 10, 15, 20')
  await times.blur()
  await wait('!!$("[data-bind=output] option[value=\\"plot:2\\"]")')
  await ready()

  await p.selectOption('[data-bind="output"]', 'plot:1')
  await ready()

  await p.selectOption('[data-bind="output"]', 'plot:2')
  await ready()

  await p.selectOption('[data-bind="output"]', 'plot:0')
  await ready()
  await act('side:style')
  const style = async (k, v) => {
    await p.selectOption('[data-bind="style.' + k + '"]', v)
    await ready()
  }
  await style('riskMode', 'riskPercent')
  await style('riskSchedule', 'readings')
  await style('medianGuides', 'both')

  assert.ok(await p.locator('#dlPreview svg').evaluate((n) => n.textContent.includes(' / 100.0%')))
  assert.ok(await p.locator('#dlPreview svg').evaluate((n) => n.textContent.includes('0 / —')))
  const result = await place()
  assert.deepEqual(result.plot.riskTimes, [0, 5, 10, 15, 20])
  assert.equal(result.style.medianGuides, 'both')
  assert.equal(result.plot.medians.length, 2)
  assert.equal(result.link.options.ties, 'breslow')
  await run('openDataLab({target:doc.things.at(-1),view:"graph"})')
  await ready()
  assert.equal(await p.inputValue('[data-bind="style.riskSchedule"]'), 'readings')
  await style('riskMode', 'full')

  const revised = await place()
  assert.equal(revised.style.riskMode, 'full')
})
