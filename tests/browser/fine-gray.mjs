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
  await p.setViewportSize({ width: 1400, height: 874 })
  await newGraph('fine_gray')
  await act('side:setup')
  const fld = (k) => '[data-bind="option.' + k + '"]'
  assert.equal(await p.locator(fld('targetCause') + ' option').count(), 2)
  await set('causeSpecific', true)
  await set('riskWeights', true)
  await wait('!!$("[data-bind=output] option[value=\\"plot:3\\"]")')

  await set('targetCause', '2')
  await wait('$("#dlPreview svg").textContent.includes("Event 2")')
  await p.selectOption('[data-bind="output"]', 'plot:3')
  await ready()

  await set('censorGroups', true)
  await ready()
  await act('termBuilder')
  await wait('!!$("#rgSetup")')
  assert.deepEqual(await p.locator('#rgVariables article b').allTextContents(), ['Score'])
  await click('#labOverlay [data-cmd=dismiss]')
  await p.selectOption('[data-bind="output"]', 'plot:2')
  await ready()

  const result = await place()
  assert.equal(result.link.options.targetCause, 2)
  assert.equal(result.link.options.censorGroups, true)
  assert.equal(result.plot.series.length, 2)
  assert.equal(result.plot.title, 'Estimated censoring survival')
})
