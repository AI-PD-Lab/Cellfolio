import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Artboards as B, ScienceData as S, Worksheets as W, engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'

const shape = (id, x) => ({ id, kind: 'rect', x, y: 100, w: 80, h: 60, color: '#664433', group: 'g' })
const one = E.validate({
  name: 'Multi-panel study',
  w: 900,
  h: 600,
  things: [
    shape('a', 100),
    shape('b', 320),
    { id: 'c', kind: 'arrow', x: 180, y: 130, w: 140, h: 0, weight: 2, from: 'a', to: 'b' },
  ],
})
const run = (d, ...actions) => E.author.edit(d, actions)
const board = (action, options, ids) => ({
  op: 'artboard',
  options: { action, ...options },
  ...(ids ? { ids } : {}),
})
const slice = (action, options, ids) => ({ ...board(action, options, ids), op: 'slice' })
const many = run(
  one,
  board('setup', { name: 'Overview', bleed: 20, printWidth: 170 }),
  slice('add', { id: 'crop', name: 'Detail', selection: true, padding: 5 }, ['a']),
  board('duplicate', { id: 'detail', name: 'Detail', paper: '#ffddee' }),
  board('new', { id: 'new', name: 'Appendix', width: 550, height: 600 }),
).doc

test('The active page is stored once and stable IDs preserve groups and connectors on each copy', () => {
  assert.equal(one.board, undefined)
  assert.equal(one.things[0].id, 'a')
  const d = E.validate(JSON.parse(JSON.stringify(many)))
  assert.deepEqual(d, many)
  assert.deepEqual(d.artboards[2], { id: 'new', name: 'Appendix' })
  assert.deepEqual(
    B.list(d).map((p) => p.count),
    [3, 3, 0],
  )
  assert.equal(d.things.length, 0)
  assert.equal(d.slices, undefined)
  const detail = B.page(d, 'detail')
  assert.equal(detail.things.length, 3)
  const [a, b, c] = detail.things
  assert.notEqual(a.id, 'a')
  assert.equal(a.group, b.group)
  assert.notEqual(a.group, 'g')
  assert.equal(c.from, a.id)
  assert.equal(c.to, b.id)
  assert.equal(B.page(d, 'board-1').slices[0].id, 'crop')
  assert.notEqual(detail.slices[0].id, 'crop')
  assert.equal(B.choose(d, 'board-1').paper, undefined)
  assert.equal(detail.paper, '#ffddee')
  assert.equal(detail.bleed, 20)
  assert.equal(detail.artboards, undefined)
  assert.equal(run(d, board('delete')).doc.board, 'detail')
  assert.deepEqual(
    run(d, board('reorder', { board: 'detail', index: 0 })).doc.artboards.map((p) => p.name),
    ['Detail', 'Overview', 'Appendix'],
  )
})

test('Selection moves, copy-and-center, slice clipping and print dimensions match the artwork', () => {
  const edited = run(
    many,
    board('switch', { board: 'board-1' }),
    board('copySelection', { board: 'new', center: true }, ['a', 'b', 'c']),
  )
  const bounds = E.author.geometry.box(edited.doc.things)
  assert.equal(bounds.x + bounds.w / 2, 275)
  assert.equal(bounds.y + bounds.h / 2, 300)
  assert.equal(edited.selection.length, 3)
  const moved = run(
    many,
    board('switch', { board: 'board-1' }),
    board('moveSelection', { board: 'new', center: true }, ['a']),
  ).doc
  assert.equal(moved.things[0].id, 'a')
  assert.equal(B.page(moved, 'board-1').things[1].from, undefined)
  const area = B.cropped(B.page(many, 'board-1'), 'crop')
  assert.equal(area.w, 90)
  assert.equal(area.h, 70)
  assert.equal(area.printWidth, 17)
  assert.equal(area.things[0].x, 5)
  const bleed = B.cropped(B.page(many, 'board-1'), null, true)
  assert.equal(bleed.w, 940)
  assert.equal(bleed.things[0].y, 120)
  const scaled = run(
    many,
    board('switch', { board: 'board-1' }),
    board('setup', { scale: true, width: 450, height: 300 }),
  ).doc
  assert.equal(scaled.things[0].x, 50)
  assert.equal(scaled.slices[0].x, 47.5)
  assert.equal(scaled.slices[0].h, 35)
})

test('Invalid, duplicate, dangling or oversized pages fail as a single transaction', () => {
  const bad = structuredClone(many)
  bad.artboards[1].things[0].id = 'a'
  assert.throws(() => E.validate(bad), /unique ID/)
  assert.throws(() => E.validate({ ...many, board: 'missing' }), /dimensions|active|valid|properties/)
  assert.throws(() => run(many, slice('add', { name: 'invalid', x: 800, y: 0, w: 33, h: 30 })))
  assert.throws(() => run(many, board('duplicate', { id: 'new' })), /unique/)
  assert.throws(() => run(many, board('setup', { paper: 'red' })), /six-digit/)
  assert.throws(() => run(one, board('delete')), /at least one/)
  assert.throws(
    () =>
      run(
        many,
        board('switch', { board: 'detail' }),
        board('moveSelection', { board: 'new' }, ['missing']),
      ),
    /does not exist/,
  )
  assert.equal(many.board, 'new')
})

test('One worksheet recalculates both the visible and inactive charts, with rollback', async () => {
  const t = W.asSheet({ headers: ['signal'], rows: [[2], [4]] }, 'Signal', 'recorded')
  const result = (v) => ({
    method: 'plot',
    title: 'Result',
    software: { Cellfolio: '3.0' },
    notes: [],
    plots: [
      {
        title: 'Signal',
        x: 'Time',
        y: 'Value',
        series: [
          {
            name: 'Series',
            shape: 'linepoints',
            points: [
              [1, v],
              [3, v + 2],
            ],
          },
        ],
      },
    ],
    tables: [],
  })
  const obj = { kind: 'chart', id: 'graph', x: 10, y: 15, w: 440, h: 290, chart: S.linked(t, result(2)) }
  const d = run({ ...one, things: [obj], sheets: [t] }, board('duplicate', { id: 'second' })).doc
  d.sheets[0].rows[0][0] = 42
  d.sheets[0].revision++
  const before = JSON.stringify(d)
  const { doc, logs } = await W.refresh(d, async ({ table }) => result(+table.rows[0][0]))
  assert.equal(logs.length, 2)
  assert.equal(B.items(doc).length, 2)
  for (const o of B.items(doc)) assert.equal(o.chart.plot.series[0].points[0][1], 42)
  await assert.rejects(
    W.refresh(d, async () => {
      throw Error('Missing data')
    }),
    /Missing data/,
  )
  assert.equal(JSON.stringify(d), before)
})

test('MCP edits named boards, exports a crop and removes originals on inactive boards', async () => {
  const store = new Map()
  const { execute } = service(
    E,
    {
      write: async (r) => store.set(r.id, structuredClone(r)),
      read: async (k) => structuredClone(store.get(k)),
    },
    'https://example.test',
  )
  const imported = await execute('import_figure', { project: many })
  const { id } = imported
  assert.equal(imported.boards.length, 3)
  assert.equal(imported.boardCount, 3)
  const primary = await execute('inspect_figure', { id, board: 'board-1' })
  assert.equal(primary.objects.length, 3)
  assert.equal(primary.boards.find((b) => b.active).name, 'Overview')
  const svg = await execute('export_figure', { id, board: 'board-1', slice: 'crop', format: 'svg' })
  assert.match(svg.resource.text, /width="90" height="70"/)
  const png = await execute('export_figure', {
    id,
    board: 'board-1',
    slice: 'crop',
    format: 'png',
    width: 180,
  })
  assert.equal(png.height, 140)
  const patch = await execute('edit_figure', {
    id,
    board: 'detail',
    commands: [board('rename', { name: 'Second page' })],
  })
  assert.equal(patch.boards[1].name, 'Second page')
  assert.equal((await execute('inspect_figure', { id })).board, 'new')
  const bytes =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2NgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg=='
  const layer = {
    id: 'img',
    kind: 'image',
    src: bytes,
    x: 1,
    y: 2,
    w: 200,
    h: 200,
    imageLab: { sources: [{ name: 'raw-source.png', bytes }], recipe: { steps: [] } },
  }
  const draft = run({ ...one, things: [layer] }, board('new', { id: 'empty' })).doc
  const created = await execute('import_figure', { project: draft })
  const data = await execute('export_figure', { id: created.id, format: 'project' })
  assert.ok(!data.resource.text.includes('raw-source.png'))
  assert.match(
    (await execute('export_figure', { id: created.id, format: 'project', includeSources: true })).resource
      .text,
    /raw-source.png/,
  )
})
