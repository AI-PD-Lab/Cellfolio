"""Summary statistics, reshaping and exploratory procedures."""

import numpy as np
from scipy import stats, integrate, signal
from itertools import combinations
from core import method, require, interval, ci_header, series, finite, missing, adjust, MAX_CELLS

SUMMARY = "Explore & summarize"
DATA = "Transform data"
DIST = "Distributions"
SIM = "Simulation"
WIDE = "One numeric column per group. Leave missing observations blank."


def summary(v, level):
    n = len(v)
    center = np.mean(v)
    sd = np.std(v, ddof=1) if n > 1 else None
    se = sd / np.sqrt(n) if n > 1 else None
    low, high = interval(center, se, n - 1, level) if n > 1 else (None, None)
    a, mid, b = np.percentile(v, [25, 50, 75])
    return [
        n,
        center,
        sd,
        se,
        low,
        high,
        mid,
        a,
        b,
        b - a,
        min(v),
        max(v),
        np.sum(v),
        stats.median_abs_deviation(v),
        100 * sd / center if sd is not None and center > 0 else None,
        stats.gmean(v) if np.all(v > 0) else None,
        stats.skew(v, bias=False) if n >= 3 and max(v) > min(v) else None,
        stats.kurtosis(v, bias=False) if n >= 4 and max(v) > min(v) else None,
    ]


def summary_fields(level):
    return [
        "N",
        "Mean",
        "SD",
        "SEM",
        *ci_header(level),
        "Median",
        "Q1",
        "Q3",
        "IQR",
        "Min",
        "Max",
        "Sum",
        "MAD",
        "CV (%)",
        "Geometric mean",
        "Skew",
        "Excess kurtosis",
    ]


@method("describe", "Descriptive statistics", SUMMARY, "groups", WIDE, ["confidence", "error"])
def describe(a):
    groups = a.groups(1)
    rows = [summary(v, a.level) for v in groups]
    a.table(
        "Column statistics",
        ["Statistic", *a.names],
        [[key, *values] for key, values in zip(summary_fields(a.level), zip(*rows))],
    )
    a.note(
        "SD uses n − 1. Confidence limits use Student’s t distribution for the mean. MAD is the unscaled median absolute deviation. Geometric means require positive observations."
    )
    error = a.choice("error", "ci", ["ci", "sem", "sd", "iqr", "none"])
    if a.k <= 80:
        centers = []
        for i, row in enumerate(rows):
            n, mean, sd, se, l, h, median, q1, q3 = row[:9]
            if error == "iqr":
                cen, left, right = median, q1, q3
            elif error == "none" or n == 1:
                cen, left, right = mean, mean, mean
            elif error == "ci":
                cen, left, right = mean, l, h
            else:
                e = sd if error == "sd" else se
                cen, left, right = mean, mean - e, mean + e
            centers.append((i, cen, left, right))
        label = {
            "iqr": "Median and IQR",
            "ci": f"Mean and {100 * a.level:g}% CI",
            "sd": "Mean ± SD",
            "sem": "Mean ± SEM",
            "none": "Mean",
        }[error]
        a.plot(label, "", "Value", [series(label, "error", *zip(*centers))], categories=a.names, legend=False)
        if any(len(g) == 1 for g in groups) and error not in ("iqr", "none"):
            a.note(
                "Single observations have no estimated sampling error. These groups are plotted without error bars."
            )
        a.compare(groups)


@method(
    "row_summary",
    "Row statistics",
    SUMMARY,
    "replicates",
    "Each row is one set of replicates. Blank cells are omitted within the row.",
    ["confidence"],
)
def row_stats(a):
    require(a.n <= 25000, "Use at most 25,000 rows for row statistics.")
    rows = []
    for i, r in enumerate(a.rows):
        values = [finite(v, f"row {i + 1}") for v in r if not missing(v)]
        rows.append([i + 1, *summary(np.array(values), a.level)] if values else [i + 1, 0, *([None] * 17)])
    a.table("Row statistics", ["Row", *summary_fields(a.level)], rows)


@method("normality", "Normality tests", DIST, "groups", WIDE, ["scale"])
def normality(a):
    rows = []
    qq = []
    for j, v in enumerate(a.groups(3)):
        if a.opt("scale", "raw") == "log":
            require(np.all(v > 0), "Lognormality needs positive observations.")
            v = np.log(v)
        require(np.ptp(v) > 0, "Normality tests require variation within every group.")
        n = len(v)
        if n <= 5000:
            w, p = stats.shapiro(v)
            rows.append([a.names[j], n, "Shapiro–Wilk", w, p])
        if n >= 8:
            from statsmodels.stats.diagnostic import normal_ad, lilliefors

            for name, fn in [
                ("D’Agostino–Pearson", stats.normaltest),
                ("Anderson–Darling", normal_ad),
                ("Lilliefors", lilliefors),
            ]:
                t, p = fn(v)
                rows.append([a.names[j], n, name, t, p])
        z = (np.sort(v) - np.mean(v)) / np.std(v, ddof=1)
        x = stats.norm.ppf((np.arange(n) + 0.5) / n)
        qq.append(series(a.names[j], "points", x, z))
    a.table("Normality", ["Column", "N", "Test", "Statistic", "p"], rows)
    a.plot("Normal Q–Q plot", "Theoretical quantile", "Standardized value", qq)
    a.note(
        "Shapiro–Wilk is shown for 3–5,000 values. The other tests are shown for n ≥ 8. Lilliefors uses tabulated probabilities with bounds at the extremes. Failure to reject does not establish normality."
    )


@method("distribution", "Histogram and cumulative distribution", DIST, "groups", WIDE, ["bins", "density"])
def hist(a):
    groups = a.groups(1)
    all_values = np.concatenate(groups)
    count = a.int("bins", 0, 0, 500)
    if count == 0:
        q1, q3 = np.percentile(all_values, [25, 75])
        span = 2 * (q3 - q1) / np.cbrt(len(all_values))
        count = (
            int(min(200, max(1, np.ceil(np.ptp(all_values) / span))))
            if span > 0
            else int(np.ceil(np.log2(len(all_values)) + 1))
        )
    edges = np.histogram_bin_edges(all_values, bins=count)
    require(np.all(np.diff(edges) > 0), "Reduce the bin count or rescale the observations.")
    data = []
    bars = []
    ecdf = []
    density = a.opt("density", False)
    for i, v in enumerate(groups):
        counts, _ = np.histogram(v, bins=edges)
        freq = counts / len(v)
        den = freq / np.diff(edges)
        data.extend(
            [
                [a.names[i], l, h, n, f, c, d]
                for l, h, n, f, c, d in zip(edges, edges[1:], counts, freq, np.cumsum(freq), den)
            ]
        )
        bars.append(
            series(
                a.names[i],
                "hist",
                (edges[1:] + edges[:-1]) / 2,
                den if density else counts,
                edges[:-1],
                edges[1:],
            )
        )
        values, num = np.unique(v, return_counts=True)
        ecdf.append(series(a.names[i], "step", np.r_[values[0], values], np.r_[0, np.cumsum(num) / len(v)]))
    a.table(
        "Distribution",
        ["Column", "Lower", "Upper", "Count", "Fraction", "Cumulative fraction", "Density"],
        data,
    )
    a.plot("Histogram", "Value", "Density" if density else "Count", bars)
    a.plot("Empirical distribution", "Value", "Cumulative fraction", ecdf, bounds=[None, None, 0, 1])
    a.note("Intervals include their lower bound. Only the last bin includes its upper bound.")


@method("outliers", "Review outliers", SUMMARY, "groups", WIDE, ["outlier", "confidence"])
def outliers(a):
    import math

    mode = a.choice("outlier", "iqr", ["iqr", "mad", "grubbs"])
    rows = []
    for i, v in enumerate(a.groups(3)):
        n = len(v)
        indices = [j + 1 for j, r in enumerate(a.rows) if not missing(r[i])]
        if mode == "iqr":
            q1, q3 = np.percentile(v, [25, 75])
            low = q1 - 1.5 * (q3 - q1)
            high = q3 + 1.5 * (q3 - q1)
            unusual = (v < low) | (v > high)
        elif mode == "mad":
            median = np.median(v)
            mad = stats.median_abs_deviation(v)
            require(mad > 0, "A column has zero MAD. Choose another outlier rule.")
            low, high = median + np.array([-1, 1]) * 3.5 * mad / 0.6744897501960817
            unusual = (v < low) | (v > high)
        else:
            require(np.ptp(v) > 0, "Grubbs’ test requires variation.")
            t = stats.t.isf(a.alpha / (2 * n), n - 2)
            crit = (n - 1) / math.sqrt(n) * math.sqrt(t * t / (n - 2 + t * t))
            low, high = np.mean(v) + np.array([-1, 1]) * crit * np.std(v, ddof=1)
            unusual = np.zeros(n, dtype=bool)
            j = np.argmax(abs(v - np.mean(v)))
            unusual[j] = v[j] < low or v[j] > high
        rows.extend(
            [
                [a.names[i], idx, val, low, high, "Review" if flag else ""]
                for idx, val, flag in zip(indices, v, unusual)
            ]
        )
    a.table("Outlier review", ["Column", "Row", "Value", "Lower", "Upper", "Flag"], rows)
    a.note(
        {
            "iqr": "Fences at Q1 − 1.5 IQR and Q3 + 1.5 IQR.",
            "mad": "Flags absolute modified z scores above 3.5.",
            "grubbs": "Two-sided Grubbs test for one extreme value per normally distributed column.",
        }[mode]
        + " No observations were removed."
    )
    a.compare(a.groups(3))


@method(
    "correlation",
    "Correlation matrix",
    SUMMARY,
    "xy",
    "Use one variable per column and matched observations in each row.",
    ["correlation", "adjust", "confidence"],
    2,
    30,
)
def correlation(a):
    mode = a.choice("correlation", "pearson", ["pearson", "spearman", "kendall"])
    names = a.names
    matrix = np.eye(a.k)
    result = []
    for i, j in combinations(range(a.k), 2):
        pairs = [[finite(r[i]), finite(r[j])] for r in a.rows if not missing(r[i]) and not missing(r[j])]
        require(len(pairs) >= 3, "Each pair needs at least three complete observations.")
        x, y = np.array(pairs).T
        require(np.ptp(x) > 0 and np.ptp(y) > 0, "Correlation is undefined for a constant column.")
        stat = {"pearson": stats.pearsonr, "spearman": stats.spearmanr, "kendall": stats.kendalltau}[mode](x, y)
        r, p = stat.statistic, stat.pvalue
        limits = list(stat.confidence_interval(a.level)) if mode == "pearson" else []
        matrix[i, j] = matrix[j, i] = r
        result.append([names[i], names[j], len(x), r, *limits, p])
    correction = a.opt("adjust", "holm")
    padj = adjust([r[-1] for r in result], correction)
    a.table(
        "Pairwise correlations",
        [
            "First",
            "Second",
            "N",
            mode.title(),
            *(ci_header(a.level) if mode == "pearson" else []),
            "p",
            correction + " p",
        ],
        [[*r, p] for r, p in zip(result, padj)],
    )
    a.table("Correlation matrix", ["Variable", *names], [[name, *r] for name, r in zip(names, matrix)])
    a.plot(
        mode.title() + " correlation",
        "",
        "",
        [series("r", "heat", *zip(*[(j, i, matrix[i, j]) for i in range(a.k) for j in range(a.k)]))],
        categories=names,
        rowLabels=names,
        legend=False,
        domain=[-1, 1],
    )
    probs = np.zeros_like(matrix)
    for (i, j), q in zip(combinations(range(a.k), 2), padj):
        probs[i, j] = probs[j, i] = q
    yy, xx = np.indices(matrix.shape)
    a.plot(
        mode.title() + " correlations",
        "",
        "",
        [series("Coefficient", "corrGrid", xx.ravel(), yy.ravel(), matrix.ravel(), probs.ravel())],
        categories=names,
        rowLabels=names,
        legend=False,
        domain=[-1, 1],
    )
    a.note("Pairwise complete observations. Adjusted probabilities use the set of unique column pairs.")
    if mode == "spearman":
        a.note("Spearman p values use the asymptotic approximation, which may be inaccurate in small samples.")


@method(
    "pca",
    "Principal component analysis",
    SUMMARY,
    "multivariate",
    "Use one variable per column and one observation per row.",
    ["standardize", "pcHorizontal", "pcVertical", "biplotScale", "arrowLength", "namePoints"],
    2,
    80,
)
def pca(a):
    data = np.array(a.complete(minimum=3)).T
    mean = data.mean(0)
    x = data - mean
    sd = data.std(axis=0, ddof=1)
    require(np.all(sd > 0), "Remove constant columns before PCA.")
    if a.opt("standardize", True):
        x /= sd
    u, s, vt = np.linalg.svd(x, full_matrices=False)
    score = u * s
    ev = s * s / (len(data) - 1)
    share = ev / ev.sum()
    dimensions = ["PC" + str(i + 1) for i in range(len(s))]
    a.table(
        "Explained variance",
        ["Component", "Variance", "Share (%)", "Cumulative (%)"],
        [[k, v, r * 100, t * 100] for k, v, r, t in zip(dimensions, ev, share, np.cumsum(share))],
    )
    a.table(
        "Loadings",
        ["Variable", "Center", "Scale", *dimensions],
        [[k, m, d if a.opt("standardize", True) else 1, *r] for k, m, d, r in zip(a.names, mean, sd, vt.T)],
    )
    indices = [i + 1 for i, r in enumerate(a.rows) if all(not missing(z) for z in r)]
    a.table("Scores", ["Input row", *dimensions], [[j, *r] for j, r in zip(indices, score)])
    from multiview import components, draw_biplot

    cx, cy = components(a, x.shape)
    show = a.opt("namePoints", False)
    require(not show or len(score) <= 400, "Limit point labels to 400 observations.")
    extra = dict(labels=[str(j) for j in indices]) if show else {}
    a.plot(
        "Principal component scores",
        f"PC{cx + 1} ({share[cx] * 100:.1f}%)",
        f"PC{cy + 1} ({share[cy] * 100:.1f}%)",
        [series("Observations", "points", *score[:, [cx, cy]].T, **extra)],
        legend=False,
    )
    a.plot(
        "Scree plot",
        "Component",
        "Explained variance (%)",
        [series("Share", "line", np.arange(len(s)) + 1, 100 * share)],
        legend=False,
    )
    draw_biplot(a, u, s, vt, cx, cy, a.names)
    a.note("Centered SVD. Loadings are the right singular vectors. Component signs are arbitrary.")


@method(
    "adjust",
    "Adjust multiple p values",
    SUMMARY,
    "pvalues",
    "One column of probabilities. Correction is across the selected values.",
    ["adjust", "confidence"],
    1,
    1,
)
def adjust_p(a):
    v = a.col(0)
    label = a.opt("adjust", "holm")
    p = adjust(v, label)
    ids = [i + 1 for i, r in enumerate(a.rows) if not missing(r[0])]
    a.table(
        "Multiple testing",
        ["Input row", "p", label + " p", "Reject"],
        [[i, x, y, bool(y <= a.alpha)] for i, x, y in zip(ids, v, p)],
    )


@method("transform", "Transform columns", DATA, "groups", WIDE, ["transform", "factor", "offset", "precision"])
def transform(a):
    mode = a.opt("transform", "zscore")
    factor = a.number("factor", 1)
    offset = a.number("offset", 0)
    prec = a.int("precision", 3, 0, 12)
    out = np.full((a.n, a.k), np.nan)
    for i, v in enumerate(a.groups(1)):
        mask = [not missing(r[i]) for r in a.rows]
        funcs = {
            "linear": lambda: factor * v + offset,
            "log10": lambda: np.log10(v),
            "log2": lambda: np.log2(v),
            "ln": lambda: np.log(v),
            "exp": lambda: np.exp(v),
            "power": lambda: v**factor,
            "inverse": lambda: 1 / v,
            "sqrt": lambda: np.sqrt(v),
            "square": lambda: v * v,
            "abs": lambda: abs(v),
            "percent": lambda: 100 * v / np.sum(v),
            "zscore": lambda: (v - np.mean(v)) / np.std(v, ddof=1),
            "baseline": lambda: v - v[0],
            "fold": lambda: v / v[0],
            "normalize": lambda: 100 * (v - v.min()) / np.ptp(v),
            "rank": lambda: stats.rankdata(v),
            "round": lambda: np.round(v, prec),
            "cumsum": lambda: np.cumsum(v),
            "antilog": lambda: 10.0**v,
            "center": lambda: v - np.mean(v),
            "percentChange": lambda: 100 * (v / v[0] - 1),
            "reciprocalX": lambda: factor / v + offset,
            "arcsin": lambda: np.arcsin(np.sqrt(v)),
        }
        require(mode in funcs, "Choose a supported transformation.")
        with np.errstate(all="ignore"):
            values = funcs[mode]()
        require(
            np.isfinite(values).all(),
            f"{mode} is undefined for some values in {a.names[i]}. Check zeros, signs and constant columns.",
        )
        out[mask, i] = values
    a.table("Transformed values", a.names, out.tolist())


@method(
    "reshape",
    "Reshape or combine columns",
    DATA,
    "groups",
    "Select columns in the required order. Arithmetic compares each column to the first.",
    ["reshape", "seriesWidth", "eventCode", "censorCode", "start", "stop", "every"],
)
def reshape(a):
    mode = a.opt("reshape", "long")
    if mode in ("blocks", "events"):
        from grouped_series import calculate_table

        return calculate_table(a)
    if mode == "long":
        a.table(
            "Stacked columns",
            ["Group", "Input row", "Value"],
            [
                [label, i + 1, r[j]]
                for j, label in enumerate(a.names)
                for i, r in enumerate(a.rows)
                if not missing(r[j])
            ],
        )
    elif mode == "wide":
        require(a.k == 2, "Select a category and a value.")
        groups = {}
        for name, val in a.rows:
            if not missing(name) and not missing(val):
                groups.setdefault(str(name), []).append(val)
        require(0 < len(groups) <= 256, "Use 1 to 256 groups.")
        length = max(map(len, groups.values()))
        require(length * len(groups) <= MAX_CELLS, "Too many cells after rearrangement.")
        a.table(
            "Unstacked values",
            list(groups),
            [[v[i] if i < len(v) else None for v in groups.values()] for i in range(length)],
        )
        a.note("Groups follow input order. Rows in separate columns are not inherently paired.")
    elif mode == "transpose":
        require(a.n < 256, "Transposing would exceed 256 columns.")
        a.table(
            "Transposed",
            ["Variable", *[str(i + 1) for i in range(a.n)]],
            [[n, *v] for n, v in zip(a.names, zip(*a.rows))],
        )
    elif mode == "prune":
        start = a.int("start", 1, 1, a.n)
        end = a.int("stop", 0, 0, 100000) or a.n
        require(start <= end <= a.n, "Check the first and last row.")
        a.table("Selected rows", a.names, a.rows[start - 1 : end : a.int("every", 1, 1, 100000)])
    elif mode == "swap":
        require(a.k == 2, "Choose two columns to swap.")
        a.table("Swap X and Y", a.names[::-1], [r[::-1] for r in a.rows])
    else:
        require(a.k >= 2, "Choose a reference and at least one other column.")
        values = np.array(a.complete())
        base = values[0]
        if mode == "difference":
            out = values[1:] - base
        elif mode == "ratio":
            require(np.all(base != 0), "Reference values cannot be zero.")
            out = values[1:] / base
        elif mode == "fraction":
            total = values.sum(0)
            require(np.all(total != 0), "Row totals cannot be zero.")
            out = values / total
        else:
            raise ValueError("Choose a reshape operation.")
        a.table("Column arithmetic", a.names if mode == "fraction" else a.names[1:], out.T.tolist())


@method(
    "auc",
    "Area under the curve",
    SUMMARY,
    "xy",
    "X first, then one or more response columns. X must be strictly increasing.",
    ["baseline"],
    2,
    32,
)
def auc(a):
    x, *columns = a.complete(minimum=2)
    require(np.all(np.diff(x) > 0), "X must increase strictly.")
    base = a.number("baseline", 0)
    output = []
    lines = []
    for i, y in enumerate(columns):
        v = y - base
        cross = np.where((v[1:] > 0) & (v[:-1] < 0) | (v[1:] < 0) & (v[:-1] > 0))[0]
        extra = x[cross] - v[cross] * np.diff(x)[cross] / np.diff(v)[cross]
        xx = np.sort(np.r_[x, extra])
        yy = np.interp(xx, x, v)
        pos = integrate.trapezoid(np.maximum(yy, 0), xx)
        neg = integrate.trapezoid(np.minimum(yy, 0), xx)
        output.append([a.names[i + 1], base, pos, neg, pos + neg, pos - neg, x[np.argmax(y)], max(y)])
        lines.append(series(a.names[i + 1], "line", x, y))
    a.table(
        "Area by linear trapezoids",
        [
            "Response",
            "Baseline",
            "Positive area",
            "Negative area",
            "Net area",
            "Absolute area",
            "Peak x",
            "Peak y",
        ],
        output,
    )
    lines.append(series("Baseline", "dash", [x[0], x[-1]], [base] * 2))
    a.plot("Area under the curve", a.names[0], "Response", lines)


@method(
    "smooth",
    "Smooth, differentiate or integrate",
    DATA,
    "xy",
    "Increasing X followed by one or more response columns.",
    ["operation", "window", "order"],
    2,
    32,
)
def smooth(a):
    x, *columns = a.complete(minimum=3)
    require(np.all(np.diff(x) > 0), "X must increase strictly.")
    mode = a.opt("operation", "savgol")
    results = []
    for y in columns:
        if mode == "derivative":
            values = np.gradient(y, x, edge_order=2)
        elif mode == "integral":
            values = integrate.cumulative_trapezoid(y, x, initial=0)
        else:
            w = a.int("window", 5, 1, len(y))
            require(w % 2 == 1, "Choose an odd window length.")
            if mode == "median":
                from scipy.ndimage import median_filter

                values = median_filter(y, size=w, mode="nearest")
            elif mode == "mean":
                from scipy.ndimage import uniform_filter1d

                values = uniform_filter1d(y, size=w, mode="nearest")
            else:
                require(
                    mode == "savgol" and np.allclose(np.diff(x), x[1] - x[0], rtol=1e-6, atol=0),
                    "Savitzky–Golay smoothing needs evenly spaced X.",
                )
                values = signal.savgol_filter(y, w, a.int("order", 2, 0, w - 1))
        results.append(values)
    a.table("Transformed curves", a.names, np.column_stack([x, *results]).tolist())
    a.plot(
        "Transformed curves",
        a.names[0],
        "Response",
        [series(n, "line", x, y) for n, y in zip(a.names[1:], results)],
    )
