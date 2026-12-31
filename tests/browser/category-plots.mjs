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
  await newGraph('grouped_values')

  await act('categoryShape:violin')
  await ready()
  await wait(`$('[data-cmd="categoryShape:violin"]').getAttribute('aria-pressed')==='true'`)
  await set('categoryDots', 'swarm')

  await set('categoryLayer', 'rain')

  await set('graphOrientation', 'horizontal')

  const result = await place()
  assert.equal(result.link.method, 'grouped_values')
  assert.ok(result.plot.slotWidth < 0.5)
  assert.equal(result.plot.series.filter((s) => s.shape === 'cloudLeft').length, 8)
  await run('acts.new()')
  await newGraph('paired_values')

  await set('categoryLayer', 'plain')
  await set('categoryEstimate', 'dot')
  await set('connectEstimates', true)

  const paired = await place()
  assert.equal(paired.plot.series.filter((s) => s.shape === 'link').length, 18)
  assert.equal(paired.plot.series.filter((s) => s.shape === 'line').length, 2)
  await run('acts.new()')
  await newGraph('color_strip')
  await set('categoryLayer', 'plain')

  const mapped = await place()
  assert.ok(mapped.plot.jitterColor)
})
