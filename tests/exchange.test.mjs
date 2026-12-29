import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import vm from 'node:vm'
import { engine } from '../scripts/common.mjs'
import exchange from '../desktop/affinity.cjs'

test('solid blocks keep contrast and restore label ink after a save', () => {
  const d = engine.validate(engine.fromTemplate('unet', undefined, { mode: 'bold' }))
  const boxes = d.things.filter((o) => o.kind === 'rect')
  const labels = d.things.filter((o) => o.kind === 'text' && o.group)
  const ink = labels.map((o) => o.originalInk)
  assert.ok(labels.length && ink.every(Boolean))
  assert.ok(boxes.length && boxes.every((o) => o.opacity === 1 && o.color === o.stroke))
  assert.ok(labels.every((o) => o.color === '#ffffff'))
  engine.styleBlocks(boxes, d.things, { mode: 'bold', custom: '#ffff44' })
  assert.ok(labels.every((o) => o.color === '#000000'))
  assert.ok(boxes.every((o) => o.color === '#ffff44'))
  engine.styleBlocks(boxes, d.things, { mode: 'paper' })
  assert.deepEqual(
    labels.map((o) => o.color),
    ink,
  )
})
test('imported curves preserve dash patterns, labels and affine transforms across project saves', () => {
  const curve = {
    kind: 'path',
    id: 'p',
    x: 10,
    y: 15,
    w: 100,
    h: 60,
    d: 'M0 0L1 1',
    matrix: [1, 0, 0, -1, 0, 1],
    color: '#223344',
    stroke: '#445566',
    dashes: [9.9, 6.6],
    layerName: 'Skip connection',
  }
  const read = (props) =>
    engine.validate({ name: 'Path', w: 500, h: 300, things: [{ ...curve, ...props }] }).things[0]
  for (const key of ['matrix', 'd', 'layerName', 'dashes']) assert.deepEqual(read()[key], curve[key])
  assert.throws(() => read({ d: 'M0 0" fill="red' }), /vector path/)
  assert.throws(() => read({ matrix: [1, 0, 0, 1, 1, Infinity] }), /transform/)
  assert.equal(read({ dashes: [1, '"'] }).dashes, undefined)
})
test('desktop stages isolated files in both directions and rejects foreign requests', async (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'exchange-'))
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }))
  const handle = exchange.affinity(folder, {})
  const invoke = (action, body, ext = '', origin = 'cellfolio://studio') =>
    handle(
      new Request('cellfolio://studio/api/affinity?action=' + action + '&ext=' + ext, {
        method: 'POST',
        headers: { origin, 'X-Cellfolio-Exchange': '1' },
        body,
      }),
    )
  assert.equal((await invoke('info', undefined, '', 'https://example.com')).status, 403)
  assert.equal((await invoke('stage', 'bad', 'exe')).status, 400)
  const { script } = await (await invoke('info')).json()
  const svg = '<svg/>'
  const binary = 'mock native data'
  let closed = 0
  const mockSDK = {
    '/fs.js': {
      Directory: class {
        constructor(root) {
          this.entries = fs.readdirSync(root).map((f) => ({ path: path.join(root, f) }))
        }
      },
      fs: { exists: fs.existsSync },
    },
    '/document.js': {
      FileExportOptions: { allPresetNames: ['SVG (for export)'], createWithPresetName: (s) => s },
      Document: {
        load: (src) => ({
          isOpen: true,
          close() {
            closed++
          },
          saveAs(dest) {
            assert.equal(fs.readFileSync(src, 'utf8'), svg)
            fs.writeFileSync(dest, binary)
          },
          export(dest, preset) {
            assert.equal(preset, 'SVG (for export)')
            assert.equal(fs.readFileSync(src, 'utf8'), binary)
            fs.writeFileSync(dest, svg)
          },
        }),
      },
    },
  }
  for (const [ext, input, output] of [
    ['svg', svg, binary],
    ['af', binary, svg],
  ]) {
    assert.ok((await invoke('stage', input, ext)).ok)
    assert.equal((await invoke('stage', input, ext)).status, 400)
    assert.equal((await invoke('collect')).status, 400)
    vm.runInNewContext(script, { require: (key) => mockSDK[key] })
    assert.equal(await (await invoke('collect')).text(), output)
    assert.ok((await invoke('cancel')).ok)
    assert.deepEqual(fs.readdirSync(folder), [])
  }
  assert.equal(closed, 2)
})
