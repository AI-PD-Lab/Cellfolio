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

  await run("openDataLab({method:'dual_axis',view:'graph'})")
  await hold()
  await click('#lab [data-cmd=style]')
  await set('style.rightScale', 'log')
  await fill('style.rightTitle', 'Fluorescence')

  await set('tone.1.axis', 'left')
  await wait('$("#dlPreview .lab-placeholder")')
  await set('tone.0.axis', 'right')
  await hold()
  await set('tone.1.axis', 'right')
  await set('tone.0.axis', 'left')
  await hold()
  await click('[data-fold="axisRefs"] summary')
  await click('[data-cmd=addBand]')
  await fill('ref.0.label', 'Target')
  await fill('ref.0.value', '29')
  await fill('ref.0.end', '45')
  await p.keyboard.press('Tab')
  await click('[data-cmd=addRef]')
  await set('ref.1.axis', 'right')
  await fill('ref.1.value', '1500')
  await fill('ref.1.label', 'Cutoff')
  await set('ref.1.place', 'near')
  await click('[data-fold="axisTicks"] summary')
  await click('[data-cmd=addTick]')
  await set('tick.0.axis', 'x')
  await fill('tick.0.value', 4)
  await fill('tick.0.label', 'Day 4')
  await p.keyboard.press('Tab')
  await hold()

  await accept()
  assert.equal(await run('doc.things.at(-1).chart.style.rightTitle'), 'Fluorescence')
  assert.equal(await run('doc.things.at(-1).chart.style.extraTicks[0].label'), 'Day 4')
  assert.equal(await run('doc.things.at(-1).chart.style.references[1].axis'), 'right')
})
