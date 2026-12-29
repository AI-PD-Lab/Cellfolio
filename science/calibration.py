"""Inverse calibration without extrapolating beyond the reference series."""

import numpy as np
from scipy import stats
from core import ci_header, finite, missing, require, series


def unknowns(a):
    mode = a.opt("calibrationMode", "single")
    named = mode == "by_name"
    require(a.k >= 4 or not named, "Include at least one reading column after the sample ID.")
    groups = {}
    incomplete = 0
    for i, row in enumerate(a.rows):
        if missing(row[0]) != missing(row[1]):
            incomplete += 1
        for j in range(3 if named else 2, a.k):
            if missing(row[j]):
                continue
            if named:
                require(not missing(row[2]), f"Enter a sample name in row {i + 1}.")
                label = str(row[2]).strip()
            elif mode == "rows":
                label = i + 1
            elif mode == "columns":
                label = a.names[j]
            else:
                label = i + 1 if a.k == 3 else a.names[j] + " · " + str(i + 1)
            groups.setdefault(label, []).append(finite(row[j], "unknown reading"))
    if incomplete:
        a.note(
            f"Ignored {incomplete} incomplete standard pairs. Unknown readings on these rows are still included."
        )
    require(groups, "Supply unknown readings after the standard measurements.")
    require(len(groups) <= 25000, "Use at most 25,000 individual or pooled unknowns.")
    return [
        (g, float(np.mean(v)), len(v), np.std(v, ddof=1) if len(v) > 1 else None) for g, v in groups.items()
    ]


def roots(x0, x1, f, target, direction):
    # Vectorized bisection. The sign of f(x)-target at the bracket's left end
    # is the opposite of direction. Endpoints are retained to roundoff.
    lo = x0.copy()
    hi = x1.copy()
    for _ in range(55):
        mid = lo + (hi - lo) * 0.5
        delta = np.asarray(f(mid)) - target
        left = direction * delta < 0
        lo = np.where(left, mid, lo)
        hi = np.where(left, hi, mid)
    return lo + (hi - lo) * 0.5


def intervals(a, p, xs, values, observed, reps, estimate):
    mode = a.opt("inverseBand", "mean")
    if mode == "off" or len(observed) == 0:
        return None
    se = p.uncertainty(0, xs)
    if se is None:
        a.note("Inverse limits need an identifiable fit away from parameter bounds.")
        return None
    if mode == "prediction":
        require(
            a.opt("curveWeights", "equal") == "equal",
            "Independent-reading limits require equal weights. Choose a mean curve interval for a weighted fit.",
        )
        variance = p.rss / p.df / reps
        a.note(
            "Independent-reading limits invert the prediction interval for each unknown mean. They assume the same residual variance for standards and unknowns, divided by the number of independent readings."
        )
    else:
        variance = np.zeros_like(observed)
        a.note(
            "Mean curve limits account only for uncertainty of the fitted standard curve. They treat the unknown responses as fixed."
        )
    q = stats.t.ppf(1 - a.alpha / 2, p.df)

    def discrepancy(x):
        error = p.uncertainty(0, x)
        require(
            error is not None, "Limits could not be calculated in this range. Switch to point estimates only."
        )
        return abs(p.fn(x, *p.params[0]) - observed) - q * np.sqrt(error**2 + variance)

    low = np.empty_like(observed)
    high = np.empty_like(observed)
    disconnected = np.zeros(len(observed), bool)
    # Locate the component that contains the point estimate. An extremely
    # narrow component may fall entirely between two grid points.
    for i in range(0, len(observed), 96):
        sl = slice(i, i + 96)
        ok = abs(values - observed[sl, None]) <= q * np.sqrt(se**2 + variance[sl, None])
        left = xs < estimate[sl, None]
        l = np.max(np.where(left & ~ok, xs, xs[0]), axis=1)
        h = np.min(np.where(~left & ~ok, xs, xs[-1]), axis=1)
        low[sl], high[sl] = l, h
        disconnected[sl] = np.any(ok & ((xs < l[:, None]) | (xs > h[:, None])), axis=1)
    left_bound = discrepancy(np.full_like(observed, xs[0])) <= 0
    right_bound = discrepancy(np.full_like(observed, xs[-1])) <= 0
    left_bound &= low == xs[0]
    right_bound &= high == xs[-1]
    low = roots(low, estimate, discrepancy, 0, -1)
    high = roots(estimate, high, discrepancy, 0, 1)
    low[left_bound] = xs[0]
    high[right_bound] = xs[-1]
    if disconnected.any():
        a.note(
            "Blank inverse limits marked disjoint indicate a disconnected confidence set on the reference range. Inspect the fit and uncertainty."
        )
    a.note(
        "Intervals invert pointwise t limits on the response. Fit uncertainty is locally linearized for nonlinear models. Range flags indicate intersections with the edge of the supported X range."
    )
    return [
        (None, None, "Disjoint set")
        if gap
        else (lo, hi, "Both edges" if l and h else "Lower edge" if l else "Upper edge" if h else "Inside")
        for lo, hi, l, h, gap in zip(low, high, left_bound, right_bound, disconnected)
    ]


def invert(a, p, xs, values):
    groups = unknowns(a)
    scale = a.number("unknownScale", 1, 1e-12, 1e12)
    observations = np.array([v[1] for v in groups])
    keep = (observations >= values.min()) & (observations <= values.max())
    obs = observations[keep]
    counts = np.array([v[2] for v in groups])[keep]
    points = []
    bounds = None
    if len(obs):
        points = roots(
            np.full_like(obs, xs[0]),
            np.full_like(obs, xs[-1]),
            lambda x: p.fn(x, *p.params[0]),
            obs,
            np.sign(values[-1] - values[0]),
        )
        bounds = intervals(a, p, xs, values, obs, counts, points)
    rows = []
    j = 0
    for (name, z, n, sd), inside in zip(groups, keep):
        x, l, h, flag = None, None, None, None
        if inside:
            x = points[j]
            if bounds is not None:
                l, h, flag = bounds[j]
            j += 1
        row = [name, z, x, "In range" if inside else "Outside standards", n, sd, l, h, flag]
        if scale != 1:
            row.extend([v * scale if v is not None else None for v in (x, l, h)])
        rows.append(row)
    title = "Row" if a.opt("calibrationMode", "single") in ("rows", "single") and a.k == 3 else "Sample"
    a.table(
        "Interpolated values",
        [
            title,
            "Mean Y",
            "Estimated X",
            "Status",
            "Readings",
            "SD of Y",
            *ci_header(a.level),
            "Limit range",
            *(["Scaled X", "Scaled low", "Scaled high"] if scale != 1 else []),
        ],
        rows,
    )
    a.out["tables"].insert(0, a.out["tables"].pop())
    a.highlight(("Samples", len(groups)), ("In range", len(obs)), ("Outside", len(groups) - len(obs)))
    if scale != 1:
        a.note(
            f"Scaled results multiply X and its limits by {scale:g}. Standard and calibration plots retain original units."
        )
    if len(obs):
        plot = a.out["plots"][0]
        if sum(len(s["points"]) for s in plot["series"]) + len(obs) <= 50000:
            plot["series"].append(series("Unknowns", "points", points, obs, paint=2))
        if bounds is not None:
            inside = np.array([row[0] is not None for row in bounds])
            if np.any(inside):
                take = np.argsort(obs[inside])
                lo, hi = np.asarray([u[:2] for u in bounds if u[0] is not None])[take].T
                a.plot(
                    "Inverse calibration",
                    "Mean unknown response",
                    "Estimated X",
                    [series("Estimate", "error", obs[inside][take], points[inside][take], lo, hi)],
                    legend=False,
                )
    a.note(
        "Each sample estimate inverts its mean response once. Outside the observed range of the fitted standards, no value is returned."
    )
