<div align="center">

<img src="desktop/app.png" width="112" alt="Cellfolio logo">

# Cellfolio

**Illustrate a biological pathway, diagram a neural network or plot a model’s performance. Edit the figure in one workspace.**

Combine editable illustrations, graphs and captions on a single page. Start with one of 25 templates or assemble panels from existing projects.
Draw a membrane around a vesicle, trace an image into a reusable vector icon or import a protein from a molecular viewer. Export the finished figure with its artwork credits.

![Version](https://img.shields.io/badge/version-2.10.0-6947dc)
![Platforms](https://img.shields.io/badge/desktop-macOS%20%C2%B7%20Windows%20%C2%B7%20Linux-lightgrey)
![Library](https://img.shields.io/badge/library-6%2C432%20icons-008784)
![Node](https://img.shields.io/badge/Node.js-22.13%2B-438746)
[![MCP](https://img.shields.io/badge/MCP-6%20tools-5144aa)](#connect-an-assistant)

[Quick start](#quick-start) · [Assembly](#assemble-a-figure) · [Graphs](#scientific-graphs) · [DNA](#dna-brushes) · [Icon parts](#edit-icon-parts) · [Vector tools](#vector-tools) · [Machine learning](#machine-learning) · [Precision layout](#precision-layout) · [Affinity](#affinity-projects) · [Gallery](#gallery) · [Editing](#editing) · [Assistant](#connect-an-assistant) · [Artwork and credits](#artwork-and-credits)

</div>

<p align="center"><img src="docs/images/icon-libraries.png" width="1060" alt="Cellfolio with Bio icons, ML icons and My icons together above the library"></p>

## Quick start

With [Node.js](https://nodejs.org/) 22.13 or newer, run the browser editor directly from the repository. The artwork, fonts and editor are included.

```sh
git clone https://github.com/Jetzu/Cellfolio.git
cd Cellfolio
npm start
```

Open [Cellfolio on this computer](http://127.0.0.1:4173). Choose **Layout → Templates → CAR-T cell recognition** and click the T cell. The selection bar shows its name, hue, rotation and opacity. Change a label with a double-click, then choose **Export → SVG**. Use **File → Save project file** to keep an editable copy.

For the desktop app, follow the [Mac, Windows and Linux build guide](desktop/README.md). Desktop adds in-app chat, a connection to running molecular viewers and a local project folder. Drawing, searching the built-in library and exporting work offline.

The **Icons** switcher contains **Bio icons**, **ML icons** and **My icons**. Open **Templates** from the home page or from **Layout** in the editor.

## Assemble a figure

Choose **Layout → Assemble figure** or open the [editable example](examples/figure-assembly.cellfolio) with **File → Open project**. Try a DNA diagram above two plots, a grid of four graphs or your own selected artwork with two plots below. Give the figure a title and caption, choose a palette and preview the layout. Cellfolio creates a new project and keeps the original in Projects.

<p align="center"><img src="docs/images/figure-assembly.png" width="1060" alt="Editable three-panel figure with paired DNA strands, an interval band and a box plot"></p>

- **Combine projects.** Choose **Layout → Place figure**. Pick a draft, a saved project or a local Cellfolio file. Place a copy in the center or in one half of the canvas. Groups, chart data and brush settings travel with the copy.
- **Unify labels.** In **Text → Format text boxes**, set a common typeface, spacing or color. Scale sizes by a percentage to keep panel letters larger than captions. **Find and replace** matches case in unlocked, visible text boxes. Use **Ω** while typing to insert symbols such as μ, Δ and ±.
- **Finish individual details.** Right-click a graph or DNA drawing and choose **Expand to editable layers**. Check the preview before applying. You can now move a label, recolor a single base or edit an individual line. The original remains hidden in **Layers**. Changes to expanded shapes are independent of the original data.
- **Export for print.** Choose **Export → Publication PNG**. Set the width in millimeters and the resolution in dpi. Check the pixel dimensions before downloading. The PNG includes print resolution metadata. Use SVG for vector output and save the Cellfolio project to retain editing controls.

## Scientific graphs

Open **Graphs**, choose a plot, then paste a spreadsheet range with a header row or open a CSV or TSV file. Double-click an existing graph to change its data, axis limits, series colors, type size and line weight. **Add a color key** creates a separate group of swatches and text labels.

| Graph | Table format |
| --- | --- |
| Line or scatter | Numeric x followed by one to four numeric series |
| Grouped or stacked bars | Category followed by one to four values. Stacked values must be nonnegative. |
| Heatmap | Row name followed by up to 12 values, with one column name per value |
| Box or strip plot | Group and one observation per row. Repeat group names for replicates. |
| Paired observations | Subject identifier followed by two to four measurements in order |
| Error bars | Group, estimate and symmetric error magnitude |
| Interval band | Increasing x, estimate, lower limit and upper limit |

All example data are synthetic. Box plots use linearly interpolated quartiles. Whiskers end at the most extreme observations within 1.5 interquartile ranges of the box. Hiding points keeps outliers visible. In strip plots, the horizontal line marks the median. Error bars and interval bands use the values you supply. Identify the interval or error measure in the label or caption.

<details>
<summary>Preview the graph editor</summary>
<img src="docs/images/scientific-graphs.png" width="960" alt="Box plot editor with group and observation columns, axis limits, colors and a median toggle">
</details>

## DNA brushes

Open **Brushes → Base pairs**, choose a line, arc, ring or freehand path and drag on the canvas. Try the [editable DNA style sheet](examples/dna-brushes.cellfolio) to compare letters, color blocks, beads, a helix, a ladder and a single strand.

<p align="center"><img src="docs/images/dna-styles.png" width="960" alt="Six DNA brush styles on an editable page"></p>

Double-click a drawing to edit it. Drag a colored square to shorten one strand, or enter the number of bases to trim from its start or end. The other strand stays in place. Blue points reshape the path. **Blunt ends** resets all four ends. Closed rings have no exposed ends, so open the ring to adjust them. Set backbone and base colors independently or switch off base coloring. Letters show a repeating illustrative pattern.

<details>
<summary>Preview independent strand trimming</summary>
<img src="docs/images/dna-trim.png" width="960" alt="Strand A trimmed by three bases at the start and strand B by four bases at the end">
</details>

## Edit icon parts

Open the [T cell and IgG example](examples/icon-parts.cellfolio) with **File → Open project**. Double-click the T cell, or select it and choose **Edit parts**. Pick **Nucleus** in Layers. Drag a corner to resize it, then use a color overlay to change its tint while keeping the texture. **Apply changes** updates the figure. Undo restores the previous version.

<p align="center"><img src="docs/images/icon-parts.png" width="1060" alt="T cell with its nucleus selected, named layers on the left and shade, border and size controls on the right"></p>

- **Select a detail.** Double-click inside the preview or choose **Show individual shapes**. Shift, Option, Ctrl or Command adds or removes parts. **Same color** selects matching paint. Use the eye and lock controls to manage individual layers.
- **Adjust the drawing.** Drag a part or use the arrow keys to move it. Use the top handle to rotate. Set the dimensions in the icon’s own coordinates. Adjust shade, saturation, opacity, gradients and borders. Select a single curve to edit its nodes.
- **Reuse an edit.** Select matching icons before editing, or check **All matching icons**. **Save to My icons** stores an editable local variant. **Separate to canvas** moves the selected detail onto a separate layer. Use **Reset icon** to revert to the library drawing.

Search **editable antibody** or open the [eight antibody schematics](examples/antibody-parts.cellfolio). Try selecting one Fab arm and then a single variable domain. The drawings are schematic and use different scales.

<p align="center"><img src="docs/images/antibody-parts.png" width="960" alt="One Fab arm selected in the editor with controls for its heavy and light chains"></p>

Of the 6,432 library drawings, 6,002 have multiple shape elements and 430 have one. Named biological groups are available on selected illustrations. Other icons expose the original paths, shapes or color groups. Embedded raster regions remain images. Traced icons and protein drawings also support part edits. If you move parts outside the original icon bounds they can be clipped. Separate a part first to move it freely on the canvas.

## Vector tools

Use the **Pen tool** to place nodes. Drag as you place a node to draw a curve. Edit a rectangle, ellipse or existing curve with **Nodes**. Drag handles independently with Option or Alt, click a segment to add a node, or switch between smooth points and corners.

<p align="center"><img src="docs/images/curve-editor.png" width="960" alt="Bézier nodes and handles on an editable closed path"></p>

| Tool | How it works |
| --- | --- |
| **Combine shapes** | Select overlapping rectangles, ellipses or closed curves. Right-click for Union, Subtract, Intersect or XOR. Subtract cuts the upper shapes out of the bottom shape. Undo restores the source objects. |
| **Layer effects** | Use the selection bar or right-click. Preview blend modes, blur and drop shadows. Shapes also support two-color linear and radial gradients. |
| **Transform selection** | In Layout, scale or rotate around one shared center, each group's center or each object's own center. |
| **Pattern brushes** | Edit parts of the repeating motif. Separate the brush into icons to customize one copy. |

Keep a `.cellfolio` project to preserve part edits, geometry and effects. SVG viewers and other editors vary in how they handle filters and blends.

## Machine learning

Open **Icons → ML icons → Templates** and choose [U-Net](examples/ml/unet.cellfolio). Change the feature dimensions, move the stages or replace the labels. To start from individual pieces, drag from **342 ML icons** or search for a term like `KV cache`, `patch merging` or `graph readout`.

<p align="center"><img src="docs/images/ml-solid.png" width="1060" alt="Editable U-Net diagram with three skip paths between encoder and decoder blocks alongside the ML icon library"></p>

| Tool | What you can build |
| --- | --- |
| **Block** | Choose from 297 layer and operation labels or type your own. Add dimensions, set the color and stack up to eight layers. |
| **Block style** | Try the [solid U-Net](examples/solid-blocks.cellfolio). Use the stage palette or pick one color. Labels switch to black or white for contrast. [Preview the controls](docs/ml.md#choose-a-block-style). |
| **Network** | Enter a sequence like `5, 8, 6, 2` to draw a connected network. Ungroup it to move neurons individually. |
| **Chart** | Paste a spreadsheet range or import CSV or TSV. Choose from [ten graph types](#scientific-graphs). Double-click a plot to edit its data. |
| **Templates** | Start with one of 16 editable figures, including [LoRA](examples/ml/lora.cellfolio), [ViT](examples/ml/vit.cellfolio), [image–text contrastive learning](examples/ml/clip.cellfolio) and [model evaluation](examples/ml/model-metrics.cellfolio). |

<p align="center"><img src="docs/images/ml-charts.png" width="1060" alt="Four editable plots showing training loss, model comparison, a confusion matrix and predictions using synthetic values"></p>

The chart examples contain synthetic data. See the [illustrated guide and paper references](docs/ml.md) or browse [all 16 example projects](examples/ml). Run `node scripts/export-ml.mjs` to create a searchable offline gallery and 315 individual SVG files in `output/Cellfolio-ML`.

## Precision layout

**Layout → Layout guides** previews rows and columns with a common margin and gutter. Add custom horizontal and vertical lines at exact coordinates. With Smart guides on and Snap to grid off, drag an object near a guide to snap its center or edge into position. Hold Ctrl or ⌘ to bypass snapping. Guide settings stay in the project and never appear in the exported artwork.

<p align="center"><img src="docs/images/layout-guides.png" width="960" alt="Column and row guides with a margin, gutters and three custom lines"></p>

| Tool | Try it |
| --- | --- |
| **Arrange → Transform** | Pick one of nine reference points. Pin the center to resize a graph in place, or pin a corner to rotate a label around it. The reference applies to numeric edits. |
| **Arrange → Align to** | Select two or more objects and use the first or last selection as the alignment reference. The same choices appear on right-click. |
| **Arrange → Select matching** | Select one object, then choose a property such as typeface, fill, graph type or DNA style. Selecting a match includes its group. |
| **Layers** | Select related objects, assign a color tag and filter by that color, name or type. **Select matches** skips locked and hidden objects. Tags leave the artwork colors unchanged. |
| **Copy style / Paste style** | Reuse a graph’s colors and line settings while retaining the target data and axis limits. Copy a DNA style without changing the target strand lengths. |

<details>
<summary>Preview layer tags and transform controls</summary>
<img src="docs/images/layer-tags.png" width="960" alt="Two chart layers selected with a blue tag filter">
<img src="docs/images/transform-origin.png" width="960" alt="Graph rotated ten degrees around its center">
</details>

## Figure layout

Select the artwork for each panel and group it. In **Layout → Figure panels**, choose the rows, columns, spacing and labels. Fit the selected groups into the grid in layer order, or start with empty frames. Every label, frame and object remains editable.

<p align="center"><img src="docs/images/panels.png" width="960" alt="Four-panel figure preview with lowercase letters, adjustable margins and spacing"></p>

| Tool | How to use it |
| --- | --- |
| **Scale bar** | Select an unrotated image. Enter the physical width of the visible field and the desired bar length in the same unit. Calibration is manual. Resize the bar and image together. |
| **Repeat selection** | Preview up to 100 copies with a horizontal or vertical offset, rotation and a scale change at each step. |
| **Rename layer** | Right-click an object to give it a name without changing the text on the canvas. |
| **Export selection** | Right-click a panel or group and save that part of the figure with a small margin. |

## Affinity projects

On Mac, choose **Layout → Affinity projects → Open in Affinity**. Use **File → Save As** in Affinity to save an `.af` project. In a browser, choose **Save layered SVG** and open the file in Affinity.

To bring changes back, export SVG from Affinity with text preserved. Choose **Layout → Open editable SVG** in Cellfolio. Check the preview and open a new figure or add the artwork as a group. Simple shapes, text and paths remain editable. Some effects and complex objects become images. Keep a `.cellfolio` copy for the original chart data, brush settings and connector relationships.

The desktop app also includes an optional [Affinity script for native file transfers](desktop/README.md#affinity-exchange). Affinity performs the conversion on your computer.

## Gallery

### Manage a collection of figures

The home screen shows the current canvas, earlier drafts and saved copies, including figures created through MCP. Search by name or sort by date. Open the **…** menu on a card or right-click it to rename, duplicate, download, export or move that figure to Trash. A duplicate has its own identity. Restore a discarded figure from **Trash**.

<p align="center"><img src="docs/images/gallery.png" width="960" alt="Project gallery with eight example previews and the per-figure actions menu open"></p>

### Turn an image into a vector icon

Choose **Icons → My icons → Image to icon**, or select an uploaded image and choose **Restyle**. The five previews use your image. Choose **Scientific** for a shaded illustration with an outer contour, **Flat color** for simplified fills, **Line art** for outlines or **Silhouette** for a single shape. **Original** keeps the pixels.

<p align="center"><img src="docs/images/restyle.png" width="960" alt="Five style previews of a T cell with a large vector preview, editable swatches and controls for detail and outline"></p>

Start with **Remove edge background** for a plain backdrop. Adjust tolerance until the edges are clean. Choose a palette or sample colors from the image, then click any swatch to change it. Toggle **Original** and **Styled** to check small features before saving. Tracing runs locally and can merge or omit fine details. Check scientific features against the source.

**Save icon** adds the result to **My icons**. Open the **…** menu there to download PNG, download SVG for a traced icon, or **Restyle as new icon** from the original image. The source stays in your local library. A figure contains the placed result.

### Draw a membrane along a path

Press **B** or open **Brushes**. Choose a line, arc, ring or freehand path and drag on the canvas. Start with one of 12 patterns or select a built-in icon and click **Brush**. The [example vesicle](examples/vesicle.cellfolio) opens as an editable figure.

<p align="center"><img src="docs/images/brush.png" width="960" alt="Vesicle with a lipid bilayer ring, draggable anchors and controls for pattern, size, spacing and angle"></p>

Drag a blue point to reshape the path. Click a white dot to add a point or Option-click a blue point to remove it. Switch the pattern, change size, spacing and angle, or flip the repeats to the other side. **Separate into icons** makes each copy independently editable. Older two-handle membrane and helix drawings remain editable under **Shapes**.

### Turn a structure into a protein icon

Open **Icons → My icons → Import protein**. Try the PDB code [1UBQ](https://www.rcsb.org/structure/1UBQ) for ubiquitin, or choose a local PDB file. Select a chain, rotate and tilt the structure, and adjust the palette and stroke width. **Save icon** adds it to your personal library and optionally places it on the canvas.

<p align="center"><img src="docs/images/protein.png" width="960" alt="Style protein dialog with a preview of the 76 alpha-carbon positions in ubiquitin, palette, angle, tilt and stroke controls"></p>

### Import an open ChemDraw or PyMOL view

Open **Icons → My icons** in the desktop app. These commands use the [local app connectors](desktop/README.md#local-app-imports).

- **ChemDraw** lets you choose an open drawing. Use **Entire drawing** for a complete scheme or **Selection** for the selected structure.
- **PyMOL → Current view** captures the full scene in the current orientation with a transparent background. **Protein icon** reads coordinates for the chosen object or selection and opens the Cα styling controls.

Preview a snapshot, then add it to the figure, save it to **My icons** or choose **Restyle**. Snapshots are PNGs. Import again after changing the source document.

**Manual transfer** is also available under **Import protein**. Select whole residues in the molecular viewer. In Cellfolio, choose **Manual** for PyMOL or **ChimeraX** and copy the generated command. Run it in the viewer's command line. Cellfolio reads the selected coordinates from a temporary local file and opens the styling preview. PyMOL uses the selection named `sele` in state 1. ChimeraX exports the current selection. The viewer's camera and surface rendering do not transfer.

The preview traces Cα positions from the first model, with a limit of 6,500 residues in the selected chains. Gaps longer than 5 Å break the trace. Colors separate chains or segments and shading conveys depth. These are schematic projections. Check the original structure for atomic contacts, ligands and secondary structure. Code lookup requires network access and a four-character entry available in legacy PDB format.

## Editing

### Resize freely or keep the aspect ratio

Choose **Arrange → Resize → Free** to change width and height independently. **Proportional** keeps the ratio when dragging a corner or typing a dimension. The same setting works on a single object, a group or a selection. Cellfolio remembers your choice. Hold Shift to reverse the corner behavior for one drag, or use a side handle to change only one dimension.

<p align="center"><img src="docs/images/resize.png" width="960" alt="The Arrange panel with Free selected and side and corner handles around a T cell"></p>

### Edit text directly on the figure

Press **T**, then click or drag to draw a text box. Double-click an existing label to edit it in place. Select characters to apply bold, italics, underline, subscript or superscript. In the example below, only the plus sign in CD8⁺ is raised. Font, size, color, alignment and line spacing apply to the whole box.

<p align="center"><img src="docs/images/text.png" width="960" alt="In-place editing of CD8 positive CAR-T cell with the plus sign selected and superscript enabled"></p>

Press **Enter** for a new line. Click outside the box or press **Ctrl/⌘ + Enter** to finish. **Escape** cancels the edit. Drag a side handle to wrap text at a different width without changing the font size. An edit counts as one undo step.

### Find an illustration

Open **Icons** and switch between **Bio icons** (6,090 illustrations) and **ML icons** (342 illustrations). Each collection keeps its search, filters and scroll position while you switch. Pin categories or topics and mark favorites with the heart. Cellfolio remembers the last library you used on this device.

**Bio icons** has 20 subject categories. **Cells** brings 479 entries together across collections. Choose **Simple cells** within that category to see 44 flat illustrations, including helper and cytotoxic T cells, dendritic cells, microglia and epithelial cells. **Cell structures** and **Membranes** contain components. **Proteins** includes receptors, transporters, antibodies and structure drawings. Search still recognizes original source categories. Pin any subject to keep it above the results.

### More controls

| To do this | In the editor |
| --- | --- |
| Select several objects | Hold Option, Alt, Control, Command or Shift while clicking to toggle individual objects. Drag right from empty space to enclose objects or left to include intersecting ones. Shift adds to a box selection and Option or Alt subtracts. |
| Align or distribute | Right-click the selection to align edges or centers relative to the selection or canvas. Use **Arrange** for fixed gaps, exact dimensions, coordinates and angles. |
| Copy, rotate or group | Option-drag or Alt-drag to duplicate. Drag the round rotation handle with Shift for 15° steps. Press Command-G or Ctrl-G to group or ungroup. |
| Connect a pathway | Select two objects and choose **Connect with arrow**. The endpoints follow the objects. Choose an open tip, double arrow or inhibition bar. |
| Find artwork | Search **Icons** by name, synonym or PDB ID. Pin the categories you use most. The initial shortcut list is empty. |
| Crop an icon or image | Choose **Crop**. Use a rectangle, ellipse, rounded frame, hexagon, diamond or custom polygon. Drag the handles or use a square or half-frame preset. **Reset crop** restores the full image. |
| Change the viewing angle | Enter a rotation in **Arrange**. Use **Slant** for a horizontal shear of up to 55° in either direction, or flip either axis. |
| Reuse an image | Open **Icons → My icons → Image to icon**. Compare the styles, adjust the palette, then save an icon or place it directly on your canvas. |
| Compare layouts | **Build** previews two to eight steps as a pathway, comparison, grid or cycle. Change an icon by clicking its thumbnail. |
| Prepare a figure | Hide or lock objects in **Layers**. Export SVG or PNG, print to PDF or save an editable `.cellfolio` project. Hidden objects are omitted from exports. |

## Connect an assistant

### In the desktop app

Open **Assistant**, select a signed-in Codex or Claude Code installation, and send a message. The desktop app launches the selected command-line client. One read-only MCP tool, `current_figure`, gives it a description of the selection or visible figure. A receipt indicates when it read that description. Use **Draft figure** to review labels and icons before opening an editable layout.

> *Compare the labels on the selected objects. Which ones could I shorten without losing their meaning?*

> *Draft a three-stage diagram of gene expression with DNA, RNA and protein.*

The connected provider receives your message and recent conversation. The tool can supply the figure title, dimensions and up to 40 objects with labels and positions. Image pixels and raw structure files stay local. Provider usage and data policies apply. Switching figures clears the in-app conversation. Compatible Macs can also use Apple Intelligence, and the desktop app can use downloaded Ollama models.

### From Codex, Claude Code or another MCP client

The separate project server exposes six tools for working with saved figures. To connect the **browser editor's** project folder, run one of these commands from the repository root.

```sh
codex mcp add cellfolio-local -- node "$PWD/scripts/stdio.mjs"
# Or, for Claude Code
claude mcp add --transport stdio cellfolio-local -- node "$PWD/scripts/stdio.mjs"
```

For the **Mac desktop** project folder, use the installed executable instead.

```sh
codex mcp add cellfolio-desktop -- /Applications/Cellfolio.app/Contents/MacOS/Cellfolio --mcp
```

Other stdio clients, including Claude Desktop, can launch `node` with the absolute path to [scripts/stdio.mjs](scripts/stdio.mjs) as the sole argument, or launch the desktop executable with `--mcp`. Restart the client after registering. Keep the local browser editor running to open its project links.

> *Use Cellfolio to search for T cells, B cells, macrophages and dendritic cells. Create a four-cell comparison in teal and give me the editable link.*

| Tool | What it returns |
| --- | --- |
| `search_icons` | Matching IDs, names, artists and licenses |
| `list_templates` | The 25 starter figures and their IDs |
| `create_figure` | A new figure built from a template, labeled steps or individual objects |
| `list_figures` | A page of saved figures, newest first, excluding Trash |
| `get_figure` | Editable object IDs and properties, excluding uploaded pixels and structure paths |
| `revise_figure` | A separate revision linked to the original figure |

## Artwork and credits

The 6,432 built-in illustrations come from five collections. Cellfolio includes no BioRender artwork. The [catalog](public/data.js) records source information for imported artwork. The [original drawings](public/art.js) are generated in the editor.

| Collection | Icons | Origin |
| --- | ---: | --- |
| [Reactome](https://reactome.org/icon-lib) | 2,569 | [Individual illustrations](https://github.com/reactome/reactome_illustrations/tree/main/icons) by the credited artists, CSHL, OICR and EBI. [CC BY 4.0](https://reactome.org/license). |
| [Bioicons](https://bioicons.com/) | 2,520 | [Source SVGs](https://github.com/duerrsimon/bioicons/tree/main/static/icons) under the license of each contribution, including CC0, CC BY 3.0 and CC BY 4.0. |
| [Health Icons](https://healthicons.org/) | 727 | Recolored [CC0](https://creativecommons.org/publicdomain/zero/1.0/) illustrations. |
| [Protein Data Bank](https://www.rcsb.org/) | 169 | Cellfolio vector projections of selected chains or complexes from [these PDB entries](desktop/accessions.txt). |
| Cellfolio | 447 | Original drawings, including [315 ML icons](public/ml-art.js), 44 simple cell designs, eight antibody formats and eight brush motifs. |

**File → Artwork credits** gives you a list for the current figure. SVG exports include credits in the description. Keep the credits with PNG and PDF exports, identify your modifications and check the license for each illustration before publication. Cite the source structure when using a PDB-derived icon. Imported PNGs and some source SVGs contain raster artwork.

The pen, node and Boolean tools use [Paper.js](https://paperjs.org/) 0.12.18 under the [MIT license](public/paper-license.txt). Image tracing uses [ImageTracerJS](https://github.com/jankovicsandras/imagetracerjs) 1.2.6 under the [Unlicense](public/imagetracer.js). The bundled [Inter font](public/inter-license.txt) and [Lucide interface icons](public/lucide-license.txt) have separate licenses. Artwork licenses apply to their respective assets. Cellfolio is an independent project. The named databases, tools and services belong to their respective owners.

## Storage and privacy

Drafts and personal icons stay in the local app or browser profile. **Save copy** creates a snapshot accessible through the matching project server. Placed personal icons travel with the project. Removing an icon from the library leaves existing figures intact. Use a project file for backups, transfers and figures over the 8 MiB project-server limit.

The desktop folder is available under **File → Show Projects Folder**. The browser server binds to loopback and stores snapshots in `.figures/`. To change the browser location or port, set the same absolute `CELLFOLIO_DIR` and `PORT` in the editor and MCP processes. Desktop, browser and private hosted copies have independent storage.

## Render without opening the editor

Each command writes an SVG, an editable project and a credits file. Choose a new output prefix for each run.

```sh
npm run render -- examples/car-t.json output/recognition
npm run render -- examples/immune-cells.json output/immune
npm run render -- output/immune.cellfolio output/second-copy
```

See the [example inputs](examples), [layout definitions](public/layout.js), [SVG renderer](public/render.js) and [project and MCP schema](server/api.mjs).

## Development

```sh
npm ci
npm run check
```

The checks cover the editor geometry, artwork references, structure traces, gallery recovery, project isolation, command-line rendering and an MCP round trip. The build writes the hosted client and Worker to `dist/`. Local development requires no hosting credentials.

See [desktop builds and artwork imports](desktop/README.md) for packaging. For a private hosted deployment, supply your own ignored `.openai/hosting.json` with a project ID, an R2 binding named `BUCKET` and the MCP capability. Run the Worker behind a trusted gateway that replaces client-supplied identity headers. Keep project storage and deployment credentials out of version control.
