import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'

const A = E.author
const H = A.DraftStory
const bg = E.validate({
  name: 'Existing',
  w: 1120,
  h: 650,
  things: [{ kind: 'rect', id: 'obj', x: 30, y: 100, w: 300, h: 420, color: '#f9a379' }],
})
const base = {
  name: 'Predict an image class',
  layout: 'folded',
  palette: 'teal',
  frame: 'none',
  steps: [
    { label: 'Image', icon: 'ml_image' },
    { label: 'Patches', icon: 'ml_vit' },
    { label: 'Transformer encoder', icon: 'ml_transformer' },
    { label: 'MLP', icon: 'ml_mlp' },
    { label: 'Class probabilities', icon: 'ml_probability' },
  ],
}
const setup = () => {
  const entries = new Map()
  const run = service(
    E,
    {
      write: async (r) => entries.set(r.id, structuredClone(r)),
      read: async (k) => structuredClone(entries.get(k)),
    },
    'https://example.test',
  ).execute
  const ask = (question, options = {}) => run('assist_figure', { question, useModel: false, ...options })
  const follow = (old, q) => ask(q, { previousSteps: old.stepPlan })
  return { run, ask, follow, entries }
}
test('An unplaced animation binds to each newly placed group and respects earlier artwork', () => {
  const summary = (d) =>
    d.storyboard.map((s) => ({
      name: s.name,
      hold: s.holdMs,
      shown: d.things
        .filter((o) => s.layers.includes(o.id))
        .map((o) => o.kind + ':' + (o.key || o.text || '')),
    }))
  for (const layout of Object.keys(E.FigureDesign.layouts)) {
    const draft = { figure: { ...base, layout } }
    const p = H.prepare(E, bg, draft, 'Animate this draft')
    assert.deepEqual(p.commands[0].ids, ['@draft'])
    assert.deepEqual(
      p.info.steps.map((s) => s.name),
      base.steps.map((s) => s.label),
    )
    const plan = { step: p.step, commands: p.commands }
    const a = H.replay(E, bg, draft, plan)
    const saved = A.edit(bg, p.edit).doc
    assert.deepEqual(summary(a.page), summary(p.page))
    assert.deepEqual(summary(p.page), summary(saved))
    assert.notDeepEqual(a.insert.selection, p.insert.selection)
    assert.ok(saved.storyboard.every((s) => s.layers.includes('obj')))
    assert.ok(saved.storyboard.every((s) => s.layers.every((id) => saved.things.some((o) => o.id === id))))
    assert.equal(bg.storyboard, undefined)
    assert.equal(bg.things.length, 1)
  }
  assert.ok(H.refers('Animate this draft'))
  assert.ok(H.refers('Animate it in five steps'))
  assert.ok(!H.refers('Animate this figure'))
})
test('MCP can start from an unsaved design, keep timings across design changes and insert in one operation', async () => {
  const { run, ask, follow, entries } = setup()
  const first = await ask('Animate this draft', {
    previousFigure: base,
    preview: true,
    width: 1380,
    height: 938,
  })
  assert.equal(first.saved, false)
  assert.equal(first.stepPlan.draft.figure.name, base.name)
  assert.equal(first.stepPlan.canvas.width, 1380)
  assert.equal(first.edit.arguments.commands.length, 2)
  assert.equal(first.edit.arguments.dryRun, true)
  assert.match(first.preview, /^data:image\/png;base64,/)
  const timed = await follow(first, 'Hold the third step for 2.5 seconds')
  assert.equal(timed.storyboard.durationMs, 8900)
  const revised = await follow(timed, 'Make it a cycle')
  assert.equal(revised.figure.layout, 'cycle')
  assert.equal(revised.storyboard.durationMs, 8900)
  const styled = await follow(revised, 'Use a solid fill')
  const newName = await follow(styled, 'Rename stage 4 to Head')
  assert.equal(newName.figure.steps[3].label, 'Head')
  const named = await follow(newName, 'Rename step 4 to “Model output”')
  assert.equal(named.figure.steps[3].label, 'Head')
  assert.equal(named.storyboard.steps[3].name, 'Model output')
  const transition = await follow(named, 'Make the first transition a cut')
  const final = await follow(transition, 'Make the last transition a zoom')
  const test = await run(final.edit.name, final.edit.arguments)
  assert.equal(test.dryRun, true)
  assert.equal(entries.size, 0)
  const saved = await run(final.edit.name, { ...final.edit.arguments, dryRun: false })
  const d = entries.get(saved.id).doc
  assert.equal(d.things.filter((o) => o.kind === 'arrow').length, 5)
  assert.equal(d.storyboard[1].transition, 'cut')
  assert.equal(d.storyboard[2].holdMs, 2500)
  assert.equal(d.storyboard[3].transition, 'fade')
  assert.equal(d.storyboard.at(-1).transition, 'zoom')
  assert.equal(d.w, 1380)
  assert.equal(d.h, 938)
  assert.equal(entries.size, 1)
})
test('A direct animated build preserves prior artboards and their steps', async () => {
  const { ask, run, entries, follow } = setup()
  const p = await ask('Build an animated workflow of Image → Encoder → Classifier')
  assert.equal(p.skill, 'present')
  assert.equal(p.storyboard.steps.length, 3)
  const { id } = await run(p.edit.name, { ...p.edit.arguments, dryRun: false })
  const old = structuredClone(entries.get(id).doc)
  const q = await ask('Build an animated cycle of DNA → RNA → protein', { id, preview: true })
  assert.equal(q.placement.mode, 'board')
  assert.equal(q.stepPlan.project, id)
  assert.equal(q.edit.arguments.commands[0].op, 'artboard')
  const change = await follow(q, 'Hold step 1 for 2 seconds')
  const saved = await run(change.edit.name, { ...change.edit.arguments, dryRun: false })
  const pages = A.Artboards.records(entries.get(saved.id).doc)
  assert.equal(pages.length, 2)
  assert.deepEqual(pages[0].storyboard, old.storyboard)
  assert.deepEqual(pages[0].things, old.things)
  assert.equal(pages[1].storyboard[0].holdMs, 2000)
  assert.deepEqual(entries.get(id).doc, old)
  assert.equal(entries.size, 2)
})
test('A diagram cannot replay arbitrary edits, alias selections, unknown icons or mixed page sources', async () => {
  const { ask, entries, follow } = setup()
  const p = await ask('Animate this draft', { previousFigure: base })
  const reject = async (edit) => {
    const q = structuredClone(p)
    edit(q.stepPlan)
    await assert.rejects(follow(q, 'Hold step 2 for 3 seconds'))
  }
  await reject((s) => (s.commands[0].op = 'delete'))
  await reject((s) => (s.commands[0].ids = ['@something']))
  await reject((s) => (s.commands[0].ids = []))
  await reject((s) => (s.commands[0].options.guide = 'outside'))
  await reject((s) => (s.draft.figure.steps[1].icon = 'missing'))
  await reject((s) => (s.draft.placement.mode = 'hidden'))
  await reject((s) => (s.canvas.width = 20000000))
  await reject((s) => {
    s.board = 'sheet'
    s.project = 'other'
  })
  await assert.rejects(
    ask('Hold step 2 for 3 seconds', { previousSteps: p.stepPlan, previousFigure: base }),
  )
  await assert.rejects(ask('Animate this draft', { previousFigure: base, ids: ['outside'] }))
  assert.equal(entries.size, 0)
})
