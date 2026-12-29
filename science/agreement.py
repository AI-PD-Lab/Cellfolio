"""Agreement, reliability and paired diagnostic accuracy.

Resampling preserves the independent sampling unit, including repeated
observations of a subject, entire rows of ratings and paired measurements.
"""

from itertools import combinations
import numpy as np
from scipy import stats
from core import method, require, finite, missing, series, ci_header, interval, adjust

AGREEMENT = "Agreement & accuracy"
PAIRED = "Choose two measurement columns in matched order. Each row is one pair."
BA = ["loaTransform", "loaCoverage", "confidence", "loaBands"]
BOOT = ["agreementBoot", "seed"]
KEYWORDS = {
    "bland_altman": "mean percentage ratio difference agreement limits systematic proportional bias comparison",
    "bland_repeats": "Bland Altman repeated matched replicates agreement mixed variance components paired difference bias",
    "concordance": "Lin agreement CCC reproducibility precision accuracy Pearson concordance correlation coefficient",
    "passing_bablok": "nonparametric robust method comparison intercept slope shifted median linear relationship measurements",
    "rater_agreement": "multi rater categorical reliability Fleiss Randolph Cohen weighted pairwise kappa Krippendorff alpha missing ratings",
    "kendall_w": "ranks Kendall’s coefficient of concordance W ties subjects judges test reliability",
    "cronbach": "scale questionnaire internal consistency reliability Cronbach coefficient alpha item total correlations",
    "roc": "diagnostic classifier sensitivity specificity AUC AUROC receiver operating characteristic thresholds Youden J McClish partial AUC DeLong",
}


def register(c, a, select, number, check, vector):
    c.update(
        loaTransform=select(
            "Vertical axis",
            "difference=Difference|percent=Difference as % of mean|ratio=Ratio|log=Ratio · log-scale analysis",
        ),
        loaCoverage=number("Agreement coverage", 0.95, 0.5, 0.99999),
        loaBands=check("Show limits with confidence bands"),
        loaTrend=check("Fit a bias trend"),
        agreementBoot=number("Bootstrap samples", 999, 0, 50000, 1),
        ratingScale=select(
            "Ratings", "nominal=Categories|ordinal=Ordered numeric codes|interval=Continuous scores"
        ),
        ratingWeights=select("Cohen weights", "linear=Linear|quadratic=Quadratic|none=Unweighted"),
        rankPermute=number("Random permutations · 0 off", 999, 0, 50000, 1),
        reverseItems=vector("Reverse item numbers · start at 1"),
        rocDirection=select("Higher risk with", "high=Higher score|low=Lower score"),
        rocLimit=number("Max false positive rate", 1, 0.000001, 1),
        rocIntervals=select("Threshold intervals", "wilson=Wilson score|beta=Clopper–Pearson|off=None"),
    )
    a.update(KEYWORDS)


def sample(name, rng):
    if name not in KEYWORDS or name == "roc":
        return None
    n = 48
    if name in ("concordance", "passing_bablok", "bland_altman", "bland_repeats"):
        repeats = name == "bland_repeats"
        g = np.arange(n) // (3 if repeats else 1)
        true = rng.uniform(15, 100, n)
        x = true + rng.standard_normal(n) * 2.5
        y = true * 1.07 + rng.normal(0, 2, n) + rng.normal(0, 2, n)[g]
        if repeats:
            return ["Subject", "Sensor A", "Sensor B"], [[int(i + 1), u, v] for i, u, v in zip(g, x, y)]
        return ["Sensor A", "Sensor B"], np.c_[x, y].tolist()
    data = rng.normal(size=(n, 1)) + rng.normal(0, 0.62, size=(n, 5))
    data = np.clip(np.round(data) + 3, 1, 5).astype(int).tolist()
    tag = "Item" if name == "cronbach" else "Judge"
    if name == "rater_agreement":
        data[4][1] = data[6][4] = None
    return [f"{tag} {j + 1}" for j in range(5)], data


def boots(a, n, fn, units="rows", work=1):
    """Vectorized resampling in bounded chunks. fn returns samples × parameters."""
    reps = a.int("agreementBoot", 999, 0, 50000)
    if not reps:
        return None
    require(reps >= 100, "Use at least 100 bootstrap samples, or enter 0 to turn intervals off.")
    require(n * reps * work <= 80000000, "Choose fewer bootstrap samples, or enter 0 to turn intervals off.")
    block = max(1, min(250, 300000 // (n * work)))
    sims = np.vstack([fn(a.rng.integers(0, n, (min(reps - i, block), n))) for i in range(0, reps, block)])
    limits = []
    for col in sims.T:
        values = col[np.isfinite(col)]
        if len(values) < reps:
            a.note(
                "Undefined bootstrap estimates were omitted per statistic. Intervals with fewer than 90% usable estimates are left blank."
            )
        limits.append(
            np.quantile(values, [a.alpha / 2, 1 - a.alpha / 2]) if len(values) >= 0.9 * reps else [None, None]
        )
    a.note(
        f"Pointwise percentile intervals resample {units} with replacement ({reps:,} draws, seed {a.seed}). Use more draws for the final analysis. Very small samples can give unstable intervals."
    )
    return limits


def interval_table(a, name, labels, values, bounds):
    a.table(
        name,
        ["Measure", "Estimate", *(ci_header(a.level) if bounds is not None else [])],
        [
            [label, v, *(bounds[j] if bounds is not None else [])]
            for j, (label, v) in enumerate(zip(labels, values))
        ],
    )


def difference(a, x, y):
    how = a.opt("loaTransform", "difference")
    c = (x + y) / 2
    if how == "difference":
        return c, x - y, "Pair mean", a.names[-2] + " − " + a.names[-1], "Difference"
    if how == "percent":
        require(np.all(c > 0), "Use positive pair means for percent differences.")
        a.note("Percent difference is 100 × (first − second) / pair mean.")
        return c, 100 * (x - y) / c, "Pair mean", "Difference (%)", "Difference (%)"
    require(np.all(x > 0) and np.all(y > 0), "Use two positive measurements for ratios.")
    label = a.names[-2] + " / " + a.names[-1]
    if how == "ratio":
        a.note(
            "Arithmetic mean and limits for raw first-to-second ratios. Use log-scale analysis if ratios are asymmetric."
        )
        return c, x / y, "Pair mean", label, "Ratio"
    a.note(
        "Analysis uses log(first / second). Exponentiation gives a geometric mean ratio and multiplicative limits. The horizontal axis shows the geometric mean of each pair."
    )
    return np.exp((np.log(x) + np.log(y)) / 2), np.log(x) - np.log(y), "Geometric mean", label, "Ratio"


def repeated_limits(a, diff, labels, z):
    keys, idx, n = np.unique(labels, return_inverse=True, return_counts=True)
    require(
        len(keys) >= 3 and len(keys) < len(diff),
        "Use at least three subjects, with repeat observations for at least one subject.",
    )
    n = n.astype(float)
    means = np.bincount(idx, weights=diff) / n
    wss = np.bincount(idx, weights=(diff - means[idx]) ** 2)

    def fitted(i):
        count = n[i]
        y = means[i]
        total = count.sum(1)
        k = len(keys)
        with np.errstate(divide="ignore", invalid="ignore"):
            mu = (y * count).sum(1) / total
            within = wss[i].sum(1) / (total - k)
            between = ((y - mu[:, None]) ** 2 * count).sum(1) / (k - 1)
            n_eff = (total - (count**2).sum(1) / total) / (k - 1)
            tau = (between - within) / n_eff
            sd = np.sqrt(within + np.maximum(0, tau))
            return np.c_[mu, mu - z * sd, mu + z * sd, within, tau]

    values = fitted(np.arange(len(keys))[None, :])[0]
    ci = boots(a, len(keys), lambda ids: fitted(ids)[:, :3], "whole subjects")
    a.table(
        "Variance components",
        ["Subjects", "Pairs", "Within", "Between · raw", "Between · used", "Total SD"],
        [
            [
                len(keys),
                len(diff),
                values[3],
                values[4],
                max(0, values[4]),
                np.sqrt(values[3] + max(0, values[4])),
            ]
        ],
    )
    a.table(
        "Subjects",
        ["Subject", "Pairs", "Mean contrast", "Within SD"],
        [[k, int(j), m, np.sqrt(s / (j - 1)) if j > 1 else None] for k, j, m, s in zip(keys, n, means, wss)],
    )
    a.note(
        "One-way random effects model on the chosen contrast scale. A pair receives equal weight regardless of subject. Subject and residual effects are independent, with noninformative repeat counts. Negative between-subject variances are set to zero for limits on a future pair from a new subject."
    )
    if a.opt("loaTransform", "difference") == "log":
        a.note("Variance components and subject summaries are on the natural log-ratio scale.")
    return values[:3], ci


@method("bland_altman", "Bland–Altman agreement", AGREEMENT, "paired", PAIRED, [*BA, "loaTrend"], 2, 2)
@method(
    "bland_repeats",
    "Agreement with repeat measurements",
    AGREEMENT,
    "repeat_agree",
    "Subject ID, then the two measurements made at the same occasion. Repeat IDs for repeated pairs.",
    [*BA, *BOOT],
    3,
    3,
)
def bland(a):
    repeat = a.key == "bland_repeats"
    if repeat:
        labels, x, y = a.complete(text=[0], minimum=4)
    else:
        x, y = a.complete(minimum=3)
    log = a.opt("loaTransform", "difference") == "log"
    centers, diff, xlabel, ylabel, pair_label = difference(a, x, y)
    require(np.isfinite(diff).all(), "Check the scale of the paired values.")
    coverage = a.number("loaCoverage", a.level, 0.5, 0.99999)
    z = stats.norm.ppf((1 + coverage) / 2)
    n = len(diff)
    if repeat:
        values, ci = repeated_limits(a, diff, labels, z)
    else:
        mean, sd = np.mean(diff), np.std(diff, ddof=1)
        se = sd * np.sqrt(1 / n + z * z / (2 * (n - 1)))
        values = [mean, mean - z * sd, mean + z * sd]
        ci = [interval(v, se if j else sd / np.sqrt(n), n - 1, a.level) for j, v in enumerate(values)]
        a.note(
            "Limits use the sample standard deviation. Confidence intervals for limits use an approximate standard error."
        )
    display = np.exp if log else lambda v: v
    if log:
        values = display(values)
        if ci is not None:
            ci = [[display(v) if v is not None else None for v in pair] for pair in ci]
    names = ["Geometric bias" if log else "Bias", "Lower limit", "Upper limit"]
    interval_table(a, "Agreement", names, values, ci)
    a.highlight(("Bias", values[0]), ("Lower limit", values[1]), ("Upper limit", values[2]), ("Pairs", n))
    a.table(
        "Pairs",
        (["Subject"] if repeat else []) + [xlabel, pair_label],
        [([labels[j]] if repeat else []) + [v, d] for j, (v, d) in enumerate(zip(centers, display(diff)))],
    )
    lines = [series("Pairs", "points", centers, display(diff))]
    limits = [centers.min(), centers.max()]
    for j, (name, v) in enumerate(zip(names, values)):
        color = 2 if j else 1
        if a.opt("loaBands", False) and ci is not None and None not in ci[j]:
            lo, hi = ci[j]
            lines.append(series(name, "band", limits, [v] * 2, [lo] * 2, [hi] * 2, paint=color))
        else:
            lines.append(series(name, "dash" if j else "line", limits, [v] * 2, paint=color))
    if not repeat and a.opt("loaTrend", False):
        predictor = np.log(centers) if log else centers
        require(np.ptp(predictor) > 0, "Use pairs with different means to fit a trend.")
        fit = stats.linregress(predictor, diff)
        grid = np.linspace(predictor.min(), predictor.max(), 120)
        lines.append(series("Trend", "line", display(grid), display(fit.intercept + fit.slope * grid), paint=3))
        a.table(
            "Trend",
            ["Term", "Estimate", "SE", *ci_header(a.level), "p (slope)"],
            [
                [k, v, s, *interval(v, s, n - 2, a.level), p]
                for k, v, s, p in [
                    ("Intercept", fit.intercept, fit.intercept_stderr, None),
                    ("Slope", fit.slope, fit.stderr, fit.pvalue),
                ]
            ],
        )
        a.note(
            "Exploratory least-squares trend of "
            + ("log ratio against log geometric mean." if log else "vertical contrast against pair mean.")
            + " Unequal measurement variances can induce a trend. The limits remain constant."
        )
    a.plot("Bland–Altman", xlabel, ylabel, lines, legend=False)
    a.note(
        f"The {100 * coverage:g}% limits describe individual outcomes under normal, constant-variance contrasts. Compare the limits with your prespecified acceptable differences."
    )


def identity(a, x, y, extra=None):
    extent = [min(x.min(), y.min()), max(x.max(), y.max())]
    a.plot(
        a.meta["title"],
        a.names[0],
        a.names[1],
        [
            series("Pairs", "points", x, y, paint=0),
            series("Identity", "dash", extent, extent, paint=2),
            *(extra or []),
        ],
    )


@method(
    "concordance", "Lin’s concordance correlation", AGREEMENT, "paired", PAIRED, ["confidence", *BOOT], 2, 2
)
def concordance(a):
    x, y = a.complete(minimum=3)
    require(min(np.ptp(x), np.ptp(y)) > 0, "Use two measurements with variation.")

    def calculate(ids):
        u, v = x[ids], y[ids]
        d = u.mean(1) - v.mean(1)
        u -= u.mean(1, keepdims=True)
        v -= v.mean(1, keepdims=True)
        xx, yy, xy = (u * u).mean(1), (v * v).mean(1), (u * v).mean(1)
        scale = np.sqrt(xx * yy)
        total = xx + yy + d**2
        with np.errstate(divide="ignore", invalid="ignore"):
            return np.c_[2 * xy / total, xy / scale, 2 * scale / total, d, np.sqrt(xx / yy), d / np.sqrt(scale)]

    values = calculate(np.arange(len(x))[None, :])[0]
    bounds = boots(a, len(x), calculate, "matched pairs")
    interval_table(
        a,
        "Concordance",
        ["Lin’s CCC", "Pearson r", "Bias correction Cb", "Mean difference", "Scale shift", "Location shift"],
        values,
        bounds,
    )
    a.highlight(
        ("Concordance", values[0]), ("Precision r", values[1]), ("Accuracy Cb", values[2]), ("Pairs", len(x))
    )
    a.table(
        "Pair errors",
        ["Pairs", "MAE", "RMSE", "Median absolute difference"],
        [[len(x), np.mean(abs(x - y)), np.sqrt(np.mean((x - y) ** 2)), np.median(abs(x - y))]],
    )
    identity(a, x, y)
    a.note(
        "Concordance is Pearson r × Cb, using divisor N for variance and covariance. Scale shift is SD(first) / SD(second). Location shift divides the mean difference by the geometric mean of the standard deviations."
    )


@method(
    "passing_bablok",
    "Passing–Bablok regression",
    AGREEMENT,
    "paired",
    PAIRED + " Use comparable units and a positive linear association.",
    ["confidence"],
    2,
    2,
)
def passing(a):
    x, y = a.complete(minimum=5)
    n = len(x)
    require(n <= 2500, "Select up to 2,500 pairs for all pairwise slopes.")
    tau = stats.kendalltau(x, y)
    require(
        tau.statistic > 0, "Passing–Bablok requires positive association with variation in both measurements."
    )
    # Rank shifts absorb negative infinities. Place vertical pairs at the positive
    # end after sorting on X then Y to keep diagnostics independent of row order.
    order = np.lexsort((y, x))
    index, j = np.triu_indices(n, 1)
    i, j = order[index], order[j]
    dx, dy = x[j] - x[i], y[j] - y[i]
    slopes = np.divide(dy, dx, out=np.full_like(dx, np.inf), where=dx != 0)
    usable = dy != -dx
    s = np.sort(slopes[usable])
    count = len(s)
    offset = np.searchsorted(s, -1, side="left")
    center = offset + count // 2
    require(
        center < count and np.isfinite(s[center]),
        "The shifted median is vertical or undefined. Check ties and association.",
    )
    b = s[center] if count % 2 else (s[center] + s[center - 1]) / 2
    require(b > 0, "The shifted median slope must be positive. Check repeated or rounded values.")
    intercept = np.median(y - b * x)
    z = stats.norm.ppf((1 + a.level) / 2)
    span = z * np.sqrt(n * (n - 1) * (2 * n + 5) / 18)
    rank = round((count - span) / 2)
    ends = [offset + rank - 1, offset + count - rank]
    if rank < 1 or ends[1] >= count or not np.isfinite(s[ends[1]]):
        bci = aci = [None, None]
        a.note(
            "The rank bounds are unavailable for this sample size or number of ties. Use more distinct measurements."
        )
    else:
        bci = s[ends]
        aci = sorted(np.median(y - q * x) for q in bci)
        if np.any(x < 0):
            a.note(
                "Intercept limits use both endpoint slopes. Interpret them cautiously if the measurements extend across zero."
            )
    interval_table(a, "Coefficients", ["Intercept", "Slope"], [intercept, b], [aci, bci])
    a.highlight(("Intercept", intercept), ("Slope", b), ("Kendall τ", tau.statistic), ("Pairs", n))
    a.table(
        "Fit details",
        ["Pairs", "Retained slopes", "Duplicates", "Vertical", "Slope −1", "Rank shift", "Kendall τ", "p (τ)"],
        [
            [
                n,
                count,
                np.sum((dx == 0) & (dy == 0)),
                np.sum((dx == 0) & (dy != 0)),
                np.sum((dx != 0) & ~usable),
                offset,
                tau.statistic,
                tau.pvalue,
            ]
        ],
    )
    pred = intercept + b * x
    orth = (y - pred) / np.hypot(1, b)
    projection = (x + b * (y - intercept)) / np.hypot(1, b)
    a.table(
        "Residuals",
        [a.names[0], a.names[1], "Fitted", "Vertical error", "Orthogonal error", "Along line"],
        np.c_[x, y, pred, y - pred, orth, projection],
    )
    span_x = np.array([x.min(), x.max()])
    identity(a, x, y, [series("Fit", "line", span_x, intercept + b * span_x, paint=1)])
    span_p = [projection.min(), projection.max()]
    a.plot(
        "Orthogonal residuals",
        "Distance along line",
        "Orthogonal error",
        [series("Errors", "points", projection, orth), series("Zero", "dash", span_p, [0, 0])],
        legend=False,
    )
    a.note(
        "Median pairwise slope shifted by the number below −1. Identical pairs and slopes of −1 are omitted. Intercept is median(Y − slope × X). Rank intervals use the normal approximation without tie correction. Check linearity and spread in the residual plot. Intervals covering 0 and 1 alone do not establish interchangeability."
    )
    if n < 30 or min(len(np.unique(x)), len(np.unique(y))) < n:
        a.note("Small samples or tied readings may give imprecise rank intervals.")


def rating_matrix(a, title, matrix, labels, low=-1.0, high=1.0):
    yy, xx = np.where(np.isfinite(matrix))
    if len(xx) and len(labels) <= 40:
        a.plot(
            title,
            "",
            "",
            [series(title, "heat", xx, yy, matrix[yy, xx])],
            categories=labels,
            rowLabels=labels,
            legend=False,
            domain=[low, high],
        )


def chance_ratio(observed, expectation):
    return (observed - expectation) / (1 - expectation) if expectation < 1 - 1e-14 else None


@method(
    "rater_agreement",
    "Agreement across raters",
    AGREEMENT,
    "raters",
    "One column per rater, one subject per row. Enter labels or numeric ratings. Blank ratings are allowed.",
    ["ratingScale", "ratingWeights"],
    2,
    40,
)
def raters(a):
    mode = a.opt("ratingScale", "nominal")
    ordered = mode == "ordinal"
    rows = []
    for i, r in enumerate(a.rows):
        vals = [
            None
            if missing(v)
            else str(v).strip()
            if mode == "nominal"
            else finite(v, a.names[j] + f" in row {i + 1}")
            for j, v in enumerate(r)
        ]
        if sum(v is not None for v in vals) > 1:
            rows.append(vals)
    require(len(rows) >= 2, "Use two or more subjects with at least two ratings each.")
    k = a.k
    n = len(rows)
    require(n * k * k <= 32000000, "Select fewer raters or subjects for all pairwise comparisons.")
    if mode == "interval":
        raw = np.array(rows, dtype=float)
        used = np.isfinite(raw)
        counts = used.sum(1)
        means = np.nansum(raw, axis=1) / counts
        grand = np.nanmean(raw)
        obs = (2 * np.nansum((raw - means[:, None]) ** 2, axis=1) / (counts - 1) * counts).sum() / counts.sum()
        exp = 2 * np.nansum((raw - grand) ** 2) / (counts.sum() - 1)
        require(exp > 0, "Agreement needs some variation in the scores.")
        alpha = 1 - obs / exp
        a.table(
            "Reliability",
            ["Statistic", "Value", "Observed disagreement", "Expected disagreement"],
            [["Krippendorff α", alpha, obs, exp]],
        )
        a.highlight(("Krippendorff α", alpha), ("Subjects", n), ("Ratings", int(counts.sum())))
        a.table(
            "Rater summaries",
            ["Rater", "Count", "Mean", "SD"],
            [
                [name, len(u), np.mean(u) if len(u) else None, np.std(u, ddof=1) if len(u) > 1 else None]
                for name, v in zip(a.names, raw.T)
                for u in [v[np.isfinite(v)]]
            ],
        )
        a.note(
            "Interval disagreement is the squared difference. Krippendorff α compares within-subject disagreement to pairs drawn without replacement from all usable ratings."
        )
    else:
        values = sorted({v for row in rows for v in row if v is not None})
        c = len(values)
        require(2 <= c <= 128, "Use 2 to 128 distinct categories, or switch to continuous scores.")
        require(n * c <= 3000000, "Choose a smaller table or fewer categories.")
        lookup = dict(zip(values, range(c)))
        raw = np.array([[lookup.get(v, -1) for v in row] for row in rows])
        used = raw >= 0
        counts = used.sum(1)
        idx, j = np.where(used)
        byrow = np.zeros((n, c))
        np.add.at(byrow, (idx, raw[idx, j]), 1)
        pooled = byrow.sum(0)
        pairs = byrow.T @ (byrow / (counts - 1)[:, None])
        pairs -= np.diag((byrow / (counts - 1)[:, None]).sum(0))
        expect = (np.outer(pooled, pooled) - np.diag(pooled)) / (pooled.sum() - 1)

        def alpha_dist(metric):
            obs = (pairs * metric).sum() / pooled.sum()
            exp = (expect * metric).sum() / pooled.sum()
            return [1 - obs / exp if exp > 0 else None, obs, exp]

        nominal = 1 - np.eye(c)
        reliability = [["Krippendorff α · nominal", *alpha_dist(nominal)]]
        if ordered:
            ranks = pooled.cumsum() - pooled / 2
            reliability.append(["Krippendorff α · ordinal", *alpha_dist((ranks[:, None] - ranks) ** 2)])
        a.table(
            "Reliability", ["Statistic", "Value", "Observed disagreement", "Expected disagreement"], reliability
        )
        a.highlight(("Krippendorff α", reliability[-1][1]), ("Subjects", n), ("Ratings", int(counts.sum())))
        full = byrow[counts == k]
        if len(full) > 1:
            observed = ((full * (full - 1)).sum(1) / (k * (k - 1))).mean()
            proportion = full.sum(0) / full.sum()
            chance = proportion @ proportion
            a.table(
                "Complete ratings",
                ["Statistic", "Subjects", "Agreement", "Chance", "Kappa"],
                [
                    ["Fleiss", len(full), observed, chance, chance_ratio(observed, chance)],
                    ["Randolph", len(full), observed, 1 / c, chance_ratio(observed, 1 / c)],
                ],
            )
        else:
            a.note("Fleiss and Randolph estimates require two fully rated subjects.")
        labels = list(map(str, values))
        a.table(
            "Categories",
            ["Value", "Ratings", "Fraction", *a.names],
            [
                [label, int(pooled[i]), pooled[i] / pooled.sum(), *(raw == i).sum(0)]
                for i, label in enumerate(labels)
            ],
        )
        a.table("Coincidences", ["Value", *labels], [[v, *r] for v, r in zip(labels, pairs)])
        rating_matrix(a, "Coincidence counts", pairs, labels, 0, max(1, float(pairs.max())))
        a.note(
            "Krippendorff α uses all pairable ratings, with each subject contributing its number of available ratings. Fleiss and Randolph use complete rows. Randolph assumes all categories observed in the usable input are equally likely."
        )
        if ordered:
            a.note(
                "Ordinal α uses distances between pooled category midranks. Weighted Cohen κ uses category positions in ascending code order."
            )
    matrix = np.eye(k)
    output = []
    weight = a.opt("ratingWeights", "linear") if ordered else "none"
    for i, j in combinations(range(k), 2):
        ok = used[:, i] & used[:, j]
        x, y = raw[ok, i], raw[ok, j]
        kind = None
        if mode == "interval":
            cc = None
            if len(x) >= 2:
                vx, vy = np.var(x), np.var(y)
                denom = vx + vy + (np.mean(x) - np.mean(y)) ** 2
                if denom > 0:
                    cc = 2 * np.mean((x - x.mean()) * (y - y.mean())) / denom
            row = [cc, np.mean(abs(x - y)) if len(x) else None]
            kind = cc
        else:
            acc = np.mean(x == y) if len(x) else None
            if len(x):
                marg = np.outer(np.bincount(x, minlength=c), np.bincount(y, minlength=c)) / float(len(x)) ** 2
                kind = chance_ratio(acc, np.trace(marg))
            row = [acc, kind]
            if weight != "none":
                kind = None
                if len(x):
                    dist = abs(np.arange(c)[:, None] - np.arange(c)) ** (1 if weight == "linear" else 2)
                    exp = (dist * marg).sum()
                    if exp > 0:
                        kind = 1 - dist[x, y].mean() / exp
                row.append(kind)
        output.append([a.names[i], a.names[j], len(x), *row])
        matrix[i, j] = matrix[j, i] = np.nan if kind is None else kind
    desc = (
        ["Lin’s CCC", "Mean absolute error"]
        if mode == "interval"
        else ["Agreement", "Cohen κ"] + ([] if weight == "none" else [weight.title() + " κ"])
    )
    a.table("Pairwise agreement", ["First", "Second", "Pairs", *desc], output)
    rating_matrix(a, desc[0] if mode == "interval" else desc[-1], matrix, a.names)
    a.note(f"Rater pairs use their shared ratings. Excluded {a.n - n} rows with fewer than two ratings.")


@method(
    "kendall_w",
    "Kendall’s concordance of ranks",
    AGREEMENT,
    "raters",
    "One column per judge. Each row is an object being ranked. Enter scores or ranks. Ties are allowed.",
    ["rankPermute", "seed"],
    2,
    60,
)
def kendall(a):
    x = np.column_stack(a.complete(minimum=3))
    n, k = x.shape
    ranks = stats.rankdata(x, axis=0)
    centered = ranks - (n + 1) / 2
    require(np.all(np.ptp(x, axis=0) > 0), "Each judge must distinguish at least two subjects.")
    denominator = k * np.sum(centered**2)
    observed = np.sum(np.sum(centered, axis=1) ** 2)
    w = observed / denominator
    chi = k * (n - 1) * w
    prob = stats.chi2.sf(chi, n - 1)
    reps = a.int("rankPermute", 999, 0, 50000)
    p = None
    if reps:
        require(
            reps >= 99 and reps * n * k <= 50000000,
            "Use at least 99 permutations and at most 50 million permuted cells, or enter 0 for the large-sample test only.",
        )
        more = 0
        block = max(1, min(250, 300000 // (n * k)))
        for start in range(0, reps, block):
            b = min(block, reps - start)
            perm = a.rng.permuted(np.broadcast_to(centered, (b, n, k)), axis=1)
            more += int(np.sum((perm.sum(2) ** 2).sum(1) >= observed))
        p = (more + 1) / (reps + 1)
        a.note(
            f"Permutation p uses {reps:,} independent shuffles within each judge, preserving ties, with a plus-one correction. Seed {a.seed}."
        )
    a.table(
        "Rank agreement",
        ["Objects", "Judges", "Kendall W", "χ²", "df", "Asymptotic p", "Permutation p"],
        [[n, k, w, chi, n - 1, prob, p]],
    )
    a.highlight(("Kendall W", w), ("χ²", chi), ("Asymptotic p", prob), ("Permutation p", p))
    complete = [i + 1 for i in range(a.n) if (i, None) not in a._dropped]
    a.table(
        "Ranks",
        ["Row", "Mean rank", "Rank SD", *a.names],
        [[i, r.mean(), np.std(r, ddof=1), *r] for i, r in zip(complete, ranks)],
    )
    matrix = np.corrcoef(ranks.T)
    rating_matrix(a, "Spearman correlations", matrix, a.names)
    a.note(
        "Average ranks handle ties. W is the variance of rank sums divided by the summed rank variances times the number of judges. Use the permutation test for small samples."
    )


def coefficient(cov):
    k = cov.shape[-1]
    with np.errstate(divide="ignore", invalid="ignore"):
        v = np.diagonal(cov, axis1=-2, axis2=-1)
        total = cov.sum(axis=(-2, -1))
        alpha = k / (k - 1) * (1 - v.sum(-1) / total)
        sd = np.sqrt(v)
        corr = cov / (sd[..., None] * sd[..., None, :])
        std = k / (k - 1) * (1 - k / corr.sum(axis=(-2, -1)))
        return np.stack(
            [
                np.where(total > 1e-14 * v.sum(-1), alpha, np.nan),
                np.where(corr.sum(axis=(-2, -1)) > 1e-14 * k, std, np.nan),
            ],
            axis=-1,
        )


@method(
    "cronbach",
    "Internal consistency of a scale",
    AGREEMENT,
    "raters",
    "One item per column. Each row contains all answers from one respondent. Reverse-score items that run in the opposite direction.",
    ["reverseItems", "confidence", *BOOT],
    2,
    60,
)
def cronbach(a):
    x = np.column_stack(a.complete(minimum=3))
    n, k = x.shape
    raw = a.opt("reverseItems", "")
    raw = raw.split(",") if isinstance(raw, str) and raw else raw
    rev = [finite(i, "item number", 1, k) for i in raw]
    require(
        all(i.is_integer() for i in rev) and len(set(rev)) == len(rev),
        "Enter each item number once, starting at 1.",
    )
    for i in rev:
        v = x[:, int(i) - 1]
        v[:] = v.min() + v.max() - v
    require(np.all(np.ptp(x, axis=0) > 0), "Remove constant items to calculate reliability.")
    cov = np.cov(x.T)
    corr = np.corrcoef(x.T)
    values = coefficient(cov)
    require(np.isfinite(values[0]), "Use data with variation in the sum of item scores.")

    def calculate(ids):
        z = x[ids]
        z -= z.mean(axis=1, keepdims=True)
        return coefficient(z.transpose(0, 2, 1) @ z)

    bounds = boots(a, n, calculate, "respondents", k)
    interval_table(a, "Internal consistency", ["Cronbach α", "Standardized α"], values, bounds)
    a.highlight(("Cronbach α", values[0]), ("Standardized α", values[1]), ("Items", k), ("Responses", n))
    out = []
    for j in range(k):
        keep = np.arange(k) != j
        sub = cov[keep][:, keep]
        var = sub.sum()
        rest = cov[j, keep].sum() / np.sqrt(cov[j, j] * var) if var > 1e-14 * sub.trace() else None
        out.append(
            [
                a.names[j],
                "Yes" if j + 1 in rev else "No",
                x[:, j].mean(),
                np.sqrt(cov[j, j]),
                rest,
                *([None, None] if k == 2 else coefficient(sub)),
            ]
        )
    a.table(
        "Item diagnostics",
        ["Item", "Reversed", "Mean", "SD", "Item–rest r", "α if removed", "Standardized α if removed"],
        out,
    )
    a.table("Inter-item correlations", ["Item", *a.names], [[name, *r] for name, r in zip(a.names, corr)])
    rating_matrix(a, "Inter-item correlations", corr, a.names)
    if rev:
        a.note(
            "Reverse-scoring reflects each selected item about its observed midrange. Item numbers follow the chosen column order."
        )
    a.note(
        "Raw α uses the item covariance matrix. Standardized α uses correlations. Item–rest correlation excludes that item from the total. High consistency cannot establish a single underlying construct. Negative estimates are retained."
    )


def placement(x, y):
    s = np.sort(y)
    return (np.searchsorted(s, x, "left") + np.searchsorted(s, x, "right")) / (2 * len(s))


def placement_se(u, v):
    return np.sqrt(np.var(u, ddof=1) / len(u) + np.var(v, ddof=1) / len(v))


@method(
    "roc",
    "ROC curves",
    AGREEMENT,
    "roc",
    "Enter binary truth (0 or 1), then one score per model on the same subjects. Choose which end of the score range indicates class 1.",
    ["rocDirection", "rocLimit", "rocIntervals", "confidence", "adjust"],
    2,
    24,
)
def roc(a):
    import sklearn
    from sklearn.metrics import roc_curve, roc_auc_score
    from statsmodels.stats.proportion import proportion_confint

    a.out["software"]["scikit-learn"] = sklearn.__version__
    truth, *scores = a.complete(minimum=4)
    require(
        np.isin(truth, [0, 1]).all() and min(sum(truth == 0), sum(truth == 1)) >= 2,
        "Use at least two observations of each class.",
    )
    direction = 1 if a.opt("rocDirection", "high") == "high" else -1
    max_fpr = a.number("rocLimit", 1, 0.000001, 1)
    ci = a.opt("rocIntervals", "wilson")
    limit = 1000000 // (5 if ci == "off" else 9)
    require(
        len(scores) * (len(truth) + 1) <= limit,
        "Use fewer scores or rows, or turn off intervals in the threshold table.",
    )
    rows = []
    lines = []
    thresholds = []
    best = []
    partial = []
    influence = []
    z = stats.norm.ppf((1 + a.level) / 2)
    col = "Threshold ≥" if direction == 1 else "Threshold ≤"
    for name, pred in zip(a.names[1:], scores):
        score = direction * pred
        f, t, c = roc_curve(truth, score, drop_intermediate=False)
        area = roc_auc_score(truth, score)
        pos, neg = score[truth == 1], score[truth == 0]
        u, v = placement(pos, neg), 1 - placement(neg, pos)
        influence.append((u, v))
        se = placement_se(u, v)
        rows.append([name, len(pos), len(neg), area, se, max(0, area - z * se), min(1, area + z * se)])
        if max_fpr < 1:
            stop = np.searchsorted(f, max_fpr, side="right")
            end = np.interp(max_fpr, f, t)
            raw = np.trapezoid(np.r_[t[:stop], end], np.r_[f[:stop], max_fpr])
            norm = roc_auc_score(truth, score, max_fpr=max_fpr)
            partial.append([name, max_fpr, raw, norm, raw / max_fpr, end])
        extras = [[] for _ in c]
        if ci != "off":
            sl, sh = proportion_confint(np.rint(t * len(pos)).astype(int), len(pos), alpha=a.alpha, method=ci)
            pl, ph = proportion_confint(
                np.rint((1 - f) * len(neg)).astype(int), len(neg), alpha=a.alpha, method=ci
            )
            extras = zip(sl, sh, pl, ph)
        cuts = [
            [
                name,
                lim * direction
                if np.isfinite(lim)
                else ("Above maximum" if direction > 0 else "Below minimum"),
                sen,
                1 - fpr,
                sen - fpr,
                *more,
            ]
            for lim, sen, fpr, more in zip(c, t, f, extras)
        ]
        thresholds.extend(cuts)
        best.append(cuts[int(np.argmax(np.round(t - f, 14)))])
        lines.append(series(name + " · " + format(area, ".3f"), "line", f, t))
    lines.append(series("Chance", "dash", [0, 1], [0, 1], paint=3))
    a.table("Area under ROC", ["Score", "Cases", "Controls", "AUC", "SE", *ci_header(a.level)], rows)
    if len(rows) > 1:
        pairs = []
        for i, j in combinations(range(len(rows)), 2):
            u, v = influence[i]
            p, q = influence[j]
            se = placement_se(u - p, v - q)
            delta = rows[i][3] - rows[j][3]
            pairs.append(
                [
                    rows[i][0],
                    rows[j][0],
                    delta,
                    se,
                    2 * stats.norm.sf(abs(delta / se)) if se else None,
                    max(-1, delta - z * se) if se else None,
                    min(1, delta + z * se) if se else None,
                ]
            )
        method_adjust = a.opt("adjust", "holm")
        corrected = adjust([r[4] if r[4] is not None else 1 for r in pairs], method_adjust)
        for r, p in zip(pairs, corrected):
            r.append(p if r[4] is not None else None)
        a.table(
            "Paired DeLong comparisons",
            ["First", "Second", "Difference", "SE", "Unadjusted p", *ci_header(a.level), "Adjusted p"],
            pairs,
        )
        a.note(
            f"Paired comparisons use full AUC, pointwise intervals and {method_adjust} adjustment across all score pairs. Degenerate comparisons are included as p = 1 for adjustment and reported as unavailable."
        )
    else:
        a.highlight(("AUC", rows[0][3]), ("SE", rows[0][4]), ("Cases", rows[0][1]), ("Controls", rows[0][2]))
    if partial:
        a.table(
            "Partial area",
            [
                "Score",
                "Max FPR",
                "AUC in range",
                "Standardized AUC",
                "Mean sensitivity",
                "Sensitivity at max FPR",
            ],
            partial,
        )
        a.note(
            "Partial area integrates the empirical ROC up to the selected false-positive rate by linear interpolation. McClish standardization maps chance to 0.5 and perfect discrimination to 1."
        )
    names = ["Score", col, "Sensitivity", "Specificity", "Youden J"]
    if ci != "off":
        names.extend([measure + " " + unit for measure in ("Sens.", "Spec.") for unit in ci_header(a.level)])
        a.note(
            ("Wilson score" if ci == "wilson" else "Clopper–Pearson")
            + " limits apply to single fixed thresholds. They do not account for threshold selection."
        )
    a.table("Thresholds", names, thresholds)
    a.table("Maximum Youden index", names, best)
    a.plot("ROC curves", "1 − specificity", "Sensitivity", lines, bounds=[0, 1, 0, 1])
    a.note(
        "DeLong placement-value variance with half credit for ties. Normal intervals are clipped to [0, 1]. Zero estimated variance, especially with perfect separation, does not imply certainty."
    )
    a.note(
        "Maximum Youden J is exploratory. Ties favor higher specificity. Check a selected threshold on independent observations."
    )
