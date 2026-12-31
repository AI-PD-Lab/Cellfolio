"""Parametric, robust, summary-data and long-form group comparisons."""

from itertools import combinations, zip_longest
import numpy as np
from scipy import stats
from core import method, require, ci_header, series, interval, adjust, finite, METHODS
from comparisons import COMPARE, ANOVA, test_details, alternative, simple_describe
from effects import effect_table, effect_rows, fixed_effects
from counts import nobs, whole


DRAW = ["groupGraph", "error", "showData", "bandwidth"]
INTERVAL = ["confidence", "alternative"]
MODE = "welch=Independent · Welch|student=Independent · pooled|paired=Paired by row"


def register(c, a, select, number, check, vector):
    c.update(
        sampleDesign=select("Design", MODE),
        marginType=select(
            "Question", "equivalent=Equivalence (TOST)|lower=A above lower margin|upper=A below upper margin"
        ),
        marginScale=select("Compare", "difference=Difference of means|ratio=Ratio of geometric means"),
        marginLo=number("Lower difference", -1),
        marginHi=number("Upper difference", 1),
        ratioLo=number("Lower ratio", 0.8, 1e-12, 1e12),
        ratioHi=number("Upper ratio", 1.25, 1e-12, 1e12),
        ratioNull=number("Null ratio", 1, 1e-12, 1e12),
        trimTail=number("Fraction trimmed from each tail", 0.2, 0, 0.49),
        pooledTrim=check("Assume equal trimmed variances"),
        varianceNull=number("Null variance ratio", 1, 1e-12, 1e12),
        groupSummary=select("Spread supplied", "sd=Standard deviation|sem=Standard error of the mean"),
        summaryT=select(
            "Comparison",
            "welch=Independent · Welch|student=Independent · pooled|paired=Paired · specify correlation|one=One sample",
        ),
        withinCorr=number("Correlation within pairs", 0.5, -1, 1),
        summaryF=select("Model", "equal=One-way ANOVA|unequal=Welch|bf=Brown–Forsythe"),
        summaryFollow=select("Pairwise tests", "none=None|control=Compare to first|all=All pairs"),
        longT=select(
            "Comparison",
            "welch=Welch|student=Pooled t test|mann_whitney=Mann–Whitney|paired=Paired t test|wilcoxon=Wilcoxon matched|sign=Sign test",
        ),
        longF=select(
            "Comparison",
            "anova=One-way ANOVA|welch_anova=Welch|brown_forsythe=Brown–Forsythe|kruskal=Kruskal–Wallis|repeated=Repeated measures|friedman=Friedman",
        ),
        longFollow=select("Pairwise tests", "none=None|pairwise=All pairs|control=Compare to first"),
        customWeights=vector("Contrast coefficients"),
        contrastError=select(
            "Error model", "pooled=Pooled within-group|separate=Separate variances|paired=Matched rows"
        ),
        trendOrder=select("Trend", "linear=Linear|quadratic=Quadratic|cubic=Cubic|all=Linear through cubic"),
        trendScores=vector("Numeric positions · automatic if blank"),
    )
    a.update(
        equivalence="TOST equivalence margin noninferiority inferiority superiority one sided paired bioequivalence ratios compare",
        ratio_test="ratio paired t test matched lognormal geometric means fold change unpaired independent",
        trimmed_t="Yuen robust trimmed means t test winsorized unequal variance",
        variance_ratio="variance ratio SD F test equal compare confidence interval",
        summary_t="mean SD SEM n count sample size summary statistics t test comparison independent paired correlation",
        summary_anova="mean SD SEM n sample size summary statistics ANOVA comparison independent Welch Brown Forsythe post hoc",
        t_long="t tests and nonparametric alternatives long format multiple variables matched subjects independent comparison grouping factor",
        anova_long="one way analysis variance long format ANOVA multiple variables matched grouped subjects Friedman Welch repeated",
        contrasts="linear combination planned contrast weights coefficients differences",
        planned_trend="polynomial orthogonal contrasts linear trends quadratic cubic dose order",
    )


def sample(name, rng):
    if name in ("equivalence", "trimmed_t", "ratio_test", "variance_ratio"):
        g = rng.normal(6, 0.9, size=26)
        y = g * 0.89 + rng.normal(0.55, 0.65, size=len(g))
        if name == "trimmed_t":
            g[-1] = 26
        return ["Group A", "Group B"], np.column_stack([g, y]).tolist()
    if name in ("t_long", "anova_long"):
        return ["Condition", "Score"], [
            [k, v]
            for k, n in zip("AB" if name == "t_long" else "ABC", [12, 13, 16])
            for v in rng.normal(n, 2, size=17)
        ]
    if name in ("summary_t", "summary_anova"):
        return ["Group", "Mean", "SD", "N"], [
            ["A", 6.2, 1.5, 23],
            ["B", 8.6, 2.4, 28],
            ["C", 9, 2.1, 19],
            ["D", 10, 2.5, 32],
        ][: (2 if name == "summary_t" else 4)]
    if name in ("contrasts", "planned_trend"):
        return ["A", "B", "C", "D"], rng.normal([3, 5, 7, 6], 1.3, size=(18, 4)).tolist()
    return None


def paired_samples(a):
    design = a.opt("sampleDesign", "welch")
    groups = a.complete(minimum=2) if design == "paired" else a.groups()
    return design, groups


def estimate_chart(a, label, estimate, lo, hi, lines):
    if not np.all(np.isfinite([estimate, lo, hi])):
        return
    data = [series(label, "error", [0], [estimate], [lo], [hi])]
    data.extend(series(name, "dash", [-0.5, 0.5], [v, v], paint=i + 1) for i, (name, v) in enumerate(lines))
    a.plot(label, "", label, data, categories=["Estimate"], horizontal=True)


@method(
    "equivalence",
    "Equivalence and noninferiority",
    COMPARE,
    "groups",
    "One numerical column tests a mean against a reference. Two columns compare A to B. Prespecify scientifically relevant margins and the design.",
    [
        "sampleDesign",
        "marginType",
        "marginScale",
        "reference",
        "ratioNull",
        "marginLo",
        "marginHi",
        "ratioLo",
        "ratioHi",
        "confidence",
    ],
    1,
    2,
)
def equivalence(a):
    require(a.level > 0.5, "Use a confidence level above 50%.")
    design, raw = paired_samples(a)
    k = a.opt("marginType", "equivalent")
    ratio = a.opt("marginScale", "difference") == "ratio"
    ref = a.number("reference", 0)
    if ratio:
        require(all(np.all(g > 0) for g in raw), "Log ratios require positive inputs.")
        ref = np.log(a.number("ratioNull", 1, 1e-12, 1e12))
        left, right = np.log([a.number("ratioLo", 0.8, 1e-12, 1e12), a.number("ratioHi", 1.25, 1e-12, 1e12)])
        groups = [np.log(g) for g in raw]
    else:
        groups = raw
        left, right = a.number("marginLo", -1), a.number("marginHi", 1)
    if k == "equivalent":
        require(left < right, "The lower margin must be smaller than the upper margin.")
    if len(groups) == 1:
        groups = [groups[0] - ref]
    if len(groups) == 1 or design == "paired":
        diff = groups[0] if len(groups) == 1 else groups[0] - groups[1]
        est = np.mean(diff)
        se = stats.sem(diff)
        df = len(diff) - 1
    else:
        est, se, _, _, _, df, _, _ = test_details(a, *groups, equal=design == "student")
    require(se > 0, "The observed differences must vary.")
    lower = (est - left) / se
    upper = (est - right) / se
    p1 = stats.t.sf(lower, df)
    p2 = stats.t.cdf(upper, df)
    p = max(p1, p2) if k == "equivalent" else p1 if k == "lower" else p2
    tf = np.exp if ratio else lambda v: v
    q = stats.t.ppf(a.level, df)
    l, h = est - se * q, est + se * q
    if ratio:
        require(max(abs(l), abs(h)) < 220, "The interval exceeds the stable range for the log transformation.")
    measure = "Geometric ratio" if ratio else "Difference"
    a.table(
        "Margin decision",
        [measure, "SE on test scale", "df", "p", "α", "Meets criterion"],
        [[tf(est), se, df, p, a.alpha, "Yes" if p < a.alpha else "No"]],
    )
    tests = []
    marks = []
    if k != "upper":
        tests.append(["Above lower", tf(left), lower, p1, tf(l)])
        marks.append(("Lower margin", tf(left)))
    if k != "lower":
        tests.append(["Below upper", tf(right), upper, p2, tf(h)])
        marks.append(("Upper margin", tf(right)))
    a.table(
        "One-sided tests", ["Alternative", "Margin", "t", "p", f"{100 * a.level:g}% one-sided bound"], tests
    )
    a.table(
        "Interval for equivalence", ["Level", *ci_header(1 - 2 * a.alpha)], [[1 - 2 * a.alpha, tf(l), tf(h)]]
    )
    estimate_chart(a, measure, tf(est), tf(l), tf(h), marks)
    a.note(
        "The displayed two-sided interval has confidence 1 − 2α. For equivalence both one-sided tests must reject at α and the reported p is the larger of the two. A nonsignificant difference alone cannot establish equivalence."
    )
    if ratio:
        a.note(
            "Tests operate on log values. Estimates, bounds and limits are on the original ratio scale. A single column is compared to the reference ratio denominator."
        )
    if a.k == 2:
        a.note(
            "Direction is first minus second or first divided by second. For noninferiority choose the side matching the outcome direction."
        )


@method(
    "ratio_test",
    "Geometric mean ratio",
    COMPARE,
    "groups",
    "Two positive numeric columns. Use matching for paired values. Tests use natural logs and report back-transformed estimates.",
    ["sampleDesign", "ratioNull", *INTERVAL],
    2,
    2,
)
def ratio_test(a):
    design, raw = paired_samples(a)
    require(all(np.all(g > 0) for g in raw), "A log-ratio test requires strictly positive observations.")
    x, y = [np.log(g) for g in raw]
    ref = a.number("ratioNull", 1, 1e-12, 1e12)
    l = np.log(ref)
    diff, se, lo, hi, t, df, p, _ = test_details(
        a, x - l, y, paired=design == "paired", equal=design == "student"
    )
    require(
        max(abs(lo + l), abs(hi + l)) < 220, "The interval exceeds the stable range for the log transformation."
    )
    r, low, high = np.exp([diff + l, lo + l, hi + l])
    a.table(
        "Log-scale t test",
        ["Ratio A / B", *ci_header(a.level), "Null ratio", "Log ratio", "SE (log)", "t", "df", "p"],
        [[r, low, high, ref, diff + l, se, t, df, p]],
    )
    a.table(
        "Geometric means",
        ["Group", "N", "Geometric mean", "Geometric SD"],
        [[name, len(g), np.exp(g.mean()), np.exp(np.std(g, ddof=1))] for name, g in zip(a.names, [x, y])],
    )
    estimate_chart(a, "Geometric mean ratio", r, low, high, [("Null ratio", ref)])
    a.pair(0, 1, p)
    a.compare(raw, design == "paired")
    a.note(
        "Intervals are two-sided. The ratio is first over second. The geometric SD is the exponent of the sample SD on the log scale."
    )


@method(
    "trimmed_t",
    "Yuen’s trimmed t test",
    COMPARE,
    "groups",
    "Two independent columns. Specify the fraction to trim from each tail. Variance estimates use Winsorized observations.",
    ["trimTail", "pooledTrim", *INTERVAL, *DRAW],
    2,
    2,
)
def trimmed(a):
    trim = a.number("trimTail", 0.2, 0, 0.49)
    groups = a.groups()
    rows = []
    for name, g in zip(a.names, groups):
        cut = int(trim * len(g))
        require(len(g) - 2 * cut >= 2, "Trim fewer observations.")
        vals = np.sort(g)
        win = np.clip(g, vals[cut], vals[-cut - 1])
        rows.append(
            [name, len(g), cut, len(g) - 2 * cut, stats.trim_mean(g, trim), np.var(win, ddof=2 * cut + 1)]
        )
    fit = stats.ttest_ind(*groups, equal_var=a.opt("pooledTrim", False), alternative=alternative(a), trim=trim)
    require(np.isfinite(fit.statistic), "The remaining values need variation.")
    ci = stats.ttest_ind(*groups, equal_var=a.opt("pooledTrim", False), trim=trim).confidence_interval(a.level)
    a.table(
        "Trimmed samples",
        ["Group", "N", "Trimmed per tail", "Retained", "Trimmed mean", "Adjusted Winsor variance"],
        rows,
    )
    a.table(
        "Yuen test",
        ["A minus B", *ci_header(a.level), "t", "df", "p"],
        [[rows[0][4] - rows[1][4], *ci, fit.statistic, fit.df, fit.pvalue]],
    )
    a.note(
        "Graphs show the untrimmed data. The numerical interval is a two-sided interval for the difference between trimmed means."
    )
    a.pair(0, 1, fit.pvalue)
    a.compare(groups)


@method(
    "variance_ratio",
    "Variance and SD ratios",
    COMPARE,
    "groups",
    "Independent normally distributed samples. Compare the variance of A divided by that of B.",
    ["varianceNull", *INTERVAL],
    2,
    2,
)
def variance_ratio(a):
    x, y = a.groups()
    simple_describe(a, [x, y])
    v, w = np.var(x, ddof=1), np.var(y, ddof=1)
    require(min(v, w) > 0, "Both groups must vary.")
    r = v / w
    df1 = len(x) - 1
    df2 = len(y) - 1
    ref = a.number("varianceNull", 1, 1e-12, 1e12)
    stat = r / ref
    left = stats.f.cdf(stat, df1, df2)
    right = stats.f.sf(stat, df1, df2)
    p = {"two-sided": min(1.0, 2 * min(left, right)), "less": left, "greater": right}[alternative(a)]
    low, high = r / stats.f.ppf([1 - a.alpha / 2, a.alpha / 2], df1, df2)
    a.table(
        "Ratios",
        ["Measure", "Estimate", *ci_header(a.level)],
        [["Variance", r, low, high], ["SD", np.sqrt(r), np.sqrt(low), np.sqrt(high)]],
    )
    a.table("F test", ["F", "df 1", "df 2", "Null variance ratio", "p"], [[stat, df1, df2, ref, p]])
    estimate_chart(a, "Variance ratio", r, low, high, [("Null ratio", ref)])
    a.note("Two-sided limits use the central F distribution. This comparison is sensitive to non-normality.")


def means(a, limit):
    names, m, s, n = nobs(a, 3, limit)
    n = whole(n, True)
    require(min(n) >= 2 and min(s) >= 0, "Use N of at least two with nonnegative SD or SEM.")
    if a.opt("groupSummary", "sd") == "sem":
        s = s * np.sqrt(n)
    se = s / np.sqrt(n)
    lo, hi = interval(m, se, n - 1, a.level)
    a.table(
        "Summary data",
        ["Group", "N", "Mean", "SD", "SEM", *ci_header(a.level)],
        list(zip(names, n, m, s, se, lo, hi)),
    )
    a.plot(
        "Reported means",
        "Group",
        "Mean",
        [series("Interval", "error", range(len(n)), m, lo, hi)],
        categories=names,
        legend=False,
    )
    return names, m, s, n


def summary_diff(m, s, n, design="welch", corr=0, ref=0):
    if design in ("paired", "one"):
        paired = design == "paired"
        if paired:
            require(n[0] == n[1], "Provide the same N for both paired samples.")
        v = s[0] ** 2 if not paired else s[0] ** 2 + s[1] ** 2 - 2 * s[0] * s[1] * corr
        se = np.sqrt(max(0.0, v) / n[0])
        df = n[0] - 1
        delta = m[0] - (m[1] if paired else ref)
    else:
        delta = m[0] - m[1]
        z = s * s / n
        if design == "student":
            df = sum(n) - 2
            se = np.sqrt(np.dot(n - 1, s * s) / df * np.sum(1 / n))
        else:
            require(z.sum() > 0, "The groups have no estimated sampling variance.")
            df = z.sum() ** 2 / (z * z / (n - 1)).sum()
            se = np.sqrt(z.sum())
    require(se > 0, "A t statistic requires variation.")
    return delta, se, df


def tails(value, df, side):
    return (
        2 * stats.t.sf(abs(value), df)
        if side == "two-sided"
        else stats.t.cdf(value, df)
        if side == "less"
        else stats.t.sf(value, df)
    )


@method(
    "summary_t",
    "t test from summary data",
    COMPARE,
    "summary",
    "Rows are samples. Enter mean, SD or SEM and sample size. An optional first column can identify each sample. A paired test also needs the within-pair correlation.",
    ["summaryT", "groupSummary", "withinCorr", "reference", *INTERVAL],
    3,
    4,
)
def summary_t(a):
    names, m, s, n = means(a, 2)
    design = a.opt("summaryT", "welch")
    require((len(m) == 1) == (design == "one"), "Use one row for a one-sample test, otherwise two rows.")
    delta, se, df = summary_diff(m, s, n, design, a.number("withinCorr", 0.5, -1, 1), a.number("reference", 0))
    p = tails(delta / se, df, alternative(a))
    a.table(
        "Comparison",
        ["Difference", "SE", *ci_header(a.level), "t", "df", "p"],
        [[delta, se, *interval(delta, se, df, a.level), delta / se, df, p]],
    )
    if design in ("one", "paired"):
        effects = effect_rows(a.level, delta, se * np.sqrt(n[0]), n[0], paired=design == "paired")
    else:
        effects = effect_rows(a.level, delta, s[0], n[0], s[1], n[1], welch=design == "welch")
    effect_table(a, effects, design == "welch")
    if len(n) == 2:
        a.out["plots"][0]["tests"] = [dict(a=0, b=1, p=p, test="t test", adjusted=False)]
    if design == "paired":
        a.note(
            "The supplied correlation must refer to the same pairs as both means and SDs. Matched SD is reconstructed from their covariance."
        )
    a.note(
        "Differences use first minus second or observed minus reference. Intervals are two-sided. The calculation uses summaries only."
    )


@method(
    "summary_anova",
    "ANOVA from summary data",
    ANOVA,
    "summary",
    "Independent groups, one row each. Enter mean, SD or SEM and N. Optional group names on the left.",
    ["summaryF", "groupSummary", "summaryFollow", "confidence", "adjust"],
    3,
    4,
)
def summary_anova(a):
    from statsmodels.stats.oneway import anova_generic

    labels, m, s, n = means(a, 40)
    require(len(n) >= 2, "Choose at least two groups.")
    model = a.opt("summaryF", "equal")
    require(
        np.max(s) > 0 and (model == "equal" or np.min(s) > 0), "Use positive group variability for this model."
    )
    fit = anova_generic(m, s * s, n.astype(float), use_var=model)
    f = fit.statistic
    a.table("Omnibus test", ["F", "df 1", "df 2", "p"], [[f, *fit.df, fit.pvalue]])
    within = np.dot(s * s, n - 1)
    if model == "equal":
        between = np.sum(n * (m - np.average(m, weights=n)) ** 2)
        fixed_effects(
            a, [("Between", between, len(n) - 1, f)], between + within, within, n.sum() - len(n), n.sum()
        )
    k = a.opt("summaryFollow", "none")
    if k == "planned":
        require(a.k == 4, "Add a column of distinct group names before comparing summary rows.")
        from contrast_plans import group_plan

        return group_plan(a, labels, m, s * s, n, model == "equal")
    if k != "none":
        pairs = [(j, 0) for j in range(1, len(n))] if k == "control" else list(combinations(range(len(n)), 2))
        rows = []
        for i, j in pairs:
            if model == "equal":
                df = n.sum() - len(n)
                delta = m[i] - m[j]
                se = np.sqrt(within / df * (1 / n[i] + 1 / n[j]))
            else:
                delta, se, df = summary_diff(m[[i, j]], s[[i, j]], n[[i, j]])
            rows.append(
                [
                    labels[i],
                    labels[j],
                    delta,
                    se,
                    *interval(delta, se, df, a.level),
                    delta / se,
                    df,
                    tails(delta / se, df, "two-sided"),
                ]
            )
        pc = adjust([r[-1] for r in rows], a.opt("adjust", "holm"))
        a.table(
            "Mean differences",
            ["A", "B", "Difference", "SE", *ci_header(a.level), "t", "df", "p", "Adjusted p"],
            [r + [p] for r, p in zip(rows, pc)],
        )
        for (i, j), p in zip(pairs, pc):
            a.pair(i, j, p, "Mean difference", a.opt("adjust", "holm") != "none")
        a.out["plots"][0]["tests"] = a.pairs
        a.note(
            "Pairwise intervals are pointwise. One family uses "
            + ("the common residual variance." if model == "equal" else "two-sample Welch tests.")
        )


def grouped(a, matched):
    if matched:
        require(a.k == 3, "Choose a grouping column, a response, then the subject identifier.")
    else:
        require(a.k == 2, "Choose only the grouping column and the numerical response for independent groups.")
    g, x, *subject = a.complete(text=[0, 2], minimum=4)
    names = a.levels(0, g.tolist())
    require(
        2 <= len(names) <= 40 and all(len(h) <= 120 for h in names),
        "Use 2–40 groups with short, distinct names.",
    )
    if matched:
        ids = {}
        for h, v, j in zip(g, x, subject[0]):
            record = ids.setdefault(j, {})
            require(h not in record, "There is more than one observation per subject and condition.")
            record[h] = float(v)
        rows = [[record[h] for h in names] for record in ids.values() if len(record) == len(names)]
        if len(rows) < len(ids):
            a.note(f"Excluded {len(ids) - len(rows)} subjects without every condition.")
        require(len(rows) >= 2, "Use two or more complete subjects.")
        a.note("Paired rows were matched by subject identifier.")
    else:
        groups = [x[g == name].tolist() for name in names]
        require(
            max(map(len, groups)) * len(groups) <= 1_000_000, "Reduce the imbalance or the number of groups."
        )
        rows = [list(r) for r in zip_longest(*groups)]
    return dict(headers=names, rows=rows)


@method(
    "t_long",
    "Two groups from long data",
    COMPARE,
    "long",
    "Group then response. For matched designs, add a third subject ID column. The first listed group is A. Change category order to choose it.",
    ["longT", *INTERVAL, *DRAW],
    2,
    3,
)
@method(
    "anova_long",
    "Group analysis from long data",
    ANOVA,
    "long",
    "Group then response, one row per observation. For repeated measures, add a third column of subject identifiers.",
    ["longF", "longFollow", "adjust", "confidence", *DRAW],
    2,
    3,
)
def long_test(a):
    from catalog import analyze

    method = a.opt("longT", "welch") if a.key == "t_long" else a.opt("longF", "anova")
    table = grouped(a, method in ("paired", "wilcoxon", "sign", "repeated", "friedman"))
    opts = {k: a.options[k] for k in METHODS[method]["controls"] if k in a.options}
    if a.key == "anova_long":
        opts["posthoc"] = a.opt("longFollow", "none")
        if opts["posthoc"] == "planned":
            require(
                method not in ("kruskal", "friedman"),
                "Choose a mean-based analysis to plan weighted comparisons.",
            )
    nested = analyze(dict(method=method, table=table, options=opts))
    a.note(
        "Comparison · "
        + nested["title"]
        + ". "
        + ("Custom group order." if a.order.custom else "Group order follows first occurrence.")
    )
    a.out["plots"] = nested["plots"]
    a.out["tables"] = nested["tables"]
    a.out["software"].update(nested["software"])
    for message in nested["notes"]:
        a.note(message)
    a.table("Measurements used", table["headers"], table["rows"])


def numeric_list(a, key, default):
    raw = a.opt(key, "")
    if isinstance(raw, str):
        raw = raw.replace(",", " ").split()
    if not raw:
        return np.asarray(default, dtype=float)
    require(len(raw) == a.k, "Enter one number per group in the selected order.")
    return np.array([finite(v, "value", -1e10, 1e10) for v in raw])


@method(
    "contrasts",
    "Planned linear contrast",
    ANOVA,
    "groups",
    "Specify one weight per group, summing to zero. By default compare the first group with the average of all remaining groups.",
    ["contrastError", "customWeights", *INTERVAL],
    2,
    40,
)
@method(
    "planned_trend",
    "Polynomial trends",
    ANOVA,
    "groups",
    "Numeric columns in order of increasing position. Contrasts are orthogonal with equal weight per position. Enter one position per column for unequal spacing.",
    ["contrastError", "trendOrder", "trendScores", "confidence", "adjust"],
    2,
    40,
)
def planned(a):
    model = a.opt("contrastError", "pooled")
    g = a.complete(minimum=2) if model == "paired" else a.groups()
    simple_describe(a, g)
    if a.key == "contrasts":
        w = numeric_list(a, "customWeights", [1] + [-1 / (a.k - 1)] * (a.k - 1))
        require(
            np.ptp(w) > 0 and abs(w.sum()) <= 1e-10 * abs(w).sum(),
            "Contrast coefficients must be nonzero and sum to zero.",
        )
        items = [("Contrast", w)]
    else:
        z = numeric_list(a, "trendScores", np.arange(1, a.k + 1))
        require(np.all(np.diff(z) > 0), "Enter increasing positions with no duplicates.")
        degree = a.opt("trendOrder", "linear")
        degrees = ["linear", "quadratic", "cubic"]
        num = min(a.k - 1, 3) if degree == "all" else degrees.index(degree) + 1
        require(num < a.k, "Use more columns for the selected trend order.")
        v = (z - z.mean()) / np.ptp(z)
        q, r = np.linalg.qr(np.vander(v, N=num + 1, increasing=True))
        require(min(abs(np.diag(r))) > 1e-10, "Use more distinct positions or a lower polynomial order.")
        items = [
            (name.title(), q[:, i] * np.sign(r[i, i]))
            for i, name in enumerate(degrees[:num], 1)
            if name == degree or degree == "all"
        ]
    n = np.array(list(map(len, g)))
    v = np.array([np.var(x, ddof=1) for x in g])
    m = np.array([x.mean() for x in g])
    rows = []
    for title, w in items:
        if model == "paired":
            se = stats.sem(np.column_stack(g) @ w)
            df = n[0] - 1
        elif model == "pooled":
            df = sum(n) - len(n)
            se = np.sqrt(np.dot(n - 1, v) / df * np.sum(w**2 / n))
        else:
            var = w**2 * v / n
            require(var.sum() > 0, "The selected contrast has zero variance.")
            se = np.sqrt(var.sum())
            df = var.sum() ** 2 / (var**2 / (n - 1)).sum()
        require(se > 1e-14 * max(abs(m @ w), 1e-20), "The selected contrast needs variation.")
        t = m @ w / se
        p = tails(t, df, alternative(a))
        rows.append([title, m @ w, se, *interval(m @ w, se, df, a.level), t, df, p])
    pc = adjust([r[-1] for r in rows], a.opt("adjust", "holm"))
    a.table(
        "Planned contrasts",
        ["Component", "Estimate", "SE", *ci_header(a.level), "t", "df", "p", "Adjusted p"],
        [r + [p] for r, p in zip(rows, pc)],
    )
    a.table("Weights", ["Component", *a.names], [[name, *w] for name, w in items])
    a.plot(
        "Planned contrasts",
        "Component",
        "Estimate",
        [
            series("Interval", "error", range(len(items)), *[[r[k] for r in rows] for k in (1, 3, 4)]),
            series("Zero", "dash", [-0.5, len(items) - 0.5], [0, 0]),
        ],
        categories=[h for h, w in items],
        horizontal=True,
        legend=False,
    )
    if a.key == "planned_trend":
        a.plot(
            "Trend",
            "Position",
            "Group mean",
            [series("Means", "lineerror", z, m, *interval(m, np.sqrt(v / n), n - 1, a.level))],
            legend=False,
        )
        a.note(
            "Weights have unit Euclidean norm and positive leading coefficients. Estimates are contrasts, not coefficients in the original measurement units. The means plot uses pointwise t intervals."
        )
    a.note(
        {
            "pooled": "Independent groups with a common within-group variance.",
            "separate": "Independent groups with a Satterthwaite approximation for each contrast.",
            "paired": "Matched contrasts are formed within each complete row.",
        }[model]
    )
