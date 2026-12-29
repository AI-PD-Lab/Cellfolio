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

  await run("openDataLab({method:'compare_class',view:'graph'})")
  await hold()
  const opt = (k) => p.locator('[data-bind="option.' + k + '"]')
  const metrics = () => p.locator('#dlDesign strong').allTextContents()
  await set('option.thirdCls', 'neighbors')
  await set('option.classFocus', '0')
  await hold()
  assert.equal((await metrics())[0], '111')
  assert.equal(await opt('neighborCount').count(), 1)
  assert.ok((await run('$("#dlPreview svg").textContent')).includes('ROC · 0'))

  await set('option.classifier', 'lda')
  await hold()
  assert.equal(await opt('modelPenalty').count(), 0)
  await accept()
  assert.equal(await run('doc.things.at(-1).chart.link.options.classFocus'), '0')
  const table = {
    headers: ['Value', 'Subject', 'Group', 'Area', 'Width'],
    rows: Array.from({ length: 64 }, (_, i) => [
      i === 63 ? null : (i % 5) + 0.45,
      Math.floor(i / 4),
      i % 2 ? 'A' : 'B',
      (i % 5) + 0.16 * Math.cos(i),
      Math.sin(i),
    ]),
  }
  await run("openDataLab({method:'predict_numeric',table:" + JSON.stringify(table) + '})')
  await wait('!!$("#lab [data-bind=\\"option.modelValidate\\"]")')
  await set('option.modelValidate', 'groups')
  await set('option.modelFactors', '1')
  await hold()
  assert.equal((await metrics())[0], '63')
  await opt('modelInspect').check()
  await hold()
  assert.equal(await opt('permutationTimes').count(), 1)
  await set('output', 'plot:4')
  await hold()

  await accept()
  assert.equal(await run('doc.things.at(-1).chart.link.options.modelFactors'), 1)
})
