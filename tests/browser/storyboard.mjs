import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { engine as E, root } from '../../scripts/common.mjs'
import { inStudio } from './harness.mjs'
const source = E.author.ProjectPackage.read(
  new Uint8Array(readFileSync(join(root, 'docs/lessons/learning-curves.cfpack'))),
)
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run('replaceDoc(engine.validate(' + JSON.stringify(source) + '))')
  await run('setSelection([])')
  const model = await run('JSON.stringify(doc)')
  const key = (action) => '#storyEditor [data-st="' + action + '"]'
  const step = (i) => '#storyEditor [data-go="' + (i - 1) + '"]'
  const field = (k) => '#storyEditor [data-field="' + k + '"]'
  const enter = async (k, s) => {
    await p.fill(field(k), String(s))
    await p.locator(field(k)).press('Enter')
  }
  const choose = async (k, s) => {
    await p.selectOption(field(k), String(s))
  }
  const open = async () => {
    await run('acts.figureSteps()')
    await wait('$("#storyEditor")?.open')
    await wait('$("#stPaper svg")&&$("#stCount").textContent.includes("steps")')
  }
  await click('header [data-a=export]')
  await p.selectOption('#format', 'steps')
  assert.equal(await p.innerText('[data-pub=publish]'), 'Review steps')
  await click('[data-pub=publish]')
  await wait('$("#storyEditor")?.open')
  assert.equal(await p.innerText('#stCount'), '6 steps')
  await click(step(4))
  await wait('document.querySelectorAll("#stStrip img")[3]?.naturalWidth>0')
  const src = await p.locator(step(4) + ' img').getAttribute('src')
  await p.fill(field('name'), 'Prediction')
  await p.keyboard.press('Tab')
  assert.ok(await p.locator(field('hold')).evaluate((el) => document.activeElement === el))
  await p.fill(field('hold'), '1.65')
  await click(key('fx-rise'))
  await click(key('timing'))
  assert.ok(src?.startsWith('blob:'))
  assert.equal(await p.locator(step(4) + ' img').getAttribute('src'), src)
  await click(step(6))
  assert.equal(await p.inputValue(field('hold')), '1.65')
  const bBox = await p.locator('#stPaper').boundingBox()
  const pt = (x, y) => [bBox.x + (x / 1280) * bBox.width, bBox.y + (y / 884) * bBox.height]
  await p.mouse.move(...pt(180, 249))
  await p.mouse.down()
  await p.mouse.move(...pt(205, 272), { steps: 6 })
  await p.mouse.up()
  assert.ok(Math.abs(+(await p.inputValue(field('dx'))) - 25) <= 1)
  assert.ok(Math.abs(+(await p.inputValue(field('dy'))) - 23) <= 1)
  await enter('scale', '84')
  await enter('angle', '-12.5')
  await click(key('duplicate'))
  await click(key('earlier'))
  assert.equal(await p.innerText('#stCount'), '7 steps')
  await click(key('remove'))
  assert.equal(await p.innerText('#stCount'), '6 steps')
  await click(key('step'))
  await click(key('present'))
  await wait('!!document.fullscreenElement')
  await p.keyboard.press('ArrowRight')
  await p.keyboard.press('ArrowRight')
  assert.equal(await p.innerText('#stIndex'), '3 / 6')
  await click(key('exit'))
  await wait('!document.fullscreenElement')
  await click(key('export'))
  await choose('format', 'pptx')
  const dl = async (name) => {
    const [file] = await Promise.all([
      p.waitForEvent('download', { timeout: 26000 }),
      click(key('download')),
    ])
    const path = join(temp, name)
    await file.saveAs(path)
    assert.equal(
      readFileSync(path).subarray(0, 4).toString('hex'),
      name.endsWith('.pptx') ? '504b0304' : '89504e47',
    )
    await wait('!$("[data-st=download]").disabled')
    assert.match(await p.innerText('#stStatus'), /^Exported /)
  }
  await dl('step-browser38.pptx')
  await choose('format', 'apng')
  await enter('width', '540')
  await dl('step-browser38.apng')
  await click(key('apply'))
  await wait('!$("#storyEditor")')
  const data = await run('JSON.stringify(doc)')
  const saved = JSON.parse(data)
  assert.deepEqual(saved.things, JSON.parse(model).things)
  assert.equal(saved.storyboard[3].name, 'Prediction')
  assert.ok(saved.storyboard.every((s) => s.holdMs === 1650 && s.transition === 'rise'))
  assert.equal(saved.storyboard.at(-1).poses?.[0]?.scale, 0.84)
  await run('historyStep(false)')
  assert.equal(await run('JSON.stringify(doc)'), model)
  await run('historyStep(true)')
  assert.equal(await run('JSON.stringify(doc)'), data)
  await click('header [data-a=export]')
  await p.selectOption('#format', 'pptx')
  await click('[data-pub=steps]')
  await wait('$("#storyEditor")?.open')
  assert.equal(await p.inputValue(field('format')), 'pptx')
  await click(key('cancel'))
  await wait('!$("#storyEditor")')
  assert.equal(await run('JSON.stringify(doc)'), data)
  await p.setViewportSize({ width: 1024, height: 690 })
  await open()
  assert.equal(await run('$("#storyEditor").scrollWidth<=$("#storyEditor").clientWidth'), true)
  await click(key('clear'))
  await click(key('auto'))
  await choose('mode', 'focus')
  await choose('count', 'n3')
  await click(key('build'))
  assert.equal(await p.innerText('#stCount'), '3 steps')
  await click(key('undo'))
  await click(key('undo'))
  assert.equal(await p.innerText('#stCount'), '6 steps')
  await click(key('cancel'))
  assert.equal(await run('JSON.stringify(doc)'), data)
})
