// Refresh gallery.md, its thumbnails and the files linked from the user guides.
// Run with node scripts/example-catalog.mjs after changing an example project.
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, dirname, sep } from 'node:path'
import { unzipSync, zipSync } from 'fflate'
import assert from 'node:assert/strict'
import { engine as E, Artboards, root } from './common.mjs'

const sections = [
  [
    'Start with measurements',
    [
      [
        'measuring-simulated-spots',
        'Measuring simulated spots',
        'Change a threshold and watch eight histogram bars update.',
      ],
      ['signal-panels', 'Compare signal traces', 'Explore four linked views of the same simulated worksheet.'],
      ['rebuilt-signals', 'Rebuilt signals', 'Change the measurements and compare a live summary with a saved curve.'],
      ['recovered-panels', 'Custom graph layout', 'Move the three panels, resize their frames and check the recovered axes on simulated data.'],
      ['directions-and-axes', 'Directions and axes', 'Compare the direction of movement with the orientation of a line. Both panels use the same 48 simulated headings.'],
      ['motion-fields', 'Motion fields', 'Compare rotation with radial expansion on the same grid. Change the arrows or edit their displacements.'],
      ['signal-retention', 'Signal retention', 'Compare two simulated time courses and inspect five weighted tests.'],
      ['leave-one-out', 'Leave one out', 'Refit a simulated time course without each time point. Compare the curves, coefficient changes and prediction errors.'],
      ['model-stability', 'Model stability', 'Fit four equations to 1,000 shared samples. Compare their rankings, weighted curves and errors on omitted rows.'],
      ['paired-refits', 'Paired curve refits', 'Compare two simulated signals, inspect their shared fit and repeat 800 paired refits.'],
      ['fit-results', 'Compare fitted curves', 'Inspect predictions, residuals and tests linked to one simulated time course.'],
      ['follow-motion', 'Follow moving signals', 'Play 45 time points alongside two position graphs with a shared marker.'],
      ['sampling-windows', 'Three sampling windows', 'Move a region and follow its average intensity through 45 simulated frames. Play the figure to follow the graph.'],
      ['motion-along-a-path', 'Motion along a path', 'Follow two signals moving in opposite directions.'],
      ['cell-pair', 'Fluorescence in paired cells', 'Move a measurement region to update its trace.'],
      ['paired-tasks', 'Paired scores', 'Change a score to update the paired differences and intervals.'],
    ],
  ],
  [
    'Biological illustration',
    [
      ['cell-detail', 'From cell to molecule', 'Play six steps from a cell to its membrane and DNA.'],
      ['circulating-cells', 'Circulating cells', 'Adjust a cell on a path or cut the vessel wall.'],
      ['strand-details', 'Strand details', 'Edit the color, spacing and shape of individual positions on one or both strands.'],
      ['dna-brushes', 'DNA brushes', 'Change one strand and leave the other intact.'],
      ['antibody-parts', 'Antibody formats', 'Recolor a single domain across eight designs.'],
      ['icon-parts', 'T cell and antibody', 'Select an illustration and edit its parts.'],
      ['live-masks', 'Live masks', 'Select brightness, color or detail on a T cell. Reshape each mask and compare the highlighted area with the grayscale selection.'],
      ['cell-cycle', 'The cell cycle', 'Reshape the four curved labels or recolor the nucleus, membrane and chromatin in each cell.'],
      ['membrane-motifs', 'Membrane motifs', 'Bend a lipid tail, resize a whole row of heads or reshape the walls of one channel.'],
      ['vesicle', 'Lipid vesicle', 'Move a path node to reshape a membrane.'],
      ['figure-assembly', 'Combining artwork and graphs', 'Reposition a label or edit a graph in place.'],
      ['pinned-labels', 'Labels in motion', 'Move three labels on an illustration of ubiquitin and keep their pointers attached as it turns.'],
      ['turntable', '3D turntable', 'Rotate five illustrative models past a fixed set of references. Change the viewing angle, caption or model order.'],
      ['model-comparison', 'Model comparison', 'Compare five illustrative paths at one camera angle. Bring a model to the front, then change its color or the line style.'],
      ['volume-views', 'Volume views', 'Rotate a simulated map. Change the contour level, move a slice or shade a surface.'],
      ['protein-cutaways', 'Protein cutaways', 'Move the envelope divider, rotate a ribbon or restyle individual markers.'],
    ],
  ],
  [
    'Pages and panels',
    [
      ['linked-report', 'Drawing molecular structures', 'Follow the contents page to an editable drawing.'],
      ['paired-panels', 'Paired cell panels', 'Reflow the panels and keep the worksheet linked.'],
    ],
  ],
  [
    'Model diagrams',
    [
      ['ml/ml-training', 'Model development', 'Follow the data through training and evaluation.'],
      ['ml/model-metrics', 'Model evaluation', 'Inspect the simulated inputs behind the plots.'],
      ['ml/learning-curves', 'Learning curves', 'Reveal the workflow and draw two graphs from one worksheet.'],
      ['ml/gradient-descent', 'Gradient descent', 'Follow the weight along a loss curve and reveal the update history.'],
      ['ml/unet', 'U-Net', 'Follow skip connections between resolutions.'],
      ['solid-blocks', 'U-Net with solid blocks', 'Edit the solid colors and the size of each block.'],
      ['ml/cnn', 'Image classification', 'Compare feature maps between layers.'],
      ['ml/residual', 'Residual block', 'Move a layer and inspect the shortcut.'],
      ['ml/autoencoder', 'Autoencoder', 'Edit the size of the latent representation.'],
      ['ml/diffusion', 'Diffusion and denoising', 'Inspect the sequence of noise levels.'],
      ['ml/transformer', 'Transformer encoder', 'Follow the attention and feed-forward paths.'],
      ['ml/vit', 'Vision transformer', 'Trace patches from an image to a token sequence.'],
      ['ml/dot-attention', 'Scaled dot-product attention', 'Inspect each operation from scores to output.'],
      [
        'attention-equation',
        'Attention with an equation',
        'Double-click the equation to edit the notation.',
      ],
      ['ml/gnn', 'Graph classification', 'Trace node features into a graph representation.'],
      ['ml/protein-ml', 'Protein representations', 'Follow a sequence into the learned representation.'],
      ['ml/clip', 'Image and text encoders', 'Compare the paths into a shared representation.'],
      ['ml/rag', 'Retrieval and generation', 'Follow a query through retrieval into an answer.'],
      ['ml/moe', 'Mixture of experts', 'Follow the router to the expert layers.'],
      ['ml/lora', 'Low-rank adaptation', 'Compare the frozen and trainable paths.'],
    ],
  ],
  [
    'Data and graphs',
    [
      ['workbooks/choosing-a-graph', 'Choosing a graph', 'Compare 89 plots and edit their worksheets.'],
      [
        'workbooks/planning-and-data',
        'Planning and preparing data',
        'Explore study size, simulation and data preparation.',
      ],
      [
        'workbooks/group-comparisons',
        'Comparing groups',
        'Inspect the inputs behind estimates and contrasts.',
      ],
      ['workbooks/models-and-outcomes', 'Models and outcomes', 'Explore model fits and survival curves.'],
      [
        'workbooks/patterns-and-series',
        'Patterns and time series',
        'Compare clustering, signal and prediction methods.',
      ],
    ],
  ],
  [
    'Images and layers',
    [
      ['workbooks/light-and-color', 'Light and color', 'Change contrast, color channels and filters.'],
      [
        'workbooks/geometry-and-measurements',
        'Geometry and measurements',
        'Move a line scan or change a region.',
      ],
      [
        'workbooks/labels-and-trajectories',
        'Labels and trajectories',
        'Explore segmentation, alignment and tracking.',
      ],
      ['workbooks/layer-effects', 'Layer effects', 'Change the direction and length of a shadow.'],
    ],
  ],
]

const requested = sections.flatMap(([, items]) => items.map(([name]) => name))
const existing = readdirSync(join(root, 'examples'), { recursive: true })
  .filter((name) => name.endsWith('.cellfolio'))
  .map((name) => name.slice(0, -10).split(sep).join('/'))
  .sort()
assert.deepEqual(requested.slice().sort(), existing)
const gallery = [
  '[Cellfolio](../README.md) · [Get the app](install.md) · [One chat walkthrough](one-chat.md) · [Workbook guide](workbooks.md) · [Credits](credits.md)',
  '',
  '# Editable figures',
  '',
  'Open **Home → Templates** in Cellfolio to browse these projects offline. Search by name or method, then click a preview to open a new copy. You can also choose any preview below to download a **.cfpack** and use **Home → Open file**. Save a **.cellfolio** copy to keep your changes.',
  '',
  'Each of these ' +
    requested.length +
    ' projects includes the artwork and its source data. The measurements are simulated. Check **File → Artwork credits** before reusing a drawing.',
  '',
  sections
    .map(([title]) => '[' + title + '](#' + title.toLowerCase().replaceAll(' ', '-') + ')')
    .join(' · '),
]
const thumbnailPage = {
  'workbooks/light-and-color': 3,
  'workbooks/geometry-and-measurements': 14,
  'workbooks/labels-and-trajectories': 16,
  'workbooks/layer-effects': 12,
}
const shelf = []
const methodIds = new Set()
function catalogEntry(doc, name, title, help, label) {
  const pages = Artboards.records(doc)
  const rows = []
  if (name.startsWith('workbooks/')) {
    for (const [i, page] of pages.entries()) {
      if (!i) continue // the cover repeats the first example
      for (const o of page.things) {
        const recipe = o.imageLab?.recipe
        const tool = o.chart?.link?.method
          ? 'data:' + o.chart.link.method
          : recipe?.layers?.length
            ? 'effect:' + recipe.layers[0].effect
            : recipe?.steps?.length
              ? 'image:' + recipe.steps.at(-1).op
              : null
        if (!tool) continue
        const caption = o.layerName || o.iconName
        assert.ok(caption && !methodIds.has(tool), tool)
        methodIds.add(tool)
        rows.push([tool, caption, i + 1, o.id])
      }
    }
  }
  shelf.push({
    id: name,
    title,
    help,
    group: label,
    name: doc.name,
    preview: thumbnailPage[name] || 1,
    pages: pages.map((p) => [p.id, p.name]),
    ...(rows.length ? { rows } : {}),
  })
}
const renderer = E.graphics()
function save(file, content) {
  const full = join(root, 'docs', file)
  mkdirSync(dirname(full), { recursive: true })
  writeFileSync(full, content)
}
const packageTool = E.author.ProjectPackage
for (const [label, items] of sections) {
  gallery.push('', '## ' + label, '', '<table>')
  for (const [index, [name, title, help]] of items.entries()) {
    const doc = E.validate(JSON.parse(readFileSync(join(root, 'examples', name + '.cellfolio'), 'utf8')))
    catalogEntry(doc, name, title, help, label)
    const result = await packageTool.collect(doc, E.author, renderer, {
      includeSources: true,
      artwork: false,
      previews: false,
    })
    // Keep the native package contents and ordering, with reproducible file dates.
    const files = unzipSync(result.data)
    const data = zipSync(files, { level: 6, mtime: new Date(2000, 0, 1) })
    assert.deepEqual(packageTool.read(data), JSON.parse(JSON.stringify(doc)))
    save('downloads/' + name + '.cfpack', data)
    const examplePage = thumbnailPage[name] || 1
    const page = Artboards.page(doc, Artboards.records(doc)[examplePage - 1].id)
    const png = await renderer.png(page, { width: 660 })
    const path = 'images/gallery/' + name + '.png'
    save(path, Buffer.from(png.bytes, 'base64'))
    const link = 'https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/' + name + '.cfpack'
    const pages = result.report.pages > 1 ? ' · ' + result.report.pages + ' pages' : ''
    const unit =
      data.length >= 1000000
        ? (data.length / 1000000).toFixed(1) + ' MB'
        : Math.ceil(data.length / 1000) + ' KB'
    if (index % 2 === 0) gallery.push('  <tr>')
    gallery.push(
      `    <td width="50%" valign="top"><a href="${link}"><img width="430" src="${path}" alt="Download ${title}"><br><b>${title}</b></a>${pages} · ${unit}<br>${examplePage > 1 ? 'Page ' + examplePage + ' · ' : ''}${help}</td>`,
    )
    if (index % 2 === 1 || index === items.length - 1) gallery.push('  </tr>')
  }
  gallery.push('</table>')
}
save('gallery.md', gallery.join('\n') + '\n')
const code =
  '// Generated by scripts/example-catalog.mjs\nconst ExampleIndex = [\n' +
  shelf.map((r) => '  ' + JSON.stringify(r) + ',').join('\n') +
  '\n]\n'
writeFileSync(join(root, 'public', 'example-data.js'), code)
console.log('Indexed', methodIds.size, 'methods.')
console.log('Prepared', existing.length, 'editable examples.')
