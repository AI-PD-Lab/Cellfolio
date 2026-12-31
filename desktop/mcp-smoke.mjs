// Usage: node desktop/mcp-smoke.mjs "/path/to/Cellfolio.app/Contents/MacOS/Cellfolio"
// Append --all to exercise every installed MCP tool and every editor command.
// The packaged process uses a disposable, isolated application-data folder.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { createInterface } from 'node:readline'
import { once } from 'node:events'
import path from 'node:path'
import { readFileSync } from 'node:fs'
import { asFile, cxFixture, pyFixture } from '../tests/session-fixtures.mjs'
const executable = process.argv[2]
assert.ok(executable, 'Pass the packaged Cellfolio executable.')
const server =
  process.platform === 'win32'
    ? path.resolve(path.dirname(executable), 'CellfolioMCP.exe')
    : path.resolve(executable)
// A piped client can write all of its requests before the desktop runtime
// has loaded, then immediately close its input and wait for the responses.
const burst = [
  {
    jsonrpc: '2.0',
    id: '起動',
    method: 'initialize',
    params: {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'packaged-end', version: '1' },
    },
  },
  { jsonrpc: '2.0', method: 'notifications/initialized' },
  { jsonrpc: '2.0', id: 'δ', method: 'ping', params: { _meta: { label: 'δοκιμή'.repeat(6500) } } },
  { jsonrpc: '2.0', id: 3, method: 'ping' },
]
const initBatch = spawnSync(server, ['--smoke-test', '--mcp'], {
  encoding: 'utf8',
  timeout: 60000,
  windowsHide: true,
  input: burst.map((o) => JSON.stringify(o) + '\n').join(''),
})
if (initBatch.error) throw initBatch.error
assert.equal(initBatch.status, 0, initBatch.stderr)
const lines = initBatch.stdout
  .replace(/\r?\n$/, '')
  .split(/\r?\n/)
  .map((s) => JSON.parse(s))
assert.deepEqual(
  lines.map((o) => o.id),
  ['起動', 'δ', 3],
)
assert.ok(lines.every((o) => o.result && !o.error))
const proc = spawn(server, ['--smoke-test', '--mcp'], {
  stdio: ['pipe', 'pipe', 'inherit'],
})
const exit = once(proc, 'exit')
const deadline = setTimeout(() => proc.kill(), 180000)
const replies = createInterface({ input: proc.stdout, crlfDelay: Infinity })[Symbol.asyncIterator]()
let index = 0
async function ask(method, params = {}) {
  const id = ++index
  proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, id, params }) + '\n')
  const { value } = await replies.next()
  assert.notEqual(value, undefined, 'The desktop tool process stopped at ' + method + ' on request ' + id)
  assert.ok(value, 'Unexpected blank line at ' + method + ' on request ' + id)
  const v = JSON.parse(value)
  assert.equal(v.id, id)
  assert.ok(v.result && !v.error, v.error?.message)
  assert.ok(!v.result.isError, v.result.content?.[0]?.text.slice(0, 200))
  return v.result
}
const used = new Set()
const invoke = async (name, args = {}) => {
  const result = await ask('tools/call', { name, arguments: args }).catch((error) => {
    throw new Error(name + ' failed: ' + error.message, { cause: error })
  })
  used.add(name)
  return result.content
}
const call = async (name, args) => JSON.parse((await invoke(name, args))[0].text)
try {
  const init = await ask('initialize', {
    protocolVersion: '2025-11-25',
    capabilities: {},
    clientInfo: { name: 'packaged-smoke', version: '1' },
  })
  const { tools } = await ask('tools/list')
  const ids = new Set(tools.map((t) => t.name))
  assert.equal(ids.size, tools.length)
  for (const id of [
    'learn_cellfolio',
    'assist_figure',
    'inspect_text_pins',
    'inspect_text_wrap',
    'inspect_pdf',
    'import_pdf',
    'inspect_af',
    'import_af',
    'organize_figures',
    'edit_figure',
    'run_workflow',
    'science_catalog',
    'analysis_guide',
    'desktop_exchange',
    'asset_guide',
    'copy_layers',
    'assemble_panels',
    'inspect_resources',
    'inspect_brush',
    'inspect_sequences',
    'import_slides',
    'process_image',
    'image_macro',
    'edit_image',
  ])
    assert.ok(ids.has(id), id)
  assert.equal((await call('list_figures')).figures.length, 0)
  assert.ok(
    (await call('learn_cellfolio', { topic: 'fit' })).steps.some((s) => s.open?.tool === 'data:curve_set'),
  )
  const afFile = {
    name: '08-gradients.af',
    bytes: readFileSync(new URL('../tests/fixtures/affinity/08-gradients.af', import.meta.url)).toString(
      'base64',
    ),
  }
  const drawing = await call('inspect_af', { file: afFile })
  assert.equal(drawing.pages.length, 1)
  const afPreview = await call('import_af', { file: afFile, dryRun: true })
  assert.equal(afPreview.pages[0].counts.path, 7)
  const proposed = await call('assist_figure', {
    question: 'Draft Image → Encoder → Classifier',
    useModel: false,
  })
  assert.equal(proposed.saved, false)
  assert.equal(proposed.skill, 'build')
  assert.equal(proposed.figure.steps.length, 3)
  assert.equal(proposed.commands[0].op, 'diagram')
  assert.equal((await call('list_figures')).figures.length, 0)
  const protein = await call('import_protein', {
    code: '1UBQ',
    source: 'library',
    dryRun: true,
    values: {
      style: 'cartoon',
      mode: 'secondary',
      bands: [{ key: 'A', start: 23, end: 34, color: '#da2637', size: 1.35 }],
    },
  })
  assert.equal(protein.count, 1)
  assert.equal(protein.structureSource, 'library')
  const savedDrawing = await call('inspect_protein', { file: asFile('test.pse', pyFixture()) })
  assert.equal(savedDrawing.items[1].kind, 'selection')
  const importedDrawing = await call('import_protein', {
    file: asFile('test.cxs', cxFixture({ lz4: true })),
    dryRun: true,
  })
  assert.equal(importedDrawing.structureSource, 'session')
  const structure = await call('inspect_chemical', { type: 'smiles', text: 'CC(=O)O' })
  assert.equal(structure.properties.formula, 'C2H4O2')
  assert.equal((await call('list_figures')).figures.length, 0)
  const equation = await call('edit_figure', {
    name: 'Embedded equation',
    commands: [
      { op: 'equation', options: { tex: '\\sum_{k=1}^{n} x_k', id: 'sum' } },
      {
        op: 'pictureFrame',
        options: { action: 'new', key: 'tc', values: { shape: 'round', angle: 20 }, id: 'cell' },
      },
    ],
  })
  const checkFigure = await call('inspect_figure', { id: equation.id })
  assert.equal(checkFigure.objects[0].equation.tex, '\\sum_{k=1}^{n} x_k')
  assert.equal(checkFigure.objects[1].pictureFrame.shape, 'round')
  const cells = await call('import_figure', {
    project: JSON.parse(readFileSync(new URL('../examples/circulating-cells.cellfolio', import.meta.url))),
  })
  const pattern = await call('inspect_brush', { id: cells.id, object: 'cells' })
  assert.equal(pattern.total, 14)
  const resources = await call('inspect_resources', { id: cells.id })
  assert.equal(resources.placements.filter((r) => r.type === 'brush').length, 2)
  const collection = await invoke('export_figure', {
    id: cells.id,
    format: 'package',
    includeSources: true,
  })
  const reopened = await call('import_figure', {
    package: collection.find((x) => x.type === 'resource').resource.blob,
  })
  const strokes = await call('edit_figure', {
    id: reopened.id,
    commands: [
      { op: 'brushEdit', ids: ['wall'], options: { action: 'gap', at: 0.4, to: 0.6 } },
      {
        op: 'ink',
        options: {
          id: 'pen',
          points: [
            [140, 140],
            [190, 127],
            [265, 140],
          ],
          symmetry: { spokes: 4, mirror: true },
        },
      },
    ],
  })
  const copies = await call('inspect_sequences', { id: strokes.id, object: 'pen' })
  assert.equal(copies.sequences[0].steps.length, 7)
  const source = await call('create_figure', { name: 'App test', template: 'car-t' })
  const { created } = await call('manage_project_folder', { action: 'create', name: 'Tests' })
  await call('organize_figures', {
    ids: [source.id],
    folder: created.id,
    tags: ['Checked'],
    favorite: true,
  })
  const organized = await call('list_figures', { tag: 'checked', favorite: true })
  assert.equal(organized.figures[0].folderPath[0], 'Tests')
  const panels = await call('assemble_panels', {
    panels: [{ source: source.id }, { source: source.id }],
    slices: true,
    dryRun: true,
  })
  assert.equal(panels.panelLayout.panels.length, 2)
  assert.equal(panels.panels[1].letter, 'b')
  const copy = await call('save_asset', { id: source.id, name: 'Overview' })
  const placed = await call('place_asset', { assetId: copy.id, fit: true })
  assert.equal(placed.selection.length, source.count)
  const out = await invoke('export_figure', { id: placed.id, format: 'png', width: 550 })
  assert.equal(out[1].mimeType, 'image/png')
  assert.ok(out[1].data.startsWith('iVBOR'))
  const plots = await call('science_catalog', { area: 'analysis' })
  const images = await call('science_catalog', { area: 'images' })
  const example = await call('image_example', { id: 'image:scan.kinetics' })
  assert.equal(example.sources[0].sample, 'motion')
  assert.equal(example.recipe.steps.at(-1).op, 'scan.kinetics')
  const cutouts = await call('image_example', { id: 'effect:shadow' })
  assert.equal(cutouts.sources[0].sample, 'cutouts')
  const drawn = await call('process_image', cutouts)
  assert.ok(drawn.images[drawn.image].shape.x > 10)
  const table = await call('analysis_example', { method: 'welch' })
  const fit = await call('analyze_data', { method: 'welch', table })
  assert.ok(fit.tables.length)
  const taskData = JSON.parse(
    readFileSync(new URL('../examples/paired-tasks.cellfolio', import.meta.url), 'utf8'),
  )
  const task = await call('import_figure', { project: taskData })
  const revised = await call('edit_worksheet', {
    id: task.id,
    action: 'paste',
    sheet: 'task0',
    at: { row: 0, column: 2 },
    values: [[100]],
  })
  const aligned = await call('inspect_chart', { id: revised.id, object: 'graph1' })
  assert.equal(aligned.plotGroup.members.length, 3)
  assert.ok(aligned.axes.y.limits[1] >= 100)
  assert.ok(revised.updated.some((v) => v.id === 'stats0'))
  const modelData = await call('analysis_example', { method: 'fine_gray' })
  const model = await call('analyze_data', { method: 'fine_gray', table: modelData })
  assert.ok(model.tables.length > 1)
  const map = await call('process_image', {
    sources: [{ sample: 'motion' }],
    recipe: {
      steps: [
        {
          op: 'scan.kinetics',
          roi: { type: 'line', x1: 14, y1: 69, x2: 124, y2: 81 },
          params: { first: 1, last: 20, view: 'Kymograph', width: 5 },
        },
      ],
    },
    returnPreview: false,
    includeScan: true,
  })
  assert.equal(map.scan.rows, 20)
  assert.equal(map.plots[0].raster.height, 20)
  const fiji = !!images.fiji?.builtIn
  assert.ok(fiji, 'Missing the built-in ImageJ tools')
  const steps = [{ op: 'fiji.projection' }, { op: 'fiji.measure' }]
  const image = await call('process_image', {
    sources: [{ sample: 'stack' }],
    recipe: { steps },
    returnPreview: false,
  })
  assert.ok(image.tables[0].rows.length)
  assert.equal(image.history[1].engine, 'Cellfolio ImageJ')
  const coverage = process.argv.includes('--all')
    ? await (
        await import('./mcp-exercises.mjs')
      ).fullCoverage({ invoke, ids, used, task, revised, source, copy, strokes })
    : {}
  console.log(
    JSON.stringify({
      version: init.serverInfo.version,
      ...coverage,
      tools: tools.length,
      repeats: pattern.total,
      reflected: copies.sequences[0].steps.length,
      methods: plots.total,
      aligned: aligned.plotGroup.members.length,
      imageTools: images.total,
      placed: placed.selection.length,
      tables: fit.tables.length,
      measured: image.tables[0].rows.length,
      fiji,
    }),
  )
} finally {
  proc.stdin.end()
  const [code] = await exit
  clearTimeout(deadline)
  assert.equal(code, 0)
}
