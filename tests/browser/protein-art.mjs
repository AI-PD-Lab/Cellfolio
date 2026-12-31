import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  const fixture = (n = 135) => {
    const body = []
    for (const m of [1, 2])
      for (const chain of ['blue', 'red'])
        for (let j = 0; j < n; j++) {
          const t = (j / n) * Math.PI * 2,
            r = 14 + 6 * Math.cos(3 * t),
            offset = chain === 'blue' ? 0 : Math.PI
          const x = m * r * Math.cos(t * 2 + offset) + (offset ? 12 : -12),
            y = r * Math.sin(t * 2 + offset),
            z = 5 * Math.sin(3 * t) + 6 * Math.sin(t + offset)
          body.push(
            ['ATOM', "'CA'", chain, 1 + j, '.', x.toFixed(3), y.toFixed(3), z.toFixed(3), m].join(' '),
          )
        }
    return (
      'data_knot\n_test.title\n;short example\nloop_ not real\n;\nloop_\n' +
      [
        'group_PDB',
        'label_atom_id',
        'auth_asym_id',
        'auth_seq_id',
        'label_alt_id',
        'Cartn_x',
        'Cartn_y',
        'Cartn_z',
        'pdbx_PDB_model_num',
      ]
        .map((t) => '_atom_site.' + t)
        .join('\n') +
      '\n' +
      body.join('\n') +
      '\n#\n'
    )
  }
  await p.setViewportSize({ width: 1370, height: 890 })
  await run('acts.proteinIcon()')
  await p
    .locator('#pdbFile')
    .setInputFiles({
      name: 'Interlocked ribbons.cif',
      mimeType: 'chemical/x-cif',
      buffer: Buffer.from(fixture()),
    })
  await wait('!!$("#prScene svg")')
  const act = (k) => click('[data-pr="' + k + '"]')
  const field = (k) => p.locator('[data-pr-field="' + k + '"]')
  const apply = async () => {
    await click('.prEnd button.primary')
    await wait('!$("#dialog").open')
  }

  await act('tab:chains')
  await field('model').selectOption('2')
  await act('only:0')
  assert.ok((await run('$("#prSummary").textContent')).includes('135'))
  await act('all')
  await field('color:1').fill('#36a295')
  await field('width:0').fill('1.45')
  await act('style:band')

  await act('tab:turn')
  const b = await p.locator('#prScene').boundingBox()
  await p.mouse.move(b.x + 120, b.y + 100)
  await p.mouse.down()
  await p.mouse.move(b.x + 201, b.y + 182, { steps: 10 })
  await p.mouse.up()
  await act('style:tube')

  assert.ok(+(await field('pitch').inputValue()) > 30)
  await apply()
  await wait('!!one()?.trace?.drawing')
  assert.equal(await run('one().trace.drawing.model'), 2)
  assert.equal(await run('one().trace.view.chains.find(c=>c.key==="red").color'), '#36a295')
  assert.equal(await run('one().trace.view.chains.find(c=>c.key==="blue").size'), 1.45)

  await p.waitForSelector('#options [data-a=editProtein]')
  const proteinId = await run('one().id')
  await p.locator('#paper .obj[data-id="' + proteinId + '"] > .hit').dblclick()
  await act('style:beads')
  await act('tab:turn')
  await act('angle:Top')
  await apply()
  assert.equal(await run('one().trace.view.pitch'), 90)
  assert.equal(await run('one().trace.view.style'), 'beads')
  const prev = await run('one().id')
  await run('acts.fixProtein()')
  assert.equal(await run('!!one().trace.drawing'), false)
  await run('acts.undo()')
  await run('setSelection([' + JSON.stringify(prev) + '])')
  assert.equal(await run('one().trace.view.style'), 'beads')
  await run('acts.editProtein()')
  await act('tab:chains')
  await act('only:0')
  await p.locator('#pr-retain').uncheck()
  await apply()
  assert.equal(await run('!!one().trace.drawing'), false)
  assert.equal(await run('one().trace.segments.length'), 134)
  const cached = await run('personalStore("getAll").then(v=>v.find(o=>o.name==="Interlocked ribbons"))')
  assert.equal(cached.editable.trace.drawing.model, 2)
  await run('placePersonal(' + JSON.stringify(cached) + ')')
  assert.equal(await run('one().trace.view.style'), 'tube')
  await run('personalStore("delete",' + JSON.stringify(cached.id) + ')')
})
