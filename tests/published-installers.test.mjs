import { test } from 'node:test'
import assert from 'node:assert/strict'
import { files, validateRelease, validateManifest } from '../desktop/check-downloads.mjs'
import source from '../package.json' with { type: 'json' }
// Use the corresponding stable version as the positive fixture on a development branch.
const stable = source.version.replace(/-dev$/, '')
const installers = Object.values(files).flat()
const sample = () => ({
  draft: false,
  prerelease: false,
  tag_name: 'v' + stable,
  assets: [...installers, 'SHA256SUMS.txt'].map((name, i) => ({
    name,
    state: 'uploaded',
    size: 1200 + i,
    digest: 'sha256:' + String(i + 1).repeat(64),
  })),
})
test('Published checks require all official installers for the requested version', () => {
  assert.equal(installers.length, 7)
  const release = sample()
  const development = stable + '-dev'
  assert.throws(() => validateRelease({ ...release, tag_name: 'v' + development }, development))
  assert.equal(validateRelease(release, stable).size, 8)
  for (const delta of [
    { draft: true },
    { prerelease: true },
    { tag_name: 'other' },
    { assets: release.assets.slice(1) },
    { assets: release.assets.concat(release.assets[1]) },
  ])
    assert.throws(() => validateRelease({ ...release, ...delta }, stable))
  for (const change of [{ digest: null }, { name: '../test' }, { size: 0 }, { state: 'starter' }]) {
    const f = sample()
    Object.assign(f.assets[0], change)
    assert.throws(() => validateRelease(f, stable))
  }
})
test('Installer manifest entries must uniquely match the name and digest from release metadata', () => {
  const assets = validateRelease(sample(), stable)
  const rows = installers.map((name) => assets.get(name).hash + '  ' + name)
  validateManifest(rows.join('\n') + '\n', assets)
  validateManifest(rows.toReversed().join('\r\n'), assets)
  for (const bad of [
    rows.concat(rows[0]),
    rows.slice(0, -1),
    rows.with(0, rows[0].replace(/^./, 'e')),
    rows.with(1, rows[0]),
    rows.with(0, rows[0].replace('Cellfolio-', '../Cellfolio-')),
  ])
    assert.throws(() => validateManifest(bad.join('\n'), assets))
})
