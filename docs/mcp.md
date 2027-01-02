[Cellfolio](../README.md) · [Getting started](guide.md) · [All tools and editor commands](reference/mcp.md)

# Working with an assistant

Use the in-app conversation for questions, draft figures and reviewed edits. For an assistant that works with saved projects, Cellfolio also includes a local MCP server.

| | In-app Assistant | Project MCP server |
| --- | --- | --- |
| Start | Open **Assistant** in the desktop app | Register a local server with an MCP client |
| Context | A bounded description of the current selection or visible page | The connected Projects collection and its reusable artwork |
| Editing | Review a proposed change and apply it in the editor | Run tools, preview changes, create revisions and manage library entries |
| Science | Choose a worksheet, open a graph or statistical method, or review an image operation | Analyze worksheets and images with the included desktop science engine |

## In-app Assistant

Open **Assistant** and leave **Cellfolio** selected. The full desktop app runs the language model and the figure tools on your device. You can work without a network connection, account, model download or separate application.

[Follow one conversation from an image to a finished figure](one-chat.md). Try it on simulated spots, then change the threshold to update the mask, measurements and histogram together.

| Try this | What you can review |
| --- | --- |
| “What am I editing?” | The current selection, labels and sizes |
| “Check the layout” | Publication checks, overlapping text boxes and uneven spacing |
| “Align and space the selected layers” | Before and after views of the changes |
| “Match the selected graphs in a row and share the Y axis” | Plot alignment, shared limits and a side-by-side preview |
| “How do I plot competing risks?” | A local guide with a link to the model editor |
| “Rotate each object 15 degrees then align their tops” | Both transformations in a single undo step |
| “Shorten my figure labels to 6 words” | A suggested rewrite for up to six labels from the included model |
| “Add a 24 base pair DNA brush” | An editable paired strand |
| “Add a 24-well plate with A1:B3 in teal and C4 in orange” | An adjustable plate with seven marked positions |
| “Set the liquid level to 75%” | Change the height of the liquid in a selected vessel. |
| “Make the third bouton orange and 20% larger” | Restyle one terminal on a selected synaptic contacts brush. |
| “How do I import a CDXML file?” | A step from the guide and a button to open the chemical editor |
| “Plot Signal vs Time” | Preview a scatterplot with Time on X and Signal on Y. |
| “Run a paired t test on After and Before” | Check the matched observations in each row. The displayed difference is After minus Before. |
| “Make a kymograph of my stack” | Open the path and trace editor for the selected image. |
| “Draft Input → Encoder → Classifier” | A new figure with your exact stage labels |

<p align="center"><img src="images/assistant-skills.png" width="1040" alt="The assistant updates the title on a draft comparison of two cell types. Both drafts have a preview alongside the unchanged working figure."></p>

Use the same conversation for questions, drawings and edits. The **Skills** button and `/` offer shortcuts for a single message. **Build** in the toolbar opens the same composer.

1. Ask “Build a figure showing Input → Encoder → Classifier”. Use two to eight short labels. Arrows preserve the sequence.
2. Continue with “Make it a cycle”, “Use the teal palette” or “Add Output after Classifier”. Each version has its own preview.
3. Choose **Review draft** to change artwork, text and order. **Insert in this figure** places the drawing as a group. **Open in new tab** creates a separate page in a new project.
4. Ask a question or describe a change. For edits to existing layers compare the preview, then discard or apply. Applying creates one undo step. If the page or selection changes, request an updated proposal.

To start with artwork you already placed, select two to eight icons or text labels. Choose **Skills → Build a figure → Use selection**, or ask “Turn my selected icons into a workflow”. Cellfolio reads rows from left to right and keeps the original icon IDs. Ask for “top to bottom” to use vertical order. You can ask a guide question between revisions.

Use **Revise in chat** under any preview to make another version from that point, even after inserting a copy. Try “Swap steps 1 and 2”, “Move step 3 before step 1” or “Change the icon for step 2 to DNA”. Check the label after changing an icon. Each revision has its own preview and only changes the canvas when you insert it.

### Adjust a drawing in chat

Ask “Draw a 96-well plate” and apply the proposal. Select the plate, then ask “Paint A5:C8 purple and row H #008088”. Check the [plate](illustration.md#draw-labware-and-paint-wells) in the two previews. To clear one address, ask “Restore wells H4”.

<p align="center"><img src="images/chat-plate.png" width="930" alt="Side-by-side review of a plate with 24 new well colors"></p>

Select a bilayer and ask “Shorten both tails on layer 2 by 25%”, “Bend the right tail of copy 3 on layer 1” or “Make the heads on layer 1 wider by 10%”. With the channel brush, try “Color the left wall of marker 1 green”. Review the changes before applying them. The original drawing remains editable.

For [brush copies](illustration.md#change-a-single-repeat), chat uses the numbers in Brush studio. Try “Draw a synaptic contacts brush”. Select the result and ask “Make copy 3 on layer 4 orange” or “Move copy 3 on layer 4 to 52%”. If several layers match, specify the layer and copy shown in **Copies**.

The local assistant and `assist_figure` can propose these changes. Include the project ID and the selected drawing in `ids` for an edit. Preview commands use zero-based track and copy numbers and leave saved projects untouched.

### Fit an edited icon

Use `inspect_artwork` with `frame: true` to check `artwork.source` and the visible bounds `artwork.ink` in original SVG units. `artwork.overflow` reports whether a part extends past the frame. The `frame` values use fractions of the original width and height. They can extend beyond 0 and 1.

```json
{"op":"parts","ids":["icon1"],"options":{"frame":"expand","padding":3}}
```

In `edit_figure`, combine the [frame change](illustration.md#show-parts-beyond-an-icon-edge) with part edits to measure the updated drawing. Choose `expand` to add space or `fit` to remove excess margins too. Both take 0–50% padding and default to 2%. Choose `original` to restore the initial frame or provide `frame: {"x":-0.1,"y":0,"w":1.1,"h":1}` to extend just the left edge. By default, the artwork stays in place. Add `keepSize:true` to keep page dimensions, including any page crop. A smaller frame or a crop can still hide details. When `estimated` is true the renderer used vector bounds. `preservedSource` means it kept the original footprint for details without measurable outlines, such as text. Check the preview before trimming.

In chat or `assist_figure`, select one or more icons and ask “Fit the icon frame with 3% padding”. Add “and keep the same size” for a fixed box.

### Adjust a mask in chat

Select the artwork and ask “Add a radial fade to effect 1” or “Limit effect 1 to the left half”. Count effects and layer masks from the bottom of their lists, starting at one. Use “Feather mask 1 by 6 px” or “Copy layer mask 1 to effect 2”. An effect must have room for the mask. Ask “Move stroke 2 up 12 px” to shift the painted mark on the page, or “Move stroke 2 to position 1” to change the stroke order.

Both chat and `assist_figure` return a proposal. A connected assistant receives short mask summaries and editable layer references. The brush path, individual pressure readings, image bytes, mask names and vector outlines stay local. Review the result before applying.

### Compare three designs

Ask **“Build a teal frameless workflow showing Image → Patches → Transformer encoder → MLP → Class probabilities”**. Click a thumbnail to change the preview or choose **Compare** for a larger view. Ask **“Use option 2”** to keep a separate version in chat. Your page stays unchanged until you insert a design.

<p align="center"><img src="images/draft-designs.png" width="1040" alt="The same five editable model stages arranged as a pathway, timeline and two-row sequence"></p>

- A workflow keeps its arrows. **Two rows** reverses the second row to continue the sequence. **Vertical** works well in a narrow panel.
- Compare several objects with **Comparison**, **Grid** or **List**. These designs have no arrows.
- For a **Cycle**, **One to many** or **Many to one**, the three designs vary the icon frames and preserve the route. A branching diagram starts with the shared input. A merging diagram ends at the shared output.
- Choose **Review draft** to change the layout, palette or icon frames. **Solid color** and **Light fill** are opaque. **Outline** draws a border. **No frame** leaves the icons on the page.

Use **Open all three in a new tab** to keep each design as an editable group. Try a [model workflow without frames](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/lessons/model-layouts.cfpack) or a [comparison of cell types with solid fills](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/lessons/cell-layouts.cfpack).

With MCP, pass `compare: true` to `assist_figure` for a numbered PNG. Each entry in `choices` has a `figure` you can pass directly to `create_figure`, or as `previousFigure` in a follow-up. For manual layout use `pathway`, `timeline`, `folded`, `vertical`, `comparison`, `grid`, `list`, `cycle`, `split` or `merge`. Set `frame` to `solid`, `tint`, `outline` or `none`.

### Animate a draft before inserting it

Choose **Animate draft** under a design or ask **“Build an animated workflow of Image → Encoder → Classifier”**. Try “Hold step 2 for 3 seconds”, then “Use a timeline”. The timing stays with the step number. “Rename stage 2 to Features” edits the label on the drawing. “Rename step 2 to ‘Represent the image’” changes the name in the filmstrip.

<p align="center"><img src="images/draft-steps.png" width="1040" alt="The third step of a five-stage model drawing is selected. Its label and individual timing are editable before insertion."></p>

Choose **Review steps → Insert with steps** to add the drawing and animation together. One undo removes both. A page that already has steps keeps them and opens the new drawing on another artboard. **Cancel** leaves the project unchanged. [Open the five-stage example](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/lessons/animated-model.cfpack).

With MCP, pass the draft's `figure` as `previousFigure` in `assist_figure` and ask “Animate this draft”. Omit the project ID to start on an empty canvas. Give the next call the returned `stepPlan` as `previousSteps` and ask for timing, artwork or layout changes. To save, use the complete `edit_figure` call under `edit`, first with `dryRun: true`, then with `dryRun: false`. Its `@draft` reference binds each step to the new layers on insertion.

### Make and revise figure steps

Ask **“Reveal this figure in six steps”** on an open diagram. Use the arrows in the reply to check the sequence. Ask “Hold step 4 for three seconds” or “Make the last transition a fade”. **Play** previews the proposal. Choose **Review steps → Apply steps** to keep it. Use `/present` to direct a single message to this skill.

<p align="center"><img src="images/chat-steps.png" width="1040" alt="The assistant previews step four of six for a model diagram with the full figure unchanged."></p>

For a graph, select it and ask “Animate the selected graph over two seconds”. For artwork on a curve, select the artwork and the guide. Ask “Move the selection along the path from 20% to 90% in two seconds” and then “Hide the guide”. [Try these steps on a worked example](steps.md).

With MCP, pass the saved project `id`, selected layer `ids` and a `question` to `assist_figure`. Supply the returned `stepPlan` as `previousSteps` on the same board to revise the preview. The returned `edit.arguments` use `dryRun: true`. Review them before setting `dryRun` to `false` and calling `edit_figure` to save a new revision.

For explicit motion, open the **Gradient descent** example. Use the following `commands` in `edit_figure`. They replace the six steps in the preview with a two-step move. Set `append` to `true` inside `options` to keep the six original steps.

```json
[
  {
    "op": "storyboard",
    "ids": ["iterate"],
    "options": {
      "action": "build",
      "mode": "path",
      "guide": "objective",
      "start": 0.04,
      "end": 0.75,
      "facing": "fixed",
      "showGuide": true,
      "transitionMs": 2400
    }
  }
]
```

Use `inspect_figure` with `storyboard: true` to list step times. Include `step: 2` to inspect the second step's layers and positions. For `export_figure`, set `format` to `mp4`, `gif`, `apng` or `webp` for animation, or set `storyboard: true` with `pdf`, `pptx` or `zip`. Use an SVG or PNG export with either a one-based `step` or elapsed `timeMs` to review one frame.

For video, try `{"format":"mp4","width":1280,"fps":24,"videoQuality":"high"}` with your project `id`. Choose `compact`, `standard` or `high`. The MP4 has no audio and uses an opaque background. Leave out `repeat` and `transparent`. Use `width` and `height` in the reply for the final even pixel dimensions.

Set `videoFrame` to `wide`, `classic`, `square` or `portrait` to change the aspect ratio. At 1,280 px wide, `wide` gives a 1,280 × 720 video. `videoFit` defaults to `fit` and keeps the full page in view. With `crop`, the image fills the frame and the edges can be cut off. Set `videoPosition` from 0 at the left or top through 50 at the center to 100 at the right or bottom. These settings affect only the export.

### Select pixels from a large stack

Use `stack_window` to read a TIFF, BigTIFF, MRC or zipped OME-Zarr file in pieces. On the desktop, send `{"chooseFile":true}` to display the system file picker. The user's choice gives this connection a ticket for that one file for ten minutes. The caller cannot supply a path. You can also send `file` with `name` and base64 `bytes` for files up to 64 MiB, or `id`, `object` and an optional `sourceIndex` for a complete original in a saved image.

Omit `ranges` to see the file dimensions, storage type, scale and space available. Choose a zero-based `series` for a multi-series file. If the selection exceeds the limit, check `suggested.first` for full sampling over a smaller area or `suggested.sample` for a coarser selection. Nothing is placed during inspection.

For a local OME-Zarr store on the desktop, send `{"chooseFolder":true}` to choose one `.zarr` directory. The ticket has the same lifetime and inspection rules as a single file. A folder must have root metadata and regular, unlinked image files. Use `chooseFile` for a ZIP or pass `file` with a name and base64 bytes up to 64 MiB. Inspect the series, levels and axes before specifying ranges. An indexed shard can supply individual chunks. No paths or external URLs are accepted.

For Zarr, `stack.store` describes the storage version, axis order, chunk shape, optional shard shape and recorded offsets. When a level has fewer depth samples, specify Z in that level's coordinates. The embedded `raw.window.store` records the numbers of chunks read and filled, plus selected channel display settings where available. Verify filled areas before taking measurements. `process_image` and `read_image` accept `export` values `zarr`, `zarr2` and `zarr_pyramid` to write OME-Zarr 0.5, 0.4 and 0.5 with XY previews, respectively. All three deliver a self-contained ZIP with the full processed stack at level zero. Nonlinear palettes and gamma reduce to a channel color and limits.

For TIFF, `stack.compression` describes the first plane at the requested size. Check `stack.notes` before measurements. JPEG, JPEG 2000 and WebP may contain lossy data. The saved source records all compression methods actually used by the selection in `raw.window.codecs`. Decoding is local and works on the strips or tiles that intersect the requested samples. `stack.sampleBits` gives the original packed precision. Check `stack.paletteSize` for indexed inputs. The selected source keeps the 16-bit red, green and blue values for each index as successive groups of 12 hex digits in `raw.window.palette16`. The image display uses an editable stepped color map. Measurements use the original indices.

If `stack.levels` is present, each item lists an `index`, oriented width and height in `x` and `y`, compression and tile storage. The default `level: 0` reads original pixels. Set `level` to an available index to read that stored resolution. For example, when level 2 exists, use `{"ticket":"…","level":2}` to check spacing, then add `"ranges":{"x":[0,99],"y":[0,99],"c":0}` to read the first 100 × 100 pixels of channel 1 at that level. Choose coordinates within the returned bounds. Each requested plane must have a matching level. The embedded source records the chosen `level`, `fullSize` and selected spacing for reduced images.

```json
{
  "ticket": "selection returned by the desktop picker",
  "ranges": { "x": [30, 189], "y": [10, 149], "z": [4, 29, 2], "c": 1 },
  "dryRun": true,
  "preview": true
}
```

Indices start at zero. Each axis accepts one index, an inclusive pair or an inclusive range with a positive step. An omitted axis keeps every sample. The example selects the second channel, 13 slices and every time point. Check the returned shape and spacing. Set `dryRun` to `false` with the same ranges to place a new image. A `run_workflow` step can reuse an existing ticket with explicit ranges. Choose the file outside the workflow. Use `{"ticket":"…","forget":true}` to end access early. The placed image remains editable from the embedded samples. See the [visual range picker](guide.md#open-a-range-from-a-large-stack).

### Open and export volume maps

Supply `process_image` with a named MRC, MRCS, REC, MAP or CCP4 file and its base64 bytes. Inspect `sources[0].map` for the file's column, row and section axes, XYZ grid start, origin, sampling, angles and byte order. Outputs use spatial XYZ axes. A volume series advances along T. Use `recipe.position.c` and `recipe.position.t` to choose a zero-based channel and frame. Export `mrc` for that volume or `mrc_stack` for all 3D frames in the selected channel. Both write a new zero origin. Check calibration and warnings before using physical distances. See [Volume maps](guide.md#volume-maps).

### Play an image and a graph together

Place an editable stack with `edit_image`. Use `read_image` to check the available planes and calibration. Pass the saved revision ID and exact layer IDs from `inspect_figure` to `play_image`. For example, the following preview plays every second time point from a 45-frame stack at six frames per second.

```json
{
  "id": "project-id",
  "images": ["stack-id"],
  "sequence": { "axis": "t", "first": 0, "last": 44, "step": 2 },
  "graphs": ["plot-id"],
  "captions": ["timestamp-id"],
  "mode": "both",
  "link": "value",
  "fps": 6,
  "preview": true
}
```

Check the returned positions, unit and middle frame. To save a new revision, repeat with `dryRun: false`. Use `run_workflow` to place and animate a stack in one revision. A single playback step suffices for MP4, APNG, WebP or GIF. For a still at a specific time, set `timeMs` on a PNG or SVG export.

- Source indices start at zero and the last index is inclusive. Use `t` for time, `z` for depth or `c` for channels. With `merge: true` a final channel composite has no numeric position. Simultaneous stacks must have matching coordinates and units.
- Use `link: "value"` to follow the coordinates returned with the frames. Check that the units match the graph. Use `scale` and `offset` to convert units or align origins. With `index`, X is the one-based source number. With `relative`, the marker simply travels across the plot. A caption can use `{label}`, `{value}`, `{unit}` and `{index}`. A plain label shows the frame description.
- Leave out `step` to append. Use a step ID or number starting at one to replace playback. Omit `sequence` to reuse the saved planes. Set `startFrame` and `endFrame` to trim those planes, counting from one. Set `reverse` for backwards playback. The step duration sets playback speed independently of the export frame rate for transitions.
- Edits re-render playback from the retained image. Call `play_image` with `images` and `remove: true` to discard the stored frames on all steps for those images. The poster, original pixels and linked measurements remain in place. To stop playback in just one step, use the `storyboard` operation with `action: "stopMovie"`.

### Revise a playback proposal

Call `assist_figure` with a saved figure ID, `question: "Play this stack with both graphs at 5 fps"` and `preview: true`. Use `ids` to choose between multiple stacks or graphs. For a follow-up, pass the returned `moviePlan` as `previousMovie` with `question: "Reverse it and show only frames 5 to 30"`. The plan holds layer IDs and settings. The response includes a proposed `play_image` call with `dryRun: true`. Review the frame count, graph links and units before setting it to false. Proposals leave the saved project unchanged.

For text on the image, set `sequence.labels` to `overlay`. Set `sequence.background` to a six-digit hex color for a solid label background. The original measurements stay unchanged.

### Place a draft on the current page

Click **Show on page** or ask “Put it beside the chart” or “Place it below the image”. The placement preview includes the current artwork. Click **Insert diagram** to confirm. If you edit the page, refresh the preview before inserting it.

For a closer look choose **Review draft**. **Find empty space** leaves existing layers in place. If there is no clear space, Cellfolio offers another artboard. **Arrange side by side** and **Stack vertically** move and scale the current artwork together. To set a custom position, drag the outline or use the arrow keys, with Shift for larger steps. Adjust **Width** and check for overlap. **Draft only** previews what will open in a separate tab.

<p align="center"><img src="images/draft-placement.png" width="1040" alt="The placement preview fits an editable three-step diagram beside a simulated image. The dashed outline marks the new group."></p>

**Find examples** opens an editable project in a new tab. Ask “Show me an example of a paired t test” or enter `/example image:analyze.particles`. Click **Open copy** to select the result in context. The nine workbooks use simulated inputs. Ask for the method without the word “example” to work with your own inputs.

**Plot data**, **Analyze data** and **Work on an image** find built-in methods on this device. Choose the worksheet in chat or select an image before opening a tool. For an image tool, the chat shows which image **Open** will use. Select a different image on the canvas to change it. With no suitable selection, **Open** starts with a demo image. **Sample** opens a simulated image with the tool already applied. Adding the sample leaves your original in place. Without data, Data Lab starts with a labeled example. Confirm the variables, sample type and settings before adding the output. The assistant does not infer a study design or report a statistic from a prompt.

<p align="center"><img src="images/assistant-data.png" width="1040" alt="A graph of paired changes in a simulated worksheet. The next chat message offers to open a paired t test with that worksheet selected."></p>

### Paste cells or attach a worksheet

Paste a rectangle of cells in the message field. You can also drop a file on the message or click the paperclip. For CSV, TSV or delimited text, check the headings, separator and decimal mark. For a workbook or analysis project, choose one worksheet. Click **Attach to chat** and ask “Plot a line graph of Signal vs Time”.

<p align="center"><img src="images/chat-paste.png" width="1040" alt="Eleven rows of simulated observations in the data review window. Time, Signal and Reference are numeric columns."></p>

The paperclip adds a local input to one request in the current tab. Click its name to review it or the × to remove it. Only insertion adds the worksheet to the project. The worksheet, message and response for that attachment stay out of connected chat history. Once you add the chart, visible labels can appear in the figure summary. For the project server, use `inspect_paste` with supplied text to preview cells and column suggestions. The server cannot read your clipboard.

### Compare graphs in chat

Select a linked graph or attach a worksheet. Ask “What could I plot from this worksheet?” to review a page of suggested plots. **Compare graphs** opens all compatible views. **Review page** opens the proposed layout. No graph is placed until you accept the page. These previews and their follow-ups run on this device even when you select a connection.

Try “Use Signal as the response”, “Group by Condition”, “Only histogram and summary”, “Move panel 2 first”, “Use one column” or “Animate the panels”. Assignments use worksheet headings. Confirm matching explicitly with “The rows are matched” when the same units were measured in both columns.

### Preview a result in chat

Use worksheet headings in the question. “Plot a histogram of Area” selects one measurement. “Plot Signal vs Time on sheet Trial” uses the **Trial** worksheet. Put a heading such as “Dose and time” in quotation marks so Cellfolio can distinguish one heading from a list. You can also use positions, as in “Run a paired t test on columns B and C”.

Check the assignments in chat. If several worksheets match, choose one. You can swap columns by choosing an already assigned input. Small, named requests for common plots and tests preview automatically. Otherwise use **Preview here**. With no worksheet, try **Preview sample here** for simulated inputs. Study planning tools open in Data Lab to review the design.

Use **Result** to compare the graph with its tables and read any **Calculation notes**. Choose **Insert graph** or **Insert table**, then **Choose another result** for the same analysis. Each insertion is a single undo step. Both results read from the same worksheet. Double-click either to review all the settings. A changed worksheet requires another preview before insertion.

<p align="center"><img src="images/chat-result.png" width="1040" alt="The paired test for 14 simulated scores in chat, together with a graph of the same observations"></p>

The [editable workbooks](workbooks.md) include a chat shortcut for each graph, analysis and data preparation method. Double-click a result in a workbook to inspect that exact example.

To distinguish tools with the same name, specify a full ID. For example, `/image effect:invert` opens a layer adjustment and `/image image:edit.invert` opens an image operation. In MCP, pass the same ID as `question` with `skill` set to `image`. A worksheet or graph uses the `data:` prefix, for example `/plot data:xy`.

The built-in model can make mistakes. Check generated text, stage names, comparisons and figures before using them. Layout checks use bounded layer metadata. The model cannot see the contents of an image. The browser and lighter builds keep layout, editing, exact drafts and guide lookup without generative writing.

### Revise a graph in chat

Start with a graph preview or select one graph on the canvas. Click the preview to enlarge it. Open the settings below the columns to change the drawing style, bins or error bars when the method supports them. You can also ask for changes in the same conversation.

| Request | What to check |
| --- | --- |
| “Use lines and points. Make the first series teal.” | Check the series name and its color. Repeated marks sharing one color stay together. |
| “Swap the axes” | A two-column XY graph swaps the worksheet roles, labels and numeric limits. Check the order shown in chat. |
| “Plot a histogram of Area with 12 bins” followed by “Switch to percent” | Check the Y label and the bin count. Each bar now shows the percentage of observations in its bin. |
| “Label the X axis ‘Time (min)’ and move the legend to the top” | The numbers stay unchanged. A new label does not convert the units. |
| “Use SEM error bars” | Confirm that the graph shows the mean and standard error. This setting is available on graphs with a summary control. |

**Revise in chat** returns to a particular preview. **Update graph** keeps its layer and position. **Insert copy** creates another graph linked to the same observations. A changed worksheet requires another preview. Appearance edits keep all the plotted values. Calculation changes use the linked worksheet and affect the selected output only.

<p align="center"><img src="images/chat-graph.png" width="1040" alt="The current two-series plot on the page and its proposed title, axis labels, legend and grid in chat"></p>

### Compare an image in chat

Select an unlocked image, or attach a PNG, JPEG, WebP, BMP, GIF, TIFF, STK or LSM file with the paperclip. You can paste a copied image directly into the message. For other image types and files over 36 MiB, use **Image Lab → Open**. Check the sample type, channels, number of planes and calibration before interpreting measurements.

1. Ask “Show an image histogram with 50 bins”. Check the bin count and the proposed graph. Under **Also link**, choose a worksheet, a graph or the image alone.
2. Select the inserted image and ask “Apply Gaussian blur with sigma 3.5”. Choose **Before**, **Split** or **After**. Enlarge the view to move the divider with the mouse or the arrow keys.
3. For compatible filters, **After measurements** preserves results measured earlier. Choose **Before measurements** to recalculate the final measurements on filtered pixels. Select **Preview here** after changing a setting. A display adjustment such as brightness changes the appearance and leaves pixel measurements intact.
4. Choose **Insert copy** for a separate layer or **Update selected image** to revise it. An update can refresh linked results in the same undo step. Choose **Edit in Image Lab** to inspect all operations and layers.

You can try several steps before placing a result. For example, attach a field of view, ask “Gaussian blur with sigma 2”, then “Set sigma to 3”, “Now invert it”, “Show a histogram with 20 bins” and “Use 12 bins”. Changing a setting revises the last step. That sequence gives you one blur, one inversion and one histogram. Expand the list above the settings to check the order. Under **Compare to**, choose **Original image** or **Previous step**. **Add a step** lets you search all image tools and display effects. Insert the result and its linked graph together, or keep exploring the preview for up to 12 steps.

<p align="center"><img src="images/chat-compare.png" width="1040" alt="The enlarged split comparison shows an original simulated field on the left and a Gaussian blur on the right"></p>

The attached file stays on this device. An editable image stores the original bytes and can include private metadata. **Preview sample here** uses simulated input, sometimes with preparation steps for that method. Cellfolio never adds the sample preparation to your selected image.

### Plot measurements from a preview

Ask **“Analyze particles”** and choose **Preview sample here**. Then ask **“Plot a histogram of Area with 8 bins”**. All 30 measurements from the simulated field are included. Ask **“Use 12 bins”** and **“Make the bars teal and title the graph ‘Area of simulated particles’”**. Choose **Insert image + graph** to add the processed image, measurement worksheet and linked graph together. An existing image stays in place. The preview inserts a copy with the proposed settings.

<p align="center"><img src="images/chat-measurements.png" width="1040" alt="The chat revises the title and color of a histogram linked to the measured areas of 30 simulated particles."></p>

For a table instead, ask **“Descriptive statistics of Area”**. To select a table yourself, choose it under **Also link**, then choose **Plot values** or **Summarize**. Several tables can contain a column called *Mean*. In that case select the one you need. **Measurements** lists individual objects. **Particle Summary** describes the entire image. Use the original intensities for intensity analyses. In this example the mean values describe a binary mask.

### Turn an image into an icon

Attach a drawing, select a single image, or choose **Turn this preview into an icon** after an image operation. Try “Turn this into an icon with 8 colors and high detail”. Ask **“Use the Orchid palette and separate the regions”** to make disconnected shapes editable. Click the comparison to enlarge it.

Choose a style and click any swatch to change the fill. Under **Parts, detail and background**, use **By color** to keep matching shapes together or **Separate regions** to adjust each one. **Automatic** separates drawings with up to 96 regions. For dense images, simplify the detail or choose fewer colors. The upper limit is 512 regions. The automatic background option checks for a common edge color. Keep the background if the subject reaches the edge.

**Insert icon** places a copy of the traced artwork. The source stays unchanged. **Save to My icons** stores the vector and its preview on this device. Choose **Edit parts → Show individual shapes** to move, hide or recolor one shape. Tracing approximates visible pixels. Check the contours and use the original image for measurements.

<p align="center"><img src="images/chat-icon-parts.png" width="1040" alt="The parts editor with 50 editable shapes in a traced drawing"></p>

### Optional connections

Use **Find optional connections** only when you want to use another assistant. Choose an available client to start a separate chat. Connected clients use their own signed-in accounts. The in-app connection lasts for the request and does not require the project server.

The connected session exposes a single read-only tool called `current_figure`. It can provide a text summary and tool lookups. Object references in editing proposals are scoped to that request. The app validates proposals against a restricted set of 25 editing operations. The tool cannot save or enumerate projects. A receipt indicates when the client used it.

**Information sent.** The provider can receive your message, recent conversation and figure metadata. Ordinary chat can include the figure name, dimensions and up to 40 visible object labels and positions. Edit proposals can include up to 80 visible layers, selected attributes and diagram labels within the text budget. Cellfolio omits raw worksheet cells, image pixels and molecular coordinates from this tool. Text on the page may itself contain sensitive information. The selected provider's usage and data policies apply.

For connections that support only questions and drafting, Cellfolio handles supported layer edits locally.

## Connect a project collection

Save a copy to **Projects** first. An active draft and an MCP snapshot have separate histories. If you want an isolated test collection, point both the local server and the client process at the same new absolute `CELLFOLIO_DIR`.

### Desktop

Choose **Help → Copy MCP Settings** in the installed app. Select **Copy JSON** or **Copy TOML** and paste the corresponding entry into the MCP settings of a client you trust. Merge the entry with any existing servers. Cellfolio calculates the executable path for you, including custom installation folders. Copying these details makes no connection and changes no client files.

If the client has a setup form, choose **Copy path** and paste it into the command field. Register a local stdio server. Set the argument to `--mcp` on each platform. Use the full path to the executable from your installation.

| Platform | Default executable |
| --- | --- |
| macOS | `/Applications/Cellfolio.app/Contents/MacOS/Cellfolio` |
| Windows | `C:\Users\YOUR-NAME\AppData\Local\Programs\Cellfolio\CellfolioMCP.exe` |
| Linux | `/opt/cellfolio/Cellfolio` |

On Windows choose `CellfolioMCP.exe` next to the editor. It uses the installed editor’s project collection and keeps the response stream separate from the desktop window.

If your client uses JSON configuration, start with this Mac example. Replace the path for your platform and double each Windows backslash inside JSON strings.

```json
{
  "mcpServers": {
    "cellfolio-desktop": {
      "command": "/Applications/Cellfolio.app/Contents/MacOS/Cellfolio",
      "args": ["--mcp"]
    }
  }
}
```

### Browser editor on this computer

Use the [local stdio entry point](../scripts/stdio.mjs) from the repository. The web app and MCP client each start their own process. They share the saved collection on disk. Keep `npm start` running to open the links returned by the browser server.

Configure a local stdio server in the MCP client with the absolute path to `node` as the executable and the absolute path to `scripts/stdio.mjs` as its argument. If you set `CELLFOLIO_DIR`, `PORT` or `CELLFOLIO_PYTHON`, pass the same values to the editor and server. Restart the client after configuration.

## Preview changes on a saved figure

The read-only `assist_figure` tool uses the same local editing, guidance and draft tools as the in-app Assistant. Pass a saved project ID, an optional board and the visible layer IDs you want it to consider. For a new diagram you can omit the project.

```json
{
  "id": "PROJECT_ID",
  "ids": ["caption-a", "caption-b", "caption-c"],
  "question": "Align the labels along their top edge and use 24 px gaps",
  "useModel": false,
  "preview": true
}
```

- Replace the example IDs with values from `inspect_figure`. The assistant identifies the task from the question. You can also specify `skill` as `build`, `edit`, `plot`, `stats`, `image`, `example`, `present`, `check` or `find`. Set `useModel` to false for deterministic commands and guide lookup only.
- Search `example_gallery` for `{"query":"raincloud"}`. Pass its gallery ID as `id` to see every page and method in that workbook. To preview the linked chart on page 18, call `open_example` with `{"example":"workbooks/choosing-a-graph","method":"data:raincloud","preview":true}`. It returns the board and selected layer ID. Set `dryRun` to false to save a new project. The installed example stays unchanged.
- For a saved project, ask `assist_figure` to “Plot a histogram of Area” with its `id`, a `sheet` ID and `preview` set to true. For multiple input columns you can specify `inputColumns` in method order. Inspect the heading and role of each input in `tools[].inputs`. When the worksheet, method and inputs are clear, the response includes a page preview, any result table excerpt and `tools[].analyze` with the exact `analyze_figure` arguments. The excerpt includes up to six rows and twelve columns. Calculations use the whole input, and only the explicit save call writes a revision.
- For graph, statistics and image requests, `tools` lists matching methods with their catalog lookups. For an image tool, the `example` field includes the tool name and arguments to request a simulated input. A method can have proposed `options`, such as points for a scatterplot. Review the input requirements and settings before running the method. A basic tool lookup omits worksheet values and image pixels.
- For a positioned gradient, select layers in `ids` and ask “Add a radial gradient overlay from blue to purple in Color mode”. Review the edit, then try “Set the gradient overlay opacity to 60%”. To specify each stop in `edit_figure`, use `op: "appearance"` with `options: {"action":"add","section":"effects","values":{"kind":"gradientOverlay","type":"radial","start":[0.4,0.3],"end":[0.95,0.5],"stops":[[0,"#ffc692",1],[0.5,"#e33693",1],[1,"#4038cb",1]],"blend":"color","opacity":0.8}}`. The position follows the layer. The source picture and its measurements stay intact.
- To revise a gradient in place, use `assist_figure` with “Set the radial stroke aspect ratio to 65%” or “Move stop 2 on the gradient overlay to 40%”. In `edit_figure`, use `{"op":"appearance","ids":["panel"],"options":{"action":"gradient","section":"paints","index":0,"values":{"turn":15,"stop":{"index":1,"color":"#448D82","opacity":0.8}}}}`. Use section `effects` for an overlay. Commands use zero-based indices. Chat counts from 1. See `editor_guide` with `command: "appearance"` under `gradientEdit` for inserting a stop, moving a midpoint and controlling the second axis.
- To adjust the displayed artwork, select layers in `ids` and ask “Set the red curve to map 110 to 150”, “Set blue channel gamma to 1.4” or “Add a gradient map from #16163b to #ffd95c”. To change strength use “Set adjustment 1 opacity to 40%”. Review the returned `appearance` commands before applying them. The original measurements stay unchanged.
- To revise a graph, provide the project `id`, a single graph layer in `ids` and `preview: true`. Try “Make the first series teal and hide the grid” or “Use 12 bins and show density” for a linked histogram. Check `graph.inputs`, `graph.recalculate` and the page preview. The returned `edit` calls `edit_figure` for appearance or `analyze_figure` for a new calculation on the same worksheet. Both use `dryRun: true`. Changing this to false saves a new revision. Swapping axes requires a two-column XY graph.
- To make an icon from a saved image, use `trace_icon` with its project `id`, image layer `object`, `preview: true` and `settings` such as `{"palette":"orchid","detail":2,"parts":"regions"}`. The default is a dry run. Set `dryRun: false` to add a new icon in a saved revision. Use the resulting layer ID with `inspect_artwork` to see the editable groups and individual shapes. A client can also provide embedded PNG, JPEG or WebP data in `src` instead of a layer. No network request is made.
- To try an image operation, use `assist_figure` with `{"question":"Analyze particles with minimum size 20","imageSample":true,"preview":true}`. This uses a simulated image with its preparation steps. For a saved image, replace `imageSample` with the project `id` and one image layer in `ids`. The operation uses the current processing history. Set `imageOptions` to an object of simple parameter values from `science_catalog`, such as `{"sigma":1.5}` for Gaussian blur. Set `imageScope` to `plane`, `slice`, `channel` or `stack` for operations that accept a scope. For a compatible filter and a final block of measurement steps, `imageBeforeMeasurements` set to true recalculates those results on the filtered pixels. The default order leaves the earlier measurements intact.
- To continue, pass the returned `imagePlan` as `previousImage` to `assist_figure` with `preview: true` and a follow-up such as “Use 12 bins” or “Then invert it”. A tool ID such as `image:filters.median` and `imageOptions` also work. Each plan contains the source reference and up to 12 proposed steps. It omits the original pixels. Review `imageOrder.processing` and `imageOrder.display` separately. The preview always starts from the current saved image or the same simulated input. To apply a plan to a saved layer, check the proposed `edit_image` call with `dryRun: true` first. The same `imageSteps` work in `read_image` for a read-only result.
- With `previousImage`, ask “Plot a histogram of Area with 8 bins” or “Descriptive statistics of Area”. Use `imageTable` to choose a zero-based table index when several tables match. The proposed `edit_image` call includes `measurementAnalysis` with expected headers, input columns, method and output. A single save links the image to the worksheet and the worksheet to the analysis.
- A requested preview returns pixels and a bounded measurement excerpt to the calling client. Review `tools[].inputs` and `tools[].edit`. The suggested `edit_image` call defaults to a separate copy and a dry run. Set `measurements` to worksheet indices and `profiles` to graph indices if needed. Review the page before changing `dryRun` to false.
- Read `source`, `changes` and `commands` and inspect the preview. Rendering includes the visible artwork on the proposed page. No version is saved. The tool has no connection to an outside model.
- For a draft with all icon matches, the preview shows the new figure. Pass `figure` to `create_figure` to save it with its layout and palette. With a saved project, `insert` contains an `edit_figure` call for the grouped artwork in the page preview. Set `placement.mode` to `auto`, `right`, `below`, `center`, `board` or `custom`. Custom placement accepts center coordinates `x` and `y` and a `width` in page pixels. Check `placement.note` for overlap and layout changes. Without a project or a placement request the diagram command adds a compact version.
- To build from a selection, include `id` and the selected `ids` and ask for a diagram from the selected icons or labels. To revise one version, pass its `figure` as `previousFigure` with a question such as “Make it a cycle”. This produces a fresh preview when `preview` is true. It does not update a saved project.
- Pass approved commands to `edit_figure` with the same project and board IDs. Set `dryRun` to true to check the edit before making a revision.

## Use an included protein

`protein_guide` lists the bundled codes. Use `inspect_protein` with `{"code":"1UBQ"}` to see the drawing’s model, position count, chains and annotations. To preview the artwork, use `import_protein` with `{"code":"1UBQ","source":"library","preview":true,"dryRun":true}`. The library option never contacts a server. The default `auto` tries included drawings first and looks up other codes in the public archive. Use `archive` only for an explicit network lookup.

For a cartoon with one highlighted helix, pass these arguments to `import_protein`. The two positions count from 1 on chain A. Use the same `values` block for later appearance edits. The preview leaves the project unchanged.

```json
{
  "code": "1UBQ", "source": "library", "dryRun": true, "preview": true,
  "values": {
    "style": "cartoon",
    "mode": "secondary",
    "bands": [{ "key": "A", "start": 23, "end": 34, "color": "#da2637", "size": 1.35 }]
  }
}
```

For a PDB icon already on the page, use the `protein` editor command with `action` set to `update`. The updated layer retains its ID and placement. If individual path edits would be replaced, review the result with `dryRun` and set `resetParts` only when you intend to reset them.

### Draw a schematic envelope

Open `protein-cutaways` with `open_example` to try the controls. In `import_protein` or a `protein` editor command, use the following `values` for a diagonal opening over a ribbon.

```json
{
  "style": "envelope", "envelopeMode": "shade", "size": 1,
  "cutaway": 0.48, "cutAngle": -22, "core": "ribbon", "coreSize": 0.93,
  "mode": "secondary", "light": 0.64, "lamp": -128, "softness": 0.62
}
```

The envelope follows the drawing and carries no surface measurements. `protein_guide` lists the envelope styles and ranges. A cutaway of 0 covers the drawing and 1 reveals it completely. The angle in degrees rotates the divider independently of the camera.

### Overlay a local volume map

Supply `density` to `inspect_protein` or `import_protein` with a file `name` and base64 `bytes` up to 32 MiB. Set `frame` to a one-based volume number and `limit` to the maximum samples per axis from 8 to 64. Read the dimensions, sample range, histogram and header warnings before drawing. Inspection omits coordinate and grid payloads.

Pair the map with local PDB or mmCIF `text` or a saved session `file` in the same coordinate system. For original archive coordinates use `code` with `source` set to `archive`. Choose `placement` from `auto`, `origin`, `start` or `center`. Only `center` is available with a bundled icon, an uncalibrated map or a saved layer. Pass `id`, `object` and `density` to attach or replace a map on that layer. Check the [positioning limits](illustration.md#show-a-volume-map).

To edit an existing view, pass this command in `edit_figure`. Update only the desired fields. The remaining map settings stay intact.

```json
{
  "op": "protein",
  "ids": ["model"],
  "options": {
    "action": "update",
    "values": {
      "density": {
        "mode": "contours", "level": 0.32, "axis": "z", "spacing": 2,
        "from": 0.15, "to": 0.75, "color": "#c35827", "position": "front"
      }
    }
  }
}
```

`protein_guide` lists map modes, ranges and transforms. Use `action` set to `removeMap` to remove the volume or `fix` to retain only visible paths. An editable project includes the sampled display grid even when the map is hidden.

## Open a saved protein session

Use `inspect_protein` with `file` containing the session filename in `name` and its base64 data in `bytes`. Check the returned `items`, the chosen `item` and the available `states`. Pass the same file to `import_protein` and set `item` to an object's one-based index. Use `model` for the state number, `keepView` for the saved camera angle and `keepColors` to reuse supported chain colors. For an editable preview, use `dryRun` and `preview`. Both file operations run locally. A session input cannot be combined with a PDB accession or an archive lookup. See the [supported formats](session-files.md).

### Compare several models

For a coordinate or session file, call `inspect_protein` first. Choose model numbers from `models` or from the session item’s `states`. Include the following settings alongside `text` or `file` in `import_protein`. For an archive lookup use `source: "archive"`. Each bundled drawing contains one model.

```json
{
  "models": [1, 2, 3, 5],
  "model": 3,
  "values": {
    "style": "ribbon",
    "compare": {
      "mode": "palette",
      "match": true,
      "width": 1.8,
      "stroke": "solid",
      "overrides": [{"model": 2, "color": "#208f85"}]
    }
  }
}
```

Omit `model` to use the first requested number. The same list works in a `protein` insert command with local text. All selected models share a frame. Use 1–24 models with matching chain names, order, position counts and selected component drawings. The displayed layer keeps up to 48,000 points in total. The reader leaves relative placement unchanged. It does not align the models.

For a saved layer, call `inspect_protein` with `id` and `object`. Check the foreground in `model`, the retained numbers in `models` and the settings in `values.compare`. In `edit_figure`, switch the foreground, recolor a visible comparison line and change the stroke pattern with these commands.

```json
[
  {"op":"protein","ids":["drawing"],"options":{"action":"update","model":2}},
  {"op":"protein","ids":["drawing"],"options":{"action":"modelInk","model":3,"values":{"color":"#dc7145"}}},
  {"op":"protein","ids":["drawing"],"options":{"action":"update","values":{"compare":{"stroke":"dash"}}}}
]
```

Use comparison mode `one` for one default `color`, `palette` for automatic colors or `off` for the foreground alone. Set `match` to color the foreground by model. Strokes accept `solid`, `dash` and `dot` with width 0.2–8. Supplying `overrides` replaces that list. Each entry takes a model number and optional `color` and `hidden` fields. Hiding a line preserves its drawing. Passing a shorter `models` list in an update removes the omitted models from the edited copy. Include the active number.

With one editable drawing selected, try “Switch to model 3”, “Color model 2 purple”, “Use dashed comparison lines”, “Turn the protein left by 25 degrees” or “Set the map slice to 54%”. Chat proposes display changes for review. It does not need the session file or the sampled map.

### Animate a saved 3D drawing

In `edit_figure`, supply a `storyboard` command with IDs for the editable drawing and any plain text captions. This example appends a six-second step. It turns through 360 degrees and switches between the three saved models in the order shown. Use model numbers returned by `inspect_protein`.

```json
{
  "op": "storyboard",
  "ids": ["drawing", "caption"],
  "options": {
    "action": "turntable",
    "fps": 20,
    "turntable": {
      "yaw": 360,
      "frames": 120,
      "cycle": "loop",
      "framing": "steady",
      "models": [1, 5, 3]
    }
  }
}
```

Pass `step` by number from one or by ID to replace the turntable in an existing step. To specify layers separately, use `turntable.objects` and `turntable.captions`. Set `yaw`, `pitch` and `roll` relative to the original view in degrees from −1440 to 1440. Each frame projects the saved drawing at that angle. Choose `steady` or `fit` framing, `loop`, `once` or `swing` playback, and `linear` or `smooth` easing. Omit the angles to play the selected models without rotating. Omit `models` for a camera move alone. Captions support `{label}`, `{model}`, `{index}`, `{total}`, `{yaw}`, `{pitch}` and `{roll}`.

Choose 2–300 frames. Give every model at least one frame on each pass and allow at least 20 ms per frame. Specify `fps` or `holdMs`. The maximum step duration is 60 seconds. If an image sequence shares this step, match its frame count and use a separate text box. Inspect `storyboard.selected.turntable` with `inspect_figure`, `storyboard: true` and `step`. Export with `export_figure` and `format: "mp4"`, `"apng"`, `"webp"` or `"gif"`. To keep the layers and remove the sequence, use `action: "stopTurntable"` with the step number.

For a reviewed proposal, call `assist_figure` with `id`, selected `ids` and a question such as “Spin this protein over 6 seconds”. Return `stepPlan` as `previousSteps` to ask “Reverse the turn” or “Only play models 1, 5, 3”. [Watch the example in Figure steps](steps.md#rotate-a-drawing-in-figure-steps).

### Pin labels to a drawing

Use `inspect_protein` to see the included chains, groups and saved `values.labels`. In `visibleLabels`, each `index` refers to the full label list from zero. The `at` pair gives the projected target in a 256 × 256 drawing. Chain positions start at 1 on each drawn chain. Component numbers refer to included groups.

For `import_protein`, set `values.labels` to an array of up to 24 entries. Use `key` and `position` for a chain, or `component` for a group. Supply both `x` and `y` as fractions of the icon frame or omit them for automatic placement. In `edit_figure`, these commands attach two pointers and change the first one on a drawing that starts with no labels.

```json
[
  {"op":"protein","ids":["protein"],"options":{"action":"addLabel","values":{"key":"A","position":27,"text":"A · 27","x":0.86,"y":0.53,"color":"#b82745"}}},
  {"op":"protein","ids":["protein"],"options":{"action":"addLabel","values":{"key":"A","position":68,"text":"A · 68","marker":"ring","size":10}}},
  {"op":"protein","ids":["protein"],"options":{"action":"updateLabel","index":0,"values":{"paper":"ink","leader":"straight"}}}
]
```

With `updateLabel`, use `hidden: true` to hide the label or `auto: true` to place it again. Use `removeLabel` with an index to remove one or `arrangeLabels` to recalculate positions together. For supported styles, read `labels` from `editor_guide` with `command: "protein"`. In chat, use one-based label numbers and double quotes for new text, for example `Label chain A position 27 as "Helix"`.

### Include and revise structure components

Read `components` from `inspect_protein` for the chosen file, model and session item. Each entry gives the short code, chain, group ID, kind and counts of points and links. A `componentLimit` flag means the source contains more groups than the reader can offer. For a lookup, call `import_protein` with `inspectOnly` first. The bundled drawings omit extra groups.

On import, pass `components` as a list of IDs to include. For example, merge these options into a protein command with the original text or into the corresponding session import.

```json
{
  "components": [1, 2],
  "values": {
    "componentLayer": "depth",
    "components": [
      { "id": 1, "style": "ball", "size": 1.4 },
      { "id": 2, "style": "ring", "color": "#c65624" }
    ]
  }
}
```

Later, use the same `values` block in a `protein` update. It replaces the list of appearance overrides. Styles include `ball`, `beads`, `sticks`, `dot` and `ring`. Use `hidden` to hide one group, `size` from 0.2 to 3 to scale it, and `front` or `depth` to order the set. Only included components can be edited. A fixed projection discards the editable geometry.

## Verify the connection

Use `copy_layers` for direct transfer from a saved `source` to a new project or a destination `id`. Set `sourceBoard` and `ids` to choose a subset. For a publication layout, call `assemble_panels` with a `panels` array of sources. Each panel can specify `name`, `label`, `spanX`, `spanY`, `scale` and `align`. Set `includeData: true` to copy full worksheets and source images. Add `shareData: true` to reuse worksheets across panels from the same project and reconnect uniquely placed measured images. Start with `dryRun: true` for a check without adding a revision. For later layout changes, supply the saved `id` and either omit `panels` or send each existing panel group ID once, in the new order. Inspect `panelLayout` with `inspect_figure`.

For custom placement use `manual: true` and give every panel a `slot`. For example, `{"x":0.05,"y":0.08,"w":0.90,"h":0.4}` places a panel across the top of the page. X and Y measure from the upper left. All four values are fractions, and the complete rectangle must be on the page. Leave at least 20 pixels inside the frame and heading for the artwork in each direction. Reusing the assembly ID and supplying every panel ID lets you change individual slots. Use `manual: false` to return to grid placement. Check the returned `panels[].box` in pixels. Each saved change returns a new revision ID.

Use `edit_figure` with `op: "pictureFrame"` for picture placement. `action: "new"` accepts a `source` layer ID or library `key`, or creates an empty frame. Use `action: "set"` on an existing selection to change `values` such as `shape`, `fit`, `zoom`, `panX`, `panY` and `angle`. Use `replace`, `empty`, `release` or `reset` for later edits. Read `pictureFrame` in `inspect_figure` for the calculated placement. Replacing a measured image requires explicit `detach: true` and leaves the existing results independent.

Use `editor_guide` with `command: "equation"` to browse the supported math syntax and examples. The local MCP server accepts `edit_figure` commands with `op: "equation"`, for example `{"op":"equation","options":{"tex":"\\frac{a}{b}","size":28,"alt":"Ratio of a to b"}}`. Select a layer by ID and send `action: "replace"` with the full revised expression, or `action: "curves"` to turn it into path geometry. The summary in `inspect_figure` includes the source, layout style, type size and baseline. The hosted renderer can display stored equations.

Ask the client to list the available tools. Use `editor_guide` to check the available editor commands, exports and local science support. The [full reference](reference/mcp.md) is generated from the desktop registration. The standard disk server provides 76 tools, the local science engine adds 28 and the packaged desktop science server adds `desktop_exchange`.

| Goal | Start with | Continue with |
| --- | --- | --- |
| Learn an operation | `learn_cellfolio` or `workspace_guide` | `editor_guide` with the exact command |
| Find a saved figure | `list_figures`, `list_project_folders` | `inspect_figure`, `figure_history`, `compare_figures` |
| Copy layers and assemble panels | `inspect_figure` | `copy_layers`, `assemble_panels` |
| Draw and revise | `browse_icons`, `browse_shapes`, `browse_brushes` | `edit_figure` and the inspection tools |
| Work with data | `analysis_guide`, `science_catalog`, `analysis_example` | `analyze_data` for a result or `analyze_figure` for a project |
| Play an image stack | `read_image`, `inspect_figure` | `play_image`, `edit_figure`, `export_figure` |
| Process images | `science_catalog`, `image_example`, `read_image`, `image_macro` | `process_image`, `stack_window`, `edit_image`, `batch_images` or `batch_figure` |
| Finish a figure | `preflight_figure` | `export_figure`, `print_figure` |

## Edit variable stroke widths

Select plain lines, unfilled curves or existing pressure and ink strokes. Pass `{"op":"curve","ids":["line1","line2"],"options":{"action":"pressure","profile":"arrow","width":16}}` in `edit_figure`. The two strokes keep their centerlines and colors. Use `editor_guide` with `command: "curve"` to see the 20 `profiles`.

- Set `match: "shape"` to keep independent widths, or `match: "size"` to copy the base width too. The lowest selected stroke supplies the profile. Matching creates independent copies.
- Use `inspect_curve` with `ids` and `pressure: true` to see the handle positions, widths and two edge distances. Apply `widthEdits: [{"index":1,"pixels":12},{"at":0.55,"left":6}]` on a stroke with room for an additional handle. Positions run from 0 to 1. Indices start at zero in the command and at 1 in chat.
- Use `side: "mirror"` to exchange the two edge distances, `side: "center"` to make them equal, or `reverse: "toggle"` to reverse the profile along the line. In `assist_figure` try “Use a spindle width profile” or “Move width handle 2 to 35%”.

## Warp a multicolored drawing

Use `inspect_curve` with `corners: true` to see the source nodes of a rectangle or curve. The zero-based indices refer to the uncut path. Try a `curve` operation with `{"action":"corners","radius":8,"cornerOverrides":[{"index":0,"radius":22},{"index":1,"corner":"chamfer","radius":14},{"index":2,"radius":0}]}`. Reopen the result with `inspect_curve` to check the applied radii and any edge limits. Use `action: "revise"` to supply a new list or `cornerOverrides: []` to clear it.

Choose `editor_guide` with `command: "curve"` for the available distortions. In `edit_figure` select the path IDs for one `curve` operation. Start with `{"action":"warp","warp":"wave","amount":-0.18,"together":true}` to bend all colors in the same frame. Use `inspect_curve` to see the source names and warp settings.

To add a smooth mesh and raise one of its columns, send `{"action":"revise","gridSize":[5,7],"handles":[{"row":2,"column":3,"dy":-0.08,"move":"column"}]}` on the same IDs. Grid positions start at zero. The displacement is a proportion of the frame height. `reset: true` restores a control to its regular position. [Try the editable membrane](illustration.md#warp-several-layers-together).

Use `inspect_text` to see the [baseline points](illustration.md#shape-the-line-under-a-label) before editing a curved label. The `baseline` result includes the mode, closure and ordered `nodes`. Each node stores `[x,y,inDx,inDy,outDx,outDy]` in frame fractions. Both handles are relative to the anchor. Closed paths repeat their first position at the end. Use `values.pathNodes` with `mode: "path"` for a new custom curve. Supply 2 to 512 anchors. A plain `[x,y]` gives a corner with no handles.

In `edit_figure`, these changes put lettering on an arc, split the first segment and lift the new point 8 local pixels.

```json
[
  {"op":"typeset","ids":["label"],"options":{"action":"baseline","baseline":{"action":"preset","mode":"arc","sweep":150}}},
  {"op":"typeset","ids":["label"],"options":{"action":"baseline","baseline":{"action":"split","index":0,"fraction":0.5}}},
  {"op":"typeset","ids":["label"],"options":{"action":"baseline","baseline":{"action":"move","index":1,"delta":[0,-8]}}}
]
```

Indices start at zero and follow the saved curve even when the reading direction is reversed. For `move`, choose `handle` from `anchor`, `in` and `out`. Pass `delta` in pixels or `to` as an absolute position in frame fractions. Set `smooth: false` for an independent handle. Additional actions include `corner`, `smooth`, `delete`, `reverse` and `convert`. When `requiresSimplify` is true, use `simplify` with a maximum `count` before editing the points. This changes the sampled curve. Check the preview.

For [editable lettering](illustration.md#bend-letters-while-keeping-the-text-editable), use `typeset` on a text layer. Try `{"action":"set","values":{"warp":{"type":"wave","amount":-0.31}}}`, then `{"action":"set","values":{"warp":{"gridSize":[3,7],"handles":[{"row":2,"column":3,"dy":0.1}]}}}` to refine the wave. Use `inspect_text` with `glyphs: true` to read each letter's original baseline and its transformed `warpedOrigin`. Setting `values.warp` to `null` clears the distortion and retains the text and formatting.

Use `find_characters` with `query: "square micrometre"`, `"U+03B1"`, `"lambda"` or a symbol. Results include exact text, code points, category and available regular and bold typefaces. Choose a `category` such as `"units"`, `"greek"` or `"math"`, or filter by `font` and `bold`. Use `offset` and `limit` to page through up to 120 results at a time.

For a label containing `Area (unit)`, send `{"op":"typeset","ids":["label"],"options":{"action":"insert","start":6,"end":10,"text":"µm²"}}` in `edit_figure`. The selection uses zero-based UTF-16 offsets with an exclusive end. The inserted text inherits the style at the selection. Supply just `start` to insert at a caret or omit both offsets to append. Select only one frame of a linked story.

Use `assist_figure` with the selected label IDs, `preview: true` and a request such as “Make ‘p’ italic”, “Append ±”, “Replace ‘unit’ with µm²” or “Use small caps for ‘signal’”. Searches match exact capitalization. Qualify repeated text with a phrase such as “Superscript ‘2+’ in ‘Ca2+’”, or request all occurrences. Chat leaves linked stories to Text studio. Inspect the returned commands, then use `edit_figure` to apply them.

## Adjust stroke widths

Select an ordinary line or curve. Use the `curve` operation with `{"action":"profile","width":20,"profile":"uniform","widthEdits":[{"at":0.4,"left":22}]}` to widen its left edge 40% of the way along the path. Pass `pressure: true` to `inspect_curve` to see the handle positions, normals and edge distances in page pixels. Use `action: "revise"` and `widthEdits: [{"index":1,"right":8}]` to set just the other edge.

For an ink stroke use `inspect_ink` and the `ink` operation with `{"action":"width","index":1,"left":12}`. The two sides follow the direction of the source path. To center the stroke, set `balance: 0`. Use `balance: null` to restore the pen's offset.

## Work with editable brushes

- Search `browse_brushes` by part or preset, for example `query: "matrix anchor"`. Use `preset: "matrixAdhesion"` to read its layers. Insert the brush in `edit_figure` with `{"op":"bioBrush","options":{"preset":"matrixAdhesion","form":"bend"}}`. The [brush guide](illustration.md#draw-a-biological-brush) explains how layer positions and markers work.
- Call `inspect_brush` on a stroke to read anchor positions and handles. The result also includes the biological tracks, displayed DNA letters or individual repeat placements for that kind of stroke.
- For [local strand styles](illustration.md#style-individual-positions), call `inspect_brush` with `object`, a zero-based `offset` and an optional `limit`. Each entry in `positions` has a **one-based** position and the visible state, local backbone point and any overrides for A and B. `schematic: true` identifies illustrative letters. The `drawingBounds` array is local X, Y, width and height in pixels.
- In `edit_figure`, try `{"op":"dnaStyle","ids":["strand"],"options":{"action":"paint","strand":"B","from":4,"to":7,"values":{"color":"#AE3B54","mark":"pin","weight":1.4}}}`. Ranges are inclusive and follow the original path before end trims. Omit `to` for one position. Pass `strand` as `A`, `B` or `both`. Use `A` for a single strand. Pass `null` for an individual field to restore its default. Use `reset` with the same range to clear all its overrides.
- Use `{"action":"arch","strand":"both","from":6,"to":12,"amount":1.2}` to raise a range on both sides. **Fit box** corresponds to `{"action":"fit"}`. Ask `editor_guide` for `command: "dnaStyle"` to see the symbols, color roles and size limits. `inspect_brush.duplex.details` stores contiguous equal styles together. Whole-drawing changes still take `values` without an action.
- To [edit one biological repeat](illustration.md#change-a-single-repeat), read the zero-based `track` and `copy` from `inspect_brush.positions`. For example, on a default synaptic contacts brush, send `{"op":"bioBrush","ids":["stroke"],"options":{"action":"editCopy","index":3,"copy":2,"values":{"color":"#f68b60","size":1.22,"turn":-12}}}`. Use `position` from 0 to 1 to move it along the path and `offset` in brush units to move it across. Send null for a field to inherit the layer value. Use `hiddenCopies` to find hidden repeats and `resetCopy` to restore one.
- To [reshape a motif](illustration.md#reshape-a-motif), give `inspect_brush` a `motif` such as `{"section":"tracks","index":0,"copy":2}`. Omit `copy` to edit the whole row. For one marker, use `section: "pins"`. Each part has a number, a name, paint roles and an array of points.
- In `edit_figure`, use `op: "bioBrush"` on the selected brush with `options: {"action":"reshape","section":"tracks","index":0,"part":2,"values":{"transform":{"scale":[1.1,1]},"fill":"#fcaf63"}}`. On a lipid bilayer this widens and recolors the first row of heads. To adjust one copy, add `copy: 2`. To edit several parts, replace `part` with `parts: [0,1]`. Indices are zero-based in these tools.
- For a path, use `values: {"point":{"index":0,"split":0.5}}` to add a point midway along the next segment. Move it with `values: {"point":{"index":1,"to":[0.09,-0.18],"smooth":true}}`. The handles on `[x,y,inX,inY,outX,outY]` are offsets. Values are fractions of one motif unit, before placement. See `editor_guide` with `command: "bioBrush"` for transforms, paint roles and limits. Use `action: "resetShape"` on the same part to restore its inherited settings.
- In `edit_figure`, use `brushEdit` with `action: "cut"` and `at: 0.4` to split at 40% of the path. Use `gap` or `trim` with `at` and `to` for two boundaries. The first fragment keeps the source ID. To edit an individual cubic handle, set `action: "control"`, the anchor `index`, `side` (0 incoming or 1 outgoing), and `delta` in fractions of the layer width and height.
- Use `patternBrush` with `sources` set to the selected layer IDs. Choose a `form` or pass a curve ID as `from`. A `values` object accepts `order` (together, cycle or random), count, phase, size, scatter and rotation settings. Use `action: "adjust"` with a zero-based `index` and `mark` to change one placement. The `extract` and `release` actions return editable layers.
- To mirror a selection, use `symmetry`. To mirror as you draw, include `symmetry: {"spokes":6,"mirror":true,"angle":30}` in the `ink` options. Use `inspect_sequences` and `sequence` to revise or expand the copies. A subsequent edit reads the newest returned figure ID.

## Preview an edit

Pass these arguments to `edit_figure`. The preview uses a new canvas and the server leaves the project collection untouched. Change `dryRun` to `false` to save the resulting figure. When editing an existing project, include its exact `id`.

```json
{
  "name": "Cell diagram",
  "width": 620,
  "height": 420,
  "dryRun": true,
  "commands": [
    {
      "op": "illustration",
      "as": "cell",
      "options": {
        "preset": "bio_lymphocyte",
        "x": 180, "y": 45, "w": 260, "h": 260,
        "palette": "lagoon"
      }
    },
    {
      "op": "text",
      "as": "caption",
      "options": {
        "text": "Lymphocyte",
        "x": 165, "y": 315, "w": 290,
        "fs": 24, "align": "middle"
      }
    },
    { "op": "group", "ids": ["@cell", "@caption"] }
  ]
}
```

## Paint a plate or edit a vessel

Request `illustration_guide` with `preset: "bio_plate96"` or `preset: "bio_microtube"`. The [labware editor](illustration.md#draw-labware-and-paint-wells) uses the same fields. These commands create two independent vector illustrations in `edit_figure`.

```json
[
  {"op":"illustration","as":"plate","options":{"preset":"bio_plate96","x":40,"y":50,"w":300,"h":300,"values":{"labels":true},"wells":{"A1:B4 C6":"accent","D10:E12":"#018a77"}}},
  {"op":"illustration","ids":["@plate"],"options":{"action":"update","wells":{"B2":null,"H":"core"}}},
  {"op":"illustration","options":{"preset":"bio_microtube","x":370,"y":50,"w":210,"h":300,"values":{"level":40,"opening":88}}}
]
```

A null color restores the current pattern. Send the resulting project ID and object ID to `inspect_illustration` to see the expanded position colors, handles and groups. Setting the liquid level controls height in the drawing.

## Check and collect resources

Use `inspect_resources` with the project ID. The results list placements, repeat counts, source numbers, print dimensions in millimeters, effective ppi, credits and links to measurements. The response omits image bytes. Filter with `condition: "low"`, `minPpi: 300`, `type: "lab"` or a filename query. The source number groups matching artwork in that revision. Use stable layer IDs for edits.

Ask `editor_guide` for `command: "resource"`. Under `edit_figure`, use the `resource` command with active-page IDs or `options.placements` across several pages. The actions are `describe`, `fit`, `resolution` and `replace`. Use `allCopies: true` only after reviewing hidden and customized placements. A measured image requires an explicit `detach: true` for replacement. Prior readings become independent data.

For a complete working package, use `export_figure` with `format: "package"` and `includeSources: true`. Omit page filters. Set `previews` or `artwork` to false to skip the corresponding reference copies. The ZIP resource includes the full project, all sheets, original data, comments and hidden artwork. Pass its base64 body to `import_figure` as `package` to open a new copy. No external files are accessed.

## Rebuild a workbook project

Use `read_worksheet` with the compressed workbook bytes, `listOnly` and `includeResults` both true. The returned `project` lists graphs, analyses and layouts in file order. All indices are zero-based. Each input names a sheet index and the data set positions within that sheet. Request `records` with analysis indices to inspect the stored settings and results. The `limited` flag marks shortened records. A calculated result and a saved record are separate objects.

For `edit_worksheet`, supply `action` as `import` and pass the same format and bytes in `file`. Put the desired indices in `project`. Select one layout or up to twelve individual panels. Use `analyses` for fresh calculations and `records` for saved values. Each analysis normally adds two panels. Use `output` to choose just `graph` or `table`. Here is an example of the `project` field.

```json
{
  "layout": 0,
  "analyses": [0],
  "records": [0],
  "output": "table",
  "error": "sd",
  "points": true,
  "arrange": { "destination": "board", "labels": "lower", "preset": "paper" }
}
```

When present, `project.graphs[i].drawing` describes recognized titles, legend entries, linear axes and plot dimensions. `project.layouts[i].drawing` pairs each rectangle with a graph index. These are display hints. Use the linked sheets for numeric observations. A complete layout with no extra panels uses its relative positions by default. Supplying a grid arrangement or column count overrides that default.

Try `"project":{"layout":0,"sourceLayout":true,"sourceLabels":true,"sourceRanges":"safe","arrange":{"destination":"fit","slices":true}}`. Set `sourceLayout` to true to require a complete match or false to reflow. `sourceLabels` defaults to true. Enable `sourceType` for approximate label sizes, `sourceRatio` for the nearest supported plot proportions and `sourceLegend` for legend names in order. Verify the series order manually. `sourceRanges` accepts `auto` (default), `safe` (use saved linear limits if values fit) and `saved` (may crop values). Check the returned notes and each entry’s `drawing.outside` for values beyond the saved ranges. The response includes `positions` in page pixels when the placement was recovered.

When a graph has `refitAnalysis`, the value is its zero-based analysis index. To replace the trace on that graph, include the **graph** index in `project.refit`, for example `{"graphs":[0],"refit":[0]}`. The same option works for graphs selected by `layout`. To place a fresh graph and parameter table separately, use the **analysis** index in `project.analyses`. With `records` selected, `record.curveResults` contains stored point estimates and available fit statistics joined by original data set identity. A negative slope may have been converted to the native positive-slope convention by exchanging plateaus. The recorded values remain in the saved worksheets. Review `project[].checks` and the model assumptions before applying.

For a supported survival graph the same `refit` choice rebuilds steps from the raw time and status columns. The analysis reports `survivalScale` as 1 or 100. Request the analysis with `records` to inspect `record.eventResults` by input group. The conversion retains original event codes on the input worksheet and creates a linked long sheet for calculation. In a separate `reshape` analysis with `reshape: "events"`, use the distinct integer options `eventCode` and `censorCode` for nonstandard codes. Inspect the [event and curve checks](graphs.md#recalculate-a-saved-survival-curve) before applying.

Project recovery previews by default. Use `preview` for an image and inspect the returned `project` entries for the chosen options, output names and any numeric checks. Review warnings before setting `dryRun` to false. The saved project includes the source tables and any intermediate reshaping steps. Saved result worksheets keep their original values. The [graph guide](graphs.md#rebuild-a-figure-from-a-workbook) covers the review controls and limits.

## Measure peak areas

Use `analyze_figure` with `method: "peak_area"`, an increasing X column followed by complete signal columns, and `layout: {"collection":"peaks"}`. By default the preview contains the first eight available plots and the totals, regions and settings tables that exist. Use `analyze_data` to inspect the numbers alone. The following options measure positive and negative peaks whose height is at least ten percent of the signal range.

```json
{
  "peakBase": "edgeMean",
  "peakFirst": 2,
  "peakLast": 1,
  "peakSide": "both",
  "peakRelative": true,
  "peakReference": "range",
  "peakMinimum": 10,
  "peakPoints": 2,
  "peakOverlay": true
}
```

`peakFirst` and `peakLast` count disjoint windows after clipping. Set `peakClip`, `peakFrom` and `peakTo` to interpolate the interval boundaries. Use `peakBase: "constant"` with `baseline` for one horizontal level. The other choices are `column`, `first`, `ends`, `min` and `median`. The `column` choice reserves the column after X for the baseline. Set `peakRelative` to false for an absolute threshold or choose `peakReference: "excursion"` for a percentage of the largest absolute departure from baseline. `peakWidth` uses X units and `peakInclude` controls partial regions. `peakSide` can also be `high` or `low`.

For saved analyses, inspect `read_worksheet` and choose the matching index in `project.analyses` for `edit_worksheet`. A `peak_area` proposal can include checks for each signal and compatible saved peak. A basic `auc` proposal measures the whole curve. Inspect the scope and checks before saving. For a linked peak result, pass its ID to `assist_figure` with “Show peak areas”. Return the last `resultPlan` as `previousResults` with “Use baseline 0”, “Use X from 3 to 6” or “Show only the regions table”. No source rows are needed for a revision.

## Assemble several graphs from one worksheet

Use `explore_worksheet` with a saved figure ID and a worksheet ID. Omit `sheet` when the figure has one worksheet. A new `table` can replace `sheet`. Omit `views` to see the profile, warnings and compatible view IDs. No hypothesis tests run during the comparison.

To try the [signal example](../examples/signal-panels.cellfolio), import the project and replace `PROJECT_ID` with the returned ID. Each entry in `views` represents one panel in display order.

```json
{
  "id": "PROJECT_ID",
  "roles": { "x": "Time (min)", "group": "Group", "values": ["Signal", "Intensity"] },
  "views": ["series", "multiples", "overlay", "density"],
  "layout": { "columns": 2, "labels": "lower", "animate": true, "preset": "paper" },
  "preview": true,
  "dryRun": true
}
```

Set `dryRun` to false with explicit view IDs to save a new revision. Previous artwork remains on its own artboard. Each graph links to the same worksheet. A later `edit_worksheet` recalculates the linked results.

For a conversation use `assist_figure` with the project ID and `question` set to “What could I plot from this worksheet?”. Return its `graphPlan` as `previousExploration` with a follow-up such as “Keep panels 1 and 2”. Review the returned `edit` arguments before saving. The plan holds IDs, roles and layout settings. Ask for a new plan if the worksheet changes.

## Compare survival curves

Call `analyze_figure` with `method: "survival"` and time, status and group columns. Status is 1 for an event and 0 for censoring. The following preview uses built-in observations.

```json
{
  "method": "survival",
  "example": true,
  "options": {
    "weighting": "logrank",
    "scoreWeights": "all",
    "scorePath": true,
    "fhEarly": 0,
    "fhLate": 1
  },
  "layout": {"collection":"survival","frames":true,"slices":true},
  "dryRun": true,
  "preview": true
}
```

The primary `weighting` accepts `logrank`, `gb`, `tw`, `peto` or `fh`. Set `scoreWeights` to `none` for the primary test alone, `standard` to include log-rank and Gehan–Breslow or `all` for the five tests. Duplicate test names count once. Use `scorePath` for descriptive increments, cumulative scores and variances. See [comparison weights and assumptions](graphs.md#compare-survival-test-weights).

For a linked plot or table, pass its project `id`, a single layer ID in `ids` and “Compare survival test weights” as the `question` to `assist_figure`. Pass the returned `resultPlan` as `previousResults` with each new question. Try “Use all five weights”, “Use Tarone–Ware as primary”, “Show cumulative hazard” or “Add the risk table”. The proposal keeps the original worksheet, grouping and revision.

## Fit independent curves

Use `analyze_data` or `analyze_figure` with `method` set to `fit_series`. Select X first, followed by up to 16 groups of adjacent response columns. Every group has the same number of columns. Missing values are omitted within groups. For two series with three replicates each, try these options.

```json
{
  "columns": [0, 1, 2, 3, 4, 5, 6],
  "equation": "hill4",
  "curveWidth": 3,
  "curveObservations": "row",
  "curveDisplay": "both",
  "error": "sd",
  "band": "confidence",
  "fitChecks": "all",
  "seriesReview": 2
}
```

`curveObservations` accepts `values`, `row` and `level`. These fit individual observations, row means or the mean at each distinct X. `curveDisplay` accepts `values`, `summary`, `both` and `none`. Display summaries use the original observations. `seriesReview` starts at 1 and selects the curve for detailed diagnostic plots. Each curve uses a separate residual scale and degrees of freedom. Inspect **Fit inputs**, **Replicate summaries** and **Model fit**. The first plot contains all curves and the second contains their residuals.

## Compare candidate curves

Request `science_catalog` with `area: "analysis"` and `id: "curve_set"` to inspect the equations and parameter order. Use the table from `analysis_example` for `curve_set`, or supply your own X and Y columns with an optional measurement SD. Pass this options object to `analyze_data` or `analyze_figure` with the same method.

```json
{
  "curveModels": ["line", "quadratic", "exp_decay"],
  "curvePairs": "all",
  "curveScore": "aicc",
  "fitChecks": "all",
  "reviewCurve": 3
}
```

The example checks the third input model even if its rank changes. Use zero for a unique leader. Check **Diagnostic model**, **Nested curve tests** and **Curve test details** before interpreting the plots. Skipped tests return blank statistics and p values. The [comparison guide](graphs.md#compare-candidate-curves) explains the test conditions.

## Leave one out

Call `analyze_figure` with an existing worksheet, a new table or the example below. The same options work with `constrained`, `formula_fit`, `global_fit`, `fit_groups`, `formula_groups`, `fit_standard`, `curve_set` and `fit_series`. Use ordinary or weighted least squares.

```json
{
  "method": "global_fit",
  "example": true,
  "options": {
    "equation": "exp_decay",
    "shared": ["Start", "Plateau"],
    "curveOmit": "row",
    "omitCase": 6,
    "omitParameter": 3
  },
  "layout": { "collection": "omissions", "frames": true, "slices": true },
  "preview": true,
  "dryRun": true
}
```

Choose `reading` to leave out one fitted observation in fit order, `row` to omit whole worksheet rows or `level` to omit every reading with the same numeric X across responses. Rows and X values are numbered in increasing order. For independent curves choose `seriesReview`. For a candidate comparison set `reviewCurve` to the one-based input number, or zero to check a unique leader. The default `curveOmit` is `none`.

`omitCase` and `omitParameter` are one-based. Zero selects the largest scaled prediction shift and the largest absolute parameter change in units of its full-fit standard error. When those errors are unavailable the first free parameter is shown. `Omission changes` lists refitted minus full estimates. Fixed terms stay fixed. All automatic starts use the retained readings. Specify starts independently of the left-out readings if evaluating prediction.

`Left-out readings` records original row numbers, fitted values, predictions, errors and extrapolations. RMSE and MAE pool observations in response units. Scaled PRESS sums the squared left-out errors divided by the squared observation scales. `Omission cases` reports the root mean square change in fitted values divided by each observation scale, evaluated at all original X. Distance divides the sum of those squared changes by the number of free coefficients and the full residual variance, or one for known measurement SD. Check `Status` before interpreting results. Failed cases remain visible and prevent pooled scores. Limits are 600 omissions, 4,000 fitted readings and 2,400,000 readings × free coefficients × omissions.

With `assist_figure`, select one linked chart and ask “Show leave-one-out checks by row”. Pass `resultPlan` as `previousResults` to ask “Use distinct X values”, “Inspect case 4”, “Show parameter 3” or “Keep the curves and the predictions”. Review the returned page before saving it.

## Refit curves and inspect uncertainty

The methods `constrained`, `formula_fit`, `global_fit`, `fit_groups`, `formula_groups`, `fit_standard` and `curve_set` support bootstrap refits with ordinary or weighted least squares. Inspect `controls.curveBootstrap.guide` in `science_catalog` for the sampling methods. Start with `analyze_figure` and a preview.

```json
{
  "method": "global_fit",
  "example": true,
  "options": {
    "equation": "exp_decay",
    "shared": ["Start", "Plateau"],
    "curveBootstrap": "wild",
    "curveUnits": "rows",
    "curveDraws": 800,
    "seed": 42,
    "confidence": 0.95,
    "curveCoefficient": 3,
    "curveJoint": 4,
    "curveEnvelope": "simultaneous",
    "curveReadings": {
      "targets": [{ "kind": "level", "value": 50 }],
      "compare": "first",
      "contrast": "ratio"
    }
  },
  "layout": { "collection": "uncertainty", "frames": true },
  "preview": true,
  "dryRun": true
}
```

Choose `residual`, `wild`, `normal`, `pairs` or `replicates`. The default is `none`. For `global_fit`, use `curveUnits: "rows"` with wild, pairs or replicates to keep observations matched across columns. With `curve_set`, set `reviewCurve` to the one-based input number, or use zero for the unique leader. Those refits condition on one model. Choose [model stability](#check-model-stability) to rerank all candidates on each draw.

Use 200 to 5,000 draws. `curveCoefficient` and `curveJoint` select one-based free coefficients in the **Bootstrap parameters** table. Zero for `curveJoint` selects the next free coefficient. Set `curveSamples: true` to include individual estimates and failure reasons in `analyze_data`. Choose `pointwise`, `simultaneous` or `none` for the fitted mean band. Check **Bootstrap refits**, per-reading counts and notes before placing the panels. The [uncertainty guide](graphs.md#refit-curves-and-inspect-uncertainty) describes the assumptions and limits.

## Check model stability

Use `analyze_figure` with the following settings. For your own data replace `example` with a worksheet ID and project ID or a table.

```json
{
  "method": "curve_set",
  "example": true,
  "options": {
    "curveModels": ["line", "quadratic", "exp_decay"],
    "curveScore": "aicc",
    "curveRefitScope": "stability",
    "curveBootstrap": "pairs",
    "curveDraws": 1000,
    "curveEnvelope": "simultaneous",
    "seed": 52
  },
  "layout": { "collection": "stability", "frames": true, "slices": true },
  "preview": true,
  "dryRun": true
}
```

All candidates are refitted on each shared sample. Choose `aicc`, `aic` or `bic`. Set `curveSamples` and `includeResults` to true inside and outside `options`, respectively, to retrieve the individual scores, weights and first-place shares. `pairs` and `replicates` also return out-of-bag errors. With `normal`, `residual` or `wild`, supply a one-based `reviewCurve` for the generating model or use zero for a unique leader. Model numbers follow input order. The default `curveRefitScope` of `model` refits one chosen model.

Read **Candidate resampling** and **Candidate refit status** before reporting [the four panels](graphs.md#check-model-stability). The editable gallery project `model-stability` uses its own synthetic readings. Use `open_example` to inspect that dataset.

With a comparison graph selected, ask “Show model stability with 300 refits”. Pass the returned `resultPlan` as `previousResults` to `assist_figure` with “Use simultaneous bands”, “Keep the curve and the weights” or “Add the fit status”. The proposal saves only when you apply the reviewed edit.

## Arrange results

Use `analyze_figure` with `dryRun: true` to see the available sets under `analysis.collections`. The available sets depend on the analysis and its settings. This example makes a page with four residual plots on simulated data.

```json
{
  "method": "curve_set",
  "example": true,
  "options": { "fitChecks": "all", "reviewCurve": 3, "curvePairs": "all" },
  "layout": {
    "collection": "diagnostics",
    "arrangement": "feature",
    "preset": "journal",
    "labels": "lower",
    "frames": true,
    "slices": true,
    "animate": true
  },
  "preview": true,
  "dryRun": true
}
```

For a custom page, omit `collection` and supply one to twelve `outputs` in display order. Each takes a `kind` of `plot` or `table`, a zero-based `index`, and optional `style` and `preset`. Choose `grid`, `feature`, `banner`, `row` or `stack`. A grid accepts up to eight columns. Use `gap`, `margin`, `size`, `color` and `start` to adjust spacing and labels.

The preview returns the panel bounds, layer IDs, sheet, destination, and warnings for partial tables. Set `dryRun` to false after review. Use the saved IDs for later edits. Omit `layout` for direct placement, separate worksheets or updates to an existing layer.

### Review a result page in chat

Select a linked graph or result table. Ask “Arrange these results on one page” or “Create a residual diagnostics page”. To revise the preview, try “Check model 2”, “Keep panels 1 and 3”, “Move panel 2 first”, “Use one column”, “Set gap to 40” or “Animate these panels”. Review the changes in **Review layout** before placement. A candidate number refers to the order in **Choose models**. The model name appears under the diagnostic plot title and can be overridden with **Style → Subtitle**.

For a linked global fit, try “Show 400 paired wild refits for this graph”. The preview reports the sampling unit, method, seed, usable count, confidence level and the coefficient or pair being plotted. The source remains unchanged. Try these follow-ups one at a time.

- “Compare parameters 3 and 4” selects two free coefficients in the order shown under **Bootstrap parameters**.
- “Use 90% simultaneous bands” changes the uncertainty calculation. “Set seed to 72” repeats the analysis with a new seed.
- “Keep the curves and the intervals” selects two panels by name. “Add the joint plot” restores a panel. Rearranging a local preview reuses its simulation.
- “Include all draws” keeps individual estimates in **Results**. “Use independent curves” changes the sampling unit. Choose the unit according to the study design.

For candidate curves, ask for a bootstrap page and then “Check model 2”. The refits assume that candidate. Ask “Show model stability” to compare the whole set. An example in **Home → Templates → Paired curve refits** includes two simulated signals. [Review the sampling assumptions](graphs.md#refit-curves-and-inspect-uncertainty).

With `assist_figure`, supply the project ID, one layer in `ids` and the question. Use `preview: true` for the picture. Pass the returned `resultPlan` as `previousResults` with the next question. The proposal keeps the original worksheet revision and source layer. Use the returned `analyze_figure` arguments with `dryRun: false` to save a new linked page.

## Match graphs and check their data

Import the [paired task project](../examples/paired-tasks.cellfolio) with `import_figure`. Use the returned project ID with `inspect_chart` and set `object` to `graph0`. The `style` property holds the individual graph settings. The `axes` property describes the rendered axes. The optional `plotGroup` holds the reference, members, shared limits, frame and any warning.

To match eligible graphs on the same artboard, send the following to `edit_figure` with the actual project and layer IDs.

```json
{
  "id": "PROJECT_ID",
  "dryRun": true,
  "commands": [
    {
      "op": "matchGraphs",
      "ids": ["graph0", "graph1", "graph2"],
      "options": { "x": "none", "y": "union", "align": true, "layout": "keep" }
    }
  ]
}
```

Set `dryRun` to false to save the revision. Use the returned ID for the next operation. The `none` setting leaves an axis independent. The `union` setting spans all individual ranges. With `reference`, specify a graph from the same selection and review `preflight_figure` for narrower limits. To restore the original axes, pass `{"action":"detach"}` in the same command’s options. Use `chartStyle` to set `bandMode`, `bandEvery`, `errorSide`, `pairWeight` and other display settings. These controls preserve the source data.

The [analysis catalog](reference/data.md) includes `grouped_values`, `paired_values`, `color_strip`, `cox_intervals` and `fine_gray`. Use `science_catalog` for exact control names, labels and allowed settings. For categorical data, `levelOrder` uses zero-based positions in the assigned input list. The `contrastPlan` and `eventProfiles` settings use exact predictor or group names. See `learn_cellfolio` with topic `paired-data`, `contrasts` or `event-curves` for the same instructions that open in the app.

## Work with linked pages

Ask `editor_guide` for `command: "publication"` to see the fields, list types and supported destinations. In `edit_figure`, use the `publication` operation to set a section, place a running header or footer, mark a visible layer, link artwork, create a cross-reference or generate a contents list. A reference targets the stable layer or artboard ID. A label can therefore move across the page or change numbers without breaking the link.

Use `inspect_figure` with `publication: true` to check the section numbers, visible headings, targets, lists and warnings. Review the [editable example](../examples/linked-report.cellfolio) with `preflight_figure` and `allBoards: true`. For whole PDF pages or PPTX slides, `export_figure` accepts `interactive: true`. It includes external addresses. Check `links` and `skippedLinks` in the response. Leave this option off for static exports.

## Edit image annotations

Use `process_image` to preview a new recipe, or `read_image` with the project `id`, image `object` and `includeOverlays: true` to inspect a placed image. The active image’s `overlays` is the full count. `overlayItems` lists the first 500 entries, with up to 60,000 contour points across items. `partial` flags a contour omitted to fit that limit. The items exclude mask pixels. Numbers follow drawing order, including hidden items and drawings on other planes.

```json
{
  "sources": [{"sample": "spots"}],
  "includeOverlays": true,
  "recipe": {
    "steps": [
      {"op": "overlay.annotate", "params": {"kind":"Ellipse","label":"Field A","x":44,"y":54,"w":95,"h":78,"color":"#26e1c8","stroke_width":3}},
      {"op": "overlay.annotate", "params": {"kind":"Text","x":174,"y":54,"text":"Signal","angle":12,"bold":true,"font_size":18}},
      {"op": "overlay.edit", "params": {"action":"Show labels","indices":"1","labels":"Names","place":"Above","background":true}},
      {"op": "overlay.edit", "params": {"action":"Move","indices":"1","dx":-6,"dy":10}},
      {"op": "overlay.edit", "params": {"action":"Select","indices":"1"}}
    ]
  }
}
```

Positions in returned metadata count from zero. The editable controls `c`, `z`, `t` and `indices` count from one. Use zero for all planes on a given axis. Use `indices: "2,4-6"`, `"last"` or a blank string for all. **Select** and **Update** need one item. **Remove** needs an explicit choice. Text angles turn counterclockwise, while the **Rotate** action uses clockwise angles in image coordinates. For a path, supply `points` as a JSON string containing a list of strokes, each with at least two X,Y pairs. For example `"[[[10,12],[80,56],[96,56]]]"` draws two connected segments. Read [image annotations](guide.md#edit-image-annotations) for the selection and measurement rules.

For chat, select one image in `assist_figure` and ask “Add overlay text "Window A" at 115, 64”. Pass the returned `imagePlan` as `previousImage` and ask “Tilt it by 12 degrees”. Use `read_image` with `imageSteps` from the last proposal’s `steps` to review the geometry before applying it with `edit_image`.

## Place annotations as editable layers

Pass `includeOverlays: true` to `read_image` or `process_image` to check `overlayItems`. Each item has a one-based `number`, `onPlane` for current visibility and `canSeparate` for supported geometry. Use `separateAnnotations: "1,3-5"`, `"last"` or `""` for all visible drawings to get a clean background and `annotationLayers` in original image pixels. This read leaves the stored image untouched. The result includes a replayable `overlay.edit` step, the current zero-based `pinned` plane and the ordered items with their parts.

To place the artwork, use `edit_image`. This example creates a still copy with two labeled regions.

```json
{
  "sources": [{"sample":"spots"}],
  "recipe": {
    "steps": [
      {"op":"overlay.annotate","params":{"kind":"Ellipse","label":"Field A","x":44,"y":54,"w":95,"h":78,"color":"#26e1c8","stroke_width":3}},
      {"op":"overlay.annotate","params":{"kind":"Ellipse","label":"Field B","x":158,"y":138,"w":95,"h":78,"color":"#ffba44","stroke_width":3}},
      {"op":"overlay.edit","params":{"action":"Show labels","background":true,"color":"#ffffff","font_size":16}}
    ]
  },
  "annotationLayers":{"indices":"1-2","group":"image"},
  "preview":true,
  "dryRun":true
}
```

For a placed image, supply `id` and `object` instead of `sources` and `recipe`. Use `copy: true` for a new still. The default `group: "items"` groups each annotation separately. Use `"image"` for a common folder or `"none"` for individual layers. The response maps original item numbers to layer IDs and reports skipped items outside the crop. Obtain persistent IDs from the saved revision. A single placement can include up to 1,000 annotations, 60,000 contour points and the remaining space within the page’s 1,500-layer limit.

With `keepSource` on, the image recipe gains a final **Hide** step for the selected items. The new artwork is a snapshot. Later changes to the measurements or displayed plane do not reposition it. See [annotation placement](guide.md#place-annotations-as-editable-layers) for grouping, masks and restoring the original markings.

In `assist_figure`, select one placed image in `ids` or pass a prior `imagePlan` as `previousImage`. Ask “Place annotations as editable layers”. Pass `annotationPlan` as `previousAnnotations` and ask “Only annotation 1”, “Group them with the image” or “As a copy”. The returned `edit` uses `dryRun: true`. Save a reviewed revision by running `edit_image` with `dryRun: false`.

## Translate an image recording

Use `image_macro` with `source` to translate recorded commands into a recipe. For image-dependent commands, pass the active description from `process_image` as `image`. You can provide only the relevant metadata. No pixels are needed for translation.

```json
{
  "image": {"shape": {"x": 400, "y": 300, "z": 9, "c": 2, "t": 1}},
  "source": "getDimensions(w,h,c,z,t); makeRectangle(w/4,h/4,w/2,h/2); run(\"Measure\");"
}
```

Check `bindings`, `notes` and `recipe.steps` before passing the recipe to `process_image` or `edit_image`. The example measures a 200 × 150 rectangle centered on the current plane. Stack positions in the recording start at 1. In the recipe they start at 0. Arrays start at 0 in both. The translator supports explicit arrays, simple arithmetic and bounded loops with integer strides. Each translated recipe can contain up to 80 steps. Translate again when dimensions, channel positions, display settings or calibration change.

### Draw and measure recorded annotations

Translate a recorded selection into an outline and table row with `image_macro`. A later bounds query and a table read position the caption and supply its value.

```json
{
  "sources": [{"sample": "spots"}],
  "review": true,
  "source": "Overlay.clear; makeRectangle(40,40,86,60); Roi.setName(\"Left\"); Overlay.addSelection(\"cyan\",2); Overlay.measure; Overlay.getBounds(0,x,y,w,h); signal=getResult(\"Mean\",0); setColor(\"white\"); Overlay.drawString(\"Mean \"+d2s(signal,1),x,y+h+24); Overlay.show;"
}
```

- Inspect `reads` for the index, dimensions, plane and measured mean. Use `baseRecipe` with `sources` to inspect existing annotations. In a batch, set `includeReadings: true` to keep these values with the source file and step number. Look for **Annotation index**, **Width (px)** and **Height (px)**. Supply `recording` for fresh calculations on every file.
- Recorded indices start at zero. `Overlay.getType` uses selection type numbers. `Overlay.indexAt` uses pixel centers for area shapes, returning the last matching index or −1. Mixed lists with non-area targets can require an explicit index. Use `Overlay.activateSelection(i)` to measure a particular outline. `Overlay.moveSelection(i,x,y)` becomes `overlay.edit` with `action: "Move to"`, `indices: "1"` for the first item, `target_x` and `target_y`.
- Use `Overlay.moveTo`, `Overlay.lineTo`, `Overlay.drawLine` and `Overlay.add` for a path. Shapes and text use `drawRect`, `drawEllipse` and `drawString`. Set line color, width, font size and justification before drawing. An eight-digit fill uses alpha first. Text uses the bundled font. Review label positions before export.
- `Overlay.setPosition(c,z,t)` pins the last drawing. Positions start at one and zero follows all positions. `Overlay.update(i)` replaces the geometry and retains the original name and style. `Overlay.measure` replaces Measurements and clears the active selection. Text and disconnected strokes do not supply measurement regions. `Overlay.flatten` creates an RGB copy of the displayed plane.
- File access and clipboard commands are unsupported. For a recording that references a missing layer, fix the index or restore the original inputs. When recording a recipe, check `complete` and `issues`. Keep the Cellfolio recipe for edits without a recording equivalent.

### Use a selection in a recording

With `image_macro`, pass `image.region` for the active vector selection and `image.regions` for saved regions. Use pixel coordinates. This example measures the reference, moves a copy ten pixels beyond the right edge, and measures the second region. The resolved recipe holds both rectangles.

```json
{
  "image": {
    "shape": {
      "x": 400,
      "y": 300
    },
    "region": {
      "type": "rect",
      "x": 40,
      "y": 20,
      "w": 60,
      "h": 90,
      "name": "Reference"
    }
  },
  "source": "getSelectionBounds(x,y,w,h); run(\"Measure\"); Roi.translate(w+10,0); Roi.setName(\"Neighbor\"); run(\"Measure\");",
  "review": true
}
```

`getSelectionBounds` uses the image bounds when no selection exists. Read subpixel limits with `Roi.getFloatBounds`, vertices with `Roi.getCoordinates`, or up to 5,000 contained pixel coordinates with `Roi.getContainedPoints`. Use `getLine` to read both endpoints and the width. Check `selectionType`, `selectionName` or `selectionContains(x,y)` before choosing a branch. `Roi.move` places the top left of the bounds at a new position, and `Roi.translate` applies a relative offset. Use `roiManager("count")` and a zero-based `roiManager("Select",i)` to read a saved region. `RoiManager.getIndex(name)` returns the first matching index. `RoiManager.selectByName(name)` selects it. `steps[].regionLine` locates the geometry instruction.

Review the resolved selection after changing the source or a saved region. A composite mask can supply bounds, but a single outline cannot represent its holes or separate areas. When a command derives a new selection from the image, start a second recording on that result before reading its coordinates.

### Follow saved regions across a stack

Try this `process_image` request with the simulated two-channel stack. It creates two named windows, shows their outlines and measures the right window first. The same recipe works with `edit_image`. On an existing layer use `read_image` with `append` to preview steps before saving.

```json
{
  "sources": [{ "sample": "stack" }],
  "recipe": {
    "steps": [
      {
        "op": "regions.manage",
        "rois": [
          { "type": "rect", "name": "Left", "x": 20, "y": 45, "w": 120, "h": 180, "axes": "" },
          { "type": "rect", "name": "Right", "x": 260, "y": 45, "w": 120, "h": 180, "axes": "" }
        ],
        "params": { "action": "Show names" }
      },
      {
        "op": "regions.readout",
        "params": { "indices": "2,1", "planes": "All planes", "layout": "One row per plane", "append": false }
      }
    ]
  }
}
```

The 18 rows identify **Ch**, **Slice** and **Frame** starting at one. **Mean1** is Right, **Mean2** is Left. For one name and list number per row, set `layout` to `One row per region`. The plane choices are `Saved positions`, `Displayed plane`, `All planes`, `Channels`, `Z slices` and `Time points`. Saved positions require separate rows. A scan along one axis keeps the other two at the displayed position. Check the table headers before linking a plot.

List numbers in `indices` are one-based. Use `"3,1-2"` for a custom order or leave blank for all. **Delete** requires explicit numbers. **Keep only** reorders in pick order. **Update** replaces one entry with the active selection. **Set position** uses one-based `c`, `z`, `t` and zero for any plane. The `position` object on a region itself is zero-based, with `axes` indicating the bound coordinates. Move a mask by whole pixels. Vector regions can also be resized and rotated. Tilting an oval produces a 128-point contour. A displayed outline is a snapshot, so repeat **Show names** after the last edit.

Recorded `roiManager("Select", newArray(1,0))` uses zero-based indices for the next command. Use `roiManager("Measure")` for saved positions, `roiManager("Multi Measure")` for one row per plane or `roiManager("Multi-measure one")` for individual rows. Show and hide commands affect only the recorded outlines. Supply `sources` for lists generated from pixels. To keep custom names on overlays, arbitrary subsets or specific color settings when the recording cannot represent them, save the resolved recipe.

With `assist_figure`, select one placed image in `ids` and ask “Measure regions 3 and 1 on every plane”. Pass `imagePlan` as `previousImage` and ask “Use one row per plane”. Previewing leaves the saved version unchanged.

### Edit measurements without changing the source

Use `process_image` or `edit_image` with this recipe. The new **Window readings** table keeps the measurements in descending order of integrated signal. The unchanged `Measurements` table stays in input order.

```json
{
  "sources": [{"sample": "spots"}],
  "recipe": {
    "steps": [
      {"op": "analyze.measure", "roi": {"type": "rect", "x": 10, "y": 30, "w": 36, "h": 40}},
      {"op": "analyze.measure", "roi": {"type": "rect", "x": 50, "y": 30, "w": 36, "h": 40}},
      {"op": "results.edit", "params": {"action": "Copy table", "target": "Window readings"}},
      {"op": "results.calculate", "params": {"table": "Window readings", "column": "Integrated", "formula": "col(\"Area\") * col(\"Mean\")"}},
      {"op": "results.edit", "params": {"action": "Sort descending", "table": "Window readings", "column": "Integrated"}}
    ]
  }
}
```

- In `results.edit`, `row` starts at 1. For **Set number** and **Set text**, 0 appends a row. **Delete rows** includes `last`. **Set column** accepts `values` as a JSON array encoded in a string. **Copy plot data** uses a one-based `row` within the initial `plotTables` entries, their exact `table` title and a new `target`. Plot data remain unchanged.
- In `results.calculate`, choose a new `column`. Use worksheet functions such as `running_mean`, `rank` or `diff`. The formula runs again when a previous step changes or a recipe runs in a batch. `read_image` returns the resulting tables.
- For `image_macro`, recorded row indices start at zero. Use `setResult`, `updateResults`, `getResultLabel` or the supported `Table` commands to create, read, label, sort and edit local tables. `Results` names the primary table. Reads of a numeric column become values in the translated steps. For a fresh reading per input, pass `recording.source` to `batch_images`. Keep the native recipe for calculations, descending sorts and copies that cannot be represented in a recording.
- With `assist_figure` select a placed image with measurements. Ask “Add a results column "Integrated" = Area * Mean”, then “Call it "Total"”. Pass the previous `imagePlan` as `previousImage` for each follow-up. “Sort measurements by "Total" descending” adds a step. “Use ascending order” revises it. For large tables, `image.table.firstRow` and `columnNumbers` indicate where an excerpt begins and which one-based columns it shows. Both default to consecutive entries starting at 1.

### Calculate a setting from the pixels

For `image_macro`, send `sources` in place of `image`. A metadata-only review that reaches a pixel query returns `needsPixels: true` without a recipe. An optional `baseRecipe` supplies existing processing steps, table rows, active region and position for an appended recording. Only the new steps are returned.

```json
{
  "sources": [{"sample": "spots"}],
  "source": "run(\"Gaussian Blur...\", \"sigma=1\");\ngetRawStatistics(n,mean,low,high,sd);\nsetThreshold(minOf(high,mean+sd),high);\ngetThreshold(lower,upper);\nrun(\"Convert to Mask\");\nrun(\"Measure\");",
  "review": true
}
```

Check `reads` for the source line, number of preceding steps (`after`), one-based channel, slice and frame, and the numbers used. The translator can calculate intermediate filters, crops and measurements in a private local preview. It stops before an unsupported dependency and never returns a partial recipe. A preview uses the active plane. A later operation may use a wider scope. Display layers do not change pixel values.

| Query | Meaning |
| --- | --- |
| `getRawStatistics(n,mean,low,high,sd,hist)` | Number of finite pixels, intensity statistics with sample SD and histogram. A raw 16-bit histogram has one bin per value through the maximum. |
| `getStatistics(area,mean,low,high,sd,hist)` | Calibrated area and 256 histogram bins. Both statistics calls allow trailing arguments to be omitted. |
| `getHistogram(x,y,256)` | Bin coordinates and counts. Use `0` for unused coordinates. Supply optional low and high limits for 16-bit or float data. |
| `getPixel(x,y)`, `getValue(x,y)`, `getPixel(index)` | Intensity from the selected channel at zero-based coordinates, with bilinear interpolation at fractional coordinates. Split RGB before reading. |
| `getProfile()` | Line samples or column averages in a rectangle. |
| `getThreshold(lo,hi)`, `bitDepth` | Active limits or −1 for an unset threshold, and the bit depth. |
| `nResults`, `getResult("Mean",row)`, `getResultString("Label",row)` | Results row count, a number or a text value. Rows begin at 0. Omit the row to read the last measurement. |

For a batch, set `includeReadings: true` on `batch_images` or `batch_figure` with `recording` to collect a separate **Recorder readings** table. Use `report[].recording.reads` during preflight. The reader accepts up to 240 queries, 65,536 histogram bins and a combined limit of 75,000 parser tokens and array entries. For intermediate filters use a working image up to 64 MiB. For larger sources open a smaller stack window.

### Choose a recording and its inputs

For a file containing several named recordings, pass `review: true` and inspect `entries`. Use the zero-based `entry` index to choose one. Review `fields`, then pass an `inputs` object keyed by each field’s `key`. The output includes the choices taken in braced conditionals. An `issue` leaves the recipe unavailable until you correct the settings or choose a supported recording.

```json
{
  "source": "n=getNumber(\"Count\", 2); for (i=0;i<n;i++) { makeOval(10+30*i,20,20,20); run(\"Measure\"); }",
  "inputs": {"Count": 4},
  "review": true
}
```

Use `recording` instead of `recipe` on `process_image`, `read_image`, `edit_image`, `batch_images` or `batch_figure` to fit those steps to the first original input of each set. On the read tools, pass `checkRecording: true` to preview without saving changes. In the following `batch_images` call, inspect each `report[].recording.recipe` and check for errors. Repeat with `checkRecording: false` and `includeArchive: true` to get tables, a report and a separate resolved recipe for each successful input. A saved image stores its resolved recipe. Unselected recordings and original script text are omitted.

```json
{
  "jobs": [
    {"sources": [{"sample": "spots"}]},
    {"sources": [{"sample": "motion"}]}
  ],
  "recording": {
    "source": "w=getWidth(); h=getHeight(); makeRectangle(w/4,h/4,w/2,h/2); run(\"Measure\");"
  },
  "checkRecording": true
}
```

## Adjust colors on a figure layer

Use `editor_guide` with `command: "appearance"` to see display adjustments, sample curves and ranges. Call `inspect_figure` with `histogram: {"layer":"signal","before":0,"trim":0.005,"bins":true}` for the layer before its first effect. Omit `before` to see final colors. The result contains approximate isolated display statistics and suggested levels on RGB luminance and each color channel. A uniform channel has no suggested range. Trimming applies to each tail separately.

Use `{"kind":"blur","blur":5,"preserveAlpha":true}` in an effects stack to soften colors and retain transparency. Use `{"kind":"exposure","stopsEV":1,"workingGamma":2.2}` to approximate a stop in linear light. The default `workingGamma` of 1 operates directly on display values. Set `offset` and output `gamma` separately. You can also ask `assist_figure` to “Add a live blur of 4 px and preserve transparency” on selected layers.

In `edit_figure`, add a master curve followed by an individual channel correction in one effect.

```json
{
  "op": "appearance",
  "ids": ["signal"],
  "options": {
    "action": "add",
    "section": "effects",
    "values": {
      "kind": "curves",
      "channels": {
        "rgb": [[0, 0], [0.35, 0.42], [1, 1]],
        "red": [[0, 0], [0.5, 0.46], [1, 1]]
      }
    }
  }
}
```

The correction affects the displayed layer. To measure the original image, use the worksheet or image tools. For a revision, pass `action: "update"`, the zero-based effect `index`, and the complete revised `channels` within `values`.

Add `"range": {"channel":"luminance","low":0,"high":0.25,"soft":0.25}` inside an effect’s `values` to limit it to shadows. Use `range: null` in an update to clear the limit. The appearance guide also lists hue, chroma, alpha, local detail and RGB channel controls. A separate layer mask can use `combine` with `intersect`, `add`, `subtract`, `xor` or `replace`. Mask index 0 is the bottom of the stack.

## Inspect a live selection

To isolate blue tones, pass the following command in `edit_figure`. The selection follows changes to the layer. The center and the width on either side are in degrees. The minimum chroma excludes near-neutral tones.

```json
{"op":"appearance","ids":["signal"],"options":{"action":"addMask","section":"masks","values":{"kind":"live","range":{"channel":"hue","center":215,"radius":22,"soft":8,"minimum":0.08}}}}
```

For an effect, use `section: "effects"` and its zero-based `index`. Select `source: "input"` before that effect or `"original"` before all effects inside the range. On a layer all live masks read the unmasked artwork. A separate range on an effect multiplies the mask coverage.

To select edges between two scales instead, replace the range with `{"channel":"detail","innerBlur":1.5,"blur":6,"low":0.04,"high":1,"soft":0.04}`. Both radii are in pixels. Use zero for the inner radius to compare directly with the original. For two separate brightness intervals try the following range.

```json
{"channel":"luminance","curve":[[0,0],[0.4,0],[0.6,1],[0.72,0],[0.84,0],[0.93,1],[1,1]],"interpolation":"smooth"}
```

A curve replaces the limits and falloff. Supply 2 to 32 pairs of input and coverage on a 0–1 scale. Start at input 0, end at 1 and keep the inputs strictly increasing. Use `linear` for straight segments. For hue, input is the angular distance from the center divided by 180. See `editor_guide` with `command: "appearance"` for `liveMask` and `effectRange`.

Add the following option to `inspect_figure` for the combined selection on a visible layer.

```json
{"coverage":{"layer":"signal","section":"masks","preview":true,"bins":true,"samples":[[90,60],[230,88]]}}
```

Use `index: 0` for the first mask alone, or `section: "effects", index: 0` for the first effect’s mask and range together. The grayscale preview and mean describe approximate display coverage weighted by incoming opacity. The 256 bins sum the opacity in each shade. Up to 128 page points return values from 0 to 1, with `null` outside the layer or on transparent pixels. Use the image tools for source measurements.

In chat, try “Add a live mask for blue hues”, “Set mask 1 curve to straight” or “Copy mask 1 to effect 1”. Chat counts masks and effects from one.

## Adjust or reuse an effect mask

Choose `linear`, `radial`, `conical`, `mirror`, `diamond`, `square` or `spiral` for `kind`. Set `interpolation` to `srgb` or `step`. Except for conical and spiral fades, `spread` accepts `pad`, `repeat` or `reflect`. Conical fades use `aspect`, `shear` in degrees and `reverse`. Spiral fades use `turns` between −20 and 20. The five sampled shapes other than linear and radial accept `resolution` from 64 to 1536 pixels. The print check identifies these by mask and effect index.

Use `extend: true` to cover strokes outside the original object frame. Each entry in `levels` sets position, visible fraction and optional midpoint. For example, give the selected layer a soft falloff that extends over the stroke with this operation.

```json
{"op":"appearance","ids":["signal"],"options":{"action":"addMask","section":"masks","values":{"kind":"linear","extend":true,"start":[0.1,0.5],"end":[0.9,0.5],"levels":[[0,1],[0.6,0.75,0.65],[1,0]]}}}
```

Use `editor_guide` with `command: "appearance"` and read `maskEdits`. In `edit_figure`, the following commands copy the first layer mask to the second effect, then change only the strength and feather of the copy.

```json
[
  {"op":"appearance","ids":["signal"],"options":{"action":"copyMask","section":"masks","index":0,"toSection":"effects","to":1}},
  {"op":"appearance","ids":["signal"],"options":{"action":"updateMask","section":"effects","index":1,"values":{"opacity":0.8,"feather":6}}}
]
```

Indices start at zero. Use `moveMask` to remove the source after transfer. Omit `to` to append a layer mask. Use `replace: true` only when replacing an occupied destination effect. A layer combination stays with the layer and image masks cannot transfer. Use `action: "shapeMask"` with `section: "effects"`, `index` and `from` to copy a separate outline to an effect.

Use `addMask` with `section: "effects"`, a zero-based `index` and `values: {"kind":"radial"}` to add a mask to an effect that has none. For the entire layer, use `section: "masks"` without an index. Move the entire mask with `shiftMask` or one painted stroke with `shiftStroke` and a zero-based `stroke` index. Supply `values: {"dx":0,"dy":-12}` to move up 12 page pixels even on tilted artwork. The separate `moveStroke` action changes stroke order.

On an existing mask, `updateMask` can switch between `rect` and `ellipse`, or between `linear` and `radial`. Rectangle and ellipse positions and sizes are fractions of the layer. The angle is in degrees. Fade endpoints are relative coordinate pairs. Each stop in `levels` has a position, visibility and optional midpoint on a 0–1 scale. Use `invert` to swap visible and hidden areas, or `hidden` to disable the mask while keeping its settings.

## Paint a mask on a layer or effect

Use `editor_guide` with `command: "appearance"` and read `brushMask`. In `edit_figure`, add a layer mask with `{"op":"appearance","ids":["signal"],"options":{"action":"add","section":"masks","values":{"kind":"brush","base":"show"}}}`. To hide an area, use `addStroke` on that mask with `mode: "hide"`.

To reveal just part of the first **effect**, use the following command. An effect without a mask starts with a hidden base. Coordinates are fractions of the unrotated layer width and height. The third number is optional pressure. Size is the diameter as a fraction of the shorter edge.

```json
{
  "op": "appearance",
  "ids": ["signal"],
  "options": {
    "action": "addStroke",
    "section": "effects",
    "index": 0,
    "values": {
      "mode": "show",
      "points": [[0.2, 0.4, 0.8], [0.35, 0.3, 1], [0.5, 0.4, 0.6]],
      "size": 0.12,
      "hardness": 0.7,
      "opacity": 0.9,
      "flow": 0.35
    }
  }
}
```

Use `inspect_figure` with `detail: "objects"` to check `appearance.effects[0].mask.strokes` or `appearance.masks[0].strokes`. To adjust the first stroke, use `action: "updateStroke"`, `stroke: 0` and `values: {"angle": 35, "aspect": 0.6}`. The same indices work for `moveStroke` with `to`, `duplicateStroke` and `removeStroke`. The brush combines with any existing tone range. To remove an effect mask, update the effect with `values: {"mask": null}`.

## Open a drawing without another editor

The local project server and desktop app can read `.af`, `.afdesign`, `.afphoto` and `.afpub` files. Supply `file` as a name and base64-encoded bytes. The file stays local to the server.

- `inspect_af` lists source pages, layer counts, bounds, master pages and reader warnings. Use `preview: true` to include a saved thumbnail when available.
- `import_af` creates editable artwork. Try `pages: [2, 1]`, `dryRun: true` and `preview: true` to see the converted result without saving. Check `notes` for omitted layers and font substitutions. Select `mode: "preview"` only for a thumbnail.
- Use `curves: "auto"` for automatic grouping above 1,500 layers, `"parts"` to group adjacent compatible paths on any page or `"layers"` to require separate layers. Both automatic and parts modes also keep compatible groups together for shared effects and masks, even on smaller pages. Named subgroups become saved part selections. The page report includes `counts.parts` and `counts.artwork` for grouped curves. `inspect_artwork` lists individual parts, including their zero-based indices.
- Use `keep: true` when expanding artwork with effects or saved selections. The extracted curves carry their own solid, linear or radial paints. The original retains the effect stack. Contiguous, nested part selections on vector artwork can travel as folders on export.
- In `edit_figure`, pass `op: "partSet"` with `options: {action:"combine",name:"Drawing"}` on neighboring simple curves or shapes. Use `options: {action:"expand",slots:[4,5,6]}` to release three curves in place. Omit `slots` to release all paths or choose a saved set by `name`. Add `keep: true` to retain the original. Check the [layer limits](illustration.md#edit-dense-vector-artwork) before expanding.
- Both calls return `assets` grouped by base filename with `uses`, `missing`, `cached`, `embedded` and `relinked` counts. Import with `resources: [{name:"Field.png",src:"data:image/png;base64,…"}]`. Use `relink: "missing"` (default), `"linked"` (also replaces stored linked previews), or `"all"` (also replaces embedded images). All selected placements with matching names are affected, ignoring case. Omit directories and URLs. Supply at most 48 PNG, JPEG or WebP pictures up to 12 MiB and 16 million pixels each, 24 MiB in total. The new project contains its own copies.
- Omit `id` for a new figure. With an existing `id`, use `target: "add"` to append artboards or `target: "group"` for one page. The source project stays intact.
- Use `export_figure` with `format: "af"` for a layered version 3 `.af` drawing. The local writer returns an MCP resource, `pages`, `totals`, `liveEffects`, `liveFilters`, `liveAdjustments`, `textFrames`, `pathText`, `ellipseText`, `lineFrames`, `credits` and `notes`. `liveAdjustments` counts editable color adjustments on individual layers. Supported starters are `curves`, `levels`, `hsl`, `brightnessContrast`, `grayMix`, `invert`, `recolor`, `selective` and `exposure` with zero offset and unit output gamma. `liveFilters` counts Gaussian blur before or between adjustments or with a `preserveAlpha` setting. Place them before shadows and other effects in the array. `liveEffects` counts editable shadows, glows, blur, outlines, overlays, bevels and embossing. Check `notes` for stacks rendered to pixels. Choose `boards` in page order, or select a single `board` and optionally a `group` or `selection` of layer IDs. Choose `ratio` from 0.25 to 4 for pixel layers. Choose `textMode: "frames"` (default) to keep paragraphs, columns and character styles together, `"lines"` for individual editable lines or `"outlines"` for precise glyph shapes. The earlier `outlineType: true` also selects outlines. `textFrames` includes both editable path labels (`pathText`) and elliptical frames (`ellipseText`). `lineFrames` counts frames separated into lines. Text on a curve preserves the range, direction and Bézier handles where supported. Offsets, upright or tilted glyphs, complex decorations and overflow can require outlines. Whole frames preserve typed capitalization beneath uppercase and small capitals. Simple labels and frames support superscript and subscript runs. Read `notes` for possible font substitutions. `flatten: true` renders one image per page.
- `pressureCurves` and `pressureHandles` count native variable strokes and the total width handles on them. Centered solid strokes on single open paths can retain a width profile. When the base is rescaled or the profile reversed, compare the effective widths from `inspect_curve` with `pressure: true`. Other contours keep their expanded outlines.
- `transparencies` and `transparencyStops` count editable linear, radial or conical fades and their visibility stops. Inversion and mask strength are folded into those stops. Check `totals.rendered` and `notes` for unsupported masks.
- `paintStacks` counts shapes with two or more paints on one native outline. `paintEntries` counts individual native paints written from Appearance, including `gradientPaints` and `hiddenPaints`. A hidden gradient counts in both. The default omits hidden paints. Only use `includeHidden: true` when you intend to share these colors and hidden layers. Some unsupported combinations use separate curves or a rendered layer.
- `embedImages: true` explicitly includes full supported PNG and JPEG pictures with editable vector crops. **This includes cropped-out pixels, source filenames and file metadata.** The default is off. Check `embeddedImages` for the number of original picture placements. Unsupported effects and processed images can require rendered pixels. Omit this option when flattening.
- Review `totals.rendered` for layers that required pixel conversion. `includeHidden` is off by default. Only enable it for editable full artboards intended to include that material. Vector clipping can leave the artwork outside the mask recoverable. Source tables and brush parameters stay in Cellfolio.

## Draw a chemical structure

The chemistry tools run on the device. Ask `chemical_guide` for element fields, display styles, limits and file types. Start with `inspect_chemical` to check a SMILES string, a MOL, SDF or CDXML text block, a base64 CDX file, or an existing drawing identified by `id` and `object`. The response includes the editable graph, formula, mass, charge, counts and conversion notes. Atom indices in bonds start at zero. File record and page numbers start at one.

A call to `draw_chemical` with these arguments creates a figure containing a molecular drawing.

```json
{
  "name": "Structure drawing",
  "type": "smiles",
  "text": "CC(=O)O",
  "title": "Acetic acid",
  "style": { "look": "journal" },
  "box": { "id": "acid", "x": 180, "y": 120, "w": 220 }
}
```

Pass the returned project ID and `"object": "acid"` to `draw_chemical` to edit the same layer in a new revision. Optionally supply a changed `chemical` graph or an `action` of `clean`, `expand` or `condense`. Use `dryRun` to preview without saving. The `chemical` command in `edit_figure` accepts graphs and styles for multistep edits. Use `export_chemical` with the project ID, object ID and `format` of `mol`, `mol3`, `sdf`, `smiles`, `cdxml`, `cdx` or `svg` to get a single drawing as a resource. Chemical file export carries structure data. SVG preserves the current drawing style.

## Combine operations

Use `workflow_guide` for executable drawing, analysis and image examples that match the installation. `run_workflow` accepts up to 30 named steps with a total of up to 600 editor commands. Reference earlier results as `{"$ref":"step.path"}`. A successful run saves at most one new revision. A failing step cancels that save. Explicitly allowing errors in a batch can yield partial batch results.

For a science installation, test these arguments with `run_workflow`. The simulated worksheet is created in memory, then linked to a graph. The reference `values.sheet` is the worksheet ID returned by the first step.

```json
{
  "name": "Illustrative signal",
  "dryRun": true,
  "steps": [
    {
      "as": "values",
      "tool": "edit_worksheet",
      "arguments": {
        "action": "create",
        "title": "Simulated data",
        "table": {
          "headers": ["Frame", "Signal"],
          "rows": [[1, 2.3], [2, 4.1], [3, 5.2], [4, 3.9], [5, 2.6]]
        }
      }
    },
    {
      "as": "trace",
      "tool": "analyze_figure",
      "arguments": {
        "sheet": { "$ref": "values.sheet" },
        "method": "xy",
        "outputs": [{ "kind": "plot" }]
      }
    }
  ],
  "proof": { "require": "report" }
}
```

## Measure a line or trace motion

**Try a complete image recipe.** Call `image_example` with `{"id":"scan.map"}` for a distance–time map or `{"id":"effect:extrude"}` for a shadow layer. Pass the returned `sources` and `recipe` to `process_image`. You can edit the settings and run the same request again. All source images in these examples are simulated. No figure is saved.

Use `science_catalog` with `area: "images"` and `id: "scan.kinetics"` to read the scan parameters and coordinate conventions. Use `scan.profile` for one plane, `scan.compare` to compare saved lines, `scan.map` for a new distance–time or distance–depth image and `scan.straighten` for a resampled strip.

Try this `process_image` request with the simulated movie. The line uses source pixels. Each anchor gives a zero-based frame and a fraction of path length. The first and last planes in the range controls are one-based.

```json
{
  "sources": [{"sample": "motion"}],
  "recipe": {
    "steps": [{
      "op": "scan.kinetics",
      "roi": {"type": "line", "x1": 24.5, "y1": 68, "x2": 127.5, "y2": 82},
      "params": {
        "width": 9, "first": 1, "last": 20,
        "traces": [{"name": "Peak", "mode": "Bright", "anchors": [[0, 0.04], [19, 0.96]]}]
      }
    }]
  }
}
```

Set `params.view` to `Kymograph` to plot the sampled field with the paths. `params.ramp` takes `Night`, `Ember`, `Gray` or `Invert`. `params.stretch` selects automatic contrast. With `edit_image`, use `profiles: [0]` to place the first graph. On the chart layer, `chartStyle` can set `heat`, `heatMin`, `heatMax`, `reverseRamp`, `scanPixels`, `scanOutline`, `rampTitle` and `colorKey`. Use continuous linear axes. The returned graph includes the intensity samples in `plot.raster.values`, even without a separate result table.

Use `scans` to match each scan to the zero-based recipe step, plot indices and measurement table names. Subsequent scans have numbered results, even if a preceding scan is disabled. Include `includeScan: true` to return the most recent sampled matrix and track coordinates. Decode `scan.values` as base64 little-endian 32-bit floats in row-major order. Missing samples are NaN. Each column maps to a source position in `scan.centers`. Inspect the result before placing it in a figure. The [editor guide](guide.md#line-profiles-and-motion) explains the velocity and depth measurements.

## Sharing and permissions

Only register a server with a trusted client. The project connection can access saved content across the collection. Some exports return original source data when explicitly requested. Library operations can rename, reorganize, trash or restore entries in place. Artwork operations affect the shared artwork collection. A prompt asking an assistant to preview its work is a useful practice. For isolation, use a separate project directory.

The desktop exchange asks before sharing open Lumen image information or transferring a copy. Other project tools can run directly through the connected client. Keep unpublished data out of an untrusted client or model. Review the [storage and sharing notes](guide.md#storage-and-sharing) before transferring files.
