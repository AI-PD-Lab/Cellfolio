"""Accelerated failure-time models and interval-censored survival.

The optimized scale belongs to log time. Confidence limits and time ratios
use the log-time parameterization throughout, including delayed entry.
"""

from dataclasses import dataclass
import numpy as np
from scipy import stats, optimize, special
from core import method, require, finite, missing, series, ci_header
from time_events import SURV, life

FAMILIES = {
    "weibull": "Weibull",
    "exponential": "Exponential",
    "lognorm": "Lognormal",
    "loglogistic": "Log-logistic",
}
AFT = ["aftLaw", "aftCompare", "aftBand", "aftQuantile", "aftHorizon", "confidence"]
INTERVAL = "Lower and upper time limits. Enter equal positive times for an exact observation, zero as lower for left censoring or a blank upper for right censoring. "
KEYWORDS = {
    "aft": "parametric accelerated failure time right censor delayed entry Weibull exponential lognormal log logistic time ratio",
    "aft_groups": "parametric survival curve group effects accelerated time Kaplan Meier comparison",
    "aft_interval": "left right interval censored regression delayed entry accelerated failure time parametric",
    "turnbull": "interval censored nonparametric survival Turnbull likelihood EM bounds",
}


def register(c, a, select, number, check, vector):
    c.update(
        aftLaw=select("Time distribution", "|".join(k + "=" + v for k, v in FAMILIES.items())),
        aftCompare=check("Compare distribution fits"),
        aftBand=check("Show pointwise limits", True),
        aftQuantile=number("Event time percentile", 50, 0.01, 99.99),
        aftHorizon=number("Plot through time · 0 auto", 0, 0),
        aftEntry=check("Include entry time after outcomes"),
        aftProfile=vector("Predictor values · defaults to means"),
        aftKM=check("Overlay Kaplan–Meier curves", True),
    )
    a.update(KEYWORDS)


def sample(name, rng):
    if name not in KEYWORDS:
        return None
    n = 135
    x = rng.normal(size=n)
    g = np.arange(n) % 3
    scale = 12 * np.exp(0.32 * g if name == "aft_groups" else -0.32 * x)
    time = scale * rng.weibull(1.7, n)
    cut = rng.uniform(8, 28, n)
    event = time <= cut
    if name in ("aft_interval", "turnbull"):
        rows = []
        for i, t in enumerate(time):
            bound = 4 * int(t // 4)
            end = bound + 4
            rows.append(
                [min(bound, 24), end if bound < 24 else None] + ([x[i]] if name == "aft_interval" else [])
            )
        return ["Lower", "Upper"] + (["Score"] if name == "aft_interval" else []), rows
    if name == "aft_groups":
        return ["Time", "Event", "Group"], [
            [min(t, c), int(e), "ABC"[j]] for t, c, e, j in zip(time, cut, event, g)
        ]
    return ["Time", "Event", "Score"], np.column_stack([np.minimum(time, cut), event, x]).tolist()


def interval_data(a):
    rows = []
    for i, r in enumerate(a.rows):
        require(not missing(r[0]), f"Provide the lower time in row {i + 1}, using zero for left censoring.")
        low = finite(r[0], "lower time", 0)
        high = np.inf if missing(r[1]) else finite(r[1], "upper time", 0)
        require(
            high >= low and high > 0 and (low > 0 or np.isfinite(high)), f"Check the interval in row {i + 1}."
        )
        rows.append(
            [low, high, *[finite(v, name + " in row " + str(i + 1)) for name, v in zip(a.names[2:], r[2:])]]
        )
    return tuple(np.asarray(rows, float).T)


def z_stats(law, z):
    """Log CDF, log survivor, log density and derivative of log density."""
    if law == "lognorm":
        return special.log_ndtr(z), special.log_ndtr(-z), -0.5 * z * z - 0.5 * np.log(2 * np.pi), -z
    if law == "loglogistic":
        lc = -np.logaddexp(-z, 0)
        ls = -np.logaddexp(z, 0)
        return lc, ls, lc + ls, -np.tanh(0.5 * z)
    u = np.exp(np.clip(z, -600, 300))
    lc = np.where(z < -36, z, np.log(-np.expm1(-u)))
    return lc, -u, z - u, 1 - u


def percentile(law, p):
    if law == "lognorm":
        return special.ndtri(p)
    if law == "loglogistic":
        return special.logit(p)
    return np.log(-np.log1p(-p))


def standardized(law, z):
    _, ls, ld, _ = z_stats(law, z)
    return np.exp(ls), np.exp(np.clip(z if law in ("exponential", "weibull") else ld - ls, -600, 300))


@dataclass
class Fit:
    key: str
    params: np.ndarray
    covariance: np.ndarray
    ll: float
    sigma: float
    aic: float
    bic: float


def likelihood(key, theta, design, low, high, entry):
    """Return negative log likelihood and score in centered, scaled predictors."""
    p = design.shape[1]
    sigma = 1.0 if key == "exponential" else np.exp(theta[-1])
    eta = design @ theta[:p]
    exact = low == high
    right = ~np.isfinite(high)
    left = low == 0
    bounded = ~(exact | right | left)
    zl = (np.log(np.where(left, 1, low)) - eta) / sigma
    zh = (np.log(np.where(right, 1, high)) - eta) / sigma
    c, s, d, der = z_stats(key, zl)
    ct, st, dt, _ = z_stats(key, zh)
    value = np.empty_like(zl)
    shift = np.empty_like(zl)
    width = np.empty_like(zl)
    if exact.any():
        i = exact
        value[i] = d[i] - np.log(sigma) - np.log(low[i])
        shift[i] = -der[i] / sigma
        width[i] = -1 - zl[i] * der[i]
    if right.any():
        i = right
        h = (
            np.exp(np.minimum(300, d[i] - s[i]))
            if key not in ("weibull", "exponential")
            else np.exp(np.minimum(300, zl[i]))
        )
        value[i] = s[i]
        shift[i] = h / sigma
        width[i] = h * zl[i]
    if left.any():
        i = left
        h = np.exp(np.minimum(300, dt[i] - ct[i]))
        value[i] = ct[i]
        shift[i] = -h / sigma
        width[i] = -h * zh[i]
    if bounded.any():
        i = bounded
        # Choose the more accurate side of the distribution before subtraction.
        lower_tail = ct[i] < np.log(0.5)
        big = np.where(lower_tail, ct[i], s[i])
        small = np.where(lower_tail, c[i], st[i])
        gap = -np.expm1(np.minimum(0, small - big))
        if np.any(gap <= 0):
            return np.inf, np.zeros_like(theta)
        value[i] = big + np.log(gap)
        u = np.exp(np.minimum(300, d[i] - value[i]))
        v = np.exp(np.minimum(300, dt[i] - value[i]))
        shift[i] = (u - v) / sigma
        width[i] = zl[i] * u - zh[i] * v
    i = entry > 0
    if i.any():
        z = (np.log(entry[i]) - eta[i]) / sigma
        _, survival, density, _ = z_stats(key, z)
        h = (
            np.exp(np.minimum(300, density - survival))
            if key not in ("weibull", "exponential")
            else np.exp(np.minimum(300, z))
        )
        value[i] -= survival
        shift[i] -= h / sigma
        width[i] -= h * z
    score = design.T @ shift
    if key != "exponential":
        score = np.r_[score, width.sum()]
    return -value.sum(), -score


def estimate(key, x, low, high, entry):
    n = len(low)
    p = x.shape[1]
    mean = x[:, 1:].mean(0)
    sd = x[:, 1:].std(0)
    require(
        np.all(sd > 0) and np.linalg.matrix_rank(x) == p, "Remove constant or linearly dependent predictors."
    )
    design = np.column_stack([np.ones(n), (x[:, 1:] - mean) / sd])
    y = np.where(np.isfinite(high), (low + high) * 0.5, low * 1.25)
    start = np.linalg.lstsq(design, np.log(y), rcond=None)[0]
    offset = np.log(y).mean()
    if key in ("weibull", "exponential"):
        start[0] += 0.3
    shape = key != "exponential"
    if shape:
        initial = max(0.1, np.std(np.log(y) - design @ start))
        start = np.r_[start, np.log(initial)]
    fun = lambda v: likelihood(key, v, design, low, high, entry)
    limits = [(offset - 60, offset + 60)] + [(-40, 40)] * (p - 1) + ([(-7, 6)] if shape else [])
    fit = optimize.minimize(
        fun,
        start,
        method="L-BFGS-B",
        jac=True,
        bounds=limits,
        options={"ftol": 1.0e-14, "gtol": 1.0e-9, "maxiter": 500, "maxls": 45},
    )
    # Try a second, derivative-based step if the bounded line search stalled.
    if not fit.success or np.max(abs(fit.jac)) / n > 2.0e-6:
        other = optimize.minimize(fun, fit.x, method="BFGS", jac=True, options={"gtol": 1.0e-7, "maxiter": 250})
        if (
            np.isfinite(other.fun)
            and other.fun <= fit.fun + 1.0e-8
            and np.max(abs(other.jac)) < np.max(abs(fit.jac))
        ):
            fit = other
    require(
        np.isfinite(fit.fun)
        and np.isfinite(fit.jac).all()
        and np.max(abs(fit.jac)) / n < 5.0e-6
        and all(lo + 1.0e-5 < b < hi - 1.0e-5 for (lo, hi), b in zip(limits, fit.x)),
        "The lifetime fit is unstable. Check censoring, predictor scaling and identifiability.",
    )
    size = len(fit.x)
    h = np.cbrt(np.finfo(float).eps) * np.maximum(1, abs(fit.x))
    hessian = np.column_stack(
        [(fun(fit.x + step)[1] - fun(fit.x - step)[1]) / (2 * delta) for delta, step in zip(h, np.diag(h))]
    )
    hessian = (hessian + hessian.T) / 2
    require(
        np.isfinite(hessian).all()
        and np.min(np.linalg.eigvalsh(hessian)) > 0
        and np.linalg.cond(hessian) < 1.0e11,
        "The lifetime information matrix is singular. Consider simpler predictors or a fixed exponential shape.",
    )
    unscale = np.eye(size)
    unscale[1:p, 1:p] = np.diag(1 / sd)
    unscale[0, 1:p] = -mean / sd
    params = unscale @ fit.x
    cov = unscale @ np.linalg.solve(hessian, unscale.T)
    sigma = np.exp(params[-1]) if shape else 1.0
    return Fit(key, params, cov, -fit.fun, sigma, 2 * fit.fun + 2 * size, 2 * fit.fun + np.log(n) * size)


def ratio(v):
    require(
        np.isfinite(v).all() and np.max(np.abs(v)) < 220,
        "Time or ratio estimates are outside the display range. Check units, censoring and model stability.",
    )
    return np.exp(v)


def profiles(a, additional, labels, n):
    if a.key == "aft_groups":
        group = a.group_labels(additional, 2, len(additional[0]))
        keys = list(dict.fromkeys(group))
        require(2 <= len(keys) <= 12, "Choose between 2 and 12 groups.")
        design = np.column_stack([np.ones(len(group)), *[(group == name).astype(float) for name in keys[1:]]])
        rows = [(k, design[group == k][0], group == k) for k in keys]
        return design, ["Intercept · " + keys[0]] + [v + " vs " + keys[0] for v in keys[1:]], rows
    reps = a.opt("aftProfile", "")
    raw = reps.split(",") if isinstance(reps, str) and reps else reps
    require(
        not raw or len(raw) == len(additional),
        "Enter one prediction value per predictor or leave the field blank.",
    )
    if not additional:
        return np.ones((n, 1)), ["Intercept"], [("All", np.ones(1), None)]
    design = np.column_stack([np.ones(len(additional[0])), *additional])
    ref = np.r_[1, [finite(q, "predictor value") for q in raw]] if raw else design.mean(axis=0)
    title = "Specified values" if raw else "Mean predictors"
    a.table("Reference predictors", ["Predictor", "Value"], list(zip(labels, ref[1:])))
    return design, ["Intercept", *labels], [(title, ref, None)]


@method(
    "aft",
    "Accelerated failure time",
    SURV,
    "survival",
    "Positive time, event (1) or right-censored (0), optional entry time and quantitative predictors. Estimates time ratios.",
    [*AFT, "aftEntry", "aftProfile"],
    2,
    11,
)
@method(
    "aft_groups",
    "Parametric survival by group",
    SURV,
    "survival",
    "Time, event (1) or censoring (0), then grouping factors. Fit a separate time scale per group and a common distribution shape.",
    [*AFT, "aftKM"],
    3,
    8,
)
@method(
    "aft_interval",
    "Interval-censored regression",
    SURV,
    "survival",
    INTERVAL + "Optional entry times and quantitative predictors follow.",
    [*AFT, "aftEntry", "aftProfile"],
    2,
    11,
)
def accelerated(a):
    if a.key == "aft_interval":
        low, high, *extra = interval_data(a)
    else:
        low, status, *extra = a.complete(text=range(2, a.k) if a.key == "aft_groups" else [])
        require(
            np.min(low) > 0 and np.isin(status, [0, 1]).all(),
            "Use positive times and status coded 1 for event, 0 for right-censored.",
        )
        high = np.where(status == 1, low, np.inf)
    n = len(low)
    require(4 <= n <= 20000, "Choose 4 to 20,000 observations.")
    if a.opt("aftEntry", False):
        require(extra, "Add entry times immediately after the outcomes.")
        entry = extra.pop(0)
        require(
            entry.min() >= 0 and np.all(entry <= low) and np.all(entry < high),
            "Entry must be nonnegative and precede the event. Interval limits cannot precede entry.",
        )
    else:
        entry = np.zeros(n)
    x, names, rows = profiles(a, extra, a.names[a.k - len(extra) :], n)
    p = len(names)
    events = np.isfinite(high)
    require(
        events.sum() > p and n >= p + 3 and n * p <= 160000,
        "Add observed events or reduce the number of predictors or groups.",
    )
    if a.key == "aft_groups":
        require(all(np.any(events[mask]) for _, _, mask in rows), "Each group needs at least one event.")
    key = a.opt("aftLaw", "weibull")
    model = estimate(key, x, low, high, entry)
    betas = model.params[:p]
    sigma = model.sigma
    err = np.sqrt(np.diag(model.covariance))
    cut = stats.norm.isf(a.alpha / 2)
    if a.opt("aftCompare", False):
        results = [model]
        for k in FAMILIES:
            if k != key:
                try:
                    results.append(estimate(k, x, low, high, entry))
                except ValueError:
                    a.note("Could not estimate a stable " + FAMILIES[k] + " alternative.")
        results.sort(key=lambda t: t.aic)
        a.table(
            "Compare families",
            ["Model", "Log likelihood", "Parameters", "AIC", "Δ AIC", "BIC"],
            [[FAMILIES[r.key], r.ll, len(r.params), r.aic, r.aic - results[0].aic, r.bic] for r in results],
        )
        a.note(
            "Comparison uses the same observations and predictors. The displayed model is the selected family, regardless of its AIC rank."
        )
    a.table(
        "Model details",
        [
            "Family",
            "Rows",
            "Exact",
            "Left",
            "Interval",
            "Right",
            "Delayed entry",
            "Scale σ",
            "Log likelihood",
            "AIC",
            "BIC",
        ],
        [
            [
                FAMILIES[key],
                n,
                sum(low == high),
                sum(low == 0),
                sum((low > 0) & (low < high) & events),
                sum(~events),
                sum(entry > 0),
                sigma,
                model.ll,
                model.aic,
                model.bic,
            ]
        ],
    )
    a.table(
        "Log-time coefficients",
        ["Term", "Estimate", "SE", *ci_header(a.level), "p"],
        [
            [k, v, s, v - cut * s, v + cut * s, 2 * stats.norm.sf(abs(v / s))]
            for k, v, s in zip(names, betas, err)
        ],
    )
    if p > 1:
        a.table(
            "Time ratios",
            ["Term", "Time ratio", *ci_header(a.level)],
            [[k, *ratio([v, v - cut * s, v + cut * s])] for k, v, s in zip(names[1:], betas[1:], err[1:p])],
        )
        chi = betas[1:] @ np.linalg.solve(model.covariance[1:p, 1:p], betas[1:])
        a.table("Joint predictor test", ["Wald χ²", "df", "p"], [[chi, p - 1, stats.chi2.sf(chi, p - 1)]])
    if key != "exponential":
        sign = -1 if key == "weibull" else 1
        b = sign * model.params[-1]
        l = cut * err[-1]
        a.table(
            "Distribution shape",
            ["Parameter", "Estimate", *ci_header(a.level)],
            [["Weibull shape" if key == "weibull" else "Log-time scale", *ratio([b, b - l, b + l])]],
        )
    quantile = a.number("aftQuantile", 50) / 100
    threshold = percentile(key, quantile)
    horizon = a.number("aftHorizon", 0) or max(low.max(), high[events].max()) * 1.1
    time = np.linspace(0, horizon, 251)
    curves = []
    hazards = []
    data = []
    per = []
    for idx, (name, ref, mask) in enumerate(rows):
        eta = ref @ betas
        mean = eta + sigma * threshold
        gradient = np.r_[ref, sigma * threshold] if key != "exponential" else ref
        margin = cut * np.sqrt(max(0, gradient @ model.covariance @ gradient))
        per.append([name, 100 * quantile, *ratio([mean, mean - margin, mean + margin])])
        z = (np.log(time[1:]) - eta) / sigma
        s, h = standardized(key, z)
        h = h / (time[1:] * sigma)
        grad = -np.tile(ref / sigma, (len(z), 1))
        if key != "exponential":
            grad = np.column_stack([grad, -z])
        gap = cut * np.sqrt(np.maximum(0, (grad @ model.covariance * grad).sum(axis=1)))
        lower = standardized(key, z + gap)[0]
        upper = standardized(key, z - gap)[0]
        data.extend([[name, t, v, l, u, r] for t, v, l, u, r in zip(time[1:], s, lower, upper, h)])
        if a.opt("aftBand", True):
            curves.append(series(name, "band", time, np.r_[1, s], np.r_[1, lower], np.r_[1, upper], paint=idx))
        else:
            curves.append(series(name, "line", time, np.r_[1, s], paint=idx))
        if a.key == "aft_groups" and a.opt("aftKM", True):
            times, _, _, _, surv, _ = life(low[mask], events[mask].astype(int))
            seen = times <= horizon
            if seen.any():
                curves.append(
                    series(
                        name + " · KM",
                        "step",
                        np.r_[0, times[seen]],
                        np.r_[1, surv[seen]],
                        paint=idx,
                        continueSeries=True,
                    )
                )
        hazards.append(series(name, "line", time[1:], h, paint=idx))
    a.highlight(("Rows", n), ("Events", int(events.sum())), ("Log likelihood", model.ll), ("AIC", model.aic))
    a.table("Time percentiles", ["Profile", "Percentile", "Time", *ci_header(a.level)], per)
    a.table("Predicted survival", ["Profile", "Time", "Survival", *ci_header(a.level), "Hazard"], data)
    a.plot(
        FAMILIES[key] + " survival",
        a.names[0] if a.key != "aft_interval" else "Time",
        "Survival probability",
        curves,
        bounds=[0, horizon, 0, 1],
        legend=len(rows) > 1,
    )
    a.plot("Hazard through time", "Time", "Hazard", hazards, bounds=[0, horizon, 0, None], legend=len(rows) > 1)
    a.note(
        "Log time equals the linear predictor plus σ times a standard error variate. Exponentiated slopes are multiplicative time ratios, conditional on other predictors. The event percentile is the time by which the stated fraction has experienced an event."
    )
    a.note(
        "Maximum likelihood assumes a correctly specified family, common log-time scale and independent noninformative censoring. Wald limits use observed information and are pointwise. Predictions are unconditional on surviving to entry. Extrapolation beyond observation is model dependent."
    )
    if key == "weibull":
        a.note("The Weibull scale is exp(linear predictor) and the shape is 1/σ.")
    if key == "exponential":
        a.note("Exponential models fix the log-time scale at one.")
    if a.key == "aft_groups" and a.opt("aftKM", True):
        a.note("Steps are unadjusted Kaplan–Meier estimates. Smooth curves are the joint parametric fit.")


def maximal_intersections(low, high):
    """Support regions for exact times and intervals open on the left."""
    rows, weight = np.unique(np.column_stack([low, high]), axis=0, return_counts=True)
    lo, hi = rows.T
    points = lo == hi
    candidates = []
    previous = -np.inf
    for end in np.unique(hi):
        live = (points & (lo == end)) | ((lo < end) & (hi >= end))
        start = lo[live].max()
        # A previous right endpoint in the intersection dominates this
        # candidate. Exact points have start == end, and are always retained.
        if start >= previous:
            candidates.append((start, end, live))
        previous = end
    begin, end, hit = zip(*candidates)
    return np.array(begin), np.array(end), np.stack(hit, axis=1).astype(float), weight


def maximize(hit, weight):
    n = weight.sum()
    k = hit.shape[1]
    require(
        k <= 350 and hit.size <= 500000,
        "Consolidate intervals to use at most 350 support regions and 500,000 unique interval–region comparisons.",
    )
    mass = np.ones(k) / k
    count = 0
    for iteration in range(1, 5001):
        possible = hit @ mass
        require(
            np.min(possible) > 0,
            "Some observations have no admissible survival time. Check the interval endpoints.",
        )
        score = (hit.T @ (weight / possible)) / n
        gap = max(score) - 1
        if gap < 1e-9:
            break
        mass *= score
        mass /= mass.sum()
    if gap >= 1e-9 and k <= 170:

        def loss(p):
            possible = np.maximum(hit @ p, 1e-150)
            return -(weight @ np.log(possible)) / n, -hit.T @ (weight / possible) / n

        fit = optimize.minimize(
            loss,
            mass,
            jac=True,
            method="SLSQP",
            bounds=[(0, 1)] * k,
            constraints=[{"type": "eq", "fun": lambda v: v.sum() - 1, "jac": lambda v: np.ones(k)}],
            options={"maxiter": 500, "ftol": 1e-14},
        )
        count = fit.nit
        if fit.success and fit.fun <= loss(mass)[0]:
            mass = fit.x / fit.x.sum()
    possible = hit @ mass
    gap = max(0.0, max(hit.T @ (weight / possible)) / n - 1)
    require(
        gap < 5.0e-6,
        "The interval likelihood failed to stabilize. Check the censoring pattern or simplify repeated intervals.",
    )
    return mass, weight @ np.log(possible), iteration, count, gap


@method(
    "turnbull",
    "Interval-censored survival",
    SURV,
    "interval_life",
    INTERVAL + "Estimate nonparametric survival without assigning midpoint event times.",
    [],
    2,
    2,
)
def turnbull(a):
    require(2 <= a.n <= 5000, "Provide 2 to 5,000 intervals.")
    low, high = interval_data(a)
    require(np.isfinite(high).any(), "Include at least one observation with a finite upper limit.")
    begin, end, hit, counts = maximal_intersections(low, high)
    mass, ll, iterations, steps, gap = maximize(hit, counts)
    point = begin == end
    horizon = max(low.max(), high[np.isfinite(high)].max())
    grid = np.unique(np.r_[0, begin, end[np.isfinite(end)], horizon])

    def at(t):
        after = (begin > t) | ((begin == t) & ~point)
        return mass[after].sum(), mass[end > t].sum()

    limits = np.array([at(t) for t in grid])
    close_early = np.array([mass[begin > t].sum() for t in grid])
    tail = mass[~np.isfinite(end)].sum()
    a.highlight(
        ("Observations", a.n), ("Support regions", len(begin)), ("Log likelihood", ll), ("Tail mass", tail)
    )
    a.table(
        "Probability masses",
        ["From", "To", "Type", "Probability", "Cumulative"],
        [
            [
                l,
                h if np.isfinite(h) else None,
                "Exact" if l == h else "Open tail" if np.isinf(h) else "Interval",
                p,
                c,
            ]
            for l, h, p, c in zip(begin, end, mass, np.cumsum(mass))
        ],
    )
    a.table("Survival envelope", ["Time", "Lower", "Upper"], np.column_stack([grid, limits]))
    a.table(
        "Convergence",
        ["Log likelihood", "EM iterations", "Refinement steps", "Likelihood gap per observation"],
        [[ll, iterations, steps, gap]],
    )
    a.plot(
        "Interval-censored survival",
        "Time",
        "Survival probability",
        [
            series("Latest", "step", grid, limits[:, 1], paint=0),
            series("Earliest limit", "step", grid, close_early, paint=1),
        ],
        bounds=[0, horizon, 0, 1],
    )
    a.note(
        "Turnbull likelihood uses (lower, upper] intervals plus exact times. Each mass is supported on a maximal intersection. The final unbounded region, if present, represents an unidentified right tail."
    )
    a.note(
        "The two steps place each fitted mass as early or late as its region permits. They show uncertainty about position within support regions, not confidence limits. The lower drawing uses the right-hand limit just after each open lower endpoint. The table evaluates P(T > time) at the labeled time."
    )
    a.note(
        "Assumes independent, noninformative censoring. The EM solution is checked against the maximum directional derivative. Region weights may be nonunique in sparse data."
    )
