import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  const hold = () =>
    wait(
      '$("#dlPreview svg")&&!$("#lab .lab-accept").disabled && !$("#dlPreview").classList.contains("is-pending")',
    )
  const fill = (key, value) =>
    p
      .locator('[data-bind="' + key + '"]')
      .first()
      .fill('' + value)
  const set = (key, v) =>
    p
      .locator('[data-bind="' + key + '"]')
      .first()
      .selectOption(v)
  const accept = async () => {
    await hold()
    await click('#lab .lab-accept')
    await wait('!$("#lab").open')
  }

  const step = (action) => click('#lab [data-cmd="' + action + '"]:visible')

  const table = {
    headers: ['Subject', 'Value', 'Group'],
    rows: [
      ['P1', 11, 'A'],
      ['P2', 14, 'A'],
      ['P3', 17, 'A'],
      ['P4', 14, 'A'],
      ['P1', 13, 'B'],
      ['P2', 15, 'B'],
      ['P3', 20, 'B'],
      ['P4', 18, 'B'],
    ],
  }
  await run('openDataLab({method:"t_long",table:' + JSON.stringify(table) + '})')
  await wait('!!$("#lab .dl-variable")')
  const slot = (i) => p.locator('[data-bind="slot.' + i + '"]')
  const drag = (column, index) => p.locator('#dlGrid [data-assign="' + column + '"]').dragTo(slot(index))
  await drag(2, 0)
  assert.equal(await slot(0).inputValue(), '2')
  await hold()
  await set('option.longT', 'paired')
  await hold()
  assert.equal(await slot(2).inputValue(), '0')

  await set('slot.1', '0')
  assert.equal(await slot(2).inputValue(), '1')
  await drag(0, 2)
  assert.equal(await slot(1).inputValue(), '1')
  await hold()
  await step('view:results')

  await step('view:graph')
  await accept()
  assert.deepEqual(await run('doc.things.at(-1).chart.link.options.columns'), [2, 1, 0])
  await run("openDataLab({target:doc.things.at(-1),view:'split'})")
  await hold()
  await step('side:setup')
  assert.equal(await slot(0).inputValue(), '2')
  await set('option.longT', 'welch')
  await hold()
  assert.equal(await slot(2).count(), 0)
  await accept()
  assert.deepEqual(await run('doc.things.at(-1).chart.link.options.columns'), [2, 1])
})
