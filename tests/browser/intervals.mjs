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
  await newGraph('error_xy')
  await act('style')
  await open('Bars and intervals')
  await choose('style.errorPattern', 'dash')
  await num('style.errorWeight', 1.3)
  await choose('style.errorSide', 'plus')
  await choose('style.xErrorSide', 'minus')

  await open('Series')
  await open('tone0')
  await choose('tone.0.errorPattern', 'dot')
  await choose('tone.0.errorSide', 'minus')

  await act('resetError:0')
  await ready()
  const saved = await place()
  assert.equal(saved.style.errorPattern, 'dash')
  assert.equal(saved.style.errorSide, 'plus')
  assert.equal(saved.style.xErrorSide, 'minus')
  assert.equal(saved.style.errorWeight, 1.3)
  assert.equal(saved.style.tones?.[0]?.errorPattern, undefined)
  await run('acts.new()')
  await newGraph('paired_values')
  await set('categoryLayer', 'plain')
  await set('connectEstimates', true)
  await act('style')
  await open('Distribution')
  await choose('style.pairPattern', 'dot')
  await num('style.pairWeight', 2)
  await num('style.pairStrength', 0.66)

  const paths = await place()
  assert.equal(paths.style.pairStrength, 0.66)
  await run(
    "doc=engine.validate({name:'Visits',w:950,h:620,things:[]});sel=[];fit();paint();inspector();acts.seriesGraph()",
  )
  await wait('!!$("#sg-preview svg")')
  await click('#dialog summary:has-text("Error bars")')
  await p.locator('[data-sgv="tone:errorPattern"]').selectOption('dash')
  await p.locator('[data-sgv="tone:errorSide"]').selectOption('plus')

  await click('#dialog button.primary')
  await wait('!$("#dialog").open')
  assert.equal(await run('doc.things.at(-1).chart.style.tones[1].errorSide'), 'plus')
})
