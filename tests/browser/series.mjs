import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await p.setViewportSize({ width: 1320, height: 840 })
  const act = (k) => click('[data-sg="' + k + '"]'),
    field = (k) => p.locator('[data-sgv="' + k + '"]')
  const change = (k, value) => field(k).selectOption(value)
  const enter = async (target, value) => {
    await target.fill(String(value))
    await target.press('Enter')
  }
  const apply = async () => {
    assert.equal(
      await run('!!$("#dialog button.primary").disabled'),
      false,
      await run('$("#sg-message").textContent'),
    )
    await click('#dialog button.primary')
    await wait('!$("#dialog").open')
  }
  await run(
    'doc=engine.validate({name:"Combined graph",w:950,h:620,things:[]});sel=[];fit();paint();inspector();acts.seriesGraph()',
  )
  await wait('!!$("#sg-preview svg")')
  const noOverlap = async () =>
    assert.ok(
      await run(
        '$("#sg-grid").getBoundingClientRect().right <= $(".sg-right").getBoundingClientRect().left',
      ),
    )
  await noOverlap()

  assert.equal(await run('$("#sg-preview").children[0].localName'), 'svg')
  await enter(p.locator('[data-sgc="2:1"]'), 8)
  await act('undo')
  assert.equal(await run('$("#sg-table tbody tr:nth-child(3) td:nth-child(3) input").value'), '7.1')
  await act('redo')
  await act('tab:rows')
  await act('filter')
  await change('filter:0:column', '0')
  await change('filter:0:test', 'atLeast')
  await enter(field('filter:0:value'), 2)
  assert.match(await run('$("#sg-summary").textContent'), /5 values/)

  await act('tab:setup')
  await change('tone:axis', 'right')
  await act('tab:design')
  await enter(field('style:rightTitle'), 'Score')
  await enter(field('graph:title'), 'Repeated visits')

  await apply()
  assert.equal(await run('doc.sheets.length'), 2)
  assert.equal(await run('one().chart.composition.series.length'), 2)
  assert.equal(await run('one().chart.style.secondAxis'), 'series')
  assert.equal(await run('doc.sheets[0].rows[2][1]'), '8')
  await run('acts.editChart()')
  await act('plus')
  await act('paste')
  await p.locator('#sg-text').fill('Visit,Value\n1,4.4\n2,6.1\n3,7.1\n4,8.2')
  await act('usePaste')
  await change('shape', 'points')
  await enter(field('series:name'), 'Set C')
  await act('down')
  await act('addRow')
  await enter(p.locator('[data-sgc="4:0"]'), 5)
  await enter(p.locator('[data-sgc="4:1"]'), 10.3)

  await apply()
  assert.equal(await run('doc.sheets.length'), 3)
  assert.equal(await run('one().chart.composition.series[2].name'), 'Set C')
  assert.equal(await run('one().chart.plot.series[2].points.length'), 5)
  await run('acts.editChart()')
  await act('choose:2')
  await act('delete')
  await act('format')
  await wait('$("#lab").open&&$("#dlPreview svg")&&!$("#lab .lab-accept").disabled')
  assert.equal(await run('one().chart.composition.series.length'), 2)

  await click('#lab .lab-accept')
  await wait('!$("#lab").open')
  assert.equal(await run('doc.sheets.length'), 3)
  assert.equal(await run('one().chart.composition.series.length'), 2)
  await run('acts.editChart()')
  await enter(p.locator('[data-sgc="2:1"]'), 9.6)
  await apply()
  assert.equal(await run('doc.sheets[1].rows[2][1]'), '9.6')
  await run('acts.undo()')
  assert.notEqual(await run('doc.sheets[1].rows[2][1]'), '9.6')
  await run(
    'doc=engine.validate({name:"Unpivoted",w:950,h:620,things:[]});sel=[];paint();acts.seriesGraph()',
  )
  await act('paste')
  await p
    .locator('#sg-text')
    .fill('Day\tReadout\tGroup\tCheck\n1\t10\tBlue\t11\n1\t7\tRed\t8\n2\t15\tBlue\t16\n2\t11\tRed\t12')
  await act('usePaste')
  const split = '[data-sg-part="Make multiple series"] summary'
  await click(split)
  assert.equal(await field('splitBy').inputValue(), '2')
  await act('columns')
  assert.equal(await run('$("#sg-total").textContent'), '2')
  await act('undo')
  await click(split)
  await act('splitBy')
  assert.equal(await run('$("#sg-total").textContent'), '2')
  await apply()
  assert.equal(await run('doc.sheets.length'), 1)
  assert.deepEqual(await run('one().chart.plot.series.map(o=>o.name)'), ['Blue', 'Red'])
  assert.deepEqual(await run('one().chart.plot.series[1].points'), [
    [1, 7],
    [2, 11],
  ])
  await p.setViewportSize({ width: 886, height: 690 })
  await run('acts.seriesGraph()')
  await act('paste')
  await p
    .locator('#sg-text')
    .fill(
      'Position,Amount,B,C,D,E,F,G,H,I,J,K,L,M,N,O,P,Q,R,S,T,U,V,W,X,Y,Z\n' +
        Array.from({ length: 53 }, (_, i) => Array.from({ length: 27 }, (_, j) => i + j).join(',')).join(
          '\n',
        ),
    )
  await act('usePaste')
  await wait('$("#sg-table thead th:nth-child(8)")')
  await noOverlap()
})
