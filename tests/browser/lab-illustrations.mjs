import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  await run(
    'doc=engine.validate({name:"Editable lab icons",w:750,h:500,things:[]});sel=[];fit();paint();inspector()',
  )
  const ok = async () => {
    assert.ok(
      !(await p.locator('#dialog button.primary').isDisabled()),
      await run('$("#bis-feedback").textContent'),
    )
    await click('#dialog button.primary')
    await wait('!$("#dialog").open')
  }
  const numeric = async (key, v) => {
    const f = p.locator('input[type=number][data-biv="value:' + key + '"]')
    await f.fill(String(v))
    await f.press('Tab')
  }
  await p.setViewportSize({ width: 1410, height: 910 })
  const act = (k) => click('[data-bis="' + k + '"]')
  const open = (key) => run('BioDesignUI.open(null,"' + key + '")')
  await open('bio_plate96')
  await act('tab:wells')
  const paintRange = async (expr, k) => {
    await act('wellInk:' + k)
    await p.locator('#bis-address').fill(expr)
    await act('wellRange')
  }
  await paintRange('A1:B4 C5:F6 G4:H7', 'feature')
  await paintRange('A6:B8 D1:F3 G9:H11', 'accent')
  await paintRange('D10:E12 B11 F7', 'core')
  const position = async (addr) => {
    const box = await p.locator('#bis-svg [data-name="Well ' + addr + '"]').boundingBox()
    return [box.x + box.width / 2, box.y + box.height / 2]
  }
  await act('wellMode:block')
  const start = await position('A9'),
    end = await position('B11')
  await p.mouse.move(...start)
  await p.mouse.down()
  await p.mouse.move(...end, { steps: 10 })
  await p.mouse.up()

  const status = () => p.locator('.bis-well-panel h4').last().textContent()
  assert.match(await status(), /58 custom/)
  await act('undo')
  assert.match(await status(), /53 custom/)
  await act('redo')
  await act('wellMode:one')
  await p.keyboard.down('Alt')
  await p.mouse.click(...(await position('A10')))
  await p.keyboard.up('Alt')
  assert.match(await status(), /57 custom/)
  await act('wellMode:row')
  await p.mouse.click(...(await position('A1')))
  await act('undo')
  assert.match(await status(), /57 custom/)
  await p.locator('#bis-address').fill('J12')
  await p.locator('#bis-address').press('Enter')
  assert.match(await run('$("#bis-feedback").textContent'), /outside/)
  await act('tab:form')
  await numeric('rows', 3)
  await ok()
  assert.equal(await run('one().illustration.values.rows'), 3)
  assert.equal(await run('one().illustration.wells.H11'), 'accent')
  assert.equal(await run('one().illustration.wells.A10'), undefined)
  await run('doc=engine.validate(JSON.parse(JSON.stringify(doc)));acts.editIllustration()')
  await numeric('rows', 8)
  await act('tab:wells')
  await position('H11')
  assert.match(await status(), /57 custom/)
  await p.locator('#bis-wellColor').fill('#55ba89')
  await p.locator('#bis-address').fill('G12 H12')
  await p.locator('#bis-address').press('Enter')
  await ok()
  assert.equal(await run('one().illustration.wells.H12'), '#55ba89')
  assert.equal(await run('one().illustration.wells.A9'), 'core')
  await open('bio_microtube')
  assert.ok(await p.locator('[data-bis="tab:wells"]').isHidden())
  const drag = async (key, dx, dy) => {
    const h = await p
      .locator('[data-bih=' + key + ']')
      .first()
      .boundingBox()
    const x = h.x + h.width / 2,
      y = h.y + h.height / 2
    await p.mouse.move(x, y)
    await p.mouse.down()
    await p.mouse.move(x + dx, y + dy, { steps: 10 })
    await p.mouse.up()
  }
  await drag('level', 0, -44)
  await drag('open', 35, 0)
  await ok()
  assert.ok(await run('one().illustration.values.level>51'))
  assert.ok(await run('one().illustration.values.opening<117'))
  assert.equal(await run('doc.things.length'), 2)
  await run('acts.undo()')
  assert.equal(await run('doc.things[0].illustration.wells.H12'), '#55ba89')
})
