[Cellfolio](../README.md) · [Get the app](install.md) · [User guide](guide.md) · [Assistant](mcp.md)

# Editable workbooks

These nine figures cover 299 data methods, 437 image operations and 104 layer effects. Each uses simulated data. Open **Home → Templates** and choose **Data & graphs** or **Image Lab**. Search by method, or choose **Browse methods** on a workbook. You can also download a `.cfpack` below and choose **Home → Open file**. Save a `.cellfolio` copy to keep changes. [See previews of all nine workbooks](gallery.md#data-and-graphs). Use **Artboards** to change pages, or **Present figure** to follow the links from Contents.

For a short example that combines both collections, [measure simulated spots and plot their areas in one conversation](one-chat.md).

## Data and graphs

<p align="center"><img src="images/graph-examples.png" width="930" alt="The Choosing a graph workbook opens with a linked raincloud plot and a list of nine graph families."></p>

| Download | Examples | Pages | What to explore |
| --- | ---: | ---: | --- |
| [Choosing a graph](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/workbooks/choosing-a-graph.cfpack) | 89 | 49 | Paired values, distributions, maps, intervals, flows and 3D views |
| [Planning and preparing data](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/workbooks/planning-and-data.cfpack) | 58 | 31 | Study size, simulation, reshaping and summaries |
| [Comparing groups](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/workbooks/group-comparisons.cfpack) | 55 | 30 | Differences, contrasts, counts and pooled estimates |
| [Models and outcomes](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/workbooks/models-and-outcomes.cfpack) | 55 | 30 | Regression, survival, agreement and model performance |
| [Patterns and time series](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/workbooks/patterns-and-series.cfpack) | 42 | 24 | Signals, clusters, predictions and dimension reduction |

**Change a value.** In *Choosing a graph*, double-click the raincloud plot on page 1. Set the first value under Reference to 17 and apply the change. The plot in Distributions updates from the same worksheet. Choose **Undo** to restore both copies. Each other method uses a separate worksheet.

**Try it in chat.** Each entry includes a shortcut. Start a blank figure and type `/plot data:raincloud` to open a graph or `/stats data:paired` to find the paired t test. If your project already has data, choose a worksheet in chat and check the variables in the editor.

**Read the results.** Each example shows one graph or table. Double-click it to inspect the settings and see the other outputs. The row counts and notes on the page describe the original example and are ordinary text. The alluvial example shortens the middle group label to Mid. Check the design, unit of observation, assumptions and missing values before running an analysis on your own data.

## Images and layers

<p align="center"><img src="images/effect-examples.png" width="930" alt="Eight light and relief effects in the Layer effects workbook show the input and an adjustable parameter."></p>

| Download | Examples | Pages | What to explore |
| --- | ---: | ---: | --- |
| [Light and color](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/workbooks/light-and-color.cfpack) | 123 | 15 | Channels, contrast, restoration, filters and pixel calculations |
| [Geometry and measurements](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/workbooks/geometry-and-measurements.cfpack) | 136 | 15 | Regions, overlays, measurements and line scans |
| [Labels and trajectories](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/workbooks/labels-and-trajectories.cfpack) | 178 | 18 | Segmentation, stacks, alignment and tracking |
| [Layer effects](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/workbooks/layer-effects.cfpack) | 104 | 12 | Grading, optics, texture, shadows and relief |

**Edit annotations.** Turn to page 8 of *Geometry and measurements*. Open **Edit annotations** and edit the last step. Pick a field, change its label position, then try **Move** and drag the outline across the image. [See the annotation controls](guide.md#edit-image-annotations).

**Measure several regions.** On page 10 of *Geometry and measurements*, open **Manage saved regions** and choose **Show names**. In **Measure a region series**, pick region 2 and then region 1. Choose **Displayed plane** and **One row per plane** to compare their measurements side by side. [Follow the same regions through a stack](guide.md#image-lab) to see the effect of changing position.

**Build a calculated column.** On page 10, open **Calculate a results column**. Choose **Results → Measurements** to see how each mean differs from the overall average. In **Steps**, edit the calculation and choose **Running mean** to see how the average changes as each row enters. [Try the full workflow](guide.md#image-lab).

**Follow a moving signal.** On page 14 of *Geometry and measurements*, double-click the kymograph image. Open **Steps**, edit the last step and open the line scan. Move an anchor, preview the map and update the step. Choose **Place copy** to keep both versions.

**Edit a layer.** On page 12 of *Layer effects*, double-click the cells next to **Long shadow**. Choose **Layers** and change the length or direction. Choose **Apply layers**. Keep the source if you want to edit the settings later.

The small images are previews. Opening one in Image Lab rebuilds the example from the simulated source and its saved steps. A crop or a narrow strip can contain very few pixels. For a print figure, check the resolution after placing the full result.

You can also find each example in **Image Lab → Examples**. In the assistant, type “Analyze particles” and choose **Sample** to see a count on simulated data. Adding the sample leaves a selected image unchanged.
