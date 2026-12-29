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

  await run("openDataLab({method:'umap',view:'graph'})")
  await hold()
  await set('option.colorFeature', '2')
  await hold()
  await wait('$("#dlPreview svg")?.textContent.includes("Feature B")')
  await step('side:style')
  await set('style.heat', 'magma')

  await step('side:setup')
  await set('option.embeddingDims', '3')
  await hold()
  await wait('$("#dlPreview")?.classList.contains("dl-3d")')
  await step('side:style')
  await set('style.heat', 'cividis')

  await accept()
  assert.equal(await run('doc.things.at(-1).chart.plot.series[0].shape'), 'colorXYZ')
  assert.equal(await run('doc.things.at(-1).chart.link.options.colorFeature'), 2)
  assert.equal(await run('doc.things.at(-1).chart.style.heat'), 'cividis')
  await run("openDataLab({method:'color_bubble',view:'graph'})")
  await wait('$("#dlPreview")?.textContent.includes("nonnegative")')
  await click('#dlPreview [data-cmd=example]')
  await hold()
  await step('side:style')
  await fill('style.areaTitle', 'Weight')
  await fill('style.rampTitle', 'Expression')
  await p.keyboard.press('Tab')
  await wait(
    '$("#dlPreview svg")?.textContent.includes("Weight")&&$("#dlPreview svg")?.textContent.includes("Expression")',
  )

  await accept()
  assert.equal(await run('doc.things.at(-1).chart.style.areaTitle'), 'Weight')
})
