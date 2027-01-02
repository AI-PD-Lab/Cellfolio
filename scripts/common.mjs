import fs from 'node:fs'
import localAI from '../desktop/assistant/runtime.cjs'
import { analyzeChemical } from './chemical.mjs'
import { writeAffinity } from './affinity/write.mjs'
import { readAffinity } from './affinity/index.mjs'
import { typesetEquations } from './equation.mjs'
import { readSession } from './session.mjs'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
export const root = fileURLToPath(new URL('../', import.meta.url))
export const read = (file) => fs.readFileSync(root + file, 'utf8')
export const layout = read('public/layout.js')
// Paper is used here solely for in-memory geometry. The worker has no DOM
// or animation loop. Do not initialize a timer or Node's optional canvas bindings.
export const headlessPaths =
  'const paper=((self,setInterval,module,define)=>{' +
  read('public/paper-core.min.js') +
  ";return paper})({navigator:{userAgent:'Cellfolio'}},()=>1);\n" +
  read('public/clipper.js') +
  ';\nconst ImageTracer=((module,define)=>{' +
  read('public/imagetracer.js') +
  ';return module.exports})({exports:{}});\n'
export const extensions = [
  'public/figure-design.js',
  'public/special-plots.js',
  'public/direction-plots.js',
  'public/matrix-plots.js',
  'public/position-maps.js',
  'public/flow-plots.js',
  'public/chart-layers.js',
  'public/spatial-plots.js',
  'public/axes.js',
  'public/graph-labels.js',
  'public/facet-plots.js',
  'public/forest-plots.js',
  'public/width-presets.js',
  'public/vector-field.js',
  'public/science-data.js',
  'public/plot.js',
  'public/plot-groups.js',
  'public/motion-path.js',
  'public/stack-compression.js',
  'public/stack-tags.js',
  'public/stack-tiff.js',
  'public/stack-maps.js',
  'public/zarr-store.js',
  'public/zarr-metadata.js',
  'public/stack-zarr.js',
  'public/stack-reader.js',
  'public/stack-navigation.js',
  'public/figure-movie.js',
  'public/storyboard.js',
  'public/artboards.js',
  'public/links.js',
  'public/publication.js',
  'public/data-fields.js',
  'public/worksheets.js',
  'public/series-graph.js',
  'public/analysis-guide.js',
  'public/batch.js',
  'public/zip-core.js',
  'public/field-paint.js',
  'public/tile-paint.js',
  'public/color-ranges.js',
  'public/adjustments.js',
  'public/effect-range.js',
  'public/live-mask.js',
  'public/brush-mask.js',
  'public/gradient-edit.js',
  'public/appearance.js',
  'public/routes.js',
  'public/branches.js',
  'public/structure-drawings.js',
  'public/protein-ribbon.js',
  'public/protein-components.js',
  'public/protein-envelope.js',
  'public/map-grid.js',
  'public/map-drawing.js',
  'public/protein-models.js',
  'public/protein-labels.js',
  'public/protein-art.js',
  'public/turntable.js',
  'public/chemistry.js',
  'public/chem-files.js',
  'public/geometry.js',
  'public/vector-warp.js',
  'public/stroke-profile.js',
  'public/corner-geometry.js',
  'public/paths.js',
  'public/planes.js',
  'public/ink.js',
  'public/parametric.js',
  'public/letters.js',
  'public/character-names.js',
  'public/characters.js',
  'public/text-wrap.js',
  'public/text-pins.js',
  'public/letter-warp.js',
  'public/text-baseline.js',
  'public/typeset.js',
  'public/type-styles.js',
  'public/strand-details.js',
  'public/brush-structures.js',
  'public/brush-contours.js',
  'public/biobrush.js',
  'public/brush-path.js',
  'public/brush-pattern.js',
  'public/bio-design.js',
  'public/bio-motifs.js',
  'public/bio-presets.js',
  'public/bio-lab.js',
  'public/layer-project.js',
  'public/slide-project.js',
  'public/pdf-project.js',
  'public/affinity-project.js',
  'public/equations.js',
  'public/picture-frames.js',
  'public/scale-marks.js',
  'public/layer-clips.js',
  'public/insets.js',
  'public/preflight.js',
  'public/resources.js',
  'public/project-package.js',
  'public/layer-tree.js',
  'public/vector-artwork.js',
  'public/master-pages.js',
  'public/diagram-layout.js',
  'public/diagrams.js',
  'public/table-layout.js',
  'public/tables.js',
  'public/constraints.js',
  'public/drafting.js',
  'public/tool-index.js',
  'public/workspace.js',
  'public/color-book.js',
  'public/symmetry.js',
  'public/sequences.js',
  'public/flood.js',
  'public/color-style.js',
  'public/icon-tones.js',
  'public/artwork-frame.js',
  'public/part-sets.js',
  'public/review.js',
  'public/versions.js',
  'public/assistant-masks.js',
  'public/assistant-edits.js',
  'public/example-data.js',
  'public/example-shelf.js',
  'public/variables.js',
  'public/assistant-data.js',
  'public/data-explorer.js',
  'public/result-pages.js',
  'public/workbook-projects.js',
  'public/region-series.js',
  'public/image-overlays.js',
  'public/annotation-layers.js',
  'public/image-tables.js',
  'public/assistant-image.js',
  'public/image-sequence.js',
  'public/draft-placement.js',
  'public/plot-revision.js',
  'public/icon-trace.js',
  'public/assistant-movie.js',
  'public/assistant-survival.js',
  'public/assistant-peaks.js',
  'public/assistant-results.js',
  'public/assistant-turntable.js',
  'public/assistant-story.js',
  'public/draft-story.js',
  'public/assistant-gradients.js',
  'public/assistant-strokes.js',
  'public/assistant-tones.js',
  'public/assistant-lettering.js',
  'public/assistant-strands.js',
  'public/assistant-protein.js',
  'public/assistant-skills.js',
  'public/assistant-artwork.js',
  'public/studio-assistant.js',
  'public/paste-data.js',
  'public/artwork-kit.js',
  'public/figure-panels.js',
  'public/project-shelf.js',
  'public/guide-book.js',
  'public/authoring.js',
  'public/press.js',
  'public/slide-charts.js',
  'public/slides.js',
]
  .map(read)
  .join(';\n')
export const {
  createEngine,
  createAuthoring,
  Artboards,
  ScienceData,
  ScientificDrawing,
  Worksheets,
  AnalysisGuide,
  ImageBatch,
  Appearance,
  PathStudio,
  Parametric,
  TypeLayout,
  BioBrush,
} = vm.runInThisContext(
  '(()=>{' +
    headlessPaths +
    extensions +
    ';return {createAuthoring,Artboards,ScienceData,ScientificDrawing,Worksheets,AnalysisGuide,ImageBatch,Appearance,PathStudio,Parametric,TypeLayout,BioBrush,createEngine:(' +
    layout +
    ')}})()',
)
const { catalog: entries, art: nativeArtwork } = vm.runInNewContext(
  read('public/data.js') +
    ';' +
    read('public/art.js') +
    ';' +
    read('public/ml-art.js') +
    ';' + ['bio-design','bio-motifs','bio-presets','bio-lab','bio-catalog'].map(k=>read('public/'+k+'.js')).join(';\n') +
    ';({catalog:[...own,...bio],art})',
)
export const catalog = entries
const artworkIndex = new Map(catalog.map((entry) => [entry.id, entry]))
const chunks = new Map()
export const library = catalog.map(({ id, name, category, mlTopic, tags, author, license, w, h, adjustable }) => ({
  id,
  name,
  category,
  ...(mlTopic ? { mlTopic } : {}),
  ...(adjustable ? { adjustable } : {}),
  tags,
  author,
  license,
  w,
  h,
}))
export const engine = createEngine(library)
engine.author = createAuthoring(engine, library)
engine.readExample = async (id) => {
  const file = engine.author.ExampleShelf.file('/examples/' + id + '.cellfolio')
  if (!file) throw Error('Unknown example.')
  return JSON.parse(await fs.promises.readFile(root + file, 'utf8'))
}
engine.localAI = localAI
engine.readAffinity = readAffinity
engine.readSession = readSession
engine.openStack = (file, options) => engine.author.StackReader.open(file, {
  ...options, Parser: rendererRequire('@xmldom/xmldom').DOMParser,
})
engine.typesetEquations = typesetEquations
engine.chemistry = async (input, signal) => {
  const codec = engine.author.ChemicalFiles
  const Parser = input?.type === 'cdxml' ? rendererRequire('@xmldom/xmldom').DOMParser : null
  const job = codec.prepare(input, Parser)
  return codec.finish(await analyzeChemical(job, signal), job)
}
engine.paletteSource = (key) => {
  const uri = nativeArtwork[key]
  return uri ? decodeURIComponent(uri.slice(uri.indexOf(',') + 1)) : sourceSvg(artworkIndex.get(key))
}
export function sourcePack(pack) {
  if (!Number.isInteger(pack) || pack < 0) throw Error('Unknown artwork pack.')
  if (!chunks.has(pack)) {
    const bytes = fs.readFileSync(root + 'public/icons/' + pack + '.bin')
    chunks.set(pack, JSON.parse(gunzipSync(bytes)))
    if (chunks.size > 16) chunks.delete(chunks.keys().next().value)
  }
  return chunks.get(pack)
}
export function sourceSvg(entry) {
  if(nativeArtwork[entry.id])return decodeURIComponent(nativeArtwork[entry.id].split(',').slice(1).join(','))
  const svg = sourcePack(entry.pack)[entry.id]
  if (!svg) throw new Error('Missing icon ' + entry.id)
  return svg
}
const rendererRequire = createRequire(
  process.resourcesPath && root.includes('app.asar')
    ? path.join(process.resourcesPath, 'graphics', 'entry.cjs')
    : import.meta.url,
)
let png = null,
  graphics = null
try {
  const rendererPath = rendererRequire.resolve('@resvg/resvg-js')
  const bundled =
    process.resourcesPath && root.includes('app.asar')
      ? path.join(process.resourcesPath, 'graphics')
      : path.join(root, 'public')
  const font = {
    fontFiles: ['DejaVuSans.ttf', 'DejaVuSans-Bold.ttf'].map((name) => path.join(bundled, name)),
    defaultFontFamily: 'DejaVu Sans',
    sansSerifFamily: 'DejaVu Sans',
  }
  engine.measureArtwork = item => engine.graphics().measure(item)
  png = (svg, width, sample) => {
    const { Resvg } = rendererRequire(rendererPath)
    const result = new Resvg(svg, { font, fitTo: { mode: 'width', value: width } }).render()
    const extra = sample ? sample(result.pixels, result.width, result.height) : {}
    return { width: result.width, height: result.height, bytes: result.asPng().toString('base64'), ...extra }
  }
  png.measure = (svg) => {
    const { Resvg } = rendererRequire(rendererPath)
    const b = new Resvg(svg, { font }).getBBox()
    return b ? { x:b.x, y:b.y, w:b.width, h:b.height } : null
  }
} catch {
  /* The vector renderer is independent of the optional native PNG extension. */
}
export const drawingSource = () =>
  [
    read('public/data.js'),
    read('public/art.js'),
    read('public/ml-art.js'),
    read('public/bio-catalog.js'),
    'const byId=Object.fromEntries([...own,...bio].map(x=>[x.id,x]));',
    read('public/render.js'),
    read('public/graphics.js'),
  ].join(';\n')
engine.graphics = () => {
  if (!graphics) {
    // Static application code only. Document contents are passed as values.
    const create = vm.runInThisContext(
      '(()=>{' + headlessPaths + extensions + ';' + drawingSource() + ';return createGraphics})()',
    )
    graphics = create(sourcePack, png)
  }
  return graphics
}
engine.graphics.png = !!png
if (png) {
  const names = new Map(library.map(it => [it.id, it.name]))
  engine.writeAffinity = (doc, settings, signal) => {
    const { DOMParser } = rendererRequire('@xmldom/xmldom')
    return writeAffinity({engine, DOMParser, names}, doc, settings, signal)
  }
}
let press
engine.press = () => {
  if (!press) {
    const make = vm.runInThisContext(
      '(()=>{const location={href:"https://cellfolio.invalid/assets/"};' +
        read('public/press-lib.js') +
        ';' +
        extensions +
        ';return (renderer,fonts)=>createPress(PressLib,renderer,fonts)})()',
    )
    press = make(engine.graphics(), (file) => {
      if (!['DejaVuSans.ttf', 'DejaVuSans-Bold.ttf'].includes(file)) throw Error('Unknown font.')
      return new Uint8Array(fs.readFileSync(root + 'public/' + file))
    })
  }
  return press
}
