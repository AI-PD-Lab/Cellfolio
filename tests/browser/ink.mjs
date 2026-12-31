import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run('replaceDoc(engine.validate({name:"Ink drawing",w:860,h:560,things:[]}))')
  await click('[data-a=panel-brushes]')
  await click('.ik-tabs [data-a=ink]')
  await wait('mode==="ink"&&!!$("#ikSample svg")')
  const ink = (k) => click('[data-ik="' + k + '"]')
  const field = (k) => p.locator('[data-ik-prop="' + k + '"]')
  await ink('preset:calligraphy')
  await click('details[data-ik-section="Pencil controls"] summary')
  await field('controller').selectOption('uniform')
  await click('details[data-ik-section="Pencil controls"] summary')
  const canvasPoint = async (x, y) =>
    await p.evaluate(
      ([x, y]) => {
        const b = $('#paper').getBoundingClientRect()
        return [b.x + x * scale, b.y + y * scale]
      },
      [x, y],
    )
  const stroke = async (pts) => {
    const [a, ...rest] = pts
    await p.mouse.move(...a)
    await p.mouse.down()
    for (const [x, y] of rest) await p.mouse.move(x, y, { steps: 10 })
    await p.mouse.up()
  }
  const draw = async (...pts) => stroke(await Promise.all(pts.map(([x, y]) => canvasPoint(x, y))))
  await draw([115, 200], [270, 97], [420, 216], [556, 104], [739, 224])
  assert.equal(await run('one()?.construction?.settings?.nib.kind'), 'italic')

  await ink('width')
  const dotCount = () => p.locator('#ikHandles [data-ik-width]').count()
  assert.equal(await dotCount(), 4)
  const dot = async (i) => {
    const v = await p
      .locator('#ikHandles [data-ik-width="' + i + '"]')
      .first()
      .boundingBox()
    return [v.x + v.width / 2, v.y + v.height / 2]
  }
  const a = await dot(0)
  await stroke([a, [a[0] - 24, a[1] - 30]])
  assert.ok(await run('InkStudio.current(one()).profile[0][1]>2'))
  const [x, y] = await run('InkStudio.at(InkStudio.spine(one()),.52)')
  await p.mouse.click(...(await canvasPoint(x, y)))
  assert.equal(await dotCount(), 6)

  const beforeShift = await run('InkStudio.inspect(one()).handles[1]')
  const edge = await dot(1)
  await p.keyboard.down('Shift')
  await stroke([edge, [edge[0] + 22 * beforeShift.normal[0], edge[1] + 22 * beforeShift.normal[1]]])
  await p.keyboard.up('Shift')
  const after = await run('InkStudio.inspect(one()).handles[1]')
  assert.ok(after.left > beforeShift.left + 1)
  assert.ok(Math.abs(after.right - beforeShift.right) < 0.02)
  await p.keyboard.down('Alt')
  await p.mouse.click(...(await dot(1)))
  await p.keyboard.up('Alt')
  assert.equal(await dotCount(), 4)
  await ink('nodes')
  await wait('!!$("#curveDone")')
  await p.fill('#nodeX', '95')
  await p.locator('#nodeX').blur()
  await click('#curveDone')
  assert.ok(
    await run('InkStudio.shape(one())&&Math.abs(InkStudio.spine(one()).firstSegment.point.x-95)<.1'),
  )
  await ink('save')
  await p.fill('#ikName', 'My ink')
  await ink('saveNow')
  assert.equal(await p.locator('[data-ik="preset:local0"]').first().innerText(), 'My ink')
  await ink('erase')
  await draw([420, 60], [420, 349])
  assert.equal(await run('doc.things.filter(InkStudio.shape).length'), 2)
  await click('[data-a=undo]')
  assert.equal(await run('doc.things.filter(InkStudio.shape).length'), 1)
  await ink('draw')
  await ink('preset:weave')
  await draw([150, 380], [725, 380])
  assert.equal(await run('doc.things.length'), 2)
  const before = await run('InkStudio.spine(one()).length')
  await p.keyboard.down('Alt')
  await draw([725, 380], [810, 435])
  await p.keyboard.up('Alt')
  assert.equal(await run('doc.things.length'), 2)
  assert.ok((await run('InkStudio.spine(one()).length')) > before + 70)

  await ink('exit')
  await wait('mode==="select"')
  await p.mouse.dblclick(...(await canvasPoint(150, 380)))
  await wait('!!$("#ikHandles")')
  await click('.ik-tabs [data-a=brushTool]')
  assert.equal(await run('mode'), 'strand')
})
