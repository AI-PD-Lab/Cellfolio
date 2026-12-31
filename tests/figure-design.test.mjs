import test from 'node:test'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'

const K = E.FigureDesign,
  A = E.author
const names = Object.keys(K.layouts),
  frames = Object.keys(K.frames)
const draft = (n = 5, add = false) => ({
  name: 'Image to prediction',
  palette: 'ocean',
  layout: 'pathway',
  steps: Array.from({ length: n }, (_, i) => ({
    label: [
      'Image',
      'Pixel values',
      'Patches',
      'Linear projection',
      'Position embedding',
      'Self attention',
      'MLP',
      'Class probabilities',
    ][i],
    icon: ['ml_image', 'ml_vit', 'ml_transformer', 'ml_mlp'][i % 4],
    ...(add ? { detail: 'A short editable line with an explanation for stage ' + (i + 1) } : {}),
  })),
})
const overlap = (p, q) => p.x < q.x + q.w && p.x + p.w > q.x && p.y < q.y + q.h && p.y + p.h > q.y
const checkPage = (d, n, layout) => {
  const layers = d.things,
    labels = layers.filter((o) => o.kind === 'text'),
    icons = layers.filter((o) => o.kind === 'icon')
  assert.equal(icons.length, n)
  assert.equal(
    layers.filter((o) => o.kind === 'arrow').length,
    K.parallel.includes(layout) ? 0 : layout === 'cycle' ? n : n - 1,
  )
  for (const o of layers) {
    assert.ok(
      o.x >= 0 && o.y >= 0 && o.x + o.w <= d.w && o.y + o.h <= d.h,
      layout + ' ' + n + ' ' + o.kind + ' ' + o.text,
    )
    assert.equal(o.opacity, 1)
  }
  for (const o of labels)
    assert.ok(![...labels, ...icons].some((p) => p !== o && overlap(p, o)), layout + ' ' + n + ' ' + o.text)
}
test('Ten layout choices, four frame styles and 2–8 stages keep each label and icon inside the page', () => {
  assert.equal(names.length, 10)
  for (const layout of names)
    for (let n = 2; n <= 8; n++)
      for (const frame of frames) {
        const f = { ...draft(n, true), layout, frame }
        const d = E.validate(E.compose(f))
        checkPage(d, n, layout)
        const steps = A.Storyboard.auto(d)
        assert.deepEqual(
          steps.map((v) => v.name),
          f.steps.map((v) => v.label),
          layout,
        )
        for (const [i, s] of steps.entries()) {
          const chosen = d.things.filter((o) => s.layers.includes(o.id))
          assert.deepEqual(
            chosen.filter((o) => o.kind === 'icon').map((o) => o.key),
            f.steps.slice(0, i + 1).map((o) => o.icon),
          )
          assert.ok(chosen.every((o) => o.figStage.step <= i + 1))
        }
        const frames = d.things.filter((o) => (o.kind === 'rect' || o.kind === 'ellipse') && o.w > 20)
        if (frame === 'none') assert.equal(frames.length, 0)
        else {
          assert.equal(frames.length, n)
          if (frame === 'outline') assert.ok(frames.every((o) => o.noFill && o.stroke))
        }
      }
})
test('Long multilingual labels and optional explanations stay separate and editable', () => {
  const f = draft(8, true)
  f.name = 'W'.repeat(80)
  for (const [i, s] of f.steps.entries()) {
    s.label = i % 2 ? 'M'.repeat(48) : 'β cell 🔬 測定結果と比較 · memory population'
    s.detail = 'H'.repeat(64)
  }
  for (const layout of names) {
    const d = E.validate(E.compose({ ...f, layout }))
    checkPage(d, 8, layout)
    for (const o of d.things.filter((o) => o.kind === 'text')) {
      const points = [0, ...(o.wraps || []), o.text.length]
      for (let j = 1; j < points.length; j++)
        assert.ok(o.text.slice(points[j - 1], points[j]).isWellFormed())
    }
  }
})
test('Comparisons never turn into sequences and alternative layouts preserve all stage icons and titles', () => {
  for (const layout of names) {
    const f = { ...draft(), layout }
    const options = K.alternatives(f)
    assert.equal(new Set(options.map((o) => o.label)).size, 3)
    assert.equal(options[0].figure.layout, layout)
    for (const { figure: g } of options) {
      assert.deepEqual(f.steps, g.steps)
      assert.equal(f.name, g.name)
      if (K.parallel.includes(layout)) assert.ok(K.parallel.includes(g.layout))
      else if (['cycle', 'split', 'merge'].includes(layout)) assert.equal(g.layout, layout)
      else assert.ok(['timeline', 'vertical', 'folded', 'pathway'].includes(g.layout))
    }
    const sheet = K.sheet(E, f)
    assert.equal(new Set(sheet.things.map((o) => o.group)).size, 3)
    assert.equal(sheet.things.filter((o) => o.kind === 'icon').length, 15)
    assert.equal(sheet.things.filter((o) => o.kind === 'image').length, 0)
    for (const o of sheet.things)
      assert.ok(o.x >= 0 && o.y >= 0 && o.x + o.w <= sheet.w && o.y + o.h <= sheet.h)
  }
})
test('Grouped placement retains the original reading order even for cycles and a reversed second row', () => {
  const base = E.validate({ name: 'Existing', w: 1400, h: 700, things: [] })
  for (const layout of names) {
    const f = { ...draft(), layout }
    const placement = A.DraftPlacement.plan(E, base, f)
    const d = E.validate(JSON.parse(JSON.stringify(placement.doc)))
    const original = d.things[0].figStage.id
    assert.ok(d.things.every((o) => o.group && o.figStage.id === original))
    const again = A.edit(d, placement.commands)
    const items = again.doc.things.filter((o) => again.selection.includes(o.id))
    assert.ok(items.every((o) => o.figStage.id !== original))
    const steps = A.Storyboard.auto(again.doc, items)
    assert.deepEqual(
      steps.map((o) => o.name),
      f.steps.map((o) => o.label),
    )
    assert.ok(steps.every((s) => d.things.every((o) => s.layers.includes(o.id))))
  }
})
test('MCP returns numbered alternatives, makes an opt-in comparison and can use each recipe as-is', async () => {
  const entries = new Map()
  const api = service(
    E,
    {
      write: async (r) => entries.set(r.id, structuredClone(r)),
      read: async (k) => structuredClone(entries.get(k)),
    },
    'https://example.test',
  )
  const ask = (question, previousFigure, options = {}) =>
    api.execute('assist_figure', {
      question,
      useModel: false,
      ...(previousFigure ? { previousFigure } : {}),
      ...options,
    })
  const seq = await ask(
    'Build a workflow showing Image → Patches → Transformer encoder → Classifier → Prediction',
  )
  assert.deepEqual(
    seq.figure.steps.slice(3).map((o) => o.icon),
    ['ml_mlp', 'ml_probability'],
  )
  const a = await ask(
    'Build a frameless teal workflow showing Image → Patches → Transformer encoder → MLP → Class probabilities',
    null,
    { compare: true },
  )
  assert.equal(a.figure.frame, 'none')
  assert.deepEqual(
    a.choices.map((o) => o.figure.layout),
    ['pathway', 'timeline', 'folded'],
  )
  assert.match(a.preview, /^data:image\/png;base64,/)
  assert.equal(a.saved, false)
  assert.equal(entries.size, 0)
  const b = await ask('Use the third option', a.figure)
  assert.deepEqual(b.figure, a.choices[2].figure)
  assert.equal((await ask('Make it a vertical layout', b.figure)).figure.layout, 'vertical')
  const c = await ask('Try a solid fill', b.figure)
  assert.equal(c.figure.frame, 'solid')
  const next = await ask('Use a branching layout', c.figure)
  assert.equal(next.figure.layout, 'split')
  assert.equal((await ask('Remove the frames', next.figure)).figure.frame, 'none')
  assert.equal((await ask('Choose option 2', a.figure)).figure.layout, 'timeline')
  assert.equal(entries.size, 0)
  for (const v of a.choices) {
    const r = await api.execute('create_figure', v.figure)
    assert.equal(entries.get(r.id).doc.things.filter((o) => o.kind === 'icon').length, 5)
  }
  assert.equal(entries.size, 3)
  await assert.rejects(ask('Check the layout', null, { compare: true }))
  await assert.rejects(ask('Pick option 3', { ...a.figure, frame: 'unsupported' }))
  assert.throws(() => K.select(draft(), 6))
  assert.throws(() => E.compose({ ...draft(), layout: 'constructor' }))
})
