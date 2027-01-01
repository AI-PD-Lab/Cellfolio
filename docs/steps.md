[Cellfolio](../README.md) · [Install](install.md) · [Worked examples](gallery.md) · [Assistant and MCP](mcp.md#make-and-revise-figure-steps)

# Present a figure in steps

Open **Home → Templates** and search for **From cell to molecule**. Choose **File → Figure steps**, click the first thumbnail and press **Play**. The first step introduces the cell. The next steps draw the membrane and the two DNA strands.

<p align="center"><img src="images/figure-steps.png" width="1040" alt="The fifth step draws a DNA duplex below the membrane. The filmstrip gives each step a name and a duration."></p>

[Open the editable cell project](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/cell-detail.cfpack) · [Watch the animation](images/cell-steps.gif)

You can also [animate a draft in chat](mcp.md#animate-a-draft-before-inserting-it). Try **“Build an animated workflow of Image → Encoder → Classifier”** and change the layout or timing before inserting it.

## Start with your own figure

1. Select the objects you want to introduce. Right-click and choose **Animate selection**. For a sequence across the entire page, clear the selection and choose **File → Figure steps**.
2. Choose **Auto steps**. Use **Reveal in sequence** to build a diagram, **Highlight each group** to dim its surroundings, or **One group at a time** to show alternatives. **Smart** tries to keep labels with their artwork. Choose **Selection order** for precise control.
3. Choose **Build**. To add a second sequence after the first, select **Keep current steps**. The new sequence starts with a cut.
4. Drag thumbnails to reorder them. In **Step**, give each one a name. **Hold for** sets the time spent on that step. **Transition in** controls the movement from the preceding step. The first step appears immediately.
5. Press **Preview** to check one transition. Use **Present** for a full-screen view. Advance by clicking or using the arrow keys. Press **Esc** to leave the presentation.
6. Choose **Apply steps** to keep the sequence, then save the project. One undo restores the previous sequence. **Cancel** discards your changes in the editor.

Each artboard has its own sequence of up to 60 steps. Changes to the original drawing update every step that uses it. New layers stay out until you include them. Unhide layers on the page before using them.

## Adjust one step

Click an object in the preview to open **Layers**. Shift-click or Option/Alt-click to add more. Use the eye beside a layer to show or hide it in this step. Drag the selection to move it. Use the arrow keys to nudge it by one pixel, or Shift and an arrow key for ten.

Change the scale, angle or opacity for this step. **Reset for this step** returns the selected layers to their original appearance and removes their motion settings. Move the endpoint objects to reposition a linked connector.

For **Slide**, set the distance in pixels and the direction in degrees. Use 0° for right, 90° for down, 180° for left and 270° for up. A distance of zero lets Cellfolio choose a distance based on the object.

## Draw a curve or graph

Open [Learning curves](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/ml/learning-curves.cfpack). In the editor, select both graphs, right-click and choose **Animate selection**. Preview the last transition. The graph axes stay fixed as the training and validation curves appear.

<p align="center"><img src="images/graph-reveal.png" width="1040" alt="A two-step preview with both learning curves partway through the same transition. The plot scales and labels stay visible."></p>

For line art, ink or a membrane, choose **Auto steps → Draw strokes and graphs**. Use **Layers → Drawn length** to pause at a particular percentage. For a graph this is a fraction of the displayed X axis. For a brush it is the distance along its stroke.

## Follow a motion path

Open [Gradient descent](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/ml/gradient-descent.cfpack) to see six positions on a single curve. The coordinates represent calculated updates. Movement between positions illustrates the change. It does not represent additional observations.

<p align="center"><img src="images/motion-path.png" width="1040" alt="Start and End handles sit on the loss curve. The side panel gives their exact positions as percentages and controls marker orientation."></p>

1. Select the artwork to move and a single line, curve, shape or brush stroke. Use an unlinked path with one continuous contour.
2. Right-click and choose **Follow path**. Check **Motion path** if you selected several possible guides. Other selected layers move as a group.
3. Drag **Start** and **End** along the path or enter percentages. Reverse their order to move backwards. For a full circuit of a closed path, use 0% and 100%.
4. Keep labels upright or rotate the group along the curve. **Face backwards** turns it against the original path direction. Clear **Show path in playback** to use an invisible guide.
5. Build the two steps. Select the second step and click **Preview**. To pause partway, duplicate the first step, select the moving object in the copy and set **Layers → On path**. Give the copy a hold time.

Reshape the original guide to update the motion. Deleting the guide removes the path link. You can also use chat to ask “Move the selected marker along the selected path in two seconds”, then “Reverse the motion” or “Hide the guide”.

## Rotate a drawing in Figure steps

Open [3D turntable](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/turntable.cfpack) and choose **File → Figure steps**. Drag the playback slider. The large ribbon turns through 360° as the foreground switches between five saved models. The smaller drawings keep their starting view. These paths are illustrative.

<p align="center"><img src="images/turntable.png" width="1040" alt="Five model references beside a rotating ribbon. The caption shows model 4 at 237 degrees. The controls set the turn, tilt, roll, playback, speed and framing."></p>

1. Select an editable [3D drawing](illustration.md#turn-a-structure-into-a-protein-icon) and optionally a plain text box. Right-click and choose **3D turntable**. For an existing step, use **Step → 3D turntable**. Choose **Edit 3D turntable** to change it later.
2. Choose **Turn**, **Tilt** or **Roll**, then enter signed angles in degrees. Combine axes for an oblique view. **Fixed distance** keeps the same camera scale. **Fit each angle** fills the available space at every angle and can make the drawing appear to change size.
3. Set **Frames** and **Seconds**. For a full rotation, try 120 frames over six seconds. **Loop** leaves the last increment for the return to the start. **Play once** includes both endpoints. **Back and forth** reverses at the far end. These choices describe the frames within a step. Repeating the exported movie is a separate playback setting.
4. To change only the foreground, choose **Play models** and enter a **Model order** such as `1, 5, 3`. To rotate as well, choose **Turn** after setting the model order. **Camera only** keeps the current model. Cellfolio switches between saved drawings without interpolating shapes. Smoothing affects only the angles.
5. Check **Drawings** and **Follow with a caption**. Up to eight drawings and eight plain text boxes can follow the same sequence. A caption such as `Model {model} · {yaw}°` shows the foreground number and the turn from the saved view. Other fields are `{pitch}`, `{roll}`, `{index}`, `{total}` and `{label}`. Plain text without fields becomes a model or angle readout during playback.
6. Click **Preview**, then **Apply steps**. A single turntable step can be exported as a movie or animated image. A static export of the step shows its last view. **Stop 3D playback** keeps the drawings and original text boxes.

All drawings must contain the requested models. A fixed picture or a drawing with individual path overrides cannot be reprojected. Keep an editable copy before changing individual paths. If a step also plays an image stack, give both sequences the same frame count and separate captions.

**In chat**, select the artwork and ask “Spin this protein through 360 degrees in 6 seconds” or “Play models 1, 5, 3”. Try “Reverse the turn”, “Tilt by 60 degrees instead” or “Use 36 frames”. Review the step before applying it. [MCP examples](mcp.md#animate-a-saved-3d-drawing)

## Play a stack and a graph together

Open [Follow moving signals](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/follow-motion.cfpack) in Cellfolio. Choose **File → Figure steps → Play**. The frame, time label and vertical lines move together. The example uses simulated measurements every 0.5 seconds, played at six frames per second.

<p align="center"><img src="images/play-in-figure.png" width="1040" alt="Play in figure displays frame 31 at 15 seconds with linked markers on the two position graphs"></p>

1. Choose **Images → Image Lab**, open a stack and keep its source. Use **Playback → Play in figure**, or right-click an editable stack already on the page and choose **Play in figure**.
2. Select time, depth or channels. Set **From**, **To** and **Every**. For 45 time points, 1 to 45 with an interval of 2 uses 23 images. The frame rate changes how fast they play. It leaves the original acquisition interval unchanged.
3. In **Follow a graph**, select a graph with a numeric X axis. **Recorded position** uses calibrated coordinates when available. Check the units. To plot seconds against minutes, multiply seconds by 0.0166666667. **Plane number** uses the one-based source number. **Across the plot** sweeps the axis uniformly, independent of the measurements.
4. Choose a moving line, a progressive reveal or both. Under **Live caption**, check up to eight text boxes. If you have selected multiple text boxes, Cellfolio initially checks only those with placeholders. A checked plain text box shows the current label. For a custom label use placeholders such as `Time {value} {unit}` or `Slice {index}`.
5. Check the preview and add the step. In **Figure steps**, choose **Edit playback** to revise it. A single step with an image sequence can be exported as a movie. Static step pages and slides show its final image. A regular still export uses the original poster.

For a timestamp directly on the image, turn on **Show label on image**. Under **Range and labels**, choose **Solid label background** and a color if the image gets too bright or dark for the timestamp. This affects the preview and export. The original measurements stay unchanged.

To show two stacks together, open **Other stacks** and choose matching planes with the same coordinates and units. For a shorter excerpt of the same recording, use **Range and labels** to trim a single step. When a channel sequence ends in a merged image, that composite has no channel number for a numeric marker.

The project stores a rendered preview of each plane alongside the retained source. Editing the source updates playback and linked measurements. **Remove stored frames** discards playback for that image across all steps. Export the original data for measurements.

### Revise playback in chat

Try these messages in order with **Follow moving signals** open.

1. “Play this image with both graphs at 5 fps.”
2. “Reverse it and show only frames 5 to 30.”
3. “Use a blue marker and reveal the graph.”
4. “Show the second graph only.”

Drag the slider in chat to check a frame. Choose **Review playback** to adjust the timing or select other layers. **Update step** saves the edit. **Cancel** returns to the proposal. Each proposal runs on this device. If the image plays in more than one step, specify the step number. The range counts sampled frames from one, before reversing them.

## Export the result

Choose **Export** inside Figure steps. The export uses the current preview. To keep the steps in the editable project as well, choose **Apply steps**.

| Output | What it contains |
| --- | --- |
| MP4 | Silent H.264 video. Choose **Smaller file**, **Standard** or **High detail**. Set looping in the player. |
| GIF | A looping or single-play animation with a shared palette of up to 256 colors. |
| Animated PNG or WebP | Full-color motion with optional transparency. Some viewers show only the first frame. |
| PDF | A page for each completed step. |
| PPTX | One slide per completed step. Compatible full graphs can stay editable. Partly drawn graphs become pictures. |
| ZIP | A PNG and an SVG for each step, plus artwork credits. |

### Frame a video

Select **MP4 video**. Choose **Match artboard** for the shape of the page, or set a 16∶9, 4∶3, square or portrait frame. **Fit all** adds margins in the page color and keeps the entire figure visible. **Fill and crop** trims the edges. Slide the image toward the left, right, top or bottom. Press **Play** to check every label and graph in the preview. Changing the video frame leaves the editable page intact.

<p align="center"><img src="images/video-frame.png" width="1040" alt="The cell and its molecular details fit into a widescreen video frame. The right panel shows placement, resolution, speed and quality."></p>

Cellfolio encodes animations locally. Each static hold uses a single frame. A long pause adds time without repeating an image. Set **Frames/s** to control how often the picture changes during transitions. A turntable or image sequence keeps its own frames and timing. For fine labels and graphs in video, try **High detail** at 24 frames/s. MP4 uses an opaque background. When a dimension is odd, Cellfolio repeats the last row or column of pixels to make it even.

Video supports up to 600 frames and 300 million pixels across the frames. Animated image files support up to 300 frames and 90 million pixels. Shorten transitions or lower the frame rate to reduce the frame count. A smaller width also reduces the number of pixels.

**Before sharing**, review the actual file. A cropped graph or partially drawn line can still contain the full data or vector geometry. To share only the visible pixels, export a raster image or animation and check every frame.
