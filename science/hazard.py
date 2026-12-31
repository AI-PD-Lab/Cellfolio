"""Partial likelihood and diagnostics for Cox and counting-process models.

A stratum stores event times and two indices per observation, avoiding an
observation-by-failure matrix. All tie calculations use the same substeps
for scores, observed information, expected events and deletion diagnostics.
"""

from __future__ import annotations

import numpy as np
from core import category_label, ci_header, finite, method, missing, require, series
from model_terms import PredictorMatrix, parse
from scipy import special, stats

TERMS = ["hazardModel", "termCoding", "termScale", "termContrast"]
CHECKS = ["phTest", "schoenfeld", "scaledResiduals", "residualAxis", "eventResiduals", "influencePlot"]
COMMON = TERMS + ["ties", "confidence"] + CHECKS


def register(c, aliases, select, number, check, vector):
    c.update(
        hazardModel=dict(
            type="modelTerms",
            label="Predictor terms",
            default="all",
            maximum=1800,
            syntax="One formula per model. Use all, A+B, A*B, A:B or A^2. Letter A is the first predictor after event fields. Text is categorical. Use termCoding for numeric factors and reference levels. No intercept.",
        ),
        phTest=select(
            "Proportionality test",
            "none=Off|km=Kaplan–Meier time|rank=Rank of time|time=Event time|log=Log time",
        ),
        scaledResiduals=check("Scaled Schoenfeld residuals"),
        residualAxis=select("Residuals against", "time=Event time|order=Row number|transform=Test time scale"),
        eventResiduals=select(
            "Observation diagnostics",
            "none=Off|predictor=Linear predictor|ratio=Relative hazard|features=Each predictor|all=All views",
        ),
        influencePlot=check("Coefficient influence"),
        logMinusLog=check("Log-minus-log by category"),
        intervalStrata=check("Stratum after event"),
        intervalMode=select("Events per subject", "terminal=One terminal event|recurrent=Recurrent events"),
        clusterSE=check("Subject-robust errors", True),
    )
    aliases["cox"] += (
        " categorical predictors interactions time trend Grambsch Therneau proportionality Schoenfeld scaled martingale deviance influence log minus log"
    )
    aliases["cox_intervals"] = (
        "Cox time varying covariate counting process Andersen Gill start stop intervals updated predictor repeated recurrent events robust sandwich"
    )


class Risk:
    def __init__(self, x, t, event, start=None, inclusive=False, ties="efron"):
        self.x = x
        self.t = t
        self.event = event
        self.deaths = np.flatnonzero(event)
        self.deaths = self.deaths[np.argsort(t[self.deaths], kind="stable")]
        self.grid, self.at, self.n = np.unique(t[self.deaths], return_inverse=True, return_counts=True)
        self.left = (
            np.searchsorted(self.grid, start, side="left" if inclusive else "right")
            if start is not None
            else np.zeros(len(t), int)
        )
        self.end = np.searchsorted(self.grid, t, side="right")
        self.drop = (
            (np.arange(len(self.at)) - np.repeat(np.cumsum(self.n) - self.n, self.n)) / self.n[self.at]
            if ties == "efron"
            else np.zeros(len(self.at))
        )
        self.efron = bool(np.any(self.drop))
        self.offset = np.cumsum(self.n) - self.n
        self.nt = len(self.grid)

    def totals(self, v):
        # The right endpoint is inclusive. Reverse accumulation is stable
        # for small risk sets in the tail.
        shape = (self.nt + 1, *v.shape[1:])
        diff = np.zeros(shape)
        np.add.at(diff, self.end, v)
        if np.any(self.left):
            np.add.at(diff, self.left, -v)
        return np.cumsum(diff[:0:-1], axis=0)[::-1]

    def denominator_derivative(self, weights):
        """Derivative of each risk denominator with respect to case weights.

        Compute a few event times at a time for robust profile intervals.
        """

        def block(start, stop):
            j = np.arange(start, stop)[:, None]
            return ((j >= self.left) & (j < self.end)) * weights

        return block

    def by_failure(self, v):
        return np.add.reduceat(v, self.offset, axis=0)

    def substeps(self, v):
        risk = self.totals(v)
        expanded = risk[self.at]
        if self.efron:
            tied = self.by_failure(v[self.deaths])
            expanded -= self.drop[:, None] * tied[self.at]
        return expanded

    def observed(self, v):
        total = self.by_failure(v)
        c = np.concatenate([np.zeros((1, v.shape[1])), np.cumsum(total, axis=0)])
        answer = c[self.end] - c[self.left]
        if self.efron:
            answer[self.deaths] -= self.by_failure(self.drop[:, None] * v)[self.at]
        return answer

    def evaluate(self, beta, full=False):
        x = self.x
        eta = x @ beta
        shift = eta.max()
        if not np.isfinite(eta).all() or np.ptp(eta) > 150:
            return None
        w = np.exp(eta - shift)
        wx = w[:, None] * x
        moment = self.substeps(np.column_stack([w, wx]))
        denom = moment[:, 0]
        if not (denom > 0).all():
            return None
        mu = moment[:, 1:] / denom[:, None]
        ll = np.sum(eta[self.deaths] - shift - np.log(denom))
        score = x[self.deaths] - mu
        p = x.shape[1]
        tri = np.triu_indices(p)
        cross = self.substeps(wx[:, tri[0]] * x[:, tri[1]]) / denom[:, None]
        scatter = cross - mu[:, tri[0]] * mu[:, tri[1]]
        information = np.zeros((p, p))
        information[tri] = scatter.sum(0)
        information[tri[::-1]] = information[tri]
        if not full:
            return ll, score.sum(0), information
        var = np.empty((len(mu), p, p))
        var[(slice(None), *tri)] = scatter
        var[(slice(None), *tri[::-1])] = scatter
        # Tied events share the mean of the Efron substeps. Individual
        # failures remain separate for residuals and influence.
        mean = self.by_failure(mu) / self.n[:, None]
        residual = x[self.deaths] - mean[self.at]
        expectation = np.column_stack([np.ones(len(mu)), mu]) / denom[:, None]
        exposure = self.observed(expectation) * w[:, None]
        expected = exposure[:, 0]
        contribution = exposure[:, 1:] - x * expected[:, None]
        contribution[self.deaths] += residual
        baseline = np.cumsum(self.n / self.totals(w)) * np.exp(-shift)
        return dict(
            ll=ll,
            score=score.sum(0),
            info=information,
            var=var,
            raw=residual,
            individual=contribution,
            expected=expected,
            baseline=baseline,
            ip=expectation,
            weights=w,
        )

    def slope_scores(self, detail, g):
        integrated = self.observed(detail["ip"] * g[:, None]) * detail["weights"][:, None]
        result = integrated[:, 1:] - self.x * integrated[:, 0, None]
        result[self.deaths] += detail["raw"] * g[:, None]
        return result


def maximize(risks, p):
    def evaluate(beta):
        parts = [r.evaluate(beta) for r in risks]
        if any(v is None for v in parts):
            return None
        return tuple(sum(block) for block in zip(*parts))

    beta = np.zeros(p)
    value = evaluate(beta)
    require(value is not None, "There are no estimable event-time risk sets.")
    ll0 = value[0]
    for _ in range(50):
        ll, score, info = value
        ev = np.linalg.eigvalsh(info)
        require(
            ev[0] > max(1e-10, 1e-11 * ev[-1]),
            "The event risk sets cannot distinguish these predictors. Check separation and collinearity.",
        )
        step = np.linalg.solve(info, score)
        if np.linalg.norm(step, ord=np.inf) < 1e-8:
            return beta, np.linalg.inv(info), ll, ll0
        alpha = 1.0
        for _ in range(24):
            nxt = beta + alpha * step
            candidate = evaluate(nxt)
            if (
                candidate is not None
                and np.isfinite(candidate[0])
                and candidate[0] >= ll + 1e-4 * alpha * (score @ step) - 1e-11 * max(abs(ll), 1)
            ):
                beta = nxt
                value = candidate
                break
            alpha *= 0.5
        else:
            break
    raise ValueError("The hazard model did not converge. Check group events, separation and predictor scales.")


def terms(a, offset):
    require(a.k > offset, "Assign the time and event fields, then at least one predictor.")
    models = parse(a.opt("hazardModel", "all"), a.k - offset)
    require(len(models) == 1 and len(models[0]), "Use a single model with one or more predictors.")
    active = sorted({i + offset for term in models[0] for i, p in term})
    raw = []
    ids = []
    for i, row in enumerate(a.rows):
        if any(missing(row[j]) for j in [*range(offset), *active]):
            require(
                a.key != "cox_intervals",
                "Complete every interval and its model variables. A missing row would change subject follow-up.",
            )
            a._dropped.add((i, None))
        else:
            ids.append(i + 1)
            raw.append(row)
    require(6 <= len(raw) <= 30000, "Use 6–30,000 complete observations or intervals.")
    design = PredictorMatrix(a, models[0], a.names[offset:], [row[offset:] for row in raw])
    data = design.X[:, 1:]
    require(
        data.shape[1] <= 24 and data.shape[1] ** 2 * len(data) <= 3200000,
        "Fit up to 24 coefficients. Reduce the number of terms or rows for this model.",
    )
    center = data.mean(0)
    scale = data.std(0)
    require(
        (scale > 0).all()
        and np.isfinite(scale).all()
        and np.linalg.matrix_rank((data - center) / scale) == data.shape[1],
        "Remove constant or linearly dependent predictors.",
    )
    return design, raw, np.asarray(ids), center, scale, (data - center) / scale


def visits(a):
    timed = a.key == "cox_intervals"
    mode = a.opt("coxData", "simple")
    strata = a.opt("intervalStrata", False) if timed else mode in ("stratified", "delayed_strata")
    delayed = timed or mode in ("delayed", "delayed_strata")
    offset = (4 if timed else 2 + int(delayed)) + int(strata)
    design, rows, ids, center, scale, x = terms(a, offset)
    y = lambda i: np.asarray([finite(r[i], a.names[i], 0, 1e100) for r in rows])
    labels = lambda i: np.asarray([category_label(r[i]) for r in rows])
    time = y(2 if timed else 0)
    event = y(3 if timed else 1)
    start = y(1 if timed else 2) if delayed else None
    subject = labels(0) if timed else ids
    strata = labels(offset - 1) if strata else np.repeat("All", len(x))
    levels = list(dict.fromkeys(strata))
    require(
        len(levels) <= 20 and all(np.any(event[strata == g] == 1) for g in levels),
        "Use up to 20 strata, each with events.",
    )
    require(
        np.isin(event, [0, 1]).all() and sum(event) > x.shape[1],
        "Use event indicators 0 or 1 and more events than coefficients.",
    )
    if delayed:
        require(np.all(start < time), "Each observation must end strictly after entry.")
    if timed:
        by_person = {}
        for i, k in enumerate(subject):
            by_person.setdefault(k, []).append(i)
        require(len(by_person) >= 3, "Identify at least three subjects.")
        recurrent = a.opt("intervalMode", "terminal") == "recurrent"
        require(not recurrent or a.opt("clusterSE", True), "Use subject-robust errors for recurrent events.")
        gaps = 0
        summary = []
        for person, idx in by_person.items():
            idx = sorted(idx, key=lambda k: start[k])
            t = time[idx]
            begin = start[idx]
            require(
                (t[:-1] <= begin[1:]).all(),
                f"Overlapping intervals for subject {person}. Each time may contribute once.",
            )
            require(
                recurrent or not event[idx[:-1]].any(),
                f"Subject {person} has follow-up after an event. Review coding or choose recurrent events.",
            )
            gaps += int((t[:-1] < begin[1:]).sum())
            summary.append([person, len(idx), begin[0], t[-1], sum(t - begin), sum(event[idx])])
        if gaps:
            a.note(f"{gaps} gap(s) between recorded intervals are excluded from the risk sets.")
        a.table(
            "Subject follow-up",
            ["Subject", "Intervals", "First start", "Last stop", "Observed time", "Events"],
            summary,
        )
    return design, ids, center, scale, x, time, event, start, subject, strata, levels


def cluster_sum(contribution, subjects):
    units, indices = np.unique(subjects, return_inverse=True)
    total = np.zeros((len(units), contribution.shape[1]))
    np.add.at(total, indices, contribution)
    return units, total


def transform_time(way, t, event, start, inclusive):
    times = np.unique(t[event == 1])
    if way == "log":
        require(np.min(times) > 0, "Use only positive event times for the log-time test.")
        return np.log(times)
    if way == "time":
        return times
    if way == "rank":
        ranks = stats.rankdata(t, method="average")
        order = np.argsort(t)
        return ranks[order[np.searchsorted(t[order], times)]]
    n = len(t) - np.searchsorted(np.sort(t), times, side="left")
    if start is not None:
        n -= len(start) - np.searchsorted(np.sort(start), times, side="right" if inclusive else "left")
    failures = np.bincount(np.searchsorted(times, t[event == 1]))
    return np.r_[0, 1 - np.cumprod(1 - failures / n)[:-1]]


def diagnostics(
    a,
    design,
    ids,
    x,
    scale,
    time,
    start,
    event,
    subjects,
    strata,
    parts,
    beta,
    inverse,
    robust,
    individual,
    expected,
):
    names = design.labels[1:]
    timed = a.key == "cox_intervals"
    p = x.shape[1]
    valid = event == 1
    count = int(event.sum())
    way = a.opt("phTest", "none")
    transform = transform_time(way, time, event, start, not timed) if way != "none" else None
    raw = np.zeros_like(x)
    slope = np.zeros_like(x) if robust and transform is not None else None
    if transform is not None:
        transformed = transform[np.searchsorted(np.unique(time[valid]), time[valid])]
        mean = transformed.mean()
        sd = transformed.std()
        require(
            np.isfinite(sd) and sd > 0, "A time trend requires more than one distinct transformed event time."
        )
        scores = np.zeros(p)
        cross = np.zeros((p, p))
        curvature = np.zeros_like(cross)
    for indices, model, detail in parts:
        raw[indices[model.deaths]] = detail["raw"]
        if transform is None:
            continue
        g = (transform[np.searchsorted(np.unique(time[valid]), model.t[model.deaths])] - mean) / sd
        cross += np.einsum("i,ijk->jk", g, detail["var"])
        curvature += np.einsum("i,ijk->jk", g**2, detail["var"])
        scores += g @ detail["raw"]
        if robust:
            slope[indices] = model.slope_scores(detail, g)
    if transform is not None:
        info = curvature - cross @ inverse @ cross.T
        if robust:
            _, efficient = cluster_sum(slope - individual @ inverse @ cross.T, subjects)
            info = efficient.T @ efficient
        terms = [(name, [j]) for j, name in enumerate(names)]
        terms.extend(
            (" × ".join(design.names_raw[i] for i, pow in term) + " · joint", [j - 1 for j in cols])
            for term, cols in design.indices.items()
            if len(cols) > 1
        )
        terms.append(("Overall", list(range(p))))
        rows = []
        for title, idx in terms:
            sub = info[np.ix_(idx, idx)]
            if np.linalg.eigvalsh(sub)[0] <= 1e-10:
                rows.append([title, None, None, None])
                continue
            chi = scores[idx] @ np.linalg.solve(sub, scores[idx])
            rows.append([title, chi, len(idx), stats.chi2.sf(chi, len(idx))])
        a.table("Proportional hazards test", ["Term", "Score χ²", "df", "p"], rows)
        a.note(
            "Score tests for interactions of fitted terms with "
            + {
                "log": "log event time",
                "rank": "rank of the observed stop time",
                "time": "untransformed event time",
                "km": "one minus the pooled Kaplan–Meier product immediately before each event",
            }[way]
            + ". The overall test includes all terms. Small p values suggest a time-dependent effect. Individual p values are unadjusted."
        )
        if any(row[1] is None for row in rows):
            a.note(
                "The available event times do not identify every requested time interaction. Undefined score tests are left blank."
            )
        if robust:
            a.note(
                "The score covariance aggregates nuisance-adjusted event contributions by subject. It requires many independent subjects."
            )
    raw = raw[valid]
    axis = a.opt("residualAxis", "time")
    xlabel = "Stop" if timed else a.names[0]
    axis_values = time[valid]
    if axis == "order":
        xlabel = "Worksheet row"
        axis_values = ids[valid]
    elif axis == "transform" and transform is not None:
        xlabel = "Transformed time"
        axis_values = transformed
    elif axis == "transform" and (a.opt("schoenfeld", False) or a.opt("scaledResiduals", False)):
        a.note("No test time scale selected. Residuals use event time.")
    for option, title in [("schoenfeld", "Schoenfeld"), ("scaledResiduals", "Scaled Schoenfeld")]:
        if not a.opt(option, False):
            continue
        values = raw * scale if option == "schoenfeld" else (raw @ inverse) * count / scale
        a.table(
            title + " residuals",
            ["Time", "Stratum", *names],
            [[t, g, *vec] for t, g, vec in zip(time[valid], strata[valid], values)],
        )
        for j, k in enumerate(names):
            plot = [series(k, "points", axis_values, values[:, j])]
            if len(np.unique(axis_values)) > 1:
                fit = stats.linregress(axis_values, values[:, j])
                grid = np.array([axis_values.min(), axis_values.max()])
                plot.append(series("Linear trend", "line", grid, grid * fit.slope + fit.intercept, paint=1))
            a.plot(title + " · " + k, xlabel, "Residual", plot, rules=[["y", 0, ""]], legend=False)
        a.note(
            "Schoenfeld residuals use event rows only and the mean of the tie-adjusted risk-set averages. The trend line is descriptive."
        )
        if option == "scaledResiduals":
            a.note(
                "Scaled Schoenfeld residuals are centered at zero using the model covariance times the number of events."
            )
    checks = a.opt("eventResiduals", "none")
    if checks != "none":
        eta = x @ beta
        expected = np.maximum(0, expected)
        martingale = event - expected
        deviance = np.sign(martingale) * np.sqrt(
            np.maximum(0, -2 * (martingale + special.xlogy(event, expected)))
        )
        require(np.isfinite(deviance).all(), "Expected event counts are too small for stable residuals.")
        a.table(
            "Observation residuals",
            [
                "Row",
                "Subject",
                "Stratum",
                "Time",
                "Event",
                "Linear predictor",
                "Relative hazard",
                "Expected",
                "Martingale",
                "Deviance",
            ],
            zip(ids, subjects, strata, time, event, eta, np.exp(eta), expected, martingale, deviance),
        )
        targets = []
        if checks in {"predictor", "all"}:
            targets.append(("Linear predictor", eta))
        if checks in {"ratio", "all"}:
            targets.append(("Relative hazard", np.exp(eta)))
        if checks in {"features", "all"}:
            targets.extend((design.names_raw[i], v) for i, v in design.values.items() if i not in design.levels)
        for label, variable in targets:
            for title, vec in [("Martingale", martingale), ("Deviance", deviance)]:
                a.plot(
                    title + " · " + label,
                    label,
                    title + " residual",
                    [series(title, "points", variable, vec)],
                    rules=[["y", 0, ""]],
                    legend=False,
                )
        if not timed:
            from time_events import life

            xx, nn, dd, *_ = life(expected, event)
            cumhaz = np.cumsum(dd / nn)
            a.plot(
                "Cox–Snell check",
                "Expected cumulative hazard",
                "Estimated cumulative hazard",
                [
                    series("Observed", "step", np.r_[0, xx], np.r_[0, cumhaz]),
                    series("Identity", "dash", [0, max(xx)], [0, max(xx)], paint=1),
                ],
                legend=False,
            )
        a.note(
            "Martingale residuals are observed minus model-expected events for each row, accounting for tied failures. Compare patterns across the fitted range. Large deviance residuals warrant review."
        )
    if a.opt("influencePlot", False):
        units, score = cluster_sum(individual, subjects)
        shifts = score @ inverse
        standardized = shifts / np.sqrt(np.diag(inverse))
        label = "Subject" if timed else "Row"
        for title, data in [("DFBETA", shifts / scale), ("DFBETAS", standardized)]:
            a.table(title, [label, *names], [[u, *row] for u, row in zip(units, data)])
        if timed:
            a.table("Influence order", ["Index", "Subject"], enumerate(units, 1))
        for j, k in enumerate(names):
            a.plot(
                "Influence · " + k,
                "Subject index" if timed else "Worksheet row",
                "DFBETAS",
                [
                    series(
                        "Influence",
                        "stem",
                        np.arange(1, len(units) + 1) if timed else units,
                        standardized[:, j],
                    )
                ],
                rules=[["y", 0, ""]],
                legend=False,
            )
        a.note(
            "DFBETA approximates the full coefficient minus the estimate after dropping one independent unit. DFBETAS uses model standard errors. Subject scores sum the included intervals before deletion."
        )
    if a.opt("logMinusLog", False):
        if not design.levels:
            a.note("Choose a categorical predictor to see log-minus-log curves.")
        for i, levels in design.levels.items():
            curves = []
            for j, g in enumerate(levels):
                subset = design.values[i] == g
                by = Risk(
                    x[subset], time[subset], event[subset], start[subset] if start is not None else None, True
                )
                if not by.nt:
                    a.note(f"No events for {design.names_raw[i]} = {g}. The log-minus-log curve is omitted.")
                    continue
                h = np.cumsum(by.n / by.totals(np.ones(by.t.size)))
                positive = by.grid > 0
                if positive.any():
                    curves.append(series(g, "step", np.log(by.grid[positive]), np.log(h[positive]), paint=j))
            a.plot(
                "Log-minus-log · " + design.names_raw[i],
                "Log time",
                "Log cumulative hazard",
                curves,
                legend=len(curves) <= 9,
            )
        a.note(
            "Unadjusted Nelson–Aalen curves use positive failure times within each predictor level. Approximately parallel lines are compatible with proportional hazards."
        )


def wald(a, design, beta, errors):
    p = len(beta)
    tests = []
    for term, cols in design.indices.items():
        ind = np.array(cols) - 1
        obs = beta[ind]
        q = obs @ np.linalg.solve(errors[np.ix_(ind, ind)], obs)
        key = " × ".join(design.names_raw[i] + (f"^{power}" if power > 1 else "") for i, power in term)
        tests.append([key, q, len(ind), stats.chi2.sf(q, len(ind))])
    q = beta @ np.linalg.solve(errors, beta)
    tests.append(["Overall", q, p, stats.chi2.sf(q, p)])
    a.table("Joint Wald tests", ["Term", "Chi-square", "df", "p"], tests)


@method(
    "cox",
    "Cox proportional hazards",
    "Survival",
    "cox",
    "Time, event (0 or 1), optional entry or stratum, then predictors. Use reference categories, interactions and diagnostics to examine time dependence.",
    ["coxData", *COMMON, "logMinusLog"],
    3,
    18,
)
@method(
    "cox_intervals",
    "Cox regression with updated predictors",
    "Survival",
    "coxIntervals",
    "Subject, start, stop, event at stop (0 or 1), optional stratum, then current predictors. Use one row per non-overlapping interval. Risk includes the stop time only at a shared boundary.",
    ["intervalMode", "intervalStrata", "clusterSE", *COMMON],
    5,
    19,
)
def fit(a):
    design, ids, center, scale, x, time, event, start, subject, strata, levels = visits(a)
    timed = a.key == "cox_intervals"
    ties = a.opt("ties", "efron")
    robust = timed and a.opt("clusterSE", True)
    p = len(center)
    names = design.labels[1:]
    partitions = [np.flatnonzero(strata == s) for s in levels]
    risks = [
        Risk(x[v], time[v], event[v], start[v] if start is not None else None, not timed, ties)
        for v in partitions
    ]
    beta, inverse, ll, ll0 = maximize(risks, p)
    expected = np.zeros(len(time))
    individual = np.zeros_like(x)
    parts = []
    trends, rows = [], []
    for i, (label, indices, model) in enumerate(zip(levels, partitions, risks)):
        detail = model.evaluate(beta, full=True)
        individual[indices] = detail["individual"]
        expected[indices] = detail["expected"]
        parts.append((indices, model, detail))
        ss = np.exp(-detail["baseline"])
        rows.extend([[label, *v] for v in zip(model.grid, model.n, detail["baseline"], ss)])
        trends.append(series(label, "step", np.r_[0, model.grid], np.r_[1, ss], paint=i))
    errors = inverse
    if robust:
        units, scores = cluster_sum(individual, subject)
        require(len(units) > p, "Use more independent subjects than coefficients for subject-robust inference.")
        sandwich = scores @ inverse
        errors = sandwich.T @ sandwich
        require(
            np.linalg.matrix_rank(errors) == p, "Subject scores do not support robust errors for all terms."
        )
        if len(units) < 30:
            a.note("Few independent subjects. Interpret large-sample sandwich standard errors with caution.")
    coef = beta / scale
    se = np.sqrt(np.diag(errors)) / scale
    z = stats.norm.isf(a.alpha / 2)
    a.note(
        f"{int(sum(event))} events for {p} fitted coefficient(s). Sparse events can make estimates unstable."
    )
    require(
        np.all(se > 0) and np.all(abs(coef) + z * se < 200),
        "Hazard ratios are unstable. Check predictor scales and event counts.",
    )
    hr = np.exp(coef)
    low = np.exp(coef - z * se)
    high = np.exp(coef + z * se)
    a.table(
        "Cox model",
        ["Term", "Coefficient", "SE", "Hazard ratio", *ci_header(a.level), "p"],
        zip(names, coef, se, hr, low, high, 2 * stats.norm.sf(abs(coef / se))),
    )
    a.plot(
        "Hazard ratios",
        "Covariate",
        "Hazard ratio",
        [series("HR", "error", range(p), hr, low, high)],
        categories=names,
        horizontal=True,
        legend=False,
        rules=[["y", 1, ""]],
    )
    statistic = max(0, 2 * (ll - ll0))
    a.table(
        "Partial likelihood",
        ["N" if not timed else "Intervals", "Events", "Strata", "Log likelihood", "LR χ²", "df", "p", "AIC"],
        [
            [
                len(time),
                int(sum(event)),
                len(levels),
                ll,
                statistic,
                None if robust else p,
                None if robust else stats.chi2.sf(statistic, p),
                2 * (p - ll),
            ]
        ],
    )
    a.table("Reference covariates", ["Covariate", "Mean"], zip(names, center))
    title = (
        "Cumulative baseline rate"
        if timed and a.opt("intervalMode", "terminal") == "recurrent"
        else "Survival at mean covariates"
    )
    a.table(
        title,
        ["Stratum", "Time", "Events", "Cumulative hazard", "Survival"]
        if title.startswith("Survival")
        else ["Stratum", "Time", "Events", "Cumulative rate"],
        rows if title.startswith("Survival") else [r[:-1] for r in rows],
    )
    if title.startswith("Survival"):
        a.plot(
            title,
            a.names[2 if timed else 0],
            "Survival probability",
            trends,
            bounds=[0, None, 0, 1],
            legend=len(levels) > 1,
        )
    else:
        a.plot(
            title,
            a.names[2],
            "Cumulative rate",
            [
                series(g, "step", np.r_[0, m.grid], np.r_[0, part["baseline"]], paint=i)
                for i, (g, (_, m, part)) in enumerate(zip(levels, parts))
            ],
            legend=len(levels) > 1,
        )
    diagnostics(
        a,
        design,
        ids,
        x,
        scale,
        time,
        start,
        event,
        subject,
        strata,
        parts,
        beta,
        inverse,
        robust,
        individual,
        expected,
    )
    wald(a, design, beta, errors)
    design.report_coding(a)
    from event_profiles import profile_curves

    profile_curves(
        a, design, center, scale, beta, errors, parts, levels, subject, start, sandwich if robust else None
    )
    a.note(
        "Hazard ratios describe one step in each fitted design column, holding other columns fixed. Check interactions before interpreting a main effect. "
        + ties.title()
        + " handling for ties. The reference curve uses the Breslow estimate at the mean design vector."
    )
    if timed:
        a.note(
            "Each row contributes after start up to and including stop. An update exactly at a failure belongs to the next interval. Covariates must be known before the event. The reference vector averages intervals, not person-time."
        )
        if robust:
            a.note(
                "Subject-robust sandwich covariance. Use the joint Wald tests for inference. The likelihood ratio is descriptive."
            )
        if a.opt("intervalMode", "terminal") == "recurrent":
            a.note(
                "Andersen–Gill common baseline rate model. The cumulative rate describes recurrent events and is not a survival probability."
            )
    elif start is not None:
        a.note(
            "Delayed-entry observations join the risk set at entry. Use updated predictors for intervals open at the left endpoint."
        )
