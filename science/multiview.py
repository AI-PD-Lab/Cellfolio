"""Matrix, multivariate and clustering displays.

The algorithm writes observation order, distances and plot coordinates. Renderer
styles such as type size, matrix spacing and tree visibility stay independent.
"""

import numpy as np
from itertools import combinations
from scipy import stats
from scipy.cluster import hierarchy
from scipy.spatial.distance import pdist, squareform
from core import method, require, series, missing, adjust
from plots import PLOTS, LABEL


def register(c, a, select, number, check, vector):
    c.update(
        clusterAxis=select("Cluster", "both=Rows and columns|rows=Rows|columns=Columns"),
        distanceMetric=select(
            "Distance",
            "euclidean=Euclidean|cityblock=Manhattan|cosine=Cosine|correlation=Correlation|chebyshev=Chebyshev|canberra=Canberra|sqeuclidean=Squared Euclidean",
        ),
        linkageMethod=select(
            "Linkage", "average=Average|complete=Complete|single=Single|weighted=Weighted average|ward=Ward"
        ),
        leafOrder=check("Optimize leaf order", True),
        cutRows=number("Row clusters", 0, 0, 200, 1),
        cutCols=number("Column clusters", 0, 0, 150, 1),
        matrixScale=select(
            "Values",
            "column=Column z scores|row=Row z scores|raw=As entered|log=log₂ (x + 1)|unit=Column range 0–1",
        ),
        matrixOrder=select("Arrange", "source=In worksheet order|mean=By mean color value|size=By total size"),
        pairBins=number("Histogram bins", 10, 3, 64, 1),
        byLabel=check("Group by first column"),
        profileRange=select("Axis ranges", "local=Range of each column|shared=Common range"),
        pcHorizontal=number("Horizontal component", 1, 1, 80, 1),
        pcVertical=number("Vertical component", 2, 1, 80, 1),
        biplotScale=select(
            "Score and variable scaling", "scores=Full scores|balanced=Symmetric|variables=Full loadings"
        ),
        arrowLength=number("Variable length factor", 1, 0.05, 10),
        namePoints=check("Label observations by row"),
    )
    a.update(
        cluster_map="hierarchical clustering dendrogram clustermap heat map optimal leaf order distance linkage Ward cophenetic",
        distance_map="distance matrix similarity dissimilarity Euclidean row distance cosine",
        dot_matrix="bubble grid color and area size dot matrix category by group dotplot",
        correlogram="correlation matrix adjusted p values correlogram coefficients heatmap lower triangle bubbles",
        scatter_matrix="multiple scatter SPLOM pairplot pairwise plot histogram relationships correlation matrix",
        parallel_plot="parallel coordinate plots compare multivariate profiles continuous axes grouped",
        biplot="principal component analysis loadings scores eigenvalues variance PCA biplot singular vectors",
    )


def sample(name, rng):
    if name in ("cluster_map", "distance_map"):
        centers = rng.normal(size=(3, 8))
        data = np.vstack([rng.normal(v, 0.32, (4, 8)) for v in centers])
        return ["Sample", *["Feature " + c for c in "ABCDEFGH"]], [
            [f"S{i + 1:02d}", *data[i]] for i in [3, 0, 10, 5, 11, 1, 7, 9, 2, 6, 8, 4]
        ]
    if name == "dot_matrix":
        return ["Position", "Source", "Score", "Frequency"], [
            [t, k, np.cos(0.65 * i + j), rng.random() ** 1.5]
            for i, t in enumerate(["T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8"])
            for j, k in enumerate(["Group A", "Group B", "Group C", "Group D", "Group E"])
        ]
    if name in ("correlogram", "scatter_matrix", "parallel_plot", "biplot"):
        n = 9 if name == "parallel_plot" else 85
        x, y = rng.normal(size=(2, n))
        data = np.array(
            [
                0.8 * x + rng.normal(0, 0.35, n),
                -0.52 * x + 0.4 * y,
                0.2 * x + 0.75 * y,
                0.6 * x - 0.4 * y + rng.normal(0, 0.5, n),
                -0.8 * y + rng.normal(0, 0.35, n),
                y + 0.08 * x,
            ]
        ).T
        labels = ["Area", "Length", "Width", "Slope", "Speed", "Volume"]
        k = 4 if name == "scatter_matrix" else 6
        return labels[:k], (10 + 2 * data[:, :k]).tolist()
    return None


def scaled(a, x):
    mode = a.opt("matrixScale", "column")
    if mode == "log":
        require(np.min(x) >= 0, "Use nonnegative amounts for log₂ (x + 1).")
        return np.log2(1 + x)
    if mode == "unit":
        r = np.ptp(x, axis=0)
        require(np.min(r) > 0, "Remove constant columns or choose raw values.")
        return (x - x.min(0)) / r
    if mode == "raw":
        return x
    axis = 0 if mode == "column" else 1
    s = x.std(axis=axis, ddof=0, keepdims=True)
    require(np.all(s > 0), "Check for a constant " + mode + " or choose raw values.")
    a.note(
        "Z scores subtract the " + mode + " mean and divide by the population standard deviation (divisor n)."
    )
    return (x - x.mean(axis=axis, keepdims=True)) / s


def distances(x, a):
    dis = pdist(x, metric=a.opt("distanceMetric", "euclidean"))
    require(
        np.isfinite(dis).all(),
        "This distance is undefined for constant or zero-length observations. Choose Euclidean distance or change the values.",
    )
    return np.maximum(dis, 0)


def cluster_tree(a, x, names, axis, count):
    which = a.opt("clusterAxis", "both")
    n = len(x)
    if which not in ("both", axis):
        return np.arange(n), np.zeros(n, int), None
    require(count <= n, f"Use at most {n} clusters for {axis}.")
    dis = distances(x, a)
    alg = a.opt("linkageMethod", "average")
    require(
        alg != "ward" or a.opt("distanceMetric", "euclidean") == "euclidean",
        "Ward linkage requires Euclidean distances.",
    )
    z = hierarchy.linkage(dis, method=alg, optimal_ordering=a.opt("leafOrder", True))
    require(np.isfinite(z).all(), "Unable to compute this tree. Rescale your data.")
    order = hierarchy.leaves_list(z)
    codes = hierarchy.cut_tree(z, n_clusters=[count])[:, 0] if count else np.zeros(n, int)
    remap = {k: j + 1 for j, k in enumerate(dict.fromkeys(codes[order]))}
    group = np.array([remap[k] if count else 0 for k in codes[order]], int)
    position = np.empty(n * 2 - 1)
    heights = np.zeros(n * 2 - 1)
    color = np.zeros(n * 2 - 1, int)
    position[order] = np.arange(n)
    color[order] = group
    lines = []
    joins = []
    for i, (l, r, h, size) in enumerate(z):
        l, r = int(l), int(r)
        position[n + i] = (position[l] + position[r]) / 2
        heights[n + i] = h
        color[n + i] = color[l] if color[l] == color[r] else 0
        lines.append([position[l], position[r], heights[l], heights[r], h, color[n + i]])
        joins.append([n + i + 1, l + 1, r + 1, h, int(size)])
    heading = axis.capitalize()
    a.table(
        heading + " · leaves",
        ["Position", "Leaf ID", "Name", "Cluster"],
        [[j + 1, int(k) + 1, names[k], int(group[j]) or None] for j, k in enumerate(order)],
    )
    a.table(heading + " · merges", ["Node", "Left", "Right", "Height", "Leaves"], joins)
    if np.ptp(dis) > 0 and np.ptp(hierarchy.cophenet(z)) > 0:
        coefficient, _ = hierarchy.cophenet(z, dis)
        a.note(f"{heading}: cophenetic correlation {coefficient:.5g}.")
    return order, group, series(heading, "rowTree" if axis == "rows" else "colTree", *np.asarray(lines).T)


@method(
    "cluster_map",
    "Hierarchical clustering",
    PLOTS,
    "categories",
    LABEL
    + " The first column holds distinct row names. Use at least two measurements. Set cluster counts to zero for an uncut tree.",
    ["clusterAxis", "matrixScale", "distanceMetric", "linkageMethod", "leafOrder", "cutRows", "cutCols"],
    3,
    151,
)
def cluster_map(a):
    rows, *values = a.complete(text=[0], minimum=2)
    require(len(rows) <= 200 and len(set(rows)) == len(rows), "Use up to 200 distinct row names.")
    cols = np.asarray(a.names[1:])
    x = scaled(a, np.stack(values, axis=1))
    ri, rg, rt = cluster_tree(a, x, rows, "rows", a.int("cutRows", 0, 0, 200))
    ci, cg, ct = cluster_tree(a, x.T, cols, "columns", a.int("cutCols", 0, 0, 150))
    v = x[np.ix_(ri, ci)]
    yy, xx = np.indices(v.shape)
    tile = series("Value", "treeGrid", xx.ravel(), yy.ravel(), v.ravel(), rg[yy].ravel(), cg[xx].ravel())
    a.table("Ordered matrix", [a.names[0], *cols[ci]], [[key, *row] for key, row in zip(rows[ri], v)])
    a.plot(
        "Hierarchical clustering",
        "",
        "",
        [tile, *[r for r in (rt, ct) if r]],
        categories=cols[ci],
        rowLabels=rows[ri],
        legend=False,
    )
    for tree, labels, groups in [(rt, rows[ri], rg), (ct, cols[ci], cg)]:
        if tree:
            a.plot(
                tree["name"] + " · dendrogram",
                "Linkage distance",
                "",
                [tree, series("Groups", "leafColor", np.arange(len(labels)), groups)],
                categories=labels,
                legend=False,
            )
    a.note(
        "Leaf IDs refer to one-based positions before clustering, after excluding incomplete rows. Each merge combines its left and right node IDs. Height is the selected linkage distance."
    )
    a.note(
        "Clustering uses "
        + a.opt("distanceMetric", "euclidean")
        + " distances and "
        + a.opt("linkageMethod", "average")
        + " linkage. A cut into a specified number of clusters is descriptive."
    )


@method(
    "distance_map",
    "Distance matrix",
    PLOTS,
    "categories",
    LABEL + " Distances compare rows across the selected numeric columns.",
    ["matrixScale", "distanceMetric"],
    3,
    151,
)
def distance_map(a):
    labels, *values = a.complete(text=[0], minimum=2)
    require(len(labels) <= 180 and len(set(labels)) == len(labels), "Use up to 180 distinct row names.")
    x = scaled(a, np.stack(values, axis=1))
    dis = squareform(distances(x, a))
    yy, xx = np.indices(dis.shape)
    a.table("Distances", [a.names[0], *labels], [[name, *r] for name, r in zip(labels, dis)])
    a.plot(
        "Pairwise distances",
        "",
        "",
        [series("Distance", "distanceGrid", xx.ravel(), yy.ravel(), dis.ravel())],
        categories=labels,
        rowLabels=labels,
        legend=False,
    )


@method(
    "dot_matrix",
    "Dot matrix",
    PLOTS,
    "dotmatrix",
    "Column category, row category, color value and nonnegative size. One row per category pair. Missing combinations remain empty.",
    ["matrixOrder"],
    4,
    4,
)
def dot_matrix(a):
    x, y, v, w = a.complete(text=[0, 1])
    require(np.min(w) >= 0 and w.sum() > 0, "Dot sizes must be nonnegative and include a positive value.")
    cols = list(dict.fromkeys(x))
    rows = list(dict.fromkeys(y))
    require(len(rows) <= 150 and len(cols) <= 150, "Limit each axis to 150 categories.")
    require(len(set(zip(x, y))) == len(x), "Use one row per combination of categories.")
    mode = a.opt("matrixOrder", "source")
    if mode != "source":

        def key(labels, k):
            mask = labels == k
            return -w[mask].sum() if mode == "size" else -v[mask].mean()

        cols.sort(key=lambda k: key(x, k))
        rows.sort(key=lambda k: key(y, k))
    col_ids = {n: i for i, n in enumerate(cols)}
    row_ids = {n: i for i, n in enumerate(rows)}
    a.plot(
        "Dot matrix",
        a.names[0],
        a.names[1],
        [
            series(
                a.names[2],
                "dotGrid",
                [col_ids[k] for k in x],
                [row_ids[k] for k in y],
                v,
                w,
                labels=[a.names[3]] * len(v),
            )
        ],
        categories=cols,
        rowLabels=rows,
        legend=False,
    )
    a.note(
        "Symbol area is proportional to "
        + a.names[3]
        + ". Color encodes "
        + a.names[2]
        + ". Zero amounts have no symbol."
    )


@method(
    "correlogram",
    "Correlogram",
    PLOTS,
    "groups",
    "Numeric columns with one row per matched observation. Correlations use pairwise complete observations.",
    ["correlation", "adjust", "confidence"],
    2,
    30,
)
def correlogram(a):
    from summary import correlation

    correlation(a)
    a.out["plots"] = [a.out["plots"][-1]]


def group_matrix(a, limit=50000):
    by = a.opt("byLabel", False)
    require(a.k - int(by) >= 2, "Choose at least two numeric columns in addition to the group label.")
    data = a.complete(text=[0] if by else [], minimum=3)
    values = np.stack(data[int(by) :], axis=1)
    group = data[0] if by else np.full(len(values), "Observations")
    names = list(dict.fromkeys(group))
    require(len(names) <= 24, "Use at most 24 groups.")
    require(values.size <= limit, "Select a smaller matrix for the graph.")
    return values, group, names, a.names[int(by) :]


@method(
    "scatter_matrix",
    "Scatterplot matrix",
    PLOTS,
    "multivariate",
    "Up to nine numeric columns. Rows must be matched observations. Optionally add a group column first.",
    ["byLabel", "correlation", "pairBins", "adjust"],
    2,
    10,
)
def scatter_matrix(a):
    v, g, names, labels = group_matrix(a)
    count, k = v.shape
    require(
        k <= 9 and count * k * (k - 1) / 2 <= 48000,
        "Use up to nine variables and 48,000 scatter points across all panels.",
    )
    require(np.all(np.ptp(v, axis=0) > 0), "Remove constant columns from the matrix.")
    bins = a.int("pairBins", 10, 3, 64)
    hist = []
    for i, x in enumerate(v.T):
        counts, edges = np.histogram(x, bins=bins)
        hist.extend([[i, l, h, n] for l, h, n in zip(edges, edges[1:], counts)])
    curves = [series("Distribution", "pairHist", *np.array(hist).T, paint=0)]
    mode = a.opt("correlation", "pearson")
    assoc = {"pearson": stats.pearsonr, "spearman": stats.spearmanr, "kendall": stats.kendalltau}[mode]
    r = []
    for i, j in combinations(range(k), 2):
        test = assoc(v[:, i], v[:, j])
        r.append([i, j, test.statistic, test.pvalue])
    adjusted = adjust([row[3] for row in r], a.opt("adjust", "holm"))
    details = []
    for i, (row, q) in enumerate(zip(r, adjusted)):
        l, h, coef, p = row
        details.append([labels[l], labels[h], count, coef, p, q])
        row.append(q)
    curves.append(series(mode, "pairR", *np.array(r).T))
    a.table("Associations", ["X", "Y", "N", mode.title(), "p", a.opt("adjust", "holm") + " p"], details)
    for j, key in enumerate(names):
        data = v[g == key]
        item = np.concatenate(
            [
                np.column_stack([np.full(len(data), i), np.full(len(data), l), data[:, i], data[:, l]])
                for i, l in combinations(range(k), 2)
            ]
        )
        curves.append(series(key, "pairPoint", *item.T, paint=j))
    a.plot("Pairwise observations", "", "", curves, categories=labels)
    a.note(
        "Diagonal histograms and upper-triangle coefficients use all complete rows pooled across groups. Pair tests are two-sided and adjusted together."
    )


@method(
    "parallel_plot",
    "Parallel coordinates",
    PLOTS,
    "multivariate",
    "Numeric variables in columns. One profile per complete row. Optionally group by the first column.",
    ["byLabel", "profileRange"],
    2,
    25,
)
def parallel_plot(a):
    v, g, names, labels = group_matrix(a)
    require(len(labels) <= 24 and len(v) <= 1200, "Choose up to 24 variables and 1,200 profiles.")
    lo, hi = v.min(axis=0), v.max(axis=0)
    if a.opt("profileRange", "local") == "shared":
        lo[:] = lo.min()
        hi[:] = hi.max()
    require(np.all(hi > lo), "Remove constant columns or use a common range.")
    a.table("Axis limits", ["Variable", "Low", "High"], zip(labels, lo, hi))
    curves = [series("Scale", "profileLimits", np.arange(len(lo)), lo, hi)]
    for i, name in enumerate(names):
        values = v[g == name]
        rows, cols = np.indices(values.shape)
        curves.append(series(name, "profileLine", cols.ravel(), values.ravel(), rows.ravel(), paint=i))
    a.plot("Profiles", "", "", curves, categories=labels)
    a.note("Each observation connects its measured values across axes. Limits are listed in the axis table.")


@method(
    "biplot",
    "PCA biplot",
    PLOTS,
    "multivariate",
    "Numeric measurements for each observation. Optionally group points by the first column. Arrows display variable directions.",
    ["byLabel", "standardize", "pcHorizontal", "pcVertical", "biplotScale", "arrowLength", "namePoints"],
    2,
    81,
)
def biplot(a):
    v, g, names, labels = group_matrix(a, 800000)
    require(len(v) <= 49000 and len(labels) <= 80, "Use up to 49,000 observations and 80 variables.")
    x, y = components(a, v.shape)
    means = v.mean(axis=0)
    sd = v.std(axis=0, ddof=1)
    require(np.all(sd > 0), "Remove constant columns before PCA.")
    z = (v - means) / (sd if a.opt("standardize", True) else 1)
    u, d, vt = np.linalg.svd(z, full_matrices=False)
    a.table(
        "Center and scale",
        ["Variable", "Mean", "Scale"],
        zip(labels, means, sd if a.opt("standardize", True) else np.ones(len(sd))),
    )
    draw_biplot(a, u, d, vt, x, y, labels, g, names)


def components(a, shape):
    n = min(shape)
    x = a.int("pcHorizontal", 1, 1, n) - 1
    y = a.int("pcVertical", 2, 1, n) - 1
    require(x != y, "Choose two different components.")
    return x, y


def draw_biplot(a, u, d, vt, x, y, labels, g=None, names=None):
    share = d * d / np.sum(d * d)
    alpha = {"scores": 1, "balanced": 0.5, "variables": 0}[a.opt("biplotScale", "scores")]
    values = d[[x, y]]
    if values.min() <= d[0] * max(u.shape[0], vt.shape[1]) * np.finfo(float).eps:
        if a.key == "biplot":
            raise ValueError(
                "Both biplot axes need nonzero variance. Select other components or remove redundant variables."
            )
        a.note("A biplot requires two components with nonzero variance.")
        return
    left = u[:, [x, y]] * values**alpha
    right = vt[[x, y]].T * values ** (1 - alpha)
    factor = 0.81 * np.max(np.abs(left)) / np.max(np.abs(right)) * a.number("arrowLength", 1, 0.05, 10)
    if g is None:
        g = np.full(len(left), "Observations")
        names = ["Observations"]
    input_rows = np.asarray([i + 1 for i, r in enumerate(a.rows) if all(not missing(z) for z in r)])
    curves = []
    show = a.opt("namePoints", False)
    require(not show or len(left) <= 400, "Limit point labels to 400 observations.")
    for i, name in enumerate(names):
        mask = g == name
        extra = dict(labels=[str(j) for j in input_rows[mask]]) if show else {}
        curves.append(series(name, "points", *left[mask].T, paint=i, **extra))
    arrows = right * factor
    curves.append(
        series(
            "Variables",
            "vectors",
            np.zeros(len(labels)),
            np.zeros(len(labels)),
            *arrows.T,
            paint=max(1, len(names)),
            labels=labels,
        )
    )
    tags = [f"PC{i + 1} ({share[i] * 100:.1f}%)" for i in (x, y)]
    a.table("Biplot observations", ["Input row", "Group", *tags], zip(input_rows, g, *left.T))
    a.table(
        "Biplot variables",
        ["Variable", *tags, "Display multiplier"],
        [[k, *row, factor] for k, row in zip(labels, right)],
    )
    a.plot(
        "Principal component biplot",
        *tags,
        curves,
        equal=True,
        rules=[["x", 0, ""], ["y", 0, ""]],
        legend=len(names) > 1,
    )
    a.note(
        f"Biplot row coordinates use U times singular values to power {alpha:g}. Variable coordinates use V times singular values to power {1 - alpha:g}. A common factor {factor:.6g} scales the displayed arrows. Component signs are arbitrary."
    )
