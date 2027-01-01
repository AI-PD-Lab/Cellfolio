// Paths are curated by question and study design, never by the observed p values.
// The desktop chooser and offline assistant expose the same choices and cautions.
const AnalysisGuide = (() => {
  const paths = []
  function goal(id, title, icon, questions) {
    paths.push({
      id,
      title,
      icon,
      questions: questions.map(([id, label, note, keys]) => ({
        id,
        label,
        note,
        methods: keys.split(' '),
      })),
    })
  }
  goal('plot', 'Make a graph', 'chart-column', [
    [
      'points',
      'Show individual observations',
      'Show the distribution as well as a summary. For repeated observations, retain the pairing.',
      'dotplot beeswarm boxplot violin raincloud nested_scatter long_groups grouped_values paired_values color_strip',
    ],
    [
      'frequencies',
      'Compare distributions',
      'Use consistent bins or smoothing across groups. Check how the display treats unequal sample sizes.',
      'hist density_plot ridge cumulative qq ridges3d',
    ],
    [
      'paired',
      'Show how values change',
      'Place observations from the same unit on a row or identify the subject in a long table.',
      'before_after paired_change paired_values dumbbell waterfall sequence_plot rank gantt',
    ],
    [
      'bars',
      'Compare amounts or ranges',
      'Use a meaningful baseline for bars and label what the uncertainty or range represents.',
      'bars meanbar grouped_values summary_columns floating butterfly tornado candles',
    ],
    [
      'xy',
      'Plot one variable against another',
      'Identify X and Y, then decide whether a connecting line or error interval is appropriate.',
      'xy replicates replicates_long error_xy quantile_band dual_axis combo residuals_plot',
    ],
    [
      'many',
      'Show two or more dimensions',
      'Choose the variable for size, color or direction. Use a legend and check the range of each scale.',
      'bubble color_bubble color_scatter color_3d vector_field hexbin bins2d density_contours contours',
    ],
    [
      'matrix',
      'Show a matrix or high-dimensional table',
      'Check the units and whether rows or columns are standardized. Preserve meaningful row and column order.',
      'heatmap sparse_map factor_map plate_map plate_grid cluster_map dot_matrix scatter_matrix correlogram distance_map parallel_plot biplot',
    ],
    [
      'intervals',
      'Show estimates with uncertainty',
      'Supply an estimate and its limits. Confirm the scale of the effect and the confidence level.',
      'intervals forest volcano',
    ],
    [
      'parts',
      'Show parts of a whole',
      'Use a common total or make normalization explicit. Choose a hierarchy only for nested categories.',
      'pie rings waffle stack_area stage_funnel ternary treemap sunburst mosaic',
    ],
    [
      'links',
      'Show links, flows or intersections',
      'Identify source and target or set membership. Distinguish flow magnitude from simple membership.',
      'sankey alluvial chord arc_graph network_map venn upset',
    ],
    [
      'radial',
      'Show directions or cycles',
      'Use angles when the coordinates have a cyclic meaning. Label the angular unit and zero direction.',
      'polar polar_area rose radar radial_bars',
    ],
    [
      'space',
      'Show three-dimensional data',
      'Inspect the projection for occlusion. Preserve the meaning and aspect of the coordinate axes.',
      'scatter3d trajectory3d vectors3d surface3d bars3d ridges3d',
    ],
  ])
  goal('prepare', 'Prepare a worksheet', 'table-properties', [
    [
      'calculate',
      'Calculate or transform values',
      'Keep the source columns and document units. Use formulas for conditional calculations or grouped windows.',
      'calculate transform concentration normalize baseline fractions',
    ],
    [
      'rows',
      'Filter, order or check rows',
      'Keep identifiers aligned when sorting. Record the rule used to exclude or fill observations.',
      'select_rows clean_rows sort_rows thin_rows fill_missing',
    ],
    [
      'reshape',
      'Change table layout',
      'Keep a subject identifier when reshaping matched data. Check whether duplicate keys are summarized.',
      'pivot_table unpivot reshape summarize_by swap_xy',
    ],
    [
      'sequence',
      'Prepare dates or a sequence',
      'Sort and verify units. Interpolation adds estimates while the sample size stays the same.',
      'date_values bin_xy resample_xy smooth',
    ],
  ])

  goal('compare', 'Compare groups', 'columns-3', [
    [
      'one',
      'One group and a reference',
      'Compare a mean or a signed difference with a specified value. A signed-rank test assumes symmetric differences.',
      'one_sample signed_rank describe',
    ],
    [
      'two',
      'Two independent groups',
      'For a difference in means, Welch allows unequal variances. Student pools variances. A rank test asks about distributions.',
      'welch student mann_whitney trimmed_t permutation bootstrap',
    ],
    [
      'pairs',
      'Two paired measurements',
      'One row per participant or matched pair. Check the distribution of within-pair differences and preserve matching when resampling.',
      'paired wilcoxon sign ratio_test permutation bootstrap',
    ],
    [
      'several',
      'Three or more independent groups',
      'Decide whether a common within-group variance is appropriate. Specify comparisons with a control or between groups in advance.',
      'anova welch_anova brown_forsythe kruskal planned_trend contrasts variance',
    ],
    [
      'long',
      'A group label and a value per row',
      'Choose a long table for individual observations. Each label identifies the group. Distinguish repeated observations from independent rows.',
      't_long anova_long long_groups grouped_values paired_values',
    ],
    [
      'spread',
      'Compare variability',
      'Check the distribution of each independent group. Specify whether the quantity of interest is an equality test or the ratio of two variances.',
      'variance variance_ratio',
    ],
    [
      'summary',
      'I only have summaries',
      'Supply each group’s mean, spread and sample size. Standard errors and standard deviations are different inputs.',
      'summary_t summary_anova summary_columns',
    ],
    [
      'multiple',
      'Many comparisons or endpoints',
      'Define the family of hypotheses first. Decide whether to control any false positive or the expected proportion of false discoveries.',
      'multi_t adjust',
    ],
    [
      'equivalent',
      'Can I rule out a meaningful difference?',
      'Set the two equivalence margins independently of these observations. A nonsignificant difference alone cannot establish equivalence.',
      'equivalence plan_equivalence',
    ],
  ])
  goal('design', 'Repeated & grouped data', 'git-branch', [
    [
      'one',
      'The same subjects at several visits',
      'Use matched rows for a complete one-factor design. Mixed models can use incomplete subjects under additional assumptions.',
      'repeated friedman mixed mixed_factorial',
    ],
    [
      'crossed',
      'Different subjects in each condition',
      'Two or more categorical factors with independent observations. A covariate can adjust group estimates for a baseline measure.',
      'factorial ancova contrasts',
    ],
    [
      'within',
      'All factors repeat within each subject',
      'Supply every combination for each subject. Review the sphericity corrections or use a specified mixed model.',
      'within mixed_factorial',
    ],
    [
      'split',
      'One group factor and repeated conditions',
      'A subject belongs to one group and is measured at multiple visits or settings. Use unique subject IDs across groups.',
      'split_plot mixed_factorial longitudinal',
    ],
    [
      'two',
      'Two group factors and repeated visits',
      'A subject belongs to one combination of group labels. Each visit repeats within subjects.',
      'crossed_split mixed_factorial',
    ],
    [
      'nested',
      'Subsamples within independent units',
      'Identify the experimental unit. Multiple fields from one sample or cells from one well share a unit and do not increase the number of independent units.',
      'nested nested_scatter plan_cluster',
    ],
    [
      'trajectory',
      'Changes over time or repeated associations',
      'A common slope describes within-subject change. Individual slopes or correlated outcomes need an explicit model for dependence.',
      'longitudinal repeated_corr gee',
    ],
  ])
  goal('association', 'Relationships & agreement', 'chart-scatter', [
    [
      'relate',
      'Do variables move together?',
      'Select matched rows. Pearson measures linear association. Rank correlations describe monotonic relationships.',
      'correlation scatter_matrix correlogram',
    ],
    [
      'adjust',
      'Account for other variables',
      'Choose controls using the study design. In a partial matrix, every other selected variable is a control for each pair.',
      'partial_corr partial_matrix regression_models',
    ],
    [
      'compare',
      'Compare two correlations',
      'Are the pairs from independent samples, measured in the same rows, or sharing a variable? This choice determines their dependence.',
      'compare_corr',
    ],
    [
      'repeated',
      'Relationships within each subject',
      'Repeated observations from one subject are dependent. Separate the association of subject means from the association of changes within subjects.',
      'repeated_corr longitudinal',
    ],
    [
      'agreement',
      'Can two measurements be used interchangeably?',
      'Assess the differences in the original measurement units and define acceptable limits first. High correlation alone cannot establish agreement.',
      'bland_altman bland_repeats concordance passing_bablok deming',
    ],
    [
      'raters',
      'Do raters or items agree?',
      'Choose the measure to match continuous ratings, categories, rank order or internal consistency. Keep subjects aligned across columns.',
      'icc rater_agreement kendall_w cronbach',
    ],
  ])
  goal('predict', 'Regression & prediction', 'trending-up', [
    [
      'numeric',
      'Predict a continuous response',
      'Check the functional form and the residuals. Use weights only when there is a basis for their relative precision.',
      'linear multiple weighted robust polynomial spline',
    ],
    [
      'compare',
      'Compare predictors and interactions',
      'Specify candidate terms in advance. Subset selection is exploratory. Validate selected models on new observations.',
      'regression_models best_subsets multiple',
    ],
    [
      'binary',
      'Predict a binary outcome',
      'Distinguish individual observations coded 0 or 1 from counts of successes out of a total.',
      'logistic binary_link grouped_logit regression_models',
    ],
    [
      'counts',
      'Predict counts or rates',
      'Check whether variation grows with the mean. Counts over unequal observation times need an exposure term.',
      'poisson negative_binomial regression_models',
    ],
    [
      'ordered',
      'Ordered categories or positive responses',
      'Preserve the order of response categories. Gamma regression requires strictly positive measurements.',
      'ordinal gamma',
    ],
    [
      'models',
      'Compare or train prediction models',
      'Keep independent test cases separate from model selection. Group all measurements from the same unit into the same split where possible.',
      'compare_numeric compare_class predict_numeric predict_class',
    ],
    [
      'quality',
      'Evaluate predictions',
      'Compare discrimination, calibration and performance at a specified threshold using held-out cases. Check which outcome is positive.',
      'roc precision_recall calibration threshold confusion prediction',
    ],
  ])
  goal('curves', 'Curves & standards', 'chart-spline', [
    [
      'one',
      'Fit a curve to one series',
      'Choose the equation from the expected relationship. Inspect residuals and uncertainty before interpreting parameter values.',
      'nonlinear constrained formula_fit',
    ],
    [
      'several',
      'Fit several curves',
      'Fit replicate columns independently for separate uncertainty estimates, or share parameters across series. Check the weighting and whether repeated values are independent.',
      'fit_series global_fit fit_groups formula_groups',
    ],
    [
      'compare',
      'Compare equations or shared parameters',
      'Fit competitors to the same observations with the same error model. Nested tests apply only to appropriate restrictions.',
      'curve_set curve_compare global_fit',
    ],
    [
      'standards',
      'Read unknowns from standards',
      'Keep standards separate from unknown measurements. Check monotonicity and avoid extrapolating beyond the calibrated range.',
      'fit_standard interpolate',
    ],
    [
      'peaks',
      'Measure peaks or area',
      'Choose the baseline and x range in measurement units. For repeated curves, keep the replicate structure.',
      'auc auc_replicates peak_area peak_find peak_fit',
    ],
    [
      'check',
      'Review unusual observations',
      'Inspect raw records before exclusion. Record exclusions and report sensitivity to the decision.',
      'rout_curve rout_equation rout esd outliers',
    ],
    [
      'draw',
      'Draw or smooth a function',
      'Distinguish a mathematical curve from a smoothing operation on measurements.',
      'function smooth spline simulate_xy',
    ],
  ])
  goal('events', 'Counts & time to event', 'clock-3', [
    [
      'one',
      'A proportion or expected counts',
      'Use integer counts and specify the total or expected frequencies. Check whether trials are independent.',
      'binomial proportions goodness',
    ],
    [
      'independent',
      'Independent groups or a contingency table',
      'Use counts of independent units. Sparse tables may need an exact procedure. For ordered groups decide the direction of a trend in advance.',
      'contingency two_proportions proportions_trend stratified_counts',
    ],
    [
      'matched',
      'Paired or repeated categorical outcomes',
      'Match the same units across conditions. Distinguish a two-condition binary table from multiple binary observations or a square table of categories.',
      'mcnemar paired_binary square_counts',
    ],
    [
      'rates',
      'Events over unequal observation time',
      'Enter exposure for each total. Check for dependence or overdispersion before applying a Poisson model.',
      'poisson_rates poisson negative_binomial',
    ],
    [
      'survive',
      'Time to event with right censoring',
      'Specify how events and censoring are coded. Report time units and numbers at risk. A restricted mean needs a time horizon.',
      'survival rmst cox cox_intervals aft aft_groups',
    ],
    [
      'competing',
      'Competing events or uncertain event times',
      'Identify events that preclude the outcome of interest. For interval censoring give the observation bounds.',
      'competing fine_gray turnbull aft_interval',
    ],
  ])
  goal('explore', 'Explore a distribution', 'chart-no-axes-column', [
    [
      'summary',
      'Summarize columns or rows',
      'Confirm whether observations run down each column or across each row. Check sample size and missing values.',
      'describe row_summary distribution hist cumulative',
    ],
    [
      'directions',
      'Summarize directions or axes',
      'Use one independent angle per row. Choose axes when opposite headings mean the same thing. A zero displacement has no direction.',
      'direction_stats rose polar',
    ],
    [
      'model',
      'Assess or compare distributions',
      'Inspect the distribution graphically. A normality test cannot choose a design or establish independence.',
      'qq normality test_distribution fit_distribution compare_distributions',
    ],
    [
      'atypical',
      'Review potential outliers',
      'Define the rule and number of possible outliers before inspecting the result. Retain the source values.',
      'outliers esd rout',
    ],
    [
      'chance',
      'Find a probability or quantile',
      'Specify the probability model, parameters and tail. Match continuous values and integer counts to the appropriate model.',
      'distribution_calc distribution',
    ],
  ])
  goal('plan', 'Plan & simulate', 'calculator', [
    [
      'means',
      'Means, groups or equivalence',
      'Set the expected difference and variability in the same units. Choose matching and dropout assumptions explicitly.',
      'plan_t plan_anova plan_equivalence power',
    ],
    [
      'proportions',
      'Proportions or event times',
      'Specify the expected rates or event fraction. Survival designs distinguish required events from participants.',
      'plan_proportion plan_chisquare plan_survival',
    ],
    [
      'other',
      'Associations, precision or clusters',
      'Set the target effect or interval width. Clustered studies also need a cluster size and within-cluster correlation.',
      'plan_regression plan_correlation plan_precision plan_cluster',
    ],
    [
      'sample',
      'Generate example data',
      'Use a fixed seed to reproduce random data. Simulated values are for planning and demonstration.',
      'simulate simulate_xy simulate_counts random_table',
    ],
    [
      'study',
      'Repeat a study under assumptions',
      'Specify a data generator and a decision rule. Check Monte Carlo uncertainty and failure counts when interpreting estimated performance.',
      'study simulate_design monte_carlo',
    ],
  ])

  goal('multivariate', 'Many variables & studies', 'network', [
    [
      'compress',
      'Reduce dimensions or identify factors',
      'Choose scaling before analysis. Check how much structure is retained and how stable the components are.',
      'pca parallel_analysis factor_analysis ica nmf kernel_pca biplot',
    ],
    [
      'map',
      'Explore neighborhoods or distances',
      'Local structure can look different across projections and seeds. Check the original distances before drawing conclusions.',
      'pcoa mds umap tsne isomap diffusion distance_map',
    ],
    [
      'cluster',
      'Find clusters',
      'Decide whether you expect compact groups, nested structure or regions of varying density. Check stability across settings.',
      'kmeans kmedoids hierarchical density_clusters gaussian_mixture cluster_map',
    ],
    [
      'means',
      'Compare several outcomes jointly',
      'Keep outcomes on matched rows for each experimental unit. Verify the covariance assumptions and support for each group.',
      'hotelling manova mancova',
    ],
    [
      'distances',
      'Compare distance structures',
      'Choose a distance appropriate to the measurements. Respect exchangeability in any permutation design. Check group dispersion.',
      'permanova dispersion_test anosim mantel correspondence',
    ],
    [
      'studies',
      'Combine evidence across studies',
      'Provide one independent estimate per study or a suitable summary from each arm. Check the effect scale and inspect heterogeneity.',
      'meta meta_means meta_binary meta_correlation meta_moderators forest',
    ],
  ])
  goal('signal', 'Signals & time series', 'audio-waveform', [
    [
      'spectrum',
      'Identify frequencies',
      'Use a regular sampling interval for an FFT. For unevenly spaced time points, consider a Lomb–Scargle periodogram.',
      'spectrum spectrogram lomb coherence',
    ],
    [
      'peaks',
      'Detect features or filter a trace',
      'Check sampling, baseline and edge behavior. Document smoothing parameters alongside the original trace.',
      'peak_find peak_area peak_fit signal_filter smooth',
    ],
    [
      'lag',
      'Investigate trends or lags',
      'Serial correlation affects comparisons. Check alignment and stationarity before interpreting a lag.',
      'autocorrelation lag_correlation sen_trend change_points seasonal',
    ],
    [
      'forecast',
      'Forecast future observations',
      'Check that time steps and seasonal periods match the data. Use earlier observations to evaluate forecasts on later time points.',
      'holt_winters arima arimax',
    ],
  ])
  const byID = (list, key, kind) => {
    const value = list.find((v) => v.id === key)
    if (!value) throw Error('Choose a ' + kind + ' ID from the analysis guide.')
    return value
  }
  function locate(method) {
    for (const path of paths) {
      const question = path.questions.find((b) => b.methods.includes(method))
      if (question) return { goal: path.id, question: question.id }
    }
  }
  function profile(table) {
    if (!table) return null
    const { headers, rows } = table
    const fields = headers.map((_, i) => ({ column: i, kind: 'empty', present: 0, missing: 0 }))
    let incomplete = 0
    for (const row of rows) {
      let gap = false
      for (const f of fields) {
        const v = row[f.column]
        if (v == null || !String(v).trim()) {
          f.missing++
          gap = true
          continue
        }
        const kind = Number.isFinite(Number(v)) ? 'numeric' : 'text'
        f.present++
        if (f.kind === 'empty') f.kind = kind
        else if (f.kind !== kind) f.kind = 'mixed'
      }
      if (gap) incomplete++
    }
    return {
      rows: rows.length,
      columns: headers.length,
      complete: rows.length - incomplete,
      numeric: fields.filter((f) => f.kind === 'numeric').length,
      nonempty: fields.filter((f) => f.present).length,
      fields,
    }
  }
  const checklist = (m, summary) => {
    if (m.settingsOnly) return { status: 'settings', message: 'No worksheet needed.' }
    if (!summary) return { status: 'example', message: 'Try the synthetic example.' }
    const unit = (n) => (n === 1 ? 'column' : 'columns')
    if (summary.nonempty < m.min)
      return { status: 'short', message: 'Needs ' + m.min + ' populated ' + unit(m.min) + ' or more.' }
    if (summary.columns > m.max)
      return {
        status: 'select',
        message:
          'Select ' +
          (m.min === m.max ? m.max : m.min + '–' + m.max) +
          ' ' +
          unit(m.max) +
          ' in Variables.',
      }
    return { status: 'review', message: 'Review the assigned variables.' }
  }
  function guide(methods, args = {}, summary = null) {
    const byMethod = new Map(methods.map((m) => [m.id, m]))
    const pack = (q) => ({
      id: q.id,
      label: q.label,
      count: q.methods.filter((m) => byMethod.has(m)).length,
    })
    const result = { version: 1, methodCount: methods.length }
    if (summary) result.worksheet = summary
    if (args.method) {
      byID(methods, args.method, 'method')
      result.matches = paths.flatMap((p) =>
        p.questions
          .filter((q) => q.methods.includes(args.method))
          .map((q) => ({ goal: p.id, title: p.title, question: q.id, label: q.label, note: q.note })),
      )
      if (!result.matches.length) result.message = 'Open science_catalog with this method ID for details.'
      return result
    }
    if (!args.goal) {
      if (args.question) throw Error('Supply the goal along with the question.')
      result.goals = paths.map((p) => ({ id: p.id, title: p.title, questions: p.questions.length }))
      result.next =
        'Choose a goal, then a question. Optional table data are summarized locally by column without returning cell contents. No method is selected by a statistical test.'
      return result
    }
    const path = byID(paths, args.goal, 'goal')
    result.goal = path.id
    result.title = path.title
    if (!args.question) {
      result.questions = path.questions.map(pack)
      return result
    }
    const question = byID(path.questions, args.question, 'question')
    result.question = question.id
    result.label = question.label
    result.note = question.note
    result.methods = question.methods
      .map((k) => byMethod.get(k))
      .filter(Boolean)
      .map((m) => ({
        id: m.id,
        title: m.title,
        section: m.section,
        help: m.help,
        min: m.min,
        max: m.max,
        ...checklist(m, summary),
      }))
    result.next =
      'Review the study design and assumptions. Column checks describe the table width only. Use science_catalog with area analysis and the method ID for options, analysis_example for a demonstration or analyze_data to calculate.'
    return result
  }
  return { paths, profile, checklist, locate, guide }
})()
