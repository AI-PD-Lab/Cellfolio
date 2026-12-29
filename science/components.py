"""Multivariate projection, factorization and neighborhood diagnostics."""

import warnings
import numpy as np
from scipy import stats, sparse
from scipy.spatial.distance import squareform, pdist, cdist
from core import method, require, series, missing
from multiview import scaled
from clustering import distance_matrix, sklearn_version


DIM = "Dimension reduction"
INPUT = ["projectionKeys", "matrixScale"]
DIST = INPUT + ["distanceInput", "distanceMetric"]
DIMENSIONS = ["embeddingDims", "namePoints"]
SCORES = ["latentCount", "pcHorizontal", "pcVertical", "namePoints"]
HELP = "One observation per row, at least two features. Name or group columns affect the display only. "
EMBED = "The graph shows nearby observations together. Distances between islands do not estimate biological differences."
KEYWORDS = {
    "parallel_analysis": "Horn parallel analysis PCA component eigenvalues scree random permutation Kaiser",
    "factor_analysis": "exploratory factor analysis EFA varimax quartimax maximum likelihood latent",
    "ica": "independent components FastICA unmixing kurtosis blind source separation",
    "nmf": "nonnegative matrix factorization NMF additive components signatures parts",
    "pcoa": "principal coordinates classical multidimensional scaling PCoA Lingoes metric eigenvalues",
    "mds": "metric nonmetric multidimensional scaling MDS Shepard stress SMACOF",
    "tsne": "t-SNE tSNE t distributed stochastic neighbor embedding local structure perplexity",
    "umap": "UMAP uniform manifold approximation projection fuzzy graph neighbors dimensionality",
    "isomap": "Isomap geodesic distance nonlinear manifold learning",
    "diffusion": "diffusion map eigenvectors local kernel graph random walk",
    "kernel_pca": "kernel principal components RBF polynomial nonlinear KPCA",
}


def register(c, a, select, number, check, vector):
    c.update(
        colorFeature=number("Map color to feature", 0, 0, 200, 1),
        projectionKeys=select(
            "Label columns",
            "features=All columns are features|name=Row names first|group=Groups first|both=Names then groups",
        ),
        distanceInput=select("Input", "features=Feature measurements|matrix=Square distance matrix"),
        embeddingDims=select("Coordinates", "2=Two dimensions|3=Three dimensions"),
        latentCount=number("Components to retain", 2, 2, 40, 1),
        nullRuns=number("Permuted data sets", 200, 20, 2000, 1),
        nullLevel=number("Null percentile", 95, 50, 99.99),
        rotateFactors=select("Rotation", "varimax=Varimax|quartimax=Quartimax|none=Unrotated"),
        independentRule=select("Contrast", "logcosh=Log cosh|exp=Exponential|cube=Cubic"),
        nonnegativeScale=select("Nonnegative scale", "raw=As entered|unit=Column range 0–1|log=log₂ (x + 1)"),
        nmfLoss=select("Objective", "frobenius=Squared error|kullback-leibler=Generalized KL divergence"),
        coordinateCorrection=select("Negative eigenvalues", "none=Report|lingoes=Lingoes correction"),
        mdsRule=select("Distance model", "metric=Metric|ordinal=Nonmetric"),
        manifoldNeighbors=number("Neighbors", 12, 3, 200, 1),
        graphEpochs=number("Training epochs", 300, 50, 2000, 1),
        minSpread=number("Minimum distance", 0.1, 0, 20),
        graphSpread=number("Spread", 1, 0.01, 20),
        graphNegatives=number("Negative samples", 5, 1, 25, 1),
        mapPerplexity=number("Perplexity", 12, 1, 1000),
        mapExaggeration=number("Early exaggeration", 12, 1, 100),
        mapSteps=number("Iteration limit", 750, 300, 5000, 1),
        diffusionTime=number("Diffusion time", 1, 1, 50, 1),
        diffusionAlpha=number("Density normalization α", 1, 0, 1),
        kernelType=select("Kernel", "rbf=Radial basis|poly=Polynomial|linear=Linear|cosine=Cosine"),
        kernelGamma=number("Gamma (0 for 1 / features)", 0, 0, 1e6),
        kernelDegree=number("Degree", 3, 2, 10, 1),
    )
    from core import METHODS

    for name in KEYWORDS:
        METHODS[name]["controls"].append("colorFeature")
    a.update(KEYWORDS)


def sample(name, rng):
    if name not in KEYWORDS:
        return None
    if name in ("factor_analysis", "parallel_analysis", "ica", "nmf"):
        n = 100
        x = rng.uniform(1, 5, n)
        y = rng.exponential(2, n) + 0.6
        data = np.column_stack([x, 1.3 * x, 0.7 * x + 0.2 * y, y, 1.5 * y, 0.4 * x + 0.8 * y])
        data = np.maximum(0.01, data + rng.normal(0, 0.28, data.shape))
    else:
        theta = np.linspace(0, 2 * np.pi, 100)
        t = np.repeat(theta, 2)
        r = np.tile([1.0, 2.0], len(theta))
        data = np.column_stack(
            [r * np.cos(t), r * np.sin(t), 0.4 * r * np.sin(2 * t), 0.75 * r * np.cos(2 * t), r]
        )
        data = np.column_stack([data, 0.8 * data[:, 1] + 0.3 * data[:, 2]])
        data += rng.normal(0, 0.08, data.shape)
    return ["Feature " + l for l in "ABCDEF"], data.round(5).tolist()


def data_matrix(a, limit, minimum=5):
    layout = a.opt("projectionKeys", "features")
    ntext = {"features": 0, "name": 1, "group": 1, "both": 2}[layout]
    require(
        a.n <= limit and a.k >= 2 + ntext,
        f"Use up to {limit:,} rows and at least two numerical features besides label columns.",
    )
    values = a.complete(text=range(ntext), minimum=minimum)
    rowid = np.array([i + 1 for i, r in enumerate(a.rows) if not any(missing(z) for z in r)])
    names = values[0] if layout in ("both", "name") else rowid.astype(str)
    groups = values[ntext - 1] if layout in ("both", "group") else np.full(len(rowid), "Observations")
    require(len(np.unique(groups)) <= 32, "Use at most 32 distinct groups.")
    raw = np.column_stack(values[ntext:])
    require(np.max(np.abs(raw)) < 1e25, "Rescale large measurements before fitting.")
    if a.opt("distanceInput", "features") == "matrix":
        x = raw
        require(
            x.shape[0] == x.shape[1]
            and np.allclose(x, x.T, rtol=1e-8, atol=1e-10)
            and np.allclose(x.diagonal(), 0, atol=1e-10)
            and x.min() >= 0,
            "Select a symmetric, nonnegative distance matrix with zeros on the diagonal, in the same row and column order.",
        )
        x = 0.5 * (x + x.T)
        np.fill_diagonal(x, 0.0)
        require(x.max() > 0, "All supplied distances are zero.")
        a.note(
            "Distance rows and columns are matched in the order supplied. Scaling and distance controls do not apply."
        )
    elif a.key == "nmf":
        mode = a.opt("nonnegativeScale", "raw")
        if mode == "unit":
            require(np.ptp(raw, axis=0).min() > 0, "Remove constant columns before range scaling.")
            x = (raw - raw.min(axis=0)) / np.ptp(raw, axis=0)
        else:
            require(raw.min() >= 0, "Choose range scaling or provide only nonnegative data.")
            x = np.log2(1 + raw) if mode == "log" else raw
    else:
        x = scaled(a, raw)
    require(np.any(np.ptp(x, axis=0) > 0), "At least one feature must vary.")
    return rowid, names, groups, a.names[ntext:], x


def coordinates(a, data, score, columns, i=0, j=1, *, spatial=False):
    rowid, names, groups, features, x = data
    require(
        0 <= i < len(columns) and 0 <= j < len(columns) and i != j,
        "Choose two distinct retained components for the display.",
    )
    require(np.isfinite(score).all(), "Non-finite coordinates. Check the scale or choose fewer dimensions.")
    a.table(
        "Coordinates",
        ["Input row", "Observation", "Group", *columns],
        [[r, name, g, *v] for r, name, g, v in zip(rowid, names, groups, score)],
    )
    keys = list(dict.fromkeys(groups))
    marks = []
    xyz = []
    show = a.opt("namePoints", False)
    require(not show or len(x) <= 400, "Limit point labels to 400 observations.")
    for key in keys:
        idx = groups == key
        opts = {"labels": [s[:120] for s in names[idx]]} if show else {}
        marks.append(series(key, "points", score[idx, i], score[idx, j], **opts))
        if score.shape[1] >= 3:
            xyz.append(series(key, "pointXYZ", *score[idx, :3].T, **opts))
    color = a.int("colorFeature", 0, 0, 200)
    if color and a.opt("distanceInput", "features") != "matrix":
        require(color <= len(features), "Choose a feature to map to color.")
        # Preserve the measured units even if standardization precedes projection.
        index = a.k - len(features) + color - 1
        values = np.asarray([float(a.rows[r - 1][index]) for r in rowid])
        opts = {"labels": [s[:120] for s in names]} if show else {}
        variable = features[color - 1]
        heading = a.meta["title"] + " · " + variable
        if xyz and spatial:
            a.plot(
                heading,
                *columns[:2],
                [series(variable, "colorXYZ", *score[:, :3].T, values, **opts)],
                rowLabels=[columns[2]],
                legend=False,
            )
        a.plot(
            heading,
            columns[i],
            columns[j],
            [series(variable, "heatPoints", score[:, i], score[:, j], values, **opts)],
            legend=False,
        )
        a.note(
            "Colors show the original feature values before scaling. Label and group columns are excluded when numbering features from one."
        )
    legend = 1 < len(keys) <= 10
    if xyz and spatial:
        a.plot(a.meta["title"], *columns[:2], xyz, rowLabels=[columns[2]], legend=legend)
    a.plot(a.meta["title"], columns[i], columns[j], marks, legend=legend)
    if xyz and not spatial:
        a.plot("First three components", *columns[:2], xyz, rowLabels=[columns[2]], legend=legend)
    if len(keys) > 10:
        a.note("The legend is hidden above ten groups. The coordinate table lists all observations.")
    if len(keys) > 1:
        a.note("Group labels do not influence the fitted coordinates.")


def variables(a, load, features, components, heading="Loadings"):
    a.table(heading, ["Feature", *components], [[name, *r] for name, r in zip(features, load)])
    yy, xx = np.indices(load.shape)
    a.plot(
        heading,
        "",
        "",
        [series("Loading", "heat", xx.ravel(), yy.ravel(), load.ravel())],
        categories=components,
        rowLabels=features,
        legend=False,
    )


def pc_axes(a, count):
    i = a.int("pcHorizontal", 1, 1, count) - 1
    j = a.int("pcVertical", 2, 1, count) - 1
    require(i != j, "Choose two distinct components.")
    return i, j


@method(
    "parallel_analysis",
    "Parallel analysis",
    DIM,
    "features",
    HELP
    + "Estimate how many principal components exceed a null spectrum by independently permuting each feature.",
    [*INPUT, "nullRuns", "nullLevel", "seed", "namePoints"],
    2,
    82,
)
def parallel(a):
    data = data_matrix(a, 6000)
    x = data[-1]
    p = len(data[-2])
    n = a.int("nullRuns", 200, 20, 2000)
    require(x.size * n < 32_000_000, "Reduce the number of permutations or the data size.")
    level = a.number("nullLevel", 95, 50, 99.99)
    x = x - x.mean(axis=0)
    u, d, vt = np.linalg.svd(x, full_matrices=False)
    obs = d**2 / (len(x) - 1)
    null = np.empty((n, len(d)))
    for i in range(n):
        temp = a.rng.permuted(x, axis=0)
        null[i] = np.linalg.svd(temp, compute_uv=False) ** 2 / (len(x) - 1)
    means = null.mean(axis=0)
    q = np.percentile(null, level, axis=0)
    max_rank = min(p, len(x) - 1)
    higher = (obs > q) & (np.arange(len(obs)) < max_rank)
    retain = int(np.cumprod(higher).sum())
    ncomp = np.arange(1, len(d) + 1)
    columns = [f"PC {i}" for i in ncomp]
    a.highlight(("Retain", retain), ("Features", p), ("Permutations", n), ("Percentile", level, "%"))
    a.table(
        "Eigenvalue comparison",
        [
            "Component",
            "Eigenvalue",
            "Variance (%)",
            "Null mean",
            f"Null {level:g}%",
            "Exceeds null",
            "Retained",
        ],
        [
            [k, v, 100 * v / obs.sum(), m, h, "Yes" if good else "No", "Yes" if i < retain else "No"]
            for i, (k, v, m, h, good) in enumerate(zip(columns, obs, means, q, higher))
        ],
    )
    a.plot(
        "Parallel analysis",
        "Component",
        "Eigenvalue",
        [
            series("Observed", "linepoints", ncomp, obs),
            series("Null mean", "line", ncomp, means),
            series("Null percentile", "dash", ncomp, q),
        ],
    )
    coordinates(a, data, u * d, columns)
    variables(a, vt.T, data[-2], columns)
    a.note(
        "Retain leading components up to the first eigenvalue that does not exceed its ordered null percentile. This is an exploratory retention rule, not a significance test."
    )


FACT = ["factor_analysis", "ica", "nmf"]


@method(
    "factor_analysis",
    "Exploratory factor analysis",
    DIM,
    "features",
    HELP
    + "Estimate shared latent factors and feature-specific variance by maximum likelihood. Choose an orthogonal rotation.",
    [*INPUT, "rotateFactors", *SCORES],
    2,
    82,
)
@method(
    "ica",
    "Independent components",
    DIM,
    "features",
    HELP + "Use FastICA to separate statistically independent signals. Sign and order are arbitrary.",
    [*INPUT, "independentRule", "seed", *SCORES],
    2,
    82,
)
@method(
    "nmf",
    "Nonnegative factorization",
    DIM,
    "features",
    HELP
    + "Represent nonnegative data as an additive mixture of component profiles. Select measurement scaling before fitting.",
    ["projectionKeys", "nonnegativeScale", "nmfLoss", "seed", *SCORES],
    2,
    82,
)
def latent(a):
    from sklearn.decomposition import FactorAnalysis, FastICA, NMF

    sklearn_version(a)
    data = data_matrix(a, 5000)
    features, x = data[-2:]
    k = a.int("latentCount", 2, 2, min(40, *x.shape))
    centered = x - x.mean(axis=0)
    rank = np.linalg.matrix_rank(x if a.key == "nmf" else centered)
    require(k <= rank, f"At most {rank} independent dimensions are available.")
    if a.key == "factor_analysis":
        require(
            k < len(features) and len(x) > len(features),
            "Use fewer factors than features and more observations than features.",
        )
        r = a.opt("rotateFactors", "varimax")
        model = FactorAnalysis(
            n_components=k, max_iter=1500, svd_method="lapack", rotation=r if r != "none" else None
        )
        score = model.fit_transform(x)
        load = model.components_.T
        columns = [f"Factor {i + 1}" for i in range(k)]
        predicted = score @ load.T + model.mean_
        variance = (load**2).sum(axis=1)
        total = variance + model.noise_variance_
        a.table(
            "Feature variance",
            ["Feature", "Common", "Specific", "Communality"],
            [[name, v, s, v / z] for name, v, s, z in zip(features, variance, model.noise_variance_, total)],
        )
        a.table("Fit", ["Log likelihood", "Iterations", "Rotation"], [[model.loglike_[-1], model.n_iter_, r]])
        params = len(features) * (k + 1) - k * (k - 1) / 2
        if params > len(features) * (len(features) + 1) / 2:
            a.note(
                "More free parameters than covariance entries. Choose fewer factors before interpreting loadings."
            )
        a.note(
            "Maximum likelihood with diagonal noise. Scores are conditional expectations of standardized factors."
        )
    elif a.key == "ica":
        model = FastICA(
            n_components=k,
            whiten="unit-variance",
            random_state=a.seed,
            fun=a.opt("independentRule", "logcosh"),
            max_iter=1500,
        )
        score = model.fit_transform(x)
        columns = [f"IC {i + 1}" for i in range(k)]
        load = model.mixing_
        predicted = model.inverse_transform(score)
        a.table(
            "Unmixing coefficients",
            ["Component", *features],
            [[name, *row] for name, row in zip(columns, model.components_)],
        )
        a.table(
            "Independent sources",
            ["Component", "Mean", "SD", "Excess kurtosis"],
            [[name, v.mean(), v.std(), stats.kurtosis(v, bias=False)] for name, v in zip(columns, score.T)],
        )
        a.note(
            "The unmixing matrix operates on centered, processed features. Scaling fixes source variance at one. Use several seeds to examine stability."
        )
    else:
        loss = a.opt("nmfLoss", "frobenius")
        model = NMF(
            n_components=k,
            init="nndsvda",
            solver="cd" if loss == "frobenius" else "mu",
            beta_loss=loss,
            max_iter=1500,
            random_state=a.seed,
            tol=1e-5,
        )
        score = model.fit_transform(x)
        columns = [f"Basis {i + 1}" for i in range(k)]
        load = model.components_.T
        predicted = score @ load.T
        a.table(
            "Nonnegative fit",
            ["Objective", "Iterations", "Reconstruction error"],
            [[loss, model.n_iter_, model.reconstruction_err_]],
        )
        a.note(
            "Processing determines the scale of the reconstructed data. Basis order and scale are not unique."
        )
    rmse = float(np.sqrt(np.mean((x - predicted) ** 2)))
    a.highlight(("Components", k), ("Rows", len(x)), ("RMSE", rmse), ("Iterations", model.n_iter_))
    coordinates(a, data, score, columns, *pc_axes(a, k))
    variables(
        a,
        load,
        features,
        columns,
        {"factor_analysis": "Factor loadings", "ica": "Mixing coefficients", "nmf": "Basis profiles"}[a.key],
    )
    a.table("Reconstruction", ["Input row", *features], [[i, *y] for i, y in zip(data[0], predicted)])
    a.table(
        "Error by feature",
        ["Feature", "RMSE", "Mean absolute error"],
        [[name, np.sqrt(np.mean(v**2)), np.abs(v).mean()] for name, v in zip(features, (x - predicted).T)],
    )
    a.note(
        "Reconstruction errors describe fit to the processed training rows. They do not measure performance on new samples."
    )


def spectra(a, values, kind, used):
    total = np.sum(values[values > 0])
    a.table(
        kind + " spectrum",
        ["Component", "Eigenvalue", "Positive inertia (%)", "Shown"],
        [
            [i + 1, v, 100 * max(0.0, v) / total if total > 0 else None, "Yes" if i < used else "No"]
            for i, v in enumerate(values)
        ],
    )
    length = min(30, len(values))
    a.plot(
        kind + " spectrum",
        "Component",
        "Eigenvalue",
        [series("Eigenvalues", "linepoints", np.arange(length) + 1, values[:length])],
        legend=False,
    )


def gram(d):
    s = d * d
    m = s.mean(axis=0)
    return -0.5 * (s - m[None, :] - m[:, None] + m.mean())


def principal(a, d, k):
    b = gram(d)
    vals, vecs = np.linalg.eigh(b)
    tol = max(abs(vals)) * 1e-10
    if vals[0] < -tol:
        negative = abs(vals[vals < 0].sum()) / np.abs(vals).sum()
        a.note(
            f"Negative principal coordinate eigenvalues account for {negative:.1%} of absolute inertia. The supplied dissimilarities are non-Euclidean."
        )
        if a.opt("coordinateCorrection", "none") == "lingoes":
            c = -vals[0]
            adjusted = np.sqrt(d * d + 2 * c)
            np.fill_diagonal(adjusted, 0)
            vals, vecs = np.linalg.eigh(gram(adjusted))
            a.table("Lingoes adjustment", ["Added to each off-diagonal squared distance"], [[2 * c]])
            a.note(
                "The coordinate solution uses Lingoes-adjusted distances. Diagnostics compare it with the original distances."
            )
    require(
        sum(vals > tol) >= k,
        "Fewer than the selected number of positive coordinate axes. Choose fewer dimensions or another distance.",
    )
    return vecs[:, ::-1][:, :k] * np.sqrt(vals[::-1][:k]), vals[::-1]


def diagnostics(a, data, d, score):
    from sklearn.manifold import trustworthiness

    n = len(d)
    ii, jj = np.triu_indices(n, 1)
    if len(ii) > 20000:
        take = np.random.default_rng(a.seed).choice(len(ii), 20000, replace=False)
        ii, jj = ii[take], jj[take]
        a.note("The distance comparison uses a reproducible subset of 20,000 pairs.")
    low = cdist(score, score)
    input = d[ii, jj]
    out = low[ii, jj]
    require(np.max(out) > 0, "The projection has no variation. Check the input.")
    count = min(10, max(1, (n - 1) // 2))
    t = trustworthiness(d.copy(), score, n_neighbors=count, metric="precomputed")
    corr = stats.spearmanr(input, out).statistic if np.ptp(input) > 0 and np.ptp(out) > 0 else None
    scale = (input @ out) / (out @ out)
    loss = np.linalg.norm(input - scale * out) / np.linalg.norm(input)
    a.table(
        "Distance comparison",
        ["Pairs", "Neighborhood", "Trustworthiness", "Spearman ρ", "Rescaled distance error"],
        [[len(out), count, t, corr, loss]],
    )
    a.highlight(("Dimensions", score.shape[1]), ("Rows", n), ("Trustworthiness", t), ("Distance ρ", corr))
    a.plot(
        "Distance comparison",
        "Input distance",
        "Projected distance",
        [series("Pairs", "points", input[:3000], out[:3000])],
        legend=False,
    )
    a.note(
        "Trustworthiness measures preservation of the specified neighborhood. Distance error is relative root sum of squares after rescaling projected distances. The distance graph shows at most 3,000 pairs. Coordinates and projections are exploratory."
    )


def diffusion(a, d, dims):
    k = a.int("manifoldNeighbors", 12, 3, min(200, len(d) - 1))
    t = a.int("diffusionTime", 1, 1, 50)
    alpha = a.number("diffusionAlpha", 1, 0, 1)
    scale = np.partition(d, k, axis=1)[:, k]
    require(scale.min() > 0, "Too many duplicate observations. Increase the neighborhood.")
    affinity = np.exp(-np.minimum(720, d * d / np.outer(scale, scale)))
    norm = affinity.sum(axis=1) ** alpha
    affinity /= np.outer(norm, norm)
    degree = affinity.sum(axis=1)
    symmetric = affinity / np.sqrt(np.outer(degree, degree))
    vals, vectors = np.linalg.eigh(symmetric)
    v = vals[::-1][1:]
    basis = vectors[:, ::-1][:, 1 : dims + 1] / np.sqrt(degree[:, None] / degree.sum())
    coords = basis * v[:dims] ** t
    if v[0] > 0.99999:
        a.note("Slow decay of the first component may indicate nearly disconnected neighborhoods.")
    a.note(
        "Adaptive Gaussian affinities use the selected neighbor distance as the local bandwidth. The constant eigenvector is omitted. Coordinates scale by λ to the diffusion time."
    )
    return coords, v


@method(
    "pcoa",
    "Principal coordinates",
    DIM,
    "features",
    HELP + "Use measured features or a square symmetric matrix of dissimilarities. Also called classical MDS.",
    [*DIST, "coordinateCorrection", *DIMENSIONS],
    2,
    202,
)
@method(
    "mds",
    "Multidimensional scaling",
    DIM,
    "features",
    HELP + "SMACOF minimizes stress in two or three dimensions. Nonmetric scaling targets distance ranks.",
    [*DIST, "mdsRule", "starts", "maxPasses", "seed", *DIMENSIONS],
    2,
    202,
)
@method(
    "tsne",
    "t-SNE",
    DIM,
    "features",
    HELP + EMBED,
    [*DIST, "mapPerplexity", "mapExaggeration", "mapSteps", "seed", *DIMENSIONS],
    2,
    202,
)
@method(
    "umap",
    "UMAP projection",
    DIM,
    "features",
    HELP + EMBED,
    [
        *DIST,
        "manifoldNeighbors",
        "minSpread",
        "graphSpread",
        "graphEpochs",
        "graphNegatives",
        "seed",
        *DIMENSIONS,
    ],
    2,
    202,
)
@method(
    "isomap",
    "Isomap",
    DIM,
    "features",
    HELP + "Approximate geodesic distances on a nearest-neighbor graph.",
    [*DIST, "manifoldNeighbors", *DIMENSIONS],
    2,
    202,
)
@method(
    "diffusion",
    "Diffusion map",
    DIM,
    "features",
    HELP + "Use random walks on a graph of locally scaled feature similarities.",
    [*DIST, "manifoldNeighbors", "diffusionTime", "diffusionAlpha", *DIMENSIONS],
    2,
    202,
)
@method(
    "kernel_pca",
    "Kernel PCA",
    DIM,
    "features",
    HELP + "Reduce nonlinear feature relationships with principal components of a centered kernel.",
    [*INPUT, "kernelType", "kernelGamma", "kernelDegree", *DIMENSIONS],
    2,
    82,
)
def manifold(a):
    sklearn_version(a)
    limit = {"umap": 1600, "mds": 700, "pcoa": 1200, "tsne": 2000}.get(a.key, 1000)
    data = data_matrix(a, limit, minimum=6)
    x = data[-1]
    n = len(x)
    dims = int(a.opt("embeddingDims", "2"))
    d = x if a.opt("distanceInput", "features") == "matrix" else distance_matrix(x, a)
    require(np.ptp(d) > 0, "No variation in the distances. Choose another distance measure.")
    eig = None
    if a.key == "pcoa":
        score, eig = principal(a, d, dims)
        prefix = "PCo"
    elif a.key == "diffusion":
        score, eig = diffusion(a, d, dims)
        prefix = "DC"
    elif a.key == "kernel_pca":
        from sklearn.decomposition import KernelPCA

        gamma = a.number("kernelGamma", 0, 0, 1e6)
        model = KernelPCA(
            n_components=dims,
            kernel=a.opt("kernelType", "rbf"),
            gamma=gamma or None,
            degree=a.int("kernelDegree", 3, 2, 10),
            eigen_solver="dense",
            n_jobs=1,
        )
        score = model.fit_transform(x)
        prefix = "KPC"
        a.table(
            "Retained kernel axes",
            ["Component", "Kernel eigenvalue"],
            [[i + 1, v] for i, v in enumerate(model.eigenvalues_)],
        )
        a.note(
            "Kernel eigenvalues refer to the centered Gram matrix. Diagnostics use Euclidean distances between the input features after scaling."
        )
    elif a.key == "mds":
        from sklearn.manifold import MDS

        starts = a.int("starts", 8, 1, 50)
        steps = a.int("maxPasses", 100, 1, 1000)
        require(
            n * n * starts * steps <= 300_000_000,
            "Reduce starts, iterations or rows for multidimensional scaling.",
        )
        metric = a.opt("mdsRule", "metric") == "metric"
        if not metric:
            require(
                np.all(d[np.triu_indices(n, 1)] > 0),
                "Nonmetric scaling interprets zero distances as missing. Merge identical observations first.",
            )
        model = MDS(
            n_components=dims,
            metric_mds=metric,
            n_init=starts,
            init="random",
            max_iter=steps,
            metric="precomputed",
            random_state=a.seed,
            n_jobs=1,
            normalized_stress=True,
        )
        score = model.fit_transform(d.copy())
        prefix = "MDS"
        a.table("Scaling fit", ["Stress-1", "Iterations", "Starts"], [[model.stress_, model.n_iter_, starts]])
        if model.n_iter_ >= steps:
            a.note("The iteration limit was reached. Increase the number of iterations and check stress.")
    elif a.key == "tsne":
        from sklearn.manifold import TSNE

        perplexity = a.number("mapPerplexity", 12, 1, 1000)
        require(perplexity < n, "Perplexity must be smaller than the number of observations.")
        model = TSNE(
            n_components=dims,
            perplexity=perplexity,
            metric="precomputed",
            init="random",
            learning_rate="auto",
            n_jobs=1,
            method="barnes_hut",
            max_iter=a.int("mapSteps", 750, 300, 5000),
            early_exaggeration=a.number("mapExaggeration", 12, 1, 100),
            random_state=a.seed,
        )
        score = model.fit_transform(d.copy())
        prefix = "t-SNE"
        a.table(
            "Embedding fit",
            ["KL divergence", "Iterations", "Learning rate"],
            [[model.kl_divergence_, model.n_iter_ + 1, model.learning_rate_]],
        )
        a.note(
            "Barnes–Hut t-SNE with random initialization. Check several seeds and perplexities. Cluster area and global separation do not measure density or effect size."
        )
    elif a.key == "isomap":
        from sklearn.manifold import Isomap

        k = a.int("manifoldNeighbors", 12, 3, min(200, n - 1))
        model = Isomap(n_neighbors=k, n_components=dims, metric="precomputed", n_jobs=1, eigen_solver="dense")
        with warnings.catch_warnings():
            warnings.filterwarnings("ignore", category=sparse.SparseEfficiencyWarning)
            score = model.fit_transform(d.copy())
        prefix = "Isomap"
        a.table(
            "Geodesic embedding", ["Neighbors", "Reconstruction error"], [[k, model.reconstruction_error()]]
        )
    else:
        from manifold_map import fuzzy_layout

        k = a.int("manifoldNeighbors", 12, 3, min(200, n - 1))
        epochs = a.int("graphEpochs", 300, 50, 2000)
        score, info = fuzzy_layout(
            x,
            d,
            k,
            dims,
            a.number("minSpread", 0.1, 0, 20),
            a.number("graphSpread", 1, 0.01, 20),
            epochs,
            a.int("graphNegatives", 5, 1, 25),
            a.rng,
        )
        prefix = "UMAP"
        a.table(
            "Graph",
            ["Connected components", "Neighbors", "Epochs", "a", "b"],
            [[info["components"], k, epochs, info["a"], info["b"]]],
        )
        a.table(
            "Neighborhoods",
            ["Input row", "Observation", "Local radius", "Scale", "Weighted degree"],
            list(zip(data[0], data[1], info["local"], info["scale"], info["strength"])),
        )
        a.note(
            "Cellfolio implements the UMAP objective with exact neighbor search, fuzzy union and batched negative sampling. Coordinates can differ from other implementations. See McInnes, Healy and Melville, arXiv 1802.03426."
        )
        if info["components"] > 1:
            a.note(
                "The neighbor graph is disconnected. The initialization uses principal components. Avoid interpreting distances between disconnected components."
            )
    columns = [f"{prefix} {i + 1}" for i in range(dims)]
    coordinates(a, data, score, columns, spatial=True)
    if eig is not None:
        spectra(a, eig, prefix, dims)
    diagnostics(a, data, d, score)
