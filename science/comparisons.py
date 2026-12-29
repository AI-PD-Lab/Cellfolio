"""Comparisons are explicit about matching, testing family and uncertainty."""

from itertools import combinations, product
import math
from effects import standardized, fixed_effects, count_effects, within_effects
import numpy as np
from scipy import stats
from core import method, require, interval, adjust, ci_header, series, missing, finite
from summary import WIDE
from designs import FOLLOW, independent_contrasts

COMPARE = "Compare groups"
ANOVA = "Analysis of variance"
COUNTS = "Counts & proportions"
AGREEMENT = "Agreement & accuracy"
INDEP = "Choose two independent numeric columns. Unequal lengths are fine."
PAIRED = "Choose two columns in matched order. Each row is one pair."
MATCHED = "Each row is one subject with a measurement in every condition."
TEST = ["confidence", "alternative"]


def alternative(a):
    return a.choice("alternative", "two-sided", ["two-sided", "less", "greater"])


def test_details(a, x, y=None, paired=False, equal=False):
    reference = a.number("reference", 0)
    if y is None or paired:
        v = x - reference if y is None else x - y
        sd = np.std(v, ddof=1)
        require(sd > 0, "A t test needs variation in the differences or observations.")
        se = sd / np.sqrt(len(v))
        test = stats.ttest_1samp(v, 0, alternative=alternative(a))
        delta = np.mean(v)
    else:
        nx, ny = len(x), len(y)
        vx, vy = np.var(x, ddof=1), np.var(y, ddof=1)
        sd = np.sqrt(((nx - 1) * vx + (ny - 1) * vy) / (nx + ny - 2))
        require(sd > 0, "A t test needs within-group variation.")
        se = sd * np.sqrt(1 / nx + 1 / ny) if equal else np.sqrt(vx / nx + vy / ny)
        test = stats.ttest_ind(x, y, equal_var=equal, alternative=alternative(a))
        delta = np.mean(x) - np.mean(y)
    low, high = interval(delta, se, test.df, a.level)
    return [delta, se, low, high, test.statistic, test.df, test.pvalue, delta / sd]


def simple_describe(a, groups):
    a.table(
        "Group summaries",
        ["Group", "N", "Mean", "SD", "SEM", "Median"],
        [
            [n, len(v), np.mean(v), np.std(v, ddof=1), stats.sem(v), np.median(v)]
            for n, v in zip(a.names, groups)
        ],
    )


@method("welch", "Welch’s t test", COMPARE, "groups", INDEP, TEST, 2, 2)
@method(
    "student", "Unpaired t test", COMPARE, "groups", INDEP + " Assumes equal population variances.", TEST, 2, 2
)
@method("paired", "Paired t test", COMPARE, "paired", PAIRED, TEST, 2, 2)
@method(
    "one_sample",
    "One-sample t test",
    COMPARE,
    "single",
    "Compare one column to a specified mean.",
    ["reference", *TEST],
    1,
    1,
)
def ttest(a):
    paired = a.key == "paired"
    groups = a.complete(minimum=2) if paired else a.groups()
    simple_describe(a, groups)
    row = test_details(a, *groups, paired=paired, equal=a.key == "student")
    a.table(
        a.meta["title"],
        ["Difference", "SE", *ci_header(a.level), "t", "df", "p", "Cohen dz" if paired else "Cohen d"],
        [row],
    )
    a.note(
        "Differences are first minus second or observed minus reference. Intervals are two-sided, including when a one-sided test is selected. Standardized differences use pooled SD for independent groups and difference SD for pairs."
    )
    if paired:
        a.table(
            "Paired differences",
            ["First", "Second", "Difference"],
            np.column_stack([*groups, groups[0] - groups[1]]),
        )
    if a.k == 2:
        a.pair(0, 1, row[6])
    a.compare(groups, paired)
    standardized(a, *groups, paired=paired, welch=a.key == "welch", reference=a.number("reference", 0))


@method("mann_whitney", "Mann–Whitney U", COMPARE, "groups", INDEP, ["alternative"], 2, 2)
@method("wilcoxon", "Wilcoxon matched pairs", COMPARE, "paired", PAIRED, ["alternative"], 2, 2)
@method(
    "signed_rank",
    "One-sample signed rank",
    COMPARE,
    "single",
    "Compare one sample with the specified center.",
    ["reference", "alternative"],
    1,
    1,
)
@method("sign", "Paired sign test", COMPARE, "paired", PAIRED, ["alternative", "confidence"], 2, 2)
def rank_test(a):
    independent = a.key == "mann_whitney"
    groups = a.groups() if independent else a.complete(minimum=2)
    simple_describe(a, groups)
    if independent:
        x, y = groups
        tied = len(np.unique(np.r_[x, y])) < len(x) + len(y)
        mode = "exact" if min(len(x), len(y)) <= 8 and len(x) * len(y) < 5000 and not tied else "asymptotic"
        t, p = stats.mannwhitneyu(x, y, alternative=alternative(a), method=mode)
        a.table(
            "Rank comparison",
            ["U (first group)", "p", "Rank-biserial effect", "Method"],
            [[t, p, 2 * t / (len(x) * len(y)) - 1, mode]],
        )
        a.note(
            "Positive effects favor larger values in the first group. The test compares distributions, with a location interpretation under a common shape."
        )
    else:
        v = groups[0] - (groups[1] if a.k > 1 else a.number("reference", 0))
        v = v[v != 0]
        require(len(v) > 0, "Every difference is zero.")
        npos = np.sum(v > 0)
        if a.key == "sign":
            prob = stats.binomtest(int(npos), len(v), 0.5, alternative=alternative(a))
            ci = stats.binomtest(int(npos), len(v)).proportion_ci(a.level)
            a.table(
                "Exact sign test",
                ["Positive", "Negative", "Positive fraction", *ci_header(a.level), "p"],
                [[npos, len(v) - npos, prob.statistic, *ci, prob.pvalue]],
            )
        else:
            t, p = stats.wilcoxon(v, alternative=alternative(a))
            rank = stats.rankdata(abs(v))
            a.table(
                "Signed ranks",
                ["N", "Positive sum", "Negative sum", "Statistic", "p", "Rank-biserial effect"],
                [[len(v), sum(rank[v > 0]), sum(rank[v < 0]), t, p, np.sum(rank * np.sign(v)) / np.sum(rank)]],
            )
            a.note(
                "Signed ranks assume a symmetric difference distribution. SciPy selects exact, permutation or asymptotic probabilities according to sample size and ties."
            )
        a.note(f"First minus second or reference. {len(groups[0]) - len(v)} zero difference(s) excluded.")
    if a.k == 2:
        a.pair(0, 1, prob.pvalue if a.key == "sign" else p)
    a.compare(groups, a.k == 2 and not independent)


@method(
    "permutation",
    "Permutation test",
    COMPARE,
    "groups",
    INDEP,
    ["paired", "iterations", "seed", "alternative"],
    2,
    2,
)
def permutation(a):
    paired = bool(a.opt("paired", False))
    x, y = a.complete(minimum=2) if paired else a.groups()
    n = a.int("iterations", 9999, 100, 100000)
    require(n * (len(x) + len(y)) <= 50000000, "Reduce resamples or sample size.")
    result = stats.permutation_test(
        (x, y),
        lambda x, y, axis: np.mean(x, axis=axis) - np.mean(y, axis=axis),
        vectorized=True,
        permutation_type="samples" if paired else "independent",
        alternative=alternative(a),
        n_resamples=n,
        batch=64,
        rng=a.rng,
    )
    a.table(
        "Permutation test",
        ["Mean difference", "p", "Permutations", "Seed"],
        [[result.statistic, result.pvalue, len(result.null_distribution), a.seed]],
    )
    a.note(
        "Labels are swapped within pairs."
        if paired
        else "Labels are shuffled across observations without matching."
    )
    a.pair(0, 1, result.pvalue)
    a.compare([x, y], paired)


@method(
    "bootstrap",
    "Bootstrap interval",
    COMPARE,
    "single",
    "One column for a single estimate or two for a difference. Choose matching for paired rows.",
    ["statistic", "paired", "iterations", "seed", "confidence"],
    1,
    2,
)
def bootstrap(a):
    paired = bool(a.k == 2 and a.opt("paired", False))
    groups = a.complete(minimum=2) if paired else a.groups()
    n = a.int("iterations", 9999, 100, 100000)
    require(n * sum(map(len, groups)) <= 50000000, "Reduce resamples or sample size.")
    fn = {"mean": np.mean, "median": np.median, "sd": lambda x, axis: np.std(x, axis=axis, ddof=1)}[
        a.choice("statistic", "mean", ["mean", "median", "sd"])
    ]

    def f(*xs, axis):
        return fn(xs[0], axis=axis) - (fn(xs[1], axis=axis) if len(xs) > 1 else 0)

    result = stats.bootstrap(
        tuple(groups),
        f,
        vectorized=True,
        paired=paired,
        method="percentile",
        n_resamples=n,
        batch=64,
        rng=a.rng,
        confidence_level=a.level,
    )
    a.table(
        "Percentile bootstrap",
        ["Estimate", "Bootstrap SE", *ci_header(a.level), "Resamples", "Seed"],
        [[f(*groups, axis=0), result.standard_error, *result.confidence_interval, n, a.seed]],
    )
    a.note("Percentile interval, without bias correction. Two samples give first minus second.")
    values, edges = np.histogram(result.bootstrap_distribution, bins=32)
    a.plot(
        "Bootstrap distribution",
        "Estimate",
        "Frequency",
        [series("Frequency", "hist", (edges[1:] + edges[:-1]) / 2, values, edges[:-1], edges[1:])],
        legend=False,
    )


def post_hoc(a, groups, paired=False, rank=False):
    mode = a.opt("posthoc", "none")
    if mode == "none":
        return
    require(len(groups) <= 20, "Use at most 20 groups for pairwise comparisons.")
    pairs = list(combinations(range(len(groups)), 2))
    names = a.names
    if mode in ("tukey", "games", "dunnett"):
        require(not paired and not rank, "Choose adjusted pairwise tests for repeated measures or rank tests.")
        if mode == "dunnett":
            require(len(groups) <= 12, "Dunnett comparisons support up to 12 groups.")
            z = stats.dunnett(*groups[1:], control=groups[0], rng=a.rng)
            ci = z.confidence_interval(a.level)
            rows = [
                [
                    names[i],
                    names[0],
                    np.mean(groups[i]) - np.mean(groups[0]),
                    ci.low[i - 1],
                    ci.high[i - 1],
                    z.pvalue[i - 1],
                ]
                for i in range(1, len(groups))
            ]
            title = "Dunnett vs first group"
            a.note("Dunnett intervals and adjusted p values use numerical integration with the saved seed.")
        else:
            z = stats.tukey_hsd(*groups, equal_var=mode == "tukey")
            ci = z.confidence_interval(a.level)
            rows = [
                [names[i], names[j], z.statistic[i, j], ci.low[i, j], ci.high[i, j], z.pvalue[i, j]]
                for i, j in pairs
            ]
            title = "Tukey–Kramer" if mode == "tukey" else "Games–Howell"
        for row in rows:
            a.pair(names.index(row[0]), names.index(row[1]), row[-1], title, True)
        a.table(title, ["First", "Second", "Difference", *ci_header(a.level), "Adjusted p"], rows)
        a.note(
            "Games–Howell allows unequal variances."
            if mode == "games"
            else "The selected post hoc comparison assumes equal within-group variances."
        )
        return
    require(mode in ("pairwise", "control", "dunn"), "Choose a post hoc comparison.")
    if mode == "control":
        pairs = [(j, 0) for j in range(1, len(groups))]
    rows = []
    if mode == "dunn":
        require(not paired and rank, "Dunn’s test is for independent rank comparisons.")
        pooled = np.concatenate(groups)
        ranks = stats.rankdata(pooled)
        means = [np.mean(v) for v in np.split(ranks, np.cumsum(list(map(len, groups)))[:-1])]
        n = len(ranks)
        var = n * (n + 1) * stats.tiecorrect(ranks) / 12
        require(var > 0, "Dunn’s test needs variation.")
    for i, j in pairs:
        x, y = groups[i], groups[j]
        if mode == "dunn":
            t = (means[i] - means[j]) / np.sqrt(var * (1 / len(x) + 1 / len(y)))
            p = 2 * stats.norm.sf(abs(t))
            label = "Dunn z"
        elif rank and paired:
            t, p = (0.0, 1.0) if np.array_equal(x, y) else stats.wilcoxon(x, y)
            label = "Wilcoxon"
        elif rank:
            t, p = stats.mannwhitneyu(x, y, method="asymptotic")
            label = "Mann–Whitney U"
        else:
            t, p = stats.ttest_rel(x, y) if paired else stats.ttest_ind(x, y, equal_var=False)
            label = "Paired t" if paired else "Welch t"
        rows.append([names[i], names[j], label, t, p])
    correction = a.opt("adjust", "holm")
    padj = adjust([r[-1] for r in rows], correction)
    for (i, j), val, row in zip(pairs, padj, rows):
        a.pair(i, j, val, row[2] + " · " + correction, correction != "none")
    a.table(
        "Pairwise comparisons",
        ["First", "Second", "Test", "Statistic", "p", correction + " p"],
        [[*r, p] for r, p in zip(rows, padj)],
    )


@method("anova", "One-way ANOVA", ANOVA, "groups", WIDE, ["posthoc", "adjust", "confidence", "seed"], 2, 40)
@method(
    "welch_anova", "Welch’s ANOVA", ANOVA, "groups", WIDE, ["posthoc", "adjust", "confidence", "seed"], 2, 40
)
@method(
    "brown_forsythe",
    "Brown–Forsythe ANOVA",
    ANOVA,
    "groups",
    WIDE,
    ["posthoc", "adjust", "confidence", "seed"],
    2,
    40,
)
@method("kruskal", "Kruskal–Wallis", ANOVA, "groups", WIDE, ["posthoc", "adjust"], 2, 40)
@method("friedman", "Friedman test", ANOVA, "paired", MATCHED, ["posthoc", "adjust"], 3, 40)
@method(
    "repeated",
    "One-way repeated measures ANOVA",
    ANOVA,
    "paired",
    MATCHED,
    ["posthoc", "adjust", "confidence"],
    2,
    40,
)
@method("variance", "Compare variances", ANOVA, "groups", WIDE, [], 2, 40)
def one_way(a):
    paired = a.key in ("friedman", "repeated")
    rank = a.key in ("friedman", "kruskal")
    groups = a.complete(minimum=3) if paired else a.groups()
    simple_describe(a, groups)
    if a.key == "friedman":
        t, p = stats.friedmanchisquare(*groups)
        a.table(
            "Friedman test",
            ["Chi-square", "df", "p", "Kendall W"],
            [[t, a.k - 1, p, t / (len(groups[0]) * (a.k - 1))]],
        )
        a.note("The chi-square approximation can be inaccurate for small samples or few conditions.")
    elif a.key == "kruskal":
        t, p = stats.kruskal(*groups)
        a.table("Kruskal–Wallis", ["H", "df", "p"], [[t, a.k - 1, p]])
        a.note("Asymptotic chi-square p value with a correction for ties.")
    elif a.key == "repeated":
        x = np.column_stack(groups)
        n, k = x.shape
        treatment = n * np.sum((x.mean(0) - x.mean()) ** 2)
        subjects = k * np.sum((x.mean(1) - x.mean()) ** 2)
        error = np.sum((x - x.mean(0) - x.mean(1)[:, None] + x.mean()) ** 2)
        require(error > 0, "Residual variance must be positive.")
        df1 = k - 1
        df2 = (n - 1) * df1
        f = treatment / df1 / (error / df2)
        center = np.eye(k) - np.ones((k, k)) / k
        c = center @ np.cov(x.T) @ center
        eps = np.clip(np.trace(c) ** 2 / (df1 * np.trace(c @ c)), 1 / df1, 1)
        a.table(
            "Within-subject ANOVA",
            ["Source", "SS", "df", "MS", "F", "p"],
            [
                ["Condition", treatment, df1, treatment / df1, f, stats.f.sf(f, df1, df2)],
                ["Subject", subjects, n - 1, subjects / (n - 1), None, None],
                ["Residual", error, df2, error / df2, None, None],
            ],
        )
        a.table(
            "Greenhouse–Geisser",
            ["Epsilon", "Adjusted df 1", "Adjusted df 2", "F", "Corrected p", "Partial eta²"],
            [
                [
                    eps,
                    eps * df1,
                    eps * df2,
                    f,
                    stats.f.sf(f, eps * df1, eps * df2),
                    treatment / (treatment + error),
                ]
            ],
        )
    elif a.key == "variance":
        require(all(np.ptp(x) > 0 for x in groups), "Variance comparisons require nonconstant samples.")
        rows = []
        for label, fn in [
            ("Levene (mean)", lambda *g: stats.levene(*g, center="mean")),
            ("Brown–Forsythe (median)", stats.levene),
            ("Bartlett", stats.bartlett),
            ("Fligner–Killeen", stats.fligner),
        ]:
            t, p = fn(*groups)
            rows.append([label, t, p])
        if len(groups) == 2:
            x, y = groups
            f = np.var(x, ddof=1) / np.var(y, ddof=1)
            rows.append(
                [
                    "F ratio",
                    f,
                    2 * min(stats.f.cdf(f, len(x) - 1, len(y) - 1), stats.f.sf(f, len(x) - 1, len(y) - 1)),
                ]
            )
        a.table("Homogeneity of variance", ["Test", "Statistic", "p"], rows)
    elif a.key == "anova":
        grand = np.concatenate(groups).mean()
        between = sum(len(x) * (np.mean(x) - grand) ** 2 for x in groups)
        within = sum(np.sum((x - np.mean(x)) ** 2) for x in groups)
        require(within > 0, "Within-group variance must be positive.")
        df1 = a.k - 1
        df2 = sum(map(len, groups)) - a.k
        f = (between / df1) / (within / df2)
        a.table(
            "ANOVA",
            ["Source", "SS", "df", "MS", "F", "p"],
            [
                ["Between", between, df1, between / df1, f, stats.f.sf(f, df1, df2)],
                ["Within", within, df2, within / df2, None, None],
                ["Total", between + within, df1 + df2, None, None, None],
            ],
        )
        a.table(
            "Effect sizes",
            ["Eta²", "Omega²"],
            [
                [
                    between / (between + within),
                    (between - df1 * within / df2) / (between + within + within / df2),
                ]
            ],
        )
        fixed_effects(
            a, [("Between", between, df1, f)], between + within, within, df2, df1 + df2 + 1, extend=True
        )
    else:
        from statsmodels.stats.oneway import anova_oneway

        require(all(np.ptp(v) > 0 for v in groups), "Each group needs variation.")
        z = anova_oneway(groups, use_var="unequal" if a.key == "welch_anova" else "bf")
        a.table(a.meta["title"], ["F", "df 1", "df 2", "p"], [[z.statistic, *z.df, z.pvalue]])
    if a.key != "variance":
        post_hoc(a, groups, paired, rank)
    a.compare(groups, paired)
    if a.key == "repeated":
        within_effects(a, [("Condition", treatment, error, df1, df2)])


@method(
    "factorial",
    "Multifactor ANOVA",
    ANOVA,
    "factorial",
    "Two to seven categorical factors, then a numeric outcome. Use one row per independent observation. Compare marginal means or levels within the other factors.",
    ["modelTerms", "ssType", *FOLLOW],
    3,
    8,
)
def factorial(a):
    import pandas as pd
    import statsmodels.formula.api as smf
    from statsmodels.stats.anova import anova_lm

    factors = [f"F{i}" for i in range(a.k - 1)]
    *xs, y = a.complete(text=range(len(factors)), minimum=6)
    cells = math.prod(len(np.unique(v)) for v in xs)
    require(all(len(np.unique(v)) >= 2 for v in xs), "Each factor must have at least two levels.")
    require(cells <= 150 and cells * len(y) <= 2000000, "Reduce factor levels or rows for a manageable design.")
    terms_mode = a.opt("modelTerms", "all")
    degree = {"all": len(factors), "main": 1, "two": 2, "three": 3}[terms_mode]
    full = degree >= len(factors)
    require(
        not full or len(set(zip(*xs))) == cells and len(y) > cells,
        "A full factorial design needs all combinations and residual degrees of freedom.",
    )
    df = pd.DataFrame({**dict(zip(factors, xs)), "outcome": y})
    typ = a.int("ssType", 2, 1, 3)
    terms = [f"C({f}, Sum)" for f in factors]
    expression = "*".join(terms) if full else "(" + "+".join(terms) + ")**" + str(degree)
    model = smf.ols("outcome ~ " + expression, data=df).fit()
    require(
        model.df_resid > 0 and model.model.rank == model.model.exog.shape[1],
        "The model needs replication and independent factor combinations. Reduce the interaction order or add missing combinations.",
    )
    require(model.ssr > 1e-25 * np.sum((y - y.mean()) ** 2), "No remaining variation for an F test.")
    rows = []
    for term, r in anova_lm(model, typ=typ).iterrows():
        if term == "Intercept":
            continue
        name = (
            " × ".join(a.names[terms.index(k)] for k in term.split(":")) if term != "Residual" else "Residual"
        )
        rows.append(
            [
                name,
                r["sum_sq"],
                r["df"],
                r["sum_sq"] / r["df"],
                r["F"],
                r["PR(>F)"],
                r["sum_sq"] / (r["sum_sq"] + model.ssr) if name != "Residual" else None,
            ]
        )
    a.table("Factorial ANOVA", ["Term", "SS", "df", "MS", "F", "p", "Partial eta²"], rows)
    mode = (
        "all interactions"
        if full
        else "main effects only"
        if degree == 1
        else f"interactions through order {degree}"
    )
    a.note(f"Fixed factors with {mode}. Type {typ} sums of squares and sum-to-zero contrasts.")
    if len(set(zip(*xs))) < cells:
        a.note(
            "Some cells have no observations. Estimated means for these combinations rely on the reduced model."
        )
    grouped = df.groupby(factors, sort=False)["outcome"].agg(["count", "mean", "std"])
    a.table(
        "Cell summaries",
        [*a.names[:-1], "N", "Mean", "SD"],
        [[*levels, *r.tolist()] for levels, r in grouped.iterrows()],
    )
    if full:
        independent_contrasts(a, xs, grouped, model.mse_resid, model.df_resid)
    else:
        from patsy import build_design_matrices
        from designs import levels, contrasts

        lev = levels(xs)
        grid = pd.DataFrame(list(product(*lev)), columns=factors)
        m = np.asarray(build_design_matrices([model.model.data.model_spec], grid)[0])
        contrasts(
            a,
            a.names[:-1],
            lev,
            m @ np.asarray(model.params),
            m @ np.asarray(model.cov_params()) @ m.T,
            model.df_resid,
        )
    fixed_effects(
        a,
        [(r[0], r[1], r[2], r[4]) for r in rows[:-1]],
        np.sum((y - y.mean()) ** 2),
        model.ssr,
        model.df_resid,
        len(y),
    )
    a.table(
        "Model residuals",
        [*a.names[:-1], "Observed", "Fitted", "Residual"],
        list(zip(*xs, y, model.fittedvalues, model.resid)),
    )
    a.plot(
        "Residuals and fitted values",
        "Fitted",
        "Residual",
        [
            series("Observations", "points", model.fittedvalues, model.resid),
            series("Zero", "dash", [min(model.fittedvalues), max(model.fittedvalues)], [0, 0]),
        ],
        legend=False,
    )


@method(
    "mixed",
    "Mixed model with random intercept",
    ANOVA,
    "mixed",
    "Subject ID, condition, numeric response. Repeated measures may be unbalanced.",
    ["confidence"],
    3,
    3,
)
def mixed(a):
    import statsmodels.api as sm

    ids, cond, y = a.complete(text=(0, 1), minimum=6)
    levels = list(dict.fromkeys(cond))
    require(
        2 <= len(levels) <= 30 and 2 < len(set(ids)) < len(y) - 1 and len(y) <= 10000,
        "Use 2–30 conditions and at least three subjects with repeated observations.",
    )
    x = np.column_stack([np.ones(len(y)), *[(cond == v) * 1.0 for v in levels[1:]]])
    fit = sm.MixedLM(y, x, groups=ids).fit(reml=True, method=["bfgs", "lbfgs", "cg"], disp=False)
    require(fit.converged, "The random-intercept model did not converge. Check replication and design.")
    rows = []
    for i, name in enumerate(levels):
        rows.append(
            [
                name if not i else name + " − " + levels[0],
                fit.fe_params[i],
                fit.bse_fe[i],
                *fit.conf_int(a.alpha)[i],
                fit.tvalues[i],
                fit.pvalues[i],
            ]
        )
    a.table("Fixed effects", ["Condition", "Estimate", "SE", *ci_header(a.level), "z", "p"], rows)
    a.table(
        "Variance components",
        ["Subject", "Residual", "N subjects", "N rows"],
        [[fit.cov_re[0, 0], fit.scale, len(set(ids)), len(y)]],
    )
    a.note(
        "REML random intercept for subject. Fixed-effect tests use large-sample Wald z statistics with the first observed level as reference."
    )


@method(
    "nested",
    "Nested t test or one-way ANOVA",
    ANOVA,
    "nested",
    "Group, experimental unit ID within group, measurement. Equal replicates per unit are required.",
    ["confidence"],
    3,
    3,
)
def nested(a):
    g, unit, y = a.complete(text=(0, 1), minimum=8)
    units = {}
    for j, k, v in zip(g, unit, y):
        units.setdefault((j, k), []).append(v)
    sizes = set(map(len, units.values()))
    require(
        len(sizes) == 1 and min(sizes) > 1,
        "Use equal replicate counts per unit, at least two. For imbalance, fit a random-intercept model with unique unit IDs.",
    )
    means = {}
    for (group, name), vals in units.items():
        means.setdefault(group, []).append(np.mean(vals))
    require(
        len(means) > 1 and min(map(len, means.values())) > 1,
        "Use two or more groups with at least two independent units per group.",
    )
    a.table(
        "Independent unit means",
        [a.names[0], a.names[1], "Replicates", "Mean"],
        [[j, k, len(v), np.mean(v)] for (j, k), v in units.items()],
    )
    r = min(sizes)
    total_mean = y.mean()
    sg = sum(len(v) * r * (np.mean(v) - total_mean) ** 2 for v in means.values())
    su = sum(r * np.sum((v - np.mean(v)) ** 2) for v in means.values())
    se = sum(np.sum((v - np.mean(v)) ** 2) for v in units.values())
    du = len(units) - len(means)
    dg = len(means) - 1
    de = len(y) - len(units)
    require(su > 0, "No variation among independent unit means.")
    f = (sg / dg) / (su / du)
    fu = (su / du) / (se / de) if se else None
    a.table(
        "Nested ANOVA",
        ["Source", "SS", "df", "MS", "F", "p"],
        [
            ["Group", sg, dg, sg / dg, f, stats.f.sf(f, dg, du)],
            ["Unit within group", su, du, su / du, fu, stats.f.sf(fu, du, de) if fu else None],
            ["Residual", se, de, se / de, None, None],
        ],
    )
    if len(means) == 2:
        x, z = [np.array(v) for v in means.values()]
        d, sd, l, h, t, df, p, effect = test_details(a, x, z, equal=True)
        a.table(
            "Nested t test",
            ["Difference", "SE", *ci_header(a.level), "t", "df", "p", "Cohen d"],
            [[d, sd, l, h, t, df, p, effect]],
        )
    a.note(
        "Group inference uses variation among independent units within groups. Replicates are not counted as independent units."
    )


@method(
    "multi_t",
    "Multiple t tests by row",
    COMPARE,
    "multi",
    "Each row is one test. Enter replicate columns for A, then for B. Set how many columns belong to A.",
    ["split", "paired", "adjust", "confidence"],
    4,
    120,
)
def multi_t(a):
    n = a.int("split", a.k // 2, 2, a.k - 2)
    paired = a.opt("paired", False)
    require(not paired or n * 2 == a.k, "Paired comparisons need equal replicate columns.")
    require(len(a.rows) <= 5000, "Select at most 5,000 tests.")
    rows = []
    for i, r in enumerate(a.rows):
        if paired:
            pairs = [(finite(x), finite(y)) for x, y in zip(r[:n], r[n:]) if not missing(x) and not missing(y)]
            require(len(pairs) > 1, f"Row {i + 1} needs at least two complete pairs.")
            x, y = np.array(pairs).T
        else:
            x, y = [np.array([finite(v) for v in g if not missing(v)]) for g in [r[:n], r[n:]]]
            require(min(len(x), len(y)) >= 2, f"Row {i + 1} needs at least two observations per group.")
        d, se, l, h, t, df, p, e = test_details(a, x, y, paired)
        rows.append([i + 1, len(x), len(y), d, l, h, t, df, p])
    correction = a.opt("adjust", "holm")
    adj = adjust([r[-1] for r in rows], correction)
    a.table(
        "Paired comparisons" if paired else "Welch comparisons",
        ["Row", "N A", "N B", "Difference", *ci_header(a.level), "t", "df", "p", correction + " p"],
        [[*r, p] for r, p in zip(rows, adj)],
    )
    a.note("Confidence intervals are unadjusted. The adjusted p values use all rows as one family.")


def counts(a):
    z = np.array(a.complete()).T
    require(
        len(z) == a.n and np.all(z >= 0) and np.all(z == np.floor(z)) and np.sum(z) <= 1e8,
        "Use whole counts, with no gaps, a total of at most 100 million and no negative values.",
    )
    require(z.sum() > 0, "Add at least one observation.")
    return z.astype(int)


@method(
    "contingency",
    "Contingency table",
    COUNTS,
    "counts",
    "Use numeric counts only. Rows and columns represent categories. A 2 × 2 table also gives Fisher’s exact test and effect estimates.",
    ["confidence", "yates"],
    2,
    64,
)
def contingency(a):
    table = counts(a)
    require(
        2 <= len(table) <= 200 and min(table.sum(0)) > 0 and min(table.sum(1)) > 0,
        "Use 2–200 rows with positive row and column totals.",
    )
    yates = bool(a.opt("yates", False) and table.shape == (2, 2))
    t, p, df, expected = stats.chi2_contingency(table, correction=yates)
    _, pg, _, _ = stats.chi2_contingency(table, correction=False, lambda_="log-likelihood")
    t0 = stats.chi2_contingency(table, correction=False)[0]
    v = np.sqrt(t0 / table.sum() / min(table.shape[0] - 1, table.shape[1] - 1))
    a.table(
        "Independence",
        ["Chi-square", "df", "p", "Likelihood ratio p", "Cramér V", "Total"],
        [[t, df, p, pg, v, table.sum()]],
    )
    a.table("Expected counts", a.names, expected.tolist())
    a.table("Pearson residuals", a.names, ((table - expected) / np.sqrt(expected)).tolist())
    if np.min(expected) < 5:
        a.note("Some expected counts are below 5. The asymptotic chi-square approximation may be unreliable.")
    if yates:
        a.note("Yates continuity correction was used for the Pearson test only.")
    if table.shape == (2, 2):
        from statsmodels.stats.contingency_tables import Table2x2

        odds, p = stats.fisher_exact(table)
        a.table("Fisher’s exact test", ["Sample odds ratio", "Two-sided p"], [[odds, p]])
        if np.all(table > 0):
            effect = Table2x2(table, shift_zeros=False)
            a.table(
                "Effect estimates",
                ["Measure", "Estimate", *ci_header(a.level)],
                [
                    ["Odds ratio", effect.oddsratio, *effect.oddsratio_confint(a.alpha)],
                    ["Risk ratio", effect.riskratio, *effect.riskratio_confint(a.alpha)],
                ],
            )
            a.note(
                "Rows define comparison groups. Column one is the event. Intervals for ratios are log-scale Wald intervals."
            )
        else:
            a.note("Zero cells prevent finite log-scale intervals. No correction was applied.")
    a.plot(
        "Counts",
        "Category",
        "Count",
        [series(n, "bar", np.arange(len(table)), table[:, j]) for j, n in enumerate(a.names)],
        categories=[str(i + 1) for i in range(len(table))],
    )
    count_effects(a, table, t0, df)


@method("mcnemar", "McNemar’s exact test", COUNTS, "counts", "A matched 2 × 2 table of counts.", [], 2, 2)
def mcnemar(a):
    from statsmodels.stats.contingency_tables import mcnemar

    x = counts(a)
    require(x.shape == (2, 2), "Use two rows and two columns.")
    t = mcnemar(x, exact=True)
    a.table("McNemar’s exact test", ["Discordant A", "Discordant B", "p"], [[x[0, 1], x[1, 0], t.pvalue]])


@method(
    "goodness",
    "Goodness of fit for counts",
    COUNTS,
    "goodness",
    "One row per category. Enter observed counts, then optional expected counts, proportions or weights. Omit the expected column to assume equal probabilities. Two categories also give the exact binomial test.",
    ["gofLabels", "gofStatistic", "gofSimulation", "iterations", "seed", "confidence"],
    1,
    3,
)
def goodness(a):
    labeled = a.opt("gofLabels", False)
    require(
        a.k - int(labeled) in (1, 2),
        "Select the observed column and optionally the expected column after the category labels.",
    )
    values = a.complete(text=[0] if labeled else [], minimum=2)
    require(a.n == len(values[0]), "Fill in every count, weight and category label or remove incomplete rows.")
    labels = values.pop(0).tolist() if labeled else [str(i + 1) for i in range(a.n)]
    require(len(set(labels)) == len(labels), "Use a separate row for each unique category.")
    x = values[0]
    require(
        np.all(x >= 0) and np.all(x == np.floor(x)) and 0 < x.sum() <= 1e12,
        "Use whole counts with a positive total up to one trillion.",
    )
    weights = values[1] if len(values) > 1 else np.ones(len(x))
    require(np.all(weights > 0), "Expected weights must be positive.")
    prob = weights / weights.sum()
    require(np.all((prob > 0) & (prob < 1)), "Check the range of expected proportions.")
    expected = prob * x.sum()
    which = a.opt("gofStatistic", "pearson")
    label, exponent = {
        "pearson": ("Chi-square", 1.0),
        "log": ("G", 0.0),
        "cressie": ("Cressie–Read", 2.0 / 3.0),
    }[which]
    t, p = stats.power_divergence(x, expected, lambda_=exponent)
    a.table("Goodness of fit", [label, "df", "p"], [[t, len(x) - 1, p]])
    a.table(
        "Expected counts",
        ["Observed", "Expected", "Residual", "Category", "Probability", "χ² contribution"],
        [[u, v, (u - v) / np.sqrt(v), k, r, (u - v) ** 2 / v] for u, v, k, r in zip(x, expected, labels, prob)],
    )
    highlights = [(label, t), ("df", len(x) - 1), ("Asymptotic p", p)]
    if len(x) == 2:
        test = stats.binomtest(int(x[0]), int(x.sum()), p=prob[0])
        bounds = test.proportion_ci(a.level)
        a.table(
            "Exact binomial test",
            ["Category", "Observed fraction", "Expected fraction", *ci_header(a.level), "p"],
            [[labels[0], x[0] / x.sum(), prob[0], bounds.low, bounds.high, test.pvalue]],
        )
        highlights.append(("Exact p", test.pvalue))
        a.note("The two-sided exact test and Clopper–Pearson interval use the first category as the event.")
    if a.opt("gofSimulation", False):
        n = a.int("iterations", 9999, 100, 100000)
        require(
            n * len(x) <= 30000000, "Use at most 30 million simulated counts. Reduce categories or repetitions."
        )
        hits = 0
        for start in range(0, n, 512):
            draws = a.rng.multinomial(int(x.sum()), prob, size=min(512, n - start))
            simulated = stats.power_divergence(draws, expected, lambda_=exponent, axis=1).statistic
            hits += int(np.sum(simulated >= t - 1e-12 * max(1, abs(t))))
        limits = stats.binomtest(hits, n).proportion_ci(a.level)
        estimate = (hits + 1) / (n + 1)
        a.table(
            "Multinomial simulation",
            ["Repetitions", "Extreme", "p", *ci_header(a.level), "Seed"],
            [[n, hits, estimate, limits.low, limits.high, a.seed]],
        )
        highlights.append(("Simulation p", estimate))
        a.note(
            "A multinomial simulation holds the total fixed. The p estimate includes a plus-one correction. Its interval describes Monte Carlo uncertainty."
        )
    a.highlight(*highlights)
    if len(x) <= 160:
        indices = np.arange(len(x))
        a.plot(
            "Observed and expected counts",
            "Category",
            "Count",
            [series("Observed", "bar", indices, x), series("Expected", "bar", indices, expected)],
            categories=labels,
        )
        a.plot(
            "Pearson residuals",
            "Category",
            "Residual",
            [series("Residual", "bar", indices, (x - expected) / np.sqrt(expected))],
            categories=labels,
            legend=False,
        )
    if min(expected) < 5:
        a.note(
            "Expected counts below 5 may affect the asymptotic approximation. Consider the exact two-category result or simulate counts."
        )
    a.note(
        "Expected weights are normalized to the observed total. The null proportions must be specified independently of these counts."
    )


@method(
    "binomial",
    "Exact binomial test",
    COUNTS,
    "binary",
    "One column containing 1 for an event and 0 otherwise.",
    ["probability", *TEST],
    1,
    1,
)
def binomial(a):
    x = a.col(0)
    require(np.isin(x, [0, 1]).all(), "Enter 0 or 1 for each observation.")
    n = len(x)
    k = int(sum(x))
    p = a.number("probability", 0.5, 0, 1)
    result = stats.binomtest(k, n, p, alternative=alternative(a))
    ci = stats.binomtest(k, n).proportion_ci(a.level)
    a.table(
        "Binomial proportions",
        ["Events", "N", "Fraction", *ci_header(a.level), "Null proportion", "p"],
        [[k, n, k / n, *ci, p, result.pvalue]],
    )
    a.note("Two-sided Clopper–Pearson interval.")


@method("bland_altman", "Bland–Altman agreement", AGREEMENT, "paired", PAIRED, ["confidence"], 2, 2)
def bland(a):
    x, y = a.complete(minimum=3)
    diff = x - y
    centers = (x + y) / 2
    n = len(x)
    mean = np.mean(diff)
    sd = np.std(diff, ddof=1)
    z = stats.norm.ppf((1 + a.level) / 2)
    se = sd * np.sqrt(1 / n + z * z / (2 * (n - 1)))
    rows = []
    lines = [series("Pairs", "points", centers, diff)]
    for j, (label, value) in enumerate(
        [("Bias", mean), ("Lower limit", mean - z * sd), ("Upper limit", mean + z * sd)]
    ):
        rows.append([label, value, *interval(value, sd / np.sqrt(n) if j == 0 else se, n - 1, a.level)])
        lines.append(
            series(
                label,
                "line" if not j else "dash",
                [min(centers), max(centers)],
                [value] * 2,
                paint=1 if not j else 2,
            )
        )
    a.table("Agreement", ["Measure", "Estimate", *ci_header(a.level)], rows)
    a.table("Pairs", ["Pair mean", "Difference"], np.column_stack([centers, diff]))
    a.plot("Bland–Altman", "Pair mean", a.names[0] + " − " + a.names[1], lines, legend=False)
    a.note(
        "First minus second. Limits assume normally distributed differences with constant variance. Confidence intervals for limits use an approximate standard error."
    )


@method(
    "roc",
    "ROC curves",
    AGREEMENT,
    "roc",
    "Enter binary truth (0 or 1), then one score per model. Higher scores indicate class 1.",
    ["confidence"],
    2,
    24,
)
def roc(a):
    truth, *scores = a.complete(minimum=4)
    require(
        np.isin(truth, [0, 1]).all() and min(sum(truth == 0), sum(truth == 1)) >= 2,
        "Use at least two observations of each class.",
    )
    from sklearn.metrics import roc_curve, roc_auc_score

    rows = []
    lines = []
    thresholds = []
    pos_influence = []
    neg_influence = []
    z = stats.norm.ppf((1 + a.level) / 2)
    for name, pred in zip(a.names[1:], scores):
        f, t, c = roc_curve(truth, pred, drop_intermediate=False)
        area = roc_auc_score(truth, pred)
        pos = pred[truth == 1]
        neg = pred[truth == 0]

        def cmp(x, y):
            s = np.sort(y)
            return (np.searchsorted(s, x, "left") + np.searchsorted(s, x, "right")) / (2 * len(s))

        u = cmp(pos, neg)
        v = 1 - cmp(neg, pos)
        pos_influence.append(u)
        neg_influence.append(v)
        se = np.sqrt(np.var(u, ddof=1) / len(u) + np.var(v, ddof=1) / len(v))
        rows.append([name, len(pos), len(neg), area, se, max(0, area - z * se), min(1, area + z * se)])
        thresholds.extend(
            [
                [name, limit if np.isfinite(limit) else "Above maximum", sen, 1 - fpr, sen - fpr]
                for limit, sen, fpr in zip(c, t, f)
            ]
        )
        lines.append(series(name + " · " + format(area, ".3f"), "line", f, t))
    lines.append(series("Chance", "dash", [0, 1], [0, 1], paint=3))
    a.table("Area under ROC", ["Score", "Cases", "Controls", "AUC", "SE", *ci_header(a.level)], rows)
    if len(rows) > 1:
        pairs = []
        for i, j in combinations(range(len(rows)), 2):
            u = pos_influence[i] - pos_influence[j]
            v = neg_influence[i] - neg_influence[j]
            se = np.sqrt(np.var(u, ddof=1) / len(u) + np.var(v, ddof=1) / len(v))
            delta = rows[i][3] - rows[j][3]
            pairs.append(
                [rows[i][0], rows[j][0], delta, se, 2 * stats.norm.sf(abs(delta / se)) if se else None]
            )
        a.table("Paired DeLong comparisons", ["First", "Second", "Difference", "SE", "Unadjusted p"], pairs)
    a.table("Thresholds", ["Score", "Threshold ≥", "Sensitivity", "Specificity", "Youden J"], thresholds)
    a.plot("ROC curves", "1 − specificity", "Sensitivity", lines, bounds=[0, 1, 0, 1])
    a.note(
        "DeLong placement-value variance with half credit for ties. Normal intervals are clipped to [0, 1]. Zero estimated variance, especially with perfect separation, does not imply certainty."
    )
