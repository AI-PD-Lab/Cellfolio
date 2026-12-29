"""Distribution calculator, likelihood comparisons and refitted null simulations."""

import numpy as np
from scipy import stats, special
from core import method, METHODS, series, require, ci_header
from summary import DIST

# Keys and parameter order also drive the inspector and assistant catalog.
LAWS = {
    "norm": ("Normal", "Mean SD"),
    "t": ("Student t", "DF"),
    "chi2": ("Chi-square", "DF"),
    "f": ("F", "DF DF2"),
    "nct": ("Noncentral t", "DF Shift"),
    "ncx2": ("Noncentral chi-square", "DF Noncentral"),
    "ncf": ("Noncentral F", "DF DF2 Noncentral"),
    "lognorm": ("Lognormal", "LogMean LogSD"),
    "expon": ("Exponential", "Rate"),
    "gamma": ("Gamma", "Shape Scale"),
    "beta": ("Beta", "Shape ShapeB"),
    "weibull_min": ("Weibull", "Shape Scale"),
    "logistic": ("Logistic", "Center Scale"),
    "laplace": ("Laplace", "Center Scale"),
    "rayleigh": ("Rayleigh", "Scale"),
    "cauchy": ("Cauchy", "Center Scale"),
    "gumbel_r": ("Gumbel · maxima", "Center Scale"),
    "pareto": ("Pareto", "Shape Scale"),
    "uniform": ("Uniform", "Lower Upper"),
    "triang": ("Triangular", "Lower Mode Upper"),
    "wald": ("Wald", "Scale"),
    "chi": ("Chi", "DF"),
    "halfnorm": ("Half normal", "Scale"),
    "invgamma": ("Inverse gamma", "Shape Scale"),
    "genextreme": ("Generalized extreme value", "TailShape Center Scale"),
    "binom": ("Binomial", "Trials Chance"),
    "poisson": ("Poisson", "Intensity"),
    "geom": ("Geometric", "Chance"),
    "nbinom": ("Negative binomial", "Successes Chance"),
    "hypergeom": ("Hypergeometric", "Population Hits Draws"),
    "betabinom": ("Beta-binomial", "Trials Shape ShapeB"),
    "randint": ("Discrete uniform", "Small Large"),
}
DISCRETE = {"binom", "poisson", "geom", "nbinom", "hypergeom", "betabinom", "randint"}
DEFAULTS = {}
FIELDS = list(dict.fromkeys("law" + k for _, spec in LAWS.values() for k in spec.split()))
FITTED = [
    "norm",
    "lognorm",
    "expon",
    "gamma",
    "weibull_min",
    "beta",
    "logistic",
    "laplace",
    "rayleigh",
    "cauchy",
    "gumbel_r",
    "t",
]
SYMMETRIC = ["norm", "logistic", "laplace", "cauchy", "t"]
POSITIVE = ["lognorm", "expon", "gamma", "weibull_min", "rayleigh"]
GOT = ["norm", "lognorm", "expon", "laplace", "rayleigh"]
KEYWORDS = {
    "distribution_calc": "probability calculator CDF PDF PMF PPF quantile inverse lower tail upper tail area interval probability density "
    + " ".join(v[0] for v in LAWS.values()),
    "fit_distribution": "maximum likelihood continuous distribution fitting theoretical lognormal gamma beta Weibull quantiles QQ PP",
    "compare_distributions": "select compare distributions maximum likelihood AIC AICc BIC weights fit compare density cumulative",
    "test_distribution": "goodness of fit parametric bootstrap fitted distribution Anderson Darling Kolmogorov Smirnov Cramer von Mises Monte Carlo",
}


def register(c, a, select, number, check, vector):
    def choices(keys):
        return "|".join(k + "=" + LAWS[k][0] for k in keys)

    c.update(
        law=select("Distribution", choices(LAWS)),
        lawTail=select(
            "Calculate",
            "left=Left · X ≤ a|right=Right · X ≥ a|between=Inside · a ≤ X ≤ b|outside=Outside · X < a or X > b|quantile=Quantile from probability|central=Central probability interval",
        ),
        lawAt=number("a", 1.96),
        lawTo=number("b", 3),
        lawProbability=number("Probability", 0.95, 1e-10, 0.9999999999),
        lawMean=number("Mean", 0),
        lawSD=number("SD", 1, 1e-10, 1e10),
        lawCenter=number("Location", 0),
        lawScale=number("Scale", 1, 1e-8, 1e8),
        lawDF=number("Degrees of freedom", 10, 0.01, 1e6),
        lawDF2=number("Denominator df", 20, 0.01, 1e6),
        lawShift=number("Noncentrality", 2, -1000, 1000),
        lawNoncentral=number("Noncentrality", 3, 0, 1e5),
        lawLogMean=number("Mean of ln X", 0, -60, 60),
        lawLogSD=number("SD of ln X", 0.6, 0.001, 8),
        lawRate=number("Rate", 1, 1e-8, 1e8),
        lawShape=number("Shape α", 2, 0.01, 10000),
        lawShapeB=number("Shape β", 4, 0.01, 10000),
        lawTailShape=number("Tail index c", 0.1, -3, 3),
        lawLower=number("Minimum", 0),
        lawUpper=number("Maximum", 5),
        lawMode=number("Mode", 2),
        lawTrials=number("Trials", 20, 1, 10000000, 1),
        lawChance=number("Success probability", 0.4, 1e-8, 0.99999999),
        lawIntensity=number("Mean count", 6, 1e-8, 1e8),
        lawSuccesses=number("Required successes", 4, 1, 1000000, 1),
        lawPopulation=number("Population", 100, 1, 10000000, 1),
        lawHits=number("Successes in population", 20, 0, 10000000, 1),
        lawDraws=number("Draws", 15, 1, 10000000, 1),
        lawSmall=number("Smallest integer", 1, -10000000, 10000000, 1),
        lawLarge=number("Largest integer", 10, -10000000, 10000000, 1),
        fitLaw=select("Distribution", choices(FITTED)),
        gofLaw=select("Null family", choices(GOT)),
        lawPool=select(
            "Compare",
            "auto=All compatible continuous models|real=Real line|positive=Positive measurements|symmetric=Symmetric on real line",
        ),
        lawScore=select("Rank models by", "aicc=AICc|aic=AIC|bic=BIC"),
        lawDistance=select("Test statistic", "ad=Anderson–Darling|ks=Kolmogorov–Smirnov|cvm=Cramér–von Mises"),
        lawReps=number("Refitted samples", 1999, 100, 100000, 1),
    )
    a.update(KEYWORDS)
    meta = METHODS["distribution_calc"]
    meta.update(
        settingsOnly=True,
        lawControls={k: ["law" + field for field in params.split()] for k, (_, params) in LAWS.items()},
    )
    for key in FIELDS:
        require(key in c, "Unknown parameter " + key)
        DEFAULTS[key] = c[key]["default"]


def sample(name, rng):
    if name == "distribution_calc":
        return ["Distribution"], [["Probability"]]
    if name in KEYWORDS:
        return ["Measurement"], rng.lognormal(1, 0.38, (150, 1)).tolist()
    return None


def law(a, key):
    args = [a.number(k, DEFAULTS[k]) for k in a.meta["lawControls"][key]]
    if key == "lognorm":
        return stats.lognorm(args[1], scale=np.exp(args[0]))
    if key == "expon":
        return stats.expon(scale=1 / args[0])
    if key in ("gamma", "weibull_min", "pareto", "invgamma"):
        return getattr(stats, key)(args[0], scale=args[1])
    if key in ("halfnorm", "rayleigh", "wald"):
        return getattr(stats, key)(scale=args[0])
    if key in ("uniform", "triang"):
        lo, hi = args[0], args[-1]
        require(lo < hi, "Choose a maximum above the minimum.")
        if key == "uniform":
            return stats.uniform(lo, hi - lo)
        require(lo <= args[1] <= hi, "Choose a mode between the endpoints.")
        return stats.triang((args[1] - lo) / (hi - lo), loc=lo, scale=hi - lo)
    if key == "hypergeom":
        require(max(args[1:]) <= args[0], "Successes and draws cannot exceed population size.")
    if key == "randint":
        require(args[1] >= args[0], "Enter integers in ascending order.")
        return stats.randint(int(args[0]), int(args[1]) + 1)
    if key in ("binom", "betabinom", "hypergeom", "nbinom"):
        args = [int(v) if i == 0 or key == "hypergeom" else v for i, v in enumerate(args)]
    return getattr(stats, key)(*args)


def grid(dist, discrete=False, extra=None):
    low, high = dist.ppf([0.001, 0.999])
    require(
        np.isfinite([low, high]).all() and max(abs(low), abs(high)) < 1e90,
        "The distribution is too broad to plot. Adjust scale or shape.",
    )
    if extra is not None:
        values = [
            v for v in extra if np.isfinite(v) and low - 1.5 * (high - low) <= v <= high + 1.5 * (high - low)
        ]
        if values:
            low = min(low, *values)
            high = max(high, *values)
    if discrete:
        width = int(high - low) + 1
        require(
            width <= 5000,
            "This discrete distribution spans over 5,000 visible mass values. Reduce its size or spread.",
        )
        return np.arange(low, high + 1)
    require(low < high, "The plotted quantiles coincide. Adjust the distribution parameters.")
    x = np.linspace(low, high, 501)
    if extra is not None:
        x = np.unique(np.r_[x, [v for v in extra if low <= v <= high]])
    return x


@method(
    "distribution_calc",
    "Probability and quantiles",
    DIST,
    "probability",
    "Choose a distribution and calculate a probability, quantile or central interval. Discrete probabilities include both endpoints for an inside interval.",
    ["law", *FIELDS, "lawTail", "lawAt", "lawTo", "lawProbability"],
    1,
    1,
)
def calculator(a):
    key = a.opt("law", "norm")
    discrete = key in DISCRETE
    dist = law(a, key)
    title = LAWS[key][0]
    mode = a.opt("lawTail", "left")
    value = a.number("lawAt", 1.96)
    end = a.number("lawTo", 3)
    p = a.number("lawProbability", 0.95)
    if mode == "central":
        value, end = dist.ppf([(1 - p) / 2, (1 + p) / 2])
    if mode == "quantile":
        value = dist.ppf(p)
    inside = mode in ("between", "outside", "central")
    require(not inside or end >= value, "Use an upper endpoint at or above the lower endpoint.")
    require(
        np.isfinite(value) and (not inside or np.isfinite(end)),
        "These quantiles are outside the supported numeric range.",
    )
    lower = np.ceil(value) - 1 if discrete else value
    upper = np.floor(end) if discrete else end
    if mode == "right":
        prob = dist.sf(lower)
    elif inside:
        if lower >= upper and discrete:
            prob = float(mode == "outside")
        elif mode == "outside":
            prob = dist.cdf(lower) + dist.sf(upper)
        else:
            prob = (
                dist.sf(lower) - dist.sf(upper) if dist.cdf(lower) > 0.5 else dist.cdf(upper) - dist.cdf(lower)
            )
    else:
        prob = dist.cdf(np.floor(value) if discrete else value)
    require(np.isfinite(prob), "The requested probability is undefined. Check the parameters.")
    prob = np.clip(prob, 0, 1)
    mean, variance = dist.stats(moments="mv")
    median = dist.median()
    a.highlight(
        ("Probability", prob),
        ("Lower" if inside else "Quantile" if mode == "quantile" else "Cutoff", value),
        ("Upper", end) if inside else ("Median", median),
    )
    a.table(
        "Probability",
        ["Distribution", "Region", "a", "b", "Probability", "Complement"],
        [[title, mode, value, end if inside else None, prob, 1 - prob]],
    )
    a.table(
        "Distribution summary",
        ["Mean", "SD", "Median", "Variance"],
        [[float(mean), np.sqrt(variance), median, float(variance)]],
    )
    intervals = [0.001, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 0.75, 0.9, 0.95, 0.975, 0.99, 0.999]
    a.table("Quantiles", ["Probability", "Quantile"], np.column_stack([intervals, dist.ppf(intervals)]))
    x = grid(dist, discrete, None if discrete else [value, *([end] if inside else [])])
    y = dist.pmf(x) if discrete else dist.pdf(x)
    cdf = dist.cdf(x)
    finite = np.isfinite(y)
    require(finite.any(), "No finite values remain to display.")
    x = x[finite]
    y = y[finite]
    cdf = cdf[finite]
    mask = x <= value
    if mode == "right":
        mask = x >= value
    if inside:
        mask = (x >= value) & (x <= end)
        if mode == "outside":
            mask = ~mask if discrete else (x <= value) | (x >= end)
    a.table(
        "Distribution grid",
        ["X", "Mass" if discrete else "Density", "Cumulative", "Right inclusive", "Selected"],
        np.column_stack([x, y, cdf, dist.sf(x - 1 if discrete else x), mask.astype(int)]),
    )
    layers = []
    if discrete:
        for i, k in enumerate([False, True]):
            rows = mask == k
            if np.any(rows):
                layers.append(
                    series(
                        "Selected" if k else "Other",
                        "stem",
                        x[rows],
                        y[rows],
                        paint=i,
                        pointRadius=max(1.0, min(4.1, 130 / len(x))),
                    )
                )
    else:
        layers.append(series("Density", "line", x, y, paint=0))
        for ids in np.split(np.flatnonzero(mask), np.flatnonzero(np.diff(np.flatnonzero(mask)) > 1) + 1):
            if len(ids) > 1:
                layers.append(series("Selected", "band", x[ids], y[ids], np.zeros(len(ids)), y[ids], paint=1))
    a.plot(title + " probability", "Value", "Probability mass" if discrete else "Probability density", layers, bounds=[None,None,0,None])
    a.plot(
        "Cumulative probability",
        "Value",
        "Cumulative probability",
        [series("F(x)", "step" if discrete else "line", x, cdf)],
        legend=False,
        bounds=[None, None, 0, 1],
    )
    a.note(
        "The displayed range is based on the 0.1% and 99.9% quantiles. The calculation uses the entire distribution. Undefined moments and divergent endpoint densities are omitted."
    )
    if discrete:
        a.note(
            "For integer-valued outcomes, X ≥ a includes the first integer at or above a. Quantiles are the smallest integers reaching the requested probability, so realized coverage can be higher."
        )
    if key == "nbinom":
        a.note("X counts failures before reaching the required number of successes.")
    if key == "geom":
        a.note("X is the trial of the first success, beginning at one.")
    if key == "genextreme":
        a.note("Tail index c follows the SciPy sign convention.")


def supported(key, x):
    if key == "beta":
        return x.min() > 0 and x.max() < 1
    if key in POSITIVE:
        return x.min() > 0
    return True


def estimate(key, x):
    require(
        supported(key, x),
        "Choose positive data for a positive distribution. Beta observations must lie strictly between zero and one.",
    )
    dist = getattr(stats, key)
    kw = {"floc": 0} if key in POSITIVE or key == "beta" else {}
    if key == "beta":
        kw["fscale"] = 1
    try:
        params = dist.fit(x, **kw)
    except (ValueError, TypeError, RuntimeError, OverflowError, FloatingPointError):
        raise ValueError("No stable fit for " + LAWS[key][0] + ". Check the measurements.") from None
    model = dist(*params)
    ll = float(model.logpdf(x).sum())
    k = len(params) - len(kw)
    require(np.isfinite(ll) and params[-1] > 0, "The fitted log likelihood or scale is undefined.")
    return model, params, ll, k


def rank(a, x, keys):
    info = []
    fitted = {}
    params = []
    for key in keys:
        try:
            model, theta, ll, k = estimate(key, x)
        except ValueError as exc:
            if len(keys) == 1:
                raise
            a.note(str(exc))
            continue
        fitted[key] = model
        names = (
            [s.strip() for s in getattr(stats, key).shapes.split(",")] if getattr(stats, key).shapes else []
        ) + ["Location", "Scale"]
        for n, v in zip(names, theta):
            fixed = (n == "Location" and (key in POSITIVE or key == "beta")) or (key == "beta" and n == "Scale")
            params.append([LAWS[key][0], n, v, "Fixed" if fixed else "Estimated"])
        aic = 2 * k - 2 * ll
        info.append([key, k, ll, aic, aic + 2 * k * (k + 1) / (len(x) - k - 1), k * np.log(len(x)) - 2 * ll])
    require(
        len(info) >= min(len(keys), 2) and len(info) > 0,
        "Too few comparable fits. Try a different family or inspect the measurements.",
    )
    score = a.opt("lawScore", "aicc")
    i = {"aic": 3, "aicc": 4, "bic": 5}[score]
    info.sort(key=lambda t: t[i])
    delta = np.array([t[i] - info[0][i] for t in info])
    weights = special.softmax(-delta / 2)
    a.table(
        "Likelihoods",
        ["Distribution", "Parameters", "Log likelihood", "AIC", "AICc", "BIC", "Δ " + score.upper(), "Weight"],
        [[LAWS[k][0], *row, d, w] for (k, *row), d, w in zip(info, delta, weights)],
    )
    a.table("Parameters", ["Distribution", "Parameter", "Value", "State"], params)
    return [(v[0], fitted[v[0]]) for v in info], weights, info


@method(
    "fit_distribution",
    "Fit a distribution",
    DIST,
    "groups",
    "A single sample of independent continuous measurements. Inspect fitted quantiles, cumulative probabilities and density.",
    ["fitLaw", "bins"],
    1,
    1,
)
@method(
    "compare_distributions",
    "Compare distributions",
    DIST,
    "groups",
    "One sample of continuous measurements. Rank maximum likelihood fits on the same observations. Inspect the best four models side by side.",
    ["lawPool", "lawScore", "bins"],
    1,
    1,
)
def fit(a):
    x = np.sort(a.col(0, 6))
    require(len(x) <= 25000 and np.ptp(x) > 0, "Provide up to 25,000 varying observations.")
    pool = a.opt("lawPool", "auto")
    if a.key == "fit_distribution":
        keys = [a.opt("fitLaw", "norm")]
    elif pool == "positive":
        require(x.min() > 0, "Positive families require strictly positive observations.")
        keys = POSITIVE
    elif pool == "real":
        keys = [k for k in FITTED if k not in POSITIVE and k != "beta"]
    elif pool == "symmetric":
        keys = SYMMETRIC
    else:
        keys = [k for k in FITTED if supported(k, x)]
    models, weights, info = rank(a, x, keys)
    first, model = models[0]
    a.highlight(
        ("N", len(x)),
        ("First" if len(models) > 1 else "Distribution", LAWS[first][0]),
        ("Weight", weights[0]) if len(models) > 1 else ("Log likelihood", info[0][2]),
    )
    values, counts = np.unique(x, return_counts=True)
    phat = np.cumsum(counts) / len(x)
    cum = [series("Empirical", "step", np.r_[values[0], values], np.r_[0, phat], paint=0)]
    bins = a.int("bins", 0, 0, 500)
    if not bins:
        span = 2 * stats.iqr(x) / np.cbrt(len(x))
        bins = int(min(150, max(np.ceil(np.log2(len(x))) + 1, np.ceil(np.ptp(x) / span) if span > 0 else 0)))
    require(
        np.all(np.diff(np.linspace(x[0], x[-1], bins + 1)) > 0),
        "Reduce the bin count or rescale the observations.",
    )
    y, edges = np.histogram(x, bins, density=True)
    density = [series("Observed", "hist", (edges[1:] + edges[:-1]) / 2, y, edges[:-1], edges[1:], paint=0)]
    xx = np.linspace(x.min(), x.max(), 501)
    for i, (k, d) in enumerate(models[:4], 1):
        density.append(series(LAWS[k][0], "line", xx, d.pdf(xx), paint=i))
        cum.append(series(LAWS[k][0], "line", xx, d.cdf(xx), paint=i))
    probs = (np.arange(len(x)) + 0.5) / len(x)
    theo = model.ppf(probs)
    axis = [min(theo[0], x[0]), max(theo[-1], x[-1])]
    a.table(
        "Fitted quantiles",
        ["Order probability", "Observed", "Model quantile", "Model CDF", "Model density"],
        np.column_stack([probs, x, theo, model.cdf(x), model.pdf(x)]),
    )
    a.plot("Density estimates", a.names[0], "Density", density, bounds=[None,None,0,None])
    a.plot("Cumulative probability", a.names[0], "Probability", cum, bounds=[None, None, 0, 1])
    a.plot(
        "Q–Q · " + LAWS[first][0],
        "Model quantile",
        "Sample quantile",
        [
            series("Equality", "dash", axis, axis, paint=3),
            series("Observed", "points", theo, x, paint=0, pointRadius=2.2),
        ],
        legend=False,
    )
    a.note(
        "Continuous maximum likelihood fits use SciPy shape, location and scale parameters. Positive distributions have fixed origin zero. Beta has fixed support (0, 1). Lognormal scale is exp(mean log X)."
    )
    if len(models) > 1:
        a.note(
            "Weights normalize exp(−Δ/2) for the selected information criterion. The display is limited to the four highest-ranked densities and CDFs. Quantiles refer to the first model. A good relative rank does not establish adequate absolute fit."
        )


@method(
    "test_distribution",
    "Test a fitted distribution",
    DIST,
    "groups",
    "One continuous sample. Estimate a family, simulate samples under that fit, then estimate the parameters again for each sample.",
    ["gofLaw", "lawDistance", "lawReps", "seed", "confidence"],
    1,
    1,
)
def test_fit(a):
    y = np.sort(a.col(0, 6))
    key = a.opt("gofLaw", "norm")
    kind = a.opt("lawDistance", "ad")
    n = a.int("lawReps", 1999, 100, 100000)
    require(
        np.ptp(y) > 0 and n * len(y) <= 14000000,
        "Use varying measurements and at most 14 million simulated values.",
    )
    require(supported(key, y), "Use positive measurements for this null distribution.")
    model, params, ll, k = estimate(key, y)

    def statistic(sample):
        x = np.sort(sample, axis=1)
        if key == "norm":
            c = special.ndtr((x - x.mean(1, keepdims=True)) / x.std(1, keepdims=True))
        elif key == "lognorm":
            z = np.log(x)
            c = special.ndtr((z - z.mean(1, keepdims=True)) / z.std(1, keepdims=True))
        elif key == "expon":
            c = -np.expm1(-x / x.mean(1, keepdims=True))
        elif key == "laplace":
            v = x - np.median(x, axis=1, keepdims=True)
            z = v / np.mean(abs(v), axis=1, keepdims=True)
            c = np.where(z < 0, 0.5 * np.exp(-abs(z)), 1 - 0.5 * np.exp(-abs(z)))
        else:
            c = -np.expm1(-(x**2) / np.mean(x**2, axis=1, keepdims=True))
        m = x.shape[1]
        i = np.arange(1, m + 1)
        if kind == "ks":
            return np.maximum(np.max(i / m - c, axis=1), np.max(c - (i - 1) / m, axis=1))
        if kind == "cvm":
            return 1 / (12 * m) + np.sum((c - (2 * i - 1) / (2 * m)) ** 2, axis=1)
        # Work in log tails to preserve information at extreme observations.
        if key in ("norm", "lognorm"):
            if key == "norm":
                z = x
            z = (z - z.mean(axis=1, keepdims=True)) / z.std(axis=1, keepdims=True)
            lc, ls = special.log_ndtr(z), special.log_ndtr(-z)
        elif key == "laplace":
            v = np.log(0.5) - abs(z)
            lc = np.where(z < 0, v, np.log1p(-np.exp(v)))
            ls = np.where(z < 0, np.log1p(-np.exp(v)), v)
        else:
            lc = np.log(c)
            ls = (
                -x / x.mean(1, keepdims=True)
                if key == "expon"
                else -(x**2) / np.mean(x**2, axis=1, keepdims=True)
            )
        return -m - np.sum((2 * i - 1) * (lc + ls[:, ::-1]), axis=1) / m

    observed = statistic(y[None, :])[0]
    require(np.isfinite(observed), "The test statistic is undefined. Check for extreme measurements.")
    batch = max(1, min(2500, 300000 // len(y)))
    null = np.concatenate(
        [
            statistic(model.rvs(size=(min(batch, n - start), len(y)), random_state=a.rng))
            for start in range(0, n, batch)
        ]
    )
    require(np.isfinite(null).all(), "Simulation failed to yield finite values. Check the data scale.")
    hits = int(np.sum(null >= observed))
    p = (hits + 1) / (n + 1)
    ci = stats.binomtest(hits, n).proportion_ci(a.level)
    title = {"ks": "Kolmogorov–Smirnov", "ad": "Anderson–Darling", "cvm": "Cramér–von Mises"}[kind]
    a.highlight(("Statistic", observed), ("Monte Carlo p", p), ("Draws", n))
    a.table(
        "Refitted null",
        ["Distribution", "Statistic", "Value", "Extreme", "Draws", "p", *ci_header(a.level), "Seed"],
        [[LAWS[key][0], title, observed, hits, n, p, ci.low, ci.high, a.seed]],
    )
    a.table(
        "Null parameters",
        ["Log likelihood", "Free parameters", "Location", "Scale", *(["Shape"] if len(params) == 3 else [])],
        [[ll, k, *params[-2:], *params[:-2]]],
    )
    hist, edges = np.histogram(null, bins=48, density=True)
    a.plot(
        "Refitted null distribution",
        title,
        "Density",
        [
            series("Simulation", "hist", (edges[1:] + edges[:-1]) / 2, hist, edges[:-1], edges[1:]),
            series("Observed", "line", [observed] * 2, [0, hist.max()], paint=1),
        ],
    )
    a.plot(
        "Fitted cumulative probability",
        a.names[0],
        "Probability",
        [
            series("Sample", "step", np.r_[y[0], y], np.arange(len(y) + 1) / len(y)),
            series("Null", "line", y, model.cdf(y)),
        ],
        bounds=[None, None, 0, 1],
    )
    a.note(
        "The parametric bootstrap refits maximum likelihood estimates on every sample. The plus-one p estimate includes ties. The interval quantifies simulation uncertainty only. Data should be independent and continuous, without heavy rounding."
    )
