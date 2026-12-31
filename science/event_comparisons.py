"""Group comparisons, fixed time estimates and reverse Kaplan–Meier follow-up."""

from __future__ import annotations
from itertools import combinations
import numpy as np
from scipy import stats, optimize
from core import adjust, ci_header, finite, require, series

TEST_NAMES = {
    "logrank": "Log-rank",
    "gb": "Gehan–Breslow",
    "tw": "Tarone–Ware",
    "peto": "Peto–Peto",
    "fh": "Fleming–Harrington",
}


def numeric_list(a, key, limit=40, lower=0, upper=1e100):
    raw = a.opt(key, [])
    if isinstance(raw, str):
        raw = raw.replace(",", " ").split()
    require(isinstance(raw, list) and len(raw) <= limit, f"Use up to {limit} values for {key}.")
    out = np.asarray([finite(v, key, lower, upper) for v in raw])
    require(np.all(np.diff(out) > 0), f"List {key} in strictly increasing order without duplicates.")
    return out


class RiskSets:
    """Group counts immediately before event times and numbers of failures at ties."""

    def __init__(self, t, event, group, names):
        self.x = np.unique(t[event == 1])
        self.y = np.zeros((len(self.x), len(names)), float)
        self.d = np.zeros_like(self.y)
        for j, g in enumerate(names):
            use = group == g
            obs = np.sort(t[use])
            deaths = t[use & (event == 1)]
            self.y[:, j] = len(obs) - np.searchsorted(obs, self.x, side="left")
            self.d[:, j] = np.bincount(np.searchsorted(self.x, deaths), minlength=len(self.x))

    def pair(self, i, j):
        use = (self.d[:, i] + self.d[:, j]) > 0
        return self.y[use][:, [i, j]], self.d[use][:, [i, j]]


def scores(y, d, weight="logrank", powers=(0, 0)):
    """Under the null, tied event counts conditional on risk sets are multivariate hypergeometric."""
    n = y.sum(axis=1)
    events = d.sum(axis=1)
    p = y / n[:, None]
    expected = events[:, None] * p
    if weight == "fh":
        prior = np.r_[1, np.cumprod(1 - events / n)[:-1]][: len(n)]
        w = prior ** powers[0] * (1 - prior) ** powers[1]
    elif weight == "peto":
        w = np.cumprod(1 - events / (n + 1))
    elif weight == "tw":
        w = np.sqrt(n)
    elif weight == "gb":
        w = n
    else:
        w = np.ones(len(n))
    total = w @ (d - expected)
    v = events * (n - events) / np.maximum(1, n - 1) * w**2
    # Off-diagonal entries plus the row-sum constraint avoid cancellation
    # in the small diagonal variances of very unbalanced groups.
    cov = -p.T @ (v[:, None] * p)
    np.fill_diagonal(cov, 0)
    np.fill_diagonal(cov, -cov.sum(axis=1))
    return total, cov, expected.sum(0)


def chisq(u, v):
    # Exclude an arbitrary reference. Reject disconnected risk sets instead
    # of reporting a global test that omits an entire group.
    m = v[1:, 1:]
    if not m.size or not np.isfinite(m).all() or np.linalg.matrix_rank(m) < len(m):
        return [None, None, None]
    q = max(0, float(u[1:] @ np.linalg.solve(m, u[1:])))
    return [q, len(m), stats.chi2.sf(q, len(m))]


def binary_cox(y, d, ties):
    """Solve the partial score for a single binary group predictor."""
    if ties == "efron":
        k = d.sum(1).astype(int)
        idx = np.repeat(np.arange(len(y)), k)
        frac = (np.arange(len(idx)) - np.repeat(np.cumsum(k) - k, k)) / k[idx]
        y = y[idx] - frac[:, None] * d[idx]
        count = np.ones(len(idx))
    else:
        count = d.sum(axis=1)
    if not len(y):
        return None

    def score(b):
        high = y[:, 1] * np.exp(b)
        probability = high / (high + y[:, 0])
        return d[:, 1].sum() - count @ probability, count @ (probability * (1 - probability))

    if score(-35)[0] <= 1e-10 or score(35)[0] >= -1e-10:
        return None
    beta = optimize.brentq(lambda b: score(b)[0], -35, 35)
    information = score(beta)[1]
    if information < 1e-10:
        return None
    return beta, information**-0.5


def group_ratios(a, names, sets, pairs):
    mode = a.opt("hazardRatio", "none")
    if mode == "none":
        return None
    ties = a.opt("ties", "efron")
    z = stats.norm.isf(a.alpha / 2)
    rows = []
    for i, j in pairs:
        y, d = sets.pair(i, j)
        u, v, e = scores(y, d)
        if mode == "score":
            fit = (u[1] / v[1, 1], 1 / np.sqrt(v[1, 1])) if v[1, 1] > 0 else None
        else:
            fit = binary_cox(y, d, ties)
        values = [None] * 5
        if fit:
            beta, se = fit
            if abs(beta) + se * z < 200:
                values = [beta, se, np.exp(beta), np.exp(beta - z * se), np.exp(beta + z * se)]
        rows.append([names[j], names[i], d[:, 1].sum(), e[1], v[1, 1], *values])
    a.table(
        "Group hazard ratios",
        [
            "Group",
            "Reference",
            "Observed events",
            "Expected under null",
            "Score variance",
            "Log HR",
            "SE",
            "Hazard ratio",
            *ci_header(a.level),
        ],
        rows,
    )
    kind = (
        "One-step estimate from the unweighted log-rank score (O − E) divided by its variance. This approximation is most useful near the null."
        if mode == "score"
        else "Separate Cox models with a binary group indicator and "
        + ("Efron" if ties == "efron" else "Breslow")
        + " treatment of ties."
    )
    a.note(
        kind
        + " Ratios compare the listed group to the reference and assume proportional hazards. Intervals are pointwise. Weighted tests do not alter the hazard ratios."
    )
    valid = [r for r in rows if r[-1] is not None]
    if len(valid) != len(rows):
        a.note(
            "Blank hazard ratios reflect separation, no information in overlapping risk sets or an unstable estimate."
        )
    if not valid or len(valid) > 40:
        return None
    return dict(
        title="Group hazard ratios",
        bounds=[None, None, None, max(1.0, max(r[-1] for r in valid)) * 1.12],
        x="Group / reference",
        y="Hazard ratio",
        series_list=[
            series("HR", "error", np.arange(len(valid)), *[[r[k] for r in valid] for k in (-3, -2, -1)])
        ],
        horizontal=True,
        legend=False,
        categories=[r[0] + " / " + r[1] for r in valid],
        rules=[["y", 1, ""]],
    )


def compare(a, t, status, groups, names):
    if len(names) < 2 or not sum(status):
        if a.opt("scoreTrend", False) or a.opt("hazardRatio", "none") != "none":
            a.note("Group comparisons require events and at least two groups.")
        return None
    sets = RiskSets(t, status, groups, names)
    weight = a.opt("weighting", "logrank")
    title = TEST_NAMES[weight]
    powers = (a.number("fhEarly", 1, 0, 10), a.number("fhLate", 0, 0, 10))
    if weight == "fh":
        a.note(
            f"Fleming–Harrington weights use survival immediately before each failure, S^{powers[0]:g} × (1 − S)^{powers[1]:g}. Select weights before inspecting outcomes."
        )
    if weight == "peto":
        a.note(
            "Peto–Peto weights use the modified pooled survival product with each factor 1 − events / (at risk + 1)."
        )
    u, v, e = scores(sets.y, sets.d, weight, powers)
    test = chisq(u, v)
    if test[-1] is not None:
        a.table(title, ["Chi-square", "df", "p"], [test])
    else:
        a.note("No global group test is estimable from the available events and overlapping risk sets.")
    a.table(
        "Group score contributions",
        ["Group", "Observed", "Expected", "Weighted score", "Variance"],
        zip(names, sets.d.sum(0), e, u, np.diag(v)),
    )
    if a.opt("scoreTrend", False):
        require(len(names) >= 3, "Select at least three ordered groups for a trend test.")
        ranks = numeric_list(a, "survivalScores", 20, -1e20, 1e20)
        if len(ranks) == 0:
            ranks = np.arange(1, len(names) + 1, dtype=float)
        require(
            len(ranks) == len(names), "Use one increasing score per ordered group, or leave all scores blank."
        )
        center = ranks - ranks.mean()
        var = center @ v @ center
        a.table("Group scores", ["Ordered group", "Score"], zip(names, ranks))
        if var > 0 and test[-1] is not None:
            stat = (center @ u) / np.sqrt(var)
            a.table(
                "Trend · " + title,
                ["z", "Chi-square", "df", "p"],
                [[stat, stat**2, 1, 2 * stats.norm.sf(abs(stat))]],
            )
            a.note(
                "Two-sided trend test in displayed group order. A positive z indicates more events than expected at higher scores. Use only prespecified ordered groups."
            )
        else:
            a.note("Insufficient information for the ordered trend test.")
    pairs = list(combinations(range(len(names)), 2))
    if a.opt("pairSurvival", False):
        tests = []
        for i, j in pairs:
            s, m, _ = scores(*sets.pair(i, j), weight, powers)
            tests.append([names[i], names[j], *chisq(s, m)])
        ps = [r[-1] for r in tests if r[-1] is not None]
        if ps:
            corrected = iter(adjust(ps, a.opt("adjust", "holm")))
            a.table(
                "Pairwise " + title,
                ["First", "Second", "Chi-square", "df", "p", "Adjusted p"],
                [[*r, next(corrected) if r[-1] is not None else None] for r in tests],
            )
            a.note(
                "Pairwise adjustment includes all estimable comparisons. Risk sets and weights are recomputed for each pair."
            )
    else:
        pairs = [(0, j) for j in range(1, len(names))]
    return group_ratios(a, names, sets, pairs)


def first_crossing(x, curve, threshold):
    k = np.flatnonzero(curve <= threshold + 1e-13)
    return x[k[0]] if k.size else None


def quantiles(label, x, s, lo, hi, probs):
    for prob in probs:
        target = 1 - prob / 100
        values = [first_crossing(x, k, target) for k in (s, lo, hi)]
        # A log-log limit is undefined with no surviving subjects. Never use
        # an artificial upper crossing at a terminal jump to zero.
        if values[2] is not None and s[np.searchsorted(x, values[2])] == 0:
            values[2] = None
        yield [label, prob, *["Not reached" if v is None else v for v in values]]


def reversed_curve(n, d, c):
    # Recorded events precede censoring at ties. Failures are removed from
    # the risk set before estimating the censoring distribution.
    after = n - d
    fraction = np.divide(c, after, out=np.zeros(len(n)), where=after > 0)
    green = np.divide(c, after.astype(float) * (after - c), out=np.zeros(len(n)), where=after > c)
    return np.cumprod(1 - fraction), np.cumsum(green)


def readings(label, points, x, n, d, c, s, g, lo, hi):
    events = np.r_[0, np.cumsum(d)]
    censored = np.r_[0, np.cumsum(c)]
    for point in points:
        first = np.searchsorted(x, point, side="left")
        j = np.searchsorted(x, point, side="right")
        if first == len(x):
            yield [label, point, 0, events[-1], censored[-1], None, None, None, None]
            continue
        limits = [s[j - 1], s[j - 1] * np.sqrt(g[j - 1]), lo[j - 1], hi[j - 1]] if j else [1, 0, 1, 1]
        yield [label, point, n[first], events[j], censored[j], *limits]
