import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await p.setViewportSize({ width: 1420, height: 870 })
  const intro =
    'Use the image to identify the surface of the cell. The shaded region marks its boundary. Each line of the legend should follow the curve, with enough space for the label to remain easy to read. '
  const sample = {
    name: 'Cell illustration',
    w: 910,
    h: 650,
    things: [
      {
        kind: 'text',
        x: 52,
        y: 40,
        w: 800,
        h: 65,
        color: '#283652',
        fs: 36,
        id: 'title',
        text: 'Reading a cell illustration',
        align: 'start',
        bold: true,
      },
      {
        kind: 'text',
        x: 55,
        y: 119,
        w: 795,
        h: 475,
        color: '#283652',
        fs: 21,
        id: 'body',
        text: intro.repeat(5),
        align: 'start',
        layerName: 'Legend',
      },
      { kind: 'icon', key: 'tc', x: 335, y: 213, w: 215, h: 215, id: 'cell', layerName: 'T cell' },
      { kind: 'ellipse', id: 'dot', x: 812, y: 44, w: 27, h: 27, color: '#3aa5b2' },
    ],
  }
  await p.evaluate(async (d) => {
    doc = engine.validate(d)
    sel = ['body', 'cell']
    await loadDoc(doc)
    paint()
    fit()
  }, sample)
  const btn = (k) => click('#lab [data-cmd="' + k + '"]')
  const fld = (k) => p.locator('#lab [data-bind="' + k + '"]')
  await click('#options [data-a=textWrap]')
  await wait('$("#tw-stage svg")&&$("#tw-count").textContent')

  await btn('trace')
  await wait('!$("#labOverlay").hidden')
  await click('#labOverlay .primary')
  await wait('$("#labOverlay").hidden&&$("#tw-stage .tw-node")')

  await btn('points:art')
  await btn('link')
  await fld('left').fill('29')
  await fld('left').press('Tab')
  await btn('clean')

  await btn('clean')
  const rect = await p.locator('#tw-stage .tw-art-edge').first().boundingBox()
  const move = async (x, y, dx, dy) => {
    await p.mouse.move(x, y)
    await p.mouse.down()
    await p.mouse.move(x + dx, y + dy, { steps: 10 })
    await p.mouse.up()
  }
  await move(rect.x + rect.width / 2, rect.y + rect.height / 2, 103, 63)

  const moved = await p.locator('#tw-stage .tw-art-edge').first().boundingBox()
  assert.ok(moved.x > rect.x + 90)
  await btn('accept')
  await wait('!$("#lab").open&&doc.things[2].wrapRule')
  assert.ok(
    await run('doc.things[2].x>400&&doc.things[2].wrapRule.left===29&&doc.things[2].wrapRule.right!==29'),
  )
  assert.equal(await run('doc.things[2].wrapRule.mode'), 'custom')
  assert.deepEqual(await run('TextWrap.related(doc.things[1])'), ['cell'])

  await run('acts.undo()')
  assert.equal(await run('doc.things[2].wrapRule'), undefined)
  await run('acts.redo()')
  assert.deepEqual(await run('TextWrap.related(doc.things[1])'), ['cell'])

  await run("sel=['body'];paint();acts.textWrap()")
  await wait('$("#tw-stage svg")&&$("#tw-count").textContent')
  await fld('content').fill(intro.repeat(3))
  await fld('ignore').check()
  await fld('align').selectOption('justify')
  await fld('shape').selectOption('hexagon')

  await fld('shape').selectOption('custom')
  const grip = await p.locator('#tw-stage .tw-node').first().boundingBox()
  await move(grip.x + grip.width / 2, grip.y + grip.height / 2, 30, 30)

  await btn('accept')
  await wait('!$("#lab").open&&doc.things[1].textArea?.shape==="custom"')
  assert.ok(await run('doc.things[1].textArea.points[0][1]>.01'))
  assert.equal(await run('doc.things[1].text'), intro.repeat(3))
  await run(
    "doc=engine.validate({name:'Trial',w:600,h:520,things:[]});sel=[];paint();fit();acts.textWrap()",
  )
  await wait('$("#tw-stage svg")&&$("#tw-count").textContent')
  await fld('content').fill('Reflow a new paragraph.')
  await btn('accept')
  await wait('!$("#lab").open&&doc.things.length===1')
  assert.equal(await run('doc.things[0].text'), 'Reflow a new paragraph.')
})
