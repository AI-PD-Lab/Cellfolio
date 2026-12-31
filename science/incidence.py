"""Cumulative incidence and tests for mutually exclusive first events.

Gray, Annals of Statistics 16:1141-1154 (1988), doi:10.1214/aos/1176350951.
The covariance integral is evaluated backwards, using future increments of
the compensator at each failure time. No individual-expanded risk sets.
"""

from __future__ import annotations
from itertools import combinations
import numpy as np
from scipy import stats
from core import require, series, ci_header, adjust
from event_comparisons import chisq, numeric_list


def ratio(a, b):
    return np.divide(a, b, out=np.zeros(np.broadcast_shapes(np.shape(a), np.shape(b))), where=b != 0)


def gray_components(time, event, group, levels, code, rho=0):
    """K-sample score and full covariance, with tied failures grouped."""
    at = np.unique(time[event > 0])
    k = len(levels)
    if not len(at) or not np.any(event == code):
        return np.zeros(k), np.zeros((k, k))
    n = np.empty((len(at), k))
    failures = np.zeros_like(n)
    target = np.zeros_like(n)
    for j, g in enumerate(levels):
        here = group == g
        n[:, j] = here.sum() - np.searchsorted(np.sort(time[here]), at)
        for out, which in ((failures, event > 0), (target, event == code)):
            out[:, j] = np.bincount(np.searchsorted(at, time[here & which]), minlength=len(at))
    other = failures - target
    surv = np.cumprod(ratio(n - failures, n), axis=0)
    prior = np.vstack([np.ones(k), surv[:-1]])
    h = ratio(n, prior)
    inc = np.cumsum(ratio(target, h), axis=0)
    remainder = np.vstack([np.ones(k), 1 - inc[:-1]])
    augmented = h * remainder
    overall = h.sum(axis=1)
    events = target.sum(axis=1)
    delta = ratio(events, overall)
    null_cdf = np.cumsum(delta)
    left = np.maximum(0, np.r_[1, 1 - null_cdf[:-1]])
    weights = left**rho
    scores = weights @ (target - augmented * ratio(events, augmented.sum(1))[:, None])
    v = np.zeros((k, k))
    ahead = np.zeros_like(v)
    # A block of at most 512 time points keeps temporary matrices bounded
    # for long follow-up and many groups.
    for stop in range(len(at), 0, -512):
        sl = slice(max(stop - 512, 0), stop)
        hi = h[sl]
        cross = hi[:, :, None] * (np.eye(k)[None, :, :] - ratio(hi, overall[sl, None])[:, None, :])
        cross *= weights[sl, None, None]
        inc_c = cross * ratio(delta[sl], left[sl])[:, None, None]
        reverse = np.cumsum(inc_c[::-1], axis=0)
        later = np.empty_like(cross)
        later[-1] = ahead
        later[:-1] = ahead + reverse[-2::-1]
        ahead += reverse[-1]
        # Influence of a primary event and of any competing event.
        b = ratio((1 - null_cdf[sl, None]), surv[sl])
        secondary = -later * b[:, None, :]
        primary = cross + later + secondary
        d = events[sl, None]
        available = overall[sl, None] * prior[sl]
        correction = np.where(d > 1, 1 - ratio(d - 1, available - 1), 1)
        var1 = ratio(delta[sl, None] * correction, hi)
        correction = np.where(other[sl] > 1, 1 - ratio(other[sl] - 1, n[sl] - 1), 1)
        var2 = ratio(correction * other[sl], hi**2)
        for mat, var in [(primary, var1), (secondary, var2)]:
            v += np.einsum("tir,tjr,tr->ij", mat, mat, var, optimize=True)
    return scores, (v + v.T) / 2


def gray(time, event, group, levels, code, rho=0, strata=None):
    if strata is None:
        return chisq(*gray_components(time, event, group, levels, code, rho))
    scores = np.zeros(len(levels))
    v = np.zeros((len(levels), len(levels)))
    for s in np.unique(strata):
        take = strata == s
        u, w = gray_components(time[take], event[take], group[take], levels, code, rho)
        scores += u
        v += w
    return chisq(scores, v)


def incidence_variance(n, all_events, cases, previous, estimate):
    """Infinitesimal jackknife variance with multinomial increments at ties.

    The contribution for time u <= t depends on the later incidence
    estimate(t)-estimate(u). Expand that polynomial into running sums.
    """
    base = ratio(all_events, n.astype(float) * (n - all_events))
    a = previous * cases / n**2
    constant = np.cumsum(a * previous * (1 - cases / n) + 2 * a * estimate + base * estimate**2)
    linear = np.cumsum(a + base * estimate)
    return np.maximum(0, constant - 2 * estimate * linear + estimate**2 * np.cumsum(base))


def confidence_bounds(f, se, z):
    # Complementary log-log intervals on the event probability.
    valid = (f > 0) & (f < 1)
    lower = f.copy()
    upper = f.copy()
    neglog = -np.log1p(-f[valid])
    margin = np.minimum(500, z * se[valid] / ((1 - f[valid]) * neglog))
    lower[valid] = -np.expm1(-neglog * np.exp(-margin))
    upper[valid] = -np.expm1(-neglog * np.exp(margin))
    return lower, upper


def corrected(rows, method):
    available = [r[-1] for r in rows if r[-1] is not None]
    values = iter(adjust(available, method)) if available else iter([])
    return [[*row, next(values) if row[-1] is not None else None] for row in rows]


def compare_gray(a, t, d, group, levels, codes, stratum):
    mode = a.opt("grayTest", "none")
    if mode == "none":
        return
    require(len(levels) > 1, "Choose at least two groups to compare cumulative incidence.")
    exponent = a.number("grayPower", 0, 0, 5)
    adjust_method = a.opt("adjust", "holm")
    global_tests = []
    paired = []
    require(
        len(t) * len(levels) ** 2 * len(codes) <= 36000000,
        "Use fewer groups, causes or observations for Gray’s test.",
    )
    for code in codes:
        global_tests.append([code, *gray(t, d, group, levels, code, exponent, stratum)])
        if mode == "pairs" and len(levels) > 2:
            for g, h in combinations(levels, 2):
                use = (group == g) | (group == h)
                paired.append(
                    [
                        code,
                        g,
                        h,
                        *gray(
                            t[use],
                            d[use],
                            group[use],
                            [g, h],
                            code,
                            exponent,
                            stratum[use] if stratum is not None else None,
                        ),
                    ]
                )
    suffix = ["Chi-square", "df", "p", "Adjusted p"]
    a.table("Gray’s test", ["Event", *suffix], corrected(global_tests, adjust_method))
    a.table("Pairwise Gray’s tests", ["Event", "First", "Second", *suffix], corrected(paired, adjust_method))
    a.note(
        f"Gray’s test compares the cumulative incidence functions over time. The weight is the null subdistribution survivor just before each time, raised to {exponent:g}. Global tests across causes and pairwise tests across all causes use separate families ({adjust_method})."
    )
    if stratum is not None:
        a.note(
            "Gray scores and covariance matrices are summed over strata of "
            + a.names[2]
            + ". Displayed curves and pointwise differences pool strata."
        )
    if any(v[-1] is None for v in global_tests + paired):
        a.note(
            "A blank Gray test indicates too few events or insufficient overlap for the requested comparison."
        )


def at_times(a, readings, levels, codes, times, z):
    if not len(times):
        return
    rows = []
    for (name, code, t), vals in readings.items():
        rows.append([name, code, t, *vals])
    a.table(
        "Incidence at selected times",
        ["Group", "Event", "Time", "At risk", "Incidence", "SE", *ci_header(a.level)],
        rows,
    )
    a.note(
        "Risk counts precede the selected time. Incidence includes events at that time. Blank estimates are beyond the last observation."
    )
    mode = a.opt("cifCompare", "none")
    if mode == "none":
        return
    require(len(levels) > 1, "Choose at least two groups to compare incidence at selected times.")
    comparisons = []
    for code in codes:
        for t in times:
            for i, j in combinations(range(len(levels)), 2):
                if mode == "first" and i > 0:
                    continue
                g = levels[j]
                base = levels[i]
                _, u, e, *_ = readings[(g, code, t)]
                _, v, r, *_ = readings[(base, code, t)]
                result = [None] * 5
                if u is not None and v is not None:
                    result[0] = u - v
                    # A zero empirical variance at a boundary is not evidence
                    # that the unknown probability is measured without error.
                    if e > 0 and r > 0 and 0 < u < 1 and 0 < v < 1:
                        se = np.hypot(e, r)
                        result[1:] = [se, u - v - z * se, u - v + z * se, 2 * stats.norm.sf(abs(u - v) / se)]
                comparisons.append([code, t, g, base, *result])
    require(len(comparisons) <= 5000, "Request fewer than 5,001 pointwise comparisons.")
    adjust_method = a.opt("adjust", "holm")
    a.table(
        "Incidence differences",
        ["Event", "Time", "Group", "Reference", "Difference", "SE", *ci_header(a.level), "p", "Adjusted p"],
        corrected(comparisons, adjust_method),
    )
    a.note(
        f"Group minus reference at each time. Independent-group Wald intervals are pointwise. One {adjust_method} family includes all estimable time, group and event comparisons. No Wald inference is reported at 0 or 1."
    )
    result = [r for r in comparisons if r[4] is not None]
    if 1 <= len(result) <= 48:
        curves = []
        for valid in (True, False):
            pick = [j for j, r in enumerate(result) if (r[5] is not None) == valid]
            if not pick:
                continue
            columns = (4, 6, 7) if valid else (4,)
            curves.append(
                series(
                    "Difference and CI" if valid else "Estimate only",
                    "error" if valid else "points",
                    pick,
                    *[[result[j][k] for j in pick] for k in columns],
                    paint=int(not valid),
                )
            )
        a.plot(
            "Incidence differences",
            "Group − reference",
            "Absolute difference",
            curves,
            horizontal=True,
            categories=[
                (f"Event {r[0]} · " if len(codes) > 1 else "") + f"{r[2]} − {r[3]} · {r[1]:g}" for r in result
            ],
            legend=any(r[5] is None for r in result),
            rules=[["y", 0, ""]],
        )


def state_plot(a, name, states, x, step):
    low = np.zeros(len(x) * 2 + 1)
    curves = []
    for i, (label, v) in enumerate(states):
        xx, values = step(x, v, int(i == len(states) - 1))
        top = low + values
        curves.append(series(label, "stackArea", xx, top, low, values, paint=i))
        low = top
    a.plot(
        "State probabilities · " + name, a.names[0], "Probability", curves, bounds=[0, None, 0, 1], legend=True
    )


def estimates(a, life, step):
    t, d, *rest = a.complete(text=range(2, a.k), minimum=2)
    require(
        np.all(t >= 0) and np.all(d == np.floor(d)) and np.all((d >= 0) & (d <= 12)) and np.any(d > 0),
        "Use nonnegative times and integer event codes 0 through 12.",
    )
    stratified = a.opt("grayStrata", False)
    strata = None
    if stratified:
        require(
            len(rest) >= 2 and a.opt("grayTest", "none") != "none",
            "Select Gray’s test and assign a stratum, then a group.",
        )
        strata = rest.pop(0)
        require(len(np.unique(strata)) <= 40, "Use up to 40 strata.")
    groups, names = a.group_labels(rest, 2 + int(stratified), len(t))
    codes = np.unique(d[d > 0]).astype(int)
    target = a.int("cifCause", 0, 0, 12)
    if target:
        require(target in codes, "The chosen event code has no observations.")
        codes = [target]
    require(
        len(names) * len(codes) <= 36 and len(codes) * len(t) <= 180000,
        "Use up to 36 group-by-event curves and 180,000 event-by-time observations.",
    )
    points = numeric_list(a, "incidenceTimes")
    require(
        len(points) or a.opt("cifCompare", "none") == "none",
        "Enter at least one time for comparisons of cumulative incidence.",
    )
    z = stats.norm.isf(a.alpha / 2)
    show_ci = a.opt("curveCI", False)
    lines, rows, summary, uncertainty, states = [], [], [], [], []
    readings = {}
    for name in names:
        times = t[groups == name]
        events = d[groups == name]
        x, n, all_events, c, s, _ = life(times, (events != 0).astype(float))
        prev = np.r_[1, s[:-1]]
        ordering = np.searchsorted(x, times)
        components = []
        for code in codes:
            counts = np.bincount(ordering, weights=(events == code).astype(float), minlength=len(x)).astype(int)
            f = np.clip(np.cumsum(prev * counts / n), 0, 1)
            se = np.sqrt(incidence_variance(n, all_events, counts, prev, f))
            lo, hi = confidence_bounds(f, se, z)
            label = (
                str(name) + " · " + str(code)
                if rest and len(codes) > 1
                else str(name)
                if rest
                else "Event " + str(code)
            )
            i = len(summary)
            if show_ci:
                xx, yy = step(x, f, 0)
                lines.append(series(label, "band", xx, yy, step(x, lo, 0)[1], step(x, hi, 0)[1], paint=i))
            else:
                lines.append(series(label, "step", np.r_[0, x], np.r_[0, f], paint=i))
            if a.opt("censorTicks", True) and (c > 0).any():
                lines.append(series(label, "censor", x[c > 0], f[c > 0], paint=i))
            rows.extend([[name, code, *r] for r in zip(x, n, counts, all_events, c, s, f)])
            uncertainty.extend([[name, code, *r] for r in zip(x, f, se, lo, hi)])
            summary.append([name, code, len(times), int(sum(counts)), x[-1], f[-1]])
            for point in points:
                j = np.searchsorted(x, point, side="right") - 1
                if point > x[-1]:
                    result = [0, None, None, None, None]
                else:
                    values = [f[j], se[j], lo[j], hi[j]] if j >= 0 else [0] * 4
                    result = [n[np.searchsorted(x, point)], *values]
                readings[(name, code, point)] = result
            components.append(("Event " + str(code), f))
        if target and np.any((events != 0) & (events != target)):
            components.append(("Other events", np.maximum(0, 1 - s - components[0][1])))
        states.append((name, [*components, ("Event-free", s)], x))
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
    a.table(
        "Incidence intervals", ["Group", "Event", "Time", "Incidence", "SE", *ci_header(a.level)], uncertainty
    )
    a.plot(
        "Cumulative incidence" + (f" · event {target}" if target else ""),
        a.names[0],
        "Event probability",
        lines,
        bounds=[0, None, 0, 1],
        legend=len(names) * len(codes) <= 9,
    )
    a.note(
        "Aalen–Johansen cumulative incidence for mutually exclusive first events. Each cause contributes its own hazard weighted by survival immediately before the event time. Events precede censoring at ties."
    )
    a.note(
        "Infinitesimal jackknife standard errors with multinomial increments at ties. Pointwise complementary log-log intervals have zero width at probability 0 or 1. Treat boundary estimates with caution."
    )
    if a.opt("stateCharts", False):
        for name, components, x in states:
            state_plot(a, name, components, x, step)
    compare_gray(a, t, d, groups, names, codes, strata)
    at_times(a, readings, names, codes, points, z)
