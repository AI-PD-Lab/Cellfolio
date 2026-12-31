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
  await newGraph('fine_gray')
  await act('side:setup')
  await act('eventProfiles')
  await wait('!!$("#epRows tr")')
  const ep = (k, j) => p.locator((j != null ? '[data-ep-row="' + j + '"] ' : '') + '[data-ep="' + k + '"]')
  const field = (j, k) => p.locator('[data-ep-row="' + j + '"] [data-ep-val="' + k + '"]')
  assert.equal(await field(1, 0).inputValue(), 'B')
  await field(0, 'name').fill('Reference')
  await field(1, 'name').fill('Comparison')
  await field(0, 1).fill('0')
  await field(1, 1).fill('0')
  await ep('copy', 1).click()
  await field(2, 'name').fill('Higher score')
  await field(2, 1).fill('1.5')
  await p.check('#epBands')
  await p.selectOption('#epPairs', 'all')
  await p.fill('#epTimes', '0, 3, 6, 12, 24')

  const apply = async () => {
    await click('#labOverlay button[type=submit]')
    await wait('$("#labOverlay").hidden')
    await ready()
  }
  await apply()
  await wait('$("#dlPreview svg").textContent.includes("by profile")')

  const out = await place()
  assert.equal(out.link.options.eventProfiles.rows[2].name, 'Higher score')
  assert.deepEqual(out.link.options.eventProfiles.rows[0].values, ['A', 0])
  assert.equal(out.plot.series.length, 3)
  assert.equal(out.plot.series[1].shape, 'band')
  assert.equal(out.link.options.profileCompare, 'all')
  await run('openDataLab({target:doc.things.at(-1),view:"graph"})')
  await ready()
  await act('side:setup')
  await act('eventProfiles')
  await wait('!!$("#epRows tr")')
  assert.equal(await field(2, 1).inputValue(), '1.5')
  await ep('first', 2).click()
  assert.equal(await field(0, 'name').inputValue(), 'Higher score')
  await ep('remove', 1).click()
  await p.selectOption('#epVary', '1')
  await ep('vary').click()
  assert.equal(await p.locator('#epRows tr').count(), 3)
  assert.ok(+(await field(0, 1).inputValue()) < +(await field(2, 1).inputValue()))
  await p.fill('#epTimes', '1, 0')
  await click('#labOverlay button[type=submit]')
  await wait('$("#labOverlay .lab-error").textContent.includes("increasing")')
  await p.fill('#epTimes', '1, 6')
  await apply()
  await ready()
  await p.selectOption('[data-bind="output"]', 'plot:3')
  await ready()

  const ratios = await place()
  assert.equal(ratios.plot.title, 'Profile comparisons')
  assert.equal(ratios.plot.series[0].points.length, 3)
})
