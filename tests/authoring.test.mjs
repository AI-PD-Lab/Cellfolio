import test from 'node:test'
import { unzipSync, strFromU8 } from 'fflate'
import assert from 'node:assert/strict'
import { engine as E } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
import { scienceService } from '../scripts/science.mjs'
const A = E.author
const empty = { name: 'Study', w: 1190, h: 700, things: [] }
const sampleIds = ['a', 'b', 'c']
const source = E.validate({
  ...empty,
  things: sampleIds.map((id, i) => ({
    kind: 'rect',
    id,
    x: 100 + i * 170,
    y: 80 + i * 36,
    w: 30 + 10 * i,
    h: 40 + i * 20,
    color: '#CCDDFF',
  })),
})
function memory(science) {
  const entries = new Map()
  const add = async (r) => entries.set(r.id, structuredClone(r))
  const api = service(
    E,
    {
      write: add,
      update: add,
      read: async (k) => structuredClone(entries.get(k)),
      list: async () => ({ figures: [...entries.values()].map(({ doc, ...rest }) => rest) }),
    },
    'https://example.test',
    science,
  )
  return { ...api, entries }
}
const apply = (commands, doc = source) => A.edit(doc, commands)
const op = (op, options = {}, ids, as) => ({ op, options, ids, as })

test('All editor commands and artwork sources can be discovered on the illustration server', async () => {
  const api = memory()
  const guide = await api.execute('editor_guide', { examples: true })
  assert.ok(guide.commands.length >= 43)
  assert.ok(guide.commands.every((t) => t.description))
  assert.equal(guide.science, false)
  assert.equal(guide.installed.includes('edit_image'), false)
  assert.ok(guide.exports.includes('svg'))
  const result = await api.execute('edit_figure', guide.examples.draw)
  assert.equal(result.count, 2)
  const machine = await api.execute('browse_icons', { library: 'ml', limit: 3 })
  assert.equal(machine.icons.length, 3)
  assert.equal(machine.nextOffset, 3)
  assert.ok(machine.icons.every((o) => o.topic))
  const bio = await api.execute('browse_icons', { library: 'bio', ids: ['tc', 'b305', 'ml_mlp'] })
  assert.equal(bio.icons.length, 2)
  const tc = await api.execute('inspect_artwork', { key: 'tc', limit: 5 })
  const group = tc.groups.find((g) => g.name === 'Nucleus')
  assert.ok(group.last > group.first)
  const changed = await api.execute('edit_figure', {
    id: result.id,
    commands: [
      {
        op: 'parts',
        ids: [result.named.cell[0]],
        options: {
          ranges: [{ first: group.first, last: group.last, values: { tint: '#C9B9DE', strength: 58 } }],
        },
      },
    ],
  })
  const art = await api.execute('inspect_artwork', {
    id: changed.id,
    object: result.named.cell[0],
    offset: group.first,
    limit: 2,
  })
  assert.equal(art.slots[0].edits.tint, '#C9B9DE')
  assert.equal(art.slots[1].edits.strength, 58)
  assert.equal((await api.read(result.id)).doc.things[0].parts, undefined)
  const native = await api.execute('export_figure', { id: changed.id, format: 'project' })
  const copy = await api.execute('import_figure', { project: JSON.parse(native.resource.text) })
  assert.deepEqual((await api.read(copy.id)).doc, (await api.read(changed.id)).doc)
})
test('Transform transactions respect locks, groups, aliases, rotation and anchor points', () => {
  const d = apply([
    op('select', { kind: 'rect' }, undefined, 'picked'),
    op('align', { edge: 'top' }),
    op('distribute', { axis: 'x', gap: 12 }),
    op('group', { id: 'panels' }),
    op('transform', { scale: 2, anchor: [0, 0] }),
    op('move', { x: 0, y: 0 }),
    op('ungroup'),
    op('order', { to: 'front' }, ['a']),
    op('lock', {}, ['@picked']),
  ]).doc
  assert.deepEqual(
    d.things.map((o) => [o.id, o.x, o.y, o.w, o.locked]),
    [
      ['b', 84, 0, 80, true],
      ['c', 188, 0, 100, true],
      ['a', 0, 0, 60, true],
    ],
  )
  assert.throws(() => apply([op('move', { dx: 3 }, ['a'])], d), /Unlock/)
  assert.throws(
    () => apply([op('move', { dx: 3 }, ['a']), op('set', { values: { bad: 123 } })]),
    /Unknown layer/,
  )
  assert.throws(() => apply([op('move', { dx: 3 }, ['missing'])]), /does not exist/)
  assert.throws(
    () => apply([op('set', { values: JSON.parse('{"__proto__":{"bad":1}}') }, ['a'])]),
    /Unsafe/,
  )
  assert.equal(source.things[0].x, 100)
  const rounded = apply([
    op('select'),
    op('matchSize', { key: 'a' }),
    op('arrangeGrid', { cols: 2, gapX: 12, gapY: 5, x: 40, y: 20 }),
    op('resize', { width: 400, height: 170, proportional: false, anchor: [0, 0] }),
  ])
  const b = A.geometry.box(rounded.doc.things)
  assert.ok(Math.abs(b.w - 400) < 1e-10 && Math.abs(b.h - 170) < 1e-10 && b.x === 40 && b.y === 20)
  const flipped = apply([op('flip', { axis: 'x' }, ['b'])])
  assert.ok(flipped.doc.things[1].flip)
  const order = apply([op('order', { to: 'forward' }, ['a', 'b'])])
  assert.deepEqual(
    order.doc.things.map((t) => t.id),
    ['c', 'a', 'b'],
  )
})
test('Copies preserve internal connector targets and groups', () => {
  const r = apply([
    op('connect', { from: 'a', to: 'b', id: 'ab' }),
    op('group', { id: 'first' }, ['a', 'b', 'ab']),
    op('duplicate', { count: 2, dx: 0, dy: 180 }),
  ])
  const copies = r.doc.things.slice(-6)
  for (const i of [0, 3]) {
    const [a, b, line] = copies.slice(i, i + 3)
    assert.equal(line.from, a.id)
    assert.equal(line.to, b.id)
    assert.equal(a.group, line.group)
    assert.notEqual(line.group, 'first')
    assert.ok(line.y > 200)
  }
  assert.notEqual(copies[0].group, copies[3].group)
  const removed = apply([op('delete', {}, ['a'])], r.doc)
  assert.equal(removed.doc.things.find((o) => o.id === 'ab').from, undefined)
})
test('Rich text, gradient layers, biology brushes and ML components remain editable after rendering', async () => {
  const r = apply(
    [
      op('text', { id: 'label', text: 'F = ax2', fs: 20 }),
      op('textRange', { start: 6, script: 'super' }),
      op('replaceText', { find: 'ax', replace: 'bx' }),
      op('dna', { id: 'dna', duplex: { sites: 12 } }),
      op('dnaStyle', { values: { look: 'tiles', ends: [0, 1, 2, 0] } }),
      op('brush', { id: 'brush' }),
      op('brushPath', {
        points: [
          [0, 0.1],
          [0.5, 0.9],
          [1, 0.1],
        ],
      }),
      op('module', { label: 'Encoder', tone: 3 }),
      op('blockStyle', { mode: 'solid' }),
      op('path', { w: 90, h: 60, d: 'M5 5 L40 45 L80 6 Z' }),
      op('style', { values: { gradient: { ramp: 'linear', fill: '#0088AA', end: '#2468CD' } } }),
      op('replaceColor', { from: '#2468CD', to: '#BE5088' }),
      op('select'),
      op('panels', { rows: 2, cols: 3, fit: true, labels: 'lower', border: true }),
      op('guides', { rows: 2, cols: 3, margin: 30, gutter: 20 }),
    ],
    empty,
  )
  const t = r.doc.things.find((o) => o.id === 'label')
  assert.deepEqual(t.runs, [
    [0, 6, 0],
    [6, 7, 8],
  ])
  assert.equal(t.text, 'F = bx2')
  assert.equal(r.doc.guides.cols, 3)
  assert.equal(r.doc.things.find((o) => o.kind === 'path').gradient.end, '#BE5088')
  const svg = await E.graphics().svg(r.doc)
  assert.match(svg, /baseline-shift="super"/)
  assert.doesNotMatch(svg, /NaN|undefined|Infinity/)
  assert.deepEqual(E.validate(r.doc), r.doc)
})
test('Dry runs and failed transactions create no revisions. Project actions require exact IDs', async () => {
  const api = memory()
  const args = { name: 'Empty test', commands: [{ op: 'network', options: { widths: [2, 4, 3] } }] }
  const draft = await api.execute('edit_figure', { ...args, dryRun: true })
  assert.equal(draft.id, undefined)
  assert.equal(api.entries.size, 0)
  const r = await api.execute('edit_figure', args)
  const old = await api.read(r.id)
  await assert.rejects(
    api.execute('edit_figure', { id: r.id, commands: [{ op: 'move', ids: ['missing'] }] }),
  )
  await assert.rejects(api.execute('edit_figure', { id: r.id, commands: [{ op: 'unknown' }] }))
  await assert.rejects(
    api.execute('edit_figure', {
      id: r.id,
      commands: [
        {
          op: 'add',
          options: {
            objects: [{ id: 'src', kind: 'image', src: 'file:///tmp/x', x: 0, y: 0, w: 4, h: 3 }],
          },
        },
      ],
    }),
  )
  assert.equal(api.entries.size, 1)
  assert.deepEqual(await api.read(r.id), old)
  const rpc = await api.rpc({
    id: 1,
    method: 'tools/call',
    params: {
      name: 'export_figure',
      arguments: { id: r.id, format: 'svg', selection: r.selection.slice(-2) },
    },
  })
  assert.equal(rpc.result.content[1].resource.mimeType, 'image/svg+xml')
  assert.match(rpc.result.content[1].resource.text, /^<svg/)
  const clone = await api.execute('manage_figure', { id: r.id, action: 'duplicate', name: 'Copy' })
  await api.execute('manage_figure', { id: clone.id, action: 'trash' })
  assert.equal((await api.execute('list_figures', { trash: true })).figures.length, 1)
  await api.execute('manage_figure', { id: clone.id, action: 'restore' })
  assert.equal((await api.read(clone.id)).doc.name, 'Copy')
})

const probeScience = scienceService()
const enabled = !!probeScience
probeScience?.close()
test(
  'MCP applications create and refresh statistical and imaging projects in the editor store',
  { skip: !enabled },
  async (t) => {
    const sci = scienceService()
    t.after(() => sci.close())
    const api = memory(sci)
    const call = (name, args) => api.execute(name, args)
    const examples = (await call('editor_guide')).examples
    const plot = await call('analyze_figure', examples.analysis)
    assert.deepEqual(
      plot.outputs.map((o) => o.kind),
      ['plot', 'table'],
    )
    const ref = await call('inspect_figure', { id: plot.id, sheet: plot.sheet })
    assert.equal(ref.worksheet.values[0].length, 2)
    const info = { id: plot.id, sheet: plot.sheet, action: 'paste' }
    const changed = await call('edit_worksheet', { ...info, values: [[101.6]] })
    assert.equal(changed.updated.length, 2)
    assert.equal(changed.parent, plot.id)
    assert.equal((await api.read(changed.id)).doc.sheets[0].rows[0][0], 101.6)
    const count = api.entries.size
    await assert.rejects(call('edit_worksheet', { ...info, values: [['no number']] }))
    assert.equal(api.entries.size, count)
    const image = await call('edit_image', examples.image)
    const stat = await call('analyze_figure', {
      id: image.id,
      sheet: image.outputs[0].sheet,
      method: 'violin',
      options: { columns: ['Area'] },
    })
    const doc = (await api.read(stat.id)).doc
    assert.equal(doc.sheets[0].rows.length, 30)
    assert.ok(
      doc.things[0].x + doc.things[0].w < doc.things[1].x ||
        doc.things[0].y + doc.things[0].h < doc.things[1].y,
    )
    const recipe = structuredClone(examples.image.recipe)
    recipe.steps[0].params = { method: 'Li' }
    const next = await call('edit_image', { id: stat.id, object: image.object, recipe })
    assert.deepEqual(
      next.updated.map((o) => o.type),
      ['measurement', 'chart'],
    )
    const n = await api.read(next.id)
    assert.notEqual(n.doc.sheets[0].rows[0][1], doc.sheets[0].rows[0][1])
    const fromImage = await call('read_image', {
      id: next.id,
      object: image.object,
      returnPreview: false,
      probe: [[1, 1]],
    })
    assert.equal(fromImage.pixels[0].length, 3)
    const stack = await call('edit_image', {
      sources: [{ sample: 'stack' }],
      recipe: {
        steps: [
          { op: 'stacks.z_project' },
          { op: 'overlay.scale_bar' },
          { op: 'analyze.plot_profile', roi: { type: 'line', x1: 0, x2: 390, y1: 30, y2: 210 } },
        ],
      },
      profiles: [0],
      measurements: [0],
    })
    assert.equal(stack.count, 2)
    const read = await api.rpc({
      id: 1,
      method: 'tools/call',
      params: {
        name: 'read_image',
        arguments: { id: stack.id, object: stack.object, export: 'tiff', returnPreview: false },
      },
    })
    const presentation = {
      view: '3d',
      mode: 'surface',
      height: 220,
      largest: true,
      channel: 0,
      threshold: 10240,
      transparent: true,
    }
    const view = await call('edit_image', {
      sources: [{ sample: 'volume' }],
      recipe: {
        presentation,
        steps: [{ op: 'volume.measure', params: { level: 'Raw value', threshold: 10240, largest: true } }],
      },
      measurements: [0],
    })
    const saved = await call('read_image', {
      id: view.id,
      object: view.object,
      export: 'volume',
      maxSide: 180,
    })
    assert.equal(saved.volume.threshold, presentation.threshold)
    assert.equal(Math.max(...saved.volume.size), 180)
    assert.equal(saved.volume.voxels, saved.tables[0].rows[0][3])
    const orbit = await call('read_image', {
      id: view.id,
      object: view.object,
      export: 'sheet',
      orbit: { axis: 'roll', frames: 4, size: 108 },
    })
    assert.deepEqual(orbit.sequence.angles, [0, 90, 180, 270])
    assert.equal(orbit.sequence.size[0], 222)
    const mesh = await call('read_image', { id: view.id, object: view.object, export: 'stl' })
    assert.equal(mesh.surface.voxels, saved.volume.voxels)
    assert.equal(mesh.file.type, 'model/stl')
    assert.equal(Buffer.from(mesh.file.bytes, 'base64').length, 84 + mesh.surface.triangles * 50)
    const attachment = read.result.content[1].resource
    assert.equal(attachment.mimeType, 'image/tiff')
    assert.ok(attachment.blob.length > 100000)
    const bytes = attachment.blob
    const placed = await call('edit_image', { sources: [{ name: 'stack.ome.tif', bytes }] })
    for (const detail of ['objects', 'summary', 'recipes']) {
      const visible = await call('inspect_figure', { id: placed.id, detail })
      assert.ok(!JSON.stringify(visible).includes(bytes.slice(0, 200)))
    }
    for (const includeSources of [false, true]) {
      const file = await call('export_figure', { id: placed.id, format: 'project', includeSources })
      const native = JSON.parse(file.resource.text)
      assert.equal(!!native.things[0].imageLab, includeSources)
      assert.equal(file.resource.text.includes(bytes.slice(0, 200)), includeSources)
    }
    const png = await call('export_figure', { id: stack.id, format: 'png', width: 900 })
    assert.equal(png.width, 900)
    assert.match(png.preview, /^data:image\/png;base64,iVBOR/)
  },
)

test(
  'The local MCP can exchange complete workbooks with revisioned figures',
  { skip: !enabled },
  async (t) => {
    const sci = scienceService()
    t.after(() => sci.close())
    const api = memory(sci)
    const tables = [
      {
        name: 'Signal',
        headers: ['ID', 'Strength'],
        rows: [
          ['003', 1.2],
          ['025', 5.1],
        ],
      },
      {
        name: 'Time',
        headers: ['X', 'Y'],
        rows: [
          [1, 2],
          [2, 4.2],
          [3, 5.9],
          [4, 8.3],
          [5, 10.1],
        ],
        prismType: 'xy',
      },
    ]
    const written = (
      await api.rpc({
        id: 1,
        method: 'tools/call',
        params: { name: 'write_workbook', arguments: { format: 'pzfx', tables } },
      })
    ).result.content
    assert.ok(written[1]?.resource?.blob, written[0].text.slice(0, 200))
    assert.ok(!JSON.parse(written[0].text).bytes)
    const file = { format: 'pzfx', bytes: written[1].resource.blob, all: true }
    const index = await api.execute('read_worksheet', { ...file, listOnly: true })
    assert.deepEqual(index.sheets, ['Signal', 'Time'])
    assert.deepEqual(
      index.details.map((t) => t.kind),
      ['OneWay', 'XY'],
    )
    const project = await api.execute('edit_worksheet', { action: 'import', file })
    assert.equal(project.imported.length, 2)
    const id = project.id
    assert.deepEqual((await api.read(id)).doc.sheets[0].rows, tables[0].rows)
    const output = await api.execute('export_figure', { id, format: 'xlsx' })
    assert.deepEqual(output.sheets, index.sheets)
    const again = await api.execute('read_worksheet', {
      format: 'xlsx',
      bytes: output.resource.blob,
      all: true,
    })
    assert.deepEqual(again.tables[1].rows, tables[1].rows)
    const only = await api.execute('export_figure', {
      id,
      format: 'pzfx',
      sheet: project.imported[1].sheet,
      workbook: { prismType: 'xy' },
    })
    assert.deepEqual(only.sheets, ['Time'])
    const results = await api.execute('analyze_figure', {
      id,
      method: 'linear',
      sheet: project.imported[1].sheet,
    })
    assert.ok(results.outputs.length >= 1)
    await assert.rejects(
      api.execute('edit_worksheet', { action: 'import', id, file: { ...file, listOnly: true } }),
    )
  },
)

test('Linked test brackets update through MCP worksheet revisions', { skip: !enabled }, async (t) => {
  const sci = scienceService()
  t.after(() => sci.close())
  const { execute, read } = memory(sci)
  const result = await execute('analyze_figure', {
    method: 'anova',
    example: true,
    options: { posthoc: 'tukey', groupGraph: 'violin' },
    outputs: [{ kind: 'plot', style: { testMode: 'chosen', testPairs: ['0-1'], testFormat: 'both' } }],
  })
  const get = async (id) => (await read(id)).doc.things[0].chart
  const first = await get(result.id)
  assert.equal(first.plot.tests.length, 3)
  assert.ok(first.plot.tests[0].p < 0.02)
  assert.ok(first.plot.tests[0].adjusted)
  const update = await execute('edit_worksheet', {
    id: result.id,
    action: 'paste',
    sheet: result.sheet,
    values: [[27]],
  })
  const current = await get(update.id)
  assert.ok(current.plot.tests[0].p > 0.9)
  assert.deepEqual(current.style, first.style)
  const svg = await execute('export_figure', { id: update.id, format: 'svg' })
  assert.match(svg.resource.text, /ns  adj\. p = 0\.965/)
  const object = result.outputs[0].object
  const apply = await execute('edit_figure', {
    id: result.id,
    commands: [
      {
        op: 'chartStyle',
        ids: [object],
        options: { values: { testMode: 'letters', testAlphabet: 'upper' } },
      },
    ],
  })
  const labels = async (id) => (await execute('inspect_chart', { id, object })).compactLetters.letters
  const common = ([a, b]) => a.codes.some((c) => b.codes.includes(c))
  assert.equal(common(await labels(apply.id)), false)
  const revised = await execute('edit_worksheet', {
    id: apply.id,
    action: 'paste',
    sheet: result.sheet,
    values: [[27]],
  })
  assert.equal(common(await labels(revised.id)), true)
})

test(
  'Batches preserve source labels, report individual failures and save pooled tables atomically',
  { skip: !enabled },
  async (t) => {
    const sci = scienceService()
    t.after(() => sci.close())
    const { execute, read, rpc, entries } = memory(sci)
    const sources = [{ sample: 'spots' }]
    const bad = { sources: [{ name: 'bad.png', bytes: 'bXg=' }] }
    const jobs = [{ label: 'A', group: 'Pre', sources }, bad, { label: 'B', group: 'Post', sources }]
    const base = {
      jobs,
      recipe: { steps: [{ op: 'filters.gaussian', params: { sigma: 1.6 } }] },
      measure: true,
    }
    const data = await execute('batch_images', base)
    assert.equal(data.completed, 2)
    assert.equal(data.failed, 1)
    assert.equal(data.report[1].status, 'Failed')
    assert.deepEqual(
      data.tables[0].rows.map((r) => r.slice(0, 3)),
      [
        [1, 'A', 'Pre'],
        [3, 'B', 'Post'],
      ],
    )
    const archive = await rpc({
      id: 42,
      method: 'tools/call',
      params: { name: 'batch_images', arguments: { ...base, assets: 'png' } },
    })
    assert.equal(archive.result.content[1].resource.mimeType, 'application/zip')
    const bytes = Buffer.from(archive.result.content[1].resource.blob, 'base64')
    assert.ok(bytes.includes(Buffer.from('Run log.csv')))
    assert.ok(bytes.includes(Buffer.from('003 B.png')))
    assert.equal(entries.size, 0)
    await assert.rejects(execute('batch_figure', base), /Image 2/)
    assert.equal(entries.size, 0)
    const layer = await execute('edit_image', { sources })
    const placed = await execute('batch_figure', {
      id: layer.id,
      jobs: [{ object: layer.object, label: 'Original' }, jobs[0]],
    })
    assert.equal(placed.outputs[0].rows, 2)
    const { doc } = await read(placed.id)
    assert.equal(doc.sheets[0].rows[0][1], 'Original')
    assert.equal(doc.things.length, 1)
    assert.ok(doc.sheets[0].example)
    const recording = {
      source:
        'macro "Windows" {n=getNumber("Count",3);for(i=0;i<n;i++){makeRectangle(i*getWidth()/n,0,floor(getWidth()/n),getHeight());run("Measure");} } macro "Second" {run("Invert");}',
      inputs: { Count: 4 },
    }
    const sets = [jobs[0], bad, { label: 'Motion', sources: [{ sample: 'motion' }] }]
    const adaptive = { jobs: sets, recording, includeArchive: true }
    const preview = await execute('batch_images', { ...adaptive, checkRecording: true })
    assert.equal(preview.completed, 2)
    assert.equal(preview.failed, 1)
    assert.equal(preview.tables.length, 0)
    assert.ok(!preview.resource)
    assert.equal(preview.report[0].recording.recipe.steps[0].roi.w, 100)
    assert.equal(preview.report[2].recording.recipe.steps[0].roi.w, 72)
    const mixed = await execute('batch_images', adaptive)
    assert.equal(
      mixed.tables.reduce((size, t) => size + t.rows.length, 0),
      8,
    )
    const zip = unzipSync(Buffer.from(mixed.resource.blob, 'base64'))
    assert.ok(!zip['Recipe.cfrecipe'])
    assert.equal(Object.keys(zip).filter((k) => k.endsWith('.cfrecipe')).length, 2)
    const planned = JSON.parse(strFromU8(zip[mixed.report[2].stepsFile]))
    assert.deepEqual(planned.recipe, preview.report[2].recording.recipe)
    assert.ok(!strFromU8(zip['Processing report.json']).includes('Second'))
    const saved = await execute('edit_image', { sources, recording, measurements: [0] })
    const link = { id: saved.id, object: saved.object }
    assert.deepEqual(
      (await read(link.id)).doc.things[0].imageLab.recipe,
      preview.report[0].recording.recipe,
    )
    assert.ok(!JSON.stringify((await read(link.id)).doc).includes('getNumber'))
    const pre = await execute('read_image', {
      ...link,
      recording: { ...recording, entry: 1, inputs: {} },
      checkRecording: true,
    })
    assert.equal(pre.history.length, 0)
    assert.equal(pre.recording.recipe.steps[0].op, 'edit.invert')
    await assert.rejects(execute('edit_image', { ...link, recording, recipe: { steps: [] } }))
    const project = await execute('batch_figure', {
      id: saved.id,
      jobs: [{ object: saved.object }, { sources }],
      recording,
    })
    assert.equal(project.outputs[0].rows, 8)
    await assert.rejects(execute('batch_images', { jobs, recording, recipe: { steps: [] } }))
    await assert.rejects(execute('process_image', { sources, recording, recipe: { steps: [] } }))
    await assert.rejects(execute('process_image', { sources, recording: { source: 'open("external");' } }))
    const none = await execute('batch_images', { jobs: [bad] })
    assert.equal(none.completed, 0)
    assert.equal(none.tables.length, 0)
  },
)

test(
  'Layer recipes through MCP keep measurements separate from rendered color',
  { skip: !enabled },
  async (t) => {
    const sci = scienceService()
    t.after(() => sci.close())
    const api = memory(sci)
    const call = (name, args) => api.execute(name, args)
    const find = await call('science_catalog', { area: 'layers', query: 'curves' })
    assert.equal(find.commands[0].id, 'curves')
    const manipulations = await call('science_catalog', { area: 'layers', query: 'liquify' })
    assert.ok(manipulations.commands.find((v) => v.id === 'warp'))
    const warp = await call('science_catalog', { area: 'layers', id: 'warp' })
    assert.equal(warp.examples.length, 4)
    const curve = await call('science_catalog', { area: 'layers', id: 'curves' })
    assert.deepEqual(curve.layer.params.knots[0], [0, 0])
    const src = await call('edit_image', { sources: [{ sample: 'spots' }], recipe: { steps: [] } })
    const args = { id: src.id, object: src.object }
    const a = await call('read_image', { ...args, probe: [[6, 5]] })
    const layers = [
      curve.layer,
      { kind: 'fill', gradient: 'linear', color: '#A21331', mask: { kind: 'linear', angle: 90 } },
    ]
    const editable = await call('edit_image', { ...args, layers: warp.examples })
    const brush = warp.examples.at(-1)
    brush.strokes.push({ mode: 'freeze', points: [[42, 30]], radius: 25 })
    const after = await call('read_image', {
      ...args,
      id: editable.id,
      layers: warp.examples,
      showFreeze: 3,
      probe: [[6, 5]],
    })
    assert.equal(after.displayLayers, 4)
    assert.deepEqual(after.pixels, a.pixels)
    const unmarked = await call('read_image', { ...args, id: editable.id, layers: warp.examples })
    assert.notEqual(after.preview, unmarked.preview)
    const modified = await call('edit_image', { ...args, layers })
    const b = await call('read_image', { ...args, id: modified.id, probe: [[6, 5]] })
    assert.deepEqual(a.pixels, b.pixels)
    assert.notEqual(a.preview, b.preview)
    assert.equal(b.displayLayers, 2)
    const c = await call('read_image', {
      ...args,
      id: modified.id,
      append: [{ op: 'analyze.measure' }],
      showMask: 1,
    })
    assert.equal(c.tables[0].rows.length, 1)
    assert.equal(c.displayLayers, 2)
    assert.notEqual(b.preview, c.preview)
    const d = await call('batch_images', {
      jobs: [{ sources: [{ sample: 'spots' }] }],
      recipe: { layers },
      measure: true,
    })
    assert.equal(d.completed, 1)
  },
)

test('Graph style guide discovers bounded fields and rejects unknown settings before saving', async () => {
  const { execute } = memory()
  const guide = await execute('chart_guide', { schema: true })
  assert.ok(guide.fields.length > 100)
  assert.ok(guide.presets.some((a) => a.id === 'journal'))
  assert.equal(guide.schema.properties.tones.items.properties.color.pattern, '^#[0-9A-Fa-f]{6}$')
  assert.equal(guide.schema.properties.gridLevels.maximum, 16)
  assert.equal(guide.schema.properties.gridLevels.type, 'integer')
  assert.deepEqual(
    (await execute('chart_guide', { field: 'dotScale' })).definition,
    guide.schema.properties.dotScale,
  )
  assert.ok((await execute('chart_guide', { search: 'swarm' })).fields.includes('swarmGap'))
  assert.equal((await execute('chart_guide', { preset: 'ink' })).style.theme, 'mono')
  assert.deepEqual((await execute('editor_guide', { command: 'chartStyle' })).styles.fields, guide.fields)
  const S = A.ScienceData
  for (const [preset, look] of Object.entries(S.looks)) {
    const s = S.styleChange({ title: 'Mine', xMin: 3, palette: 'slate' }, { preset })
    assert.equal(s.palette, look.style.palette)
    assert.equal(s.title, 'Mine')
    assert.equal(s.xMin, 3)
    assert.deepEqual(S.styleChange({}, { values: look.style }), look.style)
  }
  for (const v of [
    { tones: [{ dot: 0 }] },
    { theme: 'hack' },
    { bogus: true },
    { color: 'red' },
    { annotations: [{ label: 'No location' }] },
    { testPairs: ['wrong'] },
  ])
    assert.throws(() => S.styleChange({}, { values: v }), /chart/)
  const source = {
    palette: 'plum',
    xMin: 1,
    testMode: 'all',
    annotations: [{ x: 1, y: 2, label: 'label' }],
    tones: [{ name: 'Src', color: '#114477', hidden: true }],
  }
  const base = { title: 'Panel B', tones: [{ name: 'Dest', hidden: false }], xMin: 0 }
  const target = S.matchStyle(base, source)
  assert.deepEqual(target, {
    title: 'Panel B',
    palette: 'plum',
    xMin: 0,
    tones: [{ name: 'Dest', color: '#114477', hidden: false }],
  })
  assert.equal(S.matchStyle(base, source, { copyScales: true }).xMin, 1)
})
test(
  'MCP can filter graph families, inspect data, share looks and refresh a styled result in place',
  { skip: !enabled },
  async (t) => {
    const sci = scienceService()
    t.after(() => sci.close())
    const { execute, entries, read } = memory(sci)
    const family = await execute('science_catalog', { area: 'analysis', category: 'Matrices and maps' })
    assert.ok(family.commands.some((v) => v.id === 'cluster_map'))
    assert.ok(family.commands.every((v) => v.category === 'Matrices and maps'))
    const desc = await execute('science_catalog', { area: 'analysis', id: 'cluster_map' })
    assert.ok(desc.controls.cutRows && desc.controls.linkageMethod)
    const initial = await execute('analyze_figure', {
      method: 'cluster_map',
      options: { cutRows: 3 },
      example: true,
      outputs: [
        { kind: 'plot', preset: 'midnight', style: { heat: 'icefire', treeWeight: 2 } },
        { kind: 'plot', index: 1 },
        { kind: 'table', index: 0 },
      ],
    })
    const [a, b, c] = initial.outputs.map((v) => v.object)
    const inspect = (id, object, opts = {}) => execute('inspect_chart', { id, object, ...opts })
    const v = await inspect(initial.id, a, { series: 0, limit: 4, offset: 2 })
    assert.equal(v.style.heat, 'icefire')
    assert.equal(v.style.theme, 'dark')
    assert.equal(v.current, true)
    assert.equal(v.coordinates.values.length, 4)
    assert.equal(v.coordinates.next, 6)
    assert.equal(v.series[1].shape, 'rowTree')
    assert.equal(v.link.options.cutRows, 3)
    const table = await inspect(initial.id, c, { offset: 3, limit: 3 })
    assert.equal(table.rows.length, 3)
    assert.equal(table.next, 6)
    await assert.rejects(inspect(initial.id, c, { series: 0 }))
    await assert.rejects(inspect(initial.id, a, { series: 5 }))
    const copy = await execute('edit_figure', {
      id: initial.id,
      commands: [{ op: 'chartStyle', ids: [b], options: { from: a, values: { ratio: 'square' } } }],
    })
    const dest = await inspect(copy.id, b)
    assert.equal(dest.style.treeWeight, 2)
    assert.equal(dest.style.theme, 'dark')
    assert.equal(dest.canvas.h, dest.canvas.w)
    assert.equal(dest.link.index, 1)
    const update = await execute('analyze_figure', {
      id: copy.id,
      sheet: initial.sheet,
      method: 'cluster_map',
      options: { cutRows: 2 },
      outputs: [{ kind: 'plot', target: a }],
    })
    const current = await inspect(update.id, a)
    assert.equal(current.link.options.cutRows, 2)
    assert.deepEqual(current.style, v.style)
    const total = entries.size
    await assert.rejects(
      execute('analyze_figure', {
        id: copy.id,
        method: 'cluster_map',
        example: true,
        outputs: [{ kind: 'plot', style: { treeWeight: 'red' } }],
      }),
      /treeWeight/,
    )
    await assert.rejects(
      execute('edit_figure', {
        id: copy.id,
        commands: [{ op: 'chartStyle', ids: [b], options: { values: { tones: [{ color: 'rgb' }] } } }],
      }),
      /color/,
    )
    assert.equal(entries.size, total)
    assert.equal((await read(initial.id)).doc.things.length, 3)
  },
)

test(
  'A calculated worksheet can be reconfigured and repeated through MCP without breaking chart links',
  { skip: !enabled },
  async (t) => {
    const sci = scienceService()
    t.after(() => sci.close())
    const api = memory(sci)
    let id
    const run = async (tool, a) => {
      const result = await api.execute(tool, a)
      id = result.id
      return result
    }
    const edit = (a) => run('edit_worksheet', a)
    const analyze = (a) => run('analyze_figure', a)
    const base = {
      headers: ['X', 'Y'],
      rows: [
        [1, 2],
        [3, 4],
        [5, 6],
      ],
    }
    const { sheet: x } = await edit({ action: 'create', table: base, title: 'Before' })
    const out = [{ kind: 'worksheet' }]
    const first = await analyze({
      id,
      sheet: x,
      method: 'calculate',
      options: { worksheetMath: 'Scaled = B * 3', columns: [0, 1] },
      outputs: out,
    })
    const y = first.outputs[0].sheet
    const next = await analyze({
      id,
      sheet: y,
      method: 'baseline',
      options: { columns: ['X', 'Scaled'], keepFirst: true },
      outputs: out,
    })
    const z = next.outputs[0].sheet
    const linked = await analyze({
      id,
      sheet: z,
      method: 'xy',
      outputs: [{ kind: 'plot', style: { title: 'Measurements' } }],
    })
    const inspect = () => api.execute('inspect_figure', { id, detail: 'workbook' })
    const ref = await inspect()
    assert.deepEqual(
      ref.lineage.map((n) => n.path),
      [[], [x], [x, y]],
    )
    assert.equal(ref.lineage[2].displays[0].id, linked.outputs[0].object)
    const patch = {
      id,
      action: 'revise',
      sheet: y,
      options: { worksheetMath: 'Scaled = B * 4', columns: [0, 1] },
    }
    const change = await edit(patch)
    assert.deepEqual(
      change.updated.map((n) => n.type),
      ['sheet', 'sheet', 'chart'],
    )
    const saved = await api.read(id)
    const chart = saved.doc.things[0].chart
    assert.deepEqual(chart.plot.series[0].points, [
      [1, 0],
      [3, 8],
      [5, 16],
    ])
    assert.equal(chart.style.title, 'Measurements')
    assert.equal(saved.doc.sheets[2].source.sheet, y)
    await assert.rejects(edit({ ...patch, input: z }), /ircular/)
    await assert.rejects(edit({ ...patch, options: { worksheetMath: 'x = 0 * Xx' } }), /column/i)
    await assert.rejects(edit({ ...patch, options: { worksheetMath: 'Changed name = B * A' } }), /Scaled/)
    await assert.rejects(edit({ ...patch, sheet: x }), /calculated/)
    assert.deepEqual(await api.read(id), saved)
    const input = (
      await edit({
        id,
        action: 'create',
        title: 'After',
        table: {
          headers: ['Y', 'X'],
          rows: [
            [20, 10],
            [30, 40],
            [50, 60],
          ],
        },
      })
    ).sheet
    const replay = await edit({ id, action: 'repeat', sheet: z, input })
    assert.equal(replay.newSheets.length, 2)
    const stored = (await api.read(id)).doc
    assert.deepEqual(stored.sheets.at(-1).rows, [
      [10, 0],
      [40, 40],
      [60, 120],
    ])
    assert.deepEqual(stored.sheets.at(-2).source.options.columns, [1, 0])
    assert.equal(stored.sheets.at(-2).source.sheet, input)
    assert.equal(stored.things.length, 1)
    await assert.rejects(edit({ id, action: 'repeat', sheet: z, input: x }), /another/)
    assert.deepEqual((await api.read(id)).doc, stored)
  },
)

test(
  'Inline formulas produce live worksheet columns in MCP, including paste, replace, freeze, detach and graph refresh',
  { skip: !enabled },
  async (t) => {
    const sci = scienceService()
    t.after(() => sci.close())
    const api = memory(sci)
    const edit = (a) => api.execute('edit_worksheet', a)
    const table = {
      headers: ['X', 'Count'],
      rows: [
        [1, 3],
        [2, 9],
        [3, 12],
      ],
    }
    const raw = await edit({ action: 'create', table })
    const sheet = raw.sheet
    const calculated = await edit({
      id: raw.id,
      sheet,
      action: 'formulas',
      expression: 'Ratio = B / A\nDouble = C*2',
    })
    const doc = async (r) => (await api.read(r.id)).doc
    const read = async (r) => (await doc(r)).sheets[0]
    assert.deepEqual((await read(calculated)).rows, [
      [1, 3, 3, 6],
      [2, 9, 4.5, 9],
      [3, 12, 4, 8],
    ])
    const plotted = await api.execute('analyze_figure', {
      id: calculated.id,
      sheet,
      method: 'xy',
      options: { columns: [0, 3] },
    })
    const pasted = await edit({
      id: plotted.id,
      sheet,
      action: 'paste',
      at: { row: 1, column: 1 },
      values: [[16]],
    })
    assert.deepEqual(
      pasted.updated.map((s) => s.type),
      ['formulas', 'chart'],
    )
    assert.deepEqual((await doc(pasted)).things[0].chart.plot.series[0].points[1], [2, 16])
    const replaced = await edit({
      id: pasted.id,
      sheet,
      action: 'replace',
      table: {
        ...table,
        rows: [
          [5, 100],
          [10, 300],
          [8, 40],
        ],
      },
    })
    assert.equal((await read(replaced)).rows[1][3], 60)
    await assert.rejects(edit({ id: plotted.id, sheet, action: 'paste', at: { column: 2 }, values: [[8]] }))
    await assert.rejects(
      edit({ id: plotted.id, sheet, action: 'formulas', expression: 'Bad = B + __import__("os")' }),
    )
    await assert.rejects(edit({ id: plotted.id, sheet, action: 'removeFormulas' }), /Double/)
    const frozen = await edit({ id: replaced.id, sheet, action: 'freeze' })
    assert.equal((await read(frozen)).formulas, undefined)
    const original = await edit({ id: calculated.id, sheet, action: 'removeFormulas' })
    assert.deepEqual((await read(original)).headers, table.headers)
    assert.deepEqual((await read(raw)).rows, table.rows)
  },
)

test(
  'Power analyses accept settings alone and place both curves and the allocation without an example',
  { skip: !enabled },
  async (t) => {
    const sci = scienceService()
    t.after(() => sci.close())
    const { execute, read } = memory(sci)
    const options = { planDesign: 'two', planRatio: 1, attrition: 20 }
    const created = await execute('analyze_figure', {
      method: 'plan_t',
      options,
      outputs: [{ kind: 'plot' }, { kind: 'plot', index: 1 }, { kind: 'table', index: 1 }],
    })
    const { doc } = await read(created.id)
    assert.equal(doc.things.length, 3)
    assert.equal(doc.sheets[0].origin, 'Design settings')
    assert.deepEqual(doc.things[2].chart.table.rows, [
      ['A', 64, 80],
      ['B', 64, 80],
    ])
    assert.equal(doc.things[1].chart.link.options.attrition, 20)
    await assert.rejects(execute('analyze_figure', { method: 'welch' }), /Choose a worksheet/)
  },
)

test(
  'Layered figure exchange uses named pixels and preserves object order, opacity and art credits',
  { skip: !enabled || !E.graphics.png },
  async (t) => {
    const sci = scienceService()
    t.after(() => sci.close())
    const api = memory(sci)
    const input = structuredClone(source)
    input.importCredit = 'Contributor α & β <test>'
    Object.assign(input.things[0], { layerName: 'First rectangle', opacity: 0.8, blend: 'multiply' })
    input.things[1].hidden = true
    const { id } = await api.save(input)
    for (const format of ['psd', 'ora']) {
      const { resource, layers } = await api.execute('export_figure', {
        id,
        format,
        transparent: true,
        layerMode: 'objects',
        width: 1190,
      })
      assert.equal(layers, 2)
      const file = { name: 'Trial.' + format, bytes: resource.blob }
      const info = await api.execute('inspect_layered_file', file)
      assert.equal(info.layers.length, 2)
      assert.equal(info.credits, input.importCredit)
      assert.equal(info.layers[0].name, 'First rectangle')
      assert.equal(info.layers[0].blend, 'multiply')
      assert.ok(Math.abs(info.layers[0].opacity - 0.8) < 0.01)
      const preview = await api.execute('import_layered_figure', { file, dryRun: true, preview: true })
      assert.ok(preview.preview.startsWith('data:image/png;base64,'))
      assert.equal(preview.dryRun, true)
      const opened = await api.execute('import_layered_figure', { file })
      const project = (await api.read(opened.id)).doc
      assert.equal(project.things.length, 2)
      assert.equal(project.importCredit, input.importCredit)
      assert.equal(project.things[0].layerName, input.things[0].layerName)
      assert.equal(project.things[0].x, 100)
      assert.equal(project.things[1].y, 152)
      assert.equal(project.things[0].blend, 'multiply')
      const selection = await api.execute('export_figure', { id, format, selection: ['a'], width: 310 })
      assert.equal(selection.layers, 2)
      assert.equal(selection.objects, 1)
    }
  },
)
test('Automatic raster layer planning respects contiguous groups, limits and transparency', () => {
  const things = Array.from({ length: 132 }, (_, i) => ({
    ...source.things[i % 3],
    id: 'id' + i,
    group: 'grp' + Math.floor(i / 6),
  }))
  const fig = { ...empty, things }
  const plan = A.LayerDocuments.plan
  const auto = plan(fig)
  assert.equal(auto.layers.length, 23)
  assert.equal(auto.layers[0].name, 'Background')
  const isolate = plan(fig, { layerMode: 'groups', transparent: true })
  assert.equal(isolate.layers.length, 22)
  assert.throws(() => plan(fig, { layerMode: 'objects' }), /automatic/i)
  assert.throws(() => plan(fig, { width: 9998 }), /17 megapixels/)
})

test(
  'Monte Carlo design and tracked results round-trip through the local tools',
  { skip: !enabled },
  async (t) => {
    const sci = scienceService()
    t.after(() => sci.close())
    const { execute, read } = memory(sci)
    const guide = await execute('science_catalog', { area: 'analysis', id: 'study' })
    const control = guide.controls.studyConfig
    assert.ok(control.guide.methods.includes('welch'))
    assert.ok(control.guide.draw.xy)
    const studyConfig = control.guide.example
    const created = await execute('analyze_figure', {
      method: 'study',
      options: { studyConfig, studyRuns: 65, seed: 27 },
      example: true,
      outputs: [
        { kind: 'plot', index: 1 },
        { kind: 'table', index: 2 },
      ],
    })
    const { doc } = await read(created.id)
    assert.equal(doc.things.length, 2)
    assert.deepEqual(doc.things[0].chart.link.options.studyConfig, studyConfig)
    const stats = doc.things[1].chart.table.rows[0]
    assert.equal(stats[0], 65)
    assert.equal(stats[3] + stats[4], 65)
    const plot = await execute('inspect_chart', {
      id: created.id,
      object: created.outputs[0].object,
      series: 0,
      limit: 70,
    })
    assert.equal(plot.coordinates.values.at(-1)[1], stats[5])
  },
)
