import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { inStudio } from './harness.mjs'

await inStudio(async ({ page: p, run, click, wait }) => {
  const events = []
  p.on('request', (req) => {
    if (!req.url().endsWith('/api/science') || req.method() !== 'POST') return
    const action = req.postDataJSON()
    if (action.action === 'stack_tiles') events.push(action.input.codec)
  })
  const file = fileURLToPath(new URL('../fixtures/tiles/field.tif', import.meta.url))
  const ready = () => wait('!!$("#swPlane")&&!$("#swPlane").hidden&&!$("#swViewMessage").textContent')
  const field = (axis, index) => p.locator('[data-sw-axis="' + axis + '"][data-sw-index="' + index + '"]')
  await run('openImageLab()')
  await wait('$("#ilBitmap").naturalWidth>0')
  await p.setInputFiles('#ilRangeFile', file)
  await ready()
  await p.locator('[data-sw-position="z"]').fill('1')
  await ready()
  const notes = () => p.locator('.sw-notes').textContent()
  assert.match(await notes(), /JPEG can use lossy/)
  await p.locator('#swLevel').selectOption('1')
  await ready()
  assert.match(await notes(), /WebP can use lossy/)
  assert.doesNotMatch(await notes(), /JPEG/)
  for (const [k, i, v] of [
    ['x', 0, 4],
    ['x', 2, 3],
    ['y', 0, 6],
    ['z', 1, 3],
  ])
    await field(k, i).fill(String(v))
  await field('z', 1).blur()
  await ready()
  await click('.lab-pop [type=submit]')
  await wait('!!$(".il-range-detail")')
  assert.match(await p.locator('.il-range-detail').textContent(), /WebP, Zstandard, LZMA/)
  assert.ok(
    [7, 34712, 50001, 50000, 34925].every((c) => events.includes(c)),
    JSON.stringify(events),
  )
  await click('#lab [data-cmd="accept"]:visible')
  await wait('!$("#lab").open')
  const src = await run('doc.things.at(-1).imageLab.sources[0]')
  assert.deepEqual(src.raw.window.codecs, ['WebP', 'Zstandard', 'LZMA'])
  assert.deepEqual(src.raw.window.ranges.x, [3, 32, 3])
  assert.equal(src.raw.window.level, 1)
  const data = Buffer.from(src.bytes, 'base64')
  assert.equal(data.length, 10 * 24 * 3 * 3)
  assert.equal(data[0], 18)
  assert.equal(data.at(-1), 60 + 112 + 2)
  await run('openImageLab({target:doc.things.at(-1)})')
  await wait('!!$(".il-range-detail")')
  assert.match(await p.locator('.il-range-detail').textContent(), /WebP, Zstandard, LZMA/)
})
