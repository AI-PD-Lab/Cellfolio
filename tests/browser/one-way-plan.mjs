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
  let initial = true
  for (const [id, selector, decision] of [
    ['anova', 'posthoc', 'maxT'],
    ['summary_anova', 'summaryFollow', 'bonferroni'],
    ['anova_long', 'longFollow', 'sidak'],
    ['repeated', 'posthoc', 'pointwise'],
  ]) {
    if (!initial) await run('acts.new()')
    initial = false
    await newGraph(id)
    await p.selectOption('[data-bind="option.' + selector + '"]', 'planned')
    await wait('!!$("#cpPlan")')
    await p.fill('#cpName', 'Study comparison')
    await p.selectOption('[data-cp-cell="0"]', '2')
    await p.selectOption('[data-cp-cell="1"]', '1')
    await click('[data-cp="pair"]')
    await p.fill('#cpName', 'Second vs first')
    await click('#labOverlay [type=submit]')
    await wait('$("#labOverlay").hidden')
    await ready()
    if (decision !== 'pointwise') await set('contrastInference', decision)
    if (id === 'anova') {
      assert.equal(await p.locator('[data-bind="option.seed"]').count(), 1)
      await set('posthoc', 'dunnett')
      assert.equal(await p.locator('[data-bind="option.seed"]').count(), 1)
      assert.equal(await p.locator('[data-bind="option.contrastInference"]').count(), 0)
      await p.selectOption('[data-bind="option.posthoc"]', 'planned')
      await wait('!!$("#cpPlan")')
      assert.equal(await p.inputValue('#cpName'), 'Study comparison')
      await click('#labOverlay [type=submit]')
      await wait('$("#labOverlay").hidden')
      await ready()
    }
    const result = await place()
    assert.equal(result.link.options.contrastInference, decision)
    assert.equal(result.link.options[selector], 'planned')
    assert.deepEqual(result.link.options.contrastPlan.factors, ['Group'])
    assert.deepEqual(
      result.plot.tests.map((t) => [t.a, t.b]),
      [
        [1, 2],
        [0, 1],
      ],
    )
  }
})
