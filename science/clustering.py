"""Exploratory partitions with row provenance, diagnostics and editable projections."""

import numpy as np
from scipy.spatial import ConvexHull
from scipy.spatial.distance import cdist, squareform, pdist
from core import METHODS, method, require, series, missing
from multiview import scaled, distances, cluster_tree


CLUSTER = "Cluster observations"
DATA = ["firstAsName", "matrixScale"]
PROJECTION = ["mapBasis", "mapX", "mapY", "drawHulls", "namePoints"]
COUNT = ["chooseK", "clusterK", "minK", "maxK"]
INIT = ["starts", "maxPasses", "seed"]
HELP = "Use one row per observation and at least two numeric features. The first column can supply row labels."
KEYWORDS = {
    "kmeans": "k-means Lloyd Forgy Hartigan Wong MacQueen elbow silhouette partition variance clustering",
    "kmedoids": "K-medoids partitioning around medoids PAM Manhattan cosine distance representative rows",
    "hierarchical": "hierarchical agglomerative Ward average single complete dendrogram cluster cut Silhouette",
    "gaussian_mixture": "Gaussian mixture model GMM expectation maximization clustering BIC AIC posterior probability",
    "density_clusters": "density based DBSCAN HDBSCAN OPTICS noise outliers epsilon reachability",
}


def register(c, a, select, number, check, vector):
    c.update(
        firstAsName=check("First column labels rows"),
        mapBasis=select(
            "Display coordinates",
            "pca=Principal components|features=Original features|scaled=Processed features",
        ),
        mapX=number("Horizontal dimension", 1, 1, 80, 1),
        mapY=number("Vertical dimension", 2, 1, 80, 1),
        drawHulls=check("Outline each cluster", True),
        clusterK=number("Clusters", 3, 2, 24, 1),
        chooseK=select(
            "Cluster count",
            "fixed=Use a fixed K|compare=Compare counts · keep K|silhouette=Choose by silhouette|bic=Choose by BIC",
        ),
        minK=number("Smallest K", 2, 2, 24, 1),
        maxK=number("Largest K", 6, 2, 24, 1),
        centerRule=select(
            "Update centers",
            "lloyd=Lloyd · batch|hartigan=Hartigan–Wong · transfers|macqueen=MacQueen · sequential",
        ),
        centerInit=select("Initialization", "plus=K-means++|random=Random observations"),
        starts=number("Independent starts", 8, 1, 50, 1),
        maxPasses=number("Maximum iterations", 100, 1, 1000, 1),
        gmmCovariance=select("Covariance", "full=Full|tied=Shared|diag=Diagonal|spherical=Spherical"),
        gmmRegularization=number("Covariance regularization", 1e-6, 1e-12, 1e3),
        densityRule=select("Algorithm", "dbscan=DBSCAN|hdbscan=HDBSCAN|optics=OPTICS"),
        densityRadius=number("Neighborhood radius ε", 0.75, 1e-12, 1e12),
        densityMinimum=number("Neighbors including self", 5, 2, 500, 1),
        densitySize=number("Minimum cluster size", 6, 2, 500, 1),
        densityXi=number("Minimum steepness ξ", 0.05, 0.001, 0.999),
    )
    a.update(KEYWORDS)
    for k in ("kmeans", "kmedoids"):
        METHODS[k]["choices"] = {"chooseK": ["fixed", "compare", "silhouette"]}


def sample(name, rng):
    if name not in KEYWORDS:
        return None
    centers = np.array([[12, 21, 5, 0.6], [22, 14, 9, 0.72], [18, 29, 12, 0.45]])
    x = np.vstack([rng.normal(c, [1.7, 1.8, 0.85, 0.042], size=(n, 4)) for c, n in zip(centers, [20, 24, 18])])
    if name == "density_clusters":
        x = np.vstack([x, [[10, 12, 16, 0.3], [29, 34, 10, 0.89]]])
    rng.shuffle(x)
    return ["Area", "Intensity", "Length", "Roundness"], x.round(5).tolist()


def observations(a, limit, minimum=4, scale=True):
    label = a.opt("firstAsName", False)
    require(a.k >= 2 + int(label), "Choose at least two features in addition to the row label.")
    require(a.n <= limit, f"Use up to {limit:,} rows for this method.")
    cols = a.complete(text=[0] if label else [], minimum=minimum)
    rows = np.array([i + 1 for i, r in enumerate(a.rows) if not any(missing(z) for z in r)])
    names = cols.pop(0) if label else np.asarray([str(j) for j in rows])
    features = a.names[int(label) :]
    raw = np.column_stack(cols)
    require(np.max(np.abs(raw)) < 1e50, "Rescale very large features before fitting.")
    x = scaled(a, raw) if scale else raw.copy()
    require(
        np.isfinite(x).all() and np.any(np.ptp(x, axis=0) > 0), "At least one feature must vary between rows."
    )
    return rows, names, features, raw, x


def distance_matrix(x, a, euclidean=False):
    d = squareform(pdist(x) if euclidean else distances(x, a))
    require(np.isfinite(d).all(), "Check the distance measure and scaling.")
    np.maximum(d, 0, out=d)
    return d


def widths(d, labels):
    """Silhouette widths from distances on the actual clustering features."""
    vals = np.full(len(labels), np.nan)
    valid = np.flatnonzero(labels >= 0)
    classes, group, sizes = np.unique(labels[valid], return_inverse=True, return_counts=True)
    if not 1 < len(classes) < len(valid):
        return vals
    mat = d[np.ix_(valid, valid)]
    means = np.column_stack([mat[:, group == j].mean(axis=1) for j in range(len(classes))])
    own = (np.arange(len(valid)), group)
    size = sizes[group]
    local = means[own] * size / np.maximum(size - 1, 1)
    means[own] = np.inf
    other = means.min(axis=1)
    scale = np.maximum(other, local)
    vals[valid] = np.divide(other - local, scale, out=np.zeros(len(group)), where=(size > 1) & (scale > 0))
    return vals


def quality(x, d, labels):
    sil = widths(d, labels)
    good = labels >= 0
    classes, code, size = np.unique(labels[good], return_inverse=True, return_counts=True)
    v = x[good]
    if not len(classes):
        return [None] * 5, sil
    means = np.array([v[code == k].mean(axis=0) for k in range(len(classes))])
    distances = np.linalg.norm(v - means[code], axis=1)
    sse = distances @ distances
    sst = ((v - v.mean(axis=0)) ** 2).sum()
    ch = db = None
    if len(v) > len(classes) > 1:
        if sse > 0:
            ch = (sst - sse) / (len(classes) - 1) / (sse / (len(v) - len(classes)))
        within = np.array([distances[code == k].mean() for k in range(len(classes))])
        sep = cdist(means, means)
        np.fill_diagonal(sep, np.inf)
        if sep.min() > 0:
            db = np.mean(((within[:, None] + within[None, :]) / sep).max(axis=1))
    return [
        sse,
        1 - sse / sst if sst > 0 else None,
        float(np.nanmean(sil)) if np.isfinite(sil).any() else None,
        ch,
        db,
    ], sil


METRICS = ["Within SS", "Between / total SS", "Mean silhouette", "Calinski–Harabasz", "Davies–Bouldin"]


def count_range(a, x, cap=24):
    mode = a.opt("chooseK", "fixed")
    bound = min(len(np.unique(x, axis=0)), len(x) - 1, cap)
    require(bound >= 2, "Use at least two distinct observations.")
    k = a.int("clusterK", 3, 2, 24)
    if mode == "fixed":
        require(k <= bound, f"Choose at most {bound} clusters for this set of features.")
        return [k]
    low = a.int("minK", 2, 2, 24)
    high = a.int("maxK", 6, 2, 24)
    require(low < high <= bound, f"Compare at least two cluster counts, through at most {bound}.")
    require(mode != "compare" or low <= k <= high, "Keep a K within the comparison range.")
    return list(range(low, high + 1))


def choose(a, candidates):
    mode = a.opt("chooseK", "fixed")
    if mode in ("fixed", "compare"):
        return a.int("clusterK", 3, 2, 24)
    if mode == "bic":
        chosen = min(candidates, key=lambda k: candidates[k]["bic"])
    else:
        valid = [k for k in candidates if candidates[k]["quality"][2] is not None]
        require(valid, "Silhouette is undefined for every candidate. Check for duplicate rows.")
        chosen = max(valid, key=lambda k: candidates[k]["quality"][2])
    a.note(
        f"Selected {chosen} groups by "
        + ("minimum BIC" if mode == "bic" else "maximum mean silhouette")
        + " over the requested range. Selection is exploratory and uses the same rows as the fit."
    )
    return chosen


def display_coordinates(a, features, raw, x):
    mode = a.opt("mapBasis", "pca")
    components = mode == "pca"
    dim = min(x.shape) if components else len(features)
    i = a.int("mapX", 1, 1, dim) - 1
    j = a.int("mapY", 2, 1, dim) - 1
    require(i != j, "Choose different horizontal and vertical dimensions.")
    if components:
        u, d, v = np.linalg.svd(x - x.mean(axis=0), full_matrices=False)
        score = u * d
        percent = 100 * d * d / (d @ d)
        labels = [f"PC{k + 1} ({p:.1f}%)" for k, p in enumerate(percent)]
        a.table(
            "Projection loadings",
            ["Feature", labels[i], labels[j]],
            [[f, *pair] for f, pair in zip(features, v[[i, j]].T)],
        )
        a.note(
            "Principal components are display coordinates. Clusters are computed on all selected features. Distances and outlines in the projection can be misleading."
        )
    else:
        score = raw if mode == "features" else x
        labels = features
    return score[:, [i, j]], labels[i], labels[j]


def cluster_plot(a, projection, names, labels, x, y, title):
    require(not a.opt("namePoints", False) or len(names) <= 400, "Limit point labels to 400 observations.")
    lines = []
    points = []
    for paint, k in enumerate(sorted(set(labels), key=lambda j: (j < 0, j))):
        idx = labels == k
        name = "Noise" if k < 0 else "Group " + str(int(k) + 1)
        coords = projection[idx]
        if a.opt("drawHulls", True) and k >= 0 and len(coords) >= 3:
            from scipy.spatial import QhullError

            try:
                if np.linalg.matrix_rank(coords - coords[0]) == 2:
                    edge = ConvexHull(coords).vertices
                    path = coords[np.r_[edge, edge[0]]]
                    lines.append(series(name, "line", *path.T, paint=paint, continueSeries=True))
            except QhullError:
                a.note("One or more outlines were unavailable for nearly collinear points.")
        extra = {"labels": names[idx].tolist()} if a.opt("namePoints", False) else {}
        points.append(series(name, "points", *coords.T, paint=paint, **extra))
    a.plot(title, x, y, lines + points, legend=len(points) <= 10)
    if len(points) > 10:
        a.note("The legend is hidden for more than ten groups. See the membership table for group IDs.")


def report(a, data, d, labels, extra=None):
    rows, names, features, raw, x = data
    fit, sil = quality(x, d, labels)
    classes = sorted(set(labels), key=lambda j: (j < 0, j))
    require(len(classes) <= 48, "More than 48 groups were found. Adjust the settings or narrow the sample.")
    projection, xname, yname = display_coordinates(a, features, raw, x)
    extra = extra or {}
    groups = [int(k) + 1 if k >= 0 else "Noise" for k in labels]
    a.table(
        "Membership",
        ["Input row", "Observation", "Cluster", "Silhouette", xname, yname, *extra],
        [
            [i, name, g, w, *p, *[v[j] for v in extra.values()]]
            for j, (i, name, g, w, p) in enumerate(zip(rows, names, groups, sil, projection))
        ],
    )
    a.table(
        "Original measurements by group",
        ["Input row", "Cluster", "Observation", *features],
        [[i, k, name, *v] for i, k, name, v in zip(rows, groups, names, raw)],
    )
    a.highlight(
        ("Clusters", sum(k >= 0 for k in classes)),
        ("Assigned", int(sum(labels >= 0))),
        ("Noise", int(sum(labels < 0))) if np.any(labels < 0) else ("Within SS", fit[0]),
        ("Mean silhouette", fit[2]),
    )
    a.table(
        "Cluster quality",
        ["Groups", "Assigned", "Noise", *METRICS],
        [[sum(k >= 0 for k in classes), sum(labels >= 0), sum(labels < 0), *fit]],
    )
    a.table(
        "Original feature means",
        ["Cluster", "Size", "Mean silhouette", *features],
        [
            [
                k + 1 if k >= 0 else "Noise",
                sum(labels == k),
                np.nanmean(sil[labels == k]) if np.isfinite(sil[labels == k]).any() else None,
                *raw[labels == k].mean(axis=0),
            ]
            for k in classes
        ],
    )
    cluster_plot(a, projection, names, labels, xname, yname, a.meta["title"])
    colors = []
    profile = []
    heat = []
    ordered = []
    idx = 0
    for i, k in enumerate(classes):
        name = "Noise" if k < 0 else "Group " + str(k + 1)
        s = sil[labels == k]
        s = np.sort(s[np.isfinite(s)])
        if len(s):
            y = idx + np.arange(len(s))
            ordered.append(series(name, "segments", np.zeros(len(s)), y, s, y, paint=i))
            idx += len(s) + max(1, len(x) // 50)
        vals = x[labels == k].mean(axis=0)
        colors.append(name)
        heat.append(vals)
        profile.append(series(name, "linepoints", np.arange(len(vals)), vals, paint=i))
    if ordered:
        a.plot(
            "Silhouette by cluster",
            "Silhouette width",
            "Rank within clusters",
            ordered,
            bounds=[min(-0.05, float(np.nanmin(sil))), 1, -1, max(idx, 2)],
            legend=len(colors) <= 10,
        )
    yy, xx = np.indices(np.shape(heat))
    a.plot(
        "Mean feature profiles",
        "",
        "",
        [series("Feature", "heat", xx.ravel(), yy.ravel(), np.ravel(heat))],
        categories=features,
        rowLabels=colors,
        legend=False,
    )
    if len(features) <= 32:
        a.plot(
            "Feature profiles",
            "",
            "Mean processed value",
            profile,
            categories=features,
            legend=len(colors) <= 10,
        )
    a.note(
        "Cluster labels are arbitrary. Silhouettes use the clustering distance, with zero for singletons. Sums of squares, Calinski–Harabasz and Davies–Bouldin use Euclidean distances in processed feature space. Noise is excluded from all quality metrics."
    )


def comparisons(a, ks, items, chosen, rows, names, extras=None):
    extras = extras or {}
    a.table(
        "Compared partitions",
        ["K", "Kept", *METRICS, *extras],
        [
            [k, "Yes" if k == chosen else "", *items[k]["quality"], *[items[k][key] for key in extras.values()]]
            for k in ks
        ],
    )
    if len(ks) < 2:
        return
    a.table(
        "Membership by count",
        ["Input row", "Observation", *[f"K = {k}" for k in ks]],
        [
            [r, name, *[int(items[k]["labels"][j]) + 1 for k in ks]]
            for j, (r, name) in enumerate(zip(rows, names))
        ],
    )
    for label, metric in [
        ("Within SS", 0),
        ("Mean silhouette", 2),
        ("BIC", "bic"),
        ("AIC", "aic"),
        ("Medoid cost", "cost"),
    ]:
        if isinstance(metric, str) and metric not in items[chosen]:
            continue
        values = [items[k][metric] if isinstance(metric, str) else items[k]["quality"][metric] for k in ks]
        if any(v is None or not np.isfinite(v) for v in values):
            continue
        a.plot(
            "Compare counts · " + label,
            "Clusters",
            label,
            [
                series(label, "linepoints", ks, values),
                series("Kept", "points", [chosen], [values[ks.index(chosen)]], paint=1),
            ],
            legend=False,
        )


def init_centers(x, k, rng, rule):
    j = rng.integers(len(x))
    seeds = [x[j]]
    dis = np.full(len(x), np.inf)
    for _ in range(k - 1):
        dis = np.minimum(dis, np.sum((x - seeds[-1]) ** 2, axis=1))
        if rule == "plus":
            prob = dis / dis.sum()
            j = rng.choice(len(x), p=prob)
        else:
            j = rng.choice(np.flatnonzero(dis > 0))
        seeds.append(x[j])
    return np.stack(seeds)


def kfit(x, centers, rule, maximum):
    """Batch reassignment, sequential relocation, or variance-reducing transfers."""
    k = len(centers)
    dist = cdist(x, centers, "sqeuclidean")
    labels = dist.argmin(axis=1)
    count = np.bincount(labels, minlength=k)
    centers = np.asarray([x[labels == j].mean(axis=0) for j in range(k)])
    candidates = dist.argsort(axis=1)[:, 1]
    converged = False

    def move(i, old, new):
        point = x[i]
        count[old] -= 1
        centers[old] -= (point - centers[old]) / count[old]
        count[new] += 1
        centers[new] += (point - centers[new]) / count[new]
        labels[i] = new
        candidates[i] = old

    for step in range(1, maximum + 1):
        if rule == "lloyd":
            dist = cdist(x, centers, "sqeuclidean")
            updated = dist.argmin(axis=1)
            totals = np.bincount(updated, minlength=k)
            for empty in np.flatnonzero(totals == 0):
                far = np.where(totals[updated] > 1, dist[np.arange(len(x)), updated], -np.inf).argmax()
                totals[updated[far]] -= 1
                totals[empty] = 1
                updated[far] = empty
            if np.array_equal(updated, labels):
                converged = True
                break
            labels = updated
            centers = np.asarray([x[labels == j].mean(axis=0) for j in range(k)])
            continue
        moved = False
        for i, point in enumerate(x):
            old = labels[i]
            if count[old] == 1:
                continue
            costs = np.sum((point - centers) ** 2, axis=1)
            keep = costs[old]
            if rule == "hartigan":
                costs *= count / (count + 1)
                keep *= count[old] / (count[old] - 1)
            costs[old] = np.inf
            new = costs.argmin()
            candidates[i] = new
            if costs[new] < keep * (1 - 1e-13):
                move(i, old, new)
                moved = True
        if not moved:
            converged = True
            break
        if rule == "hartigan":
            # Between full optimal-transfer sweeps, test only the stored alternative.
            for _ in range(8):
                quick = False
                for i, point in enumerate(x):
                    old = labels[i]
                    new = candidates[i]
                    if old == new or count[old] == 1:
                        continue
                    gain = point - centers[old]
                    cost = point - centers[new]
                    if (cost @ cost) * count[new] / (count[new] + 1) < (gain @ gain) * count[old] / (
                        count[old] - 1
                    ) * (1 - 1e-13):
                        move(i, old, new)
                        quick = True
                if not quick:
                    break
    centers = np.array([x[labels == j].mean(axis=0) for j in range(k)])
    return dict(
        labels=labels,
        centers=centers,
        iterations=step,
        converged=converged,
        sse=np.sum((x - centers[labels]) ** 2),
    )


@method(
    "kmeans",
    "K-means clustering",
    CLUSTER,
    "features",
    HELP + " Compare several values of K or supply a fixed count. Select the centers and update rule.",
    [*DATA, *COUNT, "centerRule", "centerInit", *INIT, *PROJECTION],
    2,
    80,
)
def kmeans(a):
    data = observations(a, 3000)
    rows, names, features, raw, x = data
    ks = count_range(a, x)
    starts = a.int("starts", 8, 1, 50)
    maximum = a.int("maxPasses", 100, 1, 1000)
    rule = a.opt("centerRule", "lloyd")
    init = a.opt("centerInit", "plus")
    require(
        len(x) * len(ks) * starts <= (480000 if rule == "lloyd" else 60000),
        "Reduce the starts, number of rows or K range.",
    )
    d = distance_matrix(x, a, True)
    items = {}
    trials = []
    for k in ks:
        rng = np.random.default_rng([a.seed, k])
        fits = [kfit(x, init_centers(x, k, rng, init), rule, maximum) for _ in range(starts)]
        winner = min(range(starts), key=lambda j: fits[j]["sse"])
        for j, r in enumerate(fits):
            trials.append(
                [
                    k,
                    j + 1,
                    r["sse"],
                    r["iterations"],
                    "Yes" if r["converged"] else "No",
                    "Yes" if j == winner else "",
                ]
            )
        items[k] = fits[winner]
        items[k]["quality"] = quality(x, d, items[k]["labels"])[0]
    chosen = choose(a, items)
    fit = items[chosen]
    if not all(item["converged"] for item in items.values()):
        a.note("At least one chosen solution did not converge. Raise the iteration limit and check stability.")
    dist = cdist(x, fit["centers"])
    report(a, data, d, fit["labels"], {"Distance to center": dist[np.arange(len(x)), fit["labels"]]})
    a.table("Processed centers", ["Cluster", *features], [[j + 1, *v] for j, v in enumerate(fit["centers"])])
    a.table(
        "Distance to centers",
        ["Input row", "Observation", *[f"Group {j + 1}" for j in range(chosen)]],
        [[i, name, *v] for i, name, v in zip(rows, names, dist)],
    )
    comparisons(a, ks, items, chosen, rows, names, {"Iterations": "iterations"})
    a.table("Independent starts", ["K", "Start", "Within SS", "Iterations", "Converged", "Kept for K"], trials)
    a.note(
        "Squared Euclidean loss. The best start has the smallest within-cluster sum of squares. Each K has a reproducible sequence of random initializations."
    )


def pam(d, k, maximum):
    """Greedy BUILD followed by exact searches over all single medoid swaps."""
    n = len(d)
    picked = [int(d.sum(axis=0).argmin())]
    nearest = d[:, picked[0]]
    for _ in range(k - 1):
        gain = np.maximum(0, nearest[:, None] - d).sum(axis=0)
        gain[picked] = -np.inf
        index = int(gain.argmax())
        require(
            gain[index] > 0, "Too few distinct observations at this distance. Reduce K or change the distance."
        )
        picked.append(index)
        nearest = np.minimum(nearest, d[:, index])
    converged = False

    def assign():
        mat = d[:, picked]
        labels = mat.argmin(axis=1)
        labels[picked] = np.arange(k)
        first = mat[np.arange(n), labels]
        mat[np.arange(n), labels] = np.inf
        return labels, first, mat.min(axis=1)

    for step in range(1, maximum + 1):
        labels, nearest, backup = assign()
        best = nearest.sum()
        swap = None
        for j in range(k):
            fallback = np.where(labels == j, backup, nearest)
            scores = np.minimum(d, fallback[:, None]).sum(axis=0)
            scores[picked] = np.inf
            candidate = scores.argmin()
            if scores[candidate] < best * (1 - 1e-13):
                best = scores[candidate]
                swap = (j, int(candidate))
        if not swap:
            converged = True
            break
        picked[swap[0]] = swap[1]
    labels, nearest, _ = assign()
    return dict(labels=labels, medoids=picked, cost=nearest.sum(), converged=converged, iterations=step)


@method(
    "kmedoids",
    "Partition around medoids",
    CLUSTER,
    "features",
    HELP
    + " Choose representative observations and a dissimilarity measure. Compare medoid costs and silhouette widths.",
    [*DATA, "distanceMetric", *COUNT, "maxPasses", *PROJECTION],
    2,
    80,
)
def medoids(a):
    data = observations(a, 500)
    rows, names, features, raw, x = data
    d = distance_matrix(x, a)
    ks = count_range(a, x, 18)
    maximum = a.int("maxPasses", 100, 1, 1000)
    items = {}
    for k in ks:
        item = pam(d, k, maximum)
        items[k] = dict(**item, quality=quality(x, d, item["labels"])[0])
    chosen = choose(a, items)
    fit = items[chosen]
    idx = fit["medoids"]
    labels = fit["labels"]
    if not all(item["converged"] for item in items.values()):
        a.note("At least one partition reached the iteration limit. More swaps may improve the fit.")
    report(
        a,
        data,
        d,
        labels,
        {"Medoid row": rows[idx][labels], "Distance to medoid": d[np.arange(len(x)), np.asarray(idx)[labels]]},
    )
    a.table(
        "Representative observations",
        ["Cluster", "Input row", "Observation", *features],
        [[j + 1, rows[i], names[i], *raw[i]] for j, i in enumerate(idx)],
    )
    comparisons(a, ks, items, chosen, rows, names, {"Medoid cost": "cost", "Iterations": "iterations"})
    a.note(
        "Greedy BUILD and exhaustive one-swap refinement minimize total dissimilarity to assigned medoids. The distance is "
        + a.opt("distanceMetric", "euclidean")
        + "."
    )


@method(
    "hierarchical",
    "Agglomerative clusters",
    CLUSTER,
    "features",
    HELP
    + " Cut the row dendrogram into K groups, then examine their separation. Use Hierarchical clustering in Graphs to organize both rows and columns.",
    [*DATA, "distanceMetric", "linkageMethod", "leafOrder", "clusterK", *PROJECTION],
    2,
    80,
)
def agglomerative(a):
    data = observations(a, 200)
    rows, names, features, raw, x = data
    k = a.int("clusterK", 3, 2, min(24, len(x) - 1))
    order, groups, tree = cluster_tree(a, x, names, "rows", k)
    labels = np.empty(len(x), int)
    labels[order] = groups - 1
    d = distance_matrix(x, a)
    tree_tables = a.out["tables"]
    a.out["tables"] = []
    report(a, data, d, labels)
    a.plot(
        "Hierarchical tree",
        "Linkage distance",
        "",
        [tree, series("Groups", "leafColor", np.arange(len(x)), groups)],
        categories=names[order],
        legend=False,
    )
    a.out["tables"].extend(tree_tables)
    a.note(
        "Leaf IDs follow complete observations in their original order. The tree uses "
        + a.opt("linkageMethod", "average")
        + " linkage and "
        + a.opt("distanceMetric", "euclidean")
        + " distances."
    )


def sklearn_version(a):
    import sklearn

    a.out["software"]["scikit-learn"] = sklearn.__version__


@method(
    "gaussian_mixture",
    "Gaussian mixtures",
    CLUSTER,
    "features",
    HELP + " Fit soft memberships and compare models using likelihood, AIC or BIC.",
    [*DATA, *COUNT, "gmmCovariance", "gmmRegularization", *INIT, *PROJECTION],
    2,
    41,
)
def mixture(a):
    from sklearn.mixture import GaussianMixture

    sklearn_version(a)
    data = observations(a, 2500)
    rows, names, features, raw, x = data
    ks = count_range(a, x, 18)
    starts = a.int("starts", 8, 1, 50)
    require(len(x) * len(ks) * starts <= 100000, "Reduce starts or narrow the count range.")
    d = distance_matrix(x, a, True)
    items = {}
    mode = a.opt("gmmCovariance", "full")
    for k in ks:
        model = GaussianMixture(
            n_components=k,
            covariance_type=mode,
            n_init=starts,
            max_iter=a.int("maxPasses", 100, 1, 1000),
            reg_covar=a.number("gmmRegularization", 1e-6, 1e-12, 1e3),
            random_state=a.seed,
        )
        labels = model.fit_predict(x)
        items[k] = dict(
            model=model,
            labels=labels,
            quality=quality(x, d, labels)[0],
            bic=model.bic(x),
            aic=model.aic(x),
            ll=model.score(x) * len(x),
            iterations=model.n_iter_,
        )
    chosen = choose(a, items)
    fit = items[chosen]
    model = fit["model"]
    labels = fit["labels"]
    if not all(item["model"].converged_ for item in items.values()):
        a.note("At least one mixture did not converge. Change initialization or increase the iteration limit.")
    from scipy.special import entr

    probabilities = model.predict_proba(x)
    report(
        a,
        data,
        d,
        labels,
        {
            "Maximum probability": probabilities.max(axis=1),
            "Entropy (nats)": entr(probabilities).sum(axis=1),
            "Log density": model.score_samples(x),
        },
    )
    a.table(
        "Posterior probabilities",
        ["Input row", "Observation", *[f"Group {j + 1}" for j in range(chosen)]],
        [[i, name, *v] for i, name, v in zip(rows, names, probabilities)],
    )
    a.table(
        "Fitted means",
        ["Cluster", "Weight", "Hard assignments", *features],
        [[j + 1, w, sum(labels == j), *row] for j, (w, row) in enumerate(zip(model.weights_, model.means_))],
    )
    cov = model.covariances_
    if mode == "tied":
        cov = [cov]
    if mode == "diag":
        cov = [np.diag(v) for v in cov]
    if mode == "spherical":
        cov = [np.eye(len(features)) * v for v in cov]
    a.table(
        "Covariance matrices",
        ["Cluster", "Feature", *features],
        [
            [j + 1 if mode != "tied" else "Shared", features[i], *row]
            for j, matrix in enumerate(cov)
            for i, row in enumerate(matrix)
        ],
    )
    comparisons(
        a,
        ks,
        items,
        chosen,
        rows,
        names,
        {"Log likelihood": "ll", "AIC": "aic", "BIC": "bic", "Iterations": "iterations"},
    )
    if len(set(labels)) != chosen:
        a.note(
            "Some components have no hard assignments. Their fitted weights are included in the means table."
        )
    if any((labels == j).sum() <= len(features) for j in range(chosen)) and mode == "full":
        a.note(
            "One or more groups have few observations relative to dimension. Consider shared or diagonal covariance."
        )
    a.note(
        "Mixture weights, means and covariances use processed features and soft assignments. Display groups use maximum posterior probability. Information criteria are comparable only on the same observations and feature scale."
    )


@method(
    "density_clusters",
    "Density-based clustering",
    CLUSTER,
    "features",
    HELP + " Find dense groups without choosing their count. Points outside groups are retained as noise.",
    [
        *DATA,
        "distanceMetric",
        "densityRule",
        "densityMinimum",
        "densityRadius",
        "densitySize",
        "densityXi",
        *PROJECTION,
    ],
    2,
    80,
)
def density(a):
    from sklearn.cluster import DBSCAN, HDBSCAN, OPTICS

    sklearn_version(a)
    data = observations(a, 2000)
    rows, names, features, raw, x = data
    d = distance_matrix(x, a)
    k = a.int("densityMinimum", 5, 2, min(500, len(x)))
    rule = a.opt("densityRule", "dbscan")
    kwargs = dict(metric="precomputed", min_samples=k, n_jobs=1)
    if rule == "dbscan":
        model = DBSCAN(eps=a.number("densityRadius", 0.75, 1e-12, 1e12), **kwargs)
    else:
        size = a.int("densitySize", 6, 2, min(500, len(x)))
        if rule == "hdbscan":
            model = HDBSCAN(min_cluster_size=size, copy=True, **kwargs)
        else:
            model = OPTICS(min_cluster_size=size, xi=a.number("densityXi", 0.05, 0.001, 0.999), **kwargs)
    labels = model.fit_predict(d.copy())
    nearest = np.partition(d, k - 1, axis=1)[:, k - 1]
    extra = {"Neighborhood distance": nearest}
    if rule == "dbscan":
        extra["Core"] = np.where(np.isin(np.arange(len(x)), model.core_sample_indices_), "Yes", "No")
    if rule == "hdbscan":
        extra["Membership strength"] = model.probabilities_
    if rule == "optics":
        extra["Reachability"] = model.reachability_
        extra["Order"] = model.ordering_.argsort() + 1
    report(a, data, d, labels, extra)
    a.plot(
        "Neighborhood distances",
        "Rank",
        "Distance to neighbor " + str(k),
        [series("Distance", "line", np.arange(1, len(x) + 1), np.sort(nearest))]
        + ([series("Radius", "dash", [1, len(x)], [model.eps, model.eps])] if rule == "dbscan" else []),
    )
    if rule == "optics":
        ordered = model.reachability_[model.ordering_]
        ix = np.flatnonzero(np.isfinite(ordered))
        if len(ix):
            a.plot(
                "Reachability",
                "OPTICS order",
                "Reachability",
                [series("Reachability", "points", ix + 1, ordered[ix])],
                legend=False,
            )
    if len(set(labels[labels >= 0])) < 2:
        a.note(
            "Fewer than two clusters were found. Review the neighborhood distances, scaling and density threshold."
        )
    a.note(
        rule.upper()
        + " counts a point as its own neighbor. Unassigned observations remain in the membership table. Infinite reachability at an OPTICS starting point is left blank."
    )
