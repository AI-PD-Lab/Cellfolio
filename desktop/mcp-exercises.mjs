// Exercise a packaged installation, using only the disposable smoke-test project store.
// The optional desktop exchange call checks availability. It never launches an app.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
export async function fullCoverage({ invoke, ids, used, task, revised, source, copy, strokes }) {
  const run = async (name, args = {}, isFile = false) => {
    const body = await invoke(name, args)
    const record = JSON.parse(body[0].text)
    assert.ok(record && typeof record === 'object', name + ' response')
    if (isFile) {
      const file = body.find((x) => x.type === 'resource')?.resource
      assert.ok(file?.blob?.length > 10, name + ' resource')
      return { ...record, ...file }
    }
    return record
  }
  for (const name of [
    'list_templates',
    'workspace_layout',
    'asset_guide',
    'protein_guide',
    'table_guide',
    'series_guide',
    'chart_guide',
    'browse_shapes',
    'palette_file',
    'browse_brushes',
    'list_project_folders',
    'list_assets',
    'chemical_guide',
    'print_figure',
    'analysis_guide',
    'image_macro',
  ]) {
    await run(name)
  }
  const catalog = await run('example_gallery', { query: 'raincloud' })
  const hit = catalog.items[0].matches[0]
  assert.equal(hit.method, 'data:raincloud')
  const example = await run('open_example', {
    example: catalog.items[0].id,
    method: hit.method,
    preview: true,
  })
  assert.equal(example.dryRun, true)
  assert.equal(example.board, hit.board)
  assert.deepEqual(example.selection, [hit.object])
  const guidance = await run('assist_figure', { question: 'Show me an example of a paired t test' })
  assert.equal(guidance.examples[0].open.arguments.method, 'data:paired')
  const spots = await run('open_example', { example: 'measuring-simulated-spots', dryRun: false })
  const histogram = await run('assist_figure', {
    id: spots.id,
    question: 'Plot a histogram of Area',
    preview: true,
    useModel: false,
  })
  assert.deepEqual(histogram.analysis.columns, ['Area'])
  assert.deepEqual(histogram.tools[0].analyze.arguments.options.columns, [1])
  assert.equal(histogram.saved, false)
  const measured = await run('assist_figure', {
    question: 'Analyze particles',
    imageSample: true,
    preview: true,
  })
  assert.equal(measured.image.tables[0].rows, 30)
  const proposal = await run('assist_figure', {
    question: 'Plot a histogram of Area with 8 bins',
    previousImage: measured.imagePlan,
    preview: true,
  })
  const plan = proposal.tools[0].edit
  assert.deepEqual(plan.arguments.measurementAnalysis.options, { columns: [1], bins: 8 })
  assert.equal(plan.arguments.dryRun, true)
  const linked = await run(plan.name, plan.arguments)
  assert.equal(linked.analysis.method, 'hist')
  assert.equal(linked.outputs[0].sheet, linked.outputs[1].sheet)
  await run('search_icons', { query: 'cell', limit: 4 })
  await run('browse_icons', { library: 'ml', limit: 5 })
  await run('get_figure', { id: source.id })
  await run('workspace_guide', { query: 'line scan', limit: 4 })
  await run('figure_history', { id: revised.id })
  await run('compare_figures', { id: revised.id, before: task.id })
  await run('copy_layers', { source: source.id, name: 'Copied layers' })
  await run('inspect_text_styles', { id: source.id })
  await run('inspect_branches', { id: source.id })
  await run('review_threads', { id: source.id })
  await run('inspect_resources', { id: task.id })
  await run('inspect_colors', { id: source.id })
  await run('inspect_artwork', { key: 'tc', limit: 5 })
  await run('preflight_figure', { id: source.id, limit: 4 })
  await run('manage_figure', { id: source.id, name: 'Template copy', action: 'duplicate' })
  await run('inspect_asset', { assetId: copy.id })
  const clone = await run('manage_asset', { assetId: copy.id, action: 'duplicate' })
  const { kit } = await run('export_assets', { assetIds: [copy.id, clone.id] })
  const kit2 = await run('import_assets', { kit })
  assert.equal(kit2.assets.length, 2)
  const { examples } = await run('workflow_guide')
  await run('run_workflow', examples.drawing)
  const illustration = await run('illustration_guide', { preset: 'bio_antibody' })
  assert.equal(illustration.defaults.values.right, 43)
  const s = 'Day,Count\n1,4\n2,10\n3,13\n4,16'
  await run('inspect_paste', { text: s })
  const tabular = await run('edit_figure', {
    name: 'Edits and assignments',
    commands: [
      { op: 'illustration', options: { preset: 'bio_antibody', id: 'ab' } },
      { op: 'paste', options: { mode: 'table', sheet: 'counts', name: 'Counts', text: s, id: 'disp' } },
    ],
  })
  await run('inspect_illustration', { id: tabular.id, object: 'ab' })
  const cellsInTable = await run('inspect_table', { id: tabular.id, object: 'disp', range: 'A1:B3' })
  assert.equal(cellsInTable.values[1][1], '4')
  await run('analyze_figure', { id: tabular.id, method: 'linear', sheet: 'counts' })
  const options = await run('assist_figure', {
    id: tabular.id,
    sheet: 'counts',
    question: 'What could I plot from this worksheet?',
  })
  assert.equal(options.saved, false)
  assert.equal(options.edit.name, 'explore_worksheet')
  assert.equal(options.roles.x, 0)
  const dashboard = await run('explore_worksheet', {
    ...options.edit.arguments,
    views: ['line', 'histogram'],
    layout: { animate: true },
    dryRun: false,
    preview: false,
  })
  assert.equal(dashboard.panels.length, 2)
  assert.equal(dashboard.destination, 'board')
  assert.equal(dashboard.sheets.length, 1)
  await run('inspect_ink', { id: strokes.id, object: 'pen' })
  const drawingPlan = await run('diagram_guide')
  const flow = await run('edit_figure', { name: 'Workflow', commands: drawingPlan.examples })
  const diagram = await run('inspect_diagram', { id: flow.id, object: flow.named.journey[0] })
  assert.equal(diagram.nodes.length, 5)
  const block = (id, x, y, w, h) => ({
    kind: 'rect',
    id,
    x,
    y,
    w,
    h,
    color: '#3589bc',
    stroke: '#214481',
    weight: 2,
    radius: 0,
  })
  const shapes = await run('import_figure', {
    project: {
      name: 'Paths',
      w: 580,
      h: 450,
      things: [
        block('a', 100, 80, 200, 160),
        block('b', 200, 80, 200, 160),
        {
          kind: 'text',
          id: 'hello',
          text: 'Input',
          x: 30,
          y: 260,
          w: 150,
          h: 32,
          fs: 19,
          color: '#330044',
        },
        { kind: 'icon', key: 'tc', id: 'cells', x: 245, y: 265, w: 92, h: 92 },
      ],
    },
  })
  const id = shapes.id
  const reveal = await run('assist_figure', {
    id,
    ids: ['a', 'b'],
    question: 'Animate the selected layers in two steps',
  })
  assert.equal(reveal.skill, 'present')
  assert.equal(reveal.storyboard.steps.length, 2)
  const hold = await run('assist_figure', {
    previousSteps: reveal.stepPlan,
    question: 'Hold step 2 for 3 seconds',
  })
  assert.equal(hold.edit.arguments.dryRun, true)
  const story = await run(hold.edit.name, { ...hold.edit.arguments, dryRun: false })
  const playback = await run('inspect_figure', { id: story.id, storyboard: true, step: 2 })
  assert.equal(playback.storyboard.selected.layers.length, 4)
  assert.equal(playback.storyboard.selected.holdMs, 3000)
  assert.equal(
    (await run('export_figure', { id: story.id, format: 'apng', width: 248 }, true)).mimeType,
    'image/apng',
  )
  const video = await run(
    'export_figure',
    { id: story.id, format: 'mp4', videoQuality: 'high', width: 249 },
    true,
  )
  assert.equal(video.mimeType, 'video/mp4')
  assert.equal(Buffer.from(video.blob, 'base64').toString('ascii', 4, 8), 'ftyp')
  assert.equal(video.width, 250)
  assert.equal(video.repeat, false)
  assert.equal(video.durationMs, playback.storyboard.durationMs)
  await run('inspect_text_pins', { id })
  await run('inspect_text_wrap', { id })
  await run('inspect_text', { id, object: 'hello', glyphs: true })
  const boundary = await run('trace_text_wrap', { id, object: 'cells', detail: 24 })
  assert.ok(boundary.points.length > 4)
  await run('inspect_regions', { id, ids: ['a', 'b'], limit: 2 })
  await run('inspect_curve', { id, ids: ['a'], limit: 3 })
  await run('revise_figure', { id, name: 'Revision', changes: [{ id: 'hello', text: 'Measured inputs' }] })
  const chem = await run('draw_chemical', {
    type: 'smiles',
    text: 'CC(=O)O',
    box: { x: 23, y: 51, id: 'compound' },
  })
  await run('export_chemical', { id: chem.id, object: 'compound', format: 'cdx' }, true)
  for (const [format, kind] of [
    ['pdf', 'pdf'],
    ['pptx', 'slides'],
    ['ora', 'layered'],
  ]) {
    const resource = await run(
      'export_figure',
      { id, format, ...(format === 'ora' ? { transparent: true, layerMode: 'objects', width: 622 } : {}) },
      true,
    )
    const file = { name: 'Trial.' + format, bytes: resource.blob }
    await run('inspect_' + (kind === 'layered' ? 'layered_file' : kind), file)
    const y = await run('import_' + (kind === 'layered' ? 'layered_figure' : kind), { file, dryRun: true })
    assert.equal(y.dryRun, true)
  }
  const grids = await run('process_image', {
    sources: [{canvas: {width: 64, height: 48, slices: 4, frames: 2, type: 'uint16', value: 123}}],
    recipe: {calibration: {pixel_width: 2, pixel_height: 3, pixel_depth: 4, unit: 'nm'}},
    export: 'mrc_stack',
  }, true)
  const section = await run('stack_window', {
    file: {name: 'Maps.mrc', bytes: grids.blob},
    ranges: {x: [2, 33], y: [3, 21, 2], z: [1, 2], t: 1}, preview: false,
  })
  assert.equal(section.dryRun, true)
  assert.deepEqual(section.image.shape, {x: 32, y: 10, c: 1, z: 2, t: 1})
  assert.equal(section.selected.calibration.pixel_height, 60)
  const stack = await run('edit_image', { name: 'Image playback', sources: [{ sample: 'motion' }] })
  const played = await run('play_image', {
    id: stack.id, images: [stack.object], sequence: { axis: 't', first: 2, last: 8, step: 2 },
    fps: 5, dryRun: false,
  })
  assert.equal(played.step.movie.count, 4)
  assert.equal(played.durationMs, 800)
  assert.deepEqual(played.clips[0].values, [1, 2, 3, 4])
  const sources = [{ sample: 'spots' }]
  const im = await run('edit_image', { name: 'Image', sources })
  await run('read_image', { id: im.id, object: im.object, returnPreview: false })
  const trace = await run('trace_icon', {
    id: im.id,
    object: im.object,
    settings: { palette: 'orchid', style: 'duo', background: 'keep', detail: 0 },
  })
  assert.equal(trace.dryRun, true)
  assert.ok(trace.icon.parts > 0)
  const jobs = [
    { label: 'A', group: 'Pre', sources },
    { label: 'B', group: 'Post', sources },
  ]
  const batch = await run('batch_images', {
    jobs,
    recipe: { steps: [{ op: 'filters.gaussian', params: { sigma: 1.6 } }] },
    measure: true,
  })
  assert.equal(batch.completed, 2)
  await run('batch_figure', { id: im.id, jobs: [{ object: im.object, label: 'Original' }, jobs[0]] })
  const grade = await run('color_lut', {
    layers: [{ kind: 'adjust', effect: 'invert' }],
    export: 'cube',
    size: 9,
    samples: [[0, 0.25, 1]],
  })
  assert.deepEqual(grade.mapped, [[1, 0.75, 0]])
  await run(
    'image_palette',
    {
      palette: {
        name: 'Dawn',
        colors: ['#000000', '#ff4400', '#ffffff'],
        mode: 'linear',
        positions: [0, 0.2, 1],
      },
    },
    true,
  )
  const rois = await run(
    'process_image',
    {
      sources,
      recipe: { rois: [{ type: 'line', name: 'Probe', x1: 12, y1: 90, x2: 49, y2: 5, width: 3 }] },
      returnPreview: false,
      export: 'rois',
    },
    true,
  )
  assert.equal((await run('read_regions', { bytes: rois.blob })).count, 1)
  const wb = await run(
    'write_workbook',
    {
      tables: [
        {
          name: 'Series',
          headers: ['Before', 'After'],
          rows: [
            [3, 5],
            [6, 7],
            [8, 11],
          ],
        },
      ],
      format: 'xlsx',
    },
    true,
  )
  await run('read_worksheet', { format: 'xlsx', bytes: wb.blob })
  await run('assist_figure', { question: 'Plot a scatterplot', useModel: false }).then((r) =>
    assert.equal(r.tools[0].options.mark, 'points'),
  )
  if (ids.has('desktop_exchange')) {
    const availability = await run('desktop_exchange', { action: 'info' })
    assert.ok(Array.isArray(availability.apps))
  }

  const { editor } = await run('editor_guide')
  const tested = new Set()
  const file = new URL('../tests/fixtures/mcp-edit-cases.json', import.meta.url)
  for (const { project, commands, count } of JSON.parse(readFileSync(file, 'utf8'))) {
    const ops = commands.map((c) => c.op)
    try {
      const item = await run('import_figure', { project })
      assert.ok(item.id)
      const r = await run('edit_figure', { id: item.id, commands, dryRun: true })
      assert.equal(r.dryRun, true)
      assert.equal(r.log.length, commands.length)
      assert.equal(r.count, count, 'Unexpected number of objects')
      ops.forEach((op) => tested.add(op))
    } catch (error) {
      throw new Error('Editing ' + project.name + ' with ' + ops.join(', ') + ': ' + error.message, {
        cause: error,
      })
    }
  }
  assert.deepEqual(tested, new Set(editor.commands), 'Editor commands differ from packaged examples')
  assert.deepEqual(
    [...ids].filter((k) => !used.has(k)),
    [],
    'An advertised tool was not exercised',
  )
  return { toolsChecked: used.size, operationsChecked: tested.size }
}
