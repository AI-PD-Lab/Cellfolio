"""Adjusted, repeated and directly compared correlations on raw observations."""

from itertools import combinations

import numpy as np
from core import adjust, ci_header, finite, method, missing, require, series
from evidence import forest_graph
from scipy import stats
from summary import SUMMARY


def register(c, a, select, number, check, vector):
    c.update(
        partialType=select("Coefficient", "pearson=Pearson r|spearman=Spearman · ranks"),
        corrDesign=select(
            "Relationship between pairs",
            "overlap=Same rows · shared X|matched=Same rows · four measures|separate=Independent samples",
        ),
        subjectDraws=number("Bootstrap samples · 0 to skip", 2000, 0, 50000, 1),
    )
    a.update(
        partial_corr="partial semi partial part correlation pearson spearman adjusted covariates residual",
        partial_matrix="partial correlations heatmap inverse correlation precision matrix rank multiple variables",
        repeated_corr="rmcorr repeated measures correlation within subjects participant centered common slope cluster bootstrap",
        compare_corr="compare correlations difference Fisher z Williams Dunn Clark independent overlapping dependent matched Zou interval",
    )


def sample(name, rng):
    if name == "repeated_corr":
        rows = []
        for i in range(10):
            left = 5 + i * 0.6
            right = 14 - i * 0.3
            for _ in range(6 + i % 3):
                dx = rng.normal()
                rows.append([f"P{i + 1}", left + dx, right + 0.93 * dx + rng.normal(0, 0.64)])
        return ["Participant", "Input", "Response"], rows
    if name not in ("partial_corr", "partial_matrix", "compare_corr"):
        return
    z, x, u, v = rng.normal(size=(4, 72))
    expr = {
        "partial_corr": [["Input", "Response", "Baseline"], [x + z, 0.4 * x + z + u, z]],
        "partial_matrix": [
            ["Input", "Response", "Baseline", "Duration"],
            [x + z, 0.4 * x + z + u, z, v + 0.55 * u],
        ],
        "compare_corr": [["Reference", "Readout A", "Readout B"], [x, x + 0.72 * u, 0.5 * x + v]],
    }
    h, y = expr[name]
    return h, np.asarray(y).T.tolist()


def fisher(r, df, level):
    if abs(r) >= 1:
        return (np.sign(r), np.sign(r))
    t = stats.norm.ppf(0.5 + level / 2) / np.sqrt(df - 1)
    return np.tanh(np.arctanh(r) + np.array([-t, t]))


def test(r, df):
    if abs(r) >= 1:
        return None, 0.0
    t = r * np.sqrt(df / ((1 - r) * (1 + r)))
    return t, 2 * stats.t.sf(abs(t), df)


def scatter(a, title, xname, yname, x, y, *, origin=False):
    slope, intercept = np.polyfit(x, y, 1)
    grid = np.array([min(x), max(x)])
    if origin:
        intercept = 0.0
    a.plot(
        title,
        xname,
        yname,
        [series("Data", "points", x, y), series("Fit", "line", grid, slope * grid + intercept, paint=1)],
        legend=False,
    )


@method(
    "partial_corr",
    "Partial and semipartial correlation",
    SUMMARY,
    "partial_corr",
    "X, Y, then one or more numeric controls. Use indicator columns for categorical controls. All selected variables use the same complete rows.",
    ["partialType", "confidence"],
    3,
    30,
)
@method(
    "partial_matrix",
    "Partial correlation matrix",
    SUMMARY,
    "partial_matrix",
    "Three or more numeric variables. Each pair is adjusted for all other selected columns.",
    ["partialType", "adjust", "confidence"],
    3,
    30,
)
def partial(a):
    data = np.array(a.complete(minimum=a.k + 2)).T
    rank = a.opt("partialType", "pearson") == "spearman"
    if rank:
        data = stats.rankdata(data, axis=0)
        a.note(
            "Average ranks handle ties. Tests and Fisher intervals for partial Spearman correlations are approximate."
        )
    y = data - data.mean(0)
    require(np.all(np.ptp(y, axis=0) > 0), "Select varying columns.")
    norm = np.linalg.norm(y, axis=0)
    normalized = y / norm
    require(
        np.linalg.cond(normalized) < 1.0e7, "Remove redundant variables or near-perfect linear combinations."
    )
    n = len(y)
    df = n - a.k
    a.note(
        "All selected columns share complete observations. Fisher intervals use n − controls − 3 for the precision. The tests are two-sided."
    )
    headers = ci_header(a.level)
    if a.key == "partial_corr":
        x, y1, *_ = y.T
        controls = normalized[:, 2:]
        Q = np.linalg.qr(controls, mode="reduced")[0]
        u, v = (y[:, :2] - Q @ (Q.T @ y[:, :2])).T
        r = float(np.corrcoef(u, v)[0, 1])
        t, p = test(r, df)
        intervals = fisher(r, df, a.level)
        a.table(
            "Adjusted association",
            ["N", "Controls", "Partial r", *headers, "t", "df", "p"],
            [[n, a.k - 2, r, *intervals, t, df, p]],
        )
        labels = a.names
        sx = np.corrcoef(u, y1)[0, 1]
        sy = np.corrcoef(v, x)[0, 1]
        a.table(
            "Unique contribution",
            ["Predictor", "Outcome", "Semipartial r", "Increase in R²"],
            [[labels[0], labels[1], sx, sx**2], [labels[1], labels[0], sy, sy**2]],
        )
        a.table("Before adjustment", ["X", "Y", "r"], [[*labels[:2], np.corrcoef(x, y1)[0, 1]]])
        a.table(
            "Residuals", ["X", "Y", "X residual", "Y residual"], np.column_stack([data[:, :2], u, v]).tolist()
        )
        a.note(
            "Partial r removes the controls from both variables. Semipartial r removes them only from the predictor. Its square is the increase in R² on adding that predictor last."
        )
        a.highlight(("Partial r", r), ("p", p), ("df", df), ("N", n))
        scatter(a, "After adjustment", labels[0] + " residual", labels[1] + " residual", u, v, origin=True)
        suffix = " rank" if rank else ""
        scatter(a, "Before adjustment", labels[0] + suffix, labels[1] + suffix, *data[:, :2].T)
        return
    # Invert the triangular factor instead of forming and inverting XᵀX.
    inv = np.linalg.inv(np.linalg.qr(normalized, mode="r"))
    precision = inv @ inv.T
    scale = np.sqrt(np.diag(precision))
    matrix = np.clip(-precision / np.outer(scale, scale), -1, 1)
    np.fill_diagonal(matrix, 1)
    result = []
    names = a.names
    for i, j in combinations(range(a.k), 2):
        r = matrix[i, j]
        t, p = test(r, df)
        result.append([names[i], names[j], n, r, *fisher(r, df, a.level), t, df, p])
    mode = a.opt("adjust", "holm")
    adjusted = adjust([r[-1] for r in result], mode)
    a.table(
        "Adjusted pairs",
        ["First", "Second", "N", "Partial r", *headers, "t", "df", "p", mode + " p"],
        [[*r, p] for r, p in zip(result, adjusted)],
    )
    a.table("Partial correlations", ["Variable", *names], [[name, *r] for name, r in zip(names, matrix)])
    pgrid = np.zeros_like(matrix)
    for (i, j), q in zip(combinations(range(a.k), 2), adjusted):
        pgrid[i, j] = pgrid[j, i] = q
    yy, xx = np.indices(matrix.shape)
    for kind in ("corrGrid", "heat"):
        args = [xx.ravel(), yy.ravel(), matrix.ravel()]
        if kind == "corrGrid":
            args.append(pgrid.ravel())
        a.plot(
            "Partial correlations" if kind == "corrGrid" else "Adjusted heat map",
            "",
            "",
            [series("Partial r", kind, *args)],
            categories=names,
            rowLabels=names,
            legend=False,
            domain=[-1, 1],
        )
    a.note(
        "Each pair controls for all other selected columns. Adjusted probabilities use the set of unique pairs. The intervals are pointwise."
    )


@method(
    "repeated_corr",
    "Repeated measures correlation",
    SUMMARY,
    "repeated_corr",
    "Subject, X and Y. Use two or more complete pairs per subject. All subjects share one slope, each has its own intercept.",
    ["confidence", "subjectDraws", "seed"],
    3,
    3,
)
def repeated(a):
    subjects, x, y = a.complete(text=[0], minimum=6)
    labels = list(dict.fromkeys(subjects))
    k = len(labels)
    n = len(x)
    require(3 <= k <= 5000 and n <= 100000, "Use 3–5,000 subjects and at most 100,000 complete pairs.")
    index = {v: i for i, v in enumerate(labels)}
    key = np.array([index[v] for v in subjects])
    count = np.bincount(key)
    require(min(count) > 1, "Each subject needs two or more complete pairs.")
    xm, ym = (np.bincount(key, weights=w) / count for w in [x, y])
    u, v = x - xm[key], y - ym[key]
    su, sv, suv = (np.bincount(key, weights=w) for w in [u * u, v * v, u * v])
    xx, yy, xy = su.sum(), sv.sum(), suv.sum()
    require(xx > 0 and yy > 0, "X and Y must vary within subjects.")
    r = np.clip(xy / np.sqrt(xx * yy), -1, 1)
    df = n - k - 1
    t, p = test(r, df)
    beta = xy / xx
    error = np.sum((v - beta * u) ** 2)
    require(error > 1.0e-24 * yy, "Perfect within-subject fit. Uncertainty cannot be estimated.")
    se = np.sqrt(error / (df * xx))
    half = stats.t.ppf(1.0 - a.alpha / 2, df) * se
    a.table("Within-subject correlation", ["Subjects", "Pairs", "r", "t", "df", "p"], [[k, n, r, t, df, p]])
    a.table(
        "Shared slope",
        ["Change per X", "SE", *ci_header(a.level), "Residual SD"],
        [[beta, se, beta - half, beta + half, np.sqrt(error / df)]],
    )
    a.highlight(("Within r", r), ("p", p), ("Subjects", k), ("Pairs", n))
    a.note(
        "Subject centering estimates the common linear relationship independently of subject means. Larger within-subject variation in X contributes more to the fitted slope. The test assumes a common slope and independent errors after subject adjustment."
    )
    draws = a.int("subjectDraws", 2000, 0, 50000)
    if draws:
        require(
            draws >= 200 and draws * k <= 30000000,
            "Choose at least 200 bootstrap samples, or 0 to skip. Keep samples × subjects at or below 30 million.",
        )
        rng = np.random.default_rng(a.seed)
        reps = []
        for start in range(0, draws, 256):
            positions = rng.integers(0, k, (min(256, draws - start), k))
            dx, dy, dxy = [z[positions].sum(1) for z in [su, sv, suv]]
            valid = (dx > 0) & (dy > 0)
            reps.extend(dxy[valid] / np.sqrt(dx[valid] * dy[valid]))
        if len(reps) >= 0.9 * draws:
            low, high = np.quantile(np.clip(reps, -1, 1), [a.alpha / 2, 1 - a.alpha / 2])
            a.table(
                "Subject bootstrap",
                ["Within r", *ci_header(a.level), "Valid", "Draws", "Seed"],
                [[r, low, high, len(reps), draws, a.seed]],
            )
            a.note(
                "Percentile limits resample whole subjects with replacement, including all their observations. Intervals can be unstable with few subjects."
            )
        else:
            a.note("More than 10% of subject resamples had zero variation. Bootstrap limits are unavailable.")
    nonconstant = su > np.finfo(float).eps * xx
    individual = np.divide(suv, su, out=np.zeros(k), where=nonconstant)
    residual = np.sum((v - u * individual[key]) ** 2)
    num = int(nonconstant.sum()) - 1
    den = df - num
    if num > 0 and den > 0 and residual > 1e-24 * yy:
        f = max(error - residual, 0) / num / (residual / den)
        a.table("Common slope check", ["F", "df 1", "df 2", "p"], [[f, num, den, stats.f.sf(f, num, den)]])
        a.note(
            "The slope check compares shared and subject-specific slopes under equal residual variance. Investigate heterogeneity before treating the common slope as representative."
        )
    a.table(
        "Subjects",
        ["Subject", "Pairs", "Mean X", "Mean Y", "Fitted intercept", "Individual slope"],
        [
            [name, count[i], xm[i], ym[i], ym[i] - beta * xm[i], individual[i] if nonconstant[i] else None]
            for i, name in enumerate(labels)
        ],
    )
    a.table(
        "Within-subject values",
        ["Subject", "X", "Y", "Centered X", "Centered Y", "Fitted", "Residual"],
        list(zip(subjects, x, y, u, v, ym[key] + beta * u, v - beta * u)),
    )
    if k <= 60:
        groups = []
        for i, name in enumerate(labels):
            m = key == i
            grid = np.array([x[m].min(), x[m].max()])
            groups.append(series(name, "points", x[m], y[m], paint=i))
            if nonconstant[i]:
                groups.append(series(name + " fit", "line", grid, ym[i] + beta * (grid - xm[i]), paint=i))
        a.plot("Common slope by subject", a.names[1], a.names[2], groups, legend=False)
    scatter(a, "Within subjects", a.names[1] + " deviation", a.names[2] + " deviation", u, v, origin=True)
    if np.ptp(xm) > 0 and np.ptp(ym) > 0:
        a.table("Between-subject means", ["Subjects", "Pearson r"], [[k, np.corrcoef(xm, ym)[0, 1]]])
        scatter(a, "Between subjects · means", "Mean " + a.names[1], "Mean " + a.names[2], xm, ym)


def matched_covariance(c, first, second):
    """Asymptotic correlation of two r estimates from the same observation vector.

    Delta method on the correlation-standardized normal covariance matrix:
    cov(tr(G S), tr(H S)) is proportional to 2 tr(G R H R).
    This handles both overlapping and nonoverlapping pairs.
    """

    def gradient(i, j):
        g = np.zeros_like(c)
        g[i, j] = g[j, i] = 0.5
        g[i, i] = g[j, j] = -0.5 * c[i, j]
        return (g @ c) / (1 - c[i, j] ** 2)

    return 2 * np.trace(gradient(*first) @ gradient(*second))


@method(
    "compare_corr",
    "Compare Pearson correlations",
    SUMMARY,
    "compare_corr",
    "Shared X uses X, Y₁, Y₂. Otherwise choose X₁, Y₁, X₂, Y₂. Matched comparisons use the same rows. Independent samples can have different lengths.",
    ["corrDesign", "confidence"],
    3,
    4,
)
def comparison(a):
    design = a.opt("corrDesign", "overlap")
    shared = design == "overlap"
    independent = design == "separate"
    require(a.k == (3 if shared else 4), "Use X, Y₁ and Y₂ for a shared X or four columns for two X–Y pairs.")
    pairs = [(0, 1), (0, 2) if shared else (2, 3)]

    def observations(i, j):
        data = []
        for k, row in enumerate(a.rows):
            if missing(row[i]) or missing(row[j]):
                a._dropped.add((k, i))
            else:
                data.append((finite(row[i]), finite(row[j])))
        require(len(data) >= 4, "Use at least four complete observations per pair.")
        return np.array(data).T

    if independent:
        data = [observations(*pair) for pair in pairs]
        c = 0.0
    else:
        z = np.array(a.complete(minimum=max(4, a.k + 1)))
        require(np.all(np.ptp(z, axis=1) > 0), "Select varying columns.")
        corr = np.corrcoef(z)
        require(np.linalg.cond(corr) < 1.0e11, "Matched variables must not be redundant.")
        data = [z[list(pair)] for pair in pairs]
        c = matched_covariance(corr, *pairs)
        require(abs(c) < 1, "These samples are too similar to compare.")
    require(
        all(np.ptp(u) > 0 and np.ptp(v) > 0 for u, v in data), "Each pair must contain two varying columns."
    )
    r, s = [np.corrcoef(row)[0, 1] for row in data]
    require(
        max(abs(r), abs(s)) < 1 - 1.0e-12, "Fisher comparisons require correlations strictly between −1 and 1."
    )
    n, m = [len(row[0]) for row in data]
    labels = [a.names[i] + " × " + a.names[j] for i, j in pairs]
    low1, high1 = fisher(r, n - 2, a.level)
    low2, high2 = fisher(s, m - 2, a.level)
    z = (np.arctanh(r) - np.arctanh(s)) / np.sqrt(
        1 / (n - 3) + 1 / (m - 3) - 2 * c / np.sqrt((n - 3) * (m - 3))
    )
    results = [["Fisher z" if independent else "Dunn–Clark z", z, None, 2 * stats.norm.sf(abs(z))]]
    diff = r - s
    if shared:
        ab = corr[1, 2]
        t = diff * np.sqrt(
            (n - 1)
            * (1 + ab)
            / (2 * (n - 1) * np.linalg.det(corr) / (n - 3) + ((r + s) / 2) ** 2 * (1 - ab) ** 3)
        )
        results.insert(0, ["Williams t", t, n - 3, 2 * stats.t.sf(abs(t), n - 3)])

    # Zou's combination of individual, possibly asymmetric Fisher limits.
    def distance(u, v):
        return np.sqrt(max(0, u * u + v * v - 2 * c * u * v))

    low = diff - distance(r - low1, high2 - s)
    high = diff + distance(high1 - r, s - low2)
    a.table(
        "Difference in correlations",
        ["First", "Second", "r₁ − r₂", *ci_header(a.level), "Dependence"],
        [[*labels, diff, low, high, c]],
    )
    a.table("Equality of correlations", ["Test", "Statistic", "df", "p"], results)
    a.table(
        "Individual correlations",
        ["Pair", "N", "Pearson r", *ci_header(a.level)],
        [[labels[0], n, r, low1, high1], [labels[1], m, s, low2, high2]],
    )
    a.highlight(("Difference", diff), (results[0][0], results[0][1]), ("p", results[0][3]))
    a.note(
        "Two-sided tests compare population correlations under multivariate normality. The difference uses Zou’s interval based on the two individual Fisher limits and estimated dependence. Small-sample approximations can disagree."
    )
    a.note(
        "Independent samples omit incomplete pairs separately."
        if independent
        else "Both correlations use the same complete rows. Dependence is the estimated correlation between the two sample correlation estimators."
    )
    if shared:
        a.note("Williams’ t is primary. Dunn–Clark z is included as an asymptotic alternative.")
    forest_graph(
        a, "Correlations", "Pearson r", labels, [r, s], [low1, low2], [high1, high2], np.ones(2), "linear"
    )
    for (i, j), (x, y) in zip(pairs, data):
        scatter(a, a.names[i] + " × " + a.names[j], a.names[i], a.names[j], x, y)
