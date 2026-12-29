import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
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

  await run("openDataLab({method:'xy',view:'graph'})")
  await hold()
  const center = async (sel) => {
    const b = await sel.boundingBox()
    return [b.x + b.width / 2, b.y + b.height / 2]
  }
  const [x, y] = await center(p.locator('#dlPreview svg circle').nth(5))
  await p.mouse.move(x, y)
  await wait('!$(".dl-sample-tip").hidden')

  await p.mouse.dblclick(x, y)
  await wait('$("[data-callout]")')
  await hold()
  assert.equal(await run('$("#dlInspector [data-callout] select").value'), 'value')
  await set('label.0.content', 'text')
  await fill('label.0.label', 'Peak')
  await p.keyboard.press('Tab')
  await hold()
  const [ax, ay] = await center(p.locator('#dlPreview svg text').filter({ hasText: 'Peak' }))
  await p.mouse.move(ax, ay)
  await p.mouse.down()
  await p.mouse.move(ax + 60, ay - 45, { steps: 10 })
  await p.mouse.up()
  await hold()
  assert.ok(Number(await p.locator('[data-bind="label.0.dx"]').inputValue()) > 30)

  await accept()
  assert.equal(await run('doc.things.at(-1).chart.style.annotations[0].point'), 5)
  assert.equal(await run('doc.things.at(-1).chart.style.annotations[0].label'), 'Peak')
  await run("openDataLab({target:doc.things.at(-1),view:'graph'})")
  await hold()
  await click('[data-fold="callouts"] summary')
  await click('[data-cmd="detachLabel:0"]')
  await hold()
  await accept()
  assert.equal(await run('doc.things.at(-1).chart.style.annotations[0].series==null'), true)
})
