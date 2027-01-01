import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  const docSource = {
    name: 'Local drawing styles',
    w: 1000,
    h: 650,
    things: [
      {
        kind: 'strand',
        x: 71,
        y: 175,
        w: 858,
        h: 120,
        unit: 95,
        points: [
          [0, 0.5],
          [1, 0.5],
        ],
        spacing: 1,
        offset: 0,
        id: 'b',
        key: 'unit_dna',
        duplex: { sites: 24, look: 'letters', colors: false },
      },
    ],
  }
  await run('replaceDoc(engine.validate(' + JSON.stringify(docSource) + '))')
  await run('setSelection(["b"])')
  await click('#options [data-a=strandStudio]')
  await wait('!!$("#dsCanvas svg")')
  const act = (k) => click('#lab [data-cmd="' + k + '"]'),
    field = (k) => p.locator('#lab [data-bind="' + k + '"]'),
    position = (s, i) => p.locator('#dsGrid [data-side="' + s + '"][data-pos="' + i + '"]')
  const change = async (k, v) =>
    field(k).evaluate((el, value) => {
      el.value = value
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }, String(v))
  const drag = async (s, i, j) => {
    const a = await position(s, i).boundingBox(),
      b = await position(s, j).boundingBox()
    await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
    await p.mouse.down()
    await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 10 })
    await p.mouse.up()
  }

  const span = async (l, r, s) => {
    assert.equal(Number(await field('range.first').inputValue()), l)
    assert.equal(Number(await field('range.last').inputValue()), r)
    if (s) assert.equal(await run('$("#dsName").textContent.split(" · ")[0]'), s)
  }
  const direct = async (a, b) => {
    const get = (s, i) =>
      run(
        '(()=>{const o=one(),g=duplexGeometry(o),p=g.side(' +
          s +
          ',(' +
          i +
          '-.5)/g.n),t=new DOMPoint(...p).matrixTransform($("#dsCanvas svg").getScreenCTM());return [t.x,t.y]})()',
      )
    await p.mouse.move(...(await get(0, a)))
    await p.mouse.down()
    await p.mouse.move(...(await get(0, b)), { steps: 12 })
    await p.mouse.up()
  }
  await span(1, 24, 'Both strands')
  await direct(5, 12)
  await span(5, 12, 'Strand A')
  await p.keyboard.press('Shift+ArrowLeft')
  await span(5, 11, 'Strand A')
  await p.keyboard.press('Shift+ArrowRight')
  await span(5, 12, 'Strand A')
  await change('height', 170)
  await act('arch')
  await change('style.color', '#953055')
  await change('style.rail', '#ba3355')
  await change('factor.weight', 160)
  assert.equal(await run('one().duplex.details'), undefined)
  await drag('B', 9, 7)
  await span(7, 9, 'Strand B')
  await act('mark:pin')
  await change('style.color', '#A2550A')
  await act('view:focus')
  const focused = await p.locator('#dsCanvas svg').getAttribute('viewBox')
  await act('view:brush')
  assert.notEqual(await p.locator('#dsCanvas svg').getAttribute('viewBox'), focused)
  await act('undo')
  await act('undo')
  assert.equal(await p.locator('[data-cmd="mark:pin"]').getAttribute('aria-pressed'), 'false')
  await act('redo')
  await act('redo')
  await act('fit')
  await act('view:page')
  assert.equal(await p.locator('#dsCanvas.ds-page').count(), 1)
  await act('accept')
  await wait('!$("#lab").open')
  assert.ok(await run('one().h>120&&one().duplex.details.length>0'))
  assert.equal(await run('StrandDetails.expand(one().duplex)[1][7].mark'), 'pin')
  const saved = await run('JSON.stringify(one())')
  await run('acts.strandStudio()')
  await field('main.look').selectOption('twist')
  await change('main.turns', 3.5)
  await change('phase', 90)
  await act('row:B')
  await act('reset')
  await act('accept')
  await wait('!$("#lab").open')
  assert.ok(
    await run(
      'one().duplex.details.every(e=>e.strand==="A")&&one().duplex.turns===3.5&&one().duplex.phase===.25',
    ),
  )
  await run('acts.undo()')
  assert.deepEqual(await run('doc.things[0]'), JSON.parse(saved))
  await run(
    'replaceDoc(engine.validate({name:"Ring",w:840,h:610,things:[{id:"ring",kind:"strand",key:"unit_dna",x:160,y:40,w:520,h:520,unit:60,spacing:1,offset:0,points:[[.5,.1],[.9,.5],[.5,.9],[.1,.5]],closed:true,smooth:true,duplex:{sites:58,look:"tiles"}}]}))',
  )
  await run('setSelection(["ring"]);acts.strandStudio()')
  await drag('A', 4, 9)
  await act('row:both')
  await act('mark:diamond')
  await act('arch')
  await act('accept')
  await wait('!$("#lab").open')
  assert.ok(await run('one().closed&&one().duplex.details.every(v=>v.values.mark==="diamond")'))
  await run('openPanel("assistant");setSelection(["ring"]);resetChat()')
  await wait('$("#prompt")&&modelId==="built-in"')
  const before = await run('JSON.stringify(doc.things[0])')
  const ask = async (q) => {
    const length = await run('messages.length')
    await p.locator('#prompt').fill(q)
    await p.keyboard.press('Enter')
    await wait('!chatBusy&&messages.length>=' + String(length + 2))
    assert.ok(await run('!!messages.at(-1).proposal'))
    await p.locator('.ar-review').last().click()
    await wait('$("#arPreview1")?.naturalWidth>0')
  }
  await ask('Color positions 4 to 7 on strand B gold')
  assert.equal(await run('JSON.stringify(doc.things[0])'), before)
  await click('[data-ar=apply]')
  await wait('!$("#assistantReview")')
  const pair = await run('engine.author.StrandDetails.expand(doc.things[0].duplex)')
  for (const [side, details] of pair.entries()) {
    for (const [index, entry] of details.entries()) {
      assert.equal(entry.color, side === 1 && index >= 3 && index < 7 ? '#d49e17' : undefined)
      assert.equal(entry.mark, index >= 3 && index < 9 ? 'diamond' : undefined)
    }
  }
  await run('acts.undo()')
  assert.deepEqual(await run('doc.things[0]'), JSON.parse(before))
  console.log('PASS · chat review changes only the chosen row and range, with one undo')
  console.log(
    'PASS · drawing and strip selection, keyboard range, local colors, arch, helix and ring, undo and reopen',
  )
})
