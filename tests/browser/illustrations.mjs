import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await p.setViewportSize({ width: 1320, height: 840 })
  const act = (k) => click('[data-bis="' + k + '"]')
  const field = (k) => p.locator('[data-biv="' + k + '"]')
  const numeric = async (k, v) => {
    const f = p.locator('input[type=number][data-biv="' + k + '"]')
    await f.fill(String(v))
    await f.press('Tab')
  }
  const drag = async (selector, x, y) => {
    const q = await p.locator(selector).first().boundingBox()
    const x0 = q.x + q.width / 2,
      y0 = q.y + q.height / 2
    await p.mouse.move(x0, y0)
    await p.mouse.down()
    await p.mouse.move(x0 + x, y0 + y, { steps: 10 })
    await p.mouse.up()
  }
  const ok = async () => {
    assert.ok(
      !(await p.locator('#dialog button.primary').isDisabled()),
      await run('$("#bis-feedback").textContent'),
    )
    await click('#dialog button.primary')
    await wait('!$("#dialog").open')
  }
  await run(
    'doc=engine.validate({name:"Icon editor",w:750,h:500,things:[]});sel=[];fit();paint();inspector();openPanel("icons")',
  )
  await wait('!!$("[data-a=illustration]")')
  await click('[data-a=illustration]')
  await wait('!!$("#bis-svg [data-piece]")')
  await wait('$("#bis-library button img").complete')
  assert.ok(
    await run(
      '[...document.querySelectorAll("#bis-library button")].every(o=>o.getBoundingClientRect().height>100&&o.querySelector("span").getBoundingClientRect().bottom<=o.getBoundingClientRect().bottom)',
    ),
  )

  await act('select:bio_animal')
  await drag('[data-bih=center]', 37, -12)
  assert.ok(+(await p.locator('[data-biv="value:x"][type=number]').inputValue()) > 0)
  await field('value:nucleus').selectOption('kidney')
  await act('tab:paint')
  await act('palette:violet')
  await field('look').selectOption('shaded')

  await act('tab:groups')
  await act('group:nucleus')
  await numeric('group:rotation', 35)
  await numeric('group:scale', 1.25)
  await act('eye:granules')

  await act('undo')
  await act('redo')
  await act('save')
  await wait('$("#bis-feedback").textContent.includes("Saved")')
  await ok()
  assert.equal(await run('one().illustration.groups.nucleus.rotation'), 35)
  assert.equal(await run('one().illustration.groups.granules.hidden'), true)
  assert.equal(await run('one().illustration.palette'), 'violet')
  await run('acts.editIllustration()')
  await p.locator('#bis-search').fill('antibody')
  await act('select:bio_antibody')
  await drag('[data-bih=left]', 32, -18)
  await field('value:divide').selectOption('side')

  await ok()
  assert.notEqual(await run('one().illustration.values.left'), 43)
  assert.equal(await run('one().key'), 'bio_antibody')
  await run('acts.releaseIllustration()')
  assert.ok(await run('sel.length>6&&current().every(o=>o.kind==="path")'))
  await run('acts.undo()')
  assert.equal(await run('doc.things.length'), 1)
  await run('sel=[doc.things[0].id];acts.editIllustration()')
  await act('parts')
  await wait('!!$("#peSave")&&$("#dialog").open')
})
