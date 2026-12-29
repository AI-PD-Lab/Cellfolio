"""Prospective power, sensitivity and precision under explicit design assumptions."""

import math
from functools import lru_cache
import numpy as np
from scipy import stats, special, optimize
from core import method, METHODS, series, require
from survival import SIM


SOLVE = ["planGoal", "availableN", "targetPower"]
ALPHA = ["planAlpha", "planFamily", "planTests", "attrition"]
TAIL = ["planTails", *ALPHA]
MODE = "sample=Required sample size|power=Power at a fixed size|effect=Detectable effect"
DESIGN = "two=Two independent groups|paired=Matched pairs|one=One sample"
LABELS = {
    "plan_t": "power sample size significance detectable standardized effect Cohen d independent matched means t test",
    "plan_anova": "power sample size one-way ANOVA omnibus F eta squared standardized Cohen f",
    "plan_regression": "power sample size multiple regression predictors Cohen f squared incremental R squared",
    "plan_chisquare": "power sample size chi square independence goodness fit contingency effect Cohen w",
    "plan_correlation": "power sample size Pearson correlation rho Fisher z transformation",
    "plan_proportion": "power sample size fractions proportions binomial compare response rates score",
    "plan_survival": "power sample size log rank hazard ratio expected events Schoenfeld time to event",
    "plan_cluster": "power sample size clustered group cluster randomized design ICC correlation",
    "plan_equivalence": "power sample size two one-sided tests TOST equivalence acceptable margin",
    "plan_precision": "confidence interval width margin error mean proportion correlation standard error precision sample size",
}


def register(c, a, select, number, check, vector):
    c.update(
        planGoal=select("Calculate", MODE),
        availableN=number("Available units", 40, 2, 10000000, 1),
        targetPower=number("Target power", 0.8, 0.01, 0.99999),
        planAlpha=number("Significance level α", 0.05, 1e-6, 0.49),
        planTests=number("Number of tests", 2, 1, 10000, 1),
        planFamily=select(
            "Multiplicity", "single=Single test|bonferroni=Bonferroni|sidak=Šidák · independent tests"
        ),
        attrition=number("Expected loss (%)", 0, 0, 95),
        planTails=select("Alternative", "two=Two-sided|one=One-sided in planned direction"),
        planDesign=select("Design", DESIGN),
        planRatio=number("Group B size / A size", 1, 0.05, 20),
        planSD=number("Expected SD", 1, 1e-12, 1e12),
        planChange=number("Absolute mean difference", 0.5, 1e-12, 1e12),
        planGroups=number("Groups", 3, 2, 100, 1),
        planAnovaEffect=number("Cohen f", 0.25, 0.0001, 20),
        planRegressionEffect=number("Cohen f²", 0.15, 0.00001, 50),
        planPredictors=number("All predictor terms", 4, 1, 500, 1),
        planTested=number("Terms tested", 2, 1, 500, 1),
        planChi=number("Cohen w", 0.3, 0.0001, 20),
        planDF=number("Degrees of freedom", 2, 1, 10000, 1),
        planR=number("Expected correlation |r|", 0.35, 0, 0.99999),
        planProportions=select("Design", "two=Independent groups|one=One sample vs reference"),
        planP0=number("Reference proportion", 0.25, 0.00001, 0.99999),
        planP1=number("Expected proportion", 0.45, 0.00001, 0.99999),
        planPDirection=select("Direction", "more=Increase|less=Decrease"),
        planHR=number("Hazard ratio", 0.65, 0.0001, 10000),
        planObserved=number("Expected event fraction", 0.65, 0.00001, 1),
        planAllocation=number("Fraction in group A", 0.5, 0.01, 0.99),
        planClusterSize=number("Units per cluster", 10, 2, 100000, 1),
        planICC=number("Correlation within clusters", 0.1, 0, 0.99999),
        planEquiv=number("Symmetric equivalence margin", 0.5, 1e-12, 1e12),
        planExpected=number("Expected absolute difference", 0, 0, 1e12),
        precisionModel=select(
            "Estimate",
            "mean=One mean|difference=Difference of two means|proportion=Proportion · Wilson|correlation=Correlation · Fisher",
        ),
        precisionGoal=select("Calculate", "sample=Required sample size|width=Width at a fixed size"),
        precisionWidth=number("Maximum distance to a limit", 0.1, 1e-12, 1e12),
    )
    a.update(LABELS)
    for key in LABELS:
        METHODS[key].update(category="Power and precision", settingsOnly=True)


def sample(name, rng):
    if name in LABELS:
        return ["Design"], [[METHODS[name]["title"]]]
    return None


def significance(a):
    alpha = a.number("planAlpha", 0.05, 1e-6, 0.49)
    k = a.opt("planFamily", "single")
    m = a.int("planTests", 2, 1, 10000)
    if k != "single":
        if k == "bonferroni":
            alpha /= m
        else:
            alpha = -math.expm1(math.log1p(-alpha) / m)
        a.note("Power is per test at the adjusted significance level. Šidák control assumes independent tests.")
    return alpha


def minimum(test, low):
    if test(low):
        return low
    left = low
    right = low
    while right < 10_000_000:
        right = min(10_000_000, 2 * right)
        if test(right):
            break
        left = right
    require(test(right), "A solution requires more than ten million units. Check the effect and assumptions.")
    while right - left > 1:
        mid = (right + left) // 2
        if test(mid):
            right = mid
        else:
            left = mid
    return right


def ngrid(n, low):
    return np.unique(
        np.r_[
            low,
            n,
            max(low, n - 1),
            np.linspace(max(low, n * 0.22), min(10_000_000, max(n * 1.65, n + 8)), 96).astype(int),
        ]
    ).astype(int)


def planned(a, effect, label, fn, units, *, alpha, low=2, maximum=100.0, counts=None, describe=None, base=0.0):
    """Solve using the actual rounded group sizes and verify the resulting power."""
    goal = a.opt("planGoal", "sample")
    desired = a.number("targetPower", 0.8, 0.01, 0.99999)
    if goal != "power":
        require(desired > alpha, "Choose target power above the test significance level.")

    def power(n, v):
        if v == 0 and a.key != "plan_equivalence":
            return alpha
        z = float(fn(int(n), v))
        require(
            np.isfinite(z) and -1e-7 <= z <= 1 + 1e-7,
            "Power is undefined for this design. Check the selected values.",
        )
        return min(1.0, max(0.0, z))

    if goal == "sample":
        n = minimum(lambda n: power(n, effect) >= desired, low)
        if n > low:
            require(power(n - 1, effect) < desired, "Unable to verify the sample size.")
    else:
        n = a.int("availableN", 40, low, 10_000_000)
    if goal == "effect":
        left = base
        right = min(maximum, max(base * 1.2, 0.05))
        while power(n, right) < desired and right < maximum:
            right = min(maximum, right * 2)
        require(
            power(n, right) >= desired,
            "The requested power cannot be reached at this sample size in the specified range.",
        )
        if power(n, left) >= desired:
            effect = left
        else:
            effect = optimize.brentq(lambda d: power(n, d) - desired, left, right, xtol=1e-13)
    observed = power(n, effect)
    require(goal == "power" or observed + 1e-7 >= desired, "The plan did not reach target power.")
    enrolled = 1 - a.number("attrition", 0, 0, 95) / 100
    details = counts(n) if counts else [("Sample", n)]
    total = sum(amount for name, amount in details)
    recruit = sum(math.ceil(amount / enrolled) for name, amount in details)
    a.table(
        "Design summary",
        [units, "Analyzable units", "Allowing for loss", label, "Power", "Per-test α", "1 − power"],
        [[n, total, recruit, effect, observed, alpha, 1 - observed]],
    )
    a.table(
        "Allocation",
        ["Group", "Analyzable units", "Allowing for loss"],
        [[name, i, math.ceil(i / enrolled)] for name, i in details],
    )
    if describe:
        describe(n, effect)
    vals = ngrid(n, low)
    prob = [power(k, effect) for k in vals]
    target = desired if goal != "power" else observed

    def draw(title, x, xs, ps, symbol):
        a.plot(
            title,
            x,
            "Power",
            [
                series("Power", "line", xs, ps),
                series(
                    "Target" if goal != "power" else "Planned power", "dash", [xs[0], xs[-1]], [target, target]
                ),
                series("Design", "points", [symbol], [observed], paint=2),
            ],
            bounds=[None, None, 0, 1],
        )

    draw("Power and sample size", units, vals, prob, n)
    a.table("Power by sample size", [units, "Power"], list(zip(vals, prob)))
    grid = np.unique(np.r_[np.linspace(base, min(maximum, max(1.7 * effect, 1.05 * base + 1e-7)), 90), effect])
    probs = [power(n, k) for k in grid]
    draw("Power and effect", label, grid, probs, effect)
    a.table("Power by effect", [label, "Power"], list(zip(grid, probs)))
    a.note(
        "Assumptions come from Settings. The curves describe planned true effects. Avoid interpreting power calculated from an observed effect as evidence for or against a hypothesis."
    )
    if enrolled < 1:
        a.note(
            "Expected loss inflates the number enrolled separately for each group. Power uses the number available for analysis."
        )


def norm_power(nc, z, two):
    return special.ndtr(nc - z) + (special.ndtr(-nc - z) if two else 0)


def t_power(nc, df, alpha, two):
    crit = -special.stdtrit(df, alpha / (2 if two else 1))
    if nc > 100 and nc > crit * 30:
        return 1.0
    primary = stats.nct.sf(crit, df, nc)
    other = stats.nct.cdf(-crit, df, nc) if two else 0.0
    if not np.isfinite(other) and nc > 6.5:
        other = 0.0
    return primary + other


def f_power(nc, d1, d2, alpha):
    cut = stats.f.isf(alpha, d1, d2)
    if nc == 0:
        return alpha
    return stats.ncf.sf(cut, d1, d2, nc)


def relative_sizes(ratio):
    def size(n):
        return max(2, math.ceil(n * ratio - 1e-12))

    return size


@method(
    "plan_t",
    "Power for mean differences",
    SIM,
    "planning",
    "Set a design and specify the standard deviation. For paired data use the SD of within-pair differences. The size field gives N in A, pairs, or single observations.",
    [*SOLVE, "planDesign", "planRatio", "planChange", "planSD", *TAIL],
)
def plan_t(a):
    alpha = significance(a)
    design = a.opt("planDesign", "two")
    two = a.opt("planTails", "two") == "two"
    size = relative_sizes(a.number("planRatio", 1, 0.05, 20))
    sd = a.number("planSD", 1, 1e-12, 1e12)
    effect = a.number("planChange", 0.5, 1e-12, 1e12) / sd

    def probability(n, d):
        df = n + size(n) - 2 if design == "two" else n - 1
        nc = d / math.sqrt(1 / n + (1 / size(n) if design == "two" else 0))
        return t_power(nc, df, alpha, two)

    def detail(n, d):
        a.table(
            "Scale",
            ["Mean difference", "Assumed SD", "Cohen dz" if design == "paired" else "Cohen d"],
            [[d * sd, sd, d]],
        )

    def counts(n):
        return (
            [("A", n), ("B", size(n))]
            if design == "two"
            else [("Pairs" if design == "paired" else "Observations", n)]
        )

    a.note(
        "The noncentral t model uses a common SD for independent groups. One-sided power assumes a difference in the specified direction."
    )
    planned(
        a,
        effect,
        "Standardized difference",
        probability,
        {"two": "N in A", "paired": "Pairs", "one": "N"}[design],
        alpha=alpha,
        counts=counts,
        describe=detail,
        maximum=max(100, effect),
    )


@method(
    "plan_anova",
    "Power for one-way ANOVA",
    SIM,
    "planning",
    "Balanced fixed-effects F test. Enter Cohen f, the SD of population group means divided by the common residual SD.",
    [*SOLVE, "planGroups", "planAnovaEffect", *ALPHA],
)
def plan_anova(a):
    alpha = significance(a)
    k = a.int("planGroups", 3, 2, 100)
    effect = a.number("planAnovaEffect", 0.25, 0.0001, 20)

    def detail(n, d):
        a.table("Effect", ["Cohen f", "Eta²"], [[d, d * d / (1 + d * d)]])

    planned(
        a,
        effect,
        "Cohen f",
        lambda n, d: f_power(k * n * d * d, k - 1, k * (n - 1), alpha),
        "N per group",
        alpha=alpha,
        counts=lambda n: [("Group " + str(i + 1), n) for i in range(k)],
        describe=detail,
    )
    a.note("Balanced design with equal residual variances. The input sample size is per group.")


@method(
    "plan_regression",
    "Power for multiple regression",
    SIM,
    "planning",
    "Plan an overall or incremental F test. Count individual predictor coefficients without the intercept. Cohen f² is ΔR² divided by 1 − R² of the full model.",
    [*SOLVE, "planPredictors", "planTested", "planRegressionEffect", *ALPHA],
)
def regression(a):
    alpha = significance(a)
    k = a.int("planPredictors", 4, 1, 500)
    p = a.int("planTested", 2, 1, k)
    planned(
        a,
        a.number("planRegressionEffect", 0.15, 0.00001, 50),
        "Cohen f²",
        lambda n, d: f_power(n * d, p, n - k - 1, alpha),
        "Total N",
        low=k + 2,
        alpha=alpha,
    )
    a.note(
        "Fixed-design approximation. The numerator degrees of freedom equal the number of tested terms. Noncentrality is N times f²."
    )


@method(
    "plan_chisquare",
    "Power for chi-square tests",
    SIM,
    "planning",
    "Plan a goodness-of-fit or independence test using degrees of freedom and Cohen w. For an R × C independence test use (R − 1) × (C − 1) df.",
    [*SOLVE, "planDF", "planChi", *ALPHA],
)
def chisquare(a):
    alpha = significance(a)
    df = a.int("planDF", 2, 1, 10000)
    cut = stats.chi2.isf(alpha, df)
    planned(
        a,
        a.number("planChi", 0.3, 0.0001, 20),
        "Cohen w",
        lambda n, d: stats.ncx2.sf(cut, df, n * d * d),
        "Total N",
        alpha=alpha,
    )
    a.note(
        "The noncentral χ² approximation assumes adequate expected counts. Inspect expected cell sizes for the planned distribution."
    )


def quantile(alpha, two):
    return stats.norm.isf(alpha / (2 if two else 1))


@method(
    "plan_correlation",
    "Power for Pearson correlation",
    SIM,
    "planning",
    "Detect a nonzero population correlation with independent pairs. Enter its expected magnitude.",
    [*SOLVE, "planR", *TAIL],
)
def correlation(a):
    alpha = significance(a)
    two = a.opt("planTails", "two") == "two"
    z = quantile(alpha, two)
    r = a.number("planR", 0.35, 0, 0.99999)
    planned(
        a,
        r,
        "Correlation |ρ|",
        lambda n, d: norm_power(math.sqrt(n - 3) * math.atanh(d), z, two),
        "Pairs",
        alpha=alpha,
        low=4,
        maximum=0.99999,
    )
    a.note(
        "Fisher z approximation under bivariate normal sampling, with null correlation zero and variance 1/(N − 3). Accuracy decreases in small samples."
    )


@method(
    "plan_proportion",
    "Power for proportions",
    SIM,
    "planning",
    "Compare one proportion with a fixed reference or two independent proportions. For two groups enter A as the reference and B as the expected proportion.",
    [*SOLVE, "planProportions", "planRatio", "planP0", "planP1", "planPDirection", *TAIL],
)
def proportions(a):
    alpha = significance(a)
    two = a.opt("planTails", "two") == "two"
    z = quantile(alpha, two)
    ref = a.number("planP0", 0.25, 0.00001, 0.99999)
    alt = a.number("planP1", 0.45, 0.00001, 0.99999)
    second = a.opt("planProportions", "two") == "two"
    size = relative_sizes(a.number("planRatio", 1, 0.05, 20))
    positive = (
        (a.opt("planPDirection", "more") == "more") if a.opt("planGoal", "sample") == "effect" else (alt >= ref)
    )

    def rate(d):
        return ref + d if positive else ref - d

    def probability(n, d):
        p = rate(d)
        if second:
            m = size(n)
            pooled = (n * ref + m * p) / (n + m)
            se0 = math.sqrt(pooled * (1 - pooled) * (1 / n + 1 / m))
            se1 = math.sqrt(ref * (1 - ref) / n + p * (1 - p) / m)
        else:
            se0 = math.sqrt(ref * (1 - ref) / n)
            se1 = math.sqrt(p * (1 - p) / n)
        return norm_power(d / se1, z * se0 / se1, two)

    def detail(n, d):
        p = rate(d)
        a.table("Rates", ["Reference", "Expected", "Change in percentage points"], [[ref, p, 100 * (p - ref)]])
        if min(n * min(ref, 1 - ref), (size(n) if second else n) * min(p, 1 - p)) < 10:
            a.note(
                "Fewer than ten events or non-events are expected in at least one group. Treat normal-approximation power with caution."
            )

    planned(
        a,
        abs(alt - ref),
        "Absolute difference",
        probability,
        "N in A" if second else "N",
        alpha=alpha,
        maximum=(1 - ref if positive else ref) - 1e-10,
        counts=(lambda n: [("A", n), ("B", size(n))]) if second else None,
        describe=detail,
    )
    a.note(
        "Normal approximation without continuity correction. The two-group score test uses the pooled null variance and the unpooled variance under the alternative."
    )


@method(
    "plan_survival",
    "Power for the log-rank test",
    SIM,
    "planning",
    "Plan using a hazard ratio and the expected fraction of observations that reach the event. The size field is the number of events across both groups.",
    [*SOLVE, "planHR", "planObserved", "planAllocation", *TAIL],
)
def logrank(a):
    alpha = significance(a)
    two = a.opt("planTails", "two") == "two"
    z = quantile(alpha, two)
    ratio = a.number("planHR", 0.65, 0.0001, 10000)
    q = a.number("planAllocation", 0.5, 0.01, 0.99)
    events = a.number("planObserved", 0.65, 0.00001, 1)

    def counts(n):
        needed = max(2, math.ceil(n / events))
        k = max(1, min(needed - 1, round(q * needed)))
        return [("A", k), ("B", needed - k)]

    def detail(n, d):
        a.table(
            "Detectable hazard ratios",
            ["Below 1", "Above 1", "Events", "Event fraction", "Planned fraction in A"],
            [[math.exp(-d), math.exp(d), n, events, q]],
        )

    planned(
        a,
        abs(math.log(ratio)),
        "|log HR|",
        lambda n, d: norm_power(math.sqrt(n * q * (1 - q)) * d, z, two),
        "Events",
        alpha=alpha,
        counts=counts,
        describe=detail,
        maximum=30.0,
    )
    a.note(
        "Schoenfeld approximation with proportional hazards and independent censoring. Power uses the planned allocation fraction. Numbers enrolled are rounded to whole people. Only add losses not already reflected in the event fraction."
    )


@method(
    "plan_cluster",
    "Power for cluster means",
    SIM,
    "planning",
    "Compare means in two arms of independent equal-sized clusters. The size field counts clusters in one arm. Enter the individual SD and intracluster correlation.",
    [*SOLVE, "planClusterSize", "planICC", "planChange", "planSD", *TAIL],
)
def cluster(a):
    alpha = significance(a)
    two = a.opt("planTails", "two") == "two"
    m = a.int("planClusterSize", 10, 2, 100000)
    icc = a.number("planICC", 0.1, 0, 0.99999)
    de = 1 + (m - 1) * icc
    sd = a.number("planSD", 1, 1e-12, 1e12)
    d = a.number("planChange", 0.5, 1e-12, 1e12) / sd

    def detail(n, v):
        enrolled = math.ceil(n / (1 - a.number("attrition", 0, 0, 95) / 100))
        a.table(
            "Individuals",
            [
                "Mean difference",
                "Clusters per arm",
                "Units per cluster",
                "Design effect",
                "Total units",
                "Allowing for loss",
            ],
            [[v * sd, n, m, de, 2 * m * n, 2 * m * enrolled]],
        )

    planned(
        a,
        d,
        "Standardized difference",
        lambda n, v: t_power(v * math.sqrt(n * m / (2 * de)), 2 * n - 2, alpha, two),
        "Clusters per arm",
        alpha=alpha,
        counts=lambda n: [("A · clusters", n), ("B · clusters", n)],
        describe=detail,
        maximum=max(100, d),
    )
    a.note(
        "Two-sample t test of independent normally distributed cluster means with common variance. Design effect = 1 + (cluster size − 1) × ICC. Loss applies to whole clusters."
    )


@lru_cache(maxsize=1)
def integration_nodes():
    x, w = np.polynomial.legendre.leggauss(192)
    return (x + 1) * 0.5, w * 0.5


def tost(df, delta, margin, critical):
    """Integrate over the common variance estimate up to the last feasible CI."""
    if margin <= 0:
        return 0.0
    prob = special.gammainc(df / 2, df / 2 * (margin / critical) ** 2)
    if prob == 0:
        return 0.0
    x, w = integration_nodes()
    half = margin - critical * np.sqrt(special.gammaincinv(df / 2, x * prob) / (df / 2))
    return prob * np.dot(w, np.maximum(0, special.ndtr(half - delta) - special.ndtr(-half - delta)))


@method(
    "plan_equivalence",
    "Power for equivalence",
    SIM,
    "planning",
    "Two one-sided t tests with equal symmetric margins. For paired observations enter the SD of differences. Detectable effect solves for the smallest margin at the specified power.",
    [*SOLVE, "planDesign", "planExpected", "planEquiv", "planSD", *ALPHA],
)
def equivalence(a):
    alpha = significance(a)
    separate = a.opt("planDesign", "two") == "two"
    paired = a.opt("planDesign", "two") == "paired"
    goal = a.opt("planGoal", "sample")
    sd = a.number("planSD", 1, 1e-12, 1e12)
    delta = a.number("planExpected", 0, 0, 1e12)
    margin = a.number("planEquiv", 0.5, 1e-12, 1e12)
    if goal == "sample":
        require(delta < margin, "The assumed true difference must lie inside the equivalence margins.")

    def probability(n, width):
        df = (n - 1) * (2 if separate else 1)
        se = sd * math.sqrt((2 if separate else 1) / n)
        return tost(df, delta / se, width / se, -special.stdtrit(df, alpha))

    def detail(n, d):
        a.table(
            "Equivalence interval",
            ["Lower bound", "Upper bound", "Expected |difference|", "Assumed SD", "CI level"],
            [[-d, d, delta, sd, 1 - 2 * alpha]],
        )

    planned(
        a,
        margin,
        "Margin",
        probability,
        "N per group" if separate else ("Pairs" if paired else "N"),
        alpha=alpha,
        maximum=max(delta + 500 * sd, margin),
        counts=(lambda n: [("A", n), ("B", n)])
        if separate
        else (lambda n: [("Pairs" if paired else "Sample", n)]),
        describe=detail,
    )
    a.note(
        "Numerical integration of two one-sided t tests under normal sampling and a common SD. Each test uses α. Predefine the margin on scientific grounds before looking at outcomes."
    )


@method(
    "plan_precision",
    "Plan confidence interval width",
    SIM,
    "planning",
    "Find a sample size for the specified distance to the more distant confidence limit, or estimate both limits for a fixed size. A two-group design uses equal group sizes.",
    [
        "precisionGoal",
        "availableN",
        "precisionModel",
        "precisionWidth",
        "planSD",
        "planP0",
        "planR",
        "confidence",
        "attrition",
    ],
)
def precision(a):
    model = a.opt("precisionModel", "mean")
    z = quantile(a.alpha, True)
    sd = a.number("planSD", 1, 1e-12, 1e12)
    p = a.number("planP0", 0.25, 0.00001, 0.99999)
    r = a.number("planR", 0.35, 0, 0.99999)
    target = a.number("precisionWidth", 0.1, 1e-12, 1e12)
    low = 4 if model == "correlation" else 2
    equal = model == "difference"
    units = "N per group" if equal else ("Pairs" if model == "correlation" else "N")
    estimate = {"proportion": p, "correlation": r}.get(model, 0.0)

    def limits(n):
        if model == "proportion":
            centre = (p + z * z / (2 * n)) / (1 + z * z / n)
            gap = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n)
            return centre - gap, centre + gap
        if model == "correlation":
            gap = z / math.sqrt(n - 3)
            return math.tanh(math.atanh(r) - gap), math.tanh(math.atanh(r) + gap)
        shift = (
            -special.stdtrit((n - 1) * (2 if equal else 1), a.alpha / 2)
            * sd
            * math.sqrt((2 if equal else 1) / n)
        )
        return -shift, shift

    def half(n):
        lo, hi = limits(n)
        return max(estimate - lo, hi - estimate)

    sampling = a.opt("precisionGoal", "sample") == "sample"
    n = minimum(lambda n: half(n) <= target, low) if sampling else a.int("availableN", 40, low, 10_000_000)
    lo, hi = limits(n)
    total = 2 if equal else 1
    recruit = math.ceil(n / (1 - a.number("attrition", 0, 0, 95) / 100))
    a.table(
        "Precision",
        [units, "Total units", "Allowing for loss", "To farthest limit", "Full width", "CI level"],
        [[n, n * total, recruit * total, half(n), hi - lo, a.level]],
    )
    a.table("Planned limits", ["Estimate", "Lower", "Upper"], [[estimate, lo, hi]])
    ns = ngrid(n, low)
    widths = [half(i) for i in ns]
    a.table("Precision by sample size", [units, "To farthest limit"], list(zip(ns, widths)))
    a.plot(
        "Precision and sample size",
        units,
        "To farthest limit",
        [
            series("Distance", "line", ns, widths),
            series(
                "Target" if sampling else "Planned distance",
                "dash",
                [ns[0], ns[-1]],
                2 * [target if sampling else half(n)],
            ),
            series("Design", "points", [n], [half(n)], paint=2),
        ],
    )
    a.note(
        "Widths are plug-in estimates at the planned SD or parameter. Actual widths vary with the sample. Mean intervals use t quantiles and are shown relative to zero. A difference of means assumes a common SD. Wilson limits use the expected proportion before rounding counts."
    )
