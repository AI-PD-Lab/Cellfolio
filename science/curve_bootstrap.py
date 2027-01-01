"""Bootstrap an entire joint regression. Every draw retains the parameter map.
Samples are generated independently of the optimizer and any earlier analysis.
"""

from collections import Counter
from copy import copy
from dataclasses import replace
from itertools import combinations
import numpy as np
from core import ci_header, require, series
from curve_readings import target

METHODS = (
    "constrained",
    "formula_fit",
    "global_fit",
    "fit_groups",
    "formula_groups",
    "fit_standard",
    "curve_set",
)
SCHEMES = {
    "none": "Off",
    "residual": "Centered residuals",
    "wild": "Wild · leverage adjusted",
    "normal": "Gaussian simulation",
    "pairs": "Resample observations",
    "replicates": "Within each X",
}
NAMES = {
    "residual": "Fixed X. Draw centered, pooled scaled residuals with replacement and multiply by √(N/df). Assumes exchangeable errors after scaling.",
    "wild": "Fixed X. Multiply each residual by a random sign and divide by √(1 − leverage). Nonlinear leverages use the fitted local derivative. Allows uneven error spread.",
    "normal": "Fixed X. Simulate independent Gaussian errors using each observation’s supplied or fitted scale.",
    "pairs": "Random X. Draw complete observations with replacement, including their scale factors. The grid for fitted means stays on the original X range.",
    "replicates": "Fixed X. Resample observations with replacement at each distinct X and preserve the original replicate counts.",
}
GUIDE = {
    "schemes": NAMES,
    "units": "Resample independently per curve by default. On global_fit set curveUnits to rows to preserve paired worksheet rows for wild, pairs or replicates.",
    "options": "Use curveDraws from 200 to 5000 and seed for repeatability. curveEnvelope is pointwise, simultaneous or none. curveCoefficient is a one-based free coefficient number for the histogram. curveJoint chooses the second free coefficient for a paired plot, or zero to choose the next. curveSamples includes the individual draws.",
    "scope": "By default refit one ordinary least-squares model per sample, holding fixed coefficients, equality constraints and observation scales. On curve_set use reviewCurve to choose that model.",
    "stability": "On curve_set set curveRefitScope to stability to refit all models on each shared sample using AICc, AIC or BIC. Pairs and within-X sampling also assess held-out rows. Other schemes simulate from reviewCurve (0 for a unique leader). Recompute weights for every draw. Limits describe empirical variation of the weighted mean, without a post-selection coverage guarantee.",
    "targets": "Requested curveReadings, differences or ratios are recalculated within each draw. Intervals are pointwise, without multiplicity adjustment. Bands describe fitted means on 241 X positions per curve.",
}


def register(c, aliases, methods, select, number, check):
    c.update(
        curveBootstrap=select("Bootstrap refits", "|".join(f"{k}={v}" for k, v in SCHEMES.items())),
        curveRefitScope=select("Refit", "model=One model|stability=All candidate models"),
        curveDraws=number("Refits", 1000, 200, 5000, 1),
        curveUnits=select("Sampling units", "independent=Independent curves|rows=Keep worksheet rows together"),
        curveEnvelope=select(
            "Bootstrap mean band",
            "pointwise=Pointwise percentiles|simultaneous=Simultaneous across curves|none=No band",
        ),
        curveCoefficient=number("Coefficient for histogram", 1, 1, 40, 1),
        curveJoint=number("Second coefficient", 0, 0, 40, 1),
        curveSamples=check("Include individual refits"),
    )
    c["curveBootstrap"]["guide"] = GUIDE
    for key in METHODS:
        controls = methods[key]["controls"]
        controls.append("curveBootstrap")
        if key == "curve_set":
            controls.append("curveRefitScope")
        if key == "global_fit":
            controls.append("curveUnits")
        controls.extend(["curveDraws", "curveEnvelope", "curveCoefficient", "curveJoint", "curveSamples"])
        if "seed" not in controls:
            controls.append("seed")
        aliases[key] = (
            aliases.get(key, "")
            + " bootstrap curve uncertainty joint refit pairs wild heteroscedastic confidence band simultaneous simulation"
        )


def unit_map(data, paired):
    sizes = [len(t.x) for t in data]
    edges = np.cumsum([0, *sizes])
    split = [slice(start, end) for start, end in zip(edges, edges[1:])]
    if not paired:
        return split, np.arange(edges[-1]), sizes
    require(all(t.rows is not None for t in data), "Row matching needs worksheet row numbers.")
    units, labels = np.unique(np.concatenate([t.rows for t in data]), return_inverse=True)
    return split, labels, [len(units)]


def sampler(p, scheme, paired, rng):
    segments, labels, sizes = unit_map(p.data, paired)
    n = sum(sizes)
    if scheme == "residual":
        pool = (p.errors - p.errors.mean()) * np.sqrt(p.n / p.df)
        require(np.ptp(pool) > 0, "Resampling residuals requires nonconstant residuals.")
        return lambda: (None, rng.choice(pool, p.n))
    if scheme == "normal":
        sd = 1.0 if p.known else np.sqrt(p.rss / p.df)
        return lambda: (None, rng.normal(0, sd, p.n))
    if scheme == "wild":
        require(
            np.all(1 - p.leverage > 1e-8),
            "Wild resampling needs leverage below one. Check isolated observations.",
        )
        adjusted = p.errors / np.sqrt(1 - p.leverage)
        return lambda: (None, adjusted * rng.choice([-1.0, 1.0], n)[labels])
    if paired and scheme == "replicates":
        require(
            all(np.array_equal(t.rows, p.data[0].rows) for t in p.data),
            "Paired resampling within X needs complete rows across curves. Use paired observation resampling to retain missing values.",
        )
    groups = []
    if scheme == "replicates":
        for t in p.data[:1] if paired else p.data:
            order = np.argsort(t.x, kind="stable")
            boundaries = np.flatnonzero(np.diff(t.x[order]) != 0) + 1
            starts = np.r_[0, boundaries]
            counts = np.diff(np.r_[starts, len(order)])
            require(
                np.all(counts >= 2),
                "Within-X resampling needs at least two observations at each X in every curve.",
            )
            # Precompute the bounds of each observation's own X stratum.
            groups.append((order, np.repeat(starts, counts), np.repeat(counts, counts)))
    row_lookup = []
    if paired:
        for part in segments:
            matching = np.full(n, -1, dtype=int)
            matching[labels[part]] = np.arange(part.start, part.stop)
            row_lookup.append(matching)

    def draw():
        if scheme == "pairs":
            samples = [rng.integers(0, k, k) for k in sizes]
        else:
            samples = []
            for size, (order, starts, counts) in zip(sizes, groups):
                idx = np.empty(size, dtype=int)
                idx[order] = order[starts + rng.integers(counts)]
                samples.append(idx)
        if paired:
            cuts = [idx[samples[0]] for idx in row_lookup]
            ix = [part[part >= 0] for part in cuts]
        else:
            ix = [idx + part.start for idx, part in zip(samples, segments)]
        return ix, None

    return draw


ERRORS = (ValueError, RuntimeError, ArithmeticError, np.linalg.LinAlgError)


def refitter(p, design):
    offsets = np.cumsum([0, *[len(t.x) for t in p.data]])
    predicted = [p.fn(t.x, *b) for t, b in zip(p.data, p.params)]

    def refit(ix, z):
        if ix is not None and (min(map(len, ix)) == 0 or sum(map(len, ix)) <= p.p):
            return "Insufficient observations", None
        if design is not None:
            if ix is not None:
                rows = np.concatenate(ix)
                J, y = design[rows], p.errors[rows]
            else:
                J, y = design, z
            step, _, rank, s = np.linalg.lstsq(J, y, rcond=None)
            if rank != p.p or s[-1] <= s[0] * 1e-10:
                return "Unidentified fit", None
            beta = p.beta + step
            if not np.all(np.isfinite(beta)):
                return "Fit failed", None
            return "OK", beta
        data = []
        for i, t in enumerate(p.data):
            start, end = offsets[i : i + 2]
            if ix is None:
                sample = replace(t, y=predicted[i] + z[start:end] * t.scale, rows=None)
            else:
                selected = ix[i] - start
                sample = replace(t, x=t.x[selected], y=t.y[selected], scale=t.scale[selected], rows=None)
            data.append(sample)
        # Reuse the validated model structure. Only the observations change.
        # Original parameter estimates are the starting point of every refit.
        run = copy(p)
        run.data = data
        run.n = sum(len(t.y) for t in data)
        run.df = run.n - run.p
        run.solve(p.beta.copy(), max_evaluations=160)
        if run.rank != p.p or run.condition >= 1e10:
            return "Unidentified fit", None
        return ("At bound" if run.at_limit else "OK"), run.beta

    return refit


def valid_count(a, n, total):
    return n >= 0.90 * total and n * a.alpha * 0.5 >= 1


def varies(values):
    scale = np.max(np.abs(values))
    return np.ptp(values) > 64 * np.finfo(float).eps * scale


def summary(a, v, values, total):
    finite = values[np.isfinite(values)]
    n = len(finite)
    if not np.isfinite(v):
        return [None, n, None, None, None, None, None, "Original unavailable"]
    if not valid_count(a, n, total):
        return [v, n, None, None, None, None, None, "Too few usable draws"]
    q = np.quantile(finite, [a.alpha / 2, 0.5, 1 - a.alpha / 2])
    bias = finite.mean() - v
    se = finite.std(ddof=1)
    if not np.all(np.isfinite([*q, bias, se])):
        return [v, n, None, None, None, None, None, "Rescale values"]
    if not varies(finite):
        return [v, n, q[1], bias, se, None, None, "No variation"]
    return [v, n, q[1], bias, se, q[0], q[2], "OK" if n == total else "Partial"]


def joint_readings(a, p, params, headers, total):
    config = a.opt("curveReadings", {})
    readings, comparisons = [], []
    ratio = config.get("contrast") == "ratio"
    mode = config.get("compare", "none")
    pairs = list(combinations(range(len(p.data)), 2)) if mode != "none" else []
    if mode == "first":
        pairs = [pair for pair in pairs if pair[0] == 0]
    for request in config.get("targets", []):
        name, fn = target(p, request)
        data = []
        for i, t in enumerate(p.data):
            lo, hi = t.x.min(), t.x.max()

            def read(b):
                try:
                    value = fn(b, lo, hi)
                    return float(value) if np.isfinite(value) else np.nan
                except ERRORS:
                    return np.nan

            values = np.array([read(p.params[i]), *[read(b) for b in params[:, i]]], float)
            readings.append([name, t.name, *summary(a, values[0], values[1:], total)])
            data.append(values)
        for i, j in pairs:
            left, right = data[i], data[j]
            if ratio:
                values = np.where((left > 0) & (right > 0), right / left, np.nan)
            else:
                values = right - left
            comparisons.append(
                [name, p.data[j].name, p.data[i].name, *summary(a, values[0], values[1:], total)]
            )
    if readings:
        a.table("Bootstrap readings", ["Measure", "Curve", *headers], readings)
        a.note(
            "Each derived value is recalculated from one complete refit at a time on the original X range. Undefined draws are counted separately for each reading."
        )
    if comparisons:
        a.table(
            "Bootstrap contrasts",
            ["Measure", "Curve", "Reference", "Ratio" if ratio else "Difference", *headers[1:]],
            comparisons,
        )
        a.note(
            "Bootstrap contrasts use matching draws and pointwise intervals without adjustment for multiple comparisons. "
            + (
                "Ratios require positive values on both curves."
                if ratio
                else "Differences subtract the reference curve."
            )
        )


def bands(a, p, params, total, mode):
    if mode == "none" or not len(params):
        return
    width = 241
    x = [np.linspace(t.x.min(), t.x.max(), width) for t in p.data]
    means = np.asarray([p.fn(xx, *b) for xx, b in zip(x, p.params)])
    samples = np.empty((len(params), len(p.data), width))
    for j, beta in enumerate(params):
        for i, (xx, b) in enumerate(zip(x, beta)):
            try:
                samples[j, i] = p.fn(xx, *b)
            except ERRORS:
                samples[j, i] = np.nan
    samples = samples[np.all(np.isfinite(samples), axis=(1, 2))]
    n = len(samples)
    if not valid_count(a, n, total):
        a.note(f"Bootstrap band unavailable. {n} of {total} draws were finite on every curve's X grid.")
        return
    limits = envelope(a, means, samples, mode)
    if limits is None:
        return
    sd, low, high, name = limits
    band_output(a, p, x, means, sd, low, high, name, n, width)


def envelope(a, means, samples, mode):
    """Use the same finite grid for pointwise and joint deviations."""
    sd = samples.std(axis=0, ddof=1)
    if mode == "simultaneous":
        delta = np.abs(samples - means)
        varying = sd > np.finfo(float).eps * 32 * np.maximum(np.abs(means), np.finfo(float).tiny)
        if not varying.any():
            a.note("Simultaneous band unavailable. No variation across the refitted curves.")
            return
        score = np.max(delta[:, varying] / sd[varying], axis=1)
        factor = np.quantile(score, a.level)
        low = means - factor * np.where(varying, sd, 0)
        high = means + factor * np.where(varying, sd, 0)
        name = "Simultaneous mean band"
        a.note(
            f"The simultaneous band uses the {100 * a.level:g}th percentile ({factor:.5g}) of maximum absolute deviations from the original mean divided by bootstrap SD, over the displayed grid of all curves together. The approximation does not cover points between grid positions."
        )
    else:
        low, high = np.quantile(samples, [a.alpha / 2, 1 - a.alpha / 2], axis=0)
        name = "Pointwise mean bands"
        a.note(
            "Pointwise percentile bands apply to each X separately and can be asymmetric about the fitted mean."
        )
    if not np.all(np.isfinite([low, high, sd])):
        a.note("The bootstrap band is numerically unstable. Rescale the response.")
        return
    return sd, low, high, name


def band_output(a, p, x, means, sd, low, high, name, n, width):
    rows = []
    series_list = []
    for i, (t, xx, yy, err, l, h) in enumerate(zip(p.data, x, means, sd, low, high)):
        rows.extend([[t.name, z, y, se, lo, hi] for z, y, se, lo, hi in zip(xx, yy, err, l, h)])
        if a.opt("showData", True):
            series_list.append(series(t.name + " · Data", "points", t.x, t.y, paint=i, continueSeries=True))
        series_list.append(series(t.name, "band", xx, yy, l, h, paint=i))
    a.table("Bootstrap bands", ["Curve", "X", "Fit", "Bootstrap SE", *ci_header(a.level)], rows)
    a.plot(
        "Bootstrap mean curves",
        a.names[0],
        a.names[1] if len(p.data) == 1 else "Response",
        series_list,
        subtitle=f"{100 * a.level:g}% · {name} · {n} refits",
        legend=len(p.data) > 1,
    )
    a.note(
        f"Bootstrap mean bands use {n} complete draws on {width} equally spaced X values per curve. They exclude the noise of a new observation."
    )


def distributions(a, p, coefs, which, other):
    n = len(coefs)
    b = coefs[:, which]
    if not varies(b):
        a.note("Distribution unavailable. There is no measurable variation in the chosen coefficient.")
        return
    # Shrink the number of bins for a small spread on a very large offset.
    # Explicit edges avoid a division by an almost zero range in histogram.
    edges = np.unique(np.linspace(np.min(b), np.max(b), min(64, int(np.sqrt(n))) + 1))
    if len(edges) < 3 or not np.isfinite(edges).all():
        a.note("Histogram unavailable at this numerical scale. Rescale the response.")
    else:
        counts, _ = np.histogram(b, bins=edges)
        a.plot(
            "Bootstrap distribution",
            p.labels[which],
            "Refits",
            [series(p.labels[which], "hist", (edges[:-1] / 2 + edges[1:] / 2), counts, edges[:-1], edges[1:])],
            legend=False,
            subtitle=p.labels[which] + f" · {n} usable draws",
        )
    if p.p < 2:
        return
    j = other - 1 if other else (which + 1) % p.p
    c = coefs[:, j]
    if not varies(c):
        a.note("Joint plot unavailable. There is no measurable variation in the second coefficient.")
        return
    r = np.corrcoef(b, c)[0, 1]
    caption = f"{n} paired estimates" + (f" · r = {r:.3g}" if np.isfinite(r) else "")
    a.plot(
        "Bootstrap joint estimates",
        p.labels[which],
        p.labels[j],
        [
            series("Refit", "points", b, c, pointRadius=1.5 if n > 1000 else 2),
            series("Original", "points", [p.beta[which]], [p.beta[j]], paint=1, pointRadius=4.5),
        ],
        legend=True,
        subtitle=caption,
    )
    a.note(
        "Each point pairs two free coefficients from the same refit. The correlation describes these estimates, not the original observations."
    )


def bootstrap(a, p):
    scheme = a.opt("curveBootstrap", "none")
    if scheme == "none":
        return
    total = a.int("curveDraws", 1000, 200, 5000)
    mode = a.opt("curveEnvelope", "pointwise")
    paired = a.opt("curveUnits", "independent") == "rows"
    which = a.int("curveCoefficient", 1, 1, 40) - 1
    other = a.int("curveJoint", 0, 0, 40)
    require(
        not a.opt("absolute", False) or p.known, "Supply the measurement SD column for absolute uncertainty."
    )
    require(p.loss == "linear", "Bootstrap refits require ordinary least squares.")
    require(p.regular, "Bootstrap refits require an identified model away from parameter limits.")
    require(not p.known or scheme == "normal", "Choose Gaussian simulation to use known measurement SD.")
    magnitude = max(np.max(np.abs(t.y / t.scale)) for t in p.data)
    require(
        p.known or np.max(np.abs(p.errors)) > 64 * np.finfo(float).eps * magnitude,
        "Estimating the error distribution requires nonzero residual variation.",
    )
    require(which < p.p, f"Choose a free coefficient from 1 to {p.p} for the histogram.")
    require(
        0 <= other <= p.p and other != which + 1,
        "Choose a different second coefficient, or zero for automatic pairing.",
    )
    require(
        not paired or scheme in ("pairs", "wild", "replicates"),
        "For paired rows choose wild, resample observations, or within each X.",
    )
    require(
        total * a.alpha * 0.5 >= 1,
        "Increase the number of refits or lower the confidence level. Each tail needs at least one observation.",
    )
    design = None if np.any(np.isfinite(p.low) | np.isfinite(p.high)) else p.linear_design()
    if design is not None:
        require(
            p.n * p.p * p.p * total <= 300_000_000, "Use fewer rows, coefficients or refits for this bootstrap."
        )
    else:
        require(
            p.n * p.p * total <= 25_000_000 and (p.p + 1) * len(p.data) * total <= 120_000,
            "Reduce the number of refits, observations, curves or free coefficients.",
        )
    requests = a.opt("curveReadings", {}).get("targets", [])
    require(len(requests) * len(p.data) * total <= 80000, "Use fewer derived values, curves or refits.")
    require(
        mode == "none" or len(p.data) * total <= 40000, "Use fewer refits or choose no bootstrap mean band."
    )
    rng = np.random.default_rng(a.seed)
    draw = sampler(p, scheme, paired, rng)
    fit = refitter(p, design)
    statuses = Counter()
    values = []
    raw = []
    with np.errstate(all="ignore"):
        for j in range(total):
            ix, noise = draw()
            try:
                status, beta = fit(ix, noise)
            except ERRORS:
                status, beta = "Fit failed", None
            statuses[status] += 1
            if beta is not None:
                values.append(beta)
            if a.opt("curveSamples", False):
                raw.append([j + 1, status, *(beta if beta is not None else [None] * p.p)])
        n = len(values)
        valid = valid_count(a, n, total)
        a.table(
            "Bootstrap refits",
            [
                "Scheme",
                "Sampling",
                "Seed",
                "Requested",
                "Usable",
                "At bound",
                "Unidentified",
                "Too few observations",
                "Failed",
                "Intervals",
            ],
            [
                [
                    SCHEMES[scheme],
                    "Paired rows" if paired else "Independent",
                    a.seed,
                    total,
                    n,
                    statuses["At bound"],
                    statuses["Unidentified fit"],
                    statuses["Insufficient observations"],
                    statuses["Fit failed"],
                    "Reported" if valid else "Withheld",
                ]
            ],
        )
        a.note("Bootstrap · " + NAMES[scheme])
        if scheme == "normal":
            a.note(
                "Simulation uses the supplied absolute SD."
                if p.known
                else "Simulation uses √(weighted RSS / residual df) times the observation scale."
            )
        if paired:
            a.note(
                "Each worksheet row is an independent unit. Measurements on one row use the same draw or random sign. Missing responses in a resampled row stay missing. Classical intervals and tests retain their original independence assumptions."
            )
        elif len(p.data) > 1:
            a.note(
                "Curves are resampled independently. The joint fit retains the original shared parameters and fixed constraints."
            )
        if a.opt("curveWeights", "equal") != "equal":
            a.note(
                "The bootstrap conditions on observed scale factors. Observation resampling moves each weight with its corresponding response."
            )
        if total * a.alpha / 2 < 10:
            a.note(
                "Fewer than ten draws are expected in each confidence tail. Use more refits for greater numerical stability."
            )
        if statuses["At bound"]:
            a.note(
                "Refits reaching a parameter bound are retained and counted among usable draws. Interpret intervals near active constraints cautiously."
            )
        if design is None:
            a.note(
                "Nonlinear refits start from the fitted coefficients. Local optima or interchangeable components can distort uncertainty."
            )
        if n < total:
            a.note(
                f"{total - n} refits omitted. Inspect Bootstrap refits. Intervals require at least 90% usable draws and one expected draw per tail."
            )
        if not valid:
            a.note(
                "Bootstrap intervals withheld. Check identifiability, data coverage and the number of refits."
            )
        if raw:
            a.table("Individual refits", ["Draw", "Status", *p.labels], raw)
        headers = ["Estimate", "Usable", "Median", "Bias", "Bootstrap SE", *ci_header(a.level), "Status"]
        coefs = np.asarray(values).reshape(n, p.p)
        estimates = [
            [j + 1, label, *summary(a, p.beta[j], coefs[:, j], total)] for j, label in enumerate(p.labels)
        ]
        a.table("Bootstrap parameters", ["No.", "Free coefficient", *headers], estimates)
        a.table(
            "Bootstrap intervals",
            ["Coefficient", "Estimate", "SE", *ci_header(a.level)],
            [[row[i] for i in [1, 2, 6, 7, 8]] for row in estimates],
        )
        a.note(
            "Bootstrap parameter intervals are pointwise percentiles. Bias is the draw mean minus the original estimate. Shared coefficients are listed once. Fixed coefficients are held constant."
        )
        if not valid:
            return
        params = np.array([p.unpack(beta) for beta in coefs])
        bands(a, p, params, total, mode)
        distributions(a, p, coefs, which, other)
        joint_readings(a, p, params, headers, total)
