import test from 'node:test'
import releaseInfo from '../package.json' with { type: 'json' }
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { scienceService } from '../scripts/science.mjs'
import { Resvg } from '@resvg/resvg-js'
import { engine, ScienceData, ScientificDrawing, AnalysisGuide } from '../scripts/common.mjs'
import { handle, service } from '../server/api.mjs'

const available = scienceService()
available?.close()
const enabled = { skip: available ? false : 'Requires a local science environment' }

test('The hosted worker never accepts private computation jobs', async () => {
  const request = new Request('https://studio.example/api/science', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'ping' }),
  })
  assert.equal((await handle(request, engine, {})).status, 503)
  const m = await service(engine, {}, 'https://studio.example').rpc({ method: 'tools/list' })
  assert.ok(!m.result.tools.some((t) => t.name === 'process_image'))
})

test('The same private worker handles editor requests and local MCP', enabled, async (t) => {
  const science = scienceService()
  t.after(() => science.close())
  const url = 'http://127.0.0.1:4173'
  const request = (origin, action, input) =>
    handle(
      new Request(url + '/api/science', {
        method: 'POST',
        headers: { origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, input }),
      }),
      engine,
      {},
      url,
      science,
    )
  assert.equal((await request('https://elsewhere.test', 'ping')).status, 403)
  assert.equal((await request(url, 'script')).status, 400)
  const api = service(engine, {}, url, science)
  const tools = (await api.rpc({ id: 1, method: 'tools/list' })).result.tools
  const talk = (name, args) =>
    api.rpc({ method: 'tools/call', id: 2, params: { name, arguments: args } }).then((v) => v.result)
  for (const name of [
    'science_catalog',
    'analysis_example',
    'analysis_guide',
    'analyze_data',
    'read_worksheet',
    'inspect_layered_file',
    'inspect_pdf',
    'import_pdf',
    'inspect_slides',
    'import_slides',
    'image_macro',
    'process_image',
  ])
    assert.ok(tools.some((t) => t.name === name))
  const sourceDoc = engine.author.edit({ name: 'Visits', w: 900, h: 640, things: [] }, [
    { op: 'table', options: { preset: 'groups', id: 'groups' } },
    { op: 'artboard', options: { action: 'setup', name: 'Day 0' } },
    { op: 'artboard', options: { action: 'duplicate', id: 'second', name: 'Day 7' } },
  ]).doc
  const exported = await engine.press().publish(sourceDoc, { format: 'pptx' })
  const deck = { name: 'Study.pptx', bytes: Buffer.from(exported.data).toString('base64') }
  const indexSlides = await api.execute('inspect_slides', deck)
  assert.deepEqual(
    indexSlides.slides.map((s) => s.name),
    ['Day 0', 'Day 7'],
  )
  const readDeck = await api.execute('import_slides', {
    file: deck,
    slides: [2, 1],
    dryRun: true,
    preview: true,
  })
  assert.deepEqual(
    readDeck.slides.map((n) => n.number),
    [2, 1],
  )
  assert.equal(readDeck.slides[1].counts.table, 1)
  assert.ok(readDeck.preview.startsWith('data:image/png;base64,'))
  assert.ok(readDeck.dryRun)
  const catalog = await api.execute('science_catalog', { area: 'analysis', id: 'anova' })
  assert.ok(catalog.controls.posthoc.choices.some(([key]) => key === 'dunnett'))
  const known = await api.execute('science_catalog', {
    area: 'analysis',
    query: 't-test',
    category: 'Compare groups',
  })
  assert.ok(known.commands.some((c) => c.id === 'welch'))
  assert.ok(known.commands.every((c) => c.category === 'Compare groups'))
  assert.equal(
    known.categories.reduce((n, c) => n + c.count, 0),
    known.available,
  )
  const goals = await api.execute('analysis_guide', {})
  assert.ok(goals.goals.some((g) => g.id === 'association'))
  const routes = await api.execute('analysis_guide', { goal: 'association' })
  assert.ok(routes.questions.some((q) => q.id === 'repeated'))
  const candidates = await api.execute('analysis_guide', {
    goal: 'association',
    question: 'repeated',
    table: {
      headers: ['Subject', 'Value'],
      rows: [
        ['private-name', 7],
        ['trial', null],
      ],
    },
  })
  assert.equal(candidates.methods[0].id, 'repeated_corr')
  assert.equal(candidates.methods[0].status, 'short')
  assert.equal(candidates.worksheet.complete, 1)
  assert.ok(!JSON.stringify(candidates).includes('private-name'))
  const reverse = await api.execute('analysis_guide', { method: 'crossed_split' })
  assert.equal(reverse.matches[0].question, 'two')
  const plan = await api.execute('science_catalog', { area: 'analysis', id: 'plan_t' })
  assert.equal(plan.command.settingsOnly, true)
  const power = await api.execute('analyze_data', {
    method: 'plan_t',
    options: { planDesign: 'paired', attrition: 15 },
  })
  assert.deepEqual(power.tables[0].rows[0].slice(0, 3), [34, 34, 40])
  assert.equal(power.plots.length, 2)
  const intervals = await api.execute('science_catalog', { area: 'analysis', id: 'cox_intervals' })
  assert.match(intervals.controls.hazardModel.syntax, /A\*B/)
  const coxData = {
    headers: ['Subject', 'Start', 'Stop', 'Event', 'Score', 'Group'],
    rows: Array.from({ length: 64 }, (_, i) => {
      const stop = 6 + (i % 18),
        group = i % 3 === 0 ? 'A' : 'B'
      return [
        [i, 0, 5, 0, Math.sin(i), group],
        [i, 5, stop, i % 5 === 1 ? 0 : 1, Math.cos(i), group],
      ]
    }).flat(),
  }
  const fitted = await api.execute('analyze_data', {
    method: 'cox_intervals',
    table: coxData,
    options: {
      hazardModel: 'A*B',
      termCoding: { B: 'A' },
      phTest: 'time',
      scaledResiduals: true,
      eventResiduals: 'predictor',
      influencePlot: true,
    },
  })
  const hazard = (name) => fitted.tables.find((t) => t.name === name).rows
  assert.equal(hazard('Cox model').length, 3)
  assert.equal(hazard('Proportional hazards test').at(-1)[2], 3)
  assert.equal(hazard('Observation residuals').length, 128)
  assert.equal(hazard('DFBETA').length, 64)
  assert.match(fitted.plots[2].title, /Scaled Schoenfeld/)
  const sub = await api.execute('science_catalog', { area: 'analysis', id: 'fine_gray' })
  assert.equal(sub.controls.targetCause.default, 1)
  const competing = await api.execute('analyze_data', {
    method: 'fine_gray',
    table: {
      headers: ['Time', 'Code', 'Site', 'Score'],
      rows: coxData.rows
        .filter((r) => r[1] === 5)
        .map(([id, , t, d, x, g]) => [t, d === 0 ? 0 : 1 + (id % 2), g, x]),
    },
    options: {
      targetCause: 2,
      censorGroups: true,
      riskWeights: true,
      causeSpecific: true,
      eventBands: true,
      profileTimes: [1, 6, 12, 25],
      eventProfiles: {
        fields: ['Score'],
        rows: [
          { name: 'Low', values: [-0.5] },
          { name: 'High', values: [0.5] },
        ],
      },
    },
  })
  assert.match(sub.controls.eventProfiles.help, /fields/)
  assert.equal(competing.tables.find((t) => t.name === 'Profile readings').rows.length, 8)
  const curvesByProfile = competing.plots.find((p) => p.title === 'Cumulative incidence by profile')
  assert.equal(curvesByProfile.series[0].shape, 'band')
  assert.ok(ScientificDrawing.svg(ScienceData.chart({ plot: curvesByProfile })).includes('High'))
  assert.equal(competing.tables[0].name, 'Fine–Gray model')
  assert.equal(competing.plots[0].series.length, 2)
  assert.equal(competing.plots.find((p) => p.title === 'Estimated censoring survival').series.length, 2)
  const mixed = await api.execute('science_catalog', { area: 'analysis', id: 'mixed_factorial' })
  assert.match(mixed.controls.levelOrder.help, /reference/)
  assert.match(mixed.controls.contrastPlan.help, /terms/)
  assert.match(mixed.controls.contrastInference.help, /maxT/)
  const chosen = await api.execute('analyze_data', {
    method: 'factorial',
    table: {
      headers: ['Group', 'Visit', 'Score'],
      rows: [
        ['A', 'Start', 3],
        ['A', 'Start', 5],
        ['A', 'End', 6],
        ['A', 'End', 8],
        ['B', 'Start', 1],
        ['B', 'Start', 3],
        ['B', 'End', 7],
        ['B', 'End', 9],
      ],
    },
    options: {
      contrastSet: 'planned',
      contrastInference: 'bonferroni',
      contrastPlan: {
        factors: ['Group', 'Visit'],
        rows: [
          {
            name: 'Within A',
            terms: [
              { cell: ['A', 'End'], weight: 1 },
              { cell: ['A', 'Start'], weight: -1 },
            ],
          },
          {
            name: 'Difference in changes',
            terms: [
              { cell: ['A', 'End'], weight: -1 },
              { cell: ['A', 'Start'], weight: 1 },
              { cell: ['B', 'End'], weight: 1 },
              { cell: ['B', 'Start'], weight: -1 },
            ],
          },
        ],
      },
    },
  })
  const plannedRows = chosen.tables.find((t) => t.name === 'Planned contrasts')
  assert.deepEqual(
    plannedRows.rows.map((r) => [r[4], r.at(-1)]),
    [
      [3, 2],
      [3, 2],
    ],
  )
  assert.equal(chosen.plots.find((p) => p.title === 'Compared means').tests.length, 1)
  assert.deepEqual(chosen.plots.find((p) => p.title === 'Planned differences').categories, [
    'Within A',
    'Difference in changes',
  ])
  assert.equal(mixed.command.categorySlots.start, 1)
  assert.deepEqual(
    mixed.controls.dfMethod.choices.map(([id]) => id),
    ['wald', 'kr', 'sat'],
  )
  const repeated = await api.execute('analyze_data', {
    method: 'mixed_factorial',
    table: {
      headers: ['Subject', 'Visit', 'Readout'],
      rows: [1, 3, 8, 2, 6, 9, 10].flatMap((a, i) => [
        [i, 'A', a],
        [i, 'B', a + 1 + (i % 3)],
      ]),
    },
    options: { dfMethod: 'kr', levelOrder: { 1: ['B', 'A'] } },
  })
  assert.equal(repeated.tables.find((t) => t.name === 'Estimated means').rows[0][0], 'B')
  assert.ok(Math.abs(repeated.tables[0].rows[0][3] - 6) < 1e-5)
  assert.ok(repeated.tables.find((t) => t.name === 'Pairwise contrasts').headers.includes('df'))
  const portrait = await api.execute('analyze_data', {
    method: 'paired_values',
    table: {
      headers: ['Time', 'ID', 'Volume'],
      rows: [
        ['After', 'A', 14],
        ['Before', 'B', 12],
        ['Before', 'A', 8],
        ['After', 'B', 9],
      ],
    },
    options: { columns: ['Time', 'Volume', 'ID'], levelOrder: { 0: ['Before'] }, categoryLayer: 'plain' },
  })
  const paths = ScienceData.chart({ plot: portrait.plots[0] }).plot.series.filter((v) => v.shape === 'link')
  assert.deepEqual(
    paths.map((s) => s.points.map((p) => p[1])),
    [
      [8, 14],
      [12, 9],
    ],
  )
  const selection = await api.execute('science_catalog', { area: 'analysis', id: 'curve_set' })
  assert.equal(Object.keys(selection.equations).length, Object.keys(selection.models).length)
  const curves = await api.execute('analyze_data', {
    method: 'curve_set',
    table: await api.execute('analysis_example', { method: 'curve_set' }),
    options: {
      curveModels: selection.curveGuide.example,
      curveScore: 'mae',
      curveSplit: 'randomX',
    },
  })
  assert.equal(curves.tables[0].rows[0][0], 'Offset decay')
  assert.equal(curves.plots.length, 4)
  for (const plot of curves.plots) ScienceData.chart({ plot })
  assert.match(selection.curveGuide.comparison, /reviewCurve/)
  const compared = await api.execute('analyze_data', {
    method: 'curve_set',
    table: await api.execute('analysis_example', { method: 'curve_set' }),
    options: {
      curveModels: selection.curveGuide.example,
      curvePairs: 'all',
      fitChecks: 'all',
      reviewCurve: 3,
    },
  })
  const tableNamed = (name) => compared.tables.find((t) => t.name === name).rows
  assert.deepEqual(
    tableNamed('Nested curve tests').map((r) => r[2]),
    ['F', 'Skipped', 'Skipped'],
  )
  assert.equal(tableNamed('Diagnostic model')[0][0], 'Offset decay')
  assert.equal(tableNamed('Residual coordinates').length, 34)
  assert.ok(compared.plots.some((p) => p.title === 'Scale–location'))
  for (const plot of compared.plots) ScienceData.chart({ plot })
  const summarySpec = await api.execute('science_catalog', { area: 'analysis', id: 'global_fit' })
  const readings = await api.execute('analyze_data', {
    method: 'global_fit',
    table: await api.execute('analysis_example', { method: 'global_fit' }),
    options: {
      shared: ['Start', 'Plateau'],
      curveReadings: summarySpec.controls.curveReadings.guide.example,
    },
  })
  const estimates = readings.tables.find((t) => t.name === 'Derived values')
  assert.equal(estimates.rows.length, 8)
  const contrasts = readings.tables.find((t) => t.name === 'Derived comparisons')
  assert.equal(contrasts.rows.length, 4)
  assert.ok(contrasts.rows.every((row) => row[8] >= row[7] && row[9] === 'OK'))
  assert.ok(readings.plots.some((p) => p.title === 'Half-life'))
  for (const plot of readings.plots) ScienceData.chart({ plot })
  const math = await api.execute('science_catalog', { area: 'analysis', id: 'calculate' })
  assert.ok(math.functions.includes('rolling'))
  assert.ok(math.windows.conditional.includes('meanif'))
  const windowed = await api.execute('analyze_data', {
    method: 'calculate',
    table: {
      headers: ['Subject', 'Visit', 'Score'],
      rows: [
        ['A', 1, 8],
        ['B', 0, 7],
        ['A', 0, 5],
      ],
    },
    options: { worksheetMath: math.windows.examples.slice(2, 4).join('\n'), includeInput: false },
  })
  assert.deepEqual(windowed.tables[0].rows, [
    [3, 13],
    [0, 7],
    [0, 5],
  ])
  assert.match(math.guide, /col\(/)
  const calculated = await api.execute('analyze_data', {
    method: 'calculate',
    table: { headers: ['scores'], rows: [[2], [4], [6]] },
    options: { worksheetMath: 'smooth = rolling(A, 2)' },
  })
  assert.deepEqual(calculated.tables[0].rows, [
    [2, 2],
    [4, 3],
    [6, 5],
  ])
  const auc = await api.execute('science_catalog', { area: 'analysis', query: 'AUC' })
  assert.ok(auc.commands.some((c) => c.id === 'roc'))
  const design = await api.execute('science_catalog', { area: 'analysis', id: 'regression_models' })
  assert.equal(design.controls.termCoding.type, 'modelCoding')
  assert.match(design.controls.termModels.syntax, /intercept/)
  const predictors = await api.execute('analysis_example', { method: 'regression_models' })
  const adjustments = await api.execute('analyze_data', {
    method: 'regression_models',
    table: predictors,
    options: {
      termModels: 'A + B | A*B + A^2 + C',
      termCoding: { B: 'East' },
      termFocal: 'A',
      termBy: 'B',
    },
  })
  const modelTable = (title) => adjustments.tables.find((t) => t.name === title)?.rows
  assert.equal(modelTable('Model ranking').length, 2)
  assert.deepEqual(modelTable('Nested comparisons')[0].slice(0, 2), [1, 2])
  assert.equal(modelTable('Coefficient estimates').length, 8)
  const template = await api.execute('analysis_example', { method: 'welch' })
  const result = await request(url, 'analyze', { method: 'welch', table: template })
  assert.deepEqual(
    await result.json(),
    await api.execute('analyze_data', { method: 'welch', table: template }),
  )
  const images = await api.execute('science_catalog', { area: 'images', query: 'gaussian' })
  assert.ok(images.commands.some((c) => c.id === 'filters.gaussian'))
  const fiji = await api.execute('science_catalog', { area: 'images', id: 'fiji.projection' })
  assert.equal(fiji.command.source, 'Cellfolio')
  assert.equal(fiji.command.family, 'ImageJ')
  const compact = await api.execute('science_catalog', { area: 'images', id: 'classic.projection' })
  assert.equal(compact.command.id, 'classic.projection')
  assert.deepEqual(compact.command.params, fiji.command.params)
  const projected = await api.execute('process_image', {
    sources: [{ sample: 'stack' }],
    recipe: { steps: [{ op: compact.command.id }] },
    returnPreview: false,
  })
  assert.equal(projected.history[0].op, fiji.command.id)
  assert.equal(images.fiji.builtIn, true)
  assert.equal(Boolean(fiji.command.unavailable), !images.fiji.available)
  const restoration = await api.execute('science_catalog', { area: 'images', id: 'restore.detail' })
  const motionBlur = restoration.command.restorationGuide.examples[1]
  const recovered = await api.execute('process_image', {
    sources: motionBlur.sources,
    recipe: motionBlur.recipe,
    returnPreview: false,
  })
  assert.equal(recovered.images.length, 3)
  assert.ok(recovered.tables.some((t) => t.name === 'Restored images'))
  assert.deepEqual(
    recovered.images.at(-1).display.channels.map((c) => [c.min, c.max]),
    recovered.images[0].display.channels.map((c) => [c.min, c.max]),
  )
  const bands = await api.execute('science_catalog', { area: 'images', id: 'spectra.unmix' })
  assert.match(bands.command.spectralGuide.format, /component|source/i)
  const separated = await api.execute('process_image', {
    ...bands.command.spectralGuide.example,
    returnPreview: false,
  })
  assert.equal(separated.images[separated.image].shape.c, 4)
  assert.equal(separated.tables.find((t) => t.name === 'Source signatures').rows.length, 3)
  assert.ok(separated.tables.find((t) => t.name === 'Separation checks').rows[0][5] < 0.01)
  const fill = await api.execute('science_catalog', { area: 'layers', id: 'fill' })
  assert.ok(fill.gradient.includes('spiral'))
  for (const ext of ['psd', 'ora']) {
    const output = await talk('process_image', {
      sources: [{ sample: 'rgb' }],
      recipe: { steps: [], layers: [fill.example] },
      export: ext,
      returnPreview: false,
    })
    assert.equal(output.isError, undefined)
    const source = { name: 'illustration.' + ext, bytes: output.content[1].resource.blob }
    const details = await api.execute('inspect_layered_file', source)
    assert.equal(details.layers.length, 2)
    assert.equal(details.recipe.hideBase, true)
    const imported = await api.execute('process_image', {
      sources: [source],
      recipe: details.recipe,
      returnPreview: false,
    })
    assert.equal(imported.displayLayers, 2)
  }
  const mask = await api.execute('science_catalog', { area: 'layers', id: 'mask' })
  assert.ok(mask.kind.includes('frequency'))
  const patterned = await talk('process_image', {
    sources: [{ sample: 'rgb' }],
    recipe: { steps: [], layers: [fill.example] },
  })
  assert.equal(patterned.isError, undefined)
  const repair = await api.execute('science_catalog', { area: 'layers', id: 'repair' })
  const restored = await api.execute('process_image', {
    sources: [{ sample: 'rgb' }],
    recipe: { layers: [repair.example] },
    export: 'psd',
    returnPreview: false,
  })
  assert.ok(restored.notes.includes(repair.disclosure))
  assert.equal(restored.exportLayers.length, 2)
  const brush = await api.execute('science_catalog', { area: 'layers', id: 'selection' })
  assert.ok(brush.methods.includes('Watershed'))
  const drawn = await talk('process_image', {
    sources: [{ sample: 'rgb' }],
    recipe: { steps: [], layers: [{ kind: 'opacity', retain: true, mask: brush.example }] },
    showMask: 0,
    maskView: 'outline',
    maskRegion: true,
  })
  const picked = JSON.parse(drawn.content[0].text).maskRegion
  assert.ok(picked.rle.length)
  const brushMeasurement = await api.execute('process_image', {
    sources: [{ sample: 'rgb' }],
    recipe: { steps: [{ roi: picked, op: 'analyze.measure' }] },
    returnPreview: false,
  })
  assert.equal(brushMeasurement.tables[0].rows.length, 1)
  const composite = {
    sources: [{ sample: 'rgb' }],
    recipe: { steps: [], layers: [mask.example] },
    showMask: 0,
  }
  const look = await talk('process_image', composite)
  const local = await request(url, 'image', composite)
  assert.equal(look.isError, undefined)
  const data = await local.json()
  assert.ok(look.content[1].data === data.preview.split(',')[1])
  const previews = await talk('process_image', {
    sources: [{ sample: 'rgb' }],
    returnPreview: false,
    effectSheet: { effects: ['aperture', 'simulate', { id: 'screen', params: { mode: 'CMYK' } }] },
  })
  assert.equal(previews.isError, undefined)
  const cells = JSON.parse(previews.content[0].text).effectSheet
  assert.deepEqual(
    cells.cells.map((c) => c.id),
    ['aperture', 'simulate', 'screen'],
  )
  assert.equal(cells.preview, undefined)
  assert.equal(previews.content[cells.contentIndex].mimeType, 'image/png')
  const macros = await api.execute('image_macro', { query: 'Gaussian Blur', limit: 1 })
  assert.equal(macros.commands[0].op, 'filters.gaussian')
  assert.equal(macros.nextOffset, 1)
  const recording = await talk('image_macro', {
    source: 'for (i=0;i<3;i++){ makeOval(40*i,12,10,10); run("Measure"); }',
  })
  assert.equal(JSON.parse(recording.content[0].text).recipe.steps.length, 3)
  const counts = await api.execute('process_image', {
    sources: [{ sample: 'spots' }],
    recipe: JSON.parse(recording.content[0].text).recipe,
    returnPreview: false,
  })
  assert.equal(counts.tables[0].rows.length, 3)
  const adaptive = await api.execute('image_macro', {
    source: 'getDimensions(w,h,c,z,t); makeRectangle(w/4,h/4,w/2,h/2);run("Measure");',
    image: counts.images[counts.image],
  })
  assert.deepEqual(adaptive.bindings, ['dimensions'])
  assert.deepEqual(adaptive.recipe.steps[0].roi, { type: 'rect', x: 100, y: 75, w: 200, h: 150 })
  assert.equal(
    (await api.execute('image_macro', { recipe: JSON.parse(recording.content[0].text).recipe })).complete,
    true,
  )
  const prompts = await api.execute('image_macro', {
    source:
      'macro "First" { run("Invert"); } macro "Second" {n=getNumber("Count",1); for(i=0;i<n;i++){run("Measure");}}',
    entry: 1,
    inputs: { Count: 3 },
    review: true,
  })
  assert.equal(prompts.entries[1].name, 'Second')
  assert.equal(prompts.fields[0].value, 3)
  assert.equal(prompts.recipe.steps.length, 3)
  const external = await talk('image_macro', { source: 'run("Open...", "open=outside.tif");' })
  assert.ok(external.isError)
  const native = await talk('process_image', {
    sources: [{ sample: 'stack' }],
    recipe: { steps: [{ op: 'fiji.projection' }, { op: 'fiji.measure' }] },
    returnPreview: false,
  })
  assert.equal(images.fiji.available, true)
  {
    assert.equal(native.isError, undefined, native.content[0].text.slice(0, 200))
    const result = JSON.parse(native.content[0].text)
    assert.equal(result.history[1].engine, 'Cellfolio ImageJ')
    assert.ok(result.history[1].version)
    assert.equal(result.tables[0].rows.length, 2)
  }
  const calculation = await api.execute('science_catalog', { area: 'images', id: 'pixels.formula' })
  assert.ok(calculation.command.formulaGuide.examples['Horizontal derivative'])
  const diff = await api.execute('process_image', {
    sources: [{ sample: 'stack' }],
    recipe: { steps: [{ op: 'pixels.channel', params: { formula: 'channel(1)-channel(2)' } }] },
    probe: [[5, 3]],
    returnPreview: false,
  })
  const raw = await api.execute('process_image', {
    sources: [{ sample: 'stack' }],
    probe: [[5, 3]],
    returnPreview: false,
  })
  assert.equal(diff.pixels[0][2], raw.pixels[0][2] - raw.pixels[0][3])
  assert.equal(diff.images[1].shape.z, 9)
  const stitched = await talk('process_image', {
    sources: [{ sample: 'spots' }, { sample: 'spots' }],
    recipe: {
      steps: [{ op: 'registration.tile_grid', params: { refine: false, overlap_x: 0, across: 2 } }],
    },
    thumbnails: [0, 1, 2],
    maxSide: 132,
    export: 'tile_config',
    returnPreview: false,
  })
  assert.equal(stitched.isError, undefined, stitched.content[0].text.slice(0, 200))
  const mosaic = JSON.parse(stitched.content[0].text)
  assert.equal(mosaic.images[2].shape.x, mosaic.images[0].shape.x * 2)
  assert.equal(mosaic.thumbnails.length, 3)
  for (const view of mosaic.thumbnails) {
    assert.equal(stitched.content[view.contentIndex].type, 'image')
    assert.ok(!view.preview)
  }
  assert.match(
    Buffer.from(stitched.content.find((c) => c.type === 'resource').resource.blob, 'base64').toString(
      'utf8',
    ),
    /tile-002[.]tif/,
  )
  const invalidMapping = await talk('process_image', {
    sources: [{ sample: 'spots' }, { sample: 'spots' }],
    recipe: {
      steps: [{ op: 'registration.spline_align', params: { target: 1, save_direct: 'local.txt' } }],
    },
    returnPreview: false,
  })
  assert.equal(invalidMapping.isError, true)
  const scanGuide = await api.execute('science_catalog', { area: 'images', id: 'scan.kinetics' })
  const lineScan = await talk('process_image', {
    sources: [{ sample: 'motion' }],
    recipe: { steps: [scanGuide.command.scanGuide.example] },
    returnPreview: false,
    includeScan: true,
  })
  assert.equal(lineScan.isError, undefined, lineScan.content[0].text.slice(0, 200))
  const kymo = JSON.parse(lineScan.content[0].text)
  assert.equal(kymo.scan.axisUnit, 's')
  assert.equal(kymo.scan.tracks[0].name, 'Object 1')
  assert.equal(kymo.scan.tracks[0].rows.length, 4)
  assert.equal(Buffer.from(kymo.scan.values, 'base64').length, kymo.scan.rows * kymo.scan.samples * 4)
  assert.match(ScientificDrawing.svg(ScienceData.chart({ plot: kymo.plots[0] })), /Distance/)
  const modelGuide = await api.execute('science_catalog', { area: 'images', id: 'tracking.edit_model' })
  const motion = await talk('process_image', {
    sources: [{ sample: 'timelapse' }],
    recipe: {
      steps: [
        {
          op: 'tracking.edit_model',
          params: { changes: modelGuide.command.editGuide.changes.slice(0, 5) },
        },
        { op: 'tracking.motion', params: { minimum: 2 } },
      ],
    },
    includeTracks: true,
    export: 'trackmate',
    returnPreview: false,
  })
  assert.equal(motion.isError, undefined, motion.content[0].text.slice(0, 200))
  const track = JSON.parse(motion.content[0].text)
  assert.equal(track.tracking.tracks[0].name, 'Path A')
  assert.equal(track.tracking.spots.length, 2)
  assert.equal(track.tracking.spots[1].x, 19.5)
  assert.equal(track.plots[0].series[0].points[0][0], 2)
  const model = motion.content[1].resource
  assert.equal(model.mimeType, 'application/xml')
  const traced = await talk('process_image', {
    sources: [{ sample: 'timelapse' }],
    recipe: {
      steps: [
        { op: 'tracking.load_model', params: { xml: Buffer.from(model.blob, 'base64').toString('utf8') } },
      ],
    },
    includeTracks: true,
    returnPreview: false,
    export: 'track_features',
  })
  assert.equal(traced.isError, undefined, traced.content[0].text.slice(0, 200))
  assert.deepEqual(JSON.parse(traced.content[0].text).tracking.tracks[0].edges, [[43, 44]])
  assert.equal(traced.content[1].resource.mimeType, 'application/zip')
  const trainingSource = {
    name: 'training.tsv',
    matrix: true,
    bytes: Buffer.from(
      Array.from({ length: 26 }, () => '0 '.repeat(14) + '200 '.repeat(14)).join('\n'),
    ).toString('base64'),
  }
  const marks = ['class:Dark', 'class:Light', 'check:Dark', 'check:Light'].map((name, i) => ({
    name,
    type: 'rect',
    x: i % 2 ? 18 : 2,
    y: i > 1 ? 16 : 2,
    w: 6,
    h: 6,
  }))
  const trained = await talk('process_image', {
    sources: [trainingSource],
    recipe: {
      steps: [
        {
          op: 'segment.train_classifier',
          rois: marks,
          params: {
            apply_now: false,
            classes: 'Dark,Light',
            n_trees: 16,
            features: ['Gaussian'],
            max_sigma: 2,
          },
        },
        { op: 'segment.assess' },
      ],
    },
    export: 'classifier',
    returnPreview: false,
  })
  assert.equal(trained.isError, undefined, trained.content[0].text.slice(0, 200))
  const evaluation = JSON.parse(trained.content[0].text)
  assert.deepEqual(evaluation.classifiers[0].counts, [36, 36])
  assert.equal(evaluation.tables.find((t) => t.name === 'Classifier checks').rows[0][0], 72)
  const training = trained.content[1].resource
  assert.ok(training.uri.endsWith('.cftrain'))
  const prediction = await api.execute('process_image', {
    sources: [trainingSource],
    recipe: {
      steps: [
        {
          op: 'segment.restore_training',
          params: { training: Buffer.from(training.blob, 'base64').toString() },
        },
      ],
    },
    probe: [
      [5, 2],
      [22, 4],
    ],
    returnPreview: false,
  })
  assert.deepEqual(
    prediction.pixels.map((p) => p[2]),
    [0, 1],
  )
  const instructions = await api.execute('science_catalog', { area: 'images', id: 'measure.mark' })
  assert.equal(instructions.command.markGuide.examples.length, 4)
  const count = await talk('process_image', {
    sources: [{ sample: 'spots' }],
    recipe: {
      steps: [
        { op: 'measure.mark', params: { marks: instructions.command.markGuide.examples } },
        { op: 'measure.neighbors' },
      ],
    },
    includeMarks: true,
    export: 'counter_xml',
    returnPreview: false,
  })
  assert.equal(count.isError, undefined, count.content[0].text.slice(0, 200))
  const measured = JSON.parse(count.content[0].text)
  assert.equal(measured.markCount, 4)
  assert.equal(measured.marks[1].name, 'Group B')
  assert.equal(measured.tables.find((t) => t.name === 'Rulers').rows.length, 2)
  assert.equal(measured.tables.find((t) => t.name === 'Neighbor distances').rows.length, 2)
  assert.match(
    Buffer.from(count.content[1].resource.blob, 'base64').toString('utf8'),
    /CellCounter_Marker_File/,
  )
  const palette = {
    name: 'Dawn',
    colors: ['#000000', '#ff4400', '#ffffff'],
    mode: 'linear',
    positions: [0, 0.2, 1],
  }
  const lookup = await talk('science_catalog', { area: 'layers', id: 'color_lut' })
  const presets = JSON.parse(lookup.content[0].text).guide.presets
  assert.ok(presets.includes('Cyanotype'))
  const grade = await talk('color_lut', {
    layers: [{ kind: 'adjust', effect: 'invert' }],
    export: 'cube',
    size: 9,
    samples: [[0, 0.25, 1]],
  })
  assert.equal(grade.isError, undefined, grade.content[0].text.slice(0, 200))
  assert.deepEqual(JSON.parse(grade.content[0].text).mapped, [[1, 0.75, 0]])
  assert.ok(grade.content[1].resource.uri.endsWith('.cube'))
  const readGrade = await talk('color_lut', {
    look: { bytes: grade.content[1].resource.blob },
    samples: [[0.5, 0, 1]],
  })
  const entry = JSON.parse(readGrade.content[0].text)
  assert.deepEqual(entry.mapped, [[0.5, 1, 0]])
  assert.equal(entry.layer.params.look.edge, 9)
  const rendered = await talk('process_image', {
    sources: [{ sample: 'spots' }],
    recipe: { layers: [entry.layer] },
    returnPreview: false,
  })
  assert.equal(rendered.isError, undefined, rendered.content[0].text.slice(0, 200))
  const ramp = await talk('image_palette', { palette })
  assert.equal(ramp.isError, undefined, ramp.content[0].text.slice(0, 200))
  assert.equal(JSON.parse(ramp.content[0].text).table[51], '#ff4400')
  const lut = ramp.content[1].resource
  assert.ok(lut.uri.endsWith('.lut'))
  assert.equal(Buffer.from(lut.blob, 'base64').length, 768)
  const repainted = await talk('process_image', {
    sources: [{ sample: 'spots' }],
    recipe: { display: { mode: 'single', channels: [{ palette, gamma: 1.75 }] } },
    export: 'lut',
    returnPreview: false,
  })
  assert.equal(repainted.content[1].resource.blob, lut.blob)
  assert.deepEqual(JSON.parse(repainted.content[0].text).images[0].display.channels[0].palette, palette)
  const badAdapter = await talk('process_image', {
    sources: [{ sample: 'spots' }],
    recipe: { steps: [{ op: 'fiji.measure', params: { path: 'image.tif' } }] },
  })
  assert.equal(badAdapter.isError, true)

  const r = await talk('process_image', {
    sources: [{ sample: 'spots' }],
    recipe: { steps: ['threshold.compute', 'threshold.apply', 'analyze.particles'].map((op) => ({ op })) },
    maxSide: 180,
  })
  assert.equal(r.isError, undefined, r.content[0].text.slice(0, 200))
  assert.equal(JSON.parse(r.content[0].text).regionCount, 30)
  assert.equal(r.content[1].mimeType, 'image/png')
  assert.equal(Buffer.from(r.content[1].data, 'base64').toString('ascii', 1, 4), 'PNG')
  const panel = await talk('process_image', {
    sources: [{ sample: 'stack' }],
    sequence: { axis: 'c', width: 200 },
    export: 'sheet',
  })
  assert.equal(panel.content[1]?.type, 'image')
  assert.equal(JSON.parse(panel.content[0].text).sequence.columns, 3)
  const frames = await talk('process_image', {
    sources: [{ sample: 'stack' }],
    sequence: { axis: 'z', width: 100 },
    export: 'frames',
  })
  assert.equal(frames.content[1]?.resource?.mimeType, 'application/zip')
  const region = { type: 'line', name: 'Probe', x1: 12, y1: 90, x2: 49, y2: 5, width: 3 }
  const rois = await talk('process_image', {
    sources: [{ sample: 'spots' }],
    recipe: { rois: [region] },
    returnPreview: false,
    export: 'rois',
  })
  assert.equal(rois.content[1]?.resource?.mimeType, 'application/zip')
  const imported = await api.execute('read_regions', { bytes: rois.content[1].resource.blob })
  assert.equal(imported.count, 1)
  for (const [k, v] of Object.entries(region)) assert.equal(imported.regions[0][k], v)
  const no = await talk('process_image', {
    sources: [{ sample: 'spots' }],
    recipe: { steps: [{ op: 'script.run_ij_macro' }] },
  })
  assert.equal(no.isError, true)
  const jobs = await Promise.all(
    ['paired', 'welch', 'student'].map((method) => science.run('analyze', { method, table: template })),
  )
  assert.deepEqual(
    jobs.map((r) => r.method),
    ['paired', 'welch', 'student'],
  )
  const abort = new AbortController()
  abort.abort()
  await assert.rejects(science.run('catalog', {}, abort.signal), /Cancelled/)
  assert.equal((await science.run('ping')).version, releaseInfo.version)
})

test('Every registered method can run its example through the packaged transport', enabled, async (t) => {
  const science = scienceService()
  t.after(() => science.close())
  const catalog = await science.run('catalog')
  const paths = AnalysisGuide.paths
  const covered = new Set(paths.flatMap((path) => path.questions.flatMap((q) => q.methods)))
  assert.deepEqual(covered, new Set(catalog.methods.map((m) => m.id)))
  assert.equal(new Set(paths.map((p) => p.id)).size, paths.length)
  for (const path of paths) {
    assert.equal(new Set(path.questions.map((q) => q.id)).size, path.questions.length)
    for (const q of path.questions) {
      const picks = AnalysisGuide.guide(catalog.methods, { goal: path.id, question: q.id })
      assert.ok(picks.methods.length)
      assert.deepEqual(
        picks.methods.map((m) => m.id),
        q.methods,
      )
    }
  }
  const failures = []
  for (const m of catalog.methods) {
    try {
      const data = await science.run('sample', { method: m.id })
      const options = Object.fromEntries(m.controls.map((id) => [id, catalog.controls[id].default]))
      const result = await science.run('analyze', { method: m.id, table: data, options })
      assert.equal(result.method, m.id)
      for (const field of ['table', 'plot']) {
        for (const item of result[field + 's']) {
          const chart = ScienceData.chart({ [field]: item })
          const svg = ScientificDrawing.svg(chart)
          assert.doesNotMatch(svg, /\b(NaN|Infinity|undefined)\b/)
          assert.ok(new Resvg(svg, { fitTo: { mode: 'width', value: 160 } }).render().height > 0)
        }
      }
    } catch (e) {
      failures.push([m.id, e.message])
    }
  }
  assert.deepEqual(failures, [])
})
test('Local stdio handles scientific tools and terminates cleanly', enabled, () => {
  const requests = [
    { name: 'read_worksheet', arguments: { format: 'tsv', text: 'A\tB\n5\t6\n7\t8' } },
    { name: 'science_catalog', arguments: { area: 'analysis', id: 'welch' } },
  ]
  const input =
    requests
      .map((params, i) => JSON.stringify({ jsonrpc: '2.0', id: i + 1, method: 'tools/call', params }))
      .join('\n') + '\n'
  const run = spawnSync(process.execPath, ['scripts/stdio.mjs'], {
    input,
    encoding: 'utf8',
    timeout: 120000,
  })
  assert.equal(run.status, 0, run.stderr?.slice(-500))
  const [a, b] = run.stdout
    .trim()
    .split('\n')
    .map((l) => JSON.parse(JSON.parse(l).result.content[0].text))
  assert.deepEqual(a.table.headers, ['A', 'B'])
  assert.equal(b.command.id, 'welch')
})
