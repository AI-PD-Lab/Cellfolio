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
  await run("openDataLab({method:'raincloud',view:'graph'})")
  await hold()

  await set('option.cloud', 'right')
  await set('option.graphOrientation', 'horizontal')
  await hold()
  await click('#lab [data-cmd=style]')
  await fill('style.swarmGap', 1.2)
  await p.keyboard.press('Tab')
  await hold()

  await accept()
  assert.equal(await run('doc.things.at(-1).chart.style.swarmGap'), 1.2)
  assert.equal(await run('doc.things.at(-1).chart.plot.horizontal'), true)
  assert.equal(await run('doc.things.at(-1).chart.plot.series[0].shape'), 'cloudRight')
  await run('openDataLab({target:doc.things.at(-1),view:"graph"})')
  await hold()
  await click('#dlTabs button:first-child')
  await set('option.cloud', 'left')
  await accept()
  assert.equal(await run('doc.things.at(-1).chart.plot.series[0].shape'), 'cloudLeft')
  assert.equal(await run('doc.things.at(-1).chart.style.swarmGap'), 1.2)
  await run(
    "openDataLab({method:'hist',view:'graph',table:{headers:['Scores'],rows:[[1],[2],[3],[4],[5]]}})",
  )
  await hold()
  await fill('option.histogramMin', 2)
  await fill('option.histogramMax', 4)
  await fill('option.bins', 2)
  await set('option.binMode', 'percent')
  await hold()

  await accept()
  const vals = await run('doc.things.at(-1).chart.plot.series[0].points')
  assert.equal(vals.length, 2)
  assert.equal(vals[1][3], 4)
  assert.ok(Math.abs(vals[1][1] - 200 / 3) < 1e-8)
  await run("openDataLab({method:'rings',view:'graph'})")
  await click('#lab [data-cmd=example]')
  await hold()
  await set('category', 'Parts of a whole')
  assert.equal(await run('$("#dlMethods [data-cmd=\\"method:radar\\"]")===null'), true)
  await click('#lab [data-cmd=style]')
  await click('[data-bind="style.values"]')
  await set('style.palette', 'plum')
  await fill('style.innerRadius', 0.18)
  await p.keyboard.press('Tab')
  await hold()

  await accept()
  assert.equal(await run('doc.things.at(-1).chart.style.innerRadius'), 0.18)
  assert.equal(await run('doc.things.at(-1).chart.plot.series[0].shape'), 'rings')
  await run("openDataLab({method:'ternary',view:'graph'})")
  await click('#lab [data-cmd=example]')
  await hold()
  await click('#lab [data-cmd=style]')
  await fill('style.gridLevels', 4)
  await p.keyboard.press('Tab')
  await hold()

  await accept()
  assert.equal(await run('doc.things.at(-1).chart.style.gridLevels'), 4)
  await run("openDataLab({method:'cluster_map',view:'graph'})")
  await click('#lab [data-cmd=example]')
  await hold()
  await fill('option.cutRows', 3)
  await fill('option.cutCols', 3)
  await p.keyboard.press('Tab')
  await hold()

  await click('#lab [data-cmd=style]')
  await set('style.heat', 'icefire')
  await fill('style.treeWeight', 2)
  await p.keyboard.press('Tab')
  await hold()

  await accept()
  assert.equal(await run('doc.things.at(-1).chart.style.treeWeight'), 2)
  assert.equal(await run('doc.things.at(-1).chart.plot.series[0].shape'), 'treeGrid')
  assert.equal(await run('doc.things.at(-1).chart.plot.series.length'), 3)
  await run("openDataLab({method:'scatter_matrix',view:'graph'})")
  await click('#lab [data-cmd=example]')
  await hold()
  await click('#lab [data-cmd=style]')
  await click('[data-bind="style.filterTests"]')
  await hold()

  await accept()
  assert.equal(await run('doc.things.at(-1).chart.style.filterTests'), true)
})
