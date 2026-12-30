import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run('DesktopExchange.enabled=true')
  const logs = []
  await p.route('**/api/exchange', async (route) => {
    const params = route.request().postDataJSON()
    logs.push(params)
    const { action } = params
    let json = {}
    if (action === 'info')
      json = {
        apps: ['lumen', 'fiji', 'photo', 'prism'].map((key, i) => ({
          key,
          label: ['Lumen', 'Fiji', 'Affinity Photo', 'GraphPad Prism'][i],
          installed: true,
        })),
        live: true,
        copies: [
          { app: 'fiji', name: 'A stack.tif', ticket: 'A' },
          { app: 'prism', name: 'Simulated.pzfx', ticket: 'B' },
        ],
      }
    else if (action === 'send') json = { name: 'Sent.' }
    else if (action === 'list')
      json = { images: [{ image: '42', name: 'Open in Lumen', shape: { x: 400, y: 300 } }] }
    else if (action === 'receive' && params.image)
      json = {
        name: 'Synthetic.png',
        bytes: await run(
          '(async()=>{const r=await LabUI.request("image",{sources:[{sample:"spots"}],export:"png"});return r.preview.split(",")[1]})()',
        ),
      }
    else if (action === 'receive' && params.ticket === 'B')
      json = {
        name: 'Simulated.pzfx',
        bytes: Buffer.from(
          '<GraphPadPrismFile><Table ID="T"><Title>Growth</Title><YColumn><Title>A</Title><Subcolumn><d>8</d><d>12</d><d>9</d></Subcolumn></YColumn></Table></GraphPadPrismFile>',
        ).toString('base64'),
      }
    await route.fulfill({ json })
  })
  const cmd = (k) => click('#lab [data-cmd="' + k + '"]:visible'),
    submit = () => click('#labOverlay [type=submit]'),
    closed = () => wait('$("#labOverlay").hidden')
  await run('acts.imageLab()')
  await wait('!$("#lab .lab-accept").disabled && $("#ilBitmap").naturalWidth>0')
  assert.equal(await p.locator('#labToolbar [data-cmd=exchange]').count(), 0)
  await cmd('downloads')
  assert.equal(logs.length, 0)
  await cmd('exchange')
  await p.waitForSelector('.cx-app')
  assert.ok(await run('document.querySelector(".cx-app input").offsetWidth<=17'))
  await click('.cx-app input[value=fiji]')
  await submit()
  await closed()
  assert.deepEqual([logs.at(-1).app, logs.at(-1).format], ['fiji', 'imagej'])
  await cmd('downloads')
  await cmd('exchange')
  await click('.cx-mode[value="1"]')
  await p.waitForSelector('[data-bind=cxPlace]')

  await submit()
  await closed()
  assert.equal(logs.at(-1).image, '42')
  await cmd('accept')
  await wait('!$("#lab").open')
  assert.equal(await run('one().imageLab.sources[0].name'), 'Synthetic.png')
  await run('acts.dataLab()')
  await p.waitForSelector('#dlPreview>svg')
  assert.equal(await p.locator('#labToolbar [data-cmd=prism]').count(), 0)
  const before = logs.length
  await cmd('exportData')
  assert.equal(before, logs.length)
  await cmd('prism')
  await submit()
  await p.waitForSelector('#wbDesign')

  await submit()
  await closed()
  assert.equal(logs.at(-1).app, 'prism')
  assert.ok(logs.at(-1).tables[0].rows.length)
  await cmd('exportData')
  await cmd('prism')
  await click('.cx-mode[value="1"]')
  await submit()
  await p.waitForSelector('#wbToggle')
  assert.equal(logs.at(-1).ticket, 'B')
  await submit()
})
