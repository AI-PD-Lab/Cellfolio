"""Variable assignment metadata shared by the graph editor and assistant clients."""


def register(methods):
    def fields(spec):
        result = []
        for item in spec.split("|"):
            role = {"label": item.rstrip("+?")}
            if item.endswith("?"):
                role["optional"] = True
            if item.endswith("+"):
                role["repeat"] = True
            result.append(role)
        return result

    def assign(keys, spec, control=None, **conditional):
        for k in keys.split():
            meta = methods[k]
            meta["roles"] = fields(spec)
            if control:
                meta["roleControl"] = control
                meta["roleChoices"] = {key: fields(values) for key, values in conditional.items()}

    assign("xy auc bin_xy resample_xy swap_xy smooth stack_area ridges3d", "X|Y+")
    assign("robust linear polynomial deming spline density_contours", "X|Y")
    assign("hexbin bins2d", "X|Y|Measure?")
    assign("residuals_plot", "Reference|Value+")
    assign("weighted", "X|Y|Weight")
    assign("nonlinear constrained curve_compare curve_set formula_fit", "X|Y|SD?")
    assign("interpolate", "Known X|Standard Y|Unknown Y?")
    assign(
        "fit_standard",
        "Known X|Standard Y|Unknown Y+",
        "calibrationMode",
        by_name="Known X|Standard Y|Sample|Unknown Y+",
    )
    assign("fit_groups formula_groups", "X|Y|Factor+", "fitSD", **{"true": "X|Y|SD|Factor+"})
    assign("global_fit fit_series", "Shared X|Response+")
    assign("combo", "Category|Bars|Line")
    assign("dual_axis", "X|Left Y|Right Y", "pairX", **{"true": "Left X|Left Y|Right X|Right Y"})
    assign("bars heatmap", "Category|Series+")
    assign("plate_map", "Position|Value", "plateAddress", pair="Row|Column|Value")
    assign("plate_grid sparse_map", "Row|Value+")
    assign("factor_map", "Row factor|Column factor|Value")
    assign(
        "kmeans kmedoids hierarchical gaussian_mixture density_clusters",
        "Feature+",
        "firstAsName",
        **{"true": "Row label|Feature+"},
    )
    assign(
        "parallel_analysis factor_analysis ica nmf pcoa mds tsne umap isomap diffusion kernel_pca",
        "Feature+",
        "projectionKeys",
        name="Row label|Feature+",
        group="Group|Feature+",
        both="Row label|Group|Feature+",
    )
    assign(
        "predict_numeric predict_class compare_numeric compare_class",
        "Response|Predictor+",
        "modelValidate",
        groups="Response|Subject|Predictor+",
        assigned="Response|Fold|Predictor+",
        set="Response|Train or test|Predictor+",
    )
    assign("peak_area auc_replicates", "X|Signal+", "peakBase", column="X|Baseline|Signal+")
    assign("spectrum spectrogram signal_filter", "X|Signal")
    assign("lomb", "X|Signal", "lombSD", **{"true": "X|Signal|SD"})
    assign("coherence lag_correlation", "X|Reference|Response")
    assign("partial_corr", "X|Y|Control+")
    assign("partial_matrix correlation", "Variable+")
    assign("repeated_corr", "Subject|X|Y")
    assign("compare_corr", "Shared X|Y₁|Y₂", "corrDesign", matched="X₁|Y₁|X₂|Y₂", separate="X₁|Y₁|X₂|Y₂")
    assign("autocorrelation seasonal arima holt_winters change_points sen_trend", "X|Signal")
    assign("arimax", "X|Response|Predictor+")
    assign("fit_distribution compare_distributions test_distribution", "Measurement")
    assign("peak_find", "X|Signal")
    assign("peak_fit", "X|Signal", "peakSD", **{"true": "X|Signal|SD"})
    assign("rout_curve rout_equation", "X|Y")
    assign("forest", "Label|Effect|Lower|Upper|Weight?")
    assign(
        "hotelling",
        "Group|Measurement+",
        "hotellingDesign",
        pairs="Group|Subject|Measurement+",
        one="Measurement+",
    )
    assign("manova", "Group|Outcome+")
    assign("mancova", "Group|Covariate then outcome+")
    assign(
        "permanova anosim dispersion_test",
        "Group|Measurement+",
        "withinBlock",
        **{"true": "Group|Block|Measurement+"},
    )
    assign("mantel", "Feature set A then B+", "withinBlock", **{"true": "Block|Feature set A then B+"})
    assign("meta", "Study|Estimate|SE")
    assign("meta_binary", "Study|Events A|Total A|Events B|Total B")
    assign("meta_means", "Study|Mean A|SD A|N A|Mean B|SD B|N B")
    assign("meta_correlation", "Study|Correlation|N")
    assign("meta_moderators", "Study|Estimate|SE|Moderator")
    assign("cluster_map", "Row label|Measure+")
    assign("pie", "Category|Value")
    assign("waterfall", "Category|Change")
    assign("color_scatter", "X|Y|Color|Label?")
    assign("color_bubble", "X|Y|Area|Color|Label?")
    assign("color_3d", "X|Y|Z|Color|Label?")
    assign("bubble", "X|Y|Area|Label?")
    assign("volcano", "log₂ change|Probability|Label?")
    assign("grouped_values", "Category|Response|Series?")
    assign("paired_values", "Visit|Response|Subject|Series?")
    assign("color_strip", "Category|Response|Color")
    assign("long_groups", "Category|Value")
    assign("replicates_long", "X|Series|Response")
    assign("summary_columns", "Group|Center|Lower|Upper")
    assign("error_xy", "X|Y|X low|X high|Y low|Y high")
    assign("dot_matrix", "Column|Row|Color|Size")
    assign("biplot parallel_plot", "Variable+", "byLabel", **{"true": "Group|Variable+"})
    assign("scatter3d", "X|Y|Z|Group?|Label?")
    assign("vectors3d", "X|Y|Z|dX|dY|dZ")
    assign("vector_field", "X|Y|dX|dY")
    assign(
        "direction_stats",
        "Angle+",
        "angleInput",
        components="dX|dY",
        positions="Start X|Start Y|End X|End Y",
        turns="Start angle|End angle",
    )
    assign("gantt", "Label|Start|End")
    assign("nested nested_scatter", "Group|Unit ID|Value")
    assign("factorial", "Factor+|Outcome")
    assign("within", "Subject|Within factor+|Outcome")
    assign("split_plot", "Subject|Group|Within factor+|Outcome")
    assign("crossed_split", "Subject|Between 1|Between 2|Within factor|Outcome")
    assign("mixed_factorial", "Subject|Factor+|Outcome")
    assign("mixed", "Subject|Condition|Outcome")
    assign("ancova", "Group|Covariate|Outcome")
    assign("longitudinal", "Subject|Group|Time|Outcome")
    assign(
        "student welch mann_whitney permutation paired sign wilcoxon bland_altman ratio_test variance_ratio trimmed_t",
        "A|B",
    )
    assign("equivalence", "A|B?")
    assign(
        "t_long",
        "Group|Response",
        "longT",
        **{k: "Group|Response|Subject" for k in ("paired", "wilcoxon", "sign")},
    )
    assign(
        "anova_long",
        "Group|Response",
        "longF",
        repeated="Group|Response|Subject",
        friedman="Group|Response|Subject",
    )
    assign("summary_t summary_anova", "Group?|Mean|SD or SEM|N")
    assign("proportions", "Group?|Events|Total")
    assign("proportions_trend", "Score?|Events|Total")
    assign("poisson_rates", "Group?|Events|Exposure")
    assign("two_proportions", "Events|Other")
    assign("stratified_counts", "Stratum?|A event|A other|B event|B other")
    assign("goodness", "Observed|Expected?", "gofLabels", **{"true": "Category|Observed|Expected?"})
    assign("logistic binary_link", "Predictor+|Outcome 0/1")
    assign("multiple gamma ordinal regression_models best_subsets", "Predictor+|Outcome")
    assign("poisson negative_binomial", "Predictor+|Count", "exposure", **{"true": "Predictor+|Exposure|Count"})
    assign("grouped_logit", "Predictor+|Successes|Trials")
    assign("gee", "Cluster|Predictor+|Outcome")
    assign("concordance passing_bablok", "First|Second")
    assign("bland_repeats", "Subject|First|Second")
    assign("rater_agreement kendall_w icc", "Rater+")
    assign("cronbach", "Item+")
    assign("roc precision_recall threshold", "Truth 0/1|Score+")
    assign("calibration", "Truth 0/1|Probability+")
    assign("confusion", "Observed|Predicted")
    assign("prediction", "Observed|Prediction+")
    factors = "|Group?|Factor 2?|Factor 3?|Factor 4?|Factor 5?|Factor 6?"
    assign("survival rmst", "Time|Event 0/1" + factors)
    predictors = "".join("|Predictor " + str(i) + "?" for i in range(1, 10))
    for k, outcome in [("aft", "Time|Event 0/1"), ("aft_interval", "Lower|Upper")]:
        assign(
            k,
            outcome + predictors,
            "aftEntry",
            **{"true": outcome + "|Entry" + predictors[: predictors.rfind("|")]},
        )
    assign("turnbull", "Lower|Upper")
    assign("aft_groups", "Time|Event 0/1" + factors)
    methods["aft_groups"]["groupFields"] = True
    assign(
        "competing",
        "Time|Event code" + factors,
        "grayStrata",
        **{"true": "Time|Event code|Stratum|Group|Factor 2?|Factor 3?|Factor 4?|Factor 5?"},
    )
    for k in ("survival", "rmst", "competing"):
        methods[k]["groupFields"] = True
    assign(
        "cox",
        "Time|Event 0/1|Predictor+",
        "coxData",
        stratified="Time|Event 0/1|Stratum|Predictor+",
        delayed="Time|Event 0/1|Entry|Predictor+",
        delayed_strata="Time|Event 0/1|Entry|Stratum|Predictor+",
    )
    assign(
        "cox_intervals",
        "Subject|Start|Stop|Event 0/1|Predictor+",
        "intervalStrata",
        **{"true": "Subject|Start|Stop|Event 0/1|Stratum|Predictor+"},
    )
    assign(
        "fine_gray",
        "Time|Event code|Predictor+",
        "censorGroups",
        **{"true": "Time|Event code|Censoring group|Predictor+"},
    )
    assign("pivot_table", "Row|Column|Value")
