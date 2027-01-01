"""Refit after removing one observation, one row or one predictor level at a time."""

from dataclasses import replace
import numpy as np
from core import category_label, require, series
from curve_bootstrap import METHODS as JOINT

METHODS = (*JOINT, "fit_series")
UNITS = {
    "reading": "Observation",
    "row": "Worksheet row",
    "level": "Distinct X",
}
LIMIT = 600
GUIDE = {
    "units": "Leave out one fitted observation in fit order (reading), one worksheet row across all responses (row), or all equal X values across all responses (level). Rows and levels are sorted. For fit_series choose one seriesReview. Means count as one observation.",
    "scope": "Refit one ordinary least-squares model per case. Parameter constraints, shared terms and observation weights are preserved. Starts use only retained data or explicit settings. A candidate comparison uses reviewCurve, or the unique leader. Model selection on the full sample makes predictive checks exploratory.",
    "outputs": "Use omitCase for the one-based omission to display, zero for largest scaled prediction shift. Use omitParameter for a one-based free coefficient, zero for the largest change in full-fit SE units. Tables include original row and curve, every coefficient change and extrapolations. Failed cases stay visible. Incomplete runs have no pooled scores.",
    "limits": "At most 600 omissions, 4,000 fitted readings and 2,400,000 observation by parameter by omission combinations.",
}


def register(c, aliases, methods, select, number):
    c.update(
        curveOmit=select("Leave one out", "none=Off|" + "|".join(f"{k}={v}" for k, v in UNITS.items())),
        omitCase=number("Case to inspect", 0, 0, LIMIT, 1),
        omitParameter=number("Parameter to inspect", 0, 0, 40, 1),
    )
    c["curveOmit"]["guide"] = GUIDE
    for key in METHODS:
        controls = methods[key]["controls"]
        begin = controls.index("fitChecks") + 1
        controls[begin:begin] = ["curveOmit", "omitCase", "omitParameter"]
        aliases[key] = (
            aliases.get(key, "")
            + " leave one out PRESS refit case deletion exact sensitivity influential observation validation"
        )


def partition(p, unit):
    """Case membership is based on the actual fitted inputs, including duplicate Xs."""
    x = np.concatenate([t.x for t in p.data])
    rows = np.concatenate(
        [t.rows if t.rows is not None else np.arange(1, len(t.x) + 1) for t in p.data]
    ).astype(int)
    names = [t.name for t in p.data for _ in t.x]
    if unit == "reading":
        ids = np.arange(p.n)
        labels = [f"{name} · row {r} · #{j + 1}" for j, (name, r) in enumerate(zip(names, rows))]
    elif unit == "row":
        levels, ids = np.unique(rows, return_inverse=True)
        labels = [f"Row {r}" for r in levels]
    else:
        levels, ids = np.unique(x, return_inverse=True)
        labels = ["X = " + category_label(float(v)) for v in levels]
    return x, rows, names, ids.ravel(), labels


def predict(p, ids, case):
    from fit import Problem

    data = []
    beyond = np.zeros(p.n, dtype=np.int8)
    start = 0
    for t in p.data:
        ix = slice(start, start + len(t.x))
        keep = ids[ix] != case
        start += len(t.x)
        x, y = t.x[keep], t.y[keep]
        require(len(x) >= 2 and np.ptp(x) > 0, "Too little variation in " + t.name)
        beyond[ix] = np.where(t.x < x.min(), -1, np.where(t.x > x.max(), 1, 0))
        data.append(replace(t, x=x, y=y, scale=t.scale[keep], rows=None))
    # Derive fresh starting values from the training subset. Never use the
    # fitted full-data coefficients to initialize a predictive check.
    fit = Problem(p.source, data, p.mode, formula=p.formula, share=list(p.shared)).solve(max_evaluations=350)
    require(not fit.at_limit, "Parameter at a bound")
    require(fit.regular, "Unidentified or poorly conditioned fit")
    pred = np.concatenate([fit.fn(t.x, *beta) for t, beta in zip(p.data, fit.params)])
    require(pred.shape == (p.n,) and np.isfinite(pred).all(), "Undefined prediction")
    return fit.beta, pred, beyond


def compare(a, p, chosen, params, ids, labels):
    refit = p.unpack(params)
    lines = []
    n = len(p.data)
    start = 0
    label = f"Case {chosen + 1} · " + labels[chosen]
    for i, (t, b, c) in enumerate(zip(p.data, p.params, refit)):
        test = ids[start : start + len(t.x)] == chosen
        start += len(t.x)
        x = np.linspace(t.x.min(), t.x.max(), 241)
        with np.errstate(all="ignore"):
            full = p.fn(x, *b)
            reduced = p.fn(x, *c)
        if not (np.isfinite(full).all() and np.isfinite(reduced).all()):
            a.note(
                "The displayed omission curve is undefined between observations. See the table for fitted values at observed X."
            )
            return
        lines.append(series(t.name if n > 1 else "Full fit", "line", x, full, paint=i))
        if n == 1 and a.opt("showData", True):
            lines.append(series("Retained", "points", t.x[~test], t.y[~test], paint=0, pointRadius=2.5))
        lines.append(
            series(
                ("Refit · " + t.name) if n > 1 else "Refitted",
                "dash",
                x,
                reduced,
                paint=n + i if n <= 4 else i,
                continueSeries=n > 4,
            )
        )
        if test.any():
            lines.append(
                series(
                    "Left out",
                    "points",
                    t.x[test],
                    t.y[test],
                    paint=i if n > 1 else 2,
                    pointRadius=4.5,
                    continueSeries=n > 1,
                )
            )
    a.plot(
        "Omitted fit",
        a.names[0],
        p.data[0].name if n == 1 else "Response",
        lines,
        legend=n <= 9,
        subtitle=label[:120],
    )
    a.note(
        "In Omitted fit, solid lines use all readings. Dashed lines refit without the marked observations. "
        + label
        + "."
    )


def charts(a, p, chosen, parameter, ok, params, shifts, ids, labels, x, y, test, extrapolations):
    order = np.flatnonzero(ok) + 1
    compare(a, p, chosen, params[chosen], ids, labels)
    a.plot(
        "Refit influence",
        "Omission",
        "RMS scaled shift",
        [
            series("Cases", "stem", order, shifts[ok]),
            series("Displayed", "points", [chosen + 1], [shifts[chosen]], paint=1),
        ],
        legend=False,
        subtitle="Change in fitted values at all original X",
    )
    delta = params[:, parameter] - p.beta[parameter]
    line = [1, len(labels)]
    a.plot(
        "Parameter change",
        "Omission",
        "Change in " + p.labels[parameter],
        [
            series("Cases", "stem", order, delta[ok]),
            series("Displayed", "points", [chosen + 1], [delta[chosen]], paint=1),
            series("Zero", "dash", line, [0, 0], paint=2),
        ],
        legend=False,
        subtitle="Refit − full estimate",
    )
    good = ok[ids]
    interior = (extrapolations == 0) & good
    exterior = (extrapolations != 0) & good

    def points(xx, yy):
        return [
            series(name, "points", xx[mask], yy[mask], paint=j)
            for j, (name, mask) in enumerate([("Within X range", interior), ("Beyond X range", exterior)])
            if mask.any()
        ]

    error = y - test
    a.plot(
        "Left-out errors",
        a.names[0],
        "Observed − predicted",
        points(x, error) + [series("Zero", "dash", [x.min(), x.max()], [0, 0], paint=2)],
        legend=bool(exterior.any()),
    )
    bounds = [min(y[good].min(), test[good].min()), max(y[good].max(), test[good].max())]
    a.plot(
        "Left-out predictions",
        "Left-out prediction",
        "Observed",
        points(test, y) + [series("Equality", "dash", bounds, bounds, paint=2)],
        legend=bool(exterior.any()),
    )


def omitted(a, p):
    unit = a.choice("curveOmit", "none", ("none", *UNITS))
    if unit == "none":
        return
    require(p.loss == "linear", "Choose least squares to use omission diagnostics.")
    if not p.regular:
        a.note("Omission diagnostics require a full-rank least-squares fit away from parameter limits.")
        return
    x, rows, names, ids, labels = partition(p, unit)
    total = len(labels)
    require(
        2 <= total <= LIMIT and p.n <= 4000 and p.n * p.p * total <= 2400000,
        "Use 2–600 omissions, up to 4,000 observations and 2,400,000 observations × free coefficients × omissions. Try leaving out one X at a time.",
    )
    chosen = a.int("omitCase", 0, 0, LIMIT) - 1
    parameter = a.int("omitParameter", 0, 0, 40) - 1
    require(chosen < total, f"Choose an omission number from 1 to {total}, or 0 for automatic.")
    require(parameter < p.p, f"Choose a free coefficient from 1 to {p.p}, or 0 for automatic.")
    y = np.concatenate([t.y for t in p.data])
    scale = np.concatenate([t.scale for t in p.data])
    full = np.concatenate([p.fn(t.x, *beta) for t, beta in zip(p.data, p.params)])
    eps = 64 * np.finfo(float).eps
    variance = 1.0 if p.known else p.rss / p.df
    norm = p.known or (variance > 0 and p.rss > eps**2 * np.sum((y / scale) ** 2))
    test = np.full(p.n, np.nan)
    beyond = np.zeros(p.n, dtype=np.int8)
    params = np.full((total, p.p), np.nan)
    summary = []
    shift = np.full(total, np.nan)
    for i, label in enumerate(labels):
        take = ids == i
        n = int(take.sum())
        try:
            with np.errstate(all="ignore"):
                beta, fitted, direction = predict(p, ids, i)
                diff = (fitted - full) / scale
                rss = diff @ diff
                res = y[take] - fitted[take]
                rmse = np.sqrt(np.mean(res**2))
                require(
                    np.isfinite(rss) and np.isfinite(rmse) and np.isfinite((res / scale[take]) ** 2).all(),
                    "Nonfinite differences. Rescale the data.",
                )
                distance = rss / (p.p * variance) if norm else None
        except (ValueError, RuntimeError, ArithmeticError, np.linalg.LinAlgError) as error:
            summary.append([i + 1, label, n, None, None, None, None, str(error)[:160]])
            continue
        shift[i] = np.sqrt(rss / p.n)
        params[i] = beta
        test[take] = fitted[take]
        beyond[take] = direction[take]
        summary.append(
            [i + 1, label, n, int(np.count_nonzero(direction[take])), rmse, shift[i], distance, "OK"]
        )
    ok = np.isfinite(shift)
    good = ok[ids]
    a.table(
        "Omission cases",
        ["Case", "Left out", "N", "Beyond X", "RMSE", "Scaled shift", "Distance", "Status"],
        summary,
    )
    error = y - test
    press = error / scale
    ranges = {-1: "Below", 0: "Inside", 1: "Above"}
    a.table(
        "Left-out readings",
        [
            "Case",
            "Response",
            "Fit order",
            "Row",
            "X",
            "Observed",
            "Full fit",
            "Left-out fit",
            "Error",
            "Scaled error",
            "Range",
        ],
        [
            [
                ids[j] + 1,
                names[j],
                j + 1,
                rows[j],
                x[j],
                y[j],
                full[j],
                test[j],
                error[j],
                press[j],
                ranges[beyond[j]] if good[j] else "Unavailable",
            ]
            for j in range(p.n)
        ],
    )
    stats = (
        [np.sqrt(np.mean(error**2)), np.mean(np.abs(error)), np.mean(error), press @ press]
        if ok.all()
        else [None] * 4
    )
    a.table(
        "Omission summary",
        ["Unit", "Cases", "Complete", "Scored", "Beyond X", "RMSE", "MAE", "Mean error", "Scaled PRESS"],
        [[UNITS[unit], total, int(ok.sum()), int(good.sum()), int(np.count_nonzero(beyond)), *stats]],
    )
    a.note(
        "Each omission removes one "
        + UNITS[unit].lower()
        + ". Every refit uses fresh training starts or the supplied starts, the same parameter rules and the retained observation weights. Source data stay unchanged."
    )
    a.note(
        "Errors are observed minus predicted. Predictive scores weight each fitted reading equally in response units. Scaled PRESS sums squared errors divided by the squared observation scales. Beyond X counts predictions outside that response’s retained X range."
    )
    a.note(
        "Scaled shift is the root mean square change in fitted values over all original readings after division by their observation scales. Distance divides the sum of those squared changes by the number of free parameters and the full-fit residual variance (one for known SD). This matches Cook’s distance for a single deletion in ordinary linear regression."
    )
    a.note(
        "Keep dependent observations together. Automatic choices highlight sensitivity. These results do not identify observations to remove."
    )
    if unit == "level":
        a.note("All observations with identical numeric X are left out together across the fitted responses.")
    if unit == "row":
        a.note("All included response values from a worksheet row are left out together.")
    if not norm:
        a.note(
            "The residual variance is effectively zero. Scaled shifts are available without normalized distances."
        )
    if not ok.all():
        a.note(
            "Some omissions could not be scored. The table retains each failure and no pooled prediction scores are reported. Plots use completed cases."
        )
    if not ok.any():
        return
    delta = params - p.beta
    if chosen < 0:
        chosen = int(np.nanargmax(shift))
    se = np.sqrt(np.maximum(0, np.diag(p.cov))) if p.cov is not None and norm else np.zeros(p.p)
    if parameter < 0:
        if np.all(se > 0):
            parameter = int(np.argmax(np.max(np.abs(delta[ok]), axis=0) / se))
        else:
            parameter = 0
            a.note(
                "Full-fit standard errors are unavailable for choosing a parameter. The first free coefficient is shown."
            )
    a.table(
        "Omission changes",
        ["Case", "Left out", *p.labels],
        [[i + 1, labels[i], *delta[i]] for i in range(total)],
    )
    a.note(
        "Coefficient changes are refit minus full. Fixed coefficients stay fixed. Shared coefficients appear once."
    )
    if not ok[chosen]:
        a.note(f"Case {chosen + 1} is unavailable. Choose a completed omission for the comparison plots.")
        return
    details = []
    for j, key in enumerate(p.labels):
        worst = int(np.nanargmax(np.abs(delta[:, j])))
        details.append(
            [
                key,
                p.beta[j],
                chosen + 1,
                params[chosen, j],
                delta[chosen, j],
                delta[chosen, j] / se[j] if se[j] > 0 else None,
                worst + 1,
                delta[worst, j],
            ]
        )
    a.table(
        "Omission coefficients",
        ["Parameter", "Full", "Case", "Refit", "Change", "Change / SE", "Largest case", "Largest change"],
        details,
    )
    charts(a, p, chosen, parameter, ok, params, shift, ids, labels, x, y, test, beyond)
