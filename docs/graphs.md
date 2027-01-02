[Cellfolio](../README.md) / [Working in Cellfolio](guide.md) / [Data catalog](reference/data.md)

# From measurements to matched panels

Open **Graphs → Data & graphs** to work on a worksheet and its linked plots. All calculations, graph rendering and export run in the full desktop app.

[Edit the example](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/paired-tasks.cfpack) · [Compare graphs](#compare-graphs) · [Choose variables](#choose-variables) · [Plan comparisons](#plan-comparisons) · [Compare candidate curves](#compare-candidate-curves) · [Refit curves](#refit-curves-and-inspect-uncertainty) · [Arrange results](#arrange-results) · [Study time to an event](#study-time-to-an-event) · [Align graphs](#align-graphs) · [MCP](mcp.md#match-graphs-and-check-their-data)

<p align="center"><img src="images/paired-tasks.png" width="1030" alt="Three paired plots with a shared vertical range. Each panel includes a linked sample size and a confidence interval."></p>

## Try a worksheet edit

Open the [three-task project](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/paired-tasks.cfpack) from Home. This example uses simulated site scores. Each panel represents a separate task.

1. Open **Data & graphs** and choose the **Shape scores** worksheet. Change the first Adapted score from 74 to 100. Apply the edit.
2. Check the first panel. Its mean paired change increases from 5.1 to 7.3 percentage points. The underlying comparison uses Adapted minus Baseline. The other panels keep their own scores.
3. Inspect the Y axes. All three now cover the new observation. Undo to restore the previous worksheet and plot ranges.
4. Open **Shape pairs** to see how the original columns were stacked into one row per site and model. **Shape difference** supplies the estimate and limits. **Shape summary** supplies the count. Calculated sheets retain their method and source.
5. Double-click a graph to change its style. Keep a linked graph in the project if you expand another copy into individual drawing layers.

Each task uses the paired differences across sites. The confidence interval uses a Student t critical value with one fewer degree of freedom than the number of complete sites. The three intervals are pointwise. The example makes no joint inference about the tasks.

## Compare graphs

Open **Graphs → Compare graphs**. Try the simulated signals, choose a saved worksheet, paste a table or open a workbook. The preview stays on your computer. Closing the window discards the proposed page.

1. Choose **Data** to see the column types, empty cells and observed ranges. Check the indicated rows for measurements mixed with text. Leave missing measurements blank. Numeric identifiers stay out of automatic suggestions.
2. Select the measurements under **Responses**. Set a numeric horizontal axis, a grouping column or both. The numbers next to the responses show their order. Clear the axis before using that column as a response. Select **Rows contain matched values** only if each row describes the same unit across columns.
3. Choose **Graphs**. Each card names its inputs and explains what it shows. Enlarge a preview to read its calculation notes. The suggestions use the column types and assignments. They do not test for significance.
4. Select up to six views. Use the arrows in **Panel order** to move a result. Open **Page layout** to set the number of columns, panel labels, frames, export areas and graph style. **Reveal in order** creates editable figure steps.
5. Choose **Add to page** on an empty page or **Add artboard** to preserve existing artwork. A single undo removes the placement and any worksheet imported with it. Double-click an inserted graph to edit the linked data or style.

<p align="center"><img src="images/compare-graphs.png" width="970" alt="Four views of 36 simulated observations, assigned to two responses and three groups"></p>

### Read the signal example

Open [Compare signal traces](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/signal-panels.cfpack) or find it in **Home → Templates**. The worksheet contains 12 time points for each of three groups. The values are simulated. Choose **File → Figure steps → Play** to reveal one view at a time.

| Panel | View | What it shows |
| --- | --- | --- |
| a | Grouped XY | Each color traces one group over time. When a group has several readings at the same time, this view shows the readings and their arithmetic mean. |
| b | Separate plots | Each group has its own panel with the same axis ranges. |
| c | Overlaid responses | The colors now distinguish the Signal and Intensity measurements. Use this view for responses with comparable units. |
| d | Raincloud | The observations, boxes and density profiles summarize the distribution of readings within each group across time. |

A grouped mean with standard deviation is available when every observed group and X combination has at least two measurements. Repeated readings need not be independent. Check the sampling design before making inferences or reporting uncertainty.

## Rebuild a figure from a workbook

Open a compressed data project in **Data & graphs → Import**. Choose **Rebuild figure** to see how its worksheets, calculations, graphs and layouts fit together. For a table on its own, keep the worksheet picker open. The project reader uses the embedded descriptors and values. It never runs file commands.

1. Choose a recorded layout or individual **Graphs**. Each entry identifies its inputs. Entries without data links stay unavailable. If every graph in a layout has a matching position, **Prefer saved positions** starts with that arrangement. Choose a grid to reflow the panels.
2. Check which columns represent raw observations and which contain summaries. Graphs can use adjacent replicates, stored error bars, grouped observations and time series. A saved curve stays fixed when the input values change. Use **Refit from measurements** to create a live fit when the graph supports it.
3. Choose **Recalculate** to run a supported method on the original observations. Review the input order, model assumptions and settings. Available choices depend on the recorded design. They include two-sided comparisons, one-way and two-way ANOVA, column normality tests, fixed-baseline trapezoid areas and time-to-event estimates.
4. Open **Check values** to compare recognized statistics with the stored numbers. The check uses full precision and a relative tolerance of 10⁻⁸. Agreement applies only to the fields shown. Review the test family, exclusions, sample sizes, intervals and measurement units separately.
5. Under **Saved results**, keep the settings and values as an independent worksheet. Use **Sheets** for any extra data. **Sources** previews the selections and import notes. Original equations remain plain text.
6. Choose a drawing style, adjust the layout and place the selection. A blank page can resize to the panels. Existing artwork stays on its own page. Double-click a linked graph to change how it draws the data.

### Recalculate a saved curve

Choose **Refit from measurements** under a graph to replace the saved trace with a live curve. The option appears when the workbook links the full set of observations to one recognized, independent least-squares model in the same order. Cellfolio keeps the original curve values in a separate worksheet. Under **Recalculate**, select the recorded analysis to create a new graph, a parameter table or both.

<p align="center"><img src="images/workbook-refits.png" width="930" alt="Option to refit a saved curve from its measurements in the original three-panel layout"></p>

Open **Check values** and inspect the change for each parameter and fit statistic. Some saved slopes use the opposite sign convention. For recognized four-parameter sigmoids, Cellfolio swaps the plateaus and reverses the sign of a negative slope for comparison. The table marks those changes as **converted**. Check any recorded warnings and the raw units.

<p align="center"><img src="images/workbook-refit-check.png" width="930" alt="Comparison of the saved and recalculated estimates, residual variation and degrees of freedom in two simulated series"></p>

These comparisons cover individual estimates, residual sums of squares, residual degrees of freedom, residual scale and R² where available. Start values, convergence rules and confidence intervals can differ. The reader recognizes a limited set of built-in equations. Weighted fits, shared or fixed parameters, custom starts, active range restrictions and automated outlier handling require manual review.

### Measure peak areas

Choose **Data & graphs → Measure peak areas**. Put increasing X values first, then up to 13 complete signal columns. Open **Measure on graph** in the setup panel. Select the signal to inspect. Drag across the graph in either direction, move either edge or type the endpoints. Hold Shift while dragging to snap to recorded readings. For a single peak, click its marker or row and choose **Use this interval**.

<p align="center"><img src="images/peak-areas.png" width="930" alt="The selected negative peak between times 3 and 6 contributes a signed area of −8. A smaller peak falls below the height cutoff."></p>

- Drag the dashed baseline to set a constant level. **Mean at edges** combines the first and last readings into one average per signal. The windows cannot overlap. A boundary between observations counts as one interpolated reading. **Column after X** uses the first measurement column as a varying baseline.
- Choose height in signal units, as a percentage of the signal range or as a percentage of the largest distance from the baseline. Width uses X units. The sample count includes only nonbaseline readings. Uncheck **Keep partial peaks at the edges** to remove regions that end away from the baseline.
- Two maxima on the same side of the baseline belong to one region until the curve touches or crosses it. Inspect the entries marked **No** to see what the thresholds excluded. The summary distinguishes the signed sum, the sum of magnitudes for kept peaks and the sum of magnitudes across the whole interval. In the example the kept areas are 6, −8 and 5, so the signed sum is 3 and their magnitudes add to 19. Including the excluded peak gives 20.
- Choose **Apply settings**, then **Arrange results** to place a combined graph, individual traces, area totals, region boundaries and settings on one page. Select a linked chart or table in the figure and ask chat to “Show peak areas”. Try “Use X from 3 to 6” or “Keep peaks above the baseline”. Review the page before placing it.

**From a workbook** choose **Rebuild figure → Analyses**. Cellfolio can recover fixed and edge-mean baselines, percentage-of-range cutoffs, minimum sample counts and peak direction for supported XY measurements. **Check values** pairs saved results with the original column identifiers and compares disjoint regions in X order when counts agree. For more than eight matched peaks it shows the largest relative difference for each field. A fixed baseline with unfamiliar filters can still yield whole-curve totals. Partial source selections, ambiguous links and unsupported peak settings need manual review.

### Recalculate a saved survival curve

Choose **Recalculate from events** to rebuild a survival plot from its original time and status columns. The option appears for complete, linked event tables with a saved survival step curve, identifiable status codes and no plotted error bars. Cellfolio retains the original event codes in the input sheet and creates a linked **Events** sheet with 1 for an event and 0 for censoring. It preserves the group order and displays recorded percentages on a probability axis.

<p align="center"><img src="images/workbook-events.png" width="920" alt="A two-group workbook graph with censor marks and a risk table recalculated from the original observations"></p>

Open **Check values** before placing the graph. Look for each group’s event count, censored count, reported median and saved survival values within follow-up. For up to 12 readings per group you see each comparison. Longer series show the largest relative change and how many values were checked. The log-rank and Gehan–Breslow comparisons use the unadjusted p values. Recheck the design if exclusions, group order, time units or censoring have changed.

<p align="center"><img src="images/workbook-event-check.png" width="920" alt="Inspection of calculated and saved group tests, counts, medians and survival values"></p>

### Check the original drawing

Where the workbook stores a recognized drawing, **Original graph** can recover graph and axis titles. You can also apply approximate label sizes and the closest plot proportions. **Legend names in order** assigns names by position only when the counts match. Check the names against the data, especially after reordering series.

**Fit to data** keeps all values in view. **Saved if all values fit** uses recognized linear limits and tick intervals on axes where the data fit. **Fixed saved limits** can hide values. Check the warning and review the plot before placing it. An entirely disjoint range falls back to automatic limits. Broken or unsupported drawings leave the embedded tables available. Colors, annotations, exact font styling and non-linear axes may need manual work.

<p align="center"><img src="images/workbook-drawing.png" width="930" alt="Recovered titles and saved axis ranges on one large and two small graphs with simulated values"></p>

[Try the three-panel layout](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/recovered-panels.cfpack). Reopen **Layout → Assemble figure** to [move and resize the panels](guide.md#assemble-a-figure). The example uses simulated measurements.

<p align="center"><img src="images/rebuild-project.png" width="930" alt="Three panels recovered from simulated data. The first includes a saved reference curve, means and individual observations."></p>

[Open this editable example](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/rebuilt-signals.cfpack). Change the value for a replicate under **Signal over time**. The first panel redraws the observations and their summaries while the green dashed reference stays fixed. The workbook contains simulated values.

<p align="center"><img src="images/check-values.png" width="930" alt="Saved and recalculated values for an independent comparison and an area calculation, with input order and method notes."></p>

## Plot grouped measurements and error bars

Use **Data & graphs → XY replicates** for several series on a shared X axis. Put X first and keep each group’s columns together. For six Y columns containing two groups of three observations, set **Columns per group** to **3**. Choose the summary and turn on **Show individual observations** to see how much each point varies. Blank groups break the line. When only one observation is available, the point has no estimated error bar.

<p align="center"><img src="images/grouped-series.png" width="930" alt="Two series each use three replicate columns, with individual observations and standard deviations at every minute."></p>

If the worksheet already contains summaries, choose **Columns after X** to match the saved values. For example, **Mean, SD, N** reads groups of three columns. N appears in the results table. **Mean, plus, minus** expects nonnegative distances from the mean. **Mean, low, high** expects endpoints. Enter CV as a percentage. Check the original units before comparing intervals.

To change the data layout, choose **Prepare → Reshape or combine columns**. Group adjacent replicates by row label to get one row per observation, or stack event columns by time. Each new row keeps the source row number. Use **0** for a censored observation and **1** for an event. A replicate position alone does not establish a matched study design.

## Choose variables

Search the worksheet by header. Review the data type, examples and missing counts before assigning columns. A numeric subject ID still identifies a subject. Assign it to the correct role. Double-check measurements imported as text, decimal separators and exclusion marks.

<p align="center"><img src="images/variable-picker.png" width="900" alt="Variable selection with column names, data types, samples and assigned roles"></p>

**Category order** changes a graph or analysis without sorting the source rows. Drag a level, use the arrows or reset to **First seen**. The first level may determine a control or the sign of a difference. Review the order after changing the source.

| What to show | Choose | Assign in order |
| --- | --- | --- |
| Observations beside a distribution or summary | Grouped distributions | Category, response, optional series |
| The same units at several visits | Paired profiles by subject | Visit, response, subject ID, optional series |
| A continuous measurement on each point | Strip plot by continuous color | Category, response, color variable |
| Paired observations stored in separate columns | Make data long | Identifier columns first, followed by measurements |

<p align="center"><img src="images/grouped-distributions.png" width="900" alt="Two groups of observations shown by visit with half violins and summary boxes"></p>

In a paired plot, a path follows one subject within one series. When a visit is missing, choose whether to leave a gap, connect observed visits, restrict to complete subjects or require every visit. A connecting line does not add a measurement. Repeated entries for one visit require an explicit choice to average them, use their median or correct the source.

Use **Style** to adjust the lines between paired measurements, the symbols, the whisker direction and the intervals. You can show a confidence band as a ribbon, filled region, bounds or spaced bars. Changing the display keeps the underlying limits. State what the summary and interval represent in your figure legend.

## Plan comparisons

Choose the analysis that represents the design. In supported models open **Choose comparisons**. Check the group names and the sign of each coefficient.

<p align="center"><img src="images/planned-comparisons.png" width="900" alt="A comparison plan with named terms and coefficients for a factorial design"></p>

For a difference, assign +1 to the mean of interest and −1 to the reference mean. For a difference of two changes, use **Change vs change**. A change in A minus the corresponding change in B has these coefficients.

| Cell | A at baseline | A at follow-up | B at baseline | B at follow-up |
| --- | ---: | ---: | ---: | ---: |
| Weight | −1 | +1 | +1 | −1 |

A plan holds up to 60 named contrasts. Each uses 2–32 distinct cells with nonzero weights summing to zero. Plans refer to level names. If a level disappears, review the plan before computing again. For a longitudinal slope comparison, coefficients weight slopes.

Choose the comparison family before interpreting any results. Pointwise intervals and adjusted p values have different coverage. For joint procedures, check which comparisons share a correction. The available interval methods depend on the fitted model. The simulated maximum statistic uses the supplied seed and draw count. Record both. The Šidák setting assumes independence. Tukey–Kramer requires a complete set of pairwise comparisons of independent means with a common error estimate. See the [NIST discussion of pairwise comparisons](https://www.itl.nist.gov/div898/handbook/prc/section4/prc471.htm) and [general linear hypotheses](https://cran.r-project.org/web/packages/multcomp/vignettes/generalsiminf.pdf).

## Fit independent curves

Open **Data & graphs → Analyze → Fit independent curves**. Choose the shared X column first, then the response columns in order. With three replicate columns per curve, select X, A1, A2, A3, B1, B2, B3 and choose **3 per curve**. Cellfolio fits each series with its own parameters, residual variance and degrees of freedom.

<p align="center"><img src="images/series-fits.png" width="930" alt="Two signals with three columns per curve and controls for fitting to row means and displaying error bars"></p>

Use **Fit to** to set the observation unit. **Individual values** treats each complete pair as independent. **Mean of each row** gives one observation to each nonempty row of a series. **Mean at each X** pools all values at the same X before fitting. Check the study design before treating technical replicates as independent. **Show observations** and **Summary** control the drawing only.

Open **Results** to check the original rows and replicate positions in **Fit inputs**. For additional diagnostic plots, choose a curve in **Diagnostic curve**. Open the **Models and outcomes** workbook and search the methods for *Fit independent curves* to try a simulated example.

## Compare candidate curves

Open **Analyze → Compare candidate curves** and load the example. Choose two to ten equations for the same response. To evaluate prediction on new X values, choose **Shuffle unique X** so identical X values stay in the same fold. Decide on comparisons, constraints and validation before looking at the ranking.

- **Pairwise comparisons** can compare the first candidate with each other model or compare all pairs. **Nested curve tests** reports the statistic, p value and Holm-adjusted p value. Open **Results → Curve test details** to inspect the restriction, degrees of freedom and any reason for skipping a test.
- **Fit diagnostics** adds residual plots and influence estimates. Choose a **Model to check** to keep one specific candidate under review. The automatic choice requires a unique leader. Diagnostics after selection are exploratory.
- **Residual coordinates** preserves the original one-based data row even when earlier measurements are missing. Compare the scale–location graph against **Residuals by fit** to look for changes in spread.

<p align="center"><img src="images/curve-diagnostics.png" width="930" alt="Normal quantile plot for the exponential candidate with the model and diagnostic settings visible"></p>

The example compares a line, a quadratic and an exponential decay. Setting the quadratic coefficient to zero gives the line. The exponential cannot be compared to either polynomial by that restriction. The two skipped tests still count toward the Holm adjustment, with p set to one for adjustment only. **Pairwise model support** compares scores within each pair for AIC, AICc and BIC. Its relative weights depend on the pair and criterion.

An extra sum of squares F test estimates residual variance from the larger model. With known independent measurement SDs and absolute uncertainty enabled, Cellfolio compares the change in weighted sum of squares to a chi-squared distribution. Nonlinear reference distributions are approximate. Check independence, measurement errors, identifiable parameters and convergence before reporting a test. [Try the same comparison through MCP](mcp.md#compare-candidate-curves).

## Leave one out

One time point can change the slope of a curve or the rate of a decay. [Open this example](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/leave-one-out.cfpack) to see how much the result depends on each of 11 simulated time points. There are two readings at every time.

1. Double-click panel **a** and choose **Setup → Edit omissions**. For a new least-squares fit, choose **Leave one out**.
2. Select the unit to leave out. **Reading** removes one fitted observation per refit. **Row** keeps paired responses together. **X value** leaves out every reading at the same X across responses. Keep dependent observations together. If the fit uses averages, each fitted mean counts once.
3. Choose **Preview refits**. Sort by influence or prediction error. Select a case to compare the original curve with the refit. Choose **Estimates** for exact coefficient changes or **All cases** to check convergence.
4. Choose **Apply checks**. Use **Arrange results → Leave one out** to add the four linked views together. Editing an observation recalculates the panels. The comparison leaves all source values in place.

<p align="center"><img src="images/leave-one-out.png" width="1000" alt="The same simulated signal fitted with all readings and after omitting both observations at zero minutes"></p>

- **a** In the example, the solid curve uses all 22 measurements. The dashed curve leaves out both measurements at time zero. Picking a case fixes its number. **Largest shift** instead chooses the most influential case after each worksheet change.
- **b** Influence measures how much the predictions change at all original X values. A high value warrants checking the observations and the model. It does not justify discarding the measurements.
- **c** The estimated decay rate falls from 0.714 to 0.482 per minute without the first time point. The change is the refitted value minus the original.
- **d** Every point is an observed value minus its prediction from the remaining data. Omitting either endpoint puts that time outside the remaining range. Here four predictions require extrapolation.

The check fits the same equation from scratch for every omission. For independent series it uses the selected curve. For candidate comparisons it checks a single chosen model. If the same data determined that choice or the starting values, treat the results as exploratory. The approximate influence table under **Fit diagnostics** uses the local slope of a nonlinear model and can give different results.

## Check model stability

Open [Model stability](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/model-stability.cfpack) from **Home → Open file**. Four equations describe the same 24 simulated readings. The exponential fit has the largest AICc weight on the original data. It ranks first in 456 of 1,000 resamples. A straight line leads in 344. A high weight for one dataset can coexist with frequent changes in the ranking.

1. Double-click panel **b** and open **Setup → Edit bootstrap**. On a new comparison, choose **Bootstrap refits → All candidate models**. Choose AICc, AIC or BIC for the ranking.
2. Select **Observations** to draw whole rows or **Within X** to preserve the replicate count at each X. Keep **Observations** for this example. Select **Preview refits**.
3. Look at **First place** and **Weights**. Every candidate sees the same rows within a draw. Tied leaders share first place equally. **Weight** in the summary uses the original observations. **Mean weight** averages the new weights across complete draws.
4. Choose **Curve** to see how much the combined estimate moves. Choose **Errors** to check predictions on rows left out of each draw. Open **Fit status** before interpreting either graph.
5. Choose **Apply refits**. Use **Arrange results → Model stability** to place a linked set on a new artboard. Editing the measurement table updates the panels together.

<p align="center"><img src="images/model-stability.png" width="1000" alt="Four candidate models on 1,000 resamples with the percentage of first-place finishes and controls for the sampling design"></p>

For fixed X, **Residuals**, **Wild** and **Gaussian** generate new responses from a single reference curve. Choose it under **Simulate from**. These options answer a different question. They show how rankings change under the specified model and error assumptions. With absolute measurement SD, choose **Gaussian**. Out-of-bag errors require omitted observations, so they are available with **Observations** and **Within X** only.

**Reading the panels**

- **a** The central curve averages fitted responses with the original information weights. Each draw produces new coefficients and new weights. Pointwise limits use the two empirical percentiles at each X. Simultaneous limits use the maximum standardized deviation across 241 positions. Check the number of draws with a narrower X range. They extrapolate near the endpoints.
- **b** First-place frequency describes sensitivity to resampling these data. It cannot tell you the probability that a model is true or will win in another study. [Background on selection frequencies](https://pmc.ncbi.nlm.nih.gov/articles/PMC5482523/).
- **c** The weights sum to one within the chosen candidate set. Adding or removing an equation changes that set. A curve can carry substantial weight even when it rarely ranks first.
- **d** Each model starts from its training rows or the starting values you supplied. The error calculation uses only omitted rows. Cellfolio averages squared losses within each row, then averages over rows and takes the square root. **First per draw** uses the leading fit, averaging tied predictions. **Weighted mean** uses each draw’s own weights. Errors depend on independent rows and may be pessimistic because resamples include fewer distinct observations. [Background on out-of-bag prediction error](https://sites.stat.washington.edu/courses/stat527/s14/readings/EfronTibshirani_JASA_1997.pdf).

Cellfolio drops a whole comparison if any model fails, reaches a bound or loses an identifiable coefficient or finite score. Below 90% complete draws it withholds stability estimates and shows the failure counts. With enough complete draws, limits still describe empirical variation for this model set. Model selection and convergence failures can affect coverage. [Use the same settings through MCP](mcp.md#check-model-stability).

## Refit curves and inspect uncertainty

Open [Paired curve refits](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/paired-refits.cfpack) from **Home → Open file** or find the same project in **Home → Templates**. The two simulated signals share a starting value and a plateau. Their decay rates can differ. The worksheet pairs the measurements at each time point.

1. Double-click the first graph. Choose **Setup → Edit bootstrap**. For a new fit, choose **Bootstrap refits** after setting up the model. In a model comparison, choose the candidate to refit.
2. Choose a sampling method and a confidence level. Set a seed to repeat the same simulation. In the example, **Wild** and **Keep worksheet rows together** give both residuals on a row the same random sign.
3. Choose **Preview refits**. Check how many fits succeeded and how many reached a bound. **Distribution** shows one coefficient. **Joint plot** pairs two estimates from each refit. Select a different coefficient from **Histogram** or **Compare with** and preview again. **Intervals** shows the original estimates and the percentile limits.
4. Choose **Apply refits**. **Arrange results → Bootstrap uncertainty** places the available plots and a compact interval table on one page. The full **Bootstrap parameters** table includes the median, bias, bootstrap standard error and usable count. Turn on **Include a table of individual refits** to retain each draw and its status in the results.

<p align="center"><img src="images/curve-refits.png" width="1000" alt="Previewing simultaneous mean bands for two simulated decays with 800 paired refits"></p>

| Sampling method | What stays together | When to use it |
| --- | --- | --- |
| Residuals | X stays fixed. The fit pools centered, scaled residuals and draws replacements. | Errors are exchangeable after scaling. |
| Wild | X stays fixed. Each residual gets a random sign and a correction for leverage. | The residual spread varies with X. |
| Gaussian | X stays fixed. Each new observation uses its estimated or supplied error scale. | Independent Gaussian errors are appropriate. Use this method for known absolute measurement SD. |
| Observations | Each draw includes X, the response and its weight. | X is sampled along with Y. |
| Within X | Each X keeps its original replicate count. | Each X has at least two observations per curve. Paired replicates require complete rows. |

Choose **Keep worksheet rows together** only when each row represents an independent unit with related measurements across curves. This option is available for wild, observation and within-X sampling in a global fit. It does not account for dependence between successive rows. The example uses simulated pairs with independent errors between time points.

**Pointwise** limits describe the fitted mean at one X. **Simultaneous** uses the largest absolute deviation divided by its bootstrap standard error over all 241 displayed positions of every fitted curve. Both exclude noise in a future observation. A contrast uses the two readings from the same draw. Ratios require two positive readings. Parameter and contrast intervals are pointwise, without correction for model selection or multiple comparisons.

Cellfolio withholds limits when fewer than 90% of draws are usable or when the expected count in either tail is below one. Check each derived value separately. Constant results have no estimated interval. A small tail count, frequent failures or estimates at a bound call for caution. Review the model and sampling design before increasing the number of draws. [Set up the same refits through MCP](mcp.md#refit-curves-and-inspect-uncertainty).

## Arrange results

Open [Compare fitted curves](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/fit-results.cfpack) from **Home → Open file** or find the same example under **Home → Templates**. Its three artboards share one simulated time course. The first page compares predictions, the second checks an exponential fit and the third collects estimates and tests.

1. Open a graph or table in **Data & graphs** and choose **Arrange results** above the preview. The button appears when an analysis has at least two outputs.
2. Choose a starting set or clear the selection. Search the available plots and tables. Select up to twelve items and use the arrows to change their order.
3. Pick **Grid**, **Focus**, **Wide top**, **Row** or **Stack**. The first item receives the larger area in Focus or the top position in Wide top. Choose a style, letters and spacing on the right.
4. Use the sliders button beside a selected result to edit its title, graph shape or visible table range. A note below the preview identifies partial tables. Open **Results** in the analysis to inspect all values.
5. Choose **Place panels**. A page with existing artwork stays intact. The new page has linked layers you can edit individually or rearrange in **Panel studio**. Choose **Export areas** to save individual panel bounds or **Reveal in order** to make a presentation.

<p align="center"><img src="images/arrange-results.png" width="1000" alt="Selecting three plots and a nested model comparison table to place on the same page"></p>

<p align="center"><img src="images/result-focus.png" width="1000" alt="A fitted-versus-observed plot alongside three smaller residual panels with separate frames and controls"></p>

Changing the worksheet updates linked panels across artboards. Each graph keeps its own analysis settings, so changing one graph's equation leaves the others as they were. A uniquely named result follows changes in output order. If it disappears or becomes ambiguous, Cellfolio stops the update so you can review that panel. [Arrange results through MCP](mcp.md#arrange-results) or [review a layout in chat](mcp.md#review-a-result-page-in-chat).

## Study time to an event

Specify the time origin, units, censoring code, outcome and follow-up window. Use **Guide → Graphs and data → Plot survival and competing events** to open the corresponding method.

| Question | Method and checks |
| --- | --- |
| How does the event-free fraction change? | Kaplan–Meier. Code an event as 1 and right censoring as 0. Review the numbers at risk and selected reading times. For an ordered trend, specify the group order. |
| What is the probability of a particular first event? | Competing risks. Use a distinct positive code for each outcome and 0 for censoring. Inspect cumulative incidence, selected times and Gray’s comparison. |
| Which predictors are associated with the hazard? | Cox regression. Check factor references, terms, entry times, ties, residuals and proportional hazards diagnostics. |
| Does a predictor change during observation? | Cox regression with updated predictors. Supply the subject, start, stop, event at stop and current predictor values for each nonoverlapping interval. A shared boundary belongs to the interval ending there. |
| How do covariates relate to cumulative incidence? | Fine–Gray regression. Select one first-event code. Review censoring groups and check the support for the requested follow-up. |

<p align="center"><img src="images/event-profiles.png" width="900" alt="Predictor profiles and conditional curves for a time-to-event model"></p>

Enter named profiles with predictor values in their original units and exact category labels. The first profile serves as the reference. Choose times within the observed follow-up and inspect the estimates alongside their intervals. A fixed predictor profile represents those values through follow-up. Changing the profile creates a different conditional prediction. A cause-specific hazard ratio, a subdistribution hazard ratio and a cumulative probability require separate labels. See the [survival curve reference](https://stat.ethz.ch/R-manual/R-devel/library/survival/html/survfit.coxph.html), [proportional hazards diagnostics](https://stat.ethz.ch/R-manual/R-devel/library/survival/html/cox.zph.html) and [competing risks reference](https://cran.r-project.org/web/packages/cmprsk/cmprsk.pdf).

The numerical tests use synthetic examples. Separate checks cover tied and stratified Gray statistics, Fine–Gray estimates and their standard errors. Inspect the diagnostics for each dataset.

## Compare survival test weights

Open [Signal retention](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/signal-retention.cfpack). Forty simulated samples were monitored for up to 15 minutes. A step down marks a signal loss. A tick marks the end of observation for a sample that retained its signal. Change one entry in **Signal lost** from 1 to 0 to see how censoring affects all four panels.

<p align="center"><img src="images/gallery/signal-retention.png" width="850" alt="Simulated time courses for two buffers, cumulative log-rank scores, follow-up counts and five weighted comparisons"></p>

1. Choose a primary test under **Compare groups** before inspecting the curves. **Compare test weights** adds two standard choices or all five. **Weight sensitivity** lists the primary test first, with raw p values and Holm adjustments across the requested family. An unavailable test stays blank and counts conservatively in the adjustment.
2. Select **Show cumulative scores at event times**. At a given event time the expected count for each group is the pooled event count times its share of the risk set. An observation censored at that time still contributes to the risk set. Each step adds the test weight times observed minus expected events. Open **Scores at event times** to inspect the counts, weight and running variance. Use the plot descriptively. It supplies no interim stopping rule.
3. Choose **Survival comparisons** for a linked page. You can also select a linked survival graph and ask chat to “Compare survival test weights”, then “Use all five weights”, “Use Fleming–Harrington weights 0 and 1” and “Keep the curves and the score plot”. Review the page before placing it.

| Test | Weight at a pooled event time with n at risk and d events |
| --- | --- |
| Log-rank | 1 |
| Gehan–Breslow | n |
| Tarone–Ware | √n |
| Peto–Peto | Product of 1 − d / (n + 1) through this time |
| Fleming–Harrington | S^ρ × (1 − S)^γ with pooled survival S just before this time |

Larger ρ emphasizes earlier events and larger γ emphasizes later events. In the example the median signal retention times are 10 and 13 minutes. The primary log-rank test gives p = 0.259. Choosing the smallest p value after inspecting all five tests would change the interpretation.

## Compare displacement vectors

Open [Motion fields](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/motion-fields.cfpack). Both simulated fields use the same positions. Change **Turn X** in the center row to 0.6. A rightward arrow replaces the dot in the rotation panel. The radial field stays the same.

1. For a new field, choose **Data & graphs → Vector field**. Assign the position columns **X** and **Y**, followed by **dX** and **dY**. The last two columns give changes from the position. For instance, a change of (3, 4) from (1, 2) ends at (4, 6) and has length 5.
2. Open **Style → Vectors**. Place the starting point, center or tip at each measurement. **Equal** makes nonzero arrows the same length. **Square root** and **log(1 + length)** compress the displayed range. Length multipliers apply after this choice.
3. Set **Color by** to **Direction**, **Length**, **ΔX** or **ΔY**. Direction starts at +X and increases toward +Y. A dot at rest has no angle. For length and component colors, **Scale limit** sets the positive end. Components use the opposite negative limit. Values beyond either end use the nearest endpoint color. Panels within one faceted plot share the limit.
4. Choose **Proportional** and equal axis units for a length reference. Enter a positive length in data units. For the (3, 4) example, the arrow is five times the length of a one-unit reference even if you change the multiplier. Clear the field to remove the reference.
5. Turn on **Show values** to label arrows with their measured length, direction or either component. The worksheet and result table always retain the measurements. If a previously saved graph contains only endpoints, refresh it from the worksheet to recover the original components.

![Direction colors and centered arrows in the graph editor](images/vector-direction.png)

To reshape one arrow, choose a width profile such as **Arrow** or **Spindle**, add the graph, then choose **Layers → Individual marks**. Keep the hidden linked graph if you plan to change the data. Open a released stroke in **Curve Studio** to move its width handles. Cropped arrows and marks combined in compact mode retain their visible outlines. Released strokes are independent of later worksheet changes.

In chat, select the plot and try “Color the arrows by direction and normalize the arrows” or “Use a spindle for each vector”. For MCP, search for `vector` in `chart_guide`. Apply settings through `edit_figure` with `chartStyle`. To keep the graph and separate its marks, use `releaseChart` with `detail` set to `separate` and `keepSource` set to `true`.

## Analyze angles

A line at 179° and one at 1° can point along nearly the same axis. In [Directions and axes](https://github.com/AI-PD-Lab/Cellfolio/raw/refs/heads/main/docs/downloads/directions-and-axes.cfpack), opposite headings largely cancel in the left plot. The right plot treats them as equivalent. Both panels use the same 48 simulated readings and the same outer count.

![Movement and orientation from the same simulated headings](images/directions-and-axes.png)

Choose **Data & graphs → Analyze → Circular statistics**. Set **Measurements** before assigning columns.

| Measurements | Columns | Observation |
| --- | --- | --- |
| Angles | One per group | Each nonblank angle in the column |
| Displacement | dX, dY | Each nonzero vector, with equal weight regardless of length |
| Start and end positions | Start X, start Y, end X, end Y | The displacement between each complete pair |
| Paired angles | Start, end | The end angle minus the start, wrapped to one period |

Choose **Directions** for headings or **Axes** for undirected orientations. For angle inputs, specify degrees or radians. **Positive angles** sets the frame for the display and for headings computed from coordinates. Use positive X toward positive Y, or north toward east with Y increasing northward. Results are in degrees. Rotation and clockwise order in **Style** change only the display.

**Read the plot.** Sector area represents frequency by default. Choose radius or hide the sectors in **Style → Distribution**. Individual ticks appear for up to 2,000 readings. On an axial plot each observation appears at both ends of a diameter and counts once. The mean arrow has length R times the radius, where R is the length of the average unit vector. Choose **Full radius** if you only need its direction. With a zero resultant, the mean and circular standard deviation are undefined.

**Read an interval through zero.** Follow the limits in order. The right panel goes from 173.3° through 180° and then to 1.4°. That arc spans 8.1°. The calculation resamples independent readings and takes the central percentiles of the signed deviations from the observed mean. Cellfolio omits the interval for fewer than five readings, a missing mean in a resample, or limits that reach a quarter turn from the mean. This last rule avoids displaying a misleadingly precise arc when the estimated direction is unstable. Set resamples to 0 to skip the interval.

**Choose a test before inspecting the outcome.** Rayleigh tests for a preferred direction. Multiple peaks can cancel. Kuiper detects departures from a continuous uniform distribution, including several peaks. Rounding and binning can affect that comparison. For a prespecified direction, the V test uses the sum of projections toward the target. For axes, Cellfolio doubles the angles before calculating the mean and testing uniformity, then halves angular estimates and interval widths.

The test compares the statistic with independent uniform angles. The reported P value is one plus the number of simulations with a statistic at least as large, divided by one plus the number of simulations. **Holm P** adjusts across tested columns. The random seed makes simulations and intervals repeatable. The combined budget is 50 million generated readings. A time series or a grid of neighboring vectors can contain dependent observations. Choose **No test** and set resamples to 0 for a purely descriptive display.

Try “Calculate the circular mean of Heading” in chat. With a linked plot selected, try “Use axial data and set 24 sectors” or “Switch to a Kuiper test”. For MCP, use `analyze_figure` with `method` set to `direction_stats`. Set `angleInput` to `angles`, `components`, `positions` or `turns`. Select `axis` or `direction` with `angleKind`. Search `chart_guide` for `direction` to inspect the available styles.

## Align graphs

Select 2–24 unlocked, individual graphs with X and Y axes on one artboard. Right-click and choose **Match graphs**. You can also find it in **Graphs**. Check the order in the live preview.

<p align="center"><img src="images/matched-graphs.png" width="900" alt="Three graphs in a live layout preview with controls for axis range, reference graph, spacing and order"></p>

- **Align plot edges** reserves room for the widest labels, titles and legends. A risk table can extend below the axis. Choose a row, column or grid to give each plot a common size. Keeping existing positions aligns plot edges within each graph’s own frame.
- **Independent** preserves each axis. **Full range** spans all the original ranges. **Use reference** follows one graph. Check the preview and Proof for a narrower reference range. A shared numeric scale only makes sense for the same quantity and units.
- **Copy appearance once** optionally copies the graph style or series formatting. New positions and copied styles stay in place after detaching. Range links update when the worksheets change.
- **Detach** restores each graph’s individual limits. If you delete a reference graph, the remaining graphs switch its reference ranges to the full range. One remaining graph becomes independent.

Match scale types, direction, orientation and category order first. A broken axis needs an independent range. Equal-unit plots cannot share a plot frame. Faceted plots have their own layout controls. Use the original project for further statistical work. Editable PPTX charts embed plotted data. Choose vector export to preserve specialized marks without an editable workbook.
