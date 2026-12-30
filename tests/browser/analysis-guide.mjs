import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await p.setViewportSize({ width: 1396, height: 871 })
  await run(
    'openDataLab({method:"xy",view:"graph",table:{name:"Two observed series",headers:["x","y"],rows:[[0,1],[1,1.3],[2,1.8],[3,1.6],[4,2.4]]}})',
  )
  const ready = () =>
    wait(
      '$("#dlPreview svg")&&!$("#lab .lab-accept").disabled && !$("#dlPreview").classList.contains("is-pending")',
    )
  const guide = async () => {
    await click('#lab [data-cmd=guide]')
    await wait('!!$("#agWizard")')
  }
  const btn = (type, key) => click('[data-ag="' + type + '"][data-choice="' + key + '"]')
  const apply = async () => {
    await click('#labOverlay button[type=submit]')
    await wait('$("#labOverlay").hidden')
    await ready()
  }
  await ready()
  await guide()
  assert.equal(await p.locator('#agWizard [aria-pressed=true]').count(), 3)
  await btn('goal', 'association')
  await btn('question', 'repeated')
  assert.ok(await p.locator('#agDetail .ag-warning').count())

  await btn('goal', 'predict')
  await p.keyboard.press('ArrowRight')
  assert.equal(await p.locator('[data-ag="question"]:focus').getAttribute('data-choice'), 'numeric')
  await btn('tool', 'linear')
  await apply()
  assert.ok((await p.locator('#dlSource').textContent()).includes('Two observed series'))
  await guide()
  await btn('goal', 'design')
  await btn('question', 'two')
  await btn('tool', 'crossed_split')
  await p.locator('#agExample').check()

  await apply()
  await wait('$("#dlPreview svg").textContent.includes("North")')

  await guide()
  await btn('goal', 'association')
  await btn('question', 'repeated')
  await apply()
  await wait('$("#dlDesign").textContent.includes("Within r")')

  await click('#lab .lab-accept')
  await wait('!$("#lab").open')
  assert.equal(await run('one().chart.link.method'), 'repeated_corr')
  assert.ok(await run('JSON.stringify(doc).includes("Two observed series")'))
})
