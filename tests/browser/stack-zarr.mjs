import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
import { archive, imageStore, point } from '../zarr-fixture.mjs'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

await inStudio(async ({ page: p, run, click, wait, temp }) => {
  const ready = () => wait('!!$("#swPlane")&&!$("#swPlane").hidden&&!$("#swViewMessage").textContent')
  const field = (k, i) => p.locator('[data-sw-axis="' + k + '"][data-sw-index="' + i + '"]')
  const entries = imageStore()
  const root = path.join(temp, 'Light.ome.zarr')
  for (const [key, bytes] of Object.entries(entries)) {
    const target = path.join(root, key)
    await mkdir(path.dirname(target), { recursive: true })
    await writeFile(target, bytes)
  }
  await run('openImageLab()')
  await wait('$("#ilBitmap").naturalWidth>0')
  await p.setInputFiles('#ilStore', root)
  await ready()
  assert.match(await p.locator('.sw-mast').innerText(), /OME-Zarr/)
  assert.equal(await p.locator('#swChannelName').textContent(), 'Interior')
  await p.locator('[data-sw-position="c"]').fill('2')
  await p.locator('[data-sw-position="c"]').blur()
  await ready()
  assert.equal(await p.locator('#swChannelName').textContent(), 'Contour')
  await p.locator('#swTint').selectOption('mix')
  await ready()
  assert.match(await p.locator('#swValues').textContent(), /2 of 2 channels/)
  assert.equal(await p.locator('[data-sw-position="c"]').isDisabled(), true)
  assert.deepEqual(await p.locator('.sw-channel').allTextContents(), ['Interior', 'Contour'])
  await p.locator('#swTint').selectOption('gray')
  await ready()
  assert.match(await p.locator('#swValues').textContent(), /Preview range/)
  await field('z', 0).fill('3')
  await field('z', 0).blur()
  await p.locator('#swLevel').selectOption('1')
  await ready()
  assert.equal(await field('z', 0).inputValue(), '2')
  assert.equal(await field('z', 1).inputValue(), '2')
  await p.locator('#swLevel').selectOption('0')
  await ready()
  assert.equal(await field('z', 0).inputValue(), '3')
  await click('#labOverlay [data-cmd=dismiss]')
  await p.setInputFiles('#ilFile', {
    name: 'Light.ome.zarr.zip',
    mimeType: 'application/zip',
    buffer: archive(entries),
  })
  await ready()
  await p.locator('#swLevel').selectOption('1')
  await ready()
  for (const [k, i, v] of [
    ['x', 0, 4],
    ['x', 2, 3],
    ['y', 0, 6],
    ['z', 1, 1],
    ['c', 0, 2],
    ['t', 1, 2],
  ])
    await field(k, i).fill(String(v))
  await field('t', 1).blur()
  await ready()
  await click('.lab-pop [type=submit]')
  await wait('!!$(".il-range-detail")')
  const details = await p.locator('.il-range-detail').textContent()
  assert.match(details, /OME-Zarr/)
  assert.match(details, /TCZYX/)
  assert.match(details, /Gzip/)
  await click('#lab [data-cmd="accept"]:visible')
  await wait('!$("#lab").open')
  const src = await run('doc.things.at(-1).imageLab.sources[0]')
  assert.equal(src.raw.window.format, 'OME-Zarr')
  assert.deepEqual(src.raw.window.names, ['Contour'])
  assert.deepEqual(src.raw.window.fullSize, { x: 30, y: 22, z: 4 })
  assert.equal(src.raw.window.level, 1)
  assert.equal(src.raw.window.calibration.pixel_depth, 3)
  assert.ok(Math.abs(src.raw.window.calibration.pixel_width - 0.9) < 1e-8)
  const pixels = Buffer.from(src.bytes, 'base64')
  const values = []
  for (let t = 0; t < 2; t++)
    for (let y = 5; y < 11; y++) for (let x = 3; x < 15; x += 3) values.push(point(t, 1, 0, y, x, 1))
  assert.deepEqual(
    Array.from({ length: pixels.length / 2 }, (_, i) => pixels.readUInt16LE(i * 2)),
    values,
  )
  await run('openImageLab({target:doc.things.at(-1)})')
  await wait('!!$(".il-range-detail")')
  assert.equal(await p.locator('.il-range-detail').textContent(), details)
})
