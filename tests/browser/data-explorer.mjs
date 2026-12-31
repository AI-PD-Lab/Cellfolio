import assert from 'node:assert/strict'
import { inStudio } from './harness.mjs'

await inStudio(async ({ page: p, run, click, wait }) => {
  const prefix = '#graphExplorer '
  const button = (k) => prefix + '[data-ge="' + k + '"]',
    field = (k) => prefix + '[data-f="' + k + '"]'
  const go = (k) => click(button(k))
  const choose = (k, v) => p.selectOption(field(k), String(v))
  const check = (k) => p.check(field(k))
  const ready = async () => {
    await wait('$("#graphExplorer")?.open&&$("#graphExplorer [data-ge=place]")?.disabled===false')
  }
  const open = async () => {
    await run('acts.exploreData()')
    await wait('$("#graphExplorer")?.open')
  }
  const closed = () => wait('!$("#graphExplorer")')
  const baseline = await run('JSON.stringify(doc)')
  await run('openPanel("graphs")')
  await click('[data-a=exploreData]')
  await ready()
  await wait(
    'Array.from(document.querySelectorAll(".geCard .geImage")).every(b=>b.querySelector("img")?.naturalWidth>0)',
  )
  assert.match(await p.locator('#geStats').textContent(), /Simulated/)
  assert.equal(await p.locator('.geChip').count(), 4)
  assert.equal(await run('JSON.stringify(doc)'), baseline)
  await go('clear')
  assert.ok(await p.isDisabled(button('place')))
  await click('[data-id=density] .geToggle')
  await click('[data-id=boxes] .geToggle')
  await click('[data-id=groups] .geZoom')
  await go('choose')
  await go('shrink')
  await click('[data-id=boxes] [data-ge=left]')
  assert.deepEqual(await p.locator('.geChip').evaluateAll((nodes) => nodes.map((el) => el.dataset.id)), [
    'boxes',
    'density',
    'groups',
  ])
  await go('layout')
  await choose('columns', 2)
  await choose('preset', 'ink')
  await choose('labels', 'numbers')
  await check('animate')
  await check('slices')
  await wait('$("#gePage img")?.naturalWidth>0')
  await go('place')
  await closed()
  assert.equal(await run('doc.sheets.length'), 1)
  assert.equal(await run('doc.storyboard.length'), 3)
  assert.equal(await run('doc.slices.length'), 3)
  assert.equal(await run('doc.panelLayout.settings.columns'), 2)
  assert.equal(await run('doc.panelLayout.settings.labels'), 'numbers')
  assert.deepEqual(await run('doc.things.filter(o=>o.chart).map(o=>o.chart.link.method)'), [
    'grouped_values',
    'long_groups',
    'grouped_values',
  ])
  await run('acts.undo()')
  assert.equal(await run('JSON.stringify(doc)'), baseline)
  await open()
  await go('paste')
  await p.fill(
    '#geText',
    'Subject;Before;After;Check\n1;1,5;2,1;3\n2;4,5;5,2;<img onerror=alert()>\n3;2,1;1,8;\n4;0;0,2;4',
  )
  await choose('decimal', 'comma')
  await choose('delimiter', 'semicolon')
  await p.fill(field('name'), 'Responses')
  await go('read')
  await go('sheet')
  assert.match(await p.locator('.geSummary').innerText(), /Text in rows 2/)
  assert.equal(await p.locator('.geTable img').count(), 0)
  assert.equal(await p.locator('.geRows tbody td').nth(2).innerText(), '1.5')
  await choose('x', '')
  await p.check('[data-response="1"]')
  await check('paired')
  await go('views')
  await ready()
  await go('clear')
  await click('[data-id=paired] .geToggle')
  await click('[data-id=summary] .geToggle')
  await ready()
  await go('place')
  await closed()
  assert.equal(await run('doc.sheets[0].name'), 'Responses')
  assert.equal(await run('doc.things.filter(o=>o.chart?.link?.sheet===doc.sheets[0].id).length'), 2)
  assert.equal(await run('!!doc.storyboard'), false)
  const before = await run('JSON.stringify(doc)')
  await open()
  await ready()
  assert.match(await p.locator('.geStatus').innerText(), /New artboard/)
  await run('doc.sheets[0].rows[0][2]="0.4"')
  await go('place')
  assert.match(await p.locator('.geError.geStatus').innerText(), /changed/)
  await go('close')
  await closed()
  await run('doc.sheets[0].rows[0][2]="2.1"')
  assert.equal(await run('JSON.stringify(doc)'), before)
  await open()
  const xml =
    '<GraphPadPrismFile><Table ID="T"><Title>Growth</Title><YColumn><Title>A</Title><Subcolumn><d>8</d><d>12</d><d>9</d></Subcolumn></YColumn></Table><Table ID="S"><Title>Delay</Title><YColumn><Title>PT</Title><Subcolumn><d>2</d><d>3</d><d>9</d></Subcolumn></YColumn></Table></GraphPadPrismFile>'
  await p.setInputFiles('#geFile', {
    name: 'My results.pzfx',
    mimeType: 'application/xml',
    buffer: Buffer.from(xml),
  })
  await choose('import', 1)
  await wait(
    '!$("#graphExplorer [data-ge=import]")?.disabled && $("#geInputCheck").innerText.includes("PT")',
  )
  await go('import')
  await ready()
  await p.setViewportSize({ width: 840, height: 685 })
  await go('layout')
  await wait('$("#gePage img")?.naturalWidth>0')
  assert.equal(await p.locator(field('destination') + ' option').count(), 1)
  assert.ok(await run('$("#graphExplorer").scrollWidth<=$("#graphExplorer").clientWidth'))
  await go('place')
  await closed()
  assert.equal(await run('doc.sheets.length'), 2)
  assert.match(await run('doc.sheets[1].name'), /Delay/)
  assert.equal(await run('Artboards.list(doc).length'), 2)
  await run('acts.undo()')
  assert.equal(await run('JSON.stringify(doc)'), before)
  await open()
  await p.setInputFiles('#geFile', {
    name: 'local.tsv',
    mimeType: 'text/plain',
    buffer: Buffer.from('x\ty\n1\t5\n2\t8\n3\t7\n'),
  })
  await go('read')
  await ready()
  await go('close')
  await closed()
  assert.equal(await run('JSON.stringify(doc)'), before)
  console.log(
    'Compared local graphs, roles, matched rows, linked pages, workbook import, stale data and undo.',
  )
})
