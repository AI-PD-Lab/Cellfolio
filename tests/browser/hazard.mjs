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
  await p.setViewportSize({ width: 1400, height: 875 })
  await newGraph('cox_intervals')
  await act('side:setup')
  await set('phTest', 'km')
  await set('scaledResiduals', true)
  await set('residualAxis', 'transform')
  await set('eventResiduals', 'predictor')
  await set('influencePlot', true)
  await act('termBuilder')
  await wait('!!$("#rgSetup")')
  assert.equal(await p.locator('[data-rg="add"]').count(), 0)
  assert.deepEqual(await p.locator('#rgVariables article b').allTextContents(), ['Score', 'Group'])
  await p.locator('[data-rg-edit="pick-B"]').check()
  await click('[data-rg="interaction"]')
  await p.selectOption('[data-rg-edit="ref-B"]', 'L1')

  await click('#labOverlay button[type=submit]')
  await wait('$("#labOverlay").hidden')
  await ready()
  await wait('!!$("[data-bind=output] option[value=\\"plot:9\\"]")')
  await p.selectOption('[data-bind="output"]', 'plot:2')
  await ready()

  const result = await place()
  assert.equal(result.link.options.hazardModel, 'all + A:B')
  assert.equal(result.link.options.termCoding.B, 'B')
  assert.match(result.plot.title, /Scaled Schoenfeld/)
  await run('openDataLab({target:doc.things.at(-1),view:"graph"})')
  await ready()
  await act('side:setup')
  await act('termBuilder')
  await wait('!!$("#rgSetup")')
  assert.equal(await p.inputValue('[data-rg-edit="ref-B"]'), 'L1')
  assert.equal(await p.inputValue('[data-rg-expr="0"]'), 'all + A:B')
  await click('#labOverlay [data-cmd=dismiss]')
  await set('clusterSE', false)
  await set('intervalMode', 'recurrent')
  assert.equal(await p.locator('[data-bind="option.clusterSE"]').count(), 0)
  await p.selectOption('[data-bind="output"]', 'plot:1')
  await ready()
  const recurrent = await place()
  assert.equal(recurrent.link.options.clusterSE, true)
  assert.match(recurrent.plot.title, /Cumulative baseline rate/)
})
