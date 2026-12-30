import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run('openDataLab({method:"welch"})')
  await wait(
    '$("#lab").open&&$("#lab .lab-accept")&&!$("#lab .lab-accept").disabled && $("[data-cmd=studyFrom]")',
  )
  const lab = (k) => click('#lab [data-cmd="' + k + '"]:visible'),
    sim = (k) => p.locator('[data-sim="' + k + '"]'),
    pilot = (k) => click('[data-sim-cmd="' + k + '"]')
  await lab('studyFrom')
  await wait('$(".sim-cell")')

  await sim('draw').selectOption('normal')
  for (const [k, v] of [
    ['means.0', '1'],
    ['means.1', '2'],
    ['sizes.0', '20'],
    ['sizes.1', '20'],
    ['sd.0', '1'],
    ['sd.1', '1'],
  ])
    await sim(k).fill(v)
  await pilot('preview')
  await wait('$(".sim-run span")?.textContent.includes("20 rows") && $(".sim-cell")')
  await p.locator('#simSearch').fill('Welch')
  await click('[data-track="1/0/0"]')
  await click('[data-track="1/0/6"]')
  await pilot('add')
  await sim('criterion.0.metric').selectOption('1')

  await click('#labOverlay [type=submit]')
  await wait(
    '$("#labOverlay").hidden && $("#labRight").innerText.includes("Monte Carlo study") && !$("#lab .lab-accept").disabled',
  )

  await click('#lab .lab-accept')
  await wait('!$("#lab").open&&one()?.chart?.link?.method==="study"')
  const check = await run('one().chart.link.options.studyConfig')
  assert.equal(check.metrics.length, 2)
  assert.equal(check.criteria[0].metric, 1)
  assert.equal(check.sizes[0], 20)
  await run('openDataLab({target:one()})')
  await wait('$("#lab").open && !$("#lab .lab-accept").disabled')
  await lab('side:setup')
  await lab('studyEdit')
  await wait('$$(".sim-cell[aria-pressed=true]").length===2')
  assert.equal(await sim('criterion.0.metric').inputValue(), '1')
  await sim('draw').selectOption('xy')
  await sim('equation').selectOption('exp_decay')
  await sim('replicates').fill('4')
  await sim('scatter').selectOption('lognormal')
  await sim('noise').fill('12')
  await sim('method').selectOption('nonlinear')
  await pilot('preview')
  await wait('$(".sim-run span").innerText.includes("rows") && $(".sim-cell")')
})
