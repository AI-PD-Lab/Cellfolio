import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  let disk = await run('JSON.stringify({...doc,name:"Open project"})'),
    events = [],
    identity = 'file1',
    conflict = false,
    version = 0,
    queued = []
  await p.route('**/api/documents', async (route) => {
    const req = route.request(),
      h = req.headers(),
      act = h['x-cellfolio-document'],
      key = h['x-cellfolio-key']
    events.push([act, key])
    const headers = {
      'x-cellfolio-key': identity,
      'x-cellfolio-name': 'Figures%20%CE%B1.cellfolio',
      'content-type': 'application/octet-stream',
    }
    if (act === 'pending' && queued.length) return route.fulfill({ body: queued.shift(), headers })
    if (act === 'open') return route.fulfill({ body: disk, headers })
    if (act === 'save') {
      if (conflict && key)
        return route.fulfill({ status: 409, json: { error: 'The file changed on disk.' } })
      if (!key) identity = 'saved' + ++version
      disk = req.postData()
      return route.fulfill({
        json: { key: identity, name: key ? 'Figures α.cellfolio' : 'New copy.cellfolio' },
      })
    }
    return route.fulfill({ status: 204 })
  })
  await run('NativeFiles.enabled=true; NativeFiles.start()')
  await p.waitForTimeout(170)
  await run('acts.open()')
  await wait('!$("#diskFile").hidden&&doc.name==="Open project"')
  assert.equal(await run('$("#diskFile").textContent'), 'File saved')
  assert.equal(await run('document.title'), 'Figures α.cellfolio · Cellfolio')
  await run('change(()=>doc.name="Edited")')
  assert.equal(JSON.parse(disk).name, 'Open project')
  assert.equal(await run('JSON.parse(localStorage.cellfolio_v1).name'), 'Edited')
  assert.equal(await run('$("#diskFile").textContent'), 'Save file')
  await click('#file')

  await click('#popup [data-a=showFile]')
  await p.waitForTimeout(170)
  assert.deepEqual(events.at(-1), ['show', 'file1'])
  await click('#diskFile')
  await wait('!NativeFiles.link()?.dirty')
  assert.deepEqual(events.at(-1), ['save', 'file1'])
  assert.equal(JSON.parse(disk).name, 'Edited')
  await run('change(()=>doc.name="Other version")')
  conflict = true
  await run('acts.project()')
  await wait('dialog.open')
  assert.equal(JSON.parse(disk).name, 'Edited')

  await click('#dialog button.primary')
  await wait('NativeFiles.link()?.key==="saved1"')
  assert.equal(JSON.parse(disk).name, 'Other version')
  await run('acts.new()')
  assert.equal(await run('$("#diskFile").hidden'), true)
  assert.equal(await run('!!NativeFiles.link()'), false)
  queued.push(JSON.stringify({ ...JSON.parse(disk), name: 'Opened from desktop' }))
  await run('modal("Test wait", "Close me");NativeFiles.wake()')
  assert.notEqual(await run('doc.name'), 'Opened from desktop')
  await run('dialog.close()')
  await wait('doc.name==="Opened from desktop"')
  assert.equal(await run('NativeFiles.link()?.key'), 'saved1')
  const opening = await run('activeDraft')
  await run('change(()=>doc.name="Version on disk pending")')
  await wait('$("#diskFile").classList.contains("needsSave")')
  await run('acts.new()')
  const blank = await run('activeDraft')
  await click('.ft-tab[data-tab="' + opening + '"] .ft-close')
  await wait('dialog.open&&!!$("#ftKeep")')
  await click('#ftKeep')
  await p.waitForFunction((k) => !NativeFiles.link(k), opening)
  assert.equal(await run('activeDraft'), blank)
  assert.equal(
    await run('(async()=> (await draftRead("' + opening + '")).name)()'),
    'Version on disk pending',
  )
  assert.equal(JSON.parse(disk).name, 'Other version')
  conflict = false
  await run('acts.open()')
  await run('change(()=>doc.name="File confirmed")')
  await click('.ft-active .ft-close')
  await wait('dialog.open&&!!$("#ftKeep")')
  await click('#dialog button.primary')
  await p.waitForFunction((k) => activeDraft === k, blank)
  assert.equal(JSON.parse(disk).name, 'File confirmed')
  await run('change(()=>doc.name="Unpublished entry")')
  await run('acts.new()')
  await run('manageFigure({source:"Draft",id:"' + blank + '"},"rename","Changed from dashboard")')
  await p.waitForFunction(() => $$('.ft-name').some((t) => t.textContent === 'Changed from dashboard'))
  await run('manageFigure({source:"Draft",id:"' + blank + '"},"trash")')
  await p.waitForFunction(() => !$$('.ft-name').some((t) => t.textContent === 'Changed from dashboard'))
  assert.equal(
    await run('(async()=> !!(await draftRead()).find(x=>x.id==="' + blank + '"&&x.trashedAt))()'),
    true,
  )
})
