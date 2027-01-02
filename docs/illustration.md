[Cellfolio](../README.md) · [Getting started](guide.md) · [Drawing presets](reference/artwork.md) · [ML diagrams](ml.md)

# Illustration and layout

Use **Find** (⌘ K or Ctrl K) to jump to a tool by name. Some actions need a selection. The result tells you what to select. In the example figures, keep an editable copy before separating a linked object into individual paths.

## Assemble a figure

Choose **Layout → Assemble figure** or open the [editable example](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/figure-assembly.cfpack) with **File → Open project**. Try a DNA diagram above two plots, a grid of four graphs or your own selected artwork with two plots below. Give the figure a title and caption, choose a palette and preview the layout. Cellfolio creates a new project and keeps the original in Projects.

<p align="center"><img src="images/figure-assembly.png" width="1060" alt="Editable three-panel figure with paired DNA strands, an interval band and a box plot"></p>

- **Combine projects.** Choose **Layout → Place figure**. Pick a draft, a saved project or a local Cellfolio file. Place a copy in the center or in one half of the canvas. Groups, chart data and brush settings travel with the copy.
- **Unify labels.** In **Text → Format text boxes**, set a common typeface, spacing or color. Scale sizes by a percentage to keep panel letters larger than captions. **Find and replace** matches case in unlocked, visible text boxes. Use **Ω** while typing to insert symbols such as μ, Δ and ±.
- **Finish individual details.** Right-click a graph or DNA drawing and choose **Expand to editable layers**. Check the preview before applying. You can now move a label, recolor a single base or edit an individual line. The original remains hidden in **Layers**. Changes to expanded shapes are independent of the original data.
- **Export for print.** Choose **Export → Publication PNG**. Set the width in millimeters and the resolution in dpi. Check the pixel dimensions before downloading. The PNG includes print resolution metadata. Use SVG for vector output and save the Cellfolio project to retain editing controls.

## Scientific graphs

The formats below apply to quick charts. For linked series, model comparisons and related data methods, see [Graphs and analysis](guide.md#graphs-and-analysis) and the [data catalog](reference/data.md).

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
<img src="images/scientific-graphs.png" width="960" alt="Box plot editor with group and observation columns, axis limits, colors and a median toggle">
</details>

## Draw a biological brush

Choose **Brushes → Brush studio**. Search by name or by part. For example, “synapse” brings up several spine shapes and terminals. “Matrix anchor” finds a drawing with four layers. The gallery includes 73 starting points and 61 individual motifs.

<p align="center"><img src="images/brush-contacts.png" width="930" alt="Cell junction brush with individually adjustable membrane, anchor, actin and fibril layers"></p>

- Use **Path** to set the curve, spacing and overall scale. Drag a blue point to move it. Click a white point to insert another. Option-click or Control-click a blue point to remove it.
- In **Layers**, choose a repeated shape or band. Adjust its colors, size and position. Shorten an individual layer with **From** and **To**. **Repeat** controls the distance between neighbors and **Phase** shifts that row along the curve.
- In **Markers**, choose a motif, click **Place** and click on the curve. Drag the marker to reposition it. Use **Cutout** to clear space in adjoining layers.
- Choose **Save brush** to reuse the design. **Separate** converts a copy to grouped, editable vector objects. Choose whether to keep the live stroke.

<p align="center"><img src="images/brush-nerve.png" width="930" alt="Synaptic contacts drawn with independently editable spines and terminals"></p>

### Change a single repeat

In **Brush studio → Copies**, click a shape on the preview or choose its layer and copy number. Drag to move it. You can also change the motif, size, angle, edge and fill, or use **Hide** to leave an empty space. The stroke stays editable. **Restore** removes the changes from one shape. **Restore layer copies** and **Reset all** clear larger selections of edits.

<p align="center"><img src="images/brush-single.png" width="930" alt="The third terminal selected and recolored in orange, with the other five still blue"></p>

Copies inherit the layer settings until you change them. If you change spacing or reshape a curve, edits follow the nearest repeat. When two edits fall on one position the closer edit is shown. Increase the number of repeats to see both again. Cutting a brush keeps each change on the piece that contains it.

### Reshape a motif

Try the [Membrane motifs example](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/membrane-motifs.cfpack). Each large detail is a marker on its own brush. The three curved bilayers have separate rows of repeating lipids. To adjust just the darker tail in panel b, select the middle bilayer and choose layer 1, copy 8.

In **Brush studio**, choose **Layers** for every repeat on a layer, **Copies** for just one repeat or **Markers** for a placed detail. Choose **Reshape motif**. The box at the top of the controls tells you exactly what will change. Solid bands and continuous lines follow the brush path and have no separate motif.

<p align="center"><img src="images/brush-contours.png" width="950" alt="The right tail of a phospholipid curves outwards. A second preview shows the changed heads and tails along the whole membrane."></p>

1. In **Lipid bilayer**, choose the first layer, then **Reshape motif → Right tail**. Select the first point and click **+**. Drag the new point to the side and choose **Smooth**. Drag either direction handle or hold Option or Alt to turn one independently.
2. Select **Head**. In **Transform**, drag a side handle to change its width. Drag the gold handle to rotate it. Hold Shift to keep proportions while resizing. **Transform all parts** moves or scales the entire motif together.
3. Choose **Main**, **Detail** or **Edge** to follow the brush colors. Use the swatch for a custom color. Set **Stroke width** as a percentage of the brush size. Hide any detail with the eye button. The strip below the editor shows the result along the stroke.
4. Choose **Apply shape** to return to the studio. To make a single exception, open **Copies**, choose a repeat and change the same part again. Unchanged settings still follow the layer. Restore a part with the curved arrow next to its name, or choose **Restore motif** to clear the shape edits at this level.
5. Apply the brush to the figure. You can reopen it, cut it, change its palette or separate it into editable vector shapes. Changing a motif to another kind clears the old shape edits on that motif.

Coordinates use the motif’s own orientation before it follows the path. **X**, **Y** and the dimensions use the brush size as 100%. The arrow keys nudge a point by 1%, Shift by 5% and Option or Alt by 0.1%. Drag the background to pan.

## DNA brushes

Open **Brushes → Base pairs**, choose a line, arc, ring or freehand path and drag on the canvas. Try the [editable DNA style sheet](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/dna-brushes.cfpack) to compare letters, color blocks, beads, a helix, a ladder and a single strand.

<p align="center"><img src="images/dna-styles.png" width="960" alt="Six DNA brush styles on an editable page"></p>

Double-click a drawing to edit it. Drag a colored square to shorten one strand, or enter the number of bases to trim from its start or end. The other strand stays in place. Blue points reshape the path. **Blunt ends** resets all four ends. Closed rings have no exposed ends, so open the ring to adjust them. Set backbone and base colors independently or switch off base coloring. Enter 3–180 A, T, C or G letters under **Strand A** to set the positions. Cellfolio draws the complementary letters. Clearing the field restores the repeating schematic.

<details>
<summary>Preview independent strand trimming</summary>
<img src="images/dna-trim.png" width="960" alt="Strand A trimmed by three bases at the start and strand B by four bases at the end">
</details>

### Style individual positions

Select a DNA drawing, then choose **Positions** in the toolbar or **Edit strand details** in the right-click menu. The [Strand details example](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/strand-details.cfpack) includes straight, twisted and circular drawings.

![A section of strand A raised above the centerline, with selected positions numbered below](images/strand-details.png)

1. Drag over the drawing or across the numbered strip. Shift-click to extend. With the strip focused, use Left and Right to move, Shift with an arrow to extend, or Up and Down to switch strands. **From** and **To** include both ends. Position 1 on B sits opposite position 1 on A.
2. Select **A**, **B** or **Both strands**. Choose a symbol, such as a capsule, pin or diamond. **Line** leaves only the backbone. **From brush** restores the original symbol. Under **Color**, you can style the symbol, backbone and lettering independently.
3. Choose **Shape an arch** to raise the middle of the range, or use **Distance added** to move the entire section away from the center. A value of 100% adds the original distance to the centerline. Adjust symbol width, length and line weight under **Size and visibility**.
4. Choose **Selection** for a close-up. Turn off **Guides** to check the artwork and choose **In figure** to check the page. **Fit box** expands the drawing's bounds without moving it. Choose **Apply drawing**.

Short colored lines below the numbers mark local edits. A crossed-out position is trimmed. Its style returns if you extend that end. **Reset** clears local styles on the selected range. Changing the number of positions removes edits beyond the new end. **Undo** restores them.

These settings affect the illustration only. The strip follows the drawing order, including trimmed ends. **Schematic** identifies illustrative letters. In chat, try “Color positions 4 to 7 on strand B gold”, “Use pins at positions 5 to 9 on both strands” or “Arch positions 6 to 13 on strand A by 80%”.

## Edit icon parts

Open the [T cell and IgG example](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/icon-parts.cfpack) with **File → Open project**. Double-click the T cell, or select it and choose **Edit parts**. Pick **Nucleus** in Layers. Drag a corner to resize it, then use a color overlay to change its tint while keeping the texture. **Apply changes** updates the figure. Undo restores the previous version.

<p align="center"><img src="images/icon-parts.png" width="1060" alt="T cell with its nucleus selected, named layers on the left and shade, border and size controls on the right"></p>

- **Select a detail.** Double-click inside the preview or choose **Show individual shapes**. Shift, Option, Ctrl or Command adds or removes parts. **Same color** selects matching paint. Use the eye and lock controls to manage individual layers.
- **Adjust the drawing.** Drag a part or use the arrow keys to move it. Use the top handle to rotate. Set the dimensions in the icon’s own coordinates. Adjust shade, saturation, opacity, gradients and borders. Select a single curve to edit its nodes.
- **Reuse an edit.** Select matching icons before editing, or check **All matching icons**. **Save to My icons** stores an editable local variant. **Separate to canvas** moves the selected detail onto a separate layer. Use **Reset icon** to revert to the library drawing.

Search **editable antibody** or open the [eight antibody schematics](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/antibody-parts.cfpack). Try selecting one Fab arm and then a single variable domain. The drawings are schematic and use different scales.

<p align="center"><img src="images/antibody-parts.png" width="960" alt="One Fab arm selected in the editor with controls for its heavy and light chains"></p>

Of the 6,586 library drawings, 6,154 have multiple shape elements and 432 have one. Named biological groups are available on selected illustrations. Other icons expose the original paths, shapes or color groups. Embedded raster regions remain images. Traced icons and protein drawings also support part edits.

### Show parts beyond an icon edge

Open **Edit parts**. The dashed outline shows the icon frame. If an arm, label or stroke crosses the edge, choose **Expand**. The frame grows around the visible parts and the drawing stays in place on the page. Zoom controls above the preview only change the view.

<p align="center"><img src="images/icon-frame.png" width="1040" alt="The left antibody arm sits outside its original position. An expanded frame contains the whole drawing with a three percent margin."></p>

- **Fit to art** trims empty space as well as expanding the frame. **Original** restores the library frame and keeps your part edits.
- In **Frame options**, set **Padding** before choosing Expand or Fit to art. The margin on each side is a percentage of the longer side of the measured drawing. Some rotated parts or complex masks can leave extra space.
- Turn on **Keep size on page** to fit the artwork inside the current width and height. This can change proportions. An existing page crop keeps this setting on. Clear the crop first to grow the layer on the page.
- A saved copy in **My icons** keeps the new frame. **Separate to canvas** also fits a detached detail to its own frame when the icon has no page crop. Repeated brush patterns use their own spacing and shape controls.

With an icon selected, try “Expand the icon frame with 3% padding” in chat. Check the preview and apply it to keep the change.

### Change a whole family of colors

Open **Edit parts → Colors** to see related shades together. Pick a family and adjust it while comparing highlights and outlines. Save a palette for future drawings. In the part list, select several details and name the set so you can select the same parts later.

<p align="center"><img src="images/color-families.png" width="930" alt="B cell illustration with separate palettes for the nucleus, cytoplasm and outlines"></p>

### Start with adjustable artwork

Open **Illustration studio**. Choose a biological structure or a piece of lab equipment. Drag the handles on the preview or adjust the parameters under **Structure**. **Colors** changes the palette and **Groups** controls the components. Save a reusable version to **My icons** or place it on the page. Select the placed icon to resume editing. Release a copy into ordinary shapes when each component needs independent editing.

### Draw labware and paint wells

Open **Illustration studio → Tubes and glassware** to choose a tube, flask, bottle or dish. Drag the handles to set its width, height and liquid level. On a hinged tube you can rotate the cover. In **Structure**, try two liquid phases, bands or particles. Adjust the boundary between phases, then choose **Groups** to move, recolor or hide an individual component. The level shows a fraction of the inside height. Use the level for illustration only. It does not measure volume.

<p align="center"><img src="images/glassware.png" width="930" alt="Hinged tube with handles for the lid, liquid level and tube dimensions"></p>

In **Plates and grids**, choose a plate, rack or array. Adjust the rows, columns, spacing, tilt and mark shape. **Row and column labels** draws the addresses as editable paths. A background pattern fills any unpainted position.

<p align="center"><img src="images/paint-wells.png" width="930" alt="A plate with rows A to H, columns 1 to 12 and a block of wells selected for painting"></p>

1. Open **Wells**. Choose a palette color to follow later palette changes, or set a fixed color with **Custom**.
2. Drag over positions or select **Row**, **Column** or **Block**. To paint by address, enter `A1:B4 C6 H` and click **Paint range**. Use `2:4` for several columns or `*` for all positions.
3. Hold Option or Alt as you paint to restore the pattern. Undo reverses the last gesture. **Clear custom colors** resets every position, including those outside a resized grid.

You can also [ask the assistant to paint by address](mcp.md#adjust-a-drawing-in-chat).

Shrinking the grid preserves painted positions. Expand the grid to see them again. A whole-row color in **Groups** takes precedence over individual wells until you remove it.

## Vector tools

Use the **Pen tool** to place nodes. Drag as you place a node to draw a curve. Edit a rectangle, ellipse or existing curve with **Nodes**. Drag handles independently with Option or Alt, click a segment to add a node, or switch between smooth points and corners.

<p align="center"><img src="images/curve-editor.png" width="960" alt="Bézier nodes and handles on an editable closed path"></p>

| Tool | How it works |
| --- | --- |
| **Combine shapes** | Select overlapping rectangles, ellipses or closed curves. Right-click and open **Curves & brushes** for Union, Subtract, Intersect or XOR. Subtract cuts the upper shapes out of the bottom shape. Undo restores the source objects. |
| **Layer effects** | Use the selection bar or right-click and choose **Color & appearance → Appearance**. Preview blend modes, blur and drop shadows. Shapes also support two-color linear and radial gradients. |
| **Transform selection** | In Layout, scale or rotate around one shared center, each group's center or each object's own center. |
| **Pattern brushes** | Edit parts of the repeating motif. Separate the brush into icons to customize one copy. |

Keep a `.cellfolio` project to preserve part edits, geometry and effects. SVG viewers and other editors vary in how they handle filters and blends.

### Select by brightness, color or detail

Open [Live masks](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/live-masks.cfpack). Each cell in the top row has a highlight effect. Its mask follows the artwork as you edit the colors. The bottom row contains independent copies that show the initial coverage for comparison.

<p align="center"><img src="images/live-mask.png" width="960" alt="The highlight follows two peaks on a brightness curve. The nucleus and bright outlines turn orange."></p>

1. Select the top left cell and choose **Appearance → Effects → Edit live mask**. Choose **Mask** to see how much of the effect reaches each area. White applies the effect fully, gray partially and black leaves the original color visible. **Combined** includes any separate range on that effect.
2. Drag a peak down, then choose **Result**. Click the curve to add a point or select one and enter **Input** and **Coverage**. Use the arrow keys to make small changes, Shift for larger changes and Delete to remove an interior point. Choose **Limits** for a single interval with soft edges.
3. On the middle cell try **Sample hue**. Click a colored area to center the selection on that hue. Raise **Minimum chroma** to leave neutral colors alone. The hue curve measures angular distance from the center, from 0° to 180°.
4. On the right cell compare **Local detail** and **Band-pass detail**. Both compare brightness at two scales. Increase the inner radius to ignore small specks. Increase the outer radius to include broader edges. The radii are in artwork pixels.

To mask a new effect, choose **Shape, fade or live → Live mask**. Under **Measure on**, choose **Before this effect** to follow earlier adjustments, or **Before all effects** to react to the original colors.

To change the visibility of the entire layer, use **Appearance → Masks → Add mask → Live mask**. All live masks on a layer read the same unmasked artwork. Combine them with a painted stroke, a shape or a fade. Use **Show combined mask** to check the result. Masks control appearance. Use Image Lab for measurements of the original pixel values.

Keep the project for later changes. An `.af` export renders layers with these masks as images and preserves the other supported layers.

### Combine editable masks

Select a layer and open **Appearance → Masks**. Add a rectangle or ellipse, then drag its center and corner to place it. Add a second mask and choose **Combine with masks below**. **Add** reveals both areas, **Intersect** keeps their common area, **Subtract** cuts a hole and **Exclude overlap** hides the part they share. **Replace** starts again with the new area. Lower the top mask’s opacity to soften its effect.

![Three masks combine two ellipses and a center cutout](images/combine-masks.png)

Use **Show combined mask** while dragging. White reveals the artwork, gray makes it translucent and black hides it. Switch back to **Show artwork** before judging its appearance in the figure. You can mix shape masks with gradients and photos, hide individual masks or reorder them. The first visible mask at the bottom sets the starting area.

### Fade a layer or a stroke

Select a layer and choose **Appearance → Masks → Add mask**. Choose **Linear fade** for a transition from one side to another, **Radial fade** to draw attention to the center or **Mirrored fade** to keep a band visible. **Diamond** and **Square** follow straight edges. **Conical** sweeps around a point and **Spiral** winds around it.

![A conical fade on a cell with a circular guide, axis handles and visibility controls](images/fade-controls.png)

- Drag the handles to set the direction and reach. For a conical fade, drag the gold handle to stretch or skew the sweep. For a spiral, use **Turns** to adjust how far it winds. Negative values wind in the opposite direction.
- Under **Visibility along fade**, set how much of the layer to show at each stop. Drag a stop along the line or around the guide. Change the midpoint to shift a smooth transition toward one stop. Choose **Hard steps** and add an intermediate stop for distinct bands.
- **Outside stops** repeats or reflects the pattern on straight, radial, mirrored, square and diamond fades. Switching between fade shapes keeps your stops.
- For a large printed figure, check **Shading resolution**. Five of the seven fades use a sampled image. If the print check flags the mask, increase the resolution or reduce the printed size.

Turn on **Extend beyond frame** to carry the fade over a wide stroke, label or other detail that reaches outside the frame. Turn it off to limit the gradient to the object box. Use **Invert** to swap visible and hidden areas. In chat, try “Extend mask 1 across the stroke” or “Clip effect 2 mask to the frame”. To change the sweep, try “Add a spiral fade to effect 1” followed by “Set the mask on effect 1 to 3 turns”.

### Color a layer with a gradient

Select a cell, label, curve or picture. In **Appearance → Effects**, add **Gradient overlay**. The gradient follows the layer as you rotate or resize it. You can turn it off at any time to see the original colors.

<p align="center"><img src="images/gradient-overlay.png" width="960" alt="The radial gradient on a T cell blends peach, pink and violet while the original texture shows through"></p>

1. Choose **Radial** and drag the center to the lit side of the object. Drag the second handle to set the reach. For a stripe or a directional wash, try **Linear**.
2. Select a stop to edit color and opacity. Click between two stops to add one. Adjust the midpoint to favor one color.
3. Choose **Color** to retain the original shading, **Multiply** to darken it or **Normal** to use the gradient directly. Lower the strength to let more of the drawing show through.
4. To keep the gradient off a cell’s nucleus, choose **Shape, fade or live** or **Paint mask** on the overlay. To recolor the nucleus itself, use **Edit parts**.

A **Gradient map** assigns colors by brightness. An **Overlay** positions colors on the layer. Both support masks and can be revised later.

### Set the direction and shape of a gradient

Select a shape and choose **Appearance → Fills & strokes**. Choose a fill or a stroke, then set **Paint** to **Radial** or **Conical**. The same controls work on a gradient overlay.

<p align="center"><img src="images/gradient-axes.png" width="960" alt="The gold handle stretches the conical gradient independently of the row of color stops"></p>

- Drag the start and end handles to place the main axis. Enter **Axis angle** and **Length** for an exact direction and distance. These values refer to the unrotated shape. A length of 100% along the horizontal covers the full width.
- On a **Radial** gradient, drag the gold handle to change the height of the ellipse. On a **Conical** gradient, drag it sideways to shear the sweep or hold **Shift** to keep a right angle. Focus a handle and press the arrow keys to nudge it.
- **Reverse sweep** changes the direction around the center. **Reverse colors** swaps the color order as well as the positions and midpoints. **Reset axes** restores a circular sweep in the shape’s own coordinates and keeps the stops.
- In chat, try “Rotate the radial fill by 20 degrees”, “Set the conical gradient shear to 12°” or “Move stop 2 on the gradient overlay to 40%”. When several gradients match, specify a paint number, counting from 1 at the bottom of the stack.

### Limit an effect to a shape or fade

Select a layer and choose **Appearance → Effects**. Select an effect such as **Hue shift** and choose **Shape, fade or live**. Start with an ellipse, rectangle, linear fade or radial fade. You can also use an existing mask or the outline of a separate shape. Cellfolio copies the outline into the selected layer’s coordinates, so moving the source later leaves this mask in place.

![A radial fade limits a hue shift to the upper part of a cell illustration](images/effect-area.png)

- **Shape**. Drag the purple center to move, a white edge or corner to resize, or the gold handle to rotate. Hold Shift to maintain proportions or snap rotation to 15° steps. Option or Alt keeps the opposite edge fixed.
- **Fade**. Drag the endpoints to set direction and reach. Drag the teal handle to move both endpoints together. The gold handle adjusts the height of a radial fade. Use **Add stop** to change how quickly it fades, then drag the new stop or enter its position, visibility and midpoint.
- **Preview**. Choose **Mask** for just the shape or fade. Choose **Combined** to include the effect’s color or tone range. White selects the effect and black excludes it. Return to **Result** to see the artwork.
- **Reuse**. Use **Copy to** or **Move to** for a layer mask or another effect. A copy stays independent. Moving removes the source. If the destination already has a mask, you can choose whether to replace it. Image masks can only be used on the layer.

Choose **Effect settings** to adjust the effect itself. **Apply appearance** saves the edits together as one undo step. The image data stays unchanged.

Chat can also propose these edits on the selected layer. Try “Give effect 1 a radial fade with a 10 px feather”, “Set the mask on effect 1 to 58% strength” or “Move stroke 2 up 12 px”. Number masks and effects from one at the bottom of each list. Review the preview before applying.

### Paint an editable mask

Right-click an unlocked layer and choose **Color & appearance → Paint mask**. Drag to hide artwork. Press **X** to switch between **Hide** and **Reveal**, or hold **Alt** or **Option** during one stroke. Use **[** and **]** to change size. **Overlay** marks the areas you painted. **Mask** shows the result in black and white.

To paint just one adjustment, select it in **Appearance → Effects** and choose **Paint mask**. The first stroke reveals that effect. In this example, a hue shift follows the outer part of the cell and leaves the nucleus unchanged.

![The outline of a selected stroke on a cell with a localized hue shift](images/paint-effect-mask.png)

- **Edit** lists the individual strokes. Choose one to move it, change its shape, reorder, duplicate, hide or delete it. Choose **New stroke** to resume painting.
- **Stroke opacity** sets the strongest contribution a single stroke can make. Lower **Flow** to build up the effect where dabs overlap. **Brush tip & pressure** controls roundness, angle, spacing and whether pressure changes size, flow or both.
- **Layer mask settings** and **Effect mask settings** include feathering and strength. A separate color or brightness range still applies. Select **Effect settings** to return to the adjustment.
- Apply the change to keep each stroke in the Cellfolio project. SVG uses vector shapes and filters. Some export formats render this layer as an image. Keep the project for later edits.

For microscopy, keep a copy of the input and make measurements on the source. Local display edits can obscure or emphasize features and should be disclosed in the figure legend.

### Adjust displayed colors

Right-click an unlocked layer and choose **Color & appearance → Color adjustments**. Click **Curves**, **Levels** or another adjustment. Changes appear in the Effects list. Use **Original** to compare, drag rows to change the order, then choose **Apply appearance**. Reopen a layer to revise the settings. **Save style** keeps a reusable copy.

![An editable red channel curve with a histogram and an image of simulated spots](images/adjustable-curves.png)

- **Curves** uses the RGB curve first, followed by separate red, green and blue curves. Click to add points or enter input and output values from 0 to 255. Use **Smooth** for a shape-preserving curve, **Natural cubic** for a continuous spline or **Straight** for straight segments. Use **Pick on image** and drag up or down over a tone to lighten or darken it.
- **Levels** sets black, white, gamma and the output range. Pick a black or white point on the preview. **Auto** trims 0.5% at each end of the displayed channel. Check the extremes before using it.
- **Gradient map** assigns colors by brightness. Pick a brightness in the image, change the color and drag it along the ramp. Choose stepped interpolation for discrete ranges.
- **Selective color** adjusts cyan, magenta, yellow and black in one hue or tonal range. **Black & white by color** sets separate gray levels for six colors. **Hue, saturation & lightness** shifts all colors together.
- **Channel mixer** combines color channels into each output. **Color balance** adjusts shadows, midtones and highlights separately. Use the layer eye buttons to compare corrections one at a time.

The histogram is a downsampled display preview of the first layer before the selected adjustment. It weights partially transparent pixels by coverage and uses a logarithmic vertical scale. Original image values and analysis results stay unchanged. For quantitative comparisons, use the same display settings on every comparable image and report any nonlinear adjustments.

### Soften a layer without blurring the outline

Choose **Gaussian blur** under **Effects**. Adjust **Blur (px)**, then enable **Preserve transparency** to keep the layer's original outline and partially transparent edges. Leave it off for a soft outer edge. In chat, try “Add a live Gaussian blur of 5 px and preserve transparency”.

Use **Exposure & gamma** to adjust the brightness in stops. With **Input gamma** set to 1, one stop doubles the displayed channel values until they clip. An input gamma of 2.2 approximates a change in linear light. **Output gamma** reshapes the final tones. These controls affect the display only.

![An editable Gaussian blur and exposure applied to a simulated field](images/blur-and-exposure.png)

### Limit an effect to part of the color range

1. Open **Appearance** and choose an effect. Under **Apply to**, choose **Shadows**, **Midtones**, **Highlights** or a custom range. You can apply separate restrictions to different effects on the same layer.
2. Select **Edit range → Show range**. White receives the full effect, black stays unchanged and gray receives part of it. **Sample** takes a color from the first selected layer. For **Hue range**, click a colored area, then adjust the width in degrees. Increase minimum chroma to protect near-neutral colors.
3. For a channel or brightness range, set limits from 0 to 255. **Falloff** softens each boundary. **Local detail** uses the difference from a blurred copy at the chosen radius. Set the lower limit above zero to target edges or fine features.
4. **Before this effect** follows adjustments lower down in the stack. **Before all effects** keeps the selection tied to the unadjusted artwork. Switch back to **Effect** to change the correction or choose **Whole layer** to clear its range.

![Selecting a blue hue with a live range and falloff controls](images/effect-range.png)

In chat, try “Raise exposure by 0.5 in the shadows”, “Limit adjustment 1 to blue hues” or “Apply effect 1 to the whole layer”. Count effects from the bottom. Review the change before applying it.

These are display settings. Keep the original data and describe any adjustments to scientific images. Save a Cellfolio project to retain the controls. A native drawing export keeps a range-limited effect together with the affected layer as pixels.

### Shape individual corners

Select a rectangle or a path and choose **Edit corners** from the right-click menu. Drag a dot or enter a size. Try a rounded top corner, a notch for a tab and a straight chamfer on the same shape. An open path can have corners where two segments meet.

<p align="center"><img src="images/individual-corners.png" width="930" alt="A single editable shape with rounded, chamfered, sharp and notched corners. The top left corner has a radius handle."></p>

- Click a dot to select one corner. Shift, Control or Option toggles additional corners. Drag a box to select nearby corners. **Select similar** matches both shape and size.
- **Round** uses a circular radius. **Smooth**, **Chamfer**, **Concave** and **Notch** use the distance to trim along each side. If an edge is too short, the inspector shows the size that fits. **Make sharp** restores the original point.
- Leave **Keep sources for later editing** on to reopen the corners by double-clicking the shape. **Recover sources** returns the original outline. **Bake geometry** keeps the new path.

### Adjust one edge of a stroke

Select a line or curve, open **Curve studio** and choose **Stroke pressure**. For a pen stroke, choose **Brushes → Ink → Width**. The same handles work on both.

<p align="center"><img src="images/stroke-profile.png" width="930" alt="A curved stroke with five width handles. The selected handle has a wide left side and a narrow right side."></p>

- Click the centerline to add a handle. Drag the middle dot along the curve to place it. Option-click or Alt-click an interior dot to remove it.
- Drag an outside handle to change the stroke width. Hold Shift to move just that edge. Left and right follow the direction you drew the path.
- In **Stroke pressure**, enter the two distances in pixels. **Center** distributes the width evenly. **Swap sides** flips the balance at this point. The purple line in the graph shows the full width. Teal shows the left distance when you have edited one edge.
- Choose a silhouette under **Width preset** to start with an arrow, bead, thread or another editable shape. **Mirror all** exchanges the left and right distances along the whole stroke. **Center all** shares each width equally between the two sides. **Reverse profile** moves the tip to the opposite end.
- Keep the sources to come back to this curve. When you write a layered `.af` drawing, a supported stroke keeps its editable centerline and pressure points. Use a single open curve with balanced edges and a solid color. To check a reopened line, select it and return to **Stroke pressure**.

#### Match widths on several lines

Select a pressure stroke and the lines that should follow it. Open **Curve studio → Stroke pressure**. The first pressure stroke from the bottom of the layer stack supplies the handles. The preview names this stroke and shows the result on all selected lines.

<p align="center"><img src="images/shared-strokes.png" width="930" alt="The spindle preset applied to two curved paths with different widths and colors"></p>

Each line keeps its own base width. Enable **Use the same base width** to set a common value. Click **Apply to figure** to update the selected lines together. Each result stays independently editable. Use simple lines, open unfilled curves or existing pressure and ink strokes. Keep attached arrows separate.

In chat, try “Apply an arrow width profile”, “Set the left edge of width handle 2 to 10 px” or “Match the width profiles and base widths”. Grip numbers start at 1 on the width graph. You can review each change before applying it.

### Warp several layers together

[Download the editable membrane](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/lessons/warped-membrane.cfpack). Select all 14 layers, then search for **Warp selection**. The channels, lipids and ions share a mesh. Select any one layer in the figure to change just its color.

<p align="center"><img src="images/mesh-warp.png" width="1000" alt="The mesh follows the membrane contour. Moving one column changes all 14 layers without combining their colors."></p>

1. For a new drawing, select shapes, curves or ordinary lines. Right-click and choose **Curves & brushes → Warp selection**. Keep **Warp the selection together** checked for one continuous bend across colors. Clear it to warp each object separately.
2. Start with **Wave**, **Fish eye**, **Rise** or another preset. Adjust **Amount** and try **Transpose axes**. Choose **Refine as a smooth mesh** to sample the distortion on a five-by-five grid.
3. Drag a point or select **Whole row**, **Whole column** or **Whole grid**. Shift-drag to constrain the direction. Arrow keys move a point by one pixel. Shift and an arrow key move it by ten.
4. Adding rows or columns samples the current warp. A coarse grid can miss small details. Use **Undo** to compare and **Original** to see the source. Keep the sources for later editing, then choose **Apply to figure**.

For an outline with four curved sides, choose **Curved envelope**. The square corners move both neighboring handles. Drag a round handle to change the tangent along that edge. **Four corners** uses straight edges. **Perspective** also changes the spacing between points.

<p align="center"><img src="images/envelope.png" width="1000" alt="A curved envelope with independent edge handles, square corner controls and the multicolored membrane inside."></p>

To change the whole warp again, select the same layers and open **Warp selection**. **Recover sources** removes the warp and restores the underlying paths. **Bake geometry** keeps the displayed result as curves. Converting a connector to a path removes its label, arrowhead and live endpoints. Use **Keep originals** to retain the original layers.

### Fill enclosed regions

Select intersecting paths and open **Vector fill**. Click enclosed areas to paint them. Set a small gap tolerance only when a contour is slightly open. Inspect the numbered regions before applying. Keep the outlines if you want to move or restyle them separately.

<p align="center"><img src="images/vector-fill.png" width="930" alt="Three overlapping circles split into seven separately paintable regions"></p>

### Blend, repeat and draw in perspective

**Blend and repeat** distributes copies or intermediate shapes between stages. Start on a line, then try a guide path, a ring or a grid. Use **Planes** to project suitable artwork onto drawing planes. Return to the plane settings to change angles and add depth to compatible shapes. A projected drawing remains a two-dimensional illustration.

## Machine learning

Open **Icons → ML icons → Templates** and choose [U-Net](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/ml/unet.cfpack). Change the feature dimensions, move the stages or replace the labels. To start from individual pieces, drag from **342 ML icons** or search for a term like `KV cache`, `patch merging` or `graph readout`.

<p align="center"><img src="images/ml-solid.png" width="1060" alt="Editable U-Net diagram with three skip paths between encoder and decoder blocks alongside the ML icon library"></p>

| Tool | What you can build |
| --- | --- |
| **Block** | Choose from 297 layer and operation labels or type your own. Add dimensions, set the color and stack up to eight layers. |
| **Block style** | Try the [solid U-Net](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/solid-blocks.cfpack). Use the stage palette or pick one color. Labels switch to black or white for contrast. [Preview the controls](ml.md#choose-a-block-style). |
| **Network** | Enter a sequence like `5, 8, 6, 2` to draw a connected network. Ungroup it to move neurons individually. |
| **Chart** | Paste a spreadsheet range or import CSV or TSV. Choose from [ten graph types](#scientific-graphs). Double-click a plot to edit its data. |
| **Templates** | Start with one of 16 editable figures, including [LoRA](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/ml/lora.cfpack), [ViT](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/ml/vit.cfpack), [image–text contrastive learning](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/ml/clip.cfpack) and [model evaluation](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/ml/model-metrics.cfpack). |

<p align="center"><img src="images/ml-charts.png" width="1060" alt="Four editable plots showing training loss, model comparison, a confusion matrix and predictions using synthetic values"></p>

The chart examples contain synthetic data. See the [illustrated guide and paper references](ml.md) or browse [all 16 example projects](../examples/ml). Run `node scripts/export-ml.mjs` to create a searchable offline gallery and 315 individual SVG files in `output/Cellfolio-ML`.

## Precision layout

**Layout → Layout guides** previews rows and columns with a common margin and gutter. Add custom horizontal and vertical lines at exact coordinates. With Smart guides on and Snap to grid off, drag an object near a guide to snap its center or edge into position. Hold Ctrl or ⌘ to bypass snapping. Guide settings stay in the project and never appear in the exported artwork.

<p align="center"><img src="images/layout-guides.png" width="960" alt="Column and row guides with a margin, gutters and three custom lines"></p>

| Tool | Try it |
| --- | --- |
| **Arrange → Transform** | Pick one of nine reference points. Pin the center to resize a graph in place, or pin a corner to rotate a label around it. The reference applies to numeric edits. |
| **Arrange → Align to** | Select two or more objects and use the first or last selection as the alignment reference. The same choices appear on right-click. |
| **Arrange → Select matching** | Select one object, then choose a property such as typeface, fill, graph type or DNA style. Selecting a match includes its group. |
| **Layers** | Select related objects, assign a color tag and filter by that color, name or type. **Select matches** skips locked and hidden objects. Tags leave the artwork colors unchanged. |
| **Copy style / Paste style** | Reuse a graph’s colors and line settings while retaining the target data and axis limits. Copy a DNA style without changing the target strand lengths. |

<details>
<summary>Preview layer tags and transform controls</summary>
<img src="images/layer-tags.png" width="960" alt="Two chart layers selected with a blue tag filter">
<img src="images/transform-origin.png" width="960" alt="Graph rotated ten degrees around its center">
</details>

### Text, tables and repeating content

- **Text studio** controls paragraph layout, columns, spacing, text on a curve and linked frames. Use named paragraph and character styles to update several panels together.
- **Text wrap** lets a caption flow around a drawing. Choose the obstacle and frame, inspect its contour and adjust the gap on each side. Check subsequent linked frames for overflow.
- **Pin to text** attaches a small icon to a word or lets a larger object float beside a paragraph. Edit the preceding sentence to verify the anchor.
- **Figure table** inserts a table from a pasted range or a worksheet. Set number formats, merge headings, add rules or color values. Retain the worksheet link if you want the values to refresh.
- **Master pages** put common artwork on other artboards. **Data fields** and **Merge records** fill repeated layouts from worksheet records. Detach an instance when its content should stop following the source.

## Figure layout

Select the artwork for each panel and group it. In **Layout → Figure panels**, choose the rows, columns, spacing and labels. Fit the selected groups into the grid in layer order, or start with empty frames. Every label, frame and object remains editable.

<p align="center"><img src="images/panels.png" width="960" alt="Four-panel figure preview with lowercase letters, adjustable margins and spacing"></p>

| Tool | How to use it |
| --- | --- |
| **Scale bar** | Check the image calibration, set units and choose the desired length. A linked scale bar follows the image. Verify its length after cropping or scaling. |
| **Repeat selection** | Preview up to 100 copies with a horizontal or vertical offset, rotation and a scale change at each step. |
| **Rename layer** | Right-click and choose **Layers & order → Rename layer** to give an object a name without changing the text on the canvas. |
| **Export selection** | Right-click a panel or group and choose **Save & export → Export selection** to save that part of the figure with a small margin. |

## Layered drawings

Choose **Home → Open file** and select a drawing. Cellfolio reads `.af`, `.afdesign`, `.afphoto` and `.afpub` files up to 48 MiB directly. It does not open linked files or contact an external application.

1. Choose **Editable layers** and select pages. Enter `3, 1–2` to change their order. Choose whether to separate facing pages and artboards. Include hidden layers only if you intend to keep them in the copy.
2. Select a page to see the converted artwork. **Original** shows the file's saved thumbnail, when present. It can show a different page. **Details** lists substitutions and omissions. **Preview image** imports just the low-resolution thumbnail.
3. Choose **New figure** or **Add as artboards**. With one page selected, **Place on this artboard** adds it as a group. Master content starts locked. You can omit it, unlock the copies or import the master pages separately.
4. Open **Layers** to select a group or individual object. Inspect the stops, strokes, masks and effects in **Appearance**. For a photo mask, use its brightness or transparency channel. A linear or radial fade can have up to 20 visibility stops.

Choose **Relink images** to review named pictures on the selected pages. A missing picture with known bounds appears as an empty frame. A linked picture can have a stored preview. Choose **Missing only**, **Missing or linked** or **All matching placements**. **Match filenames** ignores folders and letter case. Use **Choose** on a row to pick a different filename. Check the placement count, especially when two folders used the same filename. **Update preview** shows the result before you import. You can reopen this dialog and remove a replacement.

![A replacement for one missing picture alongside two embedded pictures](images/relink-images.png)

Cellfolio stores the chosen pictures inside the new figure. It never follows a link or watches an external folder. Choose up to 48 PNG, JPEG or WebP files, each up to 12 MiB and 16 million pixels, with a combined limit of 24 MiB. A different aspect ratio fits inside the original frame. You can change the fit in **Picture frame** or replace a file later in **Resources**.

Select **Color adjustments** to revise an imported curve, levels, exposure, brightness and contrast, hue and saturation, six-color black and white, inversion, recoloring or selective color. A correction above several layers becomes a separate control on each affected layer. Check overlaps and colors against **Original**. Live Gaussian filters appear under **Effects**. Content clipped to a correction can be recovered in a hidden group by choosing **Include hidden layers**. Masked adjustments and unsupported blend modes are skipped and listed in **Details**.

Keep the original file. The reader recovers supported curves, multiple fills and strokes, gradients, embedded images, type, tables and some adjustable shapes. It substitutes bundled fonts and approximates spacing, special contours, blends and lighting. Pictures without names or placement information, some master text, adjustment layers and live filters may be missing. Each artboard supports up to 1,500 layers. On complex pages, check how the importer grouped the curves.

### Edit dense vector artwork

In **Open a layered drawing**, leave **Curves** on **Automatic** to keep ordinary pages as separate layers. If a page would exceed the layer limit, Cellfolio collects adjacent, simply painted curves into vector layers. You can also choose **Group as editable parts** on smaller pages, or **Separate layers** for a page that fits. The report lists the number of parts and vector layers.

A group of compatible curves with an effect, mask or shared opacity stays together so the effect applies once to the finished artwork. Named subgroups become saved part selections. **Separate layers** applies group effects to the individual members instead. Check overlapping areas if you choose this option.

- **Edit parts** changes individual shapes inside the layer. Select by color, move a path, edit its nodes or save a named selection. Automatic grouping preserves drawing order, solid colors, linear gradients and radial gradients. Text, individually masked curves and complex paints stay separate. Large SVGs use automatic grouping too.
- To make your own vector layer, select adjacent curves, rectangles or ellipses in one folder. Right-click and choose **Combine as artwork**. Name the layer and choose **Combine**. Rectangles and ellipses become paths. Choose **Keep original layers** to add the new layer as a copy.
- To edit some curves directly on the canvas, select the vector artwork and choose **Expand**. Pick all parts, a saved set or a range. The preview highlights the chosen paths. The other parts stay together on either side of the new curves in the layer stack. You can also expand traced images. On a layer with effects, **Expand** copies the chosen parts with their own fills and strokes. The original keeps its masks, effects and saved selections.

<p align="center"><img src="images/expand-curves.png" width="960" alt="Fourteen selected paths highlighted in a larger drawing, with a preview of the layer count after expanding"></p>

Use a copy to preserve named sets. If a crop, mask, adjustment, special stroke or other styling prevents expansion, leave the layer intact and use **Edit parts**. If an imported page still exceeds 1,500 layers after grouping, open a smaller selection or use the saved preview.

### Save a native drawing

Choose **Export** and select the `.af` format. Select the artboards you want to send. The preview shows the source page. The layer report and file size describe the actual file that **Save .af** will download.

- **Editable layers** keeps named groups, editable labels, curves, rectangles, ellipses, gradients and pixel layers. Under **Advanced text**, choose **Keep frames** to edit paragraphs and columns in one text box. This keeps paragraph breaks, indents, alignment, spacing, font changes and colored words. Small capitals and uppercase styling keep the original spelling. Superscripts and subscripts in frames and simple labels stay editable. Check the destination font for script support. The writing area becomes the frame for padded or vertically aligned text. Check the report and compare line breaks if fonts change.
- **Keep frames** also keeps [curved labels](#shape-the-line-under-a-label) on editable paths and supports text in a top-aligned ellipse with one column and no inset. The range, reading direction and Bézier handles travel with a curved label. The fitted size and letter spacing carry over. Check spacing after opening, especially on tight curves.
- **Separate lines** keeps each line editable at its current position. This also happens automatically for some lists, linked frames and special spacing. **Outlines** turns advanced text into curves to preserve glyph shapes. Tilted or upright letters, offsets from the path, overflow, dense sampled curves, warps and special decorations can also become outlines. Simple labels stay editable.
![The layered drawing export with a two-column legend and its frame count](images/advanced-text-export.png)

- **Pressure strokes** retain their centerline, handle positions and smooth or straight transitions on supported open curves. Widths above 100% use the widest point as the new base. The original drawing direction determines the order of the handles on reopening. Check sharp bends and the ends of the line. An angled pen, independent edges, unequal horizontal and vertical scaling, or a complex contour can require an expanded outline.
- **Fills and strokes** on a single curve can share one editable outline. Supported paints retain their order, line widths, dash spacing, individual colors and opacity. Linear, radial and conical gradients retain their stops with sRGB blending and extended edges. Check the midpoints and which paint follows the toolbar. Some combinations of masks, patterns or blend modes require separate objects or rendered pixels.
- **Editable adjustments** retain supported color corrections at the start of the effect stack. Keep corrections below shadows and outlines in the list. Smooth curves become natural cubic splines through the same points. Check the report for any rendered layers.
- **Live filters** include Gaussian blur before or between color adjustments and blur with **Preserve transparency**. The report lists them separately from layer effects. Exposure stays editable with an offset of 0 and output gamma of 1. Check soft edges and tonal values against the saved preview.
- **Editable fades** keep one smooth linear, radial or conical transparency and up to 20 stops. Inversion and strength are included in each stop’s visibility. You can intersect the fade with a supported shape or curve mask. **Extend beyond frame** keeps the fade editable over a wide stroke. Mirrored, spiral, square, diamond, stepped, repeated, reflected or feathered fades use pixels in the layered file. Multiple fades or a partial or inverted fade clipped at an outer stroke may also need a rendered layer. The export report lists these conversions. Removing a fade can reveal artwork underneath.
- **Live effects** keep shadows, glows, outlines, color and gradient overlays, blur, bevels and embossing editable. Linear, radial and conical overlays can stay live with sRGB blending between stops and no repeat. Masks on individual effects, other interpolation settings and more complex gradients use pixels on the affected layer. Select the layer and open **Appearance** to change their order and strength. Give highlights their own strength or blend a colored overlay with the drawing. The export report counts live effects. When a shadow or glow uses spread or a stack includes unsupported settings, Cellfolio renders the stack together on its own layer. Check lighting, blur edges and stacking after reopening.
- **Embed full pictures** is off by default. Turn it on to retain supported PNG and JPEG files at their original resolution with editable crop masks. These files include pixels outside the crop, source filenames and file metadata. Check the original picture count in the report. Unsupported edits and images processed in Image Lab use rendered pixels. For sensitive pictures, keep this option off and choose **One image per page**.
- **Image scale** controls the resolution of images and effects that need rendering. The report lists any extra pixel layers. **One image per page** flattens everything to preserve the rendered layout.
- **Include hidden layers and paints** is off by default. Enabling it includes hidden fills and strokes in supported paint stacks. Keep it off when sharing a figure. Clipping masks can be removed in another editor, revealing the artwork outside the mask. Choose flattened pages for a view-only rendering. Use **Credits** to save an attribution file. The document also includes artwork credits in its description.

The writer creates version 3 `.af` drawings. It exports plots, icons and brushes as artwork. Keep your Cellfolio project for the underlying data, image history, brush parameters, links and reusable components. For older editors, choose layered SVG, PSD or OpenRaster. Verify fonts, clipping and effects before publishing. The paired-cell example retained its drawing elements after a title edit and a second import. Results can vary with the file version and layer effects.

## Artwork and projects

### Manage a collection of figures

The home screen shows the current canvas, earlier drafts and saved copies, including figures created through MCP. Search by name or sort by date. Open the **…** menu on a card or right-click it to rename, duplicate, download, export or move that figure to Trash. A duplicate has its own identity. Restore a discarded figure from **Trash**.

<p align="center"><img src="images/gallery.png" width="960" alt="Project gallery with eight example previews and the per-figure actions menu open"></p>

### Save a reusable panel

Select the objects you want to keep. Choose **Save artwork**, name the selection and file it with tags. Review what the saved copy includes, particularly image sources and worksheet data. Use **My icons** to place a copy in another document. Use a portable artwork kit to transfer selected assets between computers.

### Turn an image into a vector icon

Choose **Icons → My icons → Image to icon**, or select an uploaded image and choose **Restyle**. The five previews use your image. Choose **Scientific** for a shaded illustration with an outer contour, **Flat color** for simplified fills, **Line art** for outlines or **Silhouette** for a single shape. **Original** keeps the pixels.

<p align="center"><img src="images/restyle.png" width="960" alt="Five style previews of a T cell with a large vector preview, editable swatches and controls for detail and outline"></p>

Start with **Remove edge background** for a plain backdrop. Adjust tolerance until the edges are clean. Choose a palette or sample colors from the image, then click any swatch to change it. Toggle **Original** and **Styled** to check small features before saving. Tracing runs locally and can merge or omit fine details. Check scientific features against the source.

**Save icon** adds the result to **My icons**. Open the **…** menu there to download PNG, download SVG for a traced icon, or **Restyle as new icon** from the original image. The source stays in your local library. A figure contains the placed result.

### Draw a membrane along a path

Press **B** or open **Brushes**. Choose a line, arc, ring or freehand path and drag on the canvas. Start with a pattern or select a built-in icon and click **Brush**. The [example vesicle](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/vesicle.cfpack) opens as an editable figure.

<p align="center"><img src="images/brush.png" width="960" alt="Vesicle with a lipid bilayer ring, draggable anchors and controls for pattern, size, spacing and angle"></p>

Drag a blue point to reshape the path. Click a white dot to add a point or Option-click a blue point to remove it. Switch the pattern, change size, spacing and angle, or flip the repeats to the other side. **Separate into icons** makes each copy independently editable. Older two-handle membrane and helix drawings remain editable under **Shapes**.

### Cut and reshape a brush

Select the brush and choose **Edit brush**. Click **Bézier** to show the violet handles. Drag a handle to adjust the curve through an anchor. Hold Option while dragging to turn one side independently. **Auto bends** returns to automatic smoothing.

Open **Cut & trim** and drag the markers on the canvas. Click the centerline to position the nearest marker. A single cut separates an open stroke or opens a ring. **Keep range** discards everything outside the markers. **Remove** cuts out the red section. Press Escape to cancel or undo the entire change after applying it.

<p align="center"><img src="images/cut-brush.png" width="930" alt="A red dashed range between two draggable cut markers on a curved vessel wall"></p>

DNA cuts snap between bases. Leave at least three positions and one base on each visible strand per piece. A cut retains the letters and independent end trims. On a biological brush, individual markers follow their piece of the path. Repeating tracks fit their new lengths. A pattern brush retains the positions of individual repeats until you ask it to redistribute them.

### Make a pattern brush

1. Select one or more icons, shapes, images, independent text frames or equations. Choose **Brush** in the selection bar. The pattern embeds a copy of the selection. You can move or delete the original artwork later.
2. Use the layers as one motif, cycle through them in order or mix them. Choose a standard shape, fit the pattern to a curve on the page or choose **Draw with brush**. A guide curve supplies the initial shape. Editing that curve later leaves your new brush unchanged.
3. In **Repeat**, fit the spacing to the length or set an exact count. Open **Variation** to taper the ends, introduce scatter or add variation in angle and size. The seed reproduces the same variation after reopening.
4. Click a single repeat in the preview. Drag it along the path or hold Shift to move it away from the centerline. You can also replace, flip, duplicate or remove it. Direct adjustments fix the repeat positions. **Redistribute** restores automatic placement.
5. Apply the brush. Double-click it to return to Pattern Studio. **Place source layers** puts a fresh editable copy on the page. **Separate** converts all repeats to independent layers. **Save artwork** adds the stroke to the figure and opens the artwork library for reuse.

Try [Circulating cells](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/circulating-cells.cfpack). The wall and cell brush follow the same initial path and remain independently editable. A pattern accepts 1–40 layers, up to 8 MB of source artwork, and a fixed count of up to 240 repeats. Separating a pattern must fit the page limit of 1,500 layers.

### Draw in symmetry

Open **Brushes → Ink** or choose a pattern brush. Select **Mirror** for one reflection, **Radial** for rotations or **Both** for reflected pairs. Drag the center and the violet axis handle. Hold Shift to snap to 15° increments. **Center** returns the origin to the middle of the page. **Lock** protects the axis while drawing. Guides are only shown in the editor.

<p align="center"><img src="images/symmetry.png" width="930" alt="A single pressure-sensitive ink stroke repeated at six angles with a reflected partner at each angle"></p>

With **Keep copies linked** enabled, changes to the original stroke propagate to the copies. Double-click a generated step to change the center, angle or number of rotations in **Blend & repeat**. Uncheck **Keep linked** to separate the copies. You can also apply the Symmetry layout there to a shape already on the page.

### Draw a chemical structure

Choose **Icons → My icons → Chemical structure** or **Images → Chemical structure**. Draw directly on the canvas, paste a SMILES string, start from an example or drop a local MOL, SDF, SMILES, CDX or CDXML file onto your figure. For a collection, choose the record or page to import. All layout, drawing and file conversion run inside Cellfolio.

<p align="center"><img src="images/chemistry.png" width="960" alt="The chemical editor showing an editable caffeine molecule, atom and bond tools, six styles, formula and mass"></p>

1. Choose a bond and drag from an atom. Click the end of a chain to extend it. Holding Shift lets you choose any length and angle. Click a bond with the single-bond tool to cycle through bond orders. A wedge points away from its narrow end.
2. Click a ring in the toolbar, then click the drawing. Start on an atom to share that atom or on a bond to fuse a ring. Drag to choose the side. Choose an element from the toolbar or the periodic table to replace an atom. Use **+** and **−** to adjust formal charge.
3. Choose **Select** or press **V**. Click one atom or bond to edit it, drag a box around several atoms, or hold Shift, Option, Command or Control to change the selection. Double-click an atom for the connected fragment. Move the selection, change its color or highlight, number atoms, show isotopes and place hydrogen labels.
4. Choose **Clean up** for a fresh arrangement. **Expand** adds explicit hydrogen atoms. **Condense** removes simple explicit hydrogens. Review stereo marks and conversion notes after changing the layout. The formula, molar mass and formal charge follow the current drawing.
5. The **Style** tab sets bond weight, spacing, labels, numbering and colors. Check **Save to My icons** to keep an editable copy. Choose **Place in figure** and double-click the placed layer later to continue editing. Undo inside this panel affects only the open sketch. Cancel by closing the panel.

Use the download control to export a structure as SMILES, MDL MOL V2000 or V3000, SDF, CDX or CDXML. SVG keeps the visual style. The figure project keeps both the style and the graph. Use MOL V3000 for enhanced stereochemistry. A sketch can contain up to 512 atoms and 768 bonds. File input is limited to 3 MB. Only the chosen molecular drawing is imported. Source annotations, reaction arrows and property fields remain in the original file. Expand aliases and query groups to specific atoms before import. Check the original for unusual valence, aromatic and stereochemical cases.

Cellfolio bundles [OpenChemLib JS](https://github.com/cheminfo/openchemlib-js) for chemical notation and geometry. Its [license notices](../public/openchemlib-license.txt) ship with the application. The exchange code uses the published [CDX binary](https://chemapps.stolaf.edu/iupac/cdx/sdk/IntroCDX.htm) and [CDXML](https://chemapps.stolaf.edu/iupac/cdx/sdk/IntroCDXML.htm) specifications.

### Turn a structure into a protein icon

Open **Icons → My icons → Protein structure** and search the [169 included drawings](structure-sources.md) by name or PDB code. Try [1UBQ](https://www.rcsb.org/structure/1UBQ) for ubiquitin. You can also double-click a PDB illustration already placed from **Bio icons**. The first model and the corresponding chain drawings are available offline.

- Drop a local PDB or mmCIF file into the structure browser, including gzip-compressed files, to work with your own structures or additional models. Choose **Look up another PDB code** to retrieve an entry from the public archive.
- Select a model and chains, drag to turn, Shift-drag to roll and scroll to fit the drawing. Use **Camera** to hide the front or back of a crowded view. The complete illustration redraws when you finish turning a large structure.
- **Cartoon** uses the helix and sheet annotations in the file. **Ribbon** traces the whole backbone as one continuous strip within each connected section. Change the width, color, shading and twist under **Style**. Unannotated segments appear as loops in the cartoon.
- To emphasize part of a chain, open **Ranges**. Click its start and end on the drawing, type the positions or select a helix or sheet from the file. Change the width and color or hide that section, then choose **Add range**. For example, highlight positions 23–34 of chain A in ubiquitin. Positions start at 1 on each chain and may differ from residue numbers in the file.
- Choose **SVG** to save the visible view as a vector file. **Save icon** adds it to your personal library and optionally places it on the canvas.
- Keep the 3D view to revise it later. The figure keeps simplified Cα paths, annotation marks and any extra components you include, even if hidden. Turn this option off to save the current projection only. The limit is 10,000 positions and 256 chains per model.

<p align="center"><img src="images/protein.png" width="960" alt="A cartoon of ubiquitin in Cellfolio with a helix highlighted in red and controls for marking a range"></p>

### Attach a label to a structure

Open [Labels in motion](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/pinned-labels.cfpack) and double-click the illustration on the right. The three pointers follow their positions on chain A. Open **Figure steps** and press **Play** to see how they move during rotation.

<p align="center"><img src="images/protein-labels.png" width="960" alt="The Labels tab with a pointer attached to position 27 on chain A and two more labels at positions 68 and 76"></p>

1. In **Labels**, click a chain to add a pointer. You can also pick a chain and type the position. Count from 1 at the start of each drawn chain. Check the numbering against your source before adding a residue name.
2. Enter the text and drag the label into place. **Pick target** moves its pointer to a different position. To mark a ligand, first include it under **Ligands**. A group pointer follows the center of the visible markers.
3. Choose a color, size, background, marker and leader. Use **Auto place** to move one label or **Arrange all** to lay out the labels together. Check the result at each angle, especially in a crowded drawing. Drag a label again for a precise adjustment.
4. Choose **Apply changes**. The text stays in place during rotation or model changes. When the target leaves the visible depth range or its chain is hidden, the label disappears until its target returns. Removing an included chain or component removes its attached labels.

Leave **Keep editable 3D view** on to revise up to 24 labels per drawing. The illustration uses local letter outlines for the captions in SVG, PDF and layered files. To keep an editable copy of the label text and attachments, save the Cellfolio project. In chat, try “Label chain A position 27 as ‘Helix’”, “Move protein label 2 to 85%, 40%” or “Arrange protein labels”.

### Compare several models in one icon

Open [Model comparison](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/model-comparison.cfpack) and double-click the large ribbon. In **Models**, choose **Model 1**. The first path comes to the front and keeps its color. The four smaller drawings are independent copies. Their labels and the legend are separate text layers.

<p align="center"><img src="images/protein-models.png" width="960" alt="Five illustrative models sharing one frame. A dark blue ribbon sits in front of four colored lines."></p>

1. Open a PDB or mmCIF file with multiple models. In **Models**, enter the model numbers to keep, for example `1–3, 5`, including the foreground. Choose **Compare**. For a saved session, choose **Keep several states** before **Style drawing**.
2. Use the arrows to switch the foreground. **Current model** turns the comparison lines off. Choose **One color** for a common line color, or **By model** for a palette. A color swatch in the list sets a specific model’s color. **Color foreground by model** applies individual colors or the palette to the front drawing too. Any local chain and range colors take precedence.
3. Choose a line style and width. Click an eye to hide a comparison line. The foreground keeps its components and full drawing style. Only the paths of the other models appear behind it.
4. To change the saved set, edit **Models to keep** and choose **Update**. **Keep only model** drops the other drawings when you apply the edit. Keep **Editable 3D view** enabled to turn and switch the models later.

All models use the same camera and frame, including hidden lines. Cellfolio preserves their relative placement in the file. It performs no automatic alignment or interpolation. Use drawings with corresponding paths and check the placement yourself. The example uses simulated paths.

A set can hold up to 24 models and 48,000 points across all included paths and markers. Included chains must have matching names, order and position counts. Selected component drawings must also match. If they differ, include fewer chains or components, or open the drawings separately. Keep the project for 3D edits. SVG and `.af` exports show the current projection.

### Rotate a drawing in Figure steps

Select an editable drawing. Right-click and choose **3D turntable** to turn, tilt or roll the view. Choose **Play models** to cycle through saved drawings instead. [Set the camera, choose live captions and export a movie](steps.md#rotate-a-drawing-in-figure-steps).

### Make a protein cutaway

Open **Home → Templates → Protein cutaways** or [download the two-page project](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/protein-cutaways.cfpack). The first page shows three views of the same drawing. The second uses artificial shapes to demonstrate component styles.

<p align="center"><img src="images/gallery/protein-cutaways.png" width="660" alt="Ubiquitin as a cartoon, a cutaway and a solid envelope, with a legend for helices and sheets"></p>

1. Double-click the center illustration. Choose **Envelope** in the row of drawing styles.
2. Drag the purple divider or use **Cover**, **Half** or **Reveal**. Set **Cut angle** to bring the opening around to another side. Drag anywhere else on the drawing to turn the model.
3. Choose shaded, solid colors, depth contours or outline only. **Radius** expands the shell around the paths. **Inside** and **Inside width** control the exposed line, ribbon or cartoon. Change the lighting separately.
4. Save the editable 3D view to return to the divider later. A fixed view and SVG keep the visible vector paths without the divider. In **Edit parts** you can select the **Backbone** or **Envelope** group for separate edits.

<p align="center"><img src="images/protein-envelope.png" width="960" alt="The diagonal divider and envelope controls for a partial cutaway in Cellfolio"></p>

The envelope is an illustration of the backbone. Its contours show relative depth in the drawing. It has no physical scale and does not report molecular area or volume. For surfaces from calibrated image data, open **3D stack** in Image Lab.

### Show a volume map

Open **Home → Templates → Volume views** or [download the editable example](downloads/volume-views.cfpack). Each panel uses the same simulated grid and two illustrative paths. Double-click a panel and choose **Map** to compare the drawings at the same contour level.

<p align="center"><img src="images/gallery/volume-views.png" width="900" alt="Three panels show a wire mesh, a single section and a shaded surface on the same pair of paths"></p>

1. Open a coordinate file or a saved session, then choose **Map → Choose a map**. Drop an uncompressed real-valued MRC, MAP, MRCS, REC or CCP4 volume onto this panel. Choose **Source** to see its dimensions, check spacing, pick a volume from a series or change how finely Cellfolio samples it.
2. Check **Position**. When the original structure and an orthogonal, calibrated map already share coordinates, Auto uses the XYZ origin. If that field is zero or absent and the grid starts are nonzero, it uses the starts and voxel spacing. When the two disagree, choose the intended field. Cellfolio applies the saved camera to both drawings for a session in the same scene coordinates.
3. For an included icon, a reopened drawing or a grid without orthogonal calibration, use **Center by eye**. Move, turn, scale or mirror the map independently. The panel marks manual adjustments. Check the original files for orientation and handedness. Cellfolio does not fit structures to maps or expand crystallographic symmetry.
4. In **View**, place the map in front of or behind the drawing. Try **Wire mesh**, **Contour stack**, **Single slice**, **Shaded surface**, **Solid surface** or **Silhouette edge**. The level is a percentage of the sampled intensity range. Move the section or change the start and end of the visible slab. Drag the preview to rotate both layers.
5. Keep the 3D view to retain a normalized 8-bit display grid with at most 64 samples per side, even when hidden. Turn off **Keep editable 3D view** to save only the visible paths. The original map, file name, units, header and intensity scale are discarded. Keep your source files for measurements in [Image Lab](guide.md#open-a-range-from-a-large-stack).

<p align="center"><img src="images/volume-map.png" width="960" alt="The Map tab shows a contour-level histogram, line color, opacity and plane controls"></p>

### Choose components in a structure

Open a PDB, mmCIF or supported session file. **Ligands** appears when the chosen drawing contains extra groups. The bundled backbone drawings omit these records.

<p align="center"><img src="images/protein-components.png" width="1000" alt="The Ligands tab with one of two artificial groups outlined for editing, a size slider and individual color controls"></p>

1. Filter the list by group, single atom or water. Choose a component by its short code, chain and list number. Click **Include**, or **Include listed** to bring in all matches. The number refers to the current list.
2. Click a component in the drawing. A dashed outline identifies it while you edit. Choose spheres, a single marker or a ring. **Ball and stick** and **Sticks** use the connections in the file. The editor leaves unconnected points separate.
3. Adjust the size and color of just this group. **Restore colors** brings back the element colors. Place all components in front of the backbone for emphasis or at their relative depth.
4. **Hide** keeps a group available for later edits. **Remove** excludes it during import. Components are chosen separately from chains. Review your selection before saving.

Each icon can include up to 512 extra groups, 2,048 points and 4,096 links. The reader skips hydrogen and duplicate alternatives. Marker size, color, placement and overlap are illustrative. [Check how session files are read](session-files.md).

### Open a saved molecular session

Drop a saved molecular session onto your figure, choose **File → Open** or use **Icons → My icons → Protein structure → Open file**. The file opens in Cellfolio even if the viewer is closed or uninstalled.

<p align="center"><img src="images/saved-session.png" width="960" alt="A saved drawing in Cellfolio with a two-state protein, a hidden object and a named selection"></p>

1. Choose an object or a saved selection. **All visible objects** preserves the relative placement of displayed structures. If a drawing has several states, choose a foreground state. Use **Keep several states** to [compare models in one frame](#compare-several-models-in-one-icon).
2. **Use saved camera angle** starts the icon at the orientation of the saved view. Turn it off to use the model axes. **Use saved chain colors** is available for uniform ribbon colors in CXS files and custom chain colors in PSE files stored in the file.
3. Choose **Style drawing**. Edit the angle, chains, ranges and palette as for any other protein. Open **Ligands** to add available components before saving. Closing the session picker discards the original records.

The reader accepts `.pse`, `.pze`, `.psw` and `.pzw` sessions and version 3 `.cxs` files. Files can be up to 32 MB, or 96 MB after expansion. Use a PDB or mmCIF file if the session contains unsupported records. The drawing requires a connected Cα trace. Camera zoom, viewer-specific materials, maps, surfaces and movie timelines do not transfer. [Reader details](session-files.md) explain format compatibility.

### Import an open drawing or molecular view

To copy an existing session, expand **Icons → My icons → Import an open session** in the desktop app. These optional commands use the [local app connectors](../desktop/README.md#local-app-imports).

- For a chemical scheme, choose the open drawing. Use **Entire drawing** for a complete scheme or **Selection** for the selected structure.
- For a protein scene, **Current view** captures the full scene in the current orientation with a transparent background. **Protein icon** reads coordinates for the chosen object or selection and opens the Cα styling controls.

Preview a snapshot, then add it to the figure, save it to **My icons** or choose **Restyle**. Snapshots are PNGs. Import again after changing the source document.

**Manual transfer** is also available under **Protein structures → Import an open session**. Select whole residues in the molecular viewer. In Cellfolio, choose the matching transfer option and copy the generated command. Run it in the viewer's command line. Cellfolio reads the selected coordinates from a temporary local file and opens the styling preview. Check whether the generated command uses the named selection `sele` in state 1 or the current selection. The viewer's camera and surface rendering do not transfer.

## Editing

### Resize freely or keep the aspect ratio

Choose **Arrange → Resize → Free** to change width and height independently. **Proportional** keeps the ratio when dragging a corner or typing a dimension. The same setting works on a single object, a group or a selection. Cellfolio remembers your choice. Hold Shift to reverse the corner behavior for one drag, or use a side handle to change only one dimension.

<p align="center"><img src="images/resize.png" width="960" alt="The Arrange panel with Free selected and side and corner handles around a T cell"></p>

### Edit text directly on the figure

Press **T**, then click or drag to draw a text box. Double-click an existing label to edit it in place. Select characters to apply bold, italics, underline, subscript or superscript. In the example below, only the plus sign in CD8⁺ is raised. Font, size, color, alignment and line spacing apply to the whole box.

<p align="center"><img src="images/text.png" width="960" alt="In-place editing of CD8 positive CAR-T cell with the plus sign selected and superscript enabled"></p>

For mixed-case abbreviations, small capitals and inline scripts, keep the text editable. The bundled outlines include extended Greek, phonetic letters and mathematical symbols. If a character has no local outline, review the warning and check the exported figure.

Press **Enter** for a new line. Click outside the box or press **Ctrl/⌘ + Enter** to finish. **Escape** cancels the edit. Drag a side handle to wrap text at a different width without changing the font size. An edit counts as one undo step.

### Insert a symbol or unit

1. Place the caret or select the letters to replace. Choose **Ω** above the canvas. In **Text studio**, open **Insert symbol → All symbols & units**.
2. Enter a name, a symbol or a code such as `U+03B1`. Try `lambda`, `standard deviation`, `equilibrium` or `um2`. Choose **Units** for strings such as µm² and mg mL⁻¹. Use the typeface and bold filters to check coverage. These filters change the preview only.
3. Double-click a result, or select it and press **Enter**. In the search box, press the down arrow to move into the grid. **Escape** restores the selection without inserting. **Favorite** and **Recent** keep shortcuts on this device.

![The symbol browser with square micrometres selected in the unit list](images/symbols-and-units.png)

The browser lists 5,219 printable characters and 40 unit combinations. A substitute font is identified in the preview when needed. The unit combinations are editable text. Inserting a unit does not convert values or change calibration. Character names come from the bundled [Unicode data](../public/unicode-license.txt).

To edit a label in chat, select it and ask “Replace ‘unit’ with square micrometre”, “Insert uppercase sigma before ‘signal’” or “Make ‘p’ italic”. Match capitalization exactly. If a digit occurs more than once, give the surrounding text as in “Subscript ‘2’ in ‘H2O’”. Choose **Review** to check the change before applying it.

### Shape the line under a label

Select a label and open **Text studio → Layout**. Start with **Arc**, **Wave** or **Bend**, or use **Follow a shape or line** to copy a curve from the canvas. The round handles set how much of the line the text can use.

![A curved label in Text studio with an independently adjusted outgoing handle](images/label-baseline.png)

1. Choose **Edit baseline points**. Drag a square to move it. Use the arrow keys to nudge the selected point one pixel, or hold Shift for ten pixels. The first edit saves the preset as a custom curve.
2. **Smooth** gives a point two handles where the line continues on both sides. Drag a round handle to change the tangent. Hold Option or Alt to move just that handle, or turn off **Link tangents**. **Corner** removes the handles.
3. Double-click the line to add a point without changing the curve. **Insert** splits the next segment in half. **Point**, **In** and **Out** show the selected position as a percentage of the frame width and height, measured from its upper left.
4. Choose **Done editing points** to return to the range and spacing controls. **Reverse** changes the direction of the letters. **Apply text** saves the label. You can reopen it to edit the wording.

A closed curve has one shared start and end. For an older baseline with more than 512 samples, review the error estimate before simplifying. **Undo** restores the original samples.

In chat, try “Bend this label into a 150 degree arc”, “Move baseline point 2 up 8 px” or “Smooth point 2 of the baseline”. Review each change before applying it.

### Bend letters while keeping the text editable

Right-click a label and choose **Text & references → Warp letters**, or open **Text studio → Warp**. This changes the shapes of the letters. To keep their shapes and rotate them along a line, choose a path in **Layout**.

<p align="center"><img src="images/letter-warp.png" width="960" alt="Calcium influx in two colors, with the letters following a wave"></p>

1. Choose a preset such as **Wave** and adjust **Amount**. **Transpose axes** changes the direction of the bend.
2. Choose **Refine as a smooth mesh** to adjust one part of the word. Drag a point or enter its position as a percentage. Use **Curved envelope** to shape the four edges with Bézier handles.
3. Edit the wording, marks or colors and check the preview. **Remove warp** restores the original letter shapes and keeps those edits.

<p align="center"><img src="images/letter-envelope.png" width="960" alt="The edited label reads Calcium signal. The envelope handles adjust its upper and lower edges."></p>

Keep a `.cellfolio` project to revise the text. Converting to outlines or exporting the warped lettering to a layered `.af` document produces curves.

### Find an illustration

Open **Icons** and switch between **Bio icons** (6,244 illustrations) and **ML icons** (342 illustrations). Each collection keeps its search, filters and scroll position while you switch. Pin categories or topics and mark favorites with the heart. Cellfolio remembers the last library you used on this device.

**Bio icons** has 20 subject categories. **Cells** brings 521 entries together across collections. Choose **Simple cells** within that category to see 86 simplified or adjustable illustrations, including helper and cytotoxic T cells, dendritic cells, microglia and epithelial cells. **Cell structures** and **Membranes** contain components. **Proteins** includes receptors, transporters, antibodies and structure drawings. Search still recognizes original source categories. Pin any subject to keep it above the results.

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
| Prepare a figure | Hide or lock objects in **Layers**. Export SVG or PNG, print to PDF or save an editable `.cellfolio` project. Check the [sharing notes](guide.md#storage-and-sharing) before sending an editable or layered file. |
