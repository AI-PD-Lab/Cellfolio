import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  let layouts = []
  for (const width of [560, 640, 675, 720, 768, 860, 920, 980, 1100, 1111, 1152, 1210, 1255, 1376, 1480]) {
    await p.setViewportSize({ width, height: 820 })
    layouts.push(
      await run(
        '(()=>{const l=$(".doc").getBoundingClientRect(),a=$("header [data-a=redo]").getBoundingClientRect(),b=$("#findTool").getBoundingClientRect();return [innerWidth,Math.round(l.left-a.right),Math.round(b.left-l.right)]})()',
      ),
    )
  }
  for (const [width, left, right] of layouts)
    assert.ok(left >= 0 && right >= 0, JSON.stringify([width, left, right]))
  const openTools = async (q = '') => {
    await p.keyboard.press('Control+k')
    await wait('$("#toolFinder")?.open')
    await p.locator('#toolFinder input').fill(q)
  }
  const chooseTool = (id) => click('[data-tf-id="' + id + '"]')
  await click('#findTool')
  await wait('$("#toolFinder")?.open && !$(".tf-info small").textContent')

  await p.locator('#toolFinder input').fill('T cell')
  await wait('$("#tf-choice-0")?.dataset.tfId==="icon:tc"')

  await click('#tf-choice-0 [data-tf=pin]')
  await click('[data-tf=key]')
  await p.keyboard.press('v')
  await p.keyboard.press('Shift+f')
  await wait('$("#tf-choice-0 kbd")')
  await p.keyboard.press('Enter')
  await wait('sel.length===1 && one()?.key==="tc"&&!$("#toolFinder")')
  let n = await run('doc.things.length')
  await p.keyboard.press('Shift+f')
  await wait('doc.things.length===' + (n + 1))
  await openTools()
  await click('[data-tf-scope=pins]')
  assert.equal(await run('$("#tf-choice-0").dataset.tfId'), 'icon:tc')
  await click('[data-tf=remove]')
  await p.keyboard.press('Escape')
  await openTools('regression')
  await wait('$$("[data-tf-id^=\\"data:\\"]").length')

  await click('[data-tf-id^="data:"]')
  await wait('$("#lab").open&&$("#labTitle")')

  await wait('$("#labRight")?.innerText.includes("Regression prediction scores")')
  const dismiss = async () => {
    await click('#lab .lab-cancel')
    await wait('!$("#lab").open')
  }
  await dismiss()
  await openTools('lipid bilayer')
  await chooseTool('brush:bilayer')
  await wait('$("#lab").open')

  await dismiss()
  await openTools('shape:organic')
  await chooseTool('shape:organic')
  await wait('$("#lab").open')
  await dismiss()
  await run(
    '(()=>{const c=document.createElement("canvas");c.width=64;c.height=64;const ctx=c.getContext("2d");ctx.fillStyle="#957378";ctx.fillRect(0,0,64,64);const v={id:"target",x:10,y:15,w:128,h:128,kind:"image",src:c.toDataURL(),iconName:"Target"};doc.things.push(v);sel=[v.id];paint()})()',
  )
  await openTools('brightness')
  await chooseTool('effect:light')
  await wait('$("#pxPanel")?.innerText.includes("Brightness")&&$("#pxImage").naturalWidth===64')

  assert.equal(await run('doc.things.at(-1).imageLab==null'), true)
  await click('#labOverlay [type=submit]')
  await wait('$("#labOverlay").hidden')
  await click('#lab .lab-accept')
  await wait('!$("#lab").open&&one()?.imageLab?.recipe?.layers?.[0]?.effect==="light"')
  await openTools('gaussian')
  await chooseTool('image:filters.gaussian')
  await wait('$("#labRight").innerText.toLowerCase().includes("gaussian")')
})
