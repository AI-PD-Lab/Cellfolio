import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
import { workbookArtwork } from '../workbook-artwork.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  await p.setViewportSize({ width: 1472, height: 914 })
  await run("replaceDoc(engine.validate({name:'Recovery',w:1280,h:850,things:[]}))")
  const submit = '#labOverlay [type=submit]'
  await p.setInputFiles('#open', {
    name: 'Study results.prism',
    mimeType: 'application/zip',
    buffer: workbookArtwork(),
  })
  await p.waitForSelector('#wbRecover')
  await click('#wbRecover')
  const ready = async () => {
    await wait('!$("#labOverlay [type=submit]").disabled&&$("#wpPaper")&&$("#wpPaper img")?.complete')
  }
  const setting = (k) => p.locator('[data-wp-field="' + k + '"]')
  await ready()

  await setting('sourceRanges').selectOption('safe')
  await setting('sourceType').check()
  await setting('frames').check()
  await setting('slices').check()
  await ready()

  await click(submit)
  await wait('!$("#lab").open')
  assert.deepEqual(
    await run(
      '[doc.w,doc.h,doc.things.filter(x=>x.chart).map(x=>[x.chart.style.x||"",x.chart.style.yMax]),doc.panelLayout?.settings.manual,doc.slices.length]',
    ),
    [
      1440,
      1800,
      [
        ['Time (h)', 12],
        ['', 12],
        ['Time (h)', 12],
      ],
      true,
      3,
    ],
  )
  await run('acts.figureStudio()')
  const ap = (k) => p.locator('#ap' + k),
    act = (k) => p.locator('[data-ap="' + k + '"]')
  const result = async () =>
    await wait('document.querySelector("#apStudio [data-ap=apply]")?.disabled===false')
  await result()
  assert.ok(await ap('Manual').isChecked())

  const first = ap('Paper').locator('[data-panel="0"]')
  assert.ok(await ap('Gap').isEnabled())
  assert.ok(await ap('Columns').isDisabled())
  const edge = await first.locator('[data-handle=e]').boundingBox(),
    sheet = await ap('Paper').boundingBox()
  const original = +(await ap('SlotW').inputValue())
  await p.mouse.move(edge.x + 5, edge.y + 5)
  await p.mouse.down()
  await p.mouse.move(sheet.x + sheet.width / 2, edge.y + 5, { steps: 6 })
  await wait('!!$("#apPaper .ap-guide-x")')
  assert(Math.abs(+(await ap('SlotW').inputValue()) + +(await ap('SlotX').inputValue()) - 50) < 0.0002)
  await p.keyboard.press('Escape')
  await p.mouse.up()
  await result()
  assert.equal(+(await ap('SlotW').inputValue()), original)
  const s = await first.boundingBox(),
    handle = first.locator('[data-handle=se]'),
    pt = await handle.boundingBox()
  await p.mouse.move(pt.x + 4, pt.y + 4)
  await p.mouse.down()
  await p.mouse.move(pt.x - 70, pt.y - 38, { steps: 10 })
  await p.mouse.up()
  await result()
  const sh = await first.boundingBox()

  assert(sh.width < s.width - 55)
  await p.mouse.move(sh.x + 60, sh.y + 40)
  await p.mouse.down()
  await p.mouse.move(sh.x + 97, sh.y + 69, { steps: 10 })
  await p.mouse.up()
  await result()

  const moved = await first.boundingBox()
  assert(moved.x > sh.x + 15 && moved.y > sh.y + 12)
  const before = +(await ap('SlotY').inputValue())
  await first.press('ArrowDown')
  assert(Math.abs(+(await ap('SlotY').inputValue()) - before - 100 / 1800) < 0.0002)
  await result()

  await act('apply').click()
  await wait('!$("#apStudio")')
  const frame = await run('doc.panelLayout.panels[0].slot')

  assert(frame.x > 0.08 && frame.y > 0.08)
  await run('acts.figureStudio()')
  await result()
  assert.ok(await ap('Manual').isChecked())
  assert(Math.abs(+(await ap('SlotW').inputValue()) / 100 - frame.w) < 1e-5)
  await ap('Manual').uncheck()
  await result()
  assert.ok(await ap('Gap').isEnabled())
  await act('apply').click()
  await wait('!$("#apStudio")')
  assert.equal(await run('!!doc.panelLayout.settings.manual'), false)
  await p.setInputFiles('#open', {
    name: 'Tight axes.prism',
    mimeType: 'application/zip',
    buffer: workbookArtwork({ limit: 3 }),
  })
  await p.waitForSelector('#wbRecover')
  await click('#wbRecover')
  await ready()
  await setting('sourceRanges').selectOption('saved')
  await ready()
  await wait('$("#wpNotice.warn")?.textContent.includes("can hide values")')
  await setting('sourceRanges').selectOption('safe')
  await ready()
  await wait('!$("#wpNotice.warn") && !$("#wpNotice")?.textContent.includes("can hide values")')
})
