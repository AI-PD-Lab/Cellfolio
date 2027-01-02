<div align="center">

<img src="desktop/app.png" width="112" alt="Cellfolio logo">

# Cellfolio

**Draw the experiment, measure the images and plot the results in one editable figure.**

Cellfolio is a local scientific illustration and analysis workspace. Draw biological mechanisms and model architectures, work with microscopy stacks, fit curves and lay out a paper or a slide deck. Keep the source, measurements and figure together so you can revise a panel without rebuilding it.

[![Desktop](https://img.shields.io/badge/desktop-3.8.0-6947dc)](#quick-start)
![Source version](https://img.shields.io/badge/source%20version-3.9.0--dev-536785)
[![Artwork](https://img.shields.io/badge/icons-6%2C586-008784)](#artwork-and-credits)
[![Data methods](https://img.shields.io/badge/data%20methods-299-286ab1)](docs/reference/data.md)
[![Image tools](https://img.shields.io/badge/image%20tools-437-b24a79)](docs/reference/images.md)
[![MCP](https://img.shields.io/badge/desktop%20MCP-105%20tools-5144aa)](docs/mcp.md)

[Download](#quick-start) · [Gallery](#gallery) · [63 editable projects](docs/gallery.md) · [File exchange](#file-exchange) · [Assistant](#connect-an-assistant) · [Credits](#artwork-and-credits)

</div>

<p align="center"><img src="docs/images/workspace.png" width="1060" alt="Cellfolio with the Bio icons drawer and a three-panel figure showing two cells, their measured fluorescence traces and six frames of a simulated image stack"></p>

<p align="center"><a href="https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/cell-pair.cfpack"><b>Download this editable figure</b></a> · <a href="docs/guide.md">Follow the measurements from the image to the graph</a></p>

## Quick start

**Choose one installer for Cellfolio 3.8.0 from either column.** Both repositories offer the same files. No terminal is needed. The editor, image and statistics tools, icon library and on-device assistant work offline.

| System | [Jetzu](https://github.com/Jetzu/Cellfolio/releases/latest) | [AI-PD-Lab](https://github.com/AI-PD-Lab/Cellfolio/releases/latest) | Install |
| --- | --- | --- | --- |
| macOS 14+ | [Apple silicon](https://github.com/Jetzu/Cellfolio/releases/latest/download/Cellfolio-macOS-Apple-silicon.dmg) · [Intel](https://github.com/Jetzu/Cellfolio/releases/latest/download/Cellfolio-macOS-Intel.dmg) | [Apple silicon](https://github.com/AI-PD-Lab/Cellfolio/releases/latest/download/Cellfolio-macOS-Apple-silicon.dmg) · [Intel](https://github.com/AI-PD-Lab/Cellfolio/releases/latest/download/Cellfolio-macOS-Intel.dmg) | Open the disk image and drag Cellfolio to Applications. |
| Windows | [x64 installer](https://github.com/Jetzu/Cellfolio/releases/latest/download/Cellfolio-Windows-x64.exe) | [x64 installer](https://github.com/AI-PD-Lab/Cellfolio/releases/latest/download/Cellfolio-Windows-x64.exe) | Run the installer and open Cellfolio from Start. |
| Linux · DEB | [x64](https://github.com/Jetzu/Cellfolio/releases/latest/download/Cellfolio-Linux-amd64.deb) · [ARM64](https://github.com/Jetzu/Cellfolio/releases/latest/download/Cellfolio-Linux-arm64.deb) | [x64](https://github.com/AI-PD-Lab/Cellfolio/releases/latest/download/Cellfolio-Linux-amd64.deb) · [ARM64](https://github.com/AI-PD-Lab/Cellfolio/releases/latest/download/Cellfolio-Linux-arm64.deb) | Open the package and choose **Install**. |
| Linux · RPM | [x64](https://github.com/Jetzu/Cellfolio/releases/latest/download/Cellfolio-Linux-x86_64.rpm) · [ARM64](https://github.com/Jetzu/Cellfolio/releases/latest/download/Cellfolio-Linux-aarch64.rpm) | [x64](https://github.com/AI-PD-Lab/Cellfolio/releases/latest/download/Cellfolio-Linux-x86_64.rpm) · [ARM64](https://github.com/AI-PD-Lab/Cellfolio/releases/latest/download/Cellfolio-Linux-aarch64.rpm) | Open the package and choose **Install**. |

[Which file do I need?](docs/install.md) · [First open](docs/install.md#first-open) · [Jetzu checksums](https://github.com/Jetzu/Cellfolio/releases/latest/download/SHA256SUMS.txt) · [AI-PD-Lab checksums](https://github.com/AI-PD-Lab/Cellfolio/releases/latest/download/SHA256SUMS.txt) · [Component licenses](docs/credits.md)

The Mac build has a local signature and has not been notarized. The Windows and Linux packages are unsigned. In version 3.7 and later, use **Help → Check for Updates** to look for a newer installer.

The current source includes **Compare graphs**, synchronized image playback, live corner and stroke controls, [painted layer and effect masks](docs/illustration.md#paint-an-editable-mask) and [editable protein cutaways](docs/illustration.md#make-a-protein-cutaway). These features and their example projects require the development build. See the [3.8.0 guide](https://github.com/AI-PD-Lab/Cellfolio/blob/v3.8.0/docs/guide.md) for the installed edition.

**Looking for 3.6.0?** Get the [3.6.0 installers on AI-PD-Lab](https://github.com/AI-PD-Lab/Cellfolio/releases/tag/v3.6.0) or [on Jetzu](https://github.com/Jetzu/Cellfolio/releases/tag/v3.6.0).

**Already have Cellfolio?** Choose **Home → Templates**, search for **paired cells** and open the [paired cells example](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/cell-pair.cfpack). Double-click a cell to adjust the illustration or double-click the plot to see the series. Open the image strip in **Image Lab** to inspect both measurement regions and all 26 frames.

<details>
<summary>Run the editor from source</summary>

Start with [Node.js](https://nodejs.org/) 22.13 or newer.

```sh
git clone https://github.com/Jetzu/Cellfolio.git
cd Cellfolio
npm start
```

Open [127.0.0.1:4173](http://127.0.0.1:4173). The standard editor includes the artwork, quick charts, vector tools, templates and project gallery. The [science setup](desktop/README.md#local-science-engine) adds local statistical analysis, Image Lab and extended file import. The [desktop build](desktop/README.md) adds connected chat and app exchange.

</details>

Use **⌘ K** or **Ctrl K** to find a tool, pin a favorite or assign a shortcut. **Guide** opens 32 task walkthroughs. **Installed tools** shows which calculations, filters and connected commands are available on this computer.

## Gallery

### Build a figure from measurements

Panel **c** in the [example](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/cell-pair.cfpack) is a simulated time series. Two circular regions define the measurements. The worksheet contains one row per region per frame. The graph draws both traces from that worksheet. Change a measurement and the linked series updates.

<p align="center"><img src="docs/images/measure-stack.png" width="930" alt="Image Lab showing the two circular measurement regions, histogram, Magma color map and 26-frame time slider"></p>

<details>
<summary>See the linked graph and the six-frame strip</summary>

<p align="center"><img src="docs/images/linked-graph.png" width="900" alt="Graph series editor with plotted means and the read-only measurement table"></p>
<p align="center"><img src="docs/images/image-panels.png" width="900" alt="Panel grid showing every fifth frame from the simulation"></p>

</details>

### Trace a moving signal

Open [Motion along a path](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/motion-along-a-path.cfpack) and double-click the image strip. In **Image Lab → Plots**, select a kymograph and choose **Edit scan**. Move a trace anchor to see how it changes the measured velocity. Each channel has its own measurement table, graph and linked caption.

<p align="center"><img src="docs/images/motion-map.png" width="930" alt="Three frames of a simulated movie and two distance–time plots showing signals moving in opposite directions along the same curve"></p>

In the development build, open [Follow moving signals](docs/steps.md#revise-playback-in-chat) and ask **“Play this image with both graphs at 5 fps.”** Try **“Reverse it and show only frames 5 to 30.”** Choose **Review playback** to check the graph markers against individual frames before saving.

### Assemble a publication figure

Open the [editable panel example](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/paired-panels.cfpack) and choose **Layout → Assemble figure**. Drag panels into a new order, span rows and columns, and fit the page to the artwork. Change the measured region in panel **c** to update the graph in **b**.

Choose **Images → Picture frame** to give a photograph, micrograph or icon a fixed place on the page. Rotate the contents independently, swap one image for another or keep the frame empty while arranging the layout.

<p align="center"><img src="docs/images/assembled-panels.png" width="930" alt="Editable cell, graph and microscopy panels with a live preview, panel thumbnails and print sizes"></p>

### Draw cells, complexes and membranes

Choose **Bio icons** for 6,244 illustrations. Start with one of 154 adjustable designs, then change the structure, palette, stroke or individual parts. [Paint individual wells or whole ranges](docs/illustration.md#draw-labware-and-paint-wells) and adjust the liquid level in a tube by dragging. Use a [gradient overlay](docs/illustration.md#color-a-layer-with-a-gradient) to shade a drawing while retaining its separate fills. Make a reusable group of details inside an icon, save a variant to **My icons** or save an entire annotated panel as reusable artwork.

<p align="center"><img src="docs/images/illustration-studio.png" width="930" alt="Illustration studio controls for cell shape, surface projections, the nucleus and granules"></p>

[Brush studio](docs/illustration.md#draw-a-biological-brush) includes 73 editable designs for membranes, nerves, cell junctions, extracellular matrix and other structures. Bend or cut a brush anywhere along its path and [edit individual repeats](docs/illustration.md#change-a-single-repeat). [Reshape a motif](docs/illustration.md#reshape-a-motif) to bend one lipid tail, widen a row of heads or adjust the wall of a single channel. Enter the letters on one strand and adjust the four ends independently. Select artwork to [make a pattern brush](docs/illustration.md#make-a-pattern-brush), then edit individual repeats. [Symmetry](docs/illustration.md#draw-in-symmetry) keeps reflected strokes linked to the original.

<p align="center"><img src="docs/images/pattern-studio.png" width="930" alt="Pattern Studio showing fourteen individual blood cells and a second editable brush for the vessel wall"></p>

<p align="center"><a href="https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/circulating-cells.cfpack">Open the editable vessel example</a></p>

<p align="center"><img src="docs/images/dna-styles.png" width="860" alt="Six editable DNA drawings with paired and unpaired strands"></p>

[Illustration and layout guide](docs/illustration.md) · [Shape individual corners](docs/illustration.md#shape-individual-corners) · [Adjust one edge of a stroke](docs/illustration.md#adjust-one-edge-of-a-stroke) · [Shape, brush and illustration presets](docs/reference/artwork.md)

[Warp the membrane as a group](docs/illustration.md#warp-several-layers-together) with a smooth mesh or four curved edges. [Download the 14-layer example](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/lessons/warped-membrane.cfpack) to try it.

### Present the figure in steps

Open **File → Figure steps** to reveal a mechanism, trace a graph or move a group along an editable curve. Ask the assistant to “Reveal this figure in steps”, then change the timing in the same chat. Export a short animation, slides or a page for each step.

<p align="center"><img src="docs/images/cell-steps.gif" width="920" alt="Six steps reveal a cell, draw the membrane and show the paired bases in a DNA strand"></p>

[Try the step editor](docs/steps.md) · [Download this editable figure](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/cell-detail.cfpack) · [Follow a marker down a loss curve](docs/ml.md#show-how-a-model-changes)

### Keep a figure linked to its data

Open [Paired tasks](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/paired-tasks.cfpack) and edit one score in the Shape worksheet. The graph, estimate and confidence interval update together. The plots share their vertical range, even when a legend or longer axis labels take up more room. Choose **Match graphs** to change the link or arrange a row, column or grid.

<p align="center"><img src="docs/images/paired-tasks.png" width="930" alt="An editable three-panel figure of simulated paired scores, with sample sizes and intervals linked to the source data"></p>

[Try the worksheet edit](docs/graphs.md) · [Plan comparisons](docs/graphs.md#plan-comparisons) · [Plot survival and competing events](docs/graphs.md#study-time-to-an-event)

### Choose graphs together

Open **Graphs → Compare graphs** to see how the same worksheet looks as a scatter plot, a distribution or a set of traces. Choose up to six panels and change their order, labels and style. Edit the source once to update the linked page. **Reveal in order** adds a presentation step for each panel.

<p align="center"><a href="https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/signal-panels.cfpack"><img src="docs/images/compare-graphs.png" width="930" alt="Comparing grouped signals, separate panels, two overlaid measurements and a distribution in Cellfolio"></a></p>

[Try these simulated signals](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/signal-panels.cfpack) · [Choose columns](docs/graphs.md#compare-graphs) · [Revise the page in chat](docs/mcp.md#compare-graphs-in-chat)

[Measure peak areas](docs/graphs.md#measure-peak-areas) by dragging across a trace or selecting a peak. Adjust the baseline and thresholds, then place the measurements alongside the graph.

### Compare models and report uncertainty

Paste a table, import a `.pzfx` table or [rebuild a figure from a workbook](docs/graphs.md#rebuild-a-figure-from-a-workbook). Use **Help me choose** to explore suitable methods and check the variables. [Compare candidate equations](docs/graphs.md#compare-candidate-curves), test nested models, check individual residuals and calculate derived quantities. Keep estimates, uncertainty intervals and plots linked to the worksheet.

<p align="center"><img src="docs/images/curve-ranking.png" width="930" alt="Comparison of five candidate curves fitted to synthetic observations, with validation settings"></p>

[Leave one out](docs/graphs.md#leave-one-out) shows how a fitted curve changes when you omit a reading, a whole row or every measurement at a given X. [Check model stability](docs/graphs.md#check-model-stability) to see how often the leading equation changes, how the weighted curve varies and how accurately each model predicts omitted observations.

Use **Arrange results** to combine fitted curves, predictions and tables from one analysis. Each panel stays linked to the worksheet. [Try the three-page project](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/fit-results.cfpack) · [Layout controls](docs/graphs.md#arrange-results)

<details>
<summary>Equation gallery, derived values and multivariate plots</summary>

<p align="center"><img src="docs/images/compare-equations.png" width="900" alt="Searchable equation gallery with miniature curve shapes and a candidate list"></p>
<p align="center"><img src="docs/images/derived-parameters.png" width="900" alt="Derived quantities and intervals from fitted curves"></p>
<p align="center"><img src="docs/images/embedding.png" width="900" alt="A three-dimensional UMAP example with a continuous color scale"></p>

</details>

[Refit two curves](docs/graphs.md#refit-curves-and-inspect-uncertainty) and see how their estimates vary together across simulated samples. The [data catalog](docs/reference/data.md) includes 89 graph methods, 173 analysis methods and 37 transformation, simulation and planning tools. Check the study design, exclusions, model assumptions and fit diagnostics before interpreting an output.

### Inspect stacks, volumes and trajectories

Try any image tool in **Image Lab → Examples**, or type “Analyze particles” in the assistant and choose **Sample**. You can change the threshold, check which objects were counted and add the result as a separate image.

Open a [local OME-Zarr folder or ZIP](docs/guide.md#open-a-zarr-image), choose the resolution and preview several channels together. Save the processed stack with its calibration and channel settings.

Review slices and channels, calibrate an image, segment objects, edit tracks and [follow named regions across a stack](docs/guide.md#image-lab). [Draw, move and label annotations](docs/guide.md#edit-image-annotations) on any plane. Double-click a measurement to edit it or add a calculated column that updates with each image. Image Lab includes the [Lumen processing library](science/lumen/UPSTREAM.md) and 30 [built-in filters and measurements](tests/fixtures/README.md). All 437 operations run inside Cellfolio without installing another imaging program. The separate layer editor supports masks, paint, retouching, mesh warps and 104 adjustments and filters.

<p align="center"><img src="docs/images/volume.png" width="930" alt="Two-channel synthetic bead volume with rotation, density and clipping controls"></p>

<details>
<summary>Track editing and image layers</summary>

<p align="center"><img src="docs/images/image-example.png" width="900" alt="Changing a shadow on an editable layer in a simulated image"></p>

<p align="center"><img src="docs/images/track-editor.png" width="900" alt="Inspecting individual trajectories in a time series"></p>
<p align="center"><img src="docs/images/image-mesh.png" width="900" alt="Image layer with a movable warp mesh and sampling controls"></p>

</details>

**Large stacks.** [Open a range](docs/guide.md#open-a-range-from-a-large-stack) previews a plane from TIFF, BigTIFF or MRC. Zoom, pan, resize a crop, choose channels and step through slices or time points. Cellfolio loads the selected samples and keeps their spacing. For [multiresolution TIFFs](docs/guide.md#choose-a-stored-resolution), preview a stored overview and choose the resolution to import. [Volume maps](docs/guide.md#volume-maps) open in spatial XYZ order and can be saved as one MRC volume or a series.

[Image Lab guide](docs/guide.md#image-lab) · [Operations and layer effects](docs/reference/images.md)

### Diagram a machine learning model

Switch to **ML icons** for 342 components and 16 starter figures. Build a model from individual blocks or edit a template. Choose solid colors, outlines or a custom palette. Use branching arrows, editable links, repeated stages and auto-layout diagrams to keep a network legible as it grows.

<p align="center"><img src="docs/images/ml-solid.png" width="930" alt="An editable U-Net diagram with solid feature blocks and skip connections"></p>

[Build two linked learning curves in one chat](docs/ml.md#plot-accuracy-and-loss-in-one-chat) · [ML guide and paper references](docs/ml.md) · [All 18 editable ML examples](examples/ml)

### Add an editable equation

Choose **Text → Equation** and pick one of 24 examples. Insert a fraction, matrix or Greek letter, then edit the TeX in place. The [attention example](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/attention-equation.cfpack) pairs an editable formula with solid blocks. Double-click the equation to change the expression, size, color or accessible label.

<p align="center"><img src="docs/images/equation-editor.png" width="930" alt="The equation editor shows the attention formula, its TeX source, a gallery of examples and buttons for fractions, integrals and matrices"></p>

### Organize, review and publish

Switch between open figures in [tabs](docs/guide.md#work-across-several-figures). Copy a graph between figures with its source worksheets and keep a separate undo history in each one. Home shows project previews, folders, tags, favorites, drafts and saved copies. Use the menu on each figure to rename, duplicate or move it to Trash. Select multiple figures for batch actions. Inside a figure, use artboards, masters, linked text frames, tables, symbols and data fields. Pin review notes to a layer and compare earlier versions before restoring a change.

Use **Pages & references** to number a supplement, mark headings, build a contents page and link to a figure by name or number. Follow links in **Present figure** inside Cellfolio. [Try the illustrated guide](docs/guide.md#publish-a-linked-report) or export the finished pages to an interactive PDF or slide deck.

<p align="center"><img src="docs/images/projects.png" width="930" alt="Home gallery with project thumbnails, folders, labels and per-figure menus"></p>

<details>
<summary>Review, history and publication proof</summary>

<p align="center"><img src="docs/images/review.png" width="890" alt="Review thread pinned to a cell in a figure"></p>
<p align="center"><img src="docs/images/history.png" width="890" alt="History browser with saved states and a preview of the selected version"></p>
<p align="center"><img src="docs/images/publication-proof.png" width="890" alt="Checking artwork contrast under simulated color vision conditions"></p>

</details>

## Editable examples

**[Browse all 63 projects by preview](docs/gallery.md)**. Download a `.cfpack` and choose **Home → Open file**. Save a `.cellfolio` copy to keep your changes. The example measurements are simulated.

**[Browse nine editable workbooks](docs/workbooks.md)** to try all 299 data methods, 437 image operations and 104 layer effects. Start with [Choosing a graph](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/workbooks/choosing-a-graph.cfpack). Double-click the raincloud plot to edit the worksheet. To try it from a blank figure, type `/plot data:raincloud` in chat.

| Example | What to try |
| --- | --- |
| [Measure simulated spots](docs/one-chat.md) | Build a diagram, resize layers and plot measurements in the same conversation. |
| [Paired cells](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/cell-pair.cfpack) | Follow an image measurement through the worksheet to a line graph. |
| [Motion along a path](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/motion-along-a-path.cfpack) | Adjust two traces independently and compare signed velocities in a simulated two-channel movie. |
| [Paired tasks](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/paired-tasks.cfpack) | Edit the simulated scores to update paired changes, confidence intervals, site counts and common axes. |
| [The cell cycle](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/cell-cycle.cfpack) | Edit the lettering along each arrow and recolor individual parts of each cell. |
| [Three sampling windows](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/sampling-windows.cfpack) | Move a measurement region and play 45 simulated frames with a synchronized graph. |
| [Leave one out](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/leave-one-out.cfpack) | Compare a fitted curve with a second fit that leaves out one time point. |
| [Model stability](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/model-stability.cfpack) | Compare four equations on the same 1,000 samples and check prediction errors. |
| [Linked report](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/linked-report.cfpack) | Follow the contents to an editable drawing. Move a page and watch the references update. |
| [Editable panel grid](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/paired-panels.cfpack) | Reflow three panels or export each panel separately while keeping the measurements linked. |
| [Multi-panel figure](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/figure-assembly.cfpack) | Change a panel, label and chart without flattening the figure. |
| [Circulating cells](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/circulating-cells.cfpack) | Double-click a blood cell to edit its position, size or angle. Cut the vessel wall to expose a section. |
| [Directions and axes](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/directions-and-axes.cfpack) | Choose a 180° or 360° period, follow an interval through zero and inspect the same 48 headings in both plots. [Analyze angles](docs/graphs.md#analyze-angles). |
| [Motion fields](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/motion-fields.cfpack) | Change the length, color and width profile of vectors linked to a simulated grid. [Edit these plots](docs/graphs.md#compare-displacement-vectors). |
| [Signal retention](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/signal-retention.cfpack) | Compare two simulated time courses. Trace the contribution of each event and [check five test weights](docs/graphs.md#compare-survival-test-weights). |
| [Labels in motion](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/pinned-labels.cfpack) | [Pin labels to a drawing](docs/illustration.md#attach-a-label-to-a-structure) and keep them legible while the structure rotates. |
| [3D turntable](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/turntable.cfpack) | [Rotate a 3D drawing](docs/illustration.md#rotate-a-drawing-in-figure-steps) and follow the current model and angle in a live caption. |
| [Model comparison](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/model-comparison.cfpack) | Change the foreground and compare [five models in one frame](docs/illustration.md#compare-several-models-in-one-icon). |
| [Live masks](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/live-masks.cfpack) | Compare [brightness, hue and edge selections](docs/illustration.md#select-by-brightness-color-or-detail) on a cell. |
| [Strand details](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/strand-details.cfpack) | Change the shape, spacing and color of individual symbols on a helix or ring. |
| [DNA brushes](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/dna-brushes.cfpack) | Shorten one strand and move the path handles. |
| [T cell and IgG](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/icon-parts.cfpack) · [Eight antibody formats](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/antibody-parts.cfpack) | Recolor a group or change a single domain. |
| [Membrane motifs](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/membrane-motifs.cfpack) | Bend one lipid tail or reshape a whole layer. |
| [Vesicle](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/vesicle.cfpack) | Edit the membrane shape. |
| [Solid model blocks](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/solid-blocks.cfpack) | Adjust dimensions, feature labels, links and colors. |

## File exchange

| Task | Supported workflow |
| --- | --- |
| Package a complete project | [Resource manager](docs/guide.md#manage-resources-and-collect-a-project) shows print resolution, copies and measurements. Collect a `.cfpack` with all worksheets, retained images and optional artwork files. Open it directly in Cellfolio. |
| Retain full editability | Open a `.cellfolio` file directly. [Save](docs/guide.md#open-and-save-a-project-file) updates that file. **Save copy** keeps a separate version in Projects. |
| Publish artwork | Export SVG, PNG, PDF, artboards or named slices. Proof print size and inspect the actual file. |
| Play a stack and a graph | [Follow moving signals](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/follow-motion.cfpack) through 45 time points. [Link a graph](docs/steps.md#play-a-stack-and-a-graph-together) by time or depth and add a live caption. |
| Present a sequence | [Export figure steps](docs/steps.md#export-the-result) as MP4, GIF, animated PNG, WebP, PDF, PPTX or a ZIP of individual images. |
| Edit a slide deck | Import selected slides from a `.pptx` file. Export presentations with native tables and optional editable charts for compatible series. |
| Reuse a PDF | Select pages, crop and preview editable objects or preserve the appearance as an image. An optional PDF attachment can carry a complete Cellfolio project. |
| Exchange data | CSV, TSV, XLSX and PZFX tables. Inspect the imported values and exclusions. |
| Write scientific labels | [Find symbols and units](docs/illustration.md#insert-a-symbol-or-unit) by name or number. Keep small capitals, subscripts and superscripts editable. |
| Exchange artwork | [Open and save layered drawings](docs/illustration.md#layered-drawings) directly. [Expand individual curves](docs/illustration.md#edit-dense-vector-artwork) from dense artwork. Write `.af` pages with editable curves, labels and images, or share layered SVG, PSD and OpenRaster. |
| Draw molecules | [Sketch atoms and bonds](docs/illustration.md#draw-a-chemical-structure) or open SMILES, MOL, SDF, CDX and CDXML files. Keep chemical layers editable and reuse them as icons. |
| Illustrate proteins | Rotate [169 included protein drawings](docs/structure-sources.md) or style a [local PDB or mmCIF structure](docs/illustration.md#turn-a-structure-into-a-protein-icon). [Open saved molecular sessions](docs/illustration.md#open-a-saved-molecular-session). [Show a volume map](docs/illustration.md#show-a-volume-map), [draw a cutaway](docs/illustration.md#make-a-protein-cutaway) or [style individual ligands, ions and water markers](docs/illustration.md#choose-components-in-a-structure). |

File formats preserve different information. Keep the original projects and review imported effects and labels. Read the [compatibility notes](docs/guide.md#file-exchange-and-limits) before exchanging unpublished work.

## Connect an assistant

**In-app chat** starts on your device. Ask for a layout check, shorten selected captions or turn a sequence of labels into a diagram in the same conversation. [Compare three designs](docs/mcp.md#compare-three-designs), refine the draft in chat, [preview a graph or statistical result](docs/mcp.md#preview-a-result-in-chat) on a worksheet or find an image filter. **Skills** offers shortcuts for individual messages. Inspect the original and proposed layers side by side. One undo restores the previous figure. The full desktop build includes its own language model. You can connect another assistant if you prefer. [Try these examples](docs/mcp.md#in-app-assistant).

**Try a worked example.** Ask “Show me an example of a paired t test” or type `/example raincloud`. **Open copy** jumps to the matching page and selects the editable result. Search **Home → Templates** to browse the 53 included figures, workbooks and diagrams offline.

[Paste cells or attach a worksheet](docs/mcp.md#paste-cells-or-attach-a-worksheet), [revise a plotted series](docs/mcp.md#revise-a-graph-in-chat), [compare filtered pixels](docs/mcp.md#compare-an-image-in-chat), [trace an editable icon](docs/mcp.md#turn-an-image-into-an-icon) or [place a draft beside an existing graph](docs/mcp.md#place-a-draft-on-the-current-page). Review the inputs and preview the page before inserting a result.

[Make a complete figure in one chat](docs/one-chat.md). Measure 30 simulated spots, [plot the area of each object](docs/mcp.md#plot-measurements-from-a-preview) and draw the workflow above the results. Change the threshold to update the graph. [Download the editable figure](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/measuring-simulated-spots.cfpack).

**The project MCP server** works with saved copies. The development build exposes 105 tools. One of them, `edit_figure`, supports 95 editing operations. Ask a client to inspect the available methods, plan a multi-step edit, preview the result and save a new revision. Only connect trusted clients.

[Setup, example requests and privacy](docs/mcp.md) · [Full tool reference](docs/reference/mcp.md)

## Artwork and credits

The 6,586 included icons come from five collections. The [catalog](public/data.js) records credits for imported drawings.

| Collection | Icons | Origin |
| --- | ---: | --- |
| [Reactome](https://reactome.org/icon-lib) | 2,569 | [Individual drawings](https://github.com/reactome/reactome_illustrations/tree/main/icons) by the credited artists, CSHL, OICR and EBI. [CC BY 4.0](https://reactome.org/license). |
| [Bioicons](https://bioicons.com/) | 2,520 | [Source SVGs](https://github.com/duerrsimon/bioicons/tree/main/static/icons) under the license of each contribution, including CC0, CC BY 3.0 and CC BY 4.0. |
| [Health Icons](https://healthicons.org/) | 727 | Recolored [CC0](https://creativecommons.org/publicdomain/zero/1.0/) illustrations. |
| [Protein Data Bank](https://www.rcsb.org/) | 169 | Editable 3D illustrations of [these PDB entries](desktop/accessions.txt). [Source records and credits](docs/structure-sources.md). |
| Cellfolio | 601 | Original [drawings](public/art.js), [ML components](public/ml-art.js) and [adjustable schematics](public/bio-design.js). |

**File → Artwork credits** lists the sources used in the figure. Keep the credits with exported artwork, identify modifications, check each license and cite source structures. SVG descriptions can include source names. See [component notices](docs/credits.md) for software, fonts, Lumen and the optional science build.

The equation editor bundles [MathJax](https://github.com/mathjax/MathJax-src), local glyphs and [mhchemParser](https://github.com/mhchem/mhchemParser). See [third-party notices](public/equation-notices.txt).

Cellfolio is an independent project. The named applications, libraries and databases belong to their respective owners.

## Development

See the [build and test guide](desktop/README.md), [storage and sharing notes](docs/guide.md#storage-and-sharing) and [MCP reference](docs/mcp.md). For command-line rendering, use a fresh output path. The renderer writes an SVG, an editable project and a credits file.

```sh
npm run render -- examples/car-t.json output/recognition
npm run render -- examples/cell-pair.cellfolio output/paired
```
