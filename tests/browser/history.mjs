import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  const fh = (key) => click('#figureHistory [data-hist="' + key + '"]'),
    openHistory = async () => {
      await click('#save')
      await wait('$("#figureHistory")?.open&&$(".fh-item")')
    }
  const snap = async (name) => {
    await fh('checkpoint')
    await p.locator('.fh-question input').fill(name)
    await click('.fh-question [type=submit]')
    await wait(
      '$(".fh-item[aria-pressed=true]")&&$(".fh-question").hidden&&$(".fh-footer span").innerText.includes("Saved")',
    )
  }
  const submitCopy = async (name) => {
    await run('acts.saveCopy()')
    await p.locator('#copyName').fill(name)
    const parent = await run('HistoryUI.parent()')
    await click('#dialog button.primary')
    await p.waitForFunction((old) => HistoryUI.parent() && HistoryUI.parent() !== old, parent)
  }
  await run('replaceDoc(template(0))')
  await run('change(()=>doc.name="Preliminary layout")')
  await openHistory()
  await snap('Draft for review')
  await fh('close')
  await submitCopy('Shared overview')
  const head = await run('HistoryUI.parent()')
  await run('change(()=>{doc.name="Alternate view";doc.things.at(0).color="#ff6600"})')
  await run('acts.undo()')
  await run(
    'change(()=>{doc.name="Revised overview";doc.things.find(o=>o.key==="tc").x-=68;doc.things.find(o=>o.kind==="text").text="Edited cell"})',
  )
  await openHistory()
  await wait('$(".fh-entries").innerText.includes("Earlier branch")')

  await click('.fh-entries .fh-item:last-of-type')
  await wait('$(".fh-bar strong").innerText!=="Current figure"')
  await fh('view')
  await wait('$$(".fh-pair img").every(img=>img.naturalWidth>0)')

  await fh('local')
  await wait('$(".fh-item[aria-pressed=true]")?.innerText.includes("Draft for review")')

  await fh('restore')
  await wait('doc.name==="Preliminary layout"')
  await run('acts.undo()')
  assert.equal(await run('doc.name'), 'Revised overview')
  await submitCopy('Second revision')
  const child = await run('HistoryUI.parent()')
  assert.equal(await run('(async()=> (await requestProject("/"+HistoryUI.parent())).parent)()'), head)
  await openHistory()
  await fh('projects')
  await wait(
    '$$(".fh-item").length===2 && $(".fh-item[aria-pressed=true]")?.innerText.includes("Second revision")',
  )
  await click('.fh-item[data-fh-i="1"]')
  await wait('$(".fh-bar strong").innerText==="Shared overview"')
  await fh('view')

  await fh('restore')
  await wait('doc.name==="Shared overview"')
  assert.equal(await run('HistoryUI.parent()'), head)
  await run('acts.undo()')
  assert.equal(await run('doc.name'), 'Revised overview')
  assert.equal(await run('HistoryUI.parent()'), child)
  await openHistory()
  await fh('local')
  await wait('$(".fh-item[aria-pressed=true]")')
  await fh('options')
  await fh('rename')
  await p.locator('.fh-question input').fill('Revisit this')
  await click('.fh-question [type=submit]')
  await wait('$(".fh-item[aria-pressed=true]")?.innerText.includes("Revisit this")')
  await fh('fork')
  await wait('doc.name==="Preliminary layout copy"')
  assert.equal(!!(await run('HistoryUI.parent()')), false)
  await run('acts.home()')
  await wait(
    '!home.hidden&&[...document.querySelectorAll(".figureCard")].some(b=>b.innerText.includes("Revised overview"))',
  )
  await p.locator('.figureCard').filter({ hasText: 'Revised overview' }).first().click()
  await wait('home.hidden&&doc.name==="Revised overview"')
  await openHistory()
  await fh('local')
  await wait('$(".fh-item[aria-pressed=true]")?.innerText.includes("Revisit this")')
  await fh('options')
  await fh('remove')
  await click('.fh-question [type=submit]')
  await wait('$(".fh-entries .fh-empty")')
  assert.equal(await run('doc.name'), 'Revised overview')
})
