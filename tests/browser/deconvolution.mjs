import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run('acts.imageLab()')
  await wait('!$("#lab .lab-accept").disabled && $("#ilBitmap").naturalWidth>0')
  const cmd = (k) => click('#lab [data-cmd="' + k + '"]:visible'),
    apply = () => click('#labOverlay [type=submit]'),
    closed = () => wait('$("#labOverlay").hidden')

  await cmd('examples')
  await p.locator('#labOverlay select').selectOption('spots')
  await apply()
  await closed()
  await wait('!$("#lab .lab-accept").disabled && $("#ilBitmap").naturalWidth>0')
  await cmd('op:restore.detail')
  await cmd('restoreEditor')
  const ready = () =>
    wait(
      '!!$("#rcEditor")&&!$("#labOverlay [type=submit]").disabled && $("#rcOutput").naturalWidth>0 && !$("#rcEditor").classList.contains("rc-wait")',
    )
  const act = (name) => click('[data-restore="' + name + '"]')
  const field = (name) => p.locator('[data-rc-field="' + name + '"]')
  await ready()
  await field('sigma').fill('2')
  await ready()

  const box = await p.locator('#rcCompare').boundingBox()
  await p.mouse.move(box.x + box.width * 0.5, box.y + 55)
  await p.mouse.down()
  await p.mouse.move(box.x + box.width * 0.7, box.y + 55, { steps: 6 })
  await p.mouse.up()
  assert.ok(Number(await p.locator('#rcCompare input').inputValue()) > 62)
  await act('chart')
  await wait('!!$("#rcGraph svg")')

  await act('restore.psf')
  await field('kernel').selectOption('Motion')
  await field('angle').fill('28')
  await ready()

  await act('restore.blur')
  await ready()
  await act('restore.detail')
  await field('method').selectOption('Wiener')
  await ready()
  await field('kernel').selectOption('Gaussian')
  await field('result').selectOption('Residual')
  await ready()
  await act('only')

  await field('result').selectOption('Restored')
  await field('method').selectOption('Richardson–Lucy')
  await field('iterations').fill('16')
  await ready()
  await apply()
  await closed()
  await wait('!$("#lab .lab-accept").disabled')
  await click('#lab .lab-accept')
  await wait('!$("#lab").open&&one()?.imageLab?.recipe?.steps?.[0]?.op==="restore.detail"')
  assert.equal(await run('one().imageLab.recipe.steps[0].params.iterations'), 16)
})
