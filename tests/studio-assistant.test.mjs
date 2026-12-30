import assert from 'node:assert/strict'
import test from 'node:test'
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
    ['How do I draw DNA?', 'strand', 'panel:brushes'],
    ['Where are protein structures?', 'PDB', 'proteinIcon'],
    ['How can I select multiple objects?', 'Drag right', 'panel:arrange'],
    ['How can I align labels?', 'distribute', 'panel:arrange'],
    ['How do I import a ChemDraw file?', 'drawing', 'chemistry'],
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
