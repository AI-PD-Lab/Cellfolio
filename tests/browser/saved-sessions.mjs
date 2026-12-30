import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  const { pyFixture, cxFixture } = await import('../session-fixtures.mjs')
  const activity = []
  p.on('request', (req) => {
    if (
      /\/api\/(structure|live|exchange)/.test(req.url()) ||
      (!req.url().startsWith('http://127.0.0.1:') && !/^(data:|blob:)/.test(req.url()))
    )
      activity.push(req.url())
  })
  const upload = async (id, name, buffer) =>
    p.locator(id).setInputFiles({ name, buffer, mimeType: 'application/octet-stream' })
  const ready = () => wait('!!$("#ssPreview svg")&&!$("#ssStyle")?.disabled')
  const style = async () => {
    await click('#ssStyle')
    await wait('!!$("#prScene svg")')
  }
  const place = async () => {
    await click('#pr-save')
    await click('#dialog button.primary')
    await wait('!dialog.open&&one()?.trace?.drawing')
  }
  await upload('#open', 'Scene.pse', pyFixture())
  await ready()
  assert.equal(await run('$("#ssTitle").textContent'), 'Sample')
  const paths = () => run('$("#ssPreview svg").innerHTML')
  const before = await paths()
  await click('#ssView')
  await ready()
  assert.notEqual(before, await paths())
  await click('[data-ss="2"]')
  await ready()
  await p.locator('#ssChoice').selectOption('2')
  await ready()
  await click('#ssColors')
  await style()
  await place()
  assert.equal(await run('one().trace.drawing.model'), 2)
  assert.equal(await run('one().trace.drawing.chains[0].xyz.length'), 12)
  assert.equal(await run('one().trace.view.chains[0].color'), '#17337f')
  assert.equal(await run('one().iconName'), 'Section')
  assert.ok(!(await run('JSON.stringify(doc).includes("Sensitive")')))
  await p.setViewportSize({ width: 980, height: 680 })
  await run('acts.proteinIcon()')
  await upload('#pdbFile', 'View.cxs', cxFixture({ lz4: true, name: 'Drawing <no tags>' }))
  await ready()
  assert.equal(await run('$("#ssTitle").textContent'), 'Drawing <no tags>')
  assert.equal(await run('$("#ssTitle").childElementCount'), 0)
  assert.ok(
    await run('dialog.scrollWidth<=dialog.clientWidth+1&&dialog.scrollHeight<=dialog.clientHeight+1'),
  )
  await style()
  await place()
  assert.equal(await run('one().trace.drawing.chains[0].secondary'), 'HHHHEEEE')
  await run('acts.editProtein()')
  await wait('!!$("#prScene svg")')
  await click('[data-pr="style:ribbon"]')
  await click('#dialog button.primary')
  await wait('!dialog.open&&one()?.trace?.view?.style==="ribbon"')
  await upload('#open', 'Incomplete.pse', Buffer.from('No drawing'))
  await wait('!!$("#ssMessage.ss-error")')
  assert.equal(await run('$("#ssStyle").disabled'), true)
  await click('#ssBack')
  await wait('!!$("#prLibrary")')
  await upload('#pdbFile', 'Another.pze', pyFixture({ gzip: true }))
  await ready()
  await click('#dialog [data-a="close"]')
  await wait('!dialog.open')
  assert.deepEqual(activity, [])
})
