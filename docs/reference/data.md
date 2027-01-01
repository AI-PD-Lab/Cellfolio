[Cellfolio](../../README.md)  /  [Getting started](../guide.md)  /  [MCP](../mcp.md)

# Graphs, statistics and worksheets

Browse 299 data methods. Each row gives the ID used by `analysis_example` and `analyze_data`. Use `analysis_guide` when choosing a method. The input notes describe example layouts. Check the assumptions for your design before interpreting a result.

Generated from the Cellfolio 3.9.0-dev catalogs by [reference.mjs](../../scripts/reference.mjs).

[Artwork](artwork.md) · [Data methods](data.md) · [Image tools](images.md) · [MCP tools](mcp.md)

## Explore &amp; summarize (15)

| Method | ID | Input or scope |
| --- | --- | --- |
| Descriptive statistics | `describe` | One numeric column per group. Leave missing observations blank. |
| Row statistics | `row_summary` | Each row is one set of replicates. Blank cells are omitted within the row. |
| Review outliers | `outliers` | One numeric column per group. Leave missing observations blank. |
| Correlation matrix | `correlation` | Use one variable per column and matched observations in each row. |
| Principal component analysis | `pca` | Use one variable per column and one observation per row. |
| Adjust multiple p values | `adjust` | One column of probabilities. Correction is across the selected values. |
| Area under the curve | `auc` | X first, then one or more response columns. X must be strictly increasing. |
| Circular statistics | `direction_stats` | One column of angles per group. Also accepts dX and dY, start and end coordinates, or two paired headings. Use axes for measurements where opposite directions are equivalent. |
| Generalized ESD outlier test | `esd` | One numeric column per group. Leave missing observations blank. The worksheet stays unchanged. Check each highlighted observation against the original data. |
| Robust outlier review · ROUT | `rout` | One numeric column per group. Leave missing observations blank. The worksheet stays unchanged. Check each highlighted observation against the original data. |
| Area with replicate uncertainty | `auc_replicates` | Increasing X, then one or more signals. For a changing baseline, place it immediately after X. Use raw X units for widths. Enter one replicate per column, with at least two replicates. Choose whether rows are independent. |
| Partial correlation matrix | `partial_matrix` | Three or more numeric variables. Each pair is adjusted for all other selected columns. |
| Partial and semipartial correlation | `partial_corr` | X, Y, then one or more numeric controls. Use indicator columns for categorical controls. All selected variables use the same complete rows. |
| Repeated measures correlation | `repeated_corr` | Subject, X and Y. Use two or more complete pairs per subject. All subjects share one slope, each has its own intercept. |
| Compare Pearson correlations | `compare_corr` | Shared X uses X, Y₁, Y₂. Otherwise choose X₁, Y₁, X₂, Y₂. Matched comparisons use the same rows. Independent samples can have different lengths. |

## Distributions (6)

| Method | ID | Input or scope |
| --- | --- | --- |
| Normality tests | `normality` | One numeric column per group. Leave missing observations blank. |
| Histogram and cumulative distribution | `distribution` | One numeric column per group. Leave missing observations blank. |
| Probability and quantiles | `distribution_calc` | Choose a distribution and calculate a probability, quantile or central interval. Discrete probabilities include both endpoints for an inside interval. |
| Compare distributions | `compare_distributions` | One sample of continuous measurements. Rank maximum likelihood fits on the same observations. Inspect the best four models side by side. |
| Fit a distribution | `fit_distribution` | A single sample of independent continuous measurements. Inspect fitted quantiles, cumulative probabilities and density. |
| Test a fitted distribution | `test_distribution` | One continuous sample. Estimate a family, simulate samples under that fit, then estimate the parameters again for each sample. |

## Transform data (20)

| Method | ID | Input or scope |
| --- | --- | --- |
| Transform columns | `transform` | One numeric column per group. Leave missing observations blank. |
| Reshape or combine columns | `reshape` | Select columns in the required order. Arithmetic compares each column to the first. |
| Smooth, differentiate or integrate | `smooth` | Increasing X followed by one or more response columns. |
| Calculated columns | `calculate` | Add a named result on each line. Use input letters A, B and C in selection order, or refer to column headings with col(). |
| Filter by expression | `select_rows` | Return the selected columns for rows that meet a condition. For example B &gt;= mean(B) or A == 'Test'. |
| Convert concentrations | `concentration` | Convert X concentrations between molar or mass units. Other selected columns are carried through unchanged. |
| Normalize to references | `normalize` | Map low and high references to any output interval. Choose column, row, pooled or two paired control columns. |
| Baseline and column math | `baseline` | Subtract or combine a per-column baseline, a reference column, a row or a constant. Missing inputs remain blank. |
| Fraction of total | `fractions` | Divide by a row, column or overall sum. Select a reference column to compare each row to a control. |
| Prune or pool rows | `thin_rows` | Choose an inclusive row range, stride and block length. Merge numeric blocks or select rows without changing values. |
| Transpose X and Y | `swap_xy` | Use one X column followed by one or more Y columns. Each Y becomes the new X in a separate result. |
| Fill missing values | `fill_missing` | Fill blank cells within each selected numeric column. A separate mask identifies cells that were filled. Row spacing is uniform. |
| Clean rows and duplicates | `clean_rows` | Standardize text, remove blanks and choose how to resolve duplicate rows or keys. All retained rows stay in source order. |
| Sort rows | `sort_rows` | Sort by one or two selected columns. Indices start at 1. Ties stay in source order and blanks sort last. |
| Group and summarize | `summarize_by` | Choose one or more grouping columns, followed by values. Group order follows the first occurrence of each combination. |
| Pivot table | `pivot_table` | Row key, column key and value. Combine duplicate cells or stop on duplicates. Empty cells remain blank by default. |
| Make data long | `unpivot` | Keep left-hand identifiers. Stack the other columns into one variable and one value column. |
| Summarize by X interval | `bin_xy` | Use one numeric X column followed by measurements. Group values into equal X intervals, keeping empty intervals visible. |
| Resample X and Y | `resample_xy` | Use one numeric X column and one or more measurements. Interpolate onto a shared linear or log grid within observed ranges. |
| Dates and elapsed time | `date_values` | Convert the first column to dates or numeric time values. Timezone offsets are converted to UTC. The other columns pass through unchanged. |

## Make a graph (89)

| Method | ID | Input or scope |
| --- | --- | --- |
| XY lines &amp; points | `xy` | First column X. One or more Y columns. Missing values break lines. |
| XY replicates | `replicates` | X followed by adjacent series. Enter raw replicates or choose a saved summary and error format. Series width counts Y columns in each group. |
| Before and after | `before_after` | One matched observation per condition and row. |
| Bars with individual values | `meanbar` | One numeric column per group. Leave missing observations blank. |
| Individual observations | `dotplot` | One numeric column per group. Leave missing observations blank. |
| Box and whiskers | `boxplot` | One numeric column per group. Leave missing observations blank. |
| Violin plot | `violin` | One numeric column per group. Leave missing observations blank. |
| Grouped &amp; stacked bars | `bars` | Category names in the first column. Remaining columns contain values. |
| Bubble plot | `bubble` | X, Y and a nonnegative bubble area. Optional fourth column for point labels. |
| Heatmap | `heatmap` | Category names in the first column. Remaining columns contain values. |
| Ribbon, error bars or forest plot | `intervals` | X or label, estimate, absolute lower limit, absolute upper limit. Use a forest plot for named rows. |
| Volcano plot | `volcano` | Signed log₂ change and p value. Optional third column for labels. Use adjusted probabilities when appropriate. |
| Pie &amp; donut | `pie` | Category in the first column and a positive quantity in the second. |
| Quantile comparison | `qq` | Compare two numeric columns using their sample quantiles. |
| Beeswarm plot | `beeswarm` | One numeric column per group. Leave missing observations blank. |
| Raincloud plot | `raincloud` | One numeric column per group. Leave missing observations blank. |
| Categorical plot from long data | `long_groups` | Category and numeric observation, one row per observation. Choose a category order or keep order of appearance. |
| Density curves | `density_plot` | One numeric column per group. Leave missing observations blank. |
| Ridgeline plot | `ridge` | One numeric column per group. Leave missing observations blank. |
| Histogram with shared bins | `hist` | One numeric column per group. Leave missing observations blank. |
| Empirical cumulative distribution | `cumulative` | One numeric column per group. Leave missing observations blank. |
| Nested scatter · SuperPlot | `nested_scatter` | Group, replicate ID and individual value. Replicate means get equal weight and define the summary. |
| Paired changes | `paired_change` | One column per condition. Values in the same row belong together. |
| Dumbbell comparison | `dumbbell` | Category, first value and second value. Sort by the signed change. |
| Waterfall chart | `waterfall` | Names in the first column and signed changes in the second. Positive changes add to the cumulative value. |
| Timeline · Gantt chart | `gantt` | Activity, start and end. Use one time unit throughout. |
| Floating range bars | `floating` | Category, lower endpoint and upper endpoint. The bar spans the interval. |
| Open, high, low and close | `candles` | Label, opening value, high, low and closing value. Candles are colored by the direction of change. |
| Back-to-back bars | `butterfly` | Labels and two nonnegative magnitudes. The first is drawn to the left of zero. |
| Tornado comparison | `tornado` | Labels followed by two endpoints per category. Sort by interval length. Choose the reference point to split the bars. |
| Summary bars with supplied limits | `summary_columns` | Label, center, lower and upper limit. Alternatively use lower and upper distances from the center. |
| X and Y error bars | `error_xy` | X, Y, X lower, X upper, Y lower, Y upper. Enter either limits or asymmetric distances. |
| Quantile fan | `quantile_band` | X followed by replicate measurements per row. Draw the median with the inner and outer sample quantiles. |
| Stacked areas | `stack_area` | First column X. One or more Y columns. Missing values break lines. Use increasing X and nonnegative magnitudes. |
| Rank trajectories | `rank` | Stage names followed by score columns. Each series is ranked against the other columns within each stage. |
| Vector field | `vector_field` | Start X and Y followed by the two displacement components. Scale adjusts lengths in data units. |
| Differences from reference | `residuals_plot` | First column contains reference values. Plot every remaining column minus this reference against the reference. |
| Observation order | `sequence_plot` | One numeric column per group. Leave missing observations blank. |
| Grouped XY with replicates | `replicates_long` | X, series label and response. Repeated rows at the same X are summarized within each series. |
| Columns and line | `combo` | Label, column height and line height. Both may share a scale or use separate axes. |
| Two Y axes | `dual_axis` | X, left Y, right Y. For independent sampling times, select X1, Y1, X2, Y2 and turn on separate X columns. |
| Radar profiles | `radar` | Category names in the first column. Remaining columns contain values. Use at least three categories measured on comparable scales. |
| Polar plot | `polar` | Angle followed by one or more columns of nonnegative radii. By default, zero is at the top and angles increase clockwise. |
| Polar area chart | `polar_area` | Category names in the first column. Remaining columns contain values. Each row gives the contributions within one sector. |
| Circular histogram | `rose` | Individual angles in one column. Optionally add a nonnegative weight column. Angles wrap at 360° or 2π. |
| Ternary plot | `ternary` | Three columns of nonnegative component amounts. Add an optional fourth column of group names. Rows are normalized to their total. |
| Concentric rings | `rings` | Category names in the first column. Remaining columns contain values. Each numeric column is a ring. Values are scaled to the total of that column. |
| Stage funnel | `stage_funnel` | Sequential stage labels and nonnegative counts, largest first. The bar width is proportional to the count. |
| Circular bars | `radial_bars` | Category names and amounts. Arc length in degrees represents the amount on a shared scale. |
| Waffle chart | `waffle` | Category names and counts or amounts. Each tile represents a fixed share of the total. |
| Sunburst | `sunburst` | Group, item and positive amount. Inner arcs are groups. Outer arcs show the individual contributions. |
| Treemap | `treemap` | Group, item and positive amount. The area of each tile represents its share of the total. |
| Hierarchical clustering | `cluster_map` | Category names in the first column. Remaining columns contain values. The first column holds distinct row names. Use at least two measurements. Set cluster counts to zero for an uncut tree. |
| Distance matrix | `distance_map` | Category names in the first column. Remaining columns contain values. Distances compare rows across the selected numeric columns. |
| Dot matrix | `dot_matrix` | Column category, row category, color value and nonnegative size. One row per category pair. Missing combinations remain empty. |
| Correlogram | `correlogram` | Numeric columns with one row per matched observation. Correlations use pairwise complete observations. |
| Scatterplot matrix | `scatter_matrix` | Up to nine numeric columns. Rows must be matched observations. Optionally add a group column first. |
| Parallel coordinates | `parallel_plot` | Numeric variables in columns. One profile per complete row. Optionally group by the first column. |
| PCA biplot | `biplot` | Numeric measurements for each observation. Optionally group points by the first column. Arrows display variable directions. |
| Alluvial diagram | `alluvial` | One categorical column per stage, at least two stages. The final column may contain counts. Each row describes a route. |
| Sankey diagram | `sankey` | Source, target and optional positive weight. Use an acyclic network. Duplicate links are added. |
| Chord diagram | `chord` | Two connected nodes and an optional positive amount. The undirected chord width encodes the aggregated amount. |
| Arc diagram | `arc_graph` | Source, target and optional positive weight. Nodes appear in input order. |
| Network graph | `network_map` | Source, target and optional positive weight. Connections are aggregated. Positions reflect the chosen drawing layout. |
| UpSet plot | `upset` | Two to twelve sets. Each row gives binary membership, or use one list of identifiers per column. Intersections are exclusive. |
| Venn diagram | `venn` | Two or three sets. Use binary membership columns or separate lists of identifiers. Counts in the diagram are exact disjoint regions. |
| Mosaic plot | `mosaic` | Category names in the first column. Remaining columns contain values. Use nonnegative frequencies. Column widths represent row totals and heights represent the corresponding proportions. |
| 3D trajectories | `trajectory3d` | X, Y, Z in path order. Optionally add a track column and then a label column. Use separate tracks for discontinuities. |
| 3D scatter | `scatter3d` | Numeric X, Y, Z. Add a fourth column for group names and a fifth for point labels. |
| 3D vector field | `vectors3d` | Numeric origins X, Y, Z followed by vector components dX, dY, dZ. Values are displacements. |
| 3D waterfall | `ridges3d` | X followed by one column of Y values per trace. Traces follow worksheet column order. |
| 3D columns | `bars3d` | Two categorical position columns followed by a numeric height. Missing locations remain unfilled. |
| 3D surface | `surface3d` | X, Y and height. Start with a rectangular grid or choose interpolation for scattered measurements. |
| Density contours | `density_contours` | X and Y coordinates. Estimate a two-dimensional distribution using Gaussian kernels. |
| Contour map | `contours` | Numeric X, Y and Z. Choose an interpolation method if measurements do not form a grid. |
| 2D histogram | `bins2d` | X and Y coordinates. Count observations in a grid or map a third measurement. |
| Hexagonal bins | `hexbin` | X and Y coordinates. Add an optional measurement column to display means or sums. |
| Color-mapped 3D scatter | `color_3d` | X, Y, Z, color value and optional label. Rotate the graph independently of the continuous color scale. |
| Color-mapped bubbles | `color_bubble` | X, Y, nonnegative area, color value and optional label. Marker area is proportional to the third variable. |
| Color-mapped scatter | `color_scatter` | X, Y and a continuous value for color. Optionally add labels in the last column. Choose a palette and scale in Style. |
| Heatmap · sparse grid | `sparse_map` | Choose row labels and one or more value columns. Keep missing cells, text categories and constant rows. |
| Heatmap · row and column factors | `factor_map` | Choose row factor, column factor and value. Preserve empty combinations or combine repeats explicitly. |
| Well plate · grid | `plate_grid` | Choose a row letter or number and the value columns. Numeric headers set the column positions, other names use left-to-right order. |
| Well plate · position list | `plate_map` | Choose address and value (A1 or A01), or change the location format for row, column and value. Missing wells stay empty. |
| Weighted forest plot | `forest` | Label, estimate, lower and upper confidence limits, then optional nonnegative weight. Enter absolute limits. Mark the final row as a supplied summary if needed. |
| Plot a function | `function` | Write an expression in x, using * for multiplication. Parameter values follow the names in first-use order. The worksheet supplies no inputs. |
| Strip plot by continuous color | `color_strip` | Category, response, and numeric color value. Set the color map and limits under Style. |
| Paired profiles by subject | `paired_values` | Visit, response, subject ID, then an optional series. Subject paths follow category order, independent of worksheet row order. |
| Grouped distributions | `grouped_values` | Category, response, then an optional series. Layer bars, boxes or violins with individual values and summaries. |

## Analysis of variance (20)

| Method | ID | Input or scope |
| --- | --- | --- |
| Three-way ANOVA · one repeated factor | `crossed_split` | Unique subject ID, two between-subject factors, one repeated factor and outcome. Each subject belongs to a single group combination. Use complete measurements. |
| Mixed-design ANOVA | `split_plot` | Unique subject ID, group, one or two repeated factors, outcome. Every subject needs one value per repeated condition. |
| Two- or three-way repeated measures ANOVA | `within` | Subject, two or three within-subject factors, outcome. Supply one value per subject in every condition. |
| Factorial mixed-effects model | `mixed_factorial` | Subject ID, one to three categorical factors, response. A random intercept links repeated values within subject. Unbalanced observations are allowed. |
| ANCOVA and slope comparison | `ancova` | Group, continuous covariate X, outcome Y. Fit a shared slope or group-specific slopes and compare adjusted means. |
| Longitudinal regression | `longitudinal` | Subject ID, group, numeric time, response. Compare trends across groups using a random intercept and optional random slope. |
| Compare variances | `variance` | One numeric column per group. Leave missing observations blank. |
| One-way repeated measures ANOVA | `repeated` | Each row is one subject with a measurement in every condition. |
| Friedman test | `friedman` | Each row is one subject with a measurement in every condition. |
| Kruskal–Wallis | `kruskal` | One numeric column per group. Leave missing observations blank. |
| Brown–Forsythe ANOVA | `brown_forsythe` | One numeric column per group. Leave missing observations blank. |
| Welch’s ANOVA | `welch_anova` | One numeric column per group. Leave missing observations blank. |
| One-way ANOVA | `anova` | One numeric column per group. Leave missing observations blank. |
| Multifactor ANOVA | `factorial` | Two to seven categorical factors, then a numeric outcome. Use one row per independent observation. Compare marginal means or levels within the other factors. |
| Mixed model with random intercept | `mixed` | Subject ID, condition, numeric response. Repeated measures may be unbalanced. Choose small-sample inference for means and pairwise contrasts. |
| Nested t test or one-way ANOVA | `nested` | Group, experimental unit ID within group, measurement. For unequal replication choose a REML model. |
| ANOVA from summary data | `summary_anova` | Independent groups, one row each. Enter mean, SD or SEM and N. Optional group names on the left. |
| Group analysis from long data | `anova_long` | Group then response, one row per observation. For repeated measures, add a third column of subject identifiers. |
| Polynomial trends | `planned_trend` | Numeric columns in order of increasing position. Contrasts are orthogonal with equal weight per position. Enter one position per column for unequal spacing. |
| Planned linear contrast | `contrasts` | Specify one weight per group, summing to zero. By default compare the first group with the average of all remaining groups. |

## Compare groups (17)

| Method | ID | Input or scope |
| --- | --- | --- |
| One-sample t test | `one_sample` | Compare one column to a specified mean. |
| Paired t test | `paired` | Choose two columns in matched order. Each row is one pair. |
| Unpaired t test | `student` | Choose two independent numeric columns. Unequal lengths are fine. Assumes equal population variances. |
| Welch’s t test | `welch` | Choose two independent numeric columns. Unequal lengths are fine. |
| Paired sign test | `sign` | Choose two columns in matched order. Each row is one pair. |
| One-sample signed rank | `signed_rank` | Compare one sample with the specified center. |
| Wilcoxon matched pairs | `wilcoxon` | Choose two columns in matched order. Each row is one pair. |
| Mann–Whitney U | `mann_whitney` | Choose two independent numeric columns. Unequal lengths are fine. |
| Permutation test | `permutation` | Choose two independent numeric columns. Unequal lengths are fine. |
| Bootstrap interval | `bootstrap` | One column for a single estimate or two for a difference. Choose matching for paired rows. |
| Multiple t tests by row | `multi_t` | Each row is one test. Enter replicate columns for A, then for B. Set how many columns belong to A. |
| Equivalence and noninferiority | `equivalence` | One numerical column tests a mean against a reference. Two columns compare A to B. Prespecify scientifically relevant margins and the design. |
| Geometric mean ratio | `ratio_test` | Two positive numeric columns. Use matching for paired values. Tests use natural logs and report back-transformed estimates. |
| Yuen’s trimmed t test | `trimmed_t` | Two independent columns. Specify the fraction to trim from each tail. Variance estimates use Winsorized observations. |
| Variance and SD ratios | `variance_ratio` | Independent normally distributed samples. Compare the variance of A divided by that of B. |
| t test from summary data | `summary_t` | Rows are samples. Enter mean, SD or SEM and sample size. An optional first column can identify each sample. A paired test also needs the within-pair correlation. |
| Two groups from long data | `t_long` | Group then response. For matched designs, add a third subject ID column. The first listed group is A. Change category order to choose it. |

## Counts &amp; proportions (13)

| Method | ID | Input or scope |
| --- | --- | --- |
| Contingency table | `contingency` | Use numeric counts only. Rows and columns represent categories. A 2 × 2 table also gives Fisher’s exact test and effect estimates. |
| McNemar’s exact test | `mcnemar` | A matched 2 × 2 table of counts. |
| Goodness of fit for counts | `goodness` | One row per category. Enter observed counts, then optional expected counts, proportions or weights. Omit the expected column to assume equal probabilities. Two categories also give the exact binomial test. |
| Exact binomial test | `binomial` | One column containing 1 for an event and 0 otherwise. |
| Proportions and intervals | `proportions` | Use events and total per group. Optionally add group names on the left. Groups must be independent. |
| Two proportions and exact tests | `two_proportions` | A 2 × 2 count table. Rows are independent groups A and B. Columns are event and non-event. Tests compare A to B. |
| Trend in proportions | `proportions_trend` | Events and totals in ordered rows. Optionally place ordered numerical scores in the first column. Larger scores define the positive trend. |
| Stratified 2 × 2 tables | `stratified_counts` | One row per independent stratum. Enter A events, A non-events, B events and B non-events. Optional stratum name on the left. |
| Compare event rates | `poisson_rates` | Event count and positive exposure per independent group. Optional group name first. Rates assume a constant event intensity within each group. |
| Contingency by simulation | `random_table` | A rectangular table of counts. Sample independent tables with the same row and column totals for Monte Carlo inference. |
| Cochran’s Q and matched pairs | `paired_binary` | One row per subject. Choose three or more matched binary measurements, coded 0 or 1. Incomplete rows are excluded. |
| Paired categories | `square_counts` | A square count matrix with the same categories in the same order before and after. Rows are before and columns after. |
| Correspondence analysis | `correspondence` | Enter a rectangular count table. Rows and columns represent two categorical variables. This ordination uses χ² distances. |

## Regression &amp; curves (31)

| Method | ID | Input or scope |
| --- | --- | --- |
| Robust linear regression | `robust` | X followed by Y, one complete pair per row. Uses Huber’s M estimator. |
| Logistic regression | `logistic` | One or more numeric predictors followed by an outcome coded 0 or 1. |
| Polynomial regression | `polynomial` | X followed by Y, one complete pair per row. |
| Multiple linear regression | `multiple` | Numeric predictors first. The last column is the outcome. |
| Weighted linear regression | `weighted` | X, Y, and a positive relative weight for each pair. |
| Linear regression | `linear` | X followed by Y, one complete pair per row. |
| Deming regression | `deming` | X followed by Y, one complete pair per row. Specify the ratio of Y to X error variance. |
| Spline or LOWESS curve | `spline` | X followed by Y, one complete pair per row. X values must be distinct. |
| Nonlinear regression | `nonlinear` | X followed by Y, one complete pair per row. Optionally supply measurement SD as a third column. |
| Interpolate a standard curve | `interpolate` | Known X, measured Y and optional unknown Y. Unknown Y may occupy separate rows. |
| Fit a custom equation | `formula_fit` | X then Y. Optional third column gives measurement SD for inverse-variance fitting. Leave blank entries in the fixed values to fit those parameters. |
| Curve fit with constraints | `constrained` | X then Y. Optional third column gives measurement SD for inverse-variance fitting. Leave blank entries in the fixed values to fit those parameters. |
| Global fit across curves | `global_fit` | Common X, then one Y column per independent group. Shared parameters have one estimate across curves. Compare with separate fits. |
| Custom equation by group | `formula_groups` | X, Y, optionally measurement SD, then one or more grouping factors. Each observed combination has a curve. Fit separate parameters or select which ones to share. |
| Fit curves by group | `fit_groups` | X, Y, optionally measurement SD, then one or more grouping factors. Each observed combination has a curve. Fit separate parameters or select which ones to share. |
| Compare two curve models | `curve_compare` | Fit two models to the same X, Y and optional SD. Compare AICc and inspect the residuals. |
| Nonlinear standard curve | `fit_standard` | Known X and standard Y, then unknown readings. To pool by sample ID put the name in column 3 and readings in the remaining columns. Estimates stay within the observed X range. |
| Robust review with a custom equation | `rout_equation` | X and Y, one independent observation per row. Review a robust fit and optionally compare it with least squares after excluding flagged points. The worksheet stays unchanged. Check each highlighted observation against the original data. |
| Review outliers on a curve | `rout_curve` | X and Y, one independent observation per row. Review a robust fit and optionally compare it with least squares after excluding flagged points. The worksheet stays unchanged. Check each highlighted observation against the original data. |
| Separate overlapping peaks | `peak_fit` | Increasing X, signal and optional measurement SD. Fit 1–8 positive peaks or troughs over a common background. Optional starting centers must be in increasing order. Enter full widths at half maximum in X units. |
| Best subsets regression | `best_subsets` | Select up to 10 predictors then a continuous outcome. Compare all eligible additive linear models on the same complete rows. Each categorical predictor enters as a block. |
| Build and compare regression models | `regression_models` | Select predictors followed by the outcome. Use letters in predictor order. Add one model per line, such as A + B and A*B + C. Text predictors become factors. Leave outcomes blank to predict new rows. |
| Generalized estimating equations | `gee` | Cluster ID, predictors, response. Each cluster contributes repeated observations. Uses robust sandwich covariance. |
| Binary response model | `binary_link` | Predictors then a 0/1 response. Choose logit, probit or complementary log–log. |
| Gamma regression | `gamma` | Predictors then a positive continuous response. Uses a log link. |
| Grouped binomial regression | `grouped_logit` | Predictors, successes, total trials. Outcomes are counts, not percentages. |
| Negative binomial regression | `negative_binomial` | Predictors, optional exposure, then counts. Variance equals μ + αμ². Choose a fixed dispersion parameter. |
| Poisson regression | `poisson` | Predictor columns, optional exposure, then integer counts. Each row is an independent observation. |
| Ordinal regression | `ordinal` | Predictors then an ordered response coded as ascending integers. The model estimates common slopes and separate thresholds. |
| Fit independent curves | `fit_series` | Common X, then one or more adjacent response columns per curve. Each curve has its own parameters, residual scale and uncertainty. Set columns per curve for replicate data. |
| Compare candidate curves | `curve_set` | X and one response Y. Optional column 3 gives measurement SD. Fit 2–10 candidate models to the same observations and choose a shared validation split. |

## Simulate &amp; plan (17)

| Method | ID | Input or scope |
| --- | --- | --- |
| Power and sample size | `power` | The calculation uses the settings below, independent of worksheet values. |
| Simulate numeric data | `simulate` | Draw synthetic observations from a named distribution. |
| Plot a function or simulate XY | `simulate_xy` | Use observed X in the first column and choose equation parameters. Set noise to zero for a deterministic function. |
| Simulate a 2 × 2 table | `simulate_counts` | Supply sample size per group and event probabilities. |
| Monte Carlo comparison | `monte_carlo` | Two observed columns supply empirical distributions. Resample independently with replacement. |
| Power for mean differences | `plan_t` | Set a design and specify the standard deviation. For paired data use the SD of within-pair differences. The size field gives N in A, pairs, or single observations. |
| Power for one-way ANOVA | `plan_anova` | Balanced fixed-effects F test. Enter Cohen f, the SD of population group means divided by the common residual SD. |
| Power for multiple regression | `plan_regression` | Plan an overall or incremental F test. Count individual predictor coefficients without the intercept. Cohen f² is ΔR² divided by 1 − R² of the full model. |
| Power for chi-square tests | `plan_chisquare` | Plan a goodness-of-fit or independence test using degrees of freedom and Cohen w. For an R × C independence test use (R − 1) × (C − 1) df. |
| Power for Pearson correlation | `plan_correlation` | Detect a nonzero population correlation with independent pairs. Enter its expected magnitude. |
| Power for proportions | `plan_proportion` | Compare one proportion with a fixed reference or two independent proportions. For two groups enter A as the reference and B as the expected proportion. |
| Power for the log-rank test | `plan_survival` | Plan using a hazard ratio and the expected fraction of observations that reach the event. The size field is the number of events across both groups. |
| Power for cluster means | `plan_cluster` | Compare means in two arms of independent equal-sized clusters. The size field counts clusters in one arm. Enter the individual SD and intracluster correlation. |
| Power for equivalence | `plan_equivalence` | Two one-sided t tests with equal symmetric margins. For paired observations enter the SD of differences. Detectable effect solves for the smallest margin at the specified power. |
| Plan confidence interval width | `plan_precision` | Find a sample size for the specified distance to the more distant confidence limit, or estimate both limits for a fixed size. A two-group design uses equal group sizes. |
| Generate a simulated worksheet | `simulate_design` | Draw groups, resample rows, generate counts or simulate replicated XY responses. Keep the table as an input for another analysis. |
| Monte Carlo study | `study` | Generate repeated worksheets, rerun a selected analysis and tabulate result cells. Define a hit by effect size, significance, interval coverage or a combination. |

## Cluster observations (5)

| Method | ID | Input or scope |
| --- | --- | --- |
| K-means clustering | `kmeans` | Use one row per observation and at least two numeric features. The first column can supply row labels. Compare several values of K or supply a fixed count. Select the centers and update rule. |
| Partition around medoids | `kmedoids` | Use one row per observation and at least two numeric features. The first column can supply row labels. Choose representative observations and a dissimilarity measure. Compare medoid costs and silhouette widths. |
| Agglomerative clusters | `hierarchical` | Use one row per observation and at least two numeric features. The first column can supply row labels. Cut the row dendrogram into K groups, then examine their separation. Use Hierarchical clustering in Graphs to organize both rows and columns. |
| Gaussian mixtures | `gaussian_mixture` | Use one row per observation and at least two numeric features. The first column can supply row labels. Fit soft memberships and compare models using likelihood, AIC or BIC. |
| Density-based clustering | `density_clusters` | Use one row per observation and at least two numeric features. The first column can supply row labels. Find dense groups without choosing their count. Points outside groups are retained as noise. |

## Dimension reduction (11)

| Method | ID | Input or scope |
| --- | --- | --- |
| Parallel analysis | `parallel_analysis` | One observation per row, at least two features. Name or group columns affect the display only. Estimate how many principal components exceed a null spectrum by independently permuting each feature. |
| Nonnegative factorization | `nmf` | One observation per row, at least two features. Name or group columns affect the display only. Represent nonnegative data as an additive mixture of component profiles. Select measurement scaling before fitting. |
| Independent components | `ica` | One observation per row, at least two features. Name or group columns affect the display only. Use FastICA to separate statistically independent signals. Sign and order are arbitrary. |
| Exploratory factor analysis | `factor_analysis` | One observation per row, at least two features. Name or group columns affect the display only. Estimate shared latent factors and feature-specific variance by maximum likelihood. Choose an orthogonal rotation. |
| Kernel PCA | `kernel_pca` | One observation per row, at least two features. Name or group columns affect the display only. Reduce nonlinear feature relationships with principal components of a centered kernel. |
| Diffusion map | `diffusion` | One observation per row, at least two features. Name or group columns affect the display only. Use random walks on a graph of locally scaled feature similarities. |
| Isomap | `isomap` | One observation per row, at least two features. Name or group columns affect the display only. Approximate geodesic distances on a nearest-neighbor graph. |
| UMAP projection | `umap` | One observation per row, at least two features. Name or group columns affect the display only. The graph shows nearby observations together. Distances between islands do not estimate biological differences. |
| t-SNE | `tsne` | One observation per row, at least two features. Name or group columns affect the display only. The graph shows nearby observations together. Distances between islands do not estimate biological differences. |
| Multidimensional scaling | `mds` | One observation per row, at least two features. Name or group columns affect the display only. SMACOF minimizes stress in two or three dimensions. Nonmetric scaling targets distance ranks. |
| Principal coordinates | `pcoa` | One observation per row, at least two features. Name or group columns affect the display only. Use measured features or a square symmetric matrix of dissimilarities. Also called classical MDS. |

## Predict and validate (4)

| Method | ID | Input or scope |
| --- | --- | --- |
| Compare classifiers | `compare_class` | Compare two or three models on identical splits. Choose a response followed by predictors. Leave the response blank for new rows to predict. Validation uses training-only preprocessing. |
| Compare regression models | `compare_numeric` | Use the same validation folds to compare two or three regressors. Choose a response followed by predictors. Leave the response blank for new rows to predict. Validation uses training-only preprocessing. |
| Predict a class | `predict_class` | Choose a response followed by predictors. Leave the response blank for new rows to predict. Validation uses training-only preprocessing. |
| Predict a number | `predict_numeric` | Choose a response followed by predictors. Leave the response blank for new rows to predict. Validation uses training-only preprocessing. |

## Combine studies (5)

| Method | ID | Input or scope |
| --- | --- | --- |
| Meta-regression and subgroups | `meta_moderators` | Use independent studies, one estimate per row. Study, estimate and SE. For a ratio, provide the SE of its natural logarithm. Column four is a numeric moderator or a subgroup. |
| Pool correlations | `meta_correlation` | Use independent studies, one estimate per row. Study, Pearson correlation and sample size. |
| Pool binary outcomes | `meta_binary` | Use independent studies, one estimate per row. Study, events A, total A, events B and total B. Groups are independent. |
| Pool mean differences | `meta_means` | Use independent studies, one estimate per row. Study, mean A, SD A, N A, mean B, SD B and N B. Groups are independent. |
| Pool independent estimates | `meta` | Use independent studies, one estimate per row. Study, estimate and SE. For a ratio, provide the SE of its natural logarithm. |

## Signals &amp; series (15)

| Method | ID | Input or scope |
| --- | --- | --- |
| Measure peak areas | `peak_area` | Increasing X, then one or more signals. For a changing baseline, place it immediately after X. Use raw X units for widths. A region runs from one baseline contact to the next. |
| Find peaks and troughs | `peak_find` | Increasing X then one signal. Rank local extrema by prominence and measure widths at a chosen fraction of that prominence. |
| Frequency spectrum | `spectrum` | Increasing, equally spaced X, then one signal. Frequencies are cycles per X unit. Choose a one-sided amplitude or a spectral density estimate. |
| Lomb–Scargle spectrum | `lomb` | Use increasing X and a signal with regular or irregular spacing. Optional third column gives measurement SD. |
| Coherence and phase | `coherence` | Increasing equally spaced X, then two synchronized signals. Estimate the squared coherence, cross spectrum and phase by Welch averaging. |
| Spectrogram | `spectrogram` | Increasing, equally spaced X, then one signal. Frequencies are cycles per X unit. Inspect changing frequencies in consecutive windows. |
| Filter a signal | `signal_filter` | Increasing, equally spaced X, then one signal. Frequencies are cycles per X unit. Select passband, cutoff frequencies and filter order. Inspect the response and save the filtered values. |
| Cross-correlation and delay | `lag_correlation` | Increasing equally spaced X, then reference and response. Positive lag means that the response follows the reference. |
| Autocorrelation and stationarity | `autocorrelation` | Equally spaced increasing X and one response. Inspect autocorrelations and partial autocorrelations after optional differencing. |
| Seasonal decomposition | `seasonal` | Equally spaced increasing X and one response. Enter season lengths in numbers of observations, for example 12 successive monthly measurements. |
| Exponential smoothing forecast | `holt_winters` | Equally spaced increasing X and one response. Set aside final observations to check forecasts, or leave this at zero to forecast beyond the series. |
| Forecast with known predictors | `arimax` | X, response and predictors. Fill predictor values in future rows and leave the future response blank, or hold out final complete rows. |
| ARIMA and seasonal forecasts | `arima` | Equally spaced increasing X and one response. Set aside final observations to check forecasts, or leave this at zero to forecast beyond the series. |
| Find changes in level or slope | `change_points` | Increasing X and one signal. Fit separate levels or independent lines. Set a change count or a cost per extra segment. |
| Theil–Sen slope and trend | `sen_trend` | Increasing X and one signal. Estimate the median pairwise slope and test for monotone association. |

## Multivariate inference (7)

| Method | ID | Input or scope |
| --- | --- | --- |
| Hotelling T² | `hotelling` | One independent observation per row. The first column identifies groups, followed by two or more numeric measurements. For pairs, insert a subject ID after group. For one sample use measurements only. The first observed group minus the second defines the sign. |
| Multivariate ANCOVA | `mancova` | Group, one or more numeric covariates, then at least two outcomes. Fits a common covariate slope within each outcome. |
| One-way MANOVA | `manova` | One independent observation per row. The first column identifies groups, followed by two or more numeric measurements. Test all outcomes together, then inspect adjusted univariate follow-ups. |
| Test multivariate dispersion | `dispersion_test` | Group, optional block, then measurements. A distance matrix instead uses N input rows with N distance columns in the same order. Compare mean distances to group centroids under exchangeable labels. |
| Analysis of similarities | `anosim` | Group, optional block, then measurements. A distance matrix instead uses N input rows with N distance columns in the same order. Compare ranks of within- and between-group distances. |
| PERMANOVA | `permanova` | Group, optional block, then measurements. A distance matrix instead uses N input rows with N distance columns in the same order. Test differences among groups with a pseudo-F statistic. |
| Mantel matrix correlation | `mantel` | Two sets of measurements side by side for the same observations. For matrix input place two complete square distance matrices side by side. Optional block labels come first. |

## Survival (10)

| Method | ID | Input or scope |
| --- | --- | --- |
| Kaplan–Meier &amp; log-rank | `survival` | Time, event (1) or right-censored (0), then up to six grouping factors. Every observed combination defines a curve. |
| Restricted mean survival time | `rmst` | Time, event (1) or right-censored (0), then up to six grouping factors. Every observed combination defines a curve. Choose an upper limit observed in all groups. |
| Competing risks | `competing` | Time, event code (0 censored, 1–12 distinct events), optional stratum for Gray’s test, then grouping factors. Estimate and compare cumulative incidence. |
| Interval-censored regression | `aft_interval` | Lower and upper time limits. Enter equal positive times for an exact observation, zero as lower for left censoring or a blank upper for right censoring. Optional entry times and quantitative predictors follow. |
| Parametric survival by group | `aft_groups` | Time, event (1) or censoring (0), then grouping factors. Fit a separate time scale per group and a common distribution shape. |
| Accelerated failure time | `aft` | Positive time, event (1) or right-censored (0), optional entry time and quantitative predictors. Estimates time ratios. |
| Interval-censored survival | `turnbull` | Lower and upper time limits. Enter equal positive times for an exact observation, zero as lower for left censoring or a blank upper for right censoring. Estimate nonparametric survival without assigning midpoint event times. |
| Cox regression with updated predictors | `cox_intervals` | Subject, start, stop, event at stop (0 or 1), optional stratum, then current predictors. Use one row per non-overlapping interval. Risk includes the stop time only at a shared boundary. |
| Cox proportional hazards | `cox` | Time, event (0 or 1), optional entry or stratum, then predictors. Use reference categories, interactions and diagnostics to examine time dependence. |
| Fine–Gray competing risks regression | `fine_gray` | Use one row per subject. Time, event code (0 censored, 1–12 first event), optional censoring group, then predictors. Choose one event to model cumulative incidence. |

## Agreement &amp; accuracy (9)

| Method | ID | Input or scope |
| --- | --- | --- |
| Agreement with repeat measurements | `bland_repeats` | Subject ID, then the two measurements made at the same occasion. Repeat IDs for repeated pairs. |
| Bland–Altman agreement | `bland_altman` | Choose two measurement columns in matched order. Each row is one pair. |
| Lin’s concordance correlation | `concordance` | Choose two measurement columns in matched order. Each row is one pair. |
| Passing–Bablok regression | `passing_bablok` | Choose two measurement columns in matched order. Each row is one pair. Use comparable units and a positive linear association. |
| Agreement across raters | `rater_agreement` | One column per rater, one subject per row. Enter labels or numeric ratings. Blank ratings are allowed. |
| Kendall’s concordance of ranks | `kendall_w` | One column per judge. Each row is an object being ranked. Enter scores or ranks. Ties are allowed. |
| Internal consistency of a scale | `cronbach` | One item per column. Each row contains all answers from one respondent. Reverse-score items that run in the opposite direction. |
| ROC curves | `roc` | Enter binary truth (0 or 1), then one score per model on the same subjects. Choose which end of the score range indicates class 1. |
| Intraclass correlation | `icc` | One numeric column per rater. Each row is a subject measured by all raters. |

## Model evaluation (5)

| Method | ID | Input or scope |
| --- | --- | --- |
| Precision–recall and gain | `precision_recall` | Binary truth (0 or 1), then one score per model. Higher scores predict class 1. |
| Binary confusion matrix | `threshold` | Binary truth (0 or 1), then one score per model. Higher scores predict class 1. Use a prespecified classification threshold. |
| Probability calibration | `calibration` | Binary truth (0 or 1), then predicted probabilities from 0 to 1. |
| Multiclass confusion matrix | `confusion` | Observed class, then predicted class. Text labels are supported. |
| Regression prediction scores | `prediction` | Observed response, then predictions from each model in matched order. |

## Equation gallery

| Family | Equation | ID | Expression |
| --- | --- | --- | --- |
| Trends | Linear | `line` | Intercept + Slope x |
| Trends | Line through zero | `proportional` | Slope x |
| Trends | Quadratic | `quadratic` | A + B x + C x² |
| Trends | Continuous two-segment line | `piecewise` | Value + (x − Junction) × slope on each side |
| Trends | Line to plateau | `plateau_line` | Plateau + Slope min(0, x − Junction) |
| Trends | Logarithmic | `logarithm` | Intercept + Slope ln(x) |
| Trends | Power law | `power` | A x^b |
| Exponential | Exponential decay | `exp_decay` | Plateau + (Start − Plateau) exp(−k x) |
| Exponential | Exponential rise | `exp_rise` | Start + (Plateau − Start) (1 − exp(−k x)) |
| Exponential | Rise from zero | `exp_zero` | Plateau (1 − exp(−k x)) |
| Exponential | Exponential growth | `exponential` | A exp(k x) |
| Exponential | Decay by half-life | `exp_half` | Plateau + (Start − Plateau) 2^(−x/HalfLife) |
| Exponential | Exponential with offset | `exp_base` | Offset + A exp(k x) |
| Exponential | Delayed rise | `exp_lag` | Start + (Plateau − Start) (1 − exp(−k max(0, x − Lag))) |
| Exponential | Two-phase decay | `biphasic` | Plateau + A exp(−k1 x) + B exp(−k2 x) |
| Exponential | Two-phase association | `two_rise` | Start + A (1 − exp(−k1 x)) + B (1 − exp(−k2 x)) |
| Exponential | Rise followed by decay | `exp_quench` | Offset + A (1 − exp(−k1 x)) exp(−k2 x) |
| Exponential | Stretched exponential decay | `stretched` | Plateau + (Start − Plateau) exp(−(x / Scale)^Shape) |
| Saturation | Michaelis–Menten | `saturation` | Top x / (K + x) |
| Saturation | Saturation with baseline | `saturation_offset` | Offset + Top x / (K + x) |
| Saturation | Two-component saturation | `double_saturation` | Top1 x / (K1 + x) + Top2 x / (K2 + x) |
| Saturation | Saturation with linear trend | `sat_linear` | Top x / (K + x) + Slope x |
| Saturation | Hill · 3 parameters | `hill3` | Top x^h / (K^h + x^h) |
| Saturation | Hill · 4 parameters | `hill4` | Bottom + (Top − Bottom) x^h / (K^h + x^h) |
| Saturation | Inhibitory Hill with zero floor | `hill_drop` | Top / (1 + (x / K)^h) |
| Saturation | Normalized Hill | `hill_unit` | 100 x^h / (K^h + x^h) |
| Sigmoids | Logistic · 4 parameters | `logistic4` | Bottom + (Top − Bottom) / (1 + exp(−slope (x − midpoint))) |
| Sigmoids | Sigmoid on log₁₀ X | `logdose` | Bottom + (Top − Bottom) / (1 + 10^((LogMid − x) Hill)) |
| Sigmoids | Sigmoid on log₁₀ X · slope 1 | `logdose_fixed` | Bottom + (Top − Bottom) / (1 + 10^(LogMid − x)) |
| Sigmoids | Asymmetric logistic · 5 parameters | `logistic5` | Left + (Right − Left) [1 + (2^(1/Shape) − 1) exp(−Slope (x − Midpoint))]^(−Shape) |
| Sigmoids | Logistic growth | `logistic_growth` | Capacity / (1 + (Capacity / Start − 1) exp(−k x)) |
| Sigmoids | Cumulative Gaussian | `normal_cdf` | Left + (Right − Left) Φ((x − Center)/SD) |
| Sigmoids | Gompertz | `gompertz` | Bottom + (Top − Bottom) exp(−exp(−k (x − midpoint))) |
| Sigmoids | Weibull | `weibull` | Plateau (1 − exp(−(x / Scale)^Shape)) |
| Peaks &amp; waves | Gaussian | `gaussian` | Offset + Amplitude exp(−0.5 ((x − Center)/SD)²) |
| Peaks &amp; waves | Lorentzian peak | `lorentzian` | Offset + Height / (1 + ((x − Center)/HWHM)²) |
| Peaks &amp; waves | Two Gaussian peaks | `double_peak` | Offset + Σ Heightᵢ exp(−0.5 ((x − Centerᵢ) / SDᵢ)²) |
| Peaks &amp; waves | Gaussian peak on log X | `log_peak` | Offset + Height exp(−0.5 (ln(x / Median) / Sigma)²) |
| Peaks &amp; waves | Sinusoidal | `sine` | Offset + Amplitude sin(2π Frequency x + Phase) |
| Peaks &amp; waves | Damped oscillation | `damped` | Offset + Amplitude exp(−k x) sin(2π Frequency x + Phase) |

## Worksheet functions

`abs`, `acos`, `asin`, `asinh`, `atan`, `atan2`, `ceil`, `center`, `clip`, `coalesce`, `col`, `contains`, `cos`, `cosh`, `count`, `counta`, `countaif`, `countif`, `cumsum`, `degrees`, `diff`, `exp`, `expit`, `firstvalue`, `firstvalueif`, `floor`, `highest`, `highestif`, `hypot`, `isblank`, `lag`, `lastvalue`, `lastvalueif`, `lead`, `ln`, `log`, `log10`, `log1p`, `log2`, `logit`, `lowest`, `lowestif`, `matches`, `max`, `maxif`, `mean`, `meanif`, `median`, `medianif`, `min`, `minif`, `mod`, `percentile`, `pow`, `radians`, `rangeof`, `rangeofif`, `rank`, `rolling`, `round`, `rowmax`, `rowmean`, `rowmin`, `rowsum`, `running_mean`, `sd`, `sdif`, `sign`, `sin`, `sinh`, `sqrt`, `square`, `standardize`, `stderr`, `stderrif`, `stdev`, `stdevif`, `sum`, `sumif`, `tan`, `tanh`, `variance`, `varianceif`, `where`, `window`, `zscore`
