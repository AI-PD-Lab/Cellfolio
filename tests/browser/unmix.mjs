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
  await p.locator('#labOverlay select').selectOption('spectra')
  await apply()
  await closed()
  await wait('!$("#lab .lab-accept").disabled && $("#ilBitmap").naturalWidth>0')
  await cmd('op:spectra.unmix')
  await cmd('spectralEditor')
  const preview = async () => {
    await wait(
      '!!$("#speEditor")&&!$("#labOverlay [type=submit]").disabled && !$("#spePreview").classList.contains("spe-pending")',
    )
    assert.ok(!(await p.locator('#speStatus.spe-error').count()))
  }
  const act = (name) => click('[data-spe="' + name + '"]')
  const field = (name) => p.locator('[data-sfield="' + name + '"]')
  await preview()
  await wait('$("#spePreview img")?.naturalWidth>0')
  assert.equal(await p.locator('[data-srow]').count(), 3)

  await act('curves')
  assert.equal(await p.locator('#spePreview polyline').count(), 3)

  await field('include_error').check()
  await preview()
  await act('output')
  await p.locator('#speChannel').selectOption('3')
  await preview()
  await wait('$("#spePreview img")?.naturalWidth>0')

  await act('op-spectra.discover')
  await field('method').selectOption('PCA')
  await preview()
  await act('numbers')
  assert.ok((await p.locator('#spePreview').textContent()).includes('PC 1'))
  await field('method').selectOption('NMF')
  await field('components').fill('3')
  await preview()
  await act('reuse')
  await preview()
  await act('grid')
  const matrix = await field('matrix').inputValue()
  assert.ok(matrix.includes('Source 1:'))
  await field('matrix').fill('1, 0, 3')
  await wait('!!$("#speStatus.spe-error")')
  await field('matrix').fill(matrix)
  await act('grid')
  await preview()
  await field('include_error').check()
  await preview()
  await apply()
  await closed()
  await wait('!$("#lab .lab-accept").disabled')

  await click('#lab .lab-accept')
  await wait('!$("#lab").open&&one()?.imageLab?.recipe?.steps?.[0]?.op==="spectra.unmix"')
  assert.ok(await run('one().imageLab.recipe.steps[0].params.include_error'))
})
