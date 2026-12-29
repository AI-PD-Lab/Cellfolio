"""Transparent review of unusual observations, without modifying input data.

Motulsky & Brown (2006), doi:10.1186/1471-2105-7-123.
Rosner (1983), doi:10.1080/00401706.1983.10487848.
"""

import numpy as np
from scipy import stats, optimize
from core import method, require, series, missing
from summary import SUMMARY, WIDE
from fit import Problem, Trace, traces, PARAMS, REG, EQUATIONS

REVIEW = " The worksheet stays unchanged. Check each highlighted observation against the original data."
KEYWORDS = {
    "rout": "identify outliers ROUT multiple robust column mean false discovery rate eliminate inspect unusual observations",
    "rout_curve": "ROUT robust nonlinear regression outlier detection removal FDR lorentzian loss constrained",
    "rout_equation": "ROUT robust regression outliers user defined custom equation formula",
    "esd": "multiple outlier test generalized extreme Studentized deviate Rosner ESD Grubbs masked outliers",
}


def register(c, a, select, number, check, vector):
    c.update(
        reviewQ=number("False discovery target Q (%)", 1, 0.0001, 20),
        reviewN=number("Maximum candidates per group", 3, 1, 100, 1),
        reviewRefit=check("Fit again without flagged points", False),
    )
    a.update(KEYWORDS)


def sample(name, rng):
    if name not in KEYWORDS:
        return None
    if name in ("rout_curve", "rout_equation"):
        x = np.linspace(0, 10, 39)
        y = 2 + 8 * np.exp(-0.4 * x) + rng.normal(0, 0.15, len(x))
        y[[5, 30]] += [-3.1, 2.4]
        return ["Time", "Response"], np.column_stack([x, y]).tolist()
    values = rng.normal([10, 14], [1.3, 1.8], (40, 2))
    values[[5, 9, 23], [0, 0, 1]] = [25.0, 22.0, -2.0]
    return ["Reference", "Treated"], values.tolist()


def rsdr(residual, params):
    n = len(residual)
    require(n > params, "The fit needs more observations than free parameters.")
    return np.quantile(np.abs(residual), 0.6827) * n / (n - params)


def adaptive(estimate, residual, start, nparam, span):
    """Update the robust scale between bounded Cauchy fits until it stabilizes."""
    beta = np.asarray(start, float)
    floor = np.finfo(float).eps * max(1e-100, span) * 100
    s = rsdr(residual(beta), nparam)
    require(np.isfinite(s), "Check units, model domain and initial parameter values.")
    for i in range(1, 51):
        # A first estimate may pass exactly through many observations.
        require(
            s > floor, "Residual spread is indistinguishable from zero. Review exact fits or repeated values."
        )
        b = estimate(beta, s)
        e = residual(b)
        s2 = rsdr(e, nparam)
        require(
            s2 > floor and np.isfinite(s2),
            "The robust spread is undefined or zero. Check the fit and repeated values.",
        )
        if abs(s - s2) < 2e-6 * s:
            return b, e, s2, i
        beta = b
        s = s2
    raise ValueError("The robust scale did not stabilize. Review the starting values, model and data.")


def screen(residual, s, nparam, q):
    """BH step-up over at most the furthest 30%, with the full sample as denominator."""
    n = len(residual)
    index = np.argsort(-np.abs(residual), kind="stable")
    cap = max(1, int(np.floor(n * 0.3)))
    raw = np.full(n, np.nan)
    alpha = raw.copy()
    flags = np.zeros(n, bool)
    candidates = index[:cap]
    raw[candidates] = 2 * stats.t.sf(np.abs(residual[candidates]) / s, n - nparam)
    alpha[candidates] = q * np.arange(1, cap + 1) / n
    passing = np.flatnonzero(raw[candidates] < alpha[candidates])
    if len(passing):
        end = passing[-1] + 1
        require(
            end == n or abs(residual[index[end - 1]]) != abs(residual[index[end]]),
            "An exact tie crosses the review limit. Inspect tied values before classifying them.",
        )
        flags[index[:end]] = True
    return flags, raw, alpha


def notes(a):
    a.note(
        "ROUT review uses an adaptive Cauchy fit. The robust spread is the interpolated 68.27th percentile of absolute residuals times N/(N − K), where K counts fitted parameters."
    )
    a.note(
        "Two-sided t probabilities use N − K degrees of freedom. Only the largest 30% of absolute residuals enter the step-up test, with N in the denominator. Blank p values are outside this review set. Q is a target, not a per-point error probability."
    )
    a.note(
        "Interpret flags only for independent observations with approximately constant Gaussian scatter about the selected model. Review the model and measurement history before excluding values."
        + REVIEW
    )


def esd(data, alpha, maximum):
    n = len(data)
    require(maximum < n - 1 and maximum < n / 2, "Choose a maximum below half the sample size in each group.")
    active = np.arange(n)
    steps = []
    last = 0
    for j in range(maximum):
        y = data[active]
        length = n - j
        dev = abs(y - y.mean())
        sd = np.std(y, ddof=1)
        if sd == 0:
            break
        k = np.argmax(dev)
        t = stats.t.isf(alpha / (2 * length), length - 2)
        critical = t * (length - 1) / np.sqrt((length - 2 + t * t) * length)
        value = dev[k] / sd
        steps.append((active[k], value, critical))
        if value > critical:
            last = j + 1
        active = np.delete(active, k)
    flags = np.zeros(n, bool)
    for k, _, _ in steps[:last]:
        flags[k] = True
    return flags, steps


@method("rout", "Robust outlier review · ROUT", SUMMARY, "groups", WIDE + REVIEW, ["reviewQ"], 1, 32)
@method(
    "esd", "Generalized ESD outlier test", SUMMARY, "groups", WIDE + REVIEW, ["reviewN", "confidence"], 1, 32
)
def columns(a):
    require(a.n * a.k <= 95000, "Use up to 95,000 cells for outlier review.")
    q = a.number("reviewQ", 1) / 100
    robust = a.key == "rout"
    summary = []
    review = []
    steps = []
    graphs = []
    flagged = []
    total = 0
    clean = [r[:] for r in a.rows]
    for j, y in enumerate(a.groups(5 if robust else 8)):
        name = a.names[j]
        ix = [i for i, row in enumerate(a.rows) if not missing(row[j])]
        require(np.ptp(y) > 0, "Review requires varying measurements in " + name + ".")
        if robust:

            def estimate(beta, s):
                fit = optimize.least_squares(
                    lambda b: (y - b[0]) / s,
                    beta,
                    loss="cauchy",
                    x_scale="jac",
                    ftol=1e-11,
                    xtol=1e-11,
                    gtol=1e-11,
                )
                require(fit.success, "The robust center did not converge in " + name + ".")
                return fit.x

            b, e, s, cycles = adaptive(estimate, lambda v: y - v[0], [np.median(y)], 1, np.ptp(y))
            flags, p, cut = screen(e, s, 1, q)
            summary.append(
                [name, len(y), b[0], s, cycles, flags.sum(), y[~flags].mean(), y[~flags].std(ddof=1)]
            )
        else:
            if len(y) < 25:
                a.note(
                    "Generalized ESD critical values are approximate. Interpret results cautiously with fewer than 25 observations per group."
                )
            flags, stage = esd(y, a.alpha, a.int("reviewN", 3, 1, 100))
            steps.extend(
                [
                    [name, i + 1, ix[k] + 1, y[k], v, c, "Yes" if v > c else "No", "Review" if flags[k] else ""]
                    for i, (k, v, c) in enumerate(stage)
                ]
            )
            summary.append([name, len(y), len(stage), flags.sum(), y[~flags].mean(), y[~flags].std(ddof=1)])
        total += int(flags.sum())
        for i, k in enumerate(ix):
            if flags[i]:
                clean[k][j] = None
            extra = [e[i], e[i] / s, p[i], cut[i]] if robust else []
            review.append([name, k + 1, y[i], *extra, "Review" if flags[i] else ""])
        graphs.append(series("Unflagged", "strip", np.full(sum(~flags), j), y[~flags], paint=0))
        flagged.extend((j, v) for v in y[flags])
    if flagged:
        graphs.append(series("Review", "strip", *zip(*flagged), paint=1))
    a.plot("Outlier review", "", "Value", graphs, categories=a.names, legend=bool(flagged))
    a.highlight(
        ("Columns", a.k),
        ("Observations", len(review)),
        ("Flagged", total),
        ("Q", 100 * q, "%") if robust else ("Confidence", 100 * a.level, "%"),
    )
    a.table(
        "Review by column",
        [
            "Column",
            "N",
            *(["Robust center", "RSDR", "Scale updates"] if robust else ["Steps"]),
            "Flagged",
            "Mean without flagged",
            "SD without flagged",
        ],
        summary,
    )
    a.table("ESD sequence", ["Column", "Step", "Row", "Value", "R", "Critical λ", "Exceeds", "Flag"], steps)
    a.table(
        "Observations",
        [
            "Column",
            "Row",
            "Value",
            *(["Residual", "Residual / RSDR", "p", "Step-up limit"] if robust else []),
            "Flag",
        ],
        review,
    )
    if total:
        a.table("Copy without flagged observations", a.names, clean)
        a.note(
            "The copy leaves blanks in the original row positions. Independent column screening can break pairing. Use the complete worksheet for paired analyses unless exclusions are justified."
        )
    if robust:
        notes(a)
        a.note("Each column has its own robust constant fit and discovery target.")
    else:
        a.note(
            "Generalized ESD tests each column separately. All points through the last step with R > λ are flagged, including earlier steps below their own limits. It assumes an approximately normal population."
            + REVIEW
        )
    a.note(
        "Review points use the second series color. Means and sample SDs after exclusion are sensitivity summaries only."
    )


CURVE_INPUT = (
    "X and Y, one independent observation per row. Review a robust fit and optionally compare it with least squares after excluding flagged points."
    + REVIEW
)


@method(
    "rout_curve",
    "Review outliers on a curve",
    REG,
    "curve",
    CURVE_INPUT,
    ["equation", *PARAMS, "reviewQ", "reviewRefit"],
    2,
    2,
)
@method(
    "rout_equation",
    "Robust review with a custom equation",
    REG,
    "curve",
    CURVE_INPUT,
    ["formula", *PARAMS, "reviewQ", "reviewRefit"],
    2,
    2,
)
def rout_curve(a):
    trace = traces(a)[0]
    require(len(trace.y) <= 12000, "Use at most 12,000 observations for iterative review.")
    q = a.number("reviewQ", 1) / 100
    model = a.opt("equation", "exp_decay")
    formula = a.opt("formula", "c + A*exp(-k*x)") if a.key == "rout_equation" else None
    p = Problem(a, [trace], model, formula=formula)
    require(p.df >= 4, "Provide at least four more observations than free parameters.")
    p.loss = "cauchy"

    def estimate(beta, s):
        p.scale = s
        return p.solve(beta).beta

    b, e, s, cycles = adaptive(estimate, p.residual, p.starts, p.p, np.ptp(trace.y))
    require(
        p.rank == p.p,
        "The model is not identifiable. Reduce the number of free parameters or choose better starting values.",
    )
    if p.at_limit:
        a.note("Some coefficients are at their bounds. The residual reference distribution is approximate.")
    flags, ps, cut = screen(e, s, p.p, q)
    x, y = trace.x, trace.y
    grid = np.linspace(x.min(), x.max(), 401)
    fitted = p.fn(grid, *p.params[0])
    graphs = [series("Robust fit", "line", grid, fitted, paint=0)]
    residual = [series("Zero", "dash", [x.min(), x.max()], [0, 0], paint=2)]
    for name, ids, color in [("Observations", ~flags, 0), ("Review", flags, 1)]:
        if np.any(ids):
            graphs.append(series(name, "points", x[ids], y[ids], paint=color))
            residual.append(series(name, "points", x[ids], e[ids] / s, paint=color))
    after = None
    if a.opt("reviewRefit", False):
        subset = Trace(trace.name, x[~flags], y[~flags], np.ones(sum(~flags)))
        after = Problem(a, [subset], model, formula=formula).solve(b)
        graphs.append(series("Refit", "dash", grid, after.fn(grid, *after.params[0]), paint=2))
        a.note(
            "Refit is least squares on unflagged observations. It is a sensitivity comparison after data-dependent selection. Unadjusted inferential intervals are withheld."
        )
    original = [i + 1 for i, r in enumerate(a.rows) if not any(missing(v) for v in r)]
    a.highlight(("Observations", len(y)), ("Flagged", int(flags.sum())), ("RSDR", s), ("Q", q * 100, "%"))
    a.table(
        "Fit comparison",
        ["Parameter", "State", "Robust estimate"] + (["Refit"] if after else []),
        [
            [key, "Free" if p.indices[0, j] >= 0 else "Fixed", v, *([after.params[0, j]] if after else [])]
            for j, (key, v) in enumerate(zip(p.names, p.params[0]))
        ],
    )
    a.table(
        "Robust fit",
        ["N", "Parameters", "Residual df", "RSDR", "Scale updates", "Q (%)", "Flagged"],
        [[len(y), p.p, p.df, s, cycles, q * 100, flags.sum()]],
    )
    a.table(
        "Residual review",
        ["Row", *a.names, "Robust fit", "Residual", "Residual / RSDR", "p", "Step-up limit", "Flag"],
        [
            [original[i], x[i], y[i], y[i] - e[i], e[i], e[i] / s, ps[i], cut[i], "Review" if flags[i] else ""]
            for i in range(len(x))
        ],
    )
    if np.any(flags):
        a.table("Copy without flagged observations", a.names, np.column_stack([x[~flags], y[~flags]]))
    a.plot("Robust fit", *a.names, graphs)
    a.plot("Standardized residuals", a.names[0], "Residual / RSDR", residual)
    a.note("Model · " + (formula or EQUATIONS[model]))
    notes(a)
