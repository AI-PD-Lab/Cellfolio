// One index for the editor, MCP discovery and the in-app assistant. A route
// describes a control, never executable code or a user-supplied command.
const ToolIndex = (() => {
  const sections = {
    figure: 'Figure',
    layout: 'Layout',
    draw: 'Draw',
    style: 'Style',
    text: 'Text',
    library: 'Libraries',
    graph: 'Graphs',
    analysis: 'Statistics',
    prepare: 'Data',
    image: 'Image Lab',
    effect: 'Photo',
    brush: 'Brushes',
    shape: 'Shapes',
    icon: 'Icons',
    command: 'Editor commands',
  }
  // title, extra search terms, MCP editor command or standalone tool, target
  const main = {
    figure: [
      [
        'workspace',
        'Customize workspace',
        'right dock panels sidebar navigator compact studio toolbar artboards inspector preferences layout',
        'workspace_layout',
      ],
      ['review', 'Review comments', 'feedback discussion pin reply assign resolve', 'review'],
      ['history', 'History & snapshots', 'versions restore compare undo redo branches', 'figure_history'],
      ['saveCopy', 'Save a copy', 'snapshot projects shared revision', 'manage_figure'],
      ['project', 'Save project', 'download file editable Cellfolio source', 'export_figure'],
      ['projectAs', 'Save project as', 'save copy download file editable Cellfolio source', 'export_figure'],
      ['openTabs', 'Open figures', 'tabs documents switch find open projects'],
      ['nextTab', 'Next figure', 'tabs documents switch projects'],
      ['previousTab', 'Previous figure', 'tabs documents switch projects'],
      ['closeTab', 'Close figure', 'close current tab keep draft'],
      ['openPdf','Import PDF','pages original place crop editable paths labels .pdf','import_pdf'],
      [
        'openSlides',
        'Import PPTX slides',
        'presentation slide deck .pptx editable figures Office artboards',
        'import_slides',
      ],
      ['open', 'Open a project', 'import image svg pdf table prism xlsx layers', 'import_figure'],
      [
        'dataField',
        'Data fields',
        'page number worksheet text variable linked values icon color worksheet row',
        'dataField',
      ],
      [
        'mergeRecords',
        'Data merge',
        'grid labels template records duplicate rows artboards N-up',
        'mergeRecords',
      ],
      [
        'masters',
        'Master layouts',
        'master pages running header footer shared page number template apply repeat',
        'master',
      ],
      [
        'figureTable',
        'Insert a table',
        'editable figure table cells merge split worksheet icons linked range values rule conditional bars',
        'table',
      ],
      [
        'diagram',
        'Smart diagrams',
        'steps workflow timeline flowchart mind map tree cycle Gantt schedule swimlanes milestones editable',
        'diagram',
      ],
      ['resources','Resource manager','placed image resolution dpi ppi usage list embedded linked replace source artwork credits','inspect_resources'],
      ['packageFigure','Collect project','zip package cfpack collect originals worksheet images archive','export_figure'],
      ['publication','Pages & references','page numbering sections folios report supplement index','publication'],
      ['headings','Mark heading or label','bookmark title table figure note index term caption','publication'],
      ['runningText','Headers & footers','section name page number running heading','publication'],
      ['hyperlink','Links & cross-references','link web address email DOI layer figure number reference','publication'],
      ['pageContents','Table of contents','headings lists figures tables equations index terms notes','publication'],
      ['playImage','Play in figure','movie timestamp stack time lapse animation Z slice channels graph marker synchronized video', 'play_image'],
      ['figureSteps','Figure steps','storyboard animation slides play reveal present timing GIF APNG WebP MP4 video','storyboard'],
      ['followPath','Follow path','motion guide travel animate move curve stroke','storyboard','any'],
      ['turntable','3D turntable','rotate turn spin yaw pitch protein compare saved models angles animation movie','storyboard'],
      ['animateSelection','Animate selection','reveal draw strokes graphs ink slide fade entrance exit preview','storyboard','any'],
      ['presentFigure','Present figure','presentation full screen reader slides','inspect_figure'],
      ['artboards', 'Artboards and export slices', 'pages boards resize bleeds print layout', 'artboard'],
      ['addBoard', 'New artboard', 'add page', 'artboard'],
      ['placeFigure', 'Place another figure', 'combine projects panels', 'copy_layers'],
      [
        'export',
        'Export figure',
        'download PDF SVG PNG PPTX PowerPoint PSD OpenRaster ORA print publication',
        'export_figure',
      ],
      ['selectionExport', 'Export selection', 'selected layers vector download', 'export_figure', 'any'],
      ['printSize', 'Publication PNG', 'resolution dpi publication print width journal', 'export_figure'],
      [
        'preflight',
        'Publication proof',
        'legibility contrast image resolution warnings publication preflight check',
        'preflight_figure',
      ],
      [
        'grayscale',
        'Grayscale preview',
        'colour vision deuteranopia tritanopia protanopia monochrome accessibility',
        'preflight_figure',
      ],
      [
        'printProof',
        'Print profiles and separations',
        'ICC soft proof CMYK gamut TIFF ink plates',
        'print_figure',
      ],
      ['affinity', 'Layered drawings', 'Affinity SVG layered vector af afdesign afpub afphoto import export', 'import_af'],
      ['panel:assistant', 'Assistant chat', 'edit request help skills ask'],
      ['builder', 'Build a figure', 'chat assistant skill drawing from steps', 'assist_figure'],
      ['panel:projects', 'Saved projects', 'files all project figures', 'list_figures'],
      ['allTemplates', 'Templates & examples', 'layout gallery samples workbook examples builder pathway', 'example_gallery'],
      ['help', 'Cellfolio guide', 'tutorials steps handbook learn how documentation', 'learn_cellfolio'],
      ['shortcuts', 'Keyboard shortcuts', 'key bindings hotkeys help', 'learn_cellfolio'],
      ['installed', 'Installed tools', 'app version connection status MCP integration settings', 'workspace_guide'],
    ],
    layout: [
      ['panel:arrange', 'Arrange selection', 'space resize scale transform skew', 'transform'],
      ['panel:layers', 'Layer tree', 'visibility lock groups reorder hide names isolation', 'layers'],
      ['pages', 'Canvas size and background', 'paper page aspect', 'canvas'],
      ['figureStudio', 'Assemble figure', 'panels multi panel projects artboards grid flow layout reflow publication', 'assemble_panels'],
      ['figurePresets', 'Figure presets', 'prebuilt graphs DNA starter layouts templates'],
      ['panels', 'Add figure panels', 'labels panel letters journal layout grid', 'panels'],
      ['pageGuides', 'Layout guides', 'column row margin gutter', 'guides'],
      [
        'plane',
        'Drawing planes',
        'axonometric isometric cabinet 3D extrude depth rotate stack planes fit grid project',
        'plane',
      ],
      ['gridSettings', 'Rulers and grids', 'isometric column baseline guides origin', 'drafting'],
      ['snapSettings', 'Snapping settings', 'magnet targets smart guides gaps', 'snap'],
      ['measure', 'Measure distance and area', 'ruler dimension angle physical dimensions', 'dimension'],
      ['constraints', 'Layout constraints', 'responsive pin anchor frame', 'constraints', 'any'],
      [
        'transformSelection',
        'Transform together or separately',
        'width height position rotate precise',
        'transform',
        'any',
      ],
      ['sequences', 'Blend & repeat', 'live linked array copies along path ring grid line scatter blend steps', 'sequence', 'any'],
      ['expandSequence', 'Expand arrangement', 'detach all repeat blend steps', 'sequence', 'any'],
      ['repeatCopies', 'Repeat selection', 'duplicate copies step repeat pattern', 'duplicate', 'any'],
      ['inset', 'Magnified view', 'zoom linked enlargement focus callout detail', 'inset', 'any'],
      [
        'scaleBar',
        'Calibrate or add a scale bar',
        'microscopy length linked measurement ruler',
        'scaleBar',
      ],
      ['align', 'Alignment and spacing', 'distribute centers match size', 'align', 'any'],
      ['left', 'Align left', '', 'align', 'any'],
      ['center', 'Center horizontally', 'centre', 'align', 'any'],
      ['right', 'Align right', '', 'align', 'any'],
      ['topEdge', 'Align top', '', 'align', 'any'],
      ['middle', 'Center vertically', 'centre', 'align', 'any'],
      ['bottom', 'Align bottom', '', 'align', 'any'],
      ['spaceX', 'Distribute horizontally', 'equal spacing gaps', 'distribute', 'three'],
      ['spaceY', 'Distribute vertically', 'equal spacing gaps', 'distribute', 'three'],
      ['flip', 'Flip horizontally', 'mirror x', 'flip', 'any'],
      ['flipY', 'Flip vertically', 'mirror y', 'flip', 'any'],
      ['front', 'Bring to front', 'layer order', 'order', 'any'],
      ['back', 'Send to back', 'layer order', 'order', 'any'],
      ['raise', 'Bring forward', 'one layer order', 'order', 'any'],
      ['lower', 'Send backward', 'one layer order', 'order', 'any'],
      ['duplicate', 'Duplicate selection', 'copy layer', 'duplicate', 'any'],
      ['same', 'Select the same type', 'family matching', 'select', 'any'],
      ['group', 'Group selection', 'nested folders', 'group', 'multiple'],
      ['ungroup', 'Ungroup', 'break apart dissolve group', 'ungroup', 'group'],
      ['renameLayer', 'Rename layer', 'title', 'set', 'one'],
      ['isolateLayers', 'Isolate selection', 'focus only edit group', 'layers', 'any'],
      ['fit', 'Fit page to window', 'zoom reset'],
    ],
    draw: [
      ['mode:select', 'Selection tool', 'move drag marquee pointer', 'select'],
      ['mode:hand', 'Pan canvas', 'hand tool drag move view'],
      ['mode:rect', 'Draw rectangle', 'box square', 'add'],
      ['mode:ellipse', 'Draw ellipse', 'circle oval', 'add'],
      ['mode:line', 'Draw line', 'connector', 'add'],
      ['branches', 'Branching arrow', 'fork link arrows converge diverge tree outlets fan', 'branch'],
      ['mode:arrow', 'Draw arrow', 'connector flow', 'add'],
      ['ink', 'Pencil and ink', 'draw vector brush pressure pen calligraphy sketch freehand', 'ink'],
      ['symmetryInk','Symmetry drawing','mirror radial reflection axis drawing kaleidoscope ink brush','symmetry'],
      ['inkWidth', 'Stroke width tool', 'pressure profile handles vector brush', 'ink'],
      ['inkErase', 'Vector eraser', 'cut split rub out brush ink', 'ink'],
      ['pen', 'Pen tool', 'draw Bézier vector path curve freehand', 'path'],
      ['shapeLibrary', 'Shape gallery', 'editable parametric geometry', 'browse_shapes'],
      ['editShape', 'Edit shape parameters', 'live parametric handles', 'shape', 'shape'],
      ['nodes', 'Edit vector nodes', 'Bézier points handles curve', 'curve', 'curve'],
      [
        'pathStudio',
        'Curve studio',
        'intersect subtract contour combine divide expand path offset shape builder compound boolean',
        'curve',
        'paths',
      ],
      ['pathCorners', 'Edit corners', 'round smooth fillet chamfer bevel notch concave radius corner', 'curve', 'paths'],
      ['vectorWarp','Warp selection','distort vector grid mesh perspective curved envelope bend pinch fish eye arc','curve','paths'],
      ['vectorFill', 'Vector fill', 'bucket flood gaps region color closed open paint drag', 'flood', 'paths'],
      ['combineArtwork','Combine as artwork','combine merge vector group curves parts shapes','partSet','combineArtwork'],
      ['expandArtwork','Expand to curves','separate paths vector layers parts converted image','partSet','expandArtwork'],
      ['shapeBuilder', 'Shape builder', 'boolean union subtract zones compound', 'curve', 'manyPaths'],
      ['knife', 'Knife', 'slice cut through vector', 'curve', 'paths'],
      [
        'route',
        'Line endpoints and routing',
        'orthogonal label arrowheads bend connector',
        'route',
        'line',
      ],
      ['connect', 'Connect selected objects', 'link flow arrows diagram', 'connect', 'two'],
      ['bioBrush', 'Biological brush studio', 'membrane actin strand molecular biology', 'bioBrush'],
      [
        'panel:brushes',
        'Brushes and DNA',
        'nucleotides DNA RNA duplex base pairs shorten strand membrane',
        'dna',
      ],
      ['bioPath', 'Brush along curve', 'path spine biology', 'bioBrush', 'path'],
      ['strandStudio', 'Edit strand details', 'DNA positions symbol backbone bases letters color spacing separation', 'dnaStyle', 'duplex'],
      ['editBrush', 'Edit strand or brush', 'base pairs shorter DNA overhangs', 'brushPath', 'brush'],
      [
        'cutBrush',
        'Cut or trim a brush',
        'scissors open ring path split range membrane edit bezier handles',
        'brushEdit',
        'brush',
      ],
      ['repeatIcon', 'Make pattern brush', 'repeat artwork images icons path scatter', 'patternBrush', 'any'],
      ['patternStudio','Pattern studio','cycle scatter taper size repeated icons brush individual','patternBrush'],
    ],
    style: [
      [
        'appearance',
        'Appearance',
        'multiple fills strokes gradient effects shadows mask blend emboss blur diffusion conical mesh spot color diamond spiral motif texture repeat tile bitmap hatch',
        'appearance',
        'any',
      ],
      [
        'liveMask',
        'Live masks',
        'clip layer shape vector opacity luminance channel linked clipping masks',
        'clip',
        'any',
      ],
      ['paintMask','Paint mask','paint brush hide reveal pressure feather tip angle overlay erase strokes','appearance','any'],
      ['colorAdjustments','Color adjustments','live curves brightness levels histogram exposure gamma color balance mixer monochrome invert threshold posterize gradient map recolor','appearance','any'],
      ['effects', 'Layer effects', 'shadow blur glow inner lighting', 'appearance', 'any'],
      ['parts', 'Edit icon parts', 'layer colors shade path size individual', 'parts', 'parts'],
      ['links', 'Symbols and global colors', 'instances linked artwork swatches', 'symbol'],
      [
        'colorStudio',
        'Color studio',
        'tint recolor artwork contrast harmonies ASE GPL ACO sRGB palettes',
        'inspect_colors',
      ],
      [
        'colorPalettes',
        'Swatch libraries',
        'palette files save import export harmony chords extract image',
        'palette_file',
      ],
      ['swatches', 'Document colors', 'global palette update swatch ink paint', 'swatch'],
      ['copyStyle', 'Copy style', 'format', 'copyStyle', 'any'],
      ['pasteStyle', 'Paste style', 'format', 'copyStyle', 'style'],
      ['crop', 'Crop artwork', 'round mask circle polygon image', 'crop', 'picture'],
      ['addKey', 'Add a color key', 'legend labels', 'add'],
      ['blockStyle', 'Edit ML block style', 'solid colors palette', 'blockStyle', 'block'],
    ],
    text: [
      ['mode:text', 'Text tool', 'type label', 'text'],
      [
        'typeStudio',
        'Text studio',
        'paragraph character baseline formatting type frame outline column kerning',
        'typeset',
        'text',
      ],
      [
        'textStyles',
        'Project text styles',
        'paragraph character named based on formatting linked typography tabs align decimal leading widows orphans inheritance',
        'textStyle',
      ],
      ['findText', 'Find and replace text', 'rename labels', 'replaceText'],
      ['typography', 'Format text boxes', 'font size family typography', 'set'],
      ['addEquation','Insert equation','math TeX LaTeX display inline formulas fractions aligned matrices Greek mhchem','equation'],
      ['typeWarp','Warp letters','lettering vector shape distortion envelope bend mesh type text','typeset','text'],
      ['typeArc', 'Text on a curve', 'arc wrap circular label', 'typeset', 'text'],
      ['textPin','Pin artwork to text','attach inline icon floating margin paragraph anchor legend caption','textPin'],
      ['textWrap','Text wrap','flow around artwork shaped frame boundary exclusions contour outline','textWrap'],
      ['typeFlow', 'Link text frames', 'flow story columns', 'story', 'texts'],
      ['typePath', 'Text along a path', 'follow outline curve', 'typeset', 'pathText'],
    ],
    library: [
      ['panel:icons', 'Icon library', 'bio ML scientific illustration', 'browse_icons'],
      ['panel:personal', 'My icons', 'custom library', 'browse_icons'],
      ['upload', 'Place an image', 'PNG SVG JPEG bitmap WebP import', 'add'],
      ['artworkLibrary', 'Saved artwork', 'reuse assets collections kits groups library', 'list_assets'],
      ['saveArtwork', 'Save artwork to My icons', 'reuse asset group panel kit', 'save_asset'],
      ['createIcon', 'Make an icon from an image', 'convert stylize trace recolor vector'],
      ['reuseImage', 'Restyle selected image', 'vectorize recolor shade', 'parts', 'image'],
      ['chemistry', 'Chemical structure', 'molecule elements bonds atoms editor ChemDraw CDX CDXML MOL SDF SMILES sketch chemistry', 'draw_chemical'],
      ['editChemical', 'Edit chemical structure', 'edit molecule atom bond hydrogen selection SMILES', 'inspect_chemical'],
      ['proteinIcon', 'Protein structure to icon', 'PDB mmCIF import accession PyMOL ChimeraX protein session file PSE PZE CXS saved drawing', 'protein_guide'],
      ['editProtein', 'Edit 3D protein view', 'turn color shade chain icon rotate', 'inspect_protein'],
      ['modelGallery', 'Model gallery', 'AI neural net machine learning diagram architecture', 'template'],
      ['network', 'Neural network', 'layers nodes machine learning deep learning MLP', 'network'],
      ['moduleBlock', 'Model block', 'encoder transformer module deep learning', 'module'],
    ],
    graph: [
      [
        'facetLab',
        'Small multiples',
        'graph grid of graphs panel labels facet grouped plot trellis',
        'analyze_figure',
      ],
      ['illustration', 'Illustration studio', 'adjustable biology antibody cells particles microbes organelle icon geometry', 'illustration_guide'],
      ['matchGraphs','Match graphs','align plot edges axes layout grid equalize titles styles limits synchronize','matchGraphs'],
      ['seriesGraph', 'Combine series', 'multiple worksheets plot series second axis data graph', 'series_guide'],
      ['pasteData','Paste data','clipboard spreadsheet Excel delimited text CSV TSV create table chart plot','inspect_paste'],
      ['exploreData', 'Compare graphs', 'explore suggest multiple panels layout worksheet variables preview charts', 'explore_worksheet'],
      ['dataLab', 'Data and graphs', 'statistics chart plot Prism analysis graph', 'analyze_figure'],
      [
        'sheetLab',
        'Worksheet editor',
        'spreadsheet table paste Excel CSV data formula PZFX',
        'edit_worksheet',
      ],
      ['newChart', 'Quick chart', 'bar line scatter', 'graph'],
      ['editChart', 'Edit selected chart', 'format graph data linked plot', 'inspect_chart', 'chart'],
      [
        'releaseChart',
        'Convert chart to objects',
        'expand editable vector graph parts',
        'releaseChart',
        'chart',
      ],
    ],
    image: [
      [
        'lab:tone',
        'Tone mapping',
        'HDR exposure local contrast highlights shadows dynamic range filmic light asinh',
        'process_image',
      ],
      [
        'lab:bracket',
        'HDR merge example',
        'exposure bracket alignment combine ghost correction exposure fusion',
        'process_image',
      ],
      [
        'lab:camera',
        'Develop camera RAW',
        'photography white balance light DNG CR2 NEF ARW sensor Bayer ISO exposure LibRaw',
        'process_image',
      ],
      ['imageLab', 'Open Image Lab', 'Fiji ImageJ Lumen view pixels tools microscope', 'process_image'],
      ['newPictureFrame', 'New picture frame', 'placeholder image reserve photo fit empty', 'pictureFrame'],
      ['pictureFrame', 'Fit or replace picture', 'frame crop shape rotate cover stretch placeholder', 'pictureFrame'],
      ['editImageLab', 'Edit selected image', 'Image Lab source layers', 'edit_image', 'image'],
      ['lab:newImage', 'New pixel image', 'blank raster canvas', 'process_image'],
      [
        'lab:smartSelect',
        'Smart selection',
        'graph cut foreground magnetic lasso refine edges',
        'process_image',
      ],
      [
        'lab:imageLayers',
        'Photo layers and masks',
        'adjustments gradients brushes filter repair heal cloning inpainting liquify perspective warp',
        'edit_image',
      ],
      ['lab:volume', '3D volume viewer', 'rotate microscope stack mesh projection render', 'process_image'],
      [
        'lab:markObjects',
        'Cell counter and rulers',
        'imagej point count length measure angle',
        'process_image',
      ],
      ['lab:lineScan','Line profiles and motion','line scan kymograph streak velocity intensity straighten','process_image'],
      ['lab:tracks', 'Track editor', 'TrackMate trajectory link points', 'process_image'],
      ['lab:examples', 'Image examples', 'synthetic sample stacks', 'science_catalog'],
    ],
  }
  const types = {
    any: 'Select artwork',
    one: 'Select one layer',
    two: 'Select two layers',
    multiple: 'Select multiple layers',
    three: 'Select three or more layers',
    group: 'Select a group',
    shape: 'Select a parametric shape',
    curve: 'Select a vector shape',
    path: 'Select a curve',
    paths: 'Select vector artwork',
    manyPaths: 'Select overlapping shapes',
    combineArtwork: 'Select adjacent curves or simple shapes',
    expandArtwork: 'Select a vector drawing',
    line: 'Select a line',
    brush: 'Select a brush stroke',
    duplex: 'Select a DNA drawing',
    icon: 'Select a library icon',
    parts: 'Select editable artwork',
    style: 'Copy a style first',
    picture: 'Select an icon or image',
    block: 'Select an ML block',
    text: 'Select a text box',
    texts: 'Select text frames',
    pathText: 'Select text and a curve',
    image: 'Select an image',
    chart: 'Select a graph',
  }
  const normalize = (s) =>
    String(s ?? '')
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/α/g, ' alpha ')
      .replace(/β/g, ' beta ')
      .replace(/[^\p{L}\d]+/gu, ' ')
      .trim()
  const fields = new WeakMap()
  function rank(row, q) {
    if (!q) return 1
    if (!fields.has(row)) {
      const a = normalize(row.title),
        id = normalize(row.id),
        b = normalize([row.group, row.tags, row.help, sections[row.section], id].filter(Boolean).join(' '))
      fields.set(row, {
        a,
        id,
        b,
        words: new Set(a.split(' ')),
        compact: (a + ' ' + b).replaceAll(' ', ''),
      })
    }
    const { a, id, b, words, compact } = fields.get(row)
    const exact = a === q || id === q
    if (exact) return row.section === 'icon' ? 1980 : 2000
    const terms = q.split(' ')
    let score = a.startsWith(q) ? 550 : a.includes(q) ? 450 : b.includes(q) ? 150 : 0
    for (const word of terms) {
      if (words.has(word)) score += 120
      else if (word.length === 1 && terms.length > 1) {
        if (!(' ' + b + ' ').includes(' ' + word + ' ')) return 0
        score += 28
      } else if (a.includes(' ' + word)) score += 90
      else if (a.includes(word)) score += 52
      else if (b.startsWith(word) || b.includes(' ' + word)) score += 33
      else if (b.includes(word)) score += 17
      else if (word.length > 3 && compact.includes(word)) score += 7
      else return 0
    }
    return score + Math.max(1, 36 - Math.floor(a.length / 2))
  }
  const search = (rows, { query = '', section, limit = 60, offset = 0 } = {}) => {
    const candidates = rows.filter((v) => !section || v.section === section)
    const q = normalize(query)
    const result = q
      ? candidates
          .map((row) => ({ row, score: rank(row, q) }))
          .filter((d) => d.score)
          .sort((a, b) => b.score - a.score)
          .map((d) => d.row)
      : candidates
    return {
      total: result.length,
      items: result.slice(offset, offset + limit),
      ...(offset + limit < result.length ? { nextOffset: offset + limit } : {}),
    }
  }
  const edit = (command, options) => ({ name: 'edit_figure', command, ...(options ? { options } : {}) })
  const words = (...values) =>
    values
      .flat()
      .filter((v) => typeof v === 'string' && v)
      .join(' ')
  function base(editor) {
    const cmd = new Set(editor.commands())
    return Object.entries(main).flatMap(([section, rows]) =>
      rows.map(([id, title, tags, op, need]) => ({
        id,
        title,
        tags,
        section,
        ...(need ? { need } : {}),
        ...(op ? { mcp: cmd.has(op) ? edit(op) : { name: op } } : {}),
      })),
    )
  }
  const commands = (editor) =>
    editor.commands().map((command) => ({
      id: 'command:' + command,
      title: command,
      section: 'command',
      help: editor.description(command).description,
      mcp: { name: 'editor_guide', command },
    }))
  const shapes = () => [
    ...Diagrams.catalog().map((v) => ({
      id: 'diagram:' + v.id,
      title: v.name,
      section: 'layout',
      group: Diagrams.layouts[v.layout],
      tags: 'smart diagram template ' + v.layout,
      mcp: edit('diagram', { preset: v.id }),
    })),
    ...Parametric.list({}).map((v) => ({
      id: 'shape:' + v.type,
      title: v.label,
      section: 'shape',
      group: v.category,
      tags: v.tags,
      mcp: edit('shape', { type: v.type }),
    })),
    ...BioBrush.catalog().map((v) => ({
      id: 'brush:' + v.id,
      title: v.label,
      section: 'brush',
      group: v.category,
      tags: words(v.path, v.palette, 'biology'),
      mcp: edit('bioBrush', { action: 'insert', preset: v.id }),
    })),
  ]
  const info = (area, id) => ({ name: 'science_catalog', area, id })
  function science(data, images) {
    return [
      ...(data?.methods || []).map((v) => ({
        id: 'data:' + v.id,
        title: v.title,
        section:
          v.section === 'Make a graph'
            ? 'graph'
            : ['Transform data', 'Simulate & plan'].includes(v.section)
              ? 'prepare'
              : 'analysis',
        group: v.section,
        tags: words(v.design, v.keywords),
        help: v.help,
        mcp: info('analysis', v.id),
      })),
      ...(images?.commands || []).map((v) => ({
        id: 'image:' + v.id,
        title: v.name.replace(/(?:\.{3}|…)$/, ''),
        section: 'image',
        group: v.category,
        tags: words(v.keywords, v.kind, v.source),
        help: v.description,
        ...(v.unavailable ? { unavailable: v.unavailable } : {}),
        mcp: info('images', v.id),
      })),
      ...(images?.layers?.effects || []).map((v) => ({
        id: 'effect:' + v.id,
        title: v.name,
        section: 'effect',
        group: v.section,
        tags: words(
          'adjustment filter effect',
          v.controls.map((c) => c.title),
        ),
        help: v.description,
        mcp: info('layers', v.id),
      })),
    ]
  }
  function icons(assets) {
    return assets.map((v) => ({
      id: 'icon:' + v.id,
      title: v.name || v.label || v.id,
      section: 'icon',
      group: v.mlTopic || v.category,
      tags: words(v.category === 'Machine learning' ? 'ML' : 'Bio', v.tags, v.category, v.author),
      mcp: edit('icon', { key: v.id }),
    }))
  }
  function describe(row) {
    const { tags, help, need, ...result } = row
    return {
      ...result,
      ...(need ? { requires: types[need] } : {}),
      ...(help ? { description: String(help).slice(0, 512) } : {}),
    }
  }
  function guide(rows, options = {}) {
    const { id, query = '', section, offset = 0, limit = 30 } = options
    if (typeof query !== 'string' || query.length > 256) throw Error('Search for up to 256 characters.')
    if (!Number.isInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > 100)
      throw Error('Choose a non-negative offset and a limit of 1–100.')
    if (id) {
      const row = rows.find((v) => v.id === id)
      if (!row) throw Error('Unknown entry. Search by query first.')
      return describe(row)
    }
    const result = search(rows, { query, section, offset, limit })
    const counts = {}
    for (const v of rows) counts[v.section] = (counts[v.section] || 0) + 1
    return { sections: counts, ...result, items: result.items.map(describe) }
  }
  return { base, shapes, icons, commands, science, guide, search, sections, types }
})()
