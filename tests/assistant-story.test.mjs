import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { engine as E, root } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'

const A = E.author,
  H = A.AssistantStory,
  S = A.Storyboard
const packed = readFileSync(join(root, 'docs/lessons/learning-curves.cfpack'))
const demo = E.validate(A.ProjectPackage.read(new Uint8Array(packed)))
const proposal = (q, p, ids = []) => H.prepare(demo, ids, q, p)
const recipe = (d) => d.storyboard.map(({ id, ...s }) => s)
const route = (question, previous) => A.StudioAssistant.route({ question, previous }).skill
const first = 'Reveal this figure in six steps'

test('Presentation is one skill and leaves labels, data requests, guide questions and diagram drafts alone', () => {
  for (const q of [
    first,
    'Show this figure in stages',
    '/present one group at a time',
    'Please animate the selected layers',
    'Make a slide for each group',
    'Turn this into an animation',
    'Make 4 slides with a 2 second hold and 500 ms fade',
    'Show selected layers first',
    'Reveal from left to right',
    'Use a fade between steps',
    'Hold the fourth step for 3 seconds',
  ])
    assert.equal(route(q), 'present', q)
  for (const q of [
    'Do not animate my drawing',
    'Change the title to “Make 3 slides”',
    'Find slide preparations',
    'Make a three-step figure of input → pooling → output',
    'A → B → C',
    'Plot predictions vs time',
    'How do I make a presentation?',
    'Add a label with “Animation”',
    'Use a brighter color',
    '/image crop',
    'Rename the label to "New slide"',
  ])
    assert.notEqual(route(q, 'present'), 'present', q)
  assert.equal(route('Make step 2 a little longer', 'present'), 'present')
  assert.notEqual(route('Swap steps 1 and 2', 'build'), 'present')
  assert.notEqual(route('Remove the last step', 'build'), 'present')
  assert.notEqual(route('Rename the last step to “Slides”', 'build'), 'present')
  assert.equal(route('/build I want to study animation'), 'build')
})

test('All edits replay through the public operation and preserve the original document', () => {
  const original = JSON.stringify(demo)
  let x = proposal(first)
  assert.equal(x.info.durationMs, 9200)
  assert.equal(x.page.storyboard.length, 6)
  const flow = recipe(x.page)
  for (const q of [
    'Use a 0.6 second fade between steps',
    'Hold the fourth step for 3 seconds',
    'Make step 2 a little longer',
    'Swap steps 5 and 6',
    'Move step 4 before step 2',
    'Rename step 2 to “Classification”',
    'Duplicate step 4',
    'Remove step 4',
  ]) {
    x = proposal(q, x)
    assert.deepEqual(recipe(A.edit(demo, x.commands).doc), recipe(x.page), q)
  }
  const steps = recipe(x.page)
  assert.equal(steps.length, 6)
  assert.equal(steps[1].name, 'Classification')
  assert.deepEqual(
    steps.map((o) => o.holdMs),
    [1200, 3000, 1320, 1200, 1200, 1200],
  )
  assert.ok(steps.every((s) => s.transitionMs === 600))
  assert.deepEqual(steps[5].layers, flow[4].layers)
  assert.equal(JSON.stringify(demo), original)
  const next = proposal('Make 4 slides with a 2 second hold and 500 ms fade', x)
  assert.equal(next.commands.length, 1)
  assert.equal(next.info.durationMs, 9500)
  assert.ok(proposal('Play it', next).present)
  assert.equal(proposal('Use a hard cut', x).info.durationMs, 9120)
  assert.throws(() => proposal('Hold step 7 for 2s', x), /1 to 6/)
  assert.throws(() => proposal('Set a 2 minute hold', x))
  assert.throws(() => proposal('Hold the first step for 80 seconds', x), /60000/)
  assert.throws(() => proposal('Use a 6 s fade', x), /5000/)
  assert.throws(() => proposal('Show selected layers first'), /Select the layers/)
})
test('Selection first keeps its group together and every layer really does include the full visible stack', () => {
  const id = demo.things.find((o) => o.kind === 'icon').id
  const x = proposal('Show the selected layers first', null, [id])
  const first = x.page.storyboard[0].layers
  assert.ok(first.includes(id))
  assert.ok(first.length > 1 && first.length < demo.things.length)
  const by = proposal('Reveal each layer in sequence', x)
  assert.equal(by.page.storyboard.length, S.content(demo).length)
  assert.equal(by.page.storyboard[0].layers.length, 1)
  const sections = proposal('Make a slide for each group', by)
  const shown = sections.page.storyboard.flatMap((s) => s.layers)
  assert.equal(new Set(shown).size, shown.length)
  assert.equal(new Set(shown).size, S.content(demo).length)
  assert.deepEqual(recipe(A.edit(demo, sections.commands).doc), recipe(sections.page))
})
test('A step-specific pose is relative to the source geometry and does not change worksheet links', () => {
  const chart = demo.things.find((o) => o.chart)
  const moving = (q, x) => proposal(q, x, [chart.id])
  let x = proposal(first)
  for (const q of [
    'Move the selection right 30 px in step 6',
    'Rotate the selection 15 degrees in step 6',
    'Scale the selected layer to 75% in step 6',
    'Set the opacity of the selection to 80% in step 6',
  ])
    x = moving(q, x)
  assert.deepEqual(x.page.storyboard[5].poses, [
    { layer: chart.id, dx: 30, angle: 15, scale: 0.75, opacity: 0.8 },
  ])
  const preview = S.frame(x.page, 5).things.find((o) => o.id === chart.id)
  assert.equal(preview.rot, 15)
  assert.ok(Math.abs(preview.w - chart.w * 0.75) < 1e-6)
  assert.equal(preview.chart.link.sheet, chart.chart.link.sheet)
  assert.equal(x.page.things.find((o) => o.id === chart.id).x, chart.x)
  const hidden = moving('Hide the selected layer on slide 6', x)
  assert.ok(!hidden.page.storyboard[5].layers.includes(chart.id))
  assert.throws(() => moving('Move selection left 40 px in step 1', x), /Include/)
  assert.throws(() => moving('Use only the selected layers in every slide', x))
})
test('MCP returns a read-only replayable step plan, a single preview and a dry run for the same project', async () => {
  const records = new Map()
  const ask = service(
    E,
    {
      write(r) {
        records.set(r.id, structuredClone(r))
      },
      read(k) {
        return structuredClone(records.get(k))
      },
    },
    'cellfolio://studio',
  ).execute
  const { id } = await ask('import_figure', { package: packed.toString('base64') })
  const { doc } = records.get(id)
  const preview = (question, more = {}) => ask('assist_figure', { question, preview: true, ...more })
  const init = await preview(first, { id })
  assert.equal(init.saved, false)
  assert.equal(init.skill, 'present')
  assert.equal(init.stepPlan.project, id)
  assert.match(init.preview, /^data:image\/png;base64,/)
  assert.equal(init.storyboard.steps.length, 6)
  const turn = await preview('Hold step 4 for 3 seconds', { previousSteps: init.stepPlan })
  assert.notEqual(turn.preview, init.preview)
  assert.equal(turn.storyboard.selected, 4)
  assert.equal(turn.edit.name, 'edit_figure')
  assert.equal(turn.edit.arguments.dryRun, true)
  assert.equal(turn.storyboard.durationMs, 11000)
  const check = await ask(turn.edit.name, turn.edit.arguments)
  assert.equal(check.dryRun, true)
  assert.equal(records.size, 1)
  const updated = await ask(turn.edit.name, { ...turn.edit.arguments, dryRun: false })
  const now = records.get(updated.id).doc
  assert.equal(now.storyboard[3].holdMs, 3000)
  assert.equal(doc.storyboard, undefined)
  assert.deepEqual(doc.things, now.things)
  const sheet = await preview('Play my slides', { id: updated.id })
  assert.equal(sheet.edit, undefined)
  assert.equal(sheet.storyboard.durationMs, turn.storyboard.durationMs)
  assert.equal(records.size, 2)
  const bad = (data) => preview('Make step 2 shorter', { previousSteps: init.stepPlan, ...data })
  await assert.rejects(bad({ id: updated.id }), /original project/)
  await assert.rejects(bad({ board: 'other' }), /original project/)
  await assert.rejects(
    bad({ previousSteps: { ...init.stepPlan, commands: [{ op: 'delete', ids: [], options: {} }] } }),
  )
  await assert.rejects(
    bad({
      previousSteps: {
        ...init.stepPlan,
        commands: [{ op: 'storyboard', ids: [], options: { action: 'clear' } }],
      },
    }),
  )
  await assert.rejects(
    bad({
      previousSteps: {
        ...init.stepPlan,
        commands: [{ op: 'storyboard', ids: ['not-on-page'], options: { action: 'build' } }],
      },
    }),
  )
  await assert.rejects(
    bad({
      previousSteps: {
        ...init.stepPlan,
        commands: [{ op: 'storyboard', ids: [], options: { action: 'build', url: 'bad' } }],
      },
    }),
  )
  assert.equal(records.size, 2)
})

test('Selections enter or exit as a unit and a new pair can follow the existing sequence', () => {
  const ids = demo.things
    .filter((o) => o.kind === 'icon')
    .slice(0, 2)
    .map((o) => o.id)
  const q = 'Slide in the selection over 1.5 seconds'
  assert.equal(route(q), 'present')
  const incoming = proposal(q, null, ids)
  assert.equal(incoming.info.steps.length, 2)
  assert.equal(incoming.page.storyboard[1].transition, 'slide')
  assert.equal(incoming.page.storyboard[1].transitionMs, 1500)
  assert.equal(incoming.page.storyboard[0].layers.filter((k) => ids.includes(k)).length, 0)
  const snap = (p, index, t) => S.frame(p.page, index, t).things.find((o) => o.id === ids[0])
  assert.ok(snap(incoming, 1, 0.5).x > snap(incoming, 1, 1).x)
  assert.equal(snap(incoming, 1, 1).opacity, 1)
  const next = 'Fade out the selected layers over 2 seconds at the end'
  assert.equal(route(next, 'present'), 'present')
  const outgoing = proposal(next, incoming, ids)
  assert.equal(outgoing.commands.length, 2)
  assert.deepEqual(recipe(outgoing.page).slice(0, 2), recipe(incoming.page))
  assert.equal(outgoing.page.storyboard[2].transition, 'cut')
  assert.equal(outgoing.page.storyboard[3].transitionMs, 2000)
  assert.equal(outgoing.step, 4)
  assert.equal(snap(outgoing, 3, 0.5).opacity, 0.5)
  assert.equal(snap(outgoing, 3, 1).hidden, true)
  assert.deepEqual(recipe(A.edit(demo, outgoing.commands).doc), recipe(outgoing.page))
  assert.equal(proposal('Reveal the selection in 2 steps', null, [ids[0]]).page.storyboard.length, 2)
  assert.equal(
    proposal('Reveal the selected layers one by one', null, ids).commands[0].options.mode,
    'reveal',
  )
  assert.throws(() => proposal(q), /Select/)
  assert.throws(
    () => A.edit(demo, [{ op: 'storyboard', options: { action: 'build', append: 1 } }]),
    /append/,
  )
  const d = {
    ...demo,
    storyboard: Array.from({ length: 59 }, (_, i) => ({ ...incoming.page.storyboard[0], id: 'step' + i })),
  }
  assert.throws(
    () => A.edit(d, [{ op: 'storyboard', ids, options: { action: 'build', mode: 'exit', append: true } }]),
    /60 steps/,
  )
})

test('Slide distance, direction and timing match the request across preview and replay', () => {
  const item = demo.things.find((o) => o.kind === 'icon'),
    id = [item.id]
  for (const [q, dx, dy, alpha] of [
    ['Slide in the selection from the left over 2 seconds', -40, 0, 0.5],
    ['Slide in the selection from the top', 0, -40, 0.5],
    ['Slide in the selection at 45° with ease out', -20 / Math.sqrt(2), -20 / Math.sqrt(2), 0.75],
    ['Slide out the selected layers to the left with ease in', -20, 0, 0.75],
    ['Slide in the selected layers at -90° with sine easing', 0, 40, 0.5],
  ]) {
    const prompt = q + ' by 80 pixels'
    assert.equal(route(prompt), 'present')
    const p = proposal(prompt, null, id)
    const actual = A.edit(demo, p.commands).doc
    const mid = S.frame(actual, 1, 0.5).things.find((o) => o.id === item.id)
    assert.ok(Math.abs(mid.x - item.x - dx) < 0.001, prompt)
    assert.ok(Math.abs(mid.y - item.y - dy) < 0.001, prompt)
    assert.ok(Math.abs(mid.opacity - alpha) < 0.001, prompt)
    assert.equal(S.info(actual).steps[1].travel, 80)
    assert.deepEqual(recipe(p.page), recipe(actual))
  }
  const p = proposal('Slide in the selection at 45° by 80 pixels', null, id)
  const clear = { op: 'storyboard', options: { action: 'update', all: true, travel: 0, direction: null } }
  assert.ok(
    A.edit(demo, [...p.commands, clear]).doc.storyboard.every(
      (s) => s.travel == null && s.direction == null,
    ),
  )
  for (const invalid of [{ travel: -1 }, { direction: 380 }, { travel: 50001 }, { ease: 'cubic' }])
    assert.throws(() =>
      A.edit(demo, [...p.commands, { ...clear, options: { ...clear.options, ...invalid } }]),
    )
})
