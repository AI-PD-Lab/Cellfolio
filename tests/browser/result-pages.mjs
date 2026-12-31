import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  await run(
    'openDataLab({method:"curve_set",view:"graph",initialOptions:{fitChecks:"all",reviewCurve:3,curvePairs:"all"}})',
  )
  await wait(
    '$("#dlPreview svg")&&!$("#lab .lab-accept").disabled && !$("#dlPreview").classList.contains("is-pending")',
  )
  await click('[data-cmd=resultPage]')
  await wait('!!$("#rpPaper img")?.naturalWidth')
  const set = async (k, v) => p.locator('[data-rp-field="' + k + '"]').selectOption(v)
  assert.equal(await run('$("#rpCount").textContent'), '4 / 12')
  await click('[data-rp=clear]')
  assert.equal(await run('$("#labOverlay [type=submit]").disabled'), true)
  await p.fill('#rpFind', 'Normal Q')
  assert.equal(await p.locator('#rpList [data-rp-add]').count(), 1)
  await click('#rpList [data-rp-add]')
  assert.equal(await run('$("#rpCount").textContent'), '1 / 12')
  await p.fill('#rpFind', '')
  await set('collection', 'diagnostics')
  await set('preset', 'journal')
  await click('[data-rp-layout=feature]')
  await click('[data-rp-field=animate]')
  await click('[data-rp-field=frames]')
  await click('[data-rp-field=slices]')
  await click('[data-rp-move="1"]')
  await click('[data-rp=edit]')
  await set('ratio', 'square')
  await set('collection', 'curves')
  await set('destination', 'board')
  await click('[data-rp-layout=banner]')
  await click('[data-rp-field=frames]')
  await click('[data-rp-id^="table:"] [data-rp=edit]')
  const title = p.locator('[data-rp-field=title]')
  await title.fill('Pairwise checks')
  await title.blur()
  await p.setViewportSize({ width: 840, height: 640 })
  assert.equal(await run('$("#rpPage").scrollWidth<=$("#rpPage").clientWidth+1'), true)
  await p.setViewportSize({ width: 1400, height: 940 })
  await click('[data-rp-layout=grid]')
  await click('#labOverlay [type=submit]')
  await wait('!$("#lab").open')
  assert.deepEqual(
    await run(
      '[doc.panelLayout.panels.length,doc.slices.length,doc.storyboard.length,doc.sheets.length,Artboards.records(doc).length]',
    ),
    [4, 4, 4, 1, 2],
  )
  assert.deepEqual(
    await run('doc.things.filter(v=>v.chart).map(o=>[o.chart.title,o.chart.link.outputName])'),
    [
      ['Candidate curves', 'Candidate curves'],
      ['Comparison by AICc', 'Comparison by AICc'],
      ['Residuals', 'Residuals'],
      ['Pairwise checks', 'Nested curve tests'],
    ],
  )
  await run('replaceDoc(engine.validate(JSON.parse(JSON.stringify(doc))))')
  assert.equal(
    await run('doc.things.filter(o=>o.chart).every(o=>o.chart.link.sheet===doc.sheets[0].id)'),
    true,
  )
  await run('openDataLab({target:doc.things.find(o=>o.chart?.table),view:"graph"})')
  await wait('$("#dlPreview svg")&&!$("#lab .lab-accept").disabled')
  await click('[data-cmd=resultPage]')
  assert.equal(await run('document.querySelector("[data-rp-field=destination]").options.length'), 1)
  await click('#labOverlay [data-cmd=dismiss]')
  await click('#lab .lab-accept')
  await wait('!$("#lab").open')
  assert.equal(await run('doc.things.find(o=>o.chart?.table).chart.link.outputName'), 'Nested curve tests')
})
