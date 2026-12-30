import { test } from 'node:test'
import assert from 'node:assert/strict'
import { engine as E, TypeLayout as T, Artboards as B } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'

const P = E.author.TextPins,
  W = E.author.TextWrap
const text =
  'In this experiment, the marker shows the mean. The marker is blue and the line shows the interval.'
const body = {
  kind: 'text',
  id: 'caption',
  x: 45,
  y: 52,
  w: 490,
  h: 370,
  fs: 19,
  color: '#18283c',
  text,
  align: 'start',
  typeset: { vertical: 'top', font: 'inter' },
}
const circle = { id: 'circle', kind: 'ellipse', x: 345, y: 30, w: 27, h: 18, color: '#3b78ef' }
const sample = { name: 'Key', w: 740, h: 520, things: [body, circle] }
const change = (d, ...commands) => E.author.edit(d, commands).doc
const cmd = (id, op, options = {}) => ({ op, ids: [id], options })
const pin = (a = {}, id = 'circle') => cmd(id, 'textPin', { frame: 'caption', ...a })
const get = (d, id = 'circle') => d.things.find((o) => o.id === id)
const caption = (d) => get(d, 'caption')
const near = (x, y, n = 1e-5) => assert.ok(Math.abs(x - y) < n, x + ' ≠ ' + y)
const clean = (text) => text.replace(/\s+/g, '')
const read = (o) =>
  clean(
    T.layout(o)
      .glyphs.map((g) => g.c)
      .join(''),
  )
const clone = (o) => JSON.parse(JSON.stringify(o))
test('An inline pin reserves exactly its margins, stays editable and never changes the string', () => {
  const d = change(sample, pin({ find: 'marker', heightEm: 1.75, left: 5, right: 11, top: 2, bottom: 3 }))
  const o = get(d),
    t = caption(d),
    layout = T.layout(t)
  const [g] = layout.attachments
  assert.equal(o.textPin.at, text.indexOf('marker'))
  assert.equal(g.position, o.textPin.at)
  assert.equal(t.text, text)
  assert.equal(read(t), clean(text))
  near(o.h, 19 * 1.75)
  near(o.x, t.x + g.x + 5)
  near(o.y, t.y + g.y + g.pinY)
  near(g.width, o.w + 16)
  near(layout.glyphs.find((v) => v.position === g.position).x + t.x, o.x + o.w + 11)
  assert.equal(P.location(o).frame, t.id)
  assert.equal(P.location(o).em, 19)
  assert.equal(
    layout.glyphs.some((v) => v.inlineId),
    false,
  )
  const larger = change(d, cmd('caption', 'set', { values: { fs: 25 } }))
  near(get(larger).h, 25 * 1.75)
  const fixed = change(
    larger,
    cmd('circle', 'textPin', { action: 'update', heightEm: 0 }),
    cmd('caption', 'set', { values: { fs: 20 } }),
  )
  near(get(fixed).h, 25 * 1.75)
  assert.equal(clone(d).things[0].inline, undefined)
  assert.deepEqual(clone(E.validate(clone(d))), clone(d))
})
test('Anchors follow edits, repeated phrases and UTF-16 boundaries', () => {
  const d = change(sample, pin({ find: 'marker', occurrence: 2, after: true }))
  const at = text.lastIndexOf('marker') + 6
  assert.equal(get(d).textPin.at, at)
  const prefix = 'Expanded legend. '
  const next = change(d, cmd('caption', 'set', { values: { text: prefix + text } }))
  assert.equal(get(next).textPin.at, at + prefix.length)
  const cleared = change(next, cmd('caption', 'set', { values: { text: text.slice(0, at - 2) } }))
  assert.ok(get(cleared).textPin.at <= caption(cleared).text.length)
  assert.equal(P.offset('A character', 'A long character', 2), 7)
  assert.equal(P.offset('word', 'word more', 4), 9)
  assert.equal(P.offset('three words go here', 'two words go away', 6), 4)
  assert.equal(P.boundary('a🟡b', 2), 1)
  assert.throws(
    () => change({ ...sample, things: [{ ...body, text: 'a🟡b' }, circle] }, pin({ at: 2 })),
    /between characters/,
  )
  assert.throws(() => change(sample, pin({ find: 'absent' })), /not found/)
  assert.throws(() => P.rule({ frame: 'a', mode: 'absolute' }))
  assert.throws(() => P.rule({ frame: 'a', heightEm: NaN }))
})
test('The end of the string, a newline, the start of the paragraph and a shared anchor all keep their markers', () => {
  for (const s of ['First word\nSecond word', 'First word\nSecond word\n', 'First word\n\nSecond word']) {
    const objects = [0, s.indexOf('\n'), s.length, s.length].map((at, i) => ({
      ...circle,
      id: 'dot' + i,
      textPin: { frame: 'caption', at, heightEm: 0.8 },
    }))
    const d = E.validate({
      ...sample,
      things: [{ ...body, text: s, w: 165, typeset: { list: 'number' } }, ...objects],
    })
    for (const o of d.things.slice(1)) assert.equal(P.location(o)?.frame, 'caption')
    assert.equal(T.layout(caption(d)).attachments.length, 4)
    assert.ok(get(d, 'dot2').x + get(d, 'dot2').w <= get(d, 'dot3').x)
    const list = T.layout(caption(d))
    assert.ok(list.glyphs.some((g) => g.marker))
    assert.equal(
      clean(
        list.glyphs
          .filter((g) => !g.marker)
          .map((g) => g.c)
          .join(''),
      ),
      clean(s),
    )
  }
})
test('A floating pin uses a predictable unwrapped reference and can also act as an obstacle', () => {
  const d = change(
    sample,
    pin({
      mode: 'float',
      find: 'mean',
      horizontal: 'frameEnd',
      vertical: 'lineTop',
      anchorX: 1,
      anchorY: 0,
      heightEm: 4,
    }),
    cmd('circle', 'textWrap', { targets: ['caption'], mode: 'tight', gap: 12 }),
  )
  const o = get(d)
  near(o.x + o.w, body.x + body.w)
  assert.deepEqual(W.related(caption(d)), ['circle'])
  const before = clone(d)
  for (let i = 0; i < 5; i++) T.refresh(d)
  assert.deepEqual(clone(d), before)
  const next = change(d, cmd('circle', 'move', { dx: -10, dy: 18 }))
  near(get(next).x, o.x - 10)
  near(get(next).y, o.y + 18)
  const both = change(next, { op: 'move', ids: ['circle', 'caption'], options: { dx: 32, dy: 10 } })
  near(get(both).x, get(next).x + 32)
  near(get(both).y, get(next).y + 10)
  const inline = change(d, pin({ mode: 'inline', at: 10 }))
  assert.deepEqual(W.related(caption(inline)), [])
  assert.equal(P.location(get(inline)).frame, 'caption')
  const detached = change(d, cmd('circle', 'textPin', { action: 'detach' }))
  assert.ok(!get(detached).textPin)
  near(get(detached).x, o.x)
})
test('Pins use a rotated local frame, including a rotated icon and a raised baseline', () => {
  const src = {
    ...sample,
    things: [
      { ...body, rot: 45 },
      { ...circle, rot: -13 },
    ],
  }
  const d = change(src, pin({ align: 'baseline', rise: 7, heightEm: 1.1, at: 14 }))
  const t = caption(d),
    o = get(d),
    g = T.layout(t).attachments[0]
  const center = W.fromWorld(t, [o.x + o.w / 2, o.y + o.h / 2])
  near(center[0], g.x + g.width / 2)
  near(center[1] + g.dims.height / 2, g.y - 7)
  near(g.dims.height, body.fs * 1.1)
  assert.equal(P.nearest(t, P.location(o).anchor), 14)
})
test('The marker follows an anchor into another frame and returns as the story reflows', () => {
  const src = {
    ...sample,
    things: [
      { ...body, h: 55, w: 240, text: text.repeat(2) },
      circle,
      { ...body, id: 'next', y: 160, h: 315, text: 'Additional information.' },
    ],
  }
  const d = change(
    src,
    { op: 'story', options: { frames: ['caption', 'next'] } },
    pin({ at: 80, heightEm: 1.4 }),
  )
  assert.ok(caption(d).flow.to < 80)
  assert.equal(P.location(get(d)).frame, 'next')
  assert.equal(T.layout(caption(d)).attachments, undefined)
  assert.equal(T.layout(get(d, 'next')).attachments.length, 1)
  assert.equal(read(caption(d)) + read(get(d, 'next')), clean(caption(d).text))
  const next = change(d, cmd('caption', 'set', { values: { w: 500, h: 155 } }))
  assert.equal(P.location(get(next)).frame, 'caption')
  const hidden = change(next, cmd('circle', 'hide'))
  assert.equal(P.location(get(hidden)), undefined)
  assert.equal(T.layout(caption(hidden)).attachments, undefined)
  const copy = B.copy(d.things)
  assert.equal(copy[1].textPin.frame, copy[0].id)
  assert.notEqual(copy[1].textPin.frame, 'caption')
  assert.equal(B.copy([get(d)])[0].textPin, undefined)
})
test('Overset text reports a placement issue and deleting the frame leaves a free layer', () => {
  const d = change(
    { ...sample, things: [{ ...body, w: 110, h: 38, typeset: { clip: true } }, circle] },
    pin({ find: 'blue' }),
  )
  assert.match(P.issues(get(d)), /outside/)
  near(get(d).x, circle.x)
  const next = change(d, cmd('caption', 'delete'))
  assert.equal(get(next).textPin, undefined)
  assert.equal(P.issues(get(next)), undefined)
})
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
test('The desktop assistant can set, inspect and detach pins and render them on export', async () => {
  const api = service(E, memory(), 'http://127.0.0.1:4173')
  const { id } = await api.execute('import_figure', { project: sample })
  const guide = await api.execute('editor_guide', { command: 'textPin' })
  assert.deepEqual(guide.modes, ['inline', 'float'])
  const edited = await api.execute('edit_figure', { id, commands: [pin({ find: 'mean', heightEm: 1.1 })] })
  const q = { id: edited.id, object: 'caption' }
  const res = await api.execute('inspect_text_pins', q)
  assert.equal(res.items[0].placement.frame, 'caption')
  assert.equal(res.items[0].textPin.at, text.indexOf('mean'))
  const withText = await api.execute('inspect_text', q)
  assert.deepEqual(withText.pins, res.items)
  const exportFile = await api.execute('export_figure', { id: edited.id, format: 'pdf' })
  assert.ok(exportFile.resource.blob)
  const detached = await api.execute('edit_figure', {
    id: edited.id,
    commands: [cmd('circle', 'textPin', { action: 'detach' })],
  })
  assert.equal((await api.execute('inspect_text_pins', { id: detached.id })).items.length, 0)
})
