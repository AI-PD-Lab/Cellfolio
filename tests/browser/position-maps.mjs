import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await p.setViewportSize({ width: 1410, height: 871 })
  await run('openDataLab({method:"plate_map",view:"graph"})')
  const ready = () =>
    wait(
      '$("#dlPreview svg")&&!$("#lab .lab-accept").disabled && !$("#dlPreview").classList.contains("is-pending")',
    )
  const fld = (k) => p.locator('[data-bind="' + k + '"]').first()
  const opt = (k, v) => fld(k).selectOption(v)
  const commit = async () => {
    await ready()
    await click('#lab .lab-accept')
    await wait('!$("#lab").open')
  }
  await ready()
  await wait('$("#dlPreview svg").textContent.includes("A1 ·")')

  await click('#lab [data-cmd=style]')
  await opt('style.mapView', 'plate')
  const show = async (key) => {
    const node = fld('style.' + key)
    await node.evaluate((el) => {
      let p = el.closest('details')
      while (p) {
        p.open = true
        p = p.parentElement.closest('details')
      }
    })
  }
  await show('heatValues')
  await fld('style.heatValues').check()
  await opt('style.mapMarks', 'address')
  await show('mapKey')
  await opt('style.mapKey', 'bottom')
  await show('heat')
  await opt('style.heat', 'icefire')
  await ready()

  await show('mapMarks')
  await opt('style.mapMarks', 'value')
  await show('mapView')
  await opt('style.mapView', 'hexagons')
  await ready()

  await opt('style.mapView', 'plate')
  await show('mapMissing')
  await opt('style.mapMissing', 'open')
  await commit()
  assert.equal(await run('one().chart.plot.gridMeta.plate'), true)
  assert.equal(await run('one().chart.plot.series[0].points.length'), 93)
  assert.equal(await run('one().chart.style.mapKey'), 'bottom')
  await run('sel=[];openDataLab({method:"factor_map",view:"graph"})')
  await wait('!!$("#labToolbar [data-cmd=example]")')
  await click('#labToolbar [data-cmd=example]')
  await ready()
})
