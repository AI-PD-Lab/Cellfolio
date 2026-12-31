"""Fine–Gray regression for right-censored first events.

See Fine & Gray (1999), doi:10.1080/01621459.1999.10474144. Retain prior
competitors in each risk set with decreasing G(t-)/G(T-) weight. The
censoring curves can vary by group. Prefix and suffix moments avoid
expanding observations across failure times. The independent-case score
derivative includes the derivative of the empirical censoring curves.
"""

import numpy as np
from core import category_label, ci_header, finite, method, require, series
from hazard import TERMS, Risk, diagnostics, maximize, terms, wald
from scipy import stats


def register(c, aliases, select, number, check, vector):
    c.update(
        targetCause=number("Target event code", 1, 1, 12, 1),
        censorGroups=check("Censoring group after event"),
        causeSpecific=check("Compare with cause-specific Cox"),
        riskWeights=check("Show censoring curves and weights"),
    )
    aliases["fine_gray"] = (
        "subhazard adjusted cumulative incidence regression competing risks Fine Gray "
        "subdistribution event score censoring weights IPCW cause specific Cox"
    )


def prefix(x):
    return np.vstack([np.zeros((1, x.shape[1])), np.cumsum(x, axis=0)])


def suffix(x):
    return np.vstack([np.cumsum(x[::-1], axis=0)[::-1], np.zeros((1, x.shape[1]))])


class Censoring:
    """One grouping of observed follow-up times. Grid is the full target time grid."""

    def __init__(self, t, code, target, grid, indices):
        self.ids = indices
        times = t[indices]
        censored = code[indices] == 0
        self.censored = indices[censored]
        self.times, self.at, self.count = np.unique(times[censored], return_inverse=True, return_counts=True)
        self.n = len(times) - np.searchsorted(np.sort(times), self.times)
        self.curve = np.r_[1.0, np.cumprod(1 - self.count / self.n)]
        self.g = self.curve[np.searchsorted(self.times, grid)]
        self.before = np.searchsorted(grid, self.times, side="right")
        self.through = np.searchsorted(self.times, times, side="right")
        self.comp = idx = indices[(code[indices] != 0) & (code[indices] != target)]
        self.comp = idx[np.argsort(t[idx], kind="stable")]
        when = t[self.comp]
        self.gobs = self.curve[np.searchsorted(self.times, when)]
        require((self.gobs > 0).all(), "No censoring support at one or more competing events.")
        self.stop = np.searchsorted(when, grid)
        self.left = np.searchsorted(grid, when, side="right")
        self.included = np.searchsorted(when, self.times, side="right")

    def accumulate(self, v):
        # Censoring before t, competing events strictly before t.
        return prefix(v[self.comp] / self.gobs[:, None])[self.stop] * self.g[:, None]

    def exposure(self, v):
        return suffix(v * self.g[:, None])[self.left] / self.gobs[:, None]

    def correction(self, x, weight, event_moment):
        # At a censoring jump q, only retained competitors T <= q and
        # failures t > q can contribute to the derivative of G(t-)/G(T-).
        # Sum over the Cartesian product via two moment tables.
        eta = weight[self.comp] / self.gobs
        prior = prefix(np.column_stack([eta, eta[:, None] * x[self.comp]]))[self.included]
        later = suffix(event_moment * self.g[:, None])[self.before]
        jump = prior[:, [0]] * later[:, 1:] - later[:, [0]] * prior[:, 1:]
        # If everyone left is censored at q then all later G are exactly
        # zero for every case weighting. The derivative is zero too.
        k = (self.n - self.count).astype(float)
        reciprocal = np.divide(1.0, k, out=np.zeros_like(k), where=k > 0)
        influence = jump * reciprocal[:, None]
        shared = prefix(influence * (self.count / self.n)[:, None])[self.through]
        return shared, influence[self.at]


class FineGray(Risk):
    def __init__(self, x, t, code, target, groups):
        super().__init__(x, t, (code == target).astype(float), ties="breslow")
        self.curves = {}
        labels = list(dict.fromkeys(groups))
        require(len(labels) <= 20, "Specify up to 20 censoring groups.")
        require(
            len(labels) * self.nt * x.shape[1] ** 2 <= 12000000,
            "Use fewer censoring groups or terms for this many event times.",
        )
        for label in labels:
            indices = np.flatnonzero(groups == label)
            self.curves[label] = Censoring(t, code, target, self.grid, indices)

    def totals(self, v):
        if v.ndim == 1:
            return self.totals(v[:, None])[:, 0]
        total = super().totals(v)
        for group in self.curves.values():
            if len(group.comp):
                total += group.accumulate(v)
        return total

    def observed(self, v):
        result = super().observed(v)
        by_time = self.by_failure(v)
        for group in self.curves.values():
            if len(group.comp):
                result[group.comp] += group.exposure(by_time)
        return result

    def denominator_derivative(self, weights):
        ordinary = super().denominator_derivative(weights)
        cached = []
        for group in self.curves.values():
            if not len(group.comp):
                continue
            eta = weights[group.comp] / group.gobs
            # Sum the weight at exits of prior competitors at each censoring time.
            prior = np.r_[0.0, np.cumsum(eta)][group.included]
            available = group.n - group.count
            jumps = np.divide(prior, available, out=np.zeros_like(prior), where=available > 0)
            sums = np.r_[0.0, np.cumsum(jumps * group.count / group.n)]
            upto = np.searchsorted(group.times, self.grid)
            cached.append((group, eta, jumps, sums, upto))

        def block(start, stop):
            out = ordinary(start, stop)
            for g, eta, jumps, sums, upto in cached:
                count = upto[start:stop, None]
                survival = g.g[start:stop, None]
                out[:, g.comp] += survival * eta * (np.arange(start, stop)[:, None] >= g.left)
                if len(g.censored):
                    # Derivative of G(t-)/G(T-) with respect to case mass.
                    out[:, g.ids] += survival * sums[np.minimum(count, g.through)]
                    out[:, g.censored] -= survival * jumps[g.at] * (g.at < count)
            return out

        return block

    def correction(self, weight, ip):
        result = np.zeros_like(self.x)
        moment = self.by_failure(ip)
        for group in self.curves.values():
            if len(group.censored) and len(group.comp):
                shared, subtract = group.correction(self.x, weight, moment)
                result[group.ids] += shared
                result[group.censored] -= subtract
        return result

    def evaluate(self, beta, full=False):
        detail = super().evaluate(beta, full)
        if full and detail is not None:
            detail["individual"] += self.correction(detail["weights"], detail["ip"])
        return detail

    def slope_scores(self, detail, g):
        base = super().slope_scores(detail, g)
        return base + self.correction(detail["weights"], detail["ip"] * g[:, None])


def coefficient_rows(a, name, labels, beta, cov, scale, caption):
    b = beta / scale
    se = np.sqrt(np.diag(cov)) / scale
    z = stats.norm.isf(a.alpha / 2)
    require(
        np.all(se > 0) and np.all(abs(b) + z * se < 200),
        "Unstable hazard ratios. Check variation, predictor units and event counts.",
    )
    ratio, low, high = np.exp(b), np.exp(b - z * se), np.exp(b + z * se)
    a.table(
        name,
        ["Term", "Coefficient", "SE", caption, *ci_header(a.level), "p"],
        zip(labels, b, se, ratio, low, high, 2 * stats.norm.sf(np.abs(b / se))),
    )
    return ratio, low, high


def display_weights(a, fg):
    summaries, curves = [], []
    for name, g in fg.curves.items():
        summaries.append([name, len(g.ids), len(g.censored), len(g.comp), g.g[-1]])
        if np.any(g.g == 0):
            a.note(
                f"The estimated censoring survival for {name} is zero at some target times. Prior competitors then have zero weight. Check follow-up support."
            )
        if len(g.ids) < 10 and len(fg.curves) > 1:
            a.note(
                "One or more censoring groups contain fewer than ten observations. Check support for separate censoring estimates."
            )
        if a.opt("riskWeights", False):
            curves.append(
                series(
                    name,
                    "step",
                    np.r_[0, g.times, fg.t[g.ids].max()],
                    np.r_[g.curve, g.curve[-1]],
                    paint=len(curves),
                )
            )
    a.table(
        "Censoring groups", ["Group", "N", "Censored", "Other events", "G before last target time"], summaries
    )
    if not a.opt("riskWeights", False):
        return
    a.table(
        "Censoring weights",
        ["Group", "Time", "At risk", "Censored", "G before", "G after"],
        (
            [name, *r]
            for name, g in fg.curves.items()
            for r in zip(g.times, g.n, g.count, g.curve[:-1], g.curve[1:])
        ),
    )
    a.plot(
        "Estimated censoring survival",
        a.names[0],
        "G(t)",
        curves,
        bounds=[0, None, 0, 1],
        legend=len(curves) > 1,
    )
    n = Risk.totals(fg, np.ones(len(fg.t)))
    weighted = fg.totals(np.ones(len(fg.t)))
    a.table(
        "Effective risk sets",
        ["Time", "Target events", "Event-free", "Retained weight", "Total weight"],
        zip(fg.grid, fg.n, n, weighted - n, weighted),
    )
    a.plot(
        "Effective risk sets",
        a.names[0],
        "Subjects or total weight",
        [
            series("Event-free", "line", fg.grid, n),
            series("With retained weight", "line", fg.grid, weighted, paint=1),
        ],
    )
    a.note(
        "Effective risk sets include observed event-free cases and the remaining weight of prior competing events. Counts refer to the instant before target events. The graph connects these readings."
    )


@method(
    "fine_gray",
    "Fine–Gray competing risks regression",
    "Survival",
    "fineGray",
    "Use one row per subject. Time, event code (0 censored, 1–12 first event), optional censoring group, then predictors. Choose one event to model cumulative incidence.",
    [
        "targetCause",
        "censorGroups",
        *TERMS,
        "confidence",
        "causeSpecific",
        "riskWeights",
        "phTest",
        "schoenfeld",
        "scaledResiduals",
        "residualAxis",
        "influencePlot",
    ],
    3,
    18,
)
def fit(a):
    target = a.int("targetCause", 1, 1, 12)
    grouped = a.opt("censorGroups", False)
    design, rows, ids, center, scale, x = terms(a, 2 + int(grouped))
    t = np.asarray([finite(r[0], a.names[0], 0, 1e100) for r in rows])
    code = np.asarray([finite(r[1], a.names[1], 0, 12) for r in rows])
    require(np.all(code == np.floor(code)), "Use whole event codes 0 through 12.")
    groups = np.asarray([category_label(r[2]) for r in rows]) if grouped else np.repeat("All", len(t))
    labels = design.labels[1:]
    p = len(labels)
    d = int(np.sum(code == target))
    require(d > p, "Choose an observed target event with more occurrences than fitted coefficients.")
    competitors = int(((code != 0) & (code != target)).sum())
    if not competitors:
        a.note(
            "No competing events are recorded. The fit reduces to Cox regression with Breslow ties and independent-case sandwich errors."
        )
    fg = FineGray(x, t, code, target, groups)
    b, inverse, ll, ll0 = maximize([fg], p)
    detail = fg.evaluate(b, True)
    unit = detail["individual"]
    delta = unit @ inverse
    cov = delta.T @ delta
    require(
        np.linalg.matrix_rank(cov) == p,
        "The case scores cannot support uncertainty for this model. Check terms and event counts.",
    )
    r = coefficient_rows(a, "Fine–Gray model", labels, b, cov, scale, "Subdistribution HR")
    positions = np.arange(p)
    comparisons = [series("Subdistribution", "error", positions, *r)]
    compare = a.opt("causeSpecific", False)
    if compare:
        cs = Risk(x, t, fg.event, ties="breslow")
        cb, vc, *_ = maximize([cs], p)
        u = cs.evaluate(cb, True)["individual"] @ vc
        cc = u.T @ u
        require(
            np.linalg.matrix_rank(cc) == p,
            "Cause-specific uncertainty is unstable. Try fitting the Fine–Gray model alone.",
        )
        y = coefficient_rows(a, "Cause-specific Cox model", labels, cb, cc, scale, "Cause-specific HR")
        comparisons = [
            series("Subdistribution", "error", positions - 0.13, *r),
            series("Cause-specific", "error", positions + 0.13, *y, paint=1),
        ]
        a.note(
            "The cause-specific hazard refers to the current event rate among subjects who remain free of all events. The subdistribution hazard models cumulative incidence and includes weighted prior competitors in its denominator. Both models use independent-case sandwich errors."
        )
    a.plot(
        f"Event {target} · hazard ratios",
        "Predictor",
        "Hazard ratio",
        comparisons,
        categories=labels,
        horizontal=True,
        legend=compare,
        rules=[["y", 1, ""]],
    )
    a.table(
        "Model summary",
        [
            "N",
            "Target code",
            "Target events",
            "Competing",
            "Censored",
            "Coefficients",
            "Log pseudo-likelihood",
            "Null log pseudo-likelihood",
        ],
        [[len(t), target, d, competitors, int(sum(code == 0)), p, ll, ll0]],
    )
    a.table("Reference covariates", ["Covariate", "Mean"], zip(labels, center))
    base = detail["baseline"]
    cif = -np.expm1(-base)
    a.table(
        "Cumulative incidence at mean covariates",
        ["Time", "Events", "Cumulative subdistribution hazard", "Incidence"],
        zip(fg.grid, fg.n, base, cif),
    )
    a.plot(
        "Cumulative incidence at mean covariates",
        a.names[0],
        "Cumulative incidence",
        [series("Event " + str(target), "step", np.r_[0, fg.grid], np.r_[0, cif])],
        bounds=[0, None, 0, 1],
        legend=False,
    )
    wald(a, design, b, cov)
    design.report_coding(a)
    display_weights(a, fg)
    diagnostics(
        a,
        design,
        ids,
        x,
        scale,
        t,
        None,
        fg.event,
        ids,
        groups,
        [(np.arange(len(t)), fg, detail)],
        b,
        inverse,
        True,
        unit,
        detail["expected"],
    )
    from event_profiles import profile_curves

    profile_curves(
        a, design, center, scale, b, cov, [(np.arange(len(t)), fg, detail)], ["All"], ids, influence=delta
    )
    a.note(
        f"Event {target} is the target. Positive alternative codes represent competing first events. Code 0 means right censoring. A subdistribution hazard ratio is not a ratio of probabilities."
    )
    a.note(
        "Breslow ties. Prior competitors carry the ratio of censoring survival immediately before the current time to that before their event. Estimate censoring independently within each supplied group. Each jump uses everyone under observation just before that time, including tied events."
    )
    a.note(
        "The sandwich covariance includes uncertainty from estimating censoring survival. Inference assumes independent subjects and noninformative censoring within each censoring group. The reference curve uses the mean design vector, including any fractional category indicators."
    )
    if a.opt("phTest", "none") != "none":
        a.note(
            "The time test concerns proportionality of the subdistribution hazards. Kaplan–Meier time uses the target event with other event codes treated as censored only for that time transformation."
        )
