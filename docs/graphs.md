[Cellfolio](../README.md) / [Working in Cellfolio](guide.md) / [Data catalog](reference/data.md)

# From measurements to matched panels

Open **Graphs → Data & graphs** to work on a worksheet and its linked plots. All calculations, graph rendering and export run in the full desktop app.

[Edit the example](https://github.com/Jetzu/Cellfolio/raw/refs/heads/main/docs/downloads/paired-tasks.cfpack) · [Choose variables](#choose-variables) · [Plan comparisons](#plan-comparisons) · [Study time to an event](#study-time-to-an-event) · [Align graphs](#align-graphs) · [MCP](mcp.md#match-graphs-and-check-their-data)

<p align="center"><img src="images/paired-tasks.png" width="1030" alt="Three paired plots with a shared vertical range. Each panel includes a linked sample size and a confidence interval."></p>

## Try a worksheet edit

Open the [three-task project](https://github.com/Jetzu/Cellfolio/raw/refs/heads/main/docs/downloads/paired-tasks.cfpack) from Home. This example uses simulated site scores. Each panel represents a separate task.

1. Open **Data & graphs** and choose the **Shape scores** worksheet. Change the first Adapted score from 74 to 100. Apply the edit.
2. Check the first panel. Its mean paired change increases from 5.1 to 7.3 percentage points. The underlying comparison uses Adapted minus Baseline. The other panels keep their own scores.
3. Inspect the Y axes. All three now cover the new observation. Undo to restore the previous worksheet and plot ranges.
4. Open **Shape pairs** to see how the original columns were stacked into one row per site and model. **Shape difference** supplies the estimate and limits. **Shape summary** supplies the count. Calculated sheets retain their method and source.
5. Double-click a graph to change its style. Keep a linked graph in the project if you expand another copy into individual drawing layers.

Each task uses the paired differences across sites. The confidence interval uses a Student t critical value with one fewer degree of freedom than the number of complete sites. The three intervals are pointwise. The example makes no joint inference about the tasks.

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

The numerical tests use synthetic examples. Additional development checks compared the tied and stratified Gray statistics with [SAS Example 74.4](https://support.sas.com/documentation/onlinedoc/stat/151/lifetest.pdf#page=107) and the Fine–Gray estimates and standard errors with [SAS Example 71.15](https://support.sas.com/documentation/cdl/en/statug/66859/HTML/default/statug_phreg_examples15.htm). These checks cover specific cases. Inspect model diagnostics for each dataset.

## Align graphs

Select 2–24 unlocked, individual graphs with X and Y axes on one artboard. Right-click and choose **Match graphs**. You can also find it in **Graphs**. Check the order in the live preview.

<p align="center"><img src="images/matched-graphs.png" width="900" alt="Three graphs in a live layout preview with controls for axis range, reference graph, spacing and order"></p>

- **Align plot edges** reserves room for the widest labels, titles and legends. A risk table can extend below the axis. Choose a row, column or grid to give each plot a common size. Keeping existing positions aligns plot edges within each graph’s own frame.
- **Independent** preserves each axis. **Full range** spans all the original ranges. **Use reference** follows one graph. Check the preview and Proof for a narrower reference range. A shared numeric scale only makes sense for the same quantity and units.
- **Copy appearance once** optionally copies the graph style or series formatting. New positions and copied styles stay in place after detaching. Range links update when the worksheets change.
- **Detach** restores each graph’s individual limits. If you delete a reference graph, the remaining graphs switch its reference ranges to the full range. One remaining graph becomes independent.

Match scale types, direction, orientation and category order first. A broken axis needs an independent range. Equal-unit plots cannot share a plot frame. Faceted plots have their own layout controls. Use the original project for further statistical work. Editable PPTX charts embed plotted data. Choose vector export to preserve specialized marks without an editable workbook.
