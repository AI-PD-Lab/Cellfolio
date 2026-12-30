import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await p.setViewportSize({ width: 1360, height: 840 })
  const dispatch = (event, data = {}, selector = 'body') =>
    p.evaluate(
      ({ event, data, selector }) => {
        const t = new DataTransfer()
        for (const [k, v] of Object.entries(data)) t.setData(k, v)
        const target = document.querySelector(selector)
        const prevented = !target.dispatchEvent(
          new ClipboardEvent(event, { clipboardData: t, bubbles: true, cancelable: true }),
        )
        return { prevented, data: Object.fromEntries(t.types.map((k) => [k, t.getData(k)])) }
      },
      { event, data, selector },
    )
  const paste = async (text, s) => dispatch('paste', { 'text/plain': text }, s)
  const baseline = await run('doc.things.length'),
    sheets = await run('doc.sheets?.length||0')
  await paste(
    'Visit\tTime (min)\tControl\tTreatment\nV01\t0\t0.20\t0.11\nV02\t10\t0.35\t0.42\nV03\t30\t0.57\t0.68\nV04\t45\t0.49\t0.89\nV05\t60\t0.52\t0.93',
  )
  await wait('$("#pd-table")&&!$("#pd-table").disabled')

  assert.equal(await run('!!$("[data-pd=plate_map]")'), false)
  const fit = () =>
    run(
      '(()=>{const q=$("#pd-choices").getBoundingClientRect(),r=$("#dialog").getBoundingClientRect();return q.left>=r.left && q.right<=r.right && $("#dialog").scrollWidth<=$("#dialog").clientWidth+1&&[...$("#pd-choices").children].every(b=>b.scrollHeight<=b.clientHeight+1)})()',
    )
  assert.equal(await fit(), true)
  await p.setViewportSize({ width: 585, height: 790 })

  assert.equal(await fit(), true)
  await p.setViewportSize({ width: 1360, height: 840 })
  assert.equal((await paste('Not here', '#pd-name')).prevented, false)
  await p.locator('#pd-name').fill('Study')
  await click('#pd-table')
  await wait('!!one()?.table?.link')
  assert.equal(await run('doc.sheets.at(-1).name'), 'Study')
  assert.equal(await run('one().table.rows[0][2]'), 'Control')
  const c = await dispatch('copy')
  assert.ok(c.data['application/x-cellfolio-selection'])
  assert.ok(c.data['text/plain'].startsWith('Visit\t'))
  await dispatch('paste', c.data)
  assert.equal(await run('doc.things.length'), baseline + 2)
  await run('acts.undo()')
  await paste('Another label')
  await wait('one()?.text==="Another label"')
  const textcopy = await dispatch('cut')
  assert.equal(textcopy.data['text/plain'], 'Another label')
  assert.equal(await run('doc.things.length'), baseline + 1)
  await dispatch('paste', {
    'text/html': textcopy.data['text/html'],
    'text/plain': textcopy.data['text/plain'],
  })
  assert.equal(await run('one().text'), 'Another label')
  await run('acts.undo()')
  await paste('Group;Time;Intensity\nA;0;0,2\nA;1;0,36\nA;2;0,59\nB;3;0,2\nB;4;0,13')
  await wait('!!$("[data-pd=long_groups]")')

  assert.equal(await run('$("#pd-preview tbody tr").children[3].textContent'), '0.2')
  await click('[data-pd=xy]')
  await wait(
    '$("#dlPreview svg")&&!$("#lab .lab-accept").disabled && !$("#dlPreview").classList.contains("is-pending")',
  )

  await click('#lab .lab-accept')
  await wait('!$("#lab").open&&!!one()?.chart')
  assert.deepEqual(await run('one().chart.link.options.columns'), [1, 2])
  await run('acts.pasteData()')
  await p.locator('#pd-input').fill('A\tB\nC\tD')
  await p.locator('#pd-header').selectOption('no')
  await click('#pd-sheet')
  await wait('!$("#dialog").open')
  assert.equal(await run('doc.sheets.length'), sheets + 3)
  assert.equal(await run('doc.sheets.at(-1).rows.length'), 2)
  await run('acts.undo()')
  assert.equal(await run('doc.sheets.length'), sheets + 2)
  await paste('Name\t<img onerror="x()" src="x">\nA\t0.6')
  assert.equal(await run('$("#pd-preview").querySelectorAll("img").length'), 0)
  await p.keyboard.press('Escape')
  await paste(
    '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="35" height="55" x="30" y="12" fill="#222222"/></svg>',
  )
  await wait('!!$("#vectorTarget")')
  await p.keyboard.press('Escape')
})
