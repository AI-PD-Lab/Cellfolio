[Cellfolio](../README.md) · [Get the app](install.md) · [Assistant](mcp.md) · [More examples](gallery.md)

# From an image to a figure in one chat

For an example with a pasted table, try [plotting accuracy and loss](ml.md#plot-accuracy-and-loss-in-one-chat).

In chat, type `/example Measuring simulated spots` and choose **Open copy**. You can also [download the editable figure](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/measuring-simulated-spots.cfpack) and open the `.cfpack` with **Home → Open file**. The image contains 30 simulated spots. Its analysis measures the area of each connected object in the mask. The histogram reads those measurements from a linked worksheet.

<p align="center"><img src="images/one-chat.png" width="1040" alt="The assistant checks the layout of a four-step diagram above the binary mask and a histogram of the areas of 30 simulated spots."></p>

## Present the result

On the open figure, ask **“Reveal this figure in steps”**. Use **Review steps** to check which labels belong to each stage. Adjust the hold time, preview the sequence and choose **Apply steps**. You can [export pages, slides or a short animation](steps.md#export-the-result) directly from the step editor.

## Change the threshold

Double-click the black and white image. Under **Steps**, edit **Make Binary**. Change **Method** to **Li**, apply the step and choose **Update image**. The first area in **Measurements** changes from about 26.09 to 41.04 µm². Both masks contain 30 objects, but the object boundaries and the bars change. **Undo** restores the mask, the worksheet and the graph together.

Each version uses eight equal-width bins between its own smallest and largest observations. To compare the histograms on a fixed scale, enter the same first and last bin edges in both and check that all the areas fall inside that interval.

## Try a shorter version in chat

On a blank page, ask **“Analyze particles”** and choose **Preview sample here**. Ask **“Plot a histogram of Area with 8 bins”** and then **“Make the bars teal and title the graph ‘Area of simulated particles’”**. Review the 30 rows, then choose **Insert image + graph**. You can [try another bin count or summarize the measurements](mcp.md#plot-measurements-from-a-preview) before placing anything. **Undo** removes the image, its worksheet and the graph together.

## Make it yourself

Create a blank 1200 × 790 px figure. In **Artboards**, set **Print · mm** to 124. Open **Assistant** and leave Cellfolio selected. Send the quoted requests one at a time. For a proposed layer edit, compare both previews and choose **Apply edits**. A skill applies to a single message.

### Measure the spots

1. Ask **“Analyze particles”** and choose **Sample**. Image Lab opens with the two steps already applied. **Make Binary** creates a mask. **Analyze Particles** measures the objects in it.
2. Open **Results** and select **Measurements**. Choose **Data & graphs**, leave both the image and the live worksheet selected, then choose **Continue**.
3. Check that the worksheet contains 30 rows. The image and measurements are already in the figure. Choose **Cancel** to close the data editor without adding its suggested graph.
4. Keep the image selected and ask **“Resize to 320 px wide and move to (81, 433)”**.

### Plot the areas

1. Ask **“Plot a histogram”**. Choose **Measurements** in chat and open **Histogram with shared bins**.
2. Under **Input columns**, choose **Clear** and check only **Area**. Set **Bins** to 8. The area uses the image calibration of 0.35 µm per pixel in both directions. The three intensity columns describe values in the binary mask.
3. In **Style**, set the title to *Area distribution*, the X title to *Area (µm²)* and the Y title to *Number of spots*. The example uses the Meadow palette, type size 22 and title size 27.
4. Choose **Add graph**. With the new graph selected, ask **“Resize to 656 px wide and move to (460, 348)”**.

To do this part entirely in chat, ask **“Plot a histogram of Area on sheet Measurements with 8 bins”**. When the graph appears, ask **“Set the title to ‘Area distribution’ and label the X axis ‘Area (µm²)’”**. Click the preview to enlarge it. **Insert graph** adds the graph and keeps the link to the measurements. Select it and ask **“Make the first series teal”**. **Update graph** preserves its position, while **Insert copy** adds a second graph linked to the same observations.

### Add a diagram and labels

1. Ask **“Build Image input → Segmentation mask → Data table → Histogram”**. This uses the same skill as **Skills → Build a figure**.
2. Follow up with **“Use the teal palette”**, **“Rename the third step to Spot area”** and **“Change the title to ‘Measuring simulated spots’”**.
3. Choose **Review draft → Insert in this figure**. While the group is selected, ask **“Resize to 856 px wide and move to (172, 2)”**. Click the blank page to clear the selection.
4. Send `Add a label "Binary mask" 320 x 38 at (81, 378)` and then `Add a label "0.35 µm per pixel" 320 x 38 at (81, 688)`. The captions are plain text. Update the calibration caption if you replace or recalibrate the source.
5. Clear the selection and ask **“Move the title down 52 px”**. Check that the preview moves just the heading.
6. Click the blank page and ask **“Check the layout”**. The report identifies the sample and its processing steps. Save a copy as a `.cellfolio` file to keep the simulated input, both steps, the measurements and the graph editable.
