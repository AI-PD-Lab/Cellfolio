import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run('acts.imageLab()')
  await wait('!$("#lab .lab-accept").disabled && $("#ilBitmap").naturalWidth>0')
  const cmd = (k) => click('#lab [data-cmd="' + k + '"]:visible'),
    apply = () => click('#labOverlay [type=submit]'),
    closed = () => wait('$("#labOverlay").hidden')
  const btn = (k) => click('[data-px="' + k + '"]:visible'),
    field = (k) => p.locator('[data-pval="' + k + '"]').first(),
    fx = (k) => p.locator('#pxAdd').selectOption(k)
  const idle = async () => {
    await wait('$("#pxState")&&!$("#pxState").classList.contains("lab-busy")')
    const m = await run('$("#labOverlay .lab-error").textContent')
    assert.equal(m, '')
  }
  await cmd('examples')
  await p.locator('#labOverlay select').selectOption('rgb')
  await apply()
  await closed()

  await cmd('accept')
  await wait('!$("#lab").open&&doc.things.at(-1)?.metric')
  await run('sel=[doc.things.at(-1).id];acts.scaleBar()')
  await wait('$("#smWidth")')
  assert.equal(await run('one().metric.source'), 'lab')
  const set = (key, v) => p.locator('#sm' + key).fill(String(v))
  await set('Width', 80)
  await set('Height', 50)
  await set('Unit', 'µm')
  await set('-length', 20)
  await click('#sm-ticks')
  const applyScale = () => click('#dialog button.primary')

  await applyScale()
  await wait('!dialog.open&&one().scaleBar.ticks')
  assert.equal(await run('ScaleMarks.plan(one()).span/one().w'), 0.25)
  await run('acts.crop()')
  await click('[data-framing="2"]')
  assert.equal(await p.locator('#cropCanvas [data-scale-unit]').count(), 1)

  await applyScale()
  await wait('!dialog.open&&one().crop')
  assert.equal(await run('ScaleMarks.plan(one()).span/one().w'), 0.5)
  await run('acts.scaleBar()')
  await set('-length', 70)
  assert.ok(await p.locator('#dialog button.primary').isDisabled())
  await p.locator('#sm-axis').selectOption('y')
  await set('-length', 5)
  await applyScale()
  await wait('!dialog.open&&one().scaleBar.axis==="y"')
  assert.ok(Math.abs((await run('ScaleMarks.plan(one()).span/one().h')) - 0.1) < 1e-8)

  await run('acts.scaleBar()')
  await click('#sm-on')
  await applyScale()
  await wait('!dialog.open && !one().scaleBar && one().metric.unit==="µm"')
  await run('acts.scaleBar()')
  await set('UnitY', 's')
  await p.locator('#sm-axis').selectOption('y')
  await set('-length', 5)
  await wait('$("#smResult").textContent.includes("5 s =")')
  assert.equal(await p.locator('#plotPreview [data-scale-unit=s]').count(), 1)
  await applyScale()
  await wait('!dialog.open && one().metric.unitY==="s"')
  await run('acts.scaleBar()')
  assert.equal(await p.locator('#smUnitY').inputValue(), 's')
  await p.locator('#sm-axis').selectOption('x')
  await wait('$("#smResult").textContent.includes("5 µm =")')
  await applyScale()
  await wait('!dialog.open && one().metric.unitY==="s" && one().scaleBar.axis==="x"')
})
