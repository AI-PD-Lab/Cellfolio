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

  await click('#options [data-a=textPin]')
  await wait('$("#tw-stage .tw-art-edge")&&$("#tw-count").textContent')

  await fld('at').fill('13')
  await fld('at').press('Tab')
  await fld('heightEm').fill('1.55')
  await fld('heightEm').press('Tab')
  await btn('focus')

  await btn('style:inset')
  await wait('$("#tp-settings [data-bind=dx]")')
  const move = async (x, y, dx, dy) => {
    await p.mouse.move(x, y)
    await p.mouse.down()
    await p.mouse.move(x + dx, y + dy, { steps: 10 })
    await p.mouse.up()
  }
  const rect = await p.locator('#tw-stage .tw-art-edge').first().boundingBox()
  await move(rect.x + rect.width / 2, rect.y + rect.height / 2, -80, 66)

  assert.ok(Number(await fld('dx').inputValue()) < -25)
  await btn('undo')
  assert.equal(Number(await fld('dx').inputValue()), 0)
  await btn('redo')
  await btn('accept')
  await wait('!$("#lab").open&&doc.things[2].textPin')
  assert.equal(await run('doc.things[2].textPin.at'), 13)
  assert.equal(await run('doc.things[2].wrapRule.mode'), 'tight')
  assert.deepEqual(await run('TextWrap.related(doc.things[1])'), ['cell'])

  await run('acts.undo()')
  assert.equal(await run('doc.things[2].textPin'), undefined)
  await run('acts.redo()')
  assert.equal(await run('doc.things[2].textPin.mode'), 'float')
  await run("sel=['cell'];paint();acts.textPin()")
  await wait('$("#tw-stage svg")&&$("#tw-count").textContent')
  await btn('style:mark')
  await btn('previous')
  await btn('accept')
  await wait('!$("#lab").open&&doc.things[2].textPin?.mode==="inline"')
  assert.equal(await run('doc.things[2].textPin.at'), 12)
  await run("change(()=>TypeLayout.changeText(doc.things[1],'Added. '+doc.things[1].text));")
  assert.equal(await run('doc.things[2].textPin.at'), 19)
  await run('acts.textPin()')
  await wait('$("#tw-stage svg")&&$("#tw-count").textContent')
  await btn('detach')
  await btn('accept')
  await wait('!$("#lab").open&&!doc.things[2].textPin')
})
