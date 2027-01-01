import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'

await inStudio(async ({ page: p, run, click, wait }) => {
  const original = await run('activeDraft')
  await run('acts.allTemplates()')
  await wait('$("#myTemplates.chosen") && $("#cards .ex-card img")?.naturalWidth')
  assert.equal(await p.locator('#cards .figureCard').count(), 68)
  assert.equal(await p.locator('#cards [data-example="ml/unet"]').count(), 1)
  await click('[data-group="models"]')
  assert.equal(await p.locator('#cards .figureCard').count(), 20)
  await p.locator('#findFigure').fill('U-Net')
  assert.equal(await p.locator('#cards .figureCard').count(), 2)
  await p.locator('#findFigure').fill('')
  await click('[data-group="data"]')
  await click('[data-index="workbooks/choosing-a-graph"]')
  assert.equal(await p.locator('.ex-index .ex-hit').count(), 89)
  await p.locator('.ex-index input').fill('Raincloud plot')
  assert.equal(await p.locator('.ex-index .ex-hit').count(), 1)
  await p.keyboard.press('Enter')
  await wait('home.hidden && one()?.chart?.link?.method==="raincloud"')
  assert.equal(await run('Artboards.active(doc)'), 'topic16')
  assert.notEqual(await run('activeDraft'), original)
  const book = await run('activeDraft')
  await run('openPanel("assistant")')
  const ask = async (text) => {
    await p.locator('#prompt').fill(text)
    await p.keyboard.press('Enter')
    await wait('!chatBusy')
  }
  await ask('Show me a worked example of a paired t test')
  await wait('$("#chatPane .ex-chat img")?.naturalWidth>0')
  assert.ok(
    (await p.locator('#chatPane .ex-chat img').getAttribute('src')).startsWith('data:image/svg+xml'),
  )
  assert.match(await p.locator('#chatPane .ex-chat').innerText(), /Comparing groups.*2/)
  await click('#chatPane .ex-chat')
  await wait('one()?.chart?.link?.method==="paired"')
  assert.equal(await run('Artboards.active(doc)'), 'topic00')
  assert.equal((await p.locator('#ftRow .ft-tab').count()) >= 3, true)
  await click('#ftRow [data-tab="' + book + '"] .ft-name')
  await wait('one()?.chart?.link?.method==="raincloud" && $("#chatPane .ex-chat")')
  await ask('/example U-Net')
  assert.equal(await p.locator('.bubble').last().locator('.ex-chat').count(), 2)
  await p.locator('.bubble').last().locator('.chatGuide').click()
  await wait('$("#myTemplates.chosen") && document.querySelectorAll("#cards .figureCard").length===2')
  await p.setViewportSize({ width: 392, height: 760 })
  await p.locator('#findFigure').fill('image:analyze.particles')
  assert.equal(await run('home.scrollWidth <= home.clientWidth'), true)
  await click('#cards .ex-hit')
  await wait('home.hidden&&one()?.imageLab?.recipe?.steps?.at(-1)?.op==="analyze.particles"')
  await p.setViewportSize({ width: 1320, height: 910 })
  await run('openPanel("assistant")')
  await ask('/stats data:paired')
  await click('.ex-worked')
  await wait('one()?.chart?.link?.method==="paired"')
  await run('blockSettings=engine.styleOptions({mode:"bold",custom:"#187741"});acts.allTemplates()')
  await wait('$("#myTemplates.chosen") && $("#cards .figureCard")')
  await click('[data-example="ml/unet"]')
  await wait('home.hidden&&doc.name.includes("U-Net")')
  assert.ok(await run('doc.things.some(o=>o.kind==="rect"&&o.color==="#187741")'))
  const routes = await p.evaluate(async () => {
    const served = await Promise.all(
      ExampleShelf.files().map(async (item) => {
        const response = await fetch(item.url)
        return [
          response.ok,
          response.headers.get('content-type'),
          (await response.arrayBuffer()).byteLength,
        ]
      }),
    )
    return { served, unlisted: (await fetch('/examples/unknown.cellfolio')).ok }
  })
  assert.equal(routes.served.length, 118)
  assert.ok(
    routes.served.every(
      ([ok, type, bytes]) => ok && /application\/json|image\/png/.test(type) && bytes > 300,
    ),
  )
  assert.equal(routes.unlisted, false)
})
console.log('Cellfolio gallery, chat, pages, example copies and saved block style passed.')
