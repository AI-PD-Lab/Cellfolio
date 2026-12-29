import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  const hold = () =>
    wait(
      '$("#dlPreview svg")&&!$("#lab .lab-accept").disabled && !$("#dlPreview").classList.contains("is-pending")',
    )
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

  await run("openDataLab({method:'sankey',view:'graph'})")
  await hold()
  await click('#lab [data-cmd=style]')
  await set('style.flowColor', 'target')
  await click('[data-bind="style.values"]')
  await hold()

  await accept()
  await click('[data-a=releaseChart]')
  await wait('$("#dialog").open && $("#graphDetail")')
  await p.locator('#graphDetail').selectOption('compact')

  await click('#dialog button.primary')
  await wait('!$("#dialog").open && sel.length>5')

  assert.equal(await run('doc.things.filter(o=>o.kind==="chart"&&o.hidden).length'), 1)
  assert.ok(await run('doc.things.some(o=>o.kind==="text"&&o.text.includes("Site A"))'))
  await run('acts.undo()')
  await wait('doc.things.some(o=>o.kind==="chart"&&!o.hidden&&o.chart.plot?.series[0].shape==="riverNode")')
})
