import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { unzipSync, strFromU8 } from 'fflate'
import { inStudio } from './harness.mjs'

await inStudio(async ({ page: p, run, click, wait, temp }) => {
  const act = (a) => click('#boards [data-board="' + a + '"]')
  const launch = () => click('#boardNav [data-a=artboards]')
  await run('replaceDoc(engine.fromTemplate(engine.templates[0].id,"Mixed pages"))')
  await launch()
  await act('duplicate')
  await p.locator('#boards [data-field=name]').fill('Overview copy')
  await p.keyboard.press('Enter')
  await act('draw')
  const bounds = await p.locator('#bdOverlay').boundingBox()
  const point = (x, y) => p.mouse.move(bounds.x + x * bounds.width, bounds.y + y * bounds.height)
  await point(0.2, 0.2)
  await p.mouse.down()
  await point(0.8, 0.7)
  await p.mouse.up()
  assert.equal(await p.locator('#boards [data-field=w]').inputValue(), '720')
  await p.locator('#boards [data-field=sliceName]').fill('Overview crop')
  await p.keyboard.press('Enter')
  await act('back')
  await act('accept')
  await wait('!$("#boards")')
  assert.deepEqual(await run('[doc.artboards.length,doc.artboards[1].name,doc.slices[0].name]'), [
    2,
    'Overview copy',
    'Overview crop',
  ])
  await p.keyboard.press('Control+z')
  assert.equal(await run('doc.artboards'), undefined)
  await p.keyboard.press('Control+Shift+z')
  await wait('doc.artboards?.length===2')
  await click('[data-a=boardPrev]')
  assert.equal(await run('Artboards.active(doc)'), 'board-1')
  await launch()
  await act('delete')
  await act('remove')
  await act('close')
  assert.equal(await run('doc.artboards.length'), 2)
  await p.setViewportSize({ width: 980, height: 670 })
  await click('[data-a=boardNext]')
  await launch()
  const side = await p.locator('.bdProps').boundingBox()
  assert.ok(side.x + side.width <= 980)
  await act('close')
  await p.setViewportSize({ width: 1480, height: 960 })
  async function exportFile(format, scope) {
    await click('header [data-a=export]')
    await p.locator('#format').selectOption(format)
    if (scope) await p.locator('#pbScope').selectOption(scope)
    if (format === 'zip') await p.locator('#ratio').selectOption('1')
    const download = p.waitForEvent('download')
    await click('[data-pub=publish]')
    const file = await download
    const name = path.join(temp, file.suggestedFilename())
    await file.saveAs(name)
    await wait('!$("#publish")')
    return { name, data: await readFile(name) }
  }
  const sample = await exportFile('json')
  const serialized = JSON.parse(sample.data.toString())
  assert.equal(serialized.artboards.length, 2)
  assert.equal(serialized.slices[0].w, 720)
  const pdf = await exportFile('pdf')
  assert.equal(pdf.data.subarray(0, 5).toString(), '%PDF-')
  assert.equal(pdf.data.toString('latin1').match(/\/Type \/Page\b/g).length, 2)
  const slides = unzipSync((await exportFile('pptx')).data)
  assert.ok(slides['ppt/slides/slide2.xml'])
  assert.match(strFromU8(slides['ppt/slides/slide1.xml']), /<a:t>CAR-T cell/)
  const assets = unzipSync((await exportFile('zip', 'also')).data)
  const manifest = JSON.parse(strFromU8(assets['Contents.json']))
  assert.equal(manifest.files.length, 3)
  assert.equal(manifest.files[2].png.width, 720)
  assert.equal(manifest.files[2].png.height, 395)
  const subset = await exportFile('svg', 'slice')
  assert.match(subset.data.toString(), /width="720" height="395"/)
  const bitmap = await exportFile('png', 'slice')
  assert.equal(bitmap.data.readUInt32BE(16), 1440)
  assert.equal(bitmap.data.readUInt32BE(20), 790)
  await run('replaceDoc(engine.validate({name:"View",w:1150,h:700,things:[]}))')
  await p.locator('#open').setInputFiles(sample.name)
  await wait('doc.artboards?.length===2&&home.hidden')
  assert.deepEqual(
    await run('doc.things.map(o=>o.id)'),
    serialized.things.map((o) => o.id),
  )
  console.log(
    'PASS · Multi-artboard editing, selection, crop, undo, redo, project, PNG, SVG, PDF, PowerPoint and batch export',
  )
})
