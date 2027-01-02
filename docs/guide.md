[Cellfolio](../README.md) · [Download and install](install.md) · [Editable examples](gallery.md) · [Illustration and layout](illustration.md) · [ML diagrams](ml.md) · [Connected assistants](mcp.md)

# Working in Cellfolio

Start on **Home**. Pick a template to open a new draft, choose **Open file** for a local project or click a figure preview to continue editing. Open **Guide** for a searchable set of tasks. Each step links to the corresponding control. If a button needs a selection, the note under it tells you what to select.

<p align="center"><img src="images/quick-guide.png" width="900" alt="The guide on Home with a searchable topic list and controls for making a first figure"></p>

[Browse nine editable workbooks](workbooks.md) to compare plots, inspect statistical results or try an image effect. Each example includes simulated data or a saved image recipe.

## Find a worked example

Open **Home → Templates**. Filter by subject or search across all 72 starting points. **Browse methods** opens a searchable list of the examples in a workbook. Try typing `raincloud`, then click the matching result. Cellfolio opens page 18 of *Choosing a graph* and selects the chart. Double-click it to inspect the simulated observations. Your original project stays open in its own tab.

<p align="center"><img src="images/gallery-home.png" width="1040" alt="The Templates tab with six subject filters and editable examples"></p>

You can do this in chat too. Ask “Show me an example of a paired t test” and choose **Open copy**. For a particular tool, enter its full ID, for example `/example image:analyze.particles`.

<p align="center"><img src="images/gallery-chat.png" width="1040" alt="An editable raincloud plot with a matched paired test in the assistant"></p>

### More figures to try

**Analyze angles.** Opposite headings can cancel in a direction plot and reinforce each other in an orientation plot. Open [Directions and axes](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/directions-and-axes.cfpack) and [compare the two summaries](graphs.md#analyze-angles).

**Plot a vector field.** In [Motion fields](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/motion-fields.cfpack), the same worksheet drives two panels. Change the arrow shape or replace the displacement components. [Compare displacement vectors](graphs.md#compare-displacement-vectors).

**Compare survival curves.** Open [Signal retention](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/signal-retention.cfpack) to explore two simulated time courses. Mark a sample as censored and watch the curve, score, summary and [test comparison](graphs.md#compare-survival-test-weights) update.

**Label a structure.** Open [Labels in motion](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/pinned-labels.cfpack) and double-click the drawing on the right. In **Labels**, drag a caption or click a chain to [add a pointer](illustration.md#attach-a-label-to-a-structure). Open **Figure steps** and press **Play** to check the moving view.

**Rotate a drawing.** In [3D turntable](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/turntable.cfpack), select the large illustration and choose **3D turntable**. Drag the playback slider to compare the moving view with the five fixed references. [Change the order, camera or caption](illustration.md#rotate-a-drawing-in-figure-steps).

**Compare model drawings.** In [Model comparison](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/model-comparison.cfpack), double-click the large ribbon. In **Models**, switch the foreground and change a comparison line. [See how to keep models in one frame](illustration.md#compare-several-models-in-one-icon).

**Select colors or edges.** In [Live masks](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/live-masks.cfpack), select the top left cell and open **Appearance → Effects → Edit live mask**. Drag a point on the brightness curve. Select **Mask** to review the coverage. [Learn how to build a live mask](illustration.md#select-by-brightness-color-or-detail).

**Style part of a drawing.** Open [Strand details](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/strand-details.cfpack) and select the first drawing. Choose **Positions**, drag across the numbered strip on row A and change its symbol. Choose **In figure** to check the new style at page scale.

**Edit a circular diagram.** Open [The cell cycle](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/cell-cycle.cfpack). Double-click the words on an arrow and choose **Layout → Edit baseline points**. Drag a square or a handle, then apply the text. Select a cell and open **Edit parts** to recolor its nucleus or chromatin.

## Try a complete figure

Open the [paired cells project](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/cell-pair.cfpack). This example contains generated images and illustrative numbers. It has no experimental observations. Move the panels, restyle the graph and export the result. The desktop app can also rerun the measurements.

1. **Inspect the source.** Select the image strip in panel c and open **Image Lab**. The project embeds a 26-frame, 8-bit TIFF with two simulated objects. Use the time slider to inspect frame 11. The two circular outlines mark the measurement regions.
2. **Read the measurements.** Under **Steps**, inspect both **Measure Stack** operations. Each measures one fixed region over time. **Results** includes a row for each of the 52 measurements, with the region label, frame number and mean pixel value.
3. **Check the graph.** Return to the canvas. Double-click the graph in panel b. Both series read the same worksheet. X is `Frame`, Y is `Mean`, and the label filter selects either Cell A or Cell B. The point symbols and colors distinguish the traces.
4. **Inspect the image layout.** Select the image strip again. In **Image Lab → Edit grid**, choose the time axis, frames 1 through 26, every fifth frame, six columns. The figure uses a Magma display range of 0–240. The separate color key and frame labels are ordinary figure objects. Update them if you change the range or the selected frames.
5. **Keep a working copy.** Save a `.cellfolio` file. Use **Proof** before exporting an image or PDF. If you send the editable file to someone else, it includes the original simulated TIFF.

The plotted values come from the pixels in the measurement regions. Display brightness and the color map change the view. A processing step before a measurement can change its input values. The [example check](../tests/cell-pair.test.mjs) changes one region and verifies that only its trace changes.

<p align="center"><img src="images/linked-graph.png" width="920" alt="Two filtered series reading the same table of simulated measurements"></p>

## Open and save a project file

On desktop, double-click a `.cellfolio` file or choose **File → Open file**. **Save project** (⌘ S or Ctrl S) writes to that file. New figures and imported documents prompt for a location on the first save. **Save project as** (⌥ ⌘ S or Ctrl Alt S) writes a separate file and links subsequent saves to the new copy. **Show in Finder** or **Show in folder** locates the file. The desktop file picker accepts up to 128 MB per file.

**Draft** means the latest edits are in Cellfolio. Click **Save file** to update the file. If another copy changed on disk, keep both versions by saving under a new name. After restarting, reopen the file to edit the original. **Save copy to Projects** makes a separate version available through the local MCP server. The server cannot use the editor’s file handles. In a browser, saving downloads a new project file.

### Work across several figures

Open two or more figures to show tabs. Drag to reorder, double-click the active name to rename, or click the list at the left to search. On desktop use Ctrl Tab and Ctrl Shift Tab to switch. Each tab keeps its own selection, zoom, layers, conversation and undo history for the session. A running assistant request stops when you switch. Close a tab to keep its draft in Home.

Select layers and copy them into another open figure. Cellfolio places an independent copy and carries the source worksheets for linked plots, including upstream data. Review the copied worksheets before sharing the editable project. The system clipboard receives a layer description or selected text and a temporary reference. The data travels within Cellfolio.

## Assemble a figure

Try the [editable panel example](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/paired-panels.cfpack) in **Layout → Assemble figure**. The first two panels share a row. The sequence below spans both columns. The example uses simulated measurements.

1. Choose **New layout** to start a new figure. Select a project, an open tab, an artboard or the current selection. The folder button accepts project files, SVG, layered PSD and OpenRaster, or an image. You can also drop files on the layout window. **Add panel** adds the chosen artwork. **Replace panel** keeps the selected position.
2. Drag the thumbnails to reorder them. Select one to change its title, label, column span, row span, size and position. The layout buttons set an even grid, a wide or tall first panel, a column or a row.
3. Set the page size, print width, gap, margins, label style and starting letter. **Trim extra page height** reduces unused vertical space within the requested dimensions. **Keep a common scale** applies one fit factor to all panels before individual size adjustments. It does not calibrate different microscope magnifications.
4. **Include source data** copies original images and complete linked worksheets into the project. **Share worksheets across panels** keeps selections from the same source project linked. When exactly one copy of the measured image is present, its results can refresh graphs in other panels. Different source projects keep separate worksheets even if their names match.
5. **Create export slices** makes one named export area per panel. Create the figure and double-click a panel to work on its layers. Reopen **Assemble figure** to update the arrangement. Keep the top-level panel groups intact for layout edits. Use **Figure presets** in a new layout for the original graph and strand starters.

For an uneven arrangement, select **Custom positions**. Drag a panel by its center, drag an edge or corner to resize it, or enter its left edge, top edge, width and height as percentages of the page. The artwork keeps its proportions inside the frame. The guides use the page margin, gap and neighboring panels. Hold Option or Alt to ignore them. Hold Shift to move along one axis or to keep the frame proportions as you drag a corner. Press Escape to cancel a drag. Use the arrow keys to nudge the focused panel by one pixel or Shift and an arrow to move ten pixels.

**Apply layout** keeps each panel, its lettering and its export area together. Changing the page size scales the positions with it. Clear **Custom positions** to return to the grid.

<p align="center"><img src="images/custom-layout.png" width="930" alt="Panel editor with eight handles around a wide graph and two smaller panels below it"></p>

## Present a figure in steps

Choose **File → Figure steps** to reveal a diagram or graph. To bring in selected objects together, right-click and choose **Animate selection**. For motion along a curve, select the artwork and the curve, then choose **Follow path**. [Try the step editor and export an animation, pages or slides](steps.md).

## Publish a linked report

Open the [five-page illustrated guide](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/linked-report.cfpack). **File → Present figure** runs inside Cellfolio. Click **DNA brush styles** in the contents to jump to the drawing. Use the arrow keys to advance and Backspace to return. Press Escape to leave the presentation. The page list, link outlines and full screen controls are at the top.

<p align="center"><img src="images/pages-and-references.png" width="930" alt="Five artboards, a preview of the illustrated cover and controls for a live contents list"></p>

1. **Set page numbers.** In **Layout → Pages & references**, select a page and start a section. Use unnumbered for the cover. Restart the first numbered page at 1. Set the supplement prefix to S and restart it at 1. Section breaks stay with the page where they start.
2. **Add running text.** Select a header or footer, type a pattern and insert fields at the cursor. Apply it to the whole report, a section, a page or alternating pages. Running text hides on unnumbered pages. A level 1 heading updates the running heading. Outer and inner alignments alternate with the physical page position.
3. **Mark artwork.** Under **Headings**, select a layer in the preview or choose its name. Mark titles, figures, tables, equations, notes, index terms and bookmarks. Leave the display title empty to use a layer's text or name. Explicit reading orders come first. Other entries follow their position from top to bottom and left to right.
4. **Refer to a figure.** Under **Links & references**, attach a destination to artwork or insert a cross-reference. The generated text follows a page or layer as its number, label or position changes. Double-clicking ordinary text and rewriting it directly detaches a data field.
5. **Make a list.** Under **Contents**, select a collection. Include this page if its entries should appear. Use **Frame and range** for a start entry, limit and frame size. To continue after 20 entries, add a second frame starting at 21. Double-click an existing list to edit its style.
6. **Check and share.** Choose **Apply to figure** to commit the staged edits as one undo step. **Proof** flags unresolved references, truncated labels and overflowing lists. Check every page. For PDF or PPTX, enable **Keep links and navigation** to include clickable destinations. A PDF also includes printed page labels and heading bookmarks. A slide link goes to the target slide. Links to omitted pages are skipped.

External links can store a web address, DOI or email address. Present shows a copyable address and never opens it. Interactive exports include these addresses. A saved project and a PDF with the complete project attached always include the original link data.

## Manage resources and collect a project

Open **Images → Resource manager**. Click a row to see a placement or use the checkboxes to select several. The locator beside the resource name shows the layer on its page. **Go to layer** jumps to the actual object. Select **Needs review** to check missing images, low resolution and changes in aspect ratio.

<p align="center"><img src="images/resource-manager.png" width="930" alt="The resource manager lists placed illustrations across the document and shows two copies of a Fab antibody fragment"></p>

- **Print size.** Set the physical width of each artboard. Without one Cellfolio assumes 96 canvas pixels per inch. The resolution check uses the displayed image, frame zoom and crop. Under **Size & fit**, enter the desired pixels per inch. Cellfolio resizes each placement around its center. The image pixels stay unchanged.
- **Update several placements.** Choose **Select copies** to include all matching artwork on every page, including hidden layers. Library matches use the original icon key, so individual recolorings can be included. Embedded images match by content. **Replace** accepts a local image, a different placement or a built-in icon. **Replace several files** uses matching filenames in your selection. Review the matching count and preview before applying.
- **Measurements.** A new picture does not inherit measurements. If you choose to detach the old readings, the existing numbers stay in the document as independent data. To retain measurements with a source, edit that image in **Image Lab** and check its linked results.
- **Attribution.** Expand **Credits & alternative text** to record a name, creator, source, usage terms and a description. These supplement built-in library credits. Keep the credits with any standalone SVG you save.
- **Collect files.** Choose **File → Collect project**. A `.cfpack` is a ZIP containing the editable document, an inventory, credits, retained image files and worksheets. Optionally add page previews and a separate SVG for each illustration. The SVGs show individual placements without page rotation, projection or page masks. Built-in and synthetic sources are reconstructed from the project. Original images can include acquisition metadata.
- **Open the package.** Open a `.cfpack` in Cellfolio. This creates a draft from the embedded project. Save a `.cellfolio` copy to edit it. The package stays unchanged. Reference copies outside the project are never loaded as replacements.

**Share carefully.** Packages include every artboard, original data retained with images, hidden layers, comments and external addresses. Use a rendered export when a recipient only needs the finished image.

## Fit a picture to a frame

1. Choose **Picture frame** from **Images** or **Layout**. To use an existing photo, icon, rectangle or ellipse, select it and choose **Frame**. Double-click a frame to reopen it.
2. Choose a picture from disk, search for an icon, or copy artwork from any open figure. You can also drop an image or drag an icon onto an existing frame. The replacement keeps the frame position, size, rotation and border.
3. **Fill** covers the frame. **Fit** shows the entire picture inside the rectangular bounds. Curved edges still clip the corners. **Stretch** can distort the picture. **Fixed** sets an independent picture width in page pixels. Use the nine alignment points, drag to pan, scroll to zoom and double-click to center. The angle turns the picture inside its frame.
4. **Empty** keeps the frame. **Remove frame** keeps the positioned picture and removes the clipping boundary. The diagonal guides on an empty frame are editing aids. Publication checks flag any remaining empty frames.

Framing does not change the source samples or measurements. A calibrated bar follows the displayed pixels and hides if the picture no longer fills the frame. If a replacement would break a link to measurements, Cellfolio asks before keeping those results as independent data. To update the readings from the original source, edit the existing image in Image Lab instead.

## Find and arrange tools

- **Find** searches drawings, commands, shapes, brushes, data methods and image tools. Press ⌘ K on macOS or Ctrl K elsewhere. Pin frequently used results or bind an available letter to one of them.
- **Workspace** changes the order and visibility of the tool tabs. Resize the side panes, dock a panel, save a named workspace or import a layout. Hiding a tab leaves its actions available in Find.
- **Selection** starts with a click. Hold Shift, Option, Alt, Control or Command while clicking to toggle individual objects. Drag right from empty space to enclose artwork. Drag left to include anything the rectangle touches. Shift adds to a dragged selection. Option or Alt subtracts.
- **Right-click** the selection or press **Shift F10**. The top of the menu identifies the layer or number of objects. Set **Align to**, then align edges, center the artwork or distribute the objects. **More arrange options** gives precise coordinates, reference points and free or proportional scaling.
- **Type in the menu** to find a command for the selection. For example, type `trim` on a DNA brush or `stroke` on an ink drawing. Use the arrow keys to browse a group and Enter to choose. Escape closes a group or returns to the menu. Use the layer tree to select an object behind another one.

<p align="center"><img src="images/selection-menu.png" width="900" alt="Two selected circles with alignment controls at the top of the menu and the Curves and brushes commands open"></p>

- **Guide → Installed tools** reports the current version and capabilities. Export a tool list if you need to compare two installations. The list excludes project content and connection details.

<p align="center"><img src="images/installed-tools.png" width="860" alt="Built-in analysis and imaging tools with searchable command lists"></p>

## Typeset equations

Choose **Text → Equation**. The gallery includes 24 expressions from statistics, machine learning, mathematics and life sciences. The [attention example](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/attention-equation.cfpack) shows how the formula and model components fit together.

- Choose **Display** for standalone notation or **Inline** for compact limits. Enter TeX without delimiters, paste a formula, or select a gallery entry to replace the expression. Select part of the source before clicking a symbol to wrap the selection. Use the Style tab for bold, roman, calligraphic and blackboard lettering.
- Use the Structure tab for fractions, aligned steps, matrices and cases. For chemical notation type `\ce{H2O <=> H+ + OH-}`. The bundled renderer handles mathematical expressions. It excludes document commands, custom macros and external files. Unknown commands and unsupported glyphs show a message.
- Choose type size and color, and enter an accessible label. The preview fits its pane. Check the dimensions and print size below it. Use **Fit to page** to scale the expression to the drawing. To attach it to words, select the equation and text frame together and choose **Pin**.
- Double-click to revise the original formula. **Convert to curves** replaces the expression with editable path outlines. Undo restores the formula. Keep a project copy if you need to change the TeX later.

The project stores both the source text and numerical outlines. Opening or exporting a figure renders the stored geometry without running the source.

## Graphs and analysis

For a quick graph, open **Assistant** and paste cells into the message. Check the headings, choose **Attach to chat** and ask for a plot by column name. Try “Plot a line graph of Signal vs Time”. **Insert graph** adds a linked graph and the worksheet. You can also use the paperclip to [choose a worksheet from a file](mcp.md#paste-cells-or-attach-a-worksheet).

**Quick charts** use the compact table formats in the [illustration guide](illustration.md#scientific-graphs). **Combine series** draws multiple series from one or more worksheets. Choose the source, X and Y fields, series style and missing-value handling for each. Filter by group or split into separate series. The read-only indicator means the table has a source such as a measurement or formula.

Open **Data & graphs** in the desktop app. The [graph walkthrough](graphs.md) shows how to arrange paired panels, plan comparisons and display conditional event curves. To try the linked example, open [Paired tasks](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/paired-tasks.cfpack).

1. Paste a rectangle with column names, import a workbook or open a method's example. Verify the header, decimal separator, excluded values, data types and row count.
2. Use **Help me choose** or browse by question. Choose the design that matches the independent sampling units, pairing or repeated measurements. Check the assigned variables. Method suggestions cannot establish the design from the data alone.
3. Review the plot, numeric results, diagnostics, input notes and any warnings. Document exclusions and assumptions. For multiple comparisons, report the comparison family and adjustment. Define error bars and intervals in the caption.
4. Choose the items to place in the figure. Retain the source worksheet for recalculation. Apply a consistent graph style or save a custom one. Use small multiples for comparisons that need separate axes or scales.
5. Open an existing plot to change its inputs or style. Expanding it to ordinary layers creates artwork that no longer updates from the worksheet. Keep the linked graph when you need future recalculation.

<p align="center"><img src="images/small-multiples.png" width="880" alt="Grouped XY plots with a small-multiples layout and shared axis options"></p>

To see how one time point changes a curve, open [Leave one out](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/leave-one-out.cfpack). Double-click the first plot, choose **Setup → Edit omissions** and pick a case. [Read the four panels](graphs.md#leave-one-out).

The [data catalog](reference/data.md) lists the available methods, equation gallery and worksheet functions. For model comparison, use the same observations and response definition across candidates. Check convergence, bounds and residuals. Use an appropriate validation split when observations share a group. A low prediction error on a supplied example is a software demonstration.

<p align="center"><img src="images/heatmap.png" width="880" alt="A well plate heatmap with a masked entry and the color scale shown below the plot"></p>

## Image Lab

To [compare images in chat](mcp.md#compare-an-image-in-chat), paste or attach an image in **Assistant** and ask “Show an image histogram with 50 bins”. You can link the graph, place it with the original and change the filter order to recalculate the measurement.

**Try a tool on a sample.** Open **Image Lab → Examples**. Search for a tool, a layer effect or a simulated image. Choose **Analyze particles** to see a threshold and a count together, or **Long shadow** to adjust the shadow on a layer. In **Assistant**, type the same name and choose **Sample**. Each example opens independently of the selected image. You can change the settings, add the result as a new image or close the example. Opening another example replaces the current unsaved work in Image Lab.

<p align="center"><img src="images/image-example.png" width="1000" alt="Long shadow on a simulated image with editable layer controls"></p>

The [image catalog](reference/images.md) lists each operation and the implementation it uses. All 437 operations run in Cellfolio. The app includes 360 operations from the Lumen library and 75 Cellfolio operations. The **Layers** editor has its own set of adjustment and filter layers.

| To do this | In Image Lab |
| --- | --- |
| Inspect an image | Use **Open** or **Examples**. Check dimensions, axes, channel order, bit depth, units, display range and the active plane. |
| Measure a selection | Draw a region. Use the region manager for named regions and inspect the active slice or frame before measuring. Read the results table before placing it in the document. |
| Process a stack | Choose the scope. Check which channels, slices or frames the operation affects. Review the first and last planes and any excluded planes. |
| Compare channels | Change channel display colors and ranges, then use a panel grid for single channels and the merge. Preserve comparable display settings across conditions. |
| Track moving objects | Inspect the detection preview, review links across frames and correct trajectories in the track editor. Check gaps and merges against the source. |
| Review a volume | Switch between orthogonal sections, projections and 3D views. Verify voxel spacing before interpreting geometry or exporting a mesh. |
| Make a presentation copy | Use reversible layers and masks. Keep raw images and the processing record separately. Clearly distinguish illustrative editing from quantitative results. |
| Replay a workflow | Review the steps, regions and scale. Batch processing applies a common recipe to compatible sources. Inspect individual failures and results. |

**Fit a recording to an image.** In Image Lab open **Steps**, choose **Recordings → Examples → Fit regions to the image** and review the four measurement windows. **After my steps** reads the current result. **Replace my steps** reads the first input. The preview identifies the dimensions it used. Applying a recording creates editable steps with fixed coordinates. Translate again for another size or calibration. The reader can check dimensions again after a crop. For a change it cannot preview, start a second recording on the result.

**Choose inputs without editing text.** Open **Examples → Adjustable measurement rows**. On the **Inputs** tab, choose **Measure a row**, change the window count and select a shape. Clear **Keep regions** if you only need the results table. **Save chosen steps** writes the displayed choices as fixed commands. **Save .ijm** keeps the original text, including the other recording and the default settings.

![Recording inputs for four measurement regions and the list of translated steps](images/recording-inputs.png)

**Measure inside a selection.** Draw a rectangular selection, then open **Steps → Recordings → Examples → Columns inside a selection**. Choose **After my steps** to divide the current selection’s bounding rectangle. Choose **Replace my steps** to start with the source image. With no selection, the example uses the full image. If you draw an oval or a freehand shape, its bounding rectangle includes pixels outside the shape.

Move the **Columns** slider. The preview outlines each window on the current plane. Hover over a step or focus it with the keyboard to locate the corresponding region. Click a window to find its line. **Keep regions** adds a named copy of each window to **Regions**. Choose **Apply steps** and inspect the measurements. The preview is a guide to position. Check the processed image after applying the steps.

![Three adjustable measurement windows over the center of the image with the second window highlighted](images/recorded-regions.png)

**Record labels and measurements together.** In **Steps → Recordings**, choose **Label and measure two fields**. Set the destination before applying. This example replaces the annotation list and the Measurements table for the processed image. Check **Results** to see a mean for each field. Adjust the rectangles in the recording and apply it again to recalculate both rows.

**Attach a caption to an outline** places an ellipse, reads its bounds and draws a leader to the caption. Click **Annotation bounds** to see the line that uses the coordinates. If **Read pixels** appears, choose it to review a local copy. To run the same recording on different image sizes, use **Batch** from the recorder. Each image gets its own coordinates.

Finish a group of line segments with `Overlay.add` or `Overlay.show`. Overlay indices in a recording start at zero. Item numbers under **Regions → Edit** start at one. Use **Flatten** only when you want the visible plane, display colors and annotations combined in an RGB copy.

**Choose a threshold from the image.** Open **Steps → Recordings → Examples → Highlight bright pixels**. Set **Above mean (SD)** and optionally choose **Smooth first**. The recording reads the active plane or selection, then sets the lower threshold to the mean plus the chosen number of sample standard deviations, capped at the observed maximum. It uses the maximum as the upper threshold. Check which plane supplied those limits before applying the mask to a stack.

The green rows show the values used in the calculation. Click a row to jump to its line. For large inputs, choose **Read pixels**. Previews calculate on a private copy and leave the open image untouched. The resulting steps store the chosen numbers. Use **Fit to batch** to recalculate them independently for each input. **Include recorder readings as a table** adds those values to the ZIP and **Open tables**.

![Threshold calculated from the selected plane after smoothing](images/recorded-pixels.png)

**Read measurements already made.** Choose **Compare two strips** to measure the left and right quarters of the current bounds. The two means set a new display range. To reuse an earlier measurement in your own recording, choose **After my steps** and read its column with `getResult("Mean", nResults-1)`. The first Results row has index 0. **Replace my steps** starts a fresh table.

**Calculate a column from the measurements.** Open **Steps → Recordings → Examples → Rank four windows** on the sample image. The recording measures four windows and sorts a copy by mean intensity. In **Results**, choose **Measurements**.

1. Double-click the second label. Enter `Center left`, then choose **Apply**. For several changes, start with **Edit → Copy table** and work on a named copy.
2. Choose **Add column**. Select **Mean** under **Quick calculation on**, choose **Running mean**, then **Preview**. The first value equals the first mean. The second averages the first two means. Apply the step.
3. Add a column named `Integrated` with `col("Area") * col("Mean")`. Click column names to insert them. The units are area times intensity. For a sum of pixel intensities, use an area in pixels. Undefined values stay blank.
4. Choose **Edit → Sort descending** and select **Integrated**. The whole row moves. To calculate a running mean in this order, put the sort before the running mean in **Steps**. Open an earlier step to change its settings, or disable it to see its effect.
5. For a histogram or profile, choose **Copy to edit** in **Results**. This creates a separate table of plot values. The source graph stays intact. Use **Data & graphs** to plot the edited table.

![Results preview with a running mean and a menu of quick calculations](images/result-columns.png)

**Repeat a calculation on new images.** **Add column** evaluates its formula every time the recipe runs. Edits to a cell and values read by a recording become fixed entries in the translated steps. Use **Fit to batch** with the original recording to read each input again. In **Calculate signal totals**, the recording reads the measured area and mean and writes a sorted table of their products. Cellfolio stores these tables inside the image. No external files are read or written by a recording.

**Follow a set of regions.** Choose **Steps → Recordings → Examples → Follow named regions**. Set **Windows** to three and apply the recording. Cellfolio places equal-width sampling windows inside the current selection bounds or across the whole image. On the two-channel example with nine slices this gives 54 measurements.

1. In **Regions → Manage**, choose **Set group**, click windows 1 and 3, enter a group number and apply. Use the group button on your next edit to pick both. **Update** replaces a saved shape with a new drawing and keeps the original name and position.
2. Choose **Show names** to add the labels to the image preview. The outlines and names are a snapshot. Repeat this step after moving or renaming regions. **Hide outlines** removes that snapshot and keeps other annotations. The interactive guides in the Regions panel are separate.
3. In **Measure series**, choose window 3, then window 1. Set **Measure** to **All planes**, **Results** to **One row per plane** and clear **Append to measurements**. You now have 18 rows. `Mean1` follows window 3 and `Mean2` follows window 1. Use **One row per region** to include the name and saved list number on every row.
4. Choose **Results → Data & graphs** to plot the measurements. Keep channels and slices separate when comparing a time series. To repeat the measurement on new sources, start a batch from the original recording.

![Selecting two saved windows by group and previewing their names](images/region-series.png)

**Play the measurements.** Open [Three sampling windows](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/sampling-windows.cfpack) and start playback. Watch the line cross the graph as the moving spot passes each window. Double-click the image and edit a rectangle under **Steps**. After you apply the change, the measurements, graph and movie update together. If you change the number, order or sizes of the windows, review the legend, axis range and dimension labels.

**Work with detected objects.** Try **Review detected objects** on the simulated spots. The recording measures the objects, names the first few in scan order and assigns them to group 1. A uniform image yields no objects. The numbers follow detection order. They do not rank size or brightness.

**Ask in chat.** Select the image on the figure. Try “Measure regions 3 and 1 on every plane”, then “Use one row per plane”. The preview starts a fresh measurement table unless you ask to append. Review the table before applying the change or placing a copy.

**Fit one recording to several images.** Choose **Fit to batch** and add files or open sources. **Check steps** reads the first input in each set and calculates the steps for that set. It starts from the original inputs, even when your open image already has edits. Use **Review steps for** to check the window size and coordinates for each file before you choose **Run batch**. Each successful result has its own recipe in the ZIP’s **Steps** folder. **Open tables** adds the measurements to your figure.

![Different input sizes with a reviewed list of measurement windows](images/recording-batch.png)

The `.ijm` macro translator reads supported recorder statements and converts them into inspectable steps. It can write compatible recorder text for supported operations. It does not execute arbitrary scripts or load third-party plugins. The [compatibility notes](../tests/fixtures/README.md) describe numerical differences to check when you replay an earlier project.

Keep **Keep source** selected if you want to return to the original pixels and recipe. If you place a flattened copy, retain the input file separately. Some large scientific files exceed the in-memory limits. Use **Open range** to choose a smaller region, series or set of planes.

### Edit image annotations

Open **Image Lab → Regions → Draw**. For a worked example, open page 8 of [Geometry and measurements](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/workbooks/geometry-and-measurements.cfpack) and open **Edit annotations**. The outlines and text stay separate from the measured pixel values.

<p align="center"><img src="images/image-annotations.png" width="1000" alt="Two fields in a simulated two-channel stack with an editable circle, rectangle, caption and label positions"></p>

1. Choose **Selection** to outline the active region or **Rectangle**, **Ellipse** or **Line** to draw directly. Hold Shift to make a square or circle. With **Path**, draw one stroke and hold Shift to add another. A group of separate strokes is decorative. Use a single continuous path to measure along it.
2. Choose **Text**, enter the caption and click to position its baseline. Set size, alignment, angle and the optional contrast background. Alt-drag to pan. After inspecting a pixel, click the pen above the preview to resume drawing.
3. Set **Channel**, **Z slice** and **Time point** to the planes where the drawing belongs. Each starts at 1. Leave an axis at zero to include every plane along it. Choose **Apply**.
4. Under **Regions → Edit**, choose an action and click one or more items. **Move** accepts a drag or signed offsets. For an exact position, choose **Move to**, select one drawing and click its new upper left corner. Text moves by its anchor. **Show labels** places names or numbers around the regions. **Select** restores one outline as the active selection and goes to its saved plane. Use **Update** to replace its shape with the current selection.
5. Under **Steps**, edit, reorder or disable a change. Check the target numbers after reordering. Hiding an outline leaves it available for measurement. **Measure Overlay** reads area, line and point annotations. **Line width** changes the drawing, leaving profile sampling width alone.

Leave **Keep source** checked to revise the steps after placement. For a rendered view with visible annotations, export PNG. Flatten or burn into a copy only when the markings should become pixels.

In chat, select the image and try “Draw an overlay ellipse at 20, 30 sized 70 by 54 in #02cebf”, “Add overlay text "Window A" at 115, 64” and “Make it bold”. You can also ask to “Move annotation 1 right 10 px” or “Pin annotation 1 to frame 3”.

### Place annotations as editable layers

Open an annotated image in **Image Lab**. Choose a channel, slice and frame, then **As layers…** below the preview. In **Regions**, the same action is called **Place as layers…**.

<p align="center"><img src="images/annotation-layers.png" width="1000" alt="Selecting Field A and the scale bar for a grouped copy of a simulated field, with Field B left in the image"></p>

1. Check the names and colors beside the preview. Hover over an outline or focus its checkbox to see its extent. Choose the visible annotations you want to edit. Unchecked marks stay on the image.
2. **Group each annotation** keeps each label with its outline. **Group with the image** moves and scales the whole panel together. **Individual layers** lets you move each part separately. In the Layers panel you can still select a part within a group.
3. Choose **Place a new copy** to keep the current figure image untouched. For a movie, an image with layer effects or a picture frame, use a still copy. Choose **Place layers** to confirm.

The layers capture the current plane. You can edit outlines, point markers, masks with holes, arrows, scale bars, calibration colors, time stamps and labels. Text spacing and weight may change slightly. Raster overlays stay in the image. Items cut by the frame have an editable boundary mask.

The original measurements stay in Image Lab. Moving a figure label or outline changes the artwork alone. To change a reading, edit its source region and refresh the linked graph. If you change the measured region or plane, check that the artwork still matches it. Keep a scale bar with its image when resizing. With **Keep source** on, the last **Hide** step conceals the source annotations. Disable that step to show them again. Remove the corresponding figure layers to avoid duplicates.

Try “Place the annotations as editable layers” in chat, then “Only annotations 1 and 3”, “Group them with the image” and “As a copy”. **Review layers…** opens the same picker. No change reaches the page until you confirm.

### Open a range from a large stack

Choose **Image Lab → Open range** and select a TIFF, BigTIFF, zipped [OME-Zarr image](#open-a-zarr-image) or [volume map](#volume-maps). A single supported file over 64 MiB opens this picker automatically when dropped on the figure or opened from Image Lab.

<p align="center"><img src="images/stack-window.png" width="930" alt="The large stack picker with a crop drawn over a simulated shell image. Slice positions 5 through 30 at step 2 keep 13 slices."></p>

1. Choose a series if the file has several. Use the sliders below the image to inspect a slice, time point or channel. **This plane** limits the range to the preview. Moving a slider alone leaves the range unchanged.
2. Drag a rectangle, then use **Zoom to crop** to inspect the details. Enter precise X and Y limits beside the image. Positions start at 1. **Step** controls the interval between samples. First 5, last 30 and step 2 keep 5, 7, 9 and so on through 29.
3. Check the sample count, size and spacing. **Full detail** uses every sample, shortening the range as needed. **Fit by sampling** increases the intervals to stay within the limit. Neither option averages adjacent pixels. Use full detail for quantitative analysis when possible.
4. Choose **Open range**. With **Keep source** enabled, the figure stores the selected pixels, source dimensions, bounds, intervals and available calibration. Open **Steps → Originals** to review them later. Keep the original file separately to change the bounds.

#### Open a Zarr image

Choose **Image Lab → Zarr folder** for a local folder or **Open range** for a ZIP. Select the folder that contains the root metadata. If you have an archive, leave it zipped. [Try a simulated two-channel stack](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/core-and-edge.ome.zarr.zip) with five depth slices, two stored resolutions and calibrated pixel spacing.

<p align="center"><img src="images/stack-zarr.png" width="930" alt="The range picker combines cyan and magenta channels and selects a rectangle across five slices."></p>

1. Choose the **Series** and **Import size** if available. A smaller level can have fewer depth slices. Check Z along with X and Y when changing levels. The original level is the right choice for measurements at the finest sampling.
2. With stored display settings, choose **Channel color**, **Grayscale** or **Combine selected**. The combined preview adds the visible channels in your selected range, up to eight. **This plane** keeps the displayed slice and time. In the combined preview it keeps the selected channels separate.
3. Draw a crop and check its dimensions and spacing. Only the selected pixels and settings go into the figure. **Steps → Originals** records how many chunks were read and how many used the declared fill value. A filled chunk can look like a blank area. Verify coverage before interpreting it.
4. Choose **Export → OME-Zarr** to save all processed channels, slices and frames in a ZIP. Choose 0.5 or 0.4. The preview option adds smaller XY images to 0.5. Each level averages the available finite values within 2 × 2 blocks. Integer ties round to even. Use the original level for labels or counts. Save the project separately to preserve masks, regions and layers.

The reader handles named X and Y axes with optional Z, time and channel axes, plus plain two-dimensional arrays in Y, X order. It reads supported v2 and v3 stores, including regular chunk grids, standard sharding, numeric samples and axis-aligned scale and translation. Local ZIPs can contain stored or deflated members. For large shards, use a folder or store each member without extra ZIP compression. Supported chunk encodings include raw bytes, Gzip, Deflate, Blosc, LZ4 and Zstandard. Each decoded chunk can be up to 32 MiB. A selection can contain up to 262,144 chunks and 64 MiB of pixels. Calibration uses the selected level and step. Source offsets stay in the range details and the editable image starts at its own origin.

#### Navigate the preview

Scroll over a detail to zoom toward it or use **−** and **+**. Click the magnification to fit the image again. Use the hand, drag with the middle button or hold Option or Alt while dragging to pan. Click or drag in the small overview to jump across the plane. Panning leaves the crop unchanged. The crop button next to the hand sets X and Y to the visible area at step 1.

Draw a rectangle, drag its interior to move it or pull the handles to resize it. Hold Shift while drawing for a square. Once the preview has focus, arrow keys move the crop by one pixel, Shift with an arrow moves ten, Space switches to panning and **0** fits the image. Use **Full area** to clear the X and Y selection.

#### Choose a stored resolution

Some TIFF files contain several versions of each plane. **Import size** lists the original and the available smaller levels. The picker can use one of these levels to draw a fast overview. The caption below the preview tells you when it does. The purple summary on the right shows what will actually be imported.

<p align="center"><img src="images/stack-levels.png" width="930" alt="The preview uses stored level 2. A 1,231 by 1,021 pixel crop will open at the original 0.12 micrometre spacing across all three slices and both channels."></p>

Switching sizes keeps the crop over the same area, rounding its edges outward to cover whole pixels. X and Y now count pixels of the chosen level. The step resets to 1 on a different level. Returning to the original selection restores the exact bounds and steps until you edit them. A reduced image inherits the full field of view, so spacing is multiplied by the ratio of original to reduced width and height. Check this assumption before measuring. Channel, slice and time ranges stay the same.

For original pixel values choose **Original** and step 1 on X and Y. A stored overview may contain averaged or otherwise processed pixels. If a level is missing on one of the selected planes, choose another size or narrow the plane range. The reader recognizes ordered TIFF subdirectories for compatible grayscale and RGB images.

Each selection can contain up to 64 MiB of sample data and 4,096 planes across Z and time. The preview adjusts contrast independently. Use the display controls after opening for comparisons. The reader accepts single-file stacks with grayscale, RGB, mask or indexed samples. It can read a single contiguous plane sequence from a shared directory. Separate files referenced from metadata stay closed. Very large compressed blocks, very sparse selections and unsupported layouts may require a smaller range or a different source.

For TIFF, Cellfolio reads just the strips and tiles needed for the selection. It supports uncompressed samples, LZW, Deflate, PackBits, Zstandard and LZMA. It also reads 8-bit JPEG (including shared tables), 8-bit RGB or RGBA WebP and raw JPEG 2000 codestreams with 8- or 16-bit components at full sampling. Each encoded block and its decoded pixels must fit within 32 MiB for these additional codecs.

**Masks and detector values.** One-bit masks keep their values of 0 and 1. A white-is-zero file reverses the display only. Packed integer samples from 1 to 15 bits open as 8- or 16-bit integers. For example, a 12-bit reading of 2,138 remains 2,138. The size estimate includes the space needed after unpacking. Use packed data without a predictor. A reversed fill order is supported for uncompressed one-bit samples.

**Indexed colors.** For palettes with up to 256 entries, the range keeps the original indices and the 16-bit color table. Open the color map in **Display** to edit the colors. The preview uses 8-bit RGB. Measurements use the indices. If the color map varies across slices, select planes with the same palette or open them separately.

**Before measuring**, check the original acquisition and compression settings. JPEG, JPEG 2000 and WebP may contain lossy data. The file details describe the first plane at the chosen size. After opening, the source details list every compression method used in the imported range. The project keeps the decoded samples so reopening does not recompress them.

### Volume maps

Open a single-file `.mrc`, `.mrcs`, `.map`, `.ccp4` or `.rec` in **Image Lab**. Under **Display → Source and processing**, check storage order, grid, start and origin. Cellfolio rearranges the stored sections into X, Y and Z. Each volume in a series occupies one frame. Confirm the spacing in **Calibration** before adding a scale bar or measuring a surface. An image stack may have no physical Z spacing. Oblique cells retain array coordinates in pixels. Complex data opens as magnitude only.

**Export → MRC map** saves all Z slices of the selected channel at the current time. For a series of volumes choose **MRC volumes** to save that channel at every time point. Both options write processed pixels in XYZ order, with a new zero origin and spacing in ångströms when the unit is known. Display colors, masks, overlays, timing, acquisition records and the original coordinate origin stay out of these files. Keep the original file for registration.

### Line profiles and motion

From an empty selection, press ⌘ K or Ctrl K and open **Line profiles and motion** to try a simulated two-channel movie. To work on your own image, open it in **Image Lab** and choose **Line scan**.

<p align="center"><img src="images/line-scan.png" width="1000" alt="The sampled path, intensity profile and a traced streak on a distance–time map. The simulated signal moves along the path at 2.046 micrometers per second."></p>

1. Check pixel size, slice spacing and frame interval. Draw a path, drag its handles or enter exact pixel coordinates in **Edit path points**. Hold Shift while redrawing for a straight line. The first pixel center is at (0.5, 0.5).
2. Choose **Profile** to compare channels along the path. Set the number of transverse samples and how to combine their values. A maximum step of zero uses the smaller pixel dimension. The two endpoints are always sampled. Out-of-image and missing samples are excluded.
3. Choose **Time** or **Z slices** to stack the profiles in a kymograph. Each row represents one frame or slice. Drag along a streak, click to add anchors, then move or remove anchors to refine the path. **Bright** and **Dark** search around the guide. **Manual** joins the anchors directly. Use **Add** or Shift-drag for another trace.
4. Choose **Measurements & graph** and apply. Inspect the trace summary, individual measurements and curves. Velocity is signed from A to B along the path. **Reverse** swaps A and B while retaining anchor locations. A depth scan reports spatial ratios. Display contrast and map colors do not change the measured intensities.
5. From a graph or a table, **Edit scan** returns to the step that produced the selected result. Later scans have numbered outputs so you can keep the measurements for multiple paths or channels on one image. **Kymograph image** creates a new image and a coordinate table, while **Straightened image** resamples the strip along the path. Choose measurements to keep trace anchors with the image.

For an image of a scan or polar transform, double-click the image and open **Display**. **Map axes** lists the horizontal and vertical increments separately. Ordinary lengths and areas on a map with different axis units use pixels. On the canvas, select the image and choose **Image scale**. Pick a horizontal bar for distance or a vertical bar for time or angle. If you transpose the map, the units follow the axes. Use **Vertical unit** for a manually calibrated map. Leave it blank when both axes use the same unit.

To place the map itself, choose **Measurements & graph** and set **Graph** to **Kymograph**. Hover to read distance, time or depth, and the sampled intensity. Place the graph, then double-click it to adjust the intensity scale, trace outline and axes. The color key and trace paths remain separate from the sampled pixels in a vector export. Changing the scan in Image Lab refreshes a linked graph.

In [Motion along a path](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/motion-along-a-path.cfpack), the two signals move in opposite directions. Open the strip in Image Lab, open **Plots** and choose either graph. Use **Edit scan** to drag an endpoint along its row, then apply the change and return to the figure. The velocity label reads the net velocity from the corresponding summary sheet. Check that the other channel did not change.

An editable map stores all the sampled intensities, even outside the displayed axis and color limits. To share only the visible result, export a flat PNG.

## Layout and proof

Use **Artboards** for several pages or output sizes. Place other figures as editable groups, apply a master page to repeated elements or use a worksheet to fill page-specific fields. Use linked text frames for captions and **Pin to text** for icons that follow a word. Review wrap contours and the last linked frame for overflow.

In **Proof**, check the intended print width, type and line sizes, image resolution, contrast, crops and linked sources. Preview color-vision conditions. Where supported, load a printer profile to inspect gamut and separations. Ask the printer or publisher for its required profile and file specifications. These previews cannot certify a file for a specific press.

## File exchange and limits

Keep the original file and check the returned figure visually.

| Format | Exchange behavior |
| --- | --- |
| `.cfpack` | A complete working package with the project, worksheets, retained image files, credits and optional previews. Opens as a new draft in Cellfolio. |
| `.cellfolio` | Retains the editable project, worksheets, drawing settings, comments and stored sources. Local personal libraries, installed fonts and external applications remain separate. |
| SVG | Layered drawing exchange. Editable import supports a subset of paths, shapes, text and styling. Complex gradients, filters, masks and text can change or rasterize. |
| PDF | Export vector pages. The local science import can preview, crop and import selected pages with different balances of editability and appearance. Missing fonts, transparency groups and complex vector content can require an image fallback. The optional complete project attachment is for trusted recipients. |
| Slide decks | Import and export PPTX. Basic shapes, text, lines and compatible tables remain editable. Optional native charts include an embedded workbook of plotted values. Complex charts can use a picture. Check substitutions, slide size, effects and chart notes. |
| Worksheets | Read `.xls`, `.xlsx` and `.pzfx` tables. [Rebuild linked graphs and selected analyses](graphs.md#rebuild-a-figure-from-a-workbook) from compressed data projects. Check exclusions, replicates and cached values. Saved results are independent worksheets. Review saved axis settings and panel positions, then edit the layout. Write `.xlsx` and `.pzfx` tables. |
| PSD and OpenRaster | Exchange independently positioned pixel layers. Masks may be applied to pixels, and unsupported text, adjustments or groups may be rendered. Layers can reveal material obscured by other layers. |
| Layered drawings | [Open and save layered `.af` files](illustration.md#layered-drawings) locally. Check pages and layer counts before saving. |
| Chemical drawings | Open [Chemical structure](illustration.md#draw-a-chemical-structure) to sketch atoms and bonds or read SMILES, MOL, SDF, CDX or CDXML files. |
| Protein drawings | Open [Protein structure](illustration.md#turn-a-structure-into-a-protein-icon) for a local PDB or mmCIF file or [open a saved molecular session](illustration.md#open-a-saved-molecular-session). Use [Ligands](illustration.md#choose-components-in-a-structure) to style extra components. The desktop edition also offers optional [open-session transfers](../desktop/README.md#local-app-imports). |
| Image and print output | Use ordinary PNG for on-screen viewing. Set print width and resolution for publication raster output. Scientific exports and print copies have different bit depths, metadata and channel behavior. Inspect the exported file. |

**Optional exchange.** In the desktop app, use **Export** in Image Lab or **Export data** in Data & graphs, then **Share with another app**. This command checks for installed apps and lets you send or retrieve a separate working copy. Opening local files, editing them and exporting from either window work entirely in Cellfolio.

## Storage and sharing

- Drafts, local snapshots and personal icons live in the current app or browser profile. Back up important work as project files. Clearing the profile can remove local data.
- **Save copy** creates an independent snapshot in Projects. Desktop uses **File → Show Projects Folder**. The local web server uses `.figures/` by default. Hosted storage, desktop storage and the browser server each have their own project collection.
- Desktop and local disk storage accept up to 128 MiB per project. The default hosted limit is 8 MiB. The local science request and response limit is 100 MiB each, including encoded bytes. Some file readers and image operations have smaller limits.
- A complete project may include hidden layers, raw data, source images, measurement regions and review comments. So can a PDF with the complete project attachment. Ordinary PDF export leaves that attachment off. Layered formats can expose covered material. Editable chart workbooks include plotted values. SVG credits may identify source filenames.
- Review notes stay with the document. Assigning a note does not notify a collaborator. A saved version shared through [MCP](mcp.md) is accessible to the connected client. Use a separate project directory for material you intend to share with an assistant.
