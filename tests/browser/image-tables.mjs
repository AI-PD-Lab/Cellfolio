import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  await p.setViewportSize({ width: 1450, height: 1110 })
  await run('openImageLab()')
  const step = (cmd) => click('#lab [data-cmd="' + cmd + '"]:visible')
  const arg = (k) => p.locator('#ilSettings [data-bind="arg.' + k + '"]')
  const cmd = (k) => p.locator('[data-ijm="' + k + '"]')
  const ready = async () => {
    await wait(
      '!document.querySelector(".lab-pop [type=submit]").disabled || document.querySelector(".ijm-issue")',
    )
    assert.equal(await p.locator('.ijm-issue').count(), 0, await cmd('preview').innerText())
  }
  const valid = async () => {
    await p.waitForTimeout(360)
    await wait('!$("#labStatus").classList.contains("lab-busy")')
    const err = await run('$("#labStatus").textContent')
    assert(!(await run('$("#labStatus").classList.contains("lab-error")')), err)
  }
  const submit = async () => {
    await click('.lab-pop [type=submit]')
    await wait('$("#labOverlay").hidden || document.querySelector(".lab-pop p.lab-error")?.innerText')
    assert.ok(
      await run('$("#labOverlay").hidden'),
      await run('document.querySelector(".lab-pop p.lab-error")?.innerText'),
    )
    await valid()
  }
  await wait('$("#ilBitmap").naturalWidth>0')
  await step('leftView:history')
  await step('imageRecorder')
  await ready()
  await cmd('choice').selectOption({ label: 'Rank four windows' })
  await ready()

  await submit()

  await step('view:table')
  const table = () => p.locator('#ilTables .lab-results')
  const pick = () => p.locator('#ilTables [data-bind=table]')
  const change = async (k, value) => {
    await arg(k).fill(value)
    await arg(k).press('Tab')
  }
  const clickTable = async (command) => p.locator('#ilTables [data-cmd="' + command + '"]').click()

  await pick().selectOption({ label: 'Measurements' })
  const heads = async () => await table().locator('th').allTextContents()
  const col = async (title) => (await heads()).indexOf(title)
  const cell = async (i, name) =>
    table()
      .locator('tbody tr')
      .nth(i)
      .locator('td')
      .nth(await col(name))
  const value = async (i, name) => (await cell(i, name)).getAttribute('title')
  assert.equal(await value(0, 'Label'), 'Window 1')
  await (await cell(1, 'Label')).dblclick()
  assert.equal(await arg('action').inputValue(), 'Set text')
  assert.equal(await arg('row').inputValue(), '2')
  assert.equal(await arg('column').inputValue(), 'Label')
  assert.equal(await arg('label').inputValue(), 'Window 2')
  await change('label', 'Center left')

  await step('apply')
  await valid()
  assert.equal(await value(1, 'Label'), 'Center left')
  await clickTable('op:results.calculate')
  await valid()
  const preset = (k) => p.locator('#ilSettings [data-cmd="resultPreset:' + k + '"]').click()
  for (const k of ['rank', 'change', 'zscore', 'percent', 'center', 'running']) {
    await preset(k)
    await step('preview')
    await valid()
    assert.equal((await heads()).at(-1), await arg('column').inputValue())
  }
  assert.equal(await arg('formula').inputValue(), 'running_mean(col("Mean"))')
  const y = Number(await value(1, 'Running mean'))
  assert(Math.abs(2 * y - Number(await value(0, 'Mean')) - Number(await value(1, 'Mean'))) < 1e-4)

  await step('apply')
  await valid()
  await clickTable('op:results.calculate')
  await arg('formula').fill('')
  const insert = async (title) =>
    p.locator('#ilSettings [data-cmd="resultColumn:' + (await col(title)) + '"]').click()
  await insert('Area')
  await arg('formula').press('End')
  await p.keyboard.type(' * ')
  await insert('Mean')
  await change('column', 'Integrated')
  assert.equal(await arg('formula').inputValue(), 'col("Area") * col("Mean")')
  await step('apply')
  await valid()
  assert.equal((await heads()).at(-1), 'Integrated')
  assert(
    Math.abs(+(await value(0, 'Integrated')) - +(await value(0, 'Area')) * +(await value(0, 'Mean'))) <
      1e-3,
  )
  await clickTable('op:results.edit')
  await arg('action').selectOption('Sort descending')
  await arg('column').selectOption('Integrated')
  await step('apply')
  await valid()
  assert(+(await value(0, 'Integrated')) >= +(await value(1, 'Integrated')))
  await clickTable('op:results.edit')
  await arg('action').selectOption('Copy table')
  await change('target', 'New sample')
  await step('apply')
  await valid()
  assert.equal(await pick().locator('option:checked').innerText(), 'New sample')
  await (await cell(0, 'Mean')).dblclick()
  assert.equal(await arg('action').inputValue(), 'Set number')
  await change('value', '21.5')
  await step('apply')
  await valid()
  assert.equal(+(await value(0, 'Mean')), 21.5)
  await pick().selectOption({ label: 'Measurements' })
  assert.notEqual(+(await value(0, 'Mean')), 21.5)

  await step('editStep:20')
  await valid()
  assert.equal(await arg('column').inputValue(), 'Running mean')
  await change('column', 'Local trend')
  await step('apply')
  await valid()
  assert.ok((await heads()).includes('Local trend'))
  await pick().selectOption({ label: 'New sample' })
  assert.ok((await heads()).includes('Local trend'))
  assert.equal(+(await value(0, 'Mean')), 21.5)
  await pick().selectOption({ label: 'Measurements' })

  await step('accept')
  await wait('!$("#lab").open')
  const steps = await run('doc.things.at(-1).imageLab.recipe.steps')

  assert.equal(steps.at(-1).params.table, 'New sample')
  await run('openPanel("assistant");setSelection([doc.things.at(-1).id]);resetChat()')
  const last = (s) => p.locator('.bubble:not(.me)').last().locator(s)
  const ask = async (text) => {
    const was = await run('messages.length')
    await p.fill('#prompt', text)
    await p.locator('#prompt').press('Enter')
    await wait('!chatBusy && !messages.at(-1)?.image?.pending && messages.length>=' + String(was + 2))
    const status = await run(
      '({err:messages.at(-1)?.image?.error,title:messages.at(-1)?.text?.slice(0,104),id:messages.at(-1)?.image?.id})',
    )
    assert.equal(status.err, undefined)
    assert(status.id, JSON.stringify(status))
  }

  await ask('Copy measurements to "Experiment one"')
  assert.equal(await last('[data-property=action]').inputValue(), 'Copy table')
  assert.equal(await last('[data-property=target]').inputValue(), 'Experiment one')
  await last('[data-property=action]').selectOption('Set text')
  assert.equal(await last('[data-property=label]').count(), 1)
  assert.equal(await last('[data-property=target]').count(), 0)
  await last('[data-property=action]').selectOption('Copy table')
  await last('[data-property=target]').fill('Panel 2')
  await last('.ci-preview').click()
  await wait('!chatBusy && !messages.at(-1)?.image?.pending')
  await ask('Center the Mean measurements')
  assert.equal(await last('[data-property=column]').inputValue(), 'Centered')
  await ask('Calculate the z-score of Mean in table "Panel 2"')
  assert.equal(await last('[data-property=table]').inputValue(), 'Panel 2')
  await ask('Call it "Scaled mean"')
  assert.equal(await last('[data-property=column]').inputValue(), 'Scaled mean')
  await ask('Sort measurements by Mean descending')
  await ask('Use ascending order')
  assert.equal(await last('[data-property=action]').inputValue(), 'Sort ascending')

  await last('.ci-apply').click()
  await wait('!chatBusy && !messages.at(-1)?.image?.pending')
  const edited = await run('doc.things.filter(o=>o.imageLab).at(-1).imageLab.recipe.steps.slice(-4)')

  assert.equal(edited[0].params.target, 'Panel 2')
  assert.equal(edited[1].params.column, 'Centered')
  assert.equal(edited[2].params.table, 'Panel 2')
  assert.equal(edited[3].params.action, 'Sort ascending')
})
await inStudio(async ({ page: p, run, click, wait }) => {
  await run('openImageLab()')
  const step = (cmd) => click('#lab [data-cmd="' + cmd + '"]:visible')
  const arg = (k) => p.locator('#ilSettings [data-bind="arg.' + k + '"]')

  const valid = async () => {
    await p.waitForTimeout(360)
    await wait('!$("#labStatus").classList.contains("lab-busy")')
    const err = await run('$("#labStatus").textContent')
    assert(!(await run('$("#labStatus").classList.contains("lab-error")')), err)
  }
  await wait('$("#ilBitmap").naturalWidth>0')
  const table = () => p.locator('#ilTables .lab-results')
  const pick = () => p.locator('#ilTables [data-bind=table]')
  const change = async (k, value) => {
    await arg(k).fill(value)
    await arg(k).press('Tab')
  }
  const clickTable = async (command) => p.locator('#ilTables [data-cmd="' + command + '"]').click()

  const heads = () => table().locator('th').allTextContents()
  const value = async (i, name) =>
    table()
      .locator('tbody tr')
      .nth(i)
      .locator('td')
      .nth((await heads()).indexOf(name))
      .getAttribute('title')
  await p.locator('#ilSearch').fill('Histogram')
  await step('op:analyze.histogram')
  await valid()
  await step('apply')
  await valid()
  await step('view:table')
  await pick().selectOption({ index: 0 })

  assert.equal((await heads()).at(-1), 'Count')
  await clickTable('op:results.edit')
  assert.equal(await arg('action').inputValue(), 'Copy plot data')
  await change('target', 'Distribution')
  await step('apply')
  await valid()
  assert.equal(await pick().locator('option:checked').innerText(), 'Distribution')
  await clickTable('op:results.calculate')
  await change('column', 'Cumulative count')
  await change('formula', 'cumsum(col("Count"))')
  await step('preview')
  await valid()

  await step('apply')
  await valid()
  assert.equal((await heads()).at(-1), 'Cumulative count')
  const total = +(await value(2, 'Cumulative count'))
  assert.equal(total, +(await value(0, 'Count')) + +(await value(1, 'Count')) + +(await value(2, 'Count')))
  await step('accept')
  await wait('!$("#lab").open')
})
