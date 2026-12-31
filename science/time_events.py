"""Time-to-event summaries. Times precede censoring in tied risk sets."""

import numpy as np
from itertools import combinations
from scipy import stats
from core import method, require, adjust, series, ci_header
import event_comparisons as comparisons

SURV = "Survival"
SETUP = "Time, event (1) or right-censored (0), then up to six grouping factors. Every observed combination defines a curve."


def read(a):
    t, status, *rest = a.complete(text=range(2, a.k), minimum=2)
    require(
        np.isin(status, [0, 1]).all() and np.all(t >= 0),
        "Use nonnegative times and event indicators of 0 or 1.",
    )
    groups, names = a.group_labels(rest, 2, len(t))
    require(len(names) <= 20, "Use up to 20 survival groups.")
    return t, status, groups, names


def life(times, events):
    x, inv, total = np.unique(times, return_inverse=True, return_counts=True)
    d = np.bincount(inv, weights=events).astype(int)
    n = len(times) - np.r_[0, np.cumsum(total[:-1])]
    c = total - d
    fraction = d / n
    green = np.divide(d, n.astype(float) * (n - d), out=np.zeros(len(n)), where=n > d)
    return x, n, d, c, np.cumprod(1 - fraction), green


def risk_table(name, x, n, d, c):
    return dict(name=name, points=np.column_stack([x, n, d, c]).tolist())


def intervals(s, g, z):
    sel = (s > 0) & (s < 1)
    margin = np.zeros_like(s)
    margin[sel] = z * np.sqrt(g[sel]) / abs(np.log(s[sel]))
    return s ** np.exp(np.clip(margin, 0, 500)), s ** np.exp(-margin)


def step_data(x, values, start):
    X = np.r_[0, np.repeat(x, 2)]
    y = np.r_[np.repeat(np.r_[start, values[:-1]], 2), values[-1]]
    return X, y


@method(
    "survival",
    "Kaplan–Meier & log-rank",
    SURV,
    "survival",
    SETUP,
    [
        "eventView",
        "curveCI",
        "censorTicks",
        "confidence",
        "survivalTimes",
        "timePercentiles",
        "reverseKM",
        "weighting",
        "fhEarly",
        "fhLate",
        "scoreTrend",
        "survivalScores",
        "pairSurvival",
        "adjust",
        "hazardRatio",
        "ties",
    ],
    2,
    8,
)
def survival(a):
    t, status, groups, names = read(a)
    z = stats.norm.ppf(1 - a.alpha / 2)
    lines = []
    table = []
    summary = []
    risks = []
    risk = []
    hazards = []
    points = comparisons.numeric_list(a, "survivalTimes")
    probs = comparisons.numeric_list(a, "timePercentiles", 12, 0.0001, 99.9999)
    if not len(probs):
        probs = [25, 50, 75]
    reverse = a.opt("reverseKM", False)
    estimates, percentiles, follow_lines, follow_pct, follow_rows = [], [], [], [], []
    mode = a.opt("eventView", "survival")
    step_ci = bool(a.opt("curveCI", False))
    show_ticks = a.opt("censorTicks", True)
    ticks = np.linspace(0, max(t), 6) if max(t) > 0 else [0.0]
    for i, name in enumerate(names):
        times = t[groups == name]
        event = status[groups == name]
        x, n, d, c, s, g = life(times, event)
        green = np.cumsum(g)
        lo, hi = intervals(s, green, z)
        estimates.extend(comparisons.readings(name, points, x, n, d, c, s, green, lo, hi))
        percentiles.extend(comparisons.quantiles(name, x, s, lo, hi, probs))
        if reverse:
            f, green_f = comparisons.reversed_curve(n, d, c)
            lf, hf = intervals(f, green_f, z)
            follow_pct.extend(comparisons.quantiles(name, x, f, lf, hf, probs))
            follow_rows.extend([[name, *r] for r in zip(x, n - d, c, f, lf, hf)])
            if step_ci:
                xx, yy = step_data(x, f, 1)
                follow_lines.append(
                    series(name, "band", xx, yy, step_data(x, lf, 1)[1], step_data(x, hf, 1)[1], paint=i)
                )
            else:
                follow_lines.append(series(name, "step", np.r_[0, x], np.r_[1, f], paint=i))
        median = comparisons.first_crossing(x, s, 0.5)
        if median is None:
            median = "Not reached"
        summary.append([name, len(times), int(sum(event)), int(len(times) - sum(event)), median])
        table.extend([[name, *row] for row in zip(x, n, d, c, s, s * np.sqrt(green), lo, hi)])
        risk.append(risk_table(name, x, n, d, c))
        risks.append([name, *[int((times >= v).sum()) for v in ticks]])
        start = 1
        values = s
        if mode == "event":
            start = 0
            values = 1 - s
            lo, hi = 1 - hi, 1 - lo
        elif mode == "nelson":
            start = 0
            values = np.cumsum(d / n)
            se = np.sqrt(np.cumsum(d / n**2))
            lo = np.maximum(0, values - z * se)
            hi = values + z * se
            hazards.extend([[name, *row] for row in zip(x, values, se, lo, hi)])
        if step_ci:
            xx, yy = step_data(x, values, start)
            _, lower = step_data(x, lo, start)
            _, upper = step_data(x, hi, start)
            lines.append(series(name, "band", xx, yy, lower, upper, paint=i))
        else:
            lines.append(series(name, "step", np.r_[0, x], np.r_[start, values], paint=i))
        if show_ticks and (c > 0).any():
            lines.append(series(name, "censor", x[c > 0], values[c > 0], paint=i))
    a.table("Survival summary", ["Group", "N", "Events", "Censored", "Median time"], summary)
    extra = comparisons.compare(a, t, status, groups, names)
    a.table("Event time percentiles", ["Group", "Percentile", "Time", *ci_header(a.level)], percentiles)
    a.note(
        "Event percentiles use the first time survival reaches the threshold. Inverted pointwise limits bound the crossing time. An upper crossing only at zero survival is not reported."
    )
    if estimates:
        a.table(
            "Survival at selected times",
            [
                "Group",
                "Time",
                "At risk",
                "Events to date",
                "Censored to date",
                "Survival",
                "SE",
                *ci_header(a.level),
            ],
            estimates,
        )
        a.note(
            "At selected times, events and censors include the named time. Blank probabilities are beyond the last observation in that group."
        )
    if reverse:
        a.table("Potential follow-up", ["Group", "Percentile", "Time", *ci_header(a.level)], follow_pct)
        a.table(
            "Reverse Kaplan–Meier",
            ["Group", "Time", "At risk after events", "Censored", "Follow-up probability", *ci_header(a.level)],
            follow_rows,
        )
        a.note(
            "Reverse Kaplan–Meier estimates the distribution of potential follow-up. At ties, observed events leave before censoring is counted."
        )
    if hazards:
        a.table("Nelson–Aalen", ["Group", "Time", "Cumulative hazard", "SE", *ci_header(a.level)], hazards)
        a.note(
            "The cumulative hazard sums the events divided by the risk set at each event time. Intervals use a normal approximation with a lower limit of zero."
        )
    a.table("Number at risk", ["Group", *[format(v, ".6g") for v in ticks]], risks)
    a.table(
        "Life table",
        ["Group", "Time", "At risk", "Events", "Censored", "Survival", "SE", *ci_header(a.level)],
        table,
    )
    name, ytitle = {
        "survival": ("Kaplan–Meier", "Survival probability"),
        "event": ("Cumulative events", "Event probability"),
        "nelson": ("Nelson–Aalen", "Cumulative hazard"),
    }[mode]
    a.plot(
        name,
        a.names[0],
        ytitle,
        lines,
        bounds=[0, None, 0, None if hazards else 1],
        risk=risk,
        **({"riskTimes": points.tolist()} if len(points) else {}),
        **({"medians": [r[-1] if r[-1] != "Not reached" else None for r in summary]} if not hazards else {}),
        legend=len(names) <= 9,
    )
    a.note(
        "Right-censored data. At-risk counts precede each time. Events precede censoring at ties. Pointwise survival limits use Greenwood variance on the log–log scale."
    )
    if extra:
        a.plot(**extra)
    if reverse:
        a.plot(
            "Potential follow-up",
            a.names[0],
            "Follow-up probability",
            follow_lines,
            bounds=[0, None, 0, 1],
            legend=len(names) <= 9,
        )
    if show_ticks:
        a.note("Tick marks indicate censoring. Tied censors share a mark.")
    if mode == "event":
        a.note("The plotted event probability is 1 − survival. For competing events choose Competing risks.")


@method(
    "rmst",
    "Restricted mean survival time",
    SURV,
    "survival",
    SETUP + " Choose an upper limit observed in all groups.",
    ["tau", "confidence", "adjust"],
    2,
    8,
)
def restricted(a):
    t, status, groups, names = read(a)
    maximum = min(np.max(t[groups == g]) for g in names)
    tau = a.number("tau", 0, 0) or maximum
    require(0 < tau <= maximum, "Choose a positive limit no later than the last observation in each group.")
    z = stats.norm.ppf(1 - a.alpha / 2)
    summary = []
    steps = []
    plots = []
    for i, name in enumerate(names):
        selected = groups == name
        x, n, d, c, s, green = life(t[selected], status[selected])
        cut = x < tau
        times = np.r_[0, x[cut], tau]
        values = np.r_[1, s[cut]]
        rectangles = np.diff(times) * values
        total = rectangles.sum()
        remaining = np.cumsum(rectangles[::-1])[::-1][1:]
        se = np.sqrt(np.dot(remaining**2, green[cut]))
        summary.append([name, int(sum(selected)), tau, total, se, total - z * se, total + z * se, tau - total])
        steps.extend([[name, l, h, y, w] for l, h, y, w in zip(times[:-1], times[1:], values, rectangles)])
        plots.append(series(name, "step", times, np.r_[values, values[-1]], paint=i))
    a.table(
        "Restricted means",
        ["Group", "N", "Limit", "RMST", "SE", *ci_header(a.level), "Restricted time lost"],
        summary,
    )
    if len(names) > 1:
        pairs = []
        for r, q in combinations(summary, 2):
            v = r[3] - q[3]
            se = np.hypot(r[4], q[4])
            pairs.append(
                [r[0], q[0], v, se, v - z * se, v + z * se, 2 * stats.norm.sf(abs(v) / se) if se else None]
            )
        vals = [q[-1] for q in pairs if q[-1] is not None]
        adjusted = iter(adjust(vals, a.opt("adjust", "holm"))) if vals else iter([])
        a.table(
            "RMST differences",
            ["First", "Second", "First − second", "SE", *ci_header(a.level), "p", "Adjusted p"],
            [[*q, next(adjusted) if q[-1] is not None else None] for q in pairs],
        )
    a.table("Integrated intervals", ["Group", "Start", "End", "Survival", "Area"], steps)
    a.plot(
        "Restricted survival",
        a.names[0],
        "Survival probability",
        plots,
        bounds=[0, tau, 0, 1],
        legend=len(names) <= 9,
    )
    a.plot(
        "Restricted means",
        "Group",
        a.names[0],
        [series("RMST", "error", np.arange(len(summary)), *[[r[k] for r in summary] for k in (3, 5, 6)])],
        categories=names,
        legend=False,
    )
    a.note(
        "Area under each Kaplan–Meier curve through the same limit. Standard errors integrate Greenwood covariance. Intervals and tests are large-sample normal approximations and group differences assume independence."
    )
    if not a.opt("tau", 0):
        a.note(
            "The automatic limit uses the shortest group follow-up maximum. Specify the limit in advance for planned inference."
        )


@method(
    "competing",
    "Competing risks",
    SURV,
    "competing",
    "Time, event code (0 right censored, 1–12 distinct events) and up to six grouping factors.",
    ["censorTicks"],
    2,
    8,
)
def competing(a):
    t, d, *rest = a.complete(text=range(2, a.k), minimum=2)
    require(
        np.all(t >= 0) and np.all(d == np.floor(d)) and np.all((d >= 0) & (d <= 12)) and np.any(d > 0),
        "Use nonnegative times and integer event codes 0 through 12.",
    )
    groups, names = a.group_labels(rest, 2, len(t))
    codes = np.unique(d[d > 0]).astype(int)
    require(
        len(names) * len(codes) <= 36 and len(names) <= 20 and len(codes) * len(t) <= 180000,
        "Use up to 36 group-by-event curves and 180,000 event-by-time observations.",
    )
    lines = []
    rows = []
    summary = []
    for name in names:
        times = t[groups == name]
        events = d[groups == name]
        x, n, all_events, c, s, _ = life(times, (events != 0).astype(float))
        prev = np.r_[1, s[:-1]]
        ordering = np.searchsorted(x, times)
        for code in codes:
            counts = np.bincount(ordering, weights=(events == code).astype(float), minlength=len(x)).astype(int)
            f = np.cumsum(prev * counts / n)
            label = str(name) + " · " + str(code) if rest else "Event " + str(code)
            i = len(summary)
            lines.append(series(label, "step", np.r_[0, x], np.r_[0, f], paint=i))
            if a.opt("censorTicks", True) and (c > 0).any():
                lines.append(series(label, "censor", x[c > 0], f[c > 0], paint=i))
            rows.extend([[name, code, *r] for r in zip(x, n, counts, all_events, c, s, f)])
            summary.append([name, code, len(times), int(sum(counts)), x[-1], f[-1]])
    a.table("Incidence summary", ["Group", "Event", "N", "Cases", "Last observed time", "Incidence"], summary)
    a.table(
        "Aalen–Johansen estimates",
        [
            "Group",
            "Event",
            "Time",
            "At risk",
            "Events of type",
            "All events",
            "Censored",
            "Event-free",
            "Cumulative incidence",
        ],
        rows,
    )
    a.plot(
        "Cumulative incidence",
        a.names[0],
        "Event probability",
        lines,
        bounds=[0, None, 0, 1],
        legend=len(names) * len(codes) <= 9,
    )
    a.note(
        "Aalen–Johansen cumulative incidence for mutually exclusive first events. Each event type contributes its own hazard weighted by survival immediately before the event time. Tied events precede censoring."
    )


def hazard_regression(a):
    from statsmodels.duration.hazard_regression import PHReg
    import statsmodels

    a.out["software"]["statsmodels"] = statsmodels.__version__
    mode = a.opt("coxData", "simple")
    strata = mode in {"stratified", "delayed_strata"}
    delayed = mode in {"delayed", "delayed_strata"}
    start = 2 + int(strata) + int(delayed)
    require(a.k > start, "Choose the event data columns before at least one numeric predictor.")
    t, event, *cols = a.complete(text=[2 + int(delayed)] if strata else [], minimum=6)
    entry = cols.pop(0) if delayed else None
    groups = cols.pop(0) if strata else np.repeat("All", len(t))
    names = a.names[start:]
    levels = list(dict.fromkeys(groups))
    require(
        len(levels) <= 20 and all(np.any(event[groups == g] == 1) for g in levels),
        "Use up to 20 strata, each with events.",
    )
    require(
        len(t) <= 30000 and np.isin(event, [0, 1]).all() and sum(event) > len(cols) and np.all(t >= 0),
        "Use up to 30,000 observations, nonnegative times, 0/1 events and more events than predictors.",
    )
    if delayed:
        require(
            np.all((entry < t) & (entry >= 0)),
            "Entry time must be nonnegative and strictly before the observation time.",
        )
    data = np.column_stack(cols)
    # Centering the predictors does not change hazard ratios and gives a
    # meaningful baseline for the plotted survival function.
    center = data.mean(0)
    data = data - center
    require(np.linalg.matrix_rank(data) == len(cols), "Remove constant or linearly dependent predictors.")
    ties = a.choice("ties", "efron", ["efron", "breslow"])
    try:
        model = PHReg(t, data, status=event, entry=entry, strata=groups if strata else None, ties=ties)
        r = model.fit(disp=False)
    except (ValueError, np.linalg.LinAlgError, ZeroDivisionError):
        raise ValueError("The hazard ratios cannot be estimated. Check variation and event counts.") from None
    require(
        np.isfinite(r.params).all()
        and np.isfinite(r.bse).all()
        and np.max(abs(model.score(r.params))) < 1e-4 * max(1, np.linalg.norm(data, ord=np.inf)),
        "Unstable fit. Check covariates and event counts.",
    )
    limits = np.exp(r.conf_int(alpha=a.alpha))
    hr = np.exp(r.params)
    require(
        np.isfinite(limits).all() and np.max(limits) < 1e100 and np.min(limits) > 0,
        "Hazard ratios are unstable. Check separation and covariate scales.",
    )
    a.table(
        "Cox model",
        ["Term", "Coefficient", "SE", "Hazard ratio", *ci_header(a.level), "p"],
        [
            [name, b, s, ratio, *ci, p]
            for name, b, s, ratio, ci, p in zip(names, r.params, r.bse, hr, limits, r.pvalues)
        ],
    )
    a.plot(
        "Hazard ratios",
        "Covariate",
        "Hazard ratio",
        [series("HR", "error", np.arange(len(names)), hr, limits[:, 0], limits[:, 1])],
        categories=names,
        horizontal=True,
        legend=False,
        rules=[["y", 1, ""]],
    )
    ll0 = model.loglike(np.zeros(len(cols)))
    statistic = 2 * (r.llf - ll0)
    a.table(
        "Partial likelihood",
        ["N", "Events", "Strata", "Log likelihood", "LR χ²", "df", "p", "AIC"],
        [
            [
                len(t),
                int(sum(event)),
                len(levels),
                r.llf,
                statistic,
                len(cols),
                stats.chi2.sf(statistic, len(cols)),
                2 * (len(cols) - r.llf),
            ]
        ],
    )
    a.table("Reference covariates", ["Covariate", "Mean"], zip(names, center))
    weights = np.exp(data @ r.params)
    require(np.isfinite(weights).all(), "Check predictor scaling.")
    lines = []
    rows = []
    for i, level in enumerate(levels):
        use = groups == level
        x = t[use]
        d = event[use]
        scores = weights[use]
        failures, counts = np.unique(x[d == 1], return_counts=True)
        order = np.argsort(x)
        n = np.searchsorted(x[order], failures, side="left")
        denominator = np.cumsum(scores[order][::-1])[::-1][n]
        if delayed:
            origin = entry[use]
            order = np.argsort(origin)
            # PHReg allows subjects to join the risk set on an event time.
            unknown = np.searchsorted(origin[order], failures, side="right")
            denominator -= np.r_[np.cumsum(scores[order][::-1])[::-1], 0][unknown]
        require(np.all(denominator > 0), "Empty or unstable weighted risk set.")
        hazard = np.cumsum(counts / denominator)
        prob = np.exp(-hazard)
        rows.extend([[level, *vals] for vals in zip(failures, counts, hazard, prob)])
        lines.append(series(level, "step", np.r_[0, failures], np.r_[1, prob], paint=i))
    a.table("Survival at mean covariates", ["Stratum", "Time", "Events", "Cumulative hazard", "Survival"], rows)
    a.plot(
        "Survival at mean covariates",
        a.names[0],
        "Survival probability",
        lines,
        bounds=[0, None, 0, 1],
        legend=len(levels) > 1,
    )
    if a.opt("schoenfeld", False):
        residuals = np.asarray(r.schoenfeld_residuals)
        valid = (event == 1) & np.isfinite(residuals).all(1)
        if valid.any():
            a.table(
                "Schoenfeld residuals",
                ["Time", "Stratum", *names],
                [[x, g, *vals] for x, g, vals in zip(t[valid], groups[valid], residuals[valid])],
            )
            for j, name in enumerate(names):
                a.plot(
                    "Schoenfeld · " + name,
                    a.names[0],
                    "Residual",
                    [series(name, "points", t[valid], residuals[valid, j])],
                    rules=[["y", 0, ""]],
                    legend=False,
                )
            a.note(
                "Schoenfeld residuals are unscaled. Inspect trends against time when evaluating proportional hazards."
            )
    a.note(
        "Hazard ratios are per unit increase with other covariates fixed. The model assumes proportional hazards. Ties use "
        + ties.title()
        + " handling. Reference survival uses Breslow cumulative hazard at the pooled covariate means."
    )
