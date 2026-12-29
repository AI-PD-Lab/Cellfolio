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

  await run(
    'openDataLab({method:"xy",view:"split",table:{name:"Experiment",headers:["Before","After"],rows:[[1,5],[2,8],[6,12],[9,17]]}})',
  )
  await hold()
  await step('columns')
  const formulaInput = p.locator('#fcText')
  const submit = async () => {
    await click('#labOverlay button[type=submit]')
    await wait('$("#labOverlay").hidden')
    await hold()
  }
  const expr = 'Change = col("After") - A\nScaled = C * 10'
  const at = (r, c) => p.locator('[data-rc="' + r + ',' + c + '"]')
  await formulaInput.fill(expr)
  await wait('$("#fcOutput table")')

  await submit()
  assert.equal(await at(0, 3).inputValue(), '40')
  assert.equal(await at(2, 2).evaluate((input) => input.readOnly), true)
  await at(0, 1).fill('19')
  await at(1, 1).focus()
  await wait('$("[data-rc=\\"0,3\\"]").value==="180"')
  assert.equal(await at(1, 1).evaluate((input) => document.activeElement === input), true)
  await p.locator('[data-heading="1"]').fill('Follow-up')
  await p.keyboard.press('Tab')
  await hold()
  await step('addCol')
  await hold()
  assert.equal(await at(0, 4).inputValue(), '180')

  await step('columns')
  assert.equal(await formulaInput.inputValue(), 'Change = col("Follow-up") - A\nScaled = D * 10')
  await step('dismiss')
  await step('saveOnly')
  await wait('!$("#lab").open')
  assert.equal(await run('doc.sheets.at(-1).formulas.count'), 2)
  assert.equal(await run('doc.sheets.at(-1).rows[2][4]'), 60)
  await run("openDataLab({view:'data',method:'xy',sheetId:doc.sheets.at(-1).id})")
  await hold()
  await step('columns')
  await set('inlineMode', 'freeze')
  await submit()
  assert.equal(await at(0, 4).evaluate((el) => el.readOnly), false)
  assert.equal(await at(0, 4).inputValue(), '180')
  await step('undo')
  await hold()
  assert.equal(await at(0, 4).evaluate((el) => el.readOnly), true)
  await step('saveOnly')
  await wait('!$("#lab").open')
})
