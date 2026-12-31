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
  const open = async (label) => {
    const sel = '#lab [data-fold="' + label + '"]'
    if (
      !(await p
        .locator(sel)
        .first()
        .evaluate((x) => x.open))
    )
      await click(sel + ' > summary')
  }
  const choose = async (k, v) => {
    const node = p.locator('#lab [data-bind="' + k + '"]').first()
    await node.selectOption(v)
    await ready()
  }
  const num = async (k, v) => {
    const node = p.locator('#lab [data-bind="' + k + '"]').first()
    await node.fill(String(v))
    await node.press('Tab')
    await ready()
  }

  await p.setViewportSize({ width: 1420, height: 855 })
  await newGraph('survival', { curveCI: true })
  await act('style')
  await open('Bars and intervals')
  await choose('style.bandMode', 'lines')
  await choose('style.errorPattern', 'dash')
  await num('style.errorWeight', 1.45)

  await open('Series')
  await open('tone0')
  await choose('tone.0.bandMode', 'bars')
  await choose('tone.0.errorPattern', 'solid')
  await num('tone.0.bandEvery', 2)
  await choose('tone.0.errorSide', 'minus')

  const result = await place()
  assert.equal(result.style.bandMode, 'lines')
  assert.equal(result.style.tones[0].bandEvery, 2)
  assert.equal(result.style.tones[0].bandMode, 'bars')
  assert.equal(result.plot.series[0].shape, 'band')
  await run('acts.new()')
  await newGraph('quantile_band')
  await act('style')
  await open('Bars and intervals')
  await choose('style.bandMode', 'lines')
  await choose('style.errorPattern', 'dot')
  await num('style.errorWeight', 1.6)

  const second = await place()
  assert.equal(second.style.bandMode, 'lines')
  assert.equal(second.style.errorWeight, 1.6)
})
