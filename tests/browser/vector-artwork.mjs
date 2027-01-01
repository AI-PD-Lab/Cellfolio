import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'
import { engine as E } from '../../scripts/common.mjs'
await inStudio(async ({ page: p, run, click, wait }) => {
  const model = await E.readExample('volume-views')
  const { data } = await E.writeAffinity(model)
  await p.setViewportSize({ width: 1410, height: 940 })
  await p
    .locator('#open')
    .setInputFiles({ name: 'Volume views.af', mimeType: 'application/octet-stream', buffer: data })
  await wait('$("#af-art svg") && !$("#dialog .primary").disabled')
  assert.match(await run('$("#af-count").textContent'), /vector layer/)

  await p.locator('#af-curves').selectOption('layers')
  await wait('$("#dialog .primary").disabled')
  await p.locator('#af-curves').selectOption('parts')
  await wait('!$("#dialog .primary").disabled && !!$("#af-art svg")')
  await click('#dialog button.primary')
  await wait('!dialog.open && doc.things.some(o=>o.vector?.paths)')

  await run('setSelection([doc.things.find(o=>o.vector?.paths?.length===558).id])')
  await click('[data-a="parts"]')
  await wait('!!$("#peList")')

  await click('#dialog [data-a="close"]')
  await click('[data-a="expandArtwork"]')
  await wait('!!$("#va-preview svg")')

  await p.locator('#va-pick').selectOption('range')
  await p.locator('#va-first').fill('12')
  await p.locator('#va-last').fill('25')

  await click('.va-footer .primary')
  await wait('!dialog.open')

  assert.equal(await run('sel.length'), 14)
  await run('acts.combineArtwork()')
  await wait('!!$("#va-preview svg")')
  await p.locator('#va-name').fill('Selected segments')

  await click('.va-footer .primary')
  await wait('!dialog.open')
  assert.equal(await run('one().vector.paths.length'), 14)
  await run('acts.undo()')
  assert.equal(await run('doc.things.length'), 39)

  await p.setViewportSize({ width: 415, height: 820 })
  await run(
    'setSelection([doc.things.filter(o=>o.vector?.paths?.length>500).at(-1).id]);acts.expandArtwork()',
  )
  await wait('!!$("#va-preview svg")')
  assert.ok(await run('dialog.scrollWidth<=dialog.clientWidth+1'))
  await p.locator('#va-pick').selectOption('range')
  await p.locator('#va-first').fill('37')
  await p.locator('#va-last').fill('8')
  assert.ok(await p.locator('.va-footer .primary').isDisabled())
  await click('#dialog [data-a="close"]')
  const svg = await run(`(async()=>{
   let pieces=''
   for(let i=0;i<1760;i++)pieces+='<rect x="'+(10+i%40*9)+'" y="'+(10+Math.floor(i/40)*9)+'" width="7" height="7" fill="#6948bc"/>'
   const {project,notes}=await importLayeredSVG('<svg width="400" height="450" xmlns="http://www.w3.org/2000/svg"><g data-name="Rows">'+pieces+'</g></svg>','Rows.svg')
   const o=project.things[0];return [project.things.length,o.vector?.paths?.length,notes.join(' ')]
 })()`)
  assert.equal(svg[0], 1)
  assert.equal(svg[1], 1760)
  assert.match(svg[2], /editable parts/)
  console.log('✓ Dense .af and SVG import, part ranges, native curves, reassembly, undo and compact layout')
})
