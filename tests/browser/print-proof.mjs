import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run(
    'replaceDoc(engine.validate({name:"Clonal expansion",w:960,h:610,printWidth:135,bleed:25,slices:[{id:"top",name:"Top",x:0,y:0,w:480,h:300}],things:[pic("tc",246,327,383),pic("ab_igg",706,338,303,272),{id:"weak",kind:"text",x:35,y:33,w:470,h:62,fs:40,bold:true,text:"A   Cell binding",color:"#b8b8b8"},{id:"tiny",kind:"text",x:35,y:550,w:275,h:22,fs:10,text:"Test for physical size",color:"#172336"},{id:"hairline",kind:"line",x:35,y:94,w:875,h:0,weight:.12,color:"#112434"}]}))',
  )
  await wait('doc.name==="Clonal expansion"')

  await run('acts.export()')
  await p.locator('#format').selectOption('profiles')
  await click('[data-pub=publish]')
  const ready = () => wait('!$("#pp-export").disabled && $("#pf-proof img")?.naturalWidth>0')
  const select = (key, v) => p.locator('#pp-' + key).selectOption(v)
  const has = await run('!!$("#pf-print")')
  assert.ok(has)
  await ready()
  const active = await run('$("#pp-profile").value')
  const msg = () => run('$("#pf-msg").textContent')
  assert.equal(await msg(), '')
  const cmyk = await run('$("#pp-info").textContent.includes("CMYK")')
  if (cmyk) {
    await select('view', 'overInk')
    await ready()
    assert.equal(await p.locator('[data-plate]').count(), 4)
    await click('[data-plate=black]')
    await ready()
    assert.equal(await p.locator('#pp-view').inputValue(), 'black')
  }
  await select('view', 'gamut')
  await ready()

  assert.match(await run('$("#pp-summary").textContent'), /gamut/)
  await p.locator('#pf-area').selectOption('slice-top')
  await wait('Math.abs($("#pp-width").valueAsNumber-67.5)<.00001')
  await ready()

  await select('format', 'tiff')
  await p.locator('#pp-dpi').fill('140')
  const job = p.waitForEvent('download')
  await click('#pp-export')
  const out = await job
  assert.match(out.suggestedFilename(), /\.tif$/)
  const file = await out.path()
  assert.ok(file)
  await ready()
  await p.locator('#pf-area').selectOption('bleed')
  await wait('$("#pp-width").valueAsNumber>135')
  await ready()
  await select('profile', 'srgb')
  await ready()
  assert.equal(await p.locator('[data-plate]').count(), 0)
  await p
    .locator('#pp-file')
    .setInputFiles({
      name: 'invalid.icc',
      mimeType: 'application/vnd.iccprofile',
      buffer: Buffer.from('bad'),
    })
  await wait('$("#pf-msg").textContent.includes("ICC")')
  assert.equal(await p.locator('#pp-profile').inputValue(), 'srgb')
  await click('[data-pf="tab-checks"]')
  assert.equal(await p.locator('#pf-area:visible').count(), 0)
  await click('[data-pf=close]')
})
