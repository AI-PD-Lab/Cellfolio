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

  await run("openDataLab({method:'raincloud',view:'graph'})")
  await hold()
  await click('#lab [data-cmd=style]')
  await click('#lab [data-cmd=chartLooks]')
  await click('#lab [data-look="preset4"]')

  await p.locator('#lookName').fill('Dark room')
  await click('#lookSave')
  await wait('$("#lab [data-look=saved0]")')

  await click('#labOverlay [type=submit]')
  await wait('$("#labOverlay").hidden')
  await accept()
  assert.equal(await run('doc.things.at(-1).chart.style.theme'), 'dark')
  await run("openDataLab({method:'beeswarm',view:'graph'})")
  await click('#lab [data-cmd=example]')
  await hold()
  await click('#lab [data-cmd=style]')
  await click('#lab [data-cmd=chartLooks]')
  await click('#lab [data-look="saved0"]')
  await click('#lookRemove')
  await click('#lookRemove')
  await wait('!$("#lab [data-look=saved0]")')
  await click('#lab [data-look="graph0"]')

  await click('#labOverlay [type=submit]')
  await wait('$("#labOverlay").hidden')
  await accept()
  assert.equal(await run('doc.things.at(-1).chart.style.theme'), 'dark')
})
