import assert from 'node:assert/strict'
import test from 'node:test'
import { service } from '../server/api.mjs'
import { headlessPaths, extensions, drawingSource, sourcePack, read, library } from '../scripts/common.mjs'
import vm from 'node:vm'
const create = vm.runInThisContext(
  '(()=>{' + headlessPaths + extensions + ';' + drawingSource() + ';return createGraphics})()',
)
const g = create(async (n) => sourcePack(n))
const init = vm.runInThisContext(
  '(()=>{' +
    headlessPaths +
    extensions +
    ';' +
    read('public/layout.js') +
    ';return (list)=>{const e=createEngine(list);e.author=createAuthoring(e,list);return e}})()',
)
const E = init(library)
E.graphics = () => g
const A = E.author
test('The geometry-only host measures icon layers, flags estimates and previews edits without a DOM or desktop renderer', async () => {
  const db = new Map()
  const run = service(
    E,
    { write: (r) => db.set(r.id, structuredClone(r)), read: (key) => structuredClone(db.get(key)) },
    'https://example.test',
  ).execute
  const d = E.validate({
    name: 'Trial',
    w: 750,
    h: 600,
    things: [
      {
        kind: 'icon',
        id: 'ab',
        key: 'b357',
        w: 200,
        h: 200,
        x: 250,
        y: 200,
        parts: { 0: { matrix: [1, 0, 0, 1, -29, 0] } },
      },
    ],
  })
  const { id } = await run('import_figure', { project: d })
  const preview = await run('assist_figure', { id, ids: ['ab'], question: 'Fix this clipped icon' })
  assert.equal(preview.commands[0].options.frame, 'expand')
  const changed = await run('edit_figure', { id, commands: preview.commands })
  const meta = (await run('inspect_artwork', { id: changed.id, object: 'ab', frame: true })).artwork
  assert.ok(meta.estimated)
  assert.ok(!meta.overflow)
  assert.ok(meta.frame.x < 0)
  assert.equal((await g.inspect({ key: 'b1057' }, { frame: true })).artwork.preservedSource, true)
  const xml =
    '<svg viewBox="0 0 100 90"><g transform="translate(-2 -3) scale(2 3)"><rect data-slot="0" x="2" y="0" width="12" height="4" stroke="red" stroke-width="2"/><circle data-slot="1" cx="4" cy="3" r="2"/><path style="display:none" data-slot="2" d="M500 500L0 0"/></g><line x1="20" x2="40" y1="30" y2="12" data-slot="3" stroke="blue" stroke-width="2"/></svg>'
  assert.deepEqual(A.VectorArtwork.boundsSVG(xml).ink, { x: 0, y: -6, w: 41, h: 37 })
})
