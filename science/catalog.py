"""Self-describing analysis settings for the desktop, local web app and MCP."""

import numpy as np
from core import METHODS, Analysis, require, clean, finite
import plots  # noqa: F401
import facets
import charts
import displays
import multiview
import flows
import spatial_views
import position_maps
import preparation
import counts
import extended_tests
import planning
import simulation
import directions
import clustering
import components
import prediction
import evidence
import diagnostics
import peaks
import spectral
import temporal
import probability
import multivariate
import lifetime
import agreement
import model_checks
import model_terms
import association
import roles
import category_order
import contrast_plans
import category_plots
import comparisons  # noqa: F401
import survival  # noqa: F401
import hazard
import subdistribution
import event_profiles
import time_events  # noqa: F401
import generalized  # noqa: F401
import validation  # noqa: F401
import fit  # noqa: F401
import series_fit  # noqa: F401
import curve_selection
import curve_readings
import curve_bootstrap
import curve_omission
from regression import EQUATIONS
from curve_library import MODELS, FUNCTIONS


def options(s):
    return [v.split("=", 1) if "=" in v else [v, v] for v in s.split("|")]


def select(label, values):
    choices = options(values)
    return dict(label=label, type="select", choices=choices, default=choices[0][0])


def number(label, value, low=None, high=None, step="any"):
    return dict(label=label, type="number", default=value, min=low, max=high, step=step)


def check(label, value=False):
    return dict(label=label, type="check", default=value)


def vector(label):
    return dict(label=label, type="vector", default="")


CONTROLS = {
    "groupGraph": select(
        "Graph",
        "points=Observations|dotplot=Points and summary|meanbar=Bars and summary|boxplot=Box and whiskers|violin=Violin plot",
    ),
    "mark": select(
        "Draw",
        "linepoints=Lines and points|points=Scatter|line=Lines|step=Steps|area=Area|stem=Lollipop|smooth=Smooth line",
    ),
    "paired": check("Match by row"),
    "absolute": check("SD values are absolute"),
    "error": select("Summary", "ci=Mean and CI|sd=Mean ± SD|sem=Mean ± SEM|iqr=Median and IQR|none=Mean only"),
    "confidence": number("Confidence level", 0.95, 0.5, 0.99999),
    "bins": number("Bins · 0 for automatic", 0, 0, 500, 1),
    "density": check("Show probability density"),
    "gofLabels": check("First column names categories"),
    "gofSimulation": check("Simulate counts under the null"),
    "gofStatistic": select("Statistic", "pearson=Pearson χ²|log=Likelihood ratio G|cressie=Cressie–Read"),
    "outlier": select("Rule", "iqr=1.5 × IQR|mad=Modified z score|grubbs=Grubbs’ test"),
    "scale": select("Input", "raw=Raw values|log=Natural log"),
    "correlation": select("Coefficient", "pearson=Pearson r|spearman=Spearman ρ|kendall=Kendall τ"),
    "adjust": select(
        "Multiple testing",
        "holm=Holm|bonferroni=Bonferroni|sidak=Šidák|holm-sidak=Holm–Šidák|fdr_bh=Benjamini–Hochberg|fdr_by=Benjamini–Yekutieli|hommel=Hommel|simes-hochberg=Hochberg|none=Unadjusted",
    ),
    "standardize": check("Standardize columns", True),
    "transform": select(
        "Operation",
        "zscore=Z scores|normalize=Normalize 0–100|linear=Scale and offset|log10=Log₁₀|log2=Log₂|ln=Natural log|exp=Exponential|power=Raise to factor|inverse=Reciprocal|sqrt=Square root|square=Square|abs=Absolute|percent=Percent of column|baseline=Subtract first value|fold=Divide by first value|percentChange=Percent change|center=Subtract mean|rank=Ranks|round=Round|cumsum=Cumulative sum|antilog=10 to power X|reciprocalX=Factor / X + offset|arcsin=Arcsine of square root",
    ),
    "factor": number("Factor", 1),
    "offset": number("Offset", 0),
    "precision": number("Decimal places", 3, 0, 12, 1),
    "seriesData": select(
        "Columns after X",
        "raw=Raw replicates|sd=Mean, SD|se=Mean, SEM|cv=Mean, CV (%)|sdn=Mean, SD, N|sen=Mean, SEM, N|cvn=Mean, CV (%), N|distances=Mean, plus, minus|bounds=Mean, low, high",
    ),
    "eventCode": number("Original event code", 1, -1000000, 1000000, 1),
    "censorCode": number("Original censoring code", 0, -1000000, 1000000, 1),
    "seriesWidth": number("Columns per group · 0 for all", 0, 0, 255, 1),
    "seriesPoints": check("Show individual observations"),
    "reshape": select(
        "Operation",
        "long=Stack columns|blocks=Group adjacent replicates by row label|events=Stack event columns by time|wide=Split groups|transpose=Transpose|prune=Keep rows|swap=Swap X and Y|difference=Subtract first column|ratio=Divide by first column|fraction=Fraction of row",
    ),
    "start": number("First row", 1, 1, 100000, 1),
    "stop": number("Last · 0 for end", 0, 0, 100000, 1),
    "every": number("Every Nth row", 1, 1, 100000, 1),
    "baseline": number("Baseline", 0),
    "operation": select(
        "Operation",
        "savgol=Savitzky–Golay|mean=Moving average|median=Moving median|derivative=Derivative|integral=Cumulative integral",
    ),
    "window": number("Window", 5, 1, 100000, 2),
    "order": number("Order", 2, 0, 12, 1),
    "alternative": select("Alternative", "two-sided=Two-sided|less=First is lower|greater=First is higher"),
    "reference": number("Reference", 0),
    "iterations": number("Repetitions", 9999, 100, 100000, 1),
    "seed": number("Random seed", 42, 0, 2147483647, 1),
    "statistic": select("Estimate", "mean=Mean|median=Median|sd=SD"),
    "posthoc": select(
        "Follow-up tests",
        "none=None|pairwise=All pairs|control=Against first|tukey=Tukey–Kramer|games=Games–Howell|dunnett=Dunnett|dunn=Dunn",
    ),
    "slopes": select("Slopes", "common=Common across groups|separate=One per group"),
    "anchorX": select("Reference point", "mean=Mean of X|custom=Choose a value"),
    "randomSlope": check("Allow subject-specific slopes"),
    "contrastFactor": select(
        "Compare levels of",
        "first=First factor|second=Second factor|third=Third factor|fourth=Fourth factor|fifth=Fifth factor|sixth=Sixth factor|seventh=Seventh factor|all=All factors",
    ),
    "compareAt": select(
        "Compare", "simple=Within each combination|marginal=Marginal means|cells=All cell means"
    ),
    "contrastSet": select(
        "Contrasts",
        "all=All pairs|control=Against first level|adjacent=Consecutive pairs|planned=Choose comparisons…|none=No pairwise tests",
    ),
    "family": select(
        "Comparison families",
        "study=Across all contrasts|slice=Within each comparison set|factor=Within each factor|named=By name in the plan",
    ),
    "dfMethod": select("Inference", "wald=Large-sample Wald|kr=Kenward–Roger|sat=Satterthwaite"),
    "nestedInference": select(
        "Inference", "classic=Balanced ANOVA|kr=REML · Kenward–Roger|sat=REML · Satterthwaite"
    ),
    "estimateMethod": select("Estimation", "reml=Restricted maximum likelihood|ml=Maximum likelihood"),
    "modelTerms": select(
        "Model terms",
        "all=All interactions|main=Main effects|two=Through two-way interactions|three=Through three-way interactions",
    ),
    "ssType": select("Sums of squares", "2=Type II|3=Type III|1=Type I"),
    "split": number("Columns in A", 3, 2, 118, 1),
    "yates": check("Yates correction for 2 × 2"),
    "probability": number("Probability", 0.5, 0, 1),
    "probabilityB": number("Probability B", 0.65, 0, 1),
    "intercept": check("Fit an intercept", True),
    "band": select("Intervals", "confidence=Confidence band|prediction=Prediction band|none=None"),
    "degree": number("Polynomial degree", 2, 1, 6, 1),
    "varianceRatio": number("Variance ratio Y / X", 1, 1e-10, 1e10),
    "smoother": select("Method", "pchip=Monotone cubic|linear=Linear|cubic=Cubic spline|lowess=LOWESS"),
    "span": number("LOWESS fraction", 0.5, 0.01, 1),
    "equation": select(
        "Model",
        "exp_decay=Exponential decay|exp_rise=Exponential rise|exp_zero=Rise from zero|exponential=Exponential growth|biphasic=Two-phase decay|saturation=Michaelis–Menten|saturation_offset=Saturation with baseline|logistic4=Logistic · 4 parameters|hill4=Hill · 4 parameters|hill3=Hill · 3 parameters|gaussian=Gaussian|power=Power law|logarithm=Logarithmic|gompertz=Gompertz|weibull=Weibull|sine=Sinusoidal"
        + "".join("|" + k + "=" + m["title"] for k, m in MODELS.items()),
    ),
    "initial": vector("Initial values"),
    "lower": vector("Lower bounds"),
    "fixed": vector("Fixed values"),
    "curveWidth": number("Columns per curve", 1, 1, 255, 1),
    "curveObservations": select(
        "Fit to", "values=Individual values|row=Mean of each row|level=Mean at each X"
    ),
    "curveDisplay": select(
        "Show observations", "values=Individual values|summary=Summary at each X|both=Values and summaries|none=Curves only"
    ),
    "seriesReview": number("Diagnostic curve", 1, 1, 16, 1),
    "fitShare": check("Share selected parameters"),
    "fitSD": check("Use a column of measurement SD"),
    "shared": dict(label="Share across curves", type="parameters", default="all"),
    "curveCompare": check("Compare with separate fits", True),
    "formula": dict(label="Equation for y", type="formula", default="c + A*exp(-k*x)"),
    "plotFormula": dict(label="Equation for y", type="formula", default="A * sin(x) * exp(-k*x)"),
    "xLow": number("First X", 0),
    "xHigh": number("Last X", 10),
    "steps": number("Sample points", 300, 2, 10000, 1),
    "xLog": check("Geometric X spacing"),
    "curveWeights": select(
        "Weights", "equal=Equal or supplied SD|relative=1 / observed Y²|poisson=1 / observed Y"
    ),
    "curveLoss": select(
        "Loss", "linear=Least squares|soft_l1=Soft L1|huber=Huber|cauchy=Cauchy|arctan=Arctangent"
    ),
    "lossScale": number("Robust loss scale", 1, 1e-12, 1e12),
    "profile": check("Profile parameter intervals"),
    "upper": vector("Upper bounds"),
    "parameters": vector("Parameters"),
    "eventView": select(
        "Plot", "survival=Survival probability|event=Event probability|nelson=Nelson–Aalen hazard"
    ),
    "curveCI": check("Show pointwise confidence bands"),
    "censorTicks": check("Mark censored observations", True),
    "pairSurvival": check("Pairwise group tests"),
    "tau": number("Time limit · 0 for shared follow-up", 0, 0),
    "weighting": select(
        "Compare groups",
        "logrank=Log-rank|gb=Gehan–Breslow|tw=Tarone–Ware|peto=Peto–Peto|fh=Fleming–Harrington",
    ),
    "scoreWeights": select(
        "Compare test weights",
        "none=Primary only|standard=Add log-rank and Gehan–Breslow|all=All five tests",
    ),
    "scorePath": check("Show cumulative scores at event times"),
    "fhEarly": number("Early weight · ρ", 1, 0, 10),
    "fhLate": number("Late weight · γ", 0, 0, 10),
    "survivalTimes": vector("Read survival at times"),
    "incidenceTimes": vector("Read incidence at times"),
    "cifCause": number("Event of interest · 0 for all", 0, 0, 12, 1),
    "stateCharts": check("Plot stacked state probabilities"),
    "grayTest": select("Compare curves", "none=Off|global=Gray’s test|pairs=Gray’s test and pairs"),
    "grayPower": number("Weight exponent · ρ", 0, 0, 5),
    "grayStrata": check("Stratum before groups"),
    "cifCompare": select("Compare at selected times", "none=Off|first=Against first group|all=All pairs"),
    "timePercentiles": vector("Event time percentiles"),
    "reverseKM": check("Estimate potential follow-up"),
    "scoreTrend": check("Test trend in group order"),
    "survivalScores": vector("Scores in group order"),
    "hazardRatio": select("Hazard ratios", "none=Off|cox=Group Cox models|score=One-step log-rank estimate"),
    "coxData": select(
        "Columns after event",
        "simple=Predictors|stratified=Stratum, predictors|delayed=Entry time, predictors|delayed_strata=Entry time, stratum, predictors",
    ),
    "predictors": select(
        "Predictor types",
        "auto=Detect text categories|numeric=Numeric only|firstFactor=First predictor is categorical",
    ),
    "uncertainty": select("Standard errors", "model=Model-based|robust=Robust HC0|pearson=Pearson scale"),
    "exposure": check("Exposure before counts"),
    "dispersion": number("Dispersion α", 1, 1e-8, 1e6),
    "binLink": select("Link", "logit=Logit|probit=Probit|cloglog=Complementary log–log"),
    "geeFamily": select(
        "Family", "gaussian=Gaussian|binomial=Binomial · logit|poisson=Poisson · log|gamma=Gamma · log"
    ),
    "workingCorrelation": select("Within clusters", "exchangeable=Exchangeable|independent=Independent"),
    "ordinalLink": select("Link", "logit=Logit|probit=Probit"),
    "decision": number("Classification threshold", 0.5),
    "calibrationBins": number("Number of bins", 8, 2, 100, 1),
    "binStrategy": select("Binning", "uniform=Equal widths|quantile=Quantiles"),
    "normalization": select(
        "Heatmap",
        "none=Counts|true=Fraction of actual class|pred=Fraction of predicted class|all=Fraction of total",
    ),
    "kappaWeight": select("Cohen κ", "none=Unweighted|linear=Linear weights|quadratic=Quadratic weights"),
    "schoenfeld": check("Plot Schoenfeld residuals"),
    "ties": select("Tied events", "efron=Efron|breslow=Breslow"),
    "powerTest": select("Design", "independent=Independent t test|paired=Paired t test|anova=One-way ANOVA"),
    "power": number("Target power", 0.8, 0.1, 0.9999),
    "effect": number("Effect size", 0.5, 0.005, 25),
    "groups": number("Groups", 3, 1, 20, 1),
    "sampleSize": number("Sample size", 30, 2, 10000, 1),
    "distribution": select(
        "Distribution",
        "normal=Normal|lognormal=Lognormal|poisson=Poisson|exponential=Exponential|uniform=Uniform|binomial=Binomial",
    ),
    "center": number("Mean or probability", 0),
    "spread": number("SD, half range or trials", 1),
    "noise": number("Noise SD", 0, 0),
    "donut": check("Open center", True),
    "cluster": check("Cluster rows and columns"),
    "connect": check("Connect observations", True),
    "showData": check("Show individual values", True),
    "barMode": select("Bars", "bar=Grouped|horizontal=Horizontal|stack=Stacked|percent=100% stacked"),
    "intervalStyle": select(
        "Display", "band=Ribbon|lineerror=Connected error bars|error=Error bars|forest=Forest plot"
    ),
    "changeThreshold": number("Log₂ threshold", 1, 0),
    "pThreshold": number("Probability threshold", 0.05, 1e-100, 1),
    "topLabels": number("Number of labels", 6, 0, 40, 1),
    "bandwidth": select("Bandwidth", "scott=Scott|silverman=Silverman"),
}

CONTROLS["secondModel"] = {**CONTROLS["equation"], "label": "Second model", "default": "line"}
# Names that users search for in graphs, papers and statistical software.
ALIASES = {
    "xy": "scatter plot scatterplot area line graph smoothing lollipop steps staircase time series",
    "replicates": "x y error bars mean sem sd replicates grouped summary asymmetric confidence limits",
    "dotplot": "strip plot scatter one way individual points summary",
    "meanbar": "bar graph histogram of means columns error bars sd sem",
    "boxplot": "box and whisker median iqr",
    "violin": "kernel density distribution KDE",
    "before_after": "paired connected matched slopegraph spaghetti",
    "bars": "grouped stacked bar graph 100 percent",
    "bubble": "size scale xyz scatter",
    "intervals": "forest plot error bars band CI",
    "pie": "doughnut donut slices proportions",
    "qq": "q q quantile quantile normality",
    "describe": "descriptive statistics column statistics median percentiles range SEM standard deviation SD CV",
    "row_summary": "row means totals group by row",
    "outliers": "grubbs mad iqr",
    "correlation": "correlogram pearson kendall spearman rank matrix heat map",
    "distribution": "frequency histogram ECDF cumulative distribution",
    "normality": "Gaussian Shapiro Wilk d'Agostino Pearson normal distribution",
    "adjust": "multiple comparisons false discovery rate FDR q values benjamini hochberg bonferroni",
    "auc": "area under the curve integral trapezoid",
    "pca": "principal components dimensionality reduction loadings scores eigenvalues",
    "reshape": "stack unstack columns long wide transpose prune swap ratio difference fractions reshape grouped adjacent blocks survival event censoring",
    "transform": "log normalize center standardize z score percentages scaling baseline fold change",
    "smooth": "savitzky golay moving average derivative integral",
    "one_sample": "one sample t test ttest",
    "student": "unpaired t test ttest equal variances independent two sample",
    "welch": "unpaired t test ttest unequal variances independent two sample",
    "paired": "paired t test ttest dependent matched",
    "mann_whitney": "rank sum ranksum u test nonparametric independent wilcoxon",
    "signed_rank": "wilcoxon one sample nonparametric",
    "wilcoxon": "signed rank paired nonparametric",
    "permutation": "randomization test resampling",
    "bootstrap": "resampling confidence interval",
    "multi_t": "multiple t tests ttest FDR",
    "anova": "one way ordinary ANOVA post hoc Tukey Kramer Dunnett Games Howell",
    "repeated": "one way repeated measures ANOVA within subjects paired Mauchly sphericity Huynh Feldt Greenhouse Geisser",
    "welch_anova": "one way ANOVA post hoc Games Howell unequal variance",
    "factorial": "two way three way ANOVA interaction fixed effects",
    "split_plot": "two way three way repeated measures ANOVA mixed design Mauchly sphericity Huynh Feldt Greenhouse Geisser",
    "crossed_split": "three way repeated measures ANOVA mixed design crossed split plot Mauchly sphericity Huynh Feldt Greenhouse Geisser",
    "within": "two way three way repeated measures ANOVA Mauchly sphericity Huynh Feldt Greenhouse Geisser",
    "nested": "nested t test nested one way ANOVA unequal replication unit random intercept Kenward Roger Satterthwaite",
    "mixed": "mixed effects model repeated measures random intercept REML Kenward Roger Satterthwaite",
    "mixed_factorial": "mixed effects model repeated measures random intercept REML Kenward Roger Satterthwaite",
    "longitudinal": "time series linear mixed effects random slope repeated measures Kenward Roger Satterthwaite",
    "kruskal": "nonparametric one way ANOVA multiple comparisons Dunn rank",
    "friedman": "nonparametric repeated measures ANOVA",
    "contingency": "fisher exact chi square chisquare odds ratio risk categorical 2x2",
    "goodness": "observed expected proportions G test chi square counts goodness of fit theoretical distribution exact binomial multinomial",
    "bland_altman": "mean difference agreement limits bias",
    "icc": "intraclass correlation raters reliability agreement",
    "roc": "diagnostic classifier sensitivity specificity AUC AUROC receiver operating characteristic",
    "precision_recall": "classification AUPRC AP average precision classifier",
    "threshold": "accuracy f1 score recall sensitivity specificity classifier cut off",
    "calibration": "reliability diagram probabilities Brier classifier",
    "confusion": "classification heatmap matrix accuracy recall precision classifier",
    "prediction": "performance RMSE MAE R squared metric error machine learning",
    "cox": "proportional hazards survival hazard ratio",
    "survival": "Kaplan Meier log rank KM time to event follow-up reverse Kaplan Meier hazard ratio Cox Gehan Breslow Peto Fleming Harrington trend survival quantiles median",
    "rmst": "restricted mean survival time",
    "competing": "cumulative incidence competing risks Aalen Johansen Gray test state probabilities subdistribution competing events",
    "linear": "simple linear regression trendline ordinary least squares OLS",
    "ordinal": "ordered logistic probit regression",
    "multiple": "multivariable linear regression OLS",
    "poisson": "GLM count rate incidence",
    "negative_binomial": "GLM count overdispersion generalized linear model",
    "binary_link": "GLM binomial binary logistic regression probit",
    "gamma": "GLM generalized linear model positive continuous",
    "grouped_logit": "GLM binomial proportions successes trials",
    "gee": "clustered correlated regression repeated measures generalized estimating equations",
    "formula_fit": "user defined equation formula custom regression",
    "fit_series": "independent regressions separate curves replicates grouped XY subcolumns unshared parameters curve fits individual values per series",
    "global_fit": "shared nonlinear fit across data sets",
    "fit_groups": "grouped nonlinear fit multiple variables long form global fit share parameters factors",
    "formula_groups": "custom equation multiple factors long format fit groups nonlinear shared regression",
    "constrained": "bounds starting values fixed estimates",
    "curve_compare": "AICc extra sum of squares models",
    "fit_standard": "unknown interpolate calibration curve",
    "function": "plot equation draw custom formula",
    "power": "sample size planning",
}

category_plots.register(CONTROLS, ALIASES, select, number, check, vector)
charts.register(CONTROLS, ALIASES, select, number, check, vector)
displays.register(CONTROLS, ALIASES, select, number, check, vector)
multiview.register(CONTROLS, ALIASES, select, number, check, vector)
flows.register(CONTROLS, ALIASES, select, number, check, vector)
spatial_views.register(CONTROLS, ALIASES, select, number, check, vector)
position_maps.register(CONTROLS, ALIASES, select, number, check, vector)
preparation.register(CONTROLS, ALIASES, select, number, check, vector)
counts.register(CONTROLS, ALIASES, select, number, check, vector)
extended_tests.register(CONTROLS, ALIASES, select, number, check, vector)
planning.register(CONTROLS, ALIASES, select, number, check, vector)
clustering.register(CONTROLS, ALIASES, select, number, check, vector)
components.register(CONTROLS, ALIASES, select, number, check, vector)
prediction.register(CONTROLS, ALIASES, select, number, check, vector)
evidence.register(CONTROLS, ALIASES, select, number, check, vector)
diagnostics.register(CONTROLS, ALIASES, select, number, check, vector)
peaks.register(CONTROLS, ALIASES, select, number, check, vector)
spectral.register(CONTROLS, ALIASES, select, number, check, vector)
temporal.register(CONTROLS, ALIASES, select, number, check, vector)
probability.register(CONTROLS, ALIASES, select, number, check, vector)
multivariate.register(CONTROLS, ALIASES, select, number, check, vector)
lifetime.register(CONTROLS, ALIASES, select, number, check, vector)
agreement.register(CONTROLS, ALIASES, select, number, check, vector)
model_checks.register(CONTROLS, ALIASES, select, number, check, vector)
model_terms.register(CONTROLS, ALIASES, select, number, check, vector)
hazard.register(CONTROLS, ALIASES, select, number, check, vector)
subdistribution.register(CONTROLS, ALIASES, select, number, check, vector)
association.register(CONTROLS, ALIASES, select, number, check, vector)
simulation.register(CONTROLS, ALIASES, select, number, check, vector)
curve_selection.register(CONTROLS, ALIASES, select, number, check)
curve_readings.register(CONTROLS, ALIASES, METHODS)
curve_bootstrap.register(CONTROLS, ALIASES, METHODS, select, number, check)
curve_omission.register(CONTROLS, ALIASES, METHODS, select, number)
event_profiles.register(CONTROLS, METHODS, ALIASES, select, check, vector)
directions.register(CONTROLS, ALIASES, select, number)
roles.register(METHODS)
category_order.register(CONTROLS, METHODS)
contrast_plans.register(CONTROLS, METHODS, select, number)

# Each graph lives in one gallery family. The same names are available over MCP.
GALLERY = {
    "XY and trends": "xy replicates replicates_long bubble color_scatter color_bubble sequence_plot candles rank function vector_field parallel_plot biplot dual_axis combo",
    "Compare groups": "dotplot meanbar grouped_values paired_values color_strip bars long_groups nested_scatter before_after paired_change dumbbell",
    "Distributions": "boxplot violin beeswarm raincloud density_plot ridge hist cumulative qq",
    "Intervals and change": "intervals forest summary_columns error_xy quantile_band residuals_plot waterfall floating gantt butterfly tornado",
    "Parts of a whole": "pie rings waffle stack_area treemap sunburst stage_funnel ternary",
    "Circular profiles": "radar polar rose polar_area radial_bars",
    "Matrices and maps": "heatmap sparse_map factor_map plate_map plate_grid volcano cluster_map distance_map dot_matrix correlogram scatter_matrix",
    "Flows and sets": "sankey alluvial chord network_map arc_graph venn upset mosaic",
    "Spatial and density": "scatter3d color_3d trajectory3d surface3d bars3d vectors3d ridges3d contours density_contours hexbin bins2d",
}
DATA_GALLERY = {
    "Calculate and scale": "calculate transform normalize baseline fractions concentration date_values",
    "Organize tables": "select_rows clean_rows sort_rows summarize_by pivot_table unpivot thin_rows swap_xy reshape",
    "Fill and interpolate": "fill_missing bin_xy resample_xy smooth",
}
for category, names in {**GALLERY, **DATA_GALLERY}.items():
    for key in names.split():
        require("category" not in METHODS[key], "Duplicate gallery entry: " + key)
        METHODS[key]["category"] = category

for name, meta in METHODS.items():
    keywords = ALIASES.get(name, "")
    if "contrastPlan" in meta["controls"]:
        keywords += " planned comparisons weighted contrasts difference in differences simultaneous intervals"
    if "equation" in meta["controls"]:
        keywords += " dose response EC50 IC50 " + " ".join(v for k, v in CONTROLS["equation"]["choices"])
    if keywords:
        meta["keywords"] = keywords
    if name in {
        "welch",
        "paired",
        "student",
        "mann_whitney",
        "wilcoxon",
        "sign",
        "permutation",
        "anova",
        "brown_forsythe",
        "welch_anova",
        "kruskal",
        "repeated",
        "friedman",
        "variance",
        "one_sample",
        "signed_rank",
    }:
        meta["controls"] = [
            *dict.fromkeys([*meta["controls"], "groupGraph", "error", "showData", "confidence", "bandwidth"])
        ]
    require(all(c in CONTROLS for c in meta["controls"]), name)
    if "posthoc" in meta["controls"]:
        meta.setdefault("choices", {}).update(
            {
                "posthoc": ["none", "pairwise", "control"]
                + (
                    ["dunn"]
                    if name == "kruskal"
                    else []
                    if name in ("friedman", "repeated")
                    else ["tukey", "games", "dunnett"]
                )
                + (["planned"] if "contrastPlan" in meta["controls"] else [])
            }
        )
    if "contrastFactor" in meta["controls"] and name != "factorial":
        meta.setdefault("choices", {})["contrastFactor"] = ["first", "second", "third", "all"]
    if name == "interpolate":
        meta["choices"] = {"smoother": ["pchip", "linear"]}


def sample(name):
    """Deterministic synthetic data for previews, examples and regression checks."""
    require(name in METHODS, "Unknown example.")
    design = METHODS[name]["design"]
    rng = np.random.default_rng(42)
    custom = (
        category_plots.sample(name, rng)
        or charts.sample(name, rng)
        or displays.sample(name, rng)
        or directions.sample(name, rng)
        or multiview.sample(name, rng)
        or flows.sample(name, rng)
        or spatial_views.sample(name, rng)
        or position_maps.sample(name, rng)
        or preparation.sample(name, rng)
        or counts.sample(name, rng)
        or extended_tests.sample(name, rng)
        or planning.sample(name, rng)
        or simulation.sample(name, rng)
        or clustering.sample(name, rng)
        or components.sample(name, rng)
        or prediction.sample(name, rng)
        or evidence.sample(name, rng)
        or diagnostics.sample(name, rng)
        or peaks.sample(name, rng)
        or spectral.sample(name, rng)
        or temporal.sample(name, rng)
        or probability.sample(name, rng)
        or multivariate.sample(name, rng)
        or lifetime.sample(name, rng)
        or agreement.sample(name, rng)
        or model_terms.sample(name, rng)
        or association.sample(name, rng)
        or curve_selection.sample(name, rng)
    )
    if custom:
        h, rows = custom
        return clean(dict(headers=h, rows=rows))
    groups = [
        [4, 7, 10],
        [3, 5, 8],
        [6, 9, 13],
        [7, 7, 9],
        [4, 6, 12],
        [5, 11, 15],
        [9, 8, 11],
        [6, 9, 11],
        [5, 10, 14],
        [7, 12, 12],
    ]
    h = ["Control", "Group B", "Group C"]
    rows = groups
    if design in ("xy", "weighted", "replicates", "interval", "bubble"):
        h = ["Time", "Response"]
        rows = [[i, y] for i, y in enumerate([8, 10, 9, 15, 13, 16, 19, 21, 24, 23, 26, 28])]
        if design == "replicates":
            h = ["Time", "Replicate 1", "Replicate 2", "Replicate 3"]
            rows = [[i, y, y + rng.normal(), y + rng.normal()] for i, y in rows]
        if design == "interval":
            h += ["Lower", "Upper"]
            rows = [[i, y, y - 2, y + 2] for i, y in rows]
        if design in ("bubble", "weighted"):
            h += ["Area" if design == "bubble" else "Weight"]
            rows = [[i, y, 1 + i % 4] for i, y in rows]
    if design == "curve":
        h = ["Time", "Response"]
        rows = [[i, 2 + 8 * np.exp(-0.4 * i) + rng.normal(0, 0.15)] for i in range(13)]
    if design == "fit_groups":
        h = ["Time", "Response", "Series", "Condition"]
        rows = [
            [
                t,
                2 + (8 + 2 * j) * np.exp(-(0.32 + 0.26 * k) * t) + rng.normal(0, 0.1),
                "Series " + chr(65 + j),
                "Control" if k == 0 else "Test",
            ]
            for j in range(2)
            for k in range(2)
            for t in np.linspace(0, 12, 16)
        ]
    if design == "global_fit":
        h = ["Time", "Control", "Treatment"]
        rows = [
            [i, *[2 + 8 * np.exp(-rate * i) + rng.normal(0, 0.12) for rate in (0.32, 0.65)]]
            for i in np.linspace(0, 12, 25)
        ]
    if design == "fit_standard":
        h = ["X", "Reading", "Unknown Y"]
        rows = [
            [i, 2 + 8 * np.exp(-0.4 * i) + rng.normal(0, 0.04), [4, 6, 9, 15][i] if i <= 3 else None]
            for i in range(13)
        ]
    if design == "function":
        h = ["x"]
        rows = [[i] for i in range(11)]
    if design == "calibration":
        h = ["X", "Reading", "Unknown Y"]
        rows = [[i, i**1.5 + 1, u] for i, u in enumerate([2.5, 5.1, 10.4, None, None, None])]
    if design == "categories":
        h = ["Category", "Control", "Group B", "Group C"]
        rows = [[k, *r] for k, r in zip(["North", "East", "South", "West"], groups)]
    if design == "factorial":
        h = ["Condition", "Time", "Signal"]
        rows = [
            ["AB"[i], ["Early", "Late"][j], 2 * i + 1.5 * j + v]
            for i in range(2)
            for j in range(2)
            for v in rng.normal(3, 0.8, 4)
        ]
    if design == "within":
        h = ["Subject", "Condition", "Time", "Signal"]
        rows = [
            [k + 1, "AB"[i], ["Early", "Late"][j], 2 * i + 1.5 * j + k * 0.25 + rng.normal(3, 0.8)]
            for k in range(7)
            for i in range(2)
            for j in range(2)
        ]
    if design == "ancova":
        h = ["Group", "Baseline", "Change"]
        rows = [
            ["ABC"[i], x, 2.4 + x * 0.55 + i * 1.1 + rng.normal(0, 0.8)]
            for i in range(3)
            for x in rng.normal(3 + i, 1.3, 17)
        ]
    if design == "longitudinal":
        h = ["Participant", "Group", "Day", "Value"]
        rows = []
        for i in range(46):
            r = rng.normal(0, 1.2)
            v = rng.normal(0, 0.33)
            for x in range(6):
                rows.append(
                    [i + 1, ["A", "B"][i % 2], x, 4 + r + (0.48 + v + 0.44 * (i % 2)) * x + rng.normal(0, 0.55)]
                )
    if design == "crossed_split":
        h = ["Participant", "Site", "Group", "Visit", "Score"]
        rows = []
        for i in range(44):
            g, s = i % 2, i // 2 % 2
            delta = rng.normal(0, 1.4)
            for k, visit in enumerate(["Baseline", "Week 2", "Week 4", "Week 6"]):
                rows.append(
                    [
                        i + 1,
                        ["North", "South"][s],
                        "AB"[g],
                        visit,
                        8
                        + delta
                        + 0.7 * k
                        + 0.7 * g * k
                        - 0.8 * s * g * k
                        + 0.4 * s
                        + rng.normal(0, 0.5 + 0.14 * k),
                    ]
                )
    if design == "split_plot":
        h = ["Participant", "Group", "Visit", "Score"]
        rows = []
        for i in range(32):
            delta = rng.normal(0, 1.8)
            for k, visit in enumerate(["Baseline", "Week 2", "Week 4"]):
                rows.append(
                    [
                        i + 1,
                        ["A", "B"][i % 2],
                        visit,
                        8 + delta + 0.7 * k + 1.1 * (i % 2) * k + rng.normal(0, 0.6),
                    ]
                )
    if design == "nested":
        h = ["Group", "Unit", "Measurement"]
        rows = [
            ["AB"[j], i + 1, 3 * j + i + u] for j in range(2) for i in range(5) for u in rng.normal(3, 0.5, 3)
        ]
    if design == "mixed":
        h = ["Subject", "Time", "Response"]
        rows = [[i + 1, "ABC"[j], i + j + v] for i in range(12) for j, v in enumerate(rng.normal(1, 0.75, 3))]
    if design == "multi":
        h = ["A1", "A2", "A3", "B1", "B2", "B3"]
        rows = [[*r, *u] for r, u in zip(groups, groups[::-1])]
    if design == "counts":
        h = ["Event", "No event"]
        rows = [[12, 22], [26, 10]]
    if design == "binary":
        h = ["Event"]
        rows = [[int(i % 4 != 0)] for i in range(40)]
    if design == "goodness":
        h = ["Observed", "Expected"]
        rows = [[12, 20], [19, 20], [29, 20]]
    if design == "pvalues":
        h = ["p"]
        rows = [[v] for v in [0.002, 0.041, 0.019, 0.0001, 0.35, 0.09, 0.11, 0.73]]
    if design == "volcano":
        h = ["Log₂ change", "p", "Label"]
        rows = [
            [x, 10 ** (-abs(x) * 1.3 - rng.uniform(0, 1)), f"M{i + 1}"]
            for i, x in enumerate(rng.normal(0, 1.3, 100))
        ]
    if design == "roc":
        h = ["Class", "Model A", "Model B"]
        rows = [[i % 2, rng.normal(i % 2, 0.6), rng.normal(i % 2, 1)] for i in range(50)]
    if design == "poisson":
        h = ["Group", "Duration", "Count"]
        rows = [
            ["ABC"[i % 3], x, int(rng.poisson(np.exp(1 + 0.36 * x + 0.15 * (i % 3))))]
            for i, x in enumerate(rng.uniform(0.25, 2.4, size=96))
        ]
    if design == "trials":
        h = ["Score", "Successes", "Total"]
        rows = [[x, int(rng.binomial(18, 1 / (1 + np.exp(-0.9 * x)))), 18] for x in np.linspace(-3, 3, 32)]
    if design == "gamma":
        h = ["Distance", "Duration"]
        rows = [[x, rng.gamma(5, np.exp(0.6 * x))] for x in rng.uniform(0.1, 2.1, 96)]
    if design == "gee":
        h = ["Cluster", "Position", "Response"]
        rows = []
        for i in range(40):
            shift = rng.normal()
            rows.extend([[i + 1, j, shift + 0.55 * j + rng.normal(0, 0.6)] for j in range(5)])
    if design == "ordinal":
        h = ["Score", "Rating"]
        rows = [[x, int(np.digitize(x + rng.logistic(), [-1.2, 0.25, 1.3])) + 1] for x in rng.normal(size=160)]
    if design == "probability":
        h = ["Class", "Model A", "Model B"]
        rows = []
        for i in range(220):
            score = rng.normal()
            rows.append(
                [
                    int(rng.random() < 1 / (1 + np.exp(-score))),
                    1 / (1 + np.exp(-score)),
                    1 / (1 + np.exp(-1.6 * score + rng.normal())),
                ]
            )
    if design == "labels":
        h = ["Observed", "Predicted"]
        rows = [
            ["ABCDE"[i % 5], "ABCDE"[i % 5] if rng.random() < 0.74 else "ABCDE"[int(rng.integers(0, 5))]]
            for i in range(180)
        ]
    if design == "predictions":
        h = ["Observed", "Model A", "Model B"]
        rows = [
            [v, v + rng.normal(0, 0.35), v * 0.85 + 0.3 + rng.normal(0, 0.7)] for v in rng.normal(3, 1.3, 96)
        ]
    if design == "ratings":
        h = ["Rater 1", "Rater 2", "Rater 3"]
        rows = [
            [v + rng.normal(0, 0.75), v + rng.normal(0.5, 0.75), v + rng.normal(-0.5, 0.75)]
            for v in rng.normal(4, 1.3, 22)
        ]
    if design == "logistic":
        h = ["Score", "Outcome"]
        rows = [[x, int(rng.random() < 1 / (1 + np.exp(-x)))] for x in rng.normal(0, 1.15, 60)]
    if design == "competing":
        h = ["Time", "Event code", "Group"]
        rows = [[int(rng.integers(1, 21)), int(rng.integers(0, 3)), "AB"[i % 2]] for i in range(90)]
    if design == "fineGray":
        h = ["Time", "Event code", "Group", "Score"]
        rows = []
        for i in range(120):
            score = rng.normal()
            group = i % 2
            outcome = rng.exponential(17 * np.exp(-0.4 * score + 0.52 * group))
            alternative = rng.exponential(24 * np.exp(0.27 * score - 0.46 * group))
            end = rng.uniform(6, 30)
            time = min(outcome, alternative, end)
            rows.append([int(time) + 1, 0 if time == end else 1 if time == outcome else 2, "AB"[group], score])
    if design == "coxIntervals":
        h = ["Subject", "Start", "Stop", "Event", "Score", "Group"]
        rows = []
        for i in range(72):
            value = rng.normal()
            group = "AB"[i % 2]
            end = int(rng.integers(3, 25))
            for start in range(0, end, 8):
                stop = min(start + 8, end)
                value += 0.4 * rng.normal()
                event = int(stop == end and rng.random() > 0.3)
                rows.append([f"S{i + 1:02d}", start, stop, event, value, group])
    if design in ("cox", "survival"):
        h = ["Time", "Event", "Group" if design == "survival" else "Score"]
        rows = [
            [
                int(rng.integers(1, 20)) + 3 * (i % 2),
                int(rng.random() > 0.25),
                "AB"[i % 2] if design == "survival" else rng.normal(),
            ]
            for i in range(48)
        ]
    k = min(len(h), METHODS[name]["max"])
    return clean(
        {
            "headers": h[:k],
            "rows": [
                [round(float(v), 6) if isinstance(v, (float, np.floating)) else v for v in r[:k]] for r in rows
            ],
        }
    )


def analysis_catalog():
    return dict(
        methods=[
            {**entry, **({"facets": facets.guide(key)} if key in facets.METHODS else {})}
            for key, entry in METHODS.items()
        ],
        panelExample=facets.sample(),
        controls=CONTROLS,
        sheetFunctions=preparation.FUNCS,
        sheetGuide=preparation.GUIDE,
        windows={
            "functions": sorted(preparation.worksheet_windows.SUMMARY),
            "conditional": sorted(preparation.worksheet_windows.CONDITIONAL),
            "examples": preparation.worksheet_windows.EXAMPLES,
            "guide": preparation.worksheet_windows.HELP,
        },
        equations=EQUATIONS,
        curveGallery=curve_selection.META,
        curveGuide=curve_selection.GUIDE,
        functions=list(FUNCTIONS),
        expressionGuide="Write a numeric expression in x with +, −, *, /, ^, pi, e, parentheses and listed functions. Up to 10 parameter names, in order of first use. E.g. c+A*exp(-k*x).",
        parameterOrder={
            "exp_decay": "Start, Plateau, k",
            "exp_rise": "Start, Plateau, k",
            "exp_zero": "Plateau, k",
            "exponential": "A, k",
            "biphasic": "Plateau, A, k1, B, k2",
            "saturation": "Top, K",
            "saturation_offset": "Offset, Top, K",
            "logistic4": "Bottom, Top, Midpoint, Slope",
            "hill4": "Bottom, Top, K, h",
            "hill3": "Top, K, h",
            "gaussian": "Offset, Amplitude, Center, SD",
            "power": "A, b",
            "logarithm": "Intercept, Slope",
            "gompertz": "Bottom, Top, Midpoint, k",
            "weibull": "Plateau, Scale, Shape",
            "sine": "Offset, Amplitude, Frequency, Phase",
            **{k: ", ".join(m["names"]) for k, m in MODELS.items()},
        },
    )


def analyze(body):
    if isinstance(body, dict) and isinstance(body.get("options"), dict) and "facet" in body["options"]:
        return facets.analyze(body, analyze)
    analysis = Analysis(body)
    allowed = set(analysis.meta["controls"]) | {"columns"}
    unexpected = set(analysis.options) - allowed
    require(not unexpected, "Unsupported setting(s): " + ", ".join(sorted(unexpected)))
    for k in analysis.meta["controls"]:
        if k not in analysis.options:
            continue
        control = CONTROLS[k]
        val = analysis.options[k]
        if control["type"] == "check":
            require(isinstance(val, bool), control["label"] + " must be true or false.")
        if control["type"] == "number":
            value = finite(val, control["label"])
            lo, hi = control["min"], control["max"]
            require(
                (lo is None or value >= lo) and (hi is None or value <= hi),
                "Check " + control["label"] + " range.",
            )
            if control["step"] != "any":
                require(value.is_integer(), "Enter an integer for " + control["label"])
        if control["type"] == "vector":
            require(
                isinstance(val, (str, list)) and len(val) <= 500,
                control["label"] + " requires a short list of numbers.",
            )
        if control["type"] == "sheetExpression":
            require(
                isinstance(val, str) and 1 <= len(val) <= control["maximum"], "Enter a valid worksheet formula."
            )
        if control["type"] == "modelTerms":
            require(isinstance(val, str) and 1 <= len(val) <= 1800, "Use a model list up to 1,800 characters.")
        if control["type"] == "modelColumn":
            require(isinstance(val, str) and (val in ("auto", "none") or len(val) == 1), "Choose a predictor.")
        if control["type"] == "modelCoding":
            require(
                isinstance(val, dict) and len(val) <= 26, "Supply categorical reference levels as an object."
            )
        if control["type"] == "classLabel":
            require(isinstance(val, str) and len(val) <= control["maximum"], "Choose a response class.")
        if control["type"] == "formula":
            require(isinstance(val, str) and 1 <= len(val) <= 320, "Enter a formula up to 320 characters.")
        if control["type"] == "parameters":
            require(
                isinstance(val, (str, list))
                and len(val) <= 300
                and (isinstance(val, str) or all(isinstance(k, str) for k in val)),
                "Supply the names to share, or all.",
            )
        if control["type"] == "select":
            allowed = analysis.meta.get("choices", {}).get(k, [v for v, label in control["choices"]])
            require(str(val) in allowed, "Invalid option for " + control["label"])
    selector = analysis.meta.get("contrastSelector")
    if selector and analysis.opt(selector, "all") != "planned":
        require(analysis.opt("contrastPlan", {}) == {}, "Choose planned comparisons to use the supplied plan.")
    return analysis.finish()
