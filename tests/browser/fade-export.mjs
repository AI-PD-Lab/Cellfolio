import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { inStudio } from './harness.mjs'

await inStudio(async ({ page: p, run, click, wait }) => {
  const d = {
    name: 'Label visibility',
    w: 740,
    h: 480,
    things: [
      {
        kind: 'rect',
        id: 'scale',
        x: 110,
        y: 98,
        w: 494,
        h: 278,
        rot: 8,
        flipY: true,
        radius: 36,
        color: '#455ccd',
        stroke: '#27324c',
        weight: 18,
      },
    ],
  }
  const go = (k) => click('#lab [data-cmd="' + k + '"]')
  const field = (k) => p.locator('#lab [data-bind="' + k + '"]')
  await run('replaceDoc(engine.validate(' + JSON.stringify(d) + '))')
  await wait('doc.name==="Label visibility"')
  await run('setSelection(["scale"]);acts.appearance()')
  await wait('!!$("#apStack .ap-item")')
  await field('add:masks').selectOption('linear')
  await field('v.extend').check()
  await go('addLevel')
  await field('level.1.1').fill('69')
  await field('level.1.1').blur()
  await go('accept')
  await wait('!$("#lab").open')
  const original = await run('one().appearance.masks[0]')
  assert.equal(original.extend, true)
  assert.equal(original.levels[1][1], 0.69)
  await run('acts.affinity()')
  await wait('!!$("#af-write")')
  await click('#af-write')
  await wait('!!$("#aw-save") && !$("#aw-save").disabled && $("#aw-art").naturalWidth>0')
  assert.match(await p.locator('#aw-layers').textContent(), /1 editable fade/)
  const [download] = await Promise.all([p.waitForEvent('download'), click('#aw-save')])
  const file = await readFile(await download.path())
  await click('#dialog [data-a="close"]')
  await wait('!dialog.open')
  await p.setInputFiles('#open', {
    name: 'Returned.af',
    mimeType: 'application/octet-stream',
    buffer: file,
  })
  await wait('!!$("#af-art svg") && !$("#dialog .primary").disabled')
  await click('#dialog button.primary')
  await wait('!dialog.open && doc.things.some(o=>o.id!=="scale" && o.appearance?.masks?.[0]?.extend)')
  await run('setSelection([doc.things.find(o=>o.appearance?.masks?.[0]?.extend).id]);acts.appearance()')
  await wait('!!$("#apStack .ap-item")')
  await go('pick:masks:0')
  assert.equal(await field('v.extend').isChecked(), true)
  assert.equal(await field('level.1.1').inputValue(), '69')
  await field('v.extend').uncheck()
  assert.equal(await field('v.extend').isChecked(), false)
  await go('accept')
  await wait('!$("#lab").open')
  assert.equal(
    await run('doc.things.find(o=>o.appearance?.masks?.length).appearance.masks[0].extend'),
    false,
  )
  await run('acts.undo()')
  assert.equal(
    await run('doc.things.find(o=>o.appearance?.masks?.length).appearance.masks[0].extend'),
    true,
  )
})
