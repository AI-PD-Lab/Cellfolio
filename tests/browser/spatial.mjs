import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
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

  await run("openDataLab({method:'surface3d',view:'graph'})")
  await hold()
  await click('#lab [data-cmd=style]')

  const box = await p.locator('#dlPreview.dl-3d').boundingBox()
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2
  await p.mouse.move(x, y)
  await p.mouse.down()
  await p.mouse.move(x + 140, y - 60, { steps: 10 })
  await p.mouse.up()
  await hold()
  const az = () => p.locator('[data-bind="style.azimuth"]').inputValue()
  assert.equal(await az(), '104')
  await p.keyboard.press('ArrowLeft')
  assert.equal(await az(), '101')
  await p.mouse.dblclick(x, y)
  assert.equal(await az(), '34')
  await set('style.spaceColor', 'series')
  await fill('style.elevation', 46)
  await p.keyboard.press('Tab')
  await hold()

  await accept()
  assert.equal(await run('doc.things.at(-1).chart.style.elevation'), 46)
  await run("openDataLab({method:'density_contours',view:'graph'})")
  await hold()
  await click('#lab [data-cmd=style]')
  await click('[data-bind="style.fieldPoints"]')
  await set('style.fill', 'outline')
  await hold()

  await accept()
  assert.equal(await run('doc.things.at(-1).chart.style.fieldPoints'), true)
})
