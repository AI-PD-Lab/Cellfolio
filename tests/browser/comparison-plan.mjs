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
  await newGraph('factorial')
  await set('compareAt', 'cells')
  await set('contrastInference', 'tukey')
  assert.equal(await run('!!$("[data-bind=\\"option.adjust\\"]")'), false)
  const dialog = () => p.selectOption('[data-bind="option.contrastSet"]', 'planned')
  const cp = (k) => click('[data-cp="' + k + '"]')
  const submit = () => click('#labOverlay [type=submit]')
  await dialog()
  await wait('!!$("#cpPlan")')
  await p.selectOption('#cpMode', 'named')
  await p.fill('#cpName', 'Change in A')
  await p.fill('#cpFamily', 'Within groups')
  await cp('duplicate')
  await p.selectOption('[data-cp-cell="0"]', '3')
  await p.selectOption('[data-cp-cell="1"]', '2')
  await p.fill('#cpName', 'Change in B')
  await cp('change')
  await p.fill('#cpName', 'Difference in changes')
  await p.fill('#cpFamily', 'Interaction')
  for (const width of [1100, 760, 1480]) {
    await p.setViewportSize({ width, height: width === 1480 ? 960 : 775 })
    const side = await p.locator('.cp-aside').boundingBox(),
      weight = await p.locator('[data-cp-weight="0"]').boundingBox()
    assert.ok(side.x + side.width <= weight.x && weight.width >= 52)
    assert.ok(await p.locator('#cpPlan').evaluate((n) => n.scrollWidth <= n.clientWidth))
  }

  await p.fill('[data-cp-weight="1"]', '-2')
  await submit()
  await wait('$("#labOverlay .lab-error").textContent.includes("sum to zero")')
  await cp('balance')
  await cp('reverse')
  assert.equal(await p.inputValue('[data-cp-weight="3"]'), '-2')
  await cp('delete')
  await cp('change')
  await p.fill('#cpName', 'Difference in changes')
  await p.fill('#cpFamily', 'Interaction')
  await submit()
  await wait('$("#labOverlay").hidden')
  await ready()
  assert.equal(await p.inputValue('[data-bind="option.contrastInference"]'), 'pointwise')
  await set('contrastInference', 'maxT')

  await p.selectOption('[data-bind="output"]', 'plot:1')
  await ready()
  await act('side:style')
  const mode = p.locator('[data-bind="style.testMode"]')
  if (!(await mode.isVisible())) await click('#lab summary:has-text("Linked comparisons")')
  await mode.selectOption('all')
  await ready()

  const result = await place()
  assert.equal(result.style.testMode, 'all')
  assert.equal(result.link.options.contrastPlan.rows.length, 3)
  assert.equal(result.link.options.contrastInference, 'maxT')
  assert.deepEqual(
    result.plot.tests.map((t) => [t.a, t.b]),
    [
      [0, 1],
      [2, 3],
    ],
  )
  assert.ok(result.plot.tests.every((t) => t.adjusted))
  await run('openDataLab({target:doc.things.at(-1)})')
  await ready()
  await act('side:setup')
  await act('comparisonPlan')
  assert.equal(await p.inputValue('#cpName'), 'Change in A')
  await cp('row:2')
  assert.equal(await p.locator('[data-cp-weight]').count(), 4)
  await submit()
  await ready()
  await p.selectOption('[data-bind="output"]', 'plot:2')

  const difference = await place()
  assert.deepEqual(difference.plot.categories, ['Change in A', 'Change in B', 'Difference in changes'])
})
