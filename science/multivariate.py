"""Multivariate mean, distance and dispersion tests with explicit sampling units."""

from itertools import combinations
import numpy as np
from scipy import stats, linalg
from scipy.spatial.distance import pdist, squareform
from core import method, require, series, ci_header, adjust, finite
from multiview import scaled
from components import gram
from evidence import forest_graph

MULTI = "Multivariate inference"
DATA = "One independent observation per row. The first column identifies groups, followed by two or more numeric measurements. "
DINPUT = "Group, optional block, then measurements. A distance matrix instead uses N input rows with N distance columns in the same order. "
PERMS = ["distanceData", "distanceKind", "matrixScale", "withinBlock", "multiPermute", "seed"]
KEYWORDS = {
    "hotelling": "Hotelling T squared multivariate means matched paired independent vector one sample simultaneous confidence ellipsoid",
    "manova": "MANOVA one way multivariate analysis of variance Pillai Wilks Hotelling Lawley Roy canonical discriminant",
    "mancova": "MANCOVA control for covariates multivariate analysis covariance multiple outcomes adjusted means",
    "permanova": "PERMANOVA nonparametric multivariate analysis of variance permutation pseudo F beta diversity",
    "anosim": "ANOSIM analysis of similarities ranks dissimilarity beta diversity permutation",
    "dispersion_test": "PERMDISP beta dispersion distance to centroid permutation homogeneity of multivariate dispersions",
    "mantel": "Mantel test permutation distance matrices spatial correlation dissimilarity",
}
DISTANCES = "euclidean=Euclidean|cityblock=Manhattan|braycurtis=Bray–Curtis|jaccard=Jaccard · presence|cosine=Cosine|correlation=Correlation|canberra=Canberra|chebyshev=Chebyshev|hellinger=Hellinger"


def register(c, a, select, number, check, vector):
    c.update(
        hotellingDesign=select("Design", "two=Two independent groups|pairs=Paired measurements|one=One sample"),
        hotellingNull=vector("Null differences · 0 by default"),
        covariateN=number("Covariates after group", 1, 1, 16, 1),
        distanceData=select("Input", "features=Measurements|matrix=Distance matrix"),
        distanceKind=select("Distance", DISTANCES),
        multiPermute=number("Permutations", 999, 99, 50000, 1),
        withinBlock=check("Permute within blocks"),
        mantelFirst=number("Features in first set", 2, 1, 200, 1),
        mantelOther=select("Second distance", DISTANCES),
        mantelStatistic=select("Association", "pearson=Pearson|spearman=Spearman"),
        mantelTail=select("Alternative", "two=Two-sided|positive=Positive|negative=Negative"),
        dispersionCorrection=check("Small-sample bias correction"),
        distancePairs=check("Compare all group pairs"),
    )
    a.update(KEYWORDS)


def sample(name, rng):
    if name not in KEYWORDS:
        return None
    if name == "mantel":
        x = rng.normal(size=(48, 2))
        return ["X", "Y", "A", "B", "C"], np.column_stack(
            [x, x + rng.normal(0, 0.5, x.shape), rng.normal(size=len(x))]
        ).tolist()
    k = 2 if name == "hotelling" else 3
    labels = np.repeat(["Group " + q for q in "ABC"[:k]], 17)
    offset = np.repeat(np.arange(k), 17)
    cov = rng.normal(3, 1, len(labels))
    y = (
        rng.normal(0, 1.2, (len(labels), 3))
        + np.outer(offset, [1.0, -0.8, 0.2])
        + np.outer(cov, [0.5, 1.1, 0.2])
        + [9, 15, 12]
    )
    if name == "dispersion_test":
        y = (y - y.mean(0)) * (1 + offset[:, None]) + y.mean(0)
    return ["Group", *(["Age"] if name == "mancova" else []), "Area", "Length", "Intensity"], [
        [v, *([s] if name == "mancova" else []), *u] for v, s, u in zip(labels, cov, y)
    ]


def categories(a, group, min_n=2, max_groups=20):
    keys = a.levels(0, group)
    require(2 <= len(keys) <= max_groups, f"Choose 2 to {max_groups} groups.")
    codes = np.array([keys.index(v) for v in group], int)
    counts = np.bincount(codes)
    require(min(counts) >= min_n, f"Provide at least {min_n} independent observations per group.")
    return keys, codes, counts


def residual_cov(a, y, group):
    m = np.array([y[group == i].mean(0) for i in np.unique(group)])
    z = y - m[group]
    df = len(y) - len(m)
    require(
        df >= y.shape[1] and np.linalg.matrix_rank(z) == y.shape[1],
        "The pooled covariance is singular. Add observations or remove redundant outcomes.",
    )
    cov = z.T @ z / df
    if np.linalg.cond(cov) > 1.0e10:
        a.note(
            "The covariance has a high condition number. Check units, nearly constant variables and collinearity."
        )
    return m, cov, df


def summaries(a, y, fields, names, codes):
    a.table(
        "Group means",
        ["Group", "N", *fields],
        [[k, int(sum(codes == i)), *y[codes == i].mean(0)] for i, k in enumerate(names)],
    )
    a.table(
        "Group SDs",
        ["Group", "N", *fields],
        [[k, int(sum(codes == i)), *y[codes == i].std(axis=0, ddof=1)] for i, k in enumerate(names)],
    )


@method(
    "hotelling",
    "Hotelling T²",
    MULTI,
    "features",
    DATA
    + "For pairs, insert a subject ID after group. For one sample use measurements only. The first observed group minus the second defines the sign.",
    ["hotellingDesign", "hotellingNull", "confidence"],
    2,
    34,
)
def hotelling(a):
    mode = a.opt("hotellingDesign", "two")
    first = {"two": 1, "pairs": 2, "one": 0}[mode]
    require(a.k >= first + 2, "Choose two or more measurements after any group and subject columns.")
    values = a.complete(text=range(first), minimum=3)
    y = np.column_stack(values[first:])
    fields = a.names[first:]
    p = len(fields)
    if mode != "one":
        keys, group, counts = categories(a, values[0], max_groups=2)
        summaries(a, y, fields, keys, group)
        title = keys[0] + " − " + keys[1]
        if mode == "pairs":
            ids = values[1]
            pairs = {}
            for name, g, row in zip(ids, group, y):
                obs = pairs.setdefault(name, {})
                require(g not in obs, "Each pair must have exactly one observation per group.")
                obs[g] = row
            require(all(len(t) == 2 for t in pairs.values()), "Each subject must have both observations.")
            y = np.array([v[0] - v[1] for v in pairs.values()])
            a.table("Paired differences", ["Subject", *fields], [[k, *row] for k, row in zip(pairs, y)])
    else:
        title = "Mean"
    if mode == "two":
        means, cov, df = residual_cov(a, y, group)
        delta = means[0] - means[1]
        scale = 1 / counts[0] + 1 / counts[1]
    else:
        means, cov, df = residual_cov(a, y, np.zeros(len(y), int))
        delta = means[0]
        scale = 1 / len(y)
    source = a.opt("hotellingNull", "")
    raw = source.split(",") if isinstance(source, str) and source else source
    require(
        not raw or len(raw) == p, "Supply one null difference per outcome or leave the field blank for zero."
    )
    null = np.array([finite(u, "null difference") for u in raw]) if raw else np.zeros(p)
    gap = delta - null
    v = scale * cov
    t2 = gap @ np.linalg.solve(v, gap)
    den = df - p + 1
    f = t2 * den / (p * df)
    prob = stats.f.sf(f, p, den)
    err = np.sqrt(np.diag(v))
    critical = np.sqrt(p * df / den * stats.f.isf(a.alpha, p, den))
    ci = critical * err
    a.highlight(("T²", t2), ("F", f), ("p", prob), ("Outcomes", p))
    a.table("Multivariate test", ["T²", "F", "df 1", "df 2", "p"], [[t2, f, p, den, prob]])
    a.table(
        "Simultaneous limits",
        ["Outcome", title, "Null", "Difference from null", "SE", *ci_header(a.level)],
        [[n, t, b, d, s, d - w, d + w] for n, t, b, d, s, w in zip(fields, delta, null, gap, err, ci)],
    )
    a.table("Residual covariance", ["Outcome", *fields], [[k, *row] for k, row in zip(fields, cov)])
    forest_graph(
        a,
        "Simultaneous intervals",
        title + " minus null",
        fields,
        gap,
        gap - ci,
        gap + ci,
        np.ones(p),
        "identity",
    )
    a.out["plots"][0].update(y="Outcome", hideWeights=True)
    a.note(
        "Limits are projections of the simultaneous Hotelling confidence ellipsoid. Each coordinate is shown in its own units, relative to the specified null. The global test concerns the complete vector."
    )
    a.note(
        "The reference F law assumes independent multivariate normal observations and equal group covariance in the unpaired design. In a paired design this assumption applies to independent difference vectors."
    )


@method(
    "manova",
    "One-way MANOVA",
    MULTI,
    "features",
    DATA + "Test all outcomes together, then inspect adjusted univariate follow-ups.",
    ["adjust", "confidence"],
    3,
    33,
)
@method(
    "mancova",
    "Multivariate ANCOVA",
    MULTI,
    "features",
    "Group, one or more numeric covariates, then at least two outcomes. Fits a common covariate slope within each outcome.",
    ["covariateN", "adjust", "confidence"],
    4,
    48,
)
def manova(a):
    import statsmodels
    from statsmodels.multivariate.manova import MANOVA

    a.out["software"]["statsmodels"] = statsmodels.__version__
    g, *values = a.complete(text=[0], minimum=6)
    require(len(g) <= 10000, "Use up to 10,000 complete observations.")
    keys, group, n = categories(a, g)
    k = len(keys)
    count = a.int("covariateN", 1, 1, 16) if a.key == "mancova" else 0
    require(len(values) >= count + 2, "Select at least two outcomes after the covariates.")
    y = np.column_stack(values[count:])
    fields = a.names[1 + count :]
    p = len(fields)
    x = np.eye(k)[group]
    if count:
        extra = np.column_stack(values[:count])
        x = np.column_stack([x, extra - extra.mean(axis=0)])
        a.table(
            "Covariate reference",
            ["Covariate", "Overall mean"],
            list(zip(a.names[1 : 1 + count], extra.mean(axis=0))),
        )
    require(
        len(y) - x.shape[1] > p + 1 and np.linalg.matrix_rank(x) == x.shape[1],
        "Add observations or remove collinear covariates. Residual degrees of freedom must exceed outcome count by at least two.",
    )
    beta = np.linalg.lstsq(x, y, rcond=None)[0]
    z = y - x @ beta
    require(np.linalg.matrix_rank(z) == p, "Remove linearly dependent outcomes.")
    mat = np.column_stack([linalg.helmert(k), np.zeros((k - 1, count))])
    model = MANOVA(y, x)
    constraints = [("Group", mat)]
    if count:
        constraints.append(("Covariates", np.eye(k + count)[k:]))
    fit = model.mv_test(constraints)
    statsrows = []
    for name, _ in constraints:
        for label, row in fit.results[name]["stat"].iterrows():
            statsrows.append([name, str(label), *[float(v) for v in row]])
    a.table("Multivariate tests", ["Term", "Statistic", "Value", "df 1", "df 2", "F", "p"], statsrows)
    pillai = next(row for row in statsrows if "Pillai" in row[1])
    a.highlight(("Pillai trace", pillai[2]), ("F", pillai[-2]), ("p", pillai[-1]), ("N", len(y)))
    e = fit.results["Group"]["E"]
    h = fit.results["Group"]["H"]
    df = len(y) - x.shape[1]
    mse = np.diag(e) / df
    f = np.diag(h) / (k - 1) / mse
    raw = stats.f.sf(f, k - 1, df)
    pc = adjust(raw, a.opt("adjust", "holm"))
    a.table(
        "Follow-up tests",
        ["Outcome", "F", "df 1", "df 2", "p", "Adjusted p", "Partial η²"],
        [
            [key, v, k - 1, df, r, u, b / (b + w)]
            for key, v, r, u, b, w in zip(fields, f, raw, pc, np.diag(h), np.diag(e))
        ],
    )
    inv = np.linalg.inv(x.T @ x)
    limits = stats.t.isf(a.alpha / 2, df)
    rows = []
    for i, name in enumerate(keys):
        for j, key in enumerate(fields):
            se = np.sqrt(inv[i, i] * mse[j])
            v = beta[i, j]
            rows.append([name, key, v, se, v - limits * se, v + limits * se])
    a.table("Model means", ["Group", "Outcome", "Mean", "SE", *ci_header(a.level)], rows)
    summaries(a, y, fields, keys, group)
    # Canonical directions maximize the between/within scatter ratio.
    roots, vectors = linalg.eigh(h, e)
    axes = min(2, k - 1, p)
    weights = vectors[:, ::-1][:, :axes] * np.sqrt(df)
    adjusted = y - (x[:, k:] @ beta[k:] if count else 0)
    coords = (adjusted - adjusted.mean(0)) @ weights
    a.table(
        "Canonical weights",
        ["Outcome", *["Axis " + str(i + 1) for i in range(axes)]],
        [[key, *row] for key, row in zip(fields, weights)],
    )
    a.table(
        "Canonical scores",
        ["Group", *["Axis " + str(i + 1) for i in range(axes)]],
        [[key, *row] for key, row in zip(g, coords)],
    )
    if axes == 2:
        a.plot(
            "Canonical scores",
            "Axis 1",
            "Axis 2",
            [series(key, "points", *coords[group == i].T, paint=i) for i, key in enumerate(keys)],
        )
    else:
        a.plot(
            "Canonical scores",
            "Group",
            "Axis 1",
            [series(key, "strip", np.full(n[i], i), coords[group == i, 0]) for i, key in enumerate(keys)],
            categories=keys,
            legend=False,
        )
    a.note(
        "Group tests compare the multivariate mean vectors. Pillai, Wilks, Hotelling–Lawley and Roy statistics describe the same hypothesis. Follow-up p values are adjusted across outcomes. Model mean intervals are pointwise."
    )
    a.note(
        "Assumes independent multivariate normal errors with common covariance. Canonical scores are supervised descriptions of this sample. Their signs can reverse without changing the model."
    )
    if count:
        a.note(
            "Means and scores are adjusted to the overall mean covariates under common slopes. The covariate test adjusts for groups."
        )


def distance(x, metric):
    require(np.isfinite(x).all(), "Use finite measurements.")
    if metric in ("braycurtis", "jaccard", "hellinger"):
        require(
            np.min(x) >= 0 and x.sum(axis=1).min() > 0,
            "For composition distances use nonnegative, nonempty rows and raw or positive measurements.",
        )
        if metric == "hellinger":
            return squareform(pdist(np.sqrt(x / x.sum(axis=1, keepdims=True)))) / np.sqrt(2)
        if metric == "jaccard":
            x = x > 0
    dis = pdist(x, metric=metric)
    require(
        np.isfinite(dis).all() and dis.max() > 0,
        "These distances are zero or undefined. Check sample variation and the distance measure.",
    )
    return squareform(np.maximum(dis, 0))


def distance_matrix(x):
    require(
        x.shape[0] == x.shape[1]
        and np.allclose(x, x.T, rtol=1.0e-9, atol=1.0e-12)
        and np.allclose(np.diag(x), 0, atol=1.0e-12)
        and np.min(x) >= 0
        and np.max(x) > 0,
        "Provide a nonnegative symmetric distance matrix in row order, with zeros on the diagonal and at least one nonzero entry.",
    )
    d = (x + x.T) / 2
    np.fill_diagonal(d, 0)
    return d


def permuter(a, n, block):
    reps = a.int("multiPermute", 999, 99, 50000)
    require(
        n <= 500 and reps * n * n <= 240000000,
        "Use up to 500 observations and reduce permutations or sample size for this distance matrix.",
    )
    if block is None:
        return reps, lambda: a.rng.permutation(n)
    subsets = [np.flatnonzero(block == v) for v in dict.fromkeys(block)]
    require(any(len(v) > 1 for v in subsets), "Include at least one block with exchangeable observations.")

    def perm():
        order = np.arange(n)
        for j in subsets:
            if len(j) > 1:
                order[j] = a.rng.permutation(j)
        return order

    a.note(
        "Only labels within each block are exchanged. The statistic still describes one grouping variable without a fitted block effect."
    )
    return reps, perm


def dispersion(matrix, group, counts, correct):
    # Squared distance to a centroid from pairwise squared dissimilarities.
    r = np.empty(len(group))
    neg = 0
    for i, n in enumerate(counts):
        ids = np.flatnonzero(group == i)
        dist = matrix[np.ix_(ids, ids)]
        val = dist.mean(axis=1) - dist.mean() / 2
        neg += int(sum(val < -1e-10 * max(1.0, dist.max())))
        r[ids] = np.sqrt(np.maximum(val, 0) * (n / (n - 1) if correct else 1))
    return r, neg


def statistics(key, d, codes, counts, correct=False):
    n = len(codes)
    k = len(counts)
    ii, jj = np.triu_indices(n, 1)
    if key == "anosim":
        ranks = stats.rankdata(d[ii, jj])

        def score(g):
            same = g[ii] == g[jj]
            return (ranks[~same].mean() - ranks[same].mean()) / (len(ranks) / 2)

        return score
    if key == "permanova":
        pair = d[ii, jj] ** 2
        total = pair.sum() / n

        def score(g):
            use = g[ii] == g[jj]
            within = np.sum(pair[use] / counts[g[ii[use]]])
            return (total - within) / (k - 1) / (within / (n - k)) if within > 0 else np.inf

        return score
    mat = d**2

    def score(g):
        r, _ = dispersion(mat, g, counts, correct)
        m = np.bincount(g, weights=r) / counts
        between = counts @ ((m - r.mean()) ** 2)
        within = np.sum((r - m[g]) ** 2)
        if within <= 1e-25 * max(between, 1.0e-40):
            return np.inf if between > 0 else 0.0
        return (between / (k - 1)) / (within / (n - k))

    return score


def test_groups(a, key, d, codes, counts, block):
    require(
        block is None or any(len(set(codes[block == q])) > 1 for q in dict.fromkeys(block)),
        "Blocks must contain some variation in the group labels.",
    )
    score = statistics(key, d, codes, counts, a.opt("dispersionCorrection", False))
    value = score(codes)
    require(np.isfinite(value), "No within-group variation remains. Check the distances and sample sizes.")
    reps, draw = permuter(a, len(codes), block)
    null = np.array([score(codes[draw()]) for _ in range(reps)])
    require(not np.isnan(null).any(), "A permutation yielded undefined distances.")
    hits = np.count_nonzero(null >= value - 1.0e-12 * max(1.0, abs(value)))
    return value, (hits + 1) / (reps + 1), hits, null


def null_plot(a, label, value, null):
    if not np.all(np.isfinite(null)):
        a.note(
            "Some permutations had no within-group spread and count as extreme. The null histogram omits infinite statistics."
        )
        null = null[np.isfinite(null)]
    if not len(null):
        return
    y, bins = np.histogram(null, bins=32)
    a.plot(
        "Permutation distribution",
        label,
        "Count",
        [
            series("Permutations", "hist", (bins[:-1] + bins[1:]) / 2, y, bins[:-1], bins[1:]),
            series("Observed", "line", [value, value], [0, y.max()], paint=1),
        ],
    )


def axes(a, d, codes, keys):
    eig, vec = np.linalg.eigh(gram(d))
    tol = max(abs(eig)) * 1.0e-9
    if eig.min() < -tol:
        a.note(
            "Some principal coordinate eigenvalues are negative. The display uses the largest positive axes. The test uses the full original dissimilarities."
        )
    if sum(eig > tol) < 2:
        return
    coords = vec[:, -2:][:, ::-1] * np.sqrt(eig[-2:][::-1])
    share = 100 * eig[-2:][::-1] / eig[eig > tol].sum()
    a.plot(
        "Principal coordinates",
        f"Axis 1 ({share[0]:.1f}%)",
        f"Axis 2 ({share[1]:.1f}%)",
        [series(name, "points", *coords[codes == i].T) for i, name in enumerate(keys)],
    )
    a.table(
        "Principal coordinates",
        ["Group", "Axis 1", "Axis 2"],
        [[keys[g], *row] for g, row in zip(codes, coords)],
    )


@method(
    "permanova",
    "PERMANOVA",
    MULTI,
    "features",
    DINPUT + "Test differences among groups with a pseudo-F statistic.",
    [*PERMS, "distancePairs", "adjust"],
    2,
    256,
)
@method(
    "anosim",
    "Analysis of similarities",
    MULTI,
    "features",
    DINPUT + "Compare ranks of within- and between-group distances.",
    [*PERMS, "distancePairs", "adjust"],
    2,
    256,
)
@method(
    "dispersion_test",
    "Test multivariate dispersion",
    MULTI,
    "features",
    DINPUT + "Compare mean distances to group centroids under exchangeable labels.",
    [*PERMS, "dispersionCorrection"],
    2,
    256,
)
def distance_groups(a):
    blocked = a.opt("withinBlock", False)
    first = 1 + int(blocked)
    require(a.k > first and a.n <= 500, "Choose measurements after the labels for up to 500 observations.")
    values = a.complete(text=range(first), minimum=5)
    keys, codes, counts = categories(a, values[0], min_n=3 if a.key == "dispersion_test" else 2)
    block = values[1] if blocked else None
    n = len(codes)
    k = len(keys)
    y = np.column_stack(values[first:])
    if a.opt("distanceData", "features") == "matrix":
        require(a.n == n, "Provide a complete square matrix with no missing labels.")
        d = distance_matrix(y)
    else:
        d = distance(scaled(a, y), a.opt("distanceKind", "euclidean"))
    statistic = {"permanova": "Pseudo-F", "anosim": "R", "dispersion_test": "F"}[a.key]
    v, p, hits, null = test_groups(a, a.key, d, codes, counts, block)
    a.highlight(((statistic), v), ("Permutation p", p), ("N", n), ("Groups", k))
    a.table(
        "Permutation test",
        [statistic, "Extreme", "Permutations", "p", "Seed"],
        [[v, hits, len(null), p, a.seed]],
    )
    if a.key == "permanova":
        total = np.sum(d * d) / (2 * n)
        within = total / (1 + v * (k - 1) / (n - k))
        a.table(
            "Partition",
            ["Term", "SS", "df", "MS", "R²"],
            [
                ["Group", total - within, k - 1, (total - within) / (k - 1), 1 - within / total],
                ["Within", within, n - k, within / (n - k), within / total],
                ["Total", total, n - 1, None, 1.0],
            ],
        )
    if a.key == "dispersion_test":
        r, neg = dispersion(d * d, codes, counts, a.opt("dispersionCorrection", False))
        a.table(
            "Dispersion",
            ["Group", "N", "Mean distance", "SD"],
            [
                [name, count, r[codes == i].mean(), r[codes == i].std(ddof=1)]
                for i, (name, count) in enumerate(zip(keys, counts))
            ],
        )
        a.table("Centroid distances", ["Group", "Distance"], [[keys[g], v] for g, v in zip(codes, r)])
        a.plot(
            "Dispersion",
            "Group",
            "Distance to centroid",
            [series(key, "strip", np.full(counts[i], i), r[codes == i]) for i, key in enumerate(keys)],
            legend=False,
            categories=keys,
        )
        a.note(
            "Centroids are recomputed for each label permutation. Non-Euclidean distances can give negative squared distances. These are clipped to zero ("
            + str(neg)
            + " observed). The test assumes label exchangeability."
        )
    else:
        a.note(
            "Location and dispersion can both drive separation. Inspect multivariate dispersion and the sampling design before attributing an association to group location."
        )
    if a.opt("distancePairs", False):
        require(
            k <= 10 and len(null) * n * n <= 80000000,
            "For pairwise tests use up to 10 groups and reduce the permutation count.",
        )
        pairs = []
        for i, j in combinations(range(k), 2):
            use = np.flatnonzero((codes == i) | (codes == j))
            local_block = block[use] if blocked else None
            if blocked and not any(
                len(set(codes[use][local_block == z])) > 1 for z in dict.fromkeys(local_block)
            ):
                a.note("A pair with no within-block label exchange was skipped.")
                continue
            stat, raw, *_ = test_groups(
                a, a.key, d[np.ix_(use, use)], (codes[use] == j).astype(int), counts[[i, j]], local_block
            )
            pairs.append([keys[i], keys[j], stat, raw])
        if pairs:
            corrected = adjust([r[-1] for r in pairs], a.opt("adjust", "holm"))
            a.table(
                "Pairwise tests",
                ["A", "B", statistic, "p", "Adjusted p"],
                [[*r, u] for r, u in zip(pairs, corrected)],
            )
    axes(a, d, codes, keys)
    null_plot(a, statistic, v, null)
    a.note(
        "One-way upper-tail randomization uses independent shuffles and a plus-one correction. Group sizes are preserved. Distances are fixed before any pairwise subsetting."
    )


@method(
    "mantel",
    "Mantel matrix correlation",
    MULTI,
    "features",
    "Two sets of measurements side by side for the same observations. For matrix input place two complete square distance matrices side by side. Optional block labels come first.",
    [
        "distanceData",
        "withinBlock",
        "mantelFirst",
        "distanceKind",
        "mantelOther",
        "matrixScale",
        "mantelStatistic",
        "mantelTail",
        "multiPermute",
        "seed",
    ],
    2,
    256,
)
def mantel(a):
    blocked = a.opt("withinBlock", False)
    values = a.complete(text=[0] if blocked else [], minimum=4)
    block = values[0] if blocked else None
    require(
        len(values) > 1 + int(blocked) and len(values[0]) <= 500,
        "Select two measurement sets with up to 500 observations.",
    )
    array = np.column_stack(values[int(blocked) :])
    n = len(array)
    if a.opt("distanceData", "features") == "matrix":
        require(a.n == n and array.shape[1] == 2 * n, "Select two N × N matrices for the same N observations.")
        d1, d2 = distance_matrix(array[:, :n]), distance_matrix(array[:, n:])
    else:
        split = a.int("mantelFirst", 2, 1, array.shape[1] - 1)
        d1 = distance(scaled(a, array[:, :split]), a.opt("distanceKind", "euclidean"))
        d2 = distance(scaled(a, array[:, split:]), a.opt("mantelOther", "euclidean"))
    i, j = np.triu_indices(n, 1)
    raw1 = d1[i, j]
    raw2 = d2[i, j]

    def norm(v):
        if a.opt("mantelStatistic", "pearson") == "spearman":
            v = stats.rankdata(v)
        centered = v - v.mean()
        require(np.linalg.norm(centered) > 0, "Distances must vary across pairs.")
        return centered / np.linalg.norm(centered)

    u = norm(raw1)
    mat = squareform(norm(raw2))

    def score(ids):
        return u @ mat[ids[i], ids[j]]

    value = score(np.arange(n))
    reps, perm = permuter(a, n, block)
    null = np.array([score(perm()) for _ in range(reps)])
    tail = a.opt("mantelTail", "two")
    convert = lambda v: abs(v) if tail == "two" else -v if tail == "negative" else v
    hits = int(sum(convert(null) >= convert(value) - 1.0e-12))
    p = (hits + 1) / (reps + 1)
    a.highlight(("Correlation", value), ("Permutation p", p), ("Pairs", len(i)))
    a.table(
        "Mantel test",
        ["Correlation", "N", "Pairs", "Extreme", "Permutations", "p", "Seed"],
        [[value, n, len(i), hits, reps, p, a.seed]],
    )
    a.table(
        "Distances",
        ["First row", "Second row", "Distance A", "Distance B"],
        np.column_stack([i + 1, j + 1, raw1, raw2]),
    )
    if len(i) <= 49000:
        a.plot(
            "Distance association",
            "Distance A",
            "Distance B",
            [series("Pairs", "points", raw1, raw2, pointRadius=max(1.0, min(4.1, 56 / np.sqrt(len(i)))))],
            legend=False,
        )
    null_plot(a, "Correlation", value, null)
    a.note(
        "Rows and corresponding columns of the second distance matrix are permuted together. Distances are dependent, so independent-pairs regression p values do not apply. Row numbers index complete observations."
    )
