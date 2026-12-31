import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  const before = await run('JSON.stringify(doc)')
  await run('openPanel("assistant")')
  const say = async (text) => {
    const n = await run('messages.length')
    await p.locator('#prompt').fill(text)
    await p.keyboard.press('Enter')
    await wait('!chatBusy&&messages.length>=' + String(n + 2))
  }
  await say(
    'Build a teal frameless workflow showing Image → Patches → Transformer encoder → MLP → Class probabilities',
  )
  await wait('$$(".dd-grid img").length===3 && $$(".dd-grid img").every(o=>o.naturalWidth>0)')
  const last = (expr) => run('messages.at(-1).plan.' + expr)
  const lastClick = (k) => p.locator(k).last().click()
  assert.equal(await last('layout'), 'pathway')
  assert.equal(await last('frame'), 'none')
  await lastClick('.dd-grid [data-design="2"]')
  assert.equal(await last('layout'), 'timeline')
  await lastClick('.dd-open')
  await wait('$("#dialog")?.open&&$$("#ddChoices img").every(o=>o.naturalWidth>0)')
  const size = p.viewportSize()
  for (const [width, height] of [
    [380, 760],
    [768, 700],
    [1160, 660],
    [1366, 800],
    [1800, 1020],
  ]) {
    await p.setViewportSize({ width, height })
    const result = await p.locator('#dialog').evaluate((el) => {
      const dims = (b) => [b.clientWidth, b.clientHeight, b.scrollWidth, b.scrollHeight]
      return {
        dialog: dims(el),
        footer: dims(el.querySelector('.dd-footer')),
        grid: dims(el.querySelector('.dd-grid')),
        imgs: [...el.querySelectorAll('img')].map(dims),
      }
    })
    assert.ok(result.dialog[0] + 1 >= result.dialog[2])
    assert.ok(result.imgs.every((d) => d[0] > 60 && d[1] > 40))
  }
  await p.setViewportSize(size)
  await click('#ddChoices [data-design="3"]')
  await click('#ddUse')
  assert.equal(await last('layout'), 'folded')
  await say('Use option 2')
  assert.equal(await last('layout'), 'timeline')
  await say('Use a solid fill')
  assert.equal(await last('frame'), 'solid')
  await say('Make it vertical')
  assert.equal(await last('layout'), 'vertical')
  await lastClick('.reviewDraft')
  await wait('$("#dialog")?.open&&!$("#placeDraft").disabled')
  assert.equal(await p.locator('#typeLayout').inputValue(), 'vertical')
  assert.equal(await p.locator('#draftFrame').inputValue(), 'solid')
  await p.locator('#typeLayout').selectOption('split')
  await p.locator('#draftFrame').selectOption('outline')
  await wait('!$("#placeDraft").disabled')
  assert.equal(await run('JSON.stringify(doc)'), before)
  await click('#placeDraft')
  await wait('!$("#dialog")?.open')
  assert.equal(await run('doc.things.filter(o=>o.kind==="icon"&&o.figStage).length'), 5)
  assert.equal(await run('doc.things.filter(o=>o.kind==="arrow"&&o.figStage).length'), 4)

  await run('acts.undo()')
  assert.equal(await run('JSON.stringify(doc)'), before)
  await say('Build a solid ocean comparison of B cell, T cell and dendritic cell')
  await lastClick('.dd-open')
  await wait('$("#dialog")?.open&&$$("#ddChoices img").every(o=>o.naturalWidth>0)')
  await click('#ddSheet')
  await wait('doc.name==="Design choices"')
  assert.equal(await run('new Set(doc.things.map(o=>o.group)).size'), 3)
  assert.equal(await run('doc.things.filter(o=>o.kind==="icon").length'), 9)
  assert.equal(await run('doc.things.filter(o=>o.kind==="arrow").length'), 0)
  console.log('PASS numbered previews, design changes, grouped placement, editable sheet and undo')
})
