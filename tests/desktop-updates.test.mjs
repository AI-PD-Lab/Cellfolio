import assert from 'node:assert/strict'
import { test } from 'node:test'
import updates from '../desktop/updates.cjs'

const latest = (tag_name = 'v3.10.0') => ({
  tag_name,
  draft: false,
  prerelease: false,
  html_url: 'http://example.org',
  assets: Object.values(updates.files)
    .flat()
    .map((name) => ({
      name,
      state: 'uploaded',
      size: 900000000,
      digest: 'sha256:' + '1'.repeat(64),
      browser_download_url: 'https://example.org/wrong',
    })),
})
const base = 'https://github.com/Jetzu/Cellfolio/releases'
test('Match all installers and choose a native build on translated Macs', () => {
  for (const [target, files] of Object.entries(updates.files)) {
    const [platform, arch] = target.split('-')
    const d = updates.describe(latest(), '3.9.9', platform, arch)
    assert.match(d.label, /3\.10\.0 is available/)
    assert.deepEqual(
      d.links.map((l) => l.url),
      files.map((f) => base + '/download/v3.10.0/' + f).concat([base + '/tag/v3.10.0']),
    )
  }
  assert.match(updates.describe(latest(), '3.10.0', 'darwin', 'x64', true).links[0].url, /Apple-silicon/)
  assert.match(updates.describe(latest(), '3.8.0', 'win32', 'x64', true).links[0].url, /Windows-x64/)
  assert.equal(updates.describe(latest(), '4.0.0', 'darwin', 'x64', true).links.length, 1)
  assert.equal(updates.describe(latest(), '3.10.0', 'darwin', 'arm64').links.length, 1)
  assert.equal(updates.describe(latest(), '3.9.0', 'linux', 'unknown').links.length, 1)
})
test('Development installations can move to the matching stable release', () => {
  const local = '3.9.0-dev'
  assert.match(updates.describe(latest('v3.8.0'), local).label, /newer build/)
  assert.match(updates.describe(latest('v3.9.0'), local).label, /3\.9\.0 is available/)
  assert.throws(() => updates.describe(latest('v3.9.0-dev'), local))
  assert.throws(() => updates.describe(latest(), '3.9.0-dev-dev'))
})
test('Only suggest uploaded installers with known names and validated release tags', () => {
  for (const tag of [
    'v3.01.0',
    'v3.1',
    '3.6.1',
    'v3.2.1-rc',
    'v4.0.0/file',
    'v4.0.0?thing',
    'v4.0.0#',
    'v4.0.0%0a',
    'v4.0.0\n',
    'v123456789.0.0',
    12,
    null,
  ])
    assert.throws(() => updates.describe(latest(tag), '3.7.0'))
  for (const field of ['draft', 'prerelease'])
    assert.throws(() => updates.describe({ ...latest(), [field]: true }, '3.6.0'))
  const unsafe = latest()
  unsafe.assets[0].digest = null
  unsafe.assets[1].state = 'started'
  unsafe.assets[2].name = '../' + unsafe.assets[2].name
  unsafe.assets[3].size = -1
  unsafe.assets.push({ ...unsafe.assets[4] })
  for (const target of ['darwin-arm64', 'darwin-x64', 'win32-x64', 'linux-x64']) {
    const card = updates.describe(unsafe, '3.6.0', ...target.split('-'))
    assert.deepEqual(
      card.links.map((l) => l.url),
      [base + '/tag/v3.10.0'],
    )
  }
})
test('A check uses a fixed endpoint. Only an explicit answer opens a browser.', async () => {
  const opened = []
  const requests = []
  let answer = 1,
    offline = false
  const options = {
    installed: '3.7.0',
    platform: 'darwin',
    arch: 'arm64',
    async request(url, config) {
      requests.push({ url, config })
      if (offline) throw Error('offline')
      return { ok: true, json: async () => latest() }
    },
    dialog: {
      async showMessageBox(parent, info) {
        assert.equal(info.cancelId, info.buttons.length - 1)
        assert.equal(info.defaultId, info.cancelId)
        assert.ok(!JSON.stringify(info).includes('example.org'))
        return { response: answer < 0 ? info.cancelId : answer }
      },
    },
    open: async (url) => opened.push(url),
  }
  assert.deepEqual(opened, [])
  answer = -1
  await updates.check(options)
  assert.deepEqual(opened, [])
  assert.equal(requests.length, 1)
  const { url, config } = requests[0]
  assert.equal(url, 'https://api.github.com/repos/Jetzu/Cellfolio/releases/latest')
  assert.equal(config.credentials, 'omit')
  assert.equal(config.redirect, 'error')
  assert.ok(!config.body && !config.headers.Authorization)
  answer = 1
  await updates.check(options)
  assert.equal(opened.pop(), base + '/tag/v3.10.0')
  answer = 0
  await updates.check(options)
  assert.equal(opened.pop(), base + '/download/v3.10.0/Cellfolio-macOS-Apple-silicon.dmg')
  offline = true
  await updates.check(options)
  assert.equal(opened.pop(), base + '/latest')
  await updates.check({ ...options, parent: { isDestroyed: () => true } })
  assert.deepEqual(opened, [])
})
