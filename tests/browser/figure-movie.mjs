import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  const mv = (k) => '#movieStudio [data-mv="' + k + '"]',
    f = (k) => '#movieStudio [data-mf="' + k + '"]',
    st = (k) => '#storyEditor [data-st="' + k + '"]'
  const loaded = async () => {
    await wait(
      '$("#mvStatus")?.classList.contains("mvError") || ($("#movieStudio") && !$("#movieStudio [data-mv=apply]").disabled && $("#mvPaper svg"))',
    )
    assert.equal(
      await run('$("#mvStatus").textContent.startsWith("Previewing")'),
      true,
      await run('$("#mvStatus").textContent'),
    )
  }
  const change = async (k, value) => {
    await p.fill(f(k), String(value))
    await p.keyboard.press('Tab')
    await loaded()
  }
  const open = async () => {
    await run('acts.playImage()')
    await wait('!!$("#movieStudio[open]")')
  }
  const step = (cmd) => click('#lab [data-cmd="' + cmd + '"]:visible')
  const seed = await run('activeDraft')
  await open()
  await click(mv('example'))
  await wait('!!$("#storyEditor[open]")')
  assert.equal(await run('doc.name'), 'Follow moving signals')
  assert.notEqual(await run('activeDraft'), seed)
  assert.equal(await run('doc.storyboard[0].movie.graphs.length'), 2)
  const saved = await run('JSON.stringify(doc.storyboard)')
  await click(st('movie'))
  await loaded()
  assert.equal(await run('$("#mvCount").textContent'), '1 / 45')
  await run('$("#mvSlide").value=27;$("#mvSlide").dispatchEvent(new Event("input",{bubbles:true}))')
  assert.equal(await run('$("#mvPosition").textContent'), '13.5 s')
  assert.equal(await p.locator('#mvPaper .cf-time-marker').count(), 2)
  assert.equal(await run('$("#mvPaper").textContent.includes("13.5 s")'), true)
  for (const width of [1240, 996, 768, 412]) {
    await p.setViewportSize({ width, height: 820 })
    assert.equal(
      await run(
        '["#movieStudio",".mvLayout","#mvSource","#mvLinks"].every(s=>$(s).scrollWidth<=$(s).clientWidth+1)',
      ),
      true,
    )
    if (width < 540)
      assert.equal(
        await run(
          '$("#mvSource").getBoundingClientRect().bottom<=$("#mvLinks").getBoundingClientRect().top+1',
        ),
        true,
      )
  }
  await p.setViewportSize({ width: 1480, height: 960 })
  await change('step', 2)
  await change('fps', 5)
  await p.locator(f('reverse')).check()
  await loaded()
  await click(mv('apply'))
  await wait('!$("#movieStudio")')
  assert.equal(await run('JSON.stringify(doc.storyboard)'), saved)
  assert.equal(await run('$("#stPaper").textContent.includes("22 s")'), true)
  await click(st('undo'))
  assert.equal(await run('$("#stPaper").textContent.includes("0 s")'), true)
  await click(st('redo'))
  await click(st('export'))
  assert.equal(await p.locator('#storyEditor [data-field=format]').inputValue(), 'mp4')
  await click(st('apply'))
  await wait('!$("#storyEditor")')
  assert.equal(await run('doc.storyboard[0].holdMs'), 4600)
  assert.equal(await run('doc.things.find(o=>o.imageLab).imageLab.movie.frames.length'), 23)
  const revised = await run('JSON.stringify(doc.storyboard)')
  await run('setSelection([doc.things.find(o=>o.imageLab).id])')
  await open()
  await loaded()
  assert.equal(await p.locator('#mvLinks [data-ml=captions]:checked').count(), 1)
  await p.locator('#mvLinks [data-ml=captions]:not(:checked)').first().click()
  await loaded()
  assert.equal(await p.locator('#mvLinks [data-ml=captions]:checked').count(), 2)
  const graphKey = await p.locator('#mvLinks [data-ml=graphs]:checked').first().getAttribute('value')
  const graphSelector = '#mvLinks [data-ml=graphs][value="' + graphKey + '"]'
  await click(graphSelector)
  await loaded()
  assert.equal(await p.locator('#mvPaper .cf-time-marker').count(), 1)
  await click(graphSelector)
  await loaded()
  assert.equal(await p.locator('#mvPaper .cf-time-marker').count(), 2)
  await click(f('labels'))
  await loaded()
  await click('#mvSource [data-range] summary')
  await click(f('badge'))
  await loaded()
  assert.equal(await p.locator(f('background')).inputValue(), '#10131b')
  await click(mv('discard'))
  await click(mv('keep'))
  await click(mv('cancel'))
  await wait('!$("#movieStudio")')
  assert.equal(await run('JSON.stringify(doc.storyboard)'), revised)
  await run('replaceDoc(engine.validate({name:"Blank",things:[],w:960,h:588}))')
  await run('setSelection([])')
  await open()
  await click(mv('lab'))
  await wait('$("#ilBitmap").naturalWidth>0')
  await step('play:z')
  await wait('$(".il-sequence-screen img").naturalWidth>0')
  await step('seriesPlace')
  await loaded()
  assert.equal(await run('doc.things.length'), 0)
  await click(mv('play'))
  await wait('Number($("#mvSlide").value)>0')
  await click(mv('play'))
  await click(mv('apply'))
  await wait('!$("#lab").open&& !$("#movieStudio") && !!doc.storyboard')
  assert.equal(await run('doc.things[0].imageLab.movie.config.axis'), 'z')
  await run('acts.figureSteps()')
  await click(st('movie'))
  await loaded()
  await p.locator(f('axis')).selectOption('c')
  await loaded()
  await p.locator(f('merge')).check()
  await loaded()
  await click(mv('apply'))
  await wait('!$("#movieStudio")')
  await click(st('apply'))
  await wait('!$("#storyEditor")')
  assert.equal(await run('doc.storyboard[0].name'), 'Channels sequence')
  assert.equal(await run('doc.things[0].imageLab.movie.labels.at(-1)'), 'Merge')
  await open()
  await loaded()
  await click(mv('discard'))
  await click(mv('remove'))
  await wait('!$("#movieStudio")')
  assert.equal(await run('!!doc.things[0].imageLab.movie'), false)
  assert.equal(await run('!!doc.storyboard[0].movie'), false)
  assert.equal(await run('doc.things[0].imageLab.sources[0].sample'), 'stack')
  console.log(
    '✓ Stack playback, numeric markers, editing and undo, responsive controls, stack to figure and channel merges',
  )
})
