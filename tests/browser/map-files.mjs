import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { inStudio } from './harness.mjs'

// Big-endian YXZ columns, rows, sections. Two 3D maps with different values.
const map = Buffer.alloc(1024 + 3 * 4 * 5 * 2 * 4)
for (const [i, k] of [4, 5, 6, 2, 0, 0, 0, 5, 4, 3].entries()) map.writeInt32BE(k, 4 * i)
for (const [i, k] of [10, 16, 24, 90, 90, 90].entries()) map.writeFloatBE(k, 40 + 4 * i)
for (const [i, k] of [2, 1, 3].entries()) map.writeInt32BE(k, 64 + i * 4)
map.writeInt32BE(401, 88)
map.write('MAP ', 208)
map.writeUInt16BE(0x1111, 212)
for (let i = 0; i < 120; i++) map.writeFloatBE(i - 10, 1024 + 4 * i)

await inStudio(async ({ page: p, run, click, wait }) => {
  await run('openImageLab()')
  const step = (cmd) => click('#lab [data-cmd="' + cmd + '"]:visible')
  await wait('$("#ilBitmap").naturalWidth>0')
  await p
    .locator('#ilFile')
    .setInputFiles([{ name: 'Two volumes.ccp4', mimeType: 'application/octet-stream', buffer: map }])
  await wait('!!$(".il-map-detail")')
  assert.match(await p.locator('.il-map-detail').textContent(), /YXZ.*XYZ.*2 × 4 × 8 Å/)
  await step('downloads')
  await p.locator('#labOverlay select').first().selectOption('mrc_stack')
  const dl = p.waitForEvent('download')
  await click('.lab-pop [type=submit]')
  const file = await dl
  assert.match(file.suggestedFilename(), /volumes\.mrc$/)
  const out = await readFile(await file.path())
  assert.equal(out.readInt32LE(88), 401)
  assert.equal(out.readFloatLE(40), 10)
  assert.equal(out.readFloatLE(48), 24)
  for (let i = 0; i < 6; i++)
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < 5; x++)
        assert.equal(out.readFloatLE(1024 + 4 * (i * 20 + y * 5 + x)), i * 20 + x * 4 + y - 10)
  await wait('$("#labOverlay").hidden')
  await step('accept')
  await wait('!$("#lab").open')
  await run('openImageLab({target:doc.things.at(-1)})')
  await wait('!!$(".il-map-detail")')
  assert.match(await p.locator('.il-map-detail').textContent(), /Two volumes.ccp4/)
})
