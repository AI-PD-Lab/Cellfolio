import assert from 'node:assert/strict'
import test from 'node:test'
import { service } from '../server/api.mjs'
import { engine as E } from '../scripts/common.mjs'
const A = E.author
const text = (id, word, x, y, fs = 20, color = '#334455', extra = {}) => ({
  kind: 'text',
  id,
  text: word,
  x,
  y,
  fs,
  w: 120,
  h: fs * 1.3,
  color,
  ...extra,
})
const page = E.validate({
  name: 'Trial',
  w: 760,
  h: 520,
  things: [
    text('first', 'Sample', -3, 16, 10, '#dddddd'),
    text('second', 'Results', 200, 40, 13),
    text('third', 'Design', 450, 29, 11),
    text('fixed', 'Fixed', 10, 130, 16, '#222222', { locked: true }),
    text('private', 'private word', 10, 150, 16, '#303030', { hidden: true }),
  ],
})
const three = ['first', 'second', 'third']
const ask = (question, mode = 'chat', ids = three, doc = page, rows) => {
  const { context, refs } = A.AssistantEdits.context(doc, ids)
  const response = A.StudioAssistant.suggest(E, { question, mode, context }, { doc, refs, rows })
  const review = response.commands?.length ? A.AssistantEdits.plan(E, doc, response.commands, refs) : null
  return { ...response, review, after: review?.doc.things }
}
const apply = (question, mode, ids, doc) => {
  const { after, text } = ask(question, mode, ids, doc)
  assert.ok(after, question + ' ' + text)
  return after
}
test('app and MCP review the same selection and preserve locked and hidden items', () => {
  const before = JSON.stringify(page)
  const { text, review, after } = ask('Align and space the selected layers')
  assert.match(text, /alignment/)
  assert.equal(new Set(after.slice(0, 3).map((o) => o.y + o.h / 2)).size, 1)
  assert.equal(after[1].x - after[0].x, after[2].x - after[1].x)
  assert.ok(review.changes.every((o) => three.includes(o.id)))
  assert.deepEqual(after.slice(3), page.things.slice(3))
  assert.equal(JSON.stringify(page), before)
  assert.equal(ask('Align left', 'edit', []).review, null)
  assert.equal(ask('Align L1 and L4 left', 'edit', [...three, 'fixed']).review, null)
  const scoped = ask('Make all labels navy', 'edit', [])
  assert.match(scoped.text, /Locked/)
  assert.ok(scoped.review.changes.every((o) => three.includes(o.id)))
  assert.equal(ask('What am I editing?', 'chat', []).text.includes('private word'), false)
})
test('numeric edits distinguish gaps, rotations, font points, object sizes and relative motion', () => {
  const space = ask('Space the labels 24 px apart')
  assert.deepEqual(
    space.commands.map((o) => o.op),
    ['distribute'],
  )
  assert.deepEqual(
    space.after.slice(0, 3).map((o) => o.fs),
    [10, 13, 11],
  )
  assert.equal(space.after[1].x - space.after[0].x, 144)
  const rotate = ask('Rotate each label 15 degrees then align their tops')
  assert.deepEqual(
    rotate.commands.map((o) => o.op),
    ['transform', 'align'],
  )
  assert.equal(rotate.commands[1].options.edge, 'top')
  assert.equal(rotate.after[1].rot, 15)
  const moved = apply('Move 9px to the right and down 16 px')
  assert.equal(moved[1].x, 209)
  assert.equal(moved[1].y, 56)
  const wide = ask('Make each label 190 px wide')
  assert.deepEqual(
    wide.commands.map((o) => o.op),
    ['resize'],
  )
  assert.equal(wide.after[1].w, 190)
  assert.equal(apply('Make the text 24px')[1].fs, 24)
  assert.equal(apply('Set the labels to 12 pt')[0].fs, 16)
  assert.equal(apply('Use a larger font')[2].fs, 13)
  assert.equal(apply('Decrease the font by 3 px')[1].fs, 10)
  assert.equal(apply('Scale by 85%')[1].w, 102)
  assert.equal(apply('Rotate 30° counterclockwise')[1].rot, -30)
  assert.equal(apply('Flip vertically')[0].flipY, true)
})
test('align a set as a unit on the page, make a grid or use a key object', () => {
  const centered = apply('Center on the page')
  const box = A.geometry.box(centered.slice(0, 3))
  assert.equal(box.x + box.w / 2, page.w / 2)
  assert.equal(box.y + box.h / 2, page.h / 2)
  assert.equal(centered[1].x - centered[0].x, 203)
  const grid = apply('Arrange in a three-column grid with 12 px spacing')
  assert.equal(grid[2].x - grid[1].x, 132)
  const equal = apply('Match heights')
  assert.equal(equal[2].h, page.things[0].h)
  const group = apply('Group the selected layers as “Test group”')
  assert.ok(group[0].group && group[0].group === group[1].group)
})
test('the assistant only proposes edits within its reviewed vocabulary', () => {
  assert.equal(apply('Replace “Sample” with “Input → Encoder”')[0].text, 'Input → Encoder')
  assert.equal(apply('Change the label to “Important”', 'edit', ['second'])[1].text, 'Important')
  const style = apply('Make the selected labels bold and teal')
  assert.equal(style[1].bold, true)
  assert.equal(style[1].color, '#16847c')
  for (const s of [
    'Never align these layers',
    'Do not change the color',
    'Align left but do not change the text',
    'Delete selected layers',
    'Lock the text and move it',
    'Run a script',
    'Delete everything then align left',
    'Change everything except the title',
    'Make the selected text blue without changing Results',
  ]) {
    const out = ask(s, 'edit')
    assert.ok(!out.commands?.length && !out.stages?.length, s)
  }
  const doc = E.validate({
    name: 'Many',
    w: 500,
    h: 400,
    things: Array.from({ length: 95 }, (_, i) => text('t' + i, 'Text', i * 2, 8)),
  })
  const out = ask('Align all labels left', 'edit', [], doc)
  assert.equal(out.review, null)
  assert.match(out.text, /smaller/)
})
test('icon, brush, solid module, shapes and diagram use native artwork', () => {
  const samples = [
    ['Add a T cell icon', 'icon', (o) => o.key === 'tc'],
    ['Insert a red circle', 'ellipse', (o) => o.color === '#dc434c'],
    ['Add a teal rounded rectangle', 'rect', (o) => o.radius > 0],
    [
      'Add a 240 x 30 rectangle at 20, 40',
      'rect',
      (o) => o.w === 240 && o.h === 30 && o.x === 20 && o.y === 40,
    ],
    ['Add a 14 base pair DNA brush', 'strand', (o) => o.duplex.sites === 14],
    ['Draw a membrane', 'strand', (o) => o.ribbon.preset === 'bilayer'],
    ['Add a model block called “Encoder”', 'text', (o) => o.text === 'Encoder'],
    ['Add a label “Input”', 'text', (o) => o.text === 'Input'],
    ['Add a blue star', 'path', (o) => o.parametric?.type === 'star'],
    [
      'Draw Input → Network → Output',
      'diagram',
      (o) => o.diagram.style === 'solid' && o.diagram.steps.length === 3,
    ],
  ]
  for (const [request, kind, predicate] of samples) {
    const layers = apply(request, 'edit').slice(page.things.length)
    assert.ok(
      layers.some((o) => o.kind === kind && predicate(o)),
      request,
    )
  }
  const arrows = apply('Connect the selected objects with arrows').slice(page.things.length)
  assert.equal(arrows.length, 2)
  assert.deepEqual(
    arrows.map((o) => [o.from, o.to]),
    [
      ['first', 'second'],
      ['second', 'third'],
    ],
  )
})
test('layout feedback and contrast changes use actual local proof measurements', () => {
  const feedback = ask('Suggest a clearer layout')
  assert.match(feedback.text, /contrast/)
  assert.match(feedback.text, /trim edge/)
  assert.ok(feedback.actions.includes('preflight'))
  const correction = apply('Fix the contrast of these labels')
  assert.ok(A.Preflight.contrast(correction[0].color, '#ffffff') >= 4.5)
  assert.deepEqual(correction.slice(1), page.things.slice(1))
  assert.doesNotMatch(ask('Check the layout', 'chat', ['second', 'third']).text, /Sample|Fixed|private/)
})
test('guide answers and draft labels are local, exact and suitable for review', () => {
  for (const [question, part, action] of [
    ['How do I animate a graph?', 'step', 'figureSteps'],
    ['How do I move an icon along a path?', 'step', 'figureSteps'],
    ['How do I warp text?', 'warp letters', 'typeWarp'],
    ['How do I draw DNA?', 'strand', 'panel:brushes'],
    ['Where are protein structures?', 'PDB', 'proteinIcon'],
    ['How can I select multiple objects?', 'Drag right', 'panel:arrange'],
    ['How can I align labels?', 'distribute', 'panel:arrange'],
    ['How do I import a ChemDraw file?', 'CDXML', 'chemistry'],
    ['How do I edit a photo?', 'layers', 'imageLab'],
  ]) {
    const answer = ask(question)
    assert.ok(answer.text.toLowerCase().includes(part.toLowerCase()), question + ' ' + answer.text)
    assert.ok(answer.actions.includes(action), question + ' ' + answer.actions)
    assert.ok(answer.actions.every((id) => A.StudioAssistant.canOpen(id)))
    assert.equal(answer.review, null)
  }
  for (const id of [
    'saveCopy',
    'delete',
    'group',
    'javascript:EDIT',
    'liveChem',
    'livePy',
    'mine:35',
    'icon:tc',
    'export',
  ])
    assert.equal(A.StudioAssistant.canOpen(id), false)
  const d = ask('Draft DNA → RNA → protein')
  assert.deepEqual(
    d.stages.map((o) => o.label),
    ['DNA', 'RNA', 'protein'],
  )
  assert.equal(ask('Draft a diagram of a classifier').generate, 'draft')
  assert.equal(ask('Suggest one short title').generate, 'chat')
  const shorter = ask('Shorten my figure labels', 'edit', [])
  assert.equal(shorter.generate, 'edit')
  assert.deepEqual(
    JSON.parse(shorter.context).layers.map((l) => l.ref),
    ['L1', 'L2', 'L3'],
  )
})

function connected(localAI) {
  const records = new Map()
  const api = service(
    { ...E, localAI },
    {
      write: async (r) => records.set(r.id, structuredClone(r)),
      read: async (k) => structuredClone(records.get(k)),
    },
    'http://127.0.0.1:4173',
  )
  return { api, records }
}
test('assist_figure returns real layer IDs, previewable commands and no saved revision', async () => {
  const { api, records } = connected()
  const { id } = await api.execute('import_figure', { project: page })
  const before = JSON.stringify(records.get(id))
  const args = { id, ids: three, question: 'Align left', mode: 'edit', preview: true }
  const changes = await api.execute('assist_figure', args)
  assert.equal(changes.saved, false)
  assert.equal(changes.modelAvailable, false)
  assert.deepEqual(changes.commands[0].ids, three)
  assert.ok(changes.changes.length >= 2)
  assert.match(changes.preview, /^data:image\/png;base64,iVBOR/)
  const dry = await api.execute('edit_figure', {
    id,
    commands: changes.commands,
    board: changes.board,
    dryRun: true,
  })
  assert.equal(dry.dryRun, true)
  assert.equal(records.size, 1)
  assert.equal(JSON.stringify(records.get(id)), before)
  for (const input of [
    { ids: ['private'] },
    { ids: ['missing'] },
    { ids: ['first', 'first'] },
    { question: '' },
    { mode: 'apply' },
    { provider: 'codex' },
    { question: 'a'.repeat(1601) },
  ])
    await assert.rejects(api.execute('assist_figure', { ...args, ...input }))
  const { id: child } = await api.execute('edit_figure', { id, commands: changes.commands })
  assert.notEqual(child, id)
  assert.deepEqual(
    records
      .get(child)
      .doc.things.slice(0, 3)
      .map((o) => o.x),
    [-3, -3, -3],
  )
  assert.equal(JSON.stringify(records.get(id)), before)
})
test('assist_figure supplies draft, tool and metadata through the normal MCP protocol', async () => {
  const { api, records } = connected(E.localAI)
  const { result } = await api.rpc({ method: 'tools/list', id: 1 })
  const tool = result.tools.find((o) => o.name === 'assist_figure')
  assert.ok(tool.annotations.readOnlyHint && !tool.annotations.openWorldHint)
  const draft = await api.execute('assist_figure', {
    question: 'Draft Image → Encoder → Classifier',
    useModel: false,
  })
  assert.deepEqual(
    draft.draft.stages.map((s) => s.icon),
    ['ml_image', 'ml_encoder', 'ml_probability'],
  )
  const stages = await api.execute('assist_figure', {
    question: 'Input image → Feature extraction → Classification output',
    useModel: false,
  })
  assert.deepEqual(
    stages.figure.steps.map((o) => o.icon),
    ['ml_image', 'ml_maps', 'ml_probability'],
  )
  assert.ok(draft.commands[0].op === 'diagram')
  const check = await api.execute('edit_figure', { commands: draft.commands, dryRun: true })
  assert.equal(check.count, 1)
  const topic = await api.execute('assist_figure', { question: 'How can I import a ChemDraw file?' })
  assert.equal(topic.topic, 'chemical')
  assert.ok(topic.tools.some((t) => t.mcp.name === 'draw_chemical'))
  assert.match(topic.text, /CDXML/)
  const response = await api.rpc({
    method: 'tools/call',
    id: 2,
    params: { name: 'assist_figure', arguments: { question: 'Add a red rectangle', preview: true } },
  })
  assert.ok(response.result.content.some((m) => m.type === 'image' && m.data.startsWith('iVBOR')))
  assert.equal(records.size, 0)
})
test('the MCP model has no hidden labels, paths, sheets, image pixels or unreviewed changes', async () => {
  let prompt,
    calls = 0
  const { api, records } = connected({
    available: () => true,
    respond: async (req) => {
      calls++
      prompt = req
      if (req.edit) return { commands: [{ op: 'delete', ids: ['L1'] }] }
      return { text: 'Short caption' }
    },
  })
  const { id } = await api.execute('import_figure', { project: page })
  const request = { id, ids: ['first'], question: 'Suggest one short title' }
  const disabled = await api.execute('assist_figure', { ...request, useModel: false })
  assert.equal(disabled.source, 'tools')
  assert.equal(calls, 0)
  const out = await api.execute('assist_figure', request)
  assert.equal(calls, 1)
  assert.equal(out.source, 'on-device model')
  assert.match(prompt.context, /Sample/)
  assert.doesNotMatch(prompt.context, /private word|Fixed|Results|first|bytes|src|sheets|file:/)
  await assert.rejects(
    api.execute('assist_figure', { id, question: 'Shorten the labels', ids: three, mode: 'edit' }),
    /supported/,
  )
  assert.equal(records.size, 1)
})

test('The local assistant proposes matched graph layouts and offers analysis guides without sending worksheet content', async () => {
  const { readFile } = await import('node:fs/promises')
  const matched = E.validate(
    JSON.parse(await readFile(new URL('../examples/paired-tasks.cellfolio', import.meta.url), 'utf8')),
  )
  const graphs = matched.things.filter((o) => o.chart),
    ids = graphs.map((o) => o.id)
  const { refs, context } = A.AssistantEdits.context(matched, ids)
  assert.ok(!context.includes('S01'))
  const unmatch = ask('Unlink the selected graphs', 'chat', ids, matched)
  assert.ok(unmatch.after.filter((o) => o.chart).every((o) => !o.plotGroup))
  const doc = unmatch.review.doc
  const steps = ask('Match the selected graphs in a row and share the Y axis', 'chat', ids, doc)
  assert.equal(steps.commands[0].op, 'matchGraphs')
  assert.equal(steps.commands[0].options.area, 'selection')
  assert.equal(steps.review.changes.length, 3)
  assert.ok(
    steps.after.filter((o) => o.chart).every((o) => o.plotGroup.x === 'none' && o.plotGroup.y === 'union'),
  )
  const shared = ask('Link both axes', 'chat', ids, doc)
  assert.ok(
    shared.after
      .filter((o) => o.chart)
      .every((o) => o.plotGroup.x === 'union' && o.plotGroup.y === 'union'),
  )
  assert.equal(ask('Match the plot areas', 'edit', ids, doc).commands[0].options.layout, 'keep')
  const grid = ask('Match the plots in a grid with two columns and a gap of 15 px', 'chat', ids, doc)
    .commands[0]
  assert.equal(grid.options.columns, 2)
  assert.equal(grid.options.gap, 15)
  assert.equal(ask('How do I match graphs?', 'chat', ids, doc).review, null)
  assert.equal(ask('Match graphs to the reference', 'chat', ids, doc).review, null)
  assert.throws(
    () =>
      A.AssistantEdits.plan(
        E,
        matched,
        [{ op: 'matchGraphs', ids: [...refs.keys()], options: { x: 'reference' } }],
        refs,
      ),
    /narrow/,
  )
  assert.throws(() => ask('Match plots', 'edit', ids.slice(0, 2), matched), /unselected/)
  for (const [question, expected] of [
    ['How can I set category order for paired profiles?', /visit|subject/i],
    ['Show me an analysis of competing risks', /event|incidence/i],
    ['Help me choose planned comparisons', /comparison/i],
  ])
    assert.match(ask(question, 'chat', ids, doc).text, expected)
})

test('The same chat handles subject requests, action verbs and questions without a selector', () => {
  const skill = (question) => A.StudioAssistant.route({ question }).skill
  for (const q of [
    'Can you build a figure comparing two groups?',
    'Turn this into a diagram',
    'Draw a 3-stage figure about stem cells',
    'I would like a model diagram of the steps',
    'Input → Encoder → Classifier',
    '/build DNA, RNA, protein',
  ])
    assert.equal(skill(q), 'build', q)
  for (const q of [
    'How can I build a diagram?',
    'What does DNA → RNA mean?',
    'Change “A → B” to “A B”',
    'Add a model block called “Encoder”',
    'Set my figure title to “Draft”',
    'Make the selected figure larger',
    'Make the selection blue on this figure',
    'Change the title of the selected diagram',
  ])
    assert.notEqual(skill(q), 'build', q)
  for (const q of [
    'Build me a figure of DNA, RNA, and protein?',
    'Please draw a pathway from DNA to RNA to protein.',
    '/build DNA\nRNA\nprotein',
    'Workflow: DNA then RNA then protein',
  ]) {
    assert.deepEqual(
      ask(q).stages?.map((s) => s.label),
      ['DNA', 'RNA', 'protein'],
      q,
    )
  }
  assert.equal(ask('/check').review, null)
  assert.ok(ask('/edit Align the labels along their top edge').review)
  assert.ok(ask('/find DNA brush').actions?.length)
})
test('MCP chooses the build skill, returns an editable recipe and renders the same diagram as the app', async () => {
  const api = service(E, {}, 'http://127.0.0.1:4173')
  const result = await api.execute('assist_figure', {
    question: 'Build a teal cycle of DNA → RNA → protein',
    preview: true,
    useModel: false,
  })
  assert.equal(result.skill, 'build')
  assert.equal(result.figure.layout, 'cycle')
  assert.equal(result.figure.palette, 'teal')
  assert.deepEqual(
    result.figure.steps.map((o) => o.label),
    ['DNA', 'RNA', 'protein'],
  )
  const fig = E.compose(result.figure)
  const expected = await E.graphics().png(fig, { width: 1080 })
  assert.ok(result.preview.endsWith(expected.bytes))
  assert.equal(result.saved, false)
  const use = await api.execute('assist_figure', {
    question: 'Input, Encoder and Classifier',
    skill: 'build',
  })
  assert.equal(use.figure.steps.length, 3)
  await assert.rejects(api.execute('assist_figure', { question: 'hi', skill: 'other' }))
})

test('Build from selected layers reads exact icons and labels in order and asks about ambiguous input', async () => {
  const things = ['tum', 'tc', 'b357'].map((key, i) => ({
    kind: 'icon',
    key,
    id: 'art' + i,
    x: 650 - 247 * i,
    y: 60 - i * 10,
    w: 165,
    h: 165,
  }))
  const project = E.validate({
    name: 'Trial',
    w: 900,
    h: 610,
    things: [
      ...things,
      text('t1', 'DNA', 310, 330),
      text('t2', 'RNA', 512, 330),
      text('t3', 'Protein', 134, 430),
    ],
  })
  const api = service(E, { read: async () => ({ doc: project }) }, 'http://127.0.0.1:4173')
  const draft = (question, ids) =>
    api.execute('assist_figure', {
      id: '1770000000000-00000000-0000-4000-8000-000000000000',
      question,
      ids,
      useModel: false,
    })
  const icons = things.map((s) => s.id)
  const labels = ['t3', 't2', 't1']
  for (const q of [
    'Turn my selected icons into a workflow',
    'Build a figure from my selection',
    'Use the selected items to create a diagram',
    '/build selection',
  ]) {
    const r = await draft(q, icons)
    assert.equal(r.skill, 'build')
    assert.deepEqual(
      r.figure.steps.map((o) => o.icon),
      ['b357', 'tc', 'tum'],
    )
    assert.deepEqual(
      r.figure.steps.map((o) => o.label),
      ['B cell', 'T cell', 'Tumor cell'],
    )
  }
  const mixed = await draft('Build a figure from my selection', [...icons, ...labels])
  assert.match(mixed.text, /both icons and text/)
  assert.equal(mixed.commands, undefined)
  const fromText = await draft('Turn these selected labels into a cycle', [...icons, ...labels])
  assert.deepEqual(
    fromText.draft.stages.map((s) => s.title),
    ['DNA', 'RNA', 'Protein'],
  )
  assert.equal(fromText.figure.layout, 'cycle')
  assert.match((await draft('Turn the selection into a diagram', [])).text, /Select two to eight/)
  assert.notEqual((await draft('How can I build a diagram from the selection?', icons)).skill, 'build')
  assert.equal(things[0].key, 'tum')
})
test('MCP can revise, branch and reorder a draft without a save or a model', async () => {
  const api = service(E, {}, 'http://127.0.0.1:4173')
  const draft = (question, previousFigure, options = {}) =>
    api.execute('assist_figure', {
      question,
      ...(previousFigure ? { previousFigure } : {}),
      useModel: false,
      ...options,
    })
  const a = await draft('Build a figure showing Image → Encoder → Classifier')
  const b = await draft('Swap steps 1 and 2', a.figure)
  assert.deepEqual(
    b.figure.steps.map((o) => o.label),
    ['Encoder', 'Image', 'Classifier'],
  )
  assert.equal(b.figure.name, 'Encoder to Classifier')
  assert.equal(a.figure.steps[0].label, 'Image')
  const c = await draft('Move the last step before step 1', b.figure)
  assert.deepEqual(
    c.figure.steps.map((o) => o.label),
    ['Classifier', 'Encoder', 'Image'],
  )
  const d = await draft('Change the icon for step 2 to DNA', a.figure)
  assert.equal(d.figure.steps[1].icon, 'dna')
  assert.equal(d.figure.steps[1].label, 'Encoder')
  assert.equal(d.figure.steps[0].icon, a.figure.steps[0].icon)
  const e = await draft('Use the teal palette', d.figure)
  const f = await draft('Change the draft title to “My model”', e.figure)
  const g = await draft('Make it a cycle', f.figure, { preview: true })
  assert.equal(g.figure.name, 'My model')
  assert.equal(g.figure.palette, 'teal')
  assert.equal(g.figure.layout, 'cycle')
  assert.equal(g.figure.steps[1].icon, 'dna')
  assert.equal(g.saved, false)
  assert.equal(g.source, 'tools')
  assert.equal(g.skill, 'build')
  assert.ok(g.preview.endsWith((await E.graphics().png(E.compose(g.figure), { width: 1080 })).bytes))
  assert.match((await draft('Move step 8 after step 1', a.figure)).text, /Name a stage/)
  assert.equal((await draft('Delete all labels in the current selection', a.figure)).commands, undefined)
  await assert.rejects(
    draft('Swap stages 1 and 2', {
      ...a.figure,
      steps: [{ label: 'ignored', icon: 'bad' }, a.figure.steps[1]],
    }),
  )
  await assert.rejects(draft('Swap stages 1 and 2', a.figure, { skill: 'edit' }))
})

test('Editable laboratory drawings and preview-only brush copies use the same commands as the editor', async () => {
  const base = E.validate({ name: 'Lab drawings', w: 820, h: 580, things: [] })
  const edit = (prompt, doc = base) =>
    ask(prompt, 'chat', doc.things.length ? [doc.things.at(-1).id] : [], doc)
  const plate = edit('Add a 24-well plate with A1:B3 in teal and C4 in orange').review.doc
  const wells = plate.things[0].illustration.wells
  assert.equal(wells.A1, '#16847c')
  assert.equal(wells.C4, '#e27c36')
  assert.equal(Object.keys(wells).length, 7)
  const resize = edit('Make the plate 8 rows by 12 columns', plate).review.doc
  const next = edit('Fill D1 through D12 with #00ccaa and H6:G2 dark blue', resize).review.doc
  assert.equal(next.things[0].illustration.wells.D12, '#00ccaa')
  assert.equal(next.things[0].illustration.wells.H5, '#143779')
  assert.equal(next.things[0].illustration.wells.G2, '#143779')
  const reset = edit('Restore wells D1:D8', next).review.doc
  assert.equal(reset.things[0].illustration.wells.D2, undefined)
  assert.equal(reset.things[0].illustration.wells.D9, '#00ccaa')
  assert.equal(edit('Fill P7 with teal', plate).review, null)
  assert.equal(edit('Fill A1 through A12 blue', plate).review, null)
  assert.equal(edit('Do not paint wells A1:B3 green', plate).review, null)
  assert.equal(edit('How can I color row B?', plate).review, null)
  assert.equal(ask('Paint A1:B2 red', 'chat', [], plate).review, null)
  assert.equal(edit('Make a 96-well plate', plate).after.length, 2)
  const tube = edit('Add a hinged tube half full with blue liquid').review.doc
  assert.equal(tube.things[0].illustration.values.level, 50)
  assert.equal(tube.things[0].illustration.colors.feature, '#3069d2')
  assert.equal(edit('Set the liquid level to 75%', tube).after[0].illustration.values.level, 75)
  assert.equal(edit('Open the lid to 88 degrees', tube).after[0].illustration.values.opening, 88)
  assert.equal(edit('Fill the tube with 30µL', tube).review, null)
  assert.equal(edit('Add a test tube -20% full').review, null)
  assert.equal(edit('Set the liquid level to 112%', tube).review, null)
  const antibody = edit('Draw an adjustable antibody').after[0]
  assert.equal(antibody.key, 'bio_antibody')
  const brush = edit('Draw a synaptic contacts brush').review.doc
  const copy = edit('Make the third bouton orange and 20% larger', brush).review.doc
  const changed = copy.things[0].ribbon.tracks[3].copies[0]
  assert.equal(changed.size, 1.2)
  assert.equal(changed.color, '#e27c36')
  const again = edit('Rotate copy 3 on layer 4 by 23 degrees', copy).review.doc
  assert.equal(again.things[0].ribbon.tracks[3].copies[0].turn, 23)
  const moved = edit('Move the third copy on layer 4 to 52%', again).review.doc
  assert.equal(moved.things[0].ribbon.tracks[3].copies[0].position, 0.52)
  assert.equal(edit('Make the third copy purple', brush).review, null)
  assert.equal(edit('Change copy 9 on layer 4 to orange', brush).review, null)
  assert.deepEqual(edit('Restore copy 3 on layer 4', moved).review.doc, brush)
  assert.equal(base.things.length, 0)
})
test('assist_figure resolves selected plate and brush IDs without saving, and rejects structural replacements', async () => {
  const { records, api } = connected()
  const { id } = await api.execute('edit_figure', {
    commands: [
      { op: 'illustration', options: { preset: 'bio_plate96', id: 'plate' } },
      { op: 'bioBrush', options: { preset: 'synapticContacts', id: 'syn' } },
    ],
  })
  const original = structuredClone(records.get(id))
  const paint = await api.execute('assist_figure', {
    id,
    ids: ['plate'],
    question: 'Paint wells C1:C5 purple and row H #765432',
    preview: true,
  })
  assert.equal(paint.saved, false)
  assert.deepEqual(paint.commands[0].ids, ['plate'])
  assert.equal(paint.commands[0].options.wells.H11, '#765432')
  assert.ok(paint.preview.startsWith('data:image/png;base64,'))
  const brush = await api.execute('assist_figure', {
    id,
    ids: ['syn'],
    question: 'Make the third bouton 25% larger',
  })
  assert.equal(brush.commands[0].options.values.size, 1.25)
  assert.equal(brush.commands[0].options.index, 3)
  assert.equal(brush.commands[0].options.copy, 2)
  assert.deepEqual(records.get(id), original)
  assert.equal(records.size, 1)
  const refs = new Map([['L1', 'plate']])
  for (const op of ['illustration', 'bioBrush']) {
    for (const action of ['change', 'reset', 'release', 'remove', 'resetCopies'])
      assert.throws(() => A.AssistantEdits.validate(A, [{ op, ids: ['L1'], options: { action } }], refs))
  }
  assert.throws(() =>
    A.AssistantEdits.validate(
      A,
      [{ op: 'bioBrush', ids: ['L1'], options: { action: 'editCopy', values: { hidden: true } } }],
      refs,
    ),
  )
})

test('Display edits keep distinct per-layer channels and preserve earlier appearance controls', () => {
  const base = ask('Set red levels from 12 to 220', 'chat', ['second'])
  const next = ask('Set blue channel gamma to 1.4', 'chat', three, base.review.doc)
  assert.equal(next.commands.length, 2)
  assert.ok(next.commands.every((c) => c.op === 'appearance'))
  assert.equal(next.after[1].appearance.effects.length, 1)
  assert.equal(next.after[1].appearance.effects[0].channels.red[1], 220 / 255)
  assert.equal(next.after[0].appearance.effects[0].channels.red, undefined)
  assert.equal(next.after[1].appearance.effects[0].channels.blue[2], 1.4)
  assert.ok(!next.after[3].appearance && !next.after[4].appearance)
  const revised = ask('Set adjustment 1 opacity to 40%', 'chat', ['second'], next.review.doc)
  assert.equal(revised.after[1].appearance.effects[0].opacity, 0.4)
  const applied = (q) => ask(q, 'chat', ['second']).after[1].appearance.effects[0]
  assert.equal(applied('Set the red curve to map 110 to 150').channels.red[1][1], 150 / 255)
  assert.equal(applied('Increase contrast by 15%').contrast, 1.15)
  assert.equal(applied('Add a blue outer glow with 35% opacity').opacity, 0.35)
  assert.equal(applied('Add a teal color overlay with 20% opacity').blend, undefined)
  assert.equal(applied('Set exposure to −0.5 EV').stopsEV, -0.5)
  assert.equal(applied('Add an S-curve').channels.rgb.length, 4)
  assert.equal(applied('Add a live Gaussian blur of 5 px and preserve transparency').preserveAlpha, true)
  assert.equal(applied('Set live blur to 3.5 px').blur, 3.5)
  assert.equal(applied('Set input gamma to 2.2').workingGamma, 2.2)
  assert.equal(applied('Set output gamma to 1.1').gamma, 1.1)
  assert.equal(applied('Raise exposure by 0.5 in the shadows').range.high, 0.25)
  assert.equal(applied('Add an S-curve to the highlights').range.low, 0.75)
  assert.equal(applied('Increase contrast by 10% only in the blue hues').range.center, 230)
  assert.equal(applied('Set exposure to 0.6 EV for hue 210 ±20').range.radius, 20)
  assert.equal(applied('Apply a blue color overlay in brightness from 10 to 95').range.high, 95 / 255)
  const limited = ask('Limit adjustment 1 to midtones', 'chat', ['second'], revised.review.doc)
  assert.equal(limited.after[1].appearance.effects[0].range.low, 0.35)
  const all = ask('Apply effect 1 to the whole layer', 'chat', ['second'], limited.review.doc)
  assert.ok(!all.after[1].appearance.effects[0].range)
  for (const s of [
    'Set exposure to 1 only in the dots',
    'Limit effect 1 to hue 498',
    'Apply gamma 1.4 only to shadows and highlights',
  ])
    assert.ok(!ask(s, 'chat', ['second'], limited.review.doc).commands?.length, s)
  assert.equal(applied('Posterize with 6 levels').steps, 6)
  assert.equal(applied('Add a gradient map from #16163b to #ffd95c').map[1][1], '#ffd95c')
  for (const s of [
    'Set red levels from 230 to 20',
    'Set green gamma to 100',
    'How do I edit levels?',
    'Never add an S-curve',
    'Set adjustment 7 opacity to 30%',
  ])
    assert.ok(!ask(s).commands?.length, s)
})
test('assist_figure shares the same correction controls and cannot replace masks or pass hidden values', async () => {
  const { records, api } = connected()
  const { id } = await api.execute('import_figure', { project: page })
  const original = structuredClone(records.get(id))
  const result = await api.execute('assist_figure', {
    id,
    ids: three,
    question: 'Add an S-curve',
    preview: true,
  })
  assert.equal(result.saved, false)
  assert.equal(result.commands.length, 1)
  assert.deepEqual(result.commands[0].ids, three)
  assert.equal(result.commands[0].options.values.kind, 'curves')
  assert.ok(result.preview.startsWith('data:image/png;base64,'))
  assert.deepEqual(records.get(id), original)
  const { refs } = A.AssistantEdits.context(page, ['first'])
  for (const o of [
    { action: 'set', values: {} },
    { action: 'clear', section: 'masks' },
    { action: 'add', section: 'masks', values: { kind: 'image' } },
    { action: 'add', section: 'effects', values: { kind: 'invert', hidden: true } },
    {
      action: 'add',
      section: 'effects',
      values: {
        kind: 'curves',
        channels: {
          red: [
            [0, 0],
            [1, 'file:private'],
          ],
        },
      },
    },
    { action: 'update', section: 'effects', index: 0, values: { kind: 'invert' } },
  ])
    assert.throws(() =>
      A.AssistantEdits.plan(E, page, [{ op: 'appearance', ids: ['L1'], options: o }], refs),
    )
})

const scientificLabels = E.validate({
  ...page,
  things: [
    text('legend', 'Area (unit) · signal · H2O · Ca2+ · p', 30, 20, 22, '#224259', {
      w: 670,
      h: 126,
      family: 'Georgia',
    }),
    text('panel', 'Area (unit) / Area (unit)', 30, 160, 20, '#303155', {
      w: 650,
      h: 180,
      typeset: { font: 'inter', marks: [{ start: 6, end: 10, style: { color: '#bb2244' } }] },
    }),
    ...page.things.slice(-2),
  ],
})
const legend = (q) => ask(q, 'chat', ['legend'], scientificLabels)
test('Label edits keep quoted case, inherited styles and Unicode offsets and resolve unit names offline', () => {
  const original = structuredClone(scientificLabels)
  for (const [name, value] of [
    ['the plus minus symbol', '±'],
    ['the Greek letter alpha', 'α'],
    ['lowercase sigma', 'σ'],
    ['uppercase sigma', 'Σ'],
    ['U+03B1', 'α'],
    ['µm', 'µm'],
    ['uM', 'µM'],
    ['um2', 'µm²'],
    ['Greek letter lambda', 'λ'],
    ['thin space', ' '],
    ['“ (µg)”', ' (µg)'],
  ]) {
    const s = legend('Append ' + name)
    assert.equal(s.after?.[0].text, original.things[0].text + value, name + ' ' + s.text)
    assert.equal(s.after[0].typeset, undefined)
  }
  assert.equal(legend('Prepend Δ').after[0].text, 'Δ' + original.things[0].text)
  assert.ok(legend('Insert U+03B1 before “signal”').after[0].text.includes('αsignal'))
  assert.ok(legend('Add plus minus after "signal"').after[0].text.includes('signal±'))
  const unit = ask(
    'Replace all “unit” with square micrometre',
    'chat',
    ['legend', 'panel'],
    scientificLabels,
  )
  assert.equal(unit.commands.length, 3)
  assert.equal(unit.after[1].text, 'Area (µm²) / Area (µm²)')
  assert.deepEqual(unit.after[1].typeset.marks, [{ start: 6, end: 9, style: { color: '#bb2244' } }])
  assert.deepEqual(scientificLabels, original)
  for (const q of [
    'Append an arrow',
    'Insert sigma before “Signal”',
    'Subscript “2”',
    'Subscript “2” in “h2o”',
    'Replace “unit” with U+110000',
    'Do not append "7"',
    'Make “Signal” bold',
    'Append ' + 'x'.repeat(122),
  ])
    assert.ok(!legend(q).commands?.length, q)
  assert.match(legend('Append an arrow').text, /Unicode/)
  assert.match(legend('How can I insert a symbol?').text, /Text studio/)
  for (const ids of [[], ['legend', 'fixed'], ['fixed'], ['private']])
    assert.ok(!ask('Append µm', 'chat', ids, scientificLabels).commands?.length)
})
test('Formatting a quoted substring leaves nearby digits and the base text unchanged', () => {
  const check = (q, what, flag, at = 0) => {
    const source = scientificLabels.things[0].text
    const v = legend(q).after?.[0]
    assert.equal(v?.text, source, q)
    const start = source.indexOf(what, at)
    assert.deepEqual(
      v.runs.filter((r) => r[2]),
      [[start, start + what.length, flag]],
    )
  }
  check('Subscript “2” in “H2O”', '2', 16)
  check('Subscript 2 in H2O', '2', 16)
  check('Superscript the “2+” in “Ca2+”', '2+', 8)
  check('Make “p” italic', 'p', 2)
  check('Underline ‘Area’', 'Area', 4)
  check('Bold “p”', 'p', 1)
  const both = legend('Make all “2” superscript')
  assert.equal(both.commands.length, 2)
  assert.equal(both.after[0].runs.filter((r) => r[2] === 8).length, 2)
  for (const [q, style] of [
    ['Use small caps for “signal”', { case: 'smallCaps' }],
    ['Make “signal” blue', { color: '#3069d2' }],
    ['Highlight “signal” in yellow', { highlight: '#f3c64a' }],
    ['Make “signal” italic and dark blue', { color: '#143779' }],
  ]) {
    const o = legend(q).after?.[0]
    assert.equal(o?.typeset.font, 'serif', q)
    const start = o.text.indexOf('signal')
    assert.deepEqual(o.typeset.marks, [{ start, end: start + 6, style }])
    assert.equal(o.text, scientificLabels.things[0].text)
    assert.equal(o.color, scientificLabels.things[0].color)
  }
})
test('Reviewed symbol edits and range marks share the MCP preview and leave the project unchanged', async () => {
  const { records, api } = connected()
  const { id } = await api.execute('import_figure', { project: scientificLabels })
  const original = structuredClone(records.get(id))
  for (const question of [
    'Use small caps for “signal”',
    'Replace “unit” with square micrometre',
    'Subscript 2 in H2O',
  ]) {
    const result = await api.execute('assist_figure', { id, ids: ['legend'], question, preview: true })
    assert.equal(result.saved, false)
    assert.equal(result.commands.length, 1)
    assert.deepEqual(result.commands[0].ids, ['legend'])
    assert.ok(result.preview.startsWith('data:image/png;base64,'))
    assert.deepEqual(records.get(id), original)
  }
  const doc = E.validate({ ...page, things: [text('icon', '🧪 + µg', 40, 45)] })
  const { refs } = A.AssistantEdits.context(doc, ['icon'])
  const plan = (options, op = 'typeset') =>
    A.AssistantEdits.plan(E, doc, [{ op, ids: ['L1'], options }], refs)
  for (const options of [
    { action: 'plain' },
    { action: 'outlines' },
    { action: 'insert', text: 'Hi', start: 1 },
    { action: 'insert', text: 'A', from: 'L1' },
    { action: 'insert', text: 'data:abc' },
    { action: 'insert', text: 'hello\nworld' },
    { action: 'range', start: 0, end: 2, style: { font: 'sans', scriptSrc: 'no' } },
    { action: 'range', start: 0, end: 2, style: { bold: true } },
    { action: 'range', start: 0, end: 2, style: { font: 'mono' }, clear: true },
    { action: 'range', style: { color: '#006666' } },
  ])
    assert.throws(() => plan(options), undefined, JSON.stringify(options))
  assert.throws(() => plan({ start: 0, end: 1, script: 'sub' }, 'textRange'), /whole Unicode/)
  assert.equal(plan({ action: 'insert', text: '°', start: 2 }).doc.things[0].text, '🧪° + µg')
})

test('Chat revises positioned overlays separately from tonal gradient maps', () => {
  const first = ask('Apply a gradient overlay from teal through blue to #aa55dd in multiply mode', 'chat', [
    'second',
  ])
  const value = first.after[1].appearance.effects[0]
  assert.equal(value.kind, 'gradientOverlay')
  assert.equal(value.blend, 'multiply')
  assert.equal(value.stops.length, 3)
  assert.equal(value.stops.at(-1)[1], '#aa55dd')
  const curved = ask('Set the gradient overlay to conical', 'chat', ['second'], first.review.doc)
  const faded = ask('Set the gradient overlay opacity to 60%', 'chat', ['second'], curved.review.doc)
  const [effect] = faded.after[1].appearance.effects
  assert.equal(faded.after[1].appearance.effects.length, 1)
  assert.equal(effect.type, 'conical')
  assert.equal(effect.opacity, 0.6)
  assert.equal(effect.blend, 'multiply')
  assert.equal(
    ask('Apply a gradient overlay from blue to purple in Color mode', 'chat', ['second']).after[1]
      .appearance.effects[0].blend,
    'color',
  )
  assert.deepEqual(effect.stops, value.stops)
  assert.equal(
    ask('Add a radial gradient overlay to the highlights', 'chat', ['second']).after[1].appearance
      .effects[0].range.low,
    0.75,
  )
  for (const q of [
    'What is a gradient overlay?',
    'Add a gradient overlay with #777777',
    'Add a vertical horizontal gradient overlay',
    'Add a 850 degree gradient overlay',
  ])
    assert.ok(!ask(q, 'chat', ['second']).commands?.length, q)
})
