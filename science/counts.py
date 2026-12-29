"""Independent and matched categorical data, rates and fixed-margin inference."""

from itertools import combinations
import numpy as np
from scipy import stats
from core import method, require, adjust, ci_header, series
from comparisons import COUNTS, alternative, counts


def register(c, a, select, number, check, vector):
    c.update(
        fractionCI=select(
            "Intervals",
            "wilson=Wilson score|beta=Clopper–Pearson|agresti_coull=Agresti–Coull|jeffreys=Jeffreys|normal=Wald",
        ),
        fractionLabels=select("Comparisons", "none=None|control=Compare to first|all=All pairs"),
        fractionTest=select("Test", "fisher=Fisher exact|score=Pooled score"),
        usePercent=check("Express proportions as percent", True),
        unconditional=select("Unconditional tests", "none=Off|barnard=Barnard|boschloo=Boschloo|both=Both"),
        scorePooled=check("Pool variance for Barnard", True),
        rrCorrection=select(
            "Approximate ratio intervals",
            "none=No continuity correction|zeros=Add ½ to all cells if any zero|always=Add ½ to all cells",
        ),
        mhContinuity=check("Continuity correction for association"),
        breslowCorrection=check("Tarone adjustment for homogeneity", True),
        incidenceScale=number("Rate per exposure units", 1000, 1e-12, 1e8),
        rateCI=select("Rate interval", "exact-c=Exact Poisson|score=Score|jeffreys=Jeffreys"),
        rateTest=select("Rate comparison", "exact=Conditional binomial|score=Score"),
        exactStatistic=select(
            "Extremeness", "prob=Table probability|pearson=Pearson χ²|deviance=Likelihood ratio"
        ),
        squareMode=select("Marginal homogeneity", "stuart_maxwell=Stuart–Maxwell|bhapkar=Bhapkar"),
        caScale=select(
            "Scale coordinates",
            "symmetric=Symmetric scaling|row=Row principal|column=Column principal|principal=Both principal",
        ),
        caAxis=number("First dimension", 1, 1, 62, 1),
        caOther=number("Second dimension", 2, 1, 63, 1),
    )
    a.update(
        proportions="confidence intervals proportions proportions tests events out of total fractions incidence CI exact Wilson Clopper Pearson odds risk multiple binomial",
        two_proportions="fisher exact two proportions chi square relative risk difference ratio odds Barnard Boschloo score Newcombe 2x2",
        proportions_trend="Cochran Armitage proportions ordinal linear chi squared ordered categories trend",
        stratified_counts="Cochran Mantel Haenszel CMH common odds ratio strata homogeneity Breslow Day Tarone",
        poisson_rates="compare event rates incidence density exact confidence intervals Poisson rate ratios exposures time",
        random_table="Fisher Freeman Halton rxc exact contingency Monte Carlo sample fixed margins count test chi square independence",
        paired_binary="Cochran Q McNemar matched repeated categorical binary outcomes yes no",
        square_counts="paired square symmetry Bowker Stuart Maxwell Bhapkar marginal homogeneity multi-category agreement",
        correspondence="correspondence analysis nominal contingency matrix chi squared association inertia CA components ordination biplot",
    )


def sample(name, rng):
    if name == "proportions":
        return ["Group", "Events", "Total"], [["A", 10, 50], ["B", 21, 64], ["C", 29, 72], ["D", 25, 40]]
    if name == "two_proportions":
        return ["Event", "Other"], [[7, 8], [12, 3]]
    if name == "proportions_trend":
        return ["Rank", "Events", "Total"], [[1, 8, 50], [2, 12, 56], [3, 21, 62], [4, 24, 57], [5, 26, 54]]
    if name == "stratified_counts":
        return ["Stratum", "A event", "A other", "B event", "B other"], [
            ["Site " + str(i + 1), *r]
            for i, r in enumerate([[12, 15, 4, 19], [15, 26, 8, 25], [8, 14, 7, 23], [16, 23, 11, 30]])
        ]
    if name == "poisson_rates":
        return ["Group", "Events", "Exposure"], [
            ["A", 7, 2500],
            ["B", 16, 3560],
            ["C", 14, 2045],
            ["D", 18, 2100],
        ]
    if name == "random_table":
        return ["A", "B", "C", "D"], [[1, 4, 3, 7], [9, 4, 2, 6], [1, 0, 3, 8]]
    if name == "paired_binary":
        return ["First", "Second", "Third", "Fourth"], (
            rng.random((39, 4)) < np.array([0.3, 0.42, 0.49, 0.61])
        ).astype(int).tolist()
    if name == "square_counts":
        return ["Low", "Middle", "High"], [[33, 6, 3], [8, 26, 11], [2, 4, 39]]
    if name == "correspondence":
        return ["North", "East", "South", "West"], [
            [38, 10, 5, 21],
            [14, 34, 11, 9],
            [7, 2, 24, 13],
            [25, 8, 23, 47],
            [25, 9, 13, 35],
        ]
    return None


def nobs(a, n, limit=250):
    if a.k == n:
        v = a.complete()
        labels = [str(i + 1) for i in range(a.n)]
    else:
        labels, *v = a.complete(text=[0])
        labels = labels.tolist()
    require(len(v[0]) == a.n <= limit, f"Provide 1 to {limit} rows without blanks.")
    require(
        len(set(labels)) == len(labels) and all(0 < len(s) <= 120 for s in labels),
        "Use distinct row names up to 120 characters.",
    )
    return labels, *v


def whole(values, positive=False):
    require(
        np.all(values >= int(positive)) and np.all(values == np.floor(values)) and values.sum() <= 1e8,
        "Enter nonnegative whole counts with positive denominators, totaling at most 100 million.",
    )
    return values.astype(int)


def events(x, n):
    x = whole(x)
    n = whole(n, True)
    require(np.all(x <= n), "Event counts cannot exceed totals.")
    return x, n


def interval_graph(a, names, mean, low, high, label):
    if len(names) <= 80:
        a.plot(
            label,
            "Group",
            label,
            [series(label, "error", range(len(names)), mean, low, high)],
            categories=names,
            horizontal=True,
            legend=False,
        )
    else:
        a.note("Use up to 80 groups to display an interval plot.")


def pairs(a, count):
    k = a.opt("fractionLabels", "none")
    if k == "none":
        return []
    require(count >= 2, "Use two or more groups to compare.")
    if k == "control":
        return [(i, 0) for i in range(1, count)]
    require(count <= 40, "Select no more than 40 groups for all pairwise tests.")
    return list(combinations(range(count), 2))


def score_test(x1, n1, x2, n2, side="two-sided"):
    p = (x1 + x2) / (n1 + n2)
    if p == 0 or p == 1:
        return 0.0, 1.0
    z = (x1 / n1 - x2 / n2) / np.sqrt(p * (1 - p) * (1 / n1 + 1 / n2))
    return z, (
        2 * stats.norm.sf(abs(z))
        if side == "two-sided"
        else stats.norm.cdf(z)
        if side == "less"
        else stats.norm.sf(z)
    )


def proportions_ci(a, labels, x, n):
    from statsmodels.stats.proportion import proportion_confint

    percent = a.opt("usePercent", True)
    scale = 100 if percent else 1
    method = a.opt("fractionCI", "wilson")
    lo, hi = proportion_confint(x, n, alpha=a.alpha, method=method)
    y = x / n
    title = "Percent" if percent else "Proportion"
    a.table(
        "Binomial proportions",
        ["Group", "Events", "N", title, *ci_header(a.level)],
        list(zip(labels, x, n, scale * y, scale * lo, scale * hi)),
    )
    interval_graph(a, labels, y * scale, lo * scale, hi * scale, title)
    a.note(
        "Intervals are per group. "
        + {
            "wilson": "Wilson score intervals.",
            "beta": "Equal-tailed Clopper–Pearson intervals.",
            "agresti_coull": "Agresti–Coull intervals.",
            "normal": "Wald intervals are clipped to 0–1 and can be unreliable with sparse counts.",
            "jeffreys": "Equal-tailed credible intervals use the Jeffreys prior.",
        }[method]
    )
    return scale


@method(
    "proportions",
    "Proportions and intervals",
    COUNTS,
    "counts",
    "Use events and total per group. Optionally add group names on the left. Groups must be independent.",
    ["fractionCI", "usePercent", "confidence", "fractionLabels", "fractionTest", "adjust"],
    2,
    3,
)
def proportions(a):
    labels, x, n = nobs(a, 2)
    x, n = events(x, n)
    scale = proportions_ci(a, labels, x, n)
    y = x / n
    if len(n) > 1 and 0 < x.sum() < n.sum():
        stat, p, df, expected = stats.chi2_contingency(np.stack([x, n - x], axis=1), correction=False)
        a.table(
            "Pearson test of equal proportions",
            ["χ²", "df", "p", "Smallest expected count"],
            [[stat, df, p, expected.min()]],
        )
        if expected.min() < 5:
            a.note("The overall asymptotic test has expected counts below 5.")
    rows = []
    method = a.opt("fractionTest", "fisher")
    for i, j in pairs(a, len(n)):
        if method == "fisher":
            p = stats.fisher_exact([[x[i], n[i] - x[i]], [x[j], n[j] - x[j]]]).pvalue
        else:
            p = score_test(x[i], n[i], x[j], n[j])[1]
        rows.append([labels[i], labels[j], scale * (y[i] - y[j]), p])
    if rows:
        pc = adjust([r[-1] for r in rows], a.opt("adjust", "holm"))
        a.table(
            "Independent proportions",
            ["A", "B", "Difference" + (" (pp)" if scale == 100 else ""), "p", "Adjusted p"],
            [r + [p] for r, p in zip(rows, pc)],
        )
        a.note("Differences are A minus B. All two-sided comparisons form one testing family.")


def present(v):
    return "∞" if np.isposinf(v) else "−∞" if np.isneginf(v) else v


@method(
    "two_proportions",
    "Two proportions and exact tests",
    COUNTS,
    "counts",
    "A 2 × 2 count table. Rows are independent groups A and B. Columns are event and non-event. Tests compare A to B.",
    ["alternative", "confidence", "fractionCI", "usePercent", "rrCorrection", "unconditional", "scorePooled"],
    2,
    2,
)
def binary(a):
    from statsmodels.stats.proportion import confint_proportions_2indep
    from statsmodels.stats.contingency_tables import Table2x2

    table = counts(a)
    require(
        table.shape == (2, 2) and min(table.sum(axis=0)) > 0 and min(table.sum(axis=1)) > 0,
        "Use two rows with positive row and column totals.",
    )
    x = table[:, 0]
    n = table.sum(axis=1)
    side = alternative(a)
    scale = proportions_ci(a, ["A", "B"], x, n)
    z, p = score_test(x[0], n[0], x[1], n[1], side)
    test = stats.fisher_exact(table, alternative=side)
    tests = [["Fisher conditional", present(test.statistic), test.pvalue], ["Pooled score", z, p]]
    extra = a.opt("unconditional", "none")
    if extra != "none":
        require(table.sum() <= 250, "Use up to 250 total observations for unconditional exact tests.")
        # scipy uses columns as the two samples for unconditional tests.
        if extra in ("barnard", "both"):
            t = stats.barnard_exact(table.T, alternative=side, pooled=a.opt("scorePooled", True), n=64)
            tests.append(["Barnard", present(t.statistic), t.pvalue])
        if extra in ("boschloo", "both"):
            t = stats.boschloo_exact(table.T, alternative=side, n=64)
            tests.append(["Boschloo", t.statistic, t.pvalue])
        a.note(
            "Barnard uses a Wald statistic and Boschloo uses a one-sided Fisher probability. For Boschloo the two-sided p value doubles the smaller tail and is capped at one."
        )
    a.table("Tests of equality", ["Test", "Statistic", "p"], tests)
    delta = scale * (x[0] / n[0] - x[1] / n[1])
    ci = confint_proportions_2indep(x[0], n[0], x[1], n[1], compare="diff", method="newcomb", alpha=a.alpha)
    odds = stats.contingency.odds_ratio(table, kind="conditional")
    lim = odds.confidence_interval(confidence_level=a.level)
    rows = [
        ["Difference" + (" (pp)" if scale == 100 else ""), delta, *[scale * i for i in ci]],
        ["Conditional odds ratio", *[present(v) for v in (odds.statistic, lim.low, lim.high)]],
    ]
    k = a.opt("rrCorrection", "none")
    correct = k == "always" or (k == "zeros" and (table == 0).any())
    if (table > 0).all() or correct:
        fit = Table2x2(table.astype(float) + (0.5 if correct else 0), shift_zeros=False)
        rows.extend(
            [
                ["Risk ratio", fit.riskratio, *fit.riskratio_confint(a.alpha)],
                ["Sample odds ratio", fit.oddsratio, *fit.oddsratio_confint(a.alpha)],
            ]
        )
        a.note(
            "The risk ratio and sample odds ratio use approximate log-scale Wald intervals."
            + (" Only those estimates and intervals add 0.5 in every cell." if correct else "")
        )
    else:
        a.note(
            "Zero cells prevent some finite log-ratio intervals. The conditional odds ratio and difference use the original counts."
        )
    a.table("Effect sizes", ["Measure", "Estimate", *ci_header(a.level)], rows)
    a.note(
        "All intervals are two-sided. The difference is A minus B with a Newcombe score interval. The conditional odds ratio uses an exact interval. The Fisher statistic is the uncorrected sample odds ratio."
    )


@method(
    "proportions_trend",
    "Trend in proportions",
    COUNTS,
    "counts",
    "Events and totals in ordered rows. Optionally place ordered numerical scores in the first column. Larger scores define the positive trend.",
    ["alternative", "usePercent", "fractionCI", "confidence"],
    2,
    3,
)
def trend(a):
    v = a.complete(minimum=3)
    require(len(v[0]) == a.n <= 250, "Enter 3–250 complete rows.")
    scores = v[0] if a.k == 3 else np.arange(1, a.n + 1)
    require(np.all(np.diff(scores) > 0), "Sort the rows by strictly increasing scores.")
    x, n = events(*v[-2:])
    p = x.sum() / n.sum()
    require(0 < p < 1, "Use at least one event and one non-event.")
    w = scores - np.average(scores, weights=n)
    z = np.dot(w, x) / np.sqrt(p * (1 - p) * np.dot(w * w, n))
    side = alternative(a)
    prob = (
        2 * stats.norm.sf(abs(z))
        if side == "two-sided"
        else stats.norm.cdf(z)
        if side == "less"
        else stats.norm.sf(z)
    )
    a.table("Cochran–Armitage trend", ["Z", "χ²", "df", "p", "Pooled fraction"], [[z, z * z, 1, prob, p]])
    scale = proportions_ci(a, [f"{s:g}" for s in scores], x, n)
    a.plot(
        "Ordered proportions",
        "Score",
        "Percent" if scale == 100 else "Proportion",
        [series("Observed", "linepoints", scores, scale * x / n)],
        legend=False,
    )
    a.note(
        "The asymptotic score test uses the pooled binomial variance without continuity correction. A positive Z indicates an increasing trend."
    )


@method(
    "stratified_counts",
    "Stratified 2 × 2 tables",
    COUNTS,
    "counts",
    "One row per independent stratum. Enter A events, A non-events, B events and B non-events. Optional stratum name on the left.",
    ["confidence", "mhContinuity", "breslowCorrection"],
    4,
    5,
)
def stratified(a):
    from statsmodels.stats.contingency_tables import StratifiedTable

    names, *values = nobs(a, 4)
    require(a.n >= 2, "Use two or more independent strata.")
    data = whole(np.asarray(values)).T.reshape(-1, 2, 2)
    require(
        np.all(data.sum(1) > 0) and np.all(data.sum(2) > 0),
        "Each stratum must have positive row and column margins.",
    )
    strata = StratifiedTable(np.moveaxis(data, 0, 2))
    theta = strata.oddsratio_pooled
    require(0 < theta < np.inf, "The common odds ratio is at a boundary. Check the sparse strata.")
    ci = strata.oddsratio_pooled_confint(alpha=a.alpha)
    t = strata.test_null_odds(correction=a.opt("mhContinuity", False))
    a.table(
        "Mantel–Haenszel summary",
        ["Strata", "Common OR", *ci_header(a.level), "CMH χ²", "df", "p"],
        [[a.n, theta, *ci, t.statistic, 1, t.pvalue]],
    )
    adj = a.opt("breslowCorrection", True)
    if abs(theta - 1) < 1e-8:
        # The quadratic for the expected upper left cell becomes linear at OR=1.
        n = data.sum((1, 2))
        expected = data.sum(1)[:, :, None] * data.sum(2)[:, None, :] / n[:, None, None]
        var = 1 / (1 / expected).sum((1, 2))
        diff = data[:, 0, 0] - expected[:, 0, 0]
        stat = np.sum(diff**2 / var) - (diff.sum() ** 2 / var.sum() if adj else 0)
        ph = stats.chi2.sf(stat, a.n - 1)
    else:
        test = strata.test_equal_odds(adjust=adj)
        stat, ph = test.statistic, test.pvalue
    if np.isfinite(stat):
        a.table(
            "Breslow–Day homogeneity" + (" · Tarone" if adj else ""),
            ["χ²", "df", "p"],
            [[max(0.0, stat), a.n - 1, ph]],
        )
    else:
        a.note("The homogeneity statistic could not be estimated for these strata.")
    rows = []
    for name, z in zip(names, data):
        r = stats.contingency.odds_ratio(z, kind="sample").statistic
        rows.append([name, *z.ravel(), present(r)])
    a.table("Stratum counts", ["Stratum", "A +", "A −", "B +", "B −", "Sample OR"], rows)
    a.note(
        "The pooled odds ratio assumes a common odds ratio. Its interval uses the Robins, Breslow and Greenland variance on the log scale. Check homogeneity and stratum sizes before interpreting the pooled estimate."
    )


@method(
    "poisson_rates",
    "Compare event rates",
    COUNTS,
    "counts",
    "Event count and positive exposure per independent group. Optional group name first. Rates assume a constant event intensity within each group.",
    ["incidenceScale", "confidence", "rateCI", "fractionLabels", "rateTest", "adjust"],
    2,
    3,
)
def rates(a):
    from statsmodels.stats.rates import confint_poisson

    labels, x, t = nobs(a, 2)
    x = whole(x)
    require(np.all((t > 1e-15) & (t <= 1e20)), "Use positive, finite exposures between 10⁻¹⁵ and 10²⁰.")
    scale = a.number("incidenceScale", 1000, 1e-12, 1e8)
    kind = a.opt("rateCI", "exact-c")
    lo, hi = confint_poisson(x, t, method=kind, alpha=a.alpha)
    y = x / t
    unit = f"Rate per {scale:g}"
    a.table(
        "Incidence rates",
        ["Group", "Events", "Exposure", unit, *ci_header(a.level)],
        list(zip(labels, x, t, scale * y, scale * lo, scale * hi)),
    )
    interval_graph(a, labels, y * scale, lo * scale, hi * scale, unit)
    method = a.opt("rateTest", "exact")
    rows = []
    for i, j in pairs(a, len(t)):
        total = int(x[i] + x[j])
        if total == 0:
            rows.append([labels[i], labels[j], None, None, None, 1.0])
            continue
        p0 = t[i] / (t[i] + t[j])
        require(0 < p0 < 1, "Use more comparable exposure units.")
        cond = stats.binomtest(int(x[i]), total, p0)
        lower, upper = cond.proportion_ci(a.level, method="exact")
        k = t[j] / t[i]

        def transform(u):
            return k * u / (1 - u) if u < 1 else "∞"

        ratio = y[i] / y[j] if x[j] else "∞"
        p = (
            cond.pvalue
            if method == "exact"
            else 2 * stats.norm.sf(abs((x[i] - total * p0) / np.sqrt(total * p0 * (1 - p0))))
        )
        rows.append([labels[i], labels[j], ratio, transform(lower), transform(upper), p])
    if rows:
        pc = adjust([r[-1] for r in rows], a.opt("adjust", "holm"))
        a.table(
            "Rate ratios",
            ["A", "B", "Rate A / B", *ci_header(a.level), "p", "Adjusted p"],
            [r + [p] for r, p in zip(rows, pc)],
        )
        a.note(
            "Rate ratio intervals invert equal-tailed binomial tests conditional on the total count. Two zero counts give p = 1 with an undefined ratio. All comparisons form one testing family."
        )
    a.note(
        {
            "exact-c": "Exact central intervals use the Poisson distribution.",
            "score": "Score intervals use the Poisson model.",
            "jeffreys": "Equal-tailed credible intervals use the Jeffreys prior.",
        }[kind]
    )


@method(
    "random_table",
    "Contingency by simulation",
    COUNTS,
    "counts",
    "A rectangular table of counts. Sample independent tables with the same row and column totals for Monte Carlo inference.",
    ["exactStatistic", "iterations", "seed", "confidence"],
    2,
    50,
)
def random_table(a):
    table = counts(a)
    n = a.int("iterations", 9999, 100, 100000)
    require(
        2 <= len(table) <= 100 and table.size * n <= 30_000_000,
        "Use 2–100 rows and reduce the table or simulation count to 30 million generated cells.",
    )
    r = table.sum(1)
    c = table.sum(0)
    require(min(r) > 0 and min(c) > 0, "Use positive row and column margins.")
    k = a.opt("exactStatistic", "prob")
    e = np.outer(r, c) / table.sum()
    from scipy.special import gammaln, xlogy

    def measure(x):
        if k == "prob":
            return gammaln(x + 1).sum(axis=(-2, -1))
        if k == "pearson":
            return np.sum((x - e) ** 2 / e, axis=(-2, -1))
        return 2 * np.sum(xlogy(x, x / e), axis=(-2, -1))

    stat = measure(table)
    hit = 0
    for start in range(0, n, 512):
        draws = stats.random_table.rvs(r, c, size=min(n - start, 512), random_state=a.rng)
        v = measure(draws)
        hit += np.count_nonzero((v >= stat) | np.isclose(v, stat, rtol=1e-12, atol=1e-12))
    p = (hit + 1) / (n + 1)
    ci = stats.binomtest(hit, n).proportion_ci(a.level)
    title = {"prob": "∑ log(count!)", "pearson": "Pearson χ²", "deviance": "G²"}[k]
    a.table(
        "Fixed-margin Monte Carlo",
        ["Criterion", title, "Simulations", "As extreme", "p (Monte Carlo)", *ci_header(a.level), "Seed"],
        [[k, stat, n, hit, p, *ci, a.seed]],
    )
    a.table("Expected counts", a.names, e.tolist())
    a.table("Pearson residuals", a.names, ((table - e) / np.sqrt(e)).tolist())
    a.note(
        "The p estimate includes a plus-one correction. The binomial limits quantify simulation uncertainty, not uncertainty in the observed proportions."
    )
    if k == "prob":
        a.note(
            "The Fisher–Freeman–Halton ordering counts tables no more probable than the observed table conditional on both margins. This is Monte Carlo sampling rather than exhaustive enumeration."
        )


@method(
    "paired_binary",
    "Cochran’s Q and matched pairs",
    COUNTS,
    "paired",
    "One row per subject. Choose three or more matched binary measurements, coded 0 or 1. Incomplete rows are excluded.",
    ["fractionLabels", "adjust", "confidence", "usePercent", "fractionCI"],
    3,
    40,
)
def matched(a):
    from statsmodels.stats.contingency_tables import cochrans_q

    data = np.array(a.complete(minimum=3)).T
    require(np.all(np.isin(data, [0, 1])), "Code all matched observations as 0 or 1.")
    require(np.any(np.ptp(data, axis=1) > 0), "At least one subject must change category.")
    fit = cochrans_q(data)
    a.table("Cochran’s Q", ["Subjects", "Q", "df", "p"], [[len(data), fit.statistic, fit.df, fit.pvalue]])
    proportions_ci(a, a.names, data.sum(0).astype(int), np.repeat(len(data), a.k))
    rows = []
    for i, j in pairs(a, a.k):
        b = sum(data[:, i] > data[:, j])
        c = sum(data[:, i] < data[:, j])
        p = stats.binomtest(b, b + c).pvalue if b + c else 1.0
        rows.append([a.names[i], a.names[j], b, c, p])
    if rows:
        pc = adjust([r[-1] for r in rows], a.opt("adjust", "holm"))
        a.table(
            "Exact McNemar tests",
            ["A", "B", "A only", "B only", "p", "Adjusted p"],
            [r + [p] for r, p in zip(rows, pc)],
        )
    a.note(
        "The omnibus test uses the asymptotic χ² reference. Pairwise tests condition on discordant pairs. Marginal proportion intervals do not describe paired differences."
    )


@method(
    "square_counts",
    "Paired categories",
    COUNTS,
    "counts",
    "A square count matrix with the same categories in the same order before and after. Rows are before and columns after.",
    ["squareMode"],
    2,
    50,
)
def square(a):
    from statsmodels.stats.contingency_tables import SquareTable

    z = counts(a)
    require(z.shape[0] == z.shape[1], "Choose a square count table.")
    require(
        np.all((z + z.T)[np.triu_indices(len(z), k=1)] > 0),
        "Empty off-diagonal pairs make the symmetry test singular. Combine sparse categories if justified.",
    )
    model = SquareTable(z, shift_zeros=False)
    sym = model.symmetry()
    method = a.opt("squareMode", "stuart_maxwell")
    t = model.homogeneity(method=method)
    a.table(
        "Symmetry and marginal homogeneity",
        ["Test", "χ²", "df", "p"],
        [
            ["Bowker", sym.statistic, sym.df, sym.pvalue],
            ["Stuart–Maxwell" if method == "stuart_maxwell" else "Bhapkar", t.statistic, t.df, t.pvalue],
        ],
    )
    p = z.sum(1) / z.sum()
    q = z.sum(0) / z.sum()
    a.table(
        "Marginal changes",
        ["Category", "Before", "After", "Before fraction", "After fraction", "Change"],
        list(zip(a.names, z.sum(1), z.sum(0), p, q, q - p)),
    )
    a.plot(
        "Marginal proportions",
        "Category",
        "Proportion",
        [series("Before", "linepoints", np.arange(a.k), p), series("After", "linepoints", np.arange(a.k), q)],
        categories=a.names,
    )
    a.note(
        "Bowker tests pairwise symmetry. The marginal test compares category totals before and after. Both use asymptotic χ² distributions."
    )


@method(
    "correspondence",
    "Correspondence analysis",
    COUNTS,
    "counts",
    "Enter a rectangular count table. Rows and columns represent two categorical variables. This ordination uses χ² distances.",
    ["caScale", "caAxis", "caOther"],
    2,
    64,
)
def correspondence(a):
    z = counts(a)
    require(
        2 <= len(z) <= 500 and min(z.sum(1)) > 0 and min(z.sum(0)) > 0, "Use 2–500 rows and positive margins."
    )
    p = z / z.sum()
    r = p.sum(1)
    c = p.sum(0)
    expected = np.outer(r, c)
    u, d, vt = np.linalg.svd((p - expected) / np.sqrt(expected), full_matrices=False)
    q = min(np.count_nonzero(d > max(d[0], 1) * 1e-13), min(z.shape) - 1)
    require(q >= 1, "The count table is exactly independent.")
    u = u[:, :q]
    d = d[:q]
    v = vt[:q].T
    sign = np.sign(u[np.argmax(np.abs(u), axis=0), np.arange(q)])
    u = u * sign
    v = v * sign
    inertia = d**2
    share = 100 * inertia / inertia.sum()
    a.table(
        "Inertia",
        ["Dimension", "Singular value", "Inertia", "Percent", "Cumulative percent"],
        list(zip(range(1, q + 1), d, inertia, share, np.cumsum(share))),
    )
    chi, pvalue, df, _ = stats.chi2_contingency(z, correction=False)
    a.table("Independence", ["χ²", "df", "p", "Total inertia"], [[chi, df, pvalue, inertia.sum()]])
    kind = a.opt("caScale", "symmetric")
    powers = {"symmetric": (0.5, 0.5), "row": (1.0, 0.0), "column": (0.0, 1.0), "principal": (1.0, 1.0)}[kind]
    heads = [f"Dim {k + 1}" for k in range(q)]
    i = a.int("caAxis", 1, 1, 62) - 1
    j = a.int("caOther", 2, 1, 63) - 1
    require(i != j, "Choose different dimensions.")
    if q > 1:
        require(max(i, j) < q, f"Choose dimensions from 1 to {q}.")
    points = []
    for name, mass, basis, power, labels in [
        ("Rows", r, u, powers[0], list(range(1, len(z) + 1))),
        ("Columns", c, v, powers[1], a.names),
    ]:
        coords = basis / np.sqrt(mass[:, None]) * d**power
        principal = basis / np.sqrt(mass[:, None]) * d
        norm = (principal**2).sum(1, keepdims=True)
        a.table(
            name + " · coordinates",
            ["Category", "Mass", *heads],
            [[label, w, *row] for label, w, row in zip(labels, mass, coords)],
        )
        a.table(
            name + " · contributions",
            ["Category", *heads],
            [[label, *row] for label, row in zip(labels, basis**2)],
        )
        a.table(
            name + " · squared cosines",
            ["Category", *heads],
            [
                [label, *row]
                for label, row in zip(
                    labels, np.divide(principal**2, norm, out=np.zeros_like(principal), where=norm > 1e-28)
                )
            ],
        )
        if q > 1:
            points.append(series(name, "points", coords[:, i], coords[:, j]))
    axis = lambda k: f"Dimension {k + 1} ({share[k]:.1f}%)"
    if points:
        a.plot("Correspondence map", axis(i), axis(j), points)
    a.plot(
        "Inertia by dimension",
        "Dimension",
        "Inertia (%)",
        [series("Share", "bar", np.arange(1, q + 1), share)],
        legend=False,
    )
    a.note(
        "Axis signs are fixed by the largest absolute row loading. Contributions sum to one per dimension for each side. Squared cosines at an exact origin are set to zero. Distances between row and column points have no direct metric interpretation."
    )
