// Follow the same public links as the installation guide, with no browser session or token.
// Match each payload to both the named release digest and the published list before executing it.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export const files = {
  'darwin-arm64': ['Cellfolio-macOS-Apple-silicon.dmg'],
  'darwin-x64': ['Cellfolio-macOS-Intel.dmg'],
  'win32-x64': ['Cellfolio-Windows-x64.exe'],
  'linux-x64': ['Cellfolio-Linux-amd64.deb', 'Cellfolio-Linux-x86_64.rpm'],
  'linux-arm64': ['Cellfolio-Linux-arm64.deb', 'Cellfolio-Linux-aarch64.rpm'],
}
const checksum = 'SHA256SUMS.txt'

export function validateRelease(release, version) {
  assert.match(version, /^\d+\.\d+\.\d+$/)
  assert.equal(release.tag_name, 'v' + version)
  assert.equal(release.draft, false)
  assert.equal(release.prerelease, false)
  const expected = [...Object.values(files).flat(), checksum]
  assert.deepEqual(release.assets.map((a) => a.name).sort(), expected.sort())
  for (const a of release.assets) {
    assert.equal(a.state, 'uploaded', a.name)
    assert.ok(a.size > 0 && a.size < 2 ** 31, a.name)
    assert.match(a.digest, /^sha256:[a-f0-9]{64}$/, a.name)
  }
  return new Map(release.assets.map((a) => [a.name, { hash: a.digest.slice(7), size: a.size }]))
}

export function validateManifest(text, assets) {
  const names = new Set(assets.keys())
  names.delete(checksum)
  for (const line of text.trimEnd().split(/\r?\n/)) {
    const parts = /^([a-f0-9]{64})  (Cellfolio-[\w.-]+)$/.exec(line)
    assert.ok(parts && names.delete(parts[2]), 'Malformed, duplicate or unrecognized checksum entry')
    assert.equal(parts[1], assets.get(parts[2]).hash, parts[2])
  }
  assert.equal(names.size, 0, 'Missing package checksum')
}

async function verifyDownloads() {
  const target = process.platform + '-' + process.arch
  assert.ok(Object.hasOwn(files, target))
  const repo = process.env.GITHUB_REPOSITORY
  assert.match(repo, /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/)
  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)))
  const release = JSON.parse(
    execFileSync('gh', ['api', 'repos/' + repo + '/releases/latest'], { encoding: 'utf8' }),
  )
  const assets = validateRelease(release, version)
  const folder = resolve('release/downloads')
  assert.ok(!existsSync(folder), 'Use a fresh checkout for published installer checks')
  mkdirSync(folder, { recursive: true })
  const download = async (name) => {
    const location = join(folder, name)
    const endpoint = 'https://github.com/' + repo + '/releases/latest/download/' + name
    const env = { ...process.env }
    delete env.GH_TOKEN
    delete env.GITHUB_TOKEN
    execFileSync(
      'curl',
      [
        '--disable',
        '--fail',
        '--silent',
        '--show-error',
        '--location',
        '--proto',
        '=https',
        '--proto-redir',
        '=https',
        '--max-redirs',
        '6',
        '--connect-timeout',
        '20',
        '--max-time',
        '720',
        '--retry',
        '3',
        '--retry-all-errors',
        '--output',
        location,
        endpoint,
      ],
      { stdio: 'inherit', env },
    )
    assert.equal(statSync(location).size, assets.get(name).size, name)
    const digest = createHash('sha256')
    for await (const chunk of createReadStream(location)) digest.update(chunk)
    assert.equal(digest.digest('hex'), assets.get(name).hash, name)
    console.log('Verified public download', name, assets.get(name).size, 'bytes')
    return location
  }
  const manifest = readFileSync(await download(checksum), 'utf8')
  validateManifest(manifest, assets)
  for (const name of files[target]) await download(name)
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url)
  await verifyDownloads()
