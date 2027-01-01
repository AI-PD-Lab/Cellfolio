// A guide step points to the same tool as Find. No stored script, executable
// action string or document contents are involved in looking up a topic.
const GuideBook = (() => {
  const groups = {
    start: 'Getting started',
    drawing: 'Illustration',
    publishing: 'Layout and type',
    graphs: 'Graphs and data',
    photo: 'Image Lab',
    work: 'Projects and export',
  }
  const shortcuts = [
    ['Move around', 'Select', 'V'],
    ['Move around', 'Pan', 'H or Space + drag'],
    ['Move around', 'Fit artboard', 'Mod+0'],
    ['Move around', 'Find a tool', 'Mod+K'],
    ['Move around', 'Next or previous artboard', 'Page Down / Page Up'],
    ['Move around', 'Show rulers', 'Mod+R'],
    ['Draw', 'Text', 'T'],
    ['Draw', 'Arrow or line', 'A / L'],
    ['Draw', 'Rectangle or ellipse', 'R / O'],
    ['Draw', 'Pattern brush', 'B'],
    ['Draw', 'Measure', 'M'],
    ['Select and edit', 'Toggle a layer', 'Shift, Alt, Ctrl or ⌘ + click'],
    ['Select and edit', 'Select enclosed objects', 'Drag right'],
    ['Select and edit', 'Select touched objects', 'Drag left'],
    ['Select and edit', 'Add to selection', 'Shift + drag'],
    ['Select and edit', 'Subtract', 'Alt + drag on empty space'],
    ['Select and edit', 'Duplicate selection', 'Mod+D'],
    ['Select and edit', 'Duplicate and move', 'Alt + drag artwork'],
    ['Select and edit', 'Constrain movement or angle', 'Shift'],
    ['Select and edit', 'Bypass snapping', 'Mod'],
    ['Select and edit', 'Group', 'Mod+G'],
    ['Select and edit', 'Ungroup', 'Mod+Shift+G'],
    ['Select and edit', 'Raise or lower', 'Mod+] / Mod+['],
    ['Select and edit', 'Copy or paste style', 'Mod+Alt+C / Mod+Alt+V'],
    ['Select and edit', 'Finish a text edit', 'Mod+Enter'],
    ['Select and edit', 'Cancel', 'Esc'],
    ['Project', 'Undo', 'Mod+Z'],
    ['Project', 'Redo', 'Mod+Shift+Z'],
    ['Project', 'Save a project file', 'Mod+S'],
    ['Project', 'Save a copy', 'Mod+Shift+S'],
    ['Project', 'Open', 'Mod+O'],
    ['Project', 'Export', 'Mod+E'],
  ]
  const topics = []
  function add(group, id, title, icon, summary, steps, note = '', more = []) {
    topics.push({
      group,
      id,
      title,
      icon,
      summary,
      steps: steps.map(([name, detail, tool]) => ({ name, detail, ...(tool ? { tool } : {}) })),
      note,
      more,
    })
  }
  add(
    'start',
    'first',
    'Make your first figure',
    'panels-top-left',
    'Build a figure from editable objects. Keep a working copy before preparing the final image.',
    [
      [
        'Choose a starting point',
        'Open Home → Templates to search diagrams, examples or methods. Try “raincloud” and open the matching page. Each example starts a new draft. You can also use File to start a blank figure.',
        'allTemplates',
      ],
      [
        'Add your own artwork',
        'Switch between Bio icons and ML icons. Click to insert, or drag an icon to a particular spot. Double-click to edit its parts.',
        'panel:icons',
      ],
      [
        'Add labels',
        'Choose Text, then drag a box. Double-click to edit. Enter starts another line. Use ⌘ or Ctrl with Enter to finish.',
        'mode:text',
      ],
      [
        'Check the result',
        'Set a print width and look for clipped content, small type or low-resolution images before export.',
        'preflight',
      ],
    ],
    'Drafts autosave on this device. Download the project file to keep an independent editable copy.',
    ['project', 'export', 'workspace'],
  )
  add(
    'start',
    'select',
    'Select, arrange and resize',
    'mouse-pointer-2',
    'Select several objects, change their size together and line them up with each other or the page.',
    [
      [
        'Build a selection',
        'Drag right over empty space to enclose objects. Drag left to include anything touched. Hold Shift to add, or Option or Alt to subtract. Modifier-click individual layers to toggle them.',
        'mode:select',
      ],
      [
        'Line up your objects',
        'Right-click or press Shift F10 to align, distribute and group. Start typing to find a command. Use Arrange for positions, equal gaps and reference points.',
        'panel:arrange',
      ],
      [
        'Set the proportions',
        'Drag a side handle to change one dimension. Switch Keep ratio to Free size for independent scales. The circular handle rotates the selection.',
        'transformSelection',
      ],
      [
        'Keep things together',
        'Group the selected layers. Use the layer tree to name, reorder, lock, hide or isolate a group.',
        'panel:layers',
      ],
    ],
    'Use the Layers panel to reach artwork covered by another object.',
    ['snapSettings', 'pageGuides', 'constraints'],
  )
  add(
    'start',
    'setup',
    'Set up your workspace',
    'panels-top-left',
    'Keep the tools you use most within reach.',
    [
      [
        'Pick a workspace',
        'Choose a preset, move or hide tabs, adjust the sidebars and save the layout under your own name.',
        'workspace',
      ],
      [
        'Find a tool',
        'Use Find or press ⌘ or Ctrl with K. Search for a task, icon or method. Pin a result for later or set a free shortcut.',
      ],
      [
        'Find a layer',
        'Select a layer in the layer tree, then adjust the selection in Arrange. Open the right sidebar to keep both available.',
        'panel:layers',
      ],
    ],
    'Workspace preferences and keyboard shortcuts stay on this device.',
    ['panel:arrange', 'history'],
  )
  add(
    'drawing',
    'parts',
    'Restyle an icon or save a panel',
    'layers',
    'Change the color and shape of individual details, then reuse the result.',
    [
      [
        'Choose artwork',
        'Search by name, category or tag. Use the library selector to switch between biological and machine learning icons.',
        'panel:icons',
      ],
      [
        'Edit the details',
        'Double-click the artwork. Select individual parts or drag around several. Save a part set to select it again. Use color families to preserve shading.',
        'parts',
      ],
      [
        'Assemble curves',
        'Select adjacent curves in one folder and right-click Combine as artwork. To release curves later, choose Expand and use the range preview to select individual paths.',
        'combineArtwork',
      ],
      [
        'Keep an editable copy',
        'Select a panel or group and save it to My icons. Give it a folder and tags. Choose explicitly whether to include linked sources.',
        'saveArtwork',
      ],
      [
        'Reuse it',
        'Insert the saved artwork into another figure. The new copy can be edited independently.',
        'artworkLibrary',
      ],
    ],
    'Check File → Artwork credits for the original sources and license information.',
    ['illustration', 'colorStudio', 'swatches'],
  )
  add(
    'drawing',
    'sources',
    'Bring in images and structures',
    'image',
    'Create editable artwork from an image, a structure identifier or a connected desktop session.',
    [
      [
        'Convert an image',
        'Open the icon converter, crop the artwork, reduce colors and compare styles before saving the new icon.',
        'createIcon',
      ],
      [
        'Illustrate a protein',
        'Search the included drawings by PDB code, open a coordinate file or choose an object from a PSE or CXS session. Drag to rotate and use Ranges to highlight part of a chain. Choose Envelope and drag the divider to reveal the inside. Open Ligands to include available components and change each marker. In Map, show a local MRC or CCP4 volume as a mesh, section or surface. Check Position before saving.',
        'proteinIcon',
      ],
      [
        'Draw a molecule',
        'Sketch atoms and bonds, paste SMILES or open a MOL, SDF, CDX or CDXML structure. Everything stays on your device.',
        'chemistry',
      ],
    ],
    'A diagram is a simplified projection. Keep the original structure or session as its source.',
    ['chemistry', 'panel:personal', 'upload'],
  )
  add(
    'drawing',
    'chemical',
    'Sketch and style a chemical structure',
    'flask-conical',
    'Build an editable molecule from a blank canvas, SMILES, a MOL, SDF, CDX or CDXML file.',
    [
      [
        'Start a drawing',
        'Choose a bond and drag to draw it. Click an atom to extend a chain. Hold Shift to choose any angle. Choose an element to change an atom.',
        'chemistry',
      ],
      [
        'Import a chemical drawing',
        'Choose Open file in Chemical structure, then select a CDX, CDXML, SMILES, MOL or SDF file. You can also drop the file on the drawing canvas.',
        'chemistry',
      ],
      [
        'Add a ring',
        'Pick a ring. Click an atom to share it, or drag from a bond to fuse rings on that side.',
      ],
      [
        'Edit several atoms',
        'Choose Select, then drag around the atoms. Change the selection using Shift, Option or Control. Double-click to select a connected fragment.',
      ],
      [
        'Check the result',
        'Review the formula, mass, charge and any messages. Check stereo bonds after Clean up. The Style tab controls colors, line widths and labels.',
      ],
      [
        'Reuse the molecule',
        'Choose Save to My icons, then Place in figure. Double-click the drawing to edit it again. The download control saves a structure file or SVG.',
        'editChemical',
      ],
    ],
    'Only the chosen molecular drawing is imported. Source annotations, reaction arrows and property fields stay in the original file.',
    ['panel:personal', 'saveArtwork'],
  )
  add(
    'drawing',
    'brushes',
    'Draw membranes, DNA and ink',
    'paintbrush',
    'Fit repeated motifs to a curve, trim a strand or draw a pressure-sensitive stroke.',
    [
      [
        'Start with a brush',
        'Preview a biological pattern. Place it as a new stroke, or apply a compatible brush to a selected curve.',
        'bioBrush',
      ],
      [
        'Adjust the path',
        'Select Bézier for control handles. Option-drag a handle to move it independently. Select Cut & trim to split a stroke, open a ring or remove a range. Drag the purple markers, then apply.',
        'editBrush',
      ],
      [
        'Show base pairs',
        'Choose a DNA style. Enter the displayed letters for strand A or leave the field blank for a schematic. Trim either end of each strand using the square handles.',
        'panel:brushes',
      ],
      [
        'Use your own brush',
        'Select artwork and choose Brush. Repeat all layers together or cycle among them. Drag one repeat to set its position, then save the brush as artwork.',
        'patternStudio',
      ],
      [
        'Draw in symmetry',
        'Choose Mirror, Radial or Both. Move the center and the axis, then draw. To edit the arrangement later, double-click a generated layer.',
        'symmetryInk',
      ],
      [
        'Make a freehand mark',
        'Choose a preset and draw with a mouse or pen. Drag a width handle to taper the stroke. Shift-drag to change one edge. Open Stroke pressure to enter the two distances in pixels.',
        'ink',
      ],
    ],
    'Brushes remain editable until converted to ordinary curves.',
    ['inkWidth', 'shapeLibrary', 'pathStudio'],
  )
  add(
    'drawing',
    'models',
    'Build model diagrams',
    'network',
    'Combine model blocks, icons and connectors into an editable workflow.',
    [
      [
        'Choose the structure',
        'Open a model layout or a diagram. In a diagram, paste a text outline, choose a layout and adjust the order of steps.',
        'diagram',
      ],
      [
        'Set a block style',
        'Use an opaque solid block or choose a treatment with separate side shades. Change dimensions and labels as needed.',
        'moduleBlock',
      ],
      [
        'Link branches',
        'Select one source and at least two destinations. Set the fork position and individual labels, then move the connected blocks.',
        'branches',
      ],
      [
        'Repeat a stage',
        'With compatible artwork selected, preview copies on a line, curve or grid. Detach when the stages need to differ.',
        'sequences',
      ],
    ],
    'Use ML icons for individual components. Keep the diagram linked if the step order may change.',
    ['modelGallery', 'network', 'route'],
  )
  add(
    'drawing',
    'vectors',
    'Build and paint vector shapes',
    'pen-tool',
    'Edit outlines, combine intersecting contours and layer fills without flattening the drawing.',
    [
      [
        'Place the geometry',
        'Start with an adjustable shape or draw a curve using the Pen. Drag the controls to adjust its proportions.',
        'shapeLibrary',
      ],
      [
        'Refine the outline',
        'Select a vector and open Curve studio for nodes, joins, precise cuts and live distortions.',
        'pathStudio',
      ],
      [
        'Shape individual corners',
        'Select one rectangle or curve. Drag a corner, or Shift-click several. Choose a shape and size for just those corners. Keep the sources to revise them later.',
        'pathCorners',
      ],
      [
        'Warp separate colors together',
        'Select shapes or paths. Choose a curved envelope to bend each edge or a smooth mesh to drag internal points. Keep the sources to revise the shape later.',
        'vectorWarp',
      ],
      [
        'Fill enclosed areas',
        'Select the artwork that defines the edges. Preview the regions, close small gaps and paint the areas you want to keep.',
        'vectorFill',
      ],
      [
        'Style the result',
        'Add and reorder fills and strokes in Appearance. Try a gradient, a tile or a live mask. For display corrections use Color adjustments. Drag points on a curve or use Pick on image to change a specific tone.',
        'appearance',
      ],
    ],
    'Choose Shape or fade on one effect to limit where it applies. Copied masks and outlines can be edited independently.',
    ['pen', 'shapeBuilder', 'liveMask', 'plane'],
  )
  add(
    'publishing',
    'pages',
    'Assemble a multi-panel figure',
    'layout-grid',
    'Lay out labeled panels on a measured page and carry recurring details to additional pages.',
    [
      [
        'Set the page',
        'Open artboards to choose dimensions and add pages. Set the publication width to check the final size.',
        'artboards',
      ],
      [
        'Build a panel grid',
        'Choose an open selection, artboard, project or file for each panel. Drag panels to reorder. Set the column and row spans, spacing and labels. Include source data to keep editable images and worksheets.',
        'figureStudio',
      ],
      [
        'Fit pictures',
        'Add a picture frame or open Frame on an existing image. Fill or fit the picture, then pan, zoom and rotate it. Drop an icon or local image onto a frame to change the artwork. Double-click to revise it.',
        'newPictureFrame',
      ],
      [
        'Rearrange the figure',
        'Open Assemble figure again on a completed layout to move or relabel its groups. Export slices produce individual panel files. Keep the panel groups intact to update them.',
        'figureStudio',
      ],
      [
        'Align details',
        'Use shared margins, guides and snapping. Set constraints for anything that should stay attached to a page edge on resize.',
        'pageGuides',
      ],
      [
        'Reuse a page layout',
        'Make a master from a page or a selection. Apply it to other artboards and detach a copy for independent changes.',
        'masters',
      ],
    ],
    'Export individual artboards, a multipage PDF or a slide deck.',
    ['printSize', 'placeFigure', 'constraints', 'export'],
  )
  add(
    'publishing',
    'resources',
    'Check placed artwork and collect a project',
    'folder-open',
    'Review placed images, credit their creators and gather a complete working copy.',
    [
      [
        'Find a placement',
        'Search by filename, page or creator. Filter by resolution or distortion. Use the locator in the preview to see its place on the artboard.',
        'resources',
      ],
      [
        'Update copies',
        'Choose copies or individual placements. Replace from a local file, library icon or another layer. Matching image names can update several at once. Replacing a measured image requires detaching previous results.',
        'resources',
      ],
      [
        'Check the print size',
        'Use Size & fit to resize around the center without resampling the image. Proof uses the same resolution calculation.',
        'preflight',
      ],
      [
        'Collect originals',
        'Collect project saves a .cfpack containing all artboards, retained originals, worksheets, comments, credits and hidden layers. Open the package directly inside Cellfolio. Share only with trusted recipients.',
        'packageFigure',
      ],
    ],
    'PDF or PNG is a better choice when the recipient only needs the displayed figure.',
    ['artboards', 'pictureFrame', 'export'],
  )
  add(
    'publishing',
    'references',
    'Publish a linked report',
    'book-open',
    'Build a contents page, mark artwork and keep page numbers in step across a figure and its supplement.',
    [
      [
        'Set a numbering scheme',
        'Start a section on its first page. Set a prefix such as S and restart at 1 for a supplement. Use unnumbered for a cover.',
        'publication',
      ],
      [
        'Repeat running text',
        'Choose a header or footer and an artboard range. Insert a page number, heading or section name. Outer and inner alignments alternate.',
        'runningText',
      ],
      [
        'Mark destinations',
        'Choose a text layer, figure or table. Mark a heading or numbered label. Level 1 headings set the running heading.',
        'headings',
      ],
      [
        'Refer to artwork',
        'Link a layer to an artboard or marked item, or insert a text reference. The figure label and page number update when artwork moves.',
        'hyperlink',
      ],
      [
        'Build contents',
        'Choose headings, artboards, sections, figures, tables, equations, notes or index terms. Use First entry to continue a list in a second frame.',
        'pageContents',
      ],
      [
        'Follow links',
        'Present the figure in Cellfolio. Use the arrow keys to turn pages, Backspace to go back and Escape to leave. Links to external addresses can be copied.',
        'presentFigure',
      ],
    ],
    'Enable Keep links and navigation for PDF or PPTX. This includes external addresses. Only destinations on the exported pages are kept.',
    ['artboards', 'preflight', 'export'],
  )
  add(
    'publishing',
    'type',
    'Style captions and wrap text',
    'type',
    'Flow a caption through columns, shape its edges and attach symbols to words.',
    [
      [
        'Lay out the caption',
        'Use Text studio for columns, tabs, indents, spacing and character styling. Select several frames in reading order to link a story.',
        'typeStudio',
      ],
      [
        'Bend the letters',
        'Select a label and open Warp letters. Try Wave, then Refine as a smooth mesh and drag a point in the preview. Change the wording in the same window. Remove warp restores the straight letters and keeps your edits.',
        'typeWarp',
      ],
      [
        'Typeset a formula',
        'Use Equation to typeset mathematical TeX, aligned equations, matrices and chemical notation. Pick an example or select part of the expression and apply a symbol or style. Use Pin to attach the result to a text frame.',
        'addEquation',
      ],
      [
        'Keep typography consistent',
        'Save paragraph and character styles. A change to a style updates the linked text.',
        'textStyles',
      ],
      [
        'Flow around artwork',
        'Select a text box and artwork, then choose Wrap. Choose the outline and adjust the four gaps. Trace a visible edge for a custom contour.',
        'textWrap',
      ],
      [
        'Pin a marker',
        'Select the caption and a symbol. Choose Pin and click a word in the preview. Set an inline size in em, or float the layer beside its line.',
        'textPin',
      ],
    ],
    'Pins follow linked frames on the same artboard. Check Proof for missing anchors or overflowing text.',
    ['typeFlow', 'typePath', 'preflight'],
  )
  add(
    'publishing',
    'records',
    'Create a series from a worksheet',
    'table-2',
    'Link labels, icons and colors to records, then repeat the same layout for other rows.',
    [
      [
        'Prepare the source',
        'Paste a table with a header row. Check the separator, numeric columns and decimal convention. Keep the worksheet.',
        'pasteData',
      ],
      [
        'Link a layer',
        'Select a text or artwork layer. Choose its source field and the row to preview.',
        'dataField',
      ],
      [
        'Generate copies',
        'Check a small set of rows first. Choose a new artboard per record or a grid of copies on each page.',
        'mergeRecords',
      ],
    ],
    'Inspect long names and missing values before exporting the whole set.',
    ['figureTable', 'preflight'],
  )
  add(
    'graphs',
    'compare-graphs',
    'Choose graphs for a worksheet',
    'panels-top-left',
    'Compare real graph previews, arrange a linked page and present the panels in order.',
    [
      [
        'Choose a worksheet',
        'Select a saved worksheet, paste a table or open a workbook. Try the simulated signals for a worked example.',
        'exploreData',
      ],
      [
        'Check the columns',
        'Review the Data tab for mixed cells, empty values and identifiers. Choose numeric responses, an optional X axis and groups. Confirm matching only for observations from the same unit.',
        'exploreData',
      ],
      [
        'Arrange a page',
        'Select up to six views. Change the panel order, choose a style and turn on Reveal in order to create presentation steps.',
        'exploreData',
      ],
      [
        'Change a value',
        'Edit the source worksheet to update the linked graphs together. Double-click a graph to change its appearance.',
        'sheetLab',
      ],
    ],
    'For a local chat preview, select a chart and ask “What could I plot from this worksheet?”',
    ['exploreData', 'sheetLab', 'figureSteps'],
  )
  add(
    'graphs',
    'first-plot',
    'Make a graph from a table',
    'chart-column',
    'Start with a pasted range or a workbook. Check the column assignments, add a graph and revise the source.',
    [
      [
        'Bring in values',
        'Paste spreadsheet cells. Verify the header, units and any empty entries. To read workbook sheets, open Data and graphs.',
        'pasteData',
      ],
      [
        'Choose a graph',
        'Choose how rows map to points, groups or replicates. Inspect the preview and exclusions before adding the plot.',
        'dataLab',
      ],
      [
        'Edit a linked graph',
        'Select the graph to reopen it. Edit its worksheet or change axes and series. Check which outputs share the worksheet.',
        'editChart',
      ],
      [
        'Include the values',
        'Place an editable table on the figure and keep its worksheet link to update it later.',
        'figureTable',
      ],
    ],
    'Converting a graph to objects creates individually editable marks. Keep the linked graph if you plan to revise the data.',
    ['sheetLab', 'seriesGraph', 'facetLab'],
  )
  add(
    'graphs',
    'fit',
    'Fit and compare curves',
    'chart-spline',
    'Compare candidate models on the same observations and inspect how well they predict withheld points.',
    [
      [
        'Check the observations',
        'Identify the independent variable, response, replicate structure and units. Review any exclusions.',
        'sheetLab',
      ],
      [
        'Set up the comparison',
        'Choose candidate equations from the gallery. Review initial values, parameter bounds and the weighting rule for each fit.',
        'data:curve_set',
      ],
      [
        'Read the fits',
        'Review convergence, residuals and validation. In Compare candidate curves, open Bootstrap refits and choose All candidate models to see how often the leading equation changes.',
        'data:nonlinear',
      ],
    ],
    'Check that each model uses the same response scale and observation set before comparing fit criteria.',
    ['data:global_fit', 'data:formula_fit', 'data:interpolate'],
  )
  add(
    'graphs',
    'compare',
    'Compare groups and report uncertainty',
    'chart-no-axes-combined',
    'Choose an analysis using the study design. Keep the plotted observations, estimates and uncertainty together.',
    [
      [
        'Identify the design',
        'In Data and graphs, open Help me choose. Start with the question and specify how observations are paired or grouped.',
        'dataLab',
      ],
      [
        'Check assumptions',
        'Review the method, number of independent units, pairing and missing values. Inspect distributions and residuals.',
        'data:describe',
      ],
      [
        'Show the observations',
        'Plot the values or paired changes. Label the interval or error bars and state any multiplicity adjustment.',
        'data:paired_change',
      ],
    ],
    'The guide narrows the available methods. It cannot infer the experimental unit or confirm that a design is valid.',
    ['data:welch', 'data:paired', 'data:anova', 'data:mixed'],
  )
  add(
    'graphs',
    'paired-data',
    'Draw paired profiles and grouped distributions',
    'chart-line',
    'Show individual measurements, group summaries and matched observations on the same plot.',
    [
      [
        'Identify the unit',
        'For a paired profile assign the visit or condition, response and subject ID. Add a series column to separate groups. A path belongs to one ID within one series.',
        'data:paired_values',
      ],
      [
        'Review order and missing data',
        'Use Category order to arrange visits without sorting the worksheet. Check repeated rows per visit and decide how to show a missing visit. A gap means no value was recorded there.',
        'data:paired_values',
      ],
      [
        'Compare independent observations',
        'Use grouped distributions to see the observations beside a box or a density. Choose the summary mark and interval, then label both in your caption.',
        'data:grouped_values',
      ],
      [
        'Add a continuous color variable',
        'Assign a third number to Color. Set the color map and limits in Style. Describe what each color and point means.',
        'data:color_strip',
      ],
    ],
    'Decide what counts as an independent observation before summarizing repeats or computing confidence intervals.',
    ['data:unpivot', 'data:paired', 'data:before_after', 'matchGraphs'],
  )
  add(
    'graphs',
    'contrasts',
    'Plan comparisons across groups and visits',
    'list-checks',
    'Name the differences you intend to estimate and decide which comparisons belong in the same family.',
    [
      [
        'Assign the design',
        'Use the model that represents the data. In a factorial analysis, check factor labels and their order. A paired or repeated design also needs the correct unit of observation.',
        'data:factorial',
      ],
      [
        'Choose comparisons',
        'Select planned comparisons. For a difference, put +1 on the mean of interest and −1 on the reference. For a difference of two changes, reverse the second pair of signs.',
        'data:factorial',
      ],
      [
        'Review uncertainty',
        'Read the estimated difference, interval and adjusted p value. State which comparisons share a correction. Pointwise intervals apply to individual estimates.',
        'data:anova',
      ],
    ],
    'Use the original group labels in the comparison plan. Recheck signs, missing combinations and model assumptions whenever the data change.',
    ['data:anova_long', 'data:summary_anova', 'data:repeated', 'data:mixed'],
  )
  add(
    'graphs',
    'event-curves',
    'Plot survival and competing events',
    'chart-spline',
    'Start with event definitions and follow-up. Compare observed curves or plot predictions for named profiles.',
    [
      [
        'Show time at risk',
        'Choose the time column, event indicator and groups. Add a risk table in Style. Choose times of interest in Setup and check how many observations remain at each time.',
        'data:survival',
      ],
      [
        'Separate first events',
        'Use distinct codes for competing outcomes and zero for censoring. Select a cause and inspect its cumulative incidence and the comparison across groups.',
        'data:competing',
      ],
      [
        'Inspect a Cox model',
        'Check reference levels, ties, residuals and proportional hazards diagnostics. For time-varying predictors use start and stop intervals and a subject ID.',
        'data:cox',
      ],
      [
        'Compare named profiles',
        'For a subdistribution model select one event type. Enter predictor values for each profile in their original units. Check the reference profile, interval type and prediction times.',
        'data:fine_gray',
      ],
    ],
    'A cause-specific hazard, a subdistribution hazard and a cumulative probability answer different questions. Label the quantity and time units on every panel.',
    ['data:cox_intervals', 'data:rmst', 'data:aft_groups'],
  )
  add(
    'graphs',
    'combine',
    'Combine series and small multiples',
    'panels-top-left',
    'Compare several data sources in one coordinate system or align multiple panels.',
    [
      [
        'Combine series',
        'Choose a source worksheet for each series, then set the X, Y and optional error columns. Edit the source or the plotted values.',
        'seriesGraph',
      ],
      [
        'Separate groups',
        'Use panels to split a plot by one or more grouping fields. Review the order, labels and shared scales.',
        'facetLab',
      ],
      [
        'Line up separate graphs',
        'Select multiple graphs. Match their plot edges and choose shared ranges only for axes in comparable units. Reopen Match graphs from a linked member to restore independent scales.',
        'matchGraphs',
      ],
      [
        'Check the finished chart',
        'Check units and label legibility at publication width. Make sure a second axis is clearly identified.',
        'preflight',
      ],
    ],
    'Editable PPTX charts export plotted values to a workbook. Use vector output to preserve specialized plot marks.',
    ['data:xy', 'data:heatmap', 'data:raincloud', 'data:forest'],
  )
  add(
    'photo',
    'measure',
    'Measure regions and plot results',
    'scan',
    'Measure pixel values or calibrated regions and bring the results into a figure.',
    [
      [
        'Inspect a source',
        'Open your image or choose Examples and search for a tool. Each example uses simulated images. Check the channels, slices, time points and scale.',
        'lab:examples',
      ],
      [
        'Choose the region',
        'Draw or refine a selection. Check the mask and the plane to which it applies.',
        'lab:smartSelect',
      ],
      [
        'Make measurements',
        'Select the quantities and calibration. Review the result table, then keep the measurements with the image or plot them.',
        'image:analyze.measure',
      ],
      [
        'Add a scale bar',
        'Select the calibrated image on the figure. Confirm units, bar length, placement and contrast. Maps can use a separate vertical unit for time or angle. Changing the bar direction picks the corresponding unit.',
        'scaleBar',
      ],
    ],
    'Display adjustments and operations that replace pixel values have different effects. Verify the source plane and recipe before reporting measurements.',
    ['image:analyze.particles', 'image:analyze.plot_profile', 'lab:tracks'],
  )
  add(
    'photo',
    'layers',
    'Develop a photo and edit its layers',
    'sliders-horizontal',
    'Work on a local copy. Preserve the source while you adjust the image for display.',
    [
      [
        'Choose the starting image',
        'Open Image Lab for a file or use the camera developer for supported raw formats. Check orientation and white balance.',
        'imageLab',
      ],
      [
        'Set the display range',
        'Inspect the histogram and clipping. Change exposure and the tone curve. Compare with the original.',
        'lab:tone',
      ],
      [
        'Edit on separate layers',
        'Add paint, adjustment or fill layers. Use masks to control where an adjustment applies. Return to the layer stack to revise it.',
        'lab:imageLayers',
      ],
    ],
    'Keep the original file and record any adjustments. Covered pixels and hidden layers can travel in a layered export.',
    ['lab:camera', 'lab:bracket', 'lab:newImage'],
  )
  add(
    'photo',
    'scans',
    'Measure motion along a path',
    'chart-spline',
    'Compare channel intensities, follow a signal through time or straighten a curved structure.',
    [
      [
        'Draw your path',
        'Choose Line scan in Image Lab. Drag across the image or adjust the handles. The scan starts at A. Use Reverse to swap A and B.',
        'lab:lineScan',
      ],
      [
        'Check intensity',
        'Choose Profile and set the width of the band. Open Sampling options to change the channels and distance step. Move over the plot to check the original coordinates.',
        'image:scan.profile',
      ],
      [
        'Trace a feature',
        'Choose Time or Z slices. Drag along a streak, add anchors with a click and check the fitted line. Use Manual to connect anchors exactly. Apply the scan to save measurements and a graph.',
        'image:scan.kinetics',
      ],
    ],
    'Set pixel size and frame interval first. Velocity is signed along the path. Depth slopes compare two spatial axes. Display colors do not affect the measurements.',
    ['image:scan.map', 'image:scan.straighten', 'image:scan.compare'],
  )
  add(
    'photo',
    'stack',
    'Inspect a stack or volume',
    'box',
    'Move through planes, compare channels and inspect the same data in three dimensions.',
    [
      [
        'Open the stack',
        'Choose the image or sequence. Verify the Z, time and channel axes before processing.',
        'imageLab',
      ],
      [
        'Choose a scope',
        'Apply a measurement to a test plane first. Check that the selected plane, time range and region match the intended series.',
        'image:analyze.measure_stack',
      ],
      [
        'Explore in 3D',
        'Use the volume view for channels, transfer controls and surface inspection. Confirm the spacing along each axis.',
        'lab:volume',
      ],
    ],
    'Image tools run inside Cellfolio. When comparing with older projects, check masks and measurements after replaying a recipe.',
    ['image:analyze.stack_histogram', 'lab:tracks', 'lab:markObjects'],
  )
  add(
    'work',
    'library',
    'Organize and restore projects',
    'folder',
    'Find projects by name, label or folder. Reuse earlier work while keeping the original.',
    [
      [
        'Go to Home',
        'Click the Cellfolio logo to see your figures. Use New folder, then drag a figure to the folder. The folder menu lets you nest and rename folders.',
      ],
      [
        'Select several figures',
        'Use Select or modifier-click a card. Shift-click to extend the range. Organize, favorite, duplicate or download the set. Trash is reversible.',
      ],
      [
        'Revisit a version',
        'Open version history to compare stored versions or local snapshots. Open a copy to keep both branches.',
        'history',
      ],
      [
        'Switch between figures',
        'Open several figures to see tabs at the top. Drag to reorder them or use the list to find one by name. Copying a chart between tabs brings a separate copy of the linked worksheets.',
        'openTabs',
      ],
      [
        'Work on a project file',
        'On desktop, open a .cellfolio file or use File → Save project to choose a location. Local drafts update as you edit. Save file writes to disk. Save project as creates a separate file. Reopen the file after restarting to reconnect it.',
        'project',
      ],
      [
        'Save a snapshot',
        'Use Save copy to make a named project accessible through the matching MCP server. The open draft stays local.',
        'saveCopy',
      ],
    ],
    'A project file contains editable source material. Share a rendered export when the recipient only needs the final figure.',
    ['panel:projects', 'project'],
  )
  add(
    'work',
    'exchange',
    'Exchange PDF, PPTX and layered drawings',
    'file-input',
    'Choose whether to prioritize appearance or editability. Check the imported result against the original.',
    [
      [
        'Import PDF',
        'Choose pages and crop the region. Compare the editable interpretation and the original. Complex pages can be kept as a rendered image.',
        'openPdf',
      ],
      [
        'Bring in slides',
        'Choose slides and inspect any import warnings. Compatible charts and tables remain editable.',
        'openSlides',
      ],
      [
        'Open a layered drawing',
        'Read .af, .afdesign, .afphoto or .afpub directly. Review layers and preview pages. Export as .af for editable curves, labels and images. Keep a Cellfolio copy for chart data and brush settings.',
        'affinity',
      ],
      [
        'Return an editable copy',
        'Export a project file for complete Cellfolio editing. Optionally embed the entire project in an all-pages PDF only for trusted recipients.',
        'export',
      ],
    ],
    'The project attachment can include hidden layers, raw data, sources and comments. PDF and slide import cannot preserve every application-specific effect.',
    ['project', 'preflight'],
  )
  add(
    'work',
    'image-playback',
    'Play an image with a graph',
    'film',
    'Follow a time series, depth stack or sequence of channels in the figure. The original measurements remain editable.',
    [
      [
        'Choose an image',
        'For a first try, search Templates for Follow moving signals. For your own data, open the stack in Image Lab and keep the source. Place the image on the page.',
        'imageLab',
      ],
      [
        'Choose frames and a graph',
        'Select the image and choose Play in figure. Pick the first and last planes, set playback speed and select a numeric graph. Check the original time or depth against its X axis.',
        'playImage',
      ],
      [
        'Add a live timestamp',
        'Check the text boxes under Live caption. During playback each shows the current label. Include {value} and {unit} in a text box for custom wording.',
        'playImage',
      ],
      [
        'Revise playback in chat',
        'Ask “Play this stack at 5 fps”, then “Reverse it” or “Show frames 2 to 10”. Choose Review playback to check the timing before saving.',
        'panel:assistant',
      ],
      [
        'Preview and export',
        'Drag the slider to inspect each frame. Add the step, then open Figure steps to present or export. Use MP4 to show movement or export the last plane as a slide.',
        'figureSteps',
      ],
    ],
    'If your graph uses a different unit, open Convert X values. Across the plot advances uniformly and does not match individual measurement times.',
    ['figureSteps', 'exploreData'],
  )
  add(
    'work',
    'steps',
    'Present a figure in steps',
    'clapperboard',
    'Reveal a mechanism, trace a graph or move a group along a path. Each step uses the original artwork on one artboard.',
    [
      [
        'Build the sequence',
        'Open Figure steps. Choose Auto steps to show groups in order, keep one group in focus or draw strokes and graphs. Choose Keep current steps to add a new sequence at the end.',
        'figureSteps',
      ],
      [
        'Animate selected objects',
        'Select one or more objects and right-click to bring them in together. Pick the second step to change the transition, duration and speed. Preview before applying.',
        'animateSelection',
      ],
      [
        'Follow a curve',
        'Select artwork and a single open or closed path. Choose the motion path, drag Start and End, then build two steps. Keep text upright or let the objects turn with the path.',
        'followPath',
      ],
      [
        'Change a single step',
        'Click a layer in the preview to change its position, size, angle or opacity for that step. Duplicate the step to add a waypoint. Edit On path or Drawn length as a percentage.',
        'figureSteps',
      ],
      [
        'Present or save',
        'Use Present to step through the figure. Export an MP4 video, GIF, animated PNG or WebP, or save each step as a page or slide. Choose Apply steps to keep them in the project.',
        'figureSteps',
      ],
    ],
    'Hiding part of a graph changes its appearance only. Editable files can still include the complete dataset.',
    ['allTemplates', 'export'],
  )
  add(
    'work',
    'publish',
    'Proof and export a figure',
    'scan-eye',
    'Inspect the figure at its intended physical size before creating the final files.',
    [
      [
        'Set the publication size',
        'Choose the page width in print units. Confirm that labels and lines will be legible at that size.',
        'printSize',
      ],
      [
        'Follow the proof findings',
        'Check margins, overflows, contrast, source resolution and missing content. Review each flagged layer.',
        'preflight',
      ],
      [
        'Preview print color',
        'Use an available printer profile for soft proofing. Review areas outside the destination gamut.',
        'printProof',
      ],
      [
        'Choose an output',
        'Use a vector PDF or SVG for editable geometry. For raster output, set the physical width and resolution. Include credits for the artwork used.',
        'export',
      ],
    ],
    'A print preview is an estimate. Check the output file and the publisher’s requirements, including color profiles and font handling.',
    ['grayscale', 'selectionExport'],
  )
  add(
    'work',
    'assistant',
    'Work with an assistant',
    'messages-square',
    'Get layout feedback, preview edits and draft diagrams on this device. Optional MCP connections can work on saved projects.',
    [
      [
        'Ask about the figure',
        'Open Assistant. Select a few layers and ask “What am I editing?” or “Check the layout”. Try “Align the labels along their top edge” or write steps separated by arrows for a draft.',
        'panel:assistant',
      ],
      [
        'Build and refine a draft',
        'Ask “Build a figure showing Input → Encoder → Classifier” or select two to eight icons and choose Build → Use selection. Choose Compare to see all three designs. Use Animate draft to preview a sequence before inserting it. Try “Use option 2”, “Use the teal palette” or “Make it a cycle”. Use Revise in chat to revisit a draft. Review the draft, change its icon frames, then insert the group or open a new tab. Type / for shortcuts that work for one message.',
        'builder',
      ],
      [
        'Choose a scientific method',
        'Try “Plot Signal vs Time” or “Run a paired t test on Before and After”. Verify the worksheet and columns. Preview a result and choose Insert graph or Insert table. For a simulated example, ask “Show me an example of a paired t test”.',
        'panel:assistant',
      ],
      [
        'Inspect a proposal',
        'Compare the original and the proposed layers. Check the wording and visual result before you apply. A single undo restores the original.',
      ],
      [
        'Use a saved figure',
        'Save a copy for the separate MCP project server. The client can inspect the saved layers and make a new revision.',
        'saveCopy',
      ],
      [
        'Compare the result',
        'Open the new version and check the changed layers, plots and publication proof.',
        'history',
      ],
    ],
    'Cellfolio starts on this device. If you choose a connection, chat can send text and figure metadata to that provider. The project server has broader access, including stored worksheets and images. Connect only trusted clients.',
    ['panel:projects', 'review'],
  )
  function filter(query = '', group = '') {
    const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean)
    return topics.filter(
      (t) =>
        (!group || t.group === group) &&
        words.every((v) =>
          [
            t.title,
            t.summary,
            t.note,
            groups[t.group],
            t.id,
            ...t.steps.flatMap((k) => [k.name, k.detail, k.tool || '']),
            ...t.more,
          ]
            .join(' ')
            .toLowerCase()
            .includes(v),
        ),
    )
  }
  function guide(a = {}, rows = [], installed = []) {
    const map = new Map(rows.map((v) => [v.id, v]))
    const available = new Set(installed)
    if (a.shortcuts)
      return {
        shortcuts: shortcuts.map(([area, action, key]) => ({ area, action, key })),
        modifier: 'Mod is Command on macOS and Control on other systems.',
      }
    if (a.topic) {
      const topic = topics.find((t) => t.id === a.topic)
      if (!topic) throw Error('Choose a topic from learn_cellfolio.')
      const route = (k) => {
        const row = map.get(k)
        return {
          tool: k,
          name: row?.title || k,
          ...(row?.mcp && available.has(row.mcp.name) ? { mcp: row.mcp } : {}),
        }
      }
      return {
        ...topic,
        steps: topic.steps.map((s) => ({ ...s, ...(s.tool ? { open: route(s.tool) } : {}) })),
        more: topic.more.map(route),
      }
    }
    return {
      groups,
      topics: filter(a.search, a.group).map(({ group, id, title, summary }) => ({
        id,
        group,
        title,
        summary,
      })),
    }
  }
  return { groups, topics, shortcuts, filter, guide }
})()
