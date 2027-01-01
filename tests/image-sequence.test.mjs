import assert from 'node:assert/strict'
import test from 'node:test'
import { engine as E } from '../scripts/common.mjs'
import { scienceService } from '../scripts/science.mjs'
import { service } from '../server/api.mjs'

const C = E.author.ImageSequence
const previous = C.step('image:filters.gaussian', { sigma: 2 })
test('Interpret an image follow-up only in context and preserve requested settings', () => {
  const next = (q) => C.follow(previous, q)
  assert.deepEqual(next('set sigma to 1.5'), { replace: true, step: C.step(previous.id, { sigma: 1.5 }) })
  assert.deepEqual(next('Apply before measurements'), {
    replace: true,
    step: { ...previous, beforeMeasurements: true },
  })
  assert.deepEqual(next('Now invert it'), { step: C.step('image:edit.invert') })
  assert.deepEqual(next('make a binary mask with Li'), {
    step: C.step('image:binary.make', { method: 'Li' }),
  })
  assert.deepEqual(next('Then add a histogram with 20 bins'), {
    step: C.step('image:analyze.histogram', { bins: 20 }),
  })
  assert.deepEqual(next('Then add a median filter with radius 5'), {
    step: C.step('image:filters.median', { radius: 5 }),
  })
  assert.deepEqual(next('use the maximum z projection'), {
    step: C.step('image:stacks.z_project', { method: 'Max Intensity' }),
  })
  const light = C.step('effect:light', { brightness: 4 })
  assert.deepEqual(C.follow(light, 'set contrast to 7'), {
    replace: true,
    step: C.step('effect:light', { brightness: 4, contrast: 7 }),
  })
  assert.equal(C.follow(null, 'now invert it'), null)
  for (const q of [
    'How can I invert this?',
    'What is a histogram?',
    'Do not change sigma to 3',
    'use an example of a median filter',
    'plot a histogram of Area',
    'Plot a histogram of samples on worksheet Trial',
    'Make an icon of a histogram',
    'Add labels to a histogram',
    'Use the same chart',
  ])
    assert.equal(next(q), null, q)
})
test('All image actions can be chosen by their catalog ID for a subsequent step', async (t) => {
  const sc = scienceService()
  if (!sc) return t.skip('Requires the science worker')
  t.after(() => sc.close())
  const catalog = await sc.run('image_catalog')
  const ids = [
    ...catalog.commands.map((t) => 'image:' + t.id),
    ...catalog.layers.effects.map((t) => 'effect:' + t.id),
  ]
  assert.equal(ids.length, 541)
  for (const id of ids) {
    const action = C.follow(previous, id)
    assert.equal(action?.step.id, id, id)
    assert.deepEqual(C.clean(catalog, action.step), action.step, id)
  }
  for (const d of [
    { ...previous, bytes: 'bad' },
    { ...previous, id: 'image:unknown' },
    { ...previous, values: { sigma: -1 } },
    { ...previous, scope: 'invalid' },
    { ...previous, beforeMeasurements: 'yes' },
    { ...previous, values: { input: 123 } },
  ])
    assert.throws(() => C.clean(catalog, d))
  assert.throws(() => C.assemble(catalog, {}, Array(13).fill(previous)), /12/)
})
test('A proposal can be extended and revised before insertion. It targets one saved image and carries no pixels.', async (t) => {
  const sc = scienceService()
  if (!sc) return t.skip('Requires the science worker')
  t.after(() => sc.close())
  const records = new Map()
  const run = service(
    E,
    {
      write: (r) => records.set(r.id, structuredClone(r)),
      read: (key) => structuredClone(records.get(key)),
    },
    'cellfolio://studio',
    sc,
  ).execute
  const demo = await sc.run('image', { sources: [{ sample: 'spots' }], recipe: { steps: [] } })
  const sources = [{ name: 'Private test.png', bytes: demo.preview.split(',')[1] }]
  const { id, object } = await run('edit_image', { name: 'Signal', sources })
  const untouched = JSON.stringify(records.get(id))
  for (const start of [{ id, ids: [object] }, { imageSample: true }]) {
    let result, plan
    const n = records.size
    const ask = async (question, size) => {
      result = await run('assist_figure', {
        ...(plan ? { previousImage: plan } : start),
        question,
        preview: true,
        useModel: false,
      })
      plan = result.imagePlan
      assert.equal(plan.steps.length, size)
      assert.doesNotMatch(JSON.stringify(plan), /data:|bytes|\.png|sources|recipe/)
      const call = result.tools[0].edit
      assert.equal(call.arguments.dryRun, true)
      const temp = await run(call.name, { ...call.arguments, dryRun: true })
      assert.equal(temp.dryRun, true)
      assert.equal(records.size, n)
      if (!start.imageSample && size > 1) {
        assert.deepEqual(call.arguments.imageSteps, plan.steps)
        assert.doesNotMatch(JSON.stringify(call.arguments), /Private|bytes|base64|data:image/)
        const actual = await run('read_image', { id, object, imageSteps: plan.steps, maxSide: 960 })
        assert.equal(actual.preview === result.preview, true, question)
        if (result.image.table)
          assert.deepEqual(actual.tables.at(-1).rows.slice(0, 6), result.image.table.values)
      }
    }
    await ask('Gaussian blur with sigma 1.5', 1)
    await ask('Change sigma to 3', 1)
    assert.equal(plan.steps[0].values.sigma, 3)
    await ask('Invert it', 2)
    await ask('Show a histogram with 20 bins', 3)
    assert.equal(result.image.table.rows, 20)
    await ask('Use 12 bins', 3)
    assert.equal(result.image.table.rows, 12)
    await ask('Set brightness to 8', 4)
    await ask('Then add a median filter with radius 2', 5)
    await ask('Move it before measurements', 5)
    assert.deepEqual(result.imageOrder.processing.slice(-4), [
      'filters.gaussian',
      'edit.invert',
      'filters.median',
      'analyze.histogram',
    ])
    assert.ok(result.imageOrder.display.includes('light'))
    const saved = await run('edit_image', {
      ...result.tools[0].edit.arguments,
      dryRun: false,
      profiles: [0],
    })
    const doc = records.get(saved.id).doc
    assert.deepEqual(
      doc.things
        .at(-2)
        .imageLab.recipe.steps.slice(-4)
        .map((s) => s.op),
      result.imageOrder.processing.slice(-4),
    )
    assert.equal(doc.things.at(-1).chart.imageResult.image, saved.object)
    assert.equal(records.size, n + 1)
    assert.equal(JSON.stringify(records.get(id)) === untouched, true)
    await assert.rejects(
      run('assist_figure', { previousImage: plan, id: saved.id, question: 'Invert it' }),
      /differs/,
    )
    await assert.rejects(
      run('assist_figure', { previousImage: plan, question: 'Do not change anything' }),
      /Name one/,
    )
    await assert.rejects(
      run('assist_figure', {
        previousImage: plan,
        question: 'Show a histogram with 10 bins',
        imageOptions: { bins: 11 },
      }),
      /disagree/,
    )
    await assert.rejects(run('assist_figure', { previousImage: plan, question: 'edit', skill: 'edit' }))
    await assert.rejects(
      run('edit_image', { id, object, imageSteps: plan.steps, append: [{ op: 'edit.invert' }] }),
      /separately/,
    )
  }
})

test('Saved region chat interprets order, direction, labels and table revisions', () => {
  const read = (values) => C.step('image:regions.readout', values)
  const edit = (action, indices, values = {}) =>
    C.step('image:regions.manage', { action, indices, ...values })
  const request = read({ planes: 'All planes', indices: '3,1', append: false })
  for (const [text, step] of [
    ['Measure regions 3 and 1 on every plane', request],
    [
      'Measure regions 1, 3-5 across all time points with one row per plane',
      read({ planes: 'Time points', layout: 'One row per plane', indices: '1,3-5', append: false }),
    ],
    ['Measure all regions and append to measurements', read({ append: true, indices: '' })],
    ['Show region names', edit('Show names', '')],
    ['Show numbers for regions 1 and 3', edit('Show numbers', '1,3')],
    ['Move region 2 up 3px', edit('Move', '2', { dy: -3 })],
    ['Rotate regions 1 and 2 by 25 degrees counterclockwise', edit('Rotate', '1-2', { angle: -25 })],
    ['Scale region 3 to 90%', edit('Scale', '3', { sx: 0.9, sy: 0.9 })],
    ['Group regions 1, 2 as group 5', edit('Set group', '1-2', { group: 5 })],
    ['Rename region 2 to “Left Cell”', edit('Rename', '2', { label: 'Left Cell' })],
    ['Keep only regions 3 and 2', edit('Keep only', '3,2')],
  ]) {
    assert.equal(E.author.StudioAssistant.route({ question: text }).skill, 'image', text)
    assert.deepEqual(C.follow(request, text), { step }, text)
  }
  assert.deepEqual(C.follow(request, 'Use one row per plane'), {
    step: read({ ...request.values, layout: 'One row per plane' }),
    replace: true,
  })
  assert.deepEqual(C.follow(request, 'Use one row per region'), {
    step: read({ ...request.values, layout: 'One row per region' }),
    replace: true,
  })
  for (const s of [
    'Show names',
    'Delete all regions',
    'Rotate region 1',
    'Do not measure my regions',
    'Rename region 2 to A and move it',
    'Measure regions 3-1',
    'Measure regions 2 and 2',
    'How can I measure my regions?',
    'Make an icon of two regions',
  ])
    assert.equal(C.follow(request, s), null, s)
})

test('Recording, preview, group labels and a reordered series share one reversible image recipe', async (t) => {
  const sc = scienceService()
  if (!sc) return t.skip('Requires the science worker')
  t.after(() => sc.close())
  const records = new Map()
  const run = service(
    E,
    {
      write: (r) => records.set(r.id, structuredClone(r)),
      read: (key) => structuredClone(records.get(key)),
    },
    'cellfolio://studio',
    sc,
  ).execute
  const sources = [{ sample: 'stack' }]
  const recording = {
    source:
      'roiManager("Reset");for(i=0;i<3;i++){makeRectangle(10+i*80,50,45,75);roiManager("Add");}RoiManager.setPosition(0,0,0);roiManager("Multi-measure one");run("Select None");',
  }
  const { id, object } = await run('edit_image', { name: 'Windows', sources, recording })
  const before = JSON.stringify(records.get(id))
  let previousImage
  const ask = async (question, size) => {
    const r = await run('assist_figure', {
      ...(previousImage ? { previousImage } : { id, ids: [object] }),
      question,
      preview: true,
      useModel: false,
    })
    previousImage = r.imagePlan
    assert.equal(previousImage.steps.length, size)
    assert.doesNotMatch(JSON.stringify(previousImage), /recipe|data:image|sources|bytes/)
    assert.equal(r.tools[0].edit.arguments.dryRun, true)
    assert.equal(JSON.stringify(records.get(id)), before)
    return r
  }
  const rename = await ask('Rename region 2 to "Left Cell"', 1)
  assert.equal(rename.imagePlan.steps[0].values.label, 'Left Cell')
  const labels = await ask('Show region names', 2)
  assert.notEqual(labels.preview === rename.preview, true)
  const tall = await ask('Measure regions 3 and 1 on every plane', 3)
  assert.equal(tall.image.table.rows, 36)
  const wide = await ask('Use one row per plane', 3)
  assert.equal(wide.image.table.rows, 18)
  const trial = await run('read_image', { id, object, imageSteps: previousImage.steps, maxSide: 960 })
  assert.equal(trial.preview === wide.preview, true)
  assert.deepEqual(trial.tables[0].rows.slice(0, 6), wide.image.table.values)
  assert.equal(trial.regions[1].name, 'Left Cell')
  const opts = wide.tools[0].edit.arguments
  const done = await run('edit_image', { ...opts, dryRun: false })
  assert.notEqual(done.object, object)
  const stored = await run('read_image', { id: done.id, object: done.object })
  assert.deepEqual(stored.tables, trial.tables)
  assert.equal(stored.regions[1].name, 'Left Cell')
  const original = await run('read_image', { id, object })
  assert.equal(original.tables[0].rows.length, 54)
  assert.notEqual(original.regions[1].name, 'Left Cell')
})

test('The sampling example updates all 45 playback frames and only the moved signal', async (t) => {
  const sc = scienceService()
  if (!sc) return t.skip('Requires the science worker')
  t.after(() => sc.close())
  const records = new Map()
  const run = service(
    E,
    {
      write: (r) => records.set(r.id, structuredClone(r)),
      read: (key) => structuredClone(records.get(key)),
    },
    'cellfolio://studio',
    sc,
  ).execute
  const { id } = await run('open_example', { example: 'sampling-windows', dryRun: false })
  const project = records.get(id).doc
  const image = project.things.find((o) => o.imageLab)
  const input = structuredClone(image.imageLab.recipe)
  assert.equal(input.steps[2].roi.name, 'Window 2')
  input.steps[2].roi.x += 12
  const adjusted = await run('edit_image', { id, object: image.id, recipe: input })
  const result = records.get(adjusted.id).doc
  const series = (d) => d.things.find((o) => o.chart).chart.plot.series
  const frameList = (d) => d.things.find((o) => o.imageLab).imageLab.movie.frames
  const data = (d) => d.sheets[0].rows
  assert.equal(frameList(result).length, 45)
  assert.equal(
    frameList(result).every((v, i) => v !== frameList(project)[i]),
    true,
  )
  assert.deepEqual(series(result)[0], series(project)[0])
  assert.deepEqual(series(result)[2], series(project)[2])
  assert.notDeepEqual(series(result)[1], series(project)[1])
  for (const doc of [result, project]) {
    assert.equal(data(doc).length, 45)
    assert.equal(doc.storyboard[0].movie.link, 'index')
    for (const [k, s] of series(doc).entries()) {
      const col = doc.sheets[0].headers.indexOf('Mean' + (k + 1))
      assert.deepEqual(
        s.points,
        data(doc).map((r, i) => [i + 1, r[col]]),
      )
    }
  }
  assert.equal(records.get(id).doc.things.find((o) => o.imageLab).imageLab.recipe.steps[2].roi.x, 108)
})

test('Result prompts use named fields, specific tables and safe formula references', () => {
  const T = E.author.ImageTables
  for (const [text, values] of [
    [
      'Sort measurements by Mean descending',
      { action: 'Sort descending', column: 'Mean', table: 'Measurements' },
    ],
    [
      'Label measurement 2 as “Center left”',
      { action: 'Set text', column: 'Label', row: 2, label: 'Center left' },
    ],
    ['Copy measurements to "Summary"', { action: 'Copy table', table: 'Measurements', target: 'Summary' }],
    [
      'Sort table "Summary" by "Area" ascending',
      { action: 'Sort ascending', table: 'Summary', column: 'Area' },
    ],
    [
      'Rename measurement column Mean to "Brightness"',
      { action: 'Rename column', column: 'Mean', target: 'Brightness' },
    ],
    [
      'Center the Mean measurements',
      { column: 'Centered', table: 'Measurements', formula: 'col("Mean") - mean(col("Mean"))' },
    ],
    [
      'Add a results column "Integrated" = Area * Mean',
      { column: 'Integrated', table: 'Measurements', formula: 'col("Area") * col("Mean")' },
    ],
    [
      'Calculate the running mean of Mean in table "Overview"',
      { column: 'Running mean', table: 'Overview', formula: 'running_mean(col("Mean"))' },
    ],
  ]) {
    const expected = C.step('image:results.' + (values.action ? 'edit' : 'calculate'), values)
    assert.equal(E.author.StudioAssistant.route({ question: text }).skill, 'image', text)
    assert.deepEqual(C.follow(previous, text), { step: expected })
    assert.deepEqual(E.author.AssistantImage.infer(expected.id, text), values)
  }
  for (const text of [
    'Do not copy measurements to "Sheet"',
    'Delete all results',
    'Sort by x',
    'How do I label measurement 3?',
    'Sort measurements by Mean and delete the top row',
    'Add a results column "A" = import("os")',
    'Add a results column "B" = Mean + Area + Mean',
    'Clear measurements',
    'Call it "Scaled mean"',
  ])
    assert.equal(T.request(text), null, text)
  assert.equal(T.show({ op: 'results.edit', params: { action: 'Sort descending' } }, 'value'), false)
  assert.equal(T.show({ op: 'results.edit', params: { action: 'Delete rows' } }, 'last'), true)
})
test('Recorded tables and edited calculations replay after a chat preview and package round trip', async (t) => {
  const sc = scienceService()
  if (!sc) return t.skip('Requires the science worker')
  t.after(() => sc.close())
  const records = new Map()
  const run = service(
    E,
    {
      write: (r) => records.set(r.id, structuredClone(r)),
      read: (key) => structuredClone(records.get(key)),
    },
    'cellfolio://studio',
    sc,
  ).execute
  const sources = [{ sample: 'spots' }]
  const recording = {
    source:
      'for(i=0;i<4;i++){makeRectangle(10+i*36,30,30,47);run("Measure");setResult("Label",nResults-1,"R"+i);}updateResults();',
  }
  const { id, object } = await run('edit_image', { name: 'Window values', sources, recording })
  const orig = await run('read_image', { id, object })
  const before = JSON.stringify(records.get(id))
  let previousImage
  const ask = async (question, size, table = 'Measurements') => {
    const response = await run('assist_figure', {
      ...(previousImage ? { previousImage } : { id, ids: [object] }),
      question,
      preview: true,
      useModel: false,
    })
    previousImage = response.imagePlan
    assert.equal(previousImage.steps.length, size)
    assert.doesNotMatch(JSON.stringify(previousImage), /recipe|data:image|sources|bytes/)
    assert.equal(response.tools[0].edit.arguments.dryRun, true)
    assert.equal(JSON.stringify(records.get(id)), before)
    assert.equal(response.image.table.name, table)
    return response
  }
  await ask('Copy measurements to "Original"', 1, 'Original')
  await ask('Label measurement 2 as "Left side"', 2)
  await ask('Add a results column "Integrated" = Area * Mean', 3)
  await ask('Sort measurements by "Integrated" descending', 4)
  const sorted = await ask('Use ascending order', 4)
  const data = sorted.image.table.values
  assert.ok(data.every((r, i) => !i || r.at(-1) >= data[i - 1].at(-1)))
  assert.ok(data.every((r) => Math.abs(r.at(-1) - r[1] * r[2]) < 1e-5))
  assert.ok(data.some((r) => r.includes('Left side')))
  await ask('Calculate the running mean of Mean in Measurements', 5)
  const plan = await ask('Call it "Average so far"', 5)
  const out = plan.image.table
  assert.equal(out.headers.at(-1), 'Average so far')
  assert.equal(out.values[0].at(-1), data[0][2])
  assert.ok(Math.abs(out.values[1].at(-1) - (data[0][2] + data[1][2]) / 2) < 1e-6)
  const done = await run('edit_image', { ...plan.tools[0].edit.arguments, dryRun: false })
  const pack = await run('export_figure', { id: done.id, format: 'package', includeSources: true })
  const opened = await run('import_figure', { package: pack.resource.blob })
  const result = await run('read_image', { id: opened.id, object: done.object })
  assert.deepEqual(result.tables[1].rows, orig.tables[0].rows)
  assert.deepEqual(result.tables[0].rows, out.values)
  assert.deepEqual((await run('read_image', { id, object })).tables, orig.tables)
})

test('The measurement preview shows a changed cell beyond its first rows and columns', () => {
  const T = E.author.ImageTables
  const table = {
    name: 'Measurements',
    headers: Array.from({ length: 40 }, (_, i) => 'Sample ' + (i + 1)),
    rows: Array.from({ length: 100 }, (_, j) => Array.from({ length: 40 }, (_, k) => 100 * j + k)),
  }
  const step = {
    op: 'results.edit',
    params: { action: 'Set number', column: 'Sample 38', row: 88, value: 8737 },
  }
  const review = T.excerpt(table, step)
  assert.deepEqual(review.headers.slice(-2), ['Sample 11', 'Sample 38'])
  assert.equal(review.firstRow, 85)
  assert.equal(review.columnNumbers.at(-1), 38)
  assert.equal(review.values[3].at(-1), 8737)
  assert.deepEqual([review.rows, review.columns], [100, 40])
  assert.equal(
    T.excerpt(table, { ...step, params: { ...step.params, row: 0 } })
      .values.at(-1)
      .at(-1),
    9937,
  )
  const renamed = C.follow(
    C.step('image:results.calculate', { column: 'Centered', formula: 'A - mean(A)' }),
    'Call it ‘Scaled mean’',
  )
  assert.equal(renamed.step.values.column, 'Scaled mean')
  assert.equal(renamed.replace, true)
})
test('Review overlay steps, preserve selection and styling and reopen editable annotations', async (t) => {
  const sc = scienceService()
  if (!sc) return t.skip('Requires the science worker')
  t.after(() => sc.close())
  const records = new Map()
  const run = service(
    E,
    {
      write: (r) => records.set(r.id, structuredClone(r)),
      read: (key) => structuredClone(records.get(key)),
    },
    'cellfolio://studio',
    sc,
  ).execute
  const sources = [{ sample: 'spots' }]
  const { id, object } = await run('edit_image', { name: 'Drawings', sources, recipe: { steps: [] } })
  const before = JSON.stringify(records.get(id))
  const raw = await run('process_image', { sources, recipe: { steps: [] }, probe: [[35, 60]] })
  let previousImage, plan
  for (const [question, count] of [
    ['Draw an overlay ellipse at 20, 30 sized 70 by 54 in #02cebf', 1],
    ['Make it #199cde', 1],
    ['Add overlay text "Window α" at 115, 64', 2],
    ['Make it bold', 2],
    ['Tilt it by 12 degrees', 2],
    ['Use 24 px text', 2],
    ['Move it to 135, 80', 2],
    ['Rename overlay 1 to "Field A"', 3],
    ['Label overlay 1', 4],
    ['Move annotation 1 right 10 px', 5],
    ['Bring overlay 1 to the front', 6],
    ['Select annotation 2', 7],
  ]) {
    plan = await run('assist_figure', {
      ...(previousImage ? { previousImage } : { id, ids: [object] }),
      question,
      preview: true,
      useModel: false,
    })
    previousImage = plan.imagePlan
    assert.equal(previousImage.steps.length, count)
    assert.doesNotMatch(JSON.stringify(previousImage), /recipe|data:image|sources|bytes/)
    assert.equal(plan.tools[0].edit.arguments.dryRun, true)
    assert.equal(JSON.stringify(records.get(id)), before)
  }
  const preview = await run('read_image', {
    id,
    object,
    imageSteps: previousImage.steps,
    includeOverlays: true,
    probe: [[35, 60]],
  })
  assert.deepEqual(preview.pixels, raw.pixels)
  assert.equal(preview.region.name, 'Field A')
  const [label, ellipse] = preview.overlayItems
  assert.deepEqual(
    [label.text, label.bold, label.angle, label.font_size, label.x, label.y],
    ['Window α', true, 12, 24, 135, 80],
  )
  assert.deepEqual(ellipse.bounds, [30, 30, 70, 54])
  assert.equal(ellipse.labels.source, 'Names or numbers')
  const done = await run('edit_image', { ...plan.tools[0].edit.arguments, dryRun: false })
  const pack = await run('export_figure', { id: done.id, format: 'package', includeSources: true })
  const opened = await run('import_figure', { package: pack.resource.blob })
  const actual = await run('read_image', { id: opened.id, object: done.object, includeOverlays: true })
  assert.deepEqual(actual.overlayItems, preview.overlayItems)
  assert.deepEqual(actual.preview, preview.preview)
  const rerun = await run('process_image', {
    sources,
    recipe: { steps: previousImage.steps.map((s) => ({ op: s.id.slice(6), params: s.values })) },
    includeOverlays: true,
  })
  assert.deepEqual(rerun.overlayItems, actual.overlayItems)
})
test('Keep ambiguous drawing requests out of local annotation edits', () => {
  const O = E.author.OverlayTools
  for (const q of [
    'How do I label overlay 1?',
    'do not move overlay 1 to the back',
    'Select overlays 1 and 2',
    'Recolor annotations 1 and 1 in #001122',
    'Fill annotation one',
    'Move image 1',
    'Hide the cells',
    'Write this on the first slide',
  ])
    assert.equal(O.request(q), null, q)
  assert.deepEqual(O.request('Move overlays 1 and 2 down 2 px').step.values, {
    action: 'Move',
    indices: '1-2',
    dy: 2,
  })
  assert.deepEqual(O.request('Fill annotation 3 with #23aAbB at 75%').step.values, {
    action: 'Fill',
    indices: '3',
    fill: '#23aAbB',
    fill_opacity: 75,
  })
  assert.deepEqual(O.request('Move annotation 2 to (46.5, 37)').step.values, {
    action: 'Move to',
    indices: '2',
    target_x: 46.5,
    target_y: 37,
  })
  assert.equal(O.request('Move annotations 1 and 2 to 24, 18'), null)
  assert.deepEqual(O.request('Pin overlay 2 to frame 3').step.values, {
    action: 'Set position',
    indices: '2',
    t: 3,
  })
  assert.equal(O.request('Outline the selected region in #000099').step.values.kind, 'Selection')
  assert.equal(O.show({ op: 'overlay.annotate', params: { kind: 'Ellipse' } }, 'font_size'), false)
  assert.equal(O.show({ op: 'overlay.edit', params: { action: 'Format text' } }, 'bold'), true)
})
