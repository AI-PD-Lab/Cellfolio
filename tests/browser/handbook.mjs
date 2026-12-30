import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run('sel=[];acts.home()')
  await wait('!home.hidden && $("#home [data-a=help]")')
  await click('#home [data-a=help]')
  const go = (id) => click('#cfGuide [data-cg-go="' + id + '"]'),
    tab = (id) => click('#cfGuide [data-cg-page="' + id + '"]'),
    act = (id) => click('#cfGuide [data-cg="' + id + '"]')
  const search = (s) => p.locator('#cg-search').fill(s)
  await wait('$("#cfGuide[open] h2")')
  assert.ok(await run('$$(".cg-nav button").length>=22'))

  await search('compare curves')
  await click('[data-cg-topic=fit]')
  await wait('$("#cfGuide [data-cg-go=\\"data:curve_set\\"]:enabled")')
  await act('star')
  await act('pins')
  assert.equal(await run('$$(".cg-nav button").length'), 1)
  await p.keyboard.press('Escape')
  await wait('!$("#cfGuide")')
  assert.equal(await run('home.hidden'), false)
  await click('#home [data-a=help]')
  assert.equal(await run('$("#cfGuide [aria-current=page]").dataset.cgTopic'), 'fit')
  await tab('shortcuts')
  await search('save')
  assert.equal(await run('$$(".cg-keys kbd").length'), 2)
  await tab('installed')
  await wait('$("#cfGuide .cg-numbers")')

  await search('curve_set')
  assert.equal(await run('$$(".cg-item").length'), 1)
  const [file] = await Promise.all([p.waitForEvent('download'), act('export')])
  const { readFile } = await import('node:fs/promises')
  const list = JSON.parse(await readFile(await file.path(), 'utf8'))
  assert.ok(
    list.methods.length >= 292 && list.images.length >= 426 && list.tools.includes('learn_cellfolio'),
  )
  assert.equal(list.commands.length, await run('engine.author.commands().length'))
  await tab('read')
  await go('data:curve_set')
  await wait('home.hidden && $("#lab").open && $("#dlPreview svg")')
  await run('$("#lab").querySelector("button.lab-close").click()')
  await wait('!$("#lab").open')
  await run('acts.help()')
  await click('[data-cg-topic="select"]')

  await p.setViewportSize({ width: 390, height: 705 })
  assert.equal(await run('$("#cfGuide").scrollWidth<=$("#cfGuide").clientWidth'), true)
  assert.ok(
    await run(
      '$(".cg-panel").getBoundingClientRect().bottom<=$(".cg-content").getBoundingClientRect().top+1',
    ),
  )

  await click('[data-cg-topic="vectors"]')
  assert.equal(await run('!!$("#cfGuide [data-cg-go=vectorFill]:disabled")'), true)
  await p.setViewportSize({ width: 1250, height: 840 })
  await act('finder')
  await wait('!!$("#toolFinder[open]")')
  await p.keyboard.press('Escape')
  await wait('!$("#toolFinder")')
})
