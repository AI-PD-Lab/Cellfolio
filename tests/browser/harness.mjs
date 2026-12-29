// Optional desktop-sized browser checks. Run with playwright-core and Chrome
// installed. No user's project folder, browser profile or assistant is opened.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const { chromium } = createRequire(import.meta.url)('playwright-core')
const cwd = fileURLToPath(new URL('../..', import.meta.url))
export async function inStudio(callback) {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'cellfolio-ui-'))
  const port = Number(process.env.CELLFOLIO_TEST_PORT) || 41730
  const server = spawn(process.execPath, ['scripts/local.mjs'], {
    cwd,
    env: { ...process.env, PORT: String(port), CELLFOLIO_DIR: temp },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  let browser
  try {
    await Promise.race([
      once(server.stdout, 'data'),
      once(server, 'exit').then(() => {
        throw Error('Could not launch the local app.')
      }),
    ])
    browser = await chromium.launch({ channel: process.env.CELLFOLIO_BROWSER || 'chrome', headless: true })
    const page = await browser.newPage({ viewport: { width: 1480, height: 960 } })
    page.setDefaultTimeout(45000)
    const errors = []
    page.on('pageerror', (e) => {
      errors.push(e.message)
      console.error(e.message)
    })
    const run = (s) => page.evaluate(s),
      click = (selector) => page.locator(selector).first().click(),
      wait = (s) => page.waitForFunction(s)
    async function fresh() {
      await page.goto('http://127.0.0.1:' + port)
      await page.waitForSelector('.moreFigure')
      await click('.figureCard')
      await wait('home.hidden')
      await run('replaceDoc(engine.validate({name:"Browser test",w:1150,h:700,things:[]}))')
    }
    await fresh()
    await callback({ page, run, click, wait, fresh, temp })
    assert.deepEqual(errors, [])
  } finally {
    await browser?.close()
    server.kill()
    await rm(temp, { recursive: true, force: true })
  }
}
