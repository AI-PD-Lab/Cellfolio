import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  const fs = (await import('node:fs')).default
  await run('acts.new()')
  const a = (k) => click('#resourceManager [data-rm="' + k + '"]'),
    field = (k) => p.locator('#rm' + k)
  const ready = () => wait('!!$("#rmRows [data-row]")&&!!$("#rmPreview svg")')
  const done = () => wait('!$("#resourceManager")')
  const open = async (name, id) => {
    const d = JSON.parse(fs.readFileSync('examples/' + name + '.cellfolio', 'utf8'))
    await run('applyBoard(engine.validate(' + JSON.stringify(d) + '),["' + id + '"]);acts.resources()')
    await ready()
  }
  await open('linked-report', 'fragment')
  assert.equal(await field('Name').textContent(), 'Fab antibody fragment')
  await a('uses')

  await a('locate')

  await click('.rmMeta summary')
  await field('Data-author').fill('Drawing collective')
  await field('Data-source').fill('Original schematic')
  await field('Data-description').fill('A single antigen-binding fragment')
  await a('describe')
  await a('replace')
  await field('Icon').fill('T cell')
  await wait('!!$("#rmIconResults button svg")')

  await click('#rmIconResults button')
  await field('Fit').selectOption('contain')
  await a('doReplace')
  await a('apply')
  await done()
  assert.equal(await run('Artboards.items(doc).filter(o=>o.key==="ab_fab").length'), 0)
  assert.equal(await run('Artboards.items(doc).filter(o=>o.picture?.fit==="contain").length'), 2)
  await run('acts.undo()')
  await wait('Artboards.items(doc).filter(o=>o.key==="ab_fab").length===2')
  await open('cell-pair', 'stack')

  await a('sizing')
  await field('Ppi').fill('300')
  await a('resolution')
  await wait('$("#rmDetails").textContent.includes("300 ppi")')

  await a('undo')
  await a('replace')
  await field('FromLayer').selectOption({ index: 1 })
  await a('doReplace')
  await wait('$("#rmStatus").textContent.includes("Measurements")')

  await field('Detach').check()
  await a('doReplace')
  await a('apply')
  await done()
  assert.equal(await run('doc.things.find(o=>o.id==="stack").kind'), 'icon')
  await run('acts.undo()')
  await wait('!!doc.things.find(o=>o.id==="stack")?.imageLab')
  await run('acts.packageFigure()')

  const [dl] = await Promise.all([p.waitForEvent('download'), click('#rmPackage [data-rm=save]')])
  assert.ok(dl.suggestedFilename().endsWith('.cfpack'))
  const file = await dl.path(),
    buffer = fs.readFileSync(file)
  await wait('!$("#rmPackage")')
  const prior = await run('activeDraft')
  await p.locator('#open').setInputFiles({ name: 'Test.cfpack', mimeType: 'application/zip', buffer })
  await wait('activeDraft!==' + JSON.stringify(prior))
  assert.equal(await run('doc.sheets.length'), 1)
  assert.ok(await run('doc.things.find(o=>o.id==="stack").imageLab.sources[0].bytes.length>10000'))
  await p.setViewportSize({ width: 955, height: 686 })
  await run('acts.resources()')
  await ready()

  await a('cancel')
  await run('acts.new()')
  const make = async (name, color, width = 2001) => {
    const encoded = await p.evaluate(
      ({ color, width }) => {
        const c = document.createElement('canvas')
        c.width = width
        c.height = width > 1900 ? 850 : 188
        const x = c.getContext('2d')
        x.fillStyle = color
        x.fillRect(0, 0, c.width, c.height)
        return c.toDataURL('image/png').split(',')[1]
      },
      { color, width },
    )
    return { name, mimeType: 'image/png', buffer: Buffer.from(encoded, 'base64') }
  }
  await p
    .locator('#upload')
    .setInputFiles([await make('North.png', '#996bb2'), await make('South.png', '#cf7645', 274)])
  await wait('doc.things.filter(o=>o.kind==="image").length===2')
  assert.equal(await run('Preflight.header(doc.things[0].src)[0]'), 2001)
  await run('acts.resources()')
  await ready()
  await a('selectPage')
  await a('replace')
  await field('Files').setInputFiles([
    await make('South.png', '#43bcd4', 224),
    await make('North.png', '#3e2e77', 352),
  ])
  await wait('!!$("#rmMatches")&&$("#rmMatches").textContent.includes("2 of 2")')

  await a('batch')
  await a('apply')
  await done()
  assert.deepEqual(await run('doc.things.map(o=>Preflight.header(o.src)[0])'), [352, 224])
  assert.ok(await run('doc.things.every(o=>o.picture?.fit==="contain")'))
  await run('acts.undo()')
  await wait('doc.things.length===2&&Preflight.header(doc.things[0].src)[0]===2001')
})
