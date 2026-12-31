// Rebuild the human-readable indices from the same registries that clients use.
// No projects, running desktop applications or external services are accessed.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { engine, root } from './common.mjs'
import { service } from '../server/api.mjs'
import { scienceService } from './science.mjs'
import { diskStore } from './store.mjs'
import exchange from '../desktop/exchange.cjs'

const version = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')).version
const dir = path.join(root, 'docs/reference')
const sc = scienceService()
if (!sc) throw Error('Use the science environment described in desktop/README.md.')
const editor = engine.author
const md = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('|', '&#124;')
    .replace(/\s+/g, ' ')
    .trim()
const code = (s) => String.fromCharCode(96) + md(s) + String.fromCharCode(96)
const title = (label, note) => [
  '[Cellfolio](../../README.md)  /  [Getting started](../guide.md)  /  [MCP](../mcp.md)',
  '',
  '# ' + label,
  '',
  note,
  '',
  'Generated from the Cellfolio ' + version + ' catalogs by [reference.mjs](../../scripts/reference.mjs).',
  '',
  '[Artwork](artwork.md) · [Data methods](data.md) · [Image tools](images.md) · [MCP tools](mcp.md)',
  '',
]
function rows(out, fields, items) {
  out.push('| ' + fields.join(' | ') + ' |', '| ' + fields.map(() => '---').join(' | ') + ' |')
  for (const r of items) out.push('| ' + r.join(' | ') + ' |')
  out.push('')
}
function section(out, name) {
  out.push('## ' + name, '')
}
function by(items, key) {
  return Object.entries(Object.groupBy(items, (q) => q[key]))
}
const output = async (file, lines) => {
  const dest = path.join(dir, file + '.md')
  const body = lines.join('\n')
  if (process.argv.includes('--check')) {
    if (body !== (await readFile(dest, 'utf8')))
      throw Error(file + ' reference needs refreshing. Run node scripts/reference.mjs.')
  } else {
    await mkdir(dir, { recursive: true })
    await writeFile(dest, body)
  }
  console.log(file, lines.length, 'lines')
}

try {
  const lab = exchange.withExchange(
    sc,
    {},
    () => {},
    () => {},
  )
  const store = diskStore(path.join(root, '.science-build', 'reference'))
  const api = service(engine, store, 'cellfolio://studio', lab)
  const list = async (client) => (await client.rpc({ id: 1, method: 'tools/list' })).result.tools
  const tools = await list(api)
  const core = new Set((await list(service(engine, store, 'http://127.0.0.1:4173'))).map((t) => t.name))
  const local = new Set(
    (await list(service(engine, store, 'http://127.0.0.1:4173', sc))).map((t) => t.name),
  )
  const [methods, images] = await Promise.all(['catalog', 'image_catalog'].map((k) => sc.run(k)))
  const commands = editor.commands()
  const mcp = title(
    'Connected tools',
    'The full desktop server lists ' +
      tools.length +
      ' tools and ' +
      commands.length +
      ' editor operations. The full desktop app includes the science engine. Only optional transfers to other running apps need those programs. In source builds, available tools depend on the packaged engine and project store. For live argument types, use ' +
      code('tools/list') +
      '.',
  )
  for (const [name, accepts] of [
    ['Core', (k) => core.has(k)],
    ['Science', (k) => !core.has(k) && local.has(k)],
    ['Desktop', (k) => !local.has(k)],
  ]) {
    const list = tools.filter((t) => accepts(t.name)).sort((a, b) => a.name.localeCompare(b.name, 'en'))
    section(mcp, name + ' tools (' + list.length + ')')
    rows(
      mcp,
      ['Name', 'Purpose'],
      list.map((t) => [code(t.name), md(t.description)]),
    )
  }
  section(mcp, 'Editor operations')
  mcp.push(
    'Use ' +
      code('editor_guide') +
      ' with a command name for the exact options and an example. Pass a list of operations to ' +
      code('edit_figure') +
      '.',
    '',
  )
  const ops = []
  for (const k of [...commands].sort()) {
    const { description } = await api.execute('editor_guide', { command: k })
    ops.push([code(k), md(description)])
  }
  rows(mcp, ['Operation', 'Purpose'], ops)
  await output('mcp', mcp)

  const data = title(
    'Graphs, statistics and worksheets',
    'Browse ' +
      methods.methods.length +
      ' data methods. Each row gives the ID used by ' +
      code('analysis_example') +
      ' and ' +
      code('analyze_data') +
      '. Use ' +
      code('analysis_guide') +
      ' when choosing a method. The input notes describe example layouts. Check the assumptions for your design before interpreting a result.',
  )
  for (const [k, list] of by(methods.methods, 'section')) {
    section(data, md(k) + ' (' + list.length + ')')
    rows(
      data,
      ['Method', 'ID', 'Input or scope'],
      list.map((t) => [md(t.title), code(t.id), md(t.help)]),
    )
  }
  section(data, 'Equation gallery')
  rows(
    data,
    ['Family', 'Equation', 'ID', 'Expression'],
    Object.entries(methods.curveGallery).map(([id, t]) => [
      md(t.family),
      md(t.title),
      code(id),
      md(methods.equations[id]),
    ]),
  )
  section(data, 'Worksheet functions')
  data.push(methods.sheetFunctions.map(code).join(', '), '')
  await output('data', data)

  const effects = images.layers.effects
  const photo = title(
    'Image operations and layer effects',
    'The Image Lab catalog has ' +
      images.commands.length +
      ' operations and ' +
      effects.length +
      ' layer effects. Use ' +
      code('science_catalog') +
      ' for accepted parameters and ' +
      code('image_example') +
      ' for an editable example with simulated data. Use the operation ID or prefix a layer effect with ' +
      code('effect:') +
      '. Source identifies the implementation. All operations are built in. The layer list covers non-destructive adjustments and filters.',
  )
  for (const [k, list] of by(images.commands, 'category').sort(([a], [b]) => a.localeCompare(b, 'en'))) {
    section(photo, md(k) + ' (' + list.length + ')')
    rows(
      photo,
      ['Operation', 'ID', 'Source'],
      list.map((t) => [md(t.name), code(t.shortId || t.id), md(t.source)]),
    )
  }
  section(photo, 'Layer effects')
  for (const [k, list] of by(effects, 'section')) {
    photo.push('### ' + md(k), '')
    rows(
      photo,
      ['Effect', 'ID', 'Purpose'],
      list.map((t) => [md(t.name), code(t.id), md(t.description)]),
    )
  }
  await output('images', photo)

  const art = title(
    'Editable illustration presets',
    'Use the preset IDs with the relevant editor commands. For the broader catalog, search Bio icons and ML icons in the editor or use ' +
      code('browse_icons') +
      '. Each icon carries its own source information.',
  )
  const figures = editor.BioDesign.list()
  const shapes = editor.Parametric.list()
  const brushes = editor.BioBrush.catalog()
  const ink = Object.entries(editor.InkStudio.presets)
  section(art, 'Adjustable illustrations (' + figures.length + ')')
  rows(
    art,
    ['Category', 'Illustration', 'Preset'],
    figures.map((o) => [md(o.category), md(o.title), code(o.key)]),
  )
  section(art, 'Biological brushes (' + brushes.length + ')')
  rows(
    art,
    ['Category', 'Name', 'Preset'],
    brushes.map((o) => [md(o.category), md(o.label), code(o.id)]),
  )
  section(art, 'Vector brushes (' + ink.length + ')')
  rows(
    art,
    ['Name', 'Preset'],
    ink.map(([id, [label]]) => [md(label), code(id)]),
  )
  section(art, 'Parametric shapes (' + shapes.length + ')')
  rows(
    art,
    ['Category', 'Name', 'Type'],
    shapes.map((o) => [md(o.category), md(o.label), code(o.type)]),
  )
  await output('artwork', art)
} finally {
  sc.close()
}
