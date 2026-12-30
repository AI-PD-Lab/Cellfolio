import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run('acts.proteinIcon()')
  await click('[data-pr-code="1UBQ"]')
  await wait('$("#prScene svg")&&$("#prSummary").textContent.includes("76 positions")')
  const act = (name) => click('[data-pr="' + name + '"]'),
    field = (k) => p.locator('[data-pr-field="' + k + '"]')
  const change = async (k, value) => {
    await field(k).evaluate((o, v) => {
      o.value = v
      o.dispatchEvent(new Event('input', { bubbles: true }))
    }, value)
  }
  assert.equal(await field('mode').inputValue(), 'secondary')

  await act('tab:details')
  await wait('!!$("[data-pr-field=\\"band:start\\"]")')

  await field('band:feature').selectOption({ label: 'Helix · 23–34' })
  await change('band:color', '#da2637')
  await change('band:size', '1.35')
  await act('storeBand')
  await wait('!!$("[data-pr=\\"findBand:0\\"]")')

  await act('findBand:0')
  assert.equal(await field('band:start').inputValue(), '23')
  assert.equal(await field('band:end').inputValue(), '34')
  await act('newBand')
  const hit = async (n) => {
    const point = await run(
      '(()=>{const hits=[];ProteinArt.project(ProteinArt.sketch(ProteinArt.bundled("1UBQ")),{style:"cartoon",mode:"secondary",light:.63,bands:[{key:"A",start:23,end:34,color:"#da2637",size:1.35}]},true,hits);const obj=hits.find(v=>v.position===' +
        n +
        ');const el=$("#prScene").getBoundingClientRect(),size=Math.min(el.width,el.height);return [el.x+el.width/2+(obj.x-128)*size/256,el.y+el.height/2+(obj.y-128)*size/256]})()',
    )
    await p.mouse.click(...point)
  }
  await hit(41)
  await wait('!!$(".prPicked")')
  await hit(45)
  assert.equal(await field('band:start').inputValue(), '41')
  assert.equal(await field('band:end').inputValue(), '45')
  await act('storeBand')
  await wait('!!$("[data-pr=\\"findBand:1\\"]")')
  await act('tab:turn')
  await change('near', 0.74)
  await change('far', 0.19)

  await act('fullDepth')
  await act('angle:Top')
  await act('style:ribbon')

  await act('style:cartoon')
  const [file] = await Promise.all([p.waitForEvent('download'), act('svg')])
  assert.equal(file.suggestedFilename(), 'Ubiquitin.svg')
  await click('#pr-save')
  await click('#dialog button.primary')
  await wait('!dialog.open&&one()?.pdbCode==="1UBQ"')
  assert.equal(await run('one().trace.view.style'), 'cartoon')
  assert.deepEqual(await run('one().trace.view.bands.map(b=>[b.start,b.end])'), [
    [23, 34],
    [41, 45],
  ])
  assert.equal(await run('one().trace.view.pitch'), 90)
  await run('acts.editProtein()')
  await act('tab:details')
  await act('findBand:1')
  await click('#pr-hideBand')
  await act('storeBand')
  await click('#dialog button.primary')
  await wait('!dialog.open&&one()?.trace?.view?.bands?.[1]?.hidden===true')
  assert.equal(await run('one().trace.segments.length'), 71)
  await run('acts.undo();setSelection([doc.things.at(-1).id])')
  assert.equal(await run('one().trace.segments.length'), 75)
  await p.setViewportSize({ width: 1080, height: 695 })
  await run('acts.editProtein()')
  await act('tab:details')

  assert.ok(
    await run(
      '$("#pr-fields").scrollWidth<=$("#pr-fields").clientWidth+1&&dialog.scrollWidth<=dialog.clientWidth+1',
    ),
  )

  await click('#dialog [data-a="close"]')
  await p.setViewportSize({ width: 1400, height: 940 })
  await run('acts.proteinIcon()')
  await p.locator('#prFind').fill('1AON')
  await click('[data-pr-code="1AON"]')
  await wait('$("#prSummary")?.textContent.includes("21 chains")')
  const box = await p.locator('#prScene').boundingBox()
  await p.mouse.move(box.x + 150, box.y + 215)
  await p.mouse.down()
  await p.mouse.move(box.x + 225, box.y + 176, { steps: 5 })
  await wait('$("#prScene canvas")?.width>1')
  await p.mouse.up()
  await wait('!!$("#prScene svg")')

  await click('#dialog [data-a="close"]')
})
