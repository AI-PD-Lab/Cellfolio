import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join, sep } from 'node:path'
import { unzipSync, strFromU8 } from 'fflate'
import { engine as E, Artboards, root } from '../scripts/common.mjs'

const read = (file) => readFileSync(join(root, file))
const readText = (file) => read(file).toString('utf8')
const names = (folder, suffix) =>
  readdirSync(join(root, folder), { recursive: true })
    .filter((f) => f.endsWith(suffix))
    .map((f) => f.slice(0, -suffix.length).split(sep).join('/'))
    .sort()
const base = 'https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/'

test('Every gallery entry downloads a native editable copy with the complete project', () => {
  const sources = names('examples', '.cellfolio')
  const md = readText('docs/gallery.md')
  const links = Array.from(md.matchAll(/<a href="([^"]+\.cfpack)"/g), (m) => m[1]).sort()
  assert.deepEqual(links, sources.map((f) => base + f + '.cfpack').sort())
  assert.deepEqual(names('docs/downloads', '.cfpack'), sources)
  assert.deepEqual(names('docs/images/gallery', '.png'), sources)
  for (const name of sources) {
    const file = 'docs/downloads/' + name + '.cfpack'
    const buf = new Uint8Array(read(file))
    const project = E.author.ProjectPackage.read(buf)
    const source = E.validate(JSON.parse(readText('examples/' + name + '.cellfolio')))
    assert.deepEqual(project, JSON.parse(JSON.stringify(source)), file)
    const entries = unzipSync(buf)
    const inventory = JSON.parse(strFromU8(entries['Manifest.json']))
    assert.equal(inventory.title, source.name)
    assert.equal(inventory.artboards.length, Artboards.records(source).length)
    assert.equal(inventory.sheets.length, source.sheets?.length || 0)
    for (const entry of inventory.sheets) assert.ok(entries[entry.path], entry.path)
    for (const asset of inventory.assets)
      for (const entry of asset.files) assert.ok(entries[entry.path], entry.path)
    assert.ok(entries['Credits.txt'])
    const preview = 'images/gallery/' + name + '.png'
    assert.ok(md.includes('src="' + preview + '"'))
    assert.equal(read('docs/' + preview).readUInt32BE(16), 660)
  }
  for (const f of [
    'README.md',
    ...readdirSync(join(root, 'docs'))
      .filter((n) => n.endsWith('.md'))
      .map((n) => 'docs/' + n),
  ]) {
    const text = readText(f)
    for (const [url, repo, file] of text.matchAll(
      /https:\/\/github\.com\/([^/]+)\/Cellfolio\/raw\/refs\/heads\/main\/docs\/((?:lessons|downloads)\/[\w./-]+)/g,
    )) {
      assert.equal(repo, 'AI-PD-Lab', f + ' → ' + url)
      assert.ok(read('docs/' + file).length, f + ' → ' + file)
    }
    for (const [, url] of text.matchAll(
      /https:\/\/github\.com\/AI-PD-Lab\/Cellfolio\/raw\/refs\/heads\/main\/docs\/downloads\/([\w/-]+\.cfpack)/g,
    )) {
      assert.ok(links.includes(base + url), f + ' → ' + url)
    }
    assert.doesNotMatch(text, /raw\/refs\/heads\/main\/examples\/[\w/-]+\.cellfolio/, f)
  }
})
