import test from 'node:test'
import assert from 'node:assert/strict'
import { service } from '../server/api.mjs'
import { engine as E } from '../scripts/common.mjs'
import { scienceService } from '../scripts/science.mjs'

test('One chat finds data and image methods with their real catalog entry before any change', async (t) => {
  const sc = scienceService()
  if (!sc) return t.skip('Requires the science worker')
  t.after(() => sc.close())
  const svc = service(E, {}, 'http://127.0.0.1:4173', sc)
  const ask = (question, extra = {}) =>
    svc.execute('assist_figure', { question, useModel: false, ...extra })
  const cases = [
    ['Plot a scatterplot', 'plot', 'data:xy', { mark: 'points' }],
    ['Can you please make a line plot?', 'plot', 'data:xy', { mark: 'line' }],
    ['Give me a stacked bar chart', 'plot', 'data:bars', { barMode: 'stack' }],
    ['Plot a horizontal bar chart', 'plot', 'data:bars', { barMode: 'horizontal' }],
    ['Draw a donut chart', 'plot', 'data:pie', { donut: true }],
    ['Plot a 3D scatter', 'plot', 'data:scatter3d'],
    ['I want a survival curve', 'plot', 'data:survival'],
    ['/plot scatter', 'plot', 'data:xy', { mark: 'points' }],
    ['Run a Spearman correlation on my data', 'stats', 'data:correlation', { correlation: 'spearman' }],
    ['Run a paired t-test', 'stats', 'data:paired'],
    ['Paired t test', 'stats', 'data:paired'],
    ['Run a Mann–Whitney test', 'stats', 'data:mann_whitney'],
    ['Run a Fine-Gray model', 'stats', 'data:fine_gray'],
    ['/stats cox', 'stats', 'data:cox'],
    ['Analyze particles', 'image', 'image:analyze.particles'],
    ['Change the selected image brightness', 'image', 'effect:light'],
    ['Can you plot a histogram of my image?', 'image', 'image:analyze.histogram'],
    ['Denoise my selected image', 'image', 'image:filters.nlmeans'],
  ]
  for (const [question, skill, id, options] of cases) {
    const r = await ask(question)
    assert.equal(r.skill, skill, question)
    assert.equal(r.tools?.[0]?.id, id, question)
    assert.deepEqual(r.tools[0].options, options, question)
    const [kind, method] = id.split(':')
    if (kind === 'data') assert.equal(r.tools[0].example, undefined)
    else assert.deepEqual(r.tools[0].example, { name: 'image_example', arguments: { id } })
    assert.deepEqual(
      r.tools[0].mcp,
      {
        name: 'science_catalog',
        area: { data: 'analysis', image: 'images', effect: 'layers' }[kind],
        id: method,
      },
      question,
    )
    assert.match(r.next, /dryRun true/)
    assert.equal(r.figure, undefined, question)
    assert.equal(r.commands, undefined, question)
  }
  for (const [question, ids] of [
    ['Run an unpaired t test', ['data:welch', 'data:student']],
    ['Run an ANOVA', ['data:anova', 'data:repeated', 'data:factorial']],
    ['Run a two way repeated measures ANOVA', ['data:within', 'data:split_plot']],
    ['Make a kymograph of my stack', ['lab:lineScan', 'image:scan.kinetics']],
  ]) {
    const r = await ask(question)
    assert.deepEqual(
      r.tools.map((t) => t.id),
      ids,
      question,
    )
  }
  assert.equal((await ask('Show me how to make a heatmap')).skill, 'find')
  const later = await ask('Build a workflow of DNA → RNA → protein')
  assert.equal(later.skill, 'build')
  assert.ok(later.figure)
  assert.equal((await ask('Paired t test', { skill: 'stats' })).tools[0].id, 'data:paired')
})

test('Questions, quoted labels and commands about layer positions are not science actions', () => {
  const parse = (question) => E.author.StudioAssistant.route({ question })
  for (const q of [
    'How do I make a heatmap?',
    'Add a label that says “Run an ANOVA”',
    'Change the selected image width to 160',
    'Make a figure with a bar chart icon → model',
    'Align the selected image at the top',
    'Please do not apply Gaussian blur',
    'Can you explain a paired t test?',
    'Describe a line scan',
  ])
    assert.equal(parse(q).catalog, false, q)
})

test('The assistant can find each installed method by full ID, including effects sharing a name', async (t) => {
  const sc = scienceService()
  if (!sc) return t.skip('Requires the science worker')
  t.after(() => sc.close())
  const svc = service(E, {}, 'http://127.0.0.1:4173', sc)
  const data = await sc.run('catalog')
  const images = await sc.run('image_catalog')
  const rows = E.author.ToolIndex.science(data, images).filter((r) => !r.unavailable)
  assert.ok(rows.length >= 832)
  for (const row of rows) {
    const skill = row.id.startsWith('data:') ? (row.section === 'graph' ? 'plot' : 'stats') : 'image'
    const result = await svc.execute('assist_figure', {
      question: '/' + skill + ' ' + row.id,
      useModel: false,
    })
    const offered = result.tools?.find((s) => s.id === row.id)
    assert.deepEqual(offered?.mcp, row.mcp, row.id)
    assert.equal(result.saved, false)
    assert.equal(result.commands, undefined)
  }
})
