import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { engine as E, root } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
import { scienceService } from '../scripts/science.mjs'

const file = (name) => readFileSync(join(root, 'docs/lessons/learning-curves.' + name))
const curves = (doc) => doc.things.filter((x) => x.chart).map((x) => x.chart)
const series = (doc) => curves(doc).flatMap((c) => c.plot.series.map((s) => s.points.map((p) => p[1])))
const last = (doc) => series(doc).map((s) => s.at(-1))

test('The two learning curves share all four simulated series in the downloadable worksheet', () => {
  const d = E.author.ProjectPackage.read(new Uint8Array(file('cfpack')))
  const [headers, ...rows] = file('tsv')
    .toString('utf8')
    .trim()
    .split('\n')
    .map((line) => line.split('\t'))
  assert.equal(d.sheets.length, 1)
  assert.equal(d.sheets[0].example, true)
  assert.equal(d.sheets[0].name, 'Learning')
  assert.equal(rows.length, 31)
  assert.deepEqual(d.sheets[0].headers, headers)
  assert.deepEqual(d.sheets[0].rows, rows)
  assert.deepEqual(
    curves(d).map((c) => c.link.options.columns),
    [
      [0, 1, 2],
      [0, 3, 4],
    ],
  )
  assert.deepEqual(
    series(d),
    [1, 2, 3, 4].map((i) => rows.map((row) => +row[i])),
  )
  assert.deepEqual(last(d), [96, 86, 0.063, 0.263])
  assert.ok(d.things.some((o) => o.text === 'Simulated training and validation curves'))
})

test('Changing the two validation values updates both plots and keeps the training curves intact', async (t) => {
  const sc = scienceService()
  if (!sc) return t.skip('Requires the science worker')
  t.after(() => sc.close())
  const records = new Map()
  const api = service(
    E,
    {
      write: (r) => records.set(r.id, structuredClone(r)),
      read: (k) => structuredClone(records.get(k)),
    },
    'cellfolio://studio',
    sc,
  )
  const { id } = await api.execute('import_figure', { package: file('cfpack').toString('base64') })
  const before = records.get(id).doc
  const revised = await api.execute('edit_worksheet', {
    id,
    sheet: before.sheets[0].id,
    action: 'paste',
    at: { row: 30, column: 2 },
    values: [[91, 0.063, 0.21]],
  })
  const after = records.get(revised.id).doc
  assert.deepEqual(last(after), [96, 91, 0.063, 0.21])
  const expected = series(before)
  expected[1][30] = 91
  expected[3][30] = 0.21
  assert.deepEqual(series(after), expected)
  assert.deepEqual(last(records.get(id).doc), [96, 86, 0.063, 0.263])
})
