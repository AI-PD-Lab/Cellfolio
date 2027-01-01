import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { engine as E, root, library, catalog } from '../scripts/common.mjs'
import { service } from '../server/api.mjs'
import { diskStore } from '../scripts/store.mjs'
import { scienceService } from '../scripts/science.mjs'
import { laboratoryTools } from '../scripts/laboratory.mjs'
import exchange from '../desktop/exchange.cjs'

const read = (k) => readFileSync(path.join(root, k), 'utf8')
const main = read('README.md')
test('User guides and screenshots resolve inside the repository', () => {
  const docs = [
    'README.md',
    'desktop/README.md',
    ...readdirSync(path.join(root, 'docs'), { recursive: true })
      .filter((s) => s.endsWith('.md'))
      .map((s) => path.join('docs', s)),
  ]
  const errors = []
  for (const file of docs) {
    const text = read(file).replace(/\x60{3}[\s\S]*?\x60{3}/g, '')
    for (const hit of text.matchAll(/\]\(([^)]+)\)|\b(?:href|src)="([^"]+)"/g)) {
      const ref = hit[1] || hit[2]
      if (/^(?:https?:|mailto:)/.test(ref)) continue
      const [local, heading] = ref.split('#')
      const link = local ? path.normalize(path.join(path.dirname(file), decodeURI(local))) : file
      if (link.startsWith('..') || !existsSync(path.join(root, link))) errors.push(file + ' → ' + ref)
      else if (heading && link.endsWith('.md')) {
        const possible = read(link)
          .split('\n')
          .filter((l) => /^#+ /.test(l))
          .map((l) =>
            l
              .toLowerCase()
              .replace(/^#+ /, '')
              .replace(/[^\w -]/g, '')
              .replaceAll(' ', '-'),
          )
        if (!possible.includes(heading)) errors.push(file + ' → ' + ref)
      }
    }
  }
  assert.deepEqual(errors, [])
})

test('README, artwork sources and documented tool lists describe the checked-in editor', async () => {
  const pkg = JSON.parse(read('package.json'))
  assert.ok(main.includes('version-' + pkg.version.replaceAll('-', '--') + '-'))
  const toolsDoc = read('docs/reference/mcp.md')
  const sc = exchange.withExchange(
    { tools: laboratoryTools },
    {},
    () => {},
    () => {},
  )
  const api = service(
    E,
    diskStore(path.join(root, '.science-build', 'docs-test')),
    'cellfolio://studio',
    sc,
  )
  const tools = (await api.rpc({ id: 1, method: 'tools/list' })).result.tools
  for (const { name } of tools)
    assert.ok(
      toolsDoc.includes('| ' + String.fromCharCode(96) + name + String.fromCharCode(96) + ' |'),
      name,
    )
  assert.ok(
    toolsDoc.includes(tools.length + ' tools and ' + E.author.commands().length + ' editor operations'),
  )
  assert.ok(main.includes('exposes ' + tools.length + ' tools'))
  assert.ok(main.includes('supports ' + E.author.commands().length + ' editing operations'))
  assert.ok(main.includes('opens ' + E.author.GuideBook.topics.length + ' task walkthroughs'))
  assert.ok(main.includes('one of ' + E.author.EquationArt.examples.length + ' examples'))
  for (const [library, kind] of [
    ['bio', 'illustrations'],
    ['ml', 'components'],
  ]) {
    const total = E.author.browse({ library, limit: 1 }).total
    assert.ok(main.includes('for ' + total.toLocaleString('en-US') + ' ' + kind))
  }
  const cases = JSON.parse(read('tests/fixtures/mcp-edit-cases.json'))
  const exercised = new Set(cases.flatMap(({ commands }) => commands.map(({ op }) => op)))
  assert.deepEqual(exercised, new Set(E.author.commands()))
  const basic = service(E, diskStore(path.join(root, '.science-build', 'docs-test')), 'cellfolio://studio')
  const core = (await basic.rpc({ id: 2, method: 'tools/list' })).result.tools.length
  assert.ok(
    read('docs/mcp.md').includes(
      'disk server provides ' + core + ' tools, the local science engine adds ' + (tools.length - core - 1),
    ),
  )
  assert.ok(main.includes(library.length.toLocaleString('en-US') + ' included icons'))
  assert.ok(main.includes('icons-' + encodeURIComponent(library.length.toLocaleString('en-US')) + '-'))
  assert.ok(main.includes('MCP-' + tools.length + '%20tools-'))
  const groups = Object.groupBy(catalog, (o) =>
    o.reactome
      ? 'Reactome'
      : o.health
        ? 'Health'
        : o.pdb
          ? 'PDB'
          : o.license === 'Original'
            ? 'original'
            : 'Bioicons',
  )
  for (const g of Object.values(groups))
    assert.ok(main.includes(' | ' + g.length.toLocaleString('en-US') + ' |'))
})

test('Desktop method counts agree with the installed command catalog', async (t) => {
  const sc = scienceService()
  if (!sc) return t.skip('Requires the science worker')
  t.after(() => sc.close())
  const data = await sc.run('catalog')
  const images = await sc.run('image_catalog')
  const rows = E.author.ToolIndex.science(data, images)
  const count = (section) => rows.filter((item) => item.section === section).length
  assert.ok(main.includes('methods-' + data.methods.length + '-'))
  assert.ok(main.includes(count('graph') + ' graph methods'))
  assert.ok(main.includes(count('analysis') + ' analysis methods'))
  assert.ok(main.includes(count('prepare') + ' transformation, simulation and planning tools'))
  assert.ok(main.includes('All ' + count('image') + ' operations'))
  assert.ok(main.includes(count('effect') + ' adjustments and filters'))
})

test('Published guides describe workflows and file types without unrelated product references', () => {
  const product =
    /\b(?:biorender|prism|photoshop|illustrator|figma|affinity|imagej|fiji|powerpoint|chemdraw|pymol|chimerax|inkscape|claude|codex|excel|trackmate|graphpad|ollama)\b/i
  for (const file of [
    'README.md',
    'desktop/README.md',
    ...readdirSync(path.join(root, 'docs'), { recursive: true })
      .filter((s) => s.endsWith('.md'))
      .map((s) => path.join('docs', s)),
  ]) {
    const md = read(file)
    assert.doesNotMatch(md, product, file)
  }
})

const json = Array.from(read('docs/mcp.md').matchAll(/\x60{3}json\n(.*?)\n\x60{3}/gs), (m) =>
  JSON.parse(m[1]),
)
test('The documented drawing preview and client configuration work without a project store', async () => {
  const api = service(E, {}, 'http://127.0.0.1:4173')
  assert.ok(json.find((v) => v.mcpServers).mcpServers['cellfolio-desktop'].args.includes('--mcp'))
  const drawing = await api.execute(
    'edit_figure',
    json.find((o) => o.commands),
  )
  assert.equal(drawing.dryRun, true)
  assert.equal(drawing.count, 2)
  const protein = await api.execute(
    'import_protein',
    json.find((o) => o.code === '1UBQ'),
  )
  assert.equal(protein.dryRun, true)
  assert.equal(protein.count, 1)
  assert.equal(protein.structureSource, 'library')
  assert.match(protein.preview, /^data:image\/png/)
})
test('The motion path in the guide works on the exact downloaded example and keeps its six source steps', () => {
  const packed = readFileSync(path.join(root, 'docs/downloads/ml/gradient-descent.cfpack'))
  const project = E.validate(E.author.ProjectPackage.read(new Uint8Array(packed)))
  const list = json.find((o) => Array.isArray(o) && o[0]?.op === 'storyboard')
  const { doc } = E.author.edit(project, list)
  assert.equal(project.storyboard.length, 6)
  assert.equal(doc.storyboard.length, 2)
  assert.equal(E.author.Storyboard.info(doc).durationMs, 3400)
  assert.equal(doc.storyboard[1].poses[0].track.at, 0.75)
  const pose = E.author.Storyboard.frame(doc, 1, 0.5).things.find((o) => o.id === 'iterate')
  assert.ok(Number.isFinite(pose.x + pose.y))
  assert.deepEqual(doc.things, project.things)
})

test('The documented connected analysis uses a real worksheet and remains a dry run', async (t) => {
  const sc = scienceService()
  if (!sc) return t.skip('Requires the local science runtime')
  t.after(() => sc.close())
  const api = service(E, {}, 'http://127.0.0.1:4173', sc)
  const result = await api.execute(
    'run_workflow',
    json.find((o) => o.steps),
  )
  assert.equal(result.dryRun, true)
  assert.equal(result.count, 1)
  const scan = await api.execute(
    'process_image',
    json.find((o) => o.sources?.[0]?.sample === 'motion'),
  )
  assert.equal(scan.tables.find((v) => v.name === 'Trace summary').rows[0][2], 20)
})

test('The desktop download links cover every native installer and the checksum list', () => {
  const links = [
    'Cellfolio-macOS-Apple-silicon.dmg',
    'Cellfolio-macOS-Intel.dmg',
    'Cellfolio-Windows-x64.exe',
    'Cellfolio-Linux-amd64.deb',
    'Cellfolio-Linux-arm64.deb',
    'Cellfolio-Linux-x86_64.rpm',
    'Cellfolio-Linux-aarch64.rpm',
    'SHA256SUMS.txt',
  ]
  for (const doc of [main, read('docs/install.md')]) {
    for (const owner of ['Jetzu', 'AI-PD-Lab']) {
      const releases = 'https://github.com/' + owner + '/Cellfolio/releases/'
      assert.ok(doc.includes('(' + releases + 'tag/v3.6.0)'))
      const prefix = releases + 'latest/download/'
      const names = doc
        .split(prefix)
        .slice(1)
        .map((suffix) => suffix.split(/[\s)]/)[0])
      assert.deepEqual(new Set(names), new Set(links), owner)
    }
  }
  assert.ok(main.indexOf('Cellfolio-macOS-Apple-silicon.dmg') < main.indexOf('npm start'))
  assert.match(read('docs/mcp.md'), /CellfolioMCP\.exe/)
  assert.match(read('docs/mcp.md'), /\/opt\/cellfolio\/Cellfolio/)
  assert.match(read('desktop/setup.iss'), /OutputBaseFilename=Cellfolio-Windows-x64/)
})
