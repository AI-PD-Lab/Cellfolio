import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { engine as E, Artboards, root } from '../scripts/common.mjs'
import { scienceService } from '../scripts/science.mjs'

test('Each workbook links to a valid page and uses its own example worksheets or simulated sources', async (t) => {
  const dir = join(root, 'examples', 'workbooks')
  const guide = readFileSync(join(root, 'docs', 'workbooks.md'), 'utf8')
  const files = readdirSync(dir).filter((v) => v.endsWith('.cellfolio'))
  const targets = Array.from(
    guide.matchAll(/\/downloads\/workbooks\/([\w-]+)\.cfpack\)/g),
    (m) => m[1] + '.cellfolio',
  )
  assert.equal(files.length, 9)
  assert.deepEqual(files.sort(), targets.sort())
  const catalog = []
  for (const file of files) {
    const d = E.validate(JSON.parse(readFileSync(join(dir, file), 'utf8')))
    const pages = Artboards.records(d)
    const ids = new Set(pages.map((v) => v.id))
    const sheets = new Map((d.sheets || []).map((s) => [s.id, s]))
    const used = new Set()
    assert.equal(pages[0].id, 'index')
    for (const [i, page] of pages.entries()) {
      const jumps = page.things.filter((v) => v.hyperlink).map((o) => o.hyperlink)
      assert.ok(jumps.length > 0, file)
      for (const { kind, target } of jumps) {
        assert.equal(kind, 'board')
        assert.ok(ids.has(target))
        if (i > 0) assert.equal(target, 'index')
      }
      for (const layer of page.things) {
        if (layer.kind === 'chart') {
          const chart = layer.chart,
            source = sheets.get(chart.link.sheet)
          assert.ok(source?.example, file)
          assert.equal(chart.link.revision, source.revision)
          assert.ok(chart.plot || chart.table)
          const key = 'data:' + chart.link.method
          assert.ok(
            page.things.some((v) => v.kind === 'text' && v.text.endsWith(' ' + key)),
            key,
          )
          if (i > 0) {
            assert.ok(!used.has(source.id), file)
            used.add(source.id)
            catalog.push(key)
          }
        } else if (layer.kind === 'image') {
          const { sources, recipe } = layer.imageLab
          assert.ok(sources.length && sources.every((s) => s.sample && !s.bytes))
          assert.match(layer.src, /^data:image\/png;base64,/)
          catalog.push(
            recipe.layers?.length
              ? 'effect:' + recipe.layers.at(-1).effect
              : 'image:' + recipe.steps.at(-1).op,
          )
        }
      }
    }
    assert.equal(sheets.size, used.size, file)
  }
  assert.equal(catalog.length, new Set(catalog).size)
  assert.equal(catalog.length, 833)
  const science = scienceService()
  if (!science) return
  t.after(() => science.close())
  const data = await science.run('catalog')
  const image = await science.run('image_catalog')
  assert.deepEqual(
    catalog.sort(),
    [
      ...data.methods.map((m) => 'data:' + m.id),
      ...image.commands.map((m) => 'image:' + m.id),
      ...image.layers.effects.map((m) => 'effect:' + m.id),
    ].sort(),
  )
})
