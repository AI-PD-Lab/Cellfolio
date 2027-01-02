// A document transaction uses the same geometry, artwork and validated projects
// in the desktop app, the local MCP server and the hosted illustration editor.
function createAuthoring(engine, library) {
  const geometry = createGeometry()
  const libraryIndex = new Map(library.map((x) => [x.id, x]))
  const own = (o, k) => Object.hasOwn(o, k)
  const uuid = () => crypto.randomUUID()
  const object = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
  const validId = (v) =>
    typeof v === 'string' &&
    /^[\w-]{1,80}$/.test(v) &&
    !['constructor', 'prototype', '__proto__'].includes(v)
  const number = (v, min = -50000, max = 50000) => Number.isFinite(v) && v >= min && v <= max
  function check(ok, msg) {
    if (!ok) throw Error(msg)
  }
  function n(value, lo = -50000, hi = 50000, what = 'value') {
    check(number(value, lo, hi), 'Check ' + what + ' (' + lo + ' to ' + hi + ').')
    return value
  }
  function whole(value, lo, hi, what = 'count') {
    check(Number.isInteger(value), 'Use a whole number for ' + what + '.')
    return n(value, lo, hi, what)
  }
  function color(v) {
    check(typeof v === 'string' && /^#[a-f0-9]{6}$/i.test(v), 'Use a six-digit hex color.')
    return v
  }
  function title(v, max = 100) {
    check(
      typeof v === 'string' && v.trim().length && v.length <= max,
      'Enter text up to ' + max + ' characters.',
    )
    return v
  }
  function only(o, keys, where) {
    check(object(o), 'Check ' + where + '.')
    const allowed = typeof keys === 'string' ? keys.split(' ') : keys
    for (const k of Object.keys(o))
      check(allowed.includes(k), 'Unknown ' + where + ' field “' + k.slice(0, 60) + '”.')
  }
  const kinds = {
    rect: 'color stroke weight radius noFill gradient mlTone mlPanel',
    ellipse: 'color stroke weight noFill gradient',
    path: 'color stroke weight noFill gradient d matrix evenOdd dashes cap join',
    text: 'text color fs family align leading tracking glyphWidth slant bold italic underline runs wraps originalInk typeset',
    icon: 'key hue parts partSets artFrame inkMap crop skew illustration',
    image: 'src iconName pdbCode vector trace chemical imageLab hue parts partSets artFrame crop skew',
    inset: '',
    diagram: 'diagram',
    table: 'table',
    equation: 'color equation',
    contents: 'contents',
    chart: 'chart',
    strand: 'key points unit spacing offset smooth follow closed hue duplex parts partSets inkMap ribbon tangents placements motif repeats',
    arrow: 'color weight dashed rx ry from to bend tip route',
    leader: 'color weight dashed rx ry from to bend tip route',
    line: 'color weight dashed rx ry from to bend tip brush spacing controls route',
  }
  const common =
    'x y w h rot opacity flip flipY locked hidden group layerName tag blend blur shadow appearance'
  const styleFields =
    'color stroke weight noFill radius gradient opacity blend blur shadow appearance hue bold italic underline fs family align leading tracking glyphWidth slant dashed tip cap join dashes'
  const help = {
    review: [
      'action thread message layer x y by text assignee',
      'Add or manage a comment. For add, supply text and optionally a thread ID, by (display name), assignee and a layer or artboard x,y. Refer to a thread ID to reply, resolve, reopen, assign, move, edit or remove. A move without a layer pins at x,y on the active artboard. Edit takes text and an optional message ID. deleteReply requires a reply ID. No notifications are sent.',
    ],
    textPin: [
       'action frame at find occurrence after mode align heightEm rise gap top bottom left right horizontal vertical anchorX anchorY dx dy',
       'Attach independent artwork to text. Set, update or detach a pin in a text frame. Use inline to reserve space in a line or float to follow it in the margin. See inspect_text_pins for placements and overflow.',
    ],
    textWrap: [
      'action mode side gap top bottom left right points targets shape ignore minWidth from',
      'Flow text around selected artwork or set a shaped text frame. Use inspect_text_wrap for active exclusions and line positions.',
    ],
    story: [
      'action frames text merge separator full',
      'Link independent text frames in the supplied frames order, including across artboards by ID. With no frames use the selection in stacking order. Actions link, add, order, unlink. Text is merged by default with a newline separator. Pass text to replace the story or merge false to retain only the first frame text. Unlink splits at frame boundaries, hides empty copies and keeps overflow in the last frame. Pass full true for full copies.',
    ],
    typeset: [
      'action values format style text start end clear bold italic underline script fit from index padding keepBox hideSource keep separate baseline',
      'Style a frame, range of letters, or curved text. Insert text or symbols into a styled range. Fit type, attach to a path, move baseline points or convert letters to editable outlines. See the recipes for all options.',
    ],
    illustration: [BioDesign.argumentsList,'Add or update an adjustable biological or laboratory illustration. Use illustration_guide for the preset catalog, drawing options, and groups. Inspect individual layers with inspect_illustration or edit a single path with parts.'],
    bioBrush: [
      'action preset palette from samples pad form smooth follow closed points unit spacing offset flipY rot id x y w h layerName ribbon values index copy section part parts to individual keep',
      'Draw a custom scientific brush along an editable path. Use browse_brushes for membranes, cells, nerves, junctions, filaments and extracellular matrix and inspect_brush for details. Use reshape to edit the contours of one motif or an entire row.',
    ],
    shape: [
      'action type values reset x y w h rot id layerName color stroke noFill width',
      'Add, change or convert a parametric path. Use browse_shapes for the named parameters.',
    ],
    plane: [
      PlaneStudio.optionKeys,
      'Project artwork onto a drawing plane, create a spaced stack, move along the three axes or return to a flat view. See editor_guide with command plane for available systems, faces and depth controls.',
    ],
    ink: [
      InkStudio.options,
      'Draw a pressure-sensitive vector stroke, style selected curves or revise an editable stroke. Get presets and point syntax in editor_guide with command ink.',
    ],
    flood: [
      VectorFlood.names,
      'Paint regions enclosed by open and closed curves. Inspect boundary intersections with inspect_regions. Create independent fills without altering the source layers.',
    ],
    symmetry: [
      'centerX centerY angle spokes mirror linked',
      'Make linked mirror or radial copies of selected layers around a page point. The original stays selected. Use sequence edit or expand to revise or release the copies. Drawing with ink supports the same symmetry options.',
    ],
    sequence: [
      'action run ' + Sequences.options.join(' '),
      'Create or edit a live multi-stage vector blend or linked repeats in a line, grid, ring, spiral, field or along a curve. Inspect current steps with inspect_sequences.',
    ],
    curve: [
      PathStudio.settings,
      'Convert shapes, apply boolean operations, build regions or live compounds, expand or vary strokes, offset contours, cut, blend, warp and edit nodes. Ask for the guide examples.',
    ],
    master: [
      'action id name boards values whole layers',
      'Share artwork on other artboards as linked master layouts. Edit the source board normally. Use inspect_figure for masters, placement groups and destinations.',
    ],
    dataField: [
      'action field sheet row fixed keyColumn keyValue',
      'Connect plain text, color, stroke, color scale, opacity or library icon to a worksheet row, or insert page fields. Choose bind, record or detach. Use mergeRecords to repeat a design.',
    ],
    mergeRecords: [
      DataFields.repeatKeys.join(' '),
      'Create new artboards from worksheet records. For grid, repeat selected layers inside the page. Omit ids or set ids:[] to repeat the whole page. The template is kept.',
    ],
    clip: [
      'action source index to values clips',
      'Link editable mask layers, including vector outlines, image, luminance and channel masks. Use source with a layer ID or @alias. Inspect the clip guide for settings.',
    ],
    appearance: [
      'action section index stroke to from values hideSource toSection replace',
      'Edit, reorder or remove vector paints, non-destructive effects or masks. Use action gradient to revise one gradient or stop. Use shapeMask with from to clip to a separate outline. Use updateMask, copyMask or moveMask for layer and effect masks.',
    ],
    symbol: [
      'action id name instance x y scale group local channels',
      'Create linked artwork with create. Reuse it with place, select, rename, pause, resume, push, pull, options, detach, or remove (keeps the artwork). Use id for the symbol ID and optional instance to choose a copy. Place uses top-left x,y and scale. local is the array of independent channels. Channels are paint, stroke, wording, type, geometry, effects, crop, size. Only size defaults to local. Position is always independent.',
    ],
    swatch: [
      'action id name color target from apply all',
      'Manage global colors with add, use, update, select, unlink or delete. A target can be color, stroke, end (gradient) or shadow. Add with apply=true to bind. Sample a palette with sample. To replace a color once use replace with from and color. Sample and replace use the selection, the current page if empty or all=true for every artboard.',
    ],
    storyboard: [
      'action id step at all name holdMs transition transitionMs ease direction travel mode order count dim append dx dy scale angle opacity drawTo guide start end facing showGuide track movie turntable fps',
      'Make a sequence of steps from page layers, adjust timing, visibility and movement or select the included layers. Use the storyboard guide for actions. The original drawing stays editable.',
    ],
    artboard: [
      'action board id name width height paper bleed printWidth keepGuides scale center index constraints',
      'Actions: new, duplicate, switch, delete, rename, setup, reorder, copySelection or moveSelection. board is an existing board ID, id assigns a new ID. width, height and bleed in px, printWidth in mm, paper in #rrggbb. index starts at zero. scale fits the artwork, center preserves size. New and copied boards become active.',
    ],
    slice: [
      'action id name x y w h padding selection',
      'Save a named export rectangle on this artboard. Use add, set, delete or clear. For selection bounds, pass selection=true and optionally padding. For manual bounds supply x y w h in pixels.',
    ],
    canvas: [
      'name width height scale constraints',
      'Name or resize the page, optionally scaling the artwork. Use 200–5000 px per dimension.',
    ],
    guides: [
      'rows cols margin gutter x y visible clear insets rowGap locked',
      'Set nonprinting panel guides. Use a single margin or insets [top, right, bottom, left]. gutter is shared unless rowGap is provided. x and y list custom positions, up to 64 per axis. All positions are in page pixels. Set locked to fix ruler guides.',
    ],
    textStyle: [
      'action id name newId kind base next values pack start end thenNext apply capture keepLocal inherit replace styles',
      'Create and apply linked paragraph or character styles across all artboards. Use install for a preset pack. Create with capture=true or sample a selected layer. Update a style by ID or duplicate with inherit=true. Use apply, clear, reset or detach on text, optionally on a range. Delete retains formatting. Use select to find usages on the active page and inspect_text_styles for the full book.',
    ],
    asset: [
      'artwork x y angle group symbol fit width scale',
      'Insert a portable artwork document with independent layers and resources. Use place_asset for a saved library ID.',
    ],
    paste: [
      'mode name sheet delimiter decimal header text id layerName x y w h theme',
      'Import delimited text as a new worksheet. Pass mode table for a linked editable table or worksheet for data only. Name the new sheet with name and an unused sheet ID. Use inspect_paste to check parsing, column types and suggested graphs. delimiter is auto, tab, comma, semicolon, pipe or column. decimal is auto, point or comma. header is true, false or auto.',
    ],
    table: [
      FigureTables.options,
      'Create and edit a publication table with merged cells, per-cell typography, illustration icons, conditional formatting and optional live links to worksheet ranges. Use table_guide or inspect_table for ranges and presets.',
    ],
    diagram: [
      'action id layerName x y w h rot values preset outline step at from to',
      'Insert a responsive diagram from a preset, outline or values. Use update for settings, replace for a new design, step with step ID and values, add with values, remove or move with step ID. at is a zero-based position. Use link with from, to and values, unlink or automatic. Release replaces the diagram with editable, grouped layers. Use diagram_guide for examples and inspect_diagram to read back the steps.',
    ],
    inset: [
      'action id layerName x y w h rot values sources',
      'Magnify part of the selected layers. Edit the frame, connectors and scale bar. Detach or relink the source.',
    ],
    scaleBar: [
      'field values display clear forget',
      'Set physical calibration or a linked, crop-aware scale bar on one or more images.',
    ],
    constraints: [
      'frame x y width height fit styles minWidth minHeight maxWidth maxHeight together clear',
      'Anchor a layer or selection to the artboard or another layer and choose how it follows a resize.',
    ],
    dimension: [
      'points closed unit offset fs color precision label',
      'Add editable, grouped measurement labels and tick marks on a polyline or polygon. Use page points as in inspect_figure.measure. Positive offset (page px) moves marks up on a horizontal run. The label is a snapshot. For a single dimension, override label or use an empty label for ticks only.',
    ],
    drafting: [
      Object.keys(Drafting.defaults).concat('clear').join(' '),
      'Set artboard rulers, grids, snapping and baselines. See defaults and ranges for accepted options.',
    ],
    snap: [
      'method anchor dx dy each',
      'Move a selection or each layer individually by optional dx,dy then snap to grid (default), pixels, smart guides or auto. Uses the artboard drawing settings, with smart tolerance in page pixels at 100%.',
    ],
    add: [
      'objects',
      'Add native editable objects. Each needs kind and x,y,w,h. Use custom ids to refer to them later in this transaction.',
    ],
    text: [
      'text x y w h fs color family align leading tracking glyphWidth slant bold italic underline layerName id typeset',
      'Add a label or multiline frame, using the top left corner.',
    ],
    icon: [
      'key x y w h id layerName parts crop hue',
      'Add one library icon. Supply key from browse_icons. Omitting h preserves aspect.',
    ],
    path: [
      'd x y w h id matrix color stroke weight noFill evenOdd cap join dashes layerName',
      'Draw an SVG path in local pixels. For other coordinate systems pass a six-term matrix mapping to a unit square.',
    ],
    brush: [
      'key x y w h id points unit spacing closed smooth follow offset hue parts layerName',
      'Repeat a motif along 2–64 normalized points. Default brush uses a bilayer.',
    ],
    dna: [
      'x y w h id points unit spacing closed smooth follow offset duplex layerName',
      'Editable paired strands. duplex.look may be letters, twist, rungs, tiles or beads. ends are the four independent trim counts. Optional sequence gives the displayed ATCG letters on strand A, one per site. The opposite letters are drawn automatically.',
    ],
    graph: [
      'chart x y w h id layerName',
      'Place a native chart or saved scientific result. For new calculations use analyze_figure.',
    ],
    module: [
      'label subtitle tone depth x y w h style',
      'Build a grouped ML module. tone 0–5, depth 1–12, style.mode paper, soft, solid, bold or bare.',
    ],
    network: ['widths color x y w h group', 'Build 2–8 fully connected layers of 1–12 nodes each.'],
    template: ['template x y w h style', 'Place a complete named template in a box on this page.'],
    chemical: [
      'action id layerName x y w h name chemical style',
      'Insert or update a native molecular drawing. For SMILES, structure files, layout and calculated properties, use draw_chemical and inspect_chemical.',
    ],
    protein: [
      'action id layerName x y w h name text pdbCode model models include components drawing map values retain resetParts index',
      'Make a protein illustration from local PDB or mmCIF text, or pass pdbCode for a bundled drawing. Use drawing for an existing Cellfolio trace drawing, or import_protein for saved sessions and other accessions. Use inspect_protein for the optional components to include by ID. Attach labels to a chain position or group with addLabel. Use updateLabel, removeLabel or arrangeLabels to edit them. Attach a local volume with import_protein, adjust values.density and use action removeMap to clear it. Update an editable drawing or keep only its current fixed projection. The original source file is discarded.',
    ],
    branch: [
      'action id layerName start end root targets count route arms color weight values index',
      'Make a branching arrow with any combination of free and linked ends. Insert, convert an ordinary connector, update, reverse, edit one arm, distribute, detach or release. Use inspect_branches to get endpoints in page coordinates.',
    ],
    route: [
      'from to values waypoints clear',
      'Edit a line, leader or arrow. Optionally connect from and/or to object IDs. Pass null to detach an endpoint. waypoints is an array of absolute [x,y] pairs on the artboard. values accepts mode straight, arc, elbow, step, avoid, nodes or smooth. Anchor sides are auto, left, right, top, bottom, center or point. Turn the label with placement along. Add margins with startPad, endPad and clearance. clear=true restores the basic line.',
    ],
    connect: [
      'from to id kind color weight tip bend dashed layerName route',
      'Attach an arrow, leader or line to two object IDs. Moving an endpoint updates the connector.',
    ],
    select: [
      'kind group tag layerName color key match region intersect locked hidden wholeGroups',
      'Select all or filter by attributes, a text substring or a box. Empty ids start with the whole page.',
    ],
    set: ['values clear', 'Patch native fields on the selected objects or clear optional fields by name.'],
    move: ['dx dy x y', 'Move the selection by a delta or set its bounding box top left.'],
    resize: [
      'width height proportional anchor each',
      'Resize a selection or each object about an anchor pair, e.g. [0.5,0.5]. Set proportional=false to stretch.',
    ],
    transform: [
      'scale angle dx dy anchor each',
      'Rotate and scale the selection around a fractional anchor. Positive angles turn clockwise.',
    ],
    flip: ['axis each', 'Mirror horizontally (x) or vertically (y), as a selection or individually.'],
    align: [
      'edge relative key',
      'Align left, center, right, top, middle or bottom. relative is selection, page, key or a box.',
    ],
    distribute: [
      'axis relative gap centers',
      'Even spacing in x or y. Give a fixed gap or choose equal centers.',
    ],
    arrangeGrid: [
      'cols gapX gapY x y align',
      'Arrange groups in rows with consistent column widths and row heights.',
    ],
    matchSize: ['key dimension proportional', 'Match width, height or both to a key object.'],
    panels: [
      'rows cols gap margin size labels border color fit',
      'Create labeled panels. Fit selected objects or groups in order.',
    ],
    group: ['id name tag', 'Nest the selected layers and groups inside a new group.'],
    ungroup: ['id all', 'Dissolve one level or all levels of the selected groups.'],
    layers: [
      'action id name tag hidden locked target targetGroup where leaves all',
      'Manage named and nested groups, visibility, locks, tags, and stacking order.',
    ],
    order: ['to key', 'Move layers to front, back, forward, backward, above or below a key.'],
    lock: ['value', 'Lock or unlock selected layers.'],
    hide: ['value', 'Hide or reveal selected layers.'],
    duplicate: [
      'dx dy count angle scale keepSelection',
      'Duplicate in a series. Internal groups and connector targets are remapped per copy.',
    ],
    delete: [],
    style: [
      'values clear',
      'Set fill color, gradient, outline, typography, blur, shadow, opacity or blend.',
    ],
    copyStyle: ['from fields', 'Copy shared appearance fields from one layer.'],
    iconColors: [
      'action preset colors anchor to depth strength includeNeutrals offset',
      'Change original icon colors by shade family, individual paint or palette. Use inspect_artwork to discover family anchors.',
    ],
    palette: [
      'action scope mappings colors target icons includeHidden duplicates',
      'Save, cycle or remap a palette on selected layers, one board or the project. Inspect existing paint values with inspect_colors. Use palette_file for harmonies and swatch exchange.',
    ],
    replaceColor: [
      'from to',
      'Replace a six-digit hex color across selected editable paints, parts and graph palettes.',
    ],
    blockStyle: ['mode radius weight custom', 'Change ML module appearance and adapt label contrast.'],
    resource: [
      'action placements allCopies values source key image fit ppi keepCrop detach',
      'Change credit or alternative text, replace, refit or resize embedded images and artwork on one or several pages. Inspect placements first with inspect_resources.',
    ],
    publication: [
      'action id layerName x y w h size color board boards format values prefix suffix clear replace',
      'Set section numbering, running headers and footers, mark bookmarks and figures, add a hyperlink or cross-reference or generate a live table of contents.',
    ],
    equation: [
      'action id layerName x y w h rot tex display alt size color',
      'Typeset a new mathematical or chemical equation with editable TeX, replace its expression, or convert the drawing to vector curves. New expressions need the local MCP server.',
    ],
    pictureFrame: [
      'action id layerName x y w h values source key detach',
      'Create an empty picture frame or crop, fit, rotate or replace the picture within a frame. Use editor_guide for the anchor, border and size options.',
    ],
    crop: [
      'shape x y w h points clear',
      'Crop icons and images to rect, oval, round, hex, diamond or polygon using normalized coordinates.',
    ],
    partSet: [
      'action name newName slots group values dx dy keep',
      'Store and reuse named selections within an icon, edit their parts, or extract them as canvas layers.',
    ],
    parts: [
      'edits ranges remove reset frame padding keepSize',
      'Edit individual numbered icon parts. Use inspect_artwork to discover slots and groups. ranges accepts [{first:0,last:9,values:{fill:"#4932DD"}}] with inclusive slot indices. To change the icon frame use expand, fit, original or a box {x,y,w,h} in fractions of the original. Padding is 0–50% (default 2). Use keepSize for a fixed box or a cropped drawing.',
    ],
    dnaStyle: ['action strand from to amount values', 'Style a DNA drawing, paint individual positions or separate the strands over part of the curve. Use one-based positions in drawing order. For custom letters set sequence and sites together. Set sequence to null to use a schematic. Twist supports turns and phase in turns.'],
    patternBrush: [BrushPattern.args, 'Repeat selected artwork or library icons along a curve. Edit the placement, variation, scale or angle of each repeat, then extract the motif or release individual layers.'],
    brushEdit: [
      'action at to index side delta link',
      'Cut, open or trim a brush at a distance fraction. Add and remove anchors or edit cubic control handles. Use inspect_brush for the current curve.',
    ],
    brushPath: [
      'points unit spacing closed follow smooth offset key',
      'Reshape selected repeating brushes or change their spacing and motif.',
    ],
    releaseChart: [
      'detail keepSource background grouped',
      'Split a scientific graph or results table into editable Cellfolio shapes, curves and text. detail is auto, separate or compact. By default keepSource hides the live graph with its worksheet intact. Set background false to omit the graph page fill.',
    ],
    seriesGraph: [
      'action values style at to name x y w h rot id layerName',
      'Build one scientific graph from multiple worksheets with optional filters and summaries by X. Use series_guide for column roles, series types and examples. Edit an existing series with update, or add, move and remove series by index. Extract converts the visible coordinates of a basic graph into an editable data sheet.',
    ],
    matchGraphs: [
      'action x y align reference layout ratio area columns gap margin copy',
      'Match 2–24 scientific graphs on this artboard. action is match or detach. align (default true) aligns plot interiors. Set x and y to none, union or reference for live ranges. Choose reference by layer ID, default first selected. Check units. Reference limits can clip points. layout is keep, grid, row or column in the selected order. area is page or selection. Set margin and gap in page pixels, columns for grid, ratio reference, landscape, classic, wide, square, portrait or strip. copy none, chart or series optionally copies appearance once. Detach restores independent scales and keeps positions.',
    ],
    chartStyle: [
      'values clear preset replace keepBox from copySeries copyScales',
      'Use chart_guide for the style options and inspect_chart for current values. Editing styles preserves data. Set keepBox to true to preserve the original layer size when changing aspect ratio. For tests use testMode all, significant, control, chosen or off, testPairs like ["0-1"], testFormat p, stars or both, testAlpha and testLimit 1–10.',
    ],
    textRange: [
      'start end bold italic underline script',
      'Format a character range. Indices are zero-based, end exclusive. script is super, sub or normal.',
    ],
    replaceText: [
      'find replace caseSensitive',
      'Replace literal text, preserving unaffected character formatting.',
    ],
    detach: ['kind', 'Unlink chart data or connected arrows and keep a snapshot.'],
  }
  help.delete = ['', 'Remove the selected unlocked objects, preserving independent results.']
  const examples = {
    paste: { mode: 'table', sheet: 'visits', name: 'Visits', text: 'Day\tCount\n1\t4\n2\t7', header: true },
    review: { action: 'add', x: 140, y: 180, text: 'Check the label alignment.' },
    illustration: {action:'insert',preset:'bio_antibody',values:{left:31,right:58},look:'shaded'},
    patternBrush: { action:'insert',key:'flat_ery',form:'wave',values:{count:11,start:.5,end:.6,jitter:.16,scatter:.23,turn:25,seed:42} },
    brushEdit: { action: 'cut', at: 0.5 },
    bioBrush: { action: 'insert', preset: 'fluid', form: 'bend', unit: 55 },
    typeset: {
      action: 'set',
      values: { font: 'inter', mode: 'wave', bend: 0.6 },
      format: { fs: 32, align: 'middle' },
    },
    textPin: {action:'set',frame:'caption',find:'mean',mode:'inline',heightEm:1},
    textWrap: {action:'set',mode:'tight',side:'both',gap:12,targets:['caption']},
    story: { action: 'link', frames: ['first', 'second'], merge: true },
    shape: {
      type: 'organic',
      values: { seed: 26, roughness: 24 },
      color: '#94D6C6',
      stroke: '#23756F',
      width: 2.5,
    },
    ink: InkStudio.guide().example,
    flood: { regions: [0], color: '#67C0B4', gap: 2, under: true },
    symmetry: { spokes:6,mirror:true,angle:30 },
    sequence: { mode: 'ring', count: 10, angle: -90, radius: 150, follow: true },
    curve: { action: 'contour', amount: 8, join: 'round', live: true },
    master: {
      action: 'create',
      name: 'Running header',
      boards: ['results'],
      values: { fit: 'width', anchor: 'tc', place: 'front' },
    },
    dataField: { action: 'bind', field: { mode: 'text', pattern: 'Figure {{@page}} · {{@artboard}}' } },
    mergeRecords: {
      layout: 'grid',
      rows: 2,
      columns: 3,
      margin: 30,
      order: 'across',
      name: 'Samples {{@row}}',
    },
    clip: { action: 'add', source: '@oval', values: { mode: 'shape', stencil: true } },
    appearance: {
      action: 'add',
      section: 'effects',
      values: { kind: 'shadow', color: '#143250', x: 3, y: 7, blur: 6, opacity: 0.3 },
    },
    route: {
      values: {
        mode: 'step',
        start: 'ring',
        end: 'arrow',
        axis: 'x',
        startPad: 6,
        endPad: 9,
        round: 10,
        label: 'Signal',
        labelSize: 15,
        labelOffset: -12,
      },
    },

    symbol: { action: 'create', id: 'panel', name: 'Labeled panel', local: ['size', 'wording'] },
    swatch: { action: 'add', id: 'control', name: 'Control', color: '#2974B0', apply: true },
    add: {
      objects: [{ id: 'p1', kind: 'rect', x: 70, y: 110, w: 240, h: 120, color: '#316EAB', radius: 8 }],
    },
    icon: { key: 'tc', x: 100, y: 120, w: 180, id: 'cell' },
    text: { text: 'Control', x: 45, y: 40, w: 155, fs: 24, bold: true, align: 'start' },
    brush: {
      key: 'unit_bilayer',
      x: 100,
      y: 300,
      w: 560,
      h: 85,
      points: [
        [0, 0.1],
        [0.5, 0.9],
        [1, 0.1],
      ],
      unit: 28,
    },
    dna: { x: 50, y: 80, w: 460, h: 70, duplex: { sites: 18, ends: [3, 0, 0, 2], look: 'letters' } },
    path: {
      d: 'M0 50 Q 90 -40 170 50',
      x: 50,
      y: 100,
      w: 170,
      h: 65,
      stroke: '#316EAB',
      noFill: true,
      weight: 3,
    },
    connect: { from: 'cell', to: 'p1', kind: 'arrow' },
    select: { kind: 'text', match: 'control' },
    set: { values: { opacity: 0.9, layerName: 'Panel A' }, clear: ['shadow'] },
    move: { dx: 30, dy: -4 },
    transform: { angle: 15, anchor: [0, 0] },
    resize: { width: 360, height: 160, proportional: false },
    align: { edge: 'left', relative: 'page' },
    distribute: { axis: 'x', gap: 24 },
    panels: { rows: 2, cols: 2, labels: 'lower', margin: 32, gap: 18, fit: true },
    storyboard: { action:'build', mode:'reveal', order:'smart', transition:'fade', holdMs:1200 },
    artboard: {
      action: 'new',
      name: 'Extended data',
      id: 'supplement',
      width: 1600,
      height: 1000,
      printWidth: 183,
    },
    slice: { action: 'add', id: 'plot', name: 'Panel a', selection: true, padding: 12 },
    duplicate: { dx: 100, dy: 0, count: 3 },
    order: { to: 'back' },
    group: { id: 'input' },
    hide: { value: false },
    lock: { value: false },
    iconColors: { action: 'theme', preset: 'lagoon', depth: 100 },
    partSet: { action: 'save', name: 'Highlights', slots: [2, 5] },
    parts: { edits: { 1: { fill: '#4F85BE', shade: 10 }, 3: { hidden: true } } },
    resource: { action: 'describe', values: { description: 'Schematic of a single cell' } },
    publication: { action: 'section', values: { name: 'Supplement', format: 'arabic', start: 1, prefix: 'S' } },
    equation: { tex: EquationArt.examples[0].tex, size: 28, display: true },
    pictureFrame: { action: 'set', values: { fit: 'cover', shape: 'round', angle: 12, zoom: 1.15 } },
    crop: { shape: 'oval', x: 0, y: 0.15, w: 1, h: 0.7 },
    style: { values: { color: '#177869', stroke: '#153747', weight: 2 } },
    releaseChart: { detail: 'compact', keepSource: true },
    seriesGraph: {
      values: { xMode: 'number', series: [{ sheet: 'data', shape: 'linepoints', x: 'Time', y: 'Score' }] },
    },
    matchGraphs: {layout:'row',x:'union',y:'none',align:true,gap:20},
    chartStyle: { values: { palette: 'plum', ratio: 'wide', grid: 'major' } },
    module: { label: 'Encoder', subtitle: 'Four stages', tone: 2, style: { mode: 'solid' } },
    network: { widths: [3, 5, 3] },
    textRange: { start: 3, end: 4, script: 'super' },
  }
  const allCommands = () => Object.keys(help)
  function describe(command, kind) {
    if (kind) {
      check(own(kinds, kind), 'Unknown object kind.')
      return {
        kind,
        fields: (common + ' ' + kinds[kind]).split(' '),
        units:
          'Position and size use page pixels. rot is in degrees. opacity is 0–1. All paint colors are #rrggbb.',
      }
    }
    if (command) {
      check(own(help, command), 'Unknown editor command.')
      const [names, description] = help[command]
      return {
        command,
        description,
        options: names.split(' ').filter(Boolean),
        ...(command === 'storyboard' ? { storyboard: Storyboard.guide() } : {}),
        ...(command === 'appearance' ? Appearance.guide() : {}),
        ...(command === 'partSet' ? PartSets.guide() : {}),
        ...(command === 'iconColors' ? IconTones.guide() : {}),
        ...(command === 'palette' ? ColorStyle.guide() : {}),
        ...(command === 'plane' ? PlaneStudio.guide() : {}),
        ...(command === 'ink' ? InkStudio.guide() : {}),
        ...(command === 'curve' ? PathStudio.guide() : {}),
        ...(command === 'shape' ? Parametric.guide() : {}),
        ...(command === 'illustration' ? { illustration: BioDesign.guide() } : {}),
        ...(command === 'patternBrush' ? BrushPattern.guide() : {}),
        ...(command === 'brushEdit' ? BrushPath.guide() : {}),
        ...(command === 'dnaStyle' ? StrandDetails.guide() : {}),
        ...(command === 'bioBrush' ? BioBrush.guide() : {}),
        ...(['drafting', 'snap', 'guides', 'dimension'].includes(command) ? Drafting.guide() : {}),
        ...(['group', 'ungroup', 'layers'].includes(command) ? LayerTree.guide() : {}),
        ...(command === 'scaleBar' ? ScaleMarks.guide() : {}),
        ...(command === 'master' ? MasterPages.guide() : {}),
        ...(['dataField', 'mergeRecords'].includes(command) ? DataFields.guide() : {}),
        ...(command === 'clip' ? LayerClips.guide() : {}),
        ...(command === 'flood' ? { flood: VectorFlood.guide() } : {}),
        ...(command === 'symmetry' ? {symmetry:Symmetry.examples()} : {}),
        ...(command === 'sequence' ? { sequence: Sequences.guide() } : {}),
        ...(command === 'inset' ? Insets.guide() : {}),
        ...(command === 'asset' ? ArtworkKit.guide() : {}),
        ...(command === 'resource' ? FigureResources.guide() : {}),
        ...(command === 'publication' ? Publication.guide() : {}),
        ...(command === 'equation' ? EquationArt.guide() : {}),
        ...(command === 'pictureFrame' ? PictureFrames.guide() : {}),
        ...(command === 'chemical' ? Chemistry.guide() : {}),
        ...(command === 'protein' ? ProteinArt.guide() : {}),
        ...(command === 'branch' ? BranchArrows.guide() : {}),
        ...(command === 'table' ? FigureTables.guide() : {}),
        ...(command === 'diagram' ? Diagrams.guide() : {}),
        ...(command === 'textStyle' ? TypeStyles.guide() : {}),
        ...(command === 'constraints' ? Constraints.guide() : {}),
        ...(command === 'typeset' ? TypeLayout.guide() : {}),
        ...(command === 'textPin' ? TextPins.guide() : {}),
        ...(command === 'textWrap' ? TextWrap.guide() : {}),
        ...(['route', 'connect'].includes(command)
          ? {
              route: {
                keys: Routes.names,
                modes: Routes.modes,
                tips: Routes.tips,
                anchors: Routes.anchors,
                units:
                  'Anchor points use fractions of object width and height. Node pairs are fractions along and perpendicular to the endpoint chord. Use route.waypoints for absolute artboard coordinates.',
              },
            }
          : {}),
        ...(examples[command] ? { example: { op: command, options: examples[command] } } : {}),
      }
    }
    return {
      commands: allCommands(),
      objectKinds: Object.keys(kinds),
      styles: styleFields.split(' '),
      usage:
        'Pass commands as {op,ids?,options?,as?}. Commands use the previous selection when ids are omitted. Save a selection with as, then refer to it in ids as @name. A bare ID targets an exact layer. Use select to start with all objects.',
    }
  }
  function browse({ library: scope = 'all', category, query = '', offset = 0, limit = 32, ids } = {}) {
    check(['all', 'bio', 'ml'].includes(scope), 'Choose bio, ml or all.')
    whole(offset, 0, 1000000, 'offset')
    whole(limit, 1, 100, 'limit')
    if (ids) check(Array.isArray(ids) && ids.length <= 100, 'Supply up to 100 icon IDs.')
    const categories = new Map()
    const words = String(query)
      .toLowerCase()
      .split(/[\s_-]+/g)
      .filter(Boolean)
    const result = []
    for (const entry of library) {
      const machine = entry.category === 'Machine learning'
      if (scope !== 'all' && machine !== (scope === 'ml')) continue
      const section = machine ? entry.mlTopic || 'Other' : entry.category
      if (ids && !ids.includes(entry.id)) continue
      const phrase = [entry.id, entry.label, entry.name, entry.category, section, entry.tags, entry.author]
        .join(' ')
        .toLowerCase()
      if (!words.every((w) => phrase.includes(w))) continue
      categories.set(section, (categories.get(section) || 0) + 1)
      if (category && category !== section) continue
      result.push(entry)
    }
    return {
      total: result.length,
      categories: Object.fromEntries([...categories].sort(([a], [b]) => a.localeCompare(b))),
      icons: result.slice(offset, offset + limit).map((a) => ({
        id: a.id,
        name: a.label || a.name,
        category: a.category,
        topic: a.mlTopic,
        ...(BioDesign.has(a.id) ? { adjustable: BioDesign.definition(a.id).family } : {}),
        width: a.w,
        height: a.h,
        author: a.author,
        license: a.license,
      })),
      ...(result.length > offset + limit ? { nextOffset: offset + limit } : {}),
    }
  }
  function frame(d, args, W, H, fit = true) {
    const intrinsicW = W || 100,
      intrinsicH = H || 100
    let [x, y, w, h] = fit
      ? ScienceData.placement(d, intrinsicW, intrinsicH)
      : [(d.w - intrinsicW) / 2, (d.h - intrinsicH) / 2, intrinsicW, intrinsicH]
    if (args.w != null || args.h != null) {
      w = args.w ?? (args.h * intrinsicW) / intrinsicH
      h = args.h ?? (args.w * intrinsicH) / intrinsicW
      x = (d.w - w) / 2
      y = (d.h - h) / 2
    }
    return { x: n(args.x ?? x), y: n(args.y ?? y), w: n(w, 0.001), h: n(h, 0.001) }
  }
  function put(d, kind, args, W, H, details = {}, fit = true) {
    const { x, y, w, h } = frame(d, args, W, H, fit)
    if (args.id != null)
      check(validId(args.id), 'Use a short identifier with letters, digits, dashes or underscores.')
    return engine.item(kind, x, y, w, h, {
      ...details,
      ...(args.id ? { id: args.id } : {}),
      ...(args.layerName ? { layerName: title(args.layerName) } : {}),
    })
  }
  function insertChart(d, chart, args = {}) {
    const clean = engine.chartData(chart)
    return put(d, 'chart', args, ...(clean.type === 'scientific' ? ScienceData.sizes(clean) : [600, 400]), {
      chart: clean,
    })
  }

  function insert(d, op, a) {
    if (op === 'add') {
      check(
        Array.isArray(a.objects) && a.objects.length && a.objects.length <= 1500,
        'Choose 1–1500 native objects.',
      )
      for (const x of a.objects) {
        check(object(x) && own(kinds, x.kind), 'Unknown object kind.')
        check(x.kind !== 'inset', 'Use the inset command to create a detail view.')
        only(x, 'id kind ' + common + ' ' + kinds[x.kind], x.kind)
        if (x.id !== undefined) check(validId(x.id), 'Choose a valid object id.')
      }
      return engine.validate({ ...d, things: a.objects }).things
    }
    if (op === 'graph') return [insertChart(d, a.chart, a)]
    if (op === 'template' || op === 'network') {
      const source =
        op === 'template'
          ? engine.fromTemplate(title(a.template), undefined, a.style)
          : engine.neuralDiagram(a.widths, a.color)
      const items = source.things,
        old = { x: 0, y: 0, w: source.w, h: source.h }
      const pos = frame(d, a, old.w, old.h)
      const scale = Math.min(pos.w / source.w, pos.h / source.h)
      geometry.transform(items, structuredClone(items), old, scale, 0, [
        pos.x + pos.w / 2,
        pos.y + pos.h / 2,
      ])
      if (a.group) {
        const group = uuid()
        LayerTree.wrap(items, { id: group })
      }
      return items
    }
    if (op === 'module') {
      const w = n(a.w ?? 210, 40),
        h = n(a.h ?? 90, 20)
      const x = n(a.x ?? (d.w - w) / 2),
        y = n(a.y ?? (d.h - h) / 2)
      return engine.moduleParts(
        title(a.label),
        a.subtitle ? title(a.subtitle) : '',
        whole(a.tone ?? 0, 0, 5),
        whole(a.depth ?? 1, 1, 12),
        w,
        h,
        x + w / 2,
        y + h / 2,
        a.style,
      )
    }
    const { x, y, w, h, id, layerName, ...fields } = a
    if (op === 'text') {
      const label = title(a.text, 4000),
        fs = n(a.fs ?? 24, 0.1, 5000),
        lines = label.split('\n')
      const width =
        w ?? (Math.max(...lines.map((s) => s.length)) * fs * 0.62 * n(a.glyphWidth ?? 100, 1, 10000)) / 100
      const height = h ?? fs * (1.36 + (lines.length - 1) * (a.leading ?? 1.25))
      return [
        put(
          d,
          'text',
          { ...a, w: width, h: height },
          width,
          height,
          { color: '#152744', align: 'start', fs, ...fields },
          false,
        ),
      ]
    }
    if (op === 'icon') {
      const entry = libraryIndex.get(a.key)
      check(entry, 'Unknown icon. Use browse_icons to find its key.')
      return [put(d, 'icon', a, 145, 145 * (entry.h / entry.w || 1), fields, false)]
    }
    if (op === 'brush' || op === 'dna') {
      const key = op === 'dna' ? 'unit_dna' : (a.key ?? 'unit_bilayer')
      const points = a.points ?? [
        [0, 0.5],
        [1, 0.5],
      ]
      return [
        put(
          d,
          'strand',
          a,
          400,
          72,
          {
            unit: 32,
            spacing: 1,
            offset: 0,
            points,
            ...fields,
            key,
            ...(op === 'dna' ? { duplex: engine.duplexData(a.duplex) } : {}),
          },
          false,
        ),
      ]
    }
    if (op === 'path') {
      check(a.w && a.h, 'Give the path width and height in local pixels.')
      return [put(d, 'path', a, a.w, a.h, { matrix: [1 / a.w, 0, 0, 1 / a.h, 0, 0], ...fields }, false)]
    }
    throw Error('Choose a supported insertion.')
  }
  function anchorPoint(box, anchor = [0.5, 0.5]) {
    check(Array.isArray(anchor) && anchor.length === 2, 'Anchor needs [x,y] fractions.')
    return [box.x + box.w * n(anchor[0], 0, 1), box.y + box.h * n(anchor[1], 0, 1)]
  }
  function transform(items, a) {
    const b = geometry.box(items)
    const [ax, ay] = anchorPoint(b, a.anchor)
    const scale = n(a.scale ?? 1, 0.0001, 5000, 'scale'),
      angle = n(a.angle ?? 0, -36000, 36000, 'angle')
    const dx = n(a.dx ?? 0),
      dy = n(a.dy ?? 0),
      r = (angle * Math.PI) / 180
    const x = (b.x + b.w / 2 - ax) * scale,
      y = (b.y + b.h / 2 - ay) * scale
    const center = [
      ax + dx + x * Math.cos(r) - y * Math.sin(r),
      ay + dy + x * Math.sin(r) + y * Math.cos(r),
    ]
    geometry.transform(items, structuredClone(items), b, scale, angle, center)
  }
  function resize(items, a) {
    const b = geometry.box(items)
    check(a.width != null || a.height != null, 'Set a width or height.')
    const w = n(a.width ?? b.w, 0),
      h = n(a.height ?? b.h, 0)
    if (a.proportional !== false) {
      const x = a.width != null && b.w ? w / b.w : Infinity
      const y = a.height != null && b.h ? h / b.h : Infinity
      return transform(items, { scale: Math.min(x, y), anchor: a.anchor })
    }
    const [ax, ay] = anchorPoint(b, a.anchor)
    const next = { x: ax - ((ax - b.x) * w) / (b.w || 1), y: ay - ((ay - b.y) * h) / (b.h || 1), w, h }
    geometry.stretch(items, structuredClone(items), b, next)
  }
  function mirror(items, axis) {
    check(['x', 'y'].includes(axis), 'Mirror on x or y.')
    const b = geometry.box(items),
      dim = axis === 'x' ? 'w' : 'h'
    for (const o of items) {
      o[axis] = 2 * b[axis] + b[dim] - o[dim] - o[axis]
      const attr = axis === 'x' ? 'flip' : 'flipY'
      o[attr] = !o[attr]
      o.rot = -o.rot
    }
  }
  function regions(d, items, a, key) {
    if (a.relative === 'key' || a.key != null) return geometry.bounds(key(a.key))
    if (object(a.relative)) {
      const { x, y, w, h } = a.relative
      return { x: n(x), y: n(y), w: n(w, 0), h: n(h, 0) }
    }
    const page = a.relative === 'page' || (!a.relative && geometry.units(items).length === 1)
    check(page || !a.relative || a.relative === 'selection', 'Use a page, selection, key or box.')
    return page ? { x: 0, y: 0, w: d.w, h: d.h } : geometry.box(items)
  }
  function grid(items, a) {
    const units = geometry.units(items),
      box = geometry.box(items)
    const cols = whole(a.cols ?? Math.ceil(Math.sqrt(units.length)), 1, 100, 'column count')
    const gx = n(a.gapX ?? 20),
      gy = n(a.gapY ?? gx)
    const ax = { start: 0, center: 0.5, end: 1 }[a.align ?? 'center']
    check(number(ax), 'Choose start, center or end.')
    const widths = [],
      heights = []
    for (const [i, u] of units.entries()) {
      const col = i % cols,
        row = Math.floor(i / cols)
      widths[col] = Math.max(u.w, widths[col] || 0)
      heights[row] = Math.max(u.h, heights[row] || 0)
    }
    const firstX = n(a.x ?? box.x)
    let x = firstX,
      y = n(a.y ?? box.y)
    for (const [i, u] of units.entries()) {
      const col = i % cols,
        row = Math.floor(i / cols)
      if (!col && row) {
        x = firstX
        y += heights[row - 1] + gy
      }
      for (const o of u.items) {
        o.x += x - u.x + ax * (widths[col] - u.w)
        o.y += y - u.y + ax * (heights[row] - u.h)
      }
      x += widths[col] + gx
    }
  }
  function panels(d, items, a) {
    const rows = whole(a.rows ?? 1, 1, 24, 'row count'),
      cols = whole(a.cols ?? 2, 1, 24, 'column count')
    const margin = n(a.margin ?? 30, 0),
      gap = n(a.gap ?? 24, 0),
      size = n(a.size ?? 25, 4, 500)
    const labels = a.labels ?? 'lower',
      ink = color(a.color ?? '#19243C')
    check(['upper', 'lower', 'numbers', 'none'].includes(labels), 'Choose a label style.')
    const width = (d.w - margin * 2 - gap * (cols - 1)) / cols,
      height = (d.h - margin * 2 - gap * (rows - 1)) / rows
    const inset = labels === 'none' ? 0 : size * 1.5
    check(width > 20 && height > inset + 18, 'Leave space inside each panel.')
    const units = a.fit ? geometry.units(items) : []
    check(units.length <= cols * rows, 'Add more panels or select fewer groups.')
    const frames = [],
      headings = []
    for (let i = 0; i < rows * cols; i++) {
      const x = margin + (i % cols) * (width + gap),
        y = margin + Math.floor(i / cols) * (height + gap)
      const unit = units[i]
      if (unit) {
        const scale = Math.min(
          (width - 18) / Math.max(1, unit.w),
          (height - inset - 18) / Math.max(1, unit.h),
        )
        geometry.transform(unit.items, structuredClone(unit.items), unit, scale, 0, [
          x + width / 2,
          y + (height + inset) / 2,
        ])
      }
      if (a.border)
        frames.push(
          engine.item('rect', x, y, width, height, {
            noFill: true,
            stroke: ink,
            weight: 1.75,
            layerName: 'Panel ' + (i + 1) + ' frame',
          }),
        )
      if (labels !== 'none') {
        const name = labels === 'numbers' ? String(i + 1) : Worksheets.column(i)
        const text = labels === 'lower' ? name.toLowerCase() : name
        headings.push(
          engine.item('text', x + 8, y + 3, size * 2.8, size * 1.36, {
            text,
            bold: true,
            align: 'start',
            color: ink,
            fs: size,
            layerName: 'Panel ' + text,
          }),
        )
      }
    }
    d.things.unshift(...frames)
    d.things.push(...headings)
    return frames.concat(headings)
  }
  function reorder(d, items, to, reference) {
    const picked = new Set(items),
      before = d.things,
      rest = before.filter((o) => !picked.has(o))
    if (to === 'front') d.things = rest.concat(items)
    else if (to === 'back') d.things = items.concat(rest)
    else if (to === 'forward' || to === 'backward') {
      const dir = to === 'forward' ? 1 : -1
      for (
        let i = dir === 1 ? before.length - 2 : 1;
        i >= 0 && i < before.length && i + dir >= 0 && i + dir < before.length;
        i -= dir
      ) {
        if (picked.has(before[i]) && !picked.has(before[i + dir]))
          [before[i], before[i + dir]] = [before[i + dir], before[i]]
      }
    } else {
      check(
        ['above', 'below'].includes(to) && rest.includes(reference),
        'Choose a layer outside the selection.',
      )
      rest.splice(rest.indexOf(reference) + Number(to === 'above'), 0, ...items)
      d.things = rest
    }
  }
  function duplicate(d, items, a) {
    const count = whole(a.count ?? 1, 1, 1500, 'copy count')
    check(items.length * count + d.things.length <= 1500, 'Reduce the number of copies.')
    const dx = n(a.dx ?? 24),
      dy = n(a.dy ?? 24),
      angle = n(a.angle ?? 0),
      scale = n(a.scale ?? 1, 0.001, 5000)
    const made = []
    for (let i = 1; i <= count; i++) {
      const ids = new Map(items.map((o) => [o.id, uuid()]))
      const copies = structuredClone(items)
      LayerTree.remap(copies, d.things)
      for (const o of copies) {
        o.id = ids.get(o.id)
        if (o.route?.branch) BranchArrows.remap(o, ids, true)
        for (const key of ['from', 'to']) if (ids.has(o[key])) o[key] = ids.get(o[key])
        if (o.chart?.imageResult && ids.has(o.chart.imageResult.image))
          o.chart.imageResult.image = ids.get(o.chart.imageResult.image)
      }
      Constraints.remap(copies, ids)
      Insets.remap(copies, ids)
      LayerClips.remap(copies, ids)
      Sequences.remap(copies, ids)
      Publication.remap(copies, ids)
      FigureLinks.remap(copies)
      transform(copies, { dx: dx * i, dy: dy * i, scale: scale ** i, angle: angle * i })
      d.things.push(...copies)
      made.push(...copies)
    }
    return made
  }

  function getFlags(o) {
    const flags = Array(o.text.length).fill((o.bold ? 1 : 0) | (o.italic ? 2 : 0) | (o.underline ? 4 : 0))
    for (const [a, b, v] of o.runs || []) flags.fill(v, a, b)
    return flags
  }
  function setFlags(o, flags) {
    const runs = []
    for (let i = 0; i < flags.length; i++) {
      if (runs.at(-1)?.[2] === flags[i]) runs.at(-1)[1] = i + 1
      else runs.push([i, i + 1, flags[i]])
    }
    for (const [k, v] of [
      ['bold', 1],
      ['italic', 2],
      ['underline', 4],
    ])
      o[k] = flags.every((f) => f & v)
    if (runs.length > 1 || flags[0] & 24) o.runs = runs
    else delete o.runs
  }
  function richText(o, a, replace) {
    check(o.kind === 'text', 'Select text frames.')
    if (!replace) return TypeLayout.range(o, a)
    if (o.typeset) return TypeLayout.replace(o, a)
    const flags = getFlags(o)
    const key = title(a.find, 4000),
      insert = a.replace ?? ''
    check(
      typeof insert === 'string' && insert.length <= 4000,
      'Use replacement text up to 4,000 characters.',
    )
    const phrase = a.caseSensitive ? o.text : o.text.toLowerCase(),
      needle = a.caseSensitive ? key : key.toLowerCase()
    const made = []
    let content = '',
      cursor = 0
    for (let i = phrase.indexOf(needle); i >= 0; i = phrase.indexOf(needle, cursor)) {
      content += o.text.slice(cursor, i) + insert
      check(content.length <= 4000, 'The replacement is too long.')
      made.push(...flags.slice(cursor, i), ...Array(insert.length).fill(flags[i]))
      cursor = i + needle.length
    }
    if (!cursor) return
    made.push(...flags.slice(cursor))
    o.text = title(content + o.text.slice(cursor), 4000)
    delete o.wraps
    setFlags(o, made)
  }
  function editFields(destination, fields, erase = [], allowed, where) {
    only(fields || {}, allowed, where)
    check(Array.isArray(erase) && erase.every((k) => allowed.includes(k)), 'Choose valid fields to clear.')
    for (const k of erase) delete destination[k]
    Object.assign(destination, structuredClone(fields || {}))
  }
  function applyFields(o, a, appearance = false, book) {
    const allowed = (common + ' ' + kinds[o.kind])
      .split(' ')
      .filter((k) => !appearance || styleFields.split(' ').includes(k))
    const values = a.values ?? {}
    if (o.kind === 'text') {
      if ('text' in values && values.text !== o.text) {
        if (o.typeset) TypeLayout.changeText(o, values.text, book)
        else delete o.runs
        delete o.wraps
      }
      if (['w', 'tracking', 'glyphWidth', 'fs', 'family'].some((k) => k in values)) delete o.wraps
      if (o.runs && ['bold', 'italic', 'underline'].some((k) => k in values)) richText(o, values, false)
    }
    if (o.kind === 'path' && ('d' in values || 'matrix' in values)) {
      delete o.parametric
      delete o.construction
    }
    if (o.kind === 'image' && ('src' in values || 'imageLab' in values)) {
      check(!o.imageLab, 'Use edit_image for an editable image so linked results stay in sync.')
      check(!('imageLab' in values), 'Use edit_image to create an image recipe.')
      if (values.src !== o.src) {
        delete o.metric
        delete o.scaleBar
      }
    }
    if (o.kind === 'chart' && 'chart' in values)
      check(
        !o.chart?.link && !o.chart?.imageResult && !o.chart?.composition,
        'Use chartStyle or detach before replacing a linked graph.',
      )
    for (const k of ['color', 'stroke', 'originalInk']) if (k in values) color(values[k])
    const ranges = {
      opacity: [0, 1],
      blur: [0, 100],
      skew: [-55, 55],
      weight: [0.1, 100],
      radius: [0, 5000],
      fs: [0.01, 5000],
      leading: [1, 2.5],
      tracking: [-0.1, 0.5],
      glyphWidth: [1, 10000],
      slant: [-89, 89],
      hue: [0, 360],
      bend: [-1, 1],
    }
    for (const [k, [lo, hi]] of Object.entries(ranges)) if (k in values) n(values[k], lo, hi, k)
    for (const k of [
      'bold',
      'italic',
      'underline',
      'hidden',
      'locked',
      'flip',
      'flipY',
      'dashed',
      'closed',
      'smooth',
      'noFill',
      'follow',
    ])
      if (k in values) check(typeof values[k] === 'boolean', k + ' must be true or false.')
    if ('group' in values) check(validId(values.group), 'Choose a valid group ID.')
    if ('tag' in values) whole(values.tag, 0, 7, 'layer tag')
    if ('group' in values || a.clear?.includes('group'))
      LayerTree.put(o, values.group ? [{ id: values.group }] : [])
    editFields(o, values, a.clear, allowed, 'layer')
    for (const k of ['locked', 'hidden'])
      if (k in values || a.clear?.includes(k)) LayerTree.flag(o, k, values[k] ?? false)
  }
  function recolor(o, a) {
    const from = color(a.from).toLowerCase(),
      to = color(a.to)
    const change = (v) => (typeof v === 'string' && v.toLowerCase() === from ? to : v)
    function paint(entry) {
      if (!entry) return
      for (const k of [
        'stroke',
        'fill',
        'end',
        'tint',
        'color',
        'first',
        'second',
        'ink',
        'background',
        'low',
        'high',
        'middle',
        'edge',
        'detail',
        'highlight',
        'border',
        'outline',
        'textColor',
        'gridColor',
      ])
        if (own(entry, k)) entry[k] = change(entry[k])
    }
    for (const entry of [
      o,
      o.gradient,
      o.shadow,
      o.duplex,
      o.typeset,
      ...(o.typeset?.marks || []).map((v) => v.style),
      o.ribbon,
      ...(o.ribbon?.tracks || []),
      ...(o.ribbon?.pins || []),
      ...Object.values(o.parts || {}),
      o.chart?.style,
      o.vector,
    ])
      paint(entry)
    for (const entry of [...(o.appearance?.paints || []), ...(o.appearance?.effects || [])]) {
      paint(entry)
      if (entry.light) entry.light = change(entry.light)
      for (const stop of entry.stops || []) stop[1] = change(stop[1])
      for (const node of entry.nodes || entry.sources || []) node.color = change(node.color)
      if (entry.source?.stroke) entry.source.stroke = change(entry.source.stroke)
    }
    for (const layer of [...(o.ribbon?.tracks || []), ...(o.ribbon?.pins || [])]) {
      for (const p of layer.contours || []) paint(p)
      for (const edit of layer.copies || []) {
        paint(edit)
        for (const p of edit.contours || []) paint(p)
      }
    }
    if (o.duplex?.bases) o.duplex.bases = o.duplex.bases.map(change)
    for (const range of o.duplex?.details || [])
      for (const k of StrandDetails.inks) if (range.values[k]) range.values[k] = change(range.values[k])
    for (const t of o.chart?.style?.tones || []) paint(t)
    for (const v of o.trace?.segments || []) v[0] = change(v[0])
    for (const p of o.vector?.paths || []) {
      paint(p)
      for (const g of [p.fillGradient, p.strokeGradient])
        for (const stop of g?.stops || []) stop[1] = change(stop[1])
    }
    for (const v of o.vector?.layers || [])
      if (Array.isArray(v)) v[0] = change(v[0])
      else paint(v)
  }
  function changeParts(o, a) {
    check((o.key || o.trace || o.vector) && !o.duplex && !o.ribbon, 'Choose a layered icon.')
    const current = structuredClone(o.parts || {})
    const edits = {}
    if (a.ranges != null) {
      check(Array.isArray(a.ranges) && a.ranges.length <= 100, 'Use up to 100 ranges.')
      let total = 0
      for (const spec of a.ranges) {
        only(spec, 'first last values', 'range')
        const first = whole(spec.first, 0, 99999),
          last = whole(spec.last, first, 99999)
        check(object(spec.values) && (total += last - first + 1) <= 12000, 'Use up to 12,000 part edits.')
        for (let i = first; i <= last; i++) edits[i] = { ...edits[i], ...spec.values }
      }
    }
    for (const [k, v] of Object.entries(a.edits || {})) edits[k] = { ...edits[k], ...v }
    const remove = a.reset ? Object.keys(current) : (a.remove ?? [])
    check(
      Array.isArray(remove) && object(edits),
      'Specify edits by part number or a list of parts to remove.',
    )
    const slot = (k) => check(/^(0|[1-9]\d{0,4})$/.test(k), 'Use nonnegative integer part numbers.')
    for (const i of remove) {
      slot(i)
      check(!current[i]?.locked, 'Unlock the part first.')
      delete current[i]
    }
    for (const [i, p] of Object.entries(edits)) {
      slot(i)
      only(
        p,
        'name fill stroke weight matrix hidden locked d tint strength shade saturation ramp angle end opacity dash clear',
        'part',
      )
      check(
        !current[i]?.locked || (Object.keys(p).length === 1 && p.locked === false),
        'Unlock the part first.',
      )
      const value = current[i] || {}
      if (p.clear) {
        check(Array.isArray(p.clear), 'List fields to clear.')
        for (const k of p.clear) delete value[k]
      }
      const { clear, ...patch } = p
      current[i] = { ...value, ...patch }
    }
    o.parts = current
  }
  function select(d, items, a) {
    const region = a.region
    let pick = items
    if (region) {
      const { x, y, w, h } = region
      const ids = geometry.marquee(
        items,
        a.intersect ? [n(x) + n(w, 0), n(y)] : [n(x), n(y)],
        a.intersect ? [x, y + n(h, 0)] : [x + n(w, 0), y + n(h, 0)],
      )
      pick = pick.filter((o) => ids.includes(o.id))
    }
    const result = pick.filter((o) => {
      if (a.group != null && !LayerTree.path(o).some((g) => g.id === a.group)) return false
      if (['kind', 'tag', 'layerName', 'key'].some((k) => a[k] != null && a[k] !== o[k])) return false
      for (const k of ['locked', 'hidden']) if (a[k] != null && !!o[k] !== a[k]) return false
      if (a.color != null && color(a.color).toLowerCase() !== o.color?.toLowerCase()) return false
      if (a.match) {
        const phrase = [
          ...LayerTree.path(o).map((g) => g.name),
          o.layerName,
          o.text,
          o.iconName,
          libraryIndex.get(o.key)?.name,
          o.chart?.title,
        ]
          .join(' ')
          .toLowerCase()
        if (!phrase.includes(title(a.match).toLowerCase())) return false
      }
      return true
    })
    if (!a.wholeGroups) return result
    const groups = new Set(result.map((o) => o.group).filter(Boolean))
    return d.things.filter((o) => groups.has(o.group) || result.includes(o))
  }
  function safeOptions(options) {
    const inspect = (x, depth) => {
      check(depth < 24, 'The command is nested too deeply.')
      if (object(x))
        for (const [k, v] of Object.entries(x)) {
          check(!['__proto__', 'prototype', 'constructor'].includes(k), 'Unsafe property name.')
          inspect(v, depth + 1)
        }
      if (Array.isArray(x)) for (const v of x) inspect(v, depth + 1)
    }
    inspect(options, 0)
  }
  function changeBranch(d, items, a, key, add) {
    const B = BranchArrows,
      action = a.action || 'insert'
    const target = (ref) => {
      if (ref == null) return null
      const t = key(ref)
      check(!Routes.line(t), 'Choose a non-line object as a branch endpoint.')
      return t.id
    }
    const pair = (v) => {
      check(Array.isArray(v) && v.length === 2, 'Use [x, y] coordinates for each arrow endpoint.')
      return v.map((t) => n(t))
    }
    let o,
      root = a.root,
      targets = a.targets
    if (action === 'insert') {
      const length = Math.min(300, d.w * 0.45, d.h * 0.7)
      const p = pair(a.start ?? [d.w / 2 - length / 2, d.h / 2]),
        q = pair(a.end ?? [d.w / 2 + length / 2, d.h / 2])
      check(Math.hypot(p[0] - q[0], p[1] - q[1]) >= 1, 'Draw a longer connector.')
      o = engine.line(...p, ...q, 'arrow', '#394661', 3)
      if (a.id != null) o.id = a.id
      o.layerName = 'Branching arrow'
      o.route = { round: 16, branch: B.validate({}) }
      if (items.length >= 3 && !targets && root === undefined && !a.arms && !a.start && !a.end) {
        root = items[0].id
        targets = items.slice(1).map((t) => t.id)
      }
    } else {
      check(
        items.length === 1 && Routes.line(items[0]) && !items[0].brush && !items[0].locked,
        'Select one unlocked line or arrow.',
      )
      o = items[0]
      if (action === 'convert') {
        check(!o.route?.branch, 'This arrow already has branches.')
        const { nodes, mode, ...rest } = o.route || {}
        const branch = B.validate({})
        if (o.to) branch.arms[1].target = o.to
        delete o.to
        o.route = { ...rest, branch }
      } else check(o.route?.branch, 'Choose a branching arrow.')
      if (action === 'detach') {
        B.detach(o)
        return [o]
      }
      if (action === 'release') return B.release(d, o, engine)
      if (action === 'distribute') {
        for (const v of o.route.branch.arms) if (!v.target) delete v.at
        return [o]
      }
      if (action === 'reverse') {
        const { start, end } = Routes.defaults(o)
        Object.assign(o.route, { start: end, end: start })
        return [o]
      }
      check(['convert', 'update', 'arm'].includes(action), 'Choose a branch action.')
      if (a.start || a.end) {
        const [p, q] = Routes.ends(o)
        Routes.endpoints(o, pair(a.start ?? p), pair(a.end ?? q))
      }
    }
    if (a.layerName != null) o.layerName = title(a.layerName)
    if (a.color != null) o.color = color(a.color)
    if (a.weight != null) o.weight = n(a.weight, 0.1, 100, 'stroke width')
    if (a.route != null) only(a.route, B.fields, 'branch route')
    if (root !== undefined) {
      if (root === null) delete o.from
      else o.from = target(root)
    }
    let f = o.route.branch
    const values = a.values || {}
    if (action === 'arm') {
      const j = whole(a.index, 0, f.arms.length - 1)
      check(object(values), 'Supply branch settings in values.')
      f.arms[j] = { ...f.arms[j], ...values }
    } else {
      check(object(values), 'Supply fork settings in values.')
      f = { ...f, ...values }
      if (a.count != null) f = B.count(f, a.count)
      if (a.arms != null) f.arms = a.arms
      if (targets != null) {
        check(Array.isArray(targets), 'Choose target IDs or null for a free outlet.')
        f = B.count(f, targets.length)
        f.arms = f.arms.map((v, i) => ({ ...v, target: targets[i] }))
      }
    }
    check(Array.isArray(f.arms) && f.arms.length >= 2 && f.arms.length <= 32, 'Use 2 to 32 branches.')
    f.arms = f.arms.map((v) => {
      check(object(v), 'Specify each arm as an object.')
      if (v.target == null) return v
      const id = target(v.target)
      check(id !== o.from, 'The trunk and an arm cannot use the same object.')
      return { ...v, target: id }
    })
    o.route = Routes.validate({ ...o.route, ...a.route, branch: f })
    return action === 'insert' ? add([o]) : [o]
  }
  function edit(source, commands, selection = [], paletteSource = engine.paletteSource, equations) {
    check(
      Array.isArray(commands) && commands.length && commands.length <= 500,
      'Use 1–500 editor commands.',
    )
    let d = structuredClone(engine.validate(source))
    let selected = selection.slice(),
      log = []
    const named = new Map()
    const resolve = (ids) => {
      check(Array.isArray(ids) && ids.length <= 1500, 'Select layers by ID.')
      const all = new Set()
      for (const id of ids) {
        check(typeof id === 'string', 'Use layer IDs or @names.')
        if (id.startsWith('@')) {
          const values = named.get(id.slice(1))
          check(values, 'Unknown selection ' + id)
          for (const v of values) all.add(v)
        } else all.add(id)
      }
      const items = d.things.filter((o) => all.has(o.id))
      check(items.length === all.size, 'At least one selected layer does not exist.')
      return items
    }
    function key(ref) {
      const items = resolve([ref])
      check(items.length === 1, 'Choose one reference layer.')
      return items[0]
    }
    function add(items) {
      PlaneStudio.place(d, items)
      const ids = new Set(d.things.map((o) => o.id))
      for (const o of items) {
        check(o && validId(o.id) && !ids.has(o.id), 'Each layer needs a unique valid ID.')
        ids.add(o.id)
        d.things.push(o)
      }
      return items
    }
    let masterId
    let threadId
    let pastedSheet
    function perform({ op, ids, options: a = {} }) {
      check(own(help, op), 'Unknown editor command.')
      only(a, help[op][0], 'command')
      safeOptions(a)
      masterId = null
      threadId = null
      pastedSheet = null
      if (op === 'asset') return ArtworkKit.place(engine, d, a)
      if (op === 'resource') {
        check(!a.placements || !ids?.length, 'Choose active page IDs or cross-page placements.')
        return FigureResources.edit(engine,d,a,a.placements ? [] : resolve(ids??selected).map(o=>o.id),libraryIndex)
      }
      if (op === 'publication') return Publication.edit(d,a,resolve(ids??selected),engine,put)
      if (op === 'equation') {
        const action = a.action || 'new'
        check(['new','replace','curves'].includes(action),'Choose an equation action.')
        const items = action === 'new' ? [] : resolve(ids ?? selected)
        if (action !== 'new') check(items.length && items.every(o => o.equation && !o.locked), 'Choose unlocked equations.')
        if (action === 'curves') {
          for(const o of items) EquationArt.curves(o)
          return items
        }
        const data = equations?.get(a)
        check(data,'Enter TeX with the local equation editor.')
        const v = EquationArt.validate(data)
        check(JSON.stringify(EquationArt.job(a)) === JSON.stringify(EquationArt.job(v)), 'Check the equation preview again.')
        const before = items[0]
        const size = a.size ?? (before ? EquationArt.size(before) : 28)
        const [width,height] = EquationArt.dimensions(v,size)
        const ink = color(a.color ?? before?.color ?? '#27324c')
        const rot = n(a.rot ?? before?.rot ?? 0)
        if(action === 'new') return add([put(d,'equation',a,width,height,{equation:v, color:ink, rot},false)])
        check(items.length === 1,'Select one equation to revise.')
        const box=frame(d,a,width,height,false)
        Object.assign(before,{
          w:box.w,h:box.h,x:a.x ?? before.x+(before.w-box.w)/2,
          y:a.y ?? before.y+(before.h-box.h)/2,
          equation:v,color:ink,rot,
        })
        if(a.layerName!=null)before.layerName=title(a.layerName)
        return items
      }
      if (op === 'pictureFrame') {
        const creating = a.action === 'new'
        const items = creating ? [put(d, 'rect', a, 340, 230, {noFill:true})] : resolve(ids ?? selected)
        check(items.length > 0, 'Choose a photo, icon or frame first.')
        only(a.values || {}, PictureFrames.fields, 'picture frame')
        check(!(a.key && a.source), 'Choose one picture source.')
        check(!a.key || libraryIndex.has(a.key), 'Choose a library icon.')
        const source = a.key ? {kind:'icon', key:a.key} : a.source ? key(a.source) : null
        check(!source || creating || a.action === 'replace', 'Use replace to change the frame content.')
        check(!source || !items.includes(source), 'Choose a different source layer.')
        const options = {...a, source, action:creating && source ? 'replace' : a.action}
        for (const o of items) PictureFrames.apply(d,o,options,libraryIndex)
        return creating ? add(items) : items
      }
      if (op === 'paste') {
        const {
          text,
          delimiter,
          decimal,
          header,
          mode = 'worksheet',
          name,
          sheet = uuid(),
          theme,
          ...box
        } = a
        check(['worksheet', 'table'].includes(mode), 'Choose worksheet or table.')
        check(validId(sheet) && !d.sheets?.some((t) => t.id === sheet), 'Choose an unused worksheet ID.')
        const v = PasteData.read({ text, delimiter, decimal, header, name })
        d.sheets ??= []
        d.sheets.push(Worksheets.asSheet(v.table, v.table.name, sheet, { origin: 'Pasted data' }))
        pastedSheet = sheet
        if (mode === 'worksheet') return null
        check(
          v.canPlace,
          'This table is too large for the page. Paste it as a worksheet and place a smaller range.',
        )
        const table = FigureTables.create(
          d,
          {
            sheet,
            range: [v.header ? 0 : 1, 0, v.table.rows.length, v.table.headers.length - 1],
            values: {
              stub: v.profile.fields[0].kind === 'text' ? 1 : 0,
              ...(theme != null ? { theme } : {}),
            },
          },
          libraryIndex,
        )
        return add([put(d, 'table', box, ...FigureTables.dimensions(table), { table })])
      }
      if (op === 'chemical') {
        const action = a.action || 'insert'
        if (action === 'insert') {
          const chemical = Chemistry.normalize(a.chemical)
          if (a.style) chemical.style = Chemistry.settings(a.style)
          const art = Chemistry.draw(chemical)
          const size = Math.min(1.6, (d.w*.62)/art.w, (d.h*.62)/art.h)
          return add([put(d, 'image', a, art.w*size, art.h*size, {
            chemical, iconName: title(a.name || 'Chemical structure'),
          })])
        }
        const items = resolve(ids ?? selected)
        check(action === 'update' && items.length === 1 && !items[0].locked && items[0].chemical,
          'Choose one unlocked chemical structure to update.')
        const o = items[0]
        const chemical = Chemistry.normalize(a.chemical || o.chemical)
        if (a.style) chemical.style = Chemistry.settings(a.style)
        const box = Chemistry.resize(o, chemical)
        Object.assign(o, box, {chemical})
        if (a.name) {
          if (o.layerName === o.iconName) o.layerName = title(a.name)
          o.iconName = title(a.name)
        }
        return items
      }
      if (op === 'protein') {
        const action = a.action || 'insert'
        if(a.index != null) check(['updateLabel', 'removeLabel'].includes(action), 'Specify an index only to edit or remove a label.')
        if (a.retain != null) check(typeof a.retain === 'boolean', 'Choose whether to retain a 3D drawing.')
        if (action === 'insert') {
          let art = a.drawing
          if (art != null) {
            check(a.text == null && a.pdbCode == null && a.include == null && a.model == null && a.models == null && a.components == null, 'Choose one protein source.')
          } else {
            const info =
              a.text == null && a.pdbCode
                ? ProteinArt.bundled(a.pdbCode, a.model, a.models)
                : ProteinArt.parse(a.text, a.model, a.models)
            art = ProteinArt.sketch(info, a.include, a.components)
          }
          const trace = ProteinArt.project(art, a.values, a.retain !== false)
          if (a.pdbCode != null) check(ProteinArt.validCode(a.pdbCode), 'Check the PDB accession.')
          const iconName = title(a.name || (a.pdbCode ? 'PDB ' + a.pdbCode : 'Protein illustration'))
          const side = Math.min(300, d.w * 0.56, d.h * 0.56)
          return add([
            put(d, 'image', a, side, side, {
              trace,
              iconName,
              ...(a.pdbCode ? { pdbCode: a.pdbCode.toUpperCase() } : {}),
            }),
          ])
        }
        const items = resolve(ids ?? selected)
        const code = items.length === 1 && ProteinArt.fromIcon(items[0])
        if (code && (action === 'update' || action === 'replaceMap')) {
          const icon = items[0]
          check(!icon.locked, 'Unlock this protein icon first.')
          check(
            (!icon.parts && !icon.partSets) || a.resetParts === true,
            'Set resetParts to replace individual path edits.',
          )
          const art = ProteinArt.sketch(ProteinArt.bundled(code, a.model, a.models), a.include, a.components)
          if (action === 'replaceMap') art.density = ProteinArt.maps.read(a.map)
          icon.kind = 'image'
          icon.pdbCode = code
          icon.iconName = title(a.name || library.find((row) => row.id === icon.key)?.name || 'PDB ' + code)
          icon.trace = ProteinArt.project(art, a.values, a.retain !== false)
          for (const k of ['key', 'parts', 'partSets', 'artFrame', 'inkMap', 'illustration']) delete icon[k]
          return items
        }
        check(
          items.length === 1 && !items[0].locked && items[0].trace?.drawing,
          'Select one unlocked editable protein drawing.',
        )
        const o = items[0]
        if (action === 'fix') {
          o.trace = ProteinArt.fixed(o.trace)
          return items
        }
        const labelEdit = ProteinArt.labels.actions.includes(action)
        if (labelEdit) check(a.model == null && a.models == null && a.retain == null, 'Edit labels without replacing models or removing the editable view.')
        check(labelEdit || (action === 'update' && (object(a.values) || (a.values == null && (a.model != null || a.models != null)))) || ['removeMap', 'replaceMap', 'modelInk'].includes(action), 'Use update with view settings or a model number, removeMap or fix.')
        check(
          (!o.parts && !o.partSets) || a.resetParts === true,
          'Reprojection changes individual paths. Use resetParts to discard per-path edits.',
        )
        const tint = action === 'modelInk'
        if (tint) check(a.models == null, 'Change a model line without replacing the set.')
        const result = ProteinArt.models.change(o.trace.drawing, o.trace.view, tint ? undefined : a.model, a.models)
        const drawing = result.drawing
        const values = labelEdit
          ? { ...result.view, labels: ProteinArt.labels.change(result.view, drawing, a) }
          : tint ? { ...result.view, compare: ProteinArt.models.tint(o.trace, a.model, a.values) } : { ...result.view, ...a.values }
        if (object(a.values?.compare)) values.compare = { ...result.view.compare, ...a.values.compare }
        if (action === 'replaceMap') {
          drawing.density = ProteinArt.maps.read(a.map)
          if (a.values?.density === undefined) delete values.density
        } else if (action === 'removeMap') {
          check(drawing.density, 'This illustration has no attached map.')
          delete drawing.density
          delete values.density
        } else if (object(a.values?.density)) {
          values.density = { ...o.trace.view.density, ...a.values.density }
        }
        o.trace = ProteinArt.project(drawing, values, a.retain !== false)
        delete o.src
        delete o.parts
        delete o.partSets
        delete o.artFrame
        delete o.inkMap
        if (a.name) o.iconName = title(a.name)
        return items
      }
      if (op === 'branch') {
        const insert = !a.action || a.action === 'insert'
        const items = insert ? (ids ?? selected).flatMap((ref) => resolve([ref])) : resolve(ids ?? selected)
        return changeBranch(d, items, a, key, add)
      }
      if (op === 'storyboard') {
        const refs = ids ?? selected
        const layers = a.order === 'selection'
          ? Array.from(new Set(refs.flatMap((id)=>resolve([id]))))
          : resolve(refs)
        const options = { ...a }
        if (a.guide != null) options.guide = key(a.guide).id
        if (a.track?.guide != null) options.track = { ...a.track, guide: key(a.track.guide).id }
        if (a.turntable!=null) {
          check(object(a.turntable),'Use a 3D turntable settings object.')
          options.turntable={...a.turntable}
          for(const k of ['objects','captions'])
            if(Array.isArray(a.turntable[k]))options.turntable[k]=a.turntable[k].map((id)=>key(id).id)
        }
        if (a.movie) {
          options.movie = { ...a.movie }
          for (const k of ['images','graphs','captions'])
            if (Array.isArray(a.movie[k])) options.movie[k] = a.movie[k].map((id)=>key(id).id)
        }
        return Storyboard.edit(d,layers,options)
      }
      if (op === 'plane') return PlaneStudio.edit(d, resolve(ids ?? selected), a)
      if (op === 'ink') {
        if (a.action === 'draw' || (!a.action && a.points)) {
          const made=add([InkStudio.draw(a)])
          if(a.symmetry!=null)Symmetry.create(d,made,a.symmetry,a.linked)
          return made
        }
        return InkStudio.edit(d, resolve(ids ?? selected), a)
      }
      if (op === 'review') {
        if (a.layer) a = { ...a, layer: key(a.layer).id }
        threadId = Review.edit(d, a, geometry)
        return null
      }
      if (op === 'textPin') {
        if (a.frame) a = { ...a, frame: key(a.frame).id }
        return TextPins.edit(d, resolve(ids ?? selected), a)
      }
      if (op === 'textWrap') {
        if (a.from) a = { ...a, from: key(a.from).id }
        if (a.targets != null) {
          check(Array.isArray(a.targets), 'Use a list of frame IDs.')
          a = { ...a, targets: a.targets.map((v) => key(v).id) }
        }
        return TextWrap.edit(d, resolve(ids ?? selected), a)
      }
      if (op === 'story') return TypeLayout.story(d, a.frames ? [] : resolve(ids ?? selected), a)
      if (op === 'symbol') return FigureLinks.symbol(d, a, resolve(ids ?? selected), geometry)
      if (op === 'partSet') {
        const layers = resolve(ids ?? selected)
        if (a.action === 'combine' || a.action === 'expand') return VectorArtwork.edit(d, layers, a, uuid)
        check(layers.length && layers.length <= 120, 'Choose 1–120 editable icons.')
        const source =
          paletteSource || (typeof partSource === 'function' ? (key) => partSource({ key }) : null)
        const copies = layers.map((o) => PartSets.edit(o, a, source, changeParts, uuid())).filter(Boolean)
        if (!copies.length) return layers
        check(d.things.length + copies.length <= 1500, 'Keep up to 1,500 layers per page.')
        d.things.push(...copies)
        return copies
      }
      if (op === 'iconColors')
        return IconTones.edit(
          resolve(ids ?? selected),
          a,
          paletteSource || (typeof partSource === 'function' ? (key) => partSource({ key }) : null),
        )
      if (op === 'palette')
        return ColorStyle.edit(
          d,
          a,
          resolve(ids ?? selected),
          paletteSource || (typeof partSource === 'function' ? (key) => partSource({ key }) : null),
        )
      if (op === 'swatch') return FigureLinks.swatch(d, a, resolve(ids ?? selected))
      if (op === 'master') {
        masterId = MasterPages.act(d, a, resolve(ids ?? selected))
        return null
      }
      if (op === 'dataField') {
        const targets = DataFields.bind(resolve(ids ?? selected), a)
        engine.refreshFields(d, new Set(targets.map((o) => o.id)))
        return targets
      }
      if (op === 'mergeRecords') {
        const result = engine.mergeRecords(d, resolve(ids ?? []), a)
        d = result.doc
        return []
      }
      if (op === 'artboard') {
        const result = Artboards.edit(
          d,
          a,
          resolve(ids ?? selected).map((o) => o.id),
          geometry,
        )
        d = result.doc
        if (['setup', 'rename', 'reorder'].includes(a.action)) return null
        return resolve(result.selection)
      }
      if (op === 'slice') {
        Artboards.slice(d, a, resolve(ids ?? selected), geometry)
        return null
      }
      if (op === 'canvas') {
        if (d.artboards || d.slices) {
          const { name, ...size } = a
          if (name != null) d.name = title(name, 100)
          d = Artboards.edit(d, { ...size, action: 'setup' }, [], geometry).doc
          return null
        }
        if (a.name != null) d.name = title(a.name, 100)
        const previous = Constraints.capture(d)
        const prior = { x: 0, y: 0, w: d.w, h: d.h }
        if (a.width != null) d.w = n(a.width, 200, 5000, 'width')
        if (a.height != null) d.h = n(a.height, 200, 5000, 'height')
        if (a.scale) {
          check(!d.things.some((o) => o.locked), 'Unlock layers to resize all artwork.')
          const z = Math.min(d.w / prior.w, d.h / prior.h)
          geometry.transform(d.things, structuredClone(d.things), prior, z, 0, [d.w / 2, d.h / 2])
        }
        if (previous && (prior.w !== d.w || prior.h !== d.h)) Constraints.page(previous, d, a)
        return null
      }
      if (op === 'illustration' && (!a.action || a.action === 'insert'))
        return add([BioDesign.create(d, a, put)])
      if(op==='patternBrush' && (!a.action || a.action==='insert')){
        const sources=a.sources?resolve(a.sources):a.key==null?resolve(ids??selected):null
        return add([BrushPattern.create(d,a,libraryIndex,put,sources,a.from?key(a.from):null)])
      }
      if (op === 'bioBrush' && (!a.action || a.action === 'insert'))
        return add([BioBrush.create(d, a, put, a.from ? key(a.from) : null)])
      if (op === 'shape' && (!a.action || a.action === 'insert')) return add([Parametric.insert(d, a, put)])
      if (op === 'dimension') return add(Drafting.dimensions(d, a, geometry, engine))
      if (op === 'drafting') {
        const { clear, ...opts } = a
        if (clear) delete d.drafting
        if (!clear || Object.keys(opts).length) d.drafting = Drafting.settings({ ...d.drafting, ...opts })
        return null
      }
      if (op === 'guides') {
        if (a.clear) delete d.guides
        else {
          const g = engine.guideData({ ...d.guides, ...a })
          check(
            Drafting.panels({ ...d, guides: g }).every((x) => x.step >= 1),
            'Reduce the margins, gutters or number of panels.',
          )
          check(
            g.x.every((x) => x <= d.w) && g.y.every((y) => y <= d.h),
            'Keep guide positions on this page.',
          )
          d.guides = g
        }
        return null
      }
      if (
        ['add', 'text', 'icon', 'path', 'brush', 'dna', 'graph', 'network', 'module', 'template'].includes(
          op,
        )
      )
        return add(insert(d, op, a))
      if (op === 'connect') {
        const from = key(a.from),
          to = key(a.to),
          kind = a.kind || 'arrow'
        check(
          ['line', 'arrow', 'leader'].includes(kind) &&
            from !== to &&
            !Routes.line(from) &&
            !Routes.line(to),
          'Connect two distinct objects with an arrow, leader or line.',
        )
        const connector = engine.line(
          0,
          0,
          1,
          1,
          kind,
          a.color ? color(a.color) : '#364566',
          n(a.weight ?? 2.5, 0.1, 100),
        )
        if (a.id != null) connector.id = a.id
        check(!a.tip || ['bar', 'double', 'open'].includes(a.tip), 'Check the connector tip.')
        if (a.bend != null) connector.bend = n(a.bend, -1, 1)
        if (a.tip) connector.tip = a.tip
        if (a.layerName) connector.layerName = title(a.layerName)
        if (a.dashed) connector.dashed = true
        if (a.route) connector.route = Routes.validate(a.route)
        connector.from = from.id
        connector.to = to.id
        return add([connector])
      }
      const items = op === 'select' && (!ids || !ids.length) ? d.things : resolve(ids ?? selected)
      if (op === 'select') return select(d, items, a)
      if (op === 'textStyle') return TypeStyles.edit(d, items, a)
      if (op === 'seriesGraph') {
        if (!a.action || a.action === 'insert') {
          const chart = SeriesGraph.action(d, null, a)
          const [w, h] = ScienceData.sizes(chart)
          return add([put(d, 'chart', a, w, h, { chart, rot: n(a.rot ?? 0) })])
        }
        check(
          items.length === 1 && items[0].chart?.plot && !items[0].locked,
          'Choose an unlocked scientific plot.',
        )
        const o = items[0]
        o.chart = SeriesGraph.action(d, o.chart, a)
        delete o.seriesError
        return items
      }
      if (op === 'table') {
        const action = a.action || 'insert'
        if (action === 'insert') {
          const table = FigureTables.create(d, a, libraryIndex)
          const [width, height] = FigureTables.dimensions(table)
          return add([put(d, 'table', a, width, height, { table, rot: n(a.rot ?? 0) })])
        }
        check(items.length === 1 && items[0].table && !items[0].locked, 'Select one unlocked table.')
        const o = items[0]
        if (action === 'release') return FigureTables.release(d, o, libraryIndex)
        const [width, height] = FigureTables.dimensions(o.table)
        o.table = FigureTables.edit(d, o.table, a, libraryIndex)
        if (a.fit) {
          const [w, h] = FigureTables.dimensions(o.table)
          o.w *= w / width
          o.h *= h / height
        }
        for (const k of ['x', 'y', 'rot', 'w', 'h'])
          if (a[k] != null) o[k] = n(a[k], ['w', 'h'].includes(k) ? 0.01 : -50000)
        if (a.layerName != null) o.layerName = title(a.layerName)
        return items
      }
      if (op === 'diagram') {
        const action = a.action || 'insert'
        if (action === 'insert') {
          const diagram = Diagrams.create(a, libraryIndex)
          const [width, height] = Diagrams.dimensions(diagram)
          return add([put(d, 'diagram', a, width, height, { diagram, rot: n(a.rot ?? 0) })])
        }
        check(items.length === 1 && items[0].diagram && !items[0].locked, 'Select one unlocked diagram.')
        const o = items[0]
        if (action === 'release') return Diagrams.release(d, o, libraryIndex)
        o.diagram = Diagrams.edit(o.diagram, a, libraryIndex)
        for (const k of ['x', 'y', 'rot', 'w', 'h'])
          if (a[k] != null) o[k] = n(a[k], ['w', 'h'].includes(k) ? 0.01 : -50000)
        if (a.layerName != null) o.layerName = title(a.layerName)
        return items
      }
      if (op === 'inset') {
        const action = a.action || 'create'
        only(a.values || {}, Insets.fields, 'inset')
        if (a.values?.bar != null) only(a.values.bar, Object.keys(ScaleMarks.defaults), 'inset scale bar')
        let o
        if (action === 'create') {
          o = Insets.create(d, items, a, a.id ?? uuid())
          add([o])
        } else {
          check(items.length === 1 && items[0].inset, 'Select one inset.')
          o = items[0]
          if (action === 'source') {
            check(o.inset.ids, 'This detail has been detached.')
            return resolve(o.inset.ids)
          }
          check(!o.locked, 'Unlock the inset before editing it.')
          check(['update', 'link', 'detach', 'fit'].includes(action), 'Choose an inset action.')
          if (action === 'detach') Insets.detach(o, d.things)
          const ids = action === 'link' ? resolve(a.sources).map((q) => q.id) : undefined
          Insets.update(o, d.things, a.values, ids)
          for (const k of ['x', 'y', 'w', 'h', 'rot']) if (a[k] != null) o[k] = n(a[k])
          if (a.layerName) o.layerName = title(a.layerName)
          if (action === 'fit') {
            const b = Insets.plan(o, d.things).b
            o.h = (o.w * b.h * o.inset.region[3]) / (b.w * o.inset.region[2])
          }
        }
        Insets.checkPage(d.things)
        const warning = Insets.plan(o, d.things).warning
        if (warning && (a.values?.bar || action === 'link')) throw Error(warning)
        return [o]
      }
      if (op === 'flood') return VectorFlood.apply(d, items, a, key)
      if(op==='symmetry'){
        const {linked,...options}=a
        Symmetry.create(d,items,options,linked)
        return items
      }
      if (op === 'sequence') {
        if ((!a.action || a.action === 'create') && Array.isArray(ids) && !a.stops)
          a = { ...a, stops: ids.flatMap((id) => resolve([id]).map((o) => o.id)) }
        return Sequences.apply(d, items, a, (ref) => key(ref).id)
      }
      if (op === 'clip') {
        if (a.source != null) a = { ...a, source: key(a.source).id }
        if (a.action === 'set' && Array.isArray(a.clips))
          a = { ...a, clips: a.clips.map((m) => ({ ...m, source: key(m.source).id })) }
        return LayerClips.apply(d, items, a)
      }
      if (op === 'layers') return LayerTree.edit(d, items, a)
      if (op === 'ungroup' && a.id != null) return LayerTree.dissolve(d, items, a)
      if (op === 'panels') {
        if (a.fit) check(!items.some((o) => o.locked), 'Unlock the selected objects first.')
        return panels(d, items, a)
      }
      check(items.length, 'Select at least one layer.')
      if (!['lock', 'hide', 'duplicate'].includes(op))
        check(!items.some((o) => o.locked), 'Unlock the selected layers first.')
      if (op === 'shape') {
        check(['update', 'convert'].includes(a.action), 'Choose a shape action.')
        return items.map((o) => Parametric.revise(o, a))
      }
      if (op === 'scaleBar') {
        for (const o of items) ScaleMarks.apply(o, a)
        return items
      }
      if (op === 'constraints')
        return Constraints.assign(d, items, a.frame != null ? { ...a, frame: key(a.frame).id } : a)
      if (op === 'snap') return Drafting.apply(d, items, a, geometry)
      if (op === 'typeset') return TypeLayout.apply(d, items, a, a.from ? key(a.from) : null)
      if (op === 'illustration') {
        if (a.action === 'release') {
          check(items.length === 1, 'Select one adjustable illustration.')
          return BioDesign.release(d, items[0])
        }
        return items.map((o) => BioDesign.update(o, a))
      }
      if(op==='patternBrush')return BrushPattern.apply(d,items,a,libraryIndex,a.sources?resolve(a.sources):null)
      if (op === 'brushEdit') return BrushPath.apply(d,items,a,libraryIndex)
      if (op === 'bioBrush') return BioBrush.apply(d, items, a)
      if (op === 'matchGraphs') {
        const ordered = (ids ?? selected).flatMap(ref => resolve([ref]))
        return PlotGroups.apply(d, ordered, a.reference == null ? a : {...a, reference:key(a.reference).id})
      }
      if (op === 'releaseChart') return ChartLayers.apply(d, items, a)
      if (op === 'curve') return PathStudio.edit(d, items, a)
      if (op === 'appearance') {
        const source = ['shapeMask', 'sample'].includes(a.action) ? key(a.from) : null
        if (a.hideSource) check(source && !source.locked, 'Choose an unlocked mask layer.')
        const targets = items.filter((o) => o !== source)
        check(targets.length, 'Choose the objects to style.')
        for (const target of targets) Appearance.edit(target, a, source)
        if (a.hideSource) source.hidden = true
        return targets
      }
      if (op === 'route') {
        if (a.values != null) only(a.values, Routes.names, 'connector')
        for (const o of items) {
          check(Routes.line(o) && !o.brush, 'Choose ordinary lines, leaders or arrows.')
          if (a.clear) {
            delete o.route
            if (!o.from || !o.to) {
              delete o.from
              delete o.to
            }
            continue
          }
          check(!o.route?.branch || (!a.waypoints && !a.to),'Use branch to move a fork or change its targets.')
          o.route = Routes.validate({ ...o.route, ...a.values })
          for (const k of ['from', 'to'])
            if (Object.hasOwn(a, k)) {
              if (a[k] == null) delete o[k]
              else {
                const anchor = key(a[k])
                check(!Routes.line(anchor), 'Connect a shape, icon, image, graph or text.')
                o[k] = anchor.id
              }
            }
          check(!o.from || o.from !== o.to, 'Choose two different targets.')
          if (a.waypoints != null) {
            check(Array.isArray(a.waypoints) && a.waypoints.length <= 64, 'Use up to 64 waypoint pairs.')
            geometry.connect(d.things)
            const [start, end] = Routes.ends(o)
            o.route.mode = o.route.mode === 'smooth' ? 'smooth' : 'nodes'
            o.route.nodes = a.waypoints.map((p) => {
              check(Array.isArray(p) && p.length === 2, 'Use [x, y] waypoint pairs.')
              return Routes.along(start, end, [n(p[0]), n(p[1])])
            })
          }
        }
        return items
      }
      if (op === 'lock' || op === 'hide') {
        if (a.value != null) check(typeof a.value === 'boolean', 'Choose true or false.')
        for (const o of items) LayerTree.flag(o, op === 'lock' ? 'locked' : 'hidden', a.value ?? true)
      } else if (op === 'move') {
        const bounds = geometry.box(items)
        const x = a.x != null ? n(a.x) - bounds.x : n(a.dx ?? 0),
          y = a.y != null ? n(a.y) - bounds.y : n(a.dy ?? 0)
        const moving = items.map(o=>o.id)
        const views = new Map()
        for (const o of items) {
          if (o.textPin) TextPins.move(d, o, o, x, y, moving, views)
          o.x += x
          o.y += y
        }
      } else if (['resize', 'flip', 'transform'].includes(op)) {
        const batches = a.each ? items.map((o) => [o]) : [items]
        for (const batch of batches) {
          if (op === 'flip') mirror(batch, a.axis ?? 'x')
          else if (op === 'resize') resize(batch, a)
          else transform(batch, a)
        }
      } else if (op === 'matchSize') {
        const ref = key(a.key),
          mode = a.dimension ?? 'both'
        check(['width', 'height', 'both'].includes(mode), 'Choose width, height or both.')
        for (const o of items) {
          if (o === ref) continue
          if (mode === 'both' || a.proportional === false) {
            if (mode !== 'height') {
              o.x += (o.w - ref.w) / 2
              o.w = ref.w
            }
            if (mode !== 'width') {
              o.y += (o.h - ref.h) / 2
              o.h = ref.h
            }
          } else transform([o], { scale: mode === 'width' ? ref.w / o.w : ref.h / o.h })
        }
      } else if (op === 'align') {
        const edges = ['left', 'center', 'right', 'top', 'middle', 'bottom'],
          i = edges.indexOf(a.edge)
        check(i >= 0, 'Choose an alignment edge.')
        geometry.arrange(items, i < 3 ? 'x' : 'y', (i % 3) * 0.5, regions(d, items, a, key))
      } else if (op === 'distribute') {
        const axis = a.axis ?? 'x',
          dim = axis === 'x' ? 'w' : 'h'
        const units = geometry.units(items).sort((a, b) => a[axis] - b[axis])
        check(
          ['x', 'y'].includes(axis) && units.length > 1,
          'Choose at least two groups and an x or y axis.',
        )
        const page = regions(d, items, a, key)
        if (a.centers) {
          const start = page[axis] + units[0][dim] / 2,
            end = page[axis] + page[dim] - units.at(-1)[dim] / 2
          units.forEach((g, i) => {
            for (const o of g.items)
              o[axis] += start + ((end - start) * i) / (units.length - 1) - g[axis] - g[dim] / 2
          })
        } else geometry.arrange(items, axis, a.gap == null ? 'space' : 'gap', page, n(a.gap ?? 0))
      } else if (op === 'arrangeGrid') grid(items, a)
      else if (op === 'group') return LayerTree.make(d, items, a)
      else if (op === 'ungroup') return LayerTree.dissolve(d, items, a)
      else if (op === 'order') reorder(d, items, a.to, a.key ? key(a.key) : null)
      else if (op === 'duplicate') {
        const copies = duplicate(d, items, a)
        return a.keepSelection ? items.concat(copies) : copies
      } else if (op === 'delete') {
        const exclude = new Set(items)
        d.things = d.things.filter((o) => !exclude.has(o))
        return []
      } else if (op === 'blockStyle') {
        const boxes = items.filter((o) => o.kind === 'rect')
        check(boxes.length, 'Choose ML blocks.')
        engine.styleBlocks(boxes, d.things, a)
      } else if (op === 'copyStyle') {
        const sample = key(a.from)
        const allowed = styleFields.split(' ')
        const fields = a.fields || allowed
        check(
          Array.isArray(fields) && fields.every((k) => allowed.includes(k)),
          'Choose appearance fields.',
        )
        for (const o of items) {
          const keys = (common + ' ' + kinds[o.kind]).split(' ')
          const values = Object.fromEntries(
            fields.filter((k) => keys.includes(k) && k in sample).map((k) => [k, sample[k]]),
          )
          applyFields(o, { values }, true)
        }
      } else
        for (const o of items) {
          if (op === 'set' || op === 'style') applyFields(o, a, op === 'style', d.typeStyles)
          else if (op === 'replaceColor') recolor(o, a)
          else if (op === 'parts') changeParts(o, a)
          else if (op === 'crop') {
            check(['icon', 'image'].includes(o.kind), 'Choose an icon or image.')
            if (a.clear) delete o.crop
            else o.crop = { shape: 'rect', x: 0, y: 0, w: 1, h: 1, ...a }
          } else if (op === 'chartStyle') {
            check(
              o.kind === 'chart' && o.chart.type === 'scientific',
              'Select a scientific graph or results table.',
            )
            const [w, h] = ScienceData.sizes(o.chart)
            const sample = a.from ? key(a.from) : null
            check(
              !sample || sample.chart?.type === 'scientific',
              'Choose a scientific graph as the source.',
            )
            check(
              (a.copyScales == null || typeof a.copyScales === 'boolean') &&
                (a.copySeries == null || typeof a.copySeries === 'boolean'),
              'Choose which parts to copy.',
            )
            check(!sample || !a.replace, 'Choose either a source or a replacement style.')
            const base = sample
              ? ScienceData.matchStyle(o.chart.style, sample.chart.style, a)
              : o.chart.style
            const style = ScienceData.styleChange(base, a)
            o.chart = ScienceData.chart({ ...o.chart, style })
            ScientificDrawing.render(o.chart)
            const [nw, nh] = ScienceData.sizes(o.chart)
            check(
              a.keepBox == null || typeof a.keepBox === 'boolean',
              'Choose whether to keep the graph frame.',
            )
            if (!a.keepBox && nw * h !== nh * w) o.h = (o.w * nh) / nw
          } else if (op === 'brushPath') {
            check(o.kind === 'strand', 'Choose a repeating brush.')
            if(a.points)delete o.tangents
            if(a.key!=null)delete o.motif
            if(a.key!=null||a.spacing!=null)delete o.placements
            if(a.spacing!=null && o.repeats)o.repeats.count=0
            if (a.key != null && a.key !== o.key) {
              delete o.parts
              delete o.partSets
              delete o.inkMap
            }
            Object.assign(o, structuredClone(a))
          } else if (op === 'dnaStyle') {
            check(o.kind === 'strand' && o.key === 'unit_dna', 'Choose a DNA brush.')
            if (a.action == null || a.action === 'style') {
              only(a, 'action values', 'style')
              only(a.values, 'look sites bases ends first second weight labels colors single sequence turns phase details', 'duplex')
              const current = o.duplex || engine.duplexData()
              o.duplex = engine.duplexData({
                ...StrandDetails.resize(current, a.values.sites ?? current.sites),
                ...(Object.hasOwn(a.values, 'sequence') ? { schematic: false } : {}),
                ...a.values,
              })
            } else if (a.action === 'fit') {
              only(a, 'action', 'fit')
              check(o.duplex, 'Choose a drawing with editable positions.')
              Object.assign(o, StrandDetails.fit(o))
            } else {
              check(o.duplex, 'Choose a DNA drawing with editable positions.')
              o.duplex = engine.duplexData(StrandDetails.revise(o.duplex, a))
            }
          } else if (op === 'textRange' || op === 'replaceText') richText(o, a, op === 'replaceText')
          else if (op === 'detach') {
            if (o.chart) {
              delete o.chart.link
              delete o.chart.imageResult
              delete o.chart.composition
              delete o.seriesError
            } else if (BranchArrows.linked(o)) {
              BranchArrows.detach(o)
            } else throw Error('Select a linked graph or connector.')
          } else throw Error('Unknown editor command.')
        }
      if (op === 'parts' && (a.frame != null || a.padding != null || a.keepSize != null)) {
        check(items.length <= 120,'Fit up to 120 icons at once.')
        // Validate the edited paths and styles before measuring any of them.
        const clean = new Map(engine.validate(d).things.map(o=>[o.id,o]))
        for(const o of items) ArtworkFrame.edit(o,a,()=>(engine.measureArtwork || paletteSource?.measure || ArtworkFrame.browserMeasure)(clean.get(o.id)))
      }
      return items
    }
    for (const [i, cmd] of commands.entries()) {
      try {
        only(cmd, 'op options as ids', 'editor command')
        const links =
          cmd.op === 'artboard' ||
          cmd.op === 'mergeRecords' ||
          cmd.op === 'master' ||
          cmd.op === 'symbol' ||
          (['swatch'].includes(cmd.op) && ['update', 'delete', 'sample'].includes(cmd.options?.action))
            ? null
            : FigureLinks.capture(d)
        const applyPins = !['artboard', 'master', 'mergeRecords', 'canvas', 'constraints'].includes(cmd.op)
        const beforePins = applyPins ? Constraints.capture(d) : null
        const beforeText = TypeLayout.capture(d)
        const beforeDetail = d.things.some((o) => o.inset?.ids) ? d.things.slice() : null
        const beforeFields = DataFields.capture(d)
        const hadMasks = d.things.some((o) => o.clips)
        const beforeSequences = cmd.op === 'sequence' ? null : Sequences.capture(d)
        const result = perform(cmd)
        if (hadMasks && cmd.op !== 'artboard') LayerClips.releaseMissing(d.things)
        if (beforeDetail && cmd.op !== 'artboard') Insets.preserve(d.things, beforeDetail)
        if (links) FigureLinks.sync(links, d)
        if (applyPins) Constraints.sync(beforePins, d)
        if (d.masters && cmd.op !== 'master') MasterPages.sync(d)
        if (beforeFields || d.masters || cmd.op === 'artboard' || cmd.op === 'publication') engine.refreshFields(d, false, beforeFields)
        TypeLayout.refresh(d, beforeText)
        if (result) selected = result.map((o) => o.id)
        if (cmd.as != null) {
          check(validId(cmd.as) && !named.has(cmd.as), 'Name each selection once, without the @ prefix.')
          named.set(cmd.as, selected)
        }
        check(d.things.length <= 1500, 'The page can hold 1,500 layers.')
        geometry.connect(d.things)
        const changes = beforeSequences && Sequences.sync(beforeSequences, d)
        if (changes?.changed) geometry.connect(d.things)
        if (d.things.some(o=>o.plotGroup)) PlotGroups.refresh(d)
        if (d.threads) Review.sync(d, geometry)
        log.push({
          op: cmd.op,
          count: selected.length,
          ...(changes?.released ? { detachedSteps: changes.released, warnings: changes.warnings } : {}),
          ...(masterId ? { master: masterId } : {}),
          ...(threadId ? { thread: threadId } : {}),
          ...(pastedSheet ? { sheet: pastedSheet } : {}),
          ...(cmd.as ? { as: cmd.as } : {}),
        })
      } catch (error) {
        throw Error(
          'Command ' + (i + 1) + ' · ' + String(cmd?.op || 'edit').slice(0, 40) + ' · ' + error.message,
        )
      }
    }
    return { doc: engine.validate(d), selection: selected, named: Object.fromEntries(named), log }
  }
  function layerInfo(o) {
    const ref = o.key && libraryIndex.get(o.key)
    return {
      id: o.id,
      kind: o.kind,
      name:
        o.layerName ||
        o.text?.slice(0, 120) ||
        o.iconName ||
        o.chart?.title ||
        o.table?.title ||
        o.equation?.alt || o.equation?.tex?.slice(0,120) ||
        o.diagram?.title ||
        (o.diagram && Diagrams.layouts[o.diagram.layout]) ||
        ref?.label ||
        ref?.name ||
        o.kind,
      x: o.x,
      y: o.y,
      w: o.w,
      h: o.h,
      rot: o.rot || 0,
      opacity: o.opacity ?? 1,
      ...(o.group ? { group: o.group, folders: LayerTree.path(o) } : {}),
      ...(o.plane ? { plane: PlaneStudio.inspect(o) } : {}),
      ...(o.sequence ? { sequence: {
        run: o.sequence.run, step: o.sequence.slot, stage: o.sequence.stage, mode: o.sequence.plan.mode,
      } } : {}),
      ...(o.metric ? { metric: o.metric, scaleBar: o.scaleBar } : {}),
      ...(o.equation ? {equation:EquationArt.describe(o)} : {}),
      ...(o.resource ? {resource:o.resource}:{}),
      ...(o.heading ? {heading:o.heading} : {}),
      ...(o.hyperlink ? {hyperlink:o.hyperlink,...(o.linkIssue?{linkIssue:o.linkIssue}:{})} : {}),
      ...(o.contents ? {contents:o.contents, entries:o.listRows?.length || 0, total:o.listTotal} : {}),
      ...(o.running ? {running:o.running, skipped:!!o.folioHidden} : {}),
      ...(o.picture ? {pictureFrame:{...o.picture, empty:PictureFrames.empty(o),
        ...(!PictureFrames.empty(o) ? {placement:PictureFrames.placement(o,o.picture,libraryIndex)} : {})}} : {}),
      ...(InkStudio.shape(o)
        ? { ink: { kind: o.construction.settings.nib.kind, width: InkStudio.current(o).width } }
        : {}),
      ...(o.table
        ? {
            table: {
              rows: o.table.rows.length,
              columns: o.table.widths.length,
              theme: o.table.theme,
              merged: o.table.merges.length,
              link: o.table.link,
              issue: o.tableError,
            },
          }
        : {}),
      ...(o.diagram
        ? {
            diagram: {
              layout: o.diagram.layout,
              steps: o.diagram.steps.length,
              connections: Diagrams.links(o.diagram).length,
            },
          }
        : {}),
      ...TextWrap.describe(o),
      ...TextPins.describe(o),
      ...(o.typeset?.marks && TypeStyles.refs(o).length ? { typeStyles: TypeStyles.refs(o) } : {}),
      ...(o.inset ? { inset: Insets.readable(o.inset) } : {}),
      ...(o.pins ? { pins: o.pins } : {}),
      ...(o.clips ? { clips: o.clips } : {}),
      ...(o.field ? { field: o.field, ...(o.fieldError ? { fieldError: o.fieldError } : {}) } : {}),
      ...(o.symbol ? { symbol: o.symbol } : {}),
      ...(o.inks ? { inks: o.inks } : {}),
      ...(o.tag ? { tag: o.tag } : {}),
      ...(o.locked ? { locked: true } : {}),
      ...(o.hidden ? { hidden: true } : {}),
      ...(o.key ? { key: o.key } : {}),
      ...(o.color ? { color: o.color } : {}),
      ...(o.kind==='icon'&&BioDesign.has(o.key)?{illustration:BioDesign.definition(o.key).family}:{}),
      ...(o.artFrame ? { artFrame:o.artFrame } : {}),
      ...(o.partSets ? { partSets:o.partSets.map(s=>({name:s.name,count:s.slots.length})) } : {}),
      ...(o.inkMap ? { iconColorReplacements: Object.keys(o.inkMap).length } : {}),
      ...(o.stroke ? { stroke: o.stroke } : {}),
      ...(o.from || o.to ? { from: o.from, to: o.to } : {}),
      ...(o.chemical ? { chemical: {atoms:o.chemical.atoms.length,bonds:o.chemical.bonds.length,style:o.chemical.style.look} } : {}),
      ...(o.vector?.paths ? { vectorParts: o.vector.paths.length } : {}),
      ...(o.trace?.illustration ? { protein: {editable: !!o.trace.drawing,style:o.trace.illustration.style,segments:o.trace.segments.length,...ProteinArt.models.summary(o.trace.drawing),...ProteinArt.maps.summary(o.trace.drawing?.density)} } : {}),
      ...(o.route ? { route: o.route } : {}),
      ...(o.construction ? { construction: o.construction.settings.action } : {}),
      ...(o.typeset ? { textLayout: TypeLayout.measure(o), ...(o.flow ? { flow: o.flow } : {}) } : {}),
      ...(o.ribbon
        ? { brush: { preset: o.ribbon.preset, tracks: o.ribbon.tracks.length, pins: o.ribbon.pins.length } }
        : {}),
      ...(o.parametric ? { parametric: o.parametric } : {}),
      ...(o.appearance
        ? {
            appearance: Object.fromEntries(
              Object.entries(o.appearance).map(([k, l]) => [k, l.map((v) => v.kind)]),
            ),
          }
        : {}),
      ...(o.chart?.composition
        ? {
            sources: SeriesGraph.sources(o.chart),
            method: 'seriesGraph',
            ...(o.seriesError ? { issue: o.seriesError } : {}),
          }
        : {}),
      ...(o.chart?.link ? { source: o.chart.link.sheet, method: o.chart.link.method } : {}),
      ...(o.chart?.imageResult ? { imageResult: o.chart.imageResult } : {}),
      ...(o.imageLab
        ? {
            steps: o.imageLab.recipe?.steps?.map((step) => step.op) || [],
            ...(o.imageLab.movie ? { movie: FigureMovie.info({ images: [o.id] }, [o]) } : {}),
            sources: o.imageLab.sources.map((s) => s.sample || s.name),
          }
        : {}),
    }
  }
  let indexRows
  const studio = {
    Review,
    Versions,
    AssistantEdits,
    StudioAssistant,
    ExampleShelf,
    AssistantData,
    DataExplorer,
    WorkbookProjects,
    ResultPages,
    AssistantImage,
    OverlayTools,
    AnnotationLayers,
    Appearance,
    ImageTables,
    AssistantStory,
    AssistantMovie,
    AssistantResults,
    ImageSequence,
    Storyboard,
    FigureMovie,
    StackReader,
    StackNavigation,
    VectorArtwork,
    DraftPlacement,
    DraftStory,
    PlotRevision,
    IconTrace,
    ToolIndex,
    WorkspaceLayout,
    ColorStyle,
    IconTones,
    PartSets,
    ColorBook,
    toolRows: () =>
      (indexRows ||= [...ToolIndex.base(studio), ...ToolIndex.shapes(), ...ToolIndex.icons(library)]),
    edit,
    description: describe,
    commands: allCommands,
    geometry,
    frame,
    put,
    insertChart,
    browse,
    layerInfo,
    TonalAdjustments,
    LiveMasks,
    check,
    validId,
    safeOptions,
    ScienceData,
    ChartLayers,
    PlotGroups,
    ScientificDrawing,
    Worksheets,
    Artboards,
    ArtworkKit,
    FigurePanels,
    PictureFrames,
    EquationArt,
    Publication,
    FigureResources,
    ProjectPackage,
    inspectResources: (d, a) => FigureResources.inspect(d, libraryIndex, a),
    resourceList: (d, options) => FigureResources.scan(d, libraryIndex, options),
    changeResource: (d, targets, options) => FigureResources.change(d, targets, options, libraryIndex),
    FigureLinks,
    PathStudio,
    VectorField,
    InkStudio,
    Symmetry,
    PlaneStudio,
    Parametric,
    TypeLayout,
    CharacterCatalog,
    TextWrap,
    TextPins,
    ProjectShelf,
    GuideBook,
    TypeStyles,
    BioBrush,
    StrandDetails,
    inspectBrush:(o,a)=>BrushPath.inspect(o,a,libraryIndex),
    BioDesign,
    LayerDocuments,
    SlideDocuments,
    PdfDocuments,
    AffinityDocuments,
    Drafting,
    Constraints,
    LayerTree,
    LayerClips,
    Sequences,
    VectorFlood,
    DataFields,
    MasterPages,
    FigureTables,
    PasteData,
    SeriesGraph,
    tableInfo: (o, range, details) => FigureTables.inspect(o, libraryIndex, range, details),
    tableSpec: (a) => FigureTables.create({}, a, libraryIndex),
    Diagrams,
    diagramInfo: (o) => Diagrams.inspect(o, libraryIndex),
    diagramSpec: (a) => Diagrams.create(a, libraryIndex),
    ScaleMarks,
    Insets,
    Preflight,
    Routes,
    BranchArrows,
    ProteinArt,
    Chemistry,
    ChemicalFiles,
  }
  return studio
}
