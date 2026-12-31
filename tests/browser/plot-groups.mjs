import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  await p.setViewportSize({ width: 1410, height: 875 })
  const graph = (i, name, values, style) => ({
    kind: 'chart',
    id: 'g' + i,
    x: 20 + 470 * i,
    y: 40,
    w: 450,
    h: 280,
    chart: {
      type: 'scientific',
      style,
      plot: {
        title: name,
        x: 'Epoch',
        y: 'Validation score',
        series: values.map((vals, j) => ({
          name: j ? 'Baseline' : 'Adapted',
          shape: 'linepoints',
          points: vals.map((y, x) => [10 * x, y]),
          paint: j,
        })),
      },
    },
  })
  const fig = {
    name: 'Validation across datasets',
    w: 1460,
    h: 430,
    things: [
      graph(
        0,
        'Set A',
        [
          [0.48, 0.61, 0.68, 0.71, 0.72, 0.72, 0.73, 0.75],
          [0.5, 0.54, 0.6, 0.63, 0.64, 0.65, 0.64, 0.65],
        ],
        { legend: 'bottom', size: 18 },
      ),
      graph(
        1,
        'Set B',
        [
          [0.65, 0.76, 0.81, 0.82, 0.84, 0.83, 0.85],
          [0.63, 0.67, 0.68, 0.69, 0.74, 0.72, 0.72],
        ],
        { legend: 'none', size: 18 },
      ),
      graph(
        2,
        'Set C',
        [
          [0.3, 0.51, 0.53, 0.58, 0.61, 0.67, 0.7, 0.7, 0.71],
          [0.31, 0.44, 0.47, 0.52, 0.52, 0.55, 0.57, 0.6, 0.6],
        ],
        { legend: 'none', size: 18 },
      ),
    ],
  }
  await run('applyBoard(engine.validate(' + JSON.stringify(fig) + '),["g1","g0","g2"])')
  await click('[data-a="matchGraphs"]:visible')
  const choice = (k) => p.locator('[data-mgf="' + k + '"]')
  const ready = () => wait('!!$("#mgPreview svg")&&!$("#dialog button.primary").disabled')
  await ready()
  await choice('layout').selectOption('row')
  await choice('x').selectOption('union')
  await choice('y').selectOption('union')
  await choice('ratio').selectOption('square')
  await click('[data-mgid="g0"] [data-mg="up"]')
  await ready()

  await click('#dialog button.primary')
  await wait('!dialog.open')
  const audit = () =>
    run(
      'doc.things.map(o=>{const a={};ScientificDrawing.render(o.chart,null,a);return {x:o.x,box:a.axes.frame,y:a.axes.y.limits,match:o.plotGroup}})',
    )
  const matched = await audit()
  assert.deepEqual(matched[0].box, matched[1].box)
  assert.deepEqual(matched[2].y, matched[1].y)
  assert.ok(matched[0].x < matched[1].x)

  await run('sel=["g2"];acts.matchGraphs()')
  await ready()
  assert.equal(await p.locator('#mgMembers input:checked').count(), 3)
  await choice('x').selectOption('reference')
  await choice('reference').selectOption('g1')
  await ready()
  await wait('$("#mgMessage").textContent.includes("narrower")')
  await click('#mgDetach')
  await wait('!dialog.open')
  const restore = await audit()
  assert.ok(restore.every((row) => !row.match))
  assert.notDeepEqual(restore[0].y, restore[2].y)
  await run('historyStep(false)')
  assert.deepEqual((await audit())[0].y, matched[0].y)
  await run('openDataLab({target:doc.things[1],view:"graph"})')
  await wait(
    '!!$("#dlPreview svg")&&!$("#lab .lab-accept").disabled && !$("#dlPreview").classList.contains("is-pending")',
  )
  assert.match(await p.locator('#lab').innerText(), /Shared X and Y range/)

  await p.keyboard.press('Escape')
  await wait('!$("#lab").open')
  await run('applyBoard(engine.validate(' + JSON.stringify(fig) + '),["g1","g0","g2"])')
  let sent = 0
  await p.route('**/api/assistant', async (route) => {
    sent++
    await route.abort()
  })
  await run('openPanel("assistant")')
  const send = async (text) => {
    await p.locator('#prompt').fill(text)
    await p.keyboard.press('Enter')
    await wait('!chatBusy&&messages.length')
  }
  await send('Match the selected graphs in a row and share the Y axis')
  await click('.ar-review')
  await wait('$("#arPreview1")?.naturalWidth>0')
  assert.ok(await run('doc.things.every(o=>!o.plotGroup)'))
  assert.match(await p.locator('#assistantReview').innerText(), /Matched axes and layout/)

  await click('[data-ar=apply]')
  await wait('!$("#assistantReview")&&doc.things.every(o=>o.plotGroup?.y==="union")')
  await run('acts.undo()')
  await wait('doc.things.every(o=>!o.plotGroup)')
  await send('How can I set category order for paired profiles?')
  await wait('!!$(".chatGuide")')
  await click('.chatGuide')
  await wait('document.body.innerText.includes("Draw paired profiles and grouped distributions")')

  assert.equal(sent, 0)
})
